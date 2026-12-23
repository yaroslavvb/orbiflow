// chain-gl-sheets.js — the layers that are laid tile by tile (the Quotient, the Fan, the Pants) as the chain renderer
// draws them: the sheet of every kind of tile (tile-sheet.js) at the places of its copies, each as fine as it is large.
//
// A frame writes one place for a tile that is in sight, whatever its sheet holds, sends them all at once, and draws the
// copies of one kind and one fineness together: the pieces of every kind first, then the thin lines, then the cuts. The laws of what is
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
import { SHEET_STRIDE, SHEET_INKS, SHEET_LOOKS, sheetOf, sheetLevelFor, leastOn, levelMesh } from './tile-sheet.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID } from './chart-ids.js';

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

/** So many finenesses at most, for the numbering of a frame's groups (a side is at most 8 long, and never cut under a hundredth). */
const LEVELS = 12;
/** A tile whose copy has fewer px to the unit than this even where it is largest is not drawn; and how far out of the picture one may stand, px. */
const LEAST_PX = 0.92, PAD_PX = 24;

/**
 * How large a copy is drawn, as the bend of its sides goes by it: px to the unit at its nearest place, and never more
 * than any place of the picture has (mostPx). On the disc a chord stands off its side by r times the bound that
 * tile-sheet.js gives, r the way out from the middle, and r times the scale is most at r = 0.58, 0.385 of the middle's.
 */
const mostPx = (G) => (G.deep ? Infinity : G.chartId === DISC_ID ? 0.1925 * G.Rpx : G.chartId === UHP_ID ? G.y0 : G.chartId === BAND_ID ? G.S : G.chartId === KLEIN_ID ? G.Rpx : Infinity);
const _far = [0, 0, 1];
function nearPx(G, hull, T, most) {
  if (G.chartId === UHP_ID) return Math.min(most, G.S / Math.max(1e-9, leastOn(hull, T[6] - G.sinA * T[0] - G.cosA * T[3], T[7] - G.sinA * T[1] - G.cosA * T[4], T[8] - G.sinA * T[2] - G.cosA * T[5], 0)));
  if (G.chartId === BAND_ID) return G.S / Math.hypot(1, leastOn(hull, T[3], T[4], T[5], -1));
  const z = leastOn(hull, T[6], T[7], T[8], 1);
  if (G.chartId === DISC_ID) return z < 2 ? most : (G.Rpx * Math.sqrt((z - 1) / (z + 1))) / (1 + z);
  if (G.chartId === KLEIN_ID) return G.Rpx / z;
  _far[0] = Math.sqrt(z * z - 1); _far[2] = z;
  return scaleMax(G, _far);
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

  /** Every tile in sight is put in its group, by its kind and by how fine it is wanted: how many are drawn. */
  function sortTiles(frame, layer, tiles, held) {
    const { G, collar, fboDpr } = frame, back = collar.byPar | 0, { sheets, top } = layer, kinds = sheets.length, most = mostPx(G);
    if (group.length < tiles.length) group = new Int16Array(2 * tiles.length);
    if (counts.length !== kinds * LEVELS) { counts = new Int32Array(kinds * LEVELS); starts = new Int32Array(kinds * LEVELS); }
    counts.fill(0);
    for (let k = 0; k < kinds; k++) if (sheets[k]) top[k] = Math.max(top[k], sheetLevelFor(sheets[k], most < Infinity ? most * fboDpr : 0));
    const p = [0, 0, 1];
    let n = 0;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      group[i] = -1;
      if (!t || t.y < 0) continue;
      const k = back && t.par ? t.y + back : t.y, sheet = k < kinds ? sheets[k] : null, T = sheet ? t.Mc || held(t, i) : null;
      if (!T) continue;
      const k0 = cullHypBall(frame, sheet.bounds, T, LEAST_PX, PAD_PX);
      if (k0 < 0) continue;
      // (first by the ball that holds it, which settles it for the thousands of small ones)
      let px = k0;
      if (!(px > 0)) { p[0] = T[2]; p[1] = T[5]; p[2] = T[8]; px = scaleMax(G, p); }
      let level = sheetLevelFor(sheet, Math.min(px * sheet.bounds.maxScaleMul, most) * fboDpr);
      if (level > 0 && sheet.hull && !G.deep) level = Math.min(level, sheetLevelFor(sheet, nearPx(G, sheet.hull, T, most) * fboDpr));
      group[i] = k * LEVELS + level;
      counts[group[i]]++;
      n++;
    }
    return n;
  }

  /** Their places, group after group, sent to the card in one go. */
  function sendPlaces(ctx, frame, tiles, held, n) {
    const { gl, sheetInstVbo } = ctx, G = frame.isUhp ? frame.G : null;
    for (let g = 0, at = 0; g < counts.length; g++) { starts[g] = at; at += counts[g]; }
    if (places.length < 9 * n) places = new Float32Array(Math.max(2 * places.length, 9 * n));
    for (let i = 0; i < tiles.length; i++) if (group[i] >= 0) writeInstMat3(places, starts[group[i]]++, tiles[i].Mc || held(tiles[i], i), G);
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
      for (let l = 0; l < LEVELS && sheet; l++) {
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
