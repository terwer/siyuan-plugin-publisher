/* GNU General Public License, version 3. Copyright (C) 2026 Terwer, Inc. */

import { createPrivateBinClient, PrivateBinError } from "~/src/adaptors/privatebin/privateBinClient.ts"
import { useProxy } from "~/src/composables/useProxy.ts"
import { useSiyuanApi } from "~/src/composables/useSiyuanApi.ts"
import { useSiyuanDevice } from "~/src/composables/useSiyuanDevice.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { createJsonFetchClient } from "~/src/utils/jsonFetchClient.ts"
import { decodeProxyResponseBody } from "~/src/utils/proxyResponseBody.ts"

export function usePrivateBin() {
  const { proxyFetch, isUseSiyuanProxy } = useProxy()
  const { isInSiyuanOrSiyuanNewWin } = useSiyuanDevice()
  const { kernelApi } = useSiyuanApi()
  const transport = createJsonFetchClient({
    appInstance: new PublisherAppInstance(),
    isUseSiyuanProxy,
    isInSiyuanOrSiyuanNewWin,
    siyuanForwardProxyFetch: (url, headers, params, method, type, force, encoding, response) => {
      if (method === "HEAD") throw new PrivateBinError("request")
      return proxyFetch(url, headers, params, method, type, force, encoding, response)
    },
    // Revocation tokens must not fall back to shared middleware.
    middlewareFetch: async () => { throw new PrivateBinError("request") },
  })

  const client = createPrivateBinClient(async (url, method, body) => {
    const result = await transport.fetch({
      url, method, headers: [{ "X-Requested-With": "JSONHttpRequest", Accept: "application/ld+json, application/json" }],
      params: body ? JSON.stringify(body) : undefined,
      contentType: "application/json",
      responseEncoding: "base64",
      forceProxy: true,
    })
    const status = Number(result?.status ?? result?.StatusCode)
    if (!(status >= 200 && status < 300)) throw new PrivateBinError("request")
    try {
      return JSON.parse(decodeProxyResponseBody(result.body ?? result.Body, "base64"))
    } catch {
      throw new PrivateBinError("response")
    }
  }, globalThis.crypto)

  async function readMarkdown(pageId: string): Promise<string> {
    const data = await kernelApi.exportMdContent(pageId)
    if (typeof data?.content !== "string") throw new PrivateBinError("content")
    return data.content
  }

  return { ...client, readMarkdown }
}
