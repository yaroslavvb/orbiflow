// The rim of a round picture, and of a hyperbolic one in every chart, goes with the pattern inside as a hand zooms, or takes the whole picture along: a place that it has crossed since the picture before has as much of the plane as it had for as long as it had it.
// Until Mon 28 Dec 2026 the shutters left out what stood outside of the rim, and cut the picture where the rim stands now (QUEUE.md, item 17, "The outline of a round chart").
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOW_CHART_FS, FLOW_DISC_FAST_FS } from '../src/chain-gl-shaders.js';
import { FLOW_FLUID_H_FS } from '../src/fluid-shaders-flow-h.js';
import { SPHERE_FLUID_SHADERS } from '../src/fluid-sphere-shaders.js';
import { CHART_SPECS, GLOBE_SPECS } from '../src/sphere-gl-shaders.js';
import { ballOf, packNear } from '../src/ball-near.js';
import { chartGeomAt } from '../src/chart.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { CHART_PROGRAMS } from '../src/fluid-shaders-chart-shut.js';
import { linChanToSrgb } from '../src/gl-math.js';
import { shader } from './_glsl-card.js';
import { paneOf } from './_shutter-pane.js';

const [W, H] = [1200, 800], N = 24, whole = [1, 0, 0, 0], idle = Array.from({ length: 44 }, () => whole);
/** The charts, each with a line of its rim that a zoom about P moves: a place `d` px outside of the rim, and how far outside of the rim it was as the picture was f times as large. Straight ones are zoomed about their own middle. */
const CHARTS = {
  disc: { id: 0, at: [900, 420], R: 800, P: [700, 300] },
  klein: { id: 2, at: [900, 420], R: 800, P: [700, 300] },
  uhp: { id: 1, foot: 650, S: 500, P: [600, 150] },
  band: { id: 4, mid: 400, S: 180, P: [600, 400] },
};
const outside = ({ id, at, R, foot, mid, S }, x, y) => (id === 1 ? y - foot : id === 4 ? Math.abs(y - mid) - (Math.PI / 2) * S : Math.hypot(x - at[0], y - at[1]) - R);
const placeOf = (c, d) => (c.id === 1 ? [500.5, c.foot + d] : c.id === 4 ? [500.5, c.mid - (Math.PI / 2) * c.S - d] : [c.at[0] - Math.sqrt((c.R + d) ** 2 - 60 ** 2), c.at[1] + 60]);
/** The sharp picture: light where the plane is, and nothing beside it. */
const picture = (c, wide = 0) => Object.assign(([u, v]) => { const on = outside(c, u * W, (1 - v) * H) < wide ? 1 : 0; return [on, on, on, on]; }, { size: [W, H] });
/** How much of the step a place was inside, for a picture that grew by `zoom`. */
const share = (c, x, y, zoom) => { let n = 0; for (let i = 0; i < 400; i++) { const f = Math.exp((zoom * (i + 0.5)) / 400); if (outside(c, c.P[0] + f * (x - c.P[0]), c.P[1] + f * (y - c.P[1])) < 0) n++; } return n / 400; };

const each = (cover) => {
  let seen = 0;
  for (const [chart, c] of Object.entries(CHARTS)) for (const zoom of [0.05, -0.05, 0.02]) for (const d of [-40, -18, -9, -3, 3, 9, 18, 40]) {
    const [x, y] = placeOf(c, d), is = cover(c, x, y, zoom), wants = share(c, x, y, zoom), at = `${chart}, a zoom by ${zoom}, ${d} px outside of the rim`; if (wants > 0.1 && wants < 0.9) seen++;
    assert.ok(Math.abs(is - wants) < 0.07, `${at}: ${is.toFixed(2)} of the plane, and it was inside for ${wants.toFixed(2)} of the step`);
  }
  assert.ok(seen > 12, `${seen} places that the rim crossed`);
};

test('the prints that are painted: a place that the rim crosses in a zoom has as much of the plane as it had for as long as it had it, in every chart', () => {
  const disc = shader(FLOW_DISC_FAST_FS), others = shader(FLOW_CHART_FS);
  each((c, x, y, zoom) => {
    const sh = c.id ? others : disc, straight = c.id === 1 || c.id === 4;
    sh.set({
      uSrc: picture(c), uSrcFlipY: 0, uSrcLinear: 1, uDstLinear: 1, uFromSharp: 1, uGrownAll: Math.expm1(Math.abs(zoom)), uCssSize: [W, H], uDstInv: [1 / W, 1 / H], uTaps: N, uJit: [0, 0], uTapsMat: straight ? idle.map(() => [1, 0, 0, 1]) : idle, uApplyRim: 1, uDpr: 1, uChart: c.id,
      uRect: straight ? [W / 2, H - (c.mid ?? 0), 1, 0] : [c.at[0], H - c.at[1], c.R, 0], uSrcRect: [0, 0, 0, 0], uUhp: [H - (c.foot ?? 0), c.S || 1, 1, 0], uLabGen: [0, 0, 0, 0], uLabSpan: [0, 0], uZoomSpan: [0, zoom], uZoomPivot: straight ? [0, 0] : [(c.P[0] - c.at[0]) / c.R, (c.at[1] - c.P[1]) / c.R], uLabGate: [0, 0, 1 / 60, 1], uFast: 1, uTapPhase: 0.5, uRadial: [0, 0, 0, 0],
    });
    return sh.run({ gl_FragCoord: [x, H - y, 0, 1] }).o[3];
  });
});

test('through both passes of the pane\'s shutter too, as a picture grows and as it shrinks: what the first lays outside of where the rim stands now, the second finds there', () => {
  // (until the lane's own readers looked at a zoom out: the second left out what it read outside of the rim, and a disc that shrank was cut as before)
  const [w, h] = [900, 620], pane = paneOf(w, h);
  try {
    for (const chart of ['disc', 'klein', 'band']) {
      const G = chartGeomAt(chart, w, h, 0, undefined, undefined, undefined, chart === 'band' ? 0.8 : 1), c = chart === 'band' ? { id: 4, mid: G.cy, S: G.S, P: [G.cx, G.cy] } : { id: G.chartId, at: [G.cx, G.cy], R: G.Rpx, P: [G.cx + 60, G.cy - 40] };
      const at = (d) => (c.id === 4 ? [500.5, c.mid - (Math.PI / 2) * c.S - d] : [c.at[0] - Math.sqrt((c.R + d) ** 2 - 60 ** 2), c.at[1] + 60]);
      assert.ok(at(20)[c.id === 4 ? 1 : 0] > 5, `${chart}: its rim is in the window`);
      pane.chain.prepareShutter('H', chart);
      let seen = 0;
      for (const zoom of [0.08, -0.08]) {
        pane.wait(1000); pane.chain.noteSharpFrame();
        // (the sharp picture goes two px past the rim)
        pane.draw(([u, v]) => (outside(c, u * w, (1 - v) * h) < 2 ? 1 : 0), { chart, zoom: G.zoom, travelPx: 0.08 * 290, motion: { X: { k: 0, br: 0, bi: 0 }, zoomLog: zoom, zoomAbout: c.id === 4 ? undefined : [c.P[0] - c.at[0], c.P[1] - c.at[1]] } });
        assert.equal(pane.passes.length, 2, chart);
        for (const d of [-21, -14, -8, -3, 3, 8, 14, 21]) {
          const [x, y] = at(d), wants = share(c, x, y, zoom), is = linChanToSrgb(pane.light(x, y)); if (wants > 0.1 && wants < 0.9) seen++;
          assert.ok(Math.abs(is - wants) < 0.08, `${chart}, a zoom by ${zoom}, ${d} px outside of the rim: ${is.toFixed(2)} of the plane, and it was inside for ${wants.toFixed(2)} of the step`);
        }
      }
      assert.ok(seen > 4, `${chart}: ${seen} places that the rim crossed`);
    }
  } finally { pane.restore(); }
});

test('the Jets: a place that the rim crosses in a zoom has as much of the plane as it had for as long as it had it, in every chart, in one pass over the sharp picture and in the second of two', () => {
  const sh = shader(FLOW_FLUID_H_FS);
  // (the sharp picture goes two pixels past the rim, and the pass that reads it cuts it there; a picture that one pass has averaged already has the rim in it)
  for (const first of [true, false]) each((c, x, y, zoom) => {
    const straight = c.id === 1 || c.id === 4, stride = zoom / N;
    sh.set({
      uSrc: picture(c, first ? 2 : 0), uSrcFlipY: 0, uSrcLinear: 1, uDstLinear: 1, uChart: c.id, uRect: straight ? [W / 2, H - (c.mid ?? 0), 1, zoom] : [c.at[0], H - c.at[1], c.R, zoom], uRadiusStep: [Math.exp(stride / 2), Math.exp(stride)],
      uZoomOffset: straight ? [0, 0] : [(c.at[0] - c.P[0]) / c.R, (c.P[1] - c.at[1]) / c.R], uAbout: [0, 0, 0], uBandCubics: 0, uBandPairs: 0, uBandReads: Array(4).fill([0, 0]), uUhp: [H - (c.foot ?? 0), c.S || 1, 1, 0], uCssSize: [W, H], uDstBox: [W, H, 0, 0], uDstInv: [1 / W, 1 / H], uSrcScale: [1, 1], uDpr: 1, uApplyRim: 1, uFromSharp: first ? 1 : 0,
      uTaps: N, uTapsMat: Array.from({ length: 24 }, () => (straight ? [1, 0, 0, 1] : whole)), uTapW: Array(24).fill(1), uShaped: 0, uFirstSpan: 1, uDeepAxis: [0, 0, 0, 0], uDeepRim: [0, 0, 0, 0], uDeepSc: [0, 0, 0, 0], uRadial: [0, 0, 0, 0],
    });
    const drawn = sh.run({ gl_FragCoord: [x, H - y, 0, 1] });
    return drawn.o ? drawn.o[3] : 0;
  });
});

test('the prints on a ball: a place that its edge crosses in a zoom has as much of the ball as it had for as long as it had it, on the globe and on the two discs, and the line round it is as long as that', () => {
  const globe = shader(GLOBE_SPECS[0][1]), discs = shader(CHART_SPECS[1][1]), I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], c = CHARTS.disc, one = () => [1, 1, 1, 1];
  const told = { uCube: one, uPeirceLut: one, uViewT: I, uCenter: [c.at[0], H - c.at[1]], uCssSize: [W, H], uDstInv: [1 / W, 1 / H], uDpr: 1, uTaps: N, uSoft: 0, uZoomOn: 0, uDark: 1, uHiTintLin: [0, 0, 0], uRimColLin: [0, 0, 0] };
  for (const [name, sh, own] of [
    ['the globe', globe, { uRpx: c.R, uFirstCan: [I, I, I, I], uStrideCan: I, uEach: 1 / N, uAbout: [c.P[0] - c.at[0], c.at[1] - c.P[1]] }],
    ['the projective disc', discs, { uSphereChart: 3, uTaps: 20, uSphereScale: c.R, uOmegaT: [0, 0, 0], uPeircePan: [0, 0], uPeirceDelta: [0, 0], uTurn: 0, uAbout: [(c.P[0] - c.at[0]) / c.R, (c.at[1] - c.P[1]) / c.R] }],
    ['the equal-area disc', discs, { uSphereChart: 4, uTaps: 20, uSphereScale: c.R, uOmegaT: [0, 0, 0], uPeircePan: [0, 0], uPeirceDelta: [0, 0], uTurn: 0, uAbout: [(c.P[0] - c.at[0]) / c.R, (c.at[1] - c.P[1]) / c.R] }],
  ]) {
    let seen = 0;
    for (const zoom of [0.05, -0.05, 0.02]) for (const d of [-40, -18, -9, -3, 3, 9, 18, 40]) {
      const [x, y] = placeOf(c, d), wants = share(c, x, y, zoom), at = `${name}, a zoom by ${zoom}, ${d} px outside of its edge`, alpha = (marks) => { sh.set({ ...told, ...own, uGrown: zoom, uFluidMarks: marks }); const drawn = sh.run({ gl_FragCoord: [x, H - y, 0, 1] }); return drawn?.o ? drawn.o[3] : 0; };
      if (wants > 0.1 && wants < 0.9) seen++;
      const marks = alpha(1), print = alpha(0), went = Math.abs(zoom) * Math.hypot(x - c.P[0], y - c.P[1]);
      assert.ok(Math.abs(marks - wants) < 0.07, `${at}: ${marks.toFixed(2)} of the ball, and it was inside for ${wants.toFixed(2)} of the step`);
      // (over the print the line, 1.3 px of the way that the edge went)
      assert.ok(print > marks - 0.01 && print < marks + 3 / went + 0.01, `${at}: ${print.toFixed(2)} with the line`);
    }
    assert.ok(seen > 2, `${name}: ${seen} places that the edge crossed`);
  }
});

test('the Jets on a ball: a place that its edge crosses in a zoom has as much of the ball as it had for as long as it had it, on the globe and on the two discs', () => {
  const sh = shader(SPHERE_FLUID_SHADERS.DISPLAY_FS), I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], c = CHARTS.disc, ink = () => [0.5, 0.5, 0.5, 1];
  for (const [name, chart] of [['the globe', 0], ['the projective disc', 3], ['the equal-area disc', 4]]) {
    let seen = 0;
    for (const zoom of [0.05, -0.05, 0.02]) for (const d of [-40, -18, -9, -3, 3, 9, 18, 40]) {
      const [x, y] = placeOf(c, d), wants = share(c, x, y, zoom);
      if (wants > 0.1 && wants < 0.9) seen++;
      sh.set({
        uDyeCube: ink, uPeirceLut: ink, uSphereChart: chart, uSphereScale: c.R, uCenter: c.at, uRpx: c.R, uDpr: 1, uSize: [W, H], uInvPxScale: [1, 1], uPicToDom: I, uPicToDomPrev: I, uStartRot: I, uStepRot: I, uDark: 1, uOverlay: 0, uTaps: N, uLinearLight: 1, uDirect: 0, uOpen: 1, uSoft: 0, uNoJit: 1,
        uZoomLogDelta: zoom, uZoomAbout: [(c.P[0] - c.at[0]) / c.R, (c.at[1] - c.P[1]) / c.R], uDyeFaceRes: 512, uFilter: 0,
      });
      const drawn = sh.run({ gl_FragCoord: [x, H - y, 0, 1] }), is = drawn?.o ? drawn.o[3] : 0;
      assert.ok(Math.abs(is - wants) < 0.07, `${name}, a zoom by ${zoom}, ${d} px outside of its edge: ${is.toFixed(2)} of the ball, and it was inside for ${wants.toFixed(2)} of the step`);
    }
    assert.ok(seen > 2, `${name}: ${seen} places that the edge crossed`);
  }
});

test('the Jets of a flat pattern on Riemann\'s sphere and on the projective disc: in the one pass, and in the sheet\'s own two, a place that the edge crosses in a zoom has as much of the picture as it had for as long as it had it', () => {
  const G = euclidChartGeom('riemann', W, H, {}), near = ballOf(G), c = { id: 0, at: [G.cx, G.cy], R: G.Rpx, P: [G.cx + 60, G.cy - 40] }, ink = () => [0.5, 0.5, 0.5, 1], [n1, n2] = [4, 12], grown = (a) => [[Math.expm1(a), 0, 0], [0, 0, 0], [0, 0, 0]];
  const about = [c.P[0] - near.at[0], near.at[1] - c.P[1]], told = {
    ...packNear(near), uSize: [W, H], uInvPxScale: [1, 1], uDpr: 1, uRpx: c.R, uCenter: c.at, uOpen: 1, uSoft: 0, uNoJit: 1, uTurn: 0, uUseMip: 0, uHasLinMip: 0, uFrieze: 0, uRosette: [0, 0, 0], uDark: 1, uOverlay: 0, uLinearLight: 1, uDyeOnly: 0, uFinePx: 1, uScaleE: 40, uEuclidParam: [2, 0, 0, 0], uBallTurn: [0, 0, 0],
    uDye: ink, uLinMip: ink, uChildDye: ink, uChildStars: ink, uSheet: ink, uSpan: ink, uDyeRes: 256, uChildRect: [0, 0, 0, 0], uChildDyeRes: 1, uVi0: [1, 0, 0, 0], uVi1: [0, 1, 0, 0], uVi0p: [1, 0, 0, 0], uVi1p: [0, 1, 0, 0], uInv: [1, 0, 0, 1], uSkipSymFold: 1,
    uSheetMap: [0.5, 0.5, 0, 0], uSheetBox: [0, 0, 1, 1], uSheetZMin: -1e9, uSheetLinear: 1, uSheetMid: 0, uSpanBox: [0, 0, 1, 1], uSpanFew: 0, uSpanN: n1,
  };
  for (const [name, program, own] of [
    ['the one pass on Riemann\'s sphere', 'shut', () => ({ uEuclidChart: 2, uTaps: N, uZoomAbout: about })],
    ['the one pass on the projective disc', 'shut', () => ({ uEuclidChart: 1, uTaps: N, uZoomAbout: [(c.P[0] - c.at[0]) / c.R, (c.at[1] - c.P[1]) / c.R] })],
    ['the sheet, read once', 'read', (zoom) => ({ uEuclidChart: 2, uTaps: N, uZoomAbout: about, uSheetStepLog: zoom / N, uSheetStep: grown(zoom / N) })],
    ['the sheet, in two passes', 'sum', (zoom) => ({ uEuclidChart: 2, uTaps: n2, uZoomAbout: about, uSheetStepLog: zoom / (n1 * n2), uSheetStep: grown(zoom / (n1 * n2)), uSpanStride: grown(zoom / n2), uSpanSteps: [n2, 1] })],
  ]) {
    const sh = shader(CHART_PROGRAMS[program][1]); let seen = 0;
    for (const zoom of [0.08, -0.08, 0.03]) for (const d of [-28, -14, -8, -3, 3, 8, 14, 28]) {
      const [x, y] = placeOf(c, d), wants = share(c, x, y, zoom); if (wants > 0.1 && wants < 0.9) seen++;
      sh.set({ ...told, ...own(zoom), uZoomLogDelta: zoom });
      const drawn = sh.run({ gl_FragCoord: [x, H - y, 0, 1] }), is = drawn?.o ? drawn.o[3] : 0;
      assert.ok(Math.abs(is - wants) < 0.08, `${name}, a zoom by ${zoom}, ${d} px outside of the edge: ${is.toFixed(2)} of the picture, and it was inside for ${wants.toFixed(2)} of the step`);
    }
    assert.ok(seen > 4, `${name}: ${seen} places that the edge crossed`);
  }
});

// (two fingers whose middle goes turn the ball as they make it larger. Its edge goes with the zoom alone: a turn takes a spot over it and never the edge itself. Until Thu 31 Dec 2026 such a step was the one pass's)
test('and in a step that turns the ball as well, whichever way and however far, there is as much of it as by the zoom alone: a turn takes what is on the ball over its edge, and never the edge', () => {
  const G = euclidChartGeom('riemann', W, H, {}), near = ballOf(G), c = { id: 0, at: [G.cx, G.cy], R: G.Rpx, P: [G.cx + 60, G.cy - 40] }, ink = () => [0.5, 0.5, 0.5, 1], [n1, n2] = [4, 12], grown = (a) => [[Math.expm1(a), 0, 0], [0, 0, 0], [0, 0, 0]];
  const told = {
    ...packNear(near), uSize: [W, H], uInvPxScale: [1, 1], uDpr: 1, uRpx: c.R, uCenter: c.at, uOpen: 1, uSoft: 0, uNoJit: 1, uTurn: 0, uUseMip: 0, uHasLinMip: 0, uFrieze: 0, uRosette: [0, 0, 0], uDark: 1, uOverlay: 0, uLinearLight: 1, uDyeOnly: 0, uFinePx: 1, uScaleE: 40, uEuclidParam: [2, 0, 0, 0], uEuclidChart: 2, uZoomAbout: [c.P[0] - near.at[0], near.at[1] - c.P[1]],
    uDye: ink, uLinMip: ink, uChildDye: ink, uChildStars: ink, uSheet: ink, uSpan: ink, uDyeRes: 256, uChildRect: [0, 0, 0, 0], uChildDyeRes: 1, uVi0: [1, 0, 0, 0], uVi1: [0, 1, 0, 0], uVi0p: [1, 0, 0, 0], uVi1p: [0, 1, 0, 0], uInv: [1, 0, 0, 1], uSkipSymFold: 1,
    uSheetMap: [0.5, 0.5, 0, 0], uSheetBox: [0, 0, 1, 1], uSheetZMin: -1e9, uSheetLinear: 1, uSheetMid: 0, uSpanBox: [0, 0, 1, 1], uSpanFew: 0, uSpanN: n1,
  };
  let crossed = 0;
  for (const [name, program, moments, own] of [['the sheet, read once', 'read', N, (zoom) => ({ uTaps: N, uSheetStepLog: zoom / N, uSheetStep: grown(zoom / N) })], ['the sheet, in two passes', 'sum', n1 * n2, (zoom) => ({ uTaps: n2, uSheetStepLog: zoom / (n1 * n2), uSheetStep: grown(zoom / (n1 * n2)), uSpanStride: grown(zoom / n2), uSpanSteps: [n2, 1] })]]) {
    const sh = shader(CHART_PROGRAMS[program][1]), on = (zoom, turn, x, y) => { sh.set({ ...told, ...own(zoom), uZoomLogDelta: zoom, uBallTurn: turn.map((v) => v / moments), uSheetMid: turn.some(Boolean) ? moments / 2 : 0 }); return sh.run({ gl_FragCoord: [x, H - y, 0, 1] })?.o?.[3] ?? 0; };
    // (px at the ball's edge over the step: across, up, about the eye's line, and a slow one)
    for (const turn of [[0, 40, 0], [0, -40, 0], [40, 0, 0], [-30, 30, 20], [0, 0, 60], [0, 2, 0]]) for (const zoom of [0.08, -0.08, 0.01, -0.01]) for (const d of [-28, -14, -8, -3, -1, 3, 8, 14, 28]) for (const [x, y] of [placeOf(c, d), [2 * c.at[0] - placeOf(c, d)[0], placeOf(c, d)[1]]]) {
      const alone = on(zoom, [0, 0, 0], x, y), both = on(zoom, turn, x, y); if (alone > 0.1 && alone < 0.9) crossed++;
      assert.ok(Math.abs(both - alone) < 1e-5, `${name}, a zoom by ${zoom} and a turn of ${turn} px, ${d} px outside of the edge: ${both.toFixed(3)} of the picture, and ${alone.toFixed(3)} by the zoom alone`);
    }
    // (and the turn is there: what the ball's middle shows of a step ago is 40 px further on than by the zoom alone)
    const last = (turn) => { const at = []; on(0.08, turn, c.at[0], c.at[1]); sh.set({ uSheetMap: [0, 0, 1, 1], uSheetBox: [-1e9, -1e9, 1e9, 1e9], uSpanBox: [-1e9, -1e9, 1e9, 1e9], [program === 'sum' ? 'uSpan' : 'uSheet']: (uv) => { at.push(uv); return ink(); } }); sh.run({ gl_FragCoord: [c.at[0], H - c.at[1], 0, 1] }); return at.at(-1); };
    const [a, b] = [last([0, 40, 0]), last([0, 0, 0])]; assert.ok(Math.abs(a[0] - b[0] - 40) < 3 && Math.abs(a[1] - b[1]) < 1, `${name}: ${a} with the turn, and ${b} without`);
  }
  assert.ok(crossed > 60, `${crossed} places that the edge crossed`);
});

// (a moment at which the pixel still stood beside the ball has no spot to show. Told as one all the same it is the ball's anchor, whose ink then lies all along the edge; and on one even ink, as above, nobody sees that. So here the sheet holds every spot of
//  the ball, and whatever a program paints by itself stood beside it. Thu 31 Dec 2026 the lines that leave those out were written anew, and three faults put into them on the day after passed every test)
test('a moment at which the pixel stood beside the ball is left out by each of the sheet\'s programs, in a zoom and with a turn beside it: none paints anything for it', () => {
  const G = euclidChartGeom('riemann', W, H, {}), near = ballOf(G), c = { id: 0, at: [G.cx, G.cy], R: G.Rpx, P: [G.cx + 60, G.cy - 40] }, ink = () => [0.5, 0.5, 0.5, 1], [n1, n2] = [4, 12], grown = (a) => [[Math.expm1(a), 0, 0], [0, 0, 0], [0, 0, 0]];
  let painted = 0, read = 0; const paint = () => { painted++; return ink(); }, all = [-1e9, -1e9, 1e9, 1e9], told = {
    ...packNear(near), uSize: [W, H], uInvPxScale: [1, 1], uDpr: 1, uRpx: c.R, uCenter: c.at, uOpen: 1, uSoft: 0, uNoJit: 1, uTurn: 0, uUseMip: 0, uHasLinMip: 0, uFrieze: 0, uRosette: [0, 0, 0], uDark: 1, uOverlay: 0, uLinearLight: 1, uDyeOnly: 0, uFinePx: 1, uScaleE: 40, uEuclidParam: [2, 0, 0, 0], uEuclidChart: 2, uZoomAbout: [c.P[0] - near.at[0], near.at[1] - c.P[1]],
    uDye: paint, uLinMip: ink, uChildDye: ink, uChildStars: ink, uSheet: () => { read++; return ink(); }, uSpan: () => { read++; return ink(); }, uDyeRes: 256, uChildRect: [0, 0, 0, 0], uChildDyeRes: 1, uVi0: [1, 0, 0, 0], uVi1: [0, 1, 0, 0], uVi0p: [1, 0, 0, 0], uVi1p: [0, 1, 0, 0], uInv: [1, 0, 0, 1], uSkipSymFold: 1,
    uSheetMap: [0, 0, 1, 1], uSheetBox: all, uSheetZMin: -1e9, uSheetLinear: 1, uSpanBox: all, uSpanN: n1, uSheetOff: [0, 0], uSheetRim: -1,
  };
  for (const [name, program, moments, own] of [
    ['the sheet, read once', 'read', N, (zoom) => ({ uTaps: N, uSheetStepLog: zoom / N, uSheetStep: grown(zoom / N) })],
    ...[['whole', 0], ['by a few of its moments', 8]].map(([how, few]) => [`the second pass, which lays a short exposure ${how}`, 'sum', n1 * n2, (zoom) => ({ uTaps: n2, uSheetStepLog: zoom / (n1 * n2), uSheetStep: grown(zoom / (n1 * n2)), uSpanStride: grown(zoom / n2), uSpanSteps: [n2, 1], uSpanFew: few })]),
    ['the first pass, which lays them in the second sheet', 'span', n1 * n2, (zoom) => ({ uSheetStepLog: zoom / (n1 * n2), uSheetStep: grown(zoom / (n1 * n2)) })],
  ]) {
    const sh = shader(CHART_PROGRAMS[program][1]); read = 0;
    // (px at the ball's edge over the step, as above; and places so near to the edge that it goes over them in the step, half a px from it among them)
    for (const turn of [[0, 0, 0], [0, 40, 0], [-30, 30, 20]]) for (const zoom of [0.08, -0.08, 0.03]) for (const d of [-14, -3, -1, -0.4, 0.2, 0.4, 3, 8, 14]) {
      const [x, y] = placeOf(c, d); painted = 0;
      sh.set({ ...told, ...own(zoom), uZoomLogDelta: zoom, uBallTurn: turn.map((v) => v / moments), uSheetMid: turn.some(Boolean) ? moments / 2 : 0 }); const o = sh.run({ gl_FragCoord: [x, H - y, 0, 1] })?.o;
      assert.ok(painted === 0 && (!o || o.every(Number.isFinite)), `${name}, a zoom by ${zoom} and a turn of ${turn} px, ${d} px outside of the edge: ${painted} moments painted that had no ball under them, ${o}`);
    }
    assert.ok(read > 200, `${name}: ${read} moments on the ball`);
  }
});
