// Session audio recording. Records the microphone in this window and hands the audio to the main
// process every few seconds, which appends it to a file in "roll-ready-recordings" beside the database.
// The file is an ordinary .webm (Opus) audio file, attached to the live session.
import { html, useState, useEffect, S, notify, call, create, setKv, toast, label, today, byId, WEB } from './lib.js';
import { Icon } from './icons.js';

const R = { rec: null, starting: false, stream: null, started: 0, file: null, sessionId: null, queue: Promise.resolve() };
export const isRecording = () => !!R.rec;
const clockOf = (ms) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); return (h ? h + ':' : '') + String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0') + ':' + String(s % 60).padStart(2, '0'); };
const spoken = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

// A second press while the microphone prompt or the file is still being set up is ignored.
export async function startRecording() {
  if (R.rec || R.starting) return;
  R.starting = true;
  try { await begin(); } finally { R.starting = false; }
}
// iPad and iPhone: the audio session has to allow the microphone while recording, and goes back to
// plain playback (which ignores the silent switch) afterwards.
const session = (type) => { if (WEB && navigator.audioSession) { try { navigator.audioSession.type = type; } catch { /* older iOS */ } } };
async function begin() {
  let stream;
  session('play-and-record');
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { session('playback'); return toast('Couldn\'t reach a microphone. Check that one is connected and that Roll Ready is allowed to use it.'); }
  // A recording belongs to a session; start one quietly if none is live.
  let s = byId('session', S.kv['activeSession:' + S.cid]);
  if (!s) { s = await create('session', { date: today(), title: '' }); await setKv('activeSession:' + S.cid, s.id); }
  // Opus in WebM where the browser can (desktop, Chrome); AAC in MP4 on iPad and iPhone.
  const fmt = [['audio/webm;codecs=opus', 'webm'], ['audio/mp4', 'm4a'], ['audio/webm', 'webm']].find(([t]) => window.MediaRecorder?.isTypeSupported?.(t));
  if (!fmt) { stream.getTracks().forEach((t) => t.stop()); session('playback'); return toast('This device can\'t record audio in Roll Ready.'); }
  R.file = await call('recStart', s.id, s.title || 'Session', fmt[1], fmt[0].split(';')[0]);
  R.sessionId = s.id; R.stream = stream; R.started = Date.now(); R.queue = Promise.resolve();
  const rec = new MediaRecorder(stream, { mimeType: fmt[0], audioBitsPerSecond: 48000 });
  // Chunks are written in order, even though turning each one into bytes is asynchronous.
  rec.ondataavailable = (e) => { if (e.data.size) R.queue = R.queue.then(async () => call('recAppend', new Uint8Array(await e.data.arrayBuffer()))).catch(() => {}); };
  rec.onstop = async () => {
    await R.queue;
    const file = R.file;
    const length = Date.now() - R.started; const sid = R.sessionId;
    stream.getTracks().forEach((t) => t.stop()); session('playback');
    // The note first: when the window is closing, it closes as soon as the file is stopped.
    const note = { session_id: sid, created_at: new Date().toISOString(), body: `🎙 Recorded ${spoken(length)} of audio: ${file}`, npc_ids: [], quest_ids: [] };
    // If another campaign was opened meanwhile, the session isn't in memory: the note goes straight to the file.
    if (byId('session', sid)) await create('note', note).catch(() => {});
    else await call('save', 'note', note).catch(() => {});        // fails only if the session itself was deleted
    await call('recStop');
    R.rec = null; R.stream = null; R.file = null;
    toast(`Recording saved (${spoken(length)}). Find it under Sessions & notes.`);
    S.recVersion = (S.recVersion || 0) + 1; notify();
  };
  rec.start(4000);
  R.rec = rec;
  toast('Recording from your microphone. Make sure everyone at the table is happy to be recorded.', { ms: 6000 });
  S.recVersion = (S.recVersion || 0) + 1; notify();
}
export function stopRecording() { if (R.rec && R.rec.state !== 'inactive') R.rec.stop(); }
export const toggleRecording = () => (R.rec ? stopRecording() : startRecording());
window.dm.onRecFinish(() => { if (R.rec) stopRecording(); else call('recStop'); });
window.addEventListener('beforeunload', () => { if (R.rec) { try { R.rec.stop(); } catch { /* closing anyway */ } call('recStop'); } });

// Top-bar control: a quiet button, or the running time while recording (a label and a time, not just a colour).
export function RecButton() {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => R.rec && tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  return R.rec
    ? html`<button class="recbtn on" onClick=${stopRecording} title="Recording this session's audio — click to stop and save"><${Icon} n="rec" size=${14} />REC ${clockOf(Date.now() - R.started)}</button>`
    : html`<button class="recbtn" onClick=${startRecording} title="Record this session's audio from your microphone"><${Icon} n="rec" size=${14} />Rec</button>`;
}

const size = (bytes) => (bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB');
// Recordings attached to one session, shown on the session's page.
export function Recordings({ sessionId }) {
  const [list, setList] = useState([]);
  const load = () => call('recList').then((all) => setList(all.filter((r) => r.sessionId === sessionId)));
  useEffect(() => { load(); }, [sessionId, S.recVersion]);
  const here = R.rec && R.sessionId === sessionId;
  return html`<div class="section"><h3>Recordings <small>audio of the session, saved as a file you can play or transcribe</small></h3>
    ${list.map((r) => html`<div class="recrow" key=${r.file}>
      <span class="recname" title=${r.file}>${r.file.replace(/^s\d+-/, '')}</span>
      <span class="muted">${r.live ? 'recording now…' : size(r.bytes)}</span>
      <button onClick=${() => call('recShow', r.file)}>${WEB ? 'Save a copy' : 'Show in folder'}</button>
      ${r.live ? '' : html`<button class="danger ghost" onClick=${async () => { if (confirm(`Delete the recording “${r.file.replace(/^s\d+-/, '')}”? The audio file is removed for good.`)) { await call('recDelete', r.file); load(); } }}>Delete</button>`}
    </div>`)}
    ${!list.length ? html`<div class="muted">No recordings for this session yet.</div>` : ''}
    <div class="rowbtns">${here ? html`<button onClick=${stopRecording}><${Icon} n="stop" size=${14} />Stop recording</button>` : R.rec ? html`<span class="muted">Recording another session…</span>` : html`<button onClick=${startRecording} title="Records into the live session"><${Icon} n="rec" size=${14} />Record audio</button>`}</div>
  </div>`;
}
