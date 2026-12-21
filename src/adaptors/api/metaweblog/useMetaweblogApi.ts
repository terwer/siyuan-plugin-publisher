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
import { MetaweblogBlogApiAdaptor } from "~/src/adaptors/api/base/metaweblog/metaweblogBlogApiAdaptor.ts"
import {
  applyMetaweblogCapabilities,
  MetaweblogConfig,
} from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import { getDynPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { SHARED_PROXY_MIDDLEWARE } from "~/src/utils/constants.ts"
import { Utils } from "~/src/utils/utils.ts"

/**
 * 使用Metaweblog API的自定义hook
 *
 * @param key 配置键值，可选参数
 * @param newCfg
 * @author terwer
 * @version 0.9.0
 * @since 0.9.0
 */
export const useMetaweblogApi = async (key?: string, newCfg?: MetaweblogConfig) => {
  // 创建应用日志记录器

  // 记录开始使用Metaweblog API

  // 创建应用实例
  const appInstance = new PublisherAppInstance()

  let cfg: MetaweblogConfig
  if (newCfg) {
    cfg = newCfg
  } else {
    // 从配置中获取数据
    const { getSetting } = usePublishSettingStore()
    const setting = await getSetting()
    cfg = safeMergeConfig<MetaweblogConfig>(setting[key], MetaweblogConfig, ["","","","",""])
    // 如果配置为空，则使用默认的环境变量值，并记录日志
    if (ObjectUtil.isEmptyObject(cfg)) {
      // 从环境变量获取Metaweblog API的URL、用户名、认证令牌和中间件URL
      const metaweblogApiUrl = ""
      const metaweblogUsername = ""
      const metaweblogAuthToken = ""
      const middlewareUrl = Utils.emptyOrDefault(process.env.VITE_MIDDLEWARE_URL, SHARED_PROXY_MIDDLEWARE)

      cfg = new MetaweblogConfig("", metaweblogApiUrl, metaweblogUsername, metaweblogAuthToken, middlewareUrl)
    } else {
    }
    // 初始化posidKey
    if (StrUtil.isEmptyString(cfg.posidKey)) {
      // 默认值
      cfg.posidKey = getDynPostidKey(key)
    }
  }

  cfg.tagEnabled = true
  // Metaweblog 默认支持多选分类
  cfg.cateEnabled = true
  cfg.categoryType = CategoryTypeEnum.CategoryType_Multi
  cfg.allowCateChange = true
  cfg.knowledgeSpaceEnabled = false
  // picbed service
  cfg.picgoPicbedSupported = true
  cfg.bundledPicbedSupported = true
  // MetaWeblog 族能力位兜底（发布状态开启、发布时间关闭、特色图片默认关闭）
  applyMetaweblogCapabilities(cfg)

  // 创建Metaweblog API适配器
  const blogApi = new MetaweblogBlogApiAdaptor(appInstance, cfg)

  // 记录Metaweblog API创建成功

  return {
    cfg,
    blogApi,
  }
}
