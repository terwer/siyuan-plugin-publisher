<!--
  -            GNU GENERAL PUBLIC LICENSE
  -               Version 3, 29 June 2007
  -
  -  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
  -  Everyone is permitted to copy and distribute verbatim copies
  -  of this license document, but changing it is not allowed.
  -->

<script lang="ts" setup>
import { ElMessage } from "element-plus"
import { inject, onMounted, reactive, ref, watch } from "vue"
import { BlogAdaptor, PageTypeEnum, PasswordType, PicbedServiceTypeEnum, UserBlog } from "zhi-blog-api"
import { JsonUtil, ObjectUtil, StrUtil } from "zhi-common"
import Adaptors from "~/src/adaptors"
import { CommonBlogConfig } from "~/src/adaptors/api/base/commonBlogConfig.ts"
import { validateDynYamlCfg } from "~/src/adaptors/api/base/dynYamlConfig.ts"
import { PLATFORM_CONFIG_ACTION_BRIDGE_KEY } from "~/src/ui/components/settings/bridge/platformConfigActionBridge.ts"
import FieldGuide from "~/src/ui/components/bridge/common/help/FieldGuide.vue"
import { useFieldPlaceholder } from "~/src/composables/useFieldPlaceholder.ts"
import { usePicgoBridge } from "~/src/composables/usePicgoBridge.ts"
import { useProxy } from "~/src/composables/useProxy.ts"
import { useSiyuanDevice } from "~/src/composables/useSiyuanDevice.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import { DynamicConfig, DynamicJsonCfg, getDynCfgByKey, setDynamicJsonCfg } from "~/src/platforms/dynamicConfig.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { createAppLogger } from "~/src/utils/appLogger.ts"
import { CORS_PROXY_DOC_URL, DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"
import { Utils } from "~/src/utils/utils.ts"
import { SypConfig } from "~/syp.config.ts"

const logger = createAppLogger("commonblog-setting")
// appInstance
const appInstance = new PublisherAppInstance()

// uses
const { t } = useAppI18n()
const { getSetting, updateSetting } = usePublishSettingStore()
const { getPicbedServiceType } = usePicgoBridge()
const { isInSiyuanOrSiyuanNewWin } = useSiyuanDevice()
// 平台配置页的占位符只给示例值，字段含义由行尾 ⓘ 承担；其余场景返回原文案
const ph = useFieldPlaceholder()

const props = defineProps({
  apiType: {
    type: String,
    default: "",
  },
  cfg: {
    // 必须继承BlogConfig
    type: Object,
    default: null,
  },
  allowMiddleware: {
    type: Boolean,
    default: true,
  },
  markdownOnly: {
    type: Boolean,
    default: false,
  },
  requireKnowledgeSpaceSelection: {
    type: Boolean,
    default: false,
  },
  enableOnValidated: {
    type: Boolean,
    default: false,
  },
})

// emits
const emit = defineEmits(["onHomeChange", "onApiUrlChange", "onUsernameChange", "validated", "saved"])
const ActionBridge = inject(PLATFORM_CONFIG_ACTION_BRIDGE_KEY, null)

const emitValidated = (result: any) => {
  if (ActionBridge?.onValidated) {
    ActionBridge.onValidated(result)
    return
  }
  emit("validated", result)
}

const emitSaved = (result: any) => {
  if (ActionBridge?.onSaved) {
    ActionBridge.onSaved(result)
    return
  }
  emit("saved", result)
}
const handleHomeChange = (value: string | number): void => {
  if (props.requireKnowledgeSpaceSelection) formData.kwSpaces = []
  if (emit) {
    emit("onHomeChange", value, formData.cfg)
  }
}
const handleUsernameChange = (value: string | number): void => {
  if (emit) {
    emit("onUsernameChange", value, formData.cfg)
  }
}

// datas
const isLoading = ref(false)
const singleCateSelect = ref(null)
const isCookieManuallyExpanded = ref(false)
const formData = reactive({
  cfg: {} as CommonBlogConfig,
  ksKeyword: "",
  isCateLoading: false,
  kwSpaces: [],
  settingTips: "",

  dynCfg: {} as DynamicConfig,
  setting: {} as typeof SypConfig,
  dynamicConfigArray: [] as DynamicConfig[],

  isInit: false,

  // proxy
  proxy: {
    useMiddleware: false,
    useCorsAnywhere: false,
    useSiyuanProxy: false,
  },
})

// watch
watch(
  () => formData.cfg.blogid,
  (newBlogId, oldBlogId) => {
    if (newBlogId !== oldBlogId) {
      // 只在实际数据变化时执行逻辑
      forceWatchBlogId(newBlogId)
    }
  },
  { immediate: true }
)

const forceWatchBlogId = (newBlogId: string) => {
  const apiTypeInfo = t("setting.blog.platform.support.common") + props.apiType + " "
  let blogName = formData.cfg.blogName

  if (formData.cfg?.knowledgeSpaceEnabled) {
    const kwSpace = formData.kwSpaces.find((item) => item.value === newBlogId)
    blogName = kwSpace ? kwSpace.label : formData.cfg.blogid ?? formData.cfg.blogName
    formData.cfg.blogName = blogName
  }

  const normalizedBlogName = StrUtil.isEmptyString(blogName) ? "" : String(blogName).trim()
  formData.settingTips = normalizedBlogName ? apiTypeInfo + normalizedBlogName : apiTypeInfo.trimEnd()
}

const toggleCookieManualEditor = () => {
  isCookieManuallyExpanded.value = !isCookieManuallyExpanded.value
}

// methods
/**
 * YAML 预设配置（dynYamlCfg）必须是合法的 JSON 对象：非法时阻止保存并给出可读提示，
 * 避免像以前一样被静默忽略（发布时看不出配置为什么没生效）。
 */
const ensureDynYamlCfgValid = (): boolean => {
  if (!validateDynYamlCfg((formData.cfg as any)?.dynYamlCfg)) {
    return true
  }
  ElMessage.error(t("setting.blog.type.github.dyn.yaml.invalid"))
  return false
}

const valiConf = async () => {
  if (!ensureDynYamlCfgValid()) {
    return
  }
  isLoading.value = true

  let errMsg: any
  let validationOk = false
  const commonblogApiAdaptor = await Adaptors.getAdaptor(props.apiType, formData.cfg as any)
  const api = Utils.blogApi(appInstance, commonblogApiAdaptor) as BlogAdaptor
  try {
    await api.checkAuth()
    try {
      await afterValid(api)
      formData.cfg.apiStatus = true
      validationOk = true
    } catch (e2) {
      formData.cfg.apiStatus = false
      errMsg = e2.toString()
    }
  } catch (e) {
    if (typeof e === "boolean") {
      if (e === true) {
        try {
          await afterValid(api)
          formData.cfg.apiStatus = true
          validationOk = true
        } catch (e2) {
          formData.cfg.apiStatus = false
          errMsg = e2.toString()
        }
      } else {
        formData.cfg.apiStatus = false
        errMsg = t("setting.blog.vali.failed.check")
      }

    } else {
      formData.cfg.apiStatus = false
      errMsg = e.toString()
      logger.error(t("main.opt.failure") + "=>", e)
    }
  }

  const validationErrorDetail =
    errMsg != null && String(errMsg).trim() !== "" ? String(errMsg) : t("setting.blog.vali.failed.check")

  if (!formData.cfg.apiStatus) {
    const errMsg2 = t("setting.blog.vali.error") + `=>${validationErrorDetail}`
    logger.error(errMsg2)
    if (!ActionBridge) {
      ElMessage.error(errMsg2)
    }
  } else {
    if (!ActionBridge) {
      ElMessage.success(t("main.opt.success"))
    }
  }

  // isAuth和apiStatus同步
  if (formData.dynCfg) {
    formData.dynCfg.isAuth = formData.cfg.apiStatus
  }
  // 刷新状态
  await saveConf(true)
  emitValidated({
    ok: validationOk,
    apiStatus: formData.cfg.apiStatus,
    cfg: formData.cfg,
    dynCfg: formData.dynCfg,
    errorMessage: !formData.cfg.apiStatus
      ? t("setting.blog.vali.error") + `=>${validationErrorDetail}`
      : "",
  })

  isLoading.value = false
}

const afterValid = async (api: any) => {
  // 验证成功就去初始化知识空间
  const usersBlogs = await api.getUsersBlogs(formData.ksKeyword)
  if (props.requireKnowledgeSpaceSelection) {
    const blogs = (usersBlogs ?? []) as UserBlog[]
    formData.kwSpaces = blogs.map((item) => ({ label: item.blogName, value: item.blogid }))
    const selected = blogs.find((item) => item.blogid === formData.cfg.blogid)
    formData.cfg.blogid = selected?.blogid ?? ""
    formData.cfg.blogName = selected?.blogName ?? ""
    return
  }
  if (usersBlogs && usersBlogs.length > 0) {
    // 更新知识空间
    if (formData.kwSpaces.length == 0) {
      usersBlogs.forEach((item: any) => {
        const kwItem = {
          label: item.blogName,
          value: item.blogid,
        }
        formData.kwSpaces.push(kwItem)
      })
    }

    // 更新博客信息
    const userBlog = usersBlogs[0] as UserBlog
    formData.cfg.blogid = userBlog.blogid
    formData.cfg.blogName = userBlog.blogName

    // 元数据映射，字词验证需更新
    // @since 1.20.0
    for (const key in userBlog.metadataMap) {
      // 这里不用校验，因为可能是继承的属性
      formData.cfg[key] = userBlog.metadataMap[key]
    }
  }
}

const saveConf = async (hideTip?: any) => {
  if (!ensureDynYamlCfgValid()) {
    return
  }

  // 平台使用配置
  formData.setting[props.apiType] = formData.cfg
  // 平台基本配置
  const dynJsonCfg = setDynamicJsonCfg(formData.dynamicConfigArray)
  formData.setting[DYNAMIC_CONFIG_KEY] = dynJsonCfg
  await updateSetting(formData.setting)

  if (hideTip !== true) {
    ElMessage.success(t("main.opt.success"))
    emitSaved({
      ok: true,
      cfg: formData.cfg,
      dynCfg: formData.dynCfg,
    })
  }
}

// init methods
const initKwSpaces = async (keyword?: string) => {
  try {
    const commonblogApiAdaptor = await Adaptors.getAdaptor(props.apiType, formData.cfg as any)
    const api = Utils.blogApi(appInstance, commonblogApiAdaptor)
    const usersBlogs = await api.getUsersBlogs(keyword)
    if (usersBlogs && usersBlogs.length > 0) {
      usersBlogs.forEach((item) => {
        const kwItem = {
          label: item.blogName,
          value: item.blogid,
        }
        formData.kwSpaces.push(kwItem)
      })

      forceWatchBlogId(formData.cfg.blogid)
    }
  } catch (e) {
    // ElMessage.error(t("main.opt.failure") + "=>" + e)
    logger.error(t("main.opt.failure"), e)
  }
}

const handleCateSearch = async () => {
  try {
    formData.isCateLoading = true

    formData.kwSpaces = []
    formData.cfg.blogid = undefined
    // 初始化知识空间
    if (formData.cfg?.knowledgeSpaceEnabled) {
      await initKwSpaces(formData.ksKeyword)
    }
    // 展开下拉框
    singleCateSelect.value.visible = true
  } catch (e) {
    logger.error("知识空间加载失败", e)
  } finally {
    formData.isCateLoading = false
    formData.isInit = true
  }
}

const initConf = async () => {
  formData.setting = await getSetting()
  const dynJsonCfg = JsonUtil.safeParse<DynamicJsonCfg>(formData.setting[DYNAMIC_CONFIG_KEY], {} as DynamicJsonCfg)
  formData.dynamicConfigArray = dynJsonCfg?.totalCfg || []
  formData.dynCfg = getDynCfgByKey(formData.dynamicConfigArray, props.apiType)

  let conf = props.cfg as CommonBlogConfig
  // 如果没有配置。读取默认配置
  if (ObjectUtil.isEmptyObject(conf)) {
    const apiConf = formData.setting[props.apiType]
    conf = JsonUtil.safeParse<CommonBlogConfig>(apiConf, {} as CommonBlogConfig)
  }

  if (conf) {
    formData.cfg = conf

    // 初始化知识空间
    if (formData.cfg?.knowledgeSpaceEnabled) {
      await initKwSpaces(formData.ksKeyword)
    }
  } else {
    ElMessage.error(t("setting.blog.init.error"))
  }
}

// lifecycles
onMounted(async () => {
  // 初始化
  await initConf()

  // set proxy
  // isCorsProxy 平台（如 Telegra.ph）声明强制走 CORS 代理，corsAnywhereUrl 由用户自行配置（不写死默认，防止滥用）
  const { isUseSiyuanProxy } = useProxy(formData.cfg.middlewareUrl, formData.cfg.corsAnywhereUrl, formData.cfg.isCorsProxy)
  formData.proxy.useSiyuanProxy = isUseSiyuanProxy
  formData.proxy.useCorsAnywhere = !StrUtil.isEmptyString(formData.cfg.corsAnywhereUrl)
  formData.proxy.useMiddleware = !StrUtil.isEmptyString(formData.cfg.middlewareUrl)

  // set picbed service
  formData.cfg.picbedService = await getPicbedServiceType(formData.cfg)

  formData.isInit = true
})
</script>

<template>
  <el-skeleton class="placeholder" v-if="!formData.isInit" :rows="5" animated />
  <el-form v-else label-width="96px" class="bridge-setting-form">
    <el-alert v-if="formData.settingTips" :closable="false" :title="formData.settingTips" class="top-tip" type="info" />
    <el-alert
      v-if="formData.cfg?.knowledgeSpaceEnabled"
      :closable="false"
      :title="t('knowledgeSpaceEnabled.Tips').replace(/\[knowledge-space-title\]/g, formData.cfg?.knowledgeSpaceTitle || t('setting.blog.knowledge.space'))"
      class="top-tip"
      type="info"
    />
    <slot name="header" :cfg="formData.cfg"></slot>
    <!-- 首页 -->
    <el-form-item v-if="formData.cfg?.homeEnabled != false" :label="t('setting.common.home')" data-syp-tour="home">
      <field-guide field="home">
        <el-input
          v-model="formData.cfg.home"
          :placeholder="ph('home', formData.cfg?.placeholder?.homePlaceholder || '')"
          @input="handleHomeChange"
        />
      </field-guide>
    </el-form-item>
    <!-- API 地址 -->
    <el-form-item v-if="formData.cfg?.apiUrlEnabled != false" :label="t('setting.common.apiurl')" data-syp-tour="apiUrl">
      <field-guide field="apiUrl">
        <el-input v-model="formData.cfg.apiUrl" :placeholder="ph('apiUrl', formData.cfg?.placeholder?.apiUrlPlaceholder || '')" />
      </field-guide>
    </el-form-item>
    <!-- 登录名 -->
    <el-form-item :label="formData.cfg.usernameLabel ?? t('setting.common.username')" v-if="formData.cfg.usernameEnabled" data-syp-tour="username">
      <field-guide field="username">
        <el-input
          v-model="formData.cfg.username"
          :placeholder="ph('username', formData.cfg?.placeholder?.usernamePlaceholder || '')"
          @input="handleUsernameChange"
        />
      </field-guide>
    </el-form-item>
    <!-- 密码 -->
    <el-form-item
      :label="formData.cfg.passwordLabel ?? t('setting.common.password')"
      v-if="formData.cfg.passwordType === PasswordType.PasswordType_Password"
      required
      data-syp-tour="password"
    >
      <field-guide field="password">
        <el-input
          type="password"
          v-model="formData.cfg.password"
          show-password
          :placeholder="ph('password', formData.cfg?.placeholder?.passwordPlaceholder || '')"
        />
      </field-guide>
      <a v-if="formData.cfg.showTokenTip" :href="formData.cfg.tokenSettingUrl" target="_blank"
        >{{ t("setting.common.username.gen") }}：{{ formData.cfg.tokenSettingUrl }}</a
      >
    </el-form-item>
    <!-- token -->
    <el-form-item
      v-else-if="formData.cfg.passwordType === PasswordType.PasswordType_Token"
      :label="formData.cfg.passwordLabel ?? t('setting.common.token')"
      required
      data-syp-tour="token"
    >
      <field-guide field="password">
        <el-input
          type="password"
          v-model="formData.cfg.password"
          show-password
          :placeholder="ph('password', formData.cfg?.placeholder?.passwordPlaceholder || '')"
        />
      </field-guide>
      <a v-if="formData.cfg.showTokenTip" :href="formData.cfg.tokenSettingUrl" target="_blank"
        >{{ t("setting.common.token.gen") }}：{{ formData.cfg.tokenSettingUrl }}</a
      >
    </el-form-item>
    <!-- 平台cookie -->
    <el-form-item
      v-else-if="formData.cfg.passwordType === PasswordType.PasswordType_Cookie"
      :label="formData.cfg.passwordLabel ?? t('setting.blog.cookie')"
      required
      class="cookie-form-item"
      data-syp-tour="cookie"
    >
      <!-- 鉴权行只有一条指引：自动授权面板与手动文本框共用 password 的同一份说明，不各挂一个 ⓘ -->
      <field-guide field="password" tall>
        <div class="cookie-form-item__body">
          <slot
            v-if="$slots['cookie-actions']"
            name="cookie-actions"
            :cfg="formData.cfg"
            :dyn-cfg="formData.dynCfg"
            :setting="formData.setting"
            :dynamic-config-array="formData.dynamicConfigArray"
            :is-manual-expanded="isCookieManuallyExpanded"
            :toggle-manual-editor="toggleCookieManualEditor"
            :expand-manual-editor="toggleCookieManualEditor"
          />
          <template v-if="isCookieManuallyExpanded || !$slots['cookie-actions']">
            <el-input
              v-model="formData.cfg.password"
              class="cookie-textarea"
              :placeholder="t('setting.blog.cookie.placeholder')"
              type="textarea"
              :rows="10"
            />
            <el-alert
              :closable="false"
              :title="t('setting.blog.cookie.editable.tip')"
              class="inline-tip cookie-editable-tip"
              type="warning"
            />
          </template>
        </div>
      </field-guide>
    </el-form-item>
    <slot name="main" :cfg="formData.cfg" />
    <!-- 预览地址 -->
    <el-form-item v-if="formData.cfg?.previewUrlEnabled != false" :label="t('setting.blog.previewUrl')" data-syp-tour="previewUrl">
      <field-guide field="previewUrl">
        <el-input
          v-model="formData.cfg.previewUrl"
          :placeholder="ph('previewUrl', formData.cfg?.placeholder?.previewUrlPlaceholder || '')"
          :disabled="!formData.cfg.allowPreviewUrlChange"
        />
      </field-guide>
    </el-form-item>
    <el-form-item :label="t('setting.blog.pageType')" data-syp-tour="pageType">
      <field-guide field="pageType" inline>
        <el-radio-group v-model="formData.cfg.pageType" class="ml-4">
          <el-radio :value="PageTypeEnum.Markdown" size="small">Markdown</el-radio>
          <el-radio v-if="!props.markdownOnly" :value="PageTypeEnum.Html" size="small">HTML</el-radio>
        </el-radio-group>
      </field-guide>
    </el-form-item>
    <!-- 知识空间 -->
    <el-form-item class="cate-input" :label="t('setting.blog.searchKeyword')" v-if="formData.cfg?.cateSearchEnabled" data-syp-tour="knowledgeSpaceSearch">
      <el-input
        v-model="formData.ksKeyword"
        :placeholder="t('setting.blog.searchKeyword.placeholder', { title: formData.cfg?.knowledgeSpaceTitle || t('setting.blog.knowledge.space') })"
        @change="handleCateSearch"
      />
    </el-form-item>
    <el-form-item :label="formData.cfg?.knowledgeSpaceTitle || t('setting.blog.knowledge.space')" v-if="formData.cfg?.knowledgeSpaceEnabled" data-syp-tour="knowledgeSpace">
      <field-guide field="blogid">
        <el-select
          v-model="formData.cfg.blogid"
          class="m-2"
          :placeholder="t('main.opt.select')"
          :no-data-text="t('main.data.empty')"
          :loading="formData.isCateLoading"
          :loading-text="t('main.loading')"
          ref="singleCateSelect"
        >
          <el-option v-for="item in formData.kwSpaces" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
      </field-guide>
    </el-form-item>
    <el-form-item :label="t('publisher.picbed.service')" data-syp-tour="picbedService">
      <field-guide field="picbedService" inline>
        <el-radio-group v-model="formData.cfg.picbedService" class="ml-4">
          <el-radio :value="PicbedServiceTypeEnum.None" size="small">{{ t("publisher.picbed.none") }}</el-radio>
          <el-radio
            v-if="formData.cfg.picgoPicbedSupported"
            :value="PicbedServiceTypeEnum.PicGo"
            size="small"
          >
            {{ t("publisher.picbed.picgo") }}
            <sup>{{ t("publisher.picbed.recom1") }}</sup>
          </el-radio>
          <el-radio v-if="formData.cfg.bundledPicbedSupported" :value="PicbedServiceTypeEnum.Bundled" size="small">
            {{ t("publisher.picbed.bundled") }}
            <sup>{{ t("publisher.picbed.recom2") }}</sup>
          </el-radio>
        </el-radio-group>
      </field-guide>
    </el-form-item>
    <!-- 跨域代理地址 -->
    <el-form-item
      v-if="props.allowMiddleware && !formData.proxy.useSiyuanProxy && !isInSiyuanOrSiyuanNewWin() && !formData.proxy.useCorsAnywhere"
      :label="t('setting.blog.middlewareUrl')"
    >
      <field-guide field="middlewareUrl">
        <el-input v-model="formData.cfg.middlewareUrl" :placeholder="t('setting.blog.middlewareUrl.tip')" />
      </field-guide>
      <el-alert
        :closable="false"
        :title="t('setting.blog.middlewareUrl.my.tip')"
        class="top-tip"
        type="info"
      ></el-alert>
    </el-form-item>
    <!-- 新 CORS 代理 -->
    <el-form-item
      v-if="!formData.proxy.useSiyuanProxy && !isInSiyuanOrSiyuanNewWin()"
      :label="t('setting.blog.middlewareUrl.new')"
    >
      <field-guide field="corsAnywhereUrl">
        <el-input v-model="formData.cfg.corsAnywhereUrl" :placeholder="t('setting.blog.corsAnywhereUrl.tip')" />
      </field-guide>
      <el-alert
        :closable="false"
        :title="t('setting.blog.middlewareUrl.my.new.tip')"
        class="top-tip"
        type="warning"
      ></el-alert>
    </el-form-item>
    <!-- 平台强制 CORS 代理（如 Telegra.ph）：isCorsProxy 开启后显示，SiYuan 宿主内也可用 -->
    <el-form-item
      v-if="formData.cfg.isCorsProxy"
      :label="t('setting.blog.corsProxy.label')"
      data-syp-tour="corsProxy"
    >
      <field-guide field="corsAnywhereUrl">
        <el-input v-model="formData.cfg.corsAnywhereUrl" :placeholder="t('setting.blog.corsProxy.placeholder')" />
      </field-guide>
      <el-alert :closable="false" class="top-tip" type="info">
        <template #title>
          {{ t("setting.blog.corsProxy.pin.tip") }}
          <a target="_blank" :href="CORS_PROXY_DOC_URL">{{ t("setting.blog.corsProxy.doc") }}</a>
        </template>
      </el-alert>
    </el-form-item>
    <el-form-item v-if="!formData.proxy.useSiyuanProxy && !isInSiyuanOrSiyuanNewWin()">
      <el-alert
        :closable="false"
        :title="t('setting.blog.middlewareUrl.my.warn.tip')"
        class="top-tip"
        type="error"
      ></el-alert>
      <el-alert
        :closable="false"
        :title="t('setting.blog.middlewareUrl.my.fee.tip')"
        class="top-tip"
        type="error"
      ></el-alert>
      <a target="_blank" href="https://gitee.com/terwer/siyuan-plugin-publisher#%E6%8D%90%E8%B5%A0">
        {{ t("setting.blog.middlewareUrl.my.coffee") }}
      </a>
    </el-form-item>
    <!-- 校验 -->
    <el-form-item data-syp-tour="validate">
      <el-button type="primary" size="small" :loading="isLoading" @click="valiConf">
        {{ isLoading ? t("setting.blog.vali.ing") : t("setting.blog.vali") }}
      </el-button>
      <el-alert
        :title="t('setting.blog.vali.tip.metaweblog')"
        type="warning"
        :closable="false"
        v-if="!formData.cfg.apiStatus"
      />
      <el-alert
        :title="t('setting.blog.vali.ok.metaweblog')"
        type="success"
        :closable="false"
        v-if="formData.cfg.apiStatus"
      />
    </el-form-item>
    <!-- 保存 -->
    <el-form-item>
      <el-button type="primary" size="small" @click="saveConf">{{ t("setting.blog.save") }}</el-button>
      <el-button size="small">{{ t("setting.blog.cancel") }}</el-button>
    </el-form-item>
    <slot name="footer" :cfg="formData.cfg" />
  </el-form>
</template>

<style lang="stylus" scoped>
@import "../../../../../../assets/variables.styl"

.placeholder
  margin-top 4px

.top-tip
  margin 4px 0

.inline-tip
  margin 0
  padding-left 0

// 鉴权行内容（授权面板 + 手动文本框）纵向堆叠，指引图标贴第一行
.cookie-form-item__body
  display flex
  flex-direction column
  gap 6px
  width 100%
  min-width 0

.bridge-setting-form
  :deep(.el-form-item)
    margin-bottom 8px

  :deep(.el-form-item__label)
    align-items center
    min-height 30px
    line-height 16px
    padding-right 10px
    font-size 12px
    color $syp-text-secondary

  :deep(.el-form-item__content)
    min-height 30px
    line-height 16px
    gap 6px

  :deep(.cookie-form-item .el-form-item__content)
    display flex
    flex-direction column
    align-items stretch

  :deep(.cookie-textarea)
    width 100%

  :deep(.el-input__wrapper),
  :deep(.el-select__wrapper)
    min-height 30px
    padding 0 8px
    border-radius 8px

  :deep(.el-textarea__inner)
    padding 6px 8px
    border-radius 8px
    line-height 1.35

  :deep(.el-radio-group)
    display flex
    flex-wrap wrap
    gap 4px 12px

  :deep(.el-radio),
  :deep(.el-checkbox)
    margin-right 0
    min-height 22px

  :deep(.el-radio__label),
  :deep(.el-checkbox__label)
    padding-left 4px
    font-size 12px

  :deep(.el-radio__inner),
  :deep(.el-checkbox__inner)
    width 13px
    height 13px

  :deep(.el-alert)
    --el-alert-padding 6px 8px
    border-radius 8px

  :deep(.el-alert__title)
    font-size 12px
    line-height 1.35

  :deep(.el-button)
    min-height 30px
    padding 0 12px
    border-radius 8px

  :deep(a)
    line-height 1.35
    font-size 12px

  :deep(.m-2),
  :deep(.ml-4)
    margin 0

  :deep(.top-tip)
    margin 4px 0

  :deep(.el-form-item:last-child)
    margin-bottom 2px
</style>
