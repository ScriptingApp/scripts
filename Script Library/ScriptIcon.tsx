import { Image, ZStack, fetch, useEffect, useState, type VirtualNode } from "scripting"
import { iconColor, iconSymbol, type RegistryEntry } from "./registry"
import { palette, roundedShape } from "./theme"

const symbols = new Map<string, string>()
function safeSymbol(name: string) {
  let symbol = symbols.get(name)
  if (!symbol) {
    try {
      symbol = UIImage.fromSFSymbol(name) ? name : "doc.text.fill"
    } catch {
      symbol = "doc.text.fill"
    }
    if (symbols.size >= 384) symbols.clear()
    symbols.set(name, symbol)
  }
  return symbol
}

const limit = 4 * 1024 * 1024
const pending = new Map<string, Promise<UIImage | null>>()
const thumbs = new Map<string, { image: UIImage | null; until: number }>()
const webImage = (url: string) =>
  /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\//i.test(url) && url.length <= 4096

async function decode(url: string) {
  let data: Data | null
  if (webImage(url)) {
    const res = await fetch(url, {
      timeout: 7,
      headers: { Accept: "image/*" },
      handleRedirect: async (request) => (webImage(request.url) ? request : null),
    })
    if (!res.ok || Number(res.headers.get("content-length")) > limit) return null
    data = await res.data()
  } else if (url.length < limit * 1.34 && /^data:image\/(?:png|jpeg|webp|gif|heic);base64,/i.test(url)) {
    data = Data.fromBase64String(url.slice(url.indexOf(",") + 1))
  } else return null
  if (!data || data.length > limit) return null
  return UIImage.fromData(data)?.preparingThumbnail({ width: 300, height: 300 }) ?? null
}

export function cachedIcon(url: string) {
  const hit = thumbs.get(url)
  return hit && hit.until > Date.now() ? hit.image : undefined
}
export function loadIcon(url: string) {
  const hit = cachedIcon(url)
  if (hit !== undefined) return Promise.resolve(hit)
  const running = pending.get(url)
  if (running) return running
  const task = decode(url)
    .catch(() => null)
    .then((image) => {
      pending.delete(url)
      if (thumbs.size >= 32) thumbs.delete(thumbs.keys().next().value!)
      thumbs.set(url, { image, until: Date.now() + (image ? 900000 : 30000) })
      return image
    })
  pending.set(url, task)
  return task
}

export type IconArtwork = { url: string; image: UIImage | null }
export type IconProps = { entry: RegistryEntry; size: number; onArtwork?: (result: IconArtwork) => void }

function Artwork({
  url,
  size,
  fallback,
  onArtwork,
}: {
  url: string
  size: number
  fallback: VirtualNode
  onArtwork?: IconProps["onArtwork"]
}) {
  const [visible, setVisible] = useState(false)
  const [loaded, setLoaded] = useState<IconArtwork | null>(null)
  const image = loaded?.url === url ? loaded.image : cachedIcon(url)
  useEffect(() => {
    let alive = true
    if (visible && image === undefined)
      void loadIcon(url).then((next) => {
        if (!alive) return
        const result = { url, image: next }
        setLoaded(result)
        if (next) onArtwork?.(result)
      })
    return () => {
      alive = false
    }
  }, [url, visible, onArtwork])
  return (
    <ZStack onAppear={() => setVisible(true)} frame={{ width: size, height: size }}>
      {image ? <Image image={image} resizable scaleToFit frame={{ width: size, height: size }} /> : fallback}
    </ZStack>
  )
}

export function ScriptIcon({ entry, size, onArtwork }: IconProps) {
  const tint = palette(iconColor(entry)),
    shape = roundedShape(size * 0.244)
  const glyph = (
    <Image
      systemName={safeSymbol(iconSymbol(entry))}
      resizable
      scaleToFit
      frame={{ width: size * 0.56, height: size * 0.56 }}
      foregroundStyle={tint.foreground}
    />
  )
  const url = entry.icon?.image
  return (
    <ZStack
      frame={{ width: size, height: size }}
      background={{ style: tint.tile, shape }}
      clipShape={shape}
      accessibilityHidden
    >
      {url ? (
        <Artwork
          key={url.length > 4096 ? entry.id || entry.slug : url}
          url={url}
          size={size}
          fallback={glyph}
          onArtwork={onArtwork}
        />
      ) : (
        glyph
      )}
    </ZStack>
  )
}
