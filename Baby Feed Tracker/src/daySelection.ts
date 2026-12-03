type Dated = { date: string }

/** Keep a selection by calendar day; the fallback follows today until explicitly selected. */
export function activeDayIndex(records: readonly Dated[], selectedDate: string | null, defaultIndex: number) {
  const index = selectedDate == null ? -1 : records.findIndex(day => day.date === selectedDate)
  return index >= 0 ? index : defaultIndex
}
