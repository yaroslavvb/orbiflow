// chain-gl-sheets.js — the layers that are laid tile by tile (the Quotient, the Fan, the Pants) as the chain renderer
// draws them: the sheet of every kind of tile (tile-sheet.js) at the places of its copies, each as fine as it is large. Where the
// frame's list tells the tiles by the star (stars-kept.js), a copy is a star, and has the sheet of all its tiles.
//
// A frame writes one place for a copy that is in sight, whatever its sheet holds, sends them all at once, and draws the
// copies of one kind and one fineness together: the pieces of every kind first, then the thin lines, then the cuts. A few copies that
// want a fineness of their own are drawn with those of the next finer one, where that is less for the card than their own draws. The laws of what is
// drawn are those of the strands it stands for (chain-gl-ribbons.js): the soft edge round a piece, the width a line has on the
// screen and how it fades, the fade toward the scene's end. tile-sheet.js says why, with his notes.
//
//   createTileSheets() -> { draw(ctx, frame), ground(ctx, frame), lays(ctx, collar), warm(ctx), withCorners(gl, draw), forget(), last() }
//     draw    lays the frame's layer, and over it the discs of the cusps, where its tiles end (chain-gl-cusps.js); false where it is not laid by tiles, or holds a strand that is no part of a sheet
//     ground  the colour of the layer where its pieces are too small to be told apart: what the half-plane's picture and the band's are drawn on
//     lays    whether it would, so that nobody else tells it where the copies stand (disc.js, copiesByTile)
//     warm    makes ahead, at rest, every fineness that the layer drawn last can come to need where the picture stands
//     forget  the card has lost all that was on it
//     last    what the last frame came to: { tiles, draws, corners }, of the stars as many as were laid for `tiles`

import { GLSL_HEAD, HYP_EDGE_FADE_GLSL, createGlBuffer, createLruPool, safeDel } from './gl-utils.js';
import { CHART_RIM_UNIFORMS, CHART_RIM_COV_GLSL, PROJ_GLSL, NDC_GLSL, ACROSS_PX_GLSL, OUT_AT_GLSL, RIBBON_WIDTH_GLSL } from './chain-gl-shaders.js';
import { dist, mul } from './hyp.js';
import { scaleMax } from './chart.js';
import { parseCssColor, rimRgb } from './chain-gl-geom.js';
import { lightIn, lightOut, parseHexRgb } from './gl-math.js';
import { toColor3, bindChartProgram, writeInstMat3, cullHypBall } from './chain-gl-insts.js';
import { ARM_LONG, SHEET_STRIDE, SHEET_INKS, SHEET_LOOKS, SHEET_LEVELS as LEVELS, sheetOf, starSheetsOf, sheetLevelFor, indexAt, leastOn, levelMesh } from './tile-sheet.js';
import { drawTileDiscs } from './chain-gl-cusps.js';
import { tileHere } from './tile-locate.js';
import { mirrorInk4, mirrorPen } from './marks.js';
import { getSceneMeta } from './pattern.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
import { isStripGeom } from './strip-chart.js';
import { isRingGeom, ringLargest } from './ring-chart.js';
import { goesByLine, radialEnds } from './radial-chart.js';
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
${ACROSS_PX_GLSL}${RIBBON_WIDTH_GLSL}${OUT_AT_GLSL}
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  vec4 look = uLook[int(aTag.w + 0.5)];
  uRib2 = look.x; uWmax = look.y; uThin = look.z;
  float k, k1, side = aTag.x - 1.0;
  vec3 p = T * aPos;
  vec2 P = proj(p, k), d = proj(p + 0.02 * (T * aWay), k1) - P;
  float dl = length(d);
  vec2 u = dl > 1e-6 ? d / dl : vec2(1.0, 0.0), bn = vec2(-u.y, u.x);
  float aaPad;
  ribbonWidthAndVis(acrossPx(p, P, bn, k), outAt(p), vHalfW, aaPad, vVis);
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
/**
 * What it costs to draw a group of copies by itself (three draws: its pieces, its thin lines, its bold ones), and to make a mesh that is not on
 * the card yet, for each number of its index: both by the numbers that the card could go through in that time.
 */
const GROUP_COST = 24000, MAKING_COST = 200;
/** No line of Klein's chart bends, and its width follows the place in steps as fine as for this scale, px to the unit: it changes by less than a tenth of a pixel in one. */
const KLEIN_PX = 12;
/** A star is small where its nearest place has fewer of the picture's own pixels to the unit. */
const STAR_SMALL = 64;

/**
 * What of the chart the picture holds: `most`, the largest scale that any place of it has, px to the unit, as the bend of
 * a side goes by it; `seen`, the cosh of how far from its middle it goes (Infinity where the chart does). On the disc a chord
 * stands off its side by r times the bound that tile-sheet.js gives, r the way out from the middle, and r times the scale
 * is most at r = 0.58, 0.385 of the middle's. In the band it is that bound times the sine of how far up the strip it lies, most half-way
 * between the middle line and an edge; in the geodesic strip times no more than the tanh of how far off its line; and on a ring the bend of the band and of the ring itself make no more than the whole. Zoomed in past 16 the picture is a window (hyp-deep-zoom.js).
 *
 * Two more, so that a copy is asked less: `along`, in a band whose strip has room in the picture, how far the picture goes to either side, by
 * the sinh of the way along the middle line; and `round`, a radial view's scale by the height over the middle.
 */
function pictureOf({ G, useCull }) {
  const { chartId, deep, W, H } = G;
  if (deep) {
    let most = 0;
    for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) most = Math.max(most, deepPixelScale(deep, W, H, x * W, y * H));
    return { most: 1.1 * most, seen: Math.cosh(deepViewRadius(deep, W, H)) };
  }
  if (isStripGeom(G)) return { most: G.S, seen: Infinity };
  if (isRingGeom(G)) return { most: ringLargest(G), seen: Infinity };
  if (chartId === RADIAL_ID) {
    // (three of the radial views are largest in the middle, the equal-area one at its rim)
    const seen = radialEnds(G.rk) ? Math.cosh(G.ra) : Infinity, round = roundScale(G);
    return { most: Math.max(roundAt(round, 1), seen < Infinity ? roundAt(round, seen) : 0), seen, round };
  }
  if (chartId === BAND_ID) {
    const { S, cx, cy, upright } = G, room = upright ? G.xLeft >= 0 && G.xRight <= W : G.yTop >= 0 && G.y0 <= H;
    return { most: 0.5 * S, seen: Infinity, along: useCull && room ? (upright ? [cy - H, cy] : [-cx, W - cx]).map((v) => Math.sinh(v / S)) : null };
  }
  return { most: chartId === DISC_ID ? 0.1925 * G.Rpx : chartId === UHP_ID ? G.y0 : G.Rpx, seen: Infinity, unbent: chartId === KLEIN_ID };
}
/** That largest scale, for the sides of one sheet: Klein's chart bends none that is a line of the plane. */
const mostOf = ({ most, unbent }, sheet) => (unbent && sheet.straight ? Math.min(KLEIN_PX, most) : most);
/**
 * Are the plane's lines straight in the picture, all of them? In Klein's chart they are, and in the deep camera by its rim; the one that stands
 * far inside shows a disc about its own middle, whatever the chart, and bends them (hyp-deep-zoom.js, modes 3 and 2).
 */
const linesStraight = ({ isKlein, G: { deep } }) => isKlein && !(deep && deep.mode === 2);

/** A radial view's scale goes by the height z over the middle alone. Here it is by steps of z, ROUND_STEPS to its doubling, and the most there is in each. */
const ROUND_STEPS = 32, round = { kind: -1, reach: 0, px: 0, at: new Float64Array(24 * ROUND_STEPS) };
function roundScale(G) {
  if (round.kind === G.rk && round.reach === G.ra && round.px === G.Rpx) return round;
  Object.assign(round, { kind: G.rk, reach: G.ra, px: G.Rpx });
  for (let i = round.at.length, was = 0; i >= 0; i--) { const z = 2 ** (i / ROUND_STEPS), px = scaleMax(G, [Math.sqrt(z * z - 1), 0, z]); if (i < round.at.length) round.at[i] = Math.max(px, was); was = px; }
  return round;
}
const roundAt = ({ at }, z) => at[Math.min(at.length - 1, (ROUND_STEPS * Math.log2(z)) | 0)];

/** How large a copy is drawn: px to the unit at its nearest place and `most` at the most, or 0 where all of it lies outside the picture. (A height is held at 1: that of a corner on the very middle comes to .99999999999.) */
function nearPx(G, { hull, bounds }, T, most, { seen, round }) {
  const { chartId, deep } = G;
  if (!deep && chartId === UHP_ID) return Math.min(most, G.S / Math.max(1e-9, leastOn(hull, T[6] - G.sinA * T[0] - G.cosA * T[3], T[7] - G.sinA * T[1] - G.cosA * T[4], T[8] - G.sinA * T[2] - G.cosA * T[5], 0)));
  if (!deep && chartId === BAND_ID) { const y = leastOn(hull, T[3], T[4], T[5], -1); return y < 1 ? most : (G.S * y) / (1 + y * y); }
  if (goesByLine(G)) return most;
  const z = Math.max(1, leastOn(hull, T[6], T[7], T[8], 1));
  if (z >= seen) return 0;
  // (the window is a half-plane with its foot at the rim, one unit of it vRefPx; or, away from the rim, a disc about its own middle)
  if (deep) return Math.min(most, deep.mode === 2 ? (2 * most) / (1 + z) : Math.max(1, deep.vRefPx) / Math.max(1e-9, leastOn(hull, T[6] - T[3], T[7] - T[4], T[8] - T[5], 0)));
  if (chartId === DISC_ID) return z < 2 ? most : (G.Rpx * Math.sqrt((z - 1) / (z + 1))) / (1 + z);
  if (chartId === KLEIN_ID) return Math.min(most, G.Rpx / z);
  // (a radial view: the equal-area one grows outward, to its rim. The cosh of its farthest place is by the sum of two ways out)
  const far = T[8] * bounds.coshMaxR + Math.sqrt(Math.max(0, T[8] * T[8] - 1)) * bounds.sinhMaxR;
  return Math.max(roundAt(round, z), roundAt(round, Math.min(seen, far)));
}

/** The scale at the middle of a copy, or -1 where nothing of it is seen. */
function middlePx(frame, bounds, T, { along, round }) {
  const { G } = frame;
  if (along) {
    // (most copies in the band have their middle in the picture, and need not be asked whether they reach into it)
    const c = 1 / Math.sqrt(1 + T[5] * T[5]), way = T[2] * c, px = G.S * c;
    if (way > along[0] && way < along[1]) return px * bounds.maxScaleMul > LEAST_PX ? px : -1;
  }
  const px = cullHypBall(frame, bounds, T, LEAST_PX, PAD_PX);
  return px ? px : round ? roundAt(round, Math.max(1, T[8])) : scaleMax(G, [T[2], T[5], T[8]]);
}

/** How fine the copy of a sheet at T is drawn: its level, or -1 where nothing of it is seen. */
export function levelOf(frame, sheet, T, picture = pictureOf(frame)) {
  const { fboDpr } = frame, { bounds, hull } = sheet, most = mostOf(picture, sheet), middle = middlePx(frame, bounds, T, picture);
  if (middle < 0) return -1;
  // (first by the ball that holds it, which settles it for the smallest)
  const level = sheetLevelFor(sheet, Math.min(middle * bounds.maxScaleMul, most) * fboDpr);
  if (!level || !hull) return level;
  let px = nearPx(frame.G, sheet, T, most, picture);
  // (of the dozen tiles of a small star one is as near as that, and the others stand off: they are cut by half of it. The chords of
  // the nearest may then be out by two fifths of a pixel, and those of the others by less than they were. In Klein's chart, where a scale
  // over KLEIN_PX is not told, that is every star: no chord is out there, and either side of a line is right to a sixth of a pixel)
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
    const fills = (inkA, inkB, much) => { area += much; for (const i of [inkA, inkB]) inks.push([parseHexRgb(sheet.inks[i].hex), much / 2]); };
    for (const piece of sheet.pieces) fills(piece.ink, piece.flip, piece.area);
    // (and what runs up its cusps, from where the sheet ends: so small there are no lines there)
    for (const { strips } of sheet.cusps) for (const { from, to, ink, flip } of strips) fills(ink, flip, (to - from) * ARM_LONG);
    for (const { a, b, len, look, ink, flip } of sheet.lines) {
      const { look: kind, rib, wmax } = sheet.looks[look], w0 = 2 * (rib || ribbon) * kPx, thin = kind === 'edge', w = Math.min(ribbonWmax({ wmax }, zWmax), Math.max(thin ? 0.8 : 0.5, w0));
      // (a line along the tile's outline is laid a second time by the tile beyond it: half of what the two come to is this one's)
      const faint = seen * (thin ? Math.min(1, Math.max(0.2, w0) / 0.8) : 1), c = (len * w * faint * (onOutline(sheet.hull, a, b) ? 1 - faint / 2 : 1)) / kPx;
      cover += c;
      for (const k of [ink, flip ?? ink]) { const rgb = parseHexRgb(sheet.inks[k].hex), q = thin ? rimRgb(rgb, edgeRgb) : rgb; for (let i = 0; i < 3; i++) over[i] += (c * q[i]) / 2; }
    }
  }
  const under = area > 0 ? Math.exp(-cover / area) : 0;
  for (const [rgb, a] of inks) rgb.forEach((v, i) => { light[i] += (lightIn(under * v + (cover > 0 ? ((1 - under) * over[i]) / cover : 0)) * a) / area; });
  return area > 0 ? light.map(lightOut) : null;
}

/** The same where the group's mirrors are shown over them, and lie as close: each stretch once, between a tile and its image (chain-gl-lines.js, layHypSegs). */
function underMirrors(rgb, sheets, { model, collar, mirrorInk, dark, most, lineRoom }) {
  const long = getSceneMeta(model.geo, model.st).reduce((sum, { collarSegs }) => sum + (collarSegs || []).reduce((s, { a, b }) => s + dist(a, b), 0), 0);
  const area = (collar.byPar ? 1 : 2) * sheets.reduce((sum, sheet) => sum + (sheet ? sheet.pieces.reduce((s, p) => s + p.area, 0) : 0), 0);
  const ink = parseCssColor(mirrorInk, mirrorInk4(dark)), seen = 1 - Math.exp((-ink[3] * long * Math.min(lineRoom, mirrorPen(false, most) / MEAN_PX)) / area);
  return rgb.map((v, i) => v + (ink[i] - v) * seen);
}

const means = new WeakMap();
/**
 * The ground of the half-plane's picture and of the band's, [r, g, b]: whatever list the tiles come from, along the edge it ends in pieces too small to be
 * told apart, and what lies under them there is their own colour. So it is in every chart where the surface has cusps: the smallest are as many as the
 * tiles, and have no disc of their own. null: the page's ground, which an open end parts the tiles to show. (The 2D canvas asks it too, for the first pictures: disc-paint-2d.js, paintPattern)
 */
export function tileGround(frame, ribbonWmax) {
  const { collar, model, isUhp, isBand } = frame;
  if (!collar || !collar.byTile || !(isUhp || isBand || collar.some((e) => e?.cusps?.length)) || !model || model.st.elementary || model.geo.open) return null;
  let made = means.get(collar);
  const lines = frame.drawLines && frame.segs && frame.segs.length ? `${frame.mirrorInk || 'plain'} ${frame.most}` : '', key = `${frame.ribbon}|${frame.zWmax}|${frame.edgeRgb}|${lines}`;
  if (!made || made.key !== key) {
    const sheets = Array.from(collar, sheetOf), rgb = meanInk(sheets, MEAN_PX, frame, ribbonWmax);
    means.set(collar, (made = { key, rgb: rgb && lines ? underMirrors(rgb, sheets, frame) : rgb }));
  }
  return made.rgb;
}

/** The sheet of the tile beside one that has this sheet, its mirror image: the same, or, of a print with a tone of its own for the back of a pair of pants, that of the other side. */
function besideIn(collar) {
  const back = collar.byPar | 0, beside = new Map();
  if (back) Array.from(collar, sheetOf).forEach((sheet, k) => { if (sheet) beside.set(sheet, sheetOf(collar[(k + back) % (2 * back)]) || sheet); });
  return (sheet) => beside.get(sheet) || sheet;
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
  // (by kind and level: how many copies, where the first of them stands among the places, and the level they are drawn at)
  let counts = new Int32Array(0), starts = new Int32Array(0), goes = new Int16Array(0), drawn = null;
  // (mergeLevels: of each level of a kind that has copies, which it is, how many copies up to it, the least they all cost, and the first that goes with it)
  const at = new Int32Array(LEVELS), upTo = new Int32Array(LEVELS), least = new Float64Array(LEVELS), from = new Int32Array(LEVELS);
  const one = [0, 0, 0, 0, 0, 0, 0, 0, 0];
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
    layer = { gl, sheets: whole ? sheets : null, of: kinds.map((s) => sheets.indexOf(s)), cards: sheets.map(() => []), top: sheets.map(() => 0), beside: sheets.some((s) => s.cusps.length) ? besideIn(collar) : null };
    layers.set(key, layer);
    layers.trim(key);
    return whole ? layer : null;
  }
  /** The frame's list as the painter goes over it, twice: `n` copies, of tiles, or of stars, which are kept as numbers (stars-kept.js, Stars: `kind` and `place`); `of`: which sheet a kind has. */
  function listOf({ collar, model }, tiles, of) {
    const { kind = null, place = null } = tiles;
    return { n: place ? tiles.n : tiles.length, of, tiles, kind, place, back: collar.byPar | 0, C: model && model.geo ? model.geo.C : null, made: [] };
  }
  /** Which sheet copy i of it has (-1: none), and where the copy stands. (One function for both kinds of list, and one kind of array: called through the list the two took the tiles a fifth longer.) */
  function sheetAt({ of, tiles, kind, back }, i) {
    if (kind) return of[kind[i]];
    const t = tiles[i], k = !t || t.y < 0 ? -1 : back && t.par ? t.y + back : t.y;
    return k >= 0 && k < of.length ? of[k] : -1;
  }
  function frameAt({ tiles, place, C, made }, i) {
    if (place) { for (let c = 0, o = 9 * i; c < 9; c++) one[c] = place[o + c]; return one; }
    // (a tile that comes without the frame at its middle: a scene that was not walked by the tiler)
    const t = tiles[i];
    return t.Mc || made[i] || (made[i] = t.M && C && C[t.y] ? mul(t.M, C[t.y]) : null);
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

  /**
   * Which levels of kind k are drawn: a copy may be finer than it needs to be, so the copies of a level can go with those of the next that
   * is drawn, for the numbers that its mesh has more, and save a group of their own. The least of all the ways to do that.
   */
  function mergeLevels(sheet, cards, k, straight) {
    let m = 0, n = 0;
    for (let l = 0; l < LEVELS; l++) {
      if (!counts[k * LEVELS + l]) continue;
      n += counts[k * LEVELS + l];
      const { fills, lines } = indexAt(sheet, l), each = straight && sheet.straight ? lines : fills + lines;
      let best = Infinity;
      for (let i = 0; i <= m; i++) { const cost = i ? least[i - 1] + each * (n - upTo[i - 1]) : each * n; if (cost < best) { best = cost; from[m] = i; } }
      at[m] = k * LEVELS + l; upTo[m] = n; least[m] = best + GROUP_COST + (cards[l] ? 0 : MAKING_COST * (fills + lines));
      m++;
    }
    for (let i = m - 1; i >= 0; i = from[i] - 1) for (let j = from[i]; j < i; j++) { goes[at[j]] = at[i]; counts[at[i]] += counts[at[j]]; counts[at[j]] = 0; }
  }

  /** Every copy in sight is put in its group, by its kind and by how fine it is wanted: how many are drawn. */
  function sortCopies(frame, layer, list) {
    const { fboDpr } = frame, { sheets, cards, top } = layer, kinds = sheets.length, picture = pictureOf(frame);
    if (group.length < list.n) group = new Int16Array(2 * list.n);
    if (counts.length !== kinds * LEVELS) { counts = new Int32Array(kinds * LEVELS); starts = new Int32Array(kinds * LEVELS); goes = new Int16Array(kinds * LEVELS); }
    counts.fill(0);
    for (let g = 0; g < goes.length; g++) goes[g] = g;
    for (let k = 0; k < kinds; k++) top[k] = Math.max(top[k], sheetLevelFor(sheets[k], mostOf(picture, sheets[k]) * fboDpr));
    let n = 0;
    for (let i = 0; i < list.n; i++) {
      const k = sheetAt(list, i), T = k < 0 ? null : frameAt(list, i), level = T ? levelOf(frame, sheets[k], T, picture) : -1;
      group[i] = -1;
      if (level < 0) continue;
      group[i] = k * LEVELS + level;
      counts[group[i]]++;
      n++;
    }
    for (let k = 0; k < kinds; k++) mergeLevels(sheets[k], cards[k], k, linesStraight(frame));
    return n;
  }

  /** Their places, group after group, sent to the card in one go. */
  function sendPlaces(ctx, frame, list, n) {
    const { gl, sheetInstVbo } = ctx, G = frame.isUhp ? frame.G : null;
    for (let g = 0, at = 0; g < counts.length; g++) { starts[g] = at; at += counts[g]; }
    if (places.length < 9 * n) places = new Float32Array(Math.max(2 * places.length, 9 * n));
    for (let i = 0; i < list.n; i++) if (group[i] >= 0) writeInstMat3(places, starts[goes[group[i]]]++, frameAt(list, i), G);
    for (let g = 0; g < counts.length; g++) starts[g] -= counts[g];
    gl.bindBuffer(gl.ARRAY_BUFFER, sheetInstVbo);
    if (room < places.length) { room = places.length; gl.bufferData(gl.ARRAY_BUFFER, places.byteLength, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, places.subarray(0, 9 * n));
  }

  function drawPart(ctx, frame, layer, part, before) {
    const { gl } = ctx;
    for (let k = layer.sheets.length - 1; k >= 0; k--) {
      const sheet = layer.sheets[k];
      let first = true;
      const lay = (l, start, n) => {
        const card = cardOf(ctx, layer, k, l), [from, many] = card.parts[part];
        if (!many || !n) return;
        if (first) { before(sheet); first = false; }
        ctx.bindCommaInstAttrib(card, ctx.sheetInstVbo, 36 * start);
        gl.drawElementsInstanced(gl.TRIANGLES, many, card.type, from * card.wide, n);
        told.draws++; told.corners += many * n;
      };
      const g0 = k * LEVELS;
      // (where the picture bends no line, a piece whose sides are all lines is its corners, for every copy)
      if (part === 0 && linesStraight(frame) && sheet.straight) { let n = 0; for (let l = 0; l < LEVELS; l++) n += counts[g0 + l]; lay(0, starts[g0], n); } else for (let l = 0; l < LEVELS; l++) if (counts[g0 + l]) lay(l, starts[g0 + l], counts[g0 + l]);
    }
  }

  function draw(ctx, frame) {
    const { collar, scene } = frame, tiles = scene && scene.tiles, { gl, sheetFillP, sheetLineP } = ctx;
    if (!collar.byTile || !tiles || frame.isEuclid || !sheetFillP || !sheetLineP) return false;
    const layer = layerOf(gl, collar, tiles.stars);
    if (!layer) return false;
    drawn = layer;
    const list = listOf(frame, tiles, layer.of), n = sortCopies(frame, layer, list);
    told.tiles = n; told.draws = told.corners = 0;
    if (n) drawSheets(ctx, frame, layer, list, n);
    if (layer.beside && ctx.cuspFillP) told.draws += drawTileDiscs(ctx, frame, (visit) => eachBesideCusp(frame, layer, list, visit), layer.beside);
    return true;
  }

  /** Every copy of the list whose tile runs into a cusp, and the tile that the picture's middle lies in: high up in a cusp that is the one that tells of it, for there no tile's outline is in the picture. */
  function eachBesideCusp({ collar, model }, layer, list, visit) {
    for (let i = 0; i < list.n; i++) { const k = sheetAt(list, i); if (k >= 0 && layer.sheets[k].cusps.length) visit(layer.sheets[k], frameAt(list, i)); }
    const here = model && model.geo ? tileHere(model.geo) : null, sheet = here && sheetOf(collar[(collar.byPar | 0) && here.par ? here.y + collar.byPar : here.y]);
    if (sheet) visit(sheet, mul(here.M, model.geo.C[here.y]));
  }

  function drawSheets(ctx, frame, layer, list, n) {
    const { scene: { tiles }, sharpLinear, edgeRgb, zWmax, ribbon } = frame, { gl, sheetFillP, sheetLineP } = ctx;
    sendPlaces(ctx, frame, list, n);

    const inksOf = (u) => (sheet) => {
      sheet.inks.forEach(({ kind, hex }, i) => { const rgb = parseHexRgb(hex); ink.set(toColor3(kind === 'edge' ? rimRgb(rgb, edgeRgb) : rgb, sharpLinear), 3 * i); });
      gl.uniform3fv(u.uInk, ink);
    };
    bindChartProgram(ctx, frame, sheetFillP);
    if ((frame.isUhp || frame.isBand) && ground(ctx, frame)) gl.uniform2f(sheetFillP.u.uFadeZ, LINES_OUT[0], LINES_OUT[1]);
    drawPart(ctx, frame, layer, 0, inksOf(sheetFillP.u));
    if (!frame.noLines) {
      bindChartProgram(ctx, frame, sheetLineP);
      // (the tiler's list ends in tiles that stand out of it with their lines whole; and the stars' in lines that go out: stars-kept.js, past)
      // (past 16 times there is one list for all, which goes on to the rim, and the lines go out as the pieces do: chain-gl-insts.js, sceneEnds)
      if (!frame.G.deep) gl.uniform2f(sheetLineP.u.uFadeZ, tiles.past ? Math.cosh(tiles.end) : 0, tiles.past ? Math.cosh(tiles.end + tiles.past) : 0);
      const inks = inksOf(sheetLineP.u), before = (sheet) => {
        inks(sheet);
        // (a thin line is 0.8 px wide at the least and pales below that, a cut half a px: RIBBON_WIDTH_GLSL, uThin)
        sheet.looks.forEach((q, i) => looks.set([2 * (q.rib || ribbon), ctx.ribbonWmax(q, zWmax), q.look === 'edge' ? 3 : 0, 0], 4 * i));
        gl.uniform4fv(sheetLineP.u.uLook, looks);
      };
      drawPart(ctx, frame, layer, 1, before);
      drawPart(ctx, frame, layer, 2, before);
    }
  }

  /** ... as this frame's target keeps its light. */
  function ground(ctx, frame) {
    const rgb = ctx.sheetFillP ? tileGround(frame, ctx.ribbonWmax) : null;
    return rgb && toColor3(rgb, frame.sharpLinear);
  }

  function warm(ctx) {
    if (!drawn || drawn.gl !== ctx.gl) return;
    drawn.sheets.forEach((_, k) => { for (let l = 0; l <= drawn.top[k]; l++) cardOf(ctx, drawn, k, l); });
  }

  /** The corners that both programs read, three of nothing and one place, for the first draw with either (first-draw.js): draw(vao). They are gone after it. */
  function withCorners(gl, draw) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new ArrayBuffer(3 * SHEET_STRIDE), gl.STATIC_DRAW);
    layCorner(gl);
    const at = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), gl.STATIC_DRAW);
    layPlaces(gl);
    gl.bindVertexArray(null);
    draw(vao);
    safeDel(gl, 'deleteVertexArray', vao); safeDel(gl, 'deleteBuffer', vbo); safeDel(gl, 'deleteBuffer', at);
  }

  return { draw, ground, lays: (ctx, collar) => !!(collar.byTile && ctx.sheetFillP && ctx.sheetLineP && layerOf(ctx.gl, collar)), warm, withCorners, forget() { layers.clear(); drawn = null; room = 0; }, last: () => ({ ...told }) };
}
