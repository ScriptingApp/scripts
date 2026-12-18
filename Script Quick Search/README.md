# Script Quick Search (脚本速搜)

A global-shortcut floating launcher for **Scripting for Mac**. Press a shortcut from any app to search installed Scripting scripts by name, then run one by click or keyboard.

- English name **Script Quick Search**, Chinese name **脚本速搜**.
- UI supports Chinese and English; other languages fall back to English.
- Requires the Mac app with Liquid Glass support (macOS 26 or later) for the glass cards.

## Features

- **Fuzzy search**: matches the installed name and localized name; supports multiple words, prefixes, substrings and subsequences, with NFKC case/full-width normalization.
- **Keyboard and mouse**: `↑` / `↓` / `PageUp` / `PageDown` to select, `Return` or click to run, `Esc` or click outside to close.
- **Recent scripts and full list**: with an empty query, a **Recent** section shows up to three scripts you ran most recently, followed by the complete installed list. Clear the recent history with the **Clear** button.
- **Native script icons and colors**: reads each script's `icon` and `color` from its `script.json`; falls back to a deterministic initial badge when metadata is unavailable.
- **Draggable Liquid Glass panel**: drag the search field card to move the panel; the position is remembered for the next launch.
- **Fast reopen**: script list and metadata are cached in Scripting `Storage` and refreshed in the background (five-minute TTL), with a manual refresh button in the footer.

## Setup

1. In Scripting for Mac, right-click the **Script Quick Search** script card and choose **Set Global Shortcut**, then record a shortcut such as `⌥⌘Space`.
2. Keep Scripting running; the shortcut works while another app is active.
3. On first use, allow **Files** access (script icons and colors) and **Objective-C Runtime** access (dragging the panel). When running another script for the first time, choose **Always Allow This Call** in the script-call confirmation.
4. If the panel cannot be dragged, check **Settings → Script Permissions → Script Quick Search** and allow Objective-C Runtime.

## Permissions

- `fileSystem`: read installed scripts' `script.json` for their icon and color, and refresh the script catalog.
- `objcRuntime`: move the floating panel window while dragging the search field.

## Structure

```
Script Quick Search/
  script.json      project metadata and declared permissions
  index.tsx        entry: panel placement, Liquid Glass UI, input/keyboard/drag handling, run selected script
  matcher.ts       fuzzy scoring, filtering and recent-entry selection
  metadata.ts      icon/color normalization and luminance helper
  i18n.ts          Chinese/English UI strings; non-Chinese languages fall back to English
  catalog.ts       Script.list cache, metadata loading, usage history and panel position persistence
  specs/           implementation notes and verification records
```
