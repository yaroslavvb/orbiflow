// glsl.js — what the lab's programs share: the ball on two discs, the flow in a stack of moments, the jets' mouths and inks, and the walk.
//
// The frame is the cube's (harmonics.js). A field on the ball is kept on an atlas of two squares side by side, the north and the south half, each by
// Lambert's even map s = xy / √(1 + |z|), whose rim is |s| = 1; the squares go a little past it, so that a place is always read inside one of them.

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
`;
export const VS = HEAD + `
void main() { vec2 p = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0); gl_Position = vec4(p, 0.0, 1.0); }`;

/** How much of a square its half of the ball takes. */
export const COVER = 0.92;

export const BALL = `
const float COVER = ${COVER};
vec2 atlasOf(vec3 d) { vec2 s = d.xy / sqrt(1.0 + abs(d.z)); return vec2(0.25 * COVER * s.x + (d.z >= 0.0 ? 0.25 : 0.75), 0.5 + 0.5 * COVER * s.y); }
// (the place of a texel; past the ball's far point there is none, and the corner has the point itself)
vec3 atlasDir(vec2 uv) {
  float south = step(0.5, uv.x); vec2 s = vec2(4.0 * (uv.x - 0.5 * south) - 1.0, 2.0 * uv.y - 1.0) / COVER; float r2 = dot(s, s);
  if (r2 > 1.999) { s *= sqrt(1.999 / r2); r2 = 1.999; }
  return vec3(s * sqrt(2.0 - r2), (1.0 - r2) * (1.0 - 2.0 * south));
}
vec3 along(vec3 d, vec3 step_) { return normalize(d + step_); }`;

/** The wind, uWind: so many moments of the period, read between them in a straight line. Time is counted in periods. */
export const WIND = `
uniform sampler3D uWind;
uniform float uMoments;
vec3 windAt(vec3 d, float t) { return textureLod(uWind, vec3(atlasOf(d), fract(t) + 0.5 / uMoments), 0.0).xyz; }
// one step of Runge and Kutta's fourth order along the ball, over h periods
vec3 stride(vec3 d, float t, float h) {
  vec3 a = windAt(d, t), b = windAt(along(d, 0.5 * h * a), t + 0.5 * h), c = windAt(along(d, 0.5 * h * b), t + 0.5 * h), e = windAt(along(d, h * c), t + h);
  return along(d, h * (a + 2.0 * b + 2.0 * c + e) / 6.0);
}`;
