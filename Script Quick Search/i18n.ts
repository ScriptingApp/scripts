import { Device } from "scripting"

export type Locale = "zh" | "en"

const en = {
  appName: "Script Quick Search",
  searchTitle: "Search scripts",
  searchPrompt: "Search scripts…",
  clearSearch: "Clear search",
  dragPanel: "Drag panel",
  recent: "Recent",
  clear: "Clear",
  allScripts: "All Scripts",
  loadingList: "Reading installed scripts…",
  loadFailed: "Could not read installed scripts",
  retry: "Retry",
  noMatches: "No matching scripts",
  tryAnother: "Try another keyword",
  searchHint: "Type to search scripts",
  installedCount: "{n} installed scripts",
  statusFound: "Found {n} scripts",
  statusSearch: "Type to search {n} scripts",
  updating: "Updating…",
  updateFailedCache: "Update failed, showing cache",
  allowFilesForIcons: "Allow Files access to show icons",
  allowObjCToDrag: "Allow Objective-C Runtime to drag",
  footerKeys: "↑↓ Select · ↵ Run · esc Close",
  refreshList: "Refresh script list",
  runFailed: "Could not run \"{name}\": {message}",
}

export type CopyKey = keyof typeof en

const zh: Record<CopyKey, string> = {
  appName: "脚本速搜",
  searchTitle: "搜索脚本",
  searchPrompt: "输入关键字搜索脚本…",
  clearSearch: "清空搜索",
  dragPanel: "拖动面板",
  recent: "最近使用",
  clear: "清空",
  allScripts: "全部脚本",
  loadingList: "正在读取脚本列表…",
  loadFailed: "读取脚本列表失败",
  retry: "重试",
  noMatches: "没有匹配的脚本",
  tryAnother: "换个关键字试试",
  searchHint: "输入关键字搜索脚本",
  installedCount: "已安装 {n} 个脚本",
  statusFound: "找到 {n} 个脚本",
  statusSearch: "输入关键字搜索 {n} 个脚本",
  updating: "更新中…",
  updateFailedCache: "更新失败，显示缓存",
  allowFilesForIcons: "允许文件访问可显示图标",
  allowObjCToDrag: "允许 ObjC 运行时权限可拖动",
  footerKeys: "↑↓ 选择 · ↵ 运行 · esc 关闭",
  refreshList: "刷新脚本列表",
  runFailed: "无法运行「{name}」：{message}",
}

const tables: Record<Locale, Record<CopyKey, string>> = { zh, en }

/** Chinese for zh-* tags; every other language falls back to English. */
export function resolveLocale(tag: string | null | undefined): Locale {
  return typeof tag === "string" && tag.toLowerCase().startsWith("zh") ? "zh" : "en"
}

function deviceLanguageTag(): string {
  try {
    if (typeof Device !== "undefined") {
      if (typeof Device.systemLanguageTag === "string" && Device.systemLanguageTag) return Device.systemLanguageTag
      if (typeof Device.systemLocale === "string" && Device.systemLocale) return Device.systemLocale
      if (typeof Device.systemLanguageCode === "string" && Device.systemLanguageCode) return Device.systemLanguageCode
    }
  } catch (error) {
    console.warn("[脚本速搜] 读取系统语言失败", error)
  }
  return "en"
}

export const locale: Locale = resolveLocale(deviceLanguageTag())

export function t(key: CopyKey, params?: Record<string, string | number>): string {
  const table = tables[locale] ?? tables.en
  let value = table[key] ?? tables.en[key] ?? key
  if (params) {
    for (const [name, replacement] of Object.entries(params)) {
      value = value.split(`{${name}}`).join(String(replacement))
    }
  }
  return value
}
