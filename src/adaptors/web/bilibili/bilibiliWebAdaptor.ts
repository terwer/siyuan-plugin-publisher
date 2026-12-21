/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { BaseWebApi } from "~/src/adaptors/web/base/baseWebApi.ts"
import { CategoryInfo, MediaObject, Post, UserBlog } from "zhi-blog-api"
import { BrowserUtil } from "zhi-device"
import CookieUtils from "~/src/utils/cookieUtils.ts"
import { BilibiliUtils } from "~/src/adaptors/web/bilibili/bilibiliUtils.ts"
import { IPublishCfg } from "~/src/types/IPublishCfg.ts"
import { JsonUtil, StrUtil } from "zhi-common"
import { MockBrowser } from "~/src/utils/MockBrowser.ts"
import { base64ToBuffer, fileToBuffer } from "~/src/utils/polyfillUtils.ts"
import {
  ImageMetadata,
  isValidImageMetadata,
  normalizeImageMetadataUrl,
  parseImageMetadataFromBytes,
} from "~/src/utils/imageMetadata.ts"
import { isRemoteImageUrl, toDownloadableImageUrl } from "~/src/utils/remoteImageUpload.ts"

const REMOTE_IMAGE_METADATA_TIMEOUT_MS = 8000
const REMOTE_IMAGE_METADATA_CONCURRENCY = 4

/**
 * Bilibili 平台适配器
 *
 * @author terwer
 * @since v1.31.0
 */
class BilibiliWebAdaptor extends BaseWebApi {
  private bilibiliMetaDataCfg = {} as any
  private readonly imageMetadataCache = new Map<string, ImageMetadata>()

  public async getMetaData(): Promise<any> {
    const res = await this.bilibiliFetch("https://member.bilibili.com/x/web/elec/user")
    const flag = res.code === 0
    return {
      flag: flag,
      uid: res.data.mid,
      title: res.data.mid,
      avatar: "",
      type: "bilibili",
      displayName: "哔哩哔哩",
      supportTypes: ["markdown", "html"],
      home: "https://member.bilibili.com/platform/home",
      icon: "https://static.hdslb.com/images/favicon.ico",
    }
  }

  public async getUsersBlogs(): Promise<Array<UserBlog>> {
    let result: UserBlog[] = []

    const res = await this.bilibiliFetch(
      "/x/article/creative/list/all",
      undefined,
      undefined,
      "GET",
      "application/json",
      false,
      true
    )
    const columnList = res?.data?.lists

    // 普通专栏
    if (columnList && columnList.length > 0) {
      columnList.forEach((item: any) => {
        const userblog: UserBlog = new UserBlog()
        userblog.blogid = item.id
        userblog.blogName = item.name
        // https://www.bilibili.com/read/readlist/rl898693
        userblog.url = `https://www.bilibili.com/read/readlist/rl${item.id}`
        result.push(userblog)
      })
    }

    return result
  }

  // 发布预处理，可以在这里预设一些参数。会在实际新增和更新之前调用
  public async preEditPost(post: Post, id?: string, publishCfg?: IPublishCfg): Promise<Post> {
    const newPost = await super.preEditPost(post, id, publishCfg)
    const dynCfg = publishCfg.dynCfg
    const bilibiliMetaDataCfg = publishCfg.setting[dynCfg.platformKey]
    this.bilibiliMetaDataCfg = bilibiliMetaDataCfg
    return newPost
  }

  public async addPost(post: Post) {
    const userId = this.bilibiliMetaDataCfg.metadata.uid
    const upload_id = BilibiliUtils.genUploadId(userId)
    // 文集：优先使用发布时选择的分类，否则回退到配置页选择的文集（blogid）
    const listIdRaw = post.cate_slugs?.[0] ?? this.cfg.blogid ?? ""
    const listId = StrUtil.isEmptyString(String(listIdRaw)) ? 0 : listIdRaw
    // 适配 B 站专门格式
    const parsedBilibiliContent = await this.prepareBilibiliContent(post.markdown)
    const params = JSON.stringify({
      raw_content: JSON.stringify({
        ops: parsedBilibiliContent.ops,
      }),
      opus_req: {
        // upload_id: "19450592_1734338507_5421",
        upload_id: upload_id,
        opus: {
          opus_source: 2,
          title: post.title,
          content: parsedBilibiliContent.content,
          article: {
            category_id: 15,
            list_id: listId,
            originality: 0,
            reproduced: 0,
            biz_tags: [],
          },
          pub_info: {},
        },
        scene: 12,
        meta: {
          app_meta: {
            from: "create.article.web",
            mobi_app: "web",
          },
        },
        option: {
          private_pub: 2,
        },
      },
    })
    // const params = JSON.stringify({
    //   raw_content: '{"ops":[{"insert":"测试5"},{"attributes":{"header":1},"insert":"\\n"}]}',
    //   opus_req: {
    //     upload_id: "19450592_1734423520_2057",
    //     opus: {
    //       opus_source: 2,
    //       title: "测试文章5",
    //       content: {
    //         paragraphs: [
    //           {
    //             para_type: 1,
    //             text: {
    //               nodes: [
    //                 {
    //                   node_type: 1,
    //                   word: { words: "测试5", font_size: 24, font_level: "xxLarge", style: { bold: true } },
    //                 },
    //               ],
    //             },
    //           },
    //         ],
    //       },
    //       article: { category_id: 15, list_id: 0, originality: 0, reproduced: 0, biz_tags: [] },
    //       pub_info: {},
    //     },
    //     scene: 12,
    //     meta: { app_meta: { from: "create.article.web", mobi_app: "web" } },
    //     option: { private_pub: 2 },
    //   },
    // })
    // const params = JSON.stringify({
    //   raw_content: '{"ops":[{"insert":"标题1"},{"attributes":{"header":2},"insert":"\\n"}]}',
    //   opus_req: {
    //     upload_id: "19450592_1734413984_9734",
    //     opus: {
    //       opus_source: 2,
    //       title: "测试1",
    //       content: {
    //         paragraphs: [
    //           {
    //             para_type: 1,
    //             text: {
    //               nodes: [
    //                 {
    //                   node_type: 1,
    //                   word: {
    //                     words: "标题1",
    //                     font_size: 22,
    //                     font_level: "xLarge",
    //                     style: { bold: true },
    //                   },
    //                 },
    //               ],
    //             },
    //           },
    //         ],
    //       },
    //       article: { category_id: 15, list_id: 0, originality: 0, reproduced: 0, biz_tags: [] },
    //       pub_info: {},
    //     },
    //     scene: 12,
    //     meta: { app_meta: { from: "create.article.web", mobi_app: "web" } },
    //     option: { private_pub: 2 },
    //   },
    //   draft_id_str: "337255",
    // })
    const res = await this.bilibiliFetch(
      "/x/dynamic/feed/create/opus",
      {},
      params,
      "POST",
      "application/json",
      false,
      true
    )
    // res =>
    // {
    //   code: 0,
    //   message: "0",
    //   ttl: 1,
    //   data: { dyn_id_str: "1011828307105153060", dyn_type: 64, dyn_rid: 40119259, art_editor_jump_feed: 1 },
    // }
    if (res?.code !== 0) {
      throw new Error(`哔哩哔哩文章发布失败，可能原因：${res?.code} ${res?.message}`)
    }
    const postid = JSON.stringify(res.data)
    return {
      status: "success",
      post_id: postid,
    }
  }

  public async editPost(postid: string, post: Post, publish?: boolean): Promise<boolean> {
    const userId = this.bilibiliMetaDataCfg.metadata.uid
    const upload_id = BilibiliUtils.genUploadId(userId)
    // 文集：优先使用发布时选择的分类，否则回退到配置页选择的文集（blogid）
    const listIdRaw = post.cate_slugs?.[0] ?? this.cfg.blogid ?? ""
    const listId = StrUtil.isEmptyString(String(listIdRaw)) ? 0 : listIdRaw
    // 适配 B 站专门格式
    const parsedBilibiliContent = await this.prepareBilibiliContent(post.markdown)
    const params = JSON.stringify({
      raw_content: JSON.stringify({
        ops: parsedBilibiliContent.ops,
      }),
      opus_req: {
        upload_id: upload_id,
        opus: {
          opus_source: 2,
          title: post.title,
          content: parsedBilibiliContent.content,
          article: {
            category_id: 15,
            list_id: listId,
            originality: 0,
            reproduced: 0,
            biz_tags: [],
          },
          pub_info: {},
        },
        scene: 12,
        meta: { app_meta: { from: "create.article.web", mobi_app: "web" } },
        option: {},
      },
      dyn_id_str: this.getDynId(postid),
    })
    const res = await this.bilibiliFetch(
      "/x/dynamic/feed/edit/opus",
      {},
      params,
      "POST",
      "application/json",
      false,
      true
    )
    if (res?.code !== 0) {
      // 代表编辑次数用完，用 EL 的警告提示，然后改成保存草稿
      if (res?.code === 37419) {
        await this.addDraft(post)
        ElMessage.warning("B站文章编辑次数用尽，已自动保存为草稿，明天可继续提交")
        return true
      }
      throw new Error(`哔哩哔哩文章更新失败，可能原因：${res?.code} ${res?.message}`)
    }
    return true
  }

  public async deletePost(postid: string, id?: string, publishCfg?: IPublishCfg): Promise<boolean> {
    const postMeta = this.getPostMeta(postid)
    const params = JSON.stringify({
      dyn_id_str: postMeta.dyn_id_str,
      dyn_type: postMeta.dyn_type,
      rid_str: postMeta.dyn_rid.toString(),
    })
    const res = await this.bilibiliFetch(
      "/x/dynamic/feed/operate/remove",
      {},
      params,
      "POST",
      "application/json",
      false,
      true
    )
    if (res?.code !== 0) {
      throw new Error(`哔哩哔哩文章删除失败，可能原因：${res?.code} ${res?.message}`)
    }
    return true
  }

  public async getPost(postid: string): Promise<Post> {
    // /x/article/creative/article/view?aid=40120070
    const dynReadId = this.getDynReadId(postid)
    const res = await this.bilibiliFetch(
      `/x/article/creative/article/view?aid=${dynReadId}`,
      undefined,
      undefined,
      "GET",
      "application/json",
      false,
      true
    )
    const post = new Post()
    if (res?.code === 0) {
      const bilibiliPost = res?.data
      post.postid = postid
      post.title = bilibiliPost.title
      // post.mt_keywords = tags
      post.categories = [bilibiliPost.list.name]
    }
    return post
  }

  public async getPreviewUrl(postid: string): Promise<string> {
    const dynId = this.getDynId(postid)
    const previewUrl = this.cfg.previewUrl.replace(/\[postid]/g, dynId)
    return previewUrl
  }

  public async getCategories(): Promise<CategoryInfo[]> {
    const cats = [] as CategoryInfo[]
    const res = await this.bilibiliFetch(
      "/x/article/creative/list/all",
      undefined,
      undefined,
      "GET",
      "application/json",
      false,
      true
    )
    if (res?.code === 0) {
      const lists = res.data.lists
      if (lists && lists.length > 0) {
        lists.forEach((item: any) => {
          const cat = new CategoryInfo()
          cat.categoryId = item.id
          cat.categoryName = item.name
          cat.description = item.summary
          cat.categoryDescription = item.summary
          cats.push(cat)
        })
      }
    }

    return cats
  }

  public async uploadFile(mediaObject: MediaObject): Promise<any> {
    const file = new Blob([mediaObject.bits], { type: mediaObject.type })
    const filename = mediaObject.name
    if (file instanceof Blob) {
      // uploadUrl
      const uploadUrl = "/x/article/creative/article/upcover"

      // 获取图片二进制数据
      const bits = await fileToBuffer(file)
      const blob = new Blob([bits], { type: file.type })

      // formData
      const formData: any = new FormData()
      formData.append("binary", blob, filename)
      formData.append("filename", filename)

      // 发送请求
      const res = await this.bilibiliFormFetch(uploadUrl, formData)
      if (res?.code != 0) {
        this.logger.error(`哔哩哔哩图片上传失败，可能原因：${res?.code} ${res?.message}`)
        throw new Error(`哔哩哔哩图片上传失败，可能原因：${res?.code} ${res?.message}`)
      }
      const url = res.data.url
      const metadata = this.resolveUploadImageMetadata(res.data, bits)
      if (metadata) {
        this.cacheImageMetadata(url, metadata)
      }
      return {
        id: url,
        object_key: url,
        url: url,
        ...(metadata
          ? {
              width: metadata.width,
              height: metadata.height,
              size: metadata.sizeBytes,
            }
          : {}),
      }
    }

    return {}
  }

  // ================
  // private methods
  // ================
  private getDynId(postid: string) {
    const postMeta = this.getPostMeta(postid)
    return postMeta?.dyn_id_str
  }
  private getDynReadId(postid: string) {
    const postMeta = this.getPostMeta(postid)
    return postMeta?.dyn_rid
  }

  private getPostMeta(postid: string) {
    return JsonUtil.safeParse<any>(postid, {} as any)
  }

  private cacheImageMetadata(url: string, metadata: ImageMetadata): void {
    if (!url || !isValidImageMetadata(metadata)) {
      return
    }
    this.imageMetadataCache.set(url, metadata)
    const normalized = normalizeImageMetadataUrl(url)
    if (normalized && normalized !== url) {
      this.imageMetadataCache.set(normalized, metadata)
    }
  }

  private hasCachedImageMetadata(url: string): boolean {
    if (!url) {
      return false
    }
    if (this.imageMetadataCache.has(url)) {
      return true
    }
    const normalized = normalizeImageMetadataUrl(url)
    return Boolean(normalized && this.imageMetadataCache.has(normalized))
  }

  private resolveUploadImageMetadata(responseData: any, bits: Uint8Array): ImageMetadata | undefined {
    const parsed = parseImageMetadataFromBytes(bits)
    const serverWidth = Number(responseData?.image_width ?? responseData?.width)
    const serverHeight = Number(responseData?.image_height ?? responseData?.height)
    const serverSize = Number(responseData?.image_size ?? responseData?.size)
    const sizeBytes =
      bits.byteLength > 0 ? bits.byteLength : Number.isFinite(serverSize) && serverSize > 0 ? serverSize : undefined

    if (Number.isFinite(serverWidth) && serverWidth > 0 && Number.isFinite(serverHeight) && serverHeight > 0) {
      return {
        width: Math.round(serverWidth),
        height: Math.round(serverHeight),
        ...(sizeBytes ? { sizeBytes } : {}),
      }
    }
    return parsed
  }

  private isBilibiliImageHost(url: string): boolean {
    try {
      const host = new URL(url).hostname.toLowerCase()
      return host.endsWith(".hdslb.com") || host === "hdslb.com" || host.endsWith(".biliimg.com") || host === "biliimg.com"
    } catch {
      return false
    }
  }

  private async fetchRemoteImageViaWebFetch(url: string): Promise<string> {
    const headers: Record<string, string> = {
      "User-Agent": MockBrowser.HEADERS.MACOS_CHROME["User-Agent"],
    }
    if (this.isBilibiliImageHost(url)) {
      headers.Referer = "https://www.bilibili.com/"
    }
    const response = await this.webFetch(url, [headers], undefined, "GET", undefined, true, "base64", "base64")
    const status = Number(response?.status ?? 200)
    if (status >= 400) {
      throw new Error(`HTTP ${status}`)
    }
    return String(response?.body ?? "")
  }

  private async readRemoteImageWithTimeout(url: string, timeoutMs: number): Promise<string> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const readTask = async (): Promise<string> => {
        // B 站自有 CDN 会校验 Referer，优先走统一 webFetch 附带 B 站 Referer 避免浏览器直读 403
        if (this.isBilibiliImageHost(url)) {
          return await this.fetchRemoteImageViaWebFetch(url)
        }
        try {
          const base64Info = await this.baseExtendApi.readFileToBase64(url)
          const imageBase64 = String(base64Info?.imageBase64 ?? "")
          if (imageBase64) {
            return imageBase64
          }
        } catch (primaryErr) {
          // 浏览器直读受 CORS/Referer 限制失败时，回退通过统一 webFetch 读取
          if (typeof this.webFetch === "function") {
            return await this.fetchRemoteImageViaWebFetch(url)
          }
          throw primaryErr
        }
        return ""
      }

      return await Promise.race([
        readTask(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`获取图片尺寸超时（>${timeoutMs}ms）`))
          }, timeoutMs)
        }),
      ])
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer)
      }
    }
  }

  private async resolveRemoteImageMetadata(url: string): Promise<void> {
    try {
      const downloadableUrl = toDownloadableImageUrl(url)
      const imageBase64 = await this.readRemoteImageWithTimeout(downloadableUrl, REMOTE_IMAGE_METADATA_TIMEOUT_MS)
      if (!imageBase64) {
        this.logger.warn(`B站图片元数据获取为空，跳过尺寸写入: ${url}`)
        return
      }
      const bytes = base64ToBuffer(imageBase64)
      const metadata = parseImageMetadataFromBytes(bytes)
      if (!metadata) {
        this.logger.warn(`B站图片元数据解析失败，跳过尺寸写入: ${url}`)
        return
      }
      this.cacheImageMetadata(url, metadata)
    } catch (e: any) {
      this.logger.warn(`B站远程图片尺寸获取失败，跳过尺寸写入: ${url} => ${e?.message ?? e}`)
    }
  }

  private async prepareBilibiliContent(markdown: string) {
    const imageUrls = BilibiliUtils.extractImageUrls(markdown)
    const pendingRemoteUrls = imageUrls.filter(
      (url) => !this.hasCachedImageMetadata(url) && isRemoteImageUrl(url)
    )

    if (pendingRemoteUrls.length > 0) {
      const concurrency = Math.min(REMOTE_IMAGE_METADATA_CONCURRENCY, pendingRemoteUrls.length)
      let cursor = 0
      const workers = Array.from({ length: concurrency }, async () => {
        while (cursor < pendingRemoteUrls.length) {
          const currentUrl = pendingRemoteUrls[cursor++]
          await this.resolveRemoteImageMetadata(currentUrl)
        }
      })
      await Promise.all(workers)
    }

    return BilibiliUtils.parseMd(markdown, this.imageMetadataCache)
  }

  private async addDraft(post: Post) {
    // 适配 B 站专门格式
    const parsedBilibiliContent = await this.prepareBilibiliContent(post.markdown)
    const params = {
      type: 3,
      title: post.title,
      banner_url: "",
      content: JSON.stringify({
        ops: parsedBilibiliContent.ops,
      }),
      summary: "",
      words: 3,
      category: 15,
      list_id: 0,
      tid: 3,
      reprint: 0,
      tags: [],
      image_urls: [],
      origin_image_urls: [],
      media_id: "",
      spoiler: "",
      original: 0,
      top_video_bvid: "",
      up_reply_closed: 0,
      comment_selected: 0,
      private_pub: 2,
    }
    // formData
    const formData: any = new FormData()
    for (const key in params) {
      formData.append(key, params[key] ?? "")
    }
    await this.bilibiliFormFetch("/x/article/creative/draft/addupdate", formData)  }

  // ================
  // private methods
  // ================

  private async bilibiliFetch(
    url: string,
    headers: any = {},
    params: any = undefined,
    method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" = "GET",
    contentType: string = "application/json",
    isAbsolute: boolean = true,
    isCsrf: boolean = false
  ) {
    const csrf = CookieUtils.getCookieFromString("bili_jct", this.cfg.password)
    const fullUrl = isAbsolute ? url : StrUtil.pathJoin(this.cfg.apiUrl, url)
    const apiUrl = isCsrf ? BrowserUtil.setUrlParameter(fullUrl, "csrf", csrf) : fullUrl
    const reqHeaderMap = new Map<string, string>()
    reqHeaderMap.set("Cookie", this.cfg.password)

    const mergedHeaders = {
      ...Object.fromEntries(reqHeaderMap),
      "User-Agent": MockBrowser.HEADERS.MACOS_CHROME["User-Agent"],
      ...headers,
    }

    const body = params

    // 构建请求选项
    const requestOptions: RequestInit = {
      method: method,
      headers: mergedHeaders,
      body: params,
    }

    // 发送请求并返回响应
    const res = await this.webFetch(apiUrl, [mergedHeaders], body, method, contentType, true, "base64", "text")
    return res
  }

  private async bilibiliFormFetch(url: string, formData: FormData) {
    const apiUrl = StrUtil.pathJoin(this.cfg.apiUrl, url)
    const reqHeaderMap = new Map<string, string>()
    reqHeaderMap.set("Cookie", this.cfg.password)

    // header
    const mergedHeaders = {
      Cookie: this.cfg.password,
      "User-Agent": MockBrowser.HEADERS.MACOS_CHROME["User-Agent"],
    }

    // formData
    const csrf = CookieUtils.getCookieFromString("bili_jct", this.cfg.password)
    formData.append("csrf", csrf)

    const options: RequestInit = {
      method: "POST",
      headers: mergedHeaders,
      body: formData,
    }
    const res = await this.webFormFetch(apiUrl, [mergedHeaders], formData, true)
    return res
  }
}

export { BilibiliWebAdaptor }
