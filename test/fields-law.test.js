// fields-law.test.js — the law of "Time + Color" in the Waves as the card works them out: the shaders' own text, run in Node (_glsl-card.js). Over a wall a state is what the processor has of the law (field-start.js), and in the picture a
// copy shows what the piece at home shows: its colors changed, as much later as it costs, and backwards where its time turns round. For every look that an equation of the table has (src/fields.js), with fields that are any at all: so the law
// does not hang on how a field came out.
//
// His ask of Wed 30 Dec 2026: "Differential equations that obey the color and time symmetries".
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { KIND_ROW, homeOf, kindRows, placeOf } from '../src/field-piece.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { STEPS_FS } from '../src/field-equations.js';
import { FIELD_FS, READ_FS } from '../src/field-shaders.js';
import { EQUATIONS, buildFields, carryFields, pictureOf as toldOf, toneOf } from '../src/fields.js';
import { shader } from './_glsl-card.js';
import { beside, glsl } from './_glsl-lines.js';

afterEach(() => tcClear());

const TAU = 2 * Math.PI;
function on(sig, law) {
  const model = makeModel(parseSignature(sig)), base = baseFluidDomain(model);
  tcClear();
  if (!law) return { model, base, tc: null };
  tcSet({ ...tcParse(law), sig: tcSigOf(model) });
  const tc = tcPlanOn(model, base)?.tc;
  assert.ok(tc, `${sig} takes ${law}`);
  return { model, base, tc };
}
/** The rows of the kinds of copies, as field-gl.js tells them to the card. (What the picture is told of the rest is the page's own word, src/fields.js, pictureOf: test/fields-picture.test.js holds that.) */
function kindsOf(P) {
  const rows = kindRows(P);
  return Object.assign(([i, j]) => Array.from(rows.subarray(4 * (j * KIND_ROW + i), 4 * (j * KIND_ROW + i) + 4)), { size: [KIND_ROW, P.N] });
}
const LAWS = [['632', 't2.1.0'], ['333', 't3.1.1'], ['632', 'c2.1.0'], ['333', 'c3.1.1'], ['*442', 'c2.1.1.1'], ['*442', 't2.r0.r0.r0'], ['333', 'c3.1.1_t3.1.1'], ['22*', 't2.r0.0.0'], ['*', 'c2.1_t2.r0'], ['*442', 'c2.1.1.1_t2.r0.r0.r0'], ['2222', 'c4.2.0.2'], ['*333', 'p3.102.021.210'], ['*442', 'p4.1032.0213.0123_t2.0.1.0'], ['*442', ''],
  // (mirrors that cost half a period: alone, some of them, a single one, so that a center has only mirrors that cost nothing, where time turns round as well, and in the one of three colors that a mirror leaves where it is)
  ['*442', 't2.1.1.1'], ['*442', 't2.1.0.1'], ['*442', 't2.1.0.0'], ['*2222', 't2.1.0.0.0'], ['*442', 't2.1.r0.r1'], ['22*', 't2.1.0.0'], ['*333', 'p3.102.021.210_t2.1.1.1'], ['*632', 't2.1.1.1']];
/**
 * And those of "Coupled", where a beat moves every color on (his word of Thu 31 Dec 2026: "also add the coupled tab"): by that alone; with turns that are no more than it; with mirrors that change the colors, by which the one field is its own opposite; with a
 * time that turns round; and with colors that go on by two or three at a beat, so that there are families of them, which a wall hands over some beats later than its offset says.
 */
const STEPS = [['632', 'g0.1_c2'], ['333', 'g0.1_c3.1.1_t3.1.1'], ['333', 'g0.1_c3.1.1'], ['632', 'g0.1_c2_t2.1.0'], ['*442', 'g0.1_c2.1.1.1'], ['*442', 'g0.1_c2.1.0.1_t2.1.0.0'], ['*442', 'g0.1_c2_t2.r0.r0.r0'], ['*442', 'g0.1_c2.1.1.1_t2.r0.0.r1'], ['442', 'g0.1_c4.1.1'], ['442', 'g0.2_c4.1.1'], ['442', 'g0.2_c4.1.1_t4.1.1'],
  ['442', 'g0.2_c4.1.1_t2.r0.r0'], ['*442', 'g0.2_c4.2.0.2'], ['*442', 'g0.2_c4.2.2.0_t2.r0.0.r0'], ['632', 'g0.2_c6.1.2'], ['632', 'g0.3_c6.1.2'], ['632', 'g0.3_c6.1.2_t2.r0.0'], ['333', 'g0.1_c8'], ['2222', 'g0.3_c5']];

test('over a wall a state is what it is at home, later, in the colors and of the way that it has there', () => {
  // (the stir of the pool stands on every texel beside the piece too, and there by the processor's own reckoning, test/fields.test.js. A pass of the walls over it with only the piece's own left must bring it back)
  for (const [sig, law] of [...LAWS, ...STEPS].filter(([, l]) => l)) {
    const { model, base, tc } = on(sig, law), set = carryFields(null, buildFields(model, base, tc, { equation: 'pool', size: 1.6, shape: null })), { w, h, map } = set.grid, W = w * set.tiles * set.ways, stir = set.begin.pins, sh = shader(STEPS_FS.wall);
    const own = (i, j) => map[4 * (j * w + (i % w)) + 3] === 1, near = (i, j) => { let n = 0; for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) if (own(i + a, j + b)) n++; return n; };
    sh.set({
      uTiles: [w, set.tiles, set.ways], uBacks: set.ways / set.sides, uNum: Array(4).fill([0, 0, 0, 0]), uKinds: kindsOf(set.its ?? set.piece), uMap: Object.assign(([i, j]) => map.slice(4 * (j * w + i), 4 * (j * w + i) + 4), { size: [w, h] }),
      uState: Object.assign(([i, j]) => [stir[4 * (j * W + i)], stir[4 * (j * W + i) + 1], 0, 0], { size: [W, h] }),
    });
    let seen = 0, off = 0, most = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < W; i++) {
      const k = 4 * (j * w + (i % w)), c = map[k + 3];
      if (c < 0 || c === 1 || Math.hypot(stir[4 * (j * W + i)], stir[4 * (j * W + i) + 1]) < 0.05 || near(Math.floor(map[k]), Math.floor(map[k + 1])) < 9 || (i + 7 * j) % 3) continue;
      const { o } = sh.run({ gl_FragCoord: [i + 0.5, j + 0.5, 0, 1] });
      seen++; most = Math.max(most, Math.hypot(o[0], o[1])); off = Math.max(off, Math.hypot(o[0] - stir[4 * (j * W + i)], o[1] - stir[4 * (j * W + i) + 1]));
    }
    assert.ok(seen > 20 && most > 0.2 && off < 0.06, `${sig} ${law}: ${off.toFixed(3)} off at the most, of ${most.toFixed(2)}, at ${seen} texels`);
  }
});

/** Fields that are any at all, and smooth: a few waves across the tile, others in each. */
function anyFields(w, h, tiles, seed) {
  const of = (tile, e) => { const s = Math.sin(12.9898 * (tile + 1) + 78.233 * (e + 1) + seed) * 43758.5453; return s - Math.floor(s); };
  return Object.assign(([u, v]) => { const x = u * tiles, tile = Math.min(tiles - 1, Math.floor(x)), a = x - tile; return [0, 1, 2, 3].map((e) => 0.9 * Math.sin(TAU * (2 * of(tile, e) * a + 2 * of(tile, e + 4) * v + of(tile, e + 8)))); }, { size: [w * tiles, h] });
}

test('a step of the Crystal is the same in every copy: what its colors do to one another goes by nothing that a wall changes', () => {
  // (they took turns by the sum of their squares. Where a wall hands one family over some beats later than another those are turned by other angles, and the sum is another one on either side of it: with eight colors that go on by two the edge of
  // every piece of the torus stood as a row of forks. It goes by as many powers as there are beats now. A reader's find, Thu 31 Dec 2026)
  const grow = shader(STEPS_FS.grow), times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c], W = 4, taking = [];
  for (const [sig, law] of [...LAWS, ...STEPS, ['o', 'g0.2_c6.1.0'], ['o', 'g0.2_c8.1.0'], ['oo', 'g0.2_c6.1.0.0.0']]) {
    const { model, base, tc } = on(sig, law), { piece: P, tiles: K, ways, sides, num } = buildFields(model, base, tc, { equation: 'crystal', size: 1, shape: null }), all = K * ways, backs = ways / sides;
    let seed = 5;
    const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5, some = () => Array.from({ length: all }, () => [chance(), chance()]);
    /** Those numbers as a copy of the kind has them: each in the tile that it has there, as much later, and of the other way where time runs backwards. */
    const inCopy = (state, { t, r, p, f, late }) => {
      const out = [];
      state.forEach((v, tile) => {
        const c = tile % K, was = Math.floor(tile / K) % backs, side = Math.floor(tile / K / backs), back = backs > 1 && r ? 1 - was : was, a = TAU * (t + (late?.[c] ?? 0)) * (back ? 1 : -1);
        out[(p[c] ?? c) + K * (back + backs * (sides > 1 && f ? 1 - side : side))] = times([Math.cos(a), Math.sin(a)], backs < 2 && r ? [v[0], -v[1]] : v);
      });
      return out;
    };
    /** A step of fields that are alike all about a place: B in the first two numbers of a texel, and what goes ahead of it in the last two of the other picture's. */
    const stepOf = (B, S) => {
      const of = (list, isLast) => Object.assign(([i]) => { const v = list[Math.floor(i / W)] ?? [0, 0]; return isLast ? [0, 0, ...v] : [...v, 0, 0]; }, { size: [W * all, W] });
      grow.set({ uMap: Object.assign(([i, j]) => [i, j, 0, 1], { size: [W, W] }), uState: of(B, false), uOther: of(S, true), uGrid: [0, 0, 0.1, 0], uNum: [0, 1, 2, 3].map((k) => num.slice(4 * k, 4 * k + 4)), uDt: 1, uTiles: [W, K, ways], uBacks: backs });
      return Array.from({ length: all }, (_, tile) => grow.run({ gl_FragCoord: [tile * W + 1.5, 1.5, 0, 1] }).o.slice(0, 2));
    };
    const B = some(), S = some(), then = stepOf(B, S);
    let off = 0;
    for (const kind of P.kinds) { const a = stepOf(inCopy(B, kind), inCopy(S, kind)); inCopy(then, kind).forEach((v, tile) => { off = Math.max(off, Math.hypot(a[tile][0] - v[0], a[tile][1] - v[1])); }); }
    assert.ok(off < 1e-4, `${sig} ${law}: the step of a copy is ${off.toFixed(3)} off the copy of the step`);
    if (num[3]) taking.push(`${sig} ${law}`);
  }
  // (and they do take turns, also there)
  assert.ok(['632 c2.1.0', '333 c3.1.1_t3.1.1', '442 g0.2_c4.1.1', '632 g0.3_c6.1.2', '632 g0.2_c6.1.2', 'o g0.2_c8.1.0'].every((v) => taking.includes(v)), taking.join(', '));
});

test('in the picture a copy shows what the piece shows, in its own colors, as much later as it costs, and backwards where its time turns round', () => {
  const sh = shader(FIELD_FS.E);
  for (const [sig, law] of [...LAWS, ...STEPS]) for (const { id, look } of EQUATIONS) {
    const { model, base, tc } = on(sig, law), set = buildFields(model, base, tc, { equation: id, size: 1, shape: null }), { piece: P, inks, K, shows } = set, w = 32, h = 32;
    const tones = (dark, p) => Array.from({ length: 8 }, (_, c) => toneOf(look, dark, inks[p ? p[c] ?? c : c] ?? { a: [0, 0, 0], b: [0, 0, 0] }, K));
    for (const dark of [1, 0]) {
      sh.set({
        ...toldOf(set, !!dark), uAcross: shows, uCells: [w, h], uGrid: [0, 0, 1 / w, 0], uWave: 0.3, uPiece: 1, uDark: dark, uDpr: 1, uEven: [0.5, 0.5, 0.5],
        uKinds: kindsOf(P), uKindCount: P.N, uField: anyFields(w, h, shows, 1), uSlope: anyFields(w, h, shows, 2), uSpread: () => [0.35, 0.3, 0.35, 0.8], uRest: () => [0.2, 0, 0, 0],
      });
      const shown = (z, kind, phase, p = null) => { sh.set({ uPhase: [Math.cos(phase), Math.sin(phase)], uTone: tones(!!dark, p) }); return sh.call('shown', z, kind, 1e-4, 1, 1, 1); };
      let off = 0, lit = 0, late = 0;
      P.kinds.forEach(({ r, whole: { t, p } }, vi) => {
        for (const [z, s] of [[[0.31, 0.62], 0.13], [[0.74, 0.22], 0.71]]) {
          // (the law: at g x and the moment s what stands at x at the moment s − τ, or where time turns round at τ − s, its colors changed)
          const there = shown(z, vi, TAU * s), here = shown(z, 0, TAU * (r ? t - s : s - t), P.colors > 1 ? p : null);
          for (let i = 0; i < 3; i++) { off = Math.max(off, Math.abs(there[i] - here[i])); lit = Math.max(lit, there[i]); }
          // (and a beat later every color is so many on)
          if (P.beats < 2) continue;
          const next = shown(z, vi, TAU * (s + 1 / P.beats)), now = shown(z, vi, TAU * s, Array.from({ length: K }, (_, c) => (c + P.step) % K));
          for (let i = 0; i < 3; i++) late = Math.max(late, Math.abs(next[i] - now[i]));
        }
      });
      assert.ok(off < 2e-4 && lit > 0.05, `${id} on ${sig} ${law}, ${dark ? 'dark' : 'light'}: ${off.toExponential(1)} off, of ${lit.toFixed(2)}`);
      assert.ok(late < 2e-4, `${id} on ${sig} ${law}, ${dark ? 'dark' : 'light'}: a beat later the colors are ${late.toExponential(1)} from the next ones`);
    }
  }
});

/** The pictures that the card reads of a set, softly: `at`, four numbers a texel, W wide. */
const pictureOf = (at, W, h) => {
  const px = (i, j) => { const o = 4 * (Math.max(0, Math.min(h - 1, j)) * W + Math.max(0, Math.min(W - 1, i))); return [0, 1, 2, 3].map((e) => at[o + e]); };
  return Object.assign(([u, v]) => { const x = u * W - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, [a, b, c, d] = [px(i, j), px(i + 1, j), px(i, j + 1), px(i + 1, j + 1)]; return a.map((_, e) => (1 - g) * ((1 - f) * a[e] + f * b[e]) + g * ((1 - f) * c[e] + f * d[e])); }, { size: [W, h] });
};

test('the Quantum as it comes out: its picture goes on over every wall at every moment, whatever that costs, with every wave that it has in sight', () => {
  // (of its four waves on ∗442, with mirrors that change the colors and turn time round, two were not shown, and the picture was cut along the mirrors at every moment but two)
  const sh = shader(FIELD_FS.E);
  for (const [sig, law] of [...LAWS, ...STEPS]) {
    const { model, base, tc } = on(sig, law), set = carryFields(null, buildFields(model, base, tc, { equation: 'quantum', size: 1.3, shape: null })), { piece: P, grid: { w, h, x0, y0, dx }, shows, K } = set;
    if (P.kind !== 'E') continue;
    const states = set.states(set.grid);
    while (!states.run(100));
    const tex = pictureOf(states.picture(), w * shows, h);
    sh.set({ ...toldOf(set, true), uAcross: shows, uCells: [w, h], uGrid: [x0, y0, dx, 0], uDark: 1, uDpr: 1, uEven: [0, 0, 0], uKinds: kindsOf(P), uKindCount: P.N, uField: tex, uSlope: tex, uSpread: tex });
    let cut = 0, within = 0, seenAt = 0, white = 0, all = 0;
    for (const phase of [0.4, 1.9, 3.3, 5.2]) {
      sh.set({ uPhase: [Math.cos(phase), Math.sin(phase)] });
      // (where one mirror changes the colors and another turns time round a color has four fields: at the full light of each a third of the picture was white, and blue and orange were hardly told apart. A reader's find, Thu 31 Dec 2026)
      for (let i = 0; i < 90; i++) { const a = 2.399963 * i, r = 0.9 * P.size * Math.sqrt((i + 0.5) / 90), it = homeOf(P, [r * Math.cos(a), r * Math.sin(a), 1]), c = sh.call('shown', placeOf('E', it.x), it.vi, 1e-4, 1, 1, 1); all++; if (Math.min(c[0], c[1], c[2]) > 0.8) white++; }
      const colorAt = (x) => { const it = homeOf(P, x); return sh.call('shown', placeOf('E', it.x), it.vi, 1e-4, 1, 1, 1); }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      for (const { w: [a, b] } of P.walls) for (const along of [-0.21, 0.04, 0.17]) {
        const l = Math.hypot(a, b), at = (d) => [0.5 * a + ((d * a) / l - (along * b) / l) * P.size, 0.5 * b + ((d * b) / l + (along * a) / l) * P.size, 1];
        cut += far(colorAt(at(-0.004)), colorAt(at(0.004))); within += far(colorAt(at(-0.02)), colorAt(at(-0.012))); seenAt++;
      }
    }
    // (more colors than two are white by themselves where they meet)
    assert.ok(K > 2 || white / all < 0.12, `${sig} ${law}: ${(100 * white / all).toFixed(0)} % of the picture is white`);
    // (no more over a wall than beside it: with a family that comes over it some beats late, and is taken for one that does not, twice as much)
    assert.ok(cut / seenAt < 0.01 + 1.4 * (within / seenAt), `${sig} ${law}: ${(cut / seenAt).toFixed(3)} over the walls, ${(within / seenAt).toFixed(3)} beside them`);
  }
});

test('the water that the Pool\'s light comes of stands as high in the middle of a surface with funnels as in that of any other', () => {
  // (the light goes by the water beside its mean. By the surface's own measure a funnel is nearly all of it, and the waves that run out there grow lower with every step: the middle of 222f stood four times as high as that of oo, and its light was
  // a few white blots. Seen on the sheets of the calm Pool, Sat 2 Jan 2027. Here waves that are as high everywhere, and in a funnel as low as what spreads out is)
  const power = shader(READ_FS.power), crest = shader(READ_FS.crest), stands = (sig) => {
    const { model, base } = on(sig, ''), set = buildFields(model, base, null, { equation: 'pool', size: 1, shape: null }), { w, h, x0, y0, dx, map } = set.grid, hasFunnel = sig.includes('f'), far = (i, j) => { const r = Math.hypot(x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dx); return set.kind === 'H' ? 2 * Math.atanh(Math.min(0.9999, r)) : 0; };
    const state = Object.assign(([i, j]) => { const a = 0.9 * i + 0.4 * j, much = hasFunnel ? Math.exp(-0.5 * Math.max(0, far(i % w, j) - 1)) : 1; return [much * Math.cos(a), much * Math.sin(a), 0, 0]; }, { size: [w * set.tiles, h] }), told = { uMap: Object.assign(([i, j]) => map.slice(4 * (j * w + i), 4 * (j * w + i) + 4), { size: [w, h] }), uState: state, uGrid: [x0, y0, dx, set.kind === 'H' ? -1 : set.kind === 'S' ? 1 : 0], uTiles: [w, set.tiles, 1], uBacks: 1, uWaters: 1, uWaves: 1, uNum: [0, 0, 0, 0].map(() => [0, 0, 0, 0]) }, mean = [0, 0, 0, 0];
    power.set(told);
    for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) power.run({ gl_FragCoord: [i + 0.5, j + 0.5, 0, 1] }).o.forEach((v, e) => { mean[e] += v; });
    crest.set({ ...told, uPower: () => mean, uSquares: () => [0, 0, 0, 0] });
    let sum = 0, n = 0;
    for (let j = 0; j < h; j += 3) for (let i = 0; i < w; i += 3) if (map[4 * (j * w + i) + 3] === 1 && far(i, j) < 1) { const { o } = crest.run({ gl_FragCoord: [i + 0.5, j + 0.5, 0, 1] }); sum += Math.hypot(o[0], o[1]); n++; }
    return sum / n;
  }, as = stands('oo');
  for (const sig of ['3333', '23i', '632', '*532', '222f', 'ffi', 'f*']) assert.ok(Math.abs(stands(sig) / as - 1) < 0.25, `${sig}: ${(stands(sig) / as).toFixed(2)} times as high as on oo`);
});

test('of a family\'s two waters the second is up as the first goes down, each as strong as the other, whatever lag either has', () => {
  // (stirred half a beat apart they rose together on many surfaces, for a water answers its stir with a lag of its own: the whole picture of oo went dim with every beat. A reader's find, Thu 31 Dec 2026. Here two waves that stand, but for a tenth
  // of each, on a flat grid of their own)
  const w = 20, h = 20, TILES = 2, W = w * TILES, power = shader(READ_FS.power), crest = shader(READ_FS.crest), wave = (i, j, k, turn, much) => { const a = Math.cos(k * i + 0.3) * Math.cos(0.7 * k * j), b = 0.1 * Math.sin(k * i) * Math.cos(0.5 * k * j), c = Math.cos(turn), s = Math.sin(turn); return [much * (c * a - s * b), much * (s * a + c * b), 0, 0]; };
  const square = (list) => list.reduce(([x, y, p], [a, b]) => [x + (a * a - b * b) / list.length, y + (2 * a * b) / list.length, p + (a * a + b * b) / list.length], [0, 0, 0]);
  for (const [first, second, much] of [[0, 0, 1], [0.4, 0.37, 3], [2.1, -0.9, 0.2], [-1.2, 1.5, 1], [0.1, 1.67, 0.6]]) {
    const state = Object.assign(([i, j]) => (i < w ? wave(i, j, 0.62, first, 1) : wave(i - w, j, 0.45, second, much)), { size: [W, h] }), told = { uMap: Object.assign(() => [0, 0, 0, 1], { size: [w, h] }), uState: state, uGrid: [0, 0, 0.1, 0], uTiles: [w, TILES, 1], uBacks: 1, uWaters: 2, uWaves: 1, uNum: [0, 0, 0, 0].map(() => [0, 0, 0, 0]) };
    power.set(told);
    const mean = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const r = power.run({ gl_FragCoord: [i + 0.5, j + 0.5, 0, 1] }); [r.o, r.oSquares].forEach((v, k) => { for (let e = 0; e < 4; e++) mean[k][e] += v[e] / (w * h); }); }
    crest.set({ ...told, uPower: () => mean[0], uSquares: () => mean[1] });
    // (its crests are flattened by how high they are, and not turned: by the phases of what comes out)
    const of = (tile) => { const out = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push(crest.run({ gl_FragCoord: [i + tile * w + 0.5, j + 0.5, 0, 1] }).o.slice(0, 2)); return square(out); }, [a, b] = [of(0), of(1)], [p, q] = [Math.hypot(a[0], a[1]), Math.hypot(b[0], b[1])];
    assert.ok(p / a[2] > 0.8 && q / b[2] > 0.8, 'both stand');
    assert.ok(Math.hypot(a[0] / p + b[0] / q, a[1] / p + b[1] / q) < 0.08, `the first at ${first} and the second at ${second}: together ${Math.hypot(a[0] / p + b[0] / q, a[1] / p + b[1] / q).toFixed(2)} of them swings`);
    assert.ok(Math.abs(a[2] / b[2] - 1) < 0.15, `as strong as one another: ${(a[2] / b[2]).toFixed(2)}`);
  }
});

test('water that goes up and down all at once never leaves the Pool flat: a part of it is a quarter of a round behind, and what comes out keeps to the law', () => {
  // (∗237 with two colors over its mirrors: its water stands, and is flat twice in a round. There the picture went out from a full net to an almost even disc, and came back. A reader's find, Sat 2 Jan 2027. Here a wave that stands, but for a fifth of it)
  const crest = shader(READ_FS.crest), N = 40, water = Array.from({ length: N }, (_, n) => { const a = Math.cos(2.4 * n), b = 0.2 * Math.sin(1.7 * n + 0.4), c = Math.cos(0.9), s = Math.sin(0.9); return [c * a - s * b, s * a + c * b]; }), times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
  let evened = 0, left = 0;
  for (const [sig, law] of [['*237', 'c2.1.1.1'], ['632', 'c2.1.0'], ['*442', 't2.r0.r0.r0'], ['*442', 'c2.1.0.0_t2.r0.1.0'], ['*442', 't2.1.r0.r1'], ['632', ''], ['333', 'c3.1.1_t3.1.1'], ['632', 'c6.1.2_t6.1.2'], ['632', 'g0.1_c2'], ['333', 'g0.1_c3.1.1']]) {
    const { model, base, tc } = on(sig, law), set = buildFields(model, base, tc, { equation: 'pool', size: 1, shape: null }), P = set.its ?? set.piece, num = [0, 1, 2, 3].map((i) => set.num.slice(4 * i, 4 * i + 4));
    // (a copy has the water of the piece at home, so much later, and turned over where its time runs back; and the card is told the means of what the piece has)
    const inCopy = ([a, b], { t, r }) => times([Math.cos(TAU * t), -Math.sin(TAU * t)], [a, r ? -b : b]), high = water.reduce((s, [a, b]) => s + (a * a + b * b) / N, 0), square = water.reduce(([x, y], [a, b]) => [x + (a * a - b * b) / N, y + (2 * a * b) / N], [0, 0]);
    const read = (b) => { crest.set({ uTiles: [1, 1, 1], uBacks: 1, uWaters: 1, uNum: num, uPower: () => [high, 1, high, 1], uSquares: () => [...square, ...square], uState: Object.assign(() => [...b, 0, 0], { size: [1, 1] }) }); return crest.run({ gl_FragCoord: [0.5, 0.5, 0, 1] }).o.slice(0, 2); };
    let off = 0; const strong = Array.from({ length: 24 }, () => 0);
    for (const k of P.kinds) for (const b of water.slice(0, 12)) { const there = read(inCopy(b, k)), want = inCopy(read(b), k); off = Math.max(off, Math.hypot(there[0] - want[0], there[1] - want[1])); }
    assert.ok(off < 1e-4, `${sig} ${law}: in a copy the water is ${off.toExponential(1)} from the copy of the water`);
    // (how high it stands in the whole picture, at each moment)
    for (const k of P.kinds) for (const b of water) { const c = read(inCopy(b, k)); strong.forEach((_, m) => { strong[m] += times(c, [Math.cos(TAU * m / 24), Math.sin(TAU * m / 24)])[0] ** 2; }); }
    const least = Math.sqrt(Math.min(...strong) / Math.max(...strong));
    if (P.beats < 2) { assert.ok(least > 0.45, `${sig} ${law}: at its lowest the water is ${least.toFixed(2)} of its highest`); evened++; }
    else { const c = read(water[3]), l = Math.hypot(...water[3]); assert.ok(Math.abs(times(c, [water[3][0] / l, -water[3][1] / l])[1]) < 1e-6, `${sig} ${law}: where a beat moves the colors on it is left as it is`); left++; }
  }
  assert.ok(evened === 8 && left === 2);
});

test('over a center that the crests go round about the Pool\'s light goes out, in every copy alike, and it goes out at no other', () => {
  // (what stirs the water there bends it far more than any wave does: where a beat moves the colors on each such center was a white star with a dark hole in every petal. A reader's find, Sat 2 Jan 2027)
  for (const [sig, law, out] of [['333', 'g0.1_c3.1.1', 3], ['442', 'g0.1_c4.1.1', 3], ['332', 'g0.1_c3.1.2', 2], ['3333', 'g0.1_c3.1.1.1', 3], ['632', 'g0.2_c6.1.2', 3], ['632', 'g0.1_c6.1.2', 3], ['333', 't3.1.1', 3], ['23i', 'g0.1_c3.1.0', 1], ['2222', 'g0.1_c4', 0], ['632', 'g0.1_c6', 0], ['632', 'c2.1.0', 0], ['*442', 'c2.1.1.1', 0], ['oo', '', 0]]) {
    const { model, base, tc } = on(sig, law), set = carryFields(null, buildFields(model, base, tc, { equation: 'pool', size: 1, shape: null })), { piece: P, sources, wave, grid: { w, h, x0, y0, dx, map }, begin: { pins }, tiles, ways } = set, W = w * tiles * ways, dimAt = (i, j) => pins[4 * (j * W + i) + 3];
    const centers = sources.filter((s) => s.kind === 'cone' && !s.tip), dims = centers.map(({ x }) => { const [a, b] = placeOf(P.kind, x); let most = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (map[4 * (j * w + i) + 3] > 0.5 && Math.hypot(x0 + (i + 0.5) * dx - a, y0 + (j + 0.5) * dx - b) < 1.5 * dx) most = Math.max(most, dimAt(i, j)); return most; });
    assert.equal(dims.filter((v) => v > 0.9).length, out, `${sig} ${law}: ${dims.map((v) => v.toFixed(2)).join()} of the light is out over its centers`);
    assert.ok(dims.every((v) => v > 0.9 || v < 0.05), `${sig} ${law}: ${dims}`);
    // (and the card is asked how far it is out there where it is so anywhere, and of no other surface)
    assert.equal(set.begin.rests, pins.some((v, i) => i % 4 === 3 && v > 0), `${sig} ${law}`);
    // (and a texel beside the piece has as much of it as its home; no wider than half a wave all told)
    let off = 0, dark = 0, all = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = 4 * (j * w + i), c = map[o + 3]; if (c > 0.5) { all++; if (dimAt(i, j) > 0.5) dark++; } else if (c > -0.5) { const p = Math.round(map[o]), q = Math.round(map[o + 1]); if (map[4 * (q * w + p) + 3] > 0.5) off = Math.max(off, Math.abs(dimAt(i, j) - dimAt(p, q))); } }
    assert.ok(off < 0.12, `${sig} ${law}: beside the piece ${off.toFixed(2)} more or less than at home`); assert.ok(out || sig === '23i' || dark === 0); assert.ok(dark / all < 0.35, `${sig} ${law}: ${(100 * dark / all).toFixed(0)} % of the piece`); assert.ok(wave > 0);
  }
});

test('a line of the Pool\'s light has all of its light on the pixels about it, however thin it is and wherever it lies between two of them', () => {
  // (made dimmer the quicker the water's lens changes, a line as thin as a pixel had a fifth of its light, and was a row of dots where it ran aslant: seen on the rims of the rings, Thu 31 Dec 2026)
  let D = 0;
  const [SUN, OVER] = ['SUN', 'OVER'].map((name) => Number(new RegExp(`const float ${name} = ([\\d.]+);`).exec(FIELD_FS.E)[1])), light = glsl(FIELD_FS.E, { SUN, OVER }), of = 12;
  for (const quick of [0.05, 0.3, 1, 3]) {
    // (the lens goes through nothing at a place between two pixels, and changes by `quick` from each to the next; the other way the water does not bend. Still water has a light of 1)
    const soft = SUN * Math.hypot(1, SUN), whole = ((1 + SUN * SUN) * 2 * Math.asinh((40.5 * quick) / soft)) / quick, sums = Array.from({ length: of }, (_, k) => {
      let sum = 0;
      for (let i = -40; i <= 40; i++) sum += beside((way) => { D = quick * (i + k / of - 0.5 + (way === 1 ? 1 : 0)); }, () => light('gathered', [D, 1]));
      return sum;
    });
    const mean = sums.reduce((a, b) => a + b) / of;
    assert.ok(Math.abs(mean / whole - 1) < 0.02, `${quick} a pixel: ${(mean / whole).toFixed(3)} of the light`);
    for (const s of sums) assert.ok(Math.abs(s / whole - 1) < 0.2, `${quick} a pixel: ${(s / whole).toFixed(2)} of the light where the line lies ${sums.indexOf(s)} twelfths over`);
  }
});
