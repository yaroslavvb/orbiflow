// sphere-gl-shaders.js — the GLSL of the sphere's pass (sphere-gl.js): the globe at rest and in motion, the charts,
// and the finer patch of a zoom.

import { PEIRCE_GLSL, PEIRCE_LUT_GLSL, SHEET_GLSL } from './sphere-chart.js';
import { GLSL_HEAD, QUAD_VS, SRGB_GLSL, tapNoiseGlsl } from './gl-utils.js';
import { GLOBE_MAP_RMAX, SPHERE_MAX_TAPS, SPHERE_CHART_MAX_TAPS, DIRECT_MAX_TAPS } from './sphere-shutter.js';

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

/** The light on the Pattern's globe; the stage has it too, where a round surface opens into one (gl3-printed.js). It wants SRGB_GLSL. */
export const GLOBE_LIGHT_GLSL = `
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
const GLOBE_SHADE_GLSL = `
${SRGB_GLSL}
${GLOBE_LIGHT_GLSL}`;

const rgss4 = (fn) => `0.25 * (
  ${fn}(cssPos + vec2( 0.375,  0.125) * px) +
  ${fn}(cssPos + vec2(-0.375, -0.125) * px) +
  ${fn}(cssPos + vec2(-0.125,  0.375) * px) +
  ${fn}(cssPos + vec2( 0.125, -0.375) * px)
)`;

/**
 * How much of a place `past` px outside of the ball's rim is the ball, and how much of it is the thin line round it. A zoom takes the rim along with the pattern inside, and so does a hand that takes the whole ball: a place that the rim has crossed since the
 * picture before has as much of the ball as it had for as long as it had it, and of the line too. So a moment in which the place stood outside counts, and has no light. (Until Mon 28 Dec 2026 the pattern was exposed and the rim stood sharp at its new
 * place, 10 to 16 px from the last one: QUEUE.md, item 17.)
 */
const RIM_OF_GLSL = `
vec2 rimOf(float past) { return clamp(vec2(0.5 - past * uDpr, 0.5 - (abs(past) - 0.65) * uDpr), 0.0, 1.0); }`;
const rimHere = (radius) => `
  vec2 rim = rimOf(length(cssPos - uCenter) - ${radius});
  if (rim.x <= 0.002 && (uFluidMarks > 0.5 || rim.y <= 0.002)) discard;
  float rimCov = rim.x, rimLine = rim.y;`;
const GLOBE_RIM_COV_GLSL = `
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;${rimHere('uRpx')}`;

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

// The pixel's place q on the ball's disc, in radii, held just inside the rim.
const GLOBE_DISC_GLSL = `
  vec2 q = (cssPos - uCenter) / uRpx;
  float r2 = dot(q, q);
  if (r2 >= 0.9999) {
    q *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(q, q);
  }`;

// The projective (3) and the equal-area (4) disc: the pixel's place uv in radii held just inside the rim, and the rim's
// own cover.
const CHART_DISC_GLSL = `
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  if (r2 >= 0.9999) {
    uv *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(uv, uv);
  }`;
const CHART_RIM_COV_GLSL = rimHere('uSphereScale');

// The point p of the ball (in the screen's frame) that each flat chart shows at a place.
const CHART_POINT_GLSL = {
  Stereo: `
  vec2 uv = (cssPos - uCenter) / uSphereScale;
  float r2 = dot(uv, uv);
  vec3 p = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);`,
  Peirce: `
  vec2 z = (cssPos - uCenter) / uSphereScale - uPeircePan;
  vec3 p = peirceToS2Fast(z, uPeirceLut, uUsePeirceLut);`,
  ProjDisc: `${CHART_DISC_GLSL}
  vec3 p = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);`,
  Lambert: `${CHART_DISC_GLSL}
  vec3 p = vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uv, 1.0 - 2.0 * r2);`,
};
/** What the ball holds at a place of each flat chart: sample<chart>At, or with `n` = 4 its marks' colour and alpha. */
const chartSamplers = (n = '') => Object.entries(CHART_POINT_GLSL).map(([chart, point]) => `vec${n || 3} sample${chart}At${n}(vec2 cssPos) {${point}
  return sampleSphere${n}(uViewT * p);
}`);

/**
 * The flat charts' moments over the exposure, each the ball read where the pixel's point has turned to by then (`n` = 4:
 * the fluid's marks). Peirce's view slides as well, so there the point itself is found at each moment (`slides`); and on the
 * others too where the picture has grown by a zoom since (uGrown): the turn or the slide goes with it then, so that the place under the
 * hand stands still at every moment (beside). The zoom goes about the chart's middle, or, where a hand takes the whole picture along, about a place far off (uAbout, in the chart's unit).
 * `round`: the chart is a disc, whose rim goes with a zoom: rim adds up what of the disc and of the line round it each moment has (rimOf).
 */
const chartTaps = (n, indent, { slides = false, round = false } = {}) => `for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
  if (j >= uTaps) break;
  float u = (float(j) + ph) * invT, gain = uGrown != 0.0 ? exp(uGrown * u) : 1.0, beside = uGrown != 0.0 ? (gain - 1.0) / (exp(uGrown) - 1.0) : u;
  vec3 pSc = ${slides ? 'peirceToS2Fast(baseZ * gain - (uPeircePan - uPeirceDelta * beside), uPeirceLut, uUsePeirceLut)' : 'uGrown != 0.0 ? chartPoint(mix(uAbout, baseZ, gain)) : pScreen'};
  vec3 pRot = rotVec(uOmegaT * beside, pSc);
  float w = shutW(u);${round ? `
  if (uGrown != 0.0) { vec2 on = rimOf((length(mix(uAbout, baseZ, gain)) - 1.0) * uSphereScale); rim += w * on; wAll += w; w *= on.x; }` : ''}
  if (w > 0.0) acc${n} += w * sampleSphere${n}(uViewT * pRot);
  wSum += w;
}`.replace(/^/gm, indent);
// One of the globe's four rows of moments. Where a zoom goes on as well, the pixel's point is found anew at each: it lay as much nearer
// the ball's middle, in radii, as the ball has grown since.
const globeTaps = (acc, sample) => `
        vec2 at = cssPos + offset[i] * px;
        if (uGrown != 0.0) {
          mat3 can = uFirstCan[i];
          for (int j = 0; j < ${DIRECT_MAX_TAPS}; j += 4) {
            if (j >= uTaps) break;
            float u = (1.0 + uSoft) * (float(j + i) + 0.5) / float(uTaps), w = shutW(u);
            vec2 was = mix(uCenter + uAbout, at, exp(uGrown * u)), on = rimOf(length(was - uCenter) - uRpx);
            rim += w * on;
            if (on.x > 0.0) ${acc} += w * on.x * ${sample}(can * globePoint(was));
            can = uStrideCan * can;
          }
          continue;
        }
        vec3 q = uFirstCan[i] * globePoint(at);
        for (int j = 0; j < ${DIRECT_MAX_TAPS}; j += 4) {
          if (j >= uTaps) break;
          ${acc} += ${sample}(q);
          q = uStrideCan * q;
        }`;
// 3D Globe: 4-tap RGSSAA at rest or the shutter directly from the mipmapped SRGB8_ALPHA8 cubemap.
// Kept separate from PEIRCE_GLSL so initial 3D Globe load compiles in < 5 ms (no Jacobi theta trig loops!).
const SPHERE_REST_FS = `${GLSL_HEAD}uniform samplerCube uCube;
uniform mat3 uViewT;       // V^T: screen S^2 -> canonical S^2
uniform mat3 uFirstCan[4];
uniform mat3 uStrideCan;
uniform int uTaps;
uniform float uGrown;      // the logarithm of what a zoom made the ball larger by over the step
uniform vec2 uAbout;       // the place that it left where it is, CSS px from the ball's middle, Y up
uniform float uSoft;       // the soft end of a zoom's exposure, in steps (0: the even step, as a short turn has it)
uniform float uEach;       // one over what the moments weigh together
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

float shutW(float u) { return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0; }
vec3 globePoint(vec2 cssPos) {${GLOBE_DISC_GLSL}
  vec3 p = vec3(q.x, q.y, sqrt(max(0.0, 1.0 - r2)));
  return p;
}

vec3 sampleGlobeAt(vec2 cssPos) { return sampleSphere(uViewT * globePoint(cssPos)); }
vec4 sampleGlobeAt4(vec2 cssPos) { return sampleSphere4(uViewT * globePoint(cssPos)); }
${RIM_OF_GLSL}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  bool zooms = uTaps > 0 && uGrown != 0.0;
  vec2 rim = zooms ? vec2(0.0) : rimOf(length(cssPos - uCenter) - uRpx);
  if (!zooms && rim.x <= 0.002 && (uFluidMarks > 0.5 || rim.y <= 0.002)) discard;
  float px = 1.0 / max(1.0, uDpr);
  if (uFluidMarks > 0.5) {
    vec4 acc4 = vec4(0.0);
    if (uTaps > 0) {
      const vec2 offset[4] = vec2[4](vec2(0.375, 0.125), vec2(-0.375, -0.125),
                                     vec2(-0.125, 0.375), vec2(0.125, -0.375));
      for (int i = 0; i < 4; i++) {${globeTaps('acc4', 'sampleSphere4')}
      }
      acc4 *= uEach;
    } else {
      acc4 = ${rgss4('sampleGlobeAt4')};
    }
    float rimCov = zooms ? 1.0 : rim.x;
    ${FLUID_COMPOSITE_GLSL}
    return;
  }
  vec3 rgbLin;
  if (uTaps > 0) {
    const vec2 offset[4] = vec2[4](vec2(0.375, 0.125), vec2(-0.375, -0.125),
                                   vec2(-0.125, 0.375), vec2(0.125, -0.375));
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 4; i++) {${globeTaps('acc', 'sampleSphere')}
    }
    // (the mean of the moments that the place was the ball for)
    rgbLin = acc * uEach;
    if (zooms) { rim *= uEach; rgbLin /= max(1e-4, rim.x); }
  } else {
    rgbLin = ${rgss4('sampleGlobeAt')};
  }
  float rimCov = rim.x, rimLine = rim.y;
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
${RIM_OF_GLSL}

${chartSamplers().join('\n\n')}

${chartSamplers(4).join('\n')}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  float px = 1.0 / max(1.0, uDpr);
  if (uSphereChart == 3 || uSphereChart == 4) {${CHART_RIM_COV_GLSL}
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
${RIM_OF_GLSL}

void main() {${GLOBE_RIM_COV_GLSL}
${GLOBE_DISC_GLSL}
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
uniform float uGrown;      // the logarithm of what a zoom made the picture larger by over the step
uniform vec2 uAbout;       // the place that it left where it is, in the chart's unit from its middle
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
  return ${tapNoiseGlsl('uTurn')};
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

// the ball's point at a place of the stereographic chart, or of one of the two discs, where the place is held inside the rim
vec3 chartPoint(vec2 uv) {
  float r2 = dot(uv, uv);
  if (uSphereChart != 1 && r2 >= 0.9999) {
    uv *= inversesqrt(max(1e-8, r2)) * 0.9999;
    r2 = dot(uv, uv);
  }
  return uSphereChart == 4 ? vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uv, 1.0 - 2.0 * r2) : vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
}
${RIM_OF_GLSL}

void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  vec2 baseZ = (cssPos - uCenter) / uSphereScale;
  float ph = tapPhase();
  float invT = (1.0 + uSoft) / float(uTaps);
  vec3 acc = vec3(0.0);
  float wSum = 0.0;

  if (uSphereChart == 3 || uSphereChart == 4) {
    bool zooms = uGrown != 0.0;
    vec2 rim = zooms ? vec2(0.0) : rimOf(length(cssPos - uCenter) - uSphereScale);
    if (!zooms && rim.x <= 0.002 && (uFluidMarks > 0.5 || rim.y <= 0.002)) discard;
    // (a pixel that no moment has brought to the rim has nothing in it)
    if (zooms && length(baseZ) - 1.0 > abs(exp(uGrown * (1.0 + uSoft)) - 1.0) * length(baseZ - uAbout) + 2.0 / uSphereScale) discard;
    float wAll = 0.0;
    vec3 pScreen = chartPoint(baseZ);
    if (uFluidMarks > 0.5) {
      vec4 acc4 = vec4(0.0);
${chartTaps(4, '      ', { round: true })}
      acc4 /= max(1e-5, wSum);
      float rimCov = zooms ? rim.x / max(1e-5, wAll) : rim.x;
      ${FLUID_COMPOSITE_GLSL}
      return;
    }
${chartTaps('', '    ', { round: true })}
    vec3 rgbLin = acc / max(1e-5, wSum);
    if (zooms) rim /= max(1e-5, wAll);
    float rimCov = rim.x, rimLine = rim.y;
    ${GLOBE_COMPOSITE_GLSL}
    return;
  }

  if (uFluidMarks > 0.5) {
    vec4 acc4 = vec4(0.0);
    if (uSphereChart == 1) {
      vec3 pScreen = chartPoint(baseZ);
${chartTaps(4, '      ')}
    } else {
${chartTaps(4, '      ', { slides: true })}
    }
    acc4 /= max(1e-5, wSum);
    float rimCov = 1.0;
    ${FLUID_COMPOSITE_GLSL}
    return;
  }

  if (uSphereChart == 1) {
    vec3 pScreen = chartPoint(baseZ);
${chartTaps('', '    ')}
  } else {
${chartTaps('', '    ', { slides: true })}
  }
  o = vec4(linToSrgb(acc / max(1e-5, wSum)), 1.0);
}`;

// Lee's triangle (5) and Mercator's strip (6), at rest and through the shutter: the two shaders above for the two sheets
// of sphere-sheet.js, in programs of their own, compiled once a ball is up (sphere-gl.js, ensureSheetProgs).
const SPHERE_SHEET_HEAD = `${GLSL_HEAD}uniform samplerCube uCube;
uniform int uSphereChart;  // 5 = lee, 6 = mercator
uniform mat3 uViewT;
uniform vec2 uCenter;
uniform float uSphereScale;
uniform vec2 uPeircePan;   // the sheet's slide
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform float uDpr;
out vec4 o;
${SRGB_GLSL}
${SPHERE_SAMPLE_GLSL}
${SHEET_GLSL}`;

const SPHERE_SHEET_REST_FS = `${SPHERE_SHEET_HEAD}
vec3 sheetPoint(vec2 cssPos) {
  return uViewT * sheetToS2(uSphereChart, (cssPos - uCenter) / uSphereScale - uPeircePan);
}
vec3 sampleSheetAt(vec2 cssPos) { return sampleSphere(sheetPoint(cssPos)); }
vec4 sampleSheetAt4(vec2 cssPos) { return sampleSphere4(sheetPoint(cssPos)); }
void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  float px = 1.0 / max(1.0, uDpr);
  if (uFluidMarks > 0.5) {
    vec4 acc4 = ${rgss4('sampleSheetAt4')};
    float rimCov = 1.0;
    ${FLUID_COMPOSITE_GLSL}
    return;
  }
  o = vec4(linToSrgb(${rgss4('sampleSheetAt')}), 1.0);
}`;

const sheetTaps = (n) => `for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    float u = (float(j) + ph) * invT, gain = uGrown != 0.0 ? exp(uGrown * u) : 1.0, beside = uGrown != 0.0 ? (gain - 1.0) / (exp(uGrown) - 1.0) : u;
    vec3 pRot = rotVec(uOmegaT * beside, sheetToS2Fast(uSphereChart, baseZ * gain - (uPeircePan - uPeirceDelta * beside), uPeirceLut, uUsePeirceLut));
    float w = shutW(u);
    acc${n} += w * sampleSphere${n}(uViewT * pRot);
    wSum += w;
  }`;

const SPHERE_SHEET_BLUR_FS = `${SPHERE_SHEET_HEAD}
uniform sampler2D uPeirceLut;
uniform int uUsePeirceLut;
uniform vec3 uOmegaT;      // omega * T (the turn of the step, radians)
uniform vec2 uPeirceDelta; // the slide of the step, in the plane's units
uniform int uTaps;
uniform float uSoft;       // the soft end of the exposure, in steps (0: the even step), as SPHERE_CHART_BLUR_FS has it
uniform float uGrown;      // and what a zoom made the picture larger by over the step
uniform float uTurn;
vec3 rotVec(vec3 w, vec3 p) {
  float th = length(w);
  if (th <= 1e-6) return p;
  vec3 k = w / th;
  float c = cos(th), s = sin(th);
  return p * c + cross(k, p) * s + k * (dot(k, p) * (1.0 - c));
}
float shutW(float u) {
  return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0;
}
void main() {
  vec2 cssPos = (gl_FragCoord.xy * uDstInv) * uCssSize;
  vec2 baseZ = (cssPos - uCenter) / uSphereScale;
  float ph = ${tapNoiseGlsl('uTurn')};
  float invT = (1.0 + uSoft) / float(uTaps);
  float wSum = 0.0;
  if (uFluidMarks > 0.5) {
    vec4 acc4 = vec4(0.0);
    ${sheetTaps(4)}
    acc4 /= max(1e-5, wSum);
    float rimCov = 1.0;
    ${FLUID_COMPOSITE_GLSL}
    return;
  }
  vec3 acc = vec3(0.0);
  ${sheetTaps('')}
  o = vec4(linToSrgb(acc / max(1e-5, wSum)), 1.0);
}`;

const PROG_OPTS = { label: 'sphere-gl' };
export const SHEET_SPECS = [
  [FULLSCREEN_VS, SPHERE_SHEET_REST_FS, PROG_OPTS],
  [FULLSCREEN_VS, SPHERE_SHEET_BLUR_FS, PROG_OPTS],
];
export const GLOBE_SPECS = [
  [GLOBE_MESH_VS, SPHERE_REST_FS, PROG_OPTS],
  [FULLSCREEN_VS, SPHERE_TENT_PASS1_FS, PROG_OPTS],
  [GLOBE_MESH_VS, SPHERE_TENT_PASS2_FS, PROG_OPTS],
  [SPHERE_ZOOM_PATCH_VS, SPHERE_ZOOM_PATCH_FS, PROG_OPTS],
];
export const CHART_SPECS = [
  [FULLSCREEN_VS, SPHERE_CHART_REST_FS, PROG_OPTS],
  [FULLSCREEN_VS, SPHERE_CHART_BLUR_FS, PROG_OPTS],
];
