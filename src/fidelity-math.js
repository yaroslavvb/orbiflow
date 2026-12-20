// fidelity-math.js — Pure GLSL shader sources, CPU pixel/ghosting analysis, and camera motion math.

import { SCENE_FRINGE_GLSL } from './scene-fringe.js';
import { isRadialChart } from './radial-chart.js';
import { SCENE_BANDS_GLSL } from './jet-bands.js';
import { chartGeom, projectInto, unproject, BAND_ID } from './chart.js';
import { bandMaxTravelPx } from './chain-gl-geom.js';
import { sphereChartGeom, isSphereDiscChart, wrapPeirceDelta, projectSphereInto, unprojectSphere } from './sphere-chart.js';
import { euclidChartGeom, projectEuclidInto, unprojectEuclid } from './euclid-chart.js';
import { apply } from './hyp.js';
import { genLog, psuMaxTravel, eLog, eMaxTravelPx, eApply } from './vendor/motion/motion-60hz.js';
import { GAP_SEEN_PX, exposureGhost, ringSpinMotion } from './ghost-model.js';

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
uniform float uRotRad;
uniform float uAspect;
out vec4 o;
void main() {
  ivec2 base = ivec2(floor(gl_FragCoord.xy)) * 16;
  float invZoom = 1.0 / max(0.05, uZoomRatio), cRot = cos(uRotRad), sRot = sin(uRotRad), asp = max(0.05, uAspect);
  // UHP only, one extra row. The top and bottom 1/16 of the picture each get four looks across.
  // Compare mean fine contrast of the same patch, transported as below. A texture scrolling across
  // the strip keeps its contrast even as individual pixels change. Keep both signs through MAX blending.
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
  float sumL2 = 0.0, sumHF2 = 0.0, sumFine2 = 0.0, count = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      vec2 uv = (vec2(base) + vec2(float(ix), float(iy)) + 0.5) / 64.0;
      vec2 shift = uShiftUv;
      if (uDiscMask.x > 0.0 && uDiscMask.y > 0.0) {
        vec2 q = (uv - centre) / uDiscMask.xy;
        float q2 = dot(q, q);
        if (q2 > 0.88) continue;
        float wFlow = max(0.0, 1.0 - q2);
        shift *= (uDiscMask.z < 0.75 ? sqrt(wFlow) : wFlow);
      }
      vec2 dp = uv - centre;
      if (abs(uRotRad) > 1e-5) {
        dp.x *= asp;
        dp = vec2(cRot * dp.x + sRot * dp.y, -sRot * dp.x + cRot * dp.y);
        dp.x /= asp;
      }
      vec2 prevUv = centre + (dp - shift) * invZoom;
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
out vec4 o;
${SCENE_FRINGE_GLSL}
${SCENE_BANDS_GLSL}
void main() {
  // The first four rows are always ordinary spatial statistics. A
  // separate viewport packs four luminance samples per RGBA texel, from
  // the fluid scene before labels, controls and overlays.
  if (gl_FragCoord.y >= 4.0) {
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
      o = vec4(textureLod(uCurr, 0.5 + grid * uDyeScale.zw, 0.0).rgb, ridge);
      return;
    }
    int y = int(gl_FragCoord.y) - 4, patchId = y / 16;
    vec2 center = 0.5 + (vec2(patchId % 4, patchId / 4) - 1.5) * uDyeScale.zw;
    vec4 luma;
    for (int i = 0; i < 4; i++) {
      vec2 local = vec2(int(gl_FragCoord.x) * 4 + i, y % 16) - 7.5;
      vec3 c = textureLod(uCurr, center + local * uDyeScale.xy, 0.0).rgb;
      luma[i] = dot(c, vec3(0.2126, 0.7152, 0.0722));
    }
    o = luma;
    return;
  }
  ivec2 base = ivec2(floor(gl_FragCoord.xy)) * 16;
  float sumL = 0.0, sumE = 0.0, sumF = 0.0, flatSum = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      vec4 c = texelFetch(uCurr, base + ivec2(ix, iy), 0);
      sumL += c.r; sumE += c.g; sumF += c.b;
      if (c.b < 0.015 || (c.r > 0.90 && c.b < 0.025)) flatSum += 1.0;
    }
  }
  o = vec4(clamp(vec4(sumL, sumE, sumF, flatSum) / 256.0, 0.0, 1.0));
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
  const t = clampVal((step - 1.5) / 7.5, 0, 1);
  const sepVis = t * t * (3 - 2 * t);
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
  const grade = score >= 0.70 ? 'severe' : score >= 0.40 ? 'moderate' : score >= 0.15 ? 'mild' : 'none';
  return {
    score, grade, stepPx: step, stepArcmin, copies, mprtBlurPx: step, velPxPerSec, velDegPerSec,
    shutterActive, shutterAtten, combTerm, drawHz: effHz,
    leakScore: leak ? leak.score : 0, leakJnd: leak ? leak.jnd : 0, follow: leak ? leak.follow : null, exposureSteps: exposed ? effSteps : 0,
    screenHz: Number.isFinite(screenHz) && screenHz > 0 ? screenHz : effHz,
    dpr: Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
  };
}

/** Analyze an RGBA pixel buffer for empirical sharpness, blank/white screens, seams, and appearance descriptors. */
export function analyzePixelGrid(rgbaBytes, w, h, opts = {}) {
  const width = Math.max(4, Math.floor(Number(w) || 0));
  const height = Math.max(4, Math.floor(Number(h) || 0));
  if (!rgbaBytes || rgbaBytes.length < width * height * 4) return null;
  const dm = Array.isArray(opts?.discMask) && Number.isFinite(opts.discMask[0]) && Number.isFinite(opts.discMask[1]) && opts.discMask[0] > 0 && opts.discMask[1] > 0 ? opts.discMask : null;
  const centreX = dm?.[3] ?? 0.5;
  const flipY = Boolean(opts?.flipY), n = width * height;
  const lumas = new Float32Array(n), sats = new Float32Array(n);
  const validMask = dm ? new Uint8Array(n) : null, validLumaBuf = new Float32Array(n);
  const blkSumRgb = new Float32Array(48), blkCnt = new Uint16Array(16), blkAllRgb = new Float32Array(48), blkAllCnt = new Uint16Array(16);
  let validCnt = 0, sumL = 0, sumSat = 0, sumRg = 0, sumYb = 0, blackCnt = 0, whiteCnt = 0;
  let allSumL = 0, allSumSat = 0, allSumRg = 0, allSumYb = 0, allBlackCnt = 0, allWhiteCnt = 0;

  for (let y = 0; y < height; y++) {
    const srcRow = (flipY ? (height - 1 - y) : y) * width, dstRow = y * width;
    const v = (y + 0.5) / height, by = Math.min(3, Math.floor((y * 4) / height));
    for (let x = 0; x < width; x++) {
      const idx = dstRow + x, o = (srcRow + x) * 4;
      const r = rgbaBytes[o], g = rgbaBytes[o + 1], b = rgbaBytes[o + 2];
      const rf = r / 255, gf = g / 255, bf = b / 255;
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = (maxC - minC) / 255, rg = rf - gf, yb = 0.5 * (rf + gf) - bf;
      const bi = by * 4 + Math.min(3, Math.floor((x * 4) / width)), bo = bi * 3;
      lumas[idx] = l; sats[idx] = sat;
      allSumL += l; allSumSat += sat; allSumRg += rg; allSumYb += yb;
      blkAllRgb[bo] += rf; blkAllRgb[bo + 1] += gf; blkAllRgb[bo + 2] += bf; blkAllCnt[bi] += 1;
      if (l < 0.03) allBlackCnt += 1;
      if (l > 0.94) allWhiteCnt += 1;

      const inMask = !dm || Math.hypot(((x + 0.5) / width - centreX) / dm[0], (v - 0.5) / dm[1]) <= 0.98;
      if (inMask) {
        if (dm) validMask[idx] = 1;
        validLumaBuf[validCnt++] = l;
        sumL += l; sumSat += sat; sumRg += rg; sumYb += yb;
        blkSumRgb[bo] += rf; blkSumRgb[bo + 1] += gf; blkSumRgb[bo + 2] += bf; blkCnt[bi] += 1;
        if (l < 0.03) blackCnt += 1;
        if (l > 0.94) whiteCnt += 1;
      }
    }
  }

  const useValid = !dm || validCnt > 0, effCnt = useValid ? validCnt : n;
  const lumaMean = (useValid ? sumL : allSumL) / effCnt, satMean = (useValid ? sumSat : allSumSat) / effCnt;
  const rgMean = (useValid ? sumRg : allSumRg) / effCnt, ybMean = (useValid ? sumYb : allSumYb) / effCnt;
  const blackFrac = (useValid ? blackCnt : allBlackCnt) / effCnt, whiteFrac = (useValid ? whiteCnt : allWhiteCnt) / effCnt;
  const blockRgb = new Float32Array(48), blockChroma = new Float32Array(32);
  for (let bi = 0; bi < 16; bi++) {
    const bo = bi * 3, co = bi * 2;
    const cnt = (useValid && blkCnt[bi] > 0) ? blkCnt[bi] : blkAllCnt[bi];
    const src = (useValid && blkCnt[bi] > 0) ? blkSumRgb : blkAllRgb;
    if (cnt > 0) {
      const mr = src[bo] / cnt, mg = src[bo + 1] / cnt, mb = src[bo + 2] / cnt;
      blockRgb[bo] = mr; blockRgb[bo + 1] = mg; blockRgb[bo + 2] = mb;
      blockChroma[co] = mr - mg; blockChroma[co + 1] = 0.5 * (mr + mg) - mb;
    }
  }

  let varL = 0;
  for (let i = 0; i < n; i++) {
    if (dm && useValid && validMask[i] === 0) continue;
    const d = lumas[i] - lumaMean;
    varL += d * d;
  }
  const lumaStd = Math.sqrt(varL / effCnt);
  const sortedL = (useValid ? validLumaBuf.subarray(0, validCnt) : lumas).slice().sort();
  const bgPct = lumaMean < 0.5 ? 0.15 : 0.85;
  const bgL = sortedL.length > 0 ? sortedL[Math.min(sortedL.length - 1, Math.max(0, Math.floor((sortedL.length - 1) * bgPct)))] : lumaMean;

  const topBandEnd = height / 3, botBandStart = (2 * height) / 3;
  let fgCnt = 0, inkMassSum = 0, coreL = 0, coreS = 0, coreFg = 0, coreCnt = 0;
  let rimL = 0, rimS = 0, rimFg = 0, rimCnt = 0, outerRimL = 0, outerRimS = 0, outerRimFg = 0, outerRimCnt = 0;
  let topBandCnt = 0, topBlackCnt = 0, botBandCnt = 0, botBlackCnt = 0;
  const borderLumas = [], borderSats = [], rimLumas = [], outerRimLumas = [];

  for (let y = 0; y < height; y++) {
    const rowOff = y * width, v = (y + 0.5) / height, inTop = y < topBandEnd, inBot = y >= botBandStart, isBorderY = y === 0 || y === height - 1;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x, l = lumas[idx], sat = sats[idx], absDiff = Math.abs(l - bgL);
      const fgW = Math.max(0, Math.min(1, (Math.max(absDiff, sat) - 0.08) / 0.08)), isFg = fgW > 0;
      if (!dm || !useValid || validMask[idx] === 1) {
        inkMassSum += absDiff; fgCnt += fgW;
        if (inTop) { topBandCnt += 1; if (l < 0.03) topBlackCnt += 1; }
        if (inBot) { botBandCnt += 1; if (l < 0.03) botBlackCnt += 1; }
      }
      const u = (x + 0.5) / width;
      const q = dm ? Math.hypot((u - centreX) / dm[0], (v - 0.5) / dm[1]) : Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      if ((isBorderY || x === 0 || x === width - 1) && (!dm || q > 1.02)) { borderLumas.push(l); borderSats.push(sat); }
      if (q < 0.65) {
        coreL += l; coreS += sat; if (isFg) coreFg += 1; coreCnt += 1;
      } else if (q >= 0.70 && q <= (dm ? 0.98 : 0.96)) {
        rimL += l; rimS += sat; if (isFg) rimFg += 1; rimCnt += 1; rimLumas.push(l);
        if (q >= 0.82) { outerRimL += l; outerRimS += sat; if (isFg) outerRimFg += 1; outerRimCnt += 1; outerRimLumas.push(l); }
      }
    }
  }

  const fgCov = fgCnt / effCnt, inkMass = inkMassSum / effCnt, lumaContrast = Math.abs(lumaMean - bgL);
  const coreLuma = coreCnt > 0 ? coreL / coreCnt : lumaMean, coreSat = coreCnt > 0 ? coreS / coreCnt : satMean;
  const coreCov = coreCnt > 0 ? coreFg / coreCnt : fgCov, coreContrast = Math.abs(coreLuma - bgL);
  const rimLuma = rimCnt > 0 ? rimL / rimCnt : lumaMean, rimSat = rimCnt > 0 ? rimS / rimCnt : satMean;
  const rimCov = rimCnt > 0 ? rimFg / rimCnt : fgCov, rimContrast = Math.abs(rimLuma - bgL);
  const topFracMean = (vals, frac, fallback) => {
    if (!vals.length) return fallback;
    const sorted = vals.slice().sort((a, b) => a - b);
    const k = Math.max(1, Math.ceil(sorted.length * frac));
    let sum = 0;
    for (let i = sorted.length - k; i < sorted.length; i++) sum += sorted[i];
    return sum / k;
  };
  const outerRimLuma = outerRimCnt > 0 ? outerRimL / outerRimCnt : rimLuma, outerRimSat = outerRimCnt > 0 ? outerRimS / outerRimCnt : rimSat;
  const outerRimCov = outerRimCnt > 0 ? outerRimFg / outerRimCnt : rimCov, outerRimContrast = Math.abs(outerRimLuma - bgL);
  const rimPeakLuma = topFracMean(rimLumas, 0.03, rimLuma);
  const outerRimPeakLuma = outerRimLumas.length > 0 ? topFracMean(outerRimLumas, 0.03, outerRimLuma) : rimPeakLuma;
  let borderFgFrac = 0;
  if (borderLumas.length > 0) {
    const borderBgL = borderLumas.slice().sort((a, b) => a - b)[borderLumas.length >> 1];
    let bFg = 0;
    for (let i = 0; i < borderLumas.length; i++) if (Math.abs(borderLumas[i] - borderBgL) > 0.08 || borderSats[i] > 0.08) bFg += 1;
    borderFgFrac = bFg / borderLumas.length;
  }

  const cxMin = width * 0.25, cxMax = width * 0.75, cyMin = height * 0.25, cyMax = height * 0.75;
  const s = Math.max(1, Math.min(2, Math.floor(Math.min(width, height) / 16)));
  const runInnerLoop = (maskCheck) => {
    let fineSum = 0, edgeSum = 0, lapSum = 0, flatCnt = 0, innerN = 0;
    let centerFineSum = 0, centerCnt = 0, edgeFineSum = 0, edgeCnt = 0;
    let sumAbsGx = 0, sumAbsGy = 0, sumAbsGd1 = 0, sumAbsGd2 = 0, topFineSum = 0, topFineCnt = 0, botFineSum = 0, botFineCnt = 0;
    for (let y = s; y < height - s; y++) {
      const rowOff = y * width, inTop = y < topBandEnd, inBot = y >= botBandStart;
      for (let x = s; x < width - s; x++) {
        const idx = rowOff + x;
        if (maskCheck && validMask[idx] === 0) continue;
        const gx1 = lumas[idx + 1] - lumas[idx - 1], gy1 = lumas[idx + width] - lumas[idx - width];
        const gd1 = lumas[idx + width + 1] - lumas[idx - width - 1], gd2 = lumas[idx + width - 1] - lumas[idx - width + 1];
        const g1 = Math.min(1, Math.hypot(gx1, gy1) * 0.8);
        const g2 = Math.min(1, Math.hypot(lumas[idx + s] - lumas[idx - s], lumas[idx + s * width] - lumas[idx - s * width]) * 0.65);
        const lap = Math.min(1, Math.hypot(Math.abs(lumas[idx + 1] - 2 * lumas[idx] + lumas[idx - 1]), Math.abs(lumas[idx + width] - 2 * lumas[idx] + lumas[idx - width])));
        fineSum += g1; edgeSum += g2; lapSum += lap; innerN += 1;
        sumAbsGx += Math.abs(gx1); sumAbsGy += Math.abs(gy1); sumAbsGd1 += Math.abs(gd1); sumAbsGd2 += Math.abs(gd2);
        if (g1 < 0.012) flatCnt += 1;
        if (x >= cxMin && x < cxMax && y >= cyMin && y < cyMax) { centerFineSum += g1; centerCnt += 1; }
        else { edgeFineSum += g1; edgeCnt += 1; }
        if (inTop) { topFineSum += g1; topFineCnt += 1; }
        if (inBot) { botFineSum += g1; botFineCnt += 1; }
      }
    }
    return { fineSum, edgeSum, lapSum, flatCnt, innerN, centerFineSum, centerCnt, edgeFineSum, edgeCnt, sumAbsGx, sumAbsGy, sumAbsGd1, sumAbsGd2, topFineSum, topFineCnt, botFineSum, botFineCnt };
  };

  let inner = runInnerLoop(Boolean(dm && useValid));
  if (inner.innerN === 0) inner = runInnerLoop(false);
  const meanFine = inner.innerN > 0 ? inner.fineSum / inner.innerN : 0;
  const meanEdge = inner.innerN > 0 ? inner.edgeSum / inner.innerN : 0;
  const meanLap = inner.innerN > 0 ? inner.lapSum / inner.innerN : 0;
  const centerSharpness = inner.centerCnt > 0 ? inner.centerFineSum / inner.centerCnt : meanFine;
  const edgeSharpness = inner.edgeCnt > 0 ? inner.edgeFineSum / inner.edgeCnt : meanFine;
  const topSharpness = inner.topFineCnt > 0 ? inner.topFineSum / inner.topFineCnt : meanFine;
  const botSharpness = inner.botFineCnt > 0 ? inner.botFineSum / inner.botFineCnt : meanFine;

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
    const dim = vertical ? width : height;
    let seam = axisSeamAt(vertical, Math.max(2, Math.floor(dim / 2) - 1), Math.min(dim - 3, Math.floor(dim / 2)));
    if (seam > 0 && dim >= 16) {
      const q1 = Math.floor(dim / 4), q3 = Math.floor((3 * dim) / 4);
      const qMax = Math.max(axisSeamAt(vertical, q1 - 1, q1), axisSeamAt(vertical, q1, q1 + 1), axisSeamAt(vertical, q3 - 1, q3), axisSeamAt(vertical, q3, q3 + 1));
      if (qMax >= 0.5 * seam && qMax >= 0.08) seam = 0;
    }
    return seam;
  };

  return {
    lumaMean, lumaStd, blackFrac, whiteFrac,
    flatFrac: inner.innerN > 0 ? inner.flatCnt / inner.innerN : 1,
    meanEdge, meanFine,
    imgSharpness: meanFine / Math.max(0.015, meanEdge),
    lapSharpness: meanLap / Math.max(0.015, meanEdge),
    centerSharpness, edgeSharpness,
    centerBlurRatio: centerSharpness / Math.max(0.015, edgeSharpness),
    seamScore: Math.max(centerSeam(true), centerSeam(false)),
    bgLuma: bgL, satMean, rgMean, ybMean, blockRgb, blockChroma,
    fgCov, inkMass, lumaContrast,
    coreLuma, coreSat, coreCov, coreContrast,
    rimLuma, rimSat, rimCov, rimContrast, rimPeakLuma,
    outerRimLuma, outerRimSat, outerRimCov, outerRimContrast, outerRimPeakLuma,
    borderFgFrac,
    hvAniso: Math.abs(inner.sumAbsGx - inner.sumAbsGy) / Math.max(1e-6, inner.sumAbsGx + inner.sumAbsGy),
    diagAniso: Math.abs(inner.sumAbsGd1 - inner.sumAbsGd2) / Math.max(1e-6, inner.sumAbsGd1 + inner.sumAbsGd2),
    topSharpness, botSharpness,
    topBlurRatio: topSharpness / Math.max(0.015, botSharpness),
    topBlackFrac: topBandCnt > 0 ? topBlackCnt / topBandCnt : 0,
    botBlackFrac: botBandCnt > 0 ? botBlackCnt / botBandCnt : 0,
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

function so3StepCenter(A, B) {
  const q0 = B[6], q1 = B[7], q2 = B[8];
  const tr = A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6] + A[7] * B[7] + A[8] * B[8];
  const rotRad = Math.atan2(
    A[3] * B[0] + A[4] * B[1] + A[5] * B[2] - (A[0] * B[3] + A[1] * B[4] + A[2] * B[5]),
    A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] + A[4] * B[4] + A[5] * B[5],
  );
  return {
    px: A[0] * q0 + A[1] * q1 + A[2] * q2,
    py: A[3] * q0 + A[4] * q1 + A[5] * q2,
    pz: A[6] * q0 + A[7] * q1 + A[8] * q2,
    ang: Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1)))),
    rotRad,
  };
}

// The canvas continues behind the controls. Circular charts are centred
// in the available width, while the samples span the full canvas.
export function discMaskFor(radius, width, height, exponent, fitW = width) {
  return [radius / width, radius / height, exponent, fitW > 0 ? fitW / (2 * width) : 0.5];
}

/** Compute screen-space UV shift and visual flow speedPx across H, E, S charts. */
export function computeCameraFidelityMotion({
  kind = 'H', chart = 'disc', W = 1, H = 1, fitW = W, Rpx = 0, scaleE = 1, zoom = 1, prevZoom = 1, deep = null, dtSec = 1 / 60,
  uhpAngle = 0, frameAccH = null, frameAccE = null, sphereView = null, prevSphereView = null,
  peircePan = null, prevPeircePan = null, riemannView = null, prevRiemannView = null,
  ringY = 0, euclidSubtype = 'wallpaper', cellScale = 1, hadSlide = false, slideDelta = 0,
} = {}) {
  const safeW = W > 0 ? W : 1, safeH = H > 0 ? H : 1, safeDt = dtSec > 1e-6 ? dtSec : 1 / 60;
  const safeZoom = zoom > 0 ? zoom : 1, safePrevZoom = prevZoom > 0 ? prevZoom : safeZoom;
  const zoomRatio = safeZoom / safePrevZoom;
  const deepScale = deep ? (deep.mode === 2 ? Math.max(1, deep.scalePx) : Math.max(1, deep.vRefPx)) : 0;
  const effRpx = deepScale > 0 ? deepScale : (Rpx > 0 ? Rpx : 0.47 * Math.min(safeW, safeH) * safeZoom);
  let dx = 0, dy = 0, rotRad = 0, flowPx = 0, warpScale = 1, turnPx = 0;

  if (kind === 'H') {
    if (frameAccH && (Math.abs(frameAccH[1]) + Math.abs(frameAccH[2]) + Math.abs(frameAccH[3]) > 1e-12)) {
      const G = chartGeom(chart, safeW, safeH, uhpAngle, safeZoom, fitW, 0, 0, deep), S = psuToSO21Mat(frameAccH);
      let p0 = [0, 0, 1];
      if (G.chartId === 1) { const u0 = unproject(G, G.cx, G.cy); if (u0?.p) p0 = u0.p; }
      const out = projectInto(G, apply(S, p0), [0, 0, 0]);
      if (Number.isFinite(out[0]) && Number.isFinite(out[1])) { dx = out[0] - G.cx; dy = out[1] - G.cy; }
      const Xv = genLog(frameAccH, safeDt), hypTravelPx = G.chartId === BAND_ID ? bandMaxTravelPx(G, safeW, safeH, Xv, safeDt) : psuMaxTravel(Xv, safeDt) * effRpx;
      if (G.chartId === 1) {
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
        rotRad = Xv.k * safeDt;
      }
      flowPx = Math.max(Math.hypot(dx, dy), hypTravelPx, Math.abs(rotRad) * effRpx);
    }
  } else if (kind === 'E') {
    const Ge = euclidChartGeom(chart, safeW, safeH, { subtype: euclidSubtype, zoom: safeZoom, scaleE, cellScale, riemannView, fitW });
    if (chart === 'riemann') {
      if (riemannView && prevRiemannView) {
        const step = so3StepCenter(riemannView, prevRiemannView);
        dx = step.px * Ge.Rpx; dy = -step.py * Ge.Rpx; rotRad = step.rotRad;
        flowPx = Math.max(Math.hypot(dx, dy), step.ang * Ge.Rpx);
        // In Play a rosette can turn *under* a stationary Riemann
        // sphere. Measure its signed equatorial arc for cadence only.
        // The camera's warp and the centre of the sphere stay fixed.
        if (euclidSubtype === 'rosette' && frameAccE && flowPx < 0.01) {
          turnPx = Math.atan2(frameAccE[1], frameAccE[0]) * Ge.Rpx;
        }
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
      rotRad = spin.rotRad; flowPx = spin.flowPx;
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
    if (chart === 'peirce' && peircePan && prevPeircePan) {
      const dux = wrapPeirceDelta(peircePan[0] - prevPeircePan[0]), duy = wrapPeirceDelta(peircePan[1] - prevPeircePan[1]);
      panDx = dux * Gs.S; panDy = -duy * Gs.S;
    }
    if (sphereView && prevSphereView) {
      const step = so3StepCenter(sphereView, prevSphereView);
      const s = Gs.chartId === 1
        ? (Gs.S / Math.max(0.25, 1 + step.pz))
        : Gs.chartId === 3
          ? (Gs.Rpx / Math.max(0.25, 1 + step.pz))
          : (Gs.chartId === 2 || Gs.chartId === 4)
            ? Gs.originScale
            : Gs.Rpx;
      dx = panDx + step.px * s; dy = panDy - step.py * s; rotRad = step.rotRad; rotPx = step.ang * effRpx;
    } else { dx = panDx; dy = panDy; }
    flowPx = Math.max(Math.hypot(dx, dy), rotPx);
  }

  const zoomPx = Math.abs(Math.log(Math.max(0.25, zoomRatio))) * Math.max(400, effRpx);
  const slidePx = hadSlide ? Math.max(10, Math.max(0, slideDelta) * Math.max(200, effRpx)) : 0;
  const speedPx = flowPx + zoomPx + slidePx;
  const rawWarpZoom = zoomRatio * warpScale;
  const warpZoom = Number.isFinite(rawWarpZoom) && rawWarpZoom > 0.05 && rawWarpZoom < 20 ? rawWarpZoom : zoomRatio;
  const isCircular = (kind === 'H' && (chart === 'disc' || chart === 'klein' || isRadialChart(chart)))
    || (kind === 'S' && isSphereDiscChart(chart))
    || (kind === 'E' && (chart === 'riemann' || chart === 'proj'));
  // A centred spin has no heading at the centre. Retain the sign of
  // travel along the rim. Do not infer a spin from a mixed pan.
  if (!turnPx && rotRad && dx * dx + dy * dy < 1e-4) turnPx = Math.sign(rotRad) * flowPx;
  return {
    shiftUv: [Number.isFinite(dx) ? dx / safeW : 0, Number.isFinite(dy) ? -dy / safeH : 0],
    turnPx: Number.isFinite(turnPx) ? turnPx : 0,
    rotRad: Number.isFinite(rotRad) ? rotRad : 0,
    discMask: isCircular ? discMaskFor(effRpx, safeW, safeH, (kind === 'S' || chart === 'riemann') ? 0.5 : 1.0, fitW) : [0, 0, 0],
    zoomRatio, warpZoom,
    zoomPx: Number.isFinite(zoomPx) ? zoomPx : 0,
    speedPx: Number.isFinite(speedPx) ? speedPx : 0,
    flowPx: Number.isFinite(flowPx) ? flowPx : 0,
  };
}

/**
 * Transport bottom-up WebGL UVs `{ u, v }` by one camera step across H, E, or S charts.
 * Returns null entries for points that leave the chart domain or viewport margins.
 */
export function transportChartPoints({
  points = [], kind = 'H', chart = 'disc', W = 1, H = 1, fitW = W, scaleE = 1, zoom = 1, prevZoom = 1,
  uhpAngle = 0, frameAccH = null, frameAccE = null, sphereView = null, prevSphereView = null,
  peircePan = null, prevPeircePan = null, riemannView = null, prevRiemannView = null,
  euclidSubtype = 'wallpaper', cellScale = 1,
} = {}) {
  if (!Array.isArray(points) || !points.length) return [];
  const safeW = W > 0 ? W : 1, safeH = H > 0 ? H : 1;
  const safeZoom = zoom > 0 ? zoom : 1, safePrevZoom = prevZoom > 0 ? prevZoom : safeZoom;
  const outBuf = [0, 0, 0];

  if (kind === 'H') {
    const Gprev = chartGeom(chart, safeW, safeH, uhpAngle, safePrevZoom, fitW);
    const Gcurr = chartGeom(chart, safeW, safeH, uhpAngle, safeZoom, fitW);
    const hasH = Boolean(frameAccH && (Math.abs(frameAccH[1]) + Math.abs(frameAccH[2]) + Math.abs(frameAccH[3]) > 1e-12));
    const S = hasH ? psuToSO21Mat(frameAccH) : null;
    return points.map((pt) => {
      if (!pt || !Number.isFinite(pt.u) || !Number.isFinite(pt.v)) return null;
      const u0 = unproject(Gprev, pt.u * safeW, (1 - pt.v) * safeH);
      if (!u0?.p) return null;
      const pNext = S ? apply(S, u0.p) : u0.p;
      projectInto(Gcurr, pNext, outBuf);
      if (!Number.isFinite(outBuf[0]) || !Number.isFinite(outBuf[1])) return null;
      const u = outBuf[0] / safeW, v = 1 - outBuf[1] / safeH;
      return (u >= 0.005 && u <= 0.995 && v >= 0.005 && v <= 0.995) ? { u, v } : null;
    });
  }

  if (kind === 'S') {
    const GsPrev = sphereChartGeom(chart, safeW, safeH, prevPeircePan || peircePan, safePrevZoom, fitW);
    const GsCurr = sphereChartGeom(chart, safeW, safeH, peircePan, safeZoom, fitW);
    const hasRot = Boolean(sphereView && prevSphereView);
    const A = sphereView, B = prevSphereView;
    return points.map((pt) => {
      if (!pt || !Number.isFinite(pt.u) || !Number.isFinite(pt.v)) return null;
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
      if (GsCurr.chartId === 0 && pNext[2] < 0.08) return null;
      projectSphereInto(GsCurr, pNext, outBuf);
      if (!Number.isFinite(outBuf[0]) || !Number.isFinite(outBuf[1])) return null;
      const u = outBuf[0] / safeW, v = 1 - outBuf[1] / safeH;
      return (u >= 0.005 && u <= 0.995 && v >= 0.005 && v <= 0.995) ? { u, v } : null;
    });
  }

  if (kind === 'E') {
    const GePrev = euclidChartGeom(chart, safeW, safeH, {
      subtype: euclidSubtype, zoom: safePrevZoom, scaleE, cellScale,
      riemannView: prevRiemannView || riemannView, fitW,
    });
    const GeCurr = euclidChartGeom(chart, safeW, safeH, {
      subtype: euclidSubtype, zoom: safeZoom, scaleE, cellScale, riemannView, fitW,
    });
    return points.map((pt) => {
      if (!pt || !Number.isFinite(pt.u) || !Number.isFinite(pt.v)) return null;
      const u0 = unprojectEuclid(GePrev, pt.u * safeW, (1 - pt.v) * safeH);
      if (!u0?.z) return null;
      const wNext = frameAccE ? eApply(frameAccE, u0.z) : u0.z;
      projectEuclidInto(GeCurr, wNext, outBuf);
      if (!Number.isFinite(outBuf[0]) || !Number.isFinite(outBuf[1])) return null;
      const u = outBuf[0] / safeW, v = 1 - outBuf[1] / safeH;
      return (u >= 0.005 && u <= 0.995 && v >= 0.005 && v <= 0.995) ? { u, v } : null;
    });
  }

  return points.map((pt) => (pt && Number.isFinite(pt.u) && Number.isFinite(pt.v) ? { u: pt.u, v: pt.v } : null));
}

/** Decode linear-scaled sRGB luma from one RGBA pixel produced by TC_INK_FS (`c / (1 + max(c))`). */
export function decodeTcInkLuma(bytes, pixelIdx) {
  if (!bytes || pixelIdx < 0) return 0;
  const o = pixelIdx * 4;
  if (o + 3 >= bytes.length || bytes[o + 3] === 0) return 0;
  const r = bytes[o] / 255, g = bytes[o + 1] / 255, b = bytes[o + 2] / 255;
  const maxC = Math.max(r, g, b);
  const inv = 1 / Math.max(1 / 255, 1 - maxC);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) * inv;
}

/** Pick up to `maxStars` separated bright foreground candidates (up to one per sector when labeled) from a discovery readback. */
export function extractRimStarCandidates(bytes, candUvs, { maxStars = 8, minLuma = 0.14, minDistUv = 0.045 } = {}) {
  if (!bytes || !Array.isArray(candUvs) || !candUvs.length) return [];
  const cands = [];
  const n = Math.min(candUvs.length, Math.floor(bytes.length / 4));
  for (let i = 0; i < n; i++) {
    const pt = candUvs[i];
    if (!pt || !Number.isFinite(pt.u) || !Number.isFinite(pt.v)) continue;
    const l = decodeTcInkLuma(bytes, i);
    if (l >= minLuma) cands.push({ u: pt.u, v: pt.v, l, sector: pt.sector });
  }
  cands.sort((a, b) => {
    const aBand = a.l >= 0.42 && a.l <= 0.74 ? 0 : (a.l > 0.74 && a.l <= 0.785 ? 1 : (a.l > 0.785 ? 2 : 3));
    const bBand = b.l >= 0.42 && b.l <= 0.74 ? 0 : (b.l > 0.74 && b.l <= 0.785 ? 1 : (b.l > 0.785 ? 2 : 3));
    return aBand !== bBand ? aBand - bBand : b.l - a.l;
  });
  const stars = [];
  const usedSectors = new Set();
  for (const c of cands) {
    if (c.sector === undefined || usedSectors.has(c.sector)) continue;
    if (stars.every((s) => Math.hypot(s.u - c.u, s.v - c.v) >= minDistUv)) {
      usedSectors.add(c.sector);
      stars.push({ u: c.u, v: c.v, initLuma: c.l });
      if (stars.length >= maxStars) return stars;
    }
  }
  for (const c of cands) {
    if (stars.every((s) => Math.hypot(s.u - c.u, s.v - c.v) >= minDistUv)) {
      stars.push({ u: c.u, v: c.v, initLuma: c.l });
      if (stars.length >= maxStars) break;
    }
  }
  return stars;
}

/**
 * Find interior `3x3` local luminance maxima in a `side x side` dense patch readback from `TC_INK_FS`,
 * filtering to unsaturated foreground peaks (`minLuma <= l <= maxLuma`) so shoulders and saturated
 * blobs are skipped.
 */
export function extractRimTilePeaks(bytes, gridUvs, side = 11, { maxOut = 4, minLuma = 0.28, maxLuma = 0.768, minDistUv = 0.015 } = {}) {
  const out = [];
  if (!bytes || !Array.isArray(gridUvs) || gridUvs.length < side * side) return out;
  const lumas = new Float64Array(side * side);
  for (let i = 0; i < side * side; i++) lumas[i] = decodeTcInkLuma(bytes, i);
  const cands = [];
  for (let py = 1; py < side - 1; py++) {
    for (let px = 1; px < side - 1; px++) {
      const idx = py * side + px;
      const pt = gridUvs[idx];
      if (!pt || !Number.isFinite(pt.u) || !Number.isFinite(pt.v)) continue;
      const l = lumas[idx];
      if (l < minLuma || l > maxLuma) continue;
      let isPeak = true, maxN = 0;
      for (let dy = -1; dy <= 1 && isPeak; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nl = lumas[(py + dy) * side + (px + dx)];
          if (nl > maxN) maxN = nl;
          if (nl > l) { isPeak = false; break; }
        }
      }
      // Prefer genuine isolated stars in [0.42, 0.74] that actually rise above neighbors.
      if (isPeak && (l - maxN >= 0.005 || l < 0.75)) cands.push({ u: pt.u, v: pt.v, l });
    }
  }
  cands.sort((a, b) => {
    const aBand = a.l >= 0.42 && a.l <= 0.74 ? 0 : (a.l > 0.74 ? 1 : 2);
    const bBand = b.l >= 0.42 && b.l <= 0.74 ? 0 : (b.l > 0.74 ? 1 : 2);
    return aBand !== bBand ? aBand - bBand : b.l - a.l;
  });
  for (const c of cands) {
    if (out.every((s) => Math.hypot(s.u - c.u, s.v - c.v) >= minDistUv)) {
      out.push({ u: c.u, v: c.v, initLuma: c.l });
      if (out.length >= maxOut) break;
    }
  }
  return out;
}

/**
 * Filter 128 distributed rim survey taps from `TC_INK_FS` down to well-separated
 * unsaturated foreground hits (`minLuma <= l <= maxLuma`), preferring `[0.44, 0.74]`.
 */
export function extractRimSurveyHits(bytes, tapUvs, { maxOut = 8, minLuma = 0.36, maxLuma = 0.74, minDistUv = 0.025 } = {}) {
  const out = [];
  if (!bytes || !Array.isArray(tapUvs) || !tapUvs.length) return out;
  const n = Math.min(tapUvs.length, Math.floor(bytes.length / 4));
  const cands = [];
  for (let i = 0; i < n; i++) {
    const pt = tapUvs[i];
    if (!pt || !Number.isFinite(pt.u) || !Number.isFinite(pt.v)) continue;
    const l = decodeTcInkLuma(bytes, i);
    if (l >= minLuma && l <= maxLuma) cands.push({ u: pt.u, v: pt.v, l });
  }
  cands.sort((a, b) => {
    const aBand = a.l >= 0.44 && a.l <= 0.68 ? 0 : (a.l > 0.68 ? 1 : 2);
    const bBand = b.l >= 0.44 && b.l <= 0.68 ? 0 : (b.l > 0.68 ? 1 : 2);
    return aBand !== bBand ? aBand - bBand : Math.abs(a.l - 0.56) - Math.abs(b.l - 0.56);
  });
  for (const c of cands) {
    if (out.every((s) => Math.hypot(s.u - c.u, s.v - c.v) >= minDistUv)) {
      out.push({ u: c.u, v: c.v, initLuma: c.l });
      if (out.length >= maxOut) break;
    }
  }
  return out;
}

/** Measure peak brightness and grid peak offset of `count` `side x side` patches from a TC_INK_FS readback. */
export function measurePausedStarPatches(bytes, count, side = 4) {
  const perStar = side * side;
  const out = [];
  if (!bytes || !(count > 0)) return out;
  for (let s = 0; s < count; s++) {
    const base = s * perStar;
    if ((base + perStar) * 4 > bytes.length) break;
    let max1 = 0, bestPx = (side - 1) * 0.5, bestPy = (side - 1) * 0.5, valid = 0;
    for (let py = 0; py < side; py++) {
      for (let px = 0; px < side; px++) {
        const idx = base + py * side + px;
        if (bytes[idx * 4 + 3] === 0) continue;
        valid++;
        const l = decodeTcInkLuma(bytes, idx);
        if (l > max1) {
          max1 = l; bestPx = px; bestPy = py;
        }
      }
    }
    out.push({
      valid: valid > 0,
      maxLuma: max1,
      peakLuma: max1,
      dxGrid: bestPx - (side - 1) * 0.5,
      dyGrid: bestPy - (side - 1) * 0.5,
    });
  }
  return out;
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
    if (!pt || !Number.isFinite(pt.u) || !Number.isFinite(pt.v)) continue;
    const l = decodeSrgbLuma(bytes, i);
    if (l >= minLuma && l <= maxLuma) cands.push({ u: pt.u, v: pt.v, l });
  }
  cands.sort((a, b) => {
    const aBand = a.l >= 0.32 && a.l <= 0.62 ? 0 : (a.l > 0.62 ? 1 : 2);
    const bBand = b.l >= 0.32 && b.l <= 0.62 ? 0 : (b.l > 0.62 ? 1 : 2);
    return aBand !== bBand ? aBand - bBand : Math.abs(a.l - 0.45) - Math.abs(b.l - 0.45);
  });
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
      vec2 uv = (vec2(float(ix), float(iy)) + 0.5) / 16.0;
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
      vec2 prevUv = centre + (dp - shift) * invZoom;
      if (prevUv.x < 0.015 || prevUv.x > 0.985 || prevUv.y < 0.015 || prevUv.y > 0.985) continue;
      vec4 c = textureLod(uCurr, uv, 0.0);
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
    if (!s || s.paused || s.running === false) continue;
    if (Number.isFinite(s.dtMs) && s.dtMs >= 4 && s.dtMs <= 250) dts.push(s.dtMs);
    if (Number.isFinite(s.wholeDiff) && (s.validFrac === undefined || s.validFrac >= minValidFrac)) {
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
    if (!s || s.paused || s.running === false) continue;
    const dt = clampVal(Number.isFinite(s.dtMs) && s.dtMs > 0 ? s.dtMs : medianDt, 4, 250);
    const hasPixel = Number.isFinite(s.wholeDiff) && (s.validFrac === undefined || s.validFrac >= minValidFrac);
    const hasSteps = s.steps !== undefined && s.steps !== null && Number.isFinite(s.steps);
    const hasChildSteps = Boolean(s.childActive) && (s.childBlend === undefined || s.childBlend >= 0.5) && s.childSteps !== undefined && s.childSteps !== null && Number.isFinite(s.childSteps);
    const isMoving = Boolean(s.moving || s.zooming || (Number.isFinite(s.speedPx) && s.speedPx >= 0.15));
    if (isMoving) hasMovingRun = true;

    let pixelFresh = null;
    if (hasPixel) {
      const childDom = Boolean(s.childActive) && (s.childBlend === undefined || s.childBlend >= 0.5) && Number.isFinite(s.centerDiff);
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
    } else if (hasChildSteps && (s.childBlend === undefined || s.childBlend >= 0.5)) {
      fresh = s.childSteps > 0;
      if (!fresh) hasExplicitStepDrop = true;
      if (pixelFresh === false && !isMoving) fresh = false;
    } else if (hasSteps) {
      fresh = s.steps > 0 || (hasChildSteps && s.childSteps > 0);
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
  const effectiveFps = frames > 0 && totalMs > 0 ? (1000 * freshFrames) / totalMs : null;
  const parentStaleFrames = parentFrames - parentFreshFrames;
  const parentEffectiveFps = parentFrames > 0 && parentTotalMs > 0 ? (1000 * parentFreshFrames) / parentTotalMs : null;
  const childStaleFrames = childFrames - childFreshFrames;
  const childEffectiveFps = childFrames > 0 && childTotalMs > 0 ? (1000 * childFreshFrames) / childTotalMs : null;
  const pixelStaleFrames = pixelFrames - pixelFreshFrames;
  const pixelEffectiveFps = pixelFrames > 0 && pixelTotalMs > 0 ? (1000 * pixelFreshFrames) / pixelTotalMs : null;

  const hasEvidenceOfLife = freshFrames >= 1 || (hasExplicitStepDrop && (hasMovingRun || parentFreshFrames >= 1 || childFreshFrames >= 1));
  const dropByOverall = frames >= 6 && staleFrames >= 2 && hasEvidenceOfLife && effectiveFps !== null && effectiveFps <= displayHz * dropRatio;
  const dropByChild = childFrames >= 6 && childStaleFrames >= 2 && (childFreshFrames >= 1 || hasMovingRun) && childEffectiveFps !== null && childEffectiveFps <= displayHz * dropRatio;
  const cadenceDrop = Boolean(dropByOverall || dropByChild);
  const subRate = frames === 0 ? null
    : (freshFrames === 0 && !hasExplicitStepDrop) ? 'still'
    : !cadenceDrop ? 'full'
    : cadenceRatio <= 0.32 ? 'quarter'
    : cadenceRatio <= 0.62 ? 'half'
    : 'reduced';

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
