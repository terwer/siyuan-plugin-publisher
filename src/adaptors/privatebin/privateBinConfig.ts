/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import type { PasteFormat } from "./privateBinCrypto.ts"

/**
 * PrivateBin 实例账号配置（持久化于 setting[platformKey]，只含非敏感字段）。
 *
 * 分享正文、访问密码、分享链接与撤销凭据一律不保存在此处。
 */
export class PrivateBinConfig {
  /** PrivateBin 实例首页地址（规范化后的 URL） */
  endpoint = ""

  /** 打开分享面板时预选的格式；空字符串表示不设置 */
  defaultFormat: PasteFormat | "" = ""

  /** 是否在快速发布页的加密分享分组中显示（同步写入 DynamicConfig.isEnabled） */
  enabled = true
}

/**
 * 将 setting[platformKey] 的存储值规范化为完整配置对象。
 *
 * 不读取、不保留任何未定义的敏感字段；旧数据或空对象回落为默认值。
 */
export function normalizePrivateBinConfig(stored: unknown): PrivateBinConfig {
  const config = new PrivateBinConfig()
  if (!stored || typeof stored !== "object") {
    return config
  }
  const value = stored as Partial<PrivateBinConfig>
  if (typeof value.endpoint === "string") {
    config.endpoint = value.endpoint
  }
  if (value.defaultFormat === "markdown" || value.defaultFormat === "plaintext") {
    config.defaultFormat = value.defaultFormat
  }
  if (typeof value.enabled === "boolean") {
    config.enabled = value.enabled
  }
  return config
}
