// Mock network for browser tests: the FDA relay and the offline drug list.
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { buildSnapshot } from '../src/lib/snapshotFormat.js';

export const RELAY = 'https://fda-ndc-proxy.stantan.workers.dev';
export const SNAPSHOT = 'https://raw.githubusercontent.com/uwmpharm/downtime-tracker/ndc-data';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };

export const TRULICITY = {
  product_ndc: '0002-1433', brand_name: 'Trulicity', generic_name: 'Dulaglutide', labeler_name: 'Eli Lilly and Company',
  dosage_form: 'INJECTION, SOLUTION', active_ingredients: [{ name: 'DULAGLUTIDE', strength: '.75 mg/.5mL' }],
  packaging: [{ package_ndc: '0002-1433-80', description: '4 SYRINGE in 1 CARTON (0002-1433-80)  / .5 mL in 1 SYRINGE' }],
};
export const LISINOPRIL = {
  product_ndc: '12345-678', brand_name: 'Lisinopril', generic_name: 'Lisinopril', labeler_name: 'Test Labs',
  dosage_form: 'TABLET', active_ingredients: [{ name: 'LISINOPRIL', strength: '10 mg/1' }],
  packaging: [{ package_ndc: '12345-678-90', description: '100 TABLET in 1 BOTTLE (12345-678-90)' }],
};

// Barcodes: UPC-A = 3 + NDC10 + check digit (worked out in test/ndc.test.js).
export const UPC_TRULICITY = '300021433802';
export const UPC_LISINOPRIL = '312345678906';

/**
 * Install network mocks on a browser context.
 * opts.snapshotProducts: products in the offline drug list (default: Trulicity only)
 * opts.fdaProducts: products the FDA relay knows (default: both)
 * Returns a state object: set state.blocked = true to make every outside call fail.
 */
export async function mockNetwork(context, { snapshotProducts = [TRULICITY], fdaProducts = [TRULICITY, LISINOPRIL] } = {}) {
  const state = { blocked: false, calls: { health: 0, ndc: 0, meta: 0, snapshot: 0 } };
  const snap = buildSnapshot({ results: snapshotProducts }, { exportDate: '2026-12-08' });
  const gz = gzipSync(JSON.stringify(snap));
  const meta = { v: snap.v, exportDate: '2026-12-08', generated: '2026-12-08T10:00:00Z', packages: snapshotProducts.length, products: snapshotProducts.length, bytes: gz.length, sha256: createHash('sha256').update(gz).digest('hex') };

  await context.route(`${RELAY}/**`, (route) => {
    if (state.blocked) return route.abort('connectionrefused');
    const url = decodeURIComponent(route.request().url());
    if (url.includes('/health')) { state.calls.health++; return route.fulfill({ status: 200, headers: CORS, body: '{"ok":true}' }); }
    state.calls.ndc++;
    const results = fdaProducts.filter((p) => p.packaging.some((k) => url.includes(`"${k.package_ndc}"`)) || url.includes(`product_ndc:"${p.product_ndc}"`));
    return results.length
      ? route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ results }) })
      : route.fulfill({ status: 404, headers: CORS, body: '{"error":{"code":"NOT_FOUND"}}' });
  });
  await context.route(`${SNAPSHOT}/**`, (route) => {
    if (state.blocked) return route.abort('connectionrefused');
    const url = route.request().url();
    if (url.endsWith('/meta.json')) { state.calls.meta++; return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(meta) }); }
    state.calls.snapshot++;
    return route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'application/octet-stream' }, body: gz });
  });
  return state;
}

export async function scan(page, barcode, { qty } = {}) {
  const box = page.getByLabel('Scan barcode');
  await box.fill(barcode);
  if (qty) await page.getByRole('textbox', { name: 'Quantity', exact: true }).fill(String(qty));
  await box.press('Enter');
}

/** Choose an option in an Astryx Selector (a combobox button with a popup list). */
export async function choose(page, label, option) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
