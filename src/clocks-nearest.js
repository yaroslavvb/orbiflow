// clocks-nearest.js — the scroll of the Clocks nearest to a place of the picture: what the page says of the copy under the
// pointer (clocks-view.js, nearestAt).

import { apply3 } from './tc-group.js';
import { mulInto } from './hyp.js';
import { tcLocate } from './tc-kernel.js';
import { clockInk } from './ink-palette.js';
import { clockCopies, clockColour, clockColours, CLOCK_DOT } from './clocks.js';
import { LEAST_PX } from './clocks-walk.js';
import { capAt } from './chart-carrier.js';
import { polyDist } from './clocks-outline.js';

const o4 = [0, 0, 0, 0], q3 = [0, 0, 0], pm = new Float64Array(9), ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Of the copies `list`, the one whose scroll is nearest to the place (lx, ly), css pixels, into `best`: { vi, dist, x, y (where
 * its middle is) }. `look`: the scrolls `set`, the pane `disc`, its chart's carrier `C`, the picture's matrix `T`, its longer side `side`, and `t`, the scrolls' own time (null: they stand still).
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
/**
 * The same on a ball, whichever map shows it: held to the ball, where the place is p. It is seen from straight over p, on a stereographic map of its own whose middle that is: so a scroll that the page's map hides in part, tears, or has inside
 * out, for it lies over the map's far point, is as near as it is on the ball. (Until Wed 30 Dec 2026 they were asked for on the page's map, and one over the far point was the nearest wherever the hand was. So another scroll than the one under
 * it was told at one place in eight of the stereographic map of 222, and at one in twenty of its equal-area disc: with colours, the pencil took that one's.)
 */
function considerOnBall({ set, C, T }, list, p, best) {
  const src = set.bodies[3], vn = src.length, pts = new Float32Array(2 * vn), by = Math.hypot(p[0], p[1]) > 0.1 ? [0, 0, 1] : [1, 0, 0], u = cross(by, p), l = Math.hypot(...u), v = cross(p, u);
  C.put(ONE, p, o4);
  const k = o4[2], from = (x) => x[0] * p[0] + x[1] * p[1] + x[2] * p[2];   // (how many px a length has at p)
  for (const c of list) {
    C.space(T, c.p, q3);
    const far = Math.acos(Math.max(-1, Math.min(1, from(q3))));
    if (k * (far - set.r) > best.dist) continue;
    const P = mulInto(pm, T, c.M);
    for (let i = 0; i < vn; i++) {
      C.space(P, src[i], q3);
      const s = 2 / (1 + from(q3)) / l;
      pts[2 * i] = s * (q3[0] * u[0] + q3[1] * u[1] + q3[2] * u[2]); pts[2 * i + 1] = s * (q3[0] * v[0] + q3[1] * v[1] + q3[2] * v[2]);
    }
    // (one whose middle is farther off than it reaches does not hold p, though its outline may go round that from the other side)
    const d = k * polyDist(0, 0, pts, vn, far < set.r);
    if (d < best.dist) { C.put(T, c.p, o4); keep(best, c, d, o4[0], o4[1]); }
  }
}
const keep = (best, c, dist, x, y) => { best.vi = c.vi; best.dist = dist; best.x = x; best.y = y; };
/** What the page is told of it: { vi, colour, rgb, dist, x, y }, or null where there is none. (The colour is the one that it fills with now, which the pencil takes: where time moves the colours it is another with each round.) */
function told({ set, t }, { vi, dist, x, y }) {
  if (vi < 0) return null;
  const [colour] = t == null ? [clockColour(set, vi)] : clockColours(set, vi, t);
  return { vi, colour, rgb: clockInk(set.n, colour), dist, x, y };
}

/** The place of the model under (lx, ly), or, beside a ball, whose geometry is G, the one at its edge there. */
function placeUnder(disc, G, lx, ly) {
  const pt = disc.toPoint(lx, ly);
  if (pt) return pt.p;
  const dx = lx - G.cx, dy = ly - G.cy, r = Math.max(1, (G.Rpx || 100) - 1) / (Math.hypot(dx, dy) || 1);
  return disc.toPoint(G.cx + r * dx, G.cy + r * dy)?.p;
}
/** The nearest of the copies that the picture shows. */
export function nearestScroll(look, copies, lx, ly) {
  const { set, disc } = look, best = { vi: -1, dist: Infinity, x: lx, y: ly }, p = set.kind === 'S' ? placeUnder(disc, disc.sphereGeom(), lx, ly) : null;
  if (p) considerOnBall(look, copies, p, best); else consider(look, copies, lx, ly, best);
  return told(look, best);
}
/** The nearest on Riemann's sphere and the projective disc, whose pictures the view keeps no list of copies for: those round the place are walked to. */
export function nearestOnBall(look, disc, toPieceM, lx, ly) {
  const { set } = look, best = { vi: -1, dist: Infinity, x: lx, y: ly }, p = placeUnder(disc, disc.euclidGeom(), lx, ly);
  if (p) {
    const x0 = apply3(toPieceM, p), loc = tcLocate(set.tc, x0);
    const rad = 3.2 * ((set.span || 0) + set.r);
    const near = clockCopies(set, (_M, p) => (Math.hypot(p[0] - x0[0], p[1] - x0[1]) <= rad ? 1 : 0), { M: loc.g, vi: loc.vi }, 48);
    consider(look, near, lx, ly, best);
    if (best.vi < 0) { best.vi = loc.vi; best.dist = 0; }
  }
  return told(look, best);
}
