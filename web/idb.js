// A few promise helpers over IndexedDB. Three stores: "files" (the database itself, as bytes),
// "media" (soundboard sounds, pictures and clips, as Blobs, keyed by file name) and "rec"
// (session recordings: { file, sessionId, at, type, chunks: [Blob] }).
let dbp;
function open() {
  dbp ??= new Promise((ok, fail) => {
    const r = indexedDB.open('roll-ready', 1);
    r.onupgradeneeded = () => { for (const s of ['files', 'media', 'rec']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
    r.onblocked = () => fail(new Error('Roll Ready is open in another tab. Close it there and reload.'));
  });
  return dbp;
}
const req = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
async function tx(store, mode, fn) {
  const db = await open();
  const t = db.transaction(store, mode);
  const out = fn(t.objectStore(store));
  const done = new Promise((ok, fail) => { t.oncomplete = ok; t.onerror = () => fail(t.error); t.onabort = () => fail(t.error || new Error('Storage write was cancelled.')); });
  const v = out instanceof IDBRequest ? await req(out) : out;
  await done;
  return v;
}
export const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
export const put = (store, key, value) => tx(store, 'readwrite', (s) => s.put(value, key));
export const del = (store, key) => tx(store, 'readwrite', (s) => s.delete(key));
export const keys = (store) => tx(store, 'readonly', (s) => s.getAllKeys());
export const clear = (store) => tx(store, 'readwrite', (s) => s.clear());
export async function entries(store) {
  const [k, v] = await Promise.all([keys(store), tx(store, 'readonly', (s) => s.getAll())]);
  return k.map((key, i) => [key, v[i]]);
}
