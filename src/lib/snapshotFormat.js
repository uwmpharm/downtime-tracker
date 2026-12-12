// Compact format for the offline drug list, built from the FDA NDC Directory
// bulk download (https://open.fda.gov/apis/drug/ndc/download/).
//
// v2:
// {
//   v: 2,
//   generated: ISO time, exportDate: FDA export date,
//   products: [[productNdc, name, generic, strength, form, labeler], ...],
//   packages: [[ndc11, productIndex, layout, unitCount, unit, measure], ...]
// }
// layout says how the 10-digit NDC is split (see LAYOUTS), so the hyphenated
// NDC is rebuilt from the 11 digits instead of being stored twice.
//
// Shared by the build script (Node) and the app (browser), so both agree on the shape.

import { normalizeHyphenatedNdc, normalizeProductNdc } from './ndc.js';
import { parsePackageUnits } from './units.js';

export const SNAPSHOT_VERSION = 2;

// Rebuild the FDA-formatted NDC from 11 digits.
const LAYOUTS = [
  (d) => `${d.slice(1, 5)}-${d.slice(5, 9)}-${d.slice(9)}`, // 0: 4-4-2
  (d) => `${d.slice(0, 5)}-${d.slice(6, 9)}-${d.slice(9)}`, // 1: 5-3-2
  (d) => `${d.slice(0, 5)}-${d.slice(5, 9)}-${d.slice(10)}`, // 2: 5-4-1
  (d) => `${d.slice(0, 5)}-${d.slice(5, 9)}-${d.slice(9)}`, // 3: 5-4-2 (given as 11 digits)
];
const LAYOUT_OF = { '4-4-2': 0, '5-3-2': 1, '5-4-1': 2, '5-4-2': 3 };

export function layoutOf(ndc10) {
  return LAYOUT_OF[ndc10.split('-').map((p) => p.length).join('-')] ?? 3;
}
export function ndc10From(ndc11, layout) {
  return (LAYOUTS[layout] || LAYOUTS[3])(ndc11);
}

/**
 * What a pharmacy will never scan, so it's left out of the offline list.
 * (Discontinued products are already removed from the FDA directory itself.)
 */
export function excludeReason(product, pkg) {
  if (product.finished === false) return 'unfinished'; // bulk ingredients, material for further manufacturing
  if (product.marketing_category === 'EXPORT ONLY') return 'export only';
  if (pkg?.sample === true) return 'sample';
  return '';
}

function strengthOf(p) {
  return (p.active_ingredients || []).map((a) => `${a.name} ${a.strength}`.trim()).join(', ');
}

/** Build a snapshot from the FDA bulk JSON ({ meta, results }). */
export function buildSnapshot(fdaJson, { exportDate = '', generated = new Date().toISOString() } = {}) {
  const products = [];
  const packages = [];
  const excluded = {};
  const count = (reason, n = 1) => { excluded[reason] = (excluded[reason] || 0) + n; };

  for (const p of fdaJson.results || []) {
    const name = p.brand_name || p.generic_name || '';
    if (!p.product_ndc || !normalizeProductNdc(p.product_ndc) || !name || !p.packaging?.length) continue;
    const productReason = excludeReason(p);
    if (productReason) { count(productReason, p.packaging.length); continue; }

    const index = products.length;
    let kept = 0;
    for (const pkg of p.packaging) {
      const reason = excludeReason(p, pkg);
      if (reason) { count(reason); continue; }
      const n = normalizeHyphenatedNdc(pkg.package_ndc || '');
      if (!n) continue;
      const u = parsePackageUnits(pkg.description);
      packages.push([n.ndc11, index, layoutOf(n.ndc10), u?.count ?? null, u?.unit ?? '', u?.measure ?? '']);
      kept++;
    }
    if (kept) products.push([p.product_ndc, name, p.generic_name || '', strengthOf(p), p.dosage_form || '', p.labeler_name || '']);
  }
  return { v: SNAPSHOT_VERSION, generated, exportDate, products, packages, excluded };
}

/**
 * Turn a snapshot into IndexedDB rows (row shape unchanged since v1).
 * products: [ndc9, [productNdc, name, generic, strength, form, labeler]]
 * packages: [ndc11, [ndc9, ndc10, unitCount, unit, measure]]
 */
export function snapshotToRows(snapshot) {
  if (snapshot?.v !== SNAPSHOT_VERSION) throw new Error(`Unsupported drug list version ${snapshot?.v}`);
  const ndc9s = snapshot.products.map((p) => normalizeProductNdc(p[0]));
  const productRows = snapshot.products.map((p, i) => [ndc9s[i], p]);
  const packageRows = snapshot.packages.map(([ndc11, index, layout, count, unit, measure]) => [
    ndc11, [ndc9s[index], ndc10From(ndc11, layout), count, unit, measure],
  ]);
  return { productRows, packageRows };
}

/** Rows back into the entry shape the app uses for a scan. */
export function rowsToEntry(productRow, packageRow) {
  if (!productRow) return null;
  const [productNdc, name, generic, strength, form, labeler] = productRow;
  const [, ndc10, count, unit, measure] = packageRow || [];
  return {
    name, generic, strength, form, labeler,
    ndc10: ndc10 || productNdc,
    units: packageRow && count != null && unit ? { count, unit, measure } : null,
    packageDescription: '',
  };
}
