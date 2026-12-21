/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, it, expect } from "vitest"
import { BilibiliUtils } from "~/src/adaptors/web/bilibili/bilibiliUtils.ts"
import { ImageMetadata } from "~/src/utils/imageMetadata.ts"
import path from "path"

const loadLute = () => {
  // Vitest 4 下 __dirname 不再指向 spec 所在目录；path.resolve() 在测试运行时即仓库根目录
  const moduleBase = path.resolve()
  require(path.join(moduleBase, "public/libs/lute/lute-1.7.5-20230410.min.js"))
}

describe("BilibiliUtils", () => {
  it("genUploadId", () => {
    const uploadId = BilibiliUtils.genUploadId()
    expect(uploadId).toMatch(/^\d+_\d+_\d+$/)
  })

  it("parseMd", () => {
    loadLute()

    const md = "# 标题1"
    const result = BilibiliUtils.parseMd(md)
    expect(result.content.paragraphs[0].para_type).toBe(1)
  })

  it("parseMd: 图片段落使用 para_type=2（B 站图片段类型），未命中缓存时不写死 500x500", () => {
    loadLute()

    const md = "![cat](assets/cat-20260822153711-o2ho0mg.jpg)"
    const result = BilibiliUtils.parseMd(md)
    // 断言存在 para_type=2 且含图 URL 的段落
    const imageParagraph = result.content.paragraphs.find((p: any) => p.para_type === 2)
    expect(imageParagraph).toBeTruthy()
    expect(imageParagraph.pic.pics[0]).toEqual({
      url: "assets/cat-20260822153711-o2ho0mg.jpg",
    })
    const nativeImageOp = result.ops.find((op: any) => op.attributes?.["native-image"])
    expect(nativeImageOp?.attributes?.["native-image"]).toEqual({
      alt: "cat",
      url: "assets/cat-20260822153711-o2ho0mg.jpg",
      status: "loaded",
    })
    // 文本段落仍为 para_type=1
    const headingMd = BilibiliUtils.parseMd("# 标题1")
    expect(headingMd.content.paragraphs[0].para_type).toBe(1)
  })

  it("parseMd: 命中真实图片元数据时正确写入 native-image（字节）与 pic.pics（KB）", () => {
    loadLute()

    const portraitUrl = "https://i0.hdslb.com/bfs/new_dyn/portrait.png"
    const landscapeUrl = "//i0.hdslb.com/bfs/new_dyn/landscape.jpg"
    const metadataMap = new Map<string, ImageMetadata>([
      [portraitUrl, { width: 680, height: 986, sizeBytes: 102400 }],
      ["https://i0.hdslb.com/bfs/new_dyn/landscape.jpg", { width: 1920, height: 1080, sizeBytes: 256000 }],
    ])

    const md = `![竖图](${portraitUrl})\n\n![横图](${landscapeUrl})`
    const result = BilibiliUtils.parseMd(md, metadataMap)

    const nativeImages = result.ops
      .map((op: any) => op.attributes?.["native-image"])
      .filter(Boolean)
    expect(nativeImages).toEqual([
      {
        alt: "竖图",
        url: portraitUrl,
        width: 680,
        height: 986,
        size: 102400,
        status: "loaded",
      },
      {
        alt: "横图",
        url: landscapeUrl,
        width: 1920,
        height: 1080,
        size: 256000,
        status: "loaded",
      },
    ])

    const picParagraphs = result.content.paragraphs.filter((p: any) => p.para_type === 2)
    expect(picParagraphs).toHaveLength(2)
    expect(picParagraphs[0].pic.pics[0]).toEqual({
      url: portraitUrl,
      width: 680,
      height: 986,
      size: 100,
    })
    expect(picParagraphs[1].pic.pics[0]).toEqual({
      url: landscapeUrl,
      width: 1920,
      height: 1080,
      size: 250,
    })
  })

  it("extractImageUrls: 按出现顺序去重提取 Markdown 中的全部图片地址", () => {
    loadLute()

    const md = [
      "![a](https://example.com/1.png)",
      "文本段落",
      "![b](https://example.com/2.jpg)",
      "![dup](https://example.com/1.png)",
    ].join("\n\n")

    expect(BilibiliUtils.extractImageUrls(md)).toEqual([
      "https://example.com/1.png",
      "https://example.com/2.jpg",
    ])
  })
})
