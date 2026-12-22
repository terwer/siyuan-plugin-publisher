# 调查发现：PrivateBin 独立分享撤销 405

## 验收环境

- 宿主：思源桌面端 Electron 3.8.12（test 工作空间 / dist / 调试端口 9222）
- 实例：官方镜像 `privatebin/nginx-fpm-alpine:2.1.1`，本机 `http://127.0.0.1:18082`
- 文档：`pnpm docs:build` 本地构建通过，生成 `platforms/privatebin.html`

## 现象

- 在快速发布面板 PrivateBin 区创建分享后，点击结果卡片「撤销分享…」先显示确认卡片（包含实例地址、分享 ID、确认撤销/取消），不预先发送请求；点「取消」不会删除。
- 点击「确认撤销」后，界面提示「请求未能确认成功。请检查实例连通性；如果刚提交分享，先不要重复发送。」，结果卡片保留，分享未被删除。
- 通过「撤销之前的分享」粘贴已保存的撤销凭据，可解析并显示同一确认卡片；确认后同样失败。
- 撤销凭据的复制、剪贴板不可用时的只读手工凭据展示、无效凭据提示均正常。

## 请求与接口行为

- 插件发出的撤销请求：`DELETE /`，JSON body `{"pasteid":"<16位十六进制>","deletetoken":"<64位十六进制>"}`；header 含 `X-Requested-With: JSONHttpRequest`、`Accept: application/ld+json, application/json`、`Content-Type: application/json`；URL 不带 token。
- 实例响应：HTTP `405 Not Allowed`（nginx 错误页）；容器访问日志记录 `"DELETE / HTTP/1.1" 405 150 ... "node-fetch"`。
- 同实例的标准撤销形式为 `GET /?pasteid=<id>&deletetoken=<token>`；使用该接口时页面显示 `Document was properly deleted.`，随后读取该 ID 返回「粘贴内容不存在、已过期或已被删除。」/`status:1`。
- 官方镜像的 nginx 对 `/` 的静态路径处理不接受 `DELETE` 方法，返回 405，请求未到达 PHP 入口。服务端 PHP 的 `Request` 在 DELETE/PUT/POST body 中可以读取 `pasteid`/`deletetoken` 并判定为删除操作；默认镜像的 Web 层未放行 `DELETE`。
- 创建请求与撤销请求均通过插件节点传输（`node-fetch`）。

## 影响

- checklist「独立分享通道验收」的「手动撤销及凭据恢复」标 ❌（阻断）。
- 官方 nginx-fpm 镜像是最常见部署方式；在此类实例上用户只能等待过期或依赖阅后即焚销毁，无法手动撤销或凭据恢复。官方页面与接口本身支持标准 GET 撤销。
- PR 现有单测（`privateBinClient.spec.ts`）以模拟请求验证 `DELETE` 行为，未覆盖真实镜像 Web 层的 405。

## 建议（待负责人拍板；本次不改代码）

1. 撤销请求与官方前端对齐：使用 `GET /?pasteid=…&deletetoken=…`（标准部署均支持），但需评估 `deletetoken` 进入 URL 与实例访问日志是否符合提案的数据最小化要求。
2. 或对目标部署做能力检查与回退（先 body 方法、失败再标准 GET），并明确支持的实例形态；需同时验证标准 POST body 是否被官方镜像路由接受。
3. 补齐真实实例互操作测试（官方 `privatebin/nginx-fpm-alpine` 镜像），覆盖撤销、访问密码与阅后即焚。
4. 帮助文档链接：`https://terwer.github.io/siyuan-plugin-publisher/platforms/privatebin` 当前 404；本地文档与导航已就绪，合并后需发布站点并再验证链接。
5. 修复后按两条路径（结果卡片直接撤销、手工凭据撤销）再验证；本验收同时记录阅后即焚与帮助链接状态。

## 证据文件（本地临时，不提交）

- 请求记录（本地测试代理，含密文与测试撤销凭据）：`tmp/privatebin-proxy.jsonl`
- 验收会话临时数据：`tmp/privatebin-session.json`、`tmp/share5-cred.json`
