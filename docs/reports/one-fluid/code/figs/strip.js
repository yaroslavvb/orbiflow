// strip.js — the small example: one jet that blows and its image in the mirror, which catches, in one endless strip of fluid. The jet can be moved and aimed; its image goes with it, and the fluid is solved anew.
import { chips, toggle, slider, button, readout, row } from './ui.js';
import { filmFor, letGo } from '../films.js';
import { small, FRICTION } from '../scenes.js';
import { stage, clock, timeBar, solving, ORANGE, BLUE } from '../stage.js';

const HOME = { x: -0.5, y: -0.2, angle: 0.5, friction: FRICTION };
const hold = (v, a, b) => Math.max(a, Math.min(b, v));
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  let film = null, part = 'both', what = 'ink', flip = false, wait = null, scene = small(), jet = { ...HOME }, grip = null, later = 0;
  const st = stage(box, { label: 'A strip of fluid. An orange puff leaves the jet on the left and drifts past a blue one, which gathers and goes into the jet on the right.', hand });
  st.set({ names: true });
  const c = clock({ T: scene.T, paint: (t) => st.draw(t), reduced, at: reduced ? 1 : 0.35 });
  const bar = timeBar(node, c, { film: () => film });
  const controls = row(node);
  chips(controls, { label: 'Show', value: part, items: [{ value: 'both', text: 'Both halves' }, { value: 'blown', text: 'Blown' }, { value: 'caught', text: 'Caught' }], onChange: (v) => { part = v; set(); } });
  chips(controls, { label: 'as', value: what, items: [{ value: 'ink', text: 'Ink' }, { value: 'flow', text: 'Flow' }], onChange: (v) => { what = v; set(); } });
  const turns = row(node);
  toggle(turns, { label: 'Flip left and right', onChange: (on) => { flip = on; set(); } });
  toggle(turns, { label: 'Run it backward', onChange: (on) => { c.dir = on ? -1 : 1; st.set({ back: on }); if (!c.playing && !reduced) c.play(true); say(); } });
  const line = readout(node), change = row(node, 'change');
  const aim = slider(change, { label: 'Aim', min: -90, max: 90, step: 5, value: Math.round(HOME.angle * 180 / Math.PI), format: (v) => `${v}°`, onInput: (v) => { jet.angle = v * Math.PI / 180; again(); } });
  const rub = slider(change, { label: 'Friction', min: 0.4, max: 3, step: 0.1, value: 1.5, format: (v) => `${v.toFixed(1)} a second`, onInput: (v) => { jet.friction = Math.abs(v - 1.5) < 0.05 ? FRICTION : v; again(); } });
  button(change, { text: 'As it was', title: 'The jet and the friction as they were', onClick: () => { jet = { ...HOME }; aim.set(Math.round(HOME.angle * 180 / Math.PI)); rub.set(1.5); again(0); } });

  /** The jet follows a hand: its ring is moved, the tip of its arrow is turned. */
  function hand(kind, x, y, e) {
    const s = st.scale(), near = (px, py) => Math.hypot(x - px, y - py) * s, tip = 0.055 + 20 / s, reach = e.pointerType === 'touch' ? 34 : 24;
    const on = near(jet.x + tip * Math.cos(jet.angle), jet.y + tip * Math.sin(jet.angle)) < 0.75 * reach ? 'aim' : near(jet.x, jet.y) < reach + 8 ? 'move' : null;
    if (kind === 'over') { st.canvas.style.cursor = on ? 'grab' : ''; return; }
    if (kind === 'down') { grip = on; if (grip) { e.preventDefault(); st.canvas.style.touchAction = 'none'; st.canvas.style.cursor = 'grabbing'; } return; }
    if (!grip) return;
    if (kind === 'up') { grip = null; st.canvas.style.cursor = ''; again(0); return; }
    if (kind !== 'drag') return;
    if (grip === 'move') { jet.x = hold(x, -0.92, -0.08); jet.y = hold(y, -0.52, 0.52); } else { jet.angle = hold(Math.atan2(y - jet.y, x - jet.x), -Math.PI / 2, Math.PI / 2); aim.set(Math.round(jet.angle * 180 / Math.PI)); }
    st.draw(c.get());
  }
  const isHome = () => Math.abs(jet.x - HOME.x) + Math.abs(jet.y - HOME.y) + Math.abs(jet.angle - HOME.angle) < 1e-6 && jet.friction === FRICTION;
  /** The scene as it is now is solved, a little after the last change of it. */
  function again(after = 250) {
    clearTimeout(later); st.draw(c.get());
    later = setTimeout(() => {
      const old = scene; scene = isHome() ? small() : small({ x: +jet.x.toFixed(3), y: +jet.y.toFixed(3), angle: +jet.angle.toFixed(3) }, { friction: jet.friction, rounds: 14, until: 0.01 }); const want = scene;
      if (JSON.stringify(old) === JSON.stringify(want) && film?.scene === old) return;
      letGo(old); wait?.done(); wait = solving(box);
      filmFor(want, { hear: wait.hear, first: true }).then((f) => { if (want !== scene) return; film = f; wait?.done(); wait = null; st.show(f); c.again(); say(); node.dataset.ready = '1'; });
    }, after);
  }
  function set() {
    const inkOf = part === 'both' ? [1, 1] : part === 'blown' ? [1, 0] : [0, 1];
    st.set({ flip, much: inkOf, dim: what === 'ink' ? 1 : 0.4, flow: what === 'flow' ? (part === 'both' ? 'wind' : part) : null });
    say();
  }
  function say() {
    const back = c.dir < 0, last = film?.rounds.at(-1);
    if (film && !isHome() && !flip && !back) { line.say(last < 0.01 ? `Solved in ${film.rounds.length} rounds: in the last one the recording changed by less than 1 %.` : `After ${film.rounds.length} rounds the recording still changes by ${Math.round(100 * last)} % from one to the next. ${jet.friction < 1 ? 'With so little friction the fluid does not forget, and may never repeat.' : 'This one takes longer to settle.'}`); return; }
    line.say(flip && back ? 'Flipped and run backward, it is the same film again: only the two colors have changed places. That is the whole symmetry.'
      : flip ? 'Flipped alone, it is another film: now the puff leaves the jet on the right.'
        : back ? 'Backward alone, it is another film: now the jet on the left catches.'
          : what === 'flow' ? { both: 'The wind: the one flow there is. All ink moves with it.', blown: 'The half of the wind that the blowing jet has made. This half is computed.', caught: 'The other half: what the catching jet will stop. It is read from the recording of the first.' }[part]
            : { both: 'Orange came out of the jet on the left. Blue will go into the jet on the right. Drag the orange jet to move it, or its arrow to aim it.', blown: 'The ink that was blown. It is laid at the jet, and fades.', caught: 'The ink that will be caught. It grows brighter until the jet takes it in.' }[part]);
  }
  /** Where the jets are to be, while the film is still that of the jets before. */
  st.set({ over(g, to, w, h, t, s) {
    if (!film || (film.scene === scene && !grip && isSame())) return;
    for (const way of [1, -1]) {
      const turn = c.dir, out = way * turn > 0, [px, py] = to(way * jet.x, jet.y), r = Math.max(6, 0.056 * s) + 3, ux = turn * (flip ? -1 : 1) * Math.cos(jet.angle), uy = turn * (way > 0 ? -1 : 1) * Math.sin(jet.angle), k0 = out ? r + 3 : -(r + 25), x0 = px + k0 * ux, y0 = py + k0 * uy, x1 = x0 + 22 * ux, y1 = y0 + 22 * uy;
      g.strokeStyle = way > 0 ? ORANGE : BLUE; g.lineWidth = 2.5; g.lineCap = 'round'; g.beginPath(); g.arc(px, py, r, 0, 7); g.moveTo(x0, y0); g.lineTo(x1, y1); g.moveTo(x1 - 8 * (ux + 0.7 * uy), y1 - 8 * (uy - 0.7 * ux)); g.lineTo(x1, y1); g.lineTo(x1 - 8 * (ux - 0.7 * uy), y1 - 8 * (uy + 0.7 * ux)); g.stroke();
    }
  } });
  const isSame = () => { const j = film.scene.jets[0]; return Math.abs(j.x - jet.x) + Math.abs(j.y - jet.y) + Math.abs(Math.atan2(j.dy, j.dx) - jet.angle) < 0.01; };
  wait = solving(box);
  filmFor(scene, { hear: wait.hear, first: true }).then((f) => { if (f.scene !== scene) return; film = f; wait?.done(); wait = null; st.show(f); c.again(); say(); node.dataset.ready = '1'; });
  set();
  return { clock: c, put: (j) => { Object.assign(jet, j); if (j.angle !== undefined) aim.set(Math.round(j.angle * 180 / Math.PI)); again(0); }, start: () => c.start(), stop: () => c.stop(), still: () => c.still(), theme: () => bar.theme() };
}
