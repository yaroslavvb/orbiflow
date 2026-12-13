// domain-gl.js — GPU Dirichlet fundamental-domain folding + mipmapped/anisotropic fundamental-domain atlas
// renderer for Hyperbolic (Poincaré disc, UHP, Klein) and Euclidean (wallpapers + 2222) orbifolds, with
// exact analytic 2x2 Jacobian textureGrad sampling and 2-pass Lie-group motion blur via chainGL.

import { WALL_UBO_GLSL } from './fluid-shaders-common.js';
import { defineFlag, flag } from './flags.js';
import { I3, det } from './hyp.js';
import { geometry } from './tree.js';
import { featuresOf } from './model.js';
import { chartGeom } from './chart.js';
import { euclidChartGeom, euclidSubtype, defaultRiemannView } from './euclid-chart.js';
import { scene } from './pattern.js';
import { framesOf } from './commas.js';
import { MAX_FLUID_WALLS, buildFluidDomain, domainShapeKey, picToDomMatrix } from './fluid-domain.js';
import { psuMaxTravel, eMaxTravelPx } from './vendor/motion/motion-60hz.js';
import { blurOnsetRamp, mixRgb, rampedMotion, uhpMaxTravelPx } from './chain-gl-geom.js';
import { rgbToLin, safeHexRgb, toColMajor3 } from './gl-math.js';
import {
  GLSL_HEAD, QUAD_VS, SRGB_GLSL,
  compileProgramWithUniforms, createGlBuffer, createTex2D, probeFormat,
} from './gl-utils.js';
import { cornerSlots, hexOfRgb } from './color-sym.js';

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
  const maxD = (chartId === 2 ? 4.6 : chartId === 1 ? 15.0 : 8.6) + rDom;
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
defineFlag('domain.gl.bands', true, { desc: 'Voronoi\'s bands from a field of distances: in the half-plane\'s moving picture, and on the disc and Klein\'s chart as a zoom comes to where the other painter takes over' });
defineFlag('domain.gl.bakeSize', 2048, { type: 'number', min: 256, max: 2048, desc: 'Canonical fundamental-domain atlas resolution (px)' });

export const DOMAIN_H_VS = QUAD_VS;
export const DOMAIN_E_VS = QUAD_VS;

const CONVERT_BAKE_SRGB_GLSL = `if (uBakeLinear > 0.5 && uDstLinear < 0.5) {
    c.rgb = linToSrgb(c.rgb);
  } else if (uBakeLinear < 0.5 && uDstLinear > 0.5) {
    c.rgb = srgbToLin(c.rgb);
  }`;

export const DOMAIN_H_FS = `${GLSL_HEAD}` + WALL_UBO_GLSL + `
uniform sampler2D uBakeTex;
uniform int uChart;        // 0: Disc, 1: UHP, 2: Klein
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
uniform vec4 uBandLaw;     // bandLaw: how far the widths have gone from the atlas's to the other painter's, 0 to 1; how much of the field is seen; how many times 11 px the widest is; and the atlas's disc, its middle to its rim, CSS px
out vec4 o;
` + SRGB_GLSL + `
// A band's width and what its border adds, as the other painter has them (chain-gl-shaders.js, RIBBON_WIDTH_GLSL, and
// the passes of chain-gl-layers.js, drawRibbonsLayer, for a \`fine\` strand).
vec2 bandWide(float w0, float most) {
  float w = min(w0, most);
  return vec2(w, max(0.34 * max(0.5, w), min(1.1, 0.55 * w0)));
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
  float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (uOpaqueRim > 0.5 && uChart != 1) {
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

  vec4 c = textureGrad(uBakeTex, uv, ddx, ddy);
  if (uBands > 0) {
    // (where many copies lie in a pixel the atlas has the mean of them, which no distance can tell: in the half-plane,
    // whose atlas has the bands at their whole width, from where the thinnest is under a pixel; on the disc, whose
    // atlas has them too thin out there, in the last pixels before the rim; on Klein's chart, where the copies are flat
    // against the rim and still long, nearer to it)
    float k = max(1e-3, uChart == 1 ? uUhp.x - pos.y : uRpx / (uChart == 2 ? qPic.z * qPic.z : 1.0 + qPic.z));
    float seen = uChart == 1 ? smoothstep(0.5, 0.75, 2.0 * uBandLeast * k) : uChart == 2 ? smoothstep(0.8, 1.6, k) : smoothstep(1.5, 3.0, k);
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
  o = (uOpaqueRim > 0.5 && uChart != 1) ? vec4(c.rgb, 1.0) : vec4(c.rgb * rimCov, rimCov);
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
` + SRGB_GLSL + `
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
      float denom = max(1e-4, 1.0 + q.z);
      float invD = 1.0 / denom;
      wp = uEuclidParam.x * q.xy * invD;
      vec3 dqDux = uRiemannT * vec3(1.0, 0.0, -u.x / pz);
      vec3 dqDuy = uRiemannT * vec3(0.0, 1.0, -u.y / pz);
      vec2 qxyD = q.xy * invD;
      float jScale = uEuclidParam.x * invD * invR;
      dwpDx = jScale * (dqDux.xy - qxyD * dqDux.z);
      dwpDy = jScale * (dqDuy.xy - qxyD * dqDuy.z);
      if (denom < 0.025) edgeFade = smoothstep(0.002, 0.025, denom);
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

function resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1) {
  const G = chartGeom(chart || 'disc', W, H, uhpAngle || 0, zoom || 1);
  if (cx !== undefined) G.cx = cx;
  if (cy !== undefined) G.cy = cy;
  if (Rpx !== undefined) G.Rpx = Rpx;
  return G;
}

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
    buf[stride2 + o + 3] = 0.0;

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

function patternFingerprint(opts) {
  if (!opts) return '';
  const parts = [];
  if (opts.printKind) parts.push('p:' + opts.printKind);
  if (opts.woven) parts.push('w:1');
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
      cs += `${strands.length}:${s0 ? s0.length : 0}:${s0 && s0.look ? s0.look : 'm'}:${s0 && s0.h ? Number(s0.h).toFixed(3) : ''}:${s0 && s0.i0 !== undefined ? s0.i0 : ''}:${c.flipColor || ''};`;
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
  const theme = `${opts.dark ? 1 : 0}|${opts.ground || ''}|${opts.edge || ''}|${opts.ink || ''}|${opts.mirrorInk || ''}|${opts.marks === false ? 0 : 1}`;
  const pat = patternFingerprint(opts);
  const canonTag = opts.canonicalKey ? '|' + opts.canonicalKey : '';
  const rTag = ((opts.kind || 'H') === 'H' && opts && Number.isFinite(opts.Rpx) && opts.Rpx > 0)
    ? '|r=' + resolveHypTargetRpx(opts, domain)
    : opts && opts.kind === 'E' ? '|s=' + resolveEuclidTargetScale(opts) : '';
  return `${domKey}|${opts.kind || 'H'}|sz=${bakeSize}|z=${Number(bakeZoom).toFixed(3)}|${theme}|c=${colors}|o=${orders}|m=${markSet}|mu=${markUnits}${litTag}|${pat}${canonTag}${rTag}`;
}

/**
 * Pure reference implementation of Hyperbolic chart unprojection + Dirichlet fold + exact analytic 2x2 Jacobian
 * (d(uv)/d(gl_FragCoord.x), d(uv)/d(gl_FragCoord.y)) matching DOMAIN_H_FS.
 */
export function computeHypSampleAndJacobian(
  pos,
  chartParams,
  picToDomMat,
  domain,
  bakeSize = 1024,
  bakeZoom = 1.0,
  invPxScale = [1, 1],
  maxSteps = DOMAIN_MAX_FOLD_STEPS,
) {
  const chartId = chartParams.chartId !== undefined
    ? chartParams.chartId
    : (chartParams.chart === 'uhp' ? 1 : chartParams.chart === 'klein' ? 2 : 0);
  const cx = chartParams.cx;
  const cy = chartParams.cy;
  const Rpx = chartParams.Rpx;

  let qPic, dqDx, dqDy;
  let insideRim = true;
  if (chartId === 1) {
    const y0 = chartParams.y0;
    const S = Math.max(1e-4, chartParams.S);
    const invS = 1 / S;
    const cosA = chartParams.cosA !== undefined ? chartParams.cosA : Math.cos(chartParams.uhpAngle || 0);
    const sinA = chartParams.sinA !== undefined ? chartParams.sinA : Math.sin(chartParams.uhpAngle || 0);
    if (pos[1] >= y0) insideRim = false;
    const u = (pos[0] - cx) * invS;
    const v = Math.max(1e-4, (y0 - pos[1]) * invS);
    const invV = 1 / v;
    const invV2 = invV * invV;
    const u2 = u * u;
    const v2 = v * v;
    const r2 = u2 + v2;
    const rx = u * invV;
    const ry = 0.5 * (r2 - 1) * invV;
    const pz = 0.5 * (r2 + 1) * invV;
    const drxDu = invV, dryDu = u * invV, dpzDu = dryDu;
    const drxDv = -u * invV2, dryDv = 0.5 * (v2 - u2 + 1) * invV2, dpzDv = 0.5 * (v2 - u2 - 1) * invV2;
    qPic = [cosA * rx + sinA * ry, -sinA * rx + cosA * ry, pz];
    const dqDu = [cosA * drxDu + sinA * dryDu, -sinA * drxDu + cosA * dryDu, dpzDu];
    const dqDv = [cosA * drxDv + sinA * dryDv, -sinA * drxDv + cosA * dryDv, dpzDv];
    dqDx = [dqDu[0] * invS, dqDu[1] * invS, dqDu[2] * invS];
    dqDy = [-dqDv[0] * invS, -dqDv[1] * invS, -dqDv[2] * invS];
  } else if (chartId === 2) {
    const invR = 1 / Math.max(1e-4, Rpx);
    let kx = (pos[0] - cx) * invR;
    let ky = -(pos[1] - cy) * invR;
    let r2 = kx * kx + ky * ky;
    if (r2 >= 1) insideRim = false;
    if (r2 >= 0.9992) {
      const sc = Math.sqrt(0.9992 / r2);
      kx *= sc; ky *= sc; r2 = 0.9992;
    }
    const pz = 1 / Math.sqrt(Math.max(1e-5, 1 - r2));
    const pz3 = pz * pz * pz;
    qPic = [kx * pz, ky * pz, pz];
    dqDx = [pz3 * invR * (1 - ky * ky), pz3 * invR * (kx * ky), pz3 * invR * kx];
    dqDy = [-pz3 * invR * (kx * ky), -pz3 * invR * (1 - kx * kx), -pz3 * invR * ky];
  } else {
    const invR = 1 / Math.max(1e-4, Rpx);
    let zx = (pos[0] - cx) * invR;
    let zy = -(pos[1] - cy) * invR;
    let r2 = zx * zx + zy * zy;
    if (r2 >= 1) insideRim = false;
    if (r2 >= 0.9992) {
      const sc = Math.sqrt(0.9992 / r2);
      zx *= sc; zy *= sc; r2 = 0.9992;
    }
    const s = 1 / Math.max(1e-5, 1 - r2);
    qPic = [2 * zx * s, 2 * zy * s, (1 + r2) * s];
    const f = 2 * s * s * invR;
    dqDx = [f * (1 + zx * zx - zy * zy), f * (2 * zx * zy), f * (2 * zx)];
    dqDy = [-f * (2 * zx * zy), -f * (1 - zx * zx + zy * zy), -f * (2 * zy)];
  }

  const M = picToDomMat;
  let qx = M[0] * qPic[0] + M[1] * qPic[1] + M[2] * qPic[2];
  let qy = M[3] * qPic[0] + M[4] * qPic[1] + M[5] * qPic[2];
  let qz = Math.hypot(1, qx, qy);

  let vx0 = M[0] * dqDx[0] + M[1] * dqDx[1] + M[2] * dqDx[2];
  let vx1 = M[3] * dqDx[0] + M[4] * dqDx[1] + M[5] * dqDx[2];
  let vx2 = M[6] * dqDx[0] + M[7] * dqDx[1] + M[8] * dqDx[2];

  let vy0 = M[0] * dqDy[0] + M[1] * dqDy[1] + M[2] * dqDy[2];
  let vy1 = M[3] * dqDy[0] + M[4] * dqDy[1] + M[5] * dqDy[2];
  let vy2 = M[6] * dqDy[0] + M[7] * dqDy[1] + M[8] * dqDy[2];

  let parity = det(M) < 0 ? -1 : 1;
  const walls = (domain && domain.walls) || [];
  let minWz = Infinity;
  for (let i = 0; i < walls.length; i++) {
    if (walls[i].w[2] < minWz) minWz = walls[i].w[2];
  }
  const inradiusCosh = walls.length === 0
    ? 1e9
    : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);

  let steps = 0;
  for (let s = 0; s < maxSteps; s++) {
    if (qz <= inradiusCosh) break;
    let bestZn = qz * (1 - 1e-5);
    let best = -1;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i].w;
      const zn = qz * w[2] - qx * w[0] - qy * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        best = i;
      }
    }
    if (best < 0) break;
    const gi = walls[best].gInv;
    const nqx = gi[0] * qx + gi[1] * qy + gi[2] * qz;
    const nqy = gi[3] * qx + gi[4] * qy + gi[5] * qz;
    qx = nqx;
    qy = nqy;
    qz = Math.hypot(1, qx, qy);

    const nvx0 = gi[0] * vx0 + gi[1] * vx1 + gi[2] * vx2;
    const nvx1 = gi[3] * vx0 + gi[4] * vx1 + gi[5] * vx2;
    const nvx2 = gi[6] * vx0 + gi[7] * vx1 + gi[8] * vx2;
    vx0 = nvx0; vx1 = nvx1; vx2 = nvx2;

    const nvy0 = gi[0] * vy0 + gi[1] * vy1 + gi[2] * vy2;
    const nvy1 = gi[3] * vy0 + gi[4] * vy1 + gi[5] * vy2;
    const nvy2 = gi[6] * vy0 + gi[7] * vy1 + gi[8] * vy2;
    vy0 = nvy0; vy1 = nvy1; vy2 = nvy2;

    if (walls[best].flip) parity = -parity;
    steps++;
  }

  const pxDot = vx0 * qx + vx1 * qy - vx2 * qz;
  vx0 += pxDot * qx; vx1 += pxDot * qy; vx2 += pxDot * qz;
  const pyDot = vy0 * qx + vy1 * qy - vy2 * qz;
  vy0 += pyDot * qx; vy1 += pyDot * qy; vy2 += pyDot * qz;

  const inv1pz = 1 / (1 + qz);
  const zxIn = qx * inv1pz;
  const zyIn = qy * inv1pz;
  const dzDx = [(vx0 - zxIn * vx2) * inv1pz, (vx1 - zyIn * vx2) * inv1pz];
  const dzDy = [(vy0 - zxIn * vy2) * inv1pz, (vy1 - zyIn * vy2) * inv1pz];

  const halfScale = 0.5 * bakeZoom;
  const eps = 0.5 / Math.max(2, bakeSize);
  const u = Math.max(eps, Math.min(1 - eps, 0.5 + halfScale * zxIn));
  const v = Math.max(eps, Math.min(1 - eps, 0.5 + halfScale * zyIn));
  const ddx = [halfScale * dzDx[0] * invPxScale[0], halfScale * dzDx[1] * invPxScale[0]];
  const ddy = [halfScale * dzDy[0] * (-invPxScale[1]), halfScale * dzDy[1] * (-invPxScale[1])];

  return {
    uv: [u, v],
    ddx,
    ddy,
    duvDposX: [halfScale * dzDx[0], halfScale * dzDx[1]],
    duvDposY: [halfScale * dzDy[0], halfScale * dzDy[1]],
    zIn: [zxIn, zyIn],
    qIn: [qx, qy, qz],
    steps,
    parity,
    insideRim,
  };
}

/**
 * Pure reference implementation of Euclidean lattice fold + exact analytic 2x2 Jacobian
 * matching DOMAIN_E_FS.
 */
export function computeEuclidSampleAndJacobian(
  pos,
  chartParams,
  viMat,
  domain,
  bakeSize = 1024,
  bakeScaleE = 256,
  invPxScale = [1, 1],
) {
  const cx = chartParams.cx;
  const cy = chartParams.cy;
  const invS = 1 / Math.max(1e-5, chartParams.scaleE);
  const wpx = (pos[0] - cx) * invS;
  const wpy = -(pos[1] - cy) * invS;
  const wx = viMat[0] * wpx + viMat[1] * wpy + viMat[2];
  const wy = viMat[3] * wpx + viMat[4] * wpy + viMat[5];

  const inv = domain.inv;
  const e1 = domain.e1;
  const e2 = domain.e2;
  const lu = inv[0] * wx + inv[1] * wy;
  const lv = inv[2] * wx + inv[3] * wy;
  const lfu = lu - Math.floor(lu + 0.5);
  const lfv = lv - Math.floor(lv + 0.5);
  const wfx = lfu * e1[0] + lfv * e2[0];
  const wfy = lfu * e1[1] + lfv * e2[1];

  const ratio = bakeScaleE / bakeSize;
  const eps = 0.5 / Math.max(2, bakeSize);
  const u = Math.max(eps, Math.min(1 - eps, 0.5 + ratio * wfx));
  const v = Math.max(eps, Math.min(1 - eps, 0.5 + ratio * wfy));
  const k = ratio * invS;
  const ddx = [k * viMat[0] * invPxScale[0], k * viMat[3] * invPxScale[0]];
  const ddy = [k * viMat[1] * invPxScale[1], k * viMat[4] * invPxScale[1]];
  return {
    uv: [u, v],
    ddx,
    ddy,
    wFolded: [wfx, wfy],
    latFolded: [lfu, lfv],
  };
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

  if (opts.weave && opts.weave.length && !opts.canonicalOpts) {
    return false;
  }

  if (chainGL && typeof chainGL.renderToFbo !== 'function') return false;

  const dom = domain || opts.domain || (opts.model ? buildFluidDomain(opts.model) : null);
  if (!dom || dom.kind !== opts.kind) return false;

  if (opts.kind === 'H') {
    if (!Array.isArray(dom.walls) || dom.walls.length === 0 || dom.walls.length > MAX_FLUID_WALLS) return false;
    if (!opts.picToDom && !opts.model) return false;
    if (!opts.canonicalOpts && !opts.getCanonicalOpts && !opts.model) return false;
    return true;
  }

  if (opts.kind === 'E') {
    if (dom.frieze || dom.rosette) return false;
    const ec = opts.chart || 'plane';
    if (ec !== 'plane' && ec !== 'proj' && ec !== 'riemann' && ec !== 'disc') return false;
    if (!Array.isArray(dom.e1) || !Array.isArray(dom.e2) || !Array.isArray(dom.inv)) return false;
    if (!opts.picToDom && !opts.model) return false;
    if (!opts.canonicalOpts && !opts.getCanonicalOpts && !opts.model) return false;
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
      colors: opts.colors || feats.map((x) => x.color),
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
      commas,
      weave: null,
      woven: false,
      selC: new Set(),
      selK: new Set(),
      litBands: litBandsOf(opts),
      cones: opts.marks === false ? [] : raw.cones,
      lines: opts.marks === false ? [] : raw.lines,
      segs: opts.marks === false ? [] : raw.segs,
      glides: opts.marks === false ? [] : raw.glides,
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
      if (x) funnelsOut.push({ c: l.c, n: l.n, f: x.i });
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
  const conesShown = !marksOff ? conesOut : (lit && lit.size ? conesOut.filter((c) => lit.has(c.f)) : []);
  const linesShown = !marksOff ? (raw.lines || []) : [];
  const segsShown = !marksOff ? (raw.segs || []) : [];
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
  if (chartId === 1) return [1, 1, most, atlasRpx];
  const s = atlasStretch(Rpx, dpr, bakeSize, bakeZoom, domain), one = s / zoom, from = one < 1 ? Math.max(2 / 3, one) : 2 / 3;
  if (!(s > from) || from > 0.97) return null;
  const t = Math.min(1, (s - from) / (1 - from));
  return [t * t * (3 - 2 * t), Math.min(1, 8 * t), most, atlasRpx];
}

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

// ---- WebGL2 Pass Factory ----

/**
 * Create the WebGL2 Dirichlet fundamental-domain atlas renderer (`createDomainGLPass(gl, emptyVao, chainGL)`).
 */
export function createDomainGLPass(gl, emptyVao, chainGL = null) {
  if (!gl || !emptyVao) return null;

  let lost = false;
  let ready = false;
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
      if (entry.tex) gl.deleteTexture(entry.tex);
      if (entry.fbo) gl.deleteFramebuffer(entry.fbo);
    } catch {
      // ignore if context lost
    }
  };

  const cache = new DomainBakeCache(DOMAIN_CACHE_SLOTS, deleteBakeEntry);

  const init = () => {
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
      progH = compile(DOMAIN_H_VS, DOMAIN_H_FS);
      progE = compile(DOMAIN_E_VS, DOMAIN_E_FS);
      wallUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
      wallDomain = null;
      wallCountCached = 0;
      inradiusCoshCached = 1.0;
      srgbFboCap = null;
      floatFbo = null;
      fieldFbo = null;
      ready = true;
    } catch {
      ready = false;
    }
  };

  if (gl.canvas && typeof gl.canvas.addEventListener === 'function') {
    gl.canvas.addEventListener('webglcontextlost', () => {
      lost = true;
      ready = false;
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

  function resolveDomain(opts) {
    if (opts.domain) return opts.domain;
    if (!opts.model) return null;
    const key = domainShapeKey(opts.model);
    let dom = domainMemo.get(key);
    if (!dom) {
      dom = buildFluidDomain(opts.model);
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
    if (opts.model && domain) return picToDomMatrix(opts.model, domain);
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

  function getOrBakeEntry(opts, domain, bakeSize) {
    let bakeInputOpts = (domain.kind === 'H' && opts && opts.chart === 'uhp' && opts.marks !== false)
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
    const uhp = bakeInputOpts.chart === 'uhp';
    const wantBands = domain.kind === 'H' && (uhp ? !domain.hasFunnel : bakeInputOpts.marks === false) && !domain.colorSym && !bakeInputOpts.canonicalOpts && !bakeInputOpts.getCanonicalOpts
      && flag('domain.gl.bands') && !!fieldBandsOf({ ...bakeInputOpts, cones: null }, !uhp) && canRenderField();
    const key = buildDomainBakeKey(bakeInputOpts, domain, bakeSize, bakeZoom) + (wantBands ? (uhp ? '|bands' : '|field') : '');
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
    const G = resolveChartGeom(opts.chart || 'disc', opts.W, opts.H, opts.uhpAngle || 0, opts.cx, opts.cy, opts.Rpx, opts.zoom || 1);
    if (opts.kind === 'H') {
      if (G.chartId === 1) return false; // UHP top can magnify arbitrarily
      const dom = resolveDomain(opts);
      const bz = computeHypBakeZoom(dom);
      return atlasStretch(G.Rpx, dpr, bakeSize, bz, dom) <= 1;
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
    gl.uniform1f(u.uRpx, p.Rpx);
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
      entry.fields.forEach((tex, i) => { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, tex); });
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (bands) {
      entry.fields.forEach((_, i) => { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, null); });
      gl.activeTexture(gl.TEXTURE0);
    }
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
    const G = resolveChartGeom(opts.chart || 'disc', W, H, opts.uhpAngle || 0, opts.cx, opts.cy, opts.Rpx, opts.zoom || 1);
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
          lpPanY: opts.lpPanY || 0,
        })
      : null;
    if (Ge) {
      if (opts.cx !== undefined) Ge.cx = opts.cx;
      if (opts.cy !== undefined) Ge.cy = opts.cy;
      if (opts.Rpx !== undefined) Ge.Rpx = opts.Rpx;
    }

    const motion = opts.motion || null;
    let travel = 0;
    let useBlur = false;
    if (motion && motion.open > 0 && (!motion.gate || motion.gate <= 0) && chainGL && typeof chainGL.applyBlurToFbo === 'function') {
      const zoomT = Number.isFinite(motion.zoomTravelPx) && motion.zoomTravelPx > 0 ? motion.zoomTravelPx : 0;
      if (domain.kind === 'E') {
        if (Ge.chartId === 0) {
          const t0 = eMaxTravelPx(motion.X, motion.open, W, H, Ge.cx, Ge.cy, scaleE);
          travel = zoomT > 0 ? Math.hypot(t0, zoomT) : t0;
          useBlur = travel >= 0.75;
        }
      } else {
        const rawT = psuMaxTravel(motion.X, motion.open) * (G.chartId === 1 ? G.S : G.Rpx);
        const t0 = G.chartId === 1 ? Math.max(rawT, uhpMaxTravelPx(G, W, H, motion.X, motion.open)) : rawT;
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
          chartId: G.chartId, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA,
          cx: G.cx, cy: G.cy, Rpx: G.Rpx, fboDpr, W, H, invPxScaleX, invPxScaleY, dstLinear,
          opaqueRim: (useBlur && G.chartId !== 1) ? 1.0 : 0.0,
          groundLin, groundSrgb, colorSym: domain.colorSym, permD,
          inkBasisD: domain.colorSym ? domain.colorSym.basis : null, dark: opts.dark,
          // (a tint goes with the disc alone: Klein's chart is twice as large in the middle, so that there the atlas's
          // bands are the wider ones, and nothing laid over them would hide them)
          bandLaw: entry.fields && !(entry.tinted && G.chartId === 2) ? bandLaw({ chartId: G.chartId, Rpx: G.Rpx, zoom: G.zoom, dpr, bakeSize, bakeZoom: entry.bakeZoom, atlasRpx: entry.atlasRpx, domain }) : null,
        });
        if (!targetFbo) psoWarmedH = true;
      }

    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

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

    const marksBaked = opts.marks !== false && !(domain.kind === 'H' && G.chartId === 1);
    const atlasPptRaw = domain.kind === 'H'
      ? (G.chartId === 1 ? 0 : (0.5 * entry.size * (entry.bakeZoom || 1)) / Math.max(1, G.Rpx * dpr))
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
    beginDomainDrawState(null, cw, ch, false, entry.tex);
    gl.bindVertexArray(emptyVao);
    if (isH) {
      mat3Buf.set(WARM_I3);
      submitDomainHPass(domain, entry, {
        chartId: 0, y0: 2, S: 1, cosA: 1, sinA: 0, cx: 1, cy: 1, Rpx: 1, fboDpr: 1,
        W: 2, H: 2, invPxScaleX: 1, invPxScaleY: 1, dstLinear: 0.0, opaqueRim: 0.0,
        groundLin: WARM_GLIN, groundSrgb: WARM_GSRGB, colorSym: false, permD: WARM_PERM,
        inkBasisD: null, dark: false,
      });
    } else {
      submitDomainEPass(domain, entry, {
        cx: 1, cy: 1, scaleE: 1, chartId: 0, projR: 0, stereoR: 0, Rpx: 1, fboDpr: 1,
        riemannView: WARM_I3, W: 2, H: 2, invPxScaleX: 1, invPxScaleY: 1, Vi: WARM_VI,
        dstLinear: 0.0, groundLin: WARM_GLIN, groundSrgb: WARM_GSRGB, colorSym: false,
        permD: WARM_PERM, dark: false,
      });
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function warm(opts) {
    if (!ready || lost || !flag('domain.gl') || !opts) return false;
    const domain = resolveDomain(opts);
    if (!canRenderDomainGL(opts, { gl, chainGL, domain })) return false;
    const bakeSize = resolvedBakeSize(opts);
    const entry = getOrBakeEntry(opts, domain, bakeSize);
    if (!entry) return false;
    const emptyVao = chainGL && typeof chainGL.getEmptyVao === 'function' ? chainGL.getEmptyVao() : null;
    warmScreenPso(domain, entry, emptyVao);
    return true;
  }

  return {
    isReady: () => ready && !lost,
    canRender,
    isCrisp,
    isCoarse,
    warm,
    render,
    invalidateCache: () => { cache.clear(); domainMemo.clear(); wallDomain = null; },
    cacheStats: () => cache.stats(),
    getMetrics: () => ({ totalCompiles, totalFboAllocs, wallUploads }),
    destroy() {
      ready = false;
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
