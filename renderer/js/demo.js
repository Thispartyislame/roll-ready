// Campaign files: the demo campaign (data/demo/demo.json) and any campaign file the GM imports use the
// same format, and both are added as a new campaign alongside the GM's own (never over them).
// Demo media files are copied in from data/demo like any other soundboard file; imported files carry
// no media, so their pictures and soundboard buttons are skipped.
import { S, call, create, setKv, openCampaign, go, toast, notify } from './lib.js';

export const DEMO_NAME = 'Demo: The Saltwind Coast';
export const demoCampaign = () => S.campaigns.find((c) => c.name === DEMO_NAME) || null;

let busy = false;
export async function openDemo() {
  if (busy) return;
  const have = demoCampaign();
  if (have) { await openCampaign(have.id); go('session'); return toast('This is the demo campaign. Switch back to your own with the drop-down at the top of the sidebar.'); }
  busy = true;
  try {
    const d = await call('demoData');
    const { refs } = await buildCampaign(d, { media: (name) => call('demoMedia', name) });
    go('session', refs.s2.id);
    toast('Demo campaign added. Switch back to your own campaigns with the drop-down at the top of the sidebar; delete the demo in Settings when you\'re done.', { ms: 9000 });
  } catch (e) { toast('Couldn\'t add the demo campaign: ' + (e?.message || e)); }
  finally { busy = false; }
}

export async function importCampaign() {
  if (busy) return;
  let d;
  try { d = await call('campaignFileOpen'); } catch (e) { return toast(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
  if (!d) return;
  busy = true;
  toast('Importing ' + d.campaign.name + '…', { ms: 60000 });
  try {
    const { campaign, counts, skipped } = await buildCampaign(d, { media: null });
    go('session');
    toast(`Imported “${campaign.name}”: ${counts}.${skipped ? ' ' + skipped : ''} Switch campaigns with the drop-down at the top of the sidebar.`, { ms: 12000 });
  } catch (e) { toast('Couldn\'t import that campaign file: ' + (e?.message || e)); }
  finally { busy = false; }
}

// The file is data from outside the app: every field is coerced to what the database expects, and
// references that don't resolve are dropped rather than trusted.
const str = (v) => (v == null ? '' : String(v));
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const arr = (v) => (Array.isArray(v) ? v : []);

export async function buildCampaign(d, { media }) {
  const want = str(d.campaign.name).trim() || 'Imported campaign';
  let name = want;
  for (let i = 2; S.campaigns.some((c) => c.name === name); i++) name = `${want} (${i})`;
  const c = await call('save', 'campaign', { name, system: str(d.campaign.system), notes: str(d.campaign.notes),
    party_level: num(d.campaign.party_level) ?? 1, party_size: num(d.campaign.party_size) ?? 4 });
  S.campaigns.push(c);
  await openCampaign(c.id);
  const ref = {};
  const id = (r) => ref[r]?.id ?? null;
  const ids = (rs) => arr(rs).map(id).filter((x) => x != null);
  const copied = {};   // each bundled file is copied once, even if several entries use it
  const file = async (n) => (copied[n] ??= await media(n));
  const monsterId = (n) => (n ? S.monsters.find((x) => x.name === n && x.source === 'SRD')?.id ?? S.monsters.find((x) => x.name === n)?.id ?? null : null);
  let pictures = 0; let sounds = 0;

  for (const l of arr(d.locations)) {
    ref[l.ref] = await create('location', { name: str(l.name), description: str(l.description), tags: str(l.tags), parent_id: id(l.parent) });
    if (l.picture) { if (media) await setKv(`img:location:${ref[l.ref].id}`, await file(l.picture)); else pictures++; }
  }
  for (const f of arr(d.factions)) ref[f.ref] = await create('faction', { name: str(f.name), description: str(f.description), goals: str(f.goals), relationships: str(f.relationships), tags: str(f.tags) });
  for (const n of arr(d.npcs)) {
    ref[n.ref] = await create('npc', { name: str(n.name), description: str(n.description), personality: str(n.personality), status: str(n.status) || 'alive', tags: str(n.tags),
      location_id: id(n.location), faction_ids: ids(n.factions), monster_id: monsterId(n.monster) });
  }
  for (const q of arr(d.quests)) {
    ref[q.ref] = await create('quest', { title: str(q.title), description: str(q.description), status: str(q.status) || 'active', tags: str(q.tags),
      npc_ids: ids(q.npcs), location_ids: ids(q.locations) });
  }
  for (const p of arr(d.party)) await create('party_member', { name: str(p.name), player: str(p.player), ac: num(p.ac), max_hp: num(p.max_hp), init_bonus: num(p.init_bonus) ?? 0 });
  for (const e of arr(d.encounters)) {
    ref[e.ref] = await create('encounter', { name: str(e.name), notes: str(e.notes), hp_mode: e.hp_mode === 'rolled' ? 'rolled' : 'average', npc_ids: ids(e.npcs),
      monsters: arr(e.monsters).map((m) => ({ monster_id: monsterId(m.monster), quantity: Math.max(1, num(m.quantity) ?? 1), custom_name: str(m.name), hp_override: null })).filter((m) => m.monster_id) });
  }
  // Note text links people and quests: @{Name} is an NPC, @{q:Title} a quest. A note's time is
  // "HH:MM" on the session's date, or empty when the file doesn't know it.
  const byName = (type, n) => S.c[type].find((x) => (x.name || x.title) === n);
  let notes = 0; let last = null;
  for (const s of arr(d.sessions)) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(str(s.date)) ? s.date : '';
    const row = await create('session', { date, title: str(s.title), summary: str(s.summary), encounter_ids: ids(s.encounters) });
    ref[s.ref] = row; last = row;
    for (const pair of arr(s.notes)) {
      const [time, text] = Array.isArray(pair) ? pair : ['', pair];
      const npcIds = []; const questIds = [];
      const body = str(text).replace(/@\{(q:)?([^}]+)\}/g, (_m, q, n) => {
        const e = byName(q ? 'quest' : 'npc', n); if (!e) return n;
        (q ? questIds : npcIds).push(e.id);
        return `@[${n}](${q ? 'quest' : 'npc'}:${e.id})`;
      });
      const at = date && /^\d{1,2}:\d{2}$/.test(str(time)) ? new Date(`${date}T${str(time).padStart(5, '0')}:00`) : null;
      await create('note', { session_id: row.id, created_at: at && !isNaN(at) ? at.toISOString() : '', body, npc_ids: [...new Set(npcIds)], quest_ids: [...new Set(questIds)] });
      notes++;
    }
  }
  let order = 0;
  for (const b of arr(d.soundboard)) {
    if (!media) { if (b.audio || b.visual || b.channel === 'scene') sounds++; continue; }
    const fields = { label: str(b.label), channel: ['effect', 'music', 'scene'].includes(b.channel) ? b.channel : 'effect', color: str(b.color), volume: num(b.volume) ?? 100, loop: b.loop ? 1 : 0, fade: num(b.fade) ?? 0, duration: num(b.duration) ?? 0, sort_order: order++,
      members: arr(b.members).map((r) => id('sb:' + r)).filter((x) => x != null) };
    if (b.audio) fields.audio = await file(b.audio);
    if (b.visual) { fields.visual = await file(b.visual); fields.visual_kind = /\.(mp4|webm|mov|m4v|ogv)$/i.test(b.visual) ? 'video' : 'image'; }
    const row = await create('sound_button', fields);
    if (b.ref) ref['sb:' + b.ref] = row;
  }
  const pins = arr(d.pins).map(([t, n]) => ({ t, id: (t === 'monster' ? S.monsters : S.rules).find((x) => x.name === n)?.id })).filter((p) => p.id);
  await setKv('pins:' + c.id, pins);
  notify();
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return {
    campaign: c, refs: ref, last,
    counts: [count(S.c.npc.length, 'NPC', 'NPCs'), count(S.c.location.length, 'location', 'locations'), count(S.c.faction.length, 'faction', 'factions'),
      count(S.c.quest.length, 'quest', 'quests'), count(S.c.session.length, 'session', 'sessions'), count(notes, 'note', 'notes')].join(', '),
    skipped: pictures || sounds ? `Pictures and sounds aren't carried in a campaign file, so ${[pictures ? count(pictures, 'picture', 'pictures') : '', sounds ? count(sounds, 'soundboard button', 'soundboard buttons') : ''].filter(Boolean).join(' and ')} were left out.` : '',
  };
}
