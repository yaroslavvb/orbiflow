// fluid-hyp-zoom-shaders.js — The shaders of the hyperbolic zoom window (fluid-hyp-zoom-gl.js): its chart, a rectangle of Poincaré's
// disc, of the half-plane or of the band; the walls, read from a texture, over which a place comes home to the piece; and with these the
// pass that fills the window anew, the passes of its step (fluid-zoom-shaders.js builds them), its splats, its ink by tiles,
// and the picture of a film run backwards.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, clampVelGLSL, WINDOW_FILM_GLSL, COLOR_SYM_UNIFORMS_GLSL, COLOR_TURN_GLSL } from './fluid-shaders-common.js';
import { INK_BLOCK_GLSL, INK_TILE, INK_TILE_LIST_GLSL, INK_FS_HEAD, inkLoopGLSL } from './fluid-gl-ink.js';
import { ZOOM_SPLAT_INK_GLSL, STREAM_INK_UNIFORMS } from './stream-ink.js';
import { SHEETS_GLSL, SHEET_RANGE_GLSL } from './fluid-sheets.js';
import {
  ZOOM_NOISE_GLSL, buildZoomCurlDiffGLSL, buildZoomVelBoxGLSL, buildZoomCoreShaders, buildSampleCrispGLSL,
  buildZoomSplatPktLoopGLSL, buildDyeAnchorBlock, WIN_UNIFORMS_GLSL,
} from './fluid-zoom-shaders.js';

// The window's three charts (uWinMode: WIN_DISC, WIN_UHP, WIN_BAND, fluid-hyp-window.js) and the hyperboloid: a place and its two
// directions in Poincaré's disc, held to |z|² = 0.996, in the half-plane and on the band; the window's rectangle on them (uvToWin,
// fromWin, toWin); how long the chart's unit is there (lamWin; lamFree, with no floor but the last digits'); and a flow as another
// camera sees it (pullBackVelWin). The piece's own passes have HYP_MINKOWSKI_GLSL, with other bounds. zToDomUv: a place of the piece in its own pictures, on the `sheet` where those have any (fluid-sheets.js).
const HYP_COMMON_GLSL = SHEETS_GLSL + `
float clampDiscZ(inout vec2 z) {
  float r2 = dot(z, z);
  if (r2 >= 0.996) { z *= inversesqrt(r2) * sqrt(0.996); r2 = dot(z, z); }
  return r2;
}
vec3 fromDisc(vec2 z) {
  float k = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + dot(z, z)) * k);
}
vec2 toDisc(vec3 p) {
  float k = 1.0 / max(1.0, 1.0 + p.z);
  return p.xy * k;
}
vec3 fromUhp(vec2 u) {
  float v = max(1e-4, u.y);
  float iv = 1.0 / v;
  float u2v2 = u.x * u.x + v * v;
  return vec3(u.x * iv, 0.5 * (u2v2 - 1.0) * iv, 0.5 * (u2v2 + 1.0) * iv);
}
vec2 toUhp(vec3 p) {
  float den = p.y > 0.0 ? (1.0 + p.x * p.x) / max(1e-6, p.z + p.y) : max(1e-6, p.z - p.y);
  den = max(1e-6, den);
  return vec2(p.x / den, 1.0 / den);
}
vec3 e1Vec(vec2 z) {
  float s = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(s * (1.0 + z.x * z.x - z.y * z.y), s * (2.0 * z.x * z.y), s * (2.0 * z.x));
}
vec3 e2Vec(vec2 z) {
  float s = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(s * (2.0 * z.x * z.y), s * (1.0 - z.x * z.x + z.y * z.y), s * (2.0 * z.y));
}
vec3 e1Uhp(vec2 u) { return vec3(1.0, u.x, u.x); }
vec3 e2Uhp(vec2 u) {
  float v = max(1e-4, u.y);
  float d = u.x * u.x;
  float v2 = v * v;
  return vec3(-u.x / v, 0.5 * (v2 - d + 1.0) / v, 0.5 * (v2 - d - 1.0) / v);
}
float acrossBand(vec2 b) { return max(1e-3, cos(b.y)); }
vec3 fromBand(vec2 b) { return vec3(sinh(b.x), sin(b.y), cosh(b.x)) / acrossBand(b); }
// (the logarithm by the number's size, as radial-chart.js's arsinh has it: a card's own asinh has no digit left far to the left)
vec2 toBand(vec3 p) { float x = p.x / sqrt(1.0 + p.y * p.y), a = abs(x); return vec2(sign(x) * log(a + sqrt(a * a + 1.0)), atan(p.y)); }
vec3 e1Band(vec2 b) { return vec3(cosh(b.x), 0.0, sinh(b.x)); }
vec3 e2Band(vec2 b) { return vec3(sinh(b.x) * sin(b.y), 1.0, cosh(b.x) * sin(b.y)) / acrossBand(b); }
float mdot(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }
vec2 uvToZ(vec2 uv, float halfR) { return (uv * 2.0 - 1.0) * halfR; }
vec2 uvToWin(vec2 uv, vec2 winCenter, vec2 winHalf) { return winCenter + (uv * 2.0 - 1.0) * winHalf; }
vec3 fromWin(vec2 w, int mode) { if (mode == 0) return fromDisc(w); return mode == 1 ? fromUhp(w) : fromBand(w); }
vec2 toWin(vec3 p, int mode) { if (mode == 0) return toDisc(p); return mode == 1 ? toUhp(p) : toBand(p); }
vec3 e1Win(vec2 w, int mode) { if (mode == 0) return e1Vec(w); return mode == 1 ? e1Uhp(w) : e1Band(w); }
vec3 e2Win(vec2 w, int mode) { if (mode == 0) return e2Vec(w); return mode == 1 ? e2Uhp(w) : e2Band(w); }
float shrinkWin(vec2 w, int mode) { if (mode == 0) return 0.5 * (1.0 - dot(w, w)); return mode == 1 ? w.y : cos(w.y); }
float lamWin(vec2 w, int mode) { return 1.0 / max(0.04, shrinkWin(w, mode)); }
float lamFree(vec2 w, int mode) { return 1.0 / max(1e-4, shrinkWin(w, mode)); }
float lamHUv(vec2 uv, int mode, vec2 winCenter, vec2 winHalf) { return lamWin(uvToWin(uv, winCenter, winHalf), mode); }
vec2 zToDomUv(vec2 z, vec2 domCenter, vec2 domHalf, int sheet) {
  return onSheet(clamp((z - domCenter) * float(sheetsAcross()) / max(vec2(1e-5), 2.0 * domHalf) + 0.5, 0.001, 0.999), sheet);
}
vec2 pullBackVelWin(mat3 M, float detM, int srcMode, vec2 srcW, int dstMode, vec2 dstW, vec2 vDst) {
  vec3 dstE1 = e1Win(dstW, dstMode);
  vec3 dstE2 = e2Win(dstW, dstMode);
  vec3 w1 = M * e1Win(srcW, srcMode);
  float c0 = mdot(w1, dstE1);
  float s0 = mdot(w1, dstE2);
  float cl = length(vec2(c0, s0));
  vec2 cs = cl > 1e-6 ? vec2(c0, s0) / cl : vec2(1.0, 0.0);
  return vec2(cs.x * vDst.x + cs.y * vDst.y, detM * (-cs.y * vDst.x + cs.x * vDst.y));
}
vec2 pullBackVel(mat3 M, float detM, vec2 zSrc, vec2 zDst, vec2 vDst) {
  return pullBackVelWin(M, detM, 0, zSrc, 0, zDst, vDst);
}
`;

const SAMPLE_CRISP_GLSL = buildSampleCrispGLSL({ fnName: 'sampleDyeCrisp2', resType: 'vec2' });

// A place brought home over the walls: with the whole matrix of the way where a flow is to be turned (needMat), and with how far it
// then is from the nearest wall (needWallDist). gInk is then what the copy has that it lay in, where walls change the colours or lead to another sheet (COLOR_TURN_GLSL): the window's own ink lies
// in the colours of the picture, and those of the copy that its camera stands on are uInkFrom.
const WALL_FOLD_GLSL = COLOR_SYM_UNIFORMS_GLSL + COLOR_TURN_GLSL + `
uniform vec3 uInkFrom;
ivec3 gInk = ivec3(0);
vec4 inPictureInk(vec4 ink) { return uColorSym != 0 ? vec4(inkTurned(ink.rgb, gInk), ink.a) : ink; }
void foldHypDomain(
  vec3 pDom,
  sampler2D wallTex,
  int wallCount,
  int maxFoldSteps,
  float inradiusCosh,
  bool needMat,
  bool needWallDist,
  out vec3 qOut,
  out mat3 mFoldOut,
  out float detFoldOut,
  out float minWallDist
) {
  vec3 q = pDom;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  mat3 Mfold = mat3(1.0);
  float detSign = 1.0;
  gInk = ivec3(uInkFrom + 0.5);
  for (int step = 0; step < 48; step++) {
    if (step >= maxFoldSteps || q.z <= inradiusCosh) break;
    float bestZn = q.z * (1.0 - 1e-5);
    int best = -1;
    float bestFlip = 1.0;
    for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
      if (i >= wallCount) break;
      vec4 w4 = texelFetch(wallTex, ivec2(i, 0), 0);
      float zn = q.z * w4.z - q.x * w4.x - q.y * w4.y;
      if (zn < bestZn) {
        bestZn = zn;
        best = i;
        bestFlip = w4.w;
      }
    }
    if (best < 0) break;
    vec4 c0 = texelFetch(wallTex, ivec2(best, 1), 0);
    vec4 c1 = texelFetch(wallTex, ivec2(best, 2), 0);
    vec4 c2 = texelFetch(wallTex, ivec2(best, 3), 0);
    if (wallsTell()) gInk = crossInk(gInk, int(c0.w + 0.5));
    if (!needMat) {
      vec2 qxy = c0.xy * q.x + c1.xy * q.y + c2.xy * q.z;
      q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
    } else {
      mat3 Ginv = mat3(c0.xyz, c1.xyz, c2.xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
    }
    detSign *= bestFlip;
  }
  float minD = 1e6;
  if (needWallDist && wallCount > 0) {
    for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
      if (i >= wallCount) break;
      vec3 w = texelFetch(wallTex, ivec2(i, 0), 0).xyz;
      float zn = q.z * w.z - q.x * w.x - q.y * w.y;
      float normLen = sqrt(2.0 * max(1e-6, w.z - 1.0));
      float d = max(0.0, zn - q.z) / normLen;
      if (d < minD) minD = d;
    }
  }
  qOut = q;
  mFoldOut = Mfold;
  detFoldOut = detSign;
  minWallDist = minD;
}
`;

// The noise of the fine eddies, the same in every copy of the piece: each place that is asked folded by itself, or, quicker, all
// of them by the texel's own element (hSymCurlFastW).
const HYP_SYM_CURL_GLSL = ZOOM_NOISE_GLSL + `
float hSymPsiW(
  vec2 w, int mode, float freq, float t, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  vec3 pDom = Mnow * fromWin(w, mode);
  vec3 q;
  mat3 dummyM;
  float detFold;
  float minD;
  foldHypDomain(pDom, wallTex, wallCount, maxFoldSteps, inradiusCosh, false, true, q, dummyM, detFold, minD);
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  return detFold * MnowDet * seamFade * zStreamRaw(toDisc(q) * freq, t);
}
vec2 hSymCurlNoiseW(
  vec2 w, int mode, float freq, float t, float epsZ, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  float lam = lamWin(w, mode);
${buildZoomCurlDiffGLSL('hSymPsiW', 'w', 'epsZ', ', mode, freq, t, seamWidth, Mnow, MnowDet, wallTex, wallCount, maxFoldSteps, inradiusCosh', ' * lam')}
}
vec2 hSymCurlFastW(
  vec2 w, int mode, mat3 Mtot, float detTot, float minD,
  float freq, float t, float epsZ, float seamWidth, int wallCount
) {
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  if (seamFade <= 1e-4) return vec2(0.0);
  float s = detTot * seamFade;
  float pL = s * zStreamRaw(toDisc(Mtot * fromWin(w - vec2(epsZ, 0.0), mode)) * freq, t);
  float pR = s * zStreamRaw(toDisc(Mtot * fromWin(w + vec2(epsZ, 0.0), mode)) * freq, t);
  float pB = s * zStreamRaw(toDisc(Mtot * fromWin(w - vec2(0.0, epsZ), mode)) * freq, t);
  float pT = s * zStreamRaw(toDisc(Mtot * fromWin(w + vec2(0.0, epsZ), mode)) * freq, t);
  float lam = lamWin(w, mode);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * epsZ * lam * freq);
}
`;

// What a program is told that brings a place home: the walls and the camera under the window; and with the grid and the window's place.
const H_WALL_UNIFORMS = `uniform sampler2D uWallTex;
uniform mat3 uMNow;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
`;
const WINDOW_UNIFORMS = `${H_WALL_UNIFORMS}uniform ivec2 uRes2;\n${WIN_UNIFORMS_GLSL}`;

// The window filled anew: from its own picture where it had the place (uShiftM: how far the piece has moved since), and elsewhere
// from the piece's; its flow with fine eddies of its own. Its ink is its own only where a texel of the old picture stood for no
// more of the plane than uOwnTo says (fluid-hyp-grain.js, ownInkTo).
const HYP_ZOOM_SHIFT_INIT_FS = GLSL_HDR + `
uniform sampler2D uSelf;
uniform sampler2D uParent;
${H_WALL_UNIFORMS}uniform ivec2 uRes2;
uniform ivec2 uPrevRes2;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
${WIN_UNIFORMS_GLSL}uniform int uPrevWinMode;
uniform vec2 uPrevWinCenter;
uniform vec2 uPrevWinHalf;
uniform float uPrevRound;         // after how much of the band the old picture comes again, 0: it does not
uniform vec2 uJoin;               // after how much the new one is to, out of a wider one that does not, and from how far out in a round, in parts of it, its ends are made alike; else 0
uniform vec2 uOwnTo;
uniform mat3 uShiftM;
uniform float uShiftDet;
uniform vec2 uHeldTo;             // on a tube's ring or its strip, whose Length a slider has pulled: a place's way along the old window, by its way along this one, so many times that and so far on; else 0
uniform float uMNowDet;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uParentCrisp;
uniform float uVelBox;
uniform float uTime;
out vec4 o;
` + HYP_COMMON_GLSL + SAMPLE_CRISP_GLSL + WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  vec2 resF = vec2(max(ivec2(1), uRes2));
  vec2 uv = (vec2(dst) + 0.5) / resF;
  vec2 wNow = uvToWin(uv, uWinCenter, uWinHalf);
  // (in the corners of a wide window there is no plane: nothing of them is ever shown)
  if (uIsVel == 0 && uWinMode == 0 && dot(wNow, wNow) > 1.02) { o = vec4(0.0); return; }

  float own = 0.0;
  vec4 ownInk = vec4(0.0);
  if (uForceInit == 0 && uPrevWinHalf.x > 0.005 && uPrevWinHalf.y > 0.005) {
    vec3 pPrev = uShiftM * fromWin(wNow, uWinMode);
    pPrev.z = sqrt(1.0 + pPrev.x * pPrev.x + pPrev.y * pPrev.y);
    vec2 wPrev = uHeldTo.x > 0.0 ? vec2(uHeldTo.x * wNow.x + uHeldTo.y, wNow.y) : toWin(pPrev, uPrevWinMode);
    if (uPrevRound > 0.0) wPrev.x -= uPrevRound * round((wPrev.x - uPrevWinCenter.x) / uPrevRound);
    vec2 prevUv = (wPrev - uPrevWinCenter) / (2.0 * uPrevWinHalf) + 0.5;
    vec2 prevResF = vec2(max(ivec2(1), uPrevRes2));
    vec2 margin = 1.5 / prevResF;
    if (prevUv.x > margin.x && prevUv.x < 1.0 - margin.x && prevUv.y > margin.y && prevUv.y < 1.0 - margin.y) {
      if (uIsVel == 0) {
        // Towards the rim a texel stands for more and more of the plane, a hundred times as much in the corners of a wide
        // window as in its middle. Ink taken along from there stays as coarse in the middle, and lay as streaks over what is black.
        float texel = max(2.0 * uPrevWinHalf.x / prevResF.x, 2.0 * uPrevWinHalf.y / prevResF.y);
        float took = texel * lamFree(wPrev, uPrevWinMode);
        own = 1.0 - smoothstep(uOwnTo.x, uOwnTo.y, took);
        if (own > 0.0) {
          // (done at every picture while the camera moves, so a reading may make up for what it takes of the ink and for no more:
          // with 0.55, from 16 Dec on, the edges were saw teeth after a second of scrolling)
          bool sameScale = uWinMode == uPrevWinMode && abs(uWinHalf.x - uPrevWinHalf.x) < 1e-4 && abs(uWinHalf.y - uPrevWinHalf.y) < 1e-4;
          vec2 aRound = vec2(uJoin.x / (2.0 * uPrevWinHalf.x), 0.0);
          float off = uJoin.x > 0.0 ? (wNow.x - uWinCenter.x) / uJoin.x : 0.0;
          prevUv -= round(off) * aRound;
          off -= round(off);
          ownInk = sampleDyeCrisp2(uSelf, prevUv, prevResF, sameScale ? 0.15 : 0.45);
          // (each repeat had ink of its own, and where the two ends of this one meet a cut would go through it)
          if (uJoin.x > 0.0 && abs(off) > uJoin.y) ownInk = mix(ownInk, sampleDyeCrisp2(uSelf, prevUv - sign(off) * aRound, prevResF, 0.45), 0.5 * smoothstep(uJoin.y, 0.5, abs(off)));
          if (own >= 1.0) { o = ownInk; return; }
        }
      } else {
        vec2 vPrev = textureLod(uSelf, prevUv, 0.0).xy;
        vec2 vel = uHeldTo.x > 0.0 ? vPrev : pullBackVelWin(uShiftM, uShiftDet, uWinMode, wNow, uPrevWinMode, wPrev, vPrev);
` + clampVelGLSL('vel') + `
        o = vec4(vel, 0.0, 1.0);
        return;
      }
    }
  }

  vec3 pDom = uMNow * fromWin(wNow, uWinMode);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, uIsVel != 0, false, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  vec2 pUv = zToDomUv(zIn, uDomCenter, uDomHalf, gInk.z);
  if (uIsVel != 0) {
    vec2 vPar = textureLod(uParent, pUv, 0.0).xy;
${buildZoomVelBoxGLSL('vec2', 'vPar', 'textureLod(uParent, pUv + vec2(float(i), float(j)) * (uVelBox / 3.0), 0.0).xy')}
    mat3 Mtot = Mfold * uMNow;
    float detTot = detFold * uMNowDet;
    vec2 v = pullBackVelWin(Mtot, detTot, uWinMode, wNow, 0, zIn, vPar);
    float spd = length(v);
    if (spd > 1e-3 && uCascadeAmp > 0.0) {
      float span = max(0.02, max(uWinHalf.x, uWinHalf.y));
      float freq = clamp(7.0 / span, 8.0, 220.0);
      v += hSymCurlNoiseW(wNow, uWinMode, freq, uTime, 0.004 * span, 0.04, uMNow, uMNowDet, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh) * (0.12 * spd * uCascadeAmp);
    }
` + clampVelGLSL('v') + `
    o = vec4(v, 0.0, 1.0);
    return;
  }
  o = mix(inPictureInk(sampleDyeCrisp2(uParent, pUv, vec2(uParentRes), uParentCrisp)), ownInk, own);
}`;

// "Time + Color" with a time reversal (fluid-turn-gl.js): the window shows the film's two inks, mixed as the piece shows them (WINDOW_FILM_GLSL). Their layers
// are pictures of the piece: they are brought into the window's own frame before every frame, as the piece's ink is for the anchor.
export const HYP_ZOOM_TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uInk;
uniform ivec2 uSize;
out vec4 o;
` + WINDOW_FILM_GLSL + `
void main() { vec2 uv = gl_FragCoord.xy / vec2(uSize); o = withFilm(texelFetch(uInk, ivec2(gl_FragCoord.xy), 0), uv, uv); }`;
const {
  curl: HYP_ZOOM_CURL_FS, vorticity: HYP_ZOOM_VORTICITY_CASCADE_FS, div: HYP_ZOOM_DIV_FS, pressure: HYP_ZOOM_PRESSURE_FS,
  gradSub: HYP_ZOOM_GRAD_SUB_FS, advectVel: HYP_ZOOM_ADVECT_VEL_FS, advectDye: HYP_ZOOM_ADVECT_DYE_FS, macCormackDye: HYP_ZOOM_MACCORMACK_DYE_FS,
} = buildZoomCoreShaders({
  commonGlsl: HYP_COMMON_GLSL, extraVorticityGlsl: WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL, lamFn: 'lamHUv', winUniforms: true, sizeUniform: 'ivec2 uRes2', damped: true,
  extraVorticityUniforms: `uniform sampler2D uParentVel;\n${H_WALL_UNIFORMS}${WIN_UNIFORMS_GLSL}uniform float uMNowDet;\nuniform vec2 uDomCenter;\nuniform vec2 uDomHalf;\n`,
  coordInit: '  vec2 wNow = uvToWin(uv, uWinCenter, uWinHalf);',
  parentVelBlock: `  vec3 pDom = uMNow * fromWin(wNow, uWinMode);\n  vec3 q; mat3 Mfold; float detFold, minD;\n  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, needCascade, q, Mfold, detFold, minD);\n  vec2 zIn = toDisc(q), pUv = zToDomUv(zIn, uDomCenter, uDomHalf, gInk.z);\n  mat3 Mtot = Mfold * uMNow; float detTot = detFold * uMNowDet;\n  vec2 parentVel = pullBackVelWin(Mtot, detTot, uWinMode, wNow, 0, zIn, textureLod(uParentVel, pUv, 0.0).xy);`,
  lazyNeighbors: true,
  cascadeBody: `      float span = max(0.02, max(uWinHalf.x, uWinHalf.y));\n      float freq = clamp(14.0 / span, 16.0, 240.0);\n      vec2 cn = hSymCurlFastW(wNow, uWinMode, Mtot, detTot, minD, freq, uTime, 0.004 * span, 0.04, uWallCount);`,
  dyeUniforms: 'uniform float uDyeLock;\nuniform float uAnchorRate;\nuniform float uInkIn;\n',
  anchorBody: (smoothTex) => buildDyeAnchorBlock({
    guardAndSample: '    vec4 parentCol = texture(uParentDye, uv);',
    smoothTex, blurRadius: 'max(10.0 * uTexelSize, min(vec2(0.085), 0.0028 / max(vec2(0.02), uWinHalf)))', edgeWidth: '0.025', edgeMix: '0.25',
  }),
});

/** The passes the three windows have alike, in the order zoomPasses (fluid-zoom-step.js) takes them. */
export const HYP_ZOOM_PASSES = [
  HYP_ZOOM_SHIFT_INIT_FS, HYP_ZOOM_CURL_FS, HYP_ZOOM_VORTICITY_CASCADE_FS, HYP_ZOOM_DIV_FS, HYP_ZOOM_PRESSURE_FS,
  HYP_ZOOM_GRAD_SUB_FS, HYP_ZOOM_ADVECT_VEL_FS, HYP_ZOOM_ADVECT_DYE_FS, HYP_ZOOM_MACCORMACK_DYE_FS,
];

export const HYP_ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  HYP_ZOOM_SHIFT_INIT_FS,
  HYP_ZOOM_CURL_FS,
  HYP_ZOOM_VORTICITY_CASCADE_FS,
  HYP_ZOOM_DIV_FS,
  HYP_ZOOM_PRESSURE_FS,
  HYP_ZOOM_GRAD_SUB_FS,
  HYP_ZOOM_ADVECT_VEL_FS,
  HYP_ZOOM_ADVECT_DYE_FS,
  HYP_ZOOM_MACCORMACK_DYE_FS,
});

// Where a texel of the window lies on its chart (wNow), in the lines of a main(); and the longer side of such a texel there.
const TEXEL_ON_CHART_GLSL = `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 resF = vec2(max(ivec2(1), uRes2));
  vec2 uv = (vec2(ij) + 0.5) / resF;
  vec2 wNow = uvToWin(uv, uWinCenter, uWinHalf);`;
const TEXEL_SIDE = 'max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y)';

// The pushes of a chunk of splats, laid at home and carried back to where the texel is.
export const HYP_ZOOM_SPLAT_VEL_FS = GLSL_HDR + `
uniform sampler2D uTarget;
${WINDOW_UNIFORMS}uniform float uMNowDet;
uniform int uSplatCount;
uniform int uOnSheet;                    // (that of the chunk's copies)
uniform vec3 uSplatQ[48];
uniform vec3 uSplatVR[48];
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + `
void main() {${TEXEL_ON_CHART_GLSL}
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  if (uWinMode == 0 && dot(wNow, wNow) >= 0.996) {
    o = vec4(vel, 0.0, 1.0);
    return;
  }
  vec3 pDom = uMNow * fromWin(wNow, uWinMode);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  float minR = 1.15 * ${TEXEL_SIDE} * lamWin(wNow, uWinMode);
  vec2 vDomAdd = vec2(0.0);
  for (int i = 0; i < 48; i++) {
    if (i >= uSplatCount || (uSheets != 0 && gInk.z != uOnSheet)) break;
    vec3 qk = uSplatQ[i];
    vec3 vr = uSplatVR[i];
    float rEff = max(vr.z, minR);
    float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
    float arg = 2.0 * max(0.0, ch - 1.0) / max(1e-6, rEff * rEff);
    if (arg < 14.0) vDomAdd += exp(-arg) * vr.xy;
  }
  if (dot(vDomAdd, vDomAdd) > 1e-12) vel += pullBackVelWin(Mfold * uMNow, detFold * uMNowDet, uWinMode, wNow, 0, zIn, vDomAdd);
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

// A stream's ink in the window (zStreamCopy of stream-ink.js). The fluid at a texel was, when ink was last laid,
// where the flow that carried the dye since had it: the way of runZoomPdeStep's trace, one step of it. Both places
// come home by the texel's own element, and the nozzle's copies are asked there, by differences: a product of two
// places on the hyperboloid loses a rim of three texels where the window is small.
const HYP_STREAM_GLSL = `
// domAt: the copy that gives most of the level, where the texel's own element has it. bend: zStreamBent's; l: by what the nozzle is longer than wide, by the disc's two directions at its place (asRound).
void hStreamCopy(inout vec3 acc, inout vec4 dom, inout vec3 domAt, vec3 q, vec3 at, vec3 back, vec3 bend, float back2, float cut, float inv, float times, vec2 l) {
  vec3 e = q - at;
  float e2 = max(0.0, mdot(e, e)), eb = mdot(e, back), b2 = back2, before2 = -1.0, had = acc.z;
  if (times > 1.0) {
    float up = dot(l, at.xy); vec3 on = vec3(l + at.xy * (up / (1.0 + at.z)), up), w = back - mdot(back, on) * on, n = bend - mdot(bend, on) * on;
    e -= mdot(e, on) * on; e2 = max(0.0, mdot(e, e)); eb = mdot(e, w); b2 = max(0.0, mdot(w, w));
    before2 = zStreamBent(e2, eb, b2, mdot(e, n), mdot(w, n), mdot(n, n));
  }
  if (zStreamCopy(acc, dom, e2, cut * eb, cut * cut * b2, inv, times)) { domAt = at; dom.w = 1.0 - dot(l, l); }
  if (before2 >= 0.0) acc.z = had + exp(-min(40.0, before2 * inv));
}
// Where a place that came home by \`home\` lies in the window's square: back by that element (the inverse of an
// element of the group is its transpose between two turns of the time axis), and through the window's chart.
vec2 hStreamUv(mat3 home, vec3 at) {
  vec3 p = vec3(at.xy, -at.z) * home;
  p.z = sqrt(1.0 + dot(p.xy, p.xy));
  return 0.5 * ((toWin(p, uWinMode) - uWinCenter) / uWinHalf + 1.0);
}
// The window's characteristic coarsest texel on a grid of \`resF\`, in the plane's own length (zStreamCoarse):
// clamp disc corners inside r=0.60, UHP rows above 0.65*center.y and the band's within 0.88 of its middle line, so wide windows
// never evaluate lam=25 outside the unit disc or flip abruptly between soft spots and ribbons across snapPitch steps.
float hStreamWide(vec2 resF) {
  vec2 corner = uWinMode == 1
    ? vec2(uWinCenter.x, max(uWinCenter.y * 0.65, uWinCenter.y - uWinHalf.y))
    : abs(uWinCenter) + uWinHalf;
  if (uWinMode == 0 && dot(corner, corner) > 0.36) corner *= 0.60 / length(corner);
  if (uWinMode == 2) corner.y = min(corner.y, 0.88);
  return ${TEXEL_SIDE} * lamWin(corner, uWinMode);
}
vec3 hStreamBack(mat3 home, vec3 q, vec2 wNow, vec2 uvNow, float lam, out float back2, out vec3 bend) {
  // (by the flow at the middle of the way, as the dye's own trace goes)
  vec2 wMid = wNow - (0.5 * uInkGap / lam) * zInkFlow(uInkFlow, uvNow);
  vec2 uvMid = clamp(0.5 * ((wMid - uWinCenter) / uWinHalf + 1.0), vec2(0.0), vec2(1.0));
  vec2 wWas = wNow - (uInkGap / lamWin(wMid, uWinMode)) * zInkFlow(uInkFlow, uvMid);
  vec3 was = home * fromWin(wWas, uWinMode);
  was.z = sqrt(1.0 + dot(was.xy, was.xy));
  vec3 back = was - q;
  back2 = max(0.0, mdot(back, back));
  bend = vec3(0.0);
  if (uInkRate > 1.0) { vec3 mid = home * fromWin(wMid, uWinMode); mid.z = sqrt(1.0 + dot(mid.xy, mid.xy)); bend = back - 2.0 * (mid - q); }
  return back;
}
`;

// The ink of a chunk of splats: a soft spot, a spot with an edge, or a nozzle's ribbon in a stream.
export const HYP_ZOOM_SPLAT_DYE_FS = GLSL_HDR + `
uniform sampler2D uTarget;
${WINDOW_UNIFORMS}uniform int uCopyCount;
uniform int uPktCount;
uniform int uOnSheet;
uniform int uAddOnly;
uniform vec4 uSplatQR[48];
uniform vec4 uPktColor[12];
uniform vec3 uPktRange[12];
uniform vec2 uSplatLong[48];
${STREAM_INK_UNIFORMS}out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + ZOOM_SPLAT_INK_GLSL + HYP_STREAM_GLSL + `
void main() {${TEXEL_ON_CHART_GLSL}
  vec4 cur = uAddOnly != 0 ? vec4(0.0) : texelFetch(uTarget, ij, 0);
  if (uWinMode == 0 && dot(wNow, wNow) >= 0.996) { o = cur; return; }
  vec3 q; mat3 home; float dummyDet, dummyD;
  foldHypDomain(uMNow * fromWin(wNow, uWinMode), uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, home, dummyDet, dummyD);
  if (uSheets != 0 && gInk.z != uOnSheet) { o = cur; return; }
  float lam = lamWin(wNow, uWinMode);
  float cell = ${TEXEL_SIDE} * lam, minR = 0.85 * cell, back2;
  mat3 homeWin = home * uMNow;
  vec3 bend, back = hStreamBack(homeWin, q, wNow, uv, lam, back2, bend);
` + buildZoomSplatPktLoopGLSL({
  maxPkt: 12,
  maxCopy: 48,
  copies: 'uSplatQR',
  argExpr: '2.0 * max(0.0, q.z * uSplatQR[i].z - q.x * uSplatQR[i].x - q.y * uSplatQR[i].y - 1.0) / r2',
  boostScale: '1.05',
  boostCap: '0.50',
  stream: 'hStreamCopy(acc, dom, domAt, q, uSplatQR[i].xyz, back, bend, back2, cut, inv, times, uSplatLong[i]);',
  streamVars: 'vec3 domAt = vec3(0.0, 0.0, 1.0);',
  streamMid: 'hStreamUv(homeWin, domAt)',
  streamWide: 'hStreamWide(resF)',
  tint: 'colH = inPictureInk(colH);',
}) + `
  o = cur;
}`;

export const HYP_ZOOM_SPLAT_SHADERS = Object.freeze({
  HYP_ZOOM_SPLAT_VEL_FS,
  HYP_ZOOM_SPLAT_DYE_FS,
});

// The ink of a step in the child's window, laid only where it falls (fluid-gl-ink.js). Supports
// rectangular (uRes2) grids and all three of the window's charts (uWinMode).
const HYP_ZOOM_INK_VS = GLSL_HDR + INK_BLOCK_GLSL + `
uniform ivec2 uRes2;` + INK_TILE_LIST_GLSL + `
${H_WALL_UNIFORMS}${WIN_UNIFORMS_GLSL}uniform float uInkLate;
flat out mat3 vHome;
flat out ivec3 vInk;
` + HYP_COMMON_GLSL + SHEET_RANGE_GLSL + WALL_FOLD_GLSL + `
// The texels of a tile over a wall come home to two places: near q, its middle's own, and near \`beyond\`, where that wall takes it. The copies near either are all that they ask, each texel folded by itself (vAll 2).
// Where the circle comes to a second wall, on either side, by a corner of the piece or where the piece is small beside the tile, they ask every copy there is (vAll 1). Until Sun 27 Dec 2026 all the tiles over a wall
// did: in his default view, half of the window's tiles, and that one pass was the dearest of a picture (2.3 ms on an M4, and 1.5 since).
int wallsNear(vec3 q, float sinhC, out int last) {
  int n = 0;
  last = 0;
  for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
    if (i >= uWallCount) break;
    vec3 w = texelFetch(uWallTex, ivec2(i, 0), 0).xyz;
    if (q.z * w.z - q.x * w.x - q.y * w.y - q.z <= (sinhC * 1.02 + 1e-4) * sqrt(2.0 * max(1e-6, w.z - 1.0))) { n++; last = i; }
  }
  return n;
}
bool overOneWall(vec3 q, float sinhC, out vec3 beyond, out int sheet) {
  int wall, back;
  beyond = q;
  sheet = gInk.z;
  if (wallsNear(q, sinhC, wall) != 1) return false;
  if (uSheets != 0) sheet = crossInk(gInk, int(texelFetch(uWallTex, ivec2(wall, 1), 0).w + 0.5)).z;
  beyond = mat3(texelFetch(uWallTex, ivec2(wall, 1), 0).xyz, texelFetch(uWallTex, ivec2(wall, 2), 0).xyz, texelFetch(uWallTex, ivec2(wall, 3), 0).xyz) * q;
  beyond.z = sqrt(1.0 + dot(beyond.xy, beyond.xy));
  return wallsNear(beyond, sinhC, back) == 1;
}
// (a stream's copy is listed uInkLate times as far as a soft spot's ink goes: STREAM_INK.late. And of the copies on a sheet those that are near the place on it: q lies on the first, and beyond on the second of \`on\`)
void nameNearP(vec3 q, vec3 beyond, ivec2 on, float circle, float minR) {
  float sinhC = sqrt(circle * (circle + 2.0));
  ivec2 here = ofSheet(on.x, uInkCount), there = ofSheet(on.y, uInkCount);
  int ink = -1;
  float reach = 0.0;
  for (int i = 0; i < 240; i++) {
    if (i >= uInkCount) break;
    bool isHere = i >= here.x && i < here.y, isThere = i >= there.x && i < there.y;
    if (!isHere && !isThere) continue;
    vec4 at = uInkAt[i];
    int of = int(at.w + 0.5);
    if (of != ink) {
      ink = of;
      float r = max(inkFar(of), minR), c = (uInkCol[of].w >= 0.5 ? 0.5 : (uInkHow[of].z > 0.5 ? 7.0 * uInkLate * uInkLate : 7.0)) * r * r;
      reach = c + circle + c * circle + sqrt(c * (c + 2.0)) * sinhC;
    }
    float away = min(isHere ? q.z * at.z - q.x * at.x - q.y * at.y : 1e9, isThere ? beyond.z * at.z - beyond.x * at.x - beyond.y * at.y : 1e9) - 1.0;
    if (away <= reach * 1.02 + 4e-6 * max(q.z, beyond.z) * at.z) nameCopy(i);
  }
}
void main() {
  ivec2 sz = max(ivec2(1), uRes2);
  vec2 resF = vec2(sz);
  int across = (sz.x + ${INK_TILE - 1}) / ${INK_TILE};
  int tile = gl_VertexID / 6;
  vec2 lo = vec2(ivec2(tile % across, tile / across) * ${INK_TILE});
  vec2 hi = min(lo + ${INK_TILE}.0, resF);
  vec2 wMid = uvToWin(0.5 * (lo + hi) / resF, uWinCenter, uWinHalf);
  vec3 pMid = fromWin(wMid, uWinMode);
  pMid.z = sqrt(1.0 + dot(pMid.xy, pMid.xy));
  float circle = 0.0, maxLam = lamWin(wMid, uWinMode);
  for (int k = 0; k < 4; k++) {
    vec2 wC = uvToWin(vec2((k & 1) == 0 ? lo.x - 0.5 : hi.x + 0.5, (k & 2) == 0 ? lo.y - 0.5 : hi.y + 0.5) / resF, uWinCenter, uWinHalf);
    vec3 pC = fromWin(wC, uWinMode);
    pC.z = sqrt(1.0 + dot(pC.xy, pC.xy));
    maxLam = max(maxLam, lamWin(wC, uWinMode));
    circle = max(circle, max(0.0, pMid.z * pC.z - pMid.x * pC.x - pMid.y * pC.y - 1.0));
  }
  vec3 q; mat3 home; float flip, inside;
  foldHypDomain(uMNow * pMid, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, true, q, home, flip, inside);
  vHome = home * uMNow;
  vInk = gInk;
  float sinhC = sqrt(circle * (circle + 2.0));
  vec3 beyond = q;
  int over = gInk.z;
  bool overWall = inside <= sinhC * 1.02 + 1e-4, isListed = !overWall || overOneWall(q, sinhC, beyond, over);
  if (isListed) nameNearP(q, beyond, ivec2(gInk.z, over), circle, 0.85 * ${TEXEL_SIDE} * maxLam);
  vList = tileList;
  vAll = !isListed || tileCount > 16 ? 1 : overWall ? 2 : 0;
  if (vAll != 1 && tileCount == 0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int c = gl_VertexID % 6;
  vec2 k = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : 0.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0);
  gl_Position = vec4(mix(lo, hi, k) * (2.0 / resF) - 1.0, 0.0, 1.0);
}`;

// … and the ink at a texel of such a tile, of the few copies that its corners named.
const HYP_ZOOM_INK_FS = INK_FS_HEAD + `
${WINDOW_UNIFORMS}${STREAM_INK_UNIFORMS}flat in mat3 vHome;
flat in ivec3 vInk;
` + HYP_COMMON_GLSL + SHEET_RANGE_GLSL + WALL_FOLD_GLSL + ZOOM_SPLAT_INK_GLSL + HYP_STREAM_GLSL + `
void main() {
  vec2 resF = vec2(max(ivec2(1), uRes2));
  vec2 uvNow = gl_FragCoord.xy / resF;
  vec2 wNow = uvToWin(uvNow, uWinCenter, uWinHalf);
  if (uWinMode == 0 && dot(wNow, wNow) >= 0.996) { o = vec4(0.0); return; }
  vec3 pNow = fromWin(wNow, uWinMode);
  vec3 q;
  mat3 home = vHome;
  if (vAll != 0) {
    float d, e;
    foldHypDomain(uMNow * pNow, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, home, d, e);
    home = home * uMNow;
  } else {
    q = vHome * pNow;
    q.z = sqrt(1.0 + dot(q.xy, q.xy));
    gInk = vInk;
  }
  float lam = lamWin(wNow, uWinMode);
  float cell = ${TEXEL_SIDE} * lam, minR = 0.85 * cell, back2;
  vec3 bend, back = hStreamBack(home, q, wNow, uvNow, lam, back2, bend);` + inkLoopGLSL({
  hyperbolic: true, sheet: 'gInk.z',
  stream: {
    vars: 'vec2 rank = vec2(0.0);\n    vec3 acc = vec3(0.0), domAt = vec3(0.0, 0.0, 1.0); vec4 dom = vec4(0.0, 0.0, 0.0, 1.0);\n    float cut = 1.0, coarse = 0.0, alike = zStreamAlike(uInkRate);',
    open: 'acc = vec3(0.0); dom = vec4(0.0, 0.0, 0.0, 1.0); coarse = zStreamCoarse(r, hStreamWide(resF), times); cut = zStreamCut(r, back2, uInkGap, uInkLate, times, alike);',
    copy: 'hStreamCopy(acc, dom, domAt, q, at.xyz, back, bend, back2, cut, r2Inv, times, inkLong(i));',
    late: 'uInkLate',
  },
  lay: '          cur = uInkHow[ink].z > 0.5 ? zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, r2Inv, cell, coarse, uInkFlow, hStreamUv(home, domAt), 1.0, uInkCol[ink].rgb, uInkHow[ink].w, times, alike) : zBlendSplatInk(cur, min(1.2, wSum), uInkCol[ink], 1.05, 0.50);',
}) + `
  o = inPictureInk(cur);
}`;
export const HYP_ZOOM_INK = { vs: HYP_ZOOM_INK_VS, fs: HYP_ZOOM_INK_FS };
export const HYP_ZOOM_INK_SHADERS = Object.freeze({ HYP_ZOOM_INK_VS, HYP_ZOOM_INK_FS });

// A chunk's ink that was laid on a small picture, blended up into the window's.
export const SPLAT_BLIT_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform vec2 uDstInv;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy * uDstInv); }`;
