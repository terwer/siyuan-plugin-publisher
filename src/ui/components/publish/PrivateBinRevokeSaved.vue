<!-- GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. -->
<script setup lang="ts">
import { computed, inject, ref } from "vue"
import { parseRevocation, type RevocationCredential } from "~/src/adaptors/privatebin/privateBinClient.ts"
import { usePrivateBin } from "~/src/composables/usePrivateBin.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import { privateBinErrorDetails, privateBinErrorText } from "~/src/ui/composables/privateBinUi.ts"
import SypConfirmBar from "~/src/ui/components/common/SypConfirmBar.vue"
import FieldGuide from "~/src/ui/components/bridge/common/help/FieldGuide.vue"

const props = defineProps<{
  /** 显式指定字段帮助上下文（如从账号配置页底部使用时指向 privatebin-share） */
  helpPageId?: string
}>()

const emit = defineEmits<{
  (event: "revoked", instance: string, id: string): void
}>()

const { t } = useAppI18n()
const api = usePrivateBin()
const showErrorDetails = inject<(title: string, summary: string, details?: string) => void>(
  "show-error-details",
  () => {}
)

const input = ref("")
const pending = ref<RevocationCredential>()
const feedback = ref("")
const feedbackFailed = ref(false)
const failureDetails = ref("")
const busy = ref(false)

const confirmMessage = computed(() => {
  if (!pending.value) {
    return t("privateBin.confirm")
  }
  return `${t("privateBin.credentialTarget", {
    instance: pending.value.instance,
    id: pending.value.id,
  })} ${t("privateBin.confirm")}`
})

function setFeedback(message: string, failed = false) {
  feedback.value = message
  feedbackFailed.value = failed
}

function checkCredential() {
  if (busy.value) {
    return
  }
  try {
    pending.value = parseRevocation(input.value)
    input.value = ""
    feedback.value = ""
    feedbackFailed.value = false
    failureDetails.value = ""
  } catch {
    pending.value = undefined
    setFeedback(t("privateBin.error.credential"), true)
  }
}

async function confirmRevoke() {
  const credential = pending.value
  if (!credential || busy.value) {
    return
  }
  busy.value = true
  feedback.value = ""
  feedbackFailed.value = false
  try {
    await api.revoke(credential)
    pending.value = undefined
    setFeedback(t("privateBin.revoked"), false)
    emit("revoked", credential.instance, credential.id)
  } catch (error) {
    failureDetails.value = privateBinErrorDetails("revoke", error)
    setFeedback(privateBinErrorText(t, error), true)
  } finally {
    busy.value = false
  }
}

function openFailureDetails() {
  showErrorDetails(t("privateBin.revokeErrorTitle"), feedback.value, failureDetails.value || feedback.value)
}
</script>

<template>
  <section class="syp-pb-revoke" data-testid="privatebin-revoke-saved" :aria-label="t('privateBin.revokeSaved')">
    <h3 class="syp-pb-revoke__title">{{ t("privateBin.revokeSaved") }}</h3>
    <p class="syp-pb-revoke__desc">{{ t("privateBin.revokeSavedDesc") }}</p>
    <field-guide field="credential" :page-id="props.helpPageId" tall>
      <el-input
        v-model="input"
        type="textarea"
        :rows="2"
        maxlength="4096"
        :placeholder="t('privateBin.credentialPlaceholder')"
        data-testid="privatebin-credential-input"
      />
    </field-guide>
    <div class="syp-pb-revoke__actions">
      <el-button size="small" :disabled="!input.trim() || busy" data-testid="privatebin-check-credential" @click="checkCredential">
        {{ t("privateBin.action.checkCredential") }}
      </el-button>
    </div>
    <SypConfirmBar
      :visible="Boolean(pending)"
      :message="confirmMessage"
      :confirm-text="t('privateBin.confirmRevoke')"
      :cancel-text="t('privateBin.cancel')"
      :loading="busy"
      @confirm="confirmRevoke"
      @cancel="pending = undefined"
    />
    <p
      v-if="feedback"
      class="syp-pb-revoke__feedback"
      :class="{ 'is-error': feedbackFailed }"
      :role="feedbackFailed ? 'alert' : 'status'"
      data-testid="privatebin-revoke-feedback"
    >{{ feedback }}</p>
    <el-button
      v-if="feedbackFailed"
      size="small"
      text
      data-testid="privatebin-revoke-details"
      @click="openFailureDetails"
    >{{ t("quickPublish.action.viewErrorDetails") }}</el-button>
  </section>
</template>

<style scoped lang="stylus">
@import "../../assets/variables.styl"

.syp-pb-revoke
  display flex
  flex-direction column
  gap 6px
  margin-top 12px
  padding 10px
  border 1px solid var(--b3-border-color, $syp-border-primary)
  border-radius $syp-sm-card-radius
  background $syp-card-bg-gradient

  &__title
    margin 0
    font-size 13px
    font-weight 600
    color var(--b3-theme-on-background, $syp-text-primary)

  &__desc
    margin 0
    font-size 12px
    line-height 1.5
    color var(--b3-theme-on-surface-light, $syp-text-secondary)

  &__actions
    display flex
    align-items center
    gap 8px

  &__feedback
    margin 0
    font-size 12px
    line-height 1.5
    color var(--b3-theme-success, $syp-success)
    overflow-wrap anywhere

    &.is-error
      color var(--b3-theme-error, $syp-error)
</style>
