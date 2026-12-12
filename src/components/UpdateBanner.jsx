import React from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * A new version of the app is ready. Asks instead of reloading on its own, so
 * an update never interrupts someone mid-scan.
 */
export default function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;
  return (
    <div className="bg-indigo-700 text-white rounded-lg p-3 mb-4 flex flex-wrap items-center gap-3" role="region" aria-label="App update">
      <p className="flex-1">A new version of the tracker is available. Your scans are saved, so you can update between scans.</p>
      <button type="button" onClick={() => updateServiceWorker(true)} className="px-4 py-2 bg-white text-indigo-700 rounded-lg font-medium">
        Update now
      </button>
      <button type="button" onClick={() => setNeedRefresh(false)} className="px-4 py-2 border border-white/60 rounded-lg">
        Later
      </button>
    </div>
  );
}
