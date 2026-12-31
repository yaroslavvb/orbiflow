// chain-gl-shaders.js — GLSL ES 3.00 shader sources for chain-gl WebGL2 renderer and Lie-group flow blur.

import { SRGB_LINEAR_GLSL } from './vendor/motion/flow-blur.js';
import { GLSL_HEAD, QUAD_VS, LAB_FLOW_GLSL, HYP_EDGE_FADE_GLSL, LAW_INK_GLSL, LISTED_GLSL, GLOBE_SHADE_GLSL, SHUTTER_LIGHT_GLSL, tapNoiseGlsl } from './gl-utils.js';
import { RADIAL_GLSL, RADIAL_UNITS_GLSL, RING, STRIP_SLIDE_GLSL } from './radial-chart.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL, DEEP_H_PROJECT_GLSL, LINES_FADE, LINES_FADE_KLEIN } from './hyp-deep-zoom.js';
import { WAY_PARTS, WAY_FIT } from './e-chart-motion.js';
import { BALL_GLSL, BALL_BACK_GLSL } from './ball-near.js';

export const FLOW_MAX_TAPS = 44;

export const CHART_RIM_UNIFORMS = `uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp;
${DEEP_H_UNIFORMS_GLSL}${DEEP_H_FUNCS_GLSL}${DEEP_H_PROJECT_GLSL}
// (past 16 times: the third coordinate that a place has on the disc, where the plane's unit has k px. The camera tells a place by its own frame, and the copies go out toward the rim by the disc's: chain-gl-insts.js, sceneEnds)
float deepOut(float k) { return 1.0 / max(1e-9, uDeepRim.y * k) - 1.0; }
`;

// The band (uChart == 4, chart.js): the half-plane whose point at infinity is the strip's endless end, through a logarithm,
// w = e^(x + i y) turned by a quarter. On portrait canvases (uSize.y > uSize.x) the strip is rotated 90 deg CCW upright.
/** The GLSL of x and y at the place `css` (CSS px): along the strip, and across it from its middle. */
const bandXY = (css) => `(uSize.y > uSize.x ? vec2(uCenter.y - ${css}.y, uCenter.x - ${css}.x) : vec2(${css}.x - uCenter.x, uCenter.y - ${css}.y)) / uUhp.y`;
const BAND_W_GLSL = `
vec2 bandW(vec2 css) {
  vec2 z = ${bandXY('css')};
  return exp(z.x) * vec2(-sin(z.y), cos(z.y));
}
/** CSS px to a unit of the coordinates uv that lines are told in. */
float pxOfUv(vec2 uv) { return uChart == 1 ? uUhp.y : uChart == 4 ? uUhp.y / max(1e-12, length(uv)) : uRpx; }`;

/**
 * The GLSL of a strip along a curve that a chart bends (`chart`At: the place at u), seg pieces long: its corner at f (0 to 1
 * along it) on the side sd, padPx px beyond the curve and as much again as the pieces' chords lie inside it.
 */
const stripAlong = (chart, closes = 'false') => `
vec2 ${chart}Strip(vec3 p0, vec3 v, vec3 n, float ch, float sh, float u0, float u1, float seg, float f, float sd, float padPx) {
  float h = (u1 - u0) / seg, u = mix(u0, u1, f), lo = min(u0, u1), hi = max(u0, u1);
  bool round = ${closes};                                  // (it comes back to where it began, and has no ends there)
  if (round) { lo -= abs(h); hi += abs(h); }
  vec2 P = ${chart}At(p0, v, n, ch, sh, u), A = ${chart}At(p0, v, n, ch, sh, clamp(u - h, lo, hi)), B = ${chart}At(p0, v, n, ch, sh, clamp(u + h, lo, hi));
  vec2 ma = ${chart}At(p0, v, n, ch, sh, clamp(u - 0.5 * h, lo, hi)), mb = ${chart}At(p0, v, n, ch, sh, clamp(u + 0.5 * h, lo, hi));
  float sag = max(distance(ma, 0.5 * (A + P)), distance(mb, 0.5 * (B + P)));
  vec2 a = P - A, b = B - P;
  float la = length(a), lb = length(b);
  a = la > 1e-4 ? a / la : (lb > 1e-4 ? b / lb : vec2(1.0, 0.0));
  b = lb > 1e-4 ? b / lb : a;
  vec2 t = a + b;
  float lt = length(t);
  t = lt > 1e-3 ? t / lt : a;
  vec2 m = vec2(-t.y, t.x);
  float over = round ? 0.0 : f < 0.001 ? -1.0 : f > 0.999 ? 1.0 : 0.0;   // (the strip's two ends reach a little on)
  return P + m * (sd * (padPx + 1.2 * sag) / max(0.35, dot(t, a))) + t * (over * padPx);
}`;

// A line of the plane as the band shows it, and the curves beside it: the place at u, which runs from -pi/2 to pi/2 over
// the whole line. (p0: the line's point nearest the middle, v: the way along it, n: its normal; ch, sh: of the distance
// beside it.) bandRun: the part of it, as sines of u, that lies in the picture from side to side.
const BAND_LINE_GLSL = `
vec2 bandAt(vec3 p0, vec3 v, vec3 n, float ch, float sh, float u) {
  float s = sin(u), w = max(1e-6, cos(u));
  vec3 P = (p0 + v * s) * ch + n * (sh * w);
  float bx = asinh(P.x / max(1e-6, length(vec2(w, P.y)))), by = atan(P.y, w);
  return uSize.y > uSize.x
    ? vec2(uCenter.x - uUhp.y * by, uCenter.y - uUhp.y * bx)
    : vec2(uCenter.x + uUhp.y * bx, uCenter.y - uUhp.y * by);
}
vec2 bandRun(vec3 p0, vec3 v, float padPx) {
  float halfAlong = uSize.y > uSize.x ? 0.5 * uSize.y : 0.5 * uSize.x;
  float T = tanh(min(8.0, (halfAlong + padPx) / uUhp.y));
  if (abs(v.x) < 1e-6) return abs(p0.x) <= T * p0.z ? vec2(-1.0, 1.0) : vec2(2.0, 2.0);
  float a = (-T * p0.z - p0.x) / v.x, b = (T * p0.z - p0.x) / v.x;
  vec2 r = vec2(max(-1.0, min(a, b)), min(1.0, max(a, b)));
  return r.x < r.y ? r : vec2(2.0, 2.0);
}
${stripAlong('band')}`;

// The same of a radial view (uChart == 5, radial-chart.js): the place at u, whose sinh is how far along the line it is from
// the line's point nearest the middle, so that the pieces are short there, where the view bends a line most. The waist of a ring
// (ring-chart.js) is a circle: there u is how far along itself, and the pieces are alike. radialU: the u of that way.
// ringTurned: any other line of a ring is told as it stands at the top, and turned to its place: the css place pos of it, by a turn as a clock's.
const RADIAL_LINE_GLSL = `${RADIAL_GLSL}
bool goesRound(vec3 n) { return isRing() && abs(n.x) + abs(n.z) < 1e-5 * abs(n.y); }
float radialU(vec3 n, float s) { return goesRound(n) ? s : asinh(s); }
vec2 ringTurned(vec2 pos, float turn) {
  if (turn == 0.0) return pos;
  vec2 d = pos - uCenter;
  float c = cos(turn), s = sin(turn);
  return uCenter + vec2(c * d.x - s * d.y, s * d.x + c * d.y);
}
vec2 radialAt(vec3 p0, vec3 v, vec3 n, float ch, float sh, float u) {
  float s = goesRound(n) ? u : sinh(u);
  vec2 k = radialFromQ((p0 * cosh(s) + v * sinh(s)) * ch + n * sh);
  return vec2(uCenter.x + uRpx * k.x, uCenter.y - uRpx * k.y);
}${stripAlong('radial', 'goesRound(n)')}`;

// The same in the deep camera: the place at u, the way along the line from its point nearest the camera's own middle.
const DEEP_LINE_GLSL = `
vec2 deepAt(vec3 p0, vec3 v, vec3 n, float ch, float sh, float u) {
  float k;
  return deepProject((p0 * cosh(u) + v * sinh(u)) * ch + n * sh, uSize, k);
}${stripAlong('deep')}`;

export const CHART_RIM_COV_GLSL = `
float chartRimCov(vec2 cssPos) {
  if (uChart == 3) return 1.0;
  if (uDeepAxis.z > 0.5) return clamp(0.5 - deepDistRimAt(cssPos, uSize) * uDpr, 0.0, 1.0);
  if (uChart == 4) {
    float d = abs(uSize.y > uSize.x ? (cssPos.x - uCenter.x) : (cssPos.y - uCenter.y)) - 1.57079632679 * uUhp.y;
    return clamp(0.5 - d * uDpr, 0.0, 1.0);
  }
  return uChart == 1
    ? clamp(0.5 - (cssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
    : clamp(0.5 - (length(cssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
}`;

export const NDC_GLSL = `
vec4 toNdc(vec2 pos, vec2 size) {
  return vec4((2.0 * pos.x) / size.x - 1.0, 1.0 - (2.0 * pos.y) / size.y, 0.0, 1.0);
}`;

export const PROJ_GLSL = RADIAL_GLSL + `${RADIAL_UNITS_GLSL}
vec2 proj(vec3 p, out float k) {
  if (uChart == 3) {
    k = uRpx;
    return vec2(uCenter.x + uRpx * p.x, uCenter.y - uRpx * p.y);
  }
  if (uDeepAxis.z > 0.5) return deepProject(p, uSize, k);
  if (uChart == 1) {
    k = uUhp.y / max(1e-9, p.z);
    return vec2(uCenter.x + k * p.x, uUhp.x - k);
  }
  if (uChart == 4) {
    float c = inversesqrt(1.0 + p.y * p.y);
    k = uUhp.y * c;
    float bx = asinh(p.x * c), by = atan(p.y);
    return uSize.y > uSize.x
      ? vec2(uCenter.x - uUhp.y * by, uCenter.y - uUhp.y * bx)
      : vec2(uCenter.x + uUhp.y * bx, uCenter.y - uUhp.y * by);
  }
  if (uChart == 2) {
    float z = max(1.0, p.z);
    float invZ = 1.0 / z;
    k = (uRpx * invZ) / sqrt(z);
    return vec2(uCenter.x + uRpx * p.x * invZ, uCenter.y - uRpx * p.y * invZ);
  }
  if (uChart == 5) {
    if (isStrip() || isRing()) {
      vec2 at = radialFromQ(p), two = radialUnits(p).xy;
      k = uRpx * sqrt(two.x * two.y);
      return vec2(uCenter.x + uRpx * at.x, uCenter.y - uRpx * at.y);
    }
    // (a radial view: the point's own direction, at the radius f(rho); k is what an area takes, as Klein's is)
    float sh = length(p.xy);
    if (sh < 1e-6) {
      k = uRpx * radialDr(0.0);
      return vec2(uCenter.x + k * p.x, uCenter.y - k * p.y);
    }
    float rho = asinh(sh);
    float kt = uRpx * min(64.0, radialR(rho)) / sh;
    k = sqrt(kt * uRpx * radialDr(rho));
    return vec2(uCenter.x + kt * p.x, uCenter.y - kt * p.y);
  }
  k = uRpx / max(1e-4, 1.0 + p.z);
  return vec2(uCenter.x + k * p.x, uCenter.y - k * p.y);
}`;

const RIBBON_COMMON_VS_HEAD = `${GLSL_HEAD}
${CHART_RIM_UNIFORMS}uniform float uRib2;
uniform float uWmax;
uniform vec2 uPass;
uniform float uThin;
uniform vec2 uFadeZ;
`;

// Past 16 times: how far a place of the picture is from a line of the plane, by its sinh, less than nothing on the side that
// the line's normal n points away from; and for a point X of the rim in the place of n less its height over X's horocycle.
// m: n as the painter tells it (hyp-deep-zoom.js, writeDeepNormal), far inside as it is, and by the rim n.x, n.z - n.y and
// n.z + n.y: times z + y and z - y of the place they stay as small as what they come to. (y n.y - z n.z does not: in the
// middle of the disc at 40 times and more it had no px left, and the edges of the woven bands were torn.)
const DEEP_BESIDE_GLSL = `
bool farInside() { return abs(uDeepAxis.z - 2.0) < 0.5; }
vec3 deepNormal(vec3 m) { return farInside() ? m : vec3(m.x, 0.5 * (m.z - m.y), 0.5 * (m.z + m.y)); }
float deepBeside(vec2 css, vec3 m) {
  vec3 q = deepScreenToQPic(css, uSize);
  if (farInside()) return m.x * q.x + m.y * q.y - m.z * q.z;
  float most = q.z + abs(q.y), least = (1.0 + q.x * q.x) / most;
  return m.x * q.x - 0.5 * (q.y > 0.0 ? m.y * most + m.z * least : m.y * least + m.z * most);
}
// … and how many px the unit has there the way that this grows, where it grows by so much a unit. (Klein's chart by its rim
// has two scales at a place: there it is seen by the pixels beside this one)
float deepPxAlong(vec2 css, vec3 m, float byUnit) {
  if (abs(uDeepAxis.z - 3.0) > 0.5) return deepPxPerUnitAt(css, uSize);
  vec2 e = vec2(1.0, 0.0);
  return byUnit / max(1e-9, 0.5 * length(vec2(deepBeside(css + e, m) - deepBeside(css - e, m), deepBeside(css + e.yx, m) - deepBeside(css - e.yx, m))));
}`;

// How far a pixel lies, px, beyond where deepBeside is -s: a funnel's cuff (s = 0), one of the levels past it, or a horocycle
// (s = 1). deepLook, once for the pixel, has deepBeside and the px of a unit there, a px further in and a px along the rim. Of
// the two something is made that is nothing on the line and as even as a square up to the rim, and by how much it grows from
// place to place tells the px. (By the distance times the px of a unit, all lines lay in the last px before the rim.)
const DEEP_BEYOND_GLSL = `
vec3 deepUnit, deepBy;
void deepLook(vec2 css, vec3 m) {
  // (a pixel that the rim runs through goes by what is just within it)
  vec2 n = uDeepAxis.xy, a = css - n * max(0.0, 0.5 + deepDistRimAt(css, uSize)), b = a - n, c = a + vec2(n.y, -n.x);
  deepUnit = vec3(deepPxPerUnitAt(a, uSize), deepPxPerUnitAt(b, uSize), deepPxPerUnitAt(c, uSize));
  deepBy = deepUnit * vec3(deepBeside(a, m), deepBeside(b, m), deepBeside(c, m));
}
float deepBeyond(float s) {
  vec3 past = s > 0.0 ? -deepBy * abs(deepBy) - s * s * deepUnit * deepUnit : -deepBy;
  return past.x / max(1e-9, length(past.yz - past.x));
}`;

/**
 * By the rim of the half-plane and of the band the copies of a print go out by how large they are there. uSmall: how many px the plane's unit has where they are gone, and where they are whole, and the same of the dark lines round them, which go
 * before them; nought in a picture whose ground has no light of the print's for them (chain-gl-rim.js, smallOf).
 */
const SMALL_GLSL = `
uniform vec4 uSmall;
float wholeAt(float k) { return uSmall.y > uSmall.x ? smoothstep(uSmall.x, uSmall.y, k) : 1.0; }
float linedAt(float k) { return uSmall.w > uSmall.z ? smoothstep(uSmall.z, uSmall.w, k) : 1.0; }`;
/** ... and so many px the unit has at the place `css` of these two charts, for what goes by the pixel (after CHART_RIM_UNIFORMS). */
const STRAIGHT_SCALE_GLSL = `
float straightScale(vec2 css) {
  if (uDeepAxis.z > 0.5) return deepPxPerUnitAt(css, uSize);
  return uChart == 1 ? uUhp.x - css.y : uUhp.y * cos((uSize.y > uSize.x ? css.x - uCenter.x : css.y - uCenter.y) / uUhp.y);
}`;

/**
 * uPen: how wide a px is that a band, a line or its border is held to: so much of the plane's unit, and so many px of the picture (chain-gl-layers.js, px). uLinePen: the same of one that a line has at the
 * least, and pales below, and of the lines of a funnel: a px of the picture itself, but in a finer part of a picture that the Surface wears (disc.js, setPart) as wide as that picture has it. (Until Fri 25 Dec 2026 the faint outlines
 * under the Commas were half as wide in it, and the line at a funnel's waist went from thick to a hair as the part came)
 */
export const RIBBON_WIDTH_GLSL = `
uniform vec2 uPen;
uniform vec2 uLinePen;${SMALL_GLSL}
void ribbonWidthAndVis(float kWidth, float zRef, out float halfW, out float aaPad, out float vis) {
  float w0 = uRib2 * kWidth, pen = uPen.x * kWidth + uPen.y, least = uLinePen.x * kWidth + uLinePen.y;
  float w = max((uThin > 2.5 ? 0.8 : 0.5) * least, min(w0, uWmax * pen));
  float add = max(uPass.x * pen, w * uPass.y);
  if (uThin > 0.5 && uThin < 1.5) add = max(w * uPass.y, min(uPass.x * pen, 0.55 * w0));
  halfW = 0.5 * (w + add);
  aaPad = halfW + 1.0 / uDpr;
  float thinFade = uThin > 2.5 ? min(1.0, max(0.2, w0 / least) / 0.8) : (uThin > 0.5 ? min(1.0, w0 / (0.5 * least)) : 1.0);
  float edgeFade = (uChart != 1 && uChart != 3 && uChart != 4 && uFadeZ.y > uFadeZ.x) ? (1.0 - smoothstep(uFadeZ.x, uFadeZ.y, zRef)) : 1.0;
  // (uThin: 1 is a band's border and 3 a line by itself, round a stone or a piece, chain-gl-ribbons.js)
  vis = smoothstep(1.05, 1.28, kWidth) * thinFade * edgeFade * (uThin > 2.5 || (uThin > 0.5 && uThin < 1.5) ? linedAt(kWidth) : wholeAt(kWidth));
}`;

/**
 * How far out the place p is, by its third coordinate on the disc: what goes out copy by copy goes by it. For the programs that lay a place of the plane, after PROJ_GLSL. (The fill of a cusp has the widths above for the lines in it, pixel by
 * pixel, and lays no place. With this among them no card built that program, on Mon 28 Dec 2026, and without it the whole pattern was the 2D painter's.)
 */
export const OUT_AT_GLSL = `
float outAt(vec3 p) {
  if (uDeepAxis.z < 0.5 || !(uFadeZ.y > uFadeZ.x)) return p.z;
  float k;
  proj(p, k);
  return deepOut(k);
}`;

/**
 * How many px the plane's unit has across a ribbon or a line at a corner of its strip: p the place of the plane, P where it stands on the screen, bn the way across there, k the scale that proj tells. In Klein's disc and in a
 * radial view a unit has one scale along the radius and another across it, as it has two in the geodesic strip, and a line the one that its normal makes of the two. (Both the ribbons and the lines of the sheets, chain-gl-sheets.js, go by it. Each had it for itself
 * until Fri 25 Dec 2026, and in both every line of Klein's disc was gone past 16 times: in the deep camera's window uRpx is 1)
 */
export const ACROSS_PX_GLSL = `
float acrossPx(vec3 p, vec2 P, vec2 bn, float k) {
  if (uChart == 2 && uDeepAxis.z > 0.5) return deepKleinAcross(P, uSize, bn, k);
  if (uChart == 2) {
    float invZ = 1.0 / max(1.0, p.z);
    vec2 q = p.xy * invZ;
    float qt = q.x * bn.y + q.y * bn.x;
    return (uRpx * invZ) * sqrt(invZ * invZ + qt * qt);
  }
  if (uChart == 5) {
    vec4 at = radialUnits(p);
    float bnr = dot(bn, vec2(at.z, -at.w));
    return uRpx * sqrt(at.x * at.x * bnr * bnr + at.y * at.y * (1.0 - bnr * bnr));
  }
  return k;
}`;

// (in a radial view a unit has one scale along the radius and another across it. radialWay: at the place q the two, in the
//  rim's radii, and the unit way straight off the line with the normal n, told by its part along the radius and across it.
//  So many units off the line are so many px as the two scales make of that way. The geodesic strip's two are off its own line and along that.)
const RADIAL_WAY_GLSL = RADIAL_UNITS_GLSL + `
vec4 radialWay(vec3 q, vec3 n) {
  if (isRing()) return vec4(radialUnits(q).xy, 1.0, 0.0);     // (which has one scale, whichever way)
  if (isStrip()) {
    float c = sqrt(1.0 + q.y * q.y);
    vec2 w = vec2(n.y * c + (n.x * q.x - n.z * q.z) * q.y / c, (n.x * q.z - n.z * q.x) / c);
    return vec4(radialUnits(q).xy, w / max(1e-9, length(w)));
  }
  float sh = length(q.xy), rho = asinh(sh), ka = radialDr(rho), kb = sh > 1e-5 ? radialR(rho) / sh : ka;
  vec2 e = sh > 1e-5 ? q.xy / sh : vec2(1.0, 0.0), w = vec2(dot(n.xy, e) * q.z - n.z * sh, n.y * e.x - n.x * e.y);
  return vec4(ka, kb, w / max(1e-9, length(w)));
}`;
// (after RADIAL_GLSL, which HYP_EDGE_FADE_GLSL brings)
const FUNNEL_DIST_GLSL = BAND_W_GLSL + RADIAL_WAY_GLSL + `
float funnelDist(vec2 uv, vec3 n, float s) {
  if (uChart == 5) {
    vec3 q = radialToQ(uv);
    vec4 way = radialWay(q, n);
    return (asinh(n.z * q.z - dot(n.xy, q.xy)) - asinh(s)) / length(way.zw / way.xy);
  }
  if (uChart == 1 || uChart == 4) {
    float a = n.z - n.y;
    float b = n.z + n.y;
    float Q = a * dot(uv, uv) - 2.0 * n.x * uv.x - 2.0 * s * uv.y + b;
    float denom = length(vec2(a * uv.x - n.x, a * uv.y - s)) + sqrt(1.0 + s * s);
    return Q / denom;
  }
  if (uChart == 2) {
    float L = n.z - dot(n.xy, uv);
    float r2 = dot(uv, uv);
    float isLevel = step(1e-6, s);
    float d0 = L / max(1e-6, length(n.xy));
    float F = L >= 0.0 ? (L * L - s * s * (1.0 - r2)) : (-L * L - s * s * max(0.0, 1.0 - r2));
    float ds = F / (2.0 * max(1e-5, length(s * s * uv - abs(L) * n.xy)));
    return mix(d0, ds, isLevel);
  }
  float q = n.z + s;
  float r2 = dot(uv, uv);
  float F = q * r2 - 2.0 * dot(n.xy, uv) + (n.z - s);
  float denom = length(q * uv - n.xy) + sqrt(1.0 + s * s);
  return F / denom;
}`;

export const GROUND_VS = QUAD_VS;

export const GROUND_FS = `${GLSL_HEAD}uniform vec2 uInvPxScale;
${CHART_RIM_UNIFORMS}uniform float uOpaqueRim;
uniform vec3 uGround;
uniform vec3 uRound;   // what the print adds to the ground's light where its copies are too small to be told apart (chain-gl-rim.js)
uniform vec4 uPast;    // which part of it the list has at a place: listedAt's three (0: the ground has nothing of it); and does this go into a picture that keeps light?
uniform vec2 uFadeZ;   // … from where to where it is let go
uniform int uByCopy;   // … and is that by how far off its copy's middle is, as bands are? 0: by the pixel's own place, as fills are
uniform vec4 uRadial;  // (radial-chart.js: of a tube's ring, whose number is ${RING}, the last is its hole's radius)
out vec4 o;
${SHUTTER_LIGHT_GLSL}${LISTED_GLSL}${SMALL_GLSL}${STRAIGHT_SCALE_GLSL}
// By the disc's rim the ground has the light of what is missing there of the print, and by that of the half-plane and of the band.
vec3 groundAt(vec2 pos) {
  if (!(uPast.z > 0.0)) return uGround;
  vec2 dd = (pos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.99999), there = uSmall.y > uSmall.x ? wholeAt(straightScale(pos)) : listedAt(uDeepAxis.z > 0.5 ? deepOut(deepPxPerUnitAt(pos, uSize)) : (1.0 + r2) / (1.0 - r2), uPast.xyz, uFadeZ, uByCopy > 0);
  if (there >= 1.0) return uGround;
  vec3 more = uRound * (1.0 - there);
  return uPast.w > 0.5 ? max(uGround + more, vec3(0.0)) : lightOut(lightIn(uGround) + more);
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  if (uChart == 3) {
    o = vec4(uGround, 1.0);
    return;
  }
  float bandD = abs(uSize.y > uSize.x ? (pos.x - uCenter.x) : (pos.y - uCenter.y)) - 1.57079632679 * uUhp.y;
  // (a window deep in a zoom has a rim of its own. Until Fri 25 Dec 2026 its ground was a disc of one px, and past 16 times the pane's black turned to the page's dark grey)
  float d = uDeepAxis.z > 0.5 ? deepDistRimAt(pos, uSize) : uChart == 1 ? (pos.y - uUhp.x) : uChart == 4 ? bandD : (length(pos - uCenter) - uRpx);
  if (uChart == 5 && uRadial.x > ${RING}.0 - 0.5) d = max(d, uRadial.w * uRpx - length(pos - uCenter));
  if (uChart != 1 && uChart != 4 && uOpaqueRim > 0.5) {
    float padRim = 4.0 / max(1.0, uDpr);
    if (d > padRim) discard;
    o = vec4(groundAt(pos), 1.0);
    return;
  }
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  if (cov <= 0.002) discard;
  o = vec4(groundAt(pos) * cov, cov);
}`;

// A corner of a strip laid along an outline (chain-gl-geom.js, buildStripData), for the ribbons and for the fields below:
// what it is told; the ways u1 and u2 of the two pieces that meet in it; and, once sumN is the sum of their normals, the
// way the strip's edge goes out there (bn), and how much further than along a straight piece (miter).
const STRIP_IN_GLSL = `layout(location=0) in vec3 aPrev;
layout(location=1) in vec3 aCurr;
layout(location=2) in vec3 aNext;
layout(location=3) in vec3 aMeta;
layout(location=4) in vec3 aT0;
layout(location=5) in vec3 aT1;
layout(location=6) in vec3 aT2;
`, STRIP_WAYS_GLSL = `  vec2 d1 = PCurr - PPrev, d2 = PNext - PCurr;
  float l1 = length(d1), l2 = length(d2);
  vec2 u1 = l1 > 1e-4 ? d1 / l1 : (l2 > 1e-4 ? d2 / l2 : vec2(1.0, 0.0));
  vec2 u2 = l2 > 1e-4 ? d2 / l2 : u1;
  if (aMeta.y < -0.5) u1 = u2;
  else if (aMeta.y > 0.5) u2 = u1;
`, STRIP_MITER_GLSL = `  float ln = length(sumN);
  vec2 bn = ln > 1e-4 ? sumN / ln : n1;
  float miter = min(1.8, 1.0 / max(0.35, dot(bn, n1)));
`;

export const RIBBON_VS = `${RIBBON_COMMON_VS_HEAD}${STRIP_IN_GLSL}uniform vec3 uCenterPt;
out float vAcrossPx;
out float vCapPx;
out float vHalfW;
out float vVis;
out vec2 vCssPos;
${PROJ_GLSL}${NDC_GLSL}${ACROSS_PX_GLSL}${RIBBON_WIDTH_GLSL}${OUT_AT_GLSL}
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  vec3 pCurr = T * aCurr;
  float kPrev, kCurr, kNext;
  vec2 PPrev = proj(T * aPrev, kPrev);
  vec2 PCurr = proj(pCurr, kCurr);
  vec2 PNext = proj(T * aNext, kNext);

${STRIP_WAYS_GLSL}
  vec2 n1 = vec2(-u1.y, u1.x), n2 = vec2(-u2.y, u2.x);
  vec2 sumN = n1 + n2;
${STRIP_MITER_GLSL}
  float halfW, aaPad;
  ribbonWidthAndVis(acrossPx(pCurr, PCurr, bn, kCurr), outAt(T * uCenterPt), halfW, aaPad, vVis);
  vec2 tangent = aMeta.y > 0.5 ? u2 : u1;
  vec2 pos = PCurr + bn * (aMeta.x * aaPad * miter) + tangent * (aMeta.z * aaPad);

  vAcrossPx = aMeta.x * aaPad;
  vCapPx = aMeta.z * aaPad;
  vHalfW = halfW;
  vCssPos = pos;
  gl_Position = toNdc(pos, uSize);
}`;

const ribbonOrDotFS = (inDecl, distExpr) => `${GLSL_HEAD}${inDecl}
in float vHalfW;
in float vVis;
in vec2 vCssPos;
${CHART_RIM_UNIFORMS}uniform vec4 uColor;
out vec4 o;
${CHART_RIM_COV_GLSL}
void main() {
  if (vVis <= 0.002) discard;
  float d = ${distExpr} - vHalfW;
  float a = clamp(0.5 - d * uDpr, 0.0, 1.0) * chartRimCov(vCssPos) * uColor.a * vVis;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

export const RIBBON_FS = ribbonOrDotFS('in float vAcrossPx;\nin float vCapPx;', 'length(vec2(vCapPx, vAcrossPx))');

export const DOT_VS = `${RIBBON_COMMON_VS_HEAD}layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 aT0;
layout(location=2) in vec3 aT1;
layout(location=3) in vec3 aT2;
uniform vec3 uPt;
out vec2 vLocalPx;
out float vHalfW;
out float vVis;
out vec2 vCssPos;
${PROJ_GLSL}${NDC_GLSL}${RIBBON_WIDTH_GLSL}${OUT_AT_GLSL}
void main() {
  vec3 p = mat3(aT0, aT1, aT2) * uPt;
  float k, halfW, aaPad;
  vec2 P = proj(p, k);
  ribbonWidthAndVis(k, outAt(p), halfW, aaPad, vVis);
  vec2 off = aCorner * aaPad;
  vec2 pos = P + off;
  vLocalPx = off;
  vHalfW = halfW;
  vCssPos = pos;
  gl_Position = toNdc(pos, uSize);
}`;

export const DOT_FS = ribbonOrDotFS('in vec2 vLocalPx;', 'length(vLocalPx)');

// ---- The bands' field (domain-gl.js, bakeField): for a picture of the disc, how far each place lies from the middle
// line of a band, in the plane's own unit. The strips are the ribbons' own, as wide as the field is wanted (uReach);
// the nearest of them is kept by blending with MIN, and each feature writes one channel (the colour mask). What the
// distance is measured to is the piece of the line the strip was laid along, from vA to vB (the last corner of a
// triangle says which), and not a place carried across the strip: in a bend the two triangles of a piece carry it
// differently, and a thin band came out in beads.
const bandFieldVS = (inputs, main) => `${GLSL_HEAD}${inputs}
${CHART_RIM_UNIFORMS}uniform float uReach;
out vec2 vAt;
flat out vec2 vA;
flat out vec2 vB;
flat out float vCopy;
${PROJ_GLSL}${NDC_GLSL}
void lay(vec2 pos, vec2 a, vec2 b) {
  vCopy = float(gl_InstanceID);
  vAt = (pos - uCenter) / uRpx;
  vA = (a - uCenter) / uRpx;
  vB = (b - uCenter) / uRpx;
  gl_Position = toNdc(pos, uSize);
}
// (half as much again and two pixels: towards the middle of the disc the unit is larger)
float wideAt(float k) { return 1.5 * uReach * k + 2.0; }
void main() {
${main}}`;

export const BAND_FIELD_VS = bandFieldVS(STRIP_IN_GLSL, `  mat3 T = mat3(aT0, aT1, aT2);
  float kPrev, kCurr, kNext;
  vec2 PPrev = proj(T * aPrev, kPrev), PCurr = proj(T * aCurr, kCurr), PNext = proj(T * aNext, kNext);
${STRIP_WAYS_GLSL}  vec2 n1 = vec2(-u1.y, u1.x), sumN = n1 + vec2(-u2.y, u2.x);
${STRIP_MITER_GLSL}  lay(PCurr + (bn * (aMeta.x * miter) + (aMeta.y > 0.5 ? u2 : u1) * aMeta.z) * wideAt(kCurr), PPrev, PCurr);
`);

export const BAND_FIELD_DOT_VS = bandFieldVS(`layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 aT0;
layout(location=2) in vec3 aT1;
layout(location=3) in vec3 aT2;
uniform vec3 uPt;
`, `  float k;
  vec2 P = proj(mat3(aT0, aT1, aT2) * uPt, k);
  lay(P + aCorner * wideAt(k), P, P);
`);

const FIELD_FS_HEAD = `${GLSL_HEAD}in vec2 vAt;
flat in vec2 vA;
flat in vec2 vB;
out vec4 o;
`, FIELD_FOOT_GLSL = `  vec2 ab = vB - vA;
  vec2 foot = vA + ab * clamp(dot(vAt - vA, ab) / max(1e-12, dot(ab, ab)), 0.0, 1.0);
  float r2 = (1.0 - dot(vAt, vAt)) * (1.0 - dot(foot, foot));
  if (r2 <= 1e-9) discard;
  float d = 2.0 * asinh(length(vAt - foot) / sqrt(r2));
`;

export const BAND_FIELD_FS = `${FIELD_FS_HEAD}void main() {
${FIELD_FOOT_GLSL}  o = vec4(d);
}`;

// ---- The thin lines' field (domain-gl.js, bakeLines), by the same strips: of the line nearest to each place the way to it and
// its own way there, and not how far it is. A line is thinner than a texel wherever the half-plane shows the domain large. How
// far it is has a kink on the line itself, and between two texels it never came down to nothing: the line fell into beads. By the
// two ways a pixel between the texels has the line itself (domain-gl-shaders.js, lineOff). The nearest line is kept by the depth.
// A second pass with an ink lays there the inks of all lines that lie on that one, within uNear (two neighbours' outlines lie on
// each other), as they are painted: each copy of a line once, however often its strip comes over the place in a bend. (Until Mon
// 28 Dec 2026 a line as far off on the other side was laid as well, and a bend's own twice: where outlines meet they had dark dots.)
export const LINE_FIELD_FS = `${FIELD_FS_HEAD}uniform vec4 uInk;
uniform float uNear, uTurn;     // … and the line's number among those that are laid
uniform highp sampler2D uWay;   // the way to the nearest line, as the first pass has kept it
flat in float vCopy;
void main() {
${FIELD_FOOT_GLSL}  gl_FragDepth = clamp(d, 0.0, 1.0);
  o = vec4(foot - vAt, ab / max(1e-9, length(ab)));
  if (uInk.a > 0.0) {
    if (2.0 * length(o.xy - texelFetch(uWay, ivec2(gl_FragCoord.xy), 0).xy) > uNear * (1.0 - dot(foot, foot))) discard;
    gl_FragDepth = 1.0 - (4096.0 * uTurn + vCopy + 1.0) / 1048576.0;
    o = uInk;
  }
}`;

// Past 16 times: how much of a line, and of a mark on the disc and on Klein's chart, is left at a place by the rim, as below (hyp-deep-zoom.js, LINES_FADE, lowBy). low: 1 over how high the place lies in the camera's half-plane
const DEEP_LIT_GLSL = `
float deepLow(vec3 q) { return q.y > 0.0 ? (1.0 + q.x * q.x) / (q.z + q.y) : q.z - q.y; }
float deepLit(float low) {
  if (abs(uDeepAxis.z - 2.0) < 0.5) return 1.0;
  low *= uDeepAxis.w;
  return 1.0 - (abs(uDeepAxis.z - 3.0) < 0.5 ? smoothstep(${LINES_FADE_KLEIN[0].toFixed(2)}, ${LINES_FADE_KLEIN[1].toFixed(2)}, low) : smoothstep(${LINES_FADE[0].toFixed(2)}, ${LINES_FADE[1].toFixed(2)}, low));
}`;

export const CONE_VS = `${GLSL_HEAD}layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aDot;
layout(location=2) in vec4 aFill;
layout(location=3) in vec4 aStroke;
layout(location=4) in vec2 aShape;
uniform vec2 uSize;
uniform float uDpr;
out vec2 vLocalPx;
out float vRad;
out float vStrokeW;
out vec2 vCssPos;
out vec4 vFill;
out vec4 vStroke;
out vec2 vShape;
${NDC_GLSL}
void main() {
  float pad = 1.3 * aDot.z + aDot.w + 1.0 / uDpr;
  vec2 off = aCorner * pad;
  vec2 pos = aDot.xy + off;
  vLocalPx = off;
  vRad = aDot.z;
  vStrokeW = aDot.w;
  vCssPos = pos;
  vFill = aFill;
  vStroke = aStroke;
  vShape = aShape;
  gl_Position = toNdc(pos, uSize);
}`;

export const CONE_FS = `${GLSL_HEAD}in vec2 vLocalPx;
in float vRad;
in float vStrokeW;
in vec2 vCssPos;
in vec4 vFill;
in vec4 vStroke;
in vec2 vShape;
${CHART_RIM_UNIFORMS}uniform float uClipRim;
uniform vec2 uFadeZ;
out vec4 o;
${CHART_RIM_COV_GLSL}${HYP_EDGE_FADE_GLSL}${DEEP_LIT_GLSL}
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
  return length(pa - ba * h);
}
float outside(vec2 p) {
  float n = vShape.x;
  if (n < -0.5) {
    vec2 u = vec2(cos(vShape.y), sin(vShape.y)), lp = vec2(dot(p, u), abs(dot(p, vec2(-u.y, u.x))));
    vec2 a = vec2(0.58 * vRad, 0.0), b = vec2(-0.46 * vRad, 0.44 * vRad), c = vec2(-0.20 * vRad, 0.0);
    float d = min(sdSeg(lp, a, b), sdSeg(lp, b, c));
    vec2 ba = b - a, cb = c - b, pa = lp - a, pb = lp - b;
    bool inside = (ba.x * pa.y - ba.y * pa.x) > 0.0 && (cb.x * pb.y - cb.y * pb.x) > 0.0;
    return inside ? -d : d;
  }
  if (n < 1.5) return length(p) - vRad;
  if (n < 2.5) {
    vec2 u = vec2(cos(vShape.y), sin(vShape.y));
    float s = dot(p, u), h = abs(dot(p, vec2(-u.y, u.x))), a1 = 1.25 * vRad, w = 0.95 * vRad;
    float f = h - 0.5 * w * (1.0 - (s * s) / (a1 * a1)), g = w * s / (a1 * a1);
    return f / sqrt(1.0 + g * g);
  }
  if (n >= 9.5) {
    float r = length(p);
    return max(r - 1.12 * vRad, 0.62 * vRad - r);
  }
  float rr = vRad * (n < 3.5 ? 1.25 : 1.08), seg = 6.28318530718 / n;
  float b = mod(atan(p.y, p.x) - vShape.y, seg) - 0.5 * seg;
  return length(p) * cos(b) - rr * cos(3.14159265359 / n);
}
void main() {
  float dist = outside(vLocalPx) + vRad;
  float rimCov = uClipRim < 0.5 ? 1.0 : chartRimCov(vCssPos);
  if (rimCov <= 0.002) discard;
  float fillCov = clamp(0.5 - (dist - vRad) * uDpr, 0.0, 1.0) * vFill.a;
  vec4 outC = vec4(vFill.rgb * fillCov, fillCov);
  if (vStrokeW > 0.01 && vStroke.a > 0.01) {
    float sCov = clamp(0.5 - (abs(dist - vRad) - 0.5 * vStrokeW) * uDpr, 0.0, 1.0) * vStroke.a;
    outC = vec4(vStroke.rgb * sCov, sCov) + outC * (1.0 - sCov);
  }
  // (toward the rim no mark is seen below 16 times: past that they came in all at once, a row of white ones. The dots of the cusps, which stand on the rim itself, are the pane's: disc-paint-2d.js, paintCusps)
  float lit = uDeepAxis.z > 0.5 && (uChart == 0 || uChart == 2) ? deepLit(deepLow(deepScreenToQPic(vCssPos, uSize))) : 1.0;
  outC *= rimCov * hypEdgeFade() * lit;
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

export const FUNNEL_VS = `${GLSL_HEAD}layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aNorm;
layout(location=2) in vec4 aCol;
layout(location=3) in vec4 aMeta;
layout(location=4) in vec4 aTint;
${CHART_RIM_UNIFORMS}${RADIAL_GLSL}
out vec2 vUv;
out vec2 vCssPos;
out vec4 vNorm;
out vec4 vCol;
out vec4 vMeta;
out vec4 vTint;
${NDC_GLSL}
void main() {
  vec2 uv, pos;
  if (uDeepAxis.z > 0.5) {
    // (past 16 times the square of the window that holds what is seen of it: chain-gl-layers.js)
    pos = clamp(vec2(aCol.w, aMeta.z) + aMeta.w * aCorner, vec2(0.0), uSize);
    uv = vec2(0.0);
  } else if (uChart == 1) {
    float a = aNorm.z - aNorm.y;
    if (a < -1e-4) {
      float padPx = 3.5 + 1.0 / uDpr;
      float cxPx = uCenter.x + uUhp.y * (aNorm.x / a), rPx = uUhp.y * (-1.0 / a);
      vec2 lo = max(vec2(0.0), vec2(cxPx - rPx - padPx, uUhp.x - rPx - padPx));
      vec2 hi = max(lo, min(uSize, vec2(cxPx + rPx + padPx, uUhp.x + padPx)));
      pos = mix(lo, hi, 0.5 * aCorner + 0.5);
    } else {
      pos = mix(vec2(0.0), uSize, 0.5 * aCorner + 0.5);
    }
    uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
  } else if (uChart == 4) {
    // (the box of the cap that the line cuts off at one edge of the strip; the whole picture where it cuts off none, or
    // the funnel is the other side of it)
    vec3 n = vec3(aNorm.y, -aNorm.x, aNorm.z);
    vec2 lo = vec2(0.0), hi = uSize;
    if (n.z < 0.0 && abs(n.y) > 1.0001) {
      float padPx = 3.5 + 1.0 / uDpr, xc = atanh(clamp(n.x / n.z, -0.999999, 0.999999)), w = atanh(min(0.999999, 1.0 / abs(n.y))) + 0.01;
      float yc = asin(sqrt(max(0.0, 1.0 - 1.0 / (n.y * n.y))));
      if (uSize.y > uSize.x) {
        lo.y = uCenter.y - uUhp.y * (xc + w) - padPx;
        hi.y = uCenter.y - uUhp.y * (xc - w) + padPx;
        if (n.y < 0.0) hi.x = uCenter.x - uUhp.y * yc + padPx; else lo.x = uCenter.x + uUhp.y * yc - padPx;
      } else {
        lo.x = uCenter.x + uUhp.y * (xc - w) - padPx;
        hi.x = uCenter.x + uUhp.y * (xc + w) + padPx;
        if (n.y < 0.0) hi.y = uCenter.y - uUhp.y * yc + padPx; else lo.y = uCenter.y + uUhp.y * yc - padPx;
      }
      lo = clamp(lo, vec2(0.0), uSize);
      hi = max(lo, min(hi, uSize));
    }
    pos = mix(lo, hi, 0.5 * aCorner + 0.5);
    uv = vec2(0.0);
  } else if (uChart == 5) {
    // (a radial view: the whole round, or, where the middle lies on the pattern's side of the cuff, the box that is turned
    //  toward the funnel. The cuff comes as near the middle as asinh |n z| and runs out at the angle acos(|n z| / |n xy|)
    //  to either side of that way: in between it comes no nearer than the lesser of the two, but for a few hundredths)
    float pad = (3.5 + 1.0 / uDpr) / uRpx, h = length(aNorm.xy);
    // (of a tube's ring the end that flares out to the rim has the whole round, and the one that flares in to the hole what is within the waist)
    vec2 c = aCorner * ((isRing() && aNorm.y > 0.0 ? exp(-1.57079633 * uRadial.z) : 1.0) + pad);
    // (the strip has no round. Its line lies level, and the end has all of the picture on its own side of it; while Play turns the surface about a point of the line, all of it)
    if (isStrip()) {
      vec2 lo = vec2(0.0), hi = uSize;
      if (abs(aNorm.x) + abs(aNorm.z) < 1e-5 * abs(aNorm.y)) {
        float px = pad * uRpx;
        if (uRadial.w > 0.5) { if (aNorm.y < 0.0) hi.x = clamp(uCenter.x + px, 0.0, uSize.x); else lo.x = clamp(uCenter.x - px, 0.0, uSize.x); }
        else if (aNorm.y < 0.0) hi.y = clamp(uCenter.y + px, 0.0, uSize.y);
        else lo.y = clamp(uCenter.y - px, 0.0, uSize.y);
      }
      c = (mix(lo, hi, 0.5 * aCorner + 0.5) - uCenter) * vec2(1.0, -1.0) / uRpx;
    }
    else if (aNorm.z < 0.0 && !isRing()) {
      float out0 = min(radialR(asinh(-aNorm.z)), -aNorm.z / h) - 0.05 - pad, wide = aNorm.z > -0.05 ? 1.0 : sqrt(max(0.0, 1.0 - aNorm.z * aNorm.z / (h * h))) + 0.05;
      vec2 u = -aNorm.xy / h, b = vec2(mix(min(1.0, out0), 1.0 + pad, 0.5 * aCorner.x + 0.5), aCorner.y * min(1.0, wide) + aCorner.y * pad);
      c = u * b.x + vec2(-u.y, u.x) * b.y;
    }
    uv = c;
    pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
  } else {
    float pad = (3.5 + 1.0 / uDpr) / uRpx;
    vec2 lo = vec2(-1.0 - pad), hi = vec2(1.0 + pad);
    if (uChart == 2) {
      if (aNorm.z < 0.0) {
        float h2 = max(1e-8, dot(aNorm.xy, aNorm.xy));
        float sRad = sqrt(max(0.0, h2 - aNorm.z * aNorm.z));
        vec2 mid = (aNorm.z / h2) * aNorm.xy, halfT = (sRad / h2) * vec2(-aNorm.y, aNorm.x);
        vec2 e1 = mid + halfT, e2 = mid - halfT;
        vec2 cLo = min(e1, e2), cHi = max(e1, e2);
        if (aNorm.x <= aNorm.z) cHi.x = 1.0;
        if (-aNorm.x <= aNorm.z) cLo.x = -1.0;
        if (aNorm.y <= aNorm.z) cHi.y = 1.0;
        if (-aNorm.y <= aNorm.z) cLo.y = -1.0;
        lo = max(lo, cLo - vec2(pad));
        hi = max(lo, min(hi, cHi + vec2(pad)));
      }
    } else if (aNorm.z < -1e-4) {
      vec2 C = aNorm.xy / aNorm.z;
      float Rc = -1.0 / aNorm.z;
      lo = max(lo, C - vec2(Rc + pad));
      hi = min(hi, C + vec2(Rc + pad));
    }
    uv = mix(lo, hi, 0.5 * aCorner + 0.5);
    pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
  }
  vUv = uv; vCssPos = pos; vNorm = aNorm; vCol = aCol; vMeta = aMeta; vTint = aTint;
  gl_Position = toNdc(pos, uSize);
}`;

const funnelFsHead = (extraIn, extraUniform) => `${GLSL_HEAD}in vec2 vUv;
in vec2 vCssPos;
in vec4 vNorm;
in vec4 vCol;
in vec4 vMeta;
${extraIn}${CHART_RIM_UNIFORMS}${extraUniform}uniform vec2 uFadeZ;
uniform vec2 uLinePen;
out vec4 o;
${CHART_RIM_COV_GLSL}${HYP_EDGE_FADE_GLSL}${FUNNEL_DIST_GLSL}${DEEP_BESIDE_GLSL}${DEEP_BEYOND_GLSL}
float linePen(vec2 uv) { float in2 = max(0.0, 1.0 - dot(uv, uv)); return uLinePen.y + (uLinePen.x > 0.0 ? uLinePen.x * uRpx * (uChart == 2 ? pow(in2, 0.75) : 0.5 * in2) : 0.0); }
// (a tube's ring ends at the hole's rim as well: an end that flares in to it lays its levels closer and closer there)
float rimOf(vec2 css) { float cov = chartRimCov(css); return uChart == 5 && isRing() ? cov * clamp(0.5 + (length(css - uCenter) - uRadial.w * uRpx) * uDpr, 0.0, 1.0) : cov; }
// How far the pixel lies beyond the cuff, px, or beyond the level that lies so far past it that s is the sinh of it.
float beyondPx(vec2 uv, float s) { return uDeepAxis.z > 0.5 ? deepBeyond(s) : funnelDist(uv, vNorm.xyz, s) * pxOfUv(uv); }`;

export const FUNNEL_FS = `${funnelFsHead('in vec4 vTint;\n', '')}
void main() {
  float rimCov = rimOf(vCssPos);
  if (rimCov <= 0.002) discard;
  vec2 uv = uChart == 4 ? bandW(vCssPos) : vUv;
  if (uDeepAxis.z > 0.5) deepLook(vCssPos, vNorm.xyz);
  float sd0Px = beyondPx(uv, 0.0), pen = linePen(uv);
  float areaCov = clamp(0.5 + sd0Px * uDpr, 0.0, 1.0);
  float fillA = vTint.a * areaCov;
  vec4 outC = vec4(vTint.rgb * fillA, fillA);
  if (vNorm.w > 0.5) {
    const float SINH_L[6] = float[6](0.521095305, 1.175201194, 2.129279455, 3.626860408, 6.050204481, 10.017874927);
    const float FADE_L[6] = float[6](1.0, 0.74, 0.5476, 0.405224, 0.29986576, 0.221900662);
    for (int j = 0; j < 6; j++) {
      float dPx = abs(beyondPx(uv, SINH_L[j]));
      float la = vMeta.y * FADE_L[j] * clamp(0.5 - (dPx - 0.5 * pen) * uDpr, 0.0, 1.0);
      outC = vec4(vCol.rgb * la, la) + outC * (1.0 - la);
    }
  }
  outC *= rimCov * hypEdgeFade();
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

export const FUNNEL_CUFF_FS = `${funnelFsHead('', 'uniform vec4 uHiCol;\n')}
void main() {
  float rimCov = rimOf(vCssPos);
  if (rimCov <= 0.002) discard;
  vec2 uv = uChart == 4 ? bandW(vCssPos) : vUv;
  if (uDeepAxis.z > 0.5) deepLook(vCssPos, vNorm.xyz);
  float d0Px = abs(beyondPx(uv, 0.0)), pen = linePen(uv);
  vec4 outC = vec4(0.0);
  if (vMeta.x > 0.5) {
    float hiCov = clamp(0.5 - (d0Px - 3.0 * pen) * uDpr, 0.0, 1.0) * uHiCol.a;
    outC = vec4(uHiCol.rgb * hiCov, hiCov);
  }
  float cuffCov = clamp(0.5 - (d0Px - 0.8 * pen) * uDpr, 0.0, 1.0);
  outC = vec4(vCol.rgb * cuffCov, cuffCov) + outC * (1.0 - cuffCov);
  outC *= rimCov * hypEdgeFade();
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

/** In so many strips a turn of a cusp may lie side by side, and so many lines between them (chain-gl-cusps.js, turnOf). */
export const CUSP_STRIPS = 12;

// The disc of a cusp, what lies up it from one of its horocycles on. aNorm: its null vector for that horocycle, and how long that is; aTint: its one ink; aCol: for one with strips, by what a place is told along
// the cusp's horocycles (chain-gl-cusps.js, putDisc; past 16 times aCol.w and aMeta are the square of the window that shows the disc).
export const CUSP_FILL_VS = `${GLSL_HEAD}layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aNorm;
layout(location=2) in vec4 aCol;
layout(location=3) in vec4 aMeta;
layout(location=4) in vec4 aTint;
${CHART_RIM_UNIFORMS}${RADIAL_GLSL}
out vec2 vUv;
out vec2 vCssPos;
flat out vec4 vNorm;
flat out vec3 vTurn;
flat out vec2 vFoot;
flat out vec4 vTint;
${NDC_GLSL}
void main() {
  vec2 uv, pos;
  if (uDeepAxis.z > 0.5) {
    pos = clamp(vec2(aCol.w, aMeta.z) + aMeta.w * aCorner, vec2(0.0), uSize);
    uv = vec2(0.0);
  } else if (uChart == 1) {
    float padPx = 2.0 / uDpr;
    float rx = uUhp.z * aNorm.x - uUhp.w * aNorm.y;
    float ry = uUhp.w * aNorm.x + uUhp.z * aNorm.y;
    float a = aNorm.z - ry;
    if (a > 1e-5) {
      float cxPx = uCenter.x + uUhp.y * (rx / a), rPx = uUhp.y / a;
      vec2 lo = max(vec2(0.0), vec2(cxPx - rPx - padPx, uUhp.x - 2.0 * rPx - padPx));
      vec2 hi = max(lo, min(uSize, vec2(cxPx + rPx + padPx, uUhp.x + padPx)));
      pos = mix(lo, hi, 0.5 * aCorner + 0.5);
    } else {
      float yPx = uUhp.x - uUhp.y * 0.5 * (aNorm.z + ry) + padPx;
      vec2 hi = max(vec2(0.0), min(uSize, vec2(uSize.x, yPx)));
      pos = mix(vec2(0.0), hi, 0.5 * aCorner + 0.5);
    }
    uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
  } else if (uChart == 4) {
    float padPx = 2.0 / uDpr;
    vec2 lo = vec2(0.0), hi = uSize;
    float ay = abs(aNorm.y);
    if (ay > 1e-4) {
      float xc = atanh(clamp(aNorm.x / max(1e-6, aNorm.z), -0.999999, 0.999999)), w = asinh(1.0 / ay) + 0.01;
      float sy = (ay * ay - 1.0) / (ay * ay + 1.0), yc = asin(clamp(sy, -1.0, 1.0));
      if (uSize.y > uSize.x) {
        lo.y = uCenter.y - uUhp.y * (xc + w) - padPx;
        hi.y = uCenter.y - uUhp.y * (xc - w) + padPx;
        if (aNorm.y > 0.0) hi.x = uCenter.x - uUhp.y * yc + padPx;
        else lo.x = uCenter.x + uUhp.y * yc - padPx;
      } else {
        lo.x = uCenter.x + uUhp.y * (xc - w) - padPx;
        hi.x = uCenter.x + uUhp.y * (xc + w) + padPx;
        if (aNorm.y > 0.0) hi.y = uCenter.y - uUhp.y * yc + padPx;
        else lo.y = uCenter.y + uUhp.y * yc - padPx;
      }
      lo = clamp(lo, vec2(0.0), uSize);
      hi = max(lo, min(hi, uSize));
    }
    pos = mix(lo, hi, 0.5 * aCorner + 0.5);
    uv = vec2(0.0);
  } else if (uChart == 5) {
    // (a radial view: the box turned toward the cusp, from the horodisc's place nearest the middle, ln X_z out, to the rim,
    //  and as wide as the horodisc is at the widest of eight places on the way)
    float pad = 2.0 / max(1.0, uRpx * uDpr), near = log(max(1.0, aNorm.z)), far = near + 6.0, wide = 0.0;
    vec2 c = aCorner * (1.0 + pad);
    if (aNorm.z > 1.05) {
      for (int i = 1; i <= 8; i++) {
        float rho = mix(near, far, float(i * i) / 64.0), cosA = (cosh(rho) - 1.0 / aNorm.z) / sinh(rho);
        wide = max(wide, min(1.0, radialR(rho)) * sqrt(max(0.0, 1.0 - cosA * cosA)));
      }
      vec2 u = normalize(aNorm.xy), b = vec2(mix(min(1.0, radialR(near)) - 0.02 - pad, 1.0 + pad, 0.5 * aCorner.x + 0.5), aCorner.y * (min(1.0, 1.15 * wide + 0.01) + pad));
      c = u * b.x + vec2(-u.y, u.x) * b.y;
    }
    uv = c;
    pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
  } else {
    float pad = 2.0 / max(1.0, uRpx * uDpr);
    vec2 lo, hi;
    if (uChart == 2) {
      float d2 = 1.0 + aNorm.z * aNorm.z;
      vec2 C = (aNorm.z / d2) * aNorm.xy;
      float Rc = inversesqrt(d2);
      lo = max(vec2(-1.0 - pad), C - vec2(Rc + pad));
      hi = max(lo, min(vec2(1.0 + pad), C + vec2(Rc + pad)));
    } else {
      float inv1z = 1.0 / (1.0 + aNorm.z);
      vec2 C = aNorm.xy * inv1z;
      lo = max(vec2(-1.0 - pad), C - vec2(inv1z + pad));
      hi = max(lo, min(vec2(1.0 + pad), C + vec2(inv1z + pad)));
    }
    uv = mix(lo, hi, 0.5 * aCorner + 0.5);
    pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
  }
  vUv = uv; vCssPos = pos; vNorm = aNorm; vTurn = aCol.xyz; vFoot = aMeta.xy; vTint = aTint;
  gl_Position = toNdc(pos, uSize);
}`;

export const CUSP_FILL_FS = `${GLSL_HEAD}in vec2 vUv;
in vec2 vCssPos;
flat in vec4 vNorm;
flat in vec3 vTurn;                         // how far along the cusp's horocycles a place lies, by the chart (turnsAt)
flat in vec2 vFoot;                         // on a half-plane: the cusp's foot, and how far from the top of the plane it is; or, 0 and less, it is the top or stands so near to it that its foot lies far out, and by these two its horocycles lean
flat in vec4 vTint;
${CHART_RIM_UNIFORMS}uniform vec2 uFadeZ;
uniform int uStrips;                        // how many strips lie side by side in a turn of the cusp, 0: the disc has the one ink of its copy
uniform vec4 uStrip[${CUSP_STRIPS}];        // of each: its ink, as light, and how far in the turn it goes
uniform int uSeams;                         // how many lines stand between them
uniform vec4 uSeam[${CUSP_STRIPS}];         // of each: its ink, as the picture keeps it, and where it stands in the turn
uniform vec3 uSeamLaw[${CUSP_STRIPS}];      // … twice half its width in the plane's unit, the widest it is, px, and 1 where two tiles lay it one over the other
uniform float uShown;                       // 1: the picture keeps the values of the screen, 0: light
out vec4 o;
${CHART_RIM_COV_GLSL}${BAND_W_GLSL}${HYP_EDGE_FADE_GLSL}${RADIAL_WAY_GLSL}${DEEP_BESIDE_GLSL}${DEEP_BEYOND_GLSL}${SHUTTER_LIGHT_GLSL}${LAW_INK_GLSL}
float uRib2, uWmax;
const float uThin = 3.0;
const vec2 uPass = vec2(0.0);
${RIBBON_WIDTH_GLSL}${STRAIGHT_SCALE_GLSL}
// How long the horocycle through the place q of a radial view is, for the cusp the way n: q.z - dot(q.xy, n), but in numbers that do not cancel out far from the middle.
float lowOf(vec3 q, vec2 n) { float sh = length(q.xy); vec2 d = q.xy / max(1e-9, sh) - n; return 1.0 / (q.z + sh) + 0.5 * sh * dot(d, d); }
// Where a place of the picture lies by the cusp: how far along its horocycles, in turns, and how long the one through it is, beside the disc's own. (n: the way to the cusp, a unit vector, and at: the place from the cusp's own point on.)
vec2 turnsAt(vec2 css) {
  if (uDeepAxis.z > 0.5) { float l = max(1e-12, -deepBeside(css, vNorm.xyz)); return vec2(deepBeside(css, vTurn) / (l * vNorm.w), l); }
  if (uChart == 1 || uChart == 4) {
    // (on a half-plane, by its own two numbers: the band is one, turned by a quarter. The cusp is its top, or a point of its foot)
    vec2 at = uChart == 4 ? bandW(css) : vec2(css.x - uCenter.x, uUhp.x - css.y) / uUhp.y;
    float high = max(1e-9, at.y);
    if (vFoot.y <= 0.0) {
      float r2 = dot(at, at) - 1.0, d = 1.0 - vFoot.y * r2 - 2.0 * vFoot.x * at.x;
      return vec2((vTurn.x + vTurn.y * at.x + vTurn.z * r2) / d, vNorm.z * d / high);
    }
    at.x -= vFoot.x;
    float r2 = max(1e-18, dot(at, at));
    return vec2(vTurn.x + vTurn.y * at.x / r2, 0.5 * vFoot.y * r2 / high);
  }
  vec2 n = vNorm.xy / vNorm.z, at = vec2(css.x - uCenter.x, uCenter.y - css.y) / uRpx, t = vec2(-n.y, n.x);
  if (uChart == 5) { vec3 q = radialToQ(at); float d = lowOf(q, n); return vec2(vTurn.x + vTurn.y * dot(q.xy, t) / d, vNorm.z * d); }
  at -= n;
  float r2 = max(1e-18, dot(at, at)), nearer = max(1e-9, -dot(at, n)), within = max(1e-12, 2.0 * nearer - r2);
  return uChart == 2 ? vec2(vTurn.x + vTurn.y * dot(at, t) / nearer, vNorm.z * nearer * inversesqrt(within)) : vec2(vTurn.x + 2.0 * vTurn.y * dot(at, t) / r2, vNorm.z * r2 / within);
}
// The strips and the lines at a place: as much of each strip as a pixel covers of it. Where two strips together are four pixels wide they begin to go over to their mean, for through finer ones the rows of the pixels show, as stars.
vec3 stripsAt(vec2 css) {
  const vec2 e = vec2(0.5, 0.0);
  vec2 here = turnsAt(css);
  // (a turn is so many css px long here, and a pixel so much of it)
  float turn = 1.0 / max(1e-9, length(vec2(turnsAt(css + e.xy).x - turnsAt(css - e.xy).x, turnsAt(css + e.yx).x - turnsAt(css - e.yx).x))), g = 1.0 / (turn * uDpr);
  float a = here.x - 0.5 * g, b, from = 0.0;
  a -= floor(a); b = a + min(1.0, g);
  vec3 c = vec3(0.0), mean = vec3(0.0);
  for (int i = 0; i < ${CUSP_STRIPS}; i++) {
    if (i >= uStrips) break;
    float to = uStrip[i].w;
    c += uStrip[i].rgb * (clamp(b, from, to) - clamp(a, from, to) + clamp(b - 1.0, from, to) - from);
    mean += uStrip[i].rgb * (to - from);
    from = to;
  }
  c = mix(mean, c / (b - a), clamp(turn * uDpr / float(max(1, uStrips)) - 1.0, 0.0, 1.0));
  if (uShown > 0.5) c = lightOut(c);
  // (the lines keep their width as they close in: all together they would cover the end of the cusp, a dark spot. They cover a sixth of it at the most, or where the disc begins as much as beside it, up to twice that: so the strips end
  //  in one tone. told: how far each line is seen by itself, and not as its share in that tone)
  float halfW[${CUSP_STRIPS}], ink[${CUSP_STRIPS}], pad, cover = 0.0;
  for (int i = 0; i < ${CUSP_STRIPS}; i++) {
    if (i >= uSeams) break;
    uRib2 = uSeamLaw[i].x; uWmax = uSeamLaw[i].y;
    ribbonWidthAndVis(max(1.3, turn / (here.y * vNorm.w)), 1.0, halfW[i], pad, ink[i]);
    cover += 2.0 * halfW[i] * ink[i] / turn;
  }
  float seen = min(1.0, max(0.167, min(0.333, cover) * smoothstep(0.4, 1.0, here.y)) / max(1e-6, cover)), told = clamp(turn * uDpr / (2.0 * float(max(1, uSeams))) - 1.0, 0.0, 1.0);
  for (int i = 0; i < ${CUSP_STRIPS}; i++) {
    if (i >= uSeams) break;
    float wide = 2.0 * halfW[i] / turn;
    float on = min(1.0, seen * ink[i] * mix(wide, lawInk(here.x - uSeam[i].w, wide, g), told));
    c = mix(c, uSeam[i].rgb, on * (1.0 + uSeamLaw[i].z * (1.0 - on) * told));
  }
  return c;
}
void main() {
  float rimCov = chartRimCov(vCssPos);
  if (rimCov <= 0.002) discard;
  vec2 uv = uChart == 4 ? bandW(vCssPos) : vUv;
  float sd, px = pxOfUv(uv);
  if (uDeepAxis.z > 0.5) {
    deepLook(vCssPos, vNorm.xyz);
    sd = -deepBeyond(1.0); px = 1.0;
  } else if (uChart == 5) {
    vec3 q = radialToQ(uv);
    vec4 way = radialWay(q, vNorm.xyz);
    sd = -log(vNorm.z * lowOf(q, vNorm.xy / vNorm.z)) / length(way.zw / way.xy);
  } else if (uChart == 1 || uChart == 4) {
    float rx = uChart == 4 ? -vNorm.y : (uUhp.z * vNorm.x - uUhp.w * vNorm.y);
    float ry = uChart == 4 ? vNorm.x : (uUhp.w * vNorm.x + uUhp.z * vNorm.y);
    float a = vNorm.z - ry;
    if (a > 1e-5) {
      float rc = 1.0 / a;
      sd = rc - length(uv - vec2(rx * rc, rc));
    } else {
      sd = uv.y - 0.5 * (vNorm.z + ry);
    }
  } else if (uChart == 2) {
    float L = vNorm.z - dot(vNorm.xy, vUv);
    float F = (1.0 - dot(vUv, vUv)) - L * L;
    sd = F / max(1e-5, 2.0 * length(L * vNorm.xy - vUv));
  } else {
    float rc = 1.0 / (1.0 + vNorm.z);
    sd = rc - length(vUv - vNorm.xy * rc);
  }
  float areaCov = clamp(0.5 + sd * px * uDpr, 0.0, 1.0);
  // (a stone goes out by the rim with all that is listed. The strips are of no list: they go up to the cusp)
  float a = areaCov * rimCov * vTint.a * (uStrips > 0 ? 1.0 : hypEdgeFade() * wholeAt(straightScale(vCssPos)));
  if (a <= 0.002) discard;
  o = vec4((uStrips > 0 ? stripsAt(vCssPos) : vTint.rgb) * a, a);
}`;

/** A line past 16 times that the deep camera bends, all but Klein's by the rim (mode 3), which is straight there as in the whole chart (chain-gl-lines.js, deepRecord). */
const BENT = 'uDeepAxis.z > 0.5 && (uDeepAxis.z < 2.5 || uDeepAxis.z > 3.5)';
// Such a line: the place at u, the way along it from its point nearest the camera's own middle. (sinh by its series where u is small: far into a zoom the window has a millionth of the
// plane's unit, of which exp has no digit left)
const BENT_LINE_GLSL = `
float sinhOf(float x) { return abs(x) < 0.01 ? x * (1.0 + x * x / 6.0) : sinh(x); }
vec2 bentAt(vec3 p0, vec3 v, vec3 n, float ch, float sh, float u) {
  float k;
  return deepProject(p0 * cosh(u) + v * sinhOf(u), uSize, k);
}${stripAlong('bent')}`;

export const LINE_VS = `${GLSL_HEAD}layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aP0;
layout(location=2) in vec4 aEndA;
layout(location=3) in vec4 aColor;
layout(location=4) in vec4 aDash;
layout(location=5) in vec4 aTip0;
layout(location=6) in vec4 aTip1;
layout(location=7) in vec2 aTipLeast;
${CHART_RIM_UNIFORMS}uniform float uArcStrip;
out vec2 vUv;
out vec2 vCssPos;
out vec4 vP0;
out vec4 vEndA;
out vec4 vColor;
out vec4 vDash;
out vec4 vTip0;
out vec4 vTip1;
out vec2 vTipLeast;
out vec4 vEndDir;
${NDC_GLSL}${BAND_LINE_GLSL}${RADIAL_LINE_GLSL}${BENT_LINE_GLSL}
// (where along the line a place of the picture lies, as bandAt counts it)
float bandU(vec3 v, vec2 css) {
  vec2 z = ${bandXY('css')};
  return atan(v.x * sinh(z.x) + v.y * sin(z.y), max(1e-6, cos(z.y)));
}
vec2 obbQuad(vec2 A, vec2 B, float padPx) {
  vec2 d = B - A;
  float len = length(d);
  vec2 t = len > 1e-5 ? d / len : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  return mix(A, B, 0.5 * aCorner.x + 0.5) + t * (aCorner.x * padPx) + n * (aCorner.y * padPx);
}
// An arc of radius rPx as a strip of eight steps, from the angle d0 to d1 along it. The angles are counted from a place A of
// the arc, where outA is the way out of its circle and way the way along it, in px of the picture (y down). (Not from the
// centre: of a line close by the middle it is millions of px away, where a number of the card has steps of a px or two.)
vec2 arcStrip(vec2 A, vec2 outA, vec2 way, float rPx, float padPx, float d0, float d1) {
  float d = mix(d0, d1, 0.5 * aCorner.x + 0.5), h = 0.0625 * (d1 - d0), s = sin(0.5 * d), q = sin(0.5 * h);
  float over = aCorner.y > 0.0 ? (padPx + 2.0 * rPx * q * q) / max(0.2, cos(h)) : -min(padPx, rPx);
  return A + rPx * (sin(d) * way - 2.0 * s * s * outA) + over * (cos(d) * outA + sin(d) * way);
}
// The stretch of it from A to B, with a little over at both ends.
vec2 arcStretch(vec2 A, vec2 ab, vec2 outA, vec2 way, float rPx, float padPx) {
  float over = min(0.5, padPx / max(1.0, rPx));
  return arcStrip(A, outA, way, rPx, padPx, -over, 2.0 * asin(min(1.0, 0.5 * length(ab) / rPx)) + over);
}
// The way along an arc from its end A, and from its end B, each toward the other end, in px of the picture (y down): a pixel
// that lies behind either is beyond the stretch. (Told so, and not by the angle at the centre, whose cosine is 1 to the last
// bit where a line passes close by the middle and its centre is a hundred thousand px away: a quarter of the line's own
// pixels were left out there.)
vec4 arcEndDirs(vec2 uA, vec2 uB, vec2 ab) {
  vec2 tA = vec2(-uA.y, -uA.x), tB = vec2(-uB.y, -uB.x);
  return vec4(dot(tA, ab) < 0.0 ? -tA : tA, dot(tB, ab) > 0.0 ? -tB : tB);
}
void arcSpanMeta(vec2 pA, vec2 pB, vec2 C, out vec2 uA, out vec2 uB, out vec2 uM, out float th, out float sumL) {
  uA = normalize(pA - C);
  uB = normalize(pB - C);
  vec2 sumU = uA + uB;
  sumL = length(sumU);
  uM = sumL > 1e-4 ? sumU / sumL : uA;
  th = sumL > 1e-4 ? dot(uA, uM) : -1.0;
}
void arcSpanBbox(vec2 pA, vec2 pB, vec2 C, float Rc, vec2 uM, float th, float sumL, out vec2 lo, out vec2 hi) {
  if (sumL > 1e-4) {
    lo = min(pA, pB); hi = max(pA, pB);
    if (uM.x >= th) hi.x = C.x + Rc;
    if (-uM.x >= th) lo.x = C.x - Rc;
    if (uM.y >= th) hi.y = C.y + Rc;
    if (-uM.y >= th) lo.y = C.y - Rc;
  } else {
    lo = C - vec2(Rc); hi = C + vec2(Rc);
  }
}
void main() {
  float padPx = aP0.w + 1.0 / uDpr;
  vec2 uv = vec2(0.0), pos = vec2(0.0), ab = aEndA.zw - aEndA.xy, way = ab / max(1e-5, length(ab));
  vec4 endDir = vec4(way, -way);

  if (${BENT}) {
    // (from aEndA.x to aEndA.y along the line, counted from its point nearest the camera's own middle: chain-gl-lines.js, deepRecord)
    vec3 n = aP0.xyz;
    float h = length(n.xy);
    vec3 p0 = vec3(n.z * n.xy / h, h), v = vec3(n.y / h, -n.x / h, 0.0);
    pos = bentStrip(p0, v, n, 1.0, 0.0, aEndA.x, aEndA.y, 16.0, 0.5 * aCorner.x + 0.5, aCorner.y, padPx);
  } else if (uChart == 2 || uChart == 3) {
    if (uChart == 3 && aP0.z > 0.0) {
      if (uArcStrip > 0.5 && aP0.z > padPx + 2.0) {
        vec2 outA = vec2(cos(aEndA.x), -sin(aEndA.x));
        pos = arcStrip(aP0.xy + aP0.z * outA, outA, vec2(outA.y, -outA.x), aP0.z, padPx, 0.0, aEndA.y);
      } else {
        vec2 lo = max(vec2(0.0), aP0.xy - vec2(aP0.z + padPx));
        vec2 hi = max(lo, min(uSize, aP0.xy + vec2(aP0.z + padPx)));
        pos = mix(lo, hi, 0.5 * aCorner + 0.5);
      }
    } else {
      pos = obbQuad(aEndA.xy, aEndA.zw, padPx);
    }
    // (Klein's disc: where along the line a pixel lies is told by its place in the disc)
    if (uChart == 2) uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
  } else if (uChart == 4) {
    vec3 n = vec3(aP0.y, -aP0.x, aP0.z);
    float h = length(n.xy);
    vec3 p0 = vec3(n.z * n.xy / h, h), v = vec3(n.y / h, -n.x / h, 0.0);
    vec2 run = bandRun(p0, v, padPx + 4.0);
    float u0 = asin(clamp(run.x, -1.0, 1.0)), u1 = asin(clamp(run.y, -1.0, 1.0));
    if (aDash.z > 0.5) {
      float a = bandU(v, aEndA.xy), b = bandU(v, aEndA.zw);
      u0 = max(u0, min(a, b));
      u1 = min(u1, max(a, b));
    }
    if (run.x > 1.5 || u0 >= u1) pos = vec2(-1e4);
    else pos = bandStrip(p0, v, n, 1.0, 0.0, u0, u1, 8.0, 0.5 * aCorner.x + 0.5, aCorner.y, padPx);
  } else if (uChart == 5) {
    // (a radial view: from aEndA.x to aEndA.y along the line, counted from its point nearest the middle)
    vec3 n = aP0.xyz;
    float h = length(n.xy);
    vec3 p0 = vec3(n.z * n.xy / h, h), v = vec3(n.y / h, -n.x / h, 0.0);
    pos = radialStrip(p0, v, n, 1.0, 0.0, radialU(n, aEndA.x), radialU(n, aEndA.y), 16.0, 0.5 * aCorner.x + 0.5, aCorner.y, padPx);
    uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
    pos = ringTurned(pos, aEndA.z);
  } else if (uChart == 1) {
    float a = aP0.z - aP0.y;
    if (abs(a) > 1e-4) {
      vec2 C = vec2(aP0.x / a, 0.0);
      float Rc = 1.0 / abs(a), cxPx = uCenter.x + uUhp.y * C.x, rPx = uUhp.y * Rc;
      if (aDash.z < 0.5) {
        if (uArcStrip > 0.5 && rPx > padPx + 2.0) {
          // (a whole line, from the nearer of its two feet to where it leaves the picture's width)
          float side = abs(aEndA.x - 0.5 * uSize.x) < abs(aEndA.z - 0.5 * uSize.x) ? 1.0 : -1.0;
          vec2 edges = (vec2(-padPx, uSize.x + padPx) - uCenter.x) / uUhp.y * abs(a) - aP0.x * sign(a);
          vec2 angs = acos(clamp(side * edges, -1.0, 1.0));
          float over = min(0.25, padPx / max(1.0, rPx));
          pos = arcStrip(side > 0.0 ? aEndA.xy : aEndA.zw, vec2(side, 0.0), vec2(0.0, -1.0), rPx, padPx,
            max(0.0, min(angs.x, angs.y) - over), min(3.14159265, max(angs.x, angs.y) + over));
        } else {
          vec2 lo = max(vec2(0.0), vec2(cxPx - rPx - padPx, uUhp.x - rPx - padPx));
          vec2 hi = max(lo, min(uSize, vec2(cxPx + rPx + padPx, uUhp.x + padPx)));
          pos = mix(lo, hi, 0.5 * aCorner + 0.5);
        }
      } else {
        vec2 pA = vec2(aEndA.x - uCenter.x, uUhp.x - aEndA.y) / uUhp.y;
        vec2 pB = vec2(aEndA.z - uCenter.x, uUhp.x - aEndA.w) / uUhp.y;
        vec2 uA, uB, uM; float th, sumL;
        arcSpanMeta(pA, pB, C, uA, uB, uM, th, sumL);
        endDir = arcEndDirs(uA, uB, ab);
        if (uArcStrip > 0.5 && rPx > padPx + 2.0 && sumL > 1e-4) {
          pos = arcStretch(aEndA.xy, ab, vec2(uA.x, -uA.y), endDir.xy, rPx, padPx);
        } else {
          vec2 lo, hi;
          arcSpanBbox(pA, pB, C, Rc, uM, th, sumL, lo, hi);
          vec2 loPx = max(vec2(0.0), vec2(uCenter.x + uUhp.y * lo.x - padPx, uUhp.x - uUhp.y * hi.y - padPx));
          vec2 hiPx = max(loPx, min(uSize, vec2(uCenter.x + uUhp.y * hi.x + padPx, uUhp.x - uUhp.y * lo.y + padPx)));
          pos = mix(loPx, hiPx, 0.5 * aCorner + 0.5);
        }
      }
    } else {
      pos = obbQuad(aEndA.xy, aEndA.zw, padPx + 4.0);
    }
    uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
  } else {
    if (abs(aP0.z) > 1e-4) {
      vec2 C = aP0.xy / aP0.z;
      float Rc = 1.0 / abs(aP0.z), rPx = uRpx * Rc;
      vec2 pA = vec2(aEndA.x - uCenter.x, uCenter.y - aEndA.y) / uRpx;
      vec2 pB = vec2(aEndA.z - uCenter.x, uCenter.y - aEndA.w) / uRpx;
      vec2 uA, uB, uM; float th, sumL;
      arcSpanMeta(pA, pB, C, uA, uB, uM, th, sumL);
      endDir = arcEndDirs(uA, uB, ab);
      if (uArcStrip > 0.5 && rPx > padPx + 2.0 && sumL > 1e-4) {
        pos = arcStretch(aEndA.xy, ab, vec2(uA.x, -uA.y), endDir.xy, rPx, padPx);
        uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
      } else {
        vec2 lo, hi;
        arcSpanBbox(pA, pB, C, Rc, uM, th, sumL, lo, hi);
        float padUv = padPx / uRpx;
        lo = max(vec2(-1.0 - padUv), lo - vec2(padUv));
        hi = max(lo, min(vec2(1.0 + padUv), hi + vec2(padUv)));
        uv = mix(lo, hi, 0.5 * aCorner + 0.5);
        pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
      }
    } else {
      pos = obbQuad(aEndA.xy, aEndA.zw, padPx + 0.5);
      uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
    }
  }

  vUv = uv; vCssPos = pos; vP0 = aP0; vEndA = aEndA; vColor = aColor;
  vDash = aDash; vTip0 = aTip0; vTip1 = aTip1; vTipLeast = aTipLeast;
  vEndDir = endDir;
  gl_Position = toNdc(pos, uSize);
}`;

export const LINE_FS = `${GLSL_HEAD}in vec2 vUv;
in vec2 vCssPos;
in vec4 vP0;
in vec4 vEndA;
in vec4 vColor;
in vec4 vDash;
in vec4 vTip0;
in vec4 vTip1;
in vec2 vTipLeast;
in vec4 vEndDir;
${CHART_RIM_UNIFORMS}uniform vec2 uFadeZ;
uniform float uLineRoom;       // how wide a line is at the most on the surface, the plane's unit (marks.js, lineRoom)
out vec4 o;
${CHART_RIM_COV_GLSL}${HYP_EDGE_FADE_GLSL}${FUNNEL_DIST_GLSL}${DEEP_LIT_GLSL}
// How many css px the plane's unit has here, the mean of what it has along the radius and across it, by which the marks shrink too (marks.js, screenScaleAt).
float unitHere() {
  if (uDeepAxis.z > 0.5) { float k = deepPxPerUnitAt(vCssPos, uSize); return abs(uDeepAxis.z - 3.0) < 0.5 ? k * sqrt(k * uDeepRim.y) : k; }
  if (uChart == 1) return max(0.0, uUhp.x - vCssPos.y);
  if (uChart == 4) { vec2 z = ${bandXY('vCssPos')}; return uUhp.y * max(0.0, cos(z.y)); }
  float r = length(vUv);
  if (uChart == 5 && isRing()) return uRpx * uRadial.z * r * max(0.0, cos(1.57079633 + uRadial.y * log(max(r, 1e-9))));
  if (uChart == 5) { float rho = radialRho(min(r, 1.0)), sh = sinh(rho); return uRpx * sqrt(radialDr(rho) * (sh > 1e-3 ? r / sh : radialDr(0.0))); }
  return uChart == 2 ? uRpx * pow(max(0.0, 1.0 - r * r), 0.75) : 0.5 * uRpx * max(0.0, 1.0 - r * r);
}
// How much of a pixel a line covers that is so far from it and half so wide, px of the screen: one that is finer than a pixel no more than its own width.
float lineCov(float off, float wide) { return clamp(min(0.5, wide - off) + min(0.5, wide + off), 0.0, 1.0); }
// … and how much of it lies between the two ends of a stretch, so far on from the one and so far before the other. (The stretches of the smallest copies are a px long and less. With the round ends of the wide ones each was half as long again, and a third darker at the foot of the half-plane than the lines
// of the folding painter, which takes the picture over as a hand comes down: ∗642 and ∗237 by day, Mon 28 Dec 2026)
float endsCov(float from, float to) { return clamp(min(0.5, from) + min(0.5, to), 0.0, 1.0); }
// (asinh, by a card that takes the logarithm of x + sqrt(x x + 1): far into a zoom x is a millionth, and nothing of it is left there)
float asinhOf(float x) { return abs(x) < 1e-3 ? x : asinh(x); }
void main() {
  float rimCov = vDash.w < 0.5 ? 1.0 : chartRimCov(vCssPos);
  if (rimCov <= 0.002) discard;

  // (surfDash: the dashes are painted on the surface, sSurf along the line in the plane's own units, kPx css px to the unit there. The
  // lines of a frieze's ring alone are dashed along the screen, by sPx)
  // (beside: how far it is from the line itself, however far that goes; ends: how much of the pixel lies between the ends of a stretch)
  float dPerp, beside = 1e6, ends = 1.0, sPx = 0.0, sSurf = 0.0, kPx = 0.0, aside = 0.0;
  bool surfDash = vDash.x > 0.0 && vTip0.x > 0.0;
  // (past 16 times: the place as the deep camera has it, 1 over how high it lies in the camera's half-plane, and how much of a line is left there by the rim)
  vec3 q = vec3(0.0, 0.0, 1.0);
  float w = 1.0, lit = 1.0;
  if (uDeepAxis.z > 0.5) {
    q = deepScreenToQPic(vCssPos, uSize);
    w = deepLow(q);
    lit = deepLit(w);
  }
  if (${BENT}) {
    // (how far the place is from the line, and how far along it. By the rim the first is told by the half-plane: from the middle of the disc the place's three coordinates are so large there,
    // and the line's, that their products have no px left)
    float off = uDeepAxis.z > 1.5 && uDeepAxis.z < 2.5 ? dot(vP0.xy, q.xy) - vP0.z * q.z : vP0.x * q.x - 0.5 * (vEndA.z * (q.z + q.y) + vEndA.w * w);
    sSurf = asinhOf((vP0.y * q.x - vP0.x * q.y) / (length(vP0.xy) * sqrt(1.0 + off * off)));
    kPx = deepPxPerUnitAt(vCssPos, uSize);
    dPerp = beside = abs(asinhOf(off)) * kPx;
    if (vDash.z > 0.5) { ends = endsCov(kPx * (sSurf - vEndA.x) * uDpr, kPx * (vEndA.y - sSurf) * uDpr); dPerp = length(vec2(dPerp, kPx * max(0.0, max(vEndA.x - sSurf, sSurf - vEndA.y)))); }
  } else if (uChart == 2 || uChart == 3) {
    if (uChart == 3 && vP0.z > 0.0) {
      vec2 dpC = vCssPos - vP0.xy;
      dPerp = abs(length(dpC) - vP0.z);
      if (vDash.x > 0.0) {
        float ang = atan(dpC.y, dpC.x);
        if (ang < 0.0) ang += 6.28318530718;
        if (surfDash) {
          kPx = max(1e-5, vTip0.w);
          sSurf = vTip0.z + (vP0.z * ang) / kPx;
        } else {
          sPx = vP0.z * ang;
        }
      }
    } else {
      vec2 pa = vCssPos - vEndA.xy, ba = vEndA.zw - vEndA.xy;
      float ba2 = max(1e-8, dot(ba, ba)), projT = dot(pa, ba);
      dPerp = length(pa - ba * clamp(projT / ba2, 0.0, 1.0));
      if (uChart == 2 && vDash.z > 0.5) { float l = sqrt(ba2); beside = abs(pa.x * ba.y - pa.y * ba.x) / l; ends = endsCov(projT / l * uDpr, (l - projT / l) * uDpr); } else beside = dPerp;
      if (surfDash) {
        if (uChart == 3) {
          kPx = max(1e-5, vTip0.w);
          sSurf = vTip0.z + (projT / sqrt(ba2)) / kPx;
        } else if (uDeepAxis.z > 0.5) {
          // (past 16 times: how far along by the deep camera's own frame, and the px of a unit there by the place in the disc, whose radius is 1 / uDeepRim.y)
          vec2 at = (vCssPos - 0.5 * uSize) * uDeepRim.y + uDeepAxis.xy * (1.0 - uDeepRim.x * uDeepRim.y), t = normalize(ba);
          float wide = deepPxPerUnitAt(vCssPos, uSize), aside = at.x * t.y - at.y * t.x;
          sSurf = asinhOf((vP0.y * q.x - vP0.x * q.y) / max(1e-5, length(vP0.xy)));
          kPx = wide * wide * uDeepRim.y * inversesqrt(max(1e-6, 1.0 - aside * aside));
        } else {
          vec2 uv = vUv;
          float r2 = clamp(dot(uv, uv), 0.0, 0.99998);
          float w = max(1e-5, length(vP0.xy));
          vec2 tUv = normalize(vec2(ba.x, -ba.y));
          sSurf = asinh((vP0.y * uv.x - vP0.x * uv.y) / (w * sqrt(1.0 - r2)));
          kPx = uRpx * (1.0 - r2) * inversesqrt(max(1e-6, 1.0 - pow(uv.x * tUv.y - uv.y * tUv.x, 2.0)));
        }
      } else if (vDash.x > 0.0) {
        sPx = projT / sqrt(ba2);
      }
    }
  } else {
    vec2 uv = uChart == 4 ? bandW(vCssPos) : vUv;
    float scalePx = pxOfUv(uv);
    dPerp = beside = abs(funnelDist(uv, vP0.xyz, 0.0)) * scalePx;
    if (uChart == 5) {
      // (how far along the line the place is, and the px of a unit there; a stretch ends round, as a pen's stroke does)
      vec3 q = radialToQ(uv);
      vec4 way = radialWay(q, vP0.xyz);
      float off = dot(vP0.xy, q.xy) - vP0.z * q.z;
      sSurf = arsinh((vP0.y * q.x - vP0.x * q.y) / (length(vP0.xy) * sqrt(1.0 + off * off)));
      kPx = uRpx * length(vec2(way.w * way.x, way.z * way.y)); aside = uRpx / length(way.zw / way.xy);
      if (vDash.z > 0.5) { ends = endsCov(kPx * (sSurf - vEndA.x) * uDpr, kPx * (vEndA.y - sSurf) * uDpr); dPerp = length(vec2(dPerp, kPx * max(0.0, max(vEndA.x - sSurf, sSurf - vEndA.y)))); }
    } else if (vDash.z > 0.5) {
      vec2 pa = vCssPos - vEndA.xy, pb = vCssPos - vEndA.zw;
      float in0 = dot(pa, vEndDir.xy), in1 = dot(pb, vEndDir.zw);
      ends = endsCov(in0 * uDpr, in1 * uDpr);
      if (in0 < 0.0 || in1 < 0.0) dPerp = min(length(pa), length(pb));
    }
    if (surfDash && uChart != 5) {
      if (uChart == 4) {
        vec2 zRaw = ${bandXY('vCssPos')};
        vec2 z = vec2(clamp(zRaw.x, -12.0, 12.0), zRaw.y);
        float cz = max(1e-5, cos(z.y));
        vec2 nh = normalize(vP0.xy);
        sSurf = asinh((-nh.x * sinh(z.x) - nh.y * sin(z.y)) / cz);
        kPx = uUhp.y * cz;
      } else if (uChart == 1) {
        float w = max(1e-5, length(vP0.xy));
        float vy = max(1e-5, uv.y);
        sSurf = asinh((2.0 * vP0.y * uv.x - vP0.x * (dot(uv, uv) - 1.0)) / (2.0 * w * vy));
        kPx = uUhp.y * vy;
      } else {
        float r2 = clamp(dot(uv, uv), 0.0, 0.99998);
        float w = max(1e-5, length(vP0.xy));
        sSurf = asinh(2.0 * (vP0.y * uv.x - vP0.x * uv.y) / (w * max(1e-5, 1.0 - r2)));
        kPx = 0.5 * uRpx * max(1e-5, 1.0 - r2);
      }
    }
  }

  // (a chosen line, vDash.y 1, keeps its width: it is there to be found. And one of a surface that is all funnel has no copy to be measured by, and no end to its room: chain-gl-insts.js, bindChartProgram)
  float cov, wide = uChart == 3 || uLineRoom > 1e5 || (vDash.x <= 0.0 && vDash.y > 0.5) ? vP0.w : min(vP0.w, 0.5 * uLineRoom * unitHere());
  if (surfDash) {
    float per = vTip0.x, dash = vTip0.y;
    float sShifted = uChart == 3 ? sSurf : (sSurf + vTip0.z);
    float u = mod(sShifted + 0.5 * per, per) - 0.5 * per;
    // (cut square at both ends, as the painter of a picture at rest cuts them; where they are too fine to tell apart, the line
    // is whole and paler by their share of it)
    float across = lineCov(dPerp * uDpr, wide * uDpr);
    float along = clamp(0.5 - kPx * (abs(u) - 0.5 * dash) * uDpr, 0.0, 1.0);
    cov = across * mix(dash / per, along, smoothstep(1.9, 2.5, kPx * per));
  } else {
    float off = vDash.x > 0.0 ? length(vec2(max(0.0, abs(mod(sPx - 0.5 * vDash.x + 0.5 * (vDash.x + vDash.y), vDash.x + vDash.y) - 0.5 * (vDash.x + vDash.y)) - 0.5 * vDash.x), dPerp)) : dPerp;
    cov = vDash.z > 0.5 && wide * uDpr < 0.5 ? lineCov(beside * uDpr, wide * uDpr) * ends : lineCov(off * uDpr, wide * uDpr);
  }
  float fade = 1.0;
  if (vDash.x <= 0.0) {
    if (vTip0.w > 0.0) { vec2 dp = vCssPos - vTip0.xy; fade = min(fade, clamp((dot(dp, dp) - vTip0.z) * vTip0.w, vTipLeast.x, 1.0)); }
    if (vTip1.w > 0.0) { vec2 dp = vCssPos - vTip1.xy; fade = min(fade, clamp((dot(dp, dp) - vTip1.z) * vTip1.w, vTipLeast.y, 1.0)); }
    // (in a radial view by how far it is to the next line at this very place, in parts of the way at which it is gone, chain-gl-lines.js, radialTip: whole at 3.2, and gone at one)
    if (vTip0.w < 0.0) fade = min(fade, clamp((vTip0.x * exp(-vTip0.y * sSurf) * aside - 1.0) / 2.2, 0.0, 1.0));
    if (vTip1.w < 0.0) fade = min(fade, clamp((vTip1.x * exp(-vTip1.y * sSurf) * aside - 1.0) / 2.2, 0.0, 1.0));
  }
  float a = cov * rimCov * fade * lit * vColor.a * hypEdgeFade();
  if (a <= 0.002) discard;
  o = vec4(vColor.rgb * a, a);
}`;

export const FLAT_VS = `${GLSL_HEAD}layout(location=0) in vec2 aPos;
uniform vec2 uSize;
${NDC_GLSL}
void main() { gl_Position = toNdc(aPos, uSize); }`;

export const FLAT_FS = `${GLSL_HEAD}uniform vec4 uColor;
out vec4 o;
void main() { o = vec4(uColor.rgb * uColor.a, uColor.a); }`;

// A woven band's middle line at the strip's place along it (C3), and its edge there (E3), before they are projected: p0 is
// the line's point nearest the middle, v the way along it.
const WEAVE_EDGE_GLSL = `      float h = sqrt(1.0 + vn.z * vn.z);
      vec3 p0 = vec3(vn.z * vn.x, vn.z * vn.y, 1.0 + vn.z * vn.z) / h, v = vec3(vn.y, -vn.x, 0.0) / h;
      float theta = aStrip.x * 1.57075, cosT = cos(theta), sinT = sin(theta);
      vec3 C3 = p0 + v * sinT, E3 = C3 * ch + (aStrip.y * sh * cosT) * vn;
`;

export const WEAVE_VS = `${GLSL_HEAD}layout(location=0) in vec2 aStrip;
layout(location=1) in vec4 aBand;
layout(location=2) in vec4 aSpan;
${CHART_RIM_UNIFORMS}uniform float uHalfMul;
uniform float uHalfAdd;
out vec2 vUv;
out vec2 vCssPos;
out vec3 vN;
out float vSh;
${NDC_GLSL}${BAND_LINE_GLSL}${RADIAL_LINE_GLSL}${DEEP_LINE_GLSL}${DEEP_BESIDE_GLSL}
void main() {
  vec2 pos, uv = vec2(0.0);
  vec3 vn = aBand.xyz;
  float vsh = 0.0;

  if (uChart == 3) {
    vec2 p0 = vec2(uCenter.x + uRpx * aBand.x, uCenter.y - uRpx * aBand.y);
    vec2 t = vec2(aBand.z, -aBand.w), nm = vec2(-t.y, t.x);
    float halfPx = (aSpan.x * uHalfMul + uHalfAdd) * uRpx;
    float padPx = halfPx + 1.5 / uDpr;
    pos = p0 + t * (mix(aSpan.y, aSpan.z, 0.5 * aStrip.x + 0.5) * uRpx) + nm * (aStrip.y * padPx);
    vn = vec3(p0, halfPx);
    uv = t;
    vsh = aSpan.w;
  } else {
    float halfW = aBand.w * uHalfMul + uHalfAdd;
    float ch = cosh(halfW), sh = sinh(halfW);
    vsh = sh;
    if (uDeepAxis.z > 0.5) {
      // (over the stretch of the band that is in the window alone: chain-gl-weaves.js)
      vec3 n = deepNormal(vn);
      float h = sqrt(1.0 + n.z * n.z);
      vec3 p0 = vec3(n.z * n.x, n.z * n.y, 1.0 + n.z * n.z) / h, v = vec3(n.y, -n.x, 0.0) / h;
      pos = deepStrip(p0, v, n, ch, aStrip.y * sh, aSpan.x, aSpan.y, 16.0, 0.5 * aStrip.x + 0.5, -aStrip.y, 2.0 / uDpr + 1.5);
    } else if (uChart == 4) {
      vec3 n = vec3(vn.y, -vn.x, vn.z);
      float h = length(n.xy), padPx = 2.0 / uDpr + 1.0;
      vec3 p0 = vec3(n.z * n.xy / h, h), v = vec3(n.y / h, -n.x / h, 0.0);
      vec2 run = bandRun(p0, v, uUhp.y * halfW + 8.0);
      // (the strip's two sides are the two curves beside the line, each a little further out than it is)
      if (run.x > 1.5) pos = vec2(-1e4);
      else pos = bandStrip(p0, v, n, ch, aStrip.y * sh, asin(run.x), asin(run.y), 16.0, 0.5 * aStrip.x + 0.5, -aStrip.y, padPx);
    } else if (uChart == 5) {
      // (a radial view: between the two curves beside the line, from aSpan.x to aSpan.y along it, chain-gl-weaves.js)
      float h = length(vn.xy);
      vec3 p0 = vec3(vn.z * vn.xy / h, h), v = vec3(vn.y / h, -vn.x / h, 0.0);
      pos = radialStrip(p0, v, vn, ch, aStrip.y * sh, aSpan.x, aSpan.y, 16.0, 0.5 * aStrip.x + 0.5, -aStrip.y, 2.0 / uDpr + 1.0);
      uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
      pos = ringTurned(pos, aSpan.z);
    } else if (uChart == 1) {
      float a = vn.z - vn.y, b = vn.z + vn.y, padCss = 2.0 / uDpr + 2.5;
      if (aSpan.x > -50.0) {
        float absA = abs(a), uc = vn.x / a, rE = ch / absA, alpha = atan(sh), sgn = aStrip.y;
        float phi0 = sgn > 0.0 ? (aSpan.x - alpha) : aSpan.x;
        float phi1 = sgn > 0.0 ? (aSpan.y + alpha) : aSpan.y;
        float phi = mix(phi0, phi1, 0.5 * aStrip.x + 0.5), rPx = uUhp.y * rE;
        float rUse = sgn > 0.0 ? ((rPx + padCss) / max(0.2, cos(0.5 * abs(phi1 - phi0) / 16.0))) : max(0.0, rPx - padCss);
        pos = vec2(uCenter.x + uUhp.y * uc + rUse * cos(phi), (uUhp.x - sgn * uUhp.y * (sh / absA)) - rUse * sin(phi));
      } else {
        float v = (0.5 * aStrip.x + 0.5) * ((uUhp.x + 12.0) / uUhp.y), sg = vn.x >= 0.0 ? 1.0 : -1.0, sv = aStrip.y * sh;
        float u = (b - 2.0 * sv * v + a * v * v) / (vn.x + sg * sqrt(max(0.0, 1.0 + 2.0 * a * sv * v - a * a * v * v)));
        pos = vec2(uCenter.x + uUhp.y * u - aStrip.y * sg * padCss, uUhp.x - uUhp.y * v);
      }
      uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
    } else {
${WEAVE_EDGE_GLSL}      vec2 zC = uChart == 2 ? (C3.xy / C3.z) : (C3.xy / (cosT + C3.z));
      vec2 zE = uChart == 2 ? (E3.xy / E3.z) : (E3.xy / (cosT + E3.z));
      vec2 d = zE - zC;
      float dl = length(d);
      vec2 outDir = dl > 1e-5 ? (d / dl) : (aStrip.y * vn.xy / h);
      float padCss = 2.0 / uDpr + 0.006 * uRpx;
      pos = vec2(uCenter.x + uRpx * zE.x + outDir.x * padCss, uCenter.y - uRpx * zE.y - outDir.y * padCss);
      uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
    }
  }
  vUv = uv; vCssPos = pos; vN = vn; vSh = vsh;
  gl_Position = toNdc(pos, uSize);
}`;

export const WEAVE_FS = `${GLSL_HEAD}in vec2 vUv;
in vec2 vCssPos;
in vec3 vN;
in float vSh;
${CHART_RIM_UNIFORMS}uniform vec4 uColor;
uniform vec2 uFadeZ;
out vec4 o;
${CHART_RIM_COV_GLSL}${HYP_EDGE_FADE_GLSL}${FUNNEL_DIST_GLSL}${DEEP_BESIDE_GLSL}
void main() {
  float rimCov = chartRimCov(vCssPos);
  if (rimCov <= 0.002) discard;

  float sd;
  if (uChart == 3) {
    vec2 dp = vCssPos - vN.xy, nm = vec2(-vUv.y, vUv.x);
    sd = vN.z - abs(dot(dp, nm));
  } else if (uDeepAxis.z > 0.5) {
    float by = deepBeside(vCssPos, vN);
    sd = (asinh(vSh) - asinh(abs(by))) * deepPxAlong(vCssPos, vN, sqrt(1.0 + by * by));
  } else if (uChart == 2) {
    float L = vN.z - dot(vN.xy, vUv), r2 = dot(vUv, vUv), s2 = vSh * vSh;
    sd = ((s2 * (1.0 - r2) - L * L) / (2.0 * max(1e-5, length(L * vN.xy - s2 * vUv)))) * uRpx;
  } else if (uChart == 5) {
    // (both edges at once: how much nearer the line than they are, and how many px that is the way straight off it, RADIAL_WAY_GLSL. funnelDist has one at a time, and works the view's own functions out for each)
    vec3 q = radialToQ(vUv);
    vec4 way = radialWay(q, vN);
    sd = (asinh(vSh) - abs(asinh(vN.z * q.z - dot(vN.xy, q.xy)))) / length(way.zw / way.xy) * uRpx;
  } else {
    vec2 uv = uChart == 4 ? bandW(vCssPos) : vUv;
    sd = min(funnelDist(uv, vN, -vSh), funnelDist(uv, -vN, -vSh)) * pxOfUv(uv);
  }
  float a = clamp(0.5 + sd * uDpr, 0.0, 1.0) * rimCov * uColor.a * hypEdgeFade();
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

export const COMMA_VS = `${GLSL_HEAD}layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aOut;
layout(location=2) in vec2 aMeta;
layout(location=3) in vec3 aT0;
layout(location=4) in vec3 aT1;
layout(location=5) in vec3 aT2;
${CHART_RIM_UNIFORMS}
out float vAlpha;
out vec2 vCssPos;
${PROJ_GLSL}${NDC_GLSL}
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  float k0, k1;
  vec2 P0 = proj(T * aPos, k0), pos = P0;
  if (aMeta.x > 0.5) {
    vec2 d = proj(T * aOut, k1) - P0;
    float dl = length(d);
    if (dl > 1e-6) pos = P0 + (d / dl) * (0.65 / uDpr);
  }
  vAlpha = aMeta.y;
  vCssPos = pos;
  gl_Position = toNdc(pos, uSize);
}`;

export const COMMA_FS = `${GLSL_HEAD}in float vAlpha;
in vec2 vCssPos;
${CHART_RIM_UNIFORMS}uniform vec4 uColor;
uniform vec2 uFadeZ;
out vec4 o;
${CHART_RIM_COV_GLSL}${HYP_EDGE_FADE_GLSL}${SMALL_GLSL}${STRAIGHT_SCALE_GLSL}
void main() {
  float a = vAlpha * chartRimCov(vCssPos) * uColor.a * hypEdgeFade() * wholeAt(straightScale(vCssPos));
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

export const KAGOME_POLY_VS = `${GLSL_HEAD}layout(location=0) in vec2 aPos;
layout(location=1) in float aAlpha;
uniform vec2 uSize;
out float vAlpha;
out vec2 vCssPos;
${NDC_GLSL}
void main() { vAlpha = aAlpha; vCssPos = aPos; gl_Position = toNdc(aPos, uSize); }`;

export const KAGOME_POLY_FS = COMMA_FS;

// Chart-aware 2-pass exact Lie-group flow blur for UHP (uChart == 1), Klein disc (uChart == 2), the band (uChart == 4), and the radial views, the geodesic strip and the ring (uChart == 5).
export const FLOW_CHART_VS = QUAD_VS;

/** What every pass of the shutter is told: the picture it reads, its size, and its moments. */
export const FLOW_COMMON_HEAD = `${GLSL_HEAD}uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec2 uCssSize;
uniform vec2 uDstInv;
uniform int uTaps;
uniform vec2 uJit;
uniform vec4 uTapsMat[${FLOW_MAX_TAPS}];
`;

/**
 * The rim of a picture that is zoomed, or taken along whole by a hand, goes with the pattern inside: a place that it has crossed since the picture before has as much of the plane as it had for as long as it had it, and nothing for the
 * rest. The sharp picture has nothing there, so a moment that stands outside of the rim is one with no light in it, and it counts. Past 16 times it is so by itself (chain-gl-deep.js). Until Mon 28 Dec 2026 such moments were left out below,
 * and the picture was cut where the rim stands now: that edge stood sharp in a smeared picture, 10 to 16 px from the last one at 2.5 % a picture.
 * onPlane: is there anything at the place q, in the rim's radii from the middle? Inside of the rim, by half a px, there is, and outside of it where an earlier pass has laid something: that goes as the rim beside it does. (The sharp picture goes a few px
 * past the rim, and is cut there.) Then q is a place of the plane, and `past`, how far outside of that it stood.
 * rimWent: how the place q was to the disc over the exposure: 1, inside all along, as most of it, and then no moment of it asks for the rim; 0, the rim went by; -1, beside it all along, as most of a window, and asks nothing of the picture.
 * uFromSharp: 1 in the pass that reads the sharp picture itself. uGrownAll: by how much the zoom of the whole exposure makes larger, less one. (Said here and not in the text: a program's first draws are shared out by how long its text is, first-draw.js.)
 */
const RIM_GOES_GLSL = `
uniform float uFromSharp, uGrownAll;
float rimWent(vec2 q, vec2 pivot, float rimPx) { float out1 = length(q) - 1.0, way = uGrownAll * length(q - pivot) + 2.0 / rimPx; return out1 > way ? -1.0 : out1 < -way ? 1.0 : 0.0; }
bool onPlane(inout vec2 q, float rimPx, out vec2 past) {
  float held = 1.0 - min(0.0005, 1.0 / rimPx), r2 = dot(q, q);
  past = vec2(0.0);
  if (r2 < held) return true;
  if (uFromSharp > 0.5) return false;
  vec2 on = q * sqrt(held / r2);
  past = q - on;
  q = on;
  return true;
}
`;

export const FLOW_CHART_FS = `${FLOW_COMMON_HEAD}uniform float uApplyRim;
uniform float uDpr;
uniform int uChart;
uniform vec4 uRect;
uniform vec4 uSrcRect;
uniform vec4 uUhp;
uniform vec4 uLabGen;
uniform vec2 uLabSpan;
uniform vec2 uZoomSpan;
uniform vec2 uZoomPivot;   // (a round chart: the point that a zoom leaves where it is, in the rim's radii from the middle)
uniform vec4 uLabGate;
uniform int uFast;
uniform float uTapPhase;
out vec4 o;
${SRGB_LINEAR_GLSL}${LAB_FLOW_GLSL}${RADIAL_GLSL}${STRIP_SLIDE_GLSL}${RIM_GOES_GLSL}
// (a round chart that is not Poincare's disc, to it and back: Klein's disc, and a radial view, chart 5; q and what is
//  returned are in the rim's radii)
vec2 roundToW(vec2 q, float r2) {
  if (uChart == 5) { vec3 Q = radialToQ(q); return Q.xy / (1.0 + Q.z); }
  return q / (1.0 + sqrt(max(0.0, 1.0 - r2)));
}
// (a radial view's rim is a circle of the plane, and what moves comes in across it: a moment that stands past the rim, where
//  the picture has nothing, is taken at the rim, a pixel and a half inside. Left where it stood it was dark, and the rim was
//  dark on the side a fast slide came from, as far in as the slide went in a frame. To Tue 22 Dec 2026)
vec2 roundFromW(vec2 w) {
  if (uChart == 5) {
    float d = max(1e-7, 1.0 - dot(w, w));
    vec2 k = radialFromQ(vec3(2.0 * w, 1.0 + dot(w, w)) / d);
    float held = 1.0 - 1.5 * uCssSize.y / (float(textureSize(uSrc, 0).y) * uRect.z), r = length(k);
    return r > held ? k * (held / r) : k;
  }
  return (2.0 * w) / (1.0 + dot(w, w));
}
// (where a move of the camera takes the place q of the picture, whose place in Poincare's disc is w)
vec2 roundGone(vec4 g, vec2 q, vec2 w) { return uChart == 5 && slidesStrip(g) ? slidOnStrip(g, q) : roundFromW(labApply(g, w)); }
vec2 uhpMobApply(vec4 m, vec2 z) {
  float dr = m.z * z.x + m.w, di = m.z * z.y;
  float invD = 1.0 / max(1e-20, dr * dr + di * di);
  return vec2(((m.x * z.x + m.y) * dr + m.x * z.y * di) * invD, z.y * invD);
}
// (the band in the half-plane's coordinates: the strip's middle is at uRect.xy, up is up, and zs is a zoom about it)
vec2 bandToW(vec2 css) {
  vec2 z = (uCssSize.y > uCssSize.x ? vec2(css.y - uRect.y, uRect.x - css.x) : (css - uRect.xy)) / uUhp.y;
  return exp(z.x) * vec2(-sin(z.y), cos(z.y));
}
vec2 bandFromW(vec2 w, float zs) {
  vec2 z = vec2(0.5 * log(max(1e-20, dot(w, w))), atan(-w.x, w.y)) * (zs * uUhp.y);
  return uRect.xy + (uCssSize.y > uCssSize.x ? vec2(-z.y, z.x) : z);
}
bool inBand(vec2 css) { return abs(uCssSize.y > uCssSize.x ? css.x - uRect.x : css.y - uRect.y) < 1.5706 * uUhp.y; }
/** The place on the band, css px, of the pass's moment j. */
vec2 bandAt(int j, vec2 w, float ph, float invN) {
  return bandFromW(uhpMobApply(uTapsMat[j], w), exp(mix(uZoomSpan.x, uZoomSpan.y, (float(j) + ph) * invN)));
}
vec2 discToChartCss(vec2 w) {
  if (uChart == 4) {
    float m = dot(w, w);
    vec2 z = vec2(atanh(clamp(2.0 * w.x / (1.0 + m), -0.9999999, 0.9999999)), atan(2.0 * w.y, 1.0 - m)) * uUhp.y;
    return uRect.xy + (uCssSize.y > uCssSize.x ? vec2(-z.y, z.x) : z);
  }
  if (uChart == 1) {
    vec2 wr = vec2(uUhp.z * w.x - uUhp.w * w.y, uUhp.w * w.x + uUhp.z * w.y);
    float d = max(1e-8, wr.x * wr.x + (1.0 - wr.y) * (1.0 - wr.y));
    return vec2(uRect.x, uUhp.x) + (vec2(2.0 * wr.x, max(0.0, 1.0 - dot(wr, wr))) / d) * uUhp.y;
  }
  return uRect.xy + roundFromW(w) * uRect.z;
}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  float invN = 1.0 / float(uTaps);
  // (where in its part of the span a tap stands: uTapPhase, or a pixel's own place when the pass is jittered)
  float ph = uJit.x > 0.5 ? ${tapNoiseGlsl('uJit.y')} : uTapPhase;

  if (uFast == 1 && uLabGate.y <= 0.0) {
    vec2 invCss = 1.0 / uCssSize;
    bool zooms = abs(uZoomSpan.x) + abs(uZoomSpan.y) > 1e-6;     // (which takes the rim along: RIM_GOES_GLSL)
    if (uChart == 4) {
      bool bandUpright = uCssSize.y > uCssSize.x;
      if (!zooms && abs(bandUpright ? (cssPos.x - uRect.x) : (cssPos.y - uRect.y)) >= 1.5706 * uUhp.y) { o = encodeOut(sampleLin(uv0)); return; }
      vec2 w = bandToW(cssPos);
      if (uJit.x > 0.5) {
        vec4 gs = labExp((uLabSpan.y - uLabSpan.x) * ph * invN);
        w = uhpMobApply(vec4(gs.x + gs.z, gs.y - gs.w, -gs.y - gs.w, gs.x - gs.z), w);
      }
      bool plain = uJit.x <= 0.5 && !zooms;
      vec4 acc = vec4(0.0);
      float wSum = 0.0;
      if (uJit.x <= 0.5 && uTaps > 7) {
        // (a place's way through the pass is smooth: five of its moments by the strip's own map, and the others on the
        // curve of the fourth degree through those five, a tenth of a pixel off it at a step of 400 css px. A logarithm
        // and an arc tangent for every moment took two thirds of the card's time for a frame of the band: his note of
        // Sat 19 Dec 2026, 14:42, of 3333 on the iPad, "scrolling in the band mode is extremely slow")
        int l4 = uTaps - 1, l1 = l4 / 4, l2 = l4 / 2, l3 = (3 * l4) / 4;
        float s1 = float(l1), s2 = float(l2), s3 = float(l3), s4 = float(l4);
        vec2 p0 = bandAt(0, w, ph, invN), p1 = bandAt(l1, w, ph, invN), p2 = bandAt(l2, w, ph, invN), p3 = bandAt(l3, w, ph, invN), p4 = bandAt(l4, w, ph, invN);
        vec2 a = (p1 - p0) / s1, b = (p2 - p1) / (s2 - s1), c = (p3 - p2) / (s3 - s2), d = (p4 - p3) / (s4 - s3);
        vec2 ab = (b - a) / s2, bc = (c - b) / (s3 - s1), cd = (d - c) / (s4 - s2), abc = (bc - ab) / s3, bcd = (cd - bc) / (s4 - s1), abcd = (bcd - abc) / s4;
        for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
          if (j >= uTaps) break;
          float s = float(j);
          vec2 posj = p0 + s * (a + (s - s1) * (ab + (s - s2) * (abc + (s - s3) * abcd)));
          if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= 0.0 && posj.y <= uCssSize.y) {
            if (!zooms || uFromSharp < 0.5 || inBand(posj)) acc += sampleLin(clamp(posj * invCss, vec2(0.0), vec2(1.0)));
            wSum += 1.0;
          }
        }
        o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
        return;
      }
      for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        // (a slide along the strip, the sheet's own: every place goes as far, and needs no logarithm)
        vec4 m = uTapsMat[j];
        float ds = log(m.x / m.w) * uUhp.y;
        vec2 posj = plain && abs(m.y) + abs(m.z) < 1e-6 ? cssPos + (bandUpright ? vec2(0.0, ds) : vec2(ds, 0.0))
          : bandFromW(uhpMobApply(m, w), exp(mix(uZoomSpan.x, uZoomSpan.y, (float(j) + ph) * invN)));
        if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= 0.0 && posj.y <= uCssSize.y) {
          if (!zooms || uFromSharp < 0.5 || inBand(posj)) acc += sampleLin(clamp(posj * invCss, vec2(0.0), vec2(1.0)));
          wSum += 1.0;
        }
      }
      o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
      return;
    }
    if (uChart == 1) {
      vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
      if (uhp.y <= 0.0001 && !zooms) { o = encodeOut(sampleLin(uv0)); return; }
      if (uJit.x > 0.5) {
        vec4 gs = labExp((uLabSpan.y - uLabSpan.x) * ph * invN);
        float pr = uUhp.z * gs.z - uUhp.w * gs.w, pi = uUhp.w * gs.z + uUhp.z * gs.w;
        uhp = uhpMobApply(vec4(gs.x + pi, pr + gs.y, pr - gs.y, gs.x - pi), uhp);
      }
      vec4 acc = vec4(0.0);
      float wSum = 0.0;
      vec2 origin = vec2(uRect.x, uUhp.x);
      for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        vec2 uhpj = uhpMobApply(uTapsMat[j], uhp);
        if (zooms) {
          float zScale = exp(mix(uZoomSpan.x, uZoomSpan.y, (float(j) + ph) * invN));
          uhpj = vec2(uhpj.x * zScale, 1.0 - (1.0 - uhpj.y) * zScale);
        }
        vec2 posj = origin + uhpj * uUhp.y;
        if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= 0.0 && posj.y <= uCssSize.y) {
          if (uhpj.y > 0.0001 || uFromSharp < 0.5) acc += sampleLin(clamp(posj * invCss, vec2(0.0), vec2(1.0)));
          wSum += 1.0;
        }
      }
      o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
      return;
    }
    vec2 q = (cssPos - uRect.xy) / uRect.z;
    float rimCov = uApplyRim > 0.5 && !zooms ? clamp(0.5 - (length(cssPos - uRect.xy) - uRect.z) * max(1.0, uDpr), 0.0, 1.0) : 1.0;
    float went = zooms ? rimWent(q, uZoomPivot, uRect.z) : 1.0;
    if (rimCov <= 0.002 || went < 0.0) { o = vec4(0.0); return; }
    float r2 = dot(q, q);
    if (r2 >= 0.9999 && !zooms) {
      if (uApplyRim <= 0.5) { o = uSrcRect.w > 0.5 ? vec4(0.0) : encodeOut(sampleLin(uv0)); return; }
      q *= inversesqrt(r2) * 0.999;
      r2 = dot(q, q);
    }
    vec2 w = zooms ? q : roundToW(q, r2);
    vec4 own = uJit.x > 0.5 ? labExp((uLabSpan.y - uLabSpan.x) * ph * invN) : vec4(1.0, 0.0, 0.0, 0.0);
    if (uJit.x > 0.5) { q = !zooms && uChart == 5 && slidesStrip(own) ? slidOnStrip(own, q) : q; w = labApply(own, w); }
    vec2 srcCenter = uSrcRect.z > 0.0 ? uSrcRect.xy : uRect.xy;
    float srcR = uSrcRect.z > 0.0 ? uSrcRect.z : uRect.z;
    vec4 acc = vec4(0.0);
    if (!zooms) {
      for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        vec2 posj = srcCenter + roundGone(uTapsMat[j], q, w) * srcR;
        acc += sampleLin(clamp(posj * invCss, vec2(0.0), vec2(1.0)));
      }
      vec4 outCol = encodeOut(acc * invN);
      o = uApplyRim > 0.5 ? vec4(outCol.rgb * rimCov, outCol.a * rimCov) : outCol;
      return;
    }
    float zScale = exp(mix(uZoomSpan.x, uZoomSpan.y, ph * invN)), zStep = exp((uZoomSpan.y - uZoomSpan.x) * invN);
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      // (a hand zooms first, about the place that it leaves where it is, and slides and turns then)
      vec2 qj = mix(uZoomPivot, q, zScale), past = vec2(0.0);
      zScale *= zStep;
      if (went < 0.5 && !onPlane(qj, uRect.z, past)) continue;
      vec2 wj = roundToW(qj, dot(qj, qj));
      if (uJit.x > 0.5) { qj = uChart == 5 && slidesStrip(own) ? slidOnStrip(own, qj) : qj; wj = labApply(own, wj); }
      vec2 posj = srcCenter + (roundGone(uTapsMat[j], qj, wj) + past) * srcR;
      acc += sampleLin(clamp(posj * invCss, vec2(0.0), vec2(1.0)));
    }
    o = encodeOut(acc * invN);
    return;
  }

  vec2 w;
  float rimCovK = 1.0;
  if (uChart == 4) {
    vec2 z = (uCssSize.y > uCssSize.x ? vec2(cssPos.y - uRect.y, uRect.x - cssPos.x) : (cssPos - uRect.xy)) / uUhp.y;
    if (abs(z.y) >= 1.5706) { o = encodeOut(sampleLin(uv0)); return; }
    w = vec2(sinh(z.x), sin(z.y)) / (cosh(z.x) + cos(z.y));
  } else if (uChart == 1) {
    vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
    if (uhp.y <= 0.0001) { o = encodeOut(sampleLin(uv0)); return; }
    float d = uhp.x * uhp.x + (uhp.y + 1.0) * (uhp.y + 1.0);
    vec2 wr = vec2(2.0 * uhp.x, dot(uhp, uhp) - 1.0) / d;
    w = vec2(uUhp.z * wr.x + uUhp.w * wr.y, -uUhp.w * wr.x + uUhp.z * wr.y);
  } else {
    vec2 q = (cssPos - uRect.xy) / uRect.z;
    rimCovK = uApplyRim > 0.5 ? clamp(0.5 - (length(cssPos - uRect.xy) - uRect.z) * max(1.0, uDpr), 0.0, 1.0) : 1.0;
    if (uApplyRim > 0.5 && rimCovK <= 0.002) { o = vec4(0.0); return; }
    float r2 = dot(q, q);
    if (r2 >= 0.9999) {
      if (uApplyRim <= 0.5) { o = encodeOut(sampleLin(uv0)); return; }
      q *= inversesqrt(r2) * 0.999;
      r2 = dot(q, q);
    }
    w = roundToW(q, r2);
  }

  float g = 1.0;
  if (uLabGate.y > 0.0) {
    vec2 p1 = discToChartCss(labApply(labExp(uLabGate.z), w));
    g = smoothstep(uLabGate.x, uLabGate.y, length(p1 - cssPos));
  }

  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec2 posj = discToChartCss(labApply(labExp(tau), w));
    if (uChart == 2 || uChart == 5 || (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= (uChart == 4 ? 0.0 : uUhp.x) && posj.y <= uCssSize.y)) {
      acc += sampleLin(clamp(posj / uCssSize, vec2(0.0), vec2(1.0)));
      wSum += 1.0;
    }
  }
  vec4 finCol = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
  o = (uApplyRim > 0.5 && (uChart == 2 || uChart == 5)) ? vec4(finCol.rgb * rimCovK, finCol.a * rimCovK) : finCol;
}`;

export const FLOW_DISC_FAST_FS = `${FLOW_COMMON_HEAD}uniform float uApplyRim;
uniform float uDpr;
uniform vec4 uRect;
uniform vec4 uSrcRect;
uniform vec4 uLabGen;
uniform vec2 uLabSpan;
uniform vec2 uZoomSpan;
uniform vec2 uZoomPivot;
uniform float uTapPhase;
out vec4 o;
${SRGB_LINEAR_GLSL}${LAB_FLOW_GLSL}${RIM_GOES_GLSL}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  bool zooms = abs(uZoomSpan.x) + abs(uZoomSpan.y) > 1e-6;
  float rimCov = uApplyRim > 0.5 && !zooms ? clamp(0.5 - (length(cssPos - uRect.xy) - uRect.z) * max(1.0, uDpr), 0.0, 1.0) : 1.0;
  if (rimCov <= 0.002) { o = vec4(0.0); return; }
  vec2 w = (cssPos - uRect.xy) / uRect.z, q = w;
  float went = zooms ? rimWent(q, uZoomPivot, uRect.z) : 1.0;
  if (went < 0.0) { o = vec4(0.0); return; }
  float wR2 = dot(w, w), rimAlpha = 1.0;
  if (wR2 >= 0.9999 && !zooms) {
    if (uApplyRim <= 0.5) {
      if (wR2 >= 1.04) { o = uSrcRect.w > 0.5 ? vec4(0.0) : encodeOut(sampleLin(uv0)); return; }
      rimAlpha = 1.0 - smoothstep(0.9999, 1.04, wR2);
    }
    w *= inversesqrt(wR2) * 0.999;
  }
  float invN = 1.0 / float(uTaps);
  float ph = uTapPhase;
  vec4 own = vec4(1.0, 0.0, 0.0, 0.0);
  if (uJit.x > 0.5) {
    ph = ${tapNoiseGlsl('uJit.y')};
    own = labExp((uLabSpan.y - uLabSpan.x) * ph * invN);
    w = labApply(own, w);
  }
  vec2 invCss = 1.0 / uCssSize;
  vec2 uvOrigin = (uSrcRect.z > 0.0 ? uSrcRect.xy : uRect.xy) * invCss;
  vec2 uvScale = vec2(uSrcRect.z > 0.0 ? uSrcRect.z : uRect.z) * invCss;
  vec4 acc = vec4(0.0);
  if (!zooms) {
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      acc += sampleLin(clamp(uvOrigin + labApply(uTapsMat[j], w) * uvScale, vec2(0.0), vec2(1.0)));
    }
  } else {
    float zScale = exp(mix(uZoomSpan.x, uZoomSpan.y, ph * invN)), zStep = exp((uZoomSpan.y - uZoomSpan.x) * invN);
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      vec2 wj = mix(uZoomPivot, q, zScale), past = vec2(0.0);              // (the zoom first, as in the chart's pass)
      zScale *= zStep;
      if (went < 0.5 && !onPlane(wj, uRect.z, past)) continue;
      if (uJit.x > 0.5) wj = labApply(own, wj);
      acc += sampleLin(clamp(uvOrigin + (labApply(uTapsMat[j], wj) + past) * uvScale, vec2(0.0), vec2(1.0)));
    }
  }
  vec4 blurLin = acc * invN;
  vec4 outCol = (uApplyRim <= 0.5 && rimAlpha < 0.999)
    ? encodeOut(mix(uSrcRect.w > 0.5 ? vec4(0.0) : sampleLin(uv0), blurLin, rimAlpha))
    : encodeOut(blurLin);
  o = uApplyRim > 0.5 ? vec4(outCol.rgb * rimCov, outCol.a * rimCov) : outCol;
}`;

// (uShaped and uTapW: the fluid's last pass weighs its moments by the exposure's shape, fluid-shaders-flow-h.js. The pane
//  makes its soft end out of two even passes and sets neither: alike.)
export const FLOW_PLANE_FAST_FS = `${FLOW_COMMON_HEAD}uniform vec4 uRect;
uniform vec4 uLatE;
uniform vec4 uLatInv;
uniform int uPureTrans;
uniform vec4 uJitStep;
uniform float uTapW[${FLOW_MAX_TAPS}];
uniform float uShaped;
out vec4 o;
${SRGB_LINEAR_GLSL}
vec2 wrapPos(vec2 pos, float mode) {
  vec2 d = 0.5 * uCssSize - pos;
  if (mode > 1.5) {
    vec2 ij = floor(vec2(uLatInv.x * d.x + uLatInv.y * d.y, uLatInv.z * d.x + uLatInv.w * d.y) + 0.5);
    return pos + ij.x * uLatE.xy + ij.y * uLatE.zw;
  }
  if (mode > 0.5) {
    float i = floor(dot(d, uLatE.xy) / max(1e-6, dot(uLatE.xy, uLatE.xy)) + 0.5);
    return pos + i * uLatE.xy;
  }
  return pos;
}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv, cssPos = uv0 * uCssSize, invCss = 1.0 / uCssSize;
  float mode = uRect.w;
  float ph = uJit.x > 0.5 ? ${tapNoiseGlsl('uJit.y')} : 0.0;
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  // A spinning ring has no lattice. With a linear upright texture,
  // uniform weights and no jitter we can sample all the taps together.
  // Mask out the samples that left the viewport, keeping the same edge
  // normalization and exposure as the general plane pass below.
  if (mode == 0.0 && uPureTrans == 0 && uShaped == 0.0 && uJit.x == 0.0 && uSrcLinear > 0.5 && uSrcFlipY < 0.5) {
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      vec4 m = uTapsMat[j];
      vec2 pos = uRect.xy + vec2(m.x * w.x - m.y * w.y + m.z, m.y * w.x + m.x * w.y + m.w) * uRect.z;
      float valid = float(all(greaterThanEqual(pos, vec2(0.0))) && all(lessThanEqual(pos, uCssSize)));
      acc += valid * texture(uSrc, clamp(pos * invCss, vec2(0.0), vec2(1.0)));
      wSum += valid;
    }
    o = encodeOut(wSum > 0.0 ? acc / wSum : texture(uSrc, uv0));
    return;
  }
  vec2 basePos = cssPos + ph * uJitStep.xy;
  if (uPureTrans == 0 && uJit.x > 0.5) {
    float tau = ph * uJitStep.w, th = ph * uJitStep.x, c = cos(th), s = sin(th);
    float A = abs(th) > 1e-4 ? s / th : 1.0 - (th * th) / 6.0;
    float B = abs(th) > 1e-4 ? (1.0 - c) / th : 0.5 * th;
    w = vec2(c * w.x - s * w.y, s * w.x + c * w.y) + tau * vec2(uJitStep.y * A - uJitStep.z * B, uJitStep.y * B + uJitStep.z * A);
  }
  for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    vec4 m = uTapsMat[j];
    vec2 pos = uPureTrans == 1
      ? (basePos + m.zw)
      : (uRect.xy + vec2(m.x * w.x - m.y * w.y + m.z, m.y * w.x + m.x * w.y + m.w) * uRect.z);
    if (pos.x < 1.0 || pos.x > uCssSize.x - 1.0 || pos.y < 1.0 || pos.y > uCssSize.y - 1.0) {
      vec2 wp = wrapPos(pos, mode);
      if (wp.x >= 0.0 && wp.x <= uCssSize.x && wp.y >= 0.0 && wp.y <= uCssSize.y) pos = wp;
    }
    if (mode > 0.5 || (pos.x >= 0.0 && pos.x <= uCssSize.x && pos.y >= 0.0 && pos.y <= uCssSize.y)) {
      float light = uShaped > 0.5 ? uTapW[j] : 1.0;
      acc += light * sampleLin(clamp(pos * invCss, vec2(0.0), vec2(1.0)));
      wSum += light;
    }
  }
  o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
}`;

// The flat pattern's shutter on the projective chart and on Riemann's sphere. A moment's sample is taken where the pixel's
// point stood then: by the plane's step carried through the chart, and on Riemann's sphere by the sphere's own turn. The
// page has that as a matrix for each of five moments (uWay: e-chart-motion.js, chartWay). wayTo makes a place of one, and
// the pixel's way is a polynomial through its five. On the projective chart a place is told in the disc's radii from its middle; on the ball in px from one of the
// picture's own places (ball-near.js), or there would be no digits left for it far in. uRect has that place and that unit, and nothing below asks which it is but where the chart itself is meant (onBall). The moments stand at (j + phase) / uTaps of the exposure, or at a
// pixel's own part of a part along when jittered, as in the plane's pass; a zoom over the step (uZoomSpan, uGrown; uGrownAll: by the end of all
// passes) widens the picture about the point that it leaves where it is (uZoomPivot). Of a pixel whose whole way is on the picture nothing more is asked, and that is nearly every one.
// A sample that falls off the screen, or behind the sphere, goes by the pattern's lattice (plane units) to the copy nearest
// the plane point at the screen's centre (uLatMode.yz: copyOf). If that copy is off the screen too, a sample still on the
// sphere's front and inside the disc is taken at the screen's edge, as the plane's pass takes it; one behind the sphere or
// past the disc is left out; but where a zoom has brought the disc's edge out over a place, the moments before that are of the ground.
// (Until Sat 26 Dec 2026 they were left out too, and a zoom made the picture brighter toward the edge the faster it went. Until Tue 15 Dec 2026 the first kind was left out as well. Zoomed in past a lattice cell, near
// the edge that the motion comes from, both passes then lost the moments past the edge, and the second no longer filled
// between the first's: an outline stood in copies a first-pass pitch apart, a comb, at his view of 442 on Riemann's sphere
// at zoom 5 and x16.) The disc's own edge keeps the sharp picture's coverage: the moments are averaged as colours of what
// they cover and laid back with the pixel's own (uDpr: device px of the target to a CSS px). And the ball's shade stands on
// the ball, while what moves goes by under it: the pass that comes to the screen lays it on the exposed picture (uShade), as
// the resting picture has it.
const WAY_K = [0, 1, 2, 3, 4];
export const FLOW_ECHART_FS = `${FLOW_COMMON_HEAD}uniform vec4 uRect;   // where the places are told from, CSS px from the left and from the foot; how many px their unit has; and the chart
uniform vec2 uGround;  // a corner of the picture where its ground is
uniform float uParam;
uniform vec2 uZoomSpan;
uniform vec2 uZoomPivot;
uniform mat4 uWay[${WAY_PARTS}];
uniform float uGrown[${WAY_PARTS}];
uniform float uGrownAll;
uniform float uPast;
uniform vec4 uSlid[${WAY_PARTS}];   // on the ball: what the plane's own motion adds to a place of it by each of those moments
uniform float uSlides;  // 1: it has one
uniform vec4 uLatE;
uniform vec4 uLatInv;
uniform vec4 uLatMode;
uniform float uTapPhase;
uniform float uDpr;
uniform float uSrcTransparent;
uniform float uShade;
out vec4 o;
${SRGB_LINEAR_GLSL}${BALL_GLSL}${BALL_BACK_GLSL}
bool onBall() { return uRect.w > 1.5; }
// A place of the picture, u: the chart's point of its sphere (p, a unit long), and that as it is told here (at); how far inside of the edge it is, and how high over it toward the eye, in the same unit.
void placeOf(vec2 u, out vec3 p, out vec3 at, out float inside, out float tall) {
  if (onBall()) { float room, up; at = ballAt(u, room, up); p = ballUnit(at, up); inside = -ballRim(room); tall = up / uBall1.x; return; }
  float r2 = dot(u, u);
  p = at = vec3(u, sqrt(max(0.0, 1.0 - r2)));
  inside = 1.0 - sqrt(r2); tall = p.z;
}
float outside(vec2 u) { return onBall() ? ballRim(ballRoom(u)) : length(u) - 1.0; }
// from there to where its point stood at one of the five moments, since when a zoom has made the picture larger by the share grown (z: toward the eye)
vec3 wayTo(mat4 way, vec4 slid, float grown, vec3 p, vec3 at) {
  vec3 e = (way * vec4(p, 1.0)).xyz;
  if (!onBall()) { float q = dot(e, 2.0 * p + e), n = sqrt(1.0 + q); e = (e - p * (q / (1.0 + n))) / n; }
  else if (uSlides > 0.5) { float px; vec2 w = ballPlane(at + e, px); e = ballFrom(w + ballMul(slid.xy, w) + slid.zw) - at; }
  return vec3(e.xy + (at.xy + e.xy - uZoomPivot) * grown, e.z);
}
// the copy, by the lattice, of what the chart shows at the place p that is nearest the middle of the screen: whether the picture has it, and where
bool copyOf(vec3 p, float zs, out vec2 pos) {
  vec3 q = vec3(uZoomPivot + (p.xy - uZoomPivot) / zs, p.z);
  float px;
  vec2 w = onBall() ? ballPlane(q, px) : uParam * q.xy / max(1e-6, q.z), d = uLatMode.yz - w;
  if (uLatMode.x > 1.5) {
    vec2 ij = floor(vec2(uLatInv.x * d.x + uLatInv.y * d.y, uLatInv.z * d.x + uLatInv.w * d.y) + 0.5);
    w += ij.x * uLatE.xy + ij.y * uLatE.zw;
  } else {
    w += floor(dot(d, uLatE.xy) / max(1e-12, dot(uLatE.xy, uLatE.xy)) + 0.5) * uLatE.xy;
  }
  q = onBall() ? ballFrom(w) : normalize(vec3(w / uParam, 1.0));
  bool faces = onBall() ? ballUp(q) > 0.0 : q.z > 0.0;
  q.xy = uZoomPivot + (q.xy - uZoomPivot) * zs;
  pos = uRect.xy + q.xy * uRect.z;
  return faces && outside(q.xy) < 0.0 && all(greaterThanEqual(pos, vec2(0.0))) && all(lessThanEqual(pos, uCssSize));
}
// the pixel's way: a polynomial of the time through the places of p at those five, less p itself
void wayOf(vec3 p, vec3 at, out vec3 a[${WAY_PARTS}]) {
  vec3 ${WAY_K.map((i) => `e${i} = wayTo(uWay[${i}], uSlid[${i}], uGrown[${i}], p, at)`).join(', ')};
  ${WAY_K.map((k) => `a[${k}] = ${WAY_K.map((i) => `(${WAY_FIT[i][k].toFixed(6)}) * e${i}`).join(' + ')};`).join('\n  ')}
}
// Past the edge there is what the picture has there, nothing or the ground. By the edge a line that he drew goes over it, by its round end (uPast, px): that ink goes with the edge, and is told
// from the edge's own place. And where a zoom has drawn the edge in, the ball had the place before.
vec4 pastEdge(vec2 u, vec2 uv0, float ph) {
  // (out1: the place from the middle, in radii; bend: 1 over the radius, in the places' unit)
  float bend = onBall() ? uBall1.x : 1.0, inside, tall;
  vec2 went = (u - uZoomPivot) * uGrownAll, out1 = onBall() ? uBall0.zw + uBall1.x * u : u;
  if (outside(u + clamp(-dot(out1, went) / max(1e-30, bend * dot(went, went)), 0.0, 1.0) * went) * uRect.z > uPast) return sampleLin(uv0);
  vec2 by = u - normalize(out1) * (outside(u) + (onBall() ? min(1e-4 / bend, 0.25) : 1e-4));
  vec4 acc = vec4(0.0), around = sampleLin(uGround);
  vec3 p, at, a[${WAY_PARTS}];
  placeOf(by, p, at, inside, tall);
  wayOf(p, at, a);
  float part = 1.0 / float(uTaps), grew = exp(uZoomSpan.x + ph * uZoomSpan.y), more = exp(uZoomSpan.y), n = 0.0;   // (by how much the picture has grown since the moment, and from one to the next)
  for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    float s = (float(j) + ph) * part;
    vec3 gone = a[0] + s * (a[1] + s * (a[2] + s * (a[3] + s * a[4])));
    vec2 q = by + gone.xy + (u - by) * grew, pos = uRect.xy + q * uRect.z;
    float was = outside(uZoomPivot + (u - uZoomPivot) * grew);
    grew *= more;
    if (tall + gone.z <= 0.0 || any(lessThan(pos, vec2(0.0))) || any(greaterThan(pos, uCssSize))) continue;
    vec4 has = sampleLin(pos / uCssSize);
    // (what has gone in from the edge since is a whole line there, and a third of one reached the edge, the less the farther out: clocks-shutter-gl.js, ended)
    if (was > 0.0 && outside(q) < 0.0) { float left = max(0.0, 1.0 - was * uRect.z / max(uPast, 1e-3)); has = mix(around, has, left * left / 3.0); }
    acc += has;
    n += 1.0;
  }
  return n > 0.0 ? acc / n : sampleLin(uv0);
}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv, cssPos = uv0 * uCssSize, u = (cssPos - uRect.xy) / uRect.z;
  float inside, tall, ph = uJit.x > 0.5 ? ${tapNoiseGlsl('uJit.y')} : uTapPhase, part = 1.0 / float(uTaps);
  vec3 p, at, a[${WAY_PARTS}];
  placeOf(u, p, at, inside, tall);
  if (inside <= 0.0) {
    o = encodeOut(pastEdge(u, uv0, ph));
    if (uShade > 0.5) { vec3 pScreen = vec3(p.xy, 0.0); o.rgb *= ${GLOBE_SHADE_GLSL}; }
    return;
  }
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  wayOf(p, at, a);
  vec3 reach = ${WAY_K.map((k) => `abs(a[${k}])`).join(' + ')};
  vec2 far = reach.xy * uRect.z, toUv = uRect.z / uCssSize;
  if (reach.z < tall && length(reach.xy) < inside && all(greaterThan(cssPos, far)) && all(lessThan(cssPos + far, uCssSize))) {
    vec2 b0 = uv0 + a[0].xy * toUv, ${WAY_K.slice(1).map((k) => `b${k} = a[${k}].xy * toUv`).join(', ')};
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      float s = (float(j) + ph) * part;
      acc += sampleLin(b0 + s * (b1 + s * (b2 + s * (b3 + s * b4))));
    }
    wSum = float(uTaps);
  } else {
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      float s = (float(j) + ph) * part;
      vec3 gone = a[0] + s * (a[1] + s * (a[2] + s * (a[3] + s * a[4]))), to = at + gone;
      vec2 pos = cssPos + gone.xy * uRect.z, there;
      // (a zoom that has brought the edge out over a place found the ground there, and the picture has that past its edge)
      bool faces = tall + gone.z > 0.0, ground = faces && outside(to.xy) >= 0.0;
      if (!(faces && all(greaterThanEqual(pos, vec2(0.0))) && all(lessThanEqual(pos, uCssSize)))) {
        if (ground) continue;
        if (uLatMode.x > 0.5 && copyOf(to, exp(uZoomSpan.x + (float(j) + ph) * uZoomSpan.y), there)) pos = there;
        else if (!faces) continue;
      }
      acc += sampleLin(clamp(pos / uCssSize, vec2(0.0), vec2(1.0)));
      wSum += 1.0;
    }
  }
  vec4 mean = wSum > 0.0 ? acc / wSum : sampleLin(uv0);
  float cov = clamp(0.5 + inside * uRect.z * uDpr, 0.0, 1.0);
  // (the edge that a zoom moves is in the mean itself: a moment has as much of the ball as it had then)
  if (uGrown[4] != 0.0) o = encodeOut(mean);
  else if (uSrcTransparent > 0.5) { o = encodeOut(mean * cov); return; }
  else o = encodeOut(acc.a <= 1e-5 ? sampleLin(uv0) : vec4(acc.rgb / acc.a * cov, cov));
  if (uShade > 0.5) { vec3 pScreen = p; o.rgb *= ${GLOBE_SHADE_GLSL}; }
}`;
