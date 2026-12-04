import type { FindingKind, MaskStyle } from "./types"

export type AutoLoadMode = "none" | "latestScreenshot" | "clipboard"
export type LanguagePreference = "system" | "zh" | "en"

/**
 * Context-dependent / moderate-sensitivity types that users can configure
 * whether to cover automatically upon detection.
 * Core high-risk types (phone, idCard, bankCard, otp, secret, high-confidence AI)
 * are always covered by default.
 */
export type ConfigurableCoverKey =
  | "face"
  | "name"
  | "birthDate"
  | "address"
  | "email"
  | "plate"
  | "code"
  | "url"
  | "ip"
  | "aiMedium"

export interface RedactSettings {
  language: LanguagePreference
  autoLoad: AutoLoadMode
  lastStyle: MaskStyle
  lastColorIndex: number
  lastCustomColor: string
  autoCover: Record<ConfigurableCoverKey, boolean>
}

const STORAGE_KEY = "redact.settings.v1"

const VALID_STYLES: MaskStyle[] = ["mosaic", "solid", "blur", "rainbow"]

export const DEFAULT_SETTINGS: RedactSettings = {
  language: "system",
  autoLoad: "none",
  lastStyle: "mosaic",
  lastColorIndex: 0,
  lastCustomColor: "#5856D6",
  autoCover: {
    face: true,
    name: true,
    birthDate: true,
    address: true,
    email: true,
    plate: true,
    code: false,
    url: false,
    ip: false,
    aiMedium: false,
  },
}

export function loadSettings(): RedactSettings {
  try {
    const raw = Storage.get<Partial<RedactSettings>>(STORAGE_KEY)
    if (raw == null || typeof raw !== "object") {
      return {
        ...DEFAULT_SETTINGS,
        autoCover: { ...DEFAULT_SETTINGS.autoCover },
      }
    }
    const language: LanguagePreference =
      raw.language === "zh" || raw.language === "en" || raw.language === "system"
        ? raw.language
        : DEFAULT_SETTINGS.language

    const autoLoad: AutoLoadMode =
      raw.autoLoad === "latestScreenshot" || raw.autoLoad === "clipboard" || raw.autoLoad === "none"
        ? raw.autoLoad
        : DEFAULT_SETTINGS.autoLoad

    const lastStyle: MaskStyle =
      typeof raw.lastStyle === "string" && VALID_STYLES.includes(raw.lastStyle as MaskStyle)
        ? (raw.lastStyle as MaskStyle)
        : DEFAULT_SETTINGS.lastStyle

    const lastColorIndex: number =
      typeof raw.lastColorIndex === "number" && raw.lastColorIndex >= -1 && raw.lastColorIndex <= 3
        ? Math.trunc(raw.lastColorIndex)
        : DEFAULT_SETTINGS.lastColorIndex

    const lastCustomColor: string =
      typeof raw.lastCustomColor === "string" && raw.lastCustomColor.trim().length > 0
        ? raw.lastCustomColor.trim()
        : DEFAULT_SETTINGS.lastCustomColor

    const autoCover: Record<ConfigurableCoverKey, boolean> = { ...DEFAULT_SETTINGS.autoCover }
    if (raw.autoCover != null && typeof raw.autoCover === "object") {
      for (const k of Object.keys(DEFAULT_SETTINGS.autoCover) as ConfigurableCoverKey[]) {
        if (typeof raw.autoCover[k] === "boolean") {
          autoCover[k] = raw.autoCover[k] as boolean
        }
      }
    }
    return { language, autoLoad, lastStyle, lastColorIndex, lastCustomColor, autoCover }
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      autoCover: { ...DEFAULT_SETTINGS.autoCover },
    }
  }
}

export function saveSettings(next: RedactSettings): void {
  try {
    Storage.set(STORAGE_KEY, next)
  } catch (e) {
    console.warn("saveSettings failed", e)
  }
}

/** Determines whether a newly detected finding should be enabled by default. */
export function shouldAutoEnableKind(
  kind: FindingKind,
  settings: RedactSettings,
  isMediumAi = false,
): boolean {
  if (isMediumAi && !settings.autoCover.aiMedium) {
    return false
  }
  if (kind === "ai") {
    return isMediumAi ? settings.autoCover.aiMedium : true
  }
  if (kind in settings.autoCover) {
    return settings.autoCover[kind as ConfigurableCoverKey]
  }
  // Core high-sensitivity kinds: phone, idCard, bankCard, otp, secret, manual
  return true
}
