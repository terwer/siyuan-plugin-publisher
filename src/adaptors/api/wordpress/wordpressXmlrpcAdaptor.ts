/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { Post } from "zhi-blog-api"
import { StrUtil } from "zhi-common"
import { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { createAppLogger } from "~/src/utils/appLogger.ts"
import { MetaweblogBlogApiAdaptor } from "~/src/adaptors/api/base/metaweblog/metaweblogBlogApiAdaptor.ts"
import { MetaweblogConstants } from "~/src/adaptors/api/base/metaweblog/metaweblogConstants.ts"
import { WordpressConstants } from "~/src/adaptors/api/wordpress/wordpressConstants.ts"
import { type FeaturedImagePost } from "~/src/utils/featuredImage.ts"
import {
  getWordpressSourceDocId,
  prepareWordpressFeaturedImage,
} from "~/src/adaptors/api/wordpress/wordpressShared.ts"

/**
 * WordPress 特色图片（特写图）在 XML-RPC 文章结构里使用的字段名。
 *
 * `metaWeblog.newPost` / `metaWeblog.editPost` 都从 content struct 读取该字段，
 * 值是媒体库里图片附件的 ID；更新时传空值表示清除已设置的特写图。
 */
const WP_POST_THUMBNAIL_FIELD = "wp_post_thumbnail"

/**
 * WordPress XML-RPC 的自定义字段结构。
 *
 * 新建文章时不带 `id`；更新时带已有 meta 的 `id`，WordPress 才会原地更新，
 * 否则 `set_custom_fields` 会走 `add_post_meta` 并产生重复行。
 */
interface WordpressCustomField {
  id?: number | string
  key: string
  value: string
}

/**
 * 发布过程中携带的 WordPress XML-RPC 文章扩展字段。
 *
 * `custom_fields` 来自 `metaWeblog.getPost`；`customFieldsLoaded` 标记是否已经
 * 读取过现有字段，避免在读取失败时盲目新增 `siyuanid` 造成重复。
 */
type WordpressPost = Post & {
  custom_fields?: WordpressCustomField[]
  customFieldsLoaded?: boolean
}

/**
 * WordPress XML-RPC API 适配器
 *
 * @author terwer
 * @version 0.9.0
 * @since 0.9.0
 */
class WordpressXmlrpcAdaptor extends MetaweblogBlogApiAdaptor {
  /**
   * 初始化 WordPress XML-RPC API 适配器
   *
   * @param appInstance 应用实例
   * @param cfg 配置项
   */
  constructor(appInstance: PublisherAppInstance, cfg: WordpressConfig) {
    super(appInstance, cfg)
    this.logger = createAppLogger("wordpress-api-adaptor")
    this.cfg.blogid = "wordpress"
  }

  public override async newPost(post: Post, publish?: boolean): Promise<string> {
    // 特色图片需要先上传到媒体库拿到附件 ID，再随文章结构一起提交
    await this.prepareFeaturedImage(post)
    return await super.newPost(post, publish)
  }

  public override async editPost(postid: string, post: Post, publish?: boolean): Promise<boolean> {
    await this.prepareFeaturedImage(post)
    // 更新时先拿到已有 custom_fields，才能按 meta id 原地更新 siyuanid；
    // 正常单发/编辑流程已通过 metaWeblog.getPost 合并过平台文章，这里兼容快速发布等未合并的场景。
    await this.ensureCustomFields(post, postid)
    return await super.editPost(postid, post, publish)
  }

  /**
   * 追加 WordPress 平台私有字段：特色图片 + 来源思源文档 ID。
   *
   * @param post - 文章
   * @param postStruct - 已生成的公共字段
   * @param isEdit - 是否为更新已有文章
   */
  protected override extendPostStruct(post: Post, postStruct: Record<string, any>, isEdit: boolean): void {
    const featuredPost = post as FeaturedImagePost
    if (!StrUtil.isEmptyString(featuredPost.featuredImageAttachmentId)) {
      postStruct[WP_POST_THUMBNAIL_FIELD] = featuredPost.featuredImageAttachmentId
    } else if (isEdit && featuredPost.featuredImageCleared === true) {
      // 用户把已保存的特色图片清空后重新发布：更新时传空值删除特写图。
      // 新建文章不接受空附件 ID，因此只在更新时下发。
      postStruct[WP_POST_THUMBNAIL_FIELD] = ""
    }

    this.extendSourceIdMeta(post, postStruct, isEdit)
  }

  /**
   * 把思源文档 ID 作为 `siyuanid` 自定义字段写入文章结构。
   *
   * - 新建文章：直接追加，由 WordPress 创建 post meta。
   * - 更新文章：只有拿到已有 custom_fields 后才写入；已有 `siyuanid` 时带 meta id
   *   原地更新，避免每次发布都 add_post_meta 产生重复行。读取失败时跳过，不盲目新增。
   * - 没有来源文档 ID 时什么都不写，不伪造空值。
   *
   * @param post - 文章
   * @param postStruct - 已生成的公共字段
   * @param isEdit - 是否为更新已有文章
   */
  private extendSourceIdMeta(post: Post, postStruct: Record<string, any>, isEdit: boolean): void {
    const sourceDocId = getWordpressSourceDocId(post)
    if (StrUtil.isEmptyString(sourceDocId)) {
      return
    }

    const wordpressPost = post as WordpressPost
    const customFields = wordpressPost.custom_fields
    const fieldsLoaded = wordpressPost.customFieldsLoaded === true || Array.isArray(customFields)
    if (isEdit && !fieldsLoaded) {
      this.logger.warn("未获取到 WordPress 现有自定义字段，跳过 siyuanid 写入以避免重复")
      return
    }

    const existing = (customFields ?? []).filter((field) => field?.key === WordpressConstants.SIYUAN_ID_META_KEY)
    if (existing.length > 0) {
      const updatable = existing.filter((field) => field.id !== undefined && field.id !== null)
      if (updatable.length === 0) {
        this.logger.warn("现有 siyuanid 自定义字段缺少 meta id，跳过写入以避免重复")
        return
      }
      postStruct.custom_fields = updatable.map((field) => ({
        id: field.id,
        key: WordpressConstants.SIYUAN_ID_META_KEY,
        value: sourceDocId,
      }))
      return
    }

    postStruct.custom_fields = [{ key: WordpressConstants.SIYUAN_ID_META_KEY, value: sourceDocId }]
  }

  /**
   * 更新文章前补齐已有 custom_fields。
   *
   * `metaWeblog.getPost` 会返回 `custom_fields`（含 meta id），但快速发布等路径
   * 可能没有先合并平台文章；这里按需读取一次。读取失败时保留未加载标记，
   * `extendSourceIdMeta` 会跳过写入，避免产生重复的 siyuanid 行。
   *
   * @param post - 文章
   * @param postid - 平台文章 ID
   */
  private async ensureCustomFields(post: Post, postid: string): Promise<void> {
    if (StrUtil.isEmptyString(getWordpressSourceDocId(post))) {
      return
    }

    const wordpressPost = post as WordpressPost
    if (Array.isArray(wordpressPost.custom_fields)) {
      wordpressPost.customFieldsLoaded = true
      return
    }

    try {
      const platformPost = (await this.metaweblogCall(MetaweblogConstants.METHOD_GET_POST, [
        postid,
        this.cfg.username,
        this.cfg.password,
      ])) as { custom_fields?: WordpressCustomField[] } | null
      if (Array.isArray(platformPost?.custom_fields)) {
        wordpressPost.custom_fields = platformPost.custom_fields
        wordpressPost.customFieldsLoaded = true
      }
    } catch (e: any) {
      this.logger.warn(`读取 WordPress 自定义字段失败，跳过 siyuanid 写入：${e?.message ?? e}`)
    }
  }

  /**
   * 上传特色图片并记录附件 ID。
   *
   * 特色图片是正文之外的附加能力，失败不阻断正文发布。
   *
   * @param post - 文章
   */
  private async prepareFeaturedImage(post: Post): Promise<void> {
    await prepareWordpressFeaturedImage(post, {
      reader: this.baseExtendApi,
      uploadMedia: (mediaObject) => this.newMediaObject(mediaObject),
      pushMsg: (options) => this.baseExtendApi.pushMsg(options),
      logger: this.logger,
    })
  }
}

export { WordpressXmlrpcAdaptor }
export type { WordpressCustomField, WordpressPost }
