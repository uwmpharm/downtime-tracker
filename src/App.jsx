import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Trash2, Package, AlertCircle, Undo, Save, Upload } from 'lucide-react';
import { parseBarcode, displayNdc } from './lib/ndc.js';
import { loadJson, saveJson, requestPersistence } from './lib/storage.js';
import { buildCsv, totalsByNdc, downloadFile } from './lib/exportCsv.js';
import { buildBackup } from './lib/backup.js';
import { useScans } from './hooks/useScans.js';
import { useConnectivity } from './hooks/useConnectivity.js';
import { useDrugLookup, applyEntry } from './hooks/useDrugLookup.js';
import { useOfflineDb } from './hooks/useOfflineDb.js';
import ConnectionBar from './components/ConnectionBar.jsx';
import ScanForm from './components/ScanForm.jsx';
import ScanItem from './components/ScanItem.jsx';
import { SummaryList, Stats } from './components/Summary.jsx';
import ConfirmDialog from './components/ConfirmDialog.jsx';
import UpdateBanner from './components/UpdateBanner.jsx';

const btn = 'flex items-center gap-2 px-4 py-2 rounded-lg transition-colors disabled:cursor-not-allowed';
const today = () => new Date().toISOString().split('T')[0];

function usePersistentState(key, initial) {
  const [value, setValue] = useState(() => loadJson(key, initial));
  useEffect(() => { saveJson(key, value); }, [key, value]);
  return [value, setValue];
}

export default function App() {
  const [settings, setSettings] = usePersistentState('dt.settings', { connected: true, apiKey: '' });
  const [pharmacy, setPharmacy] = usePersistentState('dt.pharmacy', 'Harborview');
  const [pulledFrom, setPulledFrom] = usePersistentState('dt.pulledFrom', 'SMS');
  const [feedback, setFeedback] = useState(null);
  const [dialog, setDialog] = useState(null); // { type: 'delete', scan } | { type: 'clear' } | { type: 'exported' }
  const restoreInputRef = useRef(null);

  const { scans, addScan, updateScan, removeScan, clearAll, restore, markExported, unexported, newSinceExport } = useScans();
  const hasPending = scans.some((s) => s.lookup === 'pending');
  const connectivity = useConnectivity({ enabled: settings.connected, apiKey: settings.apiKey, hasPending });
  const lookup = useDrugLookup({ scans, updateScan, connected: connectivity.connected, apiKey: settings.apiKey, setReachable: connectivity.setReachable });
  const offlineDb = useOfflineDb({ connected: connectivity.connected });
  const totals = useMemo(() => totalsByNdc(scans), [scans]);

  useEffect(() => { requestPersistence(); }, []);

  // Warn before closing the tab with scans that haven't been exported.
  useEffect(() => {
    if (!unexported) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unexported]);

  const handleScan = ({ barcode, qty }) => {
    const parsed = parseBarcode(barcode);
    const { resolved, entry } = lookup.resolveSaved(barcode, parsed);
    let scan = {
      id: crypto.randomUUID(),
      barcode,
      ndc: displayNdc(parsed, resolved),
      ndc11: resolved.ndc11,
      candidates: parsed.candidates,
      gtin: parsed.gtin,
      lot: parsed.lot,
      expiry: parsed.expiry,
      serial: parsed.serial,
      warnings: parsed.warnings,
      drugName: '',
      nameEdited: false,
      info: null,
      units: null,
      lookup: parsed.candidates.length ? 'looking' : 'none',
      lookupError: '',
      qty,
      pulledFrom,
      pharmacy,
      timestamp: new Date().toISOString(),
    };
    if (entry) scan = { ...scan, ...applyEntry(scan, entry, resolved.ndc11, 'local') };

    addScan(scan);
    if (scan.lookup === 'looking') lookup.enqueue([scan]);
    setFeedback({
      kind: 'ok',
      text: `Recorded: ${scan.drugName || `NDC ${scan.ndc}`} - Qty: ${qty} - From: ${pulledFrom} - Location: ${pharmacy}`,
      warnings: scan.warnings,
    });
  };

  const undoLast = () => {
    const last = scans[0];
    if (!last) return;
    removeScan(last.id);
    setFeedback({ kind: 'undo', text: `Undone: ${last.drugName || last.barcode} (Qty: ${last.qty})` });
  };

  const exportCsv = () => {
    downloadFile(`pharmacy_downtime_${pharmacy}_${today()}.csv`, buildCsv(scans), 'text/csv');
    markExported();
    setDialog({ type: 'exported' });
  };

  const downloadBackup = () => {
    downloadFile(`downtime_backup_${pharmacy}_${today()}.json`, buildBackup({ scans, pharmacy }), 'application/json');
    setFeedback({ kind: 'info', text: `Backup saved with ${scans.length} scans. Use Restore Backup on another computer to continue there.` });
  };

  const onRestoreFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { added } = restore(await file.text());
      setFeedback({ kind: 'info', text: `Restored ${added} scan${added === 1 ? '' : 's'} from the backup.` });
    } catch (err) {
      setFeedback({ kind: 'error', text: err.message });
    }
  };

  const feedbackStyle = {
    ok: 'bg-green-50 border-green-500 text-green-800',
    undo: 'bg-orange-50 border-orange-500 text-orange-800',
    info: 'bg-blue-50 border-blue-500 text-blue-800',
    error: 'bg-red-50 border-red-500 text-red-800',
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <div className="max-w-6xl mx-auto">
        <UpdateBanner />

        <header className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-3">
              <Package className="w-8 h-8 text-indigo-600" aria-hidden="true" />
              <h1 className="text-3xl font-bold text-gray-800">Pharmacy Downtime Tracker</h1>
            </div>
            <div className="flex gap-2 flex-wrap items-center">
              <button type="button" onClick={undoLast} disabled={!scans.length} className={`${btn} bg-orange-600 text-white hover:bg-orange-700 disabled:bg-gray-300`}>
                <Undo className="w-4 h-4" aria-hidden="true" /> Undo Last
              </button>
              <button type="button" onClick={exportCsv} disabled={!scans.length} className={`${btn} bg-green-600 text-white hover:bg-green-700 disabled:bg-gray-300`}>
                <Download className="w-4 h-4" aria-hidden="true" /> Export
              </button>
              <button type="button" onClick={downloadBackup} disabled={!scans.length} className={`${btn} bg-white text-gray-800 border border-gray-300 hover:bg-gray-50 disabled:text-gray-400`}>
                <Save className="w-4 h-4" aria-hidden="true" /> Save Backup
              </button>
              <button type="button" onClick={() => restoreInputRef.current?.click()} className={`${btn} bg-white text-gray-800 border border-gray-300 hover:bg-gray-50`}>
                <Upload className="w-4 h-4" aria-hidden="true" /> Restore Backup
              </button>
              <input ref={restoreInputRef} type="file" accept=".json,application/json" onChange={onRestoreFile} className="hidden" aria-hidden="true" tabIndex={-1} />
              <button type="button" onClick={() => setDialog({ type: 'clear' })} disabled={!scans.length} className={`${btn} bg-white text-red-700 border border-red-300 hover:bg-red-50 disabled:text-gray-400 disabled:border-gray-200`}>
                <Trash2 className="w-4 h-4" aria-hidden="true" /> Clear All
              </button>
            </div>
          </div>

          {unexported && (
            <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {newSinceExport > 0
                ? `${newSinceExport} scan${newSinceExport === 1 ? '' : 's'} not exported yet.`
                : 'Changes since the last export haven’t been exported.'}{' '}
              Export before you close the tab or clear the data.
            </p>
          )}

          <ConnectionBar connectivity={connectivity} settings={settings} setSettings={setSettings} offlineDb={offlineDb} savedCount={lookup.savedCount} />

          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0" aria-hidden="true" />
            <div className="text-sm text-amber-800">
              <p className="font-semibold mb-1">During PIMS downtime:</p>
              <p>1. Use PIMS-configured scanner to capture medication barcodes</p>
              <p>2. Drug names come from the offline drug list, or from the FDA in connected mode</p>
              <p>3. Export captured data and email to Don Bomgaars with your campus (HMC, ML, or NW)</p>
            </div>
          </div>
        </header>

        <section className="bg-white rounded-lg shadow-lg p-6 mb-6" aria-label="Record a scan">
          <ScanForm pharmacy={pharmacy} setPharmacy={setPharmacy} pulledFrom={pulledFrom} setPulledFrom={setPulledFrom} onScan={handleScan} />
          {/* Always present so screen readers announce each result. */}
          <div aria-live="polite" className="mt-4">
            {feedback && (
              <div className={`p-4 border-2 rounded-lg ${feedbackStyle[feedback.kind]}`}>
                <p className="font-semibold">{feedback.kind === 'ok' ? '✓ ' : ''}{feedback.text}</p>
                {feedback.warnings?.length > 0 && <p className="text-amber-800 text-sm mt-1">⚠ {feedback.warnings.join(' · ')}</p>}
              </div>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SummaryList totals={totals} />
          <section className="bg-white rounded-lg shadow-lg p-6" aria-labelledby="history-title">
            <h2 id="history-title" className="text-xl font-bold text-gray-800 mb-4">Scan History</h2>
            {scans.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No scans recorded yet</p>
            ) : (
              <ul className="space-y-2 max-h-96 overflow-y-auto">
                {scans.map((scan, i) => (
                  <ScanItem
                    key={scan.id}
                    scan={scan}
                    isLatest={i === 0}
                    onNameChange={(v) => updateScan(scan.id, { drugName: v, nameEdited: true }, { user: true })}
                    onQtyChange={(v) => { const q = parseInt(v, 10); if (q > 0) updateScan(scan.id, { qty: q }, { user: true }); }}
                    onPulledFromChange={(v) => updateScan(scan.id, { pulledFrom: v }, { user: true })}
                    onDelete={() => setDialog({ type: 'delete', scan })}
                    onRetry={() => lookup.retry(scan)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        <Stats scans={scans} totals={totals} />
      </div>

      <ConfirmDialog
        open={dialog?.type === 'delete'}
        title="Delete scan?"
        confirmLabel="Delete"
        destructive
        onClose={(ok) => { if (ok && dialog?.scan) removeScan(dialog.scan.id); setDialog(null); }}
      >
        {dialog?.scan && (
          <p>
            {dialog.scan.drugName && <>{dialog.scan.drugName}<br /></>}
            <span className="font-mono text-sm">{dialog.scan.barcode}</span> (Qty: {dialog.scan.qty})
          </p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog?.type === 'clear'}
        title="Clear all data?"
        confirmLabel="Clear All"
        destructive
        onClose={(ok) => { if (ok) { clearAll(); setFeedback(null); } setDialog(null); }}
      >
        <p>This deletes all {scans.length} scans from this computer and can&rsquo;t be undone.</p>
        {unexported && <p className="mt-2 font-semibold text-red-700">Some scans haven&rsquo;t been exported.</p>}
      </ConfirmDialog>

      <ConfirmDialog open={dialog?.type === 'exported'} title="Next steps" confirmLabel="Got it" cancelLabel={null} onClose={() => setDialog(null)}>
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <p className="mb-2">Once the CSV file is downloaded, email a copy to:</p>
          <p className="font-semibold mb-2">Don Bomgaars</p>
          <p>Please include your campus location in the email:</p>
          <ul className="list-disc list-inside mt-2">
            <li>HMC (Harborview Medical Center)</li>
            <li>ML (Montlake)</li>
            <li>NW (Northwest)</li>
          </ul>
        </div>
      </ConfirmDialog>
    </div>
  );
}
