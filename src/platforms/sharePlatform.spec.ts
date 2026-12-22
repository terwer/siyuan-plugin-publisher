/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { describe, expect, it } from "vitest"
import type { DynamicConfig } from "./dynamicConfig.ts"
import { getNewPlatformKey, getSubPlatformTypeByKey, PlatformType, SubPlatformType } from "./dynamicConfig.ts"
import { isShareOnlyPlatform, isShareOnlyPlatformKey } from "./platformCapabilities.ts"
import { pre } from "./pre.ts"

const preDefinitions: DynamicConfig[] = Object.values(pre).flat()

describe("声明式平台能力：仅分享（shareOnly）", () => {
  it("从平台定义上的 shareOnly 声明解析，不硬编码平台枚举", () => {
    const privateBin = pre.commonCfg.find((item) => item.platformKey === "common_Privatebin")
    expect(privateBin?.subPlatformType).toBe(SubPlatformType.Common_PrivateBin)
    expect(privateBin?.shareOnly).toBe(true)

    const declaredShareOnly = preDefinitions
      .filter((item) => item.shareOnly === true)
      .map((item) => String(item.subPlatformType))
    expect(declaredShareOnly).toContain(SubPlatformType.Common_PrivateBin)
    for (const subtype of declaredShareOnly) {
      expect(isShareOnlyPlatform(subtype)).toBe(true)
    }
    // 未声明能力的预置平台（无论是否属于 Common）均不受影响
    const undeclared = preDefinitions.find((item) => item.shareOnly !== true && item.subPlatformType)
    expect(undeclared).toBeTruthy()
    expect(isShareOnlyPlatform(undeclared?.subPlatformType)).toBe(false)
  })

  it("已声明能力返回 true；未声明/未知 subtype 返回 false", () => {
    expect(isShareOnlyPlatform(SubPlatformType.Common_PrivateBin)).toBe(true)
    expect(isShareOnlyPlatform("Privatebin")).toBe(true)
    expect(isShareOnlyPlatform("privatebin")).toBe(true)
    expect(isShareOnlyPlatform(SubPlatformType.Common_Yuque)).toBe(false)
    expect(isShareOnlyPlatform(SubPlatformType.Common_Notion)).toBe(false)
    expect(isShareOnlyPlatform("unknown-subtype")).toBe(false)
    expect(isShareOnlyPlatform("")).toBe(false)
    expect(isShareOnlyPlatform(undefined)).toBe(false)
  })

  it("按平台 key 标准解析仅分享平台（含实例 id 后缀与大小写兼容）", () => {
    expect(isShareOnlyPlatformKey("common_Privatebin")).toBe(true)
    expect(isShareOnlyPlatformKey("common_privatebin")).toBe(true)
    expect(isShareOnlyPlatformKey("common_Privatebin-z1a2b3c")).toBe(true)
    expect(isShareOnlyPlatformKey("common_privatebin-z1a2b3c")).toBe(true)
    expect(isShareOnlyPlatformKey("common_Yuque")).toBe(false)
    expect(isShareOnlyPlatformKey("common_Yuque-z1a2b3c")).toBe(false)
    expect(isShareOnlyPlatformKey("invalid-key-without-type")).toBe(false)
    expect(isShareOnlyPlatformKey("")).toBe(false)
    expect(getSubPlatformTypeByKey("common_Privatebin-z1a2b3c")).toBe(SubPlatformType.Common_PrivateBin)
  })

  it("使用 type_subtype[-id] 标准生成实例 key", () => {
    const key = getNewPlatformKey(PlatformType.Common, SubPlatformType.Common_PrivateBin)
    expect(key).toMatch(/^common_Privatebin-\w+$/)
    expect(getSubPlatformTypeByKey(key)).toBe(SubPlatformType.Common_PrivateBin)
    expect(isShareOnlyPlatformKey(key)).toBe(true)
  })
})
