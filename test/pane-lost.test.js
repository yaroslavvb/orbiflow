// The commas' pane (src/vendor/motion/pattern-ext.js, pattern-gl.js) when the browser takes its context away. It asked for it back and made its programs
// again, and stayed blank all the same: the tile, the outlines and the marks are on the card from the day the pattern was handed over, and nobody handed it
// over again (found on Thu 24 Dec 2026, by the second reader of the Surface's own loss: test/stage-warm.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, settle } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { tileOf } from '../src/pane.js';
import { createPattern } from '../src/vendor/motion/pattern-ext.js';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeCanvas, swapGlobals } from './_dom.js';

test('while its context is away the commas\' pane draws on the canvas over it, and once it is back all of the pattern goes up again', (t) => {
  const gl = createProxyMockGl(), calls = [], heard = {}, flat = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}) });
  for (const name of ['bufferSubData', 'texSubImage2D', 'drawArrays']) gl[name] = (...a) => { calls.push(name === 'drawArrays' ? `draw ${a[2]}` : name); };
  const made = [], over = fakeCanvas({ ctx2d: () => flat, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) });
  const page = swapGlobals({
    document: { addEventListener() {}, createElement: () => { const c = fakeCanvas({ gl, ctx2d: () => flat, addEventListener: (what, f) => { heard[what] = f; } }); made.push(c); return c; } },
    window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) },
    Path2D: class { moveTo() {} lineTo() {} arc() {} closePath() {} bezierCurveTo() {} addPath() {} },
  });
  t.after(() => page.restore());

  const pane = createPattern(over, { externalPacer: true }), m = makeModel(parseSignature('3333'));
  settle(m);
  const { D, A } = tileOf(m), own = made.find((c) => c.className === 'pat-gl');
  const shows = () => [pane.state().gl, own.style.visibility !== 'hidden', over.style.opacity !== '0'];   // (it draws on the card; the card's canvas is seen; the one over it is)
  pane.set({ D, A, design: () => [{ pts: [[0, 0, 1], [0.1, 0, Math.hypot(1, 0.1)], [0, 0.1, Math.hypot(1, 0.1)]] }], bare: false, center: [0, 0, 1] });
  const first = calls.splice(0), view = pane.getView();
  assert.deepEqual(shows(), [true, true, false]);
  assert.ok(first.filter((c) => c === 'bufferSubData').length === 4 && first.at(-1) === 'draw 96', String(first));

  let asked = false;
  heard.webglcontextlost({ preventDefault() { asked = true; } });
  assert.deepEqual([asked, ...shows()], [true, false, false, true]);
  assert.deepEqual(calls.splice(0), [], 'and the card is handed nothing');

  heard.webglcontextrestored({});
  assert.deepEqual(shows(), [true, true, false]);
  assert.deepEqual(calls, first, 'the same goes up as at first, and is drawn');
  assert.deepEqual(pane.getView(), view, 'in the same place');
});
