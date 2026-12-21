/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useProxy } from "~/src/composables/useProxy.ts"

const mockState = vi.hoisted(() => ({
  isUseSiyuanProxy: true,
  forwardProxy: vi.fn(),
}))

vi.mock("~/src/composables/useSiyuanApi.ts", () => ({
  useSiyuanApi: () => ({
    isUseSiyuanProxy: mockState.isUseSiyuanProxy,
    kernelApi: {
      forwardProxy: mockState.forwardProxy,
    },
  }),
}))

describe("useProxy", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.isUseSiyuanProxy = true
    mockState.forwardProxy.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("serializes a FormData multipart body with a valid Request base URL and keeps the boundary", async () => {
    mockState.forwardProxy.mockResolvedValue({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, id: "42" }),
    })
    const { proxyFetch } = useProxy("https://middleware.example.com", "", false)
    const formData = new FormData()
    formData.append("field", "value-1")

    const result = await proxyFetch(
      "https://api.example.com/upload",
      [{ "X-Test": "1" }],
      formData,
      "POST",
      "multipart/form-data",
      false,
      "base64",
      "text"
    )

    expect(result).toEqual({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: '{"ok":true,"id":"42"}',
    })
    expect(mockState.forwardProxy).toHaveBeenCalledTimes(1)
    const call = mockState.forwardProxy.mock.calls[0]
    expect(call[0]).toBe("https://api.example.com/upload")
    expect(call[3]).toBe("POST")
    expect(call[4]).toMatch(/^multipart\/form-data; boundary=/)
    expect(call[5]).toBe("base64")
    expect((call[1] as any)[0]).toEqual({ "X-Test": "1" })
    const decoded = Buffer.from(call[2], "base64").toString("utf8")
    expect(decoded).toContain('name="field"')
    expect(decoded).toContain("value-1")
  })

  it("returns normalized headers and status from PascalCase forwardProxy kernel fields", async () => {
    mockState.forwardProxy.mockResolvedValue({
      StatusCode: 201,
      Headers: new Headers({ "Content-Type": "application/json", "X-WP-Total": "9" }),
      Body: JSON.stringify({ id: 7 }),
    })
    const { proxyFetch, proxyFetchWithResponse } = useProxy("https://middleware.example.com", "", false)

    const result = await proxyFetchWithResponse("https://api.example.com/wp-json/wp/v2/posts", [], undefined, "GET")

    expect(result).toEqual({
      data: { id: 7 },
      status: 201,
      headers: {
        "content-type": "application/json",
        "x-wp-total": "9",
      },
    })
    expect(await proxyFetch("https://api.example.com/wp-json/wp/v2/posts", [], undefined, "GET")).toEqual({ id: 7 })
  })

  it("normalizes plain-object headers from lowercase forwardProxy kernel fields", async () => {
    mockState.forwardProxy.mockResolvedValue({
      status: 200,
      headers: { "content-type": "application/json", "X-Total": 5 },
      body: '{"items":[]}',
    })
    const { proxyFetchWithResponse } = useProxy("https://middleware.example.com", "", false)

    const result = await proxyFetchWithResponse("https://api.example.com/items", [], undefined, "GET")

    expect(result).toEqual({
      data: { items: [] },
      status: 200,
      headers: {
        "content-type": "application/json",
        "x-total": "5",
      },
    })
  })

  it("keeps the forwardProxy error status and diagnostic behavior", async () => {
    mockState.forwardProxy.mockResolvedValue({
      status: 403,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msg: "forbidden" }),
    })
    const { proxyFetchWithResponse } = useProxy("https://middleware.example.com", "", false)

    await expect(proxyFetchWithResponse("https://api.example.com/items", [], undefined, "GET")).rejects.toMatchObject({
      message: "forbidden",
      status: 403,
      diagnostic: {
        stage: "forward-proxy",
        transport: "siyuan-forward-proxy",
        status: 403,
      },
    })
  })

  it("exposes cors-received-headers and response status without changing corsFetch data shape", async () => {
    mockState.isUseSiyuanProxy = false
    const rawCorsReceived = JSON.stringify({
      "Set-Cookie-Array": ["a=1", "b=2"],
      "Content-Type": "application/json",
    })
    const fetchMock = vi.fn(async (_url: string, _options?: RequestInit) => ({
      status: 200,
      headers: new Headers({
        "cors-received-headers": rawCorsReceived,
        "X-Proxy": "1",
      }),
      text: async () => JSON.stringify({ ok: true }),
    }))
    vi.stubGlobal("fetch", fetchMock)
    const { corsFetch, corsFetchWithResponse } = useProxy(
      "https://middleware.example.com",
      "https://cors.example.com",
      false
    )

    const data = await corsFetch(
      "https://api.example.com/posts",
      [{ Origin: "https://source.example.com", Authorization: "Bearer token" }],
      undefined,
      "GET"
    )

    expect(data.ok).toBe(true)
    expect(JSON.parse(data["cors-received-headers"])).toEqual({
      "Set-Cookie-Array": ["a=1", "b=2"],
      "Content-Type": "application/json",
    })
    expect(fetchMock).toHaveBeenCalledWith(
      "https://cors.example.com/https://api.example.com/posts",
      expect.objectContaining({ method: "GET" })
    )
    const sentHeaders = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    expect(sentHeaders["Origin"]).toBeUndefined()
    expect(sentHeaders["Authorization"]).toBe("Bearer token")
    expect(JSON.parse(sentHeaders["x-cors-headers"])).toMatchObject({
      Origin: "https://source.example.com",
    })

    const result = await corsFetchWithResponse("https://api.example.com/posts", [{}], undefined, "GET")
    expect(result.status).toBe(200)
    expect(result.data["cors-received-headers"]).toBe(rawCorsReceived)
    expect(result.headers["x-proxy"]).toBe("1")
    expect(result.headers["content-type"]).toBe("application/json")
    expect(result.headers["set-cookie-array"]).toBe("a=1, b=2")
  })

  it("supports plain-object response headers from the CORS proxy", async () => {
    mockState.isUseSiyuanProxy = false
    const rawCorsReceived = JSON.stringify({ "Content-Type": "text/plain" })
    const fetchMock = vi.fn(async () => ({
      status: 204,
      headers: {
        "Cors-Received-Headers": rawCorsReceived,
        "X-Proxy": "plain",
      },
      text: async () => "",
    }))
    vi.stubGlobal("fetch", fetchMock)
    const { corsFetchWithResponse } = useProxy(
      "https://middleware.example.com",
      "https://cors.example.com",
      false
    )

    const result = await corsFetchWithResponse("https://api.example.com/ping", [{}], undefined, "GET")

    expect(result.status).toBe(204)
    expect(result.headers["x-proxy"]).toBe("plain")
    expect(result.headers["content-type"]).toBe("text/plain")
    expect(result.data).toEqual({ "cors-received-headers": rawCorsReceived })
  })
})
