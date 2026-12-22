<!--
  -            GNU GENERAL PUBLIC LICENSE
  -               Version 3, 29 June 2007
  -
  -  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
  -  Everyone is permitted to copy and distribute verbatim copies
  -  of this license document, but changing it is not allowed.
  -->

<script lang="ts" setup>
import CommonBlogSetting from "~/src/ui/components/bridge/set/publish/singleplatform/base/CommonBlogSetting.vue"
import FieldGuide from "~/src/ui/components/bridge/common/help/FieldGuide.vue"
import { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import { WordpressPlaceholder } from "~/src/adaptors/api/wordpress/wordpressPlaceholder.ts"
import { useWordpressApi } from "~/src/adaptors/api/wordpress/useWordpressApi.ts"
import WordpressUtils, { type WordpressApiMode } from "~/src/adaptors/api/wordpress/wordpressUtils.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"

const props = defineProps({
  apiType: {
    type: String,
    default: "",
  },
})

const emit = defineEmits(["validated", "saved"])

const { t } = useAppI18n()
const { cfg } = await useWordpressApi(props.apiType)
const wpCfg = cfg as WordpressConfig

const normalizeApiMode = (mode?: string): WordpressApiMode => {
  return mode === "xmlrpc" ? "xmlrpc" : "rest"
}

const createPlaceholder = (mode: WordpressApiMode): WordpressPlaceholder => {
  const placeholder = new WordpressPlaceholder()
  placeholder.homePlaceholder = t("setting.wordpress.home.tip")
  placeholder.usernamePlaceholder = t("setting.wordpress.username.tip")
  placeholder.passwordPlaceholder = t(
    mode === "xmlrpc" ? "setting.wordpress.password.xmlrpc.tip" : "setting.wordpress.password.rest.tip"
  )
  placeholder.apiUrlPlaceholder = t(
    mode === "xmlrpc" ? "setting.wordpress.apiUrl.xmlrpc.tip" : "setting.wordpress.apiUrl.rest.tip"
  )
  placeholder.previewUrlPlaceholder = t("setting.wordpress.previewUrl.tip")
  return placeholder
}

const applyApiModeState = (cfg: WordpressConfig, mode: WordpressApiMode): void => {
  const normalizedMode = normalizeApiMode(mode)
  cfg.apiMode = normalizedMode
  cfg.postStatusEnabled = true
  cfg.publishTimeEnabled = normalizedMode === "rest"
  // 标签保持简洁的「密码」；应用程序密码说明由 placeholder 与模式提示承担，避免长标签挤坏配置页布局
  cfg.passwordLabel = undefined
  cfg.placeholder = createPlaceholder(normalizedMode)
}

// 初始配置按当前模式设置占位符、密码标签与能力位
applyApiModeState(wpCfg, normalizeApiMode(wpCfg.apiMode))

// 模式切换：仅在端点为空或仍为另一协议默认推导值时自动切换端点，自定义端点保持不变
const handleApiModeChange = (
  cfg: WordpressConfig,
  value: string | number | boolean | undefined
): void => {
  const mode = normalizeApiMode(value === undefined ? cfg.apiMode : String(value))
  const ensured = WordpressUtils.ensureEndpointForMode(
    { home: cfg.home, apiUrl: cfg.apiUrl, apiMode: mode },
    mode
  )
  cfg.home = ensured.home
  cfg.apiUrl = ensured.apiUrl
  applyApiModeState(cfg, ensured.apiMode)
}

// 首页变更：识别普通首页、完整 XML-RPC 与 pretty/plain REST 地址
const onHomeChange = (value: string, cfg: WordpressConfig): void => {
  const input = typeof value === "string" ? value : String(value ?? "")
  if (input.trim() === "") {
    cfg.home = ""
    cfg.apiUrl = ""
    return
  }

  const parsed = WordpressUtils.parseAddress(input, normalizeApiMode(cfg.apiMode))
  cfg.home = parsed.home
  cfg.apiUrl = parsed.apiUrl
  applyApiModeState(cfg, parsed.apiMode)
}
</script>

<template>
  <common-blog-setting
    :api-type="props.apiType"
    :cfg="wpCfg"
    @onHomeChange="onHomeChange"
    @validated="emit('validated', $event)"
    @saved="emit('saved', $event)"
  >
    <template #header="header">
      <el-form-item :label="t('setting.wordpress.apiMode.label')" required data-syp-tour="apiMode">
        <field-guide field="apiMode" inline>
          <el-radio-group
            :model-value="(header.cfg as WordpressConfig).apiMode"
            class="ml-4 api-mode-group"
            @update:model-value="
              (value: string | number | boolean) =>
                handleApiModeChange(header.cfg as WordpressConfig, value)
            "
            @change="
              (value: string | number | boolean) =>
                handleApiModeChange(header.cfg as WordpressConfig, value)
            "
          >
            <el-radio value="rest" size="small">{{ t("setting.wordpress.apiMode.rest") }}</el-radio>
            <el-radio value="xmlrpc" size="small">{{ t("setting.wordpress.apiMode.xmlrpc") }}</el-radio>
          </el-radio-group>
        </field-guide>
      </el-form-item>
    </template>
    <template #main="main">
      <div v-if="(main.cfg as WordpressConfig).apiMode === 'rest'" class="wp-auth-tip-row">
        <el-alert
          :closable="false"
          class="wp-auth-tip"
          type="info"
          :title="t('setting.wordpress.auth.rest.tip')"
        />
      </div>
    </template>
  </common-blog-setting>
</template>

<style lang="stylus" scoped>
/* 与表单内容列（label-width 96px）对齐，避免提示落在标签列显得错位 */
.wp-auth-tip-row
  margin-left 96px
</style>
