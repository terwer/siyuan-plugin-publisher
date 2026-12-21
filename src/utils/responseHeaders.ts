/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

/**
 * 归一化后的响应头映射：键统一小写，值统一为字符串。
 */
export type ResponseHeaderMap = Record<string, string>

const normalizeHeaderValue = (value: unknown): string | undefined => {
  if (value == null) {
    return undefined
  }
  if (typeof value === "string") {
    return value
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value)
  }
  return undefined
}

const appendHeaderValue = (target: ResponseHeaderMap, key: string, value: string): void => {
  const normalizedKey = key.trim().toLowerCase()
  if (!normalizedKey) {
    return
  }
  const existing = target[normalizedKey]
  if (existing === undefined || existing === "") {
    target[normalizedKey] = value
  } else if (value !== "" && existing !== value) {
    target[normalizedKey] = `${existing}, ${value}`
  }
}

const appendHeaderEntry = (target: ResponseHeaderMap, key: string, value: unknown): void => {
  if (Array.isArray(value)) {
    for (const item of value) {
      const normalized = normalizeHeaderValue(item)
      if (normalized !== undefined) {
        appendHeaderValue(target, key, normalized)
      }
    }
    return
  }
  const normalized = normalizeHeaderValue(value)
  if (normalized !== undefined) {
    appendHeaderValue(target, key, normalized)
  }
}

const collectHeaders = (raw: unknown, target: ResponseHeaderMap, depth: number): void => {
  if (raw == null || depth > 3) {
    return
  }
  if (typeof Headers !== "undefined" && raw instanceof Headers) {
    raw.forEach((value, key) => appendHeaderEntry(target, key, value))
    return
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    if (!trimmed) {
      return
    }
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed != null && typeof parsed === "object") {
        collectHeaders(parsed, target, depth + 1)
      }
    } catch {
      // 不是 JSON 头映射，忽略
    }
    return
  }
  if (Array.isArray(raw)) {
    if (raw.every((item) => Array.isArray(item) && item.length >= 2)) {
      for (const entry of raw as unknown[][]) {
        appendHeaderEntry(target, String(entry[0] ?? ""), entry.slice(1))
      }
    }
    return
  }
  if (typeof raw === "object") {
    const headerLike = raw as { forEach?: unknown; get?: unknown }
    if (typeof headerLike.forEach === "function" && typeof headerLike.get === "function") {
      ;(raw as Headers).forEach((value, key) => appendHeaderEntry(target, key, value))
      return
    }
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      appendHeaderEntry(target, key, value)
    }
  }
}

/**
 * 统一归一化响应头。
 *
 * 兼容 `Headers` 实例、普通对象、`[key, value]` 数组以及序列化后的 JSON 字符串；
 * 所有键转为小写，数组值（如多条 Set-Cookie）合并为逗号分隔字符串。
 *
 * @param raw - 原始响应头
 */
export const normalizeResponseHeaders = (raw: unknown): ResponseHeaderMap => {
  const result: ResponseHeaderMap = {}
  collectHeaders(raw, result, 0)
  return result
}

/**
 * 合并多组响应头，后面的映射覆盖前面同名键。
 */
export const mergeResponseHeaders = (...maps: Array<ResponseHeaderMap | undefined>): ResponseHeaderMap => {
  const result: ResponseHeaderMap = {}
  for (const map of maps) {
    if (!map) {
      continue
    }
    for (const [key, value] of Object.entries(map)) {
      result[key.toLowerCase()] = value
    }
  }
  return result
}

/**
 * 读取单个响应头，兼容 `Headers` 实例与普通对象，大小写不敏感。
 */
export const getResponseHeaderValue = (headers: unknown, name: string): string | undefined => {
  if (headers == null) {
    return undefined
  }
  if (typeof (headers as { get?: unknown }).get === "function") {
    const value = (headers as { get: (key: string) => unknown }).get(name)
    if (value != null) {
      return Array.isArray(value) ? value.map(String).join(", ") : String(value)
    }
  }
  if (typeof headers === "object") {
    const targetName = name.toLowerCase()
    for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
      if (key.toLowerCase() === targetName && value != null) {
        return Array.isArray(value) ? value.map(String).join(", ") : String(value)
      }
    }
  }
  return undefined
}

/**
 * 解析 CORS 代理回传的 `cors-received-headers`。
 *
 * 该字段可能是 JSON 字符串或对象，内部还可能嵌套同名键；统一展平为小写响应头映射。
 * 只读取，不修改传入的数据对象，避免破坏既有消费方（如 Telegraph）。
 */
export const parseCorsReceivedHeaders = (raw: unknown): ResponseHeaderMap => {
  const result: ResponseHeaderMap = {}

  const visit = (value: unknown, depth: number): void => {
    if (value == null || depth > 3) {
      return
    }
    let parsed: unknown = value
    if (typeof value === "string") {
      const trimmed = value.trim()
      if (!trimmed) {
        return
      }
      try {
        parsed = JSON.parse(trimmed)
      } catch {
        return
      }
    }
    if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return
    }
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (key.toLowerCase() === "cors-received-headers") {
        visit(entry, depth + 1)
        continue
      }
      appendHeaderEntry(result, key, entry)
    }
  }

  visit(raw, 0)
  return result
}

/**
 * 从传输层解析出来的响应数据中读取 `cors-received-headers` 对应的响应头。
 *
 * 只读取、不删除原始字段，保护 Telegraph 等现有消费方。
 */
export const extractCorsReceivedHeaders = (data: unknown): ResponseHeaderMap => {
  if (data == null || typeof data !== "object" || Array.isArray(data)) {
    return {}
  }
  const record = data as Record<string, unknown>
  for (const [key, value] of Object.entries(record)) {
    if (key.toLowerCase() === "cors-received-headers") {
      return parseCorsReceivedHeaders(value)
    }
  }
  return {}
}
