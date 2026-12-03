import type { AmountUnit, BabyInfo, DayRecord, FeedEvent, FeedType } from "./types"
import { typeColors } from "./theme"
import { getI18n } from "./i18n"
import { legacySpitLevel, spitLevelOf } from "./spitUp"

export function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`
}

export function todayString() {
  return dateString(Date.now())
}

export function dateString(timestamp: number) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function timeStringFromTimestamp(timestamp: number) {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 时间比较用：兼容 "3:20" 与 "03:20"；空值排到最后。 */
export function timeMinutes(time?: string | null) {
  if (!time) return 24 * 60 + 1
  const [hour, minute] = time.split(":").map(Number)
  if (!Number.isFinite(hour)) return 24 * 60 + 1
  return hour * 60 + (Number.isFinite(minute) ? minute : 0)
}

export function timestampFromDateString(value: string) {
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return Date.now()
  const now = new Date()
  return new Date(year, month - 1, day, now.getHours(), now.getMinutes()).getTime()
}

export function daysBetween(start: string, end: string) {
  const [startYear, startMonth, startDay] = start.split("-").map(Number)
  const [endYear, endMonth, endDay] = end.split("-").map(Number)
  if (!startYear || !startMonth || !startDay || !endYear || !endMonth || !endDay) return 0
  const startDate = new Date(startYear, startMonth - 1, startDay).getTime()
  const endDate = new Date(endYear, endMonth - 1, endDay).getTime()
  return Math.max(0, Math.round((endDate - startDate) / 86400000))
}

export function shortDate(date: string) {
  const parts = date.split("-")
  return `${Number(parts[1])}/${Number(parts[2])}`
}

export function weekday(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  if (!year || !month || !day) return ""
  return getI18n().weekdays[new Date(year, month - 1, day).getDay()]
}

export function typeEmoji(type: FeedType | "length" | "weight" | "head"): string {
  switch (type) {
    case "formula": return "🥛"
    case "breast_milk": return "🍼"
    case "direct_breastfeeding": return "🤱"
    case "solid_food": return "🥣"
    case "water": return "🚰"
    case "sleep": return "😴"
    case "supplement": return "💊"
    case "medicine": return "💉"
    case "urination": return "💧"
    case "bowel_movement": return "💩"
    case "spit_up": return "🤮"
    case "crying": return "😭"
    case "temperature": return "🌡️"
    case "vaccine": return "🛡️"
    case "milestone": return "🏁"
    case "length": return "📏"
    case "weight": return "⚖️"
    case "head": return "📐"
    default: return "📝"
  }
}

export function typeLabel(type: FeedType): string {
  return getI18n().types[type]
}

export function typeColor(type: FeedType | "length" | "weight" | "head"): string {
  return typeColors[type] ?? "#94A3B8"
}

export function formatAmount(value: number, unit?: AmountUnit) {
  const i18n = getI18n()
  if (unit === "g") return `${value} ${i18n.units.g}`
  if (unit === "piece") return i18n.units.times(value)
  return `${value} ${i18n.units.ml}`
}

/** 折算成 ml：兼容旧的 amountMl 与新的 amount/unit。 */
export function mlOf(event: FeedEvent) {
  if (event.amountMl != null) return event.amountMl
  if (event.amount != null && (event.unit == null || event.unit === "ml")) return event.amount
  return 0
}

/** 只有奶类计入奶量：水、辅食、药剂不算。 */
export function isMilk(event: FeedEvent) {
  return event.type === "formula" || event.type === "breast_milk"
}

/** 奶量（ml）；非奶类返回 0。 */
export function milkMl(event: FeedEvent) {
  return isMilk(event) ? mlOf(event) : 0
}

export function temperatureSiteLabel(site?: string) {
  const i18n = getI18n()
  switch (site) {
    case "ear": return i18n.temperatureSites.ear
    case "forehead": return i18n.temperatureSites.forehead
    case "axillary": return i18n.temperatureSites.axillary
    default: return ""
  }
}

export function amountText(event: FeedEvent) {
  const i18n = getI18n()
  const label = i18n.types[event.type]
  switch (event.type) {
    case "bowel_movement": return label
    case "urination": return label
    case "sleep": return event.durationMinutes != null ? i18n.units.minutes(event.durationMinutes) : label
    case "crying": return event.durationMinutes != null ? i18n.units.minutes(event.durationMinutes) : label
    case "spit_up": {
      const level = spitLevelOf(event)
      return level ? i18n.presets.spitLevel[level] : "—"
    }
    case "temperature": return event.temperature != null
      ? `${event.temperature}${i18n.units.celsius} ${temperatureSiteLabel(event.temperatureSite)}`.trim()
      : label
    case "vaccine": return [event.name, event.dose].filter(Boolean).join(" · ") || label
    case "milestone": return event.name ?? label
    case "medicine": return [event.name, event.dose].filter(Boolean).join(" · ") || label
    default: break
  }
  const pieces: string[] = []
  const amount = event.amount ?? event.amountMl
  if (amount != null) pieces.push(formatAmount(amount, event.unit))
  if (event.durationMinutes != null) pieces.push(i18n.units.minutes(event.durationMinutes))
  if (event.name) pieces.push(event.name)
  return pieces.length > 0 ? pieces.join(" · ") : "—"
}

export function displayEventNote(event: FeedEvent): string | undefined {
  if (legacySpitLevel(event) || event.note === typeLabel(event.type) && (event.type === "urination" || event.type === "bowel_movement")) return undefined
  return event.note
}

export function totalMl(day: DayRecord) {
  return day.events.reduce((sum, event) => sum + milkMl(event), 0)
}

export function totalWaterMl(day: DayRecord) {
  return day.events.reduce((sum, event) => {
    if (event.type !== "water") return sum
    return sum + (event.amount ?? event.amountMl ?? 0)
  }, 0)
}

export function totalSleepMinutes(day: DayRecord) {
  return day.events.reduce((sum, event) => {
    if (event.type !== "sleep") return sum
    return sum + (event.durationMinutes ?? 0)
  }, 0)
}

/** Older nursing entries used breast_milk with only a duration. */
export function isDirectBreastfeeding(event: FeedEvent) {
  return event.type === "direct_breastfeeding" || (
    event.type === "breast_milk" && event.amount == null && event.amountMl == null && event.durationMinutes != null
  )
}

export function directMinutesOf(event: FeedEvent) {
  const minutes = event.durationMinutes ?? 0
  return isDirectBreastfeeding(event) && Number.isFinite(minutes) && minutes > 0 ? minutes : 0
}

export function totalDirectMinutes(day: DayRecord) {
  return day.events.reduce((sum, event) => sum + directMinutesOf(event), 0)
}

export function bowelCount(day: DayRecord) {
  return day.events.filter(event => event.type === "bowel_movement").length
}

export function urinationCount(day: DayRecord) {
  return day.events.filter(event => event.type === "urination").length
}

export function milkEvents(day: DayRecord) {
  return day.events.filter(event =>
    event.type !== "supplement" &&
    event.type !== "bowel_movement" &&
    event.type !== "urination"
  ).length
}

/** 补齐「今天」这一行，保证首页永远能记录当天。 */
export function recordsWithToday(data: { baby: BabyInfo; dailyRecords: DayRecord[] }, today = todayString()) {
  const existing = data.dailyRecords.find(day => day.date === today)
  if (existing) return data.dailyRecords
  return [
    ...data.dailyRecords,
    {
      date: today,
      babyAgeDays: daysBetween(data.baby.birthDate, today),
      sourceImage: null,
      events: [],
    },
  ].sort((a, b) => a.date.localeCompare(b.date))
}
