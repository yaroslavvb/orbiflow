// render3d-shaders.js — the GLSL of the 3D pane (render3d.js, whose top says how a frame is drawn): the surface and its
// depth, the lines, the markers, the shutter's two passes.

import { EXPOSE_LAYERS } from './render3d-shutter.js';
import { WAY_ROUND_GLSL } from '../../blur3.js';

export const SURF_VS = `#version 300 es
invariant gl_Position;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in float aTint;
layout(location=3) in vec2 aUV;
layout(location=4) in float aFade;
uniform mat4 uProj, uView;
out vec3 vN;
out vec3 vV;
out float vTint;
out vec2 vUV;
out float vFade;
void main() {
  vec4 mv = uView * vec4(aPos, 1.0);
  float l = length(aNrm);
  vN = mat3(uView) * (l > 0.0 ? aNrm / l : vec3(0.0, 0.0, 1.0));
  vV = -mv.xyz;
  vTint = aTint;
  vUV = aUV;
  vFade = aFade;
  gl_Position = uProj * mv;
}`;

// The passes that only write depth and stencil: the same positions (invariant), nothing to shade.
export const DEPTH_VS = `#version 300 es
invariant gl_Position;
layout(location=0) in vec3 aPos;
uniform mat4 uProj, uView;
void main() {
  vec4 mv = uView * vec4(aPos, 1.0);
  gl_Position = uProj * mv;
}`;
export const DEPTH_FS = `#version 300 es
precision mediump float;
out vec4 o;
void main() { o = vec4(0.0); }`;
// One triangle that covers the canvas (to rewrite the stencil buffer in one go).
export const FULL_VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// The shutter's two passes (see "The shutter" at the top of render3d.js; exposedValue in render3d-shutter.js is their twin for the tests).
// The moments stand in the layers of uSrc, uCount of them, each drawn over the ground uBack with no cover of its own:
// its colours are what the eye is shown (sRGB-coded), its alpha the scene's cover. They are added up in linear light,
// less the ground's own light (a pixel the moments leave clear adds exactly nothing, so the ground stays the ground
// to the last bit), and their covers, each times uMuch: its share of the whole exposure's light.
const EXPOSE_GLSL = `
precision highp float;
precision highp sampler2DArray;
uniform highp sampler2DArray uSrc;
uniform vec3 uBack;
uniform float uMuch[${EXPOSE_LAYERS}];
uniform int uCount;
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 toSrgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec4 gather(ivec2 p) {
  vec4 s = vec4(0.0);
  vec3 ground = toLin(uBack);
  for (int i = 0; i < ${EXPOSE_LAYERS}; i++) {
    if (i >= uCount) break;
    vec4 t = texelFetch(uSrc, ivec3(p, i), 0);
    // Transparent clear pixels contain the background with zero coverage.
    if (t.a > 0.0) s += uMuch[i] * vec4(toLin(t.rgb) - ground, t.a);
  }
  return s;
}`;
// A group of moments into the sum (half floats, added: blend ONE, ONE), when an exposure has more than the layers hold.
export const EXPOSE_ADD_FS = `#version 300 es
${EXPOSE_GLSL}
out vec4 o;
void main() { o = gather(ivec2(gl_FragCoord.xy)); }`;
// The last group, and the sum of those before it (uSummed > 0), put on the canvas: what the eye is to be shown (x),
// as the premultiplied value and the cover that show it over the ground. The cover is the moments' mean cover where
// that can show x, and more where it cannot. uReads > 1: the moments stand further apart than the eye lets pass, and
// all of them are in the sum: it is read along what is seen there goes from one moment to the next, so each runs into the next.
export const EXPOSE_OUT_FS = `#version 300 es
${EXPOSE_GLSL}
${WAY_ROUND_GLSL}
uniform highp sampler2D uSum;
uniform int uSummed, uReads;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 s = gather(p);
  vec2 way = uReads > 1 ? wayRound(gl_FragCoord.xy) : vec2(0.0);
  if (dot(way, way) > 0.0025) {
    vec4 t = vec4(0.0);
    for (int i = 0; i < uReads; i++) t += texture(uSum, (gl_FragCoord.xy + ((float(i) + 0.5) / float(uReads) - 0.5) * way) / vec2(textureSize(uSum, 0)));
    s += t / float(uReads);
  } else if (uSummed > 0) s += texelFetch(uSum, p, 0);
  vec3 x = toSrgb(clamp(s.rgb + toLin(uBack), 0.0, 1.0));
  vec3 need = (x - uBack) / max(1.0 - uBack, vec3(1e-4));
  // (a cover that every moment had whole is whole: a sum of N parts of 1 / N can fall a hair short of 1)
  float a = clamp(max(s.a > 0.997 ? 1.0 : s.a, max(need.r, max(need.g, need.b))), 0.0, 1.0);
  o = vec4(clamp(x - (1.0 - a) * uBack, 0.0, a), a);
}`;

// How far the lines go, for the sum that is read along such ways (render3d-exposure.js, drawWays): each piece of a line from where the
// camera uVPs saw it to where uVP does, all that it passes over between the two, as wide as it is drawn (LINE_VS). What lies on the sheet
// goes as that does; an arrow on an edge reaches out of it, and there is no other way there. (By its middle alone the outer half of the
// arrow had none: beside the smear of its tip the moments stood one by one, a row of bright dots. Until Sun 27 Dec 2026)
export const LINE_WAY_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;   // x: 0 = end A, 1 = end B; y: -1 | +1 side
layout(location=2) in vec3 aA;
layout(location=3) in vec3 aB;
layout(location=6) in vec4 aParam;    // width (css px), …
uniform mat4 uVP, uVPs;
uniform vec2 uHalf, uNearer;          // uNearer: proj[2][2], and so far nearer to the eye than it is (view-space units)
uniform float uStepScale, uDpr;
out vec2 vD;
float depth(vec4 p) { float by = min(uNearer.y, 0.5 * p.w); return (p.z + uNearer.x * by) / (p.w - by); }
void main() {
  vec4 a = uVP * vec4(aA, 1.0), b = uVP * vec4(aB, 1.0), c = uVPs * vec4(aA, 1.0), d = uVPs * vec4(aB, 1.0);
  if (min(min(a.w, b.w), min(c.w, d.w)) <= 0.0) { vD = vec2(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // (none for one that reaches behind the eye)
  vec2 A = a.xy / a.w * uHalf, B = b.xy / b.w * uHalf, C = c.xy / c.w * uHalf, D = d.xy / d.w * uHalf;
  vD = mix(A - C, B - D, aCorner.x) * uStepScale;
  // (the box about the four places of its ends, along the line and across it. The small drawing of the ways has a point to two pixels, and an edge is soft: so much more to each side)
  vec2 along = dot(B - A, B - A) > 1e-6 ? normalize(B - A) : vec2(1.0, 0.0);
  mat2 lies = mat2(along, vec2(-along.y, along.x));
  vec2 p = A * lies, q = B * lies, r = C * lies, s = D * lies, more = vec2(0.5 * aParam.x * uDpr + 2.0);
  vec2 at = mix(min(min(p, q), min(r, s)) - more, max(max(p, q), max(r, s)) + more, vec2(aCorner.x, 0.5 + 0.5 * aCorner.y));
  gl_Position = vec4(lies * at / uHalf, mix(min(depth(a), depth(c)), min(depth(b), depth(d)), aCorner.x), 1.0);
}`;

// Thin plastic: two-sided, soft light fixed to the camera, a small highlight, and an opacity that rises toward
// grazing angles (a sheet seen edge-on is a longer path through the material).
export const SURF_FS = `#version 300 es
precision highp float;
in vec3 vN;
in vec3 vV;
in float vTint;
in vec2 vUV;
in float vFade;
uniform vec3 uFront, uBack, uGhost, uFill;
uniform float uOpacity;
// the print (pattern.js): 0 none; 3 a shape print: the signed distance to its outlines, one lattice cell of it in a
// texture; 4 a picture of the paper itself (skin-bake.js), and beside it that of its other side, where that is another
uniform int uPat;
uniform vec4 uPatI;                       // mode 3: the rows of the inverse of the lattice's basis (e1, e2); 4: the picture's corner on the paper, and pictures to a unit
uniform vec3 uPatO;                       // mode 3: the origin, the range; 4: how many pictures stand side by side
uniform highp sampler2D uPatT;            // mode 3: R8, repeating; v -> sd = (255 v - 128) / 127 * range, < 0 in the dark tone
uniform vec3 uPatF0, uPatF1, uPatB0, uPatB1;   // light and dark, front and back
uniform float uGhostMix;
uniform vec3 uPalF[16];
uniform vec3 uPalB[16];
// the rim that fades (setStyle's fade): 0 none; 1 by the length of two forms of the paper's point; 2 by the second
// form alone, on its positive side; 3 by what each vertex says (setSurface's fade)
uniform int uFade;
uniform vec3 uFadeP, uFadeQ, uFadeK, uFadeC;   // the forms (lx, ly, offset); (where it begins, where it ends, how much); the colour it goes to
out vec4 o;
// Mode 3. The tone at the signed distance sd from an outline: a ramp one pixel wide, w being the pixel's footprint
// across the outline (all in paper units). From w = 2 range on it is 0.5 - sd / (2 range): linear in the texture, the
// mean of the print under the pixel. (sdfTone in JavaScript is its twin; test/render3d.test.js runs this very text.)
float sdfTone(float sd, float w, float range) {
  return clamp(0.5 - sd / clamp(w, 1e-6 * range, 2.0 * range), 0.0, 1.0);
}
// The pixel's footprint across the outline. a, b: the paper under one pixel step right / up; gs: what sd changes by
// over those steps, = J^T grad sd with J = [a b]. The gradient's direction is taken from gs, its length is not (a
// texture's field is flatter than a true distance near a thin mark and in the coarse mip levels): |J^T g| / |g|.
// Where the field is flat the direction means little: the root mean square over all directions instead.
float sdfFootprint(vec2 a, vec2 b, vec2 gs) {
  float det = a.x * b.y - a.y * b.x;
  vec2 gp = vec2(b.y * gs.x - a.y * gs.y, a.x * gs.y - b.x * gs.x);     // det * grad sd, on the paper
  float gm = length(gp) / max(abs(det), 1e-30);                          // |grad sd|: 1 beside an outline
  float iso = sqrt(0.5 * (dot(a, a) + dot(b, b)));
  return mix(iso, length(gs) / max(gm, 1e-6), smoothstep(0.2, 0.6, gm));
}
float printTone() {                       // 0 light .. 1 dark
  // the lattice coordinates stay continuous (REPEAT wraps them): fract() would make their derivatives, and with
  // them the mip level, jump along the borders of the cells
  vec2 q = vUV - uPatO.xy;
  float sd = (texture(uPatT, vec2(dot(uPatI.xy, q), dot(uPatI.zw, q))).r * 255.0 - 128.0) * (uPatO.z / 127.0);
  return sdfTone(sd, sdfFootprint(dFdx(vUV), dFdy(vUV), vec2(dFdx(sd), dFdy(sd))), uPatO.z);
}
void main() {
  vec3 v = normalize(vV);
  float nl = length(vN);                            // < 1 where the vertex normals of this triangle disagree
  vec3 n = nl > 0.0 ? vN / nl : v;
  if (dot(n, v) < 0.0) n = -n;                      // light the side that faces the eye
  // The true normal of this triangle (it always faces the eye). Where the smooth vertex normal cannot be trusted
  // — it strays more than ~20-35 degrees from the triangle's own normal, or the vertex normals cancel each other:
  // a sharp crease between flat pieces that share vertices, a sheet folded flat on itself — the triangle's own
  // normal takes over, so creased meshes are shaded flat instead of as if they were round.
  vec3 f = cross(dFdx(vV), dFdy(vV));
  float fl = length(f);
  if (fl > 0.0) { f /= fl; n = normalize(mix(f, n, smoothstep(0.82, 0.94, dot(n, f)) * smoothstep(0.75, 0.93, nl))); }
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  // tint = ghost + 2 fill (see the top of the file): bit 0 the star's secondary tiles, bit 1 the comma's fill
  float tq = floor(vTint + 0.5);
  vec3 base = gl_FrontFacing ? uFront : uBack;
  if (uPat == 4) {
    vec2 at = (vUV - uPatI.xy) * uPatI.zw;
    vec4 pic = texture(uPatT, uPatO.x > 1.5 ? vec2(0.5 * at.x + (gl_FrontFacing ? 0.0 : 0.5), at.y) : at);
    if (pic.a > 0.02) base = pic.rgb / pic.a;                                    // (a small copy takes in what lies about the tile in the picture: nothing)
  }
  else if (uPat > 0) { float pt = printTone(); base = gl_FrontFacing ? mix(uPatF0, uPatF1, pt) : mix(uPatB0, uPatB1, pt); }
  if (tq > 3.5) { int pi = clamp(int(tq) - 4, 0, 15); base = gl_FrontFacing ? uPalF[pi] : uPalB[pi]; }   // the palette (the lab)
  else {
    base = mix(base, uGhost, mod(tq, 2.0) * uGhostMix);
    base = mix(base, uFill, step(1.5, tq));
  }
  const vec3 L = vec3(-0.3665, 0.5864, 0.7224);     // key light, up and to the left of the eye
  float dif = 0.5 + 0.5 * dot(n, L);
  float graze = pow(1.0 - ndv, 2.2);
  vec3 col = base * (0.74 + 0.30 * dif) * (1.0 - 0.32 * graze);
  float spec = pow(max(dot(n, normalize(L + v)), 0.0), 70.0) * 0.17;
  // (toward a grazing angle a clear sheet goes to 0.97; one that is more opaque than that, a solid one, stays as it is)
  float a = clamp(uOpacity + (max(0.97, uOpacity) - uOpacity) * graze + 0.5 * spec, 0.0, 1.0);
  col = min(col + spec, vec3(1.0));
  if (uFade > 0) {
    // (a sheet that runs on without end is drawn out to a rim, and pales toward it into the colour of the ground)
    float fq = dot(uFadeQ.xy, vUV) + uFadeQ.z;
    float fr = uFade == 3 ? vFade : uFade == 1 ? length(vec2(dot(uFadeP.xy, vUV) + uFadeP.z, fq)) : max(fq, 0.0);
    col = mix(col, uFadeC, uFadeK.z * smoothstep(uFadeK.x, uFadeK.y, fr));
  }
  o = vec4(col * a, a);
}`;

// A polyline is drawn as one screen-space quad per segment. The fragment shader measures the distance to the
// segment (round caps, anti-aliased) and gives every pixel around a joint to exactly one of the two segments that
// meet there, so a translucent (x-ray, faded) line has no beads where its segments overlap.
export const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;   // x: 0 = end A, 1 = end B; y: -1 | +1 side
layout(location=1) in vec3 aPrev;
layout(location=2) in vec3 aA;
layout(location=3) in vec3 aB;
layout(location=4) in vec3 aNext;
layout(location=5) in vec4 aColor;
layout(location=6) in vec4 aParam;    // width (css px), xray, arc length at A, at B
layout(location=7) in vec4 aDash;     // on, period (world; <= 0: solid), radial fade [r0, r1]
uniform mat4 uPV;
uniform vec2 uViewport;               // drawing-buffer px
uniform float uDpr;
uniform float uNear;                  // smallest clip-space w handled
uniform vec3 uBias;                   // proj[2][2], view-space bias per px of half width per unit w, constant bias
flat out vec4 vJ;                     // the two ends on screen (px)
flat out vec4 vT;                     // joint directions at A and at B (zero vector: free end)
flat out vec2 vR;                     // radius round each joint inside which the two segments share the pixels out
flat out vec4 vCol;
flat out vec4 vW;                     // half width (px), xray, arc length at A, at B
flat out vec4 vDash;
flat out vec2 vZ;                     // the (biased) depth of the two ends, NDC
flat out vec4 vEnd;                   // world xy of A and B (for optional radial fade)
vec2 toScreen(vec4 c) { return (c.xy / max(c.w, uNear) * 0.5 + 0.5) * uViewport; }
float biasedDepth(vec4 c, float hw) {
  float delta = min(uBias.y * hw * c.w + uBias.z, 0.5 * c.w);   // toward the eye, in view-space units
  return (c.z + uBias.x * delta) / (c.w - delta);
}
void main() {
  vec4 ca = uPV * vec4(aA, 1.0), cb = uPV * vec4(aB, 1.0);
  float sA = aParam.z, sB = aParam.w;
  vJ = vec4(0.0); vT = vec4(0.0); vR = vec2(0.0); vCol = aColor; vW = vec4(0.0); vDash = aDash; vZ = vec2(0.0); vEnd = vec4(aA.xy, aB.xy);
  if (ca.w < uNear && cb.w < uNear) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (ca.w < uNear) { float t = (uNear - ca.w) / (cb.w - ca.w); ca = mix(ca, cb, t); sA = mix(sA, sB, t); }
  else if (cb.w < uNear) { float t = (uNear - cb.w) / (ca.w - cb.w); cb = mix(cb, ca, t); sB = mix(sB, sA, t); }
  vec2 sa = toScreen(ca), sb = toScreen(cb);
  vec2 sp = toScreen(uPV * vec4(aPrev, 1.0)), sn = toScreen(uPV * vec4(aNext, 1.0));
  const float E = 1e-3;
  float hw = max(aParam.x * uDpr * 0.5, 0.0);
  float lab = length(sb - sa), lp = length(sa - sp), ln = length(sn - sb);
  vec2 d = lab > E ? (sb - sa) / lab : vec2(1.0, 0.0);
  // At a joint the two strokes overlap out to hw / cos(turn / 2) from the joint: the inner corner. Inside that
  // radius the line through the joint that bisects the turn decides which segment owns a pixel. (Both segments
  // compute the same numbers from the same three points, so every pixel has exactly one owner.)
  vec2 tA = vec2(0.0), tB = vec2(0.0), rc = vec2(0.0);
  if (lp > E && lab > E) { vec2 t = (sa - sp) / lp + d; float tl = length(t); if (tl > 1e-2) { tA = t / tl; rc.x = hw / max(0.5 * tl, 0.3) + 1.0; } }
  if (ln > E && lab > E) { vec2 t = d + (sn - sb) / ln; float tl = length(t); if (tl > 1e-2) { tB = t / tl; rc.y = hw / max(0.5 * tl, 0.3) + 1.0; } }
  float ext = hw + 1.5;
  vec2 pos = mix(sa, sb, aCorner.x) + d * ((aCorner.x * 2.0 - 1.0) * ext) + vec2(-d.y, d.x) * (aCorner.y * ext);
  float zA = biasedDepth(ca, hw), zB = biasedDepth(cb, hw);
  gl_Position = vec4(pos / uViewport * 2.0 - 1.0, aCorner.x < 0.5 ? zA : zB, 1.0);
  vJ = vec4(sa, sb); vT = vec4(tA, tB); vR = rc; vW = vec4(hw, aParam.y, sA, sB); vZ = vec2(zA, zB);
}`;

export const LINE_FS = `#version 300 es
precision highp float;
flat in vec4 vJ;
flat in vec4 vT;
flat in vec2 vR;
flat in vec4 vCol;
flat in vec4 vW;
flat in vec4 vDash;
flat in vec2 vZ;
flat in vec4 vEnd;
uniform float uHidden;
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 qa = p - vJ.xy, qb = p - vJ.zw;
  float hw = vW.x;
  vec2 ab = vJ.zw - vJ.xy;
  float len = length(ab);
  vec2 d = len > 1e-3 ? ab / len : vec2(1.0, 0.0);
  float along = dot(qa, d), across = dot(qa, vec2(-d.y, d.x));
  // The depth test (hidden pass: GREATER, visible pass: LEQUAL) sees every pixel of the stroke at the depth of the
  // nearest point of the segment's centre line — the line's own depth, continuous from segment to segment — not at
  // the depth of the camera-facing quad under it. That quad runs past both ends by its half width plus 1.5 px, so
  // its depth at an end missed the end's depth by a share of the segment's depth step, with the opposite sign on
  // the other side of every joint: a sawtooth along the line. Where a line lies on a sheet at the edge of being
  // hidden (along the folded edge of a stack), it decided visible / hidden segment by segment: a black-and-grey
  // zipper (round-3 finding 24).
  gl_FragDepth = 0.5 + 0.5 * mix(vZ.x, vZ.y, clamp(along / max(len, 1e-3), 0.0, 1.0));
  bool joinA = vR.x > 0.0, joinB = vR.y > 0.0;
  if (joinA && dot(qa, vT.xy) <= 0.0 && dot(qa, qa) < vR.x * vR.x) discard;
  if (joinB && dot(qb, vT.zw) > 0.0 && dot(qb, qb) < vR.y * vR.y) discard;
  float dist = length(vec2(along - clamp(along, 0.0, len), across));
  if (vDash.y > 0.0) {
    float pxPerS = max(len, 1e-3) / max(vW.w - vW.z, 1e-9);
    float al = along;                                // the pattern runs on past a joint, but not past a free end
    if (!joinA) al = max(al, 0.0);
    if (!joinB) al = min(al, len);
    float m = mod(vW.z + al / pxPerS, vDash.y);
    float gap = m <= vDash.x ? 0.0 : min(m - vDash.x, vDash.y - m);
    dist = max(dist, length(vec2(gap * pxPerS + abs(along - al), across)));
  }
  float radial = vDash.w > vDash.z ? 1.0 - smoothstep(vDash.z, vDash.w, length(mix(vEnd.xy, vEnd.zw, clamp(along / max(len, 1e-3), 0.0, 1.0)))) : 1.0;
  float alpha = vCol.a * radial * clamp(hw + 0.5 - dist, 0.0, 1.0) * mix(1.0, vW.y, uHidden);
  if (alpha < 0.003) discard;
  o = vec4(vCol.rgb * alpha, alpha);
}`;

export const MARK_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;   // -1..1
layout(location=1) in vec3 aP;
layout(location=2) in vec4 aCol;      // rgb, alpha
layout(location=3) in vec3 aShape;    // size (css px), shape (0 dot, 1 ring, 2 square), xray
uniform mat4 uPV;
uniform vec2 uViewport;
uniform float uDpr;
uniform float uNear;
uniform vec3 uBias;
flat out vec2 vC;
flat out vec4 vCol;
flat out vec3 vS;                     // radius (px), shape, xray
void main() {
  vec4 c = uPV * vec4(aP, 1.0);
  vC = vec2(0.0); vCol = aCol; vS = vec3(0.0);
  if (c.w < uNear) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float r = aShape.x * uDpr * 0.5;
  vec2 s = (c.xy / c.w * 0.5 + 0.5) * uViewport;
  float delta = min(uBias.y * r * c.w + uBias.z, 0.5 * c.w);
  float z = (c.z + uBias.x * delta) / (c.w - delta);
  gl_Position = vec4((s + aCorner * (r + 2.0)) / uViewport * 2.0 - 1.0, z, 1.0);
  vC = s; vS = vec3(r, aShape.y, aShape.z);
}`;

export const MARK_FS = `#version 300 es
precision highp float;
flat in vec2 vC;
flat in vec4 vCol;
flat in vec3 vS;
uniform float uHidden;
uniform float uDpr;
out vec4 o;
void main() {
  vec2 q = gl_FragCoord.xy - vC;
  float r = vS.x;
  bool square = vS.y > 1.5, ring = vS.y > 0.5 && !square;
  float d = square ? max(abs(q.x), abs(q.y)) : length(q);
  float R = square ? 0.86 * r : r;
  float cov = clamp(R + 0.5 - d, 0.0, 1.0);
  vec3 col;
  if (ring) {                                       // white disc with a coloured rim
    float sw = max(1.6 * uDpr, 0.36 * r);
    col = mix(vCol.rgb, vec3(1.0), clamp(R - sw + 0.5 - d, 0.0, 1.0));
  } else {                                          // coloured disc or square with a thin white rim
    float rim = max(uDpr, 0.17 * r);
    col = mix(vec3(1.0), vCol.rgb, clamp(R - rim + 0.5 - d, 0.0, 1.0));
  }
  float alpha = vCol.a * cov * mix(1.0, vS.z, uHidden);
  if (alpha < 0.003) discard;
  o = vec4(col * alpha, alpha);
}`;

/** How many round holes a pane that cuts (createRenderer's `cuts`) can have in its sheet at once. */
export const MOST_CUTS = 2;
/**
 * The sheet's two programs, [vertex, fragment], for a pane that cuts (R.setCuts): of what lies nearer than uCut.w to the point
 * uCut.xyz, through space, neither colour nor depth is drawn. On a ball that is a round hole, whatever the mesh under it. A pane
 * that never cuts keeps the programs above as they are.
 */
export const withCuts = ([vs, fs]) => [
  vs.replace('void main() {', 'out highp vec3 vAt;\nvoid main() {\n  vAt = aPos;'),
  fs.replace('void main() {', `in highp vec3 vAt;
uniform highp vec4 uCut[${MOST_CUTS}];
void main() {
  for (int i = 0; i < ${MOST_CUTS}; i++) if (distance(vAt, uCut[i].xyz) < uCut[i].w) discard;`),
];
