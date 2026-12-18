// sphere-gl.js — Hardware WebGL2 Spherical Cubemap Renderer for ALL 3 Spherical Charts
// (3D Globe, Stereographic, Peirce Quincuncial) + Exact SO(3) / 2D-Pan Motion Blur + LRU Cache.
//
// Performance architecture:
//   1. Bakes the canonical S^2 orbifold scene ONCE into a mipmapped SRGB8_ALPHA8 cubemap using
//      precomputed base-ribbon S^2 normals, O(1) per-face bounding-cap culling, and continuous
//      2-rail ribbon subpaths (~15-25x faster than per-segment quads).
//   2. Caches up to 6 baked cubemaps (3 on phones) in an LRU texture pool keyed by orbifold/print/theme
//      (independent of chart & zoom), making globe <-> stereo <-> peirce switches and orbifold revisits 0.0 ms.
//   3. Renders ALL 3 spherical charts (globe, stereo, peirce) directly on the GPU from the same cubemap:
//      4x RGSSAA at rest. On the globe sample the turn directly, in the visible 12-gon, using the 2-pass SO(3)
//      shutter for long turns (30..132 moments, evenly along the previous step). Single-pass over the same step on
//      Stereographic & Peirce Quincuncial.
//   4. Parallel 2-pass shader compilation + 1x1 scissor PSO pre-warm at rest eliminate first-drag stalls.

import { markShape, markBadge, marked, isRingOrder, MARK_FADE, MARK_UNIT, MARK_BADGE_R, markRadius, mirrorInk } from './marks.js';
import { PEIRCE_GLSL, PEIRCE_LUT_GLSL, createPeirceLut, sphereChartGeom, peirceToS2, peirceConformalScale } from './sphere-chart.js';
import { apply3, det3, mul3, parseHexRgb, rgbToLin, rodrigues, toColMajor3, transpose3 } from './gl-math.js';
import { GLSL_HEAD, QUAD_VS, SRGB_GLSL, compileProgramBatch, createTex2D, createGlBuffer } from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import { cross as cross3, dot as dot3, norm as norm3 } from './gl3-mesh.js';
import { earClip2D, exposureSpan, TAP_PITCH_PX } from './chain-gl-geom.js';
import { softEnd, exposureWeights } from './exposure.js';
import { sphereDashSpec, buildCircleDashArcs } from './sphere-dashes.js';
import { sampleArcS2 } from './sphere-draw.js';
import { filterMarksForOmit } from './gen-omit.js';

const TAU = 2 * Math.PI;
const EDGE_MIN = 0.85;
// The map the moving globe's first pass paints into keeps areas (Lambert's: a point at the angle t from the middle of
// the view stands 2 sin(t / 2) from the map's middle), so that the whole near half of the ball has the middle's own
// sharpness and no more. GLOBE_MAP_RMAX is how far the map may reach: 107 degrees, 17 past the rim.
const GLOBE_MAP_RMAX = 1.61;
// The map's texture is made at rest as large as a fast turn of the view asks for: a quarter of a radian a step, and an
// exposure of two steps, its soft end and all (exposure.js).
const FAST_TURN = 0.5;
const I3_F32 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

// ---- Pure SO(3) & Shutter Helpers (exported for unit tests) ----

export const mulSO3 = (A, B) => mul3(A, B);
// (the transpose and Rodrigues' exp([w]_x) of w in radians are gl-math.js's, under the names this file's tests and
// tools/globe-detail.mjs use)
export { transpose3 as transpSO3, rodrigues as rodriguesSO3 };

/** Exact logarithm log(R) -> [wx, wy, wz] in radians for R in SO(3). */
export function logSO3(R) {
  const tr = R[0] + R[4] + R[8];
  const cosTh = Math.max(-1, Math.min(1, 0.5 * (tr - 1)));
  const th = Math.acos(cosTh);
  const rx = R[7] - R[5];
  const ry = R[2] - R[6];
  const rz = R[3] - R[1];
  const s2 = Math.hypot(rx, ry, rz);
  if (th < 1e-7 || s2 < 1e-12) {
    return [0.5 * rx, 0.5 * ry, 0.5 * rz];
  }
  const k = th / s2;
  return [rx * k, ry * k, rz * k];
}

/**
 * Compute screen-space angular velocity omega = [wx, wy, wz] (rad/s) for a frame transition
 * V_prev -> V_now over `stepSec` seconds, where R_delta = V_now * V_prev^T.
 * Looking back tau seconds along the shutter maps screen point p -> R_delta(tau) * p = exp(tau * omega) * p
 * and canonical sphere point q(tau) = V_now^T * exp(tau * omega) * p.
 */
export function sphereDeltaOmega(prevView, curView, stepSec) {
  if (!prevView || !curView || !(stepSec > 1e-6)) return null;
  const Rd = mulSO3(curView, transpose3(prevView));
  const w = logSO3(Rd);
  const mag = Math.hypot(w[0], w[1], w[2]);
  if (!(mag > 1e-9) || !Number.isFinite(mag)) return null;
  const invDt = 1 / stepSec;
  return { wx: w[0] * invDt, wy: w[1] * invDt, wz: w[2] * invDt, radPerSec: mag * invDt };
}

/** The most taps either pass of the globe's shutter takes (the loops of its two shaders). */
export const SPHERE_MAX_TAPS = 16;

/**
 * Choose the 2-pass tap counts (n1, n2 = n1 + 1) for spherical travel `travelPx` (equatorial CSS px over the step).
 * The exposure looks back from this frame's pose over the step to the pose before (T) and, with a soft end, over
 * `soft` of a step more (exposure.js): pass 2 lays n2 moments evenly over that whole length, and pass 1 fills one
 * pass-2 pitch (centred on its moment) with n1, so the n1 * n2 moments stand at equal distances over exactly the
 * exposure. `soft` comes back as much as the moments can carry: the whole length over n1 * n2 is never more than
 * TAP_PITCH_PX, from which neighbouring moments stand apart as copies of a thin line (at the most taps a tent of
 * two steps up to 162 CSS px a frame, an even step up to 324). `steps` is the exposure's length in steps and
 * `effective` the moments in one step of it, which is what the meter is told.
 *
 * The lower tier takes 7 by 8, which carry 75.6 px. A phone's picture is too small for a turn to outrun that
 * (Play x16 reaches 50 px there with a whole soft end). A tablet's is not: on the iPad, which the page takes down a
 * tier under skips, Play x16 reaches 99 px, and the soft end cut to what 56 moments carry (0.53 of a step) leaves
 * three times the ghost of a whole one (7.7 jnd against 2.2 in that view's frames; his notes of Sat 12 Dec 2026
 * came from that screen). So where a soft end is asked and the screen is not a phone's (`phone`), the lower tier
 * takes the moments it needs and no more: 9 by 10 up to a reach of 121 px, the upper tier's 11 by 12 beyond.
 */
export function chooseSphereBlurPlan(travelPx, { lowTier = false, soft = 0, phone = false } = {}) {
  if (!(travelPx >= 0.75)) return { passes: 0, n1: 0, n2: 0, effective: 1, soft: 0, steps: 1 };
  let e = soft > 0 ? Math.min(1, soft) : 0;
  const reach = travelPx * (1 + e);
  let n1 = 5;
  if (lowTier) {
    n1 = reach >= 14 ? 7 : 5;
    if (e > 0 && !phone && reach > 56 * TAP_PITCH_PX) n1 = reach > 90 * TAP_PITCH_PX ? 11 : 9;
  }
  else if (reach >= 220) n1 = 15;
  else if (reach >= 150) n1 = 13;
  else if (reach >= 18) n1 = 11;
  else if (reach >= 9) n1 = 9;
  else if (reach >= 4) n1 = 7;
  const n2 = n1 + 1, moments = n1 * n2;
  if (e > 0 && reach > moments * TAP_PITCH_PX) e = Math.max(0, moments * TAP_PITCH_PX / travelPx - 1);
  return { passes: 2, n1, n2, effective: e > 0 ? Math.max(1, Math.floor(moments / (1 + e))) : moments, soft: e, steps: 1 + e };
}

// A short turn fits into one native-resolution pass at a pitch of at
// most half a backing pixel, including on a high-DPR panel. Longer turns
// use the factored plan above so the moments never grow widely spaced.
export function directSphereTaps(travelPx, dpr) {
  const pixels = travelPx * dpr;
  return travelPx >= 0.75 && pixels <= 12 ? Math.max(8, 4 * Math.ceil(0.5 * pixels)) : 0;
}

// The same angular steps recur over a Play turn. Keep only the rotations in
// screen coordinates, never the view they apply to. The logarithm of two
// successive views carries rounding noise, especially on a short turn.
// Compare to the original sample (never accumulate that tolerance) within
// 1e-13 radian, well below a pixel even at the highest zoom.
const atAngle = (slot, omega, t) => rodrigues(omega.wx * t, omega.wy * t, omega.wz * t);
export function sphereTurnBank() {
  const turns = [];
  return (slot, omega, t) => {
    const x = omega.wx * t, y = omega.wy * t, z = omega.wz * t;
    const last = turns[slot];
    if (last && Math.abs(x - last.x) + Math.abs(y - last.y) + Math.abs(z - last.z) < 1e-13) return last.matrix;
    const matrix = rodrigues(x, y, z);
    turns[slot] = { x, y, z, matrix };
    return matrix;
  };
}

// The four spatial samples of the sharp image take consecutive moments
// of the turn. Each then advances by four moments in canonical space.
// Compute these rotations once a frame, independently of its pixel count.
export function directSphereRotations(viewS, viewT, omega, T, taps, turn = atAngle) {
  const dt = T / taps;
  const pitch = turn(0, omega, dt);
  const first = [mulSO3(viewT, turn(1, omega, 0.5 * dt))];
  for (let i = 1; i < 4; i++) first.push(mulSO3(first[i - 1], pitch));
  return { first, stride: mulSO3(mulSO3(viewT, turn(2, omega, 4 * dt)), viewS) };
}

/** The most moments the one pass of the flat sphere charts takes (the loops of its shader). */
export const SPHERE_CHART_MAX_TAPS = 20;

/**
 * The window of the first pass's map (GLOBE_MAP_RMAX) that a view needs, and how finely it is painted. The view shows
 * the part of the ball between qx0 and qx1 across and qy0 and qy1 up, in radii from its middle; `turn` is the angle of
 * the whole exposure (radians). The window is what that part takes in the map and the way a point at its edge goes in it;
 * `side` is its side in texels, 1.12 to a pixel of the screen in the middle of the ball, `across` pixels across.
 * `reach`: the farthest from the map's middle that the second pass reads.
 */
export function globeMapWindow({ qx0, qx1, qy0, qy1, turn, across, most }) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, low = 1;
  const see = (qx, qy) => {
    const z = Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy)), m = Math.sqrt(2 / (1 + z));
    x0 = Math.min(x0, qx * m); x1 = Math.max(x1, qx * m); y0 = Math.min(y0, qy * m); y1 = Math.max(y1, qy * m); low = Math.min(low, z);
  };
  // (along an edge of the view the map is widest at the edge's end, or where the edge leaves the ball)
  const cut = (q, across) => Math.sign(q) * Math.min(Math.abs(q), Math.sqrt(Math.max(0, 1 - across * across)));
  for (const qx of [qx0, qx1]) for (const qy of [qy0, qy1]) { see(cut(qx, qy), qy); see(qx, cut(qy, qx)); }
  see(qx0, 0); see(qx1, 0); see(0, qy0); see(0, qy1); see(0, 0);
  // (at the angle t from the middle the map moves cos(t / 2) for a turn of one)
  const a = Math.max(0, turn), pad = Math.min(0.45, a * Math.sqrt(0.5 * (1 + low)) + 0.03);
  const half = Math.min(GLOBE_MAP_RMAX, Math.max(0.04, Math.max(0.5 * (x1 - x0), 0.5 * (y1 - y0)) + pad));
  const side = Math.min(most, Math.max(384, Math.round(half * across * 1.12)));
  const far = Math.min(Math.PI, Math.acos(low) + a);
  return { x: 0.5 * (x0 + x1), y: 0.5 * (y0 + y1), half, side, reach: 2 * Math.sin(0.5 * far) + 6 * half / side };
}

/**
 * How many moments the one pass of the stereographic, Peirce, projective and equal-area views takes over an
 * exposure of `travelPx` CSS px a step with a soft end of `soft` steps behind it: as many in each step as the even
 * step had, so a soft end thins nothing out (each pixel lays its own in turn, by its own phase, so what is left
 * between them is grain and not copies). `effective` is the moments in one step, which is what the meter is told.
 */
export function chooseChartBlurTaps(travelPx, { lowTier = false, soft = 0 } = {}) {
  const e = soft > 0 ? Math.min(1, soft) : 0;
  // (the same at every quality: a lower one took six where there are ten, and from one frame to the next the picture
  // was two thirds sharper, a few copies of itself in the middle of a turn. "When the quality setting drops, and the
  // meter flags ghosting, well, this should be fixed", Fri 11 Dec 2026, 17:57. `lowTier` is taken and not used.)
  const base = travelPx >= 16 ? 10 : travelPx >= 6 ? 8 : 6;
  const taps = Math.min(SPHERE_CHART_MAX_TAPS, Math.ceil(base * (1 + e) - 1e-9));
  return { taps, effective: Math.max(1, Math.floor(taps / (1 + e) + 1e-9)), steps: 1 + e };
}

/**
 * Where the two passes' moments stand, as times back from this frame's pose (0), and what each of pass 2's weighs.
 * The exposure is (1 + soft) * T long: the step T back to the pose before, and `soft` of a step beyond it. Pass 2
 * has its n2 at the middles of n2 equal parts of that length; pass 1 fills one such part, centred on its moment,
 * with n1. A pass-2 moment plus a pass-1 moment is one of n1 * n2 moments that stand at equal distances over
 * exactly the exposure: nothing ahead of this pose, none counted twice.
 *
 * `w2` is the light of each of pass 2's moments, summing to 1. With no soft end they are alike: the even average
 * of the step. With one, the exposure is the even step averaged once more over `soft` of a step (exposure.js): it
 * rises over soft * T from this pose, holds, and falls over the last soft * T, a tent of two steps at soft = 1.
 * Each weight is that shape's own share of its part, so the n2 parts are a staircase under it.
 */
export function sphereShutterMoments(T, n1, n2, soft = 0) {
  const e = soft > 0 ? Math.min(1, soft) : 0, len = (1 + e) * T;
  const dt2 = len / n2, dt1 = dt2 / n1;
  const w2 = exposureWeights(n2, e);
  return { tau0_1: -0.5 * dt2 + 0.5 * dt1, dt1, tau0_2: 0.5 * dt2, dt2, w2 };
}

// ---- Color helpers ----

function mixHex(a, b, t) {
  const c1 = parseHexRgb(a), c2 = parseHexRgb(b);
  const r = Math.round((c1[0] + (c2[0] - c1[0]) * t) * 255);
  const g = Math.round((c1[1] + (c2[1] - c1[1]) * t) * 255);
  const bl = Math.round((c1[2] + (c2[2] - c1[2]) * t) * 255);
  return `rgb(${r},${g},${bl})`;
}

function parseColorLin4(str, alphaMul = 1) {
  if (!str || typeof str !== 'string') return [0, 0, 0, alphaMul];
  const s = str.trim();
  if (s[0] === '#') {
    const lin = rgbToLin(parseHexRgb(s));
    return [lin[0], lin[1], lin[2], alphaMul];
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (m) {
    const lin = rgbToLin([
      Math.max(0, Math.min(255, Number(m[1]) || 0)) / 255,
      Math.max(0, Math.min(255, Number(m[2]) || 0)) / 255,
      Math.max(0, Math.min(255, Number(m[3]) || 0)) / 255,
    ]);
    const a = m[4] !== undefined ? Math.max(0, Math.min(1, Number(m[4]))) : 1;
    return [lin[0], lin[1], lin[2], a * alphaMul];
  }
  return [0, 0, 0, alphaMul];
}

// ---- Exact OpenGL ES 3.0 Cubemap Face Convention (Table 8.19, UNPACK_FLIP_Y_WEBGL = false) ----
const CUBE_FACES = [
  { key: '+X', F: [1, 0, 0],  R: [0, 0, -1], D: [0, -1, 0] },
  { key: '-X', F: [-1, 0, 0], R: [0, 0, 1],  D: [0, -1, 0] },
  { key: '+Y', F: [0, 1, 0],  R: [1, 0, 0],  D: [0, 0, 1] },
  { key: '-Y', F: [0, -1, 0], R: [1, 0, 0],  D: [0, 0, -1] },
  { key: '+Z', F: [0, 0, 1],  R: [1, 0, 0],  D: [0, -1, 0] },
  { key: '-Z', F: [0, 0, -1], R: [-1, 0, 0], D: [0, -1, 0] },
];

// ---- Reusable typed scratch buffers for zero-GC cubemap baking ----
let _sCap = 256;
let _wPx = new Float64Array(_sCap), _wPy = new Float64Array(_sCap), _wPz = new Float64Array(_sCap);
let _wNx = new Float64Array(_sCap), _wNy = new Float64Array(_sCap), _wNz = new Float64Array(_sCap);
let _lX = new Float64Array(_sCap), _lY = new Float64Array(_sCap);
let _rX = new Float64Array(_sCap), _rY = new Float64Array(_sCap);

// Separate scratch buffers for traceFacePoly so emitClippedSeg / traceFaceSphereDisc called from
// inside traceLoadedRibbon NEVER clobber the active ribbon buffers (_wPx/_wPy/_wPz/_wNx).
let _fpCap = 256;
let _fpPx = new Float64Array(_fpCap), _fpPy = new Float64Array(_fpCap), _fpPz = new Float64Array(_fpCap);
let _fpD = new Float64Array(_fpCap);
let _pXs = new Float64Array(_fpCap), _pYs = new Float64Array(_fpCap);

function ensureBakeScratch(n) {
  if (n <= _sCap) return;
  _sCap = Math.max(n + 64, _sCap * 2);
  _wPx = new Float64Array(_sCap); _wPy = new Float64Array(_sCap); _wPz = new Float64Array(_sCap);
  _wNx = new Float64Array(_sCap); _wNy = new Float64Array(_sCap); _wNz = new Float64Array(_sCap);
  _lX = new Float64Array(_sCap); _lY = new Float64Array(_sCap);
  _rX = new Float64Array(_sCap); _rY = new Float64Array(_sCap);
}

function ensurePolyScratch(n) {
  if (n <= _fpCap) return;
  _fpCap = Math.max(n + 64, _fpCap * 2);
  _fpPx = new Float64Array(_fpCap); _fpPy = new Float64Array(_fpCap); _fpPz = new Float64Array(_fpCap);
  _fpD = new Float64Array(_fpCap);
  _pXs = new Float64Array(_fpCap); _pYs = new Float64Array(_fpCap);
}

// ---- Precomputed Canonical S^2 Ribbon Geometry ----

const RIBBON_CLIP = 0.30;
// A cubemap face covers dot(p, F) >= 1/sqrt(3) (~0.577), with clip margin at 0.30 (~72.5 deg).
// A spherical cap of angular radius `ang` around center C can touch a face only if
// dot(C, F) >= cos(min(pi, acos(0.28) + ang)).
const ACOS_FACE_CLIP = Math.acos(0.28);

/**
 * Smoothly subdivide a polyline/polygon on S^2 using 4-point spherical Catmull-Rom Hermite
 * interpolation while preserving genuine corners (> ~35 deg turn). Keeps curves razor-smooth
 * even at z = 8 (> 10,000 px virtual globe diameter) without faceting RING_N = 72 chords.
 */
function subdivideSphereSmooth(pts, closed, maxChord = 0.020) {
  if (!pts || pts.length < 2) return pts;
  const srcLen = pts.length;
  const segCount = closed ? srcLen : srcLen - 1;
  if (srcLen < 4) {
    const sub = [];
    for (let i = 0; i < segCount; i++) {
      const a = pts[i], b = pts[(i + 1) % srcLen];
      const ch = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const steps = ch > 0.14 ? Math.min(12, Math.ceil(ch / 0.14)) : 1;
      for (let s = 0; s < steps; s++) {
        if (s === 0) sub.push(a);
        else {
          const t = s / steps;
          sub.push(norm3([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]));
        }
      }
    }
    if (!closed) sub.push(pts[srcLen - 1]);
    return sub;
  }
  const sub = [];
  for (let i = 0; i < segCount; i++) {
    const p0 = closed ? pts[(i + srcLen - 1) % srcLen] : pts[Math.max(0, i - 1)];
    const a = pts[i];
    const b = pts[(i + 1) % srcLen];
    const p3 = closed ? pts[(i + 2) % srcLen] : pts[Math.min(srcLen - 1, i + 2)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const ch = Math.hypot(dx, dy, dz);
    const steps = ch > maxChord ? Math.min(14, Math.ceil(ch / maxChord)) : 1;
    if (steps <= 1) {
      sub.push(a);
      continue;
    }
    const invCh = 1 / Math.max(1e-9, ch);
    const ux = dx * invCh, uy = dy * invCh, uz = dz * invCh;

    const p0x = a[0] - p0[0], p0y = a[1] - p0[1], p0z = a[2] - p0[2];
    const ch0 = Math.hypot(p0x, p0y, p0z);
    let sharpA = ch0 <= 1e-7;
    if (!sharpA) {
      const cosA = (p0x * ux + p0y * uy + p0z * uz) / ch0;
      if (cosA < 0.82) sharpA = true;
    }

    const p3x = p3[0] - b[0], p3y = p3[1] - b[1], p3z = p3[2] - b[2];
    const ch3 = Math.hypot(p3x, p3y, p3z);
    let sharpB = ch3 <= 1e-7;
    if (!sharpB) {
      const cosB = (ux * p3x + uy * p3y + uz * p3z) / ch3;
      if (cosB < 0.82) sharpB = true;
    }

    let m1x, m1y, m1z, m2x, m2y, m2z;
    if (sharpA) {
      m1x = dx; m1y = dy; m1z = dz;
    } else {
      const sc1 = ch / Math.max(ch, 0.5 * (ch0 + ch));
      m1x = 0.5 * (b[0] - p0[0]) * sc1;
      m1y = 0.5 * (b[1] - p0[1]) * sc1;
      m1z = 0.5 * (b[2] - p0[2]) * sc1;
    }
    const d1 = m1x * a[0] + m1y * a[1] + m1z * a[2];
    m1x -= d1 * a[0]; m1y -= d1 * a[1]; m1z -= d1 * a[2];

    if (sharpB) {
      m2x = dx; m2y = dy; m2z = dz;
    } else {
      const sc2 = ch / Math.max(ch, 0.5 * (ch + ch3));
      m2x = 0.5 * (p3[0] - a[0]) * sc2;
      m2y = 0.5 * (p3[1] - a[1]) * sc2;
      m2z = 0.5 * (p3[2] - a[2]) * sc2;
    }
    const d2 = m2x * b[0] + m2y * b[1] + m2z * b[2];
    m2x -= d2 * b[0]; m2y -= d2 * b[1]; m2z -= d2 * b[2];

    sub.push(a);
    for (let s = 1; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      sub.push(norm3([
        h00 * a[0] + h10 * m1x + h01 * b[0] + h11 * m2x,
        h00 * a[1] + h10 * m1y + h01 * b[1] + h11 * m2y,
        h00 * a[2] + h10 * m1z + h01 * b[2] + h11 * m2z,
      ]));
    }
  }
  if (!closed) sub.push(pts[srcLen - 1]);
  return sub;
}

function subdivideSphereQuadratic(pts, steps = 5) {
  if (!pts || pts.length < 4) return pts;
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? n - 1 : i - 1;
    const next = i + 1 === n ? 0 : i + 1;
    const ax = 0.5 * (pts[prev][0] + pts[i][0]), ay = 0.5 * (pts[prev][1] + pts[i][1]), az = 0.5 * (pts[prev][2] + pts[i][2]);
    const cx = pts[i][0], cy = pts[i][1], cz = pts[i][2];
    const ex = 0.5 * (pts[i][0] + pts[next][0]), ey = 0.5 * (pts[i][1] + pts[next][1]), ez = 0.5 * (pts[i][2] + pts[next][2]);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, it = 1 - t;
      const w0 = it * it, w1 = 2 * it * t, w2 = t * t;
      out.push(norm3([w0 * ax + w1 * cx + w2 * ex, w0 * ay + w1 * cy + w2 * ey, w0 * az + w1 * cz + w2 * ez]));
    }
  }
  return out;
}

/**
 * Precompute subdivided unit-sphere centerline (px,py,pz), unit transverse normal (nx,ny,nz),
 * and bounding spherical cap (cx,cy,cz,ang) ONCE for a polyline on S^2.
 * Orthogonal transforms T in O(3) map both p and n linearly with zero re-subdivision or trig!
 */
function buildBaseRibbon(pts, closed) {
  if (!pts || pts.length < 2) return null;
  const sub = subdivideSphereSmooth(pts, closed, 0.020);
  const m = sub.length;
  if (m < 2) return null;

  const px = new Float64Array(m), py = new Float64Array(m), pz = new Float64Array(m);
  const nx = new Float64Array(m), ny = new Float64Array(m), nz = new Float64Array(m);
  let sx = 0, sy = 0, sz = 0;

  for (let i = 0; i < m; i++) {
    const p = sub[i];
    const x = p[0], y = p[1], z = p[2];
    px[i] = x; py[i] = y; pz[i] = z;
    sx += x; sy += y; sz += z;

    const prev = i > 0 ? sub[i - 1] : (closed ? sub[m - 1] : p);
    const next = i + 1 < m ? sub[i + 1] : (closed ? sub[0] : p);
    let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
    const dtp = tx * x + ty * y + tz * z;
    tx -= dtp * x; ty -= dtp * y; tz -= dtp * z;
    let tl = Math.hypot(tx, ty, tz);
    if (!(tl > 1e-8)) {
      if (Math.abs(z) < 0.9) { tx = -y; ty = x; tz = 0; }
      else { tx = 0; ty = z; tz = -y; }
      tl = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= tl; ty /= tl; tz /= tl;
    nx[i] = y * tz - z * ty;
    ny[i] = z * tx - x * tz;
    nz[i] = x * ty - y * tx;
  }

  // Bounding spherical cap around centroid (if centroid is near zero, e.g. great circle, disable culling)
  const sl = Math.hypot(sx, sy, sz);
  let cx = 0, cy = 0, cz = 1, boundAng = Math.PI;
  if (sl > 1e-4 * m) {
    cx = sx / sl; cy = sy / sl; cz = sz / sl;
    let minDot = 1;
    for (let i = 0; i < m; i++) {
      const d = px[i] * cx + py[i] * cy + pz[i] * cz;
      if (d < minDot) minDot = d;
    }
    boundAng = Math.acos(Math.max(-1, Math.min(1, minDot)));
  }

  return { m, closed, px, py, pz, nx, ny, nz, cx, cy, cz, boundAng };
}

/** O(1) spherical cap test: can a ribbon of center (cx,cy,cz) & radius (boundAng + pad) touch `face`? */
function capHitsFace(cx, cy, cz, boundAng, padAng, face) {
  const tot = ACOS_FACE_CLIP + boundAng + padAng;
  if (tot >= Math.PI) return true;
  const F = face.F;
  return cx * F[0] + cy * F[1] + cz * F[2] >= Math.cos(tot);
}

// ---- Gnomonic Cubemap Face Geometry Helpers ----

/**
 * Project a 3D unit-sphere closed polygon onto a cubemap face (clipping against dot(p, F) >= 0.28).
 */
function traceFacePoly(path, pts, M, face, S, round = false) {
  if (!pts || pts.length < 3) return false;
  const m = pts.length;
  const F = face.F, R = face.R, D = face.D;
  const F0 = F[0], F1 = F[1], F2 = F[2];
  const R0 = R[0], R1 = R[1], R2 = R[2];
  const D0 = D[0], D1 = D[1], D2 = D[2];
  const CLIP = 0.28;

  ensurePolyScratch(m + 8);
  let anyIn = false, allIn = true;
  const m0 = M ? M[0] : 0, m1 = M ? M[1] : 0, m2 = M ? M[2] : 0;
  const m3 = M ? M[3] : 0, m4 = M ? M[4] : 0, m5 = M ? M[5] : 0;
  const m6 = M ? M[6] : 0, m7 = M ? M[7] : 0, m8 = M ? M[8] : 0;

  for (let i = 0; i < m; i++) {
    const q = pts[i];
    let x, y, z;
    if (M) {
      x = m0 * q[0] + m1 * q[1] + m2 * q[2];
      y = m3 * q[0] + m4 * q[1] + m5 * q[2];
      z = m6 * q[0] + m7 * q[1] + m8 * q[2];
    } else {
      x = q[0]; y = q[1]; z = q[2];
    }
    const d = x * F0 + y * F1 + z * F2;
    _fpPx[i] = x; _fpPy[i] = y; _fpPz[i] = z; _fpD[i] = d;
    if (d >= CLIP) anyIn = true; else allIn = false;
  }
  if (!anyIn) return false;

  const halfS = 0.5 * S;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  let n = 0;

  if (allIn) {
    n = m;
    for (let i = 0; i < m; i++) {
      const invZ = 1 / _fpD[i];
      const u = (_fpPx[i] * R0 + _fpPy[i] * R1 + _fpPz[i] * R2) * invZ;
      const v = (_fpPx[i] * D0 + _fpPy[i] * D1 + _fpPz[i] * D2) * invZ;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      _pXs[i] = halfS * (1 + u);
      _pYs[i] = halfS * (1 + v);
    }
  } else {
    const pushPt = (x, y, z, d) => {
      const invZ = 1 / d;
      const u = (x * R0 + y * R1 + z * R2) * invZ;
      const v = (x * D0 + y * D1 + z * D2) * invZ;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      _pXs[n] = halfS * (1 + u);
      _pYs[n] = halfS * (1 + v);
      n++;
    };
    for (let i = 0; i < m; i++) {
      const ni = i + 1 === m ? 0 : i + 1;
      const dA = _fpD[i], dB = _fpD[ni];
      const inA = dA >= CLIP, inB = dB >= CLIP;
      if (inA) pushPt(_fpPx[i], _fpPy[i], _fpPz[i], dA);
      if (inA !== inB) {
        const t = (CLIP - dA) / (dB - dA);
        pushPt(
          _fpPx[i] + t * (_fpPx[ni] - _fpPx[i]),
          _fpPy[i] + t * (_fpPy[ni] - _fpPy[i]),
          _fpPz[i] + t * (_fpPz[ni] - _fpPz[i]),
          CLIP,
        );
      }
    }
    if (n < 3) return false;
  }

  if (maxU < -1.08 || minU > 1.08 || maxV < -1.08 || minV > 1.08) return false;

  if (round && allIn && n >= 4) {
    path.moveTo(0.5 * (_pXs[n - 1] + _pXs[0]), 0.5 * (_pYs[n - 1] + _pYs[0]));
    for (let i = 0; i < n; i++) {
      const ni = i + 1 === n ? 0 : i + 1;
      path.quadraticCurveTo(_pXs[i], _pYs[i], 0.5 * (_pXs[i] + _pXs[ni]), 0.5 * (_pYs[i] + _pYs[ni]));
    }
    path.closePath();
    return true;
  }

  path.moveTo(_pXs[0], _pYs[0]);
  for (let i = 1; i < n; i++) path.lineTo(_pXs[i], _pYs[i]);
  path.closePath();
  return true;
}

/**
 * Transform a precomputed base ribbon by optional orthogonal matrix M into the scratch buffers
 * (_wPx/y/z, _wNx/y/z). Call ONCE per (copy, face), then trace 1 or more half-widths (e.g. border + body)!
 */
function loadRibbonWorld(base, M) {
  const m = base.m;
  ensureBakeScratch(m + 8);
  const bPx = base.px, bPy = base.py, bPz = base.pz;
  const bNx = base.nx, bNy = base.ny, bNz = base.nz;
  if (!M) {
    for (let i = 0; i < m; i++) {
      _wPx[i] = bPx[i]; _wPy[i] = bPy[i]; _wPz[i] = bPz[i];
      _wNx[i] = bNx[i]; _wNy[i] = bNy[i]; _wNz[i] = bNz[i];
    }
    return m;
  }
  const flipOrder = det3(M) < 0;
  const m0 = M[0], m1 = M[1], m2 = M[2];
  const m3 = M[3], m4 = M[4], m5 = M[5];
  const m6 = M[6], m7 = M[7], m8 = M[8];
  for (let i = 0; i < m; i++) {
    const outIdx = flipOrder ? m - 1 - i : i;
    const x = bPx[i], y = bPy[i], z = bPz[i];
    _wPx[outIdx] = m0 * x + m1 * y + m2 * z;
    _wPy[outIdx] = m3 * x + m4 * y + m5 * z;
    _wPz[outIdx] = m6 * x + m7 * y + m8 * z;
    const nx = bNx[i], ny = bNy[i], nz = bNz[i];
    _wNx[outIdx] = m0 * nx + m1 * ny + m2 * nz;
    _wNy[outIdx] = m3 * nx + m4 * ny + m5 * nz;
    _wNz[outIdx] = m6 * nx + m7 * ny + m8 * nz;
  }
  return m;
}

/** Draw a small spherical cap (disc of angular radius `angRad`) onto a cubemap face. */
function traceFaceSphereDisc(path, cx, cy, cz, angRad, face, S, segs = 10) {
  const F = face.F;
  if (cx * F[0] + cy * F[1] + cz * F[2] < RIBBON_CLIP) return false;
  let e1x, e1y, e1z;
  if (Math.abs(cz) < 0.9) { e1x = -cy; e1y = cx; e1z = 0; }
  else { e1x = 0; e1y = cz; e1z = -cy; }
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= l1; e1y /= l1; e1z /= l1;
  const e2x = cy * e1z - cz * e1y;
  const e2y = cz * e1x - cx * e1z;
  const e2z = cx * e1y - cy * e1x;
  const c = Math.cos(angRad), s = Math.sin(angRad);
  const poly = new Array(segs);
  for (let i = 0; i < segs; i++) {
    const a = (TAU * i) / segs;
    const ca = Math.cos(a), sa = Math.sin(a);
    poly[i] = [
      c * cx + s * (ca * e1x + sa * e2x),
      c * cy + s * (ca * e1y + sa * e2y),
      c * cz + s * (ca * e1z + sa * e2z),
    ];
  }
  return traceFacePoly(path, poly, null, face, S, false);
}

/**
 * Emit a uniform-angular-width spherical ribbon already loaded into (_wPx/y/z, _wNx/y/z) onto `path`.
 * Fast path (all vertices inside z >= CLIP): emits 1–2 continuous rail subpaths instead of m quads!
 * Boundary-crossing path (great circles / edge straddlers): emits continuous clipped runs!
 */
function traceLoadedRibbon(path, m, closed, halfAng, face, S, roundCaps = false) {
  if (m < 2 || !(halfAng > 0)) return false;
  const F = face.F, R = face.R, D = face.D;
  const F0 = F[0], F1 = F[1], F2 = F[2];
  const R0 = R[0], R1 = R[1], R2 = R[2];
  const D0 = D[0], D1 = D[1], D2 = D[2];
  const cosH = Math.cos(halfAng), sinH = Math.sin(halfAng);
  const halfS = 0.5 * S;

  let anyIn = false, allIn = true;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;

  for (let i = 0; i < m; i++) {
    const px = _wPx[i], py = _wPy[i], pz = _wPz[i];
    const nx = _wNx[i], ny = _wNy[i], nz = _wNz[i];
    const lx = cosH * px + sinH * nx, ly = cosH * py + sinH * ny, lz = cosH * pz + sinH * nz;
    const rx = cosH * px - sinH * nx, ry = cosH * py - sinH * ny, rz = cosH * pz - sinH * nz;
    const zL = lx * F0 + ly * F1 + lz * F2;
    const zR = rx * F0 + ry * F1 + rz * F2;
    if (zL >= RIBBON_CLIP && zR >= RIBBON_CLIP) {
      anyIn = true;
      const invL = 1 / zL, invR = 1 / zR;
      const uL = (lx * R0 + ly * R1 + lz * R2) * invL;
      const vL = (lx * D0 + ly * D1 + lz * D2) * invL;
      const uR = (rx * R0 + ry * R1 + rz * R2) * invR;
      const vR = (rx * D0 + ry * D1 + rz * D2) * invR;
      if (uL < minU) minU = uL; if (uL > maxU) maxU = uL;
      if (uR < minU) minU = uR; if (uR > maxU) maxU = uR;
      if (vL < minV) minV = vL; if (vL > maxV) maxV = vL;
      if (vR < minV) minV = vR; if (vR > maxV) maxV = vR;
      _lX[i] = halfS * (1 + uL); _lY[i] = halfS * (1 + vL);
      _rX[i] = halfS * (1 + uR); _rY[i] = halfS * (1 + vR);
    } else {
      allIn = false;
      if (zL >= RIBBON_CLIP - 0.12 || zR >= RIBBON_CLIP - 0.12) anyIn = true;
      _lX[i] = NaN;
    }
  }

  if (!anyIn) return false;

  // Fast continuous 2-rail path (~95% of all collars/pebbles/rings/ripples/segments)
  if (allIn) {
    if (maxU < -1.08 || minU > 1.08 || maxV < -1.08 || minV > 1.08) return false;
    if (closed) {
      path.moveTo(_lX[0], _lY[0]);
      for (let i = 1; i < m; i++) path.lineTo(_lX[i], _lY[i]);
      path.closePath();
      path.moveTo(_rX[m - 1], _rY[m - 1]);
      for (let i = m - 2; i >= 0; i--) path.lineTo(_rX[i], _rY[i]);
      path.closePath();
    } else {
      path.moveTo(_lX[0], _lY[0]);
      for (let i = 1; i < m; i++) path.lineTo(_lX[i], _lY[i]);
      for (let i = m - 1; i >= 0; i--) path.lineTo(_rX[i], _rY[i]);
      path.closePath();
    }
    if (roundCaps && !closed) {
      traceFaceSphereDisc(path, _wPx[0], _wPy[0], _wPz[0], halfAng, face, S, 10);
      traceFaceSphereDisc(path, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, face, S, 10);
    }
    return true;
  }

  // Straddling path (great circles & ribbons crossing z = RIBBON_CLIP):
  // Emit contiguous runs of in-bounds vertices as ONE strip polygon per run, plus clipped edge quads at cut ends.
  let drew = false;
  const nSegs = closed ? m : m - 1;
  let runStart = -1;

  const flushRun = (startIdx, endIdx) => {
    const cnt = endIdx - startIdx + 1;
    if (cnt < 2) return;
    let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
    for (let k = startIdx; k <= endIdx; k++) {
      const idx = k % m;
      const lx = _lX[idx], ly = _lY[idx], rx = _rX[idx], ry = _rY[idx];
      if (lx < rMinX) rMinX = lx; if (lx > rMaxX) rMaxX = lx;
      if (rx < rMinX) rMinX = rx; if (rx > rMaxX) rMaxX = rx;
      if (ly < rMinY) rMinY = ly; if (ly > rMaxY) rMaxY = ly;
      if (ry < rMinY) rMinY = ry; if (ry > rMaxY) rMaxY = ry;
    }
    const pad = 0.08 * halfS;
    if (rMaxX < -pad || rMinX > S + pad || rMaxY < -pad || rMinY > S + pad) return;
    const i0 = startIdx % m;
    path.moveTo(_lX[i0], _lY[i0]);
    for (let k = startIdx + 1; k <= endIdx; k++) {
      const idx = k % m;
      path.lineTo(_lX[idx], _lY[idx]);
    }
    for (let k = endIdx; k >= startIdx; k--) {
      const idx = k % m;
      path.lineTo(_rX[idx], _rY[idx]);
    }
    path.closePath();
    drew = true;
  };

  const emitClippedSeg = (a, b) => {
    const aLx = cosH * _wPx[a] + sinH * _wNx[a], aLy = cosH * _wPy[a] + sinH * _wNy[a], aLz = cosH * _wPz[a] + sinH * _wNz[a];
    const bLx = cosH * _wPx[b] + sinH * _wNx[b], bLy = cosH * _wPy[b] + sinH * _wNy[b], bLz = cosH * _wPz[b] + sinH * _wNz[b];
    const bRx = cosH * _wPx[b] - sinH * _wNx[b], bRy = cosH * _wPy[b] - sinH * _wNy[b], bRz = cosH * _wPz[b] - sinH * _wNz[b];
    const aRx = cosH * _wPx[a] - sinH * _wNx[a], aRy = cosH * _wPy[a] - sinH * _wNy[a], aRz = cosH * _wPz[a] - sinH * _wNz[a];
    const z0 = aLx * F0 + aLy * F1 + aLz * F2;
    const z1 = bLx * F0 + bLy * F1 + bLz * F2;
    const z2 = bRx * F0 + bRy * F1 + bRz * F2;
    const z3 = aRx * F0 + aRy * F1 + aRz * F2;
    if (z0 < RIBBON_CLIP && z1 < RIBBON_CLIP && z2 < RIBBON_CLIP && z3 < RIBBON_CLIP) return;
    const q = [[aLx, aLy, aLz], [bLx, bLy, bLz], [bRx, bRy, bRz], [aRx, aRy, aRz]];
    if (traceFacePoly(path, q, null, face, S, false)) drew = true;
  };

  for (let i = 0; i < nSegs; i++) {
    const ni = (i + 1) % m;
    const okA = _lX[i] === _lX[i];
    const okB = _lX[ni] === _lX[ni];
    if (okA && okB) {
      if (runStart < 0) runStart = i;
    } else {
      if (runStart >= 0) { flushRun(runStart, i); runStart = -1; }
      emitClippedSeg(i, ni);
    }
  }
  if (runStart >= 0) flushRun(runStart, nSegs);

  if (roundCaps && !closed) {
    if (_wPx[0] * F0 + _wPy[0] * F1 + _wPz[0] * F2 >= RIBBON_CLIP) {
      if (traceFaceSphereDisc(path, _wPx[0], _wPy[0], _wPz[0], halfAng, face, S, 10)) drew = true;
    }
    if (_wPx[m - 1] * F0 + _wPy[m - 1] * F1 + _wPz[m - 1] * F2 >= RIBBON_CLIP) {
      if (traceFaceSphereDisc(path, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, face, S, 10)) drew = true;
    }
  }
  return drew;
}

/** Trace a closed/open spherical ribbon (with optional O(3) matrix M) onto cubemap face `faceIdx` into `path`. */
export function traceSphereRibbonOnFace(pts, M, closed, halfAng, faceIdx, S, path, roundCaps = false) {
  const base = buildBaseRibbon(pts, closed);
  if (!base) return false;
  const face = CUBE_FACES[faceIdx];
  if (!face) return false;
  const m = loadRibbonWorld(base, M);
  return traceLoadedRibbon(path, m, closed, halfAng, face, S, roundCaps);
}

/** Precompute dashed piece ribbons ONCE for mirrors (open) or antipodal glides (closed) on S^2. */
export function buildDashedRibbons(pts, dashAng, gapAng, closed = true) {
  if (!pts || pts.length < 2) return [];
  const m = pts.length;
  const nSeg = closed ? m : m - 1;
  const dash = Math.max(1e-4, Number.isFinite(dashAng) ? dashAng : 0.04);
  const gap = Math.max(1e-4, Number.isFinite(gapAng) ? gapAng : 0.04);
  const period = dash + gap;
  const out = [];
  let dist = 0;
  for (let i = 0; i < nSeg; i++) {
    const a = pts[i], b = pts[(i + 1) % m];
    const segLen = 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
    if (!(segLen > 1e-6)) continue;
    let pos = 0, guard = 0;
    while (pos < segLen - 1e-6 && ++guard < 2000) {
      const phase = ((dist + pos) % period + period) % period;
      if (phase < dash - 1e-7) {
        const take = Math.max(1e-5, Math.min(segLen - pos, dash - phase));
        const t0 = pos / segLen, t1 = Math.min(1, (pos + take) / segLen);
        const p0 = norm3([a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]), a[2] + t0 * (b[2] - a[2])]);
        const p1 = norm3([a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]), a[2] + t1 * (b[2] - a[2])]);
        const rb = buildBaseRibbon([p0, p1], false);
        if (rb) out.push(rb);
        pos += take;
      } else {
        pos += Math.max(1e-5, Math.min(segLen - pos, period - phase));
      }
    }
    dist += segLen;
  }
  return out;
}

/**
 * Draw a cone/corner mark at canonical S^2 point `p` with frame `T` onto a cubemap face using
 * the exact local 2x2 gnomonic Jacobian so marks stay 100% conformal across cube edges & corners.
 */
/**
 * Draw a spherical cone/corner mark projected onto one cube face.
 */
function drawFaceMark(ctx, c, ord, angRad, ink, ground, face, S, alpha = MARK_FADE, colors = null) {
  const p = c.p;
  if (!p) return;
  const F = face.F, R = face.R, D = face.D;
  const z = p[0] * F[0] + p[1] * F[1] + p[2] * F[2];
  if (z < 0.42) return;
  const invZ = 1 / z;
  const pR = p[0] * R[0] + p[1] * R[1] + p[2] * R[2];
  const pD = p[0] * D[0] + p[1] * D[1] + p[2] * D[2];
  const u = pR * invZ;
  const v = pD * invZ;
  if (Math.abs(u) > 1.18 || Math.abs(v) > 1.18) return;

  const halfS = 0.5 * S;
  const cx = halfS * (1 + u);
  const cy = halfS * (1 + v);

  let e1, e2;
  if (c.T) {
    e1 = [c.T[0], c.T[3], c.T[6]];
    e2 = [-c.T[1], -c.T[4], -c.T[7]];
  } else {
    const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    e1 = norm3(cross3(ref, p));
    e2 = cross3(e1, p);
  }
  const k = halfS * invZ * invZ;
  const e1F = dot3(e1, F), e1R = dot3(e1, R), e1D = dot3(e1, D);
  const e2F = dot3(e2, F), e2R = dot3(e2, R), e2D = dot3(e2, D);
  const UNIT_R = 10;
  const sc = (angRad / UNIT_R) * k;

  ctx.save();
  ctx.setTransform(
    (e1R * z - pR * e1F) * sc,
    (e1D * z - pD * e1F) * sc,
    (e2R * z - pR * e2F) * sc,
    (e2D * z - pD * e2F) * sc,
    cx,
    cy,
  );
  if (isRingOrder(ord)) {
    const bCol = (colors && colors[c.f]) ? colors[c.f] : ink;
    markBadge(ctx, ord, 0, 0, UNIT_R, bCol, ground);
  } else {
    ctx.beginPath();
    if (marked(ord)) markShape(ctx, ord, 0, 0, UNIT_R, 0);
    else ctx.arc(0, 0, UNIT_R, 0, TAU);
    ctx.fillStyle = ink;
    ctx.globalAlpha = alpha;
    ctx.fill();
  }
  ctx.restore();
}

// ---- 3D S^2 Triangle Mesh Builders for Hardware Gnomonic Zoom Patch ----

function pushTriVtx(arr, x, y, z, col4) {
  arr.push(x, y, z, col4[0], col4[1], col4[2], col4[3]);
}

function emitLoadedRibbonTris(arr, m, closed, halfAng, col4, roundCaps = false) {
  if (m < 2 || !(halfAng > 0)) return;
  const cosH = Math.cos(halfAng), sinH = Math.sin(halfAng);
  const nSegs = closed ? m : m - 1;
  for (let i = 0; i < nSegs; i++) {
    const ni = i + 1 === m ? 0 : i + 1;
    const ax = _wPx[i], ay = _wPy[i], az = _wPz[i];
    const anx = _wNx[i], any = _wNy[i], anz = _wNz[i];
    const bx = _wPx[ni], by = _wPy[ni], bz = _wPz[ni];
    const bnx = _wNx[ni], bny = _wNy[ni], bnz = _wNz[ni];
    const aLx = cosH * ax + sinH * anx, aLy = cosH * ay + sinH * any, aLz = cosH * az + sinH * anz;
    const aRx = cosH * ax - sinH * anx, aRy = cosH * ay - sinH * any, aRz = cosH * az - sinH * anz;
    const bLx = cosH * bx + sinH * bnx, bLy = cosH * by + sinH * bny, bLz = cosH * bz + sinH * bnz;
    const bRx = cosH * bx - sinH * bnx, bRy = cosH * by - sinH * bny, bRz = cosH * bz - sinH * bnz;
    pushTriVtx(arr, aLx, aLy, aLz, col4);
    pushTriVtx(arr, aRx, aRy, aRz, col4);
    pushTriVtx(arr, bLx, bLy, bLz, col4);
    pushTriVtx(arr, bLx, bLy, bLz, col4);
    pushTriVtx(arr, aRx, aRy, aRz, col4);
    pushTriVtx(arr, bRx, bRy, bRz, col4);
  }
  if (roundCaps && !closed) {
    emitSphereDiscTris(arr, _wPx[0], _wPy[0], _wPz[0], halfAng, col4, 12);
    emitSphereDiscTris(arr, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, col4, 12);
  }
}

function emitSphereDiscTris(arr, cx, cy, cz, angRad, col4, segs = 12) {
  let e1x, e1y, e1z;
  if (Math.abs(cz) < 0.9) { e1x = -cy; e1y = cx; e1z = 0; }
  else { e1x = 0; e1y = cz; e1z = -cy; }
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= l1; e1y /= l1; e1z /= l1;
  const e2x = cy * e1z - cz * e1y, e2y = cz * e1x - cx * e1z, e2z = cx * e1y - cy * e1x;
  const c = Math.cos(angRad), s = Math.sin(angRad);
  let px0 = c * cx + s * e1x, py0 = c * cy + s * e1y, pz0 = c * cz + s * e1z;
  for (let i = 1; i <= segs; i++) {
    const a = (TAU * i) / segs, ca = Math.cos(a), sa = Math.sin(a);
    const px1 = c * cx + s * (ca * e1x + sa * e2x);
    const py1 = c * cy + s * (ca * e1y + sa * e2y);
    const pz1 = c * cz + s * (ca * e1z + sa * e2z);
    pushTriVtx(arr, cx, cy, cz, col4);
    pushTriVtx(arr, px0, py0, pz0, col4);
    pushTriVtx(arr, px1, py1, pz1, col4);
    px0 = px1; py0 = py1; pz0 = pz1;
  }
}

function emitSpherePolyTris(arr, pts, M, col4) {
  if (!pts || pts.length < 3) return;
  const nRaw = pts.length;
  const wPts = [];
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < nRaw; i++) {
    const q = pts[i];
    const p = M ? apply3(M, q) : q;
    const prev = wPts.length ? wPts[wPts.length - 1] : null;
    if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) < 1e-6) continue;
    wPts.push(p);
    sx += p[0]; sy += p[1]; sz += p[2];
  }
  while (wPts.length > 2) {
    const a = wPts[0], b = wPts[wPts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6) wPts.pop();
    else break;
  }
  const n = wPts.length;
  if (n < 3) return;
  const sl = Math.hypot(sx, sy, sz);
  if (!(sl > 1e-6)) return;
  const cx = sx / sl, cy = sy / sl, cz = sz / sl;
  let e1x, e1y, e1z;
  if (Math.abs(cz) < 0.9) { e1x = -cy; e1y = cx; e1z = 0; }
  else { e1x = 0; e1y = cz; e1z = -cy; }
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= l1; e1y /= l1; e1z /= l1;
  const e2x = cy * e1z - cz * e1y, e2y = cz * e1x - cx * e1z, e2z = cx * e1y - cy * e1x;
  const xs = new Array(n), ys = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = wPts[i];
    const dz = Math.max(0.08, p[0] * cx + p[1] * cy + p[2] * cz);
    xs[i] = (p[0] * e1x + p[1] * e1y + p[2] * e1z) / dz;
    ys[i] = (p[0] * e2x + p[1] * e2y + p[2] * e2z) / dz;
  }
  let area = 0;
  for (let i = 0; i < n; i++) {
    const ni = i + 1 === n ? 0 : i + 1;
    area += xs[i] * ys[ni] - xs[ni] * ys[i];
  }
  if (area < 0) {
    wPts.reverse();
    xs.reverse();
    ys.reverse();
  }
  const tris = earClip2D(xs, ys);
  const emitSubTri = (A, B, C, depth) => {
    if (depth > 0) {
      const ab = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      const bc = Math.hypot(C[0] - B[0], C[1] - B[1], C[2] - B[2]);
      const ca = Math.hypot(A[0] - C[0], A[1] - C[1], A[2] - C[2]);
      if (Math.max(ab, bc, ca) > 0.16) {
        const mAB = norm3([A[0] + B[0], A[1] + B[1], A[2] + B[2]]);
        const mBC = norm3([B[0] + C[0], B[1] + C[1], B[2] + C[2]]);
        const mCA = norm3([C[0] + A[0], C[1] + A[1], C[2] + A[2]]);
        emitSubTri(A, mAB, mCA, depth - 1);
        emitSubTri(mAB, B, mBC, depth - 1);
        emitSubTri(mCA, mBC, C, depth - 1);
        emitSubTri(mAB, mBC, mCA, depth - 1);
        return;
      }
    }
    pushTriVtx(arr, A[0], A[1], A[2], col4);
    pushTriVtx(arr, B[0], B[1], B[2], col4);
    pushTriVtx(arr, C[0], C[1], C[2], col4);
  };
  for (let i = 0; i + 2 < tris.length; i += 3) {
    emitSubTri(wPts[tris[i]], wPts[tris[i + 1]], wPts[tris[i + 2]], 2);
  }
}

function emitConeMarkTris(arr, c, ord, angRad, inkCol4, groundCol4) {
  const p = c.p;
  if (!p) return;
  let e1, e2;
  if (c.T) {
    e1 = [c.T[0], c.T[3], c.T[6]];
    e2 = [-c.T[1], -c.T[4], -c.T[7]];
  } else {
    const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    e1 = norm3(cross3(ref, p));
    e2 = cross3(e1, p);
  }
  const mapTan = (u, v) => norm3([
    p[0] + angRad * (u * e1[0] + v * e2[0]),
    p[1] + angRad * (u * e1[1] + v * e2[1]),
    p[2] + angRad * (u * e1[2] + v * e2[2]),
  ]);
  if (isRingOrder(ord)) {
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad * MARK_BADGE_R, groundCol4, 16);
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad * 0.55, inkCol4, 14);
    return;
  }
  if (!marked(ord)) {
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad, inkCol4, 14);
    return;
  }
  const pts2d = [];
  const recCtx = {
    moveTo(x, y) { pts2d.push([x, y]); },
    lineTo(x, y) { pts2d.push([x, y]); },
    quadraticCurveTo(qx, qy, x, y) {
      const a = pts2d.length ? pts2d[pts2d.length - 1] : [x, y];
      for (let s = 1; s <= 4; s++) {
        const t = s / 4, it = 1 - t;
        pts2d.push([it * it * a[0] + 2 * it * t * qx + t * t * x, it * it * a[1] + 2 * it * t * qy + t * t * y]);
      }
    },
    arc(_cx, _cy, r, a0, a1) {
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n;
        pts2d.push([r * Math.cos(a), r * Math.sin(a)]);
      }
    },
    closePath() {},
  };
  markShape(recCtx, ord, 0, 0, 1, 0);
  if (pts2d.length < 3) {
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad, inkCol4, 14);
    return;
  }
  const pts3 = pts2d.map(([u, v]) => mapTan(u, v));
  emitSpherePolyTris(arr, pts3, null, inkCol4);
}

// ---- WebGL2 Shaders ----

const FULLSCREEN_VS = QUAD_VS;

const SPHERE_ZOOM_PATCH_VS = `${GLSL_HEAD}layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;
uniform mat3 uZoomBasis;
uniform float uZoomInvTan;
out vec4 vCol;
void main() {
  vec3 loc = uZoomBasis * aPos;
  vCol = aCol;
  gl_Position = vec4(loc.xy * uZoomInvTan, loc.z - 0.16, loc.z);
}`;

const SPHERE_ZOOM_PATCH_FS = `${GLSL_HEAD}in vec4 vCol;
uniform float uDstSrgb;
out vec4 o;
${SRGB_GLSL}
void main() {
  vec3 c = uDstSrgb > 0.5 ? vCol.rgb : linToSrgb(vCol.rgb);
  o = vec4(c, vCol.a);
}`;

const SPHERE_SAMPLE_GLSL = `
uniform int uZoomOn;
uniform sampler2D uZoomTex;
uniform mat3 uZoomBasis;
uniform float uZoomInvTan;
uniform float uZoomSrgb;
uniform float uFluidMarks;

vec4 cubeFluidLin(vec3 q) {
  vec4 s = texture(uCube, q);
  if (s.a <= 1e-4) return vec4(0.0);
  return vec4(srgbToLin(clamp(s.rgb / s.a, 0.0, 1.0)) * s.a, s.a);
}

vec4 sampleSphere4(vec3 q) {
  if (uFluidMarks > 0.5) {
    if (uZoomOn != 0) {
      vec3 loc = uZoomBasis * q;
      if (loc.z > 0.12) {
        vec2 g = (loc.xy / loc.z) * uZoomInvTan;
        float m = max(abs(g.x), abs(g.y));
        if (m < 0.985) {
          vec2 uv = 0.5 + 0.5 * g;
          vec4 zc = texture(uZoomTex, uv);
          vec4 zLin = zc.a > 1e-4
            ? vec4((uZoomSrgb > 0.5 ? clamp(zc.rgb / zc.a, 0.0, 1.0) : srgbToLin(clamp(zc.rgb / zc.a, 0.0, 1.0))) * zc.a, zc.a)
            : vec4(0.0);
          if (m > 0.92) {
            float w = smoothstep(0.985, 0.92, m);
            return mix(cubeFluidLin(q), zLin, w);
          }
          return zLin;
        }
      }
    }
    return cubeFluidLin(q);
  }
  if (uZoomOn != 0) {
    vec3 loc = uZoomBasis * q;
    if (loc.z > 0.12) {
      vec2 g = (loc.xy / loc.z) * uZoomInvTan;
      float m = max(abs(g.x), abs(g.y));
      if (m < 0.985) {
        vec2 uv = 0.5 + 0.5 * g;
        vec3 zc = texture(uZoomTex, uv).rgb;
        vec3 zLin = uZoomSrgb > 0.5 ? zc : srgbToLin(zc);
        if (m > 0.92) {
          float w = smoothstep(0.985, 0.92, m);
          return vec4(mix(texture(uCube, q).rgb, zLin, w), 1.0);
        }
        return vec4(zLin, 1.0);
      }
    }
  }
  return vec4(texture(uCube, q).rgb, 1.0);
}

vec3 sampleSphere(vec3 q) { return sampleSphere4(q).rgb; }
`;

// Tight circumscribed 12-gon bounding mesh for 3D Globe (skips all background pixels without discard!)
// and fullscreen triangle when uMeshMode == 0 (Stereographic & Peirce Quincuncial).
const GLOBE_MESH_VS = `#version 300 es
precision highp float;
precision highp int;
uniform int uMeshMode;
uniform vec2 uCenter;
uniform vec2 uCssSize;
uniform float uMeshR;
void main() {
  if (uMeshMode == 0) {
    float x = float((gl_VertexID & 1) << 2) - 1.0;
    float y = float((gl_VertexID & 2) << 1) - 1.0;
    gl_Position = vec4(x, y, 0.0, 1.0);
    return;
  }
  int tri = gl_VertexID / 3;
  int s = tri + (gl_VertexID - tri * 3);
  int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
  float a = float(k) * 0.5235987755982988;
  vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
  gl_Position = vec4((p.x / uCssSize.x) * 2.0 - 1.0, (p.y / uCssSize.y) * 2.0 - 1.0, 0.0, 1.0);
}`;

const GLOBE_SHADE_GLSL = `
${SRGB_GLSL}

// Viewer-locked 3D globe highlight + Lambertian/Fresnel/specular shading (light + dark mode pebbles keep 3D relief)
vec3 applyGlobeLighting(vec3 rgbLin, vec2 cssPos, vec2 center, float rpx, vec3 hiTintLin, float dark) {
  vec2 q = (cssPos - center) / max(1.0, rpx);
  float r2 = dot(q, q);
  vec3 n = vec3(q.x, q.y, sqrt(max(0.0, 1.0 - min(1.0, r2))));
  vec3 L = normalize(vec3(-0.42, 0.48, 0.77));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float ndl = max(0.0, dot(n, L));
  float diff = mix(dark > 0.5 ? 0.72 : 0.86, dark > 0.5 ? 1.18 : 1.08, ndl);
  float fres = pow(max(0.0, 1.0 - n.z), 2.6);
  float spec = pow(max(0.0, dot(n, H)), 26.0);
  vec3 lit = rgbLin * diff + mix(rgbLin, hiTintLin, 0.35) * (dark > 0.5 ? 0.16 : 0.10) * spec;
  vec2 shCenter = center + vec2(-0.18 * rpx, 0.18 * rpx);
  float dSh = clamp((length(cssPos - shCenter) - 0.55 * rpx) / (0.45 * rpx), 0.0, 1.0);
  float rimAmt = dark > 0.5 ? 0.34 : 0.14;
  lit *= (1.0 - rimAmt * dSh * dSh) * (1.0 - (dark > 0.5 ? 0.16 : 0.08) * fres);
  return max(lit, vec3(0.0));
}
`;

const rgss4 = (fn) => `0.25 * (
  ${fn}(cssPos + vec2( 0.375,  0.125) * px) +
  ${fn}(cssPos + vec2(-0.375, -0.125) * px) +
  ${fn}(cssPos + vec2(-0.125,  0.375) * px) +
  ${fn}(cssPos + vec2( 0.125, -0.375) * px)
)`;

const GLOBE_RIM_COV_GLSL = `
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  float dRim = length(cssPos - uCenter) - uRpx;
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002 && (uFluidMarks > 0.5 || rimLine <= 0.002)) discard;`;

const GLOBE_COMPOSITE_GLSL = `
  vec3 srgb = linToSrgb(rgbLin);
  vec3 rimSrgb = linToSrgb(uRimColLin);
  vec4 outC = vec4(srgb * rimCov, rimCov);
  outC = vec4(rimSrgb * rimLine, rimLine) + outC * (1.0 - rimLine);
  o = outC;`;

const FLUID_COMPOSITE_GLSL = `
  vec3 fluidSrgb = acc4.a > 1e-4 ? linToSrgb(clamp(acc4.rgb / acc4.a, 0.0, 1.0)) : vec3(0.0);
  float fa = clamp(acc4.a * rimCov, 0.0, 1.0);
  o = vec4(fluidSrgb * fa, fa);`;

// 3D Globe: 4-tap RGSSAA at rest or the shutter directly from the mipmapped SRGB8_ALPHA8 cubemap.
// Kept separate from PEIRCE_GLSL so initial 3D Globe load compiles in < 5 ms (no Jacobi theta trig loops!).
const SPHERE_REST_FS = `${GLSL_HEAD}uniform samplerCube uCube;
uniform mat3 uViewT;       // V^T: screen S^2 -> canonical S^2
uniform mat3 uFirstCan[4];
uniform mat3 uStrideCan;
uniform int uTaps;
uniform vec2 uCenter;      // (cx, H - cy) Y-up CSS px
uniform float uRpx;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
uniform float uDark;
uniform vec3 uHiTintLin;
uniform vec3 uRimColLin;
out vec4 o;
${GLOBE_SHADE_GLSL}
${SPHERE_SAMPLE_GLSL}

vec3 globePoint(vec2 cssPos) {
  vec2 q = (cssPos - uCenter) / uRpx;
  float r2 = dot(q, q);
  if (r2 >= 0.9999) {
    q *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(q, q);
  }
  vec3 p = vec3(q.x, q.y, sqrt(max(0.0, 1.0 - r2)));
  return p;
}

vec3 sampleGlobeAt(vec2 cssPos) { return sampleSphere(uViewT * globePoint(cssPos)); }
vec4 sampleGlobeAt4(vec2 cssPos) { return sampleSphere4(uViewT * globePoint(cssPos)); }

void main() {${GLOBE_RIM_COV_GLSL}
  float px = 1.0 / max(1.0, uDpr);
  if (uFluidMarks > 0.5) {
    vec4 acc4 = vec4(0.0);
    if (uTaps > 0) {
      const vec2 offset[4] = vec2[4](vec2(0.375, 0.125), vec2(-0.375, -0.125),
                                     vec2(-0.125, 0.375), vec2(0.125, -0.375));
      for (int i = 0; i < 4; i++) {
        vec3 q = uFirstCan[i] * globePoint(cssPos + offset[i] * px);
        for (int j = 0; j < 24; j += 4) {
          if (j >= uTaps) break;
          acc4 += sampleSphere4(q);
          q = uStrideCan * q;
        }
      }
      acc4 /= float(uTaps);
    } else {
      acc4 = ${rgss4('sampleGlobeAt4')};
    }
    ${FLUID_COMPOSITE_GLSL}
    return;
  }
  vec3 rgbLin;
  if (uTaps > 0) {
    const vec2 offset[4] = vec2[4](vec2(0.375, 0.125), vec2(-0.375, -0.125),
                                   vec2(-0.125, 0.375), vec2(0.125, -0.375));
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 q = uFirstCan[i] * globePoint(cssPos + offset[i] * px);
      for (int j = 0; j < 24; j += 4) {
        if (j >= uTaps) break;
        acc += sampleSphere(q);
        q = uStrideCan * q;
      }
    }
    rgbLin = acc / float(uTaps);
  } else {
    rgbLin = ${rgss4('sampleGlobeAt')};
  }
  rgbLin = applyGlobeLighting(rgbLin, cssPos, uCenter, uRpx, uHiTintLin, uDark);${GLOBE_COMPOSITE_GLSL}
}`;

// Stereographic (1), Peirce Quincuncial (2), Projective disc (3), & Equal-area disc (4) Rest / Sharp shader (compiled lazily only when leaving 3D Globe)
const SPHERE_CHART_REST_FS = `${GLSL_HEAD}uniform samplerCube uCube;
uniform sampler2D uPeirceLut;
uniform int uSphereChart;  // 1 = stereo, 2 = peirce, 3 = projdisc, 4 = lambert
uniform int uUsePeirceLut;
uniform mat3 uViewT;
uniform vec2 uCenter;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
uniform vec3 uRimColLin;
out vec4 o;
${SRGB_GLSL}
${SPHERE_SAMPLE_GLSL}
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}

vec3 sampleStereoAt(vec2 cssPos) {
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  vec3 p = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  return sampleSphere(uViewT * p);
}

vec3 samplePeirceAt(vec2 cssPos) {
  vec2 z = (cssPos - uCenter) / uSphereScale - uPeircePan;
  vec3 p = peirceToS2Fast(z, uPeirceLut, uUsePeirceLut);
  return sampleSphere(uViewT * p);
}

vec3 sampleProjDiscAt(vec2 cssPos) {
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  if (r2 >= 0.9999) {
    uv *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(uv, uv);
  }
  vec3 p = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  return sampleSphere(uViewT * p);
}

vec3 sampleLambertAt(vec2 cssPos) {
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  if (r2 >= 0.9999) {
    uv *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(uv, uv);
  }
  vec3 p = vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uv, 1.0 - 2.0 * r2);
  return sampleSphere(uViewT * p);
}

vec4 sampleStereoAt4(vec2 cssPos) {
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  vec3 p = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  return sampleSphere4(uViewT * p);
}
vec4 samplePeirceAt4(vec2 cssPos) {
  vec2 z = (cssPos - uCenter) / uSphereScale - uPeircePan;
  vec3 p = peirceToS2Fast(z, uPeirceLut, uUsePeirceLut);
  return sampleSphere4(uViewT * p);
}
vec4 sampleProjDiscAt4(vec2 cssPos) {
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  if (r2 >= 0.9999) {
    uv *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(uv, uv);
  }
  vec3 p = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  return sampleSphere4(uViewT * p);
}
vec4 sampleLambertAt4(vec2 cssPos) {
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  if (r2 >= 0.9999) {
    uv *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(uv, uv);
  }
  vec3 p = vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uv, 1.0 - 2.0 * r2);
  return sampleSphere4(uViewT * p);
}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  float px = 1.0 / max(1.0, uDpr);
  if (uSphereChart == 3 || uSphereChart == 4) {
    float dRim = length(cssPos - uCenter) - uSphereScale;
    float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
    float rimLine = clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002 && (uFluidMarks > 0.5 || rimLine <= 0.002)) discard;
    if (uFluidMarks > 0.5) {
      vec4 acc4 = uSphereChart == 3 ? ${rgss4('sampleProjDiscAt4')} : ${rgss4('sampleLambertAt4')};
      ${FLUID_COMPOSITE_GLSL}
      return;
    }
    vec3 rgbLin = uSphereChart == 3 ? ${rgss4('sampleProjDiscAt')} : ${rgss4('sampleLambertAt')};
    ${GLOBE_COMPOSITE_GLSL}
    return;
  }
  if (uFluidMarks > 0.5) {
    vec4 acc4 = uSphereChart == 1 ? ${rgss4('sampleStereoAt4')} : ${rgss4('samplePeirceAt4')};
    float rimCov = 1.0;
    ${FLUID_COMPOSITE_GLSL}
    return;
  }
  vec3 rgbLin = uSphereChart == 1 ? ${rgss4('sampleStereoAt')} : ${rgss4('samplePeirceAt')};
  o = vec4(linToSrgb(rgbLin), 1.0);
}`;

// 2-pass shutter over the step [0, T] — Pass 1: integrate uCube / uZoomTex over one pass-2 pitch (T / n2, centred)
// into the map of the near half of the ball and a little past its rim. (It was the whole of T, half of it ahead of the
// pose: with pass 2 a tent over [-0.5T, 1.5T] whose two ends were clusters of moments, a comb at speed.)
// The map was stereographic until Sat 12 Dec 2026: four times as fine at the rim as in the middle, where the screen has
// the least to show, so that this pass worked out five points for each one of the globe's on the screen, with up to 11
// readings each: most of what a turn of the globe cost.
const SPHERE_TENT_PASS1_FS = `${GLSL_HEAD}uniform samplerCube uCube;
uniform mat3 uStartCan;    // V^T * exp(tau0 * omega), tau0 the first moment
uniform mat3 uStepCan;     // V^T * exp(dt * omega) * V
uniform int uTaps;
uniform vec2 uDstInv;
uniform float uDstSrgb;    // 1.0 when target is SRGB8_ALPHA8 (hardware encodes), 0.0 for RGBA8 fallback
uniform float uRmax;       // how far the map reaches from its middle, where uBox names no window
uniform vec4 uBox;         // the window of the map that this view needs (middle x, y, half width, half height)
uniform float uReach;      // the farthest from the map's middle that pass 2 reads: nothing past it is worked out
out vec4 o;
${SRGB_GLSL}
${SPHERE_SAMPLE_GLSL}

void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv;
  float rMax = uRmax > 0.01 ? uRmax : ${GLOBE_MAP_RMAX.toFixed(4)};
  vec2 boxHalf = uBox.z > 1e-4 ? uBox.zw : vec2(rMax);
  vec2 s = uBox.xy + (uv * 2.0 - 1.0) * boxHalf;
  float r2 = dot(s, s);
  if (r2 > uReach * uReach) { o = uFluidMarks > 0.5 ? vec4(0.0) : vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec3 pScreen = vec3(s * sqrt(max(0.0, 1.0 - 0.25 * r2)), 1.0 - 0.5 * r2);

  vec3 q = uStartCan * pScreen;
  if (uFluidMarks > 0.5) {
    vec4 acc4 = vec4(0.0);
    for (int j = 0; j < ${SPHERE_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      acc4 += sampleSphere4(q);
      q = uStepCan * q;
    }
    acc4 /= float(uTaps);
    vec3 st = acc4.a > 1e-4 ? clamp(acc4.rgb / acc4.a, 0.0, 1.0) : vec3(0.0);
    o = vec4(uDstSrgb > 0.5 ? st : linToSrgb(st), clamp(acc4.a, 0.0, 1.0));
    return;
  }
  vec3 acc = vec3(0.0);
  for (int j = 0; j < ${SPHERE_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    acc += sampleSphere(q);
    q = uStepCan * q;
  }
  vec3 avg = acc / float(uTaps);
  o = vec4(uDstSrgb > 0.5 ? avg : linToSrgb(avg), 1.0);
}`;

// 2-pass shutter — Pass 2: n2 moments of the Pass-1 FBO, evenly over the exposure looking back, each with its own
// light (uW, sphereShutterMoments). Each holds one pitch, so the frame is the average along the exposure in linear
// light: even over the step, or with a soft end the step averaged once more (a trapezoid, a tent of two steps).
// Where the FBO does not reach, the moment is read from the cube itself: n2 moments still.
const SPHERE_TENT_PASS2_FS = `${GLSL_HEAD}uniform sampler2D uTmp;
uniform samplerCube uCube;
uniform mat3 uViewT;
uniform mat3 uStartRot;    // exp(tau0 * omega), tau0 the first moment (half a pitch back)
uniform mat3 uStepRot;     // exp(dt * omega)
uniform int uTaps;
uniform float uW[${SPHERE_MAX_TAPS}];   // the light of each moment, summing to 1
uniform float uSrcSrgb;    // 1.0 when uTmp is SRGB8_ALPHA8 (hardware decodes), 0.0 for RGBA8 fallback
uniform vec2 uCenter;
uniform float uRpx;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
uniform float uDark;
uniform vec3 uHiTintLin;
uniform vec3 uRimColLin;
uniform float uInvSpan;
uniform vec4 uInvBox;      // the map's window: (middle x, y, 0.5 / half width, 0.5 / half height)
uniform float uMapPart;    // how much of the texture's side the map takes: it stands in the texture's corner
out vec4 o;
${GLOBE_SHADE_GLSL}
${SPHERE_SAMPLE_GLSL}

void main() {${GLOBE_RIM_COV_GLSL}

  vec2 q = (cssPos - uCenter) / uRpx;
  float r2 = dot(q, q);
  if (r2 >= 0.9999) {
    q *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(q, q);
  }
  vec3 pScreen = vec3(q.x, q.y, sqrt(max(0.0, 1.0 - r2)));
  vec3 pj = uStartRot * pScreen;
  float invSpan = uInvSpan > 0.001 ? uInvSpan : ${(0.5 / GLOBE_MAP_RMAX).toFixed(8)};
  vec2 invHalf = uInvBox.z > 1e-4 ? uInvBox.zw : vec2(invSpan);
  if (uFluidMarks > 0.5) {
    vec4 acc4 = vec4(0.0);
    for (int j = 0; j < ${SPHERE_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      float den = 1.0 + pj.z;
      vec4 got4;
      if (den > 0.56) {
        vec2 s = pj.xy * sqrt(2.0 / den);
        vec2 uv = 0.5 + (s - uInvBox.xy) * invHalf;
        if (uv.x >= 0.002 && uv.x <= 0.998 && uv.y >= 0.002 && uv.y <= 0.998) {
          vec4 tc = texture(uTmp, uv * uMapPart);
          vec3 lin = (uSrcSrgb > 0.5 ? tc.rgb : srgbToLin(tc.rgb)) * tc.a;
          got4 = vec4(lin, tc.a);
        } else {
          got4 = sampleSphere4(uViewT * pj);
        }
      } else {
        got4 = sampleSphere4(uViewT * pj);
      }
      acc4 += uW[j] * got4;
      pj = uStepRot * pj;
    }
    ${FLUID_COMPOSITE_GLSL}
    return;
  }
  vec3 acc = vec3(0.0);
  for (int j = 0; j < ${SPHERE_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    float den = 1.0 + pj.z;
    vec3 got;
    if (den > 0.56) {
      vec2 s = pj.xy * sqrt(2.0 / den);
      vec2 uv = 0.5 + (s - uInvBox.xy) * invHalf;
      if (uv.x >= 0.002 && uv.x <= 0.998 && uv.y >= 0.002 && uv.y <= 0.998) {
        vec3 tCol = texture(uTmp, uv * uMapPart).rgb;
        got = uSrcSrgb > 0.5 ? tCol : srgbToLin(tCol);
      } else {
        got = sampleSphere(uViewT * pj);
      }
    } else {
      got = sampleSphere(uViewT * pj);
    }
    acc += uW[j] * got;
    pj = uStepRot * pj;
  }
  vec3 rgbLin = applyGlobeLighting(acc, cssPos, uCenter, uRpx, uHiTintLin, uDark);${GLOBE_COMPOSITE_GLSL}
}`;

// Single-pass GPU motion blur for Stereographic (1), Peirce Quincuncial (2), Projective disc (3), & Equal-area disc (4)
// directly from uCube / uZoomTex: the average along the exposure, from this frame's pose (u = 0) back to the pose
// before (u = 1) and, with a soft end, uSoft of a step beyond it; one moment in each of uTaps equal parts of that
// length, placed in its part by the pixel's own phase, and weighed by the exposure's shape there (shutW: even over
// the step, or the step averaged once more over uSoft of itself). (It was a tent over [-0.5, 1.5] of the step, half
// a step of it ahead.)
const SPHERE_CHART_BLUR_FS = `${GLSL_HEAD}uniform samplerCube uCube;
uniform sampler2D uPeirceLut;
uniform int uSphereChart;  // 1 = stereo, 2 = peirce, 3 = projdisc, 4 = lambert
uniform int uUsePeirceLut;
uniform mat3 uViewT;
uniform vec3 uOmegaT;      // omega * T (the turn of the step, radians)
uniform vec2 uPeircePan;
uniform vec2 uPeirceDelta; // peirceVel * T (the slide of the step, Z-units)
uniform int uTaps;
uniform float uSoft;       // the soft end of the exposure, in steps (0: the even step)
uniform float uTurn;
uniform vec2 uCenter;
uniform float uSphereScale;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
uniform vec3 uRimColLin;
out vec4 o;
${SRGB_GLSL}
${SPHERE_SAMPLE_GLSL}
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}

float tapPhase() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}

vec3 rotVec(vec3 w, vec3 p) {
  float th = length(w);
  if (th <= 1e-6) return p;
  vec3 k = w / th;
  float c = cos(th), s = sin(th);
  return p * c + cross(k, p) * s + k * (dot(k, p) * (1.0 - c));
}

// the exposure's light at u steps back from this pose: it rises over uSoft, holds to 1, falls to 1 + uSoft
float shutW(float u) {
  return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0;
}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  vec2 baseZ = (cssPos - uCenter) / uSphereScale;
  float ph = tapPhase();
  float invT = (1.0 + uSoft) / float(uTaps);
  vec3 acc = vec3(0.0);
  float wSum = 0.0;

  if (uSphereChart == 3 || uSphereChart == 4) {
    float dRim = length(cssPos - uCenter) - uSphereScale;
    float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
    float rimLine = clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002 && (uFluidMarks > 0.5 || rimLine <= 0.002)) discard;
    vec2 uv = baseZ;
    float r2 = dot(uv, uv);
    if (r2 >= 0.9999) {
      uv *= inversesqrt(max(1e-8, r2)) * 0.9999;
      r2 = dot(uv, uv);
    }
    vec3 pScreen = uSphereChart == 3
      ? vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2)
      : vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uv, 1.0 - 2.0 * r2);
    if (uFluidMarks > 0.5) {
      vec4 acc4 = vec4(0.0);
      for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        float u = (float(j) + ph) * invT;
        vec3 pRot = rotVec(uOmegaT * u, pScreen);
        float w = shutW(u);
        acc4 += w * sampleSphere4(uViewT * pRot);
        wSum += w;
      }
      acc4 /= max(1e-5, wSum);
      ${FLUID_COMPOSITE_GLSL}
      return;
    }
    for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      float u = (float(j) + ph) * invT;
      vec3 pRot = rotVec(uOmegaT * u, pScreen);
      float w = shutW(u);
      acc += w * sampleSphere(uViewT * pRot);
      wSum += w;
    }
    vec3 rgbLin = acc / max(1e-5, wSum);
    ${GLOBE_COMPOSITE_GLSL}
    return;
  }

  if (uFluidMarks > 0.5) {
    vec4 acc4 = vec4(0.0);
    if (uSphereChart == 1) {
      float r2 = dot(baseZ, baseZ);
      vec3 pScreen = vec3(2.0 * baseZ, 1.0 - r2) / (1.0 + r2);
      for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        float u = (float(j) + ph) * invT;
        vec3 pRot = rotVec(uOmegaT * u, pScreen);
        float w = shutW(u);
        acc4 += w * sampleSphere4(uViewT * pRot);
        wSum += w;
      }
    } else {
      for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        float u = (float(j) + ph) * invT;
        vec3 pSc = peirceToS2Fast(baseZ - (uPeircePan - uPeirceDelta * u), uPeirceLut, uUsePeirceLut);
        vec3 pRot = rotVec(uOmegaT * u, pSc);
        float w = shutW(u);
        acc4 += w * sampleSphere4(uViewT * pRot);
        wSum += w;
      }
    }
    acc4 /= max(1e-5, wSum);
    float rimCov = 1.0;
    ${FLUID_COMPOSITE_GLSL}
    return;
  }

  if (uSphereChart == 1) {
    float r2 = dot(baseZ, baseZ);
    vec3 pScreen = vec3(2.0 * baseZ, 1.0 - r2) / (1.0 + r2);
    for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      float u = (float(j) + ph) * invT;
      vec3 pRot = rotVec(uOmegaT * u, pScreen);
      float w = shutW(u);
      acc += w * sampleSphere(uViewT * pRot);
      wSum += w;
    }
  } else {
    for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      float u = (float(j) + ph) * invT;
      vec3 pSc = peirceToS2Fast(baseZ - (uPeircePan - uPeirceDelta * u), uPeirceLut, uUsePeirceLut);
      vec3 pRot = rotVec(uOmegaT * u, pSc);
      float w = shutW(u);
      acc += w * sampleSphere(uViewT * pRot);
      wSum += w;
    }
  }
  o = vec4(linToSrgb(acc / max(1e-5, wSum)), 1.0);
}`;

// ---- WebGL2 Spherical Cubemap Pass Factory ----

export function createSphereCubemapPass(gl, emptyVao, opts = {}) {
  if (!gl) return null;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;

  function compileBatch(specs) {
    return compileProgramBatch(gl, specs.map(([vsSrc, fsSrc]) => [vsSrc, fsSrc, { label: 'sphere-gl' }]));
  }

  let restP = null, pass1P = null, pass2P = null, zoomPatchP = null;
  let chartRestP = null, chartBlurP = null;
  let chartWarmed = false;
  let shadersReady = !asyncCompile;
  let disposed = false;
  let compileJob = null;
  let chartCompileJob = null;
  let peirceLut = null;
  let peirceLutTried = false;
  function ensurePeirceLut() {
    if (peirceLutTried) return peirceLut;
    peirceLutTried = true;
    peirceLut = createPeirceLut(gl, emptyVao);
    return peirceLut;
  }
  const initSpecs = [
    [GLOBE_MESH_VS, SPHERE_REST_FS, { label: 'sphere-gl' }],
    [FULLSCREEN_VS, SPHERE_TENT_PASS1_FS, { label: 'sphere-gl' }],
    [GLOBE_MESH_VS, SPHERE_TENT_PASS2_FS, { label: 'sphere-gl' }],
    [SPHERE_ZOOM_PATCH_VS, SPHERE_ZOOM_PATCH_FS, { label: 'sphere-gl' }],
  ];
  if (asyncCompile) {
    compileJob = shaderCompile.compileBatchAsync(gl, initSpecs, {
      label: 'Compiling sphere pattern shaders',
      priority: 1,
      isCancelled: () => disposed,
      onDone([r, p1, p2, zp]) {
        compileJob = null;
        if (disposed) return;
        restP = r; pass1P = p1; pass2P = p2; zoomPatchP = zp;
        shadersReady = true;
        if (onShadersReady) onShadersReady();
      },
      onError() {
        compileJob = null;
        shadersReady = false;
      },
      onCancel() {
        compileJob = null;
      },
    });
  } else {
    try {
      [restP, pass1P, pass2P, zoomPatchP] = compileProgramBatch(gl, initSpecs);
    } catch {
      return null;
    }
  }

  const dummyZoomTex = createTex2D(gl, 1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  let dummyCubeTex = null;
  function ensureDummyCubeTex() {
    if (dummyCubeTex) return dummyCubeTex;
    dummyCubeTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, dummyCubeTex);
    const px = new Uint8Array([0, 0, 0, 255]);
    for (let i = 0; i < 6; i++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return dummyCubeTex;
  }
  let warmZoomVbo = null;
  let zoomActiveNow = false;
  let fluidMarksNow = false;
  let zoomTex = null;
  let zoomFbo = null;
  let zoomMsaaFbo = null;
  let zoomMsaaRb = null;
  let zoomSize = 0;
  let zoomSrgb = true;
  let zoomVao = null;
  let zoomValid = false;
  let zoomPatternKey = '';
  let zoomOmitKey = '';
  let zoomMarksOn = false;
  let zoomMarksBucket = 0;
  let zoomTanHalf = 1.0;
  let zoomCenterF = [0, 0, 1];
  const zoomBasisMat = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  let marksZoomVbo = null;
  let marksZoomVerts = 0;
  let marksZoomKey = '';

  function bindZoomUniforms(u) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, (zoomActiveNow && zoomTex) ? zoomTex : dummyZoomTex);
    if (u.uZoomTex !== undefined && u.uZoomTex !== null) gl.uniform1i(u.uZoomTex, 2);
    if (u.uZoomOn !== undefined && u.uZoomOn !== null) gl.uniform1i(u.uZoomOn, (zoomActiveNow && zoomTex) ? 1 : 0);
    if (u.uFluidMarks !== undefined && u.uFluidMarks !== null) gl.uniform1f(u.uFluidMarks, fluidMarksNow ? 1.0 : 0.0);
    if (zoomActiveNow && zoomTex) {
      if (u.uZoomBasis !== undefined && u.uZoomBasis !== null) gl.uniformMatrix3fv(u.uZoomBasis, false, zoomBasisMat);
      if (u.uZoomInvTan !== undefined && u.uZoomInvTan !== null) gl.uniform1f(u.uZoomInvTan, 1 / Math.max(1e-4, zoomTanHalf));
      if (u.uZoomSrgb !== undefined && u.uZoomSrgb !== null) gl.uniform1f(u.uZoomSrgb, zoomSrgb ? 1.0 : 0.0);
    }
  }

  function unbindZoomTex() {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function drawChartQuad(progObj, cubeTex, lutTex, useLutFlag, chartId, vMat, centerX, centerY, scale, ox, oy, W, H, wPx, hPx, dpr, taps, omegaT, peirceDelta, turn, rimColLin = null, soft = 0) {
    const u = progObj.u;
    gl.useProgram(progObj.prog);
    bindZoomUniforms(u);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(u.uCube, 0);
    if (u.uPeirceLut !== undefined && u.uPeirceLut !== null) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, lutTex);
      gl.uniform1i(u.uPeirceLut, 1);
    }
    if (u.uUsePeirceLut !== undefined && u.uUsePeirceLut !== null) gl.uniform1i(u.uUsePeirceLut, useLutFlag);
    gl.uniform1i(u.uSphereChart, chartId);
    gl.uniformMatrix3fv(u.uViewT, false, vMat);
    gl.uniform2f(u.uCenter, centerX, centerY);
    gl.uniform1f(u.uSphereScale, scale);
    gl.uniform2f(u.uPeircePan, ox, oy);
    gl.uniform2f(u.uCssSize, W, H);
    gl.uniform2f(u.uDstInv, 1 / wPx, 1 / hPx);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, dpr);
    if (u.uRimColLin !== undefined && u.uRimColLin !== null) {
      const rc = rimColLin || [0, 0, 0];
      gl.uniform3f(u.uRimColLin, rc[0], rc[1], rc[2]);
    }
    if (u.uTaps !== undefined && u.uTaps !== null) {
      gl.uniform3f(u.uOmegaT, omegaT ? omegaT[0] : 0, omegaT ? omegaT[1] : 0, omegaT ? omegaT[2] : 0);
      gl.uniform2f(u.uPeirceDelta, peirceDelta ? peirceDelta[0] : 0, peirceDelta ? peirceDelta[1] : 0);
      gl.uniform1i(u.uTaps, taps);
      if (u.uSoft !== undefined && u.uSoft !== null) gl.uniform1f(u.uSoft, soft);
      gl.uniform1f(u.uTurn, turn);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    unbindZoomTex();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  }

  function ensureChartProgs(cubeTex, W, H, wPx, hPx, cx, cyUp, scale) {
    if (chartRestP && chartBlurP) return true;
    if (asyncCompile) {
      if (chartCompileJob) return false;
      chartCompileJob = shaderCompile.compileBatchAsync(gl, [
        [FULLSCREEN_VS, SPHERE_CHART_REST_FS, { label: 'sphere-gl' }],
        [FULLSCREEN_VS, SPHERE_CHART_BLUR_FS, { label: 'sphere-gl' }],
      ], {
        label: 'Compiling sphere chart shaders',
        priority: 1,
        isCancelled: () => disposed,
        onDone([cr, cb]) {
          chartCompileJob = null;
          if (disposed) return;
          chartRestP = cr;
          chartBlurP = cb;
          if (onShadersReady) onShadersReady();
        },
        onError() {
          chartCompileJob = null;
          chartRestP = null;
          chartBlurP = null;
        },
        onCancel() {
          chartCompileJob = null;
        },
      });
      return false;
    }
    try {
      [chartRestP, chartBlurP] = compileBatch([
        [FULLSCREEN_VS, SPHERE_CHART_REST_FS],
        [FULLSCREEN_VS, SPHERE_CHART_BLUR_FS],
      ]);
      if (!chartWarmed && cubeTex) {
        chartWarmed = true;
        gl.enable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, wPx, hPx);
        gl.scissor(0, 0, 1, 1);
        gl.bindVertexArray(emptyVao);
        drawChartQuad(chartBlurP, cubeTex, null, 0, 1, I3_F32, cx, cyUp, scale, 0, 0, W, H, wPx, hPx, 1, 1, null, null, 0);
        gl.disable(gl.SCISSOR_TEST);
      }
      return true;
    } catch {
      chartRestP = null;
      chartBlurP = null;
      return false;
    }
  }

  const maxTexSize = Math.max(512, (typeof gl.getParameter === 'function' ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 2048) || 2048);
  const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const maxAniso = anisoExt ? Math.min(4, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;

  // LRU Cubemap Texture Pool: revisiting any recently browsed orbifold/print or switching charts is 0.0 ms!
  const cubeCache = new Map(); // key -> { tex, faceSize }
  function configureCubeTex(tex) {
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisoExt && maxAniso > 1) {
      gl.texParameterf(gl.TEXTURE_CUBE_MAP, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  }

  function deleteEntryZoomVbo(entry) {
    if (entry) entry.meshArgs = null;
    if (entry && entry.zoomVbo && typeof gl.deleteBuffer === 'function') {
      gl.deleteBuffer(entry.zoomVbo);
      entry.zoomVbo = null;
      entry.zoomVertCount = 0;
    }
  }

  function acquireCubeTex(key, faceSize, maxEntries) {
    const hit = cubeCache.get(key);
    if (hit && hit.faceSize === faceSize) {
      cubeCache.delete(key);
      cubeCache.set(key, hit);
      return { tex: hit.tex, entry: hit, hit: true };
    }
    let tex = null;
    if (hit) {
      cubeCache.delete(key);
      deleteEntryZoomVbo(hit);
      tex = hit.tex;
    } else if (cubeCache.size >= maxEntries) {
      const oldestKey = cubeCache.keys().next().value;
      const oldest = cubeCache.get(oldestKey);
      cubeCache.delete(oldestKey);
      if (oldest) {
        deleteEntryZoomVbo(oldest);
        tex = oldest.tex;
      }
    }
    if (!tex) {
      tex = gl.createTexture();
      configureCubeTex(tex);
    }
    const entry = { tex, faceSize, zoomVbo: null, zoomVertCount: 0, groundLin: [0.95, 0.98, 0.97, 1], groundSrgb: [0.95, 0.98, 0.97] };
    cubeCache.set(key, entry);
    return { tex, entry, hit: false };
  }

  let tmpFbo = null;
  let tmpTex = null;
  let tmpSide = 0;             // the texture's side, and how much of it this frame's map takes
  let tmpUse = 0;
  let tmpSrgb = true;
  let srgbFboCap = null;
  let warmed = false;
  let zoomWarmed = false;
  const turn = sphereTurnBank();
  let patchMarksR = 0;
  let patchMarksBucket = 1;

  let faceCanvas = null;
  let faceCtx = null;
  let fluidFaceCanvas = null;
  let fluidFaceCtx = null;
  let bareCanvases = null;
  let bareCtxs = null;
  let bareSize = 0;
  let lastBareKey = '';
  let lastFaceSize = 0;
  // the travel of the frame drawn before, in CSS px, and when it was drawn: what a soft end may reach back over
  let lastTravelPx = 0, lastTravelAt = -1e9;
  let blurTurn = 0;

  const viewTMat = new Float32Array(9);
  const firstMats = new Float32Array(4 * 9);
  const firstViews = Array.from({ length: 4 }, (_, i) => firstMats.subarray(i * 9, i * 9 + 9));
  const startMat = new Float32Array(9);
  const stepMat = new Float32Array(9);
  const pass2StartMat = new Float32Array(9);
  const pass2StepMat = new Float32Array(9);

  // Keep the temporary motion target at full capacity once allocated so zooming 1 -> 8 never reallocates 64 MB mid-gesture.
  function ensureTmpFbo(side) {
    const most = Math.min(4096, maxTexSize);
    const s = Math.max(64, Math.min(most, Math.round(side)));
    tmpUse = s;
    if (tmpFbo && tmpSide >= s) return;
    const grown = tmpFbo && tmpSide < s ? 1.25 * tmpSide : 0;
    const made = Math.min(most, Math.ceil(Math.max(s, grown) / 128) * 128);
    if (tmpFbo) { gl.deleteFramebuffer(tmpFbo); tmpFbo = null; }
    if (tmpTex) { gl.deleteTexture(tmpTex); tmpTex = null; }
    const wantSrgb = srgbFboCap !== false;
    tmpTex = createTex2D(gl, made, made, wantSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    tmpFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmpTex, 0);
    if (wantSrgb && srgbFboCap === null) {
      srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    if (srgbFboCap) {
      tmpSrgb = true;
    } else {
      if (wantSrgb) {
        gl.bindTexture(gl.TEXTURE_2D, tmpTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, made, made, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      tmpSrgb = false;
    }
    // (painted over once, now: a driver gives a texture its memory when it is first painted, and that would be the
    // first frame of the turn)
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    tmpSide = made;
  }

  function ensureZoomFbo(wantSize) {
    const s = Math.max(512, Math.min(Math.min(2560, maxTexSize), Math.round(wantSize)));
    if (zoomFbo && zoomTex && zoomSize >= s) return true;
    if (zoomMsaaFbo && typeof gl.deleteFramebuffer === 'function') { gl.deleteFramebuffer(zoomMsaaFbo); zoomMsaaFbo = null; }
    if (zoomMsaaRb && typeof gl.deleteRenderbuffer === 'function') { gl.deleteRenderbuffer(zoomMsaaRb); zoomMsaaRb = null; }
    if (zoomFbo && typeof gl.deleteFramebuffer === 'function') { gl.deleteFramebuffer(zoomFbo); zoomFbo = null; }
    if (zoomTex && typeof gl.deleteTexture === 'function') { gl.deleteTexture(zoomTex); zoomTex = null; }
    zoomValid = false;

    const wantSrgb = srgbFboCap !== false;
    const internalFmt = wantSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
    zoomTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, zoomTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisoExt && maxAniso > 1) {
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);

    zoomFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, zoomFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, zoomTex, 0);
    const completeSrgb = typeof gl.checkFramebufferStatus === 'function'
      ? gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
      : true;
    if (wantSrgb && srgbFboCap === null) srgbFboCap = completeSrgb;
    if (wantSrgb && !completeSrgb) {
      gl.bindTexture(gl.TEXTURE_2D, zoomTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      zoomSrgb = false;
    } else {
      zoomSrgb = wantSrgb && completeSrgb;
    }

    const maxSamples = typeof gl.getParameter === 'function' ? (Number(gl.getParameter(gl.MAX_SAMPLES)) || 0) : 0;
    if (maxSamples >= 2 && typeof gl.createRenderbuffer === 'function' && typeof gl.renderbufferStorageMultisample === 'function' && typeof gl.blitFramebuffer === 'function') {
      try {
        const samples = Math.min(4, maxSamples);
        const rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, zoomSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, s, s);
        const mfbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, mfbo);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
        if (typeof gl.checkFramebufferStatus !== 'function' || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          zoomMsaaFbo = mfbo;
          zoomMsaaRb = rb;
        } else {
          gl.deleteFramebuffer(mfbo);
          gl.deleteRenderbuffer(rb);
        }
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      } catch {
        zoomMsaaFbo = null;
        zoomMsaaRb = null;
      }
    }

    if (!zoomVao && typeof gl.createVertexArray === 'function') {
      zoomVao = gl.createVertexArray();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    zoomSize = s;
    return true;
  }

  function ensureMarksZoomVbo(o, canonScene, rRefMarks, rDashRef, dark, ink, ground) {
    const mInkCol = o.mirrorInk || mirrorInk(dark, false);
    const gInkCol = dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)';
    const omitKey = (o.marks !== false && o.omitGen && o.omitGen.omit) ? o.omitGen.omit.key : '';
    const mKey = `${canonScene ? canonScene.key : ''}|${omitKey}|${Math.round(rRefMarks)}|${Math.round(rDashRef)}|${dark ? 1 : 0}|${mInkCol}|${ink}|${ground}|${Array.isArray(o.orders) ? o.orders.join(',') : ''}`;
    if (marksZoomKey === mKey && marksZoomVbo) return;
    if (marksZoomVbo && typeof gl.deleteBuffer === 'function') {
      gl.deleteBuffer(marksZoomVbo);
      marksZoomVbo = null;
    }
    marksZoomVerts = 0;
    marksZoomKey = mKey;
    if (!canonScene) return;
    const markScene = (o.omitGen && o.omitGen.omit)
      ? filterMarksForOmit(o.omitGen.omit, null, { cones: canonScene.cones, segs: canonScene.segs, glides: canonScene.glides, mirrors: canonScene.mirrors })
      : canonScene;
    const arr = [];
    const pxToHalf = (wPx) => Math.max(0.00015, (0.5 * wPx) / rRefMarks);
    const dashHalf = pxToHalf(1.35);
    const mCol4 = parseColorLin4(mInkCol, 1);
    const gCol4 = parseColorLin4(gInkCol, 1);
    const inkCol4 = parseColorLin4(ink, MARK_FADE);
    const groundCol4 = parseColorLin4(ground, 1);
    if (markScene.mirrors && markScene.mirrors.length) {
      const mSpec = sphereDashSpec(rDashRef, 'mirror');
      for (let i = 0; i < markScene.mirrors.length; i++) {
        const arcs = buildCircleDashArcs(markScene.mirrors[i], mSpec);
        for (let j = 0; j < arcs.length; j++) {
          const rb = buildBaseRibbon(arcs[j], false);
          if (rb) emitLoadedRibbonTris(arr, loadRibbonWorld(rb, null), false, dashHalf, mCol4, false);
        }
      }
    } else if (markScene.segs && markScene.segs.length) {
      const dashA = 6 / rRefMarks, gapA = 4 / rRefMarks;
      for (let i = 0; i < markScene.segs.length; i++) {
        const seg = markScene.segs[i];
        if (!Array.isArray(seg) || seg.length < 2) continue;
        const parts = buildDashedRibbons(seg, dashA, gapA, false);
        for (let j = 0; j < parts.length; j++) {
          emitLoadedRibbonTris(arr, loadRibbonWorld(parts[j], null), false, dashHalf, mCol4, false);
        }
      }
    }
    if (markScene.glides && markScene.glides.length) {
      const gSpec = sphereDashSpec(rDashRef, 'glide');
      for (let i = 0; i < markScene.glides.length; i++) {
        const arcs = buildCircleDashArcs(markScene.glides[i], gSpec);
        for (let j = 0; j < arcs.length; j++) {
          const rb = buildBaseRibbon(arcs[j], false);
          if (rb) emitLoadedRibbonTris(arr, loadRibbonWorld(rb, null), false, dashHalf, gCol4, false);
        }
      }
    }
    if (markScene.cones && markScene.cones.length) {
      const markAngRad = markRadius(rRefMarks * 0.72, MARK_UNIT) / rRefMarks;
      const ordsS = o.orders || null;
      for (let i = 0; i < markScene.cones.length; i++) {
        const c = markScene.cones[i];
        if (!c || !c.p) continue;
        const ord = ordsS ? ordsS[c.f] : (c.order || 0);
        emitConeMarkTris(arr, c, ord, markAngRad, inkCol4, groundCol4);
      }
    }
    if (arr.length > 0) {
      marksZoomVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      marksZoomVerts = arr.length / 7;
    }
  }

  function renderZoomPatch(entry, wantSize, basisRow, centerF, tanHalf, patternKey, wantMarks, zMarkBucket, o, canonScene, rRefMarks) {
    if (!zoomPatchP || !entry || !entry.zoomVbo || !(entry.zoomVertCount > 0)) return false;
    if (!ensureZoomFbo(wantSize)) return false;
    toColMajor3(basisRow, zoomBasisMat);
    zoomCenterF = centerF;
    zoomTanHalf = tanHalf;
    zoomPatternKey = patternKey;
    zoomOmitKey = (wantMarks && o && o.omitGen && o.omitGen.omit) ? o.omitGen.omit.key : '';
    zoomMarksOn = wantMarks;
    zoomMarksBucket = zMarkBucket;

    const drawFbo = zoomMsaaFbo || zoomFbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawFbo);
    gl.viewport(0, 0, zoomSize, zoomSize);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    const gc = zoomSrgb ? entry.groundLin : entry.groundSrgb;
    gl.clearColor(gc[0], gc[1], gc[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(zoomPatchP.prog);
    gl.uniformMatrix3fv(zoomPatchP.u.uZoomBasis, false, zoomBasisMat);
    gl.uniform1f(zoomPatchP.u.uZoomInvTan, 1 / Math.max(1e-4, tanHalf));
    gl.uniform1f(zoomPatchP.u.uDstSrgb, zoomSrgb ? 1.0 : 0.0);

    gl.bindVertexArray(zoomVao);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const STRIDE = 7 * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.zoomVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE, 12);
    gl.drawArrays(gl.TRIANGLES, 0, entry.zoomVertCount);

    if (wantMarks && canonScene) {
      const dark = !!o.dark;
      const ground = o.ground || (dark ? '#172220' : '#f4fbf9');
      const ink = o.ink || (dark ? '#eef7f4' : '#0f1c19');
      ensureMarksZoomVbo(o, canonScene, rRefMarks, rRefMarks / Math.max(1, zMarkBucket), dark, ink, ground);
      if (marksZoomVbo && marksZoomVerts > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, marksZoomVbo);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE, 12);
        gl.drawArrays(gl.TRIANGLES, 0, marksZoomVerts);
      }
    }

    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(emptyVao);

    if (zoomMsaaFbo) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, zoomMsaaFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, zoomFbo);
      gl.blitFramebuffer(0, 0, zoomSize, zoomSize, 0, 0, zoomSize, zoomSize, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (typeof gl.generateMipmap === 'function') {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, zoomTex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    zoomValid = true;
    return true;
  }

  function submitPass1(cubeTex, sMat, tMat, taps, rMax, boxX = 0, boxY = 0, boxHalf = 0, reach = 2) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.viewport(0, 0, tmpUse, tmpUse);
    // (nothing of the frame before is wanted, and that is not to be said: WebKit answers an invalidateFramebuffer that
    // comes before the drawing by waiting for the card. Measured on Sun 13 Dec 2026 in Safari on his laptop, Voronoi of
    // ∗532 at ×8: 36 ms of every picture, 26 pictures a second where there are 60. After a drawing it costs nothing.)
    gl.useProgram(pass1P.prog);
    bindZoomUniforms(pass1P.u);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(pass1P.u.uCube, 0);
    gl.uniformMatrix3fv(pass1P.u.uStartCan, false, sMat);
    gl.uniformMatrix3fv(pass1P.u.uStepCan, false, tMat);
    gl.uniform1i(pass1P.u.uTaps, taps);
    gl.uniform2f(pass1P.u.uDstInv, 1 / tmpUse, 1 / tmpUse);
    if (pass1P.u.uReach !== undefined && pass1P.u.uReach !== null) gl.uniform1f(pass1P.u.uReach, reach);
    gl.uniform1f(pass1P.u.uDstSrgb, tmpSrgb ? 1.0 : 0.0);
    if (pass1P.u.uRmax !== undefined && pass1P.u.uRmax !== null) gl.uniform1f(pass1P.u.uRmax, rMax);
    if (pass1P.u.uBox !== undefined && pass1P.u.uBox !== null) gl.uniform4f(pass1P.u.uBox, boxX, boxY, boxHalf, boxHalf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    unbindZoomTex();
  }

  const pass2W = new Float32Array(SPHERE_MAX_TAPS);
  function submitPass2(cubeTex, wPx, hPx, useMesh, meshR, vMat, sRot, tRot, taps, cx, cyUp, Rpx, W, H, dpr, dark, hiTintLin, rimColLin, invSpan, boxX = 0, boxY = 0, invHalf = 0, w2 = null) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wPx, hPx);
    if (!warmed) gl.scissor(0, 0, 1, 1);
    else { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.useProgram(pass2P.prog);
    bindZoomUniforms(pass2P.u);
    gl.uniform1i(pass2P.u.uMeshMode, useMesh);
    gl.uniform1f(pass2P.u.uMeshR, meshR);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    gl.uniform1i(pass2P.u.uTmp, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(pass2P.u.uCube, 1);
    gl.uniformMatrix3fv(pass2P.u.uViewT, false, vMat);
    gl.uniformMatrix3fv(pass2P.u.uStartRot, false, sRot);
    gl.uniformMatrix3fv(pass2P.u.uStepRot, false, tRot);
    gl.uniform1i(pass2P.u.uTaps, taps);
    // (each moment's light: the caller's, or all alike)
    for (let j = 0; j < SPHERE_MAX_TAPS; j++) pass2W[j] = j < taps ? (w2 ? w2[j] : 1 / taps) : 0;
    if (pass2P.u.uW !== undefined && pass2P.u.uW !== null) gl.uniform1fv(pass2P.u.uW, pass2W);
    gl.uniform1f(pass2P.u.uSrcSrgb, tmpSrgb ? 1.0 : 0.0);
    gl.uniform2f(pass2P.u.uCenter, cx, cyUp);
    gl.uniform1f(pass2P.u.uRpx, Rpx);
    gl.uniform2f(pass2P.u.uCssSize, W, H);
    gl.uniform2f(pass2P.u.uDstInv, 1 / wPx, 1 / hPx);
    gl.uniform1f(pass2P.u.uDpr, dpr);
    gl.uniform1f(pass2P.u.uDark, dark ? 1 : 0);
    gl.uniform3f(pass2P.u.uHiTintLin, hiTintLin[0], hiTintLin[1], hiTintLin[2]);
    gl.uniform3f(pass2P.u.uRimColLin, rimColLin[0], rimColLin[1], rimColLin[2]);
    if (pass2P.u.uInvSpan !== undefined && pass2P.u.uInvSpan !== null) gl.uniform1f(pass2P.u.uInvSpan, invSpan);
    if (pass2P.u.uInvBox !== undefined && pass2P.u.uInvBox !== null) gl.uniform4f(pass2P.u.uInvBox, boxX, boxY, invHalf, invHalf);
    if (pass2P.u.uMapPart !== undefined && pass2P.u.uMapPart !== null) gl.uniform1f(pass2P.u.uMapPart, tmpUse / Math.max(1, tmpSide));
    gl.drawArrays(gl.TRIANGLES, 0, useMesh ? 30 : 3);
    unbindZoomTex();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Trigger Metal/ANGLE PSO compilation and FBO/MSAA target allocation at rest so the user's
  // very first sphere drag, switch, or deep zoom never hits a pipeline or buffer allocation stall.
  function warmMotionPipelines(side, wantZoomSize, cubeTex, W, H, wPx, hPx, cx, cyUp, Rpx, dpr) {
    if (warmed && zoomWarmed) return;
    ensureTmpFbo(side);
    const hasZoom = !!(zoomPatchP && wantZoomSize >= 512 && ensureZoomFbo(wantZoomSize));
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    if (!warmed) {
      gl.bindVertexArray(emptyVao);
      gl.scissor(0, 0, 1, 1);
      submitPass1(cubeTex, I3_F32, I3_F32, 1, GLOBE_MAP_RMAX);
      submitPass2(cubeTex, wPx, hPx, 0, Rpx + 4, I3_F32, I3_F32, I3_F32, 1, cx, cyUp, Rpx, W, H, dpr, 0, [0.9, 0.9, 0.9], [0.5, 0.5, 0.5], 0.5 / GLOBE_MAP_RMAX);
      warmed = true;
    }
    if (!zoomWarmed && hasZoom && zoomVao) {
      if (!warmZoomVbo) {
        warmZoomVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([
          0, 0, 1, 1, 1, 1, 1,
          0.01, 0, 1, 1, 1, 1, 1,
          0, 0.01, 1, 1, 1, 1, 1,
        ]), gl.STATIC_DRAW);
      }
      const drawFbo = zoomMsaaFbo || zoomFbo;
      gl.bindFramebuffer(gl.FRAMEBUFFER, drawFbo);
      gl.viewport(0, 0, zoomSize, zoomSize);
      gl.scissor(0, 0, 1, 1);
      gl.useProgram(zoomPatchP.prog);
      gl.uniformMatrix3fv(zoomPatchP.u.uZoomBasis, false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
      gl.uniform1f(zoomPatchP.u.uZoomInvTan, 1.0);
      gl.uniform1f(zoomPatchP.u.uDstSrgb, zoomSrgb ? 1.0 : 0.0);
      gl.bindVertexArray(zoomVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, warmZoomVbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      if (zoomMsaaFbo) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, zoomMsaaFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, zoomFbo);
        gl.blitFramebuffer(0, 0, zoomSize, zoomSize, 0, 0, zoomSize, zoomSize, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
      zoomWarmed = true;
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.SCISSOR_TEST);
  }

  function ensureFaceCanvas(faceSize) {
    if (faceCanvas && faceCanvas.width === faceSize && faceCanvas.height === faceSize) return;
    faceCanvas = document.createElement('canvas');
    faceCanvas.width = faceSize;
    faceCanvas.height = faceSize;
    faceCtx = faceCanvas.getContext('2d', { alpha: false });
  }

  function ensureFluidFaceCanvas(faceSize) {
    if (fluidFaceCanvas && fluidFaceCanvas.width === faceSize && fluidFaceCanvas.height === faceSize) return;
    fluidFaceCanvas = document.createElement('canvas');
    fluidFaceCanvas.width = faceSize;
    fluidFaceCanvas.height = faceSize;
    fluidFaceCtx = fluidFaceCanvas.getContext('2d', { alpha: true });
  }

  function ensureBareCanvases(faceSize) {
    if (bareCanvases && bareSize === faceSize) return;
    bareCanvases = [];
    bareCtxs = [];
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas');
      c.width = faceSize;
      c.height = faceSize;
      bareCanvases.push(c);
      bareCtxs.push(c.getContext('2d', { alpha: false }));
    }
    bareSize = faceSize;
    lastBareKey = '';
  }

  function precomputeSphereLayers(o, canonScene, rRef) {
    const dark = !!o.dark;
    const ground = o.ground || (dark ? '#172220' : '#f4fbf9');
    const edge = o.edge || (dark ? '#070b0b' : '#ffffff');
    const ink = o.ink || (dark ? '#eef7f4' : '#0f1c19');
    const colors = o.colors || [];
    const nS = colors.length && o.names ? o.names.length : (o.collar ? o.collar.length : 0);
    const selCS = (o.sel && o.sel.cones) || new Set();
    const RIB_S = o.ribbon || 0.075;
    const pxToHalfAng = (wPx) => Math.max(0.0012, (0.5 * wPx) / rRef);

    // ---- Precompute ALL canonical S^2 ribbons ONCE outside the 6-face loop ----
    const weaveBandsPre = [];
    const kagomePatchesPre = [];
    if (o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
      const bands = o.sphereWeave.bands;
      if (o.woven) {
        const bandW = (b) => Math.max(2.0, Math.min(13, (b.half || 0.03) * 2.35 * rRef));
        for (let bi = 0; bi < bands.length; bi++) {
          const b = bands[bi];
          const w = bandW(b);
          const edgeW = w + Math.max(1.4, w * 0.36);
          const haloW = edgeW + Math.max(2.2, w * 0.65);
          const base = buildBaseRibbon(b.pts, true);
          if (base) {
            weaveBandsPre.push({
              base,
              bi,
              color: b.color,
              edgeColor: mixHex(b.color, edge, 0.62),
              haloH: bi > 0 ? pxToHalfAng(haloW) : 0,
              edgeH: pxToHalfAng(edgeW),
              bodyH: pxToHalfAng(w),
            });
          }
        }
        const crossings = o.sphereWeave.crossings || [];
        const vertexDone = [];
        const pushPatch = (band, q, angHalf) => {
          const tRaw = cross3(band.n, q);
          const tl = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
          if (!(tl > 1e-6)) return;
          const tVec = [tRaw[0] / tl, tRaw[1] / tl, tRaw[2] / tl];
          const w = bandW(band);
          const edgeW = w + Math.max(1.4, w * 0.36);
          const haloW = edgeW + Math.max(2.2, w * 0.65);
          const bH = buildBaseRibbon(sampleArcS2(q, tVec, angHalf, 8), false);
          const bE = buildBaseRibbon(sampleArcS2(q, tVec, angHalf * 1.04, 8), false);
          const bB = buildBaseRibbon(sampleArcS2(q, tVec, angHalf * 1.08, 8), false);
          if (bH && bE && bB) {
            kagomePatchesPre.push({
              q,
              angHalf,
              bH, bE, bB,
              haloH: pxToHalfAng(haloW),
              edgeH: pxToHalfAng(edgeW),
              bodyH: pxToHalfAng(w),
              color: band.color,
              edgeColor: mixHex(band.color, edge, 0.62),
            });
          }
        };
        for (const cr of crossings) {
          for (const sgn of [1, -1]) {
            const q = [sgn * cr.p[0], sgn * cr.p[1], sgn * cr.p[2]];
            const near = [];
            for (let bi = 0; bi < bands.length; bi++) {
              if (Math.abs(dot3(q, bands[bi].n)) < 0.045) near.push(bi);
            }
            if (near.length >= 3) {
              if (vertexDone.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 0.08)) continue;
              vertexDone.push(q);
              const wMax = Math.max(...near.map((bi) => bandW(bands[bi])));
              const angHalf = Math.min(0.32, Math.max(0.075, (wMax * 1.6 + 6) / rRef));
              pushPatch(bands[near[0]], q, angHalf);
              continue;
            }
            if (cr.over > cr.under) continue;
            const bOver = bands[cr.over], bUnder = bands[cr.under];
            const cxv = cross3(bOver.n, bUnder.n);
            const sinCross = Math.max(0.22, Math.hypot(cxv[0], cxv[1], cxv[2]));
            const underW = bandW(bUnder);
            const angHalf = Math.min(0.34, Math.max(0.065, ((underW * 1.55 + 6) / sinCross) / rRef));
            pushPatch(bOver, q, angHalf);
          }
        }
      } else {
        for (const b of bands) {
          const w = Math.max(1.6, Math.min(11, (b.half || 0.03) * 2 * rRef));
          const base = buildBaseRibbon(b.pts, true);
          if (base) {
            weaveBandsPre.push({
              base,
              bi: 0,
              color: b.color,
              edgeColor: mixHex(b.color, edge, 0.62),
              haloH: 0,
              edgeH: pxToHalfAng(w + Math.max(1.2, w * 0.34)),
              bodyH: pxToHalfAng(w),
            });
          }
        }
      }
    }

    // Precompute collars: ONE base ribbon per strand, plus pre-rotated bounding-cap centers per copy!
    const collarTiersPre = [];
    if (o.collar && o.collar.length) {
      const byFS = Array.from({ length: nS }, () => []);
      for (const c of (canonScene && canonScene.cones) || []) {
        if (c.f >= 0 && c.f < nS) byFS[c.f].push(c);
      }
      for (let f = nS - 1; f >= 0; f--) {
        const got = o.collar[f];
        if (!got) continue;
        const strands = got.strands ? got : [got];
        const at = canonScene && canonScene.rims && canonScene.rims.length
          ? byFS[f].concat(canonScene.rims.filter((r) => r.f === f))
          : byFS[f];
        if (!at.length) continue;
        const col = colors[f] || '#0072B2';
        const edgeCol = mixHex(col, edge, 0.62);
        const flipCol = got.flipColor || null;
        const sel = selCS.has(f);
        const items = [];
        for (const poly of strands) {
          if (!poly || poly.length < 2) continue;
          const open = !!poly.open, look = poly.look || 'mail';
          const rib = poly.rib || RIB_S, wmax = poly.wmax || 11;
          const wPx = Math.max(0.9, Math.min(wmax, rib * 2 * rRef));
          const itCol = poly.color || col;
          const itEdgeCol = mixHex(itCol, edge, 0.62);
          const itFlipCol = poly.flipColor || flipCol || null;
          const itFlipEdgeCol = itFlipCol ? mixHex(itFlipCol, edge, 0.62) : null;
          const hasFlip = !!(itFlipCol && itFlipCol !== itCol);
          if (look === 'fill') {
            const smoothPoly = poly.length >= 6 ? subdivideSphereSmooth(poly, true, 0.022) : poly;
            // Compute centroid & radius for O(1) face culling of fill polygons
            let sx = 0, sy = 0, sz = 0;
            for (let i = 0; i < smoothPoly.length; i++) { sx += smoothPoly[i][0]; sy += smoothPoly[i][1]; sz += smoothPoly[i][2]; }
            const sl = Math.hypot(sx, sy, sz);
            let bcx = 0, bcy = 0, bcz = 1, bAng = Math.PI;
            if (sl > 1e-4 * smoothPoly.length) {
              bcx = sx / sl; bcy = sy / sl; bcz = sz / sl;
              let md = 1;
              for (let i = 0; i < smoothPoly.length; i++) {
                const d = smoothPoly[i][0] * bcx + smoothPoly[i][1] * bcy + smoothPoly[i][2] * bcz;
                if (d < md) md = d;
              }
              bAng = Math.acos(Math.max(-1, Math.min(1, md)));
            }
            const copyCenters = at.map((c) => {
              const M = c.T;
              return M
                ? [M[0] * bcx + M[1] * bcy + M[2] * bcz, M[3] * bcx + M[4] * bcy + M[5] * bcz, M[6] * bcx + M[7] * bcy + M[8] * bcz]
                : [bcx, bcy, bcz];
            });
            items.push({ look, poly: smoothPoly, open, bAng, copyCenters, col: itCol, edgeCol: itEdgeCol, flipCol: itFlipCol, flipEdgeCol: itFlipEdgeCol, hasFlip });
          } else {
            const base = buildBaseRibbon(poly, !open);
            if (!base) continue;
            const copyCenters = at.map((c) => {
              const M = c.T;
              return M
                ? [M[0] * base.cx + M[1] * base.cy + M[2] * base.cz, M[3] * base.cx + M[4] * base.cy + M[5] * base.cz, M[6] * base.cx + M[7] * base.cy + M[8] * base.cz]
                : [base.cx, base.cy, base.cz];
            });
            let borderH = 0, bodyH = 0, hiH = 0;
            if (look === 'edge') {
              borderH = pxToHalfAng(Math.max(EDGE_MIN, Math.min(wmax, wPx)));
            } else if (look === 'plain') {
              bodyH = pxToHalfAng(Math.max(0.8, Math.min(wmax, wPx)));
              if (sel) hiH = pxToHalfAng(wPx + 4);
            } else {
              const mailW = Math.max(1.0, Math.min(wmax, wPx));
              bodyH = pxToHalfAng(mailW);
              borderH = pxToHalfAng(mailW + Math.max(1.1, mailW * 0.34));
              if (sel) hiH = pxToHalfAng(wPx + Math.max(4, wPx * 0.9));
            }
            items.push({ look, base, open, copyCenters, borderH, bodyH, hiH, col: itCol, edgeCol: itEdgeCol, flipCol: itFlipCol, flipEdgeCol: itFlipEdgeCol, hasFlip });
          }
        }
        const anyFlip = items.some((it) => it.hasFlip);
        if (items.length) collarTiersPre.push({ f, at, sel, anyFlip, outlineOnly: !!got.outlineOnly, items });
      }
    }
    const hiStroke = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
    return { dark, ground, edge, ink, colors, hiStroke, weaveBandsPre, kagomePatchesPre, collarTiersPre };
  }

  function buildZoomMeshFromLayers(o, layers) {
    const { ground, edge, colors, hiStroke, weaveBandsPre, kagomePatchesPre, collarTiersPre } = layers;
    const zArr = [];
    const groundCol4 = parseColorLin4(ground, 1);
    const hiCol4 = parseColorLin4(hiStroke, 1);
    if (weaveBandsPre.length) {
      for (let i = 0; i < weaveBandsPre.length; i++) {
        const wb = weaveBandsPre[i];
        const m = loadRibbonWorld(wb.base, null);
        if (wb.haloH > 0) emitLoadedRibbonTris(zArr, m, true, wb.haloH, groundCol4, false);
        emitLoadedRibbonTris(zArr, m, true, wb.edgeH, parseColorLin4(wb.edgeColor, 1), false);
        emitLoadedRibbonTris(zArr, m, true, wb.bodyH, parseColorLin4(wb.color, 1), false);
      }
      for (let i = 0; i < kagomePatchesPre.length; i++) {
        const kp = kagomePatchesPre[i];
        emitLoadedRibbonTris(zArr, loadRibbonWorld(kp.bH, null), false, kp.haloH, groundCol4, false);
        emitLoadedRibbonTris(zArr, loadRibbonWorld(kp.bE, null), false, kp.edgeH, parseColorLin4(kp.edgeColor, 1), false);
        emitLoadedRibbonTris(zArr, loadRibbonWorld(kp.bB, null), false, kp.bodyH, parseColorLin4(kp.color, 1), false);
      }
    }
    const emitCommasMesh = () => {
      if (o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
        const colCache = new Map();
        const getCol4 = (str) => {
          let c = colCache.get(str);
          if (!c) { c = parseColorLin4(str, 1); colCache.set(str, c); }
          return c;
        };
        for (const p of o.sphereCommas.polys) {
          const own = colors[p.colorIdx % Math.max(1, colors.length)] || '#0072B2';
          const col = p.edge ? mixHex(own, edge, 0.62) : own;
          const smoothPts = subdivideSphereQuadratic(p.pts, 5);
          emitSpherePolyTris(zArr, smoothPts, null, getCol4(col));
        }
      }
    };
    const emitCollarsMesh = () => {
      for (let ti = 0; ti < collarTiersPre.length; ti++) {
        const tier = collarTiersPre[ti];
        const { at, sel, anyFlip, items } = tier;
        const detFlip = anyFlip ? at.map((c) => !!(c.T && det3(c.T) < 0)) : null;
        if (sel) {
          for (let ii = 0; ii < items.length; ii++) {
            const it = items[ii];
            if (!(it.hiH > 0)) continue;
            for (let ci = 0; ci < at.length; ci++) {
              emitLoadedRibbonTris(zArr, loadRibbonWorld(it.base, at[ci].T), !it.open, it.hiH, hiCol4, it.open);
            }
          }
        }
        for (let pass = 0; pass < 2; pass++) {
          for (let ii = 0; ii < items.length; ii++) {
            const it = items[ii];
            if (pass === 0 ? it.look !== 'fill' : it.look === 'fill') continue;
            const col4 = parseColorLin4(it.col, 1);
            const edgeCol4 = parseColorLin4(it.edgeCol, 1);
            const flipCol4 = it.hasFlip ? parseColorLin4(it.flipCol, 1) : col4;
            const flipEdgeCol4 = it.hasFlip ? parseColorLin4(it.flipEdgeCol, 1) : edgeCol4;
            if (it.look === 'fill') {
              for (let ci = 0; ci < at.length; ci++) {
                const flipped = it.hasFlip && !!(detFlip && detFlip[ci]);
                emitSpherePolyTris(zArr, it.poly, at[ci].T, flipped ? flipCol4 : col4);
              }
            } else if (it.look === 'edge') {
              for (let ci = 0; ci < at.length; ci++) {
                const flipped = it.hasFlip && !!(detFlip && detFlip[ci]);
                emitLoadedRibbonTris(zArr, loadRibbonWorld(it.base, at[ci].T), !it.open, it.borderH, flipped ? flipEdgeCol4 : edgeCol4, it.open);
              }
            } else if (it.look === 'plain') {
              for (let ci = 0; ci < at.length; ci++) {
                emitLoadedRibbonTris(zArr, loadRibbonWorld(it.base, at[ci].T), !it.open, it.bodyH, col4, it.open);
              }
            } else {
              for (let ci = 0; ci < at.length; ci++) {
                const m = loadRibbonWorld(it.base, at[ci].T);
                emitLoadedRibbonTris(zArr, m, !it.open, it.borderH, edgeCol4, it.open);
                emitLoadedRibbonTris(zArr, m, !it.open, it.bodyH, col4, it.open);
              }
            }
          }
        }
      }
    };
    const sphereOutlineFirst = collarTiersPre.some((t) => t.outlineOnly);
    if (sphereOutlineFirst) { emitCollarsMesh(); emitCommasMesh(); }
    else { emitCommasMesh(); emitCollarsMesh(); }

    const zoomVbo = zArr.length > 0 ? createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(zArr), gl.STATIC_DRAW) : null;
    return {
      zoomVbo,
      zoomVertCount: zArr.length / 7,
      groundLin: groundCol4,
      groundSrgb: parseHexRgb(ground),
    };
  }

  function ensureEntryZoomMesh(entry) {
    if (!entry || entry.zoomVbo || !entry.meshArgs) return;
    const { o, canonScene, rRef } = entry.meshArgs;
    const layers = precomputeSphereLayers(o, canonScene, rRef);
    const meta = buildZoomMeshFromLayers(o, layers);
    entry.zoomVbo = meta.zoomVbo;
    entry.zoomVertCount = meta.zoomVertCount;
    entry.groundLin = meta.groundLin;
    entry.groundSrgb = meta.groundSrgb;
    entry.meshArgs = null;
  }

  /**
   * Bake the canonical (model-space, view = I3) spherical orbifold scene onto all 6 cubemap faces.
   * Precomputes canonical S^2 geometry ONCE outside the 6-face loop, and caches bare faces so
   * marked textures composite only marks without re-tessellating the base pattern.
   */
  function bakeCubemap(targetTex, o, canonScene, faceSize, RpxRef, marksInTex = false, buildMesh = !marksInTex) {
    const S = faceSize;
    const isFluid = !!o.fluidMarks;
    const dark = !!o.dark;
    const ground = o.ground || (dark ? '#172220' : '#f4fbf9');
    const edge = o.edge || (dark ? '#070b0b' : '#ffffff');
    const ink = o.ink || (dark ? '#eef7f4' : '#0f1c19');
    const marksOff = o.marks === false;
    const colors = o.colors || [];
    const rRef = Math.max(80, RpxRef || 220);
    const pxToHalfAng = (wPx) => Math.max(0.0012, (0.5 * wPx) / rRef);
    const bareKey = isFluid ? '' : buildBakeKey(o, canonScene, S, RpxRef, false);
    const reuseBare = !!(!isFluid && marksInTex && lastBareKey === bareKey && bareSize === S && bareCanvases);
    let layers = null;
    if (!isFluid && !reuseBare) {
      layers = precomputeSphereLayers(o, canonScene, rRef);
    }
    const { weaveBandsPre, kagomePatchesPre, collarTiersPre, hiStroke } = layers || { weaveBandsPre: null, kagomePatchesPre: null, collarTiersPre: null, hiStroke: '' };
    if (isFluid) {
      ensureFluidFaceCanvas(S);
    } else if (reuseBare) {
      ensureFaceCanvas(S);
    } else if (!marksInTex) {
      ensureBareCanvases(S);
    } else {
      ensureFaceCanvas(S);
    }

    // When sphere motion blur is active (marksInTex === true), bake dashed mirrors, glides, and
    // cone/corner marks into the cubemap so SO(3) / chart motion blur treats the entire spherical
    // pattern uniformly in linear light without leaving sharp unblurred overlays on #c2. At rest
    // (marksInTex === false), disc.js draws native-DPR marks crisply on #c2.
    const mirrorRibbonsPre = [];
    const glideRibbonsPre = [];
    const coneMarksPre = [];
    const mInkCol = o.mirrorInk || mirrorInk(dark, isFluid);
    const gInkCol = isFluid
      ? (dark ? 'rgba(232,200,140,0.46)' : 'rgba(120,76,40,0.42)')
      : (dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)');
    const dashHalf = pxToHalfAng(isFluid ? 1.15 : 1.35);
    const coneAlpha = isFluid ? 0.78 : MARK_FADE;
    const markAngRad = markRadius(rRef * 0.72, MARK_UNIT) / rRef;
    if (marksInTex && !marksOff && canonScene) {
      const markScene = (o.omitGen && o.omitGen.omit)
        ? filterMarksForOmit(o.omitGen.omit, null, { cones: canonScene.cones, segs: canonScene.segs, glides: canonScene.glides, mirrors: canonScene.mirrors })
        : canonScene;
      if (markScene.mirrors && markScene.mirrors.length) {
        const mSpec = sphereDashSpec(rRef, 'mirror');
        for (let i = 0; i < markScene.mirrors.length; i++) {
          const arcs = buildCircleDashArcs(markScene.mirrors[i], mSpec);
          for (let j = 0; j < arcs.length; j++) {
            const rb = buildBaseRibbon(arcs[j], false);
            if (rb) mirrorRibbonsPre.push(rb);
          }
        }
      } else if (markScene.segs && markScene.segs.length) {
        const dashA = 6 / rRef, gapA = 4 / rRef;
        for (let i = 0; i < markScene.segs.length; i++) {
          const seg = markScene.segs[i];
          if (!Array.isArray(seg) || seg.length < 2) continue;
          const parts = buildDashedRibbons(seg, dashA, gapA, false);
          for (let j = 0; j < parts.length; j++) mirrorRibbonsPre.push(parts[j]);
        }
      }
      if (markScene.glides && markScene.glides.length) {
        const gSpec = sphereDashSpec(rRef, 'glide');
        for (let i = 0; i < markScene.glides.length; i++) {
          const arcs = buildCircleDashArcs(markScene.glides[i], gSpec);
          for (let j = 0; j < arcs.length; j++) {
            const rb = buildBaseRibbon(arcs[j], false);
            if (rb) glideRibbonsPre.push(rb);
          }
        }
      }
      if (markScene.cones && markScene.cones.length) {
        const ordsS = o.orders || null;
        for (let i = 0; i < markScene.cones.length; i++) {
          const c = markScene.cones[i];
          if (!c || !c.p) continue;
          const ord = ordsS ? ordsS[c.f] : (c.order || 0);
          coneMarksPre.push({ c, ord });
        }
      }
    }

    const targets = [
      gl.TEXTURE_CUBE_MAP_POSITIVE_X,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
      gl.TEXTURE_CUBE_MAP_POSITIVE_Y,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
      gl.TEXTURE_CUBE_MAP_POSITIVE_Z,
      gl.TEXTURE_CUBE_MAP_NEGATIVE_Z,
    ];

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, targetTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, isFluid);

    for (let fi = 0; fi < 6; fi++) {
      const face = CUBE_FACES[fi];
      const dstCanvas = isFluid ? fluidFaceCanvas : ((!marksInTex && !reuseBare) ? bareCanvases[fi] : faceCanvas);
      const ctx = isFluid ? fluidFaceCtx : ((!marksInTex && !reuseBare) ? bareCtxs[fi] : faceCtx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      if (isFluid) {
        ctx.clearRect(0, 0, S, S);
      } else if (reuseBare) {
        ctx.drawImage(bareCanvases[fi], 0, 0);
      } else {
        ctx.fillStyle = ground;
        ctx.fillRect(0, 0, S, S);

        // 1. Spherical weave / Kagome bands
        if (weaveBandsPre.length) {
          for (let i = 0; i < weaveBandsPre.length; i++) {
            const wb = weaveBandsPre[i];
            const b = wb.base;
            if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, wb.haloH || wb.edgeH, face)) continue;
            const m = loadRibbonWorld(b, null);
            if (wb.haloH > 0) {
              const pH = new Path2D();
              if (traceLoadedRibbon(pH, m, true, wb.haloH, face, S, false)) {
                ctx.fillStyle = ground; ctx.fill(pH);
              }
            }
            const pE = new Path2D();
            if (traceLoadedRibbon(pE, m, true, wb.edgeH, face, S, false)) {
              ctx.fillStyle = wb.edgeColor; ctx.fill(pE);
            }
            const pB = new Path2D();
            if (traceLoadedRibbon(pB, m, true, wb.bodyH, face, S, false)) {
              ctx.fillStyle = wb.color; ctx.fill(pB);
            }
          }
          for (let i = 0; i < kagomePatchesPre.length; i++) {
            const kp = kagomePatchesPre[i];
            if (dot3(kp.q, face.F) < 0.25) continue;
            const pH = new Path2D();
            if (!traceLoadedRibbon(pH, loadRibbonWorld(kp.bH, null), false, kp.haloH, face, S, false)) continue;
            const pE = new Path2D(), pB = new Path2D();
            traceLoadedRibbon(pE, loadRibbonWorld(kp.bE, null), false, kp.edgeH, face, S, false);
            traceLoadedRibbon(pB, loadRibbonWorld(kp.bB, null), false, kp.bodyH, face, S, false);
            ctx.fillStyle = ground; ctx.fill(pH);
            ctx.fillStyle = kp.edgeColor; ctx.fill(pE);
            ctx.fillStyle = kp.color; ctx.fill(pB);
          }
        }

        // 2 & 3. Spherical commas and collars (outline-only collars paint underneath commas)
        const paintSphereCommasGL = () => {
          if (o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
            const byCol = new Map();
            for (const p of o.sphereCommas.polys) {
              if (dot3(p.center, face.F) < 0.15) continue;
              const own = colors[p.colorIdx % Math.max(1, colors.length)] || '#0072B2', col = p.edge ? mixHex(own, edge, 0.62) : own;   // (edge: a figure's dark edge, painted first: sphere.js, commasSphere)
              let path = byCol.get(col);
              if (!path) byCol.set(col, (path = new Path2D()));
              traceFacePoly(path, p.pts, null, face, S, true);
            }
            for (const [col, path] of byCol) {
              ctx.fillStyle = col;
              ctx.fill(path);
            }
          }
        };

        const paintSphereCollarsGL = () => {
          for (let ti = 0; ti < collarTiersPre.length; ti++) {
            const tier = collarTiersPre[ti];
            const { at, sel, anyFlip, items } = tier;
            const detFlip = anyFlip ? at.map((c) => !!(c.T && det3(c.T) < 0)) : null;

            if (sel) {
              const hiP = new Path2D();
              let hasHi = false;
              for (let ii = 0; ii < items.length; ii++) {
                const it = items[ii];
                if (!(it.hiH > 0)) continue;
                const b = it.base;
                for (let ci = 0; ci < at.length; ci++) {
                  const cc = it.copyCenters[ci];
                  if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.hiH, face)) continue;
                  const m = loadRibbonWorld(b, at[ci].T);
                  if (traceLoadedRibbon(hiP, m, !it.open, it.hiH, face, S, it.open)) hasHi = true;
                }
              }
              if (hasHi) { ctx.fillStyle = hiStroke; ctx.fill(hiP); }
            }

            for (let pass = 0; pass < 2; pass++) {
              for (let ii = 0; ii < items.length; ii++) {
                const it = items[ii];
                if (pass === 0 ? it.look !== 'fill' : it.look === 'fill') continue;
                if (it.look === 'fill') {
                  const fillP = new Path2D(), fillFlipP = it.hasFlip ? new Path2D() : null;
                  let hasF = false, hasFF = false;
                  for (let ci = 0; ci < at.length; ci++) {
                    const cc = it.copyCenters[ci];
                    if (!capHitsFace(cc[0], cc[1], cc[2], it.bAng, 0.02, face)) continue;
                    const flipped = it.hasFlip && !!(detFlip && detFlip[ci]);
                    if (traceFacePoly(flipped ? fillFlipP : fillP, it.poly, at[ci].T, face, S, false)) {
                      if (flipped) hasFF = true; else hasF = true;
                    }
                  }
                  if (hasF) { ctx.fillStyle = it.col; ctx.fill(fillP); }
                  if (hasFF) { ctx.fillStyle = it.flipCol; ctx.fill(fillFlipP); }
                } else if (it.look === 'edge') {
                  const edgeP = new Path2D(), edgeFlipP = it.hasFlip ? new Path2D() : null;
                  let hasE = false, hasEF = false;
                  const b = it.base;
                  for (let ci = 0; ci < at.length; ci++) {
                    const cc = it.copyCenters[ci];
                    if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.borderH, face)) continue;
                    const m = loadRibbonWorld(b, at[ci].T);
                    const flipped = it.hasFlip && !!(detFlip && detFlip[ci]);
                    if (traceLoadedRibbon(flipped ? edgeFlipP : edgeP, m, !it.open, it.borderH, face, S, it.open)) {
                      if (flipped) hasEF = true; else hasE = true;
                    }
                  }
                  if (hasE) { ctx.fillStyle = it.edgeCol; ctx.fill(edgeP); }
                  if (hasEF) { ctx.fillStyle = it.flipEdgeCol; ctx.fill(edgeFlipP); }
                } else if (it.look === 'plain') {
                  const plainP = new Path2D();
                  let hasPl = false;
                  const b = it.base;
                  for (let ci = 0; ci < at.length; ci++) {
                    const cc = it.copyCenters[ci];
                    if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.bodyH, face)) continue;
                    const m = loadRibbonWorld(b, at[ci].T);
                    if (traceLoadedRibbon(plainP, m, !it.open, it.bodyH, face, S, it.open)) hasPl = true;
                  }
                  if (hasPl) { ctx.fillStyle = it.col; ctx.fill(plainP); }
                } else {
                  // Mail: load transformed ribbon ONCE per visible copy and trace BOTH border + body!
                  const borderP = new Path2D(), bodyP = new Path2D();
                  let hasM = false;
                  const b = it.base;
                  for (let ci = 0; ci < at.length; ci++) {
                    const cc = it.copyCenters[ci];
                    if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.borderH, face)) continue;
                    const m = loadRibbonWorld(b, at[ci].T);
                    if (traceLoadedRibbon(borderP, m, !it.open, it.borderH, face, S, it.open)) {
                      traceLoadedRibbon(bodyP, m, !it.open, it.bodyH, face, S, it.open);
                      hasM = true;
                    }
                  }
                  if (hasM) {
                    ctx.fillStyle = it.edgeCol; ctx.fill(borderP);
                    ctx.fillStyle = it.col; ctx.fill(bodyP);
                  }
                }
              }
            }
          }
        };

        const sphereOutlineFirst = collarTiersPre.some((t) => t.outlineOnly);
        if (sphereOutlineFirst) { paintSphereCollarsGL(); paintSphereCommasGL(); }
        else { paintSphereCommasGL(); paintSphereCollarsGL(); }
      }

      // 4. Spherical dashed mirrors, antipodal glides, and cone/corner marks (only when motion blur is active)
      if (mirrorRibbonsPre.length) {
        const mP = new Path2D();
        let hasMP = false;
        for (let i = 0; i < mirrorRibbonsPre.length; i++) {
          const b = mirrorRibbonsPre[i];
          if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, dashHalf, face)) continue;
          if (traceLoadedRibbon(mP, loadRibbonWorld(b, null), false, dashHalf, face, S, false)) hasMP = true;
        }
        if (hasMP) { ctx.fillStyle = mInkCol; ctx.fill(mP); }
      }
      if (glideRibbonsPre.length) {
        const gP = new Path2D();
        let hasGP = false;
        for (let i = 0; i < glideRibbonsPre.length; i++) {
          const b = glideRibbonsPre[i];
          if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, dashHalf, face)) continue;
          if (traceLoadedRibbon(gP, loadRibbonWorld(b, null), false, dashHalf, face, S, false)) hasGP = true;
        }
        if (hasGP) { ctx.fillStyle = gInkCol; ctx.fill(gP); }
      }
      if (coneMarksPre.length) {
        for (let i = 0; i < coneMarksPre.length; i++) {
          const cm = coneMarksPre[i];
          drawFaceMark(ctx, cm.c, cm.ord, markAngRad, ink, ground, face, S, coneAlpha, isFluid ? colors : null);
        }
      }

      gl.texImage2D(targets[fi], 0, isFluid ? gl.RGBA8 : gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, dstCanvas);
    }

    if (isFluid) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (!isFluid && !marksInTex && !reuseBare) lastBareKey = bareKey;
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);

    if (buildMesh && !marksInTex && layers) {
      return buildZoomMeshFromLayers(o, layers);
    }
    return {
      zoomVbo: null,
      zoomVertCount: 0,
      groundLin: parseColorLin4(ground, 1),
      groundSrgb: parseHexRgb(ground),
    };
  }

  function buildBakeKey(o, canonScene, faceSize, rBucket, marksInTex) {
    const selStr = o.sel && o.sel.cones && o.sel.cones.size ? [...o.sel.cones].sort((a, b) => a - b).join(',') : '';
    const colStr = Array.isArray(o.colors) ? o.colors.join(',') : '';
    const collarSig = o.collar ? o.collar.map((c) => {
      if (!c) return '0';
      const fSig = c.flipColor ? `:${c.flipColor}` : '';
      if (c.strands) {
        const sc = Array.prototype.some.call(c, (s) => s && (s.color || s.flipColor))
          ? `:${Array.prototype.map.call(c, (s) => (s ? `${s.color || ''}/${s.flipColor || ''}` : '')).join(',')}`
          : '';
        return `s${c.length}:${c[0] && c[0].look || ''}:${c[0] && c[0].rib ? c[0].rib.toFixed(4) : ''}${fSig}${sc}`;
      }
      return `p${c.length}:${c.look || ''}:${c.rib ? c.rib.toFixed(4) : ''}${fSig}`;
    }).join('|') : '';
    const weaveKey = o.sphereWeave ? `w${o.sphereWeave.bands ? o.sphereWeave.bands.length : 0}:${o.woven ? 1 : 0}` : '';
    const commaKey = o.sphereCommas ? `c${o.sphereCommas.count || 0}:${o.sphereCommas.size ? o.sphereCommas.size.toFixed(4) : ''}:${o.sphereCommas.key || ''}` : '';
    const marksKey = marksInTex ? `${o.fluidMarks ? 'f1' : 'm1'}:${o.mirrorInk || ''}:${Array.isArray(o.orders) ? o.orders.join(',') : ''}:${o.omitGen && o.omitGen.omit ? o.omitGen.omit.key : ''}` : 'm0';
    return [
      canonScene ? canonScene.key : '',
      faceSize,
      rBucket,
      o.dark ? 1 : 0,
      o.ground || '',
      o.edge || '',
      o.ink || '',
      o.ribbon ? o.ribbon.toFixed(4) : '',
      selStr,
      colStr,
      collarSig,
      weaveKey,
      commaKey,
      marksKey,
    ].join('#');
  }

  function resolveCubeTarget(o, canonScene, W, H, dpr, Rpx, RpxBase, sphereChart, peircePan, zoom, lowTier, isPhone, marksInTex, fitW = 0) {
    const G = sphereChartGeom(sphereChart, W, H, peircePan, zoom, fitW || W);
    const refBase = RpxBase > 0 ? RpxBase : G.RpxBase;
    // (by the ball's size at zoom 1 where the view is zoomed out: by its size on the screen alone, a zoom out painted
    // the six faces again, smaller, in the middle of the gesture, 30 ms of it, and again at the stop for the marks)
    const wantFace = isPhone ? 512 : ((2 * Math.max(Rpx, refBase) * dpr > 960) ? 1536 : 1024);
    const faceSize = Math.max(512, Math.min(maxTexSize, wantFace));
    const rBucket = Math.max(80, Math.round(refBase / 24) * 24);
    const key = buildBakeKey(o, canonScene, faceSize, rBucket, marksInTex);
    const maxCache = isPhone ? 3 : 6;
    return { G, faceSize, rBucket, key, maxCache };
  }

  function render({
    o, canonScene, viewS, W, H, fitW = 0, dpr, cx, cy, Rpx, RpxBase = 0,
    sphereChart = 'globe', peircePan = null, zoom = 1,
    motion = null, lowTier = false, isPhone = false,
  }) {
    if (!shadersReady || disposed || !restP) return null;
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    const fw = fitW || (RpxBase > 0 ? RpxBase / 0.47 : (Rpx > 0 && zoom > 0 ? (Rpx / zoom) / 0.47 : W));
    const G = sphereChartGeom(sphereChart, W, H, peircePan, zoom, fw);
    const chartId = G.chartId;
    const hasMotion = !!(motion && motion.kind === 'S' && (motion.omega || motion.peirceVel) && motion.open > 0);
    const omega = hasMotion && motion.omega ? motion.omega : null;
    const peirceVel = hasMotion && motion.peirceVel ? motion.peirceVel : null;
    // The exposure is the step itself: from the pose of the frame before to this one, and no longer (motion.step, the
    // seconds omega and peirceVel were taken over, so omega * step is that turn exactly). The pane's own rule
    // (exposureSpan, chain-gl-geom.js): a shutter set to less than a frame is shorter than the step, and a motion
    // that names no step keeps the half of `open` it had.
    const tentT = hasMotion ? exposureSpan(motion) : 0;
    const globeTravelPx = (chartId === 0 && omega) ? omega.radPerSec * tentT * Rpx : 0;
    const chartTravel = chartId !== 0
      ? ((omega ? omega.radPerSec * tentT * (G.originScale || 0.5 * Rpx) : 0) + ((chartId === 2 && peirceVel) ? Math.hypot(peirceVel[0], peirceVel[1]) * tentT * G.S : 0))
      : 0;
    const blurTravel = chartId === 0 ? globeTravelPx : chartTravel;
    // The soft end of a fast frame's exposure (exposure.js): as long as the rule asks at this step and this shutter
    // setting, and never longer than the step of the frame drawn before really was. After rest there is none: the
    // way before the step is a way the picture did not come. (A frame drawn over 60 ms after the last counts as
    // after rest: the globe is not drawn while it stands.)
    const shutterFrames = hasMotion ? (motion.shutter >= 0 ? motion.shutter : motion.open / (motion.frameT > 0 ? motion.frameT : 1 / 60)) : 0;
    const nowMs = typeof performance !== 'undefined' && performance.now ? performance.now() : 0;
    const prevTravelPx = nowMs - lastTravelAt <= 60 ? lastTravelPx : 0;
    const softWant = hasMotion ? softEnd(blurTravel, shutterFrames, prevTravelPx, Math.min(W, H)) : 0;
    lastTravelPx = hasMotion ? blurTravel : 0;
    lastTravelAt = nowMs;
    const globePlan = (chartId === 0 && hasMotion && omega) ? chooseSphereBlurPlan(globeTravelPx, { lowTier, soft: softWant, phone: isPhone }) : { passes: 0, n1: 0, n2: 0, effective: 1, soft: 0, steps: 1 };
    const fluidMarks = !!(o && o.fluidMarks);
    const wantChartBlur = chartId !== 0 && hasMotion && chartTravel >= 0.75;
    const blurActiveNow = chartId === 0 ? globePlan.passes === 2 : wantChartBlur;
    if (fluidMarks && !blurActiveNow) return null;
    const blurRamp = blurActiveNow
      ? (blurTravel >= 2.5 ? 1 : (() => { const r = Math.min(1, Math.max(0, (blurTravel - 0.75) / 1.75)); return r * r * (3 - 2 * r); })())
      : 0;
    const effTentT = tentT * blurRamp;
    // the exposure's soft end and its whole length in time: what the shutter reads back over
    const softNow = blurActiveNow ? (chartId === 0 ? globePlan.soft : softWant) : 0;
    const reachT = effTentT * (1 + softNow);
    const cyUp = H - cy;
    const viewT = transpose3(viewS);
    toColMajor3(viewT, viewTMat);

    // Determine whether hardware gnomonic zoom patch (zoomTex) engages to keep deep zoom <= 1.0 ppt
    let pCenterSc;
    let localScaleCss = Rpx;
    let tanCorner = 99;
    const shutterPadAng = blurActiveNow && omega ? Math.min(0.42, 0.70 * omega.radPerSec * reachT) : 0;
    if (chartId === 0) {
      const qx0 = Math.max(-0.985, -cx / Math.max(1, Rpx));
      const qx1 = Math.min(0.985, (W - cx) / Math.max(1, Rpx));
      const qy0 = Math.max(-0.985, -cyUp / Math.max(1, Rpx));
      const qy1 = Math.min(0.985, (H - cyUp) / Math.max(1, Rpx));
      const qCx = Math.max(-0.82, Math.min(0.82, 0.5 * (qx0 + qx1)));
      const qCy = Math.max(-0.82, Math.min(0.82, 0.5 * (qy0 + qy1)));
      pCenterSc = [qCx, qCy, Math.sqrt(Math.max(0.04, 1 - qCx * qCx - qCy * qCy))];
      localScaleCss = Rpx;
      const rCorner = Math.hypot(Math.max(Math.abs(qx0), Math.abs(qx1)), Math.max(Math.abs(qy0), Math.abs(qy1)));
      if (rCorner < 0.94) {
        let minDot = 1;
        for (const cxQ of [qx0, qx1]) {
          for (const cyQ of [qy0, qy1]) {
            const czQ = Math.sqrt(Math.max(0.01, 1 - cxQ * cxQ - cyQ * cyQ));
            const d = cxQ * pCenterSc[0] + cyQ * pCenterSc[1] + czQ * pCenterSc[2];
            if (d < minDot) minDot = d;
          }
        }
        const angCorner = Math.acos(Math.max(-1, Math.min(1, minDot))) + shutterPadAng;
        if (angCorner < 0.92) tanCorner = Math.tan(angCorner);
      }
    } else if (chartId === 1) {
      const uC = (0.5 * W - cx) / Math.max(1, G.S), vC = (0.5 * H - cyUp) / Math.max(1, G.S);
      const r2 = uC * uC + vC * vC;
      pCenterSc = [2 * uC / (1 + r2), 2 * vC / (1 + r2), (1 - r2) / (1 + r2)];
      localScaleCss = 0.5 * G.S * (1 + r2);
      const uHalf = (0.5 * Math.hypot(W, H)) / Math.max(1, G.S);
      const angCorner = 2 * Math.atan(uHalf) + shutterPadAng;
      if (angCorner < 0.90) tanCorner = Math.tan(angCorner);
    } else if (chartId === 3) {
      let uC = (0.5 * W - cx) / Math.max(1, Rpx), vC = (0.5 * H - cyUp) / Math.max(1, Rpx);
      let r2 = uC * uC + vC * vC;
      if (r2 > 0.99) { const k = Math.sqrt(0.99 / r2); uC *= k; vC *= k; r2 = 0.99; }
      pCenterSc = [2 * uC / (1 + r2), 2 * vC / (1 + r2), (1 - r2) / (1 + r2)];
      localScaleCss = 0.5 * Rpx;
      const uHalf = (0.5 * Math.hypot(W, H)) / Math.max(1, Rpx);
      const angCorner = 2 * Math.atan(uHalf) + shutterPadAng;
      if (angCorner < 0.90) tanCorner = Math.tan(angCorner);
    } else if (chartId === 4) {
      let uC = (0.5 * W - cx) / Math.max(1, Rpx), vC = (0.5 * H - cyUp) / Math.max(1, Rpx);
      let r2 = uC * uC + vC * vC;
      if (r2 > 0.99) { const k = Math.sqrt(0.99 / r2); uC *= k; vC *= k; r2 = 0.99; }
      const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
      pCenterSc = [s * uC, s * vC, 1 - 2 * r2];
      localScaleCss = 0.5 * Rpx;
      const uHalf = (0.5 * Math.hypot(W, H)) / Math.max(1, Rpx);
      if (uHalf < 1) {
        const angCorner = 2 * Math.asin(Math.min(1, uHalf * Math.SQRT1_2)) + shutterPadAng;
        if (angCorner < 0.90) tanCorner = Math.tan(angCorner);
      }
    } else {
      const uC = (0.5 * W - cx) / Math.max(1, G.S) - G.ox;
      const vC = (0.5 * H - cyUp) / Math.max(1, G.S) - G.oy;
      pCenterSc = peirceToS2(uC, vC);
      localScaleCss = G.S * peirceConformalScale(pCenterSc, 1e-2);
      const panPad = blurActiveNow && peirceVel ? Math.hypot(peirceVel[0], peirceVel[1]) * reachT : 0;
      const angCorner = ((0.5 * Math.hypot(W, H)) / Math.max(10, localScaleCss)) + shutterPadAng + panPad;
      if (angCorner < 0.88) tanCorner = Math.tan(angCorner);
    }

    const { faceSize, rBucket, key: m0Key, maxCache } = resolveCubeTarget(
      o, canonScene, W, H, dpr, Rpx, RpxBase, sphereChart, peircePan, zoom, lowTier, isPhone, false, fw,
    );
    const pxDiam = 2 * (chartId === 0 ? Rpx : localScaleCss) * dpr;
    const wantZoomSize = (lowTier || isPhone) ? Math.min(1536, maxTexSize) : Math.min(2560, maxTexSize);
    const wantZoomPatch = !fluidMarks && !!(chartId === 0 && zoomPatchP && pxDiam > 1.05 * faceSize && tanCorner < 1.15);

    // At deep zoom where zoomTex covers the full viewport, render motion-blurred marks directly into
    // zoomTex at exact screen-matched angular scale instead of baking bloated z=1 cubemap marks!
    // A gesture can beat the idle warmup or interrupt it on a change of
    // chart. A cached bare sphere then left a separate sharp layer over
    // every moving frame. Use the marked texture from the first exposure.
    const marksInTex = o.marks !== false && blurActiveNow;
    // (what the next turn of this view will want its marks' triangles for: warmMarks, at rest)
    const zMarkBucket = Math.max(1, Math.round(zoom * 2) / 2);
    patchMarksR = wantZoomPatch && o.marks !== false ? (RpxBase > 0 ? RpxBase : G.RpxBase) * zMarkBucket : 0;
    patchMarksBucket = zMarkBucket;
    const key = marksInTex && !wantZoomPatch
      ? buildBakeKey(o, canonScene, faceSize, rBucket, true) : m0Key;
    const acq = acquireCubeTex(key, faceSize, maxCache);
    const cubeTex = acq.tex;
    const cubeEntry = acq.entry;
    const isBareKey = !fluidMarks && key === m0Key;
    if (!acq.hit) {
      const meshMeta = bakeCubemap(cubeTex, o, canonScene, faceSize, rBucket, !isBareKey, wantZoomPatch && isBareKey);
      if (meshMeta && cubeEntry) {
        cubeEntry.zoomVbo = meshMeta.zoomVbo;
        cubeEntry.zoomVertCount = meshMeta.zoomVertCount;
        cubeEntry.groundLin = meshMeta.groundLin;
        cubeEntry.groundSrgb = meshMeta.groundSrgb;
        cubeEntry.meshArgs = (isBareKey && !wantZoomPatch) ? { o, canonScene, rRef: rBucket } : null;
      }
    }
    // If m1 cubemap entry did not exist or had no zoomVbo, share zoomVbo from m0 entry if present
    let meshEntry = cubeEntry;
    if (wantZoomPatch && (!meshEntry || !meshEntry.zoomVbo)) {
      const m0Hit = cubeCache.get(m0Key);
      if (m0Hit) {
        if (!m0Hit.zoomVbo && m0Hit.meshArgs) ensureEntryZoomMesh(m0Hit);
        if (m0Hit.zoomVbo) meshEntry = m0Hit;
      } else if (meshEntry && !meshEntry.zoomVbo && meshEntry.meshArgs) {
        ensureEntryZoomMesh(meshEntry);
      }
    }

    zoomActiveNow = false;
    if (wantZoomPatch && meshEntry && meshEntry.zoomVbo && meshEntry.zoomVertCount > 0) {
      const Fnow = norm3(apply3(viewT, pCenterSc));
      const angShift = zoomValid ? Math.acos(Math.max(-1, Math.min(1, dot3(Fnow, zoomCenterF)))) : Math.PI;
      const edgeReach = Math.tan(Math.min(1.42, Math.atan(tanCorner) + angShift));
      const padFactor = (hasMotion || (zoomValid && angShift > 1e-3)) ? 1.12 : 1.06;
      const maxTanForSharp = Math.max(tanCorner * padFactor, (0.94 * wantZoomSize) / Math.max(1, pxDiam));
      const targetTan = Math.min(1.20, Math.max(0.025, Math.min(maxTanForSharp, tanCorner * 1.28)));
      const wantZoomMarks = marksInTex && o.marks !== false;
      const wantOmitKey = (wantZoomMarks && o.omitGen && o.omitGen.omit) ? o.omitGen.omit.key : '';
      const needsRebake = !zoomValid
        || zoomSize < Math.max(512, Math.min(Math.min(2560, maxTexSize), Math.round(wantZoomSize)))
        || zoomPatternKey !== m0Key
        || zoomOmitKey !== wantOmitKey
        || zoomMarksOn !== wantZoomMarks
        || (wantZoomMarks && zoomMarksBucket !== zMarkBucket)
        || zoomTanHalf < tanCorner * 1.02
        || zoomTanHalf > targetTan * 1.35
        || edgeReach > 0.96 * zoomTanHalf;
      if (needsRebake) {
        let rx = viewT[0], ry = viewT[3], rz = viewT[6];
        const rf = rx * Fnow[0] + ry * Fnow[1] + rz * Fnow[2];
        rx -= rf * Fnow[0]; ry -= rf * Fnow[1]; rz -= rf * Fnow[2];
        let rl = Math.hypot(rx, ry, rz);
        if (!(rl > 1e-6)) {
          const ref = Math.abs(Fnow[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
          const cr = cross3(ref, Fnow);
          rx = cr[0]; ry = cr[1]; rz = cr[2];
          rl = Math.hypot(rx, ry, rz) || 1;
        }
        const Rz = [rx / rl, ry / rl, rz / rl];
        const Dz = norm3(cross3(Fnow, Rz));
        const basisRow = [Rz[0], Rz[1], Rz[2], Dz[0], Dz[1], Dz[2], Fnow[0], Fnow[1], Fnow[2]];
        const refBase = RpxBase > 0 ? RpxBase : G.RpxBase;
        renderZoomPatch(meshEntry, wantZoomSize, basisRow, Fnow, targetTan, m0Key, wantZoomMarks, zMarkBucket, o, canonScene, refBase * zMarkBucket);
      }
      zoomActiveNow = zoomValid && !!zoomTex;
    }

    const effectiveFaceSize = zoomActiveNow
      ? Math.max(faceSize, Math.round(zoomSize / Math.max(1e-4, zoomTanHalf)))
      : faceSize;
    lastFaceSize = effectiveFaceSize;
    const effPpt = +(pxDiam / Math.max(1, effectiveFaceSize)).toFixed(3);

    const dark = !!o.dark;
    const hiTintLin = rgbToLin(parseHexRgb(dark ? '#20302d' : '#fbfefd'));
    const rimColLin = rgbToLin(parseHexRgb(dark ? '#5d6b68' : '#7d8a87'));
    const rMax = GLOBE_MAP_RMAX;
    const maxTmpSide = isPhone
      ? Math.min(1536, maxTexSize)
      : (lowTier ? Math.min(3072, maxTexSize) : Math.min(4096, maxTexSize));
    const mapWindow = (turn) => {
      const r = Math.max(1, Rpx);
      return globeMapWindow({ qx0: Math.max(-1, -cx / r), qx1: Math.min(1, (W - cx) / r), qy0: Math.max(-1, -cyUp / r), qy1: Math.min(1, (H - cyUp) / r), turn, across: Math.max(effectiveFaceSize, pxDiam), most: maxTmpSide });
    };

    // Pre-warm motion PSOs & full-capacity FBOs once on first static sphere load to eliminate
    // 50+ ms first-drag and mid-zoom buffer/pipeline stalls on Metal.
    if (!warmed || !zoomWarmed) { fluidMarksNow = false; warmMotionPipelines(maxTmpSide, wantZoomSize, cubeTex, W, H, wPx, hPx, cx, cyUp, Rpx, dpr); }
    fluidMarksNow = fluidMarks;
    const effectiveMarksInTex = marksInTex && (!wantZoomPatch || zoomActiveNow);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);

    // 3D Globe (chartId === 0): SO(3) shutter or 4x RGSSAA at rest.
    if (chartId === 0) {
      const plan = globePlan;
      // Circumscribed regular 12-gon radius: R / cos(pi/12) + 3 px AA margin
      const meshR = (Rpx + 3.0) * 1.036;
      const useMesh = meshR < 0.88 * Math.hypot(W, H) ? 1 : 0;

      const taps = directSphereTaps(globeTravelPx, dpr);
      if (plan.passes === 2 && !taps) {
        const T = effTentT;
        // (a window of the map about what the view shows, so that a deep zoom has the map's whole sharpness where the
        // screen is instead of spending it all round; as wide as the whole exposure reaches, its soft end too)
        const { x: boxX, y: boxY, half: boxHalf, side, reach } = mapWindow(omega.radPerSec * reachT);
        ensureTmpFbo(side);

        // The exposure's way: n1 * n2 moments at equal distances over exactly its length looking back, the step and
        // its soft end (sphereShutterMoments), pass 2's weighed by the exposure's shape. (Both passes over the whole
        // of T, the first centred on this pose, made a tent over [-0.5T, 1.5T] with its two ends in clusters: half a
        // step of it ahead of the picture, and bands at speed. A soft end is all behind the picture, and its
        // moments stand as close at its ends as in its middle.)
        const { tau0_1, dt1, tau0_2, dt2, w2 } = sphereShutterMoments(T, plan.n1, plan.n2, plan.soft);
        const Rstart1 = turn(0, omega, tau0_1), Rstep1 = turn(1, omega, dt1);
        const startCan1 = mulSO3(viewT, Rstart1);
        const stepCan1 = mulSO3(mulSO3(viewT, Rstep1), viewS);
        toColMajor3(startCan1, startMat);
        toColMajor3(stepCan1, stepMat);

        submitPass1(cubeTex, startMat, stepMat, plan.n1, rMax, boxX, boxY, boxHalf, reach);

        const Rstart2 = turn(2, omega, tau0_2), Rstep2 = turn(3, omega, dt2);
        toColMajor3(Rstart2, pass2StartMat);
        toColMajor3(Rstep2, pass2StepMat);

        submitPass2(cubeTex, wPx, hPx, useMesh, meshR, viewTMat, pass2StartMat, pass2StepMat, plan.n2, cx, cyUp, Rpx, W, H, dpr, dark, hiTintLin, rimColLin, 0.5 / rMax, boxX, boxY, 0.5 / boxHalf, w2);
        gl.bindVertexArray(null);

        const tmpFaceEq = Math.round(side / Math.max(1e-4, boxHalf));
        const blurEffFace = Math.min(effectiveFaceSize, tmpFaceEq);
        lastFaceSize = blurEffFace;
        return {
          blurActive: true,
          blurPasses: 2,
          blurTaps: plan.n2,
          effectiveTaps: plan.effective,
          blurSteps: plan.steps,
          blurJitter: false,
          marksInTex: effectiveMarksInTex,
          faceSize,
          effectiveFaceSize: blurEffFace,
          ppt: +(pxDiam / Math.max(1, blurEffFace)).toFixed(3),
        };
      }

      // (a still globe has the texture of its next turn ready, at the size this view asks for: after a zoom, or a
      // change of the picture's size, the first frame of the turn would make it)
      if (!hasMotion) ensureTmpFbo(mapWindow(FAST_TURN).side);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(restP.prog);
      bindZoomUniforms(restP.u);
      gl.uniform1i(restP.u.uMeshMode, useMesh);
      gl.uniform1f(restP.u.uMeshR, meshR);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
      gl.uniform1i(restP.u.uCube, 0);
      gl.uniform1i(restP.u.uTaps, taps);
      if (taps) {
        const { first, stride } = directSphereRotations(viewS, viewT, omega, effTentT, taps, turn);
        for (let i = 0; i < 4; i++) toColMajor3(first[i], firstViews[i]);
        gl.uniformMatrix3fv(restP.u.uFirstCan, false, firstMats);
        gl.uniformMatrix3fv(restP.u.uStrideCan, false, toColMajor3(stride, stepMat));
      } else gl.uniformMatrix3fv(restP.u.uViewT, false, viewTMat);
      gl.uniform2f(restP.u.uCenter, cx, cyUp);
      gl.uniform1f(restP.u.uRpx, Rpx);
      gl.uniform2f(restP.u.uCssSize, W, H);
      gl.uniform2f(restP.u.uDstInv, 1 / wPx, 1 / hPx);
      gl.uniform1f(restP.u.uDpr, dpr);
      gl.uniform1f(restP.u.uDark, dark ? 1 : 0);
      gl.uniform3f(restP.u.uHiTintLin, hiTintLin[0], hiTintLin[1], hiTintLin[2]);
      gl.uniform3f(restP.u.uRimColLin, rimColLin[0], rimColLin[1], rimColLin[2]);
      gl.drawArrays(gl.TRIANGLES, 0, useMesh ? 30 : 3);
      unbindZoomTex();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindVertexArray(null);

      return {
        blurActive: taps > 0,
        blurPasses: taps ? 1 : 0,
        blurTaps: taps,
        effectiveTaps: taps || 4,
        blurJitter: false,
        marksInTex: effectiveMarksInTex,
        faceSize,
        effectiveFaceSize,
        ppt: effPpt,
      };
    }

    // Stereographic (chartId === 1), Peirce Quincuncial (chartId === 2), Projective disc (chartId === 3), & Equal-area disc (chartId === 4) — lazily compile chart shaders on first use
    const lut = chartId === 2 ? ensurePeirceLut() : null;
    if (!ensureChartProgs(cubeTex, W, H, wPx, hPx, cx, cyUp, G.S)) return null;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wPx, hPx);
    if (chartId === 3 || chartId === 4 || fluidMarks) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    let taps = 0;
    if (wantChartBlur) {
      taps = chooseChartBlurTaps(chartTravel, { lowTier, soft: softNow }).taps;
      blurTurn = (blurTurn + 1) % 64;
      const ox = omega ? omega.wx * effTentT : 0;
      const oy = omega ? omega.wy * effTentT : 0;
      const oz = omega ? omega.wz * effTentT : 0;
      const px = peirceVel ? peirceVel[0] * effTentT : 0;
      const py = peirceVel ? peirceVel[1] * effTentT : 0;
      drawChartQuad(chartBlurP, cubeTex, lut ? lut.tex : null, lut ? lut.useLut() : 0, chartId, viewTMat, cx, cyUp, G.S, G.ox, G.oy, W, H, wPx, hPx, dpr, taps, [ox, oy, oz], [px, py], blurTurn, rimColLin, softNow);
    } else {
      drawChartQuad(chartRestP, cubeTex, lut ? lut.tex : null, lut ? lut.useLut() : 0, chartId, viewTMat, cx, cyUp, G.S, G.ox, G.oy, W, H, wPx, hPx, dpr, 0, null, null, 0, rimColLin);
    }
    gl.bindVertexArray(null);
    return {
      blurActive: wantChartBlur,
      blurPasses: wantChartBlur ? 1 : 0,
      blurTaps: taps,
      effectiveTaps: wantChartBlur ? chooseChartBlurTaps(chartTravel, { lowTier, soft: softNow }).effective : 4,
      blurSteps: wantChartBlur ? 1 + softNow : 0,
      blurJitter: wantChartBlur,
      marksInTex: effectiveMarksInTex,
      faceSize,
      effectiveFaceSize,
      ppt: effPpt,
    };
  }

  function warmMarks({
    o, canonScene, W, H, dpr, Rpx, RpxBase = 0,
    sphereChart = 'globe', peircePan = null, zoom = 1,
    lowTier = false, isPhone = false,
  } = {}) {
    if (!o || !canonScene || o.marks === false) return false;
    // Also build the zoom VBO off-frame at rest so zooming past 1.05 * faceSize never triangulates mid-gesture.
    const { faceSize, rBucket, key: m0Key, maxCache } = resolveCubeTarget(
      o, canonScene, W, H, dpr, Rpx, RpxBase, sphereChart, peircePan, zoom, lowTier, isPhone, false,
    );
    const m0Hit = cubeCache.get(m0Key);
    if (m0Hit && !m0Hit.zoomVbo && m0Hit.meshArgs) ensureEntryZoomMesh(m0Hit);
    // A deep zoom has its marks from triangles of their own, cut for the zoom: up to 14 ms of work, and it stood in
    // the first frame of the turn.
    if (patchMarksR > 0) {
      const dark = !!o.dark;
      ensureMarksZoomVbo(o, canonScene, patchMarksR, patchMarksR / Math.max(1, patchMarksBucket), dark, o.ink || (dark ? '#eef7f4' : '#0f1c19'), o.ground || (dark ? '#172220' : '#f4fbf9'));
      return true;
    }
    const key = buildBakeKey(o, canonScene, faceSize, rBucket, true);
    const acq = acquireCubeTex(key, faceSize, maxCache);
    if (!acq.hit) {
      const meshMeta = bakeCubemap(acq.tex, o, canonScene, faceSize, rBucket, true, false);
      if (meshMeta && acq.entry) {
        acq.entry.zoomVbo = meshMeta.zoomVbo;
        acq.entry.zoomVertCount = meshMeta.zoomVertCount;
        acq.entry.groundLin = meshMeta.groundLin;
        acq.entry.groundSrgb = meshMeta.groundSrgb;
      }
    }
    return true;
  }

  function warmPipelines({ W = 1280, H = 900, dpr = 2, cx = 0, cy = 0, Rpx = 0, lowTier = false, isPhone = false } = {}) {
    if (!shadersReady || disposed || !restP) return false;
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    const r = Rpx > 0 ? Rpx : 0.47 * Math.min(W, H);
    const cX = cx || 0.5 * W;
    const cYUp = cy ? H - cy : 0.5 * H;
    const maxTmpSide = isPhone
      ? Math.min(1536, maxTexSize)
      : (lowTier ? Math.min(3072, maxTexSize) : Math.min(4096, maxTexSize));
    const wantZoomSize = (lowTier || isPhone) ? Math.min(1536, maxTexSize) : Math.min(2560, maxTexSize);
    const cubeTex = ensureDummyCubeTex();
    warmMotionPipelines(maxTmpSide, wantZoomSize, cubeTex, W, H, wPx, hPx, cX, cYUp, r, dpr);
    ensurePeirceLut();
    ensureChartProgs(cubeTex, W, H, wPx, hPx, cX, cYUp, 0.5 * r);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return true;
  }

  function invalidate() {
    for (const entry of cubeCache.values()) {
      deleteEntryZoomVbo(entry);
      if (entry && entry.tex) gl.deleteTexture(entry.tex);
    }
    cubeCache.clear();
    lastBareKey = '';
    zoomValid = false;
    zoomPatternKey = '';
    zoomOmitKey = '';
  }

  function dispose() {
    disposed = true;
    shadersReady = false;
    if (compileJob) { compileJob.cancel(); compileJob = null; }
    if (chartCompileJob) { chartCompileJob.cancel(); chartCompileJob = null; }
    invalidate();
    if (marksZoomVbo && typeof gl.deleteBuffer === 'function') { gl.deleteBuffer(marksZoomVbo); marksZoomVbo = null; }
    if (warmZoomVbo && typeof gl.deleteBuffer === 'function') { gl.deleteBuffer(warmZoomVbo); warmZoomVbo = null; }
    if (zoomVao && typeof gl.deleteVertexArray === 'function') { gl.deleteVertexArray(zoomVao); zoomVao = null; }
    if (zoomMsaaFbo && typeof gl.deleteFramebuffer === 'function') { gl.deleteFramebuffer(zoomMsaaFbo); zoomMsaaFbo = null; }
    if (zoomMsaaRb && typeof gl.deleteRenderbuffer === 'function') { gl.deleteRenderbuffer(zoomMsaaRb); zoomMsaaRb = null; }
    if (zoomFbo && typeof gl.deleteFramebuffer === 'function') { gl.deleteFramebuffer(zoomFbo); zoomFbo = null; }
    if (zoomTex && typeof gl.deleteTexture === 'function') { gl.deleteTexture(zoomTex); zoomTex = null; }
    if (dummyZoomTex && typeof gl.deleteTexture === 'function') gl.deleteTexture(dummyZoomTex);
    if (dummyCubeTex && typeof gl.deleteTexture === 'function') { gl.deleteTexture(dummyCubeTex); dummyCubeTex = null; }
    if (tmpFbo) gl.deleteFramebuffer(tmpFbo);
    if (tmpTex) gl.deleteTexture(tmpTex);
    if (restP && restP.prog) gl.deleteProgram(restP.prog);
    if (pass1P && pass1P.prog) gl.deleteProgram(pass1P.prog);
    if (pass2P && pass2P.prog) gl.deleteProgram(pass2P.prog);
    if (zoomPatchP && zoomPatchP.prog) gl.deleteProgram(zoomPatchP.prog);
    if (chartRestP && chartRestP.prog) gl.deleteProgram(chartRestP.prog);
    if (chartBlurP && chartBlurP.prog) gl.deleteProgram(chartBlurP.prog);
    if (peirceLut) { peirceLut.dispose(); peirceLut = null; }
  }

  return {
    render,
    warmMarks,
    warmPipelines,
    invalidate,
    dispose,
    get faceSize() { return lastFaceSize; },
  };
}
