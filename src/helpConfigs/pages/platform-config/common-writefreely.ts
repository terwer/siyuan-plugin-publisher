/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import type { PageHelpConfig } from "~/src/types/IPageHelpConfig"
import { platformDocUrl } from "~/src/utils/site"

export const writeFreelyHelpConfig: PageHelpConfig = {
  pageId: "platform-config/common_WriteFreely",
  helpUrl: platformDocUrl("common-writefreely"),
  summary: "使用访问令牌将思源文档以 Markdown 发布到自托管 WriteFreely 的指定博客。",
  fields: {
    home: { tip: "填写 WriteFreely 实例首页，不要附加 /api。", placeholder: "https://blog.example.com" },
    password: { tip: "填写该实例签发的 WriteFreely API 访问令牌，而不是账号密码。" },
    blogid: { tip: "验证令牌后选择一个博客，再保存配置。发布遵循该博客在 WriteFreely 上的可见性设置。" },
    pageType: { tip: "WriteFreely 使用 Markdown。" },
    picbedService: { tip: "可使用 PicGo 上传图片，或者保留读者可访问的图片外链。" },
  },
  faq: [
    { q: "验证通过后为什么还不能发布？", a: "请在目标博客下拉框选中一个博客并保存。没有可选项时，请先在 WriteFreely 创建博客。" },
    { q: "发布会改变博客的可见性吗？", a: "不会。文章按所选博客的权限访问；插件不会改动公开范围，也不提供草稿发布。" },
    { q: "更换目标博客后，更新会把旧文章移过去吗？", a: "不会。更新和删除仍作用在发布记录关联的远端文章；新的发布才使用新选择的博客。" },
  ],
  tour: [
    { target: "[data-syp-tour='home']", title: "实例地址", content: "填写自托管 WriteFreely 首页。" },
    { target: "[data-syp-tour='token']", title: "访问令牌", content: "填入令牌并点击验证。" },
    { target: "[data-syp-tour='knowledgeSpace']", title: "目标博客", content: "选择验证后加载的博客，再保存。" },
    { target: "[data-syp-tour='picbedService']", title: "图片", content: "选择 PicGo，或保留现有外链。" },
  ],
}
