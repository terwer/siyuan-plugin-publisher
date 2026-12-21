/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import {
  isValidImageMetadata,
  normalizeImageMetadataUrl,
  parseImageMetadataFromBytes,
} from "~/src/utils/imageMetadata.ts"

const createPngHeaderBytes = (width: number, height: number, extraBytes = 0): Uint8Array => {
  const bytes = new Uint8Array(24 + extraBytes)
  // PNG 魔数 + IHDR
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width, false)
  view.setUint32(20, height, false)
  return bytes
}

const createJpegBytes = (width: number, height: number, sofMarker = 0xc0): Uint8Array => {
  // SOI + APP0 (16 bytes) + SOF0/SOF2 + EOI
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, sofMarker, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ])
}

const createGifBytes = (width: number, height: number): Uint8Array => {
  const bytes = new Uint8Array(13)
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0) // GIF89a
  bytes[6] = width & 0xff
  bytes[7] = (width >> 8) & 0xff
  bytes[8] = height & 0xff
  bytes[9] = (height >> 8) & 0xff
  return bytes
}

const createWebpVp8Bytes = (width: number, height: number): Uint8Array => {
  const bytes = new Uint8Array(30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x20], 12) // "VP8 "
  bytes.set([0x9d, 0x01, 0x2a], 23)
  bytes[26] = width & 0xff
  bytes[27] = (width >> 8) & 0x3f
  bytes[28] = height & 0xff
  bytes[29] = (height >> 8) & 0x3f
  return bytes
}

const createWebpVp8lBytes = (width: number, height: number): Uint8Array => {
  const bytes = new Uint8Array(30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8)
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12) // "VP8L"
  bytes[20] = 0x2f
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14)
  bytes[21] = bits & 0xff
  bytes[22] = (bits >> 8) & 0xff
  bytes[23] = (bits >> 16) & 0xff
  bytes[24] = (bits >> 24) & 0xff
  return bytes
}

const createWebpVp8xBytes = (width: number, height: number): Uint8Array => {
  const bytes = new Uint8Array(30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8)
  bytes.set([0x56, 0x50, 0x38, 0x58], 12) // "VP8X"
  const w = width - 1
  const h = height - 1
  bytes[24] = w & 0xff
  bytes[25] = (w >> 8) & 0xff
  bytes[26] = (w >> 16) & 0xff
  bytes[27] = h & 0xff
  bytes[28] = (h >> 8) & 0xff
  bytes[29] = (h >> 16) & 0xff
  return bytes
}

const createBmpBytes = (width: number, height: number): Uint8Array => {
  const bytes = new Uint8Array(26)
  bytes[0] = 0x42 // B
  bytes[1] = 0x4d // M
  const view = new DataView(bytes.buffer)
  view.setInt32(18, width, true)
  view.setInt32(22, -height, true) // 负高度表示自上而下位图
  return bytes
}

describe("imageMetadata", () => {
  it("能够解析 PNG 真实宽高与字节数", () => {
    const bytes = createPngHeaderBytes(680, 986, 100)
    expect(parseImageMetadataFromBytes(bytes)).toEqual({
      width: 680,
      height: 986,
      sizeBytes: 124,
    })
  })

  it("能够解析 JPEG (SOF0 / SOF2) 真实宽高与字节数", () => {
    const baseline = createJpegBytes(1920, 1080, 0xc0)
    expect(parseImageMetadataFromBytes(baseline)).toEqual({
      width: 1920,
      height: 1080,
      sizeBytes: baseline.byteLength,
    })

    const progressive = createJpegBytes(750, 1334, 0xc2)
    expect(parseImageMetadataFromBytes(progressive)).toEqual({
      width: 750,
      height: 1334,
      sizeBytes: progressive.byteLength,
    })
  })

  it("能够解析 GIF / WebP(VP8/VP8L/VP8X) / BMP / SVG 真实宽高", () => {
    expect(parseImageMetadataFromBytes(createGifBytes(320, 240))).toMatchObject({ width: 320, height: 240 })
    expect(parseImageMetadataFromBytes(createWebpVp8Bytes(800, 450))).toMatchObject({ width: 800, height: 450 })
    expect(parseImageMetadataFromBytes(createWebpVp8lBytes(640, 960))).toMatchObject({ width: 640, height: 960 })
    expect(parseImageMetadataFromBytes(createWebpVp8xBytes(1200, 630))).toMatchObject({ width: 1200, height: 630 })
    expect(parseImageMetadataFromBytes(createBmpBytes(400, 300))).toMatchObject({ width: 400, height: 300 })

    const svgWithAttrs = new TextEncoder().encode('<svg width="480px" height="270px"></svg>')
    expect(parseImageMetadataFromBytes(svgWithAttrs)).toMatchObject({ width: 480, height: 270 })

    const svgWithViewBox = new TextEncoder().encode('<svg viewBox="0 0 1024 512"></svg>')
    expect(parseImageMetadataFromBytes(svgWithViewBox)).toMatchObject({ width: 1024, height: 512 })
  })

  it("空数据或损坏数据安全返回 undefined", () => {
    expect(parseImageMetadataFromBytes(undefined)).toBeUndefined()
    expect(parseImageMetadataFromBytes(new Uint8Array(0))).toBeUndefined()
    expect(parseImageMetadataFromBytes(new TextEncoder().encode("<html>403 Forbidden</html>"))).toBeUndefined()
    expect(parseImageMetadataFromBytes(createPngHeaderBytes(0, 986))).toBeUndefined()
  })

  it("URL 归一化与元数据校验行为正确", () => {
    expect(normalizeImageMetadataUrl(" //i0.hdslb.com/bfs/new_dyn/a.jpg ")).toBe(
      "https://i0.hdslb.com/bfs/new_dyn/a.jpg"
    )
    expect(isValidImageMetadata({ width: 680, height: 986, sizeBytes: 1024 })).toBe(true)
    expect(isValidImageMetadata({ width: 0, height: 986 })).toBe(false)
    expect(isValidImageMetadata({ width: 680, height: 986, sizeBytes: -1 })).toBe(false)
  })
})
