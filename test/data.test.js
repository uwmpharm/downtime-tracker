import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateScans, SCANS_VERSION } from '../src/lib/scanStore.js';
import { csvCell, buildCsv, totalsByNdc, totalQuantityText, packSizeText } from '../src/lib/exportCsv.js';
import { buildBackup, mergeBackup } from '../src/lib/backup.js';

const scan = (o = {}) => ({
  id: 'a', barcode: '300021433802', ndc: '0002-1433-80', ndc11: '00002143380', drugName: 'Trulicity', qty: 1,
  pulledFrom: 'SMS', pharmacy: 'Harborview', timestamp: '2026-12-11T10:00:00.000Z', lookup: 'fda', nameEdited: false,
  gtin: '', lot: '', expiry: '', serial: '', info: null, units: { count: 4, unit: 'syringe', measure: '0.5 mL' }, ...o,
});

test('v1 saved scans (bare array) migrate to the current version', () => {
  const out = migrateScans([{ id: 1.5, barcode: 'x', displayTime: '1:00', qty: 1 }]);
  assert.equal(out[0].id, '1.5');
  assert.equal('displayTime' in out[0], false);
  assert.equal(out[0].units, null);
  assert.deepEqual(migrateScans({ version: SCANS_VERSION, scans: [scan()] }), [scan()]);
  assert.deepEqual(migrateScans({ version: 99, scans: [scan()] }), []);
  assert.deepEqual(migrateScans(null), []);
});

test('v2 counted packages; v3 converts them to single units', () => {
  const out = migrateScans({ version: 2, scans: [scan({ qty: 2 }), scan({ id: 'b', qty: 3, units: null })] });
  assert.equal(out[0].qty, 8, '2 cartons of 4 syringes = 8 syringes');
  assert.equal(out[1].qty, 3, 'unknown pack size stays as is');
});

test('CSV cells are protected from spreadsheet formulas', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+1'), `"'+1"`);
  assert.equal(csvCell('@SUM'), `"'@SUM"`);
  assert.equal(csvCell('Trulicity'), '"Trulicity"');
  assert.equal(csvCell(null), '""');
});

test('totals group serialized scans by NDC and add up units', () => {
  const t = totalsByNdc([scan({ id: 'a', serial: '1' }), scan({ id: 'b', serial: '2', qty: 2 })]);
  assert.equal(t.length, 1);
  assert.equal(t[0].qty, 3);
  assert.equal(totalQuantityText(t[0]), '3 syringes');
  assert.equal(packSizeText(t[0]), '4 per package (0.5 mL each)');
});

test('different pack sizes of one NDC show as varies', () => {
  const t = totalsByNdc([scan(), scan({ id: 'b', units: { count: 10, unit: 'syringe', measure: '' } })]);
  assert.equal(t[0].mixedUnits, true);
  assert.equal(packSizeText(t[0]), 'Varies');
  assert.equal(totalQuantityText(t[0]), '2 syringes');
});

test('quantity without a known pack size reads as units', () => {
  const t = totalsByNdc([scan({ units: null, qty: 1 })]);
  assert.equal(totalQuantityText(t[0]), '1 unit');
});

test('CSV has totals in units and detail rows', () => {
  const csv = buildCsv([scan({ drugName: '=bad', qty: 2 })]);
  assert.match(csv, /"NDC","NDC 11-digit","Drug Name","Quantity","Unit","Units per Package"/);
  assert.match(csv, /"0002-1433-80",="00002143380","'=bad","2","syringe","4 syringe \(0.5 mL\)"/);
  assert.match(csv, /Detailed Scan History/);
  assert.doesNotMatch(csv, /\d{5}-\d{4}-\d{2}"/, 'no dashed 11-digit NDC anywhere');
  assert.match(csv, /,="300021433802",/, 'digit-only barcode kept as text');
  assert.match(csv, /"Drug Name","Quantity","Unit","Pulled From"/);
});

test('backup round-trips and merges without duplicates', () => {
  const text = buildBackup({ scans: [scan({ id: 'a' }), scan({ id: 'b', timestamp: '2026-12-11T11:00:00.000Z' })], pharmacy: 'Montlake' });
  const r = mergeBackup(text, [scan({ id: 'a', drugName: 'Kept' })]);
  assert.equal(r.added, 1);
  assert.equal(r.scans.length, 2);
  assert.equal(r.scans.find((s) => s.id === 'a').drugName, 'Kept');
  assert.equal(r.scans[0].id, 'b', 'newest first');
  assert.equal(r.pharmacy, 'Montlake');
  assert.throws(() => mergeBackup('{"x":1}', []), /isn.t a Downtime Tracker backup/);
  assert.throws(() => mergeBackup('not json', []), /backup/);
});

test('totals track scan count and last scanned time', async () => {
  const t = totalsByNdc([scan({ id: 'a', timestamp: '2026-12-11T10:00:00.000Z' }), scan({ id: 'b', timestamp: '2026-12-11T12:00:00.000Z' })]);
  assert.equal(t[0].scans, 2);
  assert.equal(t[0].lastScanned, '2026-12-11T12:00:00.000Z');
});

test('search matches names, NDCs with or without hyphens, and barcodes', async () => {
  const { matchesSearch } = await import('../src/lib/exportCsv.js');
  const s = scan();
  assert.ok(matchesSearch(s, ''));
  assert.ok(matchesSearch(s, 'truli'));
  assert.ok(matchesSearch(s, '0002-1433'));
  assert.ok(matchesSearch(s, '00021433'));
  assert.ok(matchesSearch(s, '300021433802'));
  assert.ok(!matchesSearch(s, 'heparin'));
  assert.ok(!matchesSearch(s, '99'), 'short digit strings don’t match everything');
});

test('ID cells keep leading zeros but never pass other text through as a formula', () => {
  const csv = buildCsv([scan({ lot: '=HYPERLINK("x")', serial: '0042', gtin: '' })]);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv, /="0042"/);
  assert.doesNotMatch(csv, /=""/);
});
