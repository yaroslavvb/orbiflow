// fields-walls.test.js — the way home of a pixel of the Waves (src/field-shaders.js): the wall that a place is farthest beyond, looked for four at a time, and the kind of a place so many slides of the plane away, beside the processor's own (src/field-piece.js, homeOf).
//
// His typed ask of Fri 1 Jan 2027: "look at telemetry and fix so that things are faster, reduce skips". The walls one after another were half of the way home.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { KIND_ROW, WALL_FOURS, fieldPiece, homeOf, kindRows, wallFours } from '../src/field-piece.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { FIELD_FS } from '../src/field-shaders.js';
import { buildFields, pictureOf } from '../src/fields.js';
import { apply3 } from '../src/gl-math.js';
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

test('a pixel shows what stands at its home, as the copy that it lies in has it: on the plane with its slides, a strip, a ball and the disc, near and many copies away, under laws whose order tells', () => {
  // (the whole of main() beside the processor's way home and the look asked of that place by itself. Until a reader planted faults in the way home, Fri 1 Jan 2027, no unit test saw a pixel that took the kinds of its walls in the wrong order, left those of its slides
  // out, or was let go a tenth beyond its wall on the disc)
  let seed = 11;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647, W = 16, SIZE = [900, 700], R = 320, field = (k) => Object.assign(([u, v]) => [1, 2, 3, 4].map((e) => 0.8 * Math.sin(5.1 * e * u + 3.7 * v * (k + e) + k)), { size: [W, W] });
  for (const [sig, law] of [['632', 'c6.1.2_t6.1.2'], ['*333', 'p3.102.021.210'], ['*442', 'c2.1.1.1_t2.r0.r0.r0'], ['o', 't6.1.2'], ['2222', 'c4.2.0.2'], ['22x', 't2.1.r1'], ['*ii', 'c2.1.1_t2.r0.r0'], ['332', 'c3.2.1'], ['*432', 'c2.1.1.1'], ['3x', 't6.5'], ['6*32', 'c2.1.1.0'], ['3333', 'p3.201.012.012'], ['*642', 'p3.102.012.012_t2.1.0.1']]) {
    // (and one whose frame stands aslant against the plane's axes, as after a cut)
    const { base } = pieceOn(sig, law), model = makeModel(parseSignature(sig)), set = buildFields(model, Object.assign(base, sig === '2222' ? { scrollAngle: 0.4 } : {}), tcPlanOn(model, base).tc, { equation: 'storm', size: 1, shape: null }), P = set.piece, { kind, N, mul, lat, walls } = P, sh = shader(FIELD_FS[kind]), rows = wallFours(P), kinds = kindRows(P), four = (e) => Array.from({ length: WALL_FOURS }, (_, i) => Array.from(rows.subarray(4 * (WALL_FOURS * e + i), 4 * (WALL_FOURS * e + i) + 4)));
    const inv = [0, 1, 2].map((c) => walls.map(({ gInv, vi }) => [gInv[c], gInv[3 + c], gInv[6 + c], c === 1 ? vi : 0])), wide = 2 * Math.max(...P.ways) * 1.01, dx = wide / W, from = kind === 'H' ? N - 1 : 0, scale = (kind === 'E' ? 60 : R) / (kind === 'E' ? P.size : 1);
    // (the view: the ball and the disc turned and carried off, the plane with its own point in the middle)
    const a = 0.7, [c, s, ch, sh_] = [Math.cos(a), Math.sin(a), Math.cosh(0.9), Math.sinh(0.9)], M = kind === 'S' ? [c, -s, 0, 0.6 * s, 0.6 * c, -0.8, 0.8 * s, 0.8 * c, 0.6] : [ch * c, -s, sh_ * c, ch * s, c, sh_ * s, sh_, 0, ch], byColumns = (m) => [0, 1, 2].map((k) => [m[k], m[3 + k], m[6 + k]]);
    sh.set({
      ...pictureOf(set, true), uEven: [0, 0, 0], uPiece: 1e6, uPhase: [0.8, 0.6], uAcross: set.shows, uCells: [W, W], uGrid: [-wide / 2, -wide / 2, dx, kind === 'H' ? -1 : kind === 'S' ? 1 : 0], uDark: 1, uDpr: 2, uSize: SIZE, uInvPxScale: [0.5, 0.5], uCenter: [450, 350], uRpx: R, uField: field(1), uSlope: field(2),
      uKinds: Object.assign(([i, j]) => Array.from(kinds.subarray(4 * (j * KIND_ROW + i), 4 * (j * KIND_ROW + i) + 4)), { size: [KIND_ROW, N] }), uKindCount: N, uTimes: Object.assign(([i, j]) => [j < N ? mul[N * j + i] : (j === N ? lat.pa : lat.pb)[i] ?? 0, 0, 0, 0], { size: [N, N + 2] }),
      uWallX: four(0), uWallY: four(1), uWallZ: four(2), uWallCount: walls.length, uWallInv0: inv[0], uWallInv1: inv[1], uWallInv2: inv[2], uFrom: from, uMaxFoldSteps: 96, uInradiusCosh: 1, uPicToDom: byColumns(M), uSphereChart: 3, uIntoPiece: byColumns(P.In),
      uScaleE: scale, uVi0: [1, 0, P.at[0], 0], uVi1: [0, 1, P.at[1], 0], uInv: base.inv ?? [0, 0, 0, 0], uE1: base.e1 ?? [0, 0], uE2: base.e2 ?? [0, 0], uFrieze: base.frieze ? 1 : 0, uStripHalf: 1e6, uMiddle: P.at, uAxes: [Math.cos(P.turn), Math.sin(P.turn)], uRound: [lat ? lat.pa.length : 0, lat && !lat.frieze ? lat.pb.length : 0],
    });
    const met = new Set();
    for (let n = 0; n < 90; n++) {
      const at = [Math.floor(1800 * chance()) + 0.5, Math.floor(1400 * chance()) + 0.5, 0, 1], x = (0.5 * at[0] - 450) / (kind === 'E' ? scale : R), y = (0.5 * at[1] - 350) / (kind === 'E' ? scale : R), r2 = x * x + y * y;
      if (kind !== 'E' && r2 > 0.97) continue;
      const place = kind === 'E' ? [Math.cos(P.turn) * x - Math.sin(P.turn) * y, Math.sin(P.turn) * x + Math.cos(P.turn) * y, 1] : apply3(kind === 'S' ? P.In : [1, 0, 0, 0, 1, 0, 0, 0, 1], apply3(M, kind === 'S' ? [2 * x / (1 + r2), 2 * y / (1 + r2), (1 - r2) / (1 + r2)] : [2 * x / (1 - r2), 2 * y / (1 - r2), (1 + r2) / (1 - r2)]));
      const { x: home, vi } = homeOf(P, place), beyond = Math.max(...walls.map(({ w }) => (kind === 'H' ? home[2] - home[2] * w[2] + home[0] * w[0] + home[1] * w[1] : kind === 'S' ? home.reduce((sum, v, e) => sum + v * (w[e] - P.own[e]), 0) : home[0] * w[0] + home[1] * w[1] - 0.5 * (w[0] ** 2 + w[1] ** 2))));
      // (a place on a wall has two homes, and far out on the disc the card has no digits left)
      if (beyond > -1e-3 || place[2] > 200) continue;
      const kindThere = mul[from * N + vi], z = kind === 'E' ? home.slice(0, 2) : [home[0] / (1 + home[2]), home[1] / (1 + home[2])], got = sh.run({ gl_FragCoord: at }).o, want = sh.call('shown', z, kindThere, 1e-4, 1, 1, 1);
      met.add(kindThere);
      assert.ok(got.slice(0, 3).every((v, e) => Math.abs(v - want[e]) < 0.02), `${sig} ${law}: at ${at.slice(0, 2)}, in a copy of the kind ${kindThere}: ${got.slice(0, 3).map((v) => v.toFixed(3))} and not ${want.slice(0, 3).map((v) => v.toFixed(3))}`);
    }
    assert.ok(met.size > 1 || N < 2, `${sig} ${law}: ${met.size} kinds of its ${N} were met`);
  }
});
