/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { CategoryTypeEnum, PageTypeEnum, PasswordType, PicbedServiceTypeEnum } from "zhi-blog-api"
import { CommonBlogConfig } from "~/src/adaptors/api/base/commonBlogConfig.ts"

export class WriteFreelyConfig extends CommonBlogConfig {
  constructor() {
    super("", "", "", "", "")
    this.apiUrlEnabled = false
    this.previewUrlEnabled = false
    this.allowPreviewUrlChange = false
    this.pageType = PageTypeEnum.Markdown
    this.passwordType = PasswordType.PasswordType_Token
    this.knowledgeSpaceEnabled = true
    this.knowledgeSpaceType = CategoryTypeEnum.CategoryType_Single
    this.allowKnowledgeSpaceChange = false
    this.cateEnabled = false
    this.tagEnabled = false
    this.coverEnabled = false
    this.picgoPicbedSupported = true
    this.bundledPicbedSupported = false
    this.picbedService = PicbedServiceTypeEnum.None
  }
}
