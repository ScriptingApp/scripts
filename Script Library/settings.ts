export type LanguagePreference = "system" | "zh" | "zh-Hant" | "en"

export type AppSettings = {
  language: LanguagePreference
}

export const storagePrefix = "script-library."
const STORAGE_KEY = storagePrefix + "settings.v1"

const DEFAULT_SETTINGS: AppSettings = {
  language: "system",
}

export function loadSettings(): AppSettings {
  try {
    const raw = Storage.get<Partial<AppSettings>>(STORAGE_KEY)
    if (raw == null || typeof raw !== "object") {
      return { ...DEFAULT_SETTINGS }
    }
    const language: LanguagePreference =
      raw.language === "zh" ||
      raw.language === "zh-Hant" ||
      raw.language === "en" ||
      raw.language === "system"
        ? raw.language
        : DEFAULT_SETTINGS.language
    return { language }
  } catch (error) {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(next: AppSettings): void {
  try {
    Storage.set(STORAGE_KEY, next)
  } catch (error) {
    console.warn("saveSettings failed", error)
  }
}
