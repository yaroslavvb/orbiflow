import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageLoop } from '../src/page-loop.js';
import { decode } from '../src/model.js';
import { loop } from '../src/loop.js';
import { pick } from '../tools/lib/devices.mjs';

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
  const page = createPageLoop({
    disc: {
      rect: () => viewport, setChart: noop, moving: () => !state.rest,
      holding: no, fading: () => !!state.fading, canCarryNames: () => !!state.settled, chainGL: no, draw: (opts) => draws.push(opts),
    },
    sceneCtrl: { buildSceneForCurrent() { builds++; scene = full; return { raw: scene, frames: [] }; } },
    spans: {}, pageFidelity: {}, fluid: { setOverlayDirty: noop }, paneBridge,
    playCtrl: { getPlay: no, hasWarmLine: () => true }, finishChainGl: noop,
    getModel: () => state.model, getFeats: () => [{ kind: 'cone', order: 2, name: 'A' }], getFeatAt: nil,
    getPrint: () => ({ kind, size: [1], cornerSize: [] }),
    getSel: () => state.sel || [], getActive: () => state.active ?? null, carvedSide: empty, isFeat: no,
    getPv: () => state.pv, getProbe: () => state.probe, clearProbe: noop, shown2: no,
    getMoves: zero, getMovedAt: () => state.rest ? -1000 : performance.now(), getSlideUntil: zero,
    getPendingSlide: () => state.pending, getGlide: nil, getChartKind: chart, activeChart: chart,
    activeEuclidChart: chart, getSphereChart: nil, getUhpAngle: zero, getRiemannView: nil, getLpPanY: zero,
    getPatZoom: () => 1, marksOn: () => !!state.marks, isDecomposing: () => !!state.labels,
    isDark: no, isFrieze: no, isRosette: no, fluidy: no, strandy: no, woven: no, figured: no,
    getCollar: empty, setCollarFast: noop, ensureGeoFresh: noop, figureTheta: empty, getCutInkCached: nil,
    getSharpAnchor: nil, setSharpAnchor: noop, getTimes: () => times, setTagsSeeded: noop, setDirty2: noop,
    getSc: () => scene, setSc: (v) => { scene = v; }, setScStale: (v) => { stale = v; }, getTagsSeeded: () => !!state.seeded,
  });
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
