// riemann-light.test.js — how bright the Jets are on Riemann's sphere does not go by how large the picture's pixels are.
//
// Where many texels of the ink fall on a pixel, its light is worked out from the average of the ink's own (uLinMip), more and more of it from one texel and a half to three. That average is much
// the brighter of the two where the ink is thin, and its share went by the pixels of the picture. A ball that is flung is painted at a half or a third of its size (fluid-display-flat.js, fastRiem),
// and a lower level of the quality paints a smaller picture as well: so a ring round infinity was up to two fifths brighter there, and dark again as the hand stopped (until Sun 27 Dec 2026).
// And as the ink went to another grid it went over with it in one picture. Now it has a second for that (fluid-gl-frame.js, weighLight), and between two steps of the print none: at every level here it is weighed as at level 0.
//
// The engine runs on a card that draws nothing (_fluid-card.js), and the texts of its programs with the values that they were told (_glsl-card.js), on an ink that is as thin everywhere. What differs
// from one size of the picture to another is then the share alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { defaultRiemannView, euclidChartGeom, euclidScaleAt, unprojectEuclid } from '../src/euclid-chart.js';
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
  sh.set({ uSymM: [], uSymT: [], uSoft: 0, ...u, uNoJit: 1, uDye: more.uDye || dye, uLinMip: light, uChildDye: () => [0, 0, 0, 0], uSheet: () => [0, 0, 0, 0], uSpan: () => [0, 0, 0, 0], uSheetOff: [0, 0] });
  const linear = d.u.uSheetMap !== undefined && u.uSheetLinear > 0.5;
  return places.map(([x, y]) => { const o = sh.run({ gl_FragCoord: [x / kx, (H - y) / ky, 0, 1] })?.o; return o ? (more.share ? o[3] : lum(linear ? o : o.map(LIN))) : null; });
}

test('at every level of the quality, and in every program of a ball that is flung at any pace, a place of the picture is as bright as in the still one: the average of the light has the share that the window\'s own pixel gives it', () => {
  const seen = new Set(); let asked = 0, worth = 0;
  for (const [sig, device, chart = 'riemann'] of [['2222', 'desktop'], ['442', 'desktop'], ['∗632', 'tablet'], ['632', 'phone'], ['442', 'desktop', 'inverted'], ['632', 'phone', 'inverted']]) {
    const model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), e = flatEngine(device), [W, H] = e.size, P = picToDomMatrix(model, piece), cellScale = model.cellScale || 1;
    resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart });
      // (infinity a little beside the middle: the ring goes round it. On the inverted plane it is in the middle)
      const view = chart === 'inverted' ? defaultRiemannView('wallpaper', chart) : mul3(axisTurn(1, 0, 0, 2.7), defaultRiemannView('wallpaper')), G = euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom: 1, cellScale, riemannView: view }), N = nearOf(G);
      const draw = (more = {}) => { e.draws.length = 0; assert.equal(e.f.render({ W, H, dpr: 2, chart, subtype: 'wallpaper', zoom: 1, cellScale, scaleE: G.scaleE, riemannView: view, picToDom: P, dark: true, jets: true, ...more }), true); return e.draws.filter((d) => d.u.uFinePx !== undefined || (d.u.uDark !== undefined && d.u.uEuclidChart === 2)); };
      const flung = (px) => ({ before: { kind: 'E', Vi: P.Vi, riemannView: mul3(axisTurn(0, 1, 0, px / G.Rpx), view), travel: 0 }, open: 2, exposed: 1, taps: 8, shutter: 2 });
      const mixed = { ...flung(130), zooming: true }; mixed.before = { ...mixed.before, zoomLogDelta: 0.03, zoomPx: 10, zoomOffsetX: 0, zoomOffsetY: 0 };
      for (let i = 0; i < 8; i++) { e.f.step(1 / 60); draw(); draw(flung(24)); }
      const full = draw().at(-1).u, places = [];
      for (let i = 0; i < 24; i++) for (let j = 0; j < 16; j++) { const x = Math.round(((i + 0.5) / 24) * W), y = Math.round(((j + 0.5) / 16) * H), at = placeAt(N, x, y); if (at && at.up > 0.35) places.push([x, y]); }
      assert.ok(places.length > 60, `${sig}, ${chart}: ${places.length} places`);
      for (const [name, how] of [['the level 1', { tier: 1 }], ['the level 2', { tier: 2 }], ['the lowest', { tier: 3, drsScale: 0.62 }], ['at 24 px', flung(24)], ['at 130 px', flung(130)], ['at 240 px', flung(240)], ['at 130 px and zoomed', mixed]]) {
        for (const d of draw(how)) {
          const what = nameOf(d), where = `${sig}, ${chart}, ${device}, ${name}, ${what || 'a reader of the sheet'}`, u = d.u;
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

// (Two fingers turn the ball and make it larger at once. The further back a moment of such a picture is, the smaller the picture was and the more of the plane a pixel had in it; and in the strip that the ball's edge has just crossed it stood lower, too.
//  Read from the sheet by the pixels of now, a ring round infinity had up to a third of its light too little as they went in, or too much as they came out, and that strip up to half too little: found on the day on which two fingers came to the sheet, Thu 31 Dec 2026)
test('two fingers, slow and quick, in and out: round infinity and by the ball\'s edge their picture is as bright from the sheet as where every moment is folded into the piece by itself, with the pixels that it had', () => {
  const last = (d) => ready(d.src.slice(d.src.lastIndexOf('#version'))), none = () => [0, 0, 0, 0], shown = (d, sh, H, [x, y]) => { const o = sh.run({ gl_FragCoord: [x / d.u.uInvPxScale[0], (H - y) / d.u.uInvPxScale[1], 0, 1] })?.o; return o ? lum(o.map(LIN)) : 0; };
  const lay = (d, more) => { const u = { ...d.u }; for (const k of ['uSheetStep', 'uSpanStride']) if (u[k]) u[k] = [0, 3, 6].map((i) => u[k].slice(i, i + 3)); const sh = last(d); sh.set({ uSymM: [], uSymT: [], uSoft: 0, ...u, uNoJit: 1, uDye: dye, uLinMip: light, uChildDye: none, ...more }); return sh; };
  /** What the last program of the sheet shows at the places, the two sheets worked out where it asks them (a texel is a place of the sheet: the map is told in parts of it). */
  const fromTheSheet = (draws, H, places) => {
    const of = (k) => draws.find((x) => x.src.endsWith(CHART_PROGRAMS[k][1])), [bake, span] = [of('bake'), of('span')], top = of('sum') || of('read'), at = (d) => (uv) => last(d).run({ gl_FragCoord: [uv[0] / (top.u.uSheetMap[2] * top.u.uInvPxScale[0]), uv[1] / (top.u.uSheetMap[3] * top.u.uInvPxScale[1]), 0, 1] })?.o ?? none();
    lay(bake, {}); if (span) lay(span, { uSheet: at(bake) });
    const sh = lay(top, { uSheet: at(bake), ...(span && { uSpan: at(span) }) }); return places.map((p) => shown(top, sh, H, p));
  };
  let asked = 0; const most = { inverted: 0, riemann: 0 };
  const SLOW = [4, 0.05], OUT = [9, -0.09], QUICK = [26, 0.12];
  for (const [sig, device, chart, steps] of [['442', 'phone', 'inverted', [SLOW, OUT, QUICK]], ['2222', 'desktop', 'inverted', [OUT]], ['632', 'tablet', 'inverted', [QUICK]], ['2222', 'phone', 'riemann', [SLOW, OUT, QUICK]], ['∗333', 'desktop', 'riemann', [SLOW]]]) {
    const model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), e = flatEngine(device), [W, H] = e.size, P = picToDomMatrix(model, piece), cellScale = model.cellScale || 1;
    resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart });
      const view = defaultRiemannView('wallpaper', chart), G = euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom: 1, cellScale, riemannView: view }), half = Math.min(W, H) / 2;
      // (three pictures of a step: its exposure goes by the step before it as well)
      const draw = (px, zoomLogDelta) => { for (let i = 0; i < 3; i++) { e.draws.length = 0; e.wait(1000 / 60); e.f.render({ W, H, dpr: 2, chart, subtype: 'wallpaper', zoom: 1, cellScale, scaleE: G.scaleE, riemannView: view, picToDom: P, dark: true, jets: true, before: { kind: 'E', Vi: P.Vi, riemannView: mul3(axisTurn(0.3, 0.954, 0, -px / G.Rpx), view), zoomLogDelta, zoomOffsetX: 0.06 * W, zoomOffsetY: 0.04 * H }, open: 2, exposed: 1, taps: 8, shutter: 2, zooming: true }); } return e.draws.slice(); };
      for (let i = 0; i < 8; i++) { e.f.step(1 / 60); draw(4, 0.05); }
      // (round infinity, which is in the middle of the inverted plane, from a twentieth of the pane to its side; and by the ball's edge, but for the last px of it)
      const places = Array.from({ length: 30 }, (_, i) => { const a = i * 2.4, r = chart === 'inverted' ? (0.06 + (0.9 * i) / 30) * half : (0.78 + (0.215 * i) / 30) * G.Rpx; return [G.cx + r * Math.cos(a), G.cy + r * Math.sin(a)]; });
      for (const [px, log] of steps) {
        const sheet = fromTheSheet(draw(px, log), H, places); setFlags({ 'fluid.riemannSheet': false }); const d = draw(px, log).find((x) => nameOf(x) === 'the one pass'); setFlags({ 'fluid.riemannSheet': true });
        const sh = lay(d, {}), one = places.map((p) => shown(d, sh, H, p));
        places.forEach((p, i) => {
          if (!(one[i] > 0.02)) return; const off = Math.abs(sheet[i] / one[i] - 1); asked++; most[chart] = Math.max(most[chart], off);
          assert.ok(off < (chart === 'inverted' ? 0.1 : 0.25), `${sig}, ${chart}, a ${device}, ${px} px and ${log} a picture, ${Math.round(Math.hypot(p[0] - G.cx, p[1] - G.cy))} px from the middle: ${sheet[i].toFixed(4)} from the sheet, and ${one[i].toFixed(4)} with every moment by itself`);
        });
      }
    } finally { resetFlags(); e.restore(); }
  }
  assert.ok(asked > 230, `${asked} places, off by ${Object.entries(most).map(([k, v]) => `${(100 * v).toFixed(1)} % on the ${k}`)} at the most`);
});

test('a zoom that comes home leaves the ball as bright by its side towards infinity as it was: the average of the light is there under the window that stays, and wherever more than a texel falls on a pixel', () => {
  for (const [sig, device] of [['2222', 'desktop'], ['442', 'desktop'], ['2222', 'tablet']]) {
    const model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), e = flatEngine(device), [W, H] = e.size, P = picToDomMatrix(model, piece), cellScale = model.cellScale || 1, view = defaultRiemannView('wallpaper');
    resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart: 'riemann' });
      const at = (zoom, frames) => {
        const G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', zoom, cellScale, riemannView: view });
        for (let i = 0; i < frames; i++) { e.draws.length = 0; e.f.step(1 / 60); e.f.render({ W, H, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom, cellScale, scaleE: G.scaleE, riemannView: view, picToDom: P, dark: true, jets: true }); }
        return { G, d: e.draws.filter((x) => x.u.uDark !== undefined && x.u.uEuclidChart === 2).at(-1) };
      };
      const near = at(2.5, 60), home = at(1, 60), { cx, cy, Rpx } = home.G;
      assert.ok(near.d.u.uChildRect[3] > 0.5 && home.d.u.uChildRect[3] > 0.5, `${sig}, ${device}: a window, and it stays`);
      assert.ok(home.d.u.uHasLinMip && home.d.u.uUseMip && !near.d.u.uHasLinMip, `${sig}, ${device}: the average is there where it is needed (${[home, near].map((x) => `${x.d.u.uHasLinMip} ${x.d.u.uUseMip}`)}; an ink of ${home.d.u.uDyeRes} on a cell of ${piece.e1})`);
      // (infinity is behind, and the ball's lower edge is the nearest to it: places by that, off the window)
      const places = [-40, -25, -10, 0, 10, 25, 40].map((g) => [cx + 0.96 * Rpx * Math.sin((g * Math.PI) / 180), cy + 0.96 * Rpx * Math.cos((g * Math.PI) / 180)]);
      const is = lightOf(home.d, H, places), was = lightOf(home.d, H, places, { uChildRect: [0, 0, 0, 0] }), none = lightOf(home.d, H, places, { uHasLinMip: 0 });
      places.forEach((p, i) => assert.ok(Math.abs(is[i] / was[i] - 1) < 1e-6, `${sig}, ${device}: ${is[i]} under the window, and ${was[i]} with none`));
      assert.ok(places.filter((p, i) => none[i] / was[i] < 0.95).length > 2, `${sig}, ${device}: ${none.map((x, i) => (x / was[i]).toFixed(3))} of it without the average`);
    } finally { resetFlags(); e.restore(); }
  }
});

test('the average of the light is made for a picture of the ball that shows a place with more than a texel to a pixel, at every level, zoomed, turned and with a window or not; and for no other', () => {
  const model = makeModel(parseSignature('442')), piece = buildFluidDomain(model), e = flatEngine('desktop'), [W, H] = e.size, P = picToDomMatrix(model, piece), cellScale = model.cellScale || 1, had = new Set();
  resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
  try {
    e.f.setDomain(piece, { preserve: false, burst: false, chart: 'riemann' }); for (let i = 0; i < 4; i++) e.f.step(1 / 60);
    for (const [ax, ay] of [[0, 0], [0.3, 0.2], [-0.4, 0.3], [0.1, -0.68], [0.7, 0], [-1.3, 0.9], [2.4, 0.4]]) for (const zoom of [0.7, 1, 1.4, 2, 3, 6]) for (const tier of [0, 1, 2, 3]) {
      const view = mul3(axisTurn(1, 0, 0, ax), axisTurn(0, 1, 0, ay)), G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', zoom, cellScale, riemannView: view }), N = nearOf(G);
      let d; for (let i = 0; i < 3; i++) { e.draws.length = 0; e.f.render({ W, H, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom, cellScale, scaleE: G.scaleE, riemannView: view, picToDom: P, dark: true, jets: true, tier }); d = e.draws.filter((x) => x.u.uDark !== undefined && x.u.uEuclidChart === 2).at(-1); }
      // (the most texels to a pixel of the window at level 0, over the picture and by the ball's edge, as the programs count them)
      let most = 0; const density = Math.sqrt(Math.abs(piece.inv[0] * piece.inv[3] - piece.inv[1] * piece.inv[2]));
      const ask = (x, y) => { const at = x >= 0 && x <= W && y >= 0 && y <= H && placeAt(N, x, y); if (at) most = Math.max(most, (1024 * density * (0.82 + 0.18 * at.up)) / (2 * Math.sqrt(at.up) * euclidScaleAt(G, unprojectEuclid(G, x, y).p))); };
      for (let i = 0; i <= 40; i++) for (let j = 0; j <= 24; j++) ask((i / 40) * W, (j / 24) * H);
      for (let i = 0; i < 180; i++) ask(G.cx + 0.999 * G.Rpx * Math.cos((i * Math.PI) / 90), G.cy + 0.999 * G.Rpx * Math.sin((i * Math.PI) / 90));
      const where = `turned by ${ax} and ${ay}, ${zoom} times, level ${tier}: ${most.toFixed(2)} texels to a pixel at the most`;
      if (most > 1.5) assert.ok(d.u.uUseMip && d.u.uHasLinMip, `${where}, and no average`);
      if (most < 1.3 && view[8] >= 0.75) assert.ok(!d.u.uUseMip, `${where}, and it is made`);
      had.add(`${most > 1.5} ${view[8] >= 0.75}`);
    }
    assert.ok(had.has('true true') && had.has('false true') && had.has('true false'), [...had].join(', '));
  } finally { resetFlags(); e.restore(); }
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

// Until Sun 27 Dec 2026 the light went over with the ink in the one picture in which that went to another grid, 6 to 13 % darker as a zoom ended. For some hours of that day it was weighed by the finest grid of the card, whatever grid the ink
// was on, and a pattern of small tiles, which rests on the coarser one in a window under 2,500 by 1,900 pixels, had a halo of the average round every shape.
test('a picture that rests has the share of the average that its own ink asks for, and no more, on whichever grid that is; and where the ink goes to another grid the light goes over in a second, by no more than a fiftieth of a level in a picture', () => {
  let went = 0;
  for (const [sig, device, chart] of [['3333', 'phone', 'disc'], ['3333', 'phone', 'uhp'], ['3333', 'desktop', 'disc'], ['∗642', 'desktop', 'disc'], ['∗642', 'desktop', 'klein'], ['∗237', 'desktop', 'disc'], ['∗642', 'tablet', 'disc']]) {
    const e = flatEngine(device), model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), [W, H] = e.size;
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart });
      let was = null, grid = 0;
      for (const zoom of [1, 2.4, 1]) for (let i = 0; i < 260; i++) {
        e.draws.length = 0; e.f.step(1 / 60); e.f.render({ W, H, dpr: 2, chart, zoom, picToDom: picToDomMatrix(model, piece), dark: true, jets: true });
        const { u } = e.draws.filter((x) => x.u.uCoarser !== undefined).at(-1), has = e.f.stats().dyeRes, by = u.uCoarser - Math.log2(has), where = `${sig} on a ${device}, ${chart} at ${zoom}, picture ${i}`;
        if (grid && has !== grid) went++;
        if (was !== null) assert.ok(Math.abs(by - was) < 0.02, `${where}: the light goes by ${Math.abs(by - was).toFixed(3)} of a level from one picture to the next, the ink from ${grid} texels a side to ${has}`);
        if (!i && was === null) assert.equal(u.uCoarser, 0, `${where}: as it opens`);
        if (i > 200) assert.equal(u.uCoarser, 0, `${where}: at rest, on an ink of ${has}`);
        was = by; grid = has;
      }
    } finally { e.restore(); }
  }
  assert.ok(went >= 4, `the ink went to another grid ${went} times, or nothing is tried here`);
});

test('a lower level of the quality, whose ink is on a coarser grid, leaves the light of the picture as it was, and so does a picture that a late card has made softer (plan-late.js, SOFTER), and the way back', () => {
  let coarser = 0;
  for (const [sig, chart, device] of [['3333', 'disc', 'desktop'], ['3333', 'disc', 'tablet'], ['∗642', 'disc', 'desktop'], ['∗237', 'klein', 'phone'], ['2222', 'riemann', 'desktop'], ['2222', 'riemann', 'tablet'], ['2222', 'inverted', 'desktop'], ['2222', 'inverted', 'tablet']]) {
    const e = flatEngine(device), model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), [W, H] = e.size, flat = piece.kind === 'E', cellScale = model.cellScale || 1, zoom = chart === 'inverted' ? 20 : 1;
    // (the inverted plane so far in that no window of finer ink is over it: under one the ink stays on the grid that it has)
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart }); e.f.step(1 / 60);
      const view = chart === 'inverted' ? defaultRiemannView('wallpaper', chart) : flat ? mul3(axisTurn(1, 0, 0, 2.7), defaultRiemannView('wallpaper')) : null, of = flat ? { subtype: 'wallpaper', cellScale, scaleE: euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom, cellScale, riemannView: view }).scaleE, riemannView: view } : null;
      let own = null, grid = 0;
      for (const [tier, softer] of [[0, 0], [1, 0], [2, 0], [3, 0], [0, 0], [0, 1], [0, 3], [0, 4], [1, 4], [0, 3], [0, 0]]) for (let i = 0; i < 80; i++) {
        e.draws.length = 0; e.f.step(1 / 60); e.f.render({ W, H, dpr: 2, chart, zoom, tier, softer, picToDom: picToDomMatrix(model, piece), dark: true, jets: true, ...of });
        const u = e.draws.filter((d) => (flat ? d.u.uFinePx : d.u.uCoarser) !== undefined).at(-1)?.u; if (!u) continue;
        // (how many texels of the ink fall on a pixel, as the average's share goes by them)
        const has = e.f.stats().dyeRes, texels = Math.log2(has / e.f.getFidelityMetrics().wPx) + (flat ? Math.log2(u.uFinePx) : -u.uCoarser);
        own ??= texels; grid ||= has; if (has < grid) coarser++;
        assert.ok(Math.abs(texels - own) < 5e-3, `${sig} on a ${device}, ${chart}, level ${tier}, ${softer} steps softer, picture ${i}, an ink of ${has}: weighed as ${(2 ** (texels - own)).toFixed(3)} times as fine`);
      }
    } finally { e.restore(); }
  }
  assert.ok(coarser > 200, `${coarser} pictures on a coarser ink than level 0 has`);
});

// (the weakest phones read their ink plainly at the level that they are held at, and it has 256 cells a side in every chart: src/plan-fluid.js, gridDisplayFilter. Told for the 384 or 512 of a stronger one, the ring round
//  infinity and the rims of Klein's disc and of the half-plane were brighter there at rest, for good, than on the page of before)
test('on the weakest phones too, whose ink is on the smallest grid in every chart, the light is weighed as it was', () => {
  for (const [sig, chart] of [['3333', 'disc'], ['3333', 'klein'], ['3333', 'uhp'], ['632', 'riemann'], ['2222', 'riemann'], ['632', 'inverted']]) {
    const e = flatEngine('phone', (name) => (name === 'fluid.displayFilter' ? 'bilinear' : undefined), 'mobile_low'), model = makeModel(parseSignature(sig)), piece = buildFluidDomain(model), [W, H] = e.size, flat = piece.kind === 'E', cellScale = model.cellScale || 1;
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart }); e.f.step(1 / 60);
      const view = chart === 'inverted' ? defaultRiemannView('wallpaper', chart) : flat ? mul3(axisTurn(1, 0, 0, 2.7), defaultRiemannView('wallpaper')) : null, G = flat ? euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom: 1, cellScale, riemannView: view }) : null;
      const at = (tier) => { for (let i = 0; i < 6; i++) { e.draws.length = 0; e.f.render({ W, H, dpr: 2, chart, zoom: 1, tier, picToDom: picToDomMatrix(model, piece), dark: true, jets: true, ...(flat ? { subtype: 'wallpaper', cellScale, scaleE: G.scaleE, riemannView: view } : null) }); } return e.f.getFidelityMetrics().wPx; };
      // (its picture is smaller than the window at that level, and by that alone is it weighed)
      const window = at(0), picture = at(2), name = flat ? 'uFinePx' : 'uCoarser', told = e.draws.filter((x) => x.u[name] !== undefined).at(-1).u[name], fine = (flat ? told : 2 ** -told) * (window / picture);
      assert.equal(e.f.stats().dyeRes, 256, `${sig}, ${chart}`);
      assert.ok(picture < window && Math.abs(fine - 1) < 2e-3, `${sig}, ${chart}: an ink of 256 cells is weighed as one ${fine.toFixed(3)} times as fine`);
    } finally { e.restore(); }
  }
});

test('by infinity the ink\'s share is the average\'s too: a pixel whose one texel of the ink is empty is as bright there as its neighbours, in every program of a hand that turns the ball or goes in on it', () => {
  // (the readers of the sheet lay the plain ground where its share is none, and there stood dark specks in the crowd's light, on Riemann's sphere and in the middle of the inverted plane)
  const model = makeModel(parseSignature('442')), piece = buildFluidDomain(model), P = picToDomMatrix(model, piece), seen = new Set();
  for (const chart of ['riemann', 'inverted']) {
    const e = flatEngine('desktop'), [W, H] = e.size, view = defaultRiemannView('wallpaper', 'inverted'), cellScale = model.cellScale || 1;
    resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
    try {
      e.f.setDomain(piece, { preserve: false, burst: false, chart });
      const G = euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom: 1, cellScale, riemannView: view }), places = [[0, 0], [3, 1], [-5, 4], [0, -9], [11, 0]].map(([x, y]) => [Math.round(W / 2) + x, Math.round(H / 2) + y]);
      const draw = (more = {}) => { e.draws.length = 0; e.f.render({ W, H, dpr: 2, chart, subtype: 'wallpaper', zoom: 1, cellScale, scaleE: G.scaleE, riemannView: view, picToDom: P, dark: true, jets: true, ...more }); return e.draws.filter((d) => nameOf(d) && nameOf(d) !== 'the display'); };
      const went = (px, zoomLogDelta) => ({ before: { kind: 'E', Vi: P.Vi, riemannView: px ? mul3(axisTurn(0, 1, 0, px / G.Rpx), view) : view, travel: 0, ...(zoomLogDelta && { zoomLogDelta, zoomPx: 40, zoomOffsetX: 0, zoomOffsetY: 0 }) }, open: 2, exposed: 1, taps: 8, shutter: 2, zooming: !!zoomLogDelta });
      const slid = went(24); slid.before.Vi = P.Vi.map((v, i) => (i === 2 ? v + 0.02 : v)); slid.before.travel = 0.02;   // (the plane too: that is the one pass's)
      for (let i = 0; i < 8; i++) { e.f.step(1 / 60); draw(); draw(went(24)); }
      for (const how of [went(24), went(130), went(0, 0.1), went(24, 0.1), slid]) for (const d of draw(how)) {
        const sheet = nameOf(d) === 'the sheet', of = (uDye) => lightOf(d, H, places, { uDye, share: sheet }), full = of(dye), none = of(() => [0, 0, 0, 0]); seen.add(nameOf(d));
        none.forEach((v, i) => assert.ok(full[i] > 0 && Math.abs(v / full[i] - 1) < 0.02, `${chart}, ${nameOf(d)}, ${places[i]}: ${v} for ${full[i]}`));
      }
    } finally { resetFlags(); e.restore(); }
  }
  assert.deepEqual([...seen].sort(), ['the one pass', 'the sheet']);
});
