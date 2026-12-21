/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { CommonWebConfig } from "../base/commonWebConfig"
import { CategoryTypeEnum, CoverMode, PageTypeEnum, PasswordType } from "zhi-blog-api"

/**
 * Halo 网页版配置
 */
class HalowebConfig extends CommonWebConfig {
  public logoutUrl: string

  /**
   * 是否支持原生封面字段。
   *
   * 发布层按「题头图 → 正文首图 → 自定义」解析，Halo 直接使用最终链接。
   */
  public coverEnabled = true

  /**
   * Halo `spec.cover` 接受封面 URL，不需要先上传成附件。
   */
  public coverMode = CoverMode.Url

  /**
   * 允许在发布表单中自定义封面（上传/填写链接）。
   */
  public featuredImageEnabled = true

  constructor(home: string, middlewareUrl?: string) {
    super(home, home, "", "", middlewareUrl)

    this.logoutUrl = `${home}/logout`
    this.previewUrl = "/archives/{slug}"
    this.pageType = PageTypeEnum.Html
    this.usernameEnabled = false
    this.showTokenTip = false
    this.allowPreviewUrlChange = true
    this.tagEnabled = true
    this.cateEnabled = true
    this.categoryType = CategoryTypeEnum.CategoryType_Multi
    this.allowCateChange = true
    this.knowledgeSpaceEnabled = false
    // issue #1580：支持把正文里的第三方外链图片转存到 Halo 附件库。
    // 本地存储的附件地址位于站点域名下（/upload/），由同站点判断跳过；
    // 站点配置 S3 等外部存储时返回的第三方存储域名无法预先声明为固定模式（已知限制）。
    this.remoteImageUploadSupported = true
    this.platformImageUrlPatterns = []
  }
}

export { HalowebConfig }
