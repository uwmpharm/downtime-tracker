// CSV export: totals by NDC, then every scan.

import { quantityText } from './units.js';

/**
 * Quote a cell for CSV. Cells starting with = + - @ tab or CR are prefixed
 * with ' so a spreadsheet shows them as text instead of running a formula
 * (a typed drug name or odd barcode could otherwise do that).
 */
export function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * An ID made only of digits (11-digit NDC, GTIN, UPC, lot, serial). Excel
 * drops leading zeros from these and shows long ones as 3.00021E+11, so they
 * are written as ="00002143380", which Excel and Google Sheets show as text.
 * Safe as a formula because the value is digits only.
 */
const id = (value) => ({ id: String(value ?? '') });
function cell(value) {
  if (value && typeof value === 'object' && 'id' in value) {
    return /^\d+$/.test(value.id) ? `="${value.id}"` : csvCell(value.id);
  }
  return csvCell(value);
}

const row = (cells) => cells.map(cell).join(',');
// Digits only, no dashes; kept as text so leading zeros stay.
const ndc11Text = (n) => id(n ? n.replace(/\D/g, '') : '');
const unitsPer = (u) => (u ? `${u.count} ${u.unit}${u.measure ? ` (${u.measure})` : ''}` : '');

/**
 * Group scans by NDC (serialized 2D barcodes differ per unit, so not by barcode).
 * qty is the total in single units (tablets, vials...). mixedUnits is set when
 * scans of one NDC report different pack sizes.
 */
export function totalsByNdc(scans) {
  const totals = new Map();
  for (const scan of scans) {
    // Unresolved 10-digit NDCs (layout unknown) still group by their digits,
    // so a UPC and a DataMatrix of the same drug add up together.
    const key = scan.ndc11 || (scan.ndc && scan.ndc !== 'N/A' ? `ndc:${scan.ndc}` : '') || scan.gtin || scan.barcode;
    const t = totals.get(key) || { key, qty: 0, scans: 0, lastScanned: '', ndc: scan.ndc, ndc11: scan.ndc11, barcode: scan.barcode, drugName: '', units: scan.units, mixedUnits: false };
    t.qty += scan.qty;
    t.scans += 1;
    if (scan.timestamp > t.lastScanned) t.lastScanned = scan.timestamp;
    if (!t.drugName && scan.drugName) t.drugName = scan.drugName;
    if (!t.units && scan.units) t.units = scan.units;
    else if (scan.units && t.units && (scan.units.count !== t.units.count || scan.units.unit !== t.units.unit)) t.mixedUnits = true;
    totals.set(key, t);
  }
  return [...totals.values()];
}

/** "45 tablets" for a total. */
export function totalQuantityText(t) {
  return quantityText(t.qty, t.units);
}

/** "30 per package", "varies" or '' when unknown. */
export function packSizeText(t) {
  if (t.mixedUnits) return 'Varies';
  return t.units ? `${t.units.count} per package${t.units.measure ? ` (${t.units.measure} each)` : ''}` : '';
}

export function buildCsv(scans) {
  const lines = [row(['NDC', 'NDC 11-digit', 'Drug Name', 'Quantity', 'Unit', 'Units per Package'])];
  for (const t of totalsByNdc(scans)) {
    lines.push(row([t.ndc11 ? t.ndc : id(t.barcode), ndc11Text(t.ndc11), t.drugName, t.qty, t.units?.unit || '', t.mixedUnits ? 'varies' : unitsPer(t.units)]));
  }
  lines.push('', '', 'Detailed Scan History');
  lines.push(row([
    'Timestamp', 'Pharmacy', 'Barcode', 'NDC', 'Drug Name', 'Quantity', 'Unit', 'Pulled From', 'NDC 11-digit', 'GTIN', 'Lot',
    'Expiration', 'Serial', 'Generic Name', 'Strength', 'Dosage Form', 'Labeler', 'Units per Package', 'Name Source',
  ]));
  for (const s of [...scans].reverse()) {
    const info = s.info || {};
    lines.push(row([
      s.timestamp, s.pharmacy, id(s.barcode.replace(/\u001d/g, ' ')), s.ndc, s.drugName, s.qty, s.units?.unit || '', s.pulledFrom, ndc11Text(s.ndc11),
      id(s.gtin), id(s.lot), s.expiry, id(s.serial), info.generic, info.strength, info.form, info.labeler,
      unitsPer(s.units), s.nameEdited ? 'typed' : s.lookup,
    ]));
  }
  return lines.join('\n') + '\n';
}

/** Trigger a file download in the browser. */
export function downloadFile(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

/** Lowercase text and digits-only NDC forms for searching. */
const searchable = (...parts) => {
  const text = parts.filter(Boolean).join(' ').toLowerCase();
  return { text, digits: text.replace(/\D/g, '') };
};

/**
 * Does a scan or a total match the search? Matches drug name, NDC or barcode,
 * and NDCs with or without hyphens ("0002-1433" and "00021433" both match).
 */
export function matchesSearch(item, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const { text, digits } = searchable(item.drugName, item.ndc, item.ndc11, item.barcode, item.info?.generic);
  if (text.includes(q)) return true;
  const qDigits = q.replace(/\D/g, '');
  return qDigits.length >= 3 && /^[\d\s-]+$/.test(q) && digits.includes(qDigits);
}
