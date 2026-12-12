import React from 'react';
import { totalUnitsText } from '../lib/exportCsv.js';

export function SummaryList({ totals }) {
  return (
    <section className="bg-white rounded-lg shadow-lg p-6" aria-labelledby="summary-title">
      <h2 id="summary-title" className="text-xl font-bold text-gray-800 mb-4">Summary by Medication</h2>
      {totals.length === 0 ? (
        <p className="text-gray-500 text-center py-8">No scans recorded yet</p>
      ) : (
        <ul className="space-y-2 max-h-96 overflow-y-auto">
          {totals.map((t) => (
            <li key={t.key} className="flex justify-between items-center gap-4 p-3 bg-gray-50 rounded-lg">
              <div className="min-w-0">
                {t.drugName && <p className="text-sm font-semibold text-gray-800">{t.drugName}</p>}
                <p className="font-mono text-sm text-gray-700 break-all">{t.ndc11 ? `NDC ${t.ndc}` : t.barcode}</p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="font-bold text-indigo-600">Qty: {t.qty}</p>
                {totalUnitsText(t) && <p className="text-xs text-gray-600">{totalUnitsText(t)}</p>}
                {t.mixedUnits && <p className="text-xs text-amber-700">Mixed pack sizes</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Stats({ scans, totals }) {
  const items = [
    ['Total Scans', scans.length],
    ['Unique Items', totals.length],
    ['Total Packages', totals.reduce((sum, t) => sum + t.qty, 0)],
  ];
  return (
    <div className="mt-6 bg-white rounded-lg shadow-lg p-6">
      <dl className="grid grid-cols-3 gap-4 text-center">
        {items.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-gray-600">{label}</dt>
            <dd className="text-2xl font-bold text-indigo-600">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
