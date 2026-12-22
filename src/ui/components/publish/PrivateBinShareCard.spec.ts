/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { mount } from "@vue/test-utils"
import { describe, expect, it } from "vitest"
import { createI18n } from "vue-i18n"
import zhCN from "~/siyuan/i18n/zh_CN.json"
import PrivateBinShareCard from "./PrivateBinShareCard.vue"

const t = (key: string) => (zhCN as Record<string, string>)[key] ?? key

const mountCard = (props: Record<string, unknown>) =>
  mount(PrivateBinShareCard, {
    props: {
      platformName: "PrivateBin",
      platformIcon: "",
      endpoint: "https://bin.example.com/",
      verified: false,
      ...props,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "zh_CN", messages: { zh_CN: zhCN } })],
      stubs: {
        SypTooltip: {
          props: ["content"],
          template: '<span class="tooltip-stub">{{ content }}<slot /></span>',
        },
      },
    },
  })

describe("PrivateBinShareCard", () => {
  it("已验证实例显示可用徽标与主操作「加密分享」", async () => {
    const wrapper = mountCard({ verified: true })
    expect(wrapper.get('[data-testid="privatebin-card-status"]').text()).toBe(t("privateBin.status.available"))
    expect(wrapper.text()).toContain("bin.example.com")
    const share = wrapper.get('[data-testid="privatebin-card-share"]')
    expect(share.text()).toBe(t("privateBin.action.share"))
    await share.trigger("click")
    expect(wrapper.emitted("share")).toHaveLength(1)
    expect(wrapper.emitted("configure")).toBeUndefined()

    await wrapper.get('[data-testid="privatebin-card-configure"]').trigger("click")
    expect(wrapper.emitted("configure")).toHaveLength(1)
    expect(wrapper.find('[data-testid="privatebin-card-verify"]').exists()).toBe(false)
  })

  it("未验证实例显示未验证徽标，主操作为「验证」并进入配置页", async () => {
    const wrapper = mountCard({ verified: false, endpoint: "not-a-url" })
    expect(wrapper.get('[data-testid="privatebin-card-status"]').text()).toBe(t("privateBin.status.unverified"))
    expect(wrapper.text()).toContain("not-a-url")
    expect(wrapper.find('[data-testid="privatebin-card-share"]').exists()).toBe(false)
    const verify = wrapper.get('[data-testid="privatebin-card-verify"]')
    expect(verify.text()).toBe(t("privateBin.action.verify"))
    await verify.trigger("click")
    expect(wrapper.emitted("configure")).toHaveLength(1)
    expect(wrapper.emitted("share")).toBeUndefined()
  })
})
