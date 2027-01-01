import { loadSettings, type LanguagePreference } from "./settings"

export type Lang = "zh" | "zh-Hant" | "en"

const EN = {
  overview: "Overview",
  statistics: "Stats",
  source: "Source",
  access: "Access",
  inspect: "Script details",
  discover: "Discover",
  quickLinks: "Quick access",
  byFilter: "Browse by",
  results: "{count} results",
  listed: "{count} scripts",
  search: "Search",
  next: "Next",
  prev: "Previous",
  nav: "Navigation",
  officialBanner: "Official scripts",
  communityBanner: "Community scripts",
  communityHint: "Auto-discovered. Verify the source before installing.",
  thirdPartyHint: "Third-party script. Review the source and permissions before installing.",
  registry: "Registry",
  openGit: "Open on GitHub",
  peakRatio: "Peak share",
  increment: "New downloads",
  latestChanges: "What’s new",
  history: "Timeline",
  incompleteWeek: "Less than 7 days of tracking",
  incompleteMonth: "Less than 30 days of tracking",
  shortCommit: "Commit",
  declared: "Declared permissions",
  accessNote: "The script may also use permissions not listed here.",
  compatibility: "Compatibility & dependencies",
  accessTitle: "Permissions & capabilities",
  sourceTitle: "Source & installation",
  minOS: "Minimum OS",
  integrity: "IDs & checksums",
  files: "Files",
  sourceSize: "Source size",
  copy: "Copy",
  starCount: "Stars",
  installation: "Install method",
  installConfirm: "Install third-party script?",
  continueInstall: "Continue installation",
  fileHint: "Read and write files available to this script.",
  homeHint: "Can appear on the Scripting Home tab.",
  all: "All",
  shortStats: "Downloads",
  noData: "No data yet",
  moreInfo: "More info",
  packageLabel: "Size",
  tags: "Tags",
  combined: "All scripts",
  links: "Show links",

  recent: "Recently updated",
  newest: "Recently added",
  versionUpdates: "Version changes",
  downloads: "Peak downloads",
  weekly: "Trending · 7 days",
  monthly: "Trending · 30 days",
  totalDownloads: "Total downloads",
  rowTotal: "Total",
  rowWeek: "7d",
  rowMonth: "30d",
  rowAdded: "Added",
  rowUpdated: "Updated",
  rowVersion: "Version seen",
  currentDownloads: "Current downloads",
  featuredPeak: "Peak",
  featuredCurrent: "Current",
  lastWeek: "Last 7 days",
  lastMonth: "Last 30 days",
  trackingSince: "Tracking since",
  downloadNote:
    "GitHub counts downloads, including repeat downloads. Peak is the highest count for one package. Recent counts cover observed increases only. A dash means data is unavailable.",
  defaultOrder: "Registry order",
  filter: "Filter",
  reset: "Clear filters",
  chinese: "Chinese metadata",
  widgets: "Widgets",
  ios: "iPhone",
  ipad: "iPad",
  mac: "Mac",
  unknownPlatform: "Platform unspecified",
  hasDocs: "Has README",
  accessUpdates: "Access changes",
  unread: "Changed since last view",
  firstSeen: "First listed",
  versionDate: "Version first seen",
  observed: "Change detected",
  commitDate: "Last script commit",
  metadataDate: "Metadata changed",
  installDate: "Install method changed",
  unavailable: "Temporarily unavailable",
  undeclared: "Unspecified",
  languages: "Metadata languages",
  platforms: "Declared platforms",
  dependencies: "Dependencies",
  releaseDate: "Release published",
  readme: "Read README",
  swipeMore: "Swipe for more",
  showMore: "Show more",
  browseAll: "Browse all scripts",
  readmeFailed: "Couldn’t load this README.",
  changelog: "Changelog",
  viewCommit: "View commit",
  addedAccess: "Added",
  removedAccess: "Removed",
  authorChanged: "Author changed",
  new: "First listed",
  major: "Major update",
  minor: "Minor update",
  patch: "Patch update",
  rollback: "Version rollback",
  metadata: "Metadata or documentation",
  content: "Content changed",
  sourceHash: "Source SHA-256",
  packageHash: "Package SHA-256",
  title: "Script Library",
  close: "Close",
  done: "Done",
  refresh: "Refresh",
  searchPrompt: "Search scripts",
  todayTab: "Today",
  officialTab: "Official",
  communityTab: "Community",
  communityFallback: "Scripting Community",
  sectionOfficial: "Official",
  loading: "Loading the registry…",
  loadFailedTitle: "Couldn't load the registry",
  loadFailedHint: "Check your network connection and try again.",
  retry: "Retry",
  noResults: "No scripts found",
  install: "Install via URL Scheme",
  installShort: "Install",
  copyInstallResource: "Copy Install Resource",
  copyInstallScheme: "Copy Install URL Scheme",
  copied: "Copied",
  openSource: "View Source",
  installChecking: "Checking…",
  installRelease: "Release",
  installDirectory: "Directory",
  installPackage: "Package",
  installInfoSection: "Install Info",
  descriptionSection: "About this script",
  noInstallUrl: "This entry does not provide an installable URL.",
  unverifiedConfirm:
    "This third-party script was discovered from an external repository and has not been reviewed by ScriptingApp. Install only if you trust its source.",
  cancel: "Cancel",
  author: "Author",
  version: "Version",
  slug: "Script ID",
  repository: "Repository",
  stars: "GitHub Stars",
  license: "License",
  packageSize: "Package Size",
  capabilities: "Capabilities",
  permissions: "Permissions",
  updated: "Updated",
  trustOfficial: "Official",
  trustCommunity: "Community",
  trustUnverified: "Third-party",
  trustOfficialNote: "Published and reviewed by the ScriptingApp team.",
  settingsTitle: "Settings",
  settingsLanguage: "Language",
  langSystem: "Follow System",
  langZh: "简体中文",
  langZhHant: "繁體中文",
  langEn: "English",
  featuredSection: "Featured today",
  officialFooter: "Maintained and reviewed by the ScriptingApp team.",
  searchScopeHint:
    "Search titles, descriptions, authors, repositories, capabilities, permissions, and script IDs.",
  details: "View details",
} as const

export type StringKey = keyof typeof EN

const ZH: Record<StringKey, string> = {
  overview: "概览",
  statistics: "统计",
  source: "源码",
  access: "权限",
  inspect: "脚本详情",
  discover: "发现",
  quickLinks: "快速查看",
  byFilter: "按条件浏览",
  results: "{count} 个结果",
  listed: "{count} 个脚本",
  search: "搜索",
  next: "下一张",
  prev: "上一张",
  nav: "导航",
  officialBanner: "官方维护",
  communityBanner: "社区贡献",
  communityHint: "自动收录，安装前请核对来源。",
  thirdPartyHint: "第三方脚本未经官方审核，请核对源码和权限后再安装。",
  registry: "脚本索引",
  openGit: "在 GitHub 打开",
  peakRatio: "峰值占比",
  increment: "新增下载",
  latestChanges: "最近更新",
  history: "更新时间线",
  incompleteWeek: "跟踪时间不足 7 天",
  incompleteMonth: "跟踪时间不足 30 天",
  shortCommit: "最近提交",
  declared: "声明的权限",
  accessNote: "权限声明不代表脚本实际使用的全部权限。",
  compatibility: "兼容性与依赖",
  accessTitle: "权限与能力",
  sourceTitle: "源码与安装",
  minOS: "最低系统版本",
  integrity: "标识与校验",
  files: "文件数",
  sourceSize: "源码大小",
  copy: "复制",
  starCount: "星标",
  installation: "安装方式",
  installConfirm: "安装第三方脚本？",
  continueInstall: "继续安装",
  fileHint: "可访问脚本获准读写的文件。",
  homeHint: "可在 Scripting 首页中显示。",
  all: "全部",
  shortStats: "下载统计",
  noData: "暂无数据",
  moreInfo: "详细信息",
  packageLabel: "安装包",
  tags: "标签",
  combined: "全部脚本",
  links: "显示完整链接",

  recent: "最近更新",
  newest: "最新收录",
  versionUpdates: "版本更新",
  downloads: "单包最高下载",
  weekly: "近 7 天热门",
  monthly: "近 30 天热门",
  totalDownloads: "累计下载",
  rowTotal: "累计",
  rowWeek: "7 天",
  rowMonth: "30 天",
  rowAdded: "收录",
  rowUpdated: "更新",
  rowVersion: "版本变更",
  currentDownloads: "当前包下载",
  featuredPeak: "单包最高",
  featuredCurrent: "当前包",
  lastWeek: "近 7 天新增",
  lastMonth: "近 30 天新增",
  trackingSince: "开始跟踪",
  downloadNote:
    "按 GitHub 下载次数统计，重复下载也会计入。最高值取单个安装包的峰值，近期仅统计跟踪到的增量。横线表示暂无数据。",
  defaultOrder: "索引顺序",
  filter: "筛选",
  reset: "清除筛选",
  chinese: "中文介绍",
  widgets: "小组件",
  ios: "iPhone",
  ipad: "iPad",
  mac: "Mac",
  unknownPlatform: "平台未声明",
  hasDocs: "有使用说明",
  accessUpdates: "权限与能力变更",
  unread: "上次查看后有更新",
  firstSeen: "首次收录",
  versionDate: "发现版本变更",
  observed: "扫描发现变更",
  commitDate: "脚本最近提交",
  metadataDate: "资料变更",
  installDate: "安装方式变更",
  unavailable: "暂不可用",
  undeclared: "未声明",
  languages: "资料语言",
  platforms: "支持平台",
  dependencies: "依赖项",
  releaseDate: "发布于",
  readme: "使用说明",
  swipeMore: "横滑查看更多",
  showMore: "显示更多",
  browseAll: "浏览全部脚本",
  readmeFailed: "暂时无法加载使用说明。",
  changelog: "更新日志",
  viewCommit: "查看提交",
  addedAccess: "新增",
  removedAccess: "移除",
  authorChanged: "作者已变更",
  new: "首次收录",
  major: "主版本更新",
  minor: "次版本更新",
  patch: "补丁更新",
  rollback: "版本回退",
  metadata: "资料或文档变更",
  content: "内容变更",
  sourceHash: "源码 SHA-256",
  packageHash: "安装包 SHA-256",
  title: "脚本库",
  close: "关闭",
  done: "完成",
  refresh: "刷新",
  searchPrompt: "搜索脚本",
  todayTab: "今日",
  officialTab: "官方",
  communityTab: "社区",
  communityFallback: "Scripting 社区",
  sectionOfficial: "官方脚本",
  loading: "正在载入脚本索引…",
  loadFailedTitle: "无法载入脚本索引",
  loadFailedHint: "请检查网络连接后重试。",
  retry: "重试",
  noResults: "没有匹配的脚本",
  install: "通过 URL Scheme 安装",
  installShort: "安装",
  copyInstallResource: "复制安装资源",
  copyInstallScheme: "复制安装 URL Scheme",
  copied: "已复制",
  openSource: "查看源码",
  installChecking: "检测中…",
  installRelease: "Release 安装",
  installDirectory: "目录安装",
  installPackage: "安装包",
  installInfoSection: "安装信息",
  descriptionSection: "关于此脚本",
  noInstallUrl: "该条目没有提供可安装的 URL。",
  unverifiedConfirm:
    "该第三方脚本来自外部仓库的自动发现，尚未经过 ScriptingApp 官方审核。请确认你信任来源后再安装。",
  cancel: "取消",
  author: "作者",
  version: "版本",
  slug: "脚本 ID",
  repository: "仓库",
  stars: "GitHub 星标",
  license: "许可证",
  packageSize: "安装包大小",
  capabilities: "能力",
  permissions: "权限",
  updated: "更新时间",
  trustOfficial: "官方",
  trustCommunity: "社区",
  trustUnverified: "第三方",
  trustOfficialNote: "由 ScriptingApp 官方仓库发布并审核。",
  settingsTitle: "设置",
  settingsLanguage: "界面语言",
  langSystem: "跟随系统",
  langZh: "简体中文",
  langZhHant: "繁體中文",
  langEn: "English",
  featuredSection: "今日精选",
  officialFooter: "由 ScriptingApp 官方团队维护并审核。",
  searchScopeHint: "可搜索标题、描述、作者、仓库、能力、权限和脚本 ID。",
  details: "查看详情",
}

const TRADITIONAL_CHARACTERS: Record<string, string> = {
  组: "組",
  键: "鍵",
  盘: "盤",
  译: "譯",
  动: "動",
  实: "實",
  摄: "攝",
  录: "錄",
  识: "識",
  麦: "麥",
  风: "風",
  话: "話",
  码: "碼",
  览: "覽",
  脚: "腳",
  库: "庫",
  复: "複",
  制: "製",
  链: "鏈",
  装: "裝",
  资: "資",
  创: "創",
  发: "發",
  现: "現",
  筛: "篩",
  选: "選",
  题: "題",
  审: "審",
  阅: "閱",
  经: "經",
  过: "過",
  汉: "漢",
  语: "語",
  设: "設",
  随: "隨",
  统: "統",
  简: "簡",
  体: "體",
  闭: "閉",
  状: "狀",
  态: "態",
  图: "圖",
  标: "標",
  类: "類",
  总: "總",
  页: "頁",
  员: "員",
  权: "權",
  许: "許",
  证: "證",
  时: "時",
  间: "間",
  数: "數",
  据: "據",
  仓: "倉",
  区: "區",
  载: "載",
  网: "網",
  络: "絡",
  败: "敗",
  无: "無",
  试: "試",
  关: "關",
  于: "於",
  详: "詳",
  细: "細",
  级: "級",
  别: "別",
  团: "團",
  队: "隊",
  维: "維",
  护: "護",
  并: "並",
  阶: "階",
  处: "處",
  该: "該",
  条: "條",
  请: "請",
  对: "對",
  线: "線",
  软: "軟",
  读: "讀",
  取: "取",
  清: "清",
  源: "源",
}

export function toTraditional(value: string): string {
  const phrases: Array<[string, string]> = [
    ["搜索", "搜尋"],
    ["脚本库", "腳本庫"],
    ["第三方脚本", "第三方腳本"],
    ["安装资源", "安裝資源"],
    ["检测中", "偵測中"],
    ["目录安装", "目錄安裝"],
    ["安装 URL Scheme", "安裝 URL Scheme"],
    ["复制链接", "複製連結"],
    ["查看源码", "查看原始碼"],
    ["界面语言", "介面語言"],
    ["跟随系统", "跟隨系統"],
    ["更新时间", "更新時間"],
    ["安装前请核对来源", "安裝前請核對來源"],
    ["官方团队维护并审核", "官方團隊維護並審核"],
    ["官方仓库发布并审核", "官方倉庫發布並審核"],
    ["社区", "社區"],
  ]
  let result = value
  for (const [from, to] of phrases) result = result.split(from).join(to)
  return result.replace(/[\u3400-\u9fff]/g, (character) => TRADITIONAL_CHARACTERS[character] ?? character)
}

const ZH_HANT: Record<StringKey, string> = Object.keys(ZH).reduce(
  function (result, key) {
    result[key as StringKey] = toTraditional(ZH[key as StringKey])
    return result
  },
  {} as Record<StringKey, string>,
)

Object.assign(ZH_HANT, {
  overview: "概覽",
  statistics: "統計",
  source: "原始碼",
  access: "權限",
  inspect: "腳本詳情",
  discover: "探索",
  quickLinks: "快速檢視",
  byFilter: "依條件瀏覽",
  results: "{count} 個結果",
  listed: "{count} 個腳本",
  search: "搜尋",
  next: "下一張",
  prev: "上一張",
  nav: "導覽",
  officialBanner: "官方維護",
  communityBanner: "社群貢獻",
  communityHint: "自動收錄，安裝前請核對來源。",
  thirdPartyHint: "第三方腳本未經官方審核，請先核對原始碼與權限。",
  registry: "腳本索引",
  loadFailedHint: "請檢查網路連線後重試。",
  openGit: "在 GitHub 開啟",
  peakRatio: "峰值佔比",
  increment: "新增下載",
  latestChanges: "最近更新",
  history: "更新時間線",
  incompleteWeek: "追蹤時間不足 7 天",
  incompleteMonth: "追蹤時間不足 30 天",
  shortCommit: "最近提交",
  declared: "宣告的權限",
  accessNote: "權限宣告不代表腳本實際使用的全部權限。",
  compatibility: "相容性與相依項目",
  accessTitle: "權限與功能",
  sourceTitle: "原始碼與安裝",
  minOS: "最低系統版本",
  integrity: "識別碼與校驗",
  files: "檔案數",
  sourceSize: "原始碼大小",
  copy: "複製",
  starCount: "星號",
  installation: "安裝方式",
  installConfirm: "安裝第三方腳本？",
  continueInstall: "繼續安裝",
  fileHint: "可存取腳本獲准讀寫的檔案。",
  homeHint: "可在 Scripting 首頁顯示。",
  all: "全部",
  shortStats: "下載統計",
  noData: "暫無資料",
  moreInfo: "詳細資訊",
  packageLabel: "安裝包",
  tags: "標籤",
  combined: "全部腳本",
  links: "顯示完整連結",

  recent: "最近更新",
  newest: "最新收錄",
  versionUpdates: "版本更新",
  downloads: "單包最高下載",
  weekly: "近 7 天熱門",
  monthly: "近 30 天熱門",
  totalDownloads: "累計下載",
  rowTotal: "累計",
  rowWeek: "7 天",
  rowMonth: "30 天",
  rowAdded: "收錄",
  rowUpdated: "更新",
  rowVersion: "版本變更",
  currentDownloads: "目前套件下載",
  featuredPeak: "單包最高",
  featuredCurrent: "目前套件",
  lastWeek: "近 7 天新增",
  lastMonth: "近 30 天新增",
  trackingSince: "開始追蹤",
  downloadNote:
    "依 GitHub 下載次數統計，重複下載也會計入。最高值取單一安裝套件的峰值，近期僅統計追蹤到的增量。橫線表示暫無資料。",
  defaultOrder: "索引順序",
  filter: "篩選",
  reset: "清除篩選",
  chinese: "中文介紹",
  widgets: "小工具",
  ios: "iPhone",
  ipad: "iPad",
  mac: "Mac",
  unknownPlatform: "平台未聲明",
  hasDocs: "有使用說明",
  accessUpdates: "權限與功能變更",
  unread: "上次查看後有更新",
  firstSeen: "首次收錄",
  versionDate: "發現版本變更",
  observed: "掃描發現變更",
  commitDate: "腳本最近提交",
  metadataDate: "資料變更",
  installDate: "安裝方式變更",
  unavailable: "暫時無法使用",
  undeclared: "未聲明",
  languages: "資料語言",
  platforms: "支援平台",
  dependencies: "相依項目",
  releaseDate: "發佈於",
  readme: "使用說明",
  swipeMore: "橫向滑動查看更多",
  showMore: "顯示更多",
  browseAll: "瀏覽全部腳本",
  readmeFailed: "暫時無法載入使用說明。",
  changelog: "更新日誌",
  viewCommit: "檢視提交",
  addedAccess: "新增",
  removedAccess: "移除",
  authorChanged: "作者已變更",
  new: "首次收錄",
  major: "主版本更新",
  minor: "次版本更新",
  patch: "修補更新",
  rollback: "版本回退",
  metadata: "資料或文件變更",
  content: "內容變更",
  sourceHash: "原始碼 SHA-256",
  packageHash: "安裝包 SHA-256",
})

const TABLES: Record<Lang, Record<StringKey, string>> = {
  en: EN,
  zh: ZH,
  "zh-Hant": ZH_HANT,
}

const systemTag: string =
  typeof Device !== "undefined" && typeof Device.systemLanguageTag === "string"
    ? Device.systemLanguageTag
    : "en"

const normalizedSystemTag = systemTag.toLowerCase()
const systemLocale: Lang =
  normalizedSystemTag.startsWith("zh-hant") ||
  normalizedSystemTag.startsWith("zh-tw") ||
  normalizedSystemTag.startsWith("zh-hk") ||
  normalizedSystemTag.startsWith("zh-mo")
    ? "zh-Hant"
    : normalizedSystemTag.startsWith("zh")
      ? "zh"
      : "en"

let activePreference: LanguagePreference = loadSettings().language

export function setLanguagePreference(pref: LanguagePreference): void {
  activePreference = pref
}

export function currentLanguage(): Lang {
  if (activePreference === "zh" || activePreference === "zh-Hant" || activePreference === "en")
    return activePreference
  return systemLocale
}

/** Look up a localized string; `{name}` placeholders are replaced from `params`. */
export function t(key: StringKey, params?: Record<string, string | number>): string {
  const loc = currentLanguage()
  let value = TABLES[loc][key] ?? EN[key] ?? key
  if (params != null) {
    const keys = Object.keys(params)
    for (let i = 0; i < keys.length; i++) {
      const name = keys[i]
      value = value.split("{" + name + "}").join(String(params[name]))
    }
  }
  return value
}

export function localize(value: Record<string, string> | string | undefined | null, lang: Lang): string {
  if (value == null) return ""
  if (typeof value === "string") return value
  if (lang === "zh-Hant") {
    const hant = value["zh-Hant"] || value.zh || value["zh-Hans"] || value["zh-CN"] || ""
    if (hant) return hant
  } else if (lang === "zh") {
    const zh = value.zh || value["zh-Hans"] || value["zh-CN"] || value["zh-Hant"] || ""
    if (zh) return zh
  } else {
    const en = value.en || value["en-US"] || ""
    if (en) return en
  }
  const keys = Object.keys(value)
  for (let i = 0; i < keys.length; i++) {
    const candidate = value[keys[i]]
    if (typeof candidate === "string" && candidate.trim() !== "") return candidate
  }
  return ""
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return "—"
  const date = new Date(iso)
  if (isNaN(date.getTime())) return "—"
  const pad = function (value: number): string {
    return value < 10 ? "0" + String(value) : String(value)
  }
  return (
    String(date.getFullYear()) +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    " " +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  )
}

export function formatSize(bytes: number | undefined): string {
  if (typeof bytes !== "number" || !isFinite(bytes) || bytes <= 0) return ""
  if (bytes < 1024) return String(bytes) + " B"
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB"
  return (bytes / 1024 / 1024).toFixed(1) + " MB"
}

const trustLabels = {
  official: { labelKey: "trustOfficial", symbol: "checkmark.seal.fill" },
  community: { labelKey: "trustCommunity", symbol: "person.2.fill" },
  unverified: { labelKey: "trustUnverified", symbol: "exclamationmark.triangle.fill" },
} as const
export function trustTone(trust: string) {
  return trust === "official" || trust === "community" ? trustLabels[trust] : trustLabels.unverified
}
