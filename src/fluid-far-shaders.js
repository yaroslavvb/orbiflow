// fluid-far-shaders.js — the programs of the far part of the pressure (fluid-far-gl.js; the ball's, fluid-sphere-turn.js): what the
// rounds of the pressure have left on a coarse sheet, and the pressure of that.

import { QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, HYP_MINKOWSKI_GLSL, WALL_UBO_GLSL, worstWallGLSL } from './fluid-shaders-common.js';
import { buildFaceShader } from './fluid-sphere-cube.js';

/** The circle about a place reaches so many texels of the coarse sheet. */
export const FAR_REACH = 5;

/**
 * The sum over the circle: five rings of twelve places, each a source of as much as the flow parts there (`from`, given the way w to it), among sinks that
 * take as much up to the circle. In the disc about a place the potential of a source is a logarithm in every geometry; and so it ends at
 * the circle, R of the disc's unit away, with no step and no bend. `metric`: how long the disc's unit is at w.
 */
const circleGLSL = (metric, from) => `
  float sum = 0.0;
  for (int k = 0; k < 5; k++) for (int i = 0; i < 12; i++) {
    float ring = float(k) + 0.5, r = ring / 5.0, a = 0.5235987756 * (float(i) + 0.5 * ring);
    vec2 w = R * r * vec2(cos(a), sin(a));
    float m = ${metric}, parts = 0.0;
${from}
    sum += (log(r) + 0.5 - 0.5 * r * r) * r * m * m * parts;
  }
  float far = R * R / 60.0 * sum;`;

const GRID_GLSL = `
uniform int uMode;                       // (1: a flat piece, 0: the hyperbolic plane)
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;                       // (a flat piece: from the plane to its own coordinates)
uniform vec2 uEnds;                      // (a piece that runs out to the rim: from where to where the far pressure ends, by the square of the way from the middle)
float farShare(vec2 z) { return uEnds.y > 0.0 ? 1.0 - smoothstep(uEnds.x, uEnds.y, dot(z, z)) : 1.0; }`;

/** How much the flow still parts once the pressure's slope is off it, in the mean over a square of two coarse texels: from what crosses the four sides. (The texel alone would take short waves for long ones.) */
const SURPLUS_FS = GLSL_HDR + GRID_GLSL + `
uniform sampler2D uVelocity;
uniform sampler2D uPressure;
uniform float uTexel;                    // (one of the flow's)
out vec4 o;` + HYP_MINKOWSKI_GLSL + `
vec2 across(vec2 uv) {
  vec2 v = textureLod(uVelocity, uv, 0.0).xy, x = vec2(uTexel, 0.0), y = vec2(0.0, uTexel);
  vec2 g = 0.5 * vec2(textureLod(uPressure, uv + x, 0.0).x - textureLod(uPressure, uv - x, 0.0).x, textureLod(uPressure, uv + y, 0.0).x - textureLod(uPressure, uv - y, 0.0).x);
  if (uMode == 1) {
    v -= vec2(uInv.x * g.x + uInv.z * g.y, uInv.y * g.x + uInv.w * g.y);
    return vec2(uInv.x * v.x + uInv.y * v.y, uInv.z * v.x + uInv.w * v.y);
  }
  float l = lamH(clamp(uv, 0.0, 1.0), uDomCenter, uDomHalf);
  return (v * l - g * (0.5 * (uDomHalf.x + uDomHalf.y) / uDomHalf)) / (2.0 * uDomHalf);
}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes), sum = 0.0;
  for (int i = 0; i < 6; i++) {
    float s = (float(i) - 2.5) / 3.0 * h;
    sum += across(uv + vec2(h, s)).x - across(uv + vec2(-h, s)).x + across(uv + vec2(s, h)).y - across(uv + vec2(s, -h)).y;
  }
  sum /= 12.0 * h;
  if (uMode == 0) { float l = lamH(uv, uDomCenter, uDomHalf); sum *= farShare(uvToZ(uv, uDomCenter, uDomHalf)) / (l * l); }
  o = vec4(sum, 0.0, 0.0, 1.0);
}`;

/** The pressure of that. On the hyperbolic plane a place of the circle comes home across the walls. */
const FAR_FS = GLSL_HDR + WALL_UBO_GLSL + GRID_GLSL + `
uniform sampler2D uSurplus;
uniform int uWallCount;
uniform float uReach;                    // (how far the circle is: in the plane; or in the disc's unit there)
out vec4 o;` + HYP_MINKOWSKI_GLSL + worstWallGLSL('worstWallFar') + `
float partsAt(vec2 uv) { return textureLod(uSurplus, uv, 0.0).x; }
// (the place that is w from z, brought home; none, where it does not come home or is off the grid)
float partsFrom(vec2 z, vec2 w) {
  vec2 n = w + z, d = vec2(1.0 + dot(z, w), z.x * w.y - z.y * w.x), y = vec2(dot(n, d), n.y * d.x - n.x * d.y) / dot(d, d);
  if (dot(y, y) >= 0.985) return 0.0;
  vec3 q = fromDisc(y);
  for (int k = 0; k < 24; k++) {
    int best = worstWallFar(q);
    if (best < 0) {
      vec2 uv = (toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5;
      return any(greaterThan(abs(uv - 0.5), vec2(0.5))) ? 0.0 : partsAt(uv);
    }
    q = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz) * q;
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  }
  return 0.0;
}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes), z = uvToZ(uv, uDomCenter, uDomHalf);
  float R = uReach;
  if (uMode == 0) {
    if (dot(z, z) >= 0.94 || farShare(z) <= 0.0) { o = vec4(0.0); return; }
    R = min(0.5 * uReach * lamH(uv, uDomCenter, uDomHalf), 0.5);
  }` + circleGLSL('uMode == 1 ? 1.0 : 2.0 / (1.0 - dot(w, w))', `    parts = uMode == 1 ? partsAt(uv + vec2(uInv.x * w.x + uInv.y * w.y, uInv.z * w.x + uInv.w * w.y)) : partsFrom(z, w);`) + `
  o = vec4(uMode == 1 ? far : far * farShare(z), 0.0, 0.0, 1.0);
}`;

/** The two on the ball, as buildFaceShader takes them: a texel of the coarse cube is as good as another, and no place of the circle need be brought home. */
export const SURPLUS_S_SPEC = {
  uniforms: `uniform samplerCube uVelocity;
uniform samplerCube uPressure;
uniform int uRes;
uniform float uSimRes;`,
  helpers: `
// (the flow at q less the pressure's slope, so much of it as goes along n)
float along(vec3 q, vec3 n) {
  vec3 e1, e2;
  pointFrame(q, e1, e2);
  float d = (2.0 / uSimRes) * max(abs(q.x), max(abs(q.y), abs(q.z))), c = cos(d), s = sin(d);
  vec2 g = vec2(textureLod(uPressure, c * q + s * e1, 0.0).x - textureLod(uPressure, c * q - s * e1, 0.0).x, textureLod(uPressure, c * q + s * e2, 0.0).x - textureLod(uPressure, c * q - s * e2, 0.0).x) / (2.0 * d);
  return dot(textureLod(uVelocity, q, 0.0).xyz - g.x * e1 - g.y * e2, n);
}`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen), e1, e2;
  pointFrame(p, e1, e2);
  float d = (2.0 / float(uRes)) * invLen, c = cos(d), s = sin(d), sum = 0.0;
  for (int i = 0; i < 6; i++) {
    float t = (float(i) - 2.5) / 3.0 * d;
    vec3 a = cos(t) * p + sin(t) * e2, b = cos(t) * p + sin(t) * e1;
    sum += along(c * a + s * e1, c * e1 - s * a) - along(c * a - s * e1, c * e1 + s * a) + along(c * b + s * e2, c * e2 - s * b) - along(c * b - s * e2, c * e2 + s * b);
  }
  return vec4(sum / (12.0 * d), 0.0, 0.0, 1.0);`,
};
export const FAR_S_SPEC = {
  uniforms: `uniform samplerCube uSurplus;
uniform int uRes;`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen), e1, e2;
  pointFrame(p, e1, e2);
  float R = min(${(0.5 * FAR_REACH).toFixed(1)} * (2.0 / float(uRes)) * invLen, 0.5);` + circleGLSL('2.0 / (1.0 + dot(w, w))', `    parts = textureLod(uSurplus, (p * (1.0 - dot(w, w)) + 2.0 * (w.x * e1 + w.y * e2)) * (0.5 * m), 0.0).x;`) + `
  return vec4(far, 0.0, 0.0, 1.0);`,
};

const program = (fs, into, more) => Object.freeze([QUAD_VS, fs, Object.freeze({ into, ...more })]);
/** The programs by name, each with what it draws into (fluid-gl-warm.js): a flat or a hyperbolic piece needs the first two, the ball the pair for the faces that a pass takes. */
export const FAR_PROGRAMS = Object.freeze({
  surplus: program(SURPLUS_FS, 'scalar'),
  far: program(FAR_FS, 'scalar', { wall: true }),
  ...Object.fromEntries([1, 3, 6].flatMap((w) => [
    [`ballSurplus${w}`, program(buildFaceShader(SURPLUS_S_SPEC, w), `scalars${w}`)],
    [`ballFar${w}`, program(buildFaceShader(FAR_S_SPEC, w), `scalars${w}`)],
  ])),
});
