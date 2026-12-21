/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it, vi } from "vitest"
import { MediaObject, Post, PostStatusEnum } from "zhi-blog-api"
import {
  decodeWordpressHtmlEntities,
  getWordpressFieldText,
  getWordpressSourceDocId,
  mapPostStatusToWordpressStatus,
  mapWordpressStatusToPostStatus,
  normalizeWordpressSlug,
  parseWordpressDateGmt,
  prepareWordpressFeaturedImage,
  resolveWordpressPostStatus,
  stripWordpressHtmlTags,
  toWordpressDateGmt,
  WORDPRESS_FUTURE_CLOCK_SKEW_MS,
  type WordpressFeaturedImageContext,
} from "~/src/adaptors/api/wordpress/wordpressShared.ts"
import type { FeaturedImagePost } from "~/src/utils/featuredImage.ts"

const createFeaturedContext = (
  uploadResult: any = { attachment_id: "42" },
  overrides: Partial<WordpressFeaturedImageContext> = {}
) => {
  const reader = {
    readFileToBase64: vi.fn(async () => ({
      imageName: "cover.png?x=1",
      mimeType: "image/png",
      imageBase64: "R0lGODlhAQABAAAAACw=",
    })),
  }
  const uploadMedia = vi.fn(async (_mediaObject: MediaObject) => uploadResult)
  const pushMsg = vi.fn(async () => undefined)
  const logger = { error: vi.fn(), warn: vi.fn() }
  const context: WordpressFeaturedImageContext = {
    reader,
    uploadMedia,
    pushMsg,
    logger,
    ...overrides,
  }
  return { context, reader, uploadMedia, pushMsg, logger }
}

const createPost = (extra: Partial<Post & FeaturedImagePost> = {}): Post => {
  const post = new Post()
  post.title = "标题"
  post.description = "<p>正文</p>"
  return Object.assign(post, extra)
}

describe("wordpressShared 基础辅助", () => {
  it("读取来源思源文档 ID 并去除空白", () => {
    const post = new Post()
    post.originalId = " 20250127142705-8ia5fva "
    expect(getWordpressSourceDocId(post)).toBe("20250127142705-8ia5fva")

    post.originalId = "   "
    expect(getWordpressSourceDocId(post)).toBe("")
    expect(getWordpressSourceDocId(undefined)).toBe("")
  })

  it("UTC 日期与 WordPress date_gmt 互转", () => {
    expect(toWordpressDateGmt(new Date("2026-12-22T01:02:03.456Z"))).toBe("2026-12-22T01:02:03")
    expect(toWordpressDateGmt(new Date("invalid"))).toBeUndefined()
    expect(toWordpressDateGmt(undefined)).toBeUndefined()

    expect(parseWordpressDateGmt("2026-12-22T01:02:03")?.toISOString()).toBe("2026-12-22T01:02:03.000Z")
    expect(parseWordpressDateGmt("2026-12-22T01:02:03Z")?.toISOString()).toBe("2026-12-22T01:02:03.000Z")
    expect(parseWordpressDateGmt("")).toBeUndefined()
    expect(parseWordpressDateGmt("not-a-date")).toBeUndefined()
  })

  it("WordPress 状态与 PostStatusEnum 双向映射", () => {
    expect(mapWordpressStatusToPostStatus("publish")).toBe(PostStatusEnum.PostStatusEnum_Publish)
    expect(mapWordpressStatusToPostStatus("DRAFT")).toBe(PostStatusEnum.PostStatusEnum_Draft)
    expect(mapWordpressStatusToPostStatus("pending")).toBe(PostStatusEnum.PostStatusEnum_Pending)
    expect(mapWordpressStatusToPostStatus("private")).toBe(PostStatusEnum.PostStatusEnum_Private)
    expect(mapWordpressStatusToPostStatus("future")).toBe(PostStatusEnum.PostStatusEnum_Future)
    expect(mapWordpressStatusToPostStatus("trash")).toBe(PostStatusEnum.PostStatusEnum_Trash)
    expect(mapWordpressStatusToPostStatus("unknown")).toBeUndefined()

    expect(mapPostStatusToWordpressStatus(PostStatusEnum.PostStatusEnum_Publish)).toBe("publish")
    expect(mapPostStatusToWordpressStatus(PostStatusEnum.PostStatusEnum_AutoDraft)).toBe("auto-draft")
    expect(mapPostStatusToWordpressStatus(undefined)).toBe("")
  })

  it("读取字段时优先 raw，回退 rendered", () => {
    expect(getWordpressFieldText({ raw: "原始标题", rendered: "渲染标题" })).toBe("原始标题")
    expect(getWordpressFieldText({ rendered: "渲染标题" })).toBe("渲染标题")
    expect(getWordpressFieldText({ raw: "原始标题", rendered: "渲染标题" }, false)).toBe("渲染标题")
    expect(getWordpressFieldText("纯字符串")).toBe("纯字符串")
    expect(getWordpressFieldText(undefined)).toBe("")
  })

  it("HTML 实体解码与标签清理", () => {
    expect(decodeWordpressHtmlEntities("A &amp; B &#039;C&#39; &#x4E2D; &lt;tag&gt;")).toBe("A & B 'C' 中 <tag>")
    expect(stripWordpressHtmlTags("<p>Hello&nbsp; <strong>world</strong></p>")).toBe("Hello world")
    expect(normalizeWordpressSlug("  my-slug/ ")).toBe("my-slug/")
    expect(normalizeWordpressSlug(undefined)).toBe("")
  })
})

describe("wordpressShared 发布状态解析", () => {
  const now = new Date("2026-12-22T02:00:00Z")
  const past = new Date("2026-12-20T00:00:00Z")
  const farFuture = new Date(now.getTime() + WORDPRESS_FUTURE_CLOCK_SKEW_MS + 60_000)
  const nearFuture = new Date(now.getTime() + 30_000)

  it("空状态默认发布；publish=false 强制草稿", () => {
    expect(resolveWordpressPostStatus({ dateCreated: past }, undefined, now).status).toBe("publish")
    expect(
      resolveWordpressPostStatus(
        { post_status: PostStatusEnum.PostStatusEnum_Private },
        false,
        now
      ).status
    ).toBe("draft")
  })

  it("new/auto-draft 与非显式草稿按发布处理", () => {
    expect(
      resolveWordpressPostStatus({ post_status: PostStatusEnum.PostStatusEnum_New }, undefined, now).status
    ).toBe("publish")
    expect(
      resolveWordpressPostStatus(
        { post_status: PostStatusEnum.PostStatusEnum_AutoDraft },
        true,
        now
      ).status
    ).toBe("publish")
    expect(
      resolveWordpressPostStatus(
        { post_status: PostStatusEnum.PostStatusEnum_Draft },
        true,
        now
      ).status
    ).toBe("publish")
  })

  it("草稿在未显式发布时保持草稿，其余状态保留", () => {
    expect(
      resolveWordpressPostStatus({ post_status: PostStatusEnum.PostStatusEnum_Draft }, undefined, now).status
    ).toBe("draft")
    expect(
      resolveWordpressPostStatus({ post_status: PostStatusEnum.PostStatusEnum_Pending }, true, now).status
    ).toBe("pending")
    expect(
      resolveWordpressPostStatus({ post_status: PostStatusEnum.PostStatusEnum_Private }, true, now).status
    ).toBe("private")
  })

  it("未来发布时间自动转为 future，并保留 1 分钟时钟误差", () => {
    const scheduled = resolveWordpressPostStatus(
      { post_status: PostStatusEnum.PostStatusEnum_Publish, dateCreated: farFuture },
      undefined,
      now
    )
    expect(scheduled.status).toBe("future")
    expect(scheduled.scheduled).toBe(true)
    expect(scheduled.warning).toBeUndefined()

    expect(
      resolveWordpressPostStatus(
        { post_status: PostStatusEnum.PostStatusEnum_Publish, dateCreated: nearFuture },
        undefined,
        now
      ).status
    ).toBe("publish")
  })

  it("future 但时间不在未来时降级 publish 并给出告警", () => {
    const downgraded = resolveWordpressPostStatus(
      { post_status: PostStatusEnum.PostStatusEnum_Future, dateCreated: nearFuture },
      undefined,
      now
    )
    expect(downgraded.status).toBe("publish")
    expect(downgraded.downgradedFuture).toBe(true)
    expect(downgraded.scheduled).toBe(false)
    expect(downgraded.warning).toContain("降级为立即发布")

    const noDate = resolveWordpressPostStatus(
      { post_status: PostStatusEnum.PostStatusEnum_Future },
      undefined,
      now
    )
    expect(noDate.status).toBe("publish")
    expect(noDate.downgradedFuture).toBe(true)
  })

  it("private/pending 等状态不因未来时间改为 future", () => {
    expect(
      resolveWordpressPostStatus(
        { post_status: PostStatusEnum.PostStatusEnum_Private, dateCreated: farFuture },
        undefined,
        now
      ).status
    ).toBe("private")
  })
})

describe("wordpressShared 特色图片准备", () => {
  it("上传特色图片并记录附件 ID", async () => {
    const { context, reader, uploadMedia, pushMsg } = createFeaturedContext()
    const post = createPost({ featuredImage: "assets/cover.png", featuredImageAttachmentId: "old" })

    await prepareWordpressFeaturedImage(post, context)

    const featuredPost = post as FeaturedImagePost
    expect(featuredPost.featuredImageAttachmentId).toBe("42")
    expect(featuredPost.featuredImageError).toBeUndefined()
    expect(reader.readFileToBase64).toHaveBeenCalledWith(`${window.location.origin}/assets/cover.png`)
    const media = uploadMedia.mock.calls[0][0]
    expect(media.name).toBe("cover.png")
    expect(media.type).toBe("image/png")
    expect((media.post as Post).title).toBe("标题")
    expect(pushMsg).not.toHaveBeenCalled()
  })

  it("cover 优先于 featuredImage", async () => {
    const { context, reader, uploadMedia } = createFeaturedContext()
    reader.readFileToBase64.mockResolvedValueOnce({
      imageName: "cover.jpg",
      mimeType: "image/jpeg",
      imageBase64: "R0lGODlhAQABAAAAACw=",
    })
    const post = createPost({
      cover: "https://cdn.example.com/cover.jpg",
      featuredImage: "assets/fallback.png",
    })

    await prepareWordpressFeaturedImage(post, context)

    expect(reader.readFileToBase64).toHaveBeenCalledWith("https://cdn.example.com/cover.jpg")
    expect(uploadMedia.mock.calls[0][0].name).toBe("cover.jpg")
  })

  it("兼容只返回 id 的附件对象", async () => {
    const { context } = createFeaturedContext({ id: "77" })
    const post = createPost({ featuredImage: "assets/cover.png" })

    await prepareWordpressFeaturedImage(post, context)

    expect((post as FeaturedImagePost).featuredImageAttachmentId).toBe("77")
  })

  it("未设置特色图片或命中跳过策略时不读取、不上传", async () => {
    const { context, reader, uploadMedia } = createFeaturedContext()
    const emptyPost = createPost({ featuredImageAttachmentId: "old" })
    await prepareWordpressFeaturedImage(emptyPost, context)
    expect((emptyPost as FeaturedImagePost).featuredImageAttachmentId).toBeUndefined()

    const skippedPost = createPost({ featuredImage: "assets/cover.png" })
    ;(skippedPost as any).imageUploadSkipped = true
    await prepareWordpressFeaturedImage(skippedPost, context)

    expect(reader.readFileToBase64).not.toHaveBeenCalled()
    expect(uploadMedia).not.toHaveBeenCalled()
  })

  it("上传失败不抛出，记录错误并提示用户", async () => {
    const { context, uploadMedia, pushMsg, logger } = createFeaturedContext()
    uploadMedia.mockRejectedValueOnce(new Error("上传失败"))
    const post = createPost({ featuredImage: "assets/cover.png" })

    await expect(prepareWordpressFeaturedImage(post, context)).resolves.toBeUndefined()

    expect((post as FeaturedImagePost).featuredImageAttachmentId).toBeUndefined()
    expect((post as FeaturedImagePost).featuredImageError).toBe("特色图片设置失败：上传失败")
    expect(pushMsg).toHaveBeenCalledWith({ msg: "特色图片设置失败：上传失败", timeout: 7000 })
    expect(logger.error).toHaveBeenCalled()
  })

  it("附件缺少 ID 时视为上传失败，提示不阻断", async () => {
    const { context, pushMsg } = createFeaturedContext({ url: "https://cdn.example.com/cover.png" })
    const post = createPost({ featuredImage: "assets/cover.png" })

    await prepareWordpressFeaturedImage(post, context)

    expect((post as FeaturedImagePost).featuredImageError).toContain("媒体库未返回附件 ID")
    expect(pushMsg).toHaveBeenCalledTimes(1)
  })

  it("提示自身失败时不影响后续流程", async () => {
    const { context, pushMsg } = createFeaturedContext()
    pushMsg.mockRejectedValueOnce(new Error("提示失败"))
    const post = createPost({ featuredImage: "assets/cover.png" })

    await expect(prepareWordpressFeaturedImage(post, context)).resolves.toBeUndefined()
    expect((post as FeaturedImagePost).featuredImageAttachmentId).toBe("42")
  })
})
