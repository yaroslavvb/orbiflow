// fluid-shaders-shade.js — How an ink looks on its ground, in every display of the fluid: the relief, the shine and the fine
// eddies of a picture enlarged (SHADE_FLUID_GLSL), and the reading of the ink where many texels fall on a pixel, averaged as
// light (LIN_MIP_…).

import { SRGB_GLSL } from './gl-utils.js';
import { fluidGroundGLSL, buildCatmull5TapGLSL, CLAMP_TAPS_GLSL } from './fluid-shaders-common.js';

// How much the picture is enlarged at a pixel (viewMagFromUv, viewPptFromUv), the fine eddies an enlarged one is given (msCascade),
// and the relief and the shine of the ink over its ground (shadeFluidCore). `inked`: the question whether a pixel has any.
const shadeFluidGLSL = (inked) => `
uniform float uMsCascade;
// Screen-space magnification factor in [0, 1] from domain UV derivatives:
// 0 at well-sampled regions (e.g. bottom of UHP or normal disc), -> 1 when magnified (top of UHP, Klein o∞, phone *632, or zoomed in).
// Fold-seam jumps produce huge fwidth(uv) so smoothstep automatically yields 0 on seams (zero wall artifacts).
float viewMagFromUv2(vec2 uv, vec2 res) {
  vec2 duv = max(abs(dFdx(uv)), abs(dFdy(uv))) * res;
  float tpp = min(duv.x, duv.y);
  return 1.0 - smoothstep(0.22, 0.95, tpp);
}
float viewMagFromUv(vec2 uv, float res) {
  return viewMagFromUv2(uv, vec2(res));
}
// Physical pixels per base dye texel (0 on fold/wrap seams where UV jumps).
float viewPptFromUv2(vec2 uv, vec2 res) {
  vec2 duv = max(abs(dFdx(uv)), abs(dFdy(uv))) * res;
  if (max(duv.x, duv.y) > 3.5) return 0.0;
  float tpp = min(duv.x, duv.y);
  return 1.0 / max(0.02, tpp);
}
float viewPptFromUv(vec2 uv, float res) {
  return viewPptFromUv2(uv, vec2(res));
}
// Multi-scale Kolmogorov curl-noise detail cascade (adapted from turbulence-multi-scale/src/shaders.js).
// Zero cost at 1x native views (ppt <= 1.35); smoothly reveals orbifold-symmetric fine eddies when zoomed in.
vec2 msHashGrad2(vec2 p, float period) {
  vec2 q = mod(p, period);
  float h = fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453123);
  float ang = 6.28318530718 * h;
  return vec2(cos(ang), sin(ang));
}
float msGradNoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(msHashGrad2(i, period), f);
  float b = dot(msHashGrad2(i + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
  float c = dot(msHashGrad2(i + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
  float d = dot(msHashGrad2(i + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec3 msCurlPsi(vec2 uv, float period, float t) {
  vec2 p1 = uv * period + vec2(0.11 * t, -0.07 * t);
  vec2 uvRot = mat2(0.8, -0.6, 0.6, 0.8) * uv;
  vec2 p2 = uvRot * (period * 2.0) + vec2(-0.17 * t, 0.13 * t);
  float e = 0.08;
  float c0 = msGradNoise(p1, period) + 0.45 * msGradNoise(p2, period * 2.0);
  float cx = msGradNoise(p1 + vec2(e, 0.0), period) + 0.45 * msGradNoise(p2 + vec2(2.0 * e, 0.0), period * 2.0);
  float cy = msGradNoise(p1 + vec2(0.0, e), period) + 0.45 * msGradNoise(p2 + vec2(0.0, 2.0 * e), period * 2.0);
  return vec3((cy - c0) / e, -(cx - c0) / e, c0);
}
vec3 msCascade(vec2 uv, float res, float ppt, float simTime, float activity) {
  float fade = smoothstep(2.2, 3.2, ppt) * activity;
  if (fade <= 0.002) return vec3(0.0);
  float logP = clamp(log2(max(1.0, ppt)) - 0.35, 0.0, 4.0);
  float oct = floor(logP);
  float w = smoothstep(0.0, 1.0, fract(logP));
  float baseFreq = clamp(res * 0.0625, 16.0, 64.0);
  float f0 = baseFreq * exp2(oct);
  float f1 = f0 * 2.0;
  float t0 = simTime * (0.65 * pow(2.0, 0.45 * oct));
  float t1 = simTime * (0.65 * pow(2.0, 0.45 * (oct + 1.0)));
  vec3 cp0 = msCurlPsi(uv, f0, t0);
  vec3 cp1 = msCurlPsi(uv, f1, t1);
  vec2 curl = mix(cp0.xy, 0.55 * cp0.xy + 0.65 * cp1.xy, w);
  float psi = mix(cp0.z, 0.45 * cp0.z + 0.65 * cp1.z, w);
  float cLen = length(curl);
  vec2 dir = cLen > 1e-4 ? (curl / cLen) : vec2(0.0);
  float amp = min(0.75, cLen * 0.24) * fade * (0.95 / max(1.0, res));
  return vec3(dir * amp, psi * fade);
}
uniform int uDyeOnly;
uniform float uOverlay;
float reliefOf(vec4 ink) { return max(dot(ink.rgb, vec3(0.299, 0.587, 0.114)), clamp(ink.a, 0.0, 1.0) * 0.35); }
// How steep that is from this pixel to the next, to the right and up, how fast that changes, and by how much of it the relief is to go: by a display that has read the ink beside the pixel (inkSlope, fluid-shaders-parts-h.js). 0: none has, and the card's own differences stand for it.
vec4 gSlope = vec4(0.0);
vec4 shadeFluidCore(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag, float lod, float nativeGrad) {
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  if (uOverlay > 0.5 && inkAmt <= 1e-4) return vec4(0.0);
  vec3 ground = ${fluidGroundGLSL('dark')};
  vec3 groundShaded = ground * globeShade;
  float relief = reliefOf(dye);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 col = groundShaded;
  if (${inked}) {
    dx = mix(dx, gSlope.x, gSlope.w);
    dy = mix(dy, gSlope.y, gSlope.w);
    vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    float lodFade = smoothstep(0.5, 2.5, lod);
    float crowdFade = 1.0 - smoothstep(4.2, 6.2, lod);
    // dFdx/dFdy share slopes across 2x2 fragment quads. On a magnified
    // smooth edge the specular power turns the slope changes into dots.
    // Fade only the screen-space lighting as the dye texels enlarge.
    // Geodesics already suppress this relief at every scale.
    float reliefOn = uDyeOnly != 0 ? 0.0 : 1.0 - smoothstep(0.0, 0.6, mag);
    float rGain = 18.0 * (1.0 + 0.55 * mag) * (1.0 - 0.72 * lodFade) * crowdFade * reliefOn;
    vec3 nrm = normalize(vec3(-dx * rGain, dy * rGain, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    // (where the slope changes much from one pixel to the next, a pixel has the mean of many shines: wider, and as much fainter)
    float bend = rGain * gSlope.z, narrow = 1.0 / (1.0 + 5.0 * bend * bend);
    float spec = mix(s8 * s8 * s2, narrow * pow(ndl, 18.0 * narrow), gSlope.w) * specMask * (1.0 - 0.85 * lodFade) * crowdFade * reliefOn;
    float edgeSpec = max(0.0, spec - 0.004);
    // Gradient-coupled micro-contrast along fine turbulent filaments (native floor omitted on spherical child composite)
    float gradScale = nativeGrad > 0.0 ? (nativeGrad + (1.0 - nativeGrad) * mag) : mag;
    float gradMag = clamp(length(vec2(dx, dy)) * 14.0, 0.0, 1.0) * gradScale * (1.0 - lodFade) * crowdFade * reliefOn;
    float darkEdge = dark > 1.5
      ? max(smoothstep(0.08, 0.45, lum), 0.40 * smoothstep(0.006, 0.035, length(vec2(dx, dy))))
      : smoothstep(0.08, 0.45, lum);
    if (uOverlay > 0.5) {
      vec3 overInk;
      vec3 specCol;
      if (dark > 0.5) {
        overInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum) + 0.12 * gradMag);
        specCol = vec3(0.16, 0.20, 0.22) * (dark > 1.5 ? edgeSpec : spec) * (1.0 + 0.35 * mag) * darkEdge * inkAmt;
      } else {
        overInk = pow(inkCol, vec3(1.18)) * (0.90 - 0.05 * gradMag);
        specCol = vec3(0.12) * spec * (1.0 + 0.35 * mag) * smoothstep(0.06, 0.4, inkAmt);
      }
      vec3 litCol = clamp(overInk * inkAmt + specCol, 0.0, 1.0);
      float outA = clamp(max(inkAmt, max(litCol.r, max(litCol.g, litCol.b))) * rimSoft * rimCov, 0.0, 1.0);
      return vec4(litCol * rimSoft * rimCov, outA);
    }
    if (dark > 0.5) {
      vec3 litInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum) + 0.12 * gradMag);
      col = mix(groundShaded, litInk, inkAmt) + vec3(0.16, 0.20, 0.22) * (dark > 1.5 ? edgeSpec : spec) * (1.0 + 0.35 * mag) * darkEdge * inkAmt;
    } else {
      vec3 jewel = pow(inkCol, vec3(1.18)) * (0.90 - 0.05 * gradMag);
      col = mix(groundShaded, jewel, inkAmt) + vec3(0.12) * spec * (1.0 + 0.35 * mag) * smoothstep(0.06, 0.4, inkAmt);
    }
    col = clamp(col, 0.0, 1.0);
  }
  col = mix(groundShaded, col, rimSoft);
  return vec4(col * rimCov, rimCov);
}
vec4 shadeFluidLod(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag, float lod) {
  return shadeFluidCore(dye, dark, rimCov, rimSoft, globeShade, specMask, mag, lod, 0.45);
}
vec4 shadeFluid(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag) {
  return shadeFluidCore(dye, dark, rimCov, rimSoft, globeShade, specMask, mag, 0.0, 0.45);
}
vec4 shadeFluidMagOnly(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag) {
  return shadeFluidCore(dye, dark, rimCov, rimSoft, globeShade, specMask, mag, 0.0, 0.0);
}
vec4 maybeLinearOut(vec4 col, float dstLin) {
  if (dstLin <= 0.5 || col.a <= 1e-4) return col;
  vec3 c = clamp(col.rgb / col.a, 0.0, 1.0);
  return vec4(mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, lessThanEqual(c, vec3(0.04045))) * col.a, col.a);
}`;
export const SHADE_FLUID_GLSL = shadeFluidGLSL('inkAmt > 1e-4');
// The hyperbolic pictures ask after the relief's slopes too, though none is as steep as that: then every pixel of a quad works its own
// out. The card's compiler may put them behind the question, and does so or not by the text about it; a pixel beside bare ground then
// has no neighbour to take a slope from, and loses its shine.
export const SHADE_FLUID_H_GLSL = shadeFluidGLSL('inkAmt > 1e-4 || abs(dx) + abs(dy) > 1e6');

const LIN_MIP_UNIFORMS_GLSL = `uniform sampler2D uLinMip;
uniform float uHasLinMip;
uniform float uLinMipShift;
`;
// The ink as light, averaged by halves (uLinMip: fluid-display-mip.js makes it): one of these averages over the ground.
export const LIN_MIP_OPTICAL_GLSL = LIN_MIP_UNIFORMS_GLSL + `
vec3 linMipOpticalLin(vec4 m, vec3 groundShaded) {
  vec3 gLin = srgbToLin(clamp(groundShaded, 0.0, 1.0));
  return clamp(gLin * (1.0 - clamp(m.a, 0.0, 1.0)) + m.rgb, 0.0, 1.0);
}
`;
export const LIN_MIP_HELPER_GLSL = SRGB_GLSL + LIN_MIP_OPTICAL_GLSL;

/**
 * The fine eddies of an enlarged picture (msCascade), after buildCatmull5TapGLSL: the ink read again a little along them. `res`: the picture's side. Where the picture has sheets of the piece (fluid-sheets.js) they go by the piece: `at` is the place on it,
 * `side` its own side, and `per` what a way there is on the picture.
 */
export const fineEddiesGLSL = (res, { at = 'uv', side = res, per = '' } = {}) => `
  if (mag > 0.01 && uMsCascade > 0.5 && ppt > 2.2) {
    float dyeGrad = length(t4.rgb - t0.rgb) + length(t3.rgb - t1.rgb) + abs(t4.a - t0.a) + abs(t3.a - t1.a);
    float edgeFade = smoothstep(0.0, 0.025, min(min(${at}.x, 1.0 - ${at}.x), min(${at}.y, 1.0 - ${at}.y)));
    float act = smoothstep(0.03, 0.26, dyeGrad) * edgeFade;
    if (act > 0.004) {
      vec3 ms = msCascade(${at}, ${side}, ppt, simTime, act);${per}
      if (dot(ms.xy, ms.xy) > 1e-12) {
        vec4 adv = textureLod(tex, clamp(uv + ms.xy, lo, hi), 0.0);
        resCol = mix(resCol, adv, 0.65);
        if (resCol.a > 0.04) resCol.rgb = clamp(resCol.rgb * (1.0 + 0.14 * ms.z), vec3(0.0), vec3(1.0));
      }
    }
  }`;

/** The ink of a zoom window (the plane's, the ball's) read sharp by `sharp`, or plainly where the filter says so. `args`: what else the function is given; `after`: what is done to the reading. */
export const sampleWindowInkGLSL = (fn, args, sharp, after = '') => `
vec4 ${fn}(sampler2D tex, vec2 uv, float res, int filt, ${args}) {
  float eps = 0.5 / max(1.0, res);
  vec2 lo = vec2(eps), hi = vec2(1.0 - eps);
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, lo, hi), 0.0), vec4(0.0), vec4(1.0));
${buildCatmull5TapGLSL({ uvExpr: 'uv', resExpr: 'res', prepCoords: CLAMP_TAPS_GLSL, sharpExpr: sharp })}${after}
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
`;
