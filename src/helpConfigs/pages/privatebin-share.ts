/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 */
import type { PageHelpConfig } from "~/src/types/IPageHelpConfig"
import { platformDocUrl } from "~/src/utils/site"

/**
 * 快速发布页「加密分享」面板的帮助（与配置页 platform-config/common_PrivateBin 区分）
 */
export const privateBinShareHelpConfig: PageHelpConfig = {
  pageId: "privatebin-share",
  helpUrl: platformDocUrl("privatebin"),
  summary:
    "选择实例支持的格式与有效期（每次都需要显式选择），检查要分享的正文后加密生成新链接。每次创建都是独立链接，旧链接不会被替换或撤销。",
  fields: {
    format: {
      tip: "分享内容的格式（Markdown 或纯文本），可选项由实例返回的能力决定；配置页可以设置默认格式。",
    },
    expiry: {
      tip: "由实例执行的有效期；每次打开面板都需要显式选择，插件不提供默认有效期。",
    },
    burn: {
      tip: "阅后即焚：读者打开时先确认读取，读取一次后实例删除该分享；仅当实例支持时显示（需要 PrivateBin 1.7+ 网页客户端）。",
    },
    password: {
      tip: "可选访问密码；不会随创建请求发送，请通过不同渠道交给读者。",
    },
    body: {
      tip: "要分享的正文。插件不会上传图片或附件，请检查正文中的资源地址和隐私信息；正文不会被持久化保存。",
    },
    credential: {
      tip: "撤销凭据用于之后删除实例上的分享，只在本次会话显示，插件不保存；不要发给读者。",
    },
  },
  faq: [
    {
      q: "为什么必须选择有效期？",
      a: "有效期由实例执行，插件不设默认值，避免意外选择过长或过短的有效期。",
    },
    {
      q: "分享链接和撤销凭据会被保存吗？",
      a: "不会。链接、访问密码、正文和撤销凭据都不持久化，也不会写入发布记录；请在离开面板前自行保存。",
    },
    {
      q: "撤销失败怎么办？",
      a: "撤销需要实例可达且凭据完整。若界面提示请求失败，请检查实例连通性与凭据并查看错误详情；同一凭据可稍后重新粘贴撤销。",
    },
  ],
  tour: [
    {
      target: "[data-syp-tour='privatebin-format']",
      title: "格式与有效期",
      content: "选择格式，再明确选择一个有效期。",
      placement: "bottom",
    },
    {
      target: "[data-syp-tour='privatebin-body']",
      title: "分享正文",
      content: "检查自动载入的当前文档，或手动输入要分享的正文。",
      placement: "top",
    },
    {
      target: "[data-syp-tour='privatebin-create']",
      title: "生成链接",
      content: "点击加密并生成新链接，离开前保存链接与撤销凭据。",
      placement: "top",
    },
    {
      target: "[data-syp-tour='privatebin-result']",
      title: "结果与撤销",
      content: "可复制链接与撤销凭据，或显式确认后撤销本次分享。",
      placement: "top",
    },
  ],
}
