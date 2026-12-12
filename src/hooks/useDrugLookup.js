import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveNdc, formatNdc11 } from '../lib/ndc.js';
import { lookupFda } from '../lib/fda.js';
import { lookupSnapshot } from '../lib/offlineDb.js';
import { loadMap, saveMap } from '../lib/storage.js';

// Lookup status of a scan:
//   looking   lookup in progress
//   local     named from the offline drug list or a saved FDA result
//   product   only the product was found, not this package size
//   fda       found in the FDA NDC Directory online
//   pending   not in the offline list; FDA lookup waits for connected mode
//   notfound  not in the FDA NDC Directory
//   error     lookup failed for a reason other than being offline
//   none      nothing to look up (not a drug barcode)
export const DONE = new Set(['local', 'fda', 'product', 'notfound', 'none']);

/** Fields to set on a scan from a lookup result. Never overwrites a typed name. */
export function applyEntry(scan, entry, ndc11, lookup) {
  return {
    ndc: entry.ndc10 || (ndc11 ? formatNdc11(ndc11) : scan.ndc),
    ndc11: ndc11 || scan.ndc11,
    drugName: scan.nameEdited ? scan.drugName : scan.drugName || entry.name || '',
    info: {
      generic: entry.generic || '',
      strength: entry.strength || '',
      form: entry.form || '',
      labeler: entry.labeler || '',
      packageDescription: entry.packageDescription || '',
    },
    units: entry.units || scan.units || null,
    lookup,
    lookupError: '',
  };
}

/**
 * Names scans: saved FDA results first (instant), then the offline drug
 * list (works offline), then the FDA online when connected. Runs one lookup
 * at a time so a fast scanner doesn't flood the API.
 */
export function useDrugLookup({ scans, updateScan, connected, apiKey, setReachable }) {
  const [fdaCache, setFdaCache] = useState(() => new Map());
  const cacheRef = useRef(fdaCache);
  const scansRef = useRef(scans);
  const connectedRef = useRef(connected);
  const apiKeyRef = useRef(apiKey);
  scansRef.current = scans;
  connectedRef.current = connected;
  apiKeyRef.current = apiKey;

  useEffect(() => {
    loadMap('fdaCache').then((m) => { cacheRef.current = m; setFdaCache(m); });
  }, []);

  /** Instant match from saved FDA results, for the moment of scanning. */
  const resolveSaved = useCallback((barcode, parsed) => {
    const r = resolveNdc(barcode, parsed, cacheRef.current);
    if (r.matched !== 'package') return { resolved: r, entry: null };
    return { resolved: r, entry: cacheRef.current.get(`ndc11:${r.ndc11}`) };
  }, []);

  const saveToCache = (hit, entry) => {
    const next = new Map(cacheRef.current);
    if (hit.level === 'package' && hit.ndc11) next.set(`ndc11:${hit.ndc11}`, entry);
    if (hit.ndc11) next.set(`ndc9:${hit.ndc11.slice(0, 9)}`, { ...entry, packageDescription: '', units: null });
    cacheRef.current = next;
    setFdaCache(next);
    saveMap('fdaCache', next);
  };

  const queue = useRef([]);
  const busy = useRef(false);

  const processQueue = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (queue.current.length) {
        const { scan, background } = queue.current.shift();
        const current = scansRef.current.find((s) => s.id === scan.id) || scan;
        if (DONE.has(current.lookup)) continue;
        const candidates = scan.candidates || [];

        // 1. Saved FDA results (an earlier scan may have found this NDC).
        const saved = resolveNdc(scan.barcode, { candidates }, cacheRef.current);
        if (saved.matched === 'package') {
          const entry = cacheRef.current.get(`ndc11:${saved.ndc11}`);
          updateScan(scan.id, (s) => applyEntry(s, entry, saved.ndc11, 'local'));
          continue;
        }

        // 2. Offline drug list.
        const offline = await lookupSnapshot(candidates);
        if (offline?.level === 'package') {
          updateScan(scan.id, (s) => applyEntry(s, offline.entry, offline.ndc11, 'local'));
          continue;
        }

        // 3. FDA online.
        if (!connectedRef.current) {
          if (offline) updateScan(scan.id, (s) => ({ ...applyEntry(s, offline.entry, offline.ndc11, 'pending') }));
          else updateScan(scan.id, { lookup: 'pending' });
          continue;
        }
        updateScan(scan.id, { lookup: 'looking' });
        try {
          const hit = await lookupFda(candidates, { apiKey: apiKeyRef.current, background });
          setReachable(true);
          if (!hit) {
            if (offline) updateScan(scan.id, (s) => applyEntry(s, offline.entry, offline.ndc11, 'product'));
            else updateScan(scan.id, { lookup: 'notfound' });
            continue;
          }
          const entry = {
            name: hit.name, ndc10: hit.ndc10, generic: hit.generic, strength: hit.strength, form: hit.form,
            labeler: hit.labeler, packageDescription: hit.packageDescription, units: hit.units,
          };
          saveToCache(hit, entry);
          updateScan(scan.id, (s) => applyEntry(s, entry, hit.ndc11, hit.level === 'package' ? 'fda' : 'product'));
        } catch (err) {
          const offlineErr = err.name === 'TimeoutError' || err instanceof TypeError || !navigator.onLine;
          if (offlineErr) {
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
      busy.current = false;
    }
  }, [updateScan, setReachable]);

  const enqueue = useCallback((items, background = false) => {
    queue.current.push(...items.map((scan) => ({ scan, background })));
    processQueue();
  }, [processQueue]);

  // On open: finish anything interrupted. In connected mode: look up waiting scans.
  useEffect(() => {
    const waiting = scansRef.current.filter((s) => s.lookup === 'looking' || (connected && s.lookup === 'pending'));
    if (waiting.length) enqueue(waiting, true);
  }, [connected, enqueue]);

  const retry = useCallback((scan) => {
    updateScan(scan.id, { lookup: 'pending', lookupError: '' });
    enqueue([{ ...scan, lookup: 'pending' }]);
  }, [updateScan, enqueue]);

  const savedCount = [...fdaCache.keys()].filter((k) => k.startsWith('ndc11:')).length;
  return { resolveSaved, enqueue, retry, savedCount };
}
