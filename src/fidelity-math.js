// fidelity-math.js — Pure GLSL shader sources, CPU pixel/ghosting analysis, and camera motion math.

import { SCENE_FRINGE_GLSL } from './scene-fringe.js';
import { SCENE_BANDS_GLSL } from './jet-bands.js';
import { middleOf } from './disc-rim-gap.js';
import { chartGeom, projectInto, scalesAt, unproject } from './chart.js';
import { bandMaxTravelPx, discMaxTravelPx } from './chain-gl-geom.js';
import { sphereChartGeom, isSheetChart, sheetStep, projectSphereInto, unprojectSphere } from './sphere-chart.js';
import { euclidChartGeom, FLAT_BALL, projectEuclidInto, riemannTurnPx, unprojectEuclid } from './euclid-chart.js';
import { cornerFrom, onBall } from './chart-common.js';
import { isRingGeom } from './ring-chart.js';
import { wentAt } from './exposure.js';
import { apply } from './hyp.js';
import { deepStepPx } from './hyp-deep-zoom.js';
import { smooth, turnAngle } from './gl-math.js';
import { genLog, psuMaxTravel, eLog, eMaxTravelPx, eApply, eIsId } from './vendor/motion/motion-60hz.js';
import { GAP_SEEN_PX, exposureGhost, ringSpinMotion } from './ghost-model.js';
import { ghostGradeOf } from './meter-words.js';
import { UHP_ID, BAND_ID, RADIAL_ID, GLOBE_ID, STEREO_ID, PEIRCE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';
import { roundRim, asBall } from './chart-kinds.js';

export const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const DOWNSAMPLE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 o;
float lumaOf(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float tapL(vec2 uv, vec2 off) { return lumaOf(textureLod(uSrc, clamp(uv + off, 0.001, 0.999), 0.0).rgb); }
void main() {
  vec2 uv = gl_FragCoord.xy / 64.0;
  vec2 q = vec2(0.25 / 64.0);
  vec3 c = 0.25 * (
    textureLod(uSrc, clamp(uv + vec2(-q.x, -q.y), 0.001, 0.999), 0.0).rgb +
    textureLod(uSrc, clamp(uv + vec2( q.x, -q.y), 0.001, 0.999), 0.0).rgb +
    textureLod(uSrc, clamp(uv + vec2(-q.x,  q.y), 0.001, 0.999), 0.0).rgb +
    textureLod(uSrc, clamp(uv + vec2( q.x,  q.y), 0.001, 0.999), 0.0).rgb
  );
  float lMC = lumaOf(c);
  vec2 h = max(uTexel, vec2(0.5 / 64.0));
  float lTL = tapL(uv, vec2(-h.x,  h.y)), lTC = tapL(uv, vec2(0.0,  h.y)), lTR = tapL(uv, vec2(h.x,  h.y));
  float lML = tapL(uv, vec2(-h.x,  0.0)),                                  lMR = tapL(uv, vec2(h.x,  0.0));
  float lBL = tapL(uv, vec2(-h.x, -h.y)), lBC = tapL(uv, vec2(0.0, -h.y)), lBR = tapL(uv, vec2(h.x, -h.y));
  float gx = (lTR + 2.0 * lMR + lBR) - (lTL + 2.0 * lML + lBL);
  float gy = (lBL + 2.0 * lBC + lBR) - (lTL + 2.0 * lTC + lTR);
  float edge = clamp(length(vec2(gx, gy)) * 0.5, 0.0, 1.0);
  vec2 f = max(uTexel * 1.5, vec2(0.0005));
  float fineEdge = clamp(length(vec2(tapL(uv, vec2(f.x, 0.0)) - tapL(uv, vec2(-f.x, 0.0)), tapL(uv, vec2(0.0, f.y)) - tapL(uv, vec2(0.0, -f.y)))) * 1.35, 0.0, 1.0);
  o = vec4(clamp(lMC, 0.0, 1.0), edge, fineEdge, clamp(0.5 + 0.5 * (c.r - c.b), 0.0, 1.0));
}`;

export const REDUCE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCurr;
uniform sampler2D uPrev;
uniform vec2 uShiftUv;
uniform float uZoomRatio;
uniform vec4 uDiscMask; // radii, flow exponent, horizontal centre in canvas UV
uniform vec4 uAside; // how far aside of that the picture stands, across and up: this one, and the one before
uniform float uRotRad;
uniform float uAspect;
uniform float uRow; // where in the strip this picture's rows begin (fidelity-gl.js)
out vec4 o;
void main() {
  ivec2 base = ivec2(floor(gl_FragCoord.xy - vec2(0.0, uRow))) * 16;
  float invZoom = 1.0 / max(0.05, uZoomRatio), cRot = cos(uRotRad), sRot = sin(uRotRad), asp = max(0.05, uAspect);
  // UHP only, one extra row. The top and bottom 1/16 of the picture each get four looks across.
  // Compare mean fine contrast of the same patch, transported as below. A texture scrolling across
  // the strip keeps its contrast even as individual pixels change.
  if (base.y == 64) {
    vec2 now = vec2(0.0), was = vec2(0.0), n = vec2(0.0);
    for (int j = 0; j < 8; j++) {
      int side = j / 4;
      for (int i = 0; i < 16; i++) {
        ivec2 at = ivec2(base.x + i, side == 0 ? 63 - j : j - 4);
        vec2 dp = (vec2(at) + 0.5) / 64.0 - 0.5;
        dp.x *= asp;
        dp = vec2(cRot * dp.x + sRot * dp.y, -sRot * dp.x + cRot * dp.y);
        dp.x /= asp;
        vec2 uv = 0.5 + (dp - uShiftUv) * invZoom;
        if (min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) < 0.007) continue;
        now[side] += texelFetch(uCurr, at, 0).b;
        was[side] += textureLod(uPrev, uv, 0.0).b;
        n[side] += 1.0;
      }
    }
    // At least half a strip, a large relative change AND enough contrast for the jump to show.
    vec2 score = step(vec2(32.0), n) * (now - was) / max(vec2(1.0), max(0.09 * n, max(now, was)));
    o = max(vec4(0.0), vec4(score.x, -score.x, score.y, -score.y));
    return;
  }
  vec2 centre = vec2(uDiscMask.w, 0.5);
  // The outermost sixteenth of the radius is left out: its ink hardly goes, and the rim is in its texels. Of a disc that is zoomed about
  // a place near its rim that may be all that the window shows: there it is no more than the rim's own two texels and a half.
  float most = 0.88;
  if (dot(uAside.xy, uAside.xy) > 0.0 && uDiscMask.x > 0.0 && uDiscMask.y > 0.0) {
    float q = 1.0 - 2.5 / (64.0 * min(uDiscMask.x, uDiscMask.y));
    if (q > 0.0) most = max(most, q * q);
  }
  float sumL2 = 0.0, sumHF2 = 0.0, sumFine2 = 0.0, count = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      // (the place that it would have in the picture's usual place)
      vec2 uv = (vec2(base) + vec2(float(ix), float(iy)) + 0.5) / 64.0 - uAside.xy;
      vec2 shift = uShiftUv;
      if (uDiscMask.x > 0.0 && uDiscMask.y > 0.0) {
        vec2 q = (uv - centre) / uDiscMask.xy;
        float q2 = dot(q, q);
        if (q2 > most) continue;
        float wFlow = max(0.0, 1.0 - q2);
        shift *= (uDiscMask.z < 0.75 ? sqrt(wFlow) : wFlow);
      }
      vec2 dp = uv - centre;
      if (abs(uRotRad) > 1e-5) {
        dp.x *= asp;
        dp = vec2(cRot * dp.x + sRot * dp.y, -sRot * dp.x + cRot * dp.y);
        dp.x /= asp;
      }
      vec2 prevUv = centre + (dp - shift) * invZoom + uAside.zw;
      if (prevUv.x < 0.015 || prevUv.x > 0.985 || prevUv.y < 0.015 || prevUv.y > 0.985) continue;
      vec4 c = texelFetch(uCurr, base + ivec2(ix, iy), 0);
      vec4 p = textureLod(uPrev, prevUv, 0.0);
      vec3 d = c.rgb - p.rgb;
      sumL2 += d.r * d.r; sumHF2 += d.g * d.g; sumFine2 += d.b * d.b; count += 1.0;
    }
  }
  if (count <= 0.0) { o = vec4(0.0); return; }
  o = vec4(clamp(sqrt(vec3(sumL2, sumHF2, sumFine2) / count), 0.0, 1.0), count / 256.0);
}`;

// Four UVs per row, packed two per uniform. The viewport starts just
// above the four statistics rows. Invalid samples have zero alpha.
export const TC_INK_FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uCurr;
uniform vec4 uPoints[64];
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 pair = uPoints[2 * (p.y - 4) + p.x / 2];
  vec2 uv = (p.x & 1) == 0 ? pair.xy : pair.zw;
  o = vec4(0.0);
  if (!all(greaterThanEqual(uv, vec2(0.0))) || !all(lessThanEqual(uv, vec2(1.0)))) return;
  vec3 c = textureLod(uCurr, uv, 0.0).rgb;
  if (any(isnan(c)) || any(isinf(c))) return;
  c = max(c, vec3(0.0));
  // One scale for all channels keeps the hue of bright scene ink.
  o = vec4(c / (1.0 + max(c.r, max(c.g, c.b))), 1.0);
}`;

export const STATS_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCurr;
uniform vec4 uDyeScale;
uniform float uRow;
uniform vec4 uDisc; // of a picture that stands aside: the radii of its disc and its middle, canvas UV (none: each texel counts alike)
uniform vec2 uGrid; // … and how many texels its sixteenths are off the canvas's (sixteenthsOf)
uniform vec2 uStand; // how far aside it stands, canvas UV: the patches and the pictures of the scene are taken round its middle
out vec4 o;
${SCENE_FRINGE_GLSL}
${SCENE_BANDS_GLSL}
void main() {
  // The first four rows (from uRow on) are always ordinary spatial statistics. A
  // separate viewport packs four luminance samples per RGBA texel, from
  // the fluid scene before labels, controls and overlays.
  if (gl_FragCoord.y - uRow >= 4.0) {
    // Short runs of consecutive pictures use a different part of the
    // same framebuffer. Each strip holds the same 16 x 16 RGB grid.
    if (uDyeScale.x < 0.0) {
      int k = (int(gl_FragCoord.y) - int(uDyeScale.y)) * 16 + int(gl_FragCoord.x);
      if (k >= 256) {
        o = vec4(texelFetch(uCurr, bandTexel(k - 256, int(-uDyeScale.x)), 0).rgb, 1.0);
        return;
      }
      vec2 grid = (vec2(k % 16, k / 16) - 7.5) / 16.0;
      float ridge = uDyeScale.x < -1.0 ? fringeTile(k, int(-uDyeScale.x)) : 0.0;
      o = vec4(textureLod(uCurr, 0.5 + uStand + grid * uDyeScale.zw, 0.0).rgb, ridge);
      return;
    }
    int y = int(gl_FragCoord.y) - 4, patchId = y / 16;
    vec2 center = 0.5 + uStand + (vec2(patchId % 4, patchId / 4) - 1.5) * uDyeScale.zw;
    vec4 luma;
    for (int i = 0; i < 4; i++) {
      vec2 local = vec2(int(gl_FragCoord.x) * 4 + i, y % 16) - 7.5;
      vec3 c = textureLod(uCurr, center + local * uDyeScale.xy, 0.0).rgb;
      luma[i] = dot(c, vec3(0.2126, 0.7152, 0.0722));
    }
    o = luma;
    return;
  }
  ivec2 base = ivec2(floor(gl_FragCoord.xy - vec2(0.0, uRow))) * 16;
  float sumL = 0.0, sumE = 0.0, sumF = 0.0, flatSum = 0.0, all = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      ivec2 at = base + ivec2(ix, iy);
      vec4 c = texelFetch(uCurr, at, 0);
      float w = 1.0;
      if (uDisc.x > 0.0) {
        vec2 mid = (floor((vec2(at) + 0.5 - uGrid) / 16.0) + 0.5) * 16.0 + uGrid;
        w = 1.0 - smoothstep(0.72, 1.04, length((mid / 64.0 - uDisc.zw) / uDisc.xy));
      }
      sumL += w * c.r; sumE += w * c.g; sumF += w * c.b; all += w;
      if (c.b < 0.015 || (c.r > 0.90 && c.b < 0.025)) flatSum += w;
    }
  }
  o = vec4(clamp(vec4(sumL, sumE, sumF, flatSum) / max(all, 0.001), 0.0, 1.0));
}`;

export const FIDELITY_SHADERS = Object.freeze({ QUAD_VS, DOWNSAMPLE_FS, REDUCE_FS, STATS_FS });

export function clampVal(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

/** Pure psychophysical model of scrolling sample-and-hold stroboscopic ghosting / MPRT blur (Watson 2013). */
export function computePerceptualGhosting({
  stepPx = 0, dtMs = 16.67, drawHz = 60, screenHz = 60, dpr = 1, isPhone = false,
  edgeContrast = 0.8, blurActive = false, unblurredMarks = false, blurTaps = 0, blurPasses = 0, blurJitter = false,
  blurSteps = 1, blurBox = false, spanPx = 0, edges = 1,
} = {}) {
  const step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
  const safeDt = clampVal(Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 16.67, 4, 250);
  const effHz = Number.isFinite(drawHz) && drawHz > 0 ? drawHz : (1000 / safeDt);
  const effContrast = Number.isFinite(edgeContrast) ? edgeContrast : 0.8;
  const ppd = isPhone ? 38 : 45;
  const velPxPerSec = step * (1000 / safeDt);
  const velDegPerSec = velPxPerSec / ppd;
  const stepArcmin = (step / ppd) * 60;
  const copies = step >= 1.5 ? clampVal(55 / safeDt, 1, 6) : 1;
  const sepVis = smooth((step - 1.5) / 7.5);
  const effTaps = Number.isFinite(blurTaps) ? Math.max(0, blurTaps) : 0;
  const effPasses = Number.isFinite(blurPasses) ? Math.max(0, Math.round(blurPasses)) : 0;
  const effSteps = Number.isFinite(blurSteps) && blurSteps > 0 ? clampVal(blurSteps, blurBox ? 0 : 0.05, 3) : 1;
  // A two-step box can contain just two pictures, one sample per step. It still has a gap to measure.
  const shutterActive = Boolean(blurActive && Number.isFinite(blurSteps) && blurSteps > 0
    && effTaps >= (blurBox ? 2 / effSteps : 2));
  const exposed = shutterActive && !unblurredMarks;
  const tapGap = effTaps >= 1 || (blurBox && exposed) ? step / effTaps : step;
  let shutterAtten = 1.0;
  if (exposed) {
    const coverage = 1 - clampVal((tapGap - 1.5) / 1.5, 0, 1);
    // how far the moments can be told apart (ghost-model.js, GAP_SEEN_PX): where they cannot, it is no matter that they
    // are few, nor that one jittered pass laid them. (Until Sun 13 Dec 2026 such a pass had a floor of 0.55 whatever its
    // gaps, from the days when it meant a dozen moments: the phone's on Riemann's sphere has 28, closer than the eye can
    // tell up to 19 px a frame, and was counted at every speed where its frames left 2 jnd.)
    const told = clampVal((tapGap - GAP_SEEN_PX) / 0.35, 0, 1);
    shutterAtten = 1 - coverage * (1 - 1 / (1 + 0.30 * clampVal(effTaps, 8 * (1 - told), 48)));
    if (effPasses === 1 && blurJitter) shutterAtten = Math.max(shutterAtten, 0.55 * told);
  }
  const rateFactor = Math.pow(60 / Math.max(20, effHz), 0.65);
  const contrastW = clampVal(0.35 + 0.85 * effContrast, 0.35, 1.2);
  let combTerm = 0;
  if (blurActive && step >= 6 && effHz <= 65 && effContrast >= 0.75) {
    // A comb is seen by how far apart its moments stand, whatever passes laid them. Until Sat 12 Dec 2026 a shutter of
    // one pass had all of the strobe's weight at speed, from the days when one pass meant a dozen moments: the Clocks'
    // own shutter on the sphere, 66 moments 0.75 px apart at Play x16, read 0.36 by it, and with its soft end, 96
    // moments over two steps, 0.43: counted, where its frames had a fifth of the ghosts they had before. And until Sun
    // 13 Dec both parts began under what the eye can tell apart (GAP_SEEN_PX): the gap of a single pass at 0.85 px, the
    // strobe at 1.0. The fluid's moments stand up to 1.35 px apart, and the Jets under his finger read 0.41 to 0.45 at
    // 18 to 20 px a frame, counted, where the same frames leave 2 jnd of the 8 that are counted.
    const combGap = clampVal(tapGap - 1.5, 0, 1) * 0.45;
    const strobeWeight = clampVal((tapGap - GAP_SEEN_PX) / 0.45, 0, 1);
    combTerm = combGap + 0.28 * (60 / Math.max(20, effHz)) * clampVal((step - 11) / 8, 0, 1) * strobeWeight;
  }
  // A frame exposed over several moments is never graded worse than the same frame left sharp: each moment is a
  // copy with a share of the contrast, and the sharp frame is one copy with all of it. (Until Sat 12 Dec 2026 the
  // comb's penalty came on top of a separation that the model no longer attenuated, so 16 moments 2.8 px apart
  // over a step of 41 px scored 1.67 against 1.03 for none; the frames themselves stood at 0.36 against 1.01 in
  // tools/perf/motion-naturalness.mjs. The comb's own weight is still a guess: QUEUE.md.)
  const effEdges = Number.isFinite(edges) && edges >= 0 ? Math.min(1.5, edges) : 1;
  const span = Number.isFinite(spanPx) && spanPx > 0 ? spanPx : (isPhone ? 400 : 800);
  const sharpScore = clampVal(sepVis * rateFactor * contrastW, 0, 2.0);
  // The attenuation and the comb are guesses, made when every shutter was even over the step, and they stay for such a
  // one. Of an exposure with a soft end the eye's model reads all there is, the gaps between its moments too
  // (ghost-model.js, COMB_SEEN), so the guesses give way to it: from a soft end of half a step there is nothing of them.
  // A longer box still has hard ends and can still show a comb.
  const guessed = exposed && !blurBox ? 1 - clampVal(2 * (effSteps - 1), 0, 1) : 1;
  const exposedScore = clampVal((sepVis * shutterAtten * rateFactor * contrastW + combTerm) * guessed, 0, 2.0);
  // What the exposure's own shape leaves, however close its moments stand (ghost-model.js). His note of Sat 12 Dec
  // 2026, on the Voronoi of *532 on the globe at x16: "I'm seeing ghosting there, but the ghosting detector isn't
  // logging them". Those frames were exposed evenly over the whole step by 132 moments, and the attenuation above
  // put any such frame at 0.06, at any speed. An even exposure turns a thin line into a flat ribbon with two hard
  // ends; an eye at rest sees the ends. `blurSteps` is the exposure's length in steps as the shutter reports it
  // (1: even over the step; 2: a tent of two), `spanPx` the picture's shorter side, `edges` what the print has of
  // the edges the model was fitted to (ghost-model.js, PRINT_EDGES: 1 the Voronoi's, a quarter the Ripples').
  const leak = exposed
    ? exposureGhost({ stepPx: step, steps: effSteps, perStep: effTaps, box: blurBox, ppd, hz: effHz, spanPx: span, contrast: contrastW * effEdges })
    : null;
  const score = exposed ? Math.min(Math.max(exposedScore, leak.score), sharpScore) : exposedScore;
  return {
    score, grade: ghostGradeOf(score), stepPx: step, stepArcmin, copies, mprtBlurPx: step, velPxPerSec, velDegPerSec,
    shutterActive, shutterAtten, combTerm, drawHz: effHz,
    leakScore: leak ? leak.score : 0, leakJnd: leak ? leak.jnd : 0, follow: leak ? leak.follow : null, exposureSteps: exposed ? effSteps : 0,
    screenHz: Number.isFinite(screenHz) && screenHz > 0 ? screenHz : effHz,
    dpr: Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
  };
}

/**
 * A round chart's mask, in parts of the canvas: [half width, half height, exponent, centre, and how far aside of that the picture stands: across, down],
 * where `o` has a sound one. A zoom about a pointer leaves a picture aside of its usual place, and a hand puts it there (place-hand.js). Until Sun 27 Dec
 * 2026 the mask did not know: his 2222 on Riemann's sphere, nearly a radius aside at 0.4 of its size, was told for a picture that had vanished, three
 * times in a minute, because the meter looked at the empty ground in the middle of the pane (his visit of Sat 26 Dec 2026, 21:34).
 */
export function discMaskOf(o) {
  const m = o?.discMask;
  return Array.isArray(m) && Number.isFinite(m[0]) && Number.isFinite(m[1]) && m[0] > 0 && m[1] > 0 ? m : null;
}

/** How far aside of its usual place a picture stands by its mask, across and down. (One that ends at no disc says it in the same two places, with no radius, and after them how far it reaches from its middle, if it does not go on for ever.) */
export const asideOf = (mask) => [mask?.[4] || 0, mask?.[5] || 0];
export { middleOf };

/** The mask of a picture whose middle is seen so far behind where its camera has it, [across, up] in canvas UV: an exposed one is seen in the middle of the way that its shutter was open for. */
export function seenBehind(mask, [across, up]) {
  if (!mask || !(across || up)) return mask;
  const [x, y] = asideOf(mask);
  return [mask[0], mask[1], mask[2], mask[3] ?? 0.5, x - across, y + up, ...mask.slice(6)];
}
/**
 * What of a picture that stands aside is in its canvas: `seen`, that part of the picture (1: all of it), and `covers`, that part of the canvas. null: it stands in its
 * usual place, or goes on for ever.
 */
export function partOf(mask) {
  const [rx, ry] = !mask ? [] : mask[0] > 0 && mask[1] > 0 ? mask : mask.slice(6), [x, y] = middleOf(mask);
  if (!(rx > 0 && ry > 0) || !asideOf(mask).some(Boolean)) return null;
  const all = Math.PI * rx * ry; let covers = 0;
  if (Math.abs(x - 0.5) + rx <= 0.5 && Math.abs(y - 0.5) + ry <= 0.5) return { seen: 1, covers: all };
  for (let i = 0; i < 64; i++) {
    const v = ((i + 0.5) / 64 - y) / ry, half = Math.abs(v) < 1 ? rx * Math.sqrt(1 - v * v) : 0;
    covers += Math.max(0, Math.min(1, x + half) - Math.max(0, x - half)) / 64;
  }
  return { seen: Math.min(0.9999, covers / all), covers };
}
/**
 * Has a hand, or a zoom about a pointer, taken a picture so far out of its pane that there is hardly anything of it to look at? The page keeps 48 px of it there
 * (place-hand.js): a hundredth of the window, and a few jets that come and go in that are no measure of the picture.
 */
export const isSliver = (part) => part !== null && part.seen < 0.5 && part.covers < 1 / 16;
/** … or so far that what is left of it may well have nothing in it. (Zoomed in, the pane cuts every picture, and is full of it) */
export const isScrap = (part) => part !== null && part.seen < 1 && part.covers < 1 / 4;

const outBy = (q) => { const t = Math.max(0, Math.min(1, (1.04 - q) / 0.32)); return t * t * (3 - 2 * t); };
let sixteenths = null;
/**
 * How a look at a picture that stands aside takes its light (STATS_FS). In its usual place each sixteenth of the canvas counts by how far out in the disc its
 * middle lies, or all of them where the disc is so small that hardly one does (ingestSpatialStatsBytes). A picture that is taken along over those sixteenths
 * would be now lighter and now darker by them: so its own go along with it, and each texel counts as the one of them does that it is in.
 *   → { disc, grid: what the program is told, counts: what each sixteenth of the canvas counts, 0 to 1, outside: what part of the picture's light its own have that are not the four in its middle }; disc null: the whole canvas is looked at. null: it stands in its usual place, or ends at no disc
 */
export function sixteenthsOf(mask) {
  const [across, down] = asideOf(mask);
  if (!(across || down) || !discMaskOf({ discMask: mask })) return null;
  if (sixteenths?.mask.every((v, i) => v === mask[i])) return sixteenths;
  const [rx, ry, , usual] = mask, [left, top] = middleOf(mask), foot = 1 - top, grid = [64 * across, -64 * down].map((v) => v - 16 * Math.floor(v / 16));
  let inPlace = 0, outside = 0;
  for (let i = 0; i < 16; i++) {
    const w = outBy(Math.hypot((((i & 3) + 0.5) / 4 - usual) / rx, (((i >> 2) + 0.5) / 4 - 0.5) / ry));
    inPlace += w; if (!([1, 2].includes(i & 3) && [1, 2].includes(i >> 2))) outside += w;
  }
  const counts = new Float64Array(16).fill(inPlace < 0.5 ? 1 : 0);
  if (inPlace >= 0.5) {
    // (of the four that a sixteenth of the canvas has parts of: how many texels across, and up)
    const parts = (b, off) => { const n = new Map(); for (let t = 16 * b; t < 16 * b + 16; t++) { const at = Math.floor((t + 0.5 - off) / 16); n.set(at, (n.get(at) || 0) + 1 / 16); } return [...n]; };
    const cols = [0, 1, 2, 3].map((b) => parts(b, grid[0])), rows = [0, 1, 2, 3].map((b) => parts(b, grid[1])), mid = (at, off) => ((at + 0.5) * 16 + off) / 64;
    for (let i = 0; i < 16; i++) for (const [x, wide] of cols[i & 3]) for (const [y, high] of rows[i >> 2]) counts[i] += wide * high * outBy(Math.hypot((mid(x, grid[0]) - left) / rx, (mid(y, grid[1]) - foot) / ry));
  }
  return (sixteenths = { mask: mask.slice(), disc: inPlace < 0.5 ? null : [rx, ry, left, foot], grid, counts, outside: outside / Math.max(inPlace, 1e-6) });
}

/** The mean of `n` things that come to `sum`, or `other` where there were none. */
export const meanOr = (sum, n, other) => (n > 0 ? sum / n : other);

const NEIGHBOURS = 3, LIKE_PACE = 3, EVEN_PACE = 1.5, NEAR_MS = 600, ELSEWHERE_PX = 120;
/** Did the picture go about as far in each pair from `i` to `j`? Then what comes and goes between the two is not the hand's doing. */
function isEvenPace(looks, i, j) {
  let least = Infinity, most = 1;
  for (let k = Math.min(i, j); k <= Math.max(i, j); k++) { const px = Math.max(1, looks[k].px); least = Math.min(least, px); most = Math.max(most, px); }
  return most <= EVEN_PACE * least;
}

/**
 * What the motion explains of the change between the looks `i - 1` and `i` of `looks` in the measure `kx` (or in two that
 * go together, `kx` and `ky`): the greatest change between two looks next to each other among the three pairs before and
 * the three after, stretched to this pair's own pictures, travel and time. null: nothing near by moved, so nothing is known.
 * A look says how it came from the one before it: `moved`, `pictures`, `px`, `ms`, whether the page knows of a switch
 * between the two (`known`), and whether the picture moves by itself (`self`).
 */
export function explainedByMotion(looks, i, kx, ky = null) {
  const now = looks[i], was = looks[i - 1], apart = (j, k) => (k ? looks[j][k] - looks[j - 1][k] : 0);
  const dx = apart(i, kx), dy = apart(i, ky);
  // (the picture that stands after a moving one still leaves half of that one's way: its shutter was open on it)
  const px = now.px > 0 || now.self ? now.px : 0.5 * was.px;
  const most = [-1, -1, -1, -1];
  // (a change that the next look takes back is a blink. Over a gap, and further than this, the picture has gone elsewhere
  // and come upon something like it: *×'s two giant scrolls round a globe, n-1213-090452)
  const undoes = (j) => looks[j].pictures <= 2 || looks[j].px < ELSEWHERE_PX;
  const ask = (j, beside) => {
    const to = looks[j];
    if (j < 1 || !to || !to.moved || !(Math.abs(to.t - now.t) <= NEAR_MS)) return;
    const x = apart(j, kx), y = apart(j, ky);
    if (!Number.isFinite(x + y)) return;
    if (beside && undoes(j) && x * dx + y * dy < -0.5 * (dx * dx + dy * dy)) return;
    if (px >= 1 && to.px < 1 && !to.self) return;                            // it stood: that says nothing of a picture that goes
    // (nor does a picture that goes to and fro go anywhere: what the pair beside it takes back does not count)
    let size = Math.hypot(x, y), on = -1;
    for (const k of [j - 1, j + 1]) if (k >= 1 && looks[k] && undoes(j) && undoes(k)) { const o = Math.hypot(x + apart(k, kx), y + apart(k, ky)); if (o > on) on = o; }
    if (on >= 0 && on < size) size = on;
    const ofPictures = now.pictures / to.pictures, ofWay = px > 0 && to.px >= 1 ? px / to.px : 0;
    const stretch = Math.max(ofPictures, ofWay, to.self ? now.ms / to.ms : 0);
    // (first the pairs that went about as fast and with no switch between them)
    const rank = (to.known ? 2 : 0) + (Math.max(1, ofWay / ofPictures) > LIKE_PACE ? 1 : 0);
    most[rank] = Math.max(most[rank], size * stretch);
  };
  for (let k = 1; k <= NEIGHBOURS; k++) for (const j of [i - k, i + k]) ask(j, k === 1 || (now.pictures <= 2 && looks[j]?.pictures <= 2 && isEvenPace(looks, i, j)));
  const found = most.find((v) => v >= 0);
  return found === undefined ? null : found;
}

/**
 * How far the change between the looks `i - 1` and `i`, two pictures next to each other, stands out of the motion that both
 * pictures beside them show: a motion goes on, so what it changes in one picture it changes by about as much in the next, and
 * a step does not. From how far the change lies off its neighbours' is taken `spare` times the most that neighbours near by
 * lie off each other. null: no such neighbour, or none that tells how even the motion is.
 */
export function outOfMotion(looks, i, spare, kx, ky = null) {
  const now = looks[i], beside = (j) => { const l = looks[j]; return j > 0 && l?.moved && l.pictures <= 2 && Math.abs(l.t - now.t) <= NEAR_MS; };
  const way = (j) => [looks[j][kx] - looks[j - 1][kx], ky ? looks[j][ky] - looks[j - 1][ky] : 0];
  // (stretched to this pair's own travel, where both say how far they went, or else to its pictures; and to the time that it shows, where a flow says that of both. A picture that a stopped finger holds goes nowhere, and the one
  // before it may have gone a thousand px)
  const like = (j) => { const [x, y] = way(j), l = looks[j], k = Math.max(l.px >= 1 && now.px >= 1 ? now.px / l.px : now.pictures / l.pictures, now.shown > 0 && l.shown > 0 ? now.shown / l.shown : 0); return [x * k, y * k]; };
  const undoes = (j, k) => { const [x, y] = way(j), [u, v] = way(k); return x * u + y * v < -0.5 * (u * u + v * v); };
  const d = way(i), size = Math.hypot(d[0], d[1]);
  if (!beside(i) || !(size > 0)) return null;
  const sides = [i - 1, i + 1].filter(beside), ends = sides.filter((j) => !undoes(j, i)).map(like);
  if (sides.length > 1 && !ends.length) return 0;                         // (to and fro at every picture: that was told at its first)
  if (!ends.length) return null;
  // (nor is what takes this change back two or three pictures away, at an even pace: so does a blink, and so does a picture that flickers.
  // One on each side)
  const taker = (from) => [from, from + 1].filter((j) => beside(j) && undoes(j, i) && isEvenPace(looks, i, j)).sort((a, b) => Math.hypot(...way(b)) - Math.hypot(...way(a)))[0];
  const takers = [taker(i - 3), taker(i + 2)];
  let noise = -1;
  const uneven = (j) => { if (beside(j) && beside(j + 1) && !takers.includes(j) && !takers.includes(j + 1)) { const a = like(j), b = like(j + 1); noise = Math.max(noise, Math.hypot(a[0] - b[0], a[1] - b[1])); } };
  // (what takes this change back is no measure of the motion, nor is what goes on to and fro after it where the picture went as fast before)
  const pace = (j) => Math.max(1, looks[j].px), before = beside(i - 1) && !undoes(i - 1, i), asFast = before && pace(i) <= LIKE_PACE * pace(i - 1);
  let from = i + 1;
  while (beside(from) && undoes(from, from - 1) && (asFast || from === i + 1)) from++;
  for (let j = Math.max(1, i - 6); j < (before ? i - 1 : i - 2); j++) uneven(j);
  for (let j = from; j < i + 5; j++) uneven(j);
  if (noise < 0) return null;
  const [a, b = a] = ends, vx = b[0] - a[0], vy = b[1] - a[1], v2 = vx * vx + vy * vy;
  const at = v2 > 0 ? Math.max(0, Math.min(1, ((d[0] - a[0]) * vx + (d[1] - a[1]) * vy) / v2)) : 0;
  return Math.max(0, Math.min(size, Math.hypot(d[0] - a[0] - at * vx, d[1] - a[1] - at * vy)) - spare * noise);
}

/** Is this one of the four sixteenths in the middle of a pane, counted four by four? */
const inMiddle = (i) => (i & 1) !== (i >> 1 & 1) && (i >> 2 & 1) !== (i >> 3 & 1);

/**
 * Of the sixteenths of a picture W by H, four by four from its top left, those round the four in the middle that the chart G of the hyperbolic plane shows about as large as those: 16 answers, or null where that is so of none or
 * of all. Where a chart shows the plane smaller it has more of it in a pixel, so a picture that is sharp all over has finer steps there: at the head and the foot of the band twice and three times as fine as in its middle.
 */
export function evenSides(G, W, H) {
  const at = [0, 0], fine = new Array(16).fill(0);
  for (let i = 0; i < 16; i++) for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
    const p = unproject(G, (W * ((i & 3) + u)) / 4, (H * ((i >> 2) + v)) / 4)?.p, [a, b] = p ? scalesAt(G, p, at) : [0, 0];
    fine[i] += 0.5 / a + 0.5 / b;                                           // (how much of the plane a pixel has, along and across; no end of it where there is none)
  }
  const middle = fine.reduce((s, x, i) => s + (inMiddle(i) ? x / 4 : 0), 0), even = fine.map((x, i) => !inMiddle(i) && x < 1.5 * middle && x > middle / 1.5), n = even.filter(Boolean).length;
  return n > 0 && n < 12 ? even : null;
}

/**
 * How steep the sides of the ink are in the middle of a look beside those in the rest of it, told of its sixteenths (from the top left, or from the foot like `even`): how large the steps are there a pixel apart (`fine`) and far apart
 * (`coarse`), what share of the places has none (`flat`), and how much each counts (`w`). `even`: the sixteenths that the middle may be held against (evenSides; null: all). One with hardly anything on it, as the ground over a
 * frieze, says nothing. Gives how steep those are, and the middle's steepness over theirs: 1 where there is too little to tell.
 *
 * By the mean of the steps over the places that have one. Until Sun 27 Dec 2026 it was the mean over all places, by which a side drawn soft counts as a sharp one does, for its steps are as much smaller as it is wider: at the laptop's
 * size the middle of 3333 on the band stood at 0.62 of the rest with its ink spread over 60 px, and a sharp picture of oo at 0.46. By this, over some looks, forty sharp views have 0.57 to 1.3, most of them 0.75 and more, and
 * eighteen with their middle drawn soft 0.26 to 0.59.
 */
export function besideMiddle(fine, coarse, flat, w, even = null) {
  const isSide = (i) => w[i] > 0 && !inMiddle(i) && (!even || even[i]), fullest = fine.reduce((most, _, i) => (isSide(i) ? Math.max(most, coarse[i]) : most), 0);
  const steep = (counts) => {
    let f = 0, some = 0, n = 0;
    for (let i = 0; i < 16; i++) if (w[i] > 0 && counts(i)) { f += w[i] * fine[i]; some += w[i] * (1 - flat[i]); n += w[i]; }
    return some > n / 16 ? f / some : 0;
  };
  const middle = steep(inMiddle), sides = steep((i) => isSide(i) && coarse[i] >= 0.35 * fullest);
  return { sides, ratio: middle && sides ? middle / sides : 1 };
}

// Where a pixel of a look lies.
const IN = 1, CORE = 2, RIM = 4, OUTER = 8, BORDER = 16, TOP = 32, FOOT = 64, HEART = 128;
let plan = null;
/** How far from the canvas's middle, gone along with it, a picture that stands aside has its own: where the controls take a part of the canvas the two are not one. (In its usual place the canvas's counts.) */
const ownMiddle = (dm, aside) => (aside.some(Boolean) ? (dm?.[3] ?? 0.5) - 0.5 : 0);
/**
 * Of each pixel, where it lies and which of the 16 blocks it is in: the same for every look at one view, so the last is kept. Where it lies is told
 * of the picture and not of the pane: `aside`, how far that stands from its usual place.
 */
function planOf(width, height, dm, aside) {
  const centreX = dm?.[3] ?? 0.5, [left, down] = aside;
  if (plan && plan.width === width && plan.height === height && plan.rx === dm?.[0] && plan.ry === dm?.[1] && plan.centreX === centreX && plan.left === left && plan.down === down) return plan;
  const n = width * height, at = new Uint8Array(n), block = new Uint8Array(n);
  const topBandEnd = height / 3, botBandStart = (2 * height) / 3;
  const cxMin = width * 0.25, cxMax = width * 0.75, cyMin = height * 0.25, cyMax = height * 0.75;
  const own = ownMiddle(dm, aside) * width;
  let inside = 0;
  for (let y = 0; y < height; y++) {
    const up = y - down * height, v = (y + 0.5) / height - down, by = Math.min(3, Math.floor((y * 4) / height)), band = (up >= 0 && up < topBandEnd ? TOP : 0) | (up >= botBandStart && up < height ? FOOT : 0);
    for (let x = 0; x < width; x++) {
      const across = x - left * width, u = (x + 0.5) / width - left, idx = y * width + x;
      const q = dm ? Math.hypot((u - centreX) / dm[0], (v - 0.5) / dm[1]) : Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      let k = band;
      if (!dm || q <= 0.98) { k |= IN; inside++; }
      if (q < 0.65) k |= CORE;
      else if (q >= 0.70 && q <= (dm ? 0.98 : 0.96)) k |= q >= 0.82 ? RIM | OUTER : RIM;
      if ((y === 0 || y === height - 1 || x === 0 || x === width - 1) && (!dm || q > 1.02)) k |= BORDER;
      if (across - own >= cxMin && across - own < cxMax && up >= cyMin && up < cyMax) k |= HEART;
      at[idx] = k; block[idx] = by * 4 + Math.min(3, Math.floor((x * 4) / width));
    }
  }
  // (a disc smaller than a pixel: the whole picture is looked at)
  if (!inside) for (let i = 0; i < n; i++) at[i] |= IN;
  plan = { width, height, rx: dm?.[0], ry: dm?.[1], centreX, left, down, at, block, lumas: new Float32Array(n), sats: new Float32Array(n), some: new Float32Array(n), rim: new Float32Array(n), outer: new Float32Array(n) };
  return plan;
}

/** The k-th smallest of a[0..n), which is put in its place, with none after it smaller and none before it larger. */
function nth(a, n, k) {
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const p = a[(lo + hi) >> 1];
    let i = lo, j = hi;
    while (i <= j) {
      while (a[i] < p) i++;
      while (a[j] > p) j--;
      if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i++; j--; }
    }
    if (k <= j) hi = j; else if (k >= i) lo = i; else break;
  }
  return a[k];
}

/** Analyze an RGBA pixel buffer for empirical sharpness, blank/white screens, seams, and appearance descriptors. */
export function analyzePixelGrid(rgbaBytes, w, h, opts = {}) {
  const width = Math.max(4, Math.floor(Number(w) || 0));
  const height = Math.max(4, Math.floor(Number(h) || 0));
  if (!rgbaBytes || rgbaBytes.length < width * height * 4) return null;
  const dm = discMaskOf(opts);
  const flipY = Boolean(opts?.flipY), n = width * height;
  const aside = asideOf(opts?.discMask), { at, block, lumas, sats, some, rim, outer } = planOf(width, height, dm, aside);
  const blkSumRgb = new Float32Array(48), blkCnt = new Uint16Array(16), blkAllRgb = new Float32Array(48), blkAllCnt = new Uint16Array(16);
  let validCnt = 0, sumL = 0, sumSat = 0, sumRg = 0, sumYb = 0, blackCnt = 0, whiteCnt = 0;

  for (let y = 0; y < height; y++) {
    const srcRow = (flipY ? (height - 1 - y) : y) * width, dstRow = y * width;
    for (let x = 0; x < width; x++) {
      const idx = dstRow + x, o = (srcRow + x) * 4;
      const r = rgbaBytes[o], g = rgbaBytes[o + 1], b = rgbaBytes[o + 2];
      const rf = r / 255, gf = g / 255, bf = b / 255;
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = (maxC - minC) / 255, bi = block[idx], bo = bi * 3;
      lumas[idx] = l; sats[idx] = sat;
      blkAllRgb[bo] += rf; blkAllRgb[bo + 1] += gf; blkAllRgb[bo + 2] += bf; blkAllCnt[bi] += 1;
      if (at[idx] & IN) {
        some[validCnt++] = l;
        sumL += l; sumSat += sat; sumRg += rf - gf; sumYb += 0.5 * (rf + gf) - bf;
        blkSumRgb[bo] += rf; blkSumRgb[bo + 1] += gf; blkSumRgb[bo + 2] += bf; blkCnt[bi] += 1;
        if (l < 0.03) blackCnt += 1;
        if (l > 0.94) whiteCnt += 1;
      }
    }
  }

  const effCnt = validCnt, lumaMean = sumL / effCnt, satMean = sumSat / effCnt, rgMean = sumRg / effCnt, ybMean = sumYb / effCnt;
  const blackFrac = blackCnt / effCnt, whiteFrac = whiteCnt / effCnt;
  const blockRgb = new Float32Array(48), blockChroma = new Float32Array(32);
  for (let bi = 0; bi < 16; bi++) {
    const bo = bi * 3, co = bi * 2;
    const cnt = blkCnt[bi] > 0 ? blkCnt[bi] : blkAllCnt[bi], src = blkCnt[bi] > 0 ? blkSumRgb : blkAllRgb;
    if (cnt > 0) {
      const mr = src[bo] / cnt, mg = src[bo + 1] / cnt, mb = src[bo + 2] / cnt;
      blockRgb[bo] = mr; blockRgb[bo + 1] = mg; blockRgb[bo + 2] = mb;
      blockChroma[co] = mr - mg; blockChroma[co + 1] = 0.5 * (mr + mg) - mb;
    }
  }

  // The ground is told by the picture's darkest tones (its lightest, on a light one), and for sure where a quarter of it is of one tone.
  const groundAt = (part) => nth(some, validCnt, Math.floor((validCnt - 1) * (lumaMean < 0.5 ? part : 1 - part)));
  const bgL = groundAt(0.15), bgSure = Math.abs(groundAt(0.05) - groundAt(0.25)) <= 0.006;

  let varL = 0, fgCnt = 0, inkMassSum = 0, coreL = 0, coreS = 0, coreFg = 0, coreCnt = 0;
  let rimL = 0, rimS = 0, rimFg = 0, rimCnt = 0, outerRimL = 0, outerRimS = 0, outerRimFg = 0, outerRimCnt = 0;
  let topBandCnt = 0, topBlackCnt = 0, botBandCnt = 0, botBlackCnt = 0, borderCnt = 0;
  for (let idx = 0; idx < n; idx++) {
    const l = lumas[idx], sat = sats[idx], k = at[idx], absDiff = Math.abs(l - bgL);
    const fgW = Math.max(0, Math.min(1, (Math.max(absDiff, sat) - 0.08) / 0.08)), isFg = fgW > 0;
    if (k & IN) {
      varL += (l - lumaMean) * (l - lumaMean);
      inkMassSum += absDiff; fgCnt += fgW;
      if (k & TOP) { topBandCnt += 1; if (l < 0.03) topBlackCnt += 1; }
      if (k & FOOT) { botBandCnt += 1; if (l < 0.03) botBlackCnt += 1; }
    }
    if (k & BORDER) some[borderCnt++] = l;
    if (k & CORE) {
      coreL += l; coreS += sat; if (isFg) coreFg += 1; coreCnt += 1;
    } else if (k & RIM) {
      rimL += l; rimS += sat; if (isFg) rimFg += 1; rim[rimCnt++] = l;
      if (k & OUTER) { outerRimL += l; outerRimS += sat; if (isFg) outerRimFg += 1; outer[outerRimCnt++] = l; }
    }
  }

  const lumaStd = Math.sqrt(varL / effCnt);
  const fgCov = fgCnt / effCnt, inkMass = inkMassSum / effCnt, lumaContrast = Math.abs(lumaMean - bgL);
  const coreLuma = meanOr(coreL, coreCnt, lumaMean), coreSat = meanOr(coreS, coreCnt, satMean);
  const coreCov = meanOr(coreFg, coreCnt, fgCov), coreContrast = Math.abs(coreLuma - bgL);
  const rimLuma = meanOr(rimL, rimCnt, lumaMean), rimSat = meanOr(rimS, rimCnt, satMean);
  const rimCov = meanOr(rimFg, rimCnt, fgCov), rimContrast = Math.abs(rimLuma - bgL);
  const topFracMean = (vals, count, frac, fallback) => {
    if (!count) return fallback;
    const k = Math.max(1, Math.ceil(count * frac));
    nth(vals, count, count - k);
    let sum = 0;
    for (let i = count - k; i < count; i++) sum += vals[i];
    return sum / k;
  };
  const outerRimLuma = meanOr(outerRimL, outerRimCnt, rimLuma), outerRimSat = meanOr(outerRimS, outerRimCnt, rimSat);
  const outerRimCov = meanOr(outerRimFg, outerRimCnt, rimCov), outerRimContrast = Math.abs(outerRimLuma - bgL);
  const rimPeakLuma = topFracMean(rim, rimCnt, 0.03, rimLuma);
  const outerRimPeakLuma = topFracMean(outer, outerRimCnt, 0.03, rimPeakLuma);
  let borderFgFrac = 0;
  if (borderCnt > 0) {
    const borderBgL = nth(some, borderCnt, borderCnt >> 1);
    let bFg = 0;
    for (let i = 0; i < n; i++) if (at[i] & BORDER && (Math.abs(lumas[i] - borderBgL) > 0.08 || sats[i] > 0.08)) bFg += 1;
    borderFgFrac = bFg / borderCnt;
  }

  const s = Math.max(1, Math.min(2, Math.floor(Math.min(width, height) / 16)));
  const far = (a, b) => Math.sqrt(a * a + b * b);
  const runInnerLoop = (all) => {
    let fineSum = 0, edgeSum = 0, lapSum = 0, flatCnt = 0, innerN = 0;
    let centerFineSum = 0, centerCnt = 0, edgeFineSum = 0, edgeCnt = 0;
    let sumAbsGx = 0, sumAbsGy = 0, sumAbsGd1 = 0, sumAbsGd2 = 0, topFineSum = 0, topFineCnt = 0, botFineSum = 0, botFineCnt = 0;
    for (let y = s; y < height - s; y++) {
      const rowOff = y * width;
      for (let x = s; x < width - s; x++) {
        const idx = rowOff + x, k = at[idx];
        if (!all && !(k & IN)) continue;
        const l = lumas[idx], left = lumas[idx - 1], right = lumas[idx + 1], up = lumas[idx - width], down = lumas[idx + width];
        const gx1 = right - left, gy1 = down - up;
        const g1 = Math.min(1, far(gx1, gy1) * 0.8);
        fineSum += g1; innerN += 1;
        edgeSum += Math.min(1, far(lumas[idx + s] - lumas[idx - s], lumas[idx + s * width] - lumas[idx - s * width]) * 0.65);
        lapSum += Math.min(1, far(right - 2 * l + left, down - 2 * l + up));
        sumAbsGx += Math.abs(gx1); sumAbsGy += Math.abs(gy1);
        sumAbsGd1 += Math.abs(lumas[idx + width + 1] - lumas[idx - width - 1]); sumAbsGd2 += Math.abs(lumas[idx + width - 1] - lumas[idx - width + 1]);
        if (g1 < 0.012) flatCnt += 1;
        if (k & HEART) { centerFineSum += g1; centerCnt += 1; }
        else { edgeFineSum += g1; edgeCnt += 1; }
        if (k & TOP) { topFineSum += g1; topFineCnt += 1; }
        if (k & FOOT) { botFineSum += g1; botFineCnt += 1; }
      }
    }
    return { fineSum, edgeSum, lapSum, flatCnt, innerN, centerFineSum, centerCnt, edgeFineSum, edgeCnt, sumAbsGx, sumAbsGy, sumAbsGd1, sumAbsGd2, topFineSum, topFineCnt, botFineSum, botFineCnt };
  };

  let inner = runInnerLoop(false);
  if (inner.innerN === 0) inner = runInnerLoop(true);
  const meanFine = meanOr(inner.fineSum, inner.innerN, 0);
  const meanEdge = meanOr(inner.edgeSum, inner.innerN, 0);
  const meanLap = meanOr(inner.lapSum, inner.innerN, 0);
  // (a picture that was moved, and is hardly larger than what counts as its middle, has no outside to hold that against)
  const small = aside.some(Boolean) && inner.edgeCnt < 0.1 * inner.innerN;
  const centerSharpness = small ? meanFine : meanOr(inner.centerFineSum, inner.centerCnt, meanFine);
  const edgeSharpness = small ? meanFine : meanOr(inner.edgeFineSum, inner.edgeCnt, meanFine);
  const topSharpness = meanOr(inner.topFineSum, inner.topFineCnt, meanFine);
  const botSharpness = meanOr(inner.botFineSum, inner.botFineCnt, meanFine);

  const axisSeamAt = (vertical, a0, a1) => {
    const limit = vertical ? width : height, ortho = vertical ? height : width;
    if (a0 < 2 || a1 > limit - 3) return 0;
    let exSum = 0, hit = 0, valid = 0;
    for (let p = 1; p < ortho - 1; p++) {
      const i0 = vertical ? p * width + a0 : a0 * width + p;
      const i1 = vertical ? p * width + a1 : a1 * width + p;
      const iFlank0 = vertical ? i0 - 2 : (a0 - 2) * width + p;
      const iFlank1 = vertical ? i1 + 2 : (a1 + 2) * width + p;
      const l0 = lumas[i0], l1 = lumas[i1], mid = Math.max(l0, l1);
      const midSat = l0 >= l1 ? sats[i0] : sats[i1], flank = 0.5 * (lumas[iFlank0] + lumas[iFlank1]);
      if (flank <= 0.02) continue;
      valid += 1;
      const ex = Math.max(0, mid - flank);
      exSum += ex;
      if (ex > 0.14 && (midSat < 0.18 || ex > 0.28)) hit += 1;
    }
    const hitFrac = valid > 0 ? hit / valid : 0;
    return hitFrac >= 0.5 ? (exSum / valid) * hitFrac : 0;
  };
  const centerSeam = (vertical) => {
    // (the middle of the picture, where that stands aside)
    const dim = vertical ? width : height, off = Math.round(dim * (vertical ? aside[0] + ownMiddle(dm, aside) : aside[1]));
    let seam = off ? axisSeamAt(vertical, Math.floor(dim / 2) - 1 + off, Math.floor(dim / 2) + off) : axisSeamAt(vertical, Math.max(2, Math.floor(dim / 2) - 1), Math.min(dim - 3, Math.floor(dim / 2)));
    if (seam > 0 && dim >= 16) {
      const q1 = Math.floor(dim / 4) + off, q3 = Math.floor((3 * dim) / 4) + off;
      const qMax = Math.max(axisSeamAt(vertical, q1 - 1, q1), axisSeamAt(vertical, q1, q1 + 1), axisSeamAt(vertical, q3 - 1, q3), axisSeamAt(vertical, q3, q3 + 1));
      if (qMax >= 0.5 * seam && qMax >= 0.08) seam = 0;
    }
    return seam;
  };

  return {
    lumaMean, lumaStd, blackFrac, whiteFrac,
    flatFrac: meanOr(inner.flatCnt, inner.innerN, 1),
    meanEdge, meanFine,
    imgSharpness: meanFine / Math.max(0.015, meanEdge),
    lapSharpness: meanLap / Math.max(0.015, meanEdge),
    centerSharpness, edgeSharpness,
    centerBlurRatio: centerSharpness / Math.max(0.015, edgeSharpness),
    seamScore: Math.max(centerSeam(true), centerSeam(false)),
    bgLuma: bgL, bgSure, satMean, rgMean, ybMean, blockRgb, blockChroma,
    fgCov, inkMass, lumaContrast,
    coreLuma, coreSat, coreCov, coreContrast,
    rimLuma, rimSat, rimCov, rimContrast, rimPeakLuma,
    outerRimLuma, outerRimSat, outerRimCov, outerRimContrast, outerRimPeakLuma,
    borderFgFrac,
    hvAniso: Math.abs(inner.sumAbsGx - inner.sumAbsGy) / Math.max(1e-6, inner.sumAbsGx + inner.sumAbsGy),
    diagAniso: Math.abs(inner.sumAbsGd1 - inner.sumAbsGd2) / Math.max(1e-6, inner.sumAbsGd1 + inner.sumAbsGd2),
    topSharpness, botSharpness,
    topBlurRatio: topSharpness / Math.max(0.015, botSharpness),
    topBlackFrac: meanOr(topBlackCnt, topBandCnt, 0),
    botBlackFrac: meanOr(botBlackCnt, botBandCnt, 0),
  };
}

export function psuToSO21Mat(g) {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const n2 = ar * ar + ai * ai - br * br - bi * bi, k = n2 > 1e-30 ? 1 / Math.sqrt(n2) : 1;
  const a0 = ar * k, a1 = ai * k, b0 = br * k, b1 = bi * k;
  const a2r = a0 * a0 - a1 * a1, a2i = 2 * a0 * a1, b2r = b0 * b0 - b1 * b1, b2i = 2 * b0 * b1;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (a0 * b0 - a1 * b1),
    a2i + b2i, s * (a2r - b2r), 2 * (a0 * b1 + a1 * b0),
    2 * (a0 * b0 + a1 * b1), s * 2 * (a0 * b1 - a1 * b0), a0 * a0 + a1 * a1 + b0 * b0 + b1 * b1,
  ];
}

/** The step of a ball from the view B to the view A: how far the place p of it goes (its middle as it is seen, or the picture's), and the turn. */
function so3StepCenter(A, B, p = [0, 0, 1]) {
  const [q0, q1, q2] = [0, 1, 2].map((i) => B[i] * p[0] + B[3 + i] * p[1] + B[6 + i] * p[2]);
  const rotRad = Math.atan2(
    A[3] * B[0] + A[4] * B[1] + A[5] * B[2] - (A[0] * B[3] + A[1] * B[4] + A[2] * B[5]),
    A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] + A[4] * B[4] + A[5] * B[5],
  );
  return {
    px: A[0] * q0 + A[1] * q1 + A[2] * q2 - p[0],
    py: A[3] * q0 + A[4] * q1 + A[5] * q2 - p[1],
    pz: A[6] * q0 + A[7] * q1 + A[8] * q2,
    ang: turnAngle(A, B),
    rotRad,
  };
}

// The canvas continues behind the controls. Circular charts are centred
// in the available width, while the samples span the full canvas.
// `aside`: how far from there the picture stands, px across and down.
export function discMaskFor(radius, width, height, exponent, fitW = width, aside = MIDDLE) {
  return [radius / width, radius / height, exponent, fitW > 0 ? fitW / (2 * width) : 0.5, ...asideFor(width, height, aside)];
}
const MIDDLE = Object.freeze([0, 0]);
/** Its two numbers in a mask: none, where the picture stands in its usual place. */
const asideFor = (width, height, aside) => (aside?.[0] || aside?.[1] ? [aside[0] / width, aside[1] / height] : []);
/**
 * Is Riemann's sphere so far zoomed in (some thousand times and more) that to the meter it is as good as no ball? Its middle is hundreds of windows away then, and by that place the two pictures that are held against each other were laid
 * beside one another: from a million times on a smooth zoom was a pop, or two, and from a hundred million on nothing was one, a leap neither, for a card had no digits left for the window itself. Such a picture is told by the window's middle,
 * as one past 16 times on the hyperbolic plane is.
 */
export const isVastBall = (kind, chart, Rpx, W, H) => kind === 'E' && asBall(chart) && Rpx > 500 * Math.max(W, H);
/** That disc on this chart, or null where the picture ends at none. Its edge is softer where the picture is a sphere's. */
export const chartDiscMask = (kind, chart, radius, width, height, fitW, aside) => (roundRim(kind, chart)
  ? discMaskFor(radius, width, height, kind === 'S' || asBall(chart) ? 0.5 : 1, fitW, aside) : null);
/** … and of a picture that ends at none: where it stands, and how far it reaches from there (0: it goes on for ever). */
const placeMask = (width, height, aside, reach) => (aside?.[0] || aside?.[1] ? [0, 0, 0, 0.5, ...asideFor(width, height, aside), reach / width, reach / height] : [0, 0, 0]);
/** … and of a figure on the Surface's stage (gl3.js, aside), which a hand can take to the edge of its pane as well. null: it stands in its usual place. */
export const figureMask = (aside) => aside && [0, 0, 0, aside.middle[0] / aside.size[0], ...asideFor(...aside.size, aside.at), aside.r / aside.size[0], aside.r / aside.size[1]];
/** How far aside of its usual place the picture of the pane `disc` stands, px across and down (disc.js, viewOffset). */
export function asideIn(disc) {
  const middle = disc?.cx && (disc.paneMiddle?.() ?? null);
  return middle ? [disc.cx() - middle[0], disc.cy() - middle[1]] : null;
}

/**
 * How far a step E of the plane itself takes the picture of the inverted plane G: Play goes on the plane there, and the ball that all else on that chart turns stands (play-view.js, onInverted). { dx, dy: what stands in the pane's middle, px; rot: by
 * how much it turns there; far: the way of the place that goes farthest, among the pane's middle, sides and corners }. The middle is told by two places a px to its left and right, for infinity itself, which may stand there, is no place of the plane.
 */
function planeStepOn(G, E, W, H) {
  const out = [0, 0, 0], goes = (x, y) => { const at = unprojectEuclid(G, x, y); if (!at?.z) return null; projectEuclidInto(G, eApply(E, at.z), out); const to = [out[0] - x, out[1] - y]; return to.every(Number.isFinite) ? to : null; };
  const a = goes(0.5 * W - 1, 0.5 * H), b = goes(0.5 * W + 1, 0.5 * H), step = { dx: 0, dy: 0, rot: 0, far: 0 };
  if (a && b) { step.dx = 0.5 * (a[0] + b[0]); step.dy = 0.5 * (a[1] + b[1]); const r = Math.atan2(a[1] - b[1], 2 + b[0] - a[0]); step.rot = Math.abs(r) < 1e-5 ? 0 : r; }
  for (const u of [0, 0.5, 1]) for (const v of [0, 0.5, 1]) { const to = u === 0.5 && v === 0.5 ? [step.dx, step.dy] : goes(u * W, v * H); if (to) step.far = Math.max(step.far, Math.hypot(...to)); }
  return step;
}

/**
 * Compute screen-space UV shift and visual flow speedPx across H, E, S charts.
 *   aside, prevAside   how far aside of its usual place the picture stands, and stood in the one before (asideIn): px across and down. A hand took it along, whole, or
 *                      a zoom about a pointer did
 */
export function computeCameraFidelityMotion({
  kind = 'H', chart = 'disc', W = 1, H = 1, fitW = W, Rpx = 0, scaleE = 1, zoom = 1, prevZoom = 1, deep = null, dtSec = 1 / 60,
  uhpAngle = 0, frameAccH = null, frameAccE = null, sphereView = null, prevSphereView = null,
  peircePan = null, prevPeircePan = null, riemannView = null, prevRiemannView = null, ballAt = null,
  ringY = 0, euclidSubtype = 'wallpaper', cellScale = 1, hadSlide = false, slideDelta = 0, aside = null, prevAside = null,
} = {}) {
  const safeW = W > 0 ? W : 1, safeH = H > 0 ? H : 1, safeDt = dtSec > 1e-6 ? dtSec : 1 / 60;
  const safeZoom = zoom > 0 ? zoom : 1, safePrevZoom = prevZoom > 0 ? prevZoom : safeZoom;
  const zoomRatio = safeZoom / safePrevZoom;
  const deepScale = deep ? Math.max(1, deep.scalePx) : 0;
  const effRpx = deepScale > 0 ? deepScale : (Rpx > 0 ? Rpx : 0.47 * Math.min(safeW, safeH) * safeZoom);
  // (a zoom takes what is in the window as far as the window is large, however large the disc is. Until Sat 26 Dec 2026 a pinch was told by the disc's rim: at 15 times as four times as long as it is, and at 16, where
  // the page takes the camera of the depth, as long as it is. So its pace broke off there within one picture, and a step of the light in that picture went for its blur's)
  let dx = 0, dy = 0, rotRad = 0, flowPx = 0, warpScale = 1, turnPx = 0, zoomReach = Math.min(effRpx, Math.hypot(safeW, safeH));
  const vast = isVastBall(kind, chart, effRpx, safeW, safeH), isAside = !deep && !vast && !!(aside?.[0] || aside?.[1]);
  let went = !deep && aside && prevAside ? [aside[0] - prevAside[0], aside[1] - prevAside[1]] : MIDDLE;
  // (so vast a ball: how far what is in the window's middle went in the pane)
  if (vast && ballAt) went = wentAt(Math.log(zoomRatio), ...went, 0.5 * safeW - ballAt[0], 0.5 * safeH - ballAt[1]);
  let own = null;                 // the step of the picture's own middle, where the one that is told is that of the window's
  let reach = kind === 'E' && euclidSubtype === 'rosette' ? effRpx : 0;     // of a picture that ends at no disc: a rosette's, and the ring's

  if (kind === 'H' && deep) {
    // (past 16 times: by what is in the window. Until Fri 25 Dec 2026 it was by the camera's own middle, thousands of px outside of it: a drag of 12 px a picture was told as steps of 4,000 to
    // 13,000, and every one of its pictures for a ghost; and so was a pinch, by a disc as large as the whole. By the rim the camera's own radius is that of the disc unzoomed, whatever the zoom: by that a
    // pinch was told a quarter as long as it is)
    zoomReach = Math.hypot(safeW, safeH);
    const way = frameAccH ? deepStepPx(deep, safeW, safeH, psuToSO21Mat(frameAccH)) : null;
    if (way && way.far > 1e-3) { ({ dx, dy, far: flowPx } = way); rotRad = Math.abs(way.turn) < 1e-5 ? 0 : way.turn; }
  } else if (kind === 'H') {
    if (frameAccH && (Math.abs(frameAccH[1]) + Math.abs(frameAccH[2]) + Math.abs(frameAccH[3]) > 1e-12)) {
      const G = chartGeom(chart, safeW, safeH, uhpAngle, safeZoom, fitW), S = psuToSO21Mat(frameAccH), isRing = isRingGeom(G);
      let p0 = [0, 0, 1];
      if (G.chartId === UHP_ID) { const u0 = unproject(G, G.cx, G.cy); if (u0?.p) p0 = u0.p; }
      const out = projectInto(G, apply(S, p0), [0, 0, 0]);
      // (a tube's ring turns about its own middle, as the flat strips' does, and the plane's middle stands at the top of it: ring-chart.js)
      if (!isRing && Number.isFinite(out[0]) && Number.isFinite(out[1])) { dx = out[0] - G.cx; dy = out[1] - G.cy; }
      const Xv = genLog(frameAccH, safeDt), hypTravelPx = G.chartId === BAND_ID ? bandMaxTravelPx(G, safeW, safeH, Xv, safeDt) : G.chartId === RADIAL_ID ? discMaxTravelPx(G, safeW, safeH, Xv, safeDt) : psuMaxTravel(Xv, safeDt) * effRpx;
      if (G.chartId === UHP_ID) {
        const eps = Math.max(0.5, 0.01 * G.S), ux = unproject(G, G.cx + eps, G.cy);
        if (ux?.p && Number.isFinite(out[0]) && Number.isFinite(out[1])) {
          const qx = projectInto(G, apply(S, ux.p), [0, 0, 0]);
          if (Number.isFinite(qx[0]) && Number.isFinite(qx[1])) {
            const vx = (qx[0] - out[0]) / eps, vy = (qx[1] - out[1]) / eps, localScale = Math.hypot(vx, vy);
            if (Number.isFinite(localScale) && localScale > 0.25 && localScale < 4.0) warpScale = localScale;
            if (Number.isFinite(vx) && Number.isFinite(vy) && localScale > 1e-6) {
              const r = Math.atan2(-vy, vx);
              rotRad = Math.abs(r) < 1e-5 ? 0 : r;
            }
          }
        }
      } else {
        rotRad = isRing ? -G.rn * Math.asinh(S[2]) : Xv.k * safeDt;
      }
      // (of a ring nothing goes farther than what is farthest from its middle in the pane)
      flowPx = isRing ? Math.abs(rotRad) * Math.min(effRpx, cornerFrom(G.cx + (aside?.[0] ?? 0), G.cy + (aside?.[1] ?? 0), safeW, safeH)) : Math.max(Math.hypot(dx, dy), hypTravelPx, Math.abs(rotRad) * effRpx);
    }
  } else if (kind === 'E') {
    const Ge = euclidChartGeom(chart, safeW, safeH, { subtype: euclidSubtype, zoom: safeZoom, scaleE, cellScale, riemannView, fitW });
    if (asBall(chart)) {
      if (riemannView && prevRiemannView) {
        // (the ball's middle, `ballAt`, is far outside a picture that was zoomed in a thousand times about a pointer: what counts is what is in the picture)
        const ball = ballAt ? { ...Ge, cx: ballAt[0], cy: ballAt[1] } : Ge;
        const step = so3StepCenter(riemannView, prevRiemannView, onBall((0.5 * safeW - ball.cx) / Ge.Rpx, (ball.cy - 0.5 * safeH) / Ge.Rpx));
        dx = step.px * Ge.Rpx; dy = -step.py * Ge.Rpx; rotRad = step.rotRad;
        if (isAside) { const mid = so3StepCenter(riemannView, prevRiemannView); own = [mid.px * Ge.Rpx, -mid.py * Ge.Rpx]; }
        flowPx = Math.max(Math.hypot(dx, dy), riemannTurnPx(ball, prevRiemannView, safeW, safeH));
        // In Play a rosette can turn *under* a stationary Riemann
        // sphere. Measure its signed equatorial arc for cadence only.
        // The camera's warp and the centre of the sphere stay fixed.
        if (euclidSubtype === 'rosette' && frameAccE && flowPx < 0.01) {
          turnPx = Math.atan2(frameAccE[1], frameAccE[0]) * Ge.Rpx;
        }
      }
      if (chart === 'inverted' && frameAccE && !eIsId(frameAccE)) {
        const step = planeStepOn(ballAt ? { ...Ge, cx: ballAt[0], cy: ballAt[1] } : Ge, frameAccE, safeW, safeH);
        dx += step.dx; dy += step.dy; rotRad += step.rot; flowPx += step.far;
      }
    } else if (chart === 'ring') {
      const spin = ringSpinMotion({
        txDelta: frameAccE?.[2] || 0,
        ringMid: Ge.ringMid,
        ringKappa: Ge.ringKappa,
        W: safeW,
        H: safeH,
        cx: Ge.cx,
        cy: Ge.cy,
        ringY,
      });
      rotRad = spin.rotRad; flowPx = spin.flowPx; reach = effRpx;
    } else if (frameAccE) {
      const aSigned = Math.atan2(frameAccE[1] || 0, frameAccE[0] || 1);
      rotRad = aSigned;
      const sc = chart === 'proj' ? Ge.originScale : (scaleE > 0 ? scaleE : Ge.scaleE);
      dx = (frameAccE[2] || 0) * sc; dy = -(frameAccE[3] || 0) * sc;
      const travelPx = eMaxTravelPx(eLog(frameAccE, safeDt), safeDt, safeW, safeH, safeW * 0.5, safeH * 0.5, sc);
      flowPx = Math.max(Math.hypot(dx, dy), travelPx, Math.abs(aSigned) * effRpx);
    }
  } else if (kind === 'S') {
    const Gs = sphereChartGeom(chart, safeW, safeH, peircePan, safeZoom, fitW);
    let panDx = 0, panDy = 0, rotPx = 0;
    if (isSheetChart(chart) && peircePan && prevPeircePan) {
      const [dux, duy] = sheetStep(chart, prevPeircePan, peircePan);
      panDx = dux * Gs.S; panDy = -duy * Gs.S;
    }
    if (sphereView && prevSphereView) {
      const step = so3StepCenter(sphereView, prevSphereView);
      const s = Gs.chartId === STEREO_ID
        ? (Gs.S / Math.max(0.25, 1 + step.pz))
        : Gs.chartId === PROJDISC_ID
          ? (Gs.Rpx / Math.max(0.25, 1 + step.pz))
          : (Gs.chartId === LAMBERT_ID || isSheetChart(chart))
            ? Gs.originScale
            : Gs.Rpx;
      dx = panDx + step.px * s; dy = panDy - step.py * s; rotRad = step.rotRad; rotPx = step.ang * effRpx;
    } else { dx = panDx; dy = panDy; }
    flowPx = Math.max(Math.hypot(dx, dy), rotPx);
  }

  const zoomPx = Math.abs(Math.log(Math.max(0.25, zoomRatio))) * Math.max(400, zoomReach);
  // (a slider's step goes by the picture's radius, which is not that of the inverted plane's ball)
  const slidePx = hadSlide ? Math.max(10, Math.max(0, slideDelta) * Math.max(200, kind === 'E' && chart === 'inverted' ? effRpx / FLAT_BALL : effRpx)) : 0;
  // A centred spin has no heading at the centre. Retain the sign of
  // travel along the rim. Do not infer a spin from a mixed pan.
  if (!turnPx && rotRad && dx * dx + dy * dy < 1e-4) turnPx = Math.sign(rotRad) * flowPx;
  // (of a zoom about a pointer the way of the middle is a part. The whole picture that a hand takes along goes as far as a slide would)
  if (zoomRatio === 1) flowPx += Math.hypot(...went);
  const speedPx = flowPx + zoomPx + slidePx;
  const rawWarpZoom = zoomRatio * warpScale;
  const warpZoom = Number.isFinite(rawWarpZoom) && rawWarpZoom > 0.05 && rawWarpZoom < 20 ? rawWarpZoom : zoomRatio;
  return {
    shiftUv: [Number.isFinite(dx) ? dx / safeW : 0, Number.isFinite(dy) ? -dy / safeH : 0],
    // (what a mask goes by, whose way runs out from the picture's middle to its rim)
    ...(own && { ownShiftUv: [own[0] / safeW, -own[1] / safeH] }),
    // (how far that middle went in its pane, across and up)
    wentUv: [went[0] / safeW, -went[1] / safeH],
    turnPx: Number.isFinite(turnPx) ? turnPx : 0,
    rotRad: Number.isFinite(rotRad) ? rotRad : 0,
    // (such a view ends at no circle. Until Sat 26 Dec 2026 the pictures of one by the rim were compared within the disc unzoomed alone, and as if the hand's way ran out towards its edge)
    discMask: deep || vast ? [0, 0, 0] : chartDiscMask(kind, chart, effRpx, safeW, safeH, fitW, aside) || placeMask(safeW, safeH, aside, reach),
    zoomRatio, warpZoom,
    zoomPx: Number.isFinite(zoomPx) ? zoomPx : 0,
    speedPx: Number.isFinite(speedPx) ? speedPx : 0,
    flowPx: Number.isFinite(flowPx) ? flowPx : 0,
  };
}

const hasUv = (pt) => pt && Number.isFinite(pt.u) && Number.isFinite(pt.v);

/** A point of the canvas as bottom-up UVs, or null where it has none or lies at the margins or beyond them. */
function insideUv(at, W, H) {
  if (!Number.isFinite(at[0]) || !Number.isFinite(at[1])) return null;
  const u = at[0] / W, v = 1 - at[1] / H;
  return (u >= 0.005 && u <= 0.995 && v >= 0.005 && v <= 0.995) ? { u, v } : null;
}

/**
 * Transport bottom-up WebGL UVs `{ u, v }` by one camera step across H, E, or S charts.
 * Returns null entries for points that leave the chart domain or viewport margins.
 */
export function transportChartPoints({
  points = [], kind = 'H', chart = 'disc', W = 1, H = 1, fitW = W, scaleE = 1, zoom = 1, prevZoom = 1,
  uhpAngle = 0, frameAccH = null, frameAccE = null, sphereView = null, prevSphereView = null,
  peircePan = null, prevPeircePan = null, riemannView = null, prevRiemannView = null,
  euclidSubtype = 'wallpaper', cellScale = 1, aside = null, prevAside = null,
} = {}) {
  if (!Array.isArray(points) || !points.length) return [];
  // (where the picture stands in its pane, and stood)
  const [panX, panY] = aside ?? MIDDLE, [wasX, wasY] = prevAside ?? aside ?? MIDDLE;
  const safeW = W > 0 ? W : 1, safeH = H > 0 ? H : 1;
  const safeZoom = zoom > 0 ? zoom : 1, safePrevZoom = prevZoom > 0 ? prevZoom : safeZoom;
  const outBuf = [0, 0, 0];

  if (kind === 'H') {
    const Gprev = chartGeom(chart, safeW, safeH, uhpAngle, safePrevZoom, fitW, wasX, wasY);
    const Gcurr = chartGeom(chart, safeW, safeH, uhpAngle, safeZoom, fitW, panX, panY);
    const hasH = Boolean(frameAccH && (Math.abs(frameAccH[1]) + Math.abs(frameAccH[2]) + Math.abs(frameAccH[3]) > 1e-12));
    const S = hasH ? psuToSO21Mat(frameAccH) : null;
    return points.map((pt) => {
      if (!hasUv(pt)) return null;
      const u0 = unproject(Gprev, pt.u * safeW, (1 - pt.v) * safeH);
      if (!u0?.p) return null;
      const pNext = S ? apply(S, u0.p) : u0.p;
      projectInto(Gcurr, pNext, outBuf);
      return insideUv(outBuf, safeW, safeH);
    });
  }

  if (kind === 'S') {
    const GsPrev = sphereChartGeom(chart, safeW, safeH, prevPeircePan || peircePan, safePrevZoom, fitW, wasX, wasY);
    const GsCurr = sphereChartGeom(chart, safeW, safeH, peircePan, safeZoom, fitW, panX, panY);
    const hasRot = Boolean(sphereView && prevSphereView);
    const A = sphereView, B = prevSphereView;
    return points.map((pt) => {
      if (!hasUv(pt)) return null;
      const u0 = unprojectSphere(GsPrev, pt.u * safeW, (1 - pt.v) * safeH);
      if (!u0?.p) return null;
      let pNext = u0.p;
      if (hasRot) {
        const w0 = B[0] * pNext[0] + B[3] * pNext[1] + B[6] * pNext[2];
        const w1 = B[1] * pNext[0] + B[4] * pNext[1] + B[7] * pNext[2];
        const w2 = B[2] * pNext[0] + B[5] * pNext[1] + B[8] * pNext[2];
        pNext = [
          A[0] * w0 + A[1] * w1 + A[2] * w2,
          A[3] * w0 + A[4] * w1 + A[5] * w2,
          A[6] * w0 + A[7] * w1 + A[8] * w2,
        ];
      }
      if (GsCurr.chartId === GLOBE_ID && pNext[2] < 0.08) return null;
      projectSphereInto(GsCurr, pNext, outBuf);
      return insideUv(outBuf, safeW, safeH);
    });
  }

  if (kind === 'E') {
    const GePrev = euclidChartGeom(chart, safeW, safeH, {
      subtype: euclidSubtype, zoom: safePrevZoom, scaleE, cellScale,
      riemannView: prevRiemannView || riemannView, fitW, panX: wasX, panY: wasY,
    });
    const GeCurr = euclidChartGeom(chart, safeW, safeH, {
      subtype: euclidSubtype, zoom: safeZoom, scaleE, cellScale, riemannView, fitW, panX, panY,
    });
    return points.map((pt) => {
      if (!hasUv(pt)) return null;
      const u0 = unprojectEuclid(GePrev, pt.u * safeW, (1 - pt.v) * safeH);
      if (!u0?.z) return null;
      const wNext = frameAccE ? eApply(frameAccE, u0.z) : u0.z;
      projectEuclidInto(GeCurr, wNext, outBuf);
      return insideUv(outBuf, safeW, safeH);
    });
  }

  return points.map((pt) => (hasUv(pt) ? { u: pt.u, v: pt.v } : null));
}

const SRGB_TO_LIN = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Decode linearized relative luminance from one sRGB RGBA8 pixel (e.g. WebGL backbuffer readback). */
export function decodeSrgbLuma(bytes, pixelIdx) {
  if (!bytes || pixelIdx < 0) return 0;
  const o = pixelIdx * 4;
  if (o + 3 >= bytes.length || bytes[o + 3] === 0) return 0;
  return 0.2126 * SRGB_TO_LIN[bytes[o]] + 0.7152 * SRGB_TO_LIN[bytes[o + 1]] + 0.0722 * SRGB_TO_LIN[bytes[o + 2]];
}

/**
 * Filter 128 distributed backbuffer rim survey taps (32 x 4 RGBA8) down to separated
 * unsaturated foreground hits in `[minLuma, maxLuma]` linear luminance, preferring `[0.32, 0.62]`.
 */
export function extractBackbufferSurveyHits(bytes, tapUvs, { maxOut = 16, minLuma = 0.28, maxLuma = 0.74, minDistUv = 0.025 } = {}) {
  const out = [];
  if (!bytes || !Array.isArray(tapUvs) || !tapUvs.length) return out;
  const n = Math.min(tapUvs.length, Math.floor(bytes.length / 4));
  const cands = [];
  for (let i = 0; i < n; i++) {
    const pt = tapUvs[i];
    if (!hasUv(pt)) continue;
    const l = decodeSrgbLuma(bytes, i);
    if (l >= minLuma && l <= maxLuma) cands.push({ u: pt.u, v: pt.v, l });
  }
  const band = (l) => (l >= 0.32 && l <= 0.62 ? 0 : (l > 0.62 ? 1 : 2));
  cands.sort((a, b) => band(a.l) - band(b.l) || Math.abs(a.l - 0.45) - Math.abs(b.l - 0.45));
  for (const c of cands) {
    if (out.every((s) => Math.hypot(s.u - c.u, s.v - c.v) >= minDistUv)) {
      out.push({ u: c.u, v: c.v, initLuma: c.l });
      if (out.length >= maxOut) break;
    }
  }
  return out;
}

/** Measure linear peak luminance, min luminance, and 4x4 grid peak offset for `count` stars packed horizontally in a 32 x 4 RGBA8 backbuffer readback. */
export function measureBackbufferStarPatches(bytes, count, strideW = 32, side = 4) {
  const out = [];
  if (!bytes || !(count > 0) || bytes.length < strideW * side * 4) return out;
  const maxStars = Math.min(count, Math.floor(strideW / side));
  for (let s = 0; s < maxStars; s++) {
    const xBase = s * side;
    let max1 = 0, min1 = Infinity, bestPx = (side - 1) * 0.5, bestPy = (side - 1) * 0.5, valid = 0;
    for (let py = 0; py < side; py++) {
      for (let px = 0; px < side; px++) {
        const idx = py * strideW + xBase + px;
        if (bytes[idx * 4 + 3] === 0) continue;
        valid++;
        const l = decodeSrgbLuma(bytes, idx);
        if (l < min1) min1 = l;
        if (l > max1) {
          max1 = l; bestPx = px; bestPy = py;
        }
      }
    }
    const low = valid > 0 ? min1 : 0;
    out.push({
      valid: valid > 0,
      maxLuma: max1,
      minLuma: low,
      contrast: Math.max(0, max1 - low),
      peakLuma: max1,
      dxGrid: bestPx - (side - 1) * 0.5,
      dyGrid: bestPy - (side - 1) * 0.5,
    });
  }
  return out;
}

export const CADENCE_STALE_DIFF = 0.0010;
export const CADENCE_DROP_RATIO = 0.72;

export const CADENCE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCurr;
uniform sampler2D uPrev;
uniform vec2 uShiftUv;
uniform float uZoomRatio;
uniform vec4 uDiscMask;
uniform vec4 uAside;
uniform float uRotRad;
uniform float uAspect;
out vec4 o;
void main() {
  float invZoom = 1.0 / max(0.05, uZoomRatio);
  float cRot = cos(uRotRad), sRot = sin(uRotRad), asp = max(0.05, uAspect);
  vec2 centre = vec2(uDiscMask.w > 0.0 ? uDiscMask.w : 0.5, 0.5);
  float sumAll = 0.0, cntAll = 0.0;
  float sumCenter = 0.0, cntCenter = 0.0;
  float sumOuter = 0.0, cntOuter = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      vec2 at = (vec2(float(ix), float(iy)) + 0.5) / 16.0;
      vec2 uv = at - uAside.xy;
      vec2 shift = uShiftUv;
      bool inCenter = false;
      if (uDiscMask.x > 0.0 && uDiscMask.y > 0.0) {
        vec2 q = (uv - centre) / uDiscMask.xy;
        float q2 = dot(q, q);
        if (q2 > 0.88) continue;
        float wFlow = max(0.0, 1.0 - q2);
        shift *= (uDiscMask.z < 0.75 ? sqrt(wFlow) : wFlow);
        inCenter = q2 <= 0.25;
      } else {
        vec2 dc = uv - vec2(0.5);
        inCenter = dot(dc, dc) <= 0.09;
      }
      vec2 dp = uv - centre;
      if (abs(uRotRad) > 1e-5) {
        dp.x *= asp;
        dp = vec2(cRot * dp.x + sRot * dp.y, -sRot * dp.x + cRot * dp.y);
        dp.x /= asp;
      }
      vec2 prevUv = centre + (dp - shift) * invZoom + uAside.zw;
      if (prevUv.x < 0.015 || prevUv.x > 0.985 || prevUv.y < 0.015 || prevUv.y > 0.985) continue;
      vec4 c = textureLod(uCurr, at, 0.0);
      vec4 p = textureLod(uPrev, prevUv, 0.0);
      vec4 d = abs(c - p);
      float diff = (d.r + d.g + d.b + 0.5 * d.a) / 3.5;
      sumAll += diff; cntAll += 1.0;
      if (inCenter) { sumCenter += diff; cntCenter += 1.0; }
      else { sumOuter += diff; cntOuter += 1.0; }
    }
  }
  if (cntAll <= 0.0) { o = vec4(0.0); return; }
  float wholeDiff = sumAll / cntAll;
  float centerDiff = cntCenter > 0.0 ? sumCenter / cntCenter : wholeDiff;
  float outerDiff = cntOuter > 0.0 ? sumOuter / cntOuter : wholeDiff;
  o = vec4(clamp(wholeDiff * 16.0, 0.0, 1.0), clamp(centerDiff * 16.0, 0.0, 1.0), clamp(outerDiff * 16.0, 0.0, 1.0), clamp(cntAll / 256.0, 0.0, 1.0));
}`;

/** Decode a 1D RGBA8 cadence burst readback into normalized per-interval diff samples. */
export function decodeCadenceBurstBytes(bytes, metaList = []) {
  if (!bytes || bytes.length < 4) return [];
  const n = Math.min(Math.floor(bytes.length / 4), Array.isArray(metaList) ? metaList.length : Math.floor(bytes.length / 4));
  const out = [];
  for (let i = 0; i < n; i++) {
    const off = i * 4;
    const m = (Array.isArray(metaList) && metaList[i]) ? metaList[i] : {};
    out.push({
      ...m,
      wholeDiff: bytes[off] / (255 * 16),
      centerDiff: bytes[off + 1] / (255 * 16),
      outerDiff: bytes[off + 2] / (255 * 16),
      validFrac: bytes[off + 3] / 255,
    });
  }
  return out;
}

// One sample of a picture's pace. A stopped one says nothing of it.
export const sampleStopped = (s) => !s || s.paused || s.running === false;
/** The time it stands for, in ms: its own, or `other` where it has none, within bounds. */
export const sampleMs = (s, other) => clampVal(Number.isFinite(s.dtMs) && s.dtMs > 0 ? s.dtMs : other, 4, 250);
/** Is the finer child of the picture the one that shows (faded in by half or more)? */
export const childShows = (s) => Boolean(s.childActive) && (s.childBlend === undefined || s.childBlend >= 0.5);
/**
 * How many steps of a fluid the picture is on: those of the finer child where that shows. But a ball's child leaves much of the picture to the ball's own ink, and so
 * the picture is as new as the older of the two. (Until Mon 28 Dec 2026 the child's went for both: with the ball at 12 pictures a second about a child at 60 this said "full")
 */
export const stepsOf = (s) => (!(childShows(s) && Number.isFinite(s.childSteps)) ? s.steps : s.source === 'fluid-s' && Number.isFinite(s.steps) ? Math.min(s.steps, s.childSteps) : s.childSteps);
export const sampleMoves = (s) => Boolean(s.moving || s.zooming || (Number.isFinite(s.speedPx) && s.speedPx >= 0.15));
const hasPixels = (s, minValidFrac) => Number.isFinite(s.wholeDiff) && (s.validFrac === undefined || s.validFrac >= minValidFrac);

/** Fresh pictures a second, or null where none was counted; and the word for a pace of `ratio` fresh pictures to a frame. */
export const freshFps = (frames, fresh, ms) => (frames > 0 && ms > 0 ? (1000 * fresh) / ms : null);
export const subRateOf = (frames, still, drop, ratio) => (frames === 0 ? null
  : still ? 'still'
  : !drop ? 'full'
  : ratio <= 0.32 ? 'quarter'
  : ratio <= 0.62 ? 'half'
  : 'reduced');

/**
 * Summarize per-frame picture freshness/cadence from GPU diff samples and/or step clocks.
 * Distinguishes 60 Hz live frames from 30/15 Hz repeated-frame cadences while ignoring
 * completely still/paused/unseeded scenes.
 */
export function summarizeCadenceSamples(samples, opts = {}) {
  const list = Array.isArray(samples) ? samples : [];
  const staleThresh = Number.isFinite(opts.staleDiff) && opts.staleDiff > 0 ? opts.staleDiff : CADENCE_STALE_DIFF;
  const dropRatio = Number.isFinite(opts.dropRatio) && opts.dropRatio > 0 ? opts.dropRatio : CADENCE_DROP_RATIO;
  const minValidFrac = Number.isFinite(opts.minValidFrac) ? opts.minValidFrac : 0.20;
  const dts = [];
  let peakWholeDiff = 0, peakCenterDiff = 0;
  for (const s of list) {
    if (sampleStopped(s)) continue;
    if (Number.isFinite(s.dtMs) && s.dtMs >= 4 && s.dtMs <= 250) dts.push(s.dtMs);
    if (hasPixels(s, minValidFrac)) {
      if (s.wholeDiff > peakWholeDiff) peakWholeDiff = s.wholeDiff;
      if (Number.isFinite(s.centerDiff) && s.centerDiff > peakCenterDiff) peakCenterDiff = s.centerDiff;
    }
  }
  dts.sort((a, b) => a - b);
  const medianDt = dts.length ? dts[dts.length >> 1] : 16.67;
  const displayHz = Number.isFinite(opts.displayHz) && opts.displayHz > 0
    ? opts.displayHz
    : clampVal(1000 / Math.max(4, medianDt), 20, 240);

  let frames = 0, freshFrames = 0, staleFrames = 0, totalMs = 0, curStale = 0, maxStaleRun = 0;
  let parentFrames = 0, parentFreshFrames = 0, parentTotalMs = 0;
  let childFrames = 0, childFreshFrames = 0, childTotalMs = 0;
  let pixelFrames = 0, pixelFreshFrames = 0, pixelTotalMs = 0;
  let hasExplicitStepDrop = false, hasMovingRun = false;

  for (const s of list) {
    if (sampleStopped(s)) continue;
    const dt = sampleMs(s, medianDt);
    const hasSteps = Number.isFinite(s.steps), hasChildSteps = childShows(s) && Number.isFinite(s.childSteps);
    const isMoving = sampleMoves(s);
    if (isMoving) hasMovingRun = true;

    let pixelFresh = null;
    if (hasPixels(s, minValidFrac)) {
      const childDom = childShows(s) && Number.isFinite(s.centerDiff);
      const metric = childDom ? (isMoving ? Math.max(s.wholeDiff, s.centerDiff) : s.centerDiff) : s.wholeDiff;
      const peakMetric = childDom ? Math.max(peakWholeDiff, peakCenterDiff) : peakWholeDiff;
      const thresh = isMoving ? Math.max(staleThresh, 0.10 * peakMetric) : staleThresh;
      pixelFresh = metric >= thresh;
      pixelFrames++;
      pixelTotalMs += dt;
      if (pixelFresh) pixelFreshFrames++;
    }

    if (hasSteps) {
      parentFrames++;
      parentTotalMs += dt;
      if (s.steps > 0) parentFreshFrames++;
    }
    if (hasChildSteps) {
      childFrames++;
      childTotalMs += dt;
      if (s.childSteps > 0) childFreshFrames++;
    }

    let fresh = null;
    if (typeof s.changed === 'boolean') {
      fresh = s.changed;
    } else if (hasChildSteps || hasSteps) {
      fresh = stepsOf(s) > 0;
      if (!fresh) hasExplicitStepDrop = true;
      if (pixelFresh === false && !isMoving) fresh = false;
    } else if (pixelFresh !== null) {
      fresh = pixelFresh;
    }
    if (fresh === null) continue;

    frames++;
    totalMs += dt;
    if (fresh) {
      freshFrames++;
      curStale = 0;
    } else {
      staleFrames++;
      curStale++;
      if (curStale > maxStaleRun) maxStaleRun = curStale;
    }
  }

  const cadenceRatio = frames > 0 ? freshFrames / frames : 1;
  const effectiveFps = freshFps(frames, freshFrames, totalMs);
  const parentStaleFrames = parentFrames - parentFreshFrames;
  const parentEffectiveFps = freshFps(parentFrames, parentFreshFrames, parentTotalMs);
  const childStaleFrames = childFrames - childFreshFrames;
  const childEffectiveFps = freshFps(childFrames, childFreshFrames, childTotalMs);
  const pixelStaleFrames = pixelFrames - pixelFreshFrames;
  const pixelEffectiveFps = freshFps(pixelFrames, pixelFreshFrames, pixelTotalMs);

  const hasEvidenceOfLife = freshFrames >= 1 || (hasExplicitStepDrop && (hasMovingRun || parentFreshFrames >= 1 || childFreshFrames >= 1));
  const dropByOverall = frames >= 6 && staleFrames >= 2 && hasEvidenceOfLife && effectiveFps !== null && effectiveFps <= displayHz * dropRatio;
  const dropByChild = childFrames >= 6 && childStaleFrames >= 2 && (childFreshFrames >= 1 || hasMovingRun) && childEffectiveFps !== null && childEffectiveFps <= displayHz * dropRatio;
  const cadenceDrop = Boolean(dropByOverall || dropByChild);
  const subRate = subRateOf(frames, freshFrames === 0 && !hasExplicitStepDrop, cadenceDrop, cadenceRatio);

  return {
    frames,
    freshFrames,
    staleFrames,
    cadenceRatio,
    effectiveFps,
    displayHz,
    maxStaleRun,
    subRate,
    cadenceDrop,
    parentFrames,
    parentFreshFrames,
    parentStaleFrames,
    parentEffectiveFps,
    childFrames,
    childFreshFrames,
    childStaleFrames,
    childEffectiveFps,
    pixelFrames,
    pixelFreshFrames,
    pixelStaleFrames,
    pixelEffectiveFps,
  };
}
