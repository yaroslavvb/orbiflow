// The ball turned on one of its sheets, Peirce's square, Lee's triangle or Mercator's strip, as the shutter of the prints with a canvas of their own has
// it (src/clocks-shutter-gl.js): the Clocks, the Scrolls and what he drew. Until Sat 26 Dec 2026 they stood there as sharp as at rest under two fingers
// that turned it, because nobody had told that shutter where a point of the ball goes on a sheet. His question of that day, 13:41: "I thought there was a
// shared way of doing motion blur, or why do I keep finding new cases?"
import test from 'node:test';
import assert from 'node:assert/strict';
import { PEIRCE_GLSL, PEIRCE_LUT_GLSL, SHEET_AT_GLSL, SHEET_FROM_GLSL, SPHERE_CHARTS, SPHERE_CHART_IDS, isSheetChart, sheetOf, sheetNear, sphereChartGeom } from '../src/sphere-chart.js';
import { SHEET_FRAG, globeExposure } from '../src/clocks-shutter-gl.js';
import { exposureShare } from '../src/exposure.js';
import { shader } from './_glsl-card.js';

const SHEETS = SPHERE_CHARTS.filter(isSheetChart);
let seed = 20261226;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const onBall = () => { const z = 2 * rnd() - 1, a = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
const unit = (p) => { const l = Math.hypot(...p); return p.map((x) => x / l); };
const words = shader(`#version 300 es\nprecision highp float;\nout vec4 o;\n${PEIRCE_GLSL}${PEIRCE_LUT_GLSL}${SHEET_AT_GLSL}${SHEET_FROM_GLSL}void main() { o = vec4(1.0); }`);

test('the card\'s way from the ball to a sheet is the page\'s own, on every sheet and up to its knots', () => {
  for (const c of SHEETS) {
    const id = SPHERE_CHART_IDS[c], T = sheetOf(c);
    let worst = 0, at = null;
    const ask = (p) => {
      const Z = words.call('sheetFrom', id, p), to = sheetNear(c, Z, p), off = Math.hypot(Z[0] - to[0], Z[1] - to[1]) / Math.max(1, T.scaleAt(p, 1e-12));
      if (off > worst) { worst = off; at = p; }
    };
    for (let i = 0; i < 4000; i++) ask(onBall());
    // (by the knots, where a turn goes the farthest on the sheet, and on the lines where the words go over from one row to another)
    for (const k of T.knots) for (const d of [0.3, 0.03, 0.003]) for (let i = 0; i < 40; i++) ask(unit(onBall().map((x, j) => k[j] + d * x)));
    for (const p of [[0, 0, 1], [0, 0, -1], [1, 1, 0], [-1, 1, 0], [1, 0, 1], [0, -1, 1], [1, 1, 1], [-1, -1, -1], [1e-6, 1, 0], [0.3, 0.3, -1]]) ask(unit(p));
    // (on the ball, and so in px over the px that the sheet has to a radian there. A float has 1e-7)
    assert.ok(worst < 3e-6, `${c}: ${worst} of a radian at ${at}`);
  }
});

test('and of all the places of a point it takes the one nearest to where the picture asks', () => {
  for (const c of SHEETS) {
    const id = SPHERE_CHART_IDS[c];
    for (let i = 0; i < 1500; i++) {
      const p = onBall(), to = [(rnd() - 0.5) * 24, c === 'mercator' ? (rnd() - 0.5) * 6 : (rnd() - 0.5) * 24], Z = words.call('sheetNear', id, words.call('sheetFrom', id, p), to), best = sheetNear(c, to, p);
      const back = sheetOf(c).toBall(...Z), far = (a) => Math.hypot(a[0] - to[0], a[1] - to[1]);
      assert.ok(Math.hypot(...back.map((x, k) => x - p[k])) < 2e-5, `${c}: ${Z} is no place of ${p}`);
      // (Lee's lattice is looked up by its rows, so that far from the point asked for a place may be the second nearest)
      assert.ok(far(Z) < far(best) + (c === 'lee' ? 1.3 : 1e-4), `${c}: ${Z} for ${best}, asked near ${to}`);
      if (far(best) < 2) assert.ok(far(Z) < far(best) + 1e-4, `${c}: near by it is the nearest, ${Z} for ${best}`);
    }
  }
});

// ---- the program itself, on a picture made up for it

const W = 900, H = 640, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const turnedBy = (p, k, a) => { const c = Math.cos(a), s = Math.sin(a), x = cross(k, p), d = dot(k, p) * (1 - c); return p.map((v, i) => v * c + x[i] * s + k[i] * d); };
/** Light on the ball: three waves, as fine as a scroll's band is wide. */
const lightAt = (p) => [0.5 + 0.4 * Math.sin(17 * p[0] + 6 * p[1]), 0.5 + 0.4 * Math.sin(19 * p[1] - 5 * p[2]), 0.5 + 0.4 * Math.sin(15 * p[2] + 9 * p[0])];
const stored = (l) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);

/** A step of the picture: { chart, axis, angle, slide (css px), grown }, with its soft end. The exact light of a pixel under it, and the program's, in one pass and in two. */
function stepOf({ chart, axis = [0, 0, 1], angle = 0, slide = [0, 0], grown = 0, soft = 0, pan = [0.4, -0.3], taps = 96 }) {
  const G = sphereChartGeom(chart, W, H, pan, 1), T = sheetOf(chart), len = 1 + soft, k = unit(axis), share = (u) => (grown ? Math.expm1(grown * u) / Math.expm1(grown) : u);
  const inPlane = (x, y) => [(x - G.cx) / G.S, (G.cy - y) / G.S], onIt = (x, y) => T.toBall((x - G.cx) / G.S - pan[0], (G.cy - y) / G.S - pan[1]);
  const picture = (uv) => [...lightAt(onIt(uv[0] * W, uv[1] * H)), 1];
  /** Where on the ball the pixel's pattern of `u` steps ago stands now. */
  const from = (x, y, u) => { const [a, b] = inPlane(x, y), g = Math.exp(grown * u), s = share(u); return turnedBy(T.toBall(a * g + (slide[0] * s) / G.S - pan[0], b * g - (slide[1] * s) / G.S - pan[1]), k, angle * u); };
  const exact = (x, y) => { const n = 480, sum = [0, 0, 0]; for (let i = 0; i < n; i++) { const w = exposureShare((len * (i + 1)) / n, soft) - exposureShare((len * i) / n, soft), l = lightAt(from(x, y, (len * (i + 0.5)) / n)); for (let c = 0; c < 3; c++) sum[c] += w * l[c]; } return sum.map(stored); };
  const program = (part, more) => { const sh = shader(SHEET_FRAG); sh.set({ uChart: G.chartId, uPan: pan, uSize: [W, H], uGeom: [G.cx, G.cy, G.S], uAxis: k, uAngle: angle * part, uGrown: grown * part, uSlide: slide.map((v) => v * share(part)), uSharp: picture, uDstInv: [1 / W, 1 / H], ...more }); return sh; };
  const whole = program(len, { uPass: 0, uSoft: soft, uTaps: taps, uTex: picture }), { groups, inner } = globeExposure(taps, soft);
  const brief = program(len / groups, { uPass: 1, uSoft: 0, uTaps: inner, uTex: picture });
  // (a short exposure is asked for where the second pass reads it. Row nought is the top of the picture)
  const both = program(len, { uPass: 2, uSoft: soft, uTaps: groups, uTex: (uv) => brief.run({ gl_FragCoord: [uv[0] * W, uv[1] * H, 0, 1] }).o });
  const at = (sh) => (x, y) => sh.run({ gl_FragCoord: [x, H - y, 0, 1] }).o.slice(0, 3);
  /** Has the picture all that this pixel wants of it? (Past the edge it has nothing: a strip there is its last pixels, as in every shutter of a finished picture.) */
  const holds = (x, y) => [0, 0.5, 1, len].every((u) => { const p = from(x, y, u), q = inPlane(x, y), Z = sheetNear(chart, [q[0] - pan[0], q[1] - pan[1]], p), X = G.cx + G.S * (Z[0] + pan[0]), Y = G.cy - G.S * (Z[1] + pan[1]); return X > 1 && Y > 1 && X < W - 1 && Y < H - 1; });
  return { G, exact, once: at(whole), twice: at(both), sharp: (x, y) => lightAt(onIt(x, y)).map(stored), holds, from };
}
const off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

test('a ball turned on its sheet is the mean, as light, of the pictures on its way, by two fingers and with a slide and a zoom beside them, in one pass and in two', () => {
  const steps = [{ angle: 0.12 }, { angle: 0.12, soft: 1 }, { axis: [0.4, 1, -0.3], angle: -0.2, soft: 0.4 }, { angle: 0.09, slide: [14, -9], soft: 1 }, { axis: [1, 0.2, 0.6], angle: 0.1, grown: 0.04, slide: [-12, 6] }];
  for (const chart of SHEETS) for (const step of steps) {
    const S = stepOf({ chart, ...step }), what = `${chart}, ${JSON.stringify(step)}`;
    let one = 0, two = 0, sharp = 0, n = 0;
    for (let i = 0; i < 90; i++) {
      const x = 20 + 860 * rnd(), y = 20 + 600 * rnd(); if (!S.holds(x, y)) continue;
      const is = S.exact(x, y); n++;
      one += off(S.once(x, y), is) ** 2; sharp += off(S.sharp(x, y), is) ** 2; if (i % 3 === 0) two += 3 * off(S.twice(x, y), is) ** 2;
    }
    const rms = (v) => Math.sqrt(v / n);
    assert.ok(n > 40, `${what}: ${n} pixels`);
    // (in values as the screen has them, of 1. Two passes lay the exposure's shape in steps, and leave a little more)
    assert.ok(rms(one) < 0.01 && rms(two) < 0.03 && rms(sharp) > 0.12, `${what}: off by ${rms(one).toFixed(4)} in one pass and ${rms(two).toFixed(4)} in two, where the sharp picture is off by ${rms(sharp).toFixed(3)}`);
  }
});

test('the place that two fingers turn a sheet about stands still in it, and is as sharp as at rest', () => {
  for (const chart of SHEETS) {
    const x = 520, y = 300, at = stepOf({ chart }), S = stepOf({ chart, axis: at.from(x, y, 0), angle: 0.3, soft: 1 });
    assert.ok(off(S.once(x, y), S.sharp(x, y)) < 1e-3 && off(S.twice(x, y), S.sharp(x, y)) < 1e-3, `${chart}: ${S.twice(x, y)} for ${S.sharp(x, y)}`);
    assert.ok(off(S.once(x + 130, y + 40), S.sharp(x + 130, y + 40)) > 0.02, `${chart}: and beside it all goes`);
  }
});
