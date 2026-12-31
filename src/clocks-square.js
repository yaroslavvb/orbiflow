// clocks-square.js — a scroll of the Clocks in Peirce's square, which shows the sphere over and over in tiles turned against
// one another: its outline lifted into the square's own plane, where the tiles are slides and half turns, and with it the
// cells round the chart's branch points.

import { sheetHand } from './peirce-table.js';

/**
 * A scroll that lies over an end of Mercator's strip is cut finely as near to it as its outline comes, and no nearer than CAP_GAP, which is six units up. Beyond that it is there from side to side: a few large cells, up to CAP_TOP, which are full once its front has passed the end. At
 * its own size the picture ends below that wherever the strip is slid, but for the last px of an upright phone without its keys. (Until Wed 30 Dec 2026 the cells went on out to 10, 8,000 to 14,000 of them in one scroll, and a ball's scrolls took 40 to 85 ms to be laid. With its axis
 * upright, as a ball stood there, none lay over an end as the strip opened; of one that leans one lies over each.)
 */
const CAP_GAP = 2 * Math.exp(-6), CAP_TOP = 11, CAP_CELL = 0.5;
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
  // (a side of the band, from its point i to the next, `d` on round the outline: the four places of the curve that the rest of
  // the outline is drawn by, clocks-outline.js, smoothRun. The chord was 60 px long by an end of Mercator's strip and its corners were seen)
  const sideFrom = (i, d, to) => {
    const h = 3 * at(i - d), j = 3 * at(i + d), g = 3 * at(i + 2 * d), a = 3 * i;
    for (let c = 0; c < 3; c++) { const p = X[a + c], q = X[j + c]; to[c] = p; to[3 + c] = p + (q - X[h + c]) / 6; to[6 + c] = q - (X[g + c] - p) / 6; to[9 + c] = q; }
  };
  const left = new Float64Array(12), right = new Float64Array(12), sidesOf = (k) => { sideFrom(at(M.tip + k), 1, left); sideFrom(at(M.tip - k), -1, right); };    // (those of the piece in hand)
  /** The part sg of the way along such a side; w: how much of it goes into o. */
  const onSide = (side, sg, w, o) => {
    const r = 1 - sg, b0 = w * r * r * r, b1 = 3 * w * r * r * sg, b2 = 3 * w * r * sg * sg, b3 = w * sg * sg * sg;
    for (let c = 0; c < 3; c++) o[c] += b0 * side[c] + b1 * side[3 + c] + b2 * side[6 + c] + b3 * side[9 + c];
  };
  // (the point of that piece at the part sg along it and tt across it, into o)
  const inPiece = (sg, tt, o) => {
    o[0] = o[1] = o[2] = 0;
    if (tt < 1) onSide(left, sg, 1 - tt, o);
    if (tt > 0) onSide(right, sg, tt, o);
    const l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]) || 1;
    o[0] /= l; o[1] /= l; o[2] /= l;
  };
  /** How near the scroll's outline comes to that end of the strip (1: the upper one, -1): the sides by eight steps of each piece of their curve, and the foot, which is straight. */
  const rimGap = (end) => {
    let least = 2, ax = 0, ay = 0, az = 0;
    const go = (q) => { ax = q[0]; ay = q[1] - end; az = q[2]; }, on = (q) => {
      const bx = q[0] - ax, by = q[1] - end - ay, bz = q[2] - az, t = Math.min(1, Math.max(0, -(ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz || 1)));
      least = Math.min(least, Math.hypot(ax + t * bx, ay + t * by, az + t * bz)); go(q);
    };
    for (let t = 0; t < 2; t++) for (let k = 0; k + 1 < rungs; k++) {
      sidesOf(k);
      if (!k) { inPiece(0, t, pa); go(pa); }
      for (let i = 1; i <= 8; i++) { inPiece(i / 8, t, pa); on(pa); }
    }
    inPiece(1, 0, pa); on(pa);
    return least;
  };
  // (by each end how far from it the large cells begin: inside of the outline. And where along the ladder the end is, by the cells that are left out there: -1, there are none)
  let caps = null;
  const cut = (k, s0, s1, t0, t1, depth, edge) => {
    inPiece(s0, t0, pa); inPiece(s1, t0, pb); inPiece(s1, t1, pc); inPiece(s0, t1, pd);
    const mx = pa[0] + pb[0] + pc[0] + pd[0], my = pa[1] + pb[1] + pc[1] + pd[1], mz = pa[2] + pb[2] + pc[2] + pd[2], ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
    const size = Math.max(chord(pa, pc), chord(pb, pd)), gap = toBranch(mx / ml, my / ml, mz / ml), cap = caps && caps[my > 0 ? 0 : 1];
    if (cap && gap + 0.5 * size < cap.gap) { if (gap < cap.near) { cap.near = gap; cap.at = k + 0.5 * (s0 + s1); } return; }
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
    peirceOf(pa, zb); cz[0] = zb[0]; cz[1] = zb[1];
    peirceNear(pb, cz[0], cz[1], zb); cz[2] = zb[0]; cz[3] = zb[1];
    peirceNear(pc, cz[2], cz[3], zb); cz[4] = zb[0]; cz[5] = zb[1];
    peirceNear(pd, cz[0], cz[1], zb); cz[6] = zb[0]; cz[7] = zb[1];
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
  if (hand.end && near.includes(1)) caps = [1, -1].map((end) => ({ end, gap: Math.min(CAP_GAP, 0.9 * rimGap(end)), near: 9, at: -1 }));
  for (let k = 0; k + 1 < rungs; k++) if (near[k]) { sidesOf(k); cut(k, 0, 1, 0, 1, 0, near[k] === 1); }
  // (the large cells go round the way that the others of the scroll do: in one path two that lie over each other the opposite ways are no ink)
  let way = 0;
  for (let q = 0; !way && q < cells.length; q += 12) way = Math.sign((cells[q + 4] - cells[q]) * (cells[q + 7] - cells[q + 3]) - (cells[q + 5] - cells[q + 1]) * (cells[q + 6] - cells[q + 2]));
  for (const { end, gap, at: on } of caps ?? []) if (on >= 0) {
    const k = Math.floor(on), from = Math.log(2 / gap), up = (CAP_TOP - from) / Math.ceil((CAP_TOP - from) / CAP_CELL), wide = (2 * Math.PI) / Math.ceil((2 * Math.PI) / CAP_CELL), s0 = Math.max(k, on - 1e-3), s1 = Math.min(k + 1, on + 1e-3);
    for (let v = from; v < CAP_TOP - 1e-6; v += up) for (let u = -Math.PI; u < Math.PI - 1e-6; u += wide) { const [a, b] = way === end ? [u, u + wide] : [u + wide, u]; cells.push(a, end * v, b, end * v, b, end * (v + up), a, end * (v + up), s0, s1, 0, 0); }
  }
  return { L, near, cells: Float32Array.from(cells) };
}
