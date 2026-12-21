/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { BaseBlogApi } from "~/src/adaptors/api/base/baseBlogApi.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import PluginFetchUtil from "~/src/utils/PluginFetchUtil.ts"

const mockProxy = vi.hoisted(() => ({
  proxyFetch: vi.fn(),
  proxyFetchWithResponse: vi.fn(),
  corsFetch: vi.fn(),
  corsFetchWithResponse: vi.fn(),
}))

vi.mock("~/src/composables/useProxy.ts", () => ({
  useProxy: () => ({
    isUseSiyuanProxy: true,
    proxyFetch: mockProxy.proxyFetch,
    proxyFetchWithResponse: mockProxy.proxyFetchWithResponse,
    corsFetch: mockProxy.corsFetch,
    corsFetchWithResponse: mockProxy.corsFetchWithResponse,
  }),
}))

const createApi = () => {
  return new BaseBlogApi(new PublisherAppInstance(), { isCorsProxy: false } as any)
}

describe("BaseBlogApi response-aware JSON fetching", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(PluginFetchUtil, "canUsePluginFetch").mockReturnValue(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("apiFetchWithResponse returns data, status, normalized headers and transport", async () => {
    mockProxy.proxyFetchWithResponse.mockResolvedValue({
      data: { id: 1 },
      status: 201,
      headers: { "x-wp-total": "4" },
    })
    const api = createApi()
    const header: any = { "x-cors-headers": "drop", Authorization: "Bearer x" }

    const result = await api.apiFetchWithResponse(
      "https://demo.example.com/wp-json/wp/v2/posts",
      [header],
      undefined,
      "GET"
    )

    expect(result).toEqual({
      data: { id: 1 },
      status: 201,
      headers: { "x-wp-total": "4" },
      transport: "siyuan-forward-proxy",
    })
    expect(mockProxy.proxyFetchWithResponse).toHaveBeenCalledWith(
      "https://demo.example.com/wp-json/wp/v2/posts",
      [{ Authorization: "Bearer x" }],
      undefined,
      "GET",
      "application/json",
      false,
      "text",
      "text"
    )
    expect(header["x-cors-headers"]).toBeUndefined()
  })

  it("apiFetch returns only data so existing adapters keep their return shape", async () => {
    mockProxy.proxyFetchWithResponse.mockResolvedValue({
      data: { legacy: true },
      status: 200,
      headers: {},
    })
    const api = createApi()

    const data = await api.apiFetch(
      "https://demo.example.com/wp-json/wp/v2/posts",
      [{ "x-cors-headers": "drop", "X-Test": "1" }],
      { q: 1 },
      "POST"
    )

    expect(data).toEqual({ legacy: true })
    expect(mockProxy.proxyFetchWithResponse).toHaveBeenCalledWith(
      "https://demo.example.com/wp-json/wp/v2/posts",
      [{ "X-Test": "1" }],
      { q: 1 },
      "POST",
      "application/json",
      false,
      "text",
      "text"
    )
  })

  it("captures proxyFetch for multipart forward-proxy uploads", async () => {
    mockProxy.proxyFetch.mockResolvedValue({
      body: Buffer.from('{"ok":true}').toString("base64"),
      status: 200,
    })
    const api = createApi()
    const formData = new FormData()
    formData.append("file", "x")

    const result = await api.apiFormFetch("https://demo.example.com/upload", [{}], formData, true)

    expect(result).toEqual({ ok: true })
    expect(mockProxy.proxyFetch).toHaveBeenCalledTimes(1)
    const call = mockProxy.proxyFetch.mock.calls[0]
    expect(call[0]).toBe("https://demo.example.com/upload")
    expect(call[2]).toBe(formData)
    expect(call[3]).toBe("POST")
    expect(call[5]).toBe(true)
    expect(mockProxy.proxyFetchWithResponse).not.toHaveBeenCalled()
  })
})
