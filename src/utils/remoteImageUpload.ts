/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

/**
 * 外链图片转存（issue #1580）。
 *
 * 这里只放与平台无关的纯函数：发现正文里的第三方外链图片、判断图片是否已经
 * 托管在当前平台、生成上传文件名、把链接替换回发布内容。真正的下载/上传由
 * 发布管线（`BaseExtendApi`）通过现有图片通道和平台 `newMediaObject` 完成。
 *
 * 设计约束：
 * - 只处理 http(s) 外链；相对路径（思源资源）、`data:`、`siyuan://` 一律不碰。
 * - 是否为「当前平台图床」由平台适配器声明：优先用 `platformImageUrlPatterns`，
 *   未声明时退回首页/API 地址的同站点判断。
 * - 替换只发生在发布用的 Markdown 副本上，不回写思源文档。
 */

/**
 * 平台配置里与外链转存相关的字段。
 *
 * 字段声明在 `CommonBlogConfig` 上；这里用结构化类型接收，避免发布层到处
 * 依赖具体平台配置类。
 */
export interface RemoteImageUploadConfig {
  /** 平台首页，用于同站点判断。 */
  home?: string
  /** 平台 API 地址，用于同站点判断。 */
  apiUrl?: string
  /** 平台适配器声明：是否支持把外链图片转存到自己的图床。 */
  remoteImageUploadSupported?: boolean
  /** 用户开关：是否在发布时强制上传外链图片。默认关闭。 */
  forceUploadRemoteImages?: boolean
  /** 平台图床 URL 正则（字符串形式）；命中即视为已托管在该平台。 */
  platformImageUrlPatterns?: string[]
}

/** 外链图片发现选项。 */
export interface ExtractRemoteImageOptions {
  /**
   * 需要排除的 URL 前缀。
   *
   * 思源内核地址和当前页面 origin 的图片属于宿主本地资源，交给原有本地图片
   * 上传链路处理，不应当作第三方外链转存。
   */
  excludeUrlPrefixes?: string[]
}

/** Markdown 图片语法（与 `countLocalMarkdownImages` 的识别范围保持一致）。 */
const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g

/** HTML `<img src>`（第三方插件可能写入 HTML 块）。 */
const HTML_IMAGE_RE = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi

const MIME_EXTENSION_MAP: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/bmp": ".bmp",
  "image/avif": ".avif",
  "image/tiff": ".tiff",
}

/**
 * 是否为可直接下载的远程图片地址（http/https 或协议相对地址）。
 */
export const isRemoteImageUrl = (url?: string | null): boolean => {
  const value = String(url ?? "").trim()
  if (!value) {
    return false
  }
  return /^(https?:)?\/\//i.test(value)
}

/**
 * 把协议相对地址补成 https 地址，便于下载。
 *
 * 替换时仍使用原始 URL 作为 key，因此不会改动正文里的写法。
 */
export const toDownloadableImageUrl = (url: string): string => {
  const value = url.trim()
  return value.startsWith("//") ? `https:${value}` : value
}

/**
 * 从 Markdown 正文中发现第三方外链图片。
 *
 * 返回原始 URL（保持正文写法），按出现顺序去重；相对路径、`data:`、
 * `siyuan://` 以及被排除前缀的地址不会返回。
 *
 * @param markdown - 发布用 Markdown
 * @param options - 发现选项
 */
export const extractRemoteImageUrls = (
  markdown?: string | null,
  options?: ExtractRemoteImageOptions
): string[] => {
  if (!markdown) {
    return []
  }

  const excludedPrefixes = (options?.excludeUrlPrefixes ?? []).map((prefix) => prefix.trim()).filter(Boolean)
  const seen = new Set<string>()
  const urls: string[] = []

  const push = (raw?: string) => {
    const url = String(raw ?? "").trim()
    if (!isRemoteImageUrl(url) || seen.has(url)) {
      return
    }
    if (excludedPrefixes.some((prefix) => url.startsWith(prefix))) {
      return
    }
    seen.add(url)
    urls.push(url)
  }

  for (const match of String(markdown).matchAll(MARKDOWN_IMAGE_RE)) {
    push(match[1])
  }
  for (const match of String(markdown).matchAll(HTML_IMAGE_RE)) {
    push(match[1])
  }

  return urls
}

const parseHost = (input?: string): string => {
  const value = String(input ?? "").trim()
  if (!value) {
    return ""
  }
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value)
    return url.hostname.toLowerCase()
  } catch {
    return ""
  }
}

const isSameSiteHost = (imageHost: string, baseHost: string): boolean => {
  if (!imageHost || !baseHost) {
    return false
  }
  const normalizedBase = baseHost.replace(/^www\./, "")
  return (
    imageHost === baseHost ||
    imageHost === normalizedBase ||
    imageHost.endsWith(`.${normalizedBase}`)
  )
}

/**
 * 判断图片是否已经托管在当前平台的图床。
 *
 * 判断顺序：
 * 1. 平台声明的 `platformImageUrlPatterns`（正则源码，非法正则忽略）；
 * 2. 首页/API 地址的同站点匹配（含子域名，`www.` 前缀会忽略）。
 *
 * 命中后发布时直接跳过，不重复上传。
 *
 * @param url - 图片地址
 * @param config - 平台配置
 */
export const isPlatformImageUrl = (url: string, config?: RemoteImageUploadConfig | null): boolean => {
  if (!isRemoteImageUrl(url) || !config) {
    return false
  }

  const value = url.trim()
  // 协议相对地址（//host/...）补全协议后再匹配平台声明的 URL 正则，
  // 与同站点判断的解析口径保持一致。
  const normalizedValue = toDownloadableImageUrl(value)
  for (const pattern of config.platformImageUrlPatterns ?? []) {
    const source = String(pattern ?? "").trim()
    if (!source) {
      continue
    }
    try {
      const regex = new RegExp(source, "i")
      if (regex.test(value) || regex.test(normalizedValue)) {
        return true
      }
    } catch {
      // 非法正则不影响同站点兜底判断
    }
  }

  const imageHost = parseHost(value)
  if (!imageHost) {
    return false
  }
  return [config.home, config.apiUrl].some((base) => isSameSiteHost(imageHost, parseHost(base)))
}

/**
 * 用户是否开启了外链转存，且平台声明支持该能力。
 */
export const isForceUploadRemoteImagesEnabled = (config?: RemoteImageUploadConfig | null): boolean => {
  return config?.remoteImageUploadSupported === true && config?.forceUploadRemoteImages === true
}

/**
 * 返回图片的可读标签（站点 + 文件名，不含查询参数），用于失败提示。
 */
export const getRemoteImageLabel = (url: string): string => {
  try {
    const parsed = new URL(toDownloadableImageUrl(url))
    const name = decodeURIComponent(parsed.pathname.split("/").pop() ?? "")
    if (name) {
      return `${parsed.hostname}/${name}`
    }
    return parsed.hostname || url
  } catch {
    const withoutQuery = url.split(/[?#]/)[0]
    return withoutQuery.split("/").pop() || url
  }
}

const sanitizeFileName = (name: string): string => {
  return name
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
}

/**
 * 生成上传到平台图床时使用的文件名。
 *
 * 在原始文件名中加入源 URL 的短哈希，避免不同站点的同名图片互相覆盖；
 * URL 没有扩展名时按 MIME 补齐。
 *
 * @param sourceUrl - 源图片 URL
 * @param mimeType - 下载得到的 MIME
 * @param hash - 源 URL 哈希
 */
export const buildRemoteImageName = (sourceUrl: string, mimeType: string, hash: string): string => {
  const normalizedMime = String(mimeType ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase()
  const extension = MIME_EXTENSION_MAP[normalizedMime] ?? ""

  let rawName = ""
  try {
    const pathname = new URL(toDownloadableImageUrl(sourceUrl)).pathname
    rawName = decodeURIComponent(pathname.split("/").pop() ?? "")
  } catch {
    rawName = String(sourceUrl ?? "").split(/[?#]/)[0].split("/").pop() ?? ""
  }

  const name = sanitizeFileName(rawName)
  if (!name) {
    return `remote-image-${hash}${extension}`
  }

  const dotIndex = name.lastIndexOf(".")
  if (dotIndex <= 0) {
    return `${name}-${hash}${extension}`
  }
  return `${name.slice(0, dotIndex)}-${hash}${name.slice(dotIndex)}`
}

/**
 * 下载结果是否为可上传的图片类型。
 *
 * 空 MIME 和 `application/octet-stream` 放行（不少图床/CDN 不返回精确类型），
 * 但 `text/html`、`application/json` 这类明显不是图片的响应会被拒绝——常见于
 * 防盗链拦截页或登录页。
 */
export const isSupportedRemoteImageMime = (mimeType?: string | null): boolean => {
  const normalized = String(mimeType ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase()
  if (!normalized || normalized === "application/octet-stream" || normalized === "binary/octet-stream") {
    return true
  }
  return normalized.startsWith("image/")
}

/**
 * 把下载/上传错误翻译成用户能理解的原因。
 *
 * 重点覆盖防盗链、文件不存在、文件过大、超时和返回非图片等常见情况。
 *
 * @param error - 原始异常
 */
export const describeRemoteImageError = (error: unknown): string => {
  const message = String((error as any)?.message ?? error ?? "").trim()
  if (!message) {
    return "未知错误"
  }

  if (/(?:HTTP|status)[^\d]{0,8}401/i.test(message)) {
    return "图片需要登录后才能访问，无法下载"
  }
  if (/(?:HTTP|status)[^\d]{0,8}403/i.test(message) || /forbidden/i.test(message)) {
    return "图片可能启用了防盗链，服务器拒绝下载"
  }
  if (/(?:HTTP|status)[^\d]{0,8}404/i.test(message) || /not found/i.test(message)) {
    return "图片地址不存在（HTTP 404）"
  }
  if (/(?:HTTP|status)[^\d]{0,8}413/i.test(message) || /too large|entity too large|payload too large/i.test(message)) {
    return "图片文件过大，服务器拒绝接收"
  }
  if (/timeout|timed out|aborted|abort/i.test(message)) {
    return "图片下载超时"
  }
  if (/failed to fetch|networkerror|network error|cors/i.test(message)) {
    return "图片下载失败（跨域或网络不可达）"
  }
  return message
}

/**
 * 把字节数格式化为可读大小（用于失败提示）。
 */
export const formatByteSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B"
  }
  const units = ["B", "KB", "MB", "GB"]
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * 在发布用 Markdown 中把源图片链接替换为平台地址。
 *
 * 一次正则完成替换（长链接优先），避免 `a.png` 误伤 `a.png?v=2`。
 * 未出现在 `urlMap` 里的失败图片保持原样。
 *
 * @param markdown - 发布用 Markdown
 * @param urlMap - 源 URL → 平台 URL
 */
export const replaceMarkdownImageUrls = (markdown: string, urlMap: Record<string, string>): string => {
  const sources = Object.keys(urlMap)
    .filter((source) => Boolean(source) && Boolean(urlMap[source]))
    .sort((left, right) => right.length - left.length)
  if (sources.length === 0) {
    return markdown
  }

  const pattern = new RegExp(sources.map(escapeRegExp).join("|"), "g")
  return markdown.replace(pattern, (match) => urlMap[match] ?? match)
}
