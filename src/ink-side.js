// ink-side.js — the side of a closed figure that its ink is on, in a print that has it at a few places of a copy only: the Swirls, the Scrolls, and Draw. Pure: no DOM, no WebGL.
//
// A body is cut open in front, and its tile lies as what stands behind does (skin-hand.js). So the middle of the tile, where the one scroll of a copy stands and where a first drawing does, is at the back of most closed figures, and
// under some. Of 163 figures 34 opened in the Swirls with less than a thirtieth of what one saw of them in ink, and oo, ooo and 222222 with none; in Draw it was every other one. That is a bare figure, and looks like a print that is
// broken (QUEUE.md, item 64; Wed 30 Dec 2026). So where next to none of the ink is in sight of the eye that a figure opens to, that eye stands round there: as little farther round as it takes to look at the ink from NEAR of straight
// on, and as high as before, so that the figure stands upright as ever. (page-draw3.js asks it once of a surface in a print, and gl3.js, homeAt, goes.)
//
//   eyeTo(shape, ink, home, now)   the eye { az, el } that sees the ink of the closed figure `shape`, in the place of the one at `home`: that of `now`, if there is one and it does; null where the one at `home` does, or none would.   ink: { set, toPiece, discs: [{ c, r }],
//                             inside }, as the views of these prints tell it (clocks-view.js and draw-view.js, ink): in the piece, about where it lies, and is there ink at a place of the pattern (without that: all over the discs)
//   inkSeen(shape, ink, eye)  how much of what one sees of the figure is ink, 0 to 1

import { axesOf, viewOf } from './turn.js';
import { standing } from './gl3-printed.js';
import { liftOf, onSheet } from './skin-print.js';
import { clockDist } from './clocks.js';
import { tcLocate } from './tc-kernel.js';
import { apply } from './hyp.js';

/** The figure is looked at so many px large: as one glances at it. */
const PX = 40;
/** The ink is in sight where it is so much of what one sees; and another eye is worth going to where that has so many times as much of it. */
const SEEN = 0.03, BETTER = 2;
/** So far off its own way the ink is looked at then. */
const NEAR = (40 * Math.PI) / 180;
/** Which way it looks is told by its middle part, so much of each disc's reach: the arms of a large scroll go round the figure. Of the figure's triangles so many are asked, spread evenly over their list. */
const CORE = 0.6, ASKED = 1200;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The figure's corners as they stand in the stage's world, and is there ink at the place of its plane that has the shares u, v and w of the triangle t's corners? (by: so much of each disc is asked for) */
function looksOf(shape, { set, toPiece, discs, inside = null }) {
  const { pos, tri, uv, places } = shape.mesh.at(1), { r, u, e } = standing(shape), K = shape.kappa ?? 0, at = new Float64Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) at[i + k] = r[k] * pos[i] + u[k] * pos[i + 1] + e[k] * pos[i + 2];
  const placeOf = (i) => (places ? [places[3 * i], places[3 * i + 1], places[3 * i + 2]] : liftOf(K, uv[2 * i], uv[2 * i + 1]));
  const isInk = (t, u, v, w, by = 0) => {
    const [a, b, c] = [placeOf(tri[t]), placeOf(tri[t + 1]), placeOf(tri[t + 2])], q = onSheet(K, apply(toPiece, apply(shape.home, a.map((x, k) => u * x + v * b[k] + w * c[k]))));
    if (inside && !by) return inside(q);
    const there = apply(tcLocate(set.tc, q).f, q);
    return discs.some(({ c, r }) => clockDist(set.kind, there, c) < (by || 1) * r);
  };
  return { at, tri, isInk };
}

function seenBy({ at, tri, isInk }, { r, u, e }) {
  const n = at.length / 3, X = new Float64Array(3 * n); let left = Infinity, low = Infinity, right = -Infinity, high = -Infinity;
  for (let i = 0; i < n; i++) {
    const p = [at[3 * i], at[3 * i + 1], at[3 * i + 2]], x = (X[3 * i] = dot(p, r)), y = (X[3 * i + 1] = dot(p, u)); X[3 * i + 2] = dot(p, e);
    left = Math.min(left, x); right = Math.max(right, x); low = Math.min(low, y); high = Math.max(high, y);
  }
  const s = PX / Math.max(right - left, high - low), near = new Float64Array(PX * PX).fill(-Infinity), of = new Int32Array(PX * PX).fill(-1), part = new Float64Array(2 * PX * PX);
  for (let i = 0; i < n; i++) { X[3 * i] = (X[3 * i] - left) * s; X[3 * i + 1] = (X[3 * i + 1] - low) * s; }
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2], ax = X[a], ay = X[a + 1], bx = X[b], by = X[b + 1], cx = X[c], cy = X[c + 1], all = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const x0 = Math.ceil(Math.min(ax, bx, cx) - 0.5), x1 = Math.min(PX - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y1 = Math.min(PX - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (x0 > x1 || !(Math.abs(all) > 1e-9)) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); y <= y1; y++) for (let x = Math.max(0, x0); x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / all, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / all, w = 1 - u - v, o = y * PX + x;
      if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
      const z = u * X[a + 2] + v * X[b + 2] + w * X[c + 2];
      if (z > near[o]) { near[o] = z; of[o] = t; part[2 * o] = u; part[2 * o + 1] = v; }
    }
  }
  let all = 0, ink = 0;
  for (let o = 0; o < of.length; o++) if (of[o] >= 0) { all++; if (isInk(of[o], part[2 * o], part[2 * o + 1], 1 - part[2 * o] - part[2 * o + 1])) ink++; }
  return all ? ink / all : 0;
}
export const inkSeen = (shape, ink, { az, el }) => seenBy(looksOf(shape, ink), axesOf(viewOf(az, el)));

/** Straight out of the figure where the ink's middle part is, on the average; null where that goes all round, or there is none. */
function wayOut({ at, tri, isInk }) {
  const step = 3 * Math.max(1, Math.floor(tri.length / 3 / ASKED)), sum = [0, 0, 0];
  for (let t = 0; t < tri.length; t += step) {
    if (!isInk(t, 1 / 3, 1 / 3, 1 / 3, CORE)) continue;
    const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]], p = [0, 1, 2].map((k) => at[3 * b + k] - at[3 * a + k]), q = [0, 1, 2].map((k) => at[3 * c + k] - at[3 * a + k]);
    for (let k = 0; k < 3; k++) sum[k] += p[(k + 1) % 3] * q[(k + 2) % 3] - p[(k + 2) % 3] * q[(k + 1) % 3];
  }
  const long = Math.hypot(...sum);
  return long > 0 ? sum.map((v) => v / long) : null;
}
/** The eye that has gone round from `home`, as high as it stands, until it is NEAR of the way `to`. */
function roundTo(to, { az, el }) {
  const aside = Math.atan2(-to[0], to[1]) - az, turn = Math.atan2(Math.sin(aside), Math.cos(aside));
  return { az: az + Math.sign(turn) * Math.max(0, Math.abs(turn) - NEAR), el };
}

export function eyeTo(shape, ink, home, now = null) {
  const looks = looksOf(shape, ink), seen = ({ az, el }) => seenBy(looks, axesOf(viewOf(az, el))), has = seen(home);
  if (has >= SEEN) return null;
  if (now && seen(now) >= SEEN) return now;
  // (which side of the sheet is out nobody asks: from within there is little to see, and an open sheet has two)
  const way = wayOut(looks), [one, other] = way ? [way, way.map((v) => -v)].map((to) => { const eye = roundTo(to, home); return { eye, has: seen(eye) }; }) : [];
  const best = one && (other.has > one.has ? other : one);
  return best && best.has > Math.max(SEEN, BETTER * has) ? best.eye : null;
}
