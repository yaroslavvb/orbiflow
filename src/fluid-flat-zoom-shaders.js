// fluid-flat-zoom-shaders.js — The shaders of the plane's zoom window (fluid-zoom-gl.js): what brings a place of the window to
// the wallpaper's, the strip's or the rosette's own cell, and with it the pass that fills the window anew, the passes of its
// step (fluid-zoom-shaders.js builds them), its splats, its ink by tiles, and the picture of a film run backwards.

import { QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, clampVelGLSL, E_SYM_UNIFORMS_GLSL, WINDOW_FILM_GLSL, ownInkGLSL } from './fluid-shaders-common.js';
import { INK_TILE_VS_GLSL, INK_FS_HEAD, E_NEAR_GLSL, inkLoopGLSL, INK_TILE } from './fluid-gl-ink.js';
import { ZOOM_SPLAT_INK_GLSL, STREAM_INK_UNIFORMS } from './stream-ink.js';
import {
  ZOOM_NOISE_GLSL, buildSampleCrispGLSL, buildZoomCurlDiffGLSL, buildZoomVelBoxGLSL, buildZoomCoreShaders,
  buildDyeAnchorBlock, OWN_AT_BORDER_GLSL,
} from './fluid-zoom-shaders.js';

// Where a place of the plane lies in the cell (domainType: 0 a wallpaper's, 1 a strip's, 2 a rosette's), whether it is in it at
// all, and how much of the flow and of the ink there is.
const ZOOM_DOMAIN_GLSL = `
vec2 zWorldToRawUv(vec2 xm, vec4 invM, int domainType) {
  vec2 u = vec2(invM.x * xm.x + invM.y * xm.y, invM.z * xm.x + invM.w * xm.y);
  if (domainType == 1) u.y += 0.5;
  return u;
}
float zRosetteFlow(vec2 uv, vec2 ros) {
  float r = length(uv - 0.5);
  return r >= ros.x ? 0.0 : 1.0 - 0.12 * smoothstep(ros.y, ros.x, r);
}
float zRosetteInk(vec2 uv, vec2 ros) {
  float r = length(uv - 0.5);
  if (r >= ros.x) return 0.0;
  float s = clamp((r - ros.y) / max(1e-4, ros.x - ros.y), 0.0, 1.0);
  return 1.0 - 0.035 * s * s;
}
float zFriezeMask(float y) {
  return smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.95, y);
}
float zDomainMask(vec2 rawUv, int domainType, vec2 ros, int isVel) {
  if (domainType == 1) return zFriezeMask(rawUv.y);
  if (domainType == 2 && ros.x > 0.0) return isVel != 0 ? zRosetteFlow(rawUv, ros) : zRosetteInk(rawUv, ros);
  return 1.0;
}
bool zIsInsideDomain(vec2 rawUv, int domainType, vec2 ros) {
  if (domainType == 1) return abs(rawUv.y - 0.5) <= 0.5;
  if (domainType == 2) {
    if (rawUv.x < 0.0 || rawUv.x > 1.0 || rawUv.y < 0.0 || rawUv.y > 1.0) return false;
    if (ros.x > 0.0 && length(rawUv - 0.5) >= ros.x) return false;
  }
  return true;
}
vec2 zWrapDomainUv(vec2 rawUv, int domainType) {
  if (domainType == 0) return fract(rawUv);
  if (domainType == 1) return vec2(fract(rawUv.x), clamp(rawUv.y, 0.001, 0.999));
  return clamp(rawUv, vec2(0.001), vec2(0.999));
}
`;

const SAMPLE_PARENT_GLSL = buildSampleCrispGLSL({ fnName: 'sampleParentDyeCrisp', domainClamp: true });

// The noise of the fine eddies, the same in every copy of the cell.
const ZOOM_SYM_CURL_GLSL = ZOOM_NOISE_GLSL + `
float zSymPsi(
  vec2 xm, float freq, float t, float seamWidth,
  vec4 invM, vec2 e1, vec2 e2, vec2 domCenter,
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12],
  int domainType, vec2 ros
) {
  vec2 rawUv = zWorldToRawUv(xm, invM, domainType);
  if (!zIsInsideDomain(rawUv, domainType, ros)) return 0.0;
  vec2 uv = domainType == 0 ? fract(rawUv) : (domainType == 1 ? vec2(fract(rawUv.x), rawUv.y) : rawUv);
  vec2 bestD = vec2(0.0);
  float bestD2 = 1e9;
  float secondD2 = 1e9;
  float bestDet = 1.0;
  for (int k = 0; k < 12; k++) {
    if (k >= symCount) break;
    vec4 M = symM[k];
    vec2 tr = symT[k];
    vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + tr.x, M.z * uv.x + M.w * uv.y + tr.y);
    if (domainType == 0) uvk = fract(uvk);
    else if (domainType == 1) uvk.x = fract(uvk.x);
    vec2 duv = uvk - domCenter;
    if (domainType == 0) duv -= floor(duv + 0.5);
    else if (domainType == 1) duv.x -= floor(duv.x + 0.5);
    vec2 dc = duv.x * e1 + duv.y * e2;
    float d2 = dot(dc, dc);
    if (d2 < bestD2) {
      secondD2 = bestD2;
      bestD2 = d2;
      bestD = dc;
      vec4 A = symA[k];
      bestDet = (A.x * A.w - A.y * A.z) >= 0.0 ? 1.0 : -1.0;
    } else if (d2 < secondD2) {
      secondD2 = d2;
    }
  }
  float wallGap = symCount > 1 ? max(0.0, sqrt(secondD2) - sqrt(bestD2)) : 1.0;
  float seamFade = symCount > 1 ? smoothstep(0.0, max(1e-4, seamWidth), wallGap) : 1.0;
  float mask = 1.0;
  if (domainType == 1) mask = zFriezeMask(rawUv.y);
  else if (domainType == 2 && ros.x > 0.0) mask = zRosetteFlow(rawUv, ros);
  return mask * bestDet * seamFade * zStreamRaw(bestD * freq, t);
}
vec2 zSymCurlNoise(
  vec2 xm, float freq, float t, float eps, float seamWidth,
  vec4 invM, vec2 e1, vec2 e2, vec2 domCenter,
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12],
  int domainType, vec2 ros
) {
${buildZoomCurlDiffGLSL('zSymPsi', 'xm', 'eps', ', freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA, domainType, ros')}
}
`;

const E_SYM_UNIFORMS = `uniform int uDomainType;\nuniform vec2 uRosette;\n` + E_SYM_UNIFORMS_GLSL.replace('uniform vec2 uSymT[12];\n', 'uniform vec2 uDomCenter;\nuniform vec2 uSymT[12];\n');

// The flow dies away at a strip's two sides and at a rosette's rim.
const EDGE_FLOW_GLSL = `  if (uDomainType == 1) vel *= zFriezeMask(rawUv.y);
  else if (uDomainType == 2 && uRosette.x > 0.0) vel *= zRosetteFlow(rawUv, uRosette);`;

// The curl of the fine eddies' noise at a texel's place `xm`, as wide as the window's texels ask: `cn`.
const FINE_EDDIES_GLSL = `      float freq = 14.0 / max(1e-4, uSpan);
      vec2 cn = zSymCurlNoise(xm, freq, uTime, 0.004 * uSpan, 0.025 * uSpan, uInv, uE1, uE2, uDomCenter, uSymCount, uSymM, uSymT, uSymA, uDomainType, uRosette);`;

// The window filled anew: from its own picture where it had the place, so many texels on or at another size, and elsewhere from
// the piece's; its flow with fine eddies of its own.
const ZOOM_SHIFT_INIT_FS = GLSL_HDR + `
uniform sampler2D uSelf;
uniform sampler2D uParent;
uniform sampler2D uPrevTex;
uniform ivec2 uSize;
uniform ivec2 uShiftTexels;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform vec2 uOrigin;
uniform float uSpan;
uniform int uHasPrevChild;
uniform vec2 uPrevOrigin;
uniform float uPrevSpan;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uParentCrisp;
uniform float uVelBox;
${E_SYM_UNIFORMS}uniform float uTime;
out vec4 o;
` + ZOOM_DOMAIN_GLSL + SAMPLE_PARENT_GLSL + OWN_AT_BORDER_GLSL + ZOOM_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  ivec2 src = dst + uShiftTexels;
  float own = 0.0;
  vec4 ownInk = vec4(0.0);
  if (uForceInit == 0 && src.x >= 0 && src.x < uSize.x && src.y >= 0 && src.y < uSize.y) {
    o = texelFetch(uSelf, src, 0);
    ownInk = o;
    own = uIsVel != 0 ? 1.0 : ownAtBorder(vec2(src) + 0.5, vec2(uSize), 16.0, false);
    if (own >= 1.0) return;
  }
  vec2 uv = (vec2(dst) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
    o = uIsVel != 0 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0);
    return;
  }
  if (uHasPrevChild != 0) {
    vec2 prevUv = (xm - uPrevOrigin) / max(1e-6, uPrevSpan);
    float pad = max(0.02, 2.5 / float(uSize.x));
    float prevEdge = min(min(prevUv.x, 1.0 - prevUv.x), min(prevUv.y, 1.0 - prevUv.y));
    if (prevEdge > pad) {
      if (uIsVel != 0) {
        o = vec4(textureLod(uPrevTex, prevUv, 0.0).xy * zDomainMask(rawUv, uDomainType, uRosette, 1), 0.0, 1.0);
      } else {
        // (under a zoom, one lay after another, by the soft cubic. Where a zoom has come to rest, 2, there is one, and its ink is read so that the picture's finest edges stay as steep as they were: by the soft one they were a twelfth less so, for ten pictures)
        o = sampleParentDyeCrisp(uPrevTex, prevUv, float(uSize.x), 2, uHasPrevChild > 1 ? 0.15 : 0.0) * zDomainMask(rawUv, uDomainType, uRosette, 0);
      }
      return;
    }
  }
  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
  if (uIsVel != 0) {
    vec2 v = textureLod(uParent, pUv, 0.0).xy;
${buildZoomVelBoxGLSL('vec2', 'v', 'textureLod(uParent, zWrapDomainUv(rawUv + vec2(float(i), float(j)) * (uVelBox / 3.0), uDomainType), 0.0).xy')}
    float spd = length(v);
    if (spd > 1e-3 && uCascadeAmp > 0.0) {
${FINE_EDDIES_GLSL}
      v += cn * (0.12 * spd * uCascadeAmp);
    }
    o = vec4(v * zDomainMask(rawUv, uDomainType, uRosette, 1), 0.0, 1.0);
    return;
  }
  o = mix(sampleParentDyeCrisp(uParent, pUv, uParentRes, uDomainType, uParentCrisp) * zDomainMask(rawUv, uDomainType, uRosette, 0), ownInk, own);
}`;

// "Time + Color" with a time reversal (fluid-turn-gl.js): the window shows the film's two inks, mixed as the piece shows them (WINDOW_FILM_GLSL). Their layers
// are pictures of the piece, read where the window's place lies on it. (Until the film is soft there is no window: fluid-display-flat.js, FILM_SOFT_PX) Beyond the sides of a strip and the rim of a rosette there is no ink.
export const ZOOM_TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uInk;
uniform ivec2 uSize;
uniform vec2 uOrigin;
uniform float uSpan;
uniform vec4 uInv;
uniform int uDomainType;
uniform vec2 uRosette;
out vec4 o;
` + ZOOM_DOMAIN_GLSL + WINDOW_FILM_GLSL + `
void main() {
  vec4 ink = ${ownInkGLSL('texelFetch(uInk, ivec2(gl_FragCoord.xy), 0)')};
  vec2 rawUv = zWorldToRawUv(uOrigin + (gl_FragCoord.xy / vec2(uSize)) * uSpan, uInv, uDomainType);
  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
  vec4 shown = withFilm(ink, pUv, pUv);
  o = zIsInsideDomain(rawUv, uDomainType, uRosette) ? shown : ink;
}`;

// A rosette's petals are one petal. Where the window has all of them, a texel's ink is carried at that one of the turns of its place (`own`, from the rosette's middle) which lies farthest from the upright and the level line, as the piece's own pass
// carries every copy's at the piece (DYE_STEP_PREAMBLE_GLSL, fluid-shaders-sim.js). Until Sat 2 Jan 2027 each was carried by itself. A line down the middle of a petal that runs along the window's columns is mixed with nothing beside it on its way, and
// one that runs aslant is at every step: on the Pixel 10 one of the five petals of ∗5• had a dark line, a pixel wide, and the others had none. (The mirrors are not asked: the image of a place in the upright one lies as far from those two lines. So does a
// place half a turn on, and of two such the lower left one is taken.)
const ONE_PETAL_GLSL = `
vec2 onePetal(vec2 own) {
  vec2 best = own;
  float most = -1.0;
  for (int k = 0; k < 12; k++) {
    if (k >= uTurns) break;
    vec2 at = vec2(dot(uSymM[k].xy, own), dot(uSymM[k].zw, own));
    float far = abs(at.x * at.y) - 1e-3 * (at.x + 0.5 * at.y);
    if (far > most) { most = far; best = at; }
  }
  return best;
}
`;
// (`side`: how long the rosette's square is in the window. Near by the window has a part of it, and one petal's ink came in over the border where another's is the window's own: a place that went over from the one to the other had an edge there. So each is
// carried by itself then, uTurns is 1; and beside the two lines, where no place of a petal lies aslant either in ∗2• and in ∗4•, the ink is read plainly, which fills such a line sooner. Beyond the rim there is none to ask for)
const TO_ONE_PETAL_GLSL = `
  bool isBesideLine = false;
  if (uDomainType == 2) {
    vec2 rawUv = zWorldToRawUv(uOrigin + uv * uSpan, uInv, uDomainType), own = rawUv - 0.5, at = onePetal(own), side = 1.0 / (uInv.xw * uSpan);
    if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0); return; }
    uv += (at - own) * side;
    isBesideLine = min(abs(at.x * side.x), abs(at.y * side.y)) < 2.0 * uTexelSize.x;
  }`;

const {
  curl: ZOOM_CURL_FS, vorticity: ZOOM_VORTICITY_CASCADE_FS, div: ZOOM_DIV_FS, pressure: ZOOM_PRESSURE_FS,
  gradSub: ZOOM_GRAD_SUB_FS, advectVel: ZOOM_ADVECT_VEL_FS, advectDye: ZOOM_ADVECT_DYE_FS, macCormackDye: ZOOM_MACCORMACK_DYE_FS,
} = buildZoomCoreShaders({
  commonGlsl: ZOOM_DOMAIN_GLSL, extraDyeGlsl: SAMPLE_PARENT_GLSL + ONE_PETAL_GLSL, homeward: TO_ONE_PETAL_GLSL, sharpIf: 'uAnchorParent != 0 && !isBesideLine', sizeUniform: 'ivec2 uSize', damped: false,
  extraVorticityGlsl: ZOOM_SYM_CURL_GLSL,
  extraVorticityUniforms: `uniform sampler2D uParentVel;\nuniform vec2 uOrigin;\nuniform float uSpan;\n${E_SYM_UNIFORMS}`,
  coordInit: `  vec2 xm = uOrigin + uv * uSpan;\n  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);\n  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }`,
  parentVelBlock: `  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);\n  vec2 parentVel = textureLod(uParentVel, pUv, 0.0).xy;`,
  cascadeBody: FINE_EDDIES_GLSL,
  postMask: EDGE_FLOW_GLSL,
  dyeUniforms: `uniform vec2 uOrigin;\nuniform float uSpan;\nuniform vec4 uInv;\nuniform float uParentRes;\nuniform int uDomainType;\nuniform vec2 uRosette;\nuniform float uDyeLock;\nuniform float uAnchorRate;\nuniform float uParentCrisp;\nuniform int uTurns;\nuniform vec4 uSymM[12];\n`,
  anchorBody: (smoothTex) => buildDyeAnchorBlock({
    guardAndSample: `    vec2 xm = uOrigin + uv * uSpan;\n    vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);\n    if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0); return; }\n    vec4 parentCol = sampleParentDyeCrisp(uParentDye, zWrapDomainUv(rawUv, uDomainType), uParentRes, uDomainType, uParentCrisp);`,
    smoothTex,
    blurRadius: 'max(10.0 * uTexelSize, vec2(clamp(1.45 / max(1.0, max(64.0, uParentRes) * uSpan * max(1e-4, min(length(uInv.xy), length(uInv.zw)))), 0.006, 0.085)))',
    edgeWidth: '0.07', edgeMix: '0.55',
    postMask: '    if (uDomainType == 1) cur *= zFriezeMask(rawUv.y);\n    else if (uDomainType == 2 && uRosette.x > 0.0) cur *= zRosetteInk(rawUv, uRosette);',
  }),
});

/** The passes the three windows have alike, in the order zoomPasses (fluid-zoom-step.js) takes them. */
export const ZOOM_PASSES = [
  ZOOM_SHIFT_INIT_FS, ZOOM_CURL_FS, ZOOM_VORTICITY_CASCADE_FS, ZOOM_DIV_FS, ZOOM_PRESSURE_FS, ZOOM_GRAD_SUB_FS,
  ZOOM_ADVECT_VEL_FS, ZOOM_ADVECT_DYE_FS, ZOOM_MACCORMACK_DYE_FS,
];

export const ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  ZOOM_SHIFT_INIT_FS,
  ZOOM_CURL_FS,
  ZOOM_VORTICITY_CASCADE_FS,
  ZOOM_DIV_FS,
  ZOOM_PRESSURE_FS,
  ZOOM_GRAD_SUB_FS,
  ZOOM_ADVECT_VEL_FS,
  ZOOM_ADVECT_DYE_FS,
  ZOOM_MACCORMACK_DYE_FS,
});

const E_SPLAT_HEADER = GLSL_HDR + `
uniform sampler2D uTarget;
uniform ivec2 uSize;
uniform vec2 uOrigin;
uniform float uSpan;
` + E_SYM_UNIFORMS.replace('uniform vec4 uSymA[12];\n', '');

// The place of a texel in the cell (uvDom), in the lines of a splat's main(); beyond a strip or a rosette there is `bare`.
const splatPlaceGLSL = (bare) => `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = ${bare}; return; }
  vec2 uvDom = zWrapDomainUv(rawUv, uDomainType);`;

// `bodyLine` for every image of a splat by the cell's symmetries: `arg`, how far the texel is from it, in its radius, squared.
const splatESymLoopGLSL = (extraSym, bodyLine) => `
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k]; vec2 t = uSymT[k];${extraSym}
      vec2 uvSym = vec2(M.x * sr.x + M.y * sr.y + t.x, M.z * sr.x + M.w * sr.y + t.y);
      if (uDomainType == 0) uvSym = fract(uvSym);
      else if (uDomainType == 1) uvSym.x = fract(uvSym.x);
      vec2 duv = uvDom - uvSym;
      if (uDomainType == 0) { duv.x -= floor(duv.x + 0.5); duv.y -= floor(duv.y + 0.5); }
      else if (uDomainType == 1) { duv.x -= floor(duv.x + 0.5); }
      vec2 d = duv.x * uE1 + duv.y * uE2;
      float arg = dot(d, d) * r2Inv;
      ${bodyLine}
    }`;

// The pushes of a chunk of splats, at every image of each in the cell.
export const ZOOM_SPLAT_VEL_FS = E_SPLAT_HEADER + `
uniform vec4 uSymA[12];
uniform int uSplatCount;
uniform vec4 uSplatUVR[16];
uniform vec2 uSplatVel[16];
out vec4 o;
` + ZOOM_DOMAIN_GLSL + `
void main() {${splatPlaceGLSL('vec4(0.0, 0.0, 0.0, 1.0)')}
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  float minR = 1.15 * (uSpan / float(uSize.x));
  for (int i = 0; i < 16; i++) {
    if (i >= uSplatCount) break;
    vec4 sr = uSplatUVR[i]; vec2 sv = uSplatVel[i];
    float rEff = max(sr.z, minR), r2Inv = 1.0 / max(1e-6, rEff * rEff);` +
    splatESymLoopGLSL(' vec4 A = uSymA[k];', 'if (arg < 14.0) vel += exp(-arg) * vec2(A.x * sv.x + A.y * sv.y, A.z * sv.x + A.w * sv.y);') + `
  }
${EDGE_FLOW_GLSL}
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

// A stream's ink in the window (zStreamCopy of stream-ink.js): the fluid at a texel was, when ink was last laid,
// back along the flow that carried the dye since, and on the plane that is one vector for every copy of the nozzle.
const E_STREAM_GLSL = `
// e: from the copy to the texel, on the plane. mid: where the copy that gives most of the level stands in the
// window's square (uv: where the texel does; span: the window's side). bend: zStreamBent's; l: by what the nozzle is longer than wide (asRound).
void eStreamCopy(inout vec3 acc, inout vec4 dom, inout vec2 mid, vec2 uv, float span, vec2 e, vec2 back, vec2 bend, float back2, float cut, float inv, float times, vec2 l) {
  float e2 = dot(e, e), eb = dot(e, back), b2 = back2, before2 = -1.0, had = acc.z;
  if (times > 1.0) { vec2 a = asRound(e, l), w = asRound(back, l), n = asRound(bend, l); e2 = dot(a, a); eb = dot(a, w); b2 = dot(w, w); before2 = zStreamBent(e2, eb, b2, dot(a, n), dot(w, n), dot(n, n)); }
  if (zStreamCopy(acc, dom, e2, cut * eb, cut * cut * b2, inv, times)) { mid = uv - e / span; dom.w = 1.0 - dot(l, l); }
  if (before2 >= 0.0) acc.z = had + exp(-min(40.0, before2 * inv));
}
// The way to where a texel's fluid was when ink was last laid, by the flow at the middle of that way, as the dye's own
// trace goes (runZoomPdeStep).
vec2 eStreamBack(vec2 uv, float span, out vec2 bend) {
  vec2 mid = uv - (0.5 * uInkGap / span) * zInkFlow(uInkFlow, uv), back = -uInkGap * zInkFlow(uInkFlow, clamp(mid, vec2(0.0), vec2(1.0)));
  bend = uInkRate > 1.0 ? back + 2.0 * span * (uv - mid) : vec2(0.0);
  return back;
}
`;

// The ink of a chunk of splats: a soft spot, a spot with an edge, or a nozzle's ribbon in a stream.
export const ZOOM_SPLAT_DYE_FS = E_SPLAT_HEADER + `
uniform int uSplatCount;
uniform vec4 uSplatUVR[16];
uniform vec4 uSplatColH[16];
uniform vec2 uSplatLong[16];
uniform vec4 uSymA[12];
${STREAM_INK_UNIFORMS}out vec4 o;
` + ZOOM_DOMAIN_GLSL + ZOOM_SPLAT_INK_GLSL + E_STREAM_GLSL + `
void main() {${splatPlaceGLSL('vec4(0.0)')}
  vec4 cur = texelFetch(uTarget, ij, 0);
  float cell = uSpan / float(uSize.x), minR = 0.85 * cell;
  float friezeMask = uDomainType == 1 ? zFriezeMask(rawUv.y) : 1.0;
  float rosMask = (uDomainType == 2 && uRosette.x > 0.0) ? zRosetteInk(rawUv, uRosette) : 1.0;
  vec2 bend, back = eStreamBack(uv, uSpan, bend);
  float back2 = dot(back, back);
  vec2 rank = vec2(0.0);
  for (int i = 0; i < 16; i++) {
    if (i >= uSplatCount) break;
    vec4 sr = uSplatUVR[i], colH = uSplatColH[i];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0, rEff = max(sr.w, minR), r2Inv = 1.0 / max(1e-9, rEff * rEff), wSum = 0.0;
    if (colH.w < -0.6) {
      vec3 acc = vec3(0.0); vec4 dom = vec4(0.0, 0.0, 0.0, 1.0);
      vec2 mid = vec2(0.5);
      // (the plane's window has one texel's width everywhere: its own is its coarsest)
      float times = inkTimes(-sr.z, sr.w, rEff), coarse = zStreamCoarse(rEff, cell, times), alike = zStreamAlike(sr.z), cut = zStreamCut(rEff, back2, uInkGap, uInkLate, times, alike);` +
    splatESymLoopGLSL(' vec4 A = uSymA[k]; vec2 l = uSplatLong[i];', 'eStreamCopy(acc, dom, mid, uv, uSpan, d, back, bend, back2, cut, r2Inv, times, vec2(dot(A.xy, l), dot(A.zw, l)));') + `
      cur = zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, r2Inv, cell, coarse, uInkFlow, mid, friezeMask * rosMask, colH.rgb, -1.0 - colH.w, times, alike);
      continue;
    }` +
    splatESymLoopGLSL('', 'if (isHard > 0.5) { if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg); } else if (arg < 14.0) wSum += exp(-arg);') + `
    cur = zBlendSplatInk(cur, min(1.2, wSum) * friezeMask * rosMask, colH, 1.05, 0.50);
  }
  o = cur;
}`;

export const ZOOM_SPLAT_SHADERS = Object.freeze({
  ZOOM_SPLAT_VEL_FS,
  ZOOM_SPLAT_DYE_FS,
});

// The ink of a step in the child's window, laid only where it falls (fluid-gl-ink.js).
const ZOOM_INK_UNIFORMS = `
uniform vec2 uOrigin;
uniform float uSpan;
uniform int uDomainType;
uniform vec2 uRosette;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
`;
const ZOOM_INK_VS = GLSL_HDR + INK_TILE_VS_GLSL + ZOOM_INK_UNIFORMS + 'uniform float uInkLate;\n' + ZOOM_DOMAIN_GLSL + E_NEAR_GLSL + `
void main() {
  vec2 lo, hi;
  tileTexels(lo, hi);
  float res = float(uRes);
  vec2 uv = zWorldToRawUv(uOrigin + 0.5 * (lo + hi) / res * uSpan, uInv, uDomainType);
  // (a strip's or a rosette's coordinate is held a thousandth inside its end)
  float circle = 0.7072 * (${INK_TILE}.0 + 1.0) / res * uSpan + (uDomainType != 0 ? 0.0015 * (length(uE1) + length(uE2)) : 0.0);
  nameNearE(uv, circle, 0.85 * (uSpan / res), uE1, uE2, uDomainType != 2, uDomainType == 0, uInkLate);
  placeCorner(lo, hi, false);
}`;
// … and the ink at a texel of such a tile, of the few copies that its corners named.
const ZOOM_INK_FS = INK_FS_HEAD + ZOOM_INK_UNIFORMS + STREAM_INK_UNIFORMS + ZOOM_DOMAIN_GLSL + ZOOM_SPLAT_INK_GLSL + E_STREAM_GLSL + `
vec2 farE(vec2 uv, vec2 at) {
  vec2 duv = uv - at;
  if (uDomainType != 2) duv.x -= floor(duv.x + 0.5);
  if (uDomainType == 0) duv.y -= floor(duv.y + 0.5);
  return duv.x * uE1 + duv.y * uE2;
}
float far2(vec2 uv, vec2 at) {
  vec2 d = farE(uv, at);
  return dot(d, d);
}
void main() {
  vec2 uvNow = gl_FragCoord.xy / float(uRes);
  vec2 rawUv = zWorldToRawUv(uOrigin + uvNow * uSpan, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0); return; }
  vec2 uvDom = zWrapDomainUv(rawUv, uDomainType);
  float cell = uSpan / float(uRes), minR = 0.85 * cell;
  float mask = (uDomainType == 1 ? zFriezeMask(rawUv.y) : 1.0) * ((uDomainType == 2 && uRosette.x > 0.0) ? zRosetteInk(rawUv, uRosette) : 1.0);
  vec2 bend, back = eStreamBack(uvNow, uSpan, bend);
  float back2 = dot(back, back);` + inkLoopGLSL({
  arg: 'far2(uvDom, at.xy) * r2Inv',
  stream: {
    vars: 'vec2 rank = vec2(0.0), mid = vec2(0.5);\n    vec3 acc = vec3(0.0); vec4 dom = vec4(0.0, 0.0, 0.0, 1.0);\n    float cut = 1.0, coarse = 0.0, alike = 0.0;',
    open: 'acc = vec3(0.0); dom = vec4(0.0, 0.0, 0.0, 1.0); coarse = zStreamCoarse(r, cell, times); alike = zStreamAlike(-uInkCol[of].w); cut = zStreamCut(r, back2, uInkGap, uInkLate, times, alike);',
    copy: 'eStreamCopy(acc, dom, mid, uvNow, uSpan, farE(uvDom, at.xy), back, bend, back2, cut, r2Inv, times, inkLong(i));',
  },
  lay: '          cur = uInkHow[ink].z > 0.5 ? zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, r2Inv, cell, coarse, uInkFlow, mid, mask, uInkCol[ink].rgb, uInkHow[ink].w, times, alike) : zBlendSplatInk(cur, min(1.2, wSum) * mask, uInkCol[ink], 1.05, 0.50);',
}) + `
  o = cur;
}`;
export const ZOOM_INK = { vs: ZOOM_INK_VS, fs: ZOOM_INK_FS };
export const ZOOM_INK_SHADERS = Object.freeze({ ZOOM_INK_VS, ZOOM_INK_FS });
