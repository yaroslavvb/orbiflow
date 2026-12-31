// page-shot.test.js: the Pattern as a picture (src/page-shot.js) for a Surface that wears it. The still draws what was due and took the
// mark away with it: a figure put up in that very frame had no picture to wear, and stood bare until something else asked for one.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageShot } from '../src/page-shot.js';
import { createPageState } from '../src/page-state.js';

/** The still of a page with nothing on its stage: what it drew, and whether the loop has a picture to draw after it. */
function still({ worn, due }) {
  const page = createPageState(), had = globalThis.document, did = [];
  Object.assign(page.print, { torusMode: worn });
  page.pane.dirty2 = due;
  const g = { fillRect() {}, drawImage() {}, getImageData: () => ({ data: [] }) };
  globalThis.document = { createElement: () => ({ getContext: () => g }) };
  try {
    const { shot } = createPageShot({
      page, stage2: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 8, height: 8 }), querySelectorAll: () => [] }, pane: {}, paneBridge: { on: false, stale: false },
      disc: { namesPending: () => false, marksOver: () => false, redrawGL() {} }, fluid: { stepForShot() {}, setOverlayDirty() {} }, fluidy: () => false, isDark: () => true,
      flushSlide: () => null, ensureGeoFresh() {}, paneBuild() {}, pageFidelity: { sampleNonFluidFidelity() {} },
    }, { fstate: {}, last: { dark: true }, lodGov: {}, resetLodGov: () => false, isFluidBare: () => false, draw2: () => { did.push('drawn'); }, draw2BareFluid() {} });
    shot();
  } finally { globalThis.document = had; }
  return [did, page.pane.dirty2];
}

test('a still of the Pattern leaves the Surface that wears it the picture that was due', () => {
  assert.deepEqual(still({ worn: 'paint', due: true }), [['drawn'], true]);
  assert.deepEqual(still({ worn: 'paint', due: false }), [[], false], 'and none where none was due');
  for (const worn of ['', 'plane', 'tiled']) assert.deepEqual(still({ worn, due: true }), [['drawn'], false], `the Surface: ${worn || 'its own figure'}`);
});

test('what lies over a flow is laid without it: the marks and the edge of the picture, each as strong as it stands there, and drawn again where the card has them', () => {
  const style = globalThis.getComputedStyle, laid = [], again = [], canvas = (cls, z, opacity, visibility = 'visible') => ({ cls, width: 8, height: 8, z, opacity, visibility, matches: (list) => list.split(', ').includes('.' + cls), getBoundingClientRect: () => ({ left: 2, top: 1, width: 8, height: 8 }) });
  const all = [canvas('p2', 0, 1, 'hidden'), canvas('c2', 2, 0.25), canvas('fluid-gl', 1, 1), canvas('chain-gl', 1, 0.25), canvas('waves-gl', 1, 1), canvas('fields-gl', 1, 1)];
  globalThis.getComputedStyle = (c) => ({ zIndex: String(c.z), opacity: String(c.opacity), visibility: c.visibility, display: 'block' });
  try {
    for (const over of [false, true]) {
      laid.length = again.length = 0;
      const { layOver } = createPageShot({ page: createPageState(), stage2: { querySelectorAll: () => all }, disc: { marksOver: () => over, redrawGL: () => { again.push(laid.length); } } }, {}), g = { globalAlpha: 1, drawImage: (c, ...at) => { laid.push([c.cls, g.globalAlpha, ...at]); } };
      layOver(g, { left: 0, top: 0 }, 2);
      assert.deepEqual(laid, [['chain-gl', 0.25, 4, 2, 16, 16], ['c2', 0.25, 4, 2, 16, 16]]);
      assert.deepEqual([again, g.globalAlpha], [over ? [0] : [], 1]);
    }
  } finally { globalThis.getComputedStyle = style; }
});
