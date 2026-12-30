// fluid-shaders-flow-h.js — The shutter of a moving hyperbolic picture that slides one sharp picture along the camera's own flow,
// in the charts where the whole picture moves by one Moebius map (FLOW_FLUID_H_FS).

import { SRGB_LINEAR_GLSL } from './vendor/motion/flow-blur.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL } from './hyp-deep-zoom.js';
import { RADIAL_GLSL, STRIP_SLIDE_GLSL } from './radial-chart.js';
import { GLSL_HDR } from './fluid-shaders-common.js';
import { MOBIUS_H_APPLY_GLSL } from './fluid-shaders-parts-h.js';

/** The moments that a pass of this program has places for. */
export const FLOW_H_MOST = 24;

// Keep the radius decision outside the hot pan loop. Both paths use the
// same inverse camera move, visibility weights and linear-light average.
// (`from`: the place that w is, as the picture has it)
const discFlowPosition = (from) => `vec2 wj = mobiusApplyH(uTapsMat[j], w);
      vec2 pj = uChart == 2 ? ((2.0 * wj) / (1.0 + dot(wj, wj))) : uChart == 5 ? (slidesStrip(uTapsMat[j]) ? slidOnStrip(uTapsMat[j], ${from}) : radialFromW(wj)) : wj;
      vec2 posj = uRect.xy + (pj + past) * uRect.z;`;
const discFlowTap = (from) => `${discFlowPosition(from)}
      float weight = shown > 0.0 && cropped ? visibleTap(posj, prev, j, vec2(0.0)) : 1.0;
      if (uShaped > 0.5) weight *= uTapW[j];
      prev = posj;
      if (weight > 0.0) {
        if (shown > 0.0) acc += weight * shown * sampleLin(clamp((posj * invCss) * srcScale, halfSrcPx, uvSrcMax));
        wSum += weight;
      }`;

// A zoom takes the rim along with the pattern inside, and so does a hand that takes the whole picture: a place that the rim has crossed since the picture before has as much of the plane as it had for as long as it had it. So a moment that
// stands outside of the rim counts, and has no light (rimShows, of how far outside it stands, px): in the pass that reads the sharp picture, whose rim is as wide as it can be told, for what that has averaged has the rim in it. (Until Mon 28 Dec
// 2026 such moments were left out, and the picture was cut where the rim stands now. As the disc grew, the strip that it had come over was the mean of its last few moments alone, and those lay by the rim, where the small copies are a px or
// two wide: a grey comb as wide as the step, for as long as a zoom went in by the rim.)

// The branches of FLOW_FLUID_H_FS's main() that end the program before the discs: a view deep into the plane, where only the
// size changes (hyp-deep-zoom.js) …
const FLOW_DEEP_GLSL = `  if (uDeepAxis.z > 0.5) {
    vec2 srcScaleD = max(vec2(1e-4), uSrcScale);
    vec2 srcSzD = vec2(textureSize(uSrc, 0));
    vec2 halfSrcPxD = 0.5 / max(vec2(1.0), srcSzD);
    vec2 uvSrcMaxD = max(halfSrcPxD, srcScaleD - halfSrcPxD);
    vec2 uv0SrcD = clamp(uv0 * srcScaleD, halfSrcPxD, uvSrcMaxD);
    vec2 invCssD = 1.0 / uCssSize;
    vec4 accD = vec4(0.0);
    float wSumD = 0.0;
    float gainD = uRadiusStep.x;
    for (int j = 0; j < ${FLOW_H_MOST}; j++) {
      if (j >= uTaps) break;
      vec2 posj = uZoomOffset + (cssPos - uZoomOffset) * gainD;
      gainD *= uRadiusStep.y;
      float shown = rimShows(deepDistRimAt(vec2(posj.x, uCssSize.y - posj.y), uCssSize));
      if (shown > 0.0 && (posj.x < 0.0 || posj.x > uCssSize.x || posj.y < 0.0 || posj.y > uCssSize.y)) continue;
      float wj = uShaped > 0.5 ? uTapW[j] : 1.0;
      if (shown > 0.0) accD += wj * shown * sampleLin(clamp((posj * invCssD) * srcScaleD, halfSrcPxD, uvSrcMaxD));
      wSumD += wj;
    }
    o = finishFlow(accD, wSumD, uv0SrcD);
    return;
  }`;

// … the band …
const FLOW_BAND_GLSL = `  if (uChart == 4) {
    // (the band is the half-plane whose point at infinity is its endless end, through a logarithm: w = e^x (-sin y, cos y),
    // and the same matrices move it, chart.js; rotated 90 deg CCW upright when uCssSize.y > uCssSize.x)
    vec2 z = (bandUpright ? vec2(cssPos.y - uRect.y, uRect.x - cssPos.x) : (cssPos - uRect.xy)) / uUhp.y;
    // (half a px from the rim, however large the strip is, as in the discs below)
    if (!zooms && abs(z.y) >= 1.5707963 - min(0.000196, 0.5 / uUhp.y)) {
      vec4 res = encodeOut(sampleLin(uv0Src));
      o = uApplyRim > 0.5 ? res * rimCov : res;
      return;
    }
    if (uBandPairs > 0 && (bandUpright ? min(uv0.y, 1.0 - uv0.y) > 8.0 * uDstInv.y : min(uv0.x, 1.0 - uv0.x) > 8.0 * uDstInv.x)) {
      for (int j = 0; j < 4; j++) {
        if (j >= uBandPairs) break;
        vec2 tap = uBandReads[j];
        acc += tap.y * sampleLin(uv0Src + (bandUpright ? vec2(0.0, tap.x / srcSz.y) : vec2(tap.x / srcSz.x, 0.0)));
      }
      o = encodeOut(acc) * rimCov;
      return;
    }
    vec2 w0 = exp(z.x) * vec2(-sin(z.y), cos(z.y));
    if (uBandCubics > 0 && bandOnCubics(w0, cssPos, bandUpright, invCss * srcScale, acc)) {
      o = encodeOut(acc / float(uTaps));
      return;
    }
    acc = vec4(0.0);
    float sum = 0.0, gain = zooms ? uRadiusStep.x : 1.0;
    for (int j = 0; j < ${FLOW_H_MOST}; j++) {
      if (j >= uTaps) break;
      // (a zoom of the same step: past 16 times one of the screen, uAbout, which is made first)
      vec2 from = cssPos, w = w0;
      if (uAbout.z > 0.5) {
        from = mix(uAbout.xy, cssPos, gain);
        vec2 zt = (bandUpright ? vec2(from.y - uRect.y, uRect.x - from.x) : (from - uRect.xy)) / uUhp.y;
        w = exp(zt.x) * vec2(-sin(zt.y), cos(zt.y));
      }
      vec2 posj = bandPlace(uTapsMat[j], w, from, bandUpright);
      // (… and below one about the strip's middle)
      if (zooms) { if (uAbout.z < 0.5) posj = mix(uRect.xy, posj, gain); gain *= uRadiusStep.y; }
      float shown = zooms ? rimShows(abs(bandUpright ? posj.x - uRect.x : posj.y - uRect.y) - 1.57079632679 * uUhp.y) : 1.0;
      float weight = shown > 0.0 ? visibleTap(posj, prev, j, vec2(0.0)) : 1.0;
      if (uShaped > 0.5) weight *= uTapW[j];
      prev = posj;
      if (weight > 0.0) {
        if (shown > 0.0) acc += weight * shown * sampleLin(clamp((clamp(posj, vec2(0.0), uCssSize) * invCss) * srcScale, halfSrcPx, uvSrcMax));
        sum += weight;
      }
    }
    o = finishFlow(acc, sum, uv0Src) * rimCov;
    return;
  }`;

// … and the half-plane.
const FLOW_HALF_PLANE_GLSL = `  if (uChart == 1) {
    vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
    if (!zooms && uhp.y <= 0.0001) {
      vec4 res = encodeOut(sampleLin(uv0Src));
      o = uApplyRim > 0.5 ? res * rimCov : res;
      return;
    }
    float wSum = 0.0, gain = zooms ? uRadiusStep.x : 1.0;
    vec2 origin = vec2(uRect.x, uUhp.x);
    for (int j = 0; j < ${FLOW_H_MOST}; j++) {
      if (j >= uTaps) break;
      vec2 posj = origin + uhpMobApplyF(uTapsMat[j], uAbout.z > 0.5 ? (mix(uAbout.xy, cssPos, gain) - origin) / uUhp.y : uhp) * uUhp.y;
      // (a zoom makes the picture larger about the chart's own middle, one unit over its foot; or, past 16 times, it is one of the screen, uAbout, and is made first)
      if (zooms) { if (uAbout.z < 0.5) posj = mix(origin + vec2(0.0, uUhp.y), posj, gain); gain *= uRadiusStep.y; }
      float shown = zooms ? rimShows(uUhp.x - posj.y) : 1.0;
      float weight = shown > 0.0 ? visibleTap(posj, prev, j, vec2(0.0, zooms ? 0.0 : max(0.0, uUhp.x))) : 1.0;
      if (uShaped > 0.5) weight *= uTapW[j];
      prev = posj;
      if (weight > 0.0) {
        if (shown > 0.0) acc += weight * shown * sampleLin(clamp((max(posj, vec2(0.0, uUhp.x)) * invCss) * srcScale, halfSrcPx, uvSrcMax));
        wSum += weight;
      }
    }
    o = finishFlow(acc, wSum, uv0Src) * rimCov;
    return;
  }`;

// Lazy-compiled exact Lie-group hyperbolic flow blur for Fluid/Jets (Disc, UHP, Klein, Band).
// Renders 1 sharp pass into shutSharpFbo and averages it over the moments of uTapsMat along exact PSU(1,1) /
// PSL(2,R) flow curves (fluid-display-hyp-shut.js lays them in two or three passes, evenly over the step from the pose of the frame
// before to this one), so outer edges blur smoothly along curved equidistant arcs with zero fold-budget drop-off.
// uShaped: the pass that paints the screen weighs its moments by the shape of a fast frame's exposure (uTapW, of mean
// 1: exposure.js, exposureWeights). At 0, as it stands when nothing sets it, they are alike.
export const FLOW_FLUID_H_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform int uChart;      // 0: Disc, 1: UHP, 2: Klein, 4: Band, 5: a radial view, or the geodesic strip (radial-chart.js)
uniform vec4 uRect;      // (cx, H - cy, Rpx, log radius change) in Y-up CSS px
uniform vec2 uRadiusStep; // First projected scale and factor per tap in this pass
uniform vec2 uZoomOffset; // Current centre minus pivot, disc radii, Y up
uniform vec3 uAbout;     // past 16 times on the band and in the half-plane: the place that a zoom leaves where it is, in Y-up CSS px, and 1
uniform float uFromSharp; // 1.0 in the pass that reads the sharp picture itself
uniform int uBandCubics; // an inner pass of the band: in how many stretches its moments stand on cubics (0: each exact)
uniform int uBandPairs;
uniform vec2 uBandReads[4]; // signed texel offset, fraction of the exposure
uniform vec4 uUhp;       // (H - y0, S, cosA, sinA) in Y-up CSS px
uniform vec2 uCssSize;   // what the sharp picture shows, in CSS px: the window, or a box about it (fluid-hyp-source.js)
uniform vec4 uDstBox;    // what this pass paints of it: its size, and its left bottom corner there, in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec2 uSrcScale;  // (activeW/texW, activeH/texH)
uniform float uDpr;
uniform float uApplyRim; // 1.0 on final screen pass to apply crisp antialiased disc/UHP rim
uniform int uTaps;
uniform vec4 uTapsMat[${FLOW_H_MOST}];
uniform float uTapW[${FLOW_H_MOST}];
uniform float uShaped;
uniform float uFirstSpan;  // the time from one moment to the next, by the first one's from this picture's own (visibleTap)
out vec4 o;
` + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + RADIAL_GLSL + STRIP_SLIDE_GLSL + `
// (a radial view, chart 5: the picture's point, in the rim's radii, to Poincare's disc and back)
vec2 radialToW(vec2 q) { vec3 Q = radialToQ(q); return Q.xy / (1.0 + Q.z); }
vec2 radialFromW(vec2 w) { float d = max(1e-7, 1.0 - dot(w, w)); return radialFromQ(vec3(2.0 * w, 1.0 + dot(w, w)) / d); }
` + SRGB_LINEAR_GLSL + MOBIUS_H_APPLY_GLSL + `
vec2 uhpMobApplyF(vec4 m, vec2 z) {
  float dr = m.z * z.x + m.w;
  float di = m.z * z.y;
  float invD = 1.0 / max(1e-20, dr * dr + di * di);
  float nr = m.x * z.x + m.y;
  return vec2((nr * dr + m.x * z.y * di) * invD, z.y * invD);
}
// Where the camera move m takes a place of the band (w0: that place as a point of the half-plane).
vec2 bandPlace(vec4 m, vec2 w0, vec2 cssPos, bool upright) {
  if (abs(m.y) + abs(m.z) < 1e-6) {
    float ds = log(m.x / m.w) * uUhp.y;
    return cssPos + (upright ? vec2(0.0, ds) : vec2(ds, 0.0));   // (a slide along the strip: every place goes as far)
  }
  vec2 wj = uhpMobApplyF(m, w0);
  vec2 zj = vec2(0.5 * log(max(1e-20, dot(wj, wj))), atan(-wj.x, wj.y)) * uUhp.y;
  return uRect.xy + (upright ? vec2(-zj.y, zj.x) : zj);
}
// The moments of an inner pass, alike in weight, along a short piece of the way: in each stretch four of them are placed
// exactly and the rest stand on the cubic through those four. (A finger across the strip asks for 29 moments a pixel before
// the last pass, and each exact place costs a logarithm and an arc tangent.) It is false where the way may leave the picture,
// for there each moment is weighed by what of its time is inside, and where it bends too much for a cubic: with a last term
// of 16 px a moment still stands within 0.3 px of its place.
bool bandOnCubics(vec2 w0, vec2 cssPos, bool upright, vec2 toUv, inout vec4 acc) {
  for (int k = 0; k < 5; k++) {   // (24 moments at the most, and over four to a stretch: bandCubics)
    if (k >= uBandCubics) break;
    int first = k * uTaps / uBandCubics, last = (k + 1) * uTaps / uBandCubics - 1 - first, i1 = (last + 1) / 3, i2 = last - i1;
    vec2 a = bandPlace(uTapsMat[first], w0, cssPos, upright), b = bandPlace(uTapsMat[first + i1], w0, cssPos, upright);
    vec2 c = bandPlace(uTapsMat[first + i2], w0, cssPos, upright), d = bandPlace(uTapsMat[first + last], w0, cssPos, upright);
    vec2 lo = min(min(a, b), min(c, d)), hi = max(max(a, b), max(c, d)), room = 1.0 + 0.5 * (hi - lo);
    // (Newton's divided differences)
    float t1 = float(i1), t2 = float(i2), t3 = float(last);
    vec2 ab = (b - a) / t1, bc = (c - b) / (t2 - t1), cd = (d - c) / (t3 - t2);
    vec2 abc = (bc - ab) / t2, bcd = (cd - bc) / (t3 - t1), abcd = (bcd - abc) / t3, bend = t3 * t3 * t3 * abcd;
    if (any(lessThan(lo, room)) || any(greaterThan(hi + room, uCssSize)) || dot(bend, bend) > 256.0) return false;
    a *= toUv; ab *= toUv; abc *= toUv; abcd *= toUv;
    for (int i = 0; i < ${FLOW_H_MOST}; i++) {
      if (i > last) break;
      float t = float(i);
      acc += sampleLin(a + t * (ab + (t - t1) * (abc + (t - t2) * abcd)));
    }
  }
  return true;
}
// Each tap covers a time interval. Clip that interval to the visible
// source using its local projected width. (The first has no tap before
// it: its way from the pixel's own place tells the width.)
float visibleTap(vec2 p, vec2 prev, int j, vec2 lo) {
  vec2 span = abs(p - prev);
  if (j == 0) span *= uFirstSpan;
  vec2 dist = min(p - lo, uCssSize - p);
  vec2 coverage = 0.5 + dist / max(span, vec2(0.001));
  return clamp(min(coverage.x, coverage.y), 0.0, 1.0);
}
// (how much of a moment shows the plane that stands so far outside of the rim, px)
float rimShows(float past) { return uFromSharp > 0.5 ? clamp(0.5 - past * uDpr, 0.0, 1.0) : 1.0; }
vec4 finishFlow(vec4 acc, float wSum, vec2 here) {
  if (wSum < 1.0) acc += (1.0 - wSum) * sampleLin(here);
  return encodeOut(acc / max(1.0, wSum));
}
void main() {
  vec2 cssPos = gl_FragCoord.xy * uDstInv * uDstBox.xy + uDstBox.zw;
  vec2 uv0 = cssPos / uCssSize;
${FLOW_DEEP_GLSL}
  bool bandUpright = uCssSize.y > uCssSize.x, zooms = uRect.w != 0.0;
  float bandRim = abs(bandUpright ? (cssPos.x - uRect.x) : (cssPos.y - uRect.y)) - 1.57079632679 * uUhp.y;
  float distRim = uChart == 1 ? (uUhp.x - cssPos.y) : uChart == 4 ? bandRim : roundBeyond(length(cssPos - uRect.xy), uRect.z);
  float rimCov = uApplyRim > 0.5 && !zooms ? clamp(0.5 - distRim * uDpr, 0.0, 1.0) : 1.0;
  if (rimCov <= 0.002) discard;
  vec2 srcScale = max(vec2(1e-4), uSrcScale);
  vec2 srcSz = vec2(textureSize(uSrc, 0));
  vec2 halfSrcPx = 0.5 / max(vec2(1.0), srcSz);
  vec2 uvSrcMax = max(halfSrcPx, srcScale - halfSrcPx);
  vec2 uv0Src = clamp(uv0 * srcScale, halfSrcPx, uvSrcMax);
  vec2 invCss = 1.0 / uCssSize;
  vec2 prev = cssPos;
  vec4 acc = vec4(0.0);
${FLOW_BAND_GLSL}
${FLOW_HALF_PLANE_GLSL}
  vec2 q = (cssPos - uRect.xy) / uRect.z;
  float r2 = dot(q, q);
  // (Half a px inside of the rim, however large the disc is. Past 16 times 0.9995 of its radius squared is 28 px from the rim at 300 times and 94 at
  // 1,000, and all that lay nearer was read from that line: flat bars in each picture of a drag, where at rest the small copies stand.)
  float held = 1.0 - min(0.0005, 1.0 / uRect.z);
  if (r2 >= held && !zooms) {
    q *= inversesqrt(max(1e-8, r2)) * sqrt(held);
    r2 = held;
  }
  float wSum = 0.0, shown = 1.0;
  vec2 past = vec2(0.0);
  // An uncropped disc stays inside its source rectangle under every isometry.
  vec2 inset = min(uRect.xy, uCssSize - uRect.xy);
  bool cropped = uRect.z > min(inset.x, inset.y);
  if (!zooms) {
    vec2 w = uChart == 2 ? (q / (1.0 + sqrt(max(0.0, 1.0 - r2)))) : uChart == 5 ? radialToW(q) : q;
    // With a complete disc and hardware linear filtering, all moments
    // contribute. Leave visibility and colour conversion out of this loop.
    if (!cropped && uSrcLinear > 0.5 && uSrcFlipY <= 0.5) {
      for (int j = 0; j < ${FLOW_H_MOST}; j++) {
        if (j >= uTaps) break;
        ${discFlowPosition('q')}
        float weight = uShaped > 0.5 ? uTapW[j] : 1.0;
        acc += weight * texture(uSrc, clamp((posj * invCss) * srcScale, halfSrcPx, uvSrcMax));
        wSum += weight;
      }
    } else {
      for (int j = 0; j < ${FLOW_H_MOST}; j++) {
        if (j >= uTaps) break;
        ${discFlowTap('q')}
      }
    }
  } else {
    float gain = uRadiusStep.x;
    for (int j = 0; j < ${FLOW_H_MOST}; j++) {
      if (j >= uTaps) break;
      // Scale in the displayed chart before the inverse camera move.
      // A centred inner pass may re-enter the visible disc at later taps.
      vec2 qt = q * gain + uZoomOffset * (gain - 1.0);
      float rr = dot(qt, qt);
      shown = rimShows(roundBeyond(sqrt(rr), 1.0) * uRect.z);
      gain *= uRadiusStep.y;
      // (what an earlier pass has laid outside of the rim goes as the rim beside it does)
      past = vec2(0.0);
      if (rr >= held) { vec2 on = qt * sqrt(held / rr); past = qt - on; qt = on; rr = held; }
      vec2 w = uChart == 2 ? qt / (1.0 + sqrt(1.0 - rr)) : uChart == 5 ? radialToW(qt) : qt;
      ${discFlowTap('qt')}
    }
  }
  o = finishFlow(acc, wSum, uv0Src) * rimCov;
}`;
