// domain-gl.js — GPU Dirichlet fundamental-domain folding + mipmapped/anisotropic fundamental-domain atlas
// renderer for Hyperbolic (Poincaré disc, UHP, Klein) and Euclidean (wallpapers + 2222) orbifolds, with
// exact analytic 2x2 Jacobian textureGrad sampling and 2-pass Lie-group motion blur via chainGL.

import { WALL_UBO_GLSL, RIEMANN_GLSL } from './fluid-shaders-common.js';
import { defineFlag, flag } from './flags.js';
import { I3 } from './hyp.js';
import { geometry, isGeoStale } from './tree.js';
import { featuresOf } from './model.js';
import { chartGeomAt, straightRim, BAND_ID } from './chart.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL, bindDeepUniforms } from './hyp-deep-zoom.js';
import { euclidChartGeom, euclidSubtype, defaultRiemannView } from './euclid-chart.js';
import { scene } from './pattern.js';
import { framesOf } from './commas.js';
import { atlasWeave } from './flat-weave.js';
import { MAX_FLUID_WALLS, buildFluidDomain, domainShapeKey, picToDomMatrix } from './fluid-domain.js';
import { psuMaxTravel, eMaxTravelPx } from './vendor/motion/motion-60hz.js';
import { isDiscChart, chartTravelPx } from './e-chart-motion.js';
import { bandMaxTravelPx, blurOnsetRamp, mixRgb, parseCssColor, rampedMotion, rgbaOverGroundToLin, uhpMaxTravelPx } from './chain-gl-geom.js';
import { mirrorInk4 } from './marks.js';
import { rgbToLin, safeHexRgb, toColMajor3 } from './gl-math.js';
import {
  GLSL_HEAD, QUAD_VS, SRGB_GLSL,
  compileProgramWithUniforms, createGlBuffer, createTex2D, probeFormat,
} from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import { cornerSlots, hexOfRgb } from './color-sym.js';
import { filterMarksForOmit } from './gen-omit.js';

export const DOMAIN_MAX_WALLS = MAX_FLUID_WALLS;
export const DOMAIN_CACHE_SLOTS = 8;
export const DOMAIN_MAX_FOLD_STEPS = 56;
/**
 * Tight per-domain/per-chart hyperbolic Dirichlet fold step budget.
 * Larger compact domains (like `oo`, 18 walls, inradius ~1.14) converge in <= 5-9 steps across the entire disc,
 * whereas small-inradius triangles (`*237`, `*238c`) need up to 56 steps.
 */
export function foldStepsForDomain(domain, inradiusCosh, chartId = 0) {
  if (!domain || domain.hasIdeal || domain.hasFunnel) return DOMAIN_MAX_FOLD_STEPS;
  const inrad = inradiusCosh > 1 ? Math.acosh(inradiusCosh) : 0;
  if (!(inrad > 0.08)) return DOMAIN_MAX_FOLD_STEPS;
  const rDom = domain.rMaxP > 0 && domain.rMaxP < 0.99 ? 2 * Math.atanh(domain.rMaxP) : 2.5;
  const maxD = (chartId === 2 ? 4.6 : chartId === 1 ? 15.0 : chartId === BAND_ID ? 9.6 : 8.6) + rDom;
  const est = Math.ceil((maxD / inrad) * 1.25) + 6;
  return Math.max(12, Math.min(DOMAIN_MAX_FOLD_STEPS, est));
}
const DOMAIN_ANISO_MAX = 8;
/** How many features' bands the field holds, four to a texture: the surface of seven handles has fourteen. */
export const BAND_MOST = 16;
/** The field's side: a band's edge is found between its texels, so it is sharp at any zoom (see bakeField). */
const BAND_FIELD_SIZE = 1024;

defineFlag('domain.gl', true, { desc: 'GPU Dirichlet fundamental-domain folding + mipmapped atlas renderer' });
defineFlag('domain.gl.aniso', true, { desc: 'Use EXT_texture_filter_anisotropic (up to 8x) for fundamental-domain atlas sampling' });
defineFlag('domain.gl.bands', true, { desc: 'Voronoi\'s bands from a field of distances: in the half-plane\'s moving picture, and on the disc and Klein\'s chart as a zoom comes to where the other painter takes over; and in the moving half-plane the pieces\' faint outlines and the Pebbles\' rims' });
defineFlag('domain.gl.bakeSize', 2048, { type: 'number', min: 256, max: 2048, desc: 'Canonical fundamental-domain atlas resolution (px)' });

export const DOMAIN_H_VS = QUAD_VS;
export const DOMAIN_E_VS = QUAD_VS;

const CONVERT_BAKE_SRGB_GLSL = `if (uBakeLinear > 0.5 && uDstLinear < 0.5) {
    c.rgb = linToSrgb(c.rgb);
  } else if (uBakeLinear < 0.5 && uDstLinear > 0.5) {
    c.rgb = srgbToLin(c.rgb);
  }`;

export const DOMAIN_H_FS = `${GLSL_HEAD}` + WALL_UBO_GLSL + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + `
uniform sampler2D uBakeTex;
uniform int uChart;        // 0: Disc, 1: UHP, 2: Klein, 4: Band
uniform vec4 uUhp;         // (y0, S, cosA, sinA) in CSS px Y-down
uniform vec2 uCenter;      // (cx, cy) in CSS px Y-down
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;        // (W, H) in CSS px
uniform vec2 uInvPxScale;  // (W / dstW, H / dstH)
uniform mat3 uPicToDom;    // column-major O(2,1) picture -> domain
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform float uBakeSize;
uniform float uBakeZoom;
uniform float uBakeLinear;
uniform float uDstLinear;
uniform float uOpaqueRim;
uniform vec3 uGroundLin;
uniform vec3 uGroundSrgb;
uniform int uColorSym;
uniform vec3 uColorPerm0;
uniform mat3 uInk;
uniform mat3 uInkInv;
uniform float uDark;
uniform int uBands;        // how many features have their bands in the field, 0: none, the atlas has the picture
uniform highp sampler2D uField;
uniform highp sampler2D uField2;
uniform highp sampler2D uField3;
uniform highp sampler2D uField4;
uniform vec2 uBand[${BAND_MOST}];       // of each: half its width in the plane's unit, and the widest it is drawn, CSS px
uniform vec3 uBandInk[${2 * BAND_MOST}];   // of each: its colour and its border's, in the atlas's light
uniform float uBandLeast;  // the thinnest half width
uniform float uBandOver;   // 1: the bands are laid over the atlas's picture, which has something beside them; 0: they stand for it
uniform vec4 uMirror;      // the mirrors' ink in the atlas's light and its strength, where their lines are drawn here (0: they are not)
uniform int uLines;        // the thin lines' field: 0 none, 1 they lie under the atlas's picture, 2 over it
uniform highp sampler2D uLineWay;   // the way to the nearest line, in the atlas's disc
uniform sampler2D uLineInk;         // and its ink, as the atlas has its own
uniform vec2 uLineLaw;     // twice half their width in the plane's unit, and the widest they are drawn, CSS px
uniform vec4 uBandLaw;     // bandLaw: how far the widths have gone from the atlas's to the other painter's, 0 to 1; how much of the field is seen; how many times 11 px the widest is; and the atlas's disc, its middle to its rim, CSS px
out vec4 o;
` + SRGB_GLSL + `
// A band's width and what its border adds, as the other painter has them (chain-gl-shaders.js, RIBBON_WIDTH_GLSL, and
// the passes of chain-gl-layers.js, drawRibbonsLayer, for a \`fine\` strand).
vec2 bandWide(float w0, float most) {
  float w = min(w0, most);
  return vec2(w, max(0.34 * max(0.5, w), min(1.1, 0.55 * w0)));
}
// How far the nearest thin line lies, in the atlas's disc. Half way between two lines that run side by side the way to the
// nearest turns round, from one texel to the next, and comes down to nothing between them, where no line is. So it is
// never taken for less than the nearest texel has it, short of the step to that texel.
float lineOff(vec2 uv) {
  vec2 at = uv * ${BAND_FIELD_SIZE}.0;
  ivec2 i = ivec2(at);
  return max(length(texture(uLineWay, uv).rg), length(texelFetch(uLineWay, i, 0).rg) - length(at - vec2(i) - 0.5) * 2.0 / (${BAND_FIELD_SIZE}.0 * uBakeZoom));
}
float fieldAt(vec2 uv, int i) {
  vec4 d = i < 4 ? textureLod(uField, uv, 0.0) : i < 8 ? textureLod(uField2, uv, 0.0) : i < 12 ? textureLod(uField3, uv, 0.0) : textureLod(uField4, uv, 0.0);
  return d[i % 4];
}
// Klein's chart is wider along one way than along the other: how many CSS px the plane's unit has across the band i.
float acrossKlein(vec2 uv, int i, vec3 qPic, vec2 dzDx, vec2 dzDy) {
  float e = 1.0 / ${BAND_FIELD_SIZE}.0, invZ = 1.0 / qPic.z;
  vec2 g = vec2(fieldAt(uv + vec2(e, 0.0), i) - fieldAt(uv - vec2(e, 0.0), i), fieldAt(uv + vec2(0.0, e), i) - fieldAt(uv - vec2(0.0, e), i));
  vec2 n = vec2(dot(g, dzDx), -dot(g, dzDy));
  float qn = dot(qPic.xy * invZ, n) / max(1e-9, length(n));
  return uRpx * invZ * sqrt(max(invZ * invZ, 1.0 - qn * qn));
}
// The bands from the field. k: how many CSS px the plane's unit has here; kb: in the atlas, where a band has one width
// for each place of the domain, whatever the copy.
vec4 bandsAt(vec2 uv, float k, float kb, vec3 qPic, vec2 dzDx, vec2 dzDy) {
  vec4 d[4], c = vec4(0.0);
  d[0] = texture(uField, uv);
  if (uBands > 4) d[1] = texture(uField2, uv);
  if (uBands > 8) d[2] = texture(uField3, uv);
  if (uBands > 12) d[3] = texture(uField4, uv);
  for (int i = min(uBands, ${BAND_MOST}) - 1; i >= 0; i--) {
    float off = d[i / 4][i % 4], rib2 = 2.0 * uBand[i].x, kHere = k;
    if (off > 2.0 * rib2) continue;   // (no band is as wide as that, and the field ends a little further out)
    if (uChart == 2) kHere = acrossKlein(uv, i, qPic, dzDx, dzDy);
    vec2 w = bandWide(rib2 * kHere, uBand[i].y * uBandLaw.z);
    if (uBandLaw.x < 1.0 || uBandOver > 0.5) {
      vec2 atlas = bandWide(rib2 * kb, uBand[i].y) * (kHere / kb);
      w = mix(atlas, w, uBandLaw.x);
      if (uBandOver > 0.5) w = max(w, atlas);   // (or the atlas's own would look out from under it)
    }
    off *= kHere;
    float ink = min(1.0, 2.0 * w.x);   // (under half a pixel a band keeps that width and pales)
    w.x = max(0.5, w.x);
    c = mix(c, vec4(uBandInk[2 * i + 1], 1.0), ink * clamp(0.5 + (0.5 * (w.x + w.y) - off) * uDpr, 0.0, 1.0));
    c = mix(c, vec4(uBandInk[2 * i], 1.0), ink * clamp(0.5 + (0.5 * w.x - off) * uDpr, 0.0, 1.0));
  }
  return c;
}
void screenToQPicWithDeriv(
  vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx,
  out vec3 qPic, out vec3 dqDx, out vec3 dqDy
) {
  if (uDeepAxis.z > 0.5) {
    float h = 0.25;
    qPic = deepScreenToQPic(pos, uSize);
    dqDx = (deepScreenToQPic(pos + vec2(h, 0.0), uSize) - deepScreenToQPic(pos - vec2(h, 0.0), uSize)) * (0.5 / h);
    dqDy = (deepScreenToQPic(pos + vec2(0.0, h), uSize) - deepScreenToQPic(pos - vec2(0.0, h), uSize)) * (0.5 / h);
    return;
  }
  if (chart == 1) {
    float S = max(1e-4, uhpParam.y);
    float invS = 1.0 / S;
    float u = (pos.x - center.x) * invS;
    float v = max(1e-4, (uhpParam.x - pos.y) * invS);
    float invV = 1.0 / v;
    float invV2 = invV * invV;
    float u2 = u * u;
    float v2 = v * v;
    float r2 = u2 + v2;
    float rx = u * invV;
    float ry = 0.5 * (r2 - 1.0) * invV;
    float pz = 0.5 * (r2 + 1.0) * invV;
    float drxDu = invV;
    float dryDu = u * invV;
    float dpzDu = dryDu;
    float drxDv = -u * invV2;
    float dryDv = 0.5 * (v2 - u2 + 1.0) * invV2;
    float dpzDv = 0.5 * (v2 - u2 - 1.0) * invV2;
    float c = uhpParam.z, s = uhpParam.w;
    qPic = vec3(c * rx + s * ry, -s * rx + c * ry, pz);
    vec3 dqDu = vec3(c * drxDu + s * dryDu, -s * drxDu + c * dryDu, dpzDu);
    vec3 dqDv = vec3(c * drxDv + s * dryDv, -s * drxDv + c * dryDv, dpzDv);
    dqDx = dqDu * invS;
    dqDy = -dqDv * invS;
    return;
  }
  if (chart == 4) {
    // (the band: x along its middle line, y = atan(sinh d) across; the place is (sinh x, sin y, cosh x) / cos y)
    float invS = 1.0 / max(1e-4, uhpParam.y);
    bool upright = uSize.y > uSize.x;
    float x = (upright ? (center.y - pos.y) : (pos.x - center.x)) * invS;
    float y = clamp((upright ? (center.x - pos.x) : (center.y - pos.y)) * invS, -1.5698, 1.5698);
    float ic = 1.0 / cos(y), t = sin(y) * ic, ex = exp(x), sx = 0.5 * (ex - 1.0 / ex), cx = 0.5 * (ex + 1.0 / ex);
    qPic = vec3(sx * ic, t, cx * ic);
    vec3 dqDal = vec3(cx * ic, 0.0, sx * ic) * invS;
    vec3 dqDac = vec3(sx * t, ic, cx * t) * (ic * invS);
    dqDx = upright ? -dqDac : dqDal;
    dqDy = upright ? -dqDal : -dqDac;
    return;
  }
  float invR = 1.0 / max(1e-4, rpx);
  if (chart == 2) {
    vec2 k = vec2((pos.x - center.x) * invR, -(pos.y - center.y) * invR);
    float r2 = dot(k, k);
    if (r2 >= 0.9992) {
      k *= inversesqrt(r2) * sqrt(0.9992);
      r2 = 0.9992;
    }
    float pz = inversesqrt(max(1e-5, 1.0 - r2));
    float pz3 = pz * pz * pz;
    qPic = vec3(k * pz, pz);
    dqDx = (pz3 * invR) * vec3(1.0 - k.y * k.y, k.x * k.y, k.x);
    dqDy = -(pz3 * invR) * vec3(k.x * k.y, 1.0 - k.x * k.x, k.y);
    return;
  }
  vec2 z = vec2((pos.x - center.x) * invR, -(pos.y - center.y) * invR);
  float r2 = dot(z, z);
  if (r2 >= 0.9992) {
    z *= inversesqrt(r2) * sqrt(0.9992);
    r2 = 0.9992;
  }
  float s = 1.0 / max(1e-5, 1.0 - r2);
  qPic = vec3(2.0 * z.x * s, 2.0 * z.y * s, (1.0 + r2) * s);
  float f = 2.0 * s * s * invR;
  dqDx = f * vec3(1.0 + z.x * z.x - z.y * z.y, 2.0 * z.x * z.y, 2.0 * z.x);
  dqDy = -f * vec3(2.0 * z.x * z.y, 1.0 - z.x * z.x + z.y * z.y, 2.0 * z.y);
}
int worstWall(vec3 q, int wallCount) {
  float bestZn = q.z * (1.0 - 1e-5);
  int best = -1;
  vec3 qm = vec3(-q.x, -q.y, q.z);
  for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
    if (i >= wallCount) break;
    float zn = dot(qm, uWallW[i].xyz);
    if (zn < bestZn) {
      bestZn = zn;
      best = i;
    }
  }
  return best;
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float bandRim = abs(uSize.y > uSize.x ? (pos.x - uCenter.x) : (pos.y - uCenter.y)) - 1.57079632679 * uUhp.y;
  float distRim = uDeepAxis.z > 0.5 ? deepDistRimAt(pos, uSize) : (uChart == 1 ? (pos.y - uUhp.x) : uChart == 4 ? bandRim : (length(pos - uCenter) - uRpx));
  float rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (uOpaqueRim > 0.5 && uDeepAxis.z < 0.5 && uChart != 1 && uChart != 4) {
    float padRim = 4.0 / max(1.0, uDpr);
    if (distRim > padRim) discard;
    if (distRim > -0.5 / max(1.0, uDpr)) {
      vec2 radial = pos - uCenter;
      float rLen = length(radial);
      if (rLen > 1e-5) {
        pos = uCenter + radial * (max(1.0, uRpx - 0.5 / max(1.0, uDpr)) / rLen);
      }
    }
    rimCov = 1.0;
  } else if (rimCov <= 0.002) {
    discard;
  }

  vec3 qPic, dqDx, dqDy;
  screenToQPicWithDeriv(pos, uChart, uUhp, uCenter, uRpx, qPic, dqDx, dqDy);

  vec3 q = uPicToDom * qPic;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  vec3 vx = uPicToDom * dqDx;
  vec3 vy = uPicToDom * dqDy;

  ivec3 perm = ivec3(uColorPerm0 + 0.5);
  for (int step = 0; step < 64; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = worstWall(q, uWallCount);
    if (best < 0) break;
    vec4 g0 = uWallInv0[best];
    vec3 g1 = uWallInv1[best].xyz;
    vec3 g2 = uWallInv2[best].xyz;
    vec2 qxy = g0.xy * q.x + g1.xy * q.y + g2.xy * q.z;
    q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
    mat3 Ginv = mat3(g0.xyz, g1, g2);
    vx = Ginv * vx;
    vy = Ginv * vy;
    if (uColorSym != 0) {
      int sw = int(g0.w + 0.5);
      if (sw == 1) perm = perm.yxz;
      else if (sw == 2) perm = perm.xzy;
    }
  }

  vx += (vx.x * q.x + vx.y * q.y - vx.z * q.z) * q;
  vy += (vy.x * q.x + vy.y * q.y - vy.z * q.z) * q;

  float inv1pz = 1.0 / (1.0 + q.z);
  vec2 zIn = q.xy * inv1pz;
  vec2 dzDx = (vx.xy - zIn * vx.z) * inv1pz;
  vec2 dzDy = (vy.xy - zIn * vy.z) * inv1pz;

  float halfScale = 0.5 * uBakeZoom;
  float eps = 0.5 / max(2.0, uBakeSize);
  vec2 uv = clamp(0.5 + halfScale * zIn, vec2(eps), vec2(1.0 - eps));
  vec2 ddx = (halfScale * dzDx) * uInvPxScale.x;
  vec2 ddy = (halfScale * dzDy) * (-uInvPxScale.y);

  // (how many CSS px the plane's unit has here: in the half-plane as many as the pixel stands over the rim, on the band
  // the strip's own measure by the cosine of how far up it is)
  float unit = uDeepAxis.z > 0.5 ? deepPxPerUnitAt(pos, uSize) : (uChart == 4 ? uUhp.y * inversesqrt(1.0 + qPic.y * qPic.y) : uUhp.x - pos.y);
  vec4 c = textureGrad(uBakeTex, uv, ddx, ddy);
  if (uLines > 0) {
    // (as the other painter has them, chain-gl-shaders.js, RIBBON_WIDTH_GLSL with uThin 3; where a copy of the plane's unit
    // is under nine pixels they go, and lie by then too close to be told apart)
    float k = max(1e-3, unit), w0 = uLineLaw.x * k, off = lineOff(uv) * (1.0 + q.z) * k;
    vec4 l = texture(uLineInk, uv) * (clamp(0.5 + (0.5 * clamp(w0, 0.8, uLineLaw.y) - off) * uDpr, 0.0, 1.0) * min(1.0, max(0.2, w0) / 0.8) * smoothstep(3.0, 9.0, k));
    c = uLines == 1 ? c + l * (1.0 - c.a) : l + c * (1.0 - l.a);
  }
  if (uBands > 0) {
    // (where many copies lie in a pixel the atlas has the mean of them, which no distance can tell: in the half-plane,
    // whose atlas has the bands at their whole width, from where the thinnest is under a pixel; on the disc, whose
    // atlas has them too thin out there, in the last pixels before the rim; on Klein's chart, where the copies are flat
    // against the rim and still long, nearer to it)
    float k = max(1e-3, uDeepAxis.z > 0.5 || uChart == 1 || uChart == 4 ? unit : uRpx / (uChart == 2 ? qPic.z * qPic.z : 1.0 + qPic.z));
    float seen = uChart == 1 || uChart == 4 ? smoothstep(0.5, 0.75, 2.0 * uBandLeast * k) : uChart == 2 ? smoothstep(0.8, 1.6, k) : smoothstep(1.5, 3.0, k);
    vec4 b = bandsAt(uv, k, uBandLaw.w / (1.0 + q.z), qPic, dzDx, dzDy);
    c = mix(c, b + uBandOver * c * (1.0 - b.a), uBandLaw.y * seen);
  }
  vec3 gCol = uBakeLinear > 0.5 ? uGroundLin : uGroundSrgb;
  if (uColorSym != 0 && c.a > 1e-4 && !(perm.x == 0 && perm.y == 1)) {
    // (a colour symmetry, color-sym.js: the triangle this pixel lies in shows the slot k of the three inks in the
    // ink perm[k]. The collars are baked in those inks (symCollarColors), and what is baked is the pattern's own
    // colour over nothing: so the permutation is a linear map of that colour, as it is of the fluid's ink, and
    // white lines stay white. Until Wed 9 Dec 2026 the colour's channels were turned by perm.x alone, the colour
    // of the octagon: a collar that lies across an edge of the octagon came out in two colours.)
    vec3 ink = c.rgb / c.a;
    if (uBakeLinear > 0.5) ink = linToSrgb(ink);
    vec3 parts = uInkInv * ink;
    ink = clamp(uInk[perm.x] * parts.x + uInk[perm.y] * parts.y + uInk[perm.z] * parts.z, 0.0, 1.0);
    if (uBakeLinear > 0.5) ink = srgbToLin(ink);
    c.rgb = ink * c.a;
  }
  c.rgb = clamp(c.rgb + gCol * (1.0 - c.a), 0.0, 1.0);
  // The mirrors' lines at the half-plane's foot, and at the band's two edges. Over its moving picture the marks are drawn from a walk of their own, which
  // ends where the unit has 7.5 px in the middle of a copy (pattern.js, marksOnly): deeper it would cost 27 ms a frame on
  // ∗237. So its last lines go out some three pixels over the rim, and from there on they are drawn here, from how far the
  // pixel's own copy of the domain lies from each of its mirrors: as many as there are, for nothing. Without them the gray
  // band that they make at the foot (his note of Sat 5 Dec 2026, 12:12, of ∗642 on the Pixel 10) went for as long as a
  // hand was down, and by day the last pixels flashed white.
  if (uMirror.a > 0.0) {
    float k = max(0.0, unit), low = 1.0 - smoothstep(2.5, 5.5, k);
    if (low > 0.0) {
      // (each line is laid over the others, as the other painter lays them: where they crowd the ink is nearly whole. A
      // pixel whose copy was not reached by the folding lies where nothing but lines can be told, in the last pixels of
      // a small triangle's picture)
      vec3 qm = vec3(-q.x, -q.y, q.z);
      float bare = 1.0;
      for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
        if (i >= uWallCount) break;
        float s = uWallInv1[i].w, gap = dot(qm, uWallW[i].xyz) - q.z;
        if (gap < -1e-3 * q.z) { bare = s > 0.0 ? min(bare, 0.05) : bare; continue; }
        if (s > 0.0) bare *= 1.0 - uMirror.a * clamp(0.5 + (0.65 - asinh(max(0.0, gap) * s) * k) * uDpr, 0.0, 1.0);
      }
      c.rgb = mix(c.rgb, uMirror.rgb, low * (1.0 - bare));
    }
  }
  if (uColorSym != 0) {
    if (uBakeLinear > 0.5) c.rgb = linToSrgb(c.rgb);
    int cid = perm.x;
    vec3 cosetTint = cid == 0
      ? vec3(0.92, 0.44, 0.36)
      : (cid == 1 ? vec3(0.24, 0.72, 0.56) : vec3(0.32, 0.54, 0.90));
    float cMax = max(c.r, max(c.g, c.b));
    float cMin = min(c.r, min(c.g, c.b));
    float chroma = cMax - cMin;
    float neutral = 1.0 - smoothstep(0.12, 0.50, chroma);
    float inkKeep = uDark > 0.5 ? smoothstep(0.03, 0.14, cMax) : smoothstep(0.25, 0.75, cMin);
    float mixW = (uDark > 0.5 ? 0.24 : 0.16) * neutral * inkKeep;
    c.rgb = mix(c.rgb, cosetTint, mixW);
    if (uDstLinear > 0.5) c.rgb = srgbToLin(c.rgb);
  } else ${CONVERT_BAKE_SRGB_GLSL}
  o = (uOpaqueRim > 0.5 && uChart != 1 && uChart != 4) ? vec4(c.rgb, 1.0) : vec4(c.rgb * rimCov, rimCov);
}`;

export const DOMAIN_E_FS = `${GLSL_HEAD}
uniform sampler2D uBakeTex;
uniform vec2 uCenter;
uniform float uScaleE;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec3 uVi0;          // row 0 of inv(view): (a, b, tx)
uniform vec3 uVi1;          // row 1 of inv(view): (c, d, ty)
uniform vec4 uInvLat;       // row-major [e1, e2]^-1: (a, b, c, d)
uniform vec2 uE1;
uniform vec2 uE2;
uniform float uBakeScaleRatio; // bakeScaleE / bakeSize
uniform float uBakeSize;
uniform float uBakeLinear;
uniform float uDstLinear;
uniform vec3 uGroundLin;
uniform vec3 uGroundSrgb;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform float uRpx;
uniform float uDpr;
uniform mat3 uRiemannT;
out vec4 o;
` + SRGB_GLSL + RIEMANN_GLSL + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float rimCov = 1.0;
  float edgeFade = 1.0;
  float globeShade = 1.0;
  vec2 wp;
  vec2 dwpDx;
  vec2 dwpDy;
  if (uEuclidChart == 0) {
    float invS = 1.0 / max(1e-5, uScaleE);
    wp = vec2((pos.x - uCenter.x) * invS, -(pos.y - uCenter.y) * invS);
    dwpDx = vec2(invS, 0.0);
    dwpDy = vec2(0.0, invS);
  } else {
    float distRim = length(pos - uCenter) - uRpx;
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    float invR = 1.0 / max(1e-4, uRpx);
    vec2 u = vec2((pos.x - uCenter.x) * invR, -(pos.y - uCenter.y) * invR);
    float r2 = dot(u, u);
    if (uEuclidChart == 1) {
      if (r2 > 0.9994) {
        u *= inversesqrt(r2) * sqrt(0.9994);
        r2 = 0.9994;
      }
      float oneMinusR2 = max(6e-4, 1.0 - r2);
      float s = inversesqrt(oneMinusR2);
      wp = uEuclidParam.x * u * s;
      float k = uEuclidParam.x * s * s * s * invR;
      dwpDx = k * vec2(1.0 - u.y * u.y, u.x * u.y);
      dwpDy = k * vec2(u.x * u.y, 1.0 - u.x * u.x);
      if (oneMinusR2 < 0.03) edgeFade = smoothstep(0.002, 0.030, oneMinusR2);
    } else {
      if (r2 >= 1.0) {
        u *= inversesqrt(r2) * 0.9999;
        r2 = dot(u, u);
      }
      float pz = sqrt(max(1e-5, 1.0 - r2));
      vec3 pScreen = vec3(u, pz);
      globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
      vec3 q = uRiemannT * pScreen;
      float denom = riemannDenom(q);
      float invD = 1.0 / denom;
      wp = uEuclidParam.x * q.xy * invD;
      vec3 dqDux = uRiemannT * vec3(1.0, 0.0, -u.x / pz);
      vec3 dqDuy = uRiemannT * vec3(0.0, 1.0, -u.y / pz);
      vec2 qxyD = q.xy * invD;
      float jScale = uEuclidParam.x * invD * invR;
      dwpDx = jScale * (dqDux.xy - qxyD * dqDux.z);
      dwpDy = jScale * (dqDuy.xy - qxyD * dqDuy.z);
    }
  }
  vec2 w = vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
  vec2 lat = vec2(uInvLat.x * w.x + uInvLat.y * w.y, uInvLat.z * w.x + uInvLat.w * w.y);
  vec2 latFolded = lat - floor(lat + 0.5);
  vec2 wFolded = latFolded.x * uE1 + latFolded.y * uE2;

  float eps = 0.5 / max(2.0, uBakeSize);
  vec2 uv = clamp(0.5 + uBakeScaleRatio * wFolded, vec2(eps), vec2(1.0 - eps));

  mat2 Vi2 = mat2(uVi0.x, uVi1.x, uVi0.y, uVi1.y);
  vec2 ddx = (uBakeScaleRatio * uInvPxScale.x) * (Vi2 * dwpDx);
  vec2 ddy = (uBakeScaleRatio * uInvPxScale.y) * (Vi2 * dwpDy);

  vec4 c = textureGrad(uBakeTex, uv, ddx, ddy);
  vec3 gCol = uBakeLinear > 0.5 ? uGroundLin : uGroundSrgb;
  c.rgb = clamp(c.rgb + gCol * (1.0 - c.a), 0.0, 1.0);
  if (edgeFade < 1.0) {
    c.rgb = mix(gCol, c.rgb, edgeFade);
  }
  ${CONVERT_BAKE_SRGB_GLSL}
  if (globeShade != 1.0) {
    c.rgb = clamp(c.rgb * globeShade, 0.0, 1.0);
  }
  o = vec4(c.rgb * rimCov, rimCov);
}`;

// ---- Pure Helper Functions ----

/**
 * 8-slot (default) LRU cache for baked fundamental-domain WebGL atlas textures/FBOs.
 */
export class DomainBakeCache {
  constructor(maxSlots = DOMAIN_CACHE_SLOTS, onEvict = null) {
    this.maxSlots = Math.max(1, maxSlots | 0);
    this.onEvict = typeof onEvict === 'function' ? onEvict : null;
    this._map = new Map();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  get size() {
    return this._map.size;
  }

  has(key) {
    return this._map.has(key);
  }

  get(key) {
    if (!this._map.has(key)) {
      this.misses++;
      return null;
    }
    const val = this._map.get(key);
    this._map.delete(key);
    this._map.set(key, val);
    this.hits++;
    return val;
  }

  peek(key) {
    return this._map.get(key) || null;
  }

  put(key, val) {
    if (this._map.has(key)) {
      const prev = this._map.get(key);
      this._map.delete(key);
      if (prev && prev !== val && this.onEvict) {
        this.onEvict(prev, key);
      }
      this._map.set(key, val);
      return val;
    }
    while (this._map.size >= this.maxSlots) {
      const oldest = this._map.entries().next().value;
      if (!oldest) break;
      this._map.delete(oldest[0]);
      this.evictions++;
      if (this.onEvict) this.onEvict(oldest[1], oldest[0]);
    }
    this._map.set(key, val);
    return val;
  }

  delete(key) {
    if (!this._map.has(key)) return false;
    const prev = this._map.get(key);
    this._map.delete(key);
    if (prev && this.onEvict) this.onEvict(prev, key);
    return true;
  }

  clear() {
    if (this.onEvict) {
      for (const [k, v] of this._map.entries()) this.onEvict(v, k);
    }
    this._map.clear();
  }

  keys() {
    return Array.from(this._map.keys());
  }

  stats() {
    return {
      size: this._map.size,
      maxSlots: this.maxSlots,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      keys: this.keys(),
    };
  }
}

function computeHypBakeZoom(domain) {
  if (!domain || domain.kind !== 'H' || domain.hasIdeal) return 1.0;
  const r = (domain.rMaxP > 0.05 && domain.rMaxP < 0.92)
    ? Math.min(domain.rBox || 1, domain.rMaxP * 1.04)
    : domain.rBox;
  if (!(r > 0.05 && r < 0.92)) return 1.0;
  return Math.round(Math.min(5.5, Math.max(1.0, 0.94 / r)) * 4) / 4;
}

/** The fewest pixels the cell's picture may have for one of the screen's at the far end of the cell (farTexels). */
export const FAR_TEXELS = 0.6;
/**
 * How many pixels of the cell's picture stand for one of the screen's at the cell's farthest finite corner, with that
 * corner in the middle of the screen. The picture is the disc about the cell's own middle, and a disc makes things small
 * toward its rim, by 1 − r². So a large cell is sharp about its middle and coarse at its ends: on seventeen 2s a
 * sixteenth of a pixel, and the bands in the middle of his iPad were blocks and blurs (his note and picture of Sat 12 Dec
 * 2026, 17:49: "The Voronoi diagram is super pixelated right now in the middle"). physRpx: the disc's radius, device px.
 */
export function farTexels(domain, bakeSize, physRpx) {
  const r = domain && Number.isFinite(domain.rMaxP) ? Math.min(0.9999, Math.max(0, domain.rMaxP)) : 0;
  return (0.5 * bakeSize * computeHypBakeZoom(domain) * (1 - r * r)) / Math.max(1, physRpx);
}

function resolveHypTargetRpx(opts, domain = null) {
  const hasColorSym = Boolean(
    (domain && domain.colorSym)
    || (opts && (opts.colorSym || (opts.domain && opts.domain.colorSym) || (opts.model && opts.model.st && opts.model.st.colorSym))),
  );
  if (opts && Number.isFinite(opts.Rpx) && opts.Rpx > 0) {
    const z = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
    const baseRpx = opts.Rpx / z;
    const minRpx = hasColorSym ? 380 : 80;
    return Math.max(minRpx, Math.round(baseRpx / 2) * 2);
  }
  return 380;
}

/**
 * The plane's scale at zoom 1 (CSS px to a unit), which its picture is baked at: on as many pixels to the CSS pixel as
 * the atlas has for it, as the disc's is (resolveHypTargetRpx). So a band, a mark, a mirror and the edge of a figure
 * have in the atlas the size the other painter draws them at, and the two show one picture. Until Sat 12 Dec 2026 a
 * pixel of the atlas counted for a CSS pixel: on 632 a band was half as wide as the other painter's and a mark was a
 * speck, and all of them jumped in one frame where a zoom passed 0.6 and 2.1 (his note of Fri 11 Dec 2026, 22:04: "If
 * I zoom out, the outline of the thing just appears and disappears"; for `o` his word was the same on Mon 7 Dec).
 * In steps of half a pixel to the unit, so a window drawn larger does not bake at every step. 0: not known.
 */
export function resolveEuclidTargetScale(opts) {
  const z = opts && Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
  const s = opts && Number.isFinite(opts.scaleE) && opts.scaleE > 0 ? opts.scaleE / z : 0;
  return s > 4 ? Math.round(2 * s) / 2 : 0;
}

/**
 * Compute Euclidean canonical bake framing metrics for a periodic wallpaper / 2222 domain.
 */
export function computeEuclidBakeMetrics(domain, bakeSize = 1024) {
  const e1 = domain && domain.e1 ? domain.e1 : [2, 0];
  const e2 = domain && domain.e2 ? domain.e2 : [0, 2];
  const halfX = 0.5 * (Math.abs(e1[0]) + Math.abs(e2[0]));
  const halfY = 0.5 * (Math.abs(e1[1]) + Math.abs(e2[1]));
  const halfSpan = Math.max(0.5, Math.max(halfX, halfY) * 1.12);
  const bakeScaleE = (0.5 * bakeSize) / halfSpan;
  const maxLat = Math.max(Math.hypot(e1[0], e1[1]), Math.hypot(e2[0], e2[1]));
  const canonR = Math.SQRT2 * halfSpan + maxLat + 2.0;
  return { halfSpan, bakeScaleE, canonR };
}

/**
 * Pack up to MAX_FLUID_WALLS Dirichlet half-spaces into std140 WallBlock layout.
 */
export function packDomainWalls(domain, outBuf = null) {
  const buf = outBuf || new Float32Array(MAX_FLUID_WALLS * 4 * 4);
  const walls = (domain && domain.walls) || [];
  const count = Math.min(MAX_FLUID_WALLS, walls.length);
  const stride0 = 0;
  const stride1 = MAX_FLUID_WALLS * 4;
  const stride2 = MAX_FLUID_WALLS * 8;
  const stride3 = MAX_FLUID_WALLS * 12;
  let minWz = Infinity;
  for (let i = 0; i < count; i++) {
    const wall = walls[i];
    const w = wall.w;
    const gInv = wall.gInv;
    if (w[2] < minWz) minWz = w[2];
    const o = i * 4;
    buf[stride0 + o + 0] = w[0];
    buf[stride0 + o + 1] = w[1];
    buf[stride0 + o + 2] = w[2];
    buf[stride0 + o + 3] = wall.flip ? -1.0 : 1.0;

    buf[stride1 + o + 0] = gInv[0];
    buf[stride1 + o + 1] = gInv[3];
    buf[stride1 + o + 2] = gInv[6];
    buf[stride1 + o + 3] = wall.colorSwap || 0;

    buf[stride2 + o + 0] = gInv[1];
    buf[stride2 + o + 1] = gInv[4];
    buf[stride2 + o + 2] = gInv[7];
    // (a mirror's wall: what makes of the difference of a point's two heights the sinh of its way to the mirror; 0 for any
    // other. A reflection has trace 1, a glide along its line more)
    buf[stride2 + o + 3] = wall.flip && Math.abs(gInv[0] + gInv[4] + gInv[8] - 1) < 1e-6 ? 1 / Math.sqrt(Math.max(1e-9, 2 * (w[2] - 1))) : 0.0;

    buf[stride3 + o + 0] = gInv[2];
    buf[stride3 + o + 1] = gInv[5];
    buf[stride3 + o + 2] = gInv[8];
    buf[stride3 + o + 3] = 0.0;
  }
  const inradiusCosh = count === 0
    ? 1e9
    : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
  return { buf, wallCount: count, inradiusCosh };
}

function riemannWeave(opts) {
  if (opts.kind !== 'E' || opts.chart !== 'riemann' || !opts.model || euclidSubtype(opts.model) !== 'wallpaper') return false;
  const print = opts.printKind || opts.print;
  return opts.woven ? print === 'kagome' && !opts.model.euclid : print === 'weave';
}

function patternFingerprint(opts) {
  if (!opts) return '';
  const parts = [];
  if (opts.printKind) parts.push('p:' + opts.printKind);
  if (opts.woven) parts.push('w:1');
  if (riemannWeave(opts)) parts.push(opts.weave?.some(g => g.on) ? 'weave:lit' : 'weave');
  if (opts.gap !== undefined) parts.push('g:' + Number(opts.gap).toFixed(4));
  if (opts.levelGap) parts.push('lg:' + Number(opts.levelGap).toFixed(4));
  if (opts.ribbon) parts.push('r:' + Number(opts.ribbon).toFixed(4));
  if (opts.collar && opts.collar.length) {
    let cs = '';
    for (let i = 0; i < opts.collar.length; i++) {
      const c = opts.collar[i];
      if (!c) { cs += '0;'; continue; }
      const strands = c.strands ? c : [c];
      const s0 = strands[0];
      const sc = c.cosetColors ? c.cosetColors.join(',') : (c.strands
        ? Array.prototype.map.call(c, (s) => (s && (s.color || s.flipColor) ? `${s.color || ''}/${s.flipColor || ''}` : '')).join(',')
        : '');
      cs += `${strands.length}:${s0 ? s0.length : 0}:${s0 && s0.look ? s0.look : 'm'}:${s0 && s0.h ? Number(s0.h).toFixed(3) : ''}:${s0 && s0.i0 !== undefined ? s0.i0 : ''}:${c.flipColor || ''}:${sc};`;
    }
    parts.push('col:' + cs);
  }
  if (opts.commas && opts.commas.polys) {
    let ps = '';
    const polys = opts.commas.polys;
    const sizes = opts.commas.size || [];
    for (let i = 0; i < polys.length; i++) {
      const p = polys[i];
      const p0 = p && p[0];
      ps += `${p ? p.length : 0}:${p0 && p0[0] ? Number(p0[0][0]).toFixed(3) : ''}:${sizes[i] || ''};`;
    }
    parts.push('com:' + ps);
    if (opts.commas.under) parts.push('u:1');
  }
  if (Array.isArray(opts.theta) && opts.theta.some((v) => v)) {
    parts.push('th:' + opts.theta.map((v) => Number(v || 0).toFixed(4)).join(','));
  }
  return parts.join('|');
}

/**
 * Deterministic LRU bake cache key independent of viewport (st.view, st.root, chart, uhpAngle, zoom).
 */
/**
 * The collars' colours under a colour symmetry (color-sym.js; his notes of Wed 9 Dec 2026): a corner's collar is in
 * the ink of the slot of what stands on that corner (cornerSlots), in place of the page's colour for it. A collar is
 * whole round its corner where both of the corner's walls keep that slot: round the 8-corner in the colour of its
 * octagon, round the 2-corner, across the octagon's edge, in the third colour. Round the 3-corner it is in all
 * three. Null where there is no colour symmetry.
 */
export function symCollarColors(domain, opts) {
  if (!domain || domain.kind !== 'H' || !domain.colorSym || !domain.colorSym.inks || !opts || !opts.model) return null;
  let feats;
  try { feats = featuresOf(opts.model); } catch { return null; }
  const slots = cornerSlots(domain), base = Array.isArray(opts.colors) && opts.colors.length ? opts.colors : feats.map((x) => x.color);
  return base.map((c, f) => {
    const ft = feats[f], slot = ft && ft.kind === 'corner' ? slots.get(ft.order) : undefined;
    return slot === undefined ? c : hexOfRgb(domain.colorSym.inks[slot].a);
  });
}

/**
 * The chosen features whose bands have the yellow line round them, or null: where the picture has bands, the line lies
 * under them (chain-gl-layers.js, drawRibbonsLayer), so it is painted into the picture of one cell with them. What else
 * shows that a feature is chosen (its point, its cuff, its line) lies on top and is the pane's (disc-paint-2d.js).
 */
export const litBandsOf = (opts) => (opts && opts.collar && opts.collar.length && opts.selC && opts.selC.size ? opts.selC : null);

export function buildDomainBakeKey(opts, domain, bakeSize, bakeZoom = 1.0) {
  const domKey = (domain && domain.key)
    || opts.domainKey
    || (opts.model ? domainShapeKey(opts.model) : (opts.kind || 'H'));
  const colors = Array.isArray(opts.colors) ? opts.colors.join(',') : '';
  const orders = Array.isArray(opts.orders) ? opts.orders.map((v) => (Number.isFinite(v) ? v : 'inf')).join(',') : '';
  const markSet = opts.mark && opts.mark.size ? Array.from(opts.mark).sort((a, b) => a - b).join(',') : '';
  const markUnits = Array.isArray(opts.markUnit) ? opts.markUnit.map((v) => Number(v).toFixed(3)).join(',') : '';
  const litBands = litBandsOf(opts), litTag = litBands ? '|lit=' + Array.from(litBands).sort((a, b) => a - b).join(',') : '';
  const omitTag = (opts.marks !== false && opts.omitGen && opts.omitGen.omit) ? '|og=' + opts.omitGen.omit.key : '';
  const theme = `${opts.dark ? 1 : 0}|${opts.ground || ''}|${opts.edge || ''}|${opts.ink || ''}|${opts.mirrorInk || ''}|${opts.marks === false ? 0 : 1}${omitTag}`;
  const pat = patternFingerprint(opts);
  const canonTag = opts.canonicalKey ? '|' + opts.canonicalKey : '';
  const rTag = ((opts.kind || 'H') === 'H' && opts && Number.isFinite(opts.Rpx) && opts.Rpx > 0)
    ? '|r=' + resolveHypTargetRpx(opts, domain)
    : opts && opts.kind === 'E' ? '|s=' + resolveEuclidTargetScale(opts) : '';
  return `${domKey}|${opts.kind || 'H'}|sz=${bakeSize}|z=${Number(bakeZoom).toFixed(3)}|${theme}|c=${colors}|o=${orders}|m=${markSet}|mu=${markUnits}${litTag}|${pat}${canonTag}${rTag}`;
}

/**
 * Determine whether domain-gl can render the given draw options.
 */
export function canRenderDomainGL(opts, { gl = null, chainGL = null, domain = null, checkFlags = true } = {}) {
  if (checkFlags && !flag('domain.gl')) return false;
  if (!opts || opts.fluid || opts.over) return false;
  if (opts.kind === 'B') return false;
  if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) return false;
  if (chainGL && typeof chainGL.isReady === 'function' && !chainGL.isReady()) return false;

  if (opts.kind === 'S') {
    return !!(opts.sphereCanonScene && chainGL && typeof chainGL.renderSphere === 'function');
  }

  if (opts.weave && opts.weave.length && !opts.canonicalOpts && !riemannWeave(opts)) {
    return false;
  }

  if (chainGL && typeof chainGL.renderToFbo !== 'function') return false;

  const dom = domain || opts.domain || (opts.model ? buildFluidDomain(opts.model) : null);
  if (!dom || dom.kind !== opts.kind) return false;

  const hasCollarPred = (pred) => Array.isArray(opts.collar) && opts.collar.some((c) => {
    if (!c) return false;
    if (pred(c)) return true;
    return c.strands ? Array.prototype.some.call(c, pred) : false;
  });

  if (opts.kind === 'H') {
    if (!Array.isArray(dom.walls) || dom.walls.length === 0 || dom.walls.length > MAX_FLUID_WALLS) return false;
    if (!opts.picToDom && !opts.model) return false;
    if (!opts.canonicalOpts && !opts.getCanonicalOpts && !opts.model) return false;
    if (hasCollarPred((x) => !!(x.flipColor || x.color || x.cosetColors))) return false;
    return true;
  }

  if (opts.kind === 'E') {
    if (dom.frieze || dom.rosette) return false;
    const ec = opts.chart || 'plane';
    if (ec !== 'plane' && ec !== 'proj' && ec !== 'riemann' && ec !== 'disc') return false;
    if (!Array.isArray(dom.e1) || !Array.isArray(dom.e2) || !Array.isArray(dom.inv)) return false;
    if (!opts.picToDom && !opts.model) return false;
    if (!opts.canonicalOpts && !opts.getCanonicalOpts && !opts.model) return false;
    if (hasCollarPred((x) => !!(x.cosetColors || x.color))) return false;
    return true;
  }

  return false;
}

// ---- Canonical Scene Builder (when caller provides model instead of prebuilt canonicalOpts) ----

function buildCanonicalBakeOptsFromModel(opts, domain, bakeSize, isSrgb, bakeZoom = 1.0) {
  const model = opts.model;
  const feats = featuresOf(model);
  const featAt = new Map();
  for (let i = 0; i < feats.length; i++) featAt.set(feats[i].key, feats[i]);

  if (domain.kind === 'E') {
    const { bakeScaleE, canonR } = computeEuclidBakeMetrics(domain, bakeSize);
    const canonSt = { ...model.st, view: I3.slice() };
    const canonModel = { ...model, st: canonSt };
    const raw = scene(canonModel, canonR, { cache: false });
    const theta = opts.theta || [];
    const frames = framesOf(canonModel, theta);
    const commas = opts.commas
      ? { ...opts.commas, frames: model.euclid ? frames : frames }
      : null;
    // (W, scaleE and dpr: the picture at zoom 1 in CSS pixels, and how many of the atlas's stand for one)
    const cssScale = resolveEuclidTargetScale(opts) || bakeScaleE, bakeDpr = bakeScaleE / cssScale, canonW = bakeSize / bakeDpr;
    const colors = opts.colors || feats.map((x) => x.color);
    const weave = riemannWeave(opts) ? atlasWeave(canonModel, raw, canonR, colors, opts.woven, opts.weave?.some(g => g.on)) : null;
    return {
      W: canonW,
      H: canonW,
      dpr: bakeDpr,
      cx: 0.5 * canonW,
      cy: 0.5 * canonW,
      Rpx: 0.5 * canonW,
      scaleE: cssScale,
      zoom: 1,
      kind: 'E',
      chart: 'disc',
      uhpAngle: 0,
      ground: opts.ground,
      edge: opts.edge,
      dark: !!opts.dark,
      ribbon: opts.ribbon || 0.075,
      collar: opts.collar || [],
      colors,
      n: opts.n !== undefined ? opts.n : feats.length,
      orders: opts.orders || feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)),
      frames,
      markUnit: opts.markUnit || null,
      mark: opts.mark || null,
      ink: opts.ink,
      mirrorInk: opts.mirrorInk || null,
      gap: opts.gap || 0.5,
      levelGap: opts.levelGap || 0,
      lod: 0,
      sceneR: canonR,
      srgb: !!isSrgb,
      clear: true,
      drawGround: true,
      drawCones: opts.marks !== false,
      drawLines: opts.marks !== false,
      marksOff: opts.marks === false,
      commas,
      weave,
      woven: !!(weave && opts.woven),
      selC: new Set(),
      selK: new Set(),
      litBands: litBandsOf(opts),
      ...(() => {
        if (opts.marks === false) return { cones: [], lines: [], segs: [], glides: [] };
        if (opts.omitGen && opts.omitGen.omit) {
          return filterMarksForOmit(opts.omitGen.omit, null, { cones: raw.cones, lines: raw.lines, segs: raw.segs, glides: raw.glides });
        }
        return { cones: raw.cones, lines: raw.lines, segs: raw.segs, glides: raw.glides };
      })(),
      ideal: [],
      rims: raw.rims || [],
      funnels: [],
      scene: raw,
    };
  }

  // Hyperbolic canonical Poincaré disc centered at domain.p0 (view = domain.C0 on domain.domPants)
  const canonSt = {
    ...model.st,
    root: domain.domPants || 0,
    view: domain.C0 ? domain.C0.slice() : I3.slice(),
  };
  const canonGeo = geometry(canonSt);
  const canonModel = { ...model, st: canonSt, geo: canonGeo };
  const rDom = domain.rMaxP > 0 && domain.rMaxP < 0.98 ? 2 * Math.atanh(domain.rMaxP) : 2.5;
  let maxReach = 0;
  if (opts.collar) {
    for (let i = 0; i < opts.collar.length; i++) {
      const c = opts.collar[i];
      if (c && c.reach > maxReach) maxReach = c.reach;
    }
  }
  const bz = Math.max(1.0, bakeZoom || 1.0);
  const rBakeEdge = bz > 1.01 ? 2 * Math.atanh(Math.min(0.96, 1.0 / bz)) : Math.max(2.5, rDom);
  const canonR = Math.min(6.4, Math.max(bz > 1.01 ? 2.6 : 4.6, rBakeEdge + Math.max(1.8, maxReach + 1.0)));
  const raw = scene(canonModel, canonR, { cache: false, ...(opts.marks === false ? { skipSegs: true } : null) });

  const ID = I3;
  const theta = opts.theta || [];
  const frames = framesOf(canonModel, theta);
  const isMD = !!canonSt.mirrorDouble;
  const extraCorners = !isMD ? canonSt.corners || [] : [];
  const nF = feats.length;
  const edgeFeat = (e) => (e.s !== undefined ? featAt.get('c' + e.c + (e.s ? '+' : '-')) : null) || featAt.get('c' + e.c);
  const funnelFeat = (l, idx) => (l.s !== undefined ? featAt.get('c' + l.c + (l.s ? '+' : '-')) : null)
    || (canonSt.elementary === 'ff' ? featAt.get(idx === 0 ? 'c1-' : 'c1+') : featAt.get('c' + l.c));

  const funnelsOut = [];
  if (raw.funnels && raw.funnels.length) {
    for (let i = 0; i < raw.funnels.length; i++) {
      const l = raw.funnels[i], x = funnelFeat(l, i);
      if (x) funnelsOut.push({ c: l.c, orient: l.orient || 1, n: l.n, f: x.i });
    }
  }
  const rimsOut = [];
  if (raw.edges && raw.edges.length) {
    for (let i = 0; i < raw.edges.length; i++) {
      const e = raw.edges[i], x = edgeFeat(e);
      if (x) rimsOut.push({ f: x.i, T: e.F, p: e.p });
    }
  }
  let conesOut = raw.cones || [];
  if ((raw.rows && raw.rows.length) || (raw.cusps && raw.cusps.length) || (raw.corners && raw.corners.length)) {
    conesOut = conesOut.slice();
    if (raw.rows) {
      for (let i = 0; i < raw.rows.length; i++) {
        const r = raw.rows[i], x = featAt.get((r.f !== undefined ? 'f' + r.f : r.k !== undefined ? 'k' + r.k : 'c' + r.c + (r.twin ? '~' : r.s === 0 ? '-' : r.s === 1 ? '+' : ''))) || featAt.get('c' + r.c);
        if (!x) continue;
        const T = r.F, C = frames[x.i] || ID;
        conesOut.push({
          f: x.i, T,
          p: [T[0] * C[2] + T[1] * C[5] + T[2] * C[8], T[3] * C[2] + T[4] * C[5] + T[5] * C[8], T[6] * C[2] + T[7] * C[5] + T[8] * C[8]],
          port: true,
        });
      }
    }
    if (raw.cusps) {
      for (let i = 0; i < raw.cusps.length; i++) {
        const r = raw.cusps[i], T = r.F, C = frames[r.f] || ID;
        conesOut.push({
          f: r.f, T,
          p: [T[0] * C[2] + T[1] * C[5] + T[2] * C[8], T[3] * C[2] + T[4] * C[5] + T[5] * C[8], T[6] * C[2] + T[7] * C[5] + T[8] * C[8]],
          port: true, cusp: true,
        });
      }
    }
    if (raw.corners) {
      for (let i = 0; i < raw.corners.length; i++) {
        const c = raw.corners[i], cf = isMD ? featAt.get('k' + c.k) : null;
        conesOut.push({ f: cf ? cf.i : nF + c.k, T: c.T, p: c.p, port: true, corner: !c.ideal });
      }
    }
  }
  let idealOut = raw.ideal || [];
  if (raw.tips && raw.tips.length) {
    idealOut = idealOut.slice();
    for (let i = 0; i < raw.tips.length; i++) {
      const c = raw.tips[i], cf = isMD ? featAt.get('k' + c.k) : null;
      idealOut.push({ f: cf ? cf.i : nF + c.k, X: c.X, tip: true });
    }
  }

  const totalN = opts.n !== undefined ? opts.n : (nF + extraCorners.length);
  const commas = opts.commas
    ? { ...opts.commas, frames: frames.concat(extraCorners.map(() => ID)) }
    : null;

  const marksOff = opts.marks === false;
  const lit = opts.mark || null;
  let conesShown = !marksOff ? conesOut : (lit && lit.size ? conesOut.filter((c) => lit.has(c.f)) : []);
  let linesShown = !marksOff ? (raw.lines || []) : [];
  let segsShown = !marksOff ? (raw.segs || []) : [];
  if (!marksOff && opts.omitGen && opts.omitGen.omit) {
    const filtered = filterMarksForOmit(opts.omitGen.omit, domain.midInv || null, {
      cones: conesShown, lines: linesShown, segs: segsShown, lit,
    });
    conesShown = filtered.cones;
    linesShown = filtered.lines;
    segsShown = filtered.segs;
  }
  const idealShown = !marksOff ? idealOut : (lit && lit.size ? idealOut.filter((c) => lit.has(c.f)) : []);

  const targetRpx = resolveHypTargetRpx(opts, domain);
  const canonW = (2 * targetRpx) / bz;
  const canonDpr = bakeSize / canonW;
  return {
    W: canonW,
    H: canonW,
    dpr: canonDpr,
    cx: 0.5 * canonW,
    cy: 0.5 * canonW,
    Rpx: targetRpx,
    scaleE: 1,
    zoom: 1,
    kind: 'H',
    chart: 'disc',
    uhpAngle: 0,
    ground: opts.ground,
    edge: opts.edge,
    dark: !!opts.dark,
    ribbon: opts.ribbon || 0.075,
    collar: opts.collar || [],
    colors: opts.colors || feats.map((x) => x.color),
    n: totalN,
    orders: opts.orders || feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)).concat(extraCorners.map((p) => (Number.isFinite(p) ? p : 0))),
    frames,
    markUnit: opts.markUnit || null,
    mark: lit,
    ink: opts.ink,
    mirrorInk: opts.mirrorInk || null,
    gap: opts.gap || 0.5,
    levelGap: opts.levelGap || 0,
    lod: 0,
    sceneR: 0,
    useCull: false,
    srgb: !!isSrgb,
    clear: true,
    drawGround: true,
    drawCones: conesShown.length > 0,
    drawLines: !marksOff || linesShown.length > 0,
    marksOff,
    commas,
    weave: null,
    woven: false,
    selC: new Set(),
    selK: new Set(),
    litBands: litBandsOf(opts),
    cones: conesShown,
    lines: linesShown,
    segs: segsShown,
    glides: null,
    ideal: idealShown,
    rims: rimsOut,
    funnels: funnelsOut,
    scene: { ...raw, cones: conesOut, rims: rimsOut, funnels: funnelsOut, ideal: idealOut },
  };
}

/**
 * How far the atlas is stretched on the screen, as a share of what it bears: past 1 the other painter draws (isCrisp).
 * With the cell given, its far end counts too, where the atlas is coarsest (farTexels).
 */
const atlasStretch = (Rpx, dpr, bakeSize, bakeZoom, domain = null) => Math.max(
  (0.94 * Rpx * dpr) / (0.5 * bakeSize * bakeZoom),
  domain ? FAR_TEXELS / Math.max(1e-6, farTexels(domain, bakeSize, Rpx * dpr)) : 0,
);

/**
 * How wide the field's bands are: [how far from the atlas's width to the other painter's, how much of the field is seen,
 * how many times its 11 px the widest is, how many CSS px the atlas's disc has], or null where the atlas is the picture.
 *
 * In the half-plane a band is as wide as the still picture has it. On the disc and on Klein's chart the folding painter
 * draws the still picture too, up to the zoom where its atlas would be stretched, and there the widths changed in one
 * frame, on two surfaces in three by more than 5 % of white at the iPad's size: the atlas has a band as wide as the
 * domain in the middle has it, smaller in every copy further out, and the other painter 11 px wherever there is the room
 * (his note of Fri 11 Dec 2026, 22:04: "If I zoom out, the, the outline of the thing just appears and disappears"). So
 * over the last third of that zoom a band goes from the one width to the other. At zoom 1 and below nothing changes.
 */
export function bandLaw({ chartId, Rpx, zoom = 1, dpr, bakeSize, bakeZoom, atlasRpx, domain = null }) {
  const most = Math.max(1, zoom);
  if (chartId === 1 || chartId === BAND_ID) return [1, 1, most, atlasRpx];
  const s = atlasStretch(Rpx, dpr, bakeSize, bakeZoom, domain), one = s / zoom, from = one < 1 ? Math.max(2 / 3, one) : 2 / 3;
  if (!(s > from) || from > 0.97) return null;
  const t = Math.min(1, (s - from) / (1 - from));
  return [t * t * (3 - 2 * t), Math.min(1, 8 * t), most, atlasRpx];
}

/** The mirrors' ink as the shader takes it: in the atlas's light, and as strong over the ground as the other painter lays it. */
const NO_MIRROR = [0, 0, 0, 0];
const mirrorOf = (ink, linear, p) => (!ink ? NO_MIRROR : linear ? rgbaOverGroundToLin(ink, p.groundSrgb, p.groundLin) : ink);

/** What the shader is told of them: `law` (half width, widest), `ink` (colour, border) in the atlas's light, the thinnest. */
function packBands(bands, linear) {
  const law = new Float32Array(2 * BAND_MOST), ink = new Float32Array(6 * BAND_MOST), light = (c) => (linear ? rgbToLin(c) : c);
  bands.forEach((b, i) => { law.set([b.rib, b.wmax], 2 * i); ink.set(light(b.ink), 6 * i); ink.set(light(b.edge), 6 * i + 3); });
  return { n: bands.length, law, ink, least: Math.min(...bands.map((b) => b.rib)) };
}

/**
 * The bands of a hyperbolic picture for the field, or null where the picture is not bands alone on the ground (a print
 * of figures, a fill, a weave, a mark, a funnel's tint unless `tinted`) or has more of them than the field holds:
 * [{ f, rib (half the width, the plane's unit), wmax (the widest, CSS px), ink, edge (colours, 0 to 1) }] in the
 * features' order. What makes a band is the collar's: one strand or more, of one width, in the chainmail's look.
 */
export function fieldBandsOf(o, tinted = false) {
  if (!o || !o.collar || (o.commas && o.commas.polys && o.commas.polys.some((p) => p && p.length)) || (o.weave && o.weave.length) || (!tinted && o.funnels && o.funnels.length)) return null;
  if ((o.cones && o.cones.length && o.drawCones !== false) || (o.mark && o.mark.size)) return null;
  const out = [], edgeRgb = safeHexRgb(o.edge, [0.07, 0.09, 0.09]);
  for (let f = 0; f < o.collar.length; f++) {
    const got = o.collar[f];
    if (!got) continue;
    if (got.outlineOnly) return null;
    const strands = got.strands ? got : [got], rib = strands[0] && (strands[0].rib || o.ribbon || 0.075), wmax = (strands[0] && strands[0].wmax) || 11;
    for (const s of strands) {
      if (!s || s.length < 3 || (s.look || 'mail') !== 'mail' || !s.fine || s.level !== undefined) return null;
      if (Math.abs((s.rib || o.ribbon || 0.075) - rib) > 1e-9 || (s.wmax || 11) !== wmax) return null;
    }
    if (!strands.length || out.length === BAND_MOST) return null;
    const ink = safeHexRgb(o.colors && o.colors[f], [0.5, 0.5, 0.5]);
    out.push({ f, rib, wmax, ink, edge: mixRgb(ink, edgeRgb, 0.62) });
  }
  return out.length ? out : null;
}

/**
 * The thin lines of a picture of figures, for the field of the moving half-plane, or null where it has none or not of one
 * width: { rib (half the width, the plane's unit), wmax (the widest, CSS px), under (they lie under the figures) }. The
 * faint outlines of the pieces under the Scrolls, the Commas and the Pinwheels, and the rims of the Pebbles.
 */
export function fieldLinesOf(o) {
  if (!o || !o.collar || (o.weave && o.weave.length)) return null;
  let law = null;
  for (const got of o.collar) for (const s of got ? (got.strands ? got : [got]) : []) {
    if (!s || s.look === 'fill') continue;
    const under = !!got.outlineOnly;
    if (s.look !== 'edge' || s.level !== undefined || !(s.rib > 0) || !(s.wmax > 0) || (law && (law.rib !== s.rib || law.wmax !== s.wmax || law.under !== under))) return null;
    law = { rib: s.rib, wmax: s.wmax, under };
  }
  return law;
}
/** How far from a line its field is written, the plane's unit: the widest half of one, and a pixel, where the unit has nine. */
const LINE_REACH = 0.14;

// ---- WebGL2 Pass Factory ----

/**
 * Create the WebGL2 Dirichlet fundamental-domain atlas renderer (`createDomainGLPass(gl, emptyVao, chainGL)`).
 */
export function createDomainGLPass(gl, emptyVao, chainGL = null, opts = {}) {
  if (!gl || !emptyVao) return null;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;

  let lost = false;
  let ready = false;
  let disposed = false;
  let compileJob = null;
  let progH = null;
  let progE = null;
  let wallUbo = null;
  let wallDomain = null;
  let wallCountCached = 0;
  let inradiusCoshCached = 1.0;
  let wallUploads = 0;
  let anisoExt = null;
  let maxAniso = 1;
  let maxTexSize = 2048;
  let srgbFboCap = null;
  const defaultIsTouch = (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
    || (typeof navigator !== 'undefined' && (navigator.maxTouchPoints | 0) > 0 && typeof window !== 'undefined' && !window.matchMedia?.('(pointer: fine)').matches);

  function canRenderSrgbFbo() {
    if (srgbFboCap === null) srgbFboCap = probeFormat(gl, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE);
    return srgbFboCap;
  }

  const wallBuf = new Float32Array(MAX_FLUID_WALLS * 4 * 4);
  const mat3Buf = new Float32Array(9);
  const domainMemo = new Map(); // shapeKey -> domain (bounded 16 entries)
  let fallbackSlot = null;
  let floatFbo = null, fieldFbo = null;   // (whether the card draws into RGBA16F, asked once; the target of bakeField)

  let totalCompiles = 0;
  let totalFboAllocs = 0;
  let psoWarmedH = false;
  let psoWarmedE = false;

  const compile = (vsSrc, fsSrc) => {
    totalCompiles += 1;
    return compileProgramWithUniforms(gl, vsSrc, fsSrc, { wall: true, label: 'domain-gl' });
  };

  const deleteBakeEntry = (entry) => {
    if (!entry) return;
    try {
      if (entry.fields) for (const t of entry.fields) gl.deleteTexture(t);
      if (entry.lines) { gl.deleteTexture(entry.lines.way); gl.deleteTexture(entry.lines.ink); }
      if (entry.tex) gl.deleteTexture(entry.tex);
      if (entry.fbo) gl.deleteFramebuffer(entry.fbo);
    } catch {
      // ignore if context lost
    }
  };

  const cache = new DomainBakeCache(DOMAIN_CACHE_SLOTS, deleteBakeEntry);

  const init = () => {
    if (compileJob) { compileJob.cancel(); compileJob = null; }
    try {
      maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
      anisoExt = gl.getExtension('EXT_texture_filter_anisotropic')
        || gl.getExtension('MOZ_EXT_texture_filter_anisotropic')
        || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic')
        || null;
      if (anisoExt) {
        const hwMax = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
        maxAniso = Math.max(1, Math.min(DOMAIN_ANISO_MAX, hwMax));
      }
      wallUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
      wallDomain = null;
      wallCountCached = 0;
      inradiusCoshCached = 1.0;
      srgbFboCap = null;
      floatFbo = null;
      fieldFbo = null;
      if (asyncCompile) {
        ready = false;
        progH = null;
        progE = null;
        compileJob = shaderCompile.compileBatchAsync(gl, [
          [DOMAIN_H_VS, DOMAIN_H_FS, { wall: true, label: 'domain-gl' }],
          [DOMAIN_E_VS, DOMAIN_E_FS, { wall: true, label: 'domain-gl' }],
        ], {
          label: 'Compiling folding shaders',
          priority: 1,
          isCancelled: () => lost || disposed,
          onDone([pH, pE]) {
            compileJob = null;
            if (lost || disposed) return;
            progH = pH;
            progE = pE;
            totalCompiles += 2;
            ready = true;
            if (onShadersReady) onShadersReady();
          },
          onError() {
            compileJob = null;
            ready = false;
          },
          onCancel() {
            compileJob = null;
          },
        });
      } else {
        progH = compile(DOMAIN_H_VS, DOMAIN_H_FS);
        progE = compile(DOMAIN_E_VS, DOMAIN_E_FS);
        ready = true;
      }
    } catch {
      ready = false;
    }
  };

  if (gl.canvas && typeof gl.canvas.addEventListener === 'function') {
    gl.canvas.addEventListener('webglcontextlost', () => {
      lost = true;
      ready = false;
      if (compileJob) { compileJob.cancel(); compileJob = null; }
      cache.clear();
    });
    gl.canvas.addEventListener('webglcontextrestored', () => {
      lost = false;
      cache.clear();
      init();
    });
  }

  init();

  function resolvedBakeSize(opts) {
    const req = (opts && Number.isFinite(opts.bakeSize) ? opts.bakeSize : flag('domain.gl.bakeSize')) | 0;
    const clamped = Math.max(256, Math.min(maxTexSize, req || 2048));
    return clamped;
  }

  function applyAnisoParam(tex, entry, isTouch = false) {
    if (!anisoExt || !anisoExt.TEXTURE_MAX_ANISOTROPY_EXT) return;
    const want = flag('domain.gl.aniso') ? (isTouch ? Math.min(4, maxAniso) : maxAniso) : 1;
    if (entry && entry.aniso === want) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, want);
    if (entry) entry.aniso = want;
  }

  function createBakeTarget(size) {
    const fbo = gl.createFramebuffer();
    totalFboAllocs += 1;
    let isSrgb = srgbFboCap !== false;
    let tex = null;

    const alloc = (srgb) => {
      tex = createTex2D(
        gl, size, size, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8,
        gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE, gl.LINEAR,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (srgbFboCap === null && srgb) {
        srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        return srgbFboCap;
      }
      return true;
    };

    if (!alloc(isSrgb)) {
      gl.deleteTexture(tex);
      isSrgb = false;
      alloc(false);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const entry = { fbo, tex, size, isSrgb, aniso: 0, bakeZoom: 1, bakeScaleE: 1 };
    applyAnisoParam(tex, entry);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return entry;
  }

  function ensureFallbackBlurSlot(w, h) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    if (fallbackSlot && fallbackSlot.w === rw && fallbackSlot.h === rh) return fallbackSlot;
    if (fallbackSlot) {
      try {
        if (fallbackSlot.sharpTex) gl.deleteTexture(fallbackSlot.sharpTex);
        if (fallbackSlot.tmpTex) gl.deleteTexture(fallbackSlot.tmpTex);
        if (fallbackSlot.sharpFbo) gl.deleteFramebuffer(fallbackSlot.sharpFbo);
        if (fallbackSlot.tmpFbo) gl.deleteFramebuffer(fallbackSlot.tmpFbo);
      } catch {
        // ignore
      }
    }
    const srgb = canRenderSrgbFbo();
    const makeFboTex = () => {
      const fbo = gl.createFramebuffer();
      totalFboAllocs += 1;
      const tex = createTex2D(gl, rw, rh, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { fbo, tex, srgb };
    };
    const sharp = makeFboTex();
    const tmp = makeFboTex();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fallbackSlot = {
      w: rw, h: rh,
      sharpFbo: sharp.fbo, sharpTex: sharp.tex, sharpSrgb: sharp.srgb,
      tmpFbo: tmp.fbo, tmpTex: tmp.tex, tmpSrgb: tmp.srgb,
    };
    return fallbackSlot;
  }

  const freshModel = (m) => (m && isGeoStale(m) ? { ...m, geo: geometry(m.st) } : m);

  function resolveDomain(opts) {
    if (opts.domain) return opts.domain;
    const m = freshModel(opts.model);
    if (!m) return null;
    const key = domainShapeKey(m);
    let dom = domainMemo.get(key);
    if (!dom) {
      dom = buildFluidDomain(m);
      if (dom) {
        if (domainMemo.size >= 16) {
          const oldest = domainMemo.keys().next().value;
          if (oldest !== undefined) domainMemo.delete(oldest);
        }
        domainMemo.set(key, dom);
      }
    }
    return dom;
  }

  function resolvePicToDom(opts, domain) {
    if (opts.picToDom) return opts.picToDom;
    const m = freshModel(opts.model);
    if (m && domain) return picToDomMatrix(m, domain);
    return null;
  }

  function canRenderField() {
    if (floatFbo === null) {
      const ext = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
      floatFbo = !!ext && gl.MIN !== undefined && probeFormat(gl, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    }
    return floatFbo;
  }

  /**
   * The bands of the half-plane's moving picture, as a field of distances over the domain, four features to a texture.
   * In the half-plane the unit has from no pixels at the rim to hundreds at the top, and a still band is 11 px wide
   * wherever it has the room. An atlas holds one width for each place of the domain: drawn from it, a band swelled
   * six times at the top as a hand came down, and fell back when it stopped (his note of Tue 8 Dec 2026, 12:40: "When
   * it stops scrolling ... the thickness jumps"). How far a place lies from the band's middle is the same wherever the
   * domain is laid, so the width is settled on the screen, by the still picture's own rule (bandsAt).
   */
  function bakeField(bakeOpts, bands) {
    const texs = [];
    if (!fieldFbo) { fieldFbo = gl.createFramebuffer(); totalFboAllocs += 1; }
    try {
      for (let i = 0; i < bands.length; i += 4) {
        const tex = createTex2D(gl, BAND_FIELD_SIZE, BAND_FIELD_SIZE, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
        texs.push(tex);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fieldFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        // (written so far from the middle that its edge, its border's and a pixel beyond lie in it wherever it is drawn from)
        const four = bands.slice(i, i + 4).map((b) => ({ f: b.f, reach: 3 * b.rib }));
        if (!chainGL.renderToFbo(fieldFbo, BAND_FIELD_SIZE, BAND_FIELD_SIZE, { ...bakeOpts, bandField: four })) throw new Error('no field');
      }
      return texs;
    } catch {
      for (const t of texs) gl.deleteTexture(t);
      return null;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  /**
   * The thin lines of the half-plane's moving picture, likewise settled on the screen: the way from each place of the
   * domain to the nearest of them, and the ink there (chain-gl-layers.js, drawLineField). In the atlas a line is a
   * pixel and a quarter wide at the domain's own scale, so near the top it was drawn five times as wide, and the net of the
   * pieces' outlines stood out while a hand moved the picture and was gone when it stopped (his note of Fri 11 Dec 2026,
   * 22:04: "the outline of the thing just appears and disappears"). 8 MB, for any number of features.
   */
  function bakeLines(bakeOpts, law) {
    const size = BAND_FIELD_SIZE, made = [], near = gl.createRenderbuffer();
    if (!fieldFbo) { fieldFbo = gl.createFramebuffer(); totalFboAllocs += 1; }
    const hold = (tex, depth) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fieldFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    };
    try {
      gl.bindRenderbuffer(gl.RENDERBUFFER, near);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      for (const ink of [false, true]) {
        const tex = ink
          ? createTex2D(gl, size, size, bakeOpts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)
          : createTex2D(gl, size, size, gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR);
        made.push(tex);
        hold(tex, near);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no field');
        if (!chainGL.renderToFbo(fieldFbo, size, size, { ...bakeOpts, lineField: { reach: LINE_REACH, ink } })) throw new Error('no field');
      }
      return { way: made[0], ink: made[1], law: [2 * law.rib, law.wmax], under: law.under };
    } catch {
      for (const t of made) gl.deleteTexture(t);
      return null;
    } finally {
      hold(null, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteRenderbuffer(near);
    }
  }

  function getOrBakeEntry(opts, domain, bakeSize) {
    let bakeInputOpts = (domain.kind === 'H' && opts && straightRim(opts.chart) && opts.marks !== false)
      ? { ...opts, marks: false }
      : opts;
    // (a colour symmetry: the collars are baked in its three inks, which the painter then permutes)
    const symColors = symCollarColors(domain, bakeInputOpts);
    if (symColors) bakeInputOpts = { ...bakeInputOpts, colors: symColors };
    const isTouch = bakeInputOpts && bakeInputOpts.isTouch !== undefined ? !!bakeInputOpts.isTouch : defaultIsTouch;
    const bakeZoom = domain.kind === 'H' ? computeHypBakeZoom(domain) : 1.0;
    // (the half-plane's bands come from a field, and its atlas has them as wide as the plane has: an entry of its own.
    // The disc's and Klein's atlas is as it was, with the field beside it, but where it holds the marks too: what is
    // drawn over the bands in it no field has. A funnel's tint the bands do not touch: on the disc they are laid over
    // the atlas there, and are nowhere narrower than its own, which they hide)
    const uhp = straightRim(bakeInputOpts.chart);   // (the band's too: both have a unit from no pixels to hundreds)
    const mayField = domain.kind === 'H' && (uhp ? !domain.hasFunnel : bakeInputOpts.marks === false) && !domain.colorSym && !bakeInputOpts.canonicalOpts && !bakeInputOpts.getCanonicalOpts && flag('domain.gl.bands');
    const wantBands = mayField && !!fieldBandsOf({ ...bakeInputOpts, cones: null }, !uhp) && canRenderField();
    // (and the half-plane's thin lines: the atlas then goes without them)
    const wantLines = mayField && uhp && !wantBands && !!fieldLinesOf(bakeInputOpts) && canRenderField();
    const key = buildDomainBakeKey(bakeInputOpts, domain, bakeSize, bakeZoom) + (wantBands ? (uhp ? '|bands' : '|field') : wantLines ? '|lines' : '');
    const hit = cache.get(key);
    if (hit) {
      applyAnisoParam(hit.tex, hit, isTouch);
      return { entry: hit, cacheHit: true };
    }
    if (!chainGL || typeof chainGL.renderToFbo !== 'function') return null;

    const entry = createBakeTarget(bakeSize);
    entry.bakeZoom = bakeZoom;

    let bakeOpts;
    if (bakeInputOpts.canonicalOpts) {
      bakeOpts = {
        W: bakeSize, H: bakeSize, dpr: 1,
        cx: 0.5 * bakeSize, cy: 0.5 * bakeSize, Rpx: 0.5 * bakeSize,
        chart: 'disc', uhpAngle: 0, zoom: 1,
        ...bakeInputOpts.canonicalOpts,
        srgb: entry.isSrgb,
      };
      if (domain.kind === 'E' && !bakeInputOpts.canonicalOpts.scaleE) {
        bakeOpts.scaleE = computeEuclidBakeMetrics(domain, bakeSize).bakeScaleE;
      }
    } else if (typeof bakeInputOpts.getCanonicalOpts === 'function') {
      bakeOpts = {
        W: bakeSize, H: bakeSize, dpr: 1,
        cx: 0.5 * bakeSize, cy: 0.5 * bakeSize, Rpx: 0.5 * bakeSize,
        chart: 'disc', uhpAngle: 0, zoom: 1,
        ...bakeInputOpts.getCanonicalOpts(domain, bakeSize, entry.isSrgb, bakeZoom),
        srgb: entry.isSrgb,
      };
    } else {
      bakeOpts = buildCanonicalBakeOptsFromModel(bakeInputOpts, domain, bakeSize, entry.isSrgb, bakeZoom);
    }

    if (domain.kind === 'E') {
      entry.bakeScaleE = bakeOpts.scaleE ? bakeOpts.scaleE * (bakeOpts.dpr || 1) : computeEuclidBakeMetrics(domain, bakeSize).bakeScaleE;
    }

    const bands = wantBands ? fieldBandsOf(bakeOpts, !uhp) : null;
    if (bands && (entry.fields = bakeField(bakeOpts, bands))) {
      entry.bands = packBands(bands, entry.isSrgb);
      entry.atlasRpx = bakeOpts.Rpx;
      entry.tinted = !!(bakeOpts.funnels && bakeOpts.funnels.length);
      if (uhp) bakeOpts = { ...bakeOpts, wholeBands: true };
    }
    // (what has lines under it has no ground of its own: the shader puts that under them both)
    if (wantLines && (entry.lines = bakeLines(bakeOpts, fieldLinesOf(bakeOpts)))) bakeOpts = { ...bakeOpts, noLines: true, drawGround: !entry.lines.under };
    const ok = chainGL.renderToFbo(entry.fbo, bakeSize, bakeSize, bakeOpts);
    if (!ok) {
      deleteBakeEntry(entry);
      return null;
    }

    gl.bindTexture(gl.TEXTURE_2D, entry.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    applyAnisoParam(entry.tex, entry, isTouch);
    gl.bindTexture(gl.TEXTURE_2D, null);

    cache.put(key, entry);
    if (isTouch && bakeSize >= 2048) {
      while (cache.size > 4) {
        const oldestKey = cache.keys()[0];
        if (oldestKey === undefined || oldestKey === key) break;
        cache.delete(oldestKey);
        cache.evictions++;
      }
    }
    return { entry, cacheHit: false };
  }

  function canRender(opts) {
    if (!ready || lost) return false;
    const dom = opts ? resolveDomain(opts) : null;
    return canRenderDomainGL(opts, { gl, chainGL, domain: dom });
  }

  function isCrisp(opts) {
    if (!opts || !opts.W || !opts.H) return false;
    const dpr = opts.dpr || (typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1);
    const bakeSize = resolvedBakeSize(opts);
    const G = chartGeomAt(opts.chart || 'disc', opts.W, opts.H, opts.uhpAngle || 0, opts.cx, opts.cy, opts.Rpx, opts.zoom || 1, opts.deep || null);
    if (opts.kind === 'H') {
      if (G.chartId === 1) return false; // UHP top can magnify arbitrarily
      const dom = resolveDomain(opts);
      const bz = computeHypBakeZoom(dom);
      // (the band's middle line is drawn as the middle of a disc of twice its unit is)
      return atlasStretch(G.chartId === BAND_ID ? 2 * G.S : G.Rpx, dpr, bakeSize, bz, dom) <= 1;
    }
    if (opts.kind === 'E') {
      const dom = resolveDomain(opts);
      if (!dom) return false;
      const { bakeScaleE } = computeEuclidBakeMetrics(dom, bakeSize);
      const scaleE = opts.scaleE || 100;
      return bakeScaleE >= 0.94 * scaleE * dpr;
    }
    return true;
  }

  /** Whether the cell is so large that its picture is too coarse at its ends already at zoom 1, in any chart. */
  function isCoarse(opts) {
    if (!opts || opts.kind !== 'H' || !(opts.Rpx > 0)) return false;
    const dpr = opts.dpr || (typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1);
    const z = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1, dom = resolveDomain(opts);
    return !!dom && farTexels(dom, resolvedBakeSize(opts), (opts.Rpx / z) * dpr) < FAR_TEXELS;
  }

  function beginDomainDrawState(fbo, w, h, clearTarget, tex) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    if (clearTarget) {
      gl.disable(gl.SCISSOR_TEST);
    } else {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    if (clearTarget) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  function submitDomainHPass(domain, entry, p) {
    if (domain !== wallDomain) {
      const packed = packDomainWalls(domain, wallBuf);
      wallDomain = domain;
      wallCountCached = packed.wallCount;
      inradiusCoshCached = packed.inradiusCosh;
      wallUploads += 1;
      gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    }
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    const wallCount = wallCountCached;
    const inradiusCosh = inradiusCoshCached;

    const u = progH.u;
    gl.useProgram(progH.prog);
    gl.uniform1i(u.uBakeTex, 0);
    gl.uniform1i(u.uChart, p.chartId);
    gl.uniform4f(u.uUhp, p.y0, p.S, p.cosA, p.sinA);
    gl.uniform2f(u.uCenter, p.cx, p.cy);
    gl.uniform1f(u.uRpx, p.deep ? 1 : p.Rpx);
    bindDeepUniforms(gl, u, p.deep ? { deep: p.deep } : null);
    gl.uniform1f(u.uDpr, p.fboDpr);
    gl.uniform2f(u.uSize, p.W, p.H);
    gl.uniform2f(u.uInvPxScale, p.invPxScaleX, p.invPxScaleY);
    gl.uniformMatrix3fv(u.uPicToDom, false, mat3Buf);
    gl.uniform1i(u.uWallCount, wallCount);
    gl.uniform1i(u.uMaxFoldSteps, foldStepsForDomain(domain, inradiusCosh, p.chartId));
    gl.uniform1f(u.uInradiusCosh, inradiusCosh);
    gl.uniform1f(u.uBakeSize, entry.size);
    gl.uniform1f(u.uBakeZoom, entry.bakeZoom || 1.0);
    gl.uniform1f(u.uBakeLinear, entry.isSrgb ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, p.dstLinear);
    if (u.uOpaqueRim !== undefined && u.uOpaqueRim !== null) gl.uniform1f(u.uOpaqueRim, p.opaqueRim);
    gl.uniform3f(u.uGroundLin, p.groundLin[0], p.groundLin[1], p.groundLin[2]);
    gl.uniform3f(u.uGroundSrgb, p.groundSrgb[0], p.groundSrgb[1], p.groundSrgb[2]);
    if (u.uColorSym !== undefined && u.uColorSym !== null) gl.uniform1i(u.uColorSym, p.colorSym ? 1 : 0);
    if (u.uColorPerm0 !== undefined && u.uColorPerm0 !== null) gl.uniform3f(u.uColorPerm0, p.permD[0], p.permD[1], p.permD[2]);
    if (p.inkBasisD && u.uInk !== undefined && u.uInk !== null) gl.uniformMatrix3fv(u.uInk, false, p.inkBasisD.M);
    if (p.inkBasisD && u.uInkInv !== undefined && u.uInkInv !== null) gl.uniformMatrix3fv(u.uInkInv, false, p.inkBasisD.Minv);
    if (u.uDark !== undefined && u.uDark !== null) gl.uniform1f(u.uDark, p.dark ? 1.0 : 0.0);
    if (u.uMirror !== undefined && u.uMirror !== null) gl.uniform4f(u.uMirror, ...mirrorOf(p.mirrorInk, entry.isSrgb, p));
    const bands = p.bandLaw ? entry.bands : null;
    if (u.uBands !== undefined && u.uBands !== null) {
      gl.uniform1i(u.uBands, bands ? bands.n : 0);
      // (a sampler with nothing of its own to read looks at the atlas, which is bound)
      [u.uField, u.uField2, u.uField3, u.uField4].forEach((at, i) => gl.uniform1i(at, bands && entry.fields[i] ? 1 + i : 0));
    }
    if (bands) {
      gl.uniform2fv(u.uBand, bands.law);
      gl.uniform3fv(u.uBandInk, bands.ink);
      gl.uniform1f(u.uBandLeast, bands.least);
      gl.uniform4fv(u.uBandLaw, p.bandLaw);
      gl.uniform1f(u.uBandOver, entry.tinted ? 1 : 0);
    }
    const lines = p.chartId === 1 || p.chartId === BAND_ID ? entry.lines : null, held = bands ? entry.fields : lines ? [lines.way, lines.ink] : [];
    if (u.uLines !== undefined && u.uLines !== null) {
      gl.uniform1i(u.uLines, lines ? (lines.under ? 1 : 2) : 0);
      gl.uniform1i(u.uLineWay, lines ? 1 : 0);
      gl.uniform1i(u.uLineInk, lines ? 2 : 0);
      if (lines) gl.uniform2f(u.uLineLaw, lines.law[0], lines.law[1] * Math.max(1, p.zoom || 1));
    }
    for (let i = 0; i < held.length; i++) { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, held[i]); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (let i = 0; i < held.length; i++) { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    if (held.length) gl.activeTexture(gl.TEXTURE0);
  }

  function submitDomainEPass(domain, entry, p) {
    const u = progE.u;
    gl.useProgram(progE.prog);
    gl.uniform1i(u.uBakeTex, 0);
    gl.uniform2f(u.uCenter, p.cx, p.cy);
    gl.uniform1f(u.uScaleE, p.scaleE);
    if (u.uEuclidChart !== undefined && u.uEuclidChart !== null) gl.uniform1i(u.uEuclidChart, p.chartId);
    if (u.uEuclidParam !== undefined && u.uEuclidParam !== null) {
      if (p.chartId === 1) gl.uniform4f(u.uEuclidParam, p.projR, 0, 0, 0);
      else if (p.chartId === 2) gl.uniform4f(u.uEuclidParam, p.stereoR, 0, 0, 0);
      else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
    }
    if (u.uRpx !== undefined && u.uRpx !== null) gl.uniform1f(u.uRpx, p.Rpx);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, p.fboDpr);
    if (u.uRiemannT !== undefined && u.uRiemannT !== null) {
      mat3Buf.set(p.riemannView || defaultRiemannView('wallpaper'));
      gl.uniformMatrix3fv(u.uRiemannT, false, mat3Buf);
    }
    gl.uniform2f(u.uSize, p.W, p.H);
    gl.uniform2f(u.uInvPxScale, p.invPxScaleX, p.invPxScaleY);
    gl.uniform3f(u.uVi0, p.Vi[0], p.Vi[1], p.Vi[2]);
    gl.uniform3f(u.uVi1, p.Vi[3], p.Vi[4], p.Vi[5]);
    gl.uniform4f(u.uInvLat, domain.inv[0], domain.inv[1], domain.inv[2], domain.inv[3]);
    gl.uniform2f(u.uE1, domain.e1[0], domain.e1[1]);
    gl.uniform2f(u.uE2, domain.e2[0], domain.e2[1]);
    gl.uniform1f(u.uBakeScaleRatio, entry.bakeScaleE / entry.size);
    gl.uniform1f(u.uBakeSize, entry.size);
    gl.uniform1f(u.uBakeLinear, entry.isSrgb ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, p.dstLinear);
    gl.uniform3f(u.uGroundLin, p.groundLin[0], p.groundLin[1], p.groundLin[2]);
    gl.uniform3f(u.uGroundSrgb, p.groundSrgb[0], p.groundSrgb[1], p.groundSrgb[2]);
    if (u.uColorSym !== undefined && u.uColorSym !== null) gl.uniform1i(u.uColorSym, p.colorSym ? 1 : 0);
    if (u.uColorPerm0 !== undefined && u.uColorPerm0 !== null) gl.uniform3f(u.uColorPerm0, p.permD[0], p.permD[1], p.permD[2]);
    if (u.uDark !== undefined && u.uDark !== null) gl.uniform1f(u.uDark, p.dark ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * The half-plane's marks and mirrors, and the band's, in no atlas (they would swell towards the top as its bands did): the still
   * picture's own painter lays those it is given (page-scene.js, marksAlone) over the folded picture, and before the
   * shutter, so that they go through it with the print. Drawn over the finished frame they rode sharp on blurred bands,
   * against the rule he gave one layer at a time (3 Dec 2026 the mirror lines, 4 and 9 Dec the generators: "The
   * generators are exhibiting significant ghosting"; DESIGN_PRINCIPLES.md, principle 3).
   */
  function layMarks(opts, domain, G, fbo, w, h, linear) {
    if (domain.kind !== 'H' || !(G.chartId === 1 || G.chartId === BAND_ID) || opts.marks === false || !chainGL || typeof chainGL.renderToFbo !== 'function') return false;
    if (![opts.cones, opts.lines, opts.segs, opts.ideal, opts.funnels].some((list) => list && list.length)) return false;
    return !!chainGL.renderToFbo(fbo, w, h, {
      ...opts, clear: false, drawGround: false, srgb: linear, drawCones: true, marksOff: opts.marks === false, noFunnelFill: true,
      frames: opts.frames || (opts.commas && opts.commas.frames) || null,
      collar: [], byF: null, scene: opts.scene || null, model: opts.model || null, view: opts.view || opts.model?.st?.view || null,
      rims: null, commas: null, weave: null, selC: null, selK: null, mark: null,
    });
  }

  function render(opts) {
    const fail = (reason) => ({ rendered: false, reason });
    if (!ready || lost) return fail('not-ready');
    if (!flag('domain.gl')) return fail('flag-off');
    if (!opts || !opts.W || !opts.H) return fail('invalid-size');

    if (opts.kind === 'S') {
      if (!opts.sphereCanonScene || !chainGL || typeof chainGL.renderSphere !== 'function') {
        return fail('sphere-unavailable');
      }
      const okS = chainGL.renderSphere(opts);
      if (!okS) return fail('sphere-failed');
      const bi = chainGL.blurInfo ? chainGL.blurInfo() : {};
      return {
        rendered: true,
        kind: 'S',
        delegated: 'sphere-gl',
        cacheHit: true,
        blurActive: !!bi.blurActive,
        blurPasses: bi.blurPasses || 0,
        passes: bi.passes ?? bi.blurPasses ?? 0,
        blurTaps: bi.blurTaps || 0,
        effectiveTaps: bi.effectiveTaps || bi.blurTaps || 0,
        blurSteps: bi.blurSteps > 0 ? bi.blurSteps : (bi.blurActive ? 1 : 0),
        blurJitter: !!bi.blurJitter,
        jitter: !!(bi.jitter ?? bi.blurJitter),
        drewCones: true,
        drewLines: true,
        drewSegs: true,
        drewIdeal: false,
        drewOverlay: true,
        drsScale: bi.drsScale || 1,
        pxPerCss: bi.pxPerCss || (opts.dpr || 1),
        sphereFaceSize: bi.sphereFaceSize || 0,
        ppt: Number.isFinite(bi.ppt) && bi.ppt > 0 ? bi.ppt : 1.0,
      };
    }

    const domain = resolveDomain(opts);
    if (!canRenderDomainGL(opts, { gl, chainGL, domain })) return fail('cannot-render');

    const picToDom = resolvePicToDom(opts, domain);
    if (!picToDom) return fail('no-pic-to-dom');

    const { W, H } = opts;
    const dpr = opts.dpr || 1;
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    const G = chartGeomAt(opts.chart || 'disc', W, H, opts.uhpAngle || 0, opts.cx, opts.cy, opts.Rpx, opts.zoom || 1, opts.deep || null);
    const scaleE = opts.scaleE || 1;
    const subE = domain.kind === 'E'
      ? (opts.euclidSubtype || (opts.model ? euclidSubtype(opts.model) : null) || 'wallpaper')
      : null;
    const Ge = domain.kind === 'E'
      ? euclidChartGeom(opts.chart || 'plane', W, H, {
          subtype: subE || 'wallpaper',
          zoom: opts.zoom || 1,
          scaleE,
          cellScale: opts.cellScale || 1,
          riemannView: opts.riemannView,
          fitW: opts.fitW || W,
        })
      : null;
    if (Ge) {
      if (opts.cx !== undefined) Ge.cx = opts.cx;
      if (opts.cy !== undefined) Ge.cy = opts.cy;
      if (opts.Rpx !== undefined) Ge.Rpx = opts.Rpx;
    }

    const motion = opts.motion || null;
    // (the projective chart and Riemann's sphere: the plane's step carried through the chart, and the sphere's turn,
    // e-chart-motion.js. Until Mon 14 Dec 2026 the plane chart alone had a shutter here: n-1214-204840)
    const echart = domain.kind === 'E' && isDiscChart(Ge.chartId)
      ? {
          id: Ge.chartId, cx: Ge.cx, cy: Ge.cy, Rpx: Ge.Rpx, scaleE,
          param: Ge.chartId === 1 ? Ge.projR : Ge.stereoR,
          riemannView: Ge.riemannView || defaultRiemannView(subE || 'wallpaper'),
        }
      : null;
    let travel = 0;
    let useBlur = false;
    if (motion && motion.open > 0 && (!motion.gate || motion.gate <= 0) && chainGL && typeof chainGL.applyBlurToFbo === 'function') {
      const zoomT = Number.isFinite(motion.zoomTravelPx) && motion.zoomTravelPx > 0 ? motion.zoomTravelPx : 0;
      if (domain.kind === 'E') {
        const t0 = Ge.chartId === 0 ? eMaxTravelPx(motion.X, motion.open, W, H, Ge.cx, Ge.cy, scaleE)
          : echart ? chartTravelPx(echart.id, motion.X, motion.omega, motion.open, { W, H, cx: echart.cx, cy: echart.cy, Rpx: echart.Rpx, param: echart.param, R: echart.riemannView })
            : -1;
        if (t0 >= 0) {
          travel = zoomT > 0 ? Math.hypot(t0, zoomT) : t0;
          useBlur = travel >= 0.75;
        }
      } else if (G.deep) {
        const sD = G.deep.mode === 2 ? Math.max(1, G.deep.scalePx) : Math.max(1, G.deep.vRefPx);
        const t0 = psuMaxTravel(motion.X, motion.open) * sD;
        travel = zoomT > 0 ? Math.hypot(t0, zoomT) : t0;
        useBlur = false; // sharp cancellation-free frame when deep-zoomed (blur shader follows in chain-gl)
      } else {
        const rawT = psuMaxTravel(motion.X, motion.open) * (G.chartId === 1 ? G.S : G.Rpx);
        const t0 = G.chartId === BAND_ID ? bandMaxTravelPx(G, W, H, motion.X, motion.open) : G.chartId === 1 ? Math.max(rawT, uhpMaxTravelPx(G, W, H, motion.X, motion.open)) : rawT;
        travel = zoomT > 0 ? Math.hypot(t0, zoomT) : t0;
        useBlur = travel >= 0.75;
      }
    }
    const blurRamp = useBlur ? blurOnsetRamp(travel) : 0;
    if (blurRamp <= 0.02) useBlur = false;
    // (the blur coming on shortens the whole exposure: the open time, the frame's step and its zoom alike)
    const blurMotion = useBlur ? rampedMotion(motion, blurRamp) : motion;
    const effTravel = travel * blurRamp;

    const bakeSize = resolvedBakeSize(opts);
    const baked = getOrBakeEntry(opts, domain, bakeSize);
    if (!baked) return fail('bake-failed');
    const { entry, cacheHit } = baked;

    let targetFbo = null;
    let targetW = wPx;
    let targetH = hPx;
    let dstLinear = 0;
    let sharpSlot = null;
    let drsScale = 1;

    if (useBlur) {
      if (typeof chainGL.getBlurTarget === 'function') {
        sharpSlot = chainGL.getBlurTarget(wPx, hPx, opts.drsTier || 0, dpr, travel);
      }
      if (!sharpSlot) {
        sharpSlot = ensureFallbackBlurSlot(wPx, hPx);
      }
      targetFbo = sharpSlot.sharpFbo;
      targetW = sharpSlot.w;
      targetH = sharpSlot.h;
      dstLinear = sharpSlot.sharpSrgb ? 1 : 0;
      drsScale = targetW / wPx;
    } else if (gl.canvas && (gl.canvas.width !== wPx || gl.canvas.height !== hPx)) {
      gl.canvas.width = wPx;
      gl.canvas.height = hPx;
    }

    const fboDpr = dpr * (targetW / wPx);
    const invPxScaleX = W / targetW;
    const invPxScaleY = H / targetH;
    const groundSrgb = safeHexRgb(opts.ground, opts.dark ? [0.035, 0.055, 0.062] : [0.953, 0.980, 0.973]);
    const groundLin = rgbToLin(groundSrgb);

    let blurActive = false;
    let blurPasses = 0;
    let blurTaps = 0;
    let effectiveTaps = 0;
    let blurSteps = 0;
    let blurJitter = false;
    let marksLaid = false;
    if (chainGL && typeof chainGL.beginGpuFrame === 'function') {
      chainGL.beginGpuFrame(Boolean(motion && motion.open > 0));
    }
    try {
      beginDomainDrawState(targetFbo, targetW, targetH, true, entry.tex);
      gl.bindVertexArray(emptyVao);

      const permD = picToDom.colorPerm || [0, 1, 2];
      if (domain.kind === 'E') {
        const Vi = picToDom.Vi;
        if (!Vi) {
          gl.bindVertexArray(null);
          gl.bindTexture(gl.TEXTURE_2D, null);
          return fail('missing-vi');
        }
        submitDomainEPass(domain, entry, {
          cx: Ge.cx, cy: Ge.cy, scaleE, chartId: Ge.chartId, projR: Ge.projR, stereoR: Ge.stereoR,
          Rpx: Ge.Rpx, fboDpr, riemannView: Ge.riemannView, W, H, invPxScaleX, invPxScaleY,
          Vi, dstLinear, groundLin, groundSrgb, colorSym: domain.colorSym, permD, dark: opts.dark,
        });
        if (!targetFbo) psoWarmedE = true;
      } else {
        const M = picToDom.M;
        if (!M) {
          gl.bindVertexArray(null);
          gl.bindTexture(gl.TEXTURE_2D, null);
          return fail('missing-M');
        }
        toColMajor3(M, mat3Buf);
        submitDomainHPass(domain, entry, {
          chartId: G.chartId, zoom: G.zoom, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA,
          cx: G.cx, cy: G.cy, Rpx: G.Rpx, deep: G.deep || null, fboDpr, W, H, invPxScaleX, invPxScaleY, dstLinear,
          opaqueRim: (useBlur && !G.deep && G.chartId !== 1 && G.chartId !== BAND_ID) ? 1.0 : 0.0,
          groundLin, groundSrgb, colorSym: domain.colorSym, permD,
          inkBasisD: domain.colorSym ? domain.colorSym.basis : null, dark: opts.dark,
          mirrorInk: (G.chartId === 1 || G.chartId === BAND_ID) && opts.marks !== false ? parseCssColor(opts.mirrorInk || null, mirrorInk4(!!opts.dark)) : null,
          // (a tint goes with the disc alone: Klein's chart is twice as large in the middle, so that there the atlas's
          // bands are the wider ones, and nothing laid over them would hide them)
          bandLaw: entry.fields && !(entry.tinted && G.chartId === 2) ? bandLaw({ chartId: G.chartId, Rpx: G.Rpx, zoom: G.zoom, dpr, bakeSize, bakeZoom: entry.bakeZoom, atlasRpx: entry.atlasRpx, domain }) : null,
        });
        if (!targetFbo) psoWarmedH = true;
      }

    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    marksLaid = layMarks(opts, domain, G, targetFbo, targetW, targetH, dstLinear > 0);

    if (useBlur && sharpSlot) {
      const bRes = chainGL.applyBlurToFbo(sharpSlot.sharpTex, null, wPx, hPx, {
        W, H, dpr,
        kind: domain.kind,
        chart: G.chart,
        uhpAngle: G.uhpAngle,
        cx: G.cx,
        cy: G.cy,
        Rpx: G.Rpx,
        scaleE,
        zoom: G.zoom,
        motion: blurMotion,
        echart,
        srcFlipY: 0,
        srcLinear: sharpSlot.sharpSrgb ? 1 : 0,
        srcW: sharpSlot.w,
        srcH: sharpSlot.h,
        dstLinear: 0,
        tmpFbo: sharpSlot.tmpFbo,
        tmpTex: sharpSlot.tmpTex,
        tmpW: sharpSlot.w,
        tmpH: sharpSlot.h,
        tmpLinear: sharpSlot.tmpSrgb ? 1 : 0,
        travelPx: effTravel,
        activate: true,
        drsScale,
        pxPerCss: fboDpr,
        drewCones: true,
        drewLines: true,
        drewSegs: true,
        drewIdeal: domain.kind === 'H',
        drewOverlay: true,
      });
      if (bRes && bRes.blurred) {
        blurActive = true;
        blurPasses = bRes.passes || 0;
        blurTaps = bRes.taps || 0;
        effectiveTaps = bRes.effectiveTaps || bRes.effective || blurTaps;
        blurSteps = bRes.steps > 0 ? bRes.steps : 1;
        blurJitter = !!bRes.jitter;
      } else {
        // Fallback: blit sharpSlot to screen if blur unexpectedly skipped
        if (gl.canvas && (gl.canvas.width !== wPx || gl.canvas.height !== hPx)) {
          gl.canvas.width = wPx;
          gl.canvas.height = hPx;
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sharpSlot.sharpFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.viewport(0, 0, wPx, hPx);
        gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        if (chainGL && typeof chainGL.setVisible === 'function') chainGL.setVisible(true);
        if (chainGL && typeof chainGL.markDefaultFboDrawn === 'function') chainGL.markDefaultFboDrawn();
        if (chainGL && typeof chainGL.noteSharpFrame === 'function') chainGL.noteSharpFrame();
      }
    } else {
      // (a frame with no shutter: the next moving frame's soft end has no way before it to reach back over)
      if (chainGL && typeof chainGL.setVisible === 'function') chainGL.setVisible(true);
      if (chainGL && typeof chainGL.markDefaultFboDrawn === 'function') chainGL.markDefaultFboDrawn();
      if (chainGL && typeof chainGL.noteSharpFrame === 'function') chainGL.noteSharpFrame();
    }
    } finally {
      if (chainGL && typeof chainGL.endGpuFrame === 'function') chainGL.endGpuFrame();
    }

    const marksBaked = opts.marks !== false && (marksLaid || !(domain.kind === 'H' && (G.chartId === 1 || G.chartId === BAND_ID)));
    const atlasPptRaw = domain.kind === 'H'
      ? (G.chartId === 1 ? 0 : (0.5 * entry.size * (entry.bakeZoom || 1)) / Math.max(1, (G.chartId === BAND_ID ? 2 * G.S : G.Rpx) * dpr))
      : (Ge && Ge.chartId === 0 ? ((entry.bakeScaleE || 0) / Math.max(1, scaleE * dpr)) : 0);
    const atlasPpt = Number.isFinite(atlasPptRaw) ? +atlasPptRaw.toFixed(3) : 0;
    const ppt = atlasPpt > 0 ? +(1 / atlasPpt).toFixed(3) : +(1 / Math.max(0.25, drsScale)).toFixed(3);
    return {
      rendered: true,
      kind: domain.kind,
      chart: domain.kind === 'H' ? G.chart : Ge.chart,
      cacheHit,
      bakeSize: entry.size,
      atlasPpt,
      ppt,
      blurActive,
      blurPasses,
      passes: blurPasses,
      blurTaps,
      effectiveTaps,
      blurSteps,
      blurJitter,
      jitter: blurJitter,
      drewCones: marksBaked,
      drewLines: marksBaked,
      drewSegs: marksBaked,
      drewIdeal: domain.kind === 'H' && marksBaked,
      drewOverlay: marksBaked,
      drsScale,
      pxPerCss: fboDpr,
    };
  }

  const WARM_GLIN = [0.05, 0.07, 0.07];
  const WARM_GSRGB = [0.1, 0.14, 0.13];
  const WARM_PERM = [0, 1, 2];
  const WARM_VI = [1, 0, 0, 0, 1, 0];
  const WARM_I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  function warmScreenPso(domain, entry, emptyVao) {
    if (!domain || !entry || !entry.tex || !emptyVao) return;
    const isH = domain.kind === 'H';
    if (isH ? psoWarmedH : domain.kind === 'E' ? psoWarmedE : true) return;
    if (isH) psoWarmedH = true; else psoWarmedE = true;
    const cw = Math.max(2, gl.canvas ? gl.canvas.width : 2);
    const ch = Math.max(2, gl.canvas ? gl.canvas.height : 2);
    const submitWarm = (fbo, w, h, dstLinear) => {
      beginDomainDrawState(fbo, w, h, false, entry.tex);
      gl.bindVertexArray(emptyVao);
      if (isH) {
        mat3Buf.set(WARM_I3);
        submitDomainHPass(domain, entry, {
          chartId: 0, y0: 2, S: 1, cosA: 1, sinA: 0, cx: 1, cy: 1, Rpx: 1, fboDpr: 1,
          W: 2, H: 2, invPxScaleX: 1, invPxScaleY: 1, dstLinear, opaqueRim: 0.0,
          groundLin: WARM_GLIN, groundSrgb: WARM_GSRGB, colorSym: false, permD: WARM_PERM,
          inkBasisD: null, dark: false,
        });
      } else {
        submitDomainEPass(domain, entry, {
          cx: 1, cy: 1, scaleE: 1, chartId: 0, projR: 0, stereoR: 0, Rpx: 1, fboDpr: 1,
          riemannView: WARM_I3, W: 2, H: 2, invPxScaleX: 1, invPxScaleY: 1, Vi: WARM_VI,
          dstLinear, groundLin: WARM_GLIN, groundSrgb: WARM_GSRGB, colorSym: false,
          permD: WARM_PERM, dark: false,
        });
      }
      gl.disable(gl.SCISSOR_TEST);
    };
    if (!(chainGL && typeof chainGL.isActive === 'function' && chainGL.isActive())) {
      submitWarm(null, cw, ch, 0.0);
    }
    // Warm the SRGB8_ALPHA8 offscreen blur target format too so first motion never pays a Metal PSO compile.
    const blurTarget = chainGL && typeof chainGL.getBlurTarget === 'function' ? chainGL.getBlurTarget(cw, ch, 0) : null;
    if (blurTarget && blurTarget.sharpFbo && blurTarget.sharpSrgb) {
      submitWarm(blurTarget.sharpFbo, blurTarget.w || cw, blurTarget.h || ch, 1.0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function warm(opts) {
    if (!ready || lost || !flag('domain.gl') || !opts) return false;
    const domain = resolveDomain(opts);
    if (!canRenderDomainGL(opts, { gl, chainGL, domain })) return false;
    const bakeSize = resolvedBakeSize(opts);
    const baked = getOrBakeEntry(opts, domain, bakeSize);
    if (!baked || !baked.entry) return false;
    const emptyVao = chainGL && typeof chainGL.getEmptyVao === 'function' ? chainGL.getEmptyVao() : null;
    warmScreenPso(domain, baked.entry, emptyVao);
    return true;
  }

  return {
    isReady: () => ready && !lost,
    canRender,
    isCrisp,
    isCoarse,
    warm,
    render,
    cacheStats: () => cache.stats(),
    getMetrics: () => ({ totalCompiles, totalFboAllocs, wallUploads }),
    destroy() {
      disposed = true;
      ready = false;
      if (compileJob) { compileJob.cancel(); compileJob = null; }
      cache.clear();
      domainMemo.clear();
      try {
        if (progH && progH.prog) gl.deleteProgram(progH.prog);
        if (progE && progE.prog) gl.deleteProgram(progE.prog);
        if (wallUbo) gl.deleteBuffer(wallUbo);
        if (fieldFbo) gl.deleteFramebuffer(fieldFbo);
        if (fallbackSlot) {
          if (fallbackSlot.sharpTex) gl.deleteTexture(fallbackSlot.sharpTex);
          if (fallbackSlot.tmpTex) gl.deleteTexture(fallbackSlot.tmpTex);
          if (fallbackSlot.sharpFbo) gl.deleteFramebuffer(fallbackSlot.sharpFbo);
          if (fallbackSlot.tmpFbo) gl.deleteFramebuffer(fallbackSlot.tmpFbo);
        }
      } catch {
        // ignore
      }
    },
  };
}
