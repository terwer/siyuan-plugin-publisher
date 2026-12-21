/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { Post, PostStatusEnum, UserBlog, type PublishValidationResult } from "zhi-blog-api"
import { BaseBlogApi } from "~/src/adaptors/api/base/baseBlogApi.ts"
import type { WriteFreelyConfig } from "~/src/adaptors/api/writefreely/writeFreelyConfig.ts"
import type { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { decodeProxyResponseBody } from "~/src/utils/proxyResponseBody.ts"
import { translateNonVueI18n } from "~/src/utils/nonVueI18n.ts"

type Method = "GET" | "POST" | "DELETE"
type Collection = { alias: string; title?: string }
type RemotePost = { id: string; url?: string; title?: string; body?: string }

function failure(key: string): Error {
  return new Error(translateNonVueI18n(`setting.writefreely.error.${key}`))
}

function httpUrl(value: string): URL {
  const url = new URL(value)
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid HTTP URL")
  }
  return url
}

function instanceUrl(value: string): string {
  try {
    const url = httpUrl(value.trim())
    if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      throw new Error("HTTPS required outside loopback")
    }
    return url.href.replace(/\/+$/, "")
  } catch {
    throw failure("instance")
  }
}

function postId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9]+$/.test(value)) throw failure("response")
  return value
}

// Keep the canonical URL returned by the server: single-user instances have no collection segment.
function publishedPost(value: string): { id: string; url: string; instance: string; collection: string } {
  try {
    const { id, url, instance, collection } = JSON.parse(value)
    if (typeof collection !== "string" || !/^[A-Za-z0-9-]+$/.test(collection)) throw failure("response")
    return { id: postId(id), url: httpUrl(url).href, instance: instanceUrl(instance), collection }
  } catch {
    throw failure("response")
  }
}

export class WriteFreelyApiAdaptor extends BaseBlogApi {
  protected declare cfg: WriteFreelyConfig

  constructor(app: PublisherAppInstance, cfg: WriteFreelyConfig) {
    super(app, cfg)
  }

  public override async checkAuth(): Promise<boolean> {
    await this.getUsersBlogs()
    return true
  }

  public override async validatePublish(): Promise<PublishValidationResult> {
    try {
      this.credentials()
      this.collectionAlias()
      return { canPublish: true }
    } catch (error) {
      return { canPublish: false, reason: (error as Error).message }
    }
  }

  public override async getUsersBlogs(): Promise<UserBlog[]> {
    const items = await this.request<Collection[]>("/api/me/collections")
    if (!Array.isArray(items)) throw failure("response")
    const collections = items.filter((item) => item && /^[A-Za-z0-9-]+$/.test(item.alias ?? ""))
    if (!collections.length) throw failure("noCollections")
    return collections.map(({ alias, title }) => Object.assign(new UserBlog(), { blogid: alias, blogName: title || alias }))
  }

  public override async newPost(post: Post, publish?: boolean): Promise<string> {
    const body = this.postBody(post, publish)
    const collection = this.collectionAlias()
    // Only publish where the token can also read the collection afterwards.
    const target = await this.request<Collection>(`/api/collections/${collection}`)
    if (target?.alias !== collection) throw failure("response")
    const data = await this.request<RemotePost>(`/api/collections/${collection}/posts`, "POST", body)
    const id = postId(data?.id)
    if (!data?.url) throw failure("response")
    const ref = JSON.stringify({ id, url: data.url, instance: this.credentials().base, collection })
    publishedPost(ref)
    return ref
  }

  public override async editPost(ref: string, post: Post, publish?: boolean): Promise<boolean> {
    const { id } = this.boundPost(ref)
    // Omitting slug and collection keeps the current article and its link in place.
    const data = await this.request<RemotePost>(`/api/posts/${id}`, "POST", this.postBody(post, publish))
    if (data?.id !== id) throw failure("response")
    return true
  }

  public override async deletePost(ref: string): Promise<boolean> {
    await this.request(`/api/posts/${this.boundPost(ref).id}`, "DELETE")
    return true
  }

  public override async getPost(ref: string): Promise<Post> {
    const { id, url, collection } = this.boundPost(ref)
    const data = await this.request<RemotePost>(`/api/posts/${id}`)
    if (data?.id !== id || typeof data.body !== "string") throw failure("response")
    return Object.assign(new Post(), {
      postid: ref,
      permalink: url,
      cate_slugs: [collection],
      title: data.title ?? "",
      description: data.body,
      markdown: data.body,
    })
  }

  public override async getPreviewUrl(ref: string): Promise<string> {
    return publishedPost(ref).url
  }

  private boundPost(ref: string) {
    const post = publishedPost(ref)
    if (post.instance !== instanceUrl(this.cfg.home ?? "")) throw failure("changedInstance")
    return post
  }

  private collectionAlias(): string {
    const alias = this.cfg.blogid?.trim() ?? ""
    if (!/^[A-Za-z0-9-]+$/.test(alias)) throw failure("collection")
    return alias
  }

  private credentials() {
    const base = instanceUrl(this.cfg.home ?? "")
    const token = this.cfg.password?.trim()
    if (!token || /\s/.test(token)) throw failure("token")
    return { base, token }
  }

  private postBody(post: Post, publish?: boolean) {
    if (publish === false || (post.post_status && post.post_status !== PostStatusEnum.PostStatusEnum_Publish)) {
      throw failure("publishOnly")
    }
    return { title: post.title, body: post.description }
  }

  private async request<T>(path: string, method: Method = "GET", body?: Record<string, string>): Promise<T> {
    const { base, token } = this.credentials()
    let result: { status?: number; StatusCode?: number; body?: string; Body?: string }
    try {
      // Keep instance credentials on the plugin or SiYuan kernel transport, not shared middleware.
      result = await this.apiFetch(
        `${base}${path}`, [{ Authorization: `Token ${token}`, Accept: "application/json" }],
        body ? JSON.stringify(body) : undefined, method, "application/json", true, "text", "base64"
      )
    } catch (error) {
      const status = (error as { status?: number } | undefined)?.status
      throw failure(status === 401 || status === 403 ? "auth" : status === 404 ? "notFound" : "request")
    }
    const status = Number(result?.status ?? result?.StatusCode)
    if (status === 204 && method === "DELETE") return undefined as T
    if (!(status >= 200 && status < 300)) throw failure("request")
    let envelope: { code?: number; data?: T }
    try {
      envelope = JSON.parse(decodeProxyResponseBody(result.body ?? result.Body, "base64"))
    } catch {
      throw failure("response")
    }
    if (!envelope || typeof envelope.code !== "number") throw failure("response")
    if (envelope.code === 401 || envelope.code === 403) throw failure("auth")
    if (envelope.code === 404) throw failure("notFound")
    if (envelope.code < 200 || envelope.code >= 300) throw failure("request")
    return envelope.data as T
  }
}
