import { Script } from "scripting"
import { prepare, detectBarcodeRects } from "../lib/ocr"
import { findingsFromBarcodes } from "../lib/findings"

async function main() {
  const qr = await QRCode.generate("https://example.com/secret")
  if (qr == null) {
    console.log("QR gen fail")
    Script.exit("fail")
    return
  }
  const prep = prepare(qr)
  console.log("prep", prep.width + "x" + prep.height, "scale", prep.scale)

  const obs = await detectBarcodeRects(prep)
  console.log("barcode obs =", obs.length)
  for (const o of obs) {
    console.log("  ", o.symbology, o.payload, "rect=", JSON.stringify(o.rect))
  }

  const findings = findingsFromBarcodes(obs, undefined, "二维码")
  console.log("findings =", findings.length)
  for (const f of findings) {
    console.log("  kind=", f.kind, "label=", f.label, "text=", f.text, "source=", f.source, "enabled=", f.enabled, "rect=", JSON.stringify(f.rect))
  }

  const ok =
    obs.length >= 1 &&
    findings.length === obs.length &&
    findings.every(f => f.kind === "barcode" && f.source === "barcode" && f.enabled === true)
  console.log(ok ? "PASS" : "FAIL")
  Script.exit(ok ? "PASS" : "FAIL")
}

main().catch(e => {
  console.log("ERR " + String(e))
  Script.exit("error")
})
