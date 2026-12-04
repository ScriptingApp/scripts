import { Navigation, Script, Intent } from "scripting"
import App from "./App"

function normalizeLocalPath(raw: string): string {
  const s = raw.trim()
  if (s.startsWith("file://")) {
    try {
      return decodeURIComponent(s.replace(/^file:\/\//, ""))
    } catch {
      return s.replace(/^file:\/\//, "")
    }
  }
  return s
}

function loadImageAtPath(rawPath: string): UIImage | null {
  const path = normalizeLocalPath(rawPath)
  if (path.length === 0) return null
  const direct = UIImage.fromFile(path)
  if (direct != null) return direct
  try {
    const data = Data.fromFile(path)
    if (data != null) return UIImage.fromData(data)
  } catch {}
  return null
}

// 从系统「分享」面板 / 快捷指令原地接收图片并直接弹出隐码卡片（runInApp: false，不跳转主应用）。
// 优先按文件路径按需读取（兼容相册图片 Images 及文件管理器/微信等传来的 JPEG/PNG/HEIC 文件 FileURLs/Files），
// 避免访问 Intent.imagesParameter 在分享扩展内额外缓存整张解码大图。
function readSharedImage(): UIImage | null {
  try {
    if (Intent?.imagePathsParameter && Intent.imagePathsParameter.length > 0) {
      const fromPath = loadImageAtPath(Intent.imagePathsParameter[0])
      if (fromPath != null) return fromPath
    }
    if (Intent?.fileURLsParameter && Intent.fileURLsParameter.length > 0) {
      const fromFile = loadImageAtPath(Intent.fileURLsParameter[0])
      if (fromFile != null) return fromFile
    }
    const sc = (Intent as any)?.shortcutParameter
    if (sc != null && typeof sc.value === "string") {
      const fromShortcut = loadImageAtPath(sc.value)
      if (fromShortcut != null) return fromShortcut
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
