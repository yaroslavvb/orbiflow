// fields-law.test.js — the law of "Time + Color" in the Waves as the card works them out: the shaders' own text, run in Node (_glsl-card.js). Over a wall a state is what the processor has of the law (field-start.js), and in the picture a
// copy shows what the piece at home shows: its colors changed, as much later as it costs, and backwards where its time turns round. For every look that an equation of the table has (src/fields.js), with fields that are any at all: so the law
// does not hang on how a field came out.
//
// His ask of Wed 30 Dec 2026: "Differential equations that obey the color and time symmetries".
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { homeOf, placeOf } from '../src/field-piece.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { STEPS_FS } from '../src/field-equations.js';
import { FIELD_FS } from '../src/field-shaders.js';
import { EQUATIONS, buildFields, carryFields } from '../src/fields.js';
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
/** The rows of the kinds of copies, as field-gl.js tells them to the card. */
function kindsOf({ kinds, n }) {
  const rows = kinds.map(({ t, r, p, f }) => [[Math.cos(TAU * t), -Math.sin(TAU * t), r + 2 * f, n > 1 ? p[0] / n : 0], [0, 1, 2, 3].map((i) => (n > 1 ? p[i] ?? i : i)), [4, 5, 6, 7].map((i) => (n > 1 ? p[i] ?? i : i))]);
  return Object.assign((at) => rows[at[1]][at[0]], { size: [3, kinds.length] });
}
const LAWS = [['632', 't2.1.0'], ['333', 't3.1.1'], ['632', 'c2.1.0'], ['333', 'c3.1.1'], ['*442', 'c2.1.1.1'], ['*442', 't2.r0.r0.r0'], ['333', 'c3.1.1_t3.1.1'], ['22*', 't2.r0.0.0'], ['*', 'c2.1_t2.r0'], ['*442', 'c2.1.1.1_t2.r0.r0.r0'], ['2222', 'c4.2.0.2'], ['*333', 'p3.102.021.210'], ['*442', 'p4.1032.0213.0123_t2.0.1.0'], ['*442', ''],
  // (mirrors that cost half a period: alone, some of them, a single one, so that a center has only mirrors that cost nothing, where time turns round as well, and in the one of three colors that a mirror leaves where it is)
  ['*442', 't2.1.1.1'], ['*442', 't2.1.0.1'], ['*442', 't2.1.0.0'], ['*2222', 't2.1.0.0.0'], ['*442', 't2.1.r0.r1'], ['22*', 't2.1.0.0'], ['*333', 'p3.102.021.210_t2.1.1.1'], ['*632', 't2.1.1.1']];

test('over a wall a state is what it is at home, later, in the colors and of the way that it has there', () => {
  // (the stir of the pool stands on every texel beside the piece too, and there by the processor's own reckoning, test/fields.test.js. A pass of the walls over it with only the piece's own left must bring it back)
  for (const [sig, law] of LAWS.filter(([, l]) => l)) {
    const { model, base, tc } = on(sig, law), set = carryFields(null, buildFields(model, base, tc, { equation: 'pool', size: 1.6, shape: null })), { w, h, map } = set.grid, W = w * set.tiles * set.ways, stir = set.begin.pins, sh = shader(STEPS_FS.wall);
    const own = (i, j) => map[4 * (j * w + (i % w)) + 3] === 1, near = (i, j) => { let n = 0; for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) if (own(i + a, j + b)) n++; return n; };
    sh.set({
      uTiles: [w, set.tiles, set.ways], uBacks: set.ways / set.sides, uNum: Array(4).fill([0, 0, 0, 0]), uKinds: kindsOf(set.piece), uMap: Object.assign(([i, j]) => map.slice(4 * (j * w + i), 4 * (j * w + i) + 4), { size: [w, h] }),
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

test('in the picture a copy shows what the piece shows, in its own colors, as much later as it costs, and backwards where its time turns round', () => {
  const sh = shader(FIELD_FS.E);
  for (const [sig, law] of LAWS) for (const { id, look } of EQUATIONS) {
    const { model, base, tc } = on(sig, law), set = buildFields(model, base, tc, { equation: id, size: 1, shape: null }), { piece: P, inks, extra, K, seen, sides, used, shows } = set, w = 32, h = 32;
    const tones = (p) => Array.from({ length: 8 }, (_, c) => inks[p ? p[c] ?? c : c]?.a ?? [0, 0, 0]);
    for (const dark of [1, 0]) {
      sh.set({
        uLook: look, uInks: K, uWays: seen, uBacks: seen / sides, uUsed: used, uAcross: shows, uCells: [w, h], uGrid: [0, 0, 1 / w, 0], uWave: 0.3, uPiece: 1, uDark: dark, uDpr: 1, uEven: [0.5, 0.5, 0.5], uGoldless: K > 3 ? 1 : 0, uExtra: [extra?.[0] ?? 0, extra?.[1] ?? 0],
        uKinds: kindsOf(P), uKindCount: P.N, uField: anyFields(w, h, shows, 1), uSlope: anyFields(w, h, shows, 2),
      });
      const shown = (z, kind, phase, p = null) => { sh.set({ uPhase: [Math.cos(phase), Math.sin(phase)], uTone: tones(p) }); return sh.call('shown', z, kind, 1e-4, 1, 1, 1); };
      let off = 0, lit = 0;
      P.kinds.forEach(({ t, r, p }, vi) => {
        for (const [z, s] of [[[0.31, 0.62], 0.13], [[0.74, 0.22], 0.71]]) {
          // (the law: at g x and the moment s what stands at x at the moment s − τ, or where time turns round at τ − s, its colors changed)
          const there = shown(z, vi, TAU * s), here = shown(z, 0, TAU * (r ? t - s : s - t), P.n > 1 ? p : null);
          for (let i = 0; i < 3; i++) { off = Math.max(off, Math.abs(there[i] - here[i])); lit = Math.max(lit, there[i]); }
        }
      });
      assert.ok(off < 2e-4 && lit > 0.05, `${id} on ${sig} ${law}, ${dark ? 'dark' : 'light'}: ${off.toExponential(1)} off, of ${lit.toFixed(2)}`);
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
  for (const [sig, law] of LAWS) {
    const { model, base, tc } = on(sig, law), set = carryFields(null, buildFields(model, base, tc, { equation: 'quantum', size: 1.3, shape: null })), { piece: P, grid: { w, h, x0, y0, dx }, shows, seen, sides, used, K } = set;
    if (P.kind !== 'E') continue;
    const states = set.states(set.grid), tones = Array.from({ length: 8 }, (_, c) => set.inks[c % set.inks.length].a);
    while (!states.run(100));
    const tex = pictureOf(states.picture(), w * shows, h);
    sh.set({ uLook: set.look, uInks: K, uWays: seen, uBacks: seen / sides, uUsed: used, uAcross: shows, uCells: [w, h], uGrid: [x0, y0, dx, 0], uWave: set.wave, uPiece: P.size, uDark: 1, uDpr: 1, uEven: [0, 0, 0], uGoldless: 0, uExtra: set.extra, uKinds: kindsOf(P), uKindCount: P.N, uField: tex, uSlope: tex, uTone: tones });
    let cut = 0, within = 0, seenAt = 0;
    for (const phase of [0.4, 1.9, 3.3, 5.2]) {
      sh.set({ uPhase: [Math.cos(phase), Math.sin(phase)] });
      const colorAt = (x) => { const it = homeOf(P, x); return sh.call('shown', placeOf('E', it.x), it.vi, 1e-4, 1, 1, 1); }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      for (const { w: [a, b] } of P.walls) for (const along of [-0.21, 0.04, 0.17]) {
        const l = Math.hypot(a, b), at = (d) => [0.5 * a + ((d * a) / l - (along * b) / l) * P.size, 0.5 * b + ((d * b) / l + (along * a) / l) * P.size, 1];
        cut += far(colorAt(at(-0.004)), colorAt(at(0.004))); within += far(colorAt(at(-0.02)), colorAt(at(-0.012))); seenAt++;
      }
    }
    assert.ok(cut / seenAt < 0.05 + 2.5 * (within / seenAt), `${sig} ${law}: ${(cut / seenAt).toFixed(3)} over the walls, ${(within / seenAt).toFixed(3)} beside them`);
  }
});

test('a line of the Pool\'s light has all of its light on the pixels about it, however thin it is and wherever it lies between two of them', () => {
  // (made dimmer the quicker the water's lens changes, a line as thin as a pixel had a fifth of its light, and was a row of dots where it ran aslant: seen on the rims of the rings, Thu 31 Dec 2026)
  let D = 0;
  const [FINEST, OVER] = /const float FINEST = ([\d.]+), OVER = ([\d.]+);/.exec(FIELD_FS.E).slice(1).map(Number), light = glsl(FIELD_FS.E, { FINEST, OVER }), of = 12;
  for (const quick of [0.05, 0.3, 1, 3]) {
    // (the lens goes through nothing at a place between two pixels, and changes by `quick` from each to the next)
    const whole = (2 * Math.asinh((40.5 * quick) / FINEST)) / quick, sums = Array.from({ length: of }, (_, k) => {
      let sum = 0;
      for (let i = -40; i <= 40; i++) sum += beside((way) => { D = quick * (i + k / of - 0.5 + (way === 1 ? 1 : 0)); }, () => light('gathered', D));
      return sum;
    });
    const mean = sums.reduce((a, b) => a + b) / of;
    assert.ok(Math.abs(mean / whole - 1) < 0.02, `${quick} a pixel: ${(mean / whole).toFixed(3)} of the light`);
    for (const s of sums) assert.ok(Math.abs(s / whole - 1) < 0.2, `${quick} a pixel: ${(s / whole).toFixed(2)} of the light where the line lies ${sums.indexOf(s)} twelfths over`);
  }
});
