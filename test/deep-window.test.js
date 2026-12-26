// Past 16 times the Jets and the Fluid are drawn from the fine window: a texel of the whole grid is many px there. (Found as the pass over the page was read, Sat 26 Dec 2026, Hub #570.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawHypPicture } from '../src/fluid-display-hyp-shut.js';
import { stepHypWindow } from '../src/fluid-gl-child-step.js';
import { I3 } from '../src/gl-math.js';

/** Anything the display asks of the card, and nothing done. */
const card = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = /^[A-Z_0-9]+$/.test(String(k)) ? 1 : () => null)) });
const attach = { attach: () => 0 };

/** The display and its fine window in a slide at `zoom` times: each frame is exposed over `taps` moments and goes at the pace `mAlphaR`. Gives what a frame shows of the window, and how often the window's flow stood still. */
function slide({ deep, taps, mAlphaR, frames = 20 }) {
  let steps = 0;
  const window = { isActive: () => true, halfR: () => 1, blendWeight: () => 1, shownTex: () => attach, dyeRes: 512, step: () => { steps++; return true; }, needsStep: () => false, lastWrittenFbo: () => null, clear() {} };
  const ctx = {
    gl: card(), dev: { gpuClass: 'desktop_high' }, hypZoomGL: window, hypShutFade: 1, mat3Scratch: new Float32Array(9), currentDomain: { walls: [] }, DYE_RES: 512, displayHFastP: { prog: null, u: {} }, hasParallelCompile: false, ensureFlowFluidHP: () => null,
    readKnob: () => undefined, curShutScale: 1, renderCount: 0, inradiusCosh: 1, MAX_FOLD_STEPS: 8, passCount: 0, setVp() {}, setLastWritten() {}, carrier: () => attach, dyeFbo: { read: attach }, skippedHypChildDt: 0, lastFlowTaps: null, cuspState: null, cuspGL: null, veil: { on: () => false },
  };
  const devNow = ctx.dev, G = { deep: deep ? { mode: 2, nx: 1, ny: 0, h0Px: 17000, kap: 4e-5, vRefPx: 376, logScalePx: 9.3, scalePx: 10800 } : null, chartId: 0, Rpx: 400, cx: 600, cy: 400, S: 400, y0: 800, cosA: 1, sinA: 0, originScale: 200 };
  const frame = { devNow, G, W: 1200, H: 800, wPx: 1200, hPx: 800, cx: 600, cy: 400, Rpx: 400, curDpr: 1, args: {}, dark: true, chart: 'disc', uhpAngle: 0, before: { M: I3, travel: 0.001 }, shut: true, shutOpen: 2, shutStep: 1, shutFrames: 2, stepBeforePx: 0, useFastShutter: true, fastTouchShut: false, tapCap: 8, nTaps: taps, tierR: 0, mAlphaR, baseShutScale: 1, leastShutScale: 1, farShutScale: 1, turnVal: 0, playing: false, shutFilter: 0, picToDom: { M: I3 } };
  const F = { M: I3, hypChildOn: true, shownDyeFbo: attach, linMipObjH: null, didMip: false, showCusps: false, wallCount: 0, drawVerts: 3, meshMode: 0, meshR: 0, meshYMax: 800, mainOutFbo: null };
  const shown = [];
  for (let i = 0; i < frames; i++) {
    ctx.lastShut = { taps, open: 2 };
    stepHypWindow(ctx, null, { devNow, childDt: 1 / 60, tierNow: 0, mAlpha: mAlphaR, playOrPaint: false, velOnly: false, cuspsOn: false, cuspCount: 0, forceStep: false, dyeOnly: false, kIters: 10, childIters: 10 });
    drawHypPicture(ctx, frame, F); ctx.renderCount++; shown.push(ctx.lastHypEffBlend);
  }
  return { shown, stood: frames - steps };
}

// A slide there is exposed in one pass, moment by moment. From six moments on, or at the pace of a flick, that pass faded the window out, and what is not shown stood still: as the run slowed the window came back with the ink of
// a quarter of a second before, the picture went back, and it leapt to the right place with the next zoom (3333's Jets at 62 times, 45 of 255 of its light in one frame).
test('past 16 times a slide, however fast, keeps the fine window whole in the picture, and its flow goes on', () => {
  for (const [taps, mAlphaR] of [[8, 1], [7, 0.6], [6, 0.2], [4, 1]]) {
    const { shown, stood } = slide({ deep: true, taps, mAlphaR });
    assert.deepEqual([Math.min(...shown), stood], [1, 0], `${taps} moments at the pace ${mAlphaR}: ${shown.map((x) => x.toFixed(2)).join(' ')} of the window, which stood still in ${stood} frames`);
  }
});
