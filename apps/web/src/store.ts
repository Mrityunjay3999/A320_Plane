// SPDX-License-Identifier: GPL-3.0-only
// Persistence (SPEC 7B.10): sessions (snapshots), training progress and settings are kept in
// IndexedDB, mirrored to localStorage for synchronous reads. Export/import as one JSON file.
const DB = 'a320pt', STORE = 'kv';
export const KEYS = ['a320pt.progress', 'a320pt.snapshots', 'a320pt.metar', 'a320pt.qnh', 'a320pt.seenStart', 'a320pt.settings'];

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => { const q = f(db.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}

/** Write a value (string) to localStorage and IndexedDB. */
export function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* blocked */ }
  tx('readwrite', (s) => s.put(value, key)).catch(() => { /* IndexedDB unavailable */ });
}

/** At start-up, restore keys that exist in IndexedDB but not in localStorage (e.g. storage cleared). */
export async function hydrate() {
  try {
    for (const k of KEYS) {
      const v = await tx<string | undefined>('readonly', (s) => s.get(k) as IDBRequest<string | undefined>);
      let has = false; try { has = localStorage.getItem(k) !== null; } catch { /* blocked */ }
      if (v !== undefined && !has) { try { localStorage.setItem(k, v); } catch { /* blocked */ } }
      else if (has && v === undefined) save(k, localStorage.getItem(k)!);
    }
  } catch { /* IndexedDB unavailable: localStorage only */ }
}

export function exportAll(): string {
  const out: Record<string, string | null> = {};
  for (const k of KEYS) { try { out[k] = localStorage.getItem(k); } catch { out[k] = null; } }
  return JSON.stringify({ app: 'a320-procedure-trainer', version: 1, data: out }, null, 1);
}
export function importAll(text: string) {
  const j = JSON.parse(text) as { app?: string; data?: Record<string, string | null> };
  if (j.app !== 'a320-procedure-trainer' || !j.data) throw new Error('Not a trainer export file');
  for (const k of KEYS) { const v = j.data[k]; if (typeof v === 'string') save(k, v); }
}
