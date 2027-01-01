import { Image, ZStack, type VirtualNode } from "scripting"
import { icons, useThumbnail, type IconArtwork } from "./thumbnails"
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
  const { image, onAppear } = useThumbnail(icons, url, onArtwork)
  return (
    <ZStack onAppear={onAppear} frame={{ width: size, height: size }}>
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
