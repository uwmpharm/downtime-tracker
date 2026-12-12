import { useCallback, useEffect, useRef, useState } from 'react';
import { getSnapshotMeta, syncSnapshot } from '../lib/offlineDb.js';
import { requestPersistence, storageStatus } from '../lib/storage.js';

const RECHECK_MS = 12 * 60 * 60 * 1000;

/**
 * Keeps the offline drug list up to date: checks for a newer list when
 * connected (and twice a day while it stays connected). The list stays in
 * IndexedDB between visits, so it's there offline days or weeks later.
 */
export function useOfflineDb({ connected }) {
  const [meta, setMeta] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [storage, setStorage] = useState({ persisted: false, usageMB: null });
  const busy = useRef(false);

  const updateStorage = useCallback(async () => {
    await requestPersistence();
    setStorage(await storageStatus());
  }, []);

  useEffect(() => {
    getSnapshotMeta().then(setMeta);
    updateStorage();
  }, [updateStorage]);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      setMeta(await syncSnapshot({ onProgress: setStatus }));
    } catch (err) {
      console.warn(err);
      setError(err.message);
    } finally {
      setStatus('');
      busy.current = false;
      updateStorage();
    }
  }, [updateStorage]);

  useEffect(() => {
    if (!connected) return undefined;
    refresh();
    const timer = setInterval(refresh, RECHECK_MS);
    return () => clearInterval(timer);
  }, [connected, refresh]);

  return { meta, status, error, refresh, storage };
}
