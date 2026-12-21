/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import type { BlogConfig } from "zhi-blog-api"

/**
 * 平台是否支持在发布时选择文章发布状态（发布 / 草稿 / 私密）。
 *
 * 默认关闭：只有平台配置显式声明支持时才在发布表单展示发布状态，
 * 保持与原先仅 MetaWeblog / WordPress 平台展示该字段的行为一致。
 *
 * @param cfg - 平台配置
 */
export const isPostStatusEnabled = (cfg?: BlogConfig): boolean => {
  return cfg?.postStatusEnabled === true
}

/**
 * 平台是否支持在发布时自定义发布时间。
 *
 * 默认开启：未显式赋值（包括历史配置/普通对象）时保持旧行为，
 * 展示发布时间字段；只有平台配置显式关闭时才隐藏。
 *
 * @param cfg - 平台配置
 */
export const isPublishTimeEnabled = (cfg?: BlogConfig): boolean => {
  return cfg?.publishTimeEnabled !== false
}
