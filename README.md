# Pharmacy Downtime Tracker

Track medication inventory during pharmacy system (PIMS) downtime. Scan barcodes, set quantities and source (SMS/WMS), and export the results to CSV.

Originally built as a Claude artifact ([source](https://claude.ai/public/artifacts/14fa9445-ff75-4ad2-8b69-055dc48d0280)). The component in `src/PharmacyDowntimeTracker.jsx` comes from it, with a contact email address removed.

## Features

- Pharmacy location selector (Harborview, Montlake, Northwest)
- Barcode scan entry with quantity and "pulled from" (SMS/WMS); Enter or Tab records the scan
- NDC parsing from common barcode formats (GS1 DataMatrix, UPC-A, PIMS, plain 10/11-digit)
- Optional drug-name lookup: load an FDA NDC JSON file or a CSV (`Barcode, Drug Name`)
- Editable scan history, undo last scan, and per-scan delete
- Summary by medication and totals
- CSV export with totals and the detailed scan history

All data stays in the browser tab. Nothing is saved or sent anywhere, so export before closing or refreshing the page.

## Run locally

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Build

```bash
npm run build
```

The static site is written to `dist/` and can be hosted anywhere, including GitHub Pages. Asset paths are relative, so it works from a subfolder.

## Stack

React, Vite, Tailwind CSS 3, and lucide-react icons.
