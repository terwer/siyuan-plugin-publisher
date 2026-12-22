/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { beforeEach, describe, expect, it, vi } from "vitest"
import { AuthMode, PlatformType, setDynamicJsonCfg, SubPlatformType, type DynamicConfig } from "~/src/platforms/dynamicConfig.ts"
import { DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"

const mockGetSetting = vi.hoisted(() => vi.fn())

vi.mock("~/src/stores/usePublishSettingStore.ts", () => ({
  usePublishSettingStore: () => ({ getSetting: mockGetSetting, updateSetting: vi.fn() }),
}))

import { usePrivateBinAccounts } from "./usePrivateBinAccounts.ts"

const makeDynCfg = (overrides: Partial<DynamicConfig> & { platformKey: string }): DynamicConfig =>
  ({
    platformType: PlatformType.Common,
    subPlatformType: SubPlatformType.Common_PrivateBin,
    platformName: "PrivateBin",
    authMode: AuthMode.API,
    isEnabled: true,
    isAuth: false,
    isSys: false,
    ...overrides,
  }) as DynamicConfig

describe("usePrivateBinAccounts", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("只读取已启用且配置了实例地址的 PrivateBin 账号，并按账号顺序排序", async () => {
    const enabledVerified = makeDynCfg({
      platformKey: "common_Privatebin-1",
      platformName: "我的 PrivateBin",
      isAuth: true,
      displayOrder: 1,
    })
    const enabledUnverified = makeDynCfg({
      platformKey: "common_Privatebin-2",
      displayOrder: 0,
    })
    const disabled = makeDynCfg({ platformKey: "common_Privatebin-3", isEnabled: false })
    const missingEndpoint = makeDynCfg({ platformKey: "common_Privatebin-4" })
    const otherPlatform = makeDynCfg({
      platformKey: "common_Yuque",
      platformType: PlatformType.Common,
      subPlatformType: SubPlatformType.Common_Yuque,
      platformName: "语雀",
    })
    mockGetSetting.mockResolvedValue({
      [DYNAMIC_CONFIG_KEY]: setDynamicJsonCfg([enabledVerified, enabledUnverified, disabled, missingEndpoint, otherPlatform]),
      "common_Privatebin-1": { endpoint: "https://bin.example.com/", defaultFormat: "markdown", enabled: true },
      "common_Privatebin-2": { endpoint: "https://two.example.com/", enabled: true },
      "common_Privatebin-3": { endpoint: "https://off.example.com/", enabled: false },
      "common_Privatebin-4": { enabled: true },
      common_Yuque: {},
    })

    const accounts = usePrivateBinAccounts()
    await accounts.load()

    expect(accounts.state.error).toBe("")
    expect(accounts.state.items.map((item) => item.platformKey)).toEqual([
      "common_Privatebin-2",
      "common_Privatebin-1",
    ])
    expect(accounts.state.items[0]).toMatchObject({
      endpoint: "https://two.example.com/",
      defaultFormat: "",
      isAuth: false,
      platformName: "PrivateBin",
      isEnabled: true,
    })
    expect(accounts.state.items[1]).toMatchObject({
      endpoint: "https://bin.example.com/",
      defaultFormat: "markdown",
      isAuth: true,
      platformName: "我的 PrivateBin",
    })
  })

  it("读取失败时返回空列表并记录错误", async () => {
    mockGetSetting.mockRejectedValueOnce(new Error("storage failed"))
    const accounts = usePrivateBinAccounts()
    await accounts.load()
    expect(accounts.state.items).toEqual([])
    expect(accounts.state.error).toBe("storage failed")
    expect(accounts.state.isLoading).toBe(false)
  })
})
