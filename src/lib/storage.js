// On-device storage so the app keeps working, and keeps its data, without a network.
// - Scans and settings: localStorage (small, synchronous, survives reloads), versioned.
// - Saved FDA lookups and the offline drug list: IndexedDB (the drug list is ~250k packages).

const DB_NAME = 'downtime-tracker';
const DB_VERSION = 2;
export const STORES = { kv: 'kv', packages: 'packages', products: 'products' };

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        // v1: kv. v2: offline drug list (packages keyed by 11-digit NDC, products by 9-digit).
        for (const name of Object.values(STORES)) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
  }
  return dbPromise;
}

function done(t) {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const request = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function idbGet(key, store = STORES.kv) {
  const db = await openDb();
  return request(db.transaction(store).objectStore(store).get(key));
}

export async function idbSet(key, value, store = STORES.kv) {
  const db = await openDb();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).put(value, key);
  return done(t);
}

/** Get several keys from one store in a single transaction. */
export async function idbGetMany(keys, store) {
  const db = await openDb();
  const s = db.transaction(store).objectStore(store);
  return Promise.all(keys.map((k) => request(s.get(k))));
}

/**
 * Write many rows, in chunks so the page stays responsive. Existing keys are
 * overwritten and others kept, so lookups keep working while it runs.
 */
export async function idbPutAll(store, entries, chunkSize = 5000) {
  const db = await openDb();
  for (let i = 0; i < entries.length; i += chunkSize) {
    const t = db.transaction(store, 'readwrite');
    const s = t.objectStore(store);
    for (const [key, value] of entries.slice(i, i + chunkSize)) s.put(value, key);
    await done(t);
    await new Promise((r) => setTimeout(r, 0)); // yield to the UI between chunks
  }
}

export async function idbClear(store) {
  const db = await openDb();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).clear();
  return done(t);
}

/** Load a Map saved with saveMap, or an empty Map. */
export async function loadMap(key) {
  try {
    return new Map((await idbGet(key)) || []);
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

/**
 * Ask the browser to keep our data permanently instead of clearing it when
 * the disk runs low. Chrome and Edge decide without asking the person:
 * they say yes for installed apps and sites people use often or bookmark.
 * Returns true if storage is (now) permanent.
 */
export async function requestPersistence() {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false; // data is still stored, just clearable under storage pressure
  }
}

/** { persisted, usageMB } for the settings panel. */
export async function storageStatus() {
  try {
    const [persisted, estimate] = await Promise.all([
      navigator.storage?.persisted?.() ?? false,
      navigator.storage?.estimate?.() ?? {},
    ]);
    return { persisted, usageMB: estimate.usage ? Math.round(estimate.usage / 1e6) : null };
  } catch {
    return { persisted: false, usageMB: null };
  }
}
