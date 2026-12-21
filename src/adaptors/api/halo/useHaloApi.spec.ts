/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"
import { CoverMode } from "zhi-blog-api"
import { HaloConfig } from "~/src/adaptors/api/halo/HaloConfig.ts"
import { useHaloApi } from "~/src/adaptors/api/halo/useHaloApi.ts"

const mockGetSetting = vi.hoisted(() => vi.fn())
const mockHaloApiAdaptor = vi.hoisted(() => vi.fn())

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

vi.mock("~/src/adaptors/api/halo/HaloApiAdaptor.ts", () => ({
  HaloApiAdaptor: mockHaloApiAdaptor,
}))

vi.mock("~/src/publisherAppInstance.ts", () => ({
  PublisherAppInstance: class PublisherAppInstance {},
}))

const PLATFORM_KEY = "common_Halo"

describe("useHaloApi", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("corrects legacy stored cover capability flags to enabled with URL cover mode", async () => {
    mockGetSetting.mockResolvedValue({
      [PLATFORM_KEY]: JSON.stringify({
        home: "https://halo.example.com",
        apiUrl: "https://halo.example.com",
        username: "admin",
        password: "token",
        posidKey: "custom-common_Halo-post-id",
        featuredImageEnabled: false,
        coverEnabled: false,
        coverMode: CoverMode.Upload,
      }),
    })

    const { cfg, blogApi } = await useHaloApi(PLATFORM_KEY)

    expect(cfg.featuredImageEnabled).toBe(true)
    expect(cfg.coverEnabled).toBe(true)
    expect(cfg.coverMode).toBe(CoverMode.Url)
    expect(mockHaloApiAdaptor).toHaveBeenCalledWith(expect.any(Object), cfg)
    expect(blogApi).toBeTruthy()
  })

  it("corrects a plain legacy config object passed as newCfg", async () => {
    const legacyCfg = {
      ...new HaloConfig("admin", "token"),
      featuredImageEnabled: false,
      coverEnabled: false,
      coverMode: CoverMode.Upload,
      posidKey: "custom-common_Halo-post-id",
    } as HaloConfig

    const { cfg } = await useHaloApi(PLATFORM_KEY, legacyCfg)

    expect(cfg.featuredImageEnabled).toBe(true)
    expect(cfg.coverEnabled).toBe(true)
    expect(cfg.coverMode).toBe(CoverMode.Url)
  })

  it("keeps HaloConfig defaults", () => {
    const defaults = new HaloConfig("admin", "token")

    expect(defaults.featuredImageEnabled).toBe(true)
    expect(defaults.coverEnabled).toBe(true)
    expect(defaults.coverMode).toBe(CoverMode.Url)
  })
})
