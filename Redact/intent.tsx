import { Navigation, Script, Intent } from "scripting"
import App from "./App"

// 从系统「分享」面板 / 快捷指令接收一张图片，直接进入隐码编辑页。
// 无输入时进入 App，自动加载最新截图。
async function run() {
  let initialImage: UIImage | null = null
  try {
    if (Intent?.imagesParameter && Intent.imagesParameter.length > 0) {
      initialImage = Intent.imagesParameter[0]
    } else if (Intent?.imagePathsParameter && Intent.imagePathsParameter.length > 0) {
      initialImage = UIImage.fromFile(Intent.imagePathsParameter[0])
    } else if (Intent?.fileURLsParameter && Intent.fileURLsParameter.length > 0) {
      initialImage = UIImage.fromFile(Intent.fileURLsParameter[0])
    }
  } catch (e) {
    console.warn("read intent input failed", e)
  }

  // 保存结果需要相册写入权限；在主 App 前台申请。
  await Script.requestAccess(["photos"])

  await Navigation.present(<App initialImage={initialImage} />)
  Script.exit()
}

void run()
