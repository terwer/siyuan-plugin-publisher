import { computed, reactive } from "vue"
import { JsonUtil, ObjectUtil, StrUtil } from "zhi-common"
import WidgetPageUtils from "~/siyuan/utils/widgetPageUtils.ts"
import { usePublish } from "~/src/composables/usePublish.ts"
import { usePublishConfig } from "~/src/composables/usePublishConfig.ts"
import { useSiyuanApi } from "~/src/composables/useSiyuanApi.ts"
import { useAppI18n } from "~/src/ui/composables/useAppI18n.ts"
import { sortQuickPublish } from "~/src/ui/composables/platformOrdering.ts"
import {
  buildQuickPublishCaughtErrorText,
  buildQuickPublishErrorText,
  sanitizeQuickPublishText,
} from "~/src/ui/composables/quickPublishErrorText.ts"
import { notifyQuickPublishResult } from "~/src/ui/composables/useQuickPublishToast.ts"
import { usePublishValidation } from "~/src/ui/composables/usePublishValidation.ts"
import { DynamicConfig, DynamicJsonCfg, getDynPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { isShareOnlyPlatform } from "~/src/platforms/platformCapabilities.ts"
import { usePreferenceSettingStore } from "~/src/stores/usePreferenceSettingStore.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"
import { DYNAMIC_CONFIG_KEY } from "~/src/utils/constants.ts"
import { removeTitleNumber } from "~/src/utils/titleNumber.ts"
import { openPathOrUrl } from "~/src/utils/pathUtils.ts"
import { openBrowserWindow } from "~/src/utils/widgetUtils.ts"
import { PreviewOpenModeEnum } from "zhi-blog-api"

export interface QuickPublishPlatformItem {
  platformKey: string
  platformName: string
  platformIcon?: string
  isAuthorized: boolean
  isPublished: boolean
  tooltipText?: string
  displayOrder?: number
  isPublishReady?: boolean
}

type PublishStatus =
  | "idle"
  | "preparing"
  | "publishing"
  | "success"
  | "success_with_warnings"
  | "failed"
  | "preview_ready"
type PublishAction = "" | "publish" | "update" | "delete" | "preview"

export const useQuickPublish = () => {
  const { getSetting } = usePublishSettingStore()
  const { kernelApi } = useSiyuanApi()
  const { blogApi } = useSiyuanApi()
  const { getReadOnlyPublishPreferenceSetting } = usePreferenceSettingStore()
  const { t } = useAppI18n()
  const { doSinglePublish, doSingleDelete, doForceSingleDelete, initPublishMethods, getPostPreviewUrl } = usePublish()
  const { getPublishCfg, getPublishApi } = usePublishConfig()
  const publishValidation = usePublishValidation()
  const state = reactive({
    isLoading: true,
    pageId: "",
    docTitle: "",
    hasDocument: false,
    platformItems: [] as QuickPublishPlatformItem[],
    activePlatformKey: "",
    activePlatformName: "",
    previewLinkMap: {} as Record<string, string>,
    publishState: {
      status: "idle" as PublishStatus,
      platformKey: "",
      platformName: "",
      previewUrl: "",
      errMsg: "",
      errDetails: "",
      isPublishing: false,
      lastAction: "" as PublishAction,
      // 正常删除失败（如平台端文章已不存在）后置为 true，用于仅展示「强制删除」兜底按钮。
      // 正常状态下保持 false，避免误导用户把「解除本地关联」当作常规删除。
      canForceDelete: false,
    },
  })

  const pref = getReadOnlyPublishPreferenceSetting()

  const setPublishState = (partial: Partial<typeof state.publishState>) => {
    Object.assign(state.publishState, partial)
  }

  const emitPublishFeedback = () => {
    notifyQuickPublishResult(t, {
      status: state.publishState.status,
      platformName: state.publishState.platformName,
      lastAction: state.publishState.lastAction,
      errMsg: state.publishState.errMsg,
    })
  }

  const setActivePlatform = (item: QuickPublishPlatformItem) => {
    state.activePlatformKey = item.platformKey
    state.activePlatformName = item.platformName
    setPublishState({
      platformKey: item.platformKey,
      platformName: item.platformName,
    })
  }

  const updatePlatformPublishFlag = (platformKey: string, isPublished: boolean) => {
    const target = state.platformItems.find((item) => item.platformKey === platformKey)
    if (target) {
      target.isPublished = isPublished
    }
  }

  const setPreviewLink = (platformKey: string, link: string) => {
    if (!platformKey) {
      return
    }
    state.previewLinkMap[platformKey] = link
  }

  const resolvePreviewUrl = async (platformKey: string) => {
    const publishCfg = await getPublishCfg(platformKey)
    if (!publishCfg?.cfg) {
      throw new Error(t("quickPublish.error.previewConfigMissing"))
    }
    const api = await getPublishApi(platformKey, publishCfg.cfg)
    const previewUrl = await getPostPreviewUrl(api, state.pageId, publishCfg.cfg)
    return { api, previewUrl }
  }

  /**
   * 初始化快发视图。
   *
   * @param overridePageId - 可选的指定文档 id：管理页按行发布时传入，
   *   覆盖「当前文档」的默认来源；缺省仍取活动文档（`WidgetPageUtils.getPageId()`）。
   *   状态机中 `state.pageId` 为唯一发布维度，快发/单发均据此发布。
   */
  const init = async (overridePageId?: string) => {
    state.isLoading = true

    try {
      const pageId = StrUtil.isEmptyString(overridePageId ?? "")
        ? WidgetPageUtils.getPageId() ?? ""
        : (overridePageId as string)
      state.pageId = pageId
      state.hasDocument = !StrUtil.isEmptyString(pageId)

      const setting = await getSetting()
      const dynJsonCfg = JsonUtil.safeParse<DynamicJsonCfg>(setting[DYNAMIC_CONFIG_KEY], {} as DynamicJsonCfg)
      const dynamicConfigArray = dynJsonCfg?.totalCfg || []
      const enabledConfigArray = dynamicConfigArray.filter(
        (item) => item.isEnabled && !isShareOnlyPlatform(item.subPlatformType)
      )
      const postMeta = state.hasDocument ? ObjectUtil.getProperty(setting, pageId, {}) : {}
      const platformItems: QuickPublishPlatformItem[] = []

      for (const item of enabledConfigArray) {
        const postidKey = getDynPostidKey(item.platformKey)
        const postMetaValue = ObjectUtil.getProperty(postMeta, postidKey)
        const isAuthorized = item.isAuth === true
        let validation: { canPublish?: boolean; reason?: string } = {
          canPublish: false,
          reason: t("quickPublish.tooltip.unauthorized"),
        }
        if (isAuthorized) {
          try {
            validation = await publishValidation.validatePlatformPublish(item.platformKey)
          } catch {
            validation = { canPublish: false, reason: t("publishValidation.incomplete") }
          }
        }

        if (isAuthorized && validation.canPublish === true && !StrUtil.isEmptyString(postMetaValue)) {
          setPreviewLink(item.platformKey, String(postMetaValue))
        }

        const isPublishReady = isAuthorized && validation.canPublish === true

        platformItems.push({
          platformKey: item.platformKey,
          platformName: item.platformName,
          platformIcon: item.platformIcon,
          isAuthorized: isPublishReady,
          isPublished: isPublishReady && !StrUtil.isEmptyString(postMetaValue),
          tooltipText: isPublishReady ? "" : validation.reason || t("publishValidation.incomplete"),
          displayOrder: item.displayOrder,
          isPublishReady,
        })
      }

      state.platformItems = sortQuickPublish(platformItems)

      if (state.hasDocument) {
        try {
          const postInfo = await kernelApi.getBlockByID(pageId)
          const rawTitle = postInfo?.content ?? t("quickPublish.docTitle.untitled")
          state.docTitle = pref.value.fixTitle ? removeTitleNumber(rawTitle).replace(/\.md/g, "") : rawTitle
        } catch (e) {
          state.docTitle = t("quickPublish.docTitle.untitled")
        }
      } else {
        state.docTitle = t("quickPublish.docTitle.notDetected")
      }
    } catch (e) {
      state.docTitle = t("quickPublish.docTitle.notDetected")
      state.hasDocument = false
    } finally {
      state.isLoading = false
    }
  }

  const hasPlatforms = computed(() => state.platformItems.length > 0)
  const canPublish = computed(() => state.hasDocument && !state.publishState.isPublishing)

  const publishToPlatform = async (item: QuickPublishPlatformItem) => {
    if (!canPublish.value || !item.isAuthorized) {
      return
    }

    setActivePlatform(item)
    setPublishState({
      status: "preparing",
      errMsg: "",
      errDetails: "",
      previewUrl: "",
      isPublishing: true,
      lastAction: item.isPublished ? "update" : "publish",
      canForceDelete: false,
    })

    try {
      const publishCfg = await getPublishCfg(item.platformKey)
      if (!publishCfg?.cfg || !publishCfg?.dynCfg) {
        throw new Error(t("quickPublish.error.publishConfigMissing"))
      }
      const validation = await publishValidation.validatePlatformPublish(item.platformKey)
      if (validation.canPublish !== true) {
        throw new Error(validation.reason || t("publishValidation.incomplete"))
      }

      const siyuanPost = await blogApi.getPost(state.pageId)
      const preparedPost = await initPublishMethods.assignInitAttrs(siyuanPost, state.pageId, publishCfg, {
        followDocMetadata: true,
      })

      setPublishState({ status: "publishing" })

      const result = await doSinglePublish(item.platformKey, state.pageId, publishCfg, preparedPost)
      if (result?.status) {
        if (result.previewUrl) {
          setPreviewLink(item.platformKey, result.previewUrl)
        }
        updatePlatformPublishFlag(item.platformKey, true)
        // 发布成功但有图片上传错误时，设置为 success_with_warnings 状态
        const warningMsg = sanitizeQuickPublishText(result?.errMsg ?? "")
        const warningDetails = sanitizeQuickPublishText(result?.errDetails || result?.errMsg || "")
        const hasWarnings = !StrUtil.isEmptyString(warningMsg)
        setPublishState({
          status: hasWarnings ? "success_with_warnings" : "success",
          previewUrl: result.previewUrl ?? "",
          errMsg: warningMsg,
          errDetails: warningDetails,
          isPublishing: false,
        })
        emitPublishFeedback()
      } else {
        const errorText = buildQuickPublishErrorText({
          errMsg: result?.errMsg,
          errDetails: result?.errDetails,
          fallback: t("quickPublish.error.publishFailed"),
        })
        setPublishState({
          status: "failed",
          errMsg: errorText.summary,
          errDetails: errorText.details,
          previewUrl: "",
          isPublishing: false,
        })
        emitPublishFeedback()
      }
    } catch (error) {
      const errorText = buildQuickPublishCaughtErrorText(error, t("quickPublish.error.publishFailed"))
      setPublishState({
        status: "failed",
        errMsg: errorText.summary,
        errDetails: errorText.details,
        previewUrl: "",
        isPublishing: false,
      })
      emitPublishFeedback()
    }
  }

  const previewPlatform = async (item: QuickPublishPlatformItem, openImmediately = false) => {
    if (!state.hasDocument || state.publishState.isPublishing || !item.isPublished) {
      return
    }

    setActivePlatform(item)
    setPublishState({
      status: "preparing",
      errMsg: "",
      errDetails: "",
      previewUrl: "",
      isPublishing: true,
      lastAction: "preview",
      canForceDelete: false,
    })

    try {
      const { api, previewUrl } = await resolvePreviewUrl(item.platformKey)
      if (!previewUrl) {
        throw new Error(t("quickPublish.error.previewUrlMissing"))
      }

      setPreviewLink(item.platformKey, previewUrl)
      setPublishState({
        status: "preview_ready",
        previewUrl,
        errMsg: "",
        errDetails: "",
        isPublishing: false,
      })
      emitPublishFeedback()

      if (openImmediately) {
        // 会话绑定的查看链接（如公众号草稿编辑页）需在授权会话窗口内打开，否则会跳「请重新登录」。
        // 打开方式由适配器声明（默认 ExternalUrl/ExternalFile → 走统一打开），扩展点：适配器声明 previewOpenMode。
        if (api.previewOpenMode === PreviewOpenModeEnum.AppSession) {
          // forceElectronWindow=true：在 Electron 默认 session 窗口中打开（带授权 cookie），避免落到系统浏览器
          openBrowserWindow(previewUrl, undefined, undefined, undefined, false, true)
        } else {
          await openPathOrUrl(previewUrl, kernelApi)
        }
      }
    } catch (error) {
      const errorText = buildQuickPublishCaughtErrorText(error, t("quickPublish.error.previewUrlMissing"))
      setPublishState({
        status: "failed",
        errMsg: errorText.summary,
        errDetails: errorText.details,
        previewUrl: "",
        isPublishing: false,
      })
      emitPublishFeedback()
    }
  }

  const retryLastPublish = async () => {
    const key = state.activePlatformKey
    if (!key) {
      return
    }
    const item = state.platformItems.find((platform) => platform.platformKey === key)
    if (item) {
      await publishToPlatform(item)
    }
  }

  const deletePlatform = async (item: QuickPublishPlatformItem) => {
    if (!canPublish.value || !item.isAuthorized || !item.isPublished) {
      return
    }

    setActivePlatform(item)
    setPublishState({
      status: "preparing",
      errMsg: "",
      errDetails: "",
      previewUrl: "",
      isPublishing: true,
      lastAction: "delete",
    })

    try {
      const publishCfg = await getPublishCfg(item.platformKey)
      if (!publishCfg?.cfg || !publishCfg?.dynCfg) {
        throw new Error(t("quickPublish.error.deleteConfigMissing"))
      }

      const result = await doSingleDelete(item.platformKey, state.pageId, publishCfg)
      if (result?.status) {
        setPreviewLink(item.platformKey, "")
        updatePlatformPublishFlag(item.platformKey, false)
        setPublishState({
          status: "success",
          previewUrl: "",
          errMsg: "",
          errDetails: "",
          isPublishing: false,
          canForceDelete: false,
        })
        emitPublishFeedback()
      } else {
        const errorText = buildQuickPublishErrorText({
          errMsg: result?.errMsg,
          errDetails: result?.errDetails,
          fallback: t("quickPublish.error.deleteFailed"),
        })
        setPublishState({
          status: "failed",
          errMsg: errorText.summary,
          errDetails: errorText.details,
          previewUrl: "",
          isPublishing: false,
          // 删除失败：平台端文章可能已不存在，需要「强制删除」清理本地残留关联。
          canForceDelete: true,
        })
        emitPublishFeedback()
      }
    } catch (error) {
      const errorText = buildQuickPublishCaughtErrorText(error, t("quickPublish.error.deleteFailed"))
      setPublishState({
        status: "failed",
        errMsg: errorText.summary,
        errDetails: errorText.details,
        previewUrl: "",
        isPublishing: false,
        canForceDelete: true,
      })
      emitPublishFeedback()
    }
  }

  /**
   * 强制删除：仅清理本地发布关联（postid/属性/YAML），不调用平台 API。
   *
   * 用于正常删除失败的兜底场景——平台端文章已不存在（或 API 异常），
   * 只剩本地残留数据。强制删除只解除本地关联，让文档回到「未发布」。
   */
  const forceDeletePlatform = async (item: QuickPublishPlatformItem) => {
    if (!canPublish.value || !item.isAuthorized || !item.isPublished) {
      return
    }

    setActivePlatform(item)
    setPublishState({
      status: "preparing",
      errMsg: "",
      errDetails: "",
      previewUrl: "",
      isPublishing: true,
      lastAction: "delete",
      canForceDelete: false,
    })

    try {
      const publishCfg = await getPublishCfg(item.platformKey)
      if (!publishCfg?.cfg || !publishCfg?.dynCfg) {
        throw new Error(t("quickPublish.error.deleteConfigMissing"))
      }

      const result = await doForceSingleDelete(item.platformKey, state.pageId, publishCfg)
      if (!result) {
        throw new Error(t("quickPublish.error.deleteFailed"))
      }

      setPreviewLink(item.platformKey, "")
      updatePlatformPublishFlag(item.platformKey, false)
      setPublishState({
        status: "success",
        previewUrl: "",
        errMsg: "",
        errDetails: "",
        isPublishing: false,
        canForceDelete: false,
      })
      emitPublishFeedback()
    } catch (error) {
      const errorText = buildQuickPublishCaughtErrorText(error, t("quickPublish.error.deleteFailed"))
      setPublishState({
        status: "failed",
        errMsg: errorText.summary,
        errDetails: errorText.details,
        previewUrl: "",
        isPublishing: false,
        canForceDelete: true,
      })
      emitPublishFeedback()
    }
  }

  return {
    state,
    hasPlatforms,
    init,
    publishToPlatform,
    previewPlatform,
    retryLastPublish,
    deletePlatform,
    forceDeletePlatform,
  }
}
