// cusp-marks.test.js — the mark of a cusp on the rim, a dot with an arc that turns about it: one mark, of one size and whole, in every print. The pane lays it over whatever painter's picture (src/disc.js, layCusps; src/disc-paint-2d.js, paintCusps).
// Until Mon 28 Dec 2026 each painter had a mark of its own: the strands' was cut off at the rim that it stands on, and the folding painter's grew with its copy, up to three times as large.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { ORIGIN, apply, slide } from '../src/hyp.js';
import { depthIn, featuresOf, makeModel, parseSignature, settle, shift } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { subtilingOf } from '../src/subtiling.js';
import { mirrorCorners, sceneByFeature } from '../src/scene-by-feature.js';
import { chartGeom, projectIdeal, viewRadius } from '../src/chart.js';
import { CUSP_LEAST, cuspArrowIn, cuspDot, cuspDotIn, cuspInward, cuspsSeenTo, cuspStandsIn, markMost } from '../src/marks.js';
import { createKeptMarks } from '../src/marks-kept.js';
import { psuBoostX, psuInv, psuToSO21 } from '../src/vendor/psu.js';
import { fakeCanvas, swapGlobals } from './_dom.js';

const W = 900, H = 700, noop = () => {}, dotOf = (rad) => cuspDot(rad, markMost(W, H));
/** What the pane's canvas has on it: the round shapes that are filled there, [x, y, radius], and how many arcs are stroked. A clear of it takes all away. */
function recorder() {
  const on = { dots: [], arcs: 0, clears: 0 }, box = (r) => { const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
  let own = null;
  const start = () => { own = new Path(); };
  const ctx = new Proxy({
    clearRect() { on.dots = []; on.arcs = 0; on.clears++; }, beginPath: start,
    fill(p) { for (const { row, round } of (p || own).rows) if (round) { const [a, b, c, d] = box(row); on.dots.push([(a + b) / 2, (c + d) / 2, Math.max(b - a, d - c) / 2, Math.min(b - a, d - c) / Math.max(b - a, d - c)]); } },
    stroke(p) { if (p) on.arcs += p.rows.filter((r) => r.round).length; }, measureText: (t) => ({ width: 7 * t.length }), createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }),
  }, { get: (t, k) => (k in t ? t[k] : ['moveTo', 'lineTo', 'arc', 'closePath', 'rect', 'arcTo', 'ellipse', 'quadraticCurveTo'].includes(k) ? (...a) => own[k](...a) : noop), set: () => true });
  return { on, ctx };
}
class Path {
  constructor() { this.rows = []; this.at = null; }
  moveTo(x, y) { this.rows.push((this.at = { row: [[x, y]], round: false })); }
  lineTo(x, y) { if (this.at) this.at.row.push([x, y]); else this.moveTo(x, y); }
  closePath() {} rect() {} arcTo() {} ellipse() {} quadraticCurveTo(a, b, x, y) { this.lineTo(x, y); }
  arc(x, y, r, a, b, back) { if (!this.at) this.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); this.at.round = true; const by = back ? -(((a - b) % 6.2832 + 6.2832) % 6.2832) : b - a; for (let i = 1; i <= 48; i++) this.at.row.push([x + r * Math.cos(a + (by * i) / 48), y + r * Math.sin(a + (by * i) / 48)]); }
}
/** A card that answers everything, so that the pane has its painters there. */
const card = () => new Proxy({ getExtension: () => null, getSupportedExtensions: () => [], isContextLost: () => false, getError: () => 0, getParameter: () => 4096, getShaderParameter: () => true, getProgramParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', checkFramebufferStatus: () => 0x8cd5, FRAMEBUFFER_COMPLETE: 0x8cd5 },
  { get: (t, k) => (k in t ? t[k] : typeof k !== 'string' ? undefined : /^[A-Z][A-Z0-9_]*$/.test(k) ? 0x1000 + k.length : k.startsWith('create') || k === 'fenceSync' ? () => ({}) : k === 'canvas' ? undefined : noop) });
function pane(t) {
  const got = recorder(), gl = card(), rect = () => ({ left: 0, top: 0, width: W, height: H }), other = recorder(), of = (ctx) => fakeCanvas({ gl, ctx2d: () => ctx, width: 2 * W, height: 2 * H, getBoundingClientRect: rect, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop });
  const page = swapGlobals({ document: { createElement: () => of(other.ctx) }, window: { devicePixelRatio: 2, addEventListener: noop, matchMedia: () => ({ matches: false }), innerWidth: W, innerHeight: H }, Path2D: Path });
  t.after(() => page.restore());
  const D = createDisc(of(got.ctx)), chain = D.getChainGL(), folding = D.painters.get('folding');
  // (all three of the card's painters say that they have drawn whatever is asked)
  Object.assign(chain, { isReady: () => true, render: () => true, setVisible: noop, hasSharpAnchor: () => true, reproject: () => true, blurInfo: () => ({ blurActive: false, drewCones: true, drewLines: true, drewSegs: true, drewOverlay: true }) });
  Object.assign(folding, { caps: () => true, draw: () => true });
  return { D, chain, on: got.on };
}
/** A surface with its nearest cusp so deep about the middle of the picture, and its scene. */
function standing(sig, deep) {
  const m = makeModel(parseSignature(sig)), X = scene(m, 4, { cache: false }), near = [...X.ideal, ...X.tips].map((c) => c.X).sort((a, b) => a[2] - b[2])[0], d = deep - depthIn(near), a = Math.atan2(near[1], near[0]);
  shift(m, slide([Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)], ORIGIN)); settle(m);
  const feats = featuresOf(m), sc = sceneByFeature(scene(m, 5, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), feats.map(() => null));
  return { m, sc, n: feats.length + mirrorCorners(m).length };
}
const asked = ({ m, sc, n }, chart, more = {}) => ({ kind: 'H', chart, model: m, scene: sc, colors: Array(n).fill('#8899aa'), names: Array(n).fill(null), collar: subtilingOf(m), print: 'quotient', rest: true, theme: 'dark', dark: true, ...more });
/** The painters of a hyperbolic picture, by what the page asks the pane for. */
const PAINTERS = { 'the strands\' (the Quotient)': { useDomainGL: false }, 'the folding painter\'s (Voronoi, the Pebbles)': { collar: [] }, 'one with a canvas of its own (the Scrolls)': { collar: [], fluid: true, underPaint: noop }, 'a flow (the Jets)': { collar: [], fluid: true } };
/** The marks on the rim among what is laid: those whose middle is the place of a cusp that is large enough to have a tenth of its ink; or stands in by the dot's radius, where the rim is the pane's own edge (the half-plane's foot, both edges of the band). */
function marksOf(on, G, ideal) {
  const at = ideal.map((c) => projectIdeal(G, c.X)).filter((p) => !p.atInf && p.rad >= 4.8 && p.x > -5 && p.x < W + 5 && p.y > -5 && p.y < H + 5);
  if ((G.chart === 'uhp' || G.chart === 'band') && G.zoom === 1) for (const p of at) { const [ix, iy] = cuspInward(G, p, G.cx, G.cy, [0, 0]); p.x += ix * dotOf(p.rad); p.y += iy * dotOf(p.rad); assert.ok(p.y > dotOf(p.rad) - 0.01 && p.y < H - dotOf(p.rad) + 0.01, 'whole in the pane'); }
  return { at, laid: at.map((p) => on.dots.filter(([x, y]) => Math.hypot(x - p.x, y - p.y) < 0.02)) };
}

test('the mark of a cusp is the same one whoever painted the picture: a whole dot on the rim, as large as its horocycle asks for, and the arc about it', (t) => {
  const { D, on } = pane(t);
  let marks = 0;
  for (const [sig, deep] of [['23∞', 0.3], ['∞∞∞', 1.4], ['*23∞', 1.9]]) for (const [chart, zoom] of [['disc', 1], ['klein', 1], ['band', 1], ['uhp', 1], ['log', 1], ['disc', 5], ['disc', 40]]) {
    const st = standing(sig, deep), told = {};
    for (const [name, more] of Object.entries(PAINTERS)) {
      // (nearer by, the picture is slid until the cusp that stands highest about its middle lies in the pane's)
      const [x, y] = st.sc.ideal.reduce((a, c) => (c.X[2] < a[2] ? c.X : a), [0, 0, Infinity]), far = zoom / Math.hypot(x, y);
      D.kind = 'H'; D.setChart(chart, 0); D.setViewOffset(0, 0); D.setZoom(1); D.setZoom(zoom); if (zoom > 1) D.setViewOffset(-far * x, far * y);
      D.draw(asked(st, chart, more));
      const { at, laid } = marksOf(on, D.hypGeom(), st.sc.ideal), said = `${sig}, ${chart} at ${zoom} times, over the picture of ${name}`;
      assert.ok(at.length > 0, `${said}: a cusp in the picture`);
      laid.forEach((dots, i) => {
        assert.equal(dots.length, 1, `${said}: ${dots.length} dots on the cusp at ${at[i].x.toFixed(0)}, ${at[i].y.toFixed(0)}`);
        assert.ok(Math.abs(dots[0][2] - dotOf(at[i].rad)) < 0.01 && dots[0][3] > 0.99, `${said}: ${dots[0][2].toFixed(2)} px for ${dotOf(at[i].rad).toFixed(2)}`);
      });
      told[name] = at.length; marks += at.length;
      assert.ok(on.arcs >= at.filter((p) => p.rad >= 12).length, `${said}: ${on.arcs} arcs`);
    }
  }
  assert.ok(marks > 200, `${marks} marks looked at`);
});

test('a picture that is the last one moved has its cusps\' marks where they have come to, and with the marks put away none is left', (t) => {
  const { D, on } = pane(t), st = standing('23∞', 1.2);
  D.kind = 'H'; D.setChart('disc', 0); D.setZoom(1);
  // (the first picture has its names written, or none: from the second on the card's is all but for the marks)
  for (let k = 0; k < 2; k++) D.draw(asked(st, 'disc', { useDomainGL: false }));
  assert.ok(D.canReprojectGL(), 'the marks of the cusps keep no picture from being moved');
  const step = psuBoostX(0.2), motion = { kind: 'H', X: { k: 0, br: 6, bi: 0 }, open: 1 / 60, frameT: 1 / 60 };
  assert.equal(D.reprojectGL({ chart: 'disc', dark: true, motion, reprojPsu: psuInv(step) }), true);
  const M = psuToSO21(step), moved = st.sc.ideal.map((c) => ({ X: apply(M, c.X) })), { at, laid } = marksOf(on, D.hypGeom(), moved);
  assert.ok(at.length > 3 && laid.every((dots) => dots.length === 1), `${laid.filter((d) => d.length === 1).length} of the ${at.length} marks where they have come to`);
  const places = moved.map((c) => projectIdeal(D.hypGeom(), c.X));
  assert.ok(on.dots.every(([x, y]) => places.some((p) => Math.hypot(x - p.x, y - p.y) < 0.02)), 'and none where they were');
  // (the rim is kept from picture to picture, but for one that has marks on it)
  D.draw(asked(st, 'disc', { useDomainGL: false, marks: false }));
  assert.equal(on.dots.length, 0, 'the marks are put away: the canvas has the rim alone');
  const { clears } = on;
  D.draw(asked(st, 'disc', { useDomainGL: false, marks: false }));
  assert.equal(on.clears, clears, 'and that one stays as it is');
});

// (The folding painter's picture has all the other marks in it, and the page walks no scene for it: a hand that took hold of 23∞ under Voronoi lost the marks of its cusps until it let go, had they no list of their own)
test('the cusps alone, for a picture that has the other marks in it: each that is large enough to have a mark, once, and where it stands, at rest and along a hand\'s way', () => {
  let asked = 0;
  for (const sig of ['23∞', '222∞', '∞∞∞', '2∞∞', '7∞∞', '*23∞', '*∞∞∞', '22*∞', '3*∞', 'o∞', '∞2×', '*2∞3∞', '2233∞']) for (const chart of ['disc', 'klein']) for (const zoom of [1, 1.6]) {
    const st = standing(sig, 0.9), { m } = st, G = chartGeom(chart, 1376, 894, 0, zoom), feats = featuresOf(m), at = new Map(feats.map((x) => [x.key, x])), kept = createKeptMarks(true);
    for (let k = 0; k < 14; k++) {
      if (k) { shift(m, psuToSO21(psuBoostX(k < 9 ? 0.12 : 0.5))); settle(m); }
      const now = kept(m, { rBase: viewRadius(G), skipSegs: true, seenTo: 2.4 * cuspsSeenTo(G) }, feats, at), marked = (list) => list.filter((c) => projectIdeal(G, c.X).rad >= CUSP_LEAST);
      if (k % 4 && k !== 13) continue;
      const got = marked(now.ideal), all = marked(sceneByFeature(scene(m, Math.log(4.8 * cuspsSeenTo(G)), { cache: false }), m, feats, at, feats.map(() => null)).ideal), same = (a, b) => a.f === b.f && Math.hypot(...a.X.map((v, i) => v - b.X[i])) < 1e-5 * b.X[2];
      assert.deepEqual([now.cones.length, now.lines.length, now.segs.length], [0, 0, 0], `${sig}: nothing else is listed`);
      const lost = all.filter((c) => !got.some((d) => same(d, c))).length, said = `${sig}, ${chart} at ${zoom} times, picture ${k}`; asked += all.length;
      assert.equal(lost, 0, `${said}: ${lost} of ${all.length} cusps are not in the list`); assert.equal(got.length, all.length, `${said}: ${got.length} are listed for ${all.length}`);
    }
  }
  assert.ok(asked > 5000, `${asked} cusps`);
});

test('where the rim is the pane\'s own edge, the foot, the top or on an upright pane a side, the mark stands in by its radius, and as a zoom takes the rim off that edge it goes back to its place, and never by a leap', () => {
  for (const [x, y, ix, iy] of [[W / 2, H, 0, -1], [W / 2, 0, 0, 1], [0, H / 2, 1, 0], [W, H / 2, -1, 0]]) for (const r of [1.3, 3.6]) {
    // (how far inside that edge its middle stands, with the rim so many px beyond it)
    const inside = (beyond) => cuspStandsIn({ chart: 'band', W, H }, { x: x - beyond * ix, y: y - beyond * iy }, ix, iy, r) - beyond, near = (a, b) => Math.abs(a - b) < 1e-9;
    assert.ok(near(inside(0), r), 'whole, and at the edge'); assert.ok(near(inside(-r), r), 'the rim stands in by as much itself'); assert.ok(near(inside(-9), 9)); assert.ok(near(inside(9), -9));
    for (let b = -9; b < 9; b += 0.1) assert.ok(Math.abs(inside(b + 0.1) - inside(b)) < 0.21, `${b.toFixed(1)} px beyond`);
  }
  assert.equal(cuspStandsIn({ chart: 'disc', W, H }, { x: W / 2, y: H }, 0, -1, 3.6), 0, 'on a round rim it stands on it');
  // (and so it does on the page's own upright band, a phone's in full screen)
  const G = chartGeom('band', 448, 800, 0, 1), out = [0, 0]; let looked = 0;
  for (let a = 0.1; a < 6.2; a += 0.17) for (const z of [0.4, 2, 9]) { const pt = projectIdeal(G, [z * Math.cos(a), z * Math.sin(a), z]), r = cuspDot(pt.rad, markMost(448, 800)); cuspInward(G, pt, G.cx, G.cy, out); const at = pt.x + out[0] * cuspStandsIn(G, pt, out[0], out[1], r); looked++; assert.ok(at >= r - 1e-9 && at <= 448 - r + 1e-9, `${at.toFixed(1)} of 448 px, ${r.toFixed(1)} px round`); }
  assert.ok(looked > 90);
});

test('no part of a mark is there at one stroke: a cusp that comes nearer by a hundredth has a thirtieth of the dot more, and of the arrow, at the most', () => {
  assert.deepEqual([cuspDotIn(CUSP_LEAST), cuspDotIn(8), cuspArrowIn(10), cuspArrowIn(18)], [0, 1, 0, 1]);
  for (let rad = 2; rad < 20; rad *= 1.01) for (const f of [cuspDotIn, cuspArrowIn]) { const more = f(1.01 * rad) - f(rad); assert.ok(more >= 0 && more < 0.034, `${rad.toFixed(2)} px: ${more.toFixed(3)}`); }
});
