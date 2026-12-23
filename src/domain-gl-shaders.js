// domain-gl-shaders.js — the GLSL that folds each pixel home into the piece of a hyperbolic or a flat surface, and
// reads there the picture baked once (domain-gl.js).

import { WALL_UBO_GLSL, RIEMANN_GLSL, worstWallGLSL } from './fluid-shaders-common.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL } from './hyp-deep-zoom.js';
import { MAX_FLUID_WALLS } from './fluid-domain.js';
import { GLSL_HEAD, QUAD_VS, SRGB_GLSL, GLOBE_SHADE_GLSL } from './gl-utils.js';

export const DOMAIN_MAX_WALLS = MAX_FLUID_WALLS;

export const DOMAIN_MAX_FOLD_STEPS = 56;

/** How many features' bands the field holds, four to a texture: the surface of seven handles has fourteen. */
export const BAND_MOST = 16;
/** The field's side: a band's edge is found between its texels, so it is sharp at any zoom (see bakeField). */
export const BAND_FIELD_SIZE = 1024;

export const DOMAIN_H_VS = QUAD_VS;
export const DOMAIN_E_VS = QUAD_VS;

const CONVERT_BAKE_SRGB_GLSL = `if (uBakeLinear > 0.5 && uDstLinear < 0.5) {
    c.rgb = linToSrgb(c.rgb);
  } else if (uBakeLinear < 0.5 && uDstLinear > 0.5) {
    c.rgb = srgbToLin(c.rgb);
  }`;

/**
 * The point of the plane (on the hyperboloid) under a place of the picture, css px with y down, and how far it goes for a css px
 * to the right (dqDx) and for one down (dqDy), in every chart that keeps a rule of its own: 0 the disc, 1 the half-plane, 2
 * Klein's, 4 the band. It asks for the uniforms of DEEP_H_UNIFORMS_GLSL and uSize. The Clocks' painter reads it too (clocks-fold-gl.js).
 */
export const SCREEN_TO_Q_GLSL = `void screenToQPicWithDeriv(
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
`;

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
${SCREEN_TO_Q_GLSL}${worstWallGLSL('worstWall', 'wallCount')}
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
      globeShade = ${GLOBE_SHADE_GLSL};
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
