import type { PixelRect, TextLine } from "./types"

/**
 * Vision in Scripting only returns whole-line boxes (no per-word geometry), so a
 * substring's box is estimated by proportional character widths inside the line box.
 * CJK glyphs are square; Latin/digits are roughly 0.55–0.7 em; narrow glyphs less.
 */
function charWeight(ch: string): number {
  const code = ch.codePointAt(0) ?? 0
  if (code >= 0x2e80 && code <= 0xffef) return 1.0
  if (ch === "\u3000") return 1.0
  if (ch === " ") return 0.3
  if ("iIjl.,:;!|'`()[]".indexOf(ch) >= 0) return 0.3
  if (ch >= "0" && ch <= "9") return 0.6
  if (ch >= "A" && ch <= "Z") return 0.68
  if (ch >= "a" && ch <= "z") return 0.55
  return 0.6
}

function widthOf(text: string): number {
  let total = 0
  for (const ch of text) total += charWeight(ch)
  return total
}

export function estimateRect(line: TextLine, start: number, end: number): PixelRect {
  const text = line.text
  const from = Math.max(0, Math.min(text.length, start))
  const to = Math.max(from, Math.min(text.length, end))
  const padY = Math.max(1, line.rect.height * 0.12)

  // Whole-line match: use Vision's full-line box directly without character-subrange approximation
  if (from === 0 && to >= text.length) {
    return {
      x: line.rect.x,
      y: Math.max(0, line.rect.y - padY * 0.5),
      width: Math.max(3, line.rect.width),
      height: line.rect.height + padY,
    }
  }

  if (line.rangeRect != null && to > from) {
    const exact = line.rangeRect(from, to)
    if (
      exact != null &&
      exact.width >= 3 &&
      exact.x >= line.rect.x - line.rect.height &&
      exact.x + exact.width <= line.rect.x + line.rect.width + line.rect.height
    ) {
      return exact
    }
  }

  const total = Math.max(0.001, widthOf(text))
  const before = widthOf(text.substring(0, from))
  const span = widthOf(text.substring(from, to))

  const x = line.rect.x + (before / total) * line.rect.width
  const width = Math.max(3, (span / total) * line.rect.width)

  // Small horizontal breathing room so glyph edges are covered.
  const pad = Math.min(2, width * 0.06)
  const left = Math.max(line.rect.x, x - pad)
  const right = Math.min(line.rect.x + line.rect.width, x + width + pad)

  return {
    x: left,
    y: Math.max(0, line.rect.y - padY * 0.5),
    width: Math.max(2, right - left),
    height: line.rect.height + padY,
  }
}
