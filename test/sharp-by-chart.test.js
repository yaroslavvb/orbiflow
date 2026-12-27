// The page's word for the Jets, "sharp", "soft" or "blurry", in every view of the plane. Until Sun 27 Dec 2026 the meter looked at Poincaré's disc by a rule of its own, and in every other view a flow on a coarse grid was
// enough for "blurry", and so was a middle that has fewer fine steps than its sides, which on the band is so of every picture: in a week it called 115 of his visits so whose ink stood at 1.0 to 1.7 px to a texel, in the
// log-radial disc, on the band and on the friezes. His note n-1207-142805: "sometimes it's saying it's sharp, but it's actually showing up as blurry … The measurement of blurriness may need to be updated."
// Here pictures of the plane drawn by each chart go to the meter through its own first program (DOWNSAMPLE_FS, on _glsl-card.js) and its card (meter-card.js): sharp all over, and with their middle made soft on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFidelityTracker } from '../src/fidelity.js';
import { DOWNSAMPLE_FS, besideMiddle, chartDiscMask, evenSides } from '../src/fidelity-math.js';
import { createFrameTravel } from '../src/frame-travel.js';
import { CHARTS, chartGeom, scalesAt, unproject } from '../src/chart.js';
import { RADIAL_CHARTS, resetRadialParams, startRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { foldPoint } from '../src/fluid-domain-fold.js';
import { shader } from './_glsl-card.js';
import { meterCard } from './support/meter-card.js';

const W = 3410, H = 2164, LEVEL = [4, 7, 8, 11];
const said = (even) => even && even.flatMap((x, i) => (x ? [i] : []));

test('the middle of a picture is held against the sides of the pane that its chart shows as large as it, where there are any', () => {
  for (const chart of ['band', 'uhp']) assert.deepEqual(said(evenSides(chartGeom(chart, W, H), W, H)), LEVEL, `${chart}: the four on a level with the middle, and none of its head and foot`);
  assert.deepEqual(said(evenSides(chartGeom('band', 1080, 1876), 1080, 1876)), [1, 2, 13, 14], 'on a high pane the strip stands upright, and they are the ones over and under the middle');
  for (const chart of ['log', 'disc', 'klein']) assert.equal(evenSides(chartGeom(chart, W, H), W, H), null, `${chart}: none, so all of them`);
  assert.equal(evenSides(chartGeom('band', W, H, 0, 8), W, H), null, 'zoomed in on the strip is as large all over');
  // (four by four, by how large the steps are and what share of the places has none: the middle and its level sides alike, the head and the foot three times as steep; and a frieze, with nothing over it and under it)
  const w = new Array(16).fill(1), some = new Array(16).fill(0.8), strip = Array.from({ length: 16 }, (_, i) => (i > 3 && i < 12 ? 0.02 : 0.06)), even = evenSides(chartGeom('band', W, H), W, H);
  assert.ok(Math.abs(besideMiddle(strip, w, some, w, even).ratio - 1) < 1e-9 && besideMiddle(strip, w, some, w).ratio < 0.45);
  const frieze = strip.map((_, i) => (i > 3 && i < 12 ? 0.03 : 0.001)), ink = frieze.map((f) => 8 * f), bare = frieze.map((f) => (f > 0.01 ? 0.8 : 1));
  assert.ok(Math.abs(besideMiddle(frieze, ink, bare, w).ratio - 1) < 1e-9);
  // (a side that is drawn four times as wide has steps a fourth as large, at four times as many places: in the mean over all of them it is as before)
  const soft = bare.map((x, i) => ([5, 6, 9, 10].includes(i) ? 0.2 : x)), told = besideMiddle(frieze, ink, soft, w);
  assert.ok(Math.abs(told.ratio - 0.25) < 1e-9 && Math.abs(told.sides - 0.15) < 1e-9, 'a middle a quarter as steep is told, on a frieze too');
  assert.equal(besideMiddle(frieze, ink, bare.map(() => 1), w).ratio, 1, 'and nothing where there is nothing');
});

test('a frame says those sides of the band and of the half-plane, and of no other view', () => {
  for (const [chart, zoom, want] of [['band', 1, LEVEL], ['uhp', 1, LEVEL], ['band', 8, null], ['disc', 1, null], ['log', 1, null], ['klein', 1, null]]) {
    const travel = createFrameTravel({ page: { view: {} }, meter: { fidelity: {} }, tell: {}, activeChart: () => chart, isRosette: () => false, getSkipLog: () => null });
    const f = { m: { kind: 'H' }, disc: { deep: () => null }, box: { width: W / 2, height: H / 2 }, camMotion: { discMask: null }, shown2Now: false, patZoom: zoom };
    travel.readChart(f); assert.deepEqual(said(f.evenSides), want, `${chart} at ${zoom}`);
  }
});

/**
 * What the meter's first program makes of a picture of the plane that the chart draws: streams of a like width all over the surface of ∗642 (or the flat plane, or a strip of it). Their sides are 4 px wide and more where the
 * chart shows the plane large, as the page's are, whose ink runs a little before it is drawn; and some 40 px more in the middle of the pane, where the picture is made soft on purpose.
 */
function pictureOf(chart, soft = false) {
  const m = makeModel(parseSignature('*642')), d = buildFluidDomain(m), flat = chart === 'plane' || chart === 'frieze'; startRadialParams(areaOfState(m.st), true);
  const G = flat ? null : chartGeom(chart, W, H), sh = shader(DOWNSAMPLE_FS), both = [0, 0], K = 40;
  const light = ([u, v]) => {
    let way, px;                                                            // (how far the place is from a stream's side, in the plane's units; and how many px that unit takes)
    if (flat) { if (chart === 'frieze' && Math.abs(v - 0.5) > 0.3) return [0, 0, 0, 1]; const a = (u * W) / 500, b = (v * H) / 500; way = (Math.sin(0.5 * K * a + Math.sin(0.3 * K * b)) * Math.sin(0.5 * K * b)) / (0.5 * K); px = 500; }
    else {
      const p = unproject(G, u * W, (1 - v) * H)?.p; if (!p) return [0, 0, 0, 1];
      const { q } = foldPoint(d, p); way = Math.sin(K * Math.asinh(Math.hypot(q[0], q[1])) + 2 * Math.sin(3 * Math.atan2(q[1], q[0]))) / K; scalesAt(G, p, both); px = 0.5 * (both[0] + both[1]);
    }
    const middle = soft && Math.abs(u - 0.5) < 0.25 && Math.abs(v - 0.5) < 0.25, side = Math.hypot(4, 0.004 * px, middle ? 40 : 0), l = 0.35 + 0.35 * Math.min(1, (px * Math.PI) / K / 6) * Math.tanh((way * px) / (0.5 * side));   // (streams of less than 6 px run together)
    return [l, l, l, 1];
  };
  sh.set({ uSrc: Object.assign(light, { size: [W, H] }), uTexel: [1 / W, 1 / H] });
  const px = new Uint8Array(4 * 64 * 64);
  // (every fourth place, and the three beside it like it)
  for (let y = 0; y < 64; y += 2) for (let x = 0; x < 64; x += 2) { const o = sh.run({ gl_FragCoord: [x + 0.5, y + 0.5, 0, 1] }).o.map((c) => Math.round(255 * c)); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px.set(o, 4 * (64 * (y + j) + x + i)); }
  resetRadialParams();
  return px;
}
/** The word for a picture that stands, after so many looks at it. */
function wordFor(picture, metrics, view, [w, h] = [W, H]) {
  let now = 1000; const m = createFidelityTracker({ nowFn: () => now, spatialStats: true }); assert.ok(m.attachGL(meterCard(), {}));
  for (let i = 0; i < 8; i++) {
    m.sampleMetrics({ displayFilter: 'catmull', childBlend: metrics.childActive ? 1 : 0, centerSimPpt: metrics.simPpt, canvasW: w, canvasH: h, ...metrics, ppt: metrics.worstPpt });
    now += 120; m.sampleFrame({ picture }, w, h, { t: now, dtMs: 17, aspect: w / h, deferReadback: true, maxBatchFrames: 1, moving: true, speedPx: 4, wayPx: 0, flowPx: 0, ...view }); m.pollReadback(now, { flush: true });
  }
  return m.grade();
}
const viewOf = (chart) => (chart === 'plane' || chart === 'frieze' ? {} : { isHyperbolicDisc: chart === 'disc', isUhPlane: chart === 'uhp', discMask: chartDiscMask('H', chart, chartGeom(chart, W, H).Rpx, W, H, W, null), evenSides: chart === 'band' || chart === 'uhp' ? evenSides(chartGeom(chart, W, H), W, H) : null });

test('in every view a sharp picture of the Jets is called sharp, however coarse the grid of its flow, one whose middle is soft is not, and an ink of six px to a texel is blurry', () => {
  for (const chart of [...CHARTS, ...RADIAL_CHARTS, 'plane', 'frieze']) {
    const source = chart === 'plane' || chart === 'frieze' ? 'fluid-e' : 'fluid-h', view = viewOf(chart), sharp = pictureOf(chart), softened = pictureOf(chart, true);
    for (const childActive of [true, false]) for (const simPpt of [7, 12]) {
      const at = { source, worstPpt: 1.5, simPpt, childActive }, what = `${chart}, ${childActive ? 'a window open' : 'no window'}, ${simPpt} px to a cell of the flow`;
      // (the half-plane shows its head larger than its foot, and is told soft for that by a rule of its own, uhp-top-blur)
      assert.equal(wordFor(sharp, at, view), chart === 'uhp' ? 'soft' : 'sharp', `${what}: the sharp one`);
      // (Poincaré's disc has a rule of its own for its middle since Tue 15 Dec 2026: "733 Jets" in fidelity.test.js)
      if (chart !== 'disc') assert.equal(wordFor(softened, at, view), 'blurry', `${what}: the one that is soft in its middle`);
      assert.equal(wordFor(sharp, { ...at, worstPpt: 6 }, view), 'blurry', `${what}: an ink of 6 px to a texel`);
    }
  }
});

/** A look of a given kind: the fine steps in the middle, at its level sides and over and under it, and all of the coarse ones. */
function lookOf(middle, level, ends, coarse) {
  const px = new Uint8Array(4 * 64 * 64);
  for (let i = 0; i < 4096; i++) { const x = (i % 64) >> 4, y = i >> 10, row = y === 1 || y === 2, f = row && (x === 1 || x === 2) ? middle : row ? level : ends; px.set([(x + y) & 1 ? 110 : 60, 255 * coarse, 255 * f, 128], 4 * i); }
  return px;
}
test('the views of his week that were called blurry at 1.0 to 1.7 px to a texel are not', () => {
  // (what the page told of each: the pane in device px, the px to a texel of the ink and to a cell of the flow, a window, the zoom; and the look: the middle, its level sides, its head and foot, the coarse steps)
  for (const [what, size, worstPpt, simPpt, childActive, magnified, look, view = {}, best = 'sharp'] of [
    ['3333 in the log-radial disc', [2624, 1714], 1.46, 11.68, true, 1, [0.03, 0.04, 0.04, 0.26], { discMask: [0.307, 0.47, 1, 0.5] }],
    ['2∗23 there', [2914, 1926], 1.51, 12.1, true, 1, [0.045, 0.042, 0.042, 0.26], { discMask: [0.311, 0.47, 1, 0.5] }],
    ['∗238 on the band at 9.2 times', [3160, 1926], 1.251, 17.25, true, 9.2, [0.03, 0.022, 0.022, 0.26]],
    ['2∗32 on the band', [1511, 1256], 1.32, 4.15, false, 1, [0.05, 0.05, 0.2, 0.42], { evenSides: evenSides(chartGeom('band', 1511, 1256), 1511, 1256) }],
    ['22∞ in two colours', [2854, 1926], 1.5, 9.63, false, 1, [0.036, 0.034, 0.006, 0.17]],
    ['∗22∞ at 1.6 times', [2854, 1926], 1.61, 11.02, true, 1.64, [0.03, 0.03, 0.01, 0.2]],
    ['22× at 4.3 times', [3144, 1868], 1.5, 3.43, true, 4.28, [0.014, 0.02, 0.02, 0.24]],
    ['∗2222 a hair over', [3160, 2150], 1.68, 3.84, false, 1, [0.04, 0.034, 0.034, 0.3], {}, 'soft'],
  ]) {
    const word = wordFor(lookOf(...look), { source: /∗238|2∗32|log|2∗23/.test(what) ? 'fluid-h' : 'fluid-e', worstPpt, simPpt, childActive }, { magnified, ...view }, size);
    assert.ok(word === 'sharp' || word === best, `${what}: ${word}`);
  }
});

test('a word is kept a little beyond its limit while the picture changes, and not for good once it rests within the better one\'s', () => {
  const m = createFidelityTracker(), say = (ppt, n = 1) => { for (let i = 0; i < n; i++) m.sampleMetrics({ ppt, source: 'fluid-h' }); return m.grade(); };
  // (the window comes in over the piece's own ink, and the picture stands: 3333 on the band at the laptop's size)
  assert.equal(say(2.21, 20), 'soft'); assert.equal(say(1.51, 10), 'soft'); assert.equal(say(1.51, 50), 'sharp');
  assert.equal(say(2.9), 'blurry'); assert.equal(say(2.55, 10), 'blurry'); assert.equal(say(2.55, 50), 'soft');
  // (and a zoom that stands about the limit)
  for (let i = 0; i < 200; i++) assert.equal(say(i % 20 ? 1.6 : 1.7), 'soft');
});
