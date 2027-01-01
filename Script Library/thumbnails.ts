import { fetch, useEffect, useState } from "scripting"
import { isRepositoryAvatar } from "./repositories"

const limit = 4 * 1024 * 1024
const webImage = (url: string) =>
  /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\//i.test(url) && url.length <= 4096

async function decode(url: string, size: number, allow: (url: string) => boolean) {
  let data: Data | null
  if (allow(url)) {
    const res = await fetch(url, {
      timeout: 7,
      headers: { Accept: "image/*" },
      handleRedirect: async (request) => (allow(request.url) ? request : null),
    })
    if (!res.ok || Number(res.headers.get("content-length")) > limit) return null
    data = await res.data()
  } else if (url.length < limit * 1.34 && /^data:image\/(?:png|jpeg|webp|gif|heic);base64,/i.test(url)) {
    data = Data.fromBase64String(url.slice(url.indexOf(",") + 1))
  } else return null
  if (!data || data.length > limit) return null
  return UIImage.fromData(data)?.preparingThumbnail({ width: size, height: size }) ?? null
}

function thumbnails(size: number, capacity: number, allow = webImage, concurrency = Infinity) {
  const pending = new Map<string, Promise<UIImage | null>>()
  const thumbs = new Map<string, { image: UIImage | null; until: number }>()
  const queue: Array<() => void> = []
  let active = 0

  function get(url: string) {
    const hit = thumbs.get(url)
    return hit && hit.until > Date.now() ? hit.image : undefined
  }
  async function read(url: string) {
    if (active >= concurrency) await new Promise<void>((start) => queue.push(start))
    else active++
    try {
      const image = await decode(url, size, allow).catch(() => null)
      if (thumbs.size >= capacity) thumbs.delete(thumbs.keys().next().value!)
      thumbs.set(url, { image, until: Date.now() + (image ? 900000 : 30000) })
      return image
    } finally {
      pending.delete(url)
      const next = queue.shift()
      if (next) next()
      else active--
    }
  }
  function load(url: string) {
    const hit = get(url)
    if (hit !== undefined) return Promise.resolve(hit)
    const running = pending.get(url)
    if (running) return running
    const task = read(url)
    pending.set(url, task)
    return task
  }
  return { get, load }
}

// Directory browsing must not evict the currently visible script icons.
export const icons = thumbnails(300, 32)
export const avatars = thumbnails(
  160,
  48,
  (url) => webImage(url) && isRepositoryAvatar(url),
  4,
)

export type IconArtwork = { url: string; image: UIImage | null }

export function useThumbnail(cache: typeof icons, url?: string, onArtwork?: (result: IconArtwork) => void) {
  const [visible, setVisible] = useState(false)
  const [loaded, setLoaded] = useState<IconArtwork | null>(null)
  const image = url ? (loaded?.url === url ? loaded.image : cache.get(url)) : null
  useEffect(() => {
    if (!visible || !url || image !== undefined) return
    let alive = true
    void cache.load(url).then((next) => {
      if (!alive) return
      const result = { url, image: next }
      setLoaded(result)
      if (next) onArtwork?.(result)
    })
    return () => {
      alive = false
    }
  }, [cache, url, visible, image, onArtwork])
  return { image, onAppear: () => setVisible(true) }
}
