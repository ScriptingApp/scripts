import { estimateRect } from "./segment"
import {
  matchRules,
  cnIdOk,
  cleanLabeledNameValue,
  isPlausibleLabeledName,
  isPlausibleChineseName,
  isPlausibleAddressValue,
  isAddressContinuation,
  isYearSequence,
  NUMBER_LABEL_RE,
  NAME_LABEL_ONLY_RE,
  BIRTH_LABEL_ONLY_RE,
  BIRTH_DATE_VALUE_RE,
  ADDRESS_LABEL_ONLY_RE,
  PURE_DATE_TEXT_RE,
} from "./rules"
import { scanWithSystemNlp } from "./ner"
import { shouldAutoEnableKind, type RedactSettings, DEFAULT_SETTINGS } from "./settings"
import type { BarcodeObservation, Finding, FindingKind, PixelRect, TextLine } from "./types"
import type { AiHit } from "./semantic"

const MAX_FINDINGS = 180

const PHONE_ON_LINE_RE = /(?:\+?86[-\s]?)?1[3-9]\d(?:[-\s]?\d{4}|[-\s]?[*•]{4})[-\s]?\d{4}/
const ID_CARD_LINE_RE = /(?<!\d)\d{6}[-\s]?\d{8}[-\s]?\d{3}[\dXx](?!\d)/

/** Checks whether two boxes sit on the same horizontal row, even when font sizes differ (e.g. ID card 姓名 vs 张哲翔). */
function sameHorizontalRow(a: PixelRect, b: PixelRect): boolean {
  const cyA = a.y + a.height / 2
  const cyB = b.y + b.height / 2
  const maxH = Math.max(a.height, b.height, 10)
  const minH = Math.max(6, Math.min(a.height, b.height))
  if (Math.abs(cyA - cyB) <= maxH * 0.72) return true
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return overlapY >= minH * 0.45
}

/** Pairs separate OCR boxes when field label and field value were split into two boxes by Vision. */
function collectCrossBoxHits(lines: TextLine[], settings: RedactSettings, out: Finding[]): void {
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].text.trim()
    const isNameLabel = NAME_LABEL_ONLY_RE.test(raw)
    const isBirthLabel = !isNameLabel && BIRTH_LABEL_ONLY_RE.test(raw)
    const isAddrLabel = !isNameLabel && !isBirthLabel && ADDRESS_LABEL_ONLY_RE.test(raw)

    if (isNameLabel || isBirthLabel || isAddrLabel) {
      const hasColon = /[:：︰∶]\s*$/.test(raw)
      const a = lines[i].rect
      const cyA = a.y + a.height / 2
      let bestIdx = -1
      let bestScore = Infinity

      for (let j = 0; j < lines.length; j++) {
        if (j === i) continue
        const b = lines[j].rect
        const valText = lines[j].text.trim()
        if (
          valText.length === 0 ||
          NAME_LABEL_ONLY_RE.test(valText) ||
          BIRTH_LABEL_ONLY_RE.test(valText) ||
          ADDRESS_LABEL_ONLY_RE.test(valText)
        ) {
          continue
        }
        const maxH = Math.max(a.height, b.height, 12)
        const cyB = b.y + b.height / 2
        const dxRight = b.x - (a.x + a.width * 0.6)
        const dyRow = Math.abs(cyA - cyB)
        const maxDxRight = hasColon ? maxH * 20 : maxH * 12

        // Same horizontal row, to the right of the label
        if (sameHorizontalRow(a, b) && dxRight >= -maxH * 0.4 && dxRight <= maxDxRight) {
          const score = Math.max(0, dxRight) + dyRow * 2
          if (score < bestScore) {
            bestScore = score
            bestIdx = j
          }
          continue
        }

        // Stacked form layout: value directly below a standalone field label (only when label ends with colon)
        const dyBelow = b.y - (a.y + a.height)
        const dxAlign = Math.abs(b.x - a.x)
        if (hasColon && dyBelow >= -maxH * 0.2 && dyBelow <= maxH * 1.3 && dxAlign <= maxH * 2.5) {
          const score = 500 + dyBelow + dxAlign
          if (score < bestScore) {
            bestScore = score
            bestIdx = j
          }
        }
      }

      if (bestIdx >= 0) {
        const target = lines[bestIdx]
        if (isNameLabel) {
          const cleaned = cleanLabeledNameValue(target.text)
          if (isPlausibleLabeledName(cleaned, true, hasColon)) {
            const at = target.text.indexOf(cleaned)
            const s = at >= 0 ? at : 0
            const e = at >= 0 ? s + cleaned.length : target.text.length
            out.push({
              id: `xb-name-${i}-${bestIdx}`,
              kind: "name",
              label: "姓名",
              text: cleaned,
              rect: estimateRect(target, s, e),
              lineIndex: bestIdx,
              enabled: shouldAutoEnableKind("name", settings, false),
              source: "rule",
            })
          }
        } else if (isBirthLabel) {
          const m = target.text.match(BIRTH_DATE_VALUE_RE)
          if (m != null && m.index != null) {
            const val = m[1].trim()
            const s = target.text.indexOf(val, m.index)
            const start = s >= 0 ? s : m.index
            out.push({
              id: `xb-birth-${i}-${bestIdx}`,
              kind: "birthDate",
              label: "出生日期",
              text: val,
              rect: estimateRect(target, start, start + val.length),
              lineIndex: bestIdx,
              enabled: shouldAutoEnableKind("birthDate", settings, false),
              source: "rule",
            })
          }
        } else {
          const trimmed = target.text.trim()
          if (isPlausibleAddressValue(trimmed)) {
            out.push({
              id: `xb-addr-${i}-${bestIdx}`,
              kind: "address",
              label: "地址",
              text: trimmed,
              rect: estimateRect(target, 0, target.text.length),
              lineIndex: bestIdx,
              enabled: shouldAutoEnableKind("address", settings, false),
              source: "rule",
            })
          }
        }
      }
    }

    // Cross-box unlabeled Name + Phone on the same row (e.g. [Box A: "王晓晨"] [Box B: "13812345678"])
    if (PHONE_ON_LINE_RE.test(raw)) {
      const phoneBox = lines[i].rect
      for (let j = 0; j < lines.length; j++) {
        if (j === i) continue
        const cand = lines[j]
        const candText = cand.text.trim()
        if (!isPlausibleChineseName(candText)) continue
        const b = cand.rect
        const maxH = Math.max(phoneBox.height, b.height, 12)
        if (!sameHorizontalRow(phoneBox, b)) continue
        const gapLeft = phoneBox.x - (b.x + b.width)
        const gapRight = b.x - (phoneBox.x + phoneBox.width)
        if ((gapLeft >= -maxH * 0.4 && gapLeft <= maxH * 6) || (gapRight >= -maxH * 0.4 && gapRight <= maxH * 4)) {
          out.push({
            id: `xb-phone-name-${i}-${j}`,
            kind: "name",
            label: "姓名",
            text: candText,
            rect: estimateRect(cand, 0, cand.text.length),
            lineIndex: j,
            enabled: shouldAutoEnableKind("name", settings, false),
            source: "rule",
          })
        }
      }
    }
  }
}

/**
 * Reconstructs logical horizontal rows when Vision splits wide-kerned labels/values
 * (e.g. `["姓"] + ["名： xxx"]` or `["姓"] + ["名："] + ["xxx"]` or `["出生日期"] + ["1994年12月10日"]`)
 * into multiple horizontally-aligned boxes, runs `matchRules` on the stitched row,
 * and projects each matched span back onto its exact underlying `TextLine` box(es).
 */
function collectStitchedRowHits(lines: TextLine[], settings: RedactSettings, out: Finding[]): void {
  if (lines.length < 2) return

  const used = new Uint8Array(lines.length)
  const sortedByY = lines
    .map((_, idx) => idx)
    .sort((a, b) => lines[a].rect.y + lines[a].rect.height / 2 - (lines[b].rect.y + lines[b].rect.height / 2))

  for (let p = 0; p < sortedByY.length; p++) {
    const seedIdx = sortedByY[p]
    if (used[seedIdx]) continue
    used[seedIdx] = 1

    const rowIndices = [seedIdx]
    const seed = lines[seedIdx].rect
    let maxH = Math.max(10, seed.height)

    for (let q = p + 1; q < sortedByY.length; q++) {
      const candIdx = sortedByY[q]
      if (used[candIdx]) continue
      const cand = lines[candIdx].rect
      if (rowIndices.some(ri => sameHorizontalRow(lines[ri].rect, cand))) {
        used[candIdx] = 1
        rowIndices.push(candIdx)
        if (cand.height > maxH) maxH = cand.height
      }
    }

    if (rowIndices.length < 2) continue
    rowIndices.sort((a, b) => lines[a].rect.x - lines[b].rect.x)

    // Split into contiguous horizontal clusters if there is an extreme column gap (> 18x height)
    let clusterStart = 0
    while (clusterStart < rowIndices.length) {
      let clusterEnd = clusterStart + 1
      while (clusterEnd < rowIndices.length) {
        const prevBox = lines[rowIndices[clusterEnd - 1]].rect
        const nextBox = lines[rowIndices[clusterEnd]].rect
        const gap = nextBox.x - (prevBox.x + prevBox.width)
        if (gap > maxH * 18 || gap < -maxH * 1.5) break
        clusterEnd++
      }

      const slice = rowIndices.slice(clusterStart, clusterEnd)
      clusterStart = clusterEnd
      if (slice.length < 2) continue

      const segs: { lineIndex: number; rowStart: number; rowEnd: number }[] = []
      let cursor = 0
      const parts: string[] = []
      for (let s = 0; s < slice.length; s++) {
        if (s > 0) {
          parts.push(" ")
          cursor += 1
        }
        const li = slice[s]
        const txt = lines[li].text
        segs.push({ lineIndex: li, rowStart: cursor, rowEnd: cursor + txt.length })
        parts.push(txt)
        cursor += txt.length
      }

      const rowText = parts.join("")
      const hits = matchRules(rowText)
      for (let hi = 0; hi < hits.length; hi++) {
        const hit = hits[hi]
        // The fallback has no checksum. Don't let it bridge independent columns.
        // Validated cards, phones, IDs and explicit label/value pairs keep their original range.
        if (hit.kind === "code" && !NUMBER_LABEL_RE.test(rowText.slice(0, hit.start))) {
          const crossesColumns = segs.some((seg, i) => {
            if (i === 0 || hit.start >= seg.rowStart || hit.end <= seg.rowStart) return false
            const a = lines[segs[i - 1].lineIndex].rect
            const b = lines[seg.lineIndex].rect
            return b.x - (a.x + a.width) > Math.max(a.height, b.height) * 1.5
          })
          if (crossesColumns) continue
        }
        for (const seg of segs) {
          const interStart = Math.max(hit.start, seg.rowStart)
          const interEnd = Math.min(hit.end, seg.rowEnd)
          if (interEnd <= interStart) continue
          const localStart = interStart - seg.rowStart
          const localEnd = interEnd - seg.rowStart
          const segText = lines[seg.lineIndex].text.slice(localStart, localEnd).trim()
          if (segText.length === 0) continue
          out.push({
            id: `row-${slice[0]}-${hi}-${seg.lineIndex}-${localStart}`,
            kind: hit.kind,
            label: hit.label,
            text: segText,
            rect: estimateRect(lines[seg.lineIndex], localStart, localEnd),
            lineIndex: seg.lineIndex,
            enabled: shouldAutoEnableKind(hit.kind, settings, false),
            source: "rule",
          })
        }
      }
    }
  }
}

/** Checks whether an OCR line is a noisy Chinese ID card "姓名" label (e.g. "姓名", "姓（名一", "姓、名"). */
function isNoisyIdNameLabel(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > 7) return false
  if (NAME_LABEL_ONLY_RE.test(trimmed)) return true
  if (trimmed === "姓" || trimmed === "名") return true
  return /[姓生娃].{0,3}名/.test(trimmed)
}

function isNonIdCardForm(lines: TextLine[]): boolean {
  let formHints = 0
  let portalHints = 0
  for (const l of lines) {
    if (/(?:备案表|验证报告|简历|申请表|报名表|在线验证码|证书编号|入学日期|毕\s*[（(]?结[)）]?\s*业|准考证|成绩单)/.test(l.text)) {
      return true
    }
    if (/(?:学历|学籍|学校名称|院校|专业|学制|层次)/.test(l.text)) {
      formHints++
      if (formHints >= 2) return true
    }
    if (/^(?:首页|主页|公告|公示公告|通知公告|考试咨询|新闻中心|登录|注册|退出|常见问答|更多|返回)$/.test(l.text.trim())) {
      portalHints++
      if (portalHints >= 2) return true
    }
  }
  return false
}

interface IdCardStructure {
  idLineIdx: number
  genderLineIdx: number
  genderLineSet: Set<number>
  firstBirthIdx: number
  birthLineSet: Set<number>
  birthMaxBottomY: number
  addrAnchorIdx: number
  nameLabelIdx: number
}

function analyzeIdCardStructure(lines: TextLine[]): IdCardStructure | null {
  if (isNonIdCardForm(lines)) return null

  let idLineIdx = -1
  let genderLineIdx = -1
  let firstBirthIdx = -1
  let addrAnchorIdx = -1
  const genderLineSet = new Set<number>()
  const birthLineSet = new Set<number>()
  let birthMaxBottomY = -1

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].text
    const trimmed = t.trim()
    if (idLineIdx < 0) {
      const m = t.match(ID_CARD_LINE_RE)
      let plausibleIdShape = false
      if (m != null) {
        const digits = m[0].replace(/[-\s]/g, "")
        const yr = Number(digits.slice(6, 10))
        const mo = Number(digits.slice(10, 12))
        const dy = Number(digits.slice(12, 14))
        plausibleIdShape =
          cnIdOk(digits) || (yr >= 1900 && yr <= 2035 && mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31)
      }
      if (/公民身份号码/.test(t) || plausibleIdShape) {
        idLineIdx = i
      }
    }
    if (
      /(?:性\s*别|民\s*族)/.test(t) ||
      /^(?:男|女)\s+[\u4e00-\u9fa5]{1,5}$/.test(trimmed) ||
      /^别\s*(?:男|女)/.test(trimmed)
    ) {
      if (genderLineIdx < 0) genderLineIdx = i
      genderLineSet.add(i)
    }
    const hasExplicitBirthWord = /(?:出\s*生)/.test(t)
    const hasCalDate = /\d{4}\s*年\s*\d{1,2}\s*月/.test(t) || /\d{1,2}\s*月\s*\d{1,2}\s*日/.test(t) || PURE_DATE_TEXT_RE.test(trimmed)
    if (hasExplicitBirthWord || hasCalDate) {
      birthLineSet.add(i)
      if (firstBirthIdx < 0 && (hasExplicitBirthWord || genderLineIdx >= 0 || idLineIdx >= 0)) {
        firstBirthIdx = i
      }
      const bottom = lines[i].rect.y + lines[i].rect.height
      if (bottom > birthMaxBottomY) birthMaxBottomY = bottom
    }
    if (addrAnchorIdx < 0 && /住\s*址/.test(t)) addrAnchorIdx = i
  }

  // Absorb boxes sitting on the exact same horizontal row as `性别` or `出生` (e.g. split ["性", "别男民族汉"])
  if (genderLineIdx >= 0) {
    const gRect = lines[genderLineIdx].rect
    for (let j = 0; j < lines.length; j++) {
      if (j === idLineIdx || genderLineSet.has(j)) continue
      if (sameHorizontalRow(gRect, lines[j].rect)) genderLineSet.add(j)
    }
  }
  if (birthLineSet.size > 0) {
    const birthSeeds = [...birthLineSet]
    for (const bi of birthSeeds) {
      const bRect = lines[bi].rect
      for (let j = 0; j < lines.length; j++) {
        if (birthLineSet.has(j) || j === idLineIdx || genderLineSet.has(j)) continue
        if (sameHorizontalRow(bRect, lines[j].rect)) {
          birthLineSet.add(j)
          const bottom = lines[j].rect.y + lines[j].rect.height
          if (bottom > birthMaxBottomY) birthMaxBottomY = bottom
        }
      }
    }
  }

  const anchorsCount =
    (idLineIdx >= 0 ? 1 : 0) +
    (genderLineIdx >= 0 ? 1 : 0) +
    (firstBirthIdx >= 0 ? 1 : 0) +
    (addrAnchorIdx >= 0 ? 1 : 0)
  // Physical ID card requires either 18-digit ID / "公民身份号码", OR explicit 性别+出生/住址 combination
  if (anchorsCount < 2 || (idLineIdx < 0 && genderLineIdx < 0)) return null
  // Horizontal table headers (`姓名 | 性别 | 出生日期`) are not stacked vertically like a physical ID card
  if (
    genderLineIdx >= 0 &&
    firstBirthIdx >= 0 &&
    lines[firstBirthIdx].rect.y <= lines[genderLineIdx].rect.y + lines[genderLineIdx].rect.height * 0.4
  ) {
    return null
  }

  // Find optional noisy `姓名` label above `性别` / `出生`
  const upperIdx = genderLineIdx >= 0 ? genderLineIdx : firstBirthIdx
  const upperY = upperIdx >= 0 ? lines[upperIdx].rect.y : Infinity
  let nameLabelIdx = -1
  for (let i = 0; i < lines.length; i++) {
    if (genderLineSet.has(i) || birthLineSet.has(i) || i === idLineIdx) continue
    if (upperY < Infinity && lines[i].rect.y + lines[i].rect.height * 0.5 >= upperY) continue
    if (isNoisyIdNameLabel(lines[i].text)) {
      nameLabelIdx = i
      break
    }
  }

  return {
    idLineIdx,
    genderLineIdx,
    genderLineSet,
    firstBirthIdx,
    birthLineSet,
    birthMaxBottomY,
    addrAnchorIdx,
    nameLabelIdx,
  }
}

function extractIdCardNameFinding(
  line: TextLine,
  lineIndex: number,
  id: string,
  settings: RedactSettings,
): Finding | null {
  if (isNoisyIdNameLabel(line.text)) return null
  const stripped = line.text.replace(/^[^\u4e00-\u9fa5]*(?:[姓生娃性]?\s*名\s*[:：︰∶]?\s*)?/, "").trim()
  if (stripped.length === 0 || isNoisyIdNameLabel(stripped)) return null
  if (/(?:中华人民|共和国|居民身份证|签发|有效|性别|民族|出生|住址)/.test(stripped)) return null
  const span = stripped.match(/[\u4e00-\u9fa5·•‧・]{1,15}(?:\s+[\u4e00-\u9fa5·•‧・]{1,10}){0,2}/)
  if (span == null) return null
  const val = span[0].trim()
  const compact = val.replace(/\s+/g, "")
  if (compact.length < 2 || compact.length > 15) return null
  const labelOffset = line.text.indexOf(stripped)
  const localAt = line.text.indexOf(val, labelOffset >= 0 ? labelOffset : 0)
  const s = localAt >= 0 ? localAt : 0
  const e = localAt >= 0 ? s + val.length : line.text.length
  return {
    id,
    kind: "name",
    label: "姓名",
    text: val,
    rect: estimateRect(line, s, e),
    lineIndex,
    enabled: shouldAutoEnableKind("name", settings, false),
    source: "rule",
  }
}

/**
 * Spatial layout parser for Chinese Resident ID Cards (二代居民身份证).
 * Even when blue field labels ("姓名", "住址") fade out or split into separate boxes,
 * locates the cardholder name above 性别/民族/出生 and all multi-line address rows above 公民身份号码.
 */
function collectIdCardLayoutHits(lines: TextLine[], settings: RedactSettings, out: Finding[]): void {
  const st = analyzeIdCardStructure(lines)
  if (st == null) return

  const {
    idLineIdx,
    genderLineIdx,
    genderLineSet,
    firstBirthIdx,
    birthLineSet,
    birthMaxBottomY,
    addrAnchorIdx,
    nameLabelIdx,
  } = st

  // Ensure the 18-char ID number on an ID card is covered as `idCard` even if glare caused a 1-digit checksum miss
  if (idLineIdx >= 0) {
    const idLine = lines[idLineIdx]
    const m = idLine.text.match(ID_CARD_LINE_RE)
    if (m != null && m.index != null) {
      out.push({
        id: `idcard-num-${idLineIdx}`,
        kind: "idCard",
        label: "身份证",
        text: m[0],
        rect: estimateRect(idLine, m.index, m.index + m[0].length),
        lineIndex: idLineIdx,
        enabled: shouldAutoEnableKind("idCard", settings, false),
        source: "rule",
      })
    }
  }

  const idTopY = idLineIdx >= 0 ? lines[idLineIdx].rect.y : Infinity
  const upperFieldIdx = genderLineIdx >= 0 ? genderLineIdx : firstBirthIdx
  const upperFieldY = upperFieldIdx >= 0 ? lines[upperFieldIdx].rect.y : -1
  const addrStartTopY =
    birthMaxBottomY > 0
      ? birthMaxBottomY
      : genderLineIdx >= 0
        ? lines[genderLineIdx].rect.y + lines[genderLineIdx].rect.height * 2.1
        : -1

  // 1. Name row(s) strictly in the Name band directly above 性别 / 出生 on the ID card
  if (upperFieldY > 0) {
    const anchorIndices = [nameLabelIdx, genderLineIdx, firstBirthIdx, addrAnchorIdx].filter(i => i >= 0)
    const refH =
      anchorIndices.length > 0
        ? Math.max(12, anchorIndices.map(i => lines[i].rect.height).sort((a, b) => a - b)[Math.floor(anchorIndices.length / 2)])
        : 24
    const cardLeftX = anchorIndices.length > 0 ? Math.min(...anchorIndices.map(i => lines[i].rect.x)) : 0
    const rowStep =
      genderLineIdx >= 0 && firstBirthIdx >= 0
        ? Math.max(refH * 1.4, Math.min(refH * 3.5, lines[firstBirthIdx].rect.y - lines[genderLineIdx].rect.y))
        : refH * 2.4
    const nameMinCy =
      nameLabelIdx >= 0
        ? lines[nameLabelIdx].rect.y - refH * 0.9
        : upperFieldY - rowStep * 1.9

    for (let i = 0; i < lines.length; i++) {
      if (birthLineSet.has(i) || genderLineSet.has(i) || i === idLineIdx) continue
      const line = lines[i]
      const cy = line.rect.y + line.rect.height / 2
      if (cy >= upperFieldY || cy < nameMinCy) continue
      if (anchorIndices.length > 0 && (line.rect.x < cardLeftX - refH || line.rect.x > cardLeftX + refH * 14)) {
        continue
      }
      if (nameLabelIdx >= 0 && !sameHorizontalRow(lines[nameLabelIdx].rect, line.rect)) continue
      const found = extractIdCardNameFinding(line, i, `idcard-name-${i}`, settings)
      if (found != null) out.push(found)
    }
  }

  // 2. Birth-date row(s) on the ID card (`出生 1994 年 12 月 10 日`, covered as `birthDate`, never `address`)
  for (const bi of birthLineSet) {
    const bLine = lines[bi]
    const stripped = bLine.text.replace(/^\s*出?\s*生(?:\s*日\s*期)?\s*[:：︰∶]?\s*/, "").trim()
    if (stripped.length === 0 || stripped === "出" || stripped === "生") continue
    if (!/\d/.test(stripped)) continue
    const at = bLine.text.indexOf(stripped)
    const s = at >= 0 ? at : 0
    const e = at >= 0 ? s + stripped.length : bLine.text.length
    out.push({
      id: `idcard-birth-${bi}`,
      kind: "birthDate",
      label: "出生日期",
      text: stripped,
      rect: estimateRect(bLine, s, e),
      lineIndex: bi,
      enabled: shouldAutoEnableKind("birthDate", settings, false),
      source: "rule",
    })
  }

  // 3. All address rows strictly below the bottom of 出生 and above 公民身份号码 on the ID card
  if (addrStartTopY > 0 && idTopY < Infinity) {
    for (let i = 0; i < lines.length; i++) {
      if (i === idLineIdx || genderLineSet.has(i) || birthLineSet.has(i)) continue
      const line = lines[i]
      const cy = line.rect.y + line.rect.height / 2
      if (cy <= addrStartTopY || cy >= idTopY - line.rect.height * 0.25) continue
      const stripped = line.text.replace(/^\s*(?:住\s*址|址)\s*[:：︰∶]?\s*/, "").trim()
      if (stripped.length < 2 || stripped === "住") continue
      if (PURE_DATE_TEXT_RE.test(stripped)) continue
      if (/^(?:公民身份号码|性别|民族|出生|签发机关|有效期限)$/.test(stripped.replace(/\s+/g, ""))) continue
      const at = line.text.indexOf(stripped)
      const s = at >= 0 ? at : 0
      const e = at >= 0 ? s + stripped.length : line.text.length
      out.push({
        id: `idcard-addr-${i}`,
        kind: "address",
        label: "地址",
        text: stripped,
        rect: estimateRect(line, s, e),
        lineIndex: i,
        enabled: shouldAutoEnableKind("address", settings, false),
        source: "rule",
      })
    }
  }
}

interface IdCardNameSlot {
  /** Tight bounding box around the cardholder's name value on a standard GB ID card. */
  fallbackRect: PixelRect
  /** Slightly padded ROI to run cropped/upscaled high-contrast Vision OCR on. */
  cropRoi: PixelRect
}

/**
 * Infers the exact pixel region of the Name value on a physical Chinese Resident ID card
 * from its detected anchor geometry (`姓名`, `性别`, `出生`, `住址`, `公民身份号码`, face box).
 */
export function inferIdCardNameSlot(
  lines: TextLine[],
  faceRects: PixelRect[],
  imageSize: { width: number; height: number },
): IdCardNameSlot | null {
  const st = analyzeIdCardStructure(lines)
  if (st == null) return null

  const { idLineIdx, genderLineIdx, firstBirthIdx, addrAnchorIdx, nameLabelIdx } = st

  // Collect reference label heights and left-margin anchors
  const anchorIndices = [nameLabelIdx, genderLineIdx, firstBirthIdx, addrAnchorIdx, idLineIdx].filter(
    i => i >= 0,
  )
  if (anchorIndices.length === 0) return null

  const heights = anchorIndices.map(i => lines[i].rect.height).sort((a, b) => a - b)
  const refH = Math.max(12, heights[Math.floor(heights.length / 2)])
  const leftLabelAnchors = [nameLabelIdx, genderLineIdx, firstBirthIdx, addrAnchorIdx].filter(i => i >= 0)
  if (idLineIdx >= 0 && /公民身份号码/.test(lines[idLineIdx].text)) leftLabelAnchors.push(idLineIdx)
  const cardLeftX = Math.min(...(leftLabelAnchors.length > 0 ? leftLabelAnchors : anchorIndices).map(i => lines[i].rect.x))

  // Measure vertical row pitch between 性别 -> 出生 -> 住址
  let rowStep = refH * 2.35
  if (genderLineIdx >= 0 && firstBirthIdx >= 0) {
    rowStep = lines[firstBirthIdx].rect.y - lines[genderLineIdx].rect.y
  } else if (firstBirthIdx >= 0 && addrAnchorIdx >= 0) {
    rowStep = lines[addrAnchorIdx].rect.y - lines[firstBirthIdx].rect.y
  } else if (addrAnchorIdx >= 0 && idLineIdx >= 0) {
    rowStep = (lines[idLineIdx].rect.y - lines[addrAnchorIdx].rect.y) * 0.42
  }
  rowStep = Math.max(refH * 1.4, Math.min(refH * 3.5, rowStep))

  const labelBox = nameLabelIdx >= 0 ? lines[nameLabelIdx].rect : null
  const upperIdx = genderLineIdx >= 0 ? genderLineIdx : firstBirthIdx
  const upperY = upperIdx >= 0 ? lines[upperIdx].rect.y : -1

  // Slot starts right after the "姓名" label (~2.6x labelHeight wide)
  const slotX = Math.max(
    0,
    labelBox != null ? labelBox.x + Math.max(labelBox.width * 1.12, refH * 2.4) : cardLeftX + refH * 3.4,
  )
  const slotH = refH * 1.65
  const slotY = Math.max(
    0,
    labelBox != null
      ? labelBox.y - refH * 0.38
      : upperY > 0
        ? upperY - rowStep - refH * 0.38
        : 0,
  )

  // Avoid covering the right-hand ID card portrait if Vision detected a face box
  let maxRight = imageSize.width
  for (const face of faceRects) {
    if (face.x > slotX + refH * 2) {
      maxRight = Math.min(maxRight, face.x - refH * 0.45)
    }
  }
  const maxSlotW = Math.max(refH * 2.5, maxRight - slotX)
  const fallbackW = Math.min(maxSlotW, refH * 6.2)

  const fallbackRect: PixelRect = {
    x: slotX,
    y: slotY,
    width: fallbackW,
    height: upperY > slotY ? Math.min(slotH, Math.max(refH, upperY - slotY - refH * 0.15)) : slotH,
  }

  const padX = refH * 0.45
  const padY = refH * 0.55
  const cropX = Math.max(0, slotX - padX)
  const cropY = Math.max(0, slotY - padY)
  const cropBottom =
    upperY > 0 ? Math.min(imageSize.height, upperY - 2, slotY + slotH + padY) : Math.min(imageSize.height, slotY + slotH + padY)
  const cropRoi: PixelRect = {
    x: cropX,
    y: cropY,
    width: Math.min(imageSize.width - cropX, fallbackW + refH * 2.2),
    height: Math.max(refH, cropBottom - cropY),
  }

  return { fallbackRect, cropRoi }
}

/** Converts ROI OCR lines inside `idNameSlot.cropRoi` into a `name` finding when CJK glyphs are decoded. */
export function findingFromIdNameRoi(
  roiLines: TextLine[],
  slot: IdCardNameSlot,
  settings: RedactSettings,
): Finding {
  for (const rl of roiLines) {
    const found = extractIdCardNameFinding(rl, -1, "idcard-roi-name", settings)
    if (found != null) return found
  }

  // Deterministic GB ID-card Name-slot fallback when OCR couldn't read through background texture/glare
  return {
    id: "idcard-slot-name",
    kind: "name",
    label: "姓名",
    text: "姓名区域",
    rect: slot.fallbackRect,
    lineIndex: -1,
    enabled: shouldAutoEnableKind("name", settings, false),
    source: "rule",
  }
}

/** Extends any detected address downward to cover wrapped 2nd / 3rd continuation lines. */
function collectMultilineAddressContinuations(
  lines: TextLine[],
  settings: RedactSettings,
  out: Finding[],
): void {
  const addrLineSet = new Set<number>()
  for (const f of out) {
    if (f.kind === "address" && f.lineIndex >= 0) addrLineSet.add(f.lineIndex)
  }
  if (addrLineSet.size === 0) return

  const order = lines
    .map((_, idx) => idx)
    .sort((a, b) => lines[a].rect.y - lines[b].rect.y)

  // Up to 2 wrapped continuation lines below an address line
  for (let pass = 0; pass < 2; pass++) {
    for (let p = 0; p < order.length; p++) {
      const curIdx = order[p]
      if (!addrLineSet.has(curIdx)) continue
      const cur = lines[curIdx]
      const curBottom = cur.rect.y + cur.rect.height

      for (let q = p + 1; q < order.length; q++) {
        const nextIdx = order[q]
        if (addrLineSet.has(nextIdx)) continue
        const next = lines[nextIdx]
        const vGap = next.rect.y - curBottom
        if (vGap > cur.rect.height * 1.45) break
        if (vGap < -cur.rect.height * 0.35) continue
        if (Math.abs(next.rect.x - cur.rect.x) > Math.max(cur.rect.width * 0.75, cur.rect.height * 5.5)) {
          continue
        }
        if (!isAddressContinuation(next.text)) continue

        addrLineSet.add(nextIdx)
        out.push({
          id: `addr-cont-${nextIdx}`,
          kind: "address",
          label: "地址",
          text: next.text.trim(),
          rect: estimateRect(next, 0, next.text.length),
          lineIndex: nextIdx,
          enabled: shouldAutoEnableKind("address", settings, false),
          source: "rule",
        })
      }
    }
  }
}

// Suppress only isolated, unusually small OCR fragments in the heuristic passes.
// Explicit fields, validated numbers and other deterministic rules still see every line.
function weakFragmentThreshold(lines: TextLine[]): number {
  if (lines.length < 5) return 0
  const heights = lines.map(l => l.rect.height).sort((a, b) => a - b)
  return heights[Math.floor(heights.length / 2)] * 0.85
}

function isWeakFragment(line: TextLine, threshold: number): boolean {
  return line.confidence < 0.4 && line.rect.height < threshold && line.text.trim().length <= 3
}

export function findingsFromLines(
  lines: TextLine[],
  settings: RedactSettings = DEFAULT_SETTINGS,
): Finding[] {
  const out: Finding[] = []

  // 1. Deterministic single-line rules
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
        enabled: shouldAutoEnableKind(hit.kind, settings, false),
        source: "rule",
      })
    }
  }

  // 2. Stitched horizontal row pass (handles wide-kerned split boxes like ["姓", "名：", "xxx"])
  collectStitchedRowHits(lines, settings, out)

  // 3. Cross-box horizontal & vertical label-value pairing
  collectCrossBoxHits(lines, settings, out)

  // 4. Chinese Resident ID card spatial layout pass
  collectIdCardLayoutHits(lines, settings, out)

  // 5. Native iOS NaturalLanguage NER (unlabeled names) + NSDataDetector (addresses)
  const nlpHits = scanWithSystemNlp(lines)
  const threshold = weakFragmentThreshold(lines)
  for (let i = 0; i < nlpHits.length; i++) {
    const h = nlpHits[i]
    const line = lines[h.lineIndex]
    if (isWeakFragment(line, threshold) || isDisplayNumber(line.text, h.start, h.text)) continue
    out.push({
      id: `nlp-${i}-${h.lineIndex}-${h.start}`,
      kind: h.kind,
      label: h.label,
      text: h.text,
      rect: estimateRect(line, h.start, h.end),
      lineIndex: h.lineIndex,
      enabled: shouldAutoEnableKind(h.kind, settings, false),
      source: "rule",
    })
  }

  // 6. Multi-line wrapped address continuation pass (covers 2nd/3rd address lines)
  collectMultilineAddressContinuations(lines, settings, out)

  return dedupe(out)
}

export function findingsFromFaces(
  faceRects: PixelRect[],
  settings: RedactSettings = DEFAULT_SETTINGS,
  labelPrefix = "Face",
): Finding[] {
  const autoOn = shouldAutoEnableKind("face", settings, false)
  return faceRects.map((rect, index) => ({
    id: `face-${index}`,
    kind: "face",
    label: labelPrefix,
    text: `${labelPrefix} #${index + 1}`,
    rect,
    lineIndex: -1,
    enabled: autoOn,
    source: "face",
  }))
}

/** Turns located QR / barcode observations into findings; payload is not shown (covered). */
export function findingsFromBarcodes(
  observations: BarcodeObservation[],
  settings: RedactSettings = DEFAULT_SETTINGS,
  label = "二维码",
): Finding[] {
  const autoOn = shouldAutoEnableKind("barcode", settings, false)
  return observations.map((obs, index) => ({
    id: `barcode-${index}`,
    kind: "barcode",
    label,
    text: `${label} #${index + 1}`,
    rect: obs.rect,
    lineIndex: -1,
    enabled: autoOn,
    source: "barcode",
  }))
}

/** Drops boxes that sit almost exactly on top of each other or are fully covered by an existing box. */
export function dedupe(findings: Finding[]): Finding[] {
  const kept: Finding[] = []
  for (const f of findings) {
    let duplicate = false
    for (const other of kept) {
      if (f.kind === "manual" || other.kind === "manual") continue
      const dx = Math.abs(f.rect.x - other.rect.x)
      const dy = Math.abs(f.rect.y - other.rect.y)
      const dw = Math.abs(f.rect.width - other.rect.width)
      const dh = Math.abs(f.rect.height - other.rect.height)
      if (dx < 6 && dy < 4 && dw < 12 && dh < 6) {
        if (!other.userEdited && f.enabled && !other.enabled) {
          other.enabled = true
          other.kind = f.kind
          other.label = f.label
          other.text = f.text
          other.rect = f.rect
        }
        duplicate = true
        break
      }
      // Also drop sub-boxes already >=85% covered on the same line
      if (f.lineIndex >= 0 && f.lineIndex === other.lineIndex) {
        const left = Math.max(f.rect.x, other.rect.x)
        const right = Math.min(f.rect.x + f.rect.width, other.rect.x + other.rect.width)
        const overlapW = Math.max(0, right - left)
        if (overlapW >= Math.min(f.rect.width, other.rect.width) * 0.85) {
          if (other.userEdited) {
            duplicate = true
            break
          }
          if (f.enabled && !other.enabled) {
            other.enabled = true
            other.kind = f.kind
            other.label = f.label
          }
          if (f.rect.width > other.rect.width * 1.15 || (f.enabled && f.rect.width >= other.rect.width)) {
            other.rect = f.rect
            other.text = f.text
          }
          duplicate = true
          break
        }
      }
    }
    if (!duplicate) kept.push({ ...f })
    if (kept.length >= MAX_FINDINGS) break
  }
  return kept
}

const AI_LABELS: Record<string, { kind: FindingKind; label: string; medium: boolean }> = {
  name: { kind: "name", label: "姓名", medium: false },
  personName: { kind: "name", label: "姓名", medium: false },
  address: { kind: "address", label: "地址", medium: false },
  organization: { kind: "ai", label: "机构", medium: true },
  accountHandle: { kind: "ai", label: "账号", medium: false },
  orderCode: { kind: "code", label: "单号", medium: false },
}

const ACRONYM_WATERMARK_RE = /^[A-Z]{2,6}$/

function isDisplayNumber(text: string, start: number, exact: string): boolean {
  if (!/^[\d\s.,，．'’‘¥￥$€£]+$/.test(exact) || NUMBER_LABEL_RE.test(text.slice(0, start))) return false
  const value = text.trim()
  if (/^['’‘]?\d{1,4}$/.test(value) || isYearSequence(value)) return true
  // A price on the same line must not suppress an unrelated account or order number.
  const prices = /[¥￥$€£]\s*\d[\d.,，．]*|\d+[.．]\d{1,2}(?!\d)/g
  for (const price of text.matchAll(prices)) {
    if (start >= price.index && start + exact.length <= price.index + price[0].length) return true
  }
  return false
}

/** Turns AI entities into boxes, dropping anything we cannot locate in the OCR text. */
export function findingsFromAi(
  lines: TextLine[],
  hits: AiHit[],
  settings: RedactSettings = DEFAULT_SETTINGS,
): Finding[] {
  const out: Finding[] = []
  const threshold = weakFragmentThreshold(lines)
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i]
    const exact = (hit.exactText ?? "").trim()
    if (exact.length < 2) continue
    // Drop short uppercase watermarks/logos (e.g. CHSI, PDF, VIP, APP, CET) and pure date strings
    if (ACRONYM_WATERMARK_RE.test(exact) || PURE_DATE_TEXT_RE.test(exact)) continue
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
    const line = lines[lineIndex]
    if (isWeakFragment(line, threshold) || isDisplayNumber(line.text, start, exact)) continue
    const meta = AI_LABELS[hit.category] ?? { kind: "ai" as FindingKind, label: "敏感内容", medium: true }
    // Validate AI `personName` / `name` hits so Apple Intelligence cannot misclassify UI buttons like "首页"/"公示公告"/"考试咨询"
    if (meta.kind === "name") {
      if (/[\u4e00-\u9fa5]/.test(exact)) {
        if (!isPlausibleChineseName(exact)) continue
      } else if (!/^[A-Z][a-z]{1,14}(?:\s+[A-Z][a-z.]{1,14}){1,2}$/.test(exact)) {
        continue
      }
    }
    const medium = meta.medium || (hit.confidence ?? "").toLowerCase() !== "high"
    out.push({
      id: "a" + i + "-" + lineIndex + "-" + start,
      kind: meta.kind,
      label: medium && meta.kind === "ai" ? meta.label + "?" : meta.label,
      text: exact,
      rect: estimateRect(lines[lineIndex], start, start + exact.length),
      lineIndex,
      enabled: shouldAutoEnableKind(meta.kind, settings, medium),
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
