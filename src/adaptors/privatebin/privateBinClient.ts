/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { encryptPrivateBinPaste, type PasteFormat, type PrivateBinPaste } from "./privateBinCrypto.ts"

export const expiryOptions = ["5min", "10min", "1hour", "1day", "1week", "1month", "1year", "never"] as const
export type Expiry = typeof expiryOptions[number]
export type PrivateBinMethod = "GET" | "POST" | "DELETE"
type Request = (url: string, method: PrivateBinMethod, body?: PrivateBinPaste | { pasteid: string; deletetoken: string }) => Promise<unknown>

export type PrivateBinErrorCode = "instance" | "schema" | "options" | "crypto" | "content" | "request" | "rejected" | "response" | "credential"
export class PrivateBinError extends Error {
  constructor(readonly code: PrivateBinErrorCode) { super(code) }
}
export type Capabilities = { formats: PasteFormat[]; expiries: Expiry[]; burn: boolean }
export type RevocationCredential = { instance: string; id: string; token: string }
export type PrivateBinShare = { link: string; revocation: RevocationCredential }

export function privateBinInstance(input: string): URL {
  try {
    const url = new URL(input.trim())
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    if (url.username || url.password || url.hash || url.search || (url.protocol !== "https:" && !(url.protocol === "http:" && local))) {
      throw new Error()
    }
    return url
  } catch {
    throw new PrivateBinError("instance")
  }
}

function isPasteId(id: unknown): id is string {
  return typeof id === "string" && /^[a-f0-9]{16}$/.test(id)
}
function isDeleteToken(token: unknown): token is string {
  return typeof token === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(token)
}
export function parseRevocation(input: string): RevocationCredential {
  try {
    if (input.length > 4096) throw new Error()
    const { instance, id, token } = JSON.parse(input)
    if (!isPasteId(id) || !isDeleteToken(token)) throw new Error()
    return { instance: privateBinInstance(instance).href, id, token }
  } catch {
    throw new PrivateBinError("credential")
  }
}

function responseObject(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Record<string, unknown>
  throw new PrivateBinError("response")
}

function schemaEnum(schema: Record<string, unknown>, name: string): unknown[] {
  const value = (schema[name] as { "@enum"?: unknown })?.["@enum"]
  return Array.isArray(value) ? value : []
}

export function createPrivateBinClient(request: Request, crypto?: Crypto) {
  async function send(url: URL, method: PrivateBinMethod, body?: Parameters<Request>[2]) {
    try {
      return responseObject(await request(url.href, method, body))
    } catch (error) {
      if (error instanceof PrivateBinError) throw error
      // Remote errors may contain request data. Never attach them to UI messages or logs.
      throw new PrivateBinError("request")
    }
  }

  async function capabilities(endpoint: string): Promise<Capabilities> {
    const url = privateBinInstance(endpoint)
    url.searchParams.set("jsonld", "types")
    const schema = await send(url, "GET")
    const supportedFormats = schemaEnum(schema, "Formatter")
    const supportedExpiries = schemaEnum(schema, "Expiration")
    const formats = (["markdown", "plaintext"] as const).filter((format) => supportedFormats.includes(format))
    const expiries = expiryOptions.filter((expiry) => supportedExpiries.includes(expiry))
    if (!formats.length || !expiries.length || !schemaEnum(schema, "Compression").includes("none")) {
      throw new PrivateBinError("schema")
    }
    return { formats, expiries, burn: schemaEnum(schema, "BurnAfterReading").includes(true) }
  }

  async function create(endpoint: string, input: { text: string; password: string; format: PasteFormat; expire: Expiry; burn: boolean }): Promise<PrivateBinShare> {
    const url = privateBinInstance(endpoint)
    if (!input.text.trim()) throw new PrivateBinError("content")
    if (!crypto?.subtle || !crypto.getRandomValues) throw new PrivateBinError("crypto")
    const allowed = await capabilities(url.href)
    if (!allowed.formats.includes(input.format) || !allowed.expiries.includes(input.expire) || (input.burn && !allowed.burn)) {
      throw new PrivateBinError("options")
    }
    let encrypted: Awaited<ReturnType<typeof encryptPrivateBinPaste>>
    try {
      encrypted = await encryptPrivateBinPaste(crypto, input)
    } catch {
      throw new PrivateBinError("crypto")
    }
    const result = await send(url, "POST", encrypted.payload)
    if (result.status !== 0) throw new PrivateBinError(result.status === 1 ? "rejected" : "response")
    if (!isPasteId(result.id) || !isDeleteToken(result.deletetoken)) throw new PrivateBinError("response")
    const instance = url.href
    url.search = result.id
    // Current PrivateBin clients recognize #- as an explicit load-confirmation marker.
    url.hash = `${input.burn ? "-" : ""}${encrypted.fragmentKey}`
    return { link: url.href, revocation: { instance, id: result.id, token: result.deletetoken } }
  }

  async function revoke(credential: RevocationCredential): Promise<void> {
    if (!isPasteId(credential.id) || !isDeleteToken(credential.token)) throw new PrivateBinError("credential")
    const result = await send(privateBinInstance(credential.instance), "DELETE", {
      pasteid: credential.id, deletetoken: credential.token,
    })
    if (result.status !== 0) throw new PrivateBinError(result.status === 1 ? "rejected" : "response")
    if (result.id !== credential.id) throw new PrivateBinError("response")
  }

  return { capabilities, create, revoke }
}
