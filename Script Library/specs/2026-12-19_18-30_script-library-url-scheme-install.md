# Script Library — 读取统一 registry 并通过 URL Scheme 安装脚本

## 背景

`ScriptingApp/scripts` 的统一索引 `registry.json` 已上线：

- 规范地址：`https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json`
- 备用地址：`https://github.com/ScriptingApp/scripts/releases/latest/download/registry.json`
- 同时包含 `trust: "official"`（官方审核）与 `trust: "unverified"`（GitHub topic `scripting-script` 自动发现）两类条目。

需要一个可在 Scripting App 内直接运行的「Script Library / 脚本库」脚本：读取该 JSON，展示脚本列表，并通过 `scripting://import_scripts` URL Scheme 触发安装。

## 决策

1. **安装动作统一走 URL Scheme**：官方条目用 `package.url`（`.scripting` 发布包），未验证条目用 `sourceUrl`（GitHub 子目录）或由 `repo + ref + path` 拼出 GitHub tree URL；再经 `Script.createImportScriptsURLScheme([url])` 生成 `scripting://import_scripts?urls=...`，由 `Safari.openURL` 打开。
2. **未验证条目安装前二次确认**：使用 `Dialog.confirm` 提示未审核风险；官方条目直接打开。
3. **单一列表 + 信任分组**：`全部 / 官方 / 未验证` 分段筛选；搜索覆盖名称、本地化名称、slug、摘要、作者、仓库、标签、能力。
4. **离线可用**：拉取成功写入脚本私有 `Storage` 缓存；启动时先展示缓存，再后台刷新；失败时显示缓存并给出错误横幅/重试。
5. **中英双语**：`Device.systemLanguageCode` 以 `zh` 开头用中文，其余英文。

## 文件与代码改动

脚本目录：`scripts/Script Library/`

- `script.json` — 脚本描述（名称、图标、颜色、版本、`localizedNames`）。
- `index.tsx` — 入口；`Navigation.present` 打开主列表，关闭后 `Script.exit()`；管理加载/缓存/刷新/搜索/筛选状态。
- `components.tsx` — `ScriptRow`（`NavigationLink` + 上下文菜单「安装」）、`ScriptDetail`（详情页、安装按钮、复制 URL Scheme、元数据 `LabeledContent` 行、查看源码）、`TrustBadge`、`IconTile` 等。
- `registry.ts` — 类型定义、`fetchRegistry`（双源回退）、`normalizeRegistry`、缓存读写、安装 URL/Scheme 生成、搜索过滤排序、`indexInfoText`。
- `actions.ts` — `launchInstall`（URL Scheme + 未验证确认）、`openExternalUrl`、`copyToPasteboard`；对 `Safari` / `Dialog` / `Pasteboard` 全局做本地声明。
- `strings.ts` — 中英文文案表、`localize`、`formatDateTime`、`formatSize`、`trustTone`。

### 安装 URL 推导

1. `entry.package.url`（官方 `.scripting` 包）
2. `entry.sourceUrl`（已在 registry 中百分号编码的 GitHub tree URL）
3. `https://github.com/<repo>/tree/<ref>/<编码后的 path 分段>`（兜底）

生成后：`scripting://import_scripts?urls=<encodeURIComponent(JSON.stringify([url]))>`。

## 验证

- `get_typescript_diagnostics script_name="Script Library"` → `No TypeScript diagnostics`。
- 临时验证脚本（已删除）运行结果：
  - 拉取到线上 registry：`version=9`、`generatedAt=2026-12-19T09:51:15Z`、`count=72`。
  - 分组：`officialTotal=8`、`otherTotal=64`。
  - 官方样例 `apply-scripting-testflight` 生成 `scripting://import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fapply-scripting-testflight.scripting%22%5D`。
  - 未验证样例解析到 `https://github.com/ScriptingApp/Community-Scripts/tree/main/sources/%E5%BD%A9%E7%A5%A8`。
  - 搜索 `testflight` 命中 2 条；筛选「官方」得 8 条；`Storage` 缓存写入/读回 72 条。
- `scripting-ts project "Script Library" --timeout 20 --capture-after 6` 正常运行并渲染主界面（标题「脚本库」、分段筛选、索引信息、官方脚本列表）。
- 详情页预览（临时文件已删除）正常渲染：未验证标识、安装按钮、复制 URL Scheme 按钮、URL Scheme 文本、信任说明、元数据行。

## 已知限制 / 遗留

- 脚本只负责打开 `scripting://import_scripts` URL Scheme；最终安装确认、下载与覆盖逻辑由 Scripting App 处理。
- 不检测本机是否已安装或版本是否更新。
- 未验证条目走 GitHub 目录导入，首次安装需联网；受 GitHub 可达性影响。
- 缓存为整个 registry 快照，暂未做按条目增量更新。

## 2026-12-19 18:40 UI / 交互优化（v1.1.0）

### 列表页

- 分段筛选标签显示实时数量：`全部 72 / 官方 8 / 未验证 64`；索引信息行前置时钟图标。
- 每行新增蓝色胶囊「安装」按钮，直接在列表内触发 URL Scheme 安装（保留行主体进入详情、长按上下文菜单安装）。
- 信任徽章改为带底色的胶囊（官方蓝 / 社区青 / 未验证橙）；分组标题数量改为胶囊计数。
- 刷新中工具栏按钮替换为 `ProgressView`；缓存刷新失败提示改为带图标与重试按钮的橙色提示卡。
- 搜索无结果时展示圆形图标、提示与「清除筛选」快捷按钮；错误页改为圆形图标 + 强调样式重试按钮。

### 详情页

- 头部重设计：64pt 图标、`title2` 名称、信任胶囊 + 版本、作者行与完整摘要。
- 安装区：全宽蓝色主按钮「通过 URL Scheme 安装」，下方并排「复制链接」「查看源码」两个半宽次要按钮（复制成功变绿显示已复制）。
- 信任说明改为带底色/图标的 callout 卡片（官方蓝 / 未验证橙）。
- 元数据行加 SF Symbol 前置图标。
- 能力与权限分别用 `FlowLayout` + 本地化标签胶囊展示（新增 `labels.ts`：能力 14 项、权限 21 项中英映射与符号；未知项回退原始 ID）。
- 安装资源与 URL Scheme 归入独立「安装信息」分区。

### 改动文件

- `components.tsx`（重写 UI）、`index.tsx`（筛选计数/提示卡/空态/刷新状态）、`strings.ts`（新增文案与信任底色）、新增 `labels.ts`、`script.json` 版本 `1.1.0`。

### 验证

- `get_typescript_diagnostics` → 无错误。
- `scripting-ts project "Script Library"` 截图确认：筛选计数、信任胶囊、行内安装按钮、分组计数均正常渲染。
- `preview_ui` 预览详情页与 `FlowLayout` 胶囊布局：全宽安装按钮、次要按钮、callout、图标元数据行、能力/权限胶囊正常渲染。

## 2026-12-19 18:55 标签背景修复 + i18n（v1.2.0，参考 Redact）

### 标签背景圆角 / 矩形重叠

- 原因：标签使用半透明 `rgba(...)` 胶囊底色，在小尺寸下叠加列表背景与压缩后出现“圆角胶囊 + 矩形底”重叠观感。
- 修复：所有胶囊/圆角标签改为不透明自适应色 `DynamicShapeStyle` + `shape: "capsule"`：
  - 蓝（官方/能力）：`#E3F0FF`（light）、`#102F4F`（dark）
  - 橙（未验证/权限）：`#FFEBD6`、`#3B2A10`
  - 中性（计数/次要按钮）：`#E9E9EE`、`#3A3A3C`
  - 社区青：`#DDF7F3`、`#0F332F`
- 涉及：`TrustBadge`、`QuickInstallButton`、`SectionHeader` 计数、`TagChip`、信任说明 callout、次要操作按钮。

### i18n（参考 `scripts/Redact`）

- 新增 `settings.ts`：`LanguagePreference = "system" | "zh" | "en"`，`AppSettings` 持久化到 Storage `script-library.settings.v1`。
- 新增 `i18n.ts`（取代 `strings.ts`）：
  - 模块级 `activePreference`，`setLanguagePreference`、`currentLanguage`、`t(key, params?)`（支持 `{name}` 占位符替换）。
  - 系统语言用 `Device.systemLanguageTag.toLowerCase().startsWith("zh")`。
  - 全部 UI 文案改为 `t(...)`，索引信息改用 `t("indexInfo", { version, time, count })`。
  - 保留 `localize`（registry 数据本地化）、`formatDateTime`、`formatSize`、`trustTone`。
- 新增设置页 `SettingsSheet`（从工具栏齿轮按钮打开，`sheet` 绑定在列表上）：
  - 「通用 → 界面语言」行（globe 图标 + `Menu` 三选项：跟随系统 / 简体中文 / English，当前项带 checkmark），与 Redact 一致。
  - 切换语言：`setLanguagePreference` + 保存设置 + `setLang(currentLanguage())` 触发全局重渲染。
  - 「关于 → 索引来源」与版本 footer（读取 `Script.metadata.version`）。
- `script.json` 升级 `1.2.0`；继续保留 `localizedNames` / `localizedDescriptions`。

### 验证

- `get_typescript_diagnostics` → 无错误。
- 主界面截图：工具栏齿轮 + 刷新、标题、搜索栏、标签胶囊均正常，标签无矩形重叠。
- 详情页预览：信任胶囊、蓝色胶囊标签正常。
- 设置页预览：界面语言行（跟随系统）、索引来源与 footer 正常渲染。
- 标签预览：能力/权限胶囊与三种信任徽章均为干净圆角胶囊。

## 2026-12-19 20:10 第三方措辞与行内安装按钮位置（v1.2.1）

- 所有 UI 文案中将「未验证 / Unverified」改为「第三方 / Third-party」（数据层 trust 值 `unverified` 不变）：筛选、分组标题、信任徽章、安装前确认弹窗、说明文案。
- 列表行不再用 `NavigationLink` 自动 chevron：改为 `List.navigationDestination` + 行内 Button 控制 push，行布局变为 `内容（可点开详情） / 安装胶囊 / chevron.right`，安装按钮位于 chevron 左侧。
- `script.json` 版本 `1.2.1`。
- 验证：`get_typescript_diagnostics` 无错误；主界面截图确认 `Install` 在 chevron 左侧；i18n 输出检查确认中英文均使用「第三方 / Third-party」。
