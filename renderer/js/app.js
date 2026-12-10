import { html, render, useRef, useEffect, useStore, S, boot, go, lastOn, openCampaign, label, notify, call, clearToast, saveState, themeChoice, setTheme } from './lib.js';
import { WEB, toast } from './lib.js';
import { useHotkey } from './components.js';
import { EntityScreen, PartyScreen } from './world.js';
import { SessionScreen, NoteInput, activeSession, startSession } from './sessions.js';
import { TrackerScreen, popOutPlayer } from './tracker.js';
import { tracker, order, pushPublic } from './combat.js';
import { MonsterScreen } from './monsters.js';
import { LookupScreen } from './lookup.js';
import { Dice, DiceSync, onDiceEvent, QuickRoll, toggleDice } from './dice.js';
import { Timers } from './timers.js';
import { GeneratorsScreen } from './generators.js';
import { EmergencyNpc, toggleEmergency } from './npcgen.js';
import { SoundboardScreen, BoardSync, onBoardEvent, toggleBoard } from './soundboard.js';
import { RecButton } from './recording.js';
import { openDemo, importCampaign } from './demo.js';
import { Icon, KIND } from './icons.js';
import { Timer, Palette, Shortcuts, SettingsScreen, togglePalette, toggleTimer, toggleShortcuts, newCampaign, hooks } from './tools.js';

const NAV = [
  ['At the table'],
  ['tracker', 'Initiative', 'swords'], ['lookup', 'Rules & spells', 'book'], ['session', 'Sessions & notes', 'quill'], ['generators', 'Generators', 'sparkle'], ['soundboard', 'Soundboard', 'music'],
  ['Campaign'],
  ['party', 'Party', 'party'], ['npc', 'NPCs', 'npc'], ['location', 'Locations', 'location'], ['faction', 'Factions', 'faction'], ['quest', 'Quests', 'quest'], ['encounter', 'Encounters', 'skull'],
  ['Library'],
  ['monster', 'Monsters', 'horns'], ['settings', 'Settings & about', 'sliders'],
];

function Welcome() {
  return html`<div class="welcome"><${Icon} n="d20" size=${56} cls="mark" /><h1>Roll Ready</h1><p>A prep and at-the-table helper for game masters. Name your campaign to get started.</p>
    <input placeholder="Campaign name, then Enter" onKeyDown=${(e) => { if (e.key === 'Enter' && e.target.value.trim()) newCampaign(e.target.value.trim()); }} ref=${(el) => el && el.focus()} />
    <p class="muted">or</p>
    <button onClick=${openDemo} title="A small sample campaign with people, places, sessions and a soundboard, to see how it all fits together">Explore the demo campaign</button>
    <button class="ghost" onClick=${importCampaign} title="Add a campaign from a campaign file (.json)">Import a campaign file…</button></div>`;
}

// Bottom-of-window message. With `undo`, it carries the way back instead of a confirmation up front.
const Toast = () => (S.toast ? html`<div class="toast" role="status"><span>${S.toast.msg}</span>
  ${S.toast.undo ? html`<button onClick=${() => { const u = S.toast.undo; clearToast(); u(); }}>Undo</button>` : ''}</div>` : '');
const SAVE = { saving: 'Saving…', saved: 'All changes saved', failed: 'Last change wasn\'t saved' };
const THEMES = { auto: ['contrast', 'Theme: system'], dark: ['moon', 'Theme: dark'], light: ['sun', 'Theme: light'] };
const nextTheme = () => setTheme({ auto: 'dark', dark: 'light', light: 'auto' }[themeChoice()] || 'auto');

const togglePlayer = () => (WEB ? (S.player?.shown ? call('playerHide') : popOutPlayer()) : S.player?.open ? call('playerClose') : popOutPlayer());

function App() {
  useStore();
  const noteRef = useRef(); const rollRef = useRef();
  const focusNote = () => setTimeout(() => noteRef.current?.focus(), 30);
  hooks.note = focusNote;
  hooks.quickRoll = () => setTimeout(() => { rollRef.current?.focus(); rollRef.current?.select(); }, 30);
  const cmd = (k) => (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === k;
  const ready = S.ready && S.cid;
  // On the welcome screen (no campaign yet) these would only set state that pops up later.
  const when = (k) => (e) => cmd(k)(e) && ready;
  useHotkey(when('k'), togglePalette);
  useHotkey(when('d'), () => toggleDice());
  useHotkey(when('e'), () => hooks.quickRoll());
  useHotkey(when('t'), toggleTimer);
  useHotkey(when('i'), () => go('tracker'));
  useHotkey(when('l'), () => go('lookup', null, { focus: Date.now() }));
  useHotkey(cmd('j'), async () => { if (!ready) return; if (!activeSession()) await startSession(); focusNote(); });
  useHotkey((e) => cmd('n')(e) && ready, () => toggleEmergency());
  useHotkey((e) => (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p' && ready, togglePlayer);
  useHotkey((e) => (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b' && ready, toggleBoard);
  useHotkey((e) => e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName), () => toggleShortcuts());
  // The player view shows whichever campaign is open.
  useEffect(() => { if (S.cid) pushPublic(); }, [S.cid]);

  if (!S.ready) return html`<div class="welcome"></div>`;
  if (!S.cid) return html`<${Welcome} /><${Toast} />`;
  const r = S.route;
  const act = activeSession();
  const count = (k) => (k === 'tracker' ? tracker().combatants.length : k === 'party' ? S.c.party_member.length : k === 'soundboard' ? S.c.sound_button.length : S.c[k]?.length) || '';
  const screen = r.screen === 'tracker' ? html`<${TrackerScreen} />`
    : r.screen === 'lookup' ? html`<${LookupScreen} />`
    : r.screen === 'session' ? html`<${SessionScreen} key=${S.cid} />`
    : r.screen === 'monster' ? html`<${MonsterScreen} />`
    : r.screen === 'settings' ? html`<${SettingsScreen} />`
    : r.screen === 'party' ? html`<${PartyScreen} />`
    : r.screen === 'generators' ? html`<${GeneratorsScreen} />`
    : r.screen === 'soundboard' ? html`<${SoundboardScreen} />`
    : html`<${EntityScreen} key=${r.screen} type=${r.screen} />`;

  return html`<div class="app ${S.navOpen ? 'navopen' : ''}">
    <div class="navscrim" onClick=${() => { S.navOpen = false; notify(); }}></div>
    <nav>
      <select class="camp" value=${S.cid} onChange=${(e) => openCampaign(Number(e.target.value))} title="Switch campaign">
        ${S.campaigns.map((c) => html`<option value=${c.id}>${c.name || '(unnamed campaign)'}</option>`)}
      </select>
      ${NAV.map(([k, l, icon]) => (l ? html`<a class="${r.screen === k ? 'on' : ''} ${KIND[k] ? 't-' + KIND[k].tone : ''}" onClick=${() => { S.navOpen = false; go(k, k === r.screen ? r.id : lastOn(k) ?? (k === 'session' ? act?.id ?? null : null)); }}>
        <i><${Icon} n=${icon} /></i><span>${l}</span><em>${count(k)}</em></a>` : html`<h5>${k}</h5>`))}
      <span class="spacer"></span>
      <div class="navfoot">
        <a class="navhelp" onClick=${nextTheme} title="Switch between following the system, dark and light"><i><${Icon} n=${THEMES[themeChoice()][0]} size=${16} /></i><span>${THEMES[themeChoice()][1]}</span></a>
        <a class="navhelp" onClick=${() => toggleShortcuts(true)}><i><${Icon} n="help" size=${16} /></i><span>Shortcuts</span></a>
        <div class="savestate ${saveState()}" title="Everything saves by itself as you type">${saveState() === 'saved' ? html`<${Icon} n="check" size=${13} />` : ''}${SAVE[saveState()]}</div>
      </div>
    </nav>
    <main>
      <header>
        <button class="menubtn icobtn" onClick=${() => { S.navOpen = !S.navOpen; notify(); }} aria-label="Menu" title="Menu"><${Icon} n="menu" /></button>
        <button class="jump" onClick=${togglePalette} title="Jump to anything or run an action (Ctrl+K)"><${Icon} n="search" size=${16} /><span>Search</span><kbd>Ctrl K</kbd></button>
        ${act ? html`<div class="quick"><span class="live" title=${label(act)}>LIVE</span><${NoteInput} sessionId=${act.id} inputRef=${noteRef} placeholder="Quick note — @ links an NPC or quest (Ctrl+J)" /></div>`
          : html`<div class="quick"><button class="withico" onClick=${startSession}><${Icon} n="play" size=${15} />Start session</button></div>`}
        <${RecButton} />
        <${QuickRoll} inputRef=${rollRef} />
        <button class="icobtn" onClick=${() => toggleDice()} title="Dice roller and roll history (Ctrl+D)" aria-label="Dice roller"><${Icon} n="d20" /></button>
        <${Timers} combatants=${order(tracker())} />
        <${Timer} />
        <button class="enpcbtn" onClick=${() => toggleEmergency(true)} title="Emergency NPC: a named, playable character right now (Ctrl+N)"><${Icon} n="bolt" size=${16} />NPC</button>
      </header>
      <div class="screen">${screen}</div>
    </main>
    <${Dice} /><${Palette} /><${EmergencyNpc} /><${Shortcuts} /><${BoardSync} /><${DiceSync} />
    <${Toast} />
  </div>`;
}

// Hear when the player window opens, closes or changes theme.
S.player = { open: false, theme: 'auto' };
window.dm.onPlayerStatus((status) => { S.player = status; notify(); });
window.dm.onBoardEvent(onBoardEvent);
window.dm.onDiceEvent(onDiceEvent);
if (WEB) window.dm.onSaveFailed((e) => toast(e?.detail === 'recording' ? 'The recording couldn\'t be saved to this device\'s storage, so it may be cut short. Stop it, then free up some space.' : 'Couldn\'t save to this device\'s storage. Make a backup from Settings, then free up some space.', { ms: 10000 }));

render(html`<${App} />`, document.getElementById('root'));
// If loading ever fails, say so on screen instead of leaving an empty window.
boot().then(async () => { S.player = await call('playerStatus'); notify(); }).catch((e) => {
  document.getElementById('root').innerHTML = `<div class="welcome"><h1>Roll Ready</h1><p>Could not load your data.</p><code></code><p>${WEB ? 'Close Roll Ready completely and open it again.' : 'Press F12 for details.'}</p></div>`;
  document.querySelector('#root code').textContent = String(e && e.message || e);
});
