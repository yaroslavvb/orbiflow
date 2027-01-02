// field-quantum.test.js — the states of the Quantum (src/field-quantum.js), one of the Waves' equations: that they keep to the law of "Time + Color" over every wall, without a jump or a bend there; that each is close to one energy;
// that they are the same every time, in whatever slices they are worked out; how long that takes; and that on no grid the film grows, which it did at the tips of cones and corners.
//
// His ask, typed Wed 30 Dec 2026, about 21:30: "Differential equations that obey the color and time symmetries … I basically want to play around with novel animations after specifying orbifolds/symmetries"; and at about 23:10,
// of the colors: "I want to avoid the visible boundary that defines fundamental domain".
//
// The surfaces are one or two of every kind: flat, bent either way, with mirrors, crossings, cusps, a funnel, a strip and a rosette. Over all of the page's own surfaces and some high centers, with laws and sizes by chance, the same was
// asked once by hand, of 3,307 cases: none grew, and none had a jump of more than 0.04 in the mean of its walls.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcInfo, tcParse, tcSet } from '../src/tc-store.js';
import { fieldPiece, gridOf, homeOf, placeOf, pointOf, sourcesOf, unitAt } from '../src/field-piece.js';
import { createStates, quantumGrid, quantumKeeps } from '../src/field-quantum.js';
import { dice } from './_tc-piece.js';

const TAU = 2 * Math.PI, SECOND = 1.2;
after(tcClear);

/** The surface's own piece under a law, as an address has it ('c2.0.0.1_t2.0.0.1'), and where its waves come from. */
function pieceOf(sig, law = '') {
  tcClear();
  const m = makeModel(parseSignature(sig));
  if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), tc = law ? tcPlanOn(m, base)?.tc : null;
  assert.ok(!law || tc, `${sig} ${law}: ${tcInfo().problem}`);
  const P = fieldPiece(base, tc);
  return { P, sources: sourcesOf(m, base, P) };
}
/** The states of a surface under a law, worked out: `wave` as a part of the piece's size; `tiles`: 1, or 'n', a part for each color. */
function statesOf(sig, law = '', { wave = 0.45, tiles = 1, seed = 1 } = {}) {
  const { P, sources } = pieceOf(sig, law), long = wave * P.size, K = tiles === 'n' ? P.n : tiles, dx = quantumGrid(P, { wave: long, tiles: K }), G = gridOf(P, dx), t0 = performance.now(), Q = createStates(P, G, sources, { wave: long, seed, tiles: K });
  while (!Q.run(50));
  Q.picture();
  return { name: `${sig} ${law}${K > 1 ? `, ${K} parts` : ''}, waves of ${wave}`, P, G, Q, K, sources, long, ms: performance.now() - t0, k: (h) => ((h === 1 ? 1 : SECOND) * TAU) / long };
}

const cubic = (t) => [(-t * (t - 1) * (t - 2)) / 6, ((t + 1) * (t - 1) * (t - 2)) / 2, (-(t + 1) * t * (t - 2)) / 2, ((t + 1) * t * (t - 1)) / 6];
/** The part c of the h-th state as the grid has it at the place (a, b) of the chart, whether of the piece or beside it. */
function readAt({ G, Q, K }, h, c, a, b) {
  const { w, h: high, x0, y0, dx } = G, u = (a - x0) / dx - 0.5, v = (b - y0) / dx - 0.5, i = Math.max(1, Math.min(w - 3, Math.floor(u))), j = Math.max(1, Math.min(high - 3, Math.floor(v))), X = cubic(u - i), Y = cubic(v - j);
  let r = 0, q = 0;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const o = 4 * ((j + y - 1) * w * K + c * w + i + x - 1) + 2 * h - 2, f = X[x] * Y[y]; r += f * Q.at[o]; q += f * Q.at[o + 1]; }
  return [r, q];
}
/** The same at any place of the surface's plane, by the law: read at home, turned over where the copy's time runs backwards, turned by what the copy costs, and of the part that the copy has there. */
function byLaw(S, h, c, a, b) {
  const { P, K } = S, x = pointOf(P.kind, a, b);
  if (!x) return null;
  const home = homeOf(P, x), { t, r, p } = P.kinds[home.vi], [u, v] = readAt(S, h, K > 1 ? p.indexOf(c) : 0, ...placeOf(P.kind, home.x)), e = TAU * ((K > 1 ? 0 : p[0] / P.n) - h * t), w = r ? -v : v;
  return [Math.cos(e) * u - Math.sin(e) * w, Math.cos(e) * w + Math.sin(e) * u];
}
/** Places on the piece's walls, each with the way out over the wall: { x, y, nx, ny }. Not where the grid has too few texels to a wave, nor by the end of a strip or a rosette, which is no wall. */
function wallsOf({ P, G, k }, count = 200) {
  const rnd = dice(5), out = [];
  for (let i = 0; i < 40 * count && out.length < count; i++) {
    const at = TAU * rnd(), r = P.reach(at), x = r * Math.cos(at), y = r * Math.sin(at), e = 1e-4, u = unitAt(P.kind, r * r);
    if ((P.kind === 'H' && r > 0.9) || r > 3.99 || k(2) * u * G.dx > 0.8) continue;
    if (P.strip && Math.min(Math.abs(y - P.strip.hi), Math.abs(y - P.strip.lo)) < 3 * G.dx) continue;
    if (P.rim && Math.abs(Math.hypot(x - P.rim.x, y - P.rim.y) - P.rim.r) < 3 * G.dx) continue;
    const r1 = P.reach(at + e), r0 = P.reach(at - e), tx = r1 * Math.cos(at + e) - r0 * Math.cos(at - e), ty = r1 * Math.sin(at + e) - r0 * Math.sin(at - e), l = Math.hypot(tx, ty), s = (ty * x - tx * y) / l > 0 ? 1 / l : -1 / l;
    out.push({ x, y, nx: s * ty, ny: -s * tx, u });
  }
  return out;
}
/**
 * What the walls do to the h-th state, in the mean of its squares (the state's own size is 1): jump, how far what is read from the one side is from what the other side's home says; bend, the same of the slope, a radian of the wave as
 * the measure; beside, how far what the grid itself holds a texel beyond the wall is from what the law says of there. (To read it there takes the three texels that are filled)
 */
function atWalls(S, h) {
  let jump = 0, bend = 0, beside = 0, n = 0;
  const { G: { dx }, K } = S;
  for (const { x, y, nx, ny, u } of wallsOf(S)) for (let c = 0; c < K; c++) {
    const f = (z) => byLaw(S, h, c, x + z * nx * dx, y + z * ny * dx), [A, B, A1, B1, far] = [-0.001, 0.001, -0.051, 0.051, 1].map(f);
    if (![A, B, A1, B1, far].every(Boolean)) continue;
    const held = readAt(S, h, c, x + nx * dx, y + ny * dx);
    n++;
    jump += (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2;
    bend += ((A[0] - A1[0] - B1[0] + B[0]) ** 2 + (A[1] - A1[1] - B1[1] + B[1]) ** 2) / (0.05 * dx * u * S.k(h)) ** 2;
    beside += (held[0] - far[0]) ** 2 + (held[1] - far[1]) ** 2;
  }
  return { n, jump: Math.sqrt(jump / n), bend: Math.sqrt(bend / n), beside: Math.sqrt(beside / n) };
}
/** Of the part c of the h-th state over the ground, where a wave has `few` texels and more: its mean energy k² by the Laplacian of nine points, how far it is from having that one alone, |∇²B + k²B| / k²|B|, and its size. */
function energyOf({ P, G, Q, K, k }, h, c = 0, few = 8) {
  const { w, h: high, x0, y0, dx } = G, rows = [];
  let up = 0, down = 0;
  for (let j = 1; j < high - 1; j++) for (let i = 1; i < w - 1; i++) {
    const a = x0 + (i + 0.5) * dx, b = y0 + (j + 0.5) * dx, u = unitAt(P.kind, a * a + b * b);
    if (!Q.ground[j * w + i] || k(h) * u * dx > TAU / few) continue;
    const at = (di, dj, z) => Q.at[4 * ((j + dj) * w * K + c * w + i + di) + 2 * h - 2 + z], m = u * u;
    const [l, l1] = [0, 1].map((z) => (4 * (at(1, 0, z) + at(-1, 0, z) + at(0, 1, z) + at(0, -1, z)) + at(1, 1, z) + at(-1, -1, z) + at(1, -1, z) + at(-1, 1, z) - 20 * at(0, 0, z)) / (6 * dx * dx * m)), x = at(0, 0, 0), y = at(0, 0, 1);
    up -= m * (l * x + l1 * y); down += m * (x * x + y * y);
    rows.push([l, l1, x, y, m]);
  }
  const e = up / down, area = rows.reduce((s, r) => s + r[4], 0);
  return { beat: Math.sqrt(e) / k(h), off: Math.sqrt(rows.reduce((s, [l, l1, x, y, m]) => s + m * ((l + e * x) ** 2 + (l1 + e * y) ** 2), 0) / down) / e, size: Math.sqrt(down / area) };
}

const CASES = [
  // [the surface, the law, more (few: toward the end of a funnel the state is let go out, from where a wave has so many texels)]: no law, offsets of a half, a third and a quarter, colors, both, a reversal; cusps, a funnel, a strip and a rosette
  ['632'], ['*632'], ['o'], ['22x'], ['2222', 't2.1.1.0'], ['3333', 't3.1.1.1'], ['3333', 'c3.1.1.1'], ['442', 't4.1.1'], ['442', 'c4.1.1_t4.1.1'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['*432', 'c2.1.1.1'], ['*442', 'c2.1.0.0_t2.r0.0.0'],
  ['2*22', 't2.0.r0'], ['532'], ['22222', 't2.1.1.1.1'], ['23i'], ['*23i'], ['iii', 't2.0.1'], ['oo', '', { wave: 0.3 }], ['22f', '', { wave: 0.2, few: 12 }], ['2*i'], ['ii', 't3.1'], ['4.', 't4.1'], ['*5.', 't2.1.1'],
  // a part for each color: over mirrors that swap two, with three that go round, with permutations that are no step round, and with a reversal
  ['*442', 'c2.1.1.1', { tiles: 'n' }], ['*642', 'c2.0.0.1_t2.0.0.1', { tiles: 'n' }], ['3333', 'c3.1.1.1', { tiles: 'n' }], ['*333', 'p3.102.021.210', { tiles: 'n' }], ['*333', 'p3.102.021.210_t2.r0.r0.r0', { tiles: 'n' }], ['iii', 'c2.0.1', { tiles: 'n' }],
];
for (const [sig, law, more] of CASES) test(`the states of ${sig}${law ? ` under ${law}` : ''}${more?.tiles ? ', a part for each color,' : ''} go over every wall as the law has it, and are close to one energy`, (t) => {
  const S = statesOf(sig, law, more), { Q, K } = S;
  assert.ok(Q.at.every(Number.isFinite), `${S.name}: every number is one`);
  for (const h of [1, 2]) {
    // (the largest here: 0.0042 on *442 in two parts, 0.065 by the funnel of 22f and 0.040 elsewhere, 0.0051 on the surface with two handles)
    const { n, jump, bend, beside } = atWalls(S, h), parts = Array.from({ length: K }, (_, c) => energyOf(S, h, c, more?.few));
    assert.ok(n > 60, `${S.name}: ${n} places on its walls`);
    assert.ok(jump < 0.009, `${S.name}, state ${h}: a jump of ${jump.toFixed(4)} at the walls`);
    assert.ok(bend < 0.09, `${S.name}, state ${h}: a bend of ${bend.toFixed(3)} at the walls`);
    assert.ok(beside < 0.01, `${S.name}, state ${h}: beside the walls the grid holds what is ${beside.toFixed(4)} off`);
    // (a band as wide as a tenth of k, and on a small triangle with few states no nearer: 0.19 on *642)
    for (const { beat, off } of parts) { assert.ok(Math.abs(beat - 1) < 0.08, `${S.name}, state ${h}: ${beat.toFixed(3)} times the wave number asked for`); assert.ok(off < 0.24, `${S.name}, state ${h}: ${off.toFixed(3)} off one energy`); }
    const size = Math.sqrt(parts.reduce((s, p) => s + p.size ** 2, 0) / K);
    assert.ok(more?.few || Math.abs(size - 1) < 0.12, `${S.name}, state ${h}: as large as ${size.toFixed(3)}, and not 1`);
  }
  t.diagnostic(`${S.G.w} x ${S.G.h}${K > 1 ? ` x ${K}` : ''}, ${Q.of} steps, ${S.ms.toFixed(0)} ms`);
});

test('along a mirror that swaps two colors the state is nothing with the color in the phase, and not with a part for each', () => {
  const dark = (S) => { const walls = wallsOf(S); return walls.filter(({ x, y }) => Array.from({ length: S.K }, (_, c) => Math.hypot(...readAt(S, 1, c, x, y))).every((v) => v < 0.15)).length / walls.length; };
  assert.equal(dark(statesOf('*442', 'c2.1.1.1')), 1);
  for (const [sig, wave] of [['*442', 0.45], ['*632', 0.45], ['*532', 0.66], ['*642', 0.7]]) assert.ok(dark(statesOf(sig, 'c2.1.1.1', { tiles: 'n', wave })) < 0.2, `${sig}: little of the walls is dark`);
});

test('what the colors have in common is no stronger than what each has of its own, so that the colors are seen', () => {
  for (const [sig, law, wave] of [['*442', 'c2.1.1.1', 0.45], ['*632', 'c2.1.1.1', 0.45], ['*532', 'c2.1.1.1', 0.66], ['*642', 'c2.1.1.1', 0.7], ['2*22', 'c2.0.1.1', 0.45], ['3333', 'c3.1.1.1', 0.35]]) for (const seed of [1, 2]) {
    const S = statesOf(sig, law, { tiles: 'n', wave, seed }), { P, G, Q, K } = S;
    for (const z of [0, 2]) {
      let common = 0, apart = 0;
      for (let j = 0; j < G.w * G.h; j++) if (Q.ground[j]) {
        const i = j % G.w, l = (j - i) / G.w, u = unitAt(P.kind, (G.x0 + (i + 0.5) * G.dx) ** 2 + (G.y0 + (l + 0.5) * G.dx) ** 2) ** 2;
        let x = 0, y = 0, e = 0;
        for (let c = 0; c < K; c++) { const o = 4 * (l * G.w * K + c * G.w + i) + z; x += Q.at[o] / K; y += Q.at[o + 1] / K; e += Q.at[o] ** 2 + Q.at[o + 1] ** 2; }
        common += u * K * (x * x + y * y); apart += u * (e - K * (x * x + y * y));
      }
      assert.ok(common < 1.1 * apart && common > 0, `${S.name}, seed ${seed}: ${(common / apart).toFixed(2)} times as much in common as apart`);
    }
  }
});

test('no moment of the film is dark all over: the two halves of a state, a quarter of its round apart, are as strong as one another', () => {
  // (the light of a state at a moment is the mean of Re(e^{iωt} B)², which stays as it is when the mean of B² is nothing. Under a law that turns by a third or a quarter it is so of itself. A small triangle may have but one state in
  // the band: then its two halves are the one, and nothing helps. By chance alone the light comes and goes by two thirds, in the mean of these)
  const goes = [];
  for (const [sig, law, wave] of [['632', '', 0.45], ['*632', '', 0.45], ['*642', '', 0.7], ['532', '', 0.66], ['2222', 't2.1.1.0', 0.45], ['*432', 'c2.1.1.1', 0.6]]) for (const seed of [1, 2, 3]) {
    const { name, P, G, Q } = statesOf(sig, law, { wave, seed });
    for (const z of [0, 2]) {
      let all = 0, u2 = 0, uv = 0;
      for (let j = 0; j < G.w * G.h; j++) if (Q.ground[j]) { const i = j % G.w, m = unitAt(P.kind, (G.x0 + (i + 0.5) * G.dx) ** 2 + (G.y0 + ((j - i) / G.w + 0.5) * G.dx) ** 2) ** 2, u = Q.at[4 * j + z], v = Q.at[4 * j + z + 1]; all += m * (u * u + v * v); u2 += m * (u * u - v * v); uv += 2 * m * u * v; }
      goes.push(Math.hypot(u2, uv) / all);
      assert.ok(goes.at(-1) < 0.95, `${name}, seed ${seed}: the light comes and goes by ${goes.at(-1).toFixed(2)}`);
    }
  }
  assert.ok(goes.filter((v) => v < 0.01).length > 0.7 * goes.length && goes.reduce((a, v) => a + v, 0) < 0.15 * goes.length, `by so much: ${goes.map((v) => v.toFixed(2)).join(' ')}`);
});

test('one phase carries the colors that are on by a step round, and turned over with the time; a part for each color carries them all', () => {
  const keeps = (sig, law, tiles) => quantumKeeps(pieceOf(sig, law).P, tiles);
  for (const [sig, law] of [['632', ''], ['3333', 'c3.1.1.1'], ['442', 'c4.1.1_t4.1.1'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['632', 'c2.1.0_t2.r0.0'], ['*333', 'p3.102.021.210_t2.r0.r0.r0']]) assert.ok(keeps(sig, law), `${sig} ${law}`);
  for (const [sig, law, n] of [['*333', 'p3.102.021.210', 3], ['*2222', 'p4.1032.2301.1032.2301', 4], ['*555', 'p5.10432.04321.43210', 5], ['332', 'p4.1203.0231', 4]]) { assert.ok(!keeps(sig, law), `${sig} ${law}: not by one phase`); assert.ok(keeps(sig, law, n), `${sig} ${law}: with ${n} parts`); }
});

test('the same seed gives the same states to the last bit, in whatever slices they are worked out and whenever they are looked at; another seed gives others', () => {
  for (const [sig, law, tiles] of [['632', '', 1], ['3333', 't3.1.1.1', 1], ['*442', 'c2.1.1.1', 2]]) {
    const { P, sources } = pieceOf(sig, law), wave = 0.45 * P.size, G = gridOf(P, quantumGrid(P, { wave, tiles })), make = (seed) => createStates(P, G, sources, { wave, seed, tiles });
    const one = make(3), many = make(3), other = make(4);
    assert.ok(one.run(1e6) && one.steps === one.of);
    let slices = 0;
    // (one step at the least, however little time there is; and a look now and then. The first two dozen have none, for a quick chip is through with all of it in 19 slices of a fifth of a ms)
    for (let was = 0, isDone = false; !isDone; slices++) { const hasNone = slices < 24 || slices % 2 === 1; isDone = many.run(hasNone ? 0 : 0.2); assert.ok(hasNone ? many.steps === was + 1 : many.steps > was); was = many.steps; if (slices % 37 === 0) many.picture(); }
    assert.ok(slices > 20, `${sig}: ${slices} slices`);
    assert.ok(many.run(0), 'and once done it stays done');
    other.run(1e6);
    assert.deepEqual(many.picture(), one.picture());
    let most = 0;
    other.picture().forEach((v, i) => { most = Math.max(most, Math.abs(v - one.at[i])); });
    assert.ok(most > 0.5, `${sig}: another seed, and ${most.toFixed(2)} off at the most`);
  }
});

test('while they form, the picture shows what has been gathered so far, one in size', () => {
  const { P, sources } = pieceOf('632'), wave = 0.45 * P.size, G = gridOf(P, quantumGrid(P, { wave })), Q = createStates(P, G, sources, { wave }), S = { P, G, Q, K: 1, k: (h) => ((h === 1 ? 1 : SECOND) * TAU) / wave };
  for (const part of [0, 0.25, 0.5]) { while (Q.steps < part * Q.of) Q.run(0); assert.equal(Q.picture(), Q.at); for (const h of [1, 2]) assert.ok(Math.abs(energyOf(S, h).size - 1) < 0.06, `after ${Q.steps} of ${Q.of} steps`); }
});

test('states that go on from others, under a slider, are as good as ones that begin anew, after a small step and after a leap', () => {
  for (const [sig, law] of [['632', ''], ['3333', 't3.1.1.1'], ['*442', 'c2.1.1.1']]) {
    const { P, sources } = pieceOf(sig, law), K = law.startsWith('c') ? P.n : 1;
    const make = (part, from = null) => { const wave = part * P.size, G = gridOf(P, quantumGrid(P, { wave, tiles: K })), Q = createStates(P, G, sources, { wave, tiles: K, from }); Q.run(1e6); Q.picture(); return { P, G, Q, K, k: (h) => ((h === 1 ? 1 : SECOND) * TAU) / wave }; };
    const was = make(0.45), from = { at: was.Q.at, grid: was.G };
    for (const [part, most] of [[0.47, 0.13], [0.225, 0.22], [0.8, 0.4]]) for (const h of [1, 2]) for (let c = 0; c < K; c++) {
      const { beat, off } = energyOf(make(part, from), h, c);
      assert.ok(off < most && Math.abs(beat - 1) < 0.09, `${sig} ${law}, from waves of 0.45 to ${part}, state ${h}: ${off.toFixed(3)} off one energy, ${beat.toFixed(3)} times the wave number asked for`);
    }
  }
});

test('up a cusp the waves stand in rings: alike all round it, brighter the higher, and as far from one another as each state asks', () => {
  for (const sig of ['23i', 'iii']) {
    const S = statesOf(sig), { P, sources } = S;
    for (const { tip, x } of sources.filter((s) => s.tip)) for (const h of [1, 2]) {
      const height = (p) => 1 / (p[2] * tip[2] - p[0] * tip[0] - p[1] * tip[1]), y0 = height(x), across = Math.hypot(tip[0], tip[1]), side = [-tip[1] / across, tip[0] / across, 0];
      /** The state at the height y straight above x, and `by` rounds of the cusp on from there. */
      const at = (y, by = 0) => {
        const e = y0 / y, s = 0.5 * (1 / e - e) * y0, up = [0, 1, 2].map((i) => e * x[i] + s * tip[i]), c = up[0] * side[0] + up[1] * side[1], q = by / y, a = 0.5 * q * (2 * c + q) * y, p = up.map((v, i) => v + a * tip[i] + q * side[i]);
        return readAt(S, h, 0, ...placeOf('H', homeOf(P, p).x));
      };
      const kappa = Math.sqrt(S.k(h) ** 2 - 0.25), d = 0.12, rows = [];
      // (from where the horn is all rings to where a ring of the second state has still eight texels)
      for (let y = 5.6; y < 10; y *= 1.04) {
        const a = at(y), b = at(y, 0.5), f = [y * Math.exp(-d), y, y * Math.exp(d)].map((v) => at(v).map((w) => w / Math.sqrt(v)));
        rows.push({ y, size: Math.hypot(...a), uneven: Math.hypot(a[0] - b[0], a[1] - b[1]), off: Math.hypot(...[0, 1].map((i) => f[0][i] + f[2][i] - 2 * Math.cos(kappa * d) * f[1][i])), ring: Math.hypot(...f[1]) });
      }
      const most = (key, of = rows) => Math.max(...of.map((r) => r[key])), name = `${sig}, state ${h}`;
      assert.ok(most('uneven') < 0.06 * Math.max(1, most('size')), `${name}: ${most('uneven').toFixed(3)} uneven round the cusp, of ${most('size').toFixed(2)}`);
      // (B = √y (a cos κ ln y + b sin κ ln y), κ² = k² − 1/4)
      assert.ok(most('off') < 0.12 * most('ring'), `${name}: the rings are ${(most('off') / most('ring')).toFixed(3)} off their own equation`);
    }
    const [low, high] = [[5, 7], [9, 12]].map(([from, to]) => { let top = 0; for (const { tip, x } of sources.filter((s) => s.tip)) { const y0 = 1 / (x[2] * tip[2] - x[0] * tip[0] - x[1] * tip[1]); for (let y = from; y < to; y *= 1.02) { const e = y0 / y, s = 0.5 * (1 / e - e) * y0; top = Math.max(top, Math.hypot(...readAt(S, 1, 0, ...placeOf('H', homeOf(P, [0, 1, 2].map((i) => e * x[i] + s * tip[i])).x)))); } } return top; });
    assert.ok(high > 1.1 * low, `${sig}: ${low.toFixed(2)} at the foot of the horns and ${high.toFixed(2)} higher up`);
  }
});

test('the film grows on no grid, not at the tip of a cone or a corner either', () => {
  // Each of these grew without end before the tips had a way of their own (by a tenth to a fifth of itself a step), on a grid that happened to lie so: a cone of 5, 9 and 30 that costs a part of the period, corners with a mirror that
  // costs half of it on every side, a mirror with a texel on it, and corners between mirrors that turn time round about other moments.
  for (const [sig, law, wave, tiles] of [['5.', 't5.1', 0.413], ['9*', 't3.0.1', 0.45], ['2,3,30', 't3.1.2', 0.45], ['6*2', 't2.1.1', 0.3], ['*632', 't2.1.1.1', 0.339], ['*777', 't2.1.1.1', 0.641], ['*4444', 't2.1.0.1.0', 0.457], ['*5.', 't5.r0.r1', 0.413], ['*666', 't3.r0.r1.r0', 0.4],
    ['*2,3,48', 't2.1.1.1', 0.45], ['*555', 'p5.10432.04321.43210', 0.45, 'n'], ['*632', 'c2.1.1.1', 0.339, 'n']]) {
    const S = statesOf(sig, law, { wave, tiles });
    for (const h of [1, 2]) for (let c = 0; c < S.K; c++) { const { beat, off } = energyOf(S, h, c); assert.ok(off < 0.3 && Math.abs(beat - 1) < 0.12, `${S.name}, state ${h}: ${off.toFixed(3)} off one energy, ${beat.toFixed(3)} times the wave number`); }
  }
});

test('all of it is worked out in a fraction of a second, whatever the surface and the size of the waves', (t) => {
  // On a laptop of 2019 with much else to do, Wed 30 Dec 2026: 10 to 40 ms on the flat and the small, about 100 with two handles or a cusp, 170 at the most. The bound here is wide, for a machine that is busier still; what holds the time is the
  // number of texels that are stepped, and that is the same everywhere.
  for (const [sig, law, wave, tiles] of [['632', '', 0.45], ['632', '', 0.225], ['*642', '', 0.7], ['3333', 'c3.1.1.1', 0.35, 'n'], ['oo', '', 0.24], ['ooo', '', 0.1], ['23i', '', 0.25], ['iii', '', 0.29], ['ffi', '', 0.15], ['1', '', 0.19]]) {
    const S = statesOf(sig, law, { wave, tiles }), work = S.Q.of * S.K * S.Q.ground.reduce((a, v) => a + v, 0);
    assert.ok(work < 7e6, `${S.name}: ${(work / 1e6).toFixed(1)} million texels stepped`);
    assert.ok(S.ms < 3000, `${S.name}: ${S.ms.toFixed(0)} ms`);
    t.diagnostic(`${S.name}: ${S.G.w} x ${S.G.h}, ${S.Q.of} steps, ${(work / 1e6).toFixed(1)} million texels, ${S.ms.toFixed(0)} ms`);
  }
});
