// The tutorial's fluid keeps what the page says of it. node --test docs/reports/one-fluid/code/test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStrip, windAt } from '../engine.js';
import { solved, filmOf, anatomyOf, backwardOf } from '../solve.js';
import { createDesk } from '../desk.js';
import { filmFor, letGo, layerOf, flowAt } from '../films.js';
import { small, thick, three, jetOf, FRICTION, GRID } from '../scenes.js';

const strip = createStrip(GRID), { F, nx, ny, U, size } = strip, most = (a) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
const wild = () => { const f = F(); for (let i = 0; i < size; i++) f[i] = rnd(); for (let i = 0; i < nx; i++) f[U + i] = f[U + nx * ny + i] = 0; return f; };
const parting = (f) => most(strip.parting(f, new Float64Array(nx * ny)));

test('the pressure leaves no cell with more going in than out, and asks for nothing more', () => {
  const f = wild(); assert.ok(parting(f) > 1); strip.press(f); assert.ok(parting(f) < 1e-6);
  const g = strip.press(f.slice()); assert.ok(Math.sqrt(strip.apart2(f, g) / strip.norm2(f)) < 1e-6);
});
test('a flow in the mirror, turned round: twice is the flow itself, and it squeezes nowhere where the flow does not', () => {
  const f = strip.press(wild()), g = strip.mirrorAndTurn(f, F()); assert.equal(strip.apart2(strip.mirrorAndTurn(g, F()), f), 0); assert.ok(parting(g) < 1e-6);
});

// The page's count of minus signs, tried on a flow that is made up: b, a sum of waves; c its image; w = b + c. The push f is what makes b obey the forward equation. Then c has to obey the backward one, with the push of the image.
test('if the blown half obeys the forward rules, its mirror image obeys the backward ones, in the same wind', () => {
  const nu = 0.03, la = 1.5, waves = Array.from({ length: 6 }, () => ({ kx: Math.round(6 * rnd()), ky: Math.round(6 * rnd()), om: 4 * rnd(), a: rnd(), at: 6 * rnd() }));
  const b = (x, y, t) => { let u = 0, v = 0; for (const { kx, ky, om, a, at } of waves) { const s = a * Math.cos(kx * x + ky * y + om * t + at); u += ky * s; v -= kx * s; } return [u, v]; };   // (it squeezes nowhere)
  const c = (x, y, t) => { const [u, v] = b(-x, y, -t); return [u, -v]; }, w = (x, y, t) => { const p = b(x, y, t), q = c(x, y, t); return [p[0] + q[0], p[1] + q[1]]; };
  const h = 1e-3, d = (f, i) => (x, y, t) => { const at = (k) => f(x + (i === 0 ? k * h : 0), y + (i === 1 ? k * h : 0), t + (i === 2 ? k * h : 0)), [p, q, r, s] = [at(-2), at(-1), at(1), at(2)]; return [0, 1].map((k) => (p[k] - 8 * q[k] + 8 * r[k] - s[k]) / (12 * h)); };
  const lap = (f) => (x, y, t) => { const m = f(x, y, t), n = [f(x + h, y, t), f(x - h, y, t), f(x, y + h, t), f(x, y - h, t)]; return [0, 1].map((k) => (n[0][k] + n[1][k] + n[2][k] + n[3][k] - 4 * m[k]) / (h * h)); };
  const carried = (f) => (x, y, t) => { const [p, q] = w(x, y, t), a = d(f, 0)(x, y, t), e = d(f, 1)(x, y, t); return [p * a[0] + q * e[0], p * a[1] + q * e[1]]; };
  const push = (x, y, t) => { const a = d(b, 2)(x, y, t), e = carried(b)(x, y, t), l = lap(b)(x, y, t), m = b(x, y, t); return [0, 1].map((k) => a[k] + e[k] - nu * l[k] + la * m[k]); }, image = (x, y, t) => { const [u, v] = push(-x, y, -t); return [-u, v]; };
  for (let i = 0; i < 40; i++) {
    const at = [6 * rnd(), 6 * rnd(), 6 * rnd()], a = d(c, 2)(...at), e = carried(c)(...at), l = lap(c)(...at), m = c(...at), f = image(...at);
    for (const k of [0, 1]) { const off = a[k] + e[k] + nu * l[k] - la * m[k] - f[k]; assert.ok(Math.abs(off) < 1e-5, `off by ${off} at ${at}`); }
    // (and the forward signs would not do)
    if (i === 0) assert.ok([0, 1].some((k) => Math.abs(a[k] + e[k] - nu * l[k] + la * m[k] - f[k]) > 1e-2));
    const [p, q] = w(...at), [r, s] = w(-at[0], at[1], -at[2]); assert.ok(Math.abs(p - r) < 1e-12 && Math.abs(q + s) < 1e-12);
  }
});

const done = (work) => { let r; do r = work.next(); while (!r.done); return r.value; }, solve = (scene) => done(solved(scene));
const off = (a, b) => { let q = 0, w = 0; for (let i = 0; i < b.length; i++) { q += (a[i] - b[i]) ** 2; w += b[i] ** 2; } return Math.sqrt(q / w); };
const whole = small(), one = solve(whole), film = { scene: whole, ...filmOf(one, whole) };
test('the small example settles as its figure says, and its wind keeps the law to the last digit', () => {
  const { rounds, film: recording, m, slot } = one.solver;
  assert.equal(whole.rounds, 6); assert.ok(rounds.at(-1) < 0.004, `${rounds}`); for (let i = 1; i < 6; i++) assert.ok(rounds[i] < 0.6 * rounds[i - 1]);
  for (const n of [0, 13, 60, 177]) assert.equal(strip.apart2(windAt(strip, recording, m, n), strip.mirrorAndTurn(windAt(strip, recording, m, slot(m - 1 - n)), F())), 0);
});
test('a step taken apart is the step that the engine takes, and what the films show of it', () => {
  const n = 47, a = anatomyOf(one, whole, n), next = anatomyOf(one, whole, n + 1);
  assert.ok(a.most < 1e-3 && most(a.parting) > 1); assert.ok(Math.abs(a.keep - Math.exp(-FRICTION / 60)) < 1e-12);
  for (const part of ['blown', 'caught', 'wind']) assert.ok(off(a[part], layerOf(film, part, n, new Float32Array(a.wind.length))) < 1e-6, part);
  assert.ok(off(next.before, a.carried.map((x) => a.keep * x)) < 1e-6);                       // (carried and rubbed, it is what the next step finds)
  assert.ok(off(a.loose, a.before.map((x, i) => x + a.push[i])) < 0.05);                      // (and that with the push is what the pressure is given, but for a little spreading)
  // the pressure's slope turns nothing: what it takes off has no curl
  const { d } = a, slope = a.loose.map((x, i) => x - a.blown[i]), curl = (f) => { let q = 0; for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) { const at = (x, y, k) => f[2 * (y * nx + x) + k]; q += ((at(i + 1, j, 1) - at(i - 1, j, 1) - at(i, j + 1, 0) + at(i, j - 1, 0)) / (2 * d)) ** 2; } return Math.sqrt(q); };
  assert.ok(curl(slope) < 0.05 * curl(a.push), `${curl(slope)} of ${curl(a.push)}`);
});
test('the flow of a film at a place is that of its cells, and keeps the law everywhere', () => {
  const { d, w, h, N, T } = film, wind = layerOf(film, 'wind', 47, new Float32Array(2 * nx * ny));
  for (const [i, j] of [[3, 5], [40, 33], [71, 60], [127, 79]]) { const v = flowAt(film, 'wind', (i + 0.5) * d - w / 2, (j + 0.5) * d - h / 2, 47.5 * T / N); for (const k of [0, 1]) assert.ok(Math.abs(v[k] - wind[2 * (j * nx + i) + k]) < 1e-5); }
  for (const [x, y, t] of [[0.13, 0.2, 0.7], [-0.61, -0.33, 1.9], [0.98, 0.05, 2.99]]) { const [u, v] = flowAt(film, 'wind', x, y, t), [p, q] = flowAt(film, 'wind', -x, y, -t); assert.ok(Math.abs(u - p) < 1e-9 && Math.abs(v + q) < 1e-9 && Math.hypot(u, v) > 0); }
});
test('nothing crosses a plain mirror, and the fluid goes through one that turns time round', () => {
  const jet = jetOf(), s = solve({ ...whole, rounds: 2, grid: { ...GRID, nx: 256, w: 4 }, jets: [jet, { ...jet, x: -2 - jet.x, dx: -jet.dx }] }), n = 256;
  const across = (x) => { const i = Math.round((x + 2) / 4 * n) % n; let m = 0; for (let k = 0; k < whole.N; k += 5) { const f = windAt(s.strip, s.solver.film, s.solver.m, k); for (let j = 0; j < GRID.ny; j++) m = Math.max(m, Math.abs(f[j * n + i])); } return m; };
  assert.ok(across(1) < 1e-3, `${across(1)}`); assert.ok(across(0) > 0.5);
});
test('the run backward goes wrong as its figure says', () => {
  const s = thick(), its = solve(s), [both, bare] = [false, true].map((b) => done(backwardOf(its, s, 90, b)).off), at = (list, t) => list[90 - Math.round(60 * t)];
  // (down to 0.8 s both are off by what the program loses in its cells and steps; then the two rules make the one grow, and the other goes on as it was)
  assert.ok(at(both, 1) < 0.2 && at(both, 0.8) < 0.35 && at(bare, 0.8) < 0.35); assert.ok(at(both, 0.6) > 6); for (const e of bare) assert.ok(e < 0.5, `${e}`);
  assert.ok(s.viscosity / whole.viscosity > 3 && s.viscosity / whole.viscosity < 3.5);
});
test('the numbers in the words are the engine’s', () => {
  const page = readFileSync(new URL('../page.src.html', import.meta.url), 'utf8'), step = readFileSync(new URL('../figs/step.js', import.meta.url), 'utf8');
  assert.equal(whole.T, 3); assert.equal(whole.N, 180); assert.match(page, /once in every 3 s/); assert.match(page, /The hands meet at 0 and at 1\.5 s/); assert.match(page, /in one step of 1\/60 s/);
  assert.match(step, /Friction takes 2\.5 % off/); assert.ok(Math.abs(1 - Math.exp(-FRICTION / 60) - 0.025) < 0.001);
  assert.match(step, /less than a quarter of a motion after a second/); assert.ok(Math.exp(-FRICTION) < 0.25 && Math.exp(-FRICTION) > 0.2);
});
test('the three jets of Orbiflow come near to rest', () => { const { rounds } = solve(three(true)).solver; assert.ok(rounds.at(-1) < 0.15 && rounds.at(-1) < 0.3 * rounds[1], `${rounds}`); });

// ---- the desk, with a scene that is soon solved
const tiny = (y) => small({ y }, { grid: { nx: 16, ny: 8, w: 2 }, N: 30, rounds: 3 }), told = () => { const list = []; let more; return { list, tell(a) { list.push(a); more?.(); }, async until(n) { while (list.length < n) await new Promise((r) => { more = r; }); return list; } }; };
test('the desk answers what was pressed for first, solves no scene twice at once, and drops what nobody wants', async () => {
  const ear = told(), desk = createDesk(ear.tell), ends = () => ear.list.filter((a) => !a.round);
  for (const [id, y] of [[1, 0], [2, 0.1], [3, 0.2]]) desk({ id, what: 'film', scene: tiny(y) });
  desk({ id: 4, what: 'step', scene: tiny(0.1), n: 3, first: true }); desk({ id: 5, what: 'film', scene: tiny(0.3), first: true }); desk({ drop: 3 });
  while (ends().length < 4) await new Promise((r) => setTimeout(r, 5));
  assert.equal(ends()[0].id, 5); assert.deepEqual(ends().map((a) => a.id).sort(), [1, 2, 4, 5]);
  // (the film of 2 is told of no round, or of all three: the step on the same scene had it solved)
  const heard = ear.list.filter((a) => a.id === 2 && a.round).length; assert.ok(heard === 0 || heard === 3); assert.ok(ends().find((a) => a.id === 4).parts.push.length > 0);
});
test('a film that two have asked for is kept while one of them still wants it', async () => {
  const scene = tiny(-0.1), a = filmFor(scene), b = filmFor(tiny(-0.1)); letGo(scene); assert.equal((await a).blown, (await b).blown);
  const gone = tiny(-0.2); let came = false; filmFor(gone).then(() => { came = true; }); letGo(gone); await filmFor(tiny(-0.3)); assert.equal(came, false);
});
