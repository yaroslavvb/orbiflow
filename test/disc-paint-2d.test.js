// The 2D painter's own pictures of the hyperbolic plane (src/disc-paint-2d.js). In a browser with WebGL2 the graphics card
// paints these; the page falls back to them without one, so nobody sees a fault here for a long while.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { BAND_RIM, edgeInk } from '../src/paint-2d.js';
import { commasSphere } from '../src/sphere.js';
import { chartGeom, project, projectIdeal, scalesAt, unproject } from '../src/chart.js';
import { RADIAL_CHARTS, isRadialChart } from '../src/radial-chart.js';
import { makeModel, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { apply, mul, rot, tx, ORIGIN } from '../src/hyp.js';
import { swapGlobals } from './_dom.js';

const W = 900, H = 600;

/** A canvas that notes each stroke and fill: its colour and its path (the points gone through, each of its rounds by itself too, and how many arcs). */
function notingCanvas() {
  class Path {
    constructor() { this.pts = []; this.rounds = []; this.arcs = 0; }
    moveTo(x, y) { this.pts.push([x, y]); this.rounds.push([[x, y]]); } lineTo(x, y) { this.pts.push([x, y]); this.rounds.at(-1)?.push([x, y]); }
    arc() { this.arcs++; } ellipse() { this.arcs++; } quadraticCurveTo(a, b, x, y) { this.pts.push([x, y]); } bezierCurveTo(a, b, c, d, x, y) { this.pts.push([x, y]); }
    rect() {} closePath() {} addPath(p) { this.pts.push(...p.pts); this.arcs += p.arcs; }
  }
  const strokes = [], fills = [], own = new Path();
  const ctx = new Proxy({ canvas: { width: W, height: H } }, {
    get: (o, k) => (k in o ? o[k] : k === 'stroke' ? (p = own) => { strokes.push({ ink: o.strokeStyle, path: p, width: o.lineWidth }); } : k === 'fill' ? (p = own) => { if (typeof p === 'object') fills.push({ ink: o.fillStyle, path: p }); }
      : k === 'measureText' ? () => ({ width: 10 }) : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : () => {}),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  return { ctx, strokes, fills, Path };
}
function frameOf(chart, m, sc, o) {
  const G = chartGeom(chart, W, H, 0, 1), n = 4, byF = Array.from({ length: n }, () => []);
  for (const c of sc.cones) if (byF[c.f]) byF[c.f].push(c);
  return {
    o: { kind: 'H', model: m, sel: {}, marks: false, colors: ['#111111', '#222222', '#333333', '#444444'], ...o }, G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 1, zoom: 1, chart, uhpAngle: 0,
    isUhp: chart === 'uhp', isKlein: chart === 'klein', isBand: chart === 'band', isDisc: chart === 'disc', isRadial: isRadialChart(chart), chartScale: G.Rpx, baseS: G.S, baseR: G.Rpx, collarWmax: () => 11, dark: false, ground: '#f3faf8', ink: '#22222a', edge: '#1d1d24',
    isFluid: false, over: false, marksOff: true, lod: 0, fastLod: false, sc, n, byF, selC: new Set(), RIB: 0.055, conesShown: sc.cones, linesShown: [], segsShown: [], glidesShown: [], sel: {}, funnels: [], markStats: { n: {}, big: {}, dots: 0 },
  };
}
const withPath2D = (Path, run) => { const page = swapGlobals({ Path2D: Path, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } }); try { return run(); } finally { page.restore(); } };

test('a collar whose strands have colours of their own has every one of them, in every chart: ribbons and plain lines', () => {
  const m = makeModel(parseSignature('3333')), sc = scene(m, 3), ring = (r, more) => Object.assign(Array.from({ length: 24 }, (_, i) => apply(mul(rot((i * Math.PI) / 12), tx(r)), ORIGIN)), more);
  for (const chart of ['disc', 'uhp', 'klein', 'band']) {
    const { ctx, strokes, Path } = notingCanvas();
    const strands = Object.assign([ring(0.12, { color: '#aa0000', look: 'mail' }), ring(0.2, { color: '#00aa00', look: 'plain' })], { strands: true });
    withPath2D(Path, () => createDiscPaint2D(null).paintPattern(ctx, frameOf(chart, m, sc, { collar: [strands, null, null, null] })));
    const pts = (ink) => strokes.filter((s) => s.ink === ink).reduce((k, s) => k + s.path.pts.length, 0);
    assert.ok(pts('#aa0000') > 20 && pts('#00aa00') > 20, `${chart}: the ribbon has ${pts('#aa0000')} points in its colour, the plain line ${pts('#00aa00')}`);
  }
});

test('near by the outlines of the stones are cut finer here too, but not while a slider makes other ones at every step', () => {
  const m = makeModel(parseSignature('3333')), sc = scene(m, 3), collar = Object.values(printOf(m, {}, 'pebbles')), G = chartGeom('disc', W, H, 0, 8);
  const points = (more) => {
    const { ctx, strokes, Path } = notingCanvas();
    withPath2D(Path, () => createDiscPaint2D(null).paintPattern(ctx, { ...frameOf('disc', m, sc, { collar, ...more }), G, zoom: 8, Rpx: G.Rpx, baseR: G.Rpx, chartScale: G.Rpx }));
    return strokes.reduce((k, s) => k + s.path.pts.length, 0);
  };
  const near = points(), slid = points({ sliding: true });
  assert.ok(slid > 100 && near > 1.3 * slid, `${near} points, and ${slid} under a slider`);
});

test('a weave in the band runs along the strip: each band of it is laid by the strip\'s own curves, and not by the arcs of a disc', () => {
  const m = makeModel(parseSignature('3333')), sc = scene(m, 3), n = [Math.cosh(0.2), 0, Math.sinh(0.2)], half = 0.05;
  for (const [chart, arcs] of [['band', false], ['disc', true]]) {
    const { ctx, fills, Path } = notingCanvas();
    const fr = frameOf(chart, m, sc, { weave: [{ color: '#c04010', on: false, over: [], lines: [{ n, half, k: 0 }] }] });
    withPath2D(Path, () => createDiscPaint2D(null).paintPattern(ctx, fr));
    const body = fills.filter((f) => f.ink === '#c04010');
    assert.ok(body.length >= 1, `${chart}: the band is filled`);
    assert.equal(body.some((f) => f.path.arcs > 0), arcs, `${chart}: ${arcs ? 'arcs of the disc' : 'no arcs'}`);
    if (arcs) continue;
    // (every point of it stands `half` from the line, as the chart shows that distance)
    const pts = body.flatMap((f) => f.path.pts), at = (t, s) => { const p0 = [n[2], 0, n[0]].map((x) => x), v = [0, 1, 0]; return project(fr.G, [0, 1, 2].map((i) => (p0[i] * Math.cosh(t) + v[i] * Math.sinh(t)) * Math.cosh(half) + s * n[i] * Math.sinh(half))); };
    const curve = []; for (let i = -400; i <= 400; i++) for (const s of [-1, 1]) curve.push(at(i / 60, s));
    const off = Math.max(...pts.filter(([x]) => x > 5 && x < W - 5).map(([x, y]) => Math.min(...curve.map((q) => Math.hypot(q[0] - x, q[1] - y)))));
    assert.ok(pts.length > 20 && off < 2.5, `band: ${pts.length} points, at most ${off.toFixed(2)} px off the two curves beside the line`);
  }
});

/** Does a fill of the path cover the place? (By how often its rounds go about it: two that go opposite ways about one leave a hole there.) */
function covers({ rounds }, x, y) {
  let n = 0;
  for (const r of rounds) for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length], left = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
    if (y0 <= y && y1 > y && left > 0) n++; else if (y1 <= y && y0 > y && left < 0) n--;
  }
  return n !== 0;
}

// (Such a view has no circles and no straight lines: a band lies between two curves that are laid point by point, chart.js, radialBand, and one that the rim cuts all along has one of them in the picture. Since Sun 27 Dec 2026)
test('the Weave and the Kagome in a radial view: a place has the colour of the band that it lies on by the plane\'s own measure, and where two cross that of the one which is over', () => {
  const m = makeModel(parseSignature('3333')), half = 0.12, inks = ['#0072b2', '#d55e00'];
  let s = 11; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (const woven of [false, true]) for (const chart of RADIAL_CHARTS) {
    const lines = Array.from({ length: 14 }, (_, i) => { const d = (R() - 0.5) * (i % 4 ? 3 : 5), a = 2 * Math.PI * R(); return { n: [Math.cosh(d) * Math.cos(a), Math.cosh(d) * Math.sin(a), Math.sinh(d)], half, k: 0, i: i % 2 }; });
    const { ctx, fills, Path } = notingCanvas(), fr = frameOf(chart, m, { cones: [] }, { woven, gap: 0.5, weave: inks.map((color, i) => ({ color, on: false, over: woven && !i ? [1] : [], lines: lines.filter((l) => l.i === i) })) }), at = { over: 0, alone: 0, none: 0 };
    withPath2D(Path, () => createDiscPaint2D(null).paintPattern(ctx, fr));
    for (let k = 0; k < 4001; k++) {
      // (any place of the picture, or one on a band)
      const { n } = lines[(k >> 1) % 14], h = Math.hypot(n[0], n[1]), u = 4 * (R() - 0.5), d = half * (2 * R() - 1), q = [0, 1, 2].map((i) => ([n[2] * n[0], n[2] * n[1], h * h][i] * Math.cosh(u) + [-n[1], n[0], 0][i] * Math.sinh(u)) * (Math.cosh(d) / h) + n[i] * Math.sinh(d));
      const [x, y] = k % 2 ? [W * R(), H * R()] : project(fr.G, q), p = unproject(fr.G, x, y)?.p;
      if (!p || Math.hypot(x - fr.cx, y - fr.cy) > fr.Rpx - 2) continue;
      const px = 1 / Math.min(...scalesAt(fr.G, p)), beside = lines.map((l) => Math.asinh(Math.abs(p[0] * l.n[0] + p[1] * l.n[1] - p[2] * l.n[2]))), on = lines.filter((_, i) => beside[i] < half - px), by = lines.filter((_, i) => beside[i] < half * (BAND_RIM + 0.5) + px);
      // (and no two that lie over one another without their lines meeting: a surface has none such)
      if (on.length !== by.length || on.length > 2 || (on.length === 2 && Math.abs(on[0].n[0] * on[1].n[0] + on[0].n[1] * on[1].n[1] - on[0].n[2] * on[1].n[2]) > 0.98)) continue;
      const seen = fills.filter((f) => covers(f.path, x, y)).at(-1)?.ink, want = on.length ? inks[woven ? Math.min(...on.map((l) => l.i)) : Math.max(...on.map((l) => l.i))] : undefined;
      at[on.length > 1 ? 'over' : on.length ? 'alone' : 'none']++;
      assert.equal(seen, want, `${woven ? 'the Kagome' : 'the Weave'}, ${chart}, at ${x.toFixed(0)}, ${y.toFixed(0)}, on ${on.length} bands`);
    }
    assert.ok(at.over > 10 && at.alone > 100 && at.none > 100, `${chart}: ${JSON.stringify(at)}`);
  }
});

// (since Fri 25 Dec 2026 the scene lists a cusp's point too that lies beside the picture with the disc of a stone reaching into it: test/cusp-stones.test.js. The largest of them would have had the name, out of sight)
test('in the half-plane and on the band the name of a cusp stands at a point of it that is in the picture, though a larger one lies beside', () => {
  const m = makeModel(parseSignature('23∞')), uhp = (x0, h) => [2 * x0 / h, (x0 * x0 - 1) / h, (x0 * x0 + 1) / h], band = (along, size) => [size * Math.sinh(along), size, size * Math.cosh(along)];
  for (const [chart, wide, high, near, far] of [['uhp', W, H, uhp(1, 0.4), uhp(-3, 4)], ['band', W, H, band(0.5, 2.5), band(3.2, 0.4)], ['band', 400, 700, band(0.5, 2.5), band(3.4, 0.4)]]) {
    const { ctx, Path } = notingCanvas(), said = [], G = chartGeom(chart, wide, high, 0, 1), at = [near, far].map((X) => projectIdeal(G, X)), out = (q) => q.x < 0 || q.x > wide || q.y < 0 || q.y > high;
    assert.ok(at[1].rad > 3 * at[0].rad && out(at[1]) && !out(at[0]), `${chart}: a small one in the picture and a large one beside it`);
    ctx.fillText = (text, x, y) => said.push([text, x, y]);
    const sc = { cones: [], ideal: [{ f: 0, X: far }, { f: 0, X: near }] };
    withPath2D(Path, () => createDiscPaint2D(null).paintOverlay(ctx, { ...frameOf(chart, m, sc, { names: ['C∞'] }), G, W: wide, H: high, tags: { at: 0, list: [], fresh: true } }, new Map()));
    assert.equal(said.length, 1, `${chart}: the name is written once`);
    assert.ok(Math.abs(said[0][1] - at[0].x) < 1.2 * at[0].rad && Math.abs(said[0][2] - at[0].y) < 1.2 * at[0].rad, `${chart}: at ${said[0].slice(1).map(Math.round)}, and the point in the picture is at ${Math.round(at[0].x)}, ${Math.round(at[0].y)}`);
  }
});

// (a name stands clear of its mark, and since the marks are twice as large, Mon 28 Dec 2026, inside of the picture with it. For some hours that day it did so with the marks hidden too, and stood still by the pane's top while his band of Fri 11 Dec was zoomed;
// and in the half-plane, and past 16 times, it was gone at once, whole, as its point came near the edge)
test('a name goes out over the top of the picture by and by: as its point does where no mark is drawn, and with its mark at the last where one is', () => {
  const m = makeModel(parseSignature('oo'));
  for (const chart of ['uhp', 'band', 'disc', 'klein']) for (const marksOff of [true, false]) {
    const { ctx, Path } = notingCanvas(), G = chartGeom(chart, W, H, 0, 2.4), tags = { at: 0, list: [], fresh: true }, shows = (y) => Math.max(0, Math.min(18, y + 9)), said = `${chart}, the marks ${marksOff ? 'hidden' : 'shown'}`;
    let was = null, there = 0;
    for (let py = 60; py > -60; py--) {
      const q = unproject(G, W / 2 + 30, py)?.p; if (!q) break;
      let at = null; ctx.fillText = (text, x, y) => { at = y; };
      const sc = { cones: [{ f: 0, p: q }], ideal: [] };
      withPath2D(Path, () => createDiscPaint2D(null).paintOverlay(ctx, { ...frameOf(chart, m, sc, { names: ['O'], orders: [3], marks: !marksOff }), marksOff, G, cx: G.cx, cy: G.cy, Rpx: G.Rpx, baseS: G.S, baseR: G.Rpx, zoom: 2.4, tags }, new Map()));
      if (at !== null) { there++; at -= 0.5; }
      const now = at === null ? 0 : shows(at);
      if (was !== null) assert.ok(Math.abs(now - was) < 1.6, `${said}: with its point at ${py} px ${now.toFixed(1)} px of the name are in the picture, and ${was.toFixed(1)} were in the last one`);
      if (at !== null && marksOff) assert.ok(Math.abs(py - at - 14) < 0.6, `${said}: ${(py - at).toFixed(1)} px over its point at ${py}`);
      if (at !== null && !marksOff && py >= 0) assert.ok(at > 10, `${said}: in the picture as long as its point is, ${at.toFixed(1)}`);
      was = now;
    }
    assert.ok(there > 50 && was === 0, `${said}: there in ${there} pictures, and gone at the end`);
  }
});

test('on the 2D globe each pinwheel and each drop lies on its dark edge, as every other painter lays it; a comma has none', () => {
  // (by reading, until Tue 22 Dec 2026 the larger figure under each was filled in the figure's own colour)
  for (const [style, edged] of [['pinwheels', true], ['drops', true], ['commas', false]]) {
    const m = makeModel(parseSignature('532')), { ctx, fills, Path } = notingCanvas(), colors = ['#0072b2', '#d55e00'], edge = '#1d1d24';
    const o = { kind: 'S', model: m, scene: { cones: [], rims: [], lines: [], key: 'x' }, sphereView: m.st.view, sphereCommas: commasSphere(m.st, style), colors, orders: [], collar: null, sel: {}, marks: false };
    withPath2D(Path, () => createSpherePainter(null).paintSphereGlobe(ctx, {
      o, scS: o.scene, viewS: m.st.view, nS: 3, W: 640, H: 480, cx: 320, cy: 240, Rpx: 200, collarWmax: () => 11, dark: false, ground: '#f3faf8', edge, ink: '#22222a', isFluid: false, marksOff: true,
      commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 },
    }));
    const at = (ink) => fills.findIndex((f) => f.ink === ink && f.path.pts.length > 0), own = at(colors[0]), dark = at(edgeInk(colors[0], edge));
    assert.ok(own >= 0, `${style}: the figures are filled in their colour`);
    assert.equal(dark >= 0, edged, `${style}: ${edged ? 'their edges are there' : 'no edges'}`);
    if (edged) assert.ok(dark < own, `${style}: the edges under them`);
  }
});

test('in a finer part of a picture that the Surface wears the lines of a funnel are as wide as in the picture itself', () => {
  // (the Kagome is painted here on a surface with a funnel. The line at the waist of 33f went from 10 px to 4 as its parts came: found Fri 25 Dec 2026. The Surface wears the picture without the marks, whose own lines round them were not strokes until Mon 28 Dec)
  const m = makeModel(parseSignature('33f')), sc = scene(m, 3), widths = (chart, finer) => { const { ctx, strokes, Path } = notingCanvas(); withPath2D(Path, () => createDiscPaint2D(null).paintPattern(ctx, { ...frameOf(chart, m, sc, {}), marksOff: true, conesShown: [], funnels: sc.funnels.map((l) => ({ ...l, f: 0 })), finer })); return strokes.map(({ width }) => width); };
  for (const chart of ['disc', 'klein']) {
    const whole = widths(chart); assert.ok(whole.includes(1.6) && whole.includes(1), `${chart}: the waist and the lines beyond it, ${whole}`);
    for (const k of [2.5, 9]) assert.deepEqual(widths(chart, k).map((w) => +(w / k).toFixed(6)), whole, `${chart}, ${k} times finer`);
  }
});

test('and the light about a chosen point is as large in it on the surface', () => {
  // (held to so many px of the pane it was as many times smaller there as the part was finer. On ∗2222 the ring about a chosen corner went from 300 px of the laptop's screen to 80, and at two corners to none, once the flat shapes had their sharp
  // pictures: Thu 31 Dec 2026, before it was live)
  const m = makeModel(parseSignature('334')), sc = scene(m, 2), nearest = [0, 1, 2].map((f) => sc.cones.filter((c) => c.f === f).sort((a, b) => a.p[2] - b.p[2])[0]), BIG = 4000;
  /** How wide the light's line is about a point, and how wide and high the mark that it goes round. */
  const light = (chart, c, zoom, finer) => {
    const G = chartGeom(chart, BIG, BIG, 0, zoom), { ctx, strokes, Path } = notingCanvas(), at = { G, W: BIG, H: BIG, cx: G.cx, cy: G.cy, Rpx: G.Rpx, chartScale: G.Rpx, baseS: G.S, baseR: G.Rpx, zoom, finer };
    withPath2D(Path, () => createDiscPaint2D(null).paintPattern(ctx, { ...frameOf(chart, m, sc, { orders: m.st.orders }), ...at, conesShown: [c], selC: new Set([c.f]) }));
    const { width, path: { rounds: [pts] } } = strokes.find(({ ink }) => /^rgba\(255,196,0/.test(ink));
    return [width, ...[0, 1].map((i) => Math.max(...pts.map((q) => q[i])) - Math.min(...pts.map((q) => q[i])))];
  };
  for (const chart of ['disc', 'klein']) for (const c of nearest) for (const k of [1.5, 2]) {
    const whole = light(chart, c, 1, 1), part = light(chart, c, k, k);
    part.forEach((v, i) => assert.ok(Math.abs(v / k / whole[i] - 1) < 0.08, `${chart}, ${k} times finer: ${(v / k).toFixed(1)} px of the picture, for ${whole[i].toFixed(1)}`));
  }
});
