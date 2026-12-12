import React from 'react';
import { Wifi, WifiOff } from 'lucide-react';

function statusText({ connected, enabled, online }) {
  if (connected) return 'Connected mode: unknown NDCs are looked up from the FDA';
  if (!enabled) return 'Local mode: online lookups are off';
  if (!online) return 'Local mode: offline. Lookups will run when the connection returns';
  return 'Local mode: the network is up but the FDA lookup service can’t be reached. Checking again every minute';
}

function formatDate(iso) {
  if (!iso) return '';
  // A bare date ("2026-12-11") is a calendar day; new Date() would read it as
  // UTC midnight, which shows as the day before in US time zones.
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const date = day ? new Date(+day[1], +day[2] - 1, +day[3]) : new Date(iso);
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function ConnectionBar({ connectivity, settings, setSettings, offlineDb, savedCount }) {
  const { connected, online } = connectivity;
  const { meta, status, error, refresh, storage } = offlineDb;

  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg p-3 mb-3 border ${connected ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
      <p className="flex items-center gap-2 font-semibold text-gray-800" role="status">
        {connected ? <Wifi className="w-5 h-5 text-green-700" aria-hidden="true" /> : <WifiOff className="w-5 h-5 text-gray-600" aria-hidden="true" />}
        {statusText({ connected, enabled: settings.connected, online })}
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
      <p className="text-sm text-gray-700">
        Offline drug list: {meta ? `${meta.packages.toLocaleString()} packages, FDA data from ${formatDate(meta.exportDate || meta.generated)}, saved on this device` : 'not downloaded yet'}
        {status && <span className="ml-2 text-indigo-700">{status}</span>}
      </p>
      {meta && !storage.persisted && (
        <p className="text-sm text-amber-800 basis-full">
          This browser may clear saved data if the disk runs low. Install the app (the install icon in the address bar) so the drug list and scans are kept.
        </p>
      )}
      <details className="text-sm text-gray-700 basis-full">
        <summary className="cursor-pointer w-fit">Settings</summary>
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
            Saved FDA lookups on this device: {savedCount}
            {meta?.savedAt && ` · Drug list downloaded ${formatDate(meta.savedAt)}`}
            {storage.usageMB != null && ` · Using ${storage.usageMB} MB`}
            {' · Storage: '}{storage.persisted ? 'kept permanently' : 'may be cleared if the disk runs low'}
          </p>
          {error && <p className="text-xs text-red-700">Drug list: {error}</p>}
          <button
            type="button"
            onClick={refresh}
            disabled={!connected || Boolean(status)}
            className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-100 disabled:text-gray-400"
          >
            Check for a newer drug list
          </button>
          <p className="text-xs text-gray-600">Only NDC numbers are sent to the FDA. Scans stay on this device.</p>
        </div>
      </details>
    </div>
  );
}
