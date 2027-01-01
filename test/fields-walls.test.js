// fields-walls.test.js — the way home of a pixel of the Waves (src/field-shaders.js): the wall that a place is farthest beyond, looked for four at a time, and the kind of a place so many slides of the plane away, beside the processor's own (src/field-piece.js, homeOf).
//
// His typed ask of Fri 1 Jan 2027: "look at telemetry and fix so that things are faster, reduce skips". The walls one after another were half of the way home.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { WALL_FOURS, fieldPiece, homeOf, wallFours } from '../src/field-piece.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { FIELD_FS } from '../src/field-shaders.js';
import { shader } from './_glsl-card.js';

afterEach(() => tcClear());

const TAU = 2 * Math.PI;
/** The piece of a surface under a law, or without one. */
function pieceOn(sig, law = '') {
  const model = makeModel(parseSignature(sig)), base = baseFluidDomain(model);
  tcClear();
  if (law) tcSet({ ...tcParse(law), sig: tcSigOf(model) });
  const tc = law ? tcPlanOn(model, base)?.tc : null;
  assert.ok(!law || tc, `${sig} takes ${law}`);
  return { base, P: fieldPiece(base, tc) };
}

test('the wall that a place is farthest beyond is found by fours as one by one, and the way home goes over the same walls: on the plane, a ball and the hyperbolic plane, with few walls and with as many as there can be', () => {
  let seed = 7;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647, met = new Set();
  for (const sig of ['632', '4*2', '*ii', 'o', '2222', '22x', '332', '*235', '*532', '3x', '6*32', '*642', '3333', 'oo', 'ooooooo']) {
    const { P } = pieceOn(sig), { kind, walls, own } = P, rows = wallFours(P), four = (e) => Array.from({ length: WALL_FOURS }, (_, i) => Array.from(rows.subarray(4 * (WALL_FOURS * e + i), 4 * (WALL_FOURS * e + i) + 4))), sh = shader(FIELD_FS[kind]), inv = [0, 1, 2].map((c) => walls.map(({ gInv, vi }) => [gInv[c], gInv[3 + c], gInv[6 + c], c === 1 ? vi : 0]));
    sh.set({ uWallX: four(0), uWallY: four(1), uWallZ: four(2), uWallCount: walls.length, uWallInv0: inv[0], uWallInv1: inv[1], uWallInv2: inv[2], uKindCount: 1 });
    met.add(Math.ceil(walls.length / 4));
    for (let n = 0; n < 150; n++) {
      const a = TAU * chance(), far = 0.2 + 2.2 * chance(), c = Math.cos(a), s = Math.sin(a), x = kind === 'E' ? [far * P.size * c, far * P.size * s, 1] : kind === 'S' ? [Math.sin(far) * c, Math.sin(far) * s, Math.cos(far)] : [Math.sinh(far) * c, Math.sinh(far) * s, Math.cosh(far)];
      const beyond = walls.map(({ w }) => (kind === 'H' ? x[2] - x[2] * w[2] + x[0] * w[0] + x[1] * w[1] : kind === 'S' ? x.reduce((sum, v, e) => sum + v * (w[e] - own[e]), 0) : x[0] * w[0] + x[1] * w[1] - 0.5 * (w[0] ** 2 + w[1] ** 2))), most = Math.max(...beyond), got = sh.call('farthest', x, kind === 'H' ? 1e-5 * x[2] : 1e-6), last = 1e-6 * Math.max(...walls.map(({ w }) => x.reduce((sum, v, e) => sum + Math.abs(v * w[e]), 1)));
      // (of two that are as far, to the card's last digits, either will do)
      if (Math.abs(most) > 1e-4) assert.ok(most < 0 ? got === -1 : got >= 0 && beyond[got] > most - last, `${sig}: wall ${got}, ${beyond[got]} beyond, where the farthest is ${most}`);
      if (kind !== 'S') continue;
      const home = homeOf(P, x).x, [at] = sh.call('homeOf', x, 0);
      // (a place on a wall has two homes)
      assert.ok(Math.hypot(...home.map((v, e) => v - at[e])) < 1e-4 || walls.some(({ w }) => Math.abs(home.reduce((sum, v, e) => sum + v * (w[e] - own[e]), 0)) < 1e-4), `${sig}: home at ${at}, and not ${home}`);
    }
  }
  assert.ok(met.has(1) && met.has(2) && Math.max(...met) > 15, `surfaces with ${[...met].sort((a, b) => a - b)} fours of walls`);
});

test('so many slides of the plane make the kind that the law has for them, either way and however many', () => {
  for (const [sig, law] of [['632', 't2.1.0'], ['333', 'c3.1.1_t3.1.1'], ['2222', 'c4.2.0.2'], ['o', 't6.1.2'], ['*442', 'c2.1.1.1_t2.r0.r0.r0'], ['*ii', 'c2.1.1_t2.r0.r0'], ['o', 'c5.1.2']]) {
    const { P: { N, mul, lat } } = pieceOn(sig, law), sh = shader(FIELD_FS.E), rows = Object.assign(([i, j]) => [j < N ? mul[N * j + i] : (j === N ? lat.pa : lat.pb)[i] ?? 0, 0, 0, 0], { size: [N, N + 2] }), mod = (n, of) => ((n % of) + of) % of;
    sh.set({ uTimes: rows, uKindCount: N });
    for (const n of [0, 1, 2, 3, 5, 7, 11, 40, 333]) for (const m of [n, -n]) for (const [round, row, kinds] of [[lat.pa.length, 0, lat.pa], [lat.frieze ? 0 : lat.pb.length, 1, lat.pb]]) assert.equal(sh.call('slidesOf', m, round, row), kinds[round ? mod(m, round) : 0], `${sig} ${law}: ${m} slides, which come round after ${round}`);
  }
});
