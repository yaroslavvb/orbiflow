// strip.js — the small example: one jet that blows and its image in the mirror, which catches, in one endless strip of fluid. The jet can be moved and aimed; its image goes with it, and the fluid is solved anew.
import { chips, toggle, slider, button, readout, row } from './ui.js';
import { small, FRICTION } from '../scenes.js';
import { stage, clock, timeBar, asker, mouth, ORANGE, BLUE } from '../stage.js';

const HOME = { x: -0.5, y: -0.2, angle: 0.5, friction: FRICTION }, RIGHT = Math.PI / 2;
const SAYS = {
  both: { sameWind: 'Flipped and run backward, it is the same wind again, arrow for arrow.', plain: 'Orange came out of the jet on the left. Blue will go into the jet on the right. Drag the orange jet to move it, or its arrow to aim it.', flow: 'The wind: the one flow there is. All ink moves with it.',
    flip: 'Flipped alone, it is another film: now the puff leaves the jet on the right.', back: 'Backward alone, it is another film: now the jet on the left catches.',
    whole: 'Flipped and run backward, it is the same film again: only the two colors have changed places. That is the whole symmetry.' },
  blown: { plain: 'The ink that was blown. It is laid at the jet, and fades.', flow: 'The half of the wind that the blowing jet has made. This half is computed.',
    flip: 'The blown half, flipped: now the puff leaves the jet on the right.', back: 'The blown half, run backward: the puff shrinks back into its jet.',
    whole: 'The blown half, flipped and run backward: that is the caught half, in the other color. It is how the program makes it.' },
  caught: { plain: 'The ink that will be caught. It grows brighter until the jet takes it in.', flow: 'The other half: what the catching jet will stop. It is read from the recording of the first.',
    flip: 'The caught half, flipped: now the jet on the left catches.', back: 'The caught half, run backward: now a puff leaves the jet on the right.',
    whole: 'The caught half, flipped and run backward: that is the blown half again, in the other color.' },
};
const hold = (v, a, b) => Math.max(a, Math.min(b, v)), degrees = (a) => Math.round(a * 180 / Math.PI);
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  let film = null, part = 'both', what = 'ink', flip = false, scene = small(), jet = { ...HOME }, was = jet, grip = null, later = 0;
  const st = stage(box, { label: 'A strip of fluid. An orange puff leaves the jet on the left and drifts past a blue one, which gathers and goes into the jet on the right. The arrow keys move the jet.', hand, takes: (x, y) => !!film && !!heldAt(x, y, 34) });
  st.set({ names: true });
  const c = clock({ T: scene.T, paint: st.draw, reduced, at: reduced ? 1 : 0.35 }), bar = timeBar(node, c, () => film), films = asker(node, box, st, c), controls = row(node);
  chips(controls, { label: 'Show', value: part, items: [{ value: 'both', text: 'Both halves' }, { value: 'blown', text: 'Blown' }, { value: 'caught', text: 'Caught' }], onChange: (v) => { part = v; set(); } });
  chips(controls, { label: 'as', value: what, items: [{ value: 'ink', text: 'Ink' }, { value: 'flow', text: 'Flow' }], onChange: (v) => { what = v; set(); } });
  const turns = row(node);
  toggle(turns, { label: 'Flip left and right', onChange: (on) => { flip = on; set(); } });
  toggle(turns, { label: 'Run it backward', onChange: (on) => { c.dir = on ? -1 : 1; if (!c.playing && !reduced) c.play(true); set(); } });
  const line = readout(node), change = row(node, 'change');
  const aim = slider(change, { label: 'Aim', min: -90, max: 90, step: 5, value: degrees(HOME.angle), format: (v) => `${v}°`, onInput: (v) => { jet.angle = v * Math.PI / 180; again(); } });
  const rub = slider(change, { label: 'Friction', min: 0.4, max: 3, step: 0.1, value: 1.5, format: (v) => `${v.toFixed(1)} a second`, onInput: (v) => { jet.friction = Math.abs(v - 1.5) < 0.05 ? FRICTION : v; again(); } });
  button(change, { text: 'As it was', title: 'The jet and the friction as they were', onClick: () => { jet = { ...HOME }; aim.set(degrees(HOME.angle)); rub.set(1.5); again(0); } });

  /** What a pointer takes hold of there: the jet's ring moves it, the tip of its arrow turns it. The nearer one has it. */
  function heldAt(x, y, reach) {
    const s = st.scale(), far = (px, py) => Math.hypot(x - px, y - py) * s, tip = 0.055 + 20 / s, ring = far(jet.x, jet.y), end = far(jet.x + tip * Math.cos(jet.angle), jet.y + tip * Math.sin(jet.angle));
    return end < 0.75 * reach && end < ring ? 'aim' : ring < reach + 8 ? 'move' : null;
  }
  const place = (x, y) => { jet.x = hold(x, -0.92, -0.08); jet.y = hold(y, -0.52, 0.52); };
  function hand(kind, x, y, e) {
    const on = kind === 'over' || kind === 'down' ? heldAt(x, y, e.pointerType === 'touch' ? 34 : 24) : grip;
    if (kind === 'over') { st.canvas.style.cursor = on ? 'grab' : ''; return; }
    if (kind === 'down') { grip = on; was = { ...jet }; if (grip) st.canvas.style.cursor = 'grabbing'; return; }
    if (kind === 'key') { place(jet.x + 0.05 * x, jet.y + 0.05 * y); again(400); return; }
    if (!grip) return;
    if (kind === 'lost') { jet = was; grip = null; aim.set(degrees(jet.angle)); st.soon(); return; }          // (another finger, or the system: nothing was meant)
    if (kind === 'drag') { if (grip === 'move') place(x, y); else { jet.angle = hold(Math.atan2(y - jet.y, x - jet.x), -RIGHT, RIGHT); aim.set(degrees(jet.angle)); } st.soon(); } else { grip = null; st.canvas.style.cursor = ''; again(0); }
  }
  /** The scene as it is now is solved, a little after the last change of it. */
  function again(after = 250) {
    clearTimeout(later); st.soon();
    later = setTimeout(() => {
      const home = Math.abs(jet.x - HOME.x) + Math.abs(jet.y - HOME.y) + Math.abs(jet.angle - HOME.angle) < 1e-6 && jet.friction === FRICTION;
      const want = home ? small() : small({ x: +jet.x.toFixed(3), y: +jet.y.toFixed(3), angle: +jet.angle.toFixed(3) }, { friction: jet.friction, rounds: 14, until: 0.01 });
      if (JSON.stringify(want) !== JSON.stringify(scene)) { scene = want; ask(); }
    }, after);
  }
  const ask = () => { films.ask(scene, (f) => { film = f; say(); }); say(); };
  function set() {
    st.set({ flip, back: c.dir < 0, much: part === 'both' ? [1, 1] : part === 'blown' ? [1, 0] : [0, 1], dim: what === 'ink' ? 1 : 0.4, flow: what === 'flow' ? (part === 'both' ? 'wind' : part) : null });
    say();
  }
  function say() {
    const back = c.dir < 0, words = SAYS[part][flip && back ? (what === 'flow' && part === 'both' ? 'sameWind' : 'whole') : flip ? 'flip' : back ? 'back' : what === 'flow' ? 'flow' : 'plain'], left = film?.rounds.at(-1), n = film?.rounds.length;
    line.say(words + (!film || films.waiting || !scene.until ? '' : left < scene.until ? ` (Solved in ${n} rounds.)`
      : ` (After ${n} rounds the recording still changes by ${Math.round(100 * left)} % a round${jet.friction < 1 ? ': with so little friction the fluid does not forget, and may never repeat' : ''}.)`));
  }
  // (where the jets are to be, while the film is still that of the jets before)
  st.set({ over(g, to) {
    const j = film?.scene.jets[0]; if (!j || Math.abs(j.x - jet.x) + Math.abs(j.y - jet.y) + Math.abs(Math.atan2(j.dy, j.dx) - jet.angle) < 0.01) return;
    const turn = c.dir, r = Math.max(6, 0.056 * st.scale()) + 3;
    for (const way of [1, -1]) { g.strokeStyle = way > 0 ? ORANGE : BLUE; g.lineWidth = 2.5; mouth(g, to(way * jet.x, jet.y), r, [turn * (flip ? -1 : 1) * Math.cos(jet.angle), -turn * way * Math.sin(jet.angle)], way * turn > 0, 22); }
  } });
  set(); ask();
  return { clock: c, put: (j) => { Object.assign(jet, j); aim.set(degrees(jet.angle)); again(0); }, start: c.start, stop: c.stop, still: c.still, theme: bar.theme };
}
