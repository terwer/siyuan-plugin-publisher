/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import type { PublishValidationResult } from "zhi-blog-api"
import { JsonUtil } from "zhi-common"
import Adaptors from "~/src/adaptors"
import { usePublishConfig } from "~/src/composables/usePublishConfig.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import { DynamicConfig, setDynamicJsonCfg } from "~/src/platforms/dynamicConfig.ts"
import { isShareOnlyPlatform } from "~/src/platforms/platformCapabilities.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { Utils } from "~/src/utils/utils.ts"

export interface PublishValidationGateResult extends PublishValidationResult {
  isAuth: boolean
  dynCfg?: DynamicConfig
}

export const usePublishValidation = () => {
  const { getPublishCfg } = usePublishConfig()
  const { updateSetting } = usePublishSettingStore()
  const { t } = useAppI18n()
  const appInstance = new PublisherAppInstance()

  const validatePlatformPublish = async (platformKey: string): Promise<PublishValidationGateResult> => {
    try {
      const publishCfg = await getPublishCfg(platformKey)
      const dynCfg = publishCfg.dynCfg

      // 分享专用平台（PrivateBin）不参与发布校验与发布链路；防误调用不落到 Adaptors.getAdaptor
      if (isShareOnlyPlatform(dynCfg?.subPlatformType)) {
        return {
          canPublish: false,
          isAuth: dynCfg?.isAuth === true,
          dynCfg,
          reason: t("publishValidation.shareOnly"),
        }
      }

      if (!publishCfg.cfg || !dynCfg?.platformKey) {
        return {
          canPublish: false,
          isAuth: false,
          dynCfg,
          reason: t("publishValidation.incomplete"),
        }
      }

      const apiAdaptor = await Adaptors.getAdaptor(platformKey, publishCfg.cfg)
      const api = Utils.blogApi(appInstance, apiAdaptor)
      const validation = await api.validatePublish()

      return {
        ...validation,
        isAuth: dynCfg.isAuth === true,
        dynCfg,
        canPublish: dynCfg.isAuth === true && validation.canPublish === true,
        reason:
          dynCfg.isAuth === true
            ? validation.reason
            : validation.reason || t("quickPublish.tooltip.unauthorized"),
      }
    } catch {
      // 单个平台配置损坏、平台 key 已不再受支持（如历史版本遗留配置）时，
      // 只把该平台标记为不可发布，不能让整份平台的发布初始化抛错失败。
      return {
        canPublish: false,
        isAuth: false,
        reason: t("publishValidation.incomplete"),
      }
    }
  }

  const enableAccountAfterPublishValidation = async (platformKey: string, dynCfg: DynamicConfig) => {
    const publishCfg = await getPublishCfg(platformKey)
    const setting = publishCfg.setting
    const dynamicConfigArray = publishCfg.dynamicConfigArray || []
    const nextDynamicConfigArray = dynamicConfigArray.map((item) => {
      if (item.platformKey !== platformKey) {
        return item
      }
      return {
        ...item,
        ...JsonUtil.safeParse<DynamicConfig>(JSON.stringify(dynCfg), dynCfg),
        isAuth: true,
        isEnabled: true,
      }
    })

    setting[DYNAMIC_CONFIG_KEY] = setDynamicJsonCfg(nextDynamicConfigArray)
    await updateSetting(setting)
  }

  return {
    validatePlatformPublish,
    enableAccountAfterPublishValidation,
  }
}
