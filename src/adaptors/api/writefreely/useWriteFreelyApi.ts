/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { PageTypeEnum } from "zhi-blog-api"
import { safeMergeConfig } from "~/src/adaptors/api/base/configMergeUtil.ts"
import { WriteFreelyApiAdaptor } from "~/src/adaptors/api/writefreely/writeFreelyApiAdaptor.ts"
import { WriteFreelyConfig } from "~/src/adaptors/api/writefreely/writeFreelyConfig.ts"
import { getDynPostidKey } from "~/src/platforms/dynamicConfig.ts"
import { PublisherAppInstance } from "~/src/publisherAppInstance.ts"
import { usePublishSettingStore } from "~/src/stores/usePublishSettingStore.ts"

export const useWriteFreelyApi = async (key: string, newCfg?: WriteFreelyConfig) => {
  const cfg = newCfg
    ? Object.assign(new WriteFreelyConfig(), newCfg)
    : safeMergeConfig((await usePublishSettingStore().getSetting())[key], WriteFreelyConfig, [])
  cfg.posidKey ||= getDynPostidKey(key)
  cfg.apiUrl = cfg.home
  cfg.pageType = PageTypeEnum.Markdown
  cfg.isCorsProxy = false
  return { cfg, blogApi: new WriteFreelyApiAdaptor(new PublisherAppInstance(), cfg) }
}
