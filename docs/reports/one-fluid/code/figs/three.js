// three.js — from the small example to Orbiflow's picture: the same program with the three jets that Orbiflow puts on ∗∞∞, on a strip as high as Orbiflow's.
import { chips, toggle, readout, row } from './ui.js';
import { three } from '../scenes.js';
import { stage, clock, timeBar, asker, WHITE } from '../stage.js';
import { INKS } from '../inks.js';
import { JET_INKS } from '../orbiflow-jets.js';

const byJet = (j) => JET_INKS[j];
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  const st = stage(box, { label: 'A strip with three jets that blow and their three mirror images, three lengths of it side by side', view: [0, 0, 2.6], aspect: 0.5, max: 470 });
  const scene = three(); let film = null, tint = 'jet', lines = false;
  const c = clock({ T: scene.T, paint: st.draw, reduced, at: 0.7 }), bar = timeBar(node, c, () => film), films = asker(node, box, st, c), keys = row(node);
  chips(keys, { label: 'Color by', value: tint, items: [{ value: 'jet', text: 'Jet, as in Orbiflow' }, { value: 'kind', text: 'Blown or caught' }], onChange: (v) => { tint = v; set(); } });
  toggle(keys, { label: 'Mirrors and jets', onChange: (on) => { lines = on; set(); } });
  const line = readout(node);
  function set() {
    st.set({ mirrors: lines, jets: lines, rings: tint === 'jet' ? WHITE : null, inks: tint === 'jet' ? byJet : INKS, fade: 0.27, life: 5.6, lift: 0.62 });
    line.say(tint === 'kind' ? 'The same film: orange was blown, blue will be caught.'
      : lines ? 'The dotted lines are the mirrors. The colors tell the three jets apart, not blown from caught. The arrows do that: one that leads out of its ring blows, one that leads into it catches.'
        : 'Three jets blow and three catch, each pair in one color. Nothing tells you which ink is which, and no line tells you where a tile ends.');
  }
  set();
  // (it takes the longest to solve, so it is asked for when it is seen and not ahead)
  return { clock: c, start() { if (!film && !films.waiting) films.ask(scene, (f) => { film = f; }, false); c.start(); }, stop: c.stop, still: c.still, theme: bar.theme };
}
