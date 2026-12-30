// fluid-shaders-parts-h.js — The pieces of the hyperbolic display (fluid-shaders-display-h.js): the place under a pixel in every
// chart and its way home over the walls, the ink read at a size, the cusps' ink and the zoom window's laid over it, a colour
// symmetry's turn, and the rim.

import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL } from './hyp-deep-zoom.js';
import { RADIAL_GLSL } from './radial-chart.js';
import { fluidGroundGLSL, buildCatmull5TapGLSL, CLAMP_TAPS_GLSL, worstWallGLSL, overWallXYGLSL, COLOR_TURN_GLSL } from './fluid-shaders-common.js';
import { LIN_MIP_HELPER_GLSL, fineEddiesGLSL } from './fluid-shaders-shade.js';
import { starsAtGLSL } from './fluid-shaders-sparks.js';
import { SHEETS_GLSL } from './fluid-sheets.js';
import { INKS_ROUND_GLSL, RING_STEP_GLSL, STRIP_TOLD_GLSL } from './fluid-ring-round.js';

// (a copied piece of surface, "Time + Color", has no grids of its own for its cusps: uCuspCount is -1 there, and uCuspDye0
// says how much of the ink is shown at each place of its box: fluid-veil.js)
export const CUSP_DISPLAY_UNIFORMS_GLSL = `
uniform int uCuspCount;
uniform mat3 uCuspInv[4];
uniform vec2 uCuspSRange;
uniform vec2 uCuspDyeSize;
uniform sampler2D uCuspDye0;
uniform sampler2D uCuspDye1;
uniform sampler2D uCuspDye2;
uniform sampler2D uCuspDye3;`;

// The cusp that the place q lies deepest in (bestC; -1: in none), how deep (bestS, the logarithm of its height there), and where
// along it (bestX).
export const BEST_CUSP_SEARCH_GLSL = `
    int bestC = -1;
    float bestS = -1e9, bestX = 0.0;
    for (int c = 0; c < 4; c++) {
      if (c >= uCuspCount) break;
      vec3 pl = uCuspInv[c] * q;
      // On the deep side avoid subtracting two nearly equal float32s:
      // (z+y)(z-y) = 1+x² on the unit hyperboloid.
      float den = pl.y < 0.0 ? (1.0 + pl.x * pl.x) / (pl.z - pl.y) : pl.y + pl.z;
      if (den > 1e-6) {
        float y = 1.0 / den, s = log(y);
        if (s > bestS) { bestS = s; bestC = c; bestX = pl.x * y; }
      }
    }`;

// The cusps' ink over the piece's, from a depth on (blendCuspInkH): each cusp has a picture of its own, by the place along it and
// the depth.
export const CUSP_DISPLAY_GLSL = `
vec4 texCuspLod(int idx, vec2 uv, float lod) {
  if (idx == 0) return textureLod(uCuspDye0, uv, lod);
  if (idx == 1) return textureLod(uCuspDye1, uv, lod);
  if (idx == 2) return textureLod(uCuspDye2, uv, lod);
  return textureLod(uCuspDye3, uv, lod);
}
vec4 sampleDyeCrispRectIdx(int idx, vec2 uv, vec2 res) {
  float epsY = 0.5 / max(1.0, res.y);
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  sample: (c) => `texCuspLod(idx, vec2(fract((${c}).x), clamp((${c}).y, epsY, 1.0 - epsY)), 0.0)`,
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
vec4 sampleCuspTexIdx(int idx, vec2 uv, float lod) {
  vec4 mip = (lod > 0.0 || uFilter != 0) ? clamp(texCuspLod(idx, uv, lod), vec4(0.0), vec4(1.0)) : vec4(0.0);
  if (uFilter == 1 || lod >= 0.75) return mip;
  vec4 crisp = sampleDyeCrispRectIdx(idx, uv, uCuspDyeSize);
  return lod <= 0.0 ? crisp : mix(crisp, mip, smoothstep(0.0, 0.75, lod));
}
vec4 sampleCuspDye(int idx, vec2 uv, float s) {
  // In (x, s = log y) the metric is exp(-2s) dx² + ds². Compute
  // the footprint before wrapping x, including across the periodic seam.
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float dl = hypPixelLength(pos, uChart, uUhp, uCenter, uRpx, uDpr);
  float nx = uCuspDyeSize.x * exp(s) * dl;
  float ny = uCuspDyeSize.y * dl / (uCuspSRange.y - uCuspSRange.x);
  // Avoid mixing distant heights into a thin horizontal period.
  float lod = uUseMip > 0.5 ? log2(clamp(nx, 1.0, 8.0 * max(1.0, ny))) : 0.0;
  return sampleCuspTexIdx(idx, uv, lod);
}
float gCuspWSum = 0.0;
float gCuspWCount = 0.0;
float cuspInkShare() {
  return gCuspWCount > 0.0 ? clamp(gCuspWSum / gCuspWCount, 0.0, 1.0) : 0.0;
}
vec4 veilInkH(vec4 base, vec2 at) {
  float left = textureLod(uCuspDye0, at, max(0.0, gTapLod + log2(float(textureSize(uCuspDye0, 0).x) / pieceSide()))).r;
  gCuspWSum += 1.0 - left;
  return base * left;
}
vec4 blendCuspInkH(vec4 base, vec3 q) {
  gCuspWCount += 1.0;
  if (uCuspCount < 0) return veilInkH(base, (q.xy / (1.0 + q.z) - uDomCenter) * float(sheetsAcross()) / (2.0 * uDomHalf) + 0.5);
  if (uCuspCount == 0) return base;` + BEST_CUSP_SEARCH_GLSL + `
  if (bestC < 0 || bestS <= 0.60) return base;
  vec4 cInk = vec4(0.0);
  if (bestS < uCuspSRange.y) {
    float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
    float v = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
    cInk = sampleCuspDye(bestC, vec2(fract(bestX), v), bestS) * smoothstep(uCuspSRange.y, uCuspSRange.y - 0.65, bestS);
  }
  float w = smoothstep(0.60, 0.95, bestS);
  gCuspWSum += w;
  return mix(base, cInk, w);
}`;

// Keep one base filter per sampler. Inlining it separately for magnified
// pixels and for the transition to a mip doubles the costly part of the
// shader on a cold Metal pipeline. Fully minified pixels still skip it.
const dyeMipBody = (base) => `
  gTapLod = useMip > 0.5 ? lod : 0.0;
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
  bool blendMip = useMip > 0.5 && lod > 0.15;
  vec4 mipCol = vec4(0.0);
  if (blendMip) {
    float topLod = log2(max(2.0, pieceSide()));
    float epsM = min(0.25, (0.5 * exp2(min(lod, 4.0))) / res);
    mipCol = clamp(textureLod(tex, heldAtLod(uv, epsM, min(lod, topLod - 1.0), pieceSide()), min(lod, topLod - 1.0)), vec4(0.0), vec4(1.0));
    if (lod > topLod - 3.2) {
      vec4 avgCol = sampleDomainInteriorMean(tex, max(2.0, topLod - 2.5));
      mipCol = mix(mipCol, avgCol, smoothstep(topLod - 3.2, topLod - 0.8, lod));
    }
    if (lod >= 0.75 || filt == 1) return mipCol;
  }
  vec4 baseCol = ${base};
  return blendMip ? mix(baseCol, mipCol, smoothstep(0.15, 0.75, lod)) : baseCol;
`;

function buildSampleDyeClampedGLSL(resType, { withCascade = true } = {}) {
  const isVec2 = resType === 'vec2';
  const loInit = isVec2 ? 'vec2 lo = eps, hi = 1.0 - eps;' : 'vec2 lo = vec2(eps), hi = vec2(1.0 - eps);';
  const sharp = withCascade ? '0.28 * (1.0 - smoothstep(1.6, 2.8, ppt))' : '0.28';
  const fnName = withCascade ? 'sampleDyeClamped' : 'sampleDyeClampedBasic';
  const params = withCascade
    ? `sampler2D tex, vec2 uv, ${resType} res, int filt, float mag, float ppt, float simTime`
    : `sampler2D tex, vec2 uv, ${resType} res, int filt`;
  const onPiece = { at: 'offSheet(uv)', side: 'pieceSide()', per: '\n      ms.xy /= float(sheetsAcross());' }, cascade = !withCascade ? '' : isVec2 ? fineEddiesGLSL('max(res.x, res.y)') : fineEddiesGLSL('res', onPiece);
  return `vec4 ${fnName}(${params}) {
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
  ${resType} eps = 0.5 / res;
  ${loInit}
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, lo, hi), 0.0), vec4(0.0), vec4(1.0));
${buildCatmull5TapGLSL({ uvExpr: 'uv', resExpr: 'res', prepCoords: CLAMP_TAPS_GLSL, sharpExpr: sharp })}${cascade}
  return clamp(resCol, vec4(0.0), vec4(1.0));
}`;
}

// The piece's ink at a place: read sharp (sampleDyeClamped), or, where many of its texels fall on a pixel, at the level that the
// pixel's size on the surface asks (hypConformalLod, sampleDyeClampedLod). pieceSide: how many texels a side the piece has, of the uDyeRes of its picture (fewer where that has sheets: fluid-sheets.js). heldAtLod: a place held so far
// inside of the picture, `least` at least, that a coarser copy of the ink, `lod` levels down, has nothing from beyond its side; past the side of a sheet's square begins another.
export const SAMPLE_CLAMPED_GLSL = SHEETS_GLSL + `
uniform int uHasFunnel;
float pieceSide() { return float(uDyeRes / sheetsAcross()); }
vec2 heldAtLod(vec2 uv, float least, float lod, float side) {
  return uSheets == 0 ? clamp(uv, vec2(least), vec2(1.0 - least)) : heldOnSheet(uv, uv, clamp(0.5 * exp2(ceil(lod)) / side, least, 0.5));
}
${buildSampleDyeClampedGLSL('float')}
${buildSampleDyeClampedGLSL('vec2')}
// (the band, chart 4: how many CSS px the plane's unit has across the strip. uhp.y: on its middle line)
float bandUnit(vec2 pos, vec4 uhp, vec2 center) {
  float off = uSize.y > uSize.x ? abs(pos.x - center.x) : abs(pos.y - center.y);
  return uhp.y * max(0.0, cos(min(1.5707, off / uhp.y)));
}
float hypPixelLength(vec2 pos, int chart, vec4 uhp, vec2 center, float rpx, float dpr) {
  float screenMetric;
  if (uDeepAxis.z > 0.5) {
    float s = deepPxPerUnitAt(pos, uSize);
    // (by the rim of Klein's disc a unit has fewer px towards the rim than along it, as many as the chart's own line below says: R w^2 for R w)
    screenMetric = 1.0 / (uDeepAxis.z > 2.5 && uDeepAxis.z < 3.5 && uDeepRim.y > 1e-12 ? max(0.12, s * s * uDeepRim.y) : s);
  } else if (chart == 1) {
    screenMetric = 1.0 / max(0.12, uhp.x - pos.y);
  } else if (chart == 4) {
    screenMetric = 1.0 / max(0.12, bandUnit(pos, uhp, center));
  } else if (chart == 5) {
    // (a radial view, radial-chart.js: along the radius a unit has rpx f', across it rpx f / sinh. Across is the
    //  smaller far out, by much: the level is taken between the two, a quarter of the way from the smaller, so that
    //  what is drawn far out is neither a blur of the whole tile nor a glitter of single samples)
    // (the strip's two: S straight off its line, and S / cosh d along it)
    vec2 p = (pos - center) / max(1.0, rpx);
    float along, across;
    // (a tube's ring has one: rn r / cosh d, r of the rim's radius from its middle)
    if (isRing()) { float r = clamp(length(p), uRadial.w, 1.0); along = across = uRadial.z * r * cos(1.57079633 + uRadial.y * log(r)); }
    else if (isStrip()) { along = uRadial.z; across = along / cosh(uRadial.y * (uRadial.w > 0.5 ? p.x : p.y)); }
    else {
      float r = min(length(p), 0.9995);
      float rho = radialRho(r);
      along = radialDr(rho);
      across = r > 1e-4 ? r / max(1e-6, sinh(rho)) : along;
    }
    float lo = max(1e-7, min(along, across)), hi = max(along, across);
    screenMetric = 1.0 / (lo * pow(hi / lo, 0.25) * max(1.0, rpx));
  } else {
    vec2 p = (pos - center) / max(1.0, rpx);
    float r2 = min(dot(p, p), 0.9995);
    screenMetric = (chart == 2 ? 1.0 : 2.0) / (max(1e-3, 1.0 - r2) * max(1.0, rpx));
  }
  return screenMetric / max(0.001, dpr);
}
float hypConformalLod(vec2 pos, int chart, vec4 uhp, vec2 center, float rpx, float dpr, vec2 uvDom, vec2 domCenter, vec2 domHalf, float res) {
  float metric = hypPixelLength(pos, chart, uhp, center, rpx, dpr);
  vec2 zDom = domCenter + (offSheet(uvDom) * 2.0 - 1.0) * (domHalf / float(sheetsAcross()));
  float domScaleZ = 0.5 * max(1e-4, 1.0 - min(dot(zDom, zDom), 0.9995));
  float texPerPhys = metric * domScaleZ * res / (2.0 * max(1e-3, min(domHalf.x, domHalf.y)));
  float maxLod = max(5.5, log2(max(2.0, res / float(sheetsAcross()))));
  return texPerPhys > 1.0 ? clamp(log2(texPerPhys), 0.0, maxLod) : 0.0;
}
vec4 sampleDomainInteriorMean(sampler2D tex, float mipLod) {
  if (uSheets != 0) {
    // (of every sheet the middle, twice as wide a texel of it: where so many copies fall on a pixel there are some of each)
    vec4 all = vec4(0.0);
    for (int s = 0; s < uSheets; s++) all += textureLod(tex, onSheet(vec2(0.5), s), mipLod + 1.0);
    return clamp(all / float(uSheets), vec4(0.0), vec4(1.0));
  }
  return clamp(
    0.36 * textureLod(tex, vec2(0.5, 0.5), mipLod)
    + 0.16 * (
      textureLod(tex, vec2(0.38, 0.5), mipLod)
      + textureLod(tex, vec2(0.62, 0.5), mipLod)
      + textureLod(tex, vec2(0.5, 0.38), mipLod)
      + textureLod(tex, vec2(0.5, 0.62), mipLod)
    ),
    vec4(0.0), vec4(1.0)
  );
}
// (the level at which the ink was read last, for what is laid over it)
float gTapLod = 0.0;
${buildSampleDyeClampedGLSL('float', { withCascade: false })}
vec4 sampleDyeTapLod(sampler2D tex, vec2 uv, float res, int filt, float lod, float useMip) {
  ${dyeMipBody('sampleDyeClampedBasic(tex, uv, res, filt)')}}
vec4 sampleDyeClampedLod(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime, float lod, float useMip) {
  ${dyeMipBody('sampleDyeClamped(tex, uv, res, filt, mag, ppt, simTime)')}}`;

// The point of the hyperboloid under a pixel. chart: 0 Poincaré's disc, 1 the half-plane, 2 Klein's disc, 4 the band, 5 a radial
// view; and a view so deep in the plane that it is told by an axis of its own (hyp-deep-zoom.js).
export const SCREEN_TO_QPIC_GLSL = `
vec3 screenToQPic(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  if (uDeepAxis.z > 0.5) return deepScreenToQPic(pos, uSize);
  if (chart == 1) {
    vec2 uhp = vec2((pos.x - center.x) / uhpParam.y, max(0.002, (uhpParam.x - pos.y) / uhpParam.y));
    float r2 = dot(uhp, uhp);
    float rx = uhp.x / uhp.y;
    float ry = (r2 - 1.0) / (2.0 * uhp.y);
    float pz = (r2 + 1.0) / (2.0 * uhp.y);
    return vec3(uhpParam.z * rx + uhpParam.w * ry, -uhpParam.w * rx + uhpParam.z * ry, pz);
  }
  if (chart == 4) {
    vec2 b = (uSize.y > uSize.x ? vec2(center.y - pos.y, center.x - pos.x) : vec2(pos.x - center.x, center.y - pos.y)) / uhpParam.y;
    b.y = clamp(b.y, -1.5688, 1.5688);
    return vec3(sinh(b.x), sin(b.y), cosh(b.x)) / cos(b.y);
  }
  if (chart == 2) {
    vec2 k = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
    float r2 = dot(k, k);
    if (r2 >= 0.9995) {
      k *= inversesqrt(r2) * sqrt(0.9995);
      r2 = 0.9995;
    }
    float pz = inversesqrt(max(1e-4, 1.0 - r2));
    return vec3(k * pz, pz);
  }
  if (chart == 5) {
    // (a radial view: the point rho = f^-1(r) from the middle, in the pixel's own direction)
    return radialToQ(vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx));
  }
  vec2 z = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
  float r2 = dot(z, z);
  if (r2 >= 0.9995) {
    z *= inversesqrt(r2) * sqrt(0.9995);
    r2 = 0.9995;
  }
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}`;

/**
 * A point `q` of the hyperboloid brought home: over the wall that it is most beyond, again and again, until it is beyond none
 * or within the circle that fits in the piece; 48 walls at most, and as many as the uniforms say, or a function's arguments
 * (FOLD_ARGS). `lines`: what is done at each wall, whose number is `best`.
 */
export const foldHomeGLSL = (indent, q, lines, { used = 'step', most = 'uMaxFoldSteps', inradius = 'uInradiusCosh', count = 'uWallCount' } = {}) => [
  'for (int step = 0; step < 48; step++) {',
  `  if (${used} >= ${most} || ${q}.z <= ${inradius}) break;`,
  `  int best = worstWallFast(${q}, ${count});`,
  '  if (best < 0) break;',
  ...lines.map((l) => `  ${l}`),
  '}',
].map((l) => indent + l).join('\n');
const FOLD_ARGS = { most: 'maxFoldSteps', inradius: 'inradiusCosh', count: 'wallCount' };

// … brought home to the piece (foldHypQ), and where it lies in the piece's pictures (computeHypUvDom).
export const FOLD_H_DISPLAY_GLSL = SCREEN_TO_QPIC_GLSL + `
` + worstWallGLSL('worstWallFast', 'wallCount') + overWallXYGLSL('overWallFast') + RING_STEP_GLSL + `
uniform float uUhpPeriod;
int gRound = 0;                 // (how many repeats of the piece nearer to its own middle a pixel of a tube's ring was told than it is)
vec3 screenToFoldQ(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  // Only the base ink repeats. The child window, horizon and lighting
  // still use the original pixel. Reduce before constructing large q.
  if (uRingStep.x > 0.0) {
    vec2 k = vec2(pos.x - center.x, center.y - pos.y) / rpx;
    gRound = ringSteps(k);
    return ringNearer(k, gRound);
  }
  if (isStrip()) return stripTold(vec2(pos.x - center.x, center.y - pos.y) / rpx, uRingOwn);
  if (uUhpPeriod > 0.0) pos.x -= uUhpPeriod * round((pos.x - center.x) / uUhpPeriod);
  return screenToQPic(pos, chart, uhpParam, center, rpx);
}
vec3 foldHypQ(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh) {
  vec3 qPic = screenToFoldQ(pos, chart, uhpParam, center, rpx);
  vec3 q = picToDom * qPic;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
${foldHomeGLSL('  ', 'q', ['q = overWallFast(q, best);'], FOLD_ARGS)}
  return q;
}
vec2 computeHypUvDom(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh, vec2 domCenter, vec2 domHalf) {
  vec3 q = foldHypQ(pos, chart, uhpParam, center, rpx, picToDom, wallCount, maxFoldSteps, inradiusCosh);
  return zToUv(toDisc(q), domCenter, domHalf, 0);
}`;

// The zoom window in the picture (fluid-hyp-zoom-gl.js): where it lies, and its ink laid over the piece's, less and less towards
// the window's border and into a cusp (applyHypChild).
export const HYP_CHILD_UNIFORMS_GLSL = `
uniform sampler2D uHypChildDye;
uniform sampler2D uHypSpark;
uniform float uHypSparkGain;
uniform float uHypSparkOver; // 1: they are to be laid over the piece's own ink too, which comes without them
uniform vec2 uHypChildParams; // (halfR > 0 ? 1/(2*halfR) : 0, blendWeight)
uniform float uHypChildDyeRes;
uniform mat3 uHypChildInvC;
uniform float uHypChildNear; // past 16 times: deepNear (hyp-deep-zoom.js)
uniform int uHypChildMode;
uniform vec2 uHypChildCenter;
uniform vec2 uHypChildInv2Half;
uniform float uHypChildFeather;
uniform vec2 uHypChildDyeSize;
uniform vec3 uHypChildRound;  // a tube's ring: how far along the waist its top stands from the window's middle; there and on the strip after how much of it the window's picture comes again (fluid-ring-round.js, windowRound), and how long a repeat is in the piece (ownScale)
`;
export const HYP_CHILD_SAMPLE_GLSL = `
// Only dye is simulated in the window. Composite the parent's current
// premultiplied particles on it before feathering against the lit parent.
// Still pixels share the fold of the dye. Moving pixels accumulate each
// tap in display colors, since successive taps may cross a color wall.
vec2 gHypSparkUv = vec2(0.0);
vec4 gHypSparkSum = vec4(0.0);
float gHypSparkCount = 0.0;
${starsAtGLSL('hypSpark', 'uHypSpark', 'uHypSparkGain', (at) => `clamp(${at}, 0.5 / sz, 1.0 - 0.5 / sz)`)}
// (the pixel's place in the window's frame. Past 16 times it is told from the picture's middle, near which a texel of the window has digits left)
vec3 screenToWindowH(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  return uHypChildInvC * (uDeepAxis.z > 0.5 ? deepScreenToQBy(pos, uSize, uHypChildNear) : screenToQPic(pos, chart, uhpParam, center, rpx));
}
vec2 hypToLocalUhpH(vec3 q) {
  float den = q.y > 0.0 ? (1.0 + q.x * q.x) / max(1e-6, q.z + q.y) : max(1e-6, q.z - q.y);
  den = max(1e-6, den);
  return vec2(q.x / den, 1.0 / den);
}
vec2 hypToLocalBandH(vec3 q) { return vec2(arsinh(q.x / sqrt(1.0 + q.y * q.y)), atan(q.y)); }
// (a place of the window's chart in its picture, which comes again and again along a tube's waist)
vec2 childRoundUv(vec2 at) {
  if (uHypChildRound.y > 0.0) at.x -= uHypChildRound.y * round((at.x - uHypChildCenter.x) / uHypChildRound.y);
  return (at - uHypChildCenter) * uHypChildInv2Half + 0.5;
}
vec4 starsHere() { return gHypSparkCount > 0.0 ? gHypSparkSum / gHypSparkCount : hypSpark(gHypSparkUv); }
vec4 applyHypChild(vec4 baseDye, vec2 pos, float mag) {
  if (uHypSparkOver > 0.5 && uHypSparkGain > 0.0) {
    // (a cusp's own ink, which is laid over the piece's, has none)
    vec4 s = starsHere() * (1.0 - cuspInkShare());
    baseDye = baseDye * (1.0 - s.a) + s;
  }
  if (uHypChildParams.y > 0.001 && uHypChildParams.x > 0.0 && uHypChildDyeRes > 1.0) {
    // Yield to cusp shader ink inside cusps so parent-fed zoom window stays invisible above cusp blend seam.
    float keep = 1.0 - cuspInkShare();
    if (keep <= 0.002) return baseDye;
    // (a window that fades out where another chart has given way to the ring lies on that one's)
    if (isRing() && uHypChildMode != 2) return baseDye;
    vec2 cUv;
    vec3 qChild = isRing() ? vec3(0.0) : isStrip() ? uHypChildInvC * stripTold(vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx, uHypChildRound.z) : screenToWindowH(pos, uChart, uUhp, uCenter, uRpx);
    if (isRing()) {
      // (the window lies on the band, and a pixel is on that by how far round it is and how far out: from no place of the plane, which has no digits twenty units on)
      vec2 k = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx, at = vec2(uHypChildRound.z * uRadial.y * atan(k.x, k.y + 1e-12) + uHypChildRound.x, 1.57079633 + uRadial.y * log(max(length(k), 1e-9)));
      cUv = childRoundUv(at);
    } else if (uHypChildMode != 0) {
      cUv = childRoundUv(uHypChildMode == 1 ? hypToLocalUhpH(qChild) : hypToLocalBandH(qChild));
    } else {
      vec2 zChild = qChild.xy / max(1.0, 1.0 + qChild.z);
      vec2 inv2H = uHypChildInv2Half.x > 0.0 ? uHypChildInv2Half : vec2(uHypChildParams.x);
      cUv = (zChild - uHypChildCenter) * inv2H + 0.5;
    }
    float fWidth = uHypChildFeather > 0.0 ? uHypChildFeather : 0.085;
    float edgeMin = min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y));
    if (edgeMin > 0.004) {
      float t = clamp((edgeMin - 0.004) / fWidth, 0.0, 1.0);
      float edge = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
      vec2 cSize = uHypChildDyeSize.x > 1.0 ? uHypChildDyeSize : vec2(uHypChildDyeRes);
      float cMag = uFilter == 0 ? viewMagFromUv2(cUv, cSize) : 0.0;
      float cPpt = uFilter == 0 ? viewPptFromUv2(cUv, cSize) : 0.0;
      vec4 childCol = sampleDyeClamped(uHypChildDye, cUv, cSize, uFilter, cMag, cPpt, uSimTime);
      if (uHypSparkGain > 0.0) {
        vec4 s = starsHere();
        childCol = childCol * (1.0 - s.a) + s;
      }
      return mix(baseDye, childCol, edge * uHypChildParams.y * keep);
    }
  }
  return baseDye;
}
`;

// The chart, the picture on the screen, and the box of the disc that the piece's pictures show.
export const H_SCREEN_UNIFORMS_GLSL = `uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;` + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + RADIAL_GLSL + STRIP_TOLD_GLSL;

// A colour symmetry (COLOR_TURN_GLSL): what each wall of the way home does to the copy's colours, and the ink of a place in the colours of its copy.
export const COLOR_SYM_H_GLSL = COLOR_TURN_GLSL + INKS_ROUND_GLSL + `
// (the inks of the copy that a pixel's way home begins at, once screenToFoldQ has told it)
ivec3 inkFrom() { ivec3 perm = ivec3(uColorPerm0 + 0.5); return isRing() && wallsTell() ? inksRound(perm, gRound) : perm; }
ivec3 stepColorPerm(ivec3 perm, int wallIdx) { return crossInk(perm, int(uWallInv0[wallIdx].w + 0.5)); }
vec4 applyColorSym3(vec4 dye, ivec3 perm) { return vec4(inkTurned(dye.rgb, perm), dye.a); }
vec3 foldHypQColor(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh, out ivec3 permOut) {
  vec3 qPic = screenToFoldQ(pos, chart, uhpParam, center, rpx);
  vec3 q = picToDom * qPic;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  ivec3 perm = inkFrom();
${foldHomeGLSL('  ', 'q', ['q = overWallFast(q, best);', 'if (wallsTell()) perm = stepColorPerm(perm, best);'], FOLD_ARGS)}
  permOut = perm;
  return q;
}`;

// Where a point q that is home lies in the piece's pictures, on the sheet that the walls have led to (perm.z) where they have any; a funnel's ends beyond them.
export const DOM_UV_H_GLSL = `
vec2 domUvOf(vec3 q, ivec3 perm) {
  if (uHasFunnel == 0) return zToUv(toDisc(q), uDomCenter, uDomHalf, perm.z);
  vec2 at = atOf(toDisc(q), uDomCenter, uDomHalf);
  return uSheets == 0 ? at : any(greaterThan(abs(at - 0.5), vec2(0.5))) ? vec2(-1.0) : onSheet(at, perm.z);
}`;

// The same for a picture at rest, whose pixel shows one place: what the copy has that it lies in (inkIs, first of all; `lod`: at which of the ink's coarser copies it is
// read, for where the copies are some pixels wide the colours of all of them are seen as one), then its ink with the stars that lie on it.
//
// inkSlope tells the relief its slopes by the ink two pixels to every side. A card's own difference is one for two pixels, and the shine goes by the eighteenth power of it: along a steep edge that made a row of bright teeth, two pixels each, as
// along the arms of ∗642's star three times in by the rim (QUEUE.md, item 64; until Mon 28 Dec 2026). Where the ink is another layer's, or too coarse or too fine for a relief, it says nothing. (uReliefRead: is it asked for in this picture?
// fluid-display-hyp-shut.js)
export const INK_AT_REST_GLSL = `
uniform float uReliefRead;
ivec3 gInkHere = ivec3(0);
float gInksAsOne = 0.0;
void inkIs(ivec3 perm, float lod) {
  gInkHere = perm;
  gInksAsOne = smoothstep(float(pieceSide() > 512.0 ? 7.2 : 6.2), float(pieceSide() > 512.0 ? 9.4 : 8.4), lod);
}
vec3 inkHere(vec3 rgb) {
  vec3 c = inkTurned(rgb, gInkHere);
  return gInksAsOne > 0.0 ? mix(c, inkFar(c), gInksAsOne) : c;
}
vec4 inkAtRest(vec4 dye, vec2 uv) {
  if (uHypSparkGain > 0.0) {
    gHypSparkSum = hypSpark(uv);
    gHypSparkSum.rgb = inkTurned(gHypSparkSum.rgb, gInkHere);
    gHypSparkCount = 1.0;
  }
  return vec4(inkHere(dye.rgb), dye.a);
}
float reliefAt(vec2 uv, float level) {
  vec4 ink = textureLod(uDye, uv, level);
  return reliefOf(uColorSym != 0 ? vec4(inkHere(ink.rgb), ink.a) : ink);
}
void inkSlope(vec2 uv, float mag, float lod) {
  vec2 right = 2.0 * dFdx(uv), up = 2.0 * dFdy(uv);
  // (asked of the picture, and not of each pixel, how steep it is there: behind such a question the compiler for the card on a Mac died of this program, and the page lost its contexts)
  if (uReliefRead > 0.5 && uCuspCount == 0 && uHypChildParams.y <= 0.001) {
    // (at the ink's coarser copy that the picture itself is read from; and not over a wall that takes the place elsewhere)
    float level = uUseMip > 0.5 ? max(0.0, lod) : 0.0, step = max(length(right), length(up)) * float(uDyeRes);
    float here = 2.0 * reliefAt(uv, level), r = reliefAt(uv + right, level), l = reliefAt(uv - right, level), u = reliefAt(uv + up, level), d = reliefAt(uv - up, level);
    gSlope = vec4(0.25 * (r - l), 0.25 * (u - d), 0.25 * max(abs(r + l - here), abs(u + d - here)), step > 96.0 ? 0.0 : (1.0 - smoothstep(0.4, 0.6, mag)) * (1.0 - smoothstep(4.2, 6.2, lod)));
  }
}`;

// The levels of the ink's coarser copies from which its light is averaged (uLinMip): from the first on the average is mixed in, from the
// second on it is all that is seen.
const LIGHT_FROM = '1.2', LIGHT_ALONE = '2.6';

// The ink of one moment of an exposure, at a place that is home: averaged as light (uLinMip) where many texels fall on a pixel.
export const SAMPLE_TAP_H_GLSL = DOM_UV_H_GLSL + `
vec4 sampleTapRawH(vec2 pos, vec3 qTap, ivec3 perm) {
  vec2 uvTap = domUvOf(qTap, perm);
  if (uHypSparkGain > 0.0 && (uHypSparkOver > 0.5 || uHypChildParams.y > 0.001)) {
    vec4 s = hypSpark(uvTap);
    gHypSparkSum += uColorSym != 0 ? applyColorSym3(s, perm) : s;
    gHypSparkCount += 1.0;
  }
  float lodTap = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvTap, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
  if (uHasLinMip > 0.5 && uUseMip > 0.5 && uColorSym != 1 && uHasFunnel == 0 && lodTap > ${LIGHT_FROM}) {
    float topLod = log2(max(2.0, pieceSide()));
    float topLinLod = max(2.0, topLod - uLinMipShift);
    vec4 m = lightAt(uvTap, lodTap);
    if (lodTap > topLod - 3.2) {
      vec4 infMean = sampleDomainInteriorMean(uLinMip, max(1.0, topLinLod - 2.0));
      m = mix(m, infMean, smoothstep(topLod - 3.2, topLod - 0.8, lodTap));
    }
    float ma = clamp(m.a, 0.0, 1.0);
    if (ma <= 1e-4) return vec4(0.0);
    vec3 mSrgb = linToSrgb(clamp(m.rgb / ma, 0.0, 1.0));
    vec4 mDye = vec4(mSrgb * ma, ma);
    if (lodTap >= ${LIGHT_ALONE} || uFilter == 1) return mDye;
    vec4 bDye = sampleDyeTapLod(uDye, uvTap, float(uDyeRes), uFilter, 0.0, 0.0);
    return mix(bDye, mDye, smoothstep(${LIGHT_FROM}, ${LIGHT_ALONE}, lodTap));
  }
  return sampleDyeTapLod(uDye, uvTap, float(uDyeRes), uFilter, lodTap, uUseMip);
}`;

// A move of Poincaré's disc, g = (a, b) of two complex numbers: w goes to (a w + b) / (conj(b) w + conj(a)).
export const MOBIUS_H_APPLY_GLSL = `
vec2 mobiusApplyH(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z, ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x, di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}`;

// The first lines of a display's main(): the pixel (pos), how far beyond the picture's rim it is (distRim), and how much of it
// the picture covers.
export const rimSetupH = (opaque = false, needSoft = true) => `
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float bandRim = abs(uSize.y > uSize.x ? (pos.x - uCenter.x) : (pos.y - uCenter.y)) - 1.57079632679 * uUhp.y;
  float distRim = uDeepAxis.z > 0.5 ? deepDistRimAt(pos, uSize) : (uChart == 1 ? (pos.y - uUhp.x) : uChart == 4 ? bandRim : roundBeyond(length(pos - uCenter), uRpx));
  float rimCov = ${opaque ? 'uOpaqueRim > 0.5 ? (distRim < 2.0 / max(1.0, uDpr) ? 1.0 : 0.0) : ' : ''}clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;${needSoft ? `
  float rimSoft = (uChart == 0 || uChart == 2) ? 1.0 : ${opaque ? 'uOpaqueRim > 0.5 ? 1.0 : ' : ''}smoothstep(0.0, 2.0, -distRim * uDpr);
  if (uChart == 5) rimSoft = 1.0;   // (a radial view's rim is a circle as the disc's is)` : ''}`;

// The last lines: the ink averaged as light where many copies fall on a pixel, and along a disc's rim the light of them all.
// Where that average covers the pixel whole (onlyLightH), the ink itself need be neither read nor shaded: on *642's disc three
// pixels in four. (The relief goes by the ink's slope from a pixel to the next, so none is left out beside one that is seen.)
//
// The average is the brighter of the two where the ink is thin: it lays the ink over the ground as light, and the ink itself is laid
// as color. So a moving frame's smaller picture takes as much of it as the window's own pixels would, and one whose ink has just gone to
// another grid as much as before, and goes over by degrees (uCoarser: by how many levels the picture's pixels are larger, less those that the ink's texels are for that second). Until Thu 24 Dec 2026 it went by its own pixels, and the moving Jets were 4 to 7 % too bright, on a phone
// up to 13 %.
//
// On a wheel of inks (COLOR_TURN_GLSL) the average is of the light of the ink at home. Each copy has another, but no more than an ink has: it is taken for an ink of that light, and turned as one. (∗238c's
// three inks in slots have no such average. By the mean of the ink itself, as there, the rim of 3333 in three colours had a third of its light: Sun 27 Dec 2026.)
export const HYP_RIM_FINISH_GLSL = LIN_MIP_HELPER_GLSL + `
uniform float uCoarser;
// (the light at a place, averaged over so many texels of the ink as its copy \`lod\` levels down has)
vec4 lightAt(vec2 uv, float lod) {
  float l = max(0.0, lod - uLinMipShift);
  return textureLod(uLinMip, heldAtLod(uv, 0.002, l, pieceSide() * exp2(-uLinMipShift)), l);
}
vec4 lightAsInk(vec4 m, bool ofAll) {
  float a = clamp(m.a, 0.0, 1.0);
  if (a <= 1e-4) return m;
  vec3 ink = linToSrgb(clamp(m.rgb / a, 0.0, 1.0));
  return vec4(a * srgbToLin(clamp(ofAll ? inkFar(ink) : inkHere(ink), 0.0, 1.0)), m.a);
}
bool onlyLightH(float lod) {
  return lod - uCoarser - fwidth(lod) >= ${LIGHT_ALONE} && uHasLinMip > 0.5 && uUseMip > 0.5 && uOverlay <= 0.5 && uHasFunnel == 0;
}
vec4 applyHyperbolicRimAndMip(vec4 shaded, vec2 uvDom, float lod, float distRim, float rimCov, float cuspShare, int colorSym, int isOpaqueRim) {
  if (uOverlay > 0.5 || uHasFunnel != 0) return shaded;
  float topLod = log2(max(2.0, pieceSide()));
  bool isDiscRim = uChart == 0 || uChart == 2;
  vec3 groundShaded = ${fluidGroundGLSL('uDark')};
  vec3 gLin = srgbToLin(clamp(groundShaded, 0.0, 1.0));
  vec3 colLin = srgbToLin(clamp(shaded.rgb / max(1e-4, rimCov), 0.0, 1.0));
  // (the mean of the whole piece, five reads, is seen along the rim and where the copies are a few pixels wide, and asked for there alone)
  vec4 infMean = vec4(0.0);
  bool haveInf = false, atRim = isDiscRim && isOpaqueRim == 0 && distRim > -3.0;
  if (uHasLinMip > 0.5 && uUseMip > 0.5 && colorSym != 1) {
    float topLinLod = max(2.0, topLod - uLinMipShift);
    if (atRim || lod > topLod - 3.2) infMean = sampleDomainInteriorMean(uLinMip, max(1.0, topLinLod - 2.0));
    haveInf = true;
    if (lod - uCoarser > ${LIGHT_FROM} && (1.0 - cuspShare) > 0.01) {
      vec4 m = lightAt(uvDom, lod);
      if (lod > topLod - 3.2) m = mix(m, infMean, smoothstep(topLod - 3.2, topLod - 0.8, lod));
      if (colorSym != 0) m = lightAsInk(m, false);
      vec3 mipLin = linMipOpticalLin(m, groundShaded);
      float lodW = smoothstep(${LIGHT_FROM}, ${LIGHT_ALONE}, lod - uCoarser) * (1.0 - cuspShare * (1.0 - smoothstep(topLod - 2.5, topLod - 0.5, lod)));
      colLin = mix(colLin, mipLin, lodW);
    }
    if (colorSym != 0) infMean = lightAsInk(infMean, true);
  } else if (atRim && uUseMip > 0.5) {
    vec4 dm = sampleDomainInteriorMean(uDye, max(2.0, topLod - 2.5));
    float da = clamp(dm.a, 0.0, 1.0);
    if (da > 1e-4) {
      vec3 dInk = clamp(dm.rgb / da, 0.0, 1.0);
      if (colorSym != 0) dInk = inkFar(dInk);
      vec3 shadedInk = uDark > 0.5
        ? dInk * (1.0 + 0.18 * smoothstep(0.15, 0.75, dot(dInk, vec3(0.299, 0.587, 0.114))))
        : pow(dInk, vec3(1.18)) * 0.90;
      infMean = vec4(da * srgbToLin(clamp(shadedInk, 0.0, 1.0)), da);
    }
    haveInf = true;
  }
  if (atRim && haveInf) {
    float infA = clamp(infMean.a, 0.0, 1.0);
    float hasInf = smoothstep(0.004, 0.06, infA);
    if (hasInf > 0.0) {
      vec3 infLin = clamp(gLin * (1.0 - infA) + infMean.rgb, 0.0, 1.0);
      vec3 pureInkLin = clamp(infMean.rgb / max(1e-4, infA), 0.0, 1.0);
      vec3 rimLin = uDark > 0.5
        ? clamp(infLin * 1.45 + 0.18 * pureInkLin + 0.012, 0.0, 1.0)
        : mix(infLin, pureInkLin, 0.55);
      float rimBand = smoothstep(-2.6, -0.5, distRim);
      colLin = mix(colLin, rimLin, 0.88 * rimBand * hasInf);
    }
  }
  return vec4(linToSrgb(clamp(colLin, 0.0, 1.0)) * rimCov, rimCov);
}
`;
