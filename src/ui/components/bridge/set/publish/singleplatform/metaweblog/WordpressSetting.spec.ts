/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { flushPromises, mount, type VueWrapper } from "@vue/test-utils"
import { createI18n } from "vue-i18n"
import { defineComponent } from "vue"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { PicbedServiceTypeEnum } from "zhi-blog-api"
import WordpressSetting from "~/src/ui/components/bridge/set/publish/singleplatform/metaweblog/WordpressSetting.vue"
import CommonBlogSetting from "~/src/ui/components/bridge/set/publish/singleplatform/base/CommonBlogSetting.vue"
import type { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import zhCN from "~/siyuan/i18n/zh_CN.json"

const PLATFORM_KEY = "wordpress_Wordpress"
const mockGetSetting = vi.hoisted(() => vi.fn())
const mockUpdateSetting = vi.hoisted(() => vi.fn())
const captured = vi.hoisted(() => ({ cfg: null as WordpressConfig | null }))

vi.mock("~/src/stores/usePublishSettingStore", () => ({
  usePublishSettingStore: () => ({
    getSetting: mockGetSetting,
    updateSetting: mockUpdateSetting,
  }),
}))

vi.mock("~/src/stores/usePublishSettingStore.ts", () => ({
  usePublishSettingStore: () => ({
    getSetting: mockGetSetting,
    updateSetting: mockUpdateSetting,
  }),
}))

vi.mock("~/src/composables/usePicgoBridge.ts", () => ({
  usePicgoBridge: () => ({
    getPicbedServiceType: vi.fn().mockResolvedValue(PicbedServiceTypeEnum.Bundled),
  }),
}))

vi.mock("~/src/composables/useProxy.ts", () => ({
  useProxy: () => ({
    isUseSiyuanProxy: true,
    proxyFetch: vi.fn(),
    proxyFetchWithResponse: vi.fn(),
    corsFetch: vi.fn(),
    corsFetchWithResponse: vi.fn(),
  }),
}))

vi.mock("~/src/composables/useSiyuanDevice.ts", () => ({
  useSiyuanDevice: () => ({
    isInChromeExtension: () => false,
    isInSiyuanOrSiyuanNewWin: () => false,
  }),
}))

vi.mock("~/src/adaptors/api/wordpress/useWordpressApi.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/src/adaptors/api/wordpress/useWordpressApi.ts")>()
  return {
    ...actual,
    useWordpressApi: async (...args: any[]) => {
      const result = await (actual.useWordpressApi as any)(...args)
      captured.cfg = result.cfg as WordpressConfig
      return result
    },
  }
})

const createStoredConfig = (overrides: Record<string, any> = {}) => ({
  home: "https://demo.example.com",
  apiUrl: "https://demo.example.com/wp-json/wp/v2",
  apiMode: "rest",
  username: "user",
  password: "application-password",
  posidKey: "postid",
  ...overrides,
})

const mountWordpressSetting = async () => {
  const Harness = defineComponent({
    components: { Target: WordpressSetting },
    template: `
      <Suspense>
        <Target
          :api-type="platformKey"
          @validated="$emit('validated', $event)"
          @saved="$emit('saved', $event)"
        />
      </Suspense>
    `,
    data: () => ({ platformKey: PLATFORM_KEY }),
    emits: ["validated", "saved"],
  })

  const wrapper = mount(Harness, {
    global: {
      plugins: [
        createI18n({
          legacy: false,
          locale: "zh_CN",
          messages: { zh_CN: zhCN },
        }),
      ],
      stubs: {
        "el-skeleton": { template: "<div class='skeleton-stub' />" },
        "el-form": { template: "<form><slot /></form>" },
        "el-form-item": {
          name: "ElFormItemStub",
          props: ["label"],
          template: "<div class='form-item' :data-label='label'><slot /></div>",
        },
        "el-input": {
          name: "ElInputStub",
          props: ["modelValue", "placeholder", "type", "rows", "disabled"],
          emits: ["update:modelValue", "input"],
          methods: {
            onInput(event: any) {
              const value = event.target.value
              this.$emit("update:modelValue", value)
              this.$emit("input", value)
            },
          },
          template: `
            <input
              class="input-stub"
              :type="type || 'text'"
              :placeholder="placeholder"
              :disabled="disabled"
              :value="modelValue"
              @input="onInput"
            />
          `,
        },
        "el-alert": {
          props: ["title", "type", "closable"],
          template: `<div class="alert-stub" :data-type="type">{{ title }}</div>`,
        },
        "el-radio-group": {
          name: "ElRadioGroupStub",
          props: ["modelValue"],
          emits: ["update:modelValue", "change"],
          template: `<div class="radio-group" :data-value="modelValue"><slot /></div>`,
        },
        "el-radio": {
          props: ["value", "modelValue", "size"],
          template: `<label class="radio-stub" :data-value="value"><slot /></label>`,
        },
        "el-select": { template: "<select><slot /></select>" },
        "el-option": { template: "<option />" },
        "el-button": { template: "<button type='button'><slot /></button>" },
      },
    },
  })
  await flushPromises()
  return wrapper
}

const findApiModeGroup = (wrapper: VueWrapper<any>) => {
  return wrapper.findComponent({ name: "ElRadioGroupStub" })
}

const emitApiMode = async (wrapper: VueWrapper<any>, mode: string) => {
  const group = findApiModeGroup(wrapper)
  group.vm.$emit("update:modelValue", mode)
  group.vm.$emit("change", mode)
  await flushPromises()
}

const updateHomeInput = async (wrapper: VueWrapper<any>, value: string) => {
  const homeInput = wrapper.find("[data-syp-tour='home'] input")
  expect(homeInput.exists()).toBe(true)
  ;(homeInput.element as HTMLInputElement).value = value
  await homeInput.trigger("input")
  await flushPromises()
}

describe("WordpressSetting API mode and address parsing", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    captured.cfg = null
    mockGetSetting.mockResolvedValue({
      [PLATFORM_KEY]: JSON.stringify(createStoredConfig()),
    })
    mockUpdateSetting.mockResolvedValue(undefined)
  })

  it("renders REST mode by default with tour anchor, labels and mode tips", async () => {
    const wrapper = await mountWordpressSetting()

    const cfg = captured.cfg!
    expect(cfg.apiMode).toBe("rest")
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(cfg.postStatusEnabled).toBe(true)

    const apiModeItem = wrapper.find("[data-syp-tour='apiMode']")
    expect(apiModeItem.exists()).toBe(true)
    expect(apiModeItem.attributes("data-label")).toBe(zhCN["setting.wordpress.apiMode.label"])
    expect(apiModeItem.text()).toContain(zhCN["setting.wordpress.apiMode.rest"])
    expect(apiModeItem.text()).toContain(zhCN["setting.wordpress.apiMode.xmlrpc"])
    expect(findApiModeGroup(wrapper).attributes("data-value")).toBe("rest")
    expect(wrapper.find(".wp-auth-tip").text()).toBe(zhCN["setting.wordpress.auth.rest.tip"])
    expect(cfg.passwordLabel).toBe(zhCN["setting.wordpress.password.label.rest"])
    expect(wrapper.find("[data-syp-tour='password']").attributes("data-label")).toBe(
      zhCN["setting.wordpress.password.label.rest"]
    )
    expect(cfg.placeholder.apiUrlPlaceholder).toBe(zhCN["setting.wordpress.apiUrl.rest.tip"])
    expect(cfg.placeholder.passwordPlaceholder).toBe(zhCN["setting.wordpress.password.rest.tip"])
    expect(wrapper.find("input[placeholder='" + zhCN["setting.wordpress.apiUrl.rest.tip"] + "']").exists()).toBe(true)
  })

  it("switches to XML-RPC and back with automatic default endpoint and capability updates", async () => {
    const wrapper = await mountWordpressSetting()

    await emitApiMode(wrapper, "xmlrpc")

    let cfg = captured.cfg!
    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.home).toBe("https://demo.example.com")
    expect(cfg.apiUrl).toBe("https://demo.example.com/xmlrpc.php")
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(cfg.postStatusEnabled).toBe(true)
    expect(findApiModeGroup(wrapper).attributes("data-value")).toBe("xmlrpc")
    expect(wrapper.find(".wp-auth-tip").text()).toBe(zhCN["setting.wordpress.auth.xmlrpc.tip"])
    expect(cfg.passwordLabel).toBe(zhCN["setting.wordpress.password.label.xmlrpc"])
    expect(wrapper.find("[data-syp-tour='password']").attributes("data-label")).toBe(
      zhCN["setting.wordpress.password.label.xmlrpc"]
    )
    expect(wrapper.find("input[placeholder='" + zhCN["setting.wordpress.apiUrl.xmlrpc.tip"] + "']").exists()).toBe(true)
    expect(wrapper.find("input[placeholder='" + zhCN["setting.wordpress.password.xmlrpc.tip"] + "']").exists()).toBe(true)

    await emitApiMode(wrapper, "rest")

    cfg = captured.cfg!
    expect(cfg.apiMode).toBe("rest")
    expect(cfg.apiUrl).toBe("https://demo.example.com/wp-json/wp/v2")
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(cfg.postStatusEnabled).toBe(true)
    expect(wrapper.find(".wp-auth-tip").text()).toBe(zhCN["setting.wordpress.auth.rest.tip"])
    expect(wrapper.find("[data-syp-tour='password']").attributes("data-label")).toBe(
      zhCN["setting.wordpress.password.label.rest"]
    )
    expect(wrapper.find("input[placeholder='" + zhCN["setting.wordpress.apiUrl.rest.tip"] + "']").exists()).toBe(true)
  })

  it("recognizes full XML-RPC, pretty REST and plain REST addresses from home input", async () => {
    const wrapper = await mountWordpressSetting()

    await updateHomeInput(wrapper, "https://blog.example.com/xmlrpc.php")
    let cfg = captured.cfg!
    expect(cfg.home).toBe("https://blog.example.com")
    expect(cfg.apiUrl).toBe("https://blog.example.com/xmlrpc.php")
    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.publishTimeEnabled).toBe(false)
    expect(wrapper.find(".wp-auth-tip").text()).toBe(zhCN["setting.wordpress.auth.xmlrpc.tip"])

    await updateHomeInput(wrapper, "https://blog.example.com/wp-json/wp/v2/")
    cfg = captured.cfg!
    expect(cfg.home).toBe("https://blog.example.com")
    expect(cfg.apiUrl).toBe("https://blog.example.com/wp-json/wp/v2")
    expect(cfg.apiMode).toBe("rest")
    expect(cfg.publishTimeEnabled).toBe(true)
    expect(wrapper.find(".wp-auth-tip").text()).toBe(zhCN["setting.wordpress.auth.rest.tip"])

    await updateHomeInput(wrapper, "https://sub.example.com/blog/?rest_route=/wp/v2")
    cfg = captured.cfg!
    expect(cfg.home).toBe("https://sub.example.com/blog")
    expect(cfg.apiUrl).toBe("https://sub.example.com/blog/?rest_route=/wp/v2")
    expect(cfg.apiMode).toBe("rest")
    expect(cfg.publishTimeEnabled).toBe(true)
  })

  it("keeps current mode for a plain home address and derives the mode-specific endpoint", async () => {
    mockGetSetting.mockResolvedValue({
      [PLATFORM_KEY]: JSON.stringify(
        createStoredConfig({
          apiMode: "xmlrpc",
          apiUrl: "https://demo.example.com/xmlrpc.php",
        })
      ),
    })
    const wrapper = await mountWordpressSetting()
    expect(captured.cfg!.apiMode).toBe("xmlrpc")

    await updateHomeInput(wrapper, "https://new.example.com/")

    const cfg = captured.cfg!
    expect(cfg.apiMode).toBe("xmlrpc")
    expect(cfg.home).toBe("https://new.example.com")
    expect(cfg.apiUrl).toBe("https://new.example.com/xmlrpc.php")
    expect(cfg.publishTimeEnabled).toBe(false)
  })

  it("clears apiUrl when home becomes empty without changing the selected mode", async () => {
    const wrapper = await mountWordpressSetting()

    await updateHomeInput(wrapper, "   ")

    const cfg = captured.cfg!
    expect(cfg.home).toBe("")
    expect(cfg.apiUrl).toBe("")
    expect(cfg.apiMode).toBe("rest")
    expect((wrapper.find("input[placeholder='" + zhCN["setting.wordpress.apiUrl.rest.tip"] + "']").element as HTMLInputElement).value).toBe("")
  })

  it("respects a custom endpoint when switching API mode", async () => {
    mockGetSetting.mockResolvedValue({
      [PLATFORM_KEY]: JSON.stringify(
        createStoredConfig({
          apiUrl: "https://demo.example.com/custom-api",
        })
      ),
    })
    const wrapper = await mountWordpressSetting()
    expect(captured.cfg!.apiUrl).toBe("https://demo.example.com/custom-api")

    await emitApiMode(wrapper, "xmlrpc")

    expect(captured.cfg!.apiMode).toBe("xmlrpc")
    expect(captured.cfg!.apiUrl).toBe("https://demo.example.com/custom-api")
    expect(captured.cfg!.publishTimeEnabled).toBe(false)

    await emitApiMode(wrapper, "rest")

    expect(captured.cfg!.apiMode).toBe("rest")
    expect(captured.cfg!.apiUrl).toBe("https://demo.example.com/custom-api")
    expect(captured.cfg!.publishTimeEnabled).toBe(true)
  })

  it("forwards validated and saved events from CommonBlogSetting", async () => {
    const wrapper = await mountWordpressSetting()
    const common = wrapper.findComponent(CommonBlogSetting)
    expect(common.exists()).toBe(true)

    const validatedPayload = { ok: true, apiStatus: true }
    common.vm.$emit("validated", validatedPayload)
    const savedPayload = { ok: true }
    common.vm.$emit("saved", savedPayload)
    await flushPromises()

    expect(wrapper.emitted("validated")).toEqual([[validatedPayload]])
    expect(wrapper.emitted("saved")).toEqual([[savedPayload]])
  })
})
