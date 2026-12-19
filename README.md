# Scripting App Scripts

A curated collection of scripts for the **[Scripting app](https://scripting.fun/)**. Each directory is a ready-to-import script project that can run natively in Scripting on iPhone, iPad, or Mac.

## Available Scripts

| Script | Description | Import |
| --- | --- | --- |
| [Loopback](./Loopback) | Pair an iOS device and prepare a native RSD tunnel for other Scripting scripts. Pairing credentials stay only in Loopback's Keychain; client scripts use `ScriptSession` to request status or open the tunnel, then call `VPN.localDevVPN.attachRSDTunnel()` to obtain their own handle. The UI supports Chinese and English, with English as the fallback. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Floopback.scripting%22%5D) |
| [Video to Live Photo](./Video%20to%20Live%20Photo) | Choose a video from Photos, adjust the cover moment and duration, then create and save a Live Photo directly to your library. The interface automatically follows the device language (English or Chinese). | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fvideo-to-live-photo.scripting%22%5D) |
| [Apply Scripting TestFlight](./Apply%20Scripting%20TestFlight) | Apply for Scripting TestFlight access with a purchase receipt, Scripting Pro status screenshot, and App Store five-star review screenshot. Receipt OCR extracts the Apple ID email and order number, asks you to confirm both match the receipt (wrong details mean no invitation), then opens a prefilled Mail draft with all three screenshots attached. The interface supports Chinese and English, with English as the fallback. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fapply-scripting-testflight.scripting%22%5D) |
| [Border Beam](./Border%20Beam) | An animated comet of light that orbits the border of any view — prompt cards, search bars, buttons or plain content. One Metal `colorEffect` pass, three styles, eight palettes, direction / intensity / speed and an `active` fade. Ships a precompiled `.metallib`, so it runs as-is. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fborder-beam.scripting%22%5D) |
| [Xcode Localizable Translation](./Xcode%20Localizable%20Translation) | Translate Xcode `Localizable.xcstrings` files in-app, or expose the same AI provider through a local HTTP API (plain text, full file, async jobs). Supports background/headless `Script.run` mode and Chinese/English UI. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fxcode-localizable-translation.scripting%22%5D) |
| [Baby Feed Tracker](./Baby%20Feed%20Tracker) | Log 17 kinds of baby care events — milk, nursing, solids, sleep, diapers, spit-up, crying, medicine, temperature, vaccines, milestones and growth — with a type-aware form that remembers your last setup. Records sync through a shared iCloud store so several phones can log for the same baby, a home-screen widget shows today's totals, a timeline and quick-add shortcuts, and the UI supports Chinese and English, with English as the fallback. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fbaby-feed-tracker.scripting%22%5D) |
| [Redact](./Redact) | Redact sensitive info in screenshots before sharing — Vision OCR plus local rules (phone, ID, bank card, email, URL, plate…) and optional on-device Apple Intelligence, covered with mosaic / solid / blur. Fully on-device; supports Share Sheet input and Chinese / English UI. | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fredact.scripting%22%5D) |
| [Script Quick Search](./Script%20Quick%20Search) | A global-shortcut floating launcher for Scripting for Mac. Search installed scripts by name with fuzzy and multi-word matching, then run one with the keyboard or a click; each row shows the script’s own color and SF Symbol icon. An empty query shows up to three recently used scripts (with a Clear button) above the full list. The Liquid Glass search field doubles as the drag handle, and the panel remembers where you moved it. The UI supports Chinese and English (other languages fall back to English). | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2FScriptingApp%2Fscripts%2Freleases%2Flatest%2Fdownload%2Fscript-quick-search.scripting%22%5D) |

## Loopback quick start

Run Loopback once to pair the device. After pairing, the page can be closed; the script remains available as a `ScriptSession` service. Other scripts do not need the pairing record or private keys:

```ts
const state = await ScriptSession.call({
  name: "Loopback",
  message: { command: "ensureTunnel" },
  timeout: 180000,
});

if (state.status !== "tunnel_open") {
  throw new Error(state.message ?? `Loopback is not ready: ${state.status}`);
}

const tunnel = await VPN.localDevVPN.attachRSDTunnel();
try {
  const services = await tunnel.listServices({ refresh: true });
  // Open RSD services from this script's own tunnel handle.
} finally {
  await tunnel.close();
}
```

See [Loopback/README.md](./Loopback/README.md) for the full protocol, bilingual documentation, service ownership rules, and a `DeviceServices` example.

## Border Beam quick start

`BorderBeam` wraps any content and draws the beam over its border:

```tsx
import { BorderBeam } from "./BorderBeam"
import { BeamPalette } from "./beam"

<BorderBeam colors={BeamPalette.spectrum} shape={{ kind: "rounded", radius: 26 }}>
  <Text padding={18}>Ask anything</Text>
</BorderBeam>
```

Styles are `large` (comet), `small` (tight ring) and `line` (sweep along the bottom edge);
shapes are `{ kind: "rounded", radius }`, `{ kind: "capsule" }` and `{ kind: "circle" }`.
The beam is one GPU pass: `shaders/BorderBeam.iphoneos.metallib` runs through SwiftUI's
`colorEffect`, so it needs iOS 18+ and `ShaderLibrary.getCapabilities().projectLibraries === true`.
After editing `shaders/BorderBeam.metal`, rebuild the library with
[metal-shader-build](https://github.com/thomfang/metal-shader-build); see
[Border Beam/README.md](./Border%20Beam/README.md) for the full prop list.

## Script Quick Search quick start

Script Quick Search is a Mac launcher. After importing, right-click its script card and choose **Set Global Shortcut** to record a shortcut. Keep Scripting running, then press the shortcut from any app to open the search field. Type to filter installed scripts; `↑` / `↓` select, `Return` runs, and `Esc` or clicking outside closes. Drag the search field to move the panel; its position is remembered. With an empty query, the three most recently used scripts appear above the full list and can be cleared. On first use, allow **Files** access for script icons and **Objective-C Runtime** access for dragging.

## Importing Scripts

Select **Import** to install a single script from the [latest release](https://github.com/ScriptingApp/scripts/releases/latest). Select the script name to browse its source instead.

To import manually or set a remote source for updates, use the script’s stable `.scripting` URL. For example:

```text
https://github.com/ScriptingApp/scripts/releases/latest/download/video-to-live-photo.scripting
```

Paste the URL into [Import Scripts](https://scripting.fun/import_scripts), generate the link, open it in Scripting, and confirm the import. Keep `latest/download` in the URL rather than copying a version-specific or redirected download link. Existing installations linked to a GitHub directory do not switch automatically; change the remote source in the script’s settings to use the `.scripting` package.

## Machine-readable registry

Every release also contains `registry.json`, generated from `distribution.json` and each script's `script.json` (schema version 1). Discovery clients can fetch:

```text
https://github.com/ScriptingApp/scripts/releases/latest/download/registry.json
```

Each entry records the stable `slug`, display/localized names and summaries, icon and color, author, version, capabilities, license, trust level (`official`), the `.scripting` package URL with its SHA-256 and size, and a deterministic `treeSha256` of the script directory. `distribution.json` remains the source of truth for stable IDs; the registry is rebuilt and verified on every push to `main` by [Release .scripting packages](./.github/workflows/release.yml), alongside the packages.

## Community discovery (unofficial)

Third-party scripts do not need a pull request. A scheduled workflow scans GitHub for repositories tagged with the topic **`scripting-script`** and publishes an unverified index at:

```text
https://raw.githubusercontent.com/ScriptingApp/scripts/discover/discover.json
```

To be discovered, a repository must be public, not a fork and not archived, and:

- **Single script** — put `script.json` and its entry file (default `index.tsx`) at the repository root; or
- **Multiple scripts** — add a root `scripting-repo.json` listing each script directory:

```json
{
  "schemaVersion": 1,
  "scripts": [
    { "slug": "focus-timer", "path": "scripts/focus-timer" },
    { "slug": "notes", "path": "scripts/notes" }
  ]
}
```

Each listed directory has its own `script.json`, entry file and optional capability files. The scanner validates every script, computes its `treeSha256`, marks it `trust: "unverified"`, and never merges it into the official `registry.json`. Entries from this file are sorted by repository stars; examine the source before installing. Discovery runs at most every 30 minutes via [Discover community scripts](./.github/workflows/discover.yml).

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
