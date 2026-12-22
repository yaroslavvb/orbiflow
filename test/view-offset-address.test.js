import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { euclidSubtype, euclidChartOf, defaultEuclidChart } from '../src/euclid-chart.js';
import { build } from '../src/figure-layout.js';
import { makeModel, piecesOf, cutsOf } from '../src/model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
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
