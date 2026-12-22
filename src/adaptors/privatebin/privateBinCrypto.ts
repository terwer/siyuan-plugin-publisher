/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

export type PasteFormat = "markdown" | "plaintext"
export type PrivateBinPaste = {
  v: 2
  ct: string
  adata: [[string, string, number, 256, 128, "aes", "gcm", "none"], PasteFormat, 0, 0 | 1]
  meta: { expire: string }
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
const encoder = new TextEncoder()

function base58(bytes: Uint8Array): string {
  let value = 0n
  for (const byte of bytes) value = (value << 8n) | BigInt(byte)
  let out = ""
  while (value > 0n) {
    out = BASE58[Number(value % 58n)] + out
    value /= 58n
  }
  let zeros = 0
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++
  return "1".repeat(zeros) + out
}

function base64(bytes: Uint8Array): string {
  let binary = ""
  for (let start = 0; start < bytes.length; start += 8192) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 8192))
  }
  return btoa(binary)
}

/** PrivateBin v2: https://github.com/PrivateBin/PrivateBin/wiki/Encryption-format */
export async function encryptPrivateBinPaste(
  crypto: Crypto,
  input: { text: string; password: string; format: PasteFormat; expire: string; burn: boolean }
): Promise<{ payload: PrivateBinPaste; fragmentKey: string }> {
  const secret = crypto.getRandomValues(new Uint8Array(32))
  const iv = crypto.getRandomValues(new Uint8Array(16))
  const salt = crypto.getRandomValues(new Uint8Array(8))
  const password = encoder.encode(input.password)
  const derivationInput = new Uint8Array(secret.length + password.length)
  derivationInput.set(secret)
  derivationInput.set(password, secret.length)
  const iterations = 100_000
  const adata: PrivateBinPaste["adata"] = [
    [base64(iv), base64(salt), iterations, 256, 128, "aes", "gcm", "none"],
    input.format, 0, input.burn ? 1 : 0,
  ]
  try {
    const inputKey = await crypto.subtle.importKey("raw", derivationInput, "PBKDF2", false, ["deriveKey"])
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" }, inputKey,
      { name: "AES-GCM", length: 256 }, false, ["encrypt"]
    )
    const cipher = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(JSON.stringify(adata)), tagLength: 128 }, key,
      encoder.encode(JSON.stringify({ paste: input.text }))
    )
    return {
      payload: { v: 2, ct: base64(new Uint8Array(cipher)), adata, meta: { expire: input.expire } },
      fragmentKey: base58(secret),
    }
  } finally {
    derivationInput.fill(0)
    password.fill(0)
    secret.fill(0)
  }
}
