import test from 'node:test';
import assert from 'node:assert/strict';

import {
  E_CHART_PROJ, E_CHART_RIEMANN, isDiscChart, chartPlanePoint, chartScreenPoint, turnPoint, chartTapPoint,
  chartTravelPx, chartMotionMoves, chartWay, zoomGrowth, WAY_FIT, WAY_PARTS,
} from '../src/e-chart-motion.js';
import { euclidChartGeom, projectEuclidInto, stepRiemannView, spinRiemannView, defaultRiemannView } from '../src/euclid-chart.js';
import { sphereDeltaOmega } from '../src/sphere-shutter.js';
import { eLog } from '../src/vendor/motion/motion-60hz.js';
import { FLOW_ECHART_FS } from '../src/chain-gl-shaders.js';

// The flat pattern's shutter on the projective chart and on Riemann's sphere (n-1214-204840, his notes of Mon 14 Dec
// 2026, 20:48 to 21:06: "the motion blur is not there"). These pin the map that FLOW_ECHART_FS runs per moment.

const close = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);
const disc = (u) => [u[0], u[1], Math.sqrt(1 - u[0] * u[0] - u[1] * u[1])];
const mul3 = (A, B) => {
  const o = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[3 * i + j] += A[3 * i + k] * B[3 * k + j];
  return o;
};
const tr3 = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const ap3 = (A, p) => [A[0] * p[0] + A[1] * p[1] + A[2] * p[2], A[3] * p[0] + A[4] * p[1] + A[5] * p[2], A[6] * p[0] + A[7] * p[1] + A[8] * p[2]];
const applyE = (E, w) => [E[0] * w[0] - E[1] * w[1] + E[2], E[1] * w[0] + E[0] * w[1] + E[3]];

// A sphere view as Play and the hand leave it: tilted, then turned by a trackball step and a spin.
const R0 = spinRiemannView(stepRiemannView(defaultRiemannView('wallpaper'), [0.1, -0.2], [0.35, 0.1]), 0.4);
const SAMPLES = [[0, 0], [0.3, -0.2], [-0.55, 0.4], [0.7, 0.62], [-0.05, -0.93], [0.81, -0.3]];

test('the two disc charts are the projective one and Riemann\'s sphere', () => {
  assert.equal(isDiscChart(E_CHART_PROJ), true);
  assert.equal(isDiscChart(E_CHART_RIEMANN), true);
  for (const id of [0, 3, 4, undefined]) assert.equal(isDiscChart(id), false);
});

test('a plane point goes where the chart itself draws it (projectEuclidInto), on both charts', () => {
  for (const chart of ['proj', 'riemann']) {
    const G = euclidChartGeom(chart, 820, 640, { zoom: 1.3, riemannView: R0 });
    const id = G.chartId, param = id === E_CHART_PROJ ? G.projR : G.stereoR, R = G.riemannView || R0;
    for (const w of [[0, 0], [0.4, -1.1], [-2.5, 0.7], [3.1, 2.2], [-0.2, 5.5]]) {
      const p = chartScreenPoint(id, w, param, R);
      const out = projectEuclidInto(G, [w[0], w[1], 1], [0, 0, 0]);
      close(G.cx + G.Rpx * p[0], out[0], 1e-6, `${chart} x of ${w}`);
      close(G.cy - G.Rpx * p[1], out[1], 1e-6, `${chart} y of ${w}`);
    }
  }
});

test('the chart\'s map from the sphere to the plane and back is the identity', () => {
  for (const id of [E_CHART_PROJ, E_CHART_RIEMANN]) {
    for (const u of SAMPLES) {
      const p = disc(u), w = chartPlanePoint(id, p, 2.1, R0);
      if (!w) continue;
      const p2 = chartScreenPoint(id, w, 2.1, R0);
      for (let k = 0; k < 3; k++) close(p2[k], p[k], 1e-9, `chart ${id} at ${u}, coordinate ${k}`);
    }
  }
});

test('the sphere\'s turn is the one sphereDeltaOmega measures between two views (Play\'s slide on Riemann\'s sphere)', () => {
  const step = 1 / 60;
  const R1 = stepRiemannView(R0, [0.2, 0.1], [0.32, 0.18]);
  const om = sphereDeltaOmega(R0, R1, step);
  assert.ok(om && om.radPerSec > 0);
  const D = mul3(R1, tr3(R0));
  for (const u of SAMPLES) {
    const p = disc(u), a = turnPoint(om, step, p), b = ap3(D, p);
    for (let k = 0; k < 3; k++) close(a[k], b[k], 1e-9, `turn of ${u}, coordinate ${k}`);
  }
});

test('on Riemann\'s sphere, what a pixel showed in the frame before is where the tap says (the sphere turned)', () => {
  const step = 1 / 60, param = 2.1;
  const R1 = stepRiemannView(R0, [-0.1, 0.25], [0.05, 0.4]);
  const om = sphereDeltaOmega(R0, R1, step);
  let seen = 0;
  for (const u of SAMPLES) {
    const before = chartPlanePoint(E_CHART_RIEMANN, disc(u), param, R0);
    const p2 = chartTapPoint(E_CHART_RIEMANN, u, step, { k: 0, br: 0, bi: 0 }, om, param, R1);
    if (!before || !p2) continue;
    const now = chartPlanePoint(E_CHART_RIEMANN, p2, param, R1);
    close(now[0], before[0], 1e-7, `plane x shown at ${u}`);
    close(now[1], before[1], 1e-7, `plane y shown at ${u}`);
    seen++;
  }
  assert.ok(seen >= 5, `${seen} points compared`);
});

test('on both charts, what a pixel showed in the frame before is where the tap says (the plane moved)', () => {
  const step = 1 / 60, a = 0.07, E = [Math.cos(a), Math.sin(a), 0.18, -0.11];
  const X = eLog(E, step);
  for (const id of [E_CHART_PROJ, E_CHART_RIEMANN]) {
    const param = id === E_CHART_PROJ ? 2.6 : 2.1;
    for (const u of SAMPLES) {
      const w0 = chartPlanePoint(id, disc(u), param, R0);
      const p2 = chartTapPoint(id, u, step, X, null, param, R0);
      if (!w0 || !p2) continue;
      const w1 = chartPlanePoint(id, p2, param, R0), want = applyE(E, w0);
      close(w1[0], want[0], 1e-7, `chart ${id}: plane x at ${u}`);
      close(w1[1], want[1], 1e-7, `chart ${id}: plane y at ${u}`);
    }
  }
});

test('two passes compose: a moment of the second taken from a moment of the first is their sum', () => {
  const X = { k: 1.3, br: 4.2, bi: -2.5 };
  const om = { wx: 0, wy: 0, wz: 0, radPerSec: 0 };
  for (const id of [E_CHART_PROJ, E_CHART_RIEMANN]) {
    for (const u of SAMPLES.slice(0, 4)) {
      const one = chartTapPoint(id, u, 0.004, X, om, 2.2, R0);
      if (!one) continue;
      const two = chartTapPoint(id, [one[0], one[1]], 0.007, X, om, 2.2, R0);
      const sum = chartTapPoint(id, u, 0.011, X, om, 2.2, R0);
      if (!two || !sum) continue;
      close(two[0], sum[0], 1e-9, `chart ${id} x`);
      close(two[1], sum[1], 1e-9, `chart ${id} y`);
    }
  }
});

test('a moment that turned a point behind Riemann\'s sphere is left out', () => {
  const om = { wx: 0, wy: 1, wz: 0, radPerSec: 1 };
  // a point near the rim on the +x side, turned a quarter turn back about the screen's y axis, faces away
  assert.equal(chartTapPoint(E_CHART_RIEMANN, [0.95, 0], Math.PI / 2, null, om, 2.1, R0), null);
  assert.ok(chartTapPoint(E_CHART_RIEMANN, [0.95, 0], 0.01, null, om, 2.1, R0));
});

test('travel: none without motion; a slide on the projective chart moves its centre most; a spin moves the rim most', () => {
  const g = { W: 800, H: 600, cx: 400, cy: 300, Rpx: 282, param: 2.6, R: R0 };
  assert.equal(chartTravelPx(E_CHART_PROJ, { k: 0, br: 0, bi: 0 }, null, 1 / 60, g), 0);
  assert.equal(chartMotionMoves(E_CHART_PROJ, { k: 0, br: 0, bi: 0 }, { radPerSec: 3 }), false);
  assert.equal(chartMotionMoves(E_CHART_RIEMANN, { k: 0, br: 0, bi: 0 }, { wx: 0, wy: 0, wz: 3, radPerSec: 3 }), true);
  const open = 1 / 60, br = 3;
  const slide = chartTravelPx(E_CHART_PROJ, { k: 0, br, bi: 0 }, null, open, g);
  const atCentre = Math.hypot(...chartTapPoint(E_CHART_PROJ, [0, 0], open, { k: 0, br, bi: 0 }, null, 2.6).slice(0, 2)) * g.Rpx;
  close(slide, atCentre, 1e-9, 'the slide is longest at the centre');
  close(atCentre, br * open * g.Rpx / g.param, 0.02 * atCentre, 'near the gnomonic scale at the centre');
  const rate = 2.5, spin = chartTravelPx(E_CHART_RIEMANN, null, { wx: 0, wy: 0, wz: rate, radPerSec: rate }, open, { ...g, param: 2.1 });
  close(spin, 2 * Math.sin(rate * open / 2) * 0.97 * g.Rpx, 1e-6, 'a spin about the eye moves the probes at 0.97 of the radius');
  assert.equal(chartTravelPx(3, { k: 0, br: 4, bi: 0 }, null, open, g), 0);
});

// What the card is given of that map: five matrices, and a polynomial through the five places they make of a pixel
// (chain-gl-shaders.js, wayTo). The same sums here, in numbers of four bytes as the card has them.
const f32 = Math.fround;
function wayOf(id, W, u, G = new Float32Array(WAY_PARTS), pivot = [0, 0]) {
  const p = [f32(u[0]), f32(u[1]), f32(Math.sqrt(1 - f32(u[0]) ** 2 - f32(u[1]) ** 2))];
  const places = Array.from({ length: WAY_PARTS }, (_, i) => {
    const d = [0, 1, 2, 3].map((r) => [...p, 1].reduce((a, v, c) => f32(a + f32(W[16 * i + 4 * c + r] * v)), 0));
    const ball = id === E_CHART_RIEMANN, q = p.reduce((a, v, k) => f32(a + f32(d[k] * f32(2 * v + d[k]))), 0), n = f32(ball ? 1 + d[3] : Math.sqrt(f32(1 + q)));
    const e = p.map((v, k) => f32(f32(d[k] - f32(v * (ball ? d[3] : f32(q / f32(1 + n))))) / n));
    return e.map((v, k) => (k < 2 ? f32(v + f32(f32(f32(p[k] + v) - f32(pivot[k])) * G[i])) : v));
  });
  const A = WAY_FIT.map((_, k) => [0, 1, 2].map((c) => places.reduce((a, e, i) => f32(a + f32(Number(WAY_FIT[i][k].toFixed(6)) * e[c])), 0)));
  return (s) => A.reduceRight((e, a) => a.map((v, c) => f32(v + f32(s * e[c]))), [0, 0, 0]).map((v, c) => v + p[c]);
}

test('the way that the card is given goes where the tap says, on both charts: within a fiftieth of a pixel, a hundred times in too', () => {
  const open = 1 / 60, param = 2.1, none = { k: 0, br: 0, bi: 0 };
  // (px a picture: the sphere's turn, the plane's slide; the plane's turn, radians; the logarithm of the zoom)
  for (const [what, Rpx, turn, slide, spin, zoom] of [
    ['a drag', 726, 26, 0, 0, 0], ['a fast one', 726, 200, 0, 0, 0], ['Play that slides the plane', 726, 0, 90, 0, 0], ['Play that turns it', 726, 0, 0, 0.3, 0],
    ['all of it at once', 726, 40, 30, 0.1, 0.05], ['a drag a hundred times in', 72600, 60, 0, 0, 0], ['a slide and a zoom there', 72600, 0, 60, 0, 0.0005],
  ]) {
    const rate = turn / Rpx / open, om = { wx: 0.6 * rate, wy: -0.7 * rate, wz: Math.sqrt(0.15) * rate, radPerSec: rate };
    const X = slide || spin ? { k: spin / open / 2, br: (0.8 * slide * param) / Rpx / open, bi: (0.6 * slide * param) / Rpx / open } : none;
    for (const id of [E_CHART_PROJ, E_CHART_RIEMANN]) {
      if (id === E_CHART_PROJ && !(slide || spin)) continue;
      const W = chartWay(id, X, id === E_CHART_RIEMANN ? om : null, param, R0, 0.1 * open, 1.4 * open), G = zoomGrowth(0.1 * zoom, 1.4 * zoom), pivot = zoom ? [0.31, -0.42] : [0, 0];
      let seen = 0;
      for (const u of SAMPLES) for (const s of [0, 0.13, 0.5, 0.97]) {
        const at = wayOf(id, W, u, G, pivot)(s), part = 0.1 + 1.3 * s, want = chartTapPoint(id, [f32(u[0]), f32(u[1])], part * open, X, om, param, R0), zs = Math.exp(part * zoom);
        if (!want) { assert.ok(at[2] < 1e-3, `${what}, chart ${id} at ${u}: behind the sphere there and not here`); continue; }
        const off = Math.hypot(...[0, 1].map((k) => at[k] - pivot[k] - zs * (want[k] - pivot[k]))) * Rpx;
        assert.ok(off < 0.02, `${what}, chart ${id} at ${u}, ${s} of the way: ${off.toFixed(4)} px off`);
        assert.ok(at[2] > 0 && Math.abs(at[2] - want[2]) < 1e-4, `${what}, chart ${id} at ${u}: as near the eye, ${at[2]} and ${want[2]}`);
        seen++;
      }
      assert.ok(seen >= 16, `${what}, chart ${id}: ${seen} places compared`);
    }
  }
});

test('the shutter asks nothing of a pixel whose whole way is on the picture, and has no sine and no logarithm of its own', () => {
  const main = FLOW_ECHART_FS.slice(FLOW_ECHART_FS.indexOf('void main()'));
  assert.equal((main.match(/wayTo\(uWay\[\d\], uGrown\[\d\], p, riem\)/g) || []).length, WAY_PARTS);
  assert.doesNotMatch(FLOW_ECHART_FS, /\b(sin|cos|log|atan)\(/);
  const quick = main.slice(main.indexOf('if (reach.z < p.z'), main.indexOf('} else {'));
  assert.match(quick, /acc \+= sampleLin\(b0 \+ s \* \(b1 \+ s \* \(b2 \+ s \* \(b3 \+ s \* b4\)\)\)\);/);
  assert.doesNotMatch(quick, /exp\(|copyOf|continue/);
});
