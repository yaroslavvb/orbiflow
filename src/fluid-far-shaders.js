// fluid-far-shaders.js — the programs of the far part of the pressure (fluid-far-gl.js; the ball's, fluid-sphere-turn.js): what the
// rounds of the pressure have left on a coarse sheet, and the pressure of that.

import { QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, HYP_MINKOWSKI_GLSL, WALL_UBO_GLSL, COLOR_SYM_UNIFORMS_GLSL, COLOR_TURN_GLSL, worstWallGLSL } from './fluid-shaders-common.js';
import { buildFaceShader } from './fluid-sphere-cube.js';

/** The circle about a place reaches so many texels of the coarse sheet, and has so many places: on each of its rings, and rings. */
export const FAR_REACH = 5;
export const FAR_PLACES = Object.freeze([12, 5]);

/**
 * The sum over the circle: five rings of twelve places, each a source of as much as the flow parts there, among sinks that take as much up to the
 * circle. In the disc about a place the potential of a source is a logarithm in every geometry; and so it ends at the circle, R of the disc's unit
 * away, with no step and no bend. `metric`: how long the disc's unit is r of that way out; `ring`: what the twelve places of the ring k have, into `parts`.
 */
const circleGLSL = (metric, ring) => `
  float sum = 0.0;
  for (int k = 0; k < 5; k++) {
    float r = (float(k) + 0.5) / 5.0, m = ${metric}, parts = 0.0;
${ring}
    sum += (log(r) + 0.5 - 0.5 * r * r) * r * m * m * parts;
  }
  float far = R * R / 60.0 * sum;`;
const CIRCLE_GLSL = `
vec2 placeOnCircle(float i, float ring) { float a = 0.5235987756 * (i + 0.5 * ring + 0.25); return (ring + 0.5) / 5.0 * vec2(cos(a), sin(a)); }`;

// ---- a flat piece, and one of the hyperbolic plane: a program for each. (The sheet is so small that few of a card's cores are at it. On an M5's card one for both
// that asked at every reading which it was took four times as long, and one that waited for each place before it read there eight times: 0.70 ms of a
// step, where these take 0.12. Fri 25 Dec 2026)

const FLAT_GLSL = `
uniform vec2 uRes;
uniform vec4 uInv;                       // (from the plane to the piece's own coordinates; to the sheet's where its pressure is found)`;
const DISC_GLSL = HYP_MINKOWSKI_GLSL + `
uniform vec2 uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uEnds;                      // (from where to where the far pressure ends, by the square of the way from the disc's middle)
uniform float uReach;                    // (how far the circle is)
float farShare(vec2 z) { return uEnds.y > 0.0 ? 1.0 - smoothstep(uEnds.x, uEnds.y, dot(z, z)) : 1.0; }
float circleAt(vec2 uv) { return min(0.5 * uReach * lamH(uv, uDomCenter, uDomHalf), 0.5); }`;

// (On a sheet, fluid-sheets.js, a place is held as far in as the pressure's slope is asked for, and half a texel: what is read is mixed from the two next to it)
/** How much the flow still parts once the pressure's slope is off it, in the mean over a square of two coarse texels: from what crosses the four sides. (The texel alone would take short waves for long ones.) `place`: where a place of the sheet is on the piece. */
const surplusFS = (own, place, across, mean = '') => GLSL_HDR + own + `
uniform sampler2D uVelocity;
uniform sampler2D uPressure;
uniform float uTexel;                    // (one of the flow's)
out vec4 o;
vec2 across(vec2 at) {
  vec2 uv = ${place}, v = textureLod(uVelocity, uv, 0.0).xy, x = vec2(uTexel, 0.0), y = vec2(0.0, uTexel);
  vec2 g = 0.5 * vec2(textureLod(uPressure, uv + x, 0.0).x - textureLod(uPressure, uv - x, 0.0).x, textureLod(uPressure, uv + y, 0.0).x - textureLod(uPressure, uv - y, 0.0).x);
${across}
}
void main() {
  vec2 h = 1.0 / uRes, uv = h * gl_FragCoord.xy;
  float sum = 0.0;
  for (int i = 0; i < 6; i++) {
    vec2 s = (float(i) - 2.5) / 3.0 * h;
    sum += (across(uv + vec2(h.x, s.y)).x - across(uv + vec2(-h.x, s.y)).x) / h.x + (across(uv + vec2(s.x, h.y)).y - across(uv + vec2(s.x, -h.y)).y) / h.y;
  }
  sum /= 12.0;
${mean}  o = vec4(sum, 0.0, 0.0, 1.0);
}`;
const SURPLUS_E_FS = surplusFS(FLAT_GLSL + `
uniform vec4 uSteps;                     // (the sheet's two steps in the piece's: the first's two numbers, and the second's. Their determinant is 1 or -1)`, 'uSteps.xy * at.x + uSteps.zw * at.y', `  v -= vec2(uInv.x * g.x + uInv.z * g.y, uInv.y * g.x + uInv.w * g.y);
  v = vec2(uInv.x * v.x + uInv.y * v.y, uInv.z * v.x + uInv.w * v.y);
  return (uSteps.x * uSteps.w - uSteps.y * uSteps.z) * vec2(uSteps.w * v.x - uSteps.z * v.y, uSteps.x * v.y - uSteps.y * v.x);`);
const SURPLUS_H_FS = surplusFS(DISC_GLSL, '(uSheets == 0 ? at : heldOnSheet(gl_FragCoord.xy / uRes, at, 1.5 * uTexel * float(sheetsAcross())))', `  float l = lamH(clamp(uv, 0.0, 1.0), uDomCenter, uDomHalf);
  return (v * l - g * (0.5 * (uDomHalf.x + uDomHalf.y) / uDomHalf)) / (2.0 * uDomHalf);`, `  float l = lamH(uv, uDomCenter, uDomHalf);
  sum *= farShare(uvToZ(uv, uDomCenter, uDomHalf)) / (l * l);
`);

/** The pressure of that on a flat piece. */
const FAR_E_FS = GLSL_HDR + FLAT_GLSL + `
uniform sampler2D uSurplus;
uniform float uReach;                    // (how far the circle is)
out vec4 o;` + CIRCLE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float R = uReach;` + circleGLSL('1.0', `    for (int i = 0; i < 12; i++) {
      vec2 w = R * placeOnCircle(float(i), float(k));
      parts += textureLod(uSurplus, uv + vec2(uInv.x * w.x + uInv.y * w.y, uInv.z * w.x + uInv.w * w.y), 0.0).x;
    }`) + `
  o = vec4(far, 0.0, 0.0, 1.0);
}`;

/**
 * On the hyperbolic plane a place of the circle comes home across the walls, which is the same way in every step: a table has where, a block of
 * FAR_PLACES cells for each texel of the sheet (in the sheet's own coordinates; below 0 where it does not come home or is off the grid).
 * (Where the piece has sheets of its own, one for each time, fluid-sheets.js, this coarse one is cut in squares as its pictures are: `on`, the one that the place is on.)
 */
const PLACES_H_FS = GLSL_HDR + WALL_UBO_GLSL + DISC_GLSL + `
uniform int uWallCount;
out vec4 o;` + CIRCLE_GLSL + COLOR_SYM_UNIFORMS_GLSL + COLOR_TURN_GLSL + worstWallGLSL('worstWallFar') + `
vec2 homeOf(vec2 z, vec2 w, int on) {
  vec2 n = w + z, d = vec2(1.0 + dot(z, w), z.x * w.y - z.y * w.x), y = vec2(dot(n, d), n.y * d.x - n.x * d.y) / dot(d, d);
  if (dot(y, y) >= 0.985) return vec2(-1.0);
  vec3 q = fromDisc(y);
  ivec3 perm = ivec3(0, 0, on);
  for (int k = 0; k < 24; k++) {
    int best = worstWallFar(q);
    if (best < 0) {
      vec2 at = atOf(toDisc(q), uDomCenter, uDomHalf);
      return any(greaterThan(abs(at - 0.5), vec2(0.5))) ? vec2(-1.0) : onSheet(at, perm.z);
    }
    if (uSheets != 0) perm = crossInk(perm, int(uWallInv0[best].w + 0.5));
    q = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz) * q;
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  }
  return vec2(-1.0);
}
void main() {
  vec2 block = vec2(${FAR_PLACES.map((n) => n.toFixed(1)).join(', ')}), cell = floor(gl_FragCoord.xy / block), place = floor(gl_FragCoord.xy) - cell * block, uv = (cell + 0.5) / uRes;
  o = vec4(homeOf(uvToZ(uv, uDomCenter, uDomHalf), circleAt(uv) * placeOnCircle(place.x, place.y), sheetAt(uv)), 0.0, 1.0);
}`;
/** And the pressure there: the places of a ring all at once, and then what the sheet has at them. */
const FAR_H_FS = GLSL_HDR + DISC_GLSL + `
uniform sampler2D uSurplus;
uniform sampler2D uPlaces;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, z = uvToZ(uv, uDomCenter, uDomHalf);
  if (dot(z, z) >= 0.94 || farShare(z) <= 0.0) { o = vec4(0.0); return; }
  float R = circleAt(uv);
  ivec2 block = ivec2(gl_FragCoord.xy) * ivec2(${FAR_PLACES.join(', ')});` + circleGLSL('2.0 / (1.0 - R * R * r * r)', `    vec2 at[12];
    for (int i = 0; i < 12; i++) at[i] = texelFetch(uPlaces, block + ivec2(i, k), 0).xy;
    for (int i = 0; i < 12; i++) parts += step(0.0, at[i].x) * textureLod(uSurplus, at[i], 0.0).x;`) + `
  o = vec4(far * farShare(z), 0.0, 0.0, 1.0);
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
  helpers: CIRCLE_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen), e1, e2;
  pointFrame(p, e1, e2);
  float R = min(${(0.5 * FAR_REACH).toFixed(1)} * (2.0 / float(uRes)) * invLen, 0.5);` + circleGLSL('2.0 / (1.0 + R * R * r * r)', `    for (int i = 0; i < 12; i++) {
      vec2 w = R * placeOnCircle(float(i), float(k));
      parts += textureLod(uSurplus, p * (1.0 - dot(w, w)) + 2.0 * (w.x * e1 + w.y * e2), 0.0).x;
    }`) + `
  return vec4(far, 0.0, 0.0, 1.0);`,
};

const program = (fs, into, more) => Object.freeze([QUAD_VS, fs, Object.freeze({ into, ...more })]);
/** The programs by name, each with what it draws into (fluid-gl-warm.js): E for a flat piece, H for a hyperbolic one; the ball needs the pair for the faces that a pass takes. */
export const FAR_PROGRAMS = Object.freeze({
  surplusE: program(SURPLUS_E_FS, 'scalar'),
  farE: program(FAR_E_FS, 'scalar'),
  surplusH: program(SURPLUS_H_FS, 'scalar'),
  farH: program(FAR_H_FS, 'scalar'),
  placesH: program(PLACES_H_FS, 'partner', { wall: true }),
  ...Object.fromEntries([1, 3, 6].flatMap((w) => [
    [`ballSurplus${w}`, program(buildFaceShader(SURPLUS_S_SPEC, w), `scalars${w}`)],
    [`ballFar${w}`, program(buildFaceShader(FAR_S_SPEC, w), `scalars${w}`)],
  ])),
});
/** What a flat and a hyperbolic piece need of them, by its part in it; and the ball, where a pass writes `w` faces of the flow. */
export const FAR_ON = Object.freeze({ E: Object.freeze({ surplus: 'surplusE', far: 'farE' }), H: Object.freeze({ places: 'placesH', surplus: 'surplusH', far: 'farH' }) });
export const farOnBall = (w) => ({ surplus: `ballSurplus${w}`, far: `ballFar${w}` });
