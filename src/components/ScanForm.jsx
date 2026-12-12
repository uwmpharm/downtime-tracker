import React, { useEffect, useRef, useState } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { ScanBarcode } from 'lucide-react';
import CampusBadge from './CampusBadge.jsx';
import { CAMPUSES } from '../lib/campuses.js';

const PHARMACIES = Object.entries(CAMPUSES).map(([value, c]) => ({ value, label: c.name }));
const campusOption = (option) => <CampusBadge name={option.value} />;
const campusValue = (option) => <CampusBadge name={option.value} isShort />;
const SOURCES = ['SMS', 'WMS'];

/**
 * Barcode entry. Enter records a scan. Tab records too when the barcode field
 * has text (many scanners send Tab after a barcode), but on an empty field
 * Tab moves focus as normal, so keyboard users aren't trapped.
 * "Pulled from" keeps its last value between scans.
 */
export default function ScanForm({ pharmacy, setPharmacy, pulledFrom, setPulledFrom, onScan }) {
  const [barcode, setBarcode] = useState('');
  const [qty, setQty] = useState('1');
  const rowRef = useRef(null);

  // TextInput doesn't forward a ref, so focus the barcode field through its row.
  const focusBarcode = () => rowRef.current?.querySelector('input[name="barcode"]')?.focus();
  useEffect(focusBarcode, []);

  const record = () => {
    const value = barcode.trim();
    if (!value) return;
    onScan({ barcode: value, qty: Math.max(parseInt(qty, 10) || 1, 1) });
    setBarcode('');
    setQty('1');
    focusBarcode();
  };

  const onBarcodeKey = (e) => {
    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey && barcode.trim())) {
      e.preventDefault();
      record();
    }
  };

  return (
    <HStack ref={rowRef} gap={3} vAlign="end" wrap="wrap">
      <Selector
        label="Pharmacy"
        options={PHARMACIES}
        value={pharmacy}
        onChange={(v) => v && setPharmacy(v)}
        renderValue={campusValue}
        renderOption={campusOption}
        size="lg"
        width={180}
      />
      <StackItem size="fill">
        <TextInput
          label="Scan barcode"
          htmlName="barcode"
          value={barcode}
          onChange={setBarcode}
          onKeyDown={onBarcodeKey}
          placeholder="Scan or enter barcode"
          startIcon={<Icon icon={ScanBarcode} color="accent" />}
          size="lg"
          autoComplete="off"
          hasSpellCheck={false}
          width="100%"
        />
      </StackItem>
      <TextInput
        label="Quantity"
        labelTooltip="Counted in single units: 1 tablet, 1 vial, 1 syringe. Not packages."
        htmlName="qty"
        value={qty}
        onChange={setQty}
        onEnter={record}
        inputMode="numeric"
        autoComplete="off"
        size="lg"
        width={96}
      />
      <Selector label="Pulled from" options={SOURCES} value={pulledFrom} onChange={(v) => v && setPulledFrom(v)} size="lg" width={112} />
      <Button label="Record" variant="primary" size="lg" onClick={record} />
    </HStack>
  );
}
