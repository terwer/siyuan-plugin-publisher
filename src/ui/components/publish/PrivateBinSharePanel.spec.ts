/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { createI18n } from "vue-i18n"
import zhCN from "~/siyuan/i18n/zh_CN.json"
import { PrivateBinError } from "~/src/adaptors/privatebin/privateBinClient.ts"

const api = vi.hoisted(() => ({
  capabilities: vi.fn(),
  create: vi.fn(),
  revoke: vi.fn(),
  readMarkdown: vi.fn(),
}))
const messageSuccess = vi.hoisted(() => vi.fn())
const messageError = vi.hoisted(() => vi.fn())
const confirmMock = vi.hoisted(() => vi.fn())

vi.mock("~/src/composables/usePrivateBin.ts", () => ({ usePrivateBin: () => api }))
vi.mock("~/src/ui/composables/floatingUi.ts", () => ({
  MessageSuccess: messageSuccess,
  MessageError: messageError,
  MessageWarning: vi.fn(),
  MessageInfo: vi.fn(),
}))
vi.mock("~/src/ui/components/common/SypMessageBox.ts", () => ({
  sypConfirm: confirmMock,
}))

import PrivateBinSharePanel from "./PrivateBinSharePanel.vue"

const account = {
  platformKey: "common_Privatebin-abc123",
  platformName: "PrivateBin",
  platformIcon: "",
  endpoint: "https://bin.example.com/",
  defaultFormat: "markdown" as const,
  isAuth: true,
  isEnabled: true,
}

const share1 = {
  link: "https://bin.example.com/?aaaabbbbccccdddd#-key1",
  revocation: { instance: "https://bin.example.com/", id: "aaaabbbbccccdddd", token: "a".repeat(64) },
}
const share2 = {
  link: "https://bin.example.com/?1111222233334444#key2",
  revocation: { instance: "https://bin.example.com/", id: "1111222233334444", token: "b".repeat(64) },
}

const defaultCaps = {
  formats: ["markdown", "plaintext"] as ("markdown" | "plaintext")[],
  expiries: ["5min", "1day", "1week"] as any[],
  burn: true,
}

const elStubs = {
  "el-form": { template: "<form><slot /></form>" },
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
  "el-radio-group": {
    props: ["modelValue"],
    template: '<div class="radio-group"><slot /></div>',
  },
  "el-radio": {
    props: ["value", "size"],
    template: '<label class="radio"><slot /></label>',
  },
  "el-button": {
    props: ["loading", "disabled", "type", "size", "plain"],
    emits: ["click"],
    template: '<button type="button" :disabled="disabled || loading" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  "el-alert": {
    props: ["title", "type", "closable"],
    template: '<div class="el-alert" :data-type="type">{{ title }}<slot /></div>',
  },
  FieldGuide: { template: '<span class="field-guide-stub"><slot /></span>' },
  HelpButton: { template: '<button class="help-button-stub" />' },
}

const t = (key: string, params?: Record<string, string | number>) => {
  const text = (zhCN as Record<string, string>)[key] ?? key
  if (!params) {
    return text
  }
  return Object.entries(params).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(String(v)), text)
}

describe("PrivateBinSharePanel", () => {
  let showErrorDetails: ReturnType<typeof vi.fn>

  const mountPanel = async (options: { pageId?: string; accountOverride?: Record<string, unknown> } = {}) => {
    const wrapper = mount(PrivateBinSharePanel, {
      props: {
        account: { ...account, ...(options.accountOverride ?? {}) },
        pageId: options.pageId ?? "doc-1",
        docTitle: "测试文档",
      },
      global: {
        plugins: [
          createI18n({
            legacy: false,
            locale: "zh_CN",
            messages: { zh_CN: zhCN },
          }),
        ],
        provide: { "show-error-details": showErrorDetails } as any,
        stubs: elStubs as any,
      },
    })
    await flushPromises()
    return wrapper
  }

  const setExpiry = async (wrapper: ReturnType<typeof mount>, value = "1day") => {
    await wrapper.get('[data-testid="privatebin-expiry"]').setValue(value)
  }

  const visibleButton = (wrapper: ReturnType<typeof mount>, text: string) => {
    const button = wrapper.findAll("button").find((item) => item.text() === text)
    if (!button) {
      throw new Error(`button not found: ${text}`)
    }
    return button
  }

  beforeEach(() => {
    vi.clearAllMocks()
    showErrorDetails = vi.fn()
    confirmMock.mockResolvedValue(true)
    api.capabilities.mockResolvedValue(defaultCaps)
    api.readMarkdown.mockImplementation(async (id: string) => (id === "doc-2" ? "# 新文档" : "# 当前文档"))
    api.create.mockResolvedValue(share1)
    api.revoke.mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    })
  })

  it("载入实例选项与当前文档；有效期必须显式选择后才允许创建", async () => {
    const wrapper = await mountPanel()
    expect(api.capabilities).toHaveBeenCalledWith(account.endpoint)
    expect(api.readMarkdown).toHaveBeenCalledWith("doc-1")
    expect((wrapper.get('[data-testid="privatebin-text"]').element as HTMLTextAreaElement).value).toBe("# 当前文档")
    expect((wrapper.get('[data-testid="privatebin-expiry"]').element as HTMLSelectElement).value).toBe("")
    expect(wrapper.get('[data-testid="privatebin-create"]').attributes("disabled")).toBeDefined()
    expect(wrapper.get('[data-testid="privatebin-disabled-reason"]').text()).toBe(t("privateBin.panel.expiryRequired"))
    expect(wrapper.find('[data-testid="privatebin-status"]').exists()).toBe(false)

    await setExpiry(wrapper)
    expect(wrapper.get('[data-testid="privatebin-create"]').attributes("disabled")).toBeUndefined()

    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()

    expect(api.create).toHaveBeenCalledWith(account.endpoint, {
      text: "# 当前文档",
      password: "",
      format: "markdown",
      expire: "1day",
      burn: false,
    })
    expect(wrapper.findAll('[data-testid="privatebin-result"]')).toHaveLength(1)
    expect(
      (wrapper.get('[data-testid="privatebin-result-link"]').element as HTMLInputElement).value
    ).toBe(share1.link)
    expect(wrapper.get('[data-testid="privatebin-status"]').text()).toContain(t("privateBin.panel.successTitle"))
    expect(wrapper.find('[data-testid="privatebin-credential-value"]').exists()).toBe(false)
  })

  it("每次创建独立链接，支持显示/隐藏凭据与复制链接/凭据", async () => {
    api.create.mockResolvedValueOnce(share1).mockResolvedValueOnce(share2)
    const wrapper = await mountPanel()
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()

    const links = wrapper
      .findAll('[data-testid="privatebin-result-link"]')
      .map((item) => (item.element as HTMLInputElement).value)
    expect(links).toEqual([share2.link, share1.link])

    await wrapper.findAll('[data-testid="privatebin-toggle-credential"]')[0].trigger("click")
    const credential = wrapper.get('[data-testid="privatebin-credential-value"]')
    expect(credential.text()).toBe(JSON.stringify(share2.revocation))

    await wrapper.findAll('[data-testid="privatebin-copy-link"]')[0].trigger("click")
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(share2.link)

    await wrapper.findAll('[data-testid="privatebin-copy-credential"]')[1].trigger("click")
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(JSON.stringify(share1.revocation))
    expect(messageSuccess).toHaveBeenCalledWith(t("privateBin.copied"))

    await wrapper.findAll('[data-testid="privatebin-toggle-credential"]')[0].trigger("click")
    expect(wrapper.find('[data-testid="privatebin-credential-value"]').exists()).toBe(false)
  })

  it("撤销本次分享需先确认：取消不调用，确认后移除对应结果", async () => {
    api.create.mockResolvedValueOnce(share1).mockResolvedValueOnce(share2)
    const wrapper = await mountPanel()
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()

    await wrapper.findAll('[data-testid="privatebin-revoke-this"]')[0].trigger("click")
    expect(api.revoke).not.toHaveBeenCalled()
    await visibleButton(wrapper, t("privateBin.cancel")).trigger("click")
    expect(api.revoke).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="privatebin-revoke-this"]').exists()).toBe(true)

    await wrapper.findAll('[data-testid="privatebin-revoke-this"]')[0].trigger("click")
    await visibleButton(wrapper, t("privateBin.confirmRevoke")).trigger("click")
    await flushPromises()
    expect(api.revoke).toHaveBeenCalledTimes(1)
    expect(api.revoke).toHaveBeenCalledWith(share2.revocation)
    const remaining = (wrapper.get('[data-testid="privatebin-result-link"]').element as HTMLInputElement).value
    expect(remaining).toBe(share1.link)
    expect(wrapper.findAll('[data-testid="privatebin-result"]')).toHaveLength(1)
    expect(messageSuccess).toHaveBeenCalledWith(t("privateBin.revoked"))
  })

  it("创建失败时显示失败状态条与查看详情，暴露脱敏诊断", async () => {
    api.create.mockRejectedValueOnce(new PrivateBinError("rejected"))
    const wrapper = await mountPanel()
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()

    const status = wrapper.get('[data-testid="privatebin-status"]')
    expect(status.classes()).toContain("is-failed")
    expect(status.text()).toContain(t("privateBin.error.rejected"))
    await wrapper.get('[data-testid="privatebin-view-details"]').trigger("click")
    expect(showErrorDetails).toHaveBeenCalledWith(
      t("privateBin.errorDetailsTitle"),
      t("privateBin.error.rejected"),
      "privateBin:create:rejected"
    )
  })

  it("读取实例选项失败后显示失败摘要并可重试", async () => {
    api.capabilities.mockRejectedValueOnce(new PrivateBinError("schema"))
    const wrapper = await mountPanel()
    expect(wrapper.get('[data-testid="privatebin-status"]').classes()).toContain("is-failed")
    expect(wrapper.get('[data-testid="privatebin-status"]').text()).toContain(t("privateBin.error.schema"))
    expect(wrapper.find('[data-testid="privatebin-expiry"]').exists()).toBe(false)

    api.capabilities.mockResolvedValueOnce(defaultCaps)
    await wrapper.get('[data-testid="privatebin-reload-options"]').trigger("click")
    await flushPromises()
    expect(wrapper.find('[data-testid="privatebin-expiry"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="privatebin-status"]').exists()).toBe(false)
  })

  it("无当前文档时提示可手动输入正文并创建分享", async () => {
    const wrapper = await mountPanel({ pageId: "" })
    expect(api.readMarkdown).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="privatebin-no-doc-alert"]').text()).toContain(t("privateBin.panel.noDocument"))
    await wrapper.get('[data-testid="privatebin-text"]').setValue("手动输入正文")
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()
    expect(api.create).toHaveBeenCalledWith(account.endpoint, {
      text: "手动输入正文",
      password: "",
      format: "markdown",
      expire: "1day",
      burn: false,
    })
  })

  it("阅后即焚与密码透传，创建后清空密码", async () => {
    const wrapper = await mountPanel()
    await wrapper.get('[data-testid="privatebin-burn"]').setValue(true)
    await wrapper.get('[data-testid="privatebin-password"]').setValue("secret-pass")
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()
    expect(api.create).toHaveBeenCalledWith(account.endpoint, {
      text: "# 当前文档",
      password: "secret-pass",
      format: "markdown",
      expire: "1day",
      burn: true,
    })
    expect((wrapper.get('[data-testid="privatebin-password"]').element as HTMLInputElement).value).toBe("")
  })

  it("配置的默认格式不被实例支持时回落到实例支持的首个格式", async () => {
    api.capabilities.mockResolvedValueOnce({ formats: ["plaintext"], expiries: ["1day"], burn: false })
    const wrapper = await mountPanel({ accountOverride: { defaultFormat: "markdown" } })
    expect(wrapper.find('[data-testid="privatebin-burn"]').exists()).toBe(false)
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()
    expect(api.create).toHaveBeenCalledWith(
      account.endpoint,
      expect.objectContaining({ format: "plaintext" })
    )
  })

  it("离开面板：有未标记保存的撤销凭据时需确认，标记已保存后不再拦截", async () => {
    confirmMock.mockResolvedValueOnce(false)
    const wrapper = await mountPanel()
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()

    const allowedFirst = await (wrapper.vm as any).requestClose()
    expect(allowedFirst).toBe(false)
    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: t("privateBin.leaveConfirmTitle"),
        message: t("privateBin.leaveConfirmMessage"),
        confirmButtonText: t("privateBin.leaveConfirmOk"),
        cancelButtonText: t("privateBin.cancel"),
      })
    )

    await wrapper.get('[data-testid="privatebin-mark-saved"]').trigger("click")
    const allowedAfterSave = await (wrapper.vm as any).requestClose()
    expect(allowedAfterSave).toBe(true)
    expect(confirmMock).toHaveBeenCalledTimes(1)

    await wrapper.get('[data-testid="privatebin-panel-close"]').trigger("click")
    expect(wrapper.emitted("close")).toHaveLength(1)
  })

  it("切换文档时清空会话结果与已选有效期，并载入新文档", async () => {
    const wrapper = await mountPanel()
    await setExpiry(wrapper)
    await wrapper.get('[data-testid="privatebin-create"]').trigger("click")
    await flushPromises()
    expect(wrapper.findAll('[data-testid="privatebin-result"]')).toHaveLength(1)

    await wrapper.setProps({ pageId: "doc-2", docTitle: "新文档" })
    await flushPromises()
    expect(wrapper.findAll('[data-testid="privatebin-result"]')).toHaveLength(0)
    expect((wrapper.get('[data-testid="privatebin-text"]').element as HTMLTextAreaElement).value).toBe("# 新文档")
    expect((wrapper.get('[data-testid="privatebin-expiry"]').element as HTMLSelectElement).value).toBe("")
    expect(wrapper.get('[data-testid="privatebin-create"]').attributes("disabled")).toBeDefined()
    expect(wrapper.find('[data-testid="privatebin-status"]').exists()).toBe(false)
  })

  it("面板底部渲染撤销之前的分享区块", async () => {
    const wrapper = await mountPanel()
    expect(wrapper.find('[data-testid="privatebin-revoke-saved"]').exists()).toBe(true)
  })
})
