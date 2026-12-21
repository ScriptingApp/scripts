import { loadSettings, type LanguagePreference } from "./settings";

export type Lang = "zh" | "zh-Hant" | "en";

export type AdaptiveColor = {
  light: string;
  dark: string;
};

const EN = {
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
  sectionUnverified: "Third-party",
  unverifiedFooter:
    "Third-party scripts discovered automatically from GitHub topic scripting-script. Not reviewed by ScriptingApp — verify the source before installing.",
  loading: "Loading the registry…",
  loadFailedTitle: "Couldn't load the registry",
  loadFailedHint: "Check your network connection and try again.",
  retry: "Retry",
  noResults: "No scripts found",
  install: "Install via URL Scheme",
  installShort: "Install",
  copyLinkShort: "Copy Link",
  copyInstallResource: "Copy Install Resource",
  copyInstallScheme: "Copy Install URL Scheme",
  copied: "Copied",
  openSource: "View Source",
  urlSchemeLabel: "Installation URL Scheme",
  installResourceLabel: "Install Resource",
  installChecking: "Checking…",
  installRelease: "Release",
  installDirectory: "Directory",
  installPackage: "Package",
  installInfoSection: "Install Info",
  descriptionSection: "About this script",
  noInstallUrl: "This entry does not provide an installable URL.",
  unverifiedTitle: "Third-party script",
  unverifiedConfirm:
    "This third-party script was discovered from an external repository and has not been reviewed by ScriptingApp. Install only if you trust its source.",
  cancel: "Cancel",
  metadataSection: "Details",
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
  trustUnverifiedNote:
    "Third-party script automatically discovered from an external repository. Not reviewed by ScriptingApp. Verify the source before installing.",
  settingsTitle: "Settings",
  settingsGeneralSection: "General",
  settingsLanguage: "Language",
  langSystem: "Follow System",
  langZh: "简体中文",
  langZhHant: "繁體中文",
  langEn: "English",
  settingsAboutSection: "About",
  settingsRegistrySource: "Registry Source",
  settingsAboutFooter:
    "Script Library v{version} · Reads the unified ScriptingApp/scripts registry and installs entries through scripting:// URL schemes.",
  heroHeadline: "Find a script for every idea",
  heroSubtitle: "{count} scripts from the official registry and the community",
  statsAll: "All",
  statsOfficial: "Official",
  statsThirdParty: "Third-party",
  featuredSection: "Featured today",
  officialFooter: "Maintained and reviewed by the ScriptingApp team.",
  searchScopeHint:
    "Search titles, descriptions, authors, repositories, capabilities, permissions, and script IDs.",
  details: "View details",
} as const;

export type StringKey = keyof typeof EN;

const ZH: Record<StringKey, string> = {
  title: "脚本库",
  close: "关闭",
  done: "完成",
  refresh: "刷新",
  searchPrompt: "搜索脚本",
  todayTab: "今天",
  officialTab: "官方",
  communityTab: "社区",
  communityFallback: "Scripting 社区",
  sectionOfficial: "官方脚本",
  sectionUnverified: "第三方脚本",
  unverifiedFooter:
    "由 GitHub 主题 scripting-script 自动发现的第三方脚本。未经 ScriptingApp 官方审核，安装前请核对来源。",
  loading: "正在载入脚本索引…",
  loadFailedTitle: "无法载入脚本索引",
  loadFailedHint: "请检查网络连接后重试。",
  retry: "重试",
  noResults: "没有匹配的脚本",
  install: "通过 URL Scheme 安装",
  installShort: "安装",
  copyLinkShort: "复制链接",
  copyInstallResource: "复制安装资源",
  copyInstallScheme: "复制安装 URL Scheme",
  copied: "已复制",
  openSource: "查看源码",
  urlSchemeLabel: "安装 URL Scheme",
  installResourceLabel: "安装资源",
  installChecking: "检测中…",
  installRelease: "Release 安装",
  installDirectory: "目录安装",
  installPackage: "安装包",
  installInfoSection: "安装信息",
  descriptionSection: "关于此脚本",
  noInstallUrl: "该条目没有提供可安装的 URL。",
  unverifiedTitle: "第三方脚本",
  unverifiedConfirm:
    "该第三方脚本来自外部仓库的自动发现，尚未经过 ScriptingApp 官方审核。请确认你信任来源后再安装。",
  cancel: "取消",
  metadataSection: "详细信息",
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
  trustUnverifiedNote:
    "第三方脚本，由外部仓库自动发现，未经 ScriptingApp 官方审核。安装前请核对来源。",
  settingsTitle: "设置",
  settingsGeneralSection: "通用",
  settingsLanguage: "界面语言",
  langSystem: "跟随系统",
  langZh: "简体中文",
  langZhHant: "繁體中文",
  langEn: "English",
  settingsAboutSection: "关于",
  settingsRegistrySource: "索引来源",
  settingsAboutFooter:
    "脚本库 v{version} · 读取 ScriptingApp/scripts 统一索引，并通过 scripting:// URL Scheme 安装脚本。",
  heroHeadline: "发现好用的脚本",
  heroSubtitle: "{count} 个脚本 · 官方与社区创作",
  statsAll: "全部",
  statsOfficial: "官方",
  statsThirdParty: "第三方",
  featuredSection: "今日精选",
  officialFooter: "由 ScriptingApp 官方团队维护并审核。",
  searchScopeHint: "可搜索标题、描述、作者、仓库、能力、权限和脚本 ID。",
  details: "查看详情",
};

const TRADITIONAL_CHARACTERS: Record<string, string> = {
  脚: "腳", 库: "庫", 复: "複", 制: "製", 链: "鏈", 装: "裝",
  资: "資", 创: "創", 发: "發", 现: "現", 筛: "篩", 选: "選",
  题: "題", 审: "審", 阅: "閱", 经: "經", 过: "過", 汉: "漢",
  语: "語", 设: "設", 随: "隨", 统: "統", 简: "簡", 体: "體",
  闭: "閉", 状: "狀", 态: "態", 图: "圖", 标: "標", 类: "類",
  总: "總", 页: "頁", 员: "員", 权: "權", 许: "許",
  证: "證", 时: "時", 间: "間", 数: "數", 据: "據", 仓: "倉", 区: "區",
  载: "載", 网: "網", 络: "絡", 败: "敗", 无: "無", 试: "試",
  关: "關", 于: "於", 详: "詳", 细: "細", 级: "級", 别: "別",
  团: "團", 队: "隊", 维: "維", 护: "護", 并: "並", 阶: "階",
  处: "處", 该: "該", 条: "條", 请: "請", 对: "對", 线: "線",
  软: "軟", 读: "讀", 取: "取", 清: "清", 源: "源",
};

function toTraditional(value: string): string {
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
  ];
  let result = value;
  for (const [from, to] of phrases) result = result.split(from).join(to);
  return result.replace(/[\u3400-\u9fff]/g, (character) =>
    TRADITIONAL_CHARACTERS[character] ?? character,
  );
}

const ZH_HANT: Record<StringKey, string> = Object.keys(ZH).reduce(
  function (result, key) {
    result[key as StringKey] = toTraditional(ZH[key as StringKey]);
    return result;
  },
  {} as Record<StringKey, string>,
);

const TABLES: Record<Lang, Record<StringKey, string>> = {
  en: EN,
  zh: ZH,
  "zh-Hant": ZH_HANT,
};

const systemTag: string =
  typeof Device !== "undefined" && typeof Device.systemLanguageTag === "string"
    ? Device.systemLanguageTag
    : "en";

const normalizedSystemTag = systemTag.toLowerCase();
const systemLocale: Lang = normalizedSystemTag.startsWith("zh-hant") ||
  normalizedSystemTag.startsWith("zh-tw") ||
  normalizedSystemTag.startsWith("zh-hk") ||
  normalizedSystemTag.startsWith("zh-mo")
  ? "zh-Hant"
  : normalizedSystemTag.startsWith("zh")
    ? "zh"
    : "en";

let activePreference: LanguagePreference = loadSettings().language;

export function setLanguagePreference(pref: LanguagePreference): void {
  activePreference = pref;
}

export function currentLanguage(): Lang {
  if (
    activePreference === "zh" ||
    activePreference === "zh-Hant" ||
    activePreference === "en"
  )
    return activePreference;
  return systemLocale;
}

/** Look up a localized string; `{name}` placeholders are replaced from `params`. */
export function t(
  key: StringKey,
  params?: Record<string, string | number>,
): string {
  const loc = currentLanguage();
  let value = TABLES[loc][key] ?? EN[key] ?? key;
  if (params != null) {
    const keys = Object.keys(params);
    for (let i = 0; i < keys.length; i++) {
      const name = keys[i];
      value = value.split("{" + name + "}").join(String(params[name]));
    }
  }
  return value;
}

export function localize(
  value: Record<string, string> | string | undefined | null,
  lang: Lang,
): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (lang === "zh-Hant") {
    const hant =
      value["zh-Hant"] || value.zh || value["zh-Hans"] || value["zh-CN"] || "";
    if (hant) return hant;
  } else if (lang === "zh") {
    const zh =
      value.zh || value["zh-Hans"] || value["zh-CN"] || value["zh-Hant"] || "";
    if (zh) return zh;
  } else {
    const en = value.en || value["en-US"] || "";
    if (en) return en;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i++) {
    const candidate = value[keys[i]];
    if (typeof candidate === "string" && candidate.trim() !== "")
      return candidate;
  }
  return "";
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (isNaN(date.getTime())) return "—";
  const pad = function (value: number): string {
    return value < 10 ? "0" + String(value) : String(value);
  };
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
  );
}

export function formatSize(bytes: number | undefined): string {
  if (typeof bytes !== "number" || !isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return String(bytes) + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
}

export type TrustTone = {
  labelKey: StringKey;
  noteKey: StringKey;
  color: string;
  background: AdaptiveColor;
  symbol: string;
};

export function trustTone(trust: string): TrustTone {
  if (trust === "official") {
    return {
      labelKey: "trustOfficial",
      noteKey: "trustOfficialNote",
      color: "systemBlue",
      background: { light: "#E3F0FF", dark: "#102F4F" },
      symbol: "checkmark.seal.fill",
    };
  }
  if (trust === "community") {
    return {
      labelKey: "trustCommunity",
      noteKey: "trustUnverifiedNote",
      color: "systemTeal",
      background: { light: "#DDF7F3", dark: "#0F332F" },
      symbol: "person.2.fill",
    };
  }
  return {
    labelKey: "trustUnverified",
    noteKey: "trustUnverifiedNote",
    color: "systemOrange",
    background: { light: "#FFEBD6", dark: "#3B2A10" },
    symbol: "exclamationmark.triangle.fill",
  };
}
