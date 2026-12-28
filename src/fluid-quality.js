// fluid-quality.js — how fine the fluid is kept and drawn: the thresholds of the zoom windows, the size of a moving picture,
// the moments of its shutter, a brush's size on the screen and the numbers a viscosity stands for. What it hands on besides:
//
//   fluid-ppt.js          how far the ink's texels are stretched on the screen, over the visible part of every chart
//   fluid-child-plan.js   where a zoom window should stand, for a hyperbolic or a spherical chart
//   plan-fluid.js         the grids' sizes, by device and level

import { TAP_PITCH_PX } from './exposure-spacing.js';
import { isSheetChart } from './chart-kinds.js';

export { regionPpt, sampleUhpFold, cubeStepCss, sphereDyeCoverage, computeViewportPptGrid } from './fluid-ppt.js';
export { discDetailRadius, computeHypChildPlan, computeSphereChildPlan } from './fluid-child-plan.js';

// The half-width threshold in Poincare disc units above which a hyperbolic domain counts as wide: moved whole into
// src/plan-fluid.js with the ink grid's rule that reads it (below); this module exports it from there as before.
export { WIDE_PIECE } from './plan-fluid.js';

/** PPT threshold above which nested fine-scale zoom child solvers activate. */
export const CHILD_PPT_THRESHOLD = 1.45;

/** PPT threshold above which spherical tangent-plane zoom child solver activates. */
export const SPHERE_CHILD_PPT_THRESHOLD = 1.60;

/**
 * How large a moving picture is drawn before the shutter goes over it, as a part of the still one's size: `least`
 * where the frame's smear hides what is left out, and all of it where the picture hardly moves. `smear` is how far
 * the picture goes while the frame is exposed, in device px.
 *
 * The half-plane on a tablet was drawn at 0.68 as soon as it moved at all, and whole again in the first frame after
 * the shutter had closed: as a drag came to rest the picture was 14 % sharper from one frame to the next, under his
 * eye ("I don't want to have these sharp transitions between qualities while I'm looking at the picture", 7 Dec 2026,
 * 14:31). By the smear it is whole before the shutter closes. Every device goes by this rule: a phone (0.67) and the
 * laptop (0.78) went by the speed of the hand, and were still small in their last moving frame.
 *
 * `far`: the size under a long smear, where that is less than `least` (a tablet at a lowered level: movingLeastNext,
 * plan-fluid.js). A quick finger smears the picture over 100 to 800 px, and what 10 px of smear hide at 0.78 of the size a
 * long one hides at much less. The size goes on from `least` at 10 px to `far` at FAR_SMEAR, by the smear alone, so that a
 * stroke that slows down gives the picture back as it slows. `long`: the smear this second part goes by, which is less than
 * `smear` where the middle of the picture hardly moves (sizeHypShutter, fluid-display-hyp-shut.js).
 */
const FAR_SMEAR = 60;
export function movingScale(smear, least, far = 1, long = smear) {
  const t = Math.max(0, Math.min(1, (smear - 2) / 8)), near = 1 - (1 - least) * t * t * (3 - 2 * t);
  if (!(far < least)) return near;
  const u = Math.max(0, Math.min(1, (long - 10) / (FAR_SMEAR - 10)));
  return near - (least - far) * u * u * (3 - 2 * u);
}

// The adaptive velocity/pressure simulation grid resolution for a domain & chart, and the adaptive dye texture
// resolution for a domain, chart and zoom level, with the helper both called (which charts of a flat surface are its
// wide views): moved whole, with their text and their parameters, into src/plan-fluid.js (Sun 13 Dec 2026, the
// levers' wave), where the decisions by device and level stand together. This module exports them from there as before.
export { wantAdaptiveSimRes, wantAdaptiveDyeRes } from './plan-fluid.js';

/**
 * The moments of the fluid's shutter for an exposure with a soft end (exposure.js), in passes over the sharp picture:
 * `n2` in the pass that paints the screen, weighed by the exposure's shape (exposureWeights), and `n1` and `n0` in the
 * passes before it, each of which fills the gaps of the next evenly. `n1` and `n2` come in as the even step's;
 * `reachPx` is the picture's way over the whole exposure, its soft end too, in CSS px. The n0 * n1 * n2 moments stand
 * no further than TAP_PITCH_PX apart.
 *
 * `few`: a phone, and a tablet under a finger, where a read of the whole screen counts. Six moments in the last pass
 * are enough: a step of 37 px on his phone leaves 1.5 jnd in six and 1.6 in eight, where the even step leaves 10.6
 * (ghost-model.js). They cost two reads a pixel more than the even step's four. The passes before, at two thirds of
 * the size, have as few as fill the gaps: one up to five moments, two of about the square root each from there on.
 */
export function softFlowPlan({ n1, n2 }, reachPx, few = false) {
  const last = few ? 6 : Math.max(6, n2 + (n2 & 1));
  const fill = Math.max(1, Math.ceil(reachPx / (last * TAP_PITCH_PX) - 1e-9));
  if (few ? fill <= 5 : fill <= n1) return { n0: 1, n1: few ? Math.max(2, fill) : n1, n2: last };
  // (20 moments at most in either: a way of 3200 px in the fewest, the edge of the half-plane in a fast drag)
  const mid = Math.min(20, few ? Math.ceil(Math.sqrt(fill)) : Math.max(n1, Math.ceil(fill / 20)));
  return { n0: Math.min(20, Math.ceil(fill / mid)), n1: mid, n2: last };
}

/** The moments of a shutter of one pass stand no further apart than this, in pixels of the picture that they are read from. */
const ONE_PASS_PITCH = 0.75;
/**
 * The same moments in one pass over the sharp picture, where that reads no more than the passes of `plan` do: how many, or 0 where the way is too long for it. `px`: the way over
 * the whole exposure, its soft end too, in pixels of the sharp picture; `soft`: that soft end, for which their number is even (exposureWeights); `most`: how many the pass's program has places for
 * (on a screen of one or one and a half pixels to a CSS pixel the two passes of a quick step read more often than that, and what was over was left out of the picture: up to a quarter of the step).
 *
 * Play goes 7 pixels a picture on his laptop. The two passes laid 8 times 9 moments over them, a tenth of a pixel apart, in 17 reads: nobody can tell those from ten that stand
 * three quarters of a pixel apart, and a pass over the whole window costs the card something before it has read anything. In his default view it was one of three such
 * (Sun 27 Dec 2026, 20:29: "a significant number of hitches").
 */
export function onePassMoments({ n0 = 1, n1, n2 }, px, soft = 0, most = Infinity) {
  const n = Math.max(4, Math.ceil(px / ONE_PASS_PITCH - 1e-9)), even = soft > 0 ? n + (n & 1) : n;
  return even <= Math.min(most, (n0 > 1 ? n0 : 0) + n1 + n2) ? even : 0;
}

/**
 * Compute zoom- and chart-normalized brush radius, velocity gain, and dye alpha gain
 * so interactive Fluid/Jets strokes retain consistent screen-space thickness and perceptual
 * pixel intensity across zoom levels (1x..32x) and projections.
 */
export function computeBrushNormalization(zoom, domain, chart, opts = {}) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const baseRadius = Number.isFinite(opts.baseRadius) && opts.baseRadius > 0
    ? opts.baseRadius
    : (domain && Number.isFinite(domain.splatRadius) && domain.splatRadius > 0 ? domain.splatRadius : 0.12);
  const kind = domain && domain.kind ? domain.kind : 'H';
  const chartBoost = kind === 'H' ? (chart === 'klein' ? 0.85 : chart === 'uhp' ? 0.92 : 1) : (kind === 'S' && isSheetChart(chart) ? 0.9 : 1);
  const scaleFactor = Math.max(0.03, Math.min(2.5, (1 / Math.pow(z, 0.7)) * chartBoost));
  const splatRadius = Math.max(0.006, Math.min(0.45, baseRadius * scaleFactor));
  return {
    zoom: z,
    chart: chart || (kind === 'E' ? 'plane' : kind === 'S' ? 'globe' : 'disc'),
    scaleFactor,
    splatRadius,
    dyeRadius: Math.max(0.005, splatRadius * 0.82),
    velGain: Math.min(2.4, Math.max(1.0, Math.pow(z, 0.35))),
    alphaGain: Math.min(1.48, Math.max(1.0, 1.0 + 0.24 * Math.log2(Math.max(1, z)))),
  };
}

// One-scale mode: child zoom windows sample the parent's flow (zero sub-scale eddies) while owning fine dye.
export const MULTISCALE_DEFAULT = false;

export const ONE_SCALE = Object.freeze({ anchorRate: 0.3, parentCrisp: 0, velBox: 1 });

const clamp = (x, lo, hi) => (x < lo ? lo : (x > hi ? hi : x));

/**
 * Normalize effective velocity damping, curl confinement, explicit viscous smoothing,
 * and child synthetic cascade amplitude from a normalized viscosity parameter [0..1]
 * and active simulation grid resolution.
 *
 * At viscosity = 0.5 (default, Dec 5 look), velFade and curl match baseVelFade and
 * baseCurl without amplifying curl linearly with SIM_RES. Jets (curl <= 12) keeps
 * cascadeScale = 0 across all viscosity values so parent and child share one model.
 */
export function resolveViscosityTuning({
  velFade = 0.985,
  curl = 28,
  viscosity = 0.5,
  simRes = 160,
} = {}) {
  const baseVelFade = Number.isFinite(velFade) ? clamp(velFade, 0.9, 1) : 0.985;
  const baseCurl = Number.isFinite(curl) ? Math.max(0, curl) : 28;
  const v = Number.isFinite(viscosity) ? clamp(viscosity, 0, 1) : 0.5;
  const res = Number.isFinite(simRes) && simRes > 0 ? Math.max(96, simRes) : 160;

  const fadeScale = v <= 0.5 ? (0.55 + 0.90 * v) : (1.0 + 3.0 * (v - 0.5));
  const effVelFade = clamp(1 - (1 - baseVelFade) * fadeScale, 0.90, 0.9985);
  const curlMult = v <= 0.5 ? (2.2 - 2.4 * v) : (1.0 - 1.5 * (v - 0.5));
  const effCurl = Math.max(0, baseCurl * curlMult);

  const smoothBase = v <= 0.5 ? (0.006 * (v / 0.5)) : (0.006 + 0.134 * ((v - 0.5) / 0.5));
  const velSmooth = clamp(smoothBase * (res / 160), 0, 0.24);
  const cascadeScale = (baseCurl <= 12 || effCurl <= 12)
    ? 0
    : clamp(((effCurl - 12) / 16) * 0.28, 0, 0.45);

  return {
    viscosity: v,
    velFade: effVelFade,
    curl: effCurl,
    velSmooth,
    cascadeScale,
  };
}
