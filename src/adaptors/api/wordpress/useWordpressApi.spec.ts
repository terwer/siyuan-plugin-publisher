/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"
import { CoverMode } from "zhi-blog-api"
import { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import { MetaweblogConfig } from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import { useWordpressApi } from "~/src/adaptors/api/wordpress/useWordpressApi.ts"
import { WordpressRestApiAdaptor } from "~/src/adaptors/api/wordpress/wordpressRestApiAdaptor.ts"
import { WordpressXmlrpcAdaptor } from "~/src/adaptors/api/wordpress/wordpressXmlrpcAdaptor.ts"

const PLATFORM_KEY = "wordpress_Wordpress"
const mockGetSetting = vi.hoisted(() => vi.fn())

vi.mock("~/src/stores/usePublishSettingStore", () => ({
  usePublishSettingStore: () => ({
    getSetting: mockGetSetting,
  }),
}))

vi.mock("~/src/stores/usePublishSettingStore.ts", () => ({
  usePublishSettingStore: () => ({
    getSetting: mockGetSetting,
  }),
}))

const mockStoredConfig = (cfg: Record<string, any>) => {
  mockGetSetting.mockResolvedValue({
    [PLATFORM_KEY]: JSON.stringify(cfg),
  })
}

describe("test useWordpressApi capability flags", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("declares the featured image capability on the config instance", async () => {
    const cfg = new WordpressConfig("https://demo.example.com", "user", "password")

    const { cfg: merged } = await useWordpressApi(PLATFORM_KEY, cfg)

    expect(merged.featuredImageEnabled).toBe(true)
  })

  it("declares the featured image capability when the config is a plain settings object", async () => {
    // 发布链路拿到的是设置反序列化后的普通对象，不是配置类实例
    const stored = {
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/xmlrpc.php",
      username: "user",
      password: "password",
    } as any

    const { cfg } = await useWordpressApi(PLATFORM_KEY, stored)

    expect(cfg.featuredImageEnabled).toBe(true)
  })

  it("keeps the capability off by default for other metaweblog platforms", () => {
    // 能力位默认关闭，其它 MetaWeblog 平台不受影响
    const cfg = new MetaweblogConfig("https://demo.example.com", "https://demo.example.com/xmlrpc", "user", "pass")

    expect(cfg.featuredImageEnabled).toBe(false)
  })
})

describe("test useWordpressApi mode dispatch and capabilities", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("new WordpressConfig defaults to REST with full capability bits", async () => {
    const cfg = new WordpressConfig("https://demo.example.com", "user", "password")
    expect(cfg.apiMode).toBe("rest")
    expect(cfg.apiUrl).toBe("https://demo.example.com/wp-json/wp/v2")
    expect(cfg.publishTimeEnabled).toBe(true)

    const { cfg: merged, blogApi } = await useWordpressApi(PLATFORM_KEY, cfg)

    expect(merged.apiMode).toBe("rest")
    expect(merged.apiUrl).toBe("https://demo.example.com/wp-json/wp/v2")
    expect(merged.postStatusEnabled).toBe(true)
    expect(merged.publishTimeEnabled).toBe(true)
    expect(merged.featuredImageEnabled).toBe(true)
    expect(merged.coverEnabled).toBe(true)
    expect(merged.coverMode).toBe(CoverMode.Upload)
    expect(merged.remoteImageUploadSupported).toBe(true)
    expect(merged.platformImageUrlPatterns).toEqual([])
    expect(blogApi).toBeInstanceOf(WordpressRestApiAdaptor)
  })

  it("new WordpressConfig with an XML-RPC address keeps XML-RPC mode", async () => {
    const cfg = new WordpressConfig("https://demo.example.com/xmlrpc.php", "user", "password")
    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.publishTimeEnabled).toBe(false)

    const { cfg: merged, blogApi } = await useWordpressApi(PLATFORM_KEY, cfg)

    expect(merged.apiMode).toBe("xmlrpc")
    expect(merged.apiUrl).toBe("https://demo.example.com/xmlrpc.php")
    expect(merged.publishTimeEnabled).toBe(false)
    expect(merged.postStatusEnabled).toBe(true)
    expect(merged.featuredImageEnabled).toBe(true)
    expect(merged.coverEnabled).toBe(true)
    expect(blogApi).toBeInstanceOf(WordpressXmlrpcAdaptor)
  })

  it("legacy stored config without apiMode and XML-RPC endpoint falls back to xmlrpc", async () => {
    mockStoredConfig({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/xmlrpc.php",
      username: "user",
      password: "pass",
    })

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY)

    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.apiUrl).toBe("https://demo.example.com/xmlrpc.php")
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(cfg.postStatusEnabled).toBe(true)
    expect(cfg.featuredImageEnabled).toBe(true)
    expect(cfg.coverEnabled).toBe(true)
    expect(cfg.coverMode).toBe(CoverMode.Upload)
    expect(blogApi).toBeInstanceOf(WordpressXmlrpcAdaptor)
  })

  it("legacy stored config with unrecognized endpoint falls back to xmlrpc and keeps custom endpoint", async () => {
    mockStoredConfig({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/custom-rpc",
      username: "user",
      password: "pass",
    })

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY)

    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.apiUrl).toBe("https://demo.example.com/custom-rpc")
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(blogApi).toBeInstanceOf(WordpressXmlrpcAdaptor)
  })

  it("legacy stored config without apiMode and plain REST endpoint detects rest", async () => {
    mockStoredConfig({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/?rest_route=/wp/v2",
      username: "user",
      password: "pass",
    })

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY)

    expect(cfg.apiMode).toBe("rest")
    expect(cfg.home).toBe("https://demo.example.com")
    expect(cfg.apiUrl).toBe("https://demo.example.com/?rest_route=/wp/v2")
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(cfg.featuredImageEnabled).toBe(true)
    expect(blogApi).toBeInstanceOf(WordpressRestApiAdaptor)
  })

  it("explicit rest overrides residual capabilities and converts XML-RPC endpoint to REST", async () => {
    mockStoredConfig({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/xmlrpc.php",
      apiMode: "rest",
      username: "user",
      password: "pass",
      postStatusEnabled: false,
      publishTimeEnabled: false,
      featuredImageEnabled: false,
    })

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY)

    expect(cfg.apiMode).toBe("rest")
    expect(cfg.apiUrl).toBe("https://demo.example.com/wp-json/wp/v2")
    expect(cfg.postStatusEnabled).toBe(true)
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(cfg.featuredImageEnabled).toBe(true)
    expect(cfg.coverEnabled).toBe(true)
    expect(blogApi).toBeInstanceOf(WordpressRestApiAdaptor)
  })

  it("explicit xmlrpc overrides REST endpoint and disables publish time", async () => {
    mockStoredConfig({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/wp-json/wp/v2",
      apiMode: "xmlrpc",
      username: "user",
      password: "pass",
    })

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY)

    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.apiUrl).toBe("https://demo.example.com/xmlrpc.php")
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(blogApi).toBeInstanceOf(WordpressXmlrpcAdaptor)
  })

  it("empty stored config defaults to rest", async () => {
    mockGetSetting.mockResolvedValue({ [PLATFORM_KEY]: "{}" })

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY)

    expect(cfg.apiMode).toBe("rest")
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(cfg.postStatusEnabled).toBe(true)
    expect(cfg.featuredImageEnabled).toBe(true)
    expect(blogApi).toBeInstanceOf(WordpressRestApiAdaptor)
  })

  it("plain newCfg object without apiMode infers xmlrpc from XML-RPC endpoint", async () => {
    const stored = {
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/xmlrpc.php",
      username: "user",
      password: "pass",
    } as any

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY, stored)

    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.apiUrl).toBe("https://demo.example.com/xmlrpc.php")
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(cfg.featuredImageEnabled).toBe(true)
    expect(blogApi).toBeInstanceOf(WordpressXmlrpcAdaptor)
  })

  it("plain newCfg object without apiMode infers rest from REST endpoint", async () => {
    const stored = {
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/wp-json/wp/v2",
      username: "user",
      password: "pass",
    } as any

    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY, stored)

    expect(cfg.apiMode).toBe("rest")
    expect(cfg.apiUrl).toBe("https://demo.example.com/wp-json/wp/v2")
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(cfg.coverEnabled).toBe(true)
    expect(blogApi).toBeInstanceOf(WordpressRestApiAdaptor)
  })

  it("empty plain newCfg object defaults to rest and fills capabilities", async () => {
    const { cfg, blogApi } = await useWordpressApi(PLATFORM_KEY, {} as any)

    expect(cfg.apiMode).toBe("rest")
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(cfg.postStatusEnabled).toBe(true)
    expect(cfg.featuredImageEnabled).toBe(true)
    expect(cfg.coverEnabled).toBe(true)
    expect(cfg.coverMode).toBe(CoverMode.Upload)
    expect(cfg.remoteImageUploadSupported).toBe(true)
    expect(cfg.platformImageUrlPatterns).toEqual([])
    expect(blogApi).toBeInstanceOf(WordpressRestApiAdaptor)
  })

  it("keeps WordPress remote image upload capability over stale stored values and preserves user force switch", async () => {
    mockStoredConfig({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/xmlrpc.php",
      username: "user",
      password: "pass",
      remoteImageUploadSupported: false,
      platformImageUrlPatterns: ["^https?://stale\\.example\\.com/"],
      forceUploadRemoteImages: true,
    })

    const { cfg } = await useWordpressApi(PLATFORM_KEY)

    expect(cfg.remoteImageUploadSupported).toBe(true)
    expect(cfg.platformImageUrlPatterns).toEqual([])
    expect(cfg.forceUploadRemoteImages).toBe(true)
  })
})
