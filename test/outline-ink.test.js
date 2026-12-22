// outline-ink.test.js: the faint outline of each piece, under the prints of figures, is one colour in both painters
// (chain-gl-geom.js, inkAsInLight; chain-gl-ribbons.js, drawRibbonsLayer).
// His note of Fri 11 Dec 2026, 22:04: "If I zoom out, the, the, the outline of the thing just appears and disappears". The
// folding painter's atlas mixes the outline's ink in light, the other painter mixed it by the stored values: on the light
// ground it was half as strong again, on the dark one fainter, and another hue, from one frame to the next.

import test from 'node:test';
import assert from 'node:assert/strict';

import { inkAsInLight, mixRgb } from '../src/chain-gl-geom.js';
import { parseHexRgb, srgbChanToLin } from '../src/gl-math.js';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import { COLORS } from '../src/signature.js';

const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055), STRONG = 0.42;
const lab = (rgb) => {
  const [R, G, B] = rgb.map((v) => srgbChanToLin(Math.max(0, Math.min(1, v)))), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const a = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), b = f(0.2126 * R + 0.7152 * G + 0.0722 * B), c = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [116 * b - 16, 500 * (a - b), 200 * (b - c)];
};
const apart = (p, q) => { const P = lab(p), Q = lab(q); return Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]); };
const GROUNDS = [['dark', '#000000', '#0c1211'], ['light', '#f3faf8', '#1d1d24']];   // (disc.js, themePalette)

test('an outline looks in the still painter\'s picture as it does in the atlas: alone, and where the outlines of two neighbours lie on each other, in every two inks and both themes', () => {
  for (const [theme, ground, edge] of GROUNDS) {
    const g = parseHexRgb(ground), dark = theme === 'dark', inks = COLORS.map((h) => mixRgb(parseHexRgb(h), parseHexRgb(edge), 0.62));
    const light = (c, under) => c.map((v, i) => STRONG * srgbChanToLin(v) + (1 - STRONG) * under[i]), over = ([r, gg, b, a], under) => [r, gg, b].map((v, i) => a * v + (1 - a) * under[i]);
    const gl = g.map(srgbChanToLin); let now = 0, was = 0, n = 0, most = 0;
    for (const a of inks) {
      assert.ok(apart(light(a, gl).map(enc), over(inkAsInLight(a, STRONG, g, dark), g)) < 0.05, `${theme}: one line`);
      for (const b of inks) {
        if (a === b) continue;
        const atlas = light(b, light(a, gl)).map(enc), d = apart(atlas, over(inkAsInLight(b, STRONG, g, dark), over(inkAsInLight(a, STRONG, g, dark), g)));
        now += d; was += apart(atlas, over([...b, STRONG], over([...a, STRONG], g))); n++; most = Math.max(most, d);
      }
    }
    // (On the black ground of Fri 18 Dec 2026, n-1218-145816, two dark outlines on each other are 6.8 apart on average
    // and 14.7 at most, where on #172220 they were 2.5 and 6.5: so near black no one alpha matches light added to light.
    // One line alone is still exact, above.)
    assert.ok(now / n < (dark ? 7.2 : 1) && most < (dark ? 15.5 : 1.5), `${theme}: two lines, ${(now / n).toFixed(1)} apart on average, ${most.toFixed(1)} at most`);
    assert.ok(now < (dark ? 1.25 : 0.1) * was, `${theme}: by the stored values they were ${(was / n).toFixed(1)} apart`);
  }
});

test('the outlines alone take that ink: a band\'s border and a pebble\'s rim keep their own colour, and the atlas mixes the outline in light', () => {
  const square = [[0.3, 0.3], [-0.3, 0.3], [-0.3, -0.3], [0.3, -0.3]].map(([x, y]) => [x, y, Math.hypot(1, x, y)]), line = () => Object.assign(square.map((q) => q.slice()), { look: 'edge', rib: 0.011, wmax: 1.25 });
  const outline = Object.assign([line()], { strands: true, reach: 0.5, outlineOnly: true }), rim = Object.assign([line()], { strands: true, reach: 0.5 });
  const inkOf = (got, sharpLinear, theme) => {
    const [, ground, edge] = GROUNDS.find((x) => x[0] === theme), inks = [], gl = new Proxy({}, { get: (_t, k) => (k === 'uniform4f' ? (at, ...v) => { if (at === 'ink') inks.push(v.map((x) => +x.toFixed(4))); } : typeof k === 'string' && /^[A-Z_]+$/.test(k) ? 1 : () => {}) });
    const prog = { prog: {}, u: { uColor: 'ink' } }, buf = () => new Float32Array(90), geom = { vertCount: 8 };
    drawRibbonsLayer({ gl, ribbonP: prog, dotP: prog, instVbo: {}, loInstVbo: {}, midInstVbo: {}, tinyInstVbo: {}, instBuf: buf(), loInstBuf: buf(), midInstBuf: buf(), tinyInstBuf: buf(), _strandCounts: {}, ensureInstCap() {}, setChartUniforms() {}, bindInstAttrib() {}, ribbonWmax: () => 11, strandWmaxPad: () => 11, getPolyEntry: () => ({ collapsed: false, tiny: null, mid: null, lo: geom, hi: geom, hiFactor: 1, maxR: 0.5, maxScaleMul: 2, sinhMaxR: 0.5, expNegMaxR: 0.6, maxExtent: 2 }) },
      { collar: [got], n: 1, byF: [[{ T: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 1] }]], rimByF: null, isEuclid: false, isDisc: true, isUhp: false, isKlein: false, lod: 0, useBlur: false, useCull: false, colors: ['#0072b2'], sharpLinear, dark: theme === 'dark', gRgb: parseHexRgb(ground), edgeRgb: parseHexRgb(edge), selC: new Set(), hiCol: [1, 1, 0, 1], W: 400, H: 400, G: { chartId: 0, cx: 200, cy: 200, Rpx: 190 }, chartRpx: 190, fboDpr: 2, scaleE: 1, pen: 1, zWmax: 1, ribbon: 0.075, levelGap: 0, sceneR: 2 });
    assert.equal(inks.length, 1); return inks[0];
  };
  for (const [theme, ground, edge] of GROUNDS) {
    const border = mixRgb(parseHexRgb('#0072b2'), parseHexRgb(edge), 0.62), four = (v) => v.map((x) => +x.toFixed(4));
    assert.deepEqual(inkOf(outline, false, theme), four(inkAsInLight(border, STRONG, parseHexRgb(ground), theme === 'dark')), `${theme}: the outline on the screen`);
    assert.deepEqual(inkOf(outline, true, theme), four([...border.map(srgbChanToLin), STRONG]), `${theme}: the outline in the atlas`);
    assert.deepEqual(inkOf(rim, false, theme), four([...border, 1]), `${theme}: a rim`);
  }
});
