// The far part of the pressure (src/fluid-far-gl.js, src/fluid-far-shaders.js): the rounds of the pressure reach a few texels, and what they left was of long
// waves. Where some jets blow and others catch it was the fluid that went over from the copies of the one kind into those of the other. Its two shaders are run
// here, text and all (_glsl.js), on flows that are given by a formula. (Which prints have it: test/fluid-sphere-turn.test.js, on the card that keeps account.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { FAR_GRID, farSide, createFarGL } from '../src/fluid-far-gl.js';
import { FAR_PLACES, FAR_PROGRAMS, FAR_REACH } from '../src/fluid-far-shaders.js';
import { cubeDirJS } from '../src/fluid-sphere-gl.js';
import { dot3, norm3 } from '../src/gl-math.js';
import { FAMOUS } from '../src/famous-data.js';

const run = Object.fromEntries(['surplusE', 'farE', 'farH', 'placesH', 'ballSurplus1', 'ballFar1'].map((name) => [name, glsl(FAR_PROGRAMS[name][1])]));
/** A picture of n by n numbers that goes round, read between its cells as a card reads it. */
function sheet(n, of) {
  const kept = new Map(), cell = (i, j) => { const a = ((i % n) + n) % n, b = ((j % n) + n) % n, k = b * n + a; if (!kept.has(k)) kept.set(k, of(a, b)); return kept.get(k); };
  return { at([u, v]) { const x = u * n - 0.5, y = v * n - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j; return [(1 - b) * ((1 - a) * cell(i, j) + a * cell(i + 1, j)) + b * ((1 - a) * cell(i, j + 1) + a * cell(i + 1, j + 1)), 0, 0, 1]; } };
}
const nothing = { at: () => [0, 0, 0, 1] };

test('on a flat piece it takes a part of every long wave off, the larger the shorter the wave, and never more than there is of it', () => {
  // (a flow that parts as sin(κ·x): the pressure that would take it all off is −sin / κ². `share`: how much of that is given)
  const side = 16, e = [[1, 0], [0.3, 0.9]], det = e[0][0] * e[1][1] - e[0][1] * e[1][0], inv = [e[1][1] / det, -e[1][0] / det, -e[0][1] / det, e[0][0] / det], rows = [];
  for (const [m, n] of [[1, 0], [1, 1], [2, 1], [4, 1], [5, 3], [0, 8]]) {
    const k = [2 * Math.PI * (m * inv[0] + n * inv[2]), 2 * Math.PI * (m * inv[1] + n * inv[3])], k2 = k[0] ** 2 + k[1] ** 2;
    const flow = { at: ([u, v]) => { const a = -Math.cos(2 * Math.PI * (m * u + n * v)) / k2; return [a * k[0], a * k[1], 0, 1]; } };
    const uniforms = { uRes: side, uInv: inv, uTexel: 1 / 256, uReach: FAR_REACH * Math.sqrt(det) / side };
    const surplus = sheet(side, (i, j) => run.surplusE({ ...uniforms, uVelocity: flow, uPressure: nothing }, [i + 0.5, j + 0.5]).o[0]);
    let along = 0, all = 0, off = 0;
    for (let i = 0; i < 24; i++) {
      const at = [(i * 7) % side + 0.5, (i * 5) % side + 0.5], wave = Math.sin(2 * Math.PI * (m * at[0] + n * at[1]) / side), p = run.farE({ ...uniforms, uSurplus: surplus }, at).o[0];
      along += wave * p; all += wave * wave; off = Math.max(off, Math.abs(p));
    }
    const share = -k2 * along / all, wave = side / Math.hypot(m, n);
    rows.push([wave, share]);
    assert.ok(share > -0.02 && share < 1.05, `a wave of ${wave.toFixed(1)} of its cells: ${share.toFixed(2)} of it is taken off`);
    assert.ok(off * k2 < 1.2, 'and nothing else is made');
  }
  const near = (lo, hi) => rows.filter(([w]) => w >= lo && w < hi).map((r) => r[1]);
  assert.ok(near(15, 99).every((x) => x > 0.25), `the longest: ${near(15, 99)}`);
  assert.ok(near(3, 12).every((x) => x > 0.5), `waves of 3 to 12 cells: ${near(3, 12)}`);
  // (a wave of two cells is the rounds' own: on the sheet it could be taken for a long one)
  assert.ok(near(1, 2.5).every((x) => Math.abs(x) < 0.05), `and of two: ${near(1, 2.5)}`);
});

test('on the ball too', () => {
  const side = 12, res = 96, share = {};
  // (Legendre's polynomials about an axis that is no axis of the cube's: the flow is their slope, less so much, and it parts as they do)
  const axis = norm3([0.35, 0.8, -0.5]), P = (l, z) => { let a = 1, b = z; if (!l) return 1; for (let n = 1; n < l; n++) [a, b] = [b, ((2 * n + 1) * z * b - n * a) / (n + 1)]; return b; };
  for (const l of [2, 4, 8, 12]) {
    const slope = (z) => (l * (P(l - 1, z) - z * P(l, z))) / Math.max(1e-9, 1 - z * z), k2 = l * (l + 1);
    const flow = { at: (q) => { const x = norm3(q), z = dot3(x, axis), s = -slope(z) / k2; return [s * (axis[0] - z * x[0]), s * (axis[1] - z * x[1]), s * (axis[2] - z * x[2]), 1]; } };
    const kept = new Map(), parts = (x) => { const key = x.map((v) => v.toFixed(3)).join(); if (!kept.has(key)) kept.set(key, P(l, dot3(norm3(x), axis))); return kept.get(key); };
    let worst = 0, along = 0, all = 0, had = 0;
    for (let i = 0; i < 24; i++) {
      const at = [i % 6, (i * 5) % side, (i * 7) % side], x = norm3(cubeDirJS(at[0], (at[1] + 0.5) / side, (at[2] + 0.5) / side)), want = P(l, dot3(x, axis)), u = { uFace: at[0], uRes: side };
      const d = run.ballSurplus1({ ...u, uSimRes: res, uVelocity: flow, uPressure: nothing }, [at[1] + 0.5, at[2] + 0.5]).o[0];
      const p = run.ballFar1({ ...u, uSurplus: { at: (q) => [parts(q), 0, 0, 1] } }, [at[1] + 0.5, at[2] + 0.5]).o[0];
      if (l < 6) worst = Math.max(worst, Math.abs(d - want));
      along += want * p; all += want * want; had += want * d;
    }
    // (the sheet has the mean over a square of two of its cells: of a short wave there is less on it)
    share[l] = -k2 * (along / all) * (had / all);
    assert.ok(worst < 0.2, `l = ${l}: how much the flow parts is off by ${worst.toFixed(3)} of 1`);
    assert.ok(share[l] > 0 && share[l] < 1.05, `l = ${l}: ${share[l].toFixed(2)} of it is taken off`);
  }
  assert.ok(share[4] > 0.25 && share[8] > 0.6, JSON.stringify(share));
});

test('on a hyperbolic piece every place of the circle comes home across the walls', () => {
  // (what parts alike everywhere has a pressure that is alike everywhere, but for the size of the circle and what the sum over sixty places has of the
  //  surface's own area; were a place lost behind a wall, there would be less of it there)
  for (const [sig, text] of [['*642', 't2.0.0.r1'], ['o2', 't2.r0'], ['2223', 't2.0.0.r0']]) {
    const m = makeModel(sig);
    tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const d = buildFluidDomain(m), c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox, d.rBox], rows = (k) => Float64Array.from(d.walls.flatMap(({ gInv }) => [gInv[k], gInv[3 + k], gInv[6 + k], 0]));
    const uniforms = { uRes: 24, uDomCenter: c, uDomHalf: h, uEnds: [0, 0], uWallCount: d.walls.length, uReach: FAR_REACH * (h[0] + h[1]) / 24, uSurplus: { at: () => [1, 0, 0, 1] }, uWallW: Float64Array.from(d.walls.flatMap(({ w }) => [...w, 0])), uWallInv0: rows(0), uWallInv1: rows(1), uWallInv2: rows(2) };
    // (the table: where each place of each texel's circle is at home)
    uniforms.uPlaces = { fetch: ([i, j]) => run.placesH(uniforms, [i + 0.5, j + 0.5]).o };
    const [u, v] = uniforms.uPlaces.fetch([12 * FAR_PLACES[0] + 3, 12 * FAR_PLACES[1] + 4]);
    assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1);
    let tried = 0;
    for (let j = 0; j < 24; j += 3) for (let i = 0; i < 24; i += 3) {
      const x = c[0] + (2 * (i + 0.5) / 24 - 1) * h[0], y = c[1] + (2 * (j + 0.5) / 24 - 1) * h[1], z2 = x * x + y * y;
      if (z2 >= 0.8) continue;
      // (the circle, R of the disc's unit; a source and its sinks weigh as they do in the plane, with 2 / (1 − w²) for the unit there)
      const R = Math.min(0.5 * uniforms.uReach * 2 / (1 - z2), 0.5);
      let want = 0;
      for (let k = 0; k < 5; k++) { const r = (k + 0.5) / 5, m2 = (2 / (1 - R * R * r * r)) ** 2; want += (12 / 60) * R * R * (Math.log(r) + 0.5 - 0.5 * r * r) * r * m2; }
      const got = run.farH(uniforms, [i + 0.5, j + 0.5]).o[0];
      assert.ok(Math.abs(got - want) < 1e-6 * Math.abs(want), `${sig} at ${x.toFixed(2)}, ${y.toFixed(2)}: ${got}, and ${want} is asked`);
      tried++;
    }
    assert.ok(tried > 20, `${sig}: ${tried} places`);
  }
  tcClear();
});

test('a cell of the coarse sheet is a part of the surface\'s own piece, never less than four of the flow\'s, and there are never too few', () => {
  assert.equal(farSide(1, 320), FAR_GRID.across);
  assert.equal(farSide(2, 320), 2 * FAR_GRID.across);
  assert.equal(farSide(100, 320), 80);
  assert.equal(farSide(0.1, 320), FAR_GRID.least);
});

test('on every hyperbolic surface of the catalogue the sheet is fine enough where the surface has its area, and where a texel of it is too long to tell a wave by it takes nothing', () => {
  // (on ooo the sheet had twelve texels a side, for it was counted by the length at the disc's middle: a fluid that was left alone went twice as fast after a second. Sat 26 Dec 2026)
  const told = {}, gl = new Proxy({}, { get: (_, k) => (/^uniform/.test(k) ? (name, ...v) => { told[name] = v.length > 1 ? v : v[0]; } : () => ({})) });
  const program = () => ({ prog: {}, u: new Proxy({}, { get: (_, k) => k }) }), createFbo = (w, h) => ({ w, h, attach: () => 0 });
  let tried = 0, least = Infinity;
  for (const { ascii } of FAMOUS.entries) {
    const m = makeModel(ascii);
    if (m.kind !== 'H') continue;
    tcClear();
    const d = buildFluidDomain(m);
    if (!d) continue;
    const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.96, d.rBox || 0.96], fmt = { internal: 'R16F' };
    const ctx = { SIM_RES: 160, scalarFmt: fmt, lutFmt: fmt, velFbo: { read: createFbo(1, 1) }, pressureFbo: { read: createFbo(1, 1) }, blit() {}, domainBox: () => ({ cx: c[0], cy: c[1], hx: h[0], hy: h[1] }) };
    const out = createFarGL({ gl, createFbo }).lay(ctx, d, program), texel = (h[0] + h[1]) / told.uRes, long = (r2) => 2 * texel / (1 - r2), arms = d.hasIdeal || d.hasFunnel;
    assert.ok(out && told.uRes <= 40, ascii);
    // (a round piece of that area about the middle ends there)
    if (!arms) assert.ok(long(d.area / (d.area + 4 * Math.PI)) < 0.45, `${ascii}: a texel of ${told.uRes} is ${long(d.area / (d.area + 4 * Math.PI)).toFixed(2)} long there`);
    const [whole, none] = told.uEnds;
    assert.ok(whole > 0 && whole < none && none < 1, `${ascii}: it ends between ${whole.toFixed(2)} and ${none.toFixed(2)}`);
    assert.ok(long(whole) < 0.6 + 1e-9 && long(none) < 1.1 + 1e-9, `${ascii}: it is whole where a texel is ${long(whole).toFixed(2)} long, and none is left where it is ${long(none).toFixed(2)}`);
    if (arms) assert.ok(none <= 0.62, ascii);
    least = Math.min(least, whole); tried++;
  }
  assert.ok(tried > 70, `${tried} surfaces`);
});
