import { expect, test } from "bun:test"
import { availableOrders, changedSinceVisit, downloadMetric, entryKey, revision, select, toggleFilter } from "../../Script Library/catalog"
import { createInstallResolver } from "../../Script Library/releases"
import type { RegistryEntry } from "../../Script Library/registry"

const entry: RegistryEntry = {
  id: "github:123:demo", slug: "demo", name: "Demo", repo: "example/demo",
  sourceUrl: "https://github.com/example/demo", version: "1.0.0",
  downloadUrl: "https://github.com/example/demo/releases/download/v1.0.0/Demo.scripting",
  installMethod: "release", languages: ["zh-Hant"], capabilities: ["widget"],
  downloadCount: 10, platforms: ["iOS"], updatedAt: "2026-10-10T00:00:00Z",
}
const previous: RegistryEntry = { slug: "old", name: "Old", addedAt: "2026-10-09T00:00:00Z" }

test("sorts known dates and metrics first without mutating the index", () => {
  const items = [previous, entry]
  for (const order of ["recent", "downloads"] as const) {
    expect(select(items, { order, filters: [] })).toEqual([entry, previous])
  }
  expect(select(items, { order: "newest", filters: [] })).toEqual(items)
  expect(items[0]).toBe(previous)
})

test("legacy registries expose only the download rankings they can supply", () => {
  const orders = availableOrders([entry, previous])
  expect(orders).toContain("currentDownloads")
  for (const key of ["downloads", "weekly", "monthly", "totalDownloads"]) {
    expect(orders).not.toContain(key)
  }
  expect(availableOrders([{ ...entry, peakDownloadCount: 0, downloadCount7d: 0 }])).toContain("weekly")
  expect(availableOrders([{ ...entry, peakDownloadCount: 0 }])).toContain("downloads")
  expect(availableOrders([previous])).not.toContain("currentDownloads")
})

test("download rankings separate current, peak, lifetime and recent traffic", () => {
  const a = { ...entry, downloadCount: 0, peakDownloadCount: 90, totalDownloadCount: 100,
    downloadCount7d: 4, downloadCount30d: 10 }
  const b = { ...entry, downloadCount: 55, peakDownloadCount: 60, totalDownloadCount: 120,
    downloadCount7d: 0, downloadCount30d: 70 }
  const items = [previous, entry, a, b]
  expect(select(items, { order: "downloads", filters: [] })).toEqual([a, b, entry, previous])
  expect(select(items, { order: "currentDownloads", filters: [] })).toEqual([b, entry, a, previous])
  expect(select(items, { order: "totalDownloads", filters: [] })).toEqual([b, a, previous, entry])
  expect(select(items, { order: "weekly", filters: [] })).toEqual([a, b, previous, entry])
  expect(select(items, { order: "monthly", filters: [] })).toEqual([b, a, previous, entry])
  expect(downloadMetric(entry, "weekly")).toBeNull()
  expect(downloadMetric(entry, "downloads")).toBe(10)
  expect(downloadMetric(b, "weekly")).toBe(0)
  expect(changedSinceVisit(a, { [entryKey(entry)]: revision(entry) })).toBe(false)
})

test("combines metadata filters and distinguishes undeclared platforms", () => {
  expect(select([entry, previous], { order: "recent", filters: ["chinese", "widgets", "installRelease", "ios"] })).toEqual([entry])
  expect(select([entry, previous], { order: "recent", filters: ["unknownPlatform"] })).toEqual([previous])
  expect(toggleFilter(["ios", "widgets"], "mac")).toEqual(["widgets", "mac"])
  expect(toggleFilter(["installDirectory"], "installRelease")).toEqual(["installRelease"])
})

test("visit reminders track content, independent of slug aliases, downloads or installation", () => {
  const seen = { [entryKey(entry)]: revision(entry) }
  expect(changedSinceVisit(entry, {})).toBe(false)
  expect(changedSinceVisit({ ...entry, slug: "alias", downloadCount: 30 }, seen)).toBe(false)
  expect(changedSinceVisit({ ...entry, sha256: "new" }, seen)).toBe(true)
  expect(changedSinceVisit({ ...entry, version: "1.1.0" }, seen)).toBe(true)
})

test("only matching indexed assets are checked and unavailable scripts are skipped", async () => {
  const calls: string[] = []
  const resolve = createInstallResolver(async (url, init) => {
    calls.push(init.method + " " + url)
    return new Response(null, { status: 200, headers: { "content-length": "512" } })
  })
  expect(await resolve(entry)).toBe(entry.downloadUrl!)
  for (const url of ["https://github.com/other/demo/releases/download/v1/Demo.scripting",
    entry.downloadUrl!.replace("Demo.scripting", "Other.zip"), entry.downloadUrl!.replace("v1.0.0", "%2e%2e")]) {
    expect(await resolve({ ...entry, downloadUrl: url })).toBe(entry.sourceUrl!)
  }
  expect(await resolve({ ...entry, installMethod: "directory" })).toBe(entry.sourceUrl!)
  expect(await resolve({ ...entry, status: "unavailable" })).toBeNull()
  expect(calls).toEqual(["HEAD " + entry.downloadUrl])
})

test("online mode falls back to source if the indexed asset disappears", async () => {
  const resolve = createInstallResolver(async () => new Response(null, { status: 404 }))
  expect(await resolve(entry)).toBe(entry.sourceUrl!)
})
