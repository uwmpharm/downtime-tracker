import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateScans, SCANS_VERSION } from '../src/lib/scanStore.js';
import { csvCell, buildCsv, totalsByNdc, totalUnitsText } from '../src/lib/exportCsv.js';
import { buildBackup, mergeBackup } from '../src/lib/backup.js';

const scan = (o = {}) => ({
  id: 'a', barcode: '300021433802', ndc: '0002-1433-80', ndc11: '00002143380', drugName: 'Trulicity', qty: 1,
  pulledFrom: 'SMS', pharmacy: 'Harborview', timestamp: '2026-12-11T10:00:00.000Z', lookup: 'fda', nameEdited: false,
  gtin: '', lot: '', expiry: '', serial: '', info: null, units: { count: 4, unit: 'syringe', measure: '0.5 mL' }, ...o,
});

test('v1 saved scans (bare array) migrate to v2', () => {
  const out = migrateScans([{ id: 1.5, barcode: 'x', displayTime: '1:00', qty: 1 }]);
  assert.equal(out[0].id, '1.5');
  assert.equal('displayTime' in out[0], false);
  assert.equal(out[0].units, null);
  assert.deepEqual(migrateScans({ version: SCANS_VERSION, scans: [scan()] }), [scan()]);
  assert.deepEqual(migrateScans({ version: 99, scans: [scan()] }), []);
  assert.deepEqual(migrateScans(null), []);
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
  assert.equal(totalUnitsText(t[0]), '12 syringes (0.5 mL each)');
});

test('mixed pack sizes are flagged, not summed', () => {
  const t = totalsByNdc([scan(), scan({ id: 'b', units: { count: 10, unit: 'syringe', measure: '' } })]);
  assert.equal(t[0].mixedUnits, true);
  assert.equal(totalUnitsText(t[0]), '');
});

test('CSV has totals with units and detail rows', () => {
  const csv = buildCsv([scan({ drugName: '=bad' })]);
  assert.match(csv, /"0002-1433-80","00002-1433-80","'=bad","1","4 syringe \(0.5 mL\)","4 syringes \(0.5 mL each\)"/);
  assert.match(csv, /Detailed Scan History/);
  assert.match(csv, /"Units per Package","Total Units","Name Source"/);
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
