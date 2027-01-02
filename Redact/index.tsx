import { Navigation, Script } from "scripting"
import App from "./App"
import { t } from "./lib/i18n"

async function run() {
  // 启动时一次性申请相册与剪贴板权限，避免用到时才弹窗。
  await Script.requestAccess({
    photos: t("access_photos"),
    clipboard: t("access_clipboard"),
  })
  const rawHandoff = Script.queryParameters?.handoffPath
  const initialPath = typeof rawHandoff === "string" && rawHandoff.length > 0 ? rawHandoff : null
  await Navigation.present(<App initialPath={initialPath} />)
  Script.exit()
}

void run()
