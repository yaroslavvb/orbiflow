// euclid-far.test.js — round the plane's infinity, on Riemann's sphere and by the rim of the projective disc, the 2D painter's picture of a flat surface has the light of its print, and no bare ground (src/euclid-far.js, src/euclid-draw.js).
// Until Mon 28 Dec 2026 every print opened there with a black hole, 200 px wide on the laptop, until the painter of one piece had its programs, and the Kagome kept it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coverFar, lightOf, listEnd, smallOf, underFar } from '../src/euclid-far.js';
import { euclidChartGeom, riemannConeRadius, unprojectEuclid } from '../src/euclid-chart.js';
import { makeModel, parseSignature, featuresOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { conesByFeature, collarPlaces } from '../src/paint-2d.js';
import { lightIn, lightOut } from '../src/gl-math.js';
import { mul, rot } from '../src/hyp.js';
import { swapGlobals } from './_dom.js';

const rnd = (seed) => { let s = seed; return () => (s = (s * 48271) % 2147483647) / 2147483647; }, W = 1100, H = 800;
const tilt = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
class Path { constructor() { this.rows = []; } moveTo(x, y) { this.rows.push([[x, y]]); } lineTo(x, y) { this.rows.at(-1).push([x, y]); } closePath() {} arc(x, y, r) { this.moveTo(x + r, y); for (let i = 1; i <= 200; i++) this.lineTo(x + r * Math.cos((2 * Math.PI * i) / 200), y + r * Math.sin((2 * Math.PI * i) / 200)); } }
const within = (rows, x, y) => { let odd = false; for (const r of rows) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < r[i][0] + ((y - r[i][1]) * (r[j][0] - r[i][0])) / (r[j][1] - r[i][1])) odd = !odd; return odd; };
/** What is filled, with which strength each. */
const canvas = () => { const laid = []; return { laid, globalAlpha: 1, fillStyle: '', fill(p) { laid.push({ rows: p.rows, k: this.globalAlpha }); } }; };
/** How strong the colour is at a place of the picture. */
const strength = ({ laid }, x, y) => laid.reduce((k, l) => (within(l.rows, x, y) ? k + (1 - k) * l.k : k), 0);

test('the light is laid where the plane is farther out than the list goes, however the ball is turned, and on the projective disc: whole past the end, and none nearer than the last copies', () => {
  const page = swapGlobals({ Path2D: Path }), R = rnd(7);
  try {
    let asked = 0, seen = 0;
    for (let k = 0; k < 24; k++) {
      const chart = k % 4 ? 'riemann' : 'proj', G = euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom: 1 + R(), riemannView: mul(rot(6.28 * R()), mul(tilt(3.14 * R()), rot(6.28 * R()))) }), end = 5 + 10 * R(), over = canvas(), under = canvas();
      coverFar(over, G, end, '#fff'); underFar(under, G, end, '#fff');
      for (let i = 0; i < 300; i++) {
        const x = W * R(), y = H * R(), w = unprojectEuclid(G, x, y)?.p; if (!w || Math.hypot(x - G.cx, y - G.cy) > G.Rpx - 2) continue;
        const far = Math.hypot(w[0], w[1]) / end; asked++;
        if (Math.abs(far - 0.85) > 0.02 && Math.abs(far - 1) > 0.02) { const s = strength(over, x, y); if (far > 1) seen++; assert.ok(far < 0.85 ? s === 0 : far > 1 ? s > 0.999 : s > 0 && s < 1, `${chart}: ${s} of it ${far.toFixed(2)} of the way out`); }
        const s = strength(under, x, y), missing = far > 1 ? 1 - (2 / Math.PI) * Math.asin(1 / far) : 0;
        if (far < 12) assert.ok(Math.abs(s - missing) < 0.17, `${chart}: under the lines ${s.toFixed(2)} of it ${far.toFixed(2)} of the way out, where ${missing.toFixed(2)} of them are missing`);
      }
    }
    assert.ok(asked > 3000 && seen > 200, `${asked} places, ${seen} of them past the end`);
  } finally { page.restore(); }
});

test('nearer than that every place lies on a piece of the Quotient that is listed, on wallpapers of small cells and of large', () => {
  const R = rnd(11);
  for (const sig of ['*632', '2222', '*333', '22×', '4*2', '**', '*×', '××', 'o', '22*']) {
    const m = makeModel(parseSignature(sig)), feats = featuresOf(m), G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper' }), sc = scene(m, 20, { coneR: riemannConeRadius(G), lineR: 0 }), collar = printOf(m, feats.map(() => 0), 'quotient'), n = collar.length;
    const byF = conesByFeature(sc, n), end = listEnd({ o: { collar }, G, sc, byF }); assert.ok(end > 5, `${sig}: ${end}`);
    const pieces = collar.flatMap((got, f) => (got ? collarPlaces(sc, byF, f).flatMap(({ T, p }) => (Math.abs(Math.hypot(p[0], p[1]) - 0.97 * end) < 0.05 * end + got.reach || Math.hypot(p[0], p[1]) < 3.1 + got.reach ? got.filter((s) => s.look === 'fill').map((s) => s.map((q) => [T[0] * q[0] + T[1] * q[1] + T[2] * (q[2] ?? 1), T[3] * q[0] + T[4] * q[1] + T[5] * (q[2] ?? 1)])) : [])) : []));
    for (let i = 0; i < 160; i++) { const a = 6.2832 * R(), r = i % 2 ? end * (0.94 + 0.06 * R()) : 3 * R(), [x, y] = [r * Math.cos(a), r * Math.sin(a)]; assert.ok(pieces.some((row) => within([row], x, y)), `${sig}: no piece at ${x.toFixed(2)}, ${y.toFixed(2)}, ${(r / end).toFixed(2)} of the way out`); }
  }
});

test('the light is the mean of a small picture as light, and that picture is the plane round its middle, five cells across, with the copies that come into it and no more', () => {
  const side = 240, data = new Uint8ClampedArray(4 * side * side); for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const i = 4 * (y * side + x), on = (Math.floor(x / 23) + Math.floor(y / 23)) % 2; data[i] = on ? 230 : 0; data[i + 1] = on ? 0 : 90; data[i + 2] = 40; data[i + 3] = 255; }
  const got = lightOf({ getImageData: () => ({ data }) }, side).match(/\d+/g).map(Number), want = [lightIn(230 / 255) / 2, lightIn(90 / 255) / 2, lightIn(40 / 255)].map((v) => 255 * lightOut(v));
  got.forEach((v, c) => assert.ok(Math.abs(v - want[c]) < 3, `${got} for ${want.map(Math.round)}`));
  const line = (y) => ({ p: [3, y], t: [2, 0], half: 0.1 }), o = { weave: [{ color: '#fff', on: true, lines: [0, 5, 40].map(line) }], collar: [{ reach: 1 }] }, small = smallOf({ o, sc: { cones: [[0, 0], [6, 0], [30, 0]].map((p) => ({ f: 0, p })) } }, { cellScale: 1 });
  assert.deepEqual([small.o.weave[0].lines.length, small.o.weave[0].on, small.o.scene.cones.length], [2, false, 2]);
  const { G } = small, far = [5, 0], k = (G.Rpx * far[0]) / G.projR / Math.hypot(1, far[0] / G.projR);
  assert.ok(Math.abs(k - 120) < 1 && G.originScale === 24, `five units out are ${k.toFixed(1)} px: it is flat there`);
});
