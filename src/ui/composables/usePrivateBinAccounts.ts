/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { reactive } from "vue"
import { JsonUtil } from "zhi-common"
import { normalizePrivateBinConfig } from "~/src/adaptors/privatebin/privateBinConfig.ts"
import type { PasteFormat } from "~/src/adaptors/privatebin/privateBinCrypto.ts"
import { DynamicJsonCfg } from "~/src/platforms/dynamicConfig.ts"
import { isShareOnlyPlatform } from "~/src/platforms/platformCapabilities.ts"
import { sortQuickPublish } from "~/src/ui/composables/platformOrdering.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"

/**
 * 快速发布页「加密分享」分组使用的启用实例视图。
 * 只含非敏感配置（实例地址、默认格式、验证/启用状态）。
 */
export interface PrivateBinAccountView {
  platformKey: string
  platformName: string
  platformIcon?: string
  endpoint: string
  defaultFormat: PasteFormat | ""
  isAuth: boolean
  isEnabled: boolean
  displayOrder?: number
}

export const usePrivateBinAccounts = () => {
  const { getSetting } = usePublishSettingStore()
  const state = reactive({
    isLoading: true,
    items: [] as PrivateBinAccountView[],
    error: "",
  })

  /**
   * 从账号配置（DYNAMIC_CONFIG_KEY + setting[platformKey]）读取已启用的 PrivateBin 实例。
   * 停用实例不进入快速发布分组；缺少 endpoint 的草稿实例也不显示。
   */
  const load = async () => {
    state.isLoading = true
    state.error = ""
    try {
      const setting = await getSetting()
      const dynJsonCfg = JsonUtil.safeParse<DynamicJsonCfg>(setting?.[DYNAMIC_CONFIG_KEY], {} as DynamicJsonCfg)
      const dynamicConfigArray = dynJsonCfg?.totalCfg || []
      const items: PrivateBinAccountView[] = dynamicConfigArray
        .filter((item) => isShareOnlyPlatform(item.subPlatformType) && item.isEnabled === true)
        .map((item) => {
          const cfg = normalizePrivateBinConfig(setting?.[item.platformKey])
          return {
            platformKey: item.platformKey,
            platformName: item.platformName || "PrivateBin",
            platformIcon: item.platformIcon,
            endpoint: cfg.endpoint,
            defaultFormat: cfg.defaultFormat,
            isAuth: item.isAuth === true,
            isEnabled: item.isEnabled === true,
            displayOrder: item.displayOrder,
          }
        })
        .filter((item) => Boolean(item.endpoint))
      state.items = sortQuickPublish(items)
    } catch (error) {
      state.items = []
      state.error = error instanceof Error ? error.message : String(error ?? "")
    } finally {
      state.isLoading = false
    }
  }

  return { state, load }
}
