import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePackageUnits, formatUnits } from '../src/lib/units.js';

// Real descriptions sampled from the FDA NDC Directory.
const cases = [
  ['60 TABLET in 1 BOTTLE (50458-320-06)', { count: 60, unit: 'tablet', measure: '' }],
  ['1 BOTTLE in 1 CARTON (50580-576-02)  / 100 TABLET, FILM COATED, EXTENDED RELEASE in 1 BOTTLE', { count: 100, unit: 'tablet', measure: '' }],
  ['4 SYRINGE in 1 CARTON (0002-1433-80)  / .5 mL in 1 SYRINGE (0002-1433-01)', { count: 4, unit: 'syringe', measure: '0.5 mL' }],
  ['24 CONTAINER in 1 CASE (0264-3183-11)  / 50 mL in 1 CONTAINER', { count: 24, unit: 'container', measure: '50 mL' }],
  ['10 BOX in 1 CARTON (63323-104-05)  / 1 VIAL, MULTI-DOSE in 1 BOX (63323-104-01)  / 5 mL in 1 VIAL, MULTI-DOSE', { count: 10, unit: 'vial', measure: '5 mL' }],
  ['2 BLISTER PACK in 1 CARTON (76162-026-16)  / 8 CAPSULE, LIQUID FILLED in 1 BLISTER PACK', { count: 16, unit: 'capsule', measure: '' }],
  ['10 VIAL in 1 CARTON (0548-9501-00)  / 1 mL in 1 VIAL', { count: 10, unit: 'vial', measure: '1 mL' }],
  ['200 mL in 1 BOTTLE, PLASTIC (81033-428-02)', { count: 1, unit: 'bottle', measure: '200 mL' }],
  ['1 TUBE in 1 CARTON (72162-2628-3)  / 30 g in 1 TUBE', { count: 1, unit: 'tube', measure: '30 g' }],
  ['3 TRAY in 1 PACKAGE (0662-2901-01)  / 99 VIAL, SINGLE-DOSE in 1 TRAY (0662-2901-99)  / 1 INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION in 1 VIAL, SINGLE-DOSE', { count: 297, unit: 'vial', measure: '' }],
  ['1 KIT in 1 CARTON (72288-711-02)  *  355 mL in 1 BOTTLE (72288-601-40)', { count: 1, unit: 'kit', measure: '' }],
  ['3 BLISTER PACK in 1 CARTON (79929-005-07)  / 1 KIT in 1 BLISTER PACK', { count: 3, unit: 'kit', measure: '' }],
];

for (const [desc, expected] of cases) {
  test(`units: ${desc.slice(0, 50)}`, () => {
    assert.deepEqual(parsePackageUnits(desc), expected);
  });
}

test('unreadable descriptions return null', () => {
  assert.equal(parsePackageUnits(''), null);
  assert.equal(parsePackageUnits('see label'), null);
});

test('formatting with quantity', () => {
  const u = parsePackageUnits('4 SYRINGE in 1 CARTON / .5 mL in 1 SYRINGE');
  assert.equal(formatUnits(u), '4 syringes (0.5 mL each)');
  assert.equal(formatUnits(u, 3), '12 syringes (0.5 mL each)');
  assert.equal(formatUnits(parsePackageUnits('200 mL in 1 BOTTLE')), '1 bottle (200 mL)');
  assert.equal(formatUnits(parsePackageUnits('2 BLISTER PACK in 1 CARTON / 8 CAPSULE in 1 BLISTER PACK')), '16 capsules');
  assert.equal(formatUnits({ count: 2, unit: 'box', measure: '' }), '2 boxes');
});
