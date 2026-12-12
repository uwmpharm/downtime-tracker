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

All data stays in the browser tab. Nothing is saved or sent anywhere, so export before closing or refreshing the page.

## Run locally

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Test

```bash
npm test
```

Unit tests for the barcode parser are in `test/ndc.test.js`.

## Build

```bash
npm run build
```

The static site is written to `dist/` and can be hosted anywhere, including GitHub Pages. Asset paths are relative, so it works from a subfolder.

## Stack

React, Vite, Tailwind CSS 3, and lucide-react icons.
