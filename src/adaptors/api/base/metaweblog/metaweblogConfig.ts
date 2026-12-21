/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { CategoryTypeEnum, PageTypeEnum, PicbedServiceTypeEnum } from "zhi-blog-api"
import { MetaweblogPlaceholder } from "~/src/adaptors/api/base/metaweblog/metaweblogPlaceholder.ts"
import { CommonBlogConfig } from "~/src/adaptors/api/base/commonBlogConfig.ts"

/**
 * Metaweblog配置类
 */
export class MetaweblogConfig extends CommonBlogConfig {
  /**
   * 首页
   */
  public override home = ""

  /**
   * API地址
   */
  public override apiUrl = ""
  /**
   * 用户名
   */
  public override username = ""
  /**
   * 密码
   */
  public override password = ""

  /**
   * 是否发布
   */
  public override apiStatus = false

  /**
   * 博客ID
   */
  public override blogid = ""

  /**
   * 博客名（API获取）
   */
  public override blogName = ""

  /**
   * 文章别名key
   */
  public override posidKey = ""

  /**
   * 文章预览链接
   */
  public override previewUrl = ""

  /**
   * 文章类型
   */
  public override pageType = PageTypeEnum.Markdown

  /**
   * 操作提示
   */
  public override placeholder = {} as MetaweblogPlaceholder

  /**
   * 跨域请求代理
   */
  public override middlewareUrl = ""

  /**
   * 是否经宿主自身的网络栈直连（Electron `session.fetch`，即 Chromium 网络栈）。
   *
   * 适用于按客户端特征拒绝 Node fetch、但宿主内访问正常的站点（如 WordPress.com）。
   * 宿主不具备该能力时会自动回退既有通道，不会硬失败。默认关闭，不影响其他 MetaWeblog 平台。
   *
   * **与 `isCorsProxy` 互相独立**：本项只表达「经宿主网络栈直连」，是否还需要额外网络条件
   * 因平台而异，不做任何隐含绑定；若平台同时希望支持用户自备的跨域代理，另开 `isCorsProxy`
   * 并在其配置项填入代理地址即可（见 `resolveXmlrpcTransport` 的选型规则）。
   */
  public isHostSessionFetch = false

  /**
   * 是否支持发布时设置特色图片（平台侧的特写图 / featured image）。
   *
   * 默认关闭：只有平台协议确实提供该能力时才在平台配置里打开。关闭时发布表单不展示该字段，
   * 发布链路也不会读取或改写它，其它 MetaWeblog 平台的行为完全不变。
   */
  public featuredImageEnabled = false

  constructor(home: string, apiUrl: string, username: string, password: string, middlewareUrl?: string) {
    super(home, apiUrl, username, password, middlewareUrl)

    this.home = home
    this.apiUrl = apiUrl
    this.username = username
    this.password = password
    this.apiStatus = false
    this.blogid = ""
    this.blogName = ""
    this.posidKey = ""
    this.previewUrl = ""
    this.pageType = PageTypeEnum.Html
    this.middlewareUrl = middlewareUrl
    this.placeholder = new MetaweblogPlaceholder()
    this.usernameEnabled = true
    this.showTokenTip = false
    this.allowPreviewUrlChange = true
    this.tagEnabled = true
    this.cateEnabled = true
    this.categoryType = CategoryTypeEnum.CategoryType_Multi
    this.allowCateChange = true
    this.knowledgeSpaceEnabled = false
    // MetaWeblog 协议自带 metaWeblog.newMediaObject（见 metaweblogBlogApiAdaptor），
    // 平台图床可用，新账号默认选「当前平台」；显式选择「不使用」不会被覆盖
    this.picbedService = PicbedServiceTypeEnum.Bundled
    // issue #1580：MetaWeblog 系平台支持把正文里的第三方外链图片转存到平台图床。
    // 上传后的图片位于站点域名下（如 /usr/uploads/、/wp-content/uploads/），由同站点判断跳过。
    this.remoteImageUploadSupported = true
    // 子类可按平台图床的固定域名补充正则；默认空数组由同站点判断覆盖。
    this.platformImageUrlPatterns = []
  }
}
