/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { describe, expect, it } from "vitest"
import { PlatformType, SubPlatformType } from "./dynamicConfig.ts"
import { getNewPlatformKey, getSubPlatformTypeByKey, isShareOnlyPlatform, isShareOnlyPlatformKey } from "./dynamicConfig.ts"

describe("PrivateBin 分享专用平台模型", () => {
  it("将 common_Privatebin 识别为分享专用，其它平台不受影响", () => {
    expect(isShareOnlyPlatform(SubPlatformType.Common_PrivateBin)).toBe(true)
    expect(isShareOnlyPlatform(SubPlatformType.Common_Yuque)).toBe(false)
    expect(isShareOnlyPlatform(undefined)).toBe(false)
  })

  it("按平台 key 标准解析分享专用平台（含实例 id 后缀）", () => {
    expect(isShareOnlyPlatformKey("common_Privatebin")).toBe(true)
    expect(isShareOnlyPlatformKey("common_Privatebin-z1a2b3c")).toBe(true)
    expect(isShareOnlyPlatformKey("common_Yuque")).toBe(false)
    expect(isShareOnlyPlatformKey("invalid-key-without-type")).toBe(false)
    expect(getSubPlatformTypeByKey("common_Privatebin-z1a2b3c")).toBe(SubPlatformType.Common_PrivateBin)
  })

  it("使用 type_subtype[-id] 标准生成实例 key", () => {
    const key = getNewPlatformKey(PlatformType.Common, SubPlatformType.Common_PrivateBin)
    expect(key).toMatch(/^common_Privatebin-\w+$/)
    expect(getSubPlatformTypeByKey(key)).toBe(SubPlatformType.Common_PrivateBin)
  })
})
