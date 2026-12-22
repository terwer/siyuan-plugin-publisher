/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import type { CategoryInfo } from "zhi-blog-api"

/**
 * 分类树节点（字段名与 el-tree-select 默认的 value / label / children 对齐）
 */
export interface CategoryTreeNode {
  /** 节点唯一值：优先使用 categoryId，缺失或重复时使用稳定兜底值 */
  value: string
  /** 节点显示名称 */
  label: string
  /** 子分类节点，保持输入顺序 */
  children: CategoryTreeNode[]
}

export interface CategoryTreeResult {
  /** 多级分类树；根节点与同级子节点均保持输入顺序 */
  tree: CategoryTreeNode[]
  /** 节点 value → 分类名称（用于把选中值回传为名称数组） */
  valueToName: Map<string, string>
  /** 分类名称 → 对应节点 value 列表（按树遍历顺序，用于已保存名称回显） */
  nameToValues: Map<string, string[]>
}

/** 表示根节点的 parentId（空值、0、-1 均视为无父级） */
const ROOT_PARENT_IDS = new Set(["", "0", "-1"])
const FALLBACK_VALUE_PREFIX = "__category_node_"

const normalizeId = (value: unknown): string => {
  if (value === undefined || value === null) {
    return ""
  }
  return String(value).trim()
}

/**
 * 为每个分类分配唯一节点 value：
 * 1. 先按输入顺序保留非空且不重复的 categoryId；
 * 2. 缺失或重复 categoryId 的节点使用基于下标的稳定兜底值，并避开已占用的值。
 */
const resolveNodeValues = (categories: CategoryInfo[]): string[] => {
  const normalizedIds = categories.map((item) => normalizeId(item?.categoryId))
  const values: Array<string | undefined> = new Array(categories.length).fill(undefined)
  const used = new Set<string>()

  categories.forEach((_, index) => {
    const id = normalizedIds[index]
    if (id && !used.has(id)) {
      values[index] = id
      used.add(id)
    }
  })

  categories.forEach((_, index) => {
    if (values[index] !== undefined) return
    let candidate = `${FALLBACK_VALUE_PREFIX}${index}`
    let suffix = 1
    while (used.has(candidate)) {
      candidate = `${FALLBACK_VALUE_PREFIX}${index}_${suffix++}`
    }
    values[index] = candidate
    used.add(candidate)
  })

  return values as string[]
}

/**
 * 解析每个节点的父节点下标（-1 表示根节点）。
 * parentId 为空 / "0" / "-1"、父节点不存在、自引用都直接归为根节点。
 */
const resolveParentIndexes = (categories: CategoryInfo[], values: string[]): number[] => {
  const valueToIndex = new Map<string, number>()
  values.forEach((value, index) => {
    valueToIndex.set(value, index)
  })

  return categories.map((item, index) => {
    const parentRaw = normalizeId(item?.parentId)
    if (ROOT_PARENT_IDS.has(parentRaw)) {
      return -1
    }
    const ownId = normalizeId(item?.categoryId)
    if (ownId !== "" && parentRaw === ownId) {
      return -1
    }
    const parentIndex = valueToIndex.get(parentRaw)
    if (parentIndex === undefined || parentIndex === index) {
      return -1
    }
    return parentIndex
  })
}

/**
 * 检测并打断环：环上的节点统一提升为根节点，环前的普通链保持不变。
 * 例如 A→B→C→B 时，B、C 变为根节点，A 仍挂在 B 下。
 */
const breakParentCycles = (parentIndexes: number[]): void => {
  const resolved = new Array<boolean>(parentIndexes.length).fill(false)

  for (let start = 0; start < parentIndexes.length; start++) {
    if (resolved[start]) continue
    const path: number[] = []
    const position = new Map<number, number>()
    let current = start
    while (current !== -1 && !resolved[current] && !position.has(current)) {
      position.set(current, path.length)
      path.push(current)
      current = parentIndexes[current]
    }

    if (current !== -1 && !resolved[current]) {
      const cycleStart = position.get(current)
      if (cycleStart !== undefined) {
        for (let index = cycleStart; index < path.length; index++) {
          parentIndexes[path[index]] = -1
        }
      }
    }

    path.forEach((index) => {
      resolved[index] = true
    })
  }
}

/**
 * 把平台返回的平铺分类列表构建为多级分类树。
 *
 * - 不丢分类：孤儿节点、成环节点、自引用节点都会落到根节点。
 * - 不死循环：任何 parent 链上的环都会被打断。
 * - 保序：根节点与同级子节点均按输入顺序排列。
 */
export const buildCategoryTree = (categories: CategoryInfo[]): CategoryTreeResult => {
  const list = Array.isArray(categories) ? categories.filter((item): item is CategoryInfo => item != null) : []
  const values = resolveNodeValues(list)
  const parentIndexes = resolveParentIndexes(list, values)
  breakParentCycles(parentIndexes)

  const nodes: CategoryTreeNode[] = list.map((item, index) => ({
    value: values[index],
    label: String(item?.categoryName ?? ""),
    children: [],
  }))

  const tree: CategoryTreeNode[] = []
  nodes.forEach((node, index) => {
    const parentIndex = parentIndexes[index]
    if (parentIndex < 0) {
      tree.push(node)
    } else {
      nodes[parentIndex].children.push(node)
    }
  })

  const valueToName = new Map<string, string>()
  const nameToValues = new Map<string, string[]>()
  const collect = (treeNodes: CategoryTreeNode[]) => {
    treeNodes.forEach((node) => {
      valueToName.set(node.value, node.label)
      const valuesByName = nameToValues.get(node.label) ?? []
      valuesByName.push(node.value)
      nameToValues.set(node.label, valuesByName)
      if (node.children.length > 0) {
        collect(node.children)
      }
    })
  }
  collect(tree)

  return { tree, valueToName, nameToValues }
}

/**
 * 名称数组 → 节点 value 数组（用于已保存分类回显）。
 * 能匹配到树节点的名称转换为对应节点 value（同名多节点取树顺序中的第一个），
 * 匹配不到的名称（如历史未知分类或 allow-create 新建名称）原样保留。
 */
export const resolveCategoryValues = (names: string[] | undefined, result: CategoryTreeResult): string[] => {
  const values: string[] = []
  const seen = new Set<string>()
  const list = Array.isArray(names) ? names : []

  list.forEach((name) => {
    const rawName = name === undefined || name === null ? "" : String(name)
    const matchedValue = result.nameToValues.get(rawName)?.[0]
    const value = matchedValue ?? rawName
    if (!seen.has(value)) {
      seen.add(value)
      values.push(value)
    }
  })

  return values
}

/**
 * 节点 value 数组 → 名称数组（用于对外回传 categories）。
 * 树节点 value 转换为分类名称，不在树中的值（如 allow-create 新建名称）原样保留；按首次出现顺序去重。
 */
export const resolveCategoryNames = (values: string[] | undefined, result: CategoryTreeResult): string[] => {
  const names: string[] = []
  const seen = new Set<string>()
  const list = Array.isArray(values) ? values : []

  list.forEach((value) => {
    const rawValue = value === undefined || value === null ? "" : String(value)
    const name = result.valueToName.get(rawValue) ?? rawValue
    if (!seen.has(name)) {
      seen.add(name)
      names.push(name)
    }
  })

  return names
}
