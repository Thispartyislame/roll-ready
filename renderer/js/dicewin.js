// The dice roller pop-out (dice.html): the same panel as in the GM window, in a window of its own that
// can be moved to another screen. The GM window does the rolling and sends back the history; see
// preload-dice.js for everything this window can do.
import { html, render } from './lib.js';
import { DicePanel } from './dice.js';

let state = { log: [], live: false, theme: 'dark', builderOpen: true };
const act = {
  roll: (expr, times) => window.roller.roll(expr, times),
  notes: (entry) => window.roller.notes(entry.created_at),
  clear: () => window.roller.clear(),
  get builderOpen() { return state.builderOpen; },
  setBuilder: (open) => { state.builderOpen = open; window.roller.builder(open); },
};
const root = document.getElementById('root');
function draw(next) {
  if (next) state = next;
  document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : 'dark';
  render(html`<${DicePanel} log=${state.log} act=${act} live=${state.live} autofocus=${true} />`, root);
}
window.roller.get().then(draw);
window.roller.onState(draw);
window.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); window.close(); } });
