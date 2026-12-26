// The Commas on the disc are drawn by the pane (src/page-pane.js), which lays the copies of ONE tile's print: the print of that tile is read off a scene of the
// page's. The scene went as far as the window needs it, and the window needs little of the plane when the picture is zoomed in: at 8 times (1.8 of a length), and
// past 16 times (3.2 to 4.4), a surface with handles had parts of its print beyond the scene, and lost those commas at the next step of a slider or change of print.
import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals, fakeCanvas } from './_dom.js';
import { withPage } from './support/page-of.js';
import { createPaneBridge } from '../src/page-pane.js';
import { makeModel, featuresOf, settle } from '../src/model.js';

/** A graphics card that says yes to all and draws nothing. */
const anyGl = () => new Proxy({}, { get: (_, name) => (typeof name !== 'string' ? undefined : /^[A-Z0-9_]+$/.test(name) ? 1 : name === 'getExtension' ? () => null : name === 'getParameter' ? () => 4096 : () => (/^(create|get)/.test(name) ? {} : undefined)) });

function paneOf(sig, radius, deep = () => null) {
  const made = [], canvas = () => { const c = fakeCanvas({ gl: anyGl(), ctx2d: () => new Proxy({}, { get: () => () => {} }), width: 800, height: 600, clientWidth: 800, clientHeight: 600, dataset: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) }); c.parentNode = c.parentElement; made.push(c); return c; };
  const globals = swapGlobals({ requestAnimationFrame: () => 1, cancelAnimationFrame() {}, document: { createElement: canvas }, window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) }, Path2D: function Path2D() { return new Proxy({}, { get: () => () => {} }); } });
  const m = makeModel(sig), feats = featuresOf(m); settle(m);
  const drop = [[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]], commas = { kind: 'commas', theta: feats.map(() => 0), polys: feats.map(() => [drop]), corner: (m.st.corners || []).map(() => [drop]), cornerSize: [] };
  const bridge = createPaneBridge(withPage({
    canvas: canvas(), stage2: { dataset: {}, querySelector: () => made[1] || null }, perf: { registerGl() {}, startSpan() {}, endSpan() {} }, spanPanePush: -1, finishGlSync() {},
    getModel: () => m, getFeats: () => feats, ensureCommas() {}, getDisc: () => ({ radius: () => radius, chart: 'disc', uhpAngle: 0, deep, cx: () => 400, cy: () => 300, Rpx: () => 282 }), getPrint: () => commas, getChartKind: () => 'disc', marksOn: () => true,
    getTimes: () => ({}), getPatZoom: () => 1, getLastFrameBlurred: () => false, ensureGeoFresh() {}, setDirty2() {}, request() {}, setPaneGl() {},
  }));
  return { bridge, asked: feats.filter((x) => /^(cone|port|mirror|cross|funnel)$/.test(x.kind)).length + (m.st.corners || []).length, back: globals.restore };
}

test('the pane lays the whole print of its tile, however far the picture is zoomed in, with a slider held and at rest', () => {
  const lost = [];
  for (const sig of ['*642', '3333', '22*22', 'ooo', 'oo*2', 'oooo']) for (const radius of [1.8, 3.2, 5.6]) for (const moving of [false, true]) {
    const { bridge, asked, back } = paneOf(sig, radius);
    try {
      const raw = bridge.paneBuild(moving, true);
      assert.ok(raw && bridge.on, `${sig}: the pane takes it`);
      const laid = bridge.designOf(raw).length;
      if (laid !== asked) lost.push(`${sig}, a window ${radius} far${moving ? ', a slider held' : ''}: ${laid} of ${asked}`);
    } finally { back(); }
  }
  assert.deepEqual(lost, [], `commas are missing from the tile: ${lost.join('; ')}`);
});

// Past 16 times the picture is drawn by the deep camera, of which the pane knows nothing: it stood on at its own 16 times, one flat tint with the outlines gone from it, while an address opened there had the pattern, and never its
// pane again on the way out. (The pass over the page of 24 and 25 Dec 2026, Hub #570.)
test('the pane goes as the picture is zoomed past 16 times and is back on the way out, opened there by hand or by an address', () => {
  let camera = null; const { bridge, back } = paneOf('3333', 1.8, () => camera), { pane } = bridge, zoomTo = (z) => { camera = z > 16 ? { mode: 1 } : null; pane.setZoom(z, { sync: false }); return bridge.on; };
  try {
    bridge.paneBuild(false, true); assert.ok(bridge.on, 'it draws the commas');
    assert.deepEqual([11, 15.9, 17, 40, 12, 1].map(zoomTo), [true, true, false, false, true, true], 'by hand: in, and out again');
    camera = { mode: 1 }; bridge.paneBuild(false, true); assert.ok(!bridge.on, 'an address opens past 16 times without it');
    assert.deepEqual([30, 20, 1].map(zoomTo), [false, false, true], 'and has it on the way out');
  } finally { back(); }
});
test('a surface that has no pane gets none by a zoom, nor one that is still being opened', () => {
  let camera = null; const { bridge, back } = paneOf('23∞', 1.8, () => camera);
  try { for (const z of [1, 30, 1]) { camera = z > 16 ? { mode: 1 } : null; bridge.pane.setZoom(z); assert.ok(!bridge.on, `${z} times`); } } finally { back(); }
  const other = paneOf('3333', 1.8);
  try { other.bridge.pane.setZoom(1); assert.ok(!other.bridge.on, 'the zoom is told before the surface is laid out: page-load.js, load'); } finally { other.back(); }
});
