# 新 API 验证与增强 spec

- 日期：2026-12-05
- 基版：Redact（BlackCCCat 重构版，仓库 `main` 提交 1825a2c）
- 分支：`redact-api-enhance`

## 背景

之前向 Scripting 反馈的 QuickCover 缺口已基本全部补齐。本 spec 记录：① 新 API 实测验证；② 逐功能增强的实施与结论。

## 已补充 API（文档核对 + 实测）

| 原反馈 | 现状 |
|---|---|
| P0 条码识别 | `Vision.detectBarcodes` → `BarcodeObservation[]`；`Vision.Request.barcodes`；`RequestKind` 增 `barcodes`/`text` |
| P0 OCR 子串几何 | `includeRangeGeometry` + `boundingBoxForRange({location,length})` → `Quadrilateral`；`RecognizedText.alternatives` |
| P1 按区域滤镜 | `UIImage.blurredIn(rect,radius)` / `UIImage.pixelated(rect,cellSize)`（rect 显示点/左上原点，radius/cell 像素） |
| P1 绘制上下文 | `Canvas` + `ImageRenderer.drawToUIImage(size, draw)` |
| P1 文本检测 | `TextChecking.detect(text, types?)` → `Match[]`（address/phoneNumber/date/link/transitInformation） |
| P2 schema 枚举 | `JSONSchemaPrimitive.enum?: string[] / number[]` |
| P2 availability | `LanguageModelSession.availability`（含 reason）+ `supportsLocale`；`streamResponse` 支持 schema |
| P2 `Data.length` | 已加（等价 size） |

坐标约定：`Quadrilateral`/`BarcodeObservation.boundingBox`/`RecognizedText.boundingBox` 均归一化、左下原点；`Vision.Rect` = {x,y,width,height}。

## 实测结果

- OCR 子串几何：`boundingBoxForRange` 返回精确四边形（手机号子串 bbox x=0.419 y=0.458 w=0.308 h=0.067）。
- 条码：`detectBarcodes` 识别 QR 成功（symbology/payload/confidence/corners）。
- TextChecking：一句中 phoneNumber + address 均精确命中。
- 区域滤镜：1206×2622 上 200×100 区域 `blurredIn` 26ms、`pixelated` 13ms。

## 实施记录（逐功能提交）

### 功能 1：子串几何 —— 已由 BlackCCCat 实现，无需改
`ocr.ts` 已 `includeRangeGeometry` + 每行 `rangeRect`；`segment.ts` 已优先 `rangeRect`（回退字符宽度估算）。

### 功能 2：条码识别 —— ✅ 已实现（提交 1509a909）
- `ocr.ts` `detectBarcodeRects`、`findings.ts` `findingsFromBarcodes`、`types.ts` 加 `barcode` kind/source、`App.tsx` 管线 + KIND_META + maskSnippet、`i18n.ts` `kind_barcode`。
- 测试 `tests/barcodetest.ts`：QR 生成→检测 1 条→finding kind=barcode / source=barcode / enabled=true。PASS。
- 修复：`render.ts` 中位字高计算排除 `barcode`（大码区不参与文字格子计算）。

### 功能 3：区域滤镜 —— 验证后不集成（链式更慢）
- 基准（1206×2622、5 个 finding 含 2 个大区域）：现有 buffer 渲染 mosaic=145ms / blur=222ms；改为链式 `pixelated`/`blurredIn` 后 mosaic=248ms / blur=224ms。
- 原因：buffer 方案 = 1 全图读 + N 小块编辑 + 1 全图写；链式 = N 次全图原生过滤（每次全图拷贝）。少量 finding（≤4）时原生更快，多 finding 时 buffer 更快。
- **结论：不集成**，保留 BlackCCCat 的 buffer 渲染。
