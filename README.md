# Scripting App Scripts

A curated collection of scripts for the **[Scripting app](https://scripting.fun/)**. Each directory is a ready-to-import script project that can run natively in Scripting on iPhone, iPad, or Mac.

## Available Scripts

| Script | Description | Import |
| --- | --- | --- |
| [Loopback](./Loopback) | Pair an iOS device and prepare a native RSD tunnel for other Scripting scripts. Pairing credentials stay only in Loopback's Keychain; client scripts use `ScriptSession` to request status or open the tunnel, then call `VPN.localDevVPN.attachRSDTunnel()` to obtain their own handle. The UI supports Chinese and English, with English as the fallback. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Floopback.scripting%22%5D) |
| [Video to Live Photo](./Video%20to%20Live%20Photo) | Choose a video from Photos, adjust the cover moment and duration, then create and save a Live Photo directly to your library. The interface automatically follows the device language (English or Chinese). | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fvideo-to-live-photo.scripting%22%5D) |
| [Apply Scripting TestFlight](./Apply%20Scripting%20TestFlight) | Apply for Scripting TestFlight access with a purchase receipt, Scripting Pro status screenshot, and App Store five-star review screenshot. Receipt OCR extracts the Apple ID email and order number, asks you to confirm both match the receipt (wrong details mean no invitation), then opens a prefilled Mail draft with all three screenshots attached. The interface supports Chinese and English, with English as the fallback. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fapply-scripting-testflight.scripting%22%5D) |
| [Border Beam](./Border%20Beam) | An animated comet of light that orbits the border of any view — prompt cards, search bars, buttons or plain content. One Metal `colorEffect` pass, three styles, eight palettes, direction / intensity / speed and an `active` fade. Ships a precompiled `.metallib`, so it runs as-is. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fborder-beam.scripting%22%5D) |
| [VTuber Music](./VTuber%20Music) | Discover VTuber artists, releases and songs, and open music services. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fvtuber-music.scripting%22%5D) |
| [VTuber Now](./VTuber%20Now) | Follow live streams, upcoming shows and clips with local reminders. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fvtuber-now.scripting%22%5D) |
| [Xcode Localizable Translation](./Xcode%20Localizable%20Translation) | Translate Xcode `Localizable.xcstrings` files in-app, or expose the same AI provider through a local HTTP API (plain text, full file, async jobs). Supports background/headless `Script.run` mode and Chinese/English UI. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fxcode-localizable-translation.scripting%22%5D) |
| [Toki](./Toki) | Local-first account and token manager: organize email/phone identities, app accounts, API keys and access tokens with a relationship graph, privacy mask, encrypted Gist/Gitee sync and offline use. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Ftoki.scripting%22%5D) |
| [Baby Feed Tracker](./Baby%20Feed%20Tracker) | Log 17 kinds of baby care events — milk, nursing, solids, sleep, diapers, spit-up, crying, medicine, temperature, vaccines, milestones and growth — with a type-aware form that remembers your last setup. Records sync through a shared iCloud store so several phones can log for the same baby, a home-screen widget shows today's totals, a timeline and quick-add shortcuts, and the UI supports Chinese and English, with English as the fallback. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fbaby-feed-tracker.scripting%22%5D) |
| [Redact](./Redact) | Redact sensitive info in screenshots before sharing — Vision OCR plus local rules (phone, ID, bank card, email, URL, plate…) and optional on-device Apple Intelligence, covered with mosaic / solid / blur. Fully on-device; supports Share Sheet input and Chinese / English UI. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fredact.scripting%22%5D) |
| [Script Library](./Script%20Library) | Browse the unified Scripting registry for official and automatically discovered third-party scripts, sort by first listing, updates, downloads or stars, inspect trust and access changes, and install entries through Scripting's URL Scheme. The UI supports Chinese, Traditional Chinese, and English on iPhone, iPad, and Mac. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FBlackCCCat%2Fscripts%2Ftree%2Fmain%2FScript%20Library%22%5D) |
| [Script Quick Search](./Script%20Quick%20Search) | A global-shortcut floating launcher for Scripting for Mac. Search installed scripts by name with fuzzy and multi-word matching, then run one with the keyboard or a click; each row shows the script’s own color and SF Symbol icon. An empty query shows up to three recently used scripts (with a Clear button) above the full list. The Liquid Glass search field doubles as the drag handle, and the panel remembers where you moved it. The UI supports Chinese and English (other languages fall back to English). | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fscript-quick-search.scripting%22%5D) |
| [Microterm in Scripting](./Microterm%20in%20Scripting) | Run ARM64 Debian or Alpine locally with a bilingual terminal, a headless `ScriptSession` service and device IPv4 TCP (Fake-IP enabled for trusted VPNs by default). Switch on restart; each system has its own disk and automatic snapshots, with a shared `/workspace`. Keep OPFS or opt into a separate experimental 8–128 GiB native sparse disk (logical size, no automatic data migration). Configurable RAM up to 3 GiB (experimental, device-dependent). Back up before switching disks or resizing. Check & Repair Runtime in settings can replace incompatible components without resetting disks or `/workspace`. Check command outcomes and query late results by ID without rerunning the job. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fmicroterm-in-scripting.scripting%22%5D) |
| [DashBoard-Kit](./DashBoard-Kit) | One widget, 15+ dashboards switched by widget parameter: China Mobile/Unicom, Loon & Quantumult X (traffic, modes, proxy nodes), Media Nexus (MoviePilot/Emby), DeepSeek, Codex, Antigravity, WorkBuddy, Magpie, qBittorrent and fuel prices. Unified settings, Keychain credentials, AppIntent refresh. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fdashboard-kit.scripting%22%5D) |
| [Fuel Price](./Fuel%20Price) | Real-time China fuel prices for all provinces with NDRC adjustment calendar, price-change forecast, auto-location or custom province, multiple widget styles and silent refresh. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Ffuel-price.scripting%22%5D) |

## Importing Scripts

Select **Import** to install a single script from the [latest release](https://github.com/ScriptingApp/scripts/releases/latest). Select the script name to browse its source instead.

To import manually or set a remote source for updates, use the script’s stable `.scripting` URL. For example:

```text
https://github.com/ScriptingApp/scripts/releases/latest/download/video-to-live-photo.scripting
```

Paste the URL into [Import Scripts](https://scripting.fun/import_scripts), generate the link, open it in Scripting, and confirm the import. Keep `latest/download` in the URL rather than copying a version-specific or redirected download link. Existing installations linked to a GitHub directory do not switch automatically; change the remote source in the script’s settings to use the `.scripting` package.

## Machine-readable registry

One public index lists both official scripts and automatically discovered third-party scripts:

```text
https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json
```

The same merged file is uploaded with every release as a compatibility alias:

```text
https://github.com/ScriptingApp/scripts/releases/latest/download/registry.json
```

The top level records `schemaVersion: 1`, a strictly increasing integer `version`, `generatedAt`, `officialUpdatedAt`, `name`, `homepage`, `discover: { topic, generatedAt, count }`, and `scripts`. Every entry carries a `trust` marker:

- `official` — built from `distribution.json` and each script's `script.json`; entries include `package` (`url`, `sha256`, `size`), `reviewedAt`, and a deterministic `treeSha256` (`sha256`) of the script directory. `distribution.json` remains the source of truth for stable IDs.
- `unverified` — discovered automatically from GitHub topic `scripting-script`; entries carry `repo`, `ref`, `path`, `sourceUrl`, `repoStars`, and `repoPushedAt` instead of a hosted package. Examine the source before installing. (`community` is reserved for future reviewed third-party entries.)

Official entries come first, followed by discovered scripts in descending star order. Each script has a stable `id` based on the official distribution ID or the GitHub repository ID and manifest slug. Official slugs take priority. A conflicting community slug receives a deterministic suffix, with its source value retained in `originalSlug`.

### Dates and changes

- `addedAt` is the first known listing in this index. Historical discovery and registry snapshots supply the initial dates.
- `updatedAt` uses the last commit affecting the script directory (`updatedAtSource: "commit"`). When that lookup fails, it uses the time the scanner observed changed content (`"observed"`) and retries the lookup later. Repository pushes, star counts and downloads have separate fields.
- `versionUpdatedAt` records when a version change was observed. `previousVersion`, `changeType`, `changeDetectedAt` and `metadataUpdatedAt` describe the most recent changes. A missing or invalid version uses `0.0.0` with `versionSource: "fallback"`.
- `accessChanges` and `accessChangedAt` retain the latest changes to declared permissions and detected capabilities. These fields do not establish which permissions the script uses at runtime.
- Optional fields include declared platforms, minimum versions, metadata languages, dependencies, README and changelog links, file count, source size and commit details. Clients should handle omitted fields. Strict validators should use the updated [registry schema](./schemas/registry.schema.json) and [discovery schema](./schemas/discover.schema.json).

### Scanning and installation

[Discovery](./.github/workflows/discover.yml) targets two scans per hour. It checks each branch head, reuses parsed entries while the source and parser are unchanged, and checks up to 20 recent releases per repository. A unique matching published `.scripting` or `.zip` asset can supply a release URL, size, download count and GitHub-provided SHA-256. A directory remains the fallback. Third-party releases remain unverified.

GitHub may delay or drop scheduled events. The workflow requests four opportunities each hour and skips scheduled runs within 25 minutes of the previous successful scan's start. The Actions summary shows the actual interval. Maintainers can run the workflow from Actions or send a `refresh-script-index` repository dispatch to refresh immediately. Both bypass the time check.

The discover branch stores scan history, last successful sightings and failures in `scan-state.json`. An incomplete search aborts publication. A transient repository failure retains the last known entries with installation disabled. Three consecutive complete searches missing the repository remove the entries. Invalid projects are skipped. Unchanged public results keep their version and publication date. The workflow writes scan counts to the Actions summary.

[Release](./.github/workflows/release.yml) rebuilds official packages on pushes to main and preserves the community section. Both workflows serialize updates to the registry branch.

### Download statistics

GitHub counts downloads, including updates, repeat downloads and automated checks. Directory imports are outside these counts. The following optional fields apply to both official and community scripts.

| Field | Meaning |
| --- | --- |
| `downloadCount` | Downloads of the currently selected package, identified by `releaseAssetId`. |
| `peakDownloadCount` | Highest observed download count for any single package of this script. |
| `totalDownloadCount` | Sum of the highest observed count for each distinct GitHub asset ID. |
| `downloadCount7d`, `downloadCount30d` | Positive changes observed during the trailing 7 or 30 days, grouped by UTC scan time. |
| `downloadTrackedSince` | First available observation for this script. Shorter histories cover only the observed part of a window. |

The scanner keeps per-asset maxima in `discover/scan-state.json` under the stable script ID. A replaced file gets a new asset ID even when its release tag, version and filename stay the same. Older packages can contribute to statistics without becoming install candidates. An official release records outgoing packages before cleanup. A deleted package or one outside the release feed retains its last observed maximum.

The first migration replays both branches' historical indexes. A first reading establishes a baseline unless a package was created during the observed interval. When backfilling such a package across multiple scans, its initial count is dated to its creation to avoid a spike on migration day. Recent counts appear after a second measurement. A missing count means unknown and a measured zero remains zero. Packages deleted before any observation and downloads between the last observation and deletion cannot be recovered. Download changes do not mark scripts as updated.

### Script Library

Script Library requests `registry.json` from the upstream `ScriptingApp/scripts` registry branch on launch and refresh. If that request fails, it tries the latest release of the same repository. The script keeps the current index in memory for the session. It stores preferences and viewed revisions for update reminders. Opening an import link never marks a script as installed. Opening a README fetches it from GitHub on demand.

The iOS and Mac catalogs offer weekly and monthly trends, peak, total and current package rankings. Featured Today cards show the peak for one package, or the current package count when only that is available. The existing downloads preference follows the same fallback. Missing metrics sort after measured values. The menu hides rankings with no data in the index.

### Publishing external scripts

Third-party authors do not need a pull request. To be discovered, a repository must be public, not a fork and not archived, and tagged with the GitHub topic **`scripting-script`**:

- **Single script** — put `script.json` and its entry file (default `index.tsx`) at the repository root; or
- **Multiple scripts** — add a root `scripting-repo.json` listing each script directory:

```json
{
  "schemaVersion": 1,
  "scripts": [
    { "slug": "focus-timer", "path": "scripts/focus-timer", "tags": ["productivity"] },
    { "slug": "notes", "path": "scripts/notes" }
  ]
}
```

Each listed directory has its own `script.json`, entry file, and optional capability files. `tags` is an optional per-script list of up to 8 lowercase tags. Discovered scripts are validated and hashed with the same `treeSha256` algorithm as official entries before they are added to the merged registry.

## Contributing

Each script is a self-contained directory with at least:

```text
Script Name/
├── script.json   # Script metadata
└── index.tsx     # Main entry point
```

Keep scripts self-contained, use Scripting APIs only where practical, and include user-facing documentation or a concise in-app workflow.

Register each new script in [distribution.json](./distribution.json) as `"stable-id": "Script Name"` and add its Import link to the table. If a directory moves, change only the directory value and the source link. Never rename or reuse a published ID: it determines the `.scripting` filename. Removing a directory and its mapping removes that package from the next release and breaks its latest download link.

Pushes to `main` trigger [Release .scripting packages](./.github/workflows/release.yml). The workflow packages every registered directory without rewriting its files, verifies the uploads before publishing, and retains the three most recent automated releases. Reserve **Latest** for these complete releases.

## License

Unless otherwise noted, this repository is licensed under the [GNU General Public License, version 3 only](./LICENSE) (`GPL-3.0-only`).

Separately licensed projects and third-party dependencies retain their own licenses and copyright notices. This change does not revoke permissions previously granted under the MIT License.
