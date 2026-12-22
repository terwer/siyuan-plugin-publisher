/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import WordpressUtils, {
  buildWordpressRestIndexUrl,
  buildWordpressRestUrl,
  buildWordpressRestUrlCandidates,
  buildWordpressRestUrlForStyle,
  deriveDefaultWordpressEndpoint,
  ensureEndpointForMode,
  getWordpressRestStyle,
  inferApiModeFromEndpoint,
  parseWordpressAddress,
  resolveApiMode,
} from "~/src/adaptors/api/wordpress/wordpressUtils.ts"

describe("WordpressUtils 地址解析", () => {
  it("普通首页默认推导 REST 的子目录 pretty 端点", () => {
    const parsed = parseWordpressAddress("https://demo.example.com/blog/", "rest")

    expect(parsed.home).toBe("https://demo.example.com/blog")
    expect(parsed.apiUrl).toBe("https://demo.example.com/blog/wp-json/wp/v2")
    expect(parsed.apiMode).toBe("rest")
    expect(parsed.restStyle).toBe("pretty")
  })

  it("空地址返回空端点与默认模式", () => {
    const parsed = parseWordpressAddress("", "rest")

    expect(parsed).toEqual({
      home: "",
      apiUrl: "",
      apiMode: "rest",
      restStyle: "pretty",
    })
  })

  it("完整 XML-RPC 地址保留子目录并去除尾斜杠", () => {
    const parsed = parseWordpressAddress("https://demo.example.com/blog/xmlrpc.php/", "rest")

    expect(parsed.home).toBe("https://demo.example.com/blog")
    expect(parsed.apiUrl).toBe("https://demo.example.com/blog/xmlrpc.php")
    expect(parsed.apiMode).toBe("xmlrpc")
  })

  it("pretty REST /wp-json 根地址", () => {
    const parsed = parseWordpressAddress("https://demo.example.com/blog/wp-json/", "xmlrpc")

    expect(parsed.home).toBe("https://demo.example.com/blog")
    expect(parsed.apiUrl).toBe("https://demo.example.com/blog/wp-json")
    expect(parsed.apiMode).toBe("rest")
    expect(parsed.restStyle).toBe("pretty")
  })

  it("pretty REST /wp-json/wp/v2 地址", () => {
    const parsed = parseWordpressAddress("https://demo.example.com/blog/wp-json/wp/v2/", "xmlrpc")

    expect(parsed.home).toBe("https://demo.example.com/blog")
    expect(parsed.apiUrl).toBe("https://demo.example.com/blog/wp-json/wp/v2")
    expect(parsed.apiMode).toBe("rest")
    expect(parsed.restStyle).toBe("pretty")
  })

  it("plain REST 根地址 ?rest_route=/wp/v2", () => {
    const parsed = parseWordpressAddress("https://demo.example.com/?rest_route=/wp/v2/", "xmlrpc")

    expect(parsed.home).toBe("https://demo.example.com")
    expect(parsed.apiUrl).toBe("https://demo.example.com/?rest_route=/wp/v2")
    expect(parsed.apiMode).toBe("rest")
    expect(parsed.restStyle).toBe("plain")
  })

  it("plain REST 子目录 index.php?rest_route 地址", () => {
    const parsed = parseWordpressAddress(
      "https://demo.example.com/blog/index.php?rest_route=%2Fwp%2Fv2",
      "xmlrpc"
    )

    expect(parsed.home).toBe("https://demo.example.com/blog")
    expect(parsed.apiUrl).toBe("https://demo.example.com/blog/index.php?rest_route=/wp/v2")
    expect(parsed.apiMode).toBe("rest")
    expect(parsed.restStyle).toBe("plain")
  })

  it("plain REST 子目录 ?rest_route 地址", () => {
    const parsed = parseWordpressAddress("https://demo.example.com/blog/?rest_route=/wp/v2", "rest")

    expect(parsed.home).toBe("https://demo.example.com/blog")
    expect(parsed.apiUrl).toBe("https://demo.example.com/blog/?rest_route=/wp/v2")
    expect(parsed.restStyle).toBe("plain")
  })

  it("parseHomeAndUrl 对普通首页保持 XML-RPC 默认行为", () => {
    expect(WordpressUtils.parseHomeAndUrl("https://demo.example.com/")).toEqual({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/xmlrpc.php",
    })
    expect(WordpressUtils.parseHomeAndUrl("https://demo.example.com/sub")).toEqual({
      home: "https://demo.example.com/sub",
      apiUrl: "https://demo.example.com/sub/xmlrpc.php",
    })
  })

  it("parseHomeAndUrl 支持完整 XML-RPC 与 REST 地址", () => {
    expect(WordpressUtils.parseHomeAndUrl("https://demo.example.com/xmlrpc.php")).toEqual({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/xmlrpc.php",
    })
    expect(WordpressUtils.parseHomeAndUrl("https://demo.example.com/wp-json/wp/v2/")).toEqual({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/wp-json/wp/v2",
    })
  })
})

describe("WordpressUtils 模式推断与端点切换", () => {
  it("inferApiModeFromEndpoint 识别各类端点", () => {
    expect(inferApiModeFromEndpoint("https://demo.example.com/xmlrpc.php")).toBe("xmlrpc")
    expect(inferApiModeFromEndpoint("https://demo.example.com/sub/xmlrpc.php")).toBe("xmlrpc")
    expect(inferApiModeFromEndpoint("https://demo.example.com/wp-json")).toBe("rest")
    expect(inferApiModeFromEndpoint("https://demo.example.com/wp-json/wp/v2/")).toBe("rest")
    expect(inferApiModeFromEndpoint("https://demo.example.com/?rest_route=/wp/v2")).toBe("rest")
    expect(inferApiModeFromEndpoint("https://demo.example.com/index.php?rest_route=/wp/v2")).toBe("rest")
    expect(inferApiModeFromEndpoint("https://demo.example.com/custom-api")).toBeUndefined()
    expect(inferApiModeFromEndpoint("")).toBeUndefined()
  })

  it("显式 apiMode 优先于端点推断", () => {
    expect(resolveApiMode({ apiUrl: "https://demo.example.com/xmlrpc.php", apiMode: "rest" })).toBe("rest")
    expect(resolveApiMode({ apiUrl: "https://demo.example.com/wp-json/wp/v2", apiMode: "xmlrpc" })).toBe(
      "xmlrpc"
    )
  })

  it("历史缺失 apiMode 时按端点推断", () => {
    expect(
      resolveApiMode(
        { apiUrl: "https://demo.example.com/xmlrpc.php", apiMode: "rest" },
        { legacyMissingApiMode: true }
      )
    ).toBe("xmlrpc")
    expect(
      resolveApiMode(
        { apiUrl: "https://demo.example.com/wp-json/wp/v2", apiMode: "rest" },
        { legacyMissingApiMode: true }
      )
    ).toBe("rest")
    expect(
      resolveApiMode(
        { apiUrl: "https://demo.example.com/?rest_route=/wp/v2", apiMode: "rest" },
        { legacyMissingApiMode: true }
      )
    ).toBe("rest")
    // 无法识别的历史端点回退 XML-RPC，避免破坏旧配置
    expect(
      resolveApiMode(
        { apiUrl: "https://demo.example.com/custom-api", apiMode: "rest" },
        { legacyMissingApiMode: true }
      )
    ).toBe("xmlrpc")
  })

  it("非历史配置默认 REST", () => {
    expect(resolveApiMode({})).toBe("rest")
    expect(resolveApiMode({ home: "https://demo.example.com" })).toBe("rest")
    expect(resolveApiMode({ apiUrl: "https://demo.example.com/custom-api" })).toBe("rest")
  })

  it("默认端点双向无损推导", () => {
    expect(deriveDefaultWordpressEndpoint("https://demo.example.com", "rest")).toBe(
      "https://demo.example.com/wp-json/wp/v2"
    )
    expect(deriveDefaultWordpressEndpoint("https://demo.example.com/", "rest", "plain")).toBe(
      "https://demo.example.com/?rest_route=/wp/v2"
    )
    expect(deriveDefaultWordpressEndpoint("https://demo.example.com/sub", "xmlrpc")).toBe(
      "https://demo.example.com/sub/xmlrpc.php"
    )
  })

  it("ensureEndpointForMode 在 XML-RPC 与 REST 默认端点间切换并保留子目录", () => {
    const xmlrpc = ensureEndpointForMode(
      { home: "https://demo.example.com/blog", apiUrl: "https://demo.example.com/blog/xmlrpc.php", apiMode: "xmlrpc" },
      "rest"
    )
    expect(xmlrpc).toEqual({
      home: "https://demo.example.com/blog",
      apiUrl: "https://demo.example.com/blog/wp-json/wp/v2",
      apiMode: "rest",
    })

    const back = ensureEndpointForMode(xmlrpc, "xmlrpc")
    expect(back).toEqual({
      home: "https://demo.example.com/blog",
      apiUrl: "https://demo.example.com/blog/xmlrpc.php",
      apiMode: "xmlrpc",
    })
  })

  it("ensureEndpointForMode 切换 plain REST 端点", () => {
    const result = ensureEndpointForMode(
      {
        home: "https://demo.example.com/blog",
        apiUrl: "https://demo.example.com/blog/?rest_route=/wp/v2",
        apiMode: "rest",
      },
      "xmlrpc"
    )
    expect(result.apiUrl).toBe("https://demo.example.com/blog/xmlrpc.php")
    expect(result.apiMode).toBe("xmlrpc")
  })

  it("ensureEndpointForMode 保留同风格端点与自定义端点", () => {
    expect(
      ensureEndpointForMode({
        home: "https://demo.example.com/blog",
        apiUrl: "https://demo.example.com/blog/index.php?rest_route=/wp/v2",
        apiMode: "rest",
      })
    ).toEqual({
      home: "https://demo.example.com/blog",
      apiUrl: "https://demo.example.com/blog/index.php?rest_route=/wp/v2",
      apiMode: "rest",
    })

    expect(
      ensureEndpointForMode(
        {
          home: "https://demo.example.com",
          apiUrl: "https://demo.example.com/custom-api",
          apiMode: "xmlrpc",
        },
        "rest"
      )
    ).toEqual({
      home: "https://demo.example.com",
      apiUrl: "https://demo.example.com/custom-api",
      apiMode: "rest",
    })

    expect(
      ensureEndpointForMode(
        {
          home: "https://demo.example.com",
          apiUrl: "https://demo.example.com/sub/xmlrpc.php",
          apiMode: "xmlrpc",
        },
        "rest"
      ).apiUrl
    ).toBe("https://demo.example.com/sub/xmlrpc.php")
  })

  it("ensureEndpointForMode 端点缺失时按主页推导目标模式默认端点", () => {
    expect(
      ensureEndpointForMode({ home: "https://demo.example.com/blog/" }, "rest")
    ).toEqual({
      home: "https://demo.example.com/blog",
      apiUrl: "https://demo.example.com/blog/wp-json/wp/v2",
      apiMode: "rest",
    })
  })
})

describe("WordpressUtils REST URL 构造", () => {
  it("按 pretty /wp-json/wp/v2 构造地址并拼接查询参数", () => {
    expect(
      buildWordpressRestUrl(
        "https://demo.example.com/wp-json/wp/v2",
        "/posts",
        { context: "edit", _embed: "wp:term", per_page: 10 }
      )
    ).toBe("https://demo.example.com/wp-json/wp/v2/posts?context=edit&_embed=wp:term&per_page=10")
  })

  it("按 pretty /wp-json 根地址补全 /wp/v2", () => {
    expect(
      buildWordpressRestUrl("https://demo.example.com/blog/wp-json", "/categories", { per_page: 100 })
    ).toBe("https://demo.example.com/blog/wp-json/wp/v2/categories?per_page=100")
  })

  it("按 plain ?rest_route 构造地址并使用 & 拼接参数", () => {
    expect(
      buildWordpressRestUrl(
        "https://demo.example.com/?rest_route=/wp/v2",
        "/posts",
        { _embed: "wp:term", context: "edit" }
      )
    ).toBe("https://demo.example.com/?rest_route=/wp/v2/posts&_embed=wp:term&context=edit")
  })

  it("按 plain index.php?rest_route 保留子目录与 index.php", () => {
    expect(
      buildWordpressRestUrl(
        "https://demo.example.com/blog/index.php?rest_route=/wp/v2",
        "/posts/1",
        { context: "edit" }
      )
    ).toBe("https://demo.example.com/blog/index.php?rest_route=/wp/v2/posts/1&context=edit")
  })

  it("跳过空查询参数并正确编码逗号与冒号", () => {
    expect(
      buildWordpressRestUrl(
        "https://demo.example.com/wp-json/wp/v2",
        "/categories",
        { include: "1,2,3", search: "", missing: undefined, page: 0 }
      )
    ).toBe("https://demo.example.com/wp-json/wp/v2/categories?include=1,2,3&page=0")
  })

  it("支持显式切换 pretty 与 plain 风格", () => {
    expect(
      buildWordpressRestUrl(
        "https://demo.example.com/wp-json/wp/v2",
        "/posts",
        { per_page: 1 },
        "plain"
      )
    ).toBe("https://demo.example.com/?rest_route=/wp/v2/posts&per_page=1")

    expect(
      buildWordpressRestUrl(
        "https://demo.example.com/blog/index.php?rest_route=/wp/v2",
        "/posts",
        { per_page: 1 },
        "pretty"
      )
    ).toBe("https://demo.example.com/blog/wp-json/wp/v2/posts?per_page=1")
  })

  it("候选地址按当前端点形态决定优先级", () => {
    const plainFirst = buildWordpressRestUrlCandidates(
      { apiUrl: "https://demo.example.com/?rest_route=/wp/v2", home: "https://demo.example.com" },
      "/posts",
      { per_page: 1 }
    )
    expect(plainFirst).toEqual([
      "https://demo.example.com/?rest_route=/wp/v2/posts&per_page=1",
      "https://demo.example.com/wp-json/wp/v2/posts?per_page=1",
    ])

    const prettyFirst = buildWordpressRestUrlCandidates(
      { apiUrl: "https://demo.example.com/blog/wp-json/wp/v2", home: "https://demo.example.com/blog" },
      "/categories",
      { per_page: 100 }
    )
    expect(prettyFirst).toEqual([
      "https://demo.example.com/blog/wp-json/wp/v2/categories?per_page=100",
      "https://demo.example.com/blog/?rest_route=/wp/v2/categories&per_page=100",
    ])
  })

  it("按指定风格构造地址与根索引地址", () => {
    expect(
      buildWordpressRestUrlForStyle(
        { apiUrl: "https://demo.example.com/wp-json/wp/v2", home: "https://demo.example.com" },
        "plain",
        "/users/me",
        { context: "edit" }
      )
    ).toBe("https://demo.example.com/?rest_route=/wp/v2/users/me&context=edit")

    expect(
      buildWordpressRestIndexUrl(
        { apiUrl: "https://demo.example.com/blog/wp-json/wp/v2", home: "https://demo.example.com/blog" },
        "pretty"
      )
    ).toBe("https://demo.example.com/blog/wp-json/")
    expect(
      buildWordpressRestIndexUrl(
        { apiUrl: "https://demo.example.com/blog/?rest_route=/wp/v2", home: "https://demo.example.com/blog" },
        "plain"
      )
    ).toBe("https://demo.example.com/blog/?rest_route=/")
  })

  it("getWordpressRestStyle 识别风格", () => {
    expect(getWordpressRestStyle("https://demo.example.com/wp-json/wp/v2")).toBe("pretty")
    expect(getWordpressRestStyle("https://demo.example.com/wp-json")).toBe("pretty")
    expect(getWordpressRestStyle("https://demo.example.com/?rest_route=/wp/v2")).toBe("plain")
    expect(getWordpressRestStyle("https://demo.example.com/index.php?rest_route=/wp/v2")).toBe("plain")
    expect(getWordpressRestStyle("https://demo.example.com/custom-api")).toBeUndefined()
  })
})
