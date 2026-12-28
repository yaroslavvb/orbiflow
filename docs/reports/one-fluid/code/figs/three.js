// three.js — from the small example to Orbiflow's picture: the same program with the three jets that Orbiflow puts on ∗∞∞, on a strip as high as Orbiflow's.
import { chips, toggle, readout, row } from './ui.js';
import { filmFor } from '../films.js';
import { three } from '../scenes.js';
import { stage, clock, timeBar, solving } from '../stage.js';

const TONES = [[[0.02, 0.32, 0.95], [0.3, 0.78, 1]], [[0.95, 0.25, 0.03], [1, 0.62, 0.16]], [[0, 0.55, 0.36], [0.45, 0.95, 0.66]]], KINDS = { 1: [[0.98, 0.33, 0.04], [1, 0.66, 0.2]], '-1': [[0.05, 0.4, 1], [0.34, 0.8, 1]] };
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  const st = stage(box, { label: 'A strip with three jets that blow and their three mirror images, three lengths of it side by side', view: [0, 0, 2.6], aspect: 0.5, max: 470 });
  const scene = three(), wait = solving(box); let film = null, tint = 'jet';
  const c = clock({ T: scene.T, paint: (t) => st.draw(t), reduced, at: 0.7 });
  const bar = timeBar(node, c, { film: () => film });
  const keys = row(node);
  chips(keys, { label: 'Color by', value: tint, items: [{ value: 'jet', text: 'Jet, as in Orbiflow' }, { value: 'kind', text: 'Blown or caught' }], onChange: (v) => { tint = v; set(); } });
  toggle(keys, { label: 'Mirrors and jets', on: false, onChange: (on) => { st.set({ mirrors: on, jets: on }); } });
  const line = readout(node);
  function set() {
    st.set({ inks: tint === 'jet' ? (j) => TONES[j] : (j, way) => KINDS[way], fade: 0.33, life: 5, band: 1.1, lift: 0.62 });
    line.say(tint === 'jet' ? 'Three jets blow and three catch, each pair in one color. Nothing tells you which ink is which, and no line tells you where a tile ends.' : 'The same film: orange was blown, blue will be caught.');
  }
  st.set({ mirrors: false, jets: false }); set();
  filmFor(scene, { hear: wait.hear }).then((f) => { film = f; wait.done(); st.show(f); c.again(); node.dataset.ready = '1'; });
  return { clock: c, start: () => c.start(), stop: () => c.stop(), still: () => c.still(), theme: () => bar.theme() };
}
