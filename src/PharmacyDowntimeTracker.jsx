import React, { useState, useRef, useEffect } from 'react';
import { Download, Trash2, Package, AlertCircle, Undo } from 'lucide-react';
import { parseBarcode, resolveNdc, displayNdc, buildDatabaseFromFda, buildDatabaseFromCsv } from './ndc.js';

export default function PharmacyDowntimeTracker() {
  const [scans, setScans] = useState([]);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [qtyInput, setQtyInput] = useState('1');
  const [pulledFrom, setPulledFrom] = useState('SMS');
  const [pharmacy, setPharmacy] = useState('Harborview');
  const [lastScan, setLastScan] = useState(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [showExportReminder, setShowExportReminder] = useState(false);
  const [drugDatabase, setDrugDatabase] = useState(() => new Map());
  const [uploadStatus, setUploadStatus] = useState('');
  const barcodeInputRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, []);

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';

    setUploadStatus('Loading...');

    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        // openFDA NDC download (results[].packaging[].package_ndc)
        const { db, count } = buildDatabaseFromFda(JSON.parse(text));
        setDrugDatabase(db);
        setUploadStatus(`✓ Loaded ${count} packages from FDA database`);
      } else {
        // CSV: header row, then Barcode or NDC, Drug Name
        const { db, count } = buildDatabaseFromCsv(text);
        setDrugDatabase(db);
        setUploadStatus(`✓ Loaded ${count} entries from CSV`);
      }
      setTimeout(() => setUploadStatus(''), 5000);
    } catch (error) {
      console.error('File upload error:', error);
      setUploadStatus('✗ Error loading file - check format');
      setTimeout(() => setUploadStatus(''), 5000);
    }
  };

  const handleScan = () => {
    if (!barcodeInput.trim()) return;

    const barcode = barcodeInput.trim();
    const qty = parseInt(qtyInput) || 1;
    const timestamp = new Date().toISOString();
    const parsed = parseBarcode(barcode);
    const resolved = resolveNdc(barcode, parsed, drugDatabase.size ? drugDatabase : null);
    const ndc = displayNdc(parsed, resolved);
    const drugName = resolved.drugName;
    const warnings = [...parsed.warnings];
    if (resolved.matched === 'ambiguous' && drugDatabase.size) {
      warnings.push('NDC not in the drug database, so its layout is unknown');
    }

    const newScan = {
      id: Date.now() + Math.random(),
      barcode,
      ndc,
      ndc11: resolved.ndc11,
      gtin: parsed.gtin,
      lot: parsed.lot,
      expiry: parsed.expiry,
      serial: parsed.serial,
      warnings,
      drugName,
      qty,
      pulledFrom,
      pharmacy,
      timestamp,
      displayTime: new Date().toLocaleTimeString()
    };

    setScans(prev => [newScan, ...prev]);
    setLastScan({ barcode, qty, pulledFrom, pharmacy, ndc, drugName, warnings });
    setShowFeedback(true);
    
    setBarcodeInput('');
    setQtyInput('1');
    setPulledFrom('SMS');
    barcodeInputRef.current?.focus();

    setTimeout(() => setShowFeedback(false), warnings.length ? 4000 : 1000);
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      handleScan();
    }
  };

  const updateScanDrugName = (scanId, newDrugName) => {
    setScans(prevScans => 
      prevScans.map(scan => 
        scan.id === scanId ? { ...scan, drugName: newDrugName } : scan
      )
    );
  };

  const updateScanPulledFrom = (scanId, newPulledFrom) => {
    setScans(prevScans => 
      prevScans.map(scan => 
        scan.id === scanId ? { ...scan, pulledFrom: newPulledFrom } : scan
      )
    );
  };

  const updateScanQty = (scanId, newQty) => {
    const qty = parseInt(newQty);
    if (qty > 0) {
      setScans(prevScans => 
        prevScans.map(scan => 
          scan.id === scanId ? { ...scan, qty } : scan
        )
      );
    }
  };

  const deleteScan = (scanId) => {
    const scanToDelete = scans.find(s => s.id === scanId);
    if (!scanToDelete) return;
    setDeleteConfirm({ id: scanId, scan: scanToDelete });
  };

  const confirmDelete = () => {
    if (deleteConfirm) {
      setScans(scans.filter(s => s.id !== deleteConfirm.id));
      setDeleteConfirm(null);
    }
  };

  const cancelDelete = () => {
    setDeleteConfirm(null);
  };

  const undoLastScan = () => {
    if (scans.length === 0) return;
    
    const lastScan = scans[0];
    setScans(prev => prev.slice(1));
    setShowFeedback(false);
    
    const undoMsg = document.createElement('div');
    undoMsg.className = 'fixed top-4 right-4 bg-orange-500 text-white px-6 py-3 rounded-lg shadow-lg z-50';
    undoMsg.textContent = `Undone: ${lastScan.barcode} (Qty: ${lastScan.qty})`;
    document.body.appendChild(undoMsg);
    setTimeout(() => document.body.removeChild(undoMsg), 2000);
  };

  // Group by NDC, not by raw barcode text: GS1 DataMatrix codes carry a unique
  // serial number, so every unit of the same drug scans as a different barcode.
  const getTotalsByBarcode = () => {
    const totals = {};
    scans.forEach(scan => {
      const key = scan.ndc11 || scan.gtin || scan.barcode;
      if (!totals[key]) {
        totals[key] = { qty: 0, ndc: scan.ndc, ndc11: scan.ndc11, drugName: scan.drugName, barcode: scan.barcode };
      }
      totals[key].qty += scan.qty;
      if (!totals[key].drugName && scan.drugName) totals[key].drugName = scan.drugName;
    });
    return totals;
  };

  const exportData = () => {
    const totals = getTotalsByBarcode();
    
    const csv = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const ndc11Text = (n) => (n ? `${n.slice(0, 5)}-${n.slice(5, 9)}-${n.slice(9)}` : '');

    let csvContent = "NDC,NDC 11-digit,Drug Name,Total Quantity\n";
    Object.values(totals).forEach((t) => {
      csvContent += [csv(t.ndc11 ? t.ndc : t.barcode), csv(ndc11Text(t.ndc11)), csv(t.drugName), t.qty].join(',') + '\n';
    });
    
    csvContent += "\n\nDetailed Scan History\n";
    csvContent += "Timestamp,Pharmacy,Barcode,NDC,Drug Name,Quantity,Pulled From,NDC 11-digit,GTIN,Lot,Expiration,Serial\n";
    scans.slice().reverse().forEach(scan => {
      csvContent += [
        scan.timestamp, scan.pharmacy, csv(scan.barcode.replace(/\u001d/g, ' ')), csv(scan.ndc), csv(scan.drugName), scan.qty, scan.pulledFrom,
        csv(ndc11Text(scan.ndc11)), csv(scan.gtin), csv(scan.lot), csv(scan.expiry), csv(scan.serial)
      ].join(',') + '\n';
    });

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pharmacy_downtime_${pharmacy}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    
    setShowExportReminder(true);
  };

  const clearAll = () => {
    setClearConfirm(true);
  };

  const confirmClearAll = () => {
    setScans([]);
    setLastScan(null);
    setClearConfirm(false);
  };

  const cancelClearAll = () => {
    setClearConfirm(false);
  };

  const totals = getTotalsByBarcode();

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <div className="max-w-6xl mx-auto">
        {deleteConfirm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 max-w-md mx-4">
              <h3 className="text-lg font-bold text-gray-800 mb-2">Delete Scan?</h3>
              <p className="text-gray-600 mb-4">
                Are you sure you want to delete this scan?<br/>
                <span className="font-mono text-sm">{deleteConfirm.scan.barcode}</span> (Qty: {deleteConfirm.scan.qty})
              </p>
              <div className="flex gap-3 justify-end">
                <button
                  onClick={cancelDelete}
                  className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}

        {clearConfirm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 max-w-md mx-4">
              <h3 className="text-lg font-bold text-gray-800 mb-2">Clear All Data?</h3>
              <p className="text-gray-600 mb-4">
                Are you sure you want to clear all scan data? This cannot be undone.
              </p>
              <div className="flex gap-3 justify-end">
                <button
                  onClick={cancelClearAll}
                  className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmClearAll}
                  className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                >
                  Clear All
                </button>
              </div>
            </div>
          </div>
        )}

        {showExportReminder && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 max-w-lg mx-4">
              <h3 className="text-lg font-bold text-gray-800 mb-3">Next Steps</h3>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                <p className="text-gray-700 mb-2">
                  Once the CSV file is downloaded, email a copy to:
                </p>
                <p className="font-semibold text-gray-800 mb-2">
                  Don Bomgaars
                </p>
                <p className="text-gray-700">
                  Please include your campus location in the email:
                </p>
                <ul className="list-disc list-inside mt-2 text-gray-700">
                  <li>HMC (Harborview Medical Center)</li>
                  <li>ML (Montlake)</li>
                  <li>NW (Northwest)</li>
                </ul>
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => setShowExportReminder(false)}
                  className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Package className="w-8 h-8 text-indigo-600" />
              <h1 className="text-3xl font-bold text-gray-800">Pharmacy Downtime Tracker</h1>
            </div>
            <div className="flex gap-2 flex-wrap items-center">
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                >
                  <Package className="w-4 h-4" />
                  Load Drug DB
                </button>
                {uploadStatus && (
                  <p className="text-xs mt-1 text-gray-600">{uploadStatus}</p>
                )}
              </div>
              <button
                onClick={undoLastScan}
                disabled={scans.length === 0}
                className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                <Undo className="w-4 h-4" />
                Undo Last
              </button>
              <div className="relative group">
                <button
                  onClick={exportData}
                  disabled={scans.length === 0}
                  className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Export
                </button>
                <div className="absolute bottom-full mb-2 right-0 w-64 bg-gray-800 text-white text-xs rounded p-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                  Email CSV to Don Bomgaars with your campus (HMC, ML, or NW)
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <div className="text-sm text-amber-800">
              <p className="font-semibold mb-1">During PIMS downtime:</p>
              <p>1. Load drug database: FDA NDC JSON or custom CSV (Barcode, Drug Name)</p>
              <p>2. Use PIMS-configured scanner to capture medication barcodes</p>
              <p>3. Export captured data and email to Don Bomgaars</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Pharmacy Location
            </label>
            <select
              value={pharmacy}
              onChange={(e) => setPharmacy(e.target.value)}
              className="w-full md:w-64 px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-indigo-500 focus:ring focus:ring-indigo-200 transition-all text-lg font-medium"
            >
              <option value="Harborview">Harborview</option>
              <option value="Montlake">Montlake</option>
              <option value="Northwest">Northwest</option>
            </select>
          </div>
          
          <div className="flex gap-4">
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Scan Barcode
              </label>
              <input
                ref={barcodeInputRef}
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={handleKeyPress}
                placeholder="Scan or enter barcode..."
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-indigo-500 focus:ring focus:ring-indigo-200 transition-all text-lg"
              />
            </div>
            <div className="w-32">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Quantity
              </label>
              <input
                type="number"
                min="1"
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                onKeyDown={handleKeyPress}
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-indigo-500 focus:ring focus:ring-indigo-200 transition-all text-lg"
              />
            </div>
            <div className="w-32">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Pulled From
              </label>
              <select
                value={pulledFrom}
                onChange={(e) => setPulledFrom(e.target.value)}
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg focus:border-indigo-500 focus:ring focus:ring-indigo-200 transition-all text-lg"
              >
                <option value="SMS">SMS</option>
                <option value="WMS">WMS</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                onClick={handleScan}
                className="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium"
              >
                Record
              </button>
            </div>
          </div>

          {showFeedback && lastScan && (
            <div className="mt-4 p-4 bg-green-50 border-2 border-green-500 rounded-lg animate-pulse">
              <p className="text-green-800 font-semibold">
                ✓ Recorded: {lastScan.drugName || `NDC ${lastScan.ndc}`} - Qty: {lastScan.qty} - From: {lastScan.pulledFrom} - Location: {lastScan.pharmacy}
              </p>
              {lastScan.warnings?.length > 0 && (
                <p className="text-amber-800 text-sm mt-1">⚠ {lastScan.warnings.join(' · ')}</p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Summary by Medication</h2>
            {Object.keys(totals).length === 0 ? (
              <p className="text-gray-500 text-center py-8">No scans recorded yet</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {Object.entries(totals).map(([key, t]) => (
                  <div key={key} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <div className="min-w-0">
                      {t.drugName && <p className="text-sm font-semibold text-gray-800">{t.drugName}</p>}
                      <p className="font-mono text-sm text-gray-700 break-all">{t.ndc11 ? `NDC ${t.ndc}` : t.barcode}</p>
                    </div>
                    <span className="font-bold text-indigo-600 ml-4 flex-shrink-0">Qty: {t.qty}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Scan History</h2>
            {scans.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No scans recorded yet</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {scans.map((scan, index) => (
                  <div 
                    key={scan.id} 
                    className={`p-3 rounded-lg border-l-4 ${
                      index === 0 ? 'bg-indigo-50 border-indigo-500' : 'bg-gray-50 border-gray-300'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          value={scan.drugName}
                          onChange={(e) => updateScanDrugName(scan.id, e.target.value)}
                          placeholder="Enter drug name..."
                          className="w-full font-semibold text-gray-800 px-2 py-1 border border-gray-300 rounded focus:border-indigo-500 focus:ring focus:ring-indigo-200"
                        />
                        <p className="font-mono text-xs text-gray-600 mt-1">NDC: {scan.ndc}</p>
                        <p className="font-mono text-xs text-gray-500 break-all">Barcode: {scan.barcode.replace(/\u001d/g, ' ')}</p>
                        {(scan.lot || scan.expiry || scan.serial) && (
                          <p className="font-mono text-xs text-gray-500">
                            {[scan.lot && `Lot ${scan.lot}`, scan.expiry && `Exp ${scan.expiry}`, scan.serial && `SN ${scan.serial}`].filter(Boolean).join(' • ')}
                          </p>
                        )}
                        {scan.warnings?.length > 0 && (
                          <p className="text-xs text-amber-700 mt-1">⚠ {scan.warnings.join(' · ')}</p>
                        )}
                        <p className="text-xs text-gray-500 mt-1">{scan.displayTime} • {scan.pharmacy}</p>
                      </div>
                      <input
                        type="number"
                        min="1"
                        value={scan.qty}
                        onChange={(e) => updateScanQty(scan.id, e.target.value)}
                        className="w-16 px-2 py-1 text-sm border border-gray-300 rounded focus:border-indigo-500 focus:ring focus:ring-indigo-200 flex-shrink-0 text-center font-semibold text-indigo-600"
                      />
                      <select
                        value={scan.pulledFrom}
                        onChange={(e) => updateScanPulledFrom(scan.id, e.target.value)}
                        className="px-2 py-1 text-sm border border-gray-300 rounded focus:border-indigo-500 focus:ring focus:ring-indigo-200 flex-shrink-0"
                      >
                        <option value="SMS">SMS</option>
                        <option value="WMS">WMS</option>
                      </select>
                      <button
                        onClick={() => deleteScan(scan.id)}
                        className="text-red-500 hover:text-red-700 hover:bg-red-100 p-1.5 rounded transition-colors flex-shrink-0"
                        title="Delete this scan"
                        type="button"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 bg-white rounded-lg shadow-lg p-6">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-2xl font-bold text-indigo-600">{scans.length}</p>
              <p className="text-sm text-gray-600">Total Scans</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-indigo-600">{Object.keys(totals).length}</p>
              <p className="text-sm text-gray-600">Unique Items</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-indigo-600">
                {Object.values(totals).reduce((sum, qty) => sum + qty, 0)}
              </p>
              <p className="text-sm text-gray-600">Total Units</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}