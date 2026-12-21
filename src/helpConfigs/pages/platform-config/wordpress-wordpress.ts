/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *            Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 */
import type { PageHelpConfig } from "~/src/types/IPageHelpConfig"
import { platformDocUrl } from "~/src/utils/site"

export const wordpressHelpConfig: PageHelpConfig = {
  pageId: "platform-config/wordpress_Wordpress",
  helpUrl: platformDocUrl("wordpress-wordpress"),
  summary:
    "通过 REST API 或 XML-RPC 把思源笔记发布到自建/托管的 WordPress 站点。新建账号默认使用 REST API（支持自定义发布时间、自动创建分类/标签）；历史配置可按端点自动识别并保留 XML-RPC。站点地址可粘贴普通首页或完整接口地址，插件会自动推导对应端点。",
  fields: {
    home: {
      tip: "你的 WordPress 站点首页地址，如 https://yourblog.com；也可粘贴完整 XML-RPC（/xmlrpc.php）或 REST（/wp-json/...、?rest_route=...）地址，插件会自动识别模式并同步端点。",
      placeholder: "https://yourblog.com",
    },
    apiMode: {
      tip: "发布协议：REST API（推荐，支持自定义发布时间、分类/标签自动创建）或 XML-RPC（兼容旧站点）。切换时仅在端点为空或仍为另一协议默认推导值时自动更新端点，自定义端点保持不变。",
      placeholder: "REST API（推荐）",
    },
    apiUrl: {
      tip: "API 端点：XML-RPC 通常为首页下的 /xmlrpc.php；REST 支持 pretty 固定链接 https://<站点>/wp-json/wp/v2 与 plain 固定链接 https://<站点>/?rest_route=/wp/v2（也兼容 index.php?rest_route=）。",
      placeholder: "https://yourblog.com/wp-json/wp/v2",
    },
    username: { tip: "WordPress 管理员或发布账号的登录用户名（不是昵称）。", placeholder: "your-wordpress-name" },
    password: {
      tip: "WordPress 密码：XML-RPC 建议使用应用程序密码（也可用登录密码）；REST API 必须使用应用程序密码，并确保站点启用 HTTPS（本地 HTTP 站点需设置 WP_ENVIRONMENT_TYPE=local）。",
      placeholder: "your-application-password",
    },
    previewUrl: {
      tip: "查看文章链接模板，默认 /?p=[postid]，与 WordPress 默认固定链接一致，通常保持默认。",
      placeholder: "/?p=[postid]",
    },
    pageType: {
      tip: "正文提交格式：XML-RPC 与 REST 双模式默认按 HTML 提交（插件先把笔记转成 HTML）；选 Markdown 则提交 Markdown 原文。",
    },
    picbedService: {
      tip:
        "图片发布方式：XML-RPC 经 metaWeblog.newMediaObject、REST 经 /wp/v2/media 上传到 WordPress 媒体库；" +
        "也可改用你配置的 PicGo 图床，或选「不使用」按原图地址引用（需图片公网可访问）。",
    },
  },
  faq: [
    {
      q: "REST API 模式需要哪些准备？",
      a: "需要 WordPress 5.6+。在后台「用户 → 编辑 → 应用程序密码」生成专用密码填入；站点应启用 HTTPS（本地开发 HTTP 站点需在 wp-config.php 或环境变量设置 WP_ENVIRONMENT_TYPE=local）。可通过 GET /wp-json/wp/v2/users/me 检查 REST 与认证是否可用。",
    },
    {
      q: "REST API 返回 404 或 HTML 页面？",
      a: "插件会先按当前端点风格请求，遇到路由级 404/HTML/rest_no_route 自动在 pretty（/wp-json/...）与 plain（?rest_route=...）之间回退一次。仍失败时检查固定链接设置、安全插件/服务器重写规则是否拦截 REST，以及登录跳转是否把 API 请求重定向到 HTML 页面。",
    },
    {
      q: "REST 验证返回 401 或 403？",
      a: "401 检查是否使用应用程序密码、站点是否 HTTPS（本地需 WP_ENVIRONMENT_TYPE=local）；403 检查当前用户角色是否有发布文章、上传媒体、管理分类/标签权限。使用 Apache/Nginx 时，确认 Authorization 请求头未被 fastcgi 或代理剥离。",
    },
    {
      q: "REST 模式下 siyuanid 没写入？",
      a: "REST 写入 meta.siyuanid 前需在 WordPress 注册 post meta 并开启 show_in_rest（register_post_meta 参数 show_in_rest => true）；未注册导致 400 时插件会自动去掉 meta 重试一次并提示，正文仍会正常发布。XML-RPC 模式通过 custom_fields 写入，无需注册。",
    },
    {
      q: "REST 模式下分类/标签怎么处理？",
      a: "分类与标签仍按名称填写；发布时插件按名称解析并自动创建不存在的分类/标签后转为 ID 提交，遇到 term_exists 会复用已有 ID。当前账号需有创建分类/标签的权限，创建失败会报错并中止本次发布，避免静默丢失分类或标签。",
    },
    {
      q: "XML-RPC 被禁用？",
      a: "检查 WordPress 是否开启了 XML-RPC，或确认安全插件没有拦截 /xmlrpc.php；若站点允许 REST API，可切换到「REST API（推荐）」模式继续发布。",
    },
    {
      q: "Application Password 在哪？",
      a: "WordPress 后台 → 用户 → 编辑 → 滚动到「应用程序密码」 → 生成。",
    },
    {
      q: "图片上传失败？",
      a: "「图床服务」选「当前平台」时，XML-RPC 经 newMediaObject、REST 经 /wp/v2/media 上传到 WordPress 媒体库；请确认账号有上传媒体权限、站点媒体库目录可写、网络连通；也可先在设置里配置好 PicGo，再改选「PicGo 强烈推荐」。",
    },
    {
      q: "怎么设置文章特色图片？",
      a: "发布页「详细模式」下的「特色图片」一栏：可点「上传图片」从本机选图（先存进思源资源库）、点「取正文首图」引用正文第一张图，或直接填思源资源路径/图片链接；图片会先上传到媒体库，XML-RPC 写入 wp_post_thumbnail、REST 写入 featured_media，再设为该文章的特写图。",
    },
    {
      q: "发布后能在 WordPress 里看到思源文档 ID 吗？",
      a: "会写入文章的 siyuanid 自定义字段（post meta）。XML-RPC 模式通过 custom_fields 写入并原地更新；REST 模式通过 meta.siyuanid 写入，如需在 REST 响应中看到该字段，需在 WordPress 注册 meta 并开启 show_in_rest。可用 get_post_meta($post_id, 'siyuanid', true) 读取。WordPress.com 不写入此字段。",
    },
  ],
  tour: [
    {
      target: "[data-syp-tour='apiMode']",
      title: "API 模式",
      content: "先选择发布协议：新站点建议保留 REST API，旧站点可切回 XML-RPC；切换后只需核对下方地址。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='home']",
      title: "站点首页",
      content: "填写站点首页即可；也可以粘贴完整接口地址，插件会自动识别。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='apiUrl']",
      title: "API 端点",
      content: "核对当前协议的接口地址是否可访问；填写自定义端点后不会被模式切换覆盖。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='username']",
      title: "登录用户名",
      content: "填写具有发布权限的 WordPress 账号登录名。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='password']",
      title: "账号凭据",
      content: "按当前模式填写凭据：REST 需应用程序密码并确认 HTTPS 或本地开发环境，XML-RPC 也建议使用应用程序密码。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='previewUrl']",
      title: "预览规则",
      content: "查看文章链接模板，默认 /?p=[postid]，只有站点固定链接结构特殊时才需要修改。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='validate']",
      title: "验证配置",
      content: "保存前先点验证，按当前所选协议检查账号与站点连通性，通过后再发布测试。",
      placement: "top",
    },
  ],
}
