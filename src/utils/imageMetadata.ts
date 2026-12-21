/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

/**
 * 图片真实尺寸与文件大小元数据。
 */
export interface ImageMetadata {
  /** 图片固有宽度（像素） */
  width: number
  /** 图片固有高度（像素） */
  height: number
  /** 图片文件大小（字节） */
  sizeBytes?: number
}

/**
 * 归一化图片 URL，用于缓存键匹配。
 *
 * 去除首尾空白，并将协议相对地址 `//...` 统一补齐为 `https://...`。
 */
export const normalizeImageMetadataUrl = (url?: string | null): string => {
  const trimmed = String(url ?? "").trim()
  if (!trimmed) {
    return ""
  }
  return trimmed.startsWith("//") ? `https:${trimmed}` : trimmed
}

/**
 * 校验图片元数据是否包含有效的正整数宽高。
 */
export const isValidImageMetadata = (meta?: Partial<ImageMetadata> | null): meta is ImageMetadata => {
  if (!meta) {
    return false
  }
  const width = Number(meta.width)
  const height = Number(meta.height)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false
  }
  if (meta.sizeBytes !== undefined) {
    const size = Number(meta.sizeBytes)
    if (!Number.isFinite(size) || size <= 0) {
      return false
    }
  }
  return true
}

const readUint16BE = (bytes: Uint8Array, offset: number): number => {
  return (bytes[offset] << 8) | bytes[offset + 1]
}

const readUint16LE = (bytes: Uint8Array, offset: number): number => {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

const readUint24LE = (bytes: Uint8Array, offset: number): number => {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)
}

const readUint32BE = (bytes: Uint8Array, offset: number): number => {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  )
}

const readInt32LE = (bytes: Uint8Array, offset: number): number => {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  )
}

const matchesAscii = (bytes: Uint8Array, offset: number, text: string): boolean => {
  if (offset + text.length > bytes.length) {
    return false
  }
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) {
      return false
    }
  }
  return true
}

const parsePngDimensions = (bytes: Uint8Array): { width: number; height: number } | undefined => {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return undefined
  }
  const width = readUint32BE(bytes, 16)
  const height = readUint32BE(bytes, 20)
  return width > 0 && height > 0 ? { width, height } : undefined
}

const parseGifDimensions = (bytes: Uint8Array): { width: number; height: number } | undefined => {
  if (bytes.length < 10) {
    return undefined
  }
  if (!matchesAscii(bytes, 0, "GIF87a") && !matchesAscii(bytes, 0, "GIF89a")) {
    return undefined
  }
  const width = readUint16LE(bytes, 6)
  const height = readUint16LE(bytes, 8)
  return width > 0 && height > 0 ? { width, height } : undefined
}

const parseBmpDimensions = (bytes: Uint8Array): { width: number; height: number } | undefined => {
  if (bytes.length < 26 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    return undefined
  }
  const width = Math.abs(readInt32LE(bytes, 18))
  const height = Math.abs(readInt32LE(bytes, 22))
  return width > 0 && height > 0 ? { width, height } : undefined
}

const parseWebpDimensions = (bytes: Uint8Array): { width: number; height: number } | undefined => {
  if (bytes.length < 30 || !matchesAscii(bytes, 0, "RIFF") || !matchesAscii(bytes, 8, "WEBP")) {
    return undefined
  }

  // 有损 WebP (VP8 )
  if (matchesAscii(bytes, 12, "VP8 ")) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return undefined
    }
    const width = readUint16LE(bytes, 26) & 0x3fff
    const height = readUint16LE(bytes, 28) & 0x3fff
    return width > 0 && height > 0 ? { width, height } : undefined
  }

  // 无损 WebP (VP8L)
  if (matchesAscii(bytes, 12, "VP8L")) {
    if (bytes.length < 25 || bytes[20] !== 0x2f) {
      return undefined
    }
    const bits =
      bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)
    const width = (bits & 0x3fff) + 1
    const height = ((bits >> 14) & 0x3fff) + 1
    return width > 0 && height > 0 ? { width, height } : undefined
  }

  // 扩展 WebP (VP8X)
  if (matchesAscii(bytes, 12, "VP8X")) {
    const width = readUint24LE(bytes, 24) + 1
    const height = readUint24LE(bytes, 27) + 1
    return width > 0 && height > 0 ? { width, height } : undefined
  }

  return undefined
}

const isJpegSofMarker = (marker: number): boolean => {
  return (
    marker >= 0xc0 &&
    marker <= 0xcf &&
    marker !== 0xc4 &&
    marker !== 0xc8 &&
    marker !== 0xcc
  )
}

const parseJpegDimensions = (bytes: Uint8Array): { width: number; height: number } | undefined => {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return undefined
  }

  let offset = 2
  while (offset < bytes.length) {
    // 查找段前缀 0xFF
    while (offset < bytes.length && bytes[offset] !== 0xff) {
      offset++
    }
    // 跳过连续的填充 0xFF
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++
    }
    if (offset >= bytes.length) {
      break
    }

    const marker = bytes[offset]
    offset++

    // EOI 或 SOS（图像数据开始）停止扫描
    if (marker === 0xd9 || marker === 0xda) {
      break
    }
    // 无长度字段的独立标记（RST0..RST7、TEM）
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue
    }

    if (offset + 2 > bytes.length) {
      break
    }
    const segmentLength = readUint16BE(bytes, offset)
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      break
    }

    if (isJpegSofMarker(marker)) {
      if (offset + 7 > bytes.length) {
        return undefined
      }
      const height = readUint16BE(bytes, offset + 3)
      const width = readUint16BE(bytes, offset + 5)
      return width > 0 && height > 0 ? { width, height } : undefined
    }

    offset += segmentLength
  }

  return undefined
}

const parseSvgLength = (raw?: string): number | undefined => {
  if (!raw) {
    return undefined
  }
  const trimmed = raw.trim()
  if (trimmed.endsWith("%")) {
    return undefined
  }
  const match = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)(?:px)?$/i)
  if (!match) {
    return undefined
  }
  const num = Math.round(Number(match[1]))
  return Number.isFinite(num) && num > 0 ? num : undefined
}

const parseSvgDimensions = (bytes: Uint8Array): { width: number; height: number } | undefined => {
  const sampleLength = Math.min(bytes.length, 4096)
  let header = ""
  for (let i = 0; i < sampleLength; i++) {
    header += String.fromCharCode(bytes[i])
  }
  const svgTagMatch = header.match(/<svg\b[^>]*>/i)
  if (!svgTagMatch) {
    return undefined
  }
  const tag = svgTagMatch[0]
  const widthAttr = tag.match(/\bwidth\s*=\s*["']([^"']+)["']/i)?.[1]
  const heightAttr = tag.match(/\bheight\s*=\s*["']([^"']+)["']/i)?.[1]
  const width = parseSvgLength(widthAttr)
  const height = parseSvgLength(heightAttr)
  if (width && height) {
    return { width, height }
  }

  const viewBox = tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1]
  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map((item) => Number(item))
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
      const vbWidth = Math.round(parts[2])
      const vbHeight = Math.round(parts[3])
      if (vbWidth > 0 && vbHeight > 0) {
        return { width: vbWidth, height: vbHeight }
      }
    }
  }

  return undefined
}

/**
 * 从图片二进制字节流解析真实像素宽高与文件字节大小。
 *
 * 支持 PNG / JPEG / GIF / WebP (VP8/VP8L/VP8X) / BMP / SVG；
 * 无法识别或数据不完整时返回 `undefined`。
 */
export const parseImageMetadataFromBytes = (bytes?: Uint8Array | null): ImageMetadata | undefined => {
  if (!bytes || bytes.byteLength === 0) {
    return undefined
  }

  const dimensions =
    parsePngDimensions(bytes) ??
    parseJpegDimensions(bytes) ??
    parseGifDimensions(bytes) ??
    parseWebpDimensions(bytes) ??
    parseBmpDimensions(bytes) ??
    parseSvgDimensions(bytes)

  if (!dimensions) {
    return undefined
  }

  const width = Math.round(dimensions.width)
  const height = Math.round(dimensions.height)
  if (width <= 0 || height <= 0) {
    return undefined
  }

  return {
    width,
    height,
    sizeBytes: bytes.byteLength,
  }
}
