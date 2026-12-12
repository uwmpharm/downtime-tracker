import React, { useEffect, useRef, useState } from 'react';

const inputClass = 'w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-indigo-500 focus:ring focus:ring-indigo-200 transition-all text-lg';

/**
 * Barcode entry. Enter records a scan. Tab records too when the barcode field
 * has text (many scanners send Tab after a barcode), but on an empty field
 * Tab moves focus as normal, so keyboard users aren't trapped.
 * "Pulled From" keeps its last value between scans.
 */
export default function ScanForm({ pharmacy, setPharmacy, pulledFrom, setPulledFrom, onScan }) {
  const [barcode, setBarcode] = useState('');
  const [qty, setQty] = useState('1');
  const barcodeRef = useRef(null);

  useEffect(() => { barcodeRef.current?.focus(); }, []);

  const record = () => {
    const value = barcode.trim();
    if (!value) return;
    onScan({ barcode: value, qty: Math.max(parseInt(qty, 10) || 1, 1) });
    setBarcode('');
    setQty('1');
    barcodeRef.current?.focus();
  };

  const onBarcodeKey = (e) => {
    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey && barcode.trim())) {
      e.preventDefault();
      record();
    }
  };

  const onQtyKey = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      record();
    }
  };

  return (
    <>
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-2" htmlFor="pharmacy">Pharmacy Location</label>
        <select id="pharmacy" value={pharmacy} onChange={(e) => setPharmacy(e.target.value)} className={`md:w-64 font-medium ${inputClass}`}>
          <option value="Harborview">Harborview</option>
          <option value="Montlake">Montlake</option>
          <option value="Northwest">Northwest</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-4">
        <div className="flex-1 min-w-56">
          <label className="block text-sm font-medium text-gray-700 mb-2" htmlFor="barcode">Scan Barcode</label>
          <input
            id="barcode"
            ref={barcodeRef}
            type="text"
            autoComplete="off"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            onKeyDown={onBarcodeKey}
            placeholder="Scan or enter barcode..."
            className={inputClass}
          />
        </div>
        <div className="w-32">
          <label className="block text-sm font-medium text-gray-700 mb-2" htmlFor="qty">Quantity</label>
          <input id="qty" type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} onKeyDown={onQtyKey} className={inputClass} />
        </div>
        <div className="w-32">
          <label className="block text-sm font-medium text-gray-700 mb-2" htmlFor="pulled-from">Pulled From</label>
          <select id="pulled-from" value={pulledFrom} onChange={(e) => setPulledFrom(e.target.value)} className={inputClass}>
            <option value="SMS">SMS</option>
            <option value="WMS">WMS</option>
          </select>
        </div>
        <div className="flex items-end">
          <button type="button" onClick={record} className="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium">
            Record
          </button>
        </div>
      </div>
    </>
  );
}
