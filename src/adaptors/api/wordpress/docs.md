# WordPress 适配器说明

WordPress 平台支持两种发布协议，由 `WordpressConfig.apiMode` 选择：

- `rest`（默认）：`WordpressRestApiAdaptor`，通过 WordPress REST API（`/wp-json/wp/v2` 或 `?rest_route=/wp/v2`）发布、更新、删除文章与媒体。
- `xmlrpc`：`WordpressXmlrpcAdaptor`（兼容旧导出名 `WordpressApiAdaptor`），通过 `metaWeblog.*` 发布。

历史配置没有 `apiMode` 时由 `useWordpressApi` 按端点推断：`/xmlrpc.php` 或无法识别的旧地址回退 XML-RPC；`/wp-json/...`、`?rest_route=...` 识别为 REST。设置页与帮助文档见 `docs/platforms/wordpress-wordpress.md`。
