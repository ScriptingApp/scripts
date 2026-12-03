import { Navigation, Script, Intent } from "scripting"
import App from "./App"

// 从系统「分享」面板 / 快捷指令原地接收图片并直接弹出隐码卡片（runInApp: false，不跳转主应用）。
// 优先按文件路径按需读取，避免访问 Intent.imagesParameter 在分享扩展内额外缓存整张解码大图。
function readSharedImage(): UIImage | null {
  try {
    if (Intent?.imagePathsParameter && Intent.imagePathsParameter.length > 0) {
      const fromPath = UIImage.fromFile(Intent.imagePathsParameter[0])
      if (fromPath != null) return fromPath
    }
    if (Intent?.fileURLsParameter && Intent.fileURLsParameter.length > 0) {
      const fromFile = UIImage.fromFile(Intent.fileURLsParameter[0])
      if (fromFile != null) return fromFile
    }
    if (Intent?.imagesParameter && Intent.imagesParameter.length > 0) {
      return Intent.imagesParameter[0]
    }
  } catch (e) {
    console.warn("read intent input failed", e)
  }
  return null
}

async function run() {
  const initialImage = readSharedImage()

  // 分享扩展内不会弹出授权窗；若主应用此前已授过相册权限则可直接用于保存。
  try {
    await Script.requestAccess(["photos"])
  } catch (e) {
    console.warn("requestAccess skipped in intent", e)
  }

  await Navigation.present(
    <App initialImage={initialImage} isShareExtension={Script.env === "intent"} />,
  )
  Script.exit()
}

void run()
