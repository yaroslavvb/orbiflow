// Past 16 times the Jets and the Fluid are drawn from the fine window: a texel of the whole grid is many px there. (Found as the pass over the page was read, Sat 26 Dec 2026, Hub #570.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceView } from '../src/device-profile.js';
import { syncHyperbolicChild } from '../src/fluid-display-hyp-child.js';
import { drawHypPicture, planHypPicture, prepareDeepSlide } from '../src/fluid-display-hyp-shut.js';
import '../src/fluid-hyp-zoom-gl.js';   // (the window's flag)
import { stepHypWindow } from '../src/fluid-gl-child-step.js';
import { I3 } from '../src/gl-math.js';
import { chartGeom, unproject } from '../src/chart.js';
import { computeHypChildPlan } from '../src/fluid-child-plan.js';
import { fillFlowTapMatsH } from '../src/fluid-gl-programs.js';
import { FLUID_SHADERS } from '../src/fluid-shaders-display.js';
import { FLOW_FLUID_H_FS } from '../src/fluid-shaders-flow-h.js';
import { HYP_ZOOM_SHADERS } from '../src/fluid-hyp-zoom-shaders.js';
import { shrinkAt, WIN_BAND, WIN_DISC, WIN_UHP } from '../src/fluid-hyp-window.js';
import { DEEP_EXIT_LOG_Z, deepAsChart, deepInPane, deepNear, deepProjectInto, deepUnproject, enterDeepFromChart, exitDeepToChart, stepDeepZoom } from '../src/hyp-deep-zoom.js';
import { apply, fromOrigin, inv, mul, tx } from '../src/hyp.js';
import { genExp, genLog, so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { psuToSO21 } from '../src/vendor/psu.js';
import { shader } from './_glsl-card.js';
import { ONE_SQUARE } from './_fluid-card.js';

/** A matrix of nine as the card has it, by its columns. */
const columns = (m) => [0, 1, 2].map((c) => [m[c], m[3 + c], m[6 + c]]);

/** Anything the display asks of the card, and nothing done. */
const card = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = /^[A-Z_0-9]+$/.test(String(k)) ? 1 : () => null)) });
const attach = { attach: () => 0 };

/** The display and its fine window in a slide at `zoom` times: each frame is exposed over `taps` moments and goes at the pace `mAlphaR`, and, where the shutter has its passes, `flow`, by `px` px; or it is drawn sharp, `shut` false. Gives what a frame shows of the window, how often the window's flow stood still, the last frame's `passes`, the `poses` that its pictures were drawn at, and the `asked`: how often the display was asked for that takes several moments itself. `beyond`: by the rim, and deeper than any chart can tell the slide. */
function slide({ deep, taps, mAlphaR, frames = 20, flow = false, px = 0, shut = true, beyond = false }) {
  let steps = 0, asked = 0; const poses = [];
  const window = { isActive: () => true, halfR: () => 1, blendWeight: () => 1, shownTex: () => attach, dyeRes: 512, step: () => { steps++; return true; }, needsStep: () => false, lastWrittenFbo: () => null, clear() {} };
  const ctx = {
    gl: card(), dev: { gpuClass: 'desktop_high' }, hypZoomGL: window, hypShutFade: 1, mat3Scratch: new Float32Array(9), currentDomain: { walls: [] }, DYE_RES: 512, ...ONE_SQUARE, displayHFastP: { prog: null, u: { uPicToDom: 'pose' } }, hasParallelCompile: false, flowFluidHP: { prog: null, u: {} }, ensureFlowFluidHP: () => (flow ? ctx.flowFluidHP : null), momentsProgram: () => { asked++; return ctx.displayHFastP; },
    ensureShutFbos: () => true, shutSharpFbo: { ...attach, fbo: 1 }, shutTmpFbo: { ...attach, fbo: 2 }, flowTapsBuf: new Float32Array(96), flowLightBuf: new Float32Array(24), syncViewport() {}, domainSeq: 1, lastHypFlow: {}, multiscale: false, simTime: 0,
    readKnob: () => undefined, curShutScale: 1, renderCount: 0, inradiusCosh: 1, MAX_FOLD_STEPS: 8, passCount: 0, setVp() {}, setLastWritten() {}, carrier: () => attach, dyeFbo: { read: attach }, skippedHypChildDt: 0, lastFlowTaps: null, cuspState: null, cuspGL: null, veil: { on: () => false },
  };
  ctx.gl.uniformMatrix3fv = (at, _, m) => { if (at === 'pose') poses.push([...m]); };
  const devNow = ctx.dev, G = { deep: deep ? { mode: 2, nx: 1, ny: 0, h0Px: 17000, kap: 4e-5, vRefPx: 376, logScalePx: 9.3, scalePx: 10800, ...(beyond && { mode: 1, chartId: 0, kap: 5e-7, logZ: 9.6 }) } : null, chartId: 0, Rpx: 400, cx: 600, cy: 400, S: 400, y0: 800, cosA: 1, sinA: 0, originScale: 200 };
  const frame = { devNow, G, W: 1200, H: 800, wPx: 1200, hPx: 800, wholePx: 960000, wholeDpr: 1, cx: 600, cy: 400, Rpx: 400, curDpr: 1, args: {}, dark: true, chart: 'disc', uhpAngle: 0, before: { M: tx(px / 10800), travel: 0.001 }, shut, shutOpen: 2, shutStep: 1, shutFrames: 2, stepBeforePx: 0, useFastShutter: true, fastTouchShut: false, tapCap: 8, nTaps: taps, tierR: 0, mAlphaR, baseShutScale: 1, leastShutScale: 1, farShutScale: 1, turnVal: 0, playing: false, shutFilter: 0, picToDom: { M: I3 } };
  const F = { M: I3, hypChildOn: true, shownDyeFbo: attach, linMipObjH: null, didMip: false, showCusps: false, wallCount: 0, drawVerts: 3, meshMode: 0, meshR: 0, meshYMax: 800, mainOutFbo: null };
  const shown = [];
  for (let i = 0; i < frames; i++) {
    ctx.lastShut = { taps, open: 2 };
    stepHypWindow(ctx, null, { devNow, childDt: 1 / 60, tierNow: 0, mAlpha: mAlphaR, playOrPaint: false, velOnly: false, cuspsOn: false, cuspCount: 0, forceStep: false, dyeOnly: false, kIters: 10, childIters: 10, parts: 1 });
    planHypPicture(ctx, frame, F); prepareDeepSlide(ctx, frame); drawHypPicture(ctx, frame, F); ctx.renderCount++; shown.push(ctx.lastHypEffBlend);
  }
  return { shown, stood: frames - steps, passes: ctx.lastFlowTaps, poses, asked };
}

// A slide there is exposed in one pass, moment by moment. From six moments on, or at the pace of a flick, that pass faded the window out, and what is not shown stood still: as the run slowed the window came back with the ink of
// a quarter of a second before, the picture went back, and it leapt to the right place with the next zoom (3333's Jets at 62 times, 45 of 255 of its light in one frame).
test('past 16 times a slide, however fast, keeps the fine window whole in the picture, and its flow goes on', () => {
  for (const [taps, mAlphaR] of [[8, 1], [7, 0.6], [6, 0.2], [4, 1]]) {
    const { shown, stood, asked, passes } = slide({ deep: true, taps, mAlphaR, px: 40 });
    assert.deepEqual([asked, passes.n1], [20, taps], 'it takes the moments itself');
    assert.deepEqual([Math.min(...shown), stood], [1, 0], `${taps} moments at the pace ${mAlphaR}: ${shown.map((x) => x.toFixed(2)).join(' ')} of the window, which stood still in ${stood} frames`);
  }
});

// The frame of the camera stands on the rim, and from 16 windows away its numbers are some 50: of what single precision keeps of them a px was the last digit, and a texel of the fine window is less than a px. So the card is told the
// window about the middle of the picture (deepNear).
test('past 16 times the card finds a pixel\'s place in the fine window to a tenth of its texel, by the shader\'s own words, in all four charts, far from the rim and near it', () => {
  const sh = shader(FLUID_SHADERS.DISPLAY_H_FS), [W, H] = [1200, 800], modes = new Set(); let worst = 0;
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const away of chart === 'disc' || chart === 'klein' ? [0, 0.3, 0.7, 0.93] : [0]) {
    const G = chartGeom(chart, W, H, 0, 16.5), out = away * G.Rpx, turn = 0.6;
    if (away) { G.cx = W / 2 - out * Math.sin(turn); G.cy = H / 2 - out * Math.cos(turn); }
    let d = enterDeepFromChart(G, W, H, Math.log(16.5)).deep;
    for (const z of [16.5, 30, 45, 90, 700]) {
      d = stepDeepZoom(d, W, H, Math.log(z) - d.logZ, W / 2, H / 2, G.RpxBase, G.SBase).deep; modes.add(d.mode);
      const g = { ...G, deep: d }, plan = computeHypChildPlan(chart, { W, H, zoom: z, G: g }), half = plan.winHalf || [plan.wantHalfR, plan.wantHalfR], near = deepNear(d, W, H), at = `${chart}, ${away} of the way out, ${z} times (camera ${d.mode})`;
      sh.set({ uDeepAxis: [d.nx, d.ny, d.mode, 0], uDeepRim: [d.h0Px, d.kap, d.vRefPx, d.mode === 2 ? d.scalePx : 0], uSize: [W, H], uHypChildNear: near.vRef, uHypChildInvC: columns(mul(plan.Cinv, near.S)) });
      for (const [x, y] of [[600, 400], [3.5, 5.5], [1190.5, 40.5], [22.5, 780.5], [900.5, 611.5]]) {
        const there = deepUnproject(d, W, H, x, y); if (!there) continue;
        const on = (q) => (plan.winMode === 1 ? [q[0] / (q[2] - q[1]), 1 / (q[2] - q[1])] : [q[0] / (1 + q[2]), q[1] / (1 + q[2])]);
        const q = sh.call('screenToWindowH', [x, y], G.chartId, [0, 1, 1, 0], [0, 0], 1), by = plan.winMode === 1 ? sh.call('hypToLocalUhpH', q) : on(q), is = on(apply(plan.Cinv, there.p));
        const off = Math.max(Math.abs(by[0] - is[0]) / (2 * half[0] / 2560), Math.abs(by[1] - is[1]) / (2 * half[1] / 2560)); worst = Math.max(worst, off);
        assert.ok(off < 0.1, `${at}: the pixel ${x}, ${y} is read ${off.toFixed(2)} texels aside`);
      }
    }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]);
});

/** A picture whose middle stands `h0` px inside of the rim of a round chart, which lies towards `turn`, at `z` times: past 16 with the deep camera, zoomed in at the rim's nearest point. */
function byTheRim(chart, z, h0, turn, W, H) {
  const G = chartGeom(chart, W, H, 0, Math.min(z, 16)), far = G.Rpx - h0; G.cx = W / 2 - far * Math.cos(turn); G.cy = H / 2 - far * Math.sin(turn);
  if (z <= 16) return G;
  const d = enterDeepFromChart(G, W, H, Math.log(16)).deep; return { ...G, deep: stepDeepZoom(d, W, H, Math.log(z / 16), W / 2 + d.nx * d.h0Px, H / 2 + d.ny * d.h0Px, G.RpxBase, G.SBase).deep };
}

// The window went on shrinking with the picture. A stream has a sharp side where its nozzle stands in the window, and what comes from beyond is the piece's ink, soft: from 100 times on the sides of 3333's streams were two and three times as wide
// after two seconds of rest as they had been before the window was there at 16. (Found as the pass over the page was read, Sat 26 Dec 2026, Hub #570.)
test('past 16 times the fine window has no less of the plane than at 16, up to half a unit to its longer side, in all four charts, far from the rim and near it', () => {
  const [W, H] = [1200, 800];
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const away of chart === 'disc' || chart === 'klein' ? [0, 0.3, 0.7, 0.93] : [0]) {
    const G = chartGeom(chart, W, H, 0, 15.9), units = (g, z) => { const p = computeHypChildPlan(chart, { W, H, zoom: z, G: g }); return Math.max(...(p.winHalf || [p.wantHalfR])) / shrinkAt(p.winMode, ...(p.winCenter || [0, 0])); };
    if (away) { G.cx = W / 2 - away * G.Rpx * Math.sin(0.6); G.cy = H / 2 - away * G.Rpx * Math.cos(0.6); }
    const was = Math.min(0.5, units(G, 15.9)); let d = enterDeepFromChart(G, W, H, Math.log(15.9)).deep;
    for (const z of [16.5, 25, 60, 200, 2000]) {
      d = stepDeepZoom(d, W, H, Math.log(z) - d.logZ, W / 2, H / 2, G.RpxBase, G.SBase).deep; const now = units({ ...G, deep: d }, z);
      assert.ok(now > (chart === 'klein' ? 0.7 : 0.9) * was && (now < 0.55 || z < 60), `${chart}, ${away} of the way out, ${z} times (camera ${d.mode}): the window is ${now.toFixed(3)} units to either side, and was ${was.toFixed(3)}`);   // (out in Klein's disc the picture is long across the way to the rim, and the camera far inside draws it round)
    }
  }
});

// By the rim the window's reach was asked of nine places across the picture, and the last of them in the plane may stand 150 px from the rim: as the zoom passed 16 the window left a strip of 80 to 120 px along the rim to the piece's ink, and what a
// finger painted there with the Fluid changed its colour along a straight line. (As above.)
test('past 16 times the fine window reaches as near to the rim as at 16, in the disc and in Klein\'s', () => {
  const [W, H] = [1200, 800];
  for (const chart of ['disc', 'klein']) for (const h0 of [-162, 60, 300]) for (const turn of h0 < 0 ? [0] : [0, 0.7, -2]) {
    const reach = (z) => {
      const G = byTheRim(chart, z, h0, turn, W, H), p = computeHypChildPlan(chart, { W, H, zoom: z, G }); assert.ok(p.visible !== false && p.winMode === 1, `${chart}, ${h0}, ${turn}, ${z} times`);
      for (let off = 1; off < 400; off++) {                                    // (the nearest place in the window, along the way to the rim's nearest point)
        const x = W / 2 + Math.cos(turn) * (h0 - off), y = H / 2 + Math.sin(turn) * (h0 - off); if (!(x > 0 && x < W && y > 0 && y < H)) continue;
        const at = unproject(G, x, y), q = at && apply(p.Cinv, at.p), w = q && [q[0] / (q[2] - q[1]), 1 / (q[2] - q[1])];
        if (w && [0, 1].every((i) => Math.abs(w[i] - p.winCenter[i]) < p.winHalf[i])) return off;
      }
      return Infinity;
    };
    const was = reach(15.9); for (const [z, more] of [[16.1, 10], [105, 25], [1000, 25]]) assert.ok(reach(z) <= was + more, `${chart}, the middle ${h0} px inside of a rim that lies towards ${turn}, ${z} times: the window ends ${reach(z)} px from the rim, and at 15.9 times ${was}`);
  }
});

/** Where the display asks a fine window to stand that lies already (`mode`: its chart, 1 the rim's half-plane; null for one that is not there yet), over the picture G at z times. */
function askedOf(chart, G, z, mode, W, H) {
  let asked = null;
  const window = { isReady: () => true, isWhole: () => true, pollReady: () => true, isActive: () => true, winInfo: () => ({ mode }), syncWindow: (_, opts) => { asked = opts; return true; } };
  const ctx = { dev: deviceView(), hypZoomGL: window, ensureHypZoomGL: () => window, currentDomain: { kind: 'H', key: '3333', walls: [] }, DYE_RES: 1024, ...ONE_SQUARE, MAX_FOLD_STEPS: 8, simTime: 0, lastStepDt: 1 / 60, renderCount: 9, jetRadius: 0.02, pendingTransitions: [], setVp() {}, carrier: () => null, dyeFbo: { read: null } };
  syncHyperbolicChild(ctx, { devNow: ctx.dev, W, H, chart, uhpAngle: 0, zoom: z, G, curDpr: 1, wholeDpr: 1, tierR: 0, zooming: false, shut: false, args: {} }, I3, false);
  return asked;
}

test('past 16 times the display lets a fine window stay as it lies near the border of the rim\'s half-plane, and in the half-plane it stands by the camera, over the picture\'s upper part', () => {
  const [W, H] = [1200, 800];
  for (const chart of ['disc', 'klein']) for (const [out, lies] of [[0.4, [0, 0, 0, 0]], [0.6, [0, 1, 0, 1]], [0.7, [1, 1, 1, 1]]]) for (const [i, mode] of [WIN_DISC, WIN_UHP, WIN_BAND, null].entries()) {
    const away = chart === 'klein' ? (2 * out) / (1 + out * out) : out, G = chartGeom(chart, W, H, 0, 16); G.cx = W / 2 - 0.9 * away * G.Rpx; G.cy = H / 2 + Math.sqrt(0.19) * away * G.Rpx;
    const deep = stepDeepZoom(enterDeepFromChart(G, W, H, Math.log(16)).deep, W, H, Math.log(40 / 16), W / 2, H / 2, G.RpxBase, G.SBase).deep, { winMode } = askedOf(chart, { ...G, deep }, 40, mode, W, H);
    assert.equal(winMode, lies[i], `${chart}, ${away.toFixed(2)} of the way out: a window ${mode === null ? 'that is not there yet' : mode === WIN_UHP ? 'by the rim' : 'far inside'} is asked for ${winMode ? 'by the rim' : 'far inside'}`);
  }
  const G = chartGeom('uhp', W, H, 0, 16.5);
  for (const [h0Px, most] of [[200, 0.7], [1000, 0.35]]) {
    const deep = stepDeepZoom({ ...enterDeepFromChart(G, W, H, Math.log(16.5)).deep, h0Px }, W, H, Math.log(100 / 16.5), W / 2, H / 2 + h0Px, G.RpxBase, G.SBase).deep, { Cinv, wantHalfR } = askedOf('uhp', { ...G, deep }, 100, 0, W, H);
    for (const [x, y] of [[600, 20], [40, 20], [1160, 20], [60, 250], [1140, 250], [600, 330]]) { const q = apply(Cinv, deepUnproject(deep, W, H, x, y).p), far = Math.max(Math.abs(q[0]), Math.abs(q[1])) / (1 + q[2]); assert.ok(far < wantHalfR && wantHalfR < most, `the rim ${h0Px} px under the middle: the place ${x}, ${y} lies ${far.toFixed(2)} from the window's middle, and its half is ${wantHalfR.toFixed(2)}`); }
  }
});

test('past 16 times a slide is exposed in the shutter\'s passes over the one sharp picture, this frame\'s own, with the fine window in it', () => {
  const { shown, stood, passes, poses } = slide({ deep: true, taps: 8, mAlphaR: 1, flow: true, px: 40 });
  assert.deepEqual(poses, Array(20).fill(I3), 'the sharp picture is drawn at another moment, whose pose is one of the chart\'s frame');
  assert.ok(passes.passes >= 2 && passes.effective >= 20 && !passes.jitter && Math.abs(passes.tentTravel - 40) < 2, JSON.stringify(passes)); assert.deepEqual([Math.min(...shown), stood], [1, 0]);
});

test('a step of less than a pixel can show is drawn sharp, without the passes and without the display that takes the moments itself', () => {
  for (const flow of [true, false]) for (const [px, isSeen] of [[0, false], [0.1, false], [1, true]]) {
    const { asked, passes } = slide({ deep: true, taps: 8, mAlphaR: 0, flow, px });
    assert.deepEqual([asked > 0, passes.effective > 1], [isSeen && !flow, isSeen], `${px} px, ${flow ? 'with' : 'without'} the passes: ${JSON.stringify(passes)}`);
  }
});

// (Mon 28 Dec 2026: at 15,000 times by the rim the first drag of a visit had 40 pictures of one moment each, and then a stand of 333 ms, for that display's program was made by the hand that asked for it)
test('deeper than any chart can tell a slide to the passes, the display that takes the moments itself is asked for while the picture still stands; where the passes have it, and above 16 times, nobody asks', () => {
  assert.deepEqual([{ beyond: true }, {}, { deep: false }].map((how) => slide({ deep: true, taps: 0, mAlphaR: 0, shut: false, flow: true, ...how }).asked), [20, 0, 0]);
});

test('a picture that is drawn sharp keeps the fine window whole, at whatever pace the hand goes', () => {
  for (const deep of [false, true]) assert.deepEqual(new Set(slide({ deep, taps: 0, mAlphaR: 1, shut: false }).shown), new Set([1]), deep ? 'past 16 times' : 'before 16 times');
});

// The passes of the shutter carry the whole picture by one motion of its chart, and past 16 times the chart is told with its rim where it stands (deepAsChart). Until Sat 26 Dec 2026 a slide there was exposed in eight moments, and the
// fine window in none. And a place was held to 0.9995 of the disc's radius squared: that is a px and a half from the rim at 16 times, 28 px at 300 and 94 at 1,000, and in each picture of a drag all that lay nearer gave way to flat bars.
test('past 16 times a slide goes in the shutter\'s passes the way that the camera shows it going, by the shader\'s own words, in all four charts, far from the rim, near it and up to it', () => {
  const [W, H] = [1200, 800], sh = shader(FLOW_FLUID_H_FS), modes = new Set(), here = [0, 0, 0]; let read = null, near = 0;
  sh.set({ uSrc: Object.assign((uv) => { read ??= [uv[0] * W, (1 - uv[1]) * H]; return [0.5, 0.5, 0.5, 1]; }, { size: [W, H] }), uCssSize: [W, H], uDstBox: [W, H, 0, 0], uDstInv: [1 / W, 1 / H], uSrcScale: [1, 1], uDpr: 1, uTaps: 1, uFirstSpan: 1, uSrcLinear: 1, uDstLinear: 1 });
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const away of chart === 'disc' || chart === 'klein' ? [0, 0.3, 0.7, 0.93, 'rim'] : [0, 'rim']) for (const z of [17, 90, 1000]) {
    // (a picture so far out in its chart at 16 times, and zoomed about its middle; or with the rim in it, 200 px from the middle, and zoomed about the place there)
    const G = chartGeom(chart, W, H, 0, 16.5), round = chart === 'disc' || chart === 'klein', byRim = away === 'rim', out = byRim ? G.Rpx - 200 : away * G.Rpx, turn = 0.6;
    if (away && round) { G.cx = W / 2 - out * Math.sin(turn); G.cy = H / 2 - out * Math.cos(turn); }
    let d = enterDeepFromChart(G, W, H, Math.log(16.5)).deep; if (byRim && !round) d = { ...d, h0Px: 200 };
    d = stepDeepZoom(d, W, H, Math.log(z) - d.logZ, W / 2 + (byRim ? d.nx * d.h0Px : 0), H / 2 + (byRim ? d.ny * d.h0Px : 0), G.RpxBase, G.SBase).deep; modes.add(d.mode);
    const { G: g, T } = deepAsChart({ ...G, deep: d }, W, H), strip = g.chartId === 1 || g.chartId === 4, at = `${chart}, ${byRim ? 'by the rim' : `${away} of the way out`}, ${z} times (camera ${d.mode})`;
    sh.set({ uChart: g.chartId, uRect: [g.cx, H - g.cy, strip ? 1 : g.Rpx, 0], uUhp: [H - g.y0, g.S, g.cosA, g.sinA] });
    const from = [W / 2 - (byRim ? 100 * d.nx : 0), H / 2 - (byRim ? 100 * d.ny : 0)], rim = byRim ? [2, 10, 40, 90].map((off) => [W / 2 + d.nx * (200 - off) + 60 * d.ny, H / 2 + d.ny * (200 - off) - 60 * d.nx]) : [];
    for (const way of [0.1, 1.7]) {
      const a = deepUnproject(d, W, H, ...from), b = deepUnproject(d, W, H, from[0] + 40 * Math.cos(way), from[1] + 40 * Math.sin(way)), S = mul(fromOrigin(b.p), inv(fromOrigin(a.p)));
      const X = genLog(so21StepToPSU(mul(inv(T), mul(S, T))), 1), taps = new Float32Array(96); fillFlowTapMatsH(taps, X, 0, 2, 1, strip, g.cosA, g.sinA);   // (one moment, a whole step ago)
      sh.set({ uTapsMat: Array.from({ length: 24 }, (_, j) => [...taps.slice(4 * j, 4 * j + 4)]) });
      for (const [x, y] of [[600.5, 400.5], [90.5, 70.5], [1100.5, 90.5], [150.5, 720.5], [1000.5, 700.5], ...rim]) {
        const p = deepUnproject(d, W, H, x, y); if (!p) continue;
        deepProjectInto(d, W, H, apply(S, p.p), here); if (!(here[0] > 1 && here[0] < W - 1 && here[1] > 1 && here[1] < H - 1)) continue;
        read = null; sh.run({ gl_FragCoord: [x, H - y, 0, 1] }); near += byRim;
        const off = read ? Math.hypot(read[0] - here[0], read[1] - here[1]) : Infinity;
        assert.ok(off < (byRim ? 0.05 + z / 250 : 0.05), `${at}: what stood at ${here[0].toFixed(2)}, ${here[1].toFixed(2)} and is now at ${x.toFixed(1)}, ${y.toFixed(1)} is read ${off.toFixed(2)} px aside`);
      }
    }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]); assert.ok(near >= 90, `${near} places by the rim`);
});

// Two fingers that slide zoom a little too, and a pinch slides. Past 16 times such a picture was exposed along its zoom alone until Mon 28 Dec 2026, and a slide by 20 px a picture with a zoom by a thousandth in it stood sharp.
test('past 16 times a slide beside a zoom is exposed along the way of both, as the display hands it to the shader and by the shader\'s own words, in all four charts, far from the rim and near it', () => {
  const [W, H] = [1200, 800], sh = shader(FLOW_FLUID_H_FS), here = [0, 0, 0], told = {}, modes = new Set(), ways = new Set(); let seen = 0;
  const run = (frame, M) => {
    const gl = card(), u = new Proxy({}, { get: (_, name) => ({ name }) }), told2 = (loc, ...v) => { if (loc?.name) told[loc.name] = v.length === 1 && v[0]?.length ? [...v[0]] : v.length === 1 ? v[0] : v; };
    for (const k of ['uniform1i', 'uniform1f', 'uniform2f', 'uniform3f', 'uniform4f', 'uniform1fv', 'uniform2fv', 'uniform4fv']) gl[k] = told2;
    const ctx = {
      gl, dev: { gpuClass: 'desktop_high' }, hypZoomGL: null, hypShutFade: 1, mat3Scratch: new Float32Array(9), currentDomain: { walls: [] }, DYE_RES: 512, ...ONE_SQUARE, displayHFastP: { prog: null, u: {} }, hasParallelCompile: false, flowFluidHP: { prog: null, u }, ensureFlowFluidHP: () => ctx.flowFluidHP, ensureDisplayHP: () => ctx.displayHFastP,
      ensureShutFbos: () => true, shutSharpFbo: { ...attach, fbo: 1 }, shutTmpFbo: { ...attach, fbo: 2 }, flowTapsBuf: new Float32Array(96), flowLightBuf: new Float32Array(24), syncViewport() {}, domainSeq: 1, lastHypFlow: {}, multiscale: false, simTime: 0,
      readKnob: () => undefined, curShutScale: 1, renderCount: 0, inradiusCosh: 1, MAX_FOLD_STEPS: 8, passCount: 0, setVp() {}, setLastWritten() {}, carrier: () => attach, dyeFbo: { read: attach }, lastFlowTaps: null, cuspState: null, cuspGL: null, veil: { on: () => false },
    };
    const F = { M, hypChildOn: false, shownDyeFbo: attach, linMipObjH: null, didMip: false, showCusps: false, wallCount: 0, drawVerts: 3, meshMode: 0, meshR: 0, meshYMax: H, mainOutFbo: null };
    planHypPicture(ctx, frame, F); drawHypPicture(ctx, frame, F);
    return ctx.lastFlowTaps;
  };
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const away of [0, 0.7, 'rim']) for (const z of [17, 90, 1000]) for (const zoom of [0.04, -0.03, 0.001]) {
    const G = chartGeom(chart, W, H, 0, 16.5), round = chart === 'disc' || chart === 'klein', byRim = away === 'rim', out = byRim ? G.Rpx - 200 : away * G.Rpx; if (!round && away === 0.7) continue;
    if (round) { G.cx = W / 2 - out * Math.sin(0.6); G.cy = H / 2 - out * Math.cos(0.6); }
    let d = enterDeepFromChart(G, W, H, Math.log(16.5)).deep; if (byRim && !round) d = { ...d, h0Px: 200 };
    d = stepDeepZoom(d, W, H, Math.log(z) - d.logZ, W / 2 + (byRim ? d.nx * d.h0Px : 0), H / 2 + (byRim ? d.ny * d.h0Px : 0), G.RpxBase, G.SBase).deep; modes.add(d.mode);
    // (the plane slides by 20 px, and the zoom is about a place beside the middle)
    const from = [W / 2 - (byRim ? 100 * d.nx : 0), H / 2 - (byRim ? 100 * d.ny : 0)], a = deepUnproject(d, W, H, ...from), b = deepUnproject(d, W, H, from[0] + 19, from[1] - 7), S = mul(fromOrigin(b.p), inv(fromOrigin(a.p))), P = [from[0] + 90, from[1] + 50], at = `${chart}, ${byRim ? 'by the rim' : `${away} of the way out`}, ${z} times (camera ${d.mode}), a zoom by ${zoom}`;
    const frame = { devNow: { gpuClass: 'desktop_high' }, G: { ...G, deep: d }, W, H, wPx: W, hPx: H, wholePx: W * H, wholeDpr: 1, cx: G.cx, cy: G.cy, Rpx: G.Rpx, curDpr: 1, args: {}, dark: true, chart, uhpAngle: 0, before: { M: S, travel: 0.001, zoomLogDelta: zoom, zoomOffsetX: W / 2 - P[0], zoomOffsetY: H / 2 - P[1] }, shut: true, shutOpen: 2, shutStep: 1, shutFrames: 2, stepBeforePx: 0, useFastShutter: true, fastTouchShut: false, tapCap: 8, nTaps: 8, tierR: 0, mAlphaR: 0.5, baseShutScale: 1, leastShutScale: 1, farShutScale: 1, turnVal: 0, playing: false, shutFilter: 0, picToDom: { M: I3 } };
    for (const k of Object.keys(told)) delete told[k];
    const passes = run(frame, I3), X = genLog(so21StepToPSU(S), 1); ways.add(passes.passes);
    if (passes.jitter) { assert.ok(z === 1000 && byRim, `${at}: ${JSON.stringify(passes)}`); continue; }   // (its chart is too large for the card's numbers: each moment is folded by itself)
    const n = told.uTaps, fours = Array.from({ length: 24 }, (_, j) => told.uTapsMat.slice(4 * j, 4 * j + 4)), places = Object.assign((uv) => [uv[0] * W, (1 - uv[1]) * H, 0, 1], { size: [W, H] });
    sh.set({ ...told, uSrc: places, uTapsMat: fours, uBandReads: Array(4).fill([0, 0]), uSrcLinear: 1, uDstLinear: 1, uSrcFlipY: 0, uDeepAxis: [0, 0, 0, 0], uFromSharp: 0, uTapW: told.uTapW || Array(24).fill(1), uShaped: told.uShaped || 0 });
    for (const [x, y] of [[600.5, 400.5], [220.5, 150.5], [980.5, 190.5], [250.5, 640.5], [930.5, 620.5], ...(byRim ? [[W / 2 + 150 * d.nx, H / 2 + 150 * d.ny]] : [])]) {
      // (where the pixel's place was at each moment of the last pass, in this picture: the zoom undone, and then the slide)
      let sx = 0, sy = 0, sum = 0, all = true;
      for (let j = 0; j < n; j++) {
        const t = ((j + 0.5) / n) * passes.steps, f = Math.exp(zoom * t), p = deepUnproject(d, W, H, P[0] + f * (x - P[0]), P[1] + f * (y - P[1])), w = told.uShaped ? told.uTapW[j] : 1; if (!p) { all = false; break; }
        deepProjectInto(d, W, H, apply(psuToSO21(genExp(X, t)), p.p), here); if (!(here[0] > 2 && here[0] < W - 2 && here[1] > 2 && here[1] < H - 2)) { all = false; break; }
        sx += w * here[0]; sy += w * here[1]; sum += w;
      }
      if (!all) continue;
      const { o } = sh.run({ gl_FragCoord: [x, H - y, 0, 1] }), off = Math.hypot(o[0] - sx / sum, o[1] - sy / sum); seen++;
      assert.ok(off < 0.3 + z / 800, `${at}: at ${x}, ${y} the moments stand about ${(sx / sum).toFixed(1)}, ${(sy / sum).toFixed(1)}, and are read about ${o[0].toFixed(1)}, ${o[1].toFixed(1)}: ${off.toFixed(2)} px aside`);
    }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]); assert.ok(seen > 200, `${seen} places`);
});

// The camera keeps the chart's radius of its last zoom, and on the band the way that the strip lay as it went in; the pane may be another size since: a window made low, an iPad turned round or with another app beside it, a phone turned round in the
// whole screen. Told by the pane's own radius the picture was smeared aside of its way there, and in a pane of less than half the size, about the middle of the disc, it lay outside of the disc that was told: the
// last pass threw all of it away, and every picture of a drag and of Play was blank. (Found as the joined tree of the pass was read, Sat 26 Dec 2026, Hub #570.)
test('past 16 times, in a pane that has another size since the last zoom, a slide goes in the shutter\'s passes the way that the camera shows it going, and none of the picture is thrown away', () => {
  const sh = shader(FLOW_FLUID_H_FS), here = [0, 0, 0]; let read = null, size = [1, 1], seen = 0, turned = 0;
  sh.set({ uSrc: Object.assign((uv) => { read ??= [uv[0] * size[0], (1 - uv[1]) * size[1]]; return [0.5, 0.5, 0.5, 1]; }, { size: [1200, 800] }), uSrcScale: [1, 1], uDpr: 1, uTaps: 1, uFirstSpan: 1, uSrcLinear: 1, uDstLinear: 1, uApplyRim: 1 });
  for (const chart of ['disc', 'klein', 'band']) for (const away of [0, 0.5, 0.93]) for (const [[W0, H0], ...sizes] of [[[1376, 894], [1376, 894], [683, 894], [438, 894], [1376, 420], [894, 1376]], [[443, 771], [443, 771], [771, 360], [330, 330]]]) {
    const G = chartGeom(chart, W0, H0, 0, 16.5), at0 = [W0 / 2, H0 / 2];
    if (chart !== 'band') { G.cx -= away * G.Rpx * Math.sin(0.6); G.cy -= away * G.Rpx * Math.cos(0.6); }
    let d = enterDeepFromChart(G, W0, H0, Math.log(16.5)).deep; if (chart === 'band') d = { ...d, h0Px: (1 - away) * d.h0Px };
    d = stepDeepZoom(d, W0, H0, Math.log(22 / 16.5), ...at0, G.RpxBase, G.SBase).deep;
    for (const [W, H] of sizes) {
      const told = deepAsChart({ ...chartGeom(chart, W, H, 0, 22), deep: d }, W, H), at = `${chart}, ${away} of the way out, the pane ${W0} x ${H0} and now ${W} x ${H}`; size = [W, H];
      if (!told) { assert.ok(chart === 'band' && (H > W) !== (H0 > W0), `${at}: it has no chart`); turned++; continue; }   // (eight moments then, each folded by the camera itself)
      const { G: g, T } = told, strip = g.chartId === 1 || g.chartId === 4, taps = new Float32Array(96);
      sh.set({ uChart: g.chartId, uRect: [g.cx, H - g.cy, strip ? 1 : g.Rpx, 0], uUhp: [H - g.y0, g.S, g.cosA, g.sinA], uBandUp: g.upright ? 1 : 0, uCssSize: [W, H], uDstBox: [W, H, 0, 0], uDstInv: [1 / W, 1 / H] });
      for (const way of [0.1, 1.7]) {
        const a = deepUnproject(d, W, H, W / 2, H / 2), b = deepUnproject(d, W, H, W / 2 + 40 * Math.cos(way), H / 2 + 40 * Math.sin(way)), S = mul(fromOrigin(b.p), inv(fromOrigin(a.p)));
        fillFlowTapMatsH(taps, genLog(so21StepToPSU(mul(inv(T), mul(S, T))), 1), 0, 2, 1, strip, g.cosA, g.sinA);   // (one moment, a whole step ago)
        sh.set({ uTapsMat: Array.from({ length: 24 }, (_, j) => [...taps.slice(4 * j, 4 * j + 4)]) });
        for (const [u, v] of [[0.5, 0.5], [0.1, 0.12], [0.9, 0.14], [0.14, 0.88], [0.85, 0.86]]) {
          const x = Math.floor(u * W) + 0.5, y = Math.floor(v * H) + 0.5, p = deepUnproject(d, W, H, x, y); if (!p) continue;
          read = null; const drawn = sh.run({ gl_FragCoord: [x, H - y, 0, 1] }); assert.ok(drawn, `${at}: nothing is drawn at ${x}, ${y}`);
          deepProjectInto(d, W, H, apply(S, p.p), here); if (!(here[0] > 1 && here[0] < W - 1 && here[1] > 1 && here[1] < H - 1)) continue;
          const off = Math.hypot(read[0] - here[0], read[1] - here[1]); seen++; assert.ok(off < 0.05, `${at}: what stood at ${here[0].toFixed(1)}, ${here[1].toFixed(1)} and is now at ${x}, ${y} is read ${off.toFixed(1)} px aside`);
        }
      }
    }
  }
  assert.ok(seen > 400 && (turned === 0 || turned === 15), `${seen} places, and ${turned} panes with no chart`);
});

// Until the next step of a zoom the camera kept the radius of the pane before, and that step took the new one: the picture leapt, by 846 px on a laptop that had gone to the whole screen at 22 times, and on an iPad with another app beside
// it, a third of the screen for the page, no place of the disc was left in the pane. (Found with the one above, Sat 26 Dec 2026, Hub #570; older than the pass.)
test('past 16 times the camera goes with the pane: what stood in the middle stands there, and the first step of a zoom after it is a zoom of the screen, in all four charts', () => {
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const away of [0, 0.5]) for (const [[W0, H0], [W, H]] of [[[1376, 894], [1376, 894]], [[1705, 850], [1705, 1080]], [[1376, 894], [683, 894]], [[1376, 894], [438, 894]], [[438, 894], [1376, 894]], [[860, 412], [412, 860]]]) for (const z of [17, 22, 200]) {
    const G = chartGeom(chart, W0, H0, 0, 16.5); if (chart === 'disc' || chart === 'klein') { G.cx -= away * G.Rpx * Math.sin(0.6); G.cy -= away * G.Rpx * Math.cos(0.6); }
    let d0 = enterDeepFromChart(G, W0, H0, Math.log(16.5)).deep; if (chart === 'band') d0 = { ...d0, h0Px: (1 - away) * d0.h0Px };
    d0 = stepDeepZoom(d0, W0, H0, Math.log(z / 16.5), W0 / 2, H0 / 2, G.RpxBase, G.SBase).deep;
    const N = chartGeom(chart, W, H, 0, z), unit = chart === 'band' ? N.SBase : N.RpxBase, d = deepInPane(d0, unit, !!N.upright), at = `${chart}, ${away} of the way out, ${z} times, ${W0} x ${H0} and now ${W} x ${H} (camera ${d0.mode})`;
    if (W === W0 && H === H0) assert.equal(d, d0, `${at}: it is the same camera`);
    const was = deepUnproject(d0, W0, H0, W0 / 2, H0 / 2).p, is = deepUnproject(d, W, H, W / 2, H / 2).p; is.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 1e-6 * was[2], `${at}: another place stands in the middle`));
    const f = 1.02, { deep, S_picToOld: S } = stepDeepZoom(d, W, H, Math.log(f), W / 2, H / 2, N.RpxBase, N.SBase), old = [0, 0, 0];
    for (const [u, v] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.2], [0.2, 0.9]]) {
      const x = u * W, y = v * H, q = deepUnproject(deep, W, H, x, y); if (!q) { assert.ok(away > 0 && u !== 0.5, `${at}: nothing at ${x}, ${y}`); continue; }
      deepProjectInto(d, W, H, apply(S, q.p), old); const off = Math.hypot(old[0] - (W / 2 + (x - W / 2) / f), old[1] - (H / 2 + (y - H / 2) / f)); assert.ok(off < 0.05, `${at}: ${x.toFixed(0)}, ${y.toFixed(0)} comes from ${off.toFixed(1)} px beside its place`);
    }
  }
});

// Far inside a strip the camera stands upright on the screen, and the way to the strip's edge is kept for the way out alone. As that was turned with the pane and the picture was not, a phone that had gone to the whole window at 40 times, and an iPad
// turned round at 60, came out again with the pattern across the strip, a quarter round from the line that it repeats along. (Found as the last of the pass was read, Sat 26 Dec 2026, Hub #570.)
test('a pane that turns while the picture is past 16 times in a strip: on the way out the pattern lies along its strip again, however far in it was', () => {
  const geom = (W, H) => chartGeom('band', W, H, 0, 1), fit = (d, W, H) => deepInPane(d, geom(W, H).SBase, !!geom(W, H).upright), inside = new Set();
  for (const [[W0, H0], [W, H]] of [[[421, 421], [443, 771]], [[443, 771], [421, 421]], [[1376, 894], [894, 1376]], [[894, 1376], [1376, 894]], [[443, 771], [771, 443]], [[1705, 850], [1705, 1080]]]) for (const z of [17, 22, 40, 60, 300]) for (const [x, y] of [[0.5, 0.5], [0.3, 0.6]]) {
    const { deep, T_enter } = enterDeepFromChart(chartGeom('band', W0, H0, 0, 16), W0, H0, Math.log(16)); let d = fit(deep, W0, H0), way = inv(T_enter);
    const to = (log, w, h) => { const n = Math.ceil(Math.abs(log - d.logZ) / 0.05), by = (log - d.logZ) / n; for (let i = 0; i < n; i++) { const s = stepDeepZoom(d, w, h, by, x * w, y * h, geom(w, h).RpxBase, geom(w, h).SBase); way = mul(inv(s.S_picToOld), way); d = fit(s.deep, w, h); } };
    to(Math.log(z), W0, H0); inside.add(d.mode); d = fit(d, W, H); to(DEEP_EXIT_LOG_Z - 1e-9, W, H);
    // (the strip's own line, by its unit normal: it lies level where that points straight up)
    const n = apply(mul(inv(exitDeepToChart(d, W, H, geom(W, H).RpxBase, geom(W, H).SBase).T_exit), way), [0, 1, 0]), turn = (Math.atan2(n[0], n[1]) * 180) / Math.PI;
    assert.ok(Math.abs(turn) < 0.01 && Math.abs(n[2]) < 1e-3, `${z} times in ${W0} x ${H0}, out in ${W} x ${H}: the line lies ${turn.toFixed(1)} degrees round and ${n[2].toFixed(3)} aside`);
  }
  assert.deepEqual([...inside].sort(), [2, 4], 'both of the strip\'s cameras were turned');
});

// A step of the flow is as long as a part of the picture a few hundred times in. What it brought from beyond the window's border was read from the border's last texel, one level band to a step, and a stream's front went through the picture
// of 3333 at 323 times as a ladder of eight. (Found as the pass over the page was read, Sat 26 Dec 2026, Hub #570.)
test('ink that comes into the fine window from beyond its border is the piece\'s where it comes to, where that is of this step, by the shader\'s own words', () => {
  const half = [0.03, 0.02], piece = (x, y) => [0.2 + 0.5 * x, 0.1 + 0.6 * y, 0.3, 0.5], own = [0.9, 0.05, 0.6, 0.8], dt = 1 / 60;
  for (const words of [HYP_ZOOM_SHADERS.HYP_ZOOM_ADVECT_DYE_FS, HYP_ZOOM_SHADERS.HYP_ZOOM_MACCORMACK_DYE_FS]) for (const mode of [0, 1]) for (const flow of [[1.1, 0], [-0.7, 0.4], [0.02, 0.01]]) {
    const sh = shader(words), of = (color) => () => color, [w, h] = [96, 64]; let came = 0, stayed = 0;
    sh.set({ uVelocity: of([...flow, 0, 1]), uDye: of(own), uDyeHat: of(own), uParentDye: (uv) => piece(...uv), uTexelSize: [1 / w, 1 / h], uRes2: [w, h], uDt: dt, uDissip: 1, uAnchorParent: 1, uInkIn: 1, uWinMode: mode, uWinCenter: mode ? [0, 1] : [0, 0], uWinHalf: half });
    for (let y = 0.5; y < h; y += 7) for (let x = 0.5; x < w; x += 7) {
      const uv = [x / w, y / h], from = [0, 1].map((i) => uv[i] - (flow[i] * dt * (mode ? 1 : 0.5)) / (2 * half[i]));   // (a unit of the plane is one of the half-plane there, and half a one of the disc)
      const out = Math.max(...from.map((v) => Math.max(-v, v - 1))), { o } = sh.run({ gl_FragCoord: [x, y, 0, 1] }), at = `${mode ? 'by the rim' : 'far inside'}, a flow of ${flow}, the texel ${x}, ${y}`;
      if (out > 0.03) { came++; piece(...uv).forEach((v, i) => assert.ok(Math.abs(o[i] - v) < 1e-5, `${at}: ${o.map((c) => c.toFixed(3))} and not the piece's ${piece(...uv).map((c) => c.toFixed(3))}`)); } else if (out < -0.1) { stayed++; assert.ok(o[0] > 0.7, `${at}: the window's own ink is gone, ${o.map((c) => c.toFixed(3))}`); }
    }
    assert.ok(flow[0] === 0.02 ? stayed > 80 : came >= 20 && stayed > 5, `${came} came in and ${stayed} stayed`);
    // (where the piece's ink is a step old, it is the border's own, as before)
    sh.set({ uInkIn: 0 }); assert.ok(sh.run({ gl_FragCoord: [flow[0] > 0 ? 0.5 : w - 0.5, h / 2 + 0.5, 0, 1] }).o[0] > 0.4);
  }
});

// How many texels of the ink fall on a pixel says how much of its light is an average. By the rim of Klein's disc the deep camera told it by the longer of the chart's two units, and as a zoom passed 16 the light of ∗642's Jets went by 4 to 9 of 255.
test('at 16 times a pixel is as large for the ink of the Jets in the deep camera as it was in the chart, in all four, far from the rim and near it', () => {
  const sh = shader(FLUID_SHADERS.DISPLAY_H_FS), [W, H] = [1200, 800];
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const away of chart === 'disc' || chart === 'klein' ? [0, 0.6, 0.97] : [0]) {
    const G = chartGeom(chart, W, H, 0, 16), out = away * G.Rpx; if (away) G.cy = H / 2 - out;
    const d = enterDeepFromChart(G, W, H, Math.log(16)).deep;
    for (const [x, y] of [[600, 400], [90, 70], [1100, 90], [700, 520]]) {
      if (!unproject(G, x, y)) continue;
      const at = (deep) => { sh.set({ uSize: [W, H], uDeepAxis: deep ? [d.nx, d.ny, d.mode, 0] : [0, 1, 0, 0], uDeepRim: deep ? [d.h0Px, d.kap, d.vRefPx, 0] : [0, 0, 0, 0] }); return sh.call('hypPixelLength', [x, y], G.chartId, [G.y0, G.S, G.cosA, G.sinA], [G.cx, G.cy], G.Rpx, 1); };
      assert.ok(Math.abs(Math.log2(at(true) / at(false))) < 0.05, `${chart}, ${away} of the way out, at ${x}, ${y}: ${(1 / at(true)).toFixed(0)} px to the unit for ${(1 / at(false)).toFixed(0)}`);
    }
  }
});
