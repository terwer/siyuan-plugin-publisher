<!-- GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. -->
<script setup lang="ts">
import { computed, inject, onMounted, reactive, watch } from "vue"
import { JsonUtil } from "zhi-common"
import { privateBinInstance, type Capabilities } from "~/src/adaptors/privatebin/privateBinClient.ts"
import type { PasteFormat } from "~/src/adaptors/privatebin/privateBinCrypto.ts"
import { PrivateBinConfig, normalizePrivateBinConfig } from "~/src/adaptors/privatebin/privateBinConfig.ts"
import { usePrivateBin } from "~/src/composables/usePrivateBin.ts"
import {
  DynamicJsonCfg,
  getDynCfgByKey,
  setDynamicJsonCfg,
} from "~/src/platforms/dynamicConfig.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import {
  privateBinErrorCode,
  privateBinErrorDetails,
  privateBinErrorText,
} from "~/src/ui/composables/privateBinUi.ts"
import { MessageError, MessageSuccess } from "~/src/ui/composables/floatingUi.ts"
import {
  PLATFORM_CONFIG_ACTION_BRIDGE_KEY,
  type PlatformConfigValidationResult,
} from "~/src/ui/components/settings/bridge/platformConfigActionBridge.ts"
import FieldGuide from "~/src/ui/components/bridge/common/help/FieldGuide.vue"
import PrivateBinRevokeSaved from "~/src/ui/components/publish/PrivateBinRevokeSaved.vue"

const props = defineProps<{
  apiType: string
}>()

const emit = defineEmits<{
  (event: "validated", result: PlatformConfigValidationResult): void
  (event: "saved", result: { ok: boolean; cfg?: unknown; dynCfg?: unknown }): void
}>()

const { t } = useAppI18n()
const { getSetting, updateSetting } = usePublishSettingStore()
const api = usePrivateBin()
const ActionBridge = inject(PLATFORM_CONFIG_ACTION_BRIDGE_KEY, null)

const form = reactive({
  endpoint: "",
  defaultFormat: "" as PasteFormat | "",
  enabled: true,
})

const state = reactive({
  isLoading: true,
  loadError: "",
  validating: false,
  saving: false,
  verified: false,
  storedEndpoint: "",
  capabilities: undefined as Capabilities | undefined,
  localError: "",
  formatNotice: "",
})

const notifyValidated = (result: PlatformConfigValidationResult) => {
  if (ActionBridge?.onValidated) {
    ActionBridge.onValidated(result)
    return
  }
  emit("validated", result)
}

const notifySaved = (result: { ok: boolean; cfg?: unknown; dynCfg?: unknown }) => {
  if (ActionBridge?.onSaved) {
    ActionBridge.onSaved(result)
    return
  }
  emit("saved", result)
}

const readDynConfig = async () => {
  const setting = await getSetting()
  const dynJsonCfg = JsonUtil.safeParse<DynamicJsonCfg>(setting[DYNAMIC_CONFIG_KEY], {} as DynamicJsonCfg)
  return {
    setting,
    dynamicConfigArray: dynJsonCfg?.totalCfg || [],
  }
}

const load = async () => {
  state.isLoading = true
  state.loadError = ""
  try {
    const { setting, dynamicConfigArray } = await readDynConfig()
    const dynCfg = getDynCfgByKey(dynamicConfigArray, props.apiType)
    const stored = setting[props.apiType]
    const cfg = normalizePrivateBinConfig(stored)
    const hasStoredEndpoint = Boolean(cfg.endpoint)
    const hasStoredEnabled = Boolean(stored && typeof (stored as { enabled?: unknown }).enabled === "boolean")

    form.endpoint = cfg.endpoint
    form.defaultFormat = cfg.defaultFormat
    // 新建草稿（未保存过地址/开关）默认启用；已有配置以账号启停状态为准
    form.enabled = dynCfg?.isEnabled === true ? true : hasStoredEndpoint ? false : hasStoredEnabled ? cfg.enabled : true
    state.storedEndpoint = cfg.endpoint
    state.verified = hasStoredEndpoint && dynCfg?.isAuth === true
    state.capabilities = undefined
    state.localError = ""
    state.formatNotice = ""
  } catch (error) {
    state.loadError = error instanceof Error ? error.message : String(error ?? t("common.unknownError"))
  } finally {
    state.isLoading = false
  }
}

const normalizedEndpoint = (value: string): string => {
  try {
    return privateBinInstance(value).href
  } catch {
    return value.trim()
  }
}

let syncingEndpoint = false

watch(
  () => form.endpoint,
  (next) => {
    if (state.isLoading || !state.verified || syncingEndpoint) {
      return
    }
    if (normalizedEndpoint(next) !== state.storedEndpoint) {
      state.verified = false
      state.capabilities = undefined
      state.formatNotice = ""
    }
  }
)

const endpointChanged = computed(() => {
  if (!state.storedEndpoint) {
    return false
  }
  return normalizedEndpoint(form.endpoint) !== state.storedEndpoint
})

const capabilitySummary = computed(() => {
  const caps = state.capabilities
  if (!caps) {
    return ""
  }
  const formats = caps.formats.map((item) => t(`privateBin.format.${item}`)).join(" / ")
  const expiries = caps.expiries.map((item) => t(`privateBin.expire.${item}`)).join(" / ")
  const burn = caps.burn ? t("privateBin.config.burnSupported") : t("privateBin.config.burnUnsupported")
  return t("privateBin.config.verifiedCapabilities", { formats, expiries, burn })
})

const verifiedAlertTitle = computed(() => {
  if (state.capabilities && capabilitySummary.value) {
    return `${t("privateBin.config.verifiedTitle")} ${capabilitySummary.value}`
  }
  return t("privateBin.config.verifiedTitle")
})

const persist = async (hidden: boolean) => {
  const { setting, dynamicConfigArray } = await readDynConfig()
  const dynCfg = getDynCfgByKey(dynamicConfigArray, props.apiType)
  if (!dynCfg) {
    throw new Error(t("platformConfig.error.notFound"))
  }
  const url = privateBinInstance(form.endpoint)
  const cfg = new PrivateBinConfig()
  cfg.endpoint = url.href
  cfg.defaultFormat = form.defaultFormat
  cfg.enabled = form.enabled

  dynCfg.isEnabled = form.enabled
  dynCfg.isAuth = state.verified
  setting[props.apiType] = cfg
  setting[DYNAMIC_CONFIG_KEY] = setDynamicJsonCfg(dynamicConfigArray)
  await updateSetting(setting)

  form.endpoint = url.href
  state.storedEndpoint = url.href
  if (!hidden) {
    MessageSuccess(t("privateBin.config.saved"))
  }
  return { cfg, dynCfg }
}

const validate = async () => {
  if (state.validating || state.saving) {
    return
  }
  state.localError = ""
  state.formatNotice = ""

  let url: URL
  try {
    url = privateBinInstance(form.endpoint)
  } catch (error) {
    state.verified = false
    state.capabilities = undefined
    const message = form.endpoint.trim() ? privateBinErrorText(t, error) : t("privateBin.config.endpointRequired")
    state.localError = message
    notifyValidated({
      ok: false,
      apiStatus: false,
      errorMessage: message,
      errorDetails: privateBinErrorDetails("validate", error),
    })
    return
  }

  state.validating = true
  try {
    let caps: Capabilities
    try {
      caps = await api.capabilities(url.href)
    } catch (error) {
      state.verified = false
      state.capabilities = undefined
      const message = privateBinErrorText(t, error)
      state.localError = message
      try {
        await persist(true)
      } catch {
        // 验证失败已细化展示；持久化写回失败不覆盖原始失败原因
      }
      notifyValidated({
        ok: false,
        apiStatus: false,
        errorMessage: message,
        errorDetails: privateBinErrorDetails("validate", error),
      })
      return
    }

    state.capabilities = caps
    state.verified = true
    syncingEndpoint = true
    form.endpoint = url.href
    if (form.defaultFormat && !caps.formats.includes(form.defaultFormat)) {
      const formatLabel = t(`privateBin.format.${form.defaultFormat}`)
      form.defaultFormat = ""
      state.formatNotice = t("privateBin.config.defaultFormatUnsupported", { format: formatLabel })
    }

    try {
      await persist(true)
      notifyValidated({ ok: true, apiStatus: true })
    } catch (error) {
      state.verified = false
      const message = error instanceof Error && error.message ? error.message : t("privateBin.error.saveFailed")
      state.localError = message
      notifyValidated({
        ok: false,
        apiStatus: false,
        errorMessage: message,
        errorDetails: `privateBin:validate:${privateBinErrorCode(error)}`,
      })
    } finally {
      syncingEndpoint = false
    }
  } finally {
    state.validating = false
  }
}

const save = async () => {
  if (state.saving || state.validating) {
    return
  }
  state.localError = ""
  let url: URL
  try {
    url = privateBinInstance(form.endpoint)
  } catch (error) {
    const message = form.endpoint.trim() ? privateBinErrorText(t, error) : t("privateBin.config.endpointRequired")
    state.localError = message
    MessageError(message)
    return
  }
  if (
    state.verified &&
    state.capabilities &&
    form.defaultFormat &&
    !state.capabilities.formats.includes(form.defaultFormat)
  ) {
    form.defaultFormat = ""
  }
  state.saving = true
  try {
    syncingEndpoint = true
    form.endpoint = url.href
    const saved = await persist(false)
    syncingEndpoint = false
    notifySaved({ ok: true, cfg: saved.cfg, dynCfg: saved.dynCfg })
  } catch (error) {
    syncingEndpoint = false
    const message = error instanceof Error && error.message ? error.message : t("privateBin.error.saveFailed")
    state.localError = message
    MessageError(message)
  } finally {
    state.saving = false
  }
}

onMounted(load)
</script>

<template>
  <div v-if="state.isLoading" class="syp-privatebin-setting__loading" role="status" aria-live="polite">
    {{ t("privateBin.config.loading") }}
  </div>
  <div v-else-if="state.loadError" class="syp-privatebin-setting__loading" role="alert">
    {{ state.loadError }}
  </div>
  <div v-else class="syp-privatebin-setting">
    <el-form label-width="96px" class="bridge-setting-form" data-testid="privatebin-config-form" @submit.prevent>
      <el-alert :title="t('privateBin.config.tip')" type="info" :closable="false" class="top-tip" />

      <el-form-item :label="t('privateBin.config.endpoint')" required data-syp-tour="endpoint">
        <field-guide field="endpoint">
          <el-input
            v-model="form.endpoint"
            :placeholder="t('privateBin.config.endpointPlaceholder')"
            autocomplete="off"
            spellcheck="false"
            maxlength="2048"
            data-testid="privatebin-config-endpoint"
          />
        </field-guide>
      </el-form-item>

      <el-alert
        v-if="endpointChanged && !state.verified"
        :title="t('privateBin.config.endpointChanged')"
        type="warning"
        :closable="false"
        class="top-tip"
        data-testid="privatebin-config-endpoint-changed"
      />

      <el-form-item :label="t('privateBin.config.defaultFormat')" data-syp-tour="defaultFormat">
        <field-guide field="defaultFormat">
          <el-select
            v-model="form.defaultFormat"
            class="syp-privatebin-setting__select"
            :placeholder="t('privateBin.config.defaultFormatUnset')"
            data-testid="privatebin-config-format"
          >
            <el-option :label="t('privateBin.config.defaultFormatUnset')" value="" />
            <el-option :label="t('privateBin.format.markdown')" value="markdown" />
            <el-option :label="t('privateBin.format.plaintext')" value="plaintext" />
          </el-select>
        </field-guide>
      </el-form-item>

      <el-form-item :label="t('privateBin.config.enabled')" data-syp-tour="enabled">
        <field-guide field="enabled" inline>
          <el-switch v-model="form.enabled" data-testid="privatebin-config-enabled" />
        </field-guide>
        <span class="syp-privatebin-setting__hint">{{ t("privateBin.config.enabledHint") }}</span>
      </el-form-item>

      <el-form-item data-syp-tour="validate">
        <div class="syp-privatebin-setting__actions">
          <el-button
            type="primary"
            size="small"
            :loading="state.validating"
            :disabled="state.saving"
            data-testid="privatebin-config-validate"
            @click="validate"
          >
            {{ state.validating ? t("setting.blog.vali.ing") : t("setting.blog.vali") }}
          </el-button>
          <el-button
            size="small"
            :loading="state.saving"
            :disabled="state.validating"
            data-testid="privatebin-config-save"
            @click="save"
          >
            {{ t("setting.blog.save") }}
          </el-button>
          <span
            class="syp-pb-badge"
            :class="state.verified ? 'is-ready' : 'is-pending'"
            data-testid="privatebin-config-status"
          >
            {{ state.verified ? t("privateBin.status.available") : t("privateBin.status.unverified") }}
          </span>
        </div>

        <el-alert
          v-if="state.verified"
          :title="verifiedAlertTitle"
          type="success"
          :closable="false"
          class="top-tip"
          data-testid="privatebin-config-verified"
        />
        <el-alert
          v-else
          :title="t('privateBin.config.unverifiedTip')"
          type="info"
          :closable="false"
          class="top-tip"
          data-testid="privatebin-config-unverified"
        />
        <el-alert
          v-if="state.formatNotice"
          :title="state.formatNotice"
          type="warning"
          :closable="false"
          class="top-tip"
          data-testid="privatebin-config-format-notice"
        />
        <el-alert
          v-if="state.localError"
          :title="state.localError"
          type="error"
          :closable="false"
          class="top-tip"
          data-testid="privatebin-config-error"
        />
      </el-form-item>
    </el-form>

    <PrivateBinRevokeSaved help-page-id="privatebin-share" />
  </div>
</template>

<style scoped lang="stylus">
@import "../../../../../../assets/variables.styl"

.syp-privatebin-setting
  display flex
  flex-direction column

  &__loading
    padding 12px 0
    font-size 12px
    color var(--b3-theme-on-surface-light, $syp-text-secondary)

  &__select
    width 100%

  &__actions
    display flex
    align-items center
    flex-wrap wrap
    gap 8px

  &__hint
    font-size 12px
    line-height 1.5
    color var(--b3-theme-on-surface-light, $syp-text-secondary)

.syp-pb-badge
  display inline-flex
  align-items center
  width fit-content
  padding 2px 7px
  border-radius 999px
  font-size 11px

  &.is-ready
    background $syp-badge-ready-bg
    color $syp-badge-ready-text

  &.is-pending
    background var(--b3-card-warning-background, $syp-status-warning-bg)
    color var(--b3-theme-warning, $syp-warning)
</style>
