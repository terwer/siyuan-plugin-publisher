/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { BlogConfig, PageTypeEnum } from "zhi-blog-api"
import { CommonBlogPlaceholder } from "~/src/adaptors/api/base/commonBlogPlaceholder.ts"

export class CommonBlogConfig extends BlogConfig {
  /**
   * 操作提示
   */
  public override placeholder = {} as CommonBlogPlaceholder

  /**
   * 平台是否支持把正文中的第三方外链图片转存到自己的图床（issue #1580）。
   *
   * 只有声明支持的平台才会在「图床设置 → 按平台单独设置」展示开关；
   * 默认关闭，避免改变其他平台现有的图片行为。
   */
  public remoteImageUploadSupported = false

  /**
   * 平台图床 URL 正则（字符串形式）。
   *
   * 命中即视为图片已在当前平台，发布时跳过、不重复上传。未声明时发布层
   * 退回首页/API 地址的同站点判断。
   */
  public platformImageUrlPatterns: string[] = []

  /**
   * 用户开关：发布时是否把正文中的第三方外链图片强制上传到当前图床。
   *
   * 默认关闭；关闭时正文里的外链图片保持原样。只对声明
   * `remoteImageUploadSupported` 的平台生效。
   */
  public forceUploadRemoteImages = false

  constructor(home: string, apiUrl: string, username: string, password: string, middlewareUrl?: string) {
    super()
    this.home = home
    this.apiUrl = apiUrl
    this.username = username
    this.password = password
    this.tokenSettingUrl = undefined
    this.apiStatus = false
    this.blogid = ""
    this.blogName = ""
    this.posidKey = ""
    this.previewUrl = ""
    this.pageType = PageTypeEnum.Markdown
    this.middlewareUrl = middlewareUrl
    // this.corsAnywhereUrl = ""
    // this.corsCookieArray = []
    this.usernameEnabled = false
    this.allowPreviewUrlChange = true
    this.showTokenTip = false
    this.yamlLinkEnabled = true
    this.placeholder = new CommonBlogPlaceholder()
  }
}
