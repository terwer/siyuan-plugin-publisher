/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import path from "path"
import { beforeAll, describe, expect, it, vi } from "vitest"
import { MediaObject, Post } from "zhi-blog-api"
import { BilibiliConfig } from "~/src/adaptors/web/bilibili/bilibiliConfig.ts"
import { BilibiliWebAdaptor } from "~/src/adaptors/web/bilibili/bilibiliWebAdaptor.ts"

const createPngBytes = (width: number, height: number, extraBytes = 1000): Uint8Array => {
  const bytes = new Uint8Array(24 + extraBytes)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width, false)
  view.setUint32(20, height, false)
  return bytes
}

const createTestAdaptor = () => {
  const cfg = new BilibiliConfig("bili_jct=csrf-token")
  const adaptor = new BilibiliWebAdaptor({} as any, cfg)
  ;(adaptor as any).bilibiliMetaDataCfg = { metadata: { uid: 123456 } }
  return adaptor
}

describe("BilibiliWebAdaptor 图片真实尺寸全链路", () => {
  beforeAll(() => {
    const moduleBase = path.resolve()
    require(path.join(moduleBase, "public/libs/lute/lute-1.7.5-20230410.min.js"))
  })

  it("uploadFile 解析并缓存真实图片宽高与大小，addPost / editPost / addDraft 全部使用真实参数", async () => {
    const adaptor = createTestAdaptor()
    const pngBytes = createPngBytes(680, 986, 1000) // 总计 1024 字节 = 1 KB
    const uploadedUrl = "https://i0.hdslb.com/bfs/new_dyn/test-portrait.png"

    const bilibiliFormFetch = vi.fn(async (url: string, _formData?: FormData) => {
      if (url === "/x/article/creative/article/upcover") {
        return { code: 0, data: { url: uploadedUrl } }
      }
      return { code: 0, data: {} }
    })
    const capturedPayloads: Array<{ url: string; body: any }> = []
    const bilibiliFetch = vi.fn(async (url: string, _headers: any, params: any) => {
      capturedPayloads.push({ url, body: JSON.parse(params) })
      return { code: 0, data: { dyn_id_str: "999", dyn_type: 64, dyn_rid: 888 } }
    })
    const readFileToBase64 = vi.fn()

    ;(adaptor as any).bilibiliFormFetch = bilibiliFormFetch
    ;(adaptor as any).bilibiliFetch = bilibiliFetch
    ;(adaptor as any).baseExtendApi = { readFileToBase64 }

    const media = new MediaObject("test-portrait.png", "image/png", pngBytes)
    const uploadRes = await adaptor.uploadFile(media)
    expect(uploadRes).toEqual({
      id: uploadedUrl,
      object_key: uploadedUrl,
      url: uploadedUrl,
      width: 680,
      height: 986,
      size: 1024,
    })

    const post = new Post()
    post.title = "测试标题"
    post.markdown = `![竖图](${uploadedUrl})`

    // 1. 新建文章
    await adaptor.addPost(post)
    // 2. 编辑文章
    await adaptor.editPost(JSON.stringify({ dyn_id_str: "999", dyn_rid: 888 }), post)
    // 3. 保存草稿
    await (adaptor as any).addDraft(post)

    // 全部命中上传缓存，无需二次远程拉取
    expect(readFileToBase64).not.toHaveBeenCalled()

    // 校验 addPost 与 editPost 提交体
    expect(capturedPayloads).toHaveLength(2)
    for (const payload of capturedPayloads) {
      const rawContent = JSON.parse(payload.body.raw_content)
      const nativeImage = rawContent.ops.find((op: any) => op.attributes?.["native-image"])?.attributes?.[
        "native-image"
      ]
      expect(nativeImage).toMatchObject({
        url: uploadedUrl,
        width: 680,
        height: 986,
        size: 1024,
      })

      const picParagraph = payload.body.opus_req.opus.content.paragraphs.find((p: any) => p.para_type === 2)
      expect(picParagraph.pic.pics[0]).toEqual({
        url: uploadedUrl,
        width: 680,
        height: 986,
        size: 1,
      })
    }

    // 校验 addDraft 提交的 FormData content
    const draftCall = bilibiliFormFetch.mock.calls.find((call) => call[0] === "/x/article/creative/draft/addupdate")
    expect(draftCall).toBeTruthy()
    const draftFormData = draftCall![1] as FormData
    const draftContent = JSON.parse(String(draftFormData.get("content")))
    const draftNativeImage = draftContent.ops.find((op: any) => op.attributes?.["native-image"])?.attributes?.[
      "native-image"
    ]
    expect(draftNativeImage).toMatchObject({
      url: uploadedUrl,
      width: 680,
      height: 986,
      size: 1024,
    })
  })

  it("uploadFile 服务端返回真实尺寸时优先使用服务端宽高", async () => {
    const adaptor = createTestAdaptor()
    const pngBytes = createPngBytes(680, 986, 1000)
    const uploadedUrl = "https://i0.hdslb.com/bfs/new_dyn/server-sized.png"

    ;(adaptor as any).bilibiliFormFetch = vi.fn(async () => ({
      code: 0,
      data: {
        url: uploadedUrl,
        image_width: 1200,
        image_height: 800,
      },
    }))

    const uploadRes = await adaptor.uploadFile(new MediaObject("server-sized.png", "image/png", pngBytes))
    expect(uploadRes).toMatchObject({
      width: 1200,
      height: 800,
      size: 1024,
    })
  })

  it("未命中缓存的外链图片自动通过 readFileToBase64 解析真实尺寸并复用缓存", async () => {
    const adaptor = createTestAdaptor()
    const remoteUrl = "https://cdn.example.com/photo.png"
    const pngBytes = createPngBytes(1280, 720, 2024) // 总计 2048 字节 = 2 KB
    const base64Str = Buffer.from(pngBytes).toString("base64")

    const readFileToBase64 = vi.fn(async () => ({
      imageBase64: base64Str,
      mimeType: "image/png",
    }))
    const capturedBodies: any[] = []
    ;(adaptor as any).baseExtendApi = { readFileToBase64 }
    ;(adaptor as any).bilibiliFetch = vi.fn(async (_url: string, _headers: any, params: any) => {
      capturedBodies.push(JSON.parse(params))
      return { code: 0, data: { dyn_id_str: "1001", dyn_type: 64, dyn_rid: 2002 } }
    })

    const post = new Post()
    post.title = "外链图测试"
    post.markdown = `![外链横图](${remoteUrl})`

    await adaptor.addPost(post)
    await adaptor.editPost(JSON.stringify({ dyn_id_str: "1001", dyn_rid: 2002 }), post)

    // 第二次发布命中缓存，仅拉取一次
    expect(readFileToBase64).toHaveBeenCalledTimes(1)
    expect(readFileToBase64).toHaveBeenCalledWith(remoteUrl)

    const picParagraph = capturedBodies[0].opus_req.opus.content.paragraphs.find((p: any) => p.para_type === 2)
    expect(picParagraph.pic.pics[0]).toEqual({
      url: remoteUrl,
      width: 1280,
      height: 720,
      size: 2,
    })
  })

  it("外链图片获取异常或内容损坏时不阻断发布，且不注入 500x500 硬编码", async () => {
    const adaptor = createTestAdaptor()
    const failedUrl = "https://cdn.example.com/403.png"
    const invalidUrl = "https://cdn.example.com/corrupt.png"

    const readFileToBase64 = vi.fn(async (url: string) => {
      if (url === failedUrl) {
        throw new Error("403 Forbidden")
      }
      return {
        imageBase64: Buffer.from("not-an-image").toString("base64"),
        mimeType: "text/html",
      }
    })
    let submittedBody: any
    ;(adaptor as any).baseExtendApi = { readFileToBase64 }
    ;(adaptor as any).webFetch = vi.fn(async () => {
      throw new Error("403 Forbidden")
    })
    ;(adaptor as any).bilibiliFetch = vi.fn(async (_url: string, _headers: any, params: any) => {
      submittedBody = JSON.parse(params)
      return { code: 0, data: { dyn_id_str: "1002", dyn_type: 64, dyn_rid: 2003 } }
    })

    const post = new Post()
    post.title = "异常兜底测试"
    post.markdown = `![失败图](${failedUrl})\n\n![损坏图](${invalidUrl})`

    const result = await adaptor.addPost(post)
    expect(result.status).toBe("success")

    const picParagraphs = submittedBody.opus_req.opus.content.paragraphs.filter((p: any) => p.para_type === 2)
    expect(picParagraphs).toHaveLength(2)
    expect(picParagraphs[0].pic.pics[0]).toEqual({ url: failedUrl })
    expect(picParagraphs[1].pic.pics[0]).toEqual({ url: invalidUrl })

    const rawContent = JSON.parse(submittedBody.raw_content)
    const nativeImages = rawContent.ops.map((op: any) => op.attributes?.["native-image"]).filter(Boolean)
    expect(nativeImages[0]).toEqual({ alt: "失败图", url: failedUrl, status: "loaded" })
    expect(nativeImages[1]).toEqual({ alt: "损坏图", url: invalidUrl, status: "loaded" })
  })

  it("外链图片读取超时时触发兜底而不阻断发布", async () => {
    vi.useFakeTimers()
    try {
      const adaptor = createTestAdaptor()
      const slowUrl = "https://cdn.example.com/slow.png"

      ;(adaptor as any).baseExtendApi = {
        readFileToBase64: vi.fn(() => new Promise(() => {})),
      }
      let submittedBody: any
      ;(adaptor as any).bilibiliFetch = vi.fn(async (_url: string, _headers: any, params: any) => {
        submittedBody = JSON.parse(params)
        return { code: 0, data: { dyn_id_str: "1003", dyn_type: 64, dyn_rid: 2004 } }
      })

      const post = new Post()
      post.title = "超时兜底测试"
      post.markdown = `![慢图](${slowUrl})`

      const publishPromise = adaptor.addPost(post)
      await vi.advanceTimersByTimeAsync(8500)
      const result = await publishPromise

      expect(result.status).toBe("success")
      const picParagraph = submittedBody.opus_req.opus.content.paragraphs.find((p: any) => p.para_type === 2)
      expect(picParagraph.pic.pics[0]).toEqual({ url: slowUrl })
    } finally {
      vi.useRealTimers()
    }
  })

  it("B站自有CDN图片未命中缓存时携带 Referer 走 webFetch 解析真实尺寸", async () => {
    const adaptor = createTestAdaptor()
    const biliCdnUrl = "https://i0.hdslb.com/bfs/new_dyn/existing.png"
    const pngBytes = createPngBytes(680, 986, 1000)
    const base64Str = Buffer.from(pngBytes).toString("base64")

    const webFetch = vi.fn(async () => ({ status: 200, body: base64Str }))
    const readFileToBase64 = vi.fn()
    let submittedBody: any
    ;(adaptor as any).webFetch = webFetch
    ;(adaptor as any).baseExtendApi = { readFileToBase64 }
    ;(adaptor as any).bilibiliFetch = vi.fn(async (_url: string, _headers: any, params: any) => {
      submittedBody = JSON.parse(params)
      return { code: 0, data: { dyn_id_str: "1004", dyn_type: 64, dyn_rid: 2005 } }
    })

    const post = new Post()
    post.title = "B站自有CDN复用测试"
    post.markdown = `![已有B站图](${biliCdnUrl})`

    await adaptor.addPost(post)

    expect(readFileToBase64).not.toHaveBeenCalled()
    expect(webFetch).toHaveBeenCalledWith(
      biliCdnUrl,
      [expect.objectContaining({ Referer: "https://www.bilibili.com/" })],
      undefined,
      "GET",
      undefined,
      true,
      "base64",
      "base64"
    )
    const picParagraph = submittedBody.opus_req.opus.content.paragraphs.find((p: any) => p.para_type === 2)
    expect(picParagraph.pic.pics[0]).toEqual({
      url: biliCdnUrl,
      width: 680,
      height: 986,
      size: 1,
    })
  })
})
