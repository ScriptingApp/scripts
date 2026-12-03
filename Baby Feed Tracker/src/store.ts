import { Path, Widget } from "scripting"
import { timeMinutes } from "./format"
import { commitEventMove, type EventMove } from "./eventMove"
import { normalizeGrowth } from "./growth"
import type { BabyInfo, FeedingData, FeedEvent, DayRecord } from "./types"
import { writeWidgetSnapshot } from "./widget/snapshot"

// 2026-11-30：新建 store 无法创建共享（region 限制），回到可共享的老 store；新 store 仅作备份。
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

function roundTo(value: number, digits = 3) {
  const factor = Math.pow(10, digits)
  return Math.round(value * factor) / factor
}

function normalizeFeedingData(data: FeedingData): FeedingData {
  const base = emptyData()
  const sortedRecords = [...(data.dailyRecords ?? [])]
    .map(day => ({
      ...day,
      events: sortByTime(day.events ?? [])
        // 缺 id 或不是标准 UUID（旧版 ev_xxx）时，用确定性 UUID 补上，保存后固化。
        .map((event, index) => ({
          ...event,
          id: isUuid(event.id) ? event.id : legacyEventId(day.date, event, index),
        })),
    }))
    // 没有任何事件、也没有备注的空天不保留（删除/搬走最后一条后不留幽灵日）
    .filter(day => day.events.length > 0 || Boolean(day.note?.trim()))
    .sort((a, b) => a.date.localeCompare(b.date))
  const recordStartDate = sortedRecords[0]?.date ?? data.metadata?.recordStartDate ?? ""
  const recordEndDate = sortedRecords[sortedRecords.length - 1]?.date ?? data.metadata?.recordEndDate ?? ""
  const baby: BabyInfo = {
    ...base.baby,
    ...(data.baby ?? {}),
  }
  // 浮点尾巴（9.4000000000000004）来自 Apple 的 17 位序列化，写入前抹平。
  baby.currentWeightKg = roundTo(baby.currentWeightKg, 3)
  baby.currentLengthCm = roundTo(baby.currentLengthCm, 1)
  baby.currentHeadCm = roundTo(baby.currentHeadCm, 1)
  baby.weightMeasurements = (baby.weightMeasurements ?? []).map(item => ({
    ...item,
    weightKg: item.weightKg == null ? item.weightKg : roundTo(item.weightKg, 3),
    weightJin: item.weightJin == null ? item.weightJin : roundTo(item.weightJin, 2),
    weightGrams: item.weightGrams == null ? item.weightGrams : Math.round(item.weightGrams),
  }))
  baby.lengthMeasurements = (baby.lengthMeasurements ?? []).map(item => ({ ...item, lengthCm: roundTo(item.lengthCm, 1) }))
  baby.headMeasurements = (baby.headMeasurements ?? []).map(item => ({ ...item, headCm: roundTo(item.headCm, 1) }))
  return {
    ...base,
    ...data,
    baby: normalizeGrowth(baby),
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
export async function loadFeedingData(options: { force?: boolean; strict?: boolean; updateWidgetSnapshot?: boolean } = {}): Promise<FeedingData> {
  const now = Date.now()
  if (!options.force && cachedData && now - cachedAt < CACHE_TTL_MS) return cachedData
  try {
    if (options.force) await store.refresh()
    const normalized = await readCloudData()
    cachedData = normalized
    cachedAt = Date.now()
    // 读到的最新数据同步进小组件快照（不主动重载，避免耗刷新配额）
    if (options.updateWidgetSnapshot !== false) writeWidgetSnapshot(normalized)
    return normalized
  } catch (error) {
    console.error("读取 CloudSharedData 喂养数据失败", error)
    cachedAt = 0
    if (options.strict) throw error
    return cachedData ?? emptyData()
  }
}

/** 一次读到的云端状态：归一化数据 + 远端实际存在的键（用于删天）。 */
type CloudSnapshot = { data: FeedingData; keys: string[] }

async function readCloudSnapshot(): Promise<CloudSnapshot> {
  const entries = await store.entries()
  const base = emptyData()
  const baby = entries.find(entry => entry.key === babyKey)?.value ?? base.baby
  const metadata = entries.find(entry => entry.key === metadataKey)?.value ?? base.metadata
  const dailyRecords = entries.filter(entry => entry.key.startsWith(recordPrefix))
    .map(entry => entry.value as DayRecord).filter(day => day?.date)
  return {
    data: normalizeFeedingData({ baby, metadata, dailyRecords }),
    keys: entries.map(entry => entry.key),
  }
}

async function readCloudData(): Promise<FeedingData> {
  return (await readCloudSnapshot()).data
}

/** 进程内缓存的数据（可能为空）：离线时让表单至少能打开。 */
export function cachedFeedingData(): FeedingData | null {
  return cachedData
}

/** 远端比本地基准新太多时的错误码：调用方提示刷新，而不是默默覆盖。 */
const STALE_DATA = "STALE_DATA"

function staleDataError() {
  const error: any = new Error(STALE_DATA)
  error.code = STALE_DATA
  return error
}

export function isStaleDataError(error: unknown) {
  return Boolean(error && typeof error === "object" && (error as any).code === STALE_DATA)
}

/** 允许的时钟偏差；超过它才认为「别处已经写过」。 */
const STALE_TOLERANCE_MS = 1500

export async function saveFeedingData(data: FeedingData, options: { force?: boolean } = {}): Promise<FeedingData> {
  // 串行化写入：避免两次保存的 put 交错，导致后一次用旧快照覆盖前一次
  return enqueueWrite(() => persistFeedingData(data, options))
}

let writeQueue: Promise<void> = Promise.resolve()

function enqueueWrite<T>(write: () => Promise<T>): Promise<T> {
  const task = writeQueue.then(write)
  writeQueue = task.then(() => undefined, () => undefined)
  return task
}

export function saveEventMove(move: EventMove): Promise<FeedingData | null> {
  return enqueueWrite(async () => {
    try {
      // Re-read on every attempt, including an ambiguous response after a successful write.
      await store.refresh()
      const data = await readCloudData()
      const records = await commitEventMove(data.dailyRecords, data.baby.birthDate, move, {
        put: day => store.put(`${recordPrefix}${day.date}`, day),
        remove: date => store.remove(`${recordPrefix}${date}`),
      })
      if (!records) return null
      const next = normalizeFeedingData({ ...data, dailyRecords: records })
      next.metadata.updatedAt = new Date().toISOString()
      await store.put(metadataKey, next.metadata)
      return await publishSavedData(next)
    } catch (error) {
      cachedAt = 0
      throw error
    }
  })
}

async function persistFeedingData(data: FeedingData, options: { force?: boolean } = {}): Promise<FeedingData> {
  const normalized = normalizeFeedingData(data)
  // 写前校验：如果云端已经被别人（或旧实例）写新了，就不要用旧快照覆盖
  if (!options.force) {
    const base = data.metadata?.updatedAt ? Date.parse(data.metadata.updatedAt) : NaN
    const remoteEntry = await store.get(metadataKey)
    const remoteRaw = remoteEntry?.value?.updatedAt
    const remote = remoteRaw ? Date.parse(remoteRaw) : NaN
    if (Number.isFinite(base) && Number.isFinite(remote) && remote - base > STALE_TOLERANCE_MS) {
      throw staleDataError()
    }
  }
  return await commitNormalized(normalized, cachedData, { deleteMissingDays: false })
}

/**
 * 写入归一化数据：只写真正变化的天，baby 没变就不写。
 * previous 是「这次写入的基准」——读改写路径传刚读到的云端数据，整包保存路径传进程内缓存。
 * deleteMissingDays 只给读改写路径用：整包保存拿的是调用方旧快照，拿它删天会误删别处新加的一天。
 */
async function commitNormalized(
  normalized: FeedingData,
  previous: FeedingData | null,
  options: { remoteKeys?: string[]; deleteMissingDays?: boolean } = {},
): Promise<FeedingData> {
  // 保存才推进更新时间，读取不再改写。
  normalized.metadata.updatedAt = new Date().toISOString()
  const nextRecordKeys = new Set(normalized.dailyRecords.map(day => `${recordPrefix}${day.date}`))
  const staleRecordKeys = options.deleteMissingDays === false
    ? []
    : (options.remoteKeys ?? (await store.entries()).map(entry => entry.key))
      .filter(key => key.startsWith(recordPrefix) && !nextRecordKeys.has(key))

  if (!previous || JSON.stringify(previous.baby) !== JSON.stringify(normalized.baby)) {
    await store.put(babyKey, normalized.baby)
  }
  for (const day of normalized.dailyRecords) {
    // 只写真正变化的天：一次加/删一条不必重写全部历史
    const old = previous?.dailyRecords.find(item => item.date === day.date)
    if (old && JSON.stringify(old) === JSON.stringify(day)) continue
    await store.put(`${recordPrefix}${day.date}`, day)
  }
  for (const key of staleRecordKeys) {
    await store.remove(key)
  }
  // 元数据最后写：它相当于「本次写入已完成」的标记，提前写会让别的设备看到半成品的时间戳
  await store.put(metadataKey, normalized.metadata)

  return await publishSavedData(normalized)
}

/**
 * 读改写：在写队列里先 refresh + 重读云端，再打补丁。
 * 记录级修改不再依赖调用方打开表单时那份快照，因此不会用旧数据覆盖别处的写入。
 * mutate 返回 null 表示「没有可写的改动」（例如记录已被别处删掉），此时只把读到的数据回填缓存。
 */
export function mutateFeedingData<T>(
  mutate: (data: FeedingData) => { next: FeedingData; result: T } | null,
): Promise<{ data: FeedingData; result: T | null }> {
  return enqueueWrite(async () => {
    try {
      await store.refresh()
      const snapshot = await readCloudSnapshot()
      const outcome = mutate(snapshot.data)
      if (!outcome) {
        cachedData = snapshot.data
        cachedAt = Date.now()
        writeWidgetSnapshot(snapshot.data)
        return { data: snapshot.data, result: null }
      }
      const data = await commitNormalized(normalizeFeedingData(outcome.next), snapshot.data, { remoteKeys: snapshot.keys })
      return { data, result: outcome.result }
    } catch (error) {
      cachedAt = 0
      throw error
    }
  })
}

/**
 * 新增落库时的幂等规则（保存重试要对同一 id 收敛）：
 * - id 不在云端：追加一条；
 * - id 在同一天：用新内容覆盖（上一次其实已落盘，用户可能改了时间/数值）；
 * - id 在另一天：把同一条搬过去，而不是再追一条。
 */
export function appendOrReplaceEvent(data: FeedingData, date: string, event: FeedEvent): FeedingData {
  const id = event.id
  const existing = id ? data.dailyRecords.find(day => day.events.some(item => item.id === id)) : undefined
  if (!id || !existing) return upsertEvent(data, date, event)
  if (existing.date !== date) return upsertEvent(removeEventById(data, existing.date, id), date, event)
  return replaceEventById(data, date, id, event)
}

/** 新增一条记录：重读云端后追加，避免用表单打开时的旧快照覆盖别处写入。 */
export function addEventRecord(date: string, event: FeedEvent): Promise<FeedingData> {
  return mutateFeedingData(data => ({ next: appendOrReplaceEvent(data, date, event), result: true }))
    .then(outcome => outcome.data)
}

/** 修改一条记录：按 id 在刚读到的云端里替换；记录已不存在时 applied=false。 */
export function updateEventRecord(
  originDate: string,
  id: string,
  patch: (event: FeedEvent) => FeedEvent | null,
): Promise<{ data: FeedingData; applied: boolean }> {
  return mutateFeedingData(data => {
    const day = data.dailyRecords.find(item => item.date === originDate)
    const event = day?.events.find(item => item.id === id)
    if (!day || !event) return null
    const next = patch(event)
    if (!next) return null
    return { next: replaceEventById(data, originDate, id, next), result: true }
  }).then(outcome => ({ data: outcome.data, applied: outcome.result === true }))
}

/** 删除一条记录：按 id 在刚读到的云端里删除；记录已不存在时 applied=false。 */
export function removeEventRecord(date: string, id: string): Promise<{ data: FeedingData; applied: boolean }> {
  return mutateFeedingData(data => {
    const next = removeEventById(data, date, id)
    return next === data ? null : { next, result: true }
  }).then(outcome => ({ data: outcome.data, applied: outcome.result === true }))
}

/** 修改宝宝信息/生长数据：同样基于刚读到的云端，避免覆盖别处写入。 */
export function updateBabyRecord(
  mutate: (baby: BabyInfo) => BabyInfo,
): Promise<{ data: FeedingData; applied: boolean }> {
  return mutateFeedingData(data => {
    const baby = mutate(data.baby)
    return baby === data.baby ? null : { next: { ...data, baby }, result: true }
  }).then(outcome => ({ data: outcome.data, applied: outcome.result === true }))
}

async function publishSavedData(normalized: FeedingData): Promise<FeedingData> {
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
  // 返回归一化后的数据：调用方用它更新 state，避免内存与云端 id 不一致
  return normalized
}

export async function saveDayRecord(day: DayRecord): Promise<void> {
  await store.put(`${recordPrefix}${day.date}`, { ...day, events: sortByTime(day.events ?? []) })
}

export async function deleteDayRecord(date: string): Promise<void> {
  await store.remove(`${recordPrefix}${date}`)
}

export async function migrateLocalJsonToCloudAndDelete(): Promise<boolean> {
  if (!FileManager.existsSync(dataPath)) return false
  const text = FileManager.readAsStringSync(dataPath)
  const parsed = JSON.parse(text) as FeedingData
  await saveFeedingData(parsed, { force: true })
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

const STORE_INFO_TTL_MS = 5 * 60_000
let cachedStoreInfo: { at: number; value: CloudSharedData.StoreSummary | null } | null = null

/**
 * 只读查询当前 store 的概要（isOwner / permission / 人数），带 5 分钟进程内缓存。
 * 先用 accessStatus 做本地判断，未授权时直接返回 null，不在启动时弹框。
 */
export async function loadStoreSummary(): Promise<CloudSharedData.StoreSummary | null> {
  if (cachedStoreInfo && Date.now() - cachedStoreInfo.at < STORE_INFO_TTL_MS) return cachedStoreInfo.value
  // 旧版 App 可能还没有这两个 API：缺了就当作“查不到”，不要让首页崩。
  if (typeof (CloudSharedData as any).storeInfo !== "function") return null
  if (typeof (store as any).accessStatus !== "function") return null
  try {
    const status = await store.accessStatus()
    if (status !== "granted") return null
    const value = await CloudSharedData.storeInfo(cloudStoreId)
    cachedStoreInfo = { at: Date.now(), value }
    return value
  } catch (error) {
    console.error("读取 store 概要失败", error)
    return cachedStoreInfo?.value ?? null
  }
}

export function clearStoreSummaryCache() {
  cachedStoreInfo = null
}

export async function presentFeedingShareSheet() {
  const result = await store.presentShareSheet({ permission: "readWrite", waitForDismissal: true })
  // 邀请后人数/共享状态可能变了，下次重新查
  cachedStoreInfo = null
  return result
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
    events: sortByTime([...day.events, event]),
  }
  return {
    ...data,
    dailyRecords: records.map(item => item.date === date ? updatedDay : item),
  }
}

/** 生成新记录 ID：标准 UUID v4。 */
export function createEventId() {
  return formatUuid(randomHex(32), "4")
}

function randomHex(length: number) {
  let out = ""
  while (out.length < length) out += Math.floor(Math.random() * 16).toString(16)
  return out.slice(0, length)
}

/** 把 32 位 hex 格式化成 8-4-4-4-12 的 UUID（版本位与变体位按 RFC 4122 设置）。 */
function formatUuid(hex: string, version: string) {
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `${version}${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-")
}

/**
 * 旧记录没有 id 时的回退值：用「日期 + 下标 + 内容」算一个确定性的 UUID（v8），
 * 不同设备、不同次读取算出来一致，保存后就会固化下来。
 */
function legacyEventId(date: string, event: FeedEvent, index: number) {
  const seed = [
    date,
    index,
    event.time,
    event.type,
    event.amount,
    event.amountMl,
    event.unit,
    event.durationMinutes,
    event.name,
    event.dose,
    event.temperature,
    event.note,
  ].join("|")
  const hex = [1, 2, 3, 4].map(salt => hash32(seed, salt).toString(16).padStart(8, "0")).join("")
  return formatUuid(hex, "8")
}

function hash32(text: string, salt: number) {
  let hash = (0x811c9dc5 ^ salt) >>> 0
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0
  }
  return hash >>> 0
}

function isUuid(value?: string) {
  return typeof value === "string" && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(value)
}

function sortByTime(events: FeedEvent[]) {
  return [...events].sort((a, b) => timeMinutes(a.time) - timeMinutes(b.time))
}

/** 删除某天的某条记录（按 id）。找不到时原样返回。 */
export function removeEventById(data: FeedingData, date: string, id: string): FeedingData {
  const day = data.dailyRecords.find(item => item.date === date)
  if (!day || !day.events.some(event => event.id === id)) return data
  return {
    ...data,
    dailyRecords: data.dailyRecords.map(item =>
      item.date !== date ? item : { ...item, events: item.events.filter(event => event.id !== id) }
    ),
  }
}

/** 替换某天的某条记录（按 id），时间变化后重新排序。 */
export function replaceEventById(data: FeedingData, date: string, id: string, next: FeedEvent): FeedingData {
  const day = data.dailyRecords.find(item => item.date === date)
  if (!day || !day.events.some(event => event.id === id)) return data
  return {
    ...data,
    dailyRecords: data.dailyRecords.map(item =>
      item.date !== date
        ? item
        : { ...item, events: sortByTime(item.events.map(event => (event.id === id ? next : event))) }
    ),
  }
}


