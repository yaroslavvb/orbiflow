// clocks-square.js — a scroll of the Clocks in Peirce's square, which shows the sphere over and over in tiles turned against
// one another: its outline lifted into the square's own plane, where the tiles are slides and half turns, and with it the
// cells round the chart's branch points.

import { sheetHand } from './peirce-table.js';

const chord = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
const q3 = [0, 0, 0], zb = [0, 0];

/**
 * The outline in the square's own plane, point after point along the ladder, each the nearest of its
 * places to the one before (the left ends from rung to rung, each right end from its left one): what is
 * near on the sphere stays near in the plane, whichever tiles the scroll lies over.
 *
 * Except round the chart's four branch points (on the sphere's equator, where the square's plane shows
 * a full turn of the sphere as a half turn): a piece of the band that lies over one, or close by, has no
 * one place in the plane. Those pieces (`near`) are cut into small cells, the smaller the closer to the
 * point, and each cell is put where the chart puts it, by itself. Twelve numbers for a cell: its four corners, from
 * where to where it lies along the ladder, and whether each of its two sides is a side of the band.
 */
export function liftInSquare(C, P, M, src) {
  const n = src.length, hand = sheetHand(C.peirce.chartId), peirceOf = hand.of, peirceNear = hand.near;
  const L = new Float32Array(2 * n), X = new Float32Array(3 * n), rungs = M.rl.length, near = new Uint8Array(rungs), cells = [];
  for (let i = 0; i < n; i++) { C.space(P, src[i], q3); X[3 * i] = q3[0]; X[3 * i + 1] = q3[1]; X[3 * i + 2] = q3[2]; }
  const at = (i) => ((i % n) + n) % n;
  const lift = (i, from) => {
    q3[0] = X[3 * i]; q3[1] = X[3 * i + 1]; q3[2] = X[3 * i + 2];
    if (from < 0) peirceOf(q3, zb); else peirceNear(q3, L[2 * from], L[2 * from + 1], zb);
    L[2 * i] = zb[0]; L[2 * i + 1] = zb[1];
  };
  lift(M.tip, -1);
  for (let k = 1; k < rungs; k++) {
    const li = at(M.tip + k), ri = at(M.tip - k);
    lift(li, at(M.tip + k - 1));
    if (ri !== li) lift(ri, li);
  }
  // how near a place of the sphere is to a branch point: the least of its distances to the four (as chords)
  const toBranch = hand.toKnot;
  const pa = [0, 0, 0], pb = [0, 0, 0], pc = [0, 0, 0], pd = [0, 0, 0], cz = [0, 0, 0, 0, 0, 0, 0, 0];
  // (on a side of the band, the part sg of the way from its point i to the next, `d` on round the outline: on the curve that
  // the rest of the outline is drawn by, clocks-outline.js, smoothRun, and not on the chord, which by an end of Mercator's
  // strip was 60 px long and its corners were seen. w: how much of it goes into o)
  const onSide = (i, d, sg, w, o) => {
    const h = 3 * at(i - d), j = 3 * at(i + d), g = 3 * at(i + 2 * d), r = 1 - sg, a = 3 * i;
    const b0 = w * r * r * r, b1 = 3 * w * r * r * sg, b2 = 3 * w * r * sg * sg, b3 = w * sg * sg * sg;
    for (let c = 0; c < 3; c++) { const p = X[a + c], q = X[j + c]; o[c] += b0 * p + b1 * (p + (q - X[h + c]) / 6) + b2 * (q - (X[g + c] - p) / 6) + b3 * q; }
  };
  // (the point of the piece from the rung k to the next at the part sg along it and tt across it, into o)
  const inPiece = (k, sg, tt, o) => {
    o[0] = o[1] = o[2] = 0;
    if (tt < 1) onSide(at(M.tip + k), 1, sg, 1 - tt, o);
    if (tt > 0) onSide(at(M.tip - k), -1, sg, tt, o);
    const l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]) || 1;
    o[0] /= l; o[1] /= l; o[2] /= l;
  };
  const cut = (k, s0, s1, t0, t1, depth, edge) => {
    inPiece(k, s0, t0, pa); inPiece(k, s1, t0, pb); inPiece(k, s1, t1, pc); inPiece(k, s0, t1, pd);
    const mx = pa[0] + pb[0] + pc[0] + pd[0], my = pa[1] + pb[1] + pc[1] + pd[1], mz = pa[2] + pb[2] + pc[2] + pd[2], ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
    const size = Math.max(chord(pa, pc), chord(pb, pd)), gap = toBranch(mx / ml, my / ml, mz / ml);
    if (depth < 22 && gap < hand.fine * size) {
      // (in two, across its longer way: the pieces of a band are long across it and short along it)
      const along = chord(pa, pb) + chord(pd, pc), across = chord(pa, pd) + chord(pb, pc);
      if (along > across) { const sm = 0.5 * (s0 + s1); cut(k, s0, sm, t0, t1, depth + 1, edge); cut(k, sm, s1, t0, t1, depth + 1, edge); } else { const tm = 0.5 * (t0 + t1); cut(k, s0, s1, t0, tm, depth + 1, edge); cut(k, s0, s1, tm, t1, depth + 1, edge); }
      return;
    }
    if (gap < hand.fine * size) {
      // (an end of Mercator's strip has no place on the sheet: nothing is laid there)
      if (hand.end) return;
      // (the last cell, on the branch point itself: a small square about the point's own place in the
      // plane, as far out as the cell's corners stand from it. The band covers all round such a point.)
      hand.knotAt(hand.knot(mx / ml, my / ml, mz / ml), zb);
      const zu = zb[0], zv = zb[1];
      let far2 = 0;
      for (const q of [pa, pb, pc, pd]) { peirceNear(q, zu, zv, zb); far2 = Math.max(far2, Math.abs(zb[0] - zu), Math.abs(zb[1] - zv)); }
      cells.push(zu - far2, zv - far2, zu + far2, zv - far2, zu + far2, zv + far2, zu - far2, zv + far2, k + s0, k + s1, 0, 0);
      return;
    }
    // (the cell's four corners in the plane: the first where the chart's own square has it, the others near it)
    inPiece(k, s0, t0, pa); peirceOf(pa, zb); cz[0] = zb[0]; cz[1] = zb[1];
    inPiece(k, s1, t0, pb); peirceNear(pb, cz[0], cz[1], zb); cz[2] = zb[0]; cz[3] = zb[1];
    inPiece(k, s1, t1, pc); peirceNear(pc, cz[2], cz[3], zb); cz[4] = zb[0]; cz[5] = zb[1];
    inPiece(k, s0, t1, pd); peirceNear(pd, cz[0], cz[1], zb); cz[6] = zb[0]; cz[7] = zb[1];
    cells.push(cz[0], cz[1], cz[2], cz[3], cz[4], cz[5], cz[6], cz[7], k + s0, k + s1, edge && t0 === 0 ? 1 : 0, edge && t1 === 1 ? 1 : 0);
  };
  for (let k = 0; k + 1 < rungs; k++) {
    const ia = at(M.tip + k), ib = at(M.tip + k + 1), ic = at(M.tip - k - 1), id = at(M.tip - k);
    const mx = X[3 * ia] + X[3 * ib] + X[3 * ic] + X[3 * id], my = X[3 * ia + 1] + X[3 * ib + 1] + X[3 * ic + 1] + X[3 * id + 1], mz = X[3 * ia + 2] + X[3 * ib + 2] + X[3 * ic + 2] + X[3 * id + 2], ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
    const size = Math.max(
      Math.sqrt((X[3 * ia] - X[3 * ic]) ** 2 + (X[3 * ia + 1] - X[3 * ic + 1]) ** 2 + (X[3 * ia + 2] - X[3 * ic + 2]) ** 2),
      Math.sqrt((X[3 * ib] - X[3 * id]) ** 2 + (X[3 * ib + 1] - X[3 * id + 1]) ** 2 + (X[3 * ib + 2] - X[3 * id + 2]) ** 2)
    );
    if (toBranch(mx / ml, my / ml, mz / ml) < 1.7 * size) near[k] = 1;
  }
  // (the pieces next to those are drawn both ways, as stretches of the band and in cells, so that the two
  // meet with no gap; their sides are the band's)
  for (let k = 0; k + 1 < rungs; k++) if (!near[k] && ((k > 0 && near[k - 1] === 1) || (k + 2 < rungs && near[k + 1] === 1))) near[k] = 2;
  for (let k = 0; k + 1 < rungs; k++) if (near[k]) cut(k, 0, 1, 0, 1, 0, near[k] === 1);
  return { L, near, cells: Float32Array.from(cells) };
}
