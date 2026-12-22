/*
 *            GNU GENERAL PUBLIC LICENSE
 *               Version 3, 29 June 2007
 *
 *  Copyright (C) 2026 Terwer, Inc. <https://terwer.space/>
 *  Everyone is permitted to copy and distribute verbatim copies
 *  of this license document, but changing it is not allowed.
 */

import { describe, expect, it } from "vitest"
import type { BlogConfig } from "zhi-blog-api"
import { isPostStatusEnabled, isPublishTimeEnabled } from "~/src/utils/publishCapabilities.ts"

describe("publishCapabilities", () => {
  describe("isPostStatusEnabled", () => {
    it("requires an explicit true capability bit", () => {
      expect(isPostStatusEnabled(undefined)).toBe(false)
      expect(isPostStatusEnabled({} as unknown as BlogConfig)).toBe(false)
      expect(isPostStatusEnabled({ postStatusEnabled: false } as unknown as BlogConfig)).toBe(false)
      expect(isPostStatusEnabled({ postStatusEnabled: undefined } as unknown as BlogConfig)).toBe(false)
      expect(isPostStatusEnabled({ postStatusEnabled: true } as unknown as BlogConfig)).toBe(true)
    })
  })

  describe("isPublishTimeEnabled", () => {
    it("defaults to enabled when the capability bit is missing (legacy behaviour)", () => {
      expect(isPublishTimeEnabled(undefined)).toBe(true)
      expect(isPublishTimeEnabled({} as unknown as BlogConfig)).toBe(true)
      expect(isPublishTimeEnabled({ publishTimeEnabled: undefined } as unknown as BlogConfig)).toBe(true)
    })

    it("respects an explicit false capability bit", () => {
      expect(isPublishTimeEnabled({ publishTimeEnabled: false } as unknown as BlogConfig)).toBe(false)
      expect(isPublishTimeEnabled({ publishTimeEnabled: true } as unknown as BlogConfig)).toBe(true)
    })
  })
})
