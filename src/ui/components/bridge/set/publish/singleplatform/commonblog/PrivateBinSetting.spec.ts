/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import zhCN from "~/siyuan/i18n/zh_CN.json"
import { createI18n } from "vue-i18n"
import { AuthMode, PlatformType, setDynamicJsonCfg, SubPlatformType, type DynamicConfig, type DynamicJsonCfg } from "~/src/platforms/dynamicConfig.ts"
import { DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"
import { PLATFORM_CONFIG_ACTION_BRIDGE_KEY } from "~/src/ui/components/settings/bridge/platformConfigActionBridge.ts"

const api = vi.hoisted(() => ({
  capabilities: vi.fn(),
  create: vi.fn(),
  revoke: vi.fn(),
  readMarkdown: vi.fn(),
}))
const mockGetSetting = vi.hoisted(() => vi.fn())
const mockUpdateSetting = vi.hoisted(() => vi.fn())
const messageSuccess = vi.hoisted(() => vi.fn())
const messageError = vi.hoisted(() => vi.fn())

vi.mock("~/src/composables/usePrivateBin.ts", () => ({ usePrivateBin: () => api }))
vi.mock("~/src/stores/usePublishSettingStore.ts", () => ({
  usePublishSettingStore: () => ({ getSetting: mockGetSetting, updateSetting: mockUpdateSetting }),
}))
vi.mock("~/src/ui/composables/floatingUi.ts", () => ({
  MessageSuccess: messageSuccess,
  MessageError: messageError,
  MessageWarning: vi.fn(),
  MessageInfo: vi.fn(),
}))

import PrivateBinSetting from "./PrivateBinSetting.vue"
import { PrivateBinError } from "~/src/adaptors/privatebin/privateBinClient.ts"

const PLATFORM_KEY = "common_Privatebin-abc123"

const elStubs = {
  "el-form": {
    props: ["labelWidth"],
    template: '<form :data-label-width="labelWidth"><slot /></form>',
  },
  "el-form-item": {
    props: ["label", "required"],
    template: '<div class="form-item" :data-label="label"><slot /></div>',
  },
  "el-input": {
    props: ["modelValue", "type", "placeholder", "readonly", "disabled"],
    emits: ["update:modelValue"],
    template: `
      <textarea v-if="type === 'textarea'" :value="modelValue" :placeholder="placeholder" :disabled="disabled" @input="$emit('update:modelValue', $event.target.value)" />
      <input v-else :value="modelValue" :placeholder="placeholder" :readonly="readonly" :disabled="disabled" @input="$emit('update:modelValue', $event.target.value)" />
    `,
  },
  "el-select": {
    props: ["modelValue", "placeholder"],
    emits: ["update:modelValue"],
    template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><slot /></select>',
  },
  "el-option": {
    props: ["label", "value"],
    template: '<option :value="value">{{ label }}</option>',
  },
  "el-switch": {
    props: ["modelValue"],
    emits: ["update:modelValue"],
    template: '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  "el-button": {
    props: ["loading", "disabled", "type", "size", "plain"],
    emits: ["click"],
    template: '<button type="button" :disabled="disabled || loading" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  "el-alert": {
    props: ["title", "type", "closable", "description"],
    template:
      '<div class="el-alert" :data-type="type">{{ title }}<span v-if="description" class="el-alert__description">{{ description }}</span><slot /></div>',
  },
  FieldGuide: { template: '<span class="field-guide-stub"><slot /></span>' },
  PrivateBinRevokeSaved: { template: '<div data-testid="revoke-stub" />' },
}

const makeDynCfg = (overrides: Partial<DynamicConfig> = {}) =>
  ({
    platformType: PlatformType.Common,
    subPlatformType: SubPlatformType.Common_PrivateBin,
    platformKey: PLATFORM_KEY,
    platformName: "PrivateBin",
    authMode: AuthMode.API,
    isEnabled: false,
    isAuth: false,
    isSys: false,
    ...overrides,
  }) as DynamicConfig

const createSetting = (stored: any = {}, dynOverrides: Partial<DynamicConfig> = {}) =>
  ({
    [DYNAMIC_CONFIG_KEY]: setDynamicJsonCfg([makeDynCfg(dynOverrides)]),
    [PLATFORM_KEY]: stored,
  }) as Record<string, any>

describe("PrivateBinSetting", () => {
  let setting: Record<string, any>
  let bridge: { onValidated: ReturnType<typeof vi.fn>; onSaved: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    vi.clearAllMocks()
    bridge = { onValidated: vi.fn(), onSaved: vi.fn() }
    api.capabilities.mockResolvedValue({
      formats: ["markdown", "plaintext"],
      expiries: ["5min", "1day"],
      burn: true,
    })
  })

  const mountSetting = async (initialSetting: Record<string, any>) => {
    setting = initialSetting
    mockGetSetting.mockImplementation(async () => setting)
    mockUpdateSetting.mockImplementation(async (next: Record<string, any>) => {
      Object.assign(setting, next)
    })
    const wrapper = mount(PrivateBinSetting, {
      props: { apiType: PLATFORM_KEY },
      global: {
        plugins: [
          createI18n({
            legacy: false,
            locale: "zh_CN",
            messages: { zh_CN: zhCN },
          }),
        ],
        provide: { [PLATFORM_CONFIG_ACTION_BRIDGE_KEY as any]: bridge } as any,
        stubs: elStubs as any,
      },
    })
    await flushPromises()
    return wrapper
  }

  const currentDynCfg = () => (setting[DYNAMIC_CONFIG_KEY] as DynamicJsonCfg).totalCfg[0]

  it("新建草稿默认启用、未验证，页面底部提供撤销旧分享入口，不渲染自造状态徽标", async () => {
    const wrapper = await mountSetting(createSetting({}))
    expect(wrapper.find('[data-testid="privatebin-config-status"]').exists()).toBe(false)
    expect(wrapper.find(".syp-pb-badge").exists()).toBe(false)
    const unverified = wrapper.get('[data-testid="privatebin-config-unverified"]')
    expect(unverified.text()).toContain("尚未验证")
    expect(unverified.attributes("data-type")).toBe("warning")
    expect(wrapper.find('[data-testid="privatebin-config-verified"]').exists()).toBe(false)
    expect((wrapper.get('[data-testid="privatebin-config-enabled"]').element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.find('[data-testid="revoke-stub"]').exists()).toBe(true)
    // 字段标签不含「（可选）」避免窄标签折行，且表单标签宽度允许中英文单行显示
    const labels = wrapper.findAll(".form-item").map((item) => item.attributes("data-label"))
    expect(labels).toContain("默认格式")
    expect(labels.some((label) => label?.includes("（可选）"))).toBe(false)
    expect(wrapper.get('[data-testid="privatebin-config-form"]').attributes("data-label-width")).toBe("110px")
  })

  it("验证成功：读取 capabilities，写回 isAuth/isEnabled 与非敏感配置，并上报 ok", async () => {
    const wrapper = await mountSetting(createSetting({}))
    await wrapper.get('[data-testid="privatebin-config-endpoint"]').setValue("https://bin.example.com")
    await wrapper.get('[data-testid="privatebin-config-validate"]').trigger("click")
    await flushPromises()

    expect(api.capabilities).toHaveBeenCalledWith("https://bin.example.com/")
    expect(bridge.onValidated).toHaveBeenCalledWith({ ok: true, apiStatus: true })
    expect(currentDynCfg().isAuth).toBe(true)
    expect(currentDynCfg().isEnabled).toBe(true)
    expect(setting[PLATFORM_KEY]).toEqual({
      endpoint: "https://bin.example.com/",
      defaultFormat: "",
      enabled: true,
    })
    // 只保存非敏感配置
    expect(Object.keys(setting[PLATFORM_KEY]).sort()).toEqual(["defaultFormat", "enabled", "endpoint"])
    // 验证状态使用通用配置页规范的 el-alert（不再保留自造徽标胶囊）
    expect(wrapper.find(".syp-pb-badge").exists()).toBe(false)
    const verified = wrapper.get('[data-testid="privatebin-config-verified"]')
    expect(verified.text()).toContain(zhCN["setting.blog.vali.ok.metaweblog"])
    expect(verified.text()).toContain("支持格式：Markdown / 纯文本")
    expect(verified.text()).toContain("阅后即焚：支持")
    expect(verified.attributes("data-type")).toBe("success")
    expect(wrapper.find('[data-testid="privatebin-config-unverified"]').exists()).toBe(false)
    expect(messageSuccess).not.toHaveBeenCalled()
  })

  it("验证失败：显示失败摘要并上报 ok=false，不离开配置页且写回未验证", async () => {
    api.capabilities.mockRejectedValueOnce(new PrivateBinError("schema"))
    const wrapper = await mountSetting(createSetting({ endpoint: "https://bin.example.com/" }))
    await wrapper.get('[data-testid="privatebin-config-validate"]').trigger("click")
    await flushPromises()

    expect(bridge.onValidated).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: false,
        apiStatus: false,
        errorMessage: zhCN["privateBin.error.schema"],
        errorDetails: "privateBin:validate:schema",
      })
    )
    expect(currentDynCfg().isAuth).toBe(false)
    expect(wrapper.find('[data-testid="privatebin-config-verified"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="privatebin-config-unverified"]').text()).toContain("尚未验证")
    expect(wrapper.find('[data-testid="privatebin-config-form"]').exists()).toBe(true)
  })

  it("非法实例地址不发起网络请求，并上报错误", async () => {
    const wrapper = await mountSetting(createSetting({}))
    await wrapper.get('[data-testid="privatebin-config-endpoint"]').setValue("http://remote.example.com/")
    await wrapper.get('[data-testid="privatebin-config-validate"]').trigger("click")
    await flushPromises()

    expect(api.capabilities).not.toHaveBeenCalled()
    expect(bridge.onValidated).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, errorMessage: zhCN["privateBin.error.instance"] })
    )
  })

  it("修改已验证实例地址后立即失效，保存写回 isAuth=false", async () => {
    const wrapper = await mountSetting(
      createSetting(
        { endpoint: "https://bin.example.com/", defaultFormat: "markdown", enabled: true },
        { isEnabled: true, isAuth: true }
      )
    )
    expect(wrapper.find('[data-testid="privatebin-config-verified"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="privatebin-config-unverified"]').exists()).toBe(false)

    await wrapper.get('[data-testid="privatebin-config-endpoint"]').setValue("https://other.example.com/")
    await flushPromises()
    expect(wrapper.find('[data-testid="privatebin-config-verified"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="privatebin-config-unverified"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="privatebin-config-endpoint-changed"]').exists()).toBe(true)

    await wrapper.get('[data-testid="privatebin-config-save"]').trigger("click")
    await flushPromises()
    expect(api.capabilities).not.toHaveBeenCalled()
    expect(currentDynCfg().isAuth).toBe(false)
    expect(setting[PLATFORM_KEY].endpoint).toBe("https://other.example.com/")
    expect(setting[PLATFORM_KEY].defaultFormat).toBe("markdown")
    expect(bridge.onSaved).toHaveBeenCalledWith({ ok: true, cfg: expect.anything(), dynCfg: expect.anything() })
    expect(messageSuccess).toHaveBeenCalledTimes(1)
  })

  it("保存时拒绝空或非法地址，不写回且提示错误", async () => {
    const wrapper = await mountSetting(createSetting({}))
    await wrapper.get('[data-testid="privatebin-config-save"]').trigger("click")
    await flushPromises()
    expect(mockUpdateSetting).not.toHaveBeenCalled()
    expect(bridge.onSaved).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="privatebin-config-error"]').text()).toContain("请填写 PrivateBin 实例地址")
  })

  it("默认格式不被实例支持时验证成功后清空并提示", async () => {
    api.capabilities.mockResolvedValueOnce({ formats: ["plaintext"], expiries: ["1day"], burn: false })
    const wrapper = await mountSetting(
      createSetting({ endpoint: "https://bin.example.com/", defaultFormat: "markdown", enabled: true })
    )
    await wrapper.get('[data-testid="privatebin-config-validate"]').trigger("click")
    await flushPromises()
    expect(setting[PLATFORM_KEY].defaultFormat).toBe("")
    expect(wrapper.get('[data-testid="privatebin-config-format-notice"]').text()).toContain("Markdown")
  })

  it("未提供 ActionBridge 时通过组件事件上报 validated/saved", async () => {
    setting = createSetting({})
    mockGetSetting.mockImplementation(async () => setting)
    mockUpdateSetting.mockImplementation(async (next: Record<string, any>) => {
      Object.assign(setting, next)
    })
    const wrapper = mount(PrivateBinSetting, {
      props: { apiType: PLATFORM_KEY },
      global: {
        plugins: [createI18n({ legacy: false, locale: "zh_CN", messages: { zh_CN: zhCN } })],
        stubs: elStubs as any,
      },
    })
    await flushPromises()
    await wrapper.get('[data-testid="privatebin-config-endpoint"]').setValue("https://bin.example.com/")
    await wrapper.get('[data-testid="privatebin-config-validate"]').trigger("click")
    await flushPromises()
    expect(wrapper.emitted("validated")?.[0]?.[0]).toEqual({ ok: true, apiStatus: true })
  })
})

