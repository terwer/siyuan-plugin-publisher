/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { JsonUtil } from "zhi-common"

/**
 * 平台只读能力字段。
 *
 * 这些字段由当前平台的配置类/适配器声明，代表平台本身具备的能力，不是用户偏好；
 * 历史账号保存的 JSON 里如果带着旧值（如 `remoteImageUploadSupported: false`、
 * `platformImageUrlPatterns: []`），不得覆盖当前代码中的能力声明。
 *
 * 注意：`picbedService`、`forceUploadRemoteImages` 等属于用户可配置项，不在此列。
 */
export const PLATFORM_CAPABILITY_FIELDS = [
  "remoteImageUploadSupported",
  "platformImageUrlPatterns",
  "picgoPicbedSupported",
  "bundledPicbedSupported",
] as const

/**
 * 安全反序列化配置并合并构造函数默认值
 *
 * 解决 JsonUtil.safeParse 跳过构造函数导致平台特定配置丢失的问题。
 * 先通过构造函数创建带默认值的实例，再用存储的 JSON 覆盖，
 * 确保构造函数初始化的平台特定配置（如 knowledgeSpaceTitle、placeholder 等）
 * 在存储数据中缺失时仍能作为 fallback 存在。
 *
 * 平台只读能力字段（{@link PLATFORM_CAPABILITY_FIELDS}）始终以当前配置类的
 * 声明为准：即使存量 JSON 里残留旧值，也不能关闭当前平台已开启的能力。
 *
 * @param storedJson 存储的 JSON 字符串
 * @param ConfigClass 配置类构造函数
 * @param defaultArgs 传给构造函数的默认参数（通常传空字符串）
 * @returns 合并后的配置实例
 */
export function safeMergeConfig<T extends object>(
  storedJson: string,
  ConfigClass: new (...args: any[]) => T,
  defaultArgs: any[]
): T {
  const stored = JsonUtil.safeParse<Partial<T>>(storedJson, {} as Partial<T>)
  const defaults = new ConfigClass(...defaultArgs)
  const capabilities = PLATFORM_CAPABILITY_FIELDS.map((key) => ({
    key,
    declared: Object.prototype.hasOwnProperty.call(defaults, key),
    value: (defaults as any)[key],
  }))

  const merged = Object.assign(defaults, stored) as T
  for (const { key, declared, value } of capabilities) {
    if (declared) {
      // 恢复配置类声明值（含数组等引用），不让存量 JSON 覆盖
      ;(merged as any)[key] = value
    } else {
      // 配置类未声明该能力时不保留存量中的旧值，避免能力被意外开启或关闭
      delete (merged as any)[key]
    }
  }
  return merged
}
