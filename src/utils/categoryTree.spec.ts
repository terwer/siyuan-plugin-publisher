/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import type { CategoryInfo } from "zhi-blog-api"
import {
  buildCategoryTree,
  resolveCategoryNames,
  resolveCategoryValues,
  type CategoryTreeNode,
} from "~/src/utils/categoryTree.ts"

const makeCate = (categoryId: string | undefined, categoryName: string, parentId?: string): CategoryInfo =>
  ({
    categoryId,
    categoryName,
    parentId,
  }) as CategoryInfo

const simplify = (nodes: CategoryTreeNode[]): any[] =>
  nodes.map((node) => ({
    value: node.value,
    label: node.label,
    children: simplify(node.children),
  }))

const collectAllNodes = (nodes: CategoryTreeNode[], collected: CategoryTreeNode[] = []): CategoryTreeNode[] => {
  nodes.forEach((node) => {
    collected.push(node)
    collectAllNodes(node.children, collected)
  })
  return collected
}

describe("categoryTree", () => {
  it("构建平铺分类（parentId 为 0 或空）", () => {
    const result = buildCategoryTree([
      makeCate("1", "技术", "0"),
      makeCate("2", "生活", "0"),
      makeCate("3", "随笔", ""),
    ])

    expect(simplify(result.tree)).toEqual([
      { value: "1", label: "技术", children: [] },
      { value: "2", label: "生活", children: [] },
      { value: "3", label: "随笔", children: [] },
    ])
    expect(result.valueToName.get("1")).toBe("技术")
    expect(result.nameToValues.get("技术")).toEqual(["1"])
  })

  it("构建多级嵌套分类并保留任意深度", () => {
    const result = buildCategoryTree([
      makeCate("1", "技术", "0"),
      makeCate("2", "前端", "1"),
      makeCate("3", "Vue", "2"),
      makeCate("4", "后端", "1"),
      makeCate("5", "生活", "-1"),
    ])

    expect(simplify(result.tree)).toEqual([
      {
        value: "1",
        label: "技术",
        children: [
          {
            value: "2",
            label: "前端",
            children: [{ value: "3", label: "Vue", children: [] }],
          },
          { value: "4", label: "后端", children: [] },
        ],
      },
      { value: "5", label: "生活", children: [] },
    ])
  })

  it("支持多个根节点，并保持根节点与同级子节点的输入顺序", () => {
    const result = buildCategoryTree([
      makeCate("b2", "B-2", "b1"),
      makeCate("a1", "A", "0"),
      makeCate("b1", "B", "0"),
      makeCate("a2", "A-2", "a1"),
      makeCate("b3", "B-3", "b1"),
      makeCate("c1", "C", "-1"),
    ])

    expect(result.tree.map((node) => node.value)).toEqual(["a1", "b1", "c1"])
    expect(result.tree[0].children.map((node) => node.value)).toEqual(["a2"])
    // 子节点先于父节点出现在输入中也不影响挂载顺序
    expect(result.tree[1].children.map((node) => node.value)).toEqual(["b2", "b3"])
  })

  it("父节点不存在的孤儿分类作为根节点保留", () => {
    const result = buildCategoryTree([
      makeCate("1", "孤儿", "999"),
      makeCate("2", "正常", "0"),
      makeCate("3", "孤儿的孩子", "1"),
    ])

    expect(simplify(result.tree)).toEqual([
      {
        value: "1",
        label: "孤儿",
        children: [{ value: "3", label: "孤儿的孩子", children: [] }],
      },
      { value: "2", label: "正常", children: [] },
    ])
  })

  it("parentId 缺失、undefined、null 均作为根节点", () => {
    const result = buildCategoryTree([
      makeCate("1", "缺失", undefined),
      makeCate("2", "null", null as unknown as string),
      makeCate("3", "空串", ""),
      makeCate("4", "零", "0"),
      makeCate("5", "负一", "-1"),
    ])

    expect(result.tree.map((node) => node.value)).toEqual(["1", "2", "3", "4", "5"])
    expect(collectAllNodes(result.tree)).toHaveLength(5)
  })

  it("自引用节点作为根节点且不会死循环", () => {
    const result = buildCategoryTree([
      makeCate("1", "自引用", "1"),
      makeCate("2", "子节点", "1"),
      makeCate("3", "正常", "0"),
    ])

    expect(simplify(result.tree)).toEqual([
      {
        value: "1",
        label: "自引用",
        children: [{ value: "2", label: "子节点", children: [] }],
      },
      { value: "3", label: "正常", children: [] },
    ])
  })

  it("互相引用成环时打断环，不丢分类也不死循环", () => {
    const result = buildCategoryTree([
      makeCate("1", "A", "2"),
      makeCate("2", "B", "1"),
      makeCate("3", "C", "0"),
      makeCate("4", "D", "1"),
    ])

    // A、B 均在环上，提升为根节点；D 挂到未成环的父节点 A 下
    expect(simplify(result.tree)).toEqual([
      {
        value: "1",
        label: "A",
        children: [{ value: "4", label: "D", children: [] }],
      },
      { value: "2", label: "B", children: [] },
      { value: "3", label: "C", children: [] },
    ])
    expect(collectAllNodes(result.tree)).toHaveLength(4)
  })

  it("长链尾部成环时仅打断环中节点，环前的链保持父子关系", () => {
    const result = buildCategoryTree([
      makeCate("1", "A", "2"),
      makeCate("2", "B", "3"),
      makeCate("3", "C", "2"),
      makeCate("4", "D", "0"),
    ])

    // B、C 成环成为根节点，A 仍挂在 B 下
    expect(simplify(result.tree)).toEqual([
      {
        value: "2",
        label: "B",
        children: [{ value: "1", label: "A", children: [] }],
      },
      { value: "3", label: "C", children: [] },
      { value: "4", label: "D", children: [] },
    ])
    expect(collectAllNodes(result.tree)).toHaveLength(4)
  })

  it("categoryId 缺失、空白或重复时生成唯一且稳定的兜底 value", () => {
    const input = [
      makeCate("1", "同名-1", "0"),
      makeCate("1", "同名-2", "0"),
      makeCate("", "空 ID", "0"),
      makeCate(undefined, "缺失 ID", "0"),
      makeCate("  ", "空白 ID", "0"),
      makeCate("2", "正常-1", "1"),
      makeCate("2", "正常-2", "1"),
    ]

    const first = buildCategoryTree(input)
    const second = buildCategoryTree(input)

    const allNodes = collectAllNodes(first.tree)
    expect(allNodes).toHaveLength(input.length)
    const values = allNodes.map((node) => node.value)
    expect(new Set(values).size).toBe(input.length)

    const valueByLabel = new Map(allNodes.map((node) => [node.label, node.value]))
    // 首个真实 categoryId 保持原值
    expect(valueByLabel.get("同名-1")).toBe("1")
    expect(valueByLabel.get("正常-1")).toBe("2")
    // 重复、缺失、空白值使用稳定兜底，且两次构建结果一致
    for (const label of ["同名-2", "空 ID", "缺失 ID", "空白 ID", "正常-2"]) {
      expect(valueByLabel.get(label)?.startsWith("__category_node_")).toBe(true)
    }
    expect(values).toEqual(collectAllNodes(second.tree).map((node) => node.value))

    // 根节点保持输入顺序；重复 id 的节点仍能按 parentId 挂到第一个占用该 id 的节点下
    expect(first.tree.map((node) => node.label)).toEqual(["同名-1", "同名-2", "空 ID", "缺失 ID", "空白 ID"])
    expect(first.tree[0].children.map((node) => node.label)).toEqual(["正常-1", "正常-2"])
    // 兜底值不能直接用 categoryName，同名节点必须拥有不同的 value
    expect(valueByLabel.get("同名-1")).not.toBe(valueByLabel.get("同名-2"))
  })

  it("同名不同节点各自保留唯一 value，并能按名称映射回节点列表", () => {
    const result = buildCategoryTree([
      makeCate("10", "技术", "0"),
      makeCate("20", "技术", "0"),
      makeCate("30", "前端", "10"),
    ])

    expect(result.tree.map((node) => node.value)).toEqual(["10", "20"])
    expect(result.tree[0].children.map((node) => node.value)).toEqual(["30"])
    expect(result.nameToValues.get("技术")).toEqual(["10", "20"])
    expect(result.nameToValues.get("前端")).toEqual(["30"])
    expect(result.valueToName.get("20")).toBe("技术")
  })

  it("允许 categoryId 与 parentId 为数值类型（运行时兼容）", () => {
    const result = buildCategoryTree([
      { categoryId: 1, categoryName: "父", parentId: 0 } as unknown as CategoryInfo,
      { categoryId: 2, categoryName: "子", parentId: 1 } as unknown as CategoryInfo,
    ])

    expect(simplify(result.tree)).toEqual([
      {
        value: "1",
        label: "父",
        children: [{ value: "2", label: "子", children: [] }],
      },
    ])
  })

  it("空列表返回空树与空映射", () => {
    const result = buildCategoryTree([])
    expect(result.tree).toEqual([])
    expect(result.valueToName.size).toBe(0)
    expect(result.nameToValues.size).toBe(0)
    expect(resolveCategoryValues(undefined, result)).toEqual([])
    expect(resolveCategoryNames(undefined, result)).toEqual([])
  })

  it("resolveCategoryValues 将已保存名称映射为节点 value，未知名称原样保留并去重", () => {
    const result = buildCategoryTree([
      makeCate("10", "技术", "0"),
      makeCate("20", "前端", "10"),
    ])

    expect(resolveCategoryValues(["前端", "未知分类", "技术", "技术", "前端"], result)).toEqual([
      "20",
      "未知分类",
      "10",
    ])
  })

  it("resolveCategoryNames 将节点 value 映射为名称，未知 value（新建名称）原样保留并去重", () => {
    const result = buildCategoryTree([
      makeCate("10", "技术", "0"),
      makeCate("20", "前端", "10"),
      makeCate("30", "技术", "0"),
    ])

    expect(resolveCategoryNames(["20", "技术新建", "10", "30", "20", "技术新建"], result)).toEqual([
      "前端",
      "技术新建",
      "技术",
    ])
  })
})
