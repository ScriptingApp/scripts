# Redact (隐码)

A Scripting script for on-device screenshot redaction: before sharing, it automatically detects and covers phone numbers, ID numbers, bank cards, emails, URLs, license plates and more — everything stays on the device.

- English name **Redact**, Chinese name **隐码**.
- UI supports English and Chinese (English is the fallback for other languages).

## Features

- **Open and it's done**: loads the latest screenshot and redacts it automatically.
- **On-device recognition**: Vision OCR (Simplified / Traditional Chinese / English) + local rules (ID checksum, bank-card Luhn, email, URL, IPv4, plate, verification code, password, name/address key-value, long-number fallback) + optional Apple Intelligence semantic pass (`LanguageModelSession`, skipped automatically when unavailable).
- **Three cover styles**: mosaic / solid / blur; solid supports 4 presets plus a system ColorPicker.
- **Review**: category-grouped toggles, tap a block on the image to toggle it, press-and-hold to peek the original.
- **Export**: PNG with location & device info stripped; save to Photos or share.
- **Share Sheet**: share an image into Redact from Photos / Files / other apps.

## Usage

1. Open Redact in Scripting; grant **Photos** and **Clipboard** access on first run.
2. It auto-loads the latest screenshot; tap "Change" to pick another, or "Paste" to read the clipboard.
3. Pick a style at the bottom (Mosaic / Solid / Blur); under Solid, choose a color or tap the well for a custom color.
4. Tap "Review" to toggle categories; tap blocks on the image to toggle individually; press-and-hold the image to peek the original.
5. Tap "Export" at the bottom, then save to Photos or share.

You can also pick Redact from the system Share Sheet (Photos, Files, Safari long-press on an image, …).

## Permissions

- `photos`: read the latest screenshot and save the result.
- `clipboard`: paste an image from the clipboard.
- Recognition and rendering run entirely on-device; no network requests.

## Structure

```
Redact/
  index.tsx        entry point (request access → open editor)
  intent.tsx       Share Sheet / Shortcuts entry
  App.tsx          UI and interaction
  lib/
    ocr.ts         image orientation + Vision OCR
    rules.ts       privacy rules + ID/Luhn validation
    segment.ts     substring → pixel rect estimation
    findings.ts    hit assembly / dedupe
    semantic.ts    Apple Intelligence semantic scan
    render.ts      mosaic / solid / blur pixel baking
    intake.ts      photos / clipboard / save / share
    i18n.ts        English / Chinese strings
  specs/           design notes
```

## Credits

The product shape and interactions were inspired by the open-source project **[QuickCover / 秒遮](https://github.com/zxfccmm4/QuickCover)** (by zxfccmm4) — its on-device redaction pipeline (Vision + rules + Apple Intelligence) was a major reference. The rules, pixel rendering, and the Scripting implementation are independently written.

## License

[MIT](./LICENSE)
