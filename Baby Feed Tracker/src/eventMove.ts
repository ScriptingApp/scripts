import { daysBetween, timeMinutes } from "./format"
import type { DayRecord, FeedEvent } from "./types"

export type EventMove = { from: string; to: string; id: string; event: FeedEvent }
type MoveIO = { put(day: DayRecord): Promise<void>; remove(date: string): Promise<void> }

/** A rejected write may still have committed. Never remove the source until the target write succeeds. */
export async function commitEventMove(records: DayRecord[], birthDate: string, move: EventMove, io: MoveIO): Promise<DayRecord[] | null> {
  const { from, to, id, event } = move
  if (from === to) throw new Error("MOVE_SAME_DAY")
  const source = records.find(day => day.date === from)
  const target = records.find(day => day.date === to)
  const sourceHasEvent = source?.events.some(item => item.id === id) === true
  if (!sourceHasEvent && !target?.events.some(item => item.id === id)) return null

  const nextTarget: DayRecord = {
    ...(target ?? { date: to, babyAgeDays: daysBetween(birthDate, to), sourceImage: null }),
    events: [...(target?.events ?? []).filter(item => item.id !== id), { ...event, id }]
      .sort((a, b) => timeMinutes(a.time) - timeMinutes(b.time)),
  }
  await io.put(nextTarget)

  let nextSource = source
  if (source && sourceHasEvent) {
    const withoutEvent = { ...source, events: source.events.filter(item => item.id !== id) }
    if (withoutEvent.events.length > 0 || withoutEvent.note?.trim()) {
      await io.put(withoutEvent)
      nextSource = withoutEvent
    } else {
      await io.remove(from)
      nextSource = undefined
    }
  }
  return [...records.filter(day => day.date !== from && day.date !== to), ...(nextSource ? [nextSource] : []), nextTarget]
}
