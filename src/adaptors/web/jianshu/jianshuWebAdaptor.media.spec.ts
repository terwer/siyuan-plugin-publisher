/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { MediaObject } from "zhi-blog-api"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { JianshuConfig } from "~/src/adaptors/web/jianshu/jianshuConfig.ts"
import { JianshuWebAdaptor } from "~/src/adaptors/web/jianshu/jianshuWebAdaptor.ts"

describe("JianshuWebAdaptor 图片上传契约", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("uploadFile 获取上传凭证后返回简书图床 URL", async () => {
    const api = new JianshuWebAdaptor(new PublisherAppInstance(), new JianshuConfig("", "cookie"))
    const platformUrl = "https://upload-images.jianshu.io/upload_images/key-1.png"
    const jianshuFetch = vi.spyOn(api as any, "jianshuFetch").mockResolvedValue({
      token: "qiniu-token",
      key: "key-1",
    })
    const jianshuFormFetch = vi.spyOn(api as any, "jianshuFormFetch").mockResolvedValue({ url: platformUrl })

    const result = await api.uploadFile(new MediaObject("remote.png", "image/png", new Uint8Array([1, 2, 3])))

    expect(String(jianshuFetch.mock.calls[0][0])).toContain("upload_images/token.json?filename=remote.png")
    expect(jianshuFormFetch).toHaveBeenCalledTimes(1)
    expect(result).toEqual({
      id: "key-1",
      object_key: "key-1",
      url: platformUrl,
    })
  })
})
