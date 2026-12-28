// mirrors.js — what a mirror does to the fluid: a plain one is a wall for it, one that turns time round is not. The same jet on a strip whose two mirrors are of either kind.
import { chips, readout, row } from './ui.js';
import { flowAt } from '../films.js';
import { small, jetOf, GRID } from '../scenes.js';
import { stage, clock, timeBar, asker } from '../stage.js';

const jet = jetOf(), image = { ...jet, x: -jet.x, dx: -jet.dx };
// (a plain mirror is made by laying each jet in both places, as Orbiflow does; the fluid then keeps the symmetry by itself, and nothing crosses the line)
const SCENES = {
  plain: { ...small(), shares: false, jets: [jet, image], lines: [{ x: 0, plain: true }, { x: 1, plain: true }] },
  mixed: { ...small(), grid: { nx: 256, ny: GRID.ny, w: 4 }, jets: [jet, { ...jet, x: -2 - jet.x, dx: -jet.dx }], lines: [{ x: 0 }, { x: 1, plain: true }, { x: 2 }, { x: 3, plain: true }] },
  turned: small(),
};
const SAYS = {
  plain: 'Two plain mirrors. Nothing crosses either line, and every frame shows its tiles.',
  mixed: 'One of each, as in tc=t2.0.r0. The solid lines are still walls; through the dotted ones the fluid goes.',
  turned: 'Both mirrors turn time round, as in tc=t2.r0.r0. The fluid goes through every line. Only two frames of each period show a tile, at 0 and at 1.5 s.',
};
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  const st = stage(box, { label: 'Two lengths of the strip side by side, with its mirror lines', view: [0, 0, 2], aspect: 0.3125, max: 420 });
  let film = null, kind = 'turned';
  const c = clock({ T: 3, paint: (t) => { st.draw(t); say(t); }, reduced, at: 1 }), bar = timeBar(node, c, () => film), films = asker(node, box, st, c);
  chips(row(node), { label: 'The two mirrors', value: kind, items: [{ value: 'plain', text: 'Both plain' }, { value: 'mixed', text: 'One of each' }, { value: 'turned', text: 'Both turn time' }], onChange: pick });
  const line = readout(node), meter = readout(node, 'num', false);
  /** The speed across the line at x, the mean of its size over the line. */
  function across(t, x) { let s = 0; const v = [0, 0], n = 40; for (let j = 0; j < n; j++) { flowAt(film, 'wind', x, ((j + 0.5) / n - 0.5) * film.h, t, v); s += Math.abs(v[0]); } return s / n; }
  function say(t) { if (film && !films.waiting) meter.say(`Speed across the lines now: ${across(t, 0).toFixed(2)} at the first, ${across(t, 1).toFixed(2)} at the second (tile widths a second).`); }
  // (until the new film is there the old one stands dimmed, and nothing is said of its lines)
  function pick(v) { kind = v; line.say(SAYS[kind]); meter.say(' '); st.set({ dim: 0.35 }); films.ask(SCENES[kind], (f) => { film = f; st.set({ dim: 1, much: kind === 'plain' ? [1, 0] : [1, 1] }); }); }
  pick(kind);
  return { clock: c, pick, start: c.start, stop: c.stop, still: c.still, theme: bar.theme };
}
