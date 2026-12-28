// chain-gl-cusps.js — what fills a cusp, as the chain renderer draws it: one disc about the cusp's own point.
//
// What runs up a cusp goes on without end, narrower and narrower, and whoever lays it copy by copy stops somewhere. There the ground was bare: two black half discs beside the cusp, one on either
// side. His note of Mon 14 Dec 2026, 22:45, of 222∞ in the Pebbles: "around the infinity point there are two black circles, um, which look weird". The stone there has been a disc in its own ink since that night. The
// layers that are laid tile by tile (the Quotient, the Pants) kept theirs until Mon 28 Dec: 35 px high on 23∞, with the middle of the picture two deep in the cusp.
//
//   drawStoneDiscs   the discs of the Pebbles' stones, in one ink
//   drawTileDiscs    those of the tiles. Side by side up a cusp stand strips and the lines between them, and one turn of it is like the next (turnOf). So a pixel is told by how far along the cusp's horocycles it lies, and has as much
//                    of each strip as it covers: where they are narrower than a pixel, their mean. The lines are let go of as they close in on one another, so that they cover no more and no more of it: it ends in one tone.
// Both are one program, CUSP_FILL (chain-gl-shaders.js).
//   eachCuspEnd      the same cusps for the 2D painter, which lays the tiles' arms themselves: the colour in which the strips up each end

import { deepSquare, deepWindow, writeDeepNormal } from './hyp-deep-zoom.js';
import { straightRim } from './chart-kinds.js';
import { apply, det } from './hyp.js';
import { rimRgb } from './chain-gl-geom.js';
import { lightIn, lightOut, parseHexRgb } from './gl-math.js';
import { sheetOf } from './tile-sheet.js';
import { toColor3, bindChartProgram, uploadSubBuf } from './chain-gl-insts.js';
import { CUSP_STRIPS } from './chain-gl-shaders.js';

const FLOATS = 16, PAD_PX = 24, seen = [0, 0, 0];
/** A cusp of the half-plane is told by its foot down to so much of its z that it lies under the top: that far down the foot is thirty units out. */
const NEAR_FOOT = 2e-3;

/** Is the disc of the null vector (x, y, z), what lies up the cusp from its horocycle on, in the picture, and no smaller there than a radius of leastPx? Past 16 times `seen` is then the square of the window that shows it. */
function showsDisc({ isDisc, isKlein, isUhp, G, W, H, useCull }, deep, x, y, z, leastPx) {
  if (deep) {
    // (the disc as the camera has it on its own half-plane, 1 / a high over the rim, by the square of the window that it is seen in)
    const { c, r } = deep, a = z - y, high = a > 1e-9 * z ? 1 / a : Infinity;
    return (z * c[2] - x * c[0] - y * c[1]) * Math.exp(-r) <= 1.02 && deepSquare(G.deep, W, H, high < Infinity ? x * high : 0, high, high, seen);
  }
  if (!useCull) return true;
  if (isDisc) {
    const r = G.Rpx / (1 + z), cx = G.cx + r * x, cy = G.cy - r * y;
    return r >= leastPx && cx + r >= -PAD_PX && cx - r <= W + PAD_PX && cy + r >= -PAD_PX && cy - r <= H + PAD_PX;
  }
  if (isKlein) {
    const d2 = 1 + z * z, r = G.Rpx / Math.sqrt(d2), k = G.Rpx * (z / d2), cx = G.cx + k * x, cy = G.cy - k * y;
    return r >= leastPx && cx + r >= -PAD_PX && cx - r <= W + PAD_PX && cy + r >= -PAD_PX && cy - r <= H + PAD_PX;
  }
  if (isUhp) {
    const rx = G.cosA * x - G.sinA * y, a = z - (G.sinA * x + G.cosA * y);
    if (!(a > 1e-5)) return true;
    const r = G.S / a, cx = G.cx + G.S * (rx / a);
    return r >= leastPx && cx + r >= -PAD_PX && cx - r <= W + PAD_PX && G.y0 - 2 * r <= H + PAD_PX;
  }
  return true;
}

/** That disc as copy n of the program's, in the ink (r, g, b) or, by `along`, in strips: how far along the cusp's horocycles a place lies is told by that vector as hyp-pieces.js, turnsUp, has it. long: how long the disc's own horocycle is. */
function putDisc(buf, n, G, x, y, z, [r, g, b], along = null, long = 1) {
  const o = FLOATS * n;
  buf.fill(0, o, o + FLOATS);
  buf[o] = x; buf[o + 1] = y; buf[o + 2] = z; buf[o + 3] = long;
  buf[o + 12] = r; buf[o + 13] = g; buf[o + 14] = b; buf[o + 15] = 1;
  if (G.deep) {
    writeDeepNormal(buf, o, G.deep, x, y, z);
    if (along) writeDeepNormal(buf, o + 4, G.deep, along[0], along[1], along[2]);
    buf[o + 7] = seen[0]; buf[o + 10] = seen[1]; buf[o + 11] = seen[2];
  } else if (along && straightRim(G.chart)) {
    // (on a half-plane from the cusp's foot, or from the picture's own middle where the cusp is its top, or its foot lies thirty units out and more. The band is a half-plane turned by a quarter. In doubles: near the top the foot is far out, and the
    // card's seven digits lost a tenth of a turn. By how far out, and not by the size of a alone: deep in a cusp all its numbers are small, and one that stood three degrees off the top was laid as if it stood there, its strips up to 16 px beside the tiles')
    const { cosA: c, sinA: s } = G, over = (v) => c * v[0] - s * v[1], up = (v) => s * v[0] + c * v[1], X = [x, y, z], a = z - up(X), d = along[2] - up(along);
    if (a > NEAR_FOOT * z) { const foot = over(X) / a; buf[o + 4] = -d / (a * long); buf[o + 5] = (2 * (over(along) - d * foot)) / (a * long); buf[o + 8] = foot; buf[o + 9] = a; }
    else { const k = 1 / (z * long); buf[o + 4] = -along[2] * k; buf[o + 5] = over(along) * k; buf[o + 6] = -0.5 * d * k; buf[o + 8] = over(X) / (2 * z); buf[o + 9] = -Math.max(0, a) / (2 * z); }
  } else if (along) {
    // (told from the line that runs from the middle of the picture to the cusp: that one's place, and how much of a turn it is from there to the place a quarter of the way round)
    buf[o + 4] = -along[2] / (z * long); buf[o + 5] = (along[1] * x - along[0] * y) / (z * z * long);
  }
}

function layDiscs(ctx, frame, n) {
  const { gl, cuspFillP, cuspVbo, cuspVao, cuspBuf } = ctx;
  uploadSubBuf(gl, cuspVbo, cuspBuf, n * FLOATS);
  bindChartProgram(ctx, frame, cuspFillP, cuspVao, false, frame.chartRpx, true);
  gl.uniform1i(cuspFillP.u.uStrips, 0);
}

export function drawStoneDiscs(ctx, frame, fillStrands, f, colLin, cullPxMin) {
  const { isEuclid, G, W, H, sceneIdeal } = frame, { gl } = ctx;
  if (isEuclid || !sceneIdeal || !sceneIdeal.length || !ctx.cuspFillP) return;
  const long = fillStrands.reduce((most, { poly }) => Math.max(most, poly.cuspE || 0), 0);
  if (!(long > 0)) return;
  const own = sceneIdeal.filter((c) => c.f === f && c.X), deep = G.deep ? deepWindow(G.deep, W, H) : null;
  if (!own.length) return;
  ctx.ensureCuspCap(own.length);
  let n = 0;
  for (const { X } of own) {
    const x = X[0] / long, y = X[1] / long, z = X[2] / long;
    if (showsDisc(frame, deep, x, y, z, 0.5 * cullPxMin)) putDisc(ctx.cuspBuf, n++, G, x, y, z, colLin);
  }
  if (!n) return;
  layDiscs(ctx, frame, n);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
}

/** The disc of the tiles round a cusp begins on the horocycle so long (1: that of the cusp's X, hyp-pieces.js, cuspsOf): whatever lies in no tile's outline lies up some cusp from there (pants.js, CUSP_TRIM). A smaller one than so, px, its radius, is left out. */
export const TILES_LONG = 0.5;
const LEAST_PX = 1;

/** The turns as they were told, by the cusp of the one sheet: { b, turn }, b that of the other. */
const turns = new WeakMap();
/**
 * One turn of the i-th cusp that a tile runs into, from its own arm, half of the turn, and that of the tile beside it, its mirror image, which is the other half the other way round. front, back: the sheets of the two (tile-sheet.js; one and the
 * same but for a print with a tone of its own for the back of a pair of pants). -> { strips: [{ to, ink }], lines: [{ at, look, ink, twice }] }, in turns of the cusp and in the order round it; null where nothing runs up it.
 * twice: the two tiles beside a line both have it, and lay it one over the other.
 */
export function turnOf(front, back, i) {
  const a = front.cusps[i], b = back.cusps[i], had = turns.get(a);
  if (had && had.b === b) return had.turn;
  const strips = [], lines = [], told = (turn) => { turns.set(a, { b, turn }); return turn; };
  const all = [...a.strips.map(({ from, ink }) => ({ from, ink: front.inks[ink] })), ...b.strips.map(({ to, flip }) => ({ from: 1 - to, ink: back.inks[flip] }))].sort((p, q) => p.from - q.from);
  if (!all.length) return told(null);
  all.forEach(({ ink }, k) => {
    const to = k + 1 < all.length ? all[k + 1].from : 1, last = strips[strips.length - 1];
    if (last && last.ink.hex === ink.hex) last.to = to; else strips.push({ to, ink });
  });
  for (const line of [...a.lines.map(({ at, look, ink }) => ({ at, look: front.looks[look], ink: front.inks[ink] })), ...b.lines.map(({ at, look, flip }) => ({ at: 1 - at, look: back.looks[look], ink: back.inks[flip] }))]) {
    const same = lines.find(({ at }) => Math.abs(line.at - at - Math.round(line.at - at)) < 1e-4);
    if (same) same.twice = true; else lines.push(line);
  }
  return told({ strips, lines });
}

const strips = new Float32Array(4 * CUSP_STRIPS), seams = new Float32Array(4 * CUSP_STRIPS), laws = new Float32Array(3 * CUSP_STRIPS);
/** Tells the program of a turn. Its strips are mixed as light, and the lines laid over them in whatever the picture keeps, as those of the sheets are. */
function tellTurn(ctx, frame, turn) {
  const { gl, cuspFillP: { u } } = ctx, { sharpLinear, edgeRgb, ribbon, zWmax } = frame, light = ({ hex }) => parseHexRgb(hex).map(lightIn), few = turn.strips.length <= CUSP_STRIPS;
  // (a cut of the Pants' own could run up a cusp in more strips than the program has places for: then it is their mean from the first)
  if (few) turn.strips.forEach(({ to, ink }, k) => strips.set([...light(ink), to], 4 * k));
  else strips.set([...turn.strips.reduce((sum, { to, ink }, k) => { const wide = to - (k ? turn.strips[k - 1].to : 0); return light(ink).map((v, c) => sum[c] + wide * v); }, [0, 0, 0]), 1]);
  const lines = frame.noLines ? [] : turn.lines.slice(0, CUSP_STRIPS);
  lines.forEach(({ at, look, ink, twice }, k) => {
    const rgb = parseHexRgb(ink.hex);
    seams.set([...toColor3(ink.kind === 'edge' ? rimRgb(rgb, edgeRgb) : rgb, sharpLinear), at], 4 * k);
    laws.set([2 * (look.rib || ribbon), ctx.ribbonWmax(look, zWmax), twice ? 1 : 0], 3 * k);
  });
  gl.uniform1i(u.uStrips, few ? turn.strips.length : 1); gl.uniform1i(u.uSeams, lines.length); gl.uniform1f(u.uShown, sharpLinear ? 0 : 1);
  gl.uniform4fv(u.uStrip, strips); gl.uniform4fv(u.uSeam, seams); gl.uniform3fv(u.uSeamLaw, laws);
}

/**
 * The discs of the cusps that the tiles in hand run into, over the tiles. each(visit): calls visit(sheet, T) for every copy of the frame's list, T where it stands; backOf(sheet): the sheet of the tile beside it. How many were laid.
 * (All of the tiles round a cusp tell of it, and one will do: the turns of it are alike)
 */
export function drawTileDiscs(ctx, frame, each, backOf) {
  const { G, W, H, collar, model, isDisc, isKlein, useCull } = frame, { gl } = ctx, deep = G.deep ? deepWindow(G.deep, W, H) : null, mid = deep ? deep.c : [0, 0, 1], told = new Set(), groups = new Map();
  // (in a round picture most of the tiles stand by cusps that are too small, and those are told by one number)
  const highest = !deep && useCull && (isDisc || isKlein) ? (TILES_LONG * G.Rpx) / LEAST_PX : Infinity;
  const visit = (sheet, T) => {
    for (let i = 0; i < sheet.cusps.length; i++) {
      const { X, along } = sheet.cusps[i], z = T[6] * X[0] + T[7] * X[1] + T[8] * X[2];
      if (z > highest) continue;
      const x = T[0] * X[0] + T[1] * X[1] + T[2] * X[2], y = T[3] * X[0] + T[4] * X[1] + T[5] * X[2];
      if (!showsDisc(frame, deep, x / TILES_LONG, y / TILES_LONG, z / TILES_LONG, LEAST_PX)) continue;
      const key = Math.round((2e5 * x) / z) * 1e6 + Math.round((2e5 * y) / z);
      if (told.has(key)) continue;
      told.add(key);
      // (a mirror image has its strips the other way round. And the turns are counted from the one that the picture's middle lies in, for the card has seven digits)
      const A = apply(T, along), way = !collar.byPar && det(T) < 0 ? -1 : 1, turns = Math.round((way * (A[0] * mid[0] + A[1] * mid[1] - A[2] * mid[2])) / (z * mid[2] - x * mid[0] - y * mid[1]));
      const got = groups.get(sheet.cusps[i]) || { turn: turnOf(sheet, backOf(sheet), i), discs: [] };
      groups.set(sheet.cusps[i], got);
      got.discs.push({ x, y, z, A: [way * A[0] + turns * x, way * A[1] + turns * y, way * A[2] + turns * z], square: deep && seen.slice() });
    }
  };
  each(visit);
  let laid = 0;
  for (const { turn, discs } of groups.values()) {
    if (!turn) continue;
    ctx.ensureCuspCap(discs.length);
    discs.forEach(({ x, y, z, A, square }, n) => { if (square) square.forEach((v, k) => { seen[k] = v; }); putDisc(ctx.cuspBuf, n, G, x / TILES_LONG, y / TILES_LONG, z / TILES_LONG, [0, 0, 0], A, TILES_LONG); });
    layDiscs(ctx, frame, discs.length);
    tellTurn(ctx, frame, turn);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, discs.length);
    laid += discs.length;
  }
  return laid;
}

/** The colour, [r, g, b], in which the strips of a turn end: their mean as light, and a sixth of it their lines (CUSP_FILL_FS, stripsAt). */
function endOf({ strips, lines }, edgeRgb) {
  const mean = [0, 1, 2].map((c) => lightOut(strips.reduce((sum, { to, ink }, k) => sum + (to - (k ? strips[k - 1].to : 0)) * lightIn(parseHexRgb(ink.hex)[c]), 0)));
  if (!lines.length) return mean;
  const [{ ink }] = lines, rgb = parseHexRgb(ink.hex), line = ink.kind === 'edge' ? rimRgb(rgb, edgeRgb) : rgb;
  return mean.map((v, c) => v + (line[c] - v) / 6);
}
/** Calls visit(X, rgb, many) once for every cusp that a tile of the print `collar` runs into, X its null vector in the picture, many: how many strips, or lines between them, lie side by side in half a turn of it. copies: of each kind of tile where it stands, [{ T }] (disc.js, copiesByTile). */
export function eachCuspEnd(collar, copies, edgeRgb, visit) {
  const back = collar.byPar | 0, sheets = Array.from(collar, (e) => (e && e.cusps && e.cusps.length ? sheetOf(e) : null)), told = new Set();
  sheets.forEach((sheet, k) => sheet && sheet.cusps.forEach(({ X }, i) => {
    const turn = turnOf(sheet, (back && sheets[(k + back) % (2 * back)]) || sheet, i), rgb = turn && endOf(turn, edgeRgb), many = turn && Math.max(2, turn.strips.length, turn.lines.length) / 2;
    for (const { T } of (turn && copies[k]) || []) {
      const at = apply(T, X), key = `${Math.round((2e5 * at[0]) / at[2])} ${Math.round((2e5 * at[1]) / at[2])}`;
      if (!told.has(key)) { told.add(key); visit(at, rgb, many); }
    }
  }));
}
