// Versioned storage for scans, so a future change to the scan shape can
// upgrade data already saved on a device instead of breaking it.

import { loadJson, saveJson } from './storage.js';

export const SCANS_VERSION = 3;
const KEY = 'dt.scans';

/** Bring any saved shape up to the current version. Pure; exported for tests. */
export function migrateScans(saved) {
  if (!saved) return [];
  // v1 (before versioning): a bare array; ids were numbers and displayTime was stored.
  let version = Array.isArray(saved) ? 1 : saved.version;
  let scans = Array.isArray(saved) ? saved : saved.scans || [];

  if (version === 1) {
    scans = scans.map(({ displayTime, ...s }) => ({
      ...s,
      id: String(s.id),
      units: s.units ?? null,
      nameEdited: false,
    }));
    version = 2;
  }
  if (version === 2) {
    // v2 counted whole packages; v3 counts single units (1 tablet, 1 vial).
    // Convert where the pack size is known: 2 bottles of 30 -> 60 tablets.
    scans = scans.map((s) => (s.units?.count ? { ...s, qty: Math.round(s.qty * s.units.count) } : s));
    version = 3;
  }
  if (version !== SCANS_VERSION) {
    console.warn(`Unknown saved scan version ${version}; starting empty`);
    return [];
  }
  return scans;
}

export function loadScans() {
  return migrateScans(loadJson(KEY, null));
}

export function saveScans(scans) {
  return saveJson(KEY, { version: SCANS_VERSION, scans });
}
