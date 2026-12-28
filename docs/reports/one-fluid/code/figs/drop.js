// drop.js — one drop of the fluid: where the wind has brought it from and where it will take it, and what its colour says of the two.
import { readout, button, row } from './ui.js';
import { pathOf, mod } from '../films.js';
import { small } from '../scenes.js';
import { strength } from '../engine.js';
import { stage, clock, timeBar, asker, ORANGE, BLUE } from '../stage.js';

/** Seconds that a drop is followed, each way: ink is shown no older than that, and fades over the last half second (painter.js, `life`). */
const SPAN = 3;
const PLACES = { blown: [0.2, 0.16, 1.2], caught: [-0.2, 0.16, 1.8], both: [0, -0.092, 1.5], neither: [0.55, -0.45, 1.2] };
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  const scene = small(), jet = scene.jets[0];
  let film = null, held = false, was = false, drop = { x: 0.2, y: 0.16, t: 1.2 }, past = [], future = [], born = null, end = null;
  const near = (x, y) => film && Math.hypot(x - drop.x, y - drop.y) * st.scale() < 42;
  const st = stage(box, { label: 'The strip with one drop of its fluid and the way that the wind takes it. The arrow keys move the drop.', hand, takes: near });
  const c = clock({ T: scene.T, paint: (t) => { move(t); st.draw(t); }, reduced, at: 1.2, rate: 0.5 }), bar = timeBar(node, c, () => film), films = asker(node, box, st, c), keys = row(node);
  // (it changes with every picture while the figure plays, and is read out only when that stops)
  const line = readout(node, 'drop-says');
  c.hear.add(() => line.node.setAttribute('aria-live', c.playing ? 'off' : 'polite'));
  for (const [text, name] of [['A drop of orange', 'blown'], ['A drop of blue', 'caught'], ['A drop that is both', 'both'], ['A clear drop', 'neither']]) button(keys, { text, onClick: () => { if (film) { c.play(false); c.set(PLACES[name][2]); put(...PLACES[name]); } } });

  function hand(kind, x, y, e) {
    if (!film || kind === 'over' || kind === 'out') return;
    if (kind === 'key') { c.play(false); put(drop.x + 0.05 * x, drop.y + 0.05 * y, c.get()); return; }
    // (a mouse puts the drop where it is pressed. A finger does so when it goes up again, for it may have come to scroll the page)
    if (kind === 'down') { held = e.pointerType !== 'touch' || near(x, y); was = c.playing; if (held) c.play(false); }
    if (kind === 'lost') { held = false; return; }
    if (held || kind === 'up') put(x, y, c.get());
    if (kind === 'up') { if (held && was) c.play(true); held = false; }
  }
  /** Where a way has most of its ink from: { i, after }, the point of the way and how many seconds from now; or null where it has too little to be seen. It is added up as the painter does. `way` 1: from the jet that blows; -1: from the one that catches. */
  function through(path, way) {
    let bare = 1, much = 0, best = 0, hit = null;
    for (let i = 0; i + 1 < path.length && bare > 0.02; i++) for (let k = 0; k < 4; k++) {
      const a = path[i], b = path[i + 1], s = (k + 0.5) / 4, t = a[2] + s * (b[2] - a[2]), lays = strength(jet, way > 0 ? t : scene.tau - t, scene.T); if (!lays) continue;
      const X = a[0] + s * (b[0] - a[0]) - way * jet.x, y = a[1] + s * (b[1] - a[1]) - jet.y, x = X - film.w * Math.round(X / film.w), after = Math.abs(t - drop.t), l = Math.max(0, Math.min(1, (SPAN - after) / 0.5));
      const take = bare * (1 - Math.exp(-24 * Math.abs(b[2] - a[2]) * lays * Math.exp(-(x * x + y * y) / (0.72 * jet.r * jet.r)))), ink = take * Math.exp(-0.5 * after) * l * l * (3 - 2 * l);
      bare -= take; much += ink; if (ink > best) { best = ink; hit = { i, after }; }
    }
    return much > 0.1 ? hit : null;
  }
  function put(x, y, t) {
    drop = { x: mod(x + 1, 2) - 1, y: Math.max(-0.6, Math.min(0.6, y)), t };
    past = pathOf(film, drop.x, drop.y, t, -SPAN, { every: 1 / 60 }); future = pathOf(film, drop.x, drop.y, t, SPAN, { every: 1 / 60 });
    born = through(past, 1); end = through(future, -1);
    if (born) past.length = born.i + 1; if (end) future.length = end.i + 1;
    say(); st.soon();
  }
  /** The drop goes with the wind for as long as the clock has gone. */
  function move(t) {
    if (!film || held) return;
    let d = t - drop.t; d -= scene.T * Math.round(d / scene.T);
    if (Math.abs(d) > 1e-6) { const [x, y] = pathOf(film, drop.x, drop.y, drop.t, d, { every: 1 / 60 }).at(-1); put(x, y, t); }
  }
  function say() {
    const a = born ? `It came out of the jet on the left ${born.after.toFixed(1)} s ago, so it is orange` : 'It has not come out of a jet', b = end ? `it will go into the jet on the right in ${end.after.toFixed(1)} s, so it is blue` : 'it will not go into one';
    const both = born && end ? ` The nearer event counts for more: it looks ${born.after < end.after - 0.05 ? 'more orange' : end.after < born.after - 0.05 ? 'more blue' : 'half and half'}, and faint. The puffs push each other aside, so hardly any place has much of both.` : !born && !end ? ' It is clear.' : '';
    line.say(`${a}, ${!born === !end || born ? 'and' : 'but'} ${b}.${both}`);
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
  films.ask(scene, (f) => { film = f; c.set(PLACES.blown[2]); put(...PLACES.blown); });
  return { clock: c, put: (x, y, t) => { c.set(t); put(x, y, t); }, start: c.start, stop: c.stop, still: c.still, theme: bar.theme };
}
