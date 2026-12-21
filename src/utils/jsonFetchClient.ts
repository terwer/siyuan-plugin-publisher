/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { JsonUtil, StrUtil } from "zhi-common"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import PluginFetchUtil from "~/src/utils/PluginFetchUtil.ts"
import { resolvePublishTransport } from "~/src/utils/publishTransport/resolveTransport.ts"
import type {
  JsonFetchMethod,
  JsonFetchRequest,
  JsonFetchTransport,
  JsonPayloadEncoding,
  JsonResponseEncoding,
} from "~/src/utils/publishTransport/jsonTypes.ts"
import type { PublishTransportDiagnostic } from "~/src/utils/publishTransport/types.ts"
import type { ILogger } from "~/src/utils/appLogger.ts"
import {
  extractCorsReceivedHeaders,
  mergeResponseHeaders,
  normalizeResponseHeaders,
  type ResponseHeaderMap,
} from "~/src/utils/responseHeaders.ts"

interface JsonFetchTransportPayload {
  data: any
  status?: number
  headers?: unknown
}

interface JsonFetchResponse {
  data: any
  status?: number
  headers: ResponseHeaderMap
  transport: JsonFetchTransport
}

interface JsonFetchClientDeps {
  appInstance: PublisherAppInstance
  isUseSiyuanProxy: boolean
  isInSiyuanOrSiyuanNewWin: () => boolean
  siyuanForwardProxyFetch: (
    url: string,
    headers: any[],
    params: any,
    method: JsonFetchMethod,
    contentType: string,
    forceProxy: boolean,
    payloadEncoding: JsonPayloadEncoding,
    responseEncoding: JsonResponseEncoding
  ) => Promise<unknown>
  middlewareFetch: (
    url: string,
    headers: any[],
    params: any,
    method: JsonFetchMethod
  ) => Promise<unknown>
  /** 透出响应元数据的 forwardProxy 通道（可选，未提供时回退旧通道且响应头为空） */
  siyuanForwardProxyFetchWithResponse?: (
    url: string,
    headers: any[],
    params: any,
    method: JsonFetchMethod,
    contentType: string,
    forceProxy: boolean,
    payloadEncoding: JsonPayloadEncoding,
    responseEncoding: JsonResponseEncoding
  ) => Promise<JsonFetchTransportPayload>
  /** 透出响应元数据的 middleware 通道（可选，未提供时回退旧通道并从数据解析 cors-received-headers） */
  middlewareFetchWithResponse?: (
    url: string,
    headers: any[],
    params: any,
    method: JsonFetchMethod
  ) => Promise<JsonFetchTransportPayload>
  /** CORS 受限平台要求强制走新 CORS 代理 */
  isCorsProxy?: boolean
  logger?: ILogger
  buildDiagnosticPreview?: (input: unknown) => string
  attachDiagnosticError?: (error: unknown, diagnostic?: PublishTransportDiagnostic) => void
}

function resolveJsonFetchTransport(
  deps: JsonFetchClientDeps,
  request: JsonFetchRequest
): JsonFetchTransport {
  return resolvePublishTransport({
    forceProxy: request.forceProxy ?? false,
    isInSiyuanOrSiyuanNewWin: deps.isInSiyuanOrSiyuanNewWin(),
    isUseSiyuanProxy: deps.isUseSiyuanProxy,
    canUsePluginFetch: PluginFetchUtil.canUsePluginFetch(deps.appInstance),
    isCorsProxy: deps.isCorsProxy,
  })
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !isBodyInit(value)
}

function isBodyInit(value: unknown): value is BodyInit {
  if (value == null || typeof value === "string") {
    return false
  }
  if (typeof FormData !== "undefined" && value instanceof FormData) {
    return true
  }
  if (typeof Blob !== "undefined" && value instanceof Blob) {
    return true
  }
  if (typeof URLSearchParams !== "undefined" && value instanceof URLSearchParams) {
    return true
  }
  if (value instanceof ArrayBuffer) {
    return true
  }
  if (ArrayBuffer.isView(value)) {
    return true
  }
  if (typeof ReadableStream !== "undefined" && value instanceof ReadableStream) {
    return true
  }
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) {
    return true
  }
  return false
}

function buildRequestBody(
  method: JsonFetchMethod,
  params: any,
  contentType: string
): BodyInit | undefined {
  if (method === "GET" || method === "HEAD") {
    return undefined
  }
  if (params == null) {
    return undefined
  }
  if (typeof params === "string") {
    return params
  }
  if (isBodyInit(params)) {
    return params
  }
  if (isPlainObject(params) && contentType.includes("application/json")) {
    return JSON.stringify(params)
  }
  return params
}

function buildPluginRequestHeaders(
  header: Record<string, unknown>,
  contentType: string,
  body: BodyInit | undefined
): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(header)) {
    // 只保留一个规范的 Content-Type：跳过调用方传入的任何大小写变体，
    // 避免发出重复的 content-type 头导致严格服务端（如掘金）无法解析 JSON body。
    if (value != null && key.toLowerCase() !== "content-type") {
      headers[key] = String(value)
    }
  }
  const skipContentType = typeof FormData !== "undefined" && body instanceof FormData
  if (!skipContentType && !StrUtil.isEmptyString(contentType)) {
    headers["Content-Type"] = contentType
  }
  return headers
}

function getResponseContentType(res: Response): string {
  return res.headers.get("content-type") ?? ""
}

function encodeBufferAsResponseBody(buf: Buffer, responseEncoding: JsonResponseEncoding): string {
  switch (responseEncoding) {
    case "text":
      return buf.toString("utf8")
    case "base64":
    case "base64-std":
      return buf.toString("base64")
    case "base64-url":
      return buf.toString("base64url")
    case "hex":
      return buf.toString("hex")
    case "base32":
    case "base32-std":
    case "base32-hex":
      return buf.toString("base64")
    default:
      return buf.toString("base64")
  }
}

function parsePluginTextResponse(bodyText: string, responseContentType: string): any {
  const mime = responseContentType.split(";")[0].trim().toLowerCase()
  if (mime === "application/json" || mime.endsWith("+json")) {
    return JsonUtil.safeParse<any>(bodyText, {} as any)
  }
  if (mime === "text/html" || mime === "text/xml") {
    return bodyText
  }
  return bodyText
}

function throwPluginHttpError(
  status: number,
  bodyText: string,
  diagnostic?: PublishTransportDiagnostic
): never {
  if (diagnostic) {
    diagnostic.status = status
  }
  const err = new Error(StrUtil.isEmptyString(bodyText) ? `HTTP request failed (${status})` : bodyText)
  ;(err as any).status = status
  if (diagnostic) {
    ;(err as any).diagnostic = diagnostic
  }
  throw err
}

async function runPluginJsonFetch(
  deps: JsonFetchClientDeps,
  request: JsonFetchRequest,
  diagnostic?: PublishTransportDiagnostic
): Promise<JsonFetchTransportPayload> {
  const {
    url,
    headers,
    params,
    method = "GET",
    contentType = "application/json",
    responseEncoding = "text",
  } = request
  const header = headers.length > 0 ? headers[0] : {}
  const doFetch = PluginFetchUtil.getPluginNodeFetch(deps.appInstance, deps.logger)
  const body = buildRequestBody(method, params, contentType)
  const res = await doFetch(url, {
    method,
    headers: buildPluginRequestHeaders(header, contentType, body),
    body,
  })
  const status = Number(res.status)
  const responseContentType = getResponseContentType(res)
  const responseHeaders = normalizeResponseHeaders(res.headers)
  const arrayBuffer = await res.arrayBuffer()
  const buf = Buffer.from(arrayBuffer)
  const bodyText = buf.toString("utf8")

  if (diagnostic) {
    diagnostic.status = status
    if (deps.buildDiagnosticPreview) {
      diagnostic.responseBodyPreview = deps.buildDiagnosticPreview(bodyText)
    }
  }

  if (!(status >= 200 && status < 300)) {
    throwPluginHttpError(status, bodyText, diagnostic)
  }

  if (responseEncoding !== "text") {
    return {
      data: {
        body: encodeBufferAsResponseBody(buf, responseEncoding),
        status,
        contentType: responseContentType,
      },
      status,
      headers: responseHeaders,
    }
  }

  return {
    data: parsePluginTextResponse(bodyText, responseContentType),
    status,
    headers: responseHeaders,
  }
}

function normalizeTransportHeaders(payload: JsonFetchTransportPayload): ResponseHeaderMap {
  return mergeResponseHeaders(
    extractCorsReceivedHeaders(payload.data),
    normalizeResponseHeaders(payload.headers)
  )
}

function normalizeTransportStatus(status: unknown): number | undefined {
  return typeof status === "number" && Number.isFinite(status) ? status : undefined
}

async function runJsonFetchTransport(
  transport: JsonFetchTransport,
  deps: JsonFetchClientDeps,
  request: JsonFetchRequest
): Promise<JsonFetchResponse> {
  const {
    url,
    headers,
    params,
    method = "GET",
    contentType = "application/json",
    forceProxy = false,
    payloadEncoding = "text",
    responseEncoding = "text",
    diagnostic,
  } = request
  const { attachDiagnosticError } = deps
  const run = async (): Promise<JsonFetchResponse> => {
    switch (transport) {
      case "plugin-node-fetch": {
        if (diagnostic) {
          diagnostic.stage = "plugin-node-fetch"
          diagnostic.transport = "plugin-node-fetch"
          diagnostic.url = url
        }
        const payload = await runPluginJsonFetch(deps, request, diagnostic)
        return {
          data: payload.data,
          status: normalizeTransportStatus(payload.status),
          headers: normalizeTransportHeaders(payload),
          transport,
        }
      }
      case "siyuan-forward-proxy": {
        if (diagnostic) {
          diagnostic.stage = "forward-proxy"
          diagnostic.transport = "siyuan-forward-proxy"
          diagnostic.url = url
        }
        const payload: JsonFetchTransportPayload = deps.siyuanForwardProxyFetchWithResponse
          ? await deps.siyuanForwardProxyFetchWithResponse(
              url,
              headers,
              params,
              method,
              contentType,
              forceProxy,
              payloadEncoding,
              responseEncoding
            )
          : {
              data: await deps.siyuanForwardProxyFetch(
                url,
                headers,
                params,
                method,
                contentType,
                forceProxy,
                payloadEncoding,
                responseEncoding
              ),
            }
        return {
          data: payload.data,
          status: normalizeTransportStatus(payload.status),
          headers: normalizeTransportHeaders(payload),
          transport,
        }
      }
      case "middleware-fetch": {
        if (diagnostic) {
          diagnostic.stage = "middleware"
          diagnostic.transport = "middleware-fetch"
          diagnostic.url = url
        }
        const payload: JsonFetchTransportPayload = deps.middlewareFetchWithResponse
          ? await deps.middlewareFetchWithResponse(url, headers, params, method)
          : { data: await deps.middlewareFetch(url, headers, params, method) }
        return {
          data: payload.data,
          status: normalizeTransportStatus(payload.status),
          headers: normalizeTransportHeaders(payload),
          transport,
        }
      }
    }
  }

  try {
    return await run()
  } catch (e) {
    attachDiagnosticError?.(e, diagnostic)
    throw e
  }
}

/**
 * JSON/API 发布请求唯一对外入口：基类只应使用 `createJsonFetchClient(...).fetch(...)`。
 */
function createJsonFetchClient(deps: JsonFetchClientDeps) {
  const fetchWithResponse = async (request: JsonFetchRequest): Promise<JsonFetchResponse> => {
    const transport = resolveJsonFetchTransport(deps, request)
    return await runJsonFetchTransport(transport, deps, request)
  }
  return {
    async fetch(request: JsonFetchRequest): Promise<any> {
      const result = await fetchWithResponse(request)
      return result.data
    },
    fetchWithResponse,
  }
}

/** @internal 单测用 */
const jsonFetchTransportTestExports = {
  resolveJsonFetchTransport: (deps: JsonFetchClientDeps, request: JsonFetchRequest) =>
    resolveJsonFetchTransport(deps, request),
  buildRequestBody,
  buildPluginRequestHeaders,
  encodeBufferAsResponseBody,
  isBodyInit,
}

export type { JsonFetchClientDeps, JsonFetchResponse, JsonFetchTransportPayload }
export { createJsonFetchClient, jsonFetchTransportTestExports }
