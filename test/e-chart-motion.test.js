import test from 'node:test';
import assert from 'node:assert/strict';

import { E_CHART_PROJ, E_CHART_RIEMANN, isDiscChart, echartOf, chartTapPoint, chartTravelPx, chartMotionMoves, chartWay, chartSlides, zoomGrowth, WAY_PARTS } from '../src/e-chart-motion.js';
import { packNear, fromAnchor, placeAt } from '../src/ball-near.js';
import { euclidChartGeom, unprojectEuclid, stepRiemannView, spinRiemannView, defaultRiemannView } from '../src/euclid-chart.js';
import { sphereDeltaOmega } from '../src/sphere-shutter.js';
import { eLog } from '../src/vendor/motion/motion-60hz.js';
import { FLOW_ECHART_FS } from '../src/chain-gl-shaders.js';
import { shader } from './_glsl-card.js';

// The flat pattern's shutter on the projective chart and on Riemann's sphere (n-1214-204840, his notes of Mon 14 Dec
// 2026, 20:48 to 21:06: "the motion blur is not there"). These pin the map that FLOW_ECHART_FS runs per moment.

const close = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);
const applyE = (E, w) => [E[0] * w[0] - E[1] * w[1] + E[2], E[1] * w[0] + E[0] * w[1] + E[3]];

// A sphere view as Play and the hand leave it: tilted, then turned by a trackball step and a spin.
const R0 = spinRiemannView(stepRiemannView(defaultRiemannView('wallpaper'), [0.1, -0.2], [0.35, 0.1]), 0.4);
const SAMPLES = [[0, 0], [0.3, -0.2], [-0.55, 0.4], [0.7, 0.62], [-0.05, -0.93], [0.81, -0.3]], BOTH = [E_CHART_PROJ, E_CHART_RIEMANN], step = 1 / 60;
const geomOf = (id, R = R0, more = {}) => euclidChartGeom(id === E_CHART_PROJ ? 'proj' : 'riemann', 820, 640, { zoom: 1.3, riemannView: R, ...more });
/** The samples as pixels of that picture; and what the chart shows of the plane at one, by the chart itself (euclid-chart.js). */
const pixelsOf = (G) => SAMPLES.map(([u, v]) => [G.cx + u * G.Rpx, G.cy - v * G.Rpx]), shows = (G, x, y) => unprojectEuclid(G, x, y)?.z;

test('the two disc charts are the projective one and Riemann\'s sphere, and the shutter is told of each by its own geometry', () => {
  assert.equal(isDiscChart(E_CHART_PROJ), true);
  assert.equal(isDiscChart(E_CHART_RIEMANN), true);
  for (const id of [0, 3, 4, undefined]) assert.equal(isDiscChart(id), false);
  assert.equal(echartOf(euclidChartGeom('plane', 820, 640), 1), null);
  assert.deepEqual(BOTH.map((id) => { const e = echartOf(geomOf(id), 1); return [e.id, !!e.near]; }), [[1, false], [2, true]]);
});

test('on Riemann\'s sphere, what a pixel showed in the frame before is where the tap says (the sphere turned, as sphereDeltaOmega measures it between two views)', () => {
  const R1 = stepRiemannView(R0, [-0.1, 0.25], [0.05, 0.4]), om = sphereDeltaOmega(R0, R1, step), was = geomOf(E_CHART_RIEMANN), now = geomOf(E_CHART_RIEMANN, R1);
  assert.ok(om && om.radPerSec > 0);
  let seen = 0;
  for (const [x, y] of pixelsOf(now)) {
    const before = shows(was, x, y), to = chartTapPoint(echartOf(now, 1), x, y, step, { k: 0, br: 0, bi: 0 }, om);
    if (!before || !to) continue;
    const here = shows(now, to.x, to.y);
    close(here[0], before[0], 1e-7, `plane x shown at ${x}`);
    close(here[1], before[1], 1e-7, `plane y shown at ${y}`);
    seen++;
  }
  assert.ok(seen >= 5, `${seen} points compared`);
});

test('on both charts, what a pixel showed in the frame before is where the tap says (the plane moved)', () => {
  const a = 0.07, E = [Math.cos(a), Math.sin(a), 0.18, -0.11], X = eLog(E, step);
  for (const id of BOTH) {
    const G = geomOf(id);
    for (const [x, y] of pixelsOf(G)) {
      const w0 = shows(G, x, y), to = chartTapPoint(echartOf(G, 1), x, y, step, X, null);
      if (!w0 || !to) continue;
      const w1 = shows(G, to.x, to.y), want = applyE(E, w0);
      close(w1[0], want[0], 1e-6, `chart ${id}: plane x at ${x}`);
      close(w1[1], want[1], 1e-6, `chart ${id}: plane y at ${y}`);
    }
  }
});

test('two passes compose: a moment of the second taken from a moment of the first is their sum', () => {
  const X = { k: 1.3, br: 4.2, bi: -2.5 };
  for (const id of BOTH) {
    const e = echartOf(geomOf(id), 1);
    for (const [x, y] of pixelsOf(e).slice(0, 4)) {
      const one = chartTapPoint(e, x, y, 0.004, X, null), two = one && chartTapPoint(e, one.x, one.y, 0.007, X, null), sum = chartTapPoint(e, x, y, 0.011, X, null);
      if (!two || !sum) continue;
      close(two.x, sum.x, 1e-6, `chart ${id} x`);
      close(two.y, sum.y, 1e-6, `chart ${id} y`);
    }
  }
});

test('a moment that turned a point behind Riemann\'s sphere is left out', () => {
  const om = { wx: 0, wy: 1, wz: 0, radPerSec: 1 }, e = echartOf(geomOf(E_CHART_RIEMANN), 1), x = e.cx + 0.95 * e.Rpx;
  // a point near the rim on the +x side, turned a quarter turn back about the screen's y axis, faces away
  assert.equal(chartTapPoint(e, x, e.cy, Math.PI / 2, null, om), null);
  assert.ok(chartTapPoint(e, x, e.cy, 0.01, null, om));
});

test('travel: none without motion; a slide on the projective chart moves its centre most; a spin moves the rim most; and far in it has its digits', () => {
  const disc = echartOf(euclidChartGeom('proj', 800, 600, {}), 1), ball = echartOf(euclidChartGeom('riemann', 800, 600, { riemannView: R0 }), 1);
  assert.equal(chartTravelPx(disc, { k: 0, br: 0, bi: 0 }, null, step), 0);
  assert.equal(chartMotionMoves(disc, { k: 0, br: 0, bi: 0 }, { radPerSec: 3 }), false);
  assert.equal(chartMotionMoves(ball, { k: 0, br: 0, bi: 0 }, { wx: 0, wy: 0, wz: 3, radPerSec: 3 }), true);
  const br = 3, slide = chartTravelPx(disc, { k: 0, br, bi: 0 }, null, step), at = chartTapPoint(disc, 400, 300, step, { k: 0, br, bi: 0 }, null), atCentre = Math.hypot(at.x - 400, at.y - 300);
  close(slide, atCentre, 1e-9, 'the slide is longest at the centre');
  close(atCentre, br * step * disc.Rpx / disc.param, 0.02 * atCentre, 'near the gnomonic scale at the centre');
  const rate = 2.5, spin = chartTravelPx(ball, null, { wx: 0, wy: 0, wz: rate, radPerSec: rate }, step);
  close(spin, 2 * Math.sin(rate * step / 2) * 0.97 * ball.Rpx, 1e-6, 'a spin about the eye moves the probes at 0.97 of the radius');
  assert.equal(chartTravelPx(echartOf(euclidChartGeom('ring', 800, 600, { subtype: 'frieze' }), 1), { k: 0, br: 4, bi: 0 }, null, step), 0);
  for (const zoom of [1e4, 1e8, 1e10]) {
    const e = echartOf(euclidChartGeom('riemann', 800, 600, { riemannView: R0, zoom }), 1), w = 24 / e.Rpx / step, far = chartTravelPx(e, null, { wx: 0, wy: w, wz: 0, radPerSec: w }, step);
    close(far, 24, 0.01, `a drag of 24 px at ${zoom}`);
  }
});

// What the card makes of it, by the program's own words: where a pixel reads the sharp picture at each moment of an exposure.
/** The program told of a motion over a picture on that chart. dpr 1. */
function told(e, { X = null, om = null, zoom = 0, pivot = [0, 0], taps = 12, src }) {
  const { W, H, near, cx, cy, Rpx } = e, sh = shader(FLOW_ECHART_FS), way = chartWay(e, X, om, 0, step), slides = chartSlides(e, X, 0, step), fours = (a, n) => Array.from({ length: n }, (_, i) => Array.from(a.slice(4 * i, 4 * i + 4))), about = [cx + pivot[0] * Rpx, cy - pivot[1] * Rpx];
  sh.set({ ...(near ? packNear(near) : {}), uSrc: src, uSrcFlipY: 0, uSrcLinear: 1, uDstLinear: 1, uCssSize: [W, H], uDstInv: [1 / W, 1 / H], uTaps: taps, uJit: [0, 0], uTapPhase: 0.5, uDpr: 1, uParam: e.param || 0,
    uRect: near ? [near.at[0], H - near.at[1], 1, 2] : [cx, H - cy, Rpx, 1], uZoomPivot: near ? fromAnchor(near, ...about) : pivot, uGround: [2 * cx <= W ? 1 - 1 / W : 1 / W, 2 * cy >= H ? 1 - 1 / H : 1 / H],
    uZoomSpan: [0, zoom / taps], uGrown: Array.from(zoomGrowth(0, zoom)), uGrownAll: Math.expm1(zoom), uWay: Array.from({ length: WAY_PARTS }, (_, i) => fours(way.slice(16 * i, 16 * i + 16), 4)), uSlides: slides ? 1 : 0, uSlid: slides ? fours(slides, WAY_PARTS) : fours(new Float32Array(20), WAY_PARTS) });
  return sh;
}

test('the way that the card takes goes where the tap says, on both charts: within a fiftieth of a pixel, a hundred times in too', () => {
  // (px a picture: the sphere's turn, the plane's slide; the plane's turn, radians; the logarithm of the zoom)
  for (const [what, z, turn, slide, spin, zoom] of [
    ['a drag', 1.3, 26, 0, 0, 0], ['a fast one', 1.3, 200, 0, 0, 0], ['Play that slides the plane', 1.3, 0, 90, 0, 0], ['Play that turns it', 1.3, 0, 0, 0.3, 0],
    ['all of it at once', 1.3, 40, 30, 0.1, 0.05], ['a drag a hundred times in', 130, 60, 0, 0, 0], ['a slide and a zoom there', 130, 0, 60, 0, 0.0005],
  ]) for (const id of BOTH) {
    if (id === E_CHART_PROJ && !(slide || spin)) continue;
    const G = geomOf(id, R0, { zoom: z }), e = echartOf(G, 1), { Rpx, W, H } = e, param = id === E_CHART_PROJ ? G.projR : G.stereoR, rate = turn / Rpx / step, om = { wx: 0.6 * rate, wy: -0.7 * rate, wz: Math.sqrt(0.15) * rate, radPerSec: rate };
    const X = slide || spin ? { k: spin / step / 2, br: (0.8 * slide * param) / Rpx / step, bi: (0.6 * slide * param) / Rpx / step } : null, pivot = zoom ? [0.31, -0.42] : [0, 0], n = 12;
    let at = [], seen = 0;
    const sh = told(e, { X, om, zoom, pivot, taps: n, src: (uv) => { at.push([uv[0] * W, (1 - uv[1]) * H]); return [0.5, 0.5, 0.5, 1]; } }), P = [e.cx + pivot[0] * Rpx, e.cy - pivot[1] * Rpx];
    for (const [fx, fy] of [[0.5, 0.5], [0.62, 0.41], [0.35, 0.66], [0.2, 0.3], [0.71, 0.77]]) {
      const x = Math.floor(fx * W) + 0.5, y = Math.floor(fy * H) + 0.5;
      at = []; sh.run({ gl_FragCoord: [x, H - y, 0, 1] });
      if (at.length < n) continue;                                             // (a moment behind the ball is left out)
      at.slice(-n).forEach((got, j) => {
        const s = (j + 0.5) / n, to = chartTapPoint(e, x, y, s * step, X, om); if (!to) return;
        const g = Math.exp(s * zoom), want = [P[0] + (to.x - P[0]) * g, P[1] + (to.y - P[1]) * g];
        if (want[0] < 1 || want[1] < 1 || want[0] > W - 1 || want[1] > H - 1) return;
        const off = Math.hypot(got[0] - want[0], got[1] - want[1]); seen++;
        assert.ok(off < 0.02, `${what}, chart ${id} at ${x}, ${y}, ${s} of the way: ${off.toFixed(4)} px off`);
      });
    }
    assert.ok(seen >= 24, `${what}, chart ${id}: ${seen} places compared`);
  }
});

test('the shutter asks nothing of a pixel whose whole way is on the picture, and has no sine and no logarithm of its own', () => {
  const main = FLOW_ECHART_FS.slice(FLOW_ECHART_FS.indexOf('void main()'));
  assert.equal((FLOW_ECHART_FS.match(/wayTo\(uWay\[\d\], uSlid\[\d\], uGrown\[\d\], p, at\)/g) || []).length, WAY_PARTS);
  assert.match(main, /if \(inside <= 0\.0\) \{\s*o = encodeOut\(pastEdge\(u, uv0, ph\)\);[^}]*\}\s*return;/, 'a place past the edge has a way of its own, and the others know nothing of it');
  assert.doesNotMatch(FLOW_ECHART_FS, /\b(sin|cos|log|atan)\(/);
  const quick = main.slice(main.indexOf('if (reach.z < tall'), main.indexOf('} else {'));
  assert.match(quick, /acc \+= sampleLin\(b0 \+ s \* \(b1 \+ s \* \(b2 \+ s \* \(b3 \+ s \* b4\)\)\)\);/);
  assert.doesNotMatch(quick, /exp\(|copyOf|continue|ball/);
});

// The program itself, on a picture made up for it: what it leaves of a pixel, once the exposure is `turn` radians about the middle of the ball and a zoom of `zoom` (a logarithm) about `pivot`, in radii.
const PANE = { W: 640, H: 480, cx: 300, cyUp: 250, Rpx: 180 }, FACING = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function exposed(lit, { turn = 0, zoom = 0, pivot = [0, 0], taps = 24, clear = false, lattice = null, past = 0, id = E_CHART_RIEMANN }) {
  const { W, H, cx, cyUp, Rpx } = PANE, ball = id === E_CHART_RIEMANN, e = echartOf({ chartId: id, W, H, cx, cy: H - cyUp, Rpx, riemannView: FACING, stereoR: 2.1, projR: 2.6 }, 1, past), rate = turn / step;
  // (the ball turns about its middle, and on the projective disc the plane does)
  const sh = told(e, { om: ball && turn ? { wx: 0, wy: 0, wz: rate, radPerSec: Math.abs(rate) } : null, X: ball || !turn ? null : { k: 0.5 * rate }, zoom, pivot, taps, src: (uv) => lit(uv[0] * W - cx, uv[1] * H - cyUp) });
  const mid = ball ? placeAt(e.near, W / 2, H / 2).w : [(2.6 * (W / 2 - cx)) / Rpx, (2.6 * (H / 2 - cyUp)) / Rpx];
  sh.set({ uPast: past, uLatE: lattice ? [1, 0, 0, 1] : [0, 0, 0, 0], uLatInv: lattice ? [1, 0, 0, 1] : [0, 0, 0, 0], uLatMode: lattice ? [2, ...mid, 0] : [0, 0, 0, 0], uSrcTransparent: clear ? 1 : 0, uShade: 0 });
  return (x, y) => sh.run({ gl_FragCoord: [cx + x, cyUp + y, 0, 1] }).o;
}

// (what he drew goes through this shutter since Sat 26 Dec 2026. A line that comes to the ball's edge is a bead over it, of half its width, and the beads stood sharp round a picture that turned)
for (const id of BOTH) test(`what goes over the edge of the ${id === E_CHART_RIEMANN ? 'ball' : 'projective disc'} goes round with it, and farther out the picture is as it was`, () => {
  const { Rpx } = PANE, turn = 0.2, taps = 24;
  // a picture of one spoke in sixteen, out to 9 px past the edge, on a ground of 0.1
  const at = (a, r) => (r < Rpx + 9 && Math.cos(16 * a) > 0.4 ? 0.9 : 0.1), lit = (x, y) => { const v = at(Math.atan2(y, x), Math.hypot(x, y)); return [v, v, v, 1]; };
  for (const lattice of [null, true]) {
    const got = exposed(lit, { turn, taps, lattice, past: 9, id }); let worst = 0, sharp = 0, n = 0;
    for (let i = 0; i < 90; i++) for (const r of [Rpx + 1.5, Rpx + 6]) {
      const a = (2 * Math.PI * i) / 90 + 0.01, is = got(r * Math.cos(a), r * Math.sin(a))[0];
      let mean = 0; for (let j = 0; j < taps; j++) mean += at(a + (turn * (j + 0.5)) / taps, r) / taps;
      worst = Math.max(worst, Math.abs(is - mean)); sharp = Math.max(sharp, Math.abs(at(a, r) - mean)); n++;
    }
    assert.ok(worst < 0.09 && sharp > 0.4, `${n} places past the edge: ${worst} off the mean of their way, and the sharp ink ${sharp}`);
    assert.deepEqual(got(Rpx + 40, 0).map((v) => +v.toFixed(4)), [0.1, 0.1, 0.1, 1]);
  }
  // (and no farther than the ink stands there: the pattern that goes in from the edge would be laid past it, 24 px wide, round the projective disc of *532 as it was dragged)
  const far = exposed(lit, { turn, taps, past: 4, id }); let round = 0;
  for (let i = 0; i < 90; i++) { const a = (2 * Math.PI * i) / 90 + 0.01, x = (Rpx + 6) * Math.cos(a), y = (Rpx + 6) * Math.sin(a); round = Math.max(round, Math.abs(far(x, y)[0] - lit(x, y)[0])); }
  assert.ok(round < 1e-6, `past the ink the picture is as it was: ${round}`);
  // (and marks alone, which are cut off at the edge, leave nothing past it)
  const marks = exposed((x, y) => (Math.hypot(x, y) < Rpx && Math.cos(16 * Math.atan2(y, x)) > 0.4 ? [0.9, 0.9, 0.9, 1] : [0, 0, 0, 0]), { turn, clear: true, id });
  for (let i = 0; i < 12; i++) assert.deepEqual(marks((Rpx + 4) * Math.cos(i / 2), (Rpx + 4) * Math.sin(i / 2)), [0, 0, 0, 0]);
});

// (toward the edge a picture was the brighter the faster it was zoomed: the moments before the edge had come so far were left out, and they are of the ground. Found Sat 26 Dec 2026, on *4. as he drew on it, at 14 % a picture)
for (const id of BOTH) test(`a zoom moves the edge of the ${id === E_CHART_RIEMANN ? 'ball' : 'projective disc'}, and the edge is exposed with it, in and out, over a ground and over none`, () => {
  const { Rpx } = PANE, taps = 24, ink = (x, y) => 0.3 + 0.25 * Math.sin(x / 9) + 0.25 * Math.cos(y / 7);
  for (const [name, ground] of [['a ground', [0.1, 0.1, 0.1, 1]], ['none', [0, 0, 0, 0]]]) for (const zoom of [0.14, -0.14, 0.03]) for (const pivot of [[0, 0], [0.5, -0.3], [150, 40]]) {
    const by = Math.hypot(...pivot) > 10 ? zoom / 150 : zoom, lit = (x, y) => (Math.hypot(x, y) < Rpx ? [ink(x, y), ink(x, y), ink(x, y), 1] : ground), got = exposed(lit, { zoom: by, pivot, taps, id }), what = `${name}, ${by} about ${pivot}`;
    let worst = 0, sharp = 0, n = 0;
    for (let i = 0; i < 40; i++) for (const r of [0.4, 0.8, 0.9, 0.96, 1.04, 1.1, 1.2]) {
      const a = 0.157 * i, x = r * Rpx * Math.cos(a), y = r * Rpx * Math.sin(a), is = got(x, y), mean = [0, 0, 0, 0], px = pivot.map((v) => v * Rpx);
      for (let j = 0; j < taps; j++) { const g = Math.exp((by * (j + 0.5)) / taps); lit(px[0] + (x - px[0]) * g, px[1] + (y - px[1]) * g).forEach((v, k) => { mean[k] += v / taps; }); }
      worst = Math.max(worst, ...is.map((v, k) => Math.abs(v - mean[k]))); sharp = Math.max(sharp, ...lit(x, y).map((v, k) => Math.abs(v - mean[k]))); n++;
    }
    // (a moment that stands within a hair of the edge may be taken to be on the other side of it)
    assert.ok(worst < 1.6 / taps && sharp > Math.min(0.25, 3 * Math.abs(zoom)), `${what}: ${n} places, ${worst} off the mean of their way, and the sharp picture ${sharp}`);
  }
});
