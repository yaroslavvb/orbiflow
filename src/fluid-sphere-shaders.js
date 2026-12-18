// fluid-sphere-shaders.js — GLSL ES 3.00 cubemap Navier-Stokes simulation, fold-LUT bake,
// display, and 2-pass SO(3) shutter (TENT_PASS1_FS, TENT_PASS2_FS) shader sources & MRT builders for fluid-sphere-gl.js.

import { PEIRCE_GLSL, PEIRCE_LUT_GLSL } from './sphere-chart.js';
export { PEIRCE_GLSL, PEIRCE_LUT_GLSL };
import { QUAD_VS, SRGB_GLSL } from './gl-utils.js';
import { GLSL_HDR, TAP_PHASE_GLSL, SOFT_LIGHT_GLSL, buildCatmull5TapGLSL, buildSeep8TapGLSL, blendInkIntoCurGLSL, fluidGroundGLSL, inkBaseGLSL, inkOverGLSL } from './fluid-shaders-common.js';

export const MAX_SPHERE_SPLAT_COPIES = 12;
export const MAX_SPHERE_SPLAT_BATCH = 8;
export const MAX_SPHERE_BATCH_COPIES = 64;
export const MAX_SPHERE_GROUP = 512;

/**
 * Default-view screen-area advection pace relative to the 3D globe (1.0):
 * compensates for smaller CSS-px-per-radian scale on projdisc, lambert, stereo, and peirce
 * without altering wall-clock dye/velocity decay or blowing up high-order spheres.
 */
export const SPHERE_CHART_PACE = Object.freeze({
  globe: 1.0,
  projdisc: 1.45,
  lambert: 1.55,
  stereo: 1.85,
  peirce: 1.85,
});

export function sphereChartPace(chart) {
  return (typeof chart === 'string' && SPHERE_CHART_PACE[chart]) || 1.0;
}

export const SPHERE_DISPLAY_VS = GLSL_HDR + `
uniform int uMeshMode;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uMeshR;
void main() {
  if (uMeshMode == 0) {
    float x = float((gl_VertexID & 1) << 2) - 1.0;
    float y = float((gl_VertexID & 2) << 1) - 1.0;
    gl_Position = vec4(x, y, 0.0, 1.0);
    return;
  }
  // Circumscribed regular 12-gon as 10 wide chord triangles (30 verts, zero hub overdraw)
  int tri = gl_VertexID / 3;
  int s = tri + (gl_VertexID - tri * 3);
  int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
  float a = float(k) * 0.5235987755982988;
  vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
  gl_Position = vec4((p.x / uSize.x) * 2.0 - 1.0, 1.0 - (p.y / uSize.y) * 2.0, 0.0, 1.0);
}`;

// Exact OpenGL ES 3.0 cube map face directions (GLES 3.0 Spec Table 8.19).
// For uv = gl_FragCoord.xy / float(res) in (0, 1)^2, sampling textureLod(cube, cubeFaceDir(face, uv), 0.0)
// round-trips to the exact texel across all 6 faces, 12 edges, and 8 corners. (The display shader's copy, below; the
// face shaders walk the faces with cubeUnitPre.)
export const cubeDirGLSL = (fn) => `vec3 ${fn}(int face, vec2 uv) {
  vec2 st = uv * 2.0 - 1.0;
  if (face == 0) return vec3( 1.0, -st.y, -st.x);
  if (face == 1) return vec3(-1.0, -st.y,  st.x);
  if (face == 2) return vec3( st.x,  1.0,  st.y);
  if (face == 3) return vec3( st.x, -1.0, -st.y);
  if (face == 4) return vec3( st.x, -st.y,  1.0);
  return vec3(-st.x, -st.y, -1.0);
}
`;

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

export function buildSampleCubeCrispGLSL({ fnName = 'sampleCubeCrisp', samplerExpr = 'uDyeCube', sharpExpr = 'edgeClean * mix(0.24, 0.64, smoothstep(0.75, 2.2, ppt))', argDecl = 'float ppt', edgeZeroReturn = 'hwLin' } = {}) {
  return `vec4 ${fnName}(vec3 pWorld, ${argDecl}, float res) {
  vec4 hwLin = clamp(textureLod(${samplerExpr}, pWorld, 0.0), vec4(0.0), vec4(1.0));
  if (res <= 1.0) return hwLin;
  int face; vec2 uv;
  dominantCubeFaceUv(pWorld, face, uv);
  float faceEdge = 1.0 - max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
  float edgeClean = smoothstep(0.0, 3.5 / max(1.0, res), faceEdge);
  if (edgeClean <= 0.001) return ${edgeZeroReturn};
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  sample: (c) => `textureLod(${samplerExpr}, cubeFaceDir(face, ${c}), 0.0)`,
  sharpExpr,
}) + `
  return mix(hwLin, clamp(resCol, vec4(0.0), vec4(1.0)), edgeClean);
}
`;
}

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

const GROUP_GLSL = `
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

const clampVel3GLSL = (v = 'vel') =>
  `  float sp = length(${v});\n  if (!(sp >= 0.0)) ${v} = vec3(0.0);\n  else if (sp > 28.0) ${v} *= 28.0 / sp;\n  return vec4(${v}, 1.0);`;

function foldVelSetupGLSL(guardUniform) {
  return `  vec3 q = p;
  vec3 r0 = vec3(1.0, 0.0, 0.0), r1 = vec3(0.0, 1.0, 0.0), r2 = vec3(0.0, 0.0, 1.0);
  bool folded = false, hasMirror = false;
  vec3 mirrorN = vec3(0.0);
  float mirWeight = 0.0, poleScale = 1.0;
  if (${guardUniform} != 0) {
    vec4 f = FETCH_FOLD(face, ij);
    int k = int(floor(f.x + 0.5));
    if (k < 0) return vec4(0.0, 0.0, 0.0, 1.0);
    if (k != uIdIdx) {
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
      folded = true;
    }
    float fLen = length(f.yzw);
    if (fLen > 1.5) {
      poleScale = clamp(fLen - 2.0, 0.0, 1.0);
    } else if (fLen > 0.01) {
      mirrorN = f.yzw / fLen;
      mirWeight = clamp(fLen, 0.0, 1.0);
      hasMirror = true;
    }
  }`;
}

function foldDyeSetupGLSL(guardUniform) {
  return `  vec3 q = p;
  if (${guardUniform} != 0) {
    int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
    if (k >= 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
    }
  }`;
}

function sphereSeepGLSL(tex, cExpr, sExpr, guard) {
  const tap = (off) => {
    if (off === 'ivec2(s, 0)') return `textureLod(${tex}, c * q + s * e1, 0.0)`;
    if (off === 'ivec2(-s, 0)') return `textureLod(${tex}, c * q - s * e1, 0.0)`;
    if (off === 'ivec2(0, s)') return `textureLod(${tex}, c * q + s * e2, 0.0)`;
    if (off === 'ivec2(0, -s)') return `textureLod(${tex}, c * q - s * e2, 0.0)`;
    if (off === 'ivec2(d, d)') return `textureLod(${tex}, c * q + sd * ( e1 + e2), 0.0)`;
    if (off === 'ivec2(-d, -d)') return `textureLod(${tex}, c * q + sd * (-e1 - e2), 0.0)`;
    if (off === 'ivec2(d, -d)') return `textureLod(${tex}, c * q + sd * ( e1 - e2), 0.0)`;
    return `textureLod(${tex}, c * q + sd * (-e1 + e2), 0.0)`;
  };
  return buildSeep8TapGLSL({
    outVar: 'cur',
    rateVar: guard ? 'uSeepRate' : 'uRate',
    capVar: guard ? 'uSeepCap' : 'uCap',
    offsetsDecl: `vec3 e1, e2; pointFrame(q, e1, e2); float c = ${cExpr}, s = ${sExpr}, sd = s * 0.70710678;`,
    tapFn: tap,
    guard,
  });
}

export const BAKE_FOLD_SPEC = {
  uniforms: `uniform sampler2D uGroupTex;
uniform int uGroupSize;
uniform int uIdIdx;
uniform int uRes;
uniform int uIsVel;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  float delta = (2.0 / max(1.0, float(uRes))) * invLen;
  int bestK = uIdIdx;
  float bestDot = -2.0;
  int mirrorCount = 0;
  vec3 mirrorN = vec3(0.0);
  float firstMirDist = 1e6;
  float minPoleDist = 1e6;

  for (int k = 0; k < 512; k++) {
    if (k >= uGroupSize) break;
    vec4 qd = texelFetch(uGroupTex, ivec2(3, k), 0);
    float d = dot(p, qd.xyz);
    if (d > bestDot) {
      bestDot = d;
      bestK = k;
    }
    if (uIsVel != 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGroupTex, k, r0, r1, r2);
      vec3 hp = applyG(r0, r1, r2, p);
      vec3 diff = hp - p;
      float d2 = dot(diff, diff);
      float tr = r0.x + r1.y + r2.z;
      if (qd.w > 0.0) {
        float oneMinusCos = max(0.0, 1.0 - 0.5 * (tr - 1.0));
        if (oneMinusCos > 1e-4) {
          float dPole = sqrt(d2 / (2.0 * oneMinusCos));
          minPoleDist = min(minPoleDist, dPole);
        }
      } else if (abs(tr - 1.0) < 1e-2) {
        // Pure reflection h = I - 2 n n^T (trace == 1): |hp - p| = 2*|p.n|.
        float dMir = 0.5 * sqrt(d2);
        if (dMir < 2.25 * delta) {
          vec3 a0 = vec3(1.0 - r0.x, -r0.y, -r0.z);
          vec3 a1 = vec3(-r1.x, 1.0 - r1.y, -r1.z);
          vec3 a2 = vec3(-r2.x, -r2.y, 1.0 - r2.z);
          float l0 = dot(a0, a0), l1 = dot(a1, a1), l2 = dot(a2, a2);
          vec3 n = (l0 >= l1 && l0 >= l2) ? a0 : (l1 >= l2 ? a1 : a2);
          float nl = length(n);
          if (nl > 1e-4) {
            vec3 nUnit = n / nl;
            if (mirrorCount == 0) {
              mirrorN = nUnit;
              firstMirDist = dMir;
              mirrorCount = 1;
            } else if (abs(dot(nUnit, mirrorN)) < 0.98) {
              minPoleDist = min(minPoleDist, length(vec2(firstMirDist, dMir)));
              if (dMir < firstMirDist) {
                mirrorN = nUnit;
                firstMirDist = dMir;
              }
              mirrorCount++;
            } else if (dMir < firstMirDist) {
              mirrorN = nUnit;
              firstMirDist = dMir;
            }
          }
        }
      }
    }
  }

  if (uIsVel != 0) {
    if (minPoleDist <= 0.45 * delta) return vec4(-1.0, 0.0, 0.0, 0.0);
    if (minPoleDist < 2.25 * delta) {
      float poleScale = smoothstep(0.45 * delta, 2.25 * delta, minPoleDist);
      return vec4(float(bestK), p * (2.0 + poleScale));
    }
    if (mirrorCount >= 1 && firstMirDist < 1.75 * delta) {
      float mirW = max(0.02, 1.0 - smoothstep(0.25 * delta, 1.75 * delta, firstMirDist));
      return vec4(float(bestK), mirrorN * mirW);
    }
    return vec4(float(bestK), 0.0, 0.0, 0.0);
  }
  return vec4(float(bestK), 0.0, 0.0, 0.0);`,
};

// Lean dye-only fold baker (512x512x6): skips all velocity stabilizer / loadGroupMat / reflection-normal
// logic so Metal keeps minimal register footprint and 2-3x higher occupancy when switching spherical orbifolds.
export const BAKE_FOLD_DYE_SPEC = {
  uniforms: `uniform sampler2D uGroupTex;
uniform int uGroupSize;
uniform int uIdIdx;
uniform int uRes;`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  int bestK = uIdIdx;
  float bestDot = -2.0;
  for (int k = 0; k < 512; k++) {
    if (k >= uGroupSize) break;
    float d = dot(p, texelFetch(uGroupTex, ivec2(3, k), 0).xyz);
    if (d > bestDot) {
      bestDot = d;
      bestK = k;
    }
  }
  return vec4(float(bestK), 0.0, 0.0, 0.0);`,
};

export const SPLAT_VEL_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uTarget;
uniform sampler2D uGrpTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uRes;
uniform vec3 uSplatQ[64];
uniform vec3 uSplatV3[64];
uniform int uPktCount;
uniform vec4 uPktRange[8];`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 vel = textureLod(uTarget, p, 0.0).xyz;
  float minR = 1.15 * (2.0 / float(uRes)) * invLen;
` + foldVelSetupGLSL('uUseFold') + `
  vec3 vAddQ = vec3(0.0);
  for (int m = 0; m < 8; m++) {
    if (m >= uPktCount) break;
    vec4 pr = uPktRange[m];
    int iStart = int(pr.x + 0.5), iEnd = int(pr.y + 0.5);
    float rEff = max(pr.z, minR), r2Inv = 1.0 / max(1e-6, rEff * rEff);
    for (int j = iStart; j < iEnd && j < 64; j++) {
      vec3 d = q - uSplatQ[j];
      float arg = dot(d, d) * r2Inv;
      if (arg < 14.0) {
        vec3 vk = uSplatV3[j];
        vAddQ += exp(-arg) * (vk - dot(vk, q) * q);
      }
    }
  }
  vel += folded ? applyG(r0, r1, r2, vAddQ) : vAddQ;
  vel -= dot(vel, p) * p;
  if (hasMirror) vel -= mirWeight * dot(vel, mirrorN) * mirrorN;
  vel *= poleScale;
` + clampVel3GLSL('vel'),
};

export const SPLAT_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uTarget;
uniform sampler2D uGrpTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uRes;
uniform vec3 uSplatQ[64];
uniform int uPktCount;
uniform vec4 uPktRange[8];
uniform vec3 uPktColor[8];`,
  helpers: GROUP_GLSL + `
float splatW(float x, float hard) {
  return hard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x);
}`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec4 cur = textureLod(uTarget, p, 0.0);
  float minR = 0.85 * (2.0 / float(uRes)) * invLen;
` + foldDyeSetupGLSL('uUseFold') + `

  for (int m = 0; m < 8; m++) {
    if (m >= uPktCount) break;
    vec4 pr = uPktRange[m];
    int iStart = int(pr.x + 0.5);
    int iEnd = int(pr.y + 0.5);
    float rEff = max(pr.z, minR);
    float r2Inv = 1.0 / max(1e-6, rEff * rEff);
    float hard = pr.w;
    float wSum = 0.0;
    for (int j = iStart; j < iEnd && j < 64; j++) {
      vec3 d = q - uSplatQ[j];
      float arg = dot(d, d) * r2Inv;
      if (hard > 0.5 ? arg < 1.0 : arg < 14.0) {
        wSum += splatW(arg, hard);
      }
    }
    if (wSum > 1e-5) {
` + blendInkIntoCurGLSL('min(1.2, wSum)', 'uPktColor[m]', 'hard', '      ') + `
    }
  }
  return cur;`,
};

export const SYNC_VEL_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;
uniform sampler2D uGroupTex;
uniform int uIdIdx;
uniform int uRes;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec4 f = FETCH_FOLD(face, ij);
  int k = int(floor(f.x + 0.5));
  if (k < 0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 v;
  if (k == uIdIdx) {
    v = textureLod(uVelocity, p, 0.0).xyz;
  } else {
    vec3 r0, r1, r2;
    loadGroupMat(uGroupTex, k, r0, r1, r2);
    vec3 q = normalize(applyGT(r0, r1, r2, p));
    vec3 vq = textureLod(uVelocity, q, 0.0).xyz;
    v = applyG(r0, r1, r2, vq);
  }
  v -= dot(v, p) * p;
  float syncFLen = length(f.yzw);
  if (syncFLen > 1.5) {
    v *= clamp(syncFLen - 2.0, 0.0, 1.0);
  } else if (syncFLen > 0.01) {
    vec3 n = f.yzw / syncFLen;
    v -= clamp(syncFLen, 0.0, 1.0) * dot(v, n) * n;
  }
` + clampVel3GLSL('v'),
};

export const SYNC_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uDye;
uniform sampler2D uGroupTex;
uniform int uIdIdx;
uniform int uRes;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
  if (k < 0 || k == uIdIdx) return textureLod(uDye, p, 0.0);
  vec3 r0, r1, r2;
  loadGroupMat(uGroupTex, k, r0, r1, r2);
  vec3 q = normalize(applyGT(r0, r1, r2, p));
  return textureLod(uDye, q, 0.0);`,
};

const CUBE_FRAME_PREAMBLE_GLSL = `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 e1, e2;
  faceFrame(face, p, e1, e2);
  float delta = (2.0 / float(uRes)) * invLen;
  float c = cos(delta), s = sin(delta);`;

const cubeNbr4GLSL = (type, p, tex, swiz, prefix = '') => `
  ${type} ${p}R = ${prefix}textureLod(${tex}, c * p + s * e1, 0.0)${swiz};
  ${type} ${p}L = ${prefix}textureLod(${tex}, c * p - s * e1, 0.0)${swiz};
  ${type} ${p}T = ${prefix}textureLod(${tex}, c * p + s * e2, 0.0)${swiz};
  ${type} ${p}B = ${prefix}textureLod(${tex}, c * p - s * e2, 0.0)${swiz};`;

const SPHERE_FOLD_UNIFORMS = `uniform sampler2D uGrpTex;
uniform int uFuseFold;
uniform int uIdIdx;
uniform int uRes;`;

export const CURL_SPEC = {
  uniforms: `uniform samplerCube uVelocity;\nuniform int uRes;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + cubeNbr4GLSL('vec3', 'v', 'uVelocity', '.xyz') + `
  float curl = 0.5 * (dot(vR - vL, e2) - dot(vT - vB, e1));
  return vec4(curl, 0.0, 0.0, 1.0);`,
};

export const VORTICITY_SPEC = {
  uniforms: `uniform samplerCube uVelocity;
uniform samplerCube uCurl;
uniform int uRes;
uniform float uCurlStrength;
uniform float uDt;
uniform float uTime;
uniform float uCalm;`,
  helpers: `vec3 sphereCurlNoise(vec3 p, float t) {
  // 3-octave scalar streamfunction psi(p, t) on R^3: p x grad(psi) is identically tangent
  // to S^2 and identically divergence-free with zero pole or cubemap-face singularities.
  vec3 g = vec3(0.0);
  vec3 k1 = vec3(7.5, -5.8, 6.2);
  vec3 k2 = vec3(-6.4, 8.1, 5.1);
  vec3 k3 = vec3(13.2, 11.4, -12.6);
  vec3 k4 = vec3(-14.1, 9.7, 13.8);
  vec3 k5 = vec3(23.5, -19.8, 18.2);
  vec3 k6 = vec3(-18.7, -22.4, 21.6);
  g += cos(dot(k1, p) + 0.30 * t) * k1 * 0.095;
  g += cos(dot(k2, p) - 0.25 * t + 1.7) * k2 * 0.085;
  g += cos(dot(k3, p) + 0.42 * t + 0.9) * k3 * 0.055;
  g += cos(dot(k4, p) - 0.36 * t + 2.6) * k4 * 0.050;
  g += cos(dot(k5, p) + 0.55 * t + 3.8) * k5 * 0.028;
  g += cos(dot(k6, p) - 0.48 * t + 5.1) * k6 * 0.025;
  return cross(p, g);
}
`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + `
  float cC = textureLod(uCurl, p, 0.0).x;` +
  cubeNbr4GLSL('float', 'c', 'uCurl', '.x', 'abs(').replaceAll('.x;', '.x);') + `
  vec2 grad = vec2(cR - cL, cT - cB);
  float gLen = length(grad);
  vec2 n = gLen > 1e-6 ? grad / gLen : vec2(0.0);
  vec3 v0 = textureLod(uVelocity, p, 0.0).xyz;
  float sp0 = length(v0);
  float effCurl = uCurlStrength > 0.0 ? max(uCurlStrength * 1.8, uCurlStrength + 5.0) : 0.0;
  vec3 vortForce = (n.y * e1 - n.x * e2) * (effCurl * cC * uDt);
  vec3 eddyForce = vec3(0.0);
  // (uCalm = 1: no eddies of noise. Under a timing or a colouring, "Time + Color", they have neither the period nor
  // the symmetry that the film is to have; fluid-hold-gl.js. Left unset it is 0, and the eddies are as they were.)
  if (uCurlStrength > 0.0 && sp0 > 0.05 && uCalm < 0.5) {
    float flowAct = smoothstep(0.05, 0.90, sp0);
    float shear = smoothstep(0.004, 0.08, abs(cC) + gLen);
    float eddyScale = flowAct * (0.45 + 0.85 * shear) * clamp(uCurlStrength / 6.0, 0.25, 1.8);
    eddyForce = sphereCurlNoise(p, uTime) * (0.45 * eddyScale * uDt);
  }
  vec3 force = vortForce + eddyForce;
  float fLen = length(force);
  float fCap = 0.28 * max(0.3, sp0);
  if (fLen > fCap) force *= fCap / fLen;
  vec3 vel = v0 + force;
  vel -= dot(vel, p) * p;
  float sp = length(vel);
  // Conserve flow speed so spherical vorticity + curl eddies wind plumes without speeding them up.
  float maxSp = min(28.0, sp0 * 1.006 + 0.006);
  if (!(sp >= 0.0)) vel = vec3(0.0);
  else if (sp > maxSp) vel *= maxSp / sp;
  return vec4(vel, 1.0);`,
};

export const DIVERGENCE_SPEC = {
  uniforms: `uniform samplerCube uVelocity;\nuniform int uRes;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + cubeNbr4GLSL('vec3', 'v', 'uVelocity', '.xyz') + `
  float div = (dot(vR - vL, e1) + dot(vT - vB, e2)) / (2.0 * delta);
  return vec4(div, 0.0, 0.0, 1.0);`,
};

export const PRESSURE_SPEC = {
  uniforms: `uniform samplerCube uPressure;\nuniform samplerCube uDivergence;\nuniform int uRes;\nuniform float uScale;\nuniform float uOmega;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + `
  float pC = uScale * textureLod(uPressure, p, 0.0).x;` + cubeNbr4GLSL('float', 'p', 'uPressure', '.x', 'uScale * ') + `
  float div = textureLod(uDivergence, p, 0.0).x;
  float pJac = 0.25 * (pR + pL + pT + pB - delta * delta * div);
  float pOut = mix(pC, pJac, uOmega);
  return vec4(pOut, 0.0, 0.0, 1.0);`,
};

export const GRAD_SUB_SPEC = {
  uniforms: `uniform samplerCube uPressure;\nuniform samplerCube uVelocity;\nuniform int uRes;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + cubeNbr4GLSL('float', 'p', 'uPressure', '.x') + `
  vec3 vel = textureLod(uVelocity, p, 0.0).xyz;
  vel -= ((pR - pL) * e1 + (pT - pB) * e2) / (2.0 * delta);
  vel -= dot(vel, p) * p;
` + clampVel3GLSL('vel'),
};

export const ADVECT_VEL_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;\n${SPHERE_FOLD_UNIFORMS}\nuniform float uDt;\nuniform float uDissip;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
` + foldVelSetupGLSL('uFuseFold') + `
  vec3 pPrev = rk2Trace(uVelocity, q, -uDt);
  vec3 vPrev = textureLod(uVelocity, pPrev, 0.0).xyz;
  vec3 outV = uDissip * parallelTransport(vPrev, pPrev, q);
  if (folded) outV = applyG(r0, r1, r2, outV);
  outV -= dot(outV, p) * p;
  if (hasMirror) outV -= mirWeight * dot(outV, mirrorN) * mirrorN;
  outV *= poleScale;
` + clampVel3GLSL('outV'),
};

export const ADVECT_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;\nuniform samplerCube uDye;\n${SPHERE_FOLD_UNIFORMS}
uniform float uDt;\nuniform float uDissip;\nuniform float uSeepRate;\nuniform float uSeepCap;\nuniform vec2 uReachCS;`,
  helpers: GROUP_GLSL + '\n' + cubeDirGLSL('cubeFaceDir') + DOMINANT_CUBE_FACE_UV_GLSL + `
vec4 sampleCubeAdvectClamped(samplerCube tex, vec3 p) {
  vec4 hw = textureLod(tex, p, 0.0);
  float res = float(textureSize(tex, 0).x);
  if (res <= 256.0) return hw;
  int face; vec2 uv;
  dominantCubeFaceUv(p, face, uv);
  float faceEdge = 1.0 - max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
  float edgeClean = smoothstep(0.0, 3.5 / res, faceEdge);
  if (edgeClean <= 0.001) return hw;
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  sample: (c) => `textureLod(tex, cubeFaceDir(face, ${c}), 0.0)`,
}) + `
  vec2 f0 = floor(uv * res - 0.5) + 0.5;
  vec2 loUv = f0 / res, hiUv = (f0 + 1.0) / res;
  vec4 s00 = textureLod(tex, cubeFaceDir(face, loUv), 0.0);
  vec4 s10 = textureLod(tex, cubeFaceDir(face, vec2(hiUv.x, loUv.y)), 0.0);
  vec4 s01 = textureLod(tex, cubeFaceDir(face, vec2(loUv.x, hiUv.y)), 0.0);
  vec4 s11 = textureLod(tex, cubeFaceDir(face, hiUv), 0.0);
  vec4 cMin = min(min(s00, s10), min(s01, s11));
  vec4 cMax = max(max(s00, s10), max(s01, s11));
  return mix(hw, clamp(resCol, cMin, cMax), edgeClean);
}`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
` + foldDyeSetupGLSL('uFuseFold') + `
  vec3 pPrev = rk2Trace(uVelocity, q, -uDt);
  vec4 cur = clamp(uDissip * sampleCubeAdvectClamped(uDye, pPrev), vec4(0.0), vec4(1.0));
` + sphereSeepGLSL('uDye', 'uReachCS.x', 'uReachCS.y', true) + `
  return cur;`,
};

export const MACCORMACK_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;\nuniform samplerCube uDye;\nuniform samplerCube uDyeHat;\n${SPHERE_FOLD_UNIFORMS}
uniform float uDt;\nuniform float uDissip;\nuniform float uSeepRate;\nuniform float uSeepCap;\nuniform vec2 uReachCS;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
` + foldDyeSetupGLSL('uFuseFold') + `
  vec3 v0 = textureLod(uVelocity, q, 0.0).xyz;
  v0 -= dot(v0, q) * q;
  vec3 pBack = rk2TraceV0(uVelocity, q, v0, -uDt);
  vec3 pFwd = rk2TraceV0(uVelocity, q, v0, uDt);
  vec4 phi0 = textureLod(uDye, q, 0.0);
  vec4 phiHat = textureLod(uDyeHat, q, 0.0);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - textureLod(uDyeHat, pFwd, 0.0));
  vec3 b1, b2;
  pointFrame(pBack, b1, b2);
  float hd = 0.65 * cubeDelta(pBack, uRes);
  vec4 s0 = textureLod(uDye, pBack + hd * ( b1 + b2), 0.0);
  vec4 s1 = textureLod(uDye, pBack + hd * ( b1 - b2), 0.0);
  vec4 s2 = textureLod(uDye, pBack + hd * (-b1 + b2), 0.0);
  vec4 s3 = textureLod(uDye, pBack + hd * (-b1 - b2), 0.0);
  vec4 cMin = min(phiHat, min(min(s0, s1), min(s2, s3)));
  vec4 cMax = max(phiHat, max(max(s0, s1), max(s2, s3)));
  vec4 cur = clamp(uDissip * clamp(phiCorr, cMin, cMax), vec4(0.0), vec4(1.0));
` + sphereSeepGLSL('uDyeHat', 'uReachCS.x', 'uReachCS.y', true) + `
  return cur;`,
};

export const SEEP_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uDye;\n${SPHERE_FOLD_UNIFORMS}
uniform float uRate;\nuniform float uCap;\nuniform float uReachRad;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
` + foldDyeSetupGLSL('uFuseFold') + `
  vec4 cur = textureLod(uDye, q, 0.0);
` + sphereSeepGLSL('uDye', 'cos(uReachRad)', 'sin(uReachRad)', false) + `
  return cur;`,
};

export const BAKE_FOLD_FS = buildFaceShader(BAKE_FOLD_SPEC, 1);
export const BAKE_FOLD_DYE_FS = buildFaceShader(BAKE_FOLD_DYE_SPEC, 1);
export const SPLAT_VEL_FS = buildFaceShader(SPLAT_VEL_SPEC, 1);
export const SPLAT_DYE_FS = buildFaceShader(SPLAT_DYE_SPEC, 1);
export const SYNC_VEL_FS = buildFaceShader(SYNC_VEL_SPEC, 1);
export const SYNC_DYE_FS = buildFaceShader(SYNC_DYE_SPEC, 1);
export const CURL_FS = buildFaceShader(CURL_SPEC, 1);
export const VORTICITY_FS = buildFaceShader(VORTICITY_SPEC, 1);
export const DIVERGENCE_FS = buildFaceShader(DIVERGENCE_SPEC, 1);
export const PRESSURE_FS = buildFaceShader(PRESSURE_SPEC, 1);
export const GRAD_SUB_FS = buildFaceShader(GRAD_SUB_SPEC, 1);
export const ADVECT_VEL_FS = buildFaceShader(ADVECT_VEL_SPEC, 1);
export const ADVECT_DYE_FS = buildFaceShader(ADVECT_DYE_SPEC, 1);
export const MACCORMACK_DYE_FS = buildFaceShader(MACCORMACK_DYE_SPEC, 1);
export const SEEP_DYE_FS = buildFaceShader(SEEP_DYE_SPEC, 1);

// The ink's colour is not a straight function of the dye: averaging the dye along a step and colouring the average
// gives about the average of the stored values, which is darker than the light the eye would have gathered (a bright
// jet at Play x16 on the globe kept 83 % of its light, by the exposure fit of Sat 12 Dec 2026). So a moving frame
// colours each moment (sphereInkBase), averages those in linear light, and lays the shine over the result
// (shadeSphereInkOver), which a still frame does in one call (shadeSphereInk).
// (the pair is written once, fluid-shaders-common.js inkBaseGLSL and inkOverGLSL; the sphere's shine has no dye-only
//  switch)
const SPHERE_SHADE_GLSL = SRGB_GLSL + '\n' + inkBaseGLSL('sphereInkBase') + `// One moment's light: its colour as a still frame would show it (the dye and the colour held to 0..1, as the screen
// holds them: a lit ink reaches 1.18 and the globe's bright side 1.02 before that), in linear light.
vec3 sphereInkLight(vec4 dye, vec3 groundShaded) {
  return srgbToLin(clamp(sphereInkBase(clamp(dye, vec4(0.0), vec4(1.0)), groundShaded), vec3(0.0), vec3(1.0)));
}
` + inkOverGLSL('shadeSphereInkOver', false) + `vec4 shadeSphereInk(vec4 dye, vec3 ground, float globeShade, float specMask, float rimSoft, float rimCov) {
  return shadeSphereInkOver(dye, sphereInkBase(dye, ground * globeShade), ground, globeShade, specMask, rimSoft, rimCov);
}`;

// The globe, the projective disc and Lambert's disc begin alike: the rim's coverage, its soft edge and the specular
// mask, and the point of the disc under the pixel, held inside the rim. Each then lifts that point to the sphere.
const SPHERE_DISC_RIM_GLSL = `
    float distRim = length(pos - uCenter) - uRpx;
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
    specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    vec2 uvDisk = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(uvDisk, uvDisk);
    if (r2 >= 1.0) { uvDisk *= inversesqrt(r2) * 0.9999; r2 = dot(uvDisk, uvDisk); }`;

const SPHERE_GLOBE_SETUP_GLSL = SPHERE_DISC_RIM_GLSL + `
    pScreen = vec3(uvDisk, sqrt(max(0.0, 1.0 - r2)));
    globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));`;

const SPHERE_STEREO_PROJ_GLSL = `
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);`;

export const SPHERE_PEIRCE_PROJ_GLSL = `
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = peirceToS2Fast(baseZ - uPeircePan, uPeirceLut, uUsePeirceLut);`;

const SPHERE_PROJDISC_SETUP_GLSL = SPHERE_DISC_RIM_GLSL + `
    pScreen = vec3(2.0 * uvDisk, 1.0 - r2) / (1.0 + r2);
    globeShade = 1.0;`;

const SPHERE_LAMBERT_SETUP_GLSL = SPHERE_DISC_RIM_GLSL + `
    pScreen = vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uvDisk, 1.0 - 2.0 * r2);
    globeShade = 1.0;`;

// the ground of the page, unshaded
const SPHERE_GROUND_GLSL = fluidGroundGLSL();
const SPHERE_TENT_SCREEN_SETUP_GLSL = `  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 ground = ` + SPHERE_GROUND_GLSL + `;
  float rimCov = 1.0, rimSoft = 1.0, specMask = 1.0, globeShade = 1.0;`;

/**
 * The point of the sphere under the pixel, chart by chart: 0 the globe, 1 stereographic, 3 the projective disc,
 * 4 Lambert's disc, and `peirce`, where it is given, for the rest (Peirce's chart). The GLSL of an `if` chain; it sets
 * pScreen and, on the three discs, rimCov, rimSoft, specMask and globeShade. The sphere child's composite
 * (fluid-sphere-zoom-gl.js) builds its own with its exact Peirce branch.
 */
export function sphereChartScreenGLSL(peirce = '') {
  return `  if (uSphereChart == 0) {
` + SPHERE_GLOBE_SETUP_GLSL + `
  } else if (uSphereChart == 1) {
` + SPHERE_STEREO_PROJ_GLSL + `
  } else if (uSphereChart == 3) {
` + SPHERE_PROJDISC_SETUP_GLSL + `
  } else if (uSphereChart == 4) {
` + SPHERE_LAMBERT_SETUP_GLSL + (peirce ? `
  } else {
` + peirce : '') + `
  }`;
}

const SPHERE_CHART_SCREEN_GLSL = sphereChartScreenGLSL(SPHERE_PEIRCE_PROJ_GLSL);

const SPHERE_DISPLAY_BASE_UNIFORMS = `uniform samplerCube uDyeCube;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform float uDark;
uniform float uOverlay;
uniform int uTaps;
uniform float uLinearLight;   // 1.0: a moving frame's moments are averaged in linear light (0.0: the dye is, as it was)
`;

export const DISPLAY_FS = GLSL_HDR + SPHERE_DISPLAY_BASE_UNIFORMS + `
uniform sampler2D uPeirceLut;
uniform int uUsePeirceLut;
uniform vec2 uPeircePan;
uniform vec2 uPeircePanPrev;
uniform mat3 uPicToDomPrev;
uniform int uDirect;
uniform mat3 uStartRot;
uniform mat3 uStepRot;
uniform float uOpen;
uniform float uZoomLogDelta;
uniform float uTurn;
uniform float uDyeFaceRes;
uniform int uFilter;
uniform float uNoJit;
out vec4 o;
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}
${TAP_PHASE_GLSL}
${SOFT_LIGHT_GLSL}
${cubeDirGLSL('cubeFaceDir')}
${DOMINANT_CUBE_FACE_UV_GLSL}
vec4 sampleCubeCrisp(vec3 pWorld, float ppt) {
  vec4 hwLin = clamp(textureLod(uDyeCube, pWorld, 0.0), vec4(0.0), vec4(1.0));
  if (uFilter != 0 || uDyeFaceRes <= 1.0) return hwLin;
  int face; vec2 uv;
  dominantCubeFaceUv(pWorld, face, uv);
  float res = uDyeFaceRes;
  float faceEdge = 1.0 - max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
  float edgeClean = smoothstep(0.0, 3.5 / max(1.0, res), faceEdge);
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  sample: (c) => `textureLod(uDyeCube, cubeFaceDir(face, ${c}), 0.0)`,
  sharpExpr: 'edgeClean * mix(0.24, 0.50, smoothstep(0.75, 2.2, ppt))',
}) + `
  return mix(hwLin, clamp(resCol, vec4(0.0), vec4(1.0)), edgeClean);
}
float spherePpt(vec3 pWorld) {
  vec3 ap = abs(pWorld);
  float angTexel = (2.0 / max(1.0, uDyeFaceRes)) * max(ap.x, max(ap.y, ap.z));
  float fw = length(fwidth(pWorld));
  if (fw > 0.25) return 1.0;
  return angTexel / max(1e-5, fw * 0.70710678);
}
${SPHERE_SHADE_GLSL}
void main() {
${SPHERE_TENT_SCREEN_SETUP_GLSL}
  int taps = uOpen > 0.0 ? min(uTaps, 64) : 0;
  float ph = taps > 1 ? (uNoJit > 0.5 ? 0.5 : tapPhase()) : 0.0;
  float tentT = (uOpen > 1.25 ? 0.5 * uOpen : uOpen) * (1.0 + uSoft);
  vec4 dye = vec4(0.0);
  vec3 light = vec3(0.0);
  bool lit = taps > 1 && uLinearLight > 0.5;
  if (uSphereChart != 2) {
    vec3 pScreen = vec3(0.0, 0.0, 1.0);
` + sphereChartScreenGLSL() + `
    vec3 pWorld = normalize(uPicToDom * pScreen);
    if (uDirect != 0) {
      vec3 q = uStartRot * pScreen;
      vec3 groundS = ground * globeShade;
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        vec4 d = textureLod(uDyeCube, q, 0.0);
        dye += d;
        if (lit) light += sphereInkLight(d, groundS);
        q = uStepRot * q;
      }
      dye /= float(taps);
      light /= float(taps);
    } else if (taps > 1 && uZoomLogDelta != 0.0) {
      vec2 uvBase = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
      float fSpan = tentT;
      if (uSphereChart != 1 && uZoomLogDelta > 0.0) {
        float r0 = length(uvBase);
        fSpan = r0 < 1.0 ? min(tentT, -log(max(1e-6, r0)) / uZoomLogDelta) : 0.0;
      }
      int zoomTaps = fSpan < tentT ? max(min(taps, 16), int(ceil(float(taps) * fSpan / max(1e-5, tentT)))) : taps;
      float wSum = 0.0, invT = 1.0 / float(max(1, zoomTaps));
      vec3 groundS = ground * globeShade;
      if (fSpan > 1e-6) {
        for (int j = 0; j < 64; j++) {
          if (j >= zoomTaps) break;
          float u = (float(j) + ph) * invT, f = u * fSpan, wJ = softLight(f / tentT);
          float gain = exp(uZoomLogDelta * f);
          vec2 uvT = uvBase * gain;
          float r2T = dot(uvT, uvT);
          vec3 pT;
          float fT = f;
          if (uSphereChart != 1 && r2T >= 1.0) {
            if (j > 0) break;
            pT = pScreen;
            fT = 0.0;
          } else if (uSphereChart == 0) {
            pT = vec3(uvT, sqrt(max(0.0, 1.0 - r2T)));
          } else if (uSphereChart == 4) {
            pT = vec3(2.0 * sqrt(max(0.0, 1.0 - r2T)) * uvT, 1.0 - 2.0 * r2T);
          } else {
            pT = vec3(2.0 * uvT, 1.0 - r2T) / (1.0 + r2T);
          }
          vec3 w0 = normalize(uPicToDom * pT);
          vec3 w1 = normalize(uPicToDomPrev * pT);
          float cT = clamp(dot(w0, w1), -1.0, 1.0);
          vec3 dT = w1 - cT * w0;
          float sT = length(dT);
          vec3 dir = sT > 1e-5 ? normalize(cos(atan(sT, cT) * fT) * w0 + sin(atan(sT, cT) * fT) * (dT / sT)) : w0;
          vec4 d = textureLod(uDyeCube, dir, 0.0);
          dye += wJ * d;
          if (lit) light += wJ * sphereInkLight(d, groundS);
          wSum += wJ;
        }
      }
      if (wSum > 0.0) {
        dye /= wSum;
        light /= wSum;
      } else {
        dye = textureLod(uDyeCube, pWorld, 0.0);
        if (lit) light = sphereInkLight(dye, groundS);
      }
    } else if (taps > 1) {
      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      float cTh = clamp(dot(pWorld, pBefore), -1.0, 1.0);
      vec3 dVec = pBefore - cTh * pWorld;
      float sTh = length(dVec), th = atan(sTh, cTh), wSum = 0.0, invT = 1.0 / float(taps);
      vec3 tanDir = sTh > 1e-5 ? (dVec / sTh) : vec3(0.0);
      vec3 groundS = ground * globeShade;
      // (the average along the step: u from 0, this frame's view, to 1, the view before, or the far end of the soft
      //  end beyond it; one moment in each of the taps' equal parts, placed in its part by the pixel's own phase. It
      //  was a tent over [-0.5, 1.5].)
      for (int j = 0; j < 64; j++) {
        if (j >= taps) break;
        float u = (float(j) + ph) * invT, wJ = softLight(u);
        float ang = th * (u * tentT);
        vec3 dir = sTh > 1e-5 ? normalize(cos(ang) * pWorld + sin(ang) * tanDir) : pWorld;
        vec4 d = textureLod(uDyeCube, dir, 0.0);
        dye += wJ * d;
        if (lit) light += wJ * sphereInkLight(d, groundS);
        wSum += wJ;
      }
      dye /= max(1e-5, wSum);
      light /= max(1e-5, wSum);
    } else {
      dye = sampleCubeCrisp(pWorld, spherePpt(pWorld));
    }
  } else {
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    if (taps > 1) {
      float wSum = 0.0, invT = 1.0 / float(taps);
      float gainDen = abs(uZoomLogDelta) > 1e-4 ? (exp(uZoomLogDelta) - 1.0) : 0.0;
      for (int j = 0; j < 64; j++) {
        if (j >= taps) break;
        float u = (float(j) + ph) * invT, wJ = softLight(u), f = u * tentT;
        float gain = uZoomLogDelta != 0.0 ? exp(uZoomLogDelta * f) : 1.0;
        float panF = gainDen != 0.0 ? (gain - 1.0) / gainDen : f;
        vec3 pSc = peirceToS2Fast(baseZ * gain - mix(uPeircePan, uPeircePanPrev, panF), uPeirceLut, uUsePeirceLut);
        vec4 d = textureLod(uDyeCube, normalize(mix(uPicToDom * pSc, uPicToDomPrev * pSc, f)), 0.0);
        dye += wJ * d;
        if (lit) light += wJ * sphereInkLight(d, ground);
        wSum += wJ;
      }
      dye /= max(1e-5, wSum);
      light /= max(1e-5, wSum);
    } else {
      vec3 pWorld = normalize(uPicToDom * peirceToS2Fast(baseZ - uPeircePan, uPeirceLut, uUsePeirceLut));
      dye = sampleCubeCrisp(pWorld, spherePpt(pWorld));
    }
  }
  dye = clamp(dye, vec4(0.0), vec4(1.0));
  // (a moving frame: each moment's colour, averaged in linear light, and the shine of the averaged dye over it)
  vec3 base = lit ? linToSrgb(light) : sphereInkBase(dye, ground * globeShade);
  o = shadeSphereInkOver(dye, base, ground, globeShade, specMask, rimSoft, rimCov);
}`;

export const SPHERE_FLUID_SHADERS = Object.freeze({
  QUAD_VS,
  BAKE_FOLD_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
  DISPLAY_FS,
  maxSplatCopies: MAX_SPHERE_SPLAT_COPIES,
  maxGroup: MAX_SPHERE_GROUP,
});

// The moving sphere's shutter, in two passes (fluid-sphere-gl.js, render): the second lays n2 moments evenly over the
// step, looking back from this frame's view to the one before; the first fills one such part of the step with n1,
// into a stereographic sheet of the screen's sphere. Together n1 * n2 moments at equal distances over the step, and
// over its soft end beyond it where a frame is fast (exposure.js): then uShaped is on and the second pass weighs its
// moments by the exposure's shape (uTapW, of mean 1).
// With uLinearLight the sheet holds light and not ink: each of the n1 * n2 moments is coloured, over the plain ground,
// where it is read from the sphere, and from there on only light is added up; the globe's shading of the ground and the
// shine come last, once a pixel. Until Sun 13 Dec 2026 the sheet held ink and the second pass coloured each of its
// moments at every pixel of the screen: that averaged the light of n2 parts of the step and not of the moments in them,
// and cost a phone too much to have at all, so that there a globe turned at 50 px a frame lost 11 of 255.
const SPHERE_MOMENT_GLSL = `vec4 momentOf(vec4 d) {
  if (uLinearLight < 0.5) return d;
  return vec4(sphereInkLight(d, ${SPHERE_GROUND_GLSL}), clamp(d.a, 0.0, 1.0));
}`;
export const TENT_PASS1_FS = GLSL_HDR + `
uniform samplerCube uDyeCube;
uniform mat3 uStartCan;
uniform mat3 uStepCan;
uniform int uTaps;
uniform vec2 uDstInv;
uniform float uRmax;
uniform int uGlobe;
uniform float uDark;
uniform float uOverlay;
uniform float uLinearLight;
out vec4 o;
${SPHERE_SHADE_GLSL}
${SPHERE_MOMENT_GLSL}
void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv;
  float rMax = uRmax > 0.01 ? uRmax : 2.0;
  vec2 s = (uv * 2.0 - 1.0) * rMax;
  float r2 = dot(s, s);
  vec3 pScreen;
  if (uGlobe != 0) {
    // Lambert equal-area, scaled so the equator has unit radius.
    // The shutter never reaches the corners beyond this disc.
    if (r2 > rMax * rMax) discard;
    pScreen = vec3(s * sqrt(max(0.0, 2.0 - r2)), 1.0 - r2);
  } else {
    pScreen = vec3(2.0 * s, 1.0 - r2) / (1.0 + r2);
  }
  vec3 q = uStartCan * pScreen;
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 14; j++) {
    if (j >= uTaps) break;
    acc += momentOf(textureLod(uDyeCube, q, 0.0));
    q = uStepCan * q;
  }
  o = acc / float(max(1, uTaps));
}`;

export const TENT_PASS2_FS = GLSL_HDR + SPHERE_DISPLAY_BASE_UNIFORMS + `
uniform sampler2D uTmp;
uniform sampler2D uPeirceLut;
uniform int uUsePeirceLut;
uniform vec2 uPeircePan;
uniform mat3 uStartRot;
uniform mat3 uStepRot;
uniform float uInvSpan;
uniform float uTapW[14];
uniform float uShaped;
out vec4 o;
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}
${SPHERE_SHADE_GLSL}
${SPHERE_MOMENT_GLSL}
void main() {
${SPHERE_TENT_SCREEN_SETUP_GLSL}
  vec3 pScreen;
${SPHERE_CHART_SCREEN_GLSL}
  vec3 pj = uStartRot * pScreen;
  vec4 acc = vec4(0.0);
  vec3 groundS = ground * globeShade;
  float invSpan = uInvSpan > 0.001 ? uInvSpan : 0.25;
  for (int j = 0; j < 14; j++) {
    if (j >= uTaps) break;
    float den = 1.0 + pj.z;
    vec4 d;
    // (the first pass's sheet is read wherever it reaches, to the edge of its square. It was read only inside a
    //  circle, 1.6 of the sphere's scale from the middle, and outside it a moment was one point of the dye: in the
    //  stereographic view, where the far side travels three times as far a frame, a quarter of the picture had n2
    //  moments in place of n1 * n2.)
    if (den > 0.02) {
      vec2 uvTmp = 0.5 + pj.xy * (uSphereChart == 0 ? inversesqrt(den) : 1.0 / den) * invSpan;
      d = (uvTmp.x >= 0.002 && uvTmp.x <= 0.998 && uvTmp.y >= 0.002 && uvTmp.y <= 0.998)
        ? textureLod(uTmp, uvTmp, 0.0)
        : momentOf(textureLod(uDyeCube, uPicToDom * pj, 0.0));
    } else {
      d = momentOf(textureLod(uDyeCube, uPicToDom * pj, 0.0));
    }
    acc += (uShaped > 0.5 ? uTapW[j] : 1.0) * d;
    pj = uStepRot * pj;
  }
  vec4 dye = clamp(acc / float(max(1, uTaps)), vec4(0.0), vec4(1.0));
  vec3 base;
  if (uLinearLight > 0.5) {
    // (the light stood on the plain ground; where the ink lets it through, the globe's shade of it goes in here. Then the
    //  ink by itself, which the shine is read from.)
    base = linToSrgb(dye.rgb) + (groundS - ground) * (1.0 - dye.a);
    vec3 ink = clamp((base - groundS * (1.0 - dye.a)) / max(1e-4, dye.a), 0.0, 1.0);
    ink = uDark > 0.5 ? ink / (1.0 + 0.18 * smoothstep(0.15, 0.75, dot(ink, vec3(0.299, 0.587, 0.114)))) : pow(ink / 0.90, vec3(1.0 / 1.18));
    dye.rgb = min(ink, vec3(1.0)) * dye.a;
  } else base = sphereInkBase(dye, groundS);
  o = shadeSphereInkOver(dye, base, ground, globeShade, specMask, rimSoft, rimCov);
}`;

const MRT_SHADER_SPECS = {
  BAKE_FOLD_FS: BAKE_FOLD_SPEC,
  SPLAT_VEL_FS: SPLAT_VEL_SPEC,
  SPLAT_DYE_FS: SPLAT_DYE_SPEC,
  SYNC_VEL_FS: SYNC_VEL_SPEC,
  SYNC_DYE_FS: SYNC_DYE_SPEC,
  CURL_FS: CURL_SPEC,
  VORTICITY_FS: VORTICITY_SPEC,
  DIVERGENCE_FS: DIVERGENCE_SPEC,
  PRESSURE_FS: PRESSURE_SPEC,
  GRAD_SUB_FS: GRAD_SUB_SPEC,
  ADVECT_VEL_FS: ADVECT_VEL_SPEC,
  ADVECT_DYE_FS: ADVECT_DYE_SPEC,
  MACCORMACK_DYE_FS: MACCORMACK_DYE_SPEC,
  SEEP_DYE_FS: SEEP_DYE_SPEC,
};

/** Build the MRT-variant source for a named shader (exported for unit tests). */
export function buildSphereMrtShader(name, mrtWidth = 6) {
  const spec = MRT_SHADER_SPECS[name];
  return spec ? buildFaceShader(spec, mrtWidth) : null;
}
