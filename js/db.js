// Enkel lagring i IndexedDB. All data i ett dokument + foton separat.
const DB_NAME = 'jarnkoll';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then(r => { result = r; });
    t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    t.onerror = () => reject(t.error);
  }));
}

export async function loadData() {
  try {
    return await tx('kv', 'readonly', s => s.get('data'));
  } catch (e) {
    try { return JSON.parse(localStorage.getItem('jarnkoll-data') || 'null'); } catch { return null; }
  }
}

export async function saveData(data) {
  try {
    await tx('kv', 'readwrite', s => s.put(data, 'data'));
  } catch (e) {
    try { localStorage.setItem('jarnkoll-data', JSON.stringify(data)); } catch { /* ingen lagring */ }
  }
}

export async function putPhoto(photo) {
  return tx('photos', 'readwrite', s => s.put(photo));
}

export async function deletePhoto(id) {
  return tx('photos', 'readwrite', s => s.delete(id));
}

export async function allPhotos() {
  try {
    return (await tx('photos', 'readonly', s => s.getAll())) || [];
  } catch { return []; }
}

export async function clearAll() {
  await tx('kv', 'readwrite', s => s.clear());
  await tx('photos', 'readwrite', s => s.clear());
  try { localStorage.removeItem('jarnkoll-data'); } catch { /* */ }
}

export async function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch { /* */ }
  return false;
}
