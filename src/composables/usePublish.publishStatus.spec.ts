/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { Post, PostStatusEnum } from "zhi-blog-api"
import { usePublish } from "~/src/composables/usePublish.ts"
import { MethodEnum } from "~/src/models/methodEnum.ts"
import { AuthMode, PlatformType, SubPlatformType, type DynamicConfig } from "~/src/platforms/dynamicConfig.ts"
import type { IPublishCfg } from "~/src/types/IPublishCfg.ts"

const mockGetPublishApi = vi.hoisted(() => vi.fn())
const mockSiyuanGetPost = vi.hoisted(() => vi.fn())
const mockGetBlockAttrs = vi.hoisted(() => vi.fn())
const mockGetSingleBlockAttr = vi.hoisted(() => vi.fn())
const mockGetYamlAdaptor = vi.hoisted(() => vi.fn())

vi.mock("~/src/adaptors", () => ({
  default: {
    getYamlAdaptor: mockGetYamlAdaptor,
  },
}))

vi.mock("~/src/composables/usePublishConfig.ts", () => ({
  usePublishConfig: () => ({
    getPublishApi: mockGetPublishApi,
  }),
}))

vi.mock("~/src/composables/useSiyuanApi.ts", () => ({
  useSiyuanApi: () => ({
    isStorageViaSiyuanApi: () => false,
    kernelApi: {
      getBlockAttrs: mockGetBlockAttrs,
      getSingleBlockAttr: mockGetSingleBlockAttr,
      setSingleBlockAttr: vi.fn(),
      pushErrMsg: vi.fn(),
    },
    blogApi: { getPost: mockSiyuanGetPost },
  }),
}))

vi.mock("~/src/ui/composables/useAppI18n.ts", () => ({
  useAppI18n: () => ({ t: (key: string) => key }),
}))

vi.mock("~/src/stores/usePlatformMetadataStore.ts", () => ({
  usePlatformMetadataStore: () => ({ updatePlatformMetadata: vi.fn() }),
}))

vi.mock("element-plus", () => ({
  ElMessage: { success: vi.fn(), error: vi.fn() },
}))

const PLATFORM_KEY = "metaweblog_Cnblogs"
const DOC_ID = "20261222000000-issue1682"
const POSID_KEY = "custom-metaweblog_Cnblogs-post-id"

const createPublishCfg = (): IPublishCfg => {
  const dynCfg = {
    platformType: PlatformType.Metaweblog,
    subPlatformType: SubPlatformType.Metaweblog_Cnblogs,
    platformKey: PLATFORM_KEY,
    platformName: "博客园",
    authMode: AuthMode.API,
    isSys: false,
  } as DynamicConfig

  return {
    setting: {
      [DOC_ID]: {
        [POSID_KEY]: "23808105",
      },
    } as any,
    cfg: {
      posidKey: POSID_KEY,
      postStatusEnabled: true,
      publishTimeEnabled: false,
    } as any,
    dynCfg,
  } as IPublishCfg
}

const createSiyuanPost = (): Post => {
  const post = new Post()
  post.title = "思源标题"
  post.markdown = "# 正文"
  post.wp_slug = "siyuan-slug"
  return post
}

/** 模拟平台 getPost 反序列化出来的普通对象（保留 post_status 字段） */
const createPlatformPost = (status?: PostStatusEnum): Post => {
  return {
    ...new Post(),
    title: "平台文章标题",
    wp_slug: "platform-slug",
    post_status: status,
  } as Post
}

const initEditChain = async (status?: PostStatusEnum): Promise<Post> => {
  mockGetPublishApi.mockResolvedValue({
    getPost: vi.fn(async () => createPlatformPost(status)),
    getPreviewUrl: vi.fn(async () => "https://www.cnblogs.com/terwer/p/23808105.html"),
  })
  const { initPublishMethods } = usePublish()
  const publishCfg = createPublishCfg()
  const { mergedPost } = await initPublishMethods.doInitSinglePage(
    PLATFORM_KEY,
    DOC_ID,
    MethodEnum.METHOD_EDIT,
    publishCfg
  )
  return await initPublishMethods.assignInitAttrs(mergedPost, DOC_ID, publishCfg)
}

describe("usePublish init publish status (doInitSinglePage -> assignInitAttrs)", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    mockGetBlockAttrs.mockResolvedValue({})
    mockGetSingleBlockAttr.mockResolvedValue("")
    mockGetYamlAdaptor.mockResolvedValue(null)
    mockSiyuanGetPost.mockResolvedValue(createSiyuanPost())
  })

  it.each([
    ["draft", PostStatusEnum.PostStatusEnum_Draft],
    ["private", PostStatusEnum.PostStatusEnum_Private],
    ["pending", PostStatusEnum.PostStatusEnum_Pending],
    ["scheduled", PostStatusEnum.PostStatusEnum_Future],
  ])("preserves the platform %s status when editing", async (_label, status) => {
    const post = await initEditChain(status)

    expect(post.post_status).toBe(status)
  })

  it("keeps the publish status when editing an already published post", async () => {
    const post = await initEditChain(PostStatusEnum.PostStatusEnum_Publish)

    expect(post.post_status).toBe(PostStatusEnum.PostStatusEnum_Publish)
  })

  it("still defaults a new post to publish (Post constructor default) through the real init chain", async () => {
    mockGetPublishApi.mockResolvedValue({
      getPost: vi.fn(),
      getPreviewUrl: vi.fn(async () => ""),
    })
    const { initPublishMethods } = usePublish()
    const publishCfg = createPublishCfg()

    const { mergedPost } = await initPublishMethods.doInitSinglePage(
      PLATFORM_KEY,
      DOC_ID,
      MethodEnum.METHOD_ADD,
      publishCfg
    )
    const post = await initPublishMethods.assignInitAttrs(mergedPost, DOC_ID, publishCfg)

    expect(mergedPost.post_status).toBe(PostStatusEnum.PostStatusEnum_Publish)
    expect(post.post_status).toBe(PostStatusEnum.PostStatusEnum_Publish)
  })

  it("fills publish when the new post status is empty or undefined", async () => {
    const siyuanPost = createSiyuanPost()
    siyuanPost.post_status = undefined as any
    mockSiyuanGetPost.mockResolvedValue(siyuanPost)
    mockGetPublishApi.mockResolvedValue({
      getPost: vi.fn(),
      getPreviewUrl: vi.fn(async () => ""),
    })
    const { initPublishMethods } = usePublish()
    const publishCfg = createPublishCfg()

    const { mergedPost } = await initPublishMethods.doInitSinglePage(
      PLATFORM_KEY,
      DOC_ID,
      MethodEnum.METHOD_ADD,
      publishCfg
    )
    const post = await initPublishMethods.assignInitAttrs(mergedPost, DOC_ID, publishCfg)

    expect(post.post_status).toBe(PostStatusEnum.PostStatusEnum_Publish)
  })

  it("fills publish when the incoming post has an empty string status", async () => {
    const { initPublishMethods } = usePublish()
    const publishCfg = createPublishCfg()
    const doc = createSiyuanPost()
    doc.wp_slug = "slug"
    doc.post_status = "" as any

    const post = await initPublishMethods.assignInitSlug(doc, DOC_ID, publishCfg)

    expect(post.post_status).toBe(PostStatusEnum.PostStatusEnum_Publish)
  })
})
