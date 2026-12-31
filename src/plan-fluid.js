// plan-fluid.js — the fluid engine's decisions by device and by level: lane A of the levers' wave, cut word for word
// from src/fluid-gl.js, src/fluid-quality.js and src/fluid-gl-programs.js as they stood at BASE.
//
// Why (docs/reports/skips-ghosts-refactors, request r7; his word, Sun 13 Dec 2026, 12:06: "The 706 places to decide how
// to draw frame is too much. It needs to be centralized, and the contexting needs to be reduced significantly"): every
// decision of these three files that asks which device, which class of card or which level it is now stands here as
// a pure function, a lever, that a tool can list and compare (tools/plan-space.mjs). The move changed nothing: each
// lever's body is its old lines with their names bound, proven against them over a grid of devices by
// test/plan-fluid.test.js (the old lines are in test/legacy/plan-fluid.mjs), and the engines hand each lever what the
// old lines read, at the moment they read it.
//
// How a lever is handed the device (the head of tools/lib/plan-proof.mjs, step 3, `dev`): a view of
// src/device-profile.js. src/fluid-gl.js hands
//   - the view of the detector's two flags alone (`devHead`) to the levers of createFluidGL's head, where the engine
//     holds no class yet;
//   - `devView`, the view under the class the engine goes by, where the old lines read `gpuClass` (and to a run that
//     reads the two flags alone); `ctx.devGl`, under the class of its GL context, as `s.devGl` or as `dev` where the
//     old lines read `glGpuClass`;
//   - in render, `devNow`, the view under the frame's own class, made once beside `gpuClassNow`.
// Whichever view a lever is handed, it binds what it reads of it under one set of names: `const { isPhone, isTouch,
// gpuClass } = dev;`, or the part of it that it reads. So the old lines' `glGpuClass` and `gpuClassNow` are `gpuClass`
// here (the levers' wave 3). The three levers that read two views (gridDisplayFilter, lowExtras, lowSparks) bind the
// second, `s.devGl`'s class, as `glGpuClass`: the one other name left.
// What the old lines read of the engine comes in `s`, under the names the old lines had; a flag's or a knob's value and
// the answer of a call that is no plain fact (`flag('perf.governor')`, `readKnob(…)`) come in `s` too, under a name
// of their own. In a frame `s` and `out` are records the engine keeps, so that the move allocates nothing.
//
// THE ROWS (the levers' wave 3). What the device alone decides is a row: a list of [group, value] pairs, made once at
// load and frozen, in which the first group that holds the device gives the value, and 'any', which holds every device,
// ends the list. This module's rows use the groups 'phone' and 'touch', the view's two flags, and a class's name. A
// fact of `s` is never a group: where a rule reads one, it stands around the row's value as it was written. rowOf reads
// a row and makes nothing. Where the device alone decides only whether a rule applies, its test is a named form of
// DEVICE_PREDICATES (src/device-profile.js), read through the view's three facts.

import { POWERVR_D_RE, DEVICE_PREDICATES } from './device-profile.js';

export const BASE = 'df5c945';

/**
 * Whether a group of this module's rows holds the device: 'phone', the phone's flag; 'touch', the touch flag; any
 * other, a class's name.
 */
function holds(dev, group) {
  if (group === 'phone') return dev.isPhone;
  if (group === 'touch') return dev.isTouch;
  return dev.gpuClass === group;
}

/** The value a row gives the device: that of its first pair whose group holds the device ('any' holds every one). */
function rowOf(dev, row) {
  for (let i = 0; ; i++) {
    const group = row[i][0];   // (past the row's end row[i] is undefined, and this throws: every row ends in 'any')
    if (group === 'any' || holds(dev, group)) return row[i][1];
  }
}

// base's row: the engine's sizes at its making by the device, a phone's and any other's: the flow grid, the ink grid,
// the solver's turns and the fold's reflections.
const BASE_ROW = Object.freeze([
  Object.freeze(['phone', Object.freeze({ BASE_SIM_RES: 128, DYE_RES_FLAT: 256, PRESSURE_ITERS: 10, MAX_FOLD_STEPS: 28 })]),
  Object.freeze(['any', Object.freeze({ BASE_SIM_RES: 160, DYE_RES_FLAT: 512, PRESSURE_ITERS: 14, MAX_FOLD_STEPS: 40 })]),
]);

/**
 * The engine's sizes at its making: the grids, the sphere's faces as reported before its engine exists, the solver's
 * turns and the fold's reflections. By the phone flag alone (createFluidGL's head, before any class is held): BASE_ROW,
 * and the sphere's two sides, which are facts of `s` (lane D's constants) that the flag picks between as before.
 */
export function base(dev, s, out) {
  const { isPhone } = dev;
  const { SPHERE_SIM_RES_PHONE, SPHERE_SIM_RES_DESKTOP, SPHERE_DYE_RES_PHONE, SPHERE_DYE_RES_DESKTOP } = s;
  const { BASE_SIM_RES, DYE_RES_FLAT, PRESSURE_ITERS, MAX_FOLD_STEPS } = rowOf(dev, BASE_ROW);
  const SPHERE_SIM_FACE_RES = isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP;
  const SPHERE_DYE_FACE_RES = isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  out.BASE_SIM_RES = BASE_SIM_RES;
  out.DYE_RES_FLAT = DYE_RES_FLAT;
  out.SPHERE_SIM_FACE_RES = SPHERE_SIM_FACE_RES;
  out.SPHERE_DYE_FACE_RES = SPHERE_DYE_FACE_RES;
  out.PRESSURE_ITERS = PRESSURE_ITERS;
  out.MAX_FOLD_STEPS = MAX_FOLD_STEPS;
  return out;
}

// classBeforeGl's row: the class the engine goes by before a GL context is read, where the caller names none: mobile_mid
// on a touch device, desktop_high on any other.
const CLASS_BEFORE_GL_ROW = Object.freeze([Object.freeze(['touch', 'mobile_mid']), Object.freeze(['any', 'desktop_high'])]);

/**
 * The class the engine goes by until a GL context has been read: the caller's (tests name one; the page names none),
 * else mobile_mid on a touch device and desktop_high elsewhere (CLASS_BEFORE_GL_ROW). `opts` is the factory's own
 * option record: only its `gpuClass` is read.
 */
export function classBeforeGl(dev, s) {
  const { opts } = s;
  let gpuClass = opts && opts.gpuClass ? opts.gpuClass : rowOf(dev, CLASS_BEFORE_GL_ROW);
  return gpuClass;
}

/**
 * Whether a wallpaper's cell (its longer side 2.5 units or more) or the picture (900 device px or more on its shorter
 * side) is wide enough to want the finer grids. The old arrow's body: `domain` was its parameter, the picture's size
 * the engine's. simRes and dyeRes call it as the old lines called the arrow, with (dev, s) in its argument's place.
 */
export function isWideEuclidPlane(dev, s) {
  const { domain, lastCanvasW, lastCanvasH } = s;
    const eMax = domain.e1 && domain.e2
      ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
      : 0;
    return eMax >= 2.5 || Math.min(lastCanvasW, lastCanvasH) >= 900;
}

/**
 * The display filter the grids are sized for: the sharp one under the governor at the full step rate, unless the
 * engine's class or its GL context's is mobile_low; else the knob's. The old lines asked `flag('perf.governor')` and
 * `readKnob('fluid.displayFilter')`: each is a name of s here, and the knob, which the old lines read in one arm only,
 * is read at every call (reading it does nothing). `stepRate` was the old arrow's parameter.
 */
export function gridDisplayFilter(dev, s) {
  const gpuClass = dev.gpuClass, glGpuClass = s.devGl.gpuClass;
  const { perfGovernor, stepRate, displayFilterKnob } = s;
  return (perfGovernor === true && stepRate !== 2 && gpuClass !== 'mobile_low' && glGpuClass !== 'mobile_low')
      ? 'catmull'
      : displayFilterKnob;
}

// fullGrids' row: the last level at which the grids keep their full size, by the class: 0 on desktop_high, 1 on any
// other.
const FULL_GRIDS_ROW = Object.freeze([Object.freeze(['desktop_high', 0]), Object.freeze(['any', 1])]);

/**
 * Up to which level the grids keep their full size: level 0 on desktop_high, 1 on every other class (FULL_GRIDS_ROW,
 * the old comparison `tier <=` kept). `tier` was the old arrow's parameter; simRes and dyeRes call it as the old lines
 * called the arrow, with (dev, s) in its place.
 *
 * The grids are the same at the full tier and at the one a drag takes ("I don't want to have these sharp transitions
 * between qualities while I'm looking at the picture", 7 Dec 2026, 14:31; "when the quality setting drops … this
 * should be fixed", 11 Dec, 17:57). That tier gives way in work that is not seen (the solver's turns, the second
 * half of the ink's advection); a grid of another size is seen twice, when the hand lifts and when the picture has
 * rested, and it was made anew each time, with the flow's past that an assignment with a cost reads.
 */
export function fullGrids(dev, s) {
  const { tier } = s;
  return tier <= rowOf(dev, FULL_GRIDS_ROW);
}

// ---- moved whole from src/fluid-quality.js, which exports them from here (its text and its parameters as they were)

/** Half-width threshold in Poincare disc units above which a hyperbolic domain counts as wide. */
export const WIDE_PIECE = 0.85;

function isEuclid3ViewChart(chart) {
  return chart === 'proj' || chart === 'ring' || chart === 'riemann' || chart === 'inverted';
}

/**
 * Compute adaptive velocity/pressure simulation grid resolution for a domain & chart.
 */
export function wantAdaptiveSimRes(domain, chart = 'disc', opts = {}) {
  const baseSimRes = Number.isFinite(opts.baseSimRes) && opts.baseSimRes > 0
    ? opts.baseSimRes
    : (opts.isPhone ? 128 : 160);
  if (!domain || domain.kind === 'S') return baseSimRes;
  if (opts.displayFilter === 'bilinear' || opts.stepRate === 2) {
    return baseSimRes;
  }
  const isPhone = !!opts.isPhone;
  // Rosette cell is 6.40 units wide (~3.2x wider than a wallpaper cell): boost velocity grid so
  // rosette turbulence fidelity matches wallpapers on both flagship phones and desktop/tablets.
  if (domain.kind === 'E' && domain.rosette) {
    return isPhone ? 160 : 256;
  }
  if (domain.kind === 'E' && isEuclid3ViewChart(chart)) {
    if (chart === 'riemann' || chart === 'inverted') return isPhone ? 160 : 256;
    return isPhone ? 160 : 224;
  }
  const dh = domain.domHalf;
  const fallbackHx = Number.isFinite(opts.domHx) ? opts.domHx : 0.96;
  const fallbackHy = Number.isFinite(opts.domHy) ? opts.domHy : 0.96;
  const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(fallbackHx, fallbackHy);
  if (domain.kind === 'H' && ((chart === 'klein' && maxH >= 0.36) || maxH >= 0.88)) {
    return isPhone ? 160 : 224;
  }
  return baseSimRes;
}

/**
 * The lever beside wantAdaptiveSimRes (the spec: what is pure moves whole, and a lever beside it calls it): the flow
 * grid of a surface and a chart by the caller's options, which come in s one by one. It decides by the phone flag of
 * those options, as the function did, and reads no view.
 */
export function simGrid(dev, s) {
  const { domain, chart, baseSimRes, isPhone, domHx, domHy, displayFilter, stepRate } = s;
  return wantAdaptiveSimRes(domain, chart, { baseSimRes, isPhone, domHx, domHy, displayFilter, stepRate });
}

/**
 * Compute adaptive dye texture resolution for a domain, chart, and zoom level.
 */
export function wantAdaptiveDyeRes(domain, chart = 'disc', zoom = 1, opts = {}) {
  const dyeResFlat = Number.isFinite(opts.dyeResFlat) && opts.dyeResFlat > 0
    ? opts.dyeResFlat
    : (opts.isPhone ? 256 : 512);
  if (!domain || domain.kind === 'S') return dyeResFlat;
  if (opts.displayFilter === 'bilinear' || opts.stepRate === 2) {
    return dyeResFlat;
  }
  const isPhone = !!opts.isPhone;
  // Rosettes live on one 6.40-unit square (~3.2x wider than 2222): upgrade dye grid so 3., 5., *3.
  // match wallpaper crispness on both Pixel 10 phones (768) and desktop/tablets (1024).
  if (domain.kind === 'E' && domain.rosette) {
    return isPhone ? 768 : 1024;
  }
  if (domain.kind === 'E' && isEuclid3ViewChart(chart) && !(chart === 'ring' && domain.frieze && !isPhone)) {
    return isPhone ? 512 : 1024;
  }
  const dh = domain.domHalf;
  const fallbackHx = Number.isFinite(opts.domHx) ? opts.domHx : 0.96;
  const fallbackHy = Number.isFinite(opts.domHy) ? opts.domHy : 0.96;
  const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(fallbackHx, fallbackHy);
  if (isPhone) {
    if (opts.dyeOnly) return 512;
    if (domain.kind === 'H' && chart === 'klein' && maxH >= 0.36) return 512;
    return domain.kind === 'E' ? 384 : dyeResFlat;
  }
  const curDyeRes = Number.isFinite(opts.currentDyeRes) && opts.currentDyeRes > 0 ? opts.currentDyeRes : dyeResFlat;
  const wantZoomHi = curDyeRes >= 1024 ? (zoom >= 1.55) : (zoom >= 1.75);
  const wantWideChartHi = domain.kind === 'H'
    && ((chart === 'klein' && maxH >= 0.36) || ((chart === 'uhp' || chart === 'disc') && maxH >= WIDE_PIECE));
  return (wantZoomHi || wantWideChartHi) ? 1024 : dyeResFlat;
}

/**
 * The lever beside wantAdaptiveDyeRes: the ink grid of a surface, a chart and a zoom by the caller's options, which
 * come in s one by one. It decides by the phone flag of those options, as the function did, and reads no view.
 */
export function dyeGrid(dev, s) {
  const { domain, chart, zoom, dyeResFlat, currentDyeRes, isPhone, domHx, domHy, displayFilter, stepRate, dyeOnly } = s;
  return wantAdaptiveDyeRes(domain, chart, zoom, { dyeResFlat, currentDyeRes, isPhone, domHx, domHy, displayFilter, stepRate, dyeOnly });
}

/**
 * The flow grid the engine wants for a surface in a chart: the base by surface and chart (wantAdaptiveSimRes), and
 * finer on the strong classes at the levels that keep the full grids, for a colour-symmetric hyperbolic piece (∗238c; one whose
 * walls carry the colours of an assignment, `times`, has the grids of the surface without them: tc-inks.js) and for a
 * wallpaper or a strip in the plane. (The strips had been left out until Sun 27 Dec 2026: a cell of their flow was 8 px wide
 * on the laptop, and 11 where "Time + Color" makes one piece of two of them. So ∞∞ with two colours, his longest view of the
 * day before, was called blurry for as long as it stood there.)
 * The engine has read the step rate's knob and the display filter (gridDisplayFilter) and hands both in s. The old lines
 * called wantAdaptiveSimResCfg (the engine's name for wantAdaptiveSimRes), and two helpers that moved too:
 * `fullGrids(lastRenderTier)` is `fullGrids(dev, s)`, s.tier being lastRenderTier, and `isWideEuclidPlane(domain)` is
 * `isWideEuclidPlane(dev, s)`, s.domain being that domain.
 */
export function simRes(dev, s) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { domain, chart, BASE_SIM_RES, domHx, domHy, displayFilter, stepRate } = s;
  const wantAdaptiveSimResCfg = wantAdaptiveSimRes;
    const baseSim = wantAdaptiveSimResCfg(domain, chart, { baseSimRes: BASE_SIM_RES, isPhone, domHx, domHy, displayFilter, stepRate });
    if (!domain || displayFilter === 'bilinear' || stepRate === 2 || isPhone || !fullGrids(dev, s)) return baseSim;
    if (domain.kind === 'H' && domain.colorSym && !domain.times) {
      if (!isTouch && gpuClass === 'desktop_high') return Math.max(256, baseSim);
      if (gpuClass === 'tablet_high') return Math.max(192, baseSim);
    }
    if (domain.kind === 'E' && !domain.rosette && chart === 'plane') {
      if (!isTouch && gpuClass === 'desktop_high') {
        return Math.max(isWideEuclidPlane(dev, s) ? 448 : 256, baseSim);
      }
      if (gpuClass === 'tablet_high' && isWideEuclidPlane(dev, s)) {
        return Math.max(224, baseSim);
      }
    }
    return baseSim;
}

/**
 * The ink of a flat piece on a strong desk, by how much of a picture `px` wide on its shorter side its longer side takes, before a zoom: 1024 texels a side, or in steps of 512 as many as 2560, so that none is wider than 1.35 px.
 * (That side of the picture is five units long, and of a wallpaper whose own cell has more than 2222's 4 units of area as much more as gives each a cell as large on the screen: flatFit, euclid-rosette.js, and cellScaleOf, euclid-model.js. So a step is good for 5 × 1.35 × 512 = 3456.)
 *
 * A strip has them from 1.35 px on: it is two units long and three high, and "Time + Color" makes two of them one piece, or three, or more, where their translation costs something. Two had the ink of one until Sun 27 Dec 2026, 1.7 px to a texel on the laptop, three 2.5 and four 3.4.
 * A wallpaper has them where the page would call its ink soft (SHARP_MAX, fidelity.js: 1.65 px), and is as it was elsewhere. It is long by such an assignment, or by a Length at its end. Until Thu 31 Dec 2026 each had 1024 texels a side, however many cells were in its piece: 1.8 to 3.9 px of the
 * laptop's screen to one on ∗2222, 2222, 333, 3∗3, ∗∗, ∗×, ×× and o in two, three or four times, and "soft" or "blurry" in the top line. (Under a time reversal it keeps them: the picture is the film's, which has a size of its own, plan-film.js. And of four or five strips the picture shows a part, and the window of finer ink opens.)
 */
function flatInk({ e1, e2, frieze, tcCells = 1 }, px) {
  const cell = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]) / tcCells, scale = frieze || !(cell > 4.01) ? 1 : 2 / Math.sqrt(cell);
  const long = Math.max(Math.hypot(e1[0], e1[1]), Math.hypot(e2[0], e2[1])) * scale * px;
  return frieze || long > 5 * 1.65 * 1024 ? Math.max(1024, Math.min(2560, 512 * Math.ceil(long / 3456))) : 1024;
}

/**
 * The ink grid the engine wants for a surface in a chart at a zoom and a level: the base by surface, chart and zoom
 * (wantAdaptiveDyeRes), and finer on a desktop_high desk at the full level in a large window and wherever the page would
 * call the base's ink soft, on the strong classes for a colour-symmetric piece, a wide wallpaper and a strip (flatInk), on a
 * tablet for a wide piece in the disc, on a phone in Klein; at most 256, 384 or 512 on a PowerVR D-Series card; and at the
 * lowest level 384 for 512 and 512 for 1024, as the ball's ink has it (dyeFaceRes, plan-fluid-sphere.js). The engine has read
 * the step rate's knob and the display filter (gridDisplayFilter) and hands both in s, with what the old arrow's
 * parameters were (`zoom`, `tier`, `dyeOnlyNow`), and how many device px a texel of the base would take in this view
 * (`inkPitch`: inkPitchH of fluid-ppt.js, for the hyperbolic plane; 0 elsewhere).
 * The old lines called wantAdaptiveDyeResCfg (the engine's name for wantAdaptiveDyeRes), two helpers that moved too
 * (`fullGrids(tier)` is `fullGrids(dev, s)`, s.tier being that tier; `isWideEuclidPlane(domain)` is
 * `isWideEuclidPlane(dev, s)`), and `isPowerVrD()`, the GL renderer's test, whose answer is s.powerVrD.
 */
export function dyeRes(dev, s) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { domain, chart, zoom, tier, dyeOnlyNow, DYE_RES_FLAT, DYE_RES, domHx, domHy, displayFilter, stepRate, lastCanvasW, lastCanvasH, powerVrD, inkPitch } = s;
  const wantAdaptiveDyeResCfg = wantAdaptiveDyeRes;
    const full = wantAdaptiveDyeResCfg(domain, chart, zoom, {
      dyeResFlat: DYE_RES_FLAT, currentDyeRes: DYE_RES, isPhone, domHx, domHy, displayFilter, stepRate, dyeOnly: dyeOnlyNow,
    });
    // (the lowest level, which a small card alone is given, plan-late.js: its picture has .62 of the size and shows no
    // finer ink. No rule below gives more at that level)
    const base = tier >= 3 ? Math.max(Math.min(384, full), full / 2) : full;
    if (!domain || displayFilter === 'bilinear' || stepRate === 2) return base;
    // (a rosette's one cell is 6.4 units wide, and the picture shows 3.2 of them from the point to its nearer side: 1024
    // texels were 1.5 device px to a texel in the laptop's picture of before, and 2.1 over the whole of its window since
    // his notes of Fri 11 Dec 2026, 16:38 and 18:24, where the top line says "blurry")
    if (
      domain.rosette && !isPhone && !isTouch && gpuClass === 'desktop_high' && tier === 0
      && Math.min(lastCanvasW, lastCanvasH) >= 1800
    ) return Math.max(1536, base);
    if (
      domain.kind === 'H' && domain.colorSym && !domain.times
      && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
      && fullGrids(dev, s)
    ) return Math.max(1024, base);
    // (not of BASE, which named the half-plane and the disc: the log-radial disc and the band came after it and drew from 512,
    //  at the laptop's size 1.9 and 5.2 px to a texel in the middle one of the catalogue's 88 surfaces, Sun 27 Dec 2026. By what
    //  the view shows the next chart has it by itself: from 1.5 px on to a texel in the middle of the piece, for its others are larger, and the page calls an ink soft from 1.65 on (SHARP_MAX, fidelity.js). A hair over that
    //  the view had a window of finer ink instead, of 1,536 texels a side where these are 1,024, and with no steeper sides)
    if (
      ((domain.kind === 'H' && (inkPitch > 1.5 || (lastCanvasW >= 2500 && lastCanvasH >= 1900)))
        || (domain.kind === 'E' && domain.frieze && chart === 'ring' && lastCanvasW >= 1200 && lastCanvasH >= 1000))
      && !isPhone && !isTouch && gpuClass === 'desktop_high' && tier === 0
    ) return Math.max(1024, base);
    if (
      domain.kind === 'H' && !isPhone && isTouch && tier <= 1 && Math.min(lastCanvasW, lastCanvasH) >= 950
      && (gpuClass === 'tablet_high' || (chart === 'disc' && Math.max(domHx, domHy) >= 0.55))
    ) return Math.max(1024, base);
    if (domain.kind === 'H' && chart === 'klein' && isPhone && fullGrids(dev, s)) return Math.max(512, base);
    // (not of BASE: a strip, on a desk since Sat 19 Dec 2026, when 512 texels were 2.5 px each on the laptop, on a tablet since
    //  Sun 27 Dec; and what a long one has besides)
    if (
      domain.kind === 'E' && !domain.rosette && chart === 'plane'
      && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
      && tier <= 1 && isWideEuclidPlane(dev, s)
    ) {
      const fine = tier === 0 && DEVICE_PREDICATES.desktopHighNoTouch(dev) && (domain.frieze || !domain.tc?.turn);
      return Math.max(fine ? flatInk(domain, Math.min(lastCanvasW, lastCanvasH)) : 1024, base);
    }
    if (powerVrD && !dyeOnlyNow) {
      return Math.min(base, domain.kind === 'E' ? (domain.rosette ? 512 : 256) : 384);
    }
    return base;
}

/**
 * Whether the bloom is left unmade ahead of its first use (where programs are staged, at the first flat or hyperbolic
 * piece): on mobile_low, by the engine's class or its GL context's, under the governor. The old line asked
 * `flag('perf.governor')` in its last term: its value is s.perfGovernor, read at every call (reading it does nothing).
 */
export function lowExtras(dev, s) {
  const gpuClass = dev.gpuClass, glGpuClass = s.devGl.gpuClass;
  const { perfGovernor } = s;
      const skipLowExtras = (gpuClass === 'mobile_low' || glGpuClass === 'mobile_low') && perfGovernor === true;
  return skipLowExtras;
}

/**
 * Whether the sparks and specks are left out altogether (neither their programs nor their textures are made): on
 * mobile_low, by the engine's class or its GL context's, under the governor. The same test as lowExtras, in a run of
 * its own further down where the resources are made; the flag's value is s.perfGovernor, read at every call.
 */
export function lowSparks(dev, s) {
  const gpuClass = dev.gpuClass, glGpuClass = s.devGl.gpuClass;
  const { perfGovernor } = s;
    const skipSparks = (gpuClass === 'mobile_low' || glGpuClass === 'mobile_low') && perfGovernor === true;
  return skipSparks;
}

/**
 * The size of the finer ink window a zoom opens (ensureChildZoom, the flat and the hyperbolic windows): the caller's
 * desktop size (2048 flat; 2560, or the card's largest texture, hyperbolic) on a desk of the class desktop_high (the
 * named form desktopHighNoTouch), and none elsewhere, so that the window's engine takes its own default. Of the GL
 * context's class: `dev` is ctx.devGl.
 */
export function zoomChildDyeRes(dev, s) {
  const { desktopRes } = s;
    const childDyeRes = DEVICE_PREDICATES.desktopHighNoTouch(dev) ? desktopRes : undefined;
  return childDyeRes;
}

/**
 * The hyperbolic zoom window's desktop size (2560, brought down to the card's largest texture), and the options its
 * engine is made with: on a touch device that is no phone, or on tablet_high, the tablet's sizes and a flow grid of
 * 144. Of the GL context's class (`dev` is ctx.devGl) and the card's largest texture. The options are the old
 * call's last argument, a record made at each call as before; out.extraOpts is that record.
 */
export function hypZoomChild(dev, s, out) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { glMaxTextureSize } = s;
    const wantDeskHypRes = (glMaxTextureSize >= 256 && glMaxTextureSize < 2560) ? glMaxTextureSize : 2560;
    const tabletHigh = !isPhone && (gpuClass === 'tablet_high' || isTouch);
  out.wantDeskHypRes = wantDeskHypRes;
  out.extraOpts =
      tabletHigh ? { tabletHigh: true, gpuClass, simRes: 144 } : { gpuClass };
  return out;
}

/**
 * The sphere's zoom window: whether the device takes the tablet's sizes (any touch device that is no phone, or
 * tablet_high), and its ink grid (1280 on a desk of desktop_high, the named form desktopHighNoTouch; 768 on a tablet;
 * the engine's default on a phone). Of the GL context's class (`dev` is ctx.devGl). The engine hands the window a flow
 * grid of 128 on a tablet in the call that makes it, a line with an effect, which stays there.
 */
export function sphereZoomChild(dev, s, out) {
  const { isPhone, isTouch, gpuClass } = dev;
    const tabletHigh = !isPhone && (gpuClass === 'tablet_high' || isTouch);
    const childDyeRes = DEVICE_PREDICATES.desktopHighNoTouch(dev)
      ? 1280
      : (tabletHigh ? 768 : undefined);
  out.tabletHigh = tabletHigh;
  out.childDyeRes = childDyeRes;
  return out;
}

/**
 * Whether a finger is moving the picture: never under Play or the brush; else the caller's word, on a touch device
 * only, where the caller gives one; else as it was. A rule with memory: its last answer is s.activeMovingTouch, and the
 * engine stores the new one. `optsObj` is what render or the step was handed (render's args, the step's options).
 */
export function movingTouchNext(dev, s) {
  const { isTouch } = dev;
  const { optsObj } = s;
  let { activeMovingTouch } = s;
    if (optsObj && (optsObj.playing || optsObj.painting)) {
      activeMovingTouch = false;
    } else if (optsObj && 'movingTouch' in optsObj) {
      activeMovingTouch = !!(isTouch && optsObj.movingTouch);
    }
  return activeMovingTouch;
}

/**
 * Whether the card's heat is watched at all: only on the two strong classes of the GL context (`dev` is ctx.devGl),
 * and never on a phone: the named form highClassNotPhone, whose negation the old line spelled. The old line opened the
 * branch that cools the latch and returns: the engine keeps that branch, and asks the monitor for its numbers only
 * where this is true, as before.
 */
export function gpuHotWatched(dev, s) {
  return DEVICE_PREDICATES.highClassNotPhone(dev);
}

/**
 * Whether the card counts as hot (which halves the cusps' cadence and lets the step's surrogate in): hot at once over
 * 13.0 ms of its own time or 14.5 ms of its queue's; cool again after 30 readings in a row under 10.5 and 10.0. Where the
 * browser tells no time of the card (ms 0: WebKit, so every iPad) the queue alone cools it, in 120, two to a picture and so
 * a second: until Fri 25 Dec 2026 nothing did, and after one late picture the Jets were solved in fewer turns until another
 * surface was opened. A latch: its last state comes in s (gpuHot, gpuHotCoolFrames) with the monitor's two times the engine
 * read (ms, qMs), and the engine stores the new state, both fields, where it stored them. Reads no view.
 */
export function gpuHotNext(dev, s, out) {
  const { ms, qMs } = s;
  let { gpuHot, gpuHotCoolFrames } = s;
    if (ms > 13.0 || qMs > 14.5) {
      gpuHot = true;
      gpuHotCoolFrames = 0;
    } else if (gpuHot && ms < 10.5 && qMs < 10.0) {
      gpuHotCoolFrames++;
      if (gpuHotCoolFrames >= (ms > 0 ? 30 : 120)) {
        gpuHot = false;
        gpuHotCoolFrames = 0;
      }
    }
  out.gpuHot = gpuHot;
  out.gpuHotCoolFrames = gpuHotCoolFrames;
  return out;
}

/**
 * The engine's own resolution scale, where the governor is off and the step rate full (the engine's gate before it
 * keeps it there; with the governor on, the default, the scale is held at 1): a frame time between 3 and 150 ms is
 * smoothed into emaFrameMs, and on a touch device 8 slow frames in a row (over 18.5 ms) take the scale to 0.75, then
 * 0.62; 30 fast ones (the smoothed time under 17.5) take it back to 0.75, then 1. A machine with memory: its last
 * state comes in s with the frame's time (dtMs), and the engine stores the four fields where it stored them. `isMobile`
 * is the engine's name for the touch flag; it is handed devView.
 */
export function drsNext(dev, s, out) {
  const isMobile = dev.isTouch;
  const { dtMs } = s;
  let { emaFrameMs, slowStreak, fastStreak, drsScale } = s;
      if (dtMs > 3 && dtMs < 150) {
        emaFrameMs = 0.88 * emaFrameMs + 0.12 * dtMs;
        if (isMobile) {
          if (dtMs > 18.5) {
            slowStreak++;
            fastStreak = 0;
            if (slowStreak >= 8 && drsScale > 0.63) {
              drsScale = drsScale > 0.8 ? 0.75 : 0.62;
              slowStreak = 0;
            }
          } else {
            slowStreak = 0;
            if (emaFrameMs < 17.5 && drsScale < 1.0) {
              fastStreak++;
              if (fastStreak >= 30) {
                drsScale = drsScale < 0.7 ? 0.75 : 1.0;
                fastStreak = 0;
              }
            } else {
              fastStreak = 0;
            }
          }
        }
      }
  out.emaFrameMs = emaFrameMs;
  out.slowStreak = slowStreak;
  out.fastStreak = fastStreak;
  out.drsScale = drsScale;
  return out;
}

/**
 * Whether a sphere opens with its low level's setup: at the half step rate, or under the cheap filter (which level 2
 * sets). The old line read the two knobs: their values are s.stepRateKnob and s.displayFilterKnob, the second read at
 * every call (reading a knob does nothing). Reads no view.
 */
export function sphereLowTier(dev, s) {
  const { stepRateKnob, displayFilterKnob } = s;
        const lowTier = stepRateKnob === 2 || displayFilterKnob === 'bilinear';
  return lowTier;
}

// ---- render: the levers below are called from render. A lever that reads the frame's class is handed `devNow`, the
// frame's own view (made once beside the frame's class); one that reads the two flags alone, or no view, is handed
// devView, the engine's first view. Each reads the record the engine keeps for the render, filled before each call with
// what the old lines read at that moment. (resolveMaxRenderArea, among them, is the function maxRenderArea calls.)

/**
 * The picture's display filter at rest: the caller's, else the sharp one under the governor unless the frame's class
 * is mobile_low or the knob is forced, else the knob's. 1 where it is the cheap (bilinear) one. The old lines asked
 * `flag('perf.governor')` first, as the engine still does: its value is s.perfGovernor.
 */
export function keepSharp(dev, s) {
  const { gpuClass } = dev;
  const { perfGovernor, filterForced, args, rawFilterKnob } = s;
        const keepSharpStatic = perfGovernor === true && gpuClass !== 'mobile_low' && !filterForced;
        const kFilter = args.displayFilter || (keepSharpStatic ? 'catmull' : rawFilterKnob);
        const useBilinear = kFilter === 'bilinear' ? 1 : 0;
  return useBilinear;
}

// ---- moved whole from src/fluid-gl-programs.js, which exports it from here (its text and its parameters as they were)

/** Maximum offscreen/display render pixel budget per GPU class and governor tier. */
export function resolveMaxRenderArea(gpuClass, tier, opts = null) {
  const renderer = opts && typeof opts.renderer === 'string' ? opts.renderer : '';
  if (POWERVR_D_RE.test(renderer)) return 0.60e6;
  if (gpuClass === 'desktop_high') return tier === 0 ? 12.0e6 : 1.0e6;
  if (gpuClass === 'tablet_high') return tier >= 2 ? 1.65e6 : 3.25e6;
  if (gpuClass === 'desktop_igpu') return tier === 0 ? 1.65e6 : 1.0e6;
  if (gpuClass === 'mobile_mid') return 1.45e6;
  return tier === 0 ? 1.45e6 : 0.60e6;
}

/**
 * The lever beside resolveMaxRenderArea: the picture's budget in device pixels by the class, the level and the GL
 * renderer (a PowerVR D-Series card has 0.60 Mpx whatever its class and level). The render calls it with the frame's
 * view, where it called the function with the frame's class (src/fluid-gl.js:1846 at df5c945), and with the same
 * record of options, made at each call as before.
 */
export function maxRenderArea(dev, s) {
  const { gpuClass } = dev;
  const { tier, renderer } = s;
  return resolveMaxRenderArea(gpuClass, tier, { renderer });
}

/**
 * Whether a tablet is in fast motion (a touch device that is no phone, outside Play and the brush, under a moving
 * finger or a motion of 0.40 or more): 6 shutter taps instead of 8 (shutterTapCap), and shorter blur passes in
 * src/fluid-gl-render.js. It reads the two flags alone: it is handed devView, the engine's first view.
 */
export function fastTouchShut(dev, s) {
  const { isPhone, isTouch } = dev;
  const { playOrPaintR, activeMovingTouch, mAlphaR } = s;
        const fastTouchShut = !playOrPaintR && !isPhone && isTouch && (activeMovingTouch || mAlphaR >= 0.40);
  return fastTouchShut;
}

/**
 * The ink grid wanted while a zoom window is shown: the one there is, except in the Klein chart, and except a smaller
 * one at a lowered level. `wantDyeRes` comes in as the grids' rule gave it (dyeRes) and leaves as render goes on with
 * it. Reads no view.
 */
export function dyeResUnderChild(dev, s) {
  const { childActiveNow, chart, tierR, DYE_RES } = s;
  let { wantDyeRes } = s;
          if (childActiveNow && chart !== 'klein' && !(tierR >= 1 && wantDyeRes < DYE_RES)) {
            wantDyeRes = DYE_RES;
          }
  return wantDyeRes;
}

/**
 * The most exposures the shutter may take: 4 on a phone, 6 on a tablet in fast motion, 8 otherwise, under the cap of
 * the knob the level sets (rawTapCap, at most 8: the engine's line before clamps it). It reads the phone flag alone:
 * it is handed devView.
 */
export function shutterTapCap(dev, s) {
  const { isPhone } = dev;
  const { rawTapCap, fastTouchShut } = s;
        const tapCap = Math.min(rawTapCap, isPhone ? 4 : (fastTouchShut ? 6 : 8));
  return tapCap;
}

/**
 * Whether a sphere's turn may add exposures: under the shutter, on a sphere, at the full cap (a phone and a moving
 * tablet never: their cap is under 8). The old line opened the block in which the engine measures the turn: the engine
 * keeps that measure behind this answer, as before. Reads no view.
 */
export function sphereTapsOn(dev, s) {
  const { shut, kindNow, tapCap } = s;
        if (shut && kindNow === 'S' && tapCap >= 8) {
          return true;
        }
  return false;
}

/**
 * The exposures a sphere's turn adds where sphereTapsOn says it may: a turn of more than 12 px takes up to 10, or 8 in
 * a picture over 1.8 Mpx or zoomed in twice, at 0.45 an exposure a px. `travelPx` is the turn the engine measured
 * (the shutter's travel), `nTaps` the count so far, and the new count is returned. Reads no view.
 */
export function sphereTaps(dev, s) {
  const { wPx, hPx, zoom, travelPx } = s;
  let { nTaps } = s;
          const sMaxTaps = (wPx * hPx > 1.8e6 || zoom >= 2) ? 8 : 10;
          if (travelPx > 12) nTaps = Math.max(nTaps, Math.min(sMaxTaps, Math.ceil(travelPx * 0.45)));
  return nTaps;
}

/**
 * The filter the shutter samples with: the cheap one (1) under the cheap display filter; in the half-plane on a tablet
 * over 2.2 Mpx (and then the moving picture is drawn smaller: movingLeastNext reads wideTabletUhpShut), and over 1.2
 * Mpx with the fast shutter; in the half-plane on any device over 3.2 Mpx; at a lowered level when the picture moves
 * fast; under 6 exposures or more in a large picture or on a sphere; on a phone in fast motion. Of the frame's view.
 * Several values: out.wideTabletUhpShut and out.shutFilter, both at every call.
 */
export function shutterFilter(dev, s, out) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { tierR, activeMovingTouch, mAlphaR, nTaps, shutOpen, wPx, hPx, kindNow, shut, useFastShutter, currentDomain, chart, useBilinear } = s;
        const tierBilinearShut = tierR >= 1 && (activeMovingTouch || mAlphaR >= 0.35 || nTaps >= 6 || shutOpen > 1.35);
        const deskBilinearShut = nTaps >= 6 && (wPx * hPx > 1.35e6 || kindNow === 'S') && (mAlphaR >= 0.25 || kindNow === 'S');
        const tabletUhpShut = !!(shut && useFastShutter && currentDomain.kind === 'H' && chart === 'uhp' && !isPhone && (isTouch || gpuClass === 'tablet_high') && wPx * hPx > 1.2e6);
        const wideDeskUhpShut = !!(shut && useFastShutter && currentDomain.kind === 'H' && chart === 'uhp' && wPx * hPx > 3.2e6);
        const wideTabletUhpShut = !!(shut && currentDomain.kind === 'H' && chart === 'uhp' && !isPhone && (isTouch || gpuClass === 'tablet_high') && wPx * hPx > 2.2e6);
        const shutFilter = (useBilinear || wideTabletUhpShut || tabletUhpShut || wideDeskUhpShut || (shut && useFastShutter && (tierBilinearShut || deskBilinearShut || (isPhone && (activeMovingTouch || mAlphaR >= 0.40))))) ? 1 : 0;
  out.wideTabletUhpShut = wideTabletUhpShut;
  out.shutFilter = shutFilter;
  return out;
}

/**
 * Whether the frame is heavy, for the bloom: a tablet's (tablet_high, or any touch device that is no phone) under
 * live cusps, on a sphere or at a lowered level; a desk's (desktop_high) in a picture over 1.85 Mpx, a frieze over 1.2,
 * a sphere, live cusps or a lowered level. Of the frame's view; out.tabletHeavyR and out.deskHeavyR, both at every
 * call. The old lines asked `cuspGL.count()` where the cusps' engine was made: s.cuspGL says whether it is (its
 * truth is all the lines take of it) and s.cuspCount is its count, read at every call (a getter: reading it does
 * nothing); `ctx.lastCuspCadence` is s.lastCuspCadence.
 */
export function bloomHeavy(dev, s, out) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { cuspGL, cuspCount, lastCuspCadence, currentDomain, tierR, wPx, hPx } = s;
        const tabletHeavyR = (gpuClass === 'tablet_high' || (!isPhone && isTouch))
          && ((cuspGL && cuspCount > 0 && lastCuspCadence !== 'off')
            || currentDomain.kind === 'S'
            || tierR >= 1);
        const deskHeavyR = gpuClass === 'desktop_high'
          && (wPx * hPx > 1.85e6
            || (currentDomain.frieze && wPx * hPx > 1.2e6)
            || currentDomain.kind === 'S'
            || (cuspGL && cuspCount > 0 && lastCuspCadence !== 'off')
            || tierR >= 1);
  out.tabletHeavyR = tabletHeavyR;
  out.deskHeavyR = deskHeavyR;
  return out;
}

/**
 * The bloom's mip levels in a frame: none over a large picture (12 Mpx on desktop_high, 6 elsewhere) or on mobile_low
 * at level 2; 1 on a PowerVR D-Series card (s.powerVrDR, the renderer's test, which the engine reads); 3 on a desk of
 * desktop_high whose frame is not heavy; 2 everywhere else. Of the frame's view, as the fixture of the tools has it.
 */
export function bloomLevels(dev, s) {
  const { isPhone, gpuClass } = dev;
  const { tierR, wPx, hPx, powerVrDR, tabletHeavyR, deskHeavyR } = s;
        // (the light about a jet is a part of its look: 6 Mpx left the laptop's whole window, 7.4 since his notes of
        // Fri 11 Dec 2026, 16:38 and 18:24, without it, and with the scissors on it came back)
        let bloomLevels = ((tierR >= 2 && gpuClass === 'mobile_low') || wPx * hPx > (gpuClass === 'desktop_high' ? 12.0e6 : 6.0e6))
          ? 0
          : (powerVrDR
            ? 1
            : ((isPhone || gpuClass === 'mobile_low' || gpuClass === 'mobile_mid' || gpuClass === 'desktop_igpu' || tabletHeavyR || deskHeavyR)
              ? 2
              : (gpuClass === 'desktop_high' && !deskHeavyR ? 3 : 2)));
  return bloomLevels;
}

/** The least size of a tablet's moving picture under a long smear, from level 1 on (movingScale, fluid-quality.js, says when). */
const FAR_LEAST = 0.62;

/**
 * The least size a moving picture of the hyperbolic plane may have: a rule with memory, as the fixture of the tools
 * has it. The last answer is s.leastShutScale, and the engine stores the new one where it stored it. Of the frame's
 * view.
 *
 * A moving picture on the hyperbolic plane is drawn at a part of its size, as small as the device needs it, and
 * only under a smear that hides what is left out: the drawing finds the smear and says how large (movingScale,
 * fluid-quality.js), so that the picture is whole again before its shutter closes. ("When it stops scrolling …
 * the thickness jumps", 8 Dec 2026, 12:40.) A tablet of the strongest class gives up some in the wide half-plane
 * alone. Under a hand that lifts while the picture goes on, the part grows back a little at a time.
 *
 * Two values: leastShutScale, and farShutScale, the least size under a long smear (FAR_LEAST), which remembers nothing.
 */
export function movingLeastNext(dev, s, out) {
  const { isPhone, gpuClass } = dev;
  const { currentDomain, shut, wideTabletUhpShut, activeMovingTouch, playOrPaintR, mAlphaR, tierR, wPx, hPx } = s;
  let { leastShutScale } = s;
        const hyp = currentDomain.kind === 'H';
        let least = 1.0;
        if (!shut || !hyp) leastShutScale = 1.0;
        else {
          if (wideTabletUhpShut) least = 0.68;
          else if (activeMovingTouch && isPhone) least = mAlphaR <= 0.15 ? 1.0 : Math.max(0.67, 1.0 - 0.33 * Math.min(1, (mAlphaR - 0.15) / 0.55));
          else if (activeMovingTouch && tierR >= 1 && gpuClass !== 'tablet_high') least = 0.75;
          else if ((!activeMovingTouch || gpuClass === 'tablet_high') && wPx * hPx > 1.35e6 && mAlphaR > 0.20) least = Math.max(0.78, 1.0 - 0.22 * Math.min(1, (mAlphaR - 0.20) / 0.35));
          const back = least - leastShutScale;
          leastShutScale = back <= 0.02 ? least : leastShutScale + 0.35 * back;
        }
  out.leastShutScale = leastShutScale;
  // (not of BASE. His iPad lost 16 % of its pictures under a finger on the band at level 1, and 6 % on the disc, 16 to
  // 23 Dec 2026: the picture and the first two of the shutter's passes are most of such a frame, and both go by this size)
  out.farShutScale = shut && hyp && !playOrPaintR && gpuClass === 'tablet_high' && tierR >= 1 ? FAR_LEAST : 1.0;
  return out;
}

/**
 * The moving-touch bit the frame's record hands the branch renderers: the caller's word, on a touch device only (a
 * second copy of movingTouchNext's rule, without its Play and brush exception). The old line stored it in the record:
 * the engine still does, with this value. It reads the touch flag alone: it is handed devView.
 */
export function frameMovingTouch(dev, s) {
  const { isTouch } = dev;
  const { args } = s;
        const movingTouch = !!(isTouch && args.movingTouch);
  return movingTouch;
}

export const LEVERS = Object.freeze({
  base: {
    from: 'src/fluid-gl.js:89,91,93-96',
    dev: 'dev',
    when: 'load',
    reads: ['SPHERE_SIM_RES_PHONE', 'SPHERE_SIM_RES_DESKTOP', 'SPHERE_DYE_RES_PHONE', 'SPHERE_DYE_RES_DESKTOP'],
    // (the four are src/fluid-sphere-gl.js's constants, lane D's: 64, 96, 256 and 512 at BASE and now; and two
    // values of each beside them, so that a lever that took one for another, or a number of its own, is seen)
    edges: {
      SPHERE_SIM_RES_PHONE: [64, 63],
      SPHERE_SIM_RES_DESKTOP: [96, 97],
      SPHERE_DYE_RES_PHONE: [256, 255],
      SPHERE_DYE_RES_DESKTOP: [512, 513],
    },
    odd: '',
  },
  classBeforeGl: {
    from: 'src/fluid-gl.js:184',
    dev: 'dev',
    when: 'load',
    reads: ['opts', 'opts.gpuClass'],
    // (createFluidGL's `opts = {}`: the record, or null where a caller hands null; a class named, '' and a name no
    // rule knows)
    edges: { opts: [null, {}, { gpuClass: undefined }, { gpuClass: '' }, { gpuClass: 'mobile_low' }, { gpuClass: 'desktop_high' }, { gpuClass: 'a name no rule knows' }] },
    odd: '',
  },
  isWideEuclidPlane: {
    from: 'src/fluid-gl.js:818-823',
    dev: 'none',
    when: 'view',
    reads: ['domain', 'domain.e1', 'domain.e2', 'lastCanvasW', 'lastCanvasH'],
    // (a cell whose longer side is 2.5 by each of its four numbers, one under it, one over it, one whose two numbers
    // make it; a cell with one side, or none, given; the picture's sides about 900, one long and one short)
    edges: {
      domain: [
        { e1: [2.5, 0], e2: [0, 1] }, { e1: [0, 2.5], e2: [1, 0] }, { e1: [1, 0], e2: [2.5, 0] }, { e1: [1, 0], e2: [0, 2.5] },
        { e1: [2.4, 0], e2: [0, 1] }, { e1: [2.6, 0], e2: [0, 1] }, { e1: [1.5, 2], e2: [0, 1] }, { e1: [2.5, 0] }, {},
      ],
      lastCanvasW: [899, 900, 901, 2000],
      lastCanvasH: [899, 900, 901, 2000],
    },
    odd: '',
  },
  gridDisplayFilter: {
    from: 'src/fluid-gl.js:846-849',
    dev: 'dev',
    when: 'view',
    reads: ['perfGovernor', 'stepRate', 'displayFilterKnob', 'devGl', 'devGl.gpuClass'],
    edges: { perfGovernor: [true, false, 1, undefined], stepRate: [1, 2, 3], displayFilterKnob: ['catmull', 'bilinear', undefined] },
    odd: '',
  },
  fullGrids: {
    from: 'src/fluid-gl.js:856',
    dev: 'dev',
    when: 'view',
    reads: ['tier'],
    edges: { tier: [0, 1, 2, 3] },
    odd: '',
  },
  simGrid: {
    from: 'src/fluid-quality.js:42-44,50-74',
    dev: 'none',
    when: 'view',
    reads: ['domain', 'domain.kind', 'domain.rosette', 'domain.domHalf', 'chart', 'baseSimRes', 'isPhone', 'domHx', 'domHy', 'displayFilter', 'stepRate'],
    // (each kind, a rosette; a piece's half-widths about 0.36 and 0.88, by each of its two numbers, or none, when the
    // caller's domHx and domHy stand in for them; every chart it names and two it does not, and none; a base that is
    // no number, not over 0, 1, and none that is finite)
    edges: {
      domain: [
        null, { kind: 'S' }, { kind: 'E', rosette: true }, { kind: 'E' }, { kind: 'H' },
        { kind: 'H', domHalf: [0.9, 0.1] }, { kind: 'H', domHalf: [0.1, 0.9] },
        { kind: 'H', domHalf: [0.35, 0.1] }, { kind: 'H', domHalf: [0.36, 0.1] }, { kind: 'H', domHalf: [0.37, 0.1] },
        { kind: 'H', domHalf: [0.87, 0.1] }, { kind: 'H', domHalf: [0.88, 0.1] }, { kind: 'H', domHalf: [0.89, 0.1] },
      ],
      chart: ['proj', 'ring', 'riemann', 'inverted', 'plane', 'disc', 'klein', 'uhp', undefined],
      baseSimRes: [undefined, -1, 0, 1, 144, Infinity],
      isPhone: [false, true],
      domHx: [undefined, 0.1, 0.35, 0.36, 0.37, 0.87, 0.88, 0.89],
      domHy: [undefined, 0.1],
      displayFilter: ['catmull', 'bilinear'],
      stepRate: [1, 2, 3],
    },
    odd: 'the sphere\'s early return gives what the last line gives it anyway: a sphere not returned there meets no other arm (each asks for E or H) and is given its base at the end. A wide hyperbolic piece is 0.88 here and WIDE_PIECE, 0.85, for the ink (wantAdaptiveDyeRes). The base by the phone flag (128 or 160) is a copy of src/fluid-gl.js\'s, which always hands its own',
  },
  simRes: {
    from: 'src/fluid-gl.js:861-875',
    dev: 'dev',
    when: 'view',
    reads: ['domain', 'domain.kind', 'domain.colorSym', 'domain.times', 'domain.rosette', 'domain.domHalf', 'domain.e1', 'domain.e2',
      'chart', 'BASE_SIM_RES', 'domHx', 'domHy', 'displayFilter', 'stepRate', 'tier', 'lastCanvasW', 'lastCanvasH'],
    // (each arm's surface: a colour-symmetric piece narrow and wide, one without the symmetry, a wallpaper narrow and
    // wide, a frieze, a rosette, a sphere, none; the plane and two other charts; both filters; the step rates; the
    // levels about where the grids stop being full; a window narrow and wide)
    edges: {
      domain: [
        null, { kind: 'H', colorSym: true }, { kind: 'H', colorSym: true, domHalf: [0.9, 0.9] }, { kind: 'H', colorSym: true, times: true }, { kind: 'H' },
        { kind: 'E', e1: [1, 0], e2: [0, 1] }, { kind: 'E', e1: [2.5, 0], e2: [0, 1] },
        { kind: 'E', frieze: true, e1: [2.5, 0], e2: [0, 1] }, { kind: 'E', rosette: true, e1: [2.5, 0], e2: [0, 1] }, { kind: 'S' },
      ],
      chart: ['plane', 'disc', 'proj'],
      BASE_SIM_RES: [128, 160],
      domHx: [0.5],
      domHy: [0.5],
      displayFilter: ['catmull', 'bilinear'],
      stepRate: [1, 2, 3],
      tier: [0, 1, 2],
      lastCanvasW: [899, 2000],
      lastCanvasH: [2000],
    },
    odd: '',
  },
  dyeGrid: {
    from: 'src/fluid-quality.js:42-44,81-110',
    dev: 'none',
    when: 'view',
    reads: ['domain', 'domain.kind', 'domain.rosette', 'domain.frieze', 'domain.domHalf', 'chart', 'zoom', 'dyeResFlat', 'currentDyeRes', 'isPhone',
      'domHx', 'domHy', 'displayFilter', 'stepRate', 'dyeOnly'],
    // (each kind, a rosette, a frieze; a piece's half-widths about 0.36 and WIDE_PIECE (0.85), by each of its two
    // numbers, or none, when the caller's domHx and domHy stand in; every chart it names and none; the zoom about
    // 1.55 and 1.75 and between them; a base and a current grid that are no number, not over 0, 1, and about 1024)
    edges: {
      domain: [
        null, { kind: 'S' }, { kind: 'E', rosette: true }, { kind: 'E' }, { kind: 'E', frieze: true }, { kind: 'H' },
        { kind: 'H', domHalf: [0.1, 0.9] },
        { kind: 'H', domHalf: [0.35, 0.1] }, { kind: 'H', domHalf: [0.36, 0.1] }, { kind: 'H', domHalf: [0.37, 0.1] },
        { kind: 'H', domHalf: [0.84, 0.1] }, { kind: 'H', domHalf: [0.85, 0.1] }, { kind: 'H', domHalf: [0.86, 0.1] },
      ],
      chart: ['proj', 'ring', 'riemann', 'inverted', 'plane', 'disc', 'klein', 'uhp', undefined],
      zoom: [undefined, 1.54, 1.55, 1.6, 1.74, 1.75],
      // (2048: a base over 1024, so that the zoom's threshold, which the current grid picks, is seen in what is given)
      dyeResFlat: [undefined, 0, 1, 300, 1024, 2048, Infinity],
      currentDyeRes: [undefined, -1, 0, 1, 1023, 1024],
      isPhone: [false, true],
      domHx: [undefined, 0.1],
      domHy: [undefined, 0.1],
      displayFilter: ['catmull', 'bilinear'],
      stepRate: [1, 2],
      dyeOnly: [false, true],
    },
    odd: 'the three charts it names for a wide hyperbolic piece are all the hyperbolic charts: the chart picks the threshold alone (0.36 in Klein, WIDE_PIECE elsewhere), and a piece is wide at 0.85 here and at 0.88 for the flow (wantAdaptiveSimRes). The ink without flow (opts.dyeOnly) is false wherever src/fluid-loop.js sets it. The base by the phone flag (256 or 512) is a copy of src/fluid-gl.js\'s, which always hands its own. A frieze in the ring off a phone is left out of the wide charts\' 1024, and src/fluid-gl.js gives it 1024 again in a large desktop window',
  },
  dyeRes: {
    from: 'src/fluid-gl.js:881-915',
    dev: 'dev',
    when: 'view',
    reads: ['domain', 'domain.kind', 'domain.rosette', 'domain.frieze', 'domain.tcCells', 'domain.tc', 'domain.tc.turn', 'domain.colorSym', 'domain.times', 'domain.domHalf', 'domain.e1', 'domain.e2',
      'chart', 'zoom', 'tier', 'dyeOnlyNow', 'DYE_RES_FLAT', 'DYE_RES', 'domHx', 'domHy', 'displayFilter', 'stepRate', 'lastCanvasW', 'lastCanvasH', 'powerVrD', 'inkPitch'],
    // (each rule's surface: a rosette, a colour-symmetric piece, a plain one, a frieze by itself, two and three in one piece,
    // a wallpaper; the charts the rules name; the levels about 0 and 1; the picture's sides at and one under each number they
    // are set against (900, 950, 1000, 1200, 1800, 1900, 2500), at and one over those from which three strips, two and one get
    // finer ink (1152, 1728, 2304); the half-widths about 0.55 by the larger of the two)
    edges: {
      // (and a narrow piece, under 0.36: the base a phone is given in Klein is then under the 512 its rule raises it to)
      domain: [
        null, { kind: 'E', rosette: true }, { kind: 'H', colorSym: true }, { kind: 'H', colorSym: true, times: true }, { kind: 'H' }, { kind: 'H', domHalf: [0.1, 0.1] },
        { kind: 'E', frieze: true, e1: [2, 0], e2: [0, 3] }, { kind: 'E', frieze: true, tcCells: 2, e1: [4, 0], e2: [0, 3] }, { kind: 'E', frieze: true, tcCells: 3, e1: [6, 0], e2: [0, 3] },
        // (a wallpaper; three of its cells in one, where that is drawn to 2222's size and where time turns round; and one that has 4 units of area as 2222's has, twice)
        { kind: 'E', e1: [1, 0], e2: [0, 1] }, { kind: 'E', tcCells: 3, tc: {}, e1: [12, 0], e2: [0, 4] }, { kind: 'E', tcCells: 3, tc: { turn: {} }, e1: [12, 0], e2: [0, 4] }, { kind: 'E', tcCells: 2, tc: {}, e1: [4, 0], e2: [0, 2] },
      ],
      chart: ['uhp', 'disc', 'klein', 'ring', 'plane'],
      zoom: [1],
      tier: [0, 1, 2, 3],
      dyeOnlyNow: [false, true],
      DYE_RES_FLAT: [256, 512],
      DYE_RES: [512],
      domHx: [0.54, 0.55],
      domHy: [0.1, 0.6],
      displayFilter: ['catmull', 'bilinear'],
      stepRate: [1, 2],
      lastCanvasW: [899, 900, 949, 950, 999, 1000, 1152, 1153, 1199, 1200, 1728, 1729, 1799, 1800, 2304, 2305, 2499, 2500],
      lastCanvasH: [899, 900, 949, 950, 999, 1000, 1152, 1153, 1728, 1729, 1799, 1800, 1899, 1900, 2304, 2305],
      powerVrD: [false, true],
      inkPitch: [0, 1.5, 1.51],
    },
    odd: 'its first test lets a phone and a lowered level through, where the flow grid\'s (simRes) stops both. The PowerVR D-Series ceiling is met only where no rule above has returned: a phone in Klein at a level that keeps the full grids is given 512 or more by the rule before it, over the D-Series\' 384',
  },
  lowExtras: {
    from: 'src/fluid-gl.js:1136',
    dev: 'dev',
    when: 'view',
    reads: ['devGl', 'devGl.gpuClass', 'perfGovernor'],
    edges: { perfGovernor: [true, false, 1, undefined] },
    odd: '',
  },
  lowSparks: {
    from: 'src/fluid-gl.js:1144',
    dev: 'dev',
    when: 'view',
    reads: ['devGl', 'devGl.gpuClass', 'perfGovernor'],
    edges: { perfGovernor: [true, false, 1, undefined] },
    odd: '',
  },
  zoomChildDyeRes: {
    from: 'src/fluid-gl.js:1223',
    dev: 'devGl',
    when: 'event',
    reads: ['desktopRes'],
    // (the flat window's 2048, the hyperbolic one's 2560 and a card's smaller limit)
    edges: { desktopRes: [2048, 2560, 1024] },
    odd: '',
  },
  hypZoomChild: {
    from: 'src/fluid-gl.js:1230-1231,1238',
    dev: 'devGl',
    when: 'event',
    reads: ['glMaxTextureSize'],
    // (no limit read; at, under and over 256 and 2560; the largest card's)
    edges: { glMaxTextureSize: [0, 255, 256, 257, 2559, 2560, 2561, 16384] },
    odd: 'its name says a class (tablet_high) and its test is any touch device that is no phone, or that class; the window\'s engine makes the same test again (src/fluid-hyp-zoom-gl.js). At a largest texture of 2560 both arms of the size give 2560',
  },
  sphereZoomChild: {
    from: 'src/fluid-gl.js:1244-1247',
    dev: 'devGl',
    when: 'event',
    reads: [],
    edges: {},
    odd: 'its name says a class (tablet_high) and its test is any touch device that is no phone, or that class',
  },
  movingTouchNext: {
    from: 'src/fluid-gl.js:1346-1350',
    dev: 'dev',
    when: 'frame',
    reads: ['optsObj', 'optsObj.playing', 'optsObj.painting', 'optsObj.movingTouch', 'activeMovingTouch'],
    // (nothing handed; Play, the brush, both, and either with the caller's word; the word given as each value, and as a
    // field that is there with no value; no word)
    edges: {
      optsObj: [
        null, {}, { playing: true }, { painting: true }, { playing: false, painting: false }, { playing: false, painting: true }, { playing: true, movingTouch: true },
        { painting: true, movingTouch: true }, { movingTouch: true }, { movingTouch: false }, { movingTouch: 1 }, { movingTouch: undefined },
      ],
      activeMovingTouch: [false, true],
    },
    odd: '',
  },
  gpuHotWatched: {
    from: 'src/fluid-gl.js:1355',
    dev: 'devGl',
    when: 'frame',
    reads: [],
    edges: {},
    odd: '',
  },
  gpuHotNext: {
    from: 'src/fluid-gl.js:1363-1372',
    dev: 'none',
    when: 'frame',
    reads: ['ms', 'qMs', 'gpuHot', 'gpuHotCoolFrames'],
    // (no time, a small one, and each number at, under and over; the cool count where the next reading reaches 30, and 120)
    edges: {
      ms: [0, 1, 10.4, 10.5, 10.6, 12.9, 13.0, 13.1],
      qMs: [0, 9.9, 10.0, 10.1, 14.4, 14.5, 14.6],
      gpuHot: [false, true],
      gpuHotCoolFrames: [0, 28, 29, 30, 118, 119, 120],
    },
    odd: '',
  },
  drsNext: {
    from: 'src/fluid-gl.js:1477-1500',
    dev: 'dev',
    when: 'frame',
    reads: ['dtMs', 'emaFrameMs', 'slowStreak', 'fastStreak', 'drsScale'],
    // (the frame's time at and over 3, 18.5 and 150, and where the smoothed time meets 17.5 (17.5 from 17.4, 17.5,
    // 17.6); the streaks where the next frame reaches 8 and 30; the scale at and about each number it is set against)
    edges: {
      dtMs: [3, 4, 16, 17.5, 18.5, 18.6, 149, 150],
      emaFrameMs: [10, 17.4, 17.5, 17.6, 20],
      slowStreak: [0, 6, 7],
      fastStreak: [0, 28, 29],
      drsScale: [0.62, 0.63, 0.64, 0.65, 0.7, 0.8, 0.85, 0.95, 1.0],
    },
    odd: '',
  },
  sphereLowTier: {
    from: 'src/fluid-gl.js:1717',
    dev: 'none',
    when: 'view',
    reads: ['stepRateKnob', 'displayFilterKnob'],
    edges: { stepRateKnob: [1, 2, 3, undefined], displayFilterKnob: ['catmull', 'bilinear', undefined] },
    odd: '',
  },
  keepSharp: {
    from: 'src/fluid-gl.js:1838-1840',
    dev: 'devNow',
    when: 'frame',
    reads: ['perfGovernor', 'filterForced', 'args', 'args.displayFilter', 'rawFilterKnob'],
    edges: {
      perfGovernor: [true, false, 1, undefined],
      filterForced: [false, true],
      args: [{}, { displayFilter: 'bilinear' }, { displayFilter: 'catmull' }, { displayFilter: '' }],
      rawFilterKnob: ['catmull', 'bilinear', undefined],
    },
    odd: 'the sharp filter\'s name is chosen and never asked: only \'bilinear\' is (useBilinear), so the arm that keeps it sharp gives 0 by not being bilinear',
  },
  maxRenderArea: {
    from: 'src/fluid-gl-programs.js:39-45',
    dev: 'devNow',
    when: 'frame',
    reads: ['tier', 'renderer'],
    // (no renderer, the D-Series card, another card, a renderer that is no string, and one that is no string and names
    // the D-Series when it is made one)
    edges: {
      tier: [0, 1, 2, 3],
      renderer: ['', 'ANGLE (Imagination Technologies Vulkan 1.4.317 (PowerVR D-Series DXT-48-1536))', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', 42, { toString() { return 'PowerVR D-Series'; } }],
    },
    odd: 'the last line gives mobile_low and every class it does not name (one misspelt or added later) the same budget',
  },
  fastTouchShut: {
    from: 'src/fluid-gl.js:1896',
    dev: 'dev',
    when: 'frame',
    reads: ['playOrPaintR', 'activeMovingTouch', 'mAlphaR'],
    edges: { playOrPaintR: [false, true], activeMovingTouch: [false, true], mAlphaR: [0, 0.39, 0.40, 0.41, 1] },
    odd: '',
  },
  dyeResUnderChild: {
    from: 'src/fluid-gl.js:1910-1912',
    dev: 'none',
    when: 'frame',
    reads: ['childActiveNow', 'chart', 'tierR', 'wantDyeRes', 'DYE_RES'],
    edges: { childActiveNow: [false, true], chart: ['klein', 'disc', 'uhp'], tierR: [0, 1, 2], wantDyeRes: [256, 512, 1024], DYE_RES: [512] },
    odd: '',
  },
  shutterTapCap: {
    from: 'src/fluid-gl.js:1934',
    dev: 'dev',
    when: 'frame',
    reads: ['rawTapCap', 'fastTouchShut'],
    edges: { rawTapCap: [0, 2, 4, 6, 8], fastTouchShut: [false, true] },
    odd: 'the last arm\'s 8 is no cap: the knob\'s value is clamped to 8 on the engine\'s line before',
  },
  sphereTapsOn: {
    from: 'src/fluid-gl.js:1942',
    dev: 'none',
    when: 'frame',
    reads: ['shut', 'kindNow', 'tapCap'],
    edges: { shut: [false, true], kindNow: ['S', 'H', 'E'], tapCap: [2, 4, 6, 7, 8] },
    odd: '',
  },
  sphereTaps: {
    from: 'src/fluid-gl.js:1947-1948',
    dev: 'none',
    when: 'frame',
    reads: ['wPx', 'hPx', 'zoom', 'travelPx', 'nTaps'],
    // (the picture at 1.8 Mpx and between it and 1.9; the zoom about 2; the travel about 12, and where 0.45 an exposure
    // a px gives a whole count (20) or crosses one when moved (18); a count under and at the caps)
    edges: { wPx: [1000, 1800, 1850], hPx: [1000], zoom: [1, 1.9, 2], travelPx: [11, 12, 13, 18, 20, 30], nTaps: [2, 8] },
    odd: '',
  },
  shutterFilter: {
    from: 'src/fluid-gl.js:1956-1961',
    dev: 'devNow',
    when: 'frame',
    reads: ['tierR', 'activeMovingTouch', 'mAlphaR', 'nTaps', 'shutOpen', 'wPx', 'hPx', 'kindNow', 'shut', 'useFastShutter',
      'currentDomain', 'currentDomain.kind', 'chart', 'useBilinear'],
    // (the motion about 0.25, 0.35 and 0.40; the picture (1000 px by the second side) at and just over 1.2, 1.35, 2.2
    // and 3.2 Mpx, and small; the exposures about 6, the shutter's opening about 1.35; the half-plane and another chart)
    edges: {
      tierR: [0, 1],
      activeMovingTouch: [false, true],
      mAlphaR: [0, 0.24, 0.25, 0.34, 0.35, 0.39, 0.40],
      nTaps: [5, 6],
      shutOpen: [1, 1.35, 1.36],
      wPx: [1000],
      hPx: [100, 1200, 1250, 1350, 1355, 2200, 2250, 3200, 3250],
      kindNow: ['S', 'H'],
      shut: [false, true],
      useFastShutter: [false, true],
      currentDomain: [{ kind: 'H' }, { kind: 'E' }],
      chart: ['uhp', 'disc'],
      useBilinear: [0, 1],
    },
    odd: 'deskBilinearShut asks no device, though its name says desk, and wideDeskUhpShut neither; the tablet\'s rules test any touch device that is no phone, or the class tablet_high',
  },
  bloomHeavy: {
    from: 'src/fluid-gl.js:1962-1971',
    dev: 'devNow',
    when: 'frame',
    reads: ['cuspGL', 'cuspCount', 'lastCuspCadence', 'currentDomain', 'currentDomain.kind', 'currentDomain.frieze', 'tierR', 'wPx', 'hPx'],
    // (the cusps' engine made or not, with none and one cusp, under each cadence; each surface and a frieze; the picture
    // (1000 px by the second side) at and just over 1.2 and 1.85 Mpx, and small)
    edges: {
      cuspGL: [false, true],
      cuspCount: [0, 1],
      lastCuspCadence: ['auto', 'off', 'half'],
      currentDomain: [{ kind: 'H' }, { kind: 'S' }, { kind: 'E', frieze: true }, { kind: 'E' }],
      tierR: [0, 1],
      wPx: [1000],
      hPx: [100, 1200, 1250, 1850, 1855],
    },
    odd: 'its name for the tablet says a class (tablet_high) and its test is any touch device that is no phone, or that class',
  },
  bloomLevels: {
    from: 'src/fluid-gl.js:1975-1981',
    dev: 'devNow',
    when: 'frame',
    reads: ['tierR', 'wPx', 'hPx', 'powerVrDR', 'tabletHeavyR', 'deskHeavyR'],
    edges: {
      tierR: [0, 1, 2, 3],
      wPx: [5900, 6000, 6100, 11900, 12000, 12100],
      hPx: [1000],
      powerVrDR: [false, true],
      tabletHeavyR: [false, true],
      deskHeavyR: [false, true],
    },
    odd: 'the arm that gives 2 names three classes that the arm after it gives 2 as well: only the phone flag and the two heavy scenes decide there. And in the last arm `!deskHeavyR` always holds: the arm before it has taken every frame whose deskHeavyR is true',
  },
  movingLeastNext: {
    from: 'src/fluid-gl.js:1990-2001',
    dev: 'devNow',
    when: 'frame',
    reads: ['currentDomain', 'currentDomain.kind', 'shut', 'wideTabletUhpShut', 'activeMovingTouch', 'playOrPaintR', 'mAlphaR', 'tierR', 'wPx', 'hPx', 'leastShutScale'],
    edges: {
      currentDomain: [{ kind: 'H' }, { kind: 'E' }, { kind: 'S' }],
      shut: [true, false],
      wideTabletUhpShut: [false, true],
      activeMovingTouch: [false, true],
      playOrPaintR: [false, true],
      mAlphaR: [0, 0.14, 0.145, 0.15, 0.16, 0.19, 0.195, 0.20, 0.21, 0.42, 0.54, 0.55, 0.56, 0.69, 0.70, 0.71, 1],
      tierR: [0, 1, 2, 3],
      wPx: [1340, 1350, 1360],
      hPx: [1000],
      leastShutScale: [1.0, 0.985, 0.975, 0.9, 0.75, 0.68, 0.5],
    },
    odd: 'each ramp\'s floor sits where the ramp ends, so its inner Math.min(1, …) decides nothing; `back <= 0.02` and `back < 0.02` never differ for two sizes between 0.5 and 1',
  },
  frameMovingTouch: {
    from: 'src/fluid-gl.js:2031',
    dev: 'dev',
    when: 'frame',
    reads: ['args', 'args.movingTouch'],
    edges: { args: [{}, { movingTouch: true }, { movingTouch: false }, { movingTouch: 1 }, { movingTouch: 0 }] },
    odd: 'a second copy of movingTouchNext\'s rule, without its exception under Play and the brush: the record handed to the branch renderers can say a finger moves the picture where the engine\'s own state says it does not',
  },
});
