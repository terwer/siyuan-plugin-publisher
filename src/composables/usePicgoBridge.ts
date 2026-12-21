/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { ImageItem, ImageParser, ParsedImage, SIYUAN_PICGO_FILE_MAP_KEY, SiyuanPicGo } from "zhi-siyuan-picgo"
import { useSiyuanApi } from "~/src/composables/useSiyuanApi.ts"
import { createAppLogger } from "~/src/utils/appLogger.ts"
import { StrUtil } from "zhi-common"
import { isDev } from "~/src/utils/constants.ts"
import { BlogConfig, PicbedServiceTypeEnum } from "zhi-blog-api"
import {
  formatPublisherPicgoError,
  getPublisherPicgoManager,
} from "~/src/composables/usePublisherPicgoManager.ts"
import { countLocalMarkdownImages } from "~/src/utils/imageUploadPolicy.ts"
import { extractRemoteImageUrls, replaceMarkdownImageUrls } from "~/src/utils/remoteImageUpload.ts"

type SiyuanConfigBridge = {
  apiUrl?: string
  password?: string
  cookie?: string
  [key: string]: unknown
}

/** PicGo 处理后的 Markdown 与部分失败信息。 */
export interface PicgoMarkdownResult {
  markdown: string
  /** 部分图片上传失败时的可读摘要；不阻断整篇发布。 */
  warnings: string[]
  /** 部分失败诊断详情。 */
  warningDetails: string[]
}

/** PicGo 处理选项。 */
export interface PicgoMarkdownOptions {
  /** 是否把正文中已有的外链图片也上传到图床（zhi-siyuan-picgo 3.3.0+）。 */
  includeRemoteImages?: boolean
}

const emptyPicgoResult = (markdown: string): PicgoMarkdownResult => ({
  markdown,
  warnings: [],
  warningDetails: [],
})

interface PicgoFileMapItem {
  originUrl?: string
  url?: string
}

/**
 * 从 PicGo 文档级文件映射中构造「已上传地址 → 源地址」的反向表。
 *
 * zhi-siyuan-picgo 的缓存键是源 URL 哈希；如果正文里已经是上一次发布后的图床
 * 地址，先换回源地址再交给 PicGo，命中它自己的文件映射缓存，避免把已在本平台
 * 图床的图片再上传一次。
 */
const buildPicgoBedUrlToSourceMap = (attrs: Record<string, any>): Map<string, string> => {
  const result = new Map<string, string>()
  const raw = attrs?.[SIYUAN_PICGO_FILE_MAP_KEY]
  if (!raw) {
    return result
  }

  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw
    for (const item of Object.values(parsed ?? {})) {
      const cached = item as PicgoFileMapItem
      if (cached?.originUrl && cached?.url && cached.originUrl !== cached.url && !result.has(cached.url)) {
        result.set(cached.url, cached.originUrl)
      }
    }
  } catch {
    // 文件映射损坏时忽略，按原正文处理
  }
  return result
}

/**
 * Picgo 桥接 API，用于上传并替换图片链接
 *
 * @author terwer
 * @since 1.6.1
 */
const usePicgoBridge = () => {
  const logger = createAppLogger("use-picgo-bridge")
  const { siyuanConfig, kernelApi, blogApi } = useSiyuanApi()

  /**
   * 处理图片上传与替换
   *
   * @param pageId - 页面ID
   * @param mdContent - 正文，如果为空，会用 pageId 去获取最新
   * @param options - 上传选项；includeRemoteImages 为 true 时同时处理外链图片
   */
  const handlePicgo = async (
    pageId: string,
    mdContent?: string,
    options?: PicgoMarkdownOptions
  ): Promise<PicgoMarkdownResult> => {
    let md: string = mdContent
    const picgoErrMsg = "文档可能已经成功发布，但是 PicGo 图床内核上传失败，详细信息=>"
    const includeRemoteImages = options?.includeRemoteImages === true

    try {
      if (StrUtil.isEmptyString(md)) {
        // 思源笔记原始文章数据
        const siyuanPost = await blogApi.getPost(pageId)
        md = siyuanPost.markdown
      }

      // 以发布正文判断是否有本地图片：数据库块、嵌入块中的图片不属于思源的图片块，
      // 不能再用 getImageBlocksByID 判断，否则会误判为无图片而跳过上传（issue #1999）。
      // 开启外链转存后还要统计第三方外链图片，否则纯外链文档会跳过上传（issue #1580）。
      // 完全没有图片时无需初始化图床内核，也无需校验 uploader 配置（issue #2050）。
      const excludedUrlPrefixes = [
        siyuanConfig.apiUrl ?? "",
        typeof window !== "undefined" ? window.location?.origin ?? "" : "",
      ].filter(Boolean)
      const localImageCount = countLocalMarkdownImages(md)
      const remoteImageUrls = includeRemoteImages
        ? extractRemoteImageUrls(md, { excludeUrlPrefixes: excludedUrlPrefixes })
        : []
      if (localImageCount + remoteImageUrls.length === 0) {
        return emptyPicgoResult(md)
      }

      const attrs = await kernelApi.getBlockAttrs(pageId)
      const picgoManager = await getPublisherPicgoManager()
      // 正文里已经是上次发布后的 PicGo 图床地址时，先换回源地址，让 PicGo 命中
      // 自己的文件映射缓存（缓存键是源 URL 哈希），避免重复上传。
      let mdForUpload = md
      if (includeRemoteImages) {
        const bedUrlToSource = buildPicgoBedUrlToSourceMap(attrs)
        if (bedUrlToSource.size > 0) {
          const rewriteMap: Record<string, string> = Object.create(null)
          for (const imageUrl of remoteImageUrls) {
            const sourceUrl = bedUrlToSource.get(imageUrl)
            if (sourceUrl && sourceUrl !== imageUrl) {
              rewriteMap[imageUrl] = sourceUrl
            }
          }
          if (Object.keys(rewriteMap).length > 0) {
            mdForUpload = replaceMarkdownImageUrls(md, rewriteMap)
          }
        }
      }
      // 图片发现、上传与链接替换统一由 zhi-siyuan-picgo 处理（3.2.1+ 已支持数据库图片，
      // 3.3.0+ 支持通过 includeRemoteImages 上传外链图片；3.4.0+ 保留多图文件映射并支持
      // 尖括号、协议相对与 HTML <img> 外链）。
      const picgoPostResult = await picgoManager.uploadMarkdownImages(pageId, attrs, mdForUpload, {
        includeRemoteImages,
      })
      if (picgoPostResult.hasImages) {
        if (!picgoPostResult.flag) {
          throw new Error(picgoPostResult.errmsg || "PicGo headless upload failed")
        }
        md = picgoPostResult.mdContent || md
        // 3.3.0 在部分图片失败时仍会替换成功的图片并返回 flag=true；
        // errmsg 记录失败原因，这里作为发布警告回传，不阻断整篇。
        const warning = String(picgoPostResult.errmsg ?? "").trim()
        if (warning) {
          return { markdown: md, warnings: [warning], warningDetails: [warning] }
        }
      }
    } catch (e) {
      const formatted = formatPublisherPicgoError(e)
      const error = new Error(`${picgoErrMsg}${formatted.summary}`)
      ;(error as any).diagnosticMessage = formatted.details
      ;(error as any).errors = formatted.fieldErrors
      logger.error(picgoErrMsg, formatted.details)
      throw error
    }

    return emptyPicgoResult(md)
  }

  /**
   * 从 Markdown 中提取图片项
   *
   * @param pageId - 思源笔记的文档ID
   * @param md - Markdown字符串
   * @returns 解析后的图片数组
   */
  const getImageItemsFromMd = async (pageId: string, md: string): Promise<ImageItem[]> => {
    const imageParser = new ImageParser()
    let retImgs: ParsedImage[] = []
    const parsedImages = imageParser.parseImagesToArray(md)
    retImgs = [...new Set([...retImgs, ...parsedImages])]

    const attrs = await kernelApi.getBlockAttrs(pageId)
    const baseUrl = siyuanConfig.apiUrl ?? ""
    // 通用方法获取，保证单例
    const picgoPostApi = await SiyuanPicGo.getInstance(siyuanConfig as unknown as SiyuanConfigBridge, isDev)
    const imageItemArray = await picgoPostApi.doConvertImagesToImagesItemArray(attrs, retImgs, baseUrl)
    return imageItemArray
  }

  /**
   * 获取当前图床服务
   *
   * @param cfg
   */
  const getPicbedServiceType = async (cfg: BlogConfig): Promise<PicbedServiceTypeEnum> => {
    let s: PicbedServiceTypeEnum = PicbedServiceTypeEnum.None
    // 如果没有选择，使用默认的
    if (StrUtil.isEmptyString(cfg.picbedService)) {
      if (cfg.picgoPicbedSupported) {
        s = PicbedServiceTypeEnum.PicGo
      } else if (cfg.bundledPicbedSupported) {
        // 如果支持自有的，使用自有的
        s = PicbedServiceTypeEnum.Bundled
      } else {
        // 其他情况，不使用图床
        s = PicbedServiceTypeEnum.None
      }
    } else {
      s = cfg.picbedService
    }

    return s
  }

  /**
   * 检查 Publisher 可用的 PicGo headless lib/runtime 是否就绪。
   * 注意：这里不再检查 `siyuan-plugin-picgo` 插件产品是否安装。
   */
  const checkPicgoInstalled = async (): Promise<boolean> => {
    try {
      await getPublisherPicgoManager()
      return true
    } catch (e) {
      logger.error("PicGo headless runtime is unavailable", formatPublisherPicgoError(e).details)
      return false
    }
  }

  return {
    handlePicgo,
    getImageItemsFromMd,
    getPicbedServiceType,
    checkPicgoInstalled,
  }
}

export { usePicgoBridge }
