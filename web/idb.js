// A few promise helpers over IndexedDB. Four stores: "files" (the database itself, as bytes, and the
// safety copy kept by a restore), "media" (soundboard sounds, pictures and clips, as Blobs, keyed by
// file name), "rec" (session recordings: { file, sessionId, at, type, n, blob }) and "chunks" (a
// recording's pieces while it is being made, keyed "<file>|<n>", joined into `blob` when it stops).
let dbp;
const STORES = ['files', 'media', 'rec', 'chunks'];
function open() {
  dbp ??= new Promise((ok, fail) => {
    const r = indexedDB.open('roll-ready', 2);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
    r.onblocked = () => fail(new Error('Roll Ready is open in another tab. Close it there and reload.'));
  });
  return dbp;
}
const req = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
// One transaction over one or more stores: everything in `fn` is written, or (on any error) nothing is.
export async function tx(stores, mode, fn) {
  const db = await open();
  const t = db.transaction(stores, mode);
  const done = new Promise((ok, fail) => { t.oncomplete = ok; t.onerror = () => fail(t.error); t.onabort = () => fail(t.error || new Error('Storage write was cancelled.')); });
  const out = fn(Array.isArray(stores) ? Object.fromEntries(stores.map((s) => [s, t.objectStore(s)])) : t.objectStore(stores));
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
  return tx(store, 'readonly', (s) => Promise.all([req(s.getAllKeys()), req(s.getAll())]).then(([k, v]) => k.map((key, i) => [key, v[i]])));
}
// Keys "<prefix>…" in key order, e.g. a recording's chunks.
export const range = (prefix) => IDBKeyRange.bound(prefix, prefix + '￿');
export const getRange = (store, prefix) => tx(store, 'readonly', (s) => s.getAll(range(prefix)));
