// peirce-table.js — Peirce's map of the sphere onto the plane of the square, read from a table (sphere-chart.js has the map).

import { s2ToPeirce, sheetOf, sheetNear, PEIRCE_TILE, PEIRCE_K } from './sphere-chart.js';
import { PEIRCE_ID } from './chart-ids.js';

// Peirce's map of the sphere, from a table. The map itself (sphere-chart.js, s2ToPeirce) is an elliptic integral
// worked out anew for every point, a fortieth of a millisecond each: an outline of three hundred points is eight
// milliseconds, and while the sphere is turned every outline is carried again at every frame. A point of the upper
// eighth of the sphere is a place w in a quarter of the unit disc, and the map is smooth in w away from the two
// branch points on that quarter's rim. So its values are kept on a grid of w, each cell's corners worked out when a
// point first falls in it, and a point is carried by the four corners of its cell. Next to a branch point, and next
// to the equator (where the cell's corners would lie beyond it), the map itself is used.
const PT_N = 112, PT = new Float32Array(2 * (PT_N + 1) * (PT_N + 1)).fill(NaN), ptq = [0, 0, 0], ptz = [0, 0];
function peirceCorner(i, j) {
  const k = 2 * (j * (PT_N + 1) + i);
  if (PT[k] !== PT[k]) {
    const wr = i / PT_N, wi = j / PT_N, m = 1 + wr * wr + wi * wi;
    ptq[0] = (2 * wr) / m; ptq[1] = (2 * wi) / m; ptq[2] = (2 - m) / m;
    s2ToPeirce(ptq, ptz);
    PT[k] = ptz[0]; PT[k + 1] = ptz[1];
  }
  return k;
}
/** s2ToPeirce(p, out), from the table where the table is good. */
export function peirceOf(p, out) {
  const x = p[0], y = p[1], z = p[2], a = x < 0 ? -x : x, b = y < 0 ? -y : y, c = z < 0 ? -z : z;
  const inv = 1 / (1 + c), wr = a * inv, wi = b * inv, fi = wr * PT_N, fj = wi * PT_N, i = Math.floor(fi), j = Math.floor(fj);
  // (the cell's far corner must lie inside the equator, and the point away from the branch points w = 1 and w = i)
  const far = ((i + 1) * (i + 1) + (j + 1) * (j + 1)) / (PT_N * PT_N);
  if (!(far < 0.985) || i < 0 || j < 0 || (1 - wr) * (1 - wr) + wi * wi < 0.004 || wr * wr + (1 - wi) * (1 - wi) < 0.004) return s2ToPeirce(p, out);
  const k00 = peirceCorner(i, j), k10 = peirceCorner(i + 1, j), k01 = peirceCorner(i, j + 1), k11 = peirceCorner(i + 1, j + 1), tx = fi - i, ty = fj - j;
  let u = (1 - tx) * (1 - ty) * PT[k00] + tx * (1 - ty) * PT[k10] + (1 - tx) * ty * PT[k01] + tx * ty * PT[k11];
  let v = (1 - tx) * (1 - ty) * PT[k00 + 1] + tx * (1 - ty) * PT[k10 + 1] + (1 - tx) * ty * PT[k01 + 1] + tx * ty * PT[k11 + 1];
  // (the lower half of the sphere is the upper one turned over, as in s2ToPeirce)
  if (z < 0) { const t = u; u = PEIRCE_K - v; v = PEIRCE_K - t; }
  out[0] = x < 0 ? -u : u; out[1] = y < 0 ? -v : v;
  return out;
}
/** The same for the nearest of the point's places in the square's own plane, which has one in every tile, to the place (pu, pv) there. */
export function peirceNear(p, pu, pv, out) {
  peirceOf(p, out);
  const u0 = out[0], v0 = out[1], m0 = Math.round(pu / PEIRCE_TILE), n0 = Math.round(pv / PEIRCE_TILE);
  let bd = Infinity;
  for (let dm = -1; dm <= 1; dm++) for (let dn = -1; dn <= 1; dn++) {
    const mm = m0 + dm, nn = n0 + dn, even = ((mm + nn) & 1) === 0;
    const u = even ? mm * PEIRCE_TILE + u0 : mm * PEIRCE_TILE - u0, v = even ? nn * PEIRCE_TILE + v0 : nn * PEIRCE_TILE - v0;
    const d = (u - pu) * (u - pu) + (v - pv) * (v - pv);
    if (d < bd) { bd = d; out[0] = u; out[1] = v; }
  }
}

/**
 * A sheet that covers the plane with the sphere (Peirce's square, Lee's triangle, Mercator's strip: sphere-chart.js,
 * sheetOf), as the Clocks and the Draw print ask for it, by the chart's number:
 *   of(p, out)            where a point of the sphere is on it
 *   near(p, pu, pv, out)  the nearest of the point's places to another place
 *   toKnot(x, y, z)       how near a point is to a knot, where the sheet has a full turn of the sphere in half a turn,
 *                         or at an end of Mercator's strip nowhere (a chord); knot(x, y, z): that knot
 *   end                   the knots are ends, with no place
 *   cuts                  how fine a scroll is cut by a knot (clocks-rows.js): a step across its band is at most the `across`-th part of its distance from the knot, one along it past a knot the `along`-th; the first step from the knot itself
 *                         is `least` long at most (a chord); and a side of the scroll stands at most `off` from its curve, in the sheet's units (a tenth of a px as the square opens on his laptop, a fifth on the strip)
 *   periodAt(u, v)        the whole period of the sheet that is nearest to a place
 *   scaleAt, span         the sheet's own (sphere-chart.js)
 *   far                   a stretch longer than this on the sheet is no part of a figure, and is not drawn (one that runs off
 *                         by an end of Mercator's strip). A scroll's own pieces are up to 0.92 long there, on ×, and
 *                         0.51 on Lee's triangle: at 0.5 the scrolls by the ends of the strip came without their middles
 */
const HANDS = new Map(), FAR = 0.3 * PEIRCE_TILE;
const BY_FOLD = Object.freeze({ across: 2.5, along: 1.5, least: 2e-4, off: 5e-4 }), BY_END = Object.freeze({ across: 8, along: 2.5, least: 5e-3, off: 1e-3 });
export function sheetHand(chartId) {
  let h = HANDS.get(chartId);
  if (h) return h;
  const T = sheetOf(chartId), K = T.knots;
  if (chartId === PEIRCE_ID) {
    h = {
      of: peirceOf, near: peirceNear, cuts: BY_FOLD, end: false, scaleAt: T.scaleAt, span: T.span, periodAt: (u, v) => T.at(...T.near(u, v)), far: FAR,
      toKnot: (x, y) => Math.sqrt(Math.min((1 - Math.abs(x)) * 2, (1 - Math.abs(y)) * 2)),
      knot: (x, y) => { const bx = Math.abs(x) > Math.abs(y); return [bx ? Math.sign(x) : 0, bx ? 0 : Math.sign(y), 0]; },
    };
  } else {
    const nearest = (x, y, z) => { let best = K[0], most = -2; for (const k of K) { const d = x * k[0] + y * k[1] + z * k[2]; if (d > most) { most = d; best = k; } } return [best, most]; };
    const from = [0, 0], of = T.quick || T.fromBall;
    // (round an end of the strip a piece goes by in a wide bend, where by a knot it has half a turn: cut finer there)
    h = {
      of, cuts: T.half ? BY_FOLD : BY_END, end: !T.half, scaleAt: T.scaleAt, span: T.span, periodAt: (u, v) => T.at(...T.near(u, v)), far: FAR,
      near: (p, pu, pv, out) => { from[0] = pu; from[1] = pv; const Z = sheetNear(chartId, from, p, true); out[0] = Z[0]; out[1] = Z[1]; },
      toKnot: (x, y, z) => Math.sqrt(Math.max(0, 2 * (1 - nearest(x, y, z)[1]))),
      knot: (x, y, z) => nearest(x, y, z)[0],
    };
  }
  HANDS.set(chartId, h);
  return h;
}
