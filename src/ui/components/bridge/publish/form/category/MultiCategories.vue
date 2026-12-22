<!--
  -            GNU GENERAL PUBLIC LICENSE
  -               Version 3, 29 June 2007
  -
  -  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
  -  Everyone is permitted to copy and distribute verbatim copies
  -  of this license document, but changing it is not allowed.
  -->

<script setup lang="ts">
import { IMultiCategoriesConfig } from "~/src/types/ICategoryConfig.ts"
import { onMounted, reactive } from "vue"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import { CategoryInfo } from "zhi-blog-api"
import { StrUtil } from "zhi-common"
import Adaptors from "~/src/adaptors"
import {
  buildCategoryTree,
  type CategoryTreeResult,
  type CategoryTreeNode,
  resolveCategoryNames,
  resolveCategoryValues,
} from "~/src/utils/categoryTree.ts"

const { t } = useAppI18n()

const props = defineProps({
  categoryConfig: {
    type: Object as () => IMultiCategoriesConfig,
    default: {},
  },
  categories: {
    type: Array,
    default: <string[]>[],
  },
})

// 组件内部 v-model 使用节点唯一 value；对外 categories 始终是分类名称数组
const formData = reactive({
  categoryConfig: props.categoryConfig,
  categories: <string[]>(Array.isArray(props.categories) ? [...props.categories] : []),
  useRemoteData: !StrUtil.isEmptyString(props.categoryConfig.apiType),
  cate: {
    categorySelected: <string[]>[],
    categoryList: <CategoryTreeNode[]>[],
  },
})

// emits
const emit = defineEmits(["emitSyncMultiCates", "update:categories"])

// el-tree-select 的节点字段映射（树节点已按 value / label / children 构建）
const treeSelectProps = {
  value: "value",
  label: "label",
  children: "children",
}

let treeResult: CategoryTreeResult = buildCategoryTree([])
let lastEmittedNames: string[] | null = null

const isSameNameList = (left: string[], right: string[]): boolean => {
  if (left.length !== right.length) {
    return false
  }
  return left.every((item, index) => item === right[index])
}

/**
 * 把内部选中的节点 value 映射回分类名称对外同步。
 * 重复触发（check / change / remove-tag）时，只要名称数组没有变化就不重复 emit。
 */
const syncSelectionNames = (force = false): string[] => {
  const names = resolveCategoryNames(formData.cate.categorySelected, treeResult)
  if (!force && lastEmittedNames !== null && isSameNameList(lastEmittedNames, names)) {
    return names
  }
  lastEmittedNames = [...names]
  formData.categories = names
  emit("update:categories", names)
  emit("emitSyncMultiCates", names)
  return names
}

const applyCategoryTree = (categoryInfoList: CategoryInfo[], savedNames: string[]) => {
  treeResult = buildCategoryTree(categoryInfoList)
  formData.cate.categoryList = treeResult.tree
  formData.cate.categorySelected = resolveCategoryValues(savedNames, treeResult)
}

// methods
const handleCatNodeClick = (event: any, data: any[], node: any, nodeItem: any) => {
  // console.log("data=>", data)
  // console.log("node=>", node)
}

const handleCatNodeCheck = (_data: any[], _status: any) => {
  // el-tree-select 会先通过 v-model 同步勾选结果；@check 的 checkedKeys 只包含树内节点，
  // 不含 allow-create 缓存的未知值，因此统一以 v-model 的 categorySelected 做映射
  syncSelectionNames()
}

const handleRemoveTag = (val: string) => {
  const selected = formData.cate.categorySelected
  if (selected.includes(val)) {
    // 某些触发顺序下 v-model 尚未移除该值，这里兜底移除
    formData.cate.categorySelected = selected.filter((item) => item !== val)
  }
  syncSelectionNames()
}

const onCatChange = (val: string | string[]) => {
  const nextSelected = Array.isArray(val)
    ? val.map((item) => String(item))
    : val === undefined || val === null
      ? []
      : [String(val)]
  formData.cate.categorySelected = nextSelected
  syncSelectionNames()
}

const toCategoryInfoByName = (name: string, withDescription = false): CategoryInfo => {
  const categoryInfo = new CategoryInfo()
  categoryInfo.categoryId = name
  categoryInfo.categoryName = name
  if (withDescription) {
    categoryInfo.description = name
    categoryInfo.categoryDescription = name
  }
  return categoryInfo
}

const initPage = async () => {
  if (!formData.categoryConfig.cateEnabled) {
    return
  }

  const savedNames = Array.isArray(formData.categories) ? formData.categories : []

  if (formData.useRemoteData) {
    // 获取远程分类列表
    const cfg = formData.categoryConfig.cfg
    const api = await Adaptors.getAdaptor(formData.categoryConfig.apiType, cfg)
    const remoteCategories = await api.getCategories()
    let categoryInfoList: CategoryInfo[] = Array.isArray(remoteCategories) ? remoteCategories : []

    // 未提供分类列表的，读取选择的
    if (categoryInfoList.length === 0 && savedNames.length > 0) {
      categoryInfoList = savedNames.map((name) => toCategoryInfoByName(name))
    }

    if (categoryInfoList.length > 0) {
      applyCategoryTree(categoryInfoList, savedNames)
      // 先读取保存的，否则使用默认；初始化时同步一次分类
      syncSelectionNames(true)
    }
    return
  }

  // 无远程分类时直接读取已有分类（按名称平铺为树节点）
  if (savedNames.length > 0) {
    const categoryInfoList = savedNames.map((name) => toCategoryInfoByName(name, true))
    applyCategoryTree(categoryInfoList, savedNames)
  }
}

onMounted(async () => {
  await initPage()
})
</script>

<template>
  <div class="multi-categories" v-if="formData.categoryConfig.cateEnabled">
    <el-form-item :label="t('main.cat')">
      <el-tree-select
        style="width: 100%"
        v-model="formData.cate.categorySelected"
        :data="formData.cate.categoryList"
        :props="treeSelectProps"
        node-key="value"
        filterable
        allow-create
        multiple
        check-strictly
        :check-on-click-node="true"
        :render-after-expand="false"
        show-checkbox
        :placeholder="t('main.cat.select')"
        :empty-text="t('main.cat.empty')"
        :no-data-text="t('main.cat.empty')"
        :disabled="formData.categoryConfig.readonlyMode"
        @node-click="handleCatNodeClick"
        @check="handleCatNodeCheck"
        @remove-tag="handleRemoveTag"
        @change="onCatChange"
      />
    </el-form-item>
  </div>
</template>

<style lang="stylus" scoped>
.multi-categories
  :deep(.el-tag.el-tag--info)
    --el-tag-bg-color var(--el-color-primary-light-9)
    --el-tag-border-color var(--el-color-primary-light-8)
    --el-tag-hover-color var(--el-color-primary)
    --el-tag-text-color var(--el-color-primary)
    background-color var(--el-tag-bg-color)
    border-color var(--el-tag-border-color)
    color var(--el-tag-text-color)
    display inline-flex
    justify-content center
    align-items center
    vertical-align middle
    height 24px
    padding 0 9px
    font-size var(--el-tag-font-size)
    line-height 1
    border-width 1px
    border-style solid
    border-radius var(--el-tag-border-radius)
    box-sizing border-box
    white-space nowrap
    --el-icon-size 14px
</style>
