import React, { useState, useRef, useEffect } from 'react';
import { Download, Trash2, Package, AlertCircle, Undo } from 'lucide-react';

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
  const [drugDatabase, setDrugDatabase] = useState({});
  const [uploadStatus, setUploadStatus] = useState('');
  const barcodeInputRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, []);

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setUploadStatus('Loading...');

    try {
      const fileName = file.name.toLowerCase();
      
      // Check if it's a JSON file (FDA format)
      if (fileName.endsWith('.json')) {
        const text = await file.text();
        const data = JSON.parse(text);
        const database = {};
        
        // FDA NDC JSON format: array of drug objects
        // Structure: {product_ndc, generic_name, brand_name, ...}
        let count = 0;
        const drugs = Array.isArray(data) ? data : data.results || [];
        
        drugs.forEach(drug => {
          if (!drug.product_ndc) return;
          
          const ndc = drug.product_ndc;
          const drugName = drug.brand_name || drug.generic_name || drug.nonproprietary_name || '';
          
          if (drugName) {
            // Store by NDC with and without hyphens
            database[ndc] = drugName;
            database[ndc.replace(/-/g, '')] = drugName;
            count++;
          }
        });
        
        setDrugDatabase(database);
        setUploadStatus(`✓ Loaded ${count} drugs from FDA database`);
        setTimeout(() => setUploadStatus(''), 5000);
      }
      // CSV format
      else {
        const text = await file.text();
        const lines = text.split('\n');
        const database = {};
        
        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          
          const matches = line.match(/(".*?"|[^,]+)(?=\s*,|\s*$)/g);
          if (!matches || matches.length < 2) continue;
          
          const barcode = matches[0].replace(/"/g, '').trim();
          const drugName = matches[1].replace(/"/g, '').trim();
          
          if (barcode && drugName) {
            database[barcode] = drugName;
            const ndc = parseNDC(barcode);
            if (ndc) {
              database[ndc] = drugName;
              database[ndc.replace(/-/g, '')] = drugName;
            }
          }
        }
        
        setDrugDatabase(database);
        setUploadStatus(`✓ Loaded ${Object.keys(database).length} entries from CSV`);
        setTimeout(() => setUploadStatus(''), 3000);
      }
    } catch (error) {
      console.error('File upload error:', error);
      setUploadStatus('✗ Error loading file - check format');
      setTimeout(() => setUploadStatus(''), 5000);
    }
  };

  const parseNDC = (barcode) => {
    if (!barcode) return null;
    
    const cleaned = barcode.replace(/[^0-9]/g, '');
    
    let ndc = null;
    
    if (barcode.startsWith(']C1') && cleaned.length >= 10) {
      const last10 = cleaned.substring(cleaned.length - 10);
      const padded = '0' + last10;
      ndc = `${padded.substring(0, 4)}-${padded.substring(4, 8)}-${padded.substring(8, 11)}`;
    }
    else if (barcode.includes('PIMS')) {
      if (cleaned.length === 10) {
        const padded = '0' + cleaned;
        ndc = `${padded.substring(0, 4)}-${padded.substring(4, 8)}-${padded.substring(8, 11)}`;
      } else if (cleaned.length === 11) {
        ndc = `${cleaned.substring(0, 5)}-${cleaned.substring(5, 9)}-${cleaned.substring(9, 11)}`;
      }
    }
    else if (cleaned.startsWith('3') && cleaned.length === 12) {
      const ndcDigits = cleaned.substring(1, 12);
      
      if (ndcDigits.startsWith('0')) {
        ndc = `${ndcDigits.substring(0, 4)}-${ndcDigits.substring(4, 8)}-${ndcDigits.substring(8, 11)}`;
      } else {
        ndc = `${ndcDigits.substring(0, 5)}-${ndcDigits.substring(5, 8)}-${ndcDigits.substring(8, 11)}`;
      }
    }
    else if (cleaned.startsWith('01') && cleaned.length >= 16) {
      const gtin = cleaned.substring(2, 16);
      const ndcDigits = gtin.substring(3, 14);
      ndc = `${ndcDigits.substring(0, 5)}-${ndcDigits.substring(5, 9)}-${ndcDigits.substring(9, 11)}`;
    }
    else if (cleaned.length === 11) {
      ndc = `${cleaned.substring(0, 5)}-${cleaned.substring(5, 9)}-${cleaned.substring(9, 11)}`;
    }
    else if (cleaned.length === 10) {
      const padded = '0' + cleaned;
      ndc = `${padded.substring(0, 5)}-${padded.substring(5, 9)}-${padded.substring(9, 11)}`;
    }
    
    return ndc;
  };

  const lookupDrugName = (barcode, ndc) => {
    if (drugDatabase[barcode]) {
      return drugDatabase[barcode];
    }
    
    if (ndc) {
      if (drugDatabase[ndc]) {
        return drugDatabase[ndc];
      }
      const ndcClean = ndc.replace(/-/g, '');
      if (drugDatabase[ndcClean]) {
        return drugDatabase[ndcClean];
      }
    }
    
    return '';
  };

  const handleScan = () => {
    if (!barcodeInput.trim()) return;

    const barcode = barcodeInput.trim();
    const qty = parseInt(qtyInput) || 1;
    const timestamp = new Date().toISOString();
    const ndc = parseNDC(barcode);
    const drugName = lookupDrugName(barcode, ndc);

    const newScan = {
      id: Date.now() + Math.random(),
      barcode,
      ndc: ndc || 'N/A',
      drugName,
      qty,
      pulledFrom,
      pharmacy,
      timestamp,
      displayTime: new Date().toLocaleTimeString()
    };

    setScans(prev => [newScan, ...prev]);
    setLastScan({ barcode, qty, pulledFrom, pharmacy, ndc, drugName });
    setShowFeedback(true);
    
    setBarcodeInput('');
    setQtyInput('1');
    setPulledFrom('SMS');
    barcodeInputRef.current?.focus();

    setTimeout(() => setShowFeedback(false), 1000);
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

  const getTotalsByBarcode = () => {
    const totals = {};
    scans.forEach(scan => {
      if (totals[scan.barcode]) {
        totals[scan.barcode] += scan.qty;
      } else {
        totals[scan.barcode] = scan.qty;
      }
    });
    return totals;
  };

  const exportData = () => {
    const totals = getTotalsByBarcode();
    
    let csvContent = "Barcode,Total Quantity\n";
    Object.entries(totals).forEach(([barcode, qty]) => {
      csvContent += `${barcode},${qty}\n`;
    });
    
    csvContent += "\n\nDetailed Scan History\n";
    csvContent += "Timestamp,Pharmacy,Barcode,NDC,Drug Name,Quantity,Pulled From\n";
    scans.slice().reverse().forEach(scan => {
      csvContent += `${scan.timestamp},${scan.pharmacy},"${scan.barcode}",${scan.ndc},"${scan.drugName}",${scan.qty},${scan.pulledFrom}\n`;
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
                {Object.entries(totals).map(([barcode, qty]) => (
                  <div key={barcode} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="font-mono text-sm text-gray-700 break-all">{barcode}</span>
                    <span className="font-bold text-indigo-600 ml-4">Qty: {qty}</span>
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
                        <p className="font-mono text-xs text-gray-500">Barcode: {scan.barcode}</p>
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