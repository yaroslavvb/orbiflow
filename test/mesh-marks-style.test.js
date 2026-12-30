// The marks over a print that paints its own mesh (the Clocks, the Draw print) while the picture moves: chain-gl draws
// them into the shutter's source in the style the resting overlay gives them over such a print (disc-paint-2d.js,
// `isFluid`: the line 1.1 px wide in the ink of MIRROR_INK.nightFluid). Until Sat 19 Dec 2026 they were drawn there in
// the plain style, 1.3 px wide, and every mirror swelled whenever the hand moved the Clocks: with the picture standing
// 2 device px of line, moving 2.6 (measured on *642 at the laptop's size).
//
// Read on the GL tape's recording context (tools/lib/gl-tape.mjs): the fluid style is the one that hands the meter a
// sample of a generator's line (chain-gl-lines.js, pushLineInst), and that sample's ink is the fluid mirror's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChainGL } from '../src/chain-gl.js';
import { resetFlags } from '../src/flags.js';
import { MIRROR_INK } from '../src/marks.js';
import { createTape, createTapeGL } from '../tools/lib/gl-tape.mjs';
import { euclidChartGeom } from '../src/euclid-chart.js';

function chainOnTape() {
  resetFlags();
  const tape = createTape({ keep: true });
  const canvas = { width: 2, height: 2, style: {}, className: '', parentElement: null, setAttribute() {}, addEventListener() {}, remove() {} };
  const gl = createTapeGL({ tape, canvas });
  canvas.getContext = (t) => (t === 'webgl2' ? gl : null);
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  let chain;
  try { chain = createChainGL({ parentElement: null }); } finally { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; }
  return { chain, tape };
}

const inkOf = (c) => c[3] * (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

test('the marks over a mesh print go into the shutter in the resting overlay\'s style: the fluid mirror, in every hyperbolic chart', () => {
  const { chain, tape } = chainOnTape();
  assert.ok(chain && chain.isReady(), 'chain-gl on the recording context');
  const W = 900, H = 700, motion = { kind: 'H', X: { k: 0.05, br: 0.4, bi: 0.2 }, open: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 };
  for (const chart of ['disc', 'klein', 'uhp', 'band']) {
    const seen = [];
    const marks = {
      ground: '#000000', edge: '#0c1211', dark: true, ribbon: 0.075, byF: [[]], colors: ['#44aaff'], selC: new Set(), selK: new Set(), n: 1,
      cones: [], mark: null, ink: '#e8e8ee', mirrorInk: null, orders: null, frames: null, markUnit: null,
      // (one mirror through the middle of the picture: the line y = 0 of the hyperboloid)
      lines: [{ mirror: true, n: [0, 1, 0], c: 0 }], segs: [], glides: [], ideal: [], lod: 0, sceneR: 0,
      onGeneratorDraw: (drawn, exposed, line) => seen.push({ drawn, exposed, line }),
    };
    assert.equal(chain.blurCanvas2D({ paintMesh: () => true, marks, W, H, dpr: 2, kind: 'H', chart, uhpAngle: 0, zoom: 1, motion }), true, chart);
    assert.equal(seen.length, 1, `${chart}: the marks were drawn once`);
    assert.equal(seen[0].drawn, true, `${chart}: and submitted`);
    // (in the band a line has no two ends on the screen to sample between: its marks are drawn, and no sample is made)
    if (chart === 'band') continue;
    const line = seen[0].line;
    assert.ok(line && line.kind === 'mirror', `${chart}: the fluid style hands the meter the mirror's line (the plain style hands none)`);
    assert.ok(Math.abs(line.ink - inkOf(MIRROR_INK.nightFluid)) < 1e-6, `${chart}: in the fluid mirror's ink (${line.ink})`);
  }
  assert.deepEqual(tape.refusals, []);
});

test('and in the flat plane: a mirror of a mesh print\'s marks is sampled for the meter, as the fluid style has it', () => {
  const { chain, tape } = chainOnTape();
  const W = 900, H = 700, motion = { kind: 'E', X: { k: 0, br: 40, bi: 0 }, open: 0.02, step: 0.02, frameT: 1 / 60, passes: 2, taps: 12 };
  const seen = [];
  const marks = {
    ground: '#000000', edge: '#0c1211', dark: true, ribbon: 0.075, byF: [[]], colors: ['#44aaff'], selC: new Set(), selK: new Set(), n: 1,
    cones: [], mark: null, ink: '#e8e8ee', mirrorInk: null, orders: null, frames: null, markUnit: null,
    lines: [{ mirror: true, p: [0, 0], t: [1, 0], c: 0 }], segs: [], glides: [], ideal: [], lod: 0, sceneR: 0,
    onGeneratorDraw: (drawn, exposed, line) => seen.push({ drawn, exposed, line }),
  };
  assert.equal(chain.blurCanvas2D({ paintMesh: () => true, marks, W, H, dpr: 2, cx: W / 2, cy: H / 2, Rpx: 300, scaleE: 120, kind: 'E', chart: 'plane', zoom: 1, motion }), true);
  assert.equal(seen.length, 1);
  assert.ok(seen[0].drawn && seen[0].line && seen[0].line.kind === 'mirror', 'the plane\'s mirror is drawn and sampled');
  assert.deepEqual(tape.refusals, []);
});

// The ball stands in its light, and what is painted on it goes by under that: it is laid on the exposed picture, in the screen's own values, by the law that the card has at rest (QUEUE.md, item 65; until Tue 29 Dec 2026 the canvas laid a law of its own over it).
test('a painted picture that goes through the shutter on Riemann\'s sphere has the ball\'s shade from the pass that comes to the screen, and once; where nobody asks for it there is none', () => {
  const { chain, tape } = chainOnTape(), W = 900, H = 700, motion = { kind: 'E', X: { k: 0, br: 1.5, bi: 0 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 };
  chain.prepareChartShutter();
  const told = (more) => {
    const G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper' }), from = tape.lines.length;
    assert.equal(chain.blurCanvas2D({ paintMesh: () => true, W, H, dpr: 2, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 140, kind: 'E', chart: 'plane', euclidChart: 'riemann', euclidGeom: G, zoom: 1, motion, ...more }), true);
    return tape.lines.slice(from).flatMap((l) => { const at = /uniform1f\(uShade@[^,]*, ([\d.]+)\)/.exec(l); return at ? [Number(at[1])] : []; });
  };
  const lit = told({ shade: true });
  assert.ok(lit.length >= 1 && lit.at(-1) === 1 && lit.slice(0, -1).every((v) => v === 0), `with it: ${lit}`);
  assert.ok(told({}).every((v) => v === 0), 'without');
  assert.deepEqual(tape.refusals, []);
});

test('an open funnel\'s cuff is a line among them: a surface with a funnel is painted by the card as the others are, and its cuff stays', () => {
  // (his note of Mon 14 Dec 2026, 16:45, of `of` in the Clocks on the iPad, "it's quite laggy", Hub #533: until Tue 22 Dec such a surface
  // was painted on a canvas and the canvas sent up at every frame. plan-pane.js, planPlane)
  const W = 900, H = 700, motion = { kind: 'H', X: { k: 0.05, br: 0.4, bi: 0.2 }, open: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 };
  const linesOf = (funnels) => ['disc', 'klein', 'uhp', 'band'].map((chart) => {
    const { chain, tape } = chainOnTape(), seen = [];
    const marks = {
      ground: '#000000', edge: '#0c1211', dark: true, ribbon: 0.075, byF: [[]], colors: ['#11aa66'], selC: new Set(), selK: new Set(), n: 1,
      cones: [], mark: null, ink: '#e8e8ee', mirrorInk: null, orders: null, frames: null, markUnit: null, lines: [], segs: [], glides: [], ideal: [], funnels, lod: 0, sceneR: 0,
      onGeneratorDraw: (drawn) => seen.push(drawn),
    };
    assert.equal(chain.blurCanvas2D({ paintMesh: () => true, marks, W, H, dpr: 2, kind: 'H', chart, uhpAngle: 0, zoom: 1, motion }), true, chart);
    assert.deepEqual(tape.refusals, []);
    return seen[0];
  });
  assert.deepEqual(linesOf(null), [false, false, false, false], 'with no funnel nothing is drawn');
  assert.deepEqual(linesOf([{ f: 0, c: 0, orient: 1, n: [Math.cosh(0.4), 0, Math.sinh(0.4)] }]), [true, true, true, true]);
});
