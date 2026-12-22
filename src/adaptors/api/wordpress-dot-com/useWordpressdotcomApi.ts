/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { CategoryTypeEnum } from "zhi-blog-api"
import { ObjectUtil, StrUtil } from "zhi-common"
import { safeMergeConfig } from "~/src/adaptors/api/base/configMergeUtil.ts"
import { WordpressdotcomApiAdaptor } from "~/src/adaptors/api/wordpress-dot-com/wordpressdotcomApiAdaptor.ts"
import { WordpressdotcomConfig } from "~/src/adaptors/api/wordpress-dot-com/wordpressdotcomConfig.ts"
import { applyMetaweblogCapabilities } from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import { getDynPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { SHARED_PROXY_MIDDLEWARE } from "~/src/utils/constants.ts"
import { Utils } from "~/src/utils/utils.ts"

/**
 * 使用 Wordpress.com API的自定义hook
 *
 * @param key 配置键值，可选参数
 * @param newCfg
 * @author terwer
 * @version 1.20.0
 * @since 1.20.0
 */
export const useWordpressdotcomApi = async (key?: string, newCfg?: WordpressdotcomConfig) => {
  // 创建应用日志记录器

  // 记录开始使用Wordpress.com API

  // 创建应用实例
  const appInstance = new PublisherAppInstance()

  let cfg: WordpressdotcomConfig
  if (newCfg) {
    cfg = newCfg
  } else {
    // 从配置中获取数据
    const { getSetting } = usePublishSettingStore()
    const setting = await getSetting()
    cfg = safeMergeConfig<WordpressdotcomConfig>(setting[key], WordpressdotcomConfig, ["", "", "", ""])
    // 如果配置为空，则使用默认的环境变量值，并记录日志
    if (ObjectUtil.isEmptyObject(cfg)) {
      // 从环境变量获取Wordpress API的URL、用户名、认证令牌和中间件URL
      const wordpressApiUrl = Utils.emptyOrDefault(
        process.env.VITE_WORDPRESS_API_URL,
        "https://[username].wordpress.com"
      )
      const wordpressUsername = Utils.emptyOrDefault(process.env.VITE_WORDPRESS_USERNAME, "")
      const wordpressAuthToken = Utils.emptyOrDefault(process.env.VITE_WORDPRESS_AUTH_TOKEN, "")
      const middlewareUrl = Utils.emptyOrDefault(process.env.VITE_MIDDLEWARE_URL, SHARED_PROXY_MIDDLEWARE)
      cfg = new WordpressdotcomConfig(wordpressApiUrl, wordpressUsername, wordpressAuthToken, middlewareUrl)
    } else {
    }
    // 初始化posidKey
    if (StrUtil.isEmptyString(cfg.posidKey)) {
      // 默认值
      cfg.posidKey = getDynPostidKey(key)
    }
  }

  // 标签
  cfg.tagEnabled = true
  // WordPress使用多选分类
  cfg.cateEnabled = true
  cfg.categoryType = CategoryTypeEnum.CategoryType_Multi
  cfg.allowCateChange = true
  cfg.knowledgeSpaceEnabled = false
  // picbed service
  cfg.picgoPicbedSupported = true
  cfg.bundledPicbedSupported = true
  // MetaWeblog 族能力位兜底（发布状态开启、发布时间关闭、特色图片默认关闭）
  applyMetaweblogCapabilities(cfg)

  // 创建 Wordpress.com API 适配器
  const blogApi = new WordpressdotcomApiAdaptor(appInstance, cfg)

  return {
    cfg,
    blogApi,
  }
}
