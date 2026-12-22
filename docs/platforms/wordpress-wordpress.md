# WordPress 配置指南

通过 **REST API** 或 **XML-RPC** 把思源笔记发布到自建/托管的 WordPress 站点。

- **REST API（推荐）**：新建账号默认模式；支持自定义发布时间、分类/标签按名称自动创建、`meta.siyuanid` 写入，适配 WordPress 5.6+ 的应用程序密码。
- **XML-RPC**：兼容旧站点与历史配置；仍使用 `metaWeblog.*` 接口发布。

已有配置如果未保存模式，插件会按 API 地址自动识别：`/xmlrpc.php` 或无法识别的旧地址回退 XML-RPC；`/wp-json/...`、`?rest_route=...` 识别为 REST API。

## 一、准备

1. 一个可访问的 WordPress 站点（建议 WordPress 5.6+）；拥有发布、上传媒体、管理分类/标签权限的账号。
2. 一个 **应用程序密码**（Application Password，REST 必需；XML-RPC 同样推荐）。
3. 站点使用 HTTPS。本地开发站点如果只能使用 HTTP，需要设置 `WP_ENVIRONMENT_TYPE=local`（见下方说明）。
4. 如果使用 XML-RPC，确认站点未禁用 `/xmlrpc.php`，安全插件没有拦截该端点。

## 二、获取应用程序密码

WordPress 后台 → 用户 → 编辑（个人资料）→ 滚动到「应用程序密码」→ 输入名称并生成。地址：`https://你的站点/wp-admin/profile.php`

生成的密码只显示一次，请直接填入插件的「密码」字段。不要使用后台登录口令替代 REST 模式下的应用程序密码。

## 三、选择 API 模式与填写地址

| 字段 | 填什么 |
|------|--------|
| API 模式 | **REST API（推荐）** 或 **XML-RPC**；新建账号默认 REST API |
| 平台首页 | 站点首页，如 `https://yourblog.com`；也可直接粘贴完整 API 地址 |
| API 地址 | 通常由平台首页和当前模式自动推导，可手动改为自定义端点 |
| 用户名 | WordPress 账号登录用户名（不是昵称） |
| 密码 | **REST**：应用程序密码（需 HTTPS，或本地开发站点启用 `WP_ENVIRONMENT_TYPE=local`）；**XML-RPC**：建议应用程序密码，也可用登录密码 |
| 预览规则 | 默认 `/?p=[postid]`，与 WordPress 默认固定链接一致，一般不改；启用自定义固定链接时改成实际文章地址形态 |
| 发布格式 | XML-RPC 与 REST 默认 **HTML**（插件先把笔记转成 HTML 再提交）；选 Markdown 则提交 Markdown 原文 |
| 图床服务 | 默认「当前平台」：XML-RPC 经 `metaWeblog.newMediaObject`、REST 经 `/wp/v2/media` 上传到 WordPress 媒体库；也可改选「PicGo 强烈推荐」或「不使用」（按原图地址引用，需公网可访问） |

### 地址自动推导

平台首页支持普通首页、完整 XML-RPC 地址与 pretty/plain 两种 REST 地址，插件会同步更新 `home`、`apiUrl` 与 `apiMode`（`home` 会保留子目录前缀并去除尾斜杠）：

| 输入示例 | 识别结果 |
|----------|----------|
| `https://yourblog.com` | 按当前 API 模式推导默认端点：REST 为 `/wp-json/wp/v2`，XML-RPC 为 `/xmlrpc.php` |
| `https://yourblog.com/xmlrpc.php` | XML-RPC，端点为输入地址 |
| `https://yourblog.com/wp-json` 或 `https://yourblog.com/wp-json/wp/v2` | REST（pretty 固定链接），保留输入形态 |
| `https://yourblog.com/?rest_route=/wp/v2` | REST（plain 固定链接） |
| `https://yourblog.com/index.php?rest_route=/wp/v2` | REST（plain 固定链接，保留 `index.php`） |
| `https://yourblog.com/blog/` | 自动保留子目录前缀，端点位于 `/blog/` 下 |

### 模式切换与固定链接

- 切换 REST API 与 XML-RPC 时，只有 API 地址为空、或仍为另一协议的默认推导值时，才会自动替换为目标协议的默认端点；手动填写的自定义端点保持不变。
- 切换模式会同步调整能力位：REST 支持自定义发布时间；XML-RPC 不显示发布时间选择；发布状态选择始终可用。
- **REST 固定链接**：站点启用 pretty 固定链接时使用 `/wp-json/wp/v2`；未启用固定链接或重写规则受限时使用 `?rest_route=/wp/v2`（可带 `index.php`）。插件默认按当前端点形态优先请求，遇到路由级 404、HTML 响应或 `rest_no_route` 时会自动切换到另一种风格重试一次并记住可用风格。

## 四、验证与发布

1. 点「验证」：插件按当前选择的协议校验站点与账号。REST 会请求 `GET /wp-json/wp/v2/users/me?context=edit` 并用 HTTP Basic Auth（应用程序密码）认证；XML-RPC 通过 `metaWeblog.*` 校验。通过后保存配置。
2. 快速发布 → 选 WordPress → 发布。查看链接按预览规则生成，默认 `/?p=[postid]`。
3. REST 模式下：
   - 分类/标签仍按名称填写；发布前按名称解析，不存在的分类/标签会通过 `/wp/v2/categories`、`/wp/v2/tags` 自动创建后转为 ID 提交；遇到 `term_exists` 复用已有 ID。缺少创建权限等创建失败会报错并中止发布，避免静默丢失分类/标签。
   - 支持定时发布：发布时间在未来且最终状态为发布时自动使用 `status: "future"`；如果状态为 `future` 但时间不在未来，会降级为 `publish` 并提示。
4. XML-RPC 模式下分类/标签按名称随文章结构提交；发布状态按 `post_status` 与发布标记处理。

## 五、特色图片

发布页切到「详细模式」后有「特色图片」一栏（仅 WordPress 支持），三种填写方式任选：

- **上传图片**：从本机选一张图片，插件先存进思源资源库（`assets/`），发布时再随文章上传到 WordPress 媒体库；
- **取正文首图**：直接引用正文第一张图片；
- 手动填思源资源相对路径（如 `assets/cover.png`）或完整图片链接。

无论哪种方式，图片都会先上传到 WordPress 媒体库，再设为该文章的**特写图（Featured Image）**：REST 通过 `featured_media` 字段提交，XML-RPC 通过 `wp_post_thumbnail` 字段提交。

设置会被记在文档的 WordPress 平台属性里（`featured_image`），下次打开发布页会自动回填；清空后重新发布会移除已设置的特写图。

## 六、思源文档 ID（siyuanid）

发布到自建 WordPress 时，插件会把**来源思源文档 ID** 写入文章的 `siyuanid` 自定义字段（post meta），方便外部工具把 WordPress 文章和思源文档对应起来。

- **XML-RPC 模式**：
  - 新建文章：随 `metaWeblog.newPost` 创建该字段。
  - 再次发布/更新：读取文章已有的 `custom_fields`，按已有 meta 的 `id` 原地更新；不会重复添加同名字段，也不改动其他自定义字段。
  - 读取失败时跳过写入，避免产生重复的 `siyuanid` 行。
- **REST 模式**：
  - 写入 `meta: { siyuanid: <来源文档 ID> }`。
  - 如果 WordPress 未注册该 post meta 或未开启 `show_in_rest`，请求可能返回 400（`rest_invalid_param` / meta 相关错误）；插件会自动去掉 `meta` 重试一次并提示「siyuanid 未写入，需要在 WordPress 注册 post meta」，**不会阻断正文发布**。
  - 没有来源文档 ID 时不发送 `meta`，不会伪造空值。
- **WordPress.com**：走独立的适配器，不写入该字段。

读取方式（WordPress 侧）：

```php
$siyuanId = get_post_meta($post_id, 'siyuanid', true);
```

如果需要在 REST API 响应中读取或由 REST 模式写入 `meta.siyuanid`，需要在 WordPress 侧注册该 meta：

```php
register_post_meta('post', 'siyuanid', [
    'type' => 'string',
    'single' => true,
    'show_in_rest' => true,
]);
```

> 该字段只用于**关联来源文档**，本身不会自动去重、查找既有文章或阻止重复发布；这些需要额外的匹配/唯一性逻辑。

## 七、常见问题

- **XML-RPC 被禁用**：检查 WordPress 是否开启 XML-RPC，安全插件是否拦截 `/xmlrpc.php`；如果站点允许 REST API，可切换到「REST API（推荐）」模式。
- **REST API 返回 404 或 HTML 页面**：检查固定链接设置（pretty 与 plain 均可，插件会自动回退一次），确认安全插件、服务器重写规则或登录跳转没有拦截 `/wp-json/` 与 `?rest_route=`；必要时在 API 地址中手动填写 plain 端点 `https://yourblog.com/?rest_route=/wp/v2` 或 `https://yourblog.com/index.php?rest_route=/wp/v2`。
- **REST 认证返回 401**：确认填写的是应用程序密码且使用 HTTPS；本地开发站点为 HTTP 时，在 `wp-config.php` 或环境变量中设置 `WP_ENVIRONMENT_TYPE=local` 后重试。
- **Apache/Nginx 下 REST 认证失败或 Authorization 丢失**：确认服务器/代理把 `Authorization` 请求头传给 PHP（如 Apache 的 FastCGI 配置、Nginx 的 `fastcgi_param HTTP_AUTHORIZATION`）；插件使用 HTTP Basic Auth 携带用户名与应用程序密码。
- **REST 返回 403 或权限不足**：检查当前用户的角色与权限，至少需要发布文章、上传媒体以及在需要时创建分类/标签的权限。
- **分类/标签没有出现或发布失败**：REST 模式会自动创建不存在的分类/标签，创建失败会报错并中止发布；请检查账号是否有创建分类/标签的权限。已有同名项会自动复用。
- **应用程序密码在哪**：后台 → 用户 → 编辑 → 应用程序密码 → 生成。
- **图片上传失败**：确认「图床服务」选的是「当前平台」、账号有上传媒体权限、站点媒体库目录可写且网络连通；REST 也会检查 HTTPS 与认证，必要时可改用「PicGo 强烈推荐」。
- **本地 HTTP 站点如何使用 REST API**：在 WordPress 的 `wp-config.php` 中加入 `define('WP_ENVIRONMENT_TYPE', 'local');`（或通过环境变量设置），再使用应用程序密码。
