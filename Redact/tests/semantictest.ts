import { Script } from "scripting"
import { isAiAvailable, scanWithAi } from "../lib/semantic"

async function main() {
  const available = isAiAvailable()
  console.log("isAiAvailable =", available)

  // 空输入应直接返回空，不抛异常
  const empty = await scanWithAi([])
  console.log("scanWithAi([]) =", JSON.stringify(empty))

  // 模型不可用时也应返回空而非抛异常
  const ok = Array.isArray(empty) && empty.length === 0
  console.log(ok ? "PASS" : "FAIL")
  Script.exit(ok ? "PASS" : "FAIL")
}

main().catch(e => {
  console.log("ERR " + String(e))
  Script.exit("error")
})
