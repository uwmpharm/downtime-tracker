import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gs1CheckDigit, parseBarcode, ndc10Candidates, normalizeHyphenatedNdc,
  buildDatabaseFromFda, buildDatabaseFromCsv, resolveNdc, displayNdc,
} from '../src/ndc.js';

const GS = '\u001d';
const n11 = (p) => p.candidates.map((c) => c.ndc11);

// NDC 0002-1433-80 (4-4-2). Check digits worked out by hand:
// UPC-A 3 0002143380 + 2, GTIN-14 003 0002143380 + 2.
const UPC = '300021433802';
const GTIN = '00300021433802';

test('check digit', () => {
  assert.equal(gs1CheckDigit('30002143380'), '2');
  assert.equal(gs1CheckDigit('0030002143380'), '2');
});

test('10-digit NDC gives all three layouts', () => {
  // 4-4-2: 0002-1433-80 → 00002-1433-80
  // 5-3-2: 00021-433-80 → 00021-0433-80
  // 5-4-1: 00021-4338-0 → 00021-4338-00
  assert.deepEqual(ndc10Candidates('0002143380').map((c) => c.ndc11), ['00002143380', '00021043380', '00021433800']);
});

test('hyphenated NDCs normalize to 11 digits', () => {
  assert.equal(normalizeHyphenatedNdc('0002-1433-80').ndc11, '00002143380');
  assert.equal(normalizeHyphenatedNdc('12345-678-90').ndc11, '12345067890');
  assert.equal(normalizeHyphenatedNdc('12345-6789-0').ndc11, '12345678900');
  assert.equal(normalizeHyphenatedNdc('12345-6789-01').ndc11, '12345678901');
});

test('UPC-A takes the 10 digits between the 3 and the check digit', () => {
  const p = parseBarcode(UPC);
  assert.equal(p.kind, 'upc-a');
  assert.ok(n11(p).includes('00002143380'));
  assert.deepEqual(p.warnings, []);
});

test('UPC-A sent as EAN-13 and with a ]E0 prefix', () => {
  assert.ok(n11(parseBarcode('0' + UPC)).includes('00002143380'));
  assert.ok(n11(parseBarcode(']E00' + UPC)).includes('00002143380'));
});

test('bad UPC check digit is flagged', () => {
  assert.match(parseBarcode('300021433809').warnings.join(), /check digit/);
});

test('GS1 DataMatrix with separators, ]d2 prefix', () => {
  const p = parseBarcode(`]d201${GTIN}17271231` + `10LOT123${GS}21SN0001`);
  assert.equal(p.kind, 'gs1');
  assert.equal(p.gtin, GTIN);
  assert.equal(p.expiry, '2027-12-31');
  assert.equal(p.lot, 'LOT123');
  assert.equal(p.serial, 'SN0001');
  assert.ok(n11(p).includes('00002143380'));
});

test('GS1 with serial before expiry and lot', () => {
  const p = parseBarcode(`01${GTIN}21ABC${GS}17280630` + `10X9`);
  assert.equal(p.serial, 'ABC');
  assert.equal(p.expiry, '2028-06-30');
  assert.equal(p.lot, 'X9');
});

test('GS1 human-readable form with parentheses', () => {
  const p = parseBarcode(`(01)${GTIN}(17)271231(10)A1(21)B2`);
  assert.equal(p.lot, 'A1');
  assert.equal(p.serial, 'B2');
  assert.ok(n11(p).includes('00002143380'));
});

test('GS1-128 with ]C1 prefix (old parser took the wrong digits)', () => {
  const p = parseBarcode(`]C101${GTIN}17271231`);
  assert.equal(p.gtin, GTIN);
  assert.ok(n11(p).includes('00002143380'));
});

test('non-drug GTIN is flagged', () => {
  assert.match(parseBarcode('0100012345678905').warnings.join(), /does not contain an NDC/);
});

test('plain 11 and 10 digit input', () => {
  assert.deepEqual(n11(parseBarcode('00002143380')), ['00002143380']);
  assert.equal(parseBarcode('0002143380').candidates.length, 3);
});

const fda = {
  results: [
    { product_ndc: '0002-1433', brand_name: 'Trulicity', packaging: [{ package_ndc: '0002-1433-80' }, { package_ndc: '0002-1433-61' }] },
    { product_ndc: '12345-678', generic_name: 'Testamine', packaging: [{ package_ndc: '12345-678-90' }] },
  ],
};

test('FDA JSON uses package NDCs and resolves the right layout', () => {
  const { db, count } = buildDatabaseFromFda(fda);
  assert.equal(count, 3);
  const p = parseBarcode(UPC);
  const r = resolveNdc(UPC, p, db);
  assert.equal(r.drugName, 'Trulicity');
  assert.equal(r.ndc10, '0002-1433-80');
  assert.equal(r.ndc11, '00002143380');
  assert.equal(r.matched, 'package');
  assert.equal(displayNdc(p, r), '0002-1433-80');
});

test('5-3-2 NDC from a UPC resolves via the database', () => {
  const d10 = '1234567890';
  const upc = '3' + d10 + gs1CheckDigit('3' + d10);
  const { db } = buildDatabaseFromFda(fda);
  const r = resolveNdc(upc, parseBarcode(upc), db);
  assert.equal(r.ndc10, '12345-678-90');
  assert.equal(r.ndc11, '12345067890');
});

test('unknown package falls back to product name', () => {
  const { db } = buildDatabaseFromFda(fda);
  const d10 = '0002143399';
  const upc = '3' + d10 + gs1CheckDigit('3' + d10);
  const r = resolveNdc(upc, parseBarcode(upc), db);
  assert.equal(r.drugName, 'Trulicity');
  assert.equal(r.matched, 'product');
});

test('no database: ambiguous 10-digit NDC is shown as-is', () => {
  const p = parseBarcode(UPC);
  const r = resolveNdc(UPC, p, null);
  assert.equal(r.matched, 'ambiguous');
  assert.equal(displayNdc(p, r), '0002143380 (layout unknown)');
});

test('CSV database with quoted names and mixed code formats', () => {
  const csv = 'Barcode,Drug Name\r\n0002-1433-80,"Trulicity 0.75 mg/0.5 mL, pen"\r\n' + 'PIMS-ABC,House item\r\n';
  const { db, count } = buildDatabaseFromCsv(csv);
  assert.equal(count, 2);
  assert.equal(resolveNdc(UPC, parseBarcode(UPC), db).drugName, 'Trulicity 0.75 mg/0.5 mL, pen');
  assert.equal(resolveNdc('PIMS-ABC', parseBarcode('PIMS-ABC'), db).drugName, 'House item');
});
