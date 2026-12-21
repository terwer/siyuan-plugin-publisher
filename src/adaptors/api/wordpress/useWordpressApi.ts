/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { Utils } from "~/src/utils/utils.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { JsonUtil, ObjectUtil, StrUtil } from "zhi-common"
import { CategoryTypeEnum, CoverMode } from "zhi-blog-api"
import { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import { safeMergeConfig } from "~/src/adaptors/api/base/configMergeUtil.ts"
import { WordpressRestApiAdaptor } from "~/src/adaptors/api/wordpress/wordpressRestApiAdaptor.ts"
import { WordpressXmlrpcAdaptor } from "~/src/adaptors/api/wordpress/wordpressXmlrpcAdaptor.ts"
import { getDynPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { SHARED_PROXY_MIDDLEWARE } from "~/src/utils/constants.ts"
import WordpressUtils, { isWordpressApiMode } from "~/src/adaptors/api/wordpress/wordpressUtils.ts"

interface StoredWordpressSettingInfo {
  hasFields: boolean
  hasValidApiMode: boolean
}

/**
 * 读取原始存储 JSON 中是否存在字段与合法 `apiMode`。
 *
 * `safeMergeConfig` 会先用 `new WordpressConfig("","","","")` 产生默认 `apiMode = "rest"`，
 * 合并后再看 `cfg.apiMode` 无法判断历史存储是否真的保存过该字段，因此需要在合并前检查原始值。
 *
 * @param rawSetting - 设置中保存的原始配置（通常是 JSON 字符串）
 */
const inspectStoredSetting = (rawSetting: unknown): StoredWordpressSettingInfo => {
  let parsed: unknown = rawSetting
  if (typeof rawSetting === "string") {
    parsed = JsonUtil.safeParse<unknown>(rawSetting, {})
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { hasFields: false, hasValidApiMode: false }
  }
  const record = parsed as Record<string, unknown>
  return {
    hasFields: Object.keys(record).length > 0,
    hasValidApiMode:
      Object.prototype.hasOwnProperty.call(record, "apiMode") && isWordpressApiMode(record.apiMode),
  }
}

/**
 * 使用Wordpress API的自定义hook
 *
 * @param key 配置键值，可选参数
 * @param newCfg
 * @author terwer
 * @version 0.9.0
 * @since 0.9.0
 */
export const useWordpressApi = async (key?: string, newCfg?: WordpressConfig) => {
  // 创建应用实例
  const appInstance = new PublisherAppInstance()

  let cfg: WordpressConfig
  let legacyMissingApiMode = false

  if (newCfg) {
    cfg = newCfg
    const hasOwnApiMode = Object.prototype.hasOwnProperty.call(newCfg as object, "apiMode")
    const hasAnyFields = Object.keys(newCfg as object).length > 0
    // 普通对象可能来自旧存储或尚未写入 apiMode；实例构造器已显式给出 apiMode
    legacyMissingApiMode = !hasOwnApiMode && hasAnyFields
  } else {
    // 从配置中获取数据
    const { getSetting } = usePublishSettingStore()
    const setting = await getSetting()
    const rawSetting = setting?.[key]
    const storedInfo = inspectStoredSetting(rawSetting)
    legacyMissingApiMode = storedInfo.hasFields && !storedInfo.hasValidApiMode

    cfg = safeMergeConfig<WordpressConfig>(setting[key], WordpressConfig, ["", "", "", ""])
    // 如果配置为空，则使用默认的环境变量值，并记录日志
    if (ObjectUtil.isEmptyObject(cfg)) {
      // 从环境变量获取Wordpress API的URL、用户名、认证令牌和中间件URL
      const wordpressApiUrl = Utils.emptyOrDefault(process.env.VITE_WORDPRESS_API_URL, "http://your-wordpress-home.com")
      const wordpressUsername = Utils.emptyOrDefault(process.env.VITE_WORDPRESS_USERNAME, "")
      const wordpressAuthToken = Utils.emptyOrDefault(process.env.VITE_WORDPRESS_AUTH_TOKEN, "")
      const middlewareUrl = Utils.emptyOrDefault(process.env.VITE_MIDDLEWARE_URL, SHARED_PROXY_MIDDLEWARE)
      cfg = new WordpressConfig(wordpressApiUrl, wordpressUsername, wordpressAuthToken, middlewareUrl)
      legacyMissingApiMode = false
    } else {
    }
    // 初始化posidKey
    if (StrUtil.isEmptyString(cfg.posidKey)) {
      // 默认值
      cfg.posidKey = getDynPostidKey(key)
    }
  }

  // 确定 API 模式并规范化端点（历史无 apiMode 配置按端点推断，旧 XML-RPC 配置保持原行为）
  const apiMode = WordpressUtils.resolveApiMode(cfg, { legacyMissingApiMode })
  const ensured = WordpressUtils.ensureEndpointForMode(
    { home: cfg.home, apiUrl: cfg.apiUrl, apiMode },
    apiMode
  )
  cfg.home = ensured.home
  cfg.apiUrl = ensured.apiUrl
  cfg.apiMode = ensured.apiMode

  // 标签
  cfg.tagEnabled = true
  // WordPress使用多选分类
  cfg.cateEnabled = true
  cfg.categoryType = CategoryTypeEnum.CategoryType_Multi
  cfg.allowCateChange = true
  cfg.knowledgeSpaceEnabled = false
  // 能力位：发布状态始终支持；REST 支持自定义发布时间，XML-RPC 不支持
  cfg.postStatusEnabled = true
  cfg.publishTimeEnabled = cfg.apiMode === "rest"
  cfg.featuredImageEnabled = true
  cfg.coverEnabled = true
  cfg.coverMode = CoverMode.Upload
  // issue #1580：WordPress 媒体库图片位于站点域名下（/wp-content/uploads/），由同站点判断跳过。
  // 运行时统一声明平台只读能力位，覆盖历史存储或普通对象中的缺失/旧值；用户开关保持原值。
  cfg.remoteImageUploadSupported = true
  cfg.platformImageUrlPatterns = []
  // picbed service
  cfg.picgoPicbedSupported = true
  cfg.bundledPicbedSupported = true

  // 创建 WordPress API 适配器：REST 与 XML-RPC 按模式分派
  const blogApi =
    cfg.apiMode === "xmlrpc"
      ? new WordpressXmlrpcAdaptor(appInstance, cfg)
      : new WordpressRestApiAdaptor(appInstance, cfg)

  return {
    cfg,
    blogApi,
  }
}
