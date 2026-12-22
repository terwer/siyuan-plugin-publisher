# PrivateBin encrypted sharing (issue #2042, phase 2)

Add a separate PrivateBin section to the quick-publish panel. Load the selected instance's JSON-LD options, let the user review the current document's Markdown or text, and create a PrivateBin v2 paste encrypted locally. Respect instance format and expiry choices, use an optional password, and keep the upstream confirmation marker on burn-after-reading links.

Each creation produces an independent link. Revocation requires an explicit confirmation and a separate credential which can be copied for later use. Do not persist or log content, passwords, full links, or revocation credentials, and never automatically open or fetch a paste. This is not a blog platform, and has no in-place update, attachment upload or automatic image processing.

Verify protocol interoperability, outgoing request boundaries, revocation and supported option handling in tests. Retain dedicated PrivateBin + SiYuan host verification in the checklist before merge.

## UI 修订（2026-12-22）

设置侧复用统一「新增账号」流程：PrivateBin 作为 `PlatformType.Common` 下的分享专用子类型 `Common_PrivateBin` 接入平台选择器、账号列表与平台配置页（字段：实例地址、可选默认格式、启用；不设默认有效期；验证读取 `?jsonld=types` 能力）。账号配置按平台 key 标准 `type_subtype[-id]` 存储，只保存非敏感字段，不保存链接、密码、正文或撤销凭据。快速发布页仅在平台网格下方提供独立「加密分享」分组与右侧滑入分享面板；PrivateBin 不进入发布平台卡片、详细发布、批量分发、文章管理、发布记录与图床偏好等发布链路。撤销之前的分享在分享面板底部与 PrivateBin 账号配置页底部复用同一组件。
