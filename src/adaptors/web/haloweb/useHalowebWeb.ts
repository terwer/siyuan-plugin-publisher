/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { HalowebConfig } from "./HalowebConfig"
import { HalowebWebAdaptor } from "~/src/adaptors/web/haloweb/HalowebWebAdaptor.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore"
import { JsonUtil, ObjectUtil, StrUtil } from "zhi-common"
import { safeMergeConfig } from "~/src/adaptors/api/base/configMergeUtil.ts"
import { Utils } from "~/src/utils/utils.ts"
import { DYNAMIC_CONFIG_KEY, SHARED_PROXY_MIDDLEWARE } from "~/src/utils/constants.ts"
import { DynamicJsonCfg, getDynCfgByKey, getDynPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { PRE_CONSTANTS } from "~/src/platforms/PreConstants.ts"
import { ISypConfig } from "~/syp.config"
import { CategoryTypeEnum, CoverMode, PicbedServiceTypeEnum } from "zhi-blog-api"
import { resolveWebCookieAuthOrigin, resolveWebCookieUrl } from "~/src/composables/webCookieAuthUrl.ts"

const getHaloDynCfg = (setting: ISypConfig) => {
  const dynJsonCfg = JsonUtil.safeParse<DynamicJsonCfg>(setting[DYNAMIC_CONFIG_KEY], {} as DynamicJsonCfg)
  const dynamicConfigArray = dynJsonCfg?.totalCfg || []
  return getDynCfgByKey(dynamicConfigArray, PRE_CONSTANTS.PRE_CUSTOM_HALOWEB)
}

/**
 * 用于获取Halo 网页版API的自定义Hook
 */
const useHalowebWeb = async (key?: string, newCfg?: HalowebConfig) => {
  // 创建应用日志记录器

  // 记录开始使用Csdn WebAuth

  // 创建应用实例
  const appInstance = new PublisherAppInstance()
  let cfg: HalowebConfig
  if (newCfg) {
    cfg = newCfg
  } else {
    // 从配置中获取数据
    const { getSetting } = usePublishSettingStore()
    const setting = await getSetting()
    const dynCfg = getHaloDynCfg(setting)
    cfg = safeMergeConfig<HalowebConfig>(setting[key], HalowebConfig, ["", ""])
    const authOrigin = resolveWebCookieAuthOrigin(dynCfg?.authUrl, cfg.home, cfg.apiUrl)
    const storedCfg = setting[key]
    const isStoredCfgEmpty = ObjectUtil.isEmptyObject(storedCfg) || String(storedCfg ?? "").trim() === "{}"
    // 如果配置为空，则使用默认的环境变量值，并记录日志
    if (isStoredCfgEmpty) {
      // 从环境变量获取Csdn的cookie
      const middlewareUrl = Utils.emptyOrDefault(process.env.VITE_MIDDLEWARE_URL, SHARED_PROXY_MIDDLEWARE)
      cfg = new HalowebConfig(authOrigin, middlewareUrl)
      cfg.picbedService = PicbedServiceTypeEnum.Bundled
    } else {
      if (!StrUtil.isEmptyString(authOrigin) && (authOrigin !== cfg.home || authOrigin !== cfg.apiUrl)) {
        // 说明已经改变了
        cfg.home = authOrigin
        cfg.apiUrl = authOrigin
      }
    }
    // 下面是强制设置的配置
    const middlewareUrl = Utils.emptyOrDefault(process.env.VITE_MIDDLEWARE_URL, SHARED_PROXY_MIDDLEWARE)
    if (StrUtil.isEmptyString(cfg.middlewareUrl)) {
      cfg.middlewareUrl = middlewareUrl
    }
    // 初始化posidKey
    if (StrUtil.isEmptyString(cfg.posidKey)) {
      // 默认值
      cfg.posidKey = getDynPostidKey(key)
    }
  }

  // 标签
  cfg.tagEnabled = true
  // Halo 使用多选分类
  cfg.cateEnabled = true
  cfg.categoryType = CategoryTypeEnum.CategoryType_Multi
  cfg.allowCateChange = true
  cfg.knowledgeSpaceEnabled = false
  // picbed service
  cfg.picgoPicbedSupported = true
  cfg.bundledPicbedSupported = true
  cfg.logoutUrl = resolveWebCookieUrl("/logout", cfg.home, cfg.apiUrl)
  // 封面能力位：Halo 原生支持题头图与自定义封面；旧存储里可能残留 false，运行时强制纠正
  cfg.featuredImageEnabled = true
  cfg.coverEnabled = true
  cfg.coverMode = CoverMode.Url
  const webApi = new HalowebWebAdaptor(appInstance, cfg)

  return {
    cfg,
    webApi,
  }
}

export { useHalowebWeb }
