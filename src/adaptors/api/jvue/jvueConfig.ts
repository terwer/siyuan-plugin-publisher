/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { MetaweblogConfig } from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import {CategoryTypeEnum, PageTypeEnum} from "zhi-blog-api";

/**
 * Jvue 配置
 *
 * @author terwer
 * @since 1.20.0
 */
class JvueConfig extends MetaweblogConfig {
  /**
   * Jvue 配置项
   *
   * @param homeAddr 博客地址
   * @param apiUrl 博客api地址
   * @param username 用户名
   * @param password 密码
   * @param middlewareUrl 中间件地址
   */
  constructor(homeAddr: string, apiUrl: string, username: string, password: string, middlewareUrl?: string) {
    super(homeAddr, apiUrl, username, password, middlewareUrl)

    this.home = homeAddr
    this.apiUrl = apiUrl
    this.previewUrl = "/post/[postid].html"
    this.pageType = PageTypeEnum.Markdown
    this.showTokenTip = false
    this.allowPreviewUrlChange = false
    this.tagEnabled = true
    this.cateEnabled = true
    this.categoryType = CategoryTypeEnum.CategoryType_Multi
    this.allowCateChange = true
    this.knowledgeSpaceEnabled = false
    // issue #1580：Jvue 服务端图片上传依赖站点侧外部对象存储配置，当前无法确认稳定的图片地址契约，
    // 暂不开启外链图片转存（即使 MetaWeblog 基类开启也保持关闭），待平台侧地址契约明确后再启用。
    this.remoteImageUploadSupported = false
    this.platformImageUrlPatterns = []
  }
}

export { JvueConfig }
