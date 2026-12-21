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
import { CnblogsApiAdaptor } from "~/src/adaptors/api/cnblogs/cnblogsApiAdaptor.ts"
import { CnblogsConfig } from "~/src/adaptors/api/cnblogs/cnblogsConfig.ts"
import { applyMetaweblogCapabilities } from "~/src/adaptors/api/base/metaweblog/metaweblogConfig.ts"
import { getDynPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { SHARED_PROXY_MIDDLEWARE } from "~/src/utils/constants.ts"
import { Utils } from "~/src/utils/utils.ts"

/**
 * 使用Cnblogs API的自定义hook
 *
 * @param key 配置键值，可选参数
 * @param newCfg
 * @author terwer
 * @version 0.9.0
 * @since 0.9.0
 */
export const useCnblogsApi = async (key?: string, newCfg?: CnblogsConfig) => {
  // 创建应用日志记录器

  // 记录开始使用Cnblogs API

  // 创建应用实例
  const appInstance = new PublisherAppInstance()

  let cfg: CnblogsConfig
  if (newCfg) {
    cfg = newCfg
  } else {
    // 从配置中获取数据
    const { getSetting } = usePublishSettingStore()
    const setting = await getSetting()
    cfg = safeMergeConfig<CnblogsConfig>(setting[key], CnblogsConfig, ["", "", "", ""])
    // 如果配置为空，则使用默认的环境变量值，并记录日志
    if (ObjectUtil.isEmptyObject(cfg)) {
      // 从环境变量获取Cnblogs API的URL、用户名、认证令牌和中间件URL
      const cnblogsApiUrl = Utils.emptyOrDefault(
        process.env.VITE_CNBLOGS_API_URL,
        "https://rpc.cnblogs.com/metaweblog/[your-blog-name]"
      )
      const cnblogsUsername = Utils.emptyOrDefault(process.env.VITE_CNBLOGS_USERNAME, "")
      const cnblogsAuthToken = Utils.emptyOrDefault(process.env.VITE_CNBLOGS_AUTH_TOKEN, "")
      const middlewareUrl = Utils.emptyOrDefault(process.env.VITE_MIDDLEWARE_URL, SHARED_PROXY_MIDDLEWARE)

      cfg = new CnblogsConfig(cnblogsApiUrl, cnblogsUsername, cnblogsAuthToken, middlewareUrl)
    } else {
    }
    // 初始化posidKey
    if (StrUtil.isEmptyString(cfg.posidKey)) {
      // 默认值
      cfg.posidKey = getDynPostidKey(key)
    }
  }

  // 博客园使用多选分类
  cfg.tagEnabled = true
  cfg.cateEnabled = true
  cfg.categoryType = CategoryTypeEnum.CategoryType_Multi
  cfg.allowCateChange = true
  cfg.knowledgeSpaceEnabled = false
  // MetaWeblog 族能力位兜底（发布状态开启、发布时间关闭、特色图片默认关闭）
  applyMetaweblogCapabilities(cfg)

  // 创建Cnblogs API适配器
  const blogApi = new CnblogsApiAdaptor(appInstance, cfg)

  // 记录Cnblogs API创建成功

  return {
    cfg,
    blogApi,
  }
}
