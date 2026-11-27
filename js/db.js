// Lagring i IndexedDB: all data i ett dokument, foton separat och rullande
// ögonblicksbilder (automatisk backup på telefonen).
const DB_NAME = 'jarnkoll';
const VERSION = 2;
const LS_KEY = 'jarnkoll-data';
const MAX_SNAPSHOTS = 15;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'at' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbp = null; reject(req.error); };
    req.onblocked = () => reject(new Error('Databasen är upptagen – stäng andra flikar med appen'));
  });
  return dbp;
}

function run(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Avbruten skrivning'));
  }));
}

function lsRead() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch { return null; }
}

// Läser den NYASTE kopian (IndexedDB eller nödkopian i localStorage).
export async function loadData() {
  let idb = null, idbErr = null;
  try { idb = await run('kv', 'readonly', s => s.get('data')); } catch (e) { idbErr = e; }
  const ls = lsRead();
  const t = d => (d && d.meta && d.meta.savedAt) ? new Date(d.meta.savedAt).getTime() : 0;
  if (ls && (!idb || t(ls) > t(idb))) return { data: ls, source: 'reserv', error: idbErr };
  return { data: idb || null, source: 'idb', error: idbErr };
}

// Sparar. Kastar fel om ingenting gick att spara, så att appen kan varna.
export async function saveData(data) {
  try {
    await run('kv', 'readwrite', s => s.put(data, 'data'));
    try { localStorage.removeItem(LS_KEY); } catch { /* */ }
    return 'idb';
  } catch (e) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
      return 'reserv';
    } catch {
      throw new Error('Kunde inte spara: ' + (e && e.message ? e.message : e));
    }
  }
}

export async function putPhoto(photo) { return run('photos', 'readwrite', s => s.put(photo)); }
export async function deletePhoto(id) { return run('photos', 'readwrite', s => s.delete(id)); }
export async function allPhotos() {
  try { return (await run('photos', 'readonly', s => s.getAll())) || []; } catch { return []; }
}

// --- Ögonblicksbilder ----------------------------------------------------
export async function addSnapshot(data, reason) {
  const at = new Date().toISOString();
  await run('snapshots', 'readwrite', s => s.put({ at, reason, data: JSON.parse(JSON.stringify(data)) }));
  const all = await listSnapshots();
  const old = all.slice(MAX_SNAPSHOTS);
  if (old.length) await run('snapshots', 'readwrite', s => { let r; for (const o of old) r = s.delete(o.at); return r; });
  return at;
}

// Nyast först, utan själva datan (för listning).
export async function listSnapshots() {
  try {
    const all = (await run('snapshots', 'readonly', s => s.getAll())) || [];
    return all.sort((a, b) => b.at.localeCompare(a.at)).map(x => ({ at: x.at, reason: x.reason, workouts: (x.data.workouts || []).filter(w => w.finishedAt).length }));
  } catch { return []; }
}

export async function getSnapshot(at) {
  const x = await run('snapshots', 'readonly', s => s.get(at));
  return x ? x.data : null;
}

export async function clearAll() {
  await run('kv', 'readwrite', s => s.clear());
  await run('photos', 'readwrite', s => s.clear());
  await run('snapshots', 'readwrite', s => s.clear());
  try { localStorage.removeItem(LS_KEY); } catch { /* */ }
}

export async function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch { /* */ }
  return false;
}
