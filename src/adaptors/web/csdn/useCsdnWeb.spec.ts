/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it, vi } from "vitest"

const stored = vi.hoisted(() => ({
  setting: {} as Record<string, any>,
}))

vi.mock("~/src/stores/usePublishSettingStore.ts", () => ({
  usePublishSettingStore: () => ({
    getSetting: async () => stored.setting,
  }),
}))

import { useCsdnWeb } from "~/src/adaptors/web/csdn/useCsdnWeb.ts"

describe("useCsdnWeb 封面能力位", () => {
  it("已保存配置里的旧默认值不会关掉封面能力", async () => {
    // 历史配置序列化过 coverEnabled:false / coverMode:"url"，只靠构造器默认值会被覆盖
    stored.setting = {
      custom_Csdn: {
        coverEnabled: false,
        coverMode: "url",
        featuredImageEnabled: false,
        password: "cookie",
      },
    }

    const { cfg } = await useCsdnWeb("custom_Csdn")

    expect(cfg.coverEnabled).toBe(true)
    expect(cfg.featuredImageEnabled).toBe(true)
  })

  it("已保存配置里的旧能力位不会关掉外链转存，用户开关与图床设置保留", async () => {
    stored.setting = {
      custom_Csdn: {
        remoteImageUploadSupported: false,
        platformImageUrlPatterns: [],
        picgoPicbedSupported: false,
        bundledPicbedSupported: false,
        forceUploadRemoteImages: true,
        picbedService: "bundled",
        password: "cookie",
      },
    }

    const { cfg } = await useCsdnWeb("custom_Csdn")

    expect(cfg.remoteImageUploadSupported).toBe(true)
    expect(cfg.platformImageUrlPatterns.some((pattern) => new RegExp(pattern).test("https://i-blog.csdnimg.cn/direct/a.png"))).toBe(true)
    expect(cfg.picgoPicbedSupported).toBe(false)
    expect(cfg.bundledPicbedSupported).toBe(true)
    expect(cfg.forceUploadRemoteImages).toBe(true)
    expect(cfg.picbedService).toBe("bundled")
  })
})
