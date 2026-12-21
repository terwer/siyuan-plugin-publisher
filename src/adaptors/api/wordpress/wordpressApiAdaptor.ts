/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

/**
 * 兼容入口：WordPress XML-RPC 适配器实现已迁移到 `wordpressXmlrpcAdaptor.ts`。
 *
 * 保留旧导出名 `WordpressApiAdaptor`，确保既有引用与单测无需调整。
 */
import { WordpressXmlrpcAdaptor } from "~/src/adaptors/api/wordpress/wordpressXmlrpcAdaptor.ts"

export { WordpressXmlrpcAdaptor as WordpressApiAdaptor }
