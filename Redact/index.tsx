import { Navigation, Script } from "scripting"
import App from "./App"

async function run() {
  // 启动时一次性申请相册与剪贴板权限，避免用到时才弹窗。
  await Script.requestAccess(["photos", "clipboard"])
  await Navigation.present(<App />)
  Script.exit()
}

void run()
