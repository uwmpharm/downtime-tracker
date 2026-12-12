import { useCallback, useEffect, useRef, useState } from 'react';
import { getSnapshotMeta, syncSnapshot } from '../lib/offlineDb.js';

const RECHECK_MS = 12 * 60 * 60 * 1000;

/**
 * Keeps the offline drug list up to date: checks for a newer list when
 * connected (and twice a day while it stays connected).
 */
export function useOfflineDb({ connected }) {
  const [meta, setMeta] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);

  useEffect(() => { getSnapshotMeta().then(setMeta); }, []);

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
    }
  }, []);

  useEffect(() => {
    if (!connected) return undefined;
    refresh();
    const timer = setInterval(refresh, RECHECK_MS);
    return () => clearInterval(timer);
  }, [connected, refresh]);

  return { meta, status, error, refresh };
}
