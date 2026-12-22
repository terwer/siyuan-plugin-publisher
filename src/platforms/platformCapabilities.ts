/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { getSubPlatformTypeByKey, type DynamicConfig, type SubPlatformType } from "~/src/platforms/dynamicConfig.ts"
import { pre } from "~/src/platforms/pre.ts"

/**
 * 平台能力（声明式）解析。
 *
 * 仅分享平台（不进入发布链路）由平台预置定义上的 `shareOnly: true` 声明，
 * 这里按声明汇总，不对具体平台枚举做硬编码比较；后续新增仅分享平台只需在其
 * 平台定义上声明能力，无需修改本文件与各调用点。
 */
const SHARE_ONLY_SUBTYPES: ReadonlySet<string> = new Set(
  Object.values(pre)
    .flat()
    .filter((definition: DynamicConfig) => definition.shareOnly === true && definition.subPlatformType)
    .map((definition: DynamicConfig) => String(definition.subPlatformType))
)

/**
 * 判断子平台（或平台 key / 大小写变体）是否声明为仅分享平台。
 */
export function isShareOnlyPlatform(subType?: SubPlatformType | string): boolean {
  if (!subType) {
    return false
  }
  const value = String(subType)
  if (SHARE_ONLY_SUBTYPES.has(value)) {
    return true
  }
  try {
    return SHARE_ONLY_SUBTYPES.has(String(getSubPlatformTypeByKey(value)))
  } catch {
    return false
  }
}

/** 按平台 key 判断是否仅分享平台（兼容 type_subtype[-id] 标准与大小写规则） */
export function isShareOnlyPlatformKey(key: string): boolean {
  if (!key) {
    return false
  }
  try {
    return isShareOnlyPlatform(getSubPlatformTypeByKey(key))
  } catch {
    return false
  }
}
