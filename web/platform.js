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
  // A recording the app was closed in the middle of: join the pieces that were saved.
  for (const [file, r] of await idb.entries('rec')) if (!r.blob) await finishRec(r).catch(() => {});
  if (!saved) await persistNow();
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
// iOS can end a hidden web app without warning, so on hiding everything typed is sent to the store
// at once (the page's own short delay included) and written out, whatever is still waiting.
const hidden = () => document.visibilityState === 'hidden';
function flushHidden() {
  persistNow();
  window.dispatchEvent(new CustomEvent('rr-flush'));       // lib.js sends its pending edits; each write then persists
}
document.addEventListener('visibilitychange', () => { if (hidden()) flushHidden(); });
window.addEventListener('pagehide', flushHidden);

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
// Safari only opens the share sheet straight after a tap, so when making the file took a while
// the person is asked to tap once more.
async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [file] })) {
    if (navigator.userActivation && !navigator.userActivation.isActive) return askToSave(file);
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; if (e.name === 'NotAllowedError') return askToSave(file); }
  }
  return download(blob, name);
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  return true;
}
function askToSave(file) {
  return new Promise((ok) => {
    const box = document.createElement('div');
    box.className = 'overlay';
    box.innerHTML = '<div class="savefile"><h3></h3><p class="muted"></p><div class="rowbtns"><button type="button" class="primary">Save…</button><button type="button">Cancel</button></div></div>';
    box.querySelector('h3').textContent = 'Ready to save';
    box.querySelector('p').textContent = file.name;
    const [yes, no] = box.querySelectorAll('button');
    const done = (v) => { box.remove(); ok(v); };
    yes.addEventListener('click', () => {
      navigator.share({ files: [file] }).then(() => done(true), (e) => done(e.name === 'AbortError' ? false : download(file, file.name)));
    });
    no.addEventListener('click', () => done(false));
    document.body.append(box);
    yes.focus();
  });
}

async function mediaPick(want) {
  const accept = want === 'audio' ? 'audio/*' : want === 'image' ? 'image/*' : 'image/*,video/*';
  const f = await pickFile(accept);
  if (!f) return null;
  await ready;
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

async function partyFileOpen() {
  const f = await pickFile('.json,application/json');
  if (!f) return null;
  if (f.size > 1024 * 1024) throw new Error('That file is too large to be a party file.');
  return f.text();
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
const chunkKey = (file, n) => `${file}|${String(n).padStart(7, '0')}`;
const audioOf = (r) => r.blob || new Blob(r.chunks || [], { type: r.type || '' });
// Join a recording's saved pieces into one file and drop the pieces.
async function finishRec(r) {
  const parts = await idb.getRange('chunks', r.file + '|');
  const done = { file: r.file, sessionId: r.sessionId, at: r.at, type: r.type, blob: new Blob([...(r.chunks || []), ...parts], { type: r.type || '' }) };
  await idb.tx(['rec', 'chunks'], 'readwrite', (s) => { s.rec.put(done, r.file); s.chunks.delete(idb.range(r.file + '|')); });
  return done;
}
async function recStart(sessionId, label, ext = 'webm', type = '') {
  await recStop();
  const t = new Date(); const p2 = (n) => String(n).padStart(2, '0');
  const when = `${day(t)} ${p2(t.getHours())}.${p2(t.getMinutes())}.${p2(t.getSeconds())}`;
  const safe = String(label || 'Session').replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || 'Session';
  const have = new Set(await idb.keys('rec'));
  let file; for (let n = 1; ; n++) { file = `s${Number(sessionId) || 0}-${when} ${safe}${n > 1 ? ` (${n})` : ''}.${/^[a-z0-9]{1,5}$/.test(ext) ? ext : 'webm'}`; if (!have.has(file)) break; }
  rec.file = file; rec.record = { file, sessionId: Number(sessionId) || 0, at: Date.now(), type: String(type), n: 0, bytes: 0 };
  await idb.put('rec', file, rec.record);
  return file;
}
let recQueue = Promise.resolve();
function recAppend(bytes) {
  if (!rec.record) return false;
  const r = rec.record;
  const n = r.n++; const chunk = new Blob([bytes], { type: r.type }); r.bytes += chunk.size;
  const meta = { ...r };
  recQueue = recQueue.then(() => idb.tx(['rec', 'chunks'], 'readwrite', (s) => { s.chunks.put(chunk, chunkKey(r.file, n)); s.rec.put(meta, r.file); }))
    .catch((e) => {
      console.error(e);
      if (!rec.warned) { rec.warned = true; window.dispatchEvent(new CustomEvent('rr-save-failed', { detail: 'recording' })); }
    });
  return true;
}
async function recStop() {
  if (!rec.record) return null;
  const r = rec.record; rec.record = null; rec.file = null; rec.warned = false;
  r.at = Date.now();
  await recQueue; await finishRec(r);
  return r.file;
}
async function recList() {
  return (await idb.entries('rec')).map(([file, r]) => ({ file, sessionId: r.sessionId, bytes: r.blob ? r.blob.size : r.bytes || 0, at: r.at, live: file === rec.file }))
    .sort((a, b) => a.file.localeCompare(b.file));
}
async function recShow(file) {
  const f = String(file); const name = f.replace(/^s\d+-/, '');
  // The recording still going: a copy of what is saved so far, leaving its pieces where they are.
  if (f === rec.file) { await recQueue; return saveFile(new Blob(await idb.getRange('chunks', f + '|'), { type: rec.record?.type || '' }), name); }
  const r = await idb.get('rec', f); if (!r) throw new Error('That recording is gone.');
  return saveFile(r.blob ? r.blob : await finishRec(r).then(audioOf), name);
}
async function recDelete(file) {
  const f = String(file); if (f === rec.file) return true;
  await idb.tx(['rec', 'chunks'], 'readwrite', (s) => { s.rec.delete(f); s.chunks.delete(idb.range(f + '|')); });
  return true;
}

// ---------------------------------------------------------------- backup and restore
// The same .zip layout as the desktop app: roll-ready.sqlite, media/…, recordings/…
async function backupZip() {
  const entries = [{ name: 'roll-ready.sqlite', data: new Uint8Array(await idb.get('files', 'db')) }];
  for (const [file, blob] of await idb.entries('media')) entries.push({ name: 'media/' + file, data: blob });
  for (const [file, r] of await idb.entries('rec')) if (file !== rec.file) entries.push({ name: 'recordings/' + file, data: audioOf(r) });
  return { zip: await makeZip(entries), count: entries.length };
}
async function backupSave() {
  await persistNow();
  const { zip, count } = await backupZip();
  const name = `Roll Ready backup ${day()}.zip`;
  if (!(await saveFile(zip, name))) return null;
  const at = new Date().toISOString();
  store.kvSet('lastBackup', { at, file: name }); changed();
  return { files: count, bytes: zip.size, file: name };
}

async function backupRestore() {
  const f = await pickFile('.zip,application/zip');
  if (!f) return null;
  await ready;
  const zip = await readZip(f);
  if (!zip.names.includes('roll-ready.sqlite')) throw new Error('That file isn\'t a Roll Ready backup.');
  if (rec.record) throw new Error('Stop the recording first, then restore.');
  if (!confirm('Replace everything in Roll Ready with this backup?\n\nAll campaigns, soundboard files and recordings will be replaced by the ones in the backup. A safety copy of what you have now is kept on this device (Settings → Your data).')) return null;
  const dbBytes = (await zip.read('roll-ready.sqlite')).slice();
  // Open the backup's database on its own first: a damaged file stops here, with nothing touched.
  try { const test = new env.SQL.Database(dbBytes); test.exec('PRAGMA quick_check; SELECT count(*) FROM campaign;'); test.close(); }
  catch { throw new Error('That backup\'s data file is damaged, so nothing was restored.'); }
  const media = []; const recs = [];
  for (const n of zip.names) {
    const m = n.match(/^(media|recordings)\/([^/\\]+)$/);
    if (!m || m[2] === '.' || m[2] === '..') continue;
    const data = await zip.read(n);
    if (m[1] === 'media') media.push([m[2], new Blob([data], { type: '' })]);
    else { const type = /\.(m4a|mp4)$/i.test(m[2]) ? 'audio/mp4' : 'audio/webm'; recs.push([m[2], { file: m[2], sessionId: Number(m[2].match(/^s(\d+)-/)?.[1]) || 0, at: Date.now(), type, blob: new Blob([data], { type }) }]); }
  }
  await persistNow(); await persisting;
  stopped = true;
  try {
    // What there is now, as a backup file, kept until the next restore (Settings → Your data offers it).
    const { zip: safety } = await backupZip();
    // One transaction: either all of the backup is in place, or (out of space, page closed) none of it.
    await idb.tx(['files', 'media', 'rec', 'chunks'], 'readwrite', (s) => {
      s.files.put({ blob: safety, at: Date.now() }, 'before-restore');
      s.files.put(dbBytes, 'db');
      s.media.clear(); for (const [k, v] of media) s.media.put(v, k);
      s.rec.clear(); s.chunks.clear(); for (const [k, v] of recs) s.rec.put(v, k);
    });
  } catch (e) {
    stopped = false;
    throw new Error(/quota/i.test(e?.name + e?.message) ? 'There isn\'t enough space on this device to restore that backup, so nothing was changed.' : 'The backup couldn\'t be restored, so nothing was changed. ' + (e?.message || ''));
  }
  setTimeout(() => location.reload(), 50);
  return { safety: 'kept on this device' };
}

async function safetyCopy() { const s = await idb.get('files', 'before-restore'); return s?.blob ? { at: s.at, bytes: s.blob.size } : null; }
async function safetySave() {
  const s = await idb.get('files', 'before-restore'); if (!s?.blob) throw new Error('There is no safety copy.');
  return saveFile(s.blob, `Roll Ready before restore ${day(new Date(s.at))}.zip`);
}

// ---------------------------------------------------------------- player view
// There is one screen, so the player view is a full-screen layer the GM can turn towards the table
// (or show on a TV with screen mirroring). It is the same player page as on the desktop, and like the
// desktop player window it only ever receives what the GM's page sends: the public tracker state and
// a picture or clip from the soundboard.
// "Back to GM" only hides the layer, so the player view keeps its picture and the GM can still send
// one from the soundboard or an entry: sending it brings the layer back up.
let layer = null;
let lastMedia = null;          // what is on the player view, sent again if its page (re)loads
const tellGm = () => { const s = playerStatus(); listeners.player.forEach((cb) => cb(s)); };
const playerStatus = () => ({ open: !!layer, shown: !!layer && !layer.hidden, theme: publicState.theme, board: false, dice: false });
function playerShow(on) {
  if (!layer || layer.hidden === !on) return;
  if (!on && document.fullscreenElement === layer) document.exitFullscreen?.().catch(() => {});
  layer.hidden = !on; tellGm();
}
const toPlayer = (msg) => layer?.querySelector('iframe')?.contentWindow?.postMessage(msg, location.origin);
function playerOpen() {
  if (layer) { playerShow(true); return true; }
  layer = document.createElement('div');
  layer.className = 'webplayer';
  layer.innerHTML = '<iframe src="player.html" title="Player view"></iframe><button class="webplayer-back" type="button">Back to GM</button>';
  layer.querySelector('button').addEventListener('click', () => playerShow(false));
  document.body.append(layer);
  tellGm();
  return true;
}
function playerClose() {
  if (!layer) return true;
  if (document.fullscreenElement === layer) document.exitFullscreen?.().catch(() => {});
  layer.remove(); layer = null; lastMedia = null; tellGm();
  return true;
}
window.addEventListener('message', (e) => {
  const frame = layer?.querySelector('iframe');
  if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return;
  const m = e.data;
  if (m.type === 'get') { toPlayer({ type: 'state', state: publicState }); if (lastMedia) toPlayer(lastMedia); }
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
    // Play even with the ringer switch on silent, but never take the microphone away from a recording.
    if (navigator.audioSession && navigator.audioSession.type !== 'play-and-record') navigator.audioSession.type = 'playback';
    audioCtx ??= new AC();
    if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
    const gain = audioCtx.createGain();
    audioCtx.createMediaElementSource(a).connect(gain).connect(audioCtx.destination);
    let v = 1;
    Object.defineProperty(a, 'volume', { configurable: true, get: () => v, set: (x) => { v = Math.max(0, Math.min(1, Number(x) || 0)); gain.gain.value = v; } });
  } catch { /* plain element then */ }
  return a;
}

// A clip on the player view (an iframe of this page) plays through the same audio context, which a
// GM tap has already started, so its volume works on iPad and iPhone too. Without one it plays as is.
function clipAudio(node) {
  try {
    if (!audioCtx || audioCtx.state !== 'running') return null;
    const gain = audioCtx.createGain();
    audioCtx.createMediaElementSource(node).connect(gain).connect(audioCtx.destination);
    return (v) => { gain.gain.value = v; };
  } catch { return null; }
}
function wakeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { audioCtx ??= new AC(); if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {}); } catch { /* no audio */ }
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
  playerHide: () => { playerShow(false); return true; },
  safetyCopy: () => safetyCopy(),
  safetySave: () => safetySave(),
  safetyRemove: () => idb.del('files', 'before-restore').then(() => true),
  playerStatus: () => playerStatus(),
  playerMedia: (media) => {
    if (!layer) return false;
    if (media?.update) { if (lastMedia?.media?.token === media.token) lastMedia.media.volume = media.volume; toPlayer({ type: 'media', media }); return true; }
    if (media) playerShow(true);
    if (media?.kind === 'video') wakeAudio();
    lastMedia = media ? { type: 'media', media: { ...media, url: undefined, blob: blobs.get(media.url) || null } } : null;
    toPlayer(lastMedia || { type: 'media', media: null });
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
const pickers = { mediaPick, backupRestore, campaignFileOpen, partyFileOpen };

window.dm = {
  web: true,
  call(method, ...args) {
    if (!Object.hasOwn(api, method) && !Object.hasOwn(pickers, method)) return Promise.reject(new Error('Unknown API method: ' + method));
    if (pickers[method]) return pickers[method](...args);
    return ready.then(async () => {
      if (stopped && writes.has(method)) throw new Error('Restoring a backup — one moment.');
      const out = await api[method](...args);
      if (writes.has(method)) { if (hidden()) persistNow(); else changed(); }
      return out;
    });
  },
  mediaUrl: (file) => urls.get(file) || '',
  makeAudio,
  clipAudio,
  onPlayerStatus: (cb) => listeners.player.push(cb),
  onBoardEvent: (cb) => listeners.board.push(cb),
  onDiceEvent: (cb) => listeners.dice.push(cb),
  onRecFinish: () => {},
  onSaveFailed: (cb) => window.addEventListener('rr-save-failed', cb),
};
export { ready };
