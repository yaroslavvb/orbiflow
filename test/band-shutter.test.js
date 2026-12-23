// band-shutter.test.js — the exposure of a moving picture on the band (chain-gl-shaders.js, FLOW_CHART_FS, chart 4): a
// pass lays its moments along a curve through five of them. His note of Sat 19 Dec 2026, 14:42, of 3333 in the Clocks on
// the iPad: "scrolling in the band mode is extremely slow" (Hub #532).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, projectInto } from '../src/chart.js';
import { uhpMob4, bandMaxTravelPx } from '../src/chain-gl-geom.js';
import { FLOW_CHART_FS, FLOW_MAX_TAPS } from '../src/chain-gl-shaders.js';
import { DEVICES } from '../tools/lib/devices.mjs';

/** The shader's own way of a place: the strip's map of the moment m, css px from the strip's middle, up is up (bandToW, uhpMobApply, bandFromW). */
function bandAt(G, m, x, y) {
  const ex = Math.exp(x / G.S), wx = -ex * Math.sin(y / G.S), wy = ex * Math.cos(y / G.S);
  const dr = m[2] * wx + m[3], di = m[2] * wy, d = 1 / (dr * dr + di * di);
  const u = ((m[0] * wx + m[1]) * dr + m[0] * wy * di) * d, v = wy * d;
  return [G.S * 0.5 * Math.log(u * u + v * v), G.S * Math.atan2(-u, v)];
}
/** … and the moment j of n on the curve of the fourth degree through five of them, as the shader has it. */
function onCurve(at, n) {
  const l4 = n - 1, s = [0, l4 >> 2, l4 >> 1, Math.trunc((3 * l4) / 4), l4], p = s.map((j) => at[j]);
  const by = (f, g, d) => [(g[0] - f[0]) / d, (g[1] - f[1]) / d];
  const a = by(p[0], p[1], s[1]), b = by(p[1], p[2], s[2] - s[1]), c = by(p[2], p[3], s[3] - s[2]), d = by(p[3], p[4], s[4] - s[3]);
  const ab = by(a, b, s[2]), bc = by(b, c, s[3] - s[1]), cd = by(c, d, s[4] - s[2]), abc = by(ab, bc, s[3]), bcd = by(bc, cd, s[4] - s[1]), abcd = by(abc, bcd, s[4]);
  return (j) => [0, 1].map((i) => p[0][i] + j * (a[i] + (j - s[1]) * (ab[i] + (j - s[2]) * (abc[i] + (j - s[3]) * abcd[i]))));
}

/** The turns and slides that a hand and Play make: about a point of the picture, along a line of it (as su(1,1) has them: a slide and a turn at the middle, laid elsewhere). */
function* motions(G) {
  yield { k: 0, br: 1, bi: 0 };                                       // along the band
  yield { k: 0, br: 0, bi: 1 };                                       // across it
  yield { k: 1, br: 0, bi: 0 };                                       // about its middle
  // (about a point toward an edge, as his tap on a generator there turned the picture: k and b with |b| < |k|)
  for (const [x, y] of [[0.3, 0.8], [-0.5, 0.75], [0, 0.93], [0.7, -0.6]]) { const r2 = x * x + y * y, f = 1 / (1 - r2); yield { k: (1 + r2) * f, br: 2 * y * f, bi: -2 * x * f }; }
  yield { k: 1, br: 1, bi: 0.001 };                                   // about a point at the edge itself
}

// (a step as a part of the strip's unit, G.S px: 344 css px on the laptop, so that 0.7 is a step of 240 there. His tap on a
// generator near the edge went up to 363 a frame, episode 32435)
test('the band\'s exposure: every moment of a pass stands within a quarter of a pixel of the strip\'s own map, at any step a hand or Play makes', () => {
  let worst = 0, far = 0, n = 0;
  for (const D of DEVICES.filter((d) => d.host === 'pages')) {
    const W = D.viewport.width, H = D.viewport.height, G = chartGeom('band', W, H, 0, 1), level = !G.upright;
    for (const X of motions(G)) {
      const one = bandMaxTravelPx(G, W, H, X, 1e-3) * 1e3;
      if (!(one > 0)) continue;
      for (const part of [0.03, 0.1, 0.2, 0.4, 0.7, 1.05]) for (const taps of [8, 13, 25, FLOW_MAX_TAPS]) {
        const T = (part * G.S) / one, mats = Array.from({ length: taps }, (_, j) => uhpMob4(X, (T * j) / taps, G.cosA, G.sinA));
        for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) {
          const along = ((level ? W : H) / 2) * (i / 4), up = G.S * 0.499 * Math.PI * (k / 4) * 0.999;
          const at = mats.map((m) => bandAt(G, m, along, up)), curve = onCurve(at, taps);
          for (let j = 0; j < taps; j++) {
            // (a moment outside the picture is left out by the shader)
            if (Math.abs(at[j][0]) > (level ? W : H) / 2) continue;
            const c = curve(j), off = Math.hypot(c[0] - at[j][0], c[1] - at[j][1]);
            if (part <= 0.7) worst = Math.max(worst, off); else far = Math.max(far, off);
            n++;
          }
        }
      }
    }
  }
  assert.ok(n > 100000);
  assert.ok(worst < 0.25, `a moment stands ${worst.toFixed(3)} css px off`);
  assert.ok(far < 1.5, `at the fastest ${far.toFixed(3)} css px`);
});

test('the shader follows that curve: five of the strip\'s own moments, and no logarithm for the others', () => {
  const from = FLOW_CHART_FS.indexOf('uTaps > 7'), to = FLOW_CHART_FS.indexOf('return;', from), way = FLOW_CHART_FS.slice(from, to);
  assert.ok(from > 0);
  assert.equal(way.match(/bandAt\(/g).length, 5);
  assert.doesNotMatch(way, /\blog\(|\batan\(|bandFromW\(/);
  assert.match(way, /l1 = l4 \/ 4, l2 = l4 \/ 2, l3 = \(3 \* l4\) \/ 4/);
});

test('the shader\'s map of the strip is the chart\'s own', () => {
  const G = chartGeom('band', 1376, 894, 0, 1), out = [0, 0, 0];
  for (const [x, y] of [[0, 0], [200, 100], [-500, -300], [650, 420]]) {
    const bx = x / G.S, by = y / G.S, c = Math.cos(by), p = [Math.sinh(bx) / c, Math.tan(by), Math.cosh(bx) / c];
    projectInto(G, p, out);
    const [sx, sy] = bandAt(G, [1, 0, 0, 1], x, y);
    assert.ok(Math.hypot(out[0] - (G.cx + sx), out[1] - (G.cy - sy)) < 1e-6);
  }
});
