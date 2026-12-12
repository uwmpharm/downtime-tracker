// Full-session backup: everything needed to continue on another computer.

import { migrateScans, SCANS_VERSION } from './scanStore.js';

const APP = 'pharmacy-downtime-tracker';

export function buildBackup({ scans, pharmacy }) {
  return JSON.stringify({ app: APP, version: SCANS_VERSION, exportedAt: new Date().toISOString(), pharmacy, scans }, null, 1);
}

/**
 * Read a backup file's text and merge it into the current scans.
 * Scans already present (same id) are kept as they are. Returns
 * { scans, added, pharmacy } or throws with a readable message.
 */
export function mergeBackup(text, currentScans) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t a Downtime Tracker backup');
  }
  if (data?.app !== APP || !Array.isArray(data.scans)) throw new Error('That file isn’t a Downtime Tracker backup');
  const incoming = migrateScans({ version: data.version, scans: data.scans });
  const have = new Set(currentScans.map((s) => s.id));
  const added = incoming.filter((s) => !have.has(s.id));
  const scans = [...currentScans, ...added].sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  return { scans, added: added.length, pharmacy: data.pharmacy };
}
