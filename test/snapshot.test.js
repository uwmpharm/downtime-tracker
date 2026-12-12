import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnapshot, snapshotToRows, rowsToEntry, SNAPSHOT_VERSION } from '../src/lib/snapshotFormat.js';

const fda = {
  results: [
    {
      product_ndc: '0002-1433', brand_name: 'Trulicity', generic_name: 'Dulaglutide', labeler_name: 'Eli Lilly and Company',
      dosage_form: 'INJECTION, SOLUTION', active_ingredients: [{ name: 'DULAGLUTIDE', strength: '.75 mg/.5mL' }],
      packaging: [{ package_ndc: '0002-1433-80', description: '4 SYRINGE in 1 CARTON (0002-1433-80)  / .5 mL in 1 SYRINGE' }],
    },
    { product_ndc: '12345-678', generic_name: 'Testamine', packaging: [{ package_ndc: '12345-678-90', description: 'unreadable' }] },
    { product_ndc: '9999-0001', brand_name: 'No packages' },
  ],
};

test('build skips products without packages and parses units', () => {
  const s = buildSnapshot(fda, { exportDate: '2026-12-11', generated: 'T' });
  assert.equal(s.v, SNAPSHOT_VERSION);
  assert.equal(s.products.length, 2);
  assert.deepEqual(s.packages[0], ['00002143380', 0, '0002-1433-80', 4, 'syringe', '0.5 mL']);
  assert.deepEqual(s.packages[1], ['12345067890', 1, '12345-678-90', null, '', '']);
});

test('rows round-trip to the entry the app uses', () => {
  const { productRows, packageRows } = snapshotToRows(buildSnapshot(fda));
  const products = new Map(productRows);
  const [ndc11, pkg] = packageRows[0];
  const entry = rowsToEntry(products.get(pkg[0]), pkg);
  assert.equal(ndc11, '00002143380');
  assert.equal(entry.name, 'Trulicity');
  assert.equal(entry.ndc10, '0002-1433-80');
  assert.equal(entry.strength, 'DULAGLUTIDE .75 mg/.5mL');
  assert.deepEqual(entry.units, { count: 4, unit: 'syringe', measure: '0.5 mL' });
  const plain = rowsToEntry(products.get(packageRows[1][1][0]), packageRows[1][1]);
  assert.equal(plain.units, null);
});

test('wrong version is rejected', () => {
  assert.throws(() => snapshotToRows({ v: 99, products: [], packages: [] }), /version/);
});
