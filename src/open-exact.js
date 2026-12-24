// open-exact.js — where the copies of an open tile lie, to the last digit: from the pattern itself. Pure: no DOM, no GL.
//
// What glues one side of an open tile to its partner is found from the points of the figure's mesh that lie on the two (open-sheet.js), and is as good as those are: a
// millionth, or thereabouts. But a copy hangs on the tile by a dozen such motions, one after the other, and in the hyperbolic plane an error grows as fast as the plane
// does. On ∗642∗, whose tile runs out to 5.8 from its middle, the copies round a corner did not close any more, and every mirror stood there three and four times over (seen
// on Thu 24 Dec 2026, when that surface could be opened for the first time).
//
// The pattern has the same motions exactly: it is laid of the surface's hexagons (tree.js), from one to the next, and each motion of the group carries every hexagon onto
// another. So a motion is told anew by two of them: one of the tile's, and the one that it is carried to, corner by corner. The hexagons are walked over by their middles
// (geo.nb's Mc): their own frames may stand far off, and a pillow with a dozen cone points lost all but four digits on the way through those.
//
//   exactOf(model, home)   -> function* (into, ring, rest), in steps (in-steps.js)  -> (g, p) => that motion of the group, in the tile's own frame; null where there is none so near, and g itself
//        where the pattern is not known so far out. null for all of it where the pattern is laid in another way
//        home: from the figure's places to the pattern's (skin-sheet.js); into: from the tile's own frame to the figure's places; ring: places round the tile's border; g: the motion as it was
//        found; p: a place of the tile that it leaves near the middle (else the one of the ring that serves best is looked for)

import { I3, apply, det, inv, mul, tidy, toOrigin, unitPt } from './hyp.js';
import { PLANES, onto } from './three-planes.js';
import { geoMaxHexR, tilesAroundPoint } from './tile-walk.js';
import { TileSet } from './tile-set.js';

/** A motion that carries a hexagon no farther than this from where g does is the one that g is meant to be: its middle, and its corners. */
const MEANT = 0.01;
/** The hexagons are known so far about the tile's middle, and there are no more of them than this. */
const REACH = 6.4, MOST = 6000;
/** So many of the hexagons about a place are asked, one after the other. */
const TRIED = 3;

/** The hexagons whose middles lie within that height, each as the frame about its middle, from the first of them on. */
function* walkOf(geo, first, high, rest) {
  const seen = new TileSet(1024), out = [first];
  seen.addXYZ(first.y, first.par, first.F[2], first.F[5], first.F[8]);
  for (let q = 0; q < out.length && out.length < MOST; q++) {
    const { y, par, F } = out[q];
    for (const r of geo.nb[y][par]) {
      const b = r.Mc, z = F[6] * b[2] + F[7] * b[5] + F[8] * b[8];
      if (z > high || !seen.addXYZ(r.y, r.par, F[0] * b[2] + F[1] * b[5] + F[2] * b[8], F[3] * b[2] + F[4] * b[5] + F[5] * b[8], z)) continue;
      out.push({ y: r.y, par: r.par, F: tidy(mul(F, b)) });
    }
    if (!(q & 31)) yield* rest();
  }
  return out;
}

export function exactOf(model, home) {
  const { geo, st } = model;
  if (!geo || !home || !st?.view || st.elementary) return null;
  const plane = PLANES[1], { dist } = plane, O = [0, 0, 1], middle = ({ F }) => [F[2], F[5], F[8]];
  return function* (into, ring, rest) {
    const out = mul(mul(st.view, home), into), at = unitPt(apply(out, O)), about = tilesAroundPoint(geo, at, 0.05 + geoMaxHexR(geo));
    if (!about) return (g) => g;
    yield* rest();
    // (in the frame about the tile's middle, where `out` is but a turn)
    const back = inv(tidy(mul(toOrigin(at), out))), near = about.reduce((m, t) => (t.TMc[8] < m.TMc[8] ? t : m)), walked = yield* walkOf(geo, { y: near.y, par: near.par, F: mul(back, near.TMc) }, Math.cosh(REACH), rest);
    // (by how high the middle of each stands, which says how far out it is. So far out all of them are known)
    const known = walked.length < MOST ? Math.cosh(REACH) : 0, tiles = walked.map((t) => ({ ...t, c: middle(t) })).sort((a, b) => a.c[2] - b.c[2]), N = tiles.length;
    yield* rest();
    /** The hexagon whose middle stands at that place, or null. */
    function hexOn(p) {
      let lo = 0, hi = N, best = Infinity, on = null;
      const low = p[2] * (1 - 2 * MEANT);
      while (lo < hi) { const m = (lo + hi) >> 1; if (tiles[m].c[2] < low) lo = m + 1; else hi = m; }
      for (const high = p[2] * (1 + 2 * MEANT); lo < N && tiles[lo].c[2] <= high; lo++) { const { c } = tiles[lo], h = p[2] * c[2] - p[0] * c[0] - p[1] * c[1]; if (h < best) { best = h; on = tiles[lo]; } }
      return on && dist(p, on.c) < MEANT * 2 ? on : null;
    }
    const own = new Map();
    /** The hexagons about one of the tile's places, the nearest first. */
    function hexesAt(p) {
      let l = own.get(p);
      if (l) return l;
      own.set(p, (l = []));
      for (const t of tiles) {
        const h = p[2] * t.c[2] - p[0] * t.c[0] - p[1] * t.c[1];
        if (l.length === TRIED && h >= l[TRIED - 1].h) continue;
        let i = l.length === TRIED ? TRIED - 1 : l.length;
        while (i && l[i - 1].h > h) { l[i] = l[i - 1]; i--; }
        l[i] = { h, t };
      }
      return l;
    }
    /** From the hexagon a's own frame to that of t, as g carries the one onto the other: told by their corners. (The hexagon of a crown is its own mirror image, and may be carried onto itself) */
    function between(a, t, g) {
      const Q = mul(inv(t.F), mul(g, a.F)), from = geo.hc[a.y].verts, to = geo.hc[t.y].verts;
      if (a.y === t.y && Q.every((v, i) => Math.abs(v - I3[i]) < MEANT)) return I3;
      if (from.length !== to.length) return null;
      const on = from.map((v) => { const q = unitPt(apply(Q, v)); return to.findIndex((u) => dist(q, u) < 3 * MEANT); });
      if (on.includes(-1) || new Set(on).size < on.length) return null;
      const k = from.reduce((m, v, i) => (dist(from[0], v) > dist(from[0], from[m]) ? i : m), 0);
      return onto(plane, unitPt(to[on[0]]), unitPt(to[on[k]]), unitPt(from[0]), unitPt(from[k]), det(Q));
    }
    return (g, p = null) => {
      if (!p) { let least = Infinity; for (const q of [O, ...ring]) { const d = Math.max(q[2], unitPt(apply(g, q))[2]); if (d < least) { least = d; p = q; } } }
      let told = false;
      for (const { t: a } of hexesAt(p)) {
        const there = unitPt(apply(g, a.c)), t = hexOn(there), S = t && between(a, t, g);
        if (S) return mul(S === I3 ? t.F : mul(t.F, S), inv(a.F));
        if (there[2] < known) told = true;
      }
      return told ? null : g;
    };
  };
}
