<!-- GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { parseRevocation, PrivateBinError, type Capabilities, type Expiry, type PrivateBinShare, type RevocationCredential } from "~/src/adaptors/privatebin/privateBinClient.ts"
import type { PasteFormat } from "~/src/adaptors/privatebin/privateBinCrypto.ts"
import { usePrivateBin } from "~/src/composables/usePrivateBin.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import { platformDocUrl } from "~/src/utils/site.ts"

const props = defineProps<{ pageId: string; docTitle: string }>()
const { t } = useAppI18n()
const api = usePrivateBin()
const docUrl = platformDocUrl("privatebin")
const expanded = ref(false)
const endpoint = ref("")
const capabilities = ref<Capabilities>()
const format = ref<PasteFormat>("markdown")
const expire = ref<Expiry>()
const burn = ref(false)
const password = ref("")
const text = ref("")
const sourcePageId = ref("")
const shares = ref<PrivateBinShare[]>([])
const revokeInput = ref("")
const manualCredential = ref("")
const pendingRevocation = ref<RevocationCredential>()
const busy = ref(false)
const feedback = ref("")
const failed = ref(false)
const validCreate = computed(() => Boolean(capabilities.value && expire.value && text.value.trim()))

watch(endpoint, () => {
  capabilities.value = undefined
  expire.value = undefined
  burn.value = false
  password.value = ""
})
watch(() => props.pageId, (id) => {
  if (sourcePageId.value && sourcePageId.value !== id) {
    text.value = ""
    sourcePageId.value = ""
  }
})

function msg(key: string, error = false) {
  failed.value = error
  feedback.value = t(`privateBin.${key}`)
}

async function perform(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  feedback.value = ""
  try {
    await action()
  } catch (error) {
    if (error instanceof PrivateBinError && error.code === "options") capabilities.value = undefined
    msg(`error.${error instanceof PrivateBinError ? error.code : "request"}`, true)
  } finally {
    busy.value = false
  }
}

const loadOptions = () => perform(async () => {
  const options = await api.capabilities(endpoint.value)
  capabilities.value = options
  format.value = options.formats[0]
  // Do not select an expiry implicitly; a configured server can offer unusually long retention.
  expire.value = undefined
  burn.value = false
})

const loadText = () => perform(async () => {
  const id = props.pageId
  const markdown = await api.readMarkdown(id)
  if (id !== props.pageId) return
  text.value = markdown
  sourcePageId.value = id
})

const createShare = () => perform(async () => {
  if (!expire.value || !validCreate.value) return
  pendingRevocation.value = undefined
  const share = await api.create(endpoint.value, {
    text: text.value, password: password.value, format: format.value, expire: expire.value, burn: burn.value,
  })
  shares.value.unshift(share)
  password.value = ""
  msg("created")
})

async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    msg("copied")
    return true
  } catch {
    msg("error.copy", true)
    return false
  }
}

async function copyRevocation(credential: RevocationCredential) {
  const value = JSON.stringify(credential)
  manualCredential.value = await copy(value) ? "" : value
}

function importRevocation() {
  try {
    pendingRevocation.value = parseRevocation(revokeInput.value)
    revokeInput.value = ""
    feedback.value = ""
  } catch {
    pendingRevocation.value = undefined
    msg("error.credential", true)
  }
}

function confirmRevocation() {
  const credential = pendingRevocation.value
  if (!credential) return
  return perform(async () => {
    await api.revoke(credential)
    shares.value = shares.value.filter(({ revocation }) => revocation.instance !== credential.instance || revocation.id !== credential.id)
    pendingRevocation.value = undefined
    manualCredential.value = ""
    msg("revoked")
  })
}
</script>

<template>
  <section class="privatebin" data-testid="privatebin-share">
    <button class="syp-btn syp-btn-text privatebin-toggle" type="button" :aria-expanded="expanded" @click="expanded = !expanded; manualCredential = ''">
      {{ t('privateBin.title') }}
    </button>
    <div v-if="expanded" class="privatebin-body">
      <p>{{ t('privateBin.intro') }} <a :href="docUrl" target="_blank" rel="noopener noreferrer">{{ t('privateBin.help') }}</a></p>
      <fieldset :disabled="busy" class="privatebin-fields">
        <label>
          {{ t('privateBin.instance') }}
          <input v-model="endpoint" type="url" maxlength="2048" placeholder="https://bin.example.com/" autocomplete="off" />
        </label>
        <button type="button" class="syp-btn" :disabled="!endpoint.trim()" @click="loadOptions">{{ t('privateBin.options') }}</button>
        <template v-if="capabilities">
          <div class="privatebin-options">
            <label>
              {{ t('privateBin.format') }}
              <select v-model="format">
                <option v-for="item in capabilities.formats" :key="item" :value="item">{{ t(`privateBin.format.${item}`) }}</option>
              </select>
            </label>
            <label>
              {{ t('privateBin.expire') }}
              <select v-model="expire">
                <option :value="undefined" disabled>{{ t('privateBin.chooseExpiry') }}</option>
                <option v-for="item in capabilities.expiries" :key="item" :value="item">{{ t(`privateBin.expire.${item}`) }}</option>
              </select>
            </label>
          </div>
          <label v-if="capabilities.burn" class="privatebin-check">
            <input v-model="burn" type="checkbox" /> {{ t('privateBin.burn') }}
          </label>
          <label>
            {{ t('privateBin.password') }}
            <input v-model="password" type="password" maxlength="256" autocomplete="new-password" />
          </label>
          <button type="button" class="syp-btn" :disabled="!props.pageId || Boolean(text)" @click="loadText">
            {{ t('privateBin.loadDoc') }}<template v-if="props.docTitle">：{{ props.docTitle }}</template>
          </button>
          <label>
            {{ t('privateBin.body') }}
            <textarea v-model="text" rows="6" autocomplete="off" spellcheck="false"></textarea>
          </label>
          <p>{{ t('privateBin.bodyHint') }}</p>
          <button type="button" class="syp-btn syp-btn-primary" :disabled="!validCreate" @click="createShare">
            {{ t('privateBin.create') }}
          </button>
        </template>
        <div v-for="share in shares" :key="`${share.revocation.instance}:${share.revocation.id}`" class="privatebin-result">
          <label>
            {{ t('privateBin.link') }}
            <input :value="share.link" readonly autocomplete="off" spellcheck="false" />
          </label>
          <div class="privatebin-actions">
            <button type="button" class="syp-btn" @click="copy(share.link)">{{ t('privateBin.copyLink') }}</button>
            <button type="button" class="syp-btn" @click="copyRevocation(share.revocation)">{{ t('privateBin.copyCredential') }}</button>
            <button type="button" class="syp-btn" @click="pendingRevocation = share.revocation">{{ t('privateBin.revoke') }}</button>
          </div>
        </div>
        <label v-if="manualCredential">
          {{ t('privateBin.manualCredential') }}
          <input :value="manualCredential" readonly autocomplete="off" spellcheck="false" />
        </label>
        <details>
          <summary>{{ t('privateBin.revokeSaved') }}</summary>
          <label>
            {{ t('privateBin.credential') }}
            <input v-model="revokeInput" type="password" autocomplete="off" maxlength="4096" />
          </label>
          <button type="button" class="syp-btn" :disabled="!revokeInput.trim()" @click="importRevocation">{{ t('privateBin.revoke') }}</button>
        </details>
        <div v-if="pendingRevocation" class="privatebin-result">
          <p>{{ t('privateBin.confirm') }} {{ pendingRevocation.instance }} ({{ pendingRevocation.id }})</p>
          <div class="privatebin-actions">
            <button type="button" class="syp-btn syp-btn-primary" @click="confirmRevocation">{{ t('privateBin.confirmRevoke') }}</button>
            <button type="button" class="syp-btn" @click="pendingRevocation = undefined">{{ t('privateBin.cancel') }}</button>
          </div>
        </div>
      </fieldset>
      <p v-if="busy" role="status">{{ t('main.loading') }}</p>
      <p v-if="feedback" :role="failed ? 'alert' : 'status'">{{ feedback }}</p>
    </div>
  </section>
</template>

<style scoped>
.privatebin { margin: 0.75rem 0; }
.privatebin-toggle { padding-inline: 0; }
.privatebin-body { max-width: 42rem; }
.privatebin-fields { border: 0; margin: 0; padding: 0; min-width: 0; display: grid; gap: 0.5rem; }
.privatebin-fields label { display: grid; gap: 0.25rem; }
.privatebin-fields label.privatebin-check { display: flex; align-items: center; }
.privatebin-fields input:not([type="checkbox"]), .privatebin-fields textarea, .privatebin-fields select {
  width: 100%; box-sizing: border-box; color: inherit; background: var(--b3-theme-background);
  border: 1px solid var(--b3-border-color); border-radius: 4px; padding: 0.35rem;
}
.privatebin-fields > button { justify-self: start; }
.privatebin-options, .privatebin-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.privatebin-result { padding: 0.6rem; border: 1px solid var(--b3-border-color); border-radius: 4px; overflow-wrap: anywhere; }
.privatebin-result .privatebin-actions { margin-top: 0.4rem; }
</style>
