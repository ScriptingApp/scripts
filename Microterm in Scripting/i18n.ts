// Minimal zh/en localization for the script UI, picked from the device language
// (Device.systemLanguageCode, e.g. "zh" / "en"; anything non-Chinese falls back to English).

export type Lang = "zh" | "en"

function detectLang(): Lang {
  try {
    const raw = String((Device as any).systemLanguageCode || (Device as any).systemLanguageTag || "")
    if (/^zh/i.test(raw)) return "zh"
  } catch (_) {}
  return "en"
}

export const LANG: Lang = detectLang()

interface Entry {
  zh: string
  en: string
}

const STRINGS: Record<string, Entry> = {
  done: { zh: "完成", en: "Done" },

  // Config UI
  sectionSandbox: { zh: "沙盒", en: "Sandbox" },
  sandboxFooter: {
    zh: "全屏终端右上角的向下箭头只隐藏界面。关闭本页后沙盒与后台服务继续运行，再次点击脚本可回到这里。",
    en: "The down arrow in the full-screen terminal only hides the UI. After closing this page the sandbox and the background service keep running; tap the script again to come back here.",
  },
  vmLabel: { zh: "虚拟机", en: "Virtual machine" },
  openTerminal: { zh: "打开终端", en: "Open terminal" },
  browseWorkspace: { zh: "浏览 /workspace 文件", en: "Browse /workspace files" },
  stopSandbox: { zh: "停止沙盒并退出", en: "Stop sandbox and exit" },
  sectionSkill: { zh: "Scripting Agent 技能", en: "Scripting Agent skill" },
  skillFooter: {
    zh: "添加后可让 Scripting Agent 在本地 AArch64 Debian 沙盒里执行命令、读写 /workspace，无需再安装第二个脚本。若 Agent 里没看到该技能，请在 Agent 技能设置中启用它。",
    en: "Adds a skill so Scripting Agent can run commands and read/write /workspace in the local AArch64 Debian sandbox, without installing a second script. If Agent does not list the skill, enable it in the Agent skill settings.",
  },
  skillLabel: { zh: "技能", en: "Skill" },
  addSkill: { zh: "添加到 Scripting Agent", en: "Add to Scripting Agent" },
  removeSkill: { zh: "移除技能", en: "Remove skill" },

  // Busy labels (shown while an action runs)
  busyOpenTerminal: { zh: "启动终端", en: "Opening terminal" },
  busySyncFiles: { zh: "同步文件", en: "Syncing files" },
  busyStopSandbox: { zh: "停止沙盒", en: "Stopping sandbox" },
  busyAddSkill: { zh: "添加技能", en: "Adding skill" },
  busyRemoveSkill: { zh: "移除技能", en: "Removing skill" },

  // VM state
  sectionNetwork: { zh: "网络", en: "Network" },
  fakeIPLabel: { zh: "Fake-IP 兼容", en: "Fake-IP compatibility" },
  fakeIPFooter: {
    zh: "默认开启。允许沙盒使用 VPN 分配的临时地址。请仅在信任该 VPN 时使用。更改在下次启动沙盒时生效。",
    en: "On by default. Allows temporary addresses assigned by your VPN. Use only with a trusted VPN. Changes take effect the next time you start the sandbox.",
  },
  fakeIPError: { zh: "无法保存网络设置", en: "Could not save network settings" },
  vmStopped: { zh: "未启动", en: "Not started" },
  vmStarting: { zh: "启动中…", en: "Starting…" },
  vmReady: { zh: "已就绪", en: "Ready" },
  vmBootTimeout: { zh: "启动超时", en: "Boot timed out" },
  vmServiceStarted: { zh: "服务已启动", en: "Service started" },
  vmStartingService: { zh: "启动服务…", en: "Starting service…" },
  vmStoppedAfter: { zh: "已停止", en: "Stopped" },

  // Skill state
  skillChecking: { zh: "检测中…", en: "Checking…" },
  skillStateNone: { zh: "未添加", en: "Not added" },
  skillStateInstalled: { zh: "已安装（可更新）", en: "Installed (can update)" },
  skillStateInstalledRename: { zh: "已安装（可更新为「{name}」）", en: "Installed (can update to \"{name}\")" },
  skillStatePackage: { zh: "已存在同名技能包", en: "A skill package with this name exists" },
  skillStateUnauthorized: { zh: "未授权（添加时会请求）", en: "Not authorized (asked when adding)" },
  skillStateUnavailable: { zh: "当前环境不可用", en: "Not available here" },

  // Skill actions
  skillUpToDate: { zh: "技能已是最新", en: "Skill is already up to date" },
  skillUpdated: { zh: "已更新技能「{name}」", en: "Updated skill \"{name}\"" },
  skillUpdatedRenamed: { zh: "已更新技能（并改名为「{name}」）", en: "Updated the skill and renamed it to \"{name}\"" },
  skillAdded: {
    zh: "已添加技能「{name}」。到 Scripting Agent 里试试：用 Microterm in Scripting 沙盒运行 uname -a",
    en: "Added skill \"{name}\". Try it in Scripting Agent: run uname -a in the Microterm in Scripting sandbox",
  },
  skillRemoved: { zh: "已移除技能「{name}」", en: "Removed skill \"{name}\"" },
  skillNotFound: { zh: "未找到「{name}」", en: "\"{name}\" was not found" },
  skillFromPackage: { zh: "「{name}」来自技能包，无法在这里移除", en: "\"{name}\" comes from a skill package and cannot be removed here" },
  cancelled: { zh: "已取消", en: "Cancelled" },

  // Workspace sync messages
  wsSynced: { zh: "已同步 {files} 个文件到浏览目录{skipped}", en: "Synced {files} files to the browse directory{skipped}" },
  wsSyncedSkipped: { zh: "（跳过 {n}）", en: " ({n} skipped)" },
  wsSyncedBack: { zh: "已同步回沙盒：上传 {uploaded}，删除 {deleted}", en: "Synced back to the sandbox: {uploaded} uploaded, {deleted} deleted" },

  // Errors
  errNoScriptingAgent: { zh: "当前环境不支持 ScriptingAgent", en: "ScriptingAgent is not available here" },
  errAgentPermission: {
    zh: "需要允许访问 Scripting Agent：设置 → 脚本权限 → Microterm in Scripting",
    en: "Scripting Agent access is required: Settings → Script Permissions → Microterm in Scripting",
  },
  errFilePermission: {
    zh: "需要允许读写文件：设置 → 脚本权限 → Microterm in Scripting → 文件",
    en: "File access is required: Settings → Script Permissions → Microterm in Scripting → Files",
  },
  errSkillNameTaken: {
    zh: "已存在同名技能包「{name}」：请先在 Scripting 技能管理中移除它，再回来添加。（{error}）",
    en: "A skill package named \"{name}\" already exists: remove it in Scripting's skill manager, then add it again. ({error})",
  },
  errLocalServer: { zh: "本地服务启动失败", en: "Local server failed to start" },
  errMirrorVersion: { zh: "本地站点版本不匹配或文件损坏。停止沙盒、备份后，用 reinit=true 显式重装站点。", en: "Local site version mismatch or damaged files. Stop and back up the sandbox, then explicitly reinstall the site with reinit=true." },
  errBootstrapMarker: { zh: "初始化失败：未写入初始化标记", en: "Bootstrap failed: the setup marker was not written" },
  errPageLoad: { zh: "页面加载失败", en: "The page failed to load" },
  errVmBootTimeout: { zh: "VM 启动超时", en: "The VM did not boot in time" },
  errNoWebView: { zh: "WebView 未创建", en: "No WebView was created" },
  errDaemonNoResponse: { zh: "沙盒守护进程未响应", en: "The sandbox daemon did not respond" },
}

export function t(key: string, params?: Record<string, string | number>): string {
  const entry = STRINGS[key]
  let out = entry ? entry[LANG] : key
  if (params) {
    for (const k of Object.keys(params)) {
      out = out.split("{" + k + "}").join(String(params[k]))
    }
  }
  return out
}
