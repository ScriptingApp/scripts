import type { FindingKind, RuleHit } from "./types"

const CN_ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
const CN_ID_CHECK = "10X98765432"
const CN_PROVINCES = [
  "11", "12", "13", "14", "15", "21", "22", "23", "31", "32", "33", "34", "35", "36", "37",
  "41", "42", "43", "44", "45", "46", "50", "51", "52", "53", "54", "61", "62", "63", "64",
  "65", "71", "81", "82",
]

/** GB 11643-1999 checksum + province prefix + a plausible birth date. */
export function cnIdOk(raw: string): boolean {
  const s = raw.toUpperCase().replace(/[^0-9X]/g, "")
  if (s.length !== 18) return false
  if (!/^\d{17}[\dX]$/.test(s)) return false
  if (CN_PROVINCES.indexOf(s.slice(0, 2)) < 0) return false
  const year = Number(s.slice(6, 10))
  const month = Number(s.slice(10, 12))
  const day = Number(s.slice(12, 14))
  if (!(year >= 1900 && year <= 2035) || !(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return false
  let sum = 0
  for (let i = 0; i < 17; i++) sum += Number(s[i]) * CN_ID_WEIGHTS[i]
  return s[17] === CN_ID_CHECK[sum % 11]
}

/** Luhn over 16–19 digits (spaces and dashes allowed). */
export function luhnOk(raw: string): boolean {
  const digits: number[] = []
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i)
    if (c >= 48 && c <= 57) digits.push(c - 48)
  }
  if (digits.length < 16 || digits.length > 19) return false
  let sum = 0
  let odd = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits[i]
    if (odd) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    odd = !odd
  }
  return sum % 10 === 0
}

interface ScanOptions {
  group?: number
  priority: number
  validate?: (value: string) => boolean
}

function addHits(
  out: RuleHit[],
  line: string,
  re: RegExp,
  kind: FindingKind,
  label: string,
  options: ScanOptions,
) {
  const group = options.group ?? 0
  re.lastIndex = 0
  let guard = 0
  while (guard++ < 200) {
    const m = re.exec(line)
    if (m == null) break
    const value = m[group]
    if (value == null || value.length === 0) {
      if (re.lastIndex === m.index) re.lastIndex++
      continue
    }
    if (options.validate != null && !options.validate(value)) continue
    const local = m[0].indexOf(value)
    const start = m.index + (local < 0 ? 0 : local)
    out.push({ kind, label, start, end: start + value.length, text: value, priority: options.priority })
  }
}

/**
 * Deterministic rules over a single OCR line. Offsets are UTF-16 into the raw line,
 * so mapping back to a box only needs character widths.
 */
export function matchRules(line: string): RuleHit[] {
  const hits: RuleHit[] = []
  const text = line
  if (text.length < 2) return hits

  // 身份证：18 位，校验通过；校验不通过时降级成普通长数字串。
  addHits(hits, text, /\b\d{17}[\dXx]\b/g, "idCard", "身份证", { priority: 95, validate: cnIdOk })

  // 银行卡：16–19 位、允许空格/短横分隔，Luhn 通过。
  addHits(hits, text, /(?<!\d)\d(?:[ -]?\d){15,18}(?!\d)/g, "bankCard", "银行卡", {
    priority: 90,
    validate: luhnOk,
  })

  // 邮箱 / 网址 / IPv4
  addHits(hits, text, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "email", "邮箱", { priority: 92 })
  addHits(hits, text, /https?:\/\/[^\s\u3000-\u9fff]+/g, "url", "网址", { priority: 85 })
  addHits(hits, text, /(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?!\d)/g, "ip", "IP 地址", {
    priority: 82,
    validate: value => value.split(".").every(part => Number(part) <= 255),
  })

  // 手机号：大陆 1[3-9] 开头，允许空格或短横分隔。
  addHits(hits, text, /(?:\+?86[-\s]?)?1[3-9]\d(?:[-\s]?\d{4}){2}(?!\d)/g, "phone", "手机号", {
    priority: 86,
  })
  // 座机：区号 + 号码，可带分机；两侧不能再接数字，否则会把长单号切碎
  addHits(hits, text, /(?<!\d)0\d{2,3}[-\s]?\d{7,8}(?:[-\s]?\d{1,4})?(?!\d)/g, "phone", "电话", {
    priority: 78,
  })

  // 车牌（含新能源 6 位）
  addHits(
    hits,
    text,
    /[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-Z][A-Z0-9]{5,6}/g,
    "plate",
    "车牌",
    { priority: 70 },
  )

  // 验证码 / 密码
  addHits(hits, text, /(?:验证码|校验码|动态码|确认码|code)[^\d]{0,8}(\d{4,8})(?!\d)/gi, "otp", "验证码", {
    group: 1,
    priority: 88,
  })
  addHits(hits, text, /(?:密码|口令|password|passwd)\s*[:：]?\s*(\S{4,32})/gi, "secret", "密码", {
    group: 1,
    priority: 93,
  })

  // 姓名 / 地址这类带标签的键值对
  addHits(hits, text, /(?:姓名|收件人|联系人|收货人|户名)\s*[:：]\s*([\u4e00-\u9fa5·]{2,6})/g, "name", "姓名", {
    group: 1,
    priority: 76,
  })
  addHits(
    hits,
    text,
    /(?:收货地址|地址|住址)\s*[:：]\s*([^\n]{4,48})/g,
    "address",
    "地址",
    { group: 1, priority: 74 },
  )

  // 兜底：连续 8 位以上的数字（订单号、单号、卡号的一部分……），
  // 允许中间带空格/短横，这样 Luhn 不通过的 16 位卡号也能被覆盖。
  addHits(hits, text, /(?<!\d)\d(?:[ -]?\d){7,}(?!\d)/g, "code", "长数字", {
    priority: 20,
    validate: value => !/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(value),
  })

  return resolveOverlaps(hits)
}

/** Higher priority wins; equal priority keeps the earlier, longer hit. */
function resolveOverlaps(hits: RuleHit[]): RuleHit[] {
  const sorted = hits.slice().sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority
    if (a.start !== b.start) return a.start - b.start
    return b.end - b.start - (a.end - a.start)
  })
  const kept: RuleHit[] = []
  for (const hit of sorted) {
    let clash = false
    for (const other of kept) {
      if (hit.start < other.end && other.start < hit.end) {
        clash = true
        break
      }
    }
    if (!clash) kept.push(hit)
  }
  kept.sort((a, b) => a.start - b.start)
  return kept
}
