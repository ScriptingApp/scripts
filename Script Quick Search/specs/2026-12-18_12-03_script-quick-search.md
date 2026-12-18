# 脚本速搜（Script Quick Search）

路径：`<scripts>/脚本速搜/`　版本：1.3.0

## 背景

在 Mac 上通过全局快捷键唤起一个可拖动的液态玻璃浮动面板，输入关键字过滤 Scripting 已安装脚本，点击结果或用键盘（↑↓/PageUp/PageDown/回车）运行脚本。运行后面板关闭，目标脚本按普通方式启动。空输入时顶部展示可清空的「最近使用 3 个」，下方仍展示原来的完整脚本列表；搜索结果显示脚本自身配置的图标与颜色。

## 文件

| 文件 | 职责 |
|---|---|
| `script.json` | 项目元数据；声明 `permissions: ["fileSystem", "objcRuntime"]`（读取图标/颜色、拖动面板） |
| `index.tsx` | 入口：面板定位与持久化、`Navigation.presentPanel`、液态玻璃 UI、键盘/点击交互、拖动移动面板、`Script.run` 运行 |
| `matcher.ts` | 纯函数：规范化、子串/前缀/子序列模糊打分、多词 AND、按使用记录排序、最近使用前 N 个 |
| `metadata.ts` | 纯函数：`script.json` 的 icon/color 规范化、颜色亮度判断 |
| `catalog.ts` | `Script.list()` 刷新、文件权限、读取各脚本 `script.json` 的图标/颜色、Storage 缓存、使用记录与清空、面板位置持久化 |
| `i18n.ts` | 中英文界面文案；按系统语言选择，非中文系统一律回退英文 |

## 决策

- **唤起方式**：Mac 桌面脚本全局快捷键（脚本卡片右键 → Set Global Shortcut），快捷键直接运行 `index.tsx`。
- **i18n**：参考 Redact / Apply Scripting TestFlight 的做法，文案集中在 `i18n.ts` 的 `zh` / `en` 两张表（相同的 `CopyKey` 集合），`t(key, params)` 做 `{n}` 等占位符替换。语言检测依次读 `Device.systemLanguageTag`、`Device.systemLocale`、`Device.systemLanguageCode`，以小写 `zh` 开头选中文，其余语言（包括空值/异常）一律回退英文。界面上的提示、按钮、页脚、可访问性标签与运行失败弹窗均已本地化；内部 console 日志保持中文。
- **液态玻璃设计**：
  - 整个视图容器不做任何背景/玻璃（透明面板窗口），内容为一个透明根 `VStack(spacing: 10)`；不使用 `GlassEffectContainer`（其会把两个玻璃区域合成一层灰色底）。
  - 顶部是独立的圆角矩形搜索输入框卡片：`glassEffect={{ glass: UIGlass.regular(), shape: { type: "rect", cornerRadius: 18 } }}`，宽度撑满，可拖动。
  - 下方间隔 10 pt 是独立的脚本列表卡片（含滚动列表/空状态与页脚），使用相同的 `glassEffect` 与相同圆角 18，撑满剩余高度。
  - 「清空」「刷新」按钮使用 `buttonStyle="glass"`；选中行使用半透明 accent 填充。
- **可拖动（输入框容器）**：搜索框 HStack 容器绑定了 `DragGesture({ minDistance: 4 })`，不单独提供拖动条。历史问题：用 `details.translation` 驱动 `setFrameOrigin:` 时窗口移动会改变手势坐标基准，形成反馈回路导致窗口抖动（即使改用 `coordinateSpace` 也不行）。现改为拖动期间直接读屏幕固定的 `NSEvent.mouseLocation`：`onChanged` 以 `开始拖动时窗口 origin + (当前鼠标 − 开始鼠标)` 实时设置窗口位置，坐标未变化时跳过调用；`onEnded` 把位移换算为左上角坐标写入 `panelPosition.v1`（x += dx，y −= dy_up），下次唤起按该位置打开并夹回可见区域。如果 `objcRuntime` 权限未授予，拖动失败并在页脚提示。
- **最近使用 + 完整列表**：空输入时先显示「最近使用」标题、右侧玻璃「清空」按钮与最多 3 个最近运行过的脚本；下方显示「全部脚本」标题与其余脚本（按原排序，排除已在上方显示的最近项，避免重复）。键盘 ↑↓ 可在两个区域间连续选择，回车/点击运行。输入关键字后只显示完整搜索匹配结果。
- **清空最近使用**：点击 `清空` 调用 `Storage.remove("usage.v1")` 并把面板内 usage 状态置空，最近使用区域立即消失、列表恢复安装顺序；已安装脚本列表不受影响。
- **图标与颜色**：`Script.list()` 只返回名称/本地化名，因此刷新时逐个读取 `<iCloudDocuments>/scripts/<name>/script.json` 的 `icon` 与 `color`。`color` 兼容 `#RGB/#RGBA/#RRGGBB/#RRGGBBAA`、带空格的 `rgb()/rgba()/hsl()/hsla()`、系统色与关键字；浅色底自动改用深色图标。图标底座 32×32、圆角 10；无元数据时降级为按名称哈希色块 + 首字母。
- **列表缓存**：`Script.list()` 实测 3.3–5 s，首次无缓存时先立显面板并转圈，后台拉取；之后 Storage 缓存秒开（TTL 5 分钟，过期时面板打开期间后台刷新，关闭后最多等 8 s）。
- **搜索**：匹配 `name` 与 `localizedName`；NFKC 小写归一化、空格分词多词 AND，前缀 > 子串 > 子序列打分，整串匹配额外加分。
- **运行**：`Script.run({ name })`；Mac 上 `Safari.openURL` 不能路由 `scripting://`。关闭面板等 50 ms 再调用，等待目标结束或 30 s；失败 `Dialog.alert`。
- **权限**：`fileSystem` 用于读取图标颜色；`objcRuntime` 用于 `getClass("NSApplication")` 与 `send("setFrameOrigin:")` 移动面板。`Script.requestAccess` 未获授予时功能各自降级。

## 数据

- Storage `scriptCatalog.v2`：`{ at, entries: { name, localizedName, icon?, color? }[] }`
- Storage `usage.v1`：`{ [name]: { count, last } }`，最多 200 条；`清空` 时删除
- Storage `panelPosition.v1`：`{ x, y }` 面板左上角相对可用屏幕区域的拖动位置

## 验证

- `scripting-ts project "脚本速搜" --check`：`No TypeScript diagnostics.`
- 组件/权限相关静态检查：glassEffect、UIGlass、buttonStyle="glass"、DragGesture、AppKit getClass/NSObject 均通过类型检查。
- 面板冒烟：`scripting-ts project "脚本速搜" --timeout 12` 保持展示直至超时，无异常日志（玻璃视觉无法由自动化截图验证）。
- 早前已验证：`matcher.ts` 15 项、`metadata.ts` + `recentEntries` 30 项断言通过；缓存 313 条全部含 icon/color；`Script.run` 生命周期探针正常。
- 本次新增的 `clearUsage` / `loadPanelPosition` / `savePanelPosition` 存储测试（临时副本运行，已删除）：记录后清空 usage 为空、位置保存取整为 {x:12,y:31}，全部通过；`objcRuntime` 在自动化环境中实测返回 `granted: []`（权限未授予/被拒），因此拖动链路需在 App 设置中允许后人工验收。
- i18n 单元测试（临时副本运行，已删除）：`resolveLocale` 对 `zh_CN`/`zh-Hans-CN`/`zh-Hant-TW`/`ZH` 返回 zh，对 `en_US`/`ja_JP`/`fr-FR`/空串/undefined/null 返回 en；当前设备（`zh_CN`）下 `t()` 与占位符替换输出正确，全部通过。

## 已知限制

- 拖动依赖 `objcRuntime` 权限：需在 Scripting「设置 → 脚本权限 → 脚本速搜」允许 Objective-C 运行时（自动化验证时该权限处于拒绝状态）；未允许时页脚显示「允许 ObjC 运行时权限可拖动」，其余功能正常。
- `Script.list()` 与图标/颜色缓存 5 分钟内新增/修改的脚本需刷新或等过期才更新。
- 首次读取图标颜色需允许文件访问权限；拒绝时降级为首字母色块。
- 搜索不覆盖脚本描述，不支持拼音首字母。
- 界面仅提供简体中文与英文两套文案；中文系统（含繁体地区）使用中文文案，其他所有语言均使用英文文案，暂无手动切换入口。
- 首次运行某个目标脚本可能弹出一次脚本调用确认。
- 面板位置按拖动位移相对初始位置保存，多显示器/分辨率变化后可能被夹到主屏可见范围内。

## 发布

- 2026-12-18 已发布到 `ScriptingApp/scripts` main：目录 `Script Quick Search`，稳定 ID `script-quick-search`，提交 `fd3c3c52a8f32711a52219b3850cd6af26bb89f2`（作者 `Scripting Agent <agent@scripting.fun>`）。发布工作流 run 50234717450 已生成 release `scripts-50234717450-1`，包含 8 个 `.scripting` 资产，`latest/download/script-quick-search.scripting` 可下载（17112 字节）。
- 同步更新根 `README.md`（Available Scripts 表格行、Mac 简介、Script Quick Search quick start）与 `distribution.json`；脚本目录内附英文 `README.md`。
