/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { PrivateBinError, type PrivateBinErrorCode } from "~/src/adaptors/privatebin/privateBinClient.ts"

export type PrivateBinTranslate = (key: string, params?: Record<string, string | number>) => string

/**
 * PrivateBin 错误码 → 用户可读文案。
 *
 * 不展示远端响应原文（协议层不附带），未知异常统一回落为请求未确认。
 */
export function privateBinErrorText(t: PrivateBinTranslate, error: unknown): string {
  const code: PrivateBinErrorCode = error instanceof PrivateBinError ? error.code : "request"
  return t(`privateBin.error.${code}`)
}

/** 取错误码（仅用于脱敏诊断/测试，不含任何远端内容） */
export function privateBinErrorCode(error: unknown): PrivateBinErrorCode {
  return error instanceof PrivateBinError ? error.code : "request"
}

/** 脱敏后的错误详情文本：只记录阶段与固定错误码 */
export function privateBinErrorDetails(
  stage: "validate" | "create" | "revoke" | "options" | "document",
  error: unknown
): string {
  return `privateBin:${stage}:${privateBinErrorCode(error)}`
}
