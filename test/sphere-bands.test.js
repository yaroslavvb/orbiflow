// sphere-bands.test.js: a ball's painters lay its bands alike (src/sphere-bands.js). The card's paints the ball's cube, and the chart reads it; the canvas's lays
// every band in the chart itself. Here both paint into canvases that keep what is laid on them, and one place after another is asked which ink it has.
import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { createTape, createTapeGL } from '../tools/lib/gl-tape.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { createSphereCubemapPass } from '../src/sphere-gl.js';
import { CUBE_FACES } from '../src/sphere-cube-faces.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { SPHERE_CHARTS, sphereChartGeom, unprojectSphere } from '../src/sphere-chart.js';
import { makeModel, parseSignature, applyView } from '../src/model.js';
import { sceneSphere } from '../src/sphere.js';
import { collars } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { weave } from '../src/weave.js';
import { I3, apply3, dot3, transpose3 } from '../src/gl-math.js';

const COLORS = ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9'], GROUND = '#000000', EDGE = '#070b0b';

/** A path that keeps its rounds, each with the box round it. */
class Path {
  rounds = [];
  moveTo(x, y) { this.rounds.push({ pts: [[x, y]], box: [x, x, y, y] }); }
  lineTo(x, y) { const { pts, box } = this.rounds.at(-1); pts.push([x, y]); box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y); }
  quadraticCurveTo(a, b, x, y) { const [u, v] = this.rounds.at(-1).pts.at(-1); this.lineTo((u + 2 * a + x) / 4, (v + 2 * b + y) / 4); this.lineTo(x, y); }
  arc(x, y, r, from, till, back = false) { const TAU = 2 * Math.PI, by = back ? -((((from - till) % TAU) + TAU) % TAU) : (((till - from) % TAU) + TAU) % TAU; for (let i = 0; i <= 60; i++) this.lineTo(x + r * Math.cos(from + (by * i) / 60), y + r * Math.sin(from + (by * i) / 60)); }
  closePath() {}
}
/** A canvas that keeps what is laid on it as paths, in order: { path, ink, wide } (wide: half the pen of a line). */
function keeping() {
  const canvas = { width: 0, height: 0, laid: [], __tapeSource: () => 'canvas' }, state = { canvas, lineWidth: 1, fillStyle: '', strokeStyle: '' };
  // (the ground's own ink over a band is none: as in the gap that a band of the Kagome's clears)
  const lay = (ink, wide) => (path) => { if (path instanceof Path) canvas.laid.push({ path, ink: typeof ink() !== 'string' || ink() === GROUND ? '' : ink(), wide: wide() }); };
  Object.assign(state, { fill: lay(() => state.fillStyle, () => 0), stroke: lay(() => state.strokeStyle, () => state.lineWidth / 2), createRadialGradient: () => ({ addColorStop() {} }) });
  const ctx = new Proxy(state, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  canvas.getContext = () => ctx;
  return canvas;
}
function isIn(rounds, x, y) {
  let turns = 0;
  for (const { pts, box } of rounds) {
    if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) continue;
    for (let i = 0, [ax, ay] = pts.at(-1); i < pts.length; i++) {
      const [bx, by] = pts[i], side = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
      if (ay <= y && by > y && side > 0) turns++; else if (ay > y && by <= y && side < 0) turns--;
      ax = bx; ay = by;
    }
  }
  return turns !== 0;
}
function isBy(rounds, x, y, wide) {
  return rounds.some(({ pts, box }) => x > box[0] - wide && x < box[1] + wide && y > box[2] - wide && y < box[3] + wide && pts.some(([bx, by], i) => {
    if (!i) return false;
    const [ax, ay] = pts[i - 1], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 < wide * wide;
  }));
}
/** The ink on top at that place; '' where nothing is laid. */
const inkAt = (laid, x, y) => laid.findLast(({ path, wide }) => (wide ? isBy(path.rounds, x, y, wide) : isIn(path.rounds, x, y)))?.ink ?? '';

const PRINTS = {
  chain: (m) => ({ collar: collars(m) }), rings: (m) => ({ collar: printOf(m, null, 'rings') }), ripples: (m) => ({ collar: printOf(m, null, 'ripples') }), pebbles: (m) => ({ collar: printOf(m, null, 'pebbles') }),
  weave: (m) => ({ sphereWeave: weave(m) }), kagome: (m) => ({ sphereWeave: weave(m), woven: true }),
};
/** What each of the two paints of that ball in that chart, as a question: (x, y) => the ink there, null beside the ball. */
function painted(sig, print, chart, { width: W, height: H }, zoom) {
  const m = makeModel(parseSignature(sig)), page = swapGlobals({ Path2D: Path, document: { createElement: keeping }, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } });
  assert.ok(applyView(m, '-0.2385222_0.906087_-0.0706005_0.3422413'));
  try {
    const viewS = m.st.view, G = sphereChartGeom(chart, W, H, null, zoom), scene = sceneSphere(m.st), canon = sceneSphere({ ...m.st, view: I3 });
    const o = { kind: 'S', dark: true, ground: GROUND, edge: EDGE, colors: COLORS, collar: [], names: null, marks: false, sel: { cones: new Set() }, zoom, scene, sphereView: viewS, ...PRINTS[print](m) };
    const gl = createTapeGL({ tape: createTape() }), faces = [], put = gl.texImage2D;
    gl.texImage2D = function (target, ...a) { const canvas = a.at(-1), i = target - gl.TEXTURE_CUBE_MAP_POSITIVE_X; if (canvas?.laid && i >= 0 && i < 6) faces[i] = { laid: [...canvas.laid], side: canvas.width }; return put.call(this, target, ...a); };
    assert.ok(createSphereCubemapPass(gl, gl.createVertexArray()).render({ o, canonScene: canon, viewS, W, H, dpr: 1, cx: G.cx, cy: G.cy, Rpx: G.Rpx, RpxBase: G.RpxBase, sphereChart: chart, zoom }));
    const back = transpose3(viewS), byCard = (x, y) => {
      const at = unprojectSphere(G, x, y);
      if (!at) return null;
      const p = apply3(back, at.p), i = CUBE_FACES.reduce((best, f, k) => (dot3(p, f.F) > dot3(p, CUBE_FACES[best].F) ? k : best), 0), { F, R, D } = CUBE_FACES[i], d = dot3(p, F), { laid, side } = faces[i];
      return inkAt(laid, (side / 2) * (1 + dot3(p, R) / d), (side / 2) * (1 + dot3(p, D) / d));
    };
    const canvas = keeping(), painter = createSpherePainter(null), told = { ground: GROUND, edge: EDGE, ink: '#eef7f4', dark: true, isFluid: false, marksOff: true, commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 } };
    if (chart === 'globe') painter.paintSphereGlobe(canvas.getContext('2d'), { ...told, o, scS: scene, viewS, nS: o.collar.length, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx });
    else painter.paintSphereProjected(canvas.getContext('2d'), G, o, told);
    return { byCard, byCanvas: (x, y) => (unprojectSphere(G, x, y) ? inkAt(canvas.laid, x, y) : null) };
  } finally { page.restore(); }
}
/** Over a net of places: how much of the picture each of the two inks, and at how many of the places that either inks the other has no such ink within a px. */
function compared(sig, print, chart, { viewport: size }, zoom = 1) {
  const { byCard, byCanvas } = painted(sig, print, chart, size, zoom), NEAR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
  let n = 0, card = 0, canvas = 0, other = 0;
  for (let j = 0; j < 36; j++) for (let i = 0; i < 36; i++) {
    const x = ((i + 0.5) / 36) * size.width, y = ((j + 0.5) / 36) * size.height, a = byCard(x, y);
    if (a === null) continue;
    const b = byCanvas(x, y);
    n++; card += a !== ''; canvas += b !== '';
    if (a !== b && !NEAR.some(([dx, dy]) => byCard(x + dx, y + dy) === b) && !NEAR.some(([dx, dy]) => byCanvas(x + dx, y + dy) === a)) other++;
  }
  return { card: card / n, canvas: canvas / n, other: other / Math.max(1, card, canvas) };
}
const SCREENS = pick('laptop,ipad-chrome,pixel-10'), told = (r) => `${(100 * r.card).toFixed(1)} % inked by the card, ${(100 * r.canvas).toFixed(1)} by the canvas, ${(100 * r.other).toFixed(0)} % of it another ink`;

for (const chart of SPHERE_CHARTS) test(`${chart}: the canvas lays the bands of every print as wide as the card does, at each of his screens and at every zoom`, (t) => {
  for (const [sig, print] of [['*532', 'chain'], ['33', 'chain'], ['*532', 'weave'], ['432', 'kagome'], ['2*2', 'rings'], ['*332', 'ripples'], ['3*2', 'pebbles']]) {
    for (const screen of SCREENS) for (const zoom of screen === SCREENS[0] ? [1, 3] : [1]) {
      const r = compared(sig, print, chart, screen, zoom);
      if (process.env.TOLD) t.diagnostic(`${sig} ${print} on ${screen.id} at ${zoom}: ${told(r)}`);
      if (sig === '33' && zoom > 1) continue;                                          // (so near by there is hardly a band in sight)
      assert.ok(r.card > 0.005 && r.other < 0.045 && Math.abs(r.canvas - r.card) < 0.06 * r.card + 0.004, `${chart}, ${sig} ${print} on ${screen.id} at zoom ${zoom}: ${told(r)}`);
    }
  }
});

test('and the marks of a flat chart have the same inks and pens under the canvas\'s picture as over the card\'s, by night and by day', () => {
  const m = makeModel(parseSignature('*532')), { viewport: { width: W, height: H } } = SCREENS[1], seen = [];
  const page = swapGlobals({ Path2D: Path, document: { createElement: keeping }, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } });
  try {
    for (const chart of SPHERE_CHARTS.filter((c) => c !== 'globe')) for (const dark of [true, false]) {
      const G = sphereChartGeom(chart, W, H, null, 1), viewS = m.st.view, scene = sceneSphere(m.st), canon = sceneSphere({ ...m.st, view: I3 });
      const o = { kind: 'S', dark, colors: COLORS, collar: [], names: null, marks: true, sel: { cones: new Set() }, zoom: 1, scene, sphereView: viewS, orders: [5, 3, 2] };
      const told = () => ({ ground: GROUND, edge: EDGE, ink: '#eef7f4', dark, marksOff: false, commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 } }), lines = (canvas) => canvas.laid.filter(({ wide }) => wide).map(({ ink, wide }) => `${ink} ${2 * wide}`);
      const under = keeping(), over = keeping();
      createSpherePainter(null).paintSphereProjected(under.getContext('2d'), G, o, { ...told(), isFluid: false });
      createSpherePainter(null).paintSphereGLOverlay(over.getContext('2d'), { ...told(), o, refSc: canon, useViewOnRef: true, viewS, nS: 3, sphereChart: chart, G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, skipMarksDraw: false, hasNamesS: false });
      assert.ok(lines(under).length >= 1 || chart === 'peirce', `${chart}: the mirrors are there`);
      // (Peirce's square keeps them on a canvas of one period over a fluid, a hair wider: 1.15 px)
      if (chart !== 'peirce') assert.deepEqual(lines(under), lines(over), `${chart}, ${dark ? 'night' : 'day'}`);
      else assert.ok(lines(under).every((l) => l.startsWith(dark ? 'rgba(210,222,232,0.44)' : 'rgba(50,64,82,0.4)')), `${chart}: ${lines(under)}`);
      seen.push(...lines(under));
    }
  } finally { page.restore(); }
  assert.ok(seen.length >= 12);
});
