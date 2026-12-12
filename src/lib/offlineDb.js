// The offline drug list: downloaded when connected, kept in IndexedDB, used
// to name scans with no network. Published weekly by a GitHub Action to the
// repo's `ndc-data` branch.

import { idbGet, idbSet, idbGetMany, idbPutAll, idbClear, STORES } from './storage.js';
import { snapshotToRows, rowsToEntry } from './snapshotFormat.js';

export const SNAPSHOT_BASE =
  import.meta.env?.VITE_NDC_SNAPSHOT_URL || 'https://raw.githubusercontent.com/uwmpharm/downtime-tracker/ndc-data';
const META_KEY = 'snapshotMeta';

export async function getSnapshotMeta() {
  try {
    return (await idbGet(META_KEY)) || null;
  } catch {
    return null;
  }
}

async function sha256Hex(buffer) {
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Download the drug list if there's a newer one. Returns the meta now in use.
 * onProgress(message) is called with short status text.
 */
export async function syncSnapshot({ onProgress = () => {} } = {}) {
  const current = await getSnapshotMeta();
  const res = await fetch(`${SNAPSHOT_BASE}/meta.json`, { cache: 'no-store', signal: AbortSignal.timeout(10_000), priority: 'low' });
  if (!res.ok) throw new Error(`Drug list check failed (HTTP ${res.status})`);
  const remote = await res.json();
  if (current?.sha256 === remote.sha256) return current;

  onProgress('Downloading offline drug list…');
  const file = await fetch(`${SNAPSHOT_BASE}/ndc-snapshot.json.gz`, { signal: AbortSignal.timeout(180_000), priority: 'low' });
  if (!file.ok) throw new Error(`Drug list download failed (HTTP ${file.status})`);
  const gz = await file.arrayBuffer();
  if ((await sha256Hex(gz)) !== remote.sha256) throw new Error('Drug list download was corrupted; will retry');

  onProgress('Saving offline drug list…');
  const text = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const { productRows, packageRows } = snapshotToRows(JSON.parse(text));
  // A new list format can drop whole categories, so start clean on a format change.
  if (current && current.v !== remote.v) {
    await idbClear(STORES.products);
    await idbClear(STORES.packages);
  }
  // Written over the previous list rather than clearing it first: scans keep
  // resolving during the ~20 s save, and packages the FDA has since removed
  // (possibly still on the shelf) keep their names.
  await idbPutAll(STORES.products, productRows);
  await idbPutAll(STORES.packages, packageRows);
  const meta = { ...remote, savedAt: new Date().toISOString() };
  await idbSet(META_KEY, meta);
  return meta;
}

/**
 * Look up a parsed barcode's candidates in the offline drug list.
 * Returns { entry, ndc11, level: 'package' | 'product' } or null.
 */
export async function lookupSnapshot(candidates) {
  if (!candidates?.length) return null;
  try {
    const keys = candidates.map((c) => c.ndc11);
    const rows = await idbGetMany(keys, STORES.packages);
    const hits = rows.map((row, i) => (row ? { row, ndc11: keys[i] } : null)).filter(Boolean);
    if (hits.length === 1) {
      const product = await idbGet(hits[0].row[0], STORES.products);
      const entry = rowsToEntry(product, hits[0].row);
      return entry ? { entry, ndc11: hits[0].ndc11, level: 'package' } : null;
    }
    if (hits.length > 1) return null; // can't tell which layout; let the FDA decide

    // Package not listed: fall back to the product (first 9 digits).
    const n9s = [...new Set(keys.map((k) => k.slice(0, 9)))];
    const products = await idbGetMany(n9s, STORES.products);
    const found = products.map((p, i) => (p ? { p, n9: n9s[i] } : null)).filter(Boolean);
    if (found.length !== 1) return null;
    const c = candidates.find((x) => x.ndc11.startsWith(found[0].n9));
    return { entry: { ...rowsToEntry(found[0].p, null), ndc10: c.ndc10 || '' }, ndc11: c.ndc11, level: 'product' };
  } catch (err) {
    console.warn('Offline drug list lookup failed', err);
    return null;
  }
}
