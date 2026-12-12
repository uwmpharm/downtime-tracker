// On-device storage so the app keeps working, and keeps its data, without a network.
// - Scans and settings: localStorage (small, synchronous, survives reloads).
// - Drug database and FDA lookup cache: IndexedDB (can be tens of MB).

const DB_NAME = 'downtime-tracker';
const STORE = 'kv';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const result = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(result?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const idbGet = (key) => tx('readonly', (s) => s.get(key));
export const idbSet = (key, value) => tx('readwrite', (s) => s.put(value, key));

/** Load a Map saved with saveMap, or an empty Map. */
export async function loadMap(key) {
  try {
    const entries = await idbGet(key);
    return new Map(entries || []);
  } catch (err) {
    console.warn(`Could not load ${key}`, err);
    return new Map();
  }
}

export async function saveMap(key, map) {
  try {
    await idbSet(key, [...map]);
  } catch (err) {
    console.warn(`Could not save ${key}`, err);
  }
}

export function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`Could not save ${key}`, err);
    return false;
  }
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Not supported or denied: data is still stored, just evictable.
  }
}
