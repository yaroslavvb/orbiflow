// particles.js — hard balls of two colours in one box, which only fly straight and collide (bounce.js). The red ones (▶) stand
// in a triangle at the start of the film, the blue ones (◀) at its end. Nobody leads the blue ones there: the film is run from its start
// like any other, and START is one of the rare starts from which it comes about. ../lab/bounce-search.mjs found it.
//
// One start in very many does this, and the nudge shows it: with one red ball moved by a fiftieth of its radius red scatters
// as before, and blue never comes together.
//
// solveParticles() has no DOM and no clock; particles() is the figure, a source for the deck (../stage/controls.js).
import { createBeat } from '../stage/beat.js';
import { scrubOn } from '../stage/controls.js';
import { T } from '../stage/model.js';
import { run } from './bounce.js';

const HALF = [1, 0.575], CELLS = [4, 2];
/** Found by tenet/lab/bounce-search.mjs as it was at 7f0b9f7 (--n 10 --r 0.045 --speed 0.33 --seed 201). Red first and then blue; x and y of each ball, and its speed. Every digit counts. */
export const START = { n: 10, r: 0.045, x: [
  -0.7544504439375341, -0.15525, -0.7544504439375341, -0.05175,
  -0.7544504439375341, 0.05175, -0.7544504439375341, 0.15525,
  -0.6648168146458447, -0.1035, -0.6648168146458447, 0,
  -0.6648168146458447, 0.1035, -0.5751831853541554, -0.05175,
  -0.5751831853541554, 0.05175, -0.48554955606246597, 0,
  0.18309293700862073, 0.3537999733596088, -0.24617730973081822, -0.3156541332032511,
  -0.5192666493288153, -0.4577650577515521, -0.2946067669466559, -0.5134177483831552,
  -0.2464692465777913, 0.38357448100289393, 0.844305326899979, -0.3951205558964396,
  0.6229603439110841, -0.47727315241485624, 0.5239067309074212, 0.452553285269795,
  -0.8265185919354283, 0.4544450560206696, 0.4212796960959634, 0.17881157947607973,
], v: [
  -0.23450229902904554, 0.1054857162314782, -0.10872231604804483, 0.21760923801764448,
  0.3032815951428172, 0.11228211073472313, 0.07669046034051155, 0.2797134072775229,
  0.3305122098792545, 0.022971230363444332, 0.012730289774591015, -0.1662613654468305,
  0.12995758531227025, 0.13503989485672416, 0.3416743251189351, -0.05388728669692841,
  0.15640302728499084, 0.38194431898915604, -0.05401719039078897, 0.1533318498518896,
  0.12998527491576614, 0.17925006351287207, 0.2639422141426372, -0.11206543603646238,
  0.2728438054941024, 0.21035413723975516, 0.5260423637740108, 0.1059631278075549,
  -0.07448160633894801, 0.13910978696227938, 0.10187473162954463, 0.10910447585620775,
  0.0036214319307035225, -0.15665471743961415, -0.5079677417030253, -0.5068459357692837,
  0.01626557311061877, 0.30002720575141184, -0.11105124011686172, 0.023609232119710083,
] };
/** The ball that is nudged, a red one at the flat side, and by how much to the right, in radii. */
export const NUDGE = [2, 0.02];

/** The film from START, or with the nudge. `paths` has for each ball the moments at which it turns, [t, x, y], from the start to the end: between them it
 *  goes straight on. `knocks` are the meetings of two balls, [t, x, y] of the point where they touch. */
export function solveParticles({ nudged = false, slices: S = 120 } = {}) {
  const { n, r, v } = START, N = 2 * n, x = START.x.slice(), knocks = [];
  if (nudged) x[2 * NUDGE[0]] += NUDGE[1] * r;
  const paths = Array.from({ length: N }, (_, i) => [[0, x[2 * i], x[2 * i + 1]]]), turn = (t, i, x) => paths[i].push([t, x[2 * i], x[2 * i + 1]]);
  const end = run({ x, v, r, half: HALF, T, each(t, i, j, x) { turn(t, i, x); if (j >= 0) { turn(t, j, x); knocks.push([t, (x[2 * i] + x[2 * j]) / 2, (x[2 * i + 1] + x[2 * j + 1]) / 2, i, j]); } } });
  for (let i = 0; i < N; i++) turn(T, i, end.x);

  /** Where ball i is at a moment, and at which of its turns it was last. */
  const place = (i, t) => {
    const path = paths[i]; let k = 0; while (k < path.length - 2 && path[k + 1][0] <= t) k++;
    const [a, x0, y0] = path[k], [b, x1, y1] = path[k + 1], f = b > a ? (t - a) / (b - a) : 1;
    return [x0 + f * (x1 - x0), y0 + f * (y1 - y0), k];
  };
  const at = (t, out = new Float64Array(2 * N)) => { for (let i = 0; i < N; i++) [out[2 * i], out[2 * i + 1]] = place(i, t); return out; };
  /** The way of ball i from one moment to another, as points. */
  const way = (i, from, to) => { const a = place(i, from), b = place(i, to); return [a, ...paths[i].slice(a[2] + 1, b[2] + 1).map(([, x, y]) => [x, y]), b]; };

  /** How evenly each kind is spread over a grid of cells, from 0 to 1: −Σ p ln p over the most it can be. A ball counts in the
   *  four cells about it, more in the nearer ones, so that the curve does not jump when it crosses a line. */
  const spots = new Float64Array(2 * N), entropy = [0, 1].map((kind) => Float64Array.from({ length: S + 1 }, (_, s) => {
    const [w, h] = CELLS, p = new Float64Array(w * h), cell = (v, half, cells) => Math.min(cells - 1.000001, Math.max(0, ((v + half) / (2 * half)) * cells - 0.5));
    at((s * T) / S, spots);
    for (let i = 2 * n * kind, e = i + 2 * n; i < e; i += 2) {
      const u = cell(spots[i], HALF[0], w), v = cell(spots[i + 1], HALF[1], h), a = u | 0, b = v | 0, k = b * w + a, f = u - a, g = v - b;
      p[k] += (1 - f) * (1 - g); p[k + 1] += f * (1 - g); p[k + w] += (1 - f) * g; p[k + w + 1] += f * g;
    }
    return -p.reduce((sum, q) => (q ? sum + (q / n) * Math.log(q / n) : sum), 0) / Math.log(w * h);
  }));
  return { n, r, slices: S, half: HALF, paths, knocks, entropy, at, way };
}

const TAIL = 1.1, SPARK = 0.13; // seconds of a ball's way that are drawn behind it, and those before and after a knock in which its mark is seen
const NS = 'http://www.w3.org/2000/svg', HOLD = 1.1, FADE = 0.25; // seconds the film stands at its end, and those of them in which it goes out
const make = (tag, name, attrs = {}, ...kids) => { const e = tag === 'svg' || name === null ? document.createElementNS(NS, tag) : document.createElement(tag); if (name) e.setAttribute('class', name); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };

/** The figure: the box, and under it the entropy of both kinds, to be scrubbed. It plays when it is seen, unless the reader wants
 *  no motion; then it waits to be asked. */
export function particles() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, listeners = new Set(), state = { dir: 1, nudged: false };
  const canvas = make('canvas', '', { role: 'img', 'aria-label': 'Ten red and ten blue balls bounce off each other in one box: a red triangle scatters, and the blue balls come together to one' });
  const box = make('div', 'grains-box', {}, canvas), rule = make('div', 'chart grains-chart'), el = make('div', 'grains', {}, box, rule), pen = canvas.getContext('2d');
  const beat = createBeat();
  let films = {}, film = null, now = calm ? 0.3 * T : 0, wants = !calm, seen = false, raf = 0, hold = 0, dim = 1, colours = [], spots = null, chart = null;
  const tell = (kind) => { for (const f of listeners) f(kind, api); };
  const solved = () => (film = films[state.nudged] ??= solveParticles({ nudged: state.nudged }));

  function draw() {
    if (!canvas.width) return;
    const { n, r, at, way, knocks } = solved(), k = canvas.width / (2 * HALF[0]), px = (x) => (x + HALF[0]) * k, py = (y) => (HALF[1] - y) * k;
    spots = at(now, spots ?? undefined);
    pen.clearRect(0, 0, canvas.width, canvas.height); pen.lineJoin = pen.lineCap = 'round';
    for (const kind of [0, 1]) { // the ways they came: straight, but for the knocks
      pen.globalAlpha = 0.3 * dim; pen.strokeStyle = colours[kind]; pen.lineWidth = 0.22 * r * k; pen.beginPath();
      for (let i = n * kind; i < n * (kind + 1); i++) (state.dir > 0 ? way(i, Math.max(0, now - TAIL), now) : way(i, now, Math.min(T, now + TAIL))).forEach(([x, y], q) => pen[q ? 'lineTo' : 'moveTo'](px(x), py(y)));
      pen.stroke();
    }
    pen.globalAlpha = dim;
    for (const kind of [0, 1]) {
      pen.fillStyle = colours[kind]; pen.beginPath();
      for (let i = 2 * n * kind, e = i + 2 * n; i < e; i += 2) { const a = px(spots[i]), b = py(spots[i + 1]); pen.moveTo(a + r * k, b); pen.arc(a, b, r * k, 0, 2 * Math.PI); }
      pen.fill();
    }
    pen.strokeStyle = colours[2]; pen.lineWidth = 0.09 * r * k;
    for (const [t, x, y] of knocks) { // as long before a knock as after it, for the film runs both ways
      const f = Math.abs(now - t) / SPARK; if (f >= 1) continue;
      pen.globalAlpha = dim * (1 - f); pen.beginPath(); pen.arc(px(x), py(y), r * k * (0.35 + 0.5 * f), 0, 2 * Math.PI); pen.stroke();
    }
    pen.globalAlpha = 1;
    chart?.mark();
  }

  /** The curves, drawn again when the width changes, so that the text keeps its size. */
  function plot(w) {
    const { entropy, slices } = solved(), h = 132, L = 1, R = w - 1, top = 30, low = h - 8, base = 0.4;
    const x = (t) => L + ((R - L) * t) / T, y = (v) => low - ((low - top) * (v - base)) / (1 - base), say = (v) => v.toFixed(2);
    const words = (a, b, name, at, ...said) => make('text', null, { x: a, y: b, class: name, 'text-anchor': at }, ...said);
    const line = (name, a, b, c, d) => make('line', null, { class: name, x1: a, y1: b, x2: c, y2: d });
    const curve = (kind) => make('path', null, { class: `data grains-${kind ? 'b' : 'f'}`, d: `M${Array.from(entropy[kind], (v, s) => `${x((s * T) / slices).toFixed(1)},${y(v).toFixed(1)}`).join('L')}` });
    const dots = [0, 1].map((kind) => make('circle', null, { r: 5.5, class: `ring grains-dot-${kind ? 'b' : 'f'}` })), hair = line('hair', 0, top, 0, low);
    const label = `Entropy over the film, as a part of the most it can be: of ▶ from ${say(entropy[0][0])} up to ${say(entropy[0][slices])}, of ◀ from ${say(entropy[1][0])} to ${say(entropy[1][slices])}`;
    rule.replaceChildren(make('svg', '', { role: 'img', 'aria-label': label, viewBox: `0 0 ${w} ${h}`, height: h },
      words(L, 12, 'name', 'start', 'Entropy ', make('tspan', null, { class: 'quiet plain' }, 'how evenly a colour is spread')), words(R, 12, 'quiet', 'end', '1 = perfectly'),
      line('grid', L, top, R, top), line('axis', L, low, R, low), words(R, low - 5, 'quiet', 'end', '0.4'), hair, curve(0), curve(1), ...dots,
      words(x(0.62), y(0.48), 'name grains-says-f', 'start', '▶\uFE0E starts tidy'), words(x(T - 0.62), y(0.48), 'name grains-says-b', 'end', state.nudged ? 'should end tidy ◀\uFE0E' : 'ends tidy ◀\uFE0E')));
    chart = { mark() {
      const f = (now / T) * slices, s = Math.min(slices - 1, f | 0);
      hair.setAttribute('x1', x(now)); hair.setAttribute('x2', x(now));
      dots.forEach((dot, kind) => { const e = entropy[kind]; dot.setAttribute('cx', x(now)); dot.setAttribute('cy', y(e[s] + (f - s) * (e[s + 1] - e[s]))); });
    } };
  }

  function tick(t) {
    raf = 0;
    const s = Math.min(beat.next(t), 50) / 1000;
    if (!s) { raf = requestAnimationFrame(tick); return; }
    if (hold > 0) { hold -= s; dim = Math.min(1, Math.max(0, hold / FADE)); if (hold <= 0) now = state.dir > 0 ? 0 : T; } else {
      now += s * state.dir; dim = Math.min(1, dim + s / FADE);
      if (now <= 0 || now >= T) { now = now <= 0 ? 0 : T; hold = HOLD; }
    }
    draw(); tell('time'); run();
  }
  function run() { if (!raf && wants && seen) raf = requestAnimationFrame(tick); else if (!wants || !seen) { cancelAnimationFrame(raf); raf = 0; beat.rest(); } }
  const look = () => { hold = 0; dim = 1; if (film) draw(); };

  const api = {
    el, state,
    get now() { return now; }, get playing() { return wants; }, get film() { return solved(); },
    set(patch) { const was = state.nudged; Object.assign(state, patch); if (was !== state.nudged && wide) { solved(); plot(wide); } look(); tell('state'); },
    /** Move one ball a hair at the start, or put it back, and show from the start what comes of it. */
    nudge(on) { api.set({ nudged: on, dir: 1 }); api.seek(0); if (!calm) api.play(); },
    play() { wants = true; beat.rest(); if (now === (state.dir > 0 ? T : 0)) now = T - now; look(); run(); tell('play'); },
    pause() { wants = false; look(); run(); tell('play'); },
    goOn() { wants = true; beat.rest(); look(); run(); tell('play'); }, // a hand that held the film lets go: at its end it stands and fades, as when it came there by itself
    seek(t) { now = Math.min(T, Math.max(0, t)); look(); tell('time'); },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
  };
  box.addEventListener('click', () => (wants ? api.pause() : api.play()));
  scrubOn(rule, api, true);

  const paint = () => { const css = getComputedStyle(el); colours = [css.getPropertyValue('--f').trim() || '#c22f24', css.getPropertyValue('--b').trim() || '#1f63c4', css.getPropertyValue('--ink').trim() || '#111214']; };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { paint(); if (film) draw(); });
  let wide = 0;
  const fit = () => { // nothing is solved before the figure is near
    if (!near || !box.clientWidth) return;
    const w = Math.round(box.clientWidth * devicePixelRatio), h = Math.round((w * HALF[1]) / HALF[0]);
    if (canvas.width === w && wide === rule.clientWidth) return;
    paint(); canvas.width = w; canvas.height = h; wide = rule.clientWidth; plot(wide); draw();
  };
  let near = false;
  new ResizeObserver(fit).observe(el); addEventListener('resize', fit); // the second for a page that is only zoomed
  new IntersectionObserver(([e], self) => { if (e.isIntersecting) { near = true; fit(); self.disconnect(); } }, { rootMargin: '400px' }).observe(el);
  new IntersectionObserver((all) => { seen = all.at(-1).isIntersecting; run(); }).observe(el); // the discs, or their curves alone
  return api;
}
