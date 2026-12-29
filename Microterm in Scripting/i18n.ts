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
  diskCloseUnknown:{zh:'未能确认磁盘刷新完成。请重新启动该系统，保存工作并执行 sync 后再停机备份。',en:'Disk flush was not confirmed. Start this system again, save your work, run sync, then stop before backing up.'},
  workspaceSyncFailed:{zh:'未确认全部编辑已写回。已保留本机镜像，请在重新同步前先保留改动副本。',en:'Some writes could not be confirmed. The local mirror was retained. Save a separate copy of your edits before syncing again.'},
  uiIdle:{zh:'未启动',en:'Off'},
  uiStarting:{zh:'启动中',en:'Starting'},
  uiFailed:{zh:'启动超时',en:'Timeout'},
  uiWorkspace:{zh:'工作区',en:'Workspace'},
  uiFiles:{zh:'浏览文件',en:'Browse files'},
  uiReadOnly:{zh:'只读',en:'Read only'},
  uiLocation:{zh:'存储与交接',en:'Storage & handoff'},
  uiDistro:{zh:'发行版',en:'Distro'},
  uiResume:{zh:'返回终端',en:'Return to terminal'},
  uiRunNote:{zh:'关闭页面后 Linux 仍会运行。切换或备份前请保存并停机。',en:'Closing this view keeps Linux running. Save and stop before switching or backing up.'},
  uiCold:{zh:'当前使用冷启动。可在终端或 Agent 中编辑文件。',en:'Cold boot is active. Edit files in the terminal or with the Agent.'},
  uiNetworkNote:{zh:'端口仅限本机访问。使用代理时建议开启 Fake-IP 兼容。',en:'Ports are local to this device. Keep Fake-IP compatibility on when using a proxy.'},
  uiBackupNote:{zh:'先在 Linux 中执行 sync 并停机。备份包含数据盘和工作区，不含内存快照。',en:'Run sync and stop Linux first. Backups include disks and workspace files, not RAM snapshots.'},
  uiTools:{zh:'工具与集成',en:'Tools & integration'},
  uiUpdateSkill:{zh:'更新 Agent 技能',en:'Update Agent skill'},
  uiConfirmStop:{zh:'停止 Linux 并退出？请先保存工作，运行中的任务将中断。',en:'Stop Linux and exit? Save your work first. Running tasks will be interrupted.'},
  uiConfirmRemove:{zh:'从 Scripting Agent 移除此技能？不会删除 Linux 或工作区。',en:'Remove the skill from Scripting Agent? Linux and workspace files will be kept.'},
  workspaceStorage:{zh:'工作区位置与交接',en:'Workspace storage & handoff'},
  workspacePreview:{zh:'预览工作区（只读）',en:'Preview workspace (read only)'},
  workspaceNoMirror:{zh:'原生工作区直接读写；无需同步旧镜像。',en:'Native workspaces use direct file access. Mirror sync is disabled.'},
  forwardTitle:{zh:'本机端口转发',en:'Local port forwarding'},
  forwardNote:{zh:'仅限本机。Linux 服务须监听 0.0.0.0 或 192.168.128.15。其他本机应用也可连接，勿转发敏感服务。停机后自动关闭。',en:'This device only. Bind the Linux service to 0.0.0.0 or 192.168.128.15. Other local apps can connect. Do not forward sensitive services. Stops with the VM.'},
  forwardGuest:{zh:'Linux 服务端口',en:'Linux service port'},
  forwardHost:{zh:'本机 127.0.0.1 端口',en:'Local 127.0.0.1 port'},
  forwardStart:{zh:'开启转发',en:'Start forwarding'},
  forwardStop:{zh:'关闭端口转发',en:'Stop forwarding'},
  forwardRange:{zh:'请输入 1024–65535 之间的整数端口。',en:'Enter an integer port from 1024 to 65535.'},
  forwardNeedVM:{zh:'请先启动已启用网络的 Linux，并等到启动完成。',en:'Start Linux with networking enabled and wait until ready.'},
  forwardReserved:{zh:'本机端口被占用或保留，请换一个端口。',en:'Local port is reserved or in use. Select a different port.'},
  forwardClosed:{zh:'端口转发已关闭。',en:'Port forwarding is closed.'},
  forwardBusy:{zh:'请先关闭当前转发。',en:'Stop the existing forward first.'},
  backupTitle:{zh:'备份与恢复',en:'Backup & Restore'},
  backupExport:{zh:'导出备份',en:'Export backup'},
  backupRestore:{zh:'从备份恢复',en:'Restore from backup'},
  backupBack:{zh:'切回上一套数据',en:'Switch to previous data'},
  backupNote:{zh:'先在 Linux 中保存文件并执行 sync，停止沙盒后重新打开设置。备份包含已有数据盘、共享工作区、系统选择和资源配置，不含快照、临时文件系统和未同步的本地镜像编辑。操作期间请保持前台。',en:'Save work and run sync in Linux. Stop the sandbox, then reopen settings. Includes existing disks, shared workspace, distro and resource settings. Excludes snapshots, temporary filesystems and unsynced mirror edits. Keep the app in front.'},
  backupBusy:{zh:'请先停止沙盒，再重新打开设置。',en:'Stop the sandbox and reopen settings first.'},
  backupPlain:{zh:'备份未加密，可能包含私钥和密码。请选择受信任的保存位置。请保留整个 .mtb 文件夹，并核对导出后的磁盘清单。',en:'Backups are not encrypted and may contain keys and passwords. Choose a private destination. Keep the entire .mtb folder and check the disk list.'},
  backupTrust:{zh:'请选择自己可信的完整 .mtb 文件夹，校验不能证明来源。会先复制到新目录，保留当前数据；取消或中断可能留下未启用的副本。',en:'Select your whole trusted .mtb folder. Checksums do not authenticate the source. Data is staged separately; cancellation or interruption can leave an inactive copy.'},
  backupSwitch:{zh:'切换数据',en:'Switch data'},
  backupSwitchNote:{zh:'请核对磁盘清单。确认后下次启动使用这份数据，不恢复内存快照。原有数据保留，可以切回。',en:'Check the disk list. Next boot uses this copy without restoring RAM. The previous data remains available.'},
  backupUninitialized:{zh:'注意：所选系统和盘模式没有对应卷，启动会创建新盘。',en:'Warning: the selected OS and disk mode have no volume. Boot will create one.'},
  backupSwitched:{zh:'已切换，下次启动生效。',en:'Switched. Takes effect on next boot.'},
  backupBackNote:{zh:'切换到上一次切换前的数据集。两套数据互相独立，不合并文件。',en:'Return to the last data set. Both sets stay independent; files are not merged.'},
  backupState:{zh:'备份或数据集状态异常，操作已停止。请勿删除原始数据。',en:'Invalid backup or data state. Stopped. Keep the original data.'},
  backupSpace:{zh:'无法确认有足够空间。请为副本和恢复数据预留空间。',en:'Not enough confirmed free storage for the copy and restored data.'},
  backupNone:{zh:'没有可切回的数据集。',en:'There is no previous data set.'},
  done: { zh: "完成", en: "Done" },

  distroInvalid:{zh:"无法识别 Linux 发行版设置。",en:"Invalid Linux distribution preference."},
  distroSelect:{zh:"下次启动 {name}",en:"Use {name} at next launch"},
  distroNote:{zh:"系统盘和快照独立，/workspace 共用。保存后请停止并重新运行脚本。",en:"Separate disks and snapshots; shared /workspace. Stop and rerun the script to switch."},
  distroDownload:{zh:"将下载 Alpine 镜像（约 112 MiB）。请保持前台，下载失败不会切换。",en:"Alpine download: about 112 MiB. Keep the app open. A failed download will not switch systems."},
  distroSpace:{zh:"安装至少需要 2 GiB 剩余空间。",en:"At least 2 GiB free required for installation."},
  distroSaved:{zh:"已保存。停止并重新运行脚本后生效。",en:"Saved. Stop and rerun the script to apply."},
  distroLabel:{zh:"Linux 发行版",en:"Linux distribution"},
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

  // Resources
  sectionResources: { zh: "资源 · 下次启动", en: "Resources · Next boot" },
  currentDisk: { zh: "当前数据盘", en: "Current disk" },
  dataDisk: { zh: "数据盘", en: "Data disk" },
  diskAuto: { zh: "OPFS（自动）", en: "OPFS (Auto)" },
  nativeDisk: { zh: "原生盘 · {size} GiB", en: "Native · {size} GiB" },
  diskCustom: { zh: "自定义原生盘容量…", en: "Custom native size…" },
  diskRange: { zh: "请输入 8–128 之间的整数（GiB）。", en: "Enter a whole number from 8 to 128 GiB." },
  nativeMinimum: { zh: "原生盘不能缩小。请选择至少 {size} GiB。", en: "The experimental native disk grows only. Storage is allocated on demand, not guaranteed. Back up important data. Choose at least {size} GiB." },
  diskSwitch: { zh: "切换到{disk}？", en: "Switch to {disk}?" },
  diskGrow: { zh: "原生盘扩容至 {size} GiB？", en: "Expand the native disk to {size} GiB?" },
  diskNote: {
    zh: "OPFS 与原生盘独立，切盘不迁移数据。两盘通过 9p 共用 /workspace。实验性原生盘只增不缩，按需占用设备空间，不保证写满。请备份重要数据。",
    en: "OPFS and the native disk are separate. Switching does not migrate data. Both share /workspace via 9p. The experimental native disk grows only. Storage is allocated on demand, not guaranteed. Back up important data.",
  },
  resourceNote: {
    zh: "下次启动沙盒时生效。恢复快照须使用相同的数据盘和内存大小。",
    en: "Applies on the next sandbox start. Restoring a snapshot requires the same disk and RAM size.",
  },
  ramLabel: { zh: "内存", en: "RAM" },
  ramAuto: { zh: "自动", en: "Auto" },
  ramExperimental:{zh:"3 GiB（实验性）",en:"3 GiB (experimental)"},
  ramWarning:{zh:"仅部分设备可用，可能启动失败或被系统回收。请先保存工作。改变内存会冷启动，实际容量受 WebKit 限制。",en:"May fail to start or be terminated. Save work first. A RAM change requires a cold boot. Actual RAM depends on WebKit."},
  ramNote: { zh: "自动模式沿用本机 device.json（如有）。", en: "Auto uses the local device.json if available." },
  resourceCancel: { zh: "取消", en: "Cancel" },
  resourceNext: { zh: "继续", en: "Continue" },
  resourceSave: { zh: "保存", en: "Save" },
  resourceReadError: { zh: "无法读取资源设置。为避免误切盘，已阻止启动。", en: "Cannot read resource settings. Startup is blocked to avoid switching disks." },
  resourceSaveError: { zh: "无法确认资源设置已保存。请核对后再启动。", en: "Could not verify saved settings. Check them before starting." },
  resourceChanged: { zh: "资源设置已更改，请重新选择。", en: "Resource settings changed. Please select again." },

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
  runtimeDownload: {"zh": "正在准备组件 {index}/{total}", "en": "Preparing components {index}/{total}"},
  runtimePatch: {"zh": "正在适配终端与磁盘接口…", "en": "Adapting terminal and disk interfaces…"},
  runtimeCheck: {"zh": "正在检查运行环境…", "en": "Checking runtime…"},
  runtimeMigrate: {"zh": "可离线升级旧版运行组件。", "en": "An offline runtime upgrade is available."},
  runtimePreserve: {"zh": "正在保留本地系统包和文件…", "en": "Preserving local OS packs and files…"},
  runtimeVerify: {"zh": "正在验证启动脚本…", "en": "Validating boot scripts…"},
  runtimeFetchError: {"zh": "下载失败，请检查网络后重试：", "en": "Download failed. Check your connection and retry:"},
  runtimeHashError: {"zh": "组件校验失败，未安装：", "en": "Checksum mismatch. Not installed:"},
  runtimeSpace: {"zh": "设备空间不足，无法修复。", "en": "Not enough free storage for repair."},
  runtimeBusy: {"zh": "请先停止沙盒。若已停止，请检查本地服务端口是否被占用。", "en": "Stop the sandbox first. If already stopped, check whether the local port is in use."},
  runtimeAction: {"zh": "检查与修复运行环境", "en": "Check & Repair Runtime"},
  runtimeConfirm: {"zh": "安装兼容组件", "en": "Install Compatible Components"},
  runtimeGood: {"zh": "运行组件检查通过，无需修复。", "en": "Runtime checks passed. No repair needed."},
  runtimeEmpty: {"zh": "运行组件尚未安装。", "en": "Runtime components are not installed yet."},
  runtimeDone: {"zh": "运行组件已验证。现在可以打开终端。", "en": "Runtime verified. You can now open the terminal."},
  runtimeNote: {"zh": "仅更新运行组件，可能需要联网。保留系统包、数据盘、设置和 /workspace，不主动删除快照。若旧快照不兼容，Linux 可能冷启动。替换时会保留旧站点副本，但这不是数据盘备份。", "en": "Only runtime components are updated. Internet may be required. OS packs, disks, settings and /workspace are kept. Snapshots are not erased, but incompatible ones may not resume. The old site copy is not a disk backup."},
  mirrorHint: {"zh": "请停止沙盒，在设置中选择“检查与修复运行环境”。", "en": "Stop the sandbox and select Check & Repair Runtime in settings."},
  mirror_missing: {"zh": "已有运行文件，但缺少安装记录。", "en": "Runtime files exist but the installation record is missing."},
  mirror_marker: {"zh": "安装记录损坏或无法读取。", "en": "The installation record is damaged or unreadable."},
  mirror_schema: {"zh": "本地运行环境格式不兼容。", "en": "Incompatible runtime format."},
  mirror_engine: {"zh": "TinyArm 引擎版本与脚本不匹配。", "en": "TinyArm engine version does not match this script."},
  mirror_patch: {"zh": "缺少兼容补丁或补丁版本不符。", "en": "A required patch is missing or incompatible."},
  mirror_integrity: {"zh": "运行文件缺失或校验失败。", "en": "A runtime file is missing or its checksum failed."},
  mirror_interrupted: {"zh": "检测到未完成的安装。旧站点副本已保留。", "en": "An interrupted installation was detected. The previous site was retained."},
  mirror_runtime: {"zh": "终端或 Worker 与当前脚本不兼容。", "en": "The terminal or a worker is incompatible with this script."},
  errBootstrapMarker: { zh: "初始化失败：未写入初始化标记", en: "Bootstrap failed: the setup marker was not written" },
  errPageLoad: { zh: "页面加载失败", en: "The page failed to load" },
  bootFailed: {zh:'启动页面报告错误，请查看终端提示后重试。',en:'Boot failed. Check the terminal error before retrying.'},
  fetchingAgain: {zh:'正在重试下载',en:'Retrying download'},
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
