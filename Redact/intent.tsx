import { Navigation, Script } from "scripting"
import App from "./App"
import { t } from "./lib/i18n"
import { formatHandoffSummary, resolveShareExtensionEntry } from "./lib/handoff"

// 优先直接在系统「分享」面板 / 快捷指令原地加载并打码（runInApp: false）。
// 若图片分辨率/体积超过扩展内存安全上限则跳过解码、直接拉起主应用；
// 正常范围的图片立即挂载界面并在扩展内异步降采样与顺序识别，降低首次冷启动并发峰值。
async function run() {
  const entry = await resolveShareExtensionEntry()

  if (entry.kind === "handoff") {
    let opened = false
    try {
      opened = await Safari.openURL(entry.url)
    } catch (e) {
      console.warn("Safari.openURL handoff failed", e)
    }
    if (opened) {
      Script.exit()
      return
    }
    await Navigation.present(
      <App
        initialHandoffUrl={entry.url}
        initialHandoffDetail={formatHandoffSummary(entry.meta)}
        isShareExtension={Script.env === "intent"}
      />,
    )
    Script.exit()
    return
  }

  // 分享扩展内不会弹出授权窗；若主应用此前已授过相册权限则可直接用于保存。
  try {
    await Script.requestAccess({
      photos: t("access_save_photo"),
    })
  } catch (e) {
    console.warn("requestAccess skipped in intent", e)
  }

  await Navigation.present(
    <App
      initialPath={entry.kind === "path" ? entry.path : null}
      initialPrepared={entry.kind === "prepared" ? entry.prepared : null}
      isShareExtension={Script.env === "intent"}
    />,
  )
  Script.exit()
}

void run()
