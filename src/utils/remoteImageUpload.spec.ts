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
  buildRemoteImageName,
  describeRemoteImageError,
  extractRemoteImageUrls,
  isForceUploadRemoteImagesEnabled,
  isPlatformImageUrl,
  isSupportedRemoteImageMime,
  replaceMarkdownImageUrls,
  toDownloadableImageUrl,
} from "~/src/utils/remoteImageUpload.ts"

describe("extractRemoteImageUrls", () => {
  it("finds Markdown and HTML external images, keeps query strings and de-duplicates", () => {
    const markdown = [
      "![png](https://cdn.example.com/a.png)",
      "![webp](https://cdn.example.com/b.webp?x-oss-process=image/resize,w_100)",
      '<img src="https://cdn.example.com/c.jpg?cache=1" />',
      "![again](https://cdn.example.com/a.png)",
    ].join("\n")

    expect(extractRemoteImageUrls(markdown)).toEqual([
      "https://cdn.example.com/a.png",
      "https://cdn.example.com/b.webp?x-oss-process=image/resize,w_100",
      "https://cdn.example.com/c.jpg?cache=1",
    ])
  })

  it("ignores local assets, data URLs, siyuan links and excluded origins", () => {
    const markdown = [
      "![local](assets/local.png)",
      "![data](data:image/png;base64,AAAA)",
      "![kernel](http://127.0.0.1:6806/assets/kernel.png)",
      "![outside](https://cdn.example.com/keep.png)",
    ].join("\n")

    expect(
      extractRemoteImageUrls(markdown, { excludeUrlPrefixes: ["http://127.0.0.1:6806"] })
    ).toEqual(["https://cdn.example.com/keep.png"])
  })

  it("accepts protocol-relative URLs and normalizes them for download", () => {
    expect(extractRemoteImageUrls("![x](//cdn.example.com/a.png)")).toEqual(["//cdn.example.com/a.png"])
    expect(toDownloadableImageUrl("//cdn.example.com/a.png")).toBe("https://cdn.example.com/a.png")
  })
})

describe("isPlatformImageUrl", () => {
  const cnblogs = {
    home: "https://www.cnblogs.com/demo",
    apiUrl: "https://rpc.cnblogs.com/metaweblog/demo",
    platformImageUrlPatterns: ["^https?://([a-z0-9-]+\\.)*cnblogs\\.com/"],
  }

  it("treats cnblogs subdomains as already hosted on the platform", () => {
    expect(isPlatformImageUrl("https://img2024.cnblogs.com/blog/1/a.png", cnblogs)).toBe(true)
    expect(isPlatformImageUrl("https://www.cnblogs.com/images/a.png", cnblogs)).toBe(true)
  })

  it("does not treat third-party images or lookalike domains as platform images", () => {
    expect(isPlatformImageUrl("https://cdn.example.com/a.png", cnblogs)).toBe(false)
    expect(isPlatformImageUrl("https://cnblogs.com.evil.example/a.png", cnblogs)).toBe(false)
  })

  it("matches platform URL patterns for protocol-relative images", () => {
    expect(isPlatformImageUrl("//img2024.cnblogs.com/blog/1/a.png", cnblogs)).toBe(true)
    expect(
      isPlatformImageUrl("//pic4.zhimg.com/v2-a.png", {
        home: "https://zhuanlan.zhihu.com",
        platformImageUrlPatterns: ["^https?://([a-z0-9-]+\\.)*zhimg\\.com/"],
      })
    ).toBe(true)
  })

  it("falls back to same-site comparison when no pattern is declared", () => {
    expect(
      isPlatformImageUrl("https://img.example.com/a.png", { home: "https://example.com" })
    ).toBe(true)
    expect(
      isPlatformImageUrl("https://other.example.net/a.png", { home: "https://example.com" })
    ).toBe(false)
  })
})

describe("remote image upload helpers", () => {
  it("requires both the platform capability and the user switch", () => {
    expect(isForceUploadRemoteImagesEnabled({ remoteImageUploadSupported: true })).toBe(false)
    expect(isForceUploadRemoteImagesEnabled({ forceUploadRemoteImages: true })).toBe(false)
    expect(
      isForceUploadRemoteImagesEnabled({ remoteImageUploadSupported: true, forceUploadRemoteImages: true })
    ).toBe(true)
  })

  it("builds a collision-resistant file name and fills the extension from MIME", () => {
    expect(buildRemoteImageName("https://cdn.example.com/a/cat.png?x=1", "image/png", "abcd1234")).toBe(
      "cat-abcd1234.png"
    )
    expect(buildRemoteImageName("https://cdn.example.com/image?id=1", "image/webp", "abcd1234")).toBe(
      "image-abcd1234.webp"
    )
    expect(buildRemoteImageName("https://cdn.example.com/", "image/png", "abcd1234")).toBe(
      "remote-image-abcd1234.png"
    )
  })

  it("accepts unknown/octet-stream MIME but rejects obvious non-image responses", () => {
    expect(isSupportedRemoteImageMime("image/png")).toBe(true)
    expect(isSupportedRemoteImageMime("application/octet-stream")).toBe(true)
    expect(isSupportedRemoteImageMime("")).toBe(true)
    expect(isSupportedRemoteImageMime("text/html; charset=utf-8")).toBe(false)
    expect(isSupportedRemoteImageMime("application/json")).toBe(false)
  })

  it("translates hotlink, missing, oversized and timeout errors", () => {
    expect(describeRemoteImageError(new Error("图片读取失败：请求返回 HTTP 403"))).toContain("防盗链")
    expect(describeRemoteImageError(new Error("图片读取失败：请求返回 HTTP 404"))).toContain("不存在")
    expect(describeRemoteImageError(new Error("HTTP 413 Payload Too Large"))).toContain("过大")
    expect(describeRemoteImageError(new Error("request timeout"))).toContain("超时")
    expect(describeRemoteImageError(new Error("Failed to fetch"))).toContain("跨域")
  })

  it("replaces only mapped links in one pass, longest URL first", () => {
    const markdown = [
      "![a](https://cdn.example.com/a.png)",
      "![b](https://cdn.example.com/a.png?v=2)",
      "![c](https://cdn.example.com/fail.png)",
    ].join("\n")
    const replaced = replaceMarkdownImageUrls(markdown, {
      "https://cdn.example.com/a.png": "https://img.cnblogs.com/a.png",
      "https://cdn.example.com/a.png?v=2": "https://img.cnblogs.com/a-2.png",
    })

    expect(replaced).toContain("https://img.cnblogs.com/a.png")
    expect(replaced).toContain("https://img.cnblogs.com/a-2.png")
    expect(replaced).toContain("https://cdn.example.com/fail.png")
    expect(replaced).not.toContain("https://cdn.example.com/a.png)")
  })
})
