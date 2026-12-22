<!-- GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. -->
<script setup lang="ts">
import { computed } from "vue"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import SypTooltip from "~/src/ui/components/common/SypTooltip.vue"

const props = defineProps<{
  platformName: string
  platformIcon?: string
  endpoint: string
  verified: boolean
  processing?: boolean
}>()

const emit = defineEmits<{
  (event: "share"): void
  (event: "configure"): void
}>()

const { t } = useAppI18n()

const hostLabel = computed(() => {
  try {
    return new URL(props.endpoint).host
  } catch {
    return props.endpoint
  }
})
</script>

<template>
  <article
    class="syp-pb-card"
    :class="{ 'is-unverified': !props.verified, 'is-processing': props.processing === true }"
    data-testid="privatebin-share-card"
  >
    <div class="syp-pb-card__icon">
      <span v-if="props.platformIcon" v-html="props.platformIcon"></span>
      <span v-else>{{ props.platformName.slice(0, 1) }}</span>
    </div>
    <div class="syp-pb-card__body">
      <div class="syp-pb-card__name-row">
        <SypTooltip
          :content="props.platformName"
          ellipsis
          inline-flex
          trigger-class="syp-pb-card__name"
        />
        <span
          class="syp-pb-card__status"
          :class="props.verified ? 'is-ready' : 'is-pending'"
          data-testid="privatebin-card-status"
        >
          {{ props.verified ? t("privateBin.status.available") : t("privateBin.status.unverified") }}
        </span>
      </div>
      <div class="syp-pb-card__endpoint" :title="props.endpoint">{{ hostLabel }}</div>
      <div class="syp-pb-card__actions">
        <button
          v-if="props.verified"
          type="button"
          class="syp-btn syp-btn-primary"
          :disabled="props.processing"
          data-testid="privatebin-card-share"
          @click="emit('share')"
        >
          {{ t("privateBin.action.share") }}
        </button>
        <button
          v-else
          type="button"
          class="syp-btn syp-btn-primary"
          :disabled="props.processing"
          data-testid="privatebin-card-verify"
          @click="emit('configure')"
        >
          {{ t("privateBin.action.verify") }}
        </button>
        <button
          type="button"
          class="syp-btn syp-btn-text"
          :disabled="props.processing"
          data-testid="privatebin-card-configure"
          @click="emit('configure')"
        >
          {{ t("privateBin.action.configure") }}
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped lang="stylus">
@import "../../assets/variables.styl"

.syp-pb-card
  display flex
  align-items center
  gap 10px
  padding 10px
  border 1px solid var(--b3-border-color, $syp-border-primary)
  border-radius $syp-sm-card-radius
  background $syp-card-bg-gradient

  &.is-processing
    opacity 0.7

.syp-pb-card__icon
  width $syp-sm-icon-size
  height $syp-sm-icon-size
  border-radius $syp-sm-icon-radius
  background $syp-icon-bg
  display flex
  align-items center
  justify-content center
  color $syp-icon-color
  flex-shrink 0

  :deep(svg), :deep(img)
    width $syp-sm-icon-inner
    height $syp-sm-icon-inner

  :deep(path)
    fill currentColor

  > span
    display inline-flex
    align-items center
    justify-content center
    width 100%
    height 100%
    font-size 14px
    font-weight 700

.syp-pb-card__body
  min-width 0
  flex 1
  display flex
  flex-direction column
  gap 4px

.syp-pb-card__name-row
  display flex
  align-items center
  gap 8px
  flex-wrap wrap

.syp-pb-card__name
  max-width 180px
  font-size $syp-sm-name-size
  font-weight 600
  color var(--b3-theme-on-surface, $syp-text-primary)

.syp-pb-card__status
  display inline-flex
  align-items center
  width fit-content
  padding 2px 7px
  border-radius 999px
  font-size $syp-sm-badge-font

  &.is-ready
    background $syp-badge-ready-bg
    color $syp-badge-ready-text

  &.is-pending
    background var(--b3-card-warning-background, $syp-status-warning-bg)
    color var(--b3-theme-warning, $syp-warning)

.syp-pb-card__endpoint
  font-size 12px
  color var(--b3-theme-on-surface-light, $syp-text-tertiary)
  overflow hidden
  text-overflow ellipsis
  white-space nowrap

.syp-pb-card__actions
  margin-top 4px
  display flex
  flex-wrap wrap
  gap 6px
</style>
