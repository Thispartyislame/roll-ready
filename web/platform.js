// Roll Ready in a browser (iPad, iPhone, or any modern browser), installed to the home screen as a web app.
// This file stands in for main.js and preload.js: it gives the page the same `window.dm` API, backed by
// the same Store (src/db.js) running on SQLite compiled to WebAssembly. Everything stays on the device:
// the database, soundboard files and recordings live in the browser's storage (IndexedDB).
import { env } from './env.js';
import { Store } from './store.js';
import * as idb from './idb.js';
import { makeZip, readZip } from './zip.js';

let store = null;
let stopped = false;            // after a restore starts, nothing more is written until the page reloads
const urls = new Map();         // media file name -> object URL
const blobs = new Map();        // object URL -> Blob (to hand a picture to the player view)
const listeners = { player: [], board: [], dice: [] };
let publicState = { round: 1, combatants: [], theme: 'auto' };

const AUDIO = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'caf'];
const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'heic'];
const VIDEO = ['mp4', 'webm', 'mov', 'm4v', 'ogv'];
const extOf = (name) => (String(name).match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const kindOf = (name, type = '') => {
  const ext = extOf(name);
  if (AUDIO.includes(ext) || /^audio\//.test(type)) return 'audio';
  if (IMAGE.includes(ext) || /^image\//.test(type)) return 'image';
  if (VIDEO.includes(ext) || /^video\//.test(type)) return 'video';
  return null;
};
const safeName = (name) => String(name).replace(/[^\w.\- ]+/g, '_').slice(-80);
const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const day = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;

// ---------------------------------------------------------------- one tab at a time
// Two tabs would each hold their own copy of the data and overwrite each other's saves.
const lock = new Promise((ok) => {
  if (!navigator.locks) return ok(true);
  navigator.locks.request('roll-ready-data', { ifAvailable: true }, (l) => {
    ok(!!l);
    return l ? new Promise(() => {}) : undefined;     // hold it for as long as this page is open
  });
});

// ---------------------------------------------------------------- start-up
async function fetchText(p) { const r = await fetch(p); if (!r.ok) throw new Error('Could not load ' + p); return r.text(); }
const ready = (async () => {
  if (!(await lock)) throw new Error('Roll Ready is already open in another tab or window. Close this one and use that one.');
  navigator.storage?.persist?.().catch(() => {});   // ask the browser not to clear our data when space runs low
  const [SQL, srd, gens, saved] = await Promise.all([
    window.initSqlJs({ locateFile: (f) => 'vendor/' + f }),
    fetchText('data/srd.json'), fetchText('data/generators.json'), idb.get('files', 'db'),
  ]);
  env.files = { 'data/srd.json': srd, 'data/generators.json': gens };
  env.open = () => new SQL.Database(saved ? new Uint8Array(saved) : undefined);
  env.SQL = SQL;
  store = new Store('roll-ready.sqlite');
  store.seed('data/srd.json');
  publicState.theme = store.kvGet('playerTheme') || 'auto';
  // Media no button or picture uses any more (replaced or deleted since last time) is cleared away.
  const used = store.mediaInUse();
  for (const [file, blob] of await idb.entries('media')) {
    if (!used.has(file)) { await idb.del('media', file); continue; }
    addUrl(file, blob);
  }
  if (!saved) await persistNow();
  navigator.storage?.persist?.().catch(() => {});
})();

function addUrl(file, blob) { const u = URL.createObjectURL(blob); urls.set(file, u); blobs.set(u, blob); return u; }

// ---------------------------------------------------------------- saving the database
// The database lives in memory; a copy goes to IndexedDB a moment after each change, and straight
// away when the app is hidden (switching apps, locking the screen).
let persistTimer = null; let persisting = Promise.resolve();
function persistNow() {
  clearTimeout(persistTimer); persistTimer = null;
  if (!store || stopped) return persisting;
  const raw = store.db.raw;
  const bytes = raw.export();
  raw.exec('PRAGMA foreign_keys = ON;');      // export() reopens the database, which resets this
  persisting = persisting.then(() => idb.put('files', 'db', bytes)).catch((e) => { console.error(e); window.dispatchEvent(new CustomEvent('rr-save-failed')); });
  return persisting;
}
const changed = () => { clearTimeout(persistTimer); persistTimer = setTimeout(persistNow, 800); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && persistTimer) persistNow(); });
window.addEventListener('pagehide', () => { if (persistTimer) persistNow(); });

// ---------------------------------------------------------------- files in and out
// A file chooser has to open inside the tap that asked for it, so pickers run before anything is awaited.
function pickFile(accept) {
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept; input.style.display = 'none';
    input.addEventListener('change', () => { ok(input.files[0] || null); input.remove(); });
    input.addEventListener('cancel', () => { ok(null); input.remove(); });
    document.body.append(input);
    input.click();
  });
}
// Hand a file to the person: the share sheet where there is one (Save to Files, AirDrop…), a download otherwise.
async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  return true;
}

async function mediaPick(want) {
  const accept = want === 'audio' ? 'audio/*' : want === 'image' ? 'image/*' : 'image/*,video/*';
  const f = await pickFile(accept);
  if (!f) return null;
  const kind = kindOf(f.name, f.type);
  if (!kind || (want === 'audio') !== (kind === 'audio') || (want === 'image' && kind !== 'image')) {
    throw new Error(want === 'audio' ? 'That isn\'t a sound file this app can play.' : want === 'image' ? 'That isn\'t a picture this app can show.' : 'That isn\'t a picture or video this app can show.');
  }
  const file = `${stamp()}-${safeName(f.name)}`;
  await idb.put('media', file, f);
  addUrl(file, f);
  return { file, kind, name: f.name };
}

async function campaignFileOpen() {
  const f = await pickFile('.json,application/json');
  if (!f) return null;
  if (f.size > 50 * 1024 * 1024) throw new Error('That file is too large to be a campaign file.');
  let d;
  try { d = JSON.parse(await f.text()); } catch { throw new Error('That file isn\'t a campaign file (it isn\'t valid JSON).'); }
  if (!d || typeof d !== 'object' || !d.campaign || typeof d.campaign.name !== 'string') throw new Error('That file isn\'t a campaign file (it has no campaign name).');
  return d;
}

async function demoMedia(name) {
  const base = String(name).split(/[\\/]/).pop();
  if (!kindOf(base)) throw new Error('Missing demo file: ' + name);
  const r = await fetch('data/demo/' + encodeURIComponent(base));
  if (!r.ok) throw new Error('Missing demo file: ' + name);
  const blob = await r.blob();
  const file = `${stamp()}-${base}`;
  await idb.put('media', file, blob);
  addUrl(file, blob);
  return file;
}

// ---------------------------------------------------------------- recordings
// Recorded in the page like the desktop app; each chunk is saved as it arrives, so closing the app
// mid-session loses at most the last few seconds.
const rec = { file: null, record: null };
async function recStart(sessionId, label, ext = 'webm', type = '') {
  await recStop();
  const t = new Date(); const p2 = (n) => String(n).padStart(2, '0');
  const when = `${day(t)} ${p2(t.getHours())}.${p2(t.getMinutes())}.${p2(t.getSeconds())}`;
  const safe = String(label || 'Session').replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || 'Session';
  const have = new Set(await idb.keys('rec'));
  let file; for (let n = 1; ; n++) { file = `s${Number(sessionId) || 0}-${when} ${safe}${n > 1 ? ` (${n})` : ''}.${/^[a-z0-9]{1,5}$/.test(ext) ? ext : 'webm'}`; if (!have.has(file)) break; }
  rec.file = file; rec.record = { file, sessionId: Number(sessionId) || 0, at: Date.now(), type: String(type), chunks: [] };
  await idb.put('rec', file, rec.record);
  return file;
}
let recQueue = Promise.resolve();
function recAppend(bytes) {
  if (!rec.record) return false;
  const r = rec.record;
  r.chunks.push(new Blob([bytes], { type: r.type }));
  recQueue = recQueue.then(() => idb.put('rec', r.file, r)).catch(() => {});
  return true;
}
async function recStop() {
  if (!rec.record) return null;
  const r = rec.record; rec.record = null; rec.file = null;
  r.at = Date.now();
  await recQueue; await idb.put('rec', r.file, r);
  return r.file;
}
async function recList() {
  return (await idb.entries('rec')).map(([file, r]) => ({ file, sessionId: r.sessionId, bytes: r.chunks.reduce((a, c) => a + c.size, 0), at: r.at, live: file === rec.file }))
    .sort((a, b) => a.file.localeCompare(b.file));
}
async function recShow(file) {
  const r = await idb.get('rec', String(file)); if (!r) throw new Error('That recording is gone.');
  return saveFile(new Blob(r.chunks, { type: r.type || 'audio/webm' }), file.replace(/^s\d+-/, ''));
}
async function recDelete(file) { if (String(file) !== rec.file) await idb.del('rec', String(file)); return true; }

// ---------------------------------------------------------------- backup and restore
// The same .zip layout as the desktop app: roll-ready.sqlite, media/…, recordings/…
async function backupSave() {
  await persistNow();
  const entries = [{ name: 'roll-ready.sqlite', data: await idb.get('files', 'db') }];
  for (const [file, blob] of await idb.entries('media')) entries.push({ name: 'media/' + file, data: blob });
  for (const [file, r] of await idb.entries('rec')) if (file !== rec.file) entries.push({ name: 'recordings/' + file, data: new Blob(r.chunks) });
  entries[0].data = new Uint8Array(entries[0].data);
  const zip = await makeZip(entries);
  const name = `Roll Ready backup ${day()}.zip`;
  if (!(await saveFile(zip, name))) return null;
  const at = new Date().toISOString();
  store.kvSet('lastBackup', { at, file: name }); changed();
  return { files: entries.length, bytes: zip.size, file: name };
}

async function backupRestore() {
  const f = await pickFile('.zip,application/zip');
  if (!f) return null;
  const zip = await readZip(f);
  if (!zip.names.includes('roll-ready.sqlite')) throw new Error('That file isn\'t a Roll Ready backup.');
  if (!confirm('Replace everything in Roll Ready with this backup?\n\nAll campaigns, soundboard files and recordings will be replaced by the ones in the backup. A safety copy of what you have now is kept on this device.')) return null;
  const dbBytes = await zip.read('roll-ready.sqlite');
  // Open the backup's database on its own first: a damaged file stops here, with nothing touched.
  try { const test = new env.SQL.Database(dbBytes); test.exec('PRAGMA quick_check; SELECT count(*) FROM campaign;'); test.close(); }
  catch { throw new Error('That backup\'s data file is damaged, so nothing was restored.'); }
  const media = []; const recs = [];
  for (const n of zip.names) {
    const m = n.match(/^(media|recordings)\/([^/\\]+)$/);
    if (!m || m[2] === '.' || m[2] === '..') continue;
    const data = await zip.read(n);
    if (m[1] === 'media') media.push([m[2], new Blob([data], { type: '' })]);
    else recs.push([m[2], { file: m[2], sessionId: Number(m[2].match(/^s(\d+)-/)?.[1]) || 0, at: Date.now(), type: /\.(m4a|mp4)$/i.test(m[2]) ? 'audio/mp4' : 'audio/webm', chunks: [new Blob([data])] }]);
  }
  await persistNow();
  stopped = true;
  await idb.put('files', 'before-restore', await idb.get('files', 'db'));
  await idb.put('files', 'db', dbBytes);
  await idb.clear('media'); for (const [k, v] of media) await idb.put('media', k, v);
  await idb.clear('rec'); for (const [k, v] of recs) await idb.put('rec', k, v);
  setTimeout(() => location.reload(), 50);
  return { safety: 'kept on this device' };
}

// ---------------------------------------------------------------- player view
// There is one screen, so the player view is a full-screen layer the GM can turn towards the table
// (or show on a TV with screen mirroring). It is the same player page as on the desktop, and like the
// desktop player window it only ever receives what the GM's page sends: the public tracker state and
// a picture or clip from the soundboard.
let layer = null;
const tellGm = () => { const s = playerStatus(); listeners.player.forEach((cb) => cb(s)); };
const playerStatus = () => ({ open: !!layer, theme: publicState.theme, board: false, dice: false });
const toPlayer = (msg) => layer?.querySelector('iframe')?.contentWindow?.postMessage(msg, location.origin);
function playerOpen() {
  if (layer) return true;
  layer = document.createElement('div');
  layer.className = 'webplayer';
  layer.innerHTML = '<iframe src="player.html" title="Player view"></iframe><button class="webplayer-back" type="button">Back to GM</button>';
  layer.querySelector('button').addEventListener('click', playerClose);
  document.body.append(layer);
  tellGm();
  return true;
}
function playerClose() {
  if (!layer) return true;
  if (document.fullscreenElement === layer) document.exitFullscreen?.().catch(() => {});
  layer.remove(); layer = null; tellGm();
  return true;
}
window.addEventListener('message', (e) => {
  const frame = layer?.querySelector('iframe');
  if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return;
  const m = e.data;
  if (m.type === 'get') toPlayer({ type: 'state', state: publicState });
  else if (m.type === 'theme') setPlayerTheme(m.theme);
  else if (m.type === 'full') { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); else layer.requestFullscreen?.().catch(() => {}); }
  else if (m.type === 'ended') listeners.board.forEach((cb) => cb({ type: 'ended', token: String(m.token) }));
});
function setPlayerTheme(theme) {
  publicState = { ...publicState, theme: ['light', 'dark'].includes(theme) ? theme : 'auto' };
  store.kvSet('playerTheme', publicState.theme); changed();
  toPlayer({ type: 'state', state: publicState }); tellGm();
  return publicState.theme;
}

// ---------------------------------------------------------------- sound
// iOS ignores an audio element's volume, so on the web each sound plays through a gain node and
// `volume` is redirected to it. That keeps fades and the two master volumes working.
let audioCtx = null;
function makeAudio(url) {
  const a = new Audio(url);
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return a;
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';    // play even with the ringer switch on silent
    audioCtx ??= new AC();
    if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
    const gain = audioCtx.createGain();
    audioCtx.createMediaElementSource(a).connect(gain).connect(audioCtx.destination);
    let v = 1;
    Object.defineProperty(a, 'volume', { configurable: true, get: () => v, set: (x) => { v = Math.max(0, Math.min(1, Number(x) || 0)); gain.gain.value = v; } });
  } catch { /* plain element then */ }
  return a;
}

// Keep the screen awake while Roll Ready is on screen: a GM's tablet shouldn't dim mid-fight.
let wake = null;
async function keepAwake() { if (document.visibilityState !== 'visible' || wake || !navigator.wakeLock) return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* not allowed now */ } }
document.addEventListener('visibilitychange', keepAwake);
window.addEventListener('pointerdown', keepAwake, { once: true });

// ---------------------------------------------------------------- the API the page uses
const writes = new Set(['save', 'remove', 'kvSet', 'diceAdd', 'diceClear', 'setThreshold']);
const api = {
  bootstrap: () => ({ ...store.bootstrap(), dbFile: 'this device' }),
  loadCampaign: (id) => store.loadCampaign(id),
  save: (type, obj) => store.save(type, obj),
  remove: (type, id) => store.remove(type, id),
  kvSet: (key, value) => store.kvSet(key, value),
  diceAdd: (entry) => store.diceAdd(entry),
  diceClear: () => store.diceClear(),
  setThreshold: (level, tier, xp) => store.setThreshold(level, tier, xp),
  showDataFile: () => false,
  displays: () => [],
  playerOpen: () => playerOpen(),
  playerClose: () => playerClose(),
  playerStatus: () => playerStatus(),
  playerMedia: (media) => {
    if (!layer) return false;
    toPlayer({ type: 'media', media: media ? { ...media, url: undefined, blob: blobs.get(media.url) || null } : null });
    return true;
  },
  playerTheme: (theme) => setPlayerTheme(theme),
  playerPush: (state) => { publicState = { ...state, theme: publicState.theme }; toPlayer({ type: 'state', state: publicState }); return true; },
  demoData: async () => JSON.parse(await fetchText('data/demo/demo.json')),
  demoMedia: (name) => demoMedia(name),
  recStart, recAppend, recStop, recList, recShow, recDelete,
  backupSave: () => backupSave(),
  // Pop-out windows are a desktop feature; on a tablet or phone everything stays in the one screen.
  boardOpen: () => false, boardClose: () => true, boardPush: () => true,
  diceOpen: () => false, diceClose: () => true, dicePush: () => true,
};
// These open a file chooser, so they run straight away, inside the tap.
const pickers = { mediaPick, backupRestore, campaignFileOpen };

window.dm = {
  web: true,
  call(method, ...args) {
    if (!Object.hasOwn(api, method) && !Object.hasOwn(pickers, method)) return Promise.reject(new Error('Unknown API method: ' + method));
    if (pickers[method]) return ready.then(() => pickers[method](...args));
    return ready.then(async () => {
      if (stopped && writes.has(method)) throw new Error('Restoring a backup — one moment.');
      const out = await api[method](...args);
      if (writes.has(method)) changed();
      return out;
    });
  },
  mediaUrl: (file) => urls.get(file) || '',
  makeAudio,
  onPlayerStatus: (cb) => listeners.player.push(cb),
  onBoardEvent: (cb) => listeners.board.push(cb),
  onDiceEvent: (cb) => listeners.dice.push(cb),
  onRecFinish: () => {},
  onSaveFailed: (cb) => window.addEventListener('rr-save-failed', cb),
};
export { ready };
