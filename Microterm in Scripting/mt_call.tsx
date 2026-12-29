import { Script } from "scripting"

// CLI for the Microterm sandbox service (ScriptSession name "Microterm in Scripting").
// The config UI of Microterm installs a Scripting Agent skill whose instructions
// point at this file, so no separate skill package / second script is needed.
//
// Usage (one command per call):
//   scripting-ts run "<scripts>/Microterm in Scripting/mt_call.tsx" --queryparameters '{"cmd":"uname -a"}'
//   scripting-ts run "<scripts>/Microterm in Scripting/mt_call.tsx" --queryparameters '{"command":"writeFile","path":"a.txt","data":"hi"}'

const SERVICE_NAME = "Microterm in Scripting"

async function main() {
  const p = (Script.queryParameters || {}) as Record<string, any>
  const name = p.name ? String(p.name) : SERVICE_NAME
  const callTimeout = Number(p.callTimeout || 0)

  let message: Record<string, any>
  if (typeof p.cmd === "string") {
    message = { command: "exec", cmd: p.cmd }
    if (p.cwd !== undefined) message.cwd = String(p.cwd)
    if (p.timeoutMs !== undefined) message.timeoutMs = Number(p.timeoutMs)
    if (p.maxOutputChars !== undefined) message.maxOutputChars = Number(p.maxOutputChars)
    if (p.stealth !== undefined) message.stealth = !['false','0','off','no'].includes(String(p.stealth).trim().toLowerCase())
  } else if (p.command) {
    message = {}
    for (const k of Object.keys(p)) {
      if (k === "name" || k === "callTimeout" || k === "command") continue
      message[k] = p[k]
    }
    message.command = String(p.command)
  } else {
    message = { command: "status" }
  }

  const requested=Number(message.timeoutMs)
  const defaultTimeout = message.command === "exec" ? Math.min(300000,Math.max(240000,(Number.isFinite(requested)?requested:0)+60000)) : 30000
  const timeout = Math.min(300000,Math.max(100,Math.floor(callTimeout > 0 ? callTimeout : defaultTimeout)))

  const t0 = Date.now()
  if(message.command==='exec'){
    // Account for cold start and service queueing, leaving time for a receipt.
    message.deadlineAt=t0+timeout-Math.min(1200,Math.floor(timeout/4))
    message.sentAt=t0
  }
  try {
    const reply = await (ScriptSession as any).call({ name, message, timeout })
    if(reply?.setupRequired===true){Script.exit(JSON.stringify({...reply,elapsedMs:Date.now()-t0,reply}));return}
    Script.exit(JSON.stringify({ ok: true, t1: Date.now(), elapsedMs: Date.now() - t0, reply }))
  } catch (e: any) {
    Script.exit(JSON.stringify({
      ok: false, elapsedMs: Date.now()-t0,
      code: e && e.code,
      ...(message.command==='exec'?{state:'unknown',commandOk:false,transportError:true}:{}),
      error: String((e && (e.message || e.code)) || e),
    }))
  }
}

main()
