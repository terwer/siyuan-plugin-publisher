/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import type { BlogConfig } from "zhi-blog-api"
import {
  isForceUploadRemoteImagesEnabled,
  isPlatformImageUrl,
  type RemoteImageUploadConfig,
} from "~/src/utils/remoteImageUpload.ts"

// MetaWeblog 系
import { MetaweblogConfig } from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import { CnblogsConfig } from "~/src/adaptors/api/cnblogs/cnblogsConfig.ts"
import { TypechoConfig } from "~/src/adaptors/api/typecho/typechoConfig.ts"
import { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import { WordpressdotcomConfig } from "~/src/adaptors/api/wordpress-dot-com/wordpressdotcomConfig.ts"
// 各自实现平台图床的 API 平台
import { HaloConfig } from "~/src/adaptors/api/halo/HaloConfig.ts"
// 网页授权平台
import { ZhihuConfig } from "~/src/adaptors/web/zhihu/zhihuConfig.ts"
import { CsdnConfig } from "~/src/adaptors/web/csdn/csdnConfig.ts"
import { WechatConfig } from "~/src/adaptors/web/wechat/wechatConfig.ts"
import { JianshuConfig } from "~/src/adaptors/web/jianshu/jianshuConfig.ts"
import { YuquewebConfig } from "~/src/adaptors/web/yuqueweb/YuquewebConfig.ts"
import { BilibiliConfig } from "~/src/adaptors/web/bilibili/bilibiliConfig.ts"
import { JuejinConfig } from "~/src/adaptors/web/juejin/juejinConfig.ts"
import { HalowebConfig } from "~/src/adaptors/web/haloweb/HalowebConfig.ts"
// 暂缓 / 不支持平台
import { JvueConfig } from "~/src/adaptors/api/jvue/jvueConfig.ts"
import { NotionConfig } from "~/src/adaptors/api/notion/notionConfig.ts"
import { TelegraphConfig } from "~/src/adaptors/api/telegraph/telegraphConfig.ts"
import { YuqueConfig } from "~/src/adaptors/api/yuque/yuqueConfig.ts"
import { ConfluenceConfig } from "~/src/adaptors/api/confluence/confluenceConfig.ts"
import { XiaohongshuConfig } from "~/src/adaptors/web/xiaohongshu/xiaohongshuConfig.ts"
import { LocalSystemConfig } from "~/src/adaptors/fs/LocalSystem/LocalSystemConfig.ts"
import { HexoConfig } from "~/src/adaptors/api/hexo/hexoConfig.ts"

const thirdPartyImage = "https://cdn.example.com/third-party/image.png"

const createHaloConfig = () => {
  const cfg = new HaloConfig("admin", "password")
  cfg.home = "https://halo.example.com"
  cfg.apiUrl = "https://halo.example.com"
  return cfg
}

interface EnabledPlatformCase {
  name: string
  createConfig: () => BlogConfig & RemoteImageUploadConfig
  platformImages: string[]
}

/**
 * 阶段 B 已声明支持「外链图片转存到平台图床」的平台。
 *
 * 每个平台都覆盖：配置声明 → 平台图床 URL 命中跳过 → 第三方图片不误判。
 */
const enabledPlatforms: EnabledPlatformCase[] = [
  {
    name: "Cnblogs",
    createConfig: () => new CnblogsConfig("https://rpc.cnblogs.com/metaweblog/demo", "user", "token"),
    platformImages: ["https://img2024.cnblogs.com/blog/1/a.png", "https://www.cnblogs.com/images/a.png"],
  },
  {
    name: "Zhihu",
    createConfig: () => new ZhihuConfig("", "cookie"),
    platformImages: [
      "https://pic4.zhimg.com/v2-abc.png",
      "https://pic1.zhimg.com/v2-abc_1440w.jpg",
      "https://www.zhihu.com/equation?tex=a",
      "//pic4.zhimg.com/v2-protocol-relative.png",
    ],
  },
  {
    name: "CSDN",
    createConfig: () => new CsdnConfig("", "cookie"),
    platformImages: [
      "https://i-blog.csdnimg.cn/direct/a.png",
      "https://img-blog.csdnimg.cn/2026/a.png",
      "https://imgservice.csdn.net/a.png",
    ],
  },
  {
    name: "Wechat",
    createConfig: () => new WechatConfig("", "cookie"),
    platformImages: ["https://mmbiz.qpic.cn/mmbiz_png/abc/0?wx_fmt=png"],
  },
  {
    name: "Jianshu",
    createConfig: () => new JianshuConfig("", "cookie"),
    platformImages: ["https://upload-images.jianshu.io/upload_images/16941800-a.png"],
  },
  {
    name: "Yuqueweb",
    createConfig: () => new YuquewebConfig("cookie"),
    platformImages: ["https://cdn.nlark.com/yuque/0/2026/png/26260900/a.png"],
  },
  {
    name: "Bilibili",
    createConfig: () => new BilibiliConfig("cookie"),
    platformImages: ["https://i0.hdslb.com/bfs/new_dyn/a.png", "https://archive.biliimg.com/bfs/a.png"],
  },
  {
    name: "Juejin",
    createConfig: () => new JuejinConfig("", "cookie"),
    platformImages: [
      "https://p3-xtjj-sign.byteimg.com/tos-cn-i-73owjymdk6/a.png",
      "https://p0-xtjj-private.juejin.cn/tos-cn-i-73owjymdk6/a.png",
    ],
  },
  {
    name: "Wordpress",
    createConfig: () => new WordpressConfig("https://blog.example.com", "user", "pass"),
    platformImages: ["https://blog.example.com/wp-content/uploads/2026/09/a.png"],
  },
  {
    name: "Wordpressdotcom",
    createConfig: () => new WordpressdotcomConfig("https://demo.wordpress.com", "user", "pass"),
    platformImages: ["https://demo.wordpress.com/wp-content/uploads/2026/09/a.png"],
  },
  {
    name: "Typecho",
    createConfig: () => new TypechoConfig("https://blog.example.com", "user", "pass"),
    platformImages: ["https://blog.example.com/usr/uploads/2026/09/a.png"],
  },
  {
    name: "Metaweblog",
    createConfig: () =>
      new MetaweblogConfig("https://demo.example.com", "https://demo.example.com/xmlrpc", "user", "pass"),
    platformImages: ["https://demo.example.com/usr/uploads/2026/09/a.png"],
  },
  {
    name: "Halo",
    createConfig: createHaloConfig,
    platformImages: ["https://halo.example.com/upload/a.png"],
  },
  {
    name: "Haloweb",
    createConfig: () => new HalowebConfig("https://halo.example.com"),
    platformImages: ["https://halo.example.com/upload/a.png"],
  },
]

describe("外链图片转存平台能力声明", () => {
  it.each(enabledPlatforms)("$name 声明支持外链转存并识别平台图床 URL", ({ name, createConfig, platformImages }) => {
    const cfg = createConfig()

    expect(cfg.remoteImageUploadSupported, `${name} remoteImageUploadSupported`).toBe(true)
    expect(cfg.forceUploadRemoteImages, `${name} forceUploadRemoteImages 默认关闭`).toBe(false)
    expect(Array.isArray(cfg.platformImageUrlPatterns), `${name} platformImageUrlPatterns`).toBe(true)
    expect(isForceUploadRemoteImagesEnabled({ ...cfg, forceUploadRemoteImages: true })).toBe(true)

    for (const url of platformImages) {
      expect(isPlatformImageUrl(url, cfg), `${name} 应跳过平台图床图片：${url}`).toBe(true)
    }
    expect(isPlatformImageUrl(thirdPartyImage, cfg), `${name} 不应误判第三方图片`).toBe(false)
  })
})

describe("暂缓或不支持外链转存的平台保持关闭", () => {
  const disabledPlatforms: Array<{ name: string; createConfig: () => BlogConfig & RemoteImageUploadConfig }> = [
    { name: "Jvue", createConfig: () => new JvueConfig("https://demo.example.com", "https://demo.example.com/xmlrpc", "user", "pass") },
    { name: "Notion", createConfig: () => new NotionConfig("token") },
    { name: "Telegraph", createConfig: () => new TelegraphConfig("https://telegra.ph", "token") },
    { name: "Yuque API", createConfig: () => new YuqueConfig("user", "token") },
    {
      name: "Confluence",
      createConfig: () => new ConfluenceConfig("https://wiki.example.com", "https://wiki.example.com", "token"),
    },
    { name: "Xiaohongshu", createConfig: () => new XiaohongshuConfig("user", "cookie") },
    { name: "LocalSystem", createConfig: () => new LocalSystemConfig() },
    { name: "GitHub 系（Hexo）", createConfig: () => new HexoConfig("user", "token", "repo", "main") },
  ]

  it.each(disabledPlatforms)("$name 不声明外链转存，强制开关不生效", ({ name, createConfig }) => {
    const cfg = createConfig()

    expect(cfg.remoteImageUploadSupported, `${name} 应保持关闭`).not.toBe(true)
    expect(isForceUploadRemoteImagesEnabled({ ...cfg, forceUploadRemoteImages: true })).toBe(false)
  })
})
