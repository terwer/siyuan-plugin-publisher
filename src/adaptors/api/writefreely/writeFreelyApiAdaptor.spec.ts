/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"
import { Post, PostStatusEnum } from "zhi-blog-api"
import type { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { WriteFreelyApiAdaptor } from "~/src/adaptors/api/writefreely/writeFreelyApiAdaptor.ts"
import { WriteFreelyConfig } from "~/src/adaptors/api/writefreely/writeFreelyConfig.ts"

const fetchJson = vi.hoisted(() => vi.fn())
vi.mock("~/src/adaptors/api/base/baseBlogApi.ts", () => ({
  BaseBlogApi: class {
    constructor(_app: unknown, protected cfg: WriteFreelyConfig) {}
    apiFetch = fetchJson
  },
}))
vi.mock("~/src/utils/nonVueI18n.ts", () => ({ translateNonVueI18n: (key: string) => key }))

const home = "https://example.test/writing/"
const id = "abcd123456"
const token = "fake-test-token"
const body = "# Hello\n\n![Example](https://images.example.test/example.png)"
const result = (data: unknown, status = 200) => ({
  status,
  body: Buffer.from(JSON.stringify({ code: status, data })).toString("base64"),
})
const target = () => result({ alias: "my-blog" })
const post = () => Object.assign(new Post(), { title: "Hello", description: body })

let cfg: WriteFreelyConfig
let api: WriteFreelyApiAdaptor
beforeEach(() => {
  fetchJson.mockReset()
  cfg = Object.assign(new WriteFreelyConfig(), { home, password: token, blogid: "my-blog" })
  api = new WriteFreelyApiAdaptor({} as PublisherAppInstance, cfg)
})

describe("WriteFreelyApiAdaptor", () => {
  it("loads account collections with token auth through the existing SiYuan transport", async () => {
    fetchJson.mockResolvedValueOnce(result([{ alias: "my-blog", title: "My Blog" }, { alias: "second" }]))
    const blogs = await api.getUsersBlogs()
    expect(blogs.map(({ blogid, blogName }) => [blogid, blogName])).toEqual([["my-blog", "My Blog"], ["second", "second"]])
    expect(fetchJson).toHaveBeenCalledWith(
      `${home}api/me/collections`, [{ Authorization: `Token ${token}`, Accept: "application/json" }],
      undefined, "GET", "application/json", true, "text", "base64"
    )
  })

  it.each([
    "https://example.test/writing/hello",
    "https://example.test/writing/my-blog/hello",
  ])("uses the server's canonical URL (%s) and updates/deletes by remote post ID", async (url) => {
    fetchJson.mockResolvedValueOnce(target()).mockResolvedValueOnce(result({ id, url }, 201))
      .mockResolvedValueOnce(result({ id, title: "Hello", body }))
      .mockResolvedValueOnce(result({ id }))
      .mockResolvedValueOnce({ status: 204, body: "" })
    const ref = await api.newPost(post())
    expect(await api.getPreviewUrl(ref)).toBe(url)
    expect(await api.getPost(ref)).toMatchObject({ postid: ref, title: "Hello", description: body })
    cfg.blogid = "another-blog"
    expect(await api.editPost(ref, post())).toBe(true)
    expect(await api.deletePost(ref)).toBe(true)
    const requests = fetchJson.mock.calls.map(([url, , data, method]) => [url, method, data && JSON.parse(data)])
    expect(requests).toEqual([
      [`${home}api/collections/my-blog`, "GET", undefined],
      [`${home}api/collections/my-blog/posts`, "POST", { title: "Hello", body }],
      [`${home}api/posts/${id}`, "GET", undefined],
      [`${home}api/posts/${id}`, "POST", { title: "Hello", body }],
      [`${home}api/posts/${id}`, "DELETE", undefined],
    ])
  })

  it("requires a target blog; cannot publish drafts or set article visibility", async () => {
    cfg.blogid = ""
    expect(await api.validatePublish()).toMatchObject({ canPublish: false })
    await expect(api.newPost(post())).rejects.toThrow(/collection/)
    cfg.blogid = "my-blog"
    const draft = Object.assign(post(), { post_status: PostStatusEnum.PostStatusEnum_Draft })
    await expect(api.newPost(draft)).rejects.toThrow(/publishOnly/)
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it("keeps request errors actionable without exposing tokens or raw response bodies", async () => {
    fetchJson.mockRejectedValueOnce(Object.assign(new Error(`body included ${token}`), { status: 401 }))
    await expect(api.checkAuth()).rejects.toThrow(/^setting\.writefreely\.error\.auth$/)
    fetchJson.mockResolvedValueOnce(result([]))
    await expect(api.checkAuth()).rejects.toThrow(/noCollections/)
  })

  it("rejects unsafe returned links and does not update an article on a different configured instance", async () => {
    fetchJson.mockResolvedValueOnce(target()).mockResolvedValueOnce(result({ id, url: "javascript:alert(1)" }, 201))
    await expect(api.newPost(post())).rejects.toThrow(/response/)
    fetchJson.mockResolvedValueOnce(target()).mockResolvedValueOnce(result({ id, url: `${home}my-blog/hello` }, 201))
    const ref = await api.newPost(post())
    cfg.home = "https://new.example.test/"
    await expect(api.editPost(ref, post())).rejects.toThrow(/changedInstance/)
    expect(fetchJson).toHaveBeenCalledTimes(4)
  })

  it("does not create a post when the API cannot read the selected collection", async () => {
    fetchJson.mockRejectedValueOnce(Object.assign(new Error("Protected collection"), { status: 403 }))
    await expect(api.newPost(post())).rejects.toThrow(/auth/)
    expect(fetchJson).toHaveBeenCalledTimes(1)
    expect(fetchJson.mock.calls[0][3]).toBe("GET")
  })

  it("does not treat a login page as a successful deletion", async () => {
    fetchJson.mockResolvedValueOnce(target()).mockResolvedValueOnce(result({ id, url: `${home}my-blog/hello` }, 201))
    const ref = await api.newPost(post())
    fetchJson.mockResolvedValueOnce({ status: 200, body: Buffer.from("<html>Login</html>").toString("base64") })
    await expect(api.deletePost(ref)).rejects.toThrow(/response/)
  })
})
