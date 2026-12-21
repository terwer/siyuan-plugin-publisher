/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

const mockGetBlockAttrs = vi.hoisted(() => vi.fn(async () => ({ box: "nb" }) as Record<string, any>))
const mockGetPost = vi.hoisted(() => vi.fn(async () => ({ markdown: "from siyuan" })))
const mockGetPublisherPicgoManager = vi.hoisted(() => vi.fn())

vi.mock("~/src/composables/useSiyuanApi.ts", () => ({
  useSiyuanApi: () => ({
    siyuanConfig: { apiUrl: "http://kernel" },
    kernelApi: {
      getBlockAttrs: mockGetBlockAttrs,
    },
    blogApi: {
      getPost: mockGetPost,
    },
  }),
}))

vi.mock("~/src/composables/usePublisherPicgoManager.ts", () => ({
  getPublisherPicgoManager: mockGetPublisherPicgoManager,
  formatPublisherPicgoError: (error: unknown) => ({
    summary: String((error as any)?.message ?? error),
    details: "",
    fieldErrors: (error as any)?.errors ?? [],
  }),
}))

import { usePicgoBridge } from "~/src/composables/usePicgoBridge.ts"

const databaseTableMarkdown =
  "|图片|主键|\n| --- | --- |\n|![cat.png](assets/cat.png)|测试行|"
const remoteImage = "https://cdn.example.com/blog/remote-cat.png"

describe("usePicgoBridge.handlePicgo", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetBlockAttrs.mockResolvedValue({ box: "nb" })
    mockGetPost.mockResolvedValue({ markdown: "from siyuan" })
  })

  it("returns the markdown without touching the picgo runtime when the post has no images", async () => {
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", "plain markdown")

    expect(result.markdown).toBe("plain markdown")
    expect(result.warnings).toEqual([])
    expect(mockGetPublisherPicgoManager).not.toHaveBeenCalled()
    expect(mockGetBlockAttrs).not.toHaveBeenCalled()
  })

  it("does not upload remote-only posts when includeRemoteImages is off", async () => {
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", `![remote](${remoteImage})`)

    expect(result.markdown).toBe(`![remote](${remoteImage})`)
    expect(mockGetPublisherPicgoManager).not.toHaveBeenCalled()
  })

  it("uploads remote-only posts when includeRemoteImages is on", async () => {
    const uploadMarkdownImages = vi.fn(async () => ({
      flag: true,
      hasImages: true,
      mdContent: `![remote](https://bed.example.com/remote-cat.png)`,
      errmsg: "",
    }))
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", `![remote](${remoteImage})`, { includeRemoteImages: true })

    expect(mockGetBlockAttrs).toHaveBeenCalledWith("page-1")
    expect(uploadMarkdownImages).toHaveBeenCalledWith("page-1", { box: "nb" }, `![remote](${remoteImage})`, {
      includeRemoteImages: true,
    })
    expect(result.markdown).toContain("https://bed.example.com/remote-cat.png")
  })

  it("reads the post from siyuan when no markdown is provided and there are no images", async () => {
    mockGetPost.mockResolvedValueOnce({ markdown: "from siyuan" })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1")

    expect(mockGetPost).toHaveBeenCalledWith("page-1")
    expect(result.markdown).toBe("from siyuan")
    expect(mockGetPublisherPicgoManager).not.toHaveBeenCalled()
  })

  it("uploads database resource images and forwards the default includeRemoteImages=false option", async () => {
    const uploadMarkdownImages = vi.fn(async () => ({
      flag: true,
      hasImages: true,
      mdContent: databaseTableMarkdown.replace("assets/cat.png", "https://bed/cat.png"),
      errmsg: "",
    }))
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", databaseTableMarkdown)

    expect(mockGetBlockAttrs).toHaveBeenCalledWith("page-1")
    expect(uploadMarkdownImages).toHaveBeenCalledWith("page-1", { box: "nb" }, databaseTableMarkdown, {
      includeRemoteImages: false,
    })
    expect(result.markdown).toContain("https://bed/cat.png")
    expect(result.markdown).not.toContain("assets/cat.png")
  })

  it("maps already-uploaded bed URLs back to source URLs so PicGo reuses its file-map cache", async () => {
    const bedUrl = "https://bed.example.com/remote-cat.png"
    mockGetBlockAttrs.mockResolvedValueOnce({
      box: "nb",
      "custom-picgo-file-map-key": JSON.stringify({
        abc12345: {
          originUrl: remoteImage,
          url: bedUrl,
          isLocal: false,
        },
      }),
    })
    const uploadMarkdownImages = vi.fn(async (_pageId: string, _attrs: any, md: string) => ({
      flag: true,
      hasImages: true,
      mdContent: md.replace(remoteImage, bedUrl),
      errmsg: "",
    }))
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", `![remote](${bedUrl})`, { includeRemoteImages: true })

    // 传给 PicGo 的是源地址，PicGo 按源地址哈希命中缓存并返回已上传地址
    expect(uploadMarkdownImages).toHaveBeenCalledWith(
      "page-1",
      expect.objectContaining({ "custom-picgo-file-map-key": expect.any(String) }),
      `![remote](${remoteImage})`,
      { includeRemoteImages: true }
    )
    expect(result.markdown).toContain(bedUrl)
  })

  it("returns partial failures as warnings while keeping the replaced markdown", async () => {
    const uploadMarkdownImages = vi.fn(async () => ({
      flag: true,
      hasImages: true,
      mdContent: `![ok](https://bed.example.com/ok.png)`,
      errmsg: "图片上传失败: https://cdn.example.com/blog/bad.png",
    }))
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", `![ok](${remoteImage})`, { includeRemoteImages: true })

    expect(result.markdown).toContain("https://bed.example.com/ok.png")
    expect(result.warnings).toEqual(["图片上传失败: https://cdn.example.com/blog/bad.png"])
    expect(result.warningDetails).toHaveLength(1)
  })

  it("surfaces the picgo upload error when the library reports a failed image", async () => {
    const uploadMarkdownImages = vi.fn(async () => ({
      flag: false,
      hasImages: true,
      mdContent: databaseTableMarkdown,
      errmsg: "upload failed",
    }))
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    await expect(handlePicgo("page-1", databaseTableMarkdown)).rejects.toThrow("upload failed")
  })

  it("detects angle-bracket, protocol-relative and HTML <img> remote images for picgo 3.4.0", async () => {
    const markdown = [
      "![angle](<https://cdn.example.com/angle.png>)",
      "![proto](//cdn.example.com/proto.png)",
      '<img src="https://cdn.example.com/html.png" alt="html">',
    ].join("\n")
    const bedUrls: Record<string, string> = {
      "https://cdn.example.com/angle.png": "https://bed.example.com/angle.png",
      "//cdn.example.com/proto.png": "https://bed.example.com/proto.png",
      "https://cdn.example.com/html.png": "https://bed.example.com/html.png",
    }
    const uploadMarkdownImages = vi.fn(async (_pageId: string, _attrs: any, md: string) => {
      let replaced = md
      for (const [source, target] of Object.entries(bedUrls)) {
        replaced = replaced.split(source).join(target)
      }
      return { flag: true, hasImages: true, mdContent: replaced, errmsg: "" }
    })
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", markdown, { includeRemoteImages: true })

    expect(uploadMarkdownImages).toHaveBeenCalledWith("page-1", { box: "nb" }, markdown, {
      includeRemoteImages: true,
    })
    expect(result.markdown).toContain("https://bed.example.com/angle.png")
    expect(result.markdown).toContain("https://bed.example.com/proto.png")
    expect(result.markdown).toContain("https://bed.example.com/html.png")
    expect(result.markdown).not.toContain("cdn.example.com")
    expect(result.warnings).toEqual([])
  })

  it("keeps the full multi-image failure summary from picgo as one warning", async () => {
    const errmsg = [
      "图片上传失败: https://cdn.example.com/bad-1.png",
      "图片上传失败: https://cdn.example.com/bad-2.png",
    ].join("\n")
    const uploadMarkdownImages = vi.fn(async () => ({
      flag: true,
      hasImages: true,
      mdContent: "![ok](https://bed.example.com/ok.png)",
      errmsg,
    }))
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo("page-1", `![bad](https://cdn.example.com/bad-1.png)`, {
      includeRemoteImages: true,
    })

    expect(result.warnings).toEqual([errmsg])
    expect(result.warningDetails).toEqual([errmsg])
  })

  it("restores every bed URL in a multi-entry file map when includeRemoteImages is on", async () => {
    const sourceUrls = ["https://cdn.example.com/a.png", "https://cdn.example.com/b.png"]
    const bedUrls = ["https://bed.example.com/a.png", "https://bed.example.com/b.png"]
    mockGetBlockAttrs.mockResolvedValueOnce({
      box: "nb",
      "custom-picgo-file-map-key": JSON.stringify({
        hashA: { originUrl: sourceUrls[0], url: bedUrls[0], isLocal: false },
        hashB: { originUrl: sourceUrls[1], url: bedUrls[1], isLocal: false },
      }),
    })
    const uploadMarkdownImages = vi.fn(async (_pageId: string, _attrs: any, md: string) => ({
      flag: true,
      hasImages: true,
      mdContent: md.replace(sourceUrls[0], bedUrls[0]).replace(sourceUrls[1], bedUrls[1]),
      errmsg: "",
    }))
    mockGetPublisherPicgoManager.mockResolvedValueOnce({ uploadMarkdownImages })
    const { handlePicgo } = usePicgoBridge()

    const result = await handlePicgo(
      "page-1",
      `![a](${bedUrls[0]})\n![b](${bedUrls[1]})`,
      { includeRemoteImages: true }
    )

    expect(uploadMarkdownImages).toHaveBeenCalledWith(
      "page-1",
      expect.objectContaining({ "custom-picgo-file-map-key": expect.any(String) }),
      `![a](${sourceUrls[0]})\n![b](${sourceUrls[1]})`,
      { includeRemoteImages: true }
    )
    expect(result.markdown).toBe(`![a](${bedUrls[0]})\n![b](${bedUrls[1]})`)
  })
})
