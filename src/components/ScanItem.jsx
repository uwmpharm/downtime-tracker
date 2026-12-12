import React from 'react';
import { Trash2 } from 'lucide-react';
import { formatUnits } from '../lib/units.js';

const LOOKUP_LABEL = {
  looking: 'Looking up…',
  pending: 'FDA lookup waiting for connection',
  local: 'From offline drug list',
  fda: 'From FDA NDC Directory',
  product: 'Product found; this package size isn’t listed',
  notfound: 'Not found in FDA NDC Directory',
};

export default function ScanItem({ scan, isLatest, onNameChange, onQtyChange, onPulledFromChange, onDelete, onRetry }) {
  const nameId = `name-${scan.id}`;
  const info = scan.info || {};
  const time = new Date(scan.timestamp).toLocaleTimeString();
  const details = [info.strength, info.form, info.labeler].filter(Boolean).join(' • ');
  const dscsa = [scan.lot && `Lot ${scan.lot}`, scan.expiry && `Exp ${scan.expiry}`, scan.serial && `SN ${scan.serial}`].filter(Boolean).join(' • ');

  return (
    <li className={`p-3 rounded-lg border-l-4 ${isLatest ? 'bg-indigo-50 border-indigo-500' : 'bg-gray-50 border-gray-300'}`}>
      <div className="flex justify-between items-start gap-2">
        <div className="flex-1 min-w-0">
          <label htmlFor={nameId} className="sr-only">Drug name</label>
          <input
            id={nameId}
            type="text"
            value={scan.drugName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Enter drug name..."
            className="w-full font-semibold text-gray-800 px-2 py-1 border border-gray-300 rounded focus:border-indigo-500 focus:ring focus:ring-indigo-200"
          />
          <p className="font-mono text-xs text-gray-600 mt-1">NDC: {scan.ndc}</p>
          <p className="font-mono text-xs text-gray-500 break-all">Barcode: {scan.barcode.replace(/\u001d/g, ' ')}</p>
          {dscsa && <p className="font-mono text-xs text-gray-500">{dscsa}</p>}
          {details && <p className="text-xs text-gray-600 mt-1">{details}</p>}
          {scan.units && <p className="text-xs text-gray-600">{formatUnits(scan.units)} per package</p>}
          {LOOKUP_LABEL[scan.lookup] && (
            <p className={`text-xs mt-1 ${scan.lookup === 'fda' || scan.lookup === 'local' ? 'text-green-700' : 'text-gray-600'}`}>{LOOKUP_LABEL[scan.lookup]}</p>
          )}
          {scan.lookup === 'error' && (
            <p className="text-xs mt-1 text-red-700">
              {scan.lookupError || 'FDA lookup failed'}{' '}
              <button type="button" onClick={onRetry} className="underline">Retry</button>
            </p>
          )}
          {scan.warnings?.length > 0 && <p className="text-xs text-amber-700 mt-1">⚠ {scan.warnings.join(' · ')}</p>}
          <p className="text-xs text-gray-500 mt-1">{time} • {scan.pharmacy}</p>
        </div>
        <label className="sr-only" htmlFor={`qty-${scan.id}`}>Quantity</label>
        <input
          id={`qty-${scan.id}`}
          type="number"
          min="1"
          value={scan.qty}
          onChange={(e) => onQtyChange(e.target.value)}
          className="w-16 px-2 py-1 text-sm border border-gray-300 rounded flex-shrink-0 text-center font-semibold text-indigo-600"
        />
        <label className="sr-only" htmlFor={`from-${scan.id}`}>Pulled from</label>
        <select
          id={`from-${scan.id}`}
          value={scan.pulledFrom}
          onChange={(e) => onPulledFromChange(e.target.value)}
          className="px-2 py-1 text-sm border border-gray-300 rounded flex-shrink-0"
        >
          <option value="SMS">SMS</option>
          <option value="WMS">WMS</option>
        </select>
        <button
          type="button"
          onClick={onDelete}
          className="text-red-600 hover:text-red-800 hover:bg-red-100 p-1.5 rounded transition-colors flex-shrink-0"
          aria-label={`Delete scan ${scan.drugName || scan.ndc}`}
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
