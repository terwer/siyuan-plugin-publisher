/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { MetaweblogConfig } from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import { CategoryTypeEnum, PageTypeEnum } from "zhi-blog-api"
import WordpressUtils from "~/src/adaptors/api/wordpress/wordpressUtils.ts"

/**
 * WordPress.com 配置
 *
 * @author terwer
 * @since 1.20.0
 */
class WordpressdotcomConfig extends MetaweblogConfig {
  /**
   * WordPress.com 配置项
   *
   * @param homeAddr WordPress.com 主页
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

    // WordPress.com 的站点域按客户端特征拒绝 Node fetch（返回需脚本校验的中间页），
    // 而宿主自身的网络栈访问正常，故声明经宿主网络栈直连；宿主不具备该能力时自动回退，不硬失败。
    this.isHostSessionFetch = true

    // 另声明本平台 CORS 受限：用户在「跨域代理地址」填入自备的代理服务后，请求即改经它转发
    // （与 JSON / multipart 侧同义，见 resolveXmlrpcTransport）。**不内置共享代理地址**。
    // 该开关同时决定配置页是否渲染「跨域代理地址」输入框（见 CommonBlogSetting.vue）。
    this.isCorsProxy = true
    // issue #1580：WordPress.com 媒体库图片位于站点域名下（/wp-content/uploads/），由同站点判断跳过。
    this.remoteImageUploadSupported = true
    this.platformImageUrlPatterns = []
  }
}

export { WordpressdotcomConfig }
