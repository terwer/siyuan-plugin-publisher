<template>
  <section class="syp-settings-page">
    <div class="syp-settings-page__header">
      <div>
        <div class="syp-settings-page__eyebrow">{{ t("picbed.eyebrow") }}</div>
        <h2 class="syp-settings-page__title">{{ t("picbed.title") }}</h2>
        <p class="syp-settings-page__desc">
          {{ t("picbed.desc") }}
        </p>
      </div>
    </div>

    <div v-if="state.loadErrorMessage" class="syp-settings-empty">
      <div class="syp-settings-empty__title">{{ t("picbed.error.title") }}</div>
      <div class="syp-settings-empty__desc">{{ state.loadErrorMessage }}</div>
    </div>

    <div v-else class="syp-settings-group-list">
      <article class="syp-settings-group syp-picgo-uploader-card">
        <div class="syp-settings-group__title">{{ t("picbed.picgoConfig.title") }}</div>
        <div class="syp-settings-group__desc">{{ t("picbed.picgoConfig.desc") }}</div>

        <div v-if="state.picgoRuntimeLoading" class="syp-picgo-inline-loading">
          <div class="syp-picgo-inline-loading__title">{{ t("picbed.picgoConfig.loadingTitle") }}</div>
          <div class="syp-picgo-inline-loading__desc">{{ t("picbed.picgoConfig.loadingDesc") }}</div>
        </div>

        <div v-else-if="!state.picgoRuntime.ok" class="syp-picbed-runtime-error">
          <div>
            <div class="syp-picbed-runtime-error__title">{{ t("picbed.picgoConfig.runtimeError") }}</div>
            <div class="syp-picbed-runtime-error__desc">{{ state.picgoRuntime.summary }}</div>
          </div>
          <button type="button" class="syp-btn" @click="showPicgoRuntimeDetails">
            {{ t("quickPublish.action.viewErrorDetails") }}
          </button>
        </div>

        <template v-else>
          <div class="syp-picgo-uploader-layout">
            <aside class="syp-picgo-uploader-list" :aria-label="t('picbed.picgoConfig.uploaderList')">
              <button
                v-for="uploader in sortedUploaders"
                :key="uploader.id"
                type="button"
                class="syp-picgo-uploader-item"
                :class="{ 'is-active': uploader.id === state.selectedUploaderId }"
                @click="selectUploader(uploader.id)"
              >
                <span class="syp-picgo-uploader-item__name">{{ uploader.name || uploader.id }}</span>
                <span class="syp-picgo-uploader-item__meta">
                  {{ uploader.id }} · {{ uploader.builtin ? t("picbed.picgoConfig.builtin") : t("picbed.picgoConfig.external") }}
                </span>
              </button>
            </aside>

            <div class="syp-picgo-uploader-form">
              <div class="syp-picgo-current">
                <span>{{ t("picbed.picgoConfig.currentUploader") }}</span>
                <strong>{{ state.currentUploaderId || t("common.unknownError") }}</strong>
              </div>

              <div v-if="state.schemaLoadError" class="syp-settings-status-text is-error">
                {{ state.schemaLoadError }}
              </div>

              <template v-else-if="state.selectedSchema">
                <div v-for="field in state.selectedSchema.fields" :key="field.name" class="syp-picgo-field">
                  <label class="syp-picgo-field__label" :for="`picgo-field-${field.name}`">
                    {{ field.label || field.alias || field.name }}
                    <span v-if="field.required" class="syp-picgo-field__required">*</span>
                  </label>

                  <select
                    v-if="field.type === 'list'"
                    :id="`picgo-field-${field.name}`"
                    v-model="state.uploaderForm[field.name]"
                    class="syp-input"
                  >
                    <option value="">{{ t("picbed.picgoConfig.selectPlaceholder") }}</option>
                    <option v-for="choice in field.choices || []" :key="choice.value" :value="choice.value">
                      {{ choice.label }}
                    </option>
                  </select>

                  <label v-else-if="field.type === 'confirm'" class="syp-picgo-field__checkbox">
                    <input :id="`picgo-field-${field.name}`" v-model="state.uploaderForm[field.name]" type="checkbox" />
                    <span>{{ field.message || t("picbed.picgoConfig.booleanEnabled") }}</span>
                  </label>

                  <input
                    v-else
                    :id="`picgo-field-${field.name}`"
                    v-model="state.uploaderForm[field.name]"
                    class="syp-input"
                    :type="field.type === 'password' || field.sensitive ? 'password' : 'text'"
                    :placeholder="field.message || field.alias || field.name"
                    autocomplete="off"
                  />

                  <div v-if="field.message && field.type !== 'confirm'" class="syp-picgo-field__help">
                    {{ field.message }}
                  </div>
                  <div v-if="fieldErrorMap[field.name]" class="syp-picgo-field__error">
                    {{ fieldErrorMap[field.name] }}
                  </div>
                </div>

                <div class="syp-picgo-actions">
                  <button type="button" class="syp-btn" @click="reloadPicgoConfig">
                    {{ t("picbed.picgoConfig.reload") }}
                  </button>
                  <button type="button" class="syp-btn syp-btn-primary" :disabled="state.uploaderSaveState === 'saving'" @click="saveUploaderConfig">
                    {{ state.uploaderSaveState === "saving" ? t("common.saving") : t("picbed.picgoConfig.saveAndUse") }}
                  </button>
                  <span v-if="state.uploaderSaveState === 'saved'" class="syp-settings-status-text">
                    {{ t("common.saved") }}
                  </span>
                  <button
                    v-else-if="state.uploaderSaveState === 'failed'"
                    type="button"
                    class="syp-btn syp-btn-link is-error"
                    @click="showUploaderSaveDetails"
                  >
                    {{ state.uploaderSaveError || t("common.saveFailed") }}
                  </button>
                </div>
              </template>
            </div>
          </div>
        </template>
      </article>

      <article class="syp-settings-group syp-picbed-platform-card">
        <div class="syp-picbed-section-head">
          <div>
            <div class="syp-settings-group__title">{{ t("picbed.platformPreference.title") }}</div>
            <div class="syp-settings-group__desc">{{ t("picbed.platformPreference.desc") }}</div>
          </div>
          <button
            type="button"
            class="syp-btn syp-btn-secondary syp-picbed-platform-toggle"
            :disabled="state.platformPreferenceLoading"
            @click="togglePlatformPreference"
          >
            {{
              state.platformPreferenceExpanded
                ? t("picbed.platformPreference.collapse")
                : t("picbed.platformPreference.expand")
            }}
          </button>
        </div>

        <div v-if="!state.platformPreferenceExpanded" class="syp-picbed-collapsed-note">
          <div class="syp-picbed-collapsed-note__title">
            {{ t("picbed.platformPreference.collapsedTitle") }}
          </div>
          <div class="syp-picbed-collapsed-note__desc">
            {{ t("picbed.platformPreference.collapsedDesc") }}
          </div>
        </div>

        <template v-else>
          <div v-if="state.platformPreferenceLoading" class="syp-settings-empty syp-settings-empty--inline">
            <div class="syp-settings-empty__title">{{ t("picbed.platformPreference.loadingTitle") }}</div>
            <div class="syp-settings-empty__desc">{{ t("picbed.platformPreference.loadingDesc") }}</div>
          </div>

          <template v-else>
            <div v-if="state.platformLoadError" class="syp-picbed-runtime-error syp-picbed-platform-error">
              <div>
                <div class="syp-picbed-runtime-error__title">
                  {{ t("picbed.platformPreference.partialLoadFailedTitle") }}
                </div>
                <div class="syp-picbed-runtime-error__desc">{{ state.platformLoadError }}</div>
              </div>
              <button type="button" class="syp-btn" @click="showPlatformLoadDetails">
                {{ t("quickPublish.action.viewErrorDetails") }}
              </button>
            </div>

            <div v-if="state.rows.length === 0" class="syp-settings-empty syp-settings-empty--inline">
              <div class="syp-settings-empty__title">{{ t("picbed.empty.title") }}</div>
              <div class="syp-settings-empty__desc">{{ t("picbed.empty.desc") }}</div>
            </div>

            <div v-else class="syp-picbed-platform-groups">
              <section v-for="group in groupedRows" :key="group.title" class="syp-picbed-platform-group">
                <div class="syp-picbed-platform-group__head">
                  <div>
                    <div class="syp-picbed-platform-group__title">
                      {{ group.title }}
                      <span>{{ group.items.length }}</span>
                    </div>
                    <div class="syp-picbed-platform-group__desc">{{ group.description }}</div>
                  </div>
                </div>

                <div class="syp-picbed-platform-list">
                  <div
                    v-for="item in group.items"
                    :key="item.platformKey"
                    class="syp-picbed-platform-row"
                    :class="{ 'is-disabled': !item.isEnabled, 'is-error': item.saveState === 'failed' }"
                  >
                    <div class="syp-picbed-platform-main">
                      <div class="syp-picbed-platform-name">{{ item.platformName }}</div>
                      <div class="syp-picbed-platform-meta">
                        <span>{{ item.platformKey }}</span>
                        <span>{{ item.statusText }}</span>
                        <span>{{ item.supportText }}</span>
                      </div>
                    </div>

                    <div class="syp-picbed-control">
                      <select v-model="item.picbedService" class="syp-input syp-picbed-control__select">
                        <option v-for="option in item.options" :key="option.value" :value="option.value" :disabled="option.disabled">
                          {{ option.label }}
                        </option>
                      </select>

                      <button
                        type="button"
                        class="syp-btn syp-btn-primary syp-picbed-save-btn"
                        :disabled="item.saveState === 'saving'"
                        @click="savePicBedService(item.platformKey)"
                      >
                        <span>{{ item.saveState === "saving" ? t("common.saving") : t("save") }}</span>
                      </button>

                      <span v-if="item.saveState === 'saved'" class="syp-settings-status-text">{{ t("common.saved") }}</span>
                      <span v-else-if="item.saveState === 'failed'" class="syp-settings-status-text is-error">
                        {{ item.errorMessage || t("common.saveFailed") }}
                      </span>
                    </div>

                    <!-- 外链图片转存（issue 1580）：平台图床已声明支持，或平台支持 PicGo 时显示 -->
                    <label v-if="item.remoteImageUploadAvailable" class="syp-picbed-remote">
                      <input
                        v-model="item.forceUploadRemoteImages"
                        type="checkbox"
                        :disabled="isRemoteImageToggleDisabled(item)"
                      />
                      <span class="syp-picbed-remote__label">{{ t("picbed.remoteImage.label") }}</span>
                      <span class="syp-picbed-remote__help">{{ remoteImageToggleHelp(item) }}</span>
                    </label>
                  </div>
                </div>
              </section>
            </div>
          </template>
        </template>
      </article>

      <!-- 文本图转图片（issue 2111） -->
      <article class="syp-settings-group">
        <div class="syp-settings-group__title">{{ t("picbed.diagramRender.title") }}</div>
        <div class="syp-settings-group__desc">{{ t("picbed.diagramRender.desc") }}</div>

        <label class="syp-picgo-field__checkbox">
          <input v-model="diagramEnabled" type="checkbox" />
          <span>{{ t("picbed.diagramRender.enabled") }}</span>
        </label>

        <div class="syp-diagram-options" :class="{ 'is-disabled': !diagramEnabled }">
          <div class="syp-picgo-field">
            <label class="syp-picgo-field__label">{{ t("picbed.diagramRender.scale") }}</label>
            <select v-model.number="diagramScale" class="syp-input" :disabled="!diagramEnabled">
              <option v-for="scale in diagramScaleOptions" :key="scale" :value="scale">{{ scale }}x</option>
            </select>
          </div>

          <div class="syp-picgo-field">
            <label class="syp-picgo-field__label">{{ t("picbed.diagramRender.theme") }}</label>
            <select v-model="diagramTheme" class="syp-input" :disabled="!diagramEnabled">
              <option value="light">{{ t("picbed.diagramRender.theme.light") }}</option>
              <option value="follow">{{ t("picbed.diagramRender.theme.follow") }}</option>
            </select>
          </div>
        </div>

        <div class="syp-picgo-field__help">{{ t("picbed.diagramRender.docTip") }}</div>
      </article>

      <!-- 按目录排除自动上传（issue 2040） -->
      <image-upload-exclude-dirs-settings />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, reactive } from "vue"
import {
  type ISiyuanPicGoHeadlessManager,
  type PicGoUploaderConfigSchema,
  type PicGoUploaderListItem,
  type PicGoValidationFieldError,
} from "zhi-siyuan-picgo"
import { JsonUtil } from "zhi-common"
import { BlogConfig, PicbedServiceTypeEnum as PicBedServiceTypeEnum } from "zhi-blog-api"
import Adaptors from "~/src/adaptors"
import {
  checkPublisherPicgoRuntime,
  formatPublisherPicgoError,
} from "~/src/composables/usePublisherPicgoManager.ts"
import { usePicgoBridge } from "~/src/composables/usePicgoBridge.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import { DynamicConfig, DynamicJsonCfg, PlatformType } from "~/src/platforms/dynamicConfig.ts"
import { isShareOnlyPlatform } from "~/src/platforms/platformCapabilities.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { usePreferenceSettingStore } from "~/src/stores/usePreferenceSettingStore.ts"
import { DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"
import { sanitizeSensitiveForLog } from "~/src/utils/sensitiveLogSanitizer.ts"
import type { RemoteImageUploadConfig } from "~/src/utils/remoteImageUpload.ts"
import ImageUploadExcludeDirsSettings from "~/src/ui/components/settings/ImageUploadExcludeDirsSettings.vue"

interface PicBedOption {
  value: PicBedServiceTypeEnum
  label: string
  disabled?: boolean
}

interface PicBedRow {
  platformKey: string
  platformName: string
  isEnabled: boolean
  statusText: string
  supportText: string
  picbedService: PicBedServiceTypeEnum
  options: PicBedOption[]
  picgoSupported: boolean
  bundledSupported: boolean
  remoteImageUploadDeclared: boolean
  remoteImageUploadAvailable: boolean
  forceUploadRemoteImages: boolean
  saveState: "idle" | "saving" | "saved" | "failed"
  errorMessage: string
}

interface PicgoRuntimeState {
  ok: boolean
  summary: string
  details: string
  fieldErrors: PicGoValidationFieldError[]
}

const { getSetting, updateSetting } = usePublishSettingStore()
const { getPicbedServiceType: getPicBedServiceType } = usePicgoBridge()
const { getPublishPreferenceSetting } = usePreferenceSettingStore()
const { t } = useAppI18n()

const diagramPref = getPublishPreferenceSetting()
const diagramScaleOptions = [1, 2, 3]
const diagramEnabled = computed({
  get: () => diagramPref.value.diagramRenderEnabled !== false,
  set: (value: boolean) => {
    diagramPref.value.diagramRenderEnabled = value
  },
})
const diagramScale = computed({
  get: () => Number(diagramPref.value.diagramRenderScale ?? 2),
  set: (value: number) => {
    diagramPref.value.diagramRenderScale = Number(value)
  },
})
const diagramTheme = computed({
  get: () => diagramPref.value.diagramRenderTheme ?? "light",
  set: (value: "light" | "dark" | "follow") => {
    diagramPref.value.diagramRenderTheme = value
  },
})
const showErrorDetailsGlobally = inject<(title: string, summary: string, details?: string) => void>("show-error-details", () => {})

let picgoManager: ISiyuanPicGoHeadlessManager | null = null

const state = reactive({
  loadErrorMessage: "",
  picgoRuntimeLoading: true,
  rows: [] as PicBedRow[],
  picgoRuntime: {
    ok: false,
    summary: "",
    details: "",
    fieldErrors: [] as PicGoValidationFieldError[],
  } as PicgoRuntimeState,
  uploaders: [] as PicGoUploaderListItem[],
  currentUploaderId: "",
  selectedUploaderId: "",
  selectedSchema: null as PicGoUploaderConfigSchema | null,
  uploaderForm: {} as Record<string, any>,
  validationErrors: [] as PicGoValidationFieldError[],
  schemaLoadError: "",
  platformPreferenceExpanded: false,
  platformPreferenceLoading: false,
  platformPreferenceLoaded: false,
  platformLoadError: "",
  platformLoadDetails: "",
  uploaderSaveState: "idle" as "idle" | "saving" | "saved" | "failed",
  uploaderSaveError: "",
  uploaderSaveDetails: "",
})

const sortedUploaders = computed(() => {
  return [...state.uploaders].sort((left, right) => {
    if (left.builtin !== right.builtin) {
      return left.builtin ? -1 : 1
    }
    return (left.name || left.id).localeCompare(right.name || right.id)
  })
})

const fieldErrorMap = computed(() => {
  return state.validationErrors.reduce<Record<string, string>>((acc, error) => {
    if (error.field) {
      acc[error.field] = error.message
    }
    return acc
  }, {})
})

const groupedRows = computed(() => {
  return [
    {
      title: t("picbed.group.enabled.title"),
      description: t("picbed.group.enabled.desc"),
      items: state.rows.filter((item) => item.isEnabled),
    },
    {
      title: t("picbed.group.disabled.title"),
      description: t("picbed.group.disabled.desc"),
      items: state.rows.filter((item) => !item.isEnabled),
    },
  ].filter((group) => group.items.length > 0)
})

onMounted(async () => {
  void loadAll()
})

async function loadAll() {
  state.loadErrorMessage = ""
  await loadPicgoRuntime()
}

async function loadRows() {
  state.platformPreferenceLoading = true
  state.platformLoadError = ""
  state.platformLoadDetails = ""

  try {
    const setting = await getSetting()
    const dynJsonCfg = JsonUtil.safeParse<DynamicJsonCfg>(setting[DYNAMIC_CONFIG_KEY], {} as DynamicJsonCfg)
    const dynamicConfigArray = (dynJsonCfg?.totalCfg || []).filter(
      (item) => item.platformType !== PlatformType.System && !isShareOnlyPlatform(item.subPlatformType)
    )
    const settledRows = await Promise.allSettled(dynamicConfigArray.map((item) => buildRow(item)))
    const failedRows: Array<{ item: DynamicConfig; reason: unknown }> = []

    state.rows = settledRows.map((result, index) => {
      if (result.status === "fulfilled") {
        return result.value
      }

      const item = dynamicConfigArray[index]
      failedRows.push({ item, reason: result.reason })
      return buildFailedRow(item, result.reason)
    })

    if (failedRows.length > 0) {
      state.platformLoadError = t("picbed.platformPreference.partialLoadFailed", { count: failedRows.length })
      state.platformLoadDetails = stringifyDetails(
        failedRows.map(({ item, reason }) => ({
          platformKey: item.platformKey,
          platformName: item.platformName,
          error: formatErrorMessage(reason),
        }))
      )
    }
  } catch (error) {
    state.rows = []
    state.platformLoadError = formatErrorMessage(error)
    state.platformLoadDetails = stringifyDetails(error)
  } finally {
    state.platformPreferenceLoaded = true
    state.platformPreferenceLoading = false
  }
}

async function togglePlatformPreference() {
  state.platformPreferenceExpanded = !state.platformPreferenceExpanded
  if (state.platformPreferenceExpanded && !state.platformPreferenceLoaded) {
    await loadRows()
  }
}

async function loadPicgoRuntime() {
  state.picgoRuntimeLoading = true
  try {
    const runtime = await checkPublisherPicgoRuntime()
    picgoManager = runtime.manager ?? null
    state.picgoRuntime = {
      ok: runtime.ok,
      summary: runtime.summary,
      details: runtime.details,
      fieldErrors: runtime.fieldErrors,
    }

    if (!runtime.ok || !picgoManager) {
      resetPicgoFormState()
      return
    }

    state.uploaders = picgoManager.listUploaders().filter((uploader) => uploader.schemaAvailable)
    state.currentUploaderId = await picgoManager.getCurrentUploader()
    const selectedUploaderId = state.uploaders.some((uploader) => uploader.id === state.currentUploaderId)
      ? state.currentUploaderId
      : state.uploaders[0]?.id || ""

    if (selectedUploaderId) {
      loadUploaderForm(selectedUploaderId)
    }
  } catch (error) {
    const formatted = formatPublisherPicgoError(error)
    picgoManager = null
    state.picgoRuntime = {
      ok: false,
      summary: formatted.summary,
      details: formatted.details,
      fieldErrors: formatted.fieldErrors,
    }
    resetPicgoFormState()
  } finally {
    state.picgoRuntimeLoading = false
  }
}

async function reloadPicgoConfig() {
  state.uploaderSaveState = "idle"
  await loadPicgoRuntime()
}

function loadUploaderForm(uploaderId: string) {
  state.selectedUploaderId = uploaderId
  state.selectedSchema = null
  state.uploaderForm = {}
  state.validationErrors = []
  state.schemaLoadError = ""
  state.uploaderSaveState = "idle"
  state.uploaderSaveError = ""
  state.uploaderSaveDetails = ""

  if (!picgoManager || !uploaderId) {
    return
  }

  try {
    const schema = picgoManager.getUploaderSchema(uploaderId)
    const savedConfig = picgoManager.getUploaderConfig(uploaderId)
    const form = { ...savedConfig } as Record<string, any>
    schema.fields.forEach((field) => {
      if (typeof form[field.name] === "undefined" && typeof field.default !== "undefined") {
        form[field.name] = field.default
      }
      if (field.type === "confirm" && typeof form[field.name] === "undefined") {
        form[field.name] = false
      }
    })

    state.selectedSchema = schema
    state.uploaderForm = form
  } catch (error) {
    const formatted = formatPublisherPicgoError(error)
    state.schemaLoadError = formatted.summary
    state.uploaderSaveDetails = formatted.details
  }
}

function selectUploader(uploaderId: string) {
  loadUploaderForm(uploaderId)
}

async function saveUploaderConfig() {
  if (!picgoManager || !state.selectedUploaderId) {
    return
  }

  state.uploaderSaveState = "saving"
  state.uploaderSaveError = ""
  state.uploaderSaveDetails = ""
  state.validationErrors = []

  try {
    const validation = await picgoManager.saveUploaderConfig(state.selectedUploaderId, state.uploaderForm, { setCurrent: true })
    if (!validation.ok) {
      state.validationErrors = validation.errors
      state.uploaderSaveState = "failed"
      state.uploaderSaveError = validation.errors[0]?.message || t("picbed.picgoConfig.validationFailed")
      state.uploaderSaveDetails = stringifyDetails({ uploaderId: validation.uploaderId, errors: validation.errors })
      return
    }

    state.currentUploaderId = await picgoManager.getCurrentUploader()
    state.uploaderSaveState = "saved"
  } catch (error) {
    const formatted = formatPublisherPicgoError(error)
    state.validationErrors = formatted.fieldErrors
    state.uploaderSaveState = "failed"
    state.uploaderSaveError = formatted.summary
    state.uploaderSaveDetails = formatted.details
  }
}

async function buildRow(item: DynamicConfig) {
  // 不传 storedCfg：否则会绕过平台配置类默认值，新增的能力字段（如
  // remoteImageUploadSupported）在旧账号上读不到，开关不会展示。
  const cfg = (await Adaptors.getCfg(item.platformKey)) as BlogConfig
  const resolvedService = (await getPicBedServiceType(cfg)) as PicBedServiceTypeEnum
  const picgoSupported = cfg.picgoPicbedSupported === true
  const bundledSupported = cfg.bundledPicbedSupported === true
  const remoteCfg = cfg as unknown as RemoteImageUploadConfig
  // PicGo 链路由 zhi-siyuan-picgo 3.3.0+ 通用支持远程图片；平台图床只有适配器
  // 显式声明 remoteImageUploadSupported 时才支持外链转存。
  const remoteImageUploadDeclared = remoteCfg.remoteImageUploadSupported === true
  const remoteImageUploadAvailable = picgoSupported || (bundledSupported && remoteImageUploadDeclared)

  const options: PicBedOption[] = [
    { value: PicBedServiceTypeEnum.None, label: t("publisher.picbed.none") },
    {
      value: PicBedServiceTypeEnum.PicGo,
      label: t("publisher.picbed.picgo"),
      disabled: !picgoSupported || !state.picgoRuntime.ok,
    },
    {
      value: PicBedServiceTypeEnum.Bundled,
      label: t("picbed.option.bundled"),
      disabled: !bundledSupported,
    },
  ].filter((option) => {
    if (option.value === PicBedServiceTypeEnum.PicGo) {
      return picgoSupported
    }
    if (option.value === PicBedServiceTypeEnum.Bundled) {
      return bundledSupported
    }
    return true
  })

  return {
    platformKey: item.platformKey,
    platformName: item.platformName,
    isEnabled: item.isEnabled === true,
    statusText: item.isEnabled ? t("account.toggle.enabled") : t("account.toggle.disabled"),
    supportText: buildSupportText(picgoSupported, bundledSupported),
    picbedService: (cfg.picbedService as PicBedServiceTypeEnum) || resolvedService || PicBedServiceTypeEnum.None,
    options,
    picgoSupported,
    bundledSupported,
    remoteImageUploadDeclared,
    remoteImageUploadAvailable,
    forceUploadRemoteImages: remoteImageUploadAvailable && remoteCfg.forceUploadRemoteImages === true,
    saveState: "idle" as const,
    errorMessage: "",
  }
}

function buildFailedRow(item: DynamicConfig, error: unknown): PicBedRow {
  const message = formatErrorMessage(error)
  return {
    platformKey: item.platformKey,
    platformName: item.platformName || item.platformKey,
    isEnabled: item.isEnabled === true,
    statusText: item.isEnabled ? t("account.toggle.enabled") : t("account.toggle.disabled"),
    supportText: `${t("picbed.platformPreference.rowLoadFailed")}: ${message}`,
    picbedService: PicBedServiceTypeEnum.None,
    options: [{ value: PicBedServiceTypeEnum.None, label: t("publisher.picbed.none") }],
    picgoSupported: false,
    bundledSupported: false,
    remoteImageUploadDeclared: false,
    remoteImageUploadAvailable: false,
    forceUploadRemoteImages: false,
    saveState: "failed",
    errorMessage: message,
  }
}

async function savePicBedService(platformKey: string) {
  const target = state.rows.find((item) => item.platformKey === platformKey)
  if (!target) {
    return
  }

  target.saveState = "saving"
  target.errorMessage = ""

  try {
    const setting = await getSetting()
    // 同样使用合并了类默认值的配置，避免把新增能力字段丢掉。
    const cfg = (await Adaptors.getCfg(platformKey)) as BlogConfig
    cfg.picbedService = target.picbedService
    if (target.remoteImageUploadAvailable) {
      ;(cfg as unknown as RemoteImageUploadConfig).forceUploadRemoteImages = target.forceUploadRemoteImages === true
    }
    setting[platformKey] = cfg
    await updateSetting(setting)
    target.saveState = "saved"
  } catch (error) {
    target.saveState = "failed"
    target.errorMessage = error instanceof Error ? error.message : String(error ?? t("common.unknownError"))
  }
}

/**
 * 外链转存开关是否禁用。
 *
 * - 「不使用」不可用；
 * - PicGo 链路由 zhi-siyuan-picgo 3.3.0+ 通用支持，平台不支持 PicGo 时禁用；
 * - 平台图床链路要求平台适配器显式声明 remoteImageUploadSupported。
 */
function isRemoteImageToggleDisabled(item: PicBedRow) {
  if (item.picbedService === PicBedServiceTypeEnum.None) {
    return true
  }
  if (item.picbedService === PicBedServiceTypeEnum.PicGo) {
    return !item.picgoSupported || !state.picgoRuntime.ok
  }
  if (item.picbedService === PicBedServiceTypeEnum.Bundled) {
    return !item.remoteImageUploadDeclared
  }
  return true
}

function remoteImageToggleHelp(item: PicBedRow) {
  if (item.picbedService === PicBedServiceTypeEnum.None) {
    return t("picbed.remoteImage.disabledNone")
  }
  if (item.picbedService === PicBedServiceTypeEnum.PicGo) {
    if (!item.picgoSupported) {
      return t("picbed.remoteImage.disabledPicgo")
    }
    return state.picgoRuntime.ok ? t("picbed.remoteImage.helpPicgo") : t("picbed.picgoConfig.runtimeError")
  }
  if (item.picbedService === PicBedServiceTypeEnum.Bundled && !item.remoteImageUploadDeclared) {
    return t("picbed.remoteImage.disabledBundled")
  }
  return t("picbed.remoteImage.help")
}

function buildSupportText(picgoSupported: boolean, bundledSupported: boolean) {
  const supported: string[] = []
  if (picgoSupported) {
    supported.push(t("publisher.picbed.picgo"))
  }
  if (bundledSupported) {
    supported.push(t("picbed.option.bundled"))
  }

  if (supported.length === 0) {
    return t("picbed.support.none")
  }

  return t("picbed.support.some", { services: supported.join(" / ") })
}

function showPicgoRuntimeDetails() {
  showErrorDetailsGlobally(
    t("picbed.picgoConfig.runtimeError"),
    state.picgoRuntime.summary,
    state.picgoRuntime.details || stringifyDetails({ errors: state.picgoRuntime.fieldErrors })
  )
}

function showUploaderSaveDetails() {
  showErrorDetailsGlobally(
    t("picbed.picgoConfig.validationFailed"),
    state.uploaderSaveError,
    state.uploaderSaveDetails || stringifyDetails({ errors: state.validationErrors })
  )
}

function showPlatformLoadDetails() {
  showErrorDetailsGlobally(
    t("picbed.platformPreference.partialLoadFailedTitle"),
    state.platformLoadError,
    state.platformLoadDetails
  )
}

function resetPicgoFormState() {
  state.uploaders = []
  state.currentUploaderId = ""
  state.selectedUploaderId = ""
  state.selectedSchema = null
  state.uploaderForm = {}
  state.validationErrors = []
  state.schemaLoadError = ""
  state.uploaderSaveState = "idle"
  state.uploaderSaveError = ""
  state.uploaderSaveDetails = ""
}

function formatErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error ?? t("common.unknownError"))
}

function stringifyDetails(input: unknown) {
  const sanitized = sanitizeSensitiveForLog(input)
  if (typeof sanitized === "string") {
    return sanitized
  }
  return JSON.stringify(sanitized, null, 2)
}
</script>

<style scoped lang="stylus">
@import "../../assets/variables.styl"

.syp-settings-page
  position relative
  color $syp-text-primary

:deep(.syp-settings-page__title)
  color $syp-text-primary

:deep(.syp-settings-page__desc),
:deep(.syp-settings-group__desc)
  color $syp-text-secondary

:deep(.syp-settings-group__title)
  color $syp-text-primary
  font-weight 700
  font-size 15px

.syp-settings-empty--inline
  padding 12px 0
  border none
  background transparent

.syp-picbed-control
  display flex
  align-items center
  justify-content flex-end
  gap 8px
  flex 0 0 440px
  min-width 440px

.syp-picbed-control__select
  flex 1 1 auto
  min-width 0

.syp-picbed-save-btn
  flex 0 0 42px
  width 42px
  min-width 42px
  white-space nowrap

  span
    display inline-block
    white-space nowrap

.syp-picgo-uploader-card,
.syp-picbed-platform-card
  border-color $syp-border-secondary
  background $syp-card-bg-gradient
  box-shadow 0 8px 24px rgba(18, 38, 63, 0.04)

.syp-picbed-section-head
  display flex
  align-items flex-start
  justify-content space-between
  gap 16px

.syp-picbed-platform-toggle
  flex-shrink 0
  height 28px
  border-radius 8px
  background rgba(64, 128, 255, 0.10)
  color $syp-primary
  border 1px solid $syp-border-primary

  &:hover
    background rgba(64, 128, 255, 0.14)
    color $syp-primary-dark

.syp-picgo-uploader-layout
  display grid
  grid-template-columns minmax(150px, 190px) minmax(0, 1fr)
  gap 16px
  align-items start

.syp-picgo-uploader-list
  display flex
  flex-direction column
  gap 8px
  max-height 460px
  overflow auto

.syp-picgo-uploader-item
  width 100%
  padding 9px 11px
  display flex
  flex-direction column
  gap 4px
  text-align left
  border-radius 9px
  border 1px solid $syp-border-primary
  background $syp-bg-primary
  color $syp-text-primary
  cursor pointer
  transition all 0.18s ease

  &:hover
    border-color $syp-border-primary
    background rgba(64, 128, 255, 0.06)

  &.is-active
    border-color $syp-primary-light
    background rgba(64, 128, 255, 0.12)
    color $syp-primary-dark
    box-shadow 0 4px 12px rgba(22, 119, 255, 0.12)

    .syp-picgo-uploader-item__name
      color $syp-primary-dark

    .syp-picgo-uploader-item__meta
      color $syp-primary

.syp-picgo-uploader-item__name
  font-weight 700
  font-size 13px
  color $syp-text-primary

.syp-picgo-uploader-item__meta
  color $syp-text-tertiary
  font-size 12px

.syp-picgo-uploader-form
  display flex
  flex-direction column
  gap 12px

.syp-picgo-current
  display flex
  align-items center
  justify-content space-between
  gap 10px
  padding 9px 12px
  border-radius 10px
  background rgba(64, 128, 255, 0.06)
  color $syp-text-secondary
  border 1px solid $syp-border-secondary

  strong
    color $syp-primary

.syp-picgo-field
  display flex
  flex-direction column
  gap 6px

.syp-picgo-field__label
  font-size 13px
  font-weight 700
  color $syp-text-primary

.syp-picgo-field__required,
.syp-picgo-field__error,
.syp-btn-link.is-error
  color $syp-error

.syp-picgo-field__help
  font-size 12px
  color $syp-text-tertiary

.syp-picgo-field__error
  font-size 12px

.syp-picgo-field__checkbox
  display flex
  align-items center
  gap 8px
  color $syp-text-primary

.syp-diagram-options
  display flex
  flex-wrap wrap
  gap 20px
  margin-top 14px

  &.is-disabled
    opacity .55

.syp-picgo-actions
  display flex
  align-items center
  gap 10px
  flex-wrap wrap

.syp-btn-link
  padding 0
  border none
  background transparent
  cursor pointer

.syp-picbed-runtime-error
  display flex
  align-items center
  justify-content space-between
  gap 14px
  padding 12px 14px
  border-radius 10px
  border 1px solid rgba(217, 45, 32, 0.28)
  background rgba(217, 45, 32, 0.10)

.syp-picbed-runtime-error__title
  font-weight 700
  color $syp-error

.syp-picbed-runtime-error__desc
  margin-top 4px
  font-size 13px
  color $syp-text-secondary

.syp-settings-status-text.is-error
  color $syp-error

.syp-picgo-inline-loading
  margin-top 14px
  padding 14px
  border-radius 10px
  border 1px solid $syp-border-primary
  background rgba(64, 128, 255, 0.06)

.syp-picgo-inline-loading__title
  font-size 13px
  font-weight 700
  color $syp-primary

.syp-picgo-inline-loading__desc
  margin-top 4px
  font-size 13px
  color $syp-text-secondary

.syp-picbed-collapsed-note
  margin-top 14px
  padding 12px 14px
  border-radius 10px
  border 1px dashed $syp-border-primary
  background rgba(64, 128, 255, 0.06)

.syp-picbed-collapsed-note__title
  font-size 13px
  font-weight 700
  color $syp-text-primary

.syp-picbed-collapsed-note__desc
  margin-top 4px
  font-size 13px
  color $syp-text-secondary

.syp-picbed-platform-error
  margin-top 14px

.syp-picbed-platform-groups
  display flex
  flex-direction column
  gap 12px
  margin-top 14px

.syp-picbed-platform-group
  border 1px solid $syp-border-secondary
  border-radius 10px
  background $syp-bg-primary
  overflow hidden

.syp-picbed-platform-group__head
  padding 10px 12px
  border-bottom 1px solid $syp-border-secondary
  background $syp-bg-secondary

.syp-picbed-platform-group__title
  display flex
  align-items center
  gap 8px
  font-size 13px
  font-weight 700
  color $syp-text-primary

  span
    display inline-flex
    align-items center
    justify-content center
    min-width 20px
    height 18px
    padding 0 6px
    border-radius 999px
    background rgba(64, 128, 255, 0.14)
    color $syp-primary
    font-size 11px

.syp-picbed-platform-group__desc
  margin-top 4px
  font-size 12px
  color $syp-text-tertiary

.syp-picbed-platform-list
  display flex
  flex-direction column

.syp-picbed-platform-row
  display grid
  grid-template-columns minmax(0, 1fr) 440px
  align-items center
  gap 8px 12px
  padding 11px 12px
  border-bottom 1px solid $syp-bg-tertiary

  &:last-child
    border-bottom none

  &.is-disabled
    background $syp-bg-secondary

.syp-picbed-remote
  grid-column 1 / -1
  display flex
  align-items center
  flex-wrap wrap
  gap 6px 8px
  font-size 12px
  color $syp-text-secondary

  input
    margin 0
    cursor pointer

    &:disabled
      cursor not-allowed

.syp-picbed-remote__label
  font-weight 700
  color $syp-text-primary

.syp-picbed-remote__help
  color $syp-text-tertiary

.syp-picbed-platform-main
  min-width 0
  flex 1

.syp-picbed-platform-name
  font-size 13px
  font-weight 700
  color $syp-text-primary

.syp-picbed-platform-meta
  display flex
  align-items center
  flex-wrap wrap
  gap 6px
  margin-top 5px
  font-size 12px
  color $syp-text-tertiary

  span
    display inline-flex
    align-items center

    &:not(:last-child)::after
      content "·"
      margin-left 6px
      color $syp-text-disabled

@media (max-width: 960px)
  .syp-picgo-uploader-layout
    grid-template-columns 1fr

  .syp-picbed-control
    min-width 0
    flex 0 1 auto
    width 100%
    flex-direction column
    align-items stretch

  .syp-picbed-control__select
    width 100%
    min-width 0

  .syp-picbed-section-head,
  .syp-picbed-platform-row
    align-items stretch

  .syp-picbed-platform-row
    grid-template-columns 1fr
</style>
