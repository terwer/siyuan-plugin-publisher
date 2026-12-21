/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { MetaweblogConfig } from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import { CategoryTypeEnum, CoverMode, PageTypeEnum } from "zhi-blog-api"
import WordpressUtils, { type WordpressApiMode } from "~/src/adaptors/api/wordpress/wordpressUtils.ts"

/**
 * WordPress 配置
 *
 * @author terwer
 * @since 1.0.0
 */
class WordpressConfig extends MetaweblogConfig {
  /**
   * WordPress API 模式。
   *
   * - `rest`：WordPress REST API（新建账号默认）
   * - `xmlrpc`：WordPress XML-RPC（历史配置按端点推断保留）
   */
  public apiMode: WordpressApiMode = "rest"

  /**
   * WordPress 配置项
   *
   * @param homeAddr WordPress 主页或完整 API 地址
   * @param username 用户名
   * @param password 密码
   * @param middlewareUrl 代理地址
   */
  constructor(homeAddr: string, username: string, password: string, middlewareUrl?: string) {
    super(homeAddr, "", username, password, middlewareUrl)

    const { home, apiUrl, apiMode } = WordpressUtils.parseAddress(homeAddr, "rest")
    this.home = home
    this.apiUrl = apiUrl
    this.apiMode = apiMode
    this.previewUrl = "/?p=[postid]"
    this.pageType = PageTypeEnum.Html
    this.usernameEnabled = true
    this.showTokenTip = false
    this.allowPreviewUrlChange = true
    this.tagEnabled = true
    this.cateEnabled = true
    this.categoryType = CategoryTypeEnum.CategoryType_Multi
    this.allowCateChange = true
    this.knowledgeSpaceEnabled = false

    // WordPress 的文章支持特写图（featured image）：图片先上传到媒体库拿到附件 ID，
    // 再随文章结构提交（XML-RPC 走 metaWeblog.newPost / editPost，REST 走 post.featured_media）。
    this.coverEnabled = true
    this.coverMode = CoverMode.Upload
    this.featuredImageEnabled = true
    // WordPress 支持发布状态与自定义发布时间（XML-RPC 模式由运行时关闭发布时间）
    this.postStatusEnabled = true
    this.publishTimeEnabled = this.apiMode === "rest"
    // issue #1580：WordPress 媒体库图片位于站点域名下（/wp-content/uploads/），由同站点判断跳过。
    this.remoteImageUploadSupported = true
    this.platformImageUrlPatterns = []
  }
}

export { WordpressConfig }
