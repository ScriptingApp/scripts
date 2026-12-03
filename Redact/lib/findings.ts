import { estimateRect } from "./segment"
import { matchRules } from "./rules"
import type { Finding, TextLine } from "./types"
import type { AiHit } from "./semantic"

const MAX_FINDINGS = 160

export function findingsFromLines(lines: TextLine[]): Finding[] {
  const out: Finding[] = []
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const hits = matchRules(line.text)
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i]
      out.push({
        id: "r" + index + "-" + i,
        kind: hit.kind,
        label: hit.label,
        text: hit.text,
        rect: estimateRect(line, hit.start, hit.end),
        lineIndex: index,
        enabled: true,
        source: "rule",
      })
    }
  }
  return dedupe(out)
}

/** Drops boxes that sit almost exactly on top of each other (rule + AI duplicates). */
export function dedupe(findings: Finding[]): Finding[] {
  const kept: Finding[] = []
  for (const f of findings) {
    let duplicate = false
    for (const other of kept) {
      const dx = Math.abs(f.rect.x - other.rect.x)
      const dy = Math.abs(f.rect.y - other.rect.y)
      const dw = Math.abs(f.rect.width - other.rect.width)
      const dh = Math.abs(f.rect.height - other.rect.height)
      if (dx < 6 && dy < 4 && dw < 12 && dh < 6) {
        duplicate = true
        break
      }
    }
    if (!duplicate) kept.push(f)
    if (kept.length >= MAX_FINDINGS) break
  }
  return kept
}

const AI_LABELS: Record<string, { label: string; medium: boolean }> = {
  name: { label: "姓名", medium: false },
  personName: { label: "姓名", medium: false },
  address: { label: "地址", medium: false },
  organization: { label: "机构", medium: true },
  accountHandle: { label: "账号", medium: false },
  orderCode: { label: "单号", medium: false },
  financial: { label: "金额", medium: false },
  secret: { label: "密码", medium: false },
  plate: { label: "车牌", medium: false },
  otp: { label: "验证码", medium: false },
}

/** Turns AI entities into boxes, dropping anything we cannot locate in the OCR text. */
export function findingsFromAi(lines: TextLine[], hits: AiHit[]): Finding[] {
  const out: Finding[] = []
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i]
    const exact = (hit.exactText ?? "").trim()
    if (exact.length < 2) continue
    let lineIndex = hit.lineIndex
    if (!(lineIndex >= 0 && lineIndex < lines.length)) lineIndex = -1
    let start = lineIndex >= 0 ? lines[lineIndex].text.indexOf(exact) : -1
    if (start < 0) {
      for (let j = 0; j < lines.length; j++) {
        const at = lines[j].text.indexOf(exact)
        if (at >= 0) {
          lineIndex = j
          start = at
          break
        }
      }
    }
    if (start < 0 || lineIndex < 0) continue
    const meta = AI_LABELS[hit.category] ?? { label: "敏感内容", medium: true }
    const medium = meta.medium || (hit.confidence ?? "").toLowerCase() !== "high"
    out.push({
      id: "a" + i + "-" + lineIndex + "-" + start,
      kind: "ai",
      label: medium ? meta.label + "?" : meta.label,
      text: exact,
      rect: estimateRect(lines[lineIndex], start, start + exact.length),
      lineIndex,
      enabled: !medium,
      source: "ai",
    })
  }
  return out
}

export function enabledCount(findings: Finding[]): number {
  let n = 0
  for (const f of findings) if (f.enabled) n++
  return n
}

export function medianLineHeight(findings: Finding[]): number {
  if (findings.length === 0) return 16
  const heights = findings.map(f => f.rect.height).sort((a, b) => a - b)
  return heights[Math.floor(heights.length / 2)]
}
