/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { MediaObject, Post, PostStatusEnum } from "zhi-blog-api"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { WordpressConfig } from "~/src/adaptors/api/wordpress/wordpressConfig.ts"
import { WordpressRestApiAdaptor } from "~/src/adaptors/api/wordpress/wordpressRestApiAdaptor.ts"
import { toWordpressDateGmt } from "~/src/adaptors/api/wordpress/wordpressShared.ts"
import type { FeaturedImagePost } from "~/src/utils/featuredImage.ts"

const createAdaptor = (homeAddr: string = "https://demo.example.com") => {
  const cfg = new WordpressConfig(homeAddr, "user", "pass")
  const api = new WordpressRestApiAdaptor(new PublisherAppInstance(), cfg)
  const apiFetchWithResponse = vi.fn()
  const apiFormFetch = vi.fn()
  const pushMsg = vi.fn(async () => undefined)
  const readFileToBase64 = vi.fn(async () => ({
    imageName: "cover.png",
    mimeType: "image/png",
    imageBase64: "R0lGODlhAQABAAAAACw=",
  }))
  const loggerWarn = vi.fn()
  ;(api as any).apiFetchWithResponse = apiFetchWithResponse
  ;(api as any).apiFormFetch = apiFormFetch
  ;(api as any).baseExtendApi.pushMsg = pushMsg
  ;(api as any).baseExtendApi.readFileToBase64 = readFileToBase64
  ;(api as any).logger.warn = loggerWarn

  return { api, cfg, apiFetchWithResponse, apiFormFetch, pushMsg, readFileToBase64, loggerWarn }
}

const ok = (data: any, headers: Record<string, string> = {}, status: number = 200) => ({
  data,
  status,
  headers,
  transport: "test",
})

const wpError = (code: string, message: string, status: number, extraData: Record<string, any> = {}) => ({
  code,
  message,
  data: { status, ...extraData },
})

const thrownHttpError = (status: number, body: any): Error => {
  const error = new Error(typeof body === "string" ? body : JSON.stringify(body)) as any
  error.status = status
  return error
}

const createPost = (extra: Partial<Post & FeaturedImagePost> = {}): Post => {
  const post = new Post()
  post.title = "测试标题"
  post.description = "<p>正文</p>"
  post.mt_excerpt = "摘要"
  post.wp_slug = "test-slug"
  post.dateCreated = new Date("2020-01-02T03:04:05Z")
  post.categories = []
  post.mt_keywords = ""
  post.originalId = ""
  post.wp_password = ""
  return Object.assign(post, extra)
}

const createWpPost = (id: number = 101, extra: Record<string, any> = {}) => ({
  id,
  date_gmt: "2026-12-20T10:20:30",
  modified_gmt: "2026-12-21T11:22:33",
  slug: `post-${id}`,
  status: "publish",
  link: `https://demo.example.com/post-${id}/`,
  title: { raw: `原始标题${id}`, rendered: `渲染标题${id}` },
  content: { raw: `<p>原始正文${id}</p>`, rendered: `<p>渲染正文${id}</p>` },
  excerpt: { raw: `原始摘要${id}`, rendered: `渲染摘要${id}` },
  categories: [1],
  tags: [5],
  meta: { siyuanid: "doc-origin-1" },
  _embedded: {
    "wp:term": [
      [{ id: 1, name: "分类A", taxonomy: "category" }],
      [{ id: 5, name: "标签A", taxonomy: "post_tag" }],
    ],
  },
  ...extra,
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("WordpressRestApiAdaptor 认证与错误提示", () => {
  it("checkAuth 使用 Basic Auth 与 Accept JSON 请求 users/me", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 1, name: "Admin", roles: ["administrator"] }))

    await expect(api.checkAuth()).resolves.toBe(true)

    expect(apiFetchWithResponse).toHaveBeenCalledTimes(1)
    const call = apiFetchWithResponse.mock.calls[0]
    expect(call[0]).toBe("https://demo.example.com/wp-json/wp/v2/users/me?context=edit")
    expect(call[3]).toBe("GET")
    const headers = call[1][0]
    expect(headers.Authorization).toBe("Basic dXNlcjpwYXNz")
    expect(headers.Accept).toBe("application/json")
  })

  it("checkAuth 将 401 rest_not_logged_in 转为应用程序密码提示", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockRejectedValueOnce(
      thrownHttpError(401, wpError("rest_not_logged_in", "Sorry, you are not allowed to edit this post.", 401))
    )

    let caught: any
    try {
      await api.checkAuth()
    } catch (e) {
      caught = e
    }

    expect(caught).toBeTruthy()
    expect(caught.message).toContain("应用程序密码")
    expect(caught.message).toContain("HTTPS")
    expect(caught.message).toContain("WP_ENVIRONMENT_TYPE=local")
    expect(caught.code).toBe("rest_not_logged_in")
    expect(caught.status).toBe(401)
  })

  it("checkAuth 识别响应体中的 401 错误对象", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(
      ok(wpError("rest_not_logged_in", "Sorry, you are not allowed.", 401))
    )

    await expect(api.checkAuth()).rejects.toThrow(/应用程序密码/)
  })

  it("401/403 与 rest_cannot_* 给出可操作中文提示", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok(wpError("rest_forbidden", "Sorry, you are not allowed.", 403)))
    await expect(api.checkAuth()).rejects.toThrow(/权限不足/)

    apiFetchWithResponse.mockResolvedValueOnce(
      ok(wpError("rest_cannot_create", "Sorry, you are not allowed to create posts.", 403))
    )
    await expect(api.checkAuth()).rejects.toThrow(/权限不足/)
  })

  it("checkAuth 遇到 HTML 响应时路由回退一次并给出固定链接/安全插件提示", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    const html = "<!doctype html><html><head><title>登录</title></head><body>login</body></html>"
    apiFetchWithResponse.mockResolvedValueOnce(ok(html)).mockResolvedValueOnce(ok(html))

    let caught: any
    try {
      await api.checkAuth()
    } catch (e) {
      caught = e
    }

    expect(caught).toBeTruthy()
    expect(caught.message).toContain("固定链接")
    expect(caught.message).toContain("安全插件")
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(2)
    expect(String(apiFetchWithResponse.mock.calls[0][0])).toContain("/wp-json/wp/v2/users/me")
    expect(String(apiFetchWithResponse.mock.calls[1][0])).toContain(
      "https://demo.example.com/?rest_route=/wp/v2/users/me"
    )
  })

  it("checkAuth 校验返回对象，拒绝非用户响应", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ "cors-received-headers": "{}" }))

    await expect(api.checkAuth()).rejects.toThrow(/未能获取当前用户信息/)
  })

  it("checkAuth 遇到 rest_no_route 给出路由提示", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    const error = wpError("rest_no_route", "No route was found matching the URL and request method.", 404)
    apiFetchWithResponse
      .mockResolvedValueOnce(ok(error))
      .mockResolvedValueOnce(ok(error))

    await expect(api.checkAuth()).rejects.toThrow(/固定链接/)
  })
})

describe("WordpressRestApiAdaptor 路由风格回退", () => {
  it("pretty 路由失败时切换到 plain 重试一次并缓存成功风格", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockRejectedValueOnce(thrownHttpError(404, "<html><body>Not Found</body></html>"))
      .mockResolvedValueOnce(ok({ id: 1, slug: "admin" }))

    await expect(api.checkAuth()).resolves.toBe(true)
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(2)
    expect(String(apiFetchWithResponse.mock.calls[0][0])).toContain("/wp-json/wp/v2/users/me")
    expect(String(apiFetchWithResponse.mock.calls[1][0])).toContain(
      "https://demo.example.com/?rest_route=/wp/v2/users/me"
    )

    apiFetchWithResponse.mockClear()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 1, slug: "admin" }))
    await expect(api.checkAuth()).resolves.toBe(true)
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(1)
    expect(String(apiFetchWithResponse.mock.calls[0][0])).toContain(
      "https://demo.example.com/?rest_route=/wp/v2/users/me"
    )
  })

  it("rest_no_route 触发另一风格重试并返回分类", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(
        ok(wpError("rest_no_route", "No route was found matching the URL and request method.", 404))
      )
      .mockResolvedValueOnce(
        ok([{ id: 1, name: "新闻", parent: 0, description: "新闻分类" }], {
          "x-wp-total": "1",
          "x-wp-totalpages": "1",
        })
      )

    const categories = await api.getCategories()

    expect(categories).toHaveLength(1)
    expect(categories[0].categoryName).toBe("新闻")
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(2)
    expect(String(apiFetchWithResponse.mock.calls[1][0])).toContain(
      "https://demo.example.com/?rest_route=/wp/v2/categories"
    )
  })

  it("业务 404 不触发双倍请求", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockRejectedValueOnce(
      thrownHttpError(404, wpError("rest_post_invalid_id", "Invalid post ID.", 404))
    )

    let caught: any
    try {
      await api.getPost("999")
    } catch (e) {
      caught = e
    }

    expect(caught.message).toContain("Invalid post ID.")
    expect(caught.code).toBe("rest_post_invalid_id")
    expect(caught.status).toBe(404)
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(1)
  })

  it("空响应转为可读错误", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok(""))

    await expect(api.getRecentPostsCount()).rejects.toThrow(/空响应/)
  })
})

describe("WordpressRestApiAdaptor 站点与分页", () => {
  it("getUsersBlogs 组合根索引与 users/me", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(
        ok({ name: "Demo Site", url: "https://demo.example.com", home: "https://demo.example.com" })
      )
      .mockResolvedValueOnce(ok({ id: 7, name: "管理员", slug: "admin", roles: ["administrator"] }))

    const blogs = await api.getUsersBlogs()

    expect(blogs).toHaveLength(1)
    expect(blogs[0].blogid).toBe("wordpress")
    expect(blogs[0].blogName).toBe("Demo Site")
    expect(blogs[0].url).toBe("https://demo.example.com")
    expect(blogs[0].isAdmin).toBe(true)
    expect(blogs[0].xmlrpc).toBe("https://demo.example.com/xmlrpc.php")
    expect(apiFetchWithResponse.mock.calls[0][0]).toBe("https://demo.example.com/wp-json/")
    expect(String(apiFetchWithResponse.mock.calls[1][0])).toContain("/users/me?context=edit")
  })

  it("根索引失败不阻断用户信息读取", async () => {
    const { api, apiFetchWithResponse, loggerWarn } = createAdaptor()
    apiFetchWithResponse
      .mockRejectedValueOnce(thrownHttpError(500, "index unavailable"))
      .mockResolvedValueOnce(ok({ id: 7, name: "管理员", slug: "admin" }))

    const blogs = await api.getUsersBlogs()

    expect(blogs[0].blogName).toBe("管理员")
    expect(loggerWarn).toHaveBeenCalled()
  })

  it("getCategories 根据 X-WP-TotalPages 拉取全部分页并映射字段", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(
        ok([{ id: 1, name: "新闻", parent: 0, description: "新闻分类", link: "https://demo.example.com/news/" }], {
          "x-wp-total": "2",
          "x-wp-totalpages": "2",
        })
      )
      .mockResolvedValueOnce(
        ok([{ id: 2, name: "子分类", parent: 1, description: "" }], {
          "x-wp-total": "2",
          "x-wp-totalpages": "2",
        })
      )

    const categories = await api.getCategories()

    expect(categories).toHaveLength(2)
    expect(categories[0].categoryId).toBe("1")
    expect(categories[0].categoryName).toBe("新闻")
    expect(categories[0].parentId).toBe("0")
    expect(categories[0].description).toBe("新闻分类")
    expect(categories[0].htmlUrl).toBe("https://demo.example.com/news/")
    expect(categories[1].categoryId).toBe("2")
    expect(categories[1].parentId).toBe("1")
    expect(String(apiFetchWithResponse.mock.calls[0][0])).toContain("per_page=100&page=1")
    expect(String(apiFetchWithResponse.mock.calls[1][0])).toContain("page=2")
  })

  it("getTags 无响应头时按每页数量循环直到短页", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    const page1 = Array.from({ length: 100 }, (_, index) => ({
      id: index + 1,
      name: `标签${index + 1}`,
      description: "",
    }))
    apiFetchWithResponse
      .mockResolvedValueOnce(ok(page1))
      .mockResolvedValueOnce(ok([{ id: 101, name: "最后标签", description: "最后" }]))

    const tags = await api.getTags()

    expect(tags).toHaveLength(101)
    expect(tags[100].tagId).toBe("101")
    expect(tags[100].tagName).toBe("最后标签")
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(2)
    expect(String(apiFetchWithResponse.mock.calls[1][0])).toContain("page=2")
  })

  it("getRecentPostsCount 读取 X-WP-Total 响应头", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(
      ok([{ id: 1 }], { "x-wp-total": "37", "x-wp-totalpages": "37" })
    )

    await expect(api.getRecentPostsCount()).resolves.toBe(37)
    expect(String(apiFetchWithResponse.mock.calls[0][0])).toContain("/posts?per_page=1&page=1&context=edit")
  })

  it("getRecentPostsCount 从 cors-received-headers 读取数量并保留字段本身", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    const data: any = []
    data["cors-received-headers"] = JSON.stringify({ "X-WP-Total": "9" })
    apiFetchWithResponse.mockResolvedValueOnce({ data, status: 200, headers: {} })

    await expect(api.getRecentPostsCount()).resolves.toBe(9)
    expect(data["cors-received-headers"]).toBeDefined()
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(1)
  })

  it("getRecentPostsCount 无响应头时通过分页兜底计数", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ id: index + 1 }))
    apiFetchWithResponse
      .mockResolvedValueOnce(ok([{ id: 1 }]))
      .mockResolvedValueOnce(ok(firstPage))
      .mockResolvedValueOnce(ok([{ id: 101 }]))

    await expect(api.getRecentPostsCount()).resolves.toBe(101)
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(3)
  })

  it("getRecentPostsCount 关键字传给 search", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok([], { "x-wp-total": "0" }))

    await expect(api.getRecentPostsCount("hello")).resolves.toBe(0)
    expect(String(apiFetchWithResponse.mock.calls[0][0])).toContain("search=hello")
  })

  it("getRecentPosts 使用 0 基页码转 WP 1 基页码并回读 raw 字段", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok([createWpPost(101)]))

    const posts = await api.getRecentPosts(1, 1, "hello")

    expect(posts).toHaveLength(1)
    expect(posts[0].postid).toBe("101")
    expect(posts[0].title).toBe("原始标题101")
    expect(posts[0].description).toBe("<p>原始正文101</p>")
    expect(posts[0].mt_excerpt).toBe("原始摘要101")
    expect(posts[0].wp_slug).toBe("post-101")
    expect(posts[0].permalink).toBe("https://demo.example.com/post-101/")
    expect(posts[0].dateCreated?.toISOString()).toBe("2026-12-20T10:20:30.000Z")
    expect(posts[0].dateUpdated?.toISOString()).toBe("2026-12-21T11:22:33.000Z")
    expect(posts[0].post_status).toBe(PostStatusEnum.PostStatusEnum_Publish)
    expect(posts[0].isPublished).toBe(true)
    expect(posts[0].categories).toEqual(["分类A"])
    expect(posts[0].mt_keywords).toBe("标签A")
    expect(posts[0].originalId).toBe("doc-origin-1")

    const url = String(apiFetchWithResponse.mock.calls[0][0])
    expect(url).toContain("/posts?per_page=1&page=2&context=edit&_embed=wp:term&search=hello")
  })

  it("getRecentPosts 遇到 rest_post_invalid_page_number 返回空数组", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(
      ok(
        wpError(
          "rest_post_invalid_page_number",
          "The page number requested is larger than the number of pages available.",
          400
        )
      )
    )

    await expect(api.getRecentPosts(5, 3)).resolves.toEqual([])
  })
})

describe("WordpressRestApiAdaptor 文章回读", () => {
  it("getPost 使用 context=edit 与 _embed=wp:term 并解码全部字段", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok(createWpPost(101)))

    const post = await api.getPost("101")

    expect(String(apiFetchWithResponse.mock.calls[0][0])).toBe(
      "https://demo.example.com/wp-json/wp/v2/posts/101?context=edit&_embed=wp:term"
    )
    expect(post.postid).toBe("101")
    expect(post.title).toBe("原始标题101")
    expect(post.description).toBe("<p>原始正文101</p>")
    expect(post.mt_excerpt).toBe("原始摘要101")
    expect(post.categories).toEqual(["分类A"])
    expect(post.mt_keywords).toBe("标签A")
    expect(post.originalId).toBe("doc-origin-1")
  })

  it("getPost 在缺少 raw 时回退 rendered", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(
      ok(
        createWpPost(102, {
          title: { rendered: "仅渲染标题" },
          content: { rendered: "<p>仅渲染正文</p>" },
          excerpt: { rendered: "仅渲染摘要" },
          categories: [],
          tags: [],
          _embedded: undefined,
        })
      )
    )

    const post = await api.getPost("102")

    expect(post.title).toBe("仅渲染标题")
    expect(post.description).toBe("<p>仅渲染正文</p>")
    expect(post.mt_excerpt).toBe("仅渲染摘要")
    expect(post.categories).toEqual([])
    expect(post.mt_keywords).toBe("")
  })

  it("getPost 支持 useSlug 按 slug 查询", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok([createWpPost(55)]))

    const post = await api.getPost("hello-slug", true)

    const url = String(apiFetchWithResponse.mock.calls[0][0])
    expect(url).toContain("/posts?slug=hello-slug&context=edit&_embed=wp:term&per_page=1&page=1")
    expect(post.postid).toBe("55")
  })

  it("getPost useSlug 无结果时报错", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok([]))

    await expect(api.getPost("missing-slug", true)).rejects.toThrow(/未找到 WordPress 文章/)
  })

  it("getPost 在缺少嵌入术语时按 ID 补拉分类与标签名称", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(
        ok(
          createWpPost(103, {
            categories: [2],
            tags: [5],
            _embedded: undefined,
          })
        )
      )
      .mockResolvedValueOnce(ok([{ id: 2, name: "分类乙" }]))
      .mockResolvedValueOnce(ok([{ id: 5, name: "标签乙" }]))

    const post = await api.getPost("103")

    expect(post.categories).toEqual(["分类乙"])
    expect(post.mt_keywords).toBe("标签乙")
    expect(String(apiFetchWithResponse.mock.calls[1][0])).toContain(
      "/categories?include=2&per_page=100&context=edit"
    )
    expect(String(apiFetchWithResponse.mock.calls[2][0])).toContain(
      "/tags?include=5&per_page=100&context=edit"
    )
  })

  it("getPreviewUrl 替换 [postid] 占位符", async () => {
    const { api, cfg } = createAdaptor()
    await expect(api.getPreviewUrl("101")).resolves.toBe("/?p=101")

    cfg.previewUrl = "/post/[postid]/"
    await expect(api.getPreviewUrl("202")).resolves.toBe("/post/202/")
  })
})

describe("WordpressRestApiAdaptor 文章写入 payload", () => {
  it("newPost 组装完整 payload 并返回文章 ID", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(ok([{ id: 1, name: "分类A" }], { "x-wp-total": "1", "x-wp-totalpages": "1" }))
      .mockResolvedValueOnce(ok([{ id: 5, name: "标签A" }], { "x-wp-total": "1", "x-wp-totalpages": "1" }))
      .mockResolvedValueOnce(ok({ id: 101 }))

    const post = createPost({
      categories: ["分类A"],
      mt_keywords: "标签A",
      originalId: "doc-origin-1",
      wp_password: "secret",
    })
    await expect(api.newPost(post)).resolves.toBe("101")

    const postCall = apiFetchWithResponse.mock.calls[2]
    expect(postCall[0]).toBe("https://demo.example.com/wp-json/wp/v2/posts")
    expect(postCall[3]).toBe("POST")
    expect(postCall[2]).toEqual({
      title: "测试标题",
      content: "<p>正文</p>",
      excerpt: "摘要",
      slug: "test-slug",
      status: "publish",
      date_gmt: "2020-01-02T03:04:05",
      password: "secret",
      categories: [1],
      tags: [5],
      meta: { siyuanid: "doc-origin-1" },
    })
  })

  it("空 slug / password / 无来源 ID 时省略对应字段", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 55 }))

    const post = createPost({ wp_slug: "  ", wp_password: "", originalId: "" })
    await expect(api.newPost(post)).resolves.toBe("55")

    expect(apiFetchWithResponse).toHaveBeenCalledTimes(1)
    const payload = apiFetchWithResponse.mock.calls[0][2]
    expect(payload).not.toHaveProperty("slug")
    expect(payload).not.toHaveProperty("password")
    expect(payload).not.toHaveProperty("meta")
    expect(payload).not.toHaveProperty("tags")
    expect(payload.categories).toEqual([])
    expect(payload.status).toBe("publish")
  })

  it("发布状态规则：publish=false 草稿，publish=true 提升草稿，其余保留", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValue(ok({ id: 66 }))

    await api.newPost(createPost({ post_status: PostStatusEnum.PostStatusEnum_Private }), false)
    expect(apiFetchWithResponse.mock.calls[0][2].status).toBe("draft")

    apiFetchWithResponse.mockClear()
    apiFetchWithResponse.mockResolvedValue(ok({ id: 67 }))
    await api.newPost(createPost({ post_status: PostStatusEnum.PostStatusEnum_Draft }), true)
    expect(apiFetchWithResponse.mock.calls[0][2].status).toBe("publish")

    apiFetchWithResponse.mockClear()
    apiFetchWithResponse.mockResolvedValue(ok({ id: 68 }))
    await api.newPost(createPost({ post_status: PostStatusEnum.PostStatusEnum_Pending }), true)
    expect(apiFetchWithResponse.mock.calls[0][2].status).toBe("pending")
  })

  it("未来发布时间自动使用 future，future 但时间不在未来时降级并记录告警", async () => {
    const { api, apiFetchWithResponse, loggerWarn } = createAdaptor()
    const future = new Date(Date.now() + 10 * 60_000)
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 70 }))

    await api.newPost(createPost({ dateCreated: future }))
    const futurePayload = apiFetchWithResponse.mock.calls[0][2]
    expect(futurePayload.status).toBe("future")
    expect(futurePayload.date_gmt).toBe(toWordpressDateGmt(future))

    apiFetchWithResponse.mockClear()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 71 }))
    await api.newPost(
      createPost({
        post_status: PostStatusEnum.PostStatusEnum_Future,
        dateCreated: new Date(Date.now() - 60_000),
      })
    )
    const downgradedPayload = apiFetchWithResponse.mock.calls[0][2]
    expect(downgradedPayload.status).toBe("publish")
    expect(loggerWarn).toHaveBeenCalledWith(expect.stringContaining("降级为立即发布"))
  })

  it("自动创建不存在的分类与标签并转为 ID 数组", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(ok([], { "x-wp-total": "0", "x-wp-totalpages": "0" }))
      .mockResolvedValueOnce(ok({ id: 21, name: "新分类" }))
      .mockResolvedValueOnce(ok([], { "x-wp-total": "0", "x-wp-totalpages": "0" }))
      .mockResolvedValueOnce(ok({ id: 31, name: "新标签" }))
      .mockResolvedValueOnce(ok({ id: 102 }))

    await api.newPost(createPost({ categories: ["新分类"], mt_keywords: "新标签" }))

    expect(apiFetchWithResponse.mock.calls[0][3]).toBe("GET")
    expect(String(apiFetchWithResponse.mock.calls[0][0])).toContain("/categories?")
    expect(apiFetchWithResponse.mock.calls[1][0]).toBe("https://demo.example.com/wp-json/wp/v2/categories")
    expect(apiFetchWithResponse.mock.calls[1][2]).toEqual({ name: "新分类" })
    expect(apiFetchWithResponse.mock.calls[1][3]).toBe("POST")
    expect(apiFetchWithResponse.mock.calls[3][0]).toBe("https://demo.example.com/wp-json/wp/v2/tags")
    expect(apiFetchWithResponse.mock.calls[3][2]).toEqual({ name: "新标签" })
    const postPayload = apiFetchWithResponse.mock.calls[4][2]
    expect(postPayload.categories).toEqual([21])
    expect(postPayload.tags).toEqual([31])
  })

  it("term_exists 时取已有分类 ID", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(
        ok(wpError("term_exists", "A term with the name provided already exists.", 400, { term_id: 8 }))
      )
      .mockResolvedValueOnce(ok({ id: 103 }))

    await api.newPost(createPost({ categories: ["已存在分类"] }))

    const postPayload = apiFetchWithResponse.mock.calls[2][2]
    expect(postPayload.categories).toEqual([8])
  })

  it("term_exists 且未带 term_id 时按名称重新读取已有 ID", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(ok(wpError("term_exists", "A term with the name provided already exists.", 400)))
      .mockResolvedValueOnce(ok([{ id: 9, name: "已存在分类" }], { "x-wp-total": "1", "x-wp-totalpages": "1" }))
      .mockResolvedValueOnce(ok({ id: 104 }))

    await api.newPost(createPost({ categories: ["已存在分类"] }))

    expect(apiFetchWithResponse.mock.calls[2][3]).toBe("GET")
    const postPayload = apiFetchWithResponse.mock.calls[3][2]
    expect(postPayload.categories).toEqual([9])
  })

  it("分类创建失败时报错并中止发布", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(
        ok(wpError("rest_cannot_create", "Sorry, you are not allowed to create terms in this taxonomy.", 403))
      )

    await expect(api.newPost(createPost({ categories: ["无权限分类"] }))).rejects.toThrow(
      /创建 WordPress 分类「无权限分类」失败/
    )
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(2)
  })

  it("标签创建失败时报错并中止发布", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(
        ok(wpError("rest_cannot_create", "Sorry, you are not allowed to create terms in this taxonomy.", 403))
      )

    await expect(api.newPost(createPost({ mt_keywords: "无权限标签" }))).rejects.toThrow(
      /创建 WordPress 标签「无权限标签」失败/
    )
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(2)
  })

  it("editPost 更新指定文章并返回 true", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 101 }))

    await expect(api.editPost("101", createPost())).resolves.toBe(true)

    const call = apiFetchWithResponse.mock.calls[0]
    expect(call[0]).toBe("https://demo.example.com/wp-json/wp/v2/posts/101")
    expect(call[3]).toBe("POST")
    expect(call[2]).not.toHaveProperty("featured_media")
  })

  it("editPost 响应为空对象时视为失败", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({}))

    await expect(api.editPost("101", createPost())).rejects.toThrow(/更新文章失败/)
  })

  it("deletePost 使用 force=true 并识别失败响应", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 101, deleted: true }))

    await expect(api.deletePost("101")).resolves.toBe(true)
    const call = apiFetchWithResponse.mock.calls[0]
    expect(call[0]).toBe("https://demo.example.com/wp-json/wp/v2/posts/101?force=true")
    expect(call[3]).toBe("DELETE")

    apiFetchWithResponse.mockClear()
    apiFetchWithResponse.mockResolvedValueOnce(ok({}))
    await expect(api.deletePost("101")).rejects.toThrow(/删除文章失败/)
  })

  it("deletePost 保留 WordPress 业务错误", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockRejectedValueOnce(
      thrownHttpError(404, wpError("rest_post_invalid_id", "Invalid post ID.", 404))
    )

    let caught: any
    try {
      await api.deletePost("999")
    } catch (e) {
      caught = e
    }
    expect(caught.code).toBe("rest_post_invalid_id")
    expect(caught.message).toContain("Invalid post ID.")
  })

  it("newPost 响应缺少 ID 时报错", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({}))

    await expect(api.newPost(createPost())).rejects.toThrow(/未返回文章 ID/)
  })
})

describe("WordpressRestApiAdaptor 特色图片与媒体上传", () => {
  const mediaResponse = {
    id: 42,
    source_url: "https://demo.example.com/wp-content/uploads/cover.png",
    mime_type: "image/png",
    date_gmt: "2026-12-22T01:00:00",
    post: 0,
    title: { raw: "cover" },
    caption: { raw: "说明" },
    description: { raw: "描述" },
    media_details: {
      width: 640,
      height: 480,
      file: "2026/12/cover.png",
      filesize: 1234,
      sizes: [{ width: 150, height: 150 }],
    },
  }

  it("newPost 先上传特色图片再在 payload 写入 featured_media", async () => {
    const { api, apiFetchWithResponse, apiFormFetch, readFileToBase64 } = createAdaptor()
    apiFormFetch.mockResolvedValueOnce(mediaResponse)
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 201 }))

    const post = createPost({ featuredImage: "assets/cover.png" })
    await expect(api.newPost(post)).resolves.toBe("201")

    expect(readFileToBase64).toHaveBeenCalledWith(`${window.location.origin}/assets/cover.png`)
    expect(apiFormFetch).toHaveBeenCalledTimes(1)
    const formCall = apiFormFetch.mock.calls[0]
    expect(formCall[0]).toBe("https://demo.example.com/wp-json/wp/v2/media")
    expect(formCall[1][0].Authorization).toBe("Basic dXNlcjpwYXNz")
    expect(formCall[1][0].Accept).toBe("application/json")
    expect(formCall[1][0]["Content-Type"]).toBeUndefined()
    expect((formCall[2] as FormData).get("file")).toBeTruthy()
    expect((post as FeaturedImagePost).featuredImageAttachmentId).toBe("42")
    expect(apiFetchWithResponse.mock.calls[0][2].featured_media).toBe(42)
  })

  it("编辑清空特色图片时发送 featured_media=0，未触碰时省略", async () => {
    const { api, apiFetchWithResponse } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 101 }))

    await api.editPost("101", createPost({ featuredImageCleared: true }))
    expect(apiFetchWithResponse.mock.calls[0][2].featured_media).toBe(0)

    apiFetchWithResponse.mockClear()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 101 }))
    await api.editPost("101", createPost())
    expect(apiFetchWithResponse.mock.calls[0][2]).not.toHaveProperty("featured_media")

    apiFetchWithResponse.mockClear()
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 102 }))
    await api.newPost(createPost({ featuredImageCleared: true }))
    expect(apiFetchWithResponse.mock.calls[0][2]).not.toHaveProperty("featured_media")
  })

  it("特色图片上传失败不阻断正文发布", async () => {
    const { api, apiFetchWithResponse, apiFormFetch, pushMsg } = createAdaptor()
    apiFormFetch.mockRejectedValueOnce(new Error("上传接口异常"))
    apiFetchWithResponse.mockResolvedValueOnce(ok({ id: 202 }))
    const post = createPost({ featuredImage: "assets/cover.png" })

    await expect(api.newPost(post)).resolves.toBe("202")

    expect((post as FeaturedImagePost).featuredImageError).toContain("上传接口异常")
    expect(pushMsg).toHaveBeenCalledTimes(1)
    expect(apiFetchWithResponse.mock.calls[0][2]).not.toHaveProperty("featured_media")
  })

  it("newMediaObject 通过 multipart 上传并映射 Attachment 字段", async () => {
    const { api, apiFormFetch } = createAdaptor()
    apiFormFetch.mockResolvedValueOnce(JSON.stringify(mediaResponse))
    const media = new MediaObject("cover.png", "image/png", Buffer.from("image-bytes"))

    const attachment = await api.newMediaObject(media)

    const call = apiFormFetch.mock.calls[0]
    expect(call[0]).toBe("https://demo.example.com/wp-json/wp/v2/media")
    expect(call[1][0]["Content-Type"]).toBeUndefined()
    expect((call[2] as FormData).get("file")).toBeTruthy()
    expect(attachment.id).toBe("42")
    expect(attachment.attachment_id).toBe("42")
    expect(attachment.url).toBe("https://demo.example.com/wp-content/uploads/cover.png")
    expect(attachment.link).toBe("https://demo.example.com/wp-content/uploads/cover.png")
    expect(attachment.type).toBe("image/png")
    expect(attachment.title).toBe("cover")
    expect(attachment.caption).toBe("说明")
    expect(attachment.description).toBe("描述")
    expect(attachment.file).toBe("2026/12/cover.png")
    expect(attachment.metadata?.width).toBe(640)
    expect(attachment.metadata?.height).toBe(480)
    expect(attachment.metadata?.filesize).toBe(1234)
    expect(attachment.date_created_gmt?.toISOString()).toBe("2026-12-22T01:00:00.000Z")
  })

  it("newMediaObject 遇到 HTML 响应时回退另一路由风格", async () => {
    const { api, apiFormFetch } = createAdaptor()
    apiFormFetch
      .mockResolvedValueOnce("<!doctype html><html><body>login</body></html>")
      .mockResolvedValueOnce({ id: 88, source_url: "https://demo.example.com/b.png" })
    const media = new MediaObject("b.png", "image/png", Buffer.from("image-bytes"))

    const attachment = await api.newMediaObject(media)

    expect(apiFormFetch).toHaveBeenCalledTimes(2)
    expect(String(apiFormFetch.mock.calls[0][0])).toBe("https://demo.example.com/wp-json/wp/v2/media")
    expect(String(apiFormFetch.mock.calls[1][0])).toBe(
      "https://demo.example.com/?rest_route=/wp/v2/media"
    )
    expect(attachment.id).toBe("88")
  })

  it("newMediaObject 遇到被解析为空对象的 HTML 响应时回退另一路由风格", async () => {
    const { api, apiFormFetch } = createAdaptor()
    apiFormFetch
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ id: 89, source_url: "https://demo.example.com/c.png" })
    const media = new MediaObject("c.png", "image/png", Buffer.from("image-bytes"))

    const attachment = await api.newMediaObject(media)

    expect(apiFormFetch).toHaveBeenCalledTimes(2)
    expect(String(apiFormFetch.mock.calls[0][0])).toBe("https://demo.example.com/wp-json/wp/v2/media")
    expect(String(apiFormFetch.mock.calls[1][0])).toBe(
      "https://demo.example.com/?rest_route=/wp/v2/media"
    )
    expect(attachment.id).toBe("89")
    expect(attachment.url).toBe("https://demo.example.com/c.png")
  })

  it("newMediaObject 将 WordPress 错误响应转为可读错误", async () => {
    const { api, apiFormFetch } = createAdaptor()
    apiFormFetch.mockResolvedValueOnce(
      wpError("rest_upload_cannot_create", "Sorry, you are not allowed to upload media.", 403)
    )
    const media = new MediaObject("c.png", "image/png", Buffer.from("image-bytes"))

    await expect(api.newMediaObject(media)).rejects.toThrow(/权限不足/)
  })

  it("newMediaObject 响应缺少 ID 或 source_url 时报错", async () => {
    const { api, apiFormFetch } = createAdaptor()
    apiFormFetch.mockResolvedValueOnce({ id: 99 })
    const media = new MediaObject("d.png", "image/png", Buffer.from("image-bytes"))

    await expect(api.newMediaObject(media)).rejects.toThrow(/缺少附件 ID 或图片地址/)
  })
})

describe("WordpressRestApiAdaptor siyuanid meta 降级重试", () => {
  it("400 rest_invalid_param 且与 meta 相关时去掉 meta 重试并提示用户", async () => {
    const { api, apiFetchWithResponse, pushMsg } = createAdaptor()
    const payloads: any[] = []
    apiFetchWithResponse.mockImplementation(async (_url: string, _headers: any, body: any) => {
      payloads.push(body)
      if (payloads.length === 1) {
        return ok(
          wpError("rest_invalid_param", "Invalid parameter(s): meta", 400, {
            params: { meta: "meta is not a recognized property" },
          })
        )
      }
      return ok({ id: 300 })
    })

    const post = createPost({ originalId: "doc-meta-1" })
    await expect(api.newPost(post)).resolves.toBe("300")

    expect(payloads).toHaveLength(2)
    expect(payloads[0].meta).toEqual({ siyuanid: "doc-meta-1" })
    expect(payloads[1]).not.toHaveProperty("meta")
    expect(pushMsg).toHaveBeenCalledWith({
      msg: "siyuanid 未写入，需要在 WordPress 注册 post meta",
      timeout: 7000,
    })
  })

  it("插件链路抛出的 JSON 错误同样触发 meta 降级重试（编辑）", async () => {
    const { api, apiFetchWithResponse, pushMsg } = createAdaptor()
    const payloads: any[] = []
    let first = true
    apiFetchWithResponse.mockImplementation(async (_url: string, _headers: any, body: any) => {
      payloads.push(body)
      if (first) {
        first = false
        throw thrownHttpError(
          400,
          wpError("rest_invalid_param", "Invalid parameter(s): meta", 400, {
            params: { meta: "meta is not a recognized property" },
          })
        )
      }
      return ok({ id: 301 })
    })

    await expect(api.editPost("301", createPost({ originalId: "doc-meta-2" }))).resolves.toBe(true)

    expect(payloads).toHaveLength(2)
    expect(payloads[0].meta).toEqual({ siyuanid: "doc-meta-2" })
    expect(payloads[1]).not.toHaveProperty("meta")
    expect(pushMsg).toHaveBeenCalledTimes(1)
  })

  it("非 meta 相关的 400 不重试", async () => {
    const { api, apiFetchWithResponse, pushMsg } = createAdaptor()
    apiFetchWithResponse.mockResolvedValueOnce(
      ok(
        wpError("rest_invalid_param", "Invalid parameter(s): slug", 400, {
          params: { slug: "slug is invalid" },
        })
      )
    )

    await expect(api.newPost(createPost({ originalId: "doc-meta-3" }))).rejects.toThrow(/rest_invalid_param/)
    expect(apiFetchWithResponse).toHaveBeenCalledTimes(1)
    expect(pushMsg).not.toHaveBeenCalled()
  })
})
