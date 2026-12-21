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
import WordpressUtils from "~/src/adaptors/api/wordpress/wordpressUtils.ts"

/**
 * WordPress 配置
 *
 * @author terwer
 * @since 1.0.0
 */
class WordpressConfig extends MetaweblogConfig {
  /**
   * WordPress 配置项
   *
   * @param homeAddr WordPress 主页
   * @param username 用户名
   * @param password 密码
   * @param middlewareUrl 代理地址
   */
  constructor(homeAddr: string, username: string, password: string, middlewareUrl?: string) {
    super(homeAddr, "", username, password, middlewareUrl)

    const { home, apiUrl } = WordpressUtils.parseHomeAndUrl(homeAddr)
    this.home = home
    this.apiUrl = apiUrl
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
    // 再随 metaWeblog.newPost / metaWeblog.editPost 的文章结构提交，见 WordpressApiAdaptor。
    this.coverEnabled = true
    this.coverMode = CoverMode.Upload
    this.featuredImageEnabled = true
    // issue #1580：WordPress 媒体库图片位于站点域名下（/wp-content/uploads/），由同站点判断跳过。
    this.remoteImageUploadSupported = true
    this.platformImageUrlPatterns = []
  }
}

export { WordpressConfig }
