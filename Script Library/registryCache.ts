import { normalizeRegistry, upstream, type Registry } from "./registry"
import { storagePrefix } from "./settings"

const prefix = storagePrefix + "snapshot.v1."
// Bound synchronous work at launch without restricting what a live feed may serve.
const maxChars = 2 * 1024 * 1024

function keyFor(url: string) {
  if (url === upstream) return prefix + "upstream"
  // Keep signed query strings out of storage keys, but distinguish private feeds.
  const bytes = Data.fromRawString(url)
  return bytes ? prefix + Crypto.sha256(bytes).toHexString() : null
}

export function readSnapshot(url: string): Registry | undefined {
  try {
    const key = keyFor(url)
    if (!key) return
    const json = Storage.get<string>(key)
    if (typeof json !== "string" || !json || json.length > maxChars) return
    // Reapply the current validation and trust rules before displaying cached data.
    return normalizeRegistry(JSON.parse(json), url !== upstream)
  } catch {
    // An unreadable cache must never prevent a live refresh.
    return
  }
}

export function removeSnapshot(url: string) {
  try {
    const key = keyFor(url)
    if (key) Storage.remove(key)
  } catch {
    // Source configuration is authoritative even when storage is unavailable.
  }
}

// The reader rebuilds each entry's origin from the validated registry and URL.
function serialize(data: Registry) {
  const scripts = data.scripts.map(({ registryOrigin, ...entry }) => entry)
  return JSON.stringify({ ...data, scripts })
}

export function rememberSnapshot(url: string, data: Registry, previous?: Registry) {
  try {
    const key = keyFor(url)
    if (!key) return data
    const json = serialize(data)
    if (json.length > maxChars) {
      Storage.remove(key)
    } else if (previous && previous.generatedAt === data.generatedAt && serialize(previous) === json) {
      // A custom feed may change without incrementing its version. Only reuse exact matches.
      return previous
    } else {
      Storage.set(key, json)
    }
  } catch {
    // Caching is optional. Keep the validated network result in memory.
  }
  return data
}
