import { PicbedServiceTypeEnum } from "zhi-blog-api"
import { describe, expect, it } from "vitest"
import { CnblogsConfig } from "~/src/adaptors/api/cnblogs/cnblogsConfig.ts"

describe("CnblogsConfig", () => {
  it("defaults picbed to bundled platform upload", () => {
    const cfg = new CnblogsConfig("https://rpc.cnblogs.com/metaweblog/demo", "demo", "token")

    expect(cfg.bundledPicbedSupported).toBe(true)
    expect(cfg.picbedService).toBe(PicbedServiceTypeEnum.Bundled)
  })

  it("declares remote image transfer support with a cnblogs-hosted URL pattern", () => {
    const cfg = new CnblogsConfig("https://rpc.cnblogs.com/metaweblog/demo", "demo", "token")

    expect(cfg.remoteImageUploadSupported).toBe(true)
    expect(cfg.forceUploadRemoteImages).toBe(false)
    expect(cfg.platformImageUrlPatterns.some((pattern) => new RegExp(pattern).test("https://img2024.cnblogs.com/a.png"))).toBe(true)
  })
})
