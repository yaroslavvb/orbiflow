// What the page's meters say of a hand that slides what Unfold has laid open (src/page-open-hand.js).
//
// Asked on Thu 24 Dec 2026 whether from the flat tile on a drag should slide the picture, he said: "Slide it". The hand is the Pattern's own there, and the Pattern stands behind the stage, out of
// sight. So the meters judged the wrong picture: of 110 pictures of an even slide, all well exposed, they counted 110 as severe ghosts, on each of the four surfaces tried in Chromium that evening, by
// px of a pane that nobody saw; and with the stage's own shutter switched off they counted no other number. How far a hand has taken what is in sight is the stage's to say (gl3.js, slid).
//
// The class: a slide, a run, a zoom and a turn on the disc, the plane and the globe; the shutter on and off; a hand that holds still; a picture that leaps; one slid out of the pane.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { shapeOf } from './_open-helpers.js';
import { withPage } from './support/page-of.js';
import { createPageState } from '../src/page-state.js';
import { createPageStage } from '../src/page-stage.js';
import { createPageFidelity } from '../src/page-fidelity.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { backTo, farthest, printFrame } from '../src/printed-unfold.js';
import { between, moved } from '../src/open-hand.js';
import { PLANES, mul } from '../src/three-planes.js';
import { posedAs } from '../src/gl3-model.js';
import { makeModel, parseSignature } from '../src/model.js';
import { torusSheet } from '../src/torus-unfold.js';
import { torusCell } from '../src/torus-print.js';
import { createSurfaceQuality } from '../src/surface-quality.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createPageOpenHand } from '../src/page-open-hand.js';
import { createSkipLogger } from '../src/skip-log.js';
import { throughCollector } from './support/visual-report.js';

const FRAME = 1000 / 60, W = 1000, H = 800;
/** The motion of the plane of that geometry that takes its middle by d to the right, and one that turns it. */
const slide = (kappa, d) => { const [c, s] = kappa > 0 ? [Math.cosh(d), Math.sinh(d)] : kappa ? [Math.cos(d), Math.sin(d)] : [1, d]; return [c, 0, s, 0, 1, 0, kappa ? (kappa > 0 ? s : -s) : 0, 0, c]; };
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];

const S0 = { zoom: 1, off: [0, 0] };

/** The page's stage with a surface laid open on it, on a card that keeps nothing. show(hand, more): it lies so from now on; turns(n): so many turns of the loop -> what the stage says after each. */
function openStage(t, sig, { tile = 1e-9, shutter = 2 } = {}) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), gl = createProxyMockGl(), pacer = createMotionPacer({ rate: '60hz', shutter });
  const canvas = {
    width: 0, height: 0, style: {}, parentElement: null, setAttribute() {}, setPointerCapture() {}, releasePointerCapture() {}, addEventListener() {},
    getContext: (k) => (k === 'webgl2' ? gl : null), getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }),
  };
  gl.canvas = canvas;
  const globals = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) } });
  t.after(() => { clock.uninstall(); globals.restore(); });
  const page = createPageState(), parts = { loop: { fstate: {} }, pacer, url: { touch() {} }, cuts: {}, meters: { recordFrame() {}, endStreak() {}, syncMon: { idle() {} }, getSkipLog: () => null } };
  const stage = parts.stage = createPageStage({ page, parts, dom: { $: (id) => (id === 'c3' ? canvas : null) } });
  const model = makeModel(parseSignature(sig)), shape = sig === 'o' ? torusSheet(model, torusCell(model, 'weave')) : shapeOf(model), kappa = shape.kappa ?? 0;
  const stood = { zoom: 1, off: [0, 0], goes: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  let hand = null;
  const show = (next = hand, more = {}) => { hand = next; stage.setTorusUnfold({ t: 0, tile, zoom: 1, off: [0, 0], cell: null, cellScale: 1, lit: 1, ...more, hand, shape }); };
  stage.setPose(posedAs(shape.id, [0, 0, 0], 1));
  show();
  const turns = (n, act = () => {}) => Array.from({ length: n }, (_, i) => { clock.tick(FRAME); act(i); stage.tick(clock.now(), pacer.step(clock.now(), { policy: 'catch' })); return { ...stage.blurInfo(), slid: stage.slid() }; });
  // (its first picture makes the figure, and its second goes through every pass with no way to go: gl3.js, warming)
  turns(6); show(); turns(6);
  return { stage, kappa, shape, stood, show, turns, by: (M) => show(moved(hand, M, stood)) };
}
/** The longest way that a place of the pane has gone between two pictures, CSS px: by a row of places every ten px. */
function longest(way) {
  const { back, now, then, kappa, pole } = way, to = (x, y, z) => [0, 3, 6].map((r) => back[r] * x + back[r + 1] * y + back[r + 2] * z);
  let far = 0;
  for (let i = 0; i <= W / 10; i++) for (let j = 0; j <= H / 10; j++) {
    const X = i / (W / 20) - 1, Y = j / (H / 20) - 1, x = (X - now[2]) / now[0], y = (Y - now[3]) / now[1], r = x * x + y * y;
    if (kappa && r > 0.96 ** 2) continue;
    const q = kappa > 0 ? to(...(pole ? [2 * x, 2 * y, 1 + r] : [x, y, 1])) : to(x, y, kappa ? Math.sqrt(1 - r) : 1), k = kappa > 0 ? (pole ? q[2] + 1 - r : q[2]) : 1;
    far = Math.max(far, Math.hypot((X - (q[0] / k) * then[0] - then[2]) * W, (Y - (q[1] / k) * then[1] - then[3]) * H) / 2);
  }
  return far;
}

test('how far a flat picture goes is told by the places of it that the pane shows, however near it has been brought, and wherever its middle is', () => {
  // (a tile brought twenty times nearer was said to go 500 px in a picture of a pinch, by places far outside the pane: its shutter was too short of moments, and the meter had a step that nobody saw)
  const frame = (kappa, pole, zoom, shift, camera) => ({ kappa, pole, x: (zoom * 0.94 * H) / W, y: zoom * 0.94, shift, camera });
  for (const [kappa, pole] of [[1, 1], [1, 0], [0, 1], [-1, 1]]) for (const [zoom, shift] of [[1, [0, 0]], [1, [0.3, -0.2]], [6, [0, 0]], [6, [4, 0]], [20, [0, 0]], [20, [13.5, 3]]]) {
    const cam = slide(kappa, 0.3), now = frame(kappa, pole, zoom, shift, cam);
    for (const [what, d, a, k] of [['a slide', 0.05 / zoom, 0, 1], ['a turn', 0, 0.03 / zoom, 1], ['a zoom', 0, 0, 1.05]]) {
      const way = backTo(frame(kappa, pole, zoom / k, shift.map((v) => v / k), mul(turn(a), mul(slide(kappa, d), cam))), now), px = (farthest(way) * W) / 2, far = longest(way);
      assert.ok(px <= far * 1.03 && px >= far * 0.86, `${what} of ${kappa}, ${pole}, ${zoom} times as near, its middle at ${shift}: ${px} of ${far}`);
    }
  }
});

for (const [sig, d] of [['3333', 0.04], ['442', 0.05], ['532', 0.05]]) test(`how far a hand takes the open tile of ${sig} is said by the stage, its shutter open or not, and it is nowhere where the hand holds still`, (t) => {
  for (const shutter of [2, 0]) {
    const S = openStage(t, sig, { shutter }), M = slide(S.kappa, d), at = (hand, zoom = 1) => printFrame({ shape: S.shape, t: 0, tile: 1e-9, zoom, off: [0, 0], cellScale: 1, hand }, W, H);
    assert.deepEqual([S.stage.slid().stepPx, S.stage.slid().zoomPx], [0, 0], 'nobody has touched it');
    let was = null;
    for (const [i, x] of S.turns(10, () => S.by(M)).entries()) {
      const px = longest(backTo(at(was), at(was = moved(was, M, S.stood))));
      assert.ok(px > 6 && Math.abs(x.slid.stepPx - px) < 0.14 * px && x.slid.zoomPx === 0, `picture ${i}: ${x.slid.stepPx} of ${px}`);
      assert.ok(Math.abs(x.slid.wentPx - x.slid.stepPx) < 1e-6, 'and nothing else moves it');
      assert.equal(x.screenFixed && x.blurActive, shutter > 0, 'it is exposed where the shutter is on');
      // (one moment as fine as the canvas, while the gather has taps for all of the way)
      if (shutter) assert.ok(x.moments >= 1 && x.taps >= 12 && x.samples === x.moments * x.taps && x.steps >= 1 && (x.moments > 1 || !x.small), `each of its moments is spread along the way: ${JSON.stringify(x)}`);
    }
    // (the last of them was a sharp one already, where the shutter is off, and no other is drawn while the hand holds still)
    const { draws } = S.stage.blurInfo();
    for (const x of S.turns(6)) assert.ok(shutter ? x.slid.stepPx === 0 && x.slid.wentPx < 1e-6 && !x.blurActive : x.draws === draws, `the hand holds still: ${JSON.stringify(x)}`);
    let zoom = 1;
    for (const x of S.turns(4, () => S.show(undefined, { zoom: (zoom *= 1.05) }))) assert.ok(x.slid.zoomPx > 15 && x.slid.stepPx > 10, `it is brought nearer: ${JSON.stringify(x.slid)}`);
    // (and what is no hand's: the tile stands elsewhere at a stroke)
    S.turns(4);
    const [leapt] = S.turns(1, () => S.show(undefined, { zoom, off: [0.02, 0] }));
    assert.ok(leapt.slid.wentPx > 4, `it has leapt by ${leapt.slid.wentPx}`);
  }
});

test('the pane may be of one colour once a hand has slid the tile\'s middle out of it, or brought it so near that one piece of the print fills it, and nowhere else', (t) => {
  // (the gap between the Pebbles of 3333 fills the pane at twelve times, and the meter said that the picture had vanished)
  for (const sig of ['3333', '442', '532']) {
    const S = openStage(t, sig), hand = moved(null, slide(S.kappa, 0.05), S0), bare = (part, zoom) => { S.show(part, { zoom }); return S.turns(2).at(-1).slid.bare; };
    assert.deepEqual([bare(null, 1), bare(hand, 1), bare(hand, 2), bare(hand, 7), bare(moved(null, slide(S.kappa, S.kappa < 0 ? 1.4 : S.kappa ? 3 : 12), S0), 1), bare(null, 7)], [false, false, false, true, true, false], sig);
  }
});

test('and it lies away once a hand has slid all of it out of the pane, and not before', (t) => {
  for (const sig of ['3333', '442', '532', 'o']) {
    const S = openStage(t, sig), M = slide(S.kappa, 0.25), away = () => S.turns(1)[0].slid.away;
    assert.equal(away(), false, sig);
    S.by(M); assert.equal(away(), false, `${sig}, by a quarter of the plane's unit`);
    // (on the globe three of it are half the way round)
    const n = S.kappa < 0 ? 12 : 40;
    for (let i = 1; i < n; i++) S.by(M);
    assert.equal(away(), true, `${sig}, ${n / 4} of it away`);
    assert.ok(S.stage.slid().stepPx <= 2 * Math.min(W, H), 'and no place of a disc has gone farther than it is wide');
    // (one flick toward the disc's rim takes it 17 units away. Under Plain the picture was said to leap by the width of the disc there, five times in a row)
    if (S.kappa > 0) for (const x of S.turns(32, () => S.by(M)).slice(-4)) assert.deepEqual([x.slid.stepPx, x.slid.wentPx, x.slid.away, x.blurActive], [0, 0, true, false], 'nothing is told of it where its numbers have run out, and it is drawn sharp');
  }
});

test('at the end of Unfold, where the stage has the edges alone and the Pattern itself is brought nearer, nothing is thrown and nothing is a hand\'s', (t) => {
  // (with every zoom there, till that evening, the stage threw in the middle of the page's frame, and neither the edges nor the Pattern were drawn)
  const none = { hand: null, zoom: 1, off: [0, 0] };
  assert.equal(between(none, { ...none, zoom: 1.1, off: [0.1, 0] }, 1), null);
  // (and as the way sets out from there the hand's part is dropped, and the picture stands: it was smeared along all that the hand had done)
  assert.equal(between({ ...none, hand: moved(null, slide(1, 0.6), { zoom: 1, off: [0, 0] }) }, none, 1), null);
  for (const sig of ['3333', '442', '532']) {
    const S = openStage(t, sig, { tile: 1 });
    let zoom = 1;
    for (const x of S.turns(5, () => S.show(null, { zoom: (zoom *= 1.05), lines: true }))) assert.equal(x.slid.stepPx, 0, sig);
  }
});

test('and as Unfold is shut nothing is thrown: the next picture has nothing that lies open, and it was asked for a hand\'s way there', (t) => {
  // (the scissors shut it, and the stage threw in the middle of the page's frame. A walk by lot found it, Fri 25 Dec 2026)
  for (const sig of ['3333', '442', '532', 'o']) for (const by of [0, 0.2]) {
    const S = openStage(t, sig, { tile: 0.4 });
    if (by) S.by(slide(S.kappa, by));
    S.turns(2); S.stage.setTorusUnfold(null);
    assert.deepEqual(S.turns(3).map((x) => x.slid), [null, null, null], sig);
  }
});

test('on the way home each picture is where it should be, to the last, from any distance: no picture there leaps, and none is drawn out', (t) => {
  // (each step undid what the picture had come to, and did what was to be left. A motion that is a little off is off twice as far then, and so with every picture: after 40 of them, from three units away, by all of the way)
  const clock = fakeClock({ now: 1000 }).install(['performance', 'frames']);
  t.after(() => clock.uninstall());
  for (const [kind, kappa] of [['H', 1], ['S', -1], ['E', 0]]) for (const d of [0.5, 3, 6]) {
    const page = createPageState(), st = { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], root: 0 }, print = { flat: true, isLaidOpen: true, hand: null, movedBy(M, was, left = null) { print.hand = left ? { ...print.hand, by: left } : moved(print.hand, M ?? turn(0), { ...was, goes: turn(0) }); }, stoodAnew() {}, letGo() { print.hand = null; }, layAnew() {}, unfold() {} };
    page.view.m = { kind, st };
    const parts = {
      loop: { torusPrint: print }, disc: { placed: () => ({ off: [0, 0] }), seenAs: (_, act) => act(), step: () => false, hasHand: () => false, moving: () => false, stop() {}, letGo() {} }, stage: { sheetSeen: () => ({}) }, pane: { nameAgain() {} }, url: { touch() {} }, print: { lent: () => false },
      camera: { carryBy(M) { st.view = mul(M, st.view); open.moved(M); }, placeAt() {} },
    };
    const open = createPageOpenHand({ page, ask: {}, parts, dom: { $: () => ({}), stage3El: { addEventListener() {} } } });
    for (let i = 0; i < 60; i++) print.movedBy(mul(turn(0.01 * i), mul(slide(kappa, d / 60), turn(-0.01 * i))), S0);
    const far = PLANES[kappa].dist([0, 0, 1], [2, 5, 8].map((i) => print.hand.by[i])), much = [];
    assert.ok(open.comeBack() > 0.3, 'it takes its time');
    while (print.hand && much.length < 100) {
      clock.tick(FRAME); open.step(clock.now(), FRAME);
      const { by } = print.hand ?? { by: turn(0) }, back = PLANES[kappa].inv(by), one = mul(by, back);
      assert.ok(one.every((v, i) => Math.abs(v - +(i % 4 === 0)) < 1e-6 * (1 + Math.abs(by[8]) ** 2)), `${kind}, from ${d} away, picture ${much.length}: no motion any more, ${by}`);
      much.push(PLANES[kappa].dist([0, 0, 1], [2, 5, 8].map((i) => by[i])));
    }
    assert.equal(print.hand, null, 'and it is home');
    assert.ok(much.every((v, i) => v <= (much[i - 1] ?? far) + 1e-6), `${kind}, from ${d} away, nearer with every picture`);
    assert.ok(much.at(-2) < 0.02 * far, `the last step of it is a small one: ${much.at(-2)} of ${far}`);
  }
});

// ---- the page's meters, a whole frame of them, over a stage that says what a real one says
const EXPOSED = { blurActive: true, moments: 6, taps: 12, samples: 72, steps: 1.6 }, SHARP = { blurActive: false, moments: 0, taps: 0, samples: 0, steps: 0 };
/**
 * So many pictures under a hand: the Pattern's view goes by `px` of its own pane each, out of sight, and what lies open by `slid` (null: nothing lies open, the closed figure is up). at the end: how the Pattern has it there.
 * -> { ghost, anomalies, steps: what a drag's cadence was told, camera: and what the episode was, of each picture }
 */
function hand({ frames = 40, px = 12, slid = { stepPx: 20, zoomPx: 0, wentPx: 20, away: false }, blur = EXPOSED, end = false, drew = true, holding = true } = {}) {
  const camAcc = createCameraAccumulator(), model = { kind: 'E', st: { key: '442', view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, steps = [], camera = [];
  const fstate = { didMove: true, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, fluidRunning: false, fluidShutNow: false, drewNonFluid2: false, drewSurface3: false, fastCollar: false, inLodStill: false, hasConsumedInputSeq: false };
  const pf = createPageFidelity(withPage({
    rootEl: { classList: { toggle() {}, add() {}, contains: () => false } }, fpsBtn: null, fpsCanvas: null, c2El: { width: 640, height: 480 }, c3El: { width: 1600, height: 1200, clientWidth: 800, clientHeight: 600 }, isDark: () => true,
    getModel: () => model, getPrint: () => ({ kind: 'weave' }),
    getDisc: () => ({
      rect: () => ({ width: 320, height: 240 }), Rpx: () => 110, scaleE: 48, cellScale: 1, moving: () => !holding, holding: () => holding, hasHand: () => holding, renderPath: () => 'chain-gl', lodState: () => null, lodInfo: () => ({ drsScale: 1, patScale: 1 }),
      blurInfo: () => ({ blurActive: end, effectiveTaps: 40, blurTaps: 40, blurPasses: 2, blurSteps: 1, drewCones: true }), marksShown: () => ({ off: true }), names: () => [], isGlActive: () => false,
    }),
    getFluid: () => ({ hasDomain: () => false, isActive: () => false, isPainting: () => false, isRunning: () => false, getGlContext: () => null }),
    getChainGl: () => null, getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, drawHz: 60 }), hz: () => 60, div: () => 1, drawHz: () => 60 }),
    getStage: () => ({ camera: () => ({ q: [0, 0, 0, 1], zoom: 1, margin: 1.02 }), rect: () => ({ width: 800, height: 600 }), blurInfo: () => ({ screenFixed: !!slid, ...blur }), slid: () => slid, loopState: () => ({ animating: holding, shaping: false }) }),
    getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null, getPlayCtrl: () => ({ getPlay: () => null, isPrintPaused: () => false }), getFluidInitStats: () => ({ isMobile: false, isPhone: false }), getFstate: () => fstate,
    getLodGov: () => ({ drsTier: 0, velEma: 0.4, lod: 0, justRestored: false }), getGlide: () => null, getPendingSlide: () => null, getSlideUntil: () => 0, getSlideSettleFrames: () => 0, decSlideSettleFrames: () => {}, getFrameDrawCount: () => 10,
    getLastFrameBlurred: () => true, getLastWheelAt: () => -1e9, isInTick: () => false, isShown2: () => end, isShown3: () => !end, fluidy: () => false, activeChart: () => 'plane', isRosette: () => false, getPatZoom: () => 1, getUhpAngle: () => 0,
    getRiemannView: () => null, getUnfView: () => ({ isOpen: () => true, onTorus: () => true, pos: () => 0.5 }), getZipView: () => null, getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }), fitMain: () => {}, request: () => {},
  }));
  const sample = pf.fidelity.sampleDragCadence;
  pf.fidelity.sampleDragCadence = (c) => { steps.push(c.stepPx); return sample(c); };
  let t = performance.now() + 5000;
  for (let i = 0; i < frames; i++) {
    t += FRAME;
    camAcc.addE([1, 0, px / 48, 0], true);
    if (px) model.st.view = [1, 0, (px / 48) * (i + 1), 0, 1, 0, 0, 0, 1];
    if (!end && drew) { pf.recordFrame('surface', t, { hz: 60, div: 1, stepSec: 1 / 60 }); fstate.drewSurface3 = true; }
    pf.afterFrameFidelity({ t, dtSec: 1 / 60, pace: { hz: 60, div: 1 } }, { blurNow: end, activeDraw: true, camAcc, cameraSnap: {} });
  }
  const g = pf.fidelity.get();
  return { ghost: g.ghost, anomalies: g.anomalies.map((a) => a.kind), steps, camera };
}

test('of an even slide of what lies open no picture is a ghost, and every one is where its shutter is off: the hidden Pattern is asked nothing', () => {
  const even = hand();
  assert.equal(even.ghost.ghostFrames, 0, `${even.ghost.ghostFrames} of ${even.ghost.samples} pictures`);
  assert.deepEqual([even.ghost.movingFrames, even.ghost.shutterCoveredFrames, even.ghost.stepPx, even.anomalies], [39, 39, 20, []], 'all of them moved, and were exposed, the stage\'s own way');
  const sharp = hand({ blur: SHARP });
  assert.ok(sharp.ghost.ghostFrames >= 38 && sharp.ghost.samples === 39 && sharp.anomalies.includes('severe-ghosting'), `with no shutter: ${sharp.ghost.ghostFrames} of ${sharp.ghost.samples}`);
  // (moments that are not spread along the way leave as many pictures of it)
  const sparse = hand({ blur: { ...EXPOSED, moments: 4, samples: 4, steps: 1 } });
  assert.ok(sparse.ghost.ghostFrames >= 38, `four sharp moments, five px apart: ${sparse.ghost.ghostFrames}`);
  const still = hand({ px: 0, slid: { stepPx: 0, zoomPx: 0, wentPx: 0, away: false }, blur: SHARP });
  assert.equal(still.ghost.samples, 0, 'a hand that holds still');
});

test('at the end, and with the closed figure up, the Pattern\'s own way is counted as ever', () => {
  const end = hand({ end: true });
  assert.deepEqual([end.ghost.samples, end.ghost.ghostFrames, end.ghost.shutterCoveredFrames], [40, 0, 40]);
  assert.ok(Math.abs(end.steps.at(-1) - 12) < 0.01, `${end.steps.at(-1)} px of its own pane`);
  assert.ok(Math.abs(hand({ slid: null }).steps.at(-1) - 12) < 0.01);
});

test('a drag\'s rhythm on what lies open goes by the way of the picture in sight, and by none where the stage drew no picture', () => {
  assert.deepEqual([...new Set(hand().steps)], [20]);
  assert.deepEqual([...new Set(hand({ drew: false }).steps)], [0]);
});

/** The look at the Surface: what its probe is told of a picture, and the pops that need no look. */
function lookAt() {
  const told = [], popped = [], page = { view: { m: { st: { view: [1] } }, patZoom: 1 } };
  let animating = false, at = 0.5;
  const stage = { loopState: () => ({ animating, shaping: false }), handleStats: () => null };
  const quality = createSurfaceQuality({
    page, c3El: { width: 900, height: 900 }, getStage: () => stage, getSkipLog: () => null, isShown3: () => true, isDark: () => true, isPageHiddenNow: () => false,
    guests: { active: () => false, view: (k) => (k === 'unf' ? { onTorus: () => true, pos: () => at } : null) },
    meter: { fidelity: { observeSurfaceAlias() {}, noteLocalFigurePop: (d) => popped.push(d) }, clearSurfaceProbe() {}, maybeScheduleSurfaceProbe: (c) => told.push(c) },
  });
  const look = (slid, { held = false, moves = false, way = at, fluid = false } = {}) => {
    animating = held; at = way; if (moves) page.view.m.st.view = [1];
    quality.look({ t: 1, m: page.view.m, stage, shown2Now: false, fstate: { fluidRunning: fluid }, slidingNow: false, slid: slid && { zoomPx: 0, wentPx: slid.stepPx, bare: false, ...slid } }, null);
    return told.pop();
  };
  look(null);
  return { look, popped };
}

test('the look at what lies open is told how far the hand took it, and a picture that stands under a hand is one at rest', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const { look } = lookAt(), said = (c) => { assert.ok(c.flat, 'and that it lies flat'); return [c.moving, c.stepPx, c.zooming, c.alive, c.mayBeEmpty()]; };
  assert.deepEqual(said(look({ stepPx: 31 }, { held: true, moves: true })), [true, 31, false, false, false], 'the first of a drag');
  assert.deepEqual(said(look({ stepPx: 0.02 }, { moves: true })), [true, 0.02, false, false, false], 'the last of its run');
  assert.deepEqual(said(look({ stepPx: 0 }, { held: true })), [false, 0, false, false, false], 'the sharp one after it, with the hand still down');
  assert.deepEqual(said(look({ stepPx: 40, zoomPx: 22 }, { moves: true })), [true, 40, true, false, false]);
  assert.deepEqual(said(look({ stepPx: 9 }, { moves: true, way: 0.6 })), [true, 9, false, true, false], 'the way goes on under the hand: nobody says how far the copies went');
  assert.deepEqual(said(look({ stepPx: 0, bare: true }, { fluid: true })), [false, 0, false, true, true]);
});

test('a slide that is stopped at once is no step of colour: what lies open flat is judged as the pattern\'s own lines, and what has another colour in the next picture is one', () => {
  // (of 22 slides stopped from 45 px a picture 8 to 10 were such steps to the meter, in Chromium: its last look at the slide was seven pictures old, and a quarter of what the shutter does to the pattern was allowed for)
  const tile = (x0, turned = false) => {
    const a = new Uint8Array(32 * 32 * 4);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) a.set([...(x < x0 || x >= x0 + 14 || y < 9 || y >= 23 ? [19, 19, 23] : (x - x0 < 7) !== turned ? [178, 76, 60] : [40, 116, 150]), 255], 4 * (32 * y + x));
    return a;
  };
  const pops = (looks, flat) => {
    let now = 5000;
    const meter = createFidelityTracker({ nowFn: () => now });
    for (const [picture, x0, stepPx, turned] of looks) {
      now = 5000 + picture * FRAME;
      meter.sampleCanvasPixels(tile(x0, turned), 32, 32, { source: 'surface', picture, moving: stepPx > 0, motionOnset: false, restSnap: !(stepPx > 0), stepPx, zooming: false, sliding: false, alive: false, flat, t: now });
    }
    now += 500;
    return meter.get().events.map((e) => e.channel);
  };
  const stopped = [[1, 3, 45], [2, 4, 45], [3, 5, 45], [10, 9, 0]];
  assert.deepEqual(pops(stopped, true), [], 'the slide');
  assert.deepEqual(pops(stopped, false), ['chroma-pop'], 'and a figure that is turned as ever');
  assert.deepEqual(pops([[1, 9, 0], [2, 9, 0], [3, 9, 0, true]], true), ['chroma-pop'], 'its two colours change places while it stands');
});

test('what lies open and goes some px though nothing has moved it is a pop; under a hand, on the way, or by less than two px it is none', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const { look, popped } = lookAt(), still = { stepPx: 0, wentPx: 0 };
  look(still); look({ stepPx: 0, wentPx: 1.5 }); look({ stepPx: 25 }, { moves: true }); look({ stepPx: 0, wentPx: 60 }, { way: 0.7 }); look(still);
  assert.deepEqual(popped, []);
  look({ stepPx: 0, wentPx: 9 }); look(still);
  look({ stepPx: 9 }, { held: true });                     // (the hand's part changed, and the Pattern did not)
  assert.deepEqual(popped.map((p) => [p.channel, p.px, p.source]), [['layout', 9, 'surface'], ['layout', 9, 'surface']]);
  look(null); look({ stepPx: 0, wentPx: 80 });
  assert.equal(popped.length, 2, 'the first picture of it has nothing before it');
});

test('from the hand\'s first event to the picture that it moved: on what lies open as on the Pattern, and never where the hand turns a figure', async (t) => {
  for (const open of [true, false]) {
    let time = 2200, frames = 0;
    const target = new EventTarget(), log = createSkipLogger({
      now: () => 10_000 + time, perfNow: () => time, getSync: () => ({ frames, skips: 0 }), getFidelity: () => ({ pops: 0 }), getView: () => ({ sig: '3333', chart: 'uhp', kind: 'H', print: 'jets', mode: 'unfold' }),
      storage: null, sessionStorage: null, attachLifecycle: false, visitDwellMs: 0, batchDelayMs: 0, idleFlushDelayMs: 0,
    });
    t.after(() => log.close());
    log.attachGestureCapture({ surfaceEl: target, getSurfaceRect: () => ({ left: 0, top: 0, width: 936, height: 864 }), slidesOpen: () => open });
    log.onViewChange('init');
    const event = (type, at, x = 300, late = 0, more = {}) => { time = at + late; const ev = Object.assign(new Event(type), { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 280, deltaX: 12, deltaY: 0, ...more }); Object.defineProperty(ev, 'timeStamp', { value: at }); target.dispatchEvent(ev); };
    const draw = (at, px) => { time = at; frames++; log.noteFrameRendered(null, { pane: 'surface' }); if (px !== null) log.noteCameraFrame(px); };
    event('pointerdown', 2300); event('pointermove', 2320, 303, 4); draw(2330, open ? 0 : null); event('pointermove', 2340, 330, 5); draw(2352, open ? 24 : null); event('pointerup', 2400, 330);
    event('wheel', 2600, 300, 2); draw(2616, open ? 11 : null);
    // (two fingers: from the first move of either, once both are down, on the row of the second)
    const finger = (n) => ({ pointerId: 4 + n, pointerType: 'touch' });
    event('pointerdown', 3000, 300, 0, finger(1)); event('pointerdown', 3010, 500, 0, finger(2)); event('pointermove', 3020, 290, 3, finger(1)); draw(3040, open ? 9 : null);
    event('pointermove', 3050, 520, 3, finger(2)); draw(3056, open ? 9 : null); event('pointerup', 3100, 290, 0, finger(1)); event('pointerup', 3110, 520, 0, finger(2));
    const report = log.flush('manual'), kept = throughCollector ? throughCollector(report) : report, [drag, wheel] = ['surface-drag', 'wheel'].map((op) => report.trace.find((s) => s.op === op));
    assert.deepEqual([drag.ms, drag.actualMs, wheel.ms, wheel.actualMs], open ? [4, 32, 2, 16] : [undefined, undefined, undefined, undefined]);
    assert.deepEqual(report.trace.filter((s) => s.ptr === 'touch').map((s) => [s.op, s.actualMs, s.touchPair]), [['surface-drag', undefined, undefined], ['surface-drag', open ? 20 : undefined, undefined]]);
    if (open) assert.equal((kept.trace || kept.raw?.trace || report.trace).find((s) => s.op === 'surface-drag').actualMs, 32, 'and the collector keeps it');
  }
});
