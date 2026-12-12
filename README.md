# Pharmacy Downtime Tracker

Track medication inventory during pharmacy system (PIMS) downtime. Scan barcodes, set quantities and source (SMS/WMS), and export the results to CSV.

Originally built as a Claude artifact ([source](https://claude.ai/public/artifacts/14fa9445-ff75-4ad2-8b69-055dc48d0280)).

## Features

- Pharmacy location selector (Harborview, Montlake, Northwest)
- Barcode scan entry with quantity and "pulled from" (SMS/WMS). Enter records a scan; Tab also records when the barcode field has text (for scanners that send Tab). "Pulled from" keeps its last value
- NDC parsing from UPC-A, EAN-13, GS1 DataMatrix / GS1-128 (with lot, expiration and serial), hyphenated NDCs, and plain 10- or 11-digit NDCs, with check-digit validation
- Drug names, strength, dosage form, labeler and pack size from the FDA NDC Directory, offline or online (see below)
- Units per package and total units (for example "3 packages = 12 syringes (0.5 mL each)")
- Summary by NDC, so serialized DataMatrix scans of the same drug add up together
- Editable scan history, undo last scan, and per-scan delete
- CSV export with totals and the detailed scan history. Cells are protected so a value can't run as a spreadsheet formula
- A reminder when scans haven't been exported, and a warning before closing the tab
- Save Backup / Restore Backup to move a session to another computer

## Offline and connected modes

**Offline drug list.** A GitHub Action (`.github/workflows/ndc-snapshot.yml`) downloads the FDA NDC Directory every Monday, compacts it and publishes it to this repo's `ndc-data` branch. The FDA directory only lists active products; the list also leaves out what a pharmacy never scans: unfinished products (bulk ingredients, material for further manufacturing), export-only products and sample packages (see `excludeReason` in `src/lib/snapshotFormat.js`). The app downloads it whenever it's connected and stores it on the device, so drugs are named with no network from the first scan.

**The list stays on the device** (IndexedDB) until a newer one replaces it, so it works offline days or weeks after the last download. The app asks the browser to keep its data permanently; Chrome and Edge agree for installed apps, so install it from the address bar on each pharmacy computer. Settings shows whether storage is permanent. Clearing browsing data, or a private window, removes it.

**Local mode** needs no internet. Once the app has been opened once, it's installed as an offline web app. Scans, settings, the offline drug list and saved FDA results are stored on the device, so a reload or closed tab doesn't lose them.

**Connected mode** is on when "Look up drugs online (FDA)" is checked, the device has a network, and the lookup service actually answers. The app checks that last part itself (a network connection alone can be a hospital network that blocks outside sites, or a Wi-Fi sign-in page): every minute while it can't reach the service or scans are waiting, otherwise every 5 minutes, and right away when the network returns or the tab comes back to the front. A failed lookup also switches to local mode immediately.

Each scan is named from, in order: FDA results already saved on the device, the offline drug list, then (connected mode only) the FDA NDC Directory online, for NDCs newer than the list. Scans made offline are looked up automatically when connected mode returns.

Only NDC numbers are sent. Online lookups go through a small Cloudflare Worker relay (`worker/`) that holds the openFDA API key as a secret, so the key is never in this repo or the page. The relay only forwards NDC searches, only answers requests from the sites in its `ALLOWED_ORIGINS` list, limits each client to 120 lookups a minute, and caches results for a day. If you host the app somewhere new, add that site's address to `ALLOWED_ORIGINS` or online lookups will stay pending.

Someone can also enter their own [openFDA API key](https://open.fda.gov/apis/authentication/) under Settings; lookups on that device then go straight to openFDA.

Data is kept until you click **Clear All**, so clear it after exporting.

## Updates

When a new version is published, the app shows "A new version of the tracker is available" with an **Update now** button instead of reloading by itself, so an update never interrupts a scan.

## Run locally

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173). Offline support only works in a production build (`npm run build && npm run preview`) or when hosted over HTTPS.

## Test

```bash
npm test          # unit tests (test/)
npm run test:e2e  # browser tests (e2e/), with the network mocked
```

GitHub Actions runs both on every push (`.github/workflows/ci.yml`). To use an already-installed Chromium for browser tests, set `CHROMIUM_PATH`.

## Build

```bash
npm run build
```

The static site is written to `dist/`. Asset paths are relative, so it works from a subfolder.

## Live site

**https://uwmpharm.github.io/downtime-tracker/**

Every push to `main` builds and publishes it (`.github/workflows/pages.yml`). Open it once on each pharmacy computer while online; after that it works offline. Installing it from the browser's address bar (the install icon) adds it like an app.

## Design system

The UI uses [Astryx](https://astryx.atmeta.com) (Meta's open-source React design system) with a theme that extends Neutral with an indigo accent (`src/themes/downtime/`; rebuild with `npx astryx theme build src/themes/downtime/downtimeTheme.js` after editing). Each campus has a color, used for the pharmacy tag, the scan panel's tint and each scan: blue Harborview, purple Montlake, green Northwest (`src/lib/campuses.js`). The page is laid out on Astryx's `detail-page` template: a header with the title, a one-line connection status and the actions; the scan form and history in the main column; and a side panel with the medication summary, totals, and collapsed sections for downtime instructions, lookup settings and backup. On narrow screens the panel moves below the history.

Astryx's rules for this repo are in `AGENTS.md` (components handle layout; no raw `div`s, inline styles or custom CSS). Check the source with `npx astryx doctor --built src`, and look up a component's props with `npx astryx component <Name>`. The theme is wired in `src/astryx-themes.js` (generated by `npx astryx theme add neutral`); customize it by extending the theme, not with page-level styles.

## Project layout

```
src/
  App.jsx                 page layout and actions
  components/             ScanForm, ScanItem, SidePanel, UpdateBanner
  hooks/                  useScans (saved scans, export tracking), useConnectivity,
                          useDrugLookup (lookup queue), useOfflineDb (drug list sync)
  lib/                    ndc (barcode parsing), units (pack sizes), fda (online lookup),
                          offlineDb + snapshotFormat (offline drug list), exportCsv, backup,
                          scanStore (versioned scan storage), storage (localStorage/IndexedDB)
scripts/build-ndc-snapshot.mjs   builds the offline drug list
worker/                   Cloudflare Worker relay for FDA lookups
```

Saved scans carry a version number (`src/lib/scanStore.js`). When the scan format changes, add a step to `migrateScans` so data already on devices is upgraded.

## FDA lookup relay

The relay in `worker/` is deployed to Cloudflare by hand when its code changes (rarely). The openFDA key is a Worker secret and is never in this repo; change it in the Cloudflare dashboard (Workers & Pages > fda-ndc-proxy > Settings > Variables and Secrets) or with wrangler:

```bash
cd worker
npx wrangler deploy
npx wrangler secret put FDA_API_KEY   # paste the openFDA key when asked
```

## Stack

React, Vite, the Astryx design system (Neutral theme), lucide-react icons, vite-plugin-pwa for offline support, Playwright for browser tests, and a Cloudflare Worker for FDA lookups.
