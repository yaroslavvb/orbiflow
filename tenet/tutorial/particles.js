// particles.js — hard discs of two kinds in one box. The forward ones (▶) stand in a tidy triangle at the start of the film,
// the backward ones (◀) at its end, and that is the only difference between them.
//
// Every disc has a wind of its own, a smooth random one, and in a time of its own that begins where its kind is tidy: the
// film's time for ▶, the film's time turned round for ◀. The path the wind alone would give it runs through other discs.
// So all paths are bent, and hardly more than they must, until no two discs overlap at any moment, whatever their colour. This is
// done for the whole film at once and not from its start to its end: marched one kind beside the last film of the other,
// as the fluid is, hard discs never settle, for which side two of them pass each other on flips from one round to the next.
// It also favours no one. A disc gives way a little before it is reached and a little after, and both kinds do so alike.
//
// A push too small to see makes another film a second later. So the film is made with + − × ÷ and √ alone, which every
// browser rounds alike: a sine or a power may differ in its last digit, and then so would the film.
//
// solveParticles() has no DOM and no clock; particles() is the figure, a source for the deck (../stage/controls.js).
import { createBeat } from '../stage/beat.js';
import { scrubOn } from '../stage/controls.js';
import { T } from '../stage/model.js';

const HALF = [1, 0.575], CELLS = [8, 5], Q = Math.sqrt(3) / 2;
/** A wind's speed along each axis, the seconds in which it forgets where it blew, and those in which it gets up. */
const WIND = 0.36, FORGETS = 0.8, RISES = 1;
/** The last seconds in which the winds part round the place where the other kind is about to stand packed. */
const PARTS = 1.2;
/** How near two centres may come, in diameters, and a centre to a wall, in radii: a little more than one, for a picture may fall between
 *  two slices, where the curve through them swings out a little. */
const ROOM = 1.1, LEAST = 1.08, WALL = 1.2;

const clamp = (v, h) => (v > h ? h : v < -h ? -h : v), smooth = (g) => (g <= 0 ? 0 : g * g * (3 - 2 * g));
/** Numbers about 0, spread by 1 and nearly normal: eight throws added up (mulberry32). */
function dice(seed) {
  const u = () => { seed = (seed + 0x6d2b79f5) | 0; let z = Math.imul(seed ^ (seed >>> 15), 1 | seed); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
  return () => (u() + u() + u() + u() + u() + u() + u() + u() - 4) * Math.sqrt(1.5);
}

/** The film of two times `n` discs. `x` holds x and y of the forward ones and then of the backward ones, slice after slice;
 *  `alone` the same for the paths of the winds. `seeds` are the winds of ▶ and of ◀. */
export function solveParticles({ rows = 12, r = 0.03, slices: S = 120, rounds = 40, seeds = [10, 110] } = {}) {
  const n = (rows * (rows + 1)) / 2, N = 2 * n, M = 2 * N, dt = T / S, hx = HALF[0] - WALL * r, hy = HALF[1] - WALL * r, pitch = 2.22 * r;
  const tidy = new Float64Array(N), inner = ((rows - 1) * pitch) / (2 * Math.sqrt(3)), mid = -0.84 + inner; // the circle inside the triangle, and its centre
  for (let c = 0, k = 0; c < rows; c++) for (let j = 0; j < rows - c; j++) { tidy[k++] = -0.84 + c * pitch * Q; tidy[k++] = (j - (rows - c - 1) / 2) * pitch; }

  // the paths the winds give, each kind in its own time and seen so that its triangle is on the left and points right
  const alone = new Float64Array(M * (S + 1));
  const keep = 1 - dt / FORGETS, fresh = Math.sqrt(1 - keep * keep), ease = Math.min(1, dt / (0.3 * FORGETS));
  for (const kind of [0, 1]) {
    const roll = dice(seeds[kind]), z = tidy.slice(), way = new Float64Array(N).fill(1), rough = z.map(roll), wind = rough.slice();
    for (let s = 0, was = 0; s <= S; s++) {
      if (s) for (let i = 0; i < N; i++) {
        const h = i & 1 ? hy : hx;
        rough[i] = keep * rough[i] + fresh * roll(); wind[i] += (rough[i] - wind[i]) * ease;
        z[i] += way[i] * wind[i] * WIND * dt * Math.min(1, (s * dt) / RISES);
        if (Math.abs(z[i]) > h) { z[i] = Math.sign(z[i]) * 2 * h - z[i]; way[i] = -way[i]; } // a wall turns it round
      }
      // a triangle swells from the middle of the other's place and takes everyone there along: nobody is left inside the packed one
      const g = smooth(1 - ((S - s) * dt) / PARTS), wide = (inner + 2 * r * ROOM) * g;
      if (g) for (let i = 0; i < N; i += 2) {
        const a = -z[i] - mid, b = z[i + 1], far = Math.max(-a, a / 2 + b * Q, a / 2 - b * Q) + 1e-6, f = Math.max(wide * g, Math.sqrt(far * far + wide * wide - was * was)) / far;
        z[i] = clamp(-mid - a * f, hx); z[i + 1] = clamp(b * f, hy);
      }
      was = wide;
      const o = M * (kind ? S - s : s) + kind * N;
      for (let i = 0; i < N; i++) alone[o + i] = kind && !(i & 1) ? -z[i] : z[i];
    }
  }

  // who may touch whom between a slice and the next
  const x = alone.slice(), half = new Float64Array(M), from = new Int32Array(S + 1);
  let near = new Int16Array(1 << 17);
  const look = () => {
    const reach = 2 * r * ROOM + 0.045;
    let k = 0;
    for (let s = 0; s < S; s++) {
      for (let i = 0, o = M * s; i < M; i++, o++) half[i] = (x[o] + x[o + M]) / 2;
      for (let i = 0; i < M; i += 2) for (let j = i + 2, a = half[i], b = half[i + 1]; j < M; j += 2) {
        const dx = a - half[j];
        if (dx > reach || dx < -reach) continue;
        const dy = b - half[j + 1];
        if (dx * dx + dy * dy < reach * reach) { if (k === near.length) { const more = new Int16Array(2 * k); more.set(near); near = more; } near[k++] = i; near[k++] = j; }
      }
      from[s + 1] = k;
    }
  };
  /** Push apart who comes nearer than `least`, each by half; who stands in a packed triangle stays. Two discs that change places
   *  from one slice to the next are clear of each other at both, so what counts is the nearest they come on the way. One round
   *  goes through the film from its start and the next from its end, for who is parted first is moved a little less. */
  const part = (least, turn) => {
    let most = 0;
    for (let z = 0; z < S; z++) for (let s = turn & 1 ? S - 1 - z : z, e = from[s], o = M * s, p = o + M; e < from[s + 1]; e += 2) {
      const i = near[e], j = near[e + 1], ax = x[o + i] - x[o + j], ay = x[o + i + 1] - x[o + j + 1], vx = x[p + i] - x[p + j] - ax, vy = x[p + i + 1] - x[p + j + 1] - ay, vv = vx * vx + vy * vy;
      const l = vv > 1e-14 ? Math.min(1, Math.max(0, -(ax * vx + ay * vy) / vv)) : 0, cx = ax + l * vx, cy = ay + l * vy, dd = cx * cx + cy * cy;
      if (dd >= least * least) continue;
      const d = Math.sqrt(dd), v = Math.sqrt(vv) || 1, nx = d > 1e-6 ? cx / d : -vy / v, ny = d > 1e-6 ? cy / d : vx / v;
      const ai = s || i >= N ? 1 - l : 0, aj = s || j >= N ? 1 - l : 0, bi = s < S - 1 || i < N ? l : 0, bj = s < S - 1 || j < N ? l : 0, sum = (1 - l) * (ai + aj) + l * (bi + bj);
      if (sum < 1e-9) continue;
      const q = (least - d) / sum, qx = q * nx, qy = q * ny;
      x[o + i] += ai * qx; x[o + i + 1] += ai * qy; x[o + j] -= aj * qx; x[o + j + 1] -= aj * qy;
      x[p + i] += bi * qx; x[p + i + 1] += bi * qy; x[p + j] -= bj * qx; x[p + j + 1] -= bj * qy;
      if (least - d > most) most = least - d;
    }
    for (let i = 0; i < x.length; i += 2) { x[i] = clamp(x[i], hx); x[i + 1] = clamp(x[i + 1], hy); }
    return most;
  };

  // Bend: push apart, then let every path be stiff, in turns; what the one undoes of the other is carried to the next round
  // (ADMM). The discs grow from points to their size, so two of them pass on the side on which their winds had them pass.
  const bent = new Float64Array(x.length), owed = new Float64Array(x.length), c = new Float64Array(S + 1), inv = new Float64Array(S + 1), grown = 0.6 * rounds;
  for (let w = 0, k = 0.005 / (dt * dt); w < rounds; w++) {
    for (let i = 0; i < x.length; i++) x[i] = alone[i] + bent[i] + owed[i];
    if (w % 8 === 0) look();
    part(2 * r * ROOM * Math.min(1, (w + 1) / grown), w);
    for (let i = 0; i < x.length; i++) { const z = x[i] - alone[i]; owed[i] += bent[i] - z; bent[i] = z - owed[i]; }
    // stiff at first, and hardly at the end: (1 − k ∂²) bent = what the pushes ask, nothing at the tidy end and free at the other
    if (w > grown) k *= 0.8;
    for (let s = 1; s <= S; s++) { inv[s] = 1 / (1 + (s < S ? 2 : 1) * k + k * c[s - 1]); c[s] = -k * inv[s]; }
    for (const kind of [0, 1]) {
      const at = (s) => M * (kind ? S - s : s) + kind * N, back = kind ? M : -M;
      bent.fill(0, at(0), at(0) + N);
      for (let s = 1; s <= S; s++) for (let i = at(s), e = i + N; i < e; i++) bent[i] = (bent[i] + k * bent[i + back]) * inv[s];
      for (let s = S - 1; s; s--) for (let i = at(s), e = i + N, q = c[s]; i < e; i++) bent[i] -= q * bent[i - back];
    }
  }
  for (let i = 0; i < x.length; i++) x[i] = alone[i] + bent[i];
  look();
  for (let w = 0; w < 80 && part(2 * r * LEAST, w) > 0.02 * r; w++);

  /** How evenly each kind is spread over a grid of cells, from 0 to 1: −Σ p ln p over the most it can be. A disc counts in the
   *  four cells about it, more in the nearer ones, so that the curve does not jump when it crosses a line. */
  const entropy = [0, 1].map((kind) => Float64Array.from({ length: S + 1 }, (_, s) => {
    const [w, h] = CELLS, p = new Float64Array(w * h), place = (v, half, cells) => Math.min(cells - 1.000001, Math.max(0, ((v + half) / (2 * half)) * cells - 0.5));
    for (let i = M * s + kind * N, e = i + N; i < e; i += 2) {
      const u = place(x[i], HALF[0], w), v = place(x[i + 1], HALF[1], h), a = u | 0, b = v | 0, k = b * w + a, f = u - a, g = v - b;
      p[k] += (1 - f) * (1 - g); p[k + 1] += f * (1 - g); p[k + w] += (1 - f) * g; p[k + w + 1] += f * g;
    }
    return -p.reduce((sum, q) => (q ? sum + (q / n) * Math.log(q / n) : sum), 0) / Math.log(w * h);
  }));

  /** Where all are at a moment of the film, on a smooth curve through the slices. */
  const at = (t, out = new Float64Array(M)) => {
    const f = Math.min(S, Math.max(0, t / dt)), s = Math.min(S - 1, f | 0), q = f - s, o = M * s, a = s ? o - M : o, d = Math.min(S, s + 2) * M;
    for (let i = 0; i < M; i++) {
      const A = x[a + i], B = x[o + i], C = x[o + M + i], D = x[d + i];
      out[i] = B + (q / 2) * (C - A + q * (2 * A - 5 * B + 4 * C - D + q * (3 * (B - C) + D - A)));
    }
    return out;
  };
  return { n, r, slices: S, half: HALF, x, alone, entropy, at };
}

const NS = 'http://www.w3.org/2000/svg', HOLD = 1.1, FADE = 0.25; // seconds the film stands at its end, and those of them in which it goes out
const make = (tag, name, attrs = {}, ...kids) => { const e = tag === 'svg' || name === null ? document.createElementNS(NS, tag) : document.createElement(tag); if (name) e.setAttribute('class', name); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };

/** The figure: the box, and under it the entropy of both kinds, to be scrubbed. It plays when it is seen, unless the reader wants
 *  no motion; then it waits to be asked. */
export function particles() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, listeners = new Set(), state = { dir: 1 };
  const canvas = make('canvas', '', { role: 'img', 'aria-label': 'Red and blue discs in one box make way for each other: while a red triangle dissolves, a blue one assembles' });
  const box = make('div', 'grains-box', {}, canvas), rule = make('div', 'chart grains-chart'), el = make('div', 'grains', {}, box, rule), pen = canvas.getContext('2d');
  const beat = createBeat();
  let film = null, now = calm ? 0.3 * T : 0, wants = !calm, seen = false, raf = 0, hold = 0, dim = 1, colours = [], spots = null, chart = null;
  const tell = (kind) => { for (const f of listeners) f(kind, api); };
  const solved = () => (film ??= solveParticles());

  function draw() {
    if (!canvas.width) return;
    const { n, r, at } = solved(), k = canvas.width / (2 * HALF[0]);
    spots = at(now, spots ?? undefined);
    pen.clearRect(0, 0, canvas.width, canvas.height); pen.globalAlpha = dim;
    for (const kind of [0, 1]) {
      pen.fillStyle = colours[kind]; pen.beginPath();
      for (let i = 2 * n * kind, e = i + 2 * n; i < e; i += 2) { const a = (spots[i] + HALF[0]) * k, b = (HALF[1] - spots[i + 1]) * k; pen.moveTo(a + r * k, b); pen.arc(a, b, r * k, 0, 2 * Math.PI); }
      pen.fill();
    }
    pen.globalAlpha = 1;
    chart?.mark();
  }

  /** The curves, drawn again when the width changes, so that the text keeps its size. */
  function plot(w) {
    const { entropy, slices } = solved(), h = 132, L = 1, R = w - 1, top = 30, low = h - 8, base = 0.5;
    const x = (t) => L + ((R - L) * t) / T, y = (v) => low - ((low - top) * (v - base)) / (1 - base), say = (v) => v.toFixed(2);
    const words = (a, b, name, at, ...said) => make('text', null, { x: a, y: b, class: name, 'text-anchor': at }, ...said);
    const line = (name, a, b, c, d) => make('line', null, { class: name, x1: a, y1: b, x2: c, y2: d });
    const curve = (kind) => make('path', null, { class: `data grains-${kind ? 'b' : 'f'}`, d: `M${Array.from(entropy[kind], (v, s) => `${x((s * T) / slices).toFixed(1)},${y(v).toFixed(1)}`).join('L')}` });
    const dots = [0, 1].map((kind) => make('circle', null, { r: 5.5, class: `ring grains-dot-${kind ? 'b' : 'f'}` })), hair = line('hair', 0, top, 0, low);
    const label = `Entropy over the film, as a part of the most it can be: of ▶ from ${say(entropy[0][0])} up to ${say(entropy[0][slices])}, of ◀ from ${say(entropy[1][0])} down to ${say(entropy[1][slices])}`;
    rule.replaceChildren(make('svg', '', { role: 'img', 'aria-label': label, viewBox: `0 0 ${w} ${h}`, height: h },
      words(L, 12, 'name', 'start', 'Entropy ', make('tspan', null, { class: 'quiet plain' }, 'how evenly a colour is spread')), words(R, 12, 'quiet', 'end', '1 = perfectly'),
      line('grid', L, top, R, top), line('axis', L, low, R, low), words(R, low - 5, 'quiet', 'end', '0.5'), hair, curve(0), curve(1), ...dots,
      words(x(0.62), y(0.58), 'name grains-says-f', 'start', '▶\uFE0E starts tidy'), words(x(T - 0.62), y(0.58), 'name grains-says-b', 'end', 'ends tidy ◀\uFE0E')));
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
    set(patch) { Object.assign(state, patch); look(); tell('state'); },
    play() { wants = true; beat.rest(); if (now === (state.dir > 0 ? T : 0)) now = T - now; look(); run(); tell('play'); },
    pause() { wants = false; look(); run(); tell('play'); },
    goOn() { wants = true; beat.rest(); look(); run(); tell('play'); }, // a hand that held the film lets go: at its end it stands and fades, as when it came there by itself
    seek(t) { now = Math.min(T, Math.max(0, t)); look(); tell('time'); },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
  };
  box.addEventListener('click', () => (wants ? api.pause() : api.play()));
  scrubOn(rule, api, true);

  const paint = () => { const css = getComputedStyle(el); colours = [css.getPropertyValue('--f').trim() || '#c22f24', css.getPropertyValue('--b').trim() || '#1f63c4']; };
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
