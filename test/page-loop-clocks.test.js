import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageLoop } from '../src/page-loop.js';
import { limitBusyMotion } from '../src/page-lod.js';
import { resolveBlurPlan, TAP_PITCH_PX } from '../src/chain-gl-geom.js';
import { decode } from '../src/model.js';
import { loop } from '../src/loop.js';
import { pick } from '../tools/lib/devices.mjs';
import { withPage } from './support/page-of.js';

test('busy hyperbolic scroll layouts retain a travel-dependent shutter', () => {
  const frameT = 1 / 60;
  const { viewport } = pick('laptop')[0];
  for (const print of ['clocks', 'scrolls', 'draw']) {
    const motion = { kind: 'H', frameT, open: 2 * frameT, step: frameT, shutter: 2, tent: true, taps: 12 };
    limitBusyMotion(motion, print);
    // The pane attaches keepTent in draw2. Test the resulting sample spacing
    // at the recorded speeds, including the worst ∗2223 Clocks wheel frame.
    for (const kTaps of [6, 8, 12]) for (const step of [105, 213, 936.23]) {
      const plan = resolveBlurPlan({ ...motion, keepTent: true }, 2 * step, {
        kTaps, adaptive: true, prevStepPx: step, spanPx: Math.min(viewport.width, viewport.height),
      });
      assert.equal(plan.passes, 2);
      assert.ok(step / (plan.effective ?? plan.taps1 * plan.taps2) <= TAP_PITCH_PX);
    }
  }
  for (const [kind, print] of [['E', 'clocks'], ['S', 'scrolls'], ['H', 'jets'], ['H', 'chain']]) {
    const motion = { kind, taps: 12 };
    limitBusyMotion(motion, print);
    assert.deepEqual(motion, { kind, passes: 1, taps: 8 });
  }
});

for (const kind of ['clocks', 'scrolls']) test(`moving ${kind} skips the second walk only for bare and settled unmarked overlays`, (t) => {
  const noop = () => {}, no = () => false, nil = () => null, zero = () => 0, empty = () => [];
  const { viewport, dpr } = pick('ipad-chrome')[0];
  globalThis.window = { devicePixelRatio: dpr };
  t.after(() => { delete globalThis.window; });
  t.mock.method(globalThis, 'setTimeout', zero);
  t.mock.method(loop, 'request', noop);

  // The marks-off 222× upper half-plane pan from the iPad report.
  const uhp = decode('k=222x&p=01b.b2a&c=2.4_0_1_x0/3.6_0_0&v=1_2.1498458748_1.3607752451_-1.8968703749');
  const shutter = { kind: 'H', open: 1 / 60, tent: true };
  const times = {}, paneBridge = { on: false };
  const full = { cones: [{ f: 0, p: [0, 0, 1] }], lines: [] };
  let state, scene, stale, builds, draws;
  const chart = () => state.model.kind === 'H' ? 'uhp' : 'plane';
  const page = createPageLoop(withPage({
    disc: {
      rect: () => viewport, setChart: noop, moving: () => !state.rest,
      holding: no, fading: () => !!state.fading, canCarryNames: () => !!state.settled, chainGL: no, draw: (opts) => draws.push(opts),
    },
    sceneCtrl: { sceneEnd: () => 6, buildSceneForCurrent() { builds++; scene = full; return { raw: scene, frames: [] }; } },
    spans: {}, pageFidelity: {}, fluid: { setOverlayDirty: noop }, paneBridge,
    playCtrl: { getPlay: no, hasWarmLine: () => true }, finishChainGl: noop,
    getModel: () => state.model, getFeats: () => [{ kind: 'cone', order: 2, name: 'A' }], getFeatAt: nil,
    getPrint: () => ({ kind, size: [1], cornerSize: [] }),
    getSel: () => state.sel || [], getActive: () => state.active ?? null, carvedSide: empty, isFeat: no,
    getPv: () => state.pv, getProbe: () => state.probe, setProbe: (v) => { state.probe = v; }, shown2: no,
    getMoves: zero, getMovedAt: () => state.rest ? -1000 : performance.now(), getSlideUntil: zero,
    getPendingSlide: () => state.pending, getGlide: nil, getChartKind: chart, activeChart: chart,
    activeEuclidChart: chart, getSphereChart: nil, getUhpAngle: zero, getRiemannView: nil,
    getPatZoom: () => 1, marksOn: () => !!state.marks, isDecomposing: () => !!state.labels,
    isDark: no, isFrieze: no, isRosette: no, fluidy: no, strandy: no, woven: no, figured: no,
    getCollar: empty, setCollarFast: noop, ensureGeoFresh: noop, figureTheta: empty, getCutInkCached: nil,
    getSharpAnchor: nil, setSharpAnchor: noop, getTimes: () => times, setTagsSeeded: noop, setDirty2: noop,
    getSc: () => scene, setSc: (v) => { scene = v; }, setScStale: (v) => { stale = v; }, getTagsSeeded: () => !!state.seeded,
  }));
  function draw(options = {}) {
    state = { model: uhp, ...options };
    builds = 0;
    draws = [];
    paneBridge.on = !!state.over;
    page.setInLodStill(!!state.still);
    const motion = state.rest || state.held ? null : { ...shutter, kind: state.model.kind };
    page.draw2(null, motion);
    assert.equal(draws.length, 1, `no GL fallback redraw for ${kind}`);
    const opts = draws[0];
    assert.equal(opts.print, kind);
    assert.equal(opts.fluid, true, 'the pane draws only marks over the scroll canvas');
    assert.deepEqual(opts.motion, motion && { ...motion, keepTent: true });
    assert.equal(opts.lod, 0);
    assert.equal(opts.drsTier, 0);
    return opts;
  }
  for (const model of [uhp, decode('k=*442')]) {
    const opts = draw({ model });
    assert.equal(builds, 0);
    assert.equal(stale, true);
    assert.equal(times.scene, 0);
    assert.deepEqual(opts.scene.cones, []);
  }
  const riding = { labels: true, seeded: true, settled: true };
  const opts = draw(riding);
  assert.equal(builds, 0);
  assert.equal(stale, true);
  assert.equal(opts.carryNames, true);
  assert.deepEqual(opts.names, ['A']);
  const cases = {
    unseeded: { ...riding, seeded: false }, unsettled: { ...riding, settled: false }, held: { ...riding, held: true },
    flat: { ...riding, model: decode('k=*442') }, marked: { ...riding, marks: true }, atRest: { ...riding, rest: true },
    marks: { marks: true }, labels: { labels: true }, selection: { sel: [{ c: 0 }] }, active: { active: 0 },
    preview: { pv: {} }, probe: { probe: {} }, fade: { fading: true }, pane: { over: true },
    still: { still: true }, slider: { pending: true }, funnel: { model: decode('k=2222f') }, rest: { rest: true },
  };
  for (const [name, options] of Object.entries(cases)) {
    const opts = draw(options);
    assert.equal(builds, 1, name);
    assert.equal(opts.scene, full, name);
    assert.equal(stale, false, name);
  }
});

test('clamped animating frame keeps Clocks and Draw synced without drawing static Scrolls or Chain (n-1212-195919)', (t) => {
  const order = [];
  const noop = () => {}, no = () => false, nil = () => null, zero = () => 0, empty = () => [];
  const { viewport, dpr } = pick('laptop')[0];
  globalThis.window = { devicePixelRatio: dpr };
  t.after(() => { delete globalThis.window; });
  t.mock.method(globalThis, 'setTimeout', zero);
  t.mock.method(loop, 'request', noop);

  const stages = new Map();
  let hooks = null;
  t.mock.method(loop, 'configure', (h) => { hooks = h; });
  t.mock.method(loop, 'registerStage', (name, fn) => { stages.set(name, fn); });

  const sphere = decode('k=532');
  let printKind = 'clocks', discDraws = 0, recordedActive = [];
  const page = createPageLoop(withPage({
    disc: {
      rect: () => viewport, setChart: noop, setPeircePan: noop, moving: () => true,
      holding: no, fading: no, canCarryNames: no, chainGL: no, isAutonomous: no, hasHand: no,
      blurInfo: () => ({ blurActive: false }), draw: () => { discDraws++; },
    },
    stage: { loopState: () => ({ wantTick: false }) },
    motionPacer: { step: () => ({ draw: true, stepSec: 1 / 60, openSec: 0, frameT: 1 / 60 }) },
    sceneCtrl: { wv: {}, sceneEnd: () => 6, buildSceneForCurrent: () => ({ raw: { cones: [], lines: [] }, frames: [] }) },
    spans: {},
    pageFidelity: {
      meter: { noteFrameLag: noop, syncPlayPacing: noop, fillEndSkipInfo: noop },
      governor: { noteMotion: noop, snapshot: () => ({ tier: 0, gpuClass: 'desktop_high', mode: 'locked' }) },
      afterFrameFidelity: (_ctx, { activeDraw }) => { recordedActive.push(activeDraw); return { lastActiveAt: 0, idleTicks: 0 }; },
      getLastActiveAt: zero, getIdleTicks: zero, endStreak: noop,
    },
    fluid: { setOverlayDirty: noop, isRunning: no, isActive: no, hasDomain: no, getNeedsRender: no },
    paneBridge: { on: false },
    playCtrl: { getPlay: no, hasWarmLine: () => true },
    finishChainGl: noop,
    getModel: () => sphere, getFeats: empty, getFeatAt: nil,
    getPrint: () => ({ kind: printKind, size: [1], cornerSize: [] }),
    getSel: empty, getActive: nil, carvedSide: empty, isFeat: no,
    getPv: nil, getProbe: nil, setProbe: noop, shown2: () => true, isPaneSeen: () => true, shown3: no,
    getMoves: zero, getMovedAt: () => -1000, getSlideUntil: zero,
    getPendingSlide: nil, getGlide: nil, getPhases: empty, getChartKind: () => 'disc', activeChart: () => 'globe',
    activeEuclidChart: () => 'plane', getSphereChart: () => 'globe', getUhpAngle: zero, getRiemannView: nil,
    getPatZoom: () => 8, marksOn: no, isDecomposing: no, isDark: () => true, isFrieze: no, isRosette: no,
    fluidy: no, strandy: no, woven: no, figured: no, getCollar: empty, setCollarFast: noop,
    ensureGeoFresh: noop, figureTheta: empty, getCutInkCached: nil, getSharpAnchor: nil, setSharpAnchor: noop,
    getTimes: () => ({}), setTagsSeeded: noop, getDirty2: no, setDirty2: noop, getDirty3: no, setDirty3: noop,
    getSc: () => ({ cones: [], lines: [] }), setSc: noop, setScStale: noop, getTagsSeeded: no,
    getFlagsSnap: () => ({}), getKnobsSnap: () => ({}),
    flushSlide: nil, standInPane: () => { order.push('stands'); }, stepHand: no, stepGlide: no, stepPlay: () => { order.push('plays'); return false; }, setInTick: noop,
  }));

  const runClampedFrame = (kind) => {
    printKind = kind;
    discDraws = 0;
    order.length = 0;
    recordedActive = [];
    const plan = hooks.beforeFrame({ t: 1000, dtMs: 16.67, dtSec: 1 / 60 });
    assert.equal(plan.run, true);
    stages.get('input.step')({ t: 1000, dtMs: 16.67, pace: plan.pace });
    stages.get('pattern.render')({ t: 1000, dtMs: 16.67, pace: plan.pace });
    hooks.afterFrame({ t: 1000, dtMs: 16.67, dtSec: 1 / 60, pace: plan.pace });
    // (past 16 times the picture is stood in its pane before anything goes by where its camera stands: page-camera.js, standInPane)
    assert.deepEqual(order.slice(0, 2), ['stands', 'plays'], kind);
    return { discDraws, activeDraw: recordedActive[0], drewPattern2: page.fstate.drewPattern2 };
  };

  for (const kind of ['clocks', 'draw']) {
    const r = runClampedFrame(kind);
    assert.equal(r.discDraws, 1, `${kind}: clamped animating frame still syncs animation`);
    assert.equal(r.drewPattern2, true, `${kind}: marks drewPattern2`);
    assert.equal(r.activeDraw, true, `${kind}: keeps pattern frame meter continuous`);
  }
  for (const kind of ['scrolls', 'chain']) {
    const r = runClampedFrame(kind);
    assert.equal(r.discDraws, 0, `${kind}: static/non-animated print does not waste a draw on clamped frame`);
    assert.equal(r.drewPattern2, false, `${kind}: drewPattern2 stays false`);
    assert.equal(r.activeDraw, false, `${kind}: activeDraw stays false`);
  }
});

// (a flick on the Quotient's pattern, and the Surface in front of its coast: there the print is a rule, the pattern is not drawn, and its last
// picture, a blurred one, waited for a rest that never came. The page asked for a frame sixty times a second until the Pattern was up again)
test('a page whose Surface wears the print as a rule comes to rest, though the last picture of the pattern is a blurred one', (t) => {
  const noop = () => {}, no = () => false, zero = () => 0, empty = () => [];
  const { viewport, dpr } = pick('laptop')[0], ground = decode('k=3333');
  globalThis.window = { devicePixelRatio: dpr };
  t.after(() => { delete globalThis.window; });
  t.mock.method(globalThis, 'setTimeout', zero);
  t.mock.method(loop, 'request', noop);
  const stages = new Map(), pane = { moves: true, scissors: false, exposed: false };
  let hooks = null, now = 1000, draws = 0;
  t.mock.method(loop, 'configure', (h) => { hooks = h; });
  t.mock.method(loop, 'registerStage', (name, fn) => { stages.set(name, fn); });
  const others = (given) => new Proxy(given, { get: (o, k) => (k in o ? o[k] : noop) });
  const page = createPageLoop(others(withPage({
    disc: others({
      rect: () => viewport, moving: () => pane.moves, holding: no, fading: no, chainGL: no,
      blurInfo: () => ({ blurActive: pane.exposed }), lodInfo: undefined, draw: () => { draws++; pane.exposed = pane.moves; },
    }),
    stage: { loopState: () => ({ wantTick: false }) },
    motionPacer: { step: () => ({ draw: true, stepSec: 1 / 60, openSec: 1 / 60, frameT: 1 / 60 }) },
    sceneCtrl: { wv: {}, sceneEnd: () => 6, buildSceneForCurrent: () => ({ raw: { cones: [], lines: [] }, frames: [] }) },
    spans: {}, paneBridge: { on: false }, playCtrl: { getPlay: no, hasWarmLine: () => true },
    pageFidelity: others({
      meter: others({}), governor: { noteMotion: noop, snapshot: () => ({ tier: 0, gpuClass: 'desktop_high', mode: 'locked' }) },
      afterFrameFidelity: () => ({ lastActiveAt: 0, idleTicks: 0 }), getLastActiveAt: zero, getIdleTicks: zero, getSkipLog: undefined,
    }),
    fluid: others({ isRunning: no, isActive: no, hasDomain: no, getNeedsRender: no, isAwaited: no }),
    getModel: () => ground, getFeats: empty, getPrint: () => ({ kind: 'quotient', size: [1], cornerSize: [] }), getSel: empty, getMoves: zero, getMovedAt: () => -1000,
    getPhases: empty, getPendingSlide: () => null, getGlide: () => null, getPatZoom: () => 1, isDecomposing: () => pane.scissors,
    shown2: () => true, isPaneSeen: () => pane.scissors, shown3: no, isDark: () => true, activeChart: () => 'disc', getSphereChart: () => 'globe', getCollar: empty, figureTheta: empty,
    getTimes: () => ({}), getSc: () => ({ cones: [], lines: [] }), fluidy: no, stepHand: () => pane.moves, stepGlide: no, stepPlay: no,
  })));
  /** The frames that the page asks for, one after the other, 40 at most. */
  function frames() {
    let n = 0;
    for (let asked = true; asked && n < 40; n++) {
      now += 1000 / 60;
      const plan = hooks.beforeFrame(now);
      if (!plan.run) { asked = plan.keepGoing; continue; }
      const ctx = { t: now, dtMs: 1000 / 60, dtSec: 1 / 60, pace: plan.pace };
      for (const name of ['input.step', 'pattern.render']) stages.get(name)(ctx);
      asked = hooks.afterFrame(ctx).keepGoing;
    }
    return n;
  }
  assert.equal(frames(), 40, 'the flick');
  assert.ok(pane.exposed, 'and its last picture is a blurred one');
  Object.defineProperty(page.torusPrint, 'ruled', { value: true });
  pane.moves = false; draws = 0;
  assert.ok(frames() <= 3 && !draws, 'the Surface is up: the page rests, and draws no pattern');
  pane.scissors = pane.exposed = pane.moves = true; frames(); pane.moves = false; draws = 0;
  assert.ok(frames() <= 3 && draws === 1 && !pane.exposed, 'with the scissors on the pattern is in sight beside it, and is made sharp, once');
});
