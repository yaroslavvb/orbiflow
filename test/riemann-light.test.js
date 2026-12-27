// riemann-light.test.js — how bright the Jets are on Riemann's sphere does not go by how large the picture's pixels are.
//
// Where many texels of the ink fall on a pixel, its light is worked out from the average of the ink's own (uLinMip), more and more of it from one texel and a half to three. That average is much
// the brighter of the two where the ink is thin, and its share went by the pixels of the picture. A ball that is flung is painted at a half or a third of its size (fluid-display-flat.js, fastRiem),
// and a lower level of the quality paints a smaller picture as well: so a ring round infinity was up to two fifths brighter there, and dark again as the hand stopped (until Sun 27 Dec 2026).
// And it went by the texels of the grid that the ink was on, which the lowest level makes smaller.
//
// The engine runs on a card that draws nothing (_fluid-card.js), and the texts of its programs with the values that they were told (_glsl-card.js), on an ink that is as thin everywhere. What differs
// from one size of the picture to another is then the share alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { defaultRiemannView, euclidChartGeom } from '../src/euclid-chart.js';
import { nearOf, placeAt } from '../src/ball-near.js';
import { axisTurn, mul3 } from '../src/gl-math.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { DISPLAY_E_FS } from '../src/fluid-shaders-display-e.js';
import { CHART_PROGRAMS } from '../src/fluid-shaders-chart-shut.js';

const LIN = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), lum = (o) => 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2];
/** An ink that lets half of the ground through, and the average of its light, as fluid-display-mip.js makes it (the lift of a bright ink, 1.18 at the most, taken as whole). */
const INK = [0.8, 0.7, 0.75], dye = () => [...INK.map((c) => 0.5 * c), 0.5], light = () => [...INK.map((c) => 0.5 * LIN(Math.min(1, 1.18 * c))), 0.5];
const programs = new Map(), ready = (text) => programs.get(text) || programs.set(text, shader(text)).get(text);
/** The programs that work out the light of a place: the display's own, the charts' one pass, and the sheet's first, whose picture the other three of it read. */
const PAINTS = { 'the display': DISPLAY_E_FS, 'the one pass': CHART_PROGRAMS.shut[1], 'the sheet': CHART_PROGRAMS.bake[1] }, nameOf = (d) => Object.keys(PAINTS).find((k) => d.src.endsWith(PAINTS[k]));

/** The light of the draw `d` at places of the picture, CSS px, by what it was told, or with `more` in the place of that. */
function lightOf(d, H, places, more = {}) {
  const sh = ready(d.src.slice(d.src.lastIndexOf('#version'))), u = { ...d.u, ...more }, [kx, ky] = u.uInvPxScale;
  for (const k of ['uSheetStep', 'uSpanStride']) if (u[k]) u[k] = [0, 3, 6].map((i) => u[k].slice(i, i + 3));
  sh.set({ uSymM: [], uSymT: [], uSoft: 0, ...u, uNoJit: 1, uDye: dye, uLinMip: light, uChildDye: () => [0, 0, 0, 0], uSheet: () => [0, 0, 0, 0], uSpan: () => [0, 0, 0, 0], uSheetOff: [0, 0] });
  const linear = d.u.uSheetMap !== undefined && u.uSheetLinear > 0.5;
  return places.map(([x, y]) => { const o = sh.run({ gl_FragCoord: [x / kx, (H - y) / ky, 0, 1] })?.o; return o ? lum(linear ? o : o.map(LIN)) : null; });
}

test('at every level of the quality, and in every program of a ball that is flung at any pace, a place of the picture is as bright as in the still one: the average of the light has the share that the window\'s own pixel gives it', () => {
  const seen = new Set(); let asked = 0, worth = 0;
  for (const [sig, device] of [['2222', 'desktop'], ['442', 'desktop'], ['∗632', 'tablet'], ['632', 'phone']]) {
    const model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), e = flatEngine(device), [W, H] = e.size, P = picToDomMatrix(model, piece), cellScale = model.cellScale || 1;
    resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart: 'riemann' });
      // (infinity a little beside the middle: the ring goes round it)
      const view = mul3(axisTurn(1, 0, 0, 2.7), defaultRiemannView('wallpaper')), G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', zoom: 1, cellScale, riemannView: view }), N = nearOf(G);
      const draw = (more = {}) => { e.draws.length = 0; assert.equal(e.f.render({ W, H, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom: 1, cellScale, scaleE: G.scaleE, riemannView: view, picToDom: P, dark: true, jets: true, ...more }), true); return e.draws.filter((d) => d.u.uFinePx !== undefined || (d.u.uDark !== undefined && d.u.uEuclidChart === 2)); };
      const flung = (px) => ({ before: { kind: 'E', Vi: P.Vi, riemannView: mul3(axisTurn(0, 1, 0, px / G.Rpx), view), travel: 0 }, open: 2, exposed: 1, taps: 8, shutter: 2 });
      const mixed = { ...flung(130), zooming: true }; mixed.before = { ...mixed.before, zoomLogDelta: 0.03, zoomPx: 10, zoomOffsetX: 0, zoomOffsetY: 0 };
      for (let i = 0; i < 8; i++) { e.f.step(1 / 60); draw(); draw(flung(24)); }
      const full = draw().at(-1).u, places = [];
      for (let i = 0; i < 24; i++) for (let j = 0; j < 16; j++) { const x = Math.round(((i + 0.5) / 24) * W), y = Math.round(((j + 0.5) / 16) * H), at = placeAt(N, x, y); if (at && at.up > 0.35) places.push([x, y]); }
      assert.ok(places.length > 60, `${sig}: ${places.length} places`);
      for (const [name, how] of [['the level 1', { tier: 1 }], ['the level 2', { tier: 2 }], ['the lowest', { tier: 3, drsScale: 0.62 }], ['at 24 px', flung(24)], ['at 130 px', flung(130)], ['at 240 px', flung(240)], ['at 130 px and zoomed', mixed]]) {
        for (const d of draw(how)) {
          const what = nameOf(d), where = `${sig}, ${device}, ${name}, ${what || 'a reader of the sheet'}`, u = d.u;
          assert.ok(u.uFinePx > 0 && Math.abs((u.uInvPxScale[0] * u.uDyeRes * u.uFinePx) / (full.uInvPxScale[0] * full.uDyeRes) - 1) < 3e-3, `${where}: a pixel of ${u.uInvPxScale[0]} px and an ink of ${u.uDyeRes}, told ${u.uFinePx} beside the window's own of ${full.uInvPxScale[0]} and ${full.uDyeRes}`);
          if (!what) continue;
          assert.ok(u.uHasLinMip > 0.5, `${where}: with the average of the light`); seen.add(what);
          const got = lightOf(d, H, places), want = lightOf(d, H, places, { uInvPxScale: full.uInvPxScale, uDyeRes: full.uDyeRes, uFinePx: 1, uDpr: full.uDpr }), blind = lightOf(d, H, places, { uFinePx: 1 });
          places.forEach(([x, y], i) => {
            if (got[i] === null || want[i] === null) return;
            asked++; if (Math.abs(blind[i] / want[i] - 1) > 0.1) worth++;
            assert.ok(Math.abs(got[i] / want[i] - 1) < 0.02, `${where}: at ${x}, ${y} the light is ${got[i].toFixed(4)}, and ${want[i].toFixed(4)} by the window's own pixels`);
          });
        }
      }
    } finally { resetFlags(); e.restore(); }
  }
  // (the test's own worth: by the picture's own pixels a good many of these places were off by a tenth and more)
  assert.ok(asked > 3000 && worth > 200, `${asked} places asked, ${worth} of them a tenth off by the picture's own pixels`);
  assert.deepEqual([...seen].sort(), Object.keys(PAINTS).sort());
});

test('at the full size of the picture its light is worked out as it was, to the last digit', () => {
  const e = flatEngine('desktop'), model = makeModel(parseSignature('2222')), piece = buildFluidDomain(model), [W, H] = e.size;
  try {
    e.f.setDomain(piece, { preserve: false, burst: false, chart: 'riemann' }); e.f.step(1 / 60);
    for (let i = 0; i < 3; i++) { e.draws.length = 0; e.f.render({ W, H, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom: 1, cellScale: model.cellScale || 1, scaleE: 100, picToDom: picToDomMatrix(model, piece), dark: true, jets: true }); }
    const d = e.draws.find((x) => x.u.uEuclidChart === 2 && x.u.uDark !== undefined), sh = ready(d.src.slice(d.src.lastIndexOf('#version')));
    assert.equal(d.u.uFinePx, 1);
    sh.set({ uFinePx: 1 });
    const f = Math.fround, step = (x) => { const t = Math.min(1, Math.max(0, f(f(x - f(0.4)) / f(f(1.4) - f(0.4))))); return f(f(t * t) * f(3 - f(2 * t))); };
    for (let tpp = 0.5; tpp < 9; tpp += 0.0625) assert.ok(Math.abs(sh.call('riemannLight', tpp) - step(sh.call('riemannLod', tpp))) < 1e-6, `${tpp} texels to a pixel`);
  } finally { e.restore(); }
});

test('on a phone, whose ink has one grid in a chart at every zoom, the light of the hyperbolic plane is weighed as it was; and on a desk by the finest one, in a small window too', () => {
  for (const [device, charts, finest] of [['phone', ['disc', 'klein', 'uhp', 'band'], null], ['desktop', ['disc', 'klein', 'uhp'], 1024], ['tablet', ['disc'], 1024]]) for (const chart of charts) {
    const e = flatEngine(device), model = makeModel(parseSignature('3333')), piece = buildFluidDomain(model), [W, H] = e.size;
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart }); e.f.step(1 / 60);
      for (const zoom of [1, 2.4, 1]) {
        for (let i = 0; i < 130; i++) { e.draws.length = 0; e.f.render({ W, H, dpr: 2, chart, zoom, picToDom: picToDomMatrix(model, piece), dark: true, jets: true }); }
        const d = e.draws.filter((x) => x.u.uCoarser !== undefined).at(-1), grid = e.f.stats().dyeRes;
        assert.equal(d.u.uCoarser, Math.log2(grid / (finest || grid)), `${device}, ${chart} at ${zoom}: an ink of ${grid}`);
      }
    } finally { e.restore(); }
  }
});
