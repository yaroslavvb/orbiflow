// fluid-shaders-fold.js — How a place of the piece's pictures comes home to the piece: the tables that say where each texel's own
// place is (BAKE_FOLD_LUT_FS), the pictures of one piece read into those of the next as a slider moves it (REMAP_FS), and the
// passes that give every copy the flow and the ink of the first (SYNC_VEL_FS, SYNC_DYE_FS).

import {
  GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, buildCatmull5TapGLSL, worstWallGLSL, overWallXYGLSL, E_SYM_MATS_GLSL,
  ROSETTE_GLSL, COLOR_TWIST_GLSL, FOLD_AT_HOME_GLSL, FOLD_DYE_GLSL,
} from './fluid-shaders-common.js';

const WORST_WALL_GLSL = worstWallGLSL('worstWallSim') + overWallXYGLSL('overWallSim');

// On the plane: the copy of the place, by the cell's symmetries, that lies nearest `refExpr` (bestUv), and which one (bestK).
function euclidVoronoiGLSL(refExpr) {
  return `
    vec2 bestUv = uv;
    float bestD2 = 1e9;
    int bestK = 0;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + t.x, M.z * uv.x + M.w * uv.y + t.y);
      uvk.x = fract(uvk.x);
      if (uFrieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - (${refExpr});
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) { bestD2 = d2; bestUv = uvk; bestK = k; }
    }`;
}

// Over the wall `best` by its whole matrix, for a flow, which must be turned back: the way so far is kept in Mfold and detSign.
const OVER_WALL_KEPT_GLSL = `      mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
      detSign *= uWallW[best].w;`;

// The two tables of the fold: for the ink, where a texel's own place on the piece is, and the turn of its colours (foldDye reads
// it); for the flow, that place (its sign: whether the way there mirrors) and the turn of a vector on the way.
export const BAKE_FOLD_LUT_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform int uMode;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
` + E_SYM_MATS_GLSL + `uniform vec4 uSymA[12];
uniform int uRes;
uniform int uIsVel;
uniform float uInkBeside;
out vec4 o;` + HYP_MINKOWSKI_GLSL + WORST_WALL_GLSL + COLOR_TWIST_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  if (uMode == 1) {
    if (uSymCount <= 1) { o = uIsVel == 0 ? ${FOLD_AT_HOME_GLSL} : vec4(uv, 0.0, 0.0); return; }` +
    euclidVoronoiGLSL('vec2(0.1731, 0.3147)') + `
    if (bestK == 0) { o = uIsVel == 0 ? ${FOLD_AT_HOME_GLSL} : vec4(uv, 0.0, 0.0); return; }
    if (uIsVel == 0) { o = vec4(bestUv, 0.0, 0.0); return; }
    vec4 A = uSymA[bestK];
    float detA = A.x * A.w - A.y * A.z;
    float uIn = max(1e-4, bestUv.x);
    vec2 cs = vec2(A.x, A.z);
    float clen = length(cs);
    cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
    o = vec4(detA < 0.0 ? -uIn : uIn, bestUv.y, cs.x, cs.y);
    return;
  }
  vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
  float r2Raw = dot(z, z);
  if (r2Raw >= 0.996) z *= inversesqrt(r2Raw) * sqrt(0.996);
  vec3 q = fromDisc(z);
  mat3 Mfold = mat3(1.0);
  float detSign = 1.0;
  int steps = 0;
  ivec3 perm = inkHome();
  if (uSheets != 0) perm.z = sheetAt(uv);
  bool noSheet = uSheets != 0 && perm.z >= uSheets;                  // (a square that is left over)
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh || noSheet) break;
    int best = worstWallSim(q);
    if (best < 0) break;
    if (wallsTell()) perm = crossInk(perm, int(uWallInv0[best].w + 0.5));
    if (uIsVel == 0) {
      q = overWallSim(q, best);
    } else {
${OVER_WALL_KEPT_GLSL}
    }
    steps++;
  }
  if (uIsVel == 0) {
    if (steps == 0) { o = ${FOLD_AT_HOME_GLSL}; return; }
    vec2 uvIn = zToUv(toDisc(q), uDomCenter, uDomHalf, perm.z);
    float code = uColorSym != 0 ? float(inkCode(perm)) : 0.0;
    o = vec4(uvIn.x + uInkBeside * code, uvIn.y, 0.0, code / 64.0);
    return;
  }
  if (steps == 0) {
    int side = uRes / sheetsAcross();
    ivec2 ij = ivec2(gl_FragCoord.xy) % side;
    bool onBorder = (ij.x == 0 || ij.x == side - 1 || ij.y == 0 || ij.y == side - 1);
    o = (r2Raw >= 0.94 || onBorder || noSheet) ? vec4(-2.0, 0.0, 0.0, 0.0) : vec4(uv, 0.0, 0.0);
    return;
  }
  vec2 zIn = toDisc(q);
  vec2 uvIn = zToUv(zIn, uDomCenter, uDomHalf, perm.z);
  vec3 w1 = Mfold * e1Vec(z);
  vec2 cs = vec2(mdot(w1, e1Vec(zIn)), mdot(w1, e2Vec(zIn)));
  float clen = length(cs);
  cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
  o = vec4(detSign < 0.0 ? -uvIn.x : uvIn.x, uvIn.y, cs.x, cs.y);
}`;

const REMAP_CATMULL_GLSL = buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  vec2 lo = vec2(0.5 / res), hi = vec2(1.0 - 0.5 / res);`,
  sample: (c) => `textureLod(tex, clamp(${c}, lo, hi), 0.0)`,
});

// (REMAP_FS on the plane: a place goes over by the change of the lattice's basis, uEuclidU, and after a Cut of 2222 aside by
// uEuclidT.xy, with the flow turned back by the angle uEuclidT.z: fluid-domain-remap.js. uIsVel: 1 the flow, 0 the ink, 2 the
// sparks, whose picture holds their places) …
const REMAP_PLANE_GLSL = `  if (uMode == 1) {
    if (uIsVel == 2) {
      vec4 s = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
      if (s.z >= 1.0e5) { o = s; return; }
      vec2 nuv = fract(vec2(uEuclidU.x * s.x + uEuclidU.y * s.y, uEuclidU.z * s.x + uEuclidU.w * s.y) + uEuclidT.xy);
      o = vec4(nuv, s.z, s.w);
      return;
    }
    vec2 uv = gl_FragCoord.xy / float(uRes);
    vec2 oldUv = fract(vec2(uEuclidU.x * uv.x + uEuclidU.y * uv.y, uEuclidU.z * uv.x + uEuclidU.w * uv.y) + uEuclidT.xy);
    o = texture(uSrc, oldUv);
    if (uEuclidT.z != 0.0) { float c = cos(uEuclidT.z), s = sin(uEuclidT.z); o.xy = vec2(c * o.x + s * o.y, c * o.y - s * o.x); }
    return;
  }`;

// … and the sparks on the disc: each place that their picture holds goes over by itself, and home to the new piece. Where the old one had sheets (fluid-sheets.js) a pass takes over what was on one of them, uOldSquare: the square that it had, and how many of those stood
// in a row. The new one's count of sheets begins on its first; or each goes to the sheet of its number (uSpread), as they are laid at first (fluid-shaders-sparks.js).
const REMAP_SPARKS_GLSL = `  if (uIsVel == 2) {
    vec4 s = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
    if (s.z >= 1.0e5) { o = s; return; }
    vec3 qs;
    // (the pieces lie over one another by one motion, or place by place: fluid-slide-gl.js)
    if (uByPlaces != 0) qs = fromDisc(texture(uPlaces, s.xy).xy);
    else {
      vec2 at = s.xy * uOldSquare.z - uOldSquare.xy;
      if (any(greaterThan(abs(at - 0.5), vec2(0.5)))) discard;
      qs = uRemapInv * fromDisc(uOldDomCenter + (at * 2.0 - 1.0) * uOldDomHalf);
    }
    qs.z = sqrt(1.0 + qs.x * qs.x + qs.y * qs.y);
    ivec3 perm = ivec3(0);
    for (int step = 0; step < 48; step++) {
      if (step >= uMaxFoldSteps) break;
      int best = worstWallSim(qs);
      if (best < 0) break;
      qs = overWallSim(qs, best);
      if (uSheets != 0) perm = crossInk(perm, int(uWallInv0[best].w + 0.5));
    }
    if (uSpread != 0) perm.z = int(gl_FragCoord.x) % max(1, uSheets);
    vec2 uf = atOf(toDisc(qs), uNewDomCenter, uNewDomHalf);
    if (uf.x < 0.0 || uf.x > 1.0 || uf.y < 0.0 || uf.y > 1.0) { o = vec4(onSheet(vec2(0.5), 0), 1.0e4, s.w); return; }
    o = vec4(onSheet(clamp(uf, 0.001, 0.999), perm.z), s.z, s.w);
    return;
  }`;

// The piece before, from which that of now has its pictures: inkWas, its ink at a place `q` of its plane, in the colours of this one; and flowWas, its flow there, by its own two directions at the place where q comes home to, which q then is; Mfold and
// detSign: the way there, on top of what they were. By REMAP_FS, and where a slider makes another shape of the piece by SLIDE_FS (fluid-slide-shaders.js).
//
// A place outside the piece comes home by the table of its fold, which says it for the middles of the texels alone: beside the piece's far corners, where a texel is as wide as a dozen in its middle, that is a picture in squares. REMAP_FS takes it so, for what lies
// outside is made again from the piece after it (runSyncDye). `isExact`: it goes over the walls.
export const pieceWasGLSL = (isExact) => `
uniform sampler2D uSrc;
uniform sampler2D uOldFoldDye;
uniform float uOldInradiusCosh;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uOldDomCenter;
uniform vec2 uOldDomHalf;
uniform int uRes;
uniform mat3 uInkAfter;                  // (from the colours of the piece before to those of this one, where walls carry any: tc-inks.js, inkBetween)
uniform int uOldSheet;` + WORST_WALL_GLSL + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + `
vec4 sampleDyeCrispClamp(sampler2D tex, vec2 uv, float res) {
` + REMAP_CATMULL_GLSL + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
vec4 inkWas(vec3 q) {
  vec4 c;
  if (q.z <= uOldInradiusCosh) {
    c = sampleDyeCrispClamp(uSrc, zToUv(toDisc(q), uOldDomCenter, uOldDomHalf, uOldSheet), float(uRes));
    return vec4(uInkAfter * c.rgb, c.a);
  }
  vec2 uv1 = atOf(toDisc(q), uOldDomCenter, uOldDomHalf);
  if (uv1.x >= 0.002 && uv1.x <= 0.998 && uv1.y >= 0.002 && uv1.y <= 0.998) {
    uv1 = onSheet(uv1, uOldSheet);
    vec4 f = foldDye(texture(uOldFoldDye, uv1));
${isExact ? `    if (f.z > 0.5) {
      c = sampleDyeCrispClamp(uSrc, uv1, float(uRes));
      return vec4(uInkAfter * c.rgb, c.a);
    }` : `    c = sampleDyeCrispClamp(uSrc, f.z > 0.5 ? uv1 : f.xy, float(uRes));
    return vec4(uInkAfter * (uColorSym != 0 && f.z <= 0.5 ? inkTwist(c.rgb, foldCode(f)) : c.rgb), c.a);`}
  }
  ivec3 perm = inkHome();
  if (uSheets != 0) perm.z = uOldSheet;
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uOldInradiusCosh) break;
    int best = worstWallSim(q);
    if (best < 0) break;
    if (wallsTell()) perm = crossInk(perm, int(uWallInv0[best].w + 0.5));
    q = overWallSim(q, best);
  }
  c = sampleDyeCrispClamp(uSrc, zToUv(toDisc(q), uOldDomCenter, uOldDomHalf, perm.z), float(uRes));
  return vec4(uInkAfter * (uColorSym != 0 ? inkTurned(c.rgb, perm) : c.rgb), c.a);
}
vec2 flowWas(inout vec3 q, inout mat3 Mfold, inout float detSign) {
  ivec3 perm = inkHome();
  if (uSheets != 0) perm.z = uOldSheet;
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uOldInradiusCosh) break;
    int best = worstWallSim(q);
    if (best < 0) break;
    if (wallsTell()) perm = crossInk(perm, int(uWallInv0[best].w + 0.5));
${OVER_WALL_KEPT_GLSL}
  }
  return texture(uSrc, zToUv(toDisc(q), uOldDomCenter, uOldDomHalf, perm.z)).xy;
}`;

// The flow, the ink or the sparks of the piece before, read into the pictures of the piece that has taken its place. Where this one has sheets (fluid-sheets.js) a pass fills the square of one of them, uNewSquare: its corner, in texels, and its side. The
// place that it begins from in the piece before is another one for each, and so is the sheet there, uOldSheet; uSheets is how many that piece had.
export const REMAP_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform vec2 uNewDomCenter;
uniform vec2 uNewDomHalf;
uniform int uIsVel;
uniform int uMode;
uniform vec4 uEuclidU;
uniform vec3 uEuclidT;
uniform mat3 uRemapM;
uniform mat3 uRemapInv;
uniform float uHeldBy;                   // a tube on its ring or its strip, whose Length a slider has pulled: a place goes so many times as far along the waist as it stands from the place that is held, in the picture (fluid-ring-round.js, goesWithShape); else 0
uniform mat3 uToPiece;                   // … the picture to this piece, and back
uniform mat3 uFromPiece;
uniform vec3 uNewSquare;
uniform vec3 uOldSquare;
uniform sampler2D uPlaces;
uniform int uByPlaces;
uniform int uSpread;
out vec4 o;` + HYP_MINKOWSKI_GLSL + pieceWasGLSL(false) + `
void main() {
${REMAP_PLANE_GLSL}
${REMAP_SPARKS_GLSL}
  vec2 uv = (gl_FragCoord.xy - uNewSquare.xy) / uNewSquare.z;
  vec2 zNew = uNewDomCenter + (uv * 2.0 - 1.0) * uNewDomHalf;
  float r2 = dot(zNew, zNew);
  if (r2 >= 0.996) zNew *= inversesqrt(r2) * sqrt(0.996);
  mat3 way = uRemapM;
  if (uHeldBy != 0.0) {
    vec3 p = uFromPiece * fromDisc(zNew);
    float x = p.x * inversesqrt(1.0 + p.y * p.y), on = uHeldBy * sign(x) * log(abs(x) + sqrt(x * x + 1.0));
    way = way * uToPiece * mat3(cosh(on), 0.0, sinh(on), 0.0, 1.0, 0.0, sinh(on), 0.0, cosh(on)) * uFromPiece;
  }
  vec3 q = way * fromDisc(zNew);
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  if (uIsVel == 0) { o = inkWas(q); return; }
  mat3 Mfold = way;
  float detSign = determinant(way) < 0.0 ? -1.0 : 1.0;
  vec2 u = flowWas(q, Mfold, detSign), zOld = toDisc(q);
  vec3 w1 = Mfold * e1Vec(zNew);
  vec2 cs = vec2(mdot(w1, e1Vec(zOld)), mdot(w1, e2Vec(zOld)));
  float clen = length(cs);
  cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
  o = vec4(cs.x * u.x + cs.y * u.y, detSign * (-cs.y * u.x + cs.x * u.y), 0.0, 1.0);
}`;

// The same flow in every copy: on the plane the mean over the cell's symmetries, on the disc the piece's own, turned.
export const SYNC_VEL_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
` + E_SYM_MATS_GLSL + `uniform vec4 uSymA[12];
out vec4 o;` + ROSETTE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    vec2 uv = gl_FragCoord.xy / float(uRes);
    vec2 sumV = vec2(0.0);
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k], A = uSymA[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + t.x, M.z * uv.x + M.w * uv.y + t.y);
      uvk.x = fract(uvk.x);
      uvk.y = uFrieze == 0 ? fract(uvk.y) : clamp(uvk.y, 0.001, 0.999);
      vec2 vk = (k == 0) ? texelFetch(uVelocity, ij, 0).xy : texture(uVelocity, uvk).xy;
      sumV += vec2(A.x * vk.x + A.z * vk.y, A.y * vk.x + A.w * vk.y);
    }
    vec2 outV = sumV / float(max(1, uSymCount));
    if (uFrieze != 0) outV *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    if (uRosette.x > 0.0) outV *= rosetteFlow(uv);
    o = vec4(outV, 0.0, 1.0);
    return;
  }
  vec4 f = texelFetch(uFoldSim, ij, 0);
  if (dot(f.zw, f.zw) < 0.25) {
    o = f.x < -1.5 ? vec4(0.0, 0.0, 0.0, 1.0) : texelFetch(uVelocity, ij, 0);
    return;
  }
  float sigma = f.x < 0.0 ? -1.0 : 1.0;
  vec2 u = texture(uVelocity, vec2(abs(f.x), f.y)).xy;
  o = vec4(f.z * u.x + f.w * u.y, sigma * (-f.w * u.x + f.z * u.y), 0.0, 1.0);
}`;

// The same ink in every copy: the piece's own.
export const SYNC_DYE_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uE1;
uniform vec2 uE2;
` + E_SYM_MATS_GLSL + `out vec4 o;` + ROSETTE_GLSL + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    vec2 uv = gl_FragCoord.xy / float(uRes);` +
    euclidVoronoiGLSL('uDomCenter') + `
    vec4 col = (bestK == 0) ? texelFetch(uDye, ij, 0) : textureLod(uDye, bestUv, 0.0);
    if (uFrieze != 0) col *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
    if (uRosette.x > 0.0) col *= rosetteInk(uv);
    o = col;
    return;
  }
  vec4 f = foldDye(texelFetch(uFoldDye, ij, 0));
  if (f.z > 0.5) { o = texelFetch(uDye, ij, 0); return; }
  o = textureLod(uDye, f.xy, 0.0);
  if (uColorSym != 0) o.rgb = inkTwist(o.rgb, foldCode(f));
}`;
