import { beforeEach, expect, mock, test } from "bun:test"

const branch = "https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json"
const release = "https://github.com/ScriptingApp/scripts/releases/latest/download/registry.json"
const calls: string[] = []
const responses: Response[] = []
mock.module("scripting", () => ({
  fetch: async (url: string, options: RequestInit) => {
    calls.push(url)
    expect(options.headers).toMatchObject({ "Cache-Control": "no-cache" })
    const response = responses.shift()
    if (!response) throw new Error("Network unavailable")
    return response
  },
}))
const { fetchRegistry } = await import("../../Script Library/registry")
const entry = { slug: "demo", name: "Demo", trust: "unverified" }
beforeEach(() => {
  calls.length = 0
  responses.length = 0
})

test("launch and refresh both read the upstream registry branch", async () => {
  responses.push(Response.json({ schemaVersion: 1, scripts: [entry] }))
  expect((await fetchRegistry()).scripts).toEqual([entry])
  const updated = { ...entry, lastCommitUrl: "https://github.com/example/demo/commit/abc" }
  responses.push(Response.json({ schemaVersion: 1, scripts: [updated] }))
  expect((await fetchRegistry()).scripts).toEqual([updated])
  expect(calls).toEqual([branch, branch])
})

test("an unusable branch response falls back to the upstream release", async () => {
  for (const first of [new Response(null, { status: 503 }), new Response("<html>"),
    Response.json({ scripts: [] }), Response.json({ schemaVersion: 2, scripts: [entry] })]) {
    calls.length = 0
    responses.push(first, Response.json({ scripts: [entry] }))
    expect((await fetchRegistry()).scripts).toEqual([entry])
    expect(calls).toEqual([branch, release])
  }
})

test("a cold launch fails explicitly when both upstream sources are offline", async () => {
  await expect(fetchRegistry()).rejects.toThrow("Network unavailable")
  expect(calls).toEqual([branch, release])
})

const custom = "https://example.org/registry.json"

test("an empty custom registry can be added and populated later", async () => {
  responses.push(
    Response.json({ scripts: [] }),
    Response.json({ schemaVersion: 1, scripts: [{ ...entry, trust: "official" }] }),
  )
  expect((await fetchRegistry(custom)).scripts).toEqual([])
  expect((await fetchRegistry(custom)).scripts).toEqual([entry])
  expect(calls).toEqual([custom, custom])
})

test("invalid custom registries are not mistaken for empty ones", async () => {
  const invalid = [
    {}, [], { scripts: null }, { scripts: {} }, { scripts: [{}] },
    { schemaVersion: 2, scripts: [] },
  ]
  for (const payload of invalid) {
    responses.push(Response.json(payload))
    await expect(fetchRegistry(custom)).rejects.toThrow()
  }
  expect(calls).toEqual(invalid.map(() => custom))
})
