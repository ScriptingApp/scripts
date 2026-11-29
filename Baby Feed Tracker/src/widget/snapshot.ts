import type { FeedingData, FeedEvent } from "../types"
import { todayString } from "../format"

/**
 * 小组件专用的精简快照。
 * 云端拉一次要几百毫秒到几秒，而小组件渲染预算很小，
 * 所以 App 每次保存后写一份「今天 + 宝宝指标」的小 JSON，
 * widget 启动先读它，毫秒级出内容，再核对云端。
 *
 * signature 是内容指纹：只有界面相关字段变了才算「数据更新」。
 * 不能用 metadata.updatedAt 判断，因为任何一次保存都会推进它。
 */
export type WidgetSnapshot = {
  version: 2
  savedAt: number
  today: string
  birthDate: string
  babyAgeDays: number
  currentLengthCm: number
  currentWeightKg: number
  currentHeadCm: number
  events: FeedEvent[]
  yesterdayMl: number
  cloudUpdatedAt?: string
  /** 内容指纹，用于判断云端数据是否真的变了 */
  signature: string
}

const STORAGE_KEY = "widget.snapshot.v2"
/** 用 shared 域，确保 App 与小组件扩展读写同一份快照（不依赖私有域是否跨进程）。 */
const STORAGE_OPTIONS = { shared: true }

export function buildWidgetSnapshot(data: FeedingData, now = Date.now()): WidgetSnapshot {
  const today = todayString()
  const yesterday = new Date(now - 86400000)
  const yesterdayKey = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`
  const day = data.dailyRecords.find(item => item.date === today)
  const yesterdayDay = data.dailyRecords.find(item => item.date === yesterdayKey)
  const sumMl = (target?: typeof day) => (target?.events ?? []).reduce((sum, event) => {
    if (event.amountMl != null) return sum + event.amountMl
    if (event.amount != null && (event.unit == null || event.unit === "ml")) return sum + event.amount
    return sum
  }, 0)
  const core = {
    today,
    birthDate: data.baby.birthDate ?? "",
    babyAgeDays: day?.babyAgeDays ?? 0,
    currentLengthCm: data.baby.currentLengthCm ?? 0,
    currentWeightKg: data.baby.currentWeightKg ?? 0,
    currentHeadCm: data.baby.currentHeadCm ?? 0,
    events: day?.events ?? [],
    yesterdayMl: sumMl(yesterdayDay),
  }
  return {
    version: 2,
    savedAt: now,
    ...core,
    cloudUpdatedAt: data.metadata.updatedAt,
    signature: signatureOf(core),
  }
}

/** 只包含会影响小组件界面的字段，顺序固定，保证同一份数据得到同一个字符串。 */
function signatureOf(core: {
  today: string
  birthDate: string
  babyAgeDays: number
  currentLengthCm: number
  currentWeightKg: number
  currentHeadCm: number
  events: FeedEvent[]
  yesterdayMl: number
}) {
  return JSON.stringify([
    core.today,
    core.birthDate,
    core.babyAgeDays,
    core.currentLengthCm,
    core.currentWeightKg,
    core.currentHeadCm,
    core.yesterdayMl,
    core.events.map(event => [
      event.time,
      event.type,
      event.amount,
      event.unit,
      event.amountMl,
      event.durationMinutes,
      event.name,
      event.dose,
      event.temperature,
      event.temperatureSite,
      event.isNight,
      event.note,
    ]),
  ])
}

function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`
}

export function writeWidgetSnapshot(data: FeedingData, now = Date.now()) {
  try {
    Storage.set(STORAGE_KEY, buildWidgetSnapshot(data, now), STORAGE_OPTIONS)
  } catch (error) {
    console.error("写入小组件快照失败", error)
  }
}

/**
 * 读取快照。跨天的快照直接作废：昨天的事件不能当今天展示，
 * 否则「距上次喂养」会用今天日期拼昨天时间，算出负值显示「刚刚喂过」。
 */
export function readWidgetSnapshot(): WidgetSnapshot | null {
  try {
    const value = Storage.get<WidgetSnapshot>(STORAGE_KEY, STORAGE_OPTIONS)
    if (!value || value.version !== 2 || !Array.isArray(value.events)) return null
    if (value.today !== todayString()) return null
    return value
  } catch (error) {
    console.error("读取小组件快照失败", error)
    return null
  }
}
