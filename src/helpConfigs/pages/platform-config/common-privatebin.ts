/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 */
import type { PageHelpConfig } from "~/src/types/IPageHelpConfig"
import { platformDocUrl } from "~/src/utils/site"

/**
 * PrivateBin 实例配置页帮助（作为分享专用账号接入新增账号流程，不属于博客发布平台）
 */
export const privateBinHelpConfig: PageHelpConfig = {
  pageId: "platform-config/common_Privatebin",
  helpUrl: platformDocUrl("privatebin"),
  summary:
    "在账号设置中添加 PrivateBin 实例：填写实例地址并验证可用后保存。验证通过后会在快速发布页的「加密分享」分组中使用；该账号只用于加密分享，不会作为博客平台发布文章。",
  fields: {
    endpoint: {
      tip: "PrivateBin 实例首页地址，需使用 HTTPS（HTTP 仅允许 localhost、127.0.0.1 或 [::1]）；不要带查询参数或片段，支持子路径。",
      placeholder: "https://bin.example.com/",
    },
    defaultFormat: {
      tip: "打开分享面板时预选的格式；可以留空（不设置），面板中仍可修改。若选中的格式不在实例支持列表中，验证时会清空该默认值。",
    },
    enabled: {
      tip: "启用后该实例会出现在快速发布页的「加密分享」分组；停用后仅保留在账号列表中，不显示在快速发布页。",
    },
  },
  faq: [
    {
      q: "验证失败怎么办？",
      a: "请检查实例地址是否为 HTTPS 首页地址（不含查询参数或片段）、实例是否可访问，以及实例是否返回兼容的 PrivateBin v2 选项（?jsonld=types）。",
    },
    {
      q: "撤销凭据会保存在插件里吗？",
      a: "不会。分享创建后的撤销凭据只在本次会话显示，插件不保存；请在离开分享面板前复制并妥善保存。删除本账号配置也不会撤销已经创建的分享。",
    },
    {
      q: "这个账号会参与发布到平台吗？",
      a: "不会。PrivateBin 账号只用于加密分享，不出现在快速发布的平台卡片、详细发布、批量分发、文章管理与发布记录中。",
    },
  ],
  tour: [
    {
      target: "[data-syp-tour='endpoint']",
      title: "实例地址",
      content: "先填写你信任的 PrivateBin 实例首页地址，再继续下一步。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='defaultFormat']",
      title: "默认格式",
      content: "需要预选格式时选一项，也可以保持不设置。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='enabled']",
      title: "启用开关",
      content: "打开后该实例会进入快速发布页的分享分组。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='validate']",
      title: "验证并保存",
      content: "点验证读取实例选项，通过后会自动保存并返回账号列表或快速发布。",
      placement: "top",
    },
  ],
}
