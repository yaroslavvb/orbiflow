// drop.js — one drop of the fluid: where the wind has brought it from and where it will take it, and what its colour says of the two.
import { readout, button, row } from './ui.js';
import { filmFor, pathOf, mod } from '../films.js';
import { small } from '../scenes.js';
import { strength } from '../engine.js';
import { stage, clock, timeBar, solving, ORANGE, BLUE } from '../stage.js';

const SPAN = 2.4; // seconds that a drop is followed, each way: older ink is hardly to be seen
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  const scene = small(), jet = scene.jets[0], wait = solving(box);
  let film = null, held = false, was = false, drop = { x: 0.2, y: 0.16, t: 1.2 }, past = [], future = [], born = null, end = null;
  const st = stage(box, { label: 'The strip with one drop of its fluid and the way that the wind takes it', hand: (kind, x, y) => {
    if (!film || (kind !== 'down' && kind !== 'drag' && kind !== 'up')) return;
    if (kind === 'down') { held = true; was = c.playing; c.play(false); }
    if (kind === 'up') { held = false; if (was) c.play(true); return; }
    put(x, y, c.get());
  } });
  const c = clock({ T: scene.T, paint: (t) => { move(t); st.draw(t); }, reduced, at: 1.2, rate: 0.5 });
  const bar = timeBar(node, c, { film: () => film });
  const keys = row(node), line = readout(node);
  const PLACES = { blown: [0.2, 0.16, 1.2], both: [0, -0.1, 1.5], neither: [0.55, -0.45, 1.2], caught: [-0.2, 0.16, 1.8] };
  for (const [text, name] of [['A drop of orange', 'blown'], ['A drop of blue', 'caught'], ['A drop that is both', 'both'], ['A clear drop', 'neither']]) button(keys, { text, onClick: () => { const [x, y, t] = PLACES[name]; c.play(false); c.set(t); put(x, y, t); } });

  /** When a way goes through the mouth of a jet that is at work, or null. `way` 1: the one that blows; -1: the one that catches. */
  function through(path, way) {
    for (let i = 0; i + 1 < path.length; i++) for (let k = 0; k < 4; k++) {
      const a = path[i], b = path[i + 1], s = k / 4, t = a[2] + s * (b[2] - a[2]), own = way > 0 ? t : scene.tau - t; if (!(strength(jet, own, scene.T) > 0.05)) continue;
      const X = a[0] + s * (b[0] - a[0]) - way * jet.x, Y = a[1] + s * (b[1] - a[1]) - jet.y, e = X - film.w * Math.round(X / film.w);
      if (e * e + Y * Y < 2.2 * jet.r * jet.r) return { i, t, after: Math.abs(t - drop.t) };
    }
    return null;
  }
  function put(x, y, t) {
    x = mod(x + 1, 2) - 1; drop = { x, y: Math.max(-0.6, Math.min(0.6, y)), t };
    past = pathOf(film, drop.x, drop.y, t, -SPAN, { every: 1 / 60 }); future = pathOf(film, drop.x, drop.y, t, SPAN, { every: 1 / 60 });
    born = through(past, 1); end = through(future, -1);
    if (born) past.length = born.i + 1; if (end) future.length = end.i + 1;
    say(); st.draw(t);
  }
  /** The drop goes with the wind as the clock does; where the loop begins again, or its hand leaps, it is taken up anew from the place it has reached. */
  function move(t) {
    if (!film || held) return;
    let d = t - drop.t; d -= scene.T * Math.round(d / scene.T);
    if (Math.abs(d) < 1e-6) return;
    const way = d > 0 ? future : past, n = Math.min(way.length - 1, Math.round(Math.abs(d) * 60)), at = Math.abs(d) < 0.3 && way.length > 1 ? way[n] : null;
    if (at) put(at[0], at[1], t); else { const p = pathOf(film, drop.x, drop.y, drop.t, d, { every: 1 / 60 }).at(-1); put(p[0], p[1], t); }
  }
  function say() {
    const a = born ? `It came out of the jet on the left ${born.after.toFixed(1)} s ago, so it is orange` : 'It has not come out of a jet', b = end ? `it will go into the jet on the right in ${end.after.toFixed(1)} s, so it is blue` : 'it will not go into one';
    const both = born && end ? ` The nearer event counts for more: it looks ${born.after < end.after - 0.05 ? 'orange' : end.after < born.after - 0.05 ? 'blue' : 'half and half'}.` : !born && !end ? ' It is clear.' : '';
    line.say(`${a}, ${born && !end ? 'and' : !born && end ? 'but' : 'and'} ${b}.${both}`);
  }
  st.set({ over(g, to) {
    if (!film) return;
    const trail = (path, colour, sign) => {
      g.lineWidth = 2.5; g.lineCap = 'round'; g.strokeStyle = colour;
      for (let i = 0; i + 1 < path.length; i++) {
        const [ax, ay] = path[i], [bx, by] = path[i + 1], x = mod(ax + 1, 2) - 1, k = x - ax, p = to(sign * x, ay), q = to(sign * (bx + k), by);
        g.globalAlpha = (sign > 0 ? 0.95 : 0.4) * (1 - 0.75 * i / (SPAN * 60)); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke();
      }
      g.globalAlpha = 1;
    };
    // (the partner in the mirror: there the same way is gone the other way round, at the mirrored moment)
    g.setLineDash([1, 5]); trail(past, '#ffffff', -1); trail(future, '#ffffff', -1); g.setLineDash([]);
    trail(past, born ? ORANGE : 'rgba(255,255,255,.75)', 1); trail(future, end ? BLUE : 'rgba(255,255,255,.75)', 1);
    const dot = (x, y, fill, r) => { const [px, py] = to(x, y); g.beginPath(); g.arc(px, py, r, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.beginPath(); g.arc(px, py, r + 1.5, 0, 7); g.stroke(); };
    if (born) { const p = past.at(-1); dot(mod(p[0] + 1, 2) - 1, p[1], ORANGE, 4); }
    if (end) { const p = future.at(-1); dot(mod(p[0] + 1, 2) - 1, p[1], BLUE, 4); }
    const [mx, my] = to(-drop.x, drop.y); g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5; g.beginPath(); g.arc(mx, my, 8, 0, 7); g.stroke(); g.setLineDash([]);
    dot(drop.x, drop.y, born && end ? '#d7c0c8' : born ? ORANGE : end ? BLUE : '#444', 8);
  } });
  filmFor(scene, { hear: wait.hear }).then((f) => { film = f; wait.done(); st.show(f); put(drop.x, drop.y, c.get()); c.again(); node.dataset.ready = '1'; });
  return { clock: c, put: (x, y, t) => { c.set(t); put(x, y, t); }, start: () => c.start(), stop: () => c.stop(), still: () => c.still(), theme: () => bar.theme() };
}
