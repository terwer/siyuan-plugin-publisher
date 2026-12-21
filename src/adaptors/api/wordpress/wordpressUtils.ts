/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2025 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

/**
 * WordPress API 模式。
 *
 * - `rest`：WordPress REST API（`/wp-json/` 或 `?rest_route=`）
 * - `xmlrpc`：WordPress XML-RPC（`/xmlrpc.php`）
 */
export type WordpressApiMode = "rest" | "xmlrpc"

/**
 * WordPress REST 路由风格。
 *
 * - `pretty`：`https://site.example.com/wp-json/wp/v2`
 * - `plain`：`https://site.example.com/?rest_route=/wp/v2`
 */
export type WordpressRestRouteStyle = "pretty" | "plain"

/**
 * REST 查询参数值。
 */
export type WordpressRestQueryValue = string | number | boolean | null | undefined

/**
 * REST 查询参数集合。
 */
export type WordpressRestQuery = Record<string, WordpressRestQueryValue>

/**
 * WordPress 地址解析结果。
 */
export interface WordpressParsedAddress {
  /** 站点主页地址（保留子目录前缀，去除尾部斜杠） */
  home: string
  /** 当前模式对应的 API 端点地址 */
  apiUrl: string
  /** 解析或默认得到的 API 模式 */
  apiMode: WordpressApiMode
  /** REST 端点时对应的路由风格 */
  restStyle?: WordpressRestRouteStyle
}

/**
 * 可参与地址推导的配置形状。
 */
export interface WordpressAddressLike {
  home?: string
  apiUrl?: string
  apiMode?: WordpressApiMode | string
}

/**
 * API 模式解析选项。
 */
export interface ResolveWordpressApiModeOptions {
  /**
   * 配置来自缺少 `apiMode` 字段的历史存储。
   *
   * 此时合并后的默认 `apiMode`（`rest`）不可信，需要按端点推断；
   * 端点无法识别时回退 `xmlrpc`，保持旧配置行为不变。
   */
  legacyMissingApiMode?: boolean
}

/**
 * 端点按目标模式补齐后的结果。
 */
export interface EnsureWordpressEndpointResult {
  home: string
  apiUrl: string
  apiMode: WordpressApiMode
}

/**
 * REST URL 来源配置。
 */
export interface WordpressRestUrlSource {
  home?: string
  apiUrl?: string
}

/**
 * 判断任意值是否为合法的 WordPress API 模式。
 *
 * @param value - 待判断值
 */
export const isWordpressApiMode = (value: unknown): value is WordpressApiMode => {
  return value === "rest" || value === "xmlrpc"
}

const trimText = (value: unknown): string => {
  return typeof value === "string" ? value.trim() : ""
}

const stripTrailingSlashes = (value: string): string => {
  return value.replace(/\/+$/, "")
}

const normalizeHome = (value: unknown): string => {
  const trimmed = trimText(value)
  if (!trimmed) {
    return ""
  }
  // 主页地址只保留站点路径部分，去掉查询串与锚点
  const withoutHash = trimmed.split("#")[0]
  const withoutQuery = withoutHash.split("?")[0]
  return stripTrailingSlashes(withoutQuery)
}

const joinHomePath = (origin: string, homePath: string): string => {
  const normalizedPath = homePath ? (homePath.startsWith("/") ? homePath : `/${homePath}`) : ""
  const normalizedPathWithoutTrailing = normalizedPath.replace(/\/+$/, "")
  return `${origin}${normalizedPathWithoutTrailing}`
}

interface RawAddressParts {
  origin: string
  pathname: string
  query: string
}

const splitRawAddress = (input: string): RawAddressParts => {
  const withoutHash = input.split("#")[0]
  const queryIndex = withoutHash.indexOf("?")
  const beforeQuery = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : ""

  const authorityMatch = /^((?:[a-z][a-z\d+\-.]*:)?\/\/[^/]*)(.*)$/i.exec(beforeQuery)
  if (authorityMatch) {
    return {
      origin: authorityMatch[1],
      pathname: authorityMatch[2] || "/",
      query,
    }
  }

  return {
    origin: "",
    pathname: beforeQuery || "/",
    query,
  }
}

const normalizeRestRoute = (route: string): string => {
  const trimmed = trimText(route)
  if (!trimmed) {
    return "/"
  }
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`
  return withLeadingSlash.replace(/\/+$/, "") || "/"
}

const parseAddressInternal = (input: string, defaultMode: WordpressApiMode): WordpressParsedAddress => {
  const trimmed = trimText(input)
  if (!trimmed) {
    return {
      home: "",
      apiUrl: "",
      apiMode: defaultMode,
      restStyle: defaultMode === "rest" ? "pretty" : undefined,
    }
  }

  const { origin, pathname, query } = splitRawAddress(trimmed)
  const pathWithoutTrailing = stripTrailingSlashes(pathname || "/") || "/"

  // 1. 完整 XML-RPC 端点：.../xmlrpc.php
  if (/\/xmlrpc\.php$/i.test(pathWithoutTrailing)) {
    const homePath = pathWithoutTrailing.replace(/\/xmlrpc\.php$/i, "")
    const home = joinHomePath(origin, homePath)
    return {
      home,
      apiUrl: `${origin}${pathWithoutTrailing}`,
      apiMode: "xmlrpc",
    }
  }

  // 2. Pretty REST 端点：.../wp-json 或 .../wp-json/wp/v2
  const prettyMatch = /^(.*)\/wp-json(?:\/wp\/v2)?$/.exec(pathWithoutTrailing)
  if (prettyMatch) {
    const homePath = prettyMatch[1] || ""
    return {
      home: joinHomePath(origin, homePath),
      apiUrl: `${origin}${pathWithoutTrailing}`,
      apiMode: "rest",
      restStyle: "pretty",
    }
  }

  // 3. Plain REST 端点：...?rest_route=/wp/v2 或 .../index.php?rest_route=/wp/v2
  const searchParams = new URLSearchParams(query)
  if (searchParams.has("rest_route")) {
    const route = normalizeRestRoute(searchParams.get("rest_route") ?? "/")
    let homePath = pathWithoutTrailing
    let endpointPath = pathWithoutTrailing

    if (/\/index\.php$/i.test(pathWithoutTrailing)) {
      homePath = pathWithoutTrailing.replace(/\/index\.php$/i, "")
      endpointPath = `${homePath}/index.php`
    } else if (!pathWithoutTrailing || pathWithoutTrailing === "/") {
      homePath = ""
      endpointPath = "/"
    } else {
      endpointPath = `${pathWithoutTrailing}/`
    }

    const home = joinHomePath(origin, homePath)
    const apiPath = endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`
    return {
      home,
      apiUrl: `${origin}${apiPath}?rest_route=${route}`,
      apiMode: "rest",
      restStyle: "plain",
    }
  }

  // 4. 普通首页或其他地址：按默认模式推导对应默认端点
  const homePath = pathWithoutTrailing === "/" ? "" : pathWithoutTrailing
  const home = joinHomePath(origin, homePath)
  return {
    home,
    apiUrl: buildDefaultEndpointFromHome(home, defaultMode, "pretty"),
    apiMode: defaultMode,
    restStyle: defaultMode === "rest" ? "pretty" : undefined,
  }
}

const hasExplicitEndpointMarker = (input: string): boolean => {
  const trimmed = trimText(input)
  if (!trimmed) {
    return false
  }
  const { pathname, query } = splitRawAddress(trimmed)
  const pathWithoutTrailing = stripTrailingSlashes(pathname || "/") || "/"
  if (/\/xmlrpc\.php$/i.test(pathWithoutTrailing)) {
    return true
  }
  if (/\/wp-json(?:\/wp\/v2)?$/.test(pathWithoutTrailing)) {
    return true
  }
  return new URLSearchParams(query).has("rest_route")
}

const buildDefaultEndpointFromHome = (
  home: string,
  mode: WordpressApiMode,
  restStyle: WordpressRestRouteStyle = "pretty"
): string => {
  const normalizedHome = normalizeHome(home)
  if (!normalizedHome) {
    return ""
  }
  if (mode === "xmlrpc") {
    return `${normalizedHome}/xmlrpc.php`
  }
  if (restStyle === "plain") {
    return `${normalizedHome}/?rest_route=/wp/v2`
  }
  return `${normalizedHome}/wp-json/wp/v2`
}

/**
 * 从端点提取对应的站点主页地址。
 *
 * @param endpoint - API 端点地址
 */
const extractRestHome = (endpoint: string): string => {
  const trimmed = trimText(endpoint)
  if (!trimmed) {
    return ""
  }
  if (inferApiModeFromEndpoint(trimmed)) {
    return parseAddressInternal(trimmed, "rest").home
  }
  // 非标准端点：去掉路径最后一段，尽量保留子目录前缀
  const { origin, pathname } = splitRawAddress(trimmed)
  const pathWithoutTrailing = stripTrailingSlashes(pathname || "/") || "/"
  const parentPath = pathWithoutTrailing.replace(/\/[^/]*$/, "")
  return joinHomePath(origin, parentPath)
}

/**
 * 解析用户输入或已保存的地址，得到主页、API 端点和模式。
 *
 * 支持普通首页、完整 XML-RPC 地址、pretty REST 与 plain REST 地址；
 * 保留子目录前缀并去除尾部斜杠。普通首页使用 `defaultMode` 推导默认端点。
 *
 * @param input - 用户输入或配置中的地址
 * @param defaultMode - 普通首页时采用的默认模式（默认 `rest`）
 */
export const parseWordpressAddress = (
  input: string,
  defaultMode: WordpressApiMode = "rest"
): WordpressParsedAddress => {
  return parseAddressInternal(input, defaultMode)
}

/**
 * 根据端点推断 API 模式。
 *
 * @param endpoint - 端点地址
 * @returns 可识别的模式；无法识别时返回 `undefined`
 */
export const inferApiModeFromEndpoint = (endpoint: unknown): WordpressApiMode | undefined => {
  const trimmed = trimText(endpoint)
  if (!trimmed) {
    return undefined
  }

  const { pathname, query } = splitRawAddress(trimmed)
  const pathWithoutTrailing = stripTrailingSlashes(pathname || "/") || "/"

  if (/\/xmlrpc\.php$/i.test(pathWithoutTrailing)) {
    return "xmlrpc"
  }
  if (/\/wp-json(?:\/wp\/v2)?$/.test(pathWithoutTrailing)) {
    return "rest"
  }
  if (new URLSearchParams(query).has("rest_route")) {
    return "rest"
  }
  // 兼容相对写法或未带协议但包含明确标记的地址
  if (/\/xmlrpc\.php(?:\?.*)?$/i.test(trimmed)) {
    return "xmlrpc"
  }
  if (/\/wp-json(?:\/wp\/v2)?(?:\?.*)?$/.test(trimmed) || /[?&]rest_route=/.test(trimmed)) {
    return "rest"
  }
  return undefined
}

/**
 * 判断端点是否属于某模式的标准默认端点形态，并且与当前主页匹配。
 */
const isStandardEndpointForHome = (endpoint: string, home: string, mode: WordpressApiMode): boolean => {
  const parsed = parseAddressInternal(endpoint, mode)
  if (parsed.apiMode !== mode) {
    return false
  }
  const normalizedHome = normalizeHome(home)
  if (!normalizedHome) {
    return false
  }
  if (stripTrailingSlashes(parsed.home) !== normalizedHome) {
    return false
  }

  const { pathname } = splitRawAddress(endpoint)
  const pathWithoutTrailing = stripTrailingSlashes(pathname || "/") || "/"
  if (mode === "xmlrpc") {
    return /\/xmlrpc\.php$/i.test(pathWithoutTrailing)
  }
  return (
    /\/wp-json(?:\/wp\/v2)?$/.test(pathWithoutTrailing) ||
    parsed.restStyle === "plain" ||
    /\/index\.php$/i.test(pathWithoutTrailing)
  )
}

/**
 * 解析最终采用的 API 模式。
 *
 * - 非历史缺失配置：优先使用显式且合法的 `apiMode`，否则按端点推断，默认 `rest`；
 * - 历史缺失配置（合并前存储 JSON 无 `apiMode`）：忽略合并后的默认值，按端点推断；
 *   端点无法识别时回退 `xmlrpc`，保持旧配置可用。
 *
 * @param cfg - 配置对象
 * @param options - 解析选项
 */
export const resolveApiMode = (
  cfg: WordpressAddressLike | undefined,
  options: ResolveWordpressApiModeOptions = {}
): WordpressApiMode => {
  const legacyMissingApiMode = options.legacyMissingApiMode === true
  const explicitMode = cfg?.apiMode

  if (!legacyMissingApiMode && isWordpressApiMode(explicitMode)) {
    return explicitMode
  }

  const endpoint = trimText(cfg?.apiUrl) || trimText(cfg?.home)
  const inferred = inferApiModeFromEndpoint(endpoint)
  if (inferred) {
    return inferred
  }

  if (legacyMissingApiMode) {
    return "xmlrpc"
  }
  return "rest"
}

/**
 * 推导某模式下的默认端点地址。
 *
 * @param home - 站点主页地址
 * @param mode - 目标 API 模式
 * @param restStyle - REST 默认端点风格（默认 pretty）
 */
export const deriveDefaultWordpressEndpoint = (
  home: string,
  mode: WordpressApiMode,
  restStyle: WordpressRestRouteStyle = "pretty"
): string => {
  return buildDefaultEndpointFromHome(home, mode, restStyle)
}

/**
 * 按目标模式补齐或切换端点。
 *
 * - 当前端点已是目标模式的标准端点时保持原样（保留 pretty/plain 风格与子目录）；
 * - 当前端点是另一模式的标准默认端点时，切换为目标模式的默认端点；
 * - 用户自定义端点保持不覆盖；
 * - 没有端点时按主页推导目标模式默认端点。
 *
 * @param cfg - 包含 home/apiUrl/apiMode 的配置
 * @param mode - 目标模式（缺省使用 `cfg.apiMode`）
 */
export const ensureEndpointForMode = (
  cfg: WordpressAddressLike,
  mode?: WordpressApiMode
): EnsureWordpressEndpointResult => {
  const targetMode: WordpressApiMode = isWordpressApiMode(mode)
    ? mode
    : isWordpressApiMode(cfg?.apiMode)
      ? cfg.apiMode
      : resolveApiMode(cfg)

  let home = normalizeHome(cfg?.home)
  if (home && hasExplicitEndpointMarker(home)) {
    home = parseAddressInternal(home, targetMode).home
  }

  const rawApiUrl = trimText(cfg?.apiUrl)
  const endpointMode = inferApiModeFromEndpoint(rawApiUrl)

  let apiUrl = rawApiUrl
  let parsedEndpointHome = ""
  if (rawApiUrl && endpointMode) {
    const parsedEndpoint = parseAddressInternal(rawApiUrl, endpointMode)
    apiUrl = parsedEndpoint.apiUrl
    parsedEndpointHome = parsedEndpoint.home
  }

  if (!home && parsedEndpointHome) {
    home = parsedEndpointHome
  }

  if (!apiUrl) {
    apiUrl = buildDefaultEndpointFromHome(home, targetMode, "pretty")
    return { home, apiUrl, apiMode: targetMode }
  }

  if (!endpointMode) {
    // 自定义端点尊重用户配置，不做覆盖
    return { home, apiUrl, apiMode: targetMode }
  }

  if (endpointMode !== targetMode) {
    if (isStandardEndpointForHome(apiUrl, home, endpointMode)) {
      apiUrl = buildDefaultEndpointFromHome(home, targetMode, "pretty")
    }
    // 非标准自定义端点保持原样
    return { home, apiUrl, apiMode: targetMode }
  }

  return { home, apiUrl, apiMode: targetMode }
}

/**
 * 判断地址的 REST 路由风格。
 *
 * @param endpoint - REST 端点地址
 */
export const getWordpressRestStyle = (endpoint: unknown): WordpressRestRouteStyle | undefined => {
  const trimmed = trimText(endpoint)
  if (!trimmed) {
    return undefined
  }
  const { pathname, query } = splitRawAddress(trimmed)
  const pathWithoutTrailing = stripTrailingSlashes(pathname || "/") || "/"
  if (new URLSearchParams(query).has("rest_route")) {
    return "plain"
  }
  if (/\/wp-json(?:\/wp\/v2)?$/.test(pathWithoutTrailing)) {
    return "pretty"
  }
  return undefined
}

const encodeQueryValue = (value: unknown): string => {
  return encodeURIComponent(String(value))
    .replace(/%3A/gi, ":")
    .replace(/%2C/gi, ",")
}

const encodeRestRoutePath = (route: string): string => {
  return encodeURIComponent(route)
    .replace(/%2F/gi, "/")
    .replace(/%3A/gi, ":")
}

const appendQueryString = (base: string, params?: WordpressRestQuery): string => {
  if (!params) {
    return base
  }
  const queryParts: string[] = []
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") {
      continue
    }
    queryParts.push(`${encodeURIComponent(key)}=${encodeQueryValue(value)}`)
  }
  if (queryParts.length === 0) {
    return base
  }
  const separator = base.includes("?") ? "&" : "?"
  return `${base}${separator}${queryParts.join("&")}`
}

const joinRoutePath = (basePath: string, route: string): string => {
  const trimmedRoute = trimText(route)
  if (!trimmedRoute || trimmedRoute === "/") {
    return basePath
  }
  const normalizedRoute = trimmedRoute.startsWith("/") ? trimmedRoute : `/${trimmedRoute}`
  const normalizedBase = basePath.replace(/\/+$/, "")

  if (normalizedBase.endsWith("/wp-json") && !normalizedRoute.startsWith("/wp/v2")) {
    return `${normalizedBase}/wp/v2${normalizedRoute}`
  }
  if (normalizedBase.endsWith("/wp/v2") && normalizedRoute.startsWith("/wp/v2")) {
    const remaining = normalizedRoute.slice("/wp/v2".length)
    return remaining ? `${normalizedBase}${remaining}` : normalizedBase
  }
  return `${normalizedBase}${normalizedRoute}`
}

const buildPrettyRestUrl = (endpoint: string, route: string, params?: WordpressRestQuery): string => {
  const { origin, pathname } = splitRawAddress(endpoint)
  const pathWithoutTrailing = stripTrailingSlashes(pathname || "/") || "/"
  const basePath = pathWithoutTrailing === "/" ? "" : pathWithoutTrailing
  const joinedPath = joinRoutePath(`${origin}${basePath}`, route)
  return appendQueryString(joinedPath, params)
}

const buildPlainRestUrl = (endpoint: string, route: string, params?: WordpressRestQuery): string => {
  const { origin, pathname, query } = splitRawAddress(endpoint)
  const searchParams = new URLSearchParams(query)
  const existingRoute = searchParams.get("rest_route")
  const routeBase = normalizeRestRoute(existingRoute ?? "/wp/v2")
  const fullRoute = joinRoutePath(routeBase.startsWith("/") ? routeBase : `/${routeBase}`, route)
  const basePath = pathname || "/"
  const base = `${origin}${basePath}`
  const queryParts = [`rest_route=${encodeRestRoutePath(fullRoute)}`]
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === "" || key === "rest_route") {
        continue
      }
      queryParts.push(`${encodeURIComponent(key)}=${encodeQueryValue(value)}`)
    }
  }
  return `${base}?${queryParts.join("&")}`
}

const buildRestUrlWithStyle = (
  endpoint: string,
  style: WordpressRestRouteStyle,
  route: string,
  params?: WordpressRestQuery
): string => {
  const trimmed = trimText(endpoint)
  if (!trimmed) {
    return ""
  }
  if (style === "plain") {
    return buildPlainRestUrl(trimmed, route, params)
  }
  return buildPrettyRestUrl(trimmed, route, params)
}

/**
 * 按当前端点形态构造 REST 请求地址。
 *
 * 支持 pretty（`/wp-json`、`/wp-json/wp/v2`）与 plain（`?rest_route=/wp/v2`、
 * `index.php?rest_route=/wp/v2`）；查询参数用 `&` 正确拼接，不会产生重复 `?`。
 *
 * @param endpoint - REST 地址（通常是配置中的 `apiUrl`）
 * @param route - REST 路由（如 `/posts`、`/user/me`）
 * @param params - 查询参数
 * @param style - 指定路由风格（缺省按端点形态）
 */
export const buildWordpressRestUrl = (
  endpoint: string,
  route: string,
  params?: WordpressRestQuery,
  style?: WordpressRestRouteStyle
): string => {
  const trimmed = trimText(endpoint)
  if (!trimmed) {
    return ""
  }
  const actualStyle = getWordpressRestStyle(trimmed)
  if (style && actualStyle && actualStyle !== style) {
    const home = extractRestHome(trimmed)
    const converted = buildDefaultEndpointFromHome(home, "rest", style)
    return buildRestUrlWithStyle(converted, style, route, params)
  }
  return buildRestUrlWithStyle(trimmed, style ?? actualStyle ?? "pretty", route, params)
}

/**
 * 按指定风格构造 REST 请求地址，用于端点在不同风格间切换或回退。
 *
 * 优先使用配置中的 `apiUrl` 风格；需要另一风格时从主页推导默认端点。
 *
 * @param source - 配置来源（home/apiUrl）
 * @param style - 目标路由风格
 * @param route - REST 路由
 * @param params - 查询参数
 */
export const buildWordpressRestUrlForStyle = (
  source: WordpressRestUrlSource,
  style: WordpressRestRouteStyle,
  route: string,
  params?: WordpressRestQuery
): string => {
  const apiUrl = trimText(source?.apiUrl)
  const endpointStyle = getWordpressRestStyle(apiUrl)
  if (apiUrl && endpointStyle === style) {
    return buildRestUrlWithStyle(apiUrl, style, route, params)
  }

  if (apiUrl && !endpointStyle) {
    // 非标准自定义端点：按 pretty 风格直接追加路由，保持用户配置
    if (style === "pretty") {
      return buildPrettyRestUrl(apiUrl, route, params)
    }
  }

  const home = normalizeHome(source?.home) || extractRestHome(apiUrl)
  if (!home) {
    return ""
  }
  const endpoint = buildDefaultEndpointFromHome(home, "rest", style)
  return buildRestUrlWithStyle(endpoint, style, route, params)
}

/**
 * 构造 REST 根索引地址（`/wp-json/` 或 `?rest_route=/`）。
 *
 * @param source - 配置来源（home/apiUrl）
 * @param style - 目标路由风格
 */
export const buildWordpressRestIndexUrl = (
  source: WordpressRestUrlSource,
  style: WordpressRestRouteStyle
): string => {
  const apiUrl = trimText(source?.apiUrl)
  const home = normalizeHome(source?.home) || extractRestHome(apiUrl)
  if (!home) {
    return ""
  }
  if (style === "plain") {
    return `${home}/?rest_route=/`
  }
  return `${home}/wp-json/`
}

/**
 * 生成按优先级排列的 REST 请求候选地址。
 *
 * 当前 `apiUrl` 为 plain 风格时 plain 优先，其余情况 pretty 优先；
 * 首选失败时可切换到另一风格重试。
 *
 * @param source - 配置来源（home/apiUrl）
 * @param route - REST 路由
 * @param params - 查询参数
 * @param preferredStyle - 指定优先风格
 */
export const buildWordpressRestUrlCandidates = (
  source: WordpressRestUrlSource,
  route: string,
  params?: WordpressRestQuery,
  preferredStyle?: WordpressRestRouteStyle
): string[] => {
  const endpointStyle = getWordpressRestStyle(source?.apiUrl)
  const firstStyle: WordpressRestRouteStyle = preferredStyle ?? endpointStyle ?? "pretty"
  const order: WordpressRestRouteStyle[] =
    firstStyle === "plain" ? ["plain", "pretty"] : ["pretty", "plain"]
  const urls: string[] = []
  for (const style of order) {
    const url = buildWordpressRestUrlForStyle(source, style, route, params)
    if (url && !urls.includes(url)) {
      urls.push(url)
    }
  }
  return urls
}

/**
 * 用于处理WordPress相关操作的实用工具类
 */
class WordpressUtils {
  /**
   * 解析给定的主页地址并生成相应的apiUrl地址。
   *
   * 保留旧调用方（WordPress.com 等）默认推导 XML-RPC 端点的行为；
   * 输入本身包含 XML-RPC/REST 明确端点标记时，返回对应的规范化端点。
   *
   * @param home - 主页地址
   */
  public static parseHomeAndUrl(home: string): { home: string; apiUrl: string } {
    const parsed = parseAddressInternal(home, "xmlrpc")
    return { home: parsed.home, apiUrl: parsed.apiUrl }
  }

  /**
   * 解析 WordPress 地址与 API 模式（默认 REST）。
   *
   * @param input - 用户输入或配置地址
   * @param defaultMode - 普通首页时采用的默认模式
   */
  public static parseAddress(input: string, defaultMode: WordpressApiMode = "rest"): WordpressParsedAddress {
    return parseWordpressAddress(input, defaultMode)
  }

  /**
   * 根据端点推断 API 模式。
   *
   * @param endpoint - 端点地址
   */
  public static inferApiModeFromEndpoint(endpoint: unknown): WordpressApiMode | undefined {
    return inferApiModeFromEndpoint(endpoint)
  }

  /**
   * 解析最终使用的 API 模式。
   *
   * @param cfg - 配置对象
   * @param options - 解析选项
   */
  public static resolveApiMode(
    cfg: WordpressAddressLike | undefined,
    options: ResolveWordpressApiModeOptions = {}
  ): WordpressApiMode {
    return resolveApiMode(cfg, options)
  }

  /**
   * 按目标模式补齐或切换端点。
   *
   * @param cfg - 配置对象
   * @param mode - 目标模式
   */
  public static ensureEndpointForMode(
    cfg: WordpressAddressLike,
    mode?: WordpressApiMode
  ): EnsureWordpressEndpointResult {
    return ensureEndpointForMode(cfg, mode)
  }

  /**
   * 推导某模式的默认端点。
   *
   * @param home - 站点主页
   * @param mode - API 模式
   * @param restStyle - REST 风格
   */
  public static deriveDefaultEndpoint(
    home: string,
    mode: WordpressApiMode,
    restStyle: WordpressRestRouteStyle = "pretty"
  ): string {
    return deriveDefaultWordpressEndpoint(home, mode, restStyle)
  }

  /**
   * 构造 REST 请求地址。
   *
   * @param endpoint - REST 端点
   * @param route - 路由
   * @param params - 查询参数
   * @param style - 指定风格
   */
  public static buildRestUrl(
    endpoint: string,
    route: string,
    params?: WordpressRestQuery,
    style?: WordpressRestRouteStyle
  ): string {
    return buildWordpressRestUrl(endpoint, route, params, style)
  }

  /**
   * 生成 REST 请求候选地址。
   *
   * @param source - 配置来源
   * @param route - 路由
   * @param params - 查询参数
   * @param preferredStyle - 优先风格
   */
  public static buildRestUrlCandidates(
    source: WordpressRestUrlSource,
    route: string,
    params?: WordpressRestQuery,
    preferredStyle?: WordpressRestRouteStyle
  ): string[] {
    return buildWordpressRestUrlCandidates(source, route, params, preferredStyle)
  }
}

export default WordpressUtils
