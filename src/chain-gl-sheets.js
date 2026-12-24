// chain-gl-sheets.js — the layers that are laid tile by tile (the Quotient, the Fan, the Pants) as the chain renderer
// draws them: the sheet of every kind of tile (tile-sheet.js) at the places of its copies, each as fine as it is large.
//
// A frame writes one place for a tile that is in sight, whatever its sheet holds, sends them all at once, and draws the
// copies of one kind and one fineness together: the pieces of every kind first, then the thin lines, then the cuts. A few copies that
// want a fineness of their own are drawn with those of the next finer one, where that is less for the card than their own draws. The laws of what is
// drawn are those of the strands it stands for (chain-gl-ribbons.js): the soft edge round a piece, the width a line has on the
// screen and how it fades, the fade toward the scene's end. tile-sheet.js says why, with his notes.
//
//   createTileSheets() -> { draw(ctx, frame), lays(ctx, collar), warm(ctx), warmPrograms(ctx, common), forget(), last() }
//     draw    lays the frame's layer; false where it is not laid by tiles, or holds a strand that is no part of a sheet
//     lays    whether it would, so that nobody else tells it where the copies stand (disc.js, copiesByTile)
//     warm    makes ahead, at rest, every fineness that the layer drawn last can come to need where the picture stands
//     forget  the card has lost all that was on it
//     last    what the last frame came to: { tiles, draws, corners }

import { GLSL_HEAD, HYP_EDGE_FADE_GLSL, createGlBuffer, createLruPool, safeDel } from './gl-utils.js';
import { CHART_RIM_UNIFORMS, CHART_RIM_COV_GLSL, PROJ_GLSL, NDC_GLSL, RIBBON_WIDTH_GLSL } from './chain-gl-shaders.js';
import { mul } from './hyp.js';
import { scaleMax } from './chart.js';
import { rimRgb } from './chain-gl-geom.js';
import { parseHexRgb } from './gl-math.js';
import { toColor3, bindChartProgram, writeInstMat3, cullHypBall } from './chain-gl-insts.js';
import { SHEET_STRIDE, SHEET_INKS, SHEET_LOOKS, SHEET_LEVELS as LEVELS, sheetOf, sheetLevelFor, indexAt, leastOn, levelMesh } from './tile-sheet.js';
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
void main() {
  float a = vAlpha * chartRimCov(vCssPos) * hypEdgeFade();
  if (a <= 0.002) discard;
  o = vec4(vInk * a, a);
}`;

/** The lines: a corner stands beside the line, across the way it runs, as far as the ribbons' own law of width says (RIBBON_VS). */
export const SHEET_LINE_VS = `${SHEET_VS_HEAD}uniform vec4 uLook[${SHEET_LOOKS}];
out float vAcrossPx;
out float vHalfW;
out float vVis;
float uRib2, uWmax, uThin;
const vec2 uPass = vec2(0.0), uFadeZ = vec2(0.0);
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
/**
 * What it costs to draw a group of copies by itself (three draws: its pieces, its thin lines, its bold ones), and to make a mesh that is not on
 * the card yet, for each number of its index: both by the numbers that the card could go through in that time.
 */
const GROUP_COST = 24000, MAKING_COST = 200;
/** No line of Klein's chart bends, and its width follows the place in steps as fine as for this scale, px to the unit: it changes by less than a tenth of a pixel in one. */
const KLEIN_PX = 12;

/**
 * What of the chart the picture holds: `most`, the largest scale that any place of it has, px to the unit, as the bend of
 * a side goes by it; `seen`, the cosh of how far from its middle it goes (Infinity where the chart does). On the disc a chord
 * stands off its side by r times the bound that tile-sheet.js gives, r the way out from the middle, and r times the scale
 * is most at r = 0.58, 0.385 of the middle's. In the band it is that bound times the sine of how far up the strip it lies, most half-way
 * between the middle line and an edge. Zoomed in past 16 the picture is a window (hyp-deep-zoom.js).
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

/** How large a copy is drawn: px to the unit at its nearest place and `most` at the most, or 0 where all of it lies outside the picture. */
function nearPx(G, { hull, bounds }, T, most, { seen, round }) {
  const { chartId, deep } = G;
  if (!deep && chartId === UHP_ID) return Math.min(most, G.S / Math.max(1e-9, leastOn(hull, T[6] - G.sinA * T[0] - G.cosA * T[3], T[7] - G.sinA * T[1] - G.cosA * T[4], T[8] - G.sinA * T[2] - G.cosA * T[5], 0)));
  if (!deep && chartId === BAND_ID) { const y = leastOn(hull, T[3], T[4], T[5], -1); return y < 1 ? most : (G.S * y) / (1 + y * y); }
  const z = leastOn(hull, T[6], T[7], T[8], 1);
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
  const px = nearPx(frame.G, sheet, T, most, picture);
  return px > 0 ? Math.min(level, sheetLevelFor(sheet, px * fboDpr)) : -1;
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
  const told = { tiles: 0, draws: 0, corners: 0 }, ink = new Float32Array(3 * SHEET_INKS), looks = new Float32Array(4 * SHEET_LOOKS);

  function free({ gl, cards }) {
    for (const levels of cards) for (const c of levels) if (c) { safeDel(gl, 'deleteVertexArray', c.vao); safeDel(gl, 'deleteBuffer', c.vbo); safeDel(gl, 'deleteBuffer', c.ibo); }
  }

  /** The layer's sheets, with what of them is on the card: null where a strand of it is no part of a sheet. */
  function layerOf(gl, collar) {
    let layer = layers.get(collar);
    if (layer) return layer.sheets ? layer : null;
    const sheets = Array.from(collar, sheetOf), whole = sheets.every((s, k) => s || !collar[k] || !collar[k].length);
    layer = { gl, sheets: whole ? sheets : null, cards: sheets.map(() => []), top: sheets.map(() => 0) };
    layers.set(collar, layer);
    layers.trim(collar);
    return whole ? layer : null;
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

  /** Every tile in sight is put in its group, by its kind and by how fine it is wanted: how many are drawn. */
  function sortTiles(frame, layer, tiles, held) {
    const { G, collar, fboDpr } = frame, back = collar.byPar | 0, { sheets, cards, top } = layer, kinds = sheets.length, picture = pictureOf(frame);
    if (group.length < tiles.length) group = new Int16Array(2 * tiles.length);
    if (counts.length !== kinds * LEVELS) { counts = new Int32Array(kinds * LEVELS); starts = new Int32Array(kinds * LEVELS); goes = new Int16Array(kinds * LEVELS); }
    counts.fill(0);
    for (let g = 0; g < goes.length; g++) goes[g] = g;
    for (let k = 0; k < kinds; k++) if (sheets[k]) top[k] = Math.max(top[k], sheetLevelFor(sheets[k], mostOf(picture, sheets[k]) * fboDpr));
    let n = 0;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      group[i] = -1;
      if (!t || t.y < 0) continue;
      const k = back && t.par ? t.y + back : t.y, sheet = k < kinds ? sheets[k] : null, T = sheet ? t.Mc || held(t, i) : null, level = T ? levelOf(frame, sheet, T, picture) : -1;
      if (level < 0) continue;
      group[i] = k * LEVELS + level;
      counts[group[i]]++;
      n++;
    }
    for (let k = 0; k < kinds; k++) if (sheets[k]) mergeLevels(sheets[k], cards[k], k, linesStraight(frame));
    return n;
  }

  /** Their places, group after group, sent to the card in one go. */
  function sendPlaces(ctx, frame, tiles, held, n) {
    const { gl, sheetInstVbo } = ctx, G = frame.isUhp ? frame.G : null;
    for (let g = 0, at = 0; g < counts.length; g++) { starts[g] = at; at += counts[g]; }
    if (places.length < 9 * n) places = new Float32Array(Math.max(2 * places.length, 9 * n));
    for (let i = 0; i < tiles.length; i++) if (group[i] >= 0) writeInstMat3(places, starts[goes[group[i]]]++, tiles[i].Mc || held(tiles[i], i), G);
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
      if (!sheet) continue;
      const g0 = k * LEVELS;
      // (where the picture bends no line, a piece whose sides are all lines is its corners, for every copy)
      if (part === 0 && linesStraight(frame) && sheet.straight) { let n = 0; for (let l = 0; l < LEVELS; l++) n += counts[g0 + l]; lay(0, starts[g0], n); } else for (let l = 0; l < LEVELS; l++) if (counts[g0 + l]) lay(l, starts[g0 + l], counts[g0 + l]);
    }
  }

  function draw(ctx, frame) {
    const { collar, scene, model, sharpLinear, edgeRgb, zWmax, ribbon } = frame, tiles = scene && scene.tiles, { gl, sheetFillP, sheetLineP } = ctx;
    if (!collar.byTile || !tiles || frame.isEuclid || !sheetFillP || !sheetLineP) return false;
    const layer = layerOf(gl, collar);
    if (!layer) return false;
    drawn = layer;
    // (a tile that comes without the frame at its middle: a scene that was not walked by the tiler)
    const C = model && model.geo ? model.geo.C : null, made = [];
    const held = (t, i) => made[i] || (made[i] = t.M && C && C[t.y] ? mul(t.M, C[t.y]) : null);
    const n = sortTiles(frame, layer, tiles, held);
    told.tiles = n; told.draws = told.corners = 0;
    if (!n) return true;
    sendPlaces(ctx, frame, tiles, held, n);

    const inksOf = (u) => (sheet) => {
      sheet.inks.forEach(({ kind, hex }, i) => { const rgb = parseHexRgb(hex); ink.set(toColor3(kind === 'edge' ? rimRgb(rgb, edgeRgb) : rgb, sharpLinear), 3 * i); });
      gl.uniform3fv(u.uInk, ink);
    };
    bindChartProgram(ctx, frame, sheetFillP);
    drawPart(ctx, frame, layer, 0, inksOf(sheetFillP.u));
    if (!frame.noLines) {
      bindChartProgram(ctx, frame, sheetLineP);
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

  function warm(ctx) {
    if (!drawn || drawn.gl !== ctx.gl) return;
    drawn.sheets.forEach((sheet, k) => { for (let l = 0; sheet && l <= drawn.top[k]; l++) cardOf(ctx, drawn, k, l); });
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

  return { draw, lays: (ctx, collar) => !!(collar.byTile && ctx.sheetFillP && ctx.sheetLineP && layerOf(ctx.gl, collar)), warm, warmPrograms, forget() { layers.clear(); drawn = null; room = 0; }, last: () => ({ ...told }) };
}
