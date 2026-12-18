export type ScriptEntry = {
  name: string
  localizedName: string
  icon?: string
  color?: string
}

export type UsageMap = Record<string, { count: number, last: number }>

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase().trim()
}

function fieldScore(field: string, token: string): number {
  if (!field) return 0
  if (field === token) return 140
  if (field.startsWith(token)) {
    return 120 - Math.min(20, (field.length - token.length) * 0.2)
  }
  const index = field.indexOf(token)
  if (index >= 0) {
    return 100 - Math.min(40, index * 2) - Math.min(10, (field.length - token.length) * 0.1)
  }
  // Subsequence match, e.g. "spd" matches "Script Quick Search".
  let gaps = 0
  let position = 0
  for (const char of token) {
    const found = field.indexOf(char, position)
    if (found < 0) return 0
    gaps += found - position
    position = found + char.length
  }
  return Math.max(20, 60 - gaps * 2) - Math.min(15, (field.length - token.length) * 0.2)
}

export function scoreEntry(entry: ScriptEntry, query: string): number {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) return 1
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
  const fields = [normalize(entry.name), normalize(entry.localizedName)].filter(Boolean)
  let total = 0
  for (const token of tokens) {
    let best = 0
    for (const field of fields) {
      const value = fieldScore(field, token)
      if (value > best) best = value
    }
    if (best <= 0) return 0
    total += best
  }
  const phrase = tokens.join(" ")
  if (fields.some(field => field === phrase)) total += 200
  else if (fields.some(field => field.startsWith(phrase))) total += 120
  else if (fields.some(field => field.includes(phrase))) total += 60
  return total
}

function usageLast(usage: UsageMap, name: string): number {
  return usage[name]?.last ?? 0
}

function usageCount(usage: UsageMap, name: string): number {
  return usage[name]?.count ?? 0
}

/**
 * Returns up to `limit` recently used scripts that are still installed,
 * most recently used first. Scripts never run through this launcher are omitted.
 */
export function recentEntries(entries: ScriptEntry[], usage: UsageMap, limit = 3): ScriptEntry[] {
  const byName = new Map<string, ScriptEntry>()
  for (const entry of entries) byName.set(entry.name, entry)
  return Object.entries(usage)
    .filter(([name, record]) => byName.has(name) && (record.last > 0 || record.count > 0))
    .sort((a, b) => {
      const lastDiff = b[1].last - a[1].last
      if (lastDiff) return lastDiff
      return b[1].count - a[1].count
    })
    .slice(0, Math.max(0, limit))
    .map(([name]) => byName.get(name) as ScriptEntry)
}

/**
 * Filters and orders installed scripts for the current query.
 * Empty query: recently used first, then remaining scripts in their installed order.
 * Non-empty query: best fuzzy match first, recency and frequency break ties.
 */
export function filterEntries(entries: ScriptEntry[], query: string, usage: UsageMap): ScriptEntry[] {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) {
    return entries
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => {
        const lastDiff = usageLast(usage, b.entry.name) - usageLast(usage, a.entry.name)
        if (lastDiff) return lastDiff
        const countDiff = usageCount(usage, b.entry.name) - usageCount(usage, a.entry.name)
        if (countDiff) return countDiff
        return a.index - b.index
      })
      .map(item => item.entry)
  }
  return entries
    .map((entry, index) => ({ entry, index, score: scoreEntry(entry, normalizedQuery) }))
    .filter(item => item.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      const lastDiff = usageLast(usage, b.entry.name) - usageLast(usage, a.entry.name)
      if (lastDiff) return lastDiff
      const countDiff = usageCount(usage, b.entry.name) - usageCount(usage, a.entry.name)
      if (countDiff) return countDiff
      return a.index - b.index
    })
    .map(item => item.entry)
}
