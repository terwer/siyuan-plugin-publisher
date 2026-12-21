/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { Attachment, MediaObject, Post, PostStatusEnum } from "zhi-blog-api"
import { StrUtil } from "zhi-common"
import { getFeaturedImage, type FeaturedImagePost } from "~/src/utils/featuredImage.ts"
import { readFeaturedImageMedia } from "~/src/utils/featuredImageMedia.ts"

/**
 * WordPress 定时发布的时钟误差余量（毫秒）。
 *
 * 发布时间需超过当前时间 1 分钟以上才按定时发布处理，避免网络/时钟误差导致刚设置的时间
 * 被判为未来而进入定时状态。
 */
export const WORDPRESS_FUTURE_CLOCK_SKEW_MS = 60_000

/**
 * WordPress 发布时间状态解析结果。
 */
export interface ResolvedWordpressPostStatus {
  /** 最终发送给 WordPress 的 post_status */
  status: string
  /** 是否定时发布（status 为 future） */
  scheduled: boolean
  /** 是否把 future 降级为 publish */
  downgradedFuture: boolean
  /** 降级告警信息 */
  warning?: string
}

/**
 * 发送状态解析所需的文章字段。
 */
export interface WordpressStatusPostLike {
  post_status?: PostStatusEnum | string
  dateCreated?: Date | string | number
}

/**
 * 特色图片上传流程所需的能力上下文。
 */
export interface WordpressFeaturedImageContext {
  /** base64 文件读取器（通常为适配器的 baseExtendApi） */
  reader: {
    readFileToBase64(url: string): Promise<any>
  }
  /** 上传媒体到平台媒体库（XML-RPC 或 REST 适配器分别注入） */
  uploadMedia: (mediaObject: MediaObject) => Promise<Attachment | undefined | null>
  /** 可选的消息提示入口 */
  pushMsg?: (options: { msg: string; timeout: number }) => Promise<unknown> | unknown
  /** 可选日志器 */
  logger?: {
    warn?: (...args: any[]) => void
    error?: (...args: any[]) => void
  }
  /** 思源内核地址（可选，未传时使用页面 origin） */
  baseUrl?: string
}

/**
 * 读取来源思源文档 ID。
 *
 * 发布链路中 `post.originalId` 由 SiYuanApiAdaptor 设置为源文档 root_id；
 * `post.postid` 会被平台文章 ID 覆盖，不能用于此目的。
 *
 * @param post - 文章
 */
export const getWordpressSourceDocId = (post?: Post): string => {
  const sourceDocId = post?.originalId
  return StrUtil.isEmptyString(sourceDocId) ? "" : String(sourceDocId).trim()
}

const toValidDate = (value: unknown): Date | undefined => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value
  }
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? undefined : date
  }
  return undefined
}

const pad2 = (value: number): string => String(value).padStart(2, "0")

/**
 * 把时间转换为 WordPress REST 使用的 UTC 时间字符串（`YYYY-MM-DDTHH:mm:ss`）。
 *
 * @param value - 日期、时间戳或可解析的时间字符串
 * @returns UTC 时间字符串；无效时间返回 `undefined`
 */
export const toWordpressDateGmt = (value: unknown): string | undefined => {
  const date = toValidDate(value)
  if (!date) {
    return undefined
  }
  return (
    `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}`
  )
}

/**
 * 把 WordPress `date_gmt` 字符串（UTC，无时区后缀）解析为 Date。
 *
 * 不使用 `date`（站点本地时间）作为首选，避免跨时区偏移。
 *
 * @param value - `date_gmt` 或 ISO 时间字符串
 */
export const parseWordpressDateGmt = (value: unknown): Date | undefined => {
  if (value instanceof Date) {
    return toValidDate(value)
  }
  if (typeof value !== "string") {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }
  // WordPress 返回的 date_gmt 形如 2025-01-01T12:00:00，没有 Z 后缀，按 UTC 解析
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)
  const normalized = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : hasTimezone
      ? trimmed
      : trimmed.replace(" ", "T")
  return toValidDate(normalized)
}

/**
 * 把 WordPress 状态字符串转换为 PostStatusEnum。
 *
 * @param status - WordPress 或通用状态字符串
 */
export const mapWordpressStatusToPostStatus = (
  status?: PostStatusEnum | string
): PostStatusEnum | undefined => {
  const value = typeof status === "string" ? status.trim().toLowerCase() : ""
  switch (value) {
    case "new":
      return PostStatusEnum.PostStatusEnum_New
    case "publish":
      return PostStatusEnum.PostStatusEnum_Publish
    case "pending":
      return PostStatusEnum.PostStatusEnum_Pending
    case "draft":
      return PostStatusEnum.PostStatusEnum_Draft
    case "auto-draft":
      return PostStatusEnum.PostStatusEnum_AutoDraft
    case "future":
      return PostStatusEnum.PostStatusEnum_Future
    case "private":
      return PostStatusEnum.PostStatusEnum_Private
    case "trash":
      return PostStatusEnum.PostStatusEnum_Trash
    default:
      return undefined
  }
}

/**
 * 把 PostStatusEnum 或状态字符串映射为 WordPress 状态字符串（小写）。
 *
 * @param status - 状态
 */
export const mapPostStatusToWordpressStatus = (status?: PostStatusEnum | string): string => {
  return typeof status === "string" ? status.trim().toLowerCase() : ""
}

/**
 * 解析最终要发送给 WordPress 的 post_status。
 *
 * 规则：
 * - `publish === false` → `draft`；
 * - 状态为空、`new`、`auto-draft` → 默认 `publish`（`publish === false` 时已为草稿）；
 * - `draft` 且 `publish === true` → 提升为 `publish`；
 * - 其余状态（`pending`、`private`、`future` 等）保留；
 * - 最终状态为 `publish` 且发布时间在未来（超过 1 分钟时钟误差）→ `future`；
 * - 最终状态为 `future` 但发布时间不在未来 → 降级为 `publish` 并给出告警。
 *
 * @param post - 文章
 * @param publish - 调用方显式指定的发布标记
 * @param now - 当前时间（便于测试注入）
 */
export const resolveWordpressPostStatus = (
  post: WordpressStatusPostLike,
  publish?: boolean,
  now: Date = new Date()
): ResolvedWordpressPostStatus => {
  const rawStatus = mapPostStatusToWordpressStatus(post?.post_status)

  let status: string
  if (publish === false) {
    status = "draft"
  } else if (rawStatus === "draft") {
    status = publish === true ? "publish" : "draft"
  } else if (!rawStatus || rawStatus === "new" || rawStatus === "auto-draft") {
    status = "publish"
  } else {
    status = rawStatus
  }

  const date = toValidDate(post?.dateCreated)
  const isFuture = date !== undefined && date.getTime() > now.getTime() + WORDPRESS_FUTURE_CLOCK_SKEW_MS

  if (status === "future") {
    if (!isFuture) {
      return {
        status: "publish",
        scheduled: false,
        downgradedFuture: true,
        warning: "WordPress 定时发布时间不在未来，已降级为立即发布",
      }
    }
    return {
      status: "future",
      scheduled: true,
      downgradedFuture: false,
    }
  }

  if (status === "publish" && isFuture) {
    return {
      status: "future",
      scheduled: true,
      downgradedFuture: false,
    }
  }

  return {
    status,
    scheduled: false,
    downgradedFuture: false,
  }
}

/**
 * 上传特色图片到 WordPress 媒体库并返回附件 ID。
 *
 * @param imageUrl - 特色图片地址
 * @param post - 文章
 * @param context - 上传能力上下文
 */
export const uploadWordpressFeaturedImage = async (
  imageUrl: string,
  post: Post,
  context: WordpressFeaturedImageContext
): Promise<string> => {
  const media = await readFeaturedImageMedia(context.reader, imageUrl, context.baseUrl)
  const mediaObject = new MediaObject(media.name, media.mimeType, media.bits)
  mediaObject.post = post

  const attachment = await context.uploadMedia(mediaObject)
  const attachmentId = attachment?.attachment_id ?? attachment?.id
  if (attachmentId === undefined || attachmentId === null || String(attachmentId).trim() === "") {
    throw new Error("媒体库未返回附件 ID")
  }
  return String(attachmentId)
}

/**
 * 准备 WordPress 特色图片：读取并上传图片，记录附件 ID。
 *
 * 特色图片是正文之外的附加能力，失败不阻断正文发布：
 * 原因记到文章上并提示用户，正文照常提交。
 *
 * @param post - 文章
 * @param context - 上传能力上下文
 */
export const prepareWordpressFeaturedImage = async (
  post: Post,
  context: WordpressFeaturedImageContext
): Promise<void> => {
  const featuredPost = post as FeaturedImagePost
  featuredPost.featuredImageAttachmentId = undefined
  featuredPost.featuredImageError = undefined

  // 通用封面解析结果优先；没有时兼容旧的 featuredImage 表单字段
  const featuredImage = StrUtil.isEmptyString(post.cover) ? getFeaturedImage(post) : post.cover
  if (StrUtil.isEmptyString(featuredImage)) {
    return
  }

  // 图片自动上传策略命中跳过时（issue #2040），特色图片同样不自动上传
  if ((post as any).imageUploadSkipped === true) {
    return
  }

  try {
    featuredPost.featuredImageAttachmentId = await uploadWordpressFeaturedImage(featuredImage, post, context)
  } catch (e: any) {
    const message = e?.message || String(e)
    featuredPost.featuredImageError = `特色图片设置失败：${message}`
    context.logger?.error?.("特色图片上传失败", e)
    if (context.pushMsg) {
      try {
        await context.pushMsg({ msg: featuredPost.featuredImageError, timeout: 7000 })
      } catch {
        // 此处失败不阻断主流程
      }
    }
  }
}

/**
 * 读取 WordPress 字段值，支持字符串与 REST 的 `{ raw, rendered }` 结构。
 *
 * @param field - 字段值
 * @param preferRaw - 是否优先取 `raw`（`context=edit` 回读）
 */
export const getWordpressFieldText = (field: unknown, preferRaw: boolean = true): string => {
  if (typeof field === "string") {
    return field
  }
  if (field && typeof field === "object") {
    const record = field as Record<string, unknown>
    if (preferRaw && typeof record.raw === "string") {
      return record.raw
    }
    if (typeof record.rendered === "string") {
      return record.rendered
    }
    if (typeof record.raw === "string") {
      return record.raw
    }
  }
  return ""
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
}

/**
 * 解码 WordPress 文本中常见的 HTML 实体。
 *
 * @param text - 原始文本
 */
export const decodeWordpressHtmlEntities = (text: string): string => {
  const input = text ?? ""
  return input.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const codePoint = parseInt(entity.slice(2), 16)
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match
    }
    if (entity.startsWith("#")) {
      const codePoint = parseInt(entity.slice(1), 10)
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match
    }
    const named = NAMED_HTML_ENTITIES[entity.toLowerCase()]
    return named !== undefined ? named : match
  })
}

/**
 * 去除 HTML 标签并解码实体，得到可阅读的纯文本。
 *
 * @param html - HTML 文本
 */
export const stripWordpressHtmlTags = (html: string): string => {
  return decodeWordpressHtmlEntities((html ?? "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim()
}

/**
 * 规范化 WordPress slug：去除首尾空白。
 *
 * @param slug - 原始 slug
 */
export const normalizeWordpressSlug = (slug: unknown): string => {
  return typeof slug === "string" ? slug.trim() : ""
}
