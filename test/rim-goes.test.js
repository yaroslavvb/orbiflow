// The rim of a hyperbolic picture goes with the pattern inside as a hand zooms, or takes the whole picture along: a place that it has crossed since the picture before has as much of the plane as it had for as long as it had it.
// Until Mon 28 Dec 2026 the shutters left out what stood outside of the rim, and cut the picture where the rim stands now (QUEUE.md, item 17, "The outline of a round chart").
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOW_CHART_FS, FLOW_DISC_FAST_FS } from '../src/chain-gl-shaders.js';
import { FLOW_FLUID_H_FS } from '../src/fluid-shaders-flow-h.js';
import { shader } from './_glsl-card.js';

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
      uSrc: picture(c), uSrcFlipY: 0, uSrcLinear: 1, uDstLinear: 1, uCssSize: [W, H], uDstInv: [1 / W, 1 / H], uTaps: N, uJit: [0, 0], uTapsMat: straight ? idle.map(() => [1, 0, 0, 1]) : idle, uApplyRim: 1, uDpr: 1, uChart: c.id,
      uRect: straight ? [W / 2, H - (c.mid ?? 0), 1, 0] : [c.at[0], H - c.at[1], c.R, 0], uSrcRect: [0, 0, 0, 0], uUhp: [H - (c.foot ?? 0), c.S || 1, 1, 0], uLabGen: [0, 0, 0, 0], uLabSpan: [0, 0], uZoomSpan: [0, zoom], uZoomPivot: straight ? [0, 0] : [(c.P[0] - c.at[0]) / c.R, (c.at[1] - c.P[1]) / c.R], uLabGate: [0, 0, 1 / 60, 1], uFast: 1, uTapPhase: 0.5, uRadial: [0, 0, 0, 0],
    });
    return sh.run({ gl_FragCoord: [x, H - y, 0, 1] }).o[3];
  });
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
