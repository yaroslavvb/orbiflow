// three.js — from the small example to Orbiflow's picture: the same program with the three jets that Orbiflow puts on ∗∞∞, on a strip as high as Orbiflow's.
import { chips, toggle, readout, row } from './ui.js';
import { filmFor } from '../films.js';
import { three } from '../scenes.js';
import { stage, clock, timeBar, solving } from '../stage.js';
import { INKS } from '../inks.js';
import { JET_INKS } from '../orbiflow-jets.js';

const byJet = (j) => JET_INKS[j];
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
    st.set({ inks: tint === 'jet' ? byJet : INKS, fade: 0.27, life: 5.6, lift: 0.62 });
    line.say(tint === 'jet' ? 'Three jets blow and three catch, each pair in one color. Nothing tells you which ink is which, and no line tells you where a tile ends.' : 'The same film: orange was blown, blue will be caught.');
  }
  st.set({ mirrors: false, jets: false }); set();
  filmFor(scene, { hear: wait.hear }).then((f) => { film = f; wait.done(); st.show(f); c.again(); node.dataset.ready = '1'; });
  return { clock: c, start: () => c.start(), stop: () => c.stop(), still: () => c.still(), theme: () => bar.theme() };
}
