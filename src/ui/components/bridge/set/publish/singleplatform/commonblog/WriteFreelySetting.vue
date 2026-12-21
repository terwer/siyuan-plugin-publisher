<script setup lang="ts">
import CommonBlogSetting from "~/src/ui/components/bridge/set/publish/singleplatform/base/CommonBlogSetting.vue"
import { useWriteFreelyApi } from "~/src/adaptors/api/writefreely/useWriteFreelyApi.ts"
import type { WriteFreelyConfig } from "~/src/adaptors/api/writefreely/writeFreelyConfig.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"

const props = defineProps<{ apiType: string }>()
const { t } = useAppI18n()
const { cfg } = await useWriteFreelyApi(props.apiType)
cfg.knowledgeSpaceTitle = t("setting.writefreely.collection")

const onHomeChange = (home: string, setting: WriteFreelyConfig) => {
  setting.apiUrl = home
  setting.password = ""
  setting.blogid = ""
  setting.blogName = ""
  setting.apiStatus = false
}
</script>

<template>
  <common-blog-setting
    :api-type="props.apiType"
    :cfg="cfg"
    :allow-middleware="false"
    markdown-only
    require-knowledge-space-selection
    @onHomeChange="onHomeChange"
  />
</template>
