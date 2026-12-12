/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import * as _ from "lodash-es"
import { toRaw } from "vue"
import {
  BlogConfig,
  CategoryInfo,
  CoverSource,
  MathRenderModeEnum,
  MediaObject,
  PageEditMode,
  PageTypeEnum,
  PicbedServiceTypeEnum,
  Post,
  PostUtil,
  TagInfo,
  WebApi,
  WebConfig,
  YamlConvertAdaptor,
  YamlStrategy,
} from "zhi-blog-api"
import { IBlogApi } from "zhi-blog-api/dist/lib/IBlogApi"
import { IWebApi } from "zhi-blog-api/dist/lib/IWebApi"
import { HtmlUtil, ObjectUtil, StrUtil, YamlUtil } from "zhi-common"
import { SiyuanAttr, SiyuanKernelApi } from "zhi-siyuan-api"
import { BaseBlogApi } from "~/src/adaptors/api/base/baseBlogApi.ts"
import { BaseWebApi } from "~/src/adaptors/web/base/baseWebApi.ts"
import { usePicgoBridge } from "~/src/composables/usePicgoBridge.ts"
import { useSiyuanApi } from "~/src/composables/useSiyuanApi.ts"
import { useSiyuanDevice } from "~/src/composables/useSiyuanDevice.ts"
import { DynamicConfig, getDynPlatformKeyFromPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { usePlatformMetadataStore } from "~/src/stores/usePlatformMetadataStore.ts"
import { usePreferenceSettingStore } from "~/src/stores/usePreferenceSettingStore.ts"
import { createAppLogger, ILogger } from "~/src/utils/appLogger.ts"
import { getLocalDateParts } from "~/src/utils/dateUtils.ts"
import { BaseError } from "~/src/utils/BaseErrors.ts"
import { CATE_AUTO_NAME } from "~/src/utils/constants.ts"
import ImageUtils from "~/src/utils/ImageUtils.ts"
import { FormulaRenderService } from "~/src/utils/formulaRenderService.ts"
import { LuteUtil } from "~/src/utils/luteUtil.ts"
import { MdUtils } from "~/src/utils/mdUtils.ts"
import { base64ToBuffer, path, remoteImageToBase64Info } from "~/src/utils/polyfillUtils.ts"
import { shouldReadImageDirectly } from "~/src/utils/imageReadRoute.ts"
import { sanitizeSensitiveForLog } from "~/src/utils/sensitiveLogSanitizer.ts"
import { countLocalMarkdownImages, resolveImageUploadPolicy } from "~/src/utils/imageUploadPolicy.ts"
import { hashRemoteImageSource, readRemoteImageCache, writeRemoteImageCache } from "~/src/utils/remoteImageCache.ts"
import {
  buildRemoteImageName,
  describeRemoteImageError,
  extractRemoteImageUrls,
  formatByteSize,
  getRemoteImageLabel,
  isForceUploadRemoteImagesEnabled,
  isPlatformImageUrl,
  isSupportedRemoteImageMime,
  replaceMarkdownImageUrls,
  toDownloadableImageUrl,
  type RemoteImageUploadConfig,
} from "~/src/utils/remoteImageUpload.ts"
import { buildPlatformYamlFormatObj } from "~/src/utils/platformYaml.ts"
import { removeMarkdownHeadingNumbers, removeTitleNumber } from "~/src/utils/titleNumber.ts"
import { removeHtmlBlocksFromSiyuanMarkdown } from "~/src/utils/siyuanHtmlBlockCleaner.ts"
import { isCoverEnabled, resolveCoverLink, stripLeadingDocTitleImage } from "~/src/utils/coverImage.ts"
import { getFeaturedImage, type FeaturedImagePost } from "~/src/utils/featuredImage.ts"
import { toFeaturedImageMediaName } from "~/src/utils/featuredImageMedia.ts"
import {
  getYamlCoverKey,
  isPlatformCoverPath,
  isRemoteCoverUrl,
  isYamlCoverEnabled,
  needsCoverUpload,
  removeYamlCoverKey,
} from "~/src/utils/yamlCover.ts"
import {
  getMediaCacheContext,
  normalizeMediaCacheEndpoint,
  setMediaCacheContext,
  type MediaCacheContext,
} from "~/src/utils/mediaCacheContext.ts"
import { SypConfig } from "~/syp.config.ts"
import type { IPublishCfg } from "~/src/types/IPublishCfg.ts"
import { DiagramRenderService } from "~/src/utils/diagram/diagramRenderService.ts"
import { findDiagramFences } from "~/src/utils/diagram/diagramFenceParser.ts"
import { SiyuanDiagramAssetWriter } from "~/src/utils/diagram/siyuanDiagramAssetWriter.ts"
import {
  readSiyuanDiagramEnvironment,
  SiyuanDiagramRenderer,
} from "~/src/utils/diagram/siyuanDiagramRenderer.ts"
import {
  DEFAULT_DIAGRAM_RENDER_SCALE,
  DIAGRAM_RENDER_POLICY_ATTR,
  normalizeDiagramRenderPolicy,
  normalizeDiagramRenderScale,
  type DiagramPreparedAsset,
  type DiagramRenderTheme,
} from "~/src/utils/diagram/diagramTypes.ts"

interface DiagramRenderStage {
  service: DiagramRenderService
  assets: DiagramPreparedAsset[]
  errors: string[]
  converted: number
  skipped: number
}

/**
 * 各种模式共享的扩展基类
 *
 * @author terwer
 * @since 1.8.0
 */
class BaseExtendApi extends WebApi implements IBlogApi, IWebApi {
  private readonly logger: ILogger
  private readonly api: BaseBlogApi | BaseWebApi
  private readonly cfg: BlogConfig | WebConfig
  protected readonly picgoBridge: any
  private readonly isSiyuanOrSiyuanNewWin: boolean
  public readonly kernelApi: SiyuanKernelApi

  /**
   * 构造函数用于创建一个新的实例
   *
   * @param api - 一个 BaseBlogApi 或 BaseWebApi 实例，用于与 API 进行通信
   * @param cfg - 一个 BlogConfig 或 WebConfig 实例，用于配置
   */
  constructor(api: BaseBlogApi | BaseWebApi, cfg: BlogConfig | WebConfig) {
    super()
    this.logger = createAppLogger("base-extend-api")
    this.api = api
    this.cfg = cfg

    this.picgoBridge = usePicgoBridge()
    const { isInSiyuanOrSiyuanNewWin } = useSiyuanDevice()
    this.isSiyuanOrSiyuanNewWin = isInSiyuanOrSiyuanNewWin()
    const { kernelApi } = useSiyuanApi()
    this.kernelApi = kernelApi
  }

  /**
   * 在保存前编辑文章
   *
   * @param post - 要编辑的文章
   * @param id - 文章的可选 ID
   * @param publishCfg - 发布配置的可选参数
   * @returns 一个 Promise，解析为编辑后的文章
   */
  public async preEditPost(post: Post, id?: string, publishCfg?: any): Promise<Post> {
    // 处理通用封面：题头图/自定义封面优先，并从正文中剔除题头图
    post = await this.handleCoverImage(post, id, publishCfg)
    // 处理MD文件名
    post = await this.handleFilename(post, id, publishCfg)
    // 处理摘要
    post = await this.handleDesc(post, id, publishCfg)
    // 处理路径分类
    post = await this.handleCategories(post, id, publishCfg)

    // 文本图转图片：先渲染为临时资产，再由统一图片阶段上传并替换。
    // 上传失败时在 finally 中还原代码块，避免发布出指向临时资产的坏链接。
    let diagramStage: DiagramRenderStage | undefined
    try {
      const prepared = await this.prepareDiagramImages(post, id, publishCfg)
      post = prepared.post
      diagramStage = prepared.stage
      // 处理图片
      post = await this.handlePictures(post, id, publishCfg)
    } finally {
      if (diagramStage) {
        try {
          post = await this.finalizeDiagramImages(post, diagramStage)
        } finally {
          await this.cleanupDiagramImages(diagramStage)
        }
      }
    }
    // 处理Md
    post = await this.handleMd(post, id, publishCfg)
    // 处理静态站 Front Matter 封面：上传图片并记录平台可用地址，供 YAML 生成使用
    post = await this.handleYamlCover(post, publishCfg)
    // 处理YAML
    post = await this.handleYaml(post, id, publishCfg)
    // 处理其他
    post = await this.handleOther(post, id, publishCfg)
    // 处理公式（必须放在 YAML/HTML 定稿之后，避免被再次生成的 HTML 覆盖）
    post = await this.handleFormula(post, id, publishCfg)
    // 题头图/自定义都没有时，回退到正文首图
    post = this.resolveCoverFallbacks(post, publishCfg)
    // 媒体缓存上下文只在内存中传递，供平台适配器复用附件
    const mediaCacheContext = this.buildMediaCacheContext(id, publishCfg)
    if (mediaCacheContext) {
      setMediaCacheContext(post, mediaCacheContext)
    }
    return post
  }

  /**
   * 预览图片处理结果
   *
   * 与发布时的图片处理走同一条链路（按 cfg.picbedService 分流：PicGo 内核 / 平台图床），
   * 结果仅用于展示，不写回文档。
   *
   * @param doc - 要处理的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   */
  public async previewImageProcess(doc: Post, id?: string, publishCfg?: any): Promise<Post> {
    const prepared = await this.prepareDiagramImages(doc, id, publishCfg)
    let post = prepared.post
    const stage = prepared.stage
    try {
      post = await this.handlePictures(post, id, publishCfg)
      if (stage) {
        post = await this.finalizeDiagramImages(post, stage)
      }
      return post
    } finally {
      if (stage) {
        await this.cleanupDiagramImages(stage)
      }
    }
  }

  /**
   * 文本图转图片准备阶段。
   *
   * 渲染结果写入思源临时资产，并把代码块替换成 `assets/...` 图片标记；后续
   * `handlePictures` 会按当前平台图床配置统一上传和替换。
   */
  private async prepareDiagramImages(
    post: Post,
    id?: string,
    publishCfg?: any
  ): Promise<{ post: Post; stage?: DiagramRenderStage }> {
    const { getReadOnlyPublishPreferenceSetting } = usePreferenceSettingStore()
    const pref = getReadOnlyPublishPreferenceSetting()
    if (pref.value.diagramRenderEnabled === false || StrUtil.isEmptyString(id)) {
      return { post }
    }
    if (findDiagramFences(post.markdown).length === 0) {
      return { post }
    }

    try {
      const attrs = await this.kernelApi.getBlockAttrs(id)
      if (normalizeDiagramRenderPolicy(attrs?.[DIAGRAM_RENDER_POLICY_ATTR]) === "skip") {
        this.logger.info(`[diagram] skip by document policy doc=${id}`)
        return { post }
      }
    } catch (e) {
      this.logger.warn(`[diagram] read document policy failed doc=${id}`, e)
    }

    try {
      const imageUploadPolicy = await resolveImageUploadPolicy({
        kernelApi: this.kernelApi,
        docId: id,
        rules: pref.value.imageUploadExcludeDirs,
      })
      if (imageUploadPolicy.skip) {
        this.logger.info(`[diagram] skip because image upload policy skipped doc=${id}`)
        return { post }
      }
    } catch (e) {
      this.logger.warn(`[diagram] resolve image upload policy failed doc=${id}`, e)
    }

    const cfg: BlogConfig = publishCfg?.cfg
    if (!cfg) {
      return { post }
    }
    let picbedService = cfg.picbedService
    if (StrUtil.isEmptyString(picbedService)) {
      picbedService = await this.picgoBridge.getPicbedServiceType(cfg)
    }
    if (picbedService === PicbedServiceTypeEnum.None) {
      this.logger.info(`[diagram] skip because no picbed is available doc=${id}`)
      return { post }
    }

    let service: DiagramRenderService | undefined
    try {
      const env = readSiyuanDiagramEnvironment()
      const themeMode = pref.value.diagramRenderTheme ?? "light"
      const theme: DiagramRenderTheme = themeMode === "follow" ? env.theme : themeMode === "dark" ? "dark" : "light"
      const scale = normalizeDiagramRenderScale(pref.value.diagramRenderScale ?? DEFAULT_DIAGRAM_RENDER_SCALE)
      const renderer = new SiyuanDiagramRenderer({
        baseUrl: env.baseUrl,
        plantUmlServePath: env.plantUmlServePath,
        fetchImageBase64: (url: string) => this.readFileToBase64(url),
      })
      const writer = new SiyuanDiagramAssetWriter(this.kernelApi)
      service = new DiagramRenderService(renderer, writer)
      const result = await service.prepare(post.markdown, {
        enabled: true,
        skip: false,
        theme,
        scale,
        plantUmlServePath: env.plantUmlServePath,
      })
      post.markdown = result.markdown
      ;(post as any).diagramRenderErrors = result.errors
      ;(post as any).diagramRenderErrorDetails = result.errors
      ;(post as any).diagramRenderConvertedCount = result.converted
      ;(post as any).diagramRenderSkippedCount = result.skipped

      if (result.assets.length === 0) {
        service.dispose()
        return { post }
      }

      this.logger.info(`[diagram] prepared doc=${id} converted=${result.converted} skipped=${result.skipped}`)
      return {
        post,
        stage: {
          service,
          assets: result.assets,
          errors: result.errors,
          converted: result.converted,
          skipped: result.skipped,
        },
      }
    } catch (e: any) {
      service?.dispose()
      const message = `文本图渲染失败：${e?.message || e}；已保留代码块`
      this.logger.warn(`[diagram] prepare failed doc=${id}: ${message}`)
      ;(post as any).diagramRenderErrors = [message]
      ;(post as any).diagramRenderErrorDetails = [message]
      return { post }
    }
  }

  /**
   * 图片阶段结束后核对文本图是否真正上传成功；失败的把图片标记还原为代码块。
   */
  private async finalizeDiagramImages(post: Post, stage: DiagramRenderStage): Promise<Post> {
    const result = await stage.service.finalize(post.markdown, stage.assets)
    post.markdown = result.markdown
    if (result.reverted > 0) {
      post.html = LuteUtil.mdToHtml(post.markdown)
    }
    const errors = [...stage.errors, ...result.errors]
    ;(post as any).diagramRenderErrors = errors
    ;(post as any).diagramRenderErrorDetails = errors
    ;(post as any).diagramRenderConvertedCount = result.converted
    ;(post as any).diagramRenderSkippedCount = stage.skipped + result.reverted
    return post
  }

  private async cleanupDiagramImages(stage: DiagramRenderStage): Promise<void> {
    try {
      await stage.service.cleanup(stage.assets)
    } finally {
      stage.service.dispose()
    }
  }

  /**
   * 删除文章
   *
   * @param postid - 平台文章 ID
   * @param id - 思源文档ID（可选）
   * @param publishCfg - 发布配置（可选）
   */
  public async deletePost(postid: string, id?: string, publishCfg?: IPublishCfg): Promise<boolean> {
    return this.api.deletePost(postid, id, publishCfg)
  }

  public async getCategories(keyword?: string): Promise<CategoryInfo[]> {
    const cats = [] as CategoryInfo[]
    const { getPlatformMetadata } = usePlatformMetadataStore()
    const platformKey = getDynPlatformKeyFromPostidKey(this.cfg.posidKey)
    const { categories } = getPlatformMetadata(platformKey)

    categories.forEach((item: any) => {
      const cat = new CategoryInfo()
      cat.categoryId = item
      cat.categoryName = item
      cats.push(cat)
    })
    return cats
  }

  public async getTags(): Promise<TagInfo[]> {
    const tagInfos = [] as TagInfo[]
    const { getPlatformMetadata } = usePlatformMetadataStore()
    const platformKey = getDynPlatformKeyFromPostidKey(this.cfg.posidKey)
    const { tags } = getPlatformMetadata(platformKey)

    tags.forEach((item: any) => {
      const tag = new TagInfo()
      tag.tagId = item
      tag.tagName = item
      tagInfos.push(tag)
    })

    return tagInfos
  }

  // ================
  // private methods
  // ================
  /**
   * 处理MD文件名
   *
   * @param doc - 要处理YAML的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handleFilename(doc: Post, id?: string, publishCfg?: any) {
    const cfg = publishCfg?.cfg as any
    const post = _.cloneDeep(doc) as Post

    if (cfg?.mdFilenameRule) {
      cfg.useMdFilename = !!cfg?.mdFilenameRule?.includes("[filename]")
      // 处理文件规则：日期取作者本地日历日，与 Front Matter 的 date 保持一致
      const { yyyy, MM, dd } = getLocalDateParts(post.dateCreated)

      let filename = cfg.mdFilenameRule
      // 年月日
      filename = filename
        .replace(/\[yyyy]/g, yyyy)
        .replace(/\[MM]/g, MM)
        .replace(/\[mm]/g, MM)
        .replace(/\[dd]/g, dd)
      // 分类
      if (cfg?.mdFilenameRule?.includes("category")) {
        const cat = post?.categories?.[0] ?? ""
        filename = filename.replace("[category]", cat)
      }
      if (cfg?.mdFilenameRule?.includes("cats")) {
        const cat = post?.categories?.join("/") ?? ""
        filename = filename.replace(/\[cats]/, cat)
      }
      // 标签
      if (cfg?.mdFilenameRule?.includes("tag")) {
        const tag = post?.mt_keywords?.split(",")?.[0] ?? ""
        filename = filename.replace(/\[tag]/, tag)
      }
      if (cfg?.mdFilenameRule?.includes("tags")) {
        const tag = post?.mt_keywords?.split(",")?.join("/") ?? ""
        filename = filename.replace(/\[tags]/, tag)
      }
      if (cfg.useMdFilename) {
        // 使用真实文件名作为MD文件名
        filename = filename.replace(/\[filename]/g, post.originalTitle)
      } else {
        // 使用别名作为MD文件名
        filename = filename.replace(/\[slug]/g, post.wp_slug)
      }
      // 这里需要去除空格等 url 里面参数不允许的非法字符
      filename = MdUtils.getHumanFilename(filename)

      post.mdFilename = filename
    }

    const { getReadOnlyPublishPreferenceSetting } = usePreferenceSettingStore()
    const pref = getReadOnlyPublishPreferenceSetting()
    if (pref.value.fixTitle) {
      post.title = removeTitleNumber(post.title).replace(/\.md/g, "")
    }

    return post
  }

  /**
   * 处理摘要
   *
   * @param doc - 要处理YAML的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handleDesc(doc: Post, id?: string, publishCfg?: any) {
    const post = _.cloneDeep(doc) as Post

    // 同步摘要
    post.mt_excerpt = post.shortDesc
    post.mt_text_more = post.shortDesc

    return post
  }

  /**
   * 处理路径分类
   *
   * @param doc - 要处理YAML的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handleCategories(doc: Post, id?: string, publishCfg?: any) {
    const cfg: BlogConfig = publishCfg?.cfg
    const post = _.cloneDeep(doc) as Post

    const savePath = post.cate_slugs?.[0] ?? cfg.blogid
    const pathCates = []

    // 笔记层级作为文件路径
    if (savePath?.toString().includes(CATE_AUTO_NAME)) {
      cfg.usePathCategory = true
    }
    // 获取笔记层级
    const save_dir = path.dirname(post.link)
    // 使用层级作为文件保存路径
    if (cfg.usePathCategory) {
      // 自动映射分类
      const autoDir = path.join(savePath.replace(CATE_AUTO_NAME, ""), save_dir)
      post.cate_slugs = [autoDir]

      // 笔记层级作为分类
      const docPathArray = save_dir.split("/")
      if (docPathArray.length > 1) {
        for (let i = 1; i < docPathArray.length; i++) {
          const docPath = docPathArray[i]
          if (StrUtil.isEmptyString(docPath)) {
            continue
          }
          const docCate = HtmlUtil.removeTitleNumber(docPath)
          pathCates.push(docCate)
        }
      }
    }

    // 目录分类
    const mergedCategories = [...new Set([...(pathCates ?? []), ...(post?.categories ?? [])])].filter(
      (cate) => cate.trim() !== ""
    )
    post.categories = mergedCategories
    return post
  }

  /**
   * 处理正文
   *
   * @param doc - 要处理YAML的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handleMd(doc: Post, id?: string, publishCfg?: any) {
    const cfg: BlogConfig = publishCfg?.cfg
    const setting: typeof SypConfig = publishCfg?.setting
    const post = _.cloneDeep(doc) as Post

    // 处理MD
    let md = post.markdown

    // #435 过滤掉思源剪藏插件的引用摘要
    md = YamlUtil.extractMarkdown(md)

    // 处理标记
    // #691 闪卡标记渲染成Markdown之后去除==
    // md = md.replace(/==([^=]+)==/g, '<span style="font-weight: bold;" class="mark">$1</span>')
    // md = MdUtils.replaceSign(md, "=", "mark", "color: red;")
    // md = MdUtils.replaceSignToAnother(md, "=", "*", "*")
    md = MdUtils.replaceSignToAnother(md, "==", " **", "** ")

    // 处理加粗
    // #821 html发布的时候会出现有些格式没有转化
    // **这里是加粗**
    // <span data-type="strong">这里是加粗</span>
    // md = md.replace(/\*\*(.*?)\*\*/g, '<span style="font-weight: bold;" data-type="strong">$1</span>')
    // md = MdUtils.replaceSignToAnother(md, "**", " **", "** ")

    // 处理外链
    const { getReadOnlyPublishPreferenceSetting } = usePreferenceSettingStore()
    const pref = getReadOnlyPublishPreferenceSetting()

    // 去除正文标题编号（思源「标题块自动编号」会随 Markdown 导出写进标题文本）
    if (pref.value.fixTitle) {
      md = removeMarkdownHeadingNumbers(md)
    }

    const outerLinkRegex = /\[(.+?)]\(siyuan:\/\/blocks\/(\d+-\w+)\)/g
    md = await this.replaceOuterLinks(md, outerLinkRegex, { pref, cfg, setting })

    // 去除第三方插件写入的 HTML 块（issue #1905）。
    // oembed/书签卡片等以 HTML 块形式存在，不能只依赖 zhi-siyuan-api 的挂件 iframe 正则。
    if (pref.value.removeMdWidgetTag && id) {
      try {
        md = await removeHtmlBlocksFromSiyuanMarkdown(this.kernelApi, id, md)
      } catch (e) {
        this.logger.warn(`移除 HTML 块失败，保留原文继续发布 doc=${id}`, e)
      }
    }

    // 汇总结果
    post.markdown = md

    return post
  }

  /**
   * 处理其他属性
   *
   * @param doc - 要处理YAML的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handleOther(doc: Post, id?: string, publishCfg?: any) {
    const cfg: BlogConfig = publishCfg?.cfg
    const post = _.cloneDeep(doc) as Post

    // 发布格式
    const md = YamlUtil.extractMarkdown(post.markdown)
    post.html = LuteUtil.mdToHtml(md, { mathMarkers: true })
    if (cfg?.pageType == PageTypeEnum.Markdown) {
      post.description = post.markdown
    } else {
      post.description = post.html
    }
    return post
  }

  /**
   * 按平台配置渲染公式。
   *
   * 公式标记由 {@link LuteUtil.mdToHtml} 在发布链路中产出，这里统一消费；
   * 必须放在 YAML/HTML 定稿之后，否则会被后面的 Lute 渲染覆盖。
   *
   * @param doc - 要处理公式的 Post 对象
   * @param id - 思源笔记文档 ID（保留参数以便平台扩展）
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handleFormula(doc: Post, id?: string, publishCfg?: any) {
    const cfg: BlogConfig = publishCfg?.cfg
    const post = _.cloneDeep(doc) as Post
    if (!post.html) {
      return post
    }

    const mode = cfg?.mathRenderMode ?? MathRenderModeEnum.Native
    if (mode === MathRenderModeEnum.Native) {
      // 发布链路使用结构化标记，Native 模式需要还原成平台可自行渲染的原文
      post.html = FormulaRenderService.restoreNative(post.html)
    } else {
      post.html = await FormulaRenderService.process(post.html, {
        mode,
        imageUrlTemplate: cfg?.mathImageUrlTemplate,
      })
    }

    // HTML 平台的正文描述与 HTML 保持一致
    if (cfg?.pageType === PageTypeEnum.Html) {
      post.description = post.html
    }
    return post
  }

  /**
   * 处理YAML
   *
   * @param doc - 要处理YAML的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handleYaml(doc: Post, id?: string, publishCfg?: any) {
    const cfg: BlogConfig = publishCfg?.cfg
    const post = _.cloneDeep(doc) as Post

    const yamlAdaptor: YamlConvertAdaptor = this.api.getYamlAdaptor()
    switch (post.yamlType) {
      case YamlStrategy.Yaml_custom_auto: {
        // 先生成对应平台的yaml
        const yfmObj = yamlAdaptor.convertToYaml(post, undefined, cfg)
        // 同步发布内容
        post.yaml = yfmObj.formatter
        post.markdown = yfmObj.mdFullContent
        post.html = yfmObj.htmlContent
        break
      }
      case YamlStrategy.Yaml_custom_hand: {
        const defaultYaml = post.yaml
        if (
          this.checkPropertiesStartsWith(defaultYaml, "siyuan://") ||
          post.editMode !== PageEditMode.EditMode_source
        ) {
          // 按平台适配器重新生成，并保留已保存 YAML 里适配器不负责的字段（issue #2054）
          const yfmObj = await buildPlatformYamlFormatObj(yamlAdaptor, post, cfg)
          // 同步发布内容
          post.yaml = yfmObj.formatter
          post.markdown = yfmObj.mdFullContent
          post.html = yfmObj.htmlContent
        } else {
          // 修复 formatter 未生效
          post.markdown = YamlUtil.addYamlToMd(post.yaml, post.markdown)
        }
        break
      }
      default: {
        // 1、批量分发，此时 apiType 为空
        // 2、某些平台没有适配器
        // 这些情况生成默认的
        // 最新发布内容
        const yamlObj = PostUtil.toYamlObj(post)
        const yaml = YamlUtil.obj2Yaml(yamlObj)
        const md = YamlUtil.extractMarkdown(post.markdown)
        post.yaml = yaml
        post.markdown = md
        post.html = LuteUtil.mdToHtml(md, { mathMarkers: true })
        break
      }
    }

    // // 前面改过属性，需要再生成一次
    // const yamlAdaptor: YamlConvertAdaptor = this.api.getYamlAdaptor()
    // if (null !== yamlAdaptor) {
    //   let yamlObj: Record<string, any>
    //   const defaultYaml = await YamlUtil.yaml2ObjAsync(post.yaml)
    //   // 不确定那个字段才代表，所以全部检测一遍
    //   // 非源码模式还是需要转换的
    //   if (
    //     this.checkPropertiesStartsWith(defaultYaml, "siyuan://") ||
    //     post.editMode === PageEditMode.EditMode_simple ||
    //     post.editMode === PageEditMode.EditMode_complex
    //   ) {
    //     // 先生成对应平台的yaml
    //     yamlObj = yamlAdaptor.convertToYaml(post,undefined, cfg)
    //     // 同步发布内容
    //     post.yaml = yamlObj.formatter
    //     post.markdown = yamlObj.mdFullContent
    //     post.html = yamlObj.htmlContent
    //     this.logger.info("rehandled yaml using YamlConverterAdaptor")
    //   } else {
    //     const md = YamlUtil.extractMarkdown(post.markdown)
    //     // post.yaml 始终保持最新
    //     post.markdown = YamlUtil.addYamlToMd(post.yaml, md)
    //     post.html = LuteUtil.mdToHtml(md)
    //     this.logger.info("assign latest custom yaml to md")
    //   }
    // } else {
    //   // 同步发布内容
    //   const yamlObj = PostUtil.toYamlObj(post)
    //   const yaml = YamlUtil.obj2Yaml(yamlObj)
    //   const md = YamlUtil.extractMarkdown(post.markdown)
    //   post.yaml = yaml
    //   post.markdown = md
    //   post.html = LuteUtil.mdToHtml(md)
    //   this.logger.info("yaml adaptor not found, using default")
    // }

    return post
  }

  /**
   * 处理通用封面来源。
   *
   * 支持原生封面字段的平台按「思源题头图 → 自定义封面」先取候选；
   * 正文首图在图片处理完成后由 {@link resolveCoverFallbacks} 补齐。
   * 题头图同时从正文中剔除，避免它重复出现在正文首图。
   *
   * @param doc - 要处理的文章
   * @param id - 思源文档 ID
   * @param publishCfg - 发布配置
   */
  private async handleCoverImage(doc: Post, id?: string, publishCfg?: any): Promise<Post> {
    const cfg = publishCfg?.cfg as BlogConfig | undefined
    if (!isCoverEnabled(cfg)) {
      return doc
    }

    const post = _.cloneDeep(doc) as Post
    const featuredPost = post as FeaturedImagePost
    const custom = getFeaturedImage(post)
    const customPreferred = featuredPost.featuredImageTouched === true && !StrUtil.isEmptyString(custom)

    if (customPreferred) {
      post.cover = resolveCoverLink(this.kernelApi, custom)
      post.coverSource = CoverSource.Custom
    }

    if (!StrUtil.isEmptyString(id)) {
      try {
        const attrs = await this.kernelApi.getBlockAttrs(id)
        const titleImage = SiyuanKernelApi.parseDocTitleImage(attrs)
        if (!StrUtil.isEmptyString(titleImage)) {
          post.markdown = stripLeadingDocTitleImage(post.markdown, titleImage)
          if (!customPreferred) {
            post.cover = this.kernelApi.resolveDocTitleImageUrl(titleImage)
            post.coverSource = CoverSource.TitleImage
          }
        }
      } catch (e) {
        this.logger.warn(`读取文档题头图失败，跳过封面映射 doc=${id}`, e)
      }
    }

    // zhi 的 SiYuanApiAdaptor.getPost 可能已经把题头图写入 Post.cover
    if (!customPreferred && !StrUtil.isEmptyString(post.cover) && !post.coverSource) {
      post.coverSource = CoverSource.TitleImage
    }

    return post
  }

  /**
   * 题头图/自定义封面都没有时，回退到正文首图。
   *
   * @param post - 图片处理后的文章
   * @param publishCfg - 发布配置
   */
  private resolveCoverFallbacks(post: Post, publishCfg?: any): Post {
    const cfg = publishCfg?.cfg as BlogConfig | undefined
    if (!isCoverEnabled(cfg)) {
      return post
    }

    if (StrUtil.isEmptyString(post.cover)) {
      const firstImage = PostUtil.extractFirstImage(post)
      if (!StrUtil.isEmptyString(firstImage)) {
        post.cover = resolveCoverLink(this.kernelApi, firstImage)
        post.coverSource = CoverSource.FirstBodyImage
      }
    }

    if (StrUtil.isEmptyString(post.cover)) {
      const custom = getFeaturedImage(post)
      if (!StrUtil.isEmptyString(custom)) {
        post.cover = resolveCoverLink(this.kernelApi, custom)
        post.coverSource = CoverSource.Custom
      }
    }

    return post
  }

  /**
   * 处理静态站 Front Matter 封面。
   *
   * 与原生封面平台不同，静态站的封面是主题读取的 Front Matter 字段：
   * 用户上传的思源资源需要先提交到平台图片仓库，再把平台可用地址交给 YAML 生成层。
   * 用户主动清空时还要删掉已保存 YAML 里的旧封面，避免 mergeYamlObjs 把旧值合并回来。
   *
   * @param doc - 要处理的文章
   * @param publishCfg - 发布配置
   */
  private async handleYamlCover(doc: Post, publishCfg?: any): Promise<Post> {
    const cfg = publishCfg?.cfg as BlogConfig | undefined
    if (!isYamlCoverEnabled(cfg)) {
      return doc
    }

    const post = _.cloneDeep(doc) as Post
    const featuredPost = post as FeaturedImagePost
    const desired = featuredPost.featuredImage
    const raw = (desired ?? "").trim()

    if (raw === "") {
      // 用户主动清空：删除已保存的封面字段；未触碰时保留源码模式里手写的封面
      if (featuredPost.featuredImageTouched === true) {
        post.yaml = removeYamlCoverKey(post.yaml, getYamlCoverKey(cfg))
        post.cover = undefined
        post.coverSource = undefined
      }
      return post
    }

    try {
      if (isRemoteCoverUrl(raw) || isPlatformCoverPath(raw)) {
        post.cover = raw
      } else if (needsCoverUpload(raw)) {
        if ((post as any).imageUploadSkipped === true) {
          featuredPost.featuredImageError = "已按设置跳过图片自动上传，封面图未上传"
          return post
        }

        const absoluteUrl = resolveCoverLink(this.kernelApi, raw)
        const base64Info = await this.readFileToBase64(absoluteUrl)
        const mediaObject = this.createMediaObject(
          post,
          toFeaturedImageMediaName(base64Info.imageName, base64Info.mimeType),
          base64Info.mimeType,
          base64ToBuffer(base64Info.imageBase64)
        )
        const attachment = await this.api.newMediaObject(mediaObject)
        const platformUrl = attachment?.url ?? attachment?.link
        if (StrUtil.isEmptyString(platformUrl)) {
          throw new Error("平台未返回封面图片地址")
        }
        post.cover = platformUrl
      }
      post.coverSource = CoverSource.Custom
    } catch (e: any) {
      const message = e?.message || String(e)
      featuredPost.featuredImageError = `封面图设置失败：${message}`
      this.logger.error("封面图上传失败", e)
    }

    return post
  }

  /**
   * 构造文档级媒体缓存上下文。
   *
   * 仅用于平台适配器复用附件；没有文档 ID 时不挂载。
   *
   * @param id - 思源文档 ID
   * @param publishCfg - 发布配置
   */
  private buildMediaCacheContext(id?: string, publishCfg?: any): MediaCacheContext | undefined {
    if (StrUtil.isEmptyString(id)) {
      return undefined
    }

    // 预览链路只传 cfg，没有 dynCfg；从 posidKey 反推平台 key，避免不同平台共用空 key。
    let fallbackPlatformKey = ""
    try {
      fallbackPlatformKey = getDynPlatformKeyFromPostidKey(this.cfg.posidKey)
    } catch {
      fallbackPlatformKey = ""
    }

    return {
      kernelApi: this.kernelApi,
      docId: id,
      platformKey: publishCfg?.dynCfg?.platformKey || fallbackPlatformKey,
      endpoint: normalizeMediaCacheEndpoint(this.cfg.apiUrl || this.cfg.home || ""),
    }
  }

  /**
   * 思源内核 API 地址。
   *
   * 浏览器扩展/网页版没有思源宿主 origin，解析 `assets/...` 这类相对资源时必须使用内核地址。
   */
  public getSiyuanApiBaseUrl(): string {
    return (this.kernelApi as any)?.siyuanConfig?.apiUrl ?? ""
  }

  /**
   * 创建带媒体缓存上下文的媒体对象。
   *
   * 平台适配器上传封面等正文外图片时也应使用本方法，保证与正文图片共享去重缓存。
   *
   * @param post - 文章
   * @param name - 文件名
   * @param mimeType - 媒体类型
   * @param bits - 文件字节
   */
  public createMediaObject(post: Post, name: string, mimeType: string, bits: any): MediaObject {
    const mediaObject = new MediaObject(name, mimeType, bits)
    mediaObject.post = post
    const context = getMediaCacheContext(post)
    if (context) {
      setMediaCacheContext(mediaObject, context)
    }
    return mediaObject
  }

  /**
   * 处理图片
   *
   * @param doc - 要处理图片的 Post 对象
   * @param id - 思源笔记文档 ID
   * @param publishCfg - （可选）发布配置参数
   * @returns 一个 Promise，解析为处理后的 Post 对象
   */
  private async handlePictures(doc: Post, id: string, publishCfg?: any): Promise<Post> {
    const cfg: BlogConfig = publishCfg?.cfg
    const dynCfg: DynamicConfig = publishCfg?.dynCfg

    let post = _.cloneDeep(doc) as Post
    const mediaCacheContext = this.buildMediaCacheContext(id, publishCfg)
    if (mediaCacheContext) {
      setMediaCacheContext(post, mediaCacheContext)
    }

    // 图片自动上传策略：文章设置 > 目录排除规则 > 平台图床设置（issue #2040）
    const { getReadOnlyPublishPreferenceSetting } = usePreferenceSettingStore()
    const imageUploadPolicy = await resolveImageUploadPolicy({
      kernelApi: this.kernelApi,
      docId: id,
      rules: getReadOnlyPublishPreferenceSetting().value.imageUploadExcludeDirs,
    })
    const skipAutoUpload = imageUploadPolicy.skip === true
    if (skipAutoUpload) {
      const skippedCount = countLocalMarkdownImages(post.markdown)
      ;(post as any).imageUploadSkipped = true
      ;(post as any).imageUploadSkippedCount = skippedCount
      this.logger.info(
        `[image-upload-policy] skip doc=${id || "-"} source=${imageUploadPolicy.source} images=${skippedCount}`
      )
    }

    // 获取图床服务；命中跳过策略时等价于「不使用图床」，保留原始图片链接
    const picbedService = skipAutoUpload ? PicbedServiceTypeEnum.None : cfg.picbedService
    switch (picbedService) {
      case PicbedServiceTypeEnum.PicGo: {
        // ==========================
        // 使用 PicGo headless lib 上传图片
        // ==========================
        // 图片替换；外链转存开关同时适用于 PicGo 链路（zhi-siyuan-picgo 3.3.0+）
        try {
          const picbedName = this.getPicbedServiceName(cfg)
          const remoteCfg = cfg as BlogConfig & RemoteImageUploadConfig
          const picgoResult = await this.picgoBridge.handlePicgo(id, post.markdown, {
            includeRemoteImages: remoteCfg.forceUploadRemoteImages === true,
          })
          post.markdown = picgoResult.markdown
          // 3.3.0 部分图片失败时仍会替换成功的图片并返回 flag=true，errmsg 作为警告汇总
          for (const warning of picgoResult.warnings ?? []) {
            const imgErrMsg = `PicGo 图床部分图片上传失败(使用${picbedName}): ${warning}`
            this.logger.warn(imgErrMsg)
            ;(post as any).imageUploadErrors = [...((post as any).imageUploadErrors ?? []), imgErrMsg]
          }
          for (const detail of picgoResult.warningDetails ?? []) {
            ;(post as any).imageUploadErrorDetails = [
              ...((post as any).imageUploadErrorDetails ?? []),
              `PicGo 图床部分图片上传失败(使用${picbedName}): ${detail}`,
            ]
          }
        } catch (e: any) {
          const message = e?.message || e
          const diagnosticMessage = this.formatDiagnosticError(e)
          const picbedName = this.getPicbedServiceName(cfg)
          const imgErrMsg = `PicGo 图床内核上传失败(使用${picbedName}): ${message}`
          this.logger.error(imgErrMsg, e)
          ;(post as any).imageUploadErrors = [...((post as any).imageUploadErrors ?? []), imgErrMsg]
          ;(post as any).imageUploadErrorDetails = [
            ...((post as any).imageUploadErrorDetails ?? []),
            `PicGo 图床内核上传失败(使用${picbedName}): ${diagnosticMessage}`,
          ]
        }
        break
      }
      case PicbedServiceTypeEnum.Bundled: {
        // ==========================
        // 使用平台上传图片
        // ==========================
        const picbedName = this.getPicbedServiceName(cfg)

        // 外链图片转存（issue #1580）：先把正文里的第三方外链图片上传到当前平台图床，
        // 只替换本次发布内容；失败逐张收集，不阻断发布。
        if (!skipAutoUpload) {
          post = await this.transferRemoteImages(post, id, cfg, picbedName)
        }

        let useMacro = false
        // 找到所有的图片
        const images = await this.getImagesFromMd(id, post.markdown)
        // 批量处理图片上传
        const urlMap = {}
        for (const image of images) {
          try {
            const imageUrl = image.url
            // 在线图片不重复上传；但图片缓存可能已把本地图片换成远端地址，
            // 这时仍要把正文里的本地链接替换成缓存地址，否则切换图床后会留下本地链接。
            const siyuanApiBaseUrl = this.getSiyuanApiBaseUrl()
            const pageOrigin = typeof window !== "undefined" ? window.location?.origin : ""
            const isSiyuanAsset =
              Boolean(siyuanApiBaseUrl) && imageUrl.startsWith(siyuanApiBaseUrl) // 远程内核资源
            if (imageUrl.startsWith("http") && !imageUrl.startsWith(pageOrigin) && !isSiyuanAsset) {
              if (image.originUrl && image.originUrl !== imageUrl) {
                urlMap[image.originUrl] = imageUrl
              }
              continue
            }
            const base64Info = await this.readFileToBase64(imageUrl)
            const bits = base64ToBuffer(base64Info.imageBase64)
            const mediaObject = this.createMediaObject(post, image.name, base64Info.mimeType, bits)
            const attachResult = await this.api.newMediaObject(mediaObject)
            // =======
            // 旧版使用 URL，confluence 使用 macro，macro 优先
            // =======
            if (attachResult && attachResult.macro) {
              urlMap[image.originUrl] = attachResult.macro
              useMacro = true
            } else if (attachResult && attachResult.url) {
              urlMap[image.originUrl] = attachResult.url
            }
          } catch (e) {
            const message = e.message || e
            const diagnosticMessage = this.formatDiagnosticError(e)
            let ignoreError = false
            if (message.includes(BaseError.NO_PAGE_ID_FOUND_IN_MEDIA_MACRO_MODE)) {
              ignoreError = true
            }
            if (!ignoreError) {
              const imgErrMsg = `${image.name} 同步失败(使用${picbedName}): ${message}`
              this.logger.error(imgErrMsg, e)
              // 将图片上传错误收集到post自定义属性上，以便上层调用方能感知到
              if (!(post as any).imageUploadErrors) {
                (post as any).imageUploadErrors = []
              }
              (post as any).imageUploadErrors.push(imgErrMsg)
              if (!(post as any).imageUploadErrorDetails) {
                (post as any).imageUploadErrorDetails = []
              }
              ;(post as any).imageUploadErrorDetails.push(`${image.name} 同步失败(使用${picbedName}): ${diagnosticMessage}`)
            } else {
            }
          }
        }

        // 图片替换（没有成功上传的图片时跳过，避免空正则扫描整篇正文）
        if (Object.keys(urlMap).length > 0) {
          if (useMacro) {
            // Confluence宏替换
            for (const key in urlMap) {
              if (urlMap.hasOwnProperty(key)) {
                const regex = ImageUtils.genMdImageRegex(key)
                post.markdown = post.markdown.replace(regex, urlMap[key])
              }
            }
          } else {
            // 其他链接替换
            const pictureReplacePattern = new RegExp(
              Object.keys(urlMap)
                .map((key) => ImageUtils.escapeRegExp(key))
                .join("|"),
              "g"
            )
            const replaceUrl = (match: string): string => {
              return urlMap[match] || match
            }
            post.markdown = post.markdown.replace(pictureReplacePattern, replaceUrl)
          }
        }
        break
      }
      default: {
        break
      }
    }

    // 利用 lute 把 md 转换成 html（公式先输出结构化标记，发布前按平台统一渲染）
    post.html = LuteUtil.mdToHtml(post.markdown, { mathMarkers: true })

    return post
  }

  /**
   * 外链图片转存：把正文中的第三方外链图片下载后上传到当前平台图床。
   *
   * 行为约束（issue #1580）：
   * - 只处理正文里的 http(s) 外链，思源本地资源交给原有链路；
   * - 已经在当前平台图床的图片跳过；
   * - 同一文档、同一平台重复发布时复用文档属性里的缓存；
   * - 单张失败只记录错误，不阻断整篇发布；
   * - 只替换发布用的 Markdown 副本，不回写思源正文和原图链接。
   *
   * @param doc - 要处理的文章
   * @param id - 思源文档 ID
   * @param cfg - 当前平台配置
   * @param picbedName - 图床名称（用于错误提示）
   */
  private async transferRemoteImages(
    doc: Post,
    id: string,
    cfg: BlogConfig,
    picbedName: string
  ): Promise<Post> {
    const remoteCfg = cfg as BlogConfig & RemoteImageUploadConfig
    if (!isForceUploadRemoteImagesEnabled(remoteCfg)) {
      return doc
    }

    const post = doc
    const excludedUrlPrefixes = [this.getSiyuanApiBaseUrl()]
    if (typeof window !== "undefined" && window.location?.origin) {
      excludedUrlPrefixes.push(window.location.origin)
    }

    const remoteUrls = extractRemoteImageUrls(post.markdown, {
      excludeUrlPrefixes: excludedUrlPrefixes.filter(Boolean),
    })
    if (remoteUrls.length === 0) {
      return post
    }

    const pendingUrls = remoteUrls.filter((url) => !isPlatformImageUrl(url, remoteCfg))
    const skippedCount = remoteUrls.length - pendingUrls.length
    if (pendingUrls.length === 0) {
      this.logger.info(
        `[remote-image] skip doc=${id || "-"} images=${remoteUrls.length} alreadyOnPlatform=${skippedCount}`
      )
      return post
    }

    const context = getMediaCacheContext(post) ?? this.buildMediaCacheContext(id)
    const cache = context ? await readRemoteImageCache(context, "bundled") : undefined
    const urlMap: Record<string, string> = Object.create(null)
    let uploadedCount = 0
    let reusedCount = 0
    let failedCount = 0

    for (const sourceUrl of pendingUrls) {
      const sourceKey = sourceUrl.trim()
      const cacheKey = hashRemoteImageSource(sourceKey)
      const cached = cache?.items?.[cacheKey]
      if (cached && cached.source === sourceKey && cached.url) {
        urlMap[sourceUrl] = cached.url
        reusedCount++
        continue
      }

      let bitsLength = 0
      try {
        const base64Info = await this.readFileToBase64(toDownloadableImageUrl(sourceUrl))
        const mimeType = String(base64Info?.mimeType ?? "")
        if (!isSupportedRemoteImageMime(mimeType)) {
          throw new Error(`返回内容不是支持的图片格式（${mimeType || "未知"}），可能被防盗链或需要登录`)
        }
        const imageBase64 = String(base64Info?.imageBase64 ?? "")
        if (!imageBase64) {
          throw new Error("图片下载结果为空")
        }

        const bits = base64ToBuffer(imageBase64)
        bitsLength = Number(bits?.length ?? bits?.byteLength ?? 0)
        const name = buildRemoteImageName(sourceUrl, mimeType, cacheKey)
        const mediaObject = this.createMediaObject(post, name, mimeType || "application/octet-stream", bits)
        const attachment = await this.api.newMediaObject(mediaObject)
        const platformUrl = attachment?.url ?? attachment?.link
        if (StrUtil.isEmptyString(platformUrl)) {
          throw new Error("平台未返回图片地址")
        }

        urlMap[sourceUrl] = platformUrl
        if (cache) {
          cache.items[cacheKey] = { source: sourceKey, url: platformUrl, updatedAt: Date.now() }
        }
        uploadedCount++
      } catch (e) {
        failedCount++
        const reason = describeRemoteImageError(e)
        const sizeHint = bitsLength > 0 ? `（${formatByteSize(bitsLength)}）` : ""
        const label = getRemoteImageLabel(sourceUrl)
        const summary = `外链图片 ${label} 转存失败(使用${picbedName}): ${reason}${sizeHint}`
        this.logger.warn(`[remote-image] ${summary} url=${sourceUrl}`, e)
        ;(post as any).imageUploadErrors = [...((post as any).imageUploadErrors ?? []), summary]
        ;(post as any).imageUploadErrorDetails = [
          ...((post as any).imageUploadErrorDetails ?? []),
          `外链图片 ${sourceUrl} 转存失败(使用${picbedName}): ${this.formatDiagnosticError(e)}`,
        ]
      }
    }

    if (cache && uploadedCount > 0 && context) {
      await writeRemoteImageCache(context, "bundled", cache)
    }
    if (Object.keys(urlMap).length > 0) {
      post.markdown = replaceMarkdownImageUrls(post.markdown, urlMap)
    }

    this.logger.info(
      `[remote-image] done doc=${id || "-"} remote=${remoteUrls.length} skipped=${skippedCount} ` +
        `uploaded=${uploadedCount} reused=${reusedCount} failed=${failedCount}`
    )
    return post
  }

  /**
   * 获取图床服务名称（用于错误信息）
   */
  private getPicbedServiceName(cfg: BlogConfig): string {
    switch (cfg.picbedService) {
      case PicbedServiceTypeEnum.Bundled: return "平台图床"
      case PicbedServiceTypeEnum.PicGo: return "PicGo"
      case PicbedServiceTypeEnum.None: return "无"
      default: return String(cfg.picbedService || "未知")
    }
  }

  private formatDiagnosticError(error: any): string {
    const diagnostic = error?.diagnosticMessage || error?.cause?.stack || error?.stack || error?.message || error
    const sanitized = sanitizeSensitiveForLog(diagnostic)
    return typeof sanitized === "string" ? sanitized : JSON.stringify(sanitized)
  }

  public async getImagesFromMd(id: string, markdown: string) {
    return this.picgoBridge.getImageItemsFromMd(id, markdown)
  }

  /**
   * 读取文件并将其转换为 Base64 编码
   *
   * 浏览器宿主（如浏览器访问 Docker/远程部署的思源）里，同源图片由页面直接读取，
   * 以保留浏览器登录会话；只有跨源图片才交给发布传输层代理（issue #2028）。
   *
   * @param url - 要读取的文件的 URL
   */
  public async readFileToBase64(url: string): Promise<any> {
    let base64Info: any
    if (shouldReadImageDirectly(url, { inSiyuanDesktop: this.isSiyuanOrSiyuanNewWin })) {
      base64Info = await remoteImageToBase64Info(url)
    } else {
      let response: any
      if (this.api instanceof BaseBlogApi) {
        const blogApi = this.api as BaseBlogApi
        response = await blogApi.apiFetch(url, [], undefined, "GET", undefined, true, "base64", "base64")
      } else if (this.api instanceof BaseWebApi) {
        const webApi = this.api as BaseWebApi
        response = await webApi.webFetch(url, [], undefined, "GET", undefined, true, "base64", "base64")
      } else {
        throw new Error("proxyFetch is not valid")
      }
      const base64String = response.body
      let imageName = "unknown-image"
      if (url) {
        imageName = url.substring(url.lastIndexOf("/") + 1)
      }
      base64Info = {
        imageName,
        mimeType: response.contentType,
        imageBase64: base64String,
      }
    }

    return base64Info
  }

  /**
   * 推送消息
   *
   * @param param 参数
   */
  public async pushMsg(param: { msg: string; timeout: number }) {
    await this.kernelApi.pushMsg(param)
  }

  /**
   * 替换链接
   *
   * @param text 文本
   * @param regex 正则
   * @param options 选项
   * @private
   */
  private async replaceOuterLinks(
    text: string,
    regex: RegExp,
    options: { pref: any; cfg: any; setting: typeof SypConfig }
  ) {
    const { pref, cfg, setting } = options
    const that = this
    const matches = Array.from(text.matchAll(regex))

    let replacedText = text
    for (const match of matches) {
      const [fullMatch, title, id] = match

      // processedTitle
      let processedTitle = title
      if (pref.value.fixTitle) {
        processedTitle = removeTitleNumber(processedTitle)
      }

      // outerLink
      let outerLink: string
      // 获取预览链接
      // 如果已发布替换成别名
      const postMeta = ObjectUtil.getProperty(setting, id, {})
      const posidKey = cfg.posidKey
      // eslint-disable-next-line no-prototype-builtins
      if (!postMeta.hasOwnProperty(posidKey)) {
        // 包括未配置和未勾选
        if (pref.value.ignoreBlockRef !== true) {
          this.logger.error("引用的文档尚未发布，您可以删除此外链再发布，或者先发布外链文章 =>", id)
          throw new Error(`引用的文档 ${id} 尚未发布，您可以删除此外链再发布，或者先发布外链文章`)
        }
        // 配置了忽略块链接的直接用纯文本
        // https://github.com/terwer/siyuan-plugin-publisher/issues/1202#issuecomment-2542653498
        // outerLink = `siyuan://blocks/${id}`
        replacedText = replacedText.replace(fullMatch, processedTitle)
      } else {
        let previewUrl: string
        const postid = postMeta[posidKey]
        previewUrl = await that.api.getPostPreviewUrl(postid)
        if (cfg?.mdFilenameRule?.includes("[filename]")) {
          const slug = postMeta[SiyuanAttr.Custom_slug]
          const filename = path.basename(postid).replace(/\.md/g, "")
          previewUrl = previewUrl.replace(filename, slug)
        }
        // 路径保持原样
        if (!previewUrl.startsWith("http") && !previewUrl.startsWith("/")) {
          previewUrl = `/${previewUrl}`
        }
        outerLink = previewUrl
        replacedText = replacedText.replace(fullMatch, `[${processedTitle}](${outerLink})`)
      }
    }

    return replacedText
  }

  /**
   * 检测属性是否包含某个字符串
   *
   * @param obj object
   * @param prefix 前缀
   * @private
   */
  private checkPropertiesStartsWith(obj: any, prefix: string) {
    if (ObjectUtil.isEmptyObject(obj)) {
      return false
    }

    for (const key in obj) {
      if (obj.hasOwnProperty(key) && !StrUtil.isEmptyString(obj[key])) {
        if (obj[key].startsWith(prefix)) {
          return true
        }
      }
    }
    return false
  }
}

export { BaseExtendApi }
