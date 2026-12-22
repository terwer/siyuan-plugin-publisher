/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { mount, flushPromises, type VueWrapper } from "@vue/test-utils"
import { nextTick } from "vue"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CategoryInfo } from "zhi-blog-api"

const mockGetAdaptor = vi.hoisted(() => vi.fn())

vi.mock("~/src/ui/composables/useAppI18n.ts", () => ({
  useAppI18n: () => ({ t: (key: string) => key }),
}))
vi.mock("~/src/adaptors/index.ts", () => ({
  default: { getAdaptor: mockGetAdaptor },
}))

import MultiCategories from "~/src/ui/components/bridge/publish/form/category/MultiCategories.vue"

const cate = (categoryId: string, categoryName: string, parentId = "0"): CategoryInfo => {
  const info = new CategoryInfo()
  info.categoryId = categoryId
  info.categoryName = categoryName
  info.parentId = parentId
  return info
}

const remoteCategories = (): CategoryInfo[] => [
  cate("1", "技术", "0"),
  cate("2", "前端", "1"),
  cate("3", "后端", "1"),
  cate("4", "生活", "0"),
]

const flushAll = async () => {
  await flushPromises()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
  await flushPromises()
}

const mockRemoteAdaptor = (categories: CategoryInfo[] = remoteCategories()) => {
  const getCategories = vi.fn(async () => categories)
  mockGetAdaptor.mockResolvedValue({ getCategories })
  return getCategories
}

const wrappers: VueWrapper[] = []

const mountMultiCategories = (props: Record<string, any> = {}) => {
  const mountProps: Record<string, any> = {
    categoryConfig: {
      cateEnabled: true,
      readonlyMode: false,
      apiType: "wordpressRest_Wordpress",
      cfg: { blogid: "blog-1" },
    },
    categories: [],
    ...props,
  }
  const wrapper = mount(MultiCategories, { props: mountProps as any })
  wrappers.push(wrapper)
  return wrapper
}

const treeSelectOf = (wrapper: VueWrapper) => wrapper.findComponent({ name: "ElTreeSelect" })

const syncedNamesHistory = (wrapper: VueWrapper): string[][] => {
  const events = wrapper.emitted("emitSyncMultiCates") as Array<[string[]]> | undefined
  return events ? events.map((params) => params[0]) : []
}

const lastSyncedNames = (wrapper: VueWrapper): string[] | undefined => {
  const history = syncedNamesHistory(wrapper)
  return history[history.length - 1]
}

const findTreeNodeByLabel = (label: string): HTMLElement | undefined => {
  const nodes = Array.from(document.body.querySelectorAll<HTMLElement>(".el-tree-node"))
  return nodes.find((node) => {
    const ownItem = node.querySelector(".el-tree-node__content .el-select-dropdown__item")
    return ownItem?.textContent?.trim() === label
  })
}

const clickTreeCheckbox = async (label: string) => {
  const node = findTreeNodeByLabel(label)
  expect(node, `未找到分类节点：${label}`).toBeTruthy()
  const checkbox = node!.querySelector<HTMLInputElement>("input.el-checkbox__original")
  expect(checkbox, `未找到分类节点的勾选框：${label}`).toBeTruthy()
  checkbox!.click()
  await flushAll()
}

const findTagByLabel = (wrapper: VueWrapper, label: string) => {
  return wrapper.findAll(".el-select__selection .el-tag").find((tag) => tag.text().trim() === label)
}

const clickRemoveTag = async (wrapper: VueWrapper, label: string) => {
  const tag = findTagByLabel(wrapper, label)
  expect(tag, `未找到标签：${label}`).toBeTruthy()
  const closeButton = tag!.find(".el-tag__close")
  expect(closeButton.exists()).toBe(true)
  await closeButton.trigger("click")
  await flushAll()
}

const selectedTagLabels = (wrapper: VueWrapper): string[] => {
  return wrapper.findAll(".el-select__selection .el-tag").map((tag) => tag.text().trim())
}

beforeEach(() => {
  mockGetAdaptor.mockReset()
})

afterEach(() => {
  while (wrappers.length > 0) {
    const wrapper = wrappers.pop()
    try {
      wrapper?.unmount()
    } catch {
      // 忽略卸载异常，继续清理其余实例
    }
  }
  document.body.innerHTML = ""
})

describe("MultiCategories", () => {
  it("渲染远程多级分类树，并把已保存名称回显为对应节点 value", async () => {
    const getCategories = mockRemoteAdaptor()
    const wrapper = mountMultiCategories({ categories: ["前端"] })
    await flushAll()

    expect(getCategories).toHaveBeenCalledTimes(1)
    const treeSelect = treeSelectOf(wrapper)
    expect(treeSelect.exists()).toBe(true)
    expect(treeSelect.props("data")).toEqual([
      {
        value: "1",
        label: "技术",
        children: [
          { value: "2", label: "前端", children: [] },
          { value: "3", label: "后端", children: [] },
        ],
      },
      { value: "4", label: "生活", children: [] },
    ])
    // v-model 内部使用唯一节点 value，对外回传名称
    expect(treeSelect.props("modelValue")).toEqual(["2"])
    expect(treeSelect.props("props")).toEqual({ value: "value", label: "label", children: "children" })
    expect(treeSelect.props("nodeKey")).toBe("value")
    expect(treeSelect.props("multiple")).toBe(true)
    expect(treeSelect.props("showCheckbox")).toBe(true)
    expect(treeSelect.props("checkStrictly")).toBe(true)
    expect(treeSelect.props("checkOnClickNode")).toBe(true)
    expect(treeSelect.props("renderAfterExpand")).toBe(false)
    expect(treeSelect.props("filterable")).toBe(true)
    expect(treeSelect.props("allowCreate")).toBe(true)

    // 下拉树真实渲染层级：前端是技术的子节点
    const parentNode = findTreeNodeByLabel("技术")
    expect(parentNode).toBeTruthy()
    const childNode = parentNode!.querySelector<HTMLElement>(
      ".el-tree-node__children .el-tree-node[data-key='2']"
    )
    expect(childNode).toBeTruthy()
    expect(childNode!.querySelector(".el-select-dropdown__item")?.textContent?.trim()).toBe("前端")

    // 已保存名称回显为选中标签与勾选状态
    expect(selectedTagLabels(wrapper)).toEqual(["前端"])
    expect(childNode!.classList.contains("is-checked")).toBe(true)
    expect(syncedNamesHistory(wrapper)).toEqual([["前端"]])
    // v-model:categories 同步的也是名称数组
    const updateCategoriesEvents = wrapper.emitted("update:categories") as Array<[string[]]> | undefined
    expect(updateCategoriesEvents?.map((params) => params[0])).toEqual([["前端"]])
  })

  it("勾选父/子分类时按实际勾选名称回传，check-strictly 不联动勾选子分类且事件幂等", async () => {
    mockRemoteAdaptor()
    const wrapper = mountMultiCategories({ categories: ["前端"] })
    await flushAll()

    const initialCount = syncedNamesHistory(wrapper).length

    // 勾选父分类「技术」：只选中父节点本身，不强制勾选子分类
    await clickTreeCheckbox("技术")
    const treeSelect = treeSelectOf(wrapper)
    expect(treeSelect.props("modelValue")).toEqual(["1", "2"])
    expect(lastSyncedNames(wrapper)).toEqual(["技术", "前端"])
    expect(syncedNamesHistory(wrapper).length).toBe(initialCount + 1)
    // 子节点「后端」未被联动勾选
    expect(findTreeNodeByLabel("后端")!.classList.contains("is-checked")).toBe(false)

    // 取消勾选子分类「前端」：仅保留父分类
    await clickTreeCheckbox("前端")
    expect(treeSelect.props("modelValue")).toEqual(["1"])
    expect(lastSyncedNames(wrapper)).toEqual(["技术"])
    expect(syncedNamesHistory(wrapper).length).toBe(initialCount + 2)

    // 取消勾选父分类「技术」
    await clickTreeCheckbox("技术")
    expect(treeSelect.props("modelValue")).toEqual([])
    expect(lastSyncedNames(wrapper)).toEqual([])
    expect(syncedNamesHistory(wrapper).length).toBe(initialCount + 3)
  })

  it("仅勾选父分类时只回传父分类名称（不包含任何子分类）", async () => {
    mockRemoteAdaptor()
    const wrapper = mountMultiCategories()
    await flushAll()

    await clickTreeCheckbox("技术")
    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["1"])
    expect(lastSyncedNames(wrapper)).toEqual(["技术"])
    expect(selectedTagLabels(wrapper)).toEqual(["技术"])
  })

  it("移除标签后按剩余选中项回传名称，且只触发一次同步", async () => {
    mockRemoteAdaptor()
    const wrapper = mountMultiCategories({ categories: ["技术", "前端"] })
    await flushAll()

    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["1", "2"])
    expect(lastSyncedNames(wrapper)).toEqual(["技术", "前端"])
    const beforeRemoveCount = syncedNamesHistory(wrapper).length

    await clickRemoveTag(wrapper, "技术")

    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["2"])
    expect(lastSyncedNames(wrapper)).toEqual(["前端"])
    expect(selectedTagLabels(wrapper)).toEqual(["前端"])
    expect(syncedNamesHistory(wrapper).length).toBe(beforeRemoveCount + 1)
    expect(findTreeNodeByLabel("技术")!.classList.contains("is-checked")).toBe(false)
  })

  it("allow-create 新建自定义分类名称原样保留，并与树节点选中值共存", async () => {
    mockRemoteAdaptor()
    const wrapper = mountMultiCategories({ categories: ["前端"] })
    await flushAll()

    const input = wrapper.find("input.el-select__input")
    await input.setValue("新分类")
    await flushAll()

    const createdOption = Array.from(
      document.body.querySelectorAll<HTMLElement>(".el-select-dropdown__item")
    ).find((item) => item.textContent?.trim() === "新分类")
    expect(createdOption).toBeTruthy()
    createdOption!.click()
    await flushAll()

    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["2", "新分类"])
    expect(lastSyncedNames(wrapper)).toEqual(["前端", "新分类"])
    expect(selectedTagLabels(wrapper)).toEqual(["前端", "新分类"])

    // 新建名称参与后续勾选时，名称映射与回传保持稳定
    await clickTreeCheckbox("技术")
    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["新分类", "1", "2"])
    expect(lastSyncedNames(wrapper)).toEqual(["新分类", "技术", "前端"])

    // 移除新建名称标签后仍能正确回传节点名称
    await clickRemoveTag(wrapper, "新分类")
    expect(lastSyncedNames(wrapper)).toEqual(["技术", "前端"])
  })

  it("已保存的历史未知分类名称（不在远程分类树中）原样保留并回显", async () => {
    mockRemoteAdaptor()
    const wrapper = mountMultiCategories({ categories: ["历史分类", "前端"] })
    await flushAll()

    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["历史分类", "2"])
    expect(selectedTagLabels(wrapper)).toEqual(["历史分类", "前端"])
    expect(syncedNamesHistory(wrapper)).toEqual([["历史分类", "前端"]])

    await clickTreeCheckbox("技术")
    expect(lastSyncedNames(wrapper)).toEqual(["历史分类", "技术", "前端"])
    expect(selectedTagLabels(wrapper)).toEqual(["历史分类", "技术", "前端"])
  })

  it("远程分类列表为空时回退为已保存分类名称并保持同步", async () => {
    const getCategories = mockRemoteAdaptor([])
    const wrapper = mountMultiCategories({ categories: ["A", "B"] })
    await flushAll()

    expect(getCategories).toHaveBeenCalledTimes(1)
    expect(treeSelectOf(wrapper).props("data")).toEqual([
      { value: "A", label: "A", children: [] },
      { value: "B", label: "B", children: [] },
    ])
    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["A", "B"])
    expect(selectedTagLabels(wrapper)).toEqual(["A", "B"])
    expect(syncedNamesHistory(wrapper)).toEqual([["A", "B"]])
  })

  it("远程分类列表为空且没有已保存分类时不渲染节点、不主动同步", async () => {
    mockRemoteAdaptor([])
    const wrapper = mountMultiCategories({
      categoryConfig: { cateEnabled: true, readonlyMode: false, apiType: "wordpressRest_Wordpress", cfg: {} },
      categories: [],
    })
    await flushAll()

    expect(treeSelectOf(wrapper).props("data")).toEqual([])
    expect(wrapper.emitted("emitSyncMultiCates")).toBeUndefined()
  })

  it("无远程分类（本地模式）时按已有名称平铺展示，不请求适配器", async () => {
    const wrapper = mountMultiCategories({
      categoryConfig: { cateEnabled: true, readonlyMode: false, apiType: "", cfg: {} },
      categories: ["技术", "前端"],
    })
    await flushAll()

    expect(mockGetAdaptor).not.toHaveBeenCalled()
    expect(treeSelectOf(wrapper).props("data")).toEqual([
      { value: "技术", label: "技术", children: [] },
      { value: "前端", label: "前端", children: [] },
    ])
    expect(treeSelectOf(wrapper).props("modelValue")).toEqual(["技术", "前端"])
    expect(selectedTagLabels(wrapper)).toEqual(["技术", "前端"])
    expect(wrapper.emitted("emitSyncMultiCates")).toBeUndefined()

    const beforeCount = syncedNamesHistory(wrapper).length
    await clickRemoveTag(wrapper, "技术")
    expect(lastSyncedNames(wrapper)).toEqual(["前端"])
    expect(syncedNamesHistory(wrapper).length).toBe(beforeCount + 1)
  })

  it("readonlyMode 时禁用选择器并隐藏标签关闭按钮", async () => {
    mockRemoteAdaptor()
    const wrapper = mountMultiCategories({
      categoryConfig: {
        cateEnabled: true,
        readonlyMode: true,
        apiType: "wordpressRest_Wordpress",
        cfg: {},
      },
      categories: ["前端"],
    })
    await flushAll()

    const treeSelect = treeSelectOf(wrapper)
    expect(treeSelect.props("disabled")).toBe(true)
    expect(selectedTagLabels(wrapper)).toEqual(["前端"])
    expect(wrapper.find(".el-tag__close").exists()).toBe(false)
  })

  it("cateEnabled 为 false 时不渲染组件也不加载分类", async () => {
    mockRemoteAdaptor()
    const wrapper = mountMultiCategories({
      categoryConfig: { cateEnabled: false, readonlyMode: false, apiType: "wordpressRest_Wordpress", cfg: {} },
      categories: ["前端"],
    })
    await flushAll()

    expect(wrapper.find(".multi-categories").exists()).toBe(false)
    expect(wrapper.findComponent({ name: "ElTreeSelect" }).exists()).toBe(false)
    expect(mockGetAdaptor).not.toHaveBeenCalled()
    expect(wrapper.emitted("emitSyncMultiCates")).toBeUndefined()
  })
})
