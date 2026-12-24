// chain-gl-sheets.js — the layers that are laid tile by tile (the Quotient, the Fan, the Pants) as the chain renderer
// draws them: the sheet of every kind of tile (tile-sheet.js) at the places of its copies, each as fine as it is large. Where the
// frame's list tells the tiles by the star (stars-kept.js), a copy is a star, and has the sheet of all its tiles.
//
// A frame writes one place for a copy that is in sight, whatever its sheet holds, sends them all at once, and draws the
// copies of one kind and one fineness together: the pieces of every kind first, then the thin lines, then the cuts. The laws of what is
// drawn are those of the strands it stands for (chain-gl-ribbons.js): the soft edge round a piece, the width a line has on the
// screen and how it fades, the fade toward the scene's end. tile-sheet.js says why, with his notes.
//
//   createTileSheets() -> { draw(ctx, frame), ground(ctx, frame), lays(ctx, collar), warm(ctx), warmPrograms(ctx, common), forget(), last() }
//     draw    lays the frame's layer; false where it is not laid by tiles, or holds a strand that is no part of a sheet
//     ground  the colour of the layer where its pieces are too small to be told apart: what the half-plane's picture and the band's are drawn on
//     lays    whether it would, so that nobody else tells it where the copies stand (disc.js, copiesByTile)
//     warm    makes ahead, at rest, every fineness that the layer drawn last can come to need where the picture stands
//     forget  the card has lost all that was on it
//     last    what the last frame came to: { tiles, draws, corners }, of the stars as many as were laid for `tiles`

import { GLSL_HEAD, HYP_EDGE_FADE_GLSL, createGlBuffer, createLruPool, safeDel } from './gl-utils.js';
import { CHART_RIM_UNIFORMS, CHART_RIM_COV_GLSL, PROJ_GLSL, NDC_GLSL, RIBBON_WIDTH_GLSL } from './chain-gl-shaders.js';
import { dist, mul } from './hyp.js';
import { scaleMax } from './chart.js';
import { parseCssColor, rimRgb } from './chain-gl-geom.js';
import { lightIn, lightOut, parseHexRgb } from './gl-math.js';
import { toColor3, bindChartProgram, writeInstMat3, cullHypBall } from './chain-gl-insts.js';
import { SHEET_STRIDE, SHEET_INKS, SHEET_LOOKS, SHEET_LEVELS as LEVELS, sheetOf, starSheetsOf, sheetLevelFor, leastOn, levelMesh } from './tile-sheet.js';
import { HORN } from './hyp-pieces.js';
import { mirrorInk4, mirrorPen } from './marks.js';
import { getSceneMeta } from './pattern.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
import { radialEnds } from './radial-chart.js';
import { deepPixelScale, deepViewRadius } from './hyp-deep-zoom.js';

// A corner of a sheet (tile-sheet.js, emit), the place of its copy, and the inks. A copy that is a mirror image wears
// the second of a corner's two inks.
const SHEET_VS_HEAD = `${GLSL_HEAD}layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aWay;
layout(location=2) in vec4 aTag;
layout(location=3) in vec3 aT0;
layout(location=4) in vec3 aT1;
layout(location=5) in vec3 aT2;
${CHART_RIM_UNIFORMS}uniform vec3 uInk[${SHEET_INKS}];
flat out vec3 vInk;
out vec2 vCssPos;
${PROJ_GLSL}${NDC_GLSL}
vec3 inkHere() { return uInk[int((aT0.x * aT1.y < aT1.x * aT0.y ? aTag.z : aTag.y) + 0.5)]; }
`;
const SHEET_FS_HEAD = `${GLSL_HEAD}flat in vec3 vInk;
in vec2 vCssPos;
`;

/** Where a unit has fewer px than the second no line is whole, and from the first down there is none (RIBBON_WIDTH_GLSL); and what the mean of the last of them is taken at, px to the unit: the light of the rows beside it. */
const LINES_OUT = [1.05, 1.28], MEAN_PX = 2;

/** The pieces: a corner on the soft edge is drawn out 0.65 px beyond the rim, and has faded there (COMMA_VS). */
export const SHEET_FILL_VS = `${SHEET_VS_HEAD}out float vAlpha;
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  float k0, k1;
  vec2 P0 = proj(T * aPos, k0), pos = P0;
  if (aTag.x > 0.5) {
    vec2 d = proj(T * aWay, k1) - P0;
    float dl = length(d);
    if (dl > 1e-6) pos = P0 + (d / dl) * (0.65 / uDpr);
  }
  vAlpha = 1.0 - aTag.x;
  vInk = inkHere();
  vCssPos = pos;
  gl_Position = toNdc(pos, uSize);
}`;
export const SHEET_FILL_FS = `${SHEET_FS_HEAD}in float vAlpha;
${CHART_RIM_UNIFORMS}uniform vec2 uFadeZ;
out vec4 o;
${CHART_RIM_COV_GLSL}${HYP_EDGE_FADE_GLSL}
// By the edge of the half-plane and of the band the pieces go out where the lines do, if the ground is their mean (uFadeZ: LINES_OUT): the last
// pixels were pieces without their lines, a bright row on a dark one.
float pieceFade() {
  if ((uChart != 1 && uChart != 4) || !(uFadeZ.y > uFadeZ.x)) return hypEdgeFade();
  float d = uChart == 1 ? uUhp.x - vCssPos.y : 1.57079632679 * uUhp.y - abs(uSize.y > uSize.x ? vCssPos.x - uCenter.x : vCssPos.y - uCenter.y);
  return smoothstep(uFadeZ.x, uFadeZ.y, uChart == 1 ? d : uUhp.y * sin(d / uUhp.y));
}
void main() {
  float a = vAlpha * chartRimCov(vCssPos) * pieceFade();
  if (a <= 0.002) discard;
  o = vec4(vInk * a, a);
}`;

/** The lines: a corner stands beside the line, across the way it runs, as far as the ribbons' own law of width says (RIBBON_VS). */
export const SHEET_LINE_VS = `${SHEET_VS_HEAD}uniform vec4 uLook[${SHEET_LOOKS}];
uniform vec2 uFadeZ;
out float vAcrossPx;
out float vHalfW;
out float vVis;
float uRib2, uWmax, uThin;
const vec2 uPass = vec2(0.0);
${RIBBON_WIDTH_GLSL}
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  vec4 look = uLook[int(aTag.w + 0.5)];
  uRib2 = look.x; uWmax = look.y; uThin = look.z;
  float k, k1, side = aTag.x - 1.0;
  vec3 p = T * aPos;
  vec2 P = proj(p, k), d = proj(p + 0.02 * (T * aWay), k1) - P;
  float dl = length(d);
  vec2 u = dl > 1e-6 ? d / dl : vec2(1.0, 0.0), bn = vec2(-u.y, u.x);
  float kWidth = k;
  if (uChart == 2) {
    float invZ = 1.0 / max(1.0, p.z);
    vec2 q = p.xy * invZ;
    float qt = q.x * bn.y + q.y * bn.x;
    kWidth = (uRpx * invZ) * sqrt(invZ * invZ + qt * qt);
  }
  if (uChart == 5) {
    float sh = length(p.xy);
    if (sh > 1e-6) {
      float rho = asinh(sh);
      float along = uRpx * radialDr(rho), across = uRpx * radialR(rho) / sh;
      float bnr = dot(bn, vec2(p.x, -p.y) / sh);
      kWidth = sqrt(along * along * bnr * bnr + across * across * (1.0 - bnr * bnr));
    }
  }
  float aaPad;
  ribbonWidthAndVis(kWidth, p.z, vHalfW, aaPad, vVis);
  vAcrossPx = side * aaPad;
  vInk = inkHere();
  vec2 pos = P + bn * vAcrossPx;
  vCssPos = pos;
  gl_Position = toNdc(pos, uSize);
}`;
export const SHEET_LINE_FS = `${SHEET_FS_HEAD}in float vAcrossPx;
in float vHalfW;
in float vVis;
${CHART_RIM_UNIFORMS}out vec4 o;
${CHART_RIM_COV_GLSL}
void main() {
  if (vVis <= 0.002) discard;
  float a = clamp(0.5 - (abs(vAcrossPx) - vHalfW) * uDpr, 0.0, 1.0) * chartRimCov(vCssPos) * vVis;
  if (a <= 0.002) discard;
  o = vec4(vInk * a, a);
}`;

/** A tile whose copy has fewer px to the unit than this even where it is largest is not drawn; and how far out of the picture one may stand, px. */
const LEAST_PX = 0.92, PAD_PX = 24;
/** A star is small where its nearest place has fewer of the picture's own pixels to the unit. */
const STAR_SMALL = 64;

/**
 * What of the chart the picture holds: `most`, the largest scale that any place of it has, px to the unit, as the bend of
 * a side goes by it; `seen`, the cosh of how far from its middle it goes (Infinity where the chart does). On the disc a chord
 * stands off its side by r times the bound that tile-sheet.js gives, r the way out from the middle, and r times the scale
 * is most at r = 0.58, 0.385 of the middle's. Zoomed in past 16 the picture is a window (hyp-deep-zoom.js).
 */
function pictureOf(G) {
  const { chartId, deep, W, H } = G;
  if (deep) {
    let most = 0;
    for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) most = Math.max(most, deepPixelScale(deep, W, H, x * W, y * H));
    return { most: 1.1 * most, seen: Math.cosh(deepViewRadius(deep, W, H)) };
  }
  if (chartId === RADIAL_ID) {
    // (three of the radial views are largest in the middle, the equal-area one at its rim)
    const seen = radialEnds(G.rk) ? Math.cosh(G.ra) : Infinity;
    return { most: Math.max(roundPx(G, 1), seen < Infinity ? roundPx(G, seen) : 0), seen };
  }
  return { most: chartId === DISC_ID ? 0.1925 * G.Rpx : chartId === UHP_ID ? G.y0 : chartId === BAND_ID ? G.S : G.Rpx, seen: Infinity };
}
/** The scale at a height z over the middle: all a round chart's scale goes by. */
const _at = [0, 0, 1], roundPx = (G, z) => { _at[0] = Math.sqrt(z * z - 1); _at[1] = 0; _at[2] = z; return scaleMax(G, _at); };
/** How large a copy is drawn: px to the unit at its nearest place, or 0 where all of it lies outside the picture. (A height is held at 1: a corner that lies on the very middle told .99999999999, whose root is no number, and the copy was left out.) */
function nearPx(G, { hull, bounds }, T, { most, seen }) {
  const { chartId, deep } = G;
  if (!deep && chartId === UHP_ID) return Math.min(most, G.S / Math.max(1e-9, leastOn(hull, T[6] - G.sinA * T[0] - G.cosA * T[3], T[7] - G.sinA * T[1] - G.cosA * T[4], T[8] - G.sinA * T[2] - G.cosA * T[5], 0)));
  if (!deep && chartId === BAND_ID) return G.S / Math.hypot(1, leastOn(hull, T[3], T[4], T[5], -1));
  const z = Math.max(1, leastOn(hull, T[6], T[7], T[8], 1));
  if (z >= seen) return 0;
  // (the window is a half-plane with its foot at the rim, one unit of it vRefPx; or, away from the rim, a disc about its own middle)
  if (deep) return Math.min(most, deep.mode === 2 ? (2 * most) / (1 + z) : Math.max(1, deep.vRefPx) / Math.max(1e-9, leastOn(hull, T[6] - T[3], T[7] - T[4], T[8] - T[5], 0)));
  if (chartId === DISC_ID) return z < 2 ? most : (G.Rpx * Math.sqrt((z - 1) / (z + 1))) / (1 + z);
  if (chartId === KLEIN_ID) return G.Rpx / z;
  // (a radial view: the equal-area one grows outward, to its rim)
  return Math.max(roundPx(G, z), roundPx(G, Math.min(seen, Math.cosh(Math.acosh(Math.max(1, T[8])) + bounds.maxR))));
}

/** How fine the copy of a sheet at T is drawn: its level, or -1 where nothing of it is seen. */
export function levelOf(frame, sheet, T, picture = pictureOf(frame.G)) {
  const { G, fboDpr } = frame, { bounds, hull } = sheet;
  let px = cullHypBall(frame, bounds, T, LEAST_PX, PAD_PX);
  if (px < 0) return -1;
  if (!(px > 0)) { _at[0] = T[2]; _at[1] = T[5]; _at[2] = T[8]; px = scaleMax(G, _at); }
  // (first by the ball that holds it, which settles it for the thousands of small ones)
  const level = sheetLevelFor(sheet, Math.min(px * bounds.maxScaleMul, picture.most) * fboDpr);
  if (!level || !hull) return level;
  px = nearPx(G, sheet, T, picture);
  // (of the dozen tiles of a small star one is as near as that, and the others stand off: they are cut by half of it. The chords of
  // the nearest may then be out by two fifths of a pixel, and those of the others by less than they were)
  if (sheet.many && px * fboDpr < STAR_SMALL) px *= 0.5;
  return px > 0 ? Math.min(level, sheetLevelFor(sheet, px * fboDpr)) : -1;
}

/** Does the line from a to b run along a side of the outline (tile-sheet.js, hullOf)? */
function onOutline({ n, nx, ny, nz }, a, b) {
  const off = (p, k) => Math.abs(p[0] * nx[k] + p[1] * ny[k] - p[2] * nz[k]) > 1e-6 * p[2];
  for (let k = 0; k < n; k++) if (!off(a, k) && !off(b, k)) return true;
  return false;
}
/**
 * What the pieces and the lines of these sheets come to where they are too small to be told apart, a unit being `kPx` px: their mean, as
 * light. The lines go over the pieces as wide and as faint as they are drawn there (RIBBON_WIDTH_GLSL), and over one another as they fall.
 */
export function meanInk(sheets, kPx, { ribbon, zWmax, edgeRgb }, ribbonWmax) {
  const light = [0, 0, 0], inks = [], step = Math.min(1, Math.max(0, (kPx - LINES_OUT[0]) / (LINES_OUT[1] - LINES_OUT[0]))), seen = step * step * (3 - 2 * step);
  let area = 0, cover = 0;
  const over = [0, 0, 0];
  for (const sheet of sheets) {
    // (half of a pair of pants that is squeezed onto its waist is a line of its neighbours)
    if (!sheet || !sheet.pieces.length) continue;
    // (a tile has its mirror image beside it, in the other inks)
    for (const piece of sheet.pieces) { area += piece.area; for (const i of [piece.ink, piece.flip]) inks.push([parseHexRgb(sheet.inks[i].hex), piece.area / 2]); }
    for (const { a, b, len, look, ink } of sheet.lines) {
      const { look: kind, rib, wmax } = sheet.looks[look], w0 = 2 * (rib || ribbon) * kPx, thin = kind === 'edge', w = Math.min(ribbonWmax({ wmax }, zWmax), Math.max(thin ? 0.8 : 0.5, w0));
      // (down a cusp's arm the lines close in on one another: from where the arm is as narrow as a line they cover no more of it)
      const far = len > HORN - 1 ? len - HORN + 2 + Math.max(0, Math.log(kPx / w)) : len;
      // (a line along the tile's outline is laid a second time by the tile beyond it: half of what the two come to is this one's)
      const faint = seen * (thin ? Math.min(1, Math.max(0.2, w0) / 0.8) : 1), c = (far * w * faint * (onOutline(sheet.hull, a, b) ? 1 - faint / 2 : 1)) / kPx;
      const rgb = parseHexRgb(sheet.inks[ink].hex), q = thin ? rimRgb(rgb, edgeRgb) : rgb;
      cover += c;
      for (let i = 0; i < 3; i++) over[i] += c * q[i];
    }
  }
  const under = area > 0 ? Math.exp(-cover / area) : 0;
  for (const [rgb, a] of inks) rgb.forEach((v, i) => { light[i] += (lightIn(under * v + (cover > 0 ? ((1 - under) * over[i]) / cover : 0)) * a) / area; });
  return area > 0 ? light.map(lightOut) : null;
}

/** The same where the group's mirrors are shown over them, and lie as close: each stretch once, between a tile and its image (chain-gl-lines.js, layHypSegs). */
function underMirrors(rgb, sheets, { model, collar, mirrorInk, dark }) {
  const long = getSceneMeta(model.geo, model.st).reduce((sum, { collarSegs }) => sum + (collarSegs || []).reduce((s, { a, b }) => s + dist(a, b), 0), 0);
  const area = (collar.byPar ? 1 : 2) * sheets.reduce((sum, sheet) => sum + (sheet ? sheet.pieces.reduce((s, p) => s + p.area, 0) : 0), 0);
  const ink = parseCssColor(mirrorInk, mirrorInk4(dark)), seen = 1 - Math.exp((-ink[3] * long * mirrorPen(false)) / (area * MEAN_PX));
  return rgb.map((v, i) => v + (ink[i] - v) * seen);
}

/** The buffer that is bound holds a sheet's corners (tile-sheet.js, emit); or its copies' places, one for each. */
function layCorner(gl) {
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, SHEET_STRIDE, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, SHEET_STRIDE, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, SHEET_STRIDE, 24);
}
function layPlaces(gl) {
  for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 3, gl.FLOAT, false, 36, 12 * i); gl.vertexAttribDivisor(3 + i, 1); }
}

export function createTileSheets() {
  // (a slider makes a new layer at every step: the last few are kept)
  const layers = createLruPool(3, free);
  let places = new Float32Array(9 * 1024), group = new Int16Array(1024), room = 0;
  let counts = new Int32Array(0), starts = new Int32Array(0), drawn = null;
  const listed = { n: 0, kind: new Int32Array(0), place: new Float64Array(0) }, one = new Float64Array(9), means = new WeakMap();
  const told = { tiles: 0, draws: 0, corners: 0 }, ink = new Float32Array(3 * SHEET_INKS), looks = new Float32Array(4 * SHEET_LOOKS);

  function free({ gl, cards }) {
    for (const levels of cards) for (const c of levels) if (c) { safeDel(gl, 'deleteVertexArray', c.vao); safeDel(gl, 'deleteBuffer', c.vbo); safeDel(gl, 'deleteBuffer', c.ibo); }
  }

  /** The layer's sheets, by the tile or by the surface's stars, each once, with which of them a kind of copy has (of: -1 for none) and what of them is on the card: null where a strand of it is no part of a sheet. */
  function layerOf(gl, collar, stars = null) {
    const made = stars ? starSheetsOf(collar, stars) : null, key = made || collar;
    let layer = layers.get(key);
    if (layer) return layer.sheets ? layer : null;
    if (stars && !made) return null;
    const kinds = made || Array.from(collar, sheetOf), whole = !!made || kinds.every((s, k) => s || !collar[k] || !collar[k].length), sheets = [...new Set(kinds)].filter(Boolean);
    layer = { gl, sheets: whole ? sheets : null, of: kinds.map((s) => sheets.indexOf(s)), cards: sheets.map(() => []), top: sheets.map(() => 0) };
    layers.set(key, layer);
    layers.trim(key);
    return whole ? layer : null;
  }
  /** The frame's list as numbers: of what kind each copy is (-1: of none that has a sheet), and where it stands. One that is kept so (stars-kept.js, Stars) as it is; and one of tiles copied. */
  function listOf(frame, tiles, kinds) {
    if (tiles.place) return tiles;
    const { collar, model } = frame, back = collar.byPar | 0, C = model && model.geo ? model.geo.C : null, n = tiles.length;
    if (listed.kind.length < n) { listed.kind = new Int32Array(2 * n); listed.place = new Float64Array(18 * n); }
    for (let i = 0; i < n; i++) {
      // (a tile that comes without the frame at its middle: a scene that was not walked by the tiler)
      const t = tiles[i], k = t && t.y >= 0 ? (back && t.par ? t.y + back : t.y) : -1, T = k >= 0 && k < kinds ? t.Mc || (t.M && C && C[t.y] ? mul(t.M, C[t.y]) : null) : null;
      listed.kind[i] = T ? k : -1;
      if (T) for (let c = 0; c < 9; c++) listed.place[9 * i + c] = T[c];
    }
    listed.n = n;
    return listed;
  }

  /** A sheet at one fineness, on the card. */
  function cardOf(ctx, layer, k, level) {
    const got = layer.cards[k][level];
    if (got) return got;
    const { gl } = ctx, { bytes, index, fills, thin, bold } = levelMesh(layer.sheets[k], level), vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = createGlBuffer(gl, gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
    layCorner(gl);
    const ibo = createGlBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, ctx.sheetInstVbo);
    layPlaces(gl);
    gl.bindVertexArray(null);
    const wide = index.BYTES_PER_ELEMENT;
    return (layer.cards[k][level] = { vao, vbo, ibo, boundVbo: ctx.sheetInstVbo, boundOff: 0, type: wide === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, wide, parts: [[0, fills], [fills, thin], [fills + thin, bold]] });
  }

  /** Every copy in sight is put in its group, by its kind and by how fine it is wanted: how many are drawn. */
  function sortCopies(frame, layer, list) {
    const { G, fboDpr } = frame, { sheets, of, top } = layer, kinds = sheets.length, picture = pictureOf(G), { kind, place } = list;
    if (group.length < list.n) group = new Int16Array(2 * list.n);
    if (counts.length !== kinds * LEVELS) { counts = new Int32Array(kinds * LEVELS); starts = new Int32Array(kinds * LEVELS); }
    counts.fill(0);
    for (let k = 0; k < kinds; k++) top[k] = Math.max(top[k], sheetLevelFor(sheets[k], picture.most * fboDpr));
    let n = 0;
    for (let i = 0; i < list.n; i++) {
      const k = kind[i] < 0 ? -1 : of[kind[i]];
      group[i] = -1;
      if (k < 0) continue;
      for (let c = 0; c < 9; c++) one[c] = place[9 * i + c];
      const level = levelOf(frame, sheets[k], one, picture);
      if (level < 0) continue;
      group[i] = k * LEVELS + level;
      counts[group[i]]++;
      n++;
    }
    return n;
  }

  /** Their places, group after group, sent to the card in one go. */
  function sendPlaces(ctx, frame, list, n) {
    const { gl, sheetInstVbo } = ctx, G = frame.isUhp ? frame.G : null;
    for (let g = 0, at = 0; g < counts.length; g++) { starts[g] = at; at += counts[g]; }
    if (places.length < 9 * n) places = new Float32Array(Math.max(2 * places.length, 9 * n));
    for (let i = 0; i < list.n; i++) {
      if (group[i] < 0) continue;
      for (let c = 0; c < 9; c++) one[c] = list.place[9 * i + c];
      writeInstMat3(places, starts[group[i]]++, one, G);
    }
    for (let g = 0; g < counts.length; g++) starts[g] -= counts[g];
    gl.bindBuffer(gl.ARRAY_BUFFER, sheetInstVbo);
    if (room < places.length) { room = places.length; gl.bufferData(gl.ARRAY_BUFFER, places.byteLength, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, places.subarray(0, 9 * n));
  }

  function drawPart(ctx, frame, layer, part, before) {
    const { gl } = ctx, inKlein = part === 0 && frame.isKlein;
    for (let k = layer.sheets.length - 1; k >= 0; k--) {
      const sheet = layer.sheets[k];
      let first = true;
      for (let l = 0; l < LEVELS; l++) {
        const g = k * LEVELS + l, n = counts[g];
        if (!n) continue;
        // (Klein's chart bends no line: a piece whose sides are all lines is its corners there)
        const card = cardOf(ctx, layer, k, inKlein && sheet.straight ? 0 : l), [from, many] = card.parts[part];
        if (!many) continue;
        if (first) { before(sheet); first = false; }
        ctx.bindCommaInstAttrib(card, ctx.sheetInstVbo, 36 * starts[g]);
        gl.drawElementsInstanced(gl.TRIANGLES, many, card.type, from * card.wide, n);
        told.draws++; told.corners += many * n;
      }
    }
  }

  function draw(ctx, frame) {
    const { collar, scene, sharpLinear, edgeRgb, zWmax, ribbon } = frame, tiles = scene && scene.tiles, { gl, sheetFillP, sheetLineP } = ctx;
    if (!collar.byTile || !tiles || frame.isEuclid || !sheetFillP || !sheetLineP) return false;
    const layer = layerOf(gl, collar, tiles.stars);
    if (!layer) return false;
    drawn = layer;
    const list = listOf(frame, tiles, layer.of.length), n = sortCopies(frame, layer, list);
    told.tiles = n; told.draws = told.corners = 0;
    if (!n) return true;
    sendPlaces(ctx, frame, list, n);

    const inksOf = (u) => (sheet) => {
      sheet.inks.forEach(({ kind, hex }, i) => { const rgb = parseHexRgb(hex); ink.set(toColor3(kind === 'edge' ? rimRgb(rgb, edgeRgb) : rgb, sharpLinear), 3 * i); });
      gl.uniform3fv(u.uInk, ink);
    };
    bindChartProgram(ctx, frame, sheetFillP);
    if (ground(ctx, frame)) gl.uniform2f(sheetFillP.u.uFadeZ, LINES_OUT[0], LINES_OUT[1]);
    drawPart(ctx, frame, layer, 0, inksOf(sheetFillP.u));
    if (!frame.noLines) {
      bindChartProgram(ctx, frame, sheetLineP);
      // (the tiler's list ends in tiles that stand out of it with their lines whole; and the stars' in lines that go out: stars-kept.js, past)
      gl.uniform2f(sheetLineP.u.uFadeZ, tiles.past ? Math.cosh(tiles.end) : 0, tiles.past ? Math.cosh(tiles.end + tiles.past) : 0);
      const inks = inksOf(sheetLineP.u), before = (sheet) => {
        inks(sheet);
        // (a thin line is 0.8 px wide at the least and pales below that, a cut half a px: RIBBON_WIDTH_GLSL, uThin)
        sheet.looks.forEach((q, i) => looks.set([2 * (q.rib || ribbon), ctx.ribbonWmax(q, zWmax), q.look === 'edge' ? 3 : 0, 0], 4 * i));
        gl.uniform4fv(sheetLineP.u.uLook, looks);
      };
      drawPart(ctx, frame, layer, 1, before);
      drawPart(ctx, frame, layer, 2, before);
    }
    return true;
  }

  /**
   * The ground of the half-plane's picture and of the band's: whatever list the tiles come from, along the edge it ends in pieces too small to be
   * told apart, and what lies under them there is their own colour. null: the page's ground, which an open end parts the tiles to show.
   */
  function ground(ctx, frame) {
    const { collar, model, isUhp, isBand, sharpLinear } = frame;
    if (!(isUhp || isBand) || !collar || !collar.byTile || !ctx.sheetFillP || !model || model.st.elementary || model.geo.open) return null;
    let made = means.get(collar);
    const lines = frame.drawLines && frame.segs && frame.segs.length ? frame.mirrorInk || 'plain' : '', key = `${frame.ribbon}|${frame.zWmax}|${frame.edgeRgb}|${lines}`;
    if (!made || made.key !== key) {
      const sheets = Array.from(collar, sheetOf), rgb = meanInk(sheets, MEAN_PX, frame, ctx.ribbonWmax);
      means.set(collar, (made = { key, rgb: rgb && lines ? underMirrors(rgb, sheets, frame) : rgb }));
    }
    return made.rgb && toColor3(made.rgb, sharpLinear);
  }

  function warm(ctx) {
    if (!drawn || drawn.gl !== ctx.gl) return;
    drawn.sheets.forEach((_, k) => { for (let l = 0; l <= drawn.top[k]; l++) cardOf(ctx, drawn, k, l); });
  }

  /** Both programs drawn once with a corner of nothing, so that the card has them made before a picture asks (chain-gl.js, drawWarmPrograms). */
  function warmPrograms(ctx, common) {
    const { gl } = ctx, bit = [];
    for (const { prog, u } of [ctx.sheetFillP, ctx.sheetLineP]) {
      const vao = gl.createVertexArray(), place = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      gl.bindVertexArray(vao);
      const vbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new ArrayBuffer(3 * SHEET_STRIDE), gl.STATIC_DRAW), ibo = createGlBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2]), gl.STATIC_DRAW);
      layCorner(gl);
      const at = createGlBuffer(gl, gl.ARRAY_BUFFER, place, gl.STATIC_DRAW);
      layPlaces(gl);
      gl.useProgram(prog);
      common(u);
      gl.drawElementsInstanced(gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, 0, 1);
      gl.bindVertexArray(null);
      bit.push([vao, [vbo, ibo, at]]);
    }
    for (const [vao, bufs] of bit) { safeDel(gl, 'deleteVertexArray', vao); for (const b of bufs) safeDel(gl, 'deleteBuffer', b); }
  }

  return { draw, ground, lays: (ctx, collar) => !!(collar.byTile && ctx.sheetFillP && ctx.sheetLineP && layerOf(ctx.gl, collar)), warm, warmPrograms, forget() { layers.clear(); drawn = null; room = 0; }, last: () => ({ ...told }) };
}
