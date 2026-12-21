/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { PageTypeEnum, WebConfig } from "zhi-blog-api"
import { CommonWebPlaceholder } from "~/src/adaptors/web/base/commonWebPlaceholder.ts"

/**
 * 网页授权配置
 */
export class CommonWebConfig extends WebConfig {
  /**
   * 操作提示
   */
  public override placeholder = {} as CommonWebPlaceholder

  /**
   * 平台是否支持把正文中的第三方外链图片转存到自己的图床（issue #1580）。
   *
   * 纯 Web 平台与 API 平台共用同一套能力声明；只有显式开启的平台才会在
   * 「图床设置 → 按平台单独设置」展示可用开关。
   */
  public remoteImageUploadSupported = false

  /**
   * 平台图床 URL 正则（字符串形式）。
   *
   * 命中即视为图片已在当前平台图床，发布时跳过；未声明时发布层退回
   * 首页/API 地址的同站点判断。
   */
  public platformImageUrlPatterns: string[] = []

  /**
   * 用户开关：发布时是否把正文中的第三方外链图片强制上传到当前图床。
   *
   * 属于用户可配置项，默认关闭，存量配置中的值会被保留。
   */
  public forceUploadRemoteImages = false

  constructor(home: string, apiUrl: string, username: string, password: string, middlewareUrl?: string) {
    super(password, middlewareUrl)
    this.home = home
    this.apiUrl = apiUrl
    this.username = username
    this.password = password
    this.apiStatus = false
    this.blogid = ""
    this.blogName = ""
    this.posidKey = ""
    this.previewUrl = ""
    this.pageType = PageTypeEnum.Markdown
    this.middlewareUrl = middlewareUrl
    this.usernameEnabled = false
    this.allowPreviewUrlChange = true
    this.showTokenTip = false
    this.yamlLinkEnabled = true
    this.tagEnabled = false
    this.cateEnabled = false
    this.knowledgeSpaceEnabled = false
    this.placeholder = new CommonWebPlaceholder()
  }
}
