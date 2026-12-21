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
import { WechatConfig } from "~/src/adaptors/web/wechat/wechatConfig.ts"
import { WechatWebAdaptor } from "~/src/adaptors/web/wechat/wechatWebAdaptor.ts"

const createAdaptor = () => {
  const cfg = new WechatConfig("", "cookie")
  cfg.metadata = {
    commonData: {
      data: {
        user_name: "wx-user",
        ticket: "ticket-value",
        time: "1720000000",
        t: "token-value",
      },
    },
  }
  return new WechatWebAdaptor(new PublisherAppInstance(), cfg)
}

describe("WechatWebAdaptor 图片上传契约", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("uploadFile 经 upload_material 上传并返回 cdn_url 作为图片地址", async () => {
    const api = createAdaptor()
    const platformUrl = "https://mmbiz.qpic.cn/mmbiz_png/abc/0?wx_fmt=png"
    const wechatFormFetch = vi.spyOn(api as any, "wechatFormFetch").mockResolvedValue({
      base_resp: { err_msg: "ok" },
      content: "media-content-id",
      cdn_url: platformUrl,
    })

    const result = await api.uploadFile(new MediaObject("remote.png", "image/png", new Uint8Array([1, 2, 3])))

    expect(String(wechatFormFetch.mock.calls[0][0])).toContain("action=upload_material")
    expect(result).toEqual({
      id: "media-content-id",
      object_key: "media-content-id",
      url: platformUrl,
    })
  })
})
