import { useCallback, useEffect, useRef, useState } from 'react';
import { checkReachable } from '../lib/fda.js';

/**
 * Connected mode needs three things: lookups switched on, a network, and the
 * lookup service actually answering (a network alone can be a hospital
 * network that blocks outside sites, or a Wi-Fi sign-in page).
 */
export function useConnectivity({ enabled, apiKey, hasPending }) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [reachable, setReachable] = useState(null); // null = not checked yet
  const optsRef = useRef({ enabled, apiKey });
  optsRef.current = { enabled, apiKey };

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const check = useCallback(async () => {
    if (!optsRef.current.enabled || !navigator.onLine || document.hidden) return;
    setReachable(await checkReachable({ apiKey: optsRef.current.apiKey }));
  }, []);

  // Right away when the app opens, the network returns, or settings change.
  useEffect(() => {
    if (!enabled) return;
    if (!online) { setReachable(null); return; }
    check();
  }, [enabled, online, apiKey, check]);

  // Every minute while unreachable or scans are waiting, else every 5 minutes.
  // Paused while the tab is in the background; checks again when it returns.
  useEffect(() => {
    if (!enabled || !online) return undefined;
    const timer = setInterval(check, reachable === false || hasPending ? 60_000 : 300_000);
    const onVisible = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, online, reachable, hasPending, check]);

  const connected = enabled && online && reachable !== false;
  return { online, reachable, connected, setReachable };
}
