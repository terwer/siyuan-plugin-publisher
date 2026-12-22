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

vi.mock("~/src/composables/usePrivateBin.ts", () => ({ usePrivateBin: () => api }))

import PrivateBinRevokeSaved from "./PrivateBinRevokeSaved.vue"

const t = (key: string) => (zhCN as Record<string, string>)[key] ?? key

const validCredential = {
  instance: "https://bin.example.com/",
  id: "0123456789abcdef",
  token: "a".repeat(64),
}

const elStubs = {
  "el-input": {
    props: ["modelValue", "type", "placeholder", "maxlength"],
    emits: ["update:modelValue"],
    template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  "el-button": {
    props: ["size", "disabled", "loading", "type", "text"],
    emits: ["click"],
    template: '<button type="button" :disabled="disabled || loading" @click="$emit(\'click\', $event)"><slot /></button>',
  },
  FieldGuide: { template: '<span class="field-guide-stub"><slot /></span>' },
}

describe("PrivateBinRevokeSaved", () => {
  let showErrorDetails: ReturnType<typeof vi.fn>

  const mountComponent = () => {
    showErrorDetails = vi.fn()
    return mount(PrivateBinRevokeSaved, {
      props: { helpPageId: "privatebin-share" },
      global: {
        plugins: [createI18n({ legacy: false, locale: "zh_CN", messages: { zh_CN: zhCN } })],
        provide: { "show-error-details": showErrorDetails } as any,
        stubs: elStubs as any,
      },
    })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    api.revoke.mockResolvedValue(undefined)
  })

  it("校验非法凭据时提示错误且不请求撤销", async () => {
    const wrapper = mountComponent()
    expect(wrapper.get('[data-testid="privatebin-check-credential"]').attributes("disabled")).toBeDefined()
    await wrapper.get('[data-testid="privatebin-credential-input"]').setValue("not-a-credential")
    await wrapper.get('[data-testid="privatebin-check-credential"]').trigger("click")
    expect(wrapper.get('[data-testid="privatebin-revoke-feedback"]').text()).toBe(t("privateBin.error.credential"))
    expect(wrapper.text()).not.toContain(t("privateBin.confirmRevoke"))
    expect(api.revoke).not.toHaveBeenCalled()
  })

  it("校验成功后显示实例与分享 ID，取消不撤销，确认后调用 revoke 并通知", async () => {
    const wrapper = mountComponent()
    await wrapper.get('[data-testid="privatebin-credential-input"]').setValue(JSON.stringify(validCredential))
    await wrapper.get('[data-testid="privatebin-check-credential"]').trigger("click")

    expect(wrapper.text()).toContain(validCredential.instance)
    expect(wrapper.text()).toContain(validCredential.id)
    expect(api.revoke).not.toHaveBeenCalled()

    const cancelButton = wrapper.findAll("button").find((item) => item.text() === t("privateBin.cancel"))
    await cancelButton!.trigger("click")
    expect(api.revoke).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain(t("privateBin.confirmRevoke"))

    await wrapper.get('[data-testid="privatebin-credential-input"]').setValue(JSON.stringify(validCredential))
    await wrapper.get('[data-testid="privatebin-check-credential"]').trigger("click")
    const confirmButton = wrapper.findAll("button").find((item) => item.text() === t("privateBin.confirmRevoke"))
    await confirmButton!.trigger("click")
    await flushPromises()

    expect(api.revoke).toHaveBeenCalledWith(validCredential)
    expect(wrapper.get('[data-testid="privatebin-revoke-feedback"]').text()).toBe(t("privateBin.revoked"))
    expect(wrapper.emitted("revoked")?.[0]).toEqual([validCredential.instance, validCredential.id])
  })

  it("撤销失败时展示摘要，查看详情打开宿主内错误详情", async () => {
    api.revoke.mockRejectedValueOnce(new PrivateBinError("response"))
    const wrapper = mountComponent()
    await wrapper.get('[data-testid="privatebin-credential-input"]').setValue(JSON.stringify(validCredential))
    await wrapper.get('[data-testid="privatebin-check-credential"]').trigger("click")
    const confirmButton = wrapper.findAll("button").find((item) => item.text() === t("privateBin.confirmRevoke"))
    await confirmButton!.trigger("click")
    await flushPromises()

    expect(wrapper.get('[data-testid="privatebin-revoke-feedback"]').text()).toBe(t("privateBin.error.response"))
    await wrapper.get('[data-testid="privatebin-revoke-details"]').trigger("click")
    expect(showErrorDetails).toHaveBeenCalledWith(
      t("privateBin.revokeErrorTitle"),
      t("privateBin.error.response"),
      "privateBin:revoke:response"
    )
  })
})
