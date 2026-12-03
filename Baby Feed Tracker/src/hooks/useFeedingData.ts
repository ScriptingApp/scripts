import { useEffect, useMemo, useRef, useState } from "scripting"
import type { FeedingData } from "../types"
import { loadFeedingData, removeEventRecord } from "../store"
import { bowelCount, directMinutesOf, milkMl, recordsWithToday, todayString, totalDirectMinutes, totalMl, urinationCount } from "../format"

export type FeedingStats = {
  eventCount: number
  totalAmount: number
  totalDirect: number
  bowel: number
  urination: number
  days: number
  latestWeightKg: number
}

/**
 * 喂养数据的单一数据源：加载、补齐今天、派生统计都在这里。
 * refreshToken 变化时重新拉取，替代原先 HomeView 的 key 重建。
 */
export function useFeedingData(refreshToken: number = 0) {
  const [data, setData] = useState<FeedingData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [isSyncing, setIsSyncing] = useState(true)
  const request = useRef(0)
  const [today, setToday] = useState(todayString)

  useEffect(() => {
    // Re-read local date after midnight or after foreground timers resume.
    const timer = setInterval(() => setToday(todayString()), 30_000)
    return () => clearInterval(timer)
  }, [])

  async function read(force: boolean) {
    const id = ++request.current
    setToday(todayString())
    setIsSyncing(true)
    try {
      const next = await loadFeedingData({ force, strict: true })
      if (id !== request.current) return
      setData(next)
      setLoadError(false)
    } catch (error) {
      console.error("加载喂养数据失败", error)
      if (id === request.current) setLoadError(true)
    } finally {
      if (id === request.current) setIsSyncing(false)
    }
  }

  useEffect(() => {
    void read(false)
    return () => { request.current++ }
  }, [refreshToken])

  const records = useMemo(() => (data ? recordsWithToday(data, today) : []), [data, today])
  const totals = useMemo(() => records.map(day => totalMl(day)), [records])
  const maxTotal = useMemo(() => Math.max(...totals, 1), [totals])
  const defaultIndex = useMemo(() => {
    const index = records.findIndex(day => day.date === today)
    return index >= 0 ? index : Math.max(0, records.length - 1)
  }, [records, today])

  const stats = useMemo<FeedingStats>(() => {
    const events = records.flatMap(day => day.events)
    return {
      eventCount: events.length,
      totalAmount: events.reduce((sum, event) => sum + milkMl(event), 0),
      totalDirect: events.reduce((sum, event) => sum + directMinutesOf(event), 0),
      bowel: events.filter(event => event.type === "bowel_movement").length,
      urination: events.filter(event => event.type === "urination").length,
      days: records.length,
      latestWeightKg: data?.baby.currentWeightKg ?? 0,
    }
  }, [records, data])

  const todayStats = useMemo(() => {
    const day = records[defaultIndex]
    return {
      totalMl: day ? totalMl(day) : 0,
      directMinutes: day ? totalDirectMinutes(day) : 0,
      bowel: day ? bowelCount(day) : 0,
      urination: day ? urinationCount(day) : 0,
    }
  }, [records, defaultIndex])

  /** 下拉刷新：跳过进程内缓存，直接从 CloudSharedData 拉最新数据。 */
  async function refresh() { await read(true) }

  /**
   * 按 id 删除。写前重读云端再删，成功后用回填的新鲜数据刷新界面；失败会抛错，由调用方提示。
   */
  async function removeEvent(date: string, id: string) {
    if (!data || loadError || isSyncing) throw new Error("DATA_NOT_CURRENT")
    const saved = await removeEventRecord(date, id)
    request.current++
    setData(saved.data)
    setIsSyncing(false)
    setLoadError(false)
    return saved.applied
  }

  return {
    data,
    loadError,
    isSyncing,
    records,
    totals,
    maxTotal,
    stats,
    todayStats,
    defaultIndex,
    refresh,
    removeEvent,
  }
}
