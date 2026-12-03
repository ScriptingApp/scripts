import en from "./i18n/en"
import zh from "./i18n/zh"
import type { FeedEvent, SpitLevel } from "./types"

export const spitLevelValues: readonly SpitLevel[] = ["small", "medium", "projectile"]

/** Older clients wrote the localized level as the entire note. */
export function legacySpitLevel(event: FeedEvent): SpitLevel | undefined {
  if (event.type !== "spit_up" || event.spitLevel !== undefined || !event.note) return undefined
  return spitLevelValues.find(value => event.note === en.presets.spitLevel[value] || event.note === zh.presets.spitLevel[value])
}

export function spitLevelOf(event: FeedEvent): SpitLevel | undefined {
  return event.type === "spit_up" ? event.spitLevel ?? legacySpitLevel(event) : undefined
}
