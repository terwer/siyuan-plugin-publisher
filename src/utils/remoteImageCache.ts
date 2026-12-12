/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import shortHash from "shorthash2"
import { normalizeMediaCacheEndpoint, type MediaCacheContext } from "~/src/utils/mediaCacheContext.ts"

/**
 * 外链图片转存的文档级缓存（issue #1580）。
 *
 * 同一文档、同一平台、同一图片来源只上传一次；重复发布/更新时直接复用已上传
 * 地址。缓存写入思源文档自定义属性，不进入正文，也不影响原图链接。
 */

export const REMOTE_IMAGE_CACHE_VERSION = 1

const MAX_CACHE_ITEMS = 200
const ATTR_PREFIX = "custom-syp-remote-image-cache"

/** 单张外链图片的缓存记录。 */
export interface RemoteImageCacheItem {
  /** 源图片 URL（用于校验哈希碰撞与地址变化）。 */
  source: string
  /** 平台返回的图片地址。 */
  url: string
  /** 最近使用时间。 */
  updatedAt: number
}

/** 文档 + 平台的缓存数据。 */
export interface RemoteImageCacheData {
  version: number
  endpoint: string
  service: string
  items: Record<string, RemoteImageCacheItem>
}

/**
 * 计算源图片 URL 的缓存键。
 *
 * 使用短哈希，同时把完整 URL 存进记录里做碰撞校验。
 */
export const hashRemoteImageSource = (sourceUrl: string): string => {
  return shortHash(String(sourceUrl ?? "").trim())
}

const sanitizeAttrSegment = (value: string): string => {
  return value
    .trim()
    .replace(/_/g, "-")
    .replace(/[^a-zA-Z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
}

/**
 * 生成文档级缓存属性 key。
 *
 * 平台 key 为空时退回平台地址哈希，保证预览等没有 dynCfg 的场景也不会互相覆盖。
 */
export const getRemoteImageCacheAttrKey = (context: MediaCacheContext): string => {
  const segment =
    sanitizeAttrSegment(context.platformKey) ||
    `endpoint-${hashRemoteImageSource(normalizeMediaCacheEndpoint(context.endpoint))}`
  return `${ATTR_PREFIX}-${segment}`.toLowerCase()
}

const createEmptyCache = (context: MediaCacheContext, service: string): RemoteImageCacheData => {
  return {
    version: REMOTE_IMAGE_CACHE_VERSION,
    endpoint: normalizeMediaCacheEndpoint(context.endpoint),
    service,
    items: {},
  }
}

/**
 * 读取当前文档 + 平台的缓存。读取失败或版本/平台不匹配时返回空缓存。
 */
export const readRemoteImageCache = async (
  context: MediaCacheContext,
  service: string
): Promise<RemoteImageCacheData> => {
  const key = getRemoteImageCacheAttrKey(context)
  let raw = ""
  try {
    const attrs = await context.kernelApi.getBlockAttrs(context.docId)
    raw = typeof attrs?.[key] === "string" ? attrs[key] : ""
  } catch {
    // 读取失败只影响缓存命中，不阻断发布
    return createEmptyCache(context, service)
  }

  if (!raw) {
    return createEmptyCache(context, service)
  }

  try {
    const parsed = JSON.parse(raw) as RemoteImageCacheData
    if (parsed?.version !== REMOTE_IMAGE_CACHE_VERSION) {
      return createEmptyCache(context, service)
    }
    if (normalizeMediaCacheEndpoint(parsed.endpoint) !== normalizeMediaCacheEndpoint(context.endpoint)) {
      return createEmptyCache(context, service)
    }
    if (parsed.service !== service) {
      return createEmptyCache(context, service)
    }
    if (!parsed.items || typeof parsed.items !== "object") {
      return createEmptyCache(context, service)
    }
    return parsed
  } catch {
    return createEmptyCache(context, service)
  }
}

/**
 * 写回当前文档 + 平台的缓存，并按最近使用时间裁剪。
 */
export const writeRemoteImageCache = async (
  context: MediaCacheContext,
  service: string,
  data: RemoteImageCacheData
): Promise<void> => {
  const entries = Object.entries(data.items ?? {})
  if (entries.length > MAX_CACHE_ITEMS) {
    entries
      .sort(([, left], [, right]) => right.updatedAt - left.updatedAt)
      .slice(MAX_CACHE_ITEMS)
      .forEach(([hash]) => delete data.items[hash])
  }

  data.version = REMOTE_IMAGE_CACHE_VERSION
  data.endpoint = normalizeMediaCacheEndpoint(context.endpoint)
  data.service = service

  try {
    await context.kernelApi.setSingleBlockAttr(context.docId, getRemoteImageCacheAttrKey(context), JSON.stringify(data))
  } catch {
    // 缓存写入失败不影响已经完成的发布
  }
}
