/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { WordpressdotcomConfig } from "~/src/adaptors/api/wordpress-dot-com/wordpressdotcomConfig.ts"
import { useWordpressdotcomApi } from "~/src/adaptors/api/wordpress-dot-com/useWordpressdotcomApi.ts"

const mockGetSetting = vi.hoisted(() => vi.fn())
const mockWordpressdotcomApiAdaptor = vi.hoisted(() => vi.fn())
const mockMergeState = vi.hoisted(() => ({ returnEmpty: false }))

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

vi.mock("~/src/adaptors/api/wordpress-dot-com/wordpressdotcomApiAdaptor.ts", () => ({
  WordpressdotcomApiAdaptor: mockWordpressdotcomApiAdaptor,
}))

vi.mock("~/src/publisherAppInstance.ts", () => ({
  PublisherAppInstance: class PublisherAppInstance {},
}))

vi.mock("~/src/adaptors/api/base/configMergeUtil.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/src/adaptors/api/base/configMergeUtil.ts")>()
  return {
    ...actual,
    safeMergeConfig: (...args: any[]) =>
      mockMergeState.returnEmpty ? ({} as any) : (actual.safeMergeConfig as any)(...args),
  }
})

const PLATFORM_KEY = "wordpress_Wordpressdotcom"
const ENV_KEYS = [
  "VITE_WORDPRESS_API_URL",
  "VITE_WORDPRESS_USERNAME",
  "VITE_WORDPRESS_AUTH_TOKEN",
  "VITE_MIDDLEWARE_URL",
] as const
const originalEnv: Record<string, string | undefined> = {}

describe("useWordpressdotcomApi", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMergeState.returnEmpty = false
    for (const key of ENV_KEYS) {
      originalEnv[key] = process.env[key]
    }
  })

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = originalEnv[key]
      }
    }
  })

  it("creates a WordpressdotcomConfig with host-session fetch, CORS proxy and MetaWeblog capability bits", async () => {
    mockGetSetting.mockResolvedValue({
      [PLATFORM_KEY]: JSON.stringify({
        home: "https://demo.wordpress.com",
        apiUrl: "https://demo.wordpress.com/xmlrpc.php",
        username: "user",
        password: "token",
        posidKey: "custom-wordpress_Wordpressdotcom-post-id",
        // 旧存储里可能残留与协议族标准不一致的能力位，应被运行时兜底纠正
        postStatusEnabled: false,
        publishTimeEnabled: true,
        featuredImageEnabled: true,
      }),
    })

    const { cfg, blogApi } = await useWordpressdotcomApi(PLATFORM_KEY)

    expect(cfg).toBeInstanceOf(WordpressdotcomConfig)
    expect(cfg.isHostSessionFetch).toBe(true)
    expect(cfg.isCorsProxy).toBe(true)
    expect(cfg.postStatusEnabled).toBe(true)
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(cfg.featuredImageEnabled).toBe(false)
    expect(mockWordpressdotcomApiAdaptor).toHaveBeenCalledWith(expect.any(Object), cfg)
    expect(blogApi).toBeTruthy()
  })

  it("instantiates WordpressdotcomConfig (not WordpressConfig) when the stored configuration is empty", async () => {
    mockMergeState.returnEmpty = true
    mockGetSetting.mockResolvedValue({})
    process.env.VITE_WORDPRESS_API_URL = "https://env.wordpress.com"
    process.env.VITE_WORDPRESS_USERNAME = "env-user"
    process.env.VITE_WORDPRESS_AUTH_TOKEN = "env-token"
    process.env.VITE_MIDDLEWARE_URL = "https://proxy.example.com"

    const { cfg } = await useWordpressdotcomApi(PLATFORM_KEY)

    expect(cfg).toBeInstanceOf(WordpressdotcomConfig)
    expect(cfg.home).toBe("https://env.wordpress.com")
    expect(cfg.apiUrl).toBe("https://env.wordpress.com/xmlrpc.php")
    expect(cfg.isHostSessionFetch).toBe(true)
    expect(cfg.isCorsProxy).toBe(true)
    expect(cfg.postStatusEnabled).toBe(true)
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(cfg.featuredImageEnabled).toBe(false)
  })

  it("keeps WordpressdotcomConfig defaults", () => {
    const defaults = new WordpressdotcomConfig("https://demo.wordpress.com", "user", "token")

    expect(defaults.isHostSessionFetch).toBe(true)
    expect(defaults.isCorsProxy).toBe(true)
    expect(defaults.postStatusEnabled).toBe(true)
    expect(defaults.publishTimeEnabled).toBe(false)
    expect(defaults.featuredImageEnabled).toBe(false)
  })
})
