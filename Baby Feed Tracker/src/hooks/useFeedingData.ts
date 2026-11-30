import { useEffect, useMemo, useState } from "scripting"
import type { FeedingData } from "../types"
import { emptyData, loadFeedingData, removeEventById, saveFeedingData } from "../store"
import { bowelCount, recordsWithToday, todayString, totalDirectMinutes, totalMl, urinationCount } from "../format"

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
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadCount, setReloadCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    loadFeedingData()
      .then(next => { if (!cancelled) setData(next) })
      .catch(error => {
        console.error("加载喂养数据失败", error)
        if (cancelled) return
        setLoadError(String(error))
        setData(emptyData())
      })
    return () => { cancelled = true }
  }, [refreshToken, reloadCount])

  const records = useMemo(() => (data ? recordsWithToday(data) : []), [data])
  const totals = useMemo(() => records.map(day => totalMl(day)), [records])
  const maxTotal = useMemo(() => Math.max(...totals, 1), [totals])
  const defaultIndex = useMemo(() => {
    const index = records.findIndex(day => day.date === todayString())
    return index >= 0 ? index : Math.max(0, records.length - 1)
  }, [records])

  const stats = useMemo<FeedingStats>(() => {
    const events = records.flatMap(day => day.events)
    return {
      eventCount: events.length,
      totalAmount: events.reduce((sum, event) => sum + (event.amountMl ?? 0), 0),
      totalDirect: events.reduce((sum, event) => sum + (event.durationMinutes ?? 0), 0),
      bowel: events.filter(event => event.type === "bowel_movement").length,
      urination: events.filter(event => event.type === "urination").length,
      days: records.length,
      latestWeightKg: data?.baby.currentWeightKg ?? 0,
    }
  }, [records, data])

  const todayStats = useMemo(() => {
    const today = records[defaultIndex]
    return {
      totalMl: today ? totalMl(today) : 0,
      directMinutes: today ? totalDirectMinutes(today) : 0,
      bowel: today ? bowelCount(today) : 0,
      urination: today ? urinationCount(today) : 0,
    }
  }, [records, defaultIndex])

  /** 下拉刷新：跳过进程内缓存，直接从 CloudSharedData 拉最新数据。 */
  async function refresh() {
    setLoadError(null)
    try {
      const next = await loadFeedingData({ force: true })
      setData(next)
    } catch (error) {
      console.error("刷新喂养数据失败", error)
      setLoadError(String(error))
    }
  }

  /**
   * 按 id 删除。先写云端成功再改界面；失败会抛错，由调用方提示。
   */
  async function removeEvent(date: string, id: string) {
    if (!data) throw new Error("DATA_NOT_LOADED")
    const next = removeEventById(data, date, id)
    if (next === data) {
      // 记录已经不在了：回云端拉一次，让界面回到真相
      await refresh()
      return false
    }
    const saved = await saveFeedingData(next)
    setData(saved)
    return true
  }

  return {
    data,
    loadError,
    records,
    totals,
    maxTotal,
    stats,
    todayStats,
    defaultIndex,
    reload: () => setReloadCount(count => count + 1),
    refresh,
    removeEvent,
  }
}
