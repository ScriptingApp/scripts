/** Minimal i18n: zh when the system language is Chinese, English for everything else. */

type Table = Record<string, string>

const zh: Table = {
  app_name: "隐码",
  style_mosaic: "马赛克",
  style_solid: "纯色",
  style_blur: "模糊",
  kind_phone: "手机号 / 电话",
  kind_idCard: "身份证号",
  kind_bankCard: "银行卡号",
  kind_email: "邮箱",
  kind_url: "网址",
  kind_ip: "IP 地址",
  kind_code: "长数字 / 单号",
  kind_plate: "可能是车牌",
  kind_otp: "验证码",
  kind_secret: "密码",
  kind_name: "姓名",
  kind_address: "地址",
  kind_ai: "AI 补充",
  empty_title: "还没有图片",
  empty_hint: "从相册选一张，或直接粘贴剪贴板里的图",
  pick_photo: "选照片",
  paste: "粘贴",
  status_loading: "载入最新截图…",
  status_recognizing: "识别中…",
  status_original: "原图",
  status_ai_scanning: "AI 扫描中…",
  status_ai_added: "AI 补充 {n} 处",
  status_count: "已遮 {on} / {total}",
  no_screenshot: "相册里没有截图，换一张吧",
  recognize_failed: "识别失败：{msg}",
  clipboard_empty: "剪贴板里没有图片",
  nothing_selected: "没有选中要遮的内容",
  generate_failed: "生成失败：{msg}",
  saved: "已存到相册",
  save_failed: "保存失败",
  share_cancelled: "已取消分享",
  change_photo: "换一张",
  checklist: "逐项检查",
  check_summary: "{on} 处已遮 · 共 {total} 项",
  check_hint: "点一下图上的色块也能单独关掉它。",
  check_section: "隐私类别",
  check_none: "没有识别到需要遮挡的内容。",
  cover_all: "全部遮住",
  uncover_all: "全部取消",
  style_label: "样式",
  color_label: "颜色",
  custom: "自定义",
  export: "导出",
  export_title: "导出",
  export_meta: "PNG · 已去掉位置与设备信息 · {n} 处遮盖",
  generating: "正在生成…",
  risky_hint: "马赛克和模糊有被还原的可能，重要信息建议改用纯色",
  save_photos: "存到相册",
  share: "分享",
  count_none: "无遮盖",
  group_sub: "{on} / {total} 处",
}

const en: Table = {
  app_name: "Redact",
  style_mosaic: "Mosaic",
  style_solid: "Solid",
  style_blur: "Blur",
  kind_phone: "Phone",
  kind_idCard: "ID number",
  kind_bankCard: "Bank card",
  kind_email: "Email",
  kind_url: "URL",
  kind_ip: "IP address",
  kind_code: "Long number",
  kind_plate: "Possible plate",
  kind_otp: "Code",
  kind_secret: "Password",
  kind_name: "Name",
  kind_address: "Address",
  kind_ai: "AI found",
  empty_title: "No image yet",
  empty_hint: "Pick one from Photos, or paste from the clipboard",
  pick_photo: "Photos",
  paste: "Paste",
  status_loading: "Loading latest screenshot…",
  status_recognizing: "Recognizing…",
  status_original: "Original",
  status_ai_scanning: "AI scanning…",
  status_ai_added: "AI added {n}",
  status_count: "{on} / {total} covered",
  no_screenshot: "No screenshot in Photos. Pick one instead.",
  recognize_failed: "Recognition failed: {msg}",
  clipboard_empty: "No image on the clipboard",
  nothing_selected: "Nothing selected to cover",
  generate_failed: "Generation failed: {msg}",
  saved: "Saved to Photos",
  save_failed: "Save failed",
  share_cancelled: "Share cancelled",
  change_photo: "Change",
  checklist: "Review",
  check_summary: "{on} covered · {total} total",
  check_hint: "Tap a block on the image to turn it off.",
  check_section: "Privacy categories",
  check_none: "Nothing found to cover.",
  cover_all: "Cover all",
  uncover_all: "Uncover all",
  style_label: "Style",
  color_label: "Color",
  custom: "Custom",
  export: "Export",
  export_title: "Export",
  export_meta: "PNG · Location & device info removed · {n} items",
  generating: "Generating…",
  risky_hint: "Mosaic and blur may be reversible. Use solid color for critical info.",
  save_photos: "Save to Photos",
  share: "Share",
  count_none: "Nothing covered",
  group_sub: "{on} / {total}",
}

const tag: string =
  typeof Device !== "undefined" && typeof Device.systemLanguageTag === "string" ? Device.systemLanguageTag : "en"

export const locale: "zh" | "en" = tag.toLowerCase().startsWith("zh") ? "zh" : "en"

/** Look up a localized string; `{name}` placeholders are replaced from `params`. */
export function t(key: string, params?: Record<string, string | number>): string {
  let s = strings[locale][key] ?? en[key] ?? key
  if (params != null) {
    for (const k of Object.keys(params)) {
      s = s.split("{" + k + "}").join(String(params[k]))
    }
  }
  return s
}

const strings: Record<"zh" | "en", Table> = { zh, en }
