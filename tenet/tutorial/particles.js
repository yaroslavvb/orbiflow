// particles.js — hard balls of two colours in one box, which only fly straight and collide (bounce.js). The red ones (▶) stand
// in a triangle at the start of the film, the blue ones (◀) at its end. Nobody leads the blue ones there: the film is run from its start
// like any other, and the starts in balls.js are among the rare ones from which it comes about. ../lab/grow.cpp found them.
//
// One start in very many does this, and the nudge shows it: with one red ball moved by a fiftieth of its radius red scatters
// as before, and not one blue ball comes to its place.
//
// solving() has no DOM and no clock; particles() is the box, a source for the deck (../stage/controls.js); grains() is the figure, with
// all that is under the box.
import { createBeat } from '../stage/beat.js';
import { deck, scrubOn } from '../stage/controls.js';
import { T } from '../stage/model.js';
import { BALLS } from './balls.js';
import { big, bouncing, num, read } from './bounce.js';

export const HALF = [1, 0.575], NUDGE = 0.02; // half the box; and how far a ball is nudged to the right, in radii
/** Where n balls of radius r stand in a triangle that points to the right, its middle at −home: in rows of 1, 2, 3 …, 2.3 radii apart. x and y of each. Blue's
 *  triangle is this one in a mirror. The places are rounded to a billionth, so that the search (../lab/grow.cpp) has the same to the last digit. */
export function triangle(n, r, home) {
  const rows = Math.round((Math.sqrt(8 * n + 1) - 1) / 2), pitch = 2.3 * r, across = (pitch * Math.sqrt(3)) / 2, on = (z) => Math.round(z * 2 ** 30) / 2 ** 30, at = [];
  for (let c = 0; c < rows; c++) for (let j = 0; j < rows - c; j++) at.push(on(-home - ((rows - 1) * across) / 2 + c * across), on((j - (rows - c - 1) / 2) * pitch));
  return at;
}

/** Works out the film from such a start (one of BALLS), or with the nudge, a little with each step, for many balls take a phone a while: at the end it returns it.
 *  `paths` has for each ball the moments at which it turns, [t, x, y], from the start to the end: between them it goes straight on. `knocks` are the
 *  meetings of two balls: [t, x, y] of the point where they touch, and which two. */
export function* solving({ n, r, home, nudge, blue, speeds }, { nudged = false, slices: S = 120 } = {}) {
  const N = 2 * n, digits = (s) => s.trim().split(/\s+/).map(read), x = [...triangle(n, r, home).map(big), ...digits(blue)], knocks = [], paths = Array.from({ length: N }, () => []);
  if (nudged) x[2 * nudge] += big(NUDGE * r);
  const turn = (t, i, x) => paths[i].push([t, x[2 * i], x[2 * i + 1]]), all = (t, x) => { for (let i = 0; i < N; i++) turn(t, i, x); };
  all(0, x.map(num));
  for (const law = bouncing({ x, v: digits(speeds), r, half: HALF, T }); ;) {
    const { done, value } = law.next();
    if (done) { all(T, value.x.map(num)); break; }
    const [t, i, j, at] = value;
    turn(t, i, at); if (j >= 0) { turn(t, j, at); knocks.push([t, (at[2 * i] + at[2 * j]) / 2, (at[2 * i + 1] + at[2 * j + 1]) / 2, i, j]); }
    yield;
  }

  /** Where ball i is at a moment, and at which of its turns it was last. */
  const place = (i, t) => {
    const path = paths[i]; let k = 0; while (k < path.length - 2 && path[k + 1][0] <= t) k++;
    const [a, x0, y0] = path[k], [b, x1, y1] = path[k + 1], f = b > a ? (t - a) / (b - a) : 1;
    return [x0 + f * (x1 - x0), y0 + f * (y1 - y0), k];
  };
  const at = (t, out = new Float64Array(2 * N)) => { for (let i = 0; i < N; i++) [out[2 * i], out[2 * i + 1]] = place(i, t); return out; };
  /** The way of ball i from one moment to another, as points. */
  const way = (i, from, to) => { const a = place(i, from), b = place(i, to); return [a, ...paths[i].slice(a[2] + 1, b[2] + 1).map(([, x, y]) => [x, y]), b]; };

  /** How evenly each kind is spread over a grid of cells, about one for two balls, from 0 to 1: −Σ p ln p over the most it can be. A ball
   *  counts in the four cells about it, more in the nearer ones, so that the curve does not jump when it crosses a line. */
  const w = 2 + Math.round(0.7 * Math.sqrt(n)), h = Math.round(w * HALF[1]), spots = new Float64Array(2 * N), entropy = [0, 1].map(() => new Float64Array(S + 1)), cell = (v, half, cells) => Math.min(cells - 1.000001, Math.max(0, ((v + half) / (2 * half)) * cells - 0.5));
  for (let s = 0; s <= S; s++) {
    at((s * T) / S, spots);
    for (const kind of [0, 1]) {
      const p = new Float64Array(w * h);
      for (let i = 2 * n * kind, e = i + 2 * n; i < e; i += 2) {
        const u = cell(spots[i], HALF[0], w), v = cell(spots[i + 1], HALF[1], h), a = u | 0, b = v | 0, k = b * w + a, f = u - a, g = v - b;
        p[k] += (1 - f) * (1 - g); p[k + 1] += f * (1 - g); p[k + w] += (1 - f) * g; p[k + w + 1] += f * g;
      }
      entropy[kind][s] = -p.reduce((sum, q) => (q ? sum + (q / n) * Math.log(q / n) : sum), 0) / Math.log(w * h);
    }
    yield;
  }
  return { n, r, slices: S, half: HALF, paths, knocks, mixed: knocks.filter(([, , , i, j]) => i < n !== j < n), entropy, at, way };
}
/** The same in one go. */
export function solveParticles(balls, how) { for (const work = solving(balls, how); ;) { const { done, value } = work.next(); if (done) return value; } }

const SPARK = 0.13, HOLD = 1.1, FADE = 0.25, SLICE = 10; // seconds before and after a knock in which its mark is seen; those the film stands at its end, and those of them in which it goes out; and milliseconds of work between two pictures
const NS = 'http://www.w3.org/2000/svg';
const make = (tag, name, attrs = {}, ...kids) => { const e = tag === 'svg' || name === null ? document.createElementNS(NS, tag) : document.createElement(tag); if (name) e.setAttribute('class', name); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };

/** The box, and under it the entropy of both kinds, to be scrubbed. It plays when it is seen, unless the reader wants no motion; then
 *  it waits to be asked. `size` says which of BALLS it shows. */
export function particles(size = 1) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, listeners = new Set(), state = { dir: 1, nudged: false, size };
  const canvas = make('canvas', '', { role: 'img' }), box = make('div', 'grains-box', {}, canvas), rule = make('div', 'chart grains-chart'), el = make('div', 'grains', {}, box, rule), pen = canvas.getContext('2d');
  const beat = createBeat(), films = {};
  let film = null, busy = 0, now = calm ? 0.3 * T : 0, wants = !calm, seen = false, near = false, raf = 0, hold = 0, dim = 1, colours = [], spots = null, chart = null, wide = 0;
  const tell = (kind) => { for (const f of listeners) f(kind, api); };

  /** The film that is asked for: at once if there was time for it before, and else bit by bit, so that the page stays at hand. Until it is there the balls stand as they start, and nothing is said of another film. */
  function want() {
    const key = `${state.size}${state.nudged}`, balls = BALLS[state.size]; cancelAnimationFrame(busy); film = films[key] ?? null; spots = null;
    canvas.setAttribute('aria-label', `${balls.n} red and ${balls.n} blue balls bounce off each other in one box: a red triangle scatters, and the blue balls ${state.nudged ? 'miss their places in one' : 'come together to one'}`);
    if (film) { ready(); return; }
    chart = null; rule.replaceChildren();
    if (!near) return;
    const work = solving(balls, { nudged: state.nudged });
    busy = requestAnimationFrame(function go() {
      for (const until = performance.now() + SLICE; performance.now() < until;) { const { done, value } = work.next(); if (done) { film = films[key] = value; ready(); return; } }
      busy = requestAnimationFrame(go);
    });
  }
  function ready() { if (wide) plot(wide); draw(); tell('film'); run(); }

  function draw() {
    if (!canvas.width) return;
    const { n, r } = BALLS[state.size], k = canvas.width / (2 * HALF[0]), px = (x) => (x + HALF[0]) * k, py = (y) => (HALF[1] - y) * k, tail = 3.5 / Math.sqrt(n); // seconds of a ball's way that are drawn behind it: many balls leave less room for it
    pen.clearRect(0, 0, canvas.width, canvas.height); pen.lineJoin = pen.lineCap = 'round';
    if (film) spots = film.at(now, spots ?? undefined); else { spots ??= Float64Array.from([...triangle(n, r, BALLS[state.size].home), ...BALLS[state.size].blue.trim().split(/\s+/)]); }
    if (film) for (const kind of [0, 1]) { // the ways they came: straight, but for the knocks
      pen.globalAlpha = 0.3 * dim; pen.strokeStyle = colours[kind]; pen.lineWidth = 0.22 * r * k; pen.beginPath();
      for (let i = n * kind; i < n * (kind + 1); i++) (state.dir > 0 ? film.way(i, Math.max(0, now - tail), now) : film.way(i, now, Math.min(T, now + tail))).forEach(([x, y], q) => pen[q ? 'lineTo' : 'moveTo'](px(x), py(y)));
      pen.stroke();
    }
    pen.globalAlpha = dim;
    for (const kind of [0, 1]) {
      pen.fillStyle = colours[kind]; pen.beginPath();
      for (let i = 2 * n * kind, e = i + 2 * n; i < e; i += 2) { const a = px(spots[i]), b = py(spots[i + 1]); pen.moveTo(a + r * k, b); pen.arc(a, b, r * k, 0, 2 * Math.PI); }
      pen.fill();
    }
    pen.strokeStyle = colours[2];
    for (const [t, x, y, i, j] of film?.knocks ?? []) { // as long before a knock as after it, for the film runs both ways; a wider ring where the colours meet
      const f = Math.abs(now - t) / SPARK; if (f >= 1) continue;
      const wide = i < n !== j < n ? 0.036 + 0.8 * r : r; pen.lineWidth = Math.max(0.09 * wide * k, 0.9 * devicePixelRatio); pen.globalAlpha = dim * (1 - f); pen.beginPath(); pen.arc(px(x), py(y), wide * k * (0.35 + 0.5 * f), 0, 2 * Math.PI); pen.stroke();
    }
    pen.globalAlpha = 1;
    if (film) chart?.mark();
  }

  /** The curves, drawn again when the width changes, so that the text keeps its size. */
  function plot(w) {
    const { entropy, slices } = film, h = 132, L = 1, R = w - 1, top = 30, low = h - 8, base = 0.2;
    const x = (t) => L + ((R - L) * t) / T, y = (v) => low - ((low - top) * (v - base)) / (1 - base), say = (v) => v.toFixed(2);
    const words = (a, b, name, at, ...said) => make('text', null, { x: a, y: b, class: name, 'text-anchor': at }, ...said);
    const line = (name, a, b, c, d) => make('line', null, { class: name, x1: a, y1: b, x2: c, y2: d });
    const curve = (kind) => make('path', null, { class: `data grains-${kind ? 'b' : 'f'}`, d: `M${Array.from(entropy[kind], (v, s) => `${x((s * T) / slices).toFixed(1)},${y(v).toFixed(1)}`).join('L')}` });
    const dots = [0, 1].map((kind) => make('circle', null, { r: 5.5, class: `ring grains-dot-${kind ? 'b' : 'f'}` })), hair = line('hair', 0, top, 0, low);
    const label = `Entropy over the film, as a part of the most it can be: of ▶ from ${say(entropy[0][0])} up to ${say(entropy[0][slices])}, of ◀ from ${say(entropy[1][0])} to ${say(entropy[1][slices])}`;
    rule.replaceChildren(make('svg', '', { role: 'img', 'aria-label': label, viewBox: `0 0 ${w} ${h}`, height: h },
      words(L, 12, 'name', 'start', 'Entropy ', make('tspan', null, { class: 'quiet plain' }, 'how evenly a colour is spread')), words(R, 12, 'quiet', 'end', '1 = perfectly'),
      line('grid', L, top, R, top), line('axis', L, low, R, low), words(R, low - 5, 'quiet', 'end', '0.2'), hair, curve(0), curve(1), ...dots,
      words(x(0.62), y(0.33), 'name grains-says-f', 'start', '▶\uFE0E starts tidy'), words(x(T - 0.62), y(0.33), 'name grains-says-b', 'end', state.nudged ? 'should end tidy ◀\uFE0E' : 'ends tidy ◀\uFE0E')));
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
  function run() { const go = wants && seen && film; if (!raf && go) raf = requestAnimationFrame(tick); else if (!go) { cancelAnimationFrame(raf); raf = 0; beat.rest(); } }
  const look = () => { hold = 0; dim = 1; if (colours.length) draw(); };

  const api = {
    el, state,
    get now() { return now; }, get playing() { return wants; }, get film() { return film; },
    set(patch) { const { nudged, size } = state; Object.assign(state, patch); if (nudged !== state.nudged || size !== state.size) want(); look(); tell('state'); },
    /** Another film, from its start: with one ball moved a hair, or not; or with more balls or fewer. */
    show(patch) { api.set({ ...patch, dir: 1 }); api.seek(0); if (!calm) api.play(); },
    play() { wants = true; beat.rest(); if (now === (state.dir > 0 ? T : 0)) now = T - now; look(); run(); tell('play'); },
    pause() { wants = false; look(); run(); tell('play'); },
    goOn() { wants = true; beat.rest(); look(); run(); tell('play'); }, // a hand that held the film lets go: at its end it stands and fades, as when it came there by itself
    seek(t) { now = Math.min(T, Math.max(0, t)); look(); tell('time'); },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
  };
  box.addEventListener('click', () => (wants ? api.pause() : api.play()));
  scrubOn(rule, api, true);

  const paint = () => { const css = getComputedStyle(el); colours = [css.getPropertyValue('--f').trim() || '#c22f24', css.getPropertyValue('--b').trim() || '#1f63c4', css.getPropertyValue('--ink').trim() || '#111214']; };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (near) { paint(); draw(); } });
  const fit = () => { // nothing is worked out before the figure is near
    if (!near || !box.clientWidth) return;
    const w = Math.round(box.clientWidth * devicePixelRatio), h = Math.round((w * HALF[1]) / HALF[0]);
    if (canvas.width === w && wide === rule.clientWidth) return;
    paint(); canvas.width = w; canvas.height = h; wide = rule.clientWidth; if (film) plot(wide); draw();
  };
  new ResizeObserver(fit).observe(el); addEventListener('resize', fit); // the second for a page that is only zoomed
  want(); // it says at once what it is
  new IntersectionObserver((all, self) => { if (all.some((e) => e.isIntersecting)) { near = true; fit(); want(); self.disconnect(); } }, { rootMargin: '400px' }).observe(el);
  new IntersectionObserver((all) => { seen = all.at(-1).isIntersecting; run(); }).observe(el); // the discs, or their curves alone
  return api;
}

/** The figure: the box, its deck, a key that nudges one ball, and a row of its sizes, which also counts the knocks. */
export function grains(size) {
  const fig = particles(size), nudge = make('button', 'chip', { type: 'button' }, 'Nudge one ball'), count = make('span', 'choicelaw');
  const sizes = BALLS.map(({ n }, size) => { const b = make('button', 'chip', { type: 'button' }, `${2 * n}`); b.onclick = () => fig.show({ size }); return b; });
  const show = () => {
    nudge.setAttribute('aria-pressed', fig.state.nudged); sizes.forEach((b, size) => b.setAttribute('aria-pressed', size === fig.state.size));
    count.textContent = fig.film ? `${fig.film.knocks.length.toLocaleString('en')} knocks, ${fig.film.mixed.length} of them between red and blue` : 'counting the knocks …';
  };
  nudge.onclick = () => fig.show({ nudged: !fig.state.nudged }); fig.on((kind) => { if (kind === 'state' || kind === 'film') show(); }); show();
  return make('div', '', {}, fig.el, make('div', 'fig-under', {}, deck(fig), nudge, make('div', 'choice', { role: 'group', 'aria-label': 'Balls' }, make('span', 'choicename', { 'aria-hidden': 'true' }, 'Balls'), make('div', 'chips', {}, ...sizes), count)));
}
