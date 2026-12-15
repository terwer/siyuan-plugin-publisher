/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import { createPrivateBinClient, parseRevocation, privateBinInstance } from "./privateBinClient.ts"
import type { PrivateBinPaste } from "./privateBinCrypto.ts"

// The project's Vite config substitutes browser shims for node:crypto imports.
const { createDecipheriv, pbkdf2Sync, webcrypto } = globalThis.process.getBuiltinModule("node:crypto") as typeof import("node:crypto")

const root = "https://bin.example.test/subpath/"
const id = "0123456789abcdef"
const otherId = "1111111111111111"
const token = "de".repeat(32)
const opts = {
  Formatter: { "@enum": ["markdown", "plaintext", "syntaxhighlighting"] },
  Expiration: { "@enum": ["5min", "1day", "never", "custom"] },
  Compression: { "@enum": ["zlib", "none"] },
  BurnAfterReading: { "@enum": [false, true] },
}
const content = "# 私有文档 🔒\n\nThe secret paste is only visible after decryption."
const password = "不同渠道 🔑"
const input = { text: content, password, format: "markdown", expire: "5min", burn: true } as const

function decodeBase58(input: string): Buffer {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
  const bytes = [0]
  for (const char of input) {
    let carry = alphabet.indexOf(char)
    if (carry < 0) throw new Error("invalid Base58 digit")
    for (let i = 0; i < bytes.length; i++) {
      const n = bytes[i] * 58 + carry
      bytes[i] = n & 255
      carry = n >> 8
    }
    while (carry) { bytes.push(carry & 255); carry >>= 8 }
  }
  while (bytes.length > 1 && bytes[bytes.length - 1] === 0) bytes.pop()
  const leading = /^1*/.exec(input)[0].length
  const remainder = bytes.length === 1 && !bytes[0] ? [] : bytes.reverse()
  return Buffer.from([...Array(leading).fill(0), ...remainder])
}

function decodeWithNode(paste: PrivateBinPaste, key: string, pass: string): string {
  const [iv, salt, iterations, , tag] = paste.adata[0]
  const derived = pbkdf2Sync(Buffer.concat([decodeBase58(key), Buffer.from(pass)]), Buffer.from(salt, "base64"), iterations, 32, "sha256")
  const cipher = Buffer.from(paste.ct, "base64")
  const decipher = createDecipheriv("aes-256-gcm", derived, Buffer.from(iv, "base64"), { authTagLength: tag / 8 })
  decipher.setAAD(Buffer.from(JSON.stringify(paste.adata)))
  decipher.setAuthTag(cipher.subarray(-tag / 8))
  return Buffer.concat([decipher.update(cipher.subarray(0, -tag / 8)), decipher.final()]).toString()
}

const clientFor = (request: Parameters<typeof createPrivateBinClient>[0]) => createPrivateBinClient(request, webcrypto as unknown as Crypto)

describe("PrivateBin creation and revocation", () => {
  it("reads configured choices from the v2 types schema without reading a paste", async () => {
    const request = vi.fn().mockResolvedValue(opts)
    await expect(clientFor(request).capabilities(root)).resolves.toEqual({ formats: ["markdown", "plaintext"], expiries: ["5min", "1day", "never"], burn: true })
    expect(request.mock.calls).toEqual([[`${root}?jsonld=types`, "GET", undefined]])
  })

  it("only transmits the protocol envelope and can be decrypted by an independent PrivateBin v2 implementation", async () => {
    const request = vi.fn().mockResolvedValueOnce(opts).mockResolvedValueOnce({ status: 0, id, deletetoken: token, url: "https://wrong.example.test/?id#key" })
    const share = await clientFor(request).create(root, input)
    expect(share.link).toMatch(new RegExp(`\\?${id}#-`))
    expect(share.link.startsWith(root)).toBe(true)
    expect(share.revocation).toEqual({ instance: root, id, token })
    const [url, method, payload] = request.mock.calls[1] as [string, string, PrivateBinPaste]
    expect([url, method]).toEqual([root, "POST"])
    expect(Object.keys(payload).sort()).toEqual(["adata", "ct", "meta", "v"])
    expect(payload).toMatchObject({ v: 2, meta: { expire: "5min" } })
    expect(payload.adata.slice(1)).toEqual(["markdown", 0, 1])
    const fragment = new URL(share.link).hash.slice(2)
    expect(decodeBase58(fragment)).toHaveLength(32)
    const outbound = JSON.stringify(request.mock.calls)
    for (const secret of [fragment, content, password, token, "#-"]) expect(outbound).not.toContain(secret)
    expect(JSON.parse(decodeWithNode(payload, fragment, password))).toEqual({ paste: content })
    expect(() => decodeWithNode(payload, fragment, "wrong password")).toThrow()
    const changed = structuredClone(payload)
    changed.adata[3] = 0
    expect(() => decodeWithNode(changed, fragment, password)).toThrow()
  })

  it("creates separate pastes without opening or revoking previous links", async () => {
    const request = vi.fn().mockResolvedValueOnce(opts).mockResolvedValueOnce({ status: 0, id, deletetoken: token })
      .mockResolvedValueOnce(opts).mockResolvedValueOnce({ status: 0, id: otherId, deletetoken: token })
    const api = clientFor(request)
    const first = await api.create(root, { ...input, burn: false })
    const second = await api.create(root, { ...input, burn: false })
    expect(new URL(first.link).hash).not.toBe(new URL(second.link).hash)
    expect(first.link).not.toContain("#-")
    expect(request.mock.calls.map(([url, method]) => [url, method])).toEqual([
      [`${root}?jsonld=types`, "GET"], [root, "POST"], [`${root}?jsonld=types`, "GET"], [root, "POST"],
    ])
  })

  it("blocks unsupported or stale options before posting", async () => {
    const request = vi.fn().mockResolvedValue({ ...opts, Expiration: { "@enum": ["1day"] } })
    await expect(clientFor(request).create(root, input)).rejects.toMatchObject({ code: "options" })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it("keeps a revocation token in a DELETE body, not the URL, and verifies the returned ID", async () => {
    const request = vi.fn().mockResolvedValueOnce({ status: 0, id }).mockResolvedValueOnce({ status: 0, id: otherId })
    const api = clientFor(request)
    const saved = parseRevocation(JSON.stringify({ instance: root, id, token }))
    await api.revoke(saved)
    expect(request.mock.calls[0]).toEqual([root, "DELETE", { pasteid: id, deletetoken: token }])
    await expect(api.revoke(saved)).rejects.toMatchObject({ code: "response" })
  })

  it("rejects invalid origins/credentials and does not display raw request failures", async () => {
    const request = vi.fn().mockRejectedValue(new Error(token))
    const api = clientFor(request)
    expect(() => privateBinInstance("http://remote.example.test/")).toThrow("instance")
    expect(() => privateBinInstance("https://example.test/?id#possibly-sensitive")).toThrow("instance")
    expect(privateBinInstance("http://127.0.0.1:8080/").href).toBe("http://127.0.0.1:8080/")
    expect(() => parseRevocation(JSON.stringify({ instance: root, id, token: "burnafterreading" }))).toThrow("credential")
    await expect(api.revoke({ instance: root, id, token })).rejects.toThrow(/^request$/)
  })
})
