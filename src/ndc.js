// Barcode → NDC parsing for US drug packages.
//
// Background
// - A 10-digit NDC comes in three layouts: 4-4-2, 5-3-2 or 5-4-1. Without hyphens
//   the layout can't be known from the digits alone, so a 10-digit NDC can map to
//   up to three different 11-digit (5-4-2) NDCs. We return all three as candidates
//   and let the drug database pick the real one.
// - Barcodes never contain the 11-digit billing NDC. They carry the 10-digit NDC:
//     UPC-A (GTIN-12): 3 + NDC10 + check digit
//     EAN-13:          03 + NDC10 + check digit
//     GTIN-14:         indicator + 03 + NDC10 + check digit (GS1 DataMatrix / GS1-128, AI 01)
// - GS1 DataMatrix codes on DSCSA packages also carry expiry (17), lot (10) and
//   serial (21). Every unit's barcode is different because of the serial, so scans
//   must be grouped by NDC, not by the raw barcode text.

const GS = '\u001d';

// GS1 application identifiers we care about, with fixed lengths.
// Anything not listed is treated as variable length (ends at GS or end of data).
const FIXED_AI = {
  '00': 18, '01': 14, '02': 14,
  '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6,
  '20': 2,
};
const VARIABLE_AI = ['10', '21', '22', '30', '37', '240', '241', '250', '251', '400', '710', '711', '712', '713', '714', '715'];

/** GS1 mod-10 check digit for a string of digits (without the check digit). */
export function gs1CheckDigit(digits) {
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) {
    sum += Number(digits[i]) * w;
  }
  return String((10 - (sum % 10)) % 10);
}

export function hasValidCheckDigit(code) {
  return /^\d{8,14}$/.test(code) && gs1CheckDigit(code.slice(0, -1)) === code.slice(-1);
}

/** 11 digits → "12345-6789-01" */
export function formatNdc11(ndc11) {
  return `${ndc11.slice(0, 5)}-${ndc11.slice(5, 9)}-${ndc11.slice(9)}`;
}

/** The three possible 11-digit NDCs for a bare 10-digit NDC. */
export function ndc10Candidates(d10) {
  return [
    { layout: '4-4-2', ndc10: `${d10.slice(0, 4)}-${d10.slice(4, 8)}-${d10.slice(8)}`, ndc11: `0${d10}` },
    { layout: '5-3-2', ndc10: `${d10.slice(0, 5)}-${d10.slice(5, 8)}-${d10.slice(8)}`, ndc11: `${d10.slice(0, 5)}0${d10.slice(5)}` },
    { layout: '5-4-1', ndc10: `${d10.slice(0, 5)}-${d10.slice(5, 9)}-${d10.slice(9)}`, ndc11: `${d10.slice(0, 9)}0${d10.slice(9)}` },
  ];
}

/**
 * Normalize a hyphenated NDC ("1234-5678-90", "12345-678-90", "12345-6789-0",
 * "12345-6789-01") to 11 digits. Returns null if it isn't one of those shapes.
 */
export function normalizeHyphenatedNdc(text) {
  const m = String(text).trim().match(/^(\d{4,5})-(\d{3,4})-(\d{1,2})$/);
  if (!m) return null;
  const [, lab, prod, pkg] = m;
  if (lab.length + prod.length + pkg.length < 10) return null;
  return { ndc10: m[0], ndc11: lab.padStart(5, '0') + prod.padStart(4, '0') + pkg.padStart(2, '0') };
}

/** Normalize a product NDC ("1234-5678", "12345-678", "12345-6789") to 9 digits. */
export function normalizeProductNdc(text) {
  const m = String(text).trim().match(/^(\d{4,5})-(\d{3,4})$/);
  if (!m) return null;
  return m[1].padStart(5, '0') + m[2].padStart(4, '0');
}

/** NDC10 digits from a GTIN-12/13/14, or null if the GTIN isn't an NDC. */
function ndc10FromGtin(gtin) {
  const g14 = gtin.padStart(14, '0');
  return g14.slice(1, 3) === '03' ? g14.slice(3, 13) : null;
}

/** YYMMDD → YYYY-MM-DD (DD of 00 means end of month, kept as given). */
function formatGs1Date(yymmdd) {
  if (!/^\d{6}$/.test(yymmdd)) return yymmdd;
  return `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
}

/**
 * Parse a GS1 element string, either with parentheses "(01)...(17)..." or raw
 * "01...17...10..." with GS separators after variable-length fields.
 */
export function parseGs1(text) {
  const fields = {};
  const warnings = [];

  if (text.includes('(')) {
    const re = /\((\d{2,4})\)([^(]*)/g;
    let m;
    while ((m = re.exec(text))) fields[m[1]] = m[2].replace(new RegExp(GS, 'g'), '').trim();
    return { fields, warnings };
  }

  let s = text;
  const hadSeparators = s.includes(GS);
  while (s.length) {
    if (s[0] === GS) { s = s.slice(1); continue; }
    const ai2 = s.slice(0, 2);
    if (FIXED_AI[ai2]) {
      const len = FIXED_AI[ai2];
      fields[ai2] = s.slice(2, 2 + len);
      s = s.slice(2 + len);
      continue;
    }
    const ai = VARIABLE_AI.find((a) => s.startsWith(a));
    if (!ai) {
      warnings.push(`Unrecognized GS1 data: ${s.slice(0, 12)}`);
      break;
    }
    const end = s.indexOf(GS, ai.length);
    const value = end === -1 ? s.slice(ai.length) : s.slice(ai.length, end);
    fields[ai] = value;
    if (end === -1 && !hadSeparators && /^(10|21)$/.test(ai) && /(10|21)/.test(value)) {
      warnings.push('Scanner sent no group separators, so lot and serial may be run together');
    }
    s = end === -1 ? '' : s.slice(end + 1);
  }
  return { fields, warnings };
}

/**
 * Parse a scanned barcode.
 *
 * Returns {
 *   kind,        // 'gs1' | 'upc-a' | 'ean-13' | 'gtin-14' | 'ndc-hyphenated' | 'ndc11' | 'ndc10' | 'unknown'
 *   candidates,  // [{ layout, ndc10, ndc11 }]: one if the layout is known, up to three if not
 *   gtin, lot, expiry, serial,
 *   warnings,    // human-readable notes
 * }
 */
export function parseBarcode(raw) {
  const result = { kind: 'unknown', candidates: [], gtin: '', lot: '', expiry: '', serial: '', warnings: [] };
  if (!raw) return result;

  let s = String(raw).replace(/\r|\n/g, '').trim();

  // Symbology identifier added by many scanners: ]d2 DataMatrix, ]C1 GS1-128,
  // ]Q3 QR, ]E0 UPC/EAN, ]A0 Code 39, etc.
  s = s.replace(/^\][A-Za-z][0-9A-Za-z]/, '');

  // Some scanners prefix FNC1/GS before the first AI.
  s = s.replace(/^\u001d+/, '');

  const fromNdc10 = (d10, kind) => {
    result.kind = kind;
    result.candidates = ndc10Candidates(d10);
  };

  // 1. Hyphenated NDC typed or printed with hyphens: layout is known.
  const hyph = normalizeHyphenatedNdc(s);
  if (hyph) {
    result.kind = 'ndc-hyphenated';
    result.candidates = [{ layout: 'given', ndc10: hyph.ndc10, ndc11: hyph.ndc11 }];
    return result;
  }

  // 2. GS1 element string (DataMatrix / GS1-128).
  const looksGs1 = /^\(\d{2,4}\)/.test(s) || /^01\d{14}/.test(s);
  if (looksGs1) {
    const { fields, warnings } = parseGs1(s);
    result.warnings.push(...warnings);
    if (fields['01']) {
      result.kind = 'gs1';
      result.gtin = fields['01'];
      result.expiry = fields['17'] ? formatGs1Date(fields['17']) : '';
      result.lot = fields['10'] || '';
      result.serial = fields['21'] || '';
      if (!hasValidCheckDigit(result.gtin)) result.warnings.push('GTIN check digit is wrong; rescan');
      const d10 = ndc10FromGtin(result.gtin);
      if (d10) result.candidates = ndc10Candidates(d10);
      else result.warnings.push('GTIN does not contain an NDC (not a US drug code)');
      return result;
    }
  }

  // 3. Digits only from here on (spaces, hyphens and stray text removed).
  const d = s.replace(/\D/g, '');

  if (d.length === 12 && d[0] === '3') {
    if (!hasValidCheckDigit(d)) result.warnings.push('UPC check digit is wrong; rescan');
    result.gtin = d;
    fromNdc10(d.slice(1, 11), 'upc-a');
    return result;
  }
  if (d.length === 13 && d.startsWith('03')) {
    if (!hasValidCheckDigit(d)) result.warnings.push('EAN check digit is wrong; rescan');
    result.gtin = d;
    fromNdc10(d.slice(2, 12), 'ean-13');
    return result;
  }
  if (d.length === 14 && d.slice(1, 3) === '03') {
    if (!hasValidCheckDigit(d)) result.warnings.push('GTIN check digit is wrong; rescan');
    result.gtin = d;
    fromNdc10(d.slice(3, 13), 'gtin-14');
    return result;
  }
  if (d.length === 11) {
    result.kind = 'ndc11';
    result.candidates = [{ layout: '5-4-2', ndc10: '', ndc11: d }];
    return result;
  }
  if (d.length === 10) {
    fromNdc10(d, 'ndc10');
    return result;
  }

  result.warnings.push('Not a recognized drug barcode');
  return result;
}

/**
 * Build a lookup database.
 * Map keys: 'raw:<barcode>', 'ndc11:<11 digits>', 'ndc9:<9 digits>'.
 * Values: { name, ndc10 } where ndc10 is the FDA-formatted NDC if known.
 */
export function buildDatabaseFromFda(json) {
  const db = new Map();
  const products = Array.isArray(json) ? json : json.results || [];
  let packages = 0;
  for (const p of products) {
    const name = p.brand_name || p.generic_name || p.nonproprietary_name || '';
    if (!name) continue;
    const ndc9 = p.product_ndc && normalizeProductNdc(p.product_ndc);
    if (ndc9 && !db.has(`ndc9:${ndc9}`)) db.set(`ndc9:${ndc9}`, { name, ndc10: p.product_ndc });
    for (const pkg of p.packaging || []) {
      const n = pkg.package_ndc && normalizeHyphenatedNdc(pkg.package_ndc);
      if (!n) continue;
      db.set(`ndc11:${n.ndc11}`, { name, ndc10: n.ndc10 });
      packages++;
    }
  }
  return { db, count: packages };
}

/** CSV with a header row; column 1 = barcode or NDC, column 2 = drug name. */
export function buildDatabaseFromCsv(text) {
  const db = new Map();
  let count = 0;
  const lines = text.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cells = [];
    const re = /\s*("(?:[^"]|"")*"|[^,]*)\s*(?:,|$)/g;
    let m;
    while ((m = re.exec(line)) && m[0] !== '') {
      cells.push(m[1].replace(/^"|"$/g, '').replace(/""/g, '"').trim());
      if (re.lastIndex >= line.length) break;
    }
    const [code, name] = cells;
    if (!code || !name) continue;
    db.set(`raw:${code}`, { name, ndc10: '' });
    const parsed = parseBarcode(code);
    for (const c of parsed.candidates) {
      // A known layout (hyphenated, 11-digit) always wins over a guess.
      const exact = parsed.candidates.length === 1;
      if (exact || !db.has(`ndc11:${c.ndc11}`)) db.set(`ndc11:${c.ndc11}`, { name, ndc10: c.ndc10 });
    }
    count++;
  }
  return { db, count };
}

/**
 * Resolve a parsed barcode against the database.
 * Returns { drugName, ndc10, ndc11, matched } where matched is
 * 'package' | 'product' | 'barcode' | 'ambiguous' | 'none'.
 */
export function resolveNdc(raw, parsed, db) {
  const out = { drugName: '', ndc10: '', ndc11: '', matched: 'none' };
  const byRaw = db?.get(`raw:${String(raw).trim()}`);

  const hits = db ? parsed.candidates.filter((c) => db.has(`ndc11:${c.ndc11}`)) : [];
  if (hits.length === 1) {
    const entry = db.get(`ndc11:${hits[0].ndc11}`);
    return { drugName: entry.name, ndc10: entry.ndc10 || hits[0].ndc10, ndc11: hits[0].ndc11, matched: 'package' };
  }

  if (parsed.candidates.length === 1) {
    out.ndc11 = parsed.candidates[0].ndc11;
    out.ndc10 = parsed.candidates[0].ndc10;
  }

  if (byRaw) return { ...out, drugName: byRaw.name, matched: 'barcode' };

  // Package not in the DB: fall back to a product-level (9-digit) match for the name.
  if (db) {
    const productHits = [...new Set(parsed.candidates.map((c) => c.ndc11.slice(0, 9)))]
      .map((n9) => ({ n9, entry: db.get(`ndc9:${n9}`) }))
      .filter((h) => h.entry);
    if (productHits.length === 1) {
      const c = parsed.candidates.find((x) => x.ndc11.startsWith(productHits[0].n9));
      return { drugName: productHits[0].entry.name, ndc10: c.ndc10, ndc11: c.ndc11, matched: 'product' };
    }
  }

  if (parsed.candidates.length > 1) out.matched = 'ambiguous';
  return out;
}

/** The NDC text to show for a scan. */
export function displayNdc(parsed, resolved) {
  if (resolved.ndc10) return resolved.ndc10;
  if (resolved.ndc11) return formatNdc11(resolved.ndc11);
  if (parsed.candidates.length > 1) {
    return `${parsed.candidates[0].ndc11.slice(1)} (layout unknown)`;
  }
  return 'N/A';
}
