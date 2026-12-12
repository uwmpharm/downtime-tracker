import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnapshot, snapshotToRows, rowsToEntry, SNAPSHOT_VERSION, layoutOf, ndc10From } from '../src/lib/snapshotFormat.js';

const fda = {
  results: [
    {
      product_ndc: '0002-1433', brand_name: 'Trulicity', generic_name: 'Dulaglutide', labeler_name: 'Eli Lilly and Company',
      dosage_form: 'INJECTION, SOLUTION', finished: true, marketing_category: 'BLA',
      active_ingredients: [{ name: 'DULAGLUTIDE', strength: '.75 mg/.5mL' }],
      packaging: [
        { package_ndc: '0002-1433-80', description: '4 SYRINGE in 1 CARTON (0002-1433-80)  / .5 mL in 1 SYRINGE' },
        { package_ndc: '0002-1433-99', description: '1 SYRINGE in 1 CARTON', sample: true },
      ],
    },
    { product_ndc: '12345-678', generic_name: 'Testamine', finished: true, packaging: [{ package_ndc: '12345-678-90', description: 'unreadable' }] },
    { product_ndc: '12345-6789', generic_name: 'Five-four-one', finished: true, packaging: [{ package_ndc: '12345-6789-1', description: '30 TABLET in 1 BOTTLE' }] },
    { product_ndc: '9999-0001', brand_name: 'No packages', finished: true },
    { product_ndc: '55555-001', generic_name: 'Bulk powder', finished: false, packaging: [{ package_ndc: '55555-001-01', description: '25 kg in 1 DRUM' }] },
    { product_ndc: '66666-002', generic_name: 'Export', finished: true, marketing_category: 'EXPORT ONLY', packaging: [{ package_ndc: '66666-002-01', description: '1 BOTTLE' }] },
  ],
};

test('layout codes rebuild the FDA-formatted NDC', () => {
  for (const ndc10 of ['0002-1433-80', '12345-678-90', '12345-6789-1']) {
    const digits = { '0002-1433-80': '00002143380', '12345-678-90': '12345067890', '12345-6789-1': '12345678901' }[ndc10];
    assert.equal(ndc10From(digits, layoutOf(ndc10)), ndc10);
  }
});

test('build leaves out unfinished, export-only and sample packages', () => {
  const s = buildSnapshot(fda, { exportDate: '2026-12-11', generated: 'T' });
  assert.equal(s.v, SNAPSHOT_VERSION);
  assert.deepEqual(s.products.map((p) => p[0]), ['0002-1433', '12345-678', '12345-6789']);
  assert.deepEqual(s.packages[0], ['00002143380', 0, 0, 4, 'syringe', '0.5 mL']);
  assert.equal(s.packages.length, 3);
  assert.deepEqual(s.excluded, { sample: 1, unfinished: 1, 'export only': 1 });
});

test('rows round-trip to the entry the app uses', () => {
  const { productRows, packageRows } = snapshotToRows(buildSnapshot(fda));
  const products = new Map(productRows);
  const packages = new Map(packageRows);
  const pkg = packages.get('00002143380');
  const entry = rowsToEntry(products.get(pkg[0]), pkg);
  assert.equal(pkg[0], '000021433');
  assert.equal(entry.name, 'Trulicity');
  assert.equal(entry.ndc10, '0002-1433-80');
  assert.equal(entry.strength, 'DULAGLUTIDE .75 mg/.5mL');
  assert.deepEqual(entry.units, { count: 4, unit: 'syringe', measure: '0.5 mL' });
  assert.equal(rowsToEntry(products.get('123450678'), packages.get('12345067890')).units, null);
  assert.equal(packages.get('12345678901')[1], '12345-6789-1');
});

test('wrong version is rejected', () => {
  assert.throws(() => snapshotToRows({ v: 1, products: [], packages: [] }), /version/);
});
