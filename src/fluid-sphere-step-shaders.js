// fluid-sphere-step-shaders.js — The passes of the fluid on the ball, each as buildFaceShader (fluid-sphere-cube.js) takes it: the
// tables that bring a place home, the splats, the same flow and ink in every copy, the flow's step, and the ink's.

import { SPLAT_W_GLSL, NARROW_INK_GLSL, buildCatmull5TapGLSL, buildSeep8TapGLSL, blendInkIntoCurGLSL } from './fluid-shaders-common.js';
import { CUBE_FACE_DIR_GLSL, DOMINANT_CUBE_FACE_UV_GLSL, GROUP_GLSL } from './fluid-sphere-cube.js';

// The last lines of a pass of the flow: held to 28, and to none where it is not a number.
const clampVel3GLSL = (v = 'vel') =>
  `  float sp = length(${v});\n  if (!(sp >= 0.0)) ${v} = vec3(0.0);\n  else if (sp > 28.0) ${v} *= 28.0 / sp;\n  return vec4(${v}, 1.0);`;

// The texel's place brought home (q), for a flow: with the element that did it (r0 to r2), and how near a mirror or a tip is …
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

// … and for the ink, the place alone. (`away`: what comes first at a place that the element k has to bring home)
function foldDyeSetupGLSL(guardUniform, away = '') {
  return `  vec3 q = p;
  if (${guardUniform} != 0) {
    int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
    if (k >= 0 && k != uIdIdx) {${away}
      vec3 r0, r1, r2;
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
    }
  }`;
}

// Bare ground soaks up thin ink from eight places about q (buildSeep8TapGLSL).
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

// The table of the fold for the flow and the ink: which element brings a texel home, and where a mirror or a cone's tip is near.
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

// The pushes of a batch of splats, laid at home and carried back to where the texel is.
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

// The spots of ink of a batch of splats. uInkFlow, uInkWay: the flow that carries the ink, and for how long it does from one lay to the next (seconds), which only a nozzle narrower than the full size asks (NARROW_INK_GLSL).
// uBeside: how far beside the piece the pass that carries this ink reads it, as the sine of it (readBeside of fluid-sphere-step.js); 2, where all of it is read. Farther beyond the wall between the piece and the copy that a texel is of none is laid, for the
// texel's own ink comes from home in that pass. uSplatLong: by what each copy of a narrow nozzle is longer than wide (asRound). (The last texel of the group's texture in a row is where its element takes the middle of the piece, so the line between two of them stands on their wall.)
export const SPLAT_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uTarget;
uniform samplerCube uInkFlow;
uniform float uInkWay;
uniform sampler2D uGrpTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uRes;
uniform vec3 uSplatQ[64];
uniform int uPktCount;
uniform vec4 uPktRange[8];
uniform vec3 uPktColor[8];
uniform vec3 uSplatLong[64];
uniform float uBeside;`,
  helpers: GROUP_GLSL + SPLAT_W_GLSL + NARROW_INK_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec4 cur = textureLod(uTarget, p, 0.0);
  float minR = 0.85 * (2.0 / float(uRes)) * invLen;
` + foldDyeSetupGLSL('uUseFold', `
      vec3 over = texelFetch(uGrpTex, ivec2(3, k), 0).xyz - texelFetch(uGrpTex, ivec2(3, uIdIdx), 0).xyz;
      if (dot(p, over) > uBeside * length(over)) return cur;`) + `
  vec3 way = uInkWay > 0.0 ? uInkWay * textureLod(uInkFlow, q, 0.0).xyz : vec3(0.0);

  for (int m = 0; m < 8; m++) {
    if (m >= uPktCount) break;
    vec4 pr = uPktRange[m];
    int iStart = int(pr.x + 0.5);
    int iEnd = int(pr.y + 0.5);
    float rEff = max(pr.z, minR);
    float r2Inv = 1.0 / max(1e-9, rEff * rEff);
    float hard = pr.w, times = inkTimes(hard, pr.z, rEff);
    float wSum = 0.0;
    for (int j = iStart; j < iEnd && j < 64; j++) {
      vec3 d = q - uSplatQ[j];
      if (times > 1.0) { vec3 l = uSplatLong[j], a = d - dot(d, l) * l, w = way - dot(way, l) * l; wSum += spotOnWay(dot(a, a), dot(a, w), dot(w, w), r2Inv); continue; }
      float arg = dot(d, d) * r2Inv;
      if (hard > 0.5 ? arg < 1.0 : arg < 14.0) {
        wSum += splatW(arg, hard);
      }
    }
    if (wSum > 1e-5) {
` + blendInkIntoCurGLSL('min(1.2, wSum)', 'uPktColor[m]', 'hard', '      ', 'times') + `
    }
  }
  return cur;`,
};

// The same flow in every copy: the base cell's, turned.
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

// The same ink in every copy: the base cell's.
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

// A texel's place and its two directions, the angle of a texel, and a picture read at the four neighbours (cubeNbr4GLSL).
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

// How the flow turns at a place.
export const CURL_SPEC = {
  uniforms: `uniform samplerCube uVelocity;\nuniform int uRes;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + cubeNbr4GLSL('vec3', 'v', 'uVelocity', '.xyz') + `
  float curl = 0.5 * (dot(vR - vL, e2) - dot(vT - vB, e1));
  return vec4(curl, 0.0, 0.0, 1.0);`,
};

// The vortices kept from dying away, and fine eddies of noise where the flow is quick.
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

// How the flow gathers at a place, or parts.
export const DIVERGENCE_SPEC = {
  uniforms: `uniform samplerCube uVelocity;\nuniform int uRes;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + cubeNbr4GLSL('vec3', 'v', 'uVelocity', '.xyz') + `
  float div = (dot(vR - vL, e1) + dot(vT - vB, e2)) / (2.0 * delta);
  return vec4(div, 0.0, 0.0, 1.0);`,
};

// One more round of the pressure that answers the divergence.
export const PRESSURE_SPEC = {
  uniforms: `uniform samplerCube uPressure;\nuniform samplerCube uDivergence;\nuniform int uRes;\nuniform float uScale;\nuniform float uOmega;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + `
  float pC = uScale * textureLod(uPressure, p, 0.0).x;` + cubeNbr4GLSL('float', 'p', 'uPressure', '.x', 'uScale * ') + `
  float div = textureLod(uDivergence, p, 0.0).x;
  float pJac = 0.25 * (pR + pL + pT + pB - delta * delta * div);
  float pOut = mix(pC, pJac, uOmega);
  return vec4(pOut, 0.0, 0.0, 1.0);`,
};

// The flow less the pressure's slope.
export const GRAD_SUB_SPEC = {
  // (uFar: the far part of the pressure, and how much of it there is: fluid-far-gl.js)
  uniforms: `uniform samplerCube uPressure;\nuniform samplerCube uVelocity;\nuniform samplerCube uFar;\nuniform float uFarGain;\nuniform int uRes;`,
  evalBody: CUBE_FRAME_PREAMBLE_GLSL + cubeNbr4GLSL('float', 'p', 'uPressure', '.x') + `
  if (uFarGain > 0.0) {` + cubeNbr4GLSL('float', 'f', 'uFar', '.x', 'uFarGain * ') + `
    pR += fR; pL += fL; pT += fT; pB += fB;
  }
  vec3 vel = textureLod(uVelocity, p, 0.0).xyz;
  vel -= ((pR - pL) * e1 + (pT - pB) * e2) / (2.0 * delta);
  vel -= dot(vel, p) * p;
` + clampVel3GLSL('vel'),
};

// The flow carried for a step along the wind (uWind: itself, but where time runs backwards), the same in every copy (uFuseFold).
export const ADVECT_VEL_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;\nuniform samplerCube uWind;\n${SPHERE_FOLD_UNIFORMS}\nuniform float uDt;\nuniform float uDissip;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
` + foldVelSetupGLSL('uFuseFold') + `
  vec3 pPrev = rk2Trace(uWind, q, -uDt);
  vec3 vPrev = textureLod(uVelocity, pPrev, 0.0).xyz;
  vec3 outV = uDissip * parallelTransport(vPrev, pPrev, q);
  if (folded) outV = applyG(r0, r1, r2, outV);
  outV -= dot(outV, p) * p;
  if (hasMirror) outV -= mirWeight * dot(outV, mirrorN) * mirrorN;
  outV *= poleScale;
` + clampVel3GLSL('outV'),
};

// The ink carried back along the flow for a step, in one pass, read sharp where a face has the texels for it.
export const ADVECT_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;\nuniform samplerCube uDye;\n${SPHERE_FOLD_UNIFORMS}
uniform float uDt;\nuniform float uDissip;\nuniform float uSeepRate;\nuniform float uSeepCap;\nuniform vec2 uReachCS;
uniform int uSharp;                      // (0: read as the way back is, by MACCORMACK_DYE_SPEC)`,
  helpers: GROUP_GLSL + '\n' + CUBE_FACE_DIR_GLSL + DOMINANT_CUBE_FACE_UV_GLSL + `
vec4 sampleCubeAdvectClamped(samplerCube tex, vec3 p) {
  vec4 hw = textureLod(tex, p, 0.0);
  float res = float(textureSize(tex, 0).x);
  if (res <= 256.0 || uSharp == 0) return hw;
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

// The same, mended by the way on (MacCormack): uDyeHat is the ink as ADVECT_DYE_SPEC carried it.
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

// Bare ground soaks up thin ink from about it, in a pass of its own: the two above do it as they carry.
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
