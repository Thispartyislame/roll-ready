// Party files: the characters Sheetkeeper (the players' character sheet app) saves for the GM. The format
// is in docs/party-files.md. A file adds characters and brings ones already here up to date; it never
// removes anyone, so each player can send a file of their own.
import { S, call, create, edit, del, byId, flushSaves, toast } from './lib.js';

const KIND = 'sheetkeeper-party';
const VERSION = 1;
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const whole = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);

// The file comes from outside the app: anything missing or of the wrong kind is left undefined, which
// means "the file doesn't say", and a character without a name is skipped.
export function readPartyFile(raw) {
  let d;
  try { d = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { throw new Error('That file isn\'t a party file (it isn\'t valid JSON).'); }
  if (d?.kind === 'sheetkeeper-character') throw new Error('That\'s a Sheetkeeper character file. Roll Ready needs a party file.');
  if (d?.kind !== KIND || !Array.isArray(d.characters)) throw new Error('That file isn\'t a party file from Sheetkeeper.');
  if (d.version !== VERSION) throw new Error('That party file was made for another version of Roll Ready.');
  const characters = d.characters.slice(0, 50).map((c) => ({
    sheet_id: text(c?.id, 100), name: text(c?.name, 100), player: text(c?.player, 100) || undefined,
    ac: whole(c?.ac, 0, 99), max_hp: whole(c?.maxHp, 1, 9999), init_bonus: whole(c?.initiative, -20, 99), passive: whole(c?.passivePerception, 0, 99),
  })).filter((c) => c.name);
  if (!characters.length) throw new Error('That party file has no characters in it.');
  return characters;
}

// Who each character in the file is here: the one that came from the same sheet, else the one with the
// same name (typed in by hand, or from a sheet that has since been made again).
function matchParty(characters, party) {
  const ids = new Set(characters.map((c) => c.sheet_id).filter(Boolean));
  const used = new Set();
  const take = (p) => { if (p) used.add(p); return p; };
  const out = characters.map((c) => take(c.sheet_id ? party.find((p) => !used.has(p) && p.sheet_id === c.sheet_id) : undefined));
  return out.map((p, i) => p || take(party.find((x) => !used.has(x) && !ids.has(x.sheet_id) && x.name.trim().toLowerCase() === characters[i].name.toLowerCase())));
}

let busy = false;
export async function loadPartyFile() {
  if (busy) return;
  busy = true;
  try {
    let raw;
    try { raw = await call('partyFileOpen'); }     // straight away: iOS only opens a file chooser inside the tap
    catch (e) { return toast(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
    if (raw == null) return;
    let characters;
    try { characters = readPartyFile(raw); } catch (e) { return toast(e.message, { ms: 7000 }); }
    await flushSaves();     // a character deleted a moment ago is really gone, not waiting to come back
    const found = matchParty(characters, S.c.party_member);
    const added = []; const before = []; let same = 0;
    for (const [i, c] of characters.entries()) {
      const fields = Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== undefined && !(k === 'sheet_id' && !v)));
      const p = found[i];
      if (!p) { added.push((await create('party_member', fields)).id); continue; }
      const changed = Object.keys(fields).filter((k) => p[k] !== fields[k]);
      if (!changed.some((k) => k !== 'sheet_id')) same++;
      if (!changed.length) continue;
      before.push([p.id, Object.fromEntries(changed.map((k) => [k, p[k]])), changed.some((k) => k !== 'sheet_id')]);
      edit('party_member', p, fields);
    }
    const updated = before.filter((b) => b[2]).length;
    const parts = [added.length ? `${added.length} added` : '', updated ? `${updated} updated` : '', same ? `${same} already up to date` : ''].filter(Boolean);
    const undo = async () => {
      for (const [id, was] of before) { const p = byId('party_member', id); if (p) edit('party_member', p, was); }
      for (const id of added) { const p = byId('party_member', id); if (p) await del('party_member', p, { ask: false }); }
    };
    toast(`Party loaded from Sheetkeeper: ${parts.join(', ')}.`, { ms: 12000, undo: added.length || before.length ? undo : undefined });
  } finally { busy = false; }
}
