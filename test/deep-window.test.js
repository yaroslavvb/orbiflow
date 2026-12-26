// Past 16 times the Jets and the Fluid are drawn from the fine window: a texel of the whole grid is many px there. (Found as the pass over the page was read, Sat 26 Dec 2026, Hub #570.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawHypPicture } from '../src/fluid-display-hyp-shut.js';
import { stepHypWindow } from '../src/fluid-gl-child-step.js';
import { I3 } from '../src/gl-math.js';
import { chartGeom, projectInto, unproject } from '../src/chart.js';
import { computeHypChildPlan } from '../src/fluid-child-plan.js';
import { FLUID_SHADERS } from '../src/fluid-shaders-display.js';
import { deepAsChart, deepNear, deepProjectInto, deepUnproject, enterDeepFromChart, stepDeepZoom } from '../src/hyp-deep-zoom.js';
import { apply, fromOrigin, inv, mul, tx } from '../src/hyp.js';
import { shader } from './_glsl-card.js';

/** A matrix of nine as the card has it, by its columns. */
const columns = (m) => [0, 1, 2].map((c) => [m[c], m[3 + c], m[6 + c]]);

/** Anything the display asks of the card, and nothing done. */
const card = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = /^[A-Z_0-9]+$/.test(String(k)) ? 1 : () => null)) });
const attach = { attach: () => 0 };

/** The display and its fine window in a slide at `zoom` times: each frame is exposed over `taps` moments and goes at the pace `mAlphaR`, and, where the shutter has its passes, `flow`, by `px` px. Gives what a frame shows of the window, how often the window's flow stood still, and the last frame's `passes`. */
function slide({ deep, taps, mAlphaR, frames = 20, flow = false, px = 0 }) {
  let steps = 0;
  const window = { isActive: () => true, halfR: () => 1, blendWeight: () => 1, shownTex: () => attach, dyeRes: 512, step: () => { steps++; return true; }, needsStep: () => false, lastWrittenFbo: () => null, clear() {} };
  const ctx = {
    gl: card(), dev: { gpuClass: 'desktop_high' }, hypZoomGL: window, hypShutFade: 1, mat3Scratch: new Float32Array(9), currentDomain: { walls: [] }, DYE_RES: 512, displayHFastP: { prog: null, u: {} }, hasParallelCompile: false, flowFluidHP: { prog: null, u: {} }, ensureFlowFluidHP: () => (flow ? ctx.flowFluidHP : null),
    ensureShutFbos: () => true, shutSharpFbo: { ...attach, fbo: 1 }, shutTmpFbo: { ...attach, fbo: 2 }, flowTapsBuf: new Float32Array(96), flowLightBuf: new Float32Array(24), syncViewport() {}, domainSeq: 1, lastHypFlow: {}, multiscale: false, simTime: 0,
    readKnob: () => undefined, curShutScale: 1, renderCount: 0, inradiusCosh: 1, MAX_FOLD_STEPS: 8, passCount: 0, setVp() {}, setLastWritten() {}, carrier: () => attach, dyeFbo: { read: attach }, skippedHypChildDt: 0, lastFlowTaps: null, cuspState: null, cuspGL: null, veil: { on: () => false },
  };
  const devNow = ctx.dev, G = { deep: deep ? { mode: 2, nx: 1, ny: 0, h0Px: 17000, kap: 4e-5, vRefPx: 376, logScalePx: 9.3, scalePx: 10800 } : null, chartId: 0, Rpx: 400, cx: 600, cy: 400, S: 400, y0: 800, cosA: 1, sinA: 0, originScale: 200 };
  const frame = { devNow, G, W: 1200, H: 800, wPx: 1200, hPx: 800, cx: 600, cy: 400, Rpx: 400, curDpr: 1, args: {}, dark: true, chart: 'disc', uhpAngle: 0, before: { M: tx(px / 10800), travel: 0.001 }, shut: true, shutOpen: 2, shutStep: 1, shutFrames: 2, stepBeforePx: 0, useFastShutter: true, fastTouchShut: false, tapCap: 8, nTaps: taps, tierR: 0, mAlphaR, baseShutScale: 1, leastShutScale: 1, farShutScale: 1, turnVal: 0, playing: false, shutFilter: 0, picToDom: { M: I3 } };
  const F = { M: I3, hypChildOn: true, shownDyeFbo: attach, linMipObjH: null, didMip: false, showCusps: false, wallCount: 0, drawVerts: 3, meshMode: 0, meshR: 0, meshYMax: 800, mainOutFbo: null };
  const shown = [];
  for (let i = 0; i < frames; i++) {
    ctx.lastShut = { taps, open: 2 };
    stepHypWindow(ctx, null, { devNow, childDt: 1 / 60, tierNow: 0, mAlpha: mAlphaR, playOrPaint: false, velOnly: false, cuspsOn: false, cuspCount: 0, forceStep: false, dyeOnly: false, kIters: 10, childIters: 10 });
    drawHypPicture(ctx, frame, F); ctx.renderCount++; shown.push(ctx.lastHypEffBlend);
  }
  return { shown, stood: frames - steps, passes: ctx.lastFlowTaps };
}

// A slide there is exposed in one pass, moment by moment. From six moments on, or at the pace of a flick, that pass faded the window out, and what is not shown stood still: as the run slowed the window came back with the ink of
// a quarter of a second before, the picture went back, and it leapt to the right place with the next zoom (3333's Jets at 62 times, 45 of 255 of its light in one frame).
test('past 16 times a slide, however fast, keeps the fine window whole in the picture, and its flow goes on', () => {
  for (const [taps, mAlphaR] of [[8, 1], [7, 0.6], [6, 0.2], [4, 1]]) {
    const { shown, stood } = slide({ deep: true, taps, mAlphaR });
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

test('past 16 times a slide is exposed in the shutter\'s passes over the one sharp picture, with the fine window in it', () => {
  const { shown, stood, passes } = slide({ deep: true, taps: 8, mAlphaR: 1, flow: true, px: 40 });
  assert.ok(passes.passes >= 2 && passes.effective >= 20 && !passes.jitter && Math.abs(passes.tentTravel - 40) < 2, JSON.stringify(passes)); assert.deepEqual([Math.min(...shown), stood], [1, 0]);
});

// The passes of the shutter carry the whole picture by one motion of its chart, and past 16 times the chart is told with its rim where it stands (deepAsChart). Until Sat 26 Dec 2026 a slide there was exposed in eight moments, and the
// fine window in none.
test('past 16 times a slide goes in the shutter\'s passes the way that the camera shows it going, in all four charts, far from the rim and near it', () => {
  const [W, H] = [1200, 800], modes = new Set(), here = [0, 0, 0], was = [0, 0, 0];
  for (const chart of ['disc', 'klein', 'uhp', 'band']) for (const away of chart === 'disc' || chart === 'klein' ? [0, 0.3, 0.7, 0.93] : [0]) for (const turn of [0.6, -2.4]) {
    const G = chartGeom(chart, W, H, 0, 16.5), out = away * G.Rpx;
    if (away) { G.cx = W / 2 - out * Math.sin(turn); G.cy = H / 2 - out * Math.cos(turn); }
    let d = enterDeepFromChart(G, W, H, Math.log(16.5)).deep;
    for (const z of [16.5, 30, 90, 2000]) {
      d = stepDeepZoom(d, W, H, Math.log(z) - d.logZ, W / 2 + 80, H / 2 - 50, G.RpxBase, G.SBase).deep; modes.add(d.mode);
      const told = deepAsChart({ ...G, deep: d }, W, H), at = `${chart}, ${away} of the way out, ${z} times (camera ${d.mode})`; assert.ok(told, at);
      // (a slide of 40 px or so, as a motion in the camera's own frame)
      const a = deepUnproject(d, W, H, W / 2 - 15, H / 2 + 8), b = deepUnproject(d, W, H, W / 2 + 19, H / 2 - 13), S = mul(fromOrigin(b.p), inv(fromOrigin(a.p))), s = mul(inv(told.T), mul(S, told.T));
      for (const [x, y] of [[600, 400], [90, 70], [1100, 90], [150, 720], [1000, 700]]) {
        const p = deepUnproject(d, W, H, x, y), q = unproject(told.G, x, y); if (!p || !q) { assert.ok(!p === !q, at); continue; }
        deepProjectInto(d, W, H, apply(S, p.p), here); projectInto(told.G, apply(s, q.p), was);
        assert.ok(Math.hypot(here[0] - was[0], here[1] - was[1]) < 0.02, `${at}: what stood at ${x}, ${y} goes to ${here[0].toFixed(2)}, ${here[1].toFixed(2)}, and in the passes to ${was[0].toFixed(2)}, ${was[1].toFixed(2)}`);
      }
    }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]);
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
