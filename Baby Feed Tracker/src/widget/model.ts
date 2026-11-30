import type { DayRecord, FeedEvent, FeedingData, FeedType } from "../types"
import { daysBetween } from "../store"
import { amountText, mlOf, shortDate, timeMinutes, typeColor, typeEmoji, typeLabel } from "../format"
import type { WidgetSnapshot } from "./snapshot"
import { buildWidgetSnapshot } from "./snapshot"
import { getI18n } from "../i18n"

const i18n = getI18n()

export type WidgetMetric = {
  key: string
  emoji: string
  label: string
  value: string
  color: string
  /** 透明背景模式下用的亮色版本 */
  darkColor: string
  background: any
}

export type WidgetTimelineItem = {
  id: string
  time: string
  emoji: string
  title: string
  detail: string
  color: string
}

export type FeedingWidgetModel = {
  today: string
  shortDate: string
  babyAgeDays: number
  totalMl: number
  yesterdayMl: number
  deltaText: string
  deltaUp: boolean | null
  directMinutes: number
  sleepMinutes: number
  waterMl: number
  urinationCount: number
  bowelCount: number
  eventCount: number
  latestText: string
  latestAgoText: string
  latestSyncText: string
  syncClock: string
  currentLengthText: string
  currentWeightText: string
  currentHeadText: string
  metrics: WidgetMetric[]
  timeline: WidgetTimelineItem[]
  hasTodayRecord: boolean
  cloudError?: string
}

export function localDateString(timestamp = Date.now()) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function localTimeString(timestamp = Date.now()) {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`
}

export function eventEmoji(type: FeedType) {
  return typeEmoji(type)
}

export function eventColor(type: FeedType) {
  return typeColor(type)
}

export function eventTitle(type: FeedType) {
  return typeLabel(type)
}

export function eventDetail(event: FeedEvent) {
  const text = amountText(event)
  return text === "—" && event.note ? event.note : text
}

function totalMl(day: DayRecord) {
  return day.events.reduce((sum, event) => sum + mlOf(event), 0)
}

function directMinutes(day: DayRecord) {
  return day.events.reduce((sum, event) => {
    if (event.type === "sleep") return sum
    return sum + (event.durationMinutes ?? 0)
  }, 0)
}

function sleepMinutes(day: DayRecord) {
  return day.events.reduce((sum, event) => {
    if (event.type !== "sleep") return sum
    return sum + (event.durationMinutes ?? 0)
  }, 0)
}

function waterMl(day: DayRecord) {
  return day.events.reduce((sum, event) => {
    if (event.type !== "water") return sum
    return sum + (event.amount ?? event.amountMl ?? 0)
  }, 0)
}

function countType(day: DayRecord, type: FeedType) {
  return day.events.filter(event => event.type === type).length
}

function clockOf(event: FeedEvent, fallback: number) {
  if (!event.time) return null
  const [hour, minute] = event.time.split(":").map(Number)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null
  const date = new Date(fallback)
  date.setHours(hour, minute, 0, 0)
  return date.getTime()
}

/** 距最近一次喂养（奶/辅食）过去了多久。 */
function latestFeedAgo(events: FeedEvent[], now: number) {
  const feeds = events.filter(event =>
    event.type === "formula" ||
    event.type === "breast_milk" ||
    event.type === "direct_breastfeeding" ||
    event.type === "unknown_milk" ||
    event.type === "solid_food"
  )
  const stamps = feeds.map(event => clockOf(event, now)).filter((value): value is number => value != null)
  if (stamps.length === 0) return i18n.widget.noFeedYet
  const latest = Math.max(...stamps)
  const minutes = Math.max(0, Math.round((now - latest) / 60000))
  if (minutes < 1) return i18n.widget.justFed
  if (minutes < 60) return i18n.widget.minutesAgo(minutes)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return i18n.widget.hoursAgo(hours, rest)
}

function syncParts(updatedAt: string | undefined, savedAt: number) {
  const fallback = new Date(savedAt)
  if (updatedAt) {
    const date = new Date(updatedAt)
    if (!Number.isNaN(date.getTime())) {
      const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
      return { text: i18n.widget.updatedAt(clock), clock }
    }
  }
  const clock = `${pad(fallback.getHours())}:${pad(fallback.getMinutes())}`
  return { text: i18n.widget.cachedAt(clock), clock }
}

function buildModel(snapshot: WidgetSnapshot, now: number, cloudError?: string): FeedingWidgetModel {
  const day: DayRecord = {
    date: snapshot.today,
    babyAgeDays: snapshot.babyAgeDays,
    events: snapshot.events ?? [],
  }
  const events = [...day.events].sort((a, b) => timeMinutes(a.time) - timeMinutes(b.time))
  const latest = events[events.length - 1]
  const milk = totalMl(day)
  const yesterday = snapshot.yesterdayMl ?? 0
  const diff = milk - yesterday
  const deltaText = yesterday > 0 ? i18n.widget.vsYesterday(diff) : i18n.widget.noYesterday
  const minutes = directMinutes(day)
  const sleep = sleepMinutes(day)
  const water = waterMl(day)
  const pee = countType(day, "urination")
  const bowel = countType(day, "bowel_movement")
  const age = snapshot.babyAgeDays || (snapshot.birthDate ? daysBetween(snapshot.birthDate, snapshot.today) : 0)
  const sync = syncParts(snapshot.cloudUpdatedAt, snapshot.savedAt)

  const timeline = events.slice(-3).reverse().map((event, index) => ({
    id: `${event.time ?? "--"}-${event.type}-${index}`,
    time: event.time ?? "--:--",
    emoji: typeEmoji(event.type),
    title: typeLabel(event.type),
    detail: eventDetail(event),
    color: typeColor(event.type),
  }))

  return {
    today: snapshot.today,
    shortDate: shortDate(snapshot.today),
    babyAgeDays: age,
    totalMl: milk,
    yesterdayMl: yesterday,
    deltaText,
    deltaUp: yesterday > 0 ? diff >= 0 : null,
    directMinutes: minutes,
    sleepMinutes: sleep,
    waterMl: water,
    urinationCount: pee,
    bowelCount: bowel,
    eventCount: events.length,
    latestText: latest ? `${latest.time ?? "--:--"} ${typeEmoji(latest.type)} ${eventDetail(latest)}` : i18n.widget.noRecordsTodayText,
    latestAgoText: latestFeedAgo(events, now),
    latestSyncText: cloudError ? i18n.widget.syncFailed : sync.text,
    syncClock: sync.clock,
    currentLengthText: snapshot.currentLengthCm ? `${snapshot.currentLengthCm} cm` : "—",
    currentWeightText: snapshot.currentWeightKg ? `${snapshot.currentWeightKg} kg` : "—",
    currentHeadText: snapshot.currentHeadCm ? `${snapshot.currentHeadCm} cm` : "—",
    metrics: [
      { key: "milk", emoji: "🍼", label: i18n.widget.metrics.milk, value: `${milk}ml`, color: "#2563EB", darkColor: "#93C5FD", background: { light: "#EFF6FF", dark: "#1E3A8A" } },
      { key: "direct", emoji: "🤱", label: i18n.widget.metrics.direct, value: `${minutes}${i18n.units.minuteShort}`, color: "#8B5CF6", darkColor: "#C4B5FD", background: { light: "#F5F3FF", dark: "#3B0764" } },
      { key: "sleep", emoji: "😴", label: i18n.widget.metrics.sleep, value: `${sleep}${i18n.units.minuteShort}`, color: "#6366F1", darkColor: "#A5B4FC", background: { light: "#EEF2FF", dark: "#312E81" } },
      { key: "water", emoji: "🚰", label: i18n.widget.metrics.water, value: `${water}ml`, color: "#0EA5E9", darkColor: "#7DD3FC", background: { light: "#E0F2FE", dark: "#0C4A6E" } },
      { key: "pee", emoji: "💧", label: i18n.widget.metrics.pee, value: i18n.units.times(pee), color: "#0EA5E9", darkColor: "#7DD3FC", background: { light: "#F0F9FF", dark: "#082F49" } },
      { key: "bowel", emoji: "💩", label: i18n.widget.metrics.poop, value: i18n.units.times(bowel), color: "#92400E", darkColor: "#FCD34D", background: { light: "#FFF7ED", dark: "#7C2D12" } },
    ],
    timeline,
    hasTodayRecord: events.length > 0,
    cloudError,
  }
}

export function buildWidgetModel(data: FeedingData, now = Date.now(), cloudError?: string): FeedingWidgetModel {
  return buildModel(buildWidgetSnapshot(data, now), now, cloudError)
}

export function buildWidgetModelFromSnapshot(snapshot: WidgetSnapshot, now = Date.now(), cloudError?: string): FeedingWidgetModel {
  return buildModel(snapshot, now, cloudError)
}
