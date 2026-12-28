// strip.js — the small example: one jet that blows and its image in the mirror, which catches, in one endless strip of fluid.
import { chips, toggle, readout, row } from './ui.js';
import { filmFor } from '../films.js';
import { small } from '../scenes.js';
import { stage, clock, timeBar, solving } from '../stage.js';

export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  const st = stage(box, { label: 'A strip of fluid. An orange puff leaves the jet on the left, slips through a blue one, and fades; the blue one gathers and goes into the jet on the right.' });
  const scene = small(), wait = solving(box);
  let film = null, part = 'both', what = 'ink', flip = false;
  const c = clock({ T: scene.T, paint: (t) => st.draw(t), reduced, at: reduced ? 1 : 0.35 });
  const bar = timeBar(node, c, { film: () => film });
  const controls = row(node);
  chips(controls, { label: 'Show', value: part, items: [{ value: 'both', text: 'Both halves' }, { value: 'blown', text: 'Blown' }, { value: 'caught', text: 'Caught' }], onChange: (v) => { part = v; set(); } });
  chips(controls, { label: 'as', value: what, items: [{ value: 'ink', text: 'Ink' }, { value: 'flow', text: 'Flow' }], onChange: (v) => { what = v; set(); } });
  const turns = row(node);
  toggle(turns, { label: 'Flip left and right', onChange: (on) => { flip = on; set(); } });
  toggle(turns, { label: 'Run it backwards', onChange: (on) => { c.dir = on ? -1 : 1; if (!c.playing && !reduced) c.play(true); say(); } });
  const line = readout(node);
  function set() {
    const inkOf = part === 'both' ? [1, 1] : part === 'blown' ? [1, 0] : [0, 1];
    st.set({ flip, much: what === 'ink' ? inkOf : inkOf.map((x) => 0.999 * x), dim: what === 'ink' ? 1 : 0.4, flow: what === 'flow' ? (part === 'both' ? 'wind' : part) : null });
    say();
  }
  function say() {
    const back = c.dir < 0;
    line.say(flip && back ? 'Flipped and run backwards, it is the same film again: only the two colors have changed places. That is the whole symmetry.'
      : flip ? 'Flipped alone, it is another film: now the puff leaves the jet on the right.'
        : back ? 'Backwards alone, it is another film: now the jet on the left catches.'
          : what === 'flow' ? { both: 'The wind: the one flow there is. All ink moves with it.', blown: 'The half of the wind that the blowing jet has made. This half is computed.', caught: 'The other half: what the catching jet will stop. It is read from the recording of the first.' }[part]
            : { both: 'Orange came out of the jet on the left. Blue will go into the jet on the right.', blown: 'The ink that was blown. It is laid at the jet, and fades.', caught: 'The ink that will be caught. It grows brighter until the jet takes it in.' }[part]);
  }
  filmFor(scene, { hear: wait.hear, first: true }).then((f) => { film = f; wait.done(); st.show(f); c.again(); node.dataset.ready = '1'; });
  set();
  return { clock: c, start: () => c.start(), stop: () => c.stop(), still: () => c.still(), theme: () => bar.theme() };
}
