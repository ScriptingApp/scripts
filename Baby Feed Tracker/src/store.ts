import { Path, Widget } from "scripting"
import type { FeedingData, FeedEvent, DayRecord } from "./types"
import { writeWidgetSnapshot } from "./widget/snapshot"

export const cloudStoreId = "9263EFF6-D513-482E-B3F0-E60B13342B16"
export const dataPath = Path.join(
  FileManager.scriptsDirectory,
  "宝宝喂养记录",
  "data",
  "baby_feeding_records.json",
)

const babyKey = "baby"
const metadataKey = "metadata"
const recordPrefix = "record/"
const store = new CloudSharedData(cloudStoreId)

/** 同一进程内多次读取（首页 + 添加页）复用，避免重复请求云端。 */
const CACHE_TTL_MS = 10_000
let cachedData: FeedingData | null = null
let cachedAt = 0

export function emptyData(): FeedingData {
  return {
    baby: {
      birthDate: "",
      birthLengthCm: 0,
      birthWeightJin: 0,
      birthWeightKg: 0,
      birthWeightGrams: 0,
      currentLengthCm: 0,
      currentLengthMeasuredAt: "",
      currentWeightKg: 0,
      currentWeightGrams: 0,
      currentWeightMeasuredAt: "",
      currentHeadCm: 0,
      currentHeadMeasuredAt: "",
      lengthMeasurements: [],
      weightMeasurements: [],
      headMeasurements: [],
    },
    metadata: {
      recordStartDate: "",
      recordEndDate: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      notes: [],
    },
    dailyRecords: [],
  }
}

function normalizeFeedingData(data: FeedingData): FeedingData {
  const base = emptyData()
  const sortedRecords = [...(data.dailyRecords ?? [])]
    .map(day => ({ ...day, events: [...(day.events ?? [])].sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99")) }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const recordStartDate = sortedRecords[0]?.date ?? data.metadata?.recordStartDate ?? ""
  const recordEndDate = sortedRecords[sortedRecords.length - 1]?.date ?? data.metadata?.recordEndDate ?? ""
  return {
    ...base,
    ...data,
    baby: { ...base.baby, ...(data.baby ?? {}) },
    metadata: {
      ...base.metadata,
      ...(data.metadata ?? {}),
      recordStartDate,
      recordEndDate,
      // 不覆盖 updatedAt：它是「数据最后变更时间」。
      // 之前每次读取都改成本地 now，会导致小组件误判云端有新内容而反复重载。
      updatedAt: data.metadata?.updatedAt ?? base.metadata.updatedAt,
    },
    dailyRecords: sortedRecords,
  }
}

/**
 * 读取喂养数据。默认命中 10 秒进程内缓存；force=true 时跳过缓存直接拉云端（下拉刷新用）。
 * strict=true 时拉取失败会抛错，而不是返回空数据——小组件靠它避免把网络异常当成「今天没记录」。
 */
export async function loadFeedingData(options: { force?: boolean; strict?: boolean } = {}): Promise<FeedingData> {
  const now = Date.now()
  if (!options.force && cachedData && now - cachedAt < CACHE_TTL_MS) return cachedData
  try {
    if (options.force) {
      // CloudKit 可能返回本地缓存，先让它同步远端变更（首调用总是 true，成本很低）。
      try {
        await store.refresh()
      } catch (error) {
        console.error("同步云端变更失败", error)
      }
    }
    const entries = await store.entries()
    const base = emptyData()
    const baby = entries.find(entry => entry.key === babyKey)?.value ?? base.baby
    const metadata = entries.find(entry => entry.key === metadataKey)?.value ?? base.metadata
    const dailyRecords = entries
      .filter(entry => entry.key.startsWith(recordPrefix))
      .map(entry => entry.value as DayRecord)
      .filter(day => day?.date)
      .sort((a, b) => a.date.localeCompare(b.date))
    const normalized = normalizeFeedingData({ baby, metadata, dailyRecords })
    cachedData = normalized
    cachedAt = now
    // 读到的最新数据同步进小组件快照（不主动重载，避免耗刷新配额）
    writeWidgetSnapshot(normalized)
    return normalized
  } catch (error) {
    console.error("读取 CloudSharedData 喂养数据失败", error)
    if (options.strict) throw error
    return cachedData ?? emptyData()
  }
}

export async function saveFeedingData(data: FeedingData): Promise<void> {
  const normalized = normalizeFeedingData(data)
  // 保存才推进更新时间，读取不再改写。
  normalized.metadata.updatedAt = new Date().toISOString()
  const existingEntries = await store.entries()
  const nextRecordKeys = new Set(normalized.dailyRecords.map(day => `${recordPrefix}${day.date}`))
  const staleRecordKeys = existingEntries
    .map(entry => entry.key)
    .filter(key => key.startsWith(recordPrefix) && !nextRecordKeys.has(key))

  await store.put(babyKey, normalized.baby)
  await store.put(metadataKey, normalized.metadata)
  for (const day of normalized.dailyRecords) {
    await store.put(`${recordPrefix}${day.date}`, day)
  }
  for (const key of staleRecordKeys) {
    await store.remove(key)
  }

  cachedData = normalized
  cachedAt = Date.now()
  writeWidgetSnapshot(normalized)
  // Storage 是异步落盘：等一拍再让小组件重载，否则它可能读到上一份快照。
  await new Promise<void>(resolve => setTimeout(() => resolve(), 200))
  try {
    Widget.reloadAll()
  } catch (error) {
    console.error("刷新小组件失败", error)
  }
}

export async function saveDayRecord(day: DayRecord): Promise<void> {
  await store.put(`${recordPrefix}${day.date}`, { ...day, events: [...(day.events ?? [])].sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99")) })
}

export async function deleteDayRecord(date: string): Promise<void> {
  await store.remove(`${recordPrefix}${date}`)
}

export async function migrateLocalJsonToCloudAndDelete(): Promise<boolean> {
  if (!FileManager.existsSync(dataPath)) return false
  const text = FileManager.readAsStringSync(dataPath)
  const parsed = JSON.parse(text) as FeedingData
  await saveFeedingData(parsed)
  const loaded = await loadFeedingData()
  if (loaded.dailyRecords.length < (parsed.dailyRecords?.length ?? 0)) {
    throw new Error("CloudSharedData migration check failed: fewer days in cloud than in local JSON")
  }
  FileManager.removeSync(dataPath)
  return true
}

export async function shareFeedingStore() {
  return await store.share({ permission: "readWrite" })
}

export async function presentFeedingShareSheet() {
  await store.presentShareSheet({ permission: "readWrite" })
}

export function subscribeFeedingStoreChanges(callback: () => void) {
  return store.onChange(callback)
}

export function daysBetween(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00`)
  const end = new Date(`${endDate}T00:00:00`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0
  return Math.round((end.getTime() - start.getTime()) / 86400000)
}

export function upsertEvent(data: FeedingData, date: string, event: FeedEvent, dayNote?: string): FeedingData {
  const records = [...data.dailyRecords]
  let day = records.find(item => item.date === date)
  if (!day) {
    day = {
      date,
      babyAgeDays: data.baby.birthDate ? daysBetween(data.baby.birthDate, date) : 0,
      sourceImage: null,
      events: [],
    }
    records.push(day)
  }
  const updatedDay: DayRecord = {
    ...day,
    note: dayNote?.trim() ? dayNote.trim() : day.note,
    events: [...day.events, event].sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99")),
  }
  return {
    ...data,
    dailyRecords: records.map(item => item.date === date ? updatedDay : item),
  }
}

export function removeEventAt(data: FeedingData, date: string, index: number): FeedingData {
  return {
    ...data,
    dailyRecords: data.dailyRecords.map(day =>
      day.date !== date ? day : { ...day, events: day.events.filter((_, eventIndex) => eventIndex !== index) }
    ),
  }
}

export function updateBabyMeasurements(data: FeedingData, params: {
  currentLengthCm?: number
  currentLengthMeasuredAt?: string
  currentWeightKg?: number
  currentWeightMeasuredAt?: string
  currentHeadCm?: number
  currentHeadMeasuredAt?: string
}) {
  const baby = { ...data.baby }
  if (params.currentLengthCm && params.currentLengthCm > 0) {
    baby.currentLengthCm = params.currentLengthCm
    baby.currentLengthMeasuredAt = params.currentLengthMeasuredAt || baby.currentLengthMeasuredAt
    baby.lengthMeasurements = [
      ...(baby.lengthMeasurements ?? []),
      { date: baby.currentLengthMeasuredAt, lengthCm: baby.currentLengthCm },
    ]
  }
  if (params.currentWeightKg && params.currentWeightKg > 0) {
    baby.currentWeightKg = params.currentWeightKg
    baby.currentWeightGrams = Math.round(params.currentWeightKg * 1000)
    baby.currentWeightMeasuredAt = params.currentWeightMeasuredAt || baby.currentWeightMeasuredAt
    baby.weightMeasurements = [
      ...(baby.weightMeasurements ?? []),
      { date: baby.currentWeightMeasuredAt, weightKg: baby.currentWeightKg, weightGrams: baby.currentWeightGrams },
    ]
  }
  if (params.currentHeadCm && params.currentHeadCm > 0) {
    baby.currentHeadCm = params.currentHeadCm
    baby.currentHeadMeasuredAt = params.currentHeadMeasuredAt || baby.currentHeadMeasuredAt
    baby.headMeasurements = [
      ...(baby.headMeasurements ?? []),
      { date: baby.currentHeadMeasuredAt, headCm: baby.currentHeadCm },
    ]
  }
  return { ...data, baby }
}
