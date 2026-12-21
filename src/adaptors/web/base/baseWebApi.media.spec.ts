/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import { MediaObject, WebConfig } from "zhi-blog-api"
import { BaseWebApi } from "~/src/adaptors/web/base/baseWebApi.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"

class UploadContractWebApi extends BaseWebApi {
  private readonly uploadResult: any

  constructor(uploadResult: any) {
    super(new PublisherAppInstance(), new WebConfig("", ""))
    this.uploadResult = uploadResult
  }

  public async uploadFile(_mediaObject: MediaObject): Promise<any> {
    return this.uploadResult
  }
}

describe("BaseWebApi.newMediaObject 上传返回契约", () => {
  it("maps uploadFile url to attachment url and link so external image transfer can replace the publish copy", async () => {
    const platformUrl = "https://mmbiz.qpic.cn/mmbiz_png/abc/0?wx_fmt=png"
    const api = new UploadContractWebApi({ id: "media-1", article_id: "article-1", url: platformUrl })
    const media = new MediaObject("remote.png", "image/png", new Uint8Array([1, 2, 3]))

    const attachment = await api.newMediaObject(media)

    expect(attachment.url).toBe(platformUrl)
    expect(attachment.link).toBe(platformUrl)
    expect(attachment.attachment_id).toBe("media-1")
    expect(attachment.id).toBe("article-1")
    expect(attachment.title).toBe("remote.png")
  })

  it("keeps attachment fields empty when uploadFile returns no url", async () => {
    const api = new UploadContractWebApi({})
    const media = new MediaObject("remote.png", "image/png", new Uint8Array([1, 2, 3]))

    const attachment = await api.newMediaObject(media)

    expect(attachment.url).toBeUndefined()
    expect(attachment.link).toBeUndefined()
  })
})
