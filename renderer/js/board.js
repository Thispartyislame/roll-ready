// Soundboard pop-out: a remote control for the GM window. It shows the buttons it is sent and reports
// presses; the GM window does the playing. See preload-board.js for everything this window can do.
(() => {
  const KEYS = '1234567890';
  const grid = document.getElementById('grid');
  const stopBtn = document.getElementById('stop');
  let state = { buttons: [], playing: [] };
  // The same strokes as renderer/js/icons.js (this window is plain DOM, so it can't use <Icon>).
  const PATHS = {
    sound: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9a4 4 0 0 1 0 6', 'M18 6.5a7.5 7.5 0 0 1 0 11'],
    music: ['M9 18V5.5l11-2.5v12.5', 'M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0', 'M14 15.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0'],
    image: ['M5 4h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 5 4z', 'M7.25 9a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0-3.5 0', 'M20.5 15.5 15 10 5 20'],
    video: ['M4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6z', 'M16 10.5l5-3v9l-5-3'],
    scene: ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
    stop: ['M6.5 6.5h11v11h-11z'],
  };
  const icon = (n, size = 13) => {
    const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'ico'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    for (const d of PATHS[n]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.append(p); }
    return svg;
  };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function draw(next) {
    state = next || state;
    document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : 'dark';
    stopBtn.disabled = !state.playing.length;
    grid.textContent = '';
    if (!state.buttons.length) { grid.append(el('div', 'empty', 'No buttons yet. Press Edit to add some in the main window.')); return; }
    state.buttons.forEach((b, n) => {
      const on = state.playing.includes(b.id);
      const btn = el('button', `sbbtn ${b.color || ''} ${on ? 'playing' : ''} ${!b.audio && !b.visual && !b.scene ? 'blank' : ''}`);
      btn.title = on ? 'Playing — press to stop' : 'Press to play';
      const top = el('span', 'sbkey');
      if (n < 10) top.append(el('kbd', '', KEYS[n]));
      const kind = el('i');
      if (b.scene) kind.append(icon('scene'), ` scene · ${b.scene}`);
      else { if (b.audio) kind.append(icon(b.music ? 'music' : 'sound')); if (b.visual === 'image' || b.visual === 'video') kind.append(icon(b.visual)); }
      top.append(kind);
      if (b.duration) top.append(el('small', '', b.duration + 's'));
      btn.append(top, el('span', 'sblabel', b.label || 'New button'), on ? (() => { const st = el('span', 'sbstate'); st.append(icon('stop', 11), 'Playing'); return st; })() : el('span', 'sbstate'));
      btn.addEventListener('click', () => window.deck.fire(b.id));
      grid.append(btn);
    });
  }
  window.deck.get().then(draw);
  window.deck.onState(draw);
  stopBtn.prepend(icon('stop', 14));
  stopBtn.addEventListener('click', () => window.deck.stopAll());
  document.getElementById('edit').addEventListener('click', () => window.deck.edit());
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') window.deck.stopAll();
    else if (KEYS.includes(e.key) && state.buttons[KEYS.indexOf(e.key)]) window.deck.fire(state.buttons[KEYS.indexOf(e.key)].id);
  });
})();
