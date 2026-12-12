// Compact format for the offline drug list, built from the FDA NDC Directory
// bulk download (https://open.fda.gov/apis/drug/ndc/download/).
//
// {
//   v: 1,
//   generated: ISO time, exportDate: FDA export date,
//   products: [[ndc9, productNdc, name, generic, strength, form, labeler], ...],
//   packages: [[ndc11, productIndex, ndc10, unitCount, unit, measure], ...]
// }
//
// Shared by the build script (Node) and the app (browser), so both agree on the shape.

import { normalizeHyphenatedNdc, normalizeProductNdc } from './ndc.js';
import { parsePackageUnits } from './units.js';

export const SNAPSHOT_VERSION = 1;

function strengthOf(p) {
  return (p.active_ingredients || []).map((a) => `${a.name} ${a.strength}`.trim()).join(', ');
}

/** Build a snapshot object from the FDA bulk JSON ({ meta, results }). */
export function buildSnapshot(fdaJson, { exportDate = '', generated = new Date().toISOString() } = {}) {
  const products = [];
  const packages = [];
  for (const p of fdaJson.results || []) {
    const ndc9 = p.product_ndc && normalizeProductNdc(p.product_ndc);
    const name = p.brand_name || p.generic_name || '';
    if (!ndc9 || !name || !p.packaging?.length) continue;
    const index = products.length;
    products.push([ndc9, p.product_ndc, name, p.generic_name || '', strengthOf(p), p.dosage_form || '', p.labeler_name || '']);
    for (const pkg of p.packaging) {
      const n = normalizeHyphenatedNdc(pkg.package_ndc || '');
      if (!n) continue;
      const u = parsePackageUnits(pkg.description);
      packages.push([n.ndc11, index, n.ndc10, u?.count ?? null, u?.unit ?? '', u?.measure ?? '']);
    }
  }
  return { v: SNAPSHOT_VERSION, generated, exportDate, products, packages };
}

/**
 * Turn a snapshot into IndexedDB rows.
 * products: [ndc9, [productNdc, name, generic, strength, form, labeler]]
 * packages: [ndc11, [ndc9, ndc10, unitCount, unit, measure]]
 */
export function snapshotToRows(snapshot) {
  if (snapshot?.v !== SNAPSHOT_VERSION) throw new Error(`Unsupported drug list version ${snapshot?.v}`);
  const productRows = snapshot.products.map(([ndc9, ...rest]) => [ndc9, rest]);
  const packageRows = snapshot.packages.map(([ndc11, index, ndc10, count, unit, measure]) => [
    ndc11, [snapshot.products[index][0], ndc10, count, unit, measure],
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
