import { currentLanguage, t, toTraditional, type Lang } from "./i18n"

type TagInfo = {
  label: string
  symbol: string
}

type LabelEntry = {
  zh: string
  en: string
  symbol: string
}

const CAPABILITIES: Record<string, LabelEntry> = {
  alarm_live_activity: { zh: "闹钟实时活动", en: "Alarm Live Activity", symbol: "alarm.fill" },
  widget: { zh: "小组件", en: "Widget", symbol: "square.grid.2x2.fill" },
  app_intents: { zh: "App Intents", en: "App Intents", symbol: "wand.and.stars" },
  intent: { zh: "快捷指令", en: "Shortcuts", symbol: "square.and.arrow.up" },
  home_screen: { zh: "主屏", en: "Home Screen", symbol: "house.fill" },
  keyboard: { zh: "键盘", en: "Keyboard", symbol: "keyboard.fill" },
  live_activity: { zh: "实时活动", en: "Live Activity", symbol: "waveform.path.ecg" },
  notification: { zh: "通知", en: "Notification", symbol: "bell.fill" },
  assistant_tool: { zh: "助手工具", en: "Assistant Tool", symbol: "wrench.and.screwdriver.fill" },
  translation_ui_provider: { zh: "翻译界面", en: "Translation UI", symbol: "translate" },
  spotlight: { zh: "Spotlight", en: "Spotlight", symbol: "magnifyingglass" },
  control_widget: { zh: "控制中心", en: "Control Center", symbol: "switch.2" },
  camera_control: { zh: "相机控制", en: "Camera Control", symbol: "camera.fill" },
  browser_script: { zh: "浏览器脚本", en: "Browser Script", symbol: "safari.fill" },
  agent_provider_middleware: {
    zh: "Agent 中间件",
    en: "Agent Middleware",
    symbol: "point.3.filled.connected.trianglepath.dotted",
  },
}

const PERMISSIONS: Record<string, LabelEntry> = {
  cRuntime: { zh: "C 运行时", en: "C Runtime", symbol: "cpu" },
  clipboard: { zh: "剪贴板", en: "Clipboard", symbol: "doc.on.clipboard" },
  fileSystem: { zh: "文件系统", en: "File System", symbol: "folder.fill" },
  cloudSharedData: { zh: "iCloud 共享数据", en: "iCloud Shared Data", symbol: "icloud.fill" },
  vpn: { zh: "VPN", en: "VPN", symbol: "network.badge.shield.half.filled" },
  localDevVPN: { zh: "本地开发 VPN", en: "Local Dev VPN", symbol: "network" },
  pythonExecution: {
    zh: "Python 执行",
    en: "Python Execution",
    symbol: "chevron.left.forwardslash.chevron.right",
  },
  location: { zh: "位置", en: "Location", symbol: "location.fill" },
  shellExecution: { zh: "Shell 执行", en: "Shell Execution", symbol: "terminal.fill" },
  objcRuntime: { zh: "Objective-C 运行时", en: "Objective-C Runtime", symbol: "cpu" },
  bluetooth: { zh: "蓝牙", en: "Bluetooth", symbol: "dot.radiowaves.left.and.right" },
  microphone: { zh: "麦克风", en: "Microphone", symbol: "mic.fill" },
  camera: { zh: "相机", en: "Camera", symbol: "camera.fill" },
  network: { zh: "网络", en: "Network", symbol: "wifi" },
  notifications: { zh: "通知", en: "Notifications", symbol: "bell.fill" },
  calendar: { zh: "日历", en: "Calendar", symbol: "calendar" },
  reminders: { zh: "提醒事项", en: "Reminders", symbol: "checklist" },
  photos: { zh: "照片", en: "Photos", symbol: "photo.fill" },
  contacts: { zh: "通讯录", en: "Contacts", symbol: "person.crop.circle.fill" },
  health: { zh: "健康", en: "Health", symbol: "heart.fill" },
  speechRecognition: { zh: "语音识别", en: "Speech Recognition", symbol: "waveform" },
  audioEngine: { zh: "音频引擎", en: "Audio Engine", symbol: "speaker.wave.2.fill" },
  keychain: { zh: "钥匙串", en: "Keychain", symbol: "key.fill" },
  translation: { zh: "翻译", en: "Translation", symbol: "translate" },
}

function resolve(map: Record<string, LabelEntry>, id: string, lang: Lang, fallbackSymbol: string): TagInfo {
  const entry = map[id]
  if (!entry) return { label: id, symbol: fallbackSymbol }
  return {
    label: lang === "en" ? entry.en : lang === "zh-Hant" ? toTraditional(entry.zh) : entry.zh,
    symbol: entry.symbol,
  }
}

export function capabilityInfo(id: string, lang: Lang): TagInfo {
  return resolve(CAPABILITIES, id, lang, "puzzlepiece.extension.fill")
}

export function permissionInfo(id: string, lang: Lang): TagInfo {
  return resolve(PERMISSIONS, id, lang, "lock.shield.fill")
}

export function accessSummary(entry: import("./registry").RegistryEntry): string {
  const changes = entry.accessChanges
  if (!changes) return ""
  const lang = currentLanguage()
  const lines: string[] = []
  for (const side of ["Added", "Removed"] as const) {
    const label = t(side === "Added" ? "addedAccess" : "removedAccess")
    const permissions = changes[`permissions${side}`]?.map((id) => permissionInfo(id, lang).label)
    const capabilities = changes[`capabilities${side}`]?.map((id) => capabilityInfo(id, lang).label)
    if (permissions?.length) lines.push(label + " · " + t("permissions") + " · " + permissions.join(", "))
    if (capabilities?.length) lines.push(label + " · " + t("capabilities") + " · " + capabilities.join(", "))
  }
  return lines.join("\n")
}
