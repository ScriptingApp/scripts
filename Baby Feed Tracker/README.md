# Baby Feed Tracker

A bilingual (English / 简体中文) baby care log for the Scripting app. Record feeding, sleep, diapers and health events in one tap, keep multiple phones in sync through a shared iCloud store, and watch today's summary on a home-screen widget.

## Features

- **17 record types** — breast milk, nursing, formula, unknown milk, solids, water, sleep, pee, poop, spit-up, crying, medicine, supplement, temperature, vaccine, milestone, plus growth entries (length / weight / head).
- **Fast entry** — slider + quick values sized per type, one-tap presets, and the add sheet remembers your last type, unit and amounts.
- **Overview + daily detail** — today's totals, a daily milk trend chart, a collapsible baby card, and a per-day timeline where any entry can be deleted.
- **History** — flattened list of every event and measurement, with inline editing (type, amounts, name, note, date) and deletion.
- **Home-screen widget** — small / medium / large layouts, transparent-mode aware, plus quick-add deep links into the add sheet. Renders from a local snapshot first, then verifies against iCloud in the background.
- **Pull to refresh** on the home screen forces a fresh read from CloudKit.
- **Bilingual UI** — follows the system language, English is the fallback; all dates, units, counts and relative times are localized too.

## Data storage

Records live in a `CloudSharedData` store (CloudKit), so family members can each record from their own phone:

```ts
// src/store.ts
export const cloudStoreId = "…"
```

That UUID is bound to the author's iCloud store. To use the script for your own family, replace it with a store you created in **Settings → iCloud Shared Data**, then share it with the other phones.

## Project layout

```text
Baby Feed Tracker/
├── script.json               # metadata, permissions, localized name/description
├── index.tsx                 # main app entry
├── home_screen_default_ui.tsx# Home tab entry
├── widget.tsx                # widget entry (snapshot first, then sync)
└── src/
    ├── i18n/                 # en.ts (canonical) + zh.ts (typed by I18nData)
    ├── store.ts              # CloudSharedData read/write, widget snapshot
    ├── format.ts             # labels, units, aggregates
    ├── hooks/                # single data source for the views
    ├── components/           # cards, tab bar, glass buttons
    └── widget/               # sizes, model, palette
```

## Notes

- The UI language is decided once at startup from `Device.systemLocale`; changing the system language takes effect after reopening the script (the widget picks it up on its next reload).
- Existing records keep whatever text was entered at the time, so a mixed-language history is expected after switching languages.
- Requires iOS with the `cloudSharedData` permission; the first run asks for iCloud shared-data access.

## License

MIT
