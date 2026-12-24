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
//   exactOf(model, home)   -> function* (into, ring, rest), in steps (in-steps.js)  -> (g, p) => that motion of the group, in the tile's own frame; null where there is none so near. null for all of
//        it where the pattern is laid in another way
//        home: from the figure's places to the pattern's (skin-sheet.js); into: from the tile's own frame to the figure's places; ring: places round the tile's border; g: the motion as it was
//        found; p: a place of the tile that it leaves near the middle (else the one of the ring that serves best is looked for)

import { I3, apply, det, inv, mul, tidy, toOrigin, unitPt } from './hyp.js';
import { Heap } from './carve.js';
import { PLANES, onto } from './three-planes.js';
import { geoMaxHexR, tilesAroundPoint } from './tile-walk.js';

/** A motion that carries a place, and two so far beside it, no farther than this from where g does is the one that g is meant to be. */
const MEANT = 0.05, BESIDE = 0.25;
/** And so many times nearer than any other. */
const CLEAR = 4, SAME = 3e-3, APART = 0.1;
/** The hexagons are known so far about the tile's middle, and there are no more of them than this. Farther out (a Length near its end beside a short one) one is gone to by itself, in so many steps at most. */
const REACH = 6.4, MOST = 6000, STEPS = 400;
/** So many of the hexagons about a place are asked. */
const TRIED = 6;

/** The hexagons whose middles lie within that height, each as the frame about its middle, from the first of them on. */
function* walkOf(geo, first, high, rest) {
  // (one that is come to again by another way round is no farther than this from where it was told: a hundredth. By the millionth of tile-set.js one at the rim was taken for another, and
  // from it the whole pattern was told once more, a hundredth beside itself)
  const Q = 64, cells = new Map(), key = (y, par, i, j) => `${y},${par},${i},${j}`;
  const seen = (y, par, p) => {
    const w = 1 / (1 + p[2]), i = Math.floor(p[0] * w * Q * 8), j = Math.floor(p[1] * w * Q * 8);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of cells.get(key(y, par, i + a, j + b)) || []) { const h = p[2] * q[2] - p[0] * q[0] - p[1] * q[1]; if (h < 1 + 2e-4) return true; }
    const k = key(y, par, i, j); if (cells.has(k)) cells.get(k).push(p); else cells.set(k, [p]);
    return false;
  };
  const out = [first];
  seen(first.y, first.par, [first.F[2], first.F[5], first.F[8]]);
  for (let q = 0; q < out.length && out.length < MOST; q++) {
    const { y, par, F } = out[q];
    for (const r of geo.nb[y][par]) {
      const b = r.Mc, z = F[6] * b[2] + F[7] * b[5] + F[8] * b[8];
      if (z > high || seen(r.y, r.par, [F[0] * b[2] + F[1] * b[5] + F[2] * b[8], F[3] * b[2] + F[4] * b[5] + F[5] * b[8], z])) continue;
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
    const own = new Map(), off = (p, c) => p[2] * c[2] - p[0] * c[0] - p[1] * c[1], line = (l, most, h, t) => {
      if (l.length === most && h >= l[most - 1].h) return;
      let i = l.length === most ? most - 1 : l.length;
      while (i && l[i - 1].h > h) { l[i] = l[i - 1]; i--; }
      l[i] = { h, t };
    };
    /** The hexagons about a place, the nearest first. */
    function hexesAt(p) {
      let l = own.get(p);
      if (l) return l;
      own.set(p, (l = []));
      if (p[2] < known) { for (const t of tiles) line(l, TRIED, off(p, t.c), t); return l; }
      // (beyond those that are known: gone to from the one that is nearest, and always on from the nearest that has not been gone on from)
      const todo = new Heap(), seen = [];
      const add = (t) => { const c = middle(t); if (seen.some((s) => s.y === t.y && s.par === t.par && off(c, s.c) < 1 + 2e-4)) return; const s = { ...t, c }; seen.push(s); todo.push({ lb: off(p, c), s }); };
      add(tiles.reduce((m, t) => (off(p, t.c) < off(p, m.c) ? t : m)));
      let least = Infinity, since = 0;
      for (let n = 0, next; n < STEPS && since < 40 && (next = todo.pop()); n++) {
        if (next.lb < least - 1e-9) { least = next.lb; since = 0; } else since++;
        for (const r of geo.nb[next.s.y][next.s.par]) add({ y: r.y, par: r.par, F: tidy(mul(next.s.F, r.Mc)) });
      }
      for (const t of seen) line(l, TRIED, off(p, t.c), t);
      return l;
    }
    const fits = new Map();
    /** The ways in which a hexagon of the pants y lies on itself, corner on corner: as it is, and for a crown's, which is its own mirror image, turned over. */
    function waysOn(y) {
      let l = fits.get(y);
      if (l) return l;
      const v = geo.hc[y].verts.map((u) => unitPt(u)), n = v.length;
      fits.set(y, (l = [I3]));
      for (let k = 0; k < 2 * n; k++) {
        const to = (i) => v[(((k < n ? i : -i) + k) % n + n) % n];
        if (!k || v.some((u, i) => [1, 2].some((d) => Math.abs(dist(u, v[(i + d) % n]) - dist(to(i), to(i + d))) > 1e-8))) continue;
        const far = v.reduce((m, u, i) => (dist(v[0], u) > dist(v[0], v[m]) ? i : m), 0);
        l.push(onto(plane, to(0), to(far), v[0], v[far], k < n ? 1 : -1));
      }
      return l;
    }
    return (g, p = null) => {
      if (!p) { let least = Infinity; for (const q of [O, ...ring]) { const d = Math.max(q[2], unitPt(apply(g, q))[2]); if (d < least) { least = d; p = q; } } }
      // (the place itself and two beside it: where the two lie on one another the motion was found, and there it is good. A hexagon's middle may be three and a half away, and by then it was told 0.1 beside it)
      const out = inv(toOrigin(p)), by = [p, unitPt(apply(out, [Math.sinh(BESIDE), 0, Math.cosh(BESIDE)])), unitPt(apply(out, [0, Math.sinh(BESIDE), Math.cosh(BESIDE)]))], to = by.map((q) => unitPt(apply(g, q))), hand = det(g);
      let least = MEANT, next = MEANT, told = null;
      for (const { t: a } of hexesAt(p)) {
        const from = inv(a.F);
        for (const { t } of hexesAt(to[0])) if (t.y === a.y) for (const S of waysOn(a.y)) {
          const E = mul(S === I3 ? t.F : mul(t.F, S), from);
          if (det(E) * hand < 0) continue;
          let far = 0;
          for (let i = 0; i < 3 && far < next; i++) far = Math.max(far, dist(apply(E, by[i]), to[i]));
          // (the same one, told by another hexagon: where a Length is near its end the pattern itself holds to a few parts in ten thousand. Two steps of a cusp that are as near to one another there part at the tile's middle)
          if (far >= next || (told && by.every((q) => dist(apply(E, q), apply(told, q)) < SAME) && dist(apply(E, O), apply(told, O)) < APART)) continue;
          if (far < least) { next = least; least = far; told = E; } else next = far;
        }
      }
      // (deep in a cusp the pattern goes on by steps that are smaller than that, and whatever lies there is near to one of them)
      return least * CLEAR < next ? told : null;
    };
  };
}
