import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { euclidSubtype, euclidChartOf, defaultEuclidChart } from '../src/euclid-chart.js';
import { build } from '../src/figure-layout.js';
import { makeModel, piecesOf, cutsOf } from '../src/model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { pick } from '../tools/lib/devices.mjs';

test('off-center zoom survives sharing, including a move back to 1× with a different pivot', t => {
  const { viewport, dpr } = pick('laptop')[0];
  const canvas = () => ({
    style: {}, addEventListener() {}, setAttribute() {}, remove() {}, getContext: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, ...viewport }),
  });
  const { window, document } = globalThis;
  t.after(() => Object.assign(globalThis, { window, document }));
  globalThis.window = { devicePixelRatio: dpr, addEventListener() {} };
  globalThis.document = { createElement: canvas };
  const opts = {
    prints: ['jets'], flatChartOf: euclidChartOf, clampPatZoom: z => z, defaultTabOf: () => 'pattern',
  };
  for (const [sig, chart] of [
    ['3333', 'disc'], ['*iii', 'klein'], ['*632', 'proj'], ['442', 'riemann'],
    ['*22i', 'ring'], ['5.', 'plane'],
  ]) {
    const m = makeModel(sig);
    const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
    const state = {
      m, viewOf, L: build(viewOf()), fresh: {}, chartKind: chart, activeEuclidChart: chart,
      opensIn: defaultEuclidChart, print: { kind: 'jets', theta: [] }, sel: [],
      mainTab: 'pattern', defaultTabOf: opts.defaultTabOf, decomposing: false,
    };
    const disc = createDisc(canvas());
    disc.kind = m.kind;
    if (m.kind === 'E') disc.setEuclidSubtype(euclidSubtype(m));
    disc.setChart(chart);
    const address = () => fullAddress({ ...state, patZoom: disc.zoom, viewOffset: disc.viewOffset() });
    const initial = address();
    assert.doesNotMatch(initial, /&pan=/);
    for (const [zoom, x, y] of [[2, 0.7, 0.4], [1, 0.3, 0.6]]) {
      disc.setZoomAbout(zoom, viewport.width * x, viewport.height * y);
      const cx = disc.cx(), cy = disc.cy(), saved = address();
      assert.match(saved, /&pan=/, sig + ' ' + chart);
      if (zoom === 1) assert.doesNotMatch(saved, /&z=/);
      disc.setZoom(1);
      disc.setViewOffset();
      assert.equal(address(), initial);
      const look = lookOf('#' + saved, m, opts);
      disc.setZoom(look.zoom);
      disc.setViewOffset(...look.viewOffset);
      assert.ok(Math.hypot(cx - disc.cx(), cy - disc.cy()) < 0.001);
      assert.equal(address(), saved);
    }
    for (const pan of ['', '_2', '0_1_2', 'bad_2', 'Infinity_0', '1e99_-7']) {
      assert.deepEqual(lookOf(initial + '&pan=' + pan, m, opts).viewOffset, [0, 0]);
    }
  }
});

test('while the disc paints what the Surface wears, the Pattern\'s own place and camera are put aside, and are there again after', t => {
  // (the figure reads that picture as if its middle were in the middle: it wore other parts of the pattern than belong there, and outside of the picture its ground)
  const { viewport, dpr } = pick('laptop')[0], { width: W, height: H } = viewport;
  const canvas = () => ({ style: {}, addEventListener() {}, setAttribute() {}, remove() {}, getContext: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, ...viewport }) });
  const { window, document } = globalThis;
  t.after(() => Object.assign(globalThis, { window, document }));
  globalThis.window = { devicePixelRatio: dpr, addEventListener() {} };
  globalThis.document = { createElement: canvas };
  const disc = createDisc(canvas());
  disc.kind = 'H'; disc.setChart('disc');
  disc.setZoomAbout(3, 0.7 * W, 0.4 * H);
  const stood = () => [disc.cx(), disc.cy(), disc.zoom], was = stood(), off = disc.viewOffset(), R = disc.RpxBase();
  assert.ok(Math.hypot(was[0] - W / 2, was[1] - H / 2) > 50);
  disc.putAside(); disc.setChart('equi'); disc.setZoom(1.4);
  assert.deepEqual(stood(), [W / 2, H / 2, 1.4], 'the picture that is worn has its middle in the middle');
  assert.deepEqual([disc.placed().off, disc.viewOffset()], [off, [0, 0]], 'and where the Pattern stands is still known');
  disc.putAside();                                                              // (another picture of the same figure)
  disc.setChart('disc'); disc.takeBack(3);
  assert.deepEqual([...stood(), ...disc.placed().off], [...was, ...off]);
  // What is set of the Pattern meanwhile is the Pattern's.
  disc.putAside(); disc.setViewOffset(0.25, -0.5);
  assert.deepEqual([disc.cx(), disc.placed().off], [W / 2, [0.25, -0.5]]);
  disc.takeBack(2);
  assert.ok(Math.hypot(disc.cx() - W / 2 - 0.25 * R, disc.cy() - H / 2 + 0.5 * R) < 1e-9 && disc.zoom === 2);
  // And so is the camera past 16 times.
  disc.setViewOffset(); disc.setZoom(16);
  const { deep } = enterDeepFromChart(disc.hypGeom(), W, H, Math.log(16));
  disc.setDeep(deep); disc.putAside(); disc.setZoom(1);
  assert.deepEqual([disc.deep(), disc.placed().deep, disc.zoom], [null, deep, 1]);
  disc.takeBack(16);
  assert.equal(disc.deep(), deep);
  disc.putAside(); disc.setDeep(null); disc.takeBack(4);
  assert.deepEqual([disc.deep(), disc.zoom], [null, 4], 'left meanwhile, it does not come back');
});
