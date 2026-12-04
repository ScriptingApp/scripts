import { isPlausibleChineseName, isPlausibleAddressValue } from "./rules"
import type { FindingKind, TextLine } from "./types"

interface NativeSpanHit {
  kind: FindingKind
  label: string
  lineIndex: number
  start: number
  end: number
  text: string
}

const ENGLISH_NON_NAMES = new Set([
  "apple pay",
  "app store",
  "face id",
  "touch id",
  "icloud drive",
  "google maps",
  "wechat pay",
  "dark mode",
  "light mode",
  "live text",
  "liquid glass",
  "share sheet",
  "apple intelligence",
  "new york",
  "los angeles",
  "san francisco",
  "hong kong",
  "united states",
  "united kingdom",
])

function isPlausibleEnglishPersonalName(raw: string): boolean {
  const v = raw.trim()
  if (v.length < 5 || v.length > 34) return false
  if (ENGLISH_NON_NAMES.has(v.toLowerCase())) return false
  return /^[A-Z][a-z]{1,14}(?:\s+[A-Z][a-z.]{1,14}){1,2}$/.test(v)
}

const LEADING_ADDR_LABEL_RE =
  /^(?:收货地址|详细地址|家庭住址|居住地址|联系地址|通讯地址|通信地址|户籍地址|现住址|配送地址|住\s*址|地\s*址|Address)\s*[:：;；|丨]?\s*/i

/**
 * Uses iOS on-device `NaturalLanguage.Tagger` (personalName NER) and `TextChecking.detect`
 * (`NSDataDetector` address detector) to catch unlabeled personal names and multi-line/international
 * addresses offline in a few milliseconds on all devices.
 */
export function scanWithSystemNlp(lines: TextLine[]): NativeSpanHit[] {
  if (lines.length === 0) return []
  const out: NativeSpanHit[] = []

  const offsets: number[] = []
  let cursor = 0
  const texts: string[] = []
  for (let i = 0; i < lines.length; i++) {
    offsets.push(cursor)
    texts.push(lines[i].text)
    cursor += lines[i].text.length + 1
  }
  const doc = texts.join("\n")

  // 1. Apple Foundation NSDataDetector address pass (supports Chinese, English & multi-line addresses)
  try {
    const tc = (globalThis as {
      TextChecking?: {
        detect?: (
          text: string,
          types: string[],
        ) => { range?: { location: number; length: number } }[]
      }
    }).TextChecking
    if (tc != null && typeof tc.detect === "function") {
      const matches = tc.detect(doc, ["address"])
      for (const m of matches) {
        if (m == null || m.range == null || m.range.length < 4) continue
        const mStart = m.range.location
        const mEnd = mStart + m.range.length
        for (let k = 0; k < lines.length; k++) {
          const lStart = offsets[k]
          const lEnd = lStart + lines[k].text.length
          if (mEnd <= lStart || mStart >= lEnd) continue
          let s = Math.max(0, mStart - lStart)
          const e = Math.min(lines[k].text.length, mEnd - lStart)
          if (e <= s) continue
          let sub = lines[k].text.slice(s, e)
          const labelMatch = sub.match(LEADING_ADDR_LABEL_RE)
          if (labelMatch != null && labelMatch[0].length < sub.length) {
            s += labelMatch[0].length
            sub = lines[k].text.slice(s, e)
          }
          const trimmed = sub.trim()
          if (trimmed.length < 3 || !isPlausibleAddressValue(trimmed)) continue
          const leadWs = sub.indexOf(trimmed)
          const finalStart = s + (leadWs > 0 ? leadWs : 0)
          const finalEnd = finalStart + trimmed.length
          out.push({
            kind: "address",
            label: "地址",
            lineIndex: k,
            start: finalStart,
            end: finalEnd,
            text: trimmed,
          })
        }
      }
    }
  } catch (e) {
    console.warn("TextChecking address pass failed", e)
  }

  // 2. Apple NaturalLanguage.Tagger(["nameType"]) pass for unlabeled personal names
  try {
    if (typeof NaturalLanguage !== "undefined" && typeof NaturalLanguage.Tagger === "function") {
      const hasCjk = /[\u4e00-\u9fa5]/.test(doc)
      const hasLatin = /[A-Za-z]{2}/.test(doc)
      const tagger = new NaturalLanguage.Tagger(["nameType"])

      const collectEntities = (langHint?: "zh-Hans" | "en") => {
        tagger.setText(doc)
        if (langHint != null) {
          try {
            tagger.setLanguage(langHint)
          } catch {}
        }
        const entities = tagger.enumerateNamedEntities()
        for (const ent of entities) {
          if (ent == null || ent.entity !== "personalName" || ent.range == null) continue
          const eStart = ent.range.location
          const eEnd = eStart + ent.range.length
          for (let k = 0; k < lines.length; k++) {
            const lStart = offsets[k]
            const lEnd = lStart + lines[k].text.length
            // Personal name should reside within a single OCR line
            if (eStart >= lStart && eEnd <= lEnd) {
              const s = eStart - lStart
              const e = eEnd - lStart
              const sub = lines[k].text.slice(s, e).trim()
              const valid = /[\u4e00-\u9fa5]/.test(sub)
                ? isPlausibleChineseName(sub)
                : isPlausibleEnglishPersonalName(sub)
              if (valid) {
                const localOffset = lines[k].text.indexOf(sub, s)
                const finalStart = localOffset >= 0 ? localOffset : s
                out.push({
                  kind: "name",
                  label: "姓名",
                  lineIndex: k,
                  start: finalStart,
                  end: finalStart + sub.length,
                  text: sub,
                })
              }
              break
            }
          }
        }
      }

      if (hasCjk) collectEntities("zh-Hans")
      if (hasLatin) collectEntities("en")
    }
  } catch (e) {
    console.warn("NaturalLanguage NER pass failed", e)
  }

  return out
}
