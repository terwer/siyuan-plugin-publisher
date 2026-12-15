/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { flushPromises, mount } from "@vue/test-utils"
import { describe, it, expect, vi } from "vitest"
import PrivateBinShare from "./PrivateBinShare.vue"

const api = vi.hoisted(() => ({ readMarkdown: vi.fn(), capabilities: vi.fn(), create: vi.fn(), revoke: vi.fn() }))
vi.mock("~/src/composables/usePrivateBin.ts", () => ({ usePrivateBin: () => api }))
vi.mock("~/src/ui/composables/useAppI18n.ts", () => ({ useAppI18n: () => ({ t: (key: string) => key }) }))

const instance = "https://my.bin.example/"
const first = { instance, id: "0123456789abcdef", token: "a0".repeat(32) }
const second = { instance, id: "1111111111111111", token: "b0".repeat(32) }

function render() {
  vi.resetAllMocks()
  return mount(PrivateBinShare, { props: { pageId: "siyuan-doc-id", docTitle: "Test title" } })
}

describe("PrivateBinShare", () => {
  it("asks for an expiry, creates independent links, and revokes only after a separate confirmation", async () => {
    const wrapper = render()
    api.capabilities.mockResolvedValue({ formats: ["markdown", "plaintext"], expiries: ["5min"], burn: true })
    api.readMarkdown.mockResolvedValue("# Private document")
    api.create.mockResolvedValueOnce({ link: `${instance}?${first.id}#firstkey`, revocation: first })
      .mockResolvedValueOnce({ link: `${instance}?${second.id}#secondkey`, revocation: second })
    api.revoke.mockResolvedValue(undefined)
    const button = (key: string) => wrapper.findAll("button").find((b) => b.text() === `privateBin.${key}`)!
    await button("title").trigger("click")
    await wrapper.get('[type="url"]').setValue(instance)
    await button("options").trigger("click")
    await flushPromises()
    await wrapper.findAll("button").find((b) => b.text().startsWith("privateBin.loadDoc"))!.trigger("click")
    await flushPromises()
    expect(api.readMarkdown).toHaveBeenCalledWith("siyuan-doc-id")
    expect(button("create").attributes("disabled")).toBeDefined()
    await wrapper.findAll("select")[1].setValue("5min")
    await button("create").trigger("click")
    await flushPromises()
    await button("create").trigger("click")
    await flushPromises()
    expect(api.create).toHaveBeenNthCalledWith(1, instance, { text: "# Private document", password: "", expire: "5min", burn: false, format: "markdown" })
    expect(wrapper.findAll("input[readonly]")).toHaveLength(2)
    expect(wrapper.findAll("a").some((a) => a.attributes("href")?.includes(first.id))).toBe(false)
    expect(api.revoke).not.toHaveBeenCalled()
    await button("revoke").trigger("click")
    expect(api.revoke).not.toHaveBeenCalled()
    await button("confirmRevoke").trigger("click")
    await flushPromises()
    expect(api.revoke).toHaveBeenCalledExactlyOnceWith(second)
    expect(wrapper.findAll("input[readonly]")).toHaveLength(1)
    expect(wrapper.get("input[readonly]").element.getAttribute("value")).toContain(first.id)
    wrapper.unmount()
  })
})
