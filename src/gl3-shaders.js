// gl3-shaders.js — the GLSL of the Surface (gl3.js): the balls with their holes, the patches between them, the torus
// that wears the pattern, the beads.

import { MAXE } from './gl3-figure.js';
import { PRINTED_FRAGMENT } from './gl3-printed.js';
import { SKIN_GLSL } from './skin-shaders.js';
import { SCROLL_SKIN_GLSL } from './skin-scrolls.js';
import { buildCatmull5TapGLSL } from './fluid-shaders-common.js';
import { GLSL_HEAD } from './gl-utils.js';

export const VS_BALL = `${GLSL_HEAD}layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform vec3 uC; uniform float uR; uniform mat3 uF;
out vec3 vDir; out vec3 vWorld;
void main() { vec3 d = uF * aPos; vDir = d; vWorld = uC + uR * d; gl_Position = uVP * vec4(vWorld, 1.0); }`;
const FS_COMMON = `
uniform vec3 uEye; uniform vec3 uFront; uniform vec3 uBack; uniform vec3 uLight;
uniform float uGone;                                       // (how much of what is drawn is gone already: gl3.js, bareLeft)
vec3 shade(vec3 base, vec3 n, vec3 world) {
  vec3 v = normalize(uEye - world);
  float wrap = 0.5 + 0.5 * dot(n, uLight);
  vec3 h = normalize(uLight + v);
  float spec = pow(max(dot(n, h), 0.0), 48.0) * 0.16;
  float rim = smoothstep(0.42, 0.0, abs(dot(n, v)));
  vec3 c = base * (0.60 + 0.46 * wrap) + spec;
  return mix(c, c * 0.70, rim);
}`;
export const FS_BALL = `${GLSL_HEAD}in vec3 vDir; in vec3 vWorld; out vec4 o;
uniform int uN; uniform vec4 uDirCos[${MAXE}]; uniform vec4 uRing[${MAXE}];
uniform vec3 uLoopA; uniform vec3 uLoopN; uniform vec2 uLoop; uniform vec4 uCap; uniform vec3 uInk; uniform vec3 uCut;
${FS_COMMON}
void main() {
  vec3 d = normalize(vDir);
  float fw = max(1e-4, length(fwidth(d)) * 1.2);
  vec3 base = gl_FrontFacing ? uFront : uBack;
  bool hole = false;
  for (int i = 0; i < ${MAXE}; i++) {
    if (i >= uN) break;
    vec4 dc = uDirCos[i];
    float c = dot(d, dc.xyz);
    if (c > dc.w) { hole = true; break; }
    float band = uRing[i].w;
    if (band > 0.0) {
      // a band round the end's foot, in the end's colour: from the foot out to band radians beyond it.
      // Smooth the inner edge from the analytic hole rim too so both edges of the band anti-alias cleanly.
      float a = acos(clamp(c, -1.0, 1.0)), a0 = acos(clamp(dc.w, -1.0, 1.0));
      float w = fw / max(0.08, sqrt(max(0.0, 1.0 - c * c)));
      float wi = min(w, band * 0.35);
      float k = smoothstep(a0, a0 + wi, a) * smoothstep(a0 + band + w, a0 + band, a);
      base = mix(base, uRing[i].rgb, k);
    }
  }
  if (hole) discard;
  if (uLoop.x > 0.5 && gl_FrontFacing) {
    // the arc between the two chosen ends, dashed (uLoopN: the plane it lies in; uLoop.y: how long it is)
    float t = 0.022, line = 0.0, loopLine = 0.0;
    float off = asin(clamp(dot(d, uLoopN), -1.0, 1.0)), wo = fwidth(off) * 1.2;
    vec3 p = normalize(d - uLoopN * dot(d, uLoopN));
    float along = acos(clamp(dot(p, uLoopA), -1.0, 1.0));
    if (dot(cross(uLoopA, p), uLoopN) > 0.0 && along < uLoop.y) line = smoothstep(t + wo, t, abs(off)) * step(0.5, fract(along / 0.11));
    // the loop that Cut will pinch: the circle round uCap.xyz at the angle uCap.w from it (0: none to show yet)
    float a = acos(clamp(dot(d, uCap.xyz), -1.0, 1.0)), wa = fwidth(a) * 1.2;
    if (uCap.w > 0.0) {
      vec3 e1 = normalize(cross(uCap.xyz, abs(uCap.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))), e2 = cross(uCap.xyz, e1);
      float nd = floor(6.2831853 * sin(uCap.w) / 0.11 + 0.5);
      loopLine = smoothstep(t * 0.8 + wa, t * 0.8, abs(a - uCap.w)) * step(0.5, fract(atan(dot(d, e2), dot(d, e1)) * nd / 6.2831853));
    }
    // (the arc between the two chosen in ink; the loop Cut will pinch in the colour of the Cut button)
    base = mix(base, uInk, line * 0.9);
    base = mix(base, uCut, loopLine * 0.95);
  }
  vec3 n = gl_FrontFacing ? d : -d;
  o = vec4(shade(base, n, vWorld), 1.0) * (1.0 - uGone);
}`;
export const VS_PATCH = `${GLSL_HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in vec2 aT;
uniform mat4 uVP;
out vec3 vN; out vec3 vWorld; out vec4 vCol; out vec2 vT;
void main() {
  vN = aNrm; vWorld = aPos; vCol = aCol; vT = aT;
  gl_Position = uVP * vec4(vWorld, 1.0);
}`;
// Use the same bounded reconstruction as the flat renderer when a texel
// spans several screen pixels. Keep mip filtering on the receding rim.
// (uCrisp: how much of that, 1 for the Jets on a closed figure and 0 for a picture that stands still, which comes as fine as it is seen: fine-coat.js)
const TORUS_FRAGMENT = `
uniform float uCrisp;
vec4 torusInk(vec2 uv) {
  vec4 linearInk = texture(uTorus, uv);
  if (uCrisp <= 0.) return linearInk;
  vec2 res = vec2(textureSize(uTorus, 0));
  vec2 px = uv * res;
  float footprint = max(length(dFdx(px)), length(dFdy(px)));
  if (footprint >= 1.35) return linearInk;
${buildCatmull5TapGLSL({ sample: c => `textureLod(uTorus, ${c}, 0.0)`, sharpExpr: '0.2' })}
  return mix(linearInk, resCol, uCrisp*(1. - smoothstep(0.9, 1.35, footprint)));
}`;
// (skinned: the torus wears a print that is a rule, skin-shaders.js, or scrolls that it works out for itself, skin-scrolls.js. A program of its own, made when it first does: the
// figure's own is made as the page opens)
const TORUS_SKIN = `
#define SKIN_FOLD_ALONE
${SKIN_GLSL}${SCROLL_SKIN_GLSL}
vec4 torusSkin(vec2 uv) {
  if (uScOn.x > 0) { vec3 p = vec3(uv, 1.); return scrollInk(p, dFdx(p), dFdy(p)); }
  vec3 q = skinAt(uv);
  return skinInk(q, dFdx(q), dFdy(q));
}`;
export const patchFragment = (printed, skinned = false) => `${GLSL_HEAD}in vec3 vN; in vec3 vWorld; in vec4 vCol; in vec2 vT; out vec4 o;
uniform highp sampler2D uTorus;
${printed ? 'uniform vec4 uRoll;' : ''}
${FS_COMMON}
${TORUS_FRAGMENT}${printed ? PRINTED_FRAGMENT : ''}${skinned ? TORUS_SKIN : ''}
void figure() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 base = gl_FrontFacing ? uFront : uBack;
  // vT.x: 0 at the tip of a spike or the rim of a neck, 1 at the foot; vT.y: 0 a spike, 1 a neck, 2 faded open rim, 3 solid colour,
  // 4 the surface itself where an end of it runs on for ever and fades (vT.x: how much of it is left; a solid colour's is vCol.a),
  // 5 the same of a crown's cup, whose edge is told as a neck's rim is (vCol.a: how much of it is left),
  // 6 the torus (vCol.rg: where on the tile, from its upper left corner),
  // 7 an open cusp horn (vT.x: feature colour mix, vCol.a: how much of it is left)
  float w = fwidth(vT.x) * 1.2;
  if (vT.y < 0.5) base = mix(base, vCol.rgb, smoothstep(0.36 + w, 0.24, vT.x) * vCol.a);
  else if (vT.y > 6.5) { vec3 tinted = mix(base, vCol.rgb, vT.x * (gl_FrontFacing ? 1.0 : 0.3)); o = vec4(shade(tinted, n, vWorld) * vCol.a, vCol.a); return; }
  else if (vT.y > 5.5) {
    ${printed ? 'if (uCuff.a > 0.) { if (dot(n, uEye - vWorld) < 0.) n = -n; vec3 cuff = uCuff.rgb; if (uTints != 0) { onCuff = true; cuff = tinted(cuff, true); } o = vec4(shade(cuff, n, vWorld), 1.)*uCuff.a; return; }' : ''}
    vec4 tile = ${printed ? 'printTile()' : skinned ? 'torusSkin(vCol.rg)' : 'torusInk(vCol.rg)'};
    bool front = ${printed ? 'uSide > 0 ? (uSheet || (uCopies && uMotif < 0.) || foreseen()) == (uSide == 1) : uCopies || uSheet || (uFrame.z > 0.5 ? !gl_FrontFacing : gl_FrontFacing)' : 'gl_FrontFacing'};
    base = front ? uFront : uBack;
    ${printed ? 'if (uShutInk > 0.) base = mix(base, mix(uBack, uFront, clamp(gl_FrontFacing ? vPlace.x : vPlace.y, 0., 1.)), uShutInk);' : ''}
    base = mix(base, tile.rgb, tile.a);
    ${printed ? 'if (uTints != 0) base = tinted(base, front);' : ''}
    if (dot(n, uEye - vWorld) < 0.0) n = -n;
    // Keep some of the print's original light even on the inner wall. An empty tile has the figure's full shading.
    vec3 lit = mix(shade(base, n, vWorld), base, 0.25 * tile.a);
    // A grazing reflection keeps black ink distinct from the dark page.
    float edge = pow(1.0 - clamp(dot(n, normalize(uEye - vWorld)), 0.0, 1.0), 2.5);
    float dark = 1.0 - smoothstep(0.07, 0.45, max(base.r, max(base.g, base.b)));
    lit += vec3(0.65, 0.83, 1.0) * tile.a * dark * (0.055 * max(dot(n, uLight), 0.0) + 0.21 * edge);
    ${printed ? 'vec3 ink = openInk(base); o = vec4(paled(mix(lit, ink, 1.0 - uRoll.y)), 1.0)*printed*endLeft(vWorld);' : 'o = vec4(lit, 1.0);'}
    return;
  }
  else if (vT.y > 4.5) { o = vec4(shade(mix(base, vCol.rgb, smoothstep(0.17 + w, 0.17, vT.x) * (gl_FrontFacing ? 1.0 : 0.55)), n, vWorld) * vCol.a, vCol.a); return; }
  else if (vT.y > 3.5) { o = vec4(shade(base, n, vWorld) * vT.x, vT.x); return; }
  else if (vT.y > 2.5) { base = vCol.rgb; n = normalize(vN); if (dot(n, normalize(uEye - vWorld)) < 0.0) n = -n; o = vec4(shade(base, n, vWorld) * vCol.a, vCol.a); return; }      // a pane of glass or solid rim/seam: its own colour, lit from whichever side it is seen
  else if (vT.y > 1.5) {
    float fade = smoothstep(0.34, 0.0, vT.x) * vCol.a;
    vec3 lit = shade(base, n, vWorld);
    o = vec4(mix(lit, vCol.rgb, fade * 0.72), 1.0);
    return;
  }
  else base = mix(base, vCol.rgb, min(1.0, smoothstep(0.17 + w, 0.17, vT.x) * (gl_FrontFacing ? 1.0 : 0.55) * vCol.a));      // (a bell's vCol.a is above 1: gl3-mesh.js, BELL_IN)
  o = vec4(shade(base, n, vWorld), 1.0);
}
void main() { figure(); o *= 1.0 - uGone; }`;
export const VS_BEAD = `${GLSL_HEAD}layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform vec3 uC; uniform float uR;
out vec3 vDir; out vec3 vWorld;
void main() { vDir = aPos; vWorld = uC + uR * aPos; gl_Position = uVP * vec4(vWorld, 1.0); }`;
export const FS_BEAD = `${GLSL_HEAD}in vec3 vDir; in vec3 vWorld; out vec4 o; uniform vec3 uCol;
${FS_COMMON}
void main() { o = vec4(shade(uCol, normalize(vDir), vWorld), 1.0) * (1.0 - uGone); }`;
