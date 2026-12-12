// Build the offline drug list from the FDA NDC Directory bulk download.
// Usage: node scripts/build-ndc-snapshot.mjs <drug-ndc.json> <outDir> [exportDate]
// Writes <outDir>/ndc-snapshot.json.gz and <outDir>/meta.json.
// Run weekly by .github/workflows/ndc-snapshot.yml.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { buildSnapshot } from '../src/lib/snapshotFormat.js';

const [input, outDir, exportDate = ''] = process.argv.slice(2);
if (!input || !outDir) {
  console.error('Usage: node scripts/build-ndc-snapshot.mjs <drug-ndc.json> <outDir> [exportDate]');
  process.exit(1);
}

const fda = JSON.parse(await readFile(input, 'utf8'));
const snapshot = buildSnapshot(fda, { exportDate });
if (snapshot.packages.length < 1000 && !process.env.ALLOW_SMALL) {
  // Guard against publishing an empty list if the FDA download was truncated.
  throw new Error(`Only ${snapshot.packages.length} packages; refusing to publish`);
}

const gz = gzipSync(JSON.stringify(snapshot), { level: 9 });
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'ndc-snapshot.json.gz'), gz);
const meta = {
  v: snapshot.v,
  generated: snapshot.generated,
  exportDate,
  products: snapshot.products.length,
  packages: snapshot.packages.length,
  excluded: snapshot.excluded,
  bytes: gz.length,
  sha256: createHash('sha256').update(gz).digest('hex'),
};
await writeFile(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));
console.log(meta);
