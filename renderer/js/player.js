// Player-facing view. This window can only read the sanitized public state (see preload-player.js):
// names, initiative, whose turn it is, the round, public conditions and a coarse health word.
(() => {
  const list = document.getElementById('list');
  const round = document.getElementById('round');
  const themeBtn = document.getElementById('theme');
  const system = window.matchMedia('(prefers-color-scheme: light)');
  let theme = 'dark'; let choice = 'auto'; let last = null;
  let lastActive = null;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function draw(state) {
    // 'auto' (nobody has chosen yet) follows the system setting.
    choice = state.theme;
    theme = ['light', 'dark'].includes(choice) ? choice : (system.matches ? 'light' : 'dark');
    document.documentElement.dataset.theme = theme;
    themeBtn.textContent = theme === 'light' ? '☾ Dark' : '☀ Light';
    const all = state.combatants || [];
    list.textContent = '';
    if (!all.length) {
      round.textContent = '';
      const w = el('div', 'waiting'); w.append(el('div', 'wtitle', 'Roll Ready'), el('div', 'wsub', 'Waiting for initiative…'));
      list.append(w); lastActive = null;
      return;
    }
    round.textContent = 'Round ' + state.round;
    document.documentElement.style.setProperty('--n', String(Math.max(4, all.length)));
    let activeRow = null;
    for (const c of all) {
      const row = el('div', 'row' + (c.active ? ' active' : '') + (c.down ? ' down' : '') + (c.pc ? ' pc' : ''));
      row.append(el('div', 'init', c.init == null ? '–' : String(c.init)));
      const who = el('div', 'who');
      who.append(el('div', 'name', c.name));
      if (c.conditions && c.conditions.length) { const cs = el('div', 'conds'); for (const k of c.conditions) cs.append(el('span', 'cond', k)); who.append(cs); }
      row.append(who);
      if (c.health) row.append(el('div', 'health ' + c.health.toLowerCase().replace(/\s+/g, '-'), c.health));
      if (c.active) activeRow = row;
      list.append(row);
    }
    const key = activeRow ? activeRow.querySelector('.name').textContent + '|' + state.round : null;
    if (activeRow && key !== lastActive) { activeRow.classList.add('justnow'); activeRow.scrollIntoView({ block: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' }); }
    lastActive = key;
  }

  const redraw = (state) => { last = state; draw(state); };
  window.table.get().then(redraw);
  window.table.onState(redraw);
  system.addEventListener('change', () => { if (last) draw(last); });
  themeBtn.addEventListener('click', () => window.table.setTheme(theme === 'light' ? 'dark' : 'light'));
  document.getElementById('full').addEventListener('click', () => window.table.toggleFullscreen());

  // Dock here / Undock (desktop only; the web version has one screen and no dock).
  const dockBtn = document.getElementById('dock');
  if (window.table.dockInfo) {
    const drawDock = (i) => {
      dockBtn.hidden = !i.docked && !i.available;
      dockBtn.textContent = i.docked ? 'Undock' : 'Dock here';
      dockBtn.title = i.docked ? 'Stop keeping the player view on one screen' : 'Fill this screen, and come back to it every time';
    };
    window.table.dockInfo().then(drawDock);
    window.table.onDock(drawDock);
    dockBtn.addEventListener('click', () => window.table.toggleDock());
  }

  // A picture or clip the GM is showing the table. It covers the list until the GM takes it down, its time
  // limit runs out, or (for a clip) it ends.
  const stage = document.getElementById('media');
  let shown = null;          // { token, node, gain }
  // iPad and iPhone ignore a video's volume, so there the sound goes through a gain node when it can.
  const setVolume = (s, v) => { v = Math.max(0, Math.min(1, Number(v) || 0)); if (s.gain) s.gain(v); else s.node.volume = v; s.node.muted = v === 0; };
  window.table.onMedia((m) => {
    // A volume change for the clip already playing (the GM moved a volume slider).
    if (m?.update) { if (shown?.token === m.token && shown.node.tagName === 'VIDEO') setVolume(shown, m.volume); return; }
    stage.textContent = ''; shown = null;
    if (!m) { stage.hidden = true; return; }
    let node;
    if (m.kind === 'video') {
      node = document.createElement('video');
      node.autoplay = true; node.loop = !!m.loop;
      node.playsInline = true; node.setAttribute('playsinline', '');      // iPhone: in the page, not its own full-screen player
      node.addEventListener('ended', () => window.table.mediaEnded(m.token));
      node.addEventListener('error', () => window.table.mediaEnded(m.token));
    } else { node = document.createElement('img'); node.alt = ''; }
    node.src = m.url;
    stage.append(node); stage.hidden = false;
    shown = { token: m.token, node };
    if (m.kind === 'video') {
      shown.gain = window.table.clipAudio?.(node) || null;
      setVolume(shown, m.volume ?? 1);
      // If the browser won't start it with sound, start it muted; if not even that, the GM's button stops.
      node.play?.().catch(() => { node.muted = true; return node.play(); }).catch(() => window.table.mediaEnded(m.token));
    }
  });

  // Controls and the cursor fade away when the mouse is still, so a shared screen stays clean.
  let idle;
  const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2500); };
  for (const ev of ['mousemove', 'mousedown', 'keydown', 'pointerdown', 'touchstart']) window.addEventListener(ev, wake, { passive: true });
  wake();
})();
