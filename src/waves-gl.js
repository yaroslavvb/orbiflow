// waves-gl.js — draws the Ripples print (waves.js): every pixel on its own, in WebGL2.
//
// A pixel is a point of the picture. The shader finds that point of the surface as the fluid's display does (the
// chart's own map from the screen, then the fold onto the fluid's ground: fluid-shaders-display.js; a flat surface
// is brought into its lattice's cell, a sphere is left as it is), and adds up the rings that pass there, each from a
// copy of a pebble that waves.js lists for this moment (packWaves). Nothing is kept from frame to frame, and there
// is no grid: a ring is as fine at any zoom, in any chart.
//
// The chart maps here are the fluid's, written out again: the fluid's engine is not asked for anything (it does not
// run under this print), and its shaders can change without this picture changing, but for the step over a wall of
// the hyperbolic ground, which is the same text in both and is taken from fluid-shaders-common.js (overWallXYGLSL).
// The search for that wall and the screen's map (it reads this shader's uniforms, and at the rim lets fromDisc measure
// the point again) are not the fluid's text, so they stay written out here (sw-33). (The block had a limit of its own,
// 48 walls, until Fri 25 Dec 2026: of the 66 of six handles the far ones were left out, and a sixth of the rim was
// read from the wrong place.) tools/check.mjs compares what is drawn with waves.js's own sum at points the page itself
// places (window.orbiflow.waves().at).
//
// The canvas is this file's own, put in beside the fluid's, under the page's marks.
//
//   createWavesGL(overlayCanvas) -> { canvas, isActive(), setVisible(on), render(args), redraw(), stats() }
//   render({ W, H, dpr, dark, set, t, domain, picToDom, view, tier })   view: disc.js's paintView()

import { PEIRCE_GLSL, SHEET_GLSL, sheetStep } from './sphere-chart.js';
import { riemannTurnPx, isInverted, seenScale } from './euclid-chart.js';
import { planeStood } from './riemann-sheet.js';
import { ballOf, poseAt, setBall, turnFrom, turnPx, BALL_GLSL, BALL_PIXEL_GLSL, BALL_MOVED_GLSL, BALL_BACK_GLSL } from './ball-near.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL, DEEP_H_PROJECT_GLSL, bindDeepUniforms, deepStepPx } from './hyp-deep-zoom.js';
import { RADIAL_GLSL, bindRadialUniform } from './radial-chart.js';
import { isStripGeom } from './strip-chart.js';
import { isRingGeom } from './ring-chart.js';
import { RING_STEP_GLSL, STRIP_TOLD_GLSL, bindRingStep, pieceRound } from './fluid-ring-round.js';
import { WAVE_ROOM, WAVE_TUNE, packWaves } from './waves.js';
import { JET_INKS } from './jets.js';
import { inv3, mul3, toColMajor3, turnAngle } from './gl-math.js';
import {
  GLSL_HEAD, QUAD_VS, SRGB_GLSL, SHUTTER_LIGHT_GLSL, GLOBE_SHADE_GLSL, tapNoiseGlsl, compileProgramWithUniforms, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, bindUbo,
  createGlBuffer, createColorTex, attachTex2D, sizeCanvas, isLinked,
} from './gl-utils.js';
import { createGpuFenceTracker, fenceMetrics } from './gpu-monitor.js';
import { coarsePointer, nowMs } from './browser.js';
import { worstWallGLSL, overWallXYGLSL } from './fluid-shaders-common.js';
import { MAX_FLUID_WALLS as MAX_WALLS } from './domain-capacity.js';
import { shaderCompile } from './shader-compile.js';
import { noteUse, openContext } from './rooms.js';
import { drawFirst, nameOfTexts } from './first-draw.js';
import { theLinks } from './card-programs.js';
import { UHP_ID, BAND_ID, PLANE_ID, PROJ_ID, RIEMANN_ID, RING_ID, GLOBE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';

const INKS = JET_INKS.length;
const VS = QUAD_VS;

const HEAD = `${GLSL_HEAD}layout(std140) uniform SrcBlock {
  vec4 uSrcA[${WAVE_ROOM}];
  vec4 uSrcB[${WAVE_ROOM}];
};
layout(std140) uniform SrcFrameBlock {
  vec4 uSrcC[${WAVE_ROOM}];
  vec4 uSrcD[${WAVE_ROOM}];
};
uniform int uCount;
uniform vec4 uRing;        // (from one crest to the next, half a crest's width, how many crests, each one's part of the one before)
uniform vec3 uInk[${INKS}];
uniform float uDark;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform vec4 uLook;        // (max crest half-width in px; wake part; gain; spiral on/off)
out vec4 o;
`;

// The ripples at the point x of the ground. `upp`: the surface's measure of one pixel of the screen there.
// Each drop carries a transported orthonormal tangent frame (uSrcC.xyz, uSrcD.xyz), spiral arm count uSrcC.w,
// and on-mirror flag uSrcD.w so spinning-stick spiral ripples strictly preserve every orbifold symmetry.
const ringsOf = (measure, dist, c1Expr, c2Expr, circExpr) => `
vec4 rings(vec3 x, float upp) {
  const float TAU = 6.28318530718;
  float gap = uRing.x;
  float want = min(uRing.y, uLook.x * upp);
  float w = min(max(want, 0.8 * upp), 0.5 * gap);
  float thin = min(1.0, want / w);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${WAVE_ROOM}; i++) {
    if (i >= uCount) break;
    vec4 A = uSrcA[i];
    vec4 B = uSrcB[i];
    float h = ${measure};
    if (h < B.x || h > B.y) continue;
    float d = ${dist};
    float back = A.w - d;
    vec4 C = uSrcC[i];
    vec4 D = uSrcD[i];
    float arms = C.w;
    float crest = 0.0;
    if (arms > 0.5 && uLook.w > 0.5) {
      float c1 = ${c1Expr};
      float c2 = ${c2Expr};
      float theta = (c1 * c1 + c2 * c2 > 1e-18) ? atan(c2, c1) : 0.0;
      float circ = max(${circExpr}, 0.25 * gap);
      float kSlope = (arms * gap) / (TAU * circ);
      float slope = sqrt(1.0 + kSlope * kSlope);
      float ws = min(max(want * slope, 0.55 * upp), 0.48 * gap);
      float thins = min(1.0, (want * slope) / ws);
      float front = smoothstep(-0.45 * gap, 0.0, back);
      float tail = 1.0 - smoothstep((uRing.z - 1.0) * gap, (uRing.z - 0.35) * gap, back);
      float decay = pow(uRing.w, clamp(back / gap, 0.0, uRing.z));
      float coreR = clamp(0.10 * arms, 0.32, 0.72) * gap;
      float core = smoothstep(0.0, coreR, d);
      float env = front * tail * decay * core * thins;
      if (env > 1e-5) {
        float ang = (arms * theta) / TAU;
        float p1 = fract(back / gap - ang + 0.5) - 0.5;
        float e1 = (p1 * gap) / ws;
        float b1 = max(0.0, 1.0 - e1 * e1);
        float cr1 = b1 * b1;
        if (D.w > 0.5) {
          float p2 = fract(back / gap + ang + 0.5) - 0.5;
          float e2 = (p2 * gap) / ws;
          float b2 = max(0.0, 1.0 - e2 * e2);
          float cr2 = b2 * b2;
          float s1 = 0.85 * cr1;
          float s2 = 0.85 * cr2;
          crest = env * (s1 + s2 - s1 * s2);
        } else {
          crest = env * cr1;
        }
      }
    } else {
      float k = clamp(floor(back / gap + 0.5), 0.0, uRing.z - 1.0);
      float e = (back - k * gap) / w;
      float bump = max(0.0, 1.0 - e * e);
      float born = smoothstep(0.0, 1.0, (A.w - k * gap) / (0.6 * gap));
      crest = bump * bump * pow(uRing.w, k) * born * thin;
    }
    float a = B.z * (crest + uLook.y * smoothstep(-w, w, back));
    acc += vec4(uInk[int(B.w + 0.5)] * a, a);
  }
  return acc;
}
// The water: the page's own ground, the rings in their inks, and a glint on the side of a crest that faces the light.
vec4 water(vec4 acc, float cov, float soft, float globe) {
  vec3 ground = (uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973)) * globe;
  float amt = clamp(uLook.z * acc.a, 0.0, 1.0);
  float relief = min(1.5, acc.a);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 col = ground;
  if (acc.a > 1e-4) {
    vec3 ink = clamp(acc.rgb / acc.a, 0.0, 1.0);
    vec3 nrm = normalize(vec3(-dx * 9.0, dy * 9.0, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float spec = s8 * s8 * s2;
    if (uDark > 0.5) {
      col = mix(ground, ink * (1.0 + 0.22 * smoothstep(0.25, 0.9, amt)), amt);
      col += vec3(0.20, 0.24, 0.26) * spec * amt;
    } else {
      col = mix(ground, pow(ink, vec3(1.18)) * 0.90, amt);
      col += vec3(0.10) * spec * amt;
    }
    col = clamp(col, 0.0, 1.0);
  }
  col = mix(ground, col, soft);
  return vec4(col * cov, cov);
}`;

// A chart whose picture is a disc: how much of the pixel is inside, and how its colour comes up behind the rim.
const LIMB_ENDS_GLSL = `    cov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (cov <= 0.002) discard;
    soft = smoothstep(0.0, 2.0, -distRim * uDpr);
`, LIMB_GLSL = `    float distRim = length(pos - uCenter) - uRpx;
${LIMB_ENDS_GLSL}`;
// Its place there as uv and r2, one on the rim or past it brought inside.
const INSIDE_GLSL = `    vec2 uv = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(uv, uv);
    if (r2 >= 1.0) { uv *= inversesqrt(r2) * 0.9999; r2 = dot(uv, uv); }
`;

const HYP_SCREEN_TO_Q_GLSL = RADIAL_GLSL + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + `vec3 fromDisc(vec2 z) {
  float r2 = dot(z, z);
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}
vec3 screenToQPic(vec2 pos) {
  if (uDeepAxis.z > 0.5) return deepScreenToQPic(pos, uSize);
  if (uChart == 1) {
    vec2 uhp = vec2((pos.x - uCenter.x) / uUhp.y, max(0.002, (uUhp.x - pos.y) / uUhp.y));
    float r2 = dot(uhp, uhp);
    float rx = uhp.x / uhp.y;
    float ry = (r2 - 1.0) / (2.0 * uhp.y);
    float pz = (r2 + 1.0) / (2.0 * uhp.y);
    return vec3(uUhp.z * rx + uUhp.w * ry, -uUhp.w * rx + uUhp.z * ry, pz);
  }
  if (uChart == 4) {
    // (the band, chart.js: x along its middle line, y = atan(sinh d) across)
    vec2 b = (uSize.y > uSize.x ? vec2(uCenter.y - pos.y, uCenter.x - pos.x) : vec2(pos.x - uCenter.x, uCenter.y - pos.y)) / uUhp.y;
    b.y = clamp(b.y, -1.5688, 1.5688);
    return vec3(sinh(b.x), sin(b.y), cosh(b.x)) / cos(b.y);
  }
  if (uChart == 2) {
    vec2 k = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(k, k);
    if (r2 >= 0.9995) {
      k *= inversesqrt(r2) * sqrt(0.9995);
      r2 = 0.9995;
    }
    float pz = inversesqrt(max(1e-4, 1.0 - r2));
    return vec3(k * pz, pz);
  }
  vec2 z = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
  if (uChart == 5) return radialToQ(z);
  float r2 = dot(z, z);
  if (r2 >= 0.9995) z *= inversesqrt(r2) * sqrt(0.9995);
  return fromDisc(z);
}`;

export const FS_H = HEAD + `
layout(std140) uniform WallBlock {
  vec4 uWallW[${MAX_WALLS}];
  vec4 uWallInv0[${MAX_WALLS}];
  vec4 uWallInv1[${MAX_WALLS}];
  vec4 uWallInv2[${MAX_WALLS}];
};
uniform int uChart;
uniform vec4 uUhp;
uniform mat3 uPicToDom;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
${HYP_SCREEN_TO_Q_GLSL}${RING_STEP_GLSL}${STRIP_TOLD_GLSL}
${worstWallGLSL('worstWall', 'uWallCount', MAX_WALLS)}${overWallXYGLSL('overWall')}
` + ringsOf(
    '0.5 * (dot(x.xy - A.xy, x.xy - A.xy) - (dot(x.xy - A.xy, x.xy + A.xy) / (x.z + A.z)) * (dot(x.xy - A.xy, x.xy + A.xy) / (x.z + A.z)))',
    '2.0 * asinh(sqrt(max(0.0, 0.5 * h)))',
    'x.x * C.x + x.y * C.y - x.z * C.z',
    'x.x * D.x + x.y * D.y - x.z * D.z',
    'sinh(d)',
  ) + SRGB_GLSL + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float bandOff = abs(uSize.y > uSize.x ? (pos.x - uCenter.x) : (pos.y - uCenter.y));
  float distRim = uDeepAxis.z > 0.5 ? deepDistRimAt(pos, uSize) : (uChart == 1 ? (pos.y - uUhp.x) : uChart == 4 ? (bandOff - 1.57079632679 * uUhp.y) : roundBeyond(length(pos - uCenter), uRpx));
  float cov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (cov <= 0.002) discard;
  // (a radial view's rim is a circle too, but no light of far rings runs along it: the view ends there, or goes on far out. The geodesic strip, which goes with them, has none, and a tube's ring has the one of its hole too)
  bool isDiscRim = uChart == 0 || uChart == 2;
  bool isRound = isDiscRim || uChart == 5;
  float soft = isRound ? 1.0 : smoothstep(0.0, 2.0, -distRim * uDpr);
  // (the plane's measure of one pixel here: each chart's own)
  float upp;
  if (uDeepAxis.z > 0.5) {
    float px = deepPxPerUnitAt(pos, uSize);
    // (in Klein's chart by the way of the radius, as below: that is the shorter of its two scales there, and by the longer one every crest was thin past 16 times)
    if (abs(uDeepAxis.z - 3.0) < 0.5) px = max(0.5, px * px * uDeepRim.y);
    upp = 1.0 / (px * uDpr);
  } else if (uChart == 1) {
    upp = 1.0 / (max(0.5, uUhp.x - pos.y) * uDpr);
  } else if (uChart == 4) {
    upp = 1.0 / (max(0.5, uUhp.y * cos(min(1.5707, bandOff / uUhp.y))) * uDpr);
  } else if (uChart == 5) {
    // (the shorter of its two scales too; a tube's ring has one)
    float far = length(pos - uCenter) / uRpx, least;
    if (isRing()) { float r = clamp(far, uRadial.w, 1.0); least = uRadial.z * r * cos(1.57079633 + uRadial.y * log(r)); }
    else if (isStrip()) least = uRadial.z / cosh(uRadial.y * (uRadial.w > 0.5 ? pos.x - uCenter.x : pos.y - uCenter.y) / uRpx);
    else { float r = min(far, 0.9995), rho = radialRho(r), along = radialDr(rho); least = min(along, r > 1e-4 ? r / sinh(rho) : along); }
    upp = 1.0 / (max(1e-5, least) * uRpx * uDpr);
  } else {
    vec2 z = (pos - uCenter) / uRpx;
    float left = max(5e-4, 1.0 - dot(z, z));
    upp = (uChart == 2 ? 1.0 : 2.0) / (uRpx * left * uDpr);
  }
  // (a pixel of the ring from as many repeats nearer as it has digits for: fluid-ring-round.js)
  vec2 k = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
  vec3 q = uPicToDom * (uRingStep.x > 0.0 ? ringNearer(k, ringSteps(k)) : uChart == 5 && isStrip() ? stripTold(k, uRingOwn) : screenToQPic(pos));
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  for (int step = 0; step < 96; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = worstWall(q);
    if (best < 0) break;
    q = overWall(q, best);
  }
  vec4 outCol = water(rings(q, upp), cov, soft, 1.0);
  if (isRound && (upp * uRing.x > 0.25 || (isDiscRim && distRim > -3.2))) {
    float rIn = min(0.85, 0.65 * sqrt(max(0.0, uInradiusCosh * uInradiusCosh - 1.0)));
    float meanUpp = max(upp, 0.5 * uRing.x);
    vec3 infLin = vec3(0.0);
    vec3 inkAccLin = vec3(0.0);
    float infA = 0.0;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 2.39996323;
      float rad = rIn * sqrt((float(i) + 0.5) * 0.125);
      vec3 qs = vec3(rad * cos(ang), rad * sin(ang), sqrt(1.0 + rad * rad));
      vec4 rS = rings(qs, meanUpp);
      vec4 wS = water(rS, 1.0, 1.0, 1.0);
      infLin += srgbToLin(wS.rgb);
      float aS = clamp(uLook.z * rS.a, 0.0, 1.0);
      infA += aS;
      if (rS.a > 1e-4) inkAccLin += aS * srgbToLin(clamp(rS.rgb / rS.a, 0.0, 1.0));
    }
    infLin *= 0.125;
    infA *= 0.125;
    inkAccLin *= 0.125;
    vec3 colLin = srgbToLin(clamp(outCol.rgb / max(1e-4, cov), 0.0, 1.0));
    float mergeW = smoothstep(0.25, 1.0, upp * uRing.x);
    colLin = mix(colLin, infLin, mergeW);
    float hasInf = smoothstep(0.004, 0.06, infA);
    if (isDiscRim && hasInf > 0.0 && distRim > -3.0) {
      vec3 pureInkLin = clamp(inkAccLin / max(1e-4, infA), 0.0, 1.0);
      vec3 rimLin = uDark > 0.5
        ? clamp(infLin * 1.45 + 0.18 * pureInkLin + 0.012, 0.0, 1.0)
        : mix(infLin, pureInkLin, 0.55);
      float rimBand = smoothstep(-2.6, -0.5, distRim);
      colLin = mix(colLin, rimLin, 0.88 * rimBand * hasInf);
    }
    outCol = vec4(linToSrgb(clamp(colLin, 0.0, 1.0)) * cov, cov);
  }
  o = outCol;
}`;

export const FS_E = HEAD + `
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uFrieze;
uniform float uStripHalf;
uniform float uRosette;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
` + BALL_GLSL + BALL_PIXEL_GLSL + SRGB_GLSL + ringsOf(
    'dot(x.xy - A.xy, x.xy - A.xy)',
    'sqrt(h)',
    'dot(x.xy - A.xy, C.xy)',
    'dot(x.xy - A.xy, D.xy)',
    'd',
  ) + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float cov = 1.0;
  float soft = 1.0;
  float globe = 1.0;
  float far = 1.0;
  float wallpaperUpp = 0.0;
  float scale = max(1.0, uScaleE);          // (pixels of the page to one of the plane's own measure, here)
  vec2 wp = vec2(0.0);
  if (uEuclidChart == 0) {
    wp = vec2((pos.x - uCenter.x) / uScaleE, -(pos.y - uCenter.y) / uScaleE);
  } else if (uEuclidChart == 1) {
${LIMB_GLSL}    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (r2 > 0.9994) {
      u *= inversesqrt(r2) * sqrt(0.9994);
      r2 = 0.9994;
    }
    float left = max(6e-4, 1.0 - r2);
    wp = uEuclidParam.x * u * inversesqrt(left);
    scale = (uRpx / max(1e-3, uEuclidParam.x)) * left;
    if (left < 0.03) far = smoothstep(0.002, 0.030, left);
  } else if (uEuclidChart == 2) {
    float room, up, px;
    vec3 e = ballAt(ballD(pos), room, up), pScreen = ballUnit(e, up);
    float distRim = ballRim(room);
${LIMB_ENDS_GLSL}    globe = ${GLOBE_SHADE_GLSL};
    wp = ballPlane(e, px);
    scale = px * (0.82 + 0.18 * pScreen.z);
    if (uFrieze == 0 && uRosette <= 0.0) wallpaperUpp = ballPixel(up, px);
  } else if (uEuclidChart == 3) {
    vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float r = length(d);
    if (r < 2.0) discard;
    cov *= smoothstep(1.5, 3.0, r);
    wp = vec2(uEuclidParam.x * atan(d.x, d.y), uEuclidParam.x * log(r / uEuclidParam.y));
    scale = r / max(1e-3, uEuclidParam.x);
  }
  vec2 xm = vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
  if (uFrieze != 0) {
    // (a frieze's band has two edges: the picture of it ends there, as the fluid's does)
    float stripDist = abs(xm.y) - uStripHalf;
    float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, scale));
    cov *= smoothstep(pxFade, -0.5 * pxFade, stripDist);
    if (uEuclidChart != 2 && cov <= 0.002) discard;
    soft = min(soft, smoothstep(0.0, 2.0 * pxFade, -stripDist));
  }
  vec2 uv = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y + (uFrieze != 0 ? 0.5 : 0.0));
  if (uRosette <= 0.0) {
    uv.x = fract(uv.x);
    if (uFrieze == 0) uv.y = fract(uv.y);
  }
  vec3 x = vec3(uv.x * uE1 + uv.y * uE2, 1.0);
  float upp = wallpaperUpp > 0.0 ? wallpaperUpp : 1.0 / max(1e-4, scale * uDpr);
  vec4 ink = rings(x, upp);
  o = water(ink * far, cov, soft, globe);
  // The procedural print has no mip chain. Only when one pixel spans a
  // substantial part of the lattice, estimate its mean over a period.
  // Fixed strata avoid scintillation as the pole crosses a pixel.
  // (The mean is one of light, as at the rim of the hyperbolic disc above:
  // the mean of the strata's inks is a darker water. And eight places of
  // a cell with many pebbles are far from its mean, so the sixteen pixels
  // of a square have 128 of them between them, eight each, neighbors far
  // from each other: every such square has the same mean. Set off by a noise,
  // as they were until Sun 27 Dec 2026, they had its own stripes, over all of
  // the picture where infinity is zoomed into.)
  if (wallpaperUpp > 0.0) {
    float cells = upp * sqrt(abs(uInv.x * uInv.w - uInv.y * uInv.z));
    if (cells > 0.25) {
      ivec2 q = ivec2(gl_FragCoord.xy) & 3;
      int r = (((q.x ^ q.y) & 1) << 3) | ((q.y & 1) << 2) | (((q.x ^ q.y) >> 1) << 1) | (q.y >> 1);
      vec2 off = vec2(float(r), float((r * 51) & 127)) / 128.0;
      vec3 mean = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        vec2 site = fract((vec2(float(i), float((i * 3) & 7)) + 0.5) / 8.0 + off);
        mean += srgbToLin(water(rings(vec3(site.x * uE1 + site.y * uE2, 1.0), upp), 1.0, soft, globe).rgb);
      }
      vec3 here = srgbToLin(clamp(o.rgb / max(1e-4, cov), 0.0, 1.0));
      o = vec4(linToSrgb(mix(here, mean / 8.0, smoothstep(0.25, 1.0, cells))) * cov, cov);
    }
  }
}`;

const FS_S = HEAD + `
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform mat3 uPicToDom;
` + PEIRCE_GLSL + SHEET_GLSL + ringsOf(
    '0.5 * dot(x - A.xyz, x - A.xyz)',
    '2.0 * asin(min(1.0, sqrt(max(0.0, 0.5 * h))))',
    'dot(x, C.xyz)',
    'dot(x, D.xyz)',
    'sin(min(3.14159265, d))',
  ) + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float cov = 1.0;
  float soft = 1.0;
  float globe = 1.0;
  float upp = 1.0;
  vec3 pScreen;
  if (uSphereChart == 0 || uSphereChart == 3 || uSphereChart == 4) {
${LIMB_GLSL}    vec2 uv = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(uv, uv);
    if (r2 >= 1.0) {
      uv *= inversesqrt(r2) * 0.9999;
      r2 = dot(uv, uv);
    }
    if (uSphereChart == 0) {
      pScreen = vec3(uv, sqrt(max(0.0, 1.0 - r2)));
      globe = ${GLOBE_SHADE_GLSL};
      // (a globe is seen edge on at its limb: a pixel there is a long way round)
      upp = 1.0 / (uRpx * uDpr * max(0.04, pScreen.z));
    } else if (uSphereChart == 3) {
      pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
      upp = 2.0 / (uRpx * uDpr * (1.0 + r2));
    } else {
      float s = sqrt(max(0.0, 1.0 - r2));
      pScreen = vec3(2.0 * s * uv, 1.0 - 2.0 * r2);
      upp = 2.0 / (uRpx * uDpr * max(0.08, s));
    }
  } else if (uSphereChart == 1) {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
    upp = 2.0 / (uSphereScale * uDpr * (1.0 + r2));
  } else if (uSphereChart >= 5) {
    // (Lee's triangle and Mercator's strip: sphere-sheet.js)
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = sheetToS2(uSphereChart, baseZ - uPeircePan);
    upp = sheetReach(uSphereChart, pScreen) / (uSphereScale * uDpr);
  } else {
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = peirceToS2(baseZ - uPeircePan);
    float prod = max(1e-4, (pScreen.y * pScreen.y + pScreen.z * pScreen.z) * (pScreen.x * pScreen.x + pScreen.z * pScreen.z));
    upp = 1.41421356 * pow(prod, 0.25) / (uSphereScale * uDpr);
  }
  vec3 x = normalize(uPicToDom * pScreen);
  o = water(rings(x, upp), cov, soft, globe);
}`;

const BLUR_HEAD = `${GLSL_HEAD}uniform sampler2D uShutTex;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform float uJitter;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uGrown;   // the logarithm of what a zoom made the picture larger by over the step
uniform vec2 uPivot;    // and the point of the screen that it left where it was
out vec4 o;
${SHUTTER_LIGHT_GLSL}
float tapPhase() {
  if (uJitter <= 0.5) return 0.5;
  return ${tapNoiseGlsl('uTurn')};
}
vec4 sampleShutAt(vec2 posAt, out float valid) {
  vec2 uv = vec2(posAt.x / uSize.x, 1.0 - posAt.y / uSize.y);
  valid = step(0.001, uv.x) * step(uv.x, 0.999) * step(0.001, uv.y) * step(uv.y, 0.999);
  if (valid <= 0.0) return vec4(0.0);
  return texture(uShutTex, uv);
}
`;

// The shutter's blur, one shader for the three geometries: at a pixel of the picture it looks back along the frame's
// step, takes the source picture at `taps` moments of it, and averages them as light. (There and back by the pair that
// the Clocks' shutter has, gl-utils.js. A plain power out of the cubic took dark water of 9 of 255 to 16 in two passes:
// until Wed 23 Dec 2026 the whole ground of the Ripples grew lighter in the one picture in which a hand began to move
// it, and dark again in the one after it stopped, on every chart but the globe.) What is each chart's own, as GLSL text
// that is put in where it stands:
//   uniforms  its declarations, and the GLSL they call (after BLUR_HEAD)
//   setup     in main(), before the taps: where the pixel is on the surface, and where that stood a step before
//   at        in the loop: where it stands at the moment tau
//   place     in the loop: its place on the screen then (posAt), and whether that is on the picture (ok)
const blurShader = ({ uniforms, setup, at, place }) => `${BLUR_HEAD}
${uniforms}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec4 base = texture(uShutTex, vec2(pos.x / uSize.x, 1.0 - pos.y / uSize.y));
  if (base.a <= 0.002) discard;
  vec3 baseCol = base.rgb / max(1e-4, base.a);
  int taps = clamp(uTaps, 2, 16);
${setup}
  float ph = tapPhase();
  vec3 accLin = vec3(0.0);
  float wSum = 0.0;
  for (int j = 0; j < 16; j++) {
    if (j >= taps) break;
    // (the slide or the turn beside a zoom goes with it: besideZoom, exposure.js)
    float u = uOpen * (float(j) + ph) / float(taps), tau = uGrown != 0.0 ? (1.0 - exp(-uGrown * u)) / (exp(uGrown) - 1.0) : u;
${at}
    vec2 posAt;
    float ok = 1.0;
${place}
    posAt = mix(uPivot, posAt, exp(uGrown * u));
    float v;
    vec4 s = ok > 0.5 ? sampleShutAt(posAt, v) : vec4(0.0);
    if (ok > 0.5 && v > 0.5 && s.a > 0.02) { accLin += lightIn(s.a < 0.996 ? (s.rgb / s.a) : s.rgb); wSum += 1.0; }
    // (what a zoom brought in past the rim: the pixel's own water stands for it. Left out, it left the bright line of the rim alone in the mean)
    else if (uGrown != 0.0 && ok > 0.5 && v > 0.5) { accLin += lightIn(baseCol); wSum += 1.0; }
  }
  vec3 acc = wSum > 0.0 ? lightOut(accLin / wSum) : baseCol;
  o = vec4(acc * base.a, base.a);
}`;

export const BLUR_H = blurShader({
  uniforms: `uniform int uChart;
uniform vec4 uUhp;
uniform mat3 uPrevFromNow;
${HYP_SCREEN_TO_Q_GLSL}${DEEP_H_PROJECT_GLSL}`,
  setup: `  vec3 qPic = screenToQPic(pos);
  vec3 qPrev = uPrevFromNow * qPic;
  qPrev.z = sqrt(1.0 + dot(qPrev.xy, qPrev.xy));`,
  at: `    vec3 qt = mix(qPic, qPrev, tau);
    qt.z = sqrt(1.0 + dot(qt.xy, qt.xy));`,
  place: `    if (uDeepAxis.z > 0.5) {
      // (past 16 times by the camera that the picture has there)
      float k;
      posAt = deepProject(qt, uSize, k);
      if (deepDistRimAt(posAt, uSize) > 0.0) ok = 0.0;
    } else if (uChart == 1) {
      float rx = uUhp.z * qt.x - uUhp.w * qt.y;
      float ry = uUhp.w * qt.x + uUhp.z * qt.y;
      float uy = 1.0 / max(1e-4, qt.z - ry);
      float ux = rx * uy;
      if (uy <= 0.002) ok = 0.0;
      posAt = vec2(uCenter.x + ux * uUhp.y, uUhp.x - uy * uUhp.y);
    } else if (uChart == 4) {
      vec2 b = vec2(asinh(qt.x * inversesqrt(1.0 + qt.y * qt.y)), atan(qt.y)) * uUhp.y;
      posAt = uCenter + (uSize.y > uSize.x ? vec2(-b.y, -b.x) : vec2(b.x, -b.y));
    } else if (uChart == 2) {
      vec2 k = qt.xy / max(1.0, qt.z);
      if (dot(k, k) >= 0.999) ok = 0.0;
      posAt = uCenter + vec2(k.x, -k.y) * uRpx;
    } else {
      vec2 z = uChart == 5 ? radialFromQ(qt) : qt.xy / max(1.0, 1.0 + qt.z);
      if (dot(z, z) >= 0.999) ok = 0.0;
      posAt = uCenter + vec2(z.x, -z.y) * uRpx;
    }`,
});

export const BLUR_E = blurShader({
  uniforms: `uniform int uEuclidChart;
uniform float uScaleE;
uniform vec4 uEuclidParam;
uniform vec4 uPrevVi0;
uniform vec4 uPrevVi1;
${BALL_GLSL}${BALL_MOVED_GLSL}${BALL_BACK_GLSL}`,
  setup: `  vec2 wp = vec2(0.0);
  vec3 pScreen = vec3(0.0, 0.0, 1.0), eBall = vec3(0.0);
  if (uEuclidChart == 0) {
    wp = vec2((pos.x - uCenter.x) / uScaleE, -(pos.y - uCenter.y) / uScaleE);
  } else if (uEuclidChart == 1) {
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (r2 > 0.9994) { u *= inversesqrt(r2) * sqrt(0.9994); r2 = 0.9994; }
    wp = uEuclidParam.x * u * inversesqrt(max(6e-4, 1.0 - r2));
  } else if (uEuclidChart == 2) {
    float room, up;
    eBall = ballAt(ballD(pos), room, up);
    pScreen = ballUnit(eBall, up);
  } else if (uEuclidChart == 3) {
    vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float r = max(2.0, length(d));
    wp = vec2(uEuclidParam.x * atan(d.x, d.y), uEuclidParam.x * log(r / uEuclidParam.y));
  }
  vec2 wpPrev = vec2(uPrevVi0.x * wp.x + uPrevVi0.y * wp.y + uPrevVi0.z, uPrevVi1.x * wp.x + uPrevVi1.y * wp.y + uPrevVi1.z);`,
  at: `    vec2 wpAt = mix(wp, wpPrev, tau);`,
  place: `    if (uEuclidChart == 0) {
      posAt = uCenter + vec2(wpAt.x, -wpAt.y) * uScaleE;
    } else if (uEuclidChart == 1) {
      vec2 wN = wpAt / max(1e-3, uEuclidParam.x);
      vec2 u = wN * inversesqrt(1.0 + dot(wN, wN));
      posAt = uCenter + vec2(u.x, -u.y) * uRpx;
    } else if (uEuclidChart == 2) {
      // (the ball's turn goes by the moment, as the pan does, and back along it. Until Thu 24 Dec 2026 every moment had the
      // whole turn, and the wrong way: a picture two steps ahead of the ball and sharp, which fell back as the hand let go)
      vec3 to = ballMoved(eBall, pScreen, tau);
      // (and after the ball the plane, where Play turns that about a point: uPrevVi0 and uPrevVi1 have it for a place that is told from the anchor's)
      if (uPrevVi0 != vec4(1.0, 0.0, 0.0, 0.0)) { float px; vec2 w = ballPlane(to, px); to = ballFrom(mix(w, vec2(dot(uPrevVi0.xy, w) + uPrevVi0.z, dot(uPrevVi1.xy, w) + uPrevVi1.z), tau)); }
      if (ballUp(to) <= 0.0) ok = 0.0;
      posAt = uBall0.xy + vec2(to.x, -to.y);
    } else if (uEuclidChart == 3) {
      float r = uEuclidParam.y * exp(wpAt.y / max(1e-3, uEuclidParam.x));
      float th = wpAt.x / max(1e-3, uEuclidParam.x);
      posAt = uCenter + vec2(r * sin(th), -r * cos(th));
    }`,
});

const BLUR_S = blurShader({
  uniforms: `uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform vec2 uPrevPeircePan;
uniform mat3 uPrevFromNow;
` + PEIRCE_GLSL + SHEET_GLSL + `
vec3 sheetAt(vec2 Z) { return uSphereChart >= 5 ? sheetToS2(uSphereChart, Z) : peirceToS2(Z); }
`,
  setup: `  vec3 pScreen;
  vec2 baseZ = vec2(0.0);
  if (uSphereChart == 0) {
${INSIDE_GLSL}    pScreen = vec3(uv, sqrt(max(0.0, 1.0 - r2)));
  } else if (uSphereChart == 1) {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  } else if (uSphereChart == 3) {
${INSIDE_GLSL}    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  } else if (uSphereChart == 4) {
${INSIDE_GLSL}    pScreen = vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uv, 1.0 - 2.0 * r2);
  } else {
    baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = sheetAt(baseZ - uPeircePan);
  }
  vec3 pPrev = normalize(uPrevFromNow * pScreen);`,
  at: `    vec3 ps = normalize(mix(pScreen, pPrev, tau));`,
  place: `    if (uSphereChart == 0) {
      if (ps.z <= 0.01) ok = 0.0;
      posAt = uCenter + vec2(ps.x, -ps.y) * uRpx;
    } else if (uSphereChart == 1) {
      float denom = 1.0 + ps.z;
      if (denom <= 0.01) ok = 0.0;
      vec2 uv = ps.xy / max(0.01, denom);
      posAt = uCenter + vec2(uv.x, -uv.y) * uSphereScale;
    } else if (uSphereChart == 3) {
      vec3 pa = ps.z < 0.0 ? -ps : ps;
      vec2 uv = pa.xy / max(1e-4, 1.0 + pa.z);
      posAt = uCenter + vec2(uv.x, -uv.y) * uRpx;
    } else if (uSphereChart == 4) {
      if (ps.z <= -0.995) ok = 0.0;
      float den = sqrt(max(1e-4, 2.0 * (1.0 + ps.z)));
      vec2 uv = ps.xy / den;
      posAt = uCenter + vec2(uv.x, -uv.y) * uRpx;
    } else {
      // Invert small 1-frame rotation + peircePan shift near baseZ
      float eps = 0.002;
      vec3 dpx = sheetAt(baseZ - uPeircePan + vec2(eps, 0.0)) - pScreen;
      vec3 dpy = sheetAt(baseZ - uPeircePan + vec2(0.0, eps)) - pScreen;
      vec3 dp = ps - pScreen;
      float a00 = dot(dpx, dpx), a01 = dot(dpx, dpy), a11 = dot(dpy, dpy);
      float det = a00 * a11 - a01 * a01;
      vec2 dz = vec2(0.0);
      if (det > 1e-12) {
        float b0 = dot(dpx, dp), b1 = dot(dpy, dp);
        dz = vec2((a11 * b0 - a01 * b1) / det, (a00 * b1 - a01 * b0) / det) * eps;
      }
      vec2 panAt = mix(uPeircePan, uPrevPeircePan, tau);
      vec2 zAt = (baseZ - uPeircePan) + dz + panAt;
      posAt = uCenter + vec2(zAt.x, -zAt.y) * uSphereScale;
    }`,
});

// h = 1 - dot(source, point). A source at depth z reaches a dot of
// sqrt(1-z²) at the horizon, and ±1 only on its own (or opposite) side.
// Allow for the last bits of the packed positions at a pole.
export function behindGlobe(z, lo, hi) {
  const rim = Math.sqrt(Math.max(0, 1 - z * z)) + 0.001;
  return z < 0 ? hi < 1 - rim : lo > 1 + rim;
}

// One exposure sample per 2/3 of a source pixel suffices on a short
// orthographic turn. Keep long and non-uniform projections in two passes.
export function shortGlobeTaps(step) {
  return step > 0 && step <= 6 ? Math.max(4, Math.ceil(1.5 * step)) : 0;
}

/** How many moments the first of two passes lays along a step of so many px. */
const tentTaps = (travel, slow) => (slow ? (travel <= 24 ? 5 : travel <= 54 ? 7 : 9) : travel <= 12 ? 5 : travel <= 28 ? 7 : travel <= 52 ? 9 : travel <= 84 ? 11 : 13);

const SOURCES = { H: FS_H, E: FS_E, S: FS_S };
const BLUR_SOURCES = { H: BLUR_H, E: BLUR_E, S: BLUR_S };
/** The ball's record, where the flat chart Ge is Riemann's sphere; or null. */
const nearIn = (Ge) => (Ge && Ge.chartId === RIEMANN_ID ? ballOf(Ge) : null);
/** The plane's step from the pose B to the pose V (six numbers each), V^-1 B, as it takes on a place that is told from (x, y): the ball's anchor (ball-near.js, w0), or the plane's own middle. */
function stepBetween(V, B, [x, y]) {
  const d = V[0] * V[4] - V[1] * V[3] || 1, back = (u, v) => [(V[4] * u - V[1] * v) / d, (V[0] * v - V[3] * u) / d], a = back(B[0], B[3]), b = back(B[1], B[4]), t = back(B[2] - V[2], B[5] - V[5]);
  return [a[0], b[0], t[0] + (a[0] - 1) * x + b[0] * y, a[1], b[1], t[1] + a[1] * x + (b[1] - 1) * y];
}

/** How many pixels a frame may have (a phone's picture is drawn smaller than a desk's, as the fluid's is). */
function areaMost() {
  return coarsePointer() ? 2.2e6 : 4.2e6;
}

/**
 * The Ripples' own renderer. `overlayCanvas`: the page's canvas of marks; this one's canvas is put in under it.
 * Without a document (the tests) everything is there and nothing draws.
 */
export function createWavesGL(overlayCanvas, opts = {}) {
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;
  const log = {
    frames: 0, count: 0, w: 0, h: 0, kind: '', chart: '', ms: 0, ppt: 1, scale: 1, failed: '',
    shutTaps: 0, shutN1: 0, shutN2: 0, blurActive: false, blurTaps: 0, blurPasses: 0, blurJitter: false,
    fboPasses: 0, compiles: 0, totalCompiles: 0, fboAllocs: 0, totalFboAllocs: 0,
  };
  const emptyStats = () => ({ ...log, ready: false, active: false });
  const emptyBlur = () => ({ blurActive: false, blurTaps: 0, effectiveTaps: 0, blurPasses: 0, blurJitter: false });
  if (typeof document === 'undefined' || !overlayCanvas) {
    return { canvas: null, isReady: () => false, isProgramReady: () => false, isActive: () => false, setVisible: () => {}, prewarm: () => false, render: () => false, redraw: () => false, blurInfo: emptyBlur, stats: emptyStats };
  }
  function newCanvas() {
    const canvas = document.createElement('canvas');
    canvas.className = 'waves-gl';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('data-ss-comments', 'off');
    canvas.style.visibility = 'hidden';
    return canvas;
  }
  let canvas = newCanvas();
  if (overlayCanvas.parentElement) overlayCanvas.parentElement.insertBefore(canvas, overlayCanvas);

  let gl = null, tried = false, ready = false, lost = false, active = false;
  let vao = null, wallUbo = null, srcUbo = null, frameUbo = null, last = null, wallsOf = null, wallCount = 0, inradiusCosh = 1, maxFoldSteps = 96;
  let shutFbo = null, shutTmpFbo = null, shutTurn = 0, parallelExt = null, warmTimer = 0, frameCompiles = 0, frameFboAllocs = 0, inkDark = null;
  const progs = {}, blurProgs = {}, stagedBlur = {}, shutPool = [], shutTmpPool = [];
  const compilingMain = {}, compilingBlur = {};
  const A = new Float32Array(4 * WAVE_ROOM), B = new Float32Array(4 * WAVE_ROOM), src = new Float32Array(8 * WAVE_ROOM);
  const C = new Float32Array(4 * WAVE_ROOM), D = new Float32Array(4 * WAVE_ROOM), srcFrame = new Float32Array(8 * WAVE_ROOM);
  const wallBuf = new Float32Array(MAX_WALLS * 16), mat = new Float32Array(9), scratchA = new Float32Array(9), scratchB = new Float32Array(9), inkBuf = new Float32Array(3 * INKS), onePx = new Uint8Array(4);

  function cancelWarm() {
    if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; }
  }
  function cancelCompiles() {
    for (const map of [compilingMain, compilingBlur]) {
      for (const k of Object.keys(map)) {
        try { map[k].cancel(); } catch { /* ignore */ }
        delete map[k];
      }
    }
  }
  function bindRows({ prog }) { bindUbo(gl, prog, 'SrcBlock', 1); bindUbo(gl, prog, 'SrcFrameBlock', 2); }
  function keepProgram(kind, cache, p) {
    frameCompiles++; log.totalCompiles++;
    cache[kind] = p;
  }
  function tellUnbuilt(kind, err, isMain) {
    if (isMain) log.failed = `${kind}: ${String(err && err.message ? err.message : err).slice(0, 300)}`;
    if (typeof console === 'undefined') return;
    if (isMain) console.warn('The Ripples\' shader did not build:', log.failed);
    else console.warn('The Ripples blur shader did not build:', err);
  }
  function stageBlur(kind) {
    if (!gl || !BLUR_SOURCES[kind] || blurProgs[kind] !== undefined || stagedBlur[kind] || compilingBlur[kind]) return;
    try {
      stagedBlur[kind] = stageProgramSpec(gl, [VS, BLUR_SOURCES[kind], { label: 'waves-gl-blur' }]);
    } catch {
      stagedBlur[kind] = null;
    }
  }
  /**
   * The first draws with the programs of a ground (first-draw.js), each in a turn of its own. With the rings' that onto the canvas, as long
   * as none are there: their first picture waits for it, and for no more. With the blur's, which is made once they are up, both into a
   * picture of the screen's kind, as they draw while the pattern moves: the first move of a hand made these two in one picture, and the
   * blur's onto the canvas, some 280 ms on an iPad.
   */
  function firstDrawsOf(kind, made, isMain) {
    const first = (srcText, into, program) => ({
      key: nameOfTexts(VS, srcText) + (into ? 'shown' : 'canvas'), weight: VS.length + srcText.length,
      draw() {
        const p = program();
        if (!p || (!into && log.frames)) return false;
        [wallUbo, srcUbo, frameUbo].forEach((rows, i) => gl.bindBufferBase(gl.UNIFORM_BUFFER, i, rows));
        drawFirst(gl, vao, p, { into });
      },
    });
    if (isMain) { bindRows(made); return [first(SOURCES[kind], null, () => made)]; }
    const shown = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    return [first(SOURCES[kind], shown, () => progs[kind]), first(BLUR_SOURCES[kind], shown, () => made)];
  }
  function compileCached(kind, cache, srcText, isMain) {
    if (cache[kind] !== undefined) return cache[kind];
    if (asyncCompile) {
      const cmap = isMain ? compilingMain : compilingBlur;
      if (cmap[kind]) return null;
      let spec;
      if (!isMain && stagedBlur[kind]) {
        spec = { st: stagedBlur[kind] };
        delete stagedBlur[kind];
      } else {
        spec = [VS, srcText, { wall: isMain && kind === 'H', label: isMain ? 'waves-gl' : 'waves-gl-blur' }];
      }
      cmap[kind] = shaderCompile.compileBatchAsync(gl, [spec], {
        label: isMain ? 'Compiling ripples shader' : 'Compiling ripples motion shader',
        priority: isMain ? 2 : 0,
        patient: !isMain,
        isCancelled: () => lost || !gl || !ready,
        firstDraws: (i, made) => firstDrawsOf(kind, made, isMain),
        onDone([p]) {
          delete cmap[kind];
          if (lost || !gl || !ready) return;
          keepProgram(kind, cache, p);
          if (isMain && onShadersReady) onShadersReady();
        },
        onError(err) {
          delete cmap[kind];
          cache[kind] = null;
          tellUnbuilt(kind, err, isMain);
        },
        onCancel() {
          delete cmap[kind];
        },
      });
      return null;
    }
    const staged = isMain ? null : stagedBlur[kind];
    if (staged) delete stagedBlur[kind];
    cache[kind] = null;
    try {
      const p = staged ? finalizeStagedProgram(gl, staged) : compileProgramWithUniforms(gl, VS, srcText, { wall: isMain && kind === 'H', label: 'waves-gl' });
      if (isMain) bindRows(p);
      keepProgram(kind, cache, p);
    } catch (err) {
      if (staged) cleanupStagedPrograms(gl, [staged]);
      tellUnbuilt(kind, err, isMain);
    }
    return cache[kind];
  }
  const programFor = (kind) => compileCached(kind, progs, SOURCES[kind], true);
  const blurProgramFor = (kind) => compileCached(kind, blurProgs, BLUR_SOURCES[kind], false);

  function allocShutTarget(pool, w, h) {
    const hit = pool.findIndex((t) => t.w === w && t.h === h);
    if (hit >= 0) {
      const [found] = pool.splice(hit, 1);
      pool.push(found);
      return found;
    }
    if (pool.length >= 4) {
      const old = pool.shift();
      gl.deleteFramebuffer(old.fbo);
      gl.deleteTexture(old.tex);
    }
    const tex = createColorTex(gl, w, h);
    const fbo = gl.createFramebuffer();
    attachTex2D(gl, fbo, tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    frameFboAllocs++; log.totalFboAllocs++;
    const entry = { fbo, tex, w, h };
    pool.push(entry);
    return entry;
  }
  function ensureShutFbo(w, h) {
    shutFbo = allocShutTarget(shutPool, w, h);
    shutTmpFbo = allocShutTarget(shutTmpPool, w, h);
    return shutFbo;
  }
  function prewarm(kind = null, wPx = 0, hPx = 0) {
    if (!ready || lost) return false;
    const k = kind || (last && last.domain && last.domain.kind) || null;
    if (k && SOURCES[k]) {
      programFor(k);
      blurProgramFor(k);
    }
    if (wPx >= 2 && hPx >= 2) ensureShutFbo(wPx, hPx);
    return true;
  }
  function scheduleWarm(kind, wPx, hPx) {
    if (warmTimer || (blurProgs[kind] !== undefined && shutFbo && shutFbo.w === wPx && shutFbo.h === hPx)) return;
    if (parallelExt) stageBlur(kind);
    warmTimer = setTimeout(() => {
      warmTimer = 0;
      if (!active || !ready || lost) return;
      if (stagedBlur[kind] && parallelExt && typeof gl.getProgramParameter === 'function') {
        const st = stagedBlur[kind];
        if (parallelExt.COMPLETION_STATUS_KHR && !isLinked(gl, st)) {
          warmTimer = setTimeout(() => { warmTimer = 0; if (active && ready && !lost) prewarm(kind, wPx, hPx); }, 16);
          return;
        }
      }
      prewarm(kind, wPx, hPx);
    }, 16);
  }
  function init() {
    if (tried) return ready;
    tried = true;
    gl = openContext(canvas, 'ripples', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, {
      isUsed: () => active, letGo,
      lost() { cancelWarm(); cancelCompiles(); lost = true; ready = false; if (fence) fence.onContextLost(); },
      back() { forget(); if (active && init() && last) api.render(last); },
    });
    if (!gl) { log.failed = 'no WebGL2'; return false; }
    parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
    vao = gl.createVertexArray();
    wallUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
    srcUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, src.byteLength, gl.DYNAMIC_DRAW);
    frameUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, srcFrame.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    wallsOf = null;
    inkDark = null;
    if (fence) fence.reinit(gl);
    else fence = createGpuFenceTracker(gl);
    ready = true;
    return true;
  }
  let fence = null, gpuFrameSeq = 0;
  /** Nothing is held of what was made on the context. */
  function forget() {
    cancelWarm(); cancelCompiles();
    lost = false; tried = false; ready = false; vao = null; wallUbo = null; srcUbo = null; frameUbo = null; wallsOf = null; shutFbo = null; shutTmpFbo = null;
    shutPool.length = 0; shutTmpPool.length = 0;
    for (const map of [progs, blurProgs, stagedBlur]) for (const k of Object.keys(map)) delete map[k];
  }
  /** The context is let go of, and the canvas with it (rooms.js): another has its place in the pane, and the Ripples open their own on that one when they are put on again. */
  function letGo() { forget(); const old = canvas; canvas = newCanvas(); old.replaceWith(canvas); gl = last = null; log.frames = 0; }

  /** A hyperbolic ground's walls, as the shader folds across them (the fluid's own layout: fluid-shaders-sim.js). */
  function packWalls(domain) {
    if (wallsOf === domain) return;
    wallsOf = domain;
    const walls = (domain && domain.walls) || [];
    wallCount = Math.min(MAX_WALLS, walls.length);
    let least = Infinity;
    wallBuf.fill(0);
    for (let i = 0; i < wallCount; i++) {
      const w = walls[i].w, g = walls[i].gInv, o = 4 * i;
      if (w[2] < least) least = w[2];
      wallBuf[o] = w[0]; wallBuf[o + 1] = w[1]; wallBuf[o + 2] = w[2]; wallBuf[o + 3] = walls[i].flip ? -1 : 1;
      for (let c = 0; c < 3; c++) {
        const at = MAX_WALLS * 4 * (c + 1) + o;
        wallBuf[at] = g[c]; wallBuf[at + 1] = g[3 + c]; wallBuf[at + 2] = g[6 + c]; wallBuf[at + 3] = 0;
      }
    }
    // (within the circle that touches the nearest wall, a point is on the ground and is not folded at all)
    inradiusCosh = wallCount > 0 && least < Infinity ? Math.max(1, Math.sqrt(0.5 * (least + 1)) * (1 - 1e-4)) : 1;
    const inrad = inradiusCosh > 1.002 ? Math.acosh(inradiusCosh) : 0;
    const rDom = domain && domain.rMaxP > 0 && domain.rMaxP < 0.99 ? 2 * Math.atanh(domain.rMaxP) : 2.5;
    maxFoldSteps = (!domain || domain.hasIdeal || domain.hasFunnel || !(inrad > 0.08))
      ? 96
      : Math.max(24, Math.min(96, Math.ceil(((15.0 + rDom) / inrad) * 1.25) + 8));
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }
  const colMajor = (M) => toColMajor3(M, mat);
  function setEuclidUniforms(u, view, Ge) {
    // Each projection needs the parameters from its chart geometry.
    const id = Ge?.chartId ?? PLANE_ID;
    gl.uniform2f(u.uCenter, Ge ? Ge.cx : view.cx, Ge ? Ge.cy : view.cy);
    gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : view.Rpx);
    gl.uniform1f(u.uScaleE, view.scaleE);
    gl.uniform1i(u.uEuclidChart, id);
    if (id === PROJ_ID) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
    else if (id === RING_ID) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
    else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
    const near = nearIn(Ge);
    if (near) setBall(gl, u, near);
  }

  /**
   * This moment's rings in the card's two blocks. -> how many there are.
   * On a globe (`globeView`: its view; null in any other chart) only the front hemisphere enters the source texture.
   * Even a shutter sample near the rim reads that same texture. Cull an annulus only when its entire padded support
   * lies on the far side.
   */
  function uploadRings(packed, globeView) {
    let count = 0;
    for (let i = 0; i < packed; i++) {
      const j = 4 * i;
      if (globeView) {
        const z = globeView[6] * A[j] + globeView[7] * A[j + 1] + globeView[8] * A[j + 2];
        if (behindGlobe(z, B[j], B[j + 1])) continue;
      }
      const o = 4 * count++;
      src[o] = A[j]; src[o + 1] = A[j + 1]; src[o + 2] = A[j + 2]; src[o + 3] = A[j + 3];
      const b = 4 * WAVE_ROOM + o;
      src[b] = B[j]; src[b + 1] = B[j + 1]; src[b + 2] = B[j + 2]; src[b + 3] = B[j + 3];
      srcFrame[o] = C[j]; srcFrame[o + 1] = C[j + 1]; srcFrame[o + 2] = C[j + 2]; srcFrame[o + 3] = C[j + 3];
      srcFrame[b] = D[j]; srcFrame[b + 1] = D[j + 1]; srcFrame[b + 2] = D[j + 2]; srcFrame[b + 3] = D[j + 3];
    }
    if (count > 0) {
      const n4 = 4 * count, halfOff = 4 * WAVE_ROOM;
      gl.bindBuffer(gl.UNIFORM_BUFFER, srcUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, src.subarray(0, n4));
      gl.bufferSubData(gl.UNIFORM_BUFFER, halfOff * 4, src.subarray(halfOff, halfOff + n4));
      gl.bindBuffer(gl.UNIFORM_BUFFER, frameUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, srcFrame.subarray(0, n4));
      gl.bufferSubData(gl.UNIFORM_BUFFER, halfOff * 4, srcFrame.subarray(halfOff, halfOff + n4));
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    }
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, srcUbo);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 2, frameUbo);
    return count;
  }
  /** The rings' measures, their inks, and how strong and how fine they are drawn. */
  function setLook(u, set, dark, drawDpr) {
    gl.uniform4f(u.uRing, set.gap, set.width, Math.max(1, Math.round(WAVE_TUNE.crests)), WAVE_TUNE.fall);
    // (on a dark ground the brighter of an ink's two tones, on a light one the deeper)
    if (inkDark !== dark) {
      inkDark = dark;
      for (let i = 0; i < INKS; i++) { const c = dark ? JET_INKS[i].b : JET_INKS[i].a; inkBuf[3 * i] = c[0]; inkBuf[3 * i + 1] = c[1]; inkBuf[3 * i + 2] = c[2]; }
    }
    gl.uniform3fv(u.uInk, inkBuf);
    gl.uniform1f(u.uDark, dark ? 1 : 0);
    gl.uniform4f(u.uLook, Math.max(0.5, Number(WAVE_TUNE.px) || 3.2) * drawDpr, Math.max(0, Number(WAVE_TUNE.wake) || 0), Number.isFinite(WAVE_TUNE.gain) ? WAVE_TUNE.gain : 1, WAVE_TUNE.spiral > 0.5 ? 1 : 0);
    gl.uniform1f(u.uDpr, drawDpr);
  }
  function setHypUniforms(u, G) {
    gl.uniform2f(u.uCenter, G.cx, G.cy);
    gl.uniform1f(u.uRpx, G.deep ? 1 : G.Rpx);
    gl.uniform1i(u.uChart, G.chartId);
    gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
    bindRadialUniform(gl, u, G);
  }
  function setSphereUniforms(u, Gs) {
    gl.uniform2f(u.uCenter, Gs.cx, Gs.cy);
    gl.uniform1f(u.uRpx, Gs.Rpx);
    gl.uniform1i(u.uSphereChart, Gs.chartId);
    gl.uniform1f(u.uSphereScale, Gs.S);
    gl.uniform2f(u.uPeircePan, Gs.ox, Gs.oy);
  }
  /** Where a pixel is on the surface: the chart, and the ground. */
  function setGround(u, domain, picToDom, view) {
    if (domain.kind === 'H') {
      packWalls(domain);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
      setHypUniforms(u, view.geom);
      bindDeepUniforms(gl, u, view.geom);
      gl.uniformMatrix3fv(u.uPicToDom, false, colMajor(picToDom.M));
      bindRingStep(gl, u, pieceRound(domain, picToDom.M, view.geom));
      gl.uniform1i(u.uWallCount, wallCount);
      gl.uniform1i(u.uMaxFoldSteps, maxFoldSteps);
      gl.uniform1f(u.uInradiusCosh, inradiusCosh);
    } else if (domain.kind === 'E') {
      const near = nearIn(view.euclidGeom), Vi = near ? poseAt(picToDom.Vi, near.w0, domain.rosette || domain.frieze ? null : domain) : picToDom.Vi;
      setEuclidUniforms(u, view, view.euclidGeom);
      gl.uniform4f(u.uVi0, Vi[0], Vi[1], Vi[2], 0);
      gl.uniform4f(u.uVi1, Vi[3], Vi[4], Vi[5], 0);
      gl.uniform4f(u.uInv, domain.inv[0], domain.inv[1], domain.inv[2], domain.inv[3]);
      gl.uniform2f(u.uE1, domain.e1[0], domain.e1[1]);
      gl.uniform2f(u.uE2, domain.e2[0], domain.e2[1]);
      gl.uniform1i(u.uFrieze, domain.frieze ? 1 : 0);
      gl.uniform1f(u.uStripHalf, domain.stripHalf || 0);
      gl.uniform1f(u.uRosette, domain.rosette ? 1 : 0);
    } else {
      setSphereUniforms(u, view.sphereGeom);
      // (the picture's view takes the sphere to the screen; its transpose brings a point of the screen back)
      mat.set(picToDom.view);
      gl.uniformMatrix3fv(u.uPicToDom, false, mat);
    }
  }
  /** The picture's step since the frame before (`bef`), told to the blur's program. -> how far it goes on the screen, CSS px. */
  function setStep(bu, args, bef) {
    // (a zoom of the same step is one of the screen, about the chart's middle or the point under the hand: fluid-shutter.js, zoomTravelPx)
    // (past 16 times that is told from the pane's middle)
    const { view } = args, G = view.geom || view.euclidGeom || view.sphereGeom || {}, cx = G.deep ? 0.5 * args.W : G.cx ?? view.cx ?? 0.5 * args.W, cy = G.deep ? 0.5 * args.H : G.chartId === UHP_ID && args.domain.kind === 'H' ? G.y0 - G.S : G.cy ?? view.cy ?? 0.5 * args.H;
    // (none under a tenth of a pixel in the farthest corner: the last pictures of a pinch that runs out zoom by a hundred-millionth, and the card's exp(x) - 1 is 0 there, by which the moments divide)
    const grown = Math.abs(bef.zoomLogDelta) > 1e-4 ? bef.zoomLogDelta : 0;
    gl.uniform1f(bu.uGrown, grown);
    // (with no zoom any place does. A chart that is zoomed into has its middle so far off that a card may lose the picture's own digits beside it: mix(x, y, 1.0) is x + (y - x) to some)
    gl.uniform2f(bu.uPivot, grown ? cx - (bef.zoomOffsetX || 0) : 0, grown ? cy - (bef.zoomOffsetY || 0) : 0);
    return setSurfaceStep(bu, args, bef) + (bef.zoomPx || 0);
  }
  function setSurfaceStep(bu, { W, H, domain, picToDom, view }, bef) {
    if (domain.kind === 'H') {
      const G = view.geom;
      setHypUniforms(bu, G);
      bindDeepUniforms(gl, bu, G);
      // The shutter looks back: at a place it wants what stood there on the way from the frame before, and that
      // is now farther on, where the step carried it. So the map given is the step itself (before -> now), and the
      // taps walk from the place along it. (Until Sat 12 Dec 2026 the map was its inverse and the taps took what
      // was still to come: the smear lay ahead of the picture by a frame, tools/perf/motion-naturalness.mjs.)
      const P = bef.M || picToDom.M, Q = picToDom.M;
      mul3(inv3(Q, scratchA), P, scratchB);
      gl.uniformMatrix3fv(bu.uPrevFromNow, false, colMajor(scratchB));
      if (G.deep) return deepStepPx(G.deep, W, H, scratchB).far;
      const d0 = Math.acosh(Math.max(1, scratchB[8]));
      const dRot = Math.abs(Math.atan2(scratchB[3] - scratchB[1], scratchB[0] + scratchB[4]));
      // (on a tube's ring a step along the waist turns the picture, and the rim goes the farthest)
      return (d0 + dRot) * (isRingGeom(G) ? G.rn * G.Rpx : G.chartId === UHP_ID || G.chartId === BAND_ID || isStripGeom(G) ? G.S : G.Rpx);
    }
    if (domain.kind === 'E') {
      const Ge = view.euclidGeom, near = nearIn(Ge), Vi = picToDom.Vi, Vb = bef.Vi || Vi;
      setEuclidUniforms(bu, view, Ge);
      // (the step itself, before -> now, as on the hyperbolic plane above. Where the plane stood it is told as that to the last digit: on Riemann's sphere the shader asks no more of it then)
      const [a, b, x, c, d, y] = planeStood(Vi, Vb) ? [1, 0, 0, 0, 1, 0] : stepBetween(Vi, Vb, near ? near.w0 : [0, 0]);
      gl.uniform4f(bu.uPrevVi0, a, b, x, 0);
      gl.uniform4f(bu.uPrevVi1, c, d, y, 0);
      // (and of Riemann's sphere, as of the sphere below)
      const rvPrev = near && (bef.riemannView || Ge.riemannView);
      if (near) gl.uniform3f(bu.uBallTurn, ...turnPx(turnFrom(rvPrev, Ge.riemannView), 1, Ge.Rpx));
      const scE = isInverted(Ge) ? seenScale(Ge) : (Ge && Ge.chartId === RIEMANN_ID && Ge.Rpx && Ge.stereoR) ? (2 * Ge.Rpx / Ge.stereoR) : view.scaleE;
      const dPan = Math.hypot(Vi[2] - Vb[2], Vi[5] - Vb[5]) * scE;
      const dRot = Math.abs(Math.atan2(Vi[3], Vi[0]) - Math.atan2(Vb[3], Vb[0])) * 0.4 * Math.hypot(W, H);
      return Math.max(dPan + dRot, near ? riemannTurnPx(Ge, rvPrev, W, H) : 0);
    }
    const Gs = view.sphereGeom, V = picToDom.view, Vb = bef.view || V;
    setSphereUniforms(bu, Gs);
    // (the step itself here too: the sheet's slide carried on by as much again, and the turn before -> now. The slide
    // is brought back by whole periods, and the frame in which that happened is told from it by the nearest one)
    const slid = sheetStep(Gs.chartId, bef.peircePan || [Gs.ox, Gs.oy], [Gs.ox, Gs.oy]);
    gl.uniform2f(bu.uPrevPeircePan, Gs.ox + slid[0], Gs.oy + slid[1]);
    // mat = Vb * V^T so GLSL mat * pScreen computes V * Vb^T * pScreen: where what stood at pScreen a frame ago stands now
    mul3(Vb, toColMajor3(V, scratchA), mat);
    gl.uniformMatrix3fv(bu.uPrevFromNow, false, mat);
    const panPx = Math.hypot(slid[0], slid[1]) * Gs.S;
    return Math.max(turnAngle(V, Vb) * (Gs.chartId === GLOBE_ID ? Gs.Rpx : (Gs.chartId === PROJDISC_ID || Gs.chartId === LAMBERT_ID ? 0.5 * Gs.Rpx : Gs.S)), panPx);
  }

  const api = {
    get canvas() { return canvas; },
    isReady: () => ready && !lost,
    isProgramReady: (kind) => Boolean(ready && !lost && progs[kind]),
    isActive: () => active && ready && !lost,
    setVisible(on) {
      active = !!on && init();
      canvas.style.visibility = active ? '' : 'hidden';
      if (!active) cancelWarm();
      else if (parallelExt && theLinks.isBeside()) {          // (in its line a card would have them before the rings' own)
        if (last && last.domain) stageBlur(last.domain.kind);
        else { stageBlur('H'); stageBlur('E'); stageBlur('S'); }
      }
      return active;
    },
    prewarm,
    /** One frame. -> whether it was drawn. */
    render(args) {
      if (!active || !ready || lost || !args || !args.set || !args.domain || !args.view) return false;
      noteUse(gl);
      const { W, H, dpr = 1, size = 1, dark = true, set, domain, picToDom, view } = args;
      if (!(W > 0) || !(H > 0) || !set.waves) return false;
      const K = domain.kind;
      // Validate geometry before resizing canvas or clearing targets so incomplete state never emits a blank frame.
      if (K === 'H') {
        if (!view.geom || !picToDom || !picToDom.M) return false;
      } else if (K === 'E') {
        if (!picToDom || !picToDom.Vi) return false;
      } else if (!view.sphereGeom || !picToDom || !picToDom.view) {
        return false;
      }
      frameCompiles = 0; frameFboAllocs = 0;
      const t0 = nowMs();
      const raw = W * H * dpr * dpr, most = areaMost();
      // Keep the canvas swapchain size fixed across governor tier changes so WebKit/Android never reallocates or clears it mid-drag; scale the blur FBO when slow.
      const tier = Number.isFinite(args.tier) ? args.tier : 0;
      // (and so where the page has made the picture softer for a card that is late, `size` of its width: plan-late.js, SOFTER. At rest the Ripples are one pass)
      const shutSlow = (tier >= 2 ? 0.72 : tier >= 1 ? 0.84 : 1) * size;
      const eff = dpr * (raw > most ? Math.sqrt(most / raw) : 1) * clampScale(WAVE_TUNE.scale);
      const wPx = Math.max(2, Math.round(W * eff)), hPx = Math.max(2, Math.round(H * eff));
      // (as long as nothing stands on it the canvas has its size before the program is begun, and not in the first picture: the page stood there until the card was through with what the others had begun)
      if (!log.frames) sizeCanvas(canvas, wPx, hPx);
      const p = programFor(K);
      if (!p) return false;
      last = args;
      sizeCanvas(canvas, wPx, hPx);
      const u = p.u;
      const shut = args.shut;
      const canShut = !!(shut && shut.open > 0 && shut.taps > 1 && shut.before);
      const useShut = !!(canShut && blurProgramFor(K));
      const bwPx = useShut ? Math.max(2, Math.round(wPx * shutSlow)) : wPx;
      const bhPx = useShut ? Math.max(2, Math.round(hPx * shutSlow)) : hPx;
      const fbo = useShut ? ensureShutFbo(bwPx, bhPx) : null;
      const drawW = fbo ? bwPx : wPx, drawH = fbo ? bhPx : hPx;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo ? fbo.fbo : null);
      gl.viewport(0, 0, drawW, drawH);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p.prog);

      // ---- this moment's rings
      const packed = packWaves(set, args.t === undefined ? null : args.t, A, B, C, D);
      const globeView = K === 'S' && view.sphereGeom.chartId === GLOBE_ID ? picToDom.view : null;
      const count = uploadRings(packed, globeView);
      gl.uniform1i(u.uCount, count);
      const drawDpr = drawW / W;
      setLook(u, set, dark, drawDpr);
      gl.uniform2f(u.uSize, W, H);
      gl.uniform2f(u.uInvPxScale, W / drawW, H / drawH);
      setGround(u, domain, picToDom, view);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      let shutTaps = 0, shutN1 = 0, shutN2 = 0, blurPasses = 0, blurJitter = false;
      if (fbo) {
        const bp = blurProgramFor(K);
        const bu = bp.u;
        shutTurn = (shutTurn + 1) % 1024;
        // The part of the step this frame is exposed over: the whole of it, and less only under a shutter set shorter
        // than a frame or where a late frame's exposure is cut (the loop's `exposed`; `open` alone does not say it).
        const tentT = Number.isFinite(shut.exposed) ? shut.exposed : (shut.open > 1.25 ? 0.5 * shut.open : shut.open);

        gl.useProgram(bp.prog);
        gl.uniform1i(bu.uShutTex, 0);
        gl.uniform1f(bu.uTurn, shutTurn);
        gl.uniform2f(bu.uSize, W, H);
        gl.uniform2f(bu.uInvPxScale, W / drawW, H / drawH);
        const travelPx = setStep(bu, args, shut.before) * tentT;

        const effTravel = Math.max(travelPx, (shut.taps || 0) * 2.0);
        const shortTaps = globeView ? shortGlobeTaps(travelPx * drawDpr) : 0;
        const useTwoPass = !shortTaps && !!shutTmpFbo;
        const n1 = useTwoPass ? tentTaps(effTravel, tier >= 2) : shortTaps || Math.max(2, Math.min(16, Math.ceil(effTravel / 2)));
        const n2 = useTwoPass ? n1 + 1 : 0;
        // One frame's way, evenly: the first pass lays n1 moments along the step, a pitch of step / n1 apart, and the
        // second fills one pitch with n2 more, so the n1 * n2 moments stand at equal distances and reach over the whole
        // step: the next frame's begin where this one's end, with no gap and none shown twice. (Two passes of the
        // whole step each made a tent over two steps, the older of them never travelled, whose moments bunch in the
        // middle and stand apart at the ends: copies. And a first pass of n1 / (n1 + 1) of the step, as this stood for
        // an hour on Sat 12 Dec 2026, left a pitch of every step unshown.)
        const open1 = tentT;
        const open2 = useTwoPass ? tentT / n1 : 0;

        const runBlurDraw = (srcTex, dstFbo, dstW, dstH, passOpen, passTaps, passJitter) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
          gl.viewport(0, 0, dstW, dstH);
          gl.uniform2f(bu.uInvPxScale, W / dstW, H / dstH);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, srcTex);
          gl.uniform1f(bu.uOpen, passOpen);
          gl.uniform1i(bu.uTaps, passTaps);
          if (bu.uJitter !== undefined && bu.uJitter !== null) gl.uniform1f(bu.uJitter, passJitter);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };

        if (useTwoPass) {
          runBlurDraw(fbo.tex, shutTmpFbo.fbo, bwPx, bhPx, open1, n1, 0);
          runBlurDraw(shutTmpFbo.tex, null, wPx, hPx, open2, n2, 0);
          shutTaps = n1 * n2; shutN1 = n1; shutN2 = n2; blurPasses = 2; blurJitter = false;
        } else {
          runBlurDraw(fbo.tex, null, wPx, hPx, open1, n1, shortTaps ? 0 : 1);
          shutTaps = n1; shutN1 = n1; shutN2 = 0; blurPasses = 1; blurJitter = !shortTaps;
        }
      } else {
        scheduleWarm(K, bwPx, bhPx);
      }
      gl.bindVertexArray(null);
      if (fence) { fence.poll(); fence.push(); }
      gpuFrameSeq += 1;
      // (for measuring: a pixel read back makes the frame's time the time the graphics card took over it)
      if (WAVE_TUNE.time) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePx);
      const fullW = Math.max(1, W * dpr);
      log.frames++; log.count = count; log.culled = packed - count; log.w = wPx; log.h = hPx; log.kind = K; log.chart = K === 'S' ? view.sphereGeom.chart : view.chart || '';
      log.scale = +(wPx / fullW).toFixed(3);
      log.ppt = +(fullW / Math.max(1, wPx)).toFixed(3);
      log.ms = nowMs() - t0;
      log.shutTaps = shutTaps; log.shutN1 = shutN1; log.shutN2 = shutN2;
      log.blurActive = shutTaps > 0; log.blurTaps = shutTaps; log.blurPasses = blurPasses; log.blurJitter = blurJitter;
      log.fboPasses = fbo ? (blurPasses + 1) : 1;
      log.compiles = frameCompiles; log.fboAllocs = frameFboAllocs;
      return true;
    },
    /** The last frame again (a snapshot reads the canvas in the turn it was drawn in). */
    redraw() { return last ? api.render(last) : false; },
    blurInfo: () => ({ blurActive: log.blurActive, blurTaps: log.blurTaps, effectiveTaps: log.blurTaps, blurPasses: log.blurPasses, blurJitter: log.blurJitter }),
    getGpuMetrics() {
      if (!ready || lost || !gl || !fence) return null;
      const m = fenceMetrics('waves-gl', fence, gpuFrameSeq);
      m.fboPasses = log.fboPasses || 0; m.drawCalls = log.frames > 0 ? Math.max(1, log.fboPasses || 1) : 0;
      m.totalCompiles = log.totalCompiles || 0; m.totalFboAllocs = log.totalFboAllocs || 0;
      m.compiles = log.compiles || 0; m.fboAllocs = log.fboAllocs || 0;
      m.shutTaps = log.shutTaps || 0;
      m.renderW = log.w || 0; m.renderH = log.h || 0;
      return m;
    },
    stats: () => ({ ...log, ready: ready && !lost, active: active && ready && !lost, room: WAVE_ROOM }),
  };
  return api;
}

function clampScale(x) { return Number.isFinite(x) && x > 0 ? Math.max(0.25, Math.min(1, x)) : 1; }
