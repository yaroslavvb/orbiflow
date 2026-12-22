// fluid-sphere-cube.js — The ball as the six faces of a cube: which direction a texel of a face looks in, how a point and a
// vector are carried along a great circle, and the pass that draws one face, or several at once, from one text
// (buildFaceShader).

import { GLSL_HDR } from './fluid-shaders-common.js';

// Exact OpenGL ES 3.0 cube map face directions (GLES 3.0 Spec Table 8.19).
// For uv = gl_FragCoord.xy / float(res) in (0, 1)^2, sampling textureLod(cube, cubeFaceDir(face, uv), 0.0)
// round-trips to the exact texel across all 6 faces, 12 edges, and 8 corners. (What reads the ink sharp asks it; the
// face shaders walk the faces with cubeUnitPre.)
export const CUBE_FACE_DIR_GLSL = `vec3 cubeFaceDir(int face, vec2 uv) {
  vec2 st = uv * 2.0 - 1.0;
  if (face == 0) return vec3( 1.0, -st.y, -st.x);
  if (face == 1) return vec3(-1.0, -st.y,  st.x);
  if (face == 2) return vec3( st.x,  1.0,  st.y);
  if (face == 3) return vec3( st.x, -1.0, -st.y);
  if (face == 4) return vec3( st.x, -st.y,  1.0);
  return vec3(-st.x, -st.y, -1.0);
}
`;

// The way back: which face a direction falls on, and where on it.
export const DOMINANT_CUBE_FACE_UV_GLSL = `
void dominantCubeFaceUv(vec3 p, out int face, out vec2 uv) {
  vec3 ap = abs(p);
  vec2 st;
  if (ap.x >= ap.y && ap.x >= ap.z) {
    if (p.x >= 0.0) { face = 0; st = vec2(-p.z, -p.y) / max(1e-6, p.x); }
    else            { face = 1; st = vec2( p.z, -p.y) / max(1e-6, -p.x); }
  } else if (ap.y >= ap.x && ap.y >= ap.z) {
    if (p.y >= 0.0) { face = 2; st = vec2( p.x,  p.z) / max(1e-6, p.y); }
    else            { face = 3; st = vec2( p.x, -p.z) / max(1e-6, -p.y); }
  } else {
    if (p.z >= 0.0) { face = 4; st = vec2( p.x, -p.y) / max(1e-6, p.z); }
    else            { face = 5; st = vec2(-p.x, -p.y) / max(1e-6, -p.z); }
  }
  uv = st * 0.5 + 0.5;
}
`;

// What the pass of a face has at hand: a texel's direction, the angle of a texel, the two directions along the ball at a place,
// a step and a vector along a great circle, and where the flow took a place from (rk2Trace).
const SPHERE_CUBE_GLSL = `
vec3 cubeUnitPre(int face, vec2 st, float invLen) {
  if (face == 0) return vec3( 1.0, -st.y, -st.x) * invLen;
  if (face == 1) return vec3(-1.0, -st.y,  st.x) * invLen;
  if (face == 2) return vec3( st.x,  1.0,  st.y) * invLen;
  if (face == 3) return vec3( st.x, -1.0, -st.y) * invLen;
  if (face == 4) return vec3( st.x, -st.y,  1.0) * invLen;
  return vec3(-st.x, -st.y, -1.0) * invLen;
}
float cubeDelta(vec3 p, int res) {
  float m = max(abs(p.x), max(abs(p.y), abs(p.z)));
  return (2.0 / float(res)) * m;
}
// Right-handed orthonormal tangent frame (e1, e2, p) smooth across each face (cross(e1, e2) == p).
void faceFrame(int face, vec3 p, out vec3 e1, out vec3 e2) {
  vec3 ref = face <= 1 ? vec3(0.0, 1.0, 0.0)
           : face <= 3 ? vec3(0.0, 0.0, 1.0)
                       : vec3(1.0, 0.0, 0.0);
  e1 = normalize(cross(ref, p));
  e2 = cross(p, e1);
}
void pointFrame(vec3 p, out vec3 e1, out vec3 e2) {
  vec3 ref = abs(p.z) < 0.75 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  e1 = normalize(cross(ref, p));
  e2 = cross(p, e1);
}
vec3 geoStep(vec3 p, vec3 v, float dt) {
  v -= dot(v, p) * p;
  float spd = length(v);
  float ang = dt * spd;
  if (abs(ang) <= 1e-6) return p;
  vec3 dir = v / spd;
  return normalize(cos(ang) * p + sin(ang) * dir);
}
// Exact parallel transport of tangent vector w in T_a S^2 along the shortest great-circle geodesic to b.
// Branchless and singularity-free at a == b: P_{a->b}(w) = w - (dot(w, b) / (1 + dot(a, b))) * (a + b).
vec3 parallelTransport(vec3 w, vec3 a, vec3 b) {
  w -= dot(w, a) * a;
  float denom = 1.0 + dot(a, b);
  if (denom < 1e-4) return -w;
  vec3 outV = w - (dot(w, b) / denom) * (a + b);
  return outV - dot(outV, b) * b;
}
vec3 rk2TraceV0(samplerCube velCube, vec3 p, vec3 v0, float dt) {
  vec3 pMid = geoStep(p, v0, 0.5 * dt);
  vec3 vMid = textureLod(velCube, pMid, 0.0).xyz;
  vec3 vBar = parallelTransport(vMid, pMid, p);
  return geoStep(p, vBar, dt);
}
vec3 rk2Trace(samplerCube velCube, vec3 p, float dt) {
  vec3 v0 = textureLod(velCube, p, 0.0).xyz;
  v0 -= dot(v0, p) * p;
  return rk2TraceV0(velCube, p, v0, dt);
}`;

// The elements of the piece's group, a row of a texture to each; a place moved by one (applyG), and by its inverse (applyGT).
export const GROUP_GLSL = `
void loadGroupMat(sampler2D gTex, int k, out vec3 r0, out vec3 r1, out vec3 r2) {
  r0 = texelFetch(gTex, ivec2(0, k), 0).xyz;
  r1 = texelFetch(gTex, ivec2(1, k), 0).xyz;
  r2 = texelFetch(gTex, ivec2(2, k), 0).xyz;
}
vec3 applyG(vec3 r0, vec3 r1, vec3 r2, vec3 v) {
  return vec3(dot(r0, v), dot(r1, v), dot(r2, v));
}
vec3 applyGT(vec3 r0, vec3 r1, vec3 r2, vec3 p) {
  return r0 * p.x + r1 * p.y + r2 * p.z;
}`;

// Build a 1-face, 3-face MRT, or 6-face MRT fragment shader sharing the exact same evalFace() kernel.
export function buildFaceShader({ uniforms, helpers = '', evalBody, usesFold = false }, mrtWidth = 1) {
  const foldDecl = usesFold
    ? (mrtWidth > 1
      ? 'uniform highp sampler2DArray uFoldArr;\n#define FETCH_FOLD(face, ij) texelFetch(uFoldArr, ivec3(ij, face), 0)\n'
      : 'uniform sampler2D uFoldFace;\n#define FETCH_FOLD(face, ij) texelFetch(uFoldFace, ij, 0)\n')
    : '';
  const outs = Array.from({ length: mrtWidth }, (_, i) => (mrtWidth === 1 ? 'out vec4 o;' : `layout(location = ${i}) out vec4 o${i};`)).join('\n') + '\n';
  const faceDecl = (mrtWidth === 1 ? 'uniform int uFace;\n' : (mrtWidth === 3 ? 'uniform int uFaceBase;\n' : '')) + outs;
  const baseExpr = mrtWidth === 1 ? 'uFace' : (mrtWidth === 3 ? 'uFaceBase' : '0');
  const assigns = Array.from({ length: mrtWidth }, (_, i) => `  o${mrtWidth === 1 ? '' : i} = evalFace(${i === 0 ? baseExpr : `${baseExpr} + ${i}`}, ij, st, invLen);`).join('\n');
  const mainBody = `void main() {\n  ivec2 ij = ivec2(gl_FragCoord.xy);\n  vec2 st = (gl_FragCoord.xy / float(uRes)) * 2.0 - 1.0;\n  float invLen = inversesqrt(1.0 + dot(st, st));\n${assigns}\n}`;
  return `${GLSL_HDR}${uniforms}
${foldDecl}${faceDecl}${SPHERE_CUBE_GLSL}${helpers}
vec4 evalFace(int face, ivec2 ij, vec2 st, float invLen) {
${evalBody}
}
${mainBody}`;
}
