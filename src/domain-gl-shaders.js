// domain-gl-shaders.js — the GLSL that folds each pixel home into the piece of a hyperbolic or a flat surface, and
// reads there the picture baked once (domain-gl.js).

import { WALL_UBO_GLSL, worstWallGLSL } from './fluid-shaders-common.js';
import { BALL_GLSL, BALL_STEPS_GLSL, BALL_MOVED_GLSL } from './ball-near.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL } from './hyp-deep-zoom.js';
import { MAX_FLUID_WALLS } from './fluid-domain.js';
import { SWOLLEN } from './domain-bake.js';
import { LAW_MOST } from './flat-law.js';
import { MARK_FAMS, MARK_POINTS, MARK_INKS } from './flat-marks.js';
import { GLSL_HEAD, QUAD_VS, SRGB_GLSL, LAW_INK_GLSL, LISTED_GLSL, GLOBE_SHADE_GLSL } from './gl-utils.js';

export const DOMAIN_MAX_WALLS = MAX_FLUID_WALLS;

export const DOMAIN_MAX_FOLD_STEPS = 56;

/** How many features' bands the field holds, four to a texture: the surface of seven handles has fourteen. */
export const BAND_MOST = 16;
/** … and the lines of so many funnels' waists over them, in a finer part of a picture that the Surface wears. */
export const CUFF_MOST = 8;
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
uniform vec3 uBand[${BAND_MOST}];       // of each: half its width in the plane's unit, and the widest and the least it is drawn, CSS px
uniform vec3 uBandInk[${2 * BAND_MOST}];   // of each: its colour and its border's, in the atlas's light
uniform float uBandLeast;  // the thinnest half width
uniform float uBandOver;   // 0: the bands stand for the atlas's picture; 1: they are laid over it, which has something beside them; 2: and it has none of them, nor the lines at the waists (nor bands, where uBands is 0: beside the Pebbles)
uniform int uCuffs;        // the lines at the funnels' waists, that lie over the bands (domain-cell.js, packCuffs), and of each the line, as funnelDist has it, and its ink, in the atlas's light
uniform vec3 uCuff[${CUFF_MOST}], uCuffInk[${CUFF_MOST}];
uniform vec4 uMirror;      // the mirrors' ink in the atlas's light and its strength, where their lines are drawn here (0: they are not)
uniform vec4 uMirrorInk;   // the same as the other painter lays it, in sRGB
uniform vec3 uMirrorLaw;   // half of how wide a mirror is, CSS px, and how near two that run up a cusp stand where they are gone (marks.js, crowdedAt); and how wide one is at the most on the surface, the plane's unit (lineRoom)
uniform vec4 uMirrorPen;   // the disc's and Klein's lines, which are drawn here whole: their width, CSS px (0: the foot of a straight edge's alone); how often they are laid (domain-gl.js, laysOf); the atlas's disc, its middle to its rim, CSS px; and how far they have gone from the atlas's look to the other painter's, 0 to 1
uniform vec2 uFadeZ;       // where those lines begin to go out toward the rim, and where they are gone, by the third coordinate of a place, as the other painter's do (chain-gl-insts.js, setFadeZUniform). 0: they do not
uniform sampler2D uMarkedTex;   // the same piece's picture with its marks in it, where a zoom goes over from that to the marks that are laid over the picture (domain-cell.js, marksLook)
uniform float uMarked;          // and how much of it is seen: 0, it is not read
uniform int uLines;        // the thin lines' field: 0 none, 1 they lie under the atlas's picture, 2 over it
uniform highp sampler2D uLineWay;   // of the nearest line the way to it, in the atlas's disc, and its own way there (chain-gl-shaders.js, LINE_FIELD_FS; its y goes down)
uniform sampler2D uLineInk;         // and its ink, as the atlas has its own
uniform vec2 uLineLaw;     // twice half their width in the plane's unit, and the widest they are drawn, CSS px
uniform vec4 uPrintMean;   // what the print comes to by the disc's rim, the atlas's light over nothing (chain-gl-rim.js), where the other painter has that. 0: its ground is bare there
uniform vec4 uPast;        // … and which part that one's list has at a place of what goes out there: listedAt's three, and 1 where a copy goes as a whole (chain-gl-rim.js, listedOf); from where to where, uFadeZ
uniform float uGoes;       // … and how much of the print that is
uniform vec4 uBandLaw;     // bandLaw: how far the widths, and the picture by the rim, have gone from the atlas's look to the other painter's, 0 to 1; how much of the field is seen; how many times 11 px the widest is; and the atlas's disc, its middle to its rim, CSS px
out vec4 o;
` + SRGB_GLSL + LAW_INK_GLSL + LISTED_GLSL + `
// A band's width and what its border adds, as the other painter has them (chain-gl-shaders.js, RIBBON_WIDTH_GLSL, and
// the passes of chain-gl-layers.js, drawRibbonsLayer). least: nothing for a \`fine\` strand, whose border goes with it and
// which pales under half a pixel. The Rings keep half a pixel, their ink and the whole of their border.
vec2 bandWide(float w0, float most, float least) {
  float w = clamp(w0, least, most);
  return vec2(w, max(0.34 * max(0.5, w), least > 0.0 ? 1.1 : min(1.1, 0.55 * w0)));
}
// How far the nearest thin line lies, in the atlas's disc, and the way across it. Of the four texels about the pixel each has the line nearest to itself, and there that is a straight one: the nearest of the four is taken. (Until Mon 28 Dec 2026
// the way to the line was read between the texels. Half way between two lines it turns round from one texel to the next, and where the outlines of six pieces come together the picture had a ragged star.)
float lineOff(vec2 uv, out vec2 across) {
  vec2 at = uv * ${BAND_FIELD_SIZE}.0 - 0.5;
  ivec2 from = ivec2(floor(at));
  float least = 1e9;
  for (int i = 0; i < 4; i++) {
    ivec2 t = clamp(from + ivec2(i & 1, i >> 1), ivec2(0), ivec2(${BAND_FIELD_SIZE - 1}));
    vec4 line = texelFetch(uLineWay, t, 0) * vec4(1.0, -1.0, 1.0, -1.0);
    vec2 to = (at - vec2(t)) * 2.0 / (${BAND_FIELD_SIZE}.0 * uBakeZoom) - line.xy, n = vec2(-line.w, line.z);
    float off = abs(dot(n, n) - 1.0) < 0.5 ? abs(dot(to, n)) : length(to);   // (where none is within reach the field is 9 all over)
    if (off < least) { least = off; across = n; }
  }
  return least;
}
float lorentz(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }
float fieldAt(vec2 uv, int i) {
  vec4 d = i < 4 ? textureLod(uField, uv, 0.0) : i < 8 ? textureLod(uField2, uv, 0.0) : i < 12 ? textureLod(uField3, uv, 0.0) : textureLod(uField4, uv, 0.0);
  return d[i % 4];
}
// The way across the band i, in the atlas's disc.
vec2 acrossBand(vec2 uv, int i) {
  float e = 1.0 / ${BAND_FIELD_SIZE}.0;
  return vec2(fieldAt(uv + vec2(e, 0.0), i) - fieldAt(uv - vec2(e, 0.0), i), fieldAt(uv + vec2(0.0, e), i) - fieldAt(uv - vec2(0.0, e), i));
}
// Klein's chart is wider along one way than along the other: how many CSS px the plane's unit has across a line that lies \`off\` units away, g being the way across it in the atlas's disc: at the line, and as a mean on the way there.
// (By the rim it shrinks within a band's own width: told where the pixel stands, a side of a band lay off by up to a third of its half there, and a band came to a point where it bends.)
// (unit: what it has here across the radius. Past 16 times uRpx is no radius, and the place in the disc is told by where the
// pixel stands beside the rim; far inside, camera 2, the picture is a disc about its own middle, of one scale)
vec2 acrossKlein(vec2 g, float off, vec3 qPic, vec2 dzDx, vec2 dzDy, vec2 pos, float unit) {
  float invZ = 1.0 / qPic.z, R = uRpx;
  vec2 at = qPic.xy * invZ;
  if (uDeepAxis.z > 0.5) {
    if (uDeepAxis.z < 2.5) return vec2(unit);
    R = 1.0 / max(1e-12, uDeepRim.y);
    invZ = unit / R;
    at = vec2(1.0, -1.0) * ((pos - 0.5 * uSize) / R + uDeepAxis.xy * (1.0 - uDeepRim.x / R));
  }
  vec2 n = vec2(dot(g, dzDx), -dot(g, dzDy));
  // (the line, as a straight one, from how the distance to it grows here: m, the third coordinate of its unit normal, tells how near the middle it goes by, and t how far off it lies, in the rim's radii)
  float qn = dot(at, n) / max(1e-9, length(n)), m = cosh(off) * qn / sqrt(max(invZ * invZ, 1.0 - qn * qn)) - sinh(off) / invZ, l = inversesqrt(1.0 + m * m), t = invZ * sinh(off) * l;
  return R * vec2(l * sqrt(max(0.0, invZ * invZ + t * (2.0 * m * l + t))), off > 1e-3 ? t / off : invZ * l);
}
// The bands from the field. k: how many CSS px the plane's unit has here; kb: in the atlas, where a band has one width
// for each place of the domain, whatever the copy.
vec4 bandsAt(vec2 uv, float k, float kb, vec3 qPic, vec2 dzDx, vec2 dzDy, vec2 pos) {
  vec4 d[4], c = vec4(0.0);
  d[0] = texture(uField, uv);
  if (uBands > 4) d[1] = texture(uField2, uv);
  if (uBands > 8) d[2] = texture(uField3, uv);
  if (uBands > 12) d[3] = texture(uField4, uv);
  for (int i = min(uBands, ${BAND_MOST}) - 1; i >= 0; i--) {
    float off = d[i / 4][i % 4], rib2 = 2.0 * uBand[i].x;
    vec2 kHere = vec2(k);
    if (off > 2.0 * rib2) continue;   // (no band is as wide as that, and the field ends a little further out)
    if (uChart == 2) kHere = acrossKlein(acrossBand(uv, i), off, qPic, dzDx, dzDy, pos, k);
    vec2 w = bandWide(rib2 * kHere.x, uBand[i].y * uBandLaw.z, uBand[i].z);
    if (uBandLaw.x < 1.0 || uBandOver > 0.5) {
      vec2 atlas = bandWide(rib2 * kb, uBand[i].y, uBand[i].z) * (kHere.y / kb);
      w = mix(atlas, w, uBandLaw.x);
      if (uBandOver > 0.5 && uBandOver < 1.5) w = max(w, atlas);   // (or the atlas's own would look out from under it)
    }
    off *= kHere.y;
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
  bool isFlatRim = uChart == 1 || uChart == 4;
  float kPic = max(1e-3, uDeepAxis.z > 0.5 || isFlatRim ? unit : uRpx / (uChart == 2 ? qPic.z * qPic.z : 1.0 + qPic.z));
  vec4 c = textureGrad(uBakeTex, uv, ddx, ddy);
  if (uLines > 0) {
    // (as the other painter has them, chain-gl-shaders.js, RIBBON_WIDTH_GLSL with uThin 3; and on the disc and Klein's chart first as wide as the atlas has them, as the bands: bandsAt. Where a copy of the plane's
    // unit has few pixels they go, and lie by then too close to be told apart)
    vec2 across;
    float off = lineOff(uv, across) * (1.0 + q.z), k = uChart == 2 ? acrossKlein(across, 0.0, qPic, dzDx, dzDy, pos, kPic).x : kPic, kAtlas = uBandLaw.w / (1.0 + q.z), w0 = uLineLaw.x * k;
    float wide = mix(clamp(uLineLaw.x * kAtlas, 0.8, uLineLaw.y / uBandLaw.z) * k / kAtlas, clamp(w0, 0.8, uLineLaw.y), uBandLaw.x), ink = mix(1.0, min(1.0, max(0.2, w0) / 0.8), uBandLaw.x) * min(1.0, 2.0 * wide);
    vec4 l = texture(uLineInk, uv) * (clamp(0.5 + (0.5 * max(0.5, wide) - off * k) * uDpr, 0.0, 1.0) * ink * (isFlatRim ? smoothstep(3.0, 9.0, k) : smoothstep(1.5, 3.0, k)));
    c = uLines == 1 ? c + l * (1.0 - c.a) : l + c * (1.0 - l.a);
  }
  vec4 waists = vec4(0.0);   // the lines at the funnels' waists, over nothing
  if (uBands > 0 || uCuffs > 0) {
    // (where many copies lie in a pixel the atlas has the mean of them, which no distance can tell: in the half-plane,
    // whose atlas has the bands at their whole width, from where the thinnest is under a pixel; on the disc, whose
    // atlas has them too thin out there, in the last pixels before the rim; on Klein's chart, where the copies are flat
    // against the rim and still long, nearer to it)
    float k = kPic;
    float seen = uBandOver > 1.5 ? 1.0 : isFlatRim ? smoothstep(0.5, 0.75, 2.0 * uBandLeast * k) : uChart == 2 ? smoothstep(0.8, 1.6, k) : smoothstep(1.5, 3.0, k);
    vec4 b = bandsAt(uv, k, uBandLaw.w / (1.0 + q.z), qPic, dzDx, dzDy, pos), over = b + min(1.0, uBandOver) * c * (1.0 - b.a);
    for (int i = 0; i < uCuffs; i++) {
      // (half of it is 0.8 px of the atlas, chain-gl-shaders.js, FUNNEL_CUFF_FS; and as the bands go over to the other painter's width so does it, to 0.8 px of the picture. One of less than a pixel keeps that, and pales.
      // Beside the bands the picture has it from the atlas; but a finer part's atlas has none, nor one that is without its bands, and there it is laid all along, and let go toward the rim as the other painter lets it go. s: the sinh
      // of how far it lies, px: how many px a unit has across it here. By s and its slope alone no place lies farther from it than one unit, and by the rim, where that is a px, all is ink: a ring round the whole disc. On Klein's
      // chart it stays so, for the other painter has the six levels of a wide end's tint there, each as wide as a line, in the last px)
      float s = lorentz(q, uCuff[i]);
      vec2 slope = vec2(lorentz(vx, uCuff[i]), lorentz(vy, uCuff[i]));
      float px = sqrt(1.0 + s * s) / max(1e-9, length(slope)), off = uChart == 2 && uDeepAxis.z < 0.5 ? abs(s) / max(1e-9, length(slope)) : asinh(abs(s)) * px;
      float wide = mix(0.8 * px * (1.0 + q.z) / uBandLaw.w, 0.8, uBandLaw.x), ink = uBandOver > 1.5 ? (uFadeZ.y > uFadeZ.x ? 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, qPic.z) : 1.0) : uBandLaw.x > 0.0 ? b.a : 1.0;
      waists = mix(waists, vec4(uCuffInk[i], 1.0), clamp(0.5 + (wide - off) * uDpr, 0.0, min(1.0, 2.0 * wide * uDpr)) * ink);
    }
    if (uBandOver < 1.5) { over = waists + over * (1.0 - waists.a); waists = vec4(0.0); }
    c = mix(c, over, uBandLaw.y * seen);
  }
  if (uMarked > 0.0) c = mix(c, textureGrad(uMarkedTex, uv, ddx, ddy), uMarked);
  // (the other painter's list of copies ends a little before the rim, and for what is missing its ground has the print's own light, in a ring some 5 px wide; beside a funnel and a cusp it is bare. So as the widths go over, the picture
  // goes over to that there. Until Sun 27 Dec 2026 a ring of stones or of bands went, or came, in the one picture in which the two changed places: chain-gl-rim.js)
  if (uBandLaw.x > 0.0 && uFadeZ.y > uFadeZ.x) {
    float has = 1.0 - uGoes * (1.0 - listedAt(qPic.z, uPast.xyz, uFadeZ, uPast.w > 0.5));
    if (uPrintMean.a > 0.0 || uPast.w > 0.5) has *= smoothstep(1.5, 3.0, kPic);   // (in the last pixels the atlas has less light than the print; and there the other one lays no band at all)
    c = mix(uPrintMean, c, mix(1.0, has, uBandLaw.x));
  }
  // (over all of that where they are in no atlas, for the other painter lays them so: on Klein's chart they stand by the rim where no band is left)
  waists *= 1.0 - uMarked;
  c = waists + c * (1.0 - waists.a);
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
  // On the disc and on Klein's chart they are drawn here from one end to the other where they are in no atlas (domain-gl.js, marksOf).
  if (uMirror.a > 0.0 && uMirrorPen.x > 0.0) {
    // (the other painter has them as wide as the pen everywhere, a pixel soft, each laid over the others, and lets them go toward the rim where its list ends. In the atlas they are as much wider as this copy is larger than its piece, two pixels soft, and laid in linear light. So they are here before they have gone over, but none much too wide:
    // beside a cusp a copy is e times as large for every unit that the picture stands deeper in it, and the lines that run up it were seven times as wide as the pen, and closed up)
    float gone = uMirrorPen.w, kb = uMirrorPen.z / (1.0 + q.z), soft = mix(2.0, 1.0, gone) / uDpr;
    // (thin: how much of its width a line has where the copies are small, by the picture's own scale here, as the other painter has it)
    float here = uDeepAxis.z > 0.5 ? unit * (uChart == 2 ? sqrt(unit * uDeepRim.y) : 1.0) : uRpx / (uChart == 2 ? qPic.z * sqrt(qPic.z) : 1.0 + qPic.z), thin = min(1.0, 0.5 * uMirrorLaw.z * here / uMirrorLaw.x);
    float seen = mix(1.0, uDeepAxis.z > 0.5 ? smoothstep(3.3, 6.1, unit) : uFadeZ.y > uFadeZ.x ? 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, qPic.z) : 1.0, gone), near = 1e9, next = 1e9, large = 1.0, gapNear = 0.0;
    vec3 nNear = vec3(0.0), nNext = vec3(0.0);
    // (ink: how strong a line is over what lies under it, in linear light and in sRGB; laid, how strong the atlas has it, in which a mirror may have been laid twice; and bare: how much is seen past the lines, past
    // the two nearest told apart)
    vec2 ink = vec2(uMirror.a, uMirrorInk.a), laid = uMirrorPen.y > 1.5 ? ink * (2.0 - ink) : ink, bare = vec2(1.0), pastNear = vec2(1.0), pastNext = vec2(1.0);
    for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
      if (i >= uWallCount) break;
      if (!(uWallInv1[i].w > 0.0)) continue;
      // (the mirror's unit normal, out of the piece; how far the pixel lies within, and in px, where a pixel that is not home lies past it by less than nothing; and how many times larger than the atlas this copy is
      // across the line)
      vec3 n = (uWallW[i].xyz - vec3(0.0, 0.0, 1.0)) * uWallInv1[i].w;
      float gap = -lorentz(q, n), g = max(1e-9, length(vec2(lorentz(vx, n), lorentz(vy, n)))), off = gap / g, of = 1.0 / (g * kb), wide = uMirrorPen.x * mix(min(of, ${SWOLLEN.toFixed(1)}), thin, gone);
      float cov = clamp((0.5 * (wide + soft) - abs(off)) / soft, 0.0, min(1.0, wide / soft));
      vec2 rest = 1.0 - ink * cov, past = mix(1.0 - laid * cov, uMirrorPen.y * uWallInv2[i].w > 0.5 ? rest * rest : rest, gone);
      if (off < near) { bare *= pastNext; pastNext = pastNear; next = near; nNext = nNear; pastNear = past; near = off; nNear = n; large = of; gapNear = gap; }
      else if (off < next) { bare *= pastNext; pastNext = past; next = off; nNext = n; }
      else bare *= past;
    }
    // (a pixel that the folding did not bring home lies beside a cusp, past one of the two mirrors that run up it: the other counts then, however near a third may be)
    if (near < -1.0) {
      float least = 1e9;
      bare *= pastNext; pastNext = vec2(1.0);
      for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
        if (i >= uWallCount) break;
        vec3 n = (uWallW[i].xyz - vec3(0.0, 0.0, 1.0)) * uWallInv1[i].w;
        float all = -lorentz(q, nNear + n);
        if (uWallInv1[i].w > 0.0 && all < least && abs(lorentz(nNear, n) + 1.0) < 1e-3) { least = all; nNext = n; }
      }
    }
    if (next < 1e8 && uDeepAxis.z < 0.5 && abs(lorentz(nNear, nNext) + 1.0) < 1e-3) {
      // Two mirrors that run up one cusp: the lines close in on it, and go out where they come from three px apart to one, if there is the room for it (chain-gl-lines.js, layHypSegs, makeTip). tip: that
      // corner at infinity; apart: the px from one line to the next. All of them are lines of one grating, for they go on to either side at even steps, as these two stand, and the pixel stands at the place t of it,
      // from the one, 0, to the other, 1. z: how high the place lies that is so many steps back, between these two
      vec3 tip = nNear + nNext;
      float all = -lorentz(q, tip), t = gapNear / all, apart = all / max(1e-9, length(vec2(lorentz(vx, nNear) - t * lorentz(vx, tip), lorentz(vy, nNear) - t * lorentz(vy, tip))));
      float back = floor(t), z = q.z + all * back * (nNear.z + (0.5 * back - t) * tip.z);
      large = apart * (1.0 + z) / (all * uMirrorPen.z);
      float gone1 = uMirrorLaw.y;
      // (in the disc they begin to go out at 3.2 px, and where they stand farther apart, and the pixel lies between the two, each is as it was told above: that is most of the picture, and it saves the rest of the work. In Klein's
      // chart they go out from another distance at every place. A pixel beyond the two, near the rim, is more of them from its piece than the folding has steps, and the lines are there too: left out, there were black lobes on
      // both sides of each cusp)
      if (uChart == 2 || near < -1.0 || apart < 4.0 * gone1 * mix(max(1.0, large), 1.0, gone)) {
        float wide = uMirrorPen.x * mix(min(large, ${SWOLLEN.toFixed(1)}), thin, gone), on = lawInk(t, min(1.0, wide / apart), soft / apart);
        vec2 rest = 1.0 - ink * on;
        pastNear = mix(1.0 - laid * on, uMirrorPen.y > 0.5 ? rest * rest : rest, gone);
        pastNext = vec2(1.0);
        // (by: the picture's own middle, folded as the pixel was; away: how far the pixel is from the corner on the screen, and whole: where the lines are whole, both squared. E, F, G: the chart's own measure of a css px there,
        // squared, by its formula: of dqDx and dqDy themselves it is the difference of large numbers, and in the last px by the rim nothing but noise)
        vec2 k = uChart == 2 ? qPic.xy : vec2(0.0);
        float s = (uChart == 2 ? qPic.z : 1.0 + qPic.z) / uRpx, E = s * s * (1.0 + k.x * k.x), F = -s * s * k.x * k.y, G = s * s * (1.0 + k.y * k.y), D = s * s * s * s * (1.0 + dot(k, k));
        vec3 by = qPic.z * q + ((F * dqDy.z - G * dqDx.z) * vx + (F * dqDx.z - E * dqDy.z) * vy) / D;
        float T = max(1e-9, abs(lorentz(by, tip))), part = all / T, whole = 6.4 * gone1 * uRpx / T;
        float away = uRpx * uRpx * (uChart == 2 ? (2.0 * part - 1.0 / qPic.z) / qPic.z : 2.0 * part / (1.0 + qPic.z));
        seen *= clamp((3.2 * away / (whole * mix(large, 1.0, gone)) - 1.0) / 2.2, clamp(2.0 - 0.35 * sqrt(whole) / gone1, 0.0, 1.0), 1.0);
      }
    }
    vec2 on = (1.0 - bare * pastNear * pastNext) * seen;
    if (on.y > 0.0) c.rgb = uBakeLinear > 0.5 ? mix(mix(c.rgb, uMirror.rgb, on.x), srgbToLin(mix(linToSrgb(c.rgb), uMirrorInk.rgb, on.y)), gone) : mix(c.rgb, uMirrorInk.rgb, on.y);
  } else if (uMirror.a > 0.0) {
    float k = max(0.0, unit), low = 1.0 - smoothstep(2.5, 5.5, k);
    if (low > 0.0) {
      // (each line is laid over the others, as the other painter lays them. A pixel whose copy was not reached by the folding,
      // in the last pixels of a small triangle's picture, has the mean of them: a quarter of the plane is under them there: marks.js, lineRoom)
      vec3 qm = vec3(-q.x, -q.y, q.z);
      float bare = 1.0, wide = min(uMirrorLaw.x, 0.5 * uMirrorLaw.z * k) * uDpr;
      for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
        if (i >= uWallCount) break;
        float s = uWallInv1[i].w, gap = dot(qm, uWallW[i].xyz) - q.z;
        if (gap < -1e-3 * q.z) { bare = s > 0.0 ? min(bare, 1.0 - 0.26 * uMirror.a) : bare; continue; }
        if (s > 0.0) bare *= 1.0 - uMirror.a * clamp(min(0.5, wide - asinh(max(0.0, gap) * s) * k * uDpr) + min(0.5, wide + asinh(max(0.0, gap) * s) * k * uDpr), 0.0, 1.0);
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

/**
 * How much of a stretch of the picture lies on lines, and on either side of them, for the two texts below: g is how long the stretch is
 * and t where its middle stands, both told by the way from one line of a family to the next (the lines stand at the
 * whole numbers). Whatever g is, what comes out is the stretch's own share: at a high zoom a border is one pixel soft,
 * and where a pixel holds many lines it has the mean of them all.
 */
const LINES_GLSL = `${LAW_INK_GLSL}
// Its part past an even line less its part past an odd one. (Where the lines stand under two pixels apart it is let go,
// before the steps of the pixels and of the lines make a pattern of their own.)
float lawSide(float t, float g) {
  vec2 x = t - 2.0 * floor(0.5 * t) + vec2(-0.5, 0.5) * g, I = 1.0 - abs(x - 2.0 * floor(0.5 * x) - 1.0);
  return clamp((I.y - I.x) / g, -1.0, 1.0) * (1.0 - smoothstep(0.5, 1.0, g));
}
`;

/**
 * A print said by whole lines of the plane (flat-law.js): its colour at the model's place w, in linear light, where one CSS px
 * along the picture is the step dx of the plane and one up it dy, and a pixel is px of each. The families are taken for
 * independent of each other: that is right to the first order where a pixel meets one line, and for the mean of
 * many. Beside 64 samples to a pixel the light round infinity is the same to one part in five hundred.
 */
export const FLAT_LAW_GLSL = `
uniform int uLawN;            // how many families of lines the print has, 0: it is no such print
uniform vec4 uLawFam[${LAW_MOST}];      // of each: its t at the place w, x w.x + y w.y + z; and what changes over a line, 0 nothing, 1 light and deep, 2 the pair of pants
uniform vec4 uLawLine[${LAW_MOST}];     // of each: how wide its lines are, in t, and at most, CSS px; which they are, 0 none, 1 thin, 2 the cut; and 1 where the rows between two cuts have them each at a place of its own
uniform vec3 uLawShear;       // that place: in the even rows, in the odd ones, and how much further on it is two rows up
uniform vec3 uLawTone[4];     // light and deep, of the one pair of pants and of the other, in linear light
uniform vec3 uLawInk[3];      // the thin lines over the one and over the other, and the cut's
vec3 lawAt(vec2 w, vec2 dx, vec2 dy, vec2 px) {
  float light = 1.0, first = 1.0, bare = 1.0, cut = 0.0, row = 0.0, side = sqrt(px.x * px.y);
  for (int i = 0; i < ${LAW_MOST}; i++) {
    if (i >= uLawN) break;
    vec4 fam = uLawFam[i], line = uLawLine[i];
    float t = dot(fam.xy, w) + fam.z;
    if (line.w > 0.5) t -= (mod(row, 2.0) < 0.5 ? uLawShear.x : uLawShear.y) + floor(0.5 * row) * uLawShear.z;
    float css = length(vec2(dot(fam.xy, dx), dot(fam.xy, dy))), g = max(1e-7, css * side);
    if (fam.w > 1.5) { row = floor(t); first = lawSide(t, g); }
    else if (fam.w > 0.5) light *= lawSide(t, g);
    if (line.z > 0.5) {
      float ink = lawInk(t, min(line.x, line.y * css), g);
      if (line.z > 1.5) cut = max(cut, ink); else bare *= 1.0 - ink;
    }
  }
  first = 0.5 + 0.5 * first;
  light = 0.5 + 0.5 * light;
  vec3 c = mix(mix(uLawTone[3], uLawTone[2], light), mix(uLawTone[1], uLawTone[0], light), first);
  c = mix(mix(uLawInk[1], uLawInk[0], first), c, bare);
  return mix(c, uLawInk[2], cut);
}
`;

/**
 * The group's marks (flat-marks.js) over the print, or over nothing: ink that is laid on what is under it, premultiplied, in
 * linear light. A line has a width of its own on the screen as long as its cell is large enough for that, and its share of
 * the cell beyond (uMarkPen), so it is as strong round infinity as anywhere; dashes are painted on the plane. A
 * point's mark and an arrow are as large on the plane everywhere, so they grow small with their copies, and are gone
 * before they are a pixel. The shapes are the other painter's (chain-gl-shaders.js, CONE_FS).
 *
 * `way`: how far the pixel's place goes over the plane while the shutter is open (exposedFrom, below), nothing where it is shut or
 * where the shutter comes after. A line's share of the pixel is then its share of that stretch, a wider box and as exact; a
 * dash is the one that lies there as its line goes by; and a point's mark is as strong as the stretch lies in it (sweptBy),
 * a disc of its size from where it goes as far as it is large. So the marks over another canvas are exposed in the pass
 * that draws them, where a shutter of their own would read the whole screen some twenty times.
 */
const FLAT_MARKS_GLSL = `
uniform int uMarkN;           // how many families of lines, and how many points one cell of the lattice has; both 0: no marks
uniform int uMarkP;
uniform vec4 uMarkFam[${MARK_FAMS}];     // of each family: its t at the place w, x w.x + y w.y + z; and which of the inks it has: 0 the mirrors, 1 the glides, 2 the slides, 7 a mirror that is lit
uniform vec4 uMarkWay[${MARK_FAMS}];     // the way along it, a unit long; 1 where it is in dashes; 1 where it has arrows
uniform vec2 uMarkFrom[${MARK_FAMS}];    // and how much farther on along it its dashes begin, and its arrows, than the place w says
uniform vec4 uMarkPen;        // how wide a line is, the plane's unit; at most, CSS px; the dashes' step and the arrows', the plane's unit
uniform vec4 uMarkPt[${MARK_POINTS}];      // of each point: its place by the lattice's two steps, its order, the radius of its mark, the plane's unit
uniform vec2 uMarkTo[${MARK_POINTS}];      // and the way its mark is turned, a unit long, or two where it is lit
uniform vec4 uMarkInk[${MARK_INKS}];     // the mirrors', the glides', the slides' and the points' ink, and that of the line round each point; both of a point that is lit; and a lit mirror's. Not premultiplied
uniform float uMarkArrow;     // how large an arrow is, the plane's unit
uniform vec3 uMarkFade;       // how small a mark is, CSS px, where it is gone, and from where on it is whole; and half of how wide the line round the largest is
float markSeg(vec2 p, vec2 a, vec2 b) { vec2 q = b - a; return length(p - a - q * clamp(dot(p - a, q) / dot(q, q), 0.0, 1.0)); }
// How far the place p lies outside the mark of the order n and the radius r that is turned along x (n -1: an arrow; 0: a dot).
float markOff(vec2 p, float n, float r) {
  if (n < -0.5) {
    p.y = abs(p.y);
    vec2 a = vec2(0.58, 0.0) * r, b = vec2(-0.46, 0.44) * r, c = vec2(-0.20, 0.0) * r, u = b - a, v = c - b;
    float d = min(markSeg(p, a, b), markSeg(p, b, c));
    return u.x * (p.y - a.y) - u.y * (p.x - a.x) > 0.0 && v.x * (p.y - b.y) - v.y * (p.x - b.x) > 0.0 ? -d : d;
  }
  if (n < 1.5) return length(p) - r;
  if (n < 2.5) {
    float a = 1.25 * r, w = 0.95 * r, g = w * p.x / (a * a);
    return (abs(p.y) - 0.5 * w * (1.0 - p.x * p.x / (a * a))) / sqrt(1.0 + g * g);
  }
  float seg = 6.28318530718 / n, b = mod(atan(p.y, p.x), seg) - 0.5 * seg;
  return length(p) * cos(b) - r * (n < 3.5 ? 1.25 : 1.08) * cos(3.14159265359 / n);
}
vec4 inkOver(vec4 under, vec4 ink, float cover) { float a = ink.a * cover; return vec4(ink.rgb * a, a) + under * (1.0 - a); }
// The part of a stretch (way, gone long, and a pixel, one, longer) with v in its middle that lies in the disc of the radius r about nothing.
float sweptBy(vec2 v, vec2 way, float gone, float one, float r) {
  vec2 e = way / max(1e-9, gone);
  float at = dot(v, e), off = e.x * v.y - e.y * v.x, reach = 0.5 * (gone + one), chord = sqrt(max(0.0, r * r - off * off));
  return max(0.0, min(at + reach, chord) - max(at - reach, -chord)) / (gone + one);
}
vec4 marksAt(vec2 w, vec2 lat, vec2 dx, vec2 dy, vec2 px, vec2 way) {
  vec4 c = vec4(0.0);
  float gone = length(way);
  // (k: how many CSS px the plane's unit has here, as large as the picture's own area says; aa: and how many pixels)
  float side = sqrt(px.x * px.y), k = inversesqrt(max(1e-12, abs(dx.x * dy.y - dx.y * dy.x))), aa = k / side, crowd = smoothstep(24.0, 40.0, uMarkPen.w * k);
  for (int i = 0; i < ${MARK_FAMS}; i++) {
    if (i >= uMarkN) break;
    vec4 fam = uMarkFam[i], lie = uMarkWay[i];
    float dt = dot(fam.xy, way), t = dot(fam.xy, w) + fam.z + 0.5 * dt, dense = length(fam.xy), css = length(vec2(dot(fam.xy, dx), dot(fam.xy, dy)));
    float wide = min(uMarkPen.x * dense, uMarkPen.y * css), here = css * side, g = max(1e-7, length(vec2(here, dt)));
    // (most pixels lie on no line)
    if (lie.w < 0.5 && abs(t - floor(t + 0.5)) >= 0.5 * (wide + g)) continue;
    float ink = lawInk(t, wide, g), da = dot(lie.xy, way), along = dot(lie.xy, w) + 0.5 * da;
    if (lie.z > 0.5) {
      // (part: of the open time the line is over the pixel; when: and at which moment, from the middle)
      float part = min(1.0, (wide + here) / max(1e-9, abs(dt))), when = part < 1.0 ? (1.0 - part) * clamp((floor(t + 0.5) - t) / dt, -0.5, 0.5) : 0.0;
      ink *= lawInk((along + uMarkFrom[i].x + when * da) / uMarkPen.z - ${(7 / 24).toFixed(6)}, ${(7 / 12).toFixed(6)}, max(1e-7, length(vec2(length(vec2(dot(lie.xy, dx), dot(lie.xy, dy))) * side, part * da)) / uMarkPen.z));
    }
    vec4 col = uMarkInk[int(fam.w + 0.5)];
    c = inkOver(c, col, ink);
    if (lie.w > 0.5 && crowd > 0.0) {
      float a = along + uMarkFrom[i].y;
      vec2 at = vec2(a - uMarkPen.w * floor(a / uMarkPen.w + 0.5), (t - floor(t + 0.5)) / dense);
      float r = uMarkArrow * crowd, cover = clamp(0.5 - markOff(at, -1.0, r) * aa, 0.0, 1.0), swept = smoothstep(0.5, 1.5, gone / r);
      if (swept > 0.0) cover = mix(cover, sweptBy(at, vec2(da, dt / dense), gone, 1.0 / aa, 0.38 * r), swept);
      c = inkOver(c, col, cover);
    }
  }
  vec2 far = vec2(dot(uInvLat.xy, way), dot(uInvLat.zw, way));
  for (int i = 0; i < ${MARK_POINTS}; i++) {
    if (i >= uMarkP) break;
    vec4 pt = uMarkPt[i];
    float raw = pt.w * k, r = max(pt.w, 0.55 / k), seen = clamp((raw - uMarkFade.x) / (uMarkFade.y - uMarkFade.x), 0.0, 1.0);
    if (seen <= 0.0) continue;
    vec2 d = lat + 0.5 * far - pt.xy;
    d -= floor(d + 0.5);
    bool lit = dot(uMarkTo[i], uMarkTo[i]) > 2.0;
    vec2 v = d.x * uE1 + d.y * uE2, to = lit ? 0.5 * uMarkTo[i] : uMarkTo[i], near = v + way * clamp(-dot(v, way) / max(1e-12, gone * gone), -0.5, 0.5);
    if (dot(near, near) > 4.0 * r * r + 16.0 / (k * k)) continue;
    seen *= raw >= uMarkFade.y ? 1.0 : 0.4 + 0.6 * seen;
    float n = raw < 1.6 ? 0.0 : pt.z, off = markOff(vec2(dot(v, to), to.x * v.y - to.y * v.x), n, r) * aa, line = min(uMarkFade.z, max(0.175, 0.19 * raw)) / k, swept = smoothstep(0.5, 1.5, gone / r);
    vec2 cover = clamp(0.5 - off + vec2(line * aa, 0.0), 0.0, 1.0);
    // (a disc that covers as much as the mark's own shape does)
    float disc = r * (n < 1.5 ? 1.0 : n < 2.5 ? 0.71 : n < 3.5 ? 0.8 : n < 4.5 ? 0.86 : 0.98);
    if (swept > 0.0) cover = mix(cover, vec2(sweptBy(v, way, gone, 1.0 / aa, disc + line), sweptBy(v, way, gone, 1.0 / aa, disc)), swept);
    c = inkOver(c, uMarkInk[lit ? 6 : 4], seen * cover.x);
    c = inkOver(c, uMarkInk[lit ? 5 : 3], seen * cover.y);
  }
  return c;
}
`;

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
uniform sampler2D uFarTex;     // the same cell once more, small, and edge to edge in the lattice's own two steps
uniform float uFar;            // 1: there is one
uniform float uOver;           // 1: the picture is laid over another canvas, and has no ground
uniform float uShade;          // 1: the ball's shade is laid here; 0: by the shutter, on what it has exposed (FLOW_ECHART_FS)
uniform float uOpen;           // 1: the shutter is open in this pass (the marks alone), and over that time
uniform vec4 uSlid;            // the plane goes by itself: that adds uSlid.xy times a place to it, and uSlid.zw
uniform float uGrown;          // and by how much larger a zoom has made the picture since the shutter opened, less one
uniform vec2 uPivot;           // about this place: px from the anchor on the ball, and of the disc in its radii from the middle, y up
out vec4 o;
` + SRGB_GLSL + BALL_GLSL + BALL_STEPS_GLSL + BALL_MOVED_GLSL + LINES_GLSL + FLAT_LAW_GLSL + FLAT_MARKS_GLSL + `
// How far the plane's place under the pixel (wp) goes over the plane while the shutter is open: from where it stood as that opened (e-chart-motion.js, chartTapPoint).
vec2 exposedWay(vec2 pos, vec2 wp) {
  vec2 was;
  if (uEuclidChart == 2) {
    vec2 d = ballD(pos);
    d += uGrown * (d - uPivot);
    float room, up, px;
    vec3 e = ballAt(d, room, up);
    // (one that the zoom had not yet brought onto the ball comes from its edge)
    if (room < 0.0) e = ballAt(d - ballRim(room) * ballOut(d), room, up);
    was = ballPlane(ballMoved(e, ballUnit(e, up), 1.0), px);
  } else {
    vec2 u = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / max(1e-4, uRpx);
    u += uGrown * (u - uPivot);
    float r2 = dot(u, u);
    if (r2 > 0.9994) { u *= inversesqrt(r2) * sqrt(0.9994); r2 = 0.9994; }
    was = uEuclidParam.x * u * inversesqrt(1.0 - r2);
  }
  return was - wp + ballMul(uSlid.xy, was) + uSlid.zw;
}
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
  } else if (uEuclidChart == 2) {
    // (the ball: wp is told from its anchor's place, and so are the pose's rows)
    float room, up, px;
    vec3 e = ballAt(ballD(pos), room, up), pScreen = ballUnit(e, up);
    rimCov = clamp(0.5 - ballRim(room) * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    globeShade = ${GLOBE_SHADE_GLSL};
    wp = ballPlane(e, px);
    ballSteps(e, up, dwpDx, dwpDy);
  } else {
    float distRim = length(pos - uCenter) - uRpx;
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    float invR = 1.0 / max(1e-4, uRpx);
    vec2 u = vec2((pos.x - uCenter.x) * invR, -(pos.y - uCenter.y) * invR);
    float r2 = dot(u, u);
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
  }
  vec2 w = vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
  vec2 lat = vec2(uInvLat.x * w.x + uInvLat.y * w.y, uInvLat.z * w.x + uInvLat.w * w.y);
  vec2 latFolded = lat - floor(lat + 0.5);
  vec2 wFolded = latFolded.x * uE1 + latFolded.y * uE2;

  mat2 Vi2 = mat2(uVi0.x, uVi1.x, uVi0.y, uVi1.y);
  vec2 dx = Vi2 * dwpDx, dy = Vi2 * dwpDy;     // (the steps of the plane to one CSS px)
  vec4 c = vec4(0.0);
  vec3 gCol = uBakeLinear > 0.5 ? uGroundLin : uGroundSrgb;
  if (uLawN > 0) {
    c = vec4(lawAt(w, dx, dy, uInvPxScale), 1.0);
    if (uBakeLinear < 0.5) c.rgb = linToSrgb(c.rgb);
  } else if (uOver < 0.5) {
    float eps = 0.5 / max(2.0, uBakeSize);
    vec2 uv = clamp(0.5 + uBakeScaleRatio * wFolded, vec2(eps), vec2(1.0 - eps));
    vec2 ddx = (uBakeScaleRatio * uInvPxScale.x) * dx, ddy = (uBakeScaleRatio * uInvPxScale.y) * dy;
    // (the atlas is a square that the cell lies in, with a margin round it: its smallest pictures are the mean of the
    // square, which is not the pattern's. Where a pixel covers more than the margin allows, the cell itself is read,
    // which goes on over its own edges: its smallest picture is the pattern's mean, and infinity has that)
    float far = uFar * smoothstep(1.0 / 96.0, 1.0 / 48.0, max(length(ddx), length(ddy)));
    if (far < 1.0) c = textureGrad(uBakeTex, uv, ddx, ddy);
    if (far > 0.0) {
      vec2 lx = vec2(dot(uInvLat.xy, dx), dot(uInvLat.zw, dx)) * uInvPxScale.x, ly = vec2(dot(uInvLat.xy, dy), dot(uInvLat.zw, dy)) * uInvPxScale.y;
      c = mix(c, textureGrad(uFarTex, lat - floor(lat), lx, ly), far);
    }
    c.rgb = clamp(c.rgb + gCol * (1.0 - c.a), 0.0, 1.0);
    c.a = 1.0;
  }
  if (uMarkN + uMarkP > 0) {
    vec2 way = vec2(0.0);
    if (uOpen > 0.5) { vec2 gone = exposedWay(pos, wp); way = vec2(dot(uVi0.xy, gone), dot(uVi1.xy, gone)); }
    vec4 ink = marksAt(w, lat, dx, dy, uInvPxScale, way);
    if (uBakeLinear < 0.5 && ink.a > 0.0) ink.rgb = linToSrgb(ink.rgb / ink.a) * ink.a;
    c = ink + c * (1.0 - ink.a);
  }
  if (uOver > 0.5) {
    c *= edgeFade * rimCov;
    if (uDstLinear < 0.5 && uBakeLinear > 0.5 && c.a > 0.0) c.rgb = linToSrgb(c.rgb / c.a) * c.a;
    o = c;
    return;
  }
  if (edgeFade < 1.0) {
    c.rgb = mix(gCol, c.rgb, edgeFade);
  }
  ${CONVERT_BAKE_SRGB_GLSL}
  // (the shade is laid on the values as the screen has them, in a target that holds light too: until Tue 22 Dec 2026 the ball's
  // dark side grew lighter by a tenth as it began to move)
  if (uShade > 0.5 && globeShade != 1.0) {
    c.rgb = uDstLinear > 0.5 ? srgbToLin(clamp(linToSrgb(c.rgb) * globeShade, 0.0, 1.0)) : clamp(c.rgb * globeShade, 0.0, 1.0);
  }
  o = vec4(c.rgb * rimCov, rimCov);
}`;
