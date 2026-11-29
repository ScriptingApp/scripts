import { Device } from "scripting"
import en, { type I18nData } from "./en"
import zh from "./zh"

export type { I18nData }

/** 仅用于验证/将来接设置页：'en' | 'zh'，正常使用时不要写入。 */
const OVERRIDE_KEY = "app.locale"

function readOverride(): string | null {
  try {
    const value = Storage.get<string>(OVERRIDE_KEY)
    return typeof value === "string" && value.length > 0 ? value : null
  } catch (error) {
    return null
  }
}

/**
 * 语言判定：系统语言以 zh 开头用中文，其余一律英文（英文是回退语言）。
 * 中文对象与英文浅合并，保证缺 key 时不会渲染出 undefined。
 */
export function getI18n(locale = Device.systemLocale): I18nData {
  const effective = readOverride() ?? locale ?? ""
  if (!effective.startsWith("zh")) return en
  return { ...en, ...zh }
}

export function useI18n(): I18nData {
  return getI18n()
}
