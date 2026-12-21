/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { useSiyuanApi } from "~/src/composables/useSiyuanApi.ts"
import { JsonUtil, ObjectUtil, StrUtil } from "zhi-common"
import { CommonFetchClient } from "zhi-fetch-middleware"
import { isDev, SHARED_PROXY_MIDDLEWARE } from "~/src/utils/constants.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { createAppLogger } from "~/src/utils/appLogger.ts"
import { Deserializer, Serializer, XmlrpcUtil } from "simple-xmlrpc"
import { sanitizeSensitiveForLog } from "~/src/utils/sensitiveLogSanitizer.ts"
import PluginFetchUtil from "~/src/utils/PluginFetchUtil.ts"
import HostSessionFetchUtil from "~/src/utils/HostSessionFetchUtil.ts"
import { executeXmlrpcTransport, resolveXmlrpcTransport } from "~/src/utils/xmlrpcTransport.ts"
import { decodeProxyResponseBody } from "~/src/utils/proxyResponseBody.ts"
import {
  getResponseHeaderValue,
  mergeResponseHeaders,
  normalizeResponseHeaders,
} from "~/src/utils/responseHeaders.ts"

interface ProxyFetchResponse {
  data: any
  status?: number
  headers: Record<string, string>
}

/**
 * 用于处理代理请求的自定义 hook
 *
 * @param middlewareUrl - 可选，如果使用 CommonFetchClient 需要传递，否则可留空
 * @param corsProxyUrl - 可选，用户自备的跨域代理地址，可留空
 * @param isCorsProxy - 可选，CORS 受限平台要求强制走新 CORS 代理时传 true
 * @param isHostSessionFetch - 可选，要求走宿主会话直传（Electron `session.fetch`）时传 true
 * @author terwer
 * @version 1.7.0
 * @since 1.7.0
 */
const useProxy = (
  middlewareUrl?: string,
  corsProxyUrl?: string,
  isCorsProxy?: boolean,
  isHostSessionFetch?: boolean
) => {
  const logger = createAppLogger("use-proxy")
  const { kernelApi, isUseSiyuanProxy } = useSiyuanApi()

  /**
   * 创建应用程序实例和通用的 fetch 客户端实例
   */
  const appInstance = new PublisherAppInstance()
  const apiUrl = ""
  middlewareUrl = middlewareUrl ?? SHARED_PROXY_MIDDLEWARE
  corsProxyUrl = corsProxyUrl ?? ""
  const commonFetchClient = new CommonFetchClient(appInstance, apiUrl, middlewareUrl, isDev)
  const serializer = new Serializer(appInstance)

  /**
   * 经用户自备的跨域代理发送 XML-RPC POST。
   *
   * 代理地址由用户配置（不内置共享地址），形如 `<代理地址>/<完整目标地址>`；
   * 该服务本身可直连，因此这里用宿主直传通道发出，不需要额外网络条件。
   */
  const corsProxyXmlrpcPost = async (url: string, body: string): Promise<string> => {
    if (StrUtil.isEmptyString(corsProxyUrl)) {
      throw new Error("未配置跨域代理地址")
    }
    const apiUrl = `${corsProxyUrl.endsWith("/") ? corsProxyUrl : corsProxyUrl + "/"}${url}`
    const doFetch = PluginFetchUtil.getPluginNodeFetch(appInstance, logger)
    const res = await doFetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8" },
      body,
    })
    const status = Number(res.status)
    if (!(status >= 200 && status < 300)) {
      const errText = await res.text()
      throw new Error(
        StrUtil.isEmptyString(errText) ? `HTTP request failed (${status})` : `HTTP request failed (${status}): ${errText}`
      )
    }
    return await res.text()
  }

  /**
   * 宿主会话直传的 XML-RPC POST（Electron `session.fetch`，即 Chromium 网络栈）。
   *
   * 与 {@link PluginFetchUtil.postText} 的差异只在传输层：这里复用宿主自身的网络栈与默认会话，
   * 因此对按客户端特征受限、但宿主内访问正常的站点可用（如 WordPress.com）。
   */
  const hostSessionPostText = async (url: string, body: string): Promise<string> => {
    const doFetch = HostSessionFetchUtil.getSessionFetch(appInstance, logger)
    if (!doFetch) {
      throw new Error("宿主会话直传不可用")
    }
    const res = await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8" },
      body,
    })
    const status = Number(res.status)
    if (!(status >= 200 && status < 300)) {
      const errText = await res.text()
      throw new Error(
        StrUtil.isEmptyString(errText) ? `HTTP request failed (${status})` : `HTTP request failed (${status}): ${errText}`
      )
    }
    return await res.text()
  }

  /**
   * 执行代理 fetch 请求
   *
   * @param url - 请求的 URL
   * @param headers - 请求的头部信息
   * @param params - 请求的参数
   * @param method - 请求的 HTTP 方法
   * @param contentType - 请求的内容类型
   * @param forceProxy - 是否强制使用代理
   * @param payloadEncoding - 请求体的编码方式，默认为 text
   * @param responseEncoding - 响应体的编码方式，默认为 text
   */
  const proxyFetchWithResponse = async (
    url: string,
    headers: any[] = [],
    params: any = undefined,
    method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" = "GET",
    contentType: string = "application/json",
    forceProxy: boolean = false,
    payloadEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text",
    responseEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text"
  ): Promise<ProxyFetchResponse> => {
    if (isUseSiyuanProxy || (!isUseSiyuanProxy && forceProxy)) {
      return await siyuanProxyFetchResult(
        url,
        headers,
        params,
        method,
        contentType,
        payloadEncoding,
        responseEncoding
      )
    } else {
      const header = headers.length > 0 ? headers[0] : {}
      const fetchHeaders: Record<string, string> = {}
      for (const [k, v] of Object.entries(header)) {
        // 只保留一个规范的 Content-Type，避免重复头导致服务端无法解析 body
        if (v != null && k.toLowerCase() !== "content-type") {
          fetchHeaders[k] = String(v)
        }
      }
      fetchHeaders["Content-Type"] = contentType
      const fetchOptions = {
        method: method,
        headers: fetchHeaders,
        body: params,
      }
      const res = await commonFetchClient.fetchCall(url, fetchOptions, forceProxy)
      return { data: res, headers: {} }
    }
  }

  const proxyFetch = async (
    url: string,
    headers: any[] = [],
    params: any = undefined,
    method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" = "GET",
    contentType: string = "application/json",
    forceProxy: boolean = false,
    payloadEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text",
    responseEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text"
  ) => {
    const result = await proxyFetchWithResponse(
      url,
      headers,
      params,
      method,
      contentType,
      forceProxy,
      payloadEncoding,
      responseEncoding
    )
    return result.data
  }

  /**
   * 通过代理调用 XML-RPC 方法
   *
   * @param url - xmlrpc 端点地址
   * @param reqMethod - 请求的方法名
   * @param reqParams - 请求的参数
   * @param forceProxy - 是否强制使用代理
   */
  const proxyXmlrpc = async (url: string, reqMethod: string, reqParams: any[], forceProxy: boolean = false) => {
    const xmlBody = serializer.serializeMethodCall(reqMethod, reqParams)
    const transport = resolveXmlrpcTransport({
      forceProxy,
      isUseSiyuanProxy,
      canUsePluginFetch: PluginFetchUtil.canUsePluginFetch(appInstance),
      isCorsProxy,
      hasCorsProxyUrl: !StrUtil.isEmptyString(corsProxyUrl),
      isHostSessionFetch,
      canUseHostSessionFetch: HostSessionFetchUtil.canUseSessionFetch(appInstance),
    })
    let resText = await executeXmlrpcTransport(
      transport,
      {
        pluginNodeFetch: (endpoint, body) =>
          PluginFetchUtil.postText(appInstance, endpoint, body, "text/xml; charset=utf-8", logger),
        siyuanForwardProxy: (endpoint, body) =>
          siyuanProxyFetch(endpoint, [], body, "POST", "text/xml", "base64", "text"),
        middlewareFetch: (endpoint, body, fp) =>
          proxyFetch(endpoint, [], body, "POST", "text/xml", fp, "base64", "text"),
        hostSessionFetch: (endpoint, body) => hostSessionPostText(endpoint, body),
        corsProxyFetch: (endpoint, body) => corsProxyXmlrpcPost(endpoint, body),
      },
      { url, xmlBody, forceProxy }
    )
    resText = XmlrpcUtil.removeXmlHeader(resText)
    const deserializer = new Deserializer()
    const resJson = await deserializer.deserializeMethodResponse(resText)
    return resJson
  }

  // ===================================================================================================================

  /**
   * 向 CORS 发送表单数据
   *
   * @param url 请求地址
   * @param headers 请求头，默认为{}
   * @param params 表单数据，默认为undefined，支持 ReadableStream、Blob | BufferSource | FormData | URLSearchParams | string
   * @param method 请求方法，默认为GET
   */
  const corsFetchWithResponse = async (
    url: string,
    headers: any[] = [],
    params: BodyInit = undefined,
    method: "GET" | "POST" | "PUT" | "DELETE" = "GET"
  ): Promise<ProxyFetchResponse> => {
    // 如果corsProxyUrl结尾有/，则直接使用，否则在url前加上/
    const apiUrl = `${corsProxyUrl.endsWith("/") ? corsProxyUrl : corsProxyUrl + "/"}${url}`
    const header = headers.length > 0 ? headers[0] : {}

    // 处理不安全的 header
    const UNSAFE_HEADERS = ["Origin", "Referer", "Cookie"]
    const xCorsHeaderString = ObjectUtil.getProperty(header, "x-cors-headers")
    let xCorsHeaders = JsonUtil.safeParse<any>(xCorsHeaderString, {})
    for (const [key, value] of Object.entries(header)) {
      const lowercaseKey = key.toLowerCase()
      if (UNSAFE_HEADERS.map((unsafeHeaderItem) => unsafeHeaderItem.toLowerCase()).includes(lowercaseKey)) {
        xCorsHeaders[key] = value
        delete header[key]
      }
    }
    header["x-cors-headers"] = JSON.stringify(xCorsHeaders)

    const options: RequestInit = {
      method: method,
      headers: header,
      body: params,
    }

    const res = await fetch(apiUrl, options)

    // 处理返回 header
    const corsRespHeaders = {} as any
    const respHeaderObj = JsonUtil.safeParse<any>(getResponseHeaderValue(res.headers, "cors-received-headers"), {})
    for (const [resp_key, resp_value] of Object.entries(respHeaderObj)) {
      if (resp_key === "cors-received-headers") {
        const corsRecv = respHeaderObj["cors-received-headers"]
        for (const [cors_key, cors_value] of Object.entries(corsRecv)) {
          corsRespHeaders[cors_key] = cors_value
        }
        delete respHeaderObj[resp_key]
      } else {
        corsRespHeaders[resp_key] = resp_value
      }
    }

    const resText = await res.text()

    const resJson = JsonUtil.safeParse<any>(resText, {})
    resJson["cors-received-headers"] = JSON.stringify(corsRespHeaders)

    // 同时透出常规响应头与代理回传头；data 中的 cors-received-headers 字段保持原样
    const status = Number(res.status)
    const responseHeaders = mergeResponseHeaders(
      normalizeResponseHeaders(res.headers),
      normalizeResponseHeaders(corsRespHeaders)
    )
    return {
      data: resJson,
      status: Number.isFinite(status) ? status : undefined,
      headers: responseHeaders,
    }
  }

  const corsFetch = async (
    url: string,
    headers: any[] = [],
    params: BodyInit = undefined,
    method: "GET" | "POST" | "PUT" | "DELETE" = "GET"
  ) => {
    const result = await corsFetchWithResponse(url, headers, params, method)
    return result.data
  }

  // ===================================================================================================================

  /**
   * 执行代理 siyuan-note fetch 请求
   *
   * @param url - 请求的 URL
   * @param headers - 请求的头部信息
   * @param params - 请求的参数
   * @param method - 请求的 HTTP 方法
   * @param contentType - 请求的内容类型
   * @param payloadEncoding - 请求体的编码方式，默认为 text
   * @param responseEncoding - 响应体的编码方式，默认为 text
   */
  const siyuanProxyFetchResult = async (
    url: string,
    headers: any[] = [],
    params: any = undefined,
    method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" = "GET",
    contentType: string = "application/json",
    payloadEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text",
    responseEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text"
  ): Promise<ProxyFetchResponse> => {
    const body = params
    const reqUrl = `${apiUrl}${url}`
    const header = headers.length > 0 ? headers[0] : {}

    // contentType
    let proxyContentType = contentType

    // payload
    let payload: any
    let payloadBuf = new ArrayBuffer(0)
    // GET or HEAD cannot have request body
    if (method !== "GET") {
      // 使用有效基础 URL 构造 Request（仅用于序列化 body，不会发出请求）：空 URL 在
      // Node/Electron 的 Request 实现下会触发 ERR_INVALID_URL，并使 FormData 的 boundary 推导失效。
      const myRequest = new Request("http://localhost/", { method: method, body: body })
      payloadBuf = await myRequest.arrayBuffer()

      // contentType 需要自动设置
      const requestContentType = getResponseHeaderValue(myRequest.headers, "Content-Type")
      const myContentType = requestContentType ?? contentType
      if (myContentType.includes("multipart/form-data")) {
        proxyContentType = requestContentType ?? proxyContentType
      }
    }
    // encode
    if (payloadEncoding === "text") {
      const buffer = Buffer.from(payloadBuf)
      payload = buffer.toString("utf8")
    } else if (payloadEncoding === "base64") {
      const buffer = Buffer.from(payloadBuf)
      payload = buffer.toString("base64")
    } else if (payloadEncoding === "hex") {
      const buffer = Buffer.from(payloadBuf)
      payload = buffer.toString("hex")
    } else {
      payload = payloadBuf
    }

    const proxyHeaders = [header]
    const fetchResult = await kernelApi.forwardProxy(
      reqUrl,
      proxyHeaders,
      payload,
      method,
      proxyContentType,
      payloadEncoding,
      responseEncoding,
      30000
    )

    const proxyStatus = Number(fetchResult?.status ?? fetchResult?.StatusCode)
    const proxyBodyRaw = fetchResult?.body ?? fetchResult?.Body
    const responseHeaders = normalizeResponseHeaders(fetchResult?.headers ?? fetchResult?.Headers)

    if (!(proxyStatus >= 200 && proxyStatus < 300)) {
      // 读取二进制（如图片）时 responseEncoding=base64，错误体同样是 base64 编码，
      // 必须按实际编码还原，否则会把 base64 串当成错误信息（issue #2028）
      const proxyBodyText = decodeProxyResponseBody(proxyBodyRaw, responseEncoding)
      // 兼容 CSDN 错误提示
      const bodyJson = JsonUtil.safeParse<any>(proxyBodyText, {})
      const proxyMessage = !StrUtil.isEmptyString(bodyJson?.msg)
        ? bodyJson?.msg
        : StrUtil.decodeUnicodeToChinese(
            StrUtil.isEmptyString(proxyBodyText) ? `请求异常：${proxyStatus}` : proxyBodyText
          )
      const proxyError = new Error(proxyMessage)
      ;(proxyError as any).status = proxyStatus
      ;(proxyError as any).diagnostic = {
        stage: "forward-proxy",
        transport: "siyuan-forward-proxy",
        url: reqUrl,
        status: proxyStatus,
        responseBodyPreview: sanitizeSensitiveForLog(proxyBodyText).slice(0, 1000),
      }
      ;(proxyError as any).diagnosticMessage = JSON.stringify((proxyError as any).diagnostic, null, 2)
      throw proxyError
    }

    // 通用 forwardProxy 出口：保持历史返回形态，避免影响 JSON/表单/base64 等 apiFetch 调用方。
    // XML-RPC 响应规范化仅在 proxyXmlrpc 入口调用 normalizeXmlrpcResponseText。
    let data: any
    if (responseEncoding === "text") {
      if (contentType === "application/json") {
        data = JsonUtil.safeParse<any>(proxyBodyRaw, {} as any)
      } else if (contentType === "text/html") {
        data = proxyBodyRaw
      } else if (contentType === "text/xml") {
        data = proxyBodyRaw
      } else {
        data = fetchResult
      }
    } else {
      data = fetchResult
    }

    return {
      data,
      status: proxyStatus,
      headers: responseHeaders,
    }
  }

  const siyuanProxyFetch = async (
    url: string,
    headers: any[] = [],
    params: any = undefined,
    method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" = "GET",
    contentType: string = "application/json",
    payloadEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text",
    responseEncoding:
      | "text"
      | "base64"
      | "base64-std"
      | "base64-url"
      | "base32"
      | "base32-std"
      | "base32-hex"
      | "hex" = "text"
  ) => {
    const result = await siyuanProxyFetchResult(
      url,
      headers,
      params,
      method,
      contentType,
      payloadEncoding,
      responseEncoding
    )
    return result.data
  }

  return {
    isUseSiyuanProxy,
    proxyFetch,
    proxyFetchWithResponse,
    proxyXmlrpc,
    corsFetch,
    corsFetchWithResponse,
  }
}

export { useProxy }
