// The generator that is lit over the picture (tc-over.js) while the picture moves. His note of Wed 23 Dec 2026, 17:29
// (n-1223-172907), of 3333 in the Quotient on the disc, Play at ×8 about a generator, on the iPad: "I can see clear ghosting as
// it's moving … it's always orienting in the same place. The orientation should be relative to the surface … the motion
// blur is not quite correct."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { createTcOverlay, wentPx } from '../src/tc-over.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, shift, featuresOf } from '../src/model.js';
import { apply3, mul3, invIso, onH } from '../src/tc-group.js';
import { inv, slide, turnAbout } from '../src/hyp.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createPatternGhost } from '../src/pattern-ghost.js';
import { scene } from '../src/pattern.js';
import { framesOf } from '../src/commas.js';
import { ordersOf } from '../src/scene-by-feature.js';
import { markTurn, markHeading, isPort } from '../src/marks.js';
import { sphereMarkAxes } from '../src/sphere-marks.js';
import { euclidMarkAngle } from '../src/euclid-chart.js';
import { isSheetChart, onKnot } from '../src/sphere-chart.js';
import { openShutter } from '../src/lit-exposure.js';
import { createPageMotion } from '../src/page-motion.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { stepSphere, panPeirce } from '../src/sphere.js';
import { stepRiemannView } from '../src/euclid-chart.js';
import { chartGeom, projectIdeal } from '../src/chart.js';
import { deepUnproject, enterDeepFromChart, stepDeepZoom } from '../src/hyp-deep-zoom.js';
import { chartPane, chartsOf } from './support/chart-pane.js';
import { LitPath } from './support/lit-canvas.js';
import { planOf } from './support/lit-view.js';

globalThis.Path2D ??= LitPath;

const W = 1376, H = 894;                                       // (the iPad's window in his note)
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
/** What Play at ×8 turns 3333 by in a picture: a third of a turn in six seconds, eight times as fast. */
const STEP = (8 * (2 * Math.PI / 3)) / 6 / 60;

/**
 * A canvas that draws nothing and keeps the outlines that it is to fill, each a row of points (`take`).
 */
function sketch() {
  let filled = [], row = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k]
      : k === 'beginPath' ? () => { row = []; }
        : k === 'moveTo' || k === 'lineTo' ? (x, y) => { row.push([x, y]); }
          : k === 'fill' ? () => { filled.push(row.slice()); } : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { ctx, take: () => { const f = filled; filled = []; return f; } };
}
/** The marks among the outlines that were filled, each a core and its `tails`: { x, y, a }, the middle and the angle of the corner that lies along the heading. */
function marksIn(filled, tails) {
  const out = [], step = 1 + tails;
  for (let i = 0; i < filled.length; i += step) {
    const p = filled[i], x = p.reduce((s, q) => s + q[0], 0) / p.length, y = p.reduce((s, q) => s + q[1], 0) / p.length;
    out.push({ x, y, a: Math.atan2(p[0][1] - y, p[0][0] - x) });
  }
  return out;
}

/** The overlay over the surface m as `pane` shows it: `light(M)` a generator, `picture()` a picture of the page. `more`: more of what it is handed; `tc`: the colors that the picture has (lit-view.js, planOf). */
function bench(m, pane, more = {}, tc = '') {
  const base = baseFluidDomain(m), grp = base && tcGroup(base), pen = sketch();
  if (!grp) return null;
  const plan = planOf(m, base, tc);
  let t = 1000;
  globalThis.window = { devicePixelRatio: 2 };
  const over = createTcOverlay({
    canvas: { getContext: () => pen.ctx, clientWidth: W, clientHeight: H, width: 2 * W, height: 2 * H, hidden: true },
    getModel: () => m, getDomain: () => base, getGroup: () => grp, getDisc: () => pane, picToDom: picToDomMatrix, planNow: () => plan, ...more,
  });
  /** A picture of the page, that came by `motion`; `sharp`: the pattern is drawn sharp again (page-loop.js). */
  const picture = (motion = null, sharp = false) => over.frame(t += 1000 / 60, motion, sharp);
  return {
    base, grp, over, pen, picture, turns: () => tcGenSets(base).flat().filter((g) => g.what.type === 'turn'),
    light(M) { over.show(M); for (let i = 0; i < 8; i++) picture(); },      // (at rest: a row that is pointed at is drawn a few pictures on)
  };
}

/**
 * The page's camera over the surface m as `pane` shows it: each move changes the view as page-camera.js does and tells the
 * page's own accumulator, and `frame(moves)` is the motion that the page then hands its painters (page-motion.js).
 */
function camera(m, pane) {
  const page = { view: { m, get riemannView() { return pane.euclidGeom().riemannView; } }, print: { kind: 'quotient' } }, camAcc = createCameraAccumulator(), { kind } = m;
  const { snapshotCamera, buildFrameMotion, zoomFrameMotion } = createPageMotion({
    page, activeEuclidChart: () => pane.euclidChart, getSphereChart: () => pane.sphereChart, motionPacer: { getConfig: () => ({ shutter: 2, gate: 0 }) },
    disc: { euclidGeom: pane.euclidGeom, get scaleE() { return pane.euclidGeom().scaleE; } }, camAcc,
  });
  const byH = (S) => { shift(m, S); camAcc.addH(so21StepToPSU(S), true); };
  const byE = (c, s, x, y) => { m.st.view = mul3([c, -s, x, s, c, y, 0, 0, 1], m.st.view); camAcc.addE([c, s, x, y], true); };
  return {
    /** By the angle a: the plane about its middle, a ball about the way to the eye. */
    turn: (a) => (kind === 'H' ? byH(turn(a)) : kind === 'E' ? byE(Math.cos(a), Math.sin(a), 0, 0) : stepSphere(m.st, 0, 0, a)),
    /** Sideways, d of the model's units. */
    slide: (d) => (kind === 'H' ? byH(slide([0, 0, 1], onH([Math.sinh(d) * 0.8, Math.sinh(d) * 0.6, 1]))) : kind === 'E' ? byE(1, 0, 0.8 * d, pane.euclidChart === 'ring' ? 0 : 0.6 * d) : stepSphere(m.st, -0.6 * d, 0.8 * d, 0)),
    /** Riemann's sphere under the plane, and a sheet of the ball under the window. */
    roll: (d) => { pane.riemannView = stepRiemannView(pane.euclidGeom().riemannView, [0, 0], [0.8 * d, 0.6 * d]); },
    pan: (d) => { panPeirce(m.st, 0.8 * d, 0.6 * d); pane.pan = m.st.peircePan; },
    zoom: (f) => { pane.zoom *= f; },
    frame(moves) { camAcc.beginFrame(snapshotCamera()); moves(); const p = { openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60, taps: 12 }; return buildFrameMotion(p) || zoomFrameMotion(p); },
  };
}

/** His 3333 with a generator lit in the middle, in the colors `tc` (`more`: bench): `play(n)` turns it about the lit point as Play at ×8 does, and says of each picture what was drawn. */
function lit3333(chart = 'disc', tc = '', more = {}) {
  const m = makeModel('3333'), pane = chartPane(m, chart), b = bench(m, pane, more, tc), [g] = b.turns(), c = onH(apply3(inv(picToDomMatrix(m, b.base).M), g.what.centre));
  shift(m, slide(c, [0, 0, 1]));
  b.light(g.M);
  const cam = camera(m, pane);
  /** `shut`: as the page draws it under a shutter that is open for two frames; without, as with none. */
  const play = (n, a = STEP, shut = false) => Array.from({ length: n }, () => {
    const motion = cam.frame(() => cam.turn(a));
    b.pen.take(); b.picture(shut ? motion : null);
    const filled = b.pen.take(), state = b.over.state();
    return { filled, marks: marksIn(filled, state.mark.tails), drew: b.over.drew(), state };
  });
  return { ...b, m, pane, cam, play };
}

test('where the pane has the marks of a turn\'s copies they go through its shutter, and the page hears of it: a picture of the motion is exposed, though nothing drawn here moves, and the one after it stands sharp', () => {
  const it = lit3333('disc', '', { hasMarks: () => true }), moved = it.play(6, STEP, true);
  for (const { drew, state } of moved.slice(1)) assert.ok(drew.exposed && state.steps >= 1 && state.copies.marks > 3 && drew.sharpPx < 1, `${JSON.stringify(drew)}, ${state.copies.marks} copies`);
  it.picture(null, true); assert.deepEqual([it.over.drew().exposed, it.over.state().steps], [false, 0]);
  // (and where nothing goes nothing is exposed)
  it.picture(null, true); assert.equal(it.over.drew().exposed, false);
});

/**
 * The pane's own marks of the surface m as `pane` shows it: { x, y, n, lies }, `lies` the angles that the mark of order n may lie at
 * on the canvas. In a chart that keeps angles they are one mark: each corner of it. In the others the pane draws a regular
 * mark by the image of one corner, and which corner that is goes by the tile that its walk met first.
 */
function paneMarks(m, pane) {
  const { kind } = m, G = pane.hypGeom(), raw = scene(m, kind === 'H' ? 4.2 : kind === 'E' ? 6 : 2, { cache: false }), frames = framesOf(m, []), orders = ordersOf(featuresOf(m)), I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const own = [...raw.cones.filter((c) => !isPort(c)).map((c) => ({ ...c, C: c.corner || kind === 'S' ? I : frames[c.f], n: orders[c.f] })), ...(kind === 'H' ? raw.corners.filter((c) => !c.ideal).map((c) => ({ ...c, C: I, n: m.st.corners[c.k] })) : [])];
  return own.map((c) => {
    const s = pane.toScreen(c.p), lies = [];
    for (let k = 0; k < c.n; k++) {
      const C = mul3(c.C, turn((2 * Math.PI * k) / c.n)), T = mul3(c.T, C), one = { f: 0, p: c.p, T: c.T };
      if (kind === 'S') { const axes = sphereMarkAxes(G, T, c.p), a = Math.atan2(axes[1], axes[0]); lies.push(a); if (isSheetChart(G.chartId)) lies.push(a + Math.PI); }   // (every other copy of a sheet lies the other way up)
      else lies.push(kind === 'H' ? markTurn(one, [C], true, pane.chart, 0, G) : euclidMarkAngle(G, c.p, markHeading(one, [C], [1, 0])));
    }
    return s && { x: s[0], y: s[1], n: c.n, lies };
  }).filter(Boolean);
}
/** How far the angle a is from the way that the mark `own` may lie. */
const apart = (a, own) => Math.min(...own.lies.map((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))));

/** The page's meter of ghosts over pictures that go `stepPx` at the rim under a whole shutter, with `lit` over them. */
function ghostsOf(lits, stepPx = 20) {
  let t = 1000;
  const fidelity = createFidelityTracker({ nowFn: () => t }), lit = { now: null };
  const ghost = createPatternGhost({
    meter: { fidelity, syncMon: { drawHz: () => 60 } }, tell: { ghost: (step, exposed) => fidelity.sampleGhosting({ ...step, screenHz: 60, ...exposed }) },
    getPaneBridge: () => ({ on: false }), getPane: () => null, activeChart: () => 'disc', fluidMotion: () => null, activeRenderPath: () => 'chain-gl', getUiFlags: () => ({ marksOn: false }), getLit: () => lit.now,
  });
  const disc = { marksShown: () => ({ off: true }), blurInfo: () => ({ blurActive: true, effectiveTaps: 400, blurPasses: 2, blurSteps: 2, drewCones: true }) };
  for (const l of lits) {
    t += 1000 / 60; lit.now = l;
    ghost.frame({ t, dtMs: 1000 / 60, m: { kind: 'H' }, print: { kind: 'quotient' }, disc, fluid: null, fstate: { didMove: true }, box: { width: W, height: H }, camMotion: { zoomPx: 0 }, stepPx, blurNow: true, isFluidNow: false });
  }
  return fidelity.get().ghost;
}

test('the meter: yellow marks that go 18 px a picture sharp are ghosts, by their own way; one that turns where it stands is none, nor is one that went through the shutter', () => {
  const { over, play } = lit3333(), drawn = play(8).map((f) => f.drew.sharpPx);
  assert.ok(drawn.every((px) => px > 17.5 && px < 18.6), `the farthest copies of his view go ${drawn[3].toFixed(2)} px a picture`);
  const seen = ghostsOf(drawn.map((sharpPx) => ({ sharpPx })), 40);
  assert.ok(seen.ghostFrames >= 7 && Math.abs(seen.stepPx - 18) < 0.6, `${seen.ghostFrames} of 8 pictures counted, at ${seen.stepPx.toFixed(1)} px and not the rim's 40`);
  assert.equal(seen.generatorMarks.ghostFrames, seen.ghostFrames, 'and told as the generators\'');
  // (the mark in the middle alone, as on a rosette; the copies through a shutter; and nothing lit)
  for (const lit of [{ sharpPx: 0 }, { sharpPx: 0.6, exposed: true }, null]) assert.equal(ghostsOf(Array(8).fill(lit)).ghostFrames, 0, JSON.stringify(lit));
  assert.equal(ghostsOf(Array(8).fill({ sharpPx: 0, exposed: true })).generatorMarks.exposed, 8, 'a lit mark that is exposed is told so');
  over.hide();
  assert.equal(over.drew(), null, 'nothing is lit, nothing is said');
});

test('the meter: a lit line goes as far as it goes across itself', () => {
  const at = (y, x0 = 0) => ({ at: [], rows: [[[x0, y], [x0 + 50, y], [x0 + 100, y]]] });
  assert.equal(wentPx(at(10), at(10, 30)), 0, 'a mirror that Play runs along');
  assert.ok(Math.abs(wentPx(at(10), at(24, 30)) - 14) < 1e-9, 'and one that it carries sideways');
  assert.equal(wentPx({ at: [[0, 0], [300, 0]], rows: [] }, { at: [[305, 0], [605, 0]], rows: [] }), 5, 'a mark that a sheet of the ball shows again and again');
});

/** The turns that Play can follow on the surface m: one about each cone point and each corner of a mirror, in the frame of the generators (base). */
function turnsOf(m, base) {
  const { kind } = m, P = picToDomMatrix(m, base), from = kind === 'H' ? (base.mid ? mul3(base.midInv, P.M) : P.M) : invIso(kind, kind === 'E' ? m.st.view : P.view), to = invIso(kind, from);
  const raw = scene(m, kind === 'H' ? 3 : kind === 'E' ? 3 : 2, { cache: false }), orders = ordersOf(featuresOf(m)), once = new Map();
  raw.cones.sort((a, b) => Math.hypot(a.p[0], a.p[1]) - Math.hypot(b.p[0], b.p[1]) || b.p[2] - a.p[2]);   // (the one nearest the middle)
  for (const c of raw.cones) if (!isPort(c) && orders[c.f] >= 2 && Number.isFinite(orders[c.f]) && !once.has('f' + c.f)) once.set('f' + c.f, { p: c.p, n: orders[c.f] });
  if (kind === 'H') for (const c of raw.corners) if (!c.ideal && !once.has('k' + c.k)) once.set('k' + c.k, { p: c.p, n: m.st.corners[c.k] });
  return [...once.values()].map(({ p: [x, y, z], n }) => {
    const a = (2 * Math.PI) / n, c = Math.cos(a), s = Math.sin(a), C = 1 - c;
    const T = kind === 'H' ? turnAbout([x, y, z], a) : kind === 'E' ? [c, -s, x - c * x + s * y, s, c, y - s * x - c * y, 0, 0, 1]
      : [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
    return { M: mul3(from, mul3(T, to)), n };
  });
}
// (his iPad's screen has 120 refreshes a second and the page draws at every other one, ahead: while the overlay had a loop of its own it
//  was a picture behind at each refresh between. test/pacer-beats.test.js holds that tc-over.js asks the browser for no frame)
test('what is lit is drawn by the page\'s loop, in the frame of the pattern under it and after it', () => {
  const order = Object.fromEntries([...fs.readFileSync(new URL('../src/page-loop.js', import.meta.url), 'utf8').matchAll(/registerStage\('([\w.]+)'[\s\S]*?order: (\d+)/g)].map((m) => [m[1], Number(m[2])]));
  const names = Object.keys(order).sort((a, b) => order[a] - order[b]);
  assert.deepEqual(names.slice(names.indexOf('pattern.render')), ['pattern.render', 'pattern.lit', 'surface.torus']);
  // (a picture of a view that stands draws nothing, and one that is asked for twice in a frame neither)
  const { pen, picture, play } = lit3333();
  play(1); pen.take(); picture(); picture();
  assert.equal(pen.take().length, 0);
});

// Every turn of these surfaces, in every chart that shows them: the plane's groups, the friezes and rosettes among them, the ball's and the hyperbolic plane's.
const TURNS = '3333 442 *642 237 *632 2222 532 *332 632 333 *442 4*2 3*3 2*22 22* 22x 432 *532 3*2 225 *225 2*3 5* *237 2223 *2223 *3333 4*3 222x 23i *23i 2345 24i 33* 3*33 22i 2*i 3. *3.'.split(' ');
// (and some of them in colors, under which the marks have tails, at as many corners or at every second or third: tc-copies.js, layTails)
const COLORED = [['3333', 'c3.1.1.1'], ['442', 'c2.1.0'], ['632', 'c2.1.0'], ['632', 'c3.1.2'], ['*442', 'c2.1.0.0'], ['4*2', 'c4.0.1'], ['432', 'c2.1.0'], ['*642', 'c2.1.0.0'], ['4.', 'c2.1']];
test('lighting a generator turns no mark: it lies as the pane\'s own mark of that point does, the generator\'s and every copy\'s, in every chart, whatever tails it has', () => {
  const off = [], seen = { charts: new Set(), marks: 0, turns: 0, tails: 0 };
  for (const [sig, tc] of [...TURNS.map((sig) => [sig, '']), ...COLORED]) {
    const m = makeModel(sig);
    for (const chart of chartsOf(m)) {
      const pane = chartPane(m, chart), b = bench(m, pane, {}, tc);
      if (!b) continue;
      const own = paneMarks(m, pane);
      for (const { M, n } of turnsOf(m, b.base)) {
        b.light(M);
        seen.turns++; seen.charts.add(m.kind + chart);
        let worst = 0, k = 0;
        const { mark } = b.over.state(), tails = mark ? mark.tails : 0;
        // (the one that would say how many tails they all have is out of sight)
        if (tc && !mark) { b.pen.take(); b.over.hide(); continue; }
        seen.tails += tails;
        for (const l of marksIn(b.pen.take(), tails)) {
          const p = own.filter((o) => o.n === n && Math.hypot(o.x - l.x, o.y - l.y) < 0.5);
          if (!p.length) continue;                                         // (farther out than the scene goes, or the other copy of a sheet)
          k++; worst = Math.max(worst, Math.min(...p.map((o) => apart(l.a, o))));
        }
        seen.marks += k;
        if (!k || worst > 0.02) off.push(`${sig} ${chart} ${tc}: order ${n}, ${k} marks, off by ${(worst * 180 / Math.PI).toFixed(1)} degrees`);
        b.over.hide();
      }
    }
  }
  assert.ok(seen.charts.size >= 18 && seen.marks > 3000 && seen.tails > 100, `${seen.turns} turns in ${seen.charts.size} charts, ${seen.marks} marks, ${seen.tails} tails of the generators\' own`);
  // (at one corner of 4∗2 and one of 2∗3 the pane's own marks are not carried by the surface's symmetry: there the lit ones are, and differ)
  assert.deepEqual(off.filter((x) => !/^(4\*2|2\*3) /.test(x)), []);
});

test('his view of 3333: the lit triangle turns with the tile under it, 2.67 degrees a picture, and each copy with its own, with tails and without', () => {
  for (const [chart, tc] of [['disc', ''], ['disc', 'c3.1.1.1'], ['uhp', ''], ['band', 'c3.2.2.2'], ['klein', '']]) {
    const { m, pane, play } = lit3333(chart, tc), mid = pane.toScreen([0, 0, 1]);
    let was = null;
    for (let i = 0; i < 9; i++) {
      const [{ marks }] = play(1), own = paneMarks(m, pane).filter((o) => o.n === 3), at = (l) => own.find((o) => Math.hypot(o.x - l.x, o.y - l.y) < 0.5), lit = marks.find((l) => Math.hypot(l.x - mid[0], l.y - mid[1]) < 0.5);
      for (const l of marks) if (at(l)) assert.ok(apart(l.a, at(l)) < 1e-3, `${chart}: a mark at ${l.x.toFixed(0)}, ${l.y.toFixed(0)}`);
      const gone = was === null ? STEP : Math.abs(Math.atan2(Math.sin(lit.a - was), Math.cos(lit.a - was)));
      assert.ok(Math.abs(gone - STEP) < 1e-3, `${chart}: ${(gone * 180 / Math.PI).toFixed(2)} degrees in a picture`);
      was = lit.a;
    }
  }
});

test('the shutter: a thing of the picture put back by a step is where it stood, in every chart, under a turn, a slide, a zoom and the chart\'s own ways', () => {
  let n = 0, worst = 0;
  const far = {};
  for (const sig of ['3333', '*642', '442', '*632', '22i', '3.', '532', '*332']) {
    for (const chart of chartsOf(makeModel(sig))) {
      for (const move of ['turn', 'slide', 'zoom', 'turn and zoom', 'roll', 'pan']) {
        const m = makeModel(sig), pane = chartPane(m, chart), cam = camera(m, pane), { kind } = m, sheet = kind === 'S' && isSheetChart(pane.sphereGeom().chartId);
        if ((move === 'roll' && chart !== 'riemann') || (move === 'pan' && !sheet) || (chart === 'ring' && /turn/.test(move))) continue;
        // (things that stand all over the picture, by the points of the model they stand at)
        const toView = () => (kind === 'H' ? m.geo.M[0] : m.st.view), things = [];
        for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) { const p = pane.toPoint((W * i) / 12, (H * j) / 8); if (p) things.push(apply3(invIso(kind, toView()), p.p)); }
        const was = pane.hypGeom(), before = things.map((x) => pane.toScreen(apply3(toView(), x)));
        const motion = cam.frame(() => { if (/turn/.test(move)) cam.turn(0.05); if (move === 'slide') cam.slide(0.06); if (/zoom/.test(move)) cam.zoom(1.03); if (move === 'roll') cam.roll(0.05); if (move === 'pan') cam.pan(0.07); });
        const shutter = openShutter({ kind, G: pane.hypGeom(), was, motion, pointAt: (x, y) => pane.toPoint(x, y)?.p });
        assert.ok(shutter, `${sig} ${chart} ${move}: a shutter`);
        things.forEach((x, i) => {
          const p = apply3(toView(), x), s = before[i] && pane.toScreen(p, before[i]);
          if (!s || s[0] < 0 || s[0] > W || s[1] < 0 || s[1] > H || (sheet && onKnot(chart, p, 0.01))) return;      // (at a knot two copies of the ball meet, and the nearest is either)
          const d = shutter.oneBack([s[0], s[1], p]);
          n++;
          const off = d ? Math.hypot(s[0] + d[0] - before[i][0], s[1] + d[1] - before[i][1]) : 1e9;
          if (off > 1e-3) (far[`${sig} ${chart} ${move}`] ||= []).push(off.toFixed(2));
          worst = Math.max(worst, off);
        });
      }
    }
  }
  assert.deepEqual(far, {}, `${n} things`);
  assert.ok(n > 3000 && worst < 1e-3, `${n} things, the worst ${worst} px off`);
});

// (what the copies are in motion, and that both are sharp again when it is over: test/lit-smear.test.js)
test('his view of 3333 through the shutter: the copies are blurred, and the mark in the middle, which only turns, is drawn as at rest', () => {
  for (const [chart, tc] of [['disc', 'c3.1.1.1'], ['uhp', 'c3.2.2.2'], ['band', ''], ['klein', 'c3.1.1.1']]) {
    const { m, pane, play } = lit3333(chart, tc), mid = pane.toScreen([0, 0, 1]), [first] = play(1, STEP, true), [, , next] = play(3, STEP, true), { tails } = next.state.mark;
    assert.equal(tails, tc ? 3 : 0, chart);
    assert.deepEqual([first.drew.exposed, next.drew.exposed, next.drew.sharpPx < 1.4], [true, true, true], chart);
    assert.ok(next.state.steps > 1.3 && next.state.steps <= 2, `${chart}: ${next.state.steps.toFixed(2)} steps long`);
    const [l] = marksIn(next.filled.slice(-1 - tails), tails), o = paneMarks(m, pane).find((q) => q.n === 3 && Math.hypot(q.x - mid[0], q.y - mid[1]) < 0.5);
    assert.ok(Math.hypot(l.x - mid[0], l.y - mid[1]) < 0.5 && apart(l.a, o) < 1e-3, `${chart}: its core and its ${tails} tails are the last that is filled`);
  }
});

test('a turn brings its copies with it: after a quarter of one as many are drawn as of a generator that is lit then, at the corners of a window and in a chart that is not round', () => {
  for (const [sig, chart, type, zoom] of [['442', 'plane', 'turn'], ['2222', 'plane', 'turn'], ['632', 'plane', 'turn'], ['*632', 'plane', 'mirror'], ['*642', 'disc', 'mirror', 2.6], ['*642', 'band', 'mirror', 1], ['3333', 'uhp', 'turn', 1]]) {
    const m = makeModel(sig), pane = chartPane(m, chart), late = [], b = bench(m, pane, { defer: (fn) => late.push(fn), again: () => { asked++; } });
    let asked = 0;
    pane.zoom = zoom || 35 / pane.euclidGeom().scaleE;                  // (35 px a unit of the plane)
    const cam = camera(m, pane), g = tcGenSets(b.base).flat().find((x) => x.what.type === type), drawn = (o) => { const c = o.state().copies; return c.marks + c.lines; };
    const slack = () => { for (const fn of late.splice(0)) while (fn()); };
    b.over.show(g.M); slack(); b.picture();
    const first = drawn(b.over);
    let looks = 0;
    for (let i = 0; i < 34; i++) { b.picture(cam.frame(() => cam.turn(Math.PI / 2 / 34))); looks += late.length; slack(); }
    assert.ok(looks <= 12, `${sig} ${chart}: ${looks} looks in a quarter turn`);
    // (the motion is over: one look more, and the picture that shows it is asked for)
    asked = 0; b.picture(null, true); slack();
    if (asked) b.picture(null, true);
    const fresh = bench(m, pane); fresh.light(g.M);
    assert.ok(Math.abs(drawn(b.over) - drawn(fresh.over)) <= 1, `${sig} ${chart}: ${drawn(b.over)} copies, ${drawn(fresh.over)} of one lit then (${first} before)`);
  }
});

test('what stands on the rim, and is no point of the picture, comes with a zoom past 16 times as the picture does: the mark of a cusp', () => {
  // (each zoom there has a camera of its own, and a place of the picture before is told from this one's: beforeZoom. The points of the picture were, and the marks of the cusps, which have been the pane's own since the same day, stood sharp on the rim of a picture that was smeared)
  const hand = [560, 210]; let asked = 0;
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const by of [0.04, -0.05]) {
    // (with the rim in the window, or at its foot)
    const out = chart === 'disc' || chart === 'klein' ? 16 * 0.47 * Math.min(W, H) - 240 : 0, G = chartGeom(chart, W, H, 0, 16, W, -0.8 * out, -0.6 * out), d0 = enterDeepFromChart(G, W, H, Math.log(16.5)).deep, { deep, S_picToOld } = stepDeepZoom(d0, W, H, by, ...hand, G.RpxBase, G.SBase);
    const now = { ...G, W, H, deep, came: { by: Math.exp(-by), x: hand[0], y: hand[1] } }, was = { ...G, W, H, deep: d0 }, still = { k: 0, br: 0, bi: 0 };
    const shutter = openShutter({ kind: 'H', G: now, was, motion: { X: still, open: 2 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 2, zoomLog: by }, pointAt: (x, y) => deepUnproject(deep, W, H, x, y)?.p });
    for (const along of [-300, 0, 260]) {
      const { nx, ny, h0Px } = deep, near = deepUnproject(deep, W, H, W / 2 + (h0Px - 30) * nx + along * ny, H / 2 + (h0Px - 30) * ny - along * nx, true).p, X = [near[0], near[1], Math.hypot(near[0], near[1])];
      const from = projectIdeal(was, apply3(S_picToOld, X)), to = projectIdeal(now, X), way = shutter.back((g, M) => { const q = projectIdeal(g, M ? apply3(M, X) : X); return [q.x, q.y]; }), said = `${chart}, a zoom by ${by}, ${along} px along the rim`;
      assert.ok(Math.hypot(from.x - to.x, from.y - to.y) > 3, `${said}: it has moved`); asked++;
      assert.ok(Math.hypot(way[0] - from.x + to.x, way[1] - from.y + to.y) < 0.5, `${said}: it came ${way.map((v) => v.toFixed(1))} px, and stood ${(from.x - to.x).toFixed(1)}, ${(from.y - to.y).toFixed(1)} from here`);
    }
  }
  assert.equal(asked, 24);
});
