# 隐码 (Redact) v1 — 用现有 Scripting API 复刻 QuickCover 的核心链路

- 日期：2026-12-03 15:30
- 脚本目录：`<scripts>/Redact/`
- 参考实现：`<Documents>/github repos/QuickCover/QuickCover-main`（Swift，见 workspace 记忆 `quickcover-to-scripting-port`）

## 背景

QuickCover 是纯端侧截图打码 App。评估确认 Scripting 现有 API 能覆盖「取图 → OCR → 判断 → 像素烘焙 → 导出」这条主链路，缺的只有条码定位、OCR 词级几何、按区域滤镜/绘制、`NSDataDetector`（已整理成反馈报告）。本版先把不缺的部分串起来，等 API 补齐后再替换实现细节。

## 决策

1. **坐标空间统一为像素**（不是点）：`prepare()` 先用 `renderedIn` 把 EXIF 方向烘进像素，`width/height = points × scale`。Vision 返回的归一化框（左下原点）乘上像素尺寸后，与 `getPixelData()` 的缓冲区完全同一坐标系，UI 预览只需再乘一次显示缩放比。
2. **子串 → 框用字符宽度估算**：Scripting 只给整行框，`estimateRect()` 按 CJK=1em、数字=0.6em、小写=0.55em、窄字符=0.3em 的比例在行框内插值，再做 6% 的横向外扩和 12% 的纵向外扩。等 Vision 暴露 `boundingBox(for:)` 后替换此函数即可，调用方不用改。
3. **判断分两层**：同步的确定性规则（本版主力）+ 异步的 `LanguageModelSession` 语义补充。AI 命中默认：`confidence==high` 才勾选，否则只画黄色虚框等人工确认，宁漏不误遮。
4. **渲染走 JS 像素循环**：`getPixelData → 改写 → fromRGBA`，不用 `ImageRenderer`（其实测背景色不生效）。马赛克格子按命中框的高度中位数取 `0.55×`，模糊先用 `croppedTo`+`blurred` 生成局部块再贴回，失败自动回落马赛克。
5. **交互最小化**：不做撤销、手绘、水印、长图拼接；预览用半透明黑块近似（点「预览」才真正渲染一次）。

## 代码改动

| 文件 | 职责 |
|---|---|
| `script.json` | 脚本描述（runInApp） |
| `index.tsx` | `Navigation.present(<App/>)`，dismiss 后 `Script.exit()` |
| `App.tsx` | 页面 `Screen`（可在无导航栈时预览）+ 默认导出 `App` 包一层 `NavigationStack` |
| `lib/ocr.ts` | `prepare()`（方向归一化 + 像素尺寸）、`readLines()`（Vision OCR → 像素行框） |
| `lib/rules.ts` | 正则规则 + GB 11643 身份证校验 + Luhn + 重叠消解 |
| `lib/segment.ts` | 子串 → `PixelRect` 的宽度估算 |
| `lib/findings.ts` | 行 + 规则 → `Finding[]`；AI 结果 → `Finding[]`；去重、计数、中位行高 |
| `lib/semantic.ts` | `LanguageModelSession` 分窗扫描（40 行/窗），JSON schema 结构化输出，不可用直接返回空 |
| `lib/render.ts` | 马赛克 / 纯色 / 局部模糊烘焙；`encode()` |
| `lib/intake.ts` | 最新截图、相册选择、剪贴板、存相册、分享 |
| `lib/selftest.ts` | 规则引擎用例（可 `scripting-ts run`） |
| `lib/integration.ts` | 合成截图端到端（OCR → 规则 → 三种样式渲染 → 编码） |
| `preview.tsx` | 只渲染 `Screen`，给 `preview_ui` 用 |

## 数据改动

`Finding`：`id / kind / label / text / rect(pixels) / lineIndex / enabled / source('rule'|'ai')`。

规则优先级（高→低，重叠时高者胜）：身份证 95 / 密码 93 / 邮箱 92 / 银行卡 90 / 验证码 88 / 手机号 86 / 网址 85 / IP 82 / 座机 78 / 姓名 76 / 地址 74 / 车牌 70 / 长数字 20。

兜底「长数字」规则允许中间带空格或短横（`\d(?:[ -]?\d){7,}`），这样 Luhn 不通过的 16 位卡号也能覆盖；日期形态 `2026-12-03` 显式排除。

## 验证

- `lib/selftest.ts`：12 条样例全部符合预期——姓名/手机/身份证/邮箱/网址/验证码/订单号/车牌/IP/地址命中，`服务器端口 8080，版本 3.2.1` 不产生命中；身份证校验位与 Luhn 正负样本正确。
- `lib/integration.ts`（合成 420×420 截图 → 840×840 像素）：9 行 OCR 出 9 行、命中 8 项且标签正确，普通说明行无误报。
  - 马赛克渲染 306 ms / 纯色 302 ms / 模糊 352 ms（含整图读写），PNG 编码 ~20 ms。
  - 命中框内不同颜色数：原始 55 → 马赛克 8、纯色 1、模糊 17，字迹被破坏。
- 真实截图（QuickCover 设计稿 1206×2622）：OCR 24 行 / 483 ms；该图是聊天 mock，没有可命中字段，`findings = 0`，符合预期。
- 类型检查：`scripting-ts --check` 全项目 0 诊断。

## UI 改版（2026-12-03 12:50）

按 `docs/ios/design.md` 的编辑页重做，改用系统色而不是固定 hex：

- 全局 `preferredColorScheme="dark"` + `background="systemBackground"`（深色下即纯黑），强调色 `systemTeal`，卡片 `secondarySystemGroupedBackground`，正文 `label` / `secondaryLabel` / `tertiaryLabel`，分隔线 `separator`，填充 `quaternarySystemFill` / `tertiarySystemFill`。主按钮 `systemTeal` 底 + 黑字（原设计是 `#0B7A7A` 底白字，白字在 teal 上对比度不够）。
- 编辑页：顶部 `×` + 「换一张」胶囊 + 「逐项检查」胶囊（有命中时字变 teal）；中间纯图，两侧留 26pt；底部胶囊条 = 调色板 / 眼睛（按住看原图 1.4s）/ 计数 / 「导出」；样式托盘从调色板展开，纯色时多一行色票。
- 逐项检查：底部面板，抓手 + 标题 + 「N 处已遮 · 共 M 项」 title2 + 一张卡片装所有类别行（图标 29×29 圆角 7、名称、`2/3 处`、系统绿开关），下面「样式」分段控件。**按类别分组**而不是逐个列出——和原设计一致，也把行数从几十行压到十几行。
- 导出：底部面板 + 缩略图（最大边 240，按比例）+ 存相册（teal 实心）/ 分享（填充）/ 取消。
- 点图上的色块可单独开关；关掉的面板状态用橙色描边表示“未遮候选”。

面板宽度的坑：`frame={{maxWidth:"infinity"}}` 放在 HStack 上不会把它撑满，需要加 `Spacer()` 或让内部有 `maxWidth: infinity` 的子元素。

## UI 第三版（2026-12-03 13:45）：系统组件 + 性能

按用户反馈重做，两个硬要求：

1. **预览只用 overlay，不在编辑时生成图**。之前的 `useEffect` 会在每次改样式/颜色/开关时整图 `renderMasked`（3M 像素 ~0.5s，切颜色直接卡死）。现在：
   - 编辑页永远只显示原图 + `Rectangle` overlay（马赛克=灰块、纯色=目标色、模糊=浅灰、关闭=橙描边）。
   - 唯一的重像素操作在 `openExport()` 里，且用 `setTimeout(60ms)` 让 sheet 先滑上来再生成，`exportImage` 缓存，改样式/颜色/开关才失效。
   - 保存/分享用的是 `exportImage`，不是实时图。
2. **全部换成系统组件**：
   - 手写的开关（ZStack+Capsule）→ `<Toggle value onChanged>{label}</Toggle>`。
   - 手写的分段控件 → `<Picker pickerStyle="segmented"><Text tag=.../></Picker>`（参照 ComicReader/FilterPicker 的写法）。
   - 手写胶囊按钮 → `<Button buttonStyle="borderedProminent"/"bordered"/"borderless" tint>`；icon-only 按钮用 `children` 形式（`<Button>{<Image/>}</Button>`，因为 `title`/`systemImage` 联合类型要求必须给 title）。
   - 检查面板与导出面板用 `sheet` prop（系统半屏 sheet，可拖拽）。

### 系统组件坑

- `Button` 的 `title` 是必填（除非给 `children`）：icon-only 按钮写 `<Button systemImage=... />` 会报 `Property 'title' is missing`，要改 `<Button action=...>{<Image systemName=... />}</Button>`。
- `Picker` 的 `onChanged` 值在联合类型下推断成 `any`，需要显式 `(value: string) =>`。
- `presentationDetents` / `presentationDragIndicator` 是 CommonViewProps，理论上加到 sheet 的 content 视图上，但 `preview_ui` 下行为存疑，当前只给 sheet 内容加了 `presentationDetents`，未验证（见下）。

## UI 预览工作流（重要）

`scripting-ts preview_ui` 之前一直报 `Error calling preview_ui: null`，原因是**另一个脚本窗口还开着**。但进一步发现它还会被 `scripting-ts project --timeout N` 超时后残留的窗口卡住，而且**不是总能自愈**：连一个只含 Text+Toggle+Picker 的最小页面也会失败。此时 `scripting-ts project` 本身仍能正常渲染（无错误输出、退出码 124 超时）。结论：preview_ui 的失败是工具侧窗口状态问题，不是组件代码问题；验证 UI 以 `scripting-ts project` 人工看为准。

`preview.tsx` 现在默认导出 `Preview({ panel })`：读设计稿截图 → `prepare` → 造 6 条假命中 → `renderMasked` → `<Screen previewData={...} panel={panel} />`，所以：

```sh
scripting-ts preview_ui "<项目>/preview.tsx" --screenshot
scripting-ts preview_ui "<项目>/preview.tsx" --props '{"panel":"check"}' --screenshot
scripting-ts preview_ui "<项目>/preview.tsx" --props '{"panel":"export"}' --screenshot
```

`Screen` 的 `previewData` 会跳过相册授权和自动识别，所以预览不受 Photos 弹窗干扰。

## UI 第四版（2026-12-03 13:55）：完整重设计为原生 iOS 风格

按用户“自己重新设计、遵循 iOS 系统设计、只用原生组件”的要求，彻底重做：

- **NavigationStack 系统导航栏**：`navigationTitle="隐码"` inline，`toolbar` 的 `topBarLeading` 放关闭（xmark，`buttonStyle="plain"`），`topBarTrailing` 放「换一张」「逐项检查」（`borderless` + teal tint）。删掉了上一版自画的顶栏 HStack。
- **检查面板**：系统 `List` + `listStyle="insetGroup"` + `Section`；隐私类别用 `<Toggle value onChanged>{icon+名称+计数}</Toggle>` 行，底部一个“全部遮住/全部取消”的 `borderless` 按钮。
- **样式与颜色**：底部常驻 `Picker pickerStyle="segmented"`（马赛克/纯色/模糊），纯色时多一行 `bordered` 颜色按钮。
- **看原图**：用 `onLongPressGesture` 的 `onPressingChanged(pressed => setPeeking(pressed))` 实现按住看原图（和照片 App 一致），松开恢复。
- **导出面板**：`sheet` 半屏，缩略图 + 系统 `Button`（存相册 `borderedProminent`、分享 `bordered`），`disabled` 控制生成完成前不可点。
- 交互只保留最小集：换一张 / 逐项检查 / 样式切换 / 点图上色块单独开关 / 按住看原图 / 导出存或分享。撤销、手绘、水印、长图拼接不在本版。

### 类型坑记录
- `listStyle` 的取值是 `insetGroup`，不是 `insetGrouped`。
- `onLongPressGesture` 的 `onPressingChanged` 回调参数要显式 `(pressed: boolean) =>`。

## 纯色自定义颜色 + 分享面板图片（2026-12-03 15:00）

两个新增：

1. **纯色的 ColorPicker**：底部颜色行（纯色时）在四个预设按钮后加了系统 `ColorPicker`（`supportsOpacity={false}`）。选中自定义色后 `colorIndex` 置为 `-1`，`overlayFill` 与导出渲染都按 `customColor` 走；新增 `parseColorToRgb()` 把颜色字符串（`#RRGGBB` / `rgb(r,g,b)` / 常见关键词）转成 `[r,g,b]` 供像素烘焙。
2. **分享面板收图（intent.tsx）**：新增 `intent.tsx` + `script.json` 的 `intentInputTypes: ["Images"]`。从系统分享面板/快捷指令收一张图（优先 `imagesParameter`，退回 `imagePathsParameter`/`fileURLsParameter`），`Navigation.present(<App initialImage={img} />)` 进入编辑页。`App`/`Screen` 新增 `initialImage` 透传，boot 时有 `initialImage` 就直接用它，不再自动载最新截图。

> intent 入口无法通过工具端到端验证（`run_intent` 会挂到用户关闭窗口为止，符合预期；分享面板需用户实测）。

## i18n + 底部颜色行重排（2026-12-03 15:15）

1. **i18n**：新增 `lib/i18n.ts`，按 `Device.systemLanguageTag` 判定——`zh*` 用中文，其余全部英文（默认英文）。`t(key, params)` 支持 `{n}` 占位。App.tsx 全部 UI 文案换成 `t()`；`KIND_META`/`STYLES` 改存 key。script.json 的 `localizedNames`/`localizedDescriptions` 补了 en（英文名 Redact）。
2. **底部颜色行修乱**：原来四个 `● 黑` 文本按钮 + `title="自定义"` 的 ColorPicker 挤在一行，ColorPicker 标题折行错乱。改成 iOS 原生色板样式：28×28 圆形色块（capsule 背景 + 选中时 teal 描边 + ✓），ColorPicker 用 `title=""` 只留色井。选中态用 ✓ 而不是 ●/○ 文本。

## 色块选中样式（2026-12-03 15:30）

用户反馈圆形色块外套了方形 border（`border` prop 是按 frame 画方框）。改为：去掉 `border`，每个色块 = ZStack 里两个 Capsule——外圈 32×32 `fill="clear"` + `stroke`（选中 teal 2px，未选中 separator 1px），内圈 24×24 纯色填充；去掉 ✓，选中态只用圆环表示。

## 启动时显式申请权限（2026-12-03 16:26）

在 `index.tsx` 与 `intent.tsx` 入口处加 `await Script.requestAccess(["photos", "clipboard"])`（intent 只申请 photos 用于保存），避免用到时才弹窗。

## 已知限制 / 遗留

- **条码/二维码定位**：没有 `VNDetectBarcodesRequest`，本版不做；`QRCode.parseImage` 只能解 payload。
- **子串框是估算**：等宽英文、字距很大的排版会有 1–2 个字的偏移。
- **没有按区域滤镜**：整图取像素 + JS 循环，3 M 像素的图约 0.5–1 s；等 `blurredIn`/`pixelated` 落地后换掉。
- **AI 层**：靠 `LanguageModelSession`，仅 iOS 26 + Apple Intelligence 可用；schema 无 `enum`，类别要靠 TS 侧归一。
- 不做：撤销/重做、手绘框、长图分块 OCR、魔术消除、水印、EXIF 保留（像素重建天然无元数据）。
- `scripting-ts preview_ui` 在本机返回 `Error calling preview_ui: null`（极简视图也一样），UI 只能靠 `scripting-ts project` 在 App 内人工验收。
