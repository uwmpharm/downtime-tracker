# Pharmacy Downtime Tracker

Track medication inventory during pharmacy system (PIMS) downtime. Scan barcodes, set quantities and source (SMS/WMS), and export the results to CSV.

Originally built as a Claude artifact ([source](https://claude.ai/public/artifacts/14fa9445-ff75-4ad2-8b69-055dc48d0280)). The component in `src/PharmacyDowntimeTracker.jsx` comes from it, with a contact email address removed.

## Features

- Pharmacy location selector (Harborview, Montlake, Northwest)
- Barcode scan entry with quantity and "pulled from" (SMS/WMS); Enter or Tab records the scan
- NDC parsing from UPC-A, EAN-13, GS1 DataMatrix / GS1-128 (with lot, expiration and serial), hyphenated NDCs, and plain 10- or 11-digit NDCs, with check-digit validation
- Optional drug-name lookup: load the openFDA NDC JSON download or a CSV (`Barcode or NDC, Drug Name`). The database also settles which NDC layout (4-4-2, 5-3-2 or 5-4-1) a scanned 10-digit NDC uses
- Editable scan history, undo last scan, and per-scan delete
- Summary by NDC, so serialized DataMatrix scans of the same drug add up together
- CSV export with totals and the detailed scan history

## Local and connected modes

**Local mode** needs no internet. Once the app has been opened once, it's installed as an offline web app and opens with no network. Scans, settings, the loaded drug database and saved FDA results are stored on the device, so a reload or closed tab doesn't lose them. Drug names come from the loaded database (FDA NDC JSON or CSV) and from earlier FDA lookups.

**Connected mode** is on when "Look up drugs online (FDA)" is checked, the device has a network, and the lookup service actually answers. The app checks that last part itself (a network connection alone can be a hospital network that blocks outside sites, or a Wi-Fi sign-in page): every minute while it can't reach the service or scans are waiting, otherwise every 5 minutes, and right away when the network returns or the tab comes back to the front. A failed lookup also switches to local mode immediately. Any scan that isn't in the local database is looked up in the [FDA NDC Directory](https://open.fda.gov/apis/drug/ndc/) for its name, generic name, strength, dosage form, labeler and package description. Results are saved, so the same NDC resolves offline afterwards. Scans made while offline are looked up automatically when the connection returns.

Only NDC numbers are sent. Lookups go through a small Cloudflare Worker relay (`worker/`) that holds the openFDA API key as a secret, so the key is never in this repo or the page. The relay only forwards NDC searches, only answers requests from the sites in its `ALLOWED_ORIGINS` list, limits each client to 120 lookups a minute, and caches results for a day. If you host the app somewhere new, add that site's address to `ALLOWED_ORIGINS` or lookups will stay pending.

Someone can also enter their own [openFDA API key](https://open.fda.gov/apis/authentication/) under Settings; lookups on that device then go straight to openFDA.

### Relay setup

```bash
cd worker
npx wrangler deploy
npx wrangler secret put FDA_API_KEY   # paste the openFDA key when asked
```

Data is kept until you click **Clear All**, so clear it after exporting.

## Run locally

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173). Offline support only works in a production build (`npm run build && npm run preview`) or when hosted over HTTPS.

## Test

```bash
npm test
```

Unit tests for the barcode parser and FDA lookup are in `test/`.

## Build

```bash
npm run build
```

The static site is written to `dist/` and can be hosted anywhere, including GitHub Pages. Asset paths are relative, so it works from a subfolder.

## Stack

React, Vite, Tailwind CSS 3, lucide-react icons, and vite-plugin-pwa for offline support.
