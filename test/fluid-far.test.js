// The far part of the pressure (src/fluid-far-gl.js, src/fluid-far-shaders.js): the rounds of the pressure reach a few texels, and what they left was of long
// waves. Where some jets blow and others catch it was the fluid that went over from the copies of the one kind into those of the other. Its two shaders are run
// here, text and all (_glsl.js), on flows that are given by a formula. (Which prints have it: test/fluid-sphere-turn.test.js, on the card that keeps account.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { ONE_SQUARE } from './_fluid-card.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { setLen, setTw } from '../src/model.js';
import { FAR_GRID, farSide, sheetSteps, sheetSize, createFarGL } from '../src/fluid-far-gl.js';
import { FAR_PLACES, FAR_PROGRAMS, FAR_REACH } from '../src/fluid-far-shaders.js';
import { cubeDirJS } from '../src/fluid-sphere-gl.js';
import { dot3, norm3 } from '../src/gl-math.js';
import { FAMOUS } from '../src/famous-data.js';

const run = Object.fromEntries(['surplusE', 'farE', 'farH', 'placesH', 'ballSurplus1', 'ballFar1'].map((name) => [name, glsl(FAR_PROGRAMS[name][1])]));
/** A picture of w by h numbers that goes round, read between its cells as a card reads it. */
function sheet(w, h, of) {
  const kept = new Map(), cell = (i, j) => { const a = ((i % w) + w) % w, b = ((j % h) + h) % h, k = b * w + a; if (!kept.has(k)) kept.set(k, of(a, b)); return kept.get(k); };
  return { at([u, v]) { const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j; return [(1 - b) * ((1 - a) * cell(i, j) + a * cell(i + 1, j)) + b * ((1 - a) * cell(i, j + 1) + a * cell(i + 1, j + 1)), 0, 0, 1]; } };
}
const nothing = { at: () => [0, 0, 0, 1] };
/** What each of its programs is told on the piece `d`, over a flow of `res` cells a side, and what comes of it: { surplus, far, places, out }. */
function laid(d, res) {
  const told = {}, gl = new Proxy({}, { get: (_, k) => (/^uniform/.test(k) ? ([name, on], ...v) => { (told[name] ||= {})[on] = v.length > 1 ? v : v[0]; } : () => ({})) });
  const program = (name) => ({ prog: {}, u: new Proxy({}, { get: (_, on) => [name, on] }) }), createFbo = (w, h) => ({ w, h, attach: () => 0 }), fmt = { internal: 'R16F' };
  const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.96, d.rBox || 0.96];
  const ctx = { ...ONE_SQUARE, SIM_RES: res, scalarFmt: fmt, lutFmt: fmt, velFbo: { read: createFbo(1, 1) }, pressureFbo: { read: createFbo(1, 1) }, blit() {}, domainBox: () => ({ cx: c[0], cy: c[1], hx: h[0], hy: h[1] }) };
  const out = createFarGL({ gl, createFbo }).lay(ctx, d, program);
  return { ...told, out, half: h };
}
/** So much of the wave [m, n] of a flat piece (crests along each of its sides) is taken off a flow that parts as it does, with what its programs are told there. */
function shareOf(d, { surplus, far, out }, [m, n], places = 24) {
  const { inv } = d, [w, h] = far.uRes, [a, b, c, e] = surplus.uSteps, k = [2 * Math.PI * (m * inv[0] + n * inv[2]), 2 * Math.PI * (m * inv[1] + n * inv[3])], k2 = k[0] ** 2 + k[1] ** 2;
  const flow = { at: ([u, v]) => { const x = -Math.cos(2 * Math.PI * (m * u + n * v)) / k2; return [x * k[0], x * k[1], 0, 1]; } };
  const parts = sheet(w, h, (i, j) => run.surplusE({ ...surplus, uVelocity: flow, uPressure: nothing }, [i + 0.5, j + 0.5]).o[0]);
  let along = 0, all = 0, off = 0;
  for (let i = 0; i < places; i++) {
    const at = [((i * 7) % w + 0.5) / w, ((i * 5 + (i * 7 - (i * 7) % w) / w) % h + 0.5) / h], uv = [a * at[0] + c * at[1], b * at[0] + e * at[1]], wave = Math.sin(2 * Math.PI * (m * uv[0] + n * uv[1]));
    // (the flow's own step reads it by the piece's coordinates)
    const back = [out.steps[0] * uv[0] + out.steps[1] * uv[1], out.steps[2] * uv[0] + out.steps[3] * uv[1]];
    assert.ok(Math.hypot(back[0] - at[0], back[1] - at[1]) < 1e-9);
    const p = run.farE({ ...far, uSurplus: parts }, [at[0] * w, at[1] * h]).o[0];
    along += wave * p; all += wave * wave; off = Math.max(off, Math.abs(p));
  }
  return { share: -k2 * along / all, off: off * k2, crest: 2 * Math.PI / Math.sqrt(k2) / Math.sqrt(Math.abs(d.e1[0] * d.e2[1] - d.e1[1] * d.e2[0]) / (w * h)) };
}

test('on a flat piece it takes a part of every long wave off, the larger the shorter the wave, and never more than there is of it', () => {
  // (a flow that parts as sin(κ·x): the pressure that would take it all off is −sin / κ². `share`: how much of that is given)
  const e = [[1, 0], [0.3, 0.9]], det = e[0][0] * e[1][1] - e[0][1] * e[1][0], d = { kind: 'E', e1: e[0], e2: e[1], inv: [e[1][1] / det, -e[1][0] / det, -e[0][1] / det, e[0][0] / det], syms: [1] }, told = laid(d, 256), rows = [];
  assert.deepEqual(told.far.uRes, [17, 16]);
  for (const wave of [[1, 0], [1, 1], [2, 1], [4, 1], [5, 3], [0, 8]]) {
    const { share, off, crest: long } = shareOf(d, told, wave);
    rows.push([long, share]);
    assert.ok(share > -0.02 && share < 1.05, `a wave of ${long.toFixed(1)} of its cells: ${share.toFixed(2)} of it is taken off`);
    assert.ok(off < 1.2, 'and nothing else is made');
  }
  const near = (lo, hi) => rows.filter(([w]) => w >= lo && w < hi).map((r) => r[1]);
  assert.ok(near(15, 99).every((x) => x > 0.25), `the longest: ${near(15, 99)}`);
  assert.ok(near(3.5, 12).every((x) => x > 0.5), `waves of 3.5 to 12 cells: ${near(3.5, 12)}`);
  // (a wave of two cells is the rounds' own: on the sheet it could be taken for a long one)
  assert.ok(near(1, 2.5).every((x) => Math.abs(x) < 0.05), `and of two: ${near(1, 2.5)}`);
});

test('and so it does on a piece that is long or slanted, by a slider or by an offset: a texel of its sheet is about as high as it is long', () => {
  // (Read in the code on Sat 26 Dec 2026: the sheet had as many texels up as along. On o at Length 5, twelve times as long as it is high, the circle was larger than that height, and of the
  //  waves of three crests up it 2.6 times as much was taken off as there was: they came back each time larger, and the picture broke into blocks. `long`: texels, one beside the other)
  const fed = [];
  let tried = 0, long = 0, bent = 90, squares = 0, waves = 0, most = 0;
  for (const res of [128, 160, 256]) for (const [sig, texts] of [['o', ['', 't12.1.0', 't5.2.1']], ['2222', ['', 't2.1.1.1']], ['**', ['', 't8.0.0.1']], ['*x', ['', 't12.0.1']], ['xx', ['', 't8.1.5']], ['22*', ['', 't2.0.1.0']], ['22x', ['', 't4.2.3']], ['*2222', ['', 't2.1.1.1.1']], ['2*22', ['', 't2.1.0.0']], ['ii', ['', 't12.1']], ['i*', ['', 't12.0.1']], ['442', ['', 't4.3.3']], ['632', ['', 't6.1.2']], ['5.', ['']]]) {
    for (const len of [0, 0.8, 2.6, 5]) for (const tw of /^(o|2222|\*\*|xx)$/.test(sig) && len ? [0, 0.33, 0.5] : [0]) for (const text of texts) {
      const m = makeModel(sig); tcClear();
      if (len) setLen(m, 0, len);
      if (tw) setTw(m, 0, tw);
      if (text) { const law = tcParse(text); tcSet({ ...law, sig: tcSigOf(m) }); }
      const d = buildFluidDomain(m), name = `${sig} ${text} Length ${len || 'as it comes'} twist ${tw}, a flow of ${res}`;
      assert.ok(d && d.kind === 'E' && !!text === !!d.tc, name);
      const { sides, p, q } = sheetSteps(d), told = laid(d, res), [w, h] = told.far.uRes, texel = [sides[0] / w, sides[1] / h], cos = Math.abs((p[0] * d.e1[0] + p[1] * d.e2[0]) * (q[0] * d.e1[0] + q[1] * d.e2[0]) + (p[0] * d.e1[1] + p[1] * d.e2[1]) * (q[0] * d.e1[1] + q[1] * d.e2[1])) / sides[0] / sides[1];
      long = Math.max(long, texel[0] / texel[1], texel[1] / texel[0]); bent = Math.min(bent, Math.acos(cos) * 180 / Math.PI); tried++;
      assert.ok(Math.abs(p[0] * q[1] - p[1] * q[0]) === 1 && [...p, ...q].every(Number.isInteger), name);
      assert.ok(w <= res / 2 && h <= res / 2 && w * h <= 0.3 * res * res, `${name}: ${w} by ${h}`);
      // (a piece that is as long as it is high has the sheet that it had)
      if (d.e1 && !text && !len && Math.abs(sides[0] - sides[1]) < 1e-9) { assert.deepEqual([w, h, ...p, ...q], [farSide(Math.sqrt(d.syms.length), res), farSide(Math.sqrt(d.syms.length), res), 1, 0, 0, 1], name); squares++; }
      if (res !== 160 || !(len === 5 || (len === 0.8 && /^22|^2222/.test(sig))) || tw === 0.33) continue;
      // (waves along either of the sheet's own steps, and across both; a shorter one than two and a half texels is not told on it)
      for (const [s, t] of [[1, 0], [0, 1], [2, 0], [0, 3], [3, -1]]) {
        const [a, b, c, e] = told.out.steps, wave = [s * a + t * c, s * b + t * e], { share, crest } = shareOf(d, told, wave, 3);
        if (crest > 2.5) { waves++; most = Math.max(most, share); }
        if (crest > 2.5 && !(share > 0 && share < 1.25)) fed.push(`${name}: of the wave ${s}, ${t}, ${crest.toFixed(1)} texels from crest to crest, ${share.toFixed(2)}`);
      }
    }
  }
  tcClear();
  assert.deepEqual(fed, []);
  assert.ok(tried > 250 && squares > 8 && waves > 100, `${tried} pieces, ${squares} of them squares; ${waves} waves, and ${most.toFixed(2)} of one at most`);
  assert.ok(long < 1.62 && bent > 59.9, `a texel is ${long.toFixed(2)} times as long as it is high at most, and at ${bent.toFixed(1)} degrees at least`);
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
    const uniforms = { uRes: [24, 24], uDomCenter: c, uDomHalf: h, uEnds: [0, 0], uWallCount: d.walls.length, uReach: FAR_REACH * (h[0] + h[1]) / 24, uSurplus: { at: () => [1, 0, 0, 1] }, uWallW: Float64Array.from(d.walls.flatMap(({ w }) => [...w, 0])), uWallInv0: rows(0), uWallInv1: rows(1), uWallInv2: rows(2) };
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
  assert.deepEqual(sheetSize([1, 1], 20, 160, false), [20, 20]);
  assert.deepEqual(sheetSize([0.5, 1.5], 20, 160, false), [10, 30]);
});

test('on every hyperbolic surface of the catalogue the sheet is fine enough where the surface has its area, and where a texel of it is too long to tell a wave by it takes nothing', () => {
  // (on ooo the sheet had twelve texels a side, for it was counted by the length at the disc's middle: a fluid that was left alone went twice as fast after a second. Sat 26 Dec 2026)
  let tried = 0, least = Infinity;
  const closed = [];
  for (const { ascii } of FAMOUS.entries) {
    const m = makeModel(ascii);
    if (m.kind !== 'H') continue;
    tcClear();
    const d = buildFluidDomain(m);
    if (!d) continue;
    const { out, far, half: [hx, hy] } = laid(d, 160), [w, h] = far.uRes, texel = Math.sqrt(4 * hx * hy / (w * h)), long = (r2) => 2 * texel / (1 - r2), arms = d.hasFunnel || d.allCusps?.length > 0;
    assert.ok(out && Math.max(w, h) <= 80 && w * h <= 40 * 40 * 1.1 && Math.abs(Math.log(hx * h / (hy * w))) < 0.06, `${ascii}: ${w} by ${h} on ${hx.toFixed(2)} by ${hy.toFixed(2)}`);
    // (a round piece of that area about the middle ends there. Forty is the most that this grid lets it have)
    if (!arms && Math.max(w, h) < 40) assert.ok(long(d.area / (d.area + 4 * Math.PI)) < 0.45, `${ascii}: a texel of ${w} is ${long(d.area / (d.area + 4 * Math.PI)).toFixed(2)} long there`);
    const [whole, none] = far.uEnds;
    assert.ok(whole > 0 && whole < none && none < 1, `${ascii}: it ends between ${whole.toFixed(2)} and ${none.toFixed(2)}`);
    assert.ok(long(whole) < 0.6 + 1e-9 && long(none) < 1.1 + 1e-9, `${ascii}: it is whole where a texel is ${long(whole).toFixed(2)} long, and none is left where it is ${long(none).toFixed(2)}`);
    // (a cusp and a funnel are soon no wider than a texel. A closed surface that is only large has none: until Sat 26 Dec 2026 two thirds of oooo went without)
    if (arms) assert.ok(none <= 0.62, ascii); else closed.push(none);
    least = Math.min(least, whole); tried++;
  }
  assert.ok(tried > 70, `${tried} surfaces`);
  assert.ok(closed.length > 20 && Math.min(...closed) > 0.8, `where it ends on the closed ones: ${Math.min(...closed).toFixed(2)} at least`);
});
