// The app's icons: one hand-drawn set on a 24px grid, 1.75px round strokes in the current text colour,
// so they follow the theme. Use <Icon n="name" /> rather than emoji or text symbols.
// Also: what each kind of world entry looks like (its icon and colour), and the badge that shows an
// entry's picture or its initials in lists and headings.
import { html, S, mediaUrl } from './lib.js';

const p = (d) => html`<path d=${d} />`;
const c = (cx, cy, r, fill) => html`<circle cx=${cx} cy=${cy} r=${r} class=${fill ? 'fill' : ''} />`;

const P = {
  swords: [p('M14.5 17.5 4 7V4h3l10.5 10.5'), p('M13 19l6-6'), p('M16.5 16.5 20 20'), p('M9.5 6.5 13 3h3.5L17 7.5l-3.5 3.5'), p('M5 13l6 6'), p('M7.5 16.5 4 20')],
  book: [p('M5 4.5A1.5 1.5 0 0 1 6.5 3H19v14H6.5A1.5 1.5 0 0 0 5 18.5z'), p('M5 18.5A1.5 1.5 0 0 0 6.5 20H19'), p('M9 7.5h6')],
  quill: [p('M20 3.5C13 4 8.5 8.5 6.5 16'), p('M20 3.5c.2 6.5-4.3 10.5-10.5 11.5'), p('M9.5 15H6.5'), p('M4 20.5 6.5 16')],
  sparkle: [p('M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z'), p('M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z')],
  music: [p('M9 18V5.5l11-2.5v12.5'), c(6, 18, 3), c(17, 15.5, 3)],
  party: [c(9, 8, 3.5), p('M2.5 20.5a6.5 6.5 0 0 1 13 0'), p('M15.5 4.6a3.5 3.5 0 0 1 0 6.8'), p('M17.5 14.2a6.5 6.5 0 0 1 4 6.3')],
  npc: [c(12, 8, 4), p('M4.5 21a7.5 7.5 0 0 1 15 0')],
  location: [p('M12 21.5s-7-6.3-7-12a7 7 0 0 1 14 0c0 5.7-7 12-7 12z'), c(12, 9.5, 2.5)],
  faction: [p('M5.5 21.5V3.5'), p('M5.5 4h12.5l-3 4.25 3 4.25H5.5')],
  quest: [p('M7 3.5h11.5A2.5 2.5 0 0 1 21 6v1.5h-3.5'), p('M17.5 6v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18v-1.5H14v1.5a2.5 2.5 0 0 0 2.5 2.5'), p('M7 3.5A2.5 2.5 0 0 1 9.5 6v10.5'), p('M12.5 8.5h2.5M12.5 12h2.5')],
  skull: [p('M12 3a8 8 0 0 0-5 14.25V20a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-2.75A8 8 0 0 0 12 3z'), c(9, 11.5, 1.75, true), c(15, 11.5, 1.75, true), p('M10.5 21v-2.5M13.5 21v-2.5')],
  horns: [p('M7.5 9.5 4.5 3.5l5 3.5'), p('M16.5 9.5l3-6-5 3.5'), p('M6.5 11a5.5 5.5 0 0 1 11 0v3a5.5 5.5 0 0 1-11 0z'), p('M9.25 12.25l1.75.6M14.75 12.25l-1.75.6'), p('M10.25 16.25l.85 1 .9-1 .9 1 .85-1')],
  sliders: [p('M4 6.5h9M18 6.5h2M4 12h3M11 12h9M4 17.5h11M19 17.5h1'), c(15.5, 6.5, 2.25), c(9, 12, 2.25), c(17, 17.5, 2.25)],
  search: [c(10.5, 10.5, 6.5), p('M15.5 15.5 20.5 20.5')],
  d20: [p('M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4z'), p('M12 7 7.5 14.5h9z'), p('M12 2.5V7M3.5 7.4 7.5 14.5M20.5 7.4l-4 7.1M3.5 16.6l4-2.1M20.5 16.6l-4-2.1M7.5 14.5 12 21.5l4.5-7')],
  hourglass: [p('M6 3h12M6 21h12'), p('M7.5 3c0 4.5 9 5 9 9s-9 4.5-9 9'), p('M16.5 3c0 4.5-9 5-9 9s9 4.5 9 9')],
  bolt: [p('M13.5 2.5 4.5 14h7l-1 7.5 9-11.5h-7z')],
  play: [p('M7.5 4.5v15l12-7.5z')],
  rec: [c(12, 12, 5.5, true)],
  monitor: [p('M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4z'), p('M8.5 20.5h7M12 16v4.5')],
  sun: [c(12, 12, 4), p('M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4')],
  moon: [p('M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z')],
  contrast: [c(12, 12, 8.5), html`<path d="M12 3.5a8.5 8.5 0 0 1 0 17z" class="fill" />`],
  help: [c(12, 12, 9), p('M9.5 9.5a2.5 2.5 0 1 1 3.6 2.25c-.65.32-1.1.95-1.1 1.65v.6'), c(12, 17, 0.9, true)],
  pin: [p('M9 3.5h6l-1 5.5 3.5 3.5h-11L10 9z'), p('M12 12.5v8')],
  plus: [p('M12 5v14M5 12h14')],
  prev: [p('M15 5l-7 7 7 7')],
  menu: [p('M4 7h16M4 12h16M4 17h16')],
  next: [p('M9 5l7 7-7 7')],
  popout: [p('M14 4h6v6'), p('M20 4l-8.5 8.5'), p('M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5')],
  check: [p('M5 12.5l4.5 4.5L19 7')],
  pause: [p('M8.5 5v14M15.5 5v14')],
  reset: [p('M4.5 12a7.5 7.5 0 1 0 2.2-5.3'), p('M4.5 4v4h4')],
  stop: [p('M6.5 6.5h11v11h-11z')],
  sound: [p('M4 9.5h3.5L12 5.5v13l-4.5-4H4z'), p('M15.5 9a4 4 0 0 1 0 6'), p('M18 6.5a7.5 7.5 0 0 1 0 11')],
  image: [p('M5 4h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 5 4z'), c(9, 9, 1.75), p('M20.5 15.5 15 10 5 20')],
  video: [p('M4.5 6h10A1.5 1.5 0 0 1 16 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6z'), p('M16 10.5l5-3v9l-5-3')],
  scene: [p('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z')],
  eye: [p('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z'), c(12, 12, 3)],
  'eye-off': [p('M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.4 3.2M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 5.4-1.7'), p('M9.9 9.9a3 3 0 0 0 4.2 4.2'), p('M3.5 3.5l17 17')],
};

export const Icon = ({ n, size = 18, cls = '', title }) => html`<svg class="ico ${cls}" width=${size} height=${size} viewBox="0 0 24 24"
  aria-hidden=${title ? null : 'true'} role=${title ? 'img' : null}>${title ? html`<title>${title}</title>` : ''}${P[n] || ''}</svg>`;

// What each kind of entry looks like everywhere: nav, list badges, link chips. The tones are the
// existing status colours (see DESIGN.md), each used with its -bg and -fg tints.
export const KIND = {
  npc: { icon: 'npc', tone: 'blue' }, party: { icon: 'party', tone: 'blue' },
  location: { icon: 'location', tone: 'good' }, faction: { icon: 'faction', tone: 'violet' },
  quest: { icon: 'quest', tone: 'orange' }, encounter: { icon: 'skull', tone: 'bad' }, monster: { icon: 'horns', tone: 'bad' },
};

// Two letters for a name: "Captain Sela Rook" -> "SR", "The Drowsy Badger" -> "DB", "Yartar" -> "YA".
export function initials(name) {
  const words = String(name || '').replace(/\(.*?\)/g, ' ').split(/[\s/–—-]+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const skip = /^(the|a|an|of|captain|lady|lord|king|queen|sir|dr\.?|count|imperator|speaker)$/i;
  const main = words.filter((w) => !skip.test(w));
  const use = main.length ? main : words;
  if (!use.length) return '?';
  const first = (w) => [...w.replace(/^[^\p{L}\p{N}]+/u, '')][0] || '';
  return (use.length === 1 ? [...use[0]].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).slice(0, 2).join('') : first(use[0]) + first(use[use.length - 1])).toUpperCase();
}

// An entry's picture if it has one (kv img:<type>:<id>), otherwise its initials on its kind's colour.
export function Badge({ type, e, name, size = 'md' }) {
  const k = KIND[type] || { tone: 'chip' };
  const file = e && S.kv[`img:${type}:${e.id}`];
  const text = name ?? e?.name ?? e?.title ?? '';
  return html`<span class="badge ${size} t-${k.tone}" aria-hidden="true">${file
    ? html`<img src=${mediaUrl(file)} alt="" draggable="false" />`
    : initials(text)}</span>`;
}
