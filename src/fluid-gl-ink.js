// fluid-gl-ink.js — The ink of the jets, laid only where it falls.
//
// A jet's ink is a small round spot: a step lays some tens of them, and between them they cover a few hundredths of
// the piece's picture. They were laid twelve at a time by passes over the whole of it, in which every texel asked
// every copy of every spot whether it was near; and with a share of a period on a generator the piece holds three
// times the jets, so that a step of 3333 took five such passes over the piece and seven over the child's window,
// each texel of which folded itself home again every time: 11.7 ms of a frame's 16.6 here, on an M4 (his notes of
// Sat 12 Dec 2026, 08:30, "I'm scrolling on 33333 and it's actually quite slow right now", and of Fri 11 Dec, 10:23,
// "I'm seeing a lot of skips when I'm scrolling, this was the 632 jets animation, with the time offset").
//
// Here the picture is cut in tiles of sixteen texels. The corner of a tile asks, for the whole tile, which copies
// come near it; a tile that none comes near is never drawn; and the texels of the others ask the few copies that the
// tile names. The sum and the colour at a texel are those of the passes there were (BATCH_SPLAT_DYE_FS,
// HYP_ZOOM_SPLAT_DYE_FS, ZOOM_SPLAT_DYE_FS), and the whole step is one draw into the picture as it stands: ink over
// ink is the graphics card's own blending.

import { defineFlag, flag } from './flags.js';
import {
  GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, NARROW_INK_GLSL, INK_WAY_GLSL, blendInkIntoCurGLSL, inkKind, FOLD_DYE_GLSL,
} from './fluid-shaders-common.js';
import { COLOR_TWIST_GLSL } from './fluid-shaders-sim.js';
import { createGlBuffer } from './gl-utils.js';
import { theLine } from './card-line.js';
import { isPureCuspWell } from './fluid-gl-cusps.js';
import { DEFAULT_E_SYMS } from './fluid-gl-programs.js';
import { turnInk, inkCodes, inkOfCode } from './color-sym.js';
import { packInkWas } from './fluid-zoom-core.js';
import { ZOOM_SPLAT_INK_GLSL, STREAM_INK_UNIFORMS, H_STREAM_COPY_GLSL } from './stream-ink.js';
import { SHEET_RANGE_GLSL, sheetRange } from './fluid-sheets.js';

defineFlag('fluid.inkTiles', true, {
  desc: 'Lay the ink of a step in one draw over the tiles it falls on, instead of passes over the whole picture',
});

/** A tile's side in texels, the copies and the inks of one draw, and how many copies a tile can name. */
export const INK_TILE = 16;
export const INK_COPIES = 240;
export const INK_INKS = 240;
export const INK_LIST = 16;
const INK_FLOATS = (INK_COPIES + 2 * INK_INKS) * 4 + 2 * INK_COPIES;
const OFF_COL = INK_COPIES * 4;
const OFF_HOW = OFF_COL + INK_INKS * 4, OFF_LONG = OFF_HOW + INK_INKS * 4;
const MAX_COPIES_OF_ONE = 12, ROUND = [0, 0];
const keepH = [];

const INK_BLOCK_GLSL = `
layout(std140) uniform InkBlock {
  vec4 uInkAt[${INK_COPIES}];
  vec4 uInkCol[${INK_INKS}];
  vec4 uInkHow[${INK_INKS}];
  vec4 uInkLong[${INK_COPIES / 2}];
};
uniform int uInkCount;
uniform int uRes;
// (by what the nozzle of a copy is longer along its jet than wide, asRound: two copies to a row)
vec2 inkLong(int i) { vec4 l = uInkLong[i >> 1]; return (i & 1) == 0 ? l.xy : l.zw; }
// (how wide an ink is as far as a copy of it is listed: the way on which a narrow nozzle's is laid reaches no farther than the spot of the full size, NARROW_INK_GLSL)
float inkFar(int of) { return uInkHow[of].x * max(1.0, -uInkCol[of].w); }
`;

/** Shared tile-copy bit-packing list declaration & `nameCopy` helper (ink passes and hyp-zoom). */
export const INK_TILE_LIST_GLSL = `
flat out uvec4 vList;
flat out int vAll;
uvec4 tileList = uvec4(0xffffffffu);
int tileCount = 0;
void nameCopy(int i) {
  if (tileCount < ${INK_LIST}) {
    uint bits = (255u ^ uint(i)) << uint(8 * (tileCount & 3));
    int at = tileCount >> 2;
    if (at == 0) tileList.x ^= bits;
    else if (at == 1) tileList.y ^= bits;
    else if (at == 2) tileList.z ^= bits;
    else tileList.w ^= bits;
  }
  tileCount++;
}
`;

/** The corner of a tile: which texels it has, and the list that it makes for all of them. */
const INK_TILE_VS_GLSL = INK_BLOCK_GLSL + INK_TILE_LIST_GLSL + `
void tileTexels(out vec2 lo, out vec2 hi) {
  int across = (uRes + ${INK_TILE - 1}) / ${INK_TILE};
  int tile = gl_VertexID / 6;
  lo = vec2(ivec2(tile % across, tile / across) * ${INK_TILE});
  hi = min(lo + ${INK_TILE}.0, vec2(float(uRes)));
}
void placeCorner(vec2 lo, vec2 hi, bool all) {
  vList = tileList;
  vAll = all || tileCount > ${INK_LIST} ? 1 : 0;
  if (!all && tileCount == 0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int c = gl_VertexID % 6;
  vec2 k = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : 0.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0);
  gl_Position = vec4(mix(lo, hi, k) * (2.0 / float(uRes)) - 1.0, 0.0, 1.0);
}`;

// A wall or a long list makes a tile test the entire draw. In H reject distant
// copies before fetching the ink's radius and colour. The widest spot uses the
// same grid floor as the final test, with room above the soft cutoff of 14.
// Copies are ordered by ink, so skipping a zero weight can only delay a flush.
// (`late`: how many times further a window lists a stream's copy when its lay comes late, STREAM_INK.late)
const hypReach = (late) => `
    float widest = max(uInkHow[0].y, minR);
    float reach2 = 14.1 * ${late ? `${late} * ${late} * ` : ''}max(1e-9, widest * widest);`;
const hypDistance = `
      float d2 = 2.0 * max(0.0, q.z * at.z - q.x * at.x - q.y * at.y - 1.0);
      if (d2 > reach2) continue;`;

/**
 * Which of a tile's copies a texel asks (vAll 1: every one there is), and the ink of one after another, in the order of the queue. `sheet`: the one that the texel's place is on, on a hyperbolic piece whose copies are packed sheet by sheet
 * (SHEET_RANGE_GLSL, fluid-sheets.js). `narrow`: the statement that adds a copy of a nozzle narrower than the full size to wSum (NARROW_INK_GLSL), where a jet's ink is no stream's.
 */
const inkLoopGLSL = ({ arg, lay, radius = 'minR', hyperbolic = false, sheet = '0', stream = null, narrow = '' }) => `
  vec4 cur = vec4(0.0);
  {
    ivec2 mine = ${hyperbolic ? `ofSheet(${sheet}, uInkCount)` : 'ivec2(0, uInkCount)'};
    int ink = -1;
    float wSum = 0.0, r2Inv = 1.0, times = 1.0;
    bool hard = false;${stream ? `\n    bool swept = false;\n    ${stream.vars}` : ''}${hyperbolic ? hypReach(stream && stream.late) : ''}
    int most = vAll == 1 ? ${INK_COPIES} : ${INK_LIST};
    for (int n = 0; n < ${INK_COPIES}; n++) {
      if (n >= most) break;
      int i = vAll == 1 ? mine.x + n : int((vList[n >> 2] >> uint(8 * (n & 3))) & 255u);
      if (i >= mine.y) break;${hyperbolic ? '\n      if (i < mine.x) continue;' : ''}
      vec4 at = uInkAt[i];${hyperbolic ? hypDistance : ''}
      int of = int(at.w + 0.5);
      if (of != ink) {
        if (wSum > 1e-5) {
${lay}
        }
        ink = of;
        wSum = 0.0;
        float r = max(uInkHow[of].x, ${radius});
        r2Inv = 1.0 / max(1e-9, r * r);
        times = inkTimes(uInkCol[of].w, uInkHow[of].x, r);
        hard = uInkCol[of].w >= 0.5;${stream ? `\n        swept = uInkHow[of].z > 0.5;\n        if (swept) { ${stream.open} }` : ''}
      }${stream ? `\n      if (swept) { ${stream.copy} wSum = 1.0; continue; }` : ''}${narrow ? `\n      if (times > 1.0) { ${narrow} continue; }` : ''}
      float arg = ${hyperbolic ? 'd2 * r2Inv' : arg};
      if (hard) { if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg); }
      else if (arg < 14.0) wSum += exp(-arg);
    }
    if (wSum > 1e-5) {
${lay}
    }
  }`;

const INK_FS_HEAD = GLSL_HDR + INK_BLOCK_GLSL + `
flat in uvec4 vList;
flat in int vAll;
out vec4 o;
`;

// On the hyperbolic plane. A tile's texels are in a circle round its middle, and its middle is brought home to the
// piece. When that circle is whole inside the piece every texel comes home by the same element, and the copies near
// the circle are all there is. When it lies over a wall the texels of its two sides come home to two places, and the
// tile takes every copy, as the passes did.
const H_NEAR_GLSL = SHEET_RANGE_GLSL + `
float spread(vec2 a, vec2 b) { vec2 d = a - b; return 2.0 * dot(d, d) / max(1e-9, (1.0 - dot(a, a)) * (1.0 - dot(b, b))); }
vec2 inDisc(vec2 z) { float r2 = dot(z, z); return r2 >= 0.996 ? z * (inversesqrt(r2) * sqrt(0.996)) : z; }
// late: how many times further a stream's copy is listed (a lay that comes late, STREAM_INK.late).
void nameNearH(vec3 q, float circle, float minR, int sheet, float late) {
  float sinhC = sqrt(circle * (circle + 2.0));
  ivec2 mine = ofSheet(sheet, uInkCount);
  int ink = -1;
  float reach = 0.0;
  for (int i = mine.x; i < ${INK_COPIES}; i++) {
    if (i >= mine.y) break;
    vec4 at = uInkAt[i];
    int of = int(at.w + 0.5);
    if (of != ink) {
      ink = of;
      float r = max(inkFar(of), minR), c = (uInkCol[of].w >= 0.5 ? 0.5 : (uInkHow[of].z > 0.5 ? 7.0 * late * late : 7.0)) * r * r;
      reach = c + circle + c * circle + sqrt(c * (c + 2.0)) * sinhC;
    }
    float away = q.z * at.z - q.x * at.x - q.y * at.y - 1.0;
    if (away <= reach * 1.02 + 4e-6 * q.z * at.z) nameCopy(i);
  }
}
`;

/** The ink of the piece's own picture (the parent) on the hyperbolic plane. `late`: how many times further a stream's copy is listed. */
const inkHVs = (late) => GLSL_HDR + WALL_UBO_GLSL + INK_TILE_VS_GLSL + `${late === '1.0' ? '' : `
uniform float ${late};`}
uniform sampler2D uFoldDye;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uWallCount;` + HYP_MINKOWSKI_GLSL + H_NEAR_GLSL + FOLD_DYE_GLSL + `
void main() {
  vec2 lo, hi;
  tileTexels(lo, hi);
  float res = float(uRes);
  vec2 mid = floor(0.5 * (lo + hi)), uv = (mid + 0.5) / res, z = inDisc(uvToZ(uv, uDomCenter, uDomHalf));
  float circle = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 far = vec2((k & 1) == 0 ? lo.x - 1.5 : hi.x + 1.5, (k & 2) == 0 ? lo.y - 1.5 : hi.y + 1.5) / res;
    // (reckoned from the middle: past the side of a sheet's square, fluid-sheets.js, begins another)
    circle = max(circle, spread(z, inDisc(uvToZ(uv, uDomCenter, uDomHalf) + 2.0 * (far - uv) * uDomHalf)));
  }
  vec4 f = foldDye(texelFetch(uFoldDye, ivec2(mid), 0));
  vec2 home = f.z > 0.5 ? uv : f.xy;
  vec3 q = fromDisc(uvToZ(home, uDomCenter, uDomHalf));
  float sinhC = sqrt(circle * (circle + 2.0)), inside = 1e6;
  for (int i = 0; i < 48; i++) {
    if (i >= uWallCount) break;
    vec3 w = uWallW[i].xyz;
    inside = min(inside, (q.z * w.z - q.x * w.x - q.y * w.y - q.z) * inversesqrt(2.0 * max(1e-6, w.z - 1.0)));
  }
  bool overWall = inside <= sinhC * 1.02 + 1e-4;
  // (the grid's own cell is the least radius a spot has, and it is largest at the side of the circle away from the middle)
  float lam = 1.0 + q.z * (1.0 + circle) + sqrt(max(0.0, q.z * q.z - 1.0)) * sinhC;
  if (!overWall) nameNearH(q, circle, 0.85 * ((uDomHalf.x + uDomHalf.y) / res) * min(lam, 133.4), sheetAt(home), ${late});
  placeCorner(lo, hi, overWall);
}`;
export const INK_H_VS = inkHVs('1.0');

export const INK_H_FS = INK_FS_HEAD + `
uniform sampler2D uFoldDye;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;` + HYP_MINKOWSKI_GLSL + SHEET_RANGE_GLSL + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + NARROW_INK_GLSL + INK_WAY_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 f = foldDye(texelFetch(uFoldDye, ivec2(gl_FragCoord.xy), 0));
  bool isHome = f.z > 0.5;
  vec2 uvDom = isHome ? uv : f.xy;
  vec2 z = uvToZ(uvDom, uDomCenter, uDomHalf);
  if (!(dot(z, z) < 0.996)) { o = vec4(0.0); return; }
  float minR = 0.85 * ((uDomHalf.x + uDomHalf.y) / float(uRes)) * lamH(uvDom, uDomCenter, uDomHalf);
  vec3 q = fromDisc(z);
  vec2 way = inkWay(uvDom);` + inkLoopGLSL({
  hyperbolic: true, sheet: 'sheetAt(uvDom)',
  narrow: 'wSum += spotAlong(lineOnDisc(at.xyz, z), way, inkLong(i), r2Inv);',
  lay: blendInkIntoCurGLSL('min(1.2, wSum)', 'uInkCol[ink].rgb', 'uInkCol[ink].w', '          ', 'times'),
}) + `
  if (uColorSym != 0 && !isHome) cur.rgb = inkTwist(cur.rgb, foldCode(f));
  o = cur;
}`;

/**
 * The same with the streams of the jets as ribbons that have a side (STREAM_INK, stream-ink.js), as a window of finer ink lays them: for the grid of a piece whose ink is worn by a figure, which has no such window (plan-surface.js, coatInk).
 * A round soft spot is as soft as it is wide on a grid as fine as you like, and a jet left its nozzle on the figure with a glow of 40 px along its side, where the Pattern had an edge of three. The piece's texel is its own home, and its fluid
 * was, when ink was last laid, where the carrying of such an ink takes it from. (A pencil's ink and a well's is laid as ever.)
 */
export const INK_H_RIBBON_VS = inkHVs('uInkLate');
export const INK_H_RIBBON_FS = INK_FS_HEAD + `
uniform sampler2D uFoldDye;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
${STREAM_INK_UNIFORMS}` + HYP_MINKOWSKI_GLSL + SHEET_RANGE_GLSL + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + ZOOM_SPLAT_INK_GLSL + H_STREAM_COPY_GLSL + `
float lamOf(vec2 z) { return 2.0 / (1.0 - min(dot(z, z), 0.985)); }
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 f = foldDye(texelFetch(uFoldDye, ivec2(gl_FragCoord.xy), 0));
  bool isHome = f.z > 0.5;
  vec2 uvDom = isHome ? uv : f.xy, z = uvToZ(uvDom, uDomCenter, uDomHalf);
  if (!(dot(z, z) < 0.996)) { o = vec4(0.0); return; }
  int sheet = sheetAt(uvDom);
  // (a texel's side in the disc, and on the surface; and where the piece's are the coarsest, of those that are no farther out than 0.6 of the disc: hStreamWide of the window's)
  vec2 corner = abs(uDomCenter) + uDomHalf / float(sheetsAcross());
  float texel = (uDomHalf.x + uDomHalf.y) / float(uRes), lam = lamOf(z), cell = texel * lam, minR = 0.85 * cell, wide = texel * 2.0 / (1.0 - min(0.36, dot(corner, corner)));
  vec3 q = fromDisc(z);
  // (back by the flow at the middle of the way, and round its bend, hStreamBack of the window's: as such an ink is carried, DYE_MIDWAY_GLSL, and by the same reading of the flow. So the side of this lay joins what the last one's was carried to. While the
  //  piece was carried by the flow at the texel the two were 1 to 4 cells apart where a fast stream turns, and it had a comb along its outside, a tooth to a step: 237 at nozzles of 0.8, Tue 29 Dec 2026)
  vec2 zMid = z - (0.5 * uInkGap / lam) * texture(uInkFlow, uvDom).xy, zWas = z - (uInkGap / lamOf(zMid)) * texture(uInkFlow, zToUv(zMid, uDomCenter, uDomHalf, sheet)).xy;
  vec3 back = fromDisc(zWas) - q, bend = uInkRate > 1.0 ? back - 2.0 * (fromDisc(zMid) - q) : vec3(0.0);
  float back2 = max(0.0, mdot(back, back));` + inkLoopGLSL({
  hyperbolic: true, sheet: 'sheet',
  stream: {
    vars: 'vec2 rank = vec2(0.0);\n    vec3 acc = vec3(0.0), domAt = vec3(0.0, 0.0, 1.0); vec4 dom = vec4(0.0, 0.0, 0.0, 1.0);\n    float cut = 1.0, coarse = 0.0, alike = 0.0;',
    open: 'acc = vec3(0.0); dom = vec4(0.0, 0.0, 0.0, 1.0); coarse = zStreamCoarse(r, wide, times); alike = zStreamAlike(-uInkCol[of].w); cut = zStreamCut(r, back2, uInkGap, uInkLate, times, alike);',
    copy: 'hStreamCopy(acc, dom, domAt, q, at.xyz, back, bend, back2, cut, r2Inv, times, inkLong(i));',
    late: 'uInkLate',
  },
  lay: `          if (uInkHow[ink].z > 0.5) cur = zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, r2Inv, cell, coarse, uInkFlow, zToUv(toDisc(domAt), uDomCenter, uDomHalf, sheet), 1.0, uInkCol[ink].rgb, uInkHow[ink].w, times, alike);
          else {
${blendInkIntoCurGLSL('min(1.2, wSum)', 'uInkCol[ink].rgb', 'uInkCol[ink].w', '            ', 'times')}
          }`,
}) + `
  if (uColorSym != 0 && !isHome) cur.rgb = inkTwist(cur.rgb, foldCode(f));
  o = cur;
}`;

/** The ink of the piece's own picture on the plane: every image of a spot is listed, and the cell is its own neighbour. */
const E_NEAR_GLSL = `
// late: how many times further a stream's copy is listed (a window whose lay comes late, STREAM_INK.late).
void nameNearE(vec2 uv, float circle, float minR, vec2 e1, vec2 e2, bool wrapX, bool wrapY, float late) {
  int ink = -1;
  float reach = 0.0;
  for (int i = 0; i < ${INK_COPIES}; i++) {
    if (i >= uInkCount) break;
    vec4 at = uInkAt[i];
    int of = int(at.w + 0.5);
    if (of != ink) {
      ink = of;
      float r = max(inkFar(of), minR) * (uInkCol[of].w >= 0.5 ? 1.0 : (uInkHow[of].z > 0.5 ? 3.7417 * late : 3.7417)) + circle;
      reach = r * r * 1.001;
    }
    vec2 d = uv - at.xy;
    if (wrapX) d.x -= floor(d.x + 0.5);
    if (wrapY) d.y -= floor(d.y + 0.5);
    // (the texels of one tile can be nearest to two images of one spot, and in a slant cell the rounded one is not the nearest)
    vec2 s = vec2(wrapX ? (d.x > 0.0 ? -1.0 : 1.0) : 0.0, wrapY ? (d.y > 0.0 ? -1.0 : 1.0) : 0.0);
    vec2 a = d.x * e1 + d.y * e2, b = a + s.x * e1, c = a + s.y * e2, e = b + s.y * e2;
    if (min(min(dot(a, a), dot(b, b)), min(dot(c, c), dot(e, e))) <= reach) nameCopy(i);
  }
}
void nameNearE(vec2 uv, float circle, float minR, vec2 e1, vec2 e2, bool wrapX, bool wrapY) {
  nameNearE(uv, circle, minR, e1, e2, wrapX, wrapY, 1.0);
}
`;

export const INK_E_VS = GLSL_HDR + INK_TILE_VS_GLSL + `
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uFrieze;` + E_NEAR_GLSL + `
void main() {
  vec2 lo, hi;
  tileTexels(lo, hi);
  float res = float(uRes), half_ = 0.5 * (${INK_TILE}.0 + 1.0) / res;
  nameNearE(0.5 * (lo + hi) / res, half_ * max(length(uE1 + uE2), length(uE1 - uE2)), 0.85 * max(length(uE1), length(uE2)) / res, uE1, uE2, true, uFrieze == 0);
  placeCorner(lo, hi, false);
}`;

export const INK_E_FS = INK_FS_HEAD + `
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uFrieze;` + NARROW_INK_GLSL + INK_WAY_GLSL + `
vec2 offUv(vec2 uv, vec2 at) {
  vec2 d = uv - at;
  d.x -= floor(d.x + 0.5);
  if (uFrieze == 0) d.y -= floor(d.y + 0.5);
  return d.x * uE1 + d.y * uE2;
}
float norm2(vec2 d) { return dot(d, d); }
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float minR = 0.85 * max(length(uE1), length(uE2)) / float(uRes);
  float mask = uFrieze != 0 ? (smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y)) : 1.0;
  vec2 way = inkWay(uv);` + inkLoopGLSL({
  arg: 'norm2(offUv(uv, at.xy)) * r2Inv',
  narrow: 'wSum += spotAlong(offUv(uv, at.xy), way, inkLong(i), r2Inv);',
  lay: blendInkIntoCurGLSL('min(1.2, wSum) * mask', 'uInkCol[ink].rgb', 'uInkCol[ink].w', '          ', 'times'),
}) + `
  o = cur;
}`;

/** The draw of one step's ink. `pack` reads the queue once, for the piece's picture and for the child's. */
export function createFluidInk(gl) {
  // (longTo: how many of the nozzles that the card has in the block may be longer than wide)
  let ubo = null, onCard = -1, longTo = 0;
  const chunks = [];
  const pack = { n: 0, kind: '', copies: 0, listed: 0, inks: 0 };

  const chunkAt = (i) => {
    while (chunks.length <= i) { const buf = new Float32Array(INK_FLOATS); chunks.push({ buf, round: buf.subarray(0, OFF_LONG), isLong: false, copies: 0, inks: 0, range: sheetRange() }); }
    return chunks[i];
  };
  // (`sheet`: the one of the `sheets` whose copies are packed, on a piece that has any: fluid-sheets.js)
  let cur = null, sheet = 0, sheets = 1;
  const endSheet = () => { if (cur) cur.range.end(sheet, cur.copies); };
  const openChunk = () => { endSheet(); cur = chunkAt(pack.n++); cur.copies = 0; cur.inks = 0; cur.isLong = false; cur.range.begin(sheet); };
  const closeEmpty = () => { if (cur && !cur.copies) pack.n--; cur = null; };
  function openInk(need, r, g, b, gain, radius, stream, was) {
    if (!cur || cur.inks >= INK_INKS || cur.copies + need > INK_COPIES) openChunk();
    const o = cur.inks * 4, f = cur.buf;
    f[OFF_COL + o] = r; f[OFF_COL + o + 1] = g; f[OFF_COL + o + 2] = b; f[OFF_COL + o + 3] = gain;
    // (.z: the ink of a nozzle that stands in a stream, which a window lays as a ribbon with a side; .w: how its
    // colour has changed since the step before, packInkWas: zStreamInk of stream-ink.js)
    f[OFF_HOW + o] = radius; f[OFF_HOW + o + 1] = 0; f[OFF_HOW + o + 2] = stream ? 1 : 0; f[OFF_HOW + o + 3] = stream ? was : 0;
    // First .y holds the largest packed radius of this draw, each as wide as its copies are listed (inkFar). Chunks are reused.
    f[OFF_HOW + 1] = Math.max(o ? f[OFF_HOW + 1] : 0, farOf(radius, gain));
    return cur.inks++;
  }
  // (`lx`, `ly`: inkLong)
  function addCopy(x, y, z, ink, lx, ly) {
    const n = cur.copies++, o = 4 * n, f = cur.buf;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = ink;
    f[OFF_LONG + 2 * n] = lx; f[OFF_LONG + 2 * n + 1] = ly; cur.isLong ||= lx !== 0 || ly !== 0;
  }

  /** The block that the ink's programs read, on its slot. It is there before any ink is: they are drawn with once ahead (fluid-gl-warm.js). */
  function seat() {
    if (ubo) return;
    ubo = createGlBuffer(gl, gl.UNIFORM_BUFFER, INK_FLOATS * 4, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 2, ubo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }

  return {
    stats: () => ({ ...pack }),
    seat,

    /**
     * Read the queue: every spot's colour once, and the copies of it that come near the piece.
     * `least`: the largest of the radii that the grids' own cells give a spot (H). `late`: how many times further
     * a stream's copy is kept, for a window whose lay comes late (STREAM_INK.late).
     */
    pack(queue, domain, { cusps = null, least = 0, late = 1 } = {}) {
      pack.n = 0; pack.copies = 0; pack.listed = 0; pack.inks = 0; pack.kind = domain ? domain.kind : '';
      cur = null; sheet = 0; sheets = domain?.colorSym?.sheets || 1; onCard = -1;
      if (!domain || !queue || !queue.length) return 0;
      if (domain.kind === 'E') packE(queue, domain);
      else if (domain.kind === 'H') for (; sheet < sheets; sheet++) { packH(queue, domain, cusps, least, late); endSheet(); }
      closeEmpty();
      for (let i = 0; i < pack.n; i++) { pack.copies += chunks[i].copies; pack.inks += chunks[i].inks; }
      return pack.n;
    },

    count: () => pack.n,
    copiesOf: (i) => (i < pack.n ? chunks[i].copies : 0),
    /** Tell the program how many copies the i-th draw has, and which of them are on which sheet, where there are sheets. */
    tellCopies(u, i) {
      gl.uniform1i(u.uInkCount, chunks[i].copies);
      if (sheets > 1 && u.uSheetFrom != null) gl.uniform1iv(u.uSheetFrom, chunks[i].range.from);
    },

    /** Give the card the numbers of the i-th draw (once, for whichever picture is laid first). */
    upload(i) {
      if (onCard === i) return;
      seat();
      gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
      // (most pieces have no nozzle that is longer than wide: that part of the block is sent where one is, of as many as there are, and once more where one was)
      const { buf, round, isLong, copies } = chunks[i], to = isLong ? copies : longTo;
      if (!isLong && longTo) buf.fill(0, OFF_LONG, OFF_LONG + 2 * longTo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, to ? buf.subarray(0, OFF_LONG + 2 * to) : round);
      longTo = isLong ? Math.max(longTo, copies) : 0;
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 2, ubo);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
      onCard = i;
    },

    dispose() {
      if (ubo && typeof gl.deleteBuffer === 'function') gl.deleteBuffer(ubo);
      ubo = null; onCard = -1; longTo = 0;
    },
  };

  function packE(queue, domain) {
    const syms = Array.isArray(domain.syms) && domain.syms.length > 0 ? domain.syms : DEFAULT_E_SYMS;
    const n = Math.min(MAX_COPIES_OF_ONE, syms.length), strip = !!domain.frieze;
    for (let qi = 0; qi < queue.length; qi++) {
      const pkt = queue[qi];
      if (!pkt || pkt.kind !== 'E') continue;
      const col = pkt.color || [0.3, 0.85, 0.8], uv = pkt.inkUv || pkt.uv || [0.5, 0.5], [lx, ly] = pkt.inkLong || ROUND;
      const ink = openInk(n, col[0], col[1], col[2], inkGain(pkt), pkt.dyeRadius || pkt.radius || domain.splatRadius || 0.14, !!pkt.stream, packInkWas(col, pkt.colorWas));
      pack.listed += n;
      for (let k = 0; k < n; k++) {
        const s = syms[k];
        let x = s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0], y = s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1];
        x -= Math.floor(x);
        if (!strip) y -= Math.floor(y);
        addCopy(x, y, 0, ink, s.A[0] * lx + s.A[1] * ly, s.A[2] * lx + s.A[3] * ly);
      }
    }
  }

  function packH(queue, domain, cusps, least, late) {
    const sym = domain.colorSym || null, codes = sym ? inkCodes(sym) : 1;
    for (let qi = 0; qi < queue.length; qi++) {
      const pkt = queue[qi];
      if (!pkt || pkt.kind !== 'H') continue;
      const copies = pkt.copies || [], n = Math.min(MAX_COPIES_OF_ONE, copies.length);
      if (!n) continue;
      const radius = pkt.dyeRadius || pkt.radius || domain.splatRadius || 0.14;
      if (cusps && isPureCuspWell(pkt, cusps, n, radius)) continue;
      if (!sheet) pack.listed += n;
      const col = pkt.color || [0.3, 0.85, 0.8], gain = inkGain(pkt);
      const reach = reachSinh(Math.max(farOf(radius, gain), least), !!pkt.inkOnly, pkt.stream ? late : 1);
      // (under a colour symmetry the copies lie in the colours of their own places: one ink to a colour, in the order of the passes)
      for (let code = 0; code < codes; code++) {
        keepH.length = 0;
        for (let i = 0; i < n; i++) {
          const c = copies[i];
          if ((c.s || 0) !== sheet || (sym && Math.max(0, Math.min(codes - 1, Math.round(c.c || 0))) !== code)) continue;
          if (!nearPiece(domain.walls, c.ink || c.q, reach)) continue;
          keepH.push(c);
        }
        if (!keepH.length) continue;
        const rgb = code ? turnInk(sym, col, inkOfCode(sym, code)) : col;
        const was = code && pkt.colorWas ? turnInk(sym, pkt.colorWas, inkOfCode(sym, code)) : pkt.colorWas;
        const ink = openInk(keepH.length, rgb[0], rgb[1], rgb[2], gain, radius, !!pkt.stream, packInkWas(rgb, was));
        for (let i = 0; i < keepH.length; i++) {
          const q = keepH[i].ink || keepH[i].q, l = keepH[i].long || ROUND;
          addCopy(q[0], q[1], q[2], ink, l[0], l[1]);
        }
      }
    }
  }
}

/** What the blend reads of a spot besides its colour: 1 where it has an edge; for a nozzle narrower than the full size how its ink is laid (inkKind); and what the child's alone reads, the strength over one of a stroke. */
const inkGain = (pkt) => inkKind(pkt) || Math.min(0.48, Math.max(-0.4, (pkt.alphaGain || 1) - 1));
/** inkFar of the shaders: as how wide an ink is taken where it is asked which copies come near, by its radius and that. */
const farOf = (radius, gain) => radius * Math.max(1, -gain);

/**
 * How far a spot of radius r is ink at all (where the weight is cut: arg 14, or 1 with an edge), as a sinh, a little
 * over. `late`: how many times further, for a stream's copy in a window whose lay comes late (STREAM_INK.late).
 */
export function reachSinh(r, hard = false, late = 1) {
  const c = (hard ? 0.5 : 7 * late * late) * r * r * 1.02 + 1e-6;
  return Math.sqrt(c * (c + 2));
}

/** Whether a place on the hyperboloid is within `reach` (a sinh) of every wall's side on which the piece is. */
export function nearPiece(walls, q, reach) {
  if (!Array.isArray(walls)) return true;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i].w, over = q[2] - (q[2] * w[2] - q[0] * w[0] - q[1] * w[1]);
    if (over > 0 && over > reach * Math.sqrt(2 * (w[2] - 1))) return false;
  }
  return true;
}

/** Draw the tiles of a picture of `w` texels in a row into `fbo`, those of its first `h` rows, over what is there. The program and its uniforms are set. */
export function drawInkTiles(gl, fbo, w, h = w) {
  const across = Math.ceil(w / INK_TILE);
  const down = Math.ceil(h / INK_TILE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArrays(gl.TRIANGLES, 0, 6 * across * down);
  gl.disable(gl.BLEND);
}

export const inkTilesOn = () => !!flag('fluid.inkTiles') && !!flag('fluid.batchSplat') && !!flag('fluid.fusePasses');

const seated = new WeakSet();
/**
 * Give a program of the ink its block (slot 2: the walls have 0, the passes' spots 1). Which of its blocks that is the card is asked once, as the program is taken: what it is told of a program stays, and an answer comes behind all that the card has been
 * given by then. (Asked again as the last of them was put in its place, behind another painter's program, it held a first picture for 50 ms: Tue 29 Dec 2026.)
 */
export function bindInkBlock(gl, p) {
  if (p && p.prog && !seated.has(p.prog) && typeof gl.getUniformBlockIndex === 'function' && typeof gl.uniformBlockBinding === 'function') {
    seated.add(p.prog);
    const at = p.blocks?.InkBlock ?? theLine.ask('block', () => gl.getUniformBlockIndex(p.prog, 'InkBlock'));
    if (at !== undefined && at !== gl.INVALID_INDEX) gl.uniformBlockBinding(p.prog, at, 2);
  }
  return p;
}

/**
 * The programs that lay a step's ink in a child's window: the tiles' one, or the passes' over the whole window, which
 * are for a child of two scales and for a card that will not have the tiles. Whichever is meant when the child is made
 * is in the list that it makes in its idle time; the others are made when they are first asked for.
 * `tiles` is { vs, fs }, `passes` the sources of the passes' fragments.
 */
export function createZoomInk(gl, { tiles, passes }) {
  const first = inkTilesOn();
  const made = passes.map(() => null);
  let rt = null, tilesP = null, failed = false;
  const passesMade = () => made.every(Boolean);
  return {
    list: {
      getSplatFsList: () => (first ? [{ ...tiles, into: 'ink' }] : passes),
      onAssignSplat: (i, p) => { if (first) tilesP = bindInkBlock(gl, p); else made[i] = p; },
      onSplatReady: () => (first ? !!tilesP : passesMade()),
    },
    setRuntime(r) { rt = r; },
    ready: () => !!tilesP || passesMade(),

    /** The tiles' program; null while the card is still making it; false where the passes must lay the ink. */
    tiles() {
      if (failed) return false;
      if (tilesP) return tilesP;
      if (first) {
        if (rt.ensureSplatProgs()) return tilesP;
        if (!rt.splatFailed()) return null;
        failed = true;
        return false;
      }
      try { tilesP = bindInkBlock(gl, rt.linkCompiledItem(rt.startBatch([tiles])[0])); } catch { failed = true; }
      return tilesP || false;
    },

    /** The passes' programs in the order of their sources, or null. */
    passes() {
      if (passesMade()) return made;
      if (!first) return rt.ensureSplatProgs() ? made : null;
      if (!rt.isReady()) return null;
      try { rt.startBatch(passes).forEach((item, i) => { made[i] = rt.linkCompiledItem(item); }); } catch { return null; }
      return made;
    },

    /** Lay the packed ink into the picture `fbo` of `w` by `h` texels. `setWindow(u)` gives the program its window. */
    lay(p, ink, fbo, w, setWindow, h = w) {
      const n = ink.count();
      rt.setPassState();
      gl.useProgram(p.prog);
      if (p.u.uRes != null) gl.uniform1i(p.u.uRes, w);
      if (p.u.uRes2 != null) rt.setUniform2i(p.u.uRes2, w, h);
      setWindow(p.u);
      gl.viewport(0, 0, w, h);
      for (let i = 0; i < n; i++) {
        ink.upload(i);
        ink.tellCopies(p.u, i);
        drawInkTiles(gl, fbo, w, h);
        rt.noteDraw(fbo);
      }
      return n > 0;
    },

    /** All that was made, for the runtime to delete. */
    take() {
      const all = [tilesP, ...made];
      tilesP = null;
      made.fill(null);
      return all;
    },
  };
}

export { INK_BLOCK_GLSL, INK_TILE_VS_GLSL, INK_FS_HEAD, H_NEAR_GLSL, E_NEAR_GLSL, inkLoopGLSL };
