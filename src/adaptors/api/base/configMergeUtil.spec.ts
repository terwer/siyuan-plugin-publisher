/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import { PicbedServiceTypeEnum } from "zhi-blog-api"
import { PLATFORM_CAPABILITY_FIELDS, safeMergeConfig } from "~/src/adaptors/api/base/configMergeUtil.ts"
import { CnblogsConfig } from "~/src/adaptors/api/cnblogs/cnblogsConfig.ts"
import { JvueConfig } from "~/src/adaptors/api/jvue/jvueConfig.ts"
import { ZhihuConfig } from "~/src/adaptors/web/zhihu/zhihuConfig.ts"
import { XiaohongshuConfig } from "~/src/adaptors/web/xiaohongshu/xiaohongshuConfig.ts"

const matchesAnyPattern = (patterns: string[], url: string) =>
  patterns.some((pattern) => new RegExp(pattern).test(url))

describe("safeMergeConfig 平台只读能力保护", () => {
  it("能力字段清单包含外链转存与平台图床能力位", () => {
    expect(PLATFORM_CAPABILITY_FIELDS).toEqual(
      expect.arrayContaining([
        "remoteImageUploadSupported",
        "platformImageUrlPatterns",
        "picgoPicbedSupported",
        "bundledPicbedSupported",
      ])
    )
    // 用户可配置项不属于只读能力字段
    expect(PLATFORM_CAPABILITY_FIELDS).not.toContain("picbedService")
    expect(PLATFORM_CAPABILITY_FIELDS).not.toContain("forceUploadRemoteImages")
  })

  it("存量 JSON 中的能力位 false/[] 不覆盖当前平台的声明，用户开关与图床选择保留", () => {
    const stored = JSON.stringify({
      remoteImageUploadSupported: false,
      platformImageUrlPatterns: [],
      picgoPicbedSupported: false,
      bundledPicbedSupported: false,
      forceUploadRemoteImages: true,
      picbedService: PicbedServiceTypeEnum.PicGo,
      password: "token",
    })

    const cfg = safeMergeConfig<CnblogsConfig>(stored, CnblogsConfig, [
      "https://rpc.cnblogs.com/metaweblog/demo",
      "user",
      "token",
      "",
    ])

    expect(cfg.remoteImageUploadSupported).toBe(true)
    expect(matchesAnyPattern(cfg.platformImageUrlPatterns, "https://img2024.cnblogs.com/a.png")).toBe(true)
    expect(cfg.picgoPicbedSupported).toBe(true)
    expect(cfg.bundledPicbedSupported).toBe(true)
    // 用户可配置字段按存量值保留
    expect(cfg.forceUploadRemoteImages).toBe(true)
    expect(cfg.picbedService).toBe(PicbedServiceTypeEnum.PicGo)
    expect(cfg.password).toBe("token")
  })

  it("Web 平台存量配置不会锁死能力位，用户图床设置保留", () => {
    const stored = JSON.stringify({
      remoteImageUploadSupported: false,
      platformImageUrlPatterns: [],
      picgoPicbedSupported: true,
      bundledPicbedSupported: false,
      forceUploadRemoteImages: true,
      picbedService: PicbedServiceTypeEnum.Bundled,
    })

    const cfg = safeMergeConfig<ZhihuConfig>(stored, ZhihuConfig, ["", "", ""])

    expect(cfg.remoteImageUploadSupported).toBe(true)
    expect(matchesAnyPattern(cfg.platformImageUrlPatterns, "https://pic4.zhimg.com/v2-a.png")).toBe(true)
    // 当前平台声明不支持 PicGo、支持平台图床，以当前声明为准
    expect(cfg.picgoPicbedSupported).toBe(false)
    expect(cfg.bundledPicbedSupported).toBe(true)
    expect(cfg.forceUploadRemoteImages).toBe(true)
    expect(cfg.picbedService).toBe(PicbedServiceTypeEnum.Bundled)
  })

  it("当前平台关闭的能力不会被存量 JSON 意外打开（Jvue 暂缓）", () => {
    const stored = JSON.stringify({
      remoteImageUploadSupported: true,
      platformImageUrlPatterns: ["^https?://cdn\\.example\\.com/"],
    })

    const cfg = safeMergeConfig<JvueConfig>(stored, JvueConfig, [
      "https://demo.example.com",
      "https://demo.example.com/xmlrpc",
      "user",
      "pass",
      "",
    ])

    expect(cfg.remoteImageUploadSupported).toBe(false)
    expect(cfg.platformImageUrlPatterns).toEqual([])
  })

  it("未显式声明外链转存的 Web 平台保持关闭，存量 true 不生效", () => {
    const stored = JSON.stringify({
      remoteImageUploadSupported: true,
      platformImageUrlPatterns: ["^https?://cdn\\.example\\.com/"],
    })

    const cfg = safeMergeConfig<XiaohongshuConfig>(stored, XiaohongshuConfig, ["", "", ""])

    expect(cfg.remoteImageUploadSupported).toBe(false)
    expect(cfg.platformImageUrlPatterns).toEqual([])
  })
})
