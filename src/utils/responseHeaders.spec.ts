/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import {
  extractCorsReceivedHeaders,
  getResponseHeaderValue,
  mergeResponseHeaders,
  normalizeResponseHeaders,
  parseCorsReceivedHeaders,
} from "~/src/utils/responseHeaders.ts"

describe("responseHeaders", () => {
  it("normalizes Headers instances into a lowercase map", () => {
    const headers = new Headers()
    headers.set("Content-Type", "application/json; charset=utf-8")
    headers.set("X-WP-Total", "3")
    headers.append("Set-Cookie", "a=1")
    headers.append("Set-Cookie", "b=2")

    expect(normalizeResponseHeaders(headers)).toEqual({
      "content-type": "application/json; charset=utf-8",
      "x-wp-total": "3",
      "set-cookie": "a=1, b=2",
    })
  })

  it("normalizes plain objects and array values with mixed-case keys", () => {
    expect(
      normalizeResponseHeaders({
        "Content-Type": "text/plain",
        "X-WP-Total": 12,
        "Set-Cookie": ["a=1", "b=2"],
        Empty: null,
      })
    ).toEqual({
      "content-type": "text/plain",
      "x-wp-total": "12",
      "set-cookie": "a=1, b=2",
    })
  })

  it("normalizes entry arrays and JSON header strings", () => {
    expect(
      normalizeResponseHeaders([
        ["Content-Type", "text/html"],
        ["X-Test", "1"],
      ])
    ).toEqual({ "content-type": "text/html", "x-test": "1" })
    expect(normalizeResponseHeaders('{"X-Custom":"yes"}')).toEqual({ "x-custom": "yes" })
  })

  it("merges header maps with later entries overriding earlier ones", () => {
    expect(
      mergeResponseHeaders(
        { "content-type": "application/json", "x-a": "1" },
        { "X-B": "2", "Content-Type": "text/plain" }
      )
    ).toEqual({ "content-type": "text/plain", "x-a": "1", "x-b": "2" })
  })

  it("reads a single header case-insensitively from Headers and plain objects", () => {
    const headers = new Headers({ "cors-received-headers": '{"X-Cors":"yes"}' })
    expect(getResponseHeaderValue(headers, "CORS-Received-Headers")).toBe('{"X-Cors":"yes"}')
    expect(getResponseHeaderValue({ "CORS-Received-Headers": "plain" }, "cors-received-headers")).toBe("plain")
    expect(getResponseHeaderValue(undefined, "content-type")).toBeUndefined()
  })

  it("parses cors-received-headers from JSON strings, objects and nested fields", () => {
    expect(parseCorsReceivedHeaders(JSON.stringify({ "Content-Type": "application/json" }))).toEqual({
      "content-type": "application/json",
    })
    expect(
      parseCorsReceivedHeaders({
        "X-Cors": "1",
        "cors-received-headers": JSON.stringify({ "X-Nested": "2" }),
      })
    ).toEqual({ "x-cors": "1", "x-nested": "2" })
    expect(parseCorsReceivedHeaders("not-json")).toEqual({})
  })

  it("extracts cors-received-headers from data without mutating it", () => {
    const data = {
      ok: true,
      "cors-received-headers": JSON.stringify({ "Set-Cookie": "sid=1", "X-A": "1" }),
    }
    expect(extractCorsReceivedHeaders(data)).toEqual({ "set-cookie": "sid=1", "x-a": "1" })
    expect(data["cors-received-headers"]).toBe(JSON.stringify({ "Set-Cookie": "sid=1", "X-A": "1" }))
  })
})
