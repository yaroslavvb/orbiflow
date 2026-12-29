// clocks-nearest.js — the scroll of the Clocks nearest to a place of the picture: what the page says of the copy under the
// pointer (clocks-view.js, nearestAt).

import { apply3 } from './tc-group.js';
import { mulInto } from './hyp.js';
import { tcLocate } from './tc-kernel.js';
import { clockInk } from './ink-palette.js';
import { clockCopies, clockColour, clockColours, CLOCK_DOT } from './clocks.js';
import { LEAST_PX } from './clocks-walk.js';
import { capAt } from './chart-carrier.js';
import { sheetCopies } from './sphere-chart.js';
import { sheetHand } from './peirce-table.js';
import { polyDist } from './clocks-outline.js';

const o4 = [0, 0, 0, 0], q3 = [0, 0, 0], zb = [0, 0], pm = new Float64Array(9);

/**
 * Of the copies `list`, the one whose scroll is nearest to the place (lx, ly), css pixels, into `best`: { vi, dist, x, y (where
 * its middle is) }. `look`: the scrolls `set`, the chart's carrier `C`, the picture's matrix `T`, its longer side `side`, and `t`, the scrolls' own time (null: they stand still).
 */
function consider({ set, C, T, side }, list, lx, ly, best) {
  const src = set.bodies[3], vn = src.length, pts = new Float32Array(2 * vn), vis = new Uint8Array(vn);
  const behind = capAt(set.kind, C.limb, set.r);
  for (let ci = 0; ci < list.length; ci++) {
    const c = list[ci], st0 = C.put(T, c.p, o4);
    if (!st0) continue;
    if (C.limb && o4[3] < behind && o4[3] < -0.25) continue;
    const sx = o4[0], sy = o4[1], px = set.r * o4[2];
    if (!(px >= LEAST_PX * 0.5)) continue;
    const dc = Math.hypot(lx - sx, ly - sy);
    const bound = Math.max(2, C.both ? 1.4 * C.reach(T, c.p, set.r) : 2.8 * px);
    if (px <= 0.25 * side && dc - bound > best.dist) continue;
    if (px < CLOCK_DOT && st0 === 1) {
      const d = Math.max(0, dc - 0.5 * px);
      if (d < best.dist) keep(best, c, d, sx, sy);
      continue;
    }
    const P = mulInto(pm, T, c.M);
    let visCount = 0;
    for (let i = 0; i < vn; i++) {
      const st = C.put(P, src[i], o4);
      const okPt = st === 1;
      vis[i] = okPt ? 1 : 0;
      if (okPt) visCount++;
      pts[2 * i] = o4[0]; pts[2 * i + 1] = o4[1];
    }
    let d = Infinity;
    if (visCount === vn) {
      d = polyDist(lx, ly, pts, vn);
    } else if (visCount > 0) {
      for (let i = 0, j = vn - 1; i < vn; j = i++) {
        if (vis[i] && vis[j]) {
          const ax = pts[2 * j], ay = pts[2 * j + 1], bx = pts[2 * i], by = pts[2 * i + 1];
          const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
          let t = l2 > 1e-12 ? ((lx - ax) * dx + (ly - ay) * dy) / l2 : 0;
          if (t < 0) t = 0; else if (t > 1) t = 1;
          const s = Math.hypot(ax + t * dx - lx, ay + t * dy - ly);
          if (s < d) d = s;
        } else if (vis[i]) {
          const s = Math.hypot(pts[2 * i] - lx, pts[2 * i + 1] - ly);
          if (s < d) d = s;
        }
      }
    } else if (st0 === 1) {
      d = Math.max(0, dc - 0.5 * px);
    }
    if (d < best.dist) keep(best, c, d, sx, sy);
  }
}
/** The same in Peirce's square, where a scroll stands in every tile. */
function considerOnSquare({ set, C, T, side }, list, lx, ly, best) {
  const src = set.bodies[3], vn = src.length, pts = new Float32Array(2 * vn);
  const Prc = C.peirce, hand = sheetHand(Prc.chartId), peirceOf = hand.of, peirceNear = hand.near, tiles = sheetCopies(Prc, hand.span);
  for (let ci = 0; ci < list.length; ci++) {
    const c = list[ci];
    peirceOf((C.space(T, c.p, q3), q3), zb);
    const u0 = zb[0], v0 = zb[1];
    for (let ti = 0; ti < tiles.length; ti++) {
      const tl = tiles[ti];
      const uc = tl.u + tl.s * u0;
      const vc = tl.v + tl.s * v0;
      const sx = Prc.cx + Prc.S * (uc + Prc.ox), sy = Prc.cy - Prc.S * (vc + Prc.oy);
      const dc = Math.hypot(lx - sx, ly - sy);
      const bound = Math.max(4, 3.5 * set.r * Prc.S);
      if (bound <= 0.25 * side && dc - bound > best.dist) continue;
      const P = mulInto(pm, T, c.M);
      let pu = uc, pv = vc;
      for (let i = 0; i < vn; i++) {
        C.space(P, src[i], q3);
        peirceNear(q3, pu, pv, zb);
        pu = zb[0]; pv = zb[1];
        pts[2 * i] = Prc.cx + Prc.S * (pu + Prc.ox);
        pts[2 * i + 1] = Prc.cy - Prc.S * (pv + Prc.oy);
      }
      const d = polyDist(lx, ly, pts, vn);
      if (d < best.dist) keep(best, c, d, sx, sy);
    }
  }
}
const keep = (best, c, dist, x, y) => { best.vi = c.vi; best.dist = dist; best.x = x; best.y = y; };
/** What the page is told of it: { vi, colour, rgb, dist, x, y }, or null where there is none. (The colour is the one that it fills with now, which the pencil takes: where time moves the colours it is another with each round.) */
function told({ set, t }, { vi, dist, x, y }) {
  if (vi < 0) return null;
  const [colour] = t == null ? [clockColour(set, vi)] : clockColours(set, vi, t);
  return { vi, colour, rgb: clockInk(set.n, colour), dist, x, y };
}

/** The nearest of the copies that the picture shows. */
export function nearestScroll(look, copies, lx, ly) {
  const best = { vi: -1, dist: Infinity, x: lx, y: ly };
  (look.C.peirce ? considerOnSquare : consider)(look, copies, lx, ly, best);
  return told(look, best);
}
/** The nearest on Riemann's sphere and the projective disc, whose pictures the view keeps no list of copies for: those round the place are walked to. */
export function nearestOnBall(look, disc, toPieceM, lx, ly) {
  const { set } = look, best = { vi: -1, dist: Infinity, x: lx, y: ly };
  let pt = disc.toPoint(lx, ly);
  if (!pt) {
    const G = disc.euclidGeom(), dx = lx - G.cx, dy = ly - G.cy, len = Math.hypot(dx, dy) || 1;
    const r = Math.max(1, (G.Rpx || 100) - 1);
    pt = disc.toPoint(G.cx + (r * dx) / len, G.cy + (r * dy) / len);
  }
  if (pt && pt.p) {
    const x0 = apply3(toPieceM, pt.p), loc = tcLocate(set.tc, x0);
    const rad = 3.2 * ((set.span || 0) + set.r);
    const near = clockCopies(set, (_M, p) => (Math.hypot(p[0] - x0[0], p[1] - x0[1]) <= rad ? 1 : 0), { M: loc.g, vi: loc.vi }, 48);
    consider(look, near, lx, ly, best);
    if (best.vi < 0) { best.vi = loc.vi; best.dist = 0; }
  }
  return told(look, best);
}
