// What the Pattern's pane lays on its own 2D canvas over a picture in motion goes through that picture's shutter (src/pane-shutter.js): the names on their plates, marks, rings, numbers, strokes, the rim.
// His note of Sat 26 Dec 2026, 13:41: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" Until that day all of it rode sharp over the blur.
// Here in every chart that a surface lists, under a drag, a turn and a zoom, beside the average, as light, of the sharp pictures along the way. The canvas draws nothing and can be asked what it would
// show (support/lit-canvas.js). The painters themselves, in the page: tools/check/pane/what-is-laid-over-a-moving-picture-goes-through-its-shutter.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createPaneShutter, shutterOn, strokeBy, strokeWithChart, smearMarks, smearRings, smearBadges, inkAt } from '../src/pane-shutter.js';
import { drawNames, hasNamesToCome, nameAhead } from '../src/copy-labels.js';
import { strokeRim } from '../src/paint-2d.js';
import { chartGeomAt, projectIdeal, unproject } from '../src/chart.js';
import { arrowHeadHalves, cuspDotIn, markBadge, markShape } from '../src/marks.js';
import { exposureWeights } from '../src/exposure.js';
import { partExposed } from '../src/lit-exposure.js';
import { smearOf, smearOfDot, laySpecks } from '../src/smear.js';
import { sphereMarkPieces, rotatedAxes } from '../src/sphere-marks.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createPatternGhost } from '../src/pattern-ghost.js';
import { makeModel, shift } from '../src/model.js';
import { apply3, invIso, mul3, onH } from '../src/tc-group.js';
import { apply, slide } from '../src/hyp.js';
import { stepSphere, panPeirce } from '../src/sphere.js';
import { stepRiemannView } from '../src/euclid-chart.js';
import { isSheetChart, onKnot } from '../src/sphere-chart.js';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { createPageMotion } from '../src/page-motion.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { chartPane, chartsOf } from './support/chart-pane.js';
import { litCanvas, litDocument, LitPath, lightness, average } from './support/lit-canvas.js';

const W = 900, H = 700, turnOf = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
globalThis.document ??= litDocument(); globalThis.Path2D ??= LitPath; globalThis.window ??= { devicePixelRatio: 2 };
/** How often a small canvas was read, for the letters of a name. (One that nobody sees is drawn on as well: copy-labels.js, nameAhead) */
const asked = { reads: 0 }, plainCanvas = globalThis.document.createElement;
globalThis.document.createElement = (...a) => { const c = plainCanvas(...a), g = c.getContext('2d'), read = g.getImageData; g.getImageData = (...b) => { asked.reads++; return read(...b); }; for (const k of ['beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'drawImage']) g[k] ??= () => {}; return c; };
/** What stands under it: the black of most prints and a blob of the Pebbles on it, each a stored colour. */
const BLACK = [0.02, 0.02, 0.03], BLUE = [0.0, 0.45, 0.7];

/** The surface `sig` in `chart` after a part `u` of the moves `move` { turn, slide, zoom, pan, roll }, each of so much a picture; and its page's own word of the motion of the last picture (page-motion.js). */
function posed(sig, chart, move, zoom = 1) {
  const m = makeModel(sig), pane = chartPane(m, chart, { W, H, zoom }), { kind } = m, acc = createCameraAccumulator();
  const page = { view: { m, get riemannView() { return pane.euclidGeom().riemannView; } }, print: { kind: 'quotient' } };
  const { snapshotCamera, buildFrameMotion, zoomFrameMotion } = createPageMotion({ page, activeEuclidChart: () => pane.euclidChart, getSphereChart: () => pane.sphereChart, motionPacer: { getConfig: () => ({ shutter: 2, gate: 0 }) },
    disc: { euclidGeom: pane.euclidGeom, get scaleE() { return pane.euclidGeom().scaleE; } }, camAcc: acc });
  const byH = (S) => { shift(m, S); acc.addH(so21StepToPSU(S), true); }, byE = (c, s, x, y) => { m.st.view = mul3([c, -s, x, s, c, y, 0, 0, 1], m.st.view); acc.addE([c, s, x, y], true); };
  const go = (u) => {
    const { turn = 0, slide: d = 0, zoom: f = 0, pan = 0, roll = 0 } = move, a = turn * u, s = d * u;
    if (a) { if (kind === 'H') byH(turnOf(a)); else if (kind === 'E') byE(Math.cos(a), Math.sin(a), 0, 0); else stepSphere(m.st, 0, 0, a); }
    if (s) { if (kind === 'H') byH(slide([0, 0, 1], onH([Math.sinh(s) * 0.8, Math.sinh(s) * 0.6, 1]))); else if (kind === 'E') byE(1, 0, 0.8 * s, pane.euclidChart === 'ring' ? 0 : 0.6 * s); else stepSphere(m.st, -0.6 * s, 0.8 * s, 0); }
    if (pan) { panPeirce(m.st, 0.8 * pan * u, 0.6 * pan * u); pane.pan = m.st.peircePan; }
    if (roll) pane.riemannView = stepRiemannView(pane.euclidGeom().riemannView, [0, 0], [0.8 * roll * u, 0.6 * roll * u]);
    if (f) pane.zoom *= Math.exp(f * u);
  };
  const step = () => {
    acc.beginFrame(snapshotCamera()); go(1);
    const p = { openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60, taps: 12 }, own = buildFrameMotion(p), motion = own || zoomFrameMotion(p);
    // (disc.js, withZoomStep, puts the zoom into it)
    return { own, motion: motion && { ...motion, ...(move.zoom && { zoomLog: move.zoom }) } };
  };
  return { m, pane, kind, go, step, view: () => (kind === 'H' ? m.geo.M[0] : m.st.view) };
}
/** The pane as pane-shutter.js asks it, with a canvas that says what it would show. */
function shownBy(A, { exposed = true, pictures = true } = {}) {
  const canvas = litCanvas({ pictures }), el = { width: 2 * W, height: 2 * H }, { pane } = A, D = { canvas: el, shutter: 2, says: exposed, hypGeom: pane.hypGeom, sphereGeom: pane.sphereGeom, euclidGeom: pane.euclidGeom, toPoint: pane.toPoint, euclidChart: pane.euclidChart, blurInfo: () => ({ blurActive: D.says }) };
  canvas.ctx.canvas = el;
  const tell = createPaneShutter(D);
  return { D, canvas, ctx: canvas.ctx, frame: (motion, own = motion, o = {}) => tell({ kind: A.kind, print: 'pebbles', dark: true, motion: own, ...o }, motion), apart: () => tell(null, null) };
}

const PLATE = 'rgba(23,34,32,0.86)', INK = '#e6e8f0', GLOW = 'rgba(255,214,64,0.95)', TEAL = '#2fb8a6';
/** What is laid at the places `at` = [{ x, y, v }…], v a vertex or null: a name over each, and a dot, a triangle, a ring and a number by turns; and strokes, `rows`. */
function layAll(ctx, at, rows) {
  drawNames(ctx, at.map(({ x, y, v }, i) => ({ f: i, text: ['P3', 'Q', 'R12'][i % 3], x, y: y - 16, color: INK, alpha: 1, v })), PLATE, new Map());
  const mark = (i, r) => ({ c: { f: i }, x: at[i].x, y: at[i].y, r, alpha: 1, v: at[i].v }), by = (k) => at.map((_, i) => i).filter((i) => i % 4 === k);
  const path = (list, sides) => { ctx.beginPath(); for (const { x, y, r } of list) { if (sides) { for (let j = 0; j < sides; j++) { const a = (2 * Math.PI * j) / sides; if (j) ctx.lineTo(x + r * Math.cos(a), y - r * Math.sin(a)); else ctx.moveTo(x + r * Math.cos(a), y - r * Math.sin(a)); } } else ctx.arc(x, y, r); } };
  const dots = smearMarks(ctx, by(0).map((i) => mark(i, 5)), { core: GLOW });
  if (dots.length) { path(dots); ctx.fillStyle = GLOW; ctx.fill(); }
  const three = smearMarks(ctx, by(1).map((i) => mark(i, 7)), { core: inkAt(INK, 0.8) }, () => ({ n: 3, turn: 0 }));
  if (three.length) { path(three, 3); ctx.fillStyle = inkAt(INK, 0.8); ctx.fill(); }
  for (const { x, y, r } of smearRings(ctx, by(2).map((i) => mark(i, 6)), { width: 3.5, core: GLOW })) { ctx.beginPath(); for (let j = 0; j <= 24; j++) { const a = (Math.PI * j) / 12; if (j) ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); else ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); } ctx.lineWidth = 3.5; ctx.strokeStyle = GLOW; ctx.stroke(); }
  for (const m of smearBadges(ctx, by(3).map((i) => ({ ...mark(i, 6), n: 13 })), INK, '#000000')) markBadge(ctx, 13, m.x, m.y, m.r, INK, '#000000');
  strokeBy(ctx, rows.map((row) => (pen) => row.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))), { width: 2.6, edge: 2.4, core: TEAL, halo: 'rgba(12,18,17,0.5)' });
}

/**
 * The picture in the midst of the motion beside the average, as light, of sharp ones along the last of its way, at places on and about what is laid: how strong it is beside that, how alike the two are where that is left out of account, and
 * the same of the picture as it was until that day, everything as it stands.
 */
function beside(sig, chart, move, zoom = 1) {
  const A = posed(sig, chart, move, zoom), S = shownBy(A), sheet = A.kind === 'S' && isSheetChart(A.pane.sphereGeom().chartId);
  S.frame(null);
  // (two pictures of it: the soft end of the second one's shutter goes by the first)
  let last = null;
  for (let i = 0; i < 2; i++) { last = A.step(); S.canvas.clear(); S.frame(last.motion, last.own); if (i === 0) shutterOn(S.ctx); }
  const shut = shutterOn(S.ctx);
  assert.ok(shut, `${sig} ${chart}: a shutter is open`);
  // things at even places of the window, each at a point of the surface
  const B = (u) => { const P = posed(sig, chart, move, zoom); P.go(u); return P; }, now = B(2), things = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { const x = 0.12 * W + (0.76 * W * (i + 0.5 * (j % 2))) / 4.5, y = 0.16 * H + (0.7 * H * j) / 3, p = now.pane.toPoint(x, y)?.p; if (p && now.pane.toScreen(p, [x, y]) && !(sheet && onKnot(chart, p, 0.2))) things.push({ x, y, own: apply3(invIso(A.kind, now.view()), p) }); }
  const N = 14, w = exposureWeights(N, Math.max(0, shut.steps - 1)), poses = Array.from({ length: N }, (_, j) => B(2 - ((j + 0.5) / N) * shut.steps));
  // (where a thing was; nowhere: it came over the edge of a ball or a round picture, and is left out)
  const ways = things.map((t) => { const way = []; let near = [t.x, t.y]; for (const P of poses) { const q = P.pane.toScreen(apply3(P.view(), t.own), near); if (!q || Math.hypot(q[0] - near[0], q[1] - near[1]) > 60) return null; way.push((near = q)); } return way; });
  const seen = things.map((_, i) => i).filter((i) => ways[i]);
  // a short way of the surface from every third of them, 34 px of the canvas as it stands: its points, and where they were
  const lines = seen.filter((_, k) => k % 3 === 0).map((i) => { const { x, y } = things[i], a = 0.7 * i, pts = Array.from({ length: 5 }, (_, k) => now.pane.toPoint(x + (20 + 8.5 * k) * Math.cos(a), y + (20 + 8.5 * k) * Math.sin(a))?.p); return pts.every(Boolean) ? pts.map((p) => apply3(invIso(A.kind, now.view()), p)) : null; }).filter(Boolean);
  const rowsOf = (P, nears) => lines.map((l, k) => l.map((own, j) => P.pane.toScreen(apply3(P.view(), own), nears ? nears[k][j] : null))), rows = rowsOf(now), was = [];
  for (const P of poses) was.push(rowsOf(P, was.at(-1) || rows));
  const at = seen.map((i) => ({ x: things[i].x, y: things[i].y, v: sheet ? [things[i].x, things[i].y] : [things[i].x, things[i].y, apply3(now.view(), things[i].own)] }));
  layAll(S.ctx, at, rows);
  const sharp = (of, rows) => { const c = litCanvas({ pictures: true }); layAll(c.ctx, seen.map((i) => ({ x: of(i)[0], y: of(i)[1], v: null })), rows); return c; };
  const stands = sharp((i) => [things[i].x, things[i].y], rows), all = poses.map((_, j) => sharp((i) => ways[i][j], was[j]));
  const places = [];
  for (const i of seen) for (let k = 0; k < 40; k++) { const [x, y] = ways[i][(7 * k) % N], u = (k * 0.618) % 1, v = (k * 0.414) % 1; places.push([x + 44 * (u - 0.5), y - 8 + 40 * (v - 0.5)]); }
  for (let l = 0; l < lines.length; l++) for (let k = 0; k < 20; k++) { const [x, y] = was[(7 * k) % N][l][k % 5]; places.push([x + 8 * (((k * 0.618) % 1) - 0.5), y + 8 * (((k * 0.414) % 1) - 0.5)]); }
  let ab = 0, aa = 0, bb = 0, sb = 0, ss = 0, off = 0, offSharp = 0, n = 0;
  for (const p of places) for (const G of [BLACK, BLUE]) {
    const L = (c) => c.map((x, i) => lightness([x, x, x]) - lightness([G[i], G[i], G[i]])), mean = L(average(all.map((c, j) => [c.at(p, G), w[j]]))), got = L(S.canvas.at(p, G)), old = L(stands.at(p, G)), dot = (a, b) => a.reduce((m, x, i) => m + x * b[i], 0);
    if (Math.max(Math.hypot(...mean), Math.hypot(...got), Math.hypot(...old)) < 1.5) continue;
    n++; ab += dot(mean, got); aa += dot(mean, mean); bb += dot(got, got); sb += dot(mean, old); ss += dot(old, old);
    off += dot(mean.map((x, i) => x - got[i]), mean.map((x, i) => x - got[i])); offSharp += dot(mean.map((x, i) => x - old[i]), mean.map((x, i) => x - old[i]));
  }
  const far = seen.map((i) => Math.hypot(ways[i][N - 1][0] - things[i].x, ways[i][N - 1][1] - things[i].y));
  return { places: n, things: seen.length, far: Math.max(...far), strength: ab / aa, alike: ab / Math.sqrt(aa * bb), off: Math.sqrt(off / n / 3), sharp: Math.sqrt(offSharp / n / 3), wasAlike: sb / Math.sqrt(aa * ss) };
}

const said = (r) => Object.entries(r).map(([k, x]) => `${k} ${Number(x).toFixed(2)}`).join(', ');
for (const sig of ['3333', '442', '22*', '5•', '532']) test(`${sig}: what is laid over a moving picture is the average of the sharp ones, in every chart it lists, under a drag, a turn and a zoom`, () => {
  const { kind } = makeModel(sig), far = [], seen = [];
  for (const chart of chartsOf(makeModel(sig))) for (const [name, move] of Object.entries({ 'a drag': { slide: kind === 'E' ? 0.12 : 0.05 }, 'a turn': { turn: 0.045 }, 'a zoom': { zoom: 0.035 }, 'the sheet slid': { pan: 0.05 }, 'the sphere turned': { roll: 0.04 } })) {
    const sheet = kind === 'S' && isSheetChart(chartPane(makeModel(sig), chart).sphereGeom().chartId);
    if ((name === 'the sheet slid' && !sheet) || (name === 'the sphere turned' && chart !== 'riemann') || (chart === 'ring' && name !== 'a drag')) continue;
    const r = beside(sig, chart, move), line = `${chart}, ${name}: ${said(r)}`;
    seen.push(line);
    if (!(r.things >= 4 && r.places > 60 && r.far > 3)) far.push(`too little to look at: ${line}`);
    else if (!(r.alike > 0.9 && r.strength > 0.75 && r.strength < 1.25 && r.off < 0.6 * r.sharp)) far.push(line);
  }
  assert.deepEqual(far, [], `of ${seen.length}:\n${seen.join('\n')}`);
});

/** What a painter would do in a picture of `A`: what was drawn, as text. */
const told = (ops) => ops.map((o) => (o.picture ? 'a small picture' : [o.line, o.cap, o.dash, o.rgb.map((x) => x.toFixed(3)), o.a.toFixed(4), o.corners].join(' ')));

test('a picture that stands, a hand that goes less than a hair, and what is painted for another shutter to take: all is drawn as at rest', () => {
  const move = { slide: 0.05 }, look = { width: 2.6, edge: 2.4, dash: [7, 5], core: TEAL, halo: 'rgba(12,18,17,0.5)' }, at = [[300, 300], [500, 420], [620, 260]];
  const lay = (S, points) => { layAll(S.ctx, at.map(([x, y]) => ({ x, y, v: points ? [x, y, points(x, y)] : null })), []); strokeBy(S.ctx, [(pen) => { pen.moveTo(120, 200); pen.lineTo(700, 380); }], look); return told(S.canvas.ops); };
  const own = litCanvas({ pictures: true }), plain = lay({ ctx: own.ctx, canvas: own });
  /** Pictures of a surface: the first two of a motion, and what the third is told. → what it draws */
  const third = (sig, chart, how, { exposed = true, o = {}, by = move } = {}) => {
    const A = posed(sig, chart, by), S = shownBy(A, { exposed }), points = (x, y) => A.pane.toPoint(x, y).p;
    S.frame(null); for (let i = 0; i < 2; i++) { const { motion, own } = A.step(); S.frame(motion, own, o); }
    how(A, S); S.canvas.clear();
    return { drew: lay(S, points), S };
  };
  const step = (o = {}) => (A, S) => { const { motion, own } = A.step(); S.frame(motion, own, o); };
  assert.notDeepEqual(third('3333', 'disc', step()).drew, plain, 'over an exposed picture it is not');
  assert.deepEqual(third('3333', 'disc', (A, S) => S.frame(null)).drew, plain, 'the picture stands');
  assert.deepEqual(third('3333', 'disc', step(), { exposed: false }).drew, plain, 'its painter had no shutter yet');
  assert.deepEqual(third('3333', 'disc', step({ underShut: false })).drew, plain, 'a fluid whose shutter did not run');
  assert.deepEqual(third('532', 'globe', step({ underPaint: () => {} })).drew, plain, 'a ball under the Clocks: they take this canvas through their own');
  // (a drawing on a round picture lends its canvas to the pane's own shutter since Sun 27 Dec 2026, disc.js, blurRound. The Clocks have one of their own there, whatever the pane's painters say)
  const lent = { underPaint: () => {}, underLent: true };
  assert.deepEqual(third('442', 'proj', step(lent), { exposed: false }).drew, plain, 'Draw on the projective disc, where the pane\'s shutter has not taken it');
  assert.notDeepEqual(third('442', 'proj', step(lent)).drew, plain, 'and where it has');
  assert.notDeepEqual(third('442', 'proj', step({ underPaint: () => {} }), { exposed: false }).drew, plain, 'the Clocks there');
  assert.deepEqual(third('3333', 'disc', (A, S) => S.apart()).drew, plain, 'a picture that is none of the pane\'s own');
  assert.deepEqual(third('3333', 'disc', step(), { by: { slide: 0.0008 } }).drew, plain, 'and a hair is no way');
  const { S } = third('3333', 'disc', step()), pool = litCanvas({ pictures: true });
  pool.ctx.canvas = { width: 2 * W, height: 2 * H };
  assert.equal(shutterOn(pool.ctx), null, 'the pool\'s canvas has none'); assert.ok(shutterOn(S.ctx), 'the pane\'s own has one');
});

test('the rim stands under a drag and goes with a zoom, and what was laid so is not kept', () => {
  for (const [sig, chart] of [['3333', 'disc'], ['3333', 'klein'], ['3333', 'band'], ['442', 'proj'], ['442', 'riemann'], ['532', 'globe'], ['532', 'lambert']]) {
    const rim = (S, G) => { S.canvas.clear(); strokeRim(S.ctx, G.cx, G.cy, G.Rpx, 1.3, true, false, G.y0, W, chart === 'band', G.yTop, !!G.upright, G.xLeft, G.xRight, H); return S.canvas.ops; };
    const D0 = posed(sig, chart, { slide: 0.05 }, 0.7), S = shownBy(D0);
    S.frame(null); for (let i = 0; i < 2; i++) { const { motion, own } = D0.step(); S.frame(motion, own); }
    assert.equal(rim(S, D0.pane.hypGeom()).every((o) => o.line === 1.3), true, `${sig} ${chart}: under a drag it is a line, as at rest`);
    const Z = posed(sig, chart, { zoom: 0.03 }, 0.7), T = shownBy(Z);
    T.frame(null); const one = Z.step(); T.frame(one.motion, one.own); shutterOn(T.ctx);
    const G1 = Z.pane.hypGeom(), two = Z.step(), kept = T.frame(two.motion, two.own), G2 = Z.pane.hypGeom(), ops = rim(T, G2), { steps } = shutterOn(T.ctx);
    assert.equal(kept, false, `${sig} ${chart}: nothing had been laid yet`);
    assert.ok(ops.length > 3 && ops.every((o) => !o.line), `${sig} ${chart}: under a zoom it is a smear`);
    // (across the way from where it was to where it is, its light is there and nowhere else)
    const along = chart === 'band' ? (k) => [W / 2, G2.yTop + k * (G1.yTop - G2.yTop)] : (k) => [G2.cx + 0.6 * (G2.Rpx + k * (G1.Rpx - G2.Rpx)), G2.cy + 0.8 * (G2.Rpx + k * (G1.Rpx - G2.Rpx))], light = (k) => lightness(T.canvas.at(along(k), BLACK)) - lightness(BLACK);
    assert.ok(light(0.5) > 3 && light(-0.6) < 0.5 && light(steps + 0.6) < 0.5, `${sig} ${chart}: ${[-0.6, 0.5, steps + 0.6].map((k) => light(k).toFixed(1))}`);
    assert.equal(T.frame(null), true, `${sig} ${chart}: the picture after it lays the canvas anew`);
    assert.equal(rim(T, G2).every((o) => o.line === 1.3), true, `${sig} ${chart}: and the rim is a line again`);
  }
});

/** The light of a stored value. */
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// (how light it is under what is laid is told by the print, and a colour as light as that was laid with no strength at all: the grey outline of a round picture went out for the whole of a zoom over the Quotient and the
//  Pants, by night, found before the release of Sun 27 Dec 2026. It lies on the page's own ground)
/** How much of its light at rest the outline of a picture has in a zoom of so much a picture, all of it across its way: over the page, more than that has or less. `bytes`: on a canvas of 255 steps. */
function lightOfOutline(sig, chart, { print, dark, zoom, bytes = false }) {
  const A = posed(sig, chart, { zoom }, 0.7), S = shownBy(A), page = dark ? [0.0745, 0.0745, 0.09] : [1, 1, 1], ink = dark ? [0.365, 0.42, 0.408] : [0.49, 0.541, 0.529], o = { print, dark };
  S.frame(null, null, o); for (let i = 0; i < 2; i++) { const { motion, own } = A.step(); S.canvas.clear(); S.frame(motion, own, o); shutterOn(S.ctx); }
  const G = A.pane.hypGeom(), isBand = chart === 'band', at = (r) => (isBand ? [G.cx + 90, G.cy + (G.y0 - G.cy) * (1 + r / Math.abs(G.y0 - G.cy))] : [G.cx + 0.6 * (G.Rpx + r), G.cy + 0.8 * (G.Rpx + r)]), far = 40 + 900 * Math.abs(zoom);
  strokeRim(S.ctx, G.cx, G.cy, G.Rpx, 1.3, dark, false, G.y0, W, isBand, G.yTop, !!G.upright, G.xLeft, G.xRight, H);
  let got = 0; for (let r = -far; r < far; r += 0.1) got += 0.1 * (lin(S.canvas.at(at(r), page, bytes)[1]) - lin(page[1]));
  return got / (1.3 * (lin(ink[1]) - lin(page[1])));
}
test('the outline of a round picture is there all through a zoom, with the light that it has at rest, whatever print is in it, by night and by day', () => {
  const far = [], seen = [];
  for (const [sig, chart] of [['3333', 'disc'], ['3333', 'klein'], ['632', 'riemann'], ['632', 'proj']]) for (const print of ['quotient', 'pants', 'pebbles', 'jets']) for (const dark of [true, false]) for (const zoom of [0.03, -0.03]) {
    const got = lightOfOutline(sig, chart, { print, dark, zoom }), line = `${sig} ${chart}, ${print}, ${dark ? 'by night' : 'by day'}, ${zoom > 0 ? 'in' : 'out'}: ${got.toFixed(2)} of its light`;
    seen.push(line); if (!(got > 0.8 && got < 1.25)) far.push(line);
  }
  assert.deepEqual(far, [], seen.join('\n'));
});
// (each height of the smear was so faint that a canvas rounded it to nothing: by night the way of a rim that a hand zoomed fast was a hair darker than the page, by day it was the page, and the rim came back as the hand held still. Found on Wed 30 Dec 2026)
test('… and in a fast zoom on a canvas that has 255 steps of a colour, as a real one has: never gone, a band\'s two edges neither', () => {
  const far = [], seen = [];
  for (const [sig, chart] of [['3333', 'disc'], ['3333', 'klein'], ['3333', 'band'], ['632', 'riemann'], ['632', 'proj']]) for (const dark of [true, false]) for (const zoom of dark ? [0.03, 0.12, -0.12, 0.2] : [0.03, 0.07, -0.07, 0.12]) {
    const got = lightOfOutline(sig, chart, { print: 'pebbles', dark, zoom, bytes: true }), line = `${sig} ${chart}, ${dark ? 'by night' : 'by day'}, ${zoom}: ${got.toFixed(2)} of its light`;
    seen.push(line); if (!(got > 0.5 && got < 1.6)) far.push(line);
  }
  if (process.env.SAY) console.log(seen.join('\n'));
  assert.deepEqual(far, [], seen.join('\n'));
});
test('the rim of a ball a hundred times as large as the pane asks for as few calls in a zoom as a small one\'s, and has its light', () => {
  const page = [0.0745, 0.0745, 0.09], ink = [0.365, 0.42, 0.408], calls = [];
  for (const R of [260, 2600, 64000, 400000]) {
    // (through a place of the pane, aslant; the hand on another one)
    const canvas = litCanvas(), el = { width: 2 * W, height: 2 * H }, k = 0.97, at = (s) => { const r = R * k ** -s, x = 520 - R * 0.6, y = 300 - R * 0.8; return chartGeomAt('disc', W, H, 0, 200 + (x - 200) * k ** -s, 500 + (y - 500) * k ** -s, r, 1); };
    let G = at(-2), n = 0; canvas.ctx.canvas = el; const D = { canvas: el, shutter: 2, hypGeom: () => G, toPoint: (x, y) => unproject(G, x, y), euclidChart: 'plane', blurInfo: () => ({ blurActive: true }) }, tell = createPaneShutter(D), motion = { kind: 'H', X: null, zoomLog: -Math.log(k), open: 1 / 60, step: 1 / 60, shutter: 2 };
    const ctx = new Proxy(canvas.ctx, { get: (o, name) => (typeof o[name] === 'function' ? (...a) => { n++; return o[name](...a); } : o[name]), set: (o, name, v) => { o[name] = v; return true; } });
    for (const s of [-2, -1, 0]) { G = at(s); tell({ kind: 'H', print: 'pebbles', dark: true, motion }, motion); canvas.clear(); n = 0; strokeRim(ctx, G.cx, G.cy, G.Rpx, 1.2, true); }
    let got = 0; for (let r = -40; r < 40; r += 0.1) got += 0.1 * (lin(canvas.at([520 + 0.6 * r, 300 + 0.8 * r], page)[1]) - lin(page[1]));
    const light = got / (1.2 * (lin(ink[1]) - lin(page[1]))); calls.push(n);
    assert.ok(light > 0.8 && light < 1.25, `a radius of ${R}: ${light.toFixed(2)} of its light`);
  }
  assert.ok(Math.max(...calls) < 400, `${calls} calls of the canvas`);
});
test('a colour as light as the ground that is told is laid for as long as it was there, for the ground may be another one', () => {
  for (const own of ['rgb(102,102,102)', 'rgb(110,96,105)', 'rgba(104,100,102,0.6)']) for (const alpha of [1, 0.5]) {
    const A = posed('442', 'plane', { slide: 0.05 }), S = shownBy(A), row = [[200, 200], [700, 430]];
    S.frame(null); for (let i = 0; i < 2; i++) { const { motion, own } = A.step(); S.canvas.clear(); S.frame(motion, own, { print: 'quotient' }); shutterOn(S.ctx); }
    const shut = shutterOn(S.ctx); shut.lines(S.ctx, [{ rows: [row], alpha }], { width: 3, edge: 0, core: own, halo: own });
    const [dx, dy] = shut.oneBack(row[0]), shows = [0.2, 0.5, 0.8].map((s) => lightness(S.canvas.at([450 + s * shut.steps * dx, 315 + s * shut.steps * dy], BLACK)) - lightness(BLACK));
    assert.ok(shows.every((l) => l > 3 && l < 45), `${own}, a strength of ${alpha}: ${shows.map((l) => l.toFixed(1))} L* over black`);
  }
});
test('by day the white under the line of a cut to come is there in motion over the colours of a print', () => {
  // (the line itself as blue as the print, so that the white alone is seen)
  const blue = 'rgb(0,115,179)', look = { width: 2.6, edge: 2.4, dash: [7, 5], core: blue, halo: 'rgba(255,255,255,0.62)' }, ends = [[200, 200], [700, 430]], o = { dark: false }, lay = (ctx, [p, q]) => strokeBy(ctx, [(pen) => { pen.moveTo(...p); pen.lineTo(...q); }], look);
  for (const print of ['pebbles', 'jets', 'quotient']) {
    const A = posed('442', 'plane', { slide: 0.12 }), S = shownBy(A);
    S.frame(null, null, o); for (let i = 0; i < 2; i++) { const { motion, own } = A.step(); S.canvas.clear(); S.frame(motion, own, { ...o, print }); shutterOn(S.ctx); }
    lay(S.ctx, ends);
    const shut = shutterOn(S.ctx), back = shut.oneBack(ends[0]), N = 24, w = exposureWeights(N, Math.max(0, shut.steps - 1)), all = Array.from({ length: N }, (_, j) => { const c = litCanvas(), s = ((j + 0.5) / N) * shut.steps; lay(c.ctx, ends.map((p) => [p[0] + s * back[0], p[1] + s * back[1]])); return c; });
    let got = 0, mean = 0;
    for (let k = 0; k < 60; k++) for (let r = -30; r <= 30; r += 0.7) { const p = [300 + 5 * k + 0.42 * r, 246 + 2.3 * k - 0.9 * r], L = (c) => lightness(c) - lightness(BLUE); got += L(S.canvas.at(p, BLUE)); mean += L(average(all.map((c, j) => [c.at(p, BLUE), w[j]]))); }
    assert.ok(mean > 100 && got / mean > 0.5 && got / mean < 1.35, `${print}: ${(got / mean).toFixed(2)} of its light`);
  }
});

/** Things laid at (x, y), each as its painter has it: what the shutter gives back is drawn as at rest. */
const LAID = {
  'a name': (ctx, x, y, v) => drawNames(ctx, [{ f: 0, text: 'P3', x, y, color: INK, alpha: 1, v }], PLATE, new Map()),
  'the glow of a chosen point': (ctx, x, y, v) => {
    for (const q of smearRings(ctx, [{ c: { f: 0 }, x, y, r: 7, alpha: 1, v }], { width: 4.6, core: GLOW }, () => ({ n: 3, turn: 0.3 }))) { const p = new LitPath(); markShape(p, 3, q.x, q.y, q.r, 0.3); ctx.beginPath(); [...p.rows[0], p.rows[0][0]].forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.lineWidth = 4.6; ctx.strokeStyle = GLOW; ctx.stroke(); }
  },
  'a ring': (ctx, x, y, v) => { for (const q of smearRings(ctx, [{ c: { f: 0 }, x, y, r: 6, alpha: 1, v }], { width: 3.5, core: GLOW })) { ctx.beginPath(); for (let j = 0; j <= 48; j++) { const a = (Math.PI * j) / 24; if (j) ctx.lineTo(q.x + q.r * Math.cos(a), q.y + q.r * Math.sin(a)); else ctx.moveTo(q.x + q.r, q.y); } ctx.lineWidth = 3.5; ctx.strokeStyle = GLOW; ctx.stroke(); } },
  'a number': (ctx, x, y, v) => { for (const q of smearBadges(ctx, [{ c: { f: 0 }, n: 13, x, y, r: 6, alpha: 1, v }], INK, '#000000')) markBadge(ctx, 13, q.x, q.y, q.r, INK, '#000000'); },
  'dashes': (ctx, x, y) => { ctx.lineCap = 'round'; strokeBy(ctx, [(pen) => { pen.moveTo(x - 20, y - 8); pen.lineTo(x + 20, y + 8); }], { width: 2.6, dash: [7, 5], edge: 2.4, core: TEAL, halo: 'rgba(12,18,17,0.5)' }); },
};
// (found before the release of Sun 27 Dec 2026: the names of 3333 went from a sharp drawing to a smeared one and back 15 to 34 times in a drag of two seconds, for a mouse that goes 60 to 90 px a second goes 1, 1.4 or 2 px in a picture. And the
//  smeared one was softer and bolder, and the glow of a chosen point another shape)
test('a slow hand goes a px in the one picture and two in the next: what is laid changes its drawing once, as the hand sets out, and at a px a picture it looks as at rest', (t) => {
  let now = 1000; t.mock.method(performance, 'now', () => now);              // (a picture that comes late is another motion's first: pane-shutter.js, RECENT_MS)
  const m = makeModel('442'), pane = chartPane(m, 'plane', { W, H }), { scaleE } = pane.euclidGeom(), told = (ops) => ops.map((o) => (o.picture ? 'p' : o.line ? 'l' : 'f')).join('') + ops.reduce((n, o) => n + o.corners, 0);
  for (const [name, lay] of Object.entries(LAID)) for (const hand of [[[1, 0], [1, 1], [2, 0], [1, 0], [2, 1], [1, 1], [1, 0], [1, 1], [2, 0]], [[1, 1], [1, 0], [1, 1], [2, 1], [1, 0]]]) {
    const S = shownBy({ m, pane, kind: 'E' }), drawings = [], apart = [], light = [];
    S.frame(null);
    for (let i = 0, x = 300.3, y = 300.4; i < 27; i++) {
      const [dx, dy] = hand[i % hand.length], rest = litCanvas({ pictures: true }); x += dx; y += dy; now += 1000 / 60;
      S.canvas.clear(); S.frame({ kind: 'E', X: { k: 0, br: (60 * dx) / scaleE, bi: (-60 * dy) / scaleE }, open: 2 / 60, step: 1 / 60, shutter: 2, frameT: 1 / 60 });
      const v = [x, y, pane.toPoint(x, y).p]; lay(S.ctx, x, y, v); lay(rest.ctx, x, y, v);
      drawings.push(told(S.canvas.ops) === told(rest.ops) ? 'S' : 'm');
      if (Math.hypot(dx, dy) > 1.5) continue;
      let n = 0, off = 0, a = 0, b = 0;
      for (let u = -26; u <= 26; u += 0.7) for (let w = -16; w <= 16; w += 0.7) { const q = [x + u, y + w], is = lightness(S.canvas.at(q, BLUE)) - lightness(BLUE), was = lightness(rest.at(q, BLUE)) - lightness(BLUE); if (Math.abs(is) < 1 && Math.abs(was) < 1) continue; n++; a += is; b += was; if (Math.abs(is - was) > 15) off++; }
      apart.push(off / n); light.push(a / b);
    }
    const changes = drawings.filter((d, i) => i && d !== drawings[i - 1]).length, said = `${name}, ${JSON.stringify(hand)}: ${drawings.join('')}, at a px a picture ${(100 * Math.max(...apart)).toFixed(0)} % of it is otherwise than at rest, with ${Math.min(...light).toFixed(2)} to ${Math.max(...light).toFixed(2)} of its light`;
    // (a dashed line stands to the hair where its way is less than that, and is the pen's: it may be so in one picture and not in the next, and looks the same)
    if (name !== 'dashes') assert.ok(changes <= 1, said);
    // (of letters more is edge than of the rest, and this canvas has no soft ones)
    assert.ok(Math.max(...apart) < (/name|number/.test(name) ? 0.16 : 0.07) && Math.min(...light) > 0.86 && Math.max(...light) < 1.12, said);
  }
});

// (found before the release of Sun 27 Dec 2026: with one, two or three heights to a slow thing a paler one was as strong as the strongest, or half of itself. A name grows paler as a drag takes it to the rim: its plate stood at full strength
//  while its letters went, and then went in three steps. And the copies of a lit generator, paler than itself, were brighter or darker with every px that the hand went more)
test('what is paler than the rest is as strong in motion as it stands, however slowly it goes', (t) => {
  let now = 1000; t.mock.method(performance, 'now', () => now);
  const m = makeModel('442'), pane = chartPane(m, 'plane', { W, H }), { scaleE } = pane.euclidGeom(), STRONG = [1, 0.875, 0.7, 0.5, 0.3, 0.12, 0.02], far = [];
  const kinds = {
    // (what is laid, and where nothing but it is seen all the while: over the letters of a name, in the middle of a dot)
    'names': [(ctx, at) => drawNames(ctx, at.map(([x, y, v], i) => ({ f: i, text: 'P3', x, y, color: INK, alpha: STRONG[i], v })), PLATE, new Map()), () => [-5, -6.5]],
    'dots': [(ctx, at) => { for (const { x, y, alpha } of smearMarks(ctx, at.map(([x, y, v], i) => ({ c: { f: 0 }, x, y, r: 8, alpha: STRONG[i], v })), { core: GLOW })) { ctx.globalAlpha = alpha; ctx.fillStyle = GLOW; ctx.beginPath(); ctx.arc(x, y, 8); ctx.fill(); ctx.globalAlpha = 1; } }, (dx) => [-dx / 2, 0]],
  };
  for (const [name, [lay, where]] of Object.entries(kinds)) for (const dx of [1, 2, 3, 4.5, 6, 9]) {
    const S = shownBy({ m, pane, kind: 'E' }), rest = litCanvas({ pictures: true }); let at = [];
    S.frame(null);
    for (let i = 0; i < 3; i++) {
      const go = i ? dx : 2; now += 1000 / 60; at = STRONG.map((_, k) => { const x = 100.3 + 90 * k + 2 + i * dx, y = 300.4; return [x, y, [x, y, pane.toPoint(x, y).p]]; });
      S.canvas.clear(); S.frame({ kind: 'E', X: { k: 0, br: (60 * go) / scaleE, bi: 0 }, open: 2 / 60, step: 1 / 60, shutter: 2, frameT: 1 / 60 }); lay(S.ctx, at);
    }
    lay(rest.ctx, at);
    at.forEach(([x, y], k) => { const [u, w] = where(dx), q = [x + u, y + w], is = lightness(S.canvas.at(q, BLUE)), was = lightness(rest.at(q, BLUE)); if (Math.abs(is - was) > 1.5) far.push(`${name}, ${dx} px a picture, a strength of ${STRONG[k]}: L* ${is.toFixed(1)}, and ${was.toFixed(1)} as it stands`); });
  }
  assert.deepEqual(far, []);
});

// (until Sat 26 Dec 2026 nothing took a ball along in its pane, and its middle stood. Alt and a drag do, and three fingers, and what lay over the ball had no way then, for its way was told by the turn, the slide of a sheet and the zoom)
test('what lies over a ball goes through the shutter while a hand takes all of it along, on every chart of it: the names, what is chosen, the outline', () => {
  for (const chart of chartsOf(makeModel('532'))) {
    const A = posed('532', chart, {}), S = shownBy(A), { sphereGeom, toPoint } = A.pane, went = [9, -5];
    let u = 0;
    S.D.hypGeom = S.D.sphereGeom = () => { const G = sphereGeom(); return { ...G, cx: G.cx + u * went[0], cy: G.cy + u * went[1] }; };
    S.D.toPoint = (x, y) => toPoint(x - u * went[0], y - u * went[1]);
    // (as the pane tells it: a zoom by a hair about a place far off, exposure.js, SLIDE_AS_ZOOM)
    const motion = { kind: 'S', X: { k: 0, br: 0, bi: 0 }, open: 2 / 60, step: 1 / 60, shutter: 2, frameT: 1 / 60, zoomLog: 5e-4 };
    S.frame(null); for (let i = 0; i < 2; i++) { u++; S.canvas.clear(); S.frame(motion, null); }
    const shut = shutterOn(S.ctx), G = S.D.sphereGeom(), [x, y] = [G.cx + 60, G.cy - 40], p = S.D.toPoint(x, y).p, back = shut?.oneBack([x, y, p]);
    assert.ok(shut && Math.hypot(back[0] + went[0], back[1] + went[1]) < 1e-6, `${chart}: a thing on it came from where it was, ${back}`);
    layAll(S.ctx, [[0, 0], [60, -40], [-70, 30], [40, 60]].map(([a, b]) => ({ x: G.cx + a, y: G.cy + b, v: [G.cx + a, G.cy + b, S.D.toPoint(G.cx + a, G.cy + b).p] })), []);
    assert.ok(S.D.laidOver().exposed && S.canvas.ops.length > 8 && S.canvas.ops.every((o) => !o.line), `${chart}: names, marks, rings and numbers are smears`);
    if (!['globe', 'lambert', 'projdisc'].includes(chart)) continue;
    S.canvas.clear(); strokeRim(S.ctx, G.cx, G.cy, G.Rpx, 1.3, true);
    assert.ok(S.canvas.ops.length > 3 && S.canvas.ops.every((o) => !o.line), `${chart}: and so is its outline`);
  }
});

// (found before the release of Sun 27 Dec 2026: the first picture of the first scroll on a fresh page took 23 to 49 ms, where the page before took 4: a scroll set out with a hitch)
test('what a motion asks for a name is there before the first motion comes: its letters at every quarter of a pixel, one of them at a time', () => {
  const m = makeModel('442'), pane = chartPane(m, 'plane', { W, H }), { scaleE } = pane.euclidGeom(), S = shownBy({ m, pane, kind: 'E' }), at = (u) => [['Y7', INK], ['Z8', TEAL], ['Y7', TEAL]].map(([text, color], f) => { const x = 200 + 90 * f + u, y = 300 + u / 3; return { f, text, x, y, color, alpha: 1, v: [x, y, pane.toPoint(x, y).p] }; });
  S.ctx.font = '600 13px x'; while (nameAhead()) { /* (those of the tests before) */ }
  S.frame(null); drawNames(S.ctx, at(0), PLATE, new Map()); assert.ok(hasNamesToCome(), 'a picture at rest with names that are new');
  let steps = 0; const reads = []; while (hasNamesToCome()) { const was = asked.reads; assert.ok(nameAhead()); reads.push(asked.reads - was); steps++; }
  assert.deepEqual([steps, reads], [12, Array(12).fill(1)]);
  const before = asked.reads; for (let i = 1; i < 9; i++) { const u = 5.13 * i; S.canvas.clear(); S.frame({ kind: 'E', X: { k: 0, br: (60 * 5.13) / scaleE, bi: (-20 * 5.13) / scaleE }, open: 2 / 60, step: 1 / 60, shutter: 2, frameT: 1 / 60 }); drawNames(S.ctx, at(u), PLATE, new Map()); }
  assert.ok(S.canvas.ops.some((o) => o.picture), 'the names go through the shutter');
  assert.equal(asked.reads - before, 0, 'and nothing is read for them then');
  S.frame(null); drawNames(S.ctx, at(3), PLATE, new Map()); assert.ok(!hasNamesToCome(), 'nor is a name that is known made ready again');
});

// (a pen mixes the numbers of the screen, by which an edge half covered has a third of a light letter's light. Spread by how much of a pixel is covered the names had a twelfth more light in motion than at rest)
test('the letters of a name that has gone no way yet are as the pen draws them, the half covered pixels of their edges too', async (t) => {
  const was = globalThis.document; t.after(() => { globalThis.document = was; });
  // (a canvas on which a word covers half of every pixel of a block)
  globalThis.document = { createElement: () => {
    const c = { width: 1, height: 1, getContext: () => g }, g = {
      canvas: c, setTransform() {}, fillText() {}, measureText: () => ({ width: 14, fontBoundingBoxAscent: 0 }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }), putImageData(image) { c.shows = image; },
      getImageData(_x, _y, w, h) { const data = new Uint8ClampedArray(4 * w * h); for (let j = 12; j < 24; j++) for (let i = 8; i < 22; i++) data[4 * (j * w + i) + 3] = 128; return { data }; },
    };
    return c;
  } };
  const { laySmearedWords } = await import('../src/smear.js?alone'), plate = 0.13;
  for (const [color, rgb] of [['#0072b2', [0, 0.447, 0.698]], ['#e6e8f0', [0.902, 0.91, 0.941]]]) {
    const laid = []; laySmearedWords({ drawImage: (c, x, y, w, h) => laid.push([c.shows, x, y, w, h]) }, [{ word: { text: color, x: 50, y: 50, wide: 14, color, font: 'x' }, rgb, d: new Float64Array(8), alpha: 1 }], { ground: plate, soft: 0, dpr: 2 });
    const [[{ data, width }, x, y]] = laid, at = 4 * ((y + 6) * width + x + 14), is = plate + (data[at + 3] / 255) * (data[at + 2] / 255 - plate), pen = plate + (128 / 255) * (rgb[2] - plate);
    assert.ok(Math.abs(is - pen) < 0.012, `${color}: ${is.toFixed(3)}, and by the pen ${pen.toFixed(3)}`);
  }
});

// (found in WebKit, the engine of his iPad, in the same night: a letter whose foot is asked for between two rows of pixels stands on the lower one there, and Chrome takes the nearer. By Chrome's rule a name stood a pixel higher than the pen had
//  it in half the pictures of a slow drag)
test('the letters of a name stand on the row of pixels where this browser\'s own pen sets them, the nearer one or the one below', async (t) => {
  const was = globalThis.document, UNDER = 4.17; t.after(() => { globalThis.document = was; });
  for (const [name, row] of [['nearer', Math.round], ['below', Math.ceil]]) {
    // (a canvas on which a word is a block of ten pixels by nine that stands on its foot, and that is UNDER px below its middle)
    globalThis.document = { createElement: () => {
      let k = 1, e = 0, f = 0, blocks = [];
      const c = { width: 1, height: 1, getContext: () => g }, g = {
        canvas: c, textBaseline: '', setTransform(a, _b, _c, _d, x, y) { k = a; e = x; f = y; blocks = []; }, measureText: () => ({ width: 10, fontBoundingBoxAscent: g.textBaseline === 'middle' ? 13 - UNDER : 13 }),
        fillText(_text, x, y) { blocks.push([Math.round(k * x + e), row(k * (y + (g.textBaseline === 'middle' ? UNDER : 0)) + f)]); },
        getImageData(_x, _y, w, h) { const data = new Uint8ClampedArray(4 * w * h); for (const [x, y] of blocks) for (let j = y - 9; j < y; j++) for (let i = x; i < x + 10; i++) if (i >= 0 && i < w && j >= 0 && j < h) data[4 * (j * w + i) + 3] = 255; return { data }; },
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }), putImageData(image) { c.shows = image; },
      };
      return c;
    } };
    const { laySmearedWords } = await import(`../src/smear.js?sets=${name}`), off = [];
    for (const dpr of [1, 2, 3]) for (let i = 0; i < 16; i++) {
      const y = 50 + (i + 0.3) / (16 * dpr), laid = [];
      laySmearedWords({ drawImage: (c, x, y, w, h, _left, top) => laid.push([c.shows, x, y, w, h, top]) }, [{ word: { text: 'P3', x: 50, y, wide: 14, color: '#fff', font: 'x' }, rgb: [1, 1, 1], d: new Float64Array(8), alpha: 1 }], { ground: 0.13, soft: 0, dpr });
      const [[{ data, width }, x0, y0, w, h, top]] = laid, inked = Array.from({ length: h }, (_, j) => j).filter((j) => Array.from({ length: w }, (_, i) => data[4 * ((y0 + j) * width + x0 + i) + 3]).some((a) => a > 200)), foot = Math.round(dpr * top) + inked[inked.length - 1] + 1;
      if (foot !== row(dpr * (y + UNDER))) off.push(`${dpr} pixels to the px, ${y.toFixed(3)}: on ${foot}, and by the pen on ${row(dpr * (y + UNDER))}`);
    }
    assert.deepEqual(off, [], name);
  }
});
test('no more of a slow thing\'s way is left open between two pictures than an eye sees two of a thing by, and from seven px on none', () => {
  let was = 0;
  for (let far = 0; far < 30; far += 0.05) {
    const goes = far * partExposed(far);
    assert.ok(goes >= was - 1e-9 && goes <= far && far - goes <= 1.35 + 1e-9, `${far.toFixed(2)} px: exposed over ${goes.toFixed(2)}`);
    // (and nowhere a step from sharp to smeared: half a px more or less of the hand is no more than three quarters of one of the smear)
    assert.ok(far < 0.5 || goes - Math.max(0, far - 0.5) * partExposed(far - 0.5) < 0.75, `${far.toFixed(2)} px`);
    was = goes;
  }
  assert.equal(partExposed(7), 1);
});

test('the dashes of the cut to come stand where they stood when a motion begins, and what goes with no chart is stroked as it is', () => {
  const A = posed('442', 'plane', { slide: 0.016 }), S = shownBy(A), row = [[60, 240], [840, 420]], look = { width: 2.6, edge: 2.4, dash: [7, 5], core: '#ffffff', halo: 'rgba(12,18,17,0.5)' }, lay = (ctx) => strokeBy(ctx, [(pen) => { pen.moveTo(...row[0]); pen.lineTo(...row[1]); }], look);
  S.frame(null); for (let i = 0; i < 2; i++) { const { motion, own } = A.step(); S.canvas.clear(); S.frame(motion, own); shutterOn(S.ctx); }
  lay(S.ctx);
  const rest = litCanvas(); lay(rest.ctx);
  assert.ok(S.canvas.ops.length > 4 && S.canvas.ops.every((o) => !o.line), 'it goes through the shutter');
  let same = 0, n = 0;
  for (let s = 20; s < 760; s += 1.5) { const p = [row[0][0] + (780 * s) / 800, row[0][1] + (180 * s) / 800]; n++; if (lightness(S.canvas.at(p, BLACK)) > 40 === lightness(rest.at(p, BLACK)) > 40) same++; }
  assert.ok(same / n > 0.8, `${same} of ${n} places along it`);
  const c = litCanvas(); strokeWithChart(c.ctx, (pen) => pen.arc(300, 300, 200, 0, 2 * Math.PI), 1.3, '#5d6b68');
  assert.deepEqual(c.ops.map((o) => o.line), [1.3]);
});

// (a line that goes along itself stood sharp, its dashes with it: the cut to come of 3333, straight through the middle, under a zoom. tools/sharp-layers.mjs found it in the night of Sun 27 Dec 2026)
test('dashes are smeared the way they go, along their line, across it and between the two, and where a zoom draws the line out through them', () => {
  const far = [], seen = [], look = { width: 2.6, dash: [7, 5], core: '#ffffff' }, t0 = [0.8, -0.6], c = [430, 340];
  for (const cap of ['butt', 'round']) for (const [name, move, turn] of [['along', { slide: 0.12 }, 0], ['across', { slide: 0.12 }, 90], ['between', { slide: 0.12 }, 35], ['along, slowly', { slide: 0.03 }, 0], ['a zoom', { zoom: 0.04 }, 0], ['a zoom, slowly', { zoom: 0.012 }, 60]]) {
    const A = posed('442', 'plane', move), S = shownBy(A), a = (turn * Math.PI) / 180, t = [t0[0] * Math.cos(a) - t0[1] * Math.sin(a), t0[0] * Math.sin(a) + t0[1] * Math.cos(a)], G = A.pane.euclidGeom(), mid = name.startsWith('a zoom') ? [G.cx, G.cy] : c;
    const ends = [-300, 300].map((l) => [mid[0] + l * t[0], mid[1] + l * t[1]]), lay = (ctx, [p, q]) => { ctx.lineCap = cap; strokeBy(ctx, [(pen) => { pen.moveTo(...p); pen.lineTo(...q); }], look); };
    S.frame(null); for (let i = 0; i < 2; i++) { const { motion, own } = A.step(); S.canvas.clear(); S.frame(motion, own); shutterOn(S.ctx); }
    lay(S.ctx, ends);
    const shut = shutterOn(S.ctx), back = ends.map((p) => shut.oneBack(p)), N = 28, w = exposureWeights(N, Math.max(0, shut.steps - 1)), at = (s) => { const c = litCanvas(); lay(c.ctx, ends.map((p, i) => [p[0] + s * back[i][0], p[1] + s * back[i][1]])); return c; };
    // (a slow one is exposed over a part of its way)
    const all = Array.from({ length: N }, (_, j) => at(((j + 0.5) / N) * shut.steps * partExposed(Math.hypot(...back[0]) * shut.steps))), stands = at(0), half = back[0].map((x, i) => (shut.steps * (x + back[1][i])) / 4);
    let off = 0, was = 0, got = 0, light = 0;
    for (let l = -110; l < 110; l += 1.7) for (const o of [-6, -3, -1, 0, 1, 3, 6]) {
      const p = [mid[0] + half[0] + l * t[0] - o * t[1], mid[1] + half[1] + l * t[1] + o * t[0]], L = (c) => lightness(c) - lightness(BLACK), m = L(average(all.map((c, j) => [c.at(p, BLACK), w[j]]))), s = L(S.canvas.at(p, BLACK));
      off += (m - s) ** 2; was += (m - L(stands.at(p, BLACK))) ** 2; got += s; light += m;
    }
    const line = `${name}, ${cap}: ${Math.hypot(...back[0]).toFixed(1)} and ${Math.hypot(...back[1]).toFixed(1)} px a picture, ${Math.sqrt(off / 910).toFixed(1)} L* off, a sharp one ${Math.sqrt(was / 910).toFixed(1)}, light ${(got / light).toFixed(2)}`;
    seen.push(line);
    if (!(off < 0.12 * was && got / light > 0.85 && got / light < 1.15)) far.push(line);
  }
  assert.deepEqual(far, [], seen.join('\n'));
});

// (such a one had a place at the corner of the canvas, from the row before its first or after its last, where there is nothing of it: a needle of no width from each of the cusps' dots over the Jets of 23∞, found in a still of Sat 26 Dec 2026)
test('a small thing with no edge has every place of its smear near by, whichever way it goes', () => {
  let n = 0;
  for (let i = 0; i < 4000; i++) {
    const a = 0.7 * i, x = 400 + 300 * Math.cos(a), y = 300 + 200 * Math.sin(1.3 * a), r = 1 + (i % 7), far = [2, 5, 12, 30][i % 4], d = [0.25, 0.5, 0.75, 1].flatMap((t) => [far * t * Math.cos(0.37 * i), far * t * Math.sin(0.37 * i)]);
    const polys = i % 9 === 8 ? arrowHeadHalves(x, y, Math.cos(a), Math.sin(a), 5.2) : sphereMarkPieces([0, 2, 3, 5, 14][i % 5], x, y, r, rotatedAxes(a));
    for (const one of [smearOf(polys, [0, 3][i & 1], d, 1), smearOfDot(x, y, r, [0, 3][i & 1], d, 1)]) for (const t of [...one.cores, ...one.edges]) { n++; const lost = t.places.find((c) => !(Math.hypot(c.x - x, c.y - y) < r + 12)); assert.equal(lost, undefined, `the ${i}th, ${r} px, gone ${far} px`); }
  }
  assert.ok(n > 9000, `${n} things`);
});
test('a dot is as large in its smear as it stands, and as a round of many corners has it', () => {
  for (const [r, far] of [[3, 4], [3, 20], [6, 5], [6, 40]]) for (const edge of [0, 4]) {
    const d = [0.25, 0.5, 0.75, 1].flatMap((t) => [far * t * 0.8, far * t * 0.6]), area = (list, side) => list.reduce((n, { places }) => n + places.slice(1).reduce((m, q, i) => { const p = places[i]; return m + (p[side] + q[side]) * Math.abs((q.x - p.x) * 0.6 - (q.y - p.y) * 0.8); }, 0), 0);
    const dot = smearOfDot(100, 100, r, edge, d, 1), round = smearOf([Array.from({ length: 48 }, (_, i) => [100 + r * Math.cos((i * Math.PI) / 24), 100 + r * Math.sin((i * Math.PI) / 24)])], edge, d, 1);
    assert.ok(Math.abs(area(dot.cores, 'h') / (Math.PI * r * r) - 1) < 0.08, `${r} px, gone ${far}: ${area(dot.cores, 'h').toFixed(1)}`);
    if (edge) assert.ok(Math.abs(area(dot.edges, 'H') / area(round.edges, 'H') - 1) < 0.15, `its edge, ${r} px, gone ${far}: ${area(dot.edges, 'H').toFixed(1)} and ${area(round.edges, 'H').toFixed(1)}`);
  }
});

// (until the night after they were one stroke each, of one strength: beside the copies of a chosen point towards the rim of 3333 they were pills with a hard edge)
test('a speck, three strokes, is as soft as the average of a dot along its way, in the light it has', () => {
  const G = [0.04, 0.04, 0.04], ink = { rgb: [1, 0.84, 0.25], own: 0.95, ground: 0.04 }, far = [], seen = [];
  for (const R of [1.5, 3, 4.5]) for (const long of [1.5, 5, 12, 40]) for (const soft of [0, 1]) {
    const dx = 0.8 * long, dy = 0.6 * long, N = 48, w = exposureWeights(N, soft), c = litCanvas(), one = litCanvas(), dot = (x, y) => { one.clear(); one.ctx.fillStyle = 'rgba(255,214,64,0.95)'; one.ctx.beginPath(); one.ctx.arc(x, y, R, 0, 2 * Math.PI); one.ctx.fill(); };
    laySpecks(c.ctx, [{ x: 100, y: 100, r: R - 1, dx, dy, alpha: 1 }], 1, soft, ink);
    let e = 0, e0 = 0, got = 0, mean = 0, n = 0; const L = (q) => lightness(q) - lightness(G), places = [];
    for (let u = -R - 1; u <= long + R + 1; u += 0.5) for (let v = -R - 1; v <= R + 1; v += 0.5) places.push([100 + 0.8 * u - 0.6 * v, 100 + 0.6 * u + 0.8 * v]);
    const sums = places.map(() => [0, 0, 0]), lin = (q) => q.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)), out = (q) => q.map((x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
    for (let i = 0; i < N; i++) { dot(100 + ((i + 0.5) / N) * dx, 100 + ((i + 0.5) / N) * dy); places.forEach((p, k) => lin(one.at(p, G)).forEach((x, j) => { sums[k][j] += w[i] * x; })); }
    dot(100, 100);
    places.forEach((p, k) => { const a = L(out(sums[k])), b = L(c.at(p, G)), s = L(one.at(p, G)); e += (a - b) ** 2; e0 += (a - s) ** 2; got += b; mean += a; n++; });
    const line = `${R} px, gone ${long}, soft ${soft}: ${Math.sqrt(e / n).toFixed(1)} L* off, a sharp one ${Math.sqrt(e0 / n).toFixed(1)}, light ${(got / mean).toFixed(2)}`;
    seen.push(line);
    if (!(Math.sqrt(e / n) < Math.max(4, 0.35 * Math.sqrt(e0 / n)) && got / mean > 0.85 && got / mean < 1.15)) far.push(line);
  }
  assert.deepEqual(far, [], seen.join('\n'));
});

test('the meter: what the pane laid sharp over a picture that turns out to be exposed is a ghost; what went through the shutter is none', () => {
  const A = posed('3333', 'disc', { slide: 0.05 }), S = shownBy(A), at = [{ x: 420, y: 330, v: [420, 330, A.pane.toPoint(420, 330).p] }];
  let t = 1000;
  const count = (says, o = {}) => {
    const fidelity = createFidelityTracker({ nowFn: () => t }), ghost = createPatternGhost({
      meter: { fidelity, syncMon: { drawHz: () => 60 } }, tell: { ghost: (step, exposed) => fidelity.sampleGhosting({ ...step, screenHz: 60, ...exposed }) },
      getPaneBridge: () => ({ on: false }), getPane: () => null, activeChart: () => 'disc', fluidMotion: () => null, activeRenderPath: () => 'chain-gl', getUiFlags: () => ({ marksOn: false }),
    });
    S.frame(null);
    for (let i = 0; i < 8; i++) {
      t += 1000 / 60;
      const { motion, own } = A.step();
      S.D.says = says; S.frame(motion, own, o); layAll(S.ctx, at, []);
      // (and what its painter says when the picture is done)
      S.D.says = true;
      ghost.frame({ t, dtMs: 1000 / 60, m: { kind: 'H' }, print: { kind: 'pebbles' }, disc: { marksShown: () => ({ off: true }), laidOver: S.D.laidOver, blurInfo: () => ({ blurActive: true, effectiveTaps: 400, blurPasses: 2, blurSteps: 2, drewCones: true }) }, fluid: null, fstate: { didMove: true }, box: { width: W, height: H }, camMotion: { zoomPx: 0 }, stepPx: 20, blurNow: true, isFluidNow: false });
    }
    return fidelity.get().ghost.ghostFrames;
  };
  assert.equal(count(true), 0, 'through the shutter');
  assert.ok(count(false) >= 7, 'its painter said that it had none, and had one');
  assert.equal(count(false, { underShut: false }), 0, 'the page knows of the print under it that it has none');
});

// (Until Thu 31 Dec 2026 each arrow had a height of its smear for itself, laid for all of them: 2.1 ms of script a picture of 23∞ under Play on an M4, for 1.4 since. Found by the counts of tools/perf/budget.mjs)
/** The marks of so many cusps all round the rim, their horocycles from `from` to `to` px large, on the canvas in the second picture of a motion, or as they stand (`move` null): { S, G, ideal, told }, `told` what the painter says of them. */
function cuspsRound(many, [from, to], move) {
  const A = posed('23∞', 'disc', move || {}), S = shownBy(A), G = A.pane.hypGeom(), paint = createDiscPaint2D();
  S.frame(null);
  if (move) for (let i = 0; i < 2; i++) { const { motion, own } = A.step(); S.canvas.clear(); S.frame(motion, own); shutterOn(S.ctx); }
  const ideal = Array.from({ length: many }, (_, i) => { const z = G.Rpx / (from + ((to - from) * i) / (many - 1)) - 1, a = (2 * Math.PI * i * 0.382) % (2 * Math.PI); return { f: 0, X: [z * Math.cos(a), z * Math.sin(a), z] }; });
  const told = { G, W, H, cx: G.cx, cy: G.cy, dark: true, ink: INK, selC: new Set() };
  paint.paintCusps(S.ctx, told, ideal);
  return { S, G, ideal, told };
}
test('the marks of the cusps come in at the rim each with a strength of its own, and in motion they are laid at no more heights than a strength has sixteenths, however many there are', () => {
  // (the arrow grows from nothing to all of its strength from 10 to 18 px, the dot from 4 to 8; from 6.5 px on it grows larger too, and has a smear of its own. On the source before, the arrows of 80 cusps were 246, 510 and 324 fills, and their dots 63, 31 and 79)
  for (const [what, sizes, most] of [['arrows', [10.2, 17.8], [115, 165, 80]], ['dots', [6.6, 7.9], [16, 22, 12]]]) [{ slide: 0.01 }, { slide: 0.03 }, { zoom: 0.01 }].forEach((move, k) => {
    const [few, many] = [40, 80].map((n) => cuspsRound(n, sizes, move).S.canvas.ops.length);
    assert.ok(few > 4 && many < most[k] && many < 1.3 * few, `${what}, ${JSON.stringify(move)}: ${few} fills for 40 cusps, ${many} for 80`);
  });
});
test('a cusp\'s dot is as strong in motion as it stands, by sixteenths, whatever dots there are beside it', () => {
  // (by tenths, and each as strong as the first of its tenth, one at a sixteenth was laid at two of them, and one that came in was there at once with an eighth of its strength)
  const far = [], L = (c) => c[0] - BLACK[0], all = Number.parseInt(INK.slice(1, 3), 16) / 255 - BLACK[0]; let n = 0;
  for (const move of [{ slide: 0.01 }, { zoom: 0.01 }, { turn: 0.01 }]) for (const many of [40, 41]) {
    const { S, G, ideal } = cuspsRound(many, [4.1, 6.4], move), shut = shutterOn(S.ctx), places = ideal.map((c) => projectIdeal(G, c.X));
    places.forEach((p, i) => {
      if (places.some((q, j) => j !== i && Math.hypot(p.x - q.x, p.y - q.y) < 16)) return;
      const v = Object.assign([p.x, p.y], { back: shut.back((G, M) => { const q = projectIdeal(G, M ? apply(M, ideal[i].X) : ideal[i].X); return [q.x, q.y]; }) }), [dx, dy] = shut.oneBack(v);
      // (in the midst of its way it is there all the time: it goes less far than it is wide)
      const is = Math.max(...[0, 0.25, 0.5, 0.75, 1].map((t) => L(S.canvas.at([p.x + t * dx, p.y + t * dy], BLACK)))) / all, own = Math.round(16 * cuspDotIn(p.rad)) / 16;
      n++; if (Math.abs(is - own) > 0.02) far.push(`${JSON.stringify(move)}, ${p.rad.toFixed(2)} px: ${is.toFixed(3)} for ${own}`);
    });
  }
  assert.ok(n > 150, `${n} dots`); assert.deepEqual(far, []);
});
test('where every cusp is so small that its mark is fainter than a thirty-second nothing is laid, in motion as at rest, and the page is told of no generators, sharp or not', () => {
  // (it was told of some that stood sharp, with nothing laid: over the Jets in motion the meter takes that for a ghost)
  for (const move of [null, { slide: 0.01 }]) {
    const { S, told } = cuspsRound(30, [4.05, 4.37], move);
    assert.deepEqual([S.canvas.ops.length, told.generatorStroke, told.marksExposed], [0, undefined, undefined], move ? 'in motion' : 'at rest');
    const seen = cuspsRound(30, [4.6, 6.4], move);
    assert.ok(seen.S.canvas.ops.length > 0 && seen.told.generatorStroke === true && seen.told.marksExposed === (move ? undefined : false), 'and of those that are seen it is told');
  }
});
