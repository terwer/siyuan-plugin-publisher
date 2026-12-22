/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { Attachment, CategoryInfo, MediaObject, Post, TagInfo, UserBlog } from "zhi-blog-api"
import { Base64 } from "js-base64"
import { StrUtil } from "zhi-common"
import { BaseBlogApi } from "~/src/adaptors/api/base/baseBlogApi.ts"
import { createAppLogger } from "~/src/utils/appLogger.ts"
import FormDataHostUtil from "~/src/utils/FormDataHostUtil.ts"
import {
  getResponseHeaderValue,
  parseCorsReceivedHeaders,
  type ResponseHeaderMap,
} from "~/src/utils/responseHeaders.ts"
import type { IPublishCfg } from "~/src/types/IPublishCfg.ts"
import { WordpressConstants } from "~/src/adaptors/api/wordpress/wordpressConstants.ts"
import { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import {
  buildWordpressRestIndexUrl,
  buildWordpressRestUrlForStyle,
  getWordpressRestStyle,
  parseWordpressAddress,
  type WordpressRestQuery,
  type WordpressRestRouteStyle,
} from "~/src/adaptors/api/wordpress/wordpressUtils.ts"
import {
  decodeWordpressHtmlEntities,
  getWordpressFieldText,
  getWordpressSourceDocId,
  mapWordpressStatusToPostStatus,
  normalizeWordpressSlug,
  parseWordpressDateGmt,
  prepareWordpressFeaturedImage,
  resolveWordpressPostStatus,
  toWordpressDateGmt,
} from "~/src/adaptors/api/wordpress/wordpressShared.ts"
import type { FeaturedImagePost } from "~/src/utils/featuredImage.ts"

/**
 * 未注册 `siyuanid` post meta 时给用户的提示。
 */
const SIYUAN_ID_META_WARNING = "siyuanid 未写入，需要在 WordPress 注册 post meta"

type WordpressRestMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH"

interface WordpressRestResponse {
  data: any
  headers: ResponseHeaderMap | Record<string, any>
  status?: number
}

interface WordpressRestError extends Error {
  code?: string
  status?: number
  wpErrorData?: any
  params?: any
  cause?: unknown
  __wordpressRestError?: boolean
}

interface WordpressErrorPayload {
  code: string
  message: string
  data?: any
  status?: number
}

const looksLikeHtml = (text: string): boolean => {
  return /^\s*<|<!doctype\s+html|<html[\s>]|<body[\s>]|<\/html>/i.test(text)
}

const truncateText = (text: string, maxLength: number = 500): string => {
  const trimmed = (text ?? "").trim()
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength)}…` : trimmed
}

const tryParseJson = (text: string): unknown => {
  const trimmed = (text ?? "").trim()
  if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
    return undefined
  }
  try {
    return JSON.parse(trimmed)
  } catch {
    return undefined
  }
}

const createRestError = (
  message: string,
  info: {
    code?: string
    status?: number
    wpErrorData?: any
    params?: any
    cause?: unknown
  } = {}
): WordpressRestError => {
  const error = new Error(message) as WordpressRestError
  if (info.code !== undefined) {
    error.code = info.code
  }
  if (info.status !== undefined && Number.isFinite(Number(info.status))) {
    error.status = Number(info.status)
  }
  if (info.wpErrorData !== undefined) {
    error.wpErrorData = info.wpErrorData
  }
  if (info.params !== undefined) {
    error.params = info.params
  }
  if (info.cause !== undefined) {
    error.cause = info.cause
  }
  error.__wordpressRestError = true
  return error
}

const isWordpressErrorPayload = (value: unknown): value is WordpressErrorPayload => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false
  }
  const record = value as Record<string, any>
  if (typeof record.code !== "string" || typeof record.message !== "string") {
    return false
  }
  const status = Number(record.data?.status ?? record.status)
  if (Number.isFinite(status) && status >= 400) {
    return true
  }
  if (record.data && typeof record.data === "object" && !("id" in record)) {
    return true
  }
  // WordPress 错误对象通常只有 code/message/data；正常文章/用户/分类响应带有 id/slug 等字段
  return (
    !("id" in record) &&
    !("content" in record) &&
    !("title" in record) &&
    !("slug" in record) &&
    !("_embedded" in record) &&
    !("name" in record)
  )
}

const extractTermName = (term: any): string => {
  if (!term || typeof term !== "object") {
    return ""
  }
  const rawName = term.name
  if (typeof rawName === "string") {
    return decodeWordpressHtmlEntities(rawName).trim()
  }
  if (rawName && typeof rawName === "object") {
    const raw = typeof rawName.raw === "string" ? rawName.raw : rawName.rendered
    if (typeof raw === "string") {
      return decodeWordpressHtmlEntities(raw).trim()
    }
  }
  return ""
}

/**
 * WordPress REST API 适配器（纯 JSON / multipart，不依赖 XML-RPC）。
 *
 * @author terwer
 * @since 2.6.0
 */
class WordpressRestApiAdaptor extends BaseBlogApi {
  /** 已验证可用的 REST 路由风格，用于后续请求优先复用 */
  private restStyle?: WordpressRestRouteStyle

  /**
   * 初始化 WordPress REST API 适配器
   *
   * @param appInstance 应用实例
   * @param cfg 配置项
   */
  constructor(appInstance: any, cfg: WordpressConfig) {
    super(appInstance, cfg)
    this.logger = createAppLogger("wordpress-rest-api-adaptor")
    this.restStyle = getWordpressRestStyle(cfg.apiUrl)
  }

  /**
   * 检测 REST 认证是否可用。
   *
   * 请求 `GET /wp/v2/users/me?context=edit` 并校验返回对象；
   * 失败时抛出可操作的中文错误供设置页展示。
   */
  public async checkAuth(): Promise<boolean> {
    try {
      const user = await this.restFetch<any>("/users/me", { context: "edit" }, "GET")
      const hasId = user?.id !== undefined && user?.id !== null
      const hasSlug = typeof user?.slug === "string" && user.slug.trim() !== ""
      const hasUsername = typeof user?.username === "string" && user.username.trim() !== ""
      const hasName = typeof user?.name === "string" && user.name.trim() !== ""
      const isValidUser =
        user != null &&
        typeof user === "object" &&
        !Array.isArray(user) &&
        (hasId || hasSlug || hasUsername || hasName)
      if (!isValidUser) {
        throw createRestError(
          "WordPress REST API 认证失败：未能获取当前用户信息，请检查站点固定链接设置、安全插件拦截或 REST API 是否可用",
          { code: "wordpress_rest_invalid_response" }
        )
      }
      return true
    } catch (e) {
      throw this.normalizeRestError(e)
    }
  }

  public async getUsersBlogs(_keyword?: string): Promise<UserBlog[]> {
    let root: any = null
    try {
      root = await this.restFetchIndex()
    } catch (e) {
      // 根索引只用于读取站点名称/地址；失败不阻断用户信息读取
      const normalized = this.normalizeRestError(e)
      this.logger.warn(`读取 WordPress REST 根索引失败：${normalized.message}`)
    }

    const user = await this.restFetch<any>("/users/me", { context: "edit" }, "GET")
    if (!user || typeof user !== "object" || Array.isArray(user)) {
      throw createRestError("WordPress REST API 未返回有效的用户信息")
    }

    const userBlog = new UserBlog()
    userBlog.blogid = StrUtil.isEmptyString(this.cfg.blogid) ? "wordpress" : this.cfg.blogid
    userBlog.blogName =
      (typeof root?.name === "string" && root.name.trim()) ||
      (typeof user?.name === "string" && user.name.trim()) ||
      this.cfg.blogName ||
      this.cfg.home ||
      "WordPress"
    userBlog.url =
      (typeof root?.url === "string" && root.url.trim()) ||
      (typeof root?.home === "string" && root.home.trim()) ||
      this.cfg.home ||
      ""
    userBlog.isAdmin = Array.isArray(user?.roles) ? user.roles.includes("administrator") : undefined
    const home = this.cfg.home || parseWordpressAddress(this.cfg.apiUrl || "", "rest").home
    if (home) {
      userBlog.xmlrpc = `${home.replace(/\/+$/, "")}/xmlrpc.php`
    }
    userBlog.metadataMap = {}

    return [userBlog]
  }

  public async getRecentPostsCount(keyword?: string): Promise<number> {
    const search = StrUtil.isEmptyString(keyword) ? undefined : keyword.trim()
    const response = await this.restFetchWithResponse(
      "/posts",
      { per_page: 1, page: 1, context: "edit", search },
      "GET"
    )
    const items = this.assertArrayResponse(response.data, "文章")
    const total = this.parseHeaderInt(this.readResponseHeader(response, "x-wp-total"))
    if (total !== undefined) {
      return total
    }
    if (items.length === 0) {
      return 0
    }
    const allPosts = await this.fetchAllPages<any>("/posts", { context: "edit", search }, 100)
    return allPosts.length
  }

  public async getRecentPosts(numOfPosts: number, page: number = 0, keyword?: string): Promise<Post[]> {
    const wanted = Math.floor(Number(numOfPosts))
    if (!Number.isFinite(wanted) || wanted <= 0) {
      return []
    }
    const startPage = Number.isFinite(Number(page)) ? Math.max(0, Math.floor(Number(page))) : 0
    const perPage = Math.min(100, Math.max(1, wanted))
    const pagesNeeded = Math.ceil(wanted / perPage)
    const search = StrUtil.isEmptyString(keyword) ? undefined : keyword.trim()
    const result: Post[] = []

    for (let index = 0; index < pagesNeeded; index++) {
      const wpPage = startPage + index + 1
      let response: WordpressRestResponse
      try {
        response = await this.restFetchWithResponse(
          "/posts",
          {
            per_page: perPage,
            page: wpPage,
            context: "edit",
            _embed: "wp:term",
            search,
          },
          "GET"
        )
      } catch (e) {
        const normalized = this.normalizeRestError(e)
        if (this.isInvalidPageNumberError(normalized)) {
          if (index === 0) {
            return []
          }
          break
        }
        throw normalized
      }

      const items = this.assertArrayResponse(response.data, "文章")
      for (const item of items) {
        if (result.length >= wanted) {
          break
        }
        result.push(await this.mapWordpressPostToPost(item))
      }
      if (items.length < perPage || result.length >= wanted) {
        break
      }
    }

    return result
  }

  public async getPost(postid: string, useSlug?: boolean, _skipBody?: boolean): Promise<Post> {
    let wpPost: any
    if (useSlug) {
      const response = await this.restFetch<any[]>(
        "/posts",
        {
          slug: postid,
          context: "edit",
          _embed: "wp:term",
          per_page: 1,
          page: 1,
        },
        "GET"
      )
      const items = this.assertArrayResponse(response, "文章")
      if (items.length === 0) {
        throw createRestError(`未找到 WordPress 文章：${postid}`)
      }
      wpPost = items[0]
    } else {
      wpPost = await this.restFetch<any>(
        `/posts/${encodeURIComponent(postid)}`,
        { context: "edit", _embed: "wp:term" },
        "GET"
      )
    }
    return await this.mapWordpressPostToPost(wpPost)
  }

  public async newPost(post: Post, publish?: boolean): Promise<string> {
    await this.prepareFeaturedImage(post)
    const payload = await this.buildPostPayload(post, { isEdit: false, publish })
    const created = await this.executePostPayload("/posts", payload, "POST")
    if (!created || typeof created !== "object" || created.id === undefined || created.id === null) {
      throw createRestError("WordPress REST API 未返回文章 ID")
    }
    return String(created.id)
  }

  public async editPost(postid: string, post: Post, publish?: boolean): Promise<boolean> {
    await this.prepareFeaturedImage(post)
    const payload = await this.buildPostPayload(post, { isEdit: true, publish })
    const updated = await this.executePostPayload(`/posts/${encodeURIComponent(postid)}`, payload, "POST")
    if (!updated || typeof updated !== "object" || Object.keys(updated).length === 0) {
      throw createRestError("WordPress REST API 更新文章失败")
    }
    return true
  }

  public async deletePost(postid: string, _id?: string, _publishCfg?: IPublishCfg): Promise<boolean> {
    const deleted = await this.restFetch<any>(
      `/posts/${encodeURIComponent(postid)}`,
      { force: true },
      "DELETE"
    )
    const deletedOk =
      deleted != null &&
      typeof deleted === "object" &&
      (deleted.deleted === true || deleted.id !== undefined || deleted.previous?.id !== undefined)
    if (!deletedOk) {
      throw createRestError("WordPress REST API 删除文章失败")
    }
    return true
  }

  public async getCategories(keyword?: string): Promise<CategoryInfo[]> {
    const search = StrUtil.isEmptyString(keyword) ? undefined : keyword.trim()
    const items = await this.fetchAllPages<any>(
      "/categories",
      { hide_empty: false, context: "edit", search },
      100
    )
    return items.map((item) => {
      const category = new CategoryInfo()
      category.categoryId = item?.id !== undefined && item?.id !== null ? String(item.id) : ""
      category.categoryName = extractTermName(item)
      category.description = typeof item?.description === "string" ? item.description : ""
      category.categoryDescription = category.description
      category.parentId =
        item?.parent !== undefined && item?.parent !== null ? String(item.parent) : "0"
      category.htmlUrl = typeof item?.link === "string" ? item.link : ""
      category.rssUrl = ""
      return category
    })
  }

  public async getTags(): Promise<TagInfo[]> {
    const items = await this.fetchAllPages<any>("/tags", { hide_empty: false, context: "edit" }, 100)
    return items.map((item) => {
      const tag = new TagInfo()
      tag.tagId = item?.id !== undefined && item?.id !== null ? String(item.id) : ""
      tag.tagName = extractTermName(item)
      tag.description = typeof item?.description === "string" ? item.description : ""
      tag.tagDescription = tag.description
      tag.parentId = "0"
      return tag
    })
  }

  public async newMediaObject(mediaObject: MediaObject, _customHandler?: any): Promise<Attachment> {
    const { FormData, Blob } = FormDataHostUtil.getFormData(this.appInstance)
    const createFormData = () => {
      const blob = new Blob([mediaObject.bits], { type: mediaObject.type || "application/octet-stream" })
      const formData = new FormData()
      formData.append("file", blob, mediaObject.name)
      return formData
    }

    let responseData: any
    try {
      responseData = await this.restFormFetch("/media", createFormData)
    } catch (e) {
      throw this.normalizeRestError(e)
    }

    if (!responseData || typeof responseData !== "object" || Array.isArray(responseData)) {
      throw createRestError("WordPress 媒体上传失败：响应不是有效的 JSON 对象")
    }

    const record = responseData as Record<string, any>
    const id = record.id ?? record.attachment_id
    const url =
      typeof record.source_url === "string" && record.source_url.trim()
        ? record.source_url.trim()
        : typeof record.url === "string" && record.url.trim()
          ? record.url.trim()
          : ""
    if (id === undefined || id === null || String(id).trim() === "" || !url) {
      throw createRestError("WordPress 媒体上传失败：响应缺少附件 ID 或图片地址")
    }

    const mediaDetails = record.media_details && typeof record.media_details === "object"
      ? record.media_details
      : {}
    const sizes = Array.isArray(mediaDetails.sizes) ? mediaDetails.sizes : []
    const attachment: Attachment = {
      attachment_id: String(id),
      date_created_gmt: parseWordpressDateGmt(record.date_gmt) ?? new Date(),
      parent: Number.isFinite(Number(record.post)) ? Number(record.post) : 0,
      link: url,
      title: getWordpressFieldText(record.title, true) || mediaObject.name,
      caption: getWordpressFieldText(record.caption, true),
      description: getWordpressFieldText(record.description, true),
      metadata: {
        width: Number(mediaDetails.width ?? 0),
        height: Number(mediaDetails.height ?? 0),
        file: typeof mediaDetails.file === "string" ? mediaDetails.file : "",
        filesize: Number(mediaDetails.filesize ?? 0),
        sizes: [...sizes],
      },
      type: typeof record.mime_type === "string" ? record.mime_type : mediaObject.type,
      thumbnail: url,
      id: String(id),
      file: typeof mediaDetails.file === "string" && mediaDetails.file ? mediaDetails.file : mediaObject.name,
      url,
    }
    return attachment
  }

  public async getPreviewUrl(postid: string): Promise<string> {
    const template = StrUtil.isEmptyString(this.cfg.previewUrl) ? "/?p=[postid]" : this.cfg.previewUrl
    return template.replace(/\[postid\]/g, postid ?? "")
  }

  // ===================================================
  // 请求与错误处理
  // ===================================================

  private buildJsonHeaders(): Record<string, string> {
    return {
      Authorization: `Basic ${Base64.btoa(`${this.cfg.username ?? ""}:${this.cfg.password ?? ""}`)}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    }
  }

  private buildFormHeaders(): Record<string, string> {
    return {
      Authorization: `Basic ${Base64.btoa(`${this.cfg.username ?? ""}:${this.cfg.password ?? ""}`)}`,
      Accept: "application/json",
    }
  }

  private getRestStylesForAttempt(): WordpressRestRouteStyle[] {
    const first = this.restStyle ?? getWordpressRestStyle(this.cfg.apiUrl) ?? "pretty"
    return first === "plain" ? ["plain", "pretty"] : ["pretty", "plain"]
  }

  private getResponseStatus(response: any): number | undefined {
    const status = Number(response?.status)
    return Number.isFinite(status) ? status : undefined
  }

  private readResponseHeader(response: WordpressRestResponse, name: string): string | undefined {
    const direct = getResponseHeaderValue(response?.headers, name)
    if (direct !== undefined && direct !== "") {
      return direct
    }

    // 兼容 middleware 通过响应头字段回传的远端头部
    const embeddedFromHeaders = getResponseHeaderValue(response?.headers, "cors-received-headers")
    if (embeddedFromHeaders) {
      const parsed = parseCorsReceivedHeaders(embeddedFromHeaders)
      const value = parsed[name.toLowerCase()]
      if (value !== undefined) {
        return value
      }
    }

    // 也支持响应体中的 cors-received-headers 字段，读取时不删除该字段本身
    const data = response?.data
    if (data && typeof data === "object") {
      const record = data as Record<string, unknown>
      for (const key of Object.keys(record)) {
        if (key.toLowerCase() === "cors-received-headers") {
          const parsed = parseCorsReceivedHeaders(record[key])
          const value = parsed[name.toLowerCase()]
          if (value !== undefined) {
            return value
          }
        }
      }
    }
    return undefined
  }

  private parseHeaderInt(value: string | undefined): number | undefined {
    if (value === undefined) {
      return undefined
    }
    const first = value.split(",")[0]?.trim() ?? ""
    if (!first) {
      return undefined
    }
    const parsed = Number(first)
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : undefined
  }

  private buildDescribedError(
    codeInput: string | undefined,
    messageInput: string | undefined,
    statusInput: number | undefined,
    wpErrorData?: any
  ): WordpressRestError {
    const code = typeof codeInput === "string" ? codeInput.trim() : ""
    const lowerCode = code.toLowerCase()
    const message = typeof messageInput === "string" ? messageInput.trim() : ""
    const statusNumber =
      statusInput !== undefined && Number.isFinite(Number(statusInput))
        ? Number(statusInput)
        : undefined
    const original = message ? `原始信息：${truncateText(message)}` : ""
    const appendOriginal = (base: string) => (original ? `${base} ${original}` : base)

    if (
      statusNumber === 401 ||
      lowerCode === "rest_not_logged_in" ||
      lowerCode === "incorrect_password" ||
      lowerCode === "invalid_username"
    ) {
      return createRestError(
        appendOriginal(
          "WordPress REST API 认证失败（HTTP 401）：请使用 WordPress 应用程序密码（Application Passwords），确认站点已启用 HTTPS；本地站点需在 wp-config.php 或环境变量中设置 WP_ENVIRONMENT_TYPE=local 以允许非 HTTPS 的应用程序密码认证。"
        ),
        { code: code || "rest_not_logged_in", status: statusNumber ?? 401, wpErrorData }
      )
    }

    if (
      statusNumber === 403 ||
      lowerCode === "rest_forbidden" ||
      lowerCode.startsWith("rest_cannot_")
    ) {
      return createRestError(
        appendOriginal(
          "WordPress REST API 权限不足（HTTP 403）：当前用户没有执行该操作的权限，请检查 WordPress 用户角色与权限（如发布文章、上传媒体、管理分类标签）。"
        ),
        { code: code || "rest_forbidden", status: statusNumber ?? 403, wpErrorData }
      )
    }

    if (
      lowerCode === "rest_no_route" ||
      (statusNumber === 404 && (!lowerCode || lowerCode.startsWith("rest_route")))
    ) {
      return createRestError(
        appendOriginal(
          "WordPress REST API 路由不可用：请检查站点固定链接设置，确认 /wp-json/ 或 ?rest_route= 未被安全插件、服务器重写规则或登录跳转拦截。"
        ),
        { code: code || "rest_no_route", status: statusNumber ?? 404, wpErrorData }
      )
    }

    const details: string[] = []
    if (statusNumber !== undefined) {
      details.push(`HTTP ${statusNumber}`)
    }
    if (code) {
      details.push(code)
    }
    const detailText = details.length > 0 ? `（${details.join("，")}）` : ""
    const baseMessage = message || "请求失败"
    return createRestError(`WordPress REST API 请求失败${detailText}：${truncateText(baseMessage)}`, {
      code: code || undefined,
      status: statusNumber,
      wpErrorData,
    })
  }

  private createHtmlResponseError(status?: number): WordpressRestError {
    return createRestError(
      "WordPress REST API 返回了 HTML 页面而不是 JSON：请检查站点固定链接设置与 /wp-json/、?rest_route= 路由是否可用，并确认登录跳转、安全插件或服务器规则没有拦截 REST API 请求。",
      { code: "wordpress_rest_html_response", status }
    )
  }

  private createEmptyResponseError(status?: number): WordpressRestError {
    return createRestError(
      "WordPress REST API 返回了空响应，请检查站点是否正常运行以及请求是否被安全插件或代理拦截。",
      { code: "wordpress_rest_empty_response", status }
    )
  }

  private assertRestResponse<T = any>(data: any, status?: number): T {
    if (data === null || data === undefined) {
      throw this.createEmptyResponseError(status)
    }

    if (typeof data === "string") {
      const text = data.trim()
      if (!text) {
        throw this.createEmptyResponseError(status)
      }
      if (looksLikeHtml(text)) {
        throw this.createHtmlResponseError(status)
      }
      const parsed = tryParseJson(text)
      if (parsed !== undefined && parsed !== null && typeof parsed === "object") {
        return this.assertRestResponse(parsed, status)
      }
      throw createRestError(truncateText(text) || "WordPress REST API 返回了错误响应", {
        code: "wordpress_rest_error_text",
        status,
      })
    }

    if (isWordpressErrorPayload(data)) {
      const wpData = data.data && typeof data.data === "object" ? data.data : data.data
      const payloadStatus = Number((data as any).data?.status ?? data.status ?? status)
      const finalStatus = Number.isFinite(payloadStatus) ? payloadStatus : status
      throw this.buildDescribedError(data.code, data.message, finalStatus, wpData)
    }

    return data as T
  }

  private normalizeRestError(error: unknown): WordpressRestError {
    if (error instanceof Error && (error as WordpressRestError).__wordpressRestError === true) {
      return error as WordpressRestError
    }

    if (error && typeof error === "object" && !(error instanceof Error)) {
      const record = error as Record<string, any>
      if (isWordpressErrorPayload(record)) {
        return this.buildDescribedError(
          record.code,
          record.message,
          Number(record.data?.status ?? record.status),
          record.data
        )
      }
    }

    const rawStatus = Number(
      (error as any)?.status ?? (error as any)?.statusCode ?? (error as any)?.response?.status
    )
    const status = Number.isFinite(rawStatus) && rawStatus > 0 ? rawStatus : undefined
    const rawMessage =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : String((error as any)?.message ?? error ?? "")
    const message = (rawMessage ?? "").trim()
    const codeFromError =
      typeof (error as any)?.code === "string" ? ((error as any).code as string) : undefined

    if (message) {
      if (looksLikeHtml(message)) {
        return this.createHtmlResponseError(status)
      }
      const parsed = tryParseJson(message)
      if (parsed && typeof parsed === "object") {
        if (isWordpressErrorPayload(parsed)) {
          const payloadStatus = Number((parsed as any).data?.status ?? (parsed as any).status ?? status)
          return this.buildDescribedError(
            parsed.code,
            parsed.message,
            Number.isFinite(payloadStatus) ? payloadStatus : status,
            (parsed as any).data
          )
        }
      }
    }

    if (status === 401 || status === 403 || status === 404) {
      return this.buildDescribedError(codeFromError, message || `HTTP ${status}`, status)
    }

    if (error instanceof Error && status === undefined && !codeFromError) {
      return createRestError(
        message ? `WordPress REST API 请求失败：${message}` : "WordPress REST API 请求失败",
        { cause: error }
      )
    }

    const details: string[] = []
    if (status !== undefined) {
      details.push(`HTTP ${status}`)
    }
    if (codeFromError) {
      details.push(codeFromError)
    }
    const detailText = details.length > 0 ? `（${details.join("，")}）` : ""
    return createRestError(
      message ? `WordPress REST API 请求失败${detailText}：${truncateText(message)}` : "WordPress REST API 请求失败",
      { code: codeFromError, status, cause: error }
    )
  }

  private preferFallbackError(
    primaryError: WordpressRestError | undefined,
    latestError: WordpressRestError
  ): WordpressRestError {
    if (
      primaryError &&
      (this.isRouteFallbackError(latestError) ||
        latestError.code === "wordpress_rest_empty_response")
    ) {
      return primaryError
    }
    return latestError
  }

  private isRouteFallbackError(error: WordpressRestError): boolean {
    const code = (error.code ?? "").toLowerCase()
    const status = Number(error.status)
    if (code === "rest_no_route" || code === "wordpress_rest_html_response") {
      return true
    }
    if (status === 404 && (!code || code.startsWith("rest_route"))) {
      return true
    }
    return false
  }

  private isInvalidPageNumberError(error: WordpressRestError): boolean {
    const code = (error.code ?? "").toLowerCase()
    if (code === "rest_post_invalid_page_number" || code === "rest_invalid_page_number") {
      return true
    }
    return /invalid[_ ]page[_ ]number/i.test(error.message ?? "")
  }

  private isMetaRejectedError(error: WordpressRestError): boolean {
    const status = Number(error.status)
    if (status !== 400) {
      return false
    }
    const code = (error.code ?? "").toLowerCase()
    const text = [
      code,
      error.message ?? "",
      (error as any).params ? JSON.stringify((error as any).params) : "",
      (error as any).wpErrorData ? JSON.stringify((error as any).wpErrorData) : "",
    ]
      .join(" ")
      .toLowerCase()
    const mentionsMeta = text.includes("meta") || text.includes("siyuanid")
    if (!mentionsMeta) {
      return false
    }
    return (
      code === "rest_invalid_param" ||
      code.includes("meta") ||
      code.includes("siyuanid") ||
      code === ""
    )
  }

  private async restFetchWithResponse(
    route: string,
    query: WordpressRestQuery | undefined,
    method: WordpressRestMethod,
    body?: any
  ): Promise<WordpressRestResponse> {
    const styles = this.getRestStylesForAttempt()
    const candidates: Array<{ style: WordpressRestRouteStyle; url: string }> = []
    for (const style of styles) {
      const url = buildWordpressRestUrlForStyle(
        { apiUrl: this.cfg.apiUrl, home: this.cfg.home },
        style,
        route,
        query
      )
      if (url && !candidates.some((item) => item.url === url)) {
        candidates.push({ style, url })
      }
    }
    if (candidates.length === 0) {
      throw createRestError("未配置有效的 WordPress REST API 地址")
    }

    let lastError: WordpressRestError | undefined
    let routeError: WordpressRestError | undefined
    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index]
      try {
        const response: any = await this.apiFetchWithResponse(
          candidate.url,
          [this.buildJsonHeaders()],
          method === "GET" || method === "DELETE" ? undefined : body,
          method,
          "application/json"
        )
        const responseStatus = this.getResponseStatus(response)
        const data = this.assertRestResponse(response?.data, responseStatus)
        this.restStyle = candidate.style
        return {
          data,
          headers: response?.headers ?? {},
          status: responseStatus,
        }
      } catch (e) {
        const normalized = this.normalizeRestError(e)
        lastError = normalized
        if (index < candidates.length - 1 && this.isRouteFallbackError(normalized)) {
          routeError = routeError ?? normalized
          this.logger.warn(
            `WordPress REST 请求路由回退（${candidate.style} -> 下一候选）：${normalized.message}`
          )
          continue
        }
        throw this.preferFallbackError(routeError, normalized)
      }
    }

    throw lastError ?? createRestError("WordPress REST API 请求失败")
  }

  private async restFetch<T = any>(
    route: string,
    query: WordpressRestQuery | undefined,
    method: WordpressRestMethod = "GET",
    body?: any
  ): Promise<T> {
    const response = await this.restFetchWithResponse(route, query, method, body)
    return response.data as T
  }

  private async restFetchIndex(): Promise<any> {
    const styles = this.getRestStylesForAttempt()
    let lastError: WordpressRestError | undefined
    let routeError: WordpressRestError | undefined
    for (let index = 0; index < styles.length; index++) {
      const style = styles[index]
      const url = buildWordpressRestIndexUrl({ apiUrl: this.cfg.apiUrl, home: this.cfg.home }, style)
      if (!url) {
        continue
      }
      try {
        const response: any = await this.apiFetchWithResponse(
          url,
          [this.buildJsonHeaders()],
          undefined,
          "GET",
          "application/json"
        )
        const data = this.assertRestResponse(response?.data, this.getResponseStatus(response))
        this.restStyle = style
        return data
      } catch (e) {
        const normalized = this.normalizeRestError(e)
        lastError = normalized
        if (index < styles.length - 1 && this.isRouteFallbackError(normalized)) {
          routeError = routeError ?? normalized
          continue
        }
        throw this.preferFallbackError(routeError, normalized)
      }
    }
    throw lastError ?? createRestError("WordPress REST API 根索引请求失败")
  }

  private async restFormFetch(route: string, createFormData: () => any): Promise<any> {
    const styles = this.getRestStylesForAttempt()
    const candidates: Array<{ style: WordpressRestRouteStyle; url: string }> = []
    for (const style of styles) {
      const url = buildWordpressRestUrlForStyle(
        { apiUrl: this.cfg.apiUrl, home: this.cfg.home },
        style,
        route
      )
      if (url && !candidates.some((item) => item.url === url)) {
        candidates.push({ style, url })
      }
    }
    if (candidates.length === 0) {
      throw createRestError("未配置有效的 WordPress REST API 地址")
    }

    let lastError: WordpressRestError | undefined
    let routeError: WordpressRestError | undefined
    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index]
      try {
        const formData = createFormData()
        const result = await this.apiFormFetch(candidate.url, [this.buildFormHeaders()], formData)
        const data = this.assertRestResponse(result, undefined)
        const record = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, any>) : undefined
        const hasMediaResponseMarker =
          !!record &&
          (record.id !== undefined ||
            record.attachment_id !== undefined ||
            typeof record.source_url === "string" ||
            typeof record.url === "string" ||
            typeof record.code === "string")
        if (!hasMediaResponseMarker && index < candidates.length - 1) {
          // 固定链接为 plain 时 `/wp-json/` 会返回 HTML 404，multipart 通路把非 JSON 响应
          // 解析成 `{}`，此时需要按路由不可用切换到 `?rest_route=` 候选重试。
          const mediaRouteError = createRestError("WordPress REST API 媒体上传路由不可用", {
            code: "rest_no_route",
            status: 404,
          })
          routeError = routeError ?? mediaRouteError
          this.logger.warn(
            `WordPress REST 媒体上传路由回退（${candidate.style} -> 下一候选）：响应不是有效的 WordPress JSON`
          )
          continue
        }
        this.restStyle = candidate.style
        return data
      } catch (e) {
        const normalized = this.normalizeRestError(e)
        lastError = normalized
        if (index < candidates.length - 1 && this.isRouteFallbackError(normalized)) {
          routeError = routeError ?? normalized
          continue
        }
        throw this.preferFallbackError(routeError, normalized)
      }
    }
    throw lastError ?? createRestError("WordPress REST API 媒体上传失败")
  }

  private assertArrayResponse<T = any>(data: any, description: string): T[] {
    if (!Array.isArray(data)) {
      throw createRestError(`WordPress REST API 返回了无法识别的${description}列表数据`)
    }
    return data as T[]
  }

  private async fetchAllPages<T = any>(
    route: string,
    query: WordpressRestQuery | undefined,
    perPage: number = 100
  ): Promise<T[]> {
    const pageSize = Math.min(100, Math.max(1, Math.floor(perPage)))
    const result: T[] = []
    let page = 1
    let total: number | undefined
    let totalPages: number | undefined

    for (let guard = 0; guard < 1000; guard++) {
      let response: WordpressRestResponse
      try {
        response = await this.restFetchWithResponse(
          route,
          { ...(query ?? {}), per_page: pageSize, page },
          "GET"
        )
      } catch (e) {
        const normalized = this.normalizeRestError(e)
        if (this.isInvalidPageNumberError(normalized)) {
          if (page === 1) {
            return []
          }
          break
        }
        throw normalized
      }

      const items = this.assertArrayResponse<T>(response.data, "列表")
      totalPages =
        this.parseHeaderInt(this.readResponseHeader(response, "x-wp-totalpages")) ?? totalPages
      total = this.parseHeaderInt(this.readResponseHeader(response, "x-wp-total")) ?? total

      result.push(...items)

      if (items.length === 0) {
        break
      }
      if (total !== undefined && result.length >= total) {
        break
      }
      if (totalPages !== undefined) {
        if (page >= totalPages) {
          break
        }
        page++
        continue
      }
      // 无响应头兜底：返回数量少于 per_page 表示已到最后一页
      if (items.length < pageSize) {
        break
      }
      page++
    }

    return result
  }

  // ===================================================
  // 文章映射与写入 payload
  // ===================================================

  private collectEmbeddedTermNames(wpPost: any): {
    category: Map<number, string>
    post_tag: Map<number, string>
  } {
    const category = new Map<number, string>()
    const post_tag = new Map<number, string>()
    const groups = wpPost?._embedded?.["wp:term"]
    if (!Array.isArray(groups)) {
      return { category, post_tag }
    }
    const categoryIds = Array.isArray(wpPost?.categories)
      ? wpPost.categories.map((id: any) => Number(id)).filter(Number.isFinite)
      : []
    const tagIds = Array.isArray(wpPost?.tags)
      ? wpPost.tags.map((id: any) => Number(id)).filter(Number.isFinite)
      : []

    for (const group of groups) {
      const terms = Array.isArray(group) ? group : [group]
      for (const term of terms) {
        if (!term || typeof term !== "object") {
          continue
        }
        const id = Number((term as any).id)
        if (!Number.isFinite(id)) {
          continue
        }
        const name = extractTermName(term)
        if (!name) {
          continue
        }
        const taxonomy = String((term as any).taxonomy ?? "").toLowerCase()
        if (taxonomy === "category" || (taxonomy === "" && categoryIds.includes(id))) {
          category.set(id, name)
        } else if (
          taxonomy === "post_tag" ||
          taxonomy === "tag" ||
          (taxonomy === "" && tagIds.includes(id))
        ) {
          post_tag.set(id, name)
        }
      }
    }
    return { category, post_tag }
  }

  private async resolveTermNamesFromIds(
    taxonomy: "category" | "post_tag",
    ids: number[],
    embedded: Map<number, string>
  ): Promise<string[]> {
    if (ids.length === 0) {
      return []
    }
    const idToName = new Map(embedded)
    const missing = ids.filter((id) => !idToName.has(id))
    if (missing.length > 0) {
      const route = taxonomy === "category" ? "/categories" : "/tags"
      for (let index = 0; index < missing.length; index += 100) {
        const chunk = missing.slice(index, index + 100)
        const items = await this.restFetch<any[]>(
          route,
          { include: chunk.join(","), per_page: 100, context: "edit" },
          "GET"
        )
        const terms = this.assertArrayResponse(items, taxonomy === "category" ? "分类" : "标签")
        for (const term of terms) {
          const id = Number(term?.id)
          const name = extractTermName(term)
          if (Number.isFinite(id) && name) {
            idToName.set(id, name)
          }
        }
      }
    }
    return ids.map((id) => idToName.get(id)).filter((name): name is string => Boolean(name))
  }

  private async mapWordpressPostToPost(wpPost: any): Promise<Post> {
    if (!wpPost || typeof wpPost !== "object" || Array.isArray(wpPost)) {
      throw createRestError("WordPress REST API 返回了无效的文章数据")
    }

    const post = new Post()
    post.postid = wpPost.id !== undefined && wpPost.id !== null ? String(wpPost.id) : ""
    post.title = getWordpressFieldText(wpPost.title, true)
    const content = getWordpressFieldText(wpPost.content, true)
    post.description = content
    post.html = content
    const excerpt = getWordpressFieldText(wpPost.excerpt, true)
    post.mt_excerpt = excerpt
    post.shortDesc = excerpt
    post.wp_slug = typeof wpPost.slug === "string" ? wpPost.slug : ""
    post.permalink = typeof wpPost.link === "string" ? wpPost.link : ""
    post.link = post.permalink
    post.post_status = mapWordpressStatusToPostStatus(wpPost.status)
    post.isPublished = String(wpPost.status ?? "").toLowerCase() === "publish"

    const created =
      parseWordpressDateGmt(wpPost.date_gmt) ??
      parseWordpressDateGmt(wpPost.date)
    if (created) {
      post.dateCreated = created
    }
    const updated =
      parseWordpressDateGmt(wpPost.modified_gmt) ??
      parseWordpressDateGmt(wpPost.modified)
    if (updated) {
      post.dateUpdated = updated
    }

    const categoryIds = Array.isArray(wpPost.categories)
      ? wpPost.categories.map((id: any) => Number(id)).filter(Number.isFinite)
      : []
    const tagIds = Array.isArray(wpPost.tags)
      ? wpPost.tags.map((id: any) => Number(id)).filter(Number.isFinite)
      : []
    const embedded = this.collectEmbeddedTermNames(wpPost)
    post.categories = await this.resolveTermNamesFromIds("category", categoryIds, embedded.category)
    const tagNames = await this.resolveTermNamesFromIds("post_tag", tagIds, embedded.post_tag)
    post.mt_keywords = tagNames.join(",")

    const sourceDocId = wpPost.meta?.[WordpressConstants.SIYUAN_ID_META_KEY]
    if (!StrUtil.isEmptyString(sourceDocId)) {
      post.originalId = String(sourceDocId).trim()
    }

    return post
  }

  private async buildPostPayload(
    post: Post,
    options: { isEdit: boolean; publish?: boolean }
  ): Promise<Record<string, any>> {
    const payload: Record<string, any> = {}

    payload.title = post.title ?? ""
    payload.content = post.description ?? ""
    const excerpt = !StrUtil.isEmptyString(post.mt_excerpt)
      ? post.mt_excerpt
      : post.shortDesc ?? ""
    payload.excerpt = excerpt ?? ""

    const slug = normalizeWordpressSlug(post.wp_slug)
    if (slug) {
      payload.slug = slug
    }

    const resolvedStatus = resolveWordpressPostStatus(post, options.publish)
    if (resolvedStatus.warning) {
      this.logger.warn(resolvedStatus.warning)
    }
    payload.status = resolvedStatus.status

    const dateGmt = toWordpressDateGmt(post.dateCreated)
    if (dateGmt) {
      payload.date_gmt = dateGmt
    }

    if (!StrUtil.isEmptyString(post.wp_password)) {
      payload.password = post.wp_password
    }

    const categoryNames = Array.isArray(post.categories)
      ? post.categories.map((name) => String(name ?? "").trim()).filter(Boolean)
      : []
    payload.categories = await this.resolveTermIds("categories", categoryNames)

    const tagNames = (post.mt_keywords ?? "")
      .split(/[,，]/)
      .map((name) => name.trim())
      .filter(Boolean)
    if (tagNames.length > 0) {
      payload.tags = await this.resolveTermIds("tags", tagNames)
    }

    const featuredPost = post as FeaturedImagePost
    if (!StrUtil.isEmptyString(featuredPost.featuredImageAttachmentId)) {
      const rawId = String(featuredPost.featuredImageAttachmentId).trim()
      const numericId = Number(rawId)
      payload.featured_media = /^\d+$/.test(rawId) && Number.isFinite(numericId) ? numericId : rawId
    } else if (options.isEdit && featuredPost.featuredImageCleared === true) {
      payload.featured_media = 0
    }

    const sourceDocId = getWordpressSourceDocId(post)
    if (!StrUtil.isEmptyString(sourceDocId)) {
      payload.meta = { [WordpressConstants.SIYUAN_ID_META_KEY]: sourceDocId }
    }

    return payload
  }

  private wrapPostError(error: unknown, contextMessage: string): WordpressRestError {
    const normalized = this.normalizeRestError(error)
    return createRestError(`${contextMessage}：${normalized.message}`, {
      code: normalized.code,
      status: normalized.status,
      wpErrorData: normalized.wpErrorData,
      params: normalized.params,
      cause: normalized,
    })
  }

  private async notifyMetaNotWritable(): Promise<void> {
    this.logger.warn(SIYUAN_ID_META_WARNING)
    try {
      await this.baseExtendApi.pushMsg({ msg: SIYUAN_ID_META_WARNING, timeout: 7000 })
    } catch {
      // 提示失败不阻断正文发布
    }
  }

  private async executePostPayload(
    route: string,
    payload: Record<string, any>,
    method: "POST" = "POST"
  ): Promise<any> {
    const hasMeta = payload.meta != null && typeof payload.meta === "object" && Object.keys(payload.meta).length > 0
    try {
      return await this.restFetch<any>(route, undefined, method, payload)
    } catch (e) {
      const normalized = this.normalizeRestError(e)
      if (hasMeta && this.isMetaRejectedError(normalized)) {
        const retryPayload = { ...payload }
        delete retryPayload.meta
        this.logger.warn(
          `WordPress 拒绝写入 siyuanid meta（${normalized.message}），已移除 meta 重试正文发布`
        )
        await this.notifyMetaNotWritable()
        return await this.restFetch<any>(route, undefined, method, retryPayload)
      }
      throw normalized
    }
  }

  private async prepareFeaturedImage(post: Post): Promise<void> {
    await prepareWordpressFeaturedImage(post, {
      reader: this.baseExtendApi,
      uploadMedia: (mediaObject) => this.newMediaObject(mediaObject),
      pushMsg: (options) => this.baseExtendApi.pushMsg(options),
      logger: this.logger,
    })
  }

  private getTermName(term: any): string {
    return extractTermName(term)
  }

  private async fetchAllTerms(taxonomy: "categories" | "tags"): Promise<any[]> {
    return await this.fetchAllPages<any>(
      `/${taxonomy}`,
      { hide_empty: false, context: "edit" },
      100
    )
  }

  private isTermExistsError(error: WordpressRestError): boolean {
    return (error.code ?? "").toLowerCase() === "term_exists"
  }

  private extractTermExistsId(error: WordpressRestError): number | undefined {
    const data = error.wpErrorData ?? (error as any).data
    const candidates = [
      data?.term_id,
      data?.termId,
      data?.id,
      data?.term?.id,
    ]
    for (const candidate of candidates) {
      const id = Number(candidate)
      if (candidate !== undefined && candidate !== null && Number.isFinite(id)) {
        return id
      }
    }
    return undefined
  }

  private async resolveTermIds(
    taxonomy: "categories" | "tags",
    rawNames: string[]
  ): Promise<number[]> {
    const names = rawNames.map((name) => String(name ?? "").trim()).filter(Boolean)
    if (names.length === 0) {
      return []
    }
    const label = taxonomy === "categories" ? "分类" : "标签"

    const existing = await this.fetchAllTerms(taxonomy)
    const nameToId = new Map<string, number>()
    for (const term of existing) {
      const name = this.getTermName(term)
      const id = Number(term?.id)
      if (name && Number.isFinite(id)) {
        nameToId.set(name.toLowerCase(), id)
      }
    }

    for (const name of names) {
      const key = name.toLowerCase()
      if (nameToId.has(key)) {
        continue
      }
      try {
        const created = await this.restFetch<any>(`/${taxonomy}`, undefined, "POST", { name })
        const createdId = Number(created?.id)
        if (created?.id === undefined || created?.id === null || !Number.isFinite(createdId)) {
          throw createRestError(`WordPress ${label}创建失败：响应缺少分类/标签 ID`)
        }
        nameToId.set(key, createdId)
      } catch (e) {
        const normalized = this.normalizeRestError(e)
        if (this.isTermExistsError(normalized)) {
          let id = this.extractTermExistsId(normalized)
          if (id === undefined) {
            const refreshed = await this.fetchAllTerms(taxonomy)
            const matched = refreshed.find((term) => this.getTermName(term).toLowerCase() === key)
            const matchedId = Number(matched?.id)
            if (matched && Number.isFinite(matchedId)) {
              id = matchedId
            }
          }
          if (id === undefined) {
            throw this.wrapPostError(normalized, `WordPress ${label}「${name}」已存在，但无法获取其 ID`)
          }
          nameToId.set(key, id)
          continue
        }
        throw this.wrapPostError(normalized, `创建 WordPress ${label}「${name}」失败`)
      }
    }

    const ids: number[] = []
    for (const name of names) {
      const id = nameToId.get(name.toLowerCase())
      if (id !== undefined && !ids.includes(id)) {
        ids.push(id)
      }
    }
    return ids
  }
}

export { WordpressRestApiAdaptor, SIYUAN_ID_META_WARNING }
