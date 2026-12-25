// The curves of a print are made of straight pieces, and brought near one saw them: the outline of a stone of 3333 or ∗237 was a polygon with corners of ten degrees (found Fri 25 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import { chartGeom } from '../src/chart.js';
import { edgeAt } from '../src/clocks-ball-gl.js';
import { SCROLLS } from '../src/clocks.js';
import { tx } from '../src/hyp.js';
import { makeModel } from '../src/model.js';
import { scrollSpine } from '../src/motifs.js';
import { collars, rims } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { FINE_PX, finerKept, subdivideE2, subdivideH2 } from '../src/smooth.js';
import { subdivideSphereSmooth } from '../src/sphere-cube-faces.js';
import { pick } from '../tools/lib/devices.mjs';

const PLANES = { H: ['3333', '*237', '2223', '23i', 'o2', '2'.repeat(17)], E: ['442', 'o', '*442', '2222', 'ii', '22i'], S: ['532', '*532', 'x', '*33'] };
/** The strands of a print, their fills aside, with the fill that each lies round where it has one. */
function strandsOf(m, print) {
  const got = print === 'chain' ? (m.kind === 'H' ? rims(m, {}, 1.08) : collars(m, 1.08, {})) : printOf(m, {}, print), out = [];
  for (const g of Object.values(got).filter(Boolean)) {
    const list = g.pts ? [Object.assign(g.pts.slice(), { open: g.open, prev: g.prev, next: g.next })] : g.strands ? [...g] : [g];
    list.forEach((p, i) => { if (p && p.length > 2 && p.look !== 'fill') out.push(Object.assign(p, { round: list[i - 1]?.look === 'fill' ? list[i - 1] : null })); });
  }
  return out;
}
const key = (p) => p.join();
/** How far a place lies from the straight piece from a to b, by the plane's own measure. */
const away = { H: (a, b, q) => { const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[1] * b[0] - a[0] * b[1]], l = Math.sqrt(Math.max(0, n[0] ** 2 + n[1] ** 2 - n[2] ** 2)); return l > 1e-9 ? Math.asinh(Math.abs(q[0] * n[0] + q[1] * n[1] - q[2] * n[2]) / l) : 0; },
  E: (a, b, q) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l > 1e-9 ? Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / l : 0; },
  S: (a, b, q) => { const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n); return l > 1e-9 ? Math.abs(q[0] * n[0] + q[1] * n[1] + q[2] * n[2]) / l : 0; } };
const curveOf = { H: (p, within) => subdivideH2(p, within === undefined ? {} : { within }).pts, E: (p, within) => subdivideE2(p, within === undefined ? {} : { within }).pts, S: (p, within = 0) => subdivideSphereSmooth(p, !p.open, 0.02, within) };
/** How far the farthest place of a curve, told by many of its points, lies from the pieces through some of them. */
function farthest(kind, pieces, curve) {
  const at = new Map(pieces.map((p, i) => [key(p), i]));
  let worst = 0, a = null, b = null;
  for (const q of curve) { const i = at.get(key(q)); if (i !== undefined) { a = q; b = pieces[(i + 1) % pieces.length]; } else if (a) worst = Math.max(worst, away[kind](a, b, q)); }
  return worst;
}
/** An iPad's px to the plane's unit at zoom 1, two to a CSS px, where a picture has most of them. */
const PX = { H: 0.47 * 820, E: (0.47 * 820 * 2) / 2.35, S: 0.47 * 820 * 2 };

test('no place of a curve is farther than a quarter of a px from the pieces that it is drawn in, however near a zoom has brought it', () => {
  let was = 0;
  for (const kind of ['H', 'E']) for (const sig of PLANES[kind]) for (const print of ['pebbles', 'rings', 'chain']) for (const p of strandsOf(makeModel(sig), print)) {
    const curve = curveOf[kind](p, 1e-9);
    let before = curveOf[kind](p);
    was = Math.max(was, farthest(kind, before, curve) * PX[kind] * 16);
    for (const zoom of [2, 4.7, 8, 16]) {
      const px = PX[kind] * zoom, pieces = curveOf[kind](p, FINE_PX / 2 ** Math.ceil(Math.log2(px))), has = new Set(pieces.map(key));
      assert.ok(farthest(kind, pieces, curve) * px < 1.05 * FINE_PX, `${sig} ${print} at ${zoom}: ${farthest(kind, pieces, curve) * px} px`);
      // (nothing leaps as a zoom goes from one fineness to the next: the finer goes through every point of the coarser)
      assert.ok(before.every((q) => has.has(key(q))), `${sig} ${print} at ${zoom} leaves a point of the coarser curve`);
      before = pieces;
    }
  }
  assert.ok(was > 5, `today's strips stand ${was} px off at 16 times`);
});

test("the lines of a zoomed ball stand no farther than that from theirs, and go through today's points", () => {
  for (const sig of PLANES.S) for (const print of ['pebbles', 'chain']) for (const p of strandsOf(makeModel(sig), print)) {
    const curve = curveOf.S(p, 1e-9), pieces = curveOf.S(p, 3e-5), has = new Set(pieces.map(key));
    assert.ok(curve.length > 10 * p.length, 'the curve that it is held against is told by few points');
    assert.ok(farthest('S', pieces, curve) < 1.1 * 3e-5, `${sig} ${print}: ${farthest('S', pieces, curve)}`);
    assert.ok(curveOf.S(p).every((q) => has.has(key(q))));
  }
});

test("a stone's fill ends under its line, whose finer pieces it does not need: no ground shows between the two", () => {
  // (the line is 1.5 CSS px wide at zoom 1 and grows with the zoom, and the fill has today's points; the flat plane's those of the cell itself)
  for (const [kind, list] of Object.entries(PLANES)) for (const sig of list) for (const p of strandsOf(makeModel(sig), 'pebbles')) {
    if (!p.round) continue;
    assert.ok(farthest(kind, kind === 'E' ? p : curveOf[kind](p), curveOf[kind](p, 1e-9)) * PX[kind] < 0.8 * 1.5, sig);
  }
});

test('only the copies that are large on the screen have the finer strip, and none where the picture stands as it opens', () => {
  const { width: W, height: H } = pick('ipad-chrome')[0].viewport, cell = printOf(makeModel('3333'), {}, 'pebbles').f0;
  const drawn = (zoom) => {
    const G = chartGeom('disc', W, H, 0, zoom), draws = {}, asked = [];
    let target, slot = '';
    const gl = { bindBuffer(_, b) { target = b; }, bufferSubData(_, at, data) { target.set(data, at / 4); }, drawArraysInstanced(_, first, count, n) { draws[slot] = (draws[slot] || 0) + n; }, useProgram() {}, uniform1f() {}, uniform2f() {}, uniform3f() {}, uniform4f() {} };
    const entry = { hi: { name: 'hi' }, lo: { name: 'lo' }, hiFactor: 0.1, maxR: 0.9, maxScaleMul: Math.exp(0.9), coshMaxR: Math.cosh(0.9), sinhMaxR: Math.sinh(0.9), expNegMaxR: Math.exp(-0.9), maxExtent: 3 };
    const bind = (s) => { slot = s.name; }, ctx = {
      gl, commaP: { u: {} }, ribbonP: { u: {} }, _strandCounts: {}, getFillPolyEntry: () => ({ slot: { name: 'fill' }, ...entry }), getPolyEntry: () => entry, bindCommaInstAttrib: bind, bindInstAttrib: bind, ensureInstCap() {}, setChartUniforms() {}, strandWmaxPad: () => 2, ribbonWmax: () => 2,
      standsOff: (e, poly) => subdivideH2(poly, { within: 0 }).off, finerStrip: (e, poly, flat, px) => { asked.push(px); e.fine = { name: 'fine' }; },
    };
    for (const t of ['inst', 'loInst', 'midInst', 'tinyInst', 'fineInst']) { ctx[t + 'Buf'] = new Float32Array(90); ctx[t + 'Vbo'] = new Float32Array(90); }
    drawRibbonsLayer(ctx, { collar: [cell], n: 1, byF: [[tx(0), tx(3.2)].map((T) => ({ p: [T[2], T[5], T[8]], T }))], W, H, G, isDisc: true, useCull: false, fboDpr: 2, nearer: zoom > 1 ? 1 : 0, lod: 0, colors: ['#0072B2'], edgeRgb: [0, 0, 0], selC: new Set() });
    return { fine: draws.fine || 0, others: (draws.hi || 0) + (draws.lo || 0), asked };
  };
  assert.deepEqual(drawn(1), { fine: 0, others: 2, asked: [] });
  const near = drawn(4);
  assert.deepEqual([near.fine, near.others], [1, 1]);
  // (as fine as the nearer one wants, whose middle is the picture's: half a radius to the unit there)
  assert.ok(Math.abs(near.asked[0] - chartGeom('disc', W, H, 0, 4).Rpx) < 1e-6);
});

test('a strand keeps the pieces it was cut into until they are too coarse, or finer than the picture wants by a good deal', () => {
  const kept = {}, made = [], at = (px) => finerKept(kept, px, (within) => { made.push(within); return {}; });
  const first = at(900);
  assert.equal(made[0], FINE_PX / 1024);
  assert.equal(at(1000), first);
  assert.notEqual(at(1100), first);
  const near = at(8000);
  // (zoomed out again: what was made for eight times as near is let go)
  assert.equal(at(1100), near);
  assert.notEqual(at(1000), near);
  assert.deepEqual(made.map((w) => FINE_PX / w), [1024, 2048, 8192, 1024]);
});

test("the Scroll is baked about the arcs of its middle line, so its coil has no sides however near it is", () => {
  const { frame: { cx, cy, far } } = SCROLLS[0], S = scrollSpine([0.17, -0.2], 0.72, Math.PI, 1.05 * 0.72, 64), way = [0];
  for (let i = 1; i < S.pts.length; i++) way.push(way[i - 1] + Math.hypot(S.pts[i][0] - S.pts[i - 1][0], S.pts[i][1] - S.pts[i - 1][1]));
  let all = 0, off = 0;
  // (the outer side of the coil's first turn, where the scroll reaches 3,000 px. A straight piece stands half a px off there; what is left is by the bend at which the band begins to thin)
  for (let i = 1; i + 1 < S.pts.length; i++) {
    const u = way[i] / way.at(-1), a = S.pts[i - 1], b = S.pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = S.half(u);
    if (u < 0.3 || u > 0.6) continue;
    all++;
    if (Math.abs(edgeAt((S.pts[i][0] + ((b[1] - a[1]) / l) * h - cx) / far, -(S.pts[i][1] - ((b[0] - a[0]) / l) * h - cy) / far)) * 3000 > 0.3) off++;
  }
  assert.ok(all > 500 && off < 0.05 * all, `${off} of ${all} places are more than 0.3 px off`);
});
