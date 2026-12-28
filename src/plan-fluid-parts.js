// plan-fluid-parts.js — the decisions by device of the fluid's parts, as pure functions: the hyperbolic and the flat zoom
// windows (src/fluid-hyp-zoom-gl.js, src/fluid-zoom-gl.js), the cusps' solver and its cadence (src/fluid-cusp-gl.js,
// src/fluid-gl-cusps.js), and the bloom (src/fluid-bloom-gl.js). Each lever is the old lines of its engine, word for word,
// with its names bound; the engine calls it where the lines stood and keeps every effect where it was. Lane E of the
// levers' wave: the steps are at the head of tools/lib/plan-proof.mjs, and test/plan-fluid-parts.test.js proves each
// lever against its old lines (test/legacy/plan-fluid-parts.mjs, cut from git at BASE).
//
// Why: his word, Sun 13 Dec 2026, 12:06: "The 706 places to decide how to draw frame is too much. It needs to be
// centralized", and 13:07: "the main focus here is to refactor things without changing functionality". So nothing is
// mended here: a contradiction or an arm that never decides moved as it stood, and its lever's `odd` says so.
//
// The view each lever is handed is the one its factory is given (`dev`; a desk's, where a test gives none). The engine gives
//   createFluidHypZoomGL, createFluidCuspGL                    its context's: the two flags and the card's class
//   createFluidZoomGL, createFluidBloomPass, readCuspCadence   its detector's two flags, and no class
// A lever binds what it reads of its view under one set of names: `const { isPhone, isTouch, gpuClass } = dev;`, or
// the part of it that it reads (the levers' wave 3).
// The proof tries every lever on DRESSED_ROWS too, a phone that is no touch device, as well as on the eighteen rows.
//
// THE ROWS (the levers' wave 3). What the device alone decides is a row: a list of [group, value] pairs, made once at
// load and frozen, in which the first group that holds the device gives the value, and 'any', which holds every device,
// ends the list. This module's groups are 'phone', the view's phone flag, and a class's name. A fact of `s` is never a
// group: where a rule reads one, it stands around the row's value as it was written. rowOf reads a row and makes
// nothing.

export const BASE = 'df5c945';

/** Whether a group of this module's rows holds the device: 'phone', the phone's flag; any other, a class's name. */
function holds(dev, group) {
  return group === 'phone' ? dev.isPhone : dev.gpuClass === group;
}

/** The value a row gives the device: that of its first pair whose group holds the device ('any' holds every one). */
function rowOf(dev, row) {
  for (let i = 0; ; i++) {
    const group = row[i][0];   // (past the row's end row[i] is undefined, and this throws: every row ends in 'any')
    if (group === 'any' || holds(dev, group)) return row[i][1];
  }
}

// hypZoomBase's row: the hyperbolic zoom window's sizes by the device, a phone's and any other device's: its velocity
// and ink grids where the caller names none large enough, its most pressure iterations, and how many folds bring a
// point home in its shaders. A tablet's grids (144 and 768) are the rule isTabletHigh's, which reads the caller's word
// (a fact of `s`, so no group): it stands around the row as it was written, and since it holds on no phone (it begins
// with `!isPhone`), asking it before the row's phone gives what the old order gave on every device.
const HYP_ZOOM_BASE_ROW = Object.freeze([
  Object.freeze(['phone', Object.freeze({ SIM_RES: 128, BASE_DYE_RES: 512, PRESSURE_ITERS: 8, MAX_FOLD_STEPS: 28 })]),
  Object.freeze(['any', Object.freeze({ SIM_RES: 192, BASE_DYE_RES: 1024, PRESSURE_ITERS: 10, MAX_FOLD_STEPS: 40 })]),
]);

/**
 * The hyperbolic zoom window's sizes, made once with the window: whether it takes a tablet's sizes, its velocity and
 * ink grids (the caller's own where it gives one), its most pressure iterations, how many folds bring a point home in
 * its shaders (HYP_ZOOM_BASE_ROW), and the size of the copy of the parent's ink that its ink is anchored to.
 * `tabletHigh` is the caller's word that this is a tablet; `simRes` and `dyeRes` the caller's sizes, or null.
 */
export function hypZoomBase(dev, s, out) {
  const { isPhone, gpuClass } = dev;
  const { tabletHigh, simRes, dyeRes } = s;
  const isTabletHigh = !isPhone && (tabletHigh || gpuClass === 'tablet_high');
  const sizes = rowOf(dev, HYP_ZOOM_BASE_ROW);
  const SIM_RES = Number.isFinite(simRes) && simRes >= 64 ? Math.round(simRes) : (isTabletHigh ? 144 : sizes.SIM_RES);
  const BASE_DYE_RES = Number.isFinite(dyeRes) && dyeRes >= 256 ? Math.round(dyeRes) : (isTabletHigh ? 768 : sizes.BASE_DYE_RES);
  let DYE_RES = BASE_DYE_RES;
  const PRESSURE_ITERS = sizes.PRESSURE_ITERS;
  const MAX_FOLD_STEPS = sizes.MAX_FOLD_STEPS;
  const anchorRes = isPhone ? SIM_RES : Math.min(isTabletHigh ? 256 : 512, BASE_DYE_RES);
  out.isTabletHigh = isTabletHigh;
  out.SIM_RES = SIM_RES;
  out.BASE_DYE_RES = BASE_DYE_RES;
  out.DYE_RES = DYE_RES;
  out.PRESSURE_ITERS = PRESSURE_ITERS;
  out.MAX_FOLD_STEPS = MAX_FOLD_STEPS;
  out.anchorRes = anchorRes;
  return out;
}

/**
 * What the hyperbolic zoom window's gate is given in a frame (syncWindow): whether the piece has twelve walls or more,
 * and then a dwell of 2 s and a cooldown of 2.5 s at least (1 s elsewhere); the caller's thresholds to enter and to
 * stay, or the window's own (ENTER_PPT, EXIT_PPT) where the caller's are no numbers. `domain` is the frame's piece.
 */
export function hypGateTimes(dev, s, out) {
  const { domain, enterPpt, exitPpt, ENTER_PPT, EXIT_PPT, minDwellS, exitCooldownS } = s;
      const wallCountDom = Array.isArray(domain.walls) ? domain.walls.length : 0;
      const highWall = wallCountDom >= 12;
      const effEnterPpt = Number.isFinite(enterPpt) ? enterPpt : ENTER_PPT;
      const effExitPpt = Number.isFinite(exitPpt) ? exitPpt : EXIT_PPT;
      const effMinDwell = highWall ? Math.max(minDwellS, 2.0) : minDwellS;
      const effExitCooldown = highWall ? Math.max(exitCooldownS, 2.5) : Math.max(exitCooldownS, 1.0);
  out.wallCountDom = wallCountDom;
  out.highWall = highWall;
  out.effEnterPpt = effEnterPpt;
  out.effExitPpt = effExitPpt;
  out.effMinDwell = effMinDwell;
  out.effExitCooldown = effExitCooldown;
  return out;
}

/**
 * Whether the hyperbolic zoom window may shrink in this frame without its hysteresis (syncWindow): in the half-plane,
 * once the size it is asked for (wantHalfR) is two scale steps under its own (curHalfR).
 */
export function hypWindowShrink(dev, s) {
  const { isUhp, wantHalfR, curHalfR } = s;
      // Going fullscreen on a portrait phone can otherwise leave a window
      // sized for the old square pane. In the half-plane, let it shrink
      // after two scale steps, still leaving a full step of hysteresis.
      const resizedUhp = isUhp && wantHalfR < curHalfR * 2 ** (-2 / 6);
  return resizedUhp;
}

/**
 * A tablet's deep rest in the hyperbolic zoom window (syncWindow, in a frame): how many frames the window has stood
 * still zoomed in twice or more, and whether its ink grid may go to 1024 (after eight of them) or goes back (under
 * zoom 1.75, a fade, ink alone asked, a high-wall piece, another domain). Its memory is the last answers,
 * s.stillFrames and s.deepRest1024; the engine stores the new ones where it stored them. It reads the device only as
 * hypZoomBase's isTabletHigh.
 */
export function hypZoomFrameNext(dev, s, out) {
  const { isTabletHigh, dyeOnly, highWall, forceFadeOut, zoom, cameraStill, sameDomain, sameFamily } = s;
  let { stillFrames, deepRest1024 } = s;
      if (isTabletHigh && !dyeOnly && !highWall && !forceFadeOut && zoom >= 2.0 && cameraStill) {
        stillFrames++;
      } else {
        stillFrames = 0;
      }
      if (!isTabletHigh || dyeOnly || highWall || forceFadeOut || zoom < 1.75 || !(sameDomain || sameFamily)) {
        deepRest1024 = false;
      } else if (stillFrames >= 8 && zoom >= 2.0) {
        deepRest1024 = true;
      }
  out.stillFrames = stillFrames;
  out.deepRest1024 = deepRest1024;
  return out;
}

/**
 * The ink grid the hyperbolic zoom window wants in this frame (syncWindow): the class's, a tablet's 1024 in its deep
 * rest, the caller's most, at most 1280 on a high-wall piece, and on a strong desktop outside the half-plane at most
 * 1536 until zoom 1.45, with the grid of the frame before kept up to 1.60. DYE_RES is the window's grid as it stands.
 * wantRes is how many texels a side show the window sharp at a zoom of 1. Where that is more than the 1536, in a chart that shows
 * its middle large or a window that has all of the band in it, it stands in their place; and that window (`even`) is as coarse as
 * it is all over, with no middle that a grid of 1280 on a high-wall piece could be kept for. `atRest` asks for the grid that a
 * window will have at this zoom once it rests, whether it is there yet or not (fluid-display-hyp-child.js, gainOf): a tablet's
 * in its deep rest, and the lesser of the two that may stand between 1.45 and 1.60.
 */
export function hypZoomDyeRes(dev, s) {
  const { isPhone } = dev;
  const { isTabletHigh, BASE_DYE_RES, maxDyeRes, highWall, isUhp, dyeOnly, zoom, wantRes, even, atRest } = s;
  const deepRest1024 = atRest ? zoom >= 2 && !highWall && !dyeOnly : s.deepRest1024, DYE_RES = atRest ? Math.min(BASE_DYE_RES, Math.max(1536, wantRes)) : s.DYE_RES;
      // Cap hyperbolic child dyeRes on high-wall domains (e.g. 333333 with 18 walls), tablet_high (768 default, 1024 only deeply zoomed at rest),
      // or non-UHP low zoom (< 1.45) so 2560^2 RGBA16F passes never blow the frame budget while preserving sharpness.
      let targetDyeRes = isTabletHigh ? (deepRest1024 ? Math.max(BASE_DYE_RES, 1024) : BASE_DYE_RES) : BASE_DYE_RES;
      if (Number.isFinite(maxDyeRes) && maxDyeRes >= 256) targetDyeRes = Math.min(targetDyeRes, Math.round(maxDyeRes));
      if (highWall && !even) {
        targetDyeRes = Math.min(targetDyeRes, 1280);
      } else if (!isPhone && !isUhp && !dyeOnly && BASE_DYE_RES > 1536) {
        if (zoom < 1.45 || highWall) targetDyeRes = Math.min(targetDyeRes, Math.max(1536, wantRes));
        else if (zoom < 1.60) targetDyeRes = Math.min(targetDyeRes, DYE_RES);
      }
  return targetDyeRes;
}

/**
 * Whether the hyperbolic zoom window makes its anchor copy of the parent's ink again in this step (step, before the
 * ink is anchored): when it is out of date, at every step where the level gives more than four pressure iterations
 * and the window is no tablet's, and else every other step. The engine runs the copy, clears anchorDirty and counts
 * anchorTick, as before. It reads the device only as hypZoomBase's isTabletHigh.
 */
export function hypAnchorCadence(dev, s) {
  const { anchorDirty, isTabletHigh, iters, anchorTick } = s;
            if (anchorDirty || (!isTabletHigh && iters > 4) || (anchorTick & 1) === 0) {
    return true;
  }
  return false;
}

// flatZoomBase's row: the flat zoom window's velocity grid and its most pressure iterations, a phone's and any other
// device's (its ink grid is the caller's, else 1024 on every device).
const FLAT_ZOOM_BASE_ROW = Object.freeze([
  Object.freeze(['phone', Object.freeze({ SIM_RES: 128, PRESSURE_ITERS: 6 })]),
  Object.freeze(['any', Object.freeze({ SIM_RES: 256, PRESSURE_ITERS: 8 })]),
]);

/**
 * The flat zoom window's sizes, made once with the window (createFluidZoomGL): its velocity grid, its ink grid (the
 * caller's where it gives one), the ratio of the two, and its most pressure iterations (FLAT_ZOOM_BASE_ROW).
 */
export function flatZoomBase(dev, s, out) {
  const { dyeRes } = s;
  const { SIM_RES, PRESSURE_ITERS } = rowOf(dev, FLAT_ZOOM_BASE_ROW);
  const DYE_RES = Number.isFinite(dyeRes) && dyeRes >= 256 ? Math.round(dyeRes) : 1024;
  const DYE_PER_SIM = DYE_RES / SIM_RES;
  out.SIM_RES = SIM_RES;
  out.DYE_RES = DYE_RES;
  out.DYE_PER_SIM = DYE_PER_SIM;
  out.PRESSURE_ITERS = PRESSURE_ITERS;
  return out;
}

// cuspBase's row: each cusp's solver's sizes, its velocity grid (SIM_W by SIM_H), its ink grid (DYE_W by DYE_H) and its
// most pressure iterations: a phone's; desktop_high's, whose ink grid has twice the side; and any other device's.
// Isotropic velocity grid: dx = 1/SIM_W === (Y_MAX - Y_MIN)/SIM_H = dy
const CUSP_BASE_ROW = Object.freeze([
  Object.freeze(['phone', Object.freeze({ SIM_W: 32, SIM_H: 128, DYE_W: 128, DYE_H: 256, PRESSURE_ITERS: 6 })]),
  Object.freeze(['desktop_high', Object.freeze({ SIM_W: 64, SIM_H: 256, DYE_W: 512, DYE_H: 1024, PRESSURE_ITERS: 8 })]),
  Object.freeze(['any', Object.freeze({ SIM_W: 64, SIM_H: 256, DYE_W: 256, DYE_H: 512, PRESSURE_ITERS: 8 })]),
]);

/**
 * The sizes of each cusp's solver, made once with the solver (createFluidCuspGL): its velocity grid, its ink grid and
 * its most pressure iterations (CUSP_BASE_ROW). It reads nothing but the device.
 */
export function cuspBase(dev, s, out) {
  const { SIM_W, SIM_H, DYE_W, DYE_H, PRESSURE_ITERS } = rowOf(dev, CUSP_BASE_ROW);
  out.SIM_W = SIM_W;
  out.SIM_H = SIM_H;
  out.DYE_W = DYE_W;
  out.DYE_H = DYE_H;
  out.PRESSURE_ITERS = PRESSURE_ITERS;
  return out;
}

/**
 * The rate of the cusps' solvers in a frame (readCuspCadence): 'auto', 'half', 'zoom' or 'off'. `raw` is the call's
 * own cadence or the knob's, as the engine read it; `optsObj` the render's or the step's options (or null). Half rate
 * while a finger moves the picture (not under Play or the pencil), and with two cusps or more on a phone, in a fast
 * pan, or while the card is hot (not under Play or the pencil).
 */
export function cuspCadence(dev, s) {
  const { isPhone, isTouch } = dev;
  const { raw, optsObj, activeMovingTouch, cuspCount, gpuHot } = s;
  const base = (raw === 'half' || raw === 'zoom' || raw === 'off') ? raw : 'auto';
  const playOrPaint = !!(optsObj && (optsObj.playing || optsObj.painting));
  const touchOn = !playOrPaint && (optsObj && 'movingTouch' in optsObj ? !!(isTouch && optsObj.movingTouch) : activeMovingTouch);
  if (touchOn && base === 'auto') return 'half';
  const fastPan = !playOrPaint && !!(optsObj && (optsObj.swipeFast || (Number.isFinite(optsObj.motionAlpha) && optsObj.motionAlpha >= 0.35)));
  if (base === 'auto' && cuspCount >= 2 && (isPhone || fastPan || (gpuHot && !playOrPaint))) return 'half';
  return base;
}

/**
 * Whether cusp `ci` fills the picture, and so is stepped whole every frame (isCuspZoomed, where its probe is valid):
 * by how much of the screen it covers deep in (visCov60) and how deep it is seen (visMaxS), with a lower bar to stay
 * than to enter. Its memory is the cusp's last answer, state.zoomed[ci]; the engine stores the new one there.
 */
export function cuspZoomedNext(dev, s) {
  const { state, ci } = s;
  const prev = !!(state.zoomed && state.zoomed[ci]);
  const next = prev
    ? (state.visCov60[ci] >= 0.40 && state.visMaxS[ci] >= 2.6)
    : (state.visCov60[ci] >= 0.55 && state.visMaxS[ci] >= 3.2);
  return next;
}

// computeBloomMipSizes was pure already: it moved here whole from src/fluid-bloom-gl.js (lines 115-138 at BASE, held to
// git's by test/plan-fluid-parts.test.js), keeps its parameters, and that file exports it again. bloomMips calls it.
/**
 * Compute the 4 mip pyramid dimensions (1/2, 1/4, 1/8, 1/16, capped <= 256 on phones).
 */
export function computeBloomMipSizes(wPx, hPx, isPhone = false, isTouch = false) {
  let w0 = Math.max(1, wPx >> 1);
  let h0 = Math.max(1, hPx >> 1);
  const maxMip0 = isPhone ? 256 : (isTouch ? 512 : 0);
  if (maxMip0 > 0) {
    const m = Math.max(w0, h0);
    if (m > maxMip0) {
      const s = maxMip0 / m;
      w0 = Math.max(1, Math.round(w0 * s));
      h0 = Math.max(1, Math.round(h0 * s));
    }
  }
  const sizes = [{ w: w0, h: h0 }];
  for (let i = 1; i < 4; i++) {
    sizes.push({
      w: Math.max(1, sizes[i - 1].w >> 1),
      h: Math.max(1, sizes[i - 1].h >> 1),
    });
  }
  return sizes;
}

/**
 * The bloom's four mip sizes for a picture of wPx by hPx (createFluidBloomPass, where its buffers are made for a new
 * size): computeBloomMipSizes, handed the pass's two flags.
 */
export function bloomMips(dev, s) {
  const { isPhone, isTouch } = dev;
  const { wPx, hPx } = s;
    const sizes = computeBloomMipSizes(wPx, hPx, isPhone, isTouch);
  return sizes;
}

/**
 * Which of its mips the bloom runs in a frame (endAndComposite): the caller's count of levels (four where it gives
 * none), one alone where the pass is a fast one (but two on a tablet, whose capped mip0 is never shown unblurred), and
 * the first mip skipped where it is wider than 640. `mips` is the pass's own list of buffers, of which the lines read
 * the first one's sides. It gives the run's five names: the engine goes on with startIdx and endIdx.
 * (The motion has no say: a glow of fewer mips is another glow, and the picture showed it at a motion's two ends.)
 */
export function bloomSingleMip(dev, s, out) {
  const { isPhone, isTouch } = dev;
  const { levels, fast, mips } = s;
  const baseLevels = Number.isFinite(levels) ? Math.max(1, Math.min(4, Math.round(levels))) : 4;
  const singleMip = Boolean(fast) && (isPhone || !isTouch);
  const activeLevels = singleMip ? 1 : (fast ? Math.min(2, baseLevels) : baseLevels);
  const startIdx = (mips[0].w > 640 || mips[0].h > 640) ? 1 : 0;
  const endIdx = Math.min(4, startIdx + activeLevels);
  out.baseLevels = baseLevels;
  out.singleMip = singleMip;
  out.activeLevels = activeLevels;
  out.startIdx = startIdx;
  out.endIdx = endIdx;
  return out;
}

export const LEVERS = Object.freeze({
  hypZoomBase: {
    from: 'src/fluid-hyp-zoom-gl.js:499-504,512',
    dev: 'dev',
    when: 'load',
    reads: ['tabletHigh', 'simRes', 'dyeRes'],
    edges: {
      tabletHigh: [false, true],
      simRes: [null, NaN, Infinity, 63, 63.5, 64, 64.4, 65, 144, 144.5],
      dyeRes: [null, NaN, Infinity, 255, 256, 257, 511, 512, 513, 767.5, 1024, 2560],
    },
    odd: 'the tablet test is made twice: the one caller (src/fluid-gl.js, ensureHypZoomGL) already gives tabletHigh as a touch device that is no phone or a tablet_high class, and hands the sizes of a tablet (simRes 144) that are the defaults here; and its name says a class while its test is any touch device that is no phone. The phone arm of MAX_FOLD_STEPS stands in src/fluid-gl.js too. On a tablet the anchor is Math.min(256, BASE_DYE_RES), where BASE_DYE_RES is never under 256: always 256',
  },
  hypGateTimes: {
    from: 'src/fluid-hyp-zoom-gl.js:780-785',
    dev: 'none',
    when: 'frame',
    reads: ['domain', 'domain.walls', 'enterPpt', 'exitPpt', 'ENTER_PPT', 'EXIT_PPT', 'minDwellS', 'exitCooldownS'],
    edges: {
      domain: [{}, { walls: null }, { walls: [] }, { walls: new Array(11).fill(0) }, { walls: new Array(12).fill(0) }, { walls: new Array(13).fill(0) }],
      enterPpt: [NaN, null, 1.3, 1.45],
      exitPpt: [NaN, 1.1, 1.22],
      ENTER_PPT: [1.45],
      EXIT_PPT: [1.22],
      minDwellS: [0.45, 1.9, 2.0, 2.1],
      exitCooldownS: [0, 0.9, 1.0, 1.1, 2.4, 2.5, 2.6],
    },
    odd: 'a decision by the surface (its count of walls), the second axis of every rule of the window\'s frame: the high-wall piece also forces its way in at 3.2 px a texel (in the gate\'s own arguments, left in the engine), caps the ink grid at 1280 and has no deep rest',
  },
  hypWindowShrink: {
    from: 'src/fluid-hyp-zoom-gl.js:819-822',
    dev: 'none',
    when: 'frame',
    reads: ['isUhp', 'wantHalfR', 'curHalfR'],
    edges: {
      isUhp: [false, true],
      wantHalfR: [0.3, 0.39, 0.5 * 2 ** (-2 / 6), 0.4, 0.5, 0.6],
      curHalfR: [0, 0.5],
    },
    odd: 'a decision by the chart that its comment gives a device\'s reason for (a portrait phone going full screen); it holds in the half-plane on every device',
  },
  hypZoomFrameNext: {
    from: 'src/fluid-hyp-zoom-gl.js:831-840',
    dev: 'none',
    when: 'frame',
    reads: ['isTabletHigh', 'dyeOnly', 'highWall', 'forceFadeOut', 'zoom', 'cameraStill', 'sameDomain', 'sameFamily', 'stillFrames', 'deepRest1024'],
    edges: {
      isTabletHigh: [false, true],
      dyeOnly: [false, true],
      highWall: [false, true],
      forceFadeOut: [false, true],
      zoom: [1.74, 1.75, 1.76, 1.9, 2.0, 2.1],
      cameraStill: [false, true],
      sameDomain: [false, true],
      sameFamily: [false, true],
      stillFrames: [0, 6, 7, 8],
      deepRest1024: [false, true],
    },
    odd: 'in the arm that sets the deep rest, zoom >= 2.0 always holds where stillFrames >= 8: the count grows only where the first test has zoom >= 2.0, and is 0 otherwise. A change of quality at rest made inside the engine: the grid it sets is reallocated (rt.resizeDye) and the window starts cold; motion alone does not take it back',
  },
  hypZoomDyeRes: {
    from: 'src/fluid-hyp-zoom-gl.js:842-851',
    dev: 'dev',
    when: 'frame',
    reads: ['isTabletHigh', 'deepRest1024', 'BASE_DYE_RES', 'maxDyeRes', 'highWall', 'isUhp', 'dyeOnly', 'zoom', 'DYE_RES', 'wantRes', 'even', 'atRest'],
    edges: {
      isTabletHigh: [false, true],
      deepRest1024: [false, true],
      BASE_DYE_RES: [512, 768, 1023, 1024, 1025, 1535, 1536, 1537, 2560],
      maxDyeRes: [0, null, NaN, Infinity, 255, 256, 257, 700.5, 4096],
      highWall: [false, true],
      isUhp: [false, true],
      dyeOnly: [false, true],
      zoom: [1.44, 1.45, 1.46, 1.59, 1.60, 1.61, 1.99, 2],
      DYE_RES: [768, 1280, 1536, 2048, 2560],
      wantRes: [0, 1536, 1856],
      even: [false, true],
      atRest: [false, true],
    },
    odd: 'the strong desktop\'s cap tests !isPhone beside BASE_DYE_RES > 1536, which on the page only desktop_high has (a phone\'s grid is 512 unless the caller gives one, and the one caller gives 2560 only to desktop_high with no touch): the phone test never decides there. The comment says the cap is for "non-UHP low zoom (< 1.45)", and between 1.45 and 1.60 the lines keep the grid of the frame before, which the comment does not say',
  },
  hypAnchorCadence: {
    from: 'src/fluid-hyp-zoom-gl.js:951',
    dev: 'none',
    when: 'frame',
    reads: ['anchorDirty', 'isTabletHigh', 'iters', 'anchorTick'],
    edges: {
      anchorDirty: [false, true],
      isTabletHigh: [false, true],
      iters: [3, 4, 5, 8],
      anchorTick: [0, 1, 2, 3],
    },
    odd: 'it reads the quality level through a side door: the step\'s pressure iterations (the level\'s, capped by the window) stand for "a level that is not low"',
  },
  flatZoomBase: {
    from: 'src/fluid-zoom-gl.js:360-363',
    dev: 'dev',
    when: 'load',
    reads: ['dyeRes'],
    edges: { dyeRes: [null, NaN, Infinity, 255, 256, 257, 1023.5, 2048] },
    odd: 'its sizes disagree with the hyperbolic window\'s, with no reason given: a phone\'s ink grid is 1024 here and 512 there, a tablet\'s velocity grid 256 here and 144 there and its ink grid 1024 and 768, the pressure iterations 6 or 8 here and 8 or 10 there. And it has no tablet\'s sizes at all: a tablet is a desktop here',
  },
  cuspBase: {
    from: 'src/fluid-cusp-gl.js:471-476',
    dev: 'dev',
    when: 'load',
    reads: [],
    edges: {},
    odd: 'the ink grid goes by the class (desktop_high has twice the side) and everything else by the phone\'s flag alone: a tablet has a desktop\'s sizes',
  },
  cuspCadence: {
    from: 'src/fluid-gl-cusps.js:207-213',
    dev: 'dev',
    when: 'frame',
    reads: ['raw', 'optsObj', 'optsObj.playing', 'optsObj.painting', 'optsObj.movingTouch', 'optsObj.swipeFast', 'optsObj.motionAlpha', 'activeMovingTouch', 'cuspCount', 'gpuHot'],
    edges: {
      raw: [undefined, 'auto', 'half', 'zoom', 'off', 'other'],
      // (none, and every mix of the fields the lines read: a field absent, false or true; the motion absent, about
      // 0.35, or no number)
      optsObj: [null, undefined, ...[undefined, false, true].flatMap((movingTouch) => [undefined, false, true].flatMap((playing) =>
        [undefined, false, true].flatMap((painting) => [undefined, false, true].flatMap((swipeFast) => [undefined, 0.34, 0.35, 0.36, NaN].map((motionAlpha) => {
          const o = {};
          if (movingTouch !== undefined) o.movingTouch = movingTouch;
          if (playing !== undefined) o.playing = playing;
          if (painting !== undefined) o.painting = painting;
          if (swipeFast !== undefined) o.swipeFast = swipeFast;
          if (motionAlpha !== undefined) o.motionAlpha = motionAlpha;
          return o;
        })))))],
      activeMovingTouch: [false, true],
      cuspCount: [0, 1, 2, 3],
      gpuHot: [false, true],
    },
    odd: '',
  },
  cuspZoomedNext: {
    from: 'src/fluid-gl-cusps.js:218-221',
    dev: 'none',
    when: 'frame',
    reads: ['state', 'state.zoomed', 'state.visCov60', 'state.visMaxS', 'ci'],
    edges: {
      // (the cusps' probe, plain lists where the engine keeps typed ones: a grid's edges are frozen, and a typed list
      // with items cannot be. The memory absent, none, off, on, and on for every other cusp)
      state: [undefined, null, [false, false, false, false], [true, true, true, true], [true, false, true, false]].flatMap((zoomed) =>
        [0.39, 0.40, 0.41, 0.54, 0.55, 0.56].flatMap((cov) => [2.5, 2.6, 2.7, 3.1, 3.2, 3.3].map((maxS) => {
          const st = { visCov60: [cov, cov, cov, cov], visMaxS: [maxS, maxS, maxS, maxS] };
          if (zoomed !== undefined) st.zoomed = zoomed;
          return st;
        }))),
      ci: [0, 1],
    },
    odd: '',
  },
  bloomMips: {
    from: 'src/fluid-bloom-gl.js:119-137,227',
    dev: 'dev',
    when: 'view',
    reads: ['wPx', 'hPx'],
    edges: {
      wPx: [1, 2, 3, 8, 510, 511, 512, 513, 514, 1022, 1023, 1024, 1025, 1026, 1500, 2560],
      hPx: [1, 8, 512, 513, 1024, 1025, 1600],
    },
    odd: 'its comment says the first mip is capped on phones; it is capped on any touch device too, at 512, and a desktop\'s never',
  },
  bloomSingleMip: {
    from: 'src/fluid-bloom-gl.js:286-290',
    dev: 'dev',
    when: 'frame',
    reads: ['levels', 'fast', 'mips'],
    edges: {
      levels: [undefined, NaN, 0, 0.4, 0.5, 1, 1.5, 2, 3, 4, 4.5, 5],
      fast: [false, true],
      mips: [[{ w: 640, h: 640 }], [{ w: 641, h: 640 }], [{ w: 640, h: 641 }], [{ w: 1280, h: 800 }]],
    },
    odd: 'the first mip is skipped where it is wider than 640, which by the caps of bloomMips only a desktop reaches (a phone\'s first mip is at most 256, a tablet\'s 512): a rule by device written as a count of pixels. Tablets (!isPhone && isTouch) cap at 2 levels when fast rather than dropping to 1 unblurred mip (n-1217-120125)',
  },
});
