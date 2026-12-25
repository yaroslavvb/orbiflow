// skin-shaders.js — the Quotient and the Pants on the card: the rule of skin-print.js asked for every pixel of the Surface
// (SKIN_GLSL, whose skinInk is that file's skinInk step for step, by the same names), and what the card is told of it
// (createSkinWear): the rule's table as a block of uniforms, and a handful of numbers. Which rule is on is one of those
// numbers, so there is one program for all of them. (A pixel reads some forty entries of the table: as uniforms, and not from a
// texture of floats, a turn's six moments take a millisecond of fifteen less on an M4.)
//
//   const wear = createSkinWear(gl)
//   wear.set(rule | null)             the rule that is worn (skinPrint); null: none, and the program reads the picture
//   wear.on, wear.rule                is one worn, and which
//   wear.look(u, px, wide)            the program in use is told the rule; px, pixels of the picture being drawn to a CSS
//                                     pixel; wide, how many times its most a line may be wide
//   wear.from(u, start)               and where the way of the places drawn next begins (skinStart)
//   wear.rim(u, sight, px, now)       the rim of the disc that a flat sheet ends at, as the Pattern draws it for a picture
//                                     seen out to `sight` (now: how much of it there is, 0 to 1)
//
// tools/check/ui/the-surface-wears-the-print.mjs reads the shader's pixels against skinInk.

import { SRGB_GLSL, createGlBuffer } from './gl-utils.js';
import { so21ToPSU } from './vendor/psu.js';
import { AT, BY, END, LOOK, ROWS, SKIN, STEPS, WIDE } from './skin-print.js';

// (a program that is only ever asked for the fold, the torus o's, defines SKIN_FOLD_ALONE before it, and is made in two thirds of the time)
export const SKIN_GLSL = `
layout(std140) uniform SkinTable { highp vec4 uSkinTable[${WIDE * ROWS}]; };
uniform int uSkin;                    // the rule (skin-print.js, SKIN); 0: none
uniform float uSkinK;                 // the geometry: 1, 0, -1
uniform mat3 uSkinFrom, uSkinGroup;   // from the vectors of a picture to the frame the way begins in; from there to the group's triangle
uniform vec4 uSkinDisc;               // the first of the two again, on the hyperbolic plane, as a motion of the disc (a, b) ...
uniform int uSkinOver;                // 1: ... that turns it over first; 2: it is no motion (a copy on its way over a mirror, as a card turns: gl3-printed.js), and the vectors tell the place
uniform ivec4 uSkinAt;                // the pair of pants there, whether it is turned over, whether it is the back (+ 2: an odd count of mirrors), mirrors to fold by
uniform vec2 uSkinPx;                 // pixels to a CSS pixel; how many times its most a line may be wide
uniform vec4 uSkinRim;                // the disc's rim: from where to where the pieces go into the ground (cosh of the way from the middle), half the line, px, and how much of it there is
${SRGB_GLSL}
// The place, how it changes from pixel to pixel (x, y), and that on a flat surface as it stands; light or deep; how much of
// the pixel the three inks cover, and the print itself.
vec3 skP, skX, skY;
vec2 skFx, skFy;
float skTone, skEdge, skThin, skInk, skOpen;
vec3 skBeyond = vec3(0.);              // what the Pattern has where the print has come to its end, beyond an open funnel's waist (open-beyond.js)
bool skBehind = false;                // the surface is seen from its other side: each piece has the tone of its mirror image, as in the pattern
vec4 skT(int x, int y) { return uSkinTable[${WIDE}*y + x]; }
/** The vector of a place of the picture: Poincare's disc, the plane, the sphere from its pole. */
vec3 skinLift(vec2 p) {
  if (uSkinK == 0.) return vec3(p, 1.);
  float r = dot(p, p);
  return vec3(2.*p, 1. + uSkinK*r) / max(1e-7, 1. - uSkinK*r);
}
/** A place of a flat picture, told in the frame its way begins in. (Near the disc's rim a vector is long, and its last digits are a pixel; the disc's own motion keeps them.) */
vec3 skinAt(vec2 p) {
  if (uSkinK <= 0. || uSkinOver > 1) return skinLift(p)*uSkinFrom;
  if (uSkinOver > 0) p.y = -p.y;
  vec2 a = uSkinDisc.xy, b = uSkinDisc.zw, n = vec2(a.x*p.x - a.y*p.y, a.x*p.y + a.y*p.x) + b, d = vec2(b.x*p.x + b.y*p.y + a.x, b.x*p.y - b.y*p.x - a.y);
  return skinLift(vec2(dot(n, d), n.y*d.x - n.x*d.y)/dot(d, d));
}
vec3 skinSheet(vec3 P) {
  return uSkinK > 0. ? P * inversesqrt(max(1e-12, P.z*P.z - dot(P.xy, P.xy))) : uSkinK < 0. ? normalize(P) : P / P.z;
}
vec2 skSlope(vec3 n) { return vec2(dot(n, skX), dot(n, skY)); }
float skUnit(vec2 g) {
  float d = skFx.x*skFy.y - skFy.x*skFx.y;
  return d == 0. ? 1. : length(vec2(skFy.y*g.x - skFx.y*g.y, skFx.x*g.y - skFy.x*g.x)) / abs(d);
}
void skMeet(vec3 n, float s) { skTone *= clamp(2.*abs(s) / max(1e-12, length(skSlope(n))), 0., 1.); }
void skDraw(vec3 n, float s, int k) {
  if (k < 1) return;
  vec4 look = skT(${AT.looks} + k, 0);
  vec2 g = skSlope(n);
  float l = max(1e-12, length(g)), h = min(look.x*skUnit(g)/l, .5*look.y*uSkinPx.y*uSkinPx.x);
  float c = clamp(min(2.*h, h - abs(s)/l + .5), 0., 1.);
  if (look.z < .5) skEdge = max(skEdge, c); else if (look.z < 1.5) skInk = max(skInk, c); else skThin = max(skThin, c);
}
void skEnd(vec3 n, float s, int k) {
  if (s > 0.) skEdge = skThin = skInk = 0.;
  skOpen = clamp(.5 - s / max(1e-12, length(skSlope(n))), 0., 1.);
  skDraw(n, s, k);
}
void skTurn(vec3 n, float s) {
  vec3 r = vec3(n.xy, -uSkinK*n.z);
  skP -= 2.*s*r;
  float a = 2.*dot(n, skX), b = 2.*dot(n, skY);
  skX -= a*r; skY -= b*r;
}
void skFold(int n) {
  int odd = 0;
  for (int i = 0; i < ${STEPS}; i++) {
    float far = 1e-6; int k = -1;
    for (int j = 0; j < n; j++) { float s = dot(skT(j, 1).xyz, skP); if (s > far) { far = s; k = j; } }
    if (k < 0) break;
    skTurn(skT(k, 1).xyz, far); odd ^= 1;
  }
  if (odd == 1) skTone = -skTone;
  for (int j = 0; j < n; j++) { vec4 m = skT(j, 1); float s = dot(m.xyz, skP); skMeet(m.xyz, s); skDraw(m.xyz, s, int(m.w + .5)); }
}
#ifndef SKIN_FOLD_ALONE
// The place told in an end's own frame, slid over the cut, and laid out in the hexagon across.
vec3 skOver(vec3 c, float ch, float sh, float way) { return vec3(way*(c.x*ch + c.z*sh), -c.y, c.x*sh + c.z*ch); }
vec3 skOut(vec3 c, vec3 H, vec3 N, vec3 Q) { return (H*c.x - N*c.y - Q*c.z) * vec3(1., 1., -1.); }
int skWalk() {
  int y = uSkinAt.x, back = uSkinAt.z & 1, flip = uSkinAt.y ^ int(skBehind), r = 2 + y;
  for (int i = 0; i < ${STEPS}; i++) {
    r = 2 + y;
    float far = 1e-6; int k = -1;
    for (int j = 0; j < 3; j++) { float s = dot(skT(j, r).xyz, skP); if (s > far) { far = s; k = j; } }
    if (k >= 0) { skTurn(skT(k, r).xyz, far); back ^= 1; flip ^= 1; continue; }
    for (int j = 0; j < 3; j++) { vec4 w = skT(3 + j, r); float s = dot(w.xyz, skP); if (w.w > .5 && s > far) { far = s; k = j; } }
    if (k < 0) break;
    vec4 w = skT(3 + k, r);
    int kind = int(w.w + .5);
    if (kind == ${END.open}) break;
    if (kind == ${END.mirror}) { skTurn(w.xyz, far); flip ^= 1; continue; }
    if (kind == ${END.twin}) { skP.x = -skP.x; skX.x = -skX.x; skY.x = -skY.x; flip ^= 1; continue; }
    vec4 h = skT(6 + k, r), a = skT(9 + k, r);
    bool cap = kind == ${END.cross};
    float L = skT(12, r)[k], u = cap ? .5*L : a.w, vx = dot(h.xyz, skP), off = sqrt(1. + far*far), along = asinh(vx/off);
    float s = back == 1 ? -(along + u) : along - u, whole = cap ? 0. : floor(s/L + .5);
    int was = back;
    if (cap) back ^= 1; else { back = s - whole*L > 0. ? 1 : 0; flip ^= was ^ back; }
    float d = cap ? -.5*L : was == 1 ? u + whole*L : -(u + whole*L), way = cap || was == back ? -1. : 1.;
    float ch = cosh(d), sh = sinh(d), to = way*(along + d);
    int into = int(h.w + .5), y2 = into/4, i2 = into - 4*y2, r2 = 2 + y2;
    vec3 H = skT(6 + i2, r2).xyz, N = skT(3 + i2, r2).xyz, Q = skT(9 + i2, r2).xyz;
    vec3 dx = skOver(vec3(dot(h.xyz, skX), -dot(w.xyz, skX), dot(a.xyz, skX)), ch, sh, way);
    vec3 dy = skOver(vec3(dot(h.xyz, skY), -dot(w.xyz, skY), dot(a.xyz, skY)), ch, sh, way);
    skP = skOut(vec3(off*sinh(to), far, off*cosh(to)), H, N, Q);
    skX = skOut(dx, H, N, Q); skY = skOut(dy, H, N, Q);
    y = y2;
  }
  vec4 m = skT(13, r);
  int n = int(skT(12, r).w + .5), by = int(floor(m.y + .5)), rim = -1;
  float past = -1e9;
  if (by == ${BY.side} ? back == 1 : by == ${BY.flips} && flip == 1) skTone = -skTone;
  for (int j = 0; j < 3; j++) {
    vec4 w = skT(j, r); float s = dot(w.xyz, skP);
    if (by == ${BY.side} || by == ${BY.flips}) skMeet(w.xyz, s);
    skDraw(w.xyz, s, int(w.w + .5));
  }
  for (int j = 0; j < 3; j++) {
    vec4 w = skT(3 + j, r); float s = dot(w.xyz, skP); int kind = int(w.w + .5);
    if (kind > 0) skDraw(w.xyz, s, ${LOOK.cut});
    if (kind == ${END.open} && s > past) { past = s; rim = j; }
  }
  if (m.z > .5) {
    for (int j = 0; j < n; j++) { vec3 w = skT(14 + j, r).xyz; float s = dot(w, skP); if (s < 0.) skTone = -skTone; skMeet(w, s); skDraw(w, s, ${LOOK.edge}); }
  } else for (int j = 0; j < n; j++) {
    vec3 a = skT(14 + j, r).xyz, b = skT(14 + (j + 1 < n ? j + 1 : 0), r).xyz;
    float s = dot(a, skP), t = dot(b, skP);
    if (s < 0. || t > 0.) continue;
    if ((j & 1) == 0) skTone = -skTone;
    skMeet(a, s); skMeet(b, t); skDraw(a, s, ${LOOK.edge}); skDraw(b, t, ${LOOK.edge});
    break;
  }
  if (rim >= 0) { skEnd(skT(3 + rim, r).xyz, past - m.w, m.w > 0. ? ${LOOK.none} : ${LOOK.cut}); skBeyond = skT(${AT.end} + rim, r).rgb; }
  return int(m.x + .5);
}
#endif
int skPlane(vec3 q, vec3 qx, vec3 qy) {
  if ((uSkinAt.y == 1) != skBehind) skTone = -skTone;
  vec4 c = skT(4, 1);
  int hue = 0;
  if (uSkinK == 0.) {
    vec4 i = skT(6, 1), v = skT(7, 1);
    vec2 k = floor(vec2(dot(i.xy, skP.xy), dot(i.zw, skP.xy)) + .5);
    skP.xy -= k.x*v.xy + k.y*v.zw;
  } else if (c.y > .5) {
    float w = 6.28318530718/c.y, a = -w*floor(atan(skP.y, skP.x)/w + .25);
    mat2 about = mat2(cos(a), sin(a), -sin(a), cos(a));
    skP.xy = about*skP.xy; skX.xy = about*skX.xy; skY.xy = about*skY.xy;
  }
  skFold(int(c.x + .5));
  if (c.z > .5) { vec4 w = skT(5, 1); skEnd(w.xyz, dot(w.xyz, skP), int(w.w + .5)); }
  vec4 b = skT(8, 1);
  if (b.w > .5) {
    float v = dot(b.xy, q.xy) + b.z, row = floor(v + .5);
    hue = int(abs(row) + .5) & 1;
    skX = qx; skY = qy;
    skDraw(vec3(b.xy, 0.), .5 - abs(v - row), ${LOOK.cut});
  }
  return hue;
}
#ifndef SKIN_FOLD_ALONE
void skTube() {
  vec4 t = skT(9, 1);
  float c = t.x/t.y, along = asinh(skP.x/sqrt(1. + skP.y*skP.y)), j = floor((along + .5*t.x)/c), a = j*c - .5*t.x;
  if (((int(abs(j) + .5) & 1) == 1) != (skP.y < 0.) != (uSkinAt.y == 1) != skBehind) skTone = -skTone;
  for (int e = 0; e < 2; e++) { vec3 n = vec3(cosh(a + float(e)*c), 0., -sinh(a + float(e)*c)); float s = dot(n, skP); skMeet(n, s); skDraw(n, s, ${LOOK.edge}); }
  vec3 waist = vec3(0., 1., 0.);
  skMeet(waist, skP.y); skDraw(waist, skP.y, ${LOOK.cut});
  skEnd(waist, abs(skP.y) - t.z, ${LOOK.none});
  skBeyond = skT(skP.y > 0. ? ${AT.beyond + 1} : ${AT.beyond}, 1).rgb;
}
int skCells() {
  vec4 t = skT(10, 1), v = skT(11, 1), f = skT(12, 1);
  float best = 1e9; int k = 0; vec2 at = vec2(0.);
  for (int j = 0; j < int(t.x + .5); j++) {
    vec4 c = skT(3*j, 2), F = skT(3*j + 1, 2), h = skT(3*j + 2, 2);
    vec2 d = skP.xy - c.xy;
    d -= v.zw*floor(dot(d, f.zw)/t.z + .5);
    d -= v.xy*floor(dot(d, f.xy)/t.y + .5);
    vec2 p = vec2(dot(d, F.xy), dot(d, F.zw)), o = abs(p)/h.xy;
    if (max(o.x, o.y) < best) { best = max(o.x, o.y); k = j; at = p; }
  }
  vec4 c = skT(3*k, 2), F = skT(3*k + 1, 2), h = skT(3*k + 2, 2);
  vec3 E = vec3(F.xy, 0.), N = vec3(F.zw, 0.);
  if (c.w != 0.) { if (at.x*at.y*c.w < 0.) skTone = -skTone; skMeet(E, at.x); skMeet(N, at.y); }
  if (h.z > 1.5) skDraw(E, h.x - abs(at.x), ${LOOK.mirror});
  else if (h.z > .5) { skDraw(E, at.x, ${LOOK.mirror}); skDraw(N, at.y, ${LOOK.mirror}); }
  skDraw(N, h.y - abs(at.y), ${LOOK.cut});
  return int(c.z + .5);
}
#endif
/** The colour of the place q on the sheet, which changes by qx and qy over a pixel along and up. */
vec4 skinInk(vec3 q, vec3 qx, vec3 qy) {
  skP = q; skX = qx; skY = qy;
  skFx = skFy = vec2(0.);
  if (uSkinK == 0.) { vec4 m = skT(13, 1); skFx = vec2(dot(m.xy, qx.xy), dot(m.zw, qx.xy)); skFy = vec2(dot(m.xy, qy.xy), dot(m.zw, qy.xy)); }
  skTone = 1.; skEdge = skThin = skInk = 0.; skOpen = 1.;
  int hue = 0;
#ifndef SKIN_FOLD_ALONE
  if (uSkin == ${SKIN.walk}) {
    hue = skWalk();
    if (uSkinAt.w > 0) { skP = q*uSkinGroup; skX = qx*uSkinGroup; skY = qy*uSkinGroup; if (((uSkinAt.z & 2) != 0) != skBehind) skTone = -skTone; skFold(uSkinAt.w); }
  } else if (uSkin == ${SKIN.tube}) skTube();
  else if (uSkin == ${SKIN.cells}) hue = skCells();
  else
#endif
  hue = skPlane(q, qx, qy);
  vec3 c = mix(skT(3*hue + 1, 0).rgb, skT(3*hue, 0).rgb, .5 + .5*skTone);
  // (a pixel that holds whole pairs of pants: all the pieces' light together)
  float step2 = max(dot(qx.xy, qx.xy) - uSkinK*qx.z*qx.z, dot(qy.xy, qy.xy) - uSkinK*qy.z*qy.z);
  c = mix(c, skT(${AT.mean}, 0).rgb, smoothstep(.7, 2., sqrt(max(0., step2))));
  c = mix(c, skT(3*hue + 2, 0).rgb, skEdge);
  c = mix(c, skT(${AT.mirrorInk}, 0).rgb, skThin);
  c = mix(c, skT(${AT.ink}, 0).rgb, skInk);
  return vec4(linToSrgb(c), max(skOpen, max(skEdge, max(skThin, skInk))));
}
/** The colour c of a place r from the middle of a disc, whose rim is at 1, where a pixel is so large (in1: how far from the middle of Poincare's disc the place is): with the ground coming through toward the rim and the line round it, and nothing beyond. */
vec4 skinRim(vec3 c, float r, float pixel, float in1) {
  float d = (r - 1.)/pixel, line = uSkinRim.w*clamp(uSkinRim.z - abs(d) + .5, 0., 1.);
  c = mix(c, linToSrgb(skT(${AT.ground}, 1).rgb), uSkinRim.w*smoothstep(uSkinRim.x, uSkinRim.y, (1. + in1*in1)/max(1e-6, 1. - in1*in1)));
  return vec4(mix(c, linToSrgb(skT(${AT.rim}, 1).rgb), line), max(clamp(.5 - d, 0., 1.), line));
}`;

export function createSkinWear(gl) {
  let rule = null, block = null, laid = null;
  for (const what of ['webglcontextlost', 'webglcontextrestored']) gl.canvas?.addEventListener?.(what, () => { block = laid = null; });
  /** The table where the program reads it, written anew where another rule is worn. (With none worn the program reads no entry, but a program that has a block and finds no buffer there does not draw.) */
  function lay() {
    block ??= createGlBuffer(gl, gl.UNIFORM_BUFFER, 16 * WIDE * ROWS, gl.DYNAMIC_DRAW);
    if (rule && laid !== rule) {
      gl.bindBuffer(gl.UNIFORM_BUFFER, block);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, rule.table);
      laid = rule;
    }
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, block);
  }
  return {
    get on() { return !!rule; },
    get rule() { return rule; },
    set(next) { rule = next || null; },
    look(u, px = 1, wide = 1) {
      gl.uniform1i(u.uSkin, rule ? rule.rule : 0);
      lay();
      if (!rule) return;
      gl.uniform1f(u.uSkinK, rule.kappa);
      gl.uniform2f(u.uSkinPx, px, wide);
    },
    from(u, start) {
      gl.uniformMatrix3fv(u.uSkinFrom, false, start.M);
      gl.uniformMatrix3fv(u.uSkinGroup, false, start.R);
      gl.uniform4iv(u.uSkinAt, start.at);
      if (rule.kappa <= 0) return;
      if (start.turning) { gl.uniform1i(u.uSkinOver, 2); return; }
      const [a, b, c, d, over] = start.disc ??= so21ToPSU(start.M);
      gl.uniform4f(u.uSkinDisc, a, b, c, d);
      gl.uniform1i(u.uSkinOver, over ? 1 : 0);
    },
    // (as chain-gl-insts.js, setFadeZUniform, and paint-2d.js, strokeRim, have them)
    rim(u, sight, px, now) {
      const far = Math.min(7.4, sight + Math.max(0, rule.reach - 0.65));
      gl.uniform4f(u.uSkinRim, Math.cosh(far - 0.65), Math.cosh(far - 0.03), 0.65 * px, now);
    },
  };
}
