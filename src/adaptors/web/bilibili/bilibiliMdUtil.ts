/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2024-2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { PublisherLuteInstance } from "~/src/publisherLuteInstance.ts"
import { JsonUtil } from "zhi-common"
import {
  ImageMetadata,
  isValidImageMetadata,
  normalizeImageMetadataUrl,
} from "~/src/utils/imageMetadata.ts"

interface Node {
  Type: string
  HeadingLevel?: number
  Data?: string
  Children?: Node[]
  ListData?: {
    Tight: boolean
    BulletChar: number
    Padding: number
    Marker: string
    Num: number
  }
}

interface Op {
  insert: string
  attributes?: Record<string, any>
}

interface Paragraph {
  para_type: number
  text?: {
    nodes: ContentNode[]
  }
  pic?: {
    style?: number
    pics?: any[]
  }
}

interface ContentNode {
  node_type: number
  word: {
    words: string
    font_size: number
    font_level: string
    style?: {
      bold?: boolean
    }
  }
}

/**
 * B站解析器
 */
class BilibiliMdUtil {

  /**
   * 从 Markdown 中提取所有图片节点的 URL（去重，保持出现顺序）
   */
  public static extractImageUrlsFromMd(md: string): string[] {
    if (!md) {
      return []
    }
    const { lute } = PublisherLuteInstance.getInstance()
    const luteJson = JsonUtil.safeParse<Node>(lute.RenderJSON(md), {} as Node)
    const urls: string[] = []
    const seen = new Set<string>()
    const collect = (node?: Node) => {
      if (!node) {
        return
      }
      if (node.Type === "NodeImage") {
        const imageUrl = (node.Children?.find((child) => child.Type === "NodeLinkDest")?.Data || "").trim()
        if (imageUrl && !seen.has(imageUrl)) {
          seen.add(imageUrl)
          urls.push(imageUrl)
        }
        return
      }
      node.Children?.forEach((child) => collect(child))
    }
    collect(luteJson)
    return urls
  }

  /**
   * 从 Markdown 转换为 Bilibili 节点格式
   */
  public static md2bilbiliNodes(md: string, imageMetadataMap?: Map<string, ImageMetadata>) {
    const { lute } = PublisherLuteInstance.getInstance()
    const luteJson = JsonUtil.safeParse<Node>(lute.RenderJSON(md), {} as Node)

    // 初始化 ops 和 content
    const ops: Op[] = []
    const paragraphs: Paragraph[] = []

    // 递归处理节点并更新 ops 和 content
    this.processNode(luteJson, ops, paragraphs, imageMetadataMap)

    // 返回包含 ops 和 content 的结果
    return { ops, content: { paragraphs } }
  }

  //================================================================
  // private function
  //================================================================

  /**
   * 递归处理节点，更新 ops 和 content
   */
  private static processNode(
    node: Node,
    ops: Op[],
    paragraphs: Paragraph[],
    imageMetadataMap?: Map<string, ImageMetadata>
  ): void {
    const { Type, Children = [] } = node

    switch (Type) {
      // 混合节点
      case "NodeDocument":
        this.processDocumentNode(node, ops, paragraphs, imageMetadataMap)
        break
      case "NodeParagraph":
        this.processParagraphNode(node, ops, paragraphs, imageMetadataMap)
        break
      // 列表节点
      case "NodeList":
        this.processListNode(node, ops, paragraphs, imageMetadataMap)
        break
      case "NodeListItem":
        this.processListItemNode(node, ops, paragraphs)
        break
      // 单一节点
      case "NodeHeading":
        this.processHeadingNode(node, ops, paragraphs)
        break
      case "NodeText":
        this.processTextNode(node, ops, paragraphs)
        break
      case "NodeStrong":
        this.processStrongNode(node, ops, paragraphs) // 处理加粗
        break
      case "NodeImage":
        this.processImageNode(node, ops, paragraphs, imageMetadataMap) // 处理图片
        break
      case "NodeCodeBlock":
        this.processCodeBlockNode(node, ops, paragraphs)
        break
      default:
        Children.forEach((child) => this.processNode(child, ops, paragraphs, imageMetadataMap))
    }
  }

  /**
   * 处理文档节点
   */
  private static processDocumentNode(
    node: Node,
    ops: Op[],
    paragraphs: Paragraph[],
    imageMetadataMap?: Map<string, ImageMetadata>
  ): void {
    node.Children?.forEach((child) => this.processNode(child, ops, paragraphs, imageMetadataMap))
  }

  /**
   * 处理标题节点
   */
  private static processHeadingNode(node: Node, ops: Op[], paragraphs: Paragraph[]): void {
    const level = Math.min(node.HeadingLevel || 2, 2)
    const text = node.Children?.map((child) => (child.Type === "NodeText" ? child.Data || "" : "")).join("") || ""

    // 添加标题文本到 ops
    ops.push({ insert: text })
    ops.push({ attributes: { header: level }, insert: "\n" })

    // 将标题转换为 content
    const paragraph: Paragraph = {
      para_type: 1,
      text: {
        nodes: [
          {
            node_type: 1,
            word: {
              words: text,
              font_size: level > 1 ? 22 : 24,
              font_level: level > 1 ? "xLarge" : "xxLarge",
              style: { bold: true },
            },
          },
        ],
      },
    }
    paragraphs.push(paragraph)
  }

  /**
   * 处理列表节点
   */
  private static processListNode(
    node: Node,
    ops: Op[],
    paragraphs: Paragraph[],
    imageMetadataMap?: Map<string, ImageMetadata>
  ): void {
    node.Children?.forEach((child) => this.processNode(child, ops, paragraphs, imageMetadataMap)) // 递归处理列表项
  }

  /**
   * 处理列表项节点
   */
  private static processListItemNode(node: Node, ops: Op[], paragraphs: Paragraph[]): void {
    const text =
      node.Children?.map((child) => {
        if (child.Type === "NodeParagraph") {
          return child.Children?.map((grandchild) =>
            grandchild.Type === "NodeText" ? grandchild.Data || "" : ""
          ).join("")
        }
        return ""
      }).join("") || ""

    ops.push({ insert: `${text}\n` })

    // 将列表项转换为 content
    const paragraph: Paragraph = {
      para_type: 1,
      text: {
        nodes: [
          {
            node_type: 1,
            word: {
              words: text,
              font_size: 24,
              font_level: "xxLarge",
              style: { bold: true },
            },
          },
        ],
      },
    }
    paragraphs.push(paragraph)
  }

  /**
   * 处理段落节点
   */
  private static processParagraphNode(
    node: Node,
    ops: Op[],
    paragraphs: Paragraph[],
    imageMetadataMap?: Map<string, ImageMetadata>
  ): void {
    const paragraphChildNodes: Paragraph[] = []

    // 递归处理段落中的所有子节点
    node.Children?.forEach((child) => {
      this.processNode(child, ops, paragraphChildNodes, imageMetadataMap)
    })

    // 判断段落是否包含图片：B 站正文用 para_type 区分段落类型（1=文本，2=图片），
    // 若把图片段落标为文本段（para_type=1），B 站会忽略其 pic 数据导致图片渲染空白。
    const hasPic = paragraphChildNodes.some((node) => node.pic && node.pic.pics && node.pic.pics.length > 0)

    // 将处理后的段落数据加入 content 格式
    const paragraph: Paragraph = {
      para_type: hasPic ? 2 : 1,
      text: {
        nodes: [],
      },
      pic: {
        pics: [],
        style: 1,
      },
    }
    // 将 `paragraphChildNodes` 中的所有节点推送到 `nodes` 中
    paragraphChildNodes.forEach((node) => {
      if (node.pic) {
        paragraph.pic.style = node.pic.style
        paragraph.pic.pics.push(...node.pic.pics)
      } else if (node.text) {
        paragraph.text.nodes.push(...node.text.nodes)
      } else {
      }
    })

    paragraphs.push(paragraph)
  }

  /**
   * 处理文本节点
   */
  private static processTextNode(node: Node, ops: Op[], paragraphs: Paragraph[]): void {
    const text = node.Data || ""
    ops.push({ insert: text })

    // 处理文本内容转化为 content（如果有样式需要调整可修改）
    const paragraph: Paragraph = {
      para_type: 1,
      text: {
        nodes: [
          {
            node_type: 1,
            word: {
              words: text,
              font_size: 17,
              font_level: "regular",
              style: {},
            },
          },
        ],
      },
    }
    paragraphs.push(paragraph)
  }

  /**
   * 处理加粗节点（NodeStrong）
   */
  private static processStrongNode(node: Node, ops: Op[], paragraphs: Paragraph[]): void {
    // 解析加粗的文本内容
    const strongText =
      node.Children?.map((child) => {
        if (child.Type === "NodeText") {
          return child.Data || ""
        }
        return ""
      }).join("") || ""

    // 加入加粗文本到 ops
    ops.push({ insert: strongText, attributes: { bold: true } })

    // 将加粗内容转换为 content
    const paragraph: Paragraph = {
      para_type: 1,
      text: {
        nodes: [
          {
            node_type: 1,
            word: {
              words: strongText,
              font_size: 17,
              font_level: "regular",
              style: { bold: true },
            },
          },
        ],
      },
    }
    paragraphs.push(paragraph)
  }

  /**
   * 从缓存映射中查找图片真实元数据（兼容原始 URL 与协议归一化 URL）
   */
  private static lookupImageMetadata(
    imageUrl: string,
    imageMetadataMap?: Map<string, ImageMetadata>
  ): ImageMetadata | undefined {
    if (!imageMetadataMap || !imageUrl) {
      return undefined
    }
    const direct = imageMetadataMap.get(imageUrl)
    if (isValidImageMetadata(direct)) {
      return direct
    }
    const normalized = normalizeImageMetadataUrl(imageUrl)
    if (normalized && normalized !== imageUrl) {
      const byNormalized = imageMetadataMap.get(normalized)
      if (isValidImageMetadata(byNormalized)) {
        return byNormalized
      }
    }
    return undefined
  }

  /**
   * 处理图片节点
   */
  private static processImageNode(
    node: Node,
    ops: Op[],
    paragraphs: Paragraph[],
    imageMetadataMap?: Map<string, ImageMetadata>
  ): void {
    const imageUrl = node.Children?.find((child) => child.Type === "NodeLinkDest")?.Data || ""
    const altText = node.Children?.find((child) => child.Type === "NodeLinkText")?.Data || "image"
    const metadata = this.lookupImageMetadata(imageUrl, imageMetadataMap)

    const nativeImage: Record<string, any> = {
      alt: altText,
      url: imageUrl,
      status: "loaded",
    }
    const picItem: Record<string, any> = {
      url: imageUrl,
    }
    if (metadata) {
      nativeImage.width = metadata.width
      nativeImage.height = metadata.height
      picItem.width = metadata.width
      picItem.height = metadata.height
      if (metadata.sizeBytes && metadata.sizeBytes > 0) {
        // native-image.size 单位为字节，pic.pics[].size 单位为 KB
        nativeImage.size = metadata.sizeBytes
        picItem.size = metadata.sizeBytes / 1024
      }
    }

    // 添加图片到 ops
    ops.push({
      insert: "\n",
      attributes: {
        "native-image": nativeImage,
      },
    })

    // 将图片转换为 content
    const paragraph: Paragraph = {
      para_type: 2,
      pic: {
        style: 1,
        pics: [picItem],
      },
    }
    paragraphs.push(paragraph)
  }

  /**
   * 处理代码块节点
   */
  private static processCodeBlockNode(node: Node, ops: Op[], paragraphs: Paragraph[]) {
    const info = node.Children?.find((child) => child.Type === "NodeCodeBlockFenceInfoMarker")?.Data || ""
    const code = node.Children?.find((child) => child.Type === "NodeCodeBlockCode")?.Data || ""
    // 将代码块加入 ops
    ops.push({
      attributes: {
        blockquote: true,
      },
      insert: info + "\n" + code + "\n",
    })

    // 将代码块转换为 content
    const paragraph: Paragraph = {
      para_type: 4,
      text: {
        nodes: [
          {
            node_type: 1,
            word: {
              words: code,
              font_size: 17,
              font_level: "regular",
              style: {},
            },
          },
        ],
      },
    }
    paragraphs.push(paragraph)
  }
}

export { BilibiliMdUtil }
