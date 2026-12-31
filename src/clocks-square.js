// clocks-square.js — a scroll of the Clocks in Peirce's square, which shows the sphere over and over in tiles turned against
// one another: its outline lifted into the square's own plane, where the tiles are slides and half turns, and with it the
// cells round the chart's branch points (clocks-rows.js).

import { sheetHand } from './peirce-table.js';
import { rowsOnSheet } from './clocks-rows.js';

const q3 = [0, 0, 0], zb = [0, 0];

/**
 * The outline in the square's own plane, point after point along the ladder, each the nearest of its
 * places to the one before (the left ends from rung to rung, each right end from its left one): what is
 * near on the sphere stays near in the plane, whichever tiles the scroll lies over.
 *
 * Except round the chart's four branch points (on the sphere's equator, where the square's plane shows
 * a full turn of the sphere as a half turn): a piece of the band that lies over one, or close by, has no
 * one place in the plane. Those pieces (`near`) are cut into `cells`, the smaller the closer to the
 * point, and each cell is put where the chart puts it (their twelve numbers: clocks-rows.js).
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
  for (let k = 0; k + 1 < rungs; k++) {
    const ia = at(M.tip + k), ib = at(M.tip + k + 1), ic = at(M.tip - k - 1), id = at(M.tip - k);
    const mx = X[3 * ia] + X[3 * ib] + X[3 * ic] + X[3 * id], my = X[3 * ia + 1] + X[3 * ib + 1] + X[3 * ic + 1] + X[3 * id + 1], mz = X[3 * ia + 2] + X[3 * ib + 2] + X[3 * ic + 2] + X[3 * id + 2], ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
    const size = Math.max(
      Math.sqrt((X[3 * ia] - X[3 * ic]) ** 2 + (X[3 * ia + 1] - X[3 * ic + 1]) ** 2 + (X[3 * ia + 2] - X[3 * ic + 2]) ** 2),
      Math.sqrt((X[3 * ib] - X[3 * id]) ** 2 + (X[3 * ib + 1] - X[3 * id + 1]) ** 2 + (X[3 * ib + 2] - X[3 * id + 2]) ** 2)
    );
    // (a piece by a tip of the scroll, where the band has no width, is as wide as its one rung, and that is twice as long as either way across it)
    if (hand.toKnot(mx / ml, my / ml, mz / ml) < 1.7 * (k && k + 2 < rungs ? size : 2 * size)) near[k] = 1;
  }
  const cut = near.includes(1) && rowsOnSheet(M, X, L, hand);
  for (let k = 0; k + 1 < rungs; k++) if (near[k]) { const from = k; while (near[k + 1]) k++; cut(from, k + 1, cells); }
  return { L, near, cells: Float32Array.from(cells) };
}
