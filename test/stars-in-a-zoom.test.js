// stars-in-a-zoom.test.js — the Jets keep their stars, the light of the sparks and the specks, through a zoom.
//
// The engine itself runs here, on a card that draws nothing and keeps what each draw read, wrote and was told (_fluid-card.js), and the texts of its programs are
// run with those very values (_glsl-card.js). Three things took the stars out of the picture, or put them where they do not belong, until Sun 27 Dec 2026:
//   - as a zoom begins and ends the ink goes to a grid of another size, between a step and its picture, and that one picture was drawn without them;
//   - on a flat surface the finer window of a zoom covered them, for its ink has none (on the hyperbolic plane they are laid over it since Tue 15 Dec 2026);
//   - and there the window was filled from the ink with the stars on it, so that some were printed in its ink and carried off as threads of light.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { standing, angleFor } from './_ball-truth.js';
import { shader } from './_glsl-card.js';
import { SPARK_SHADERS } from '../src/fluid-gl.js';
import { ZOOM_SHADERS } from '../src/fluid-zoom-gl.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { EUCLID_FRIEZES, EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { makeModel, parseSignature } from '../src/model.js';
import { euclidChartGeom, euclidChartsFor, euclidSubtype, unprojectEuclid } from '../src/euclid-chart.js';
import { nearOf } from '../src/ball-near.js';
import { axisTurn, mul3 } from '../src/gl-math.js';
import { resetFlags, setFlags } from '../src/flags.js';

const none = () => [0, 0, 0, 0], ends = (d, text) => d.src.endsWith(text), read = (d, name) => (typeof d.u[name] === 'number' ? d.units[d.u[name]] : null);
/** The draws that paint the ink on its ground, in their order. */
const paints = (draws) => draws.filter((d) => d.u.uDark !== undefined && d.u.uDye !== undefined);

/** The Jets' engine on the surface `sig`, with specks in its ink. frame(at, more): a step and its picture ({ step: false }: the picture alone), as the page has it at the zoom `at`. */
function inkOf(sig, chart, device = 'desktop', gpuClass = undefined, tc = '') {
  const model = makeModel(parseSignature(sig)); tcClear(); if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(model) });
  const piece = buildFluidDomain(model), e = flatEngine(device, undefined, gpuClass), [W, H] = e.size, flat = piece.kind === 'E', subtype = flat ? euclidSubtype(model) : null;
  resetFlags(); setFlags({ 'fluid.bloom': false, 'fluid.shockFilter': false });
  e.f.setDomain(piece, { preserve: false, burst: false, chart }); e.f.setSpecks({ n: 8, size: 0.01 });
  // (the picture that the ink was last laid into with the stars over it)
  let lit = null; const lits = new Set();
  const frame = (at, { step = true, chart: in_ = chart, ...more } = {}) => {
    e.draws.length = 0; if (step) e.f.step(1 / 60);
    const G = flat ? euclidChartGeom(in_, W, H, { subtype, zoom: at, cellScale: model.cellScale || 1 }) : null;
    assert.equal(e.f.render({ W, H, dpr: 2, chart: in_, zoom: at, dark: true, jets: true, picToDom: picToDomMatrix(model, piece), ...(flat ? { subtype, cellScale: model.cellScale || 1, scaleE: G.scaleE } : null), ...more }), true);
    for (const d of e.draws) if (ends(d, SPARK_SHADERS.SPARK_LIT_FS)) { lit = d.into; lits.add(lit); }
    return { draws: e.draws.slice(), lit, grid: e.f.stats().dyeRes };
  };
  return { ...e, W, H, model, piece, subtype, frame, lits, end() { tcClear(); resetFlags(); e.restore(); } };
}

test('where a zoom, on its way in and on its way home, or another chart takes the ink to another grid, the very picture in which it does has the stars, and so has the window over it', () => {
  // (on the first class of desks 3333 in the disc and the band have the finer grid before any zoom, since Sun 27 Dec 2026: they are tried on a middling one)
  // (and ∗237, whose tiles are small, is zoomed in six times: a window opens only where its ink is the finer, since the same day)
  const CASES = [['3333', 'disc', 'desktop', 'desktop_mid'], ['∗237', 'disc', 'desktop', undefined, 6], ['∗237', 'klein'], ['23∞', 'disc'], ['2223', 'band', 'desktop', 'desktop_mid'], ['632', 'plane', 'desktop', 'desktop_igpu'], ['442', 'plane', 'desktop', 'desktop_igpu'], ['22∞', 'plane', 'desktop', 'desktop_igpu'], ['632', 'plane', 'phone']];
  for (const [sig, chart, device, card, near = 2.4] of CASES) {
    const J = inkOf(sig, chart, device, card);
    try {
      const phone = device === 'phone', name = `${sig}, ${chart}${phone ? ' and Riemann\'s sphere, on a phone' : ''}`, way = phone ? [[1, 4], [1, 4, 'riemann'], [1, 130]] : [[1, 4], [near, 40], [1, 130]];
      let was = 0, changes = 0, windows = 0;
      for (const [zoom, frames, other] of way) for (let i = 0; i < frames; i++) {
        const { draws, lit, grid } = J.frame(zoom, other ? { chart: other } : {}), all = paints(draws);
        assert.ok(all.length && lit, `${name}: a picture, and stars`);
        if (was && grid !== was) changes++;
        for (const d of all) {
          assert.equal(read(d, 'uDye'), lit, `${name}: at ${zoom} times, the ink on ${grid} cells, a moment ago on ${was}: the picture is of the ink with the stars`);
          assert.equal(lit.w, grid, name);
          if (d.u.uHypChildParams?.[1] > 0) { windows++; assert.equal(d.u.uHypSparkGain, 1, `${name}: the window has them`); assert.equal(read(d, 'uHypSpark').w, grid); }
        }
        was = grid;
      }
      assert.ok(changes === 2, `${name}: the grid changed ${changes} times`);
      assert.ok(chart !== 'disc' || windows > 30, `${name}: ${windows} pictures with the finer window`);
    } finally { J.end(); }
  }
});

test('a print that stands still keeps its stars where a zoom takes its ink to another grid', () => {
  for (const [sig, chart, card] of [['∗237', 'disc'], ['632', 'plane', 'desktop_igpu']]) {
    const J = inkOf(sig, chart, 'desktop', card);
    try {
      for (let i = 0; i < 3; i++) J.frame(1);
      const before = J.f.stats().dyeRes, { draws, lit, grid } = J.frame(1.8, { step: false });
      assert.ok(grid > before, `${sig}: ${before} and then ${grid}`);
      for (const d of paints(draws)) assert.equal(read(d, 'uDye'), lit, sig);
      for (const d of paints(J.frame(1.8, { step: false }).draws)) assert.equal(read(d, 'uDye'), lit, `${sig}: and in the pictures after it`);
    } finally { J.end(); }
  }
});

// ---- the window of a flat surface

// Every flat surface in the first of its charts, and in the others three wallpapers, two friezes and two rosettes; and pieces that a time or a color for each copy makes larger, one with a reversal.
const firstOf = (sig) => euclidChartsFor(euclidSubtype(makeModel(parseSignature(sig))))[0], WALLPAPERS = ['2222', ...EUCLID_WALLPAPERS];
const FLAT = [
  ...[...WALLPAPERS, ...EUCLID_FRIEZES, '1.', '5.', '*3.', '*5.'].map((sig) => [sig, firstOf(sig)]),
  ...['632', '2222', 'o', '22i', 'ix', '5.', '*3.'].flatMap((sig) => euclidChartsFor(euclidSubtype(makeModel(parseSignature(sig)))).slice(1).map((chart) => [sig, chart])),
  ['632', 'plane', 't6.1.2'], ['442', 'proj', 'c2.1.0_t2.1.0'], ['2222', 'riemann', 't2.r0.r1.0'],
];
/** Where a place (x, y) of the picture of the chart's geometry G lies on the piece: { uv: in its cell, xm: as the programs are told it, by the pose in u }. */
function onPiece({ piece, model }, G, u, x, y) {
  const p = unprojectEuclid(G, x, y); if (!p) return null;
  const { Vi } = picToDomMatrix(model, piece), [a, b, c, d] = piece.inv, by = (r, [q, s]) => r[0] * q + r[1] * s + r[2], X = by(Vi, p.z), Y = by(Vi.slice(3), p.z), w = p.near || p.z;
  return { uv: [a * X + b * Y, c * X + d * Y + (piece.frieze ? 0.5 : 0)], xm: [by(u.uVi0, w), by(u.uVi1, w)] };
}
/** How bright a round star about the place `at` of the piece is at uv: whole in its middle, and out at `r` (in the cell's own measure), with no corner in it that a soft reading would round. */
const starAt = ({ piece }, at, r) => (uv) => { const d = [0, 1].map((i) => { const v = uv[i] - at[i]; return piece.rosette || (piece.frieze && i) ? v : v - Math.round(v); }), v = Math.max(0, 1 - (Math.hypot(d[0] * piece.e1[0] + d[1] * piece.e2[0], d[0] * piece.e1[1] + d[1] * piece.e2[1]) / r) ** 2) ** 2; return [0.5 * v, 0.5 * v, 0.5 * v, v]; };
const programs = new Map(), ready = (text) => programs.get(text) || programs.set(text, shader(text)).get(text);
/** The program of the draw `d`, with all that it was told, ready to run: its ink is bare, the window's is `child`, the stars' layer is `stars`. */
function told(d, child, stars) {
  const text = d.src.slice(d.src.lastIndexOf('#version')), sh = ready(text), u = { ...d.u }, layer = Object.assign((uv) => stars(uv), { size: [1024, 1024] });
  for (const k of ['uSheetStep', 'uSpanStride']) if (u[k]) u[k] = [0, 3, 6].map((i) => u[k].slice(i, i + 3));
  sh.set({ uSymM: [], uSymT: [], uSoft: 0, ...u, uNoJit: 1, uHasLinMip: 0, uDye: none, uLinMip: none, uSheet: none, uSpan: none, uChildDye: child, uChildStars: layer });
  return sh;
}
const thick = () => [0.5, 0.5, 0.5, 1];

/** Of the draw `d`, a pixel at a time: the light over the window's ink there beside that of the star, whose middle is the place under the pixel `mid`, 16 cells of the layer from its middle to its side. `by`: how a pixel is asked. */
function besideStar(J, G, d, mid, by) {
  const m = onPiece(J, G, d.u, ...mid), near = onPiece(J, G, d.u, mid[0] + 1, mid[1]), e = [0, 1].map((i) => near.uv[i] - m.uv[i]), px = Math.hypot(e[0] * J.piece.e1[0] + e[1] * J.piece.e2[0], e[0] * J.piece.e1[1] + e[1] * J.piece.e2[1]), r = (16 * Math.hypot(...J.piece.e1)) / 1024, wide = r / px, star = starAt(J, m.uv, r), out = [];
  for (const [dx, dy] of [[0, 0], [0.3, 0.1], [-0.2, 0.45], [0.5, -0.4], [-0.7, 0], [0.1, 0.8], [1.6, 0.4], [-0.5, 1.4]]) {
    // (the middle of a pixel of what is painted)
    const [kx, ky] = d.u.uInvPxScale, at = [(Math.floor((mid[0] + dx * wide) / kx) + 0.5) * kx, (Math.floor((mid[1] + dy * wide) / ky) + 0.5) * ky], here = onPiece(J, G, d.u, ...at); if (!here) continue;
    const whole = by(told(d, thick, none), at, here), got = by(told(d, none, star), at, here);
    if (whole > 0.05) out.push({ got: got / whole, want: star(here.uv)[3] });
  }
  return out;
}

test('over the finer window of a flat surface every star stands where it stands on the piece, as bright, on every kind of piece and in every chart, and by infinity on Riemann\'s sphere far in', () => {
  let looked = 0;
  for (const [sig, chart, tc] of FLAT) {
    const J = inkOf(sig, chart, 'desktop', undefined, tc), { model } = J; assert.ok(!tc || J.piece.tc, `${sig} with ${tc}`);
    try {
      const area = Math.abs(J.piece.e1[0] * J.piece.e2[1] - J.piece.e1[1] * J.piece.e2[0]), S = euclidChartGeom(chart, J.W, J.H, { subtype: J.subtype, cellScale: model.cellScale || 1 }).stereoR;
      // (a ring at six times stands out of the picture, and has no window. Far in on the ball: a cell of 1500 px beside infinity)
      // (on the inverted plane a zoom goes to smaller pieces, and it is by the picture's corners that the ink is stretched)
      const inverted = chart === 'inverted', views = [...(inverted ? [1, 0.6] : [2.4, chart === 'ring' ? 1.5 : 6]), ...(chart === 'riemann' && J.subtype === 'wallpaper' ? [1e3, 1e6] : [])].map((Z) => {
        const v = Z > 100 ? standing({ W: J.W, H: J.H, Z, d: angleFor(area, S, Z, 1500, 0.47 * J.H), stereoR: S }) : null;
        return { Z, G: v || euclidChartGeom(chart, J.W, J.H, { subtype: J.subtype, zoom: Z, cellScale: model.cellScale || 1 }), more: v ? { cx: v.cx, cy: v.cy, Rpx: v.Rpx, riemannView: v.riemannView } : {} };
      });
      for (const { Z, G, more } of views) {
        let last; for (let i = 0; i < 40; i++) last = J.frame(Z, more);
        const name = `${sig}, ${chart} at ${Z}`, d = paints(last.draws).at(-1);
        assert.ok(d.u.uChildRect[3] > 0.2, `${name}: the window is in (${d.u.uChildRect[3]})`);
        assert.equal(d.u.uChildStarGain, 1, `${name}: with the stars`);
        assert.equal(read(d, 'uChildStars').w, last.grid, name); assert.notEqual(read(d, 'uChildStars'), last.lit, `${name}: their layer, and not the ink that has them on it`);
        // (a star a little beside the middle: by the picture's own program, whole)
        const mid = chart === 'ring' ? [J.W / 2 + 0.95 * G.ringMid, J.H / 2 + 6.25] : inverted ? [0.87 * J.W, 0.14 * J.H] : [J.W / 2 + 31.25, J.H / 2 - 22.25];
        const seen = besideStar(J, G, d, mid, (sh, at) => { const [kx, ky] = d.u.uInvPxScale, o = sh.run({ gl_FragCoord: [at[0] / kx, (J.H - at[1]) / ky, 0, 1] })?.o; return o ? o[0] : 0; });
        assert.ok(seen.length >= 6, `${name}: ${seen.length} places`);
        for (const { got, want } of seen) { looked++; assert.ok(Math.abs(got - want) < 0.04, `${name}: ${got.toFixed(3)} of the star's light for ${want.toFixed(3)}`); }
      }
      if (chart === firstOf(sig) && sig !== '632') continue;
      // and with no window there is none of it: the piece's own ink has them on it
      let bare; for (let i = 0; i < 150; i++) bare = J.frame(inverted ? 20 : 0.6, chart === 'riemann' ? { riemannView: [1, 0, 0, 0, 1, 0, 0, 0, 1] } : {});
      for (const d of paints(bare.draws)) if (!(d.u.uChildRect[3] > 0)) assert.equal(d.u.uChildStarGain, 0, `${sig}, ${chart}: no window`);
      // nor while the console has put them out
      for (let i = 0; i < 60; i++) J.frame(2.4);
      J.f.setSparkLook({ show: 0 }); for (const d of paints(J.frame(2.4, { step: false }).draws)) assert.equal(d.u.uChildStarGain, 0, `${sig}, ${chart}: put out`); J.f.setSparkLook({ show: 1 });
    } finally { J.end(); }
  }
  assert.ok(looked > 350, `${looked} places`);
});

test('on the inverted plane a window of finer ink opens where the picture stretches the ink, and none where it does not, however far it is zoomed: there the pieces are ever smaller, and the middle of the picture is the plane\'s infinity', () => {
  for (const [sig, device] of [['632', 'desktop'], ['632', 'phone'], ['o', 'desktop'], ['442', 'tablet']]) {
    const J = inkOf(sig, 'inverted', device), was = {};
    try {
      for (const zoom of [0.5, 60, 0.5]) {
        let last; for (let i = 0; i < 90; i++) last = J.frame(zoom);
        const { u } = paints(last.draws).at(-1), soft = J.f.getFidelityMetrics().parentWorstPpt, name = `${sig} on a ${device} at ${zoom}: ${soft} px to a texel of the ink`;
        assert.equal(u.uChildRect[3] > 0.2, zoom < 1, `${name}, and the window ${u.uChildRect}`);
        // (and the meter goes by the ball that is drawn, whether or not its size is told beside the zoom)
        was[zoom] = soft; assert.ok(zoom < 1 ? soft > 4 : soft < 0.3, name);
      }
      assert.ok(Math.abs(was[0.5] / was[60] / 120 - 1) < 0.02, `${sig}: as many times finer as it is zoomed in, ${JSON.stringify(was)}`);
    } finally { J.end(); }
  }
});

test('and in a moving picture: every program that paints it, at each of its moments, has the stars over the window\'s ink where they stand', () => {
  const seenBy = new Set();
  for (const [sig, chart, hows] of [['632', 'plane', ['slide', 'zoom']], ['442', 'proj', ['slide', 'zoom']], ['2222', 'riemann', ['turn', 'fast', 'both']], ['22∞', 'ring', ['zoom']], ['22∞', 'plane', ['slide']], ['5•', 'riemann', ['turn', 'both']], ['∗3•', 'plane', ['slide']]]) {
    const J = inkOf(sig, chart);
    try {
      const Z = 2.4, { Vi } = picToDomMatrix(J.model, J.piece), G = euclidChartGeom(chart, J.W, J.H, { subtype: J.subtype, zoom: Z, cellScale: J.model.cellScale || 1 }), view = G.riemannView;
      for (let i = 0; i < 60; i++) J.frame(Z);
      for (const how of hows) {
        const slid = [...Vi]; if (how === 'slide') slid[2] += 14 / G.scaleE;
        const turn = { turn: 14, both: 9, fast: 130 }[how] || 0, log = how === 'zoom' || how === 'both' ? 0.05 : 0;
        const before = { kind: 'E', Vi: slid, riemannView: turn ? mul3(axisTurn(0, 1, 0, turn / G.Rpx), view) : view, travel: how === 'slide' ? 14 / G.scaleE : 0, ...(log ? { zoomLogDelta: log, zoomPx: 20, zoomOffsetX: 0, zoomOffsetY: 0 } : null) };
        let last; for (let i = 0; i < 4; i++) last = J.frame(Z, { before, open: 2, exposed: 1, taps: 8, shutter: 2, zooming: !!log });
        const all = paints(last.draws).filter((d) => d.u.uChildRect !== undefined), name = `${sig}, ${chart}, ${how}`;
        assert.ok(all.length && J.f.stats().flowTaps, `${name}: exposed`);
        for (const d of all) {
          assert.ok(d.u.uChildRect[3] > 0.5 && d.u.uChildStarGain === 1, `${name}: the window at ${d.u.uChildRect[3]}, the stars at ${d.u.uChildStarGain}`);
          seenBy.add(d.src.length);
          const mid = chart === 'ring' ? [J.W / 2 + 0.95 * G.ringMid, J.H / 2 + 6] : [J.W / 2 + 31, J.H / 2 - 22];
          // (a moment of an exposure is a place of the plane: the ink that the program has there)
          for (const { got, want } of besideStar(J, G, d, mid, (sh, _, { xm }) => sh.call('applyChildDyeE', [0, 0, 0, 0], xm, 0)[3])) assert.ok(Math.abs(got - want) < 0.03, `${name}: ${got.toFixed(3)} for ${want.toFixed(3)}`);
        }
      }
    } finally { J.end(); }
  }
  assert.ok(seenBy.size >= 5, `${seenBy.size} programs: the display's, the charts' one pass, and those of the sheet`);
});

test('the window of a flat surface is filled and held by the ink alone: no star is printed in it, as it opens or as a hand slides it', () => {
  for (const [sig, chart] of [['632', 'plane'], ['442', 'riemann'], ['22∞', 'plane'], ['5•', 'plane']]) {
    const J = inkOf(sig, chart);
    try {
      const P = picToDomMatrix(J.model, J.piece); let filled = 0, held = 0;
      for (let i = 0; i < 40; i++) {
        const Vi = [...P.Vi]; Vi[2] += 0.02 * i;
        for (const d of J.frame(3, { picToDom: { ...P, Vi } }).draws) {
          if (ends(d, ZOOM_SHADERS.ZOOM_SHIFT_INIT_FS) && !d.u.uIsVel) { filled++; assert.ok(!J.lits.has(read(d, 'uParent')), `${sig}, ${chart}: picture ${i}, filled from the ink with the stars on it`); }
          if (d.u.uParentDye !== undefined && ends(d, ZOOM_SHADERS.ZOOM_MACCORMACK_DYE_FS)) { held++; assert.ok(!J.lits.has(read(d, 'uParentDye')), `${sig}, ${chart}: held by it`); }
        }
      }
      assert.ok(filled > 8 && held > 8 && J.lits.size > 0, `${sig}, ${chart}: filled ${filled} times and held ${held}`);
    } finally { J.end(); }
  }
});
