// plan-fluid-sphere.js — the decisions by device and by level of the sphere's fluid (src/fluid-sphere-gl.js) and of its
// finer window (src/fluid-sphere-zoom-gl.js), each a pure function of the device's view and of plain facts: lane D of
// the levers' wave.
//
// Why (docs/reports/skips-ghosts-refactors, sections 3 to 5, request r7; his words, Sun 13 Dec 2026: "The 706 places to
// decide how to draw frame is too much. It needs to be centralized, and the contexting needs to be reduced
// significantly", and "the main focus here is to refactor things without changing functionality"): each run of
// decision lines left its engine word for word and is a lever here, so that a tool can list it (tools/plan-space.mjs)
// and a change of one can be proven without a browser. The move changed nothing: each lever's old lines are kept in
// test/legacy/plan-fluid-sphere.mjs as git has them at BASE, and test/plan-fluid-sphere.test.js finds the two the same
// on every cell. A contradiction or a dead arm moved as it was found, and its lever's `odd` says so.
//
// THE VIEWS the engines hand (the head of tools/lib/plan-proof.mjs, step 3):
//   createSphereFluidGL   before its class is set (BASE's line 107), the view of the flags alone, made on the
//                         factory's first line with the flags as it was given them; from 107 on, the same flags under
//                         the class it goes by (the one it was handed, or the one it worked out); in step, that view
//                         under the step's own class where the step names one (`withClass`).
//   createFluidSphereZoomGL   the view it is given: the engine's, of its detector's two flags and no class.
// A lever reads of a view the two flags and the class, and no more, under one set of names whichever view it is
// handed: `const { isPhone, isTouch, gpuClass } = dev;`, or the part of it that it reads (the old lines' `glGpuClass`
// and `gpuClassNow` are `gpuClass` here: the levers' wave 3).
//
// THE ROWS (the levers' wave 3). What the device alone decides is a row: a list of [group, value] pairs, made once at
// load and frozen, in which the first group that holds the device gives the value, and 'any', which holds every device,
// ends the list. This module's one group is 'phone', the view's phone flag. A fact of `s` is never a group: where a
// rule reads one, it stands around the row's value as it was written. rowOf reads a row and makes nothing.

export const BASE = 'df5c945';

/** Whether a group of this module's rows holds the device: 'phone', the phone's flag. */
function holds(dev, group) {
  return group === 'phone' && dev.isPhone;
}

/** The value a row gives the device: that of its first pair whose group holds the device ('any' holds every one). */
function rowOf(dev, row) {
  for (let i = 0; ; i++) {
    const group = row[i][0];   // (past the row's end row[i] is undefined, and this throws: every row ends in 'any')
    if (group === 'any' || holds(dev, group)) return row[i][1];
  }
}

// The sides of a face of the sphere fluid's two cubes before a surface asks for more (BASE's lines 37-40 of
// src/fluid-sphere-gl.js, which gives them out under these names still).
export const SPHERE_SIM_RES_DESKTOP = 96;
export const SPHERE_SIM_RES_PHONE = 64;
export const SPHERE_DYE_RES_DESKTOP = 512;
export const SPHERE_DYE_RES_PHONE = 256;

// base's row: the sides of a face as the engine is made, the velocity's and the dye's, a phone's and any other's.
const BASE_ROW = Object.freeze([
  Object.freeze(['phone', Object.freeze({ BASE_SIM_RES: SPHERE_SIM_RES_PHONE, BASE_DYE_RES: SPHERE_DYE_RES_PHONE })]),
  Object.freeze(['any', Object.freeze({ BASE_SIM_RES: SPHERE_SIM_RES_DESKTOP, BASE_DYE_RES: SPHERE_DYE_RES_DESKTOP })]),
]);

/** The sides of a face of the two cubes as the engine is made: the velocity's and the dye's (BASE_ROW). */
export function base(dev, s, out) {
  const { BASE_SIM_RES, BASE_DYE_RES } = rowOf(dev, BASE_ROW);
  let SIM_RES = BASE_SIM_RES;
  out.BASE_SIM_RES = BASE_SIM_RES;
  out.SIM_RES = SIM_RES;
  out.BASE_DYE_RES = BASE_DYE_RES;
  return out;
}

// pressureBase's row: the pressure iterations a step takes where its caller names none, a phone's and any other's,
// each on a large touch screen and elsewhere (the engine's fact isHighResTouch picks one of the two): a phone takes 12
// either way; any other device 10 on such a screen and 14 elsewhere.
const PRESSURE_BASE_ROW = Object.freeze([
  Object.freeze(['phone', Object.freeze({ highResTouch: 12, other: 12 })]),
  Object.freeze(['any', Object.freeze({ highResTouch: 10, other: 14 })]),
]);

/**
 * The pressure iterations a step takes where its caller names none (PRESSURE_BASE_ROW). `isHighResTouch` is the
 * engine's own answer to "a touch screen of more than two million pixels", which reads the window (BASE's lines 110-115,
 * left in the engine): a fact of `s`, which picks between the row's two counts as it picked between 10 and 14.
 */
export function pressureBase(dev, s) {
  const { isHighResTouch } = s;
  const iters = rowOf(dev, PRESSURE_BASE_ROW);
  const PRESSURE_ITERS = isHighResTouch ? iters.highResTouch : iters.other;
  return PRESSURE_ITERS;
}

// caches' row: how many surfaces' baked fold tables the engine keeps (about 4 MB each), a phone's and any other's.
const FOLD_CACHE_ROW = Object.freeze([Object.freeze(['phone', 2]), Object.freeze(['any', 4])]);

/** How many surfaces' baked fold tables the engine keeps (about 4 MB each; FOLD_CACHE_ROW). */
export function caches(dev) {
  const MAX_FOLD_CACHE = rowOf(dev, FOLD_CACHE_ROW);
  return MAX_FOLD_CACHE;
}

// The shutter's map's side, one row for the two levers that ask it (warmShutterMapSide and shutterMapSide: the old text
// wrote the rule twice, BASE's lines 817 and 1565): 512 on a phone, 1024 on any other device.
const SHUTTER_MAP_SIDE_ROW = Object.freeze([Object.freeze(['phone', 512]), Object.freeze(['any', 1024])]);

/**
 * The side of the shutter's map that the warm step makes where none is made yet. BASE's line 817 is
 * `if (!tentTmpFbo) ensureTentFbo(isPhone ? 512 : 1024);`: the test for a map and the call that makes one stay in the
 * engine, which hands the call this lever's value. What is here is what the call was handed: SHUTTER_MAP_SIDE_ROW.
 */
export function warmShutterMapSide(dev) {
  return rowOf(dev, SHUTTER_MAP_SIDE_ROW);
}

/**
 * The side of a face of the velocity cube for a surface, at its change (setDomain): larger for a larger symmetry
 * group, by the device. `lowTier` is setDomain's option, `G` the order of the surface's group, `BASE_SIM_RES` the side
 * the engine was made with (base).
 */
export function simFaceRes(dev, s) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { lowTier, G, BASE_SIM_RES } = s;
      const hiDesk = !lowTier && !isPhone && !isTouch && gpuClass === 'desktop_high';
      const hiTabSim = !lowTier && !isPhone && gpuClass === 'tablet_high';
      const wantSimRes = !lowTier && G >= 24
        ? (isPhone ? 96 : (hiDesk ? 208 : (hiTabSim && G >= 60 ? 144 : 160)))
        : (!lowTier && G >= 4 ? (isPhone ? 80 : (hiDesk ? 160 : 128)) : BASE_SIM_RES);
  return wantSimRes;
}

/**
 * What the step reads of the motion and the level: the motion as the step counts it, the level rounded, whether a strong
 * card at the full level keeps the whole of every step, whether this step is one of the thinner ones, under motion or at a
 * lower level (`surrogateActive`: stepIters), and whether every second one is put off, its time and its splats carried to
 * the next (`putsOff`). `dev` is the step's view: the engine's, under the step's own class where it names one.
 * `surrogateOn` is the flag fluid.motionSurrogate as the engine read it; the others are the step's options as it was
 * handed them, `playOrPaint` the engine's word for Play or a brush, and `inPairs` that nobody sees them one by one: several go
 * to one picture (a time reversal's solve, a stopped print that is grown: fluid-step.js), or the picture is a film's, which
 * goes by the clock (fluid-gl-sphere-step.js). Fills and returns `out`.
 *
 * putsOff is not of BASE. There every thinner step was put off by turns, so on a phone and on a weak card all of them from
 * level 1 on, at rest too. But level 1 is the best that the Pixel 10's card is ever given (classifyGpu): on that phone the ink of
 * every ball stood still in one picture of two and went two steps in the next, for as long as anybody looked (counted on Thu
 * 31 Dec 2026; "Maybe the quality should drop gradually", his note of Fri 11 Dec, 17:57). A thin step in each picture asks its
 * card for no more than the one with the spots of two pictures in it did, and in the mean for what a wallpaper asks at rest. A
 * card that is late with it gives up its picture's size first (plan-late.js), and then these steps, at level 2. Where nobody
 * sees them by twos they stay so.
 */
export function stepCadence(dev, s, out) {
  const { gpuClass } = dev;
  const { surrogateOn, playOrPaint, motionAlpha, tier, zooming, swipeFast, inPairs } = s;
      const mAlpha = surrogateOn && !playOrPaint && Number.isFinite(motionAlpha) ? Math.max(0, Math.min(1, motionAlpha)) : 0;
      const tierNow = Number.isFinite(tier) ? Math.max(0, Math.round(tier)) : 0;
      const isZooming = !!zooming;
      const isSwipeFast = !isZooming && !playOrPaint && !!swipeFast;
      const strong = gpuClass === 'desktop_high' || gpuClass === 'tablet_high';
      const disableTier0Surrogate = strong && tierNow === 0;
      const surrogateActive = surrogateOn && !isZooming && !playOrPaint && (
        (!disableTier0Surrogate && (mAlpha > 0.28 || (isSwipeFast && mAlpha > 0.15)))
        || tierNow >= (strong ? 2 : 1)
      );
      // (a tablet at level 1 is one that was late, with a picture of three million pixels and more: it puts them off under a fast hand, as it did)
      const putsOff = surrogateActive && (strong || tierNow >= 2 || inPairs);
  out.mAlpha = mAlpha;
  out.tierNow = tierNow;
  out.disableTier0Surrogate = disableTier0Surrogate;
  out.surrogateActive = surrogateActive;
  out.putsOff = putsOff;
  return out;
}

/**
 * The pressure iterations of this step: the count its caller names, else the engine's (pressureBase), lowered while the
 * step is thinned under motion, on a phone at a lower level, under Play or a brush, and on every class but the
 * strongest desk's at a lower level, each only where the caller named none. `dev` is the step's view.
 */
export function stepIters(dev, s) {
  const { isPhone, gpuClass } = dev;
  const { pressureIters, PRESSURE_ITERS, surrogateActive, tierNow, playOrPaint } = s;
      let iters = Number.isFinite(pressureIters) && pressureIters >= 1 ? Math.round(pressureIters) : PRESSURE_ITERS;
      if (surrogateActive && pressureIters === undefined) iters = Math.min(iters, 6);
      if (isPhone && pressureIters === undefined && (tierNow >= 1 || gpuClass === 'mobile_low' || playOrPaint)) {
        iters = Math.min(iters, tierNow >= 2 ? 5 : (tierNow >= 1 || gpuClass === 'mobile_low' ? 6 : 8));
      }
      if ((gpuClass === 'tablet_high' || gpuClass === 'desktop_igpu' || gpuClass === 'mobile_mid' || gpuClass === 'mobile_low')
        && tierNow >= 1 && pressureIters === undefined) {
        iters = Math.min(iters, tierNow >= 2 ? 6 : 8);
      }
  return iters;
}

/**
 * How the dye is carried in this step: 'semilag', one pass that reads it sharp, or 'maccormack', there and back with what
 * the plain reading lost put back (the page's own fluid names the first in every step). The caller's word, else a phone
 * lowered, moving, playing or on a large group, the large dye, or a fast turn under the surrogate take one pass.
 * `dev` is the step's view; `SIM_RES` and `DYE_RES` are the engine's sides of a face in this step.
 */
export function dyeAdvection(dev, s) {
  const { isPhone, gpuClass } = dev;
  const { dyeAdvect, tierNow, mAlpha, SIM_RES, playOrPaint, DYE_RES, surrogateOn, disableTier0Surrogate } = s;
      const phoneSemilag = isPhone && !dyeAdvect && (tierNow >= 1 || gpuClass === 'mobile_low' || mAlpha > 0.20 || SIM_RES >= 96 || playOrPaint);
      const advMode = (dyeAdvect === 'semilag' || phoneSemilag || (DYE_RES >= 768 && !dyeAdvect) || (surrogateOn && !disableTier0Surrogate && mAlpha > 0.35 && !dyeAdvect)) ? 'semilag' : 'maccormack';
  return advMode;
}

/** Whether this step leaves out making the velocity symmetric again, while the view turns fast (it is made so at rest). */
export function velSyncSkip(dev, s) {
  const { surrogateOn, disableTier0Surrogate, mAlpha } = s;
      const skipSyncVel = surrogateOn && !disableTier0Surrogate && mAlpha > 0.28;
  return skipSyncVel;
}

/**
 * The side of a face of the dye cube, asked again in every drawn frame: a strong desk (up to level 1) has the large dye in
 * every chart, on Peirce's square with one of Apple's largest cards alone (`vast`, APPLE_MAX_RE of device-profile.js) and where no time runs backwards (`reversed`), and a strong tablet (at level 0) in all but the three flat maps of the ball (sphere-sheet.js), on a group, on a
 * canvas 900 px wide or more. `curLowTier` is the level latched at the change of surface, `tier` the frame's, `G` the order of the
 * surface's group, `Gs` the chart's geometry, `BASE_DYE_RES` the side the engine was made with (base). At the lowest
 * level, which a small card alone is given (plan-late.js), it is .62 of the desk's, as the picture is: the steps of the
 * ink take such a card longer than the picture does.
 */
export function dyeFaceRes(dev, s) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { curLowTier, tier, G, Gs, wPx, BASE_DYE_RES, reversed, vast } = s;
      const t = tier || 0;
      const hiDesk = !curLowTier && !isPhone && !isTouch && gpuClass === 'desktop_high' && t <= 1;
      const hiTablet = !curLowTier && !isPhone && (gpuClass === 'tablet_high' || (isTouch && gpuClass === 'desktop_high')) && t === 0;
      // (not of BASE: `G >= 2` left the sphere with no symmetry, 1, on the small cube: soft on the globe and blurry on
      //  Lambert's disc in the laptop's window, Sat 19 Dec 2026. A desk gives it the large cube as it gives every group.)
      const anyGroup = hiDesk ? G >= 1 : G >= 2;
      // (nor of BASE: Lee's triangle and Mercator's strip had the small cube on every device, 2.8 px to a texel on
      //  the strip in the laptop's window, and the strip was called blurry in each of his visits of Wed 23 Dec 2026. Since Sun 27 Dec
      //  a desk gives them the large one. A tablet's card has 2.25 times the ink's passes to pay for it, and is not measured yet.
      //  Peirce's square, which stretches the ball the most, kept the small one on a desk too, for there the large one takes an M4 a third longer for a picture at rest (18 to 58 parts in a hundred on four balls, by turns).
      //  One of Apple's largest cards has it since Fri 1 Jan 2027: .2 to .7 ms more for a picture at rest on an M5 Max and none under Play, and a quarter to a third of the wide edges are a quarter narrower.
      //  Where time runs backwards it gives nothing, for what is seen there is the film)
      const peirce = Gs.chartId === 2, sheet = peirce || Gs.chartId >= 5;
      const wantDyeRes = (((hiDesk && !(peirce && (reversed || !vast))) || (hiTablet && !sheet)) && anyGroup && (wPx || 0) >= 900) ? 768 : t >= 3 ? Math.min(320, BASE_DYE_RES) : BASE_DYE_RES;
  return wantDyeRes;
}

// (BASE's lines 78-89 of src/fluid-sphere-gl.js, moved whole: the engine's render is the "render, below" they speak of)
// The two passes of the moving sphere's shutter: n2 = n1 + 1 moments over the step, each filled with n1 (render,
// below), so `effective` = n1 * n2 moments stand evenly along it: 30 to 90, 30 or 56 on a phone or a lower tier.
function chooseSphereFluidTentPlan(travelPx, lowBlur = false) {
  if (!(travelPx >= 0.35)) return null;
  let n1 = 5;
  if (lowBlur) {
    if (travelPx >= 14) n1 = 7;
  } else if (travelPx >= 18) n1 = 9;
  else if (travelPx >= 9) n1 = 8;
  else if (travelPx >= 4) n1 = 6;
  return { n1, n2: n1 + 1, effective: n1 * (n1 + 1) };
}

/**
 * The moments of the moving sphere's two-pass shutter in this frame: `{ n1, n2, effective }`, or null where its chart
 * takes no such shutter or the turn is too short. A phone, and every device below the full level, takes the smaller
 * counts. `canTentChart` is the chart's word, `travelPx` how far the turn carries a point in this frame, `tier` the
 * frame's level.
 */
export function shutterMoments(dev, s) {
  const { isPhone } = dev;
  const { canTentChart, travelPx, tier } = s;
        const plan = canTentChart ? chooseSphereFluidTentPlan(travelPx, isPhone || tier >= 1) : null;
  return plan;
}

/** The side of the map the first pass of the moving sphere's shutter paints into, in a frame (SHUTTER_MAP_SIDE_ROW). */
export function shutterMapSide(dev) {
        const tmpSide = rowOf(dev, SHUTTER_MAP_SIDE_ROW);
  return tmpSide;
}

/**
 * The moments of a short turn of the globe exposed directly by the display program, with no map between: 0 where the
 * frame takes another way (the two-pass shutter where its programs are ready, else the one pass with the caller's
 * taps). `directTaps` is its value before (0: render sets it so and nothing changes it before this), `plan` the
 * shutter's moments (shutterMoments), `sLen` the size of the turn's axis, `globe` the chart's word.
 */
export function directMoments(dev, s) {
  const { plan, sLen, globe, travelPx } = s;
  let { directTaps } = s;
        // The display program is already available on the first drag.
        // A short turn fits into it at <= 0.75 CSS px between moments,
        // with no resampling through a lower-resolution intermediate.
        if (plan && sLen > 1e-6 && globe && travelPx <= 6) {
          directTaps = Math.max(4, Math.ceil(travelPx / 0.75));
  }
  return directTaps;
}

/**
 * The moments of the one-pass shutter, and whether they are jittered, when Peirce's chart slides: more moments for a
 * longer slide, at most 24 on a phone and 64 elsewhere, and no jitter where they stand 1.8 px apart or closer.
 * `dispTaps` and `dispNoJit` are their values before (the direct turn's, else the caller's taps), `Gs` the chart's
 * geometry, `peirceTravelPx` how far the exposure carries a point (since Sun 13 Dec 2026 the frame's travel and its
 * soft end, where it was the frame's travel alone), `nTaps` the caller's taps. `peirceStepPx` is the frame's travel
 * alone: once the soft end is half a step or more, a phone and a tablet count their moments by it and spread
 * them over the whole exposure, as the flat engine's one pass does (chartShutterTaps of plan-fluid-render.js, Mon 14
 * Dec 2026, with the reason). Fills and returns `out`.
 */
export function peirceTaps(dev, s, out) {
  const { isPhone, isTouch } = dev;
  const { Gs, peirceTravelPx, nTaps, peirceStepPx } = s;
  let { dispTaps, dispNoJit } = s;
        if ((Gs.chartId === 2 || Gs.chartId >= 5) && peirceTravelPx > 0.35) {
          const cap = isPhone ? 24 : 64;
          dispTaps = Math.max(nTaps, Math.min(cap, Math.ceil(peirceTravelPx / 1.35)));
    // (not of BASE: a touch screen's count)
    if ((isPhone || isTouch) && peirceTravelPx >= 1.5 * peirceStepPx) dispTaps = Math.max(nTaps, Math.min(cap, Math.ceil(peirceStepPx / 1.35)));
          dispNoJit = (peirceTravelPx / dispTaps) <= 1.8;
  }
  out.dispTaps = dispTaps;
  out.dispNoJit = dispNoJit;
  return out;
}

// zoomBase's row: the finer window's sides by the device, where the caller names none large enough (its velocity's
// and its dye's), and its most pressure iterations: a phone's, and any other's.
const ZOOM_BASE_ROW = Object.freeze([
  Object.freeze(['phone', Object.freeze({ SIM_RES: 128, DYE_RES: 512, PRESSURE_ITERS: 8 })]),
  Object.freeze(['any', Object.freeze({ SIM_RES: 192, DYE_RES: 1024, PRESSURE_ITERS: 10 })]),
]);

/**
 * The finer window's grids as it is made (src/fluid-sphere-zoom-gl.js): its velocity's side and its dye's, each the
 * size the caller names where it names one large enough, else by the device (ZOOM_BASE_ROW); and its most pressure
 * iterations. `dev` is the view of the factory's one flag.
 */
export function zoomBase(dev, s, out) {
  const { simRes, dyeRes } = s;
  const sizes = rowOf(dev, ZOOM_BASE_ROW);
  const SIM_RES = Number.isFinite(simRes) && simRes >= 96 ? Math.round(simRes) : sizes.SIM_RES;
  const DYE_RES = Number.isFinite(dyeRes) && dyeRes >= 256 ? Math.round(dyeRes) : sizes.DYE_RES;
  const PRESSURE_ITERS = sizes.PRESSURE_ITERS;
  out.SIM_RES = SIM_RES;
  out.DYE_RES = DYE_RES;
  out.PRESSURE_ITERS = PRESSURE_ITERS;
  return out;
}

export const LEVERS = Object.freeze({
  base: {
    from: 'src/fluid-sphere-gl.js:100-102',
    dev: 'dev',
    when: 'load',
    reads: [],
    edges: {},
    odd: '',
  },
  pressureBase: {
    from: 'src/fluid-sphere-gl.js:116',
    dev: 'dev',
    when: 'load',
    reads: ['isHighResTouch'],
    edges: { isHighResTouch: [false, true] },
    odd: 'through the page only a phone at the knob\'s default reads this count in a step: off a phone the caller names a count every time (the inventory, F116), so 10 and 14 reach the stats\' pressureIters and no step. isHighResTouch is a second, private "tablet" beside the class tablet_high',
  },
  caches: {
    from: 'src/fluid-sphere-gl.js:714',
    dev: 'dev',
    when: 'load',
    reads: [],
    edges: {},
    odd: '',
  },
  warmShutterMapSide: {
    from: 'src/fluid-sphere-gl.js:817',
    dev: 'dev',
    when: 'frame',
    reads: [],
    edges: {},
    odd: 'one rule written twice: BASE\'s line 1565 (shutterMapSide) picks the side of the map a frame paints into by the same words (both levers read one row now, SHUTTER_MAP_SIDE_ROW), and the warm step makes the map the frame will ask for only while the two agree (the inventory, F817). They are two levers here, as they were two lines',
  },
  simFaceRes: {
    from: 'src/fluid-sphere-gl.js:1208-1212',
    dev: 'dev',
    when: 'view',
    reads: ['lowTier', 'G', 'BASE_SIM_RES'],
    edges: {
      lowTier: [false, true],
      G: [1, 3, 4, 5, 23, 24, 25, 59, 60, 61, 120],
      BASE_SIM_RES: [64, 96],
    },
    odd: 'the `!lowTier` of hiDesk and of hiTabSim decides nothing: both are read only in arms that ask `!lowTier` first. hiDesk is defined again in render (dyeFaceRes, BASE\'s line 1491) with one term more, `(tier || 0) <= 1`, and hiTabSim there as hiTablet, with the level and `G < 60` (the inventory: two predicates of one name). lowTier is latched here until the next change of surface: a level that falls afterwards does not shrink this grid (F1210)',
  },
  stepCadence: {
    from: 'src/fluid-sphere-gl.js:1276-1277,1279-1289',
    dev: 'devNow',
    when: 'frame',
    reads: ['surrogateOn', 'playOrPaint', 'motionAlpha', 'tier', 'zooming', 'swipeFast', 'inPairs'],
    edges: {
      surrogateOn: [false, true],
      playOrPaint: [false, true],
      motionAlpha: [NaN, -0.5, 0, 0.14, 0.15, 0.16, 0.27, 0.28, 0.29, 0.5, 1, 1.5],
      tier: [NaN, -1, 0, 0.5, 1, 1.5, 2, 3],
      zooming: [false, true],
      swipeFast: [false, true],
      inPairs: [false, true],
    },
    odd: 'a step\'s class is the step\'s option, else the engine\'s (BASE\'s line 1278: the view the engine hands, withClass of its own by that option), while simFaceRes and dyeFaceRes read the engine\'s alone: two sources for one fact (the inventory, F1281)',
  },
  stepIters: {
    from: 'src/fluid-sphere-gl.js:1308-1316',
    dev: 'devNow',
    when: 'frame',
    reads: ['pressureIters', 'PRESSURE_ITERS', 'surrogateActive', 'tierNow', 'playOrPaint'],
    edges: {
      pressureIters: [undefined, null, NaN, 0, 0.5, 1, 1.5, 2, 6, 9],
      PRESSURE_ITERS: [4, 7, 10, 12, 14],
      surrogateActive: [false, true],
      tierNow: [0, 1, 2, 3],
      playOrPaint: [false, true],
    },
    odd: 'every cap holds only where the caller named no count, and through the page the caller names one on every device but a phone at the knob\'s default (the inventory, F1309, F1310, F1313): the caps for the surrogate and for the classes look dead off a phone, and once the governor moves the knob a phone\'s clamp is skipped too (two controllers of one lever). On a phone the class cap is never the smaller: the phone\'s clamp before it gives 6 under its 8 at level 1, and 5 under its 6 at level 2',
  },
  dyeAdvection: {
    from: 'src/fluid-sphere-gl.js:1317-1318',
    dev: 'devNow',
    when: 'frame',
    reads: ['dyeAdvect', 'tierNow', 'mAlpha', 'SIM_RES', 'playOrPaint', 'DYE_RES', 'surrogateOn', 'disableTier0Surrogate'],
    edges: {
      dyeAdvect: [undefined, '', 'semilag', 'maccormack'],
      tierNow: [0, 1, 2],
      mAlpha: [0, 0.19, 0.2, 0.21, 0.34, 0.35, 0.36, 1],
      SIM_RES: [64, 95, 96, 97, 208],
      playOrPaint: [false, true],
      DYE_RES: [512, 767, 768, 769],
      surrogateOn: [false, true],
      disableTier0Surrogate: [false, true],
    },
    odd: 'three of the four arms need !dyeAdvect, and through the page the caller always names a method (the inventory, F1317, F1318): there this is dyeAdvect === \'semilag\', which the caller (sphereAdvect, plan-fluid-step.js) asks in every step since Fri 1 Jan 2027',
  },
  velSyncSkip: {
    from: 'src/fluid-sphere-gl.js:1320',
    dev: 'none',
    when: 'frame',
    reads: ['surrogateOn', 'disableTier0Surrogate', 'mAlpha'],
    edges: { surrogateOn: [false, true], disableTier0Surrogate: [false, true], mAlpha: [0, 0.27, 0.28, 0.29, 1] },
    odd: '',
  },
  dyeFaceRes: {
    from: 'src/fluid-sphere-gl.js:1491-1494',
    dev: 'dev',
    when: 'frame',
    reads: ['curLowTier', 'tier', 'G', 'Gs', 'Gs.chartId', 'wPx', 'BASE_DYE_RES', 'reversed', 'vast'],
    edges: {
      curLowTier: [false, true],
      tier: [undefined, NaN, -1, 0, 0.5, 1, 2, 3],
      G: [0, 1, 2, 3, 59, 60, 61],
      Gs: [{ chartId: 0 }, { chartId: 1 }, { chartId: 2 }, { chartId: 3 }, { chartId: 4 }, { chartId: 5 }, { chartId: 6 }],
      wPx: [undefined, NaN, 0, 899, 900, 901],
      BASE_DYE_RES: [256, 512],
      reversed: [false, true],
      vast: [false, true],
    },
    odd: 'hiDesk and hiTablet are defined again here with other terms than in setDomain (simFaceRes: hiDesk without the level, hiTabSim without the level and with G >= 60 on the other side): two predicates of one name (the inventory, F1491, F1493). When the level, the chart or the width crosses a border, the frame that draws makes new cubes, bakes the fold tables again and resamples the dye (setDyeRes): a change of quality and its cost inside one moving frame, told to no meter (F1494)',
  },
  shutterMoments: {
    from: 'src/fluid-sphere-gl.js:78-89,1561',
    dev: 'dev',
    when: 'frame',
    reads: ['canTentChart', 'travelPx', 'tier'],
    edges: {
      canTentChart: [false, true],
      travelPx: [NaN, -1, 0, 0.34, 0.35, 0.36, 3, 4, 5, 8, 9, 10, 13, 14, 15, 17, 18, 19, 40],
      tier: [NaN, 0, 1, 2, 3],
    },
    odd: 'a lower level takes fewer moments here, where the cubemap pass of the flat charts answered the same question the other way on Fri 11 Dec (sphere-gl.js:202-209, "the same at every quality": a lower count showed as copies; the inventory, F1561). The default of lowBlur is never taken: its one caller hands it always',
  },
  shutterMapSide: {
    from: 'src/fluid-sphere-gl.js:1565',
    dev: 'dev',
    when: 'frame',
    reads: [],
    edges: {},
    odd: 'one rule written twice: BASE\'s line 817 (warmShutterMapSide) gives the warm step the same side by the same words (both levers read one row now, SHUTTER_MAP_SIDE_ROW), and makes the map this frame asks for only while the two agree (the inventory, F817)',
  },
  directMoments: {
    from: 'src/fluid-sphere-gl.js:1566-1570',
    dev: 'none',
    when: 'frame',
    reads: ['plan', 'sLen', 'globe', 'travelPx', 'directTaps'],
    edges: {
      plan: [null, { n1: 5, n2: 6, effective: 30 }],
      sLen: [0, 1e-6, 2e-6, 0.5],
      globe: [false, true],
      travelPx: [NaN, 0, 3, 3.76, 5, 6, 6.5, 7],
      directTaps: [0],
    },
    odd: 'the third way is found by trying: where this gives 0, the two-pass shutter is taken only if its programs and map are ready (ensureTentResources, an effect left in the engine), and else the frame falls through to the one pass; only lastBlurStats tells which drew (the inventory, F1569)',
  },
  peirceTaps: {
    from: 'src/fluid-sphere-gl.js:1631-1634',
    dev: 'dev',
    when: 'frame',
    reads: ['Gs', 'Gs.chartId', 'peirceTravelPx', 'nTaps', 'dispTaps', 'dispNoJit', 'peirceStepPx'],
    edges: {
      Gs: [{ chartId: 0 }, { chartId: 2 }, { chartId: 4 }],
      peirceTravelPx: [0.34, 0.35, 0.36, 1.34, 1.35, 1.36, 2.7, 2.71, 3.6, 10, 32.4, 33, 43, 43.2, 44.4, 86.4, 87, 100, 115, 115.2, 118.4, 200],
      nTaps: [0, 1, 2, 3, 8, 23, 24, 25, 63, 64, 65, 100],
      dispTaps: [5],
      dispNoJit: [false, true],
      peirceStepPx: [0.2, 1.35, 1.8, 1.81, 6.66, 6.67, 16.2, 28.8, 28.9, 32.4, 50, 66.6, 66.7, 86.4, 133.3, 133.4, 250],
    },
    odd: '',
  },
  zoomBase: {
    from: 'src/fluid-sphere-zoom-gl.js:432-434',
    dev: 'dev',
    when: 'load',
    reads: ['simRes', 'dyeRes'],
    edges: {
      simRes: [null, NaN, 95, 96, 96.5, 97, 128],
      dyeRes: [null, NaN, 255, 256, 256.5, 257, 1280],
    },
    odd: 'the caller adds a third answer from outside: simRes 128 for a strong tablet or any touch device that is no phone, and dyeRes 1280 on a strong desk with no touch and 768 on a tablet (fluid-gl.js:1244-1248); only the rest falls to these lines, so the table is in two files (the inventory, Z432, Z433). Every phone reaches it as a phone with no touch: the factory is given no touch flag',
  },
});
