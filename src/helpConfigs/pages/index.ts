/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { helpRegistry } from "~/src/helpConfigs/registry"

// 通用页面
import { quickPublishHelpConfig } from "./quick-publish"
import { platformSelectHelpConfig } from "./platform-select"
import { accountListHelpConfig } from "./account-list"
import { preferenceGeneralHelpConfig } from "./preference-general"
import { preferencePicbedHelpConfig } from "./preference-picbed"
import { preferenceAiHelpConfig } from "./preference-ai"
import { aiChatHelpConfig } from "./ai-chat"
import { aboutHelpConfig } from "./about"

// 平台配置
import { platformConfigDefaultHelpConfig } from "./platform-config/_default"
import { cnblogsHelpConfig } from "./platform-config/metaweblog-cnblogs"
import { wordpressHelpConfig } from "./platform-config/wordpress-wordpress"
import { yuqueHelpConfig } from "./platform-config/common-yuque"
import { notionHelpConfig } from "./platform-config/common-notion"
import { haloHelpConfig } from "./platform-config/common-halo"
import { yuquewebHelpConfig } from "./platform-config/custom-yuqueweb"
import { halowebHelpConfig } from "./platform-config/custom-haloweb"
import { localSystemHelpConfig } from "./platform-config/fs-local-system"
import { zhihuHelpConfig } from "./platform-config/custom-zhihu"
import { csdnHelpConfig } from "./platform-config/custom-csdn"
import { jianshuHelpConfig } from "./platform-config/custom-jianshu"
import { juejinHelpConfig } from "./platform-config/custom-juejin"
import { wechatHelpConfig } from "./platform-config/custom-wechat"
import { bilibiliHelpConfig } from "./platform-config/custom-bilibili"
import { telegraphHelpConfig } from "./platform-config/telegraph"
import { writeFreelyHelpConfig } from "./platform-config/common-writefreely"
import { privateBinHelpConfig } from "./platform-config/common-privatebin"
import { privateBinShareHelpConfig } from "./privatebin-share"
import { confluenceHelpConfig } from "./platform-config/common-confluence"
import { hexoHelpConfig } from "./platform-config/common-github-hexo"
import { hugoHelpConfig } from "./platform-config/github-hugo"
import { jekyllHelpConfig } from "./platform-config/github-jekyll"
import { quartzHelpConfig } from "./platform-config/github-quartz"
import { vuepressHelpConfig } from "./platform-config/github-vuepress"
import { vuepress2HelpConfig } from "./platform-config/github-vuepress2"
import { vitepressHelpConfig } from "./platform-config/github-vitepress"
import { astroHelpConfig } from "./platform-config/github-astro"
import { gitlabhexoHelpConfig } from "./platform-config/gitlab-gitlabhexo"
import { gitlabhugoHelpConfig } from "./platform-config/gitlab-gitlabhugo"
import { gitlabjekyllHelpConfig } from "./platform-config/gitlab-gitlabjekyll"
import { gitlabvuepressHelpConfig } from "./platform-config/gitlab-gitlabvuepress"
import { gitlabvuepress2HelpConfig } from "./platform-config/gitlab-gitlabvuepress2"
import { gitlabvitepressHelpConfig } from "./platform-config/gitlab-gitlabvitepress"
import { gitlabastroHelpConfig } from "./platform-config/gitlab-gitlabastro"
import { typechoHelpConfig } from "./platform-config/metaweblog-typecho"
import { metaweblogHelpConfig } from "./platform-config/metaweblog-metaweblog"
import { jvueHelpConfig } from "./platform-config/metaweblog-jvue"
import { wordpressdotcomHelpConfig } from "./platform-config/wordpress-wordpressdotcom"

/**
 * 注册所有页面帮助配置
 *
 * 后续新增平台只需在 helpConfigs/pages/ 下添加配置文件并在此处 import + register。
 */
export function registerAllHelpConfigs(): void {
  // 通用页面
  helpRegistry.register(quickPublishHelpConfig)
  helpRegistry.register(platformSelectHelpConfig)
  helpRegistry.register(accountListHelpConfig)
  helpRegistry.register(preferenceGeneralHelpConfig)
  helpRegistry.register(preferencePicbedHelpConfig)
  helpRegistry.register(preferenceAiHelpConfig)
  helpRegistry.register(aiChatHelpConfig)
  helpRegistry.register(aboutHelpConfig)
  helpRegistry.register(privateBinShareHelpConfig)

  // 平台配置
  helpRegistry.register(platformConfigDefaultHelpConfig)
  helpRegistry.register(cnblogsHelpConfig)
  helpRegistry.register(wordpressHelpConfig)
  helpRegistry.register(yuqueHelpConfig)
  helpRegistry.register(notionHelpConfig)
  helpRegistry.register(haloHelpConfig)
  helpRegistry.register(yuquewebHelpConfig)
  helpRegistry.register(halowebHelpConfig)
  helpRegistry.register(localSystemHelpConfig)
  helpRegistry.register(zhihuHelpConfig)
  helpRegistry.register(csdnHelpConfig)
  helpRegistry.register(jianshuHelpConfig)
  helpRegistry.register(juejinHelpConfig)
  helpRegistry.register(wechatHelpConfig)
  helpRegistry.register(bilibiliHelpConfig)
  helpRegistry.register(telegraphHelpConfig)
  helpRegistry.register(privateBinHelpConfig)
  helpRegistry.register(confluenceHelpConfig)
  helpRegistry.register(writeFreelyHelpConfig)
  helpRegistry.register(hexoHelpConfig)
  helpRegistry.register(hugoHelpConfig)
  helpRegistry.register(jekyllHelpConfig)
  helpRegistry.register(quartzHelpConfig)
  helpRegistry.register(vuepressHelpConfig)
  helpRegistry.register(vuepress2HelpConfig)
  helpRegistry.register(vitepressHelpConfig)
  helpRegistry.register(astroHelpConfig)
  helpRegistry.register(gitlabhexoHelpConfig)
  helpRegistry.register(gitlabhugoHelpConfig)
  helpRegistry.register(gitlabjekyllHelpConfig)
  helpRegistry.register(gitlabvuepressHelpConfig)
  helpRegistry.register(gitlabvuepress2HelpConfig)
  helpRegistry.register(gitlabvitepressHelpConfig)
  helpRegistry.register(gitlabastroHelpConfig)
  helpRegistry.register(typechoHelpConfig)
  helpRegistry.register(metaweblogHelpConfig)
  helpRegistry.register(jvueHelpConfig)
  helpRegistry.register(wordpressdotcomHelpConfig)
}

// 模块加载时立即注册
registerAllHelpConfigs()
