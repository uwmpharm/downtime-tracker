import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Download, Trash2, Package, AlertCircle, Undo, Wifi, WifiOff } from 'lucide-react';
import { parseBarcode, resolveNdc, displayNdc, formatNdc11, buildDatabaseFromFda, buildDatabaseFromCsv } from './ndc.js';
import { lookupFda, checkReachable } from './fda.js';
import { loadMap, saveMap, loadJson, saveJson, requestPersistence } from './storage.js';

// Lookup status of a scan:
//   local       resolved from the loaded drug database or saved FDA results
//   looking     FDA lookup in progress
//   pending     needs an FDA lookup; runs when connected mode is available
//   fda         found in the FDA NDC Directory (package level)
//   fda-product only the product was found, not this package size
//   notfound    not in the FDA NDC Directory
//   error       lookup failed for a reason other than being offline
//   none        nothing to look up (not a drug barcode)
const DONE = new Set(['local', 'fda', 'fda-product', 'notfound', 'none']);

const LOOKUP_LABEL = {
  looking: 'Looking up in FDA directory…',
  pending: 'FDA lookup waiting for connection',
  fda: 'From FDA NDC Directory',
  'fda-product': 'FDA: product found, this package size isn\u2019t listed',
  notfound: 'Not found in FDA NDC Directory',
};

export default function PharmacyDowntimeTracker() {
  const [scans, setScans] = useState(() => loadJson('dt.scans', []));
  const [barcodeInput, setBarcodeInput] = useState('');
  const [qtyInput, setQtyInput] = useState('1');
  const [pulledFrom, setPulledFrom] = useState('SMS');
  const [pharmacy, setPharmacy] = useState(() => loadJson('dt.pharmacy', 'Harborview'));
  const [lastScan, setLastScan] = useState(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [showExportReminder, setShowExportReminder] = useState(false);
  const [drugDatabase, setDrugDatabase] = useState(() => new Map());
  const [dbInfo, setDbInfo] = useState(() => loadJson('dt.dbInfo', null));
  const [fdaCache, setFdaCache] = useState(() => new Map());
  const [settings, setSettings] = useState(() => ({ connected: true, apiKey: '', ...loadJson('dt.settings', {}) }));
  const [online, setOnline] = useState(() => navigator.onLine);
  // null = not checked yet, true/false = last result of a real reachability check
  const [reachable, setReachable] = useState(null);
  const [uploadStatus, setUploadStatus] = useState('');
  const barcodeInputRef = useRef(null);
  const fileInputRef = useRef(null);

  // Connected mode needs all three: lookups switched on, a network, and the
  // lookup service actually answering (a network alone isn't enough).
  const connected = settings.connected && online && reachable !== false;

  // Refs so the lookup queue always sees current values.
  const connectedRef = useRef(connected);
  const settingsRef = useRef(settings);
  const lookupDbRef = useRef({ drugDatabase, fdaCache });
  const scansRef = useRef(scans);
  connectedRef.current = connected;
  settingsRef.current = settings;
  lookupDbRef.current = { drugDatabase, fdaCache };
  scansRef.current = scans;

  useEffect(() => {
    barcodeInputRef.current?.focus();
    requestPersistence();
    loadMap('drugDatabase').then(setDrugDatabase);
    loadMap('fdaCache').then(setFdaCache);

    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const runReachabilityCheck = useCallback(async () => {
    if (!settingsRef.current.connected || !navigator.onLine || document.hidden) return;
    setReachable(await checkReachable({ apiKey: settingsRef.current.apiKey }));
  }, []);

  // Check when the app opens, when the network comes back, and when settings change.
  useEffect(() => {
    if (!settings.connected) return;
    if (!online) { setReachable(null); return; }
    runReachabilityCheck();
  }, [online, settings.connected, settings.apiKey, runReachabilityCheck]);

  // Keep checking: every minute while unreachable or while scans are waiting,
  // otherwise every 5 minutes. Paused while the tab is in the background.
  const hasPending = scans.some((s) => s.lookup === 'pending');
  useEffect(() => {
    if (!settings.connected || !online) return;
    const delay = reachable === false || hasPending ? 60_000 : 300_000;
    const timer = setInterval(runReachabilityCheck, delay);
    const onVisible = () => { if (!document.hidden) runReachabilityCheck(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [settings.connected, online, reachable, hasPending, runReachabilityCheck]);

  useEffect(() => { saveJson('dt.scans', scans); }, [scans]);
  useEffect(() => { saveJson('dt.pharmacy', pharmacy); }, [pharmacy]);
  useEffect(() => { saveJson('dt.settings', settings); }, [settings]);

  /** Read-only view over the loaded database plus saved FDA results. */
  const lookupView = () => {
    const { drugDatabase: a, fdaCache: b } = lookupDbRef.current;
    return {
      size: a.size + b.size,
      get: (k) => b.get(k) ?? a.get(k),
      has: (k) => b.has(k) || a.has(k),
    };
  };

  const updateScan = (id, patch) => {
    setScans((prev) => prev.map((s) => (s.id === id ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } : s)));
  };

  /** Fields to apply to a scan from a database entry or FDA result. */
  const applyEntry = (scan, entry, ndc11, lookup) => ({
    ndc: entry.ndc10 || (ndc11 ? formatNdc11(ndc11) : scan.ndc),
    ndc11: ndc11 || scan.ndc11,
    drugName: scan.drugName || entry.name || '',
    info: {
      generic: entry.generic || '',
      strength: entry.strength || '',
      form: entry.form || '',
      labeler: entry.labeler || '',
      packageDescription: entry.packageDescription || '',
    },
    lookup,
  });

  // FDA lookups run one at a time so a fast scanner doesn't flood the API.
  const queueRef = useRef([]);
  const busyRef = useRef(false);

  const processQueue = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      while (queueRef.current.length) {
        const { scan, background } = queueRef.current.shift();
        const current = scansRef.current.find((s) => s.id === scan.id) || scan;
        if (DONE.has(current.lookup)) continue;
        if (!connectedRef.current) {
          updateScan(scan.id, { lookup: 'pending' });
          continue;
        }

        // An earlier lookup may already have found this NDC.
        const parsed = { candidates: scan.candidates || [] };
        const view = lookupView();
        const local = resolveNdc(scan.barcode, parsed, view);
        if (local.matched === 'package') {
          const entry = view.get(`ndc11:${local.ndc11}`);
          updateScan(scan.id, (s) => applyEntry(s, entry, local.ndc11, 'local'));
          continue;
        }

        updateScan(scan.id, { lookup: 'looking' });
        try {
          const hit = await lookupFda(parsed.candidates, { apiKey: settingsRef.current.apiKey, background });
          setReachable(true);
          if (!hit) {
            updateScan(scan.id, { lookup: 'notfound' });
            continue;
          }
          const entry = { name: hit.name, ndc10: hit.ndc10, generic: hit.generic, strength: hit.strength, form: hit.form, labeler: hit.labeler, packageDescription: hit.packageDescription };
          setFdaCache((prev) => {
            const next = new Map(prev);
            if (hit.level === 'package' && hit.ndc11) next.set(`ndc11:${hit.ndc11}`, entry);
            if (hit.ndc11) next.set(`ndc9:${hit.ndc11.slice(0, 9)}`, { ...entry, packageDescription: '' });
            lookupDbRef.current = { ...lookupDbRef.current, fdaCache: next };
            saveMap('fdaCache', next);
            return next;
          });
          updateScan(scan.id, (s) => applyEntry(s, entry, hit.ndc11, hit.level === 'package' ? 'fda' : 'fda-product'));
        } catch (err) {
          const offline = err.name === 'TimeoutError' || err instanceof TypeError || !navigator.onLine;
          if (offline) {
            // Switch to local mode now so the rest of the queue doesn't wait on timeouts.
            connectedRef.current = false;
            setReachable(false);
            updateScan(scan.id, { lookup: 'pending' });
          } else {
            setReachable(true);
            updateScan(scan.id, { lookup: 'error', lookupError: err.message });
          }
        }
      }
    } finally {
      busyRef.current = false;
    }
  }, []);

  const enqueueLookup = useCallback((items, background = false) => {
    queueRef.current.push(...items.map((scan) => ({ scan, background })));
    processQueue();
  }, [processQueue]);

  // When connected mode becomes available, look up everything scanned while offline.
  useEffect(() => {
    if (!connected) return;
    const waiting = scansRef.current.filter((s) => s.lookup === 'pending' || s.lookup === 'looking');
    if (waiting.length) enqueueLookup(waiting, true);
  }, [connected, enqueueLookup]);

  const retryLookup = (scan) => {
    updateScan(scan.id, { lookup: 'pending', lookupError: '' });
    enqueueLookup([{ ...scan, lookup: 'pending' }]);
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';

    setUploadStatus('Loading...');

    try {
      const text = await file.text();
      const isJson = file.name.toLowerCase().endsWith('.json');
      // JSON: openFDA NDC download (results[].packaging[].package_ndc)
      // CSV: header row, then Barcode or NDC, Drug Name
      const { db, count } = isJson ? buildDatabaseFromFda(JSON.parse(text)) : buildDatabaseFromCsv(text);
      setDrugDatabase(db);
      const info = { name: file.name, count, kind: isJson ? 'packages' : 'entries', loadedAt: new Date().toISOString() };
      setDbInfo(info);
      saveJson('dt.dbInfo', info);
      await saveMap('drugDatabase', db);
      setUploadStatus(`✓ Loaded ${count} ${info.kind}; saved on this device`);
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
    const view = lookupView();
    const resolved = resolveNdc(barcode, parsed, view.size ? view : null);
    const ndc = displayNdc(parsed, resolved);
    const warnings = [...parsed.warnings];

    const resolvedLocally = resolved.matched === 'package' || resolved.matched === 'barcode';
    const entry = resolved.matched === 'package' ? view.get(`ndc11:${resolved.ndc11}`) : null;
    let lookup = 'none';
    if (resolvedLocally) lookup = 'local';
    else if (parsed.candidates.length) lookup = connected ? 'looking' : 'pending';

    const newScan = {
      id: Date.now() + Math.random(),
      barcode,
      ndc,
      ndc11: resolved.ndc11,
      candidates: parsed.candidates,
      gtin: parsed.gtin,
      lot: parsed.lot,
      expiry: parsed.expiry,
      serial: parsed.serial,
      warnings,
      drugName: resolved.drugName,
      info: entry ? applyEntry({ drugName: '' }, entry, resolved.ndc11, 'local').info : null,
      lookup,
      qty,
      pulledFrom,
      pharmacy,
      timestamp,
      displayTime: new Date().toLocaleTimeString()
    };

    setScans(prev => [newScan, ...prev]);
    setLastScan({ barcode, qty, pulledFrom, pharmacy, ndc, drugName: resolved.drugName, warnings });
    setShowFeedback(true);
    if (lookup === 'looking') enqueueLookup([newScan]);
    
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
    csvContent += "Timestamp,Pharmacy,Barcode,NDC,Drug Name,Quantity,Pulled From,NDC 11-digit,GTIN,Lot,Expiration,Serial,Generic Name,Strength,Dosage Form,Labeler,Package,Name Source\n";
    scans.slice().reverse().forEach(scan => {
      const info = scan.info || {};
      csvContent += [
        scan.timestamp, scan.pharmacy, csv(scan.barcode.replace(/\u001d/g, ' ')), csv(scan.ndc), csv(scan.drugName), scan.qty, scan.pulledFrom,
        csv(ndc11Text(scan.ndc11)), csv(scan.gtin), csv(scan.lot), csv(scan.expiry), csv(scan.serial),
        csv(info.generic), csv(info.strength), csv(info.form), csv(info.labeler), csv(info.packageDescription), csv(scan.lookup)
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
              <button
                onClick={clearAll}
                disabled={scans.length === 0}
                className="flex items-center gap-2 px-4 py-2 bg-white text-red-700 border border-red-300 rounded-lg hover:bg-red-50 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Clear All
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

          <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg p-3 mb-3 border ${connected ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
            <p className="flex items-center gap-2 font-semibold text-gray-800" role="status">
              {connected ? <Wifi className="w-5 h-5 text-green-700" aria-hidden="true" /> : <WifiOff className="w-5 h-5 text-gray-600" aria-hidden="true" />}
              {connected
                ? 'Connected mode: unknown NDCs are looked up from the FDA'
                : !settings.connected
                  ? 'Local mode: online lookups are off'
                  : !online
                    ? 'Local mode: offline. Lookups will run when the connection returns'
                    : 'Local mode: the network is up but the FDA lookup service can\u2019t be reached. Checking again every minute'}
            </p>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={settings.connected}
                onChange={(e) => setSettings((s) => ({ ...s, connected: e.target.checked }))}
                className="w-4 h-4"
              />
              Look up drugs online (FDA)
            </label>
            <details className="text-sm text-gray-700">
              <summary className="cursor-pointer">Settings</summary>
              <div className="mt-2 space-y-2">
                <label className="block">
                  <span className="block mb-1">Your own openFDA API key (optional; leave blank to use the shared lookup service)</span>
                  <input
                    type="password"
                    autoComplete="off"
                    value={settings.apiKey}
                    onChange={(e) => setSettings((s) => ({ ...s, apiKey: e.target.value.trim() }))}
                    className="w-full md:w-96 px-3 py-2 border border-gray-300 rounded"
                  />
                </label>
                <p className="text-xs text-gray-600">
                  Drug database: {dbInfo ? `${dbInfo.name} (${dbInfo.count} ${dbInfo.kind}), saved on this device` : 'none loaded'}
                  {' · '}Saved FDA lookups: {[...fdaCache.keys()].filter((k) => k.startsWith('ndc11:')).length}
                </p>
                <p className="text-xs text-gray-600">Only NDC numbers are sent to the FDA. Scans stay on this device.</p>
              </div>
            </details>
          </div>

          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <div className="text-sm text-amber-800">
              <p className="font-semibold mb-1">During PIMS downtime:</p>
              <p>1. Optional: load a drug database (FDA NDC JSON or CSV of Barcode, Drug Name) so names work offline. In connected mode, unknown NDCs are looked up automatically</p>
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
                        {scan.info && (scan.info.strength || scan.info.form || scan.info.labeler) && (
                          <p className="text-xs text-gray-600 mt-1">
                            {[scan.info.strength, scan.info.form, scan.info.labeler].filter(Boolean).join(' • ')}
                          </p>
                        )}
                        {scan.info?.packageDescription && (
                          <p className="text-xs text-gray-500">{scan.info.packageDescription}</p>
                        )}
                        {LOOKUP_LABEL[scan.lookup] && (
                          <p className={`text-xs mt-1 ${scan.lookup === 'fda' ? 'text-green-700' : 'text-gray-600'}`}>{LOOKUP_LABEL[scan.lookup]}</p>
                        )}
                        {scan.lookup === 'error' && (
                          <p className="text-xs mt-1 text-red-700">
                            {scan.lookupError || 'FDA lookup failed'}{' '}
                            <button type="button" onClick={() => retryLookup(scan)} className="underline">Retry</button>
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