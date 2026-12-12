import { useCallback, useEffect, useRef, useState } from 'react';
import { loadScans, saveScans } from '../lib/scanStore.js';
import { loadJson, saveJson } from '../lib/storage.js';
import { mergeBackup } from '../lib/backup.js';

/**
 * Scans saved on this device, plus tracking of what hasn't been exported.
 * "Changed" means something the user did (scan, edit, delete, restore);
 * names filled in by lookups don't count.
 */
export function useScans() {
  const [scans, setScans] = useState(loadScans);
  const [exportState, setExportState] = useState(() => loadJson('dt.export', { exportedAt: null, changedAt: null }));
  const scansRef = useRef(scans);
  scansRef.current = scans;

  useEffect(() => { saveScans(scans); }, [scans]);
  useEffect(() => { saveJson('dt.export', exportState); }, [exportState]);

  const touch = () => setExportState((s) => ({ ...s, changedAt: new Date().toISOString() }));

  const addScan = useCallback((scan) => {
    setScans((prev) => [scan, ...prev]);
    touch();
  }, []);

  /** patch: object or (scan) => object. user: true when the person made the change. */
  const updateScan = useCallback((id, patch, { user = false } = {}) => {
    setScans((prev) => prev.map((s) => (s.id === id ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } : s)));
    if (user) touch();
  }, []);

  const removeScan = useCallback((id) => {
    setScans((prev) => prev.filter((s) => s.id !== id));
    touch();
  }, []);

  const clearAll = useCallback(() => {
    setScans([]);
    setExportState({ exportedAt: null, changedAt: null });
  }, []);

  /** Merge a backup file's text into the current scans. Throws on a bad file. */
  const restore = useCallback((text) => {
    const result = mergeBackup(text, scansRef.current);
    setScans(result.scans);
    touch();
    return result;
  }, []);

  const markExported = useCallback(() => {
    setExportState((s) => ({ ...s, exportedAt: new Date().toISOString() }));
  }, []);

  const { exportedAt, changedAt } = exportState;
  const unexported = scans.length > 0 && (!exportedAt || (changedAt && changedAt > exportedAt));
  const newSinceExport = exportedAt ? scans.filter((s) => s.timestamp > exportedAt).length : scans.length;

  return { scans, addScan, updateScan, removeScan, clearAll, restore, markExported, unexported, newSinceExport, exportedAt };
}
