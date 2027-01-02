// pixel-place.js — where a pixel of the picture is on the surface, in every chart, as text for a card: for a print that is worked out pixel by
// pixel on a canvas of its own (pixel-print.js), the Ripples (waves-gl.js) and the Waves (fields-gl.js). And the shutter's blur over such a picture.
//
// The chart maps here are the fluid's, written out again: the fluid's engine is not asked for anything (it does not
// run under these prints), and its shaders can change without their pictures changing, but for the step over a wall of
// the hyperbolic ground, which is the same text in both and is taken from fluid-shaders-common.js (overWallXYGLSL).
// The search for that wall and the screen's map (it reads these shaders' uniforms, and at the rim lets fromDisc measure
// the point again) are not the fluid's text, so they stay written out here (sw-33). (The block had a limit of its own,
// 48 walls, until Fri 25 Dec 2026: of the 66 of six handles the far ones were left out, and a sixth of the rim was
// read from the wrong place.)
//
//   PIXEL_UNIFORMS     what every such shader is told of the picture
//   PLACE.H, .E, .S    of one geometry: `told`, its uniforms and functions, and `at`, the first lines of main(), after which there are
//                        pos    the pixel, css px, y down          cov    how much of it the picture covers
//                        soft   how its colour comes up behind a rim, 0 to 1
//                        upp    (H, S) the surface's measure of one pixel there; E: `scale`, px of the page to one of the plane's own measure, and
//                               `wallpaperUpp`, the measure of a pixel on Riemann's sphere, 0 elsewhere
//                        q      (H) the point of the hyperboloid, in the piece's frame and not yet folded home
//                        xm     (E) the point of the plane, in the piece's coordinates; `far` and `globe`, the light toward a pole and a limb
//                        pScreen (S) the point of the sphere as the picture has it: uPicToDom brings it to the piece; `globe`
//   BLUR_H, _E, _S     the shutter's: a picture and the step since the one before

import { PEIRCE_GLSL, SHEET_GLSL, SHEET_FROM_GLSL } from './sphere-chart.js';
import { BALL_GLSL, BALL_PIXEL_GLSL, BALL_MOVED_GLSL, BALL_BACK_GLSL } from './ball-near.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL, DEEP_H_PROJECT_GLSL } from './hyp-deep-zoom.js';
import { RADIAL_GLSL } from './radial-chart.js';
import { RING_STEP_GLSL, STRIP_TOLD_GLSL } from './fluid-ring-round.js';
import { GLSL_HEAD, SHUTTER_LIGHT_GLSL, GLOBE_SHADE_GLSL } from './gl-utils.js';
import { worstWallGLSL, overWallXYGLSL } from './fluid-shaders-common.js';
import { MAX_FLUID_WALLS as MAX_WALLS } from './domain-capacity.js';

export const PIXEL_UNIFORMS = `uniform float uDark;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
`;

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

export const PLACE = {
  H: {
    told: `layout(std140) uniform WallBlock {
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
`,
    at: `  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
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
`,
  },
  E: {
    told: `uniform float uScaleE;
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
` + BALL_GLSL + BALL_PIXEL_GLSL,
    at: `  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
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
`,
  },
  S: {
    told: `uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform mat3 uPicToDom;
` + PEIRCE_GLSL + SHEET_GLSL,
    at: `  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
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
`,
  },
};

const BLUR_HEAD = `${GLSL_HEAD}uniform sampler2D uShutTex;
uniform int uTaps;       // in how many moments this pass looks back, and of each: how much of the step it goes back over, and of the step before that; how much larger a zoom has made the picture since; and what it weighs (momentsOf, pixel-shutter.js)
uniform vec4 uTap[16];
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uGrown;    // the logarithm of what a zoom made the picture larger by over the step
uniform vec2 uPivot;     // and the point of the screen that it left where it was
out vec4 o;
${SHUTTER_LIGHT_GLSL}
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
// it, and dark again in the one after it stopped, on every chart but the globe.) The first pass of a fast picture looks back
// past the step, over the step before that, and weighs its moments (pixel-shutter.js). What is each chart's own, as GLSL text
// that is put in where it stands:
//   uniforms  its declarations, and the GLSL they call (after BLUR_HEAD)
//   setup     in main(), before the taps: where the pixel is on the surface, how far it went from there in the step, and how far in the one before
//   at        in the loop: where it stands at the moment m, after so much of the one and so much of the other
//   place     in the loop: its place on the screen then (posAt), and whether that is on the picture (ok)
//   straight  { where, step, before }, of a chart on which a pixel's way is a straight line on the screen: where that is so, and how far it goes there in the step, and in the one before. Such a chart has a loop of its own, for the others' branches
//             in the one that they share were a quarter of a pass (on an M4, seven moments of the iPad's picture: 2.2 ms, and 1.6 without; Fri 1 Jan 2027)
const blurShader = ({ uniforms, setup, at, place, straight = null }) => `${BLUR_HEAD}
${uniforms}
// (what the picture shows at posAt at the moment m: as light, as much as that weighs, and how much there is in all)
void look(vec2 posAt, vec4 m, float ok, vec3 baseCol, inout vec3 accLin, inout float wSum) {
  posAt = mix(uPivot, posAt, m.z);
  float v;
  vec4 s = ok > 0.5 ? sampleShutAt(posAt, v) : vec4(0.0);
  if (ok > 0.5 && v > 0.5 && s.a > 0.02) { accLin += m.w * lightIn(s.a < 0.996 ? (s.rgb / s.a) : s.rgb); wSum += m.w; }
  // (what a zoom brought in past the rim: the pixel's own water stands for it. Left out, it left the bright line of the rim alone in the mean)
  else if (uGrown != 0.0 && ok > 0.5 && v > 0.5) { accLin += m.w * lightIn(baseCol); wSum += m.w; }
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec4 base = texture(uShutTex, vec2(pos.x / uSize.x, 1.0 - pos.y / uSize.y));
  if (base.a <= 0.002) discard;
  vec3 baseCol = base.rgb / max(1e-4, base.a);
  int taps = clamp(uTaps, 2, 16);
${setup}
  vec3 accLin = vec3(0.0);
  float wSum = 0.0;
${straight ? `  if (${straight.where}) {
    vec2 step_ = ${straight.step}, before_ = ${straight.before};
    for (int j = 0; j < 16; j++) { if (j >= taps) break; vec4 m = uTap[j]; look(pos + m.x * step_ + m.y * before_, m, 1.0, baseCol, accLin, wSum); }
  } else ` : '  '}for (int j = 0; j < 16; j++) {
    if (j >= taps) break;
    vec4 m = uTap[j];
${at}
    vec2 posAt;
    float ok = 1.0;
${place}
    look(posAt, m, ok, baseCol, accLin, wSum);
  }
  vec3 acc = wSum > 0.0 ? lightOut(accLin / wSum) : baseCol;
  o = vec4(acc * base.a, base.a);
}`;

export const BLUR_H = blurShader({
  uniforms: `uniform int uChart;
uniform vec4 uUhp;
uniform mat3 uPrevFromNow, uOldFromNow;
${HYP_SCREEN_TO_Q_GLSL}${DEEP_H_PROJECT_GLSL}`,
  setup: `  vec3 qPic = screenToQPic(pos), qPrev = uPrevFromNow * qPic;
  vec2 went = qPrev.xy - qPic.xy, before = (uOldFromNow * qPic).xy - qPrev.xy;`,
  at: `    vec2 qAt = qPic.xy + m.x * went + m.y * before;
    vec3 qt = vec3(qAt, sqrt(1.0 + dot(qAt, qAt)));`,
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
uniform vec4 uPrevVi0, uPrevVi1, uOldVi0, uOldVi1;
uniform vec3 uBallTurnWas;    // the ball's turn in the step before, as uBallTurn
${BALL_GLSL}${BALL_MOVED_GLSL}${BALL_BACK_GLSL}
vec2 planeWas(vec2 w) { return vec2(uPrevVi0.x * w.x + uPrevVi0.y * w.y + uPrevVi0.z, uPrevVi1.x * w.x + uPrevVi1.y * w.y + uPrevVi1.z); }
vec2 planeOld(vec2 w) { return vec2(uOldVi0.x * w.x + uOldVi0.y * w.y + uOldVi0.z, uOldVi1.x * w.x + uOldVi1.y * w.y + uOldVi1.z); }`,
  setup: `  vec2 wp = vec2(0.0);
  vec3 pScreen = vec3(0.0, 0.0, 1.0), eBall = vec3(0.0), ePrev = eBall;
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
    ePrev = ballMoved(eBall, pScreen, 1.0);
  } else if (uEuclidChart == 3) {
    vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float r = max(2.0, length(d));
    wp = vec2(uEuclidParam.x * atan(d.x, d.y), uEuclidParam.x * log(r / uEuclidParam.y));
  }
  vec2 wpPrev = planeWas(wp), went = wpPrev - wp, before = planeOld(wp) - wpPrev;`,
  straight: { where: 'uEuclidChart == 0', step: 'vec2(went.x, -went.y) * uScaleE', before: 'vec2(before.x, -before.y) * uScaleE' },
  at: `    vec2 wpAt = wp + m.x * went + m.y * before;`,
  place: `    if (uEuclidChart == 1) {
      vec2 wN = wpAt / max(1e-3, uEuclidParam.x);
      vec2 u = wN * inversesqrt(1.0 + dot(wN, wN));
      posAt = uCenter + vec2(u.x, -u.y) * uRpx;
    } else if (uEuclidChart == 2) {
      // (the ball's turn goes by the moment, as the pan does, and back along it. Until Thu 24 Dec 2026 every moment had the
      // whole turn, and the wrong way: a picture two steps ahead of the ball and sharp, which fell back as the hand let go)
      vec3 to = m.y > 0.0 ? ballTurned(ePrev, ballUnit(ePrev, ballUp(ePrev)), uBallTurnWas, m.y) : ballMoved(eBall, pScreen, m.x);
      // (and after the ball the plane, where Play turns that about a point: uPrevVi0 and uPrevVi1 have it for a place that is told from the anchor's)
      if (uPrevVi0 != vec4(1.0, 0.0, 0.0, 0.0) || uPrevVi1 != vec4(0.0, 1.0, 0.0, 0.0)) { float px; vec2 q = ballPlane(to, px), was = planeWas(q); to = ballFrom(q + m.x * (was - q) + m.y * (planeOld(q) - was)); }
      if (ballUp(to) <= 0.0) ok = 0.0;
      posAt = uBall0.xy + vec2(to.x, -to.y);
    } else if (uEuclidChart == 3) {
      float r = uEuclidParam.y * exp(wpAt.y / max(1e-3, uEuclidParam.x));
      float th = wpAt.x / max(1e-3, uEuclidParam.x);
      posAt = uCenter + vec2(r * sin(th), -r * cos(th));
    }`,
});

export const BLUR_S = blurShader({
  uniforms: `uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan, uSlid, uSlidWas;     // where the sheet lies, how far it slid in the step, and how far in the one before
uniform mat3 uPrevFromNow, uOldFromNow;
` + PEIRCE_GLSL + SHEET_GLSL + SHEET_FROM_GLSL,
  setup: `  vec3 pScreen;
  vec2 baseZ = vec2(0.0), onZ = vec2(0.0);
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
    onZ = baseZ - uPeircePan;
    pScreen = uSphereChart >= 5 ? sheetToS2(uSphereChart, onZ) : peirceToS2(onZ);
  }
  vec3 pPrev = normalize(uPrevFromNow * pScreen), went = pPrev - pScreen, before = uOldFromNow * pScreen - pPrev;`,
  at: `    vec3 ps = normalize(pScreen + m.x * went + m.y * before);`,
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
      // (of the places at which a sheet shows a point of the ball the one nearest to where it was the moment before. Until Thu 31 Dec 2026 it was reckoned by how the sheet lies at the pixel. About a knot, where the four sides of a square meet, that
      // has no digits: a seventh of the picture stood sharp there as Play turned the ball)
      vec3 gone = ps - pScreen;
      if (dot(gone, gone) > 1e-12) onZ = sheetNear(uSphereChart, sheetFrom(uSphereChart, ps), onZ);
      vec2 zAt = onZ + uPeircePan + m.x * uSlid + m.y * uSlidWas;
      posAt = uCenter + vec2(zAt.x, -zAt.y) * uSphereScale;
    }`,
});
