<!-- GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. -->
<script setup lang="ts">
import { computed, inject, onMounted, provide, ref, watch } from "vue"
import {
  type Capabilities,
  type Expiry,
  type PrivateBinShare,
} from "~/src/adaptors/privatebin/privateBinClient.ts"
import type { PasteFormat } from "~/src/adaptors/privatebin/privateBinCrypto.ts"
import { usePrivateBin } from "~/src/composables/usePrivateBin.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import {
  privateBinErrorDetails,
  privateBinErrorText,
} from "~/src/ui/composables/privateBinUi.ts"
import { MessageError, MessageSuccess } from "~/src/ui/composables/floatingUi.ts"
import SypConfirmBar from "~/src/ui/components/common/SypConfirmBar.vue"
import { sypConfirm } from "~/src/ui/components/common/SypMessageBox.ts"
import FieldGuide from "~/src/ui/components/bridge/common/help/FieldGuide.vue"
import HelpButton from "~/src/ui/components/bridge/common/help/HelpButton.vue"
import { SYP_HELP_PAGE_ID_KEY } from "~/src/ui/components/bridge/common/help/helpPageIdKey.ts"
import PrivateBinRevokeSaved from "~/src/ui/components/publish/PrivateBinRevokeSaved.vue"
import type { PrivateBinAccountView } from "~/src/ui/composables/usePrivateBinAccounts.ts"
import LucideChevronLeft from "~icons/lucide/chevron-left"

interface ShareResult extends PrivateBinShare {
  revealed: boolean
  saved: boolean
}

const props = defineProps<{
  account: PrivateBinAccountView
  pageId: string
  docTitle: string
}>()

const emit = defineEmits<{
  (event: "close"): void
}>()

const { t } = useAppI18n()
const api = usePrivateBin()
const showErrorDetails = inject<(title: string, summary: string, details?: string) => void>(
  "show-error-details",
  () => {}
)
provide(SYP_HELP_PAGE_ID_KEY, computed(() => "privatebin-share"))

const loadingOptions = ref(true)
const loadingDoc = ref(false)
const docError = ref("")
const capabilities = ref<Capabilities>()
const format = ref<PasteFormat>("markdown")
const expire = ref<Expiry | undefined>(undefined)
const burn = ref(false)
const password = ref("")
const text = ref("")
const sourcePageId = ref("")
const busy = ref(false)
const revokingKey = ref("")
const confirmingKey = ref("")
const statusKind = ref<"idle" | "publishing" | "success" | "failed">("idle")
const failureTitle = ref("")
const failureSummary = ref("")
const failureDetails = ref("")
const results = ref<ShareResult[]>([])

const disabledHintId = "privatebin-create-disabled-hint"

const keyOf = (share: PrivateBinShare) => `${share.revocation.instance}:${share.revocation.id}`
const credentialJson = (share: PrivateBinShare) => JSON.stringify(share.revocation)

const canCreate = computed(
  () =>
    Boolean(capabilities.value && expire.value && text.value.trim()) &&
    !busy.value &&
    statusKind.value !== "publishing"
)

const disabledReason = computed(() => {
  if (!capabilities.value) {
    return ""
  }
  if (!expire.value) {
    return t("privateBin.panel.expiryRequired")
  }
  if (!text.value.trim()) {
    return t("privateBin.panel.bodyRequired")
  }
  return ""
})

const showStatusBar = computed(() => statusKind.value !== "idle")

const statusTitle = computed(() => {
  if (statusKind.value === "publishing") {
    return t("privateBin.panel.creating")
  }
  if (statusKind.value === "success") {
    return t("privateBin.panel.successTitle")
  }
  if (statusKind.value === "failed") {
    return failureTitle.value || t("privateBin.panel.failedTitle")
  }
  return ""
})

const statusDescription = computed(() => {
  return statusKind.value === "success" ? t("privateBin.created") : ""
})

const resetFailure = () => {
  failureTitle.value = ""
  failureSummary.value = ""
  failureDetails.value = ""
}

const applyFormatFromCapabilities = (caps: Capabilities) => {
  const preferred = props.account.defaultFormat
  format.value = preferred && caps.formats.includes(preferred) ? preferred : caps.formats[0]
}

async function loadCapabilities() {
  loadingOptions.value = true
  statusKind.value = "idle"
  resetFailure()
  capabilities.value = undefined
  try {
    const caps = await api.capabilities(props.account.endpoint)
    capabilities.value = caps
    if (!caps.burn) {
      burn.value = false
    }
    applyFormatFromCapabilities(caps)
    if (expire.value && !caps.expiries.includes(expire.value)) {
      expire.value = undefined
    }
  } catch (error) {
    capabilities.value = undefined
    failureTitle.value = t("privateBin.errorDetailsTitle")
    failureSummary.value = privateBinErrorText(t, error)
    failureDetails.value = privateBinErrorDetails("options", error)
    statusKind.value = "failed"
  } finally {
    loadingOptions.value = false
  }
}

async function loadDocument() {
  const pageId = props.pageId
  if (!pageId) {
    text.value = ""
    sourcePageId.value = ""
    docError.value = ""
    return
  }
  loadingDoc.value = true
  docError.value = ""
  try {
    const markdown = await api.readMarkdown(pageId)
    if (pageId !== props.pageId) {
      return
    }
    text.value = markdown
    sourcePageId.value = pageId
  } catch (error) {
    if (pageId !== props.pageId) {
      return
    }
    docError.value = privateBinErrorText(t, error)
  } finally {
    if (pageId === props.pageId) {
      loadingDoc.value = false
    }
  }
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error("clipboard unavailable")
    }
    await navigator.clipboard.writeText(value)
    MessageSuccess(t("privateBin.copied"))
    return true
  } catch {
    MessageError(t("privateBin.error.copy"))
    return false
  }
}

function copyLink(item: ShareResult) {
  return copyText(item.link)
}

function copyCredential(item: ShareResult) {
  return copyText(credentialJson(item))
}

function toggleRevealed(item: ShareResult) {
  item.revealed = !item.revealed
}

function markSaved(item: ShareResult) {
  item.saved = true
}

function openFailureDetails() {
  showErrorDetails(
    failureTitle.value || t("privateBin.errorDetailsTitle"),
    failureSummary.value,
    failureDetails.value || failureSummary.value
  )
}

async function createShare() {
  if (busy.value || !capabilities.value || !expire.value || !text.value.trim()) {
    return
  }
  busy.value = true
  statusKind.value = "publishing"
  resetFailure()
  try {
    const share = await api.create(props.account.endpoint, {
      text: text.value,
      password: password.value,
      format: format.value,
      expire: expire.value,
      burn: burn.value,
    })
    results.value.unshift({ ...share, revealed: false, saved: false })
    password.value = ""
    statusKind.value = "success"
  } catch (error) {
    failureTitle.value = t("privateBin.errorDetailsTitle")
    failureSummary.value = privateBinErrorText(t, error)
    failureDetails.value = privateBinErrorDetails("create", error)
    statusKind.value = "failed"
  } finally {
    busy.value = false
  }
}

async function revokeResult(item: ShareResult) {
  if (revokingKey.value) {
    return
  }
  const key = keyOf(item)
  revokingKey.value = key
  resetFailure()
  try {
    await api.revoke(item.revocation)
    results.value = results.value.filter((entry) => keyOf(entry) !== key)
    confirmingKey.value = ""
    if (statusKind.value === "failed") {
      statusKind.value = "idle"
    }
    MessageSuccess(t("privateBin.revoked"))
  } catch (error) {
    confirmingKey.value = ""
    failureTitle.value = t("privateBin.revokeErrorTitle")
    failureSummary.value = privateBinErrorText(t, error)
    failureDetails.value = privateBinErrorDetails("revoke", error)
    statusKind.value = "failed"
  } finally {
    revokingKey.value = ""
  }
}

async function requestClose(): Promise<boolean> {
  if (!results.value.some((item) => !item.saved)) {
    return true
  }
  return sypConfirm({
    title: t("privateBin.leaveConfirmTitle"),
    message: t("privateBin.leaveConfirmMessage"),
    confirmButtonText: t("privateBin.leaveConfirmOk"),
    cancelButtonText: t("privateBin.cancel"),
    type: "warning",
  })
}

defineExpose({ requestClose })

watch(
  () => props.pageId,
  async () => {
    results.value = []
    confirmingKey.value = ""
    revokingKey.value = ""
    password.value = ""
    burn.value = false
    expire.value = undefined
    statusKind.value = "idle"
    resetFailure()
    docError.value = ""
    if (capabilities.value) {
      applyFormatFromCapabilities(capabilities.value)
    }
    await loadDocument()
  }
)

watch(
  () => props.account.endpoint,
  async (next, previous) => {
    if (next === previous) {
      return
    }
    results.value = []
    confirmingKey.value = ""
    revokingKey.value = ""
    password.value = ""
    statusKind.value = "idle"
    resetFailure()
    await loadCapabilities()
  }
)

onMounted(async () => {
  await Promise.all([loadCapabilities(), loadDocument()])
})
</script>

<template>
  <div class="syp-pb-panel" data-testid="privatebin-share-panel">
    <header class="syp-pb-panel__head">
      <button
        type="button"
        class="syp-pb-panel__back"
        :aria-label="t('privateBin.cancel')"
        data-testid="privatebin-panel-close"
        @click="emit('close')"
      >
        <LucideChevronLeft />
      </button>
      <h2 class="syp-pb-panel__title">{{ t("privateBin.panel.heading", { name: props.account.platformName }) }}</h2>
      <HelpButton page-id="privatebin-share" :page-title="t('privateBin.sectionTitle')" />
    </header>

    <div class="syp-pb-panel__body">
      <div class="syp-pb-panel__instance">
        <span class="syp-pb-panel__instance-text">{{ t("privateBin.panel.instanceLabel") }}: {{ props.account.endpoint }}</span>
        <span
          class="syp-pb-panel__badge"
          :class="props.account.isAuth ? 'is-ready' : 'is-pending'"
        >
          {{ props.account.isAuth ? t("privateBin.status.available") : t("privateBin.status.unverified") }}
        </span>
      </div>

      <div
        v-if="showStatusBar"
        class="syp-publish-status"
        :class="`is-${statusKind}`"
        :role="statusKind === 'failed' ? 'alert' : 'status'"
        aria-live="polite"
        data-testid="privatebin-status"
      >
        <div class="syp-publish-status__title">{{ statusTitle }}</div>
        <div v-if="statusDescription" class="syp-publish-status__desc">{{ statusDescription }}</div>
        <div v-if="statusKind === 'failed'" class="syp-publish-status__error">
          <div class="syp-publish-status__error-head">
            <div class="syp-publish-status__error-title">{{ failureSummary }}</div>
            <button
              type="button"
              class="syp-publish-status__detail-btn is-error"
              data-testid="privatebin-view-details"
              @click="openFailureDetails"
            >
              {{ t("quickPublish.action.viewErrorDetails") }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="loadingOptions" class="syp-pb-panel__loading" role="status" aria-live="polite">
        <span class="syp-pb-panel__dot"></span>
        <span>{{ t("privateBin.panel.loadingOptions") }}</span>
      </div>

      <div v-else-if="!capabilities" class="syp-pb-panel__retry">
        <el-button size="small" data-testid="privatebin-reload-options" @click="loadCapabilities">
          {{ t("common.retry") }}
        </el-button>
      </div>

      <template v-else>
        <section
          class="syp-pb-panel__section"
          :aria-label="t('privateBin.panel.settingsSection')"
          data-syp-tour="privatebin-format"
        >
          <h3 class="syp-pb-panel__section-title">{{ t("privateBin.panel.settingsSection") }}</h3>
          <el-form label-width="120px" class="syp-pb-form" @submit.prevent>
            <el-form-item :label="t('privateBin.format')">
              <field-guide field="format" inline>
                <el-radio-group v-model="format" data-testid="privatebin-format">
                  <el-radio v-for="item in capabilities.formats" :key="item" :value="item" size="small">
                    {{ t(`privateBin.format.${item}`) }}
                  </el-radio>
                </el-radio-group>
              </field-guide>
            </el-form-item>
            <el-form-item :label="t('privateBin.expire')" required>
              <field-guide field="expiry">
                <el-select
                  v-model="expire"
                  class="syp-pb-form__full"
                  :placeholder="t('privateBin.chooseExpiry')"
                  data-testid="privatebin-expiry"
                >
                  <el-option
                    v-for="item in capabilities.expiries"
                    :key="item"
                    :label="t(`privateBin.expire.${item}`)"
                    :value="item"
                  />
                </el-select>
              </field-guide>
            </el-form-item>
            <el-form-item v-if="capabilities.burn" :label="t('privateBin.burnLabel')">
              <field-guide field="burn" inline>
                <el-switch v-model="burn" data-testid="privatebin-burn" />
              </field-guide>
            </el-form-item>
            <el-form-item :label="t('privateBin.passwordLabel')">
              <field-guide field="password">
                <el-input
                  v-model="password"
                  type="password"
                  show-password
                  maxlength="256"
                  autocomplete="new-password"
                  data-testid="privatebin-password"
                />
              </field-guide>
              <div class="syp-pb-panel__hint">{{ t("privateBin.passwordHint") }}</div>
            </el-form-item>
          </el-form>
        </section>

        <section
          class="syp-pb-panel__section"
          :aria-label="t('privateBin.panel.bodySection')"
          data-syp-tour="privatebin-body"
        >
          <div class="syp-pb-panel__section-head">
            <h3 class="syp-pb-panel__section-title">{{ t("privateBin.panel.bodySection") }}</h3>
            <span v-if="props.pageId && props.docTitle" class="syp-pb-panel__doc-title">{{ props.docTitle }}</span>
          </div>
          <el-alert
            v-if="!props.pageId"
            :title="t('privateBin.panel.noDocument')"
            type="info"
            :closable="false"
            data-testid="privatebin-no-doc-alert"
          />
          <div v-if="props.pageId" class="syp-pb-panel__doc-actions">
            <el-button
              size="small"
              :loading="loadingDoc"
              data-testid="privatebin-reload-doc"
              @click="loadDocument"
            >
              {{ loadingDoc ? t("privateBin.panel.loadingDoc") : t("privateBin.panel.reloadDoc") }}
            </el-button>
          </div>
          <el-alert
            v-if="docError"
            :title="docError"
            type="warning"
            :closable="false"
            data-testid="privatebin-doc-error"
          />
          <el-form label-position="top" class="syp-pb-form" @submit.prevent>
            <el-form-item :label="t('privateBin.body')">
              <field-guide field="body" tall>
                <el-input
                  v-model="text"
                  type="textarea"
                  :rows="6"
                  :placeholder="t('privateBin.bodyPlaceholder')"
                  data-testid="privatebin-text"
                />
              </field-guide>
              <div class="syp-pb-panel__hint">{{ t("privateBin.bodyHint") }}</div>
            </el-form-item>
          </el-form>
        </section>

        <div class="syp-pb-panel__create" data-syp-tour="privatebin-create">
          <el-button
            type="primary"
            :loading="busy"
            :disabled="!canCreate"
            :aria-describedby="!canCreate && disabledReason ? disabledHintId : undefined"
            data-testid="privatebin-create"
            @click="createShare"
          >
            {{ t("privateBin.create") }}
          </el-button>
          <p
            v-if="!busy && disabledReason"
            :id="disabledHintId"
            class="syp-pb-panel__hint"
            data-testid="privatebin-disabled-reason"
          >
            {{ disabledReason }}
          </p>
        </div>

        <section
          v-if="results.length > 0"
          class="syp-pb-panel__section"
          :aria-label="t('privateBin.panel.resultTitle')"
          data-syp-tour="privatebin-result"
        >
          <h3 class="syp-pb-panel__section-title">{{ t("privateBin.panel.resultTitle") }}</h3>
          <article
            v-for="item in results"
            :key="keyOf(item)"
            class="syp-pb-result"
            data-testid="privatebin-result"
          >
            <div class="syp-pb-result__label">{{ t("privateBin.link") }}</div>
            <div class="syp-pb-result__row">
              <el-input
                :model-value="item.link"
                readonly
                autocomplete="off"
                spellcheck="false"
                data-testid="privatebin-result-link"
              />
              <el-button size="small" data-testid="privatebin-copy-link" @click="copyLink(item)">
                {{ t("privateBin.copyLink") }}
              </el-button>
            </div>
            <p class="syp-pb-result__warning">{{ t("privateBin.linkWarning") }}</p>

            <div class="syp-pb-result__credential">
              <div class="syp-pb-result__label">{{ t("privateBin.manualCredential") }}</div>
              <p class="syp-pb-result__warning">{{ t("privateBin.credentialOnce") }}</p>
              <div class="syp-pb-result__row">
                <code
                  v-if="item.revealed"
                  class="syp-pb-result__credential-value"
                  data-testid="privatebin-credential-value"
                >{{ credentialJson(item) }}</code>
                <span v-else class="syp-pb-result__credential-masked" aria-hidden="true">
                  {{ t("privateBin.credentialMasked") }}
                </span>
                <el-button size="small" data-testid="privatebin-toggle-credential" @click="toggleRevealed(item)">
                  {{ item.revealed ? t("privateBin.credentialHide") : t("privateBin.credentialShow") }}
                </el-button>
                <el-button size="small" data-testid="privatebin-copy-credential" @click="copyCredential(item)">
                  {{ t("privateBin.copyCredential") }}
                </el-button>
                <el-button
                  size="small"
                  :disabled="item.saved"
                  data-testid="privatebin-mark-saved"
                  @click="markSaved(item)"
                >
                  {{ item.saved ? t("privateBin.credentialSavedDone") : t("privateBin.credentialSaved") }}
                </el-button>
              </div>
            </div>

            <div class="syp-pb-result__actions">
              <el-button
                size="small"
                type="danger"
                plain
                :loading="revokingKey === keyOf(item)"
                :disabled="Boolean(revokingKey)"
                data-testid="privatebin-revoke-this"
                @click="confirmingKey = keyOf(item)"
              >
                {{ t("privateBin.revokeThis") }}
              </el-button>
            </div>
            <SypConfirmBar
              :visible="confirmingKey === keyOf(item)"
              :message="t('privateBin.confirm')"
              :confirm-text="t('privateBin.confirmRevoke')"
              :cancel-text="t('privateBin.cancel')"
              :loading="revokingKey === keyOf(item)"
              @confirm="revokeResult(item)"
              @cancel="confirmingKey = ''"
            />
          </article>
        </section>

        <PrivateBinRevokeSaved />
      </template>
    </div>
  </div>
</template>

<style scoped lang="stylus">
@import "../../assets/variables.styl"

.syp-pb-panel
  display flex
  flex-direction column
  height 100%
  min-height 0

.syp-pb-panel__head
  display flex
  align-items center
  gap 8px
  padding 10px 14px
  border-bottom 1px solid var(--b3-border-color, $syp-border-primary)
  flex-shrink 0

.syp-pb-panel__back
  width 26px
  height 26px
  border-radius 6px
  border 1px solid var(--b3-border-color, $syp-border-primary)
  background var(--b3-theme-surface, $syp-bg-primary)
  color var(--b3-theme-on-surface-light, $syp-text-tertiary)
  cursor pointer
  display inline-flex
  align-items center
  justify-content center
  flex-shrink 0

  &:hover
    color var(--b3-theme-primary, $syp-accent)
    border-color var(--b3-theme-primary, $syp-accent)

.syp-pb-panel__title
  flex 1
  min-width 0
  margin 0
  font-size 14px
  font-weight 600
  color var(--b3-theme-on-background, $syp-text-primary)
  overflow hidden
  text-overflow ellipsis
  white-space nowrap

.syp-pb-panel__body
  flex 1
  min-height 0
  overflow-y auto
  padding 12px 14px
  display flex
  flex-direction column
  gap 10px

.syp-pb-panel__instance
  display flex
  align-items center
  justify-content space-between
  gap 8px
  flex-wrap wrap
  font-size 12px
  color var(--b3-theme-on-surface-light, $syp-text-secondary)

.syp-pb-panel__instance-text
  min-width 0
  overflow-wrap anywhere

.syp-pb-panel__badge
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

.syp-pb-panel__loading
  display inline-flex
  align-items center
  gap 6px
  padding 8px 0
  color var(--b3-theme-on-surface-light, $syp-text-secondary)
  font-size 12px

.syp-pb-panel__dot
  width 7px
  height 7px
  border-radius 999px
  background var(--b3-theme-primary, $syp-primary)
  animation syp-pb-pulse 0.9s ease-in-out infinite alternate

@keyframes syp-pb-pulse
  from
    opacity 0.35
  to
    opacity 1

.syp-pb-panel__retry
  display flex

.syp-pb-panel__section
  display flex
  flex-direction column
  gap 6px
  padding 10px
  border 1px solid var(--b3-border-color, $syp-border-primary)
  border-radius $syp-sm-card-radius
  background $syp-card-bg-gradient

.syp-pb-panel__section-title
  margin 0
  font-size 13px
  font-weight 600
  color var(--b3-theme-on-background, $syp-text-primary)

.syp-pb-panel__section-head
  display flex
  align-items baseline
  justify-content space-between
  gap 8px

.syp-pb-panel__doc-title
  min-width 0
  font-size 12px
  color var(--b3-theme-on-surface-light, $syp-text-tertiary)
  overflow hidden
  text-overflow ellipsis
  white-space nowrap

.syp-pb-panel__doc-actions
  display flex
  gap 8px

.syp-pb-panel__hint
  margin 0
  font-size 12px
  line-height 1.5
  color var(--b3-theme-on-surface-light, $syp-text-secondary)

.syp-pb-panel__create
  display flex
  flex-direction column
  gap 4px

.syp-pb-form
  :deep(.el-form-item)
    margin-bottom 6px

.syp-pb-form__full
  width 100%

.syp-pb-result
  display flex
  flex-direction column
  gap 6px
  padding 10px
  border 1px solid var(--b3-border-color, $syp-border-primary)
  border-radius $syp-radius-sm
  background var(--b3-theme-surface, $syp-bg-primary)

.syp-pb-result__label
  font-size 12px
  font-weight 600
  color var(--b3-theme-on-surface, $syp-text-primary)

.syp-pb-result__row
  display flex
  align-items flex-start
  flex-wrap wrap
  gap 6px

  :deep(.el-input)
    flex 1 1 180px
    min-width 0

.syp-pb-result__warning
  margin 0
  font-size 12px
  line-height 1.5
  color var(--b3-theme-warning, $syp-warning)

.syp-pb-result__credential
  display flex
  flex-direction column
  gap 4px
  padding-top 6px
  border-top 1px dashed var(--b3-border-color, $syp-border-primary)

.syp-pb-result__credential-value
  flex 1 1 100%
  min-width 0
  padding 6px
  font-size 11px
  line-height 1.4
  white-space pre-wrap
  word-break break-all
  border-radius $syp-radius-sm
  background var(--b3-theme-surface-light, $syp-bg-secondary)
  color var(--b3-theme-on-surface, $syp-text-primary)

.syp-pb-result__credential-masked
  flex 1 1 auto
  padding 4px 0
  font-size 12px
  letter-spacing 0.08em
  color var(--b3-theme-on-surface-light, $syp-text-tertiary)

.syp-pb-result__actions
  display flex
  gap 6px
  flex-wrap wrap
</style>
