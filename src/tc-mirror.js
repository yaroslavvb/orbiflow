// tc-mirror.js — how far a mirror of the surface goes: from the one corner on it to the next, or all round where it has none. By this the generator that is a mirror is lit ("Time + Color": tc-over.js).
//
// The piece of the surface round its own point (tc-group.js, dirichletCell) has a mirror for a side, and until Wed 30 Dec 2026 that side was lit, with its copies. On a kaleidoscope it runs from corner to corner. Where a cone point, a handle or
// another mirror stands beside it, a mirror is two sides of the piece or more: on 4∗2, 3∗3 and 2∗22 a half to three quarters of it was yellow, and the line stopped in the middle of nowhere. So it is followed from that side on, over the
// piece's other sides. At an end of a side the copies that meet there are gone through, one after another, until a mirror comes (as Poincaré goes round a corner): the same line, and the mirror goes on, or another one, and there is a corner.
//
//   mirrorStretch(kind, p0, walls, M) -> { wall, ways }, or null where M is no mirror that the piece has a side for
//     wall   the stretch from corner to corner (tc-over.js, tcGenShapes, says how it is told), or null: the whole line, for no corner is on it
//     ways   for each side of the piece that lies on it the motion that brings the stretch there. So the copies of the stretch that a copy of the piece has a side on are the images of these: whoever looks for all that is in a picture goes by them
// Pure: no canvas.

import { I3, apply3, cellPoint, describeIso, dirichletCell, dot3, fixOf, flipsIso, gapOf, invIso, moveOf, mul3, unit3 } from './tc-group.js';
import { footOn } from './hyp.js';
import { headingAt } from './tc-copies.js';
import { tcLocate } from './tc-kernel.js';

/** A side of the piece shorter than this is none (on the plane in the surface's own scale); and an end of a side is at infinity from this height on (the hyperbolic plane), or by the edge of the square that a piece of the plane is cut out of. */
const LEAST = 1e-4, RIM = 3e4, EDGE = 999.9;
/** So many copies are gone through at the most, on the way over all corners. */
const MOST = 800;

/** The sides of the piece in their order round it: { k: the number of its wall, ends: its two ends as points of the model, null where it goes on without end }. */
function sidesOf(kind, p0, walls, scale) {
  const cell = dirichletCell(kind, p0, walls, true), out = [];
  if (!cell) return out;
  const n = cell.poly.length;
  /** A corner of the piece's outline, or null: it is none, for there the outline is the chart's own. */
  const at = cell.poly.map((P) => {
    if (kind === 'H') { const h = 1 - P[0] * P[0] - P[1] * P[1]; return h > 1 / (RIM * RIM) ? cellPoint(kind, p0, cell, P) : null; }
    return Math.max(Math.abs(P[0]), Math.abs(P[1])) < EDGE ? cellPoint(kind, p0, cell, P) : null;
  });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, k = cell.own[i], a = at[i], b = at[j];
    if (k < 0 || (a && b && gapOf(kind, a, b) < LEAST * scale) || (kind === 'H' && !a && !b && isOutside(cell.poly[i], cell.poly[j]))) continue;
    out.push({ k, ends: [a, b] });
  }
  return out;
}
/** Does the line from P to Q pass by the disc? (Two walls that do not meet leave a corner beyond the rim, and a third one may cut that off) */
function isOutside(P, Q) {
  const x = Q[0] - P[0], y = Q[1] - P[1], t = Math.max(0, Math.min(1, -(P[0] * x + P[1] * y) / (x * x + y * y || 1)));
  return (P[0] + t * x) ** 2 + (P[1] + t * y) ** 2 > 1 - 1e-9;
}

/** The point of the mirror's line that is nearest to p0: it lies on the stretch that the generator is named by (gen-names.js), for the piece's own point stands over that one. */
function footOf(kind, axis, p0) {
  if (kind === 'H') return footOn(p0, axis);
  if (kind === 'S') { const d = dot3(p0, axis); return unit3(p0.map((x, i) => x - d * axis[i])); }
  const { at, dir } = axis, t = (p0[0] - at[0]) * dir[0] + (p0[1] - at[1]) * dir[1];
  return [at[0] + t * dir[0], at[1] + t * dir[1], 1];
}

/** The stretch between the corners `from` and `to`, of which there may be one or none, with x on it. (Half round a ball the two corners lie opposite one another, and say no more which way it goes) */
function stretchOf(kind, from, to, x) {
  if (from && to && !(kind === 'S' && dot3(from, to) < -1 + 1e-9)) return { type: 'seg', a: from, b: to };
  const a = from ?? to;
  if (!a) return null;
  if (kind === 'S') return { type: 'semi', a, m: headingAt('S', a, x), b: a.map((v) => -v) };
  return { type: 'ray', a, d: headingAt(kind, a, kind === 'E' ? [x[0] - a[0], x[1] - a[1]] : x) };
}

/** `walls`: the motions over the sides of the piece round p0 (on the hyperbolic plane those that are told to their last digits: tc-kernel.js, ownWalls). `scale`: how long a step of a flat surface is. */
export function mirrorStretch(kind, p0, walls, M, scale = 1) {
  const what = describeIso(kind, M);
  if (what.type !== 'mirror' || !walls.length) return null;
  const fix = fixOf(kind), least = Math.min(...walls.map((W) => moveOf(kind, W, p0))), isNear = (x, y) => gapOf(kind, fix(x), fix(y)) < 0.25 * least;
  const images = walls.map((W) => fix(apply3(W, p0))), isMirror = walls.map((W) => describeIso(kind, W).type === 'mirror'), flips = walls.map((W) => flipsIso(kind, W));
  const mates = walls.map((W, i) => { const back = apply3(invIso(kind, W), p0); return images.findIndex((x, j) => flips[j] === flips[i] && isNear(x, back)); });
  const sides = sidesOf(kind, p0, walls, scale), n = sides.length, sideOf = new Map(sides.map(({ k }, i) => [k, i]));

  // (the side of the piece that the mirror is, in the copy `g` that the foot of the piece's own point lies in: a mirror may be a side of the next copy there, and one of a smaller set of generators stands anywhere)
  const x = footOf(kind, what.axis, p0), { g } = tcLocate({ kind, N: 1, mul: [0], p0, scale, walls: walls.map((W, i) => ({ g: W, gInv: invIso(kind, W), w: images[i], vi: 0 })) }, x, 4000);
  const there = apply3(invIso(kind, g), apply3(M, apply3(g, p0))), first = sides.findIndex(({ k }) => isMirror[k] && isNear(images[k], there));
  if (first < 0) return null;
  const line = walls[sides[first].k], parts = [I3];
  /**
   * From the side `first` on, over its end (d 1) or over its beginning (-1): the corner that the mirror ends at; null, where it goes on without end; undefined, where it comes back to that side: it has no corner.
   * H: the motion from the piece to the copy that the way is in, `side`: which of its sides the mirror is there, and d, over which end of that it goes on.
   */
  function follow(d) {
    let side = first, H = I3, steps = 0;
    for (;;) {
      const end = sides[side].ends[d > 0 ? 1 : 0];
      if (!end) return null;
      const corner = apply3(H, end);
      // (round the corner: over the side that comes next there into the next copy, until that side is a mirror)
      for (;;) {
        side = (side + d + n) % n;
        const { k } = sides[side], to = isMirror[k] ? undefined : sideOf.get(mates[k]);
        if (to === undefined || ++steps > MOST) break;
        H = mul3(H, walls[k]);
        side = to;
        if (flips[k]) d = -d;
      }
      const { k } = sides[side];
      if (!isMirror[k] || !isNear(apply3(H, images[k]), apply3(line, apply3(H, p0)))) return fix(apply3(g, corner));
      if (side === first) return undefined;
      parts.push(H);
    }
  }
  const to = follow(1), from = to === undefined ? undefined : follow(-1);
  return { wall: stretchOf(kind, from, to, x), ways: parts.map((H) => invIso(kind, mul3(g, H))) };
}
