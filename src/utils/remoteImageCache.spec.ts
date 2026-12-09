/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import type { MediaCacheContext } from "~/src/utils/mediaCacheContext.ts"
import {
  getRemoteImageCacheAttrKey,
  hashRemoteImageSource,
  readRemoteImageCache,
  writeRemoteImageCache,
} from "~/src/utils/remoteImageCache.ts"

const createContext = (options?: { platformKey?: string; endpoint?: string }) => {
  const attrs: Record<string, string> = {}
  const context: MediaCacheContext = {
    docId: "doc-1",
    platformKey: options?.platformKey ?? "metaweblog_Cnblogs-abc",
    endpoint: options?.endpoint ?? "https://rpc.cnblogs.com/metaweblog/demo",
    kernelApi: {
      getBlockAttrs: async () => ({ ...attrs }),
      setSingleBlockAttr: async (_blockId: string, key: string, value: string) => {
        attrs[key] = value
      },
    },
  }
  return { context, attrs }
}

describe("remoteImageCache", () => {
  it("round-trips uploaded URLs per document and platform", async () => {
    const { context, attrs } = createContext()
    const cache = await readRemoteImageCache(context, "bundled")
    const key = hashRemoteImageSource("https://cdn.example.com/a.png")
    cache.items[key] = { source: "https://cdn.example.com/a.png", url: "https://img.cnblogs.com/a.png", updatedAt: 1 }

    await writeRemoteImageCache(context, "bundled", cache)
    const reloaded = await readRemoteImageCache(context, "bundled")

    expect(reloaded.items[key].url).toBe("https://img.cnblogs.com/a.png")
    expect(Object.keys(attrs)).toContain(getRemoteImageCacheAttrKey(context))
  })

  it("isolates cache by platform key and endpoint", async () => {
    const { context } = createContext()
    const cache = await readRemoteImageCache(context, "bundled")
    cache.items[hashRemoteImageSource("https://cdn.example.com/a.png")] = {
      source: "https://cdn.example.com/a.png",
      url: "https://img.cnblogs.com/a.png",
      updatedAt: 1,
    }
    await writeRemoteImageCache(context, "bundled", cache)

    const otherPlatform = { ...context, platformKey: "metaweblog_Cnblogs-other" }
    expect(Object.keys((await readRemoteImageCache(otherPlatform, "bundled")).items)).toHaveLength(0)

    const otherEndpoint = { ...context, endpoint: "https://rpc.cnblogs.com/metaweblog/other" }
    expect(Object.keys((await readRemoteImageCache(otherEndpoint, "bundled")).items)).toHaveLength(0)

    expect(Object.keys((await readRemoteImageCache(context, "picgo")).items)).toHaveLength(0)
  })

  it("returns an empty cache for malformed JSON and keeps publishing safe", async () => {
    const { context, attrs } = createContext()
    attrs[getRemoteImageCacheAttrKey(context)] = "{not-json"

    const cache = await readRemoteImageCache(context, "bundled")

    expect(cache.items).toEqual({})
    expect(cache.service).toBe("bundled")
  })

  it("uses an endpoint-based key when the platform key is unavailable", () => {
    const { context } = createContext({ platformKey: "" })
    expect(getRemoteImageCacheAttrKey(context)).toMatch(/^custom-syp-remote-image-cache-endpoint-/)
  })
})
