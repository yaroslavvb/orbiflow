// carve.js — "Cut": carve the two chosen features off along the geodesic that isolates them.
//
// After Chaim Goodman-Strauss (25 Nov 2026): between two features there is a shortest arc; the features and the arc
// are one tree; the geodesic that parts that tree from everything else is the cut, and it is a feature in its own
// right from then on. Here a feature is a cone point or a cut already made, and the arc is looked for inside the
// PIECE that has both as ends (what the visible cuts leave of the surface around them).
//
//   canCut(st, x, y)   -> { ok, piece, why }        x, y: { f } (a cone point) or { c } (a visible cut)
//   findArc(st, x, y)  -> { d, a, b, line, K, len, way, ... }   the shortest arc and the cut it gives, in the picture
//   cut(st, x, y, { other })  -> { st, id, fresh }  a NEW state with the cut made visible; the pattern is not moved
//   join(st, c)        -> st                        the cut c is hidden again (it stays a coordinate)
//
// Two ways, and more. Between two ends that lie across from each other on a surface that is alike in front and behind there are two shortest arcs, and two cuts: one over either side of the shape. One of them is taken (sidesOf), or with `other` 1 the
// other one. On a shape that a hand has slid one of the two is longer, and may be longer than some that wind about an end: `other` counts them all by their lengths, 0 the shortest (wayOf), and whoever has the shape says which is meant
// (body-figure.js, wayInSight). way: 1 where it is the first of two that are as long, -1 where it is the other, -2 where it is longer than the shortest, 0 where there is one alone. Each new cut has it too, beside the Twist and the Length that it is made
// with, `tw0` and `len0`: what a slider then turns the print about it by is tw - tw0, and an address may have to say so (body-chain.js, windsItself; model.js, wentWord).
//
// How a cut is made. The piece is tiled by the hexagons of its hidden pants; the shortest arc is found by walking
// those tiles outward from one copy of x until no nearer copy of y can be left. If the cut is one of the hidden
// cuts, it is only shown. If not, the hidden cuts it crosses are given up, and the part of the piece they held
// together is cut afresh, as a chain grown from the new cut: next to the cut the nearest end still free is carved
// off, and so on (the nearest copy of an end, seen from a cut, always lies beyond it and not back over what is
// already carved, so no test for crossings is needed). Every twist that touches the new pants is then read off the
// picture: the coordinates change, the pattern does not.
//
// A CUSP (a cone point of order infinity, pants.js) is infinitely far from everything, so the arc to it is measured
// up to its horocycle of length 1: the arc is the line from the other feature to the cusp's ideal point, its end the
// point where that line crosses the horocycle. The pair of pants on the arc and the cut round it come out of the same
// formulas (pants.js: seamLength, thirdFrom), and a cusp as the feature the search sets out from is one turn of that
// horocycle, as a cut is one turn of its line.
//
// Numbers. In the hyperbolic plane a rounding error far from where one looks is magnified on the way back, so every
// walk is done in LOCAL coordinates: the tile it starts from stands in its standard position, and W carries local
// coordinates to the picture's. What comes out of a walk is a handful of plain numbers (lengths, twists) and one
// motion for the view, each a product taken outward.

import { I3, mul, mulAll, apply, inv, tx, mdot, mcross, unitPt, unitLn, neg, dist, footOn, meet, commonPerp, frameAt, frameToward, posOf, headOf, leftOf, reflect, tidy, toOrigin, ROT_PI, ORIGIN, horo, horoDist, horoFoot, horoFootTo, horoNearOn, pointOn } from './hyp.js';
import { hexagon, thirdFrom, seamLength } from './pants.js';
import { geometry, neatTile, pieces, endSpec, evenAt, reroot, cloneState, wrapTw, checkState, keyOf, isWaist, isMirror, isCross, isArc } from './tree.js';
import { locate } from './tile-locate.js';
import { TileSet } from './tile-set.js';
import { rootTile } from './tile-walk.js';

// (an end is told by its key: a cone point, a cut, or ONE side of a handle's waist; both sides of a waist can be ends of one piece)
const same = (a, b) => keyOf(a) === keyOf(b);
const atanhC = (x) => Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, x)));

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(t) { const a = this.a; let i = a.length; a.push(t); while (i > 0) { const p = (i - 1) >> 1; if (a[p].lb <= a[i].lb) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < a.length && a[l].lb < a[m].lb) m = l; if (r < a.length && a[r].lb < a[m].lb) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
}

/**
 * How many tiles a search for the nearest copy of an end walks before it gives up. The scissors take all of it: a
 * hand asked for that cut, and waits. A caller that tries cuts nobody asked for one by one (pants-cuts.js, the Pants
 * layer's ready-made cuts) passes less as `walkMax`: between ends far apart the search took 35 s to say no (oooo,
 * a long cut to the far handle's end, Sat 19 Dec 2026). Where there is an arc it is found within the first 1,434 (in 5,000 searches on nine surfaces, cut and slid at random).
 */
export const WALK_MAX = 12000;
/**
 * And how many it walks for the tile that holds a point it knows. A tile that is there is found among the first few (1269 at most, in 2600 of them); but where the shape
 * is stretched none may hold the point to the last digits, and the walk goes on to its end: 2 to 5 s for all of these. A caller that tries many cuts passes less as `lookMax`.
 */
const LOOK_MAX = 4000;

/** The piece that has both x and y as ends. */
export function canCut(st, x, y) {
  if (st.elementary || st.mirrorDouble) return { ok: false, why: 'nothing is left to cut on this surface' };
  if (!x || !y) return { ok: false, why: 'pick two features' };
  if (same(x, y)) return { ok: false, why: 'pick two different features' };
  for (const e of [x, y]) if (e.c !== undefined && !(st.cuts[e.c] && st.cuts[e.c].vis)) return { ok: false, why: 'that cut is not there' };
  for (const e of [x, y]) if (e.c !== undefined && isWaist(st, e.c) !== (e.s !== undefined)) return { ok: false, why: 'pick one end of the handle' };
  const P = pieces(st);
  const has = (p, e) => p.ends.some((q) => same(q, e));
  const piece = P.list.findIndex((p) => has(p, x) && has(p, y));
  if (piece < 0) return { ok: false, why: 'these two lie in different pieces' };
  if (P.list[piece].ends.length < 4) return { ok: false, why: 'that piece is a pair of pants already: nothing is left to cut in it' };
  return { ok: true, piece, P };
}

// ---- distances to a tile (exact: the walk then visits only the tiles within reach)
const between = (f, u, v) => { const c = -mdot(u, v) * (1 + 1e-9) + 1e-9; return -mdot(u, f) <= c && -mdot(v, f) <= c; };
function ptSeg(p, u, v, n) {
  const s = mdot(p, n), f = unitPt([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]);
  return between(f, u, v) ? Math.abs(Math.asinh(s)) : Math.min(dist(p, u), dist(p, v));
}
function segSeg(u1, v1, n1, u2, v2, n2) {
  const g = Math.abs(mdot(n1, n2));
  if (g < 1 - 1e-12) { const X = meet(n1, n2); if (between(X, u1, v1) && between(X, u2, v2)) return 0; }
  else if (g > 1 + 1e-12) { const perp = commonPerp(n1, n2), f1 = meet(n1, perp), f2 = meet(n2, perp); if (between(f1, u1, v1) && between(f2, u2, v2)) return Math.acosh(g); }
  return Math.min(ptSeg(u1, u2, v2, n2), ptSeg(v1, u2, v2, n2), ptSeg(u2, u1, v1, n1), ptSeg(v2, u1, v1, n1));
}
/** One turn of a cusp's horocycle of length 1 lies within this of its middle (2 asinh of a quarter). */
const HORO_SLACK = 0.5;
/** How far off the walk's centre a point lies, by its height; and from which height on (3 off) it is told anew from closer by. */
const offBy = (z) => Math.acosh(Math.max(1, z)), FAR = Math.cosh(3);
/** So far beyond the border of a piece a point may come out that lies on it: the foot of an arc on a cut 12 long, told from 6 along. */
const EDGE = 1e-6;
/**
 * How far the start (a point or a segment) is from the tile of hexagon H carried by M. (A hexagon with a cusp: from
 * the polygon it is measured by, pants.js.) From one turn of a horocycle: no farther than this, which is all a walk
 * that visits the nearest tile first needs to know.
 * No nearer than the tile's middle lets it be. (15 away a corner has no digit left, and one beside the line of a long cut came out as lying on it: a walk went on along that line for ever)
 */
function gapTo(start, H, M) {
  if (start.kind === 'horo') return Math.max(0, gapTo({ kind: 'pt', p: start.mid }, H, M) - HORO_SLACK);
  const c = H.centre, z = start.kind === 'pt' ? start.p[2] : Math.max(start.u[2], start.v[2]);
  return Math.max(gapOf(start, H, M), offBy(M[6] * c[0] + M[7] * c[1] + M[8] * c[2]) - H.radius - offBy(z));
}
function gapOf(start, H, M) {
  const m = H.verts.length, V = new Array(m), N = new Array(m);
  for (let k = 0; k < m; k++) { V[k] = apply(M, H.verts[k]); N[k] = apply(M, H.sides[k].n); }
  const inside = (p) => { for (let k = 0; k < m; k++) if (mdot(p, N[k]) > 1e-12) return false; return true; };
  let best = Infinity;
  if (start.kind === 'pt') {
    if (!H.flat && inside(start.p)) return 0;
    for (let k = 0; k < m; k++) best = Math.min(best, ptSeg(start.p, V[k], V[(k + 1) % m], N[k]));
    return best;
  }
  if (!H.flat && (inside(start.u) || inside(start.v))) return 0;
  for (let k = 0; k < m; k++) best = Math.min(best, segSeg(start.u, start.v, start.n, V[k], V[(k + 1) % m], N[k]));
  return best;
}

// ---- a start: one copy of an end, as a point, as one full turn of a cuff, or as one full turn of a cusp's horocycle
function segStart(F, len) { return { kind: 'seg', F, Fi: inv(F), n: leftOf(F), len, u: posOf(F), v: pointOn(F, len) }; }
const coordIn = (seg, p) => { const y = apply(seg.Fi, p); return { s: atanhC(y[0] / y[2]), h: Math.asinh(y[1]) }; };
/** One turn of the horocycle of the null vector X, from the frame F on it (heading along it, the cusp on its right): one unit long. */
function horoStart(F, X) { return { kind: 'horo', F, Fi: inv(F), X, len: 1, mid: apply(mul(F, horo(0.5)), ORIGIN) }; }
/** The point a walk from a start is centred on: the cone point itself, or the middle of the turn. */
const middleOf = (start) => (start.kind === 'seg' ? pointOn(start.F, start.len / 2) : start.kind === 'horo' ? start.mid : start.p);
/** A start carried by the motion M. */
const carried = (M, start) => (start.kind === 'seg' ? segStart(mul(M, start.F), start.len) : start.kind === 'horo' ? horoStart(mul(M, start.F), apply(M, start.X)) : { kind: 'pt', p: apply(M, start.p) });
/**
 * Does the place s along a start that is one turn of a closed curve lie on another turn? (Where the turn begins both of its copies are taken, the one at either end: they are one arc. With no more room
 * than the last digits rounding put one a billionth before the turn and the other a billionth behind it, and the cut that was found was the next longer one: 11.91 for 8.59, on ooo with its Twists at a half.)
 */
const offTurn = (start, s) => s < -1e-5 || s > start.len + 1e-5;
/** What an end of a tile is to a search: a point P, a line n, or a cusp's horocycle X. */
const targetOf = (E, M) => (E.kind === 'cone' ? { P: apply(M, E.P) } : E.kind === 'cusp' ? { X: apply(M, E.X) } : { n: apply(M, E.n) });

/**
 * The distance from the start to one copy of an end (a point P, a line n, or a cusp by its horocycle X), with the
 * two feet; null if this copy is not the one to look at (its foot on a start that is one turn of a closed curve lies
 * on another turn).
 */
function reach(start, target, anywhere = false) {
  if (start.kind === 'pt') {
    if (target.P) return { d: dist(start.p, target.P), a: start.p, b: target.P };
    if (target.X) return { d: horoDist(start.p, target.X), a: start.p, b: horoFoot(start.p, target.X) };
    return { d: Math.abs(Math.asinh(mdot(start.p, target.n))), a: start.p, b: footOn(start.p, target.n) };
  }
  if (start.kind === 'horo') {
    // the line from the cusp's ideal point to the target: square to the horocycle, and to the target if that is a line
    let r;
    if (target.P) r = { d: horoDist(target.P, start.X), a: horoFoot(target.P, start.X), b: target.P };
    else if (target.X) r = { d: Math.log(Math.max(1e-300, -mdot(start.X, target.X) / 2)), a: horoFootTo(start.X, target.X), b: horoFootTo(target.X, start.X) };
    else { const q = horoNearOn(target.n, start.X); r = { d: horoDist(q, start.X), a: horoFoot(q, start.X), b: q }; }
    if (!anywhere) { const y = apply(start.Fi, r.a), u = y[0] / (y[1] + y[2]); if (offTurn(start, u)) return null; }
    return r;
  }
  if (target.X) {
    // (a cut and a cusp: the point of the cut's line nearest the horocycle, and from there straight to the cusp)
    const q = horoNearOn(start.n, target.X), s = coordIn(start, q).s;
    if (!anywhere && offTurn(start, s)) return null;
    return { d: horoDist(q, target.X), a: q, b: horoFoot(q, target.X) };
  }
  if (target.P) {
    const q = coordIn(start, target.P);
    if (!anywhere && offTurn(start, q.s)) return null;
    return { d: Math.abs(q.h), a: footOn(target.P, start.n), b: target.P };
  }
  const g = Math.abs(mdot(start.n, target.n));
  if (g <= 1 + 1e-13) return anywhere ? { d: 0, a: start.u, b: start.u } : null;      // the same line, or lines that meet
  const perp = commonPerp(start.n, target.n), a = meet(start.n, perp), b = meet(target.n, perp), s = coordIn(start, a).s;
  if (!anywhere && offTurn(start, s)) return null;
  return { d: Math.acosh(g), a, b };
}

/**
 * Is a tile met for the first time? It is known again by where its middle lies, and is walked to from middle to middle (Mc). In the hexagons' own frames, whose origins lie far off where a hexagon is long
 * and thin, the digits were gone after a few steps: of the first 4,000 tiles kept in one search on Klein's surface 3,836 were there already. And a way that leads by a middle 11 off comes back a
 * hundred-thousandth beside another, while no two copies of a hexagon have their middles so near as LOOSE.
 */
const LOOSE = 1e-4, isNew = (seen, { y, par, Mc }) => seen.add(y, par, [Mc[2], Mc[5], Mc[8]], Math.max(LOOSE, TileSet.slack(Mc[8])));
/** No walk crosses a mirror or a crosscap, nor a cut that is not allowed(c). */
const shut = (via, allowed) => via.mirror !== undefined || via.cross !== undefined || (via.cut !== undefined && !allowed(via.cut));

/** Two arcs are equally long where their lengths part by less than EVEN (an address has five decimals of a Length, and of a Twist), and two places are one where they part by less than ONE. */
const EVEN = 1e-4, ONE = 1e-4;
/** Does the arc of a hit come to its end between the seams of the tile it was found in? (Not asked of its cuffs: a pair of pants with two cone points of order 2 is squeezed onto a segment, and has no more of the arc than its end.) */
function comesIn(geo, { tile, a, b, d }) {
  const p = apply(inv(tile.M), pointOn(frameToward(b, a), Math.min(0.05, d / 2)));
  return geo.hex[tile.y].sides.every((s) => s.seam === undefined || mdot(p, s.n) <= 1e-5);
}
/** Is the start an end of this tile too? Then the arc is a seam of it, and its cut one that the surface has already, hidden. */
const hasStart = (geo, start, { y, M }) => geo.hex[y].end.some((E) => (start.kind === 'pt' ? E.kind === 'cone' && dist(apply(M, E.P), start.p) < 1e-4 : start.kind === 'horo' ? E.kind === 'cusp' && Math.abs(mdot(apply(M, E.X), start.X)) < 1e-6 : E.kind === 'cuff' && Math.abs(Math.abs(mdot(apply(M, E.n), start.n)) - 1) < 1e-8));
/**
 * Which of several arcs is taken that are equally long. About two ends of a surface that is alike on either side there are two loops of one length (3333, about P and R), and until Fri 25 Dec 2026 the last digits chose between them:
 * once the page was loaded again it offered the other loop, and Safari another one than Chrome, and Cut went along that one. Now the cut that is there already, hidden, comes first; then the arc over the hexagons of parity 1, the side of
 * the shape that faces the eye (over the others 22222 showed no loop about Q and S), but between two cuts the one over the others, where a Twist's line has its room (body-twist.js). Of the copies of one arc about a cone point it is the one that ends nearest `near`, the middle of the hexagon that the point belongs to;
 * and what is left then goes by the place where it ends.
 * -> that one, and behind it the first of those over the other side, where there are any (on an edge of the shape it is the same arc, seen from the hexagons on either side): each has its `way` said then.
 */
function sidesOf(geo, start, even, near) {
  if (even.length < 2) return even;
  const own = even.filter((h) => comesIn(geo, h)), told = (own.length ? own : even).map((h) => {
    const cuts = start.kind === 'seg' && geo.hex[h.tile.y].end[h.i].kind === 'cuff';
    return { h, key: [hasStart(geo, start, h.tile) ? 0 : 1, h.tile.par === (cuts ? 0 : 1) ? 0 : 1, near ? dist(h.b, near) : 0, h.b[0] / (1 + h.b[2]), h.b[1] / (1 + h.b[2])] };
  });
  const first = (list) => list.reduce((p, q) => { const k = q.key.findIndex((x, i) => Math.abs(x - p.key[i]) > ONE); return k >= 0 && q.key[k] < p.key[k] ? q : p; }).h, one = first(told), side = one.tile.par;
  const here = told.filter(({ h }) => h.tile.par === side), over = told.filter(({ h }) => h.tile.par !== side && !here.some(({ h: z }) => dist(z.a, h.a) < ONE && dist(z.b, h.b) < ONE));
  return over.length ? [{ ...one, way: 1 }, { ...first(over), way: -1 }] : [one];
}
/** On a shape that a hand has slid the two are no more as long: a hidden cut between them leans. So much longer another arc may be. (Half a turn makes it .9 longer on 2223, and 1.55 on 22222.) */
const FURTHER = 1.6;
/**
 * Of all the arcs the n-th by their lengths, 0 the shortest; of those that are as long, the two sides count as two. Null where there are not so many.
 * (Not the shortest that ends in a hexagon of the other side: on 2225 slid by an eighth of a turn that was one about P and R which winds about Q, and the one over the front was there from R to P alone.)
 */
function wayOf(geo, start, all, near, n) {
  const from = (d) => Math.min(...all.filter((h) => h.d > d).map((h) => h.d));
  for (let least = from(-Infinity), longer = false; least < Infinity; least = from(least + EVEN), longer = true) {
    const its = sidesOf(geo, start, all.filter((h) => h.d >= least && h.d <= least + EVEN), near);
    if (n < its.length) return longer ? { ...its[n], way: -2 } : its[n];
    n -= its.length;
  }
  return null;
}

/**
 * The nearest copy of any of the `targets` (ends of the piece), walking the tiles outward from `from`; of several that are equally near the one that sidesOf takes. other: the so many-th behind that one (wayOf).
 * allowed(c): may the walk cross the cut c; limit: how far to look (tiles farther off are not walked: their number
 * grows like e^distance). Returns { d, a, b, tile, i, end } or null.
 */
function nearest(st, geo, start, targets, allowed, from, limit = Infinity, max = WALK_MAX, near = null, other = 0) {
  const seen = new TileSet(), heap = new Heap();
  const add = (t) => { if (!isNew(seen, t)) return; t.lb = gapTo(start, geo.hex[t.y], t.M); if (t.lb <= limit) heap.push(t); };
  add({ y: from.y, par: from.par, M: from.M, Mc: mul(from.M, geo.C[from.y]) });
  const more = other ? FURTHER : EVEN;
  let least = Infinity, count = 0, even = [];
  while (heap.size) {
    const t = heap.pop();
    if (t.lb > least + more) break;
    if (++count > max) throw new Error('these two are too far apart: no shortest arc between them was found');
    const H = geo.hex[t.y], ends = st.pants[t.y];
    for (let i = 0; i < 3; i++) {
      const tg = targets.find((q) => same(q, ends[i]));
      if (!tg) continue;
      const r = reach(start, targetOf(H.end[i], t.M));
      if (r && r.d > 1e-9 && r.d <= least + more) { even.push({ ...r, tile: t, i, end: tg }); least = Math.min(least, r.d); }
    }
    for (const r of geo.nb[t.y][t.par]) {
      if (shut(r.via, allowed)) continue;
      const Mc = mul(t.Mc, r.Mc);
      add({ y: r.y, par: r.par, M: mul(Mc, geo.Ci[r.y]), Mc });
    }
  }
  return wayOf(geo, start, even, near, other);
}

/** The tiles that touch a segment (walking from the tile that holds its first point). */
function tilesAlong(geo, seg, { from, look }, allowed, accept = null, tol = EDGE) {
  const first = locate(geo, seg.u, from, look, accept, tol, false, allowed);
  if (!first) return [];
  const seen = new TileSet(), out = [first];
  seen.add(first.y, first.par, apply(first.M, geo.hex[first.y].centre));
  for (let q = 0; q < out.length; q++) {
    const t = out[q];
    if (out.length > 20000) throw new Error('carve: a walk along a cut does not end (tilesAlong)');
    for (const r of geo.nb[t.y][t.par]) {
      if (shut(r.via, allowed)) continue;
      // (from middle to middle where the tiles are long, as locate goes)
      const Mc = geo.long ? mul(t.Mc || mul(t.M, geo.C[t.y]), r.Mc) : null, Mn = Mc ? mul(Mc, geo.Ci[r.y]) : mul(t.M, r.M), Hn = geo.hex[r.y];
      if (!(gapTo(seg, Hn, Mn) <= tol)) continue;
      if (seen.add(r.y, r.par, apply(Mn, Hn.centre))) out.push({ y: r.y, par: r.par, M: Mn, Mc });
    }
  }
  return out;
}

/** The pair of pants on the left of the arc a -> b between a copy of e0 (at a) and a copy of e1 (at b). */
function pantsOn(spec0, spec1, a, b, d, third = null) {
  let s2 = third;
  if (!s2) {
    const c2 = thirdFrom(spec0, spec1, d);
    if (!(c2 > 1 + 1e-9)) throw new Error('carve: these two features are not parted from the rest by a geodesic');
    s2 = { cuff: 2 * Math.acosh(c2) };
  }
  const H = hexagon([spec0, spec1, s2], true);
  if (third && Math.abs(H.d - d) > 1e-5 * (1 + d)) throw new Error('carve: the last pair of pants does not close (' + (H.d - d).toExponential(2) + ')');
  return { H, N: mul(frameToward(a, b), tx(H.d / 2)) };
}

const sameLine = (n1, n2) => Math.min(Math.max(Math.abs(n1[0] - n2[0]), Math.abs(n1[1] - n2[1]), Math.abs(n1[2] - n2[2])), Math.max(Math.abs(n1[0] + n2[0]), Math.abs(n1[1] + n2[1]), Math.abs(n1[2] + n2[2]))) < 1e-5 * (1 + Math.abs(n1[2]));

/**
 * Walking coordinates: `from` is a tile to start a walk from (`look`: how far, LOOK_MAX), W carries these coordinates to the picture's. restand
 * moves them so that the point p lies at their centre, on the tile that holds it, and returns the motion that
 * re-expresses anything known in the old coordinates (null if p was not found: nothing changes).
 */
function restand(geo, fr, p, accept, cross) {
  // In steps of at most 3. A frame known at the distance D is good to about eps e^(2 D): a tile found 10 away
  // stands a ten-millionth askew, and everything then built on it inherits that. Going there in short steps keeps
  // each tile within reach of the centre it is found from.
  let q = unitPt(p), total = null;
  for (let guard = 0; guard < 16; guard++) {
    const d = Math.acosh(Math.max(1, q[2])), last = d <= 3;
    let aim = q;
    if (!last) { const k = Math.sinh(3) / Math.sinh(d), w = Math.cosh(3) - k * q[2]; aim = unitPt([k * q[0], k * q[1], w + k * q[2]]); }   // the point 3 along the way from the centre to q
    const t = locate(geo, aim, fr.from, fr.look, accept, EDGE, false, cross);
    if (!t) return total;
    const C = toOrigin(aim), M = mul(C, t.M);
    fr.W = mul(fr.W, inv(C));
    // (the tile now stands near the centre, where making its motion a motion again costs nothing: without it the
    // small faults of many steps multiply)
    fr.from = { y: t.y, par: t.par, M: geo.long ? neatTile(geo, M) : Math.abs(M[8]) < 200 ? tidy(M) : M };
    total = total ? mul(C, total) : C;
    if (last) return total;
    q = unitPt(apply(C, q));
  }
  return total;
}

/**
 * One turn of a cut, walked in stretches of at most 3, each in coordinates of its own. (Far from where the
 * coordinates are centred, at 9 or 10 away, two points can no longer be told from a third between them: a walk along
 * a long cut in one frame took every tile for one that touches it, and did not end.) K: the frame at the cut's start
 * and len its length, in the coordinates of fr, which is not changed. visit(tile, seg, s0): a tile along the stretch
 * that starts s0 along the cut; seg is that stretch, in the tile's own coordinates.
 */
function alongTurn(geo, fr, K, len, allowed, accept, visit) {
  const f2 = { ...fr };
  let F = K;
  for (let s0 = 0; s0 < len - 1e-9; s0 += 3) {
    const part = Math.min(3, len - s0);
    const Li = restand(geo, f2, pointOn(F, part / 2), accept, allowed);
    if (Li) F = mul(Li, F);
    const seg = segStart(F, part);
    for (const t of tilesAlong(geo, seg, f2, allowed, accept)) visit(t, seg, s0);
    F = mul(F, tx(part));
  }
}

/**
 * A cut held to the pattern's own line. A cut is made as the frame K at its start, from the pair of pants it bounds,
 * and a place s along it is known only as well as that frame's heading, magnified by sinh s: 1500 times at 8 along.
 * The next pair of pants is built where the next end is nearest, which can be anywhere along the cut, and the cut after
 * it is built on that: a chain of three or four then missed by a ten-thousandth where it had to close, and whether it
 * missed turned on the last digit (the twelve cone points of order 2: a cut refused on one device, made on another).
 * But a cut is a closed curve of the surface, and one turn of it is a motion of the pattern, the one that carries a
 * tile at one end of the turn onto its twin at the other: a product of the tiles' own motions, good to the last digits
 * near the centre. Its axis is the cut's line. So K is put back on that axis, at the foot of where it stood (a twist
 * read from it keeps its origin). Returns { K, n }, or null (K stays as it was) if the twin is not found, or the motion
 * is not a slide of about the cut's length along about its line.
 */
function anchor(geo, fr, K, len, accept, cross) {
  // (the turn centred on the foot of the walk's centre, from a frame there: K itself can stand 10 away once the walk
  // has moved along a long cut, and a frame that far is good to no more than eps e^20, a slide built on it to nothing)
  const F = nearFrame(leftOf(K));
  const t1 = locate(geo, apply(F, [-Math.sinh(len / 2), 0, Math.cosh(len / 2)]), fr.from, TWIN_MAX, accept, EDGE, false, cross);
  if (!t1) return null;
  const c2 = apply(mulAll(F, tx(len), inv(F), t1.M), geo.hex[t1.y].centre);
  const t2 = locate(geo, c2, fr.from, TWIN_MAX, (q) => q.y === t1.y && q.par === t1.par && (!accept || accept(q)), EDGE, false, cross);
  if (!t2 || !(dist(apply(t2.M, geo.hex[t2.y].centre), c2) < 1e-3)) return null;
  // (g - g^-1 is 2 sinh(len) times the slide's generator, v -> n x v, so the line's normal n is read off it whole)
  const g = mul(t2.M, inv(t1.M)), h = inv(g);
  const n = unitLn([-(g[5] - h[5] + g[7] - h[7]), g[2] - h[2] + g[6] - h[6], g[3] - h[3] - g[1] + h[1]]);
  const L = 2 * Math.asinh(Math.sqrt(Math.max(0, (g[0] + g[4] + g[8] - 3) / 4)));
  if (!(Math.abs(L - len) < 1e-5 * (1 + len)) || !(mdot(n, leftOf(K)) > 0.5)) return null;
  const K2 = onLine(K, n);
  return dist(posOf(K), posOf(K2)) < 1e-4 && mdot(headOf(K), headOf(K2)) > 0 ? { K: K2, n } : null;
}
/** The twin of a tile one turn along a cut lies within a few hundred tiles of the walk's centre: a search that has not found it in this many will not. */
const TWIN_MAX = 4000;
/** The frame on the line n at the foot of the walk's centre, heading the way that has n on its left. */
function nearFrame(n) { const m = unitLn(n), p = footOn(ORIGIN, m); return frameAt(p, unitLn(mcross(m, p))); }
/**
 * The frame F put on the line n (or -n, whichever its left lies along), at the place of F's origin along it, heading
 * along it. Built from the frame at the foot of the centre and a slide: F may stand many lengths away, where its own
 * columns no longer make a motion to the last digits, but where it stands along the line is read by the sinh.
 */
function onLine(F, n) {
  const N = nearFrame(mdot(leftOf(F), n) < 0 ? neg(n) : n), y = apply(inv(N), posOf(F));
  return mul(N, tx(Math.asinh(y[0] / Math.sqrt(1 + y[1] * y[1]))));
}

/**
 * The same arc, measured again from close by: the coordinates are moved onto the arc's foot on the start, and the
 * copy of the end it reaches is found again from there (a motion known 8 away is only good to 1e-9 or so; one known
 * 12 away to 1e-6). Returns { start, hit, Li } in the new coordinates (Li re-expresses anything else), or null.
 */
function refine(st, geo, fr, start, hit, accept, cross) {
  const Li = restand(geo, fr, hit.a, accept, cross);
  if (!Li) return null;
  const start2 = carried(Li, start), b2 = apply(Li, hit.b), want = hit.end;
  const pick = (q) => {
    for (let i = 0; i < 3; i++) {
      if (!same(st.pants[q.y][i], want)) continue;
      const E = geo.hex[q.y].end[i];
      if (E.kind === 'cone' ? dist(apply(q.M, E.P), b2) < 1e-4 : E.kind === 'cusp' ? Math.abs(horoDist(b2, apply(q.M, E.X))) < 1e-4 : Math.abs(mdot(b2, apply(q.M, E.n))) < 1e-4) return i;
    }
    return -1;
  };
  // (the arc itself leads there, over a few tiles. By the nearest middles first, as locate goes, there were thousands before it where a cut is 9 long and more: the middle of such a hexagon lies far from
  // most of what it holds, and to choose two ends on Klein's surface stopped the page for seconds)
  const holds = (q) => { const v = apply(inv(q.M), b2); return geo.hex[q.y].sides.every((s) => s.chord !== undefined || mdot(v, s.n) <= 1e-5); };
  const from = { from: fr.from, look: Math.min(fr.look, TWIN_MAX) }, tb = tilesAlong(geo, segStart(frameToward(apply(Li, hit.a), b2), hit.d), from, cross, accept, 1e-5).find((q) => pick(q) >= 0 && holds(q))
    ?? locate(geo, b2, fr.from, from.look, (q) => (!accept || accept(q)) && pick(q) >= 0, 1e-4, true, cross);
  if (!tb) return { start: start2, hit: { ...hit, a: apply(Li, hit.a), b: b2, tile: { y: hit.tile.y, par: hit.tile.par, M: mul(Li, hit.tile.M) } }, Li };
  const i = pick(tb), E = geo.hex[tb.y].end[i];
  const r = reach(start2, targetOf(E, tb.M), true);
  return { start: start2, hit: { ...r, tile: tb, i, end: want }, Li };
}

/**
 * Where in the picture the frame N stands that is told beside the tile { y, par, M } of the walk's own: of its copies the one nearest to the picture's middle, among the first tiles from there.
 * (The tree's own copy of an end may stand 12 off, and from there no way back to the middle has a digit left)
 */
function nearestCopy(geo, { y, par, M }, N) {
  const seen = new TileSet(), heap = new Heap(), start = rootTile(geo), beside = mul(inv(M), N), add = (t) => { if (isNew(seen, t)) { t.lb = t.Mc[8]; heap.push(t); } };
  add({ y: start.y, par: start.par, Mc: mul(start.M, geo.C[start.y]) });
  let best = null;
  for (let n = 0; heap.size && n < (best ? 200 : LOOK_MAX); n++) {
    const t = heap.pop();
    if (t.y === y && t.par === par) { const at = mul(mul(t.Mc, geo.Ci[y]), beside); if (!best || at[8] < best[8]) best = at; }
    for (const r of geo.nb[t.y][t.par]) add({ y: r.y, par: r.par, Mc: mul(t.Mc, r.Mc) });
  }
  return best;
}
/** The pants { y, i } of a piece that has the end e, and which of its ends it is. */
const homeOf = (geo, e, inPiece) => (e.f !== undefined ? geo.home[e.f] : e.s !== undefined ? geo.sides[e.c][e.s] : geo.sides[e.c].find((q) => inPiece(q.y)));

/**
 * The shortest arc between x and y in their piece, and the pair of pants and the cut it gives. a, b (the arc's ends),
 * K (the cut's frame), line (its normal) are in the picture's coordinates; `loc` holds the same in the walk's own. other: which of the arcs (Two ways, and more).
 */
export function findArc(st, x, y, geo = null, walkMax = WALK_MAX, lookMax = LOOK_MAX, other = 0) {
  const can = canCut(st, x, y);
  if (!can.ok) throw new Error(can.why);
  geo = geo || geometry(st);
  const inPiece = (yy) => can.P.of[yy] === can.piece, hidden = (c) => !st.cuts[c].vis, inP = (t) => inPiece(t.y);
  // the walk's coordinates: the pants that has x stands in its standard position (a cuff: with its middle near the centre)
  const home = homeOf(geo, x, inPiece), fr = { W: geo.M[home.y], from: { y: home.y, par: 0, M: I3.slice() }, look: lookMax }, E = geo.hex[home.y].end[home.i], sx = endSpec(st, x), sy = endSpec(st, y);
  let start = x.f !== undefined ? (E.kind === 'cusp' ? horoStart(E.K, E.X) : { kind: 'pt', p: E.P }) : segStart(E.K, st.cuts[x.c].len);
  let xTile = fr.from;
  const Li = restand(geo, fr, middleOf(start), inP, hidden);
  if (Li) { start = carried(Li, start); xTile = { y: home.y, par: 0, M: Li }; }
  // (no farther than the arc of a cut of the greatest length this page makes)
  const reachMax = seamLength(sx, sy, { cuff: CUT_LEN_MAX }) + 1e-6;
  let hit = nearest(st, geo, start, [y], hidden, fr.from, reachMax, walkMax, start.kind === 'pt' ? apply(xTile.M, geo.hex[home.y].centre) : null, other);
  if (!hit) throw new Error('these two are too far apart: the cut round them would be longer than this page goes to (' + CUT_LEN_MAX + ')');
  const { way = 0 } = hit;
  if (start.kind === 'seg') {
    const r = refine(st, geo, fr, start, hit, inP, hidden);
    if (r) { start = r.start; hit = r.hit; xTile = { y: xTile.y, par: 0, M: mul(r.Li, xTile.M) }; }
  }
  const xLift = { tile: xTile, i: home.i }, yLift = { tile: hit.tile, i: hit.i };
  const orient = (flip) => {
    const P = flip ? pantsOn(sy, sx, hit.b, hit.a, hit.d) : pantsOn(sx, sy, hit.a, hit.b, hit.d);
    const K = mul(P.N, P.H.end[2].K);
    return { H: P.H, N: P.N, K, line: leftOf(K), len: P.H.end[2].len, ends: flip ? [y, x] : [x, y], lifts: flip ? [yLift, xLift] : [xLift, yLift] };
  };
  const o = orient(false), K = mul(fr.W, o.K);
  // (an end that is a cusp: the arc stops at its horocycle; ax, bx say where it would go on to, for whoever draws it)
  const Ey = geo.hex[hit.tile.y].end[hit.i];
  return { can, geo, inPiece, inP, hidden, fr, hit, orient, loc: o, a: apply(fr.W, hit.a), b: apply(fr.W, hit.b), ax: start.kind === 'horo' ? apply(fr.W, start.X) : null, bx: Ey.kind === 'cusp' ? apply(mul(fr.W, hit.tile.M), Ey.X) : null, d: hit.d, K, line: leftOf(K), len: o.len, way, tooLong: o.len > CUT_LEN_MAX };
}

/** Read a twist off two frames that lie on one line, heading opposite ways. A squeezed pair of pants may be turned round (alt). */
function twistOf(FA, FB, L, altA = null, altB = null) {
  let rel = mul(inv(FA), FB);
  if (rel[0] > 0 && altA) rel = mul(inv(altA), FB);
  else if (rel[0] > 0 && altB) rel = mul(inv(FA), altB);
  if (Math.abs(rel[5]) > 1e-4 * (1 + Math.abs(rel[8])) || rel[0] > 0) throw new Error('carve: two sides of a cut do not lie on one line (off by ' + rel[5].toExponential(1) + ' at ' + Math.abs(rel[8]).toExponential(1) + (rel[0] > 0 ? ', heading the same way' : '') + ')');
  // (the slide along the line, from its sinh: the two frames may stand many lengths apart, where a tanh no longer tells)
  return wrapTw((Math.asinh(rel[2]) - L / 2) / L);
}
/** The frame of the end i of a hexagon H laid by M, as the other hexagon of a squeezed pair of pants has it (twistOf's alt). */
const altFrame = (M, H, i) => (H.flat ? mulAll(M, H.gen[(i + 2) % 3], H.end[i].K) : null);
const QUARTER = 0.25 + 1e-9;
/** A cut is refused if making it would move the pattern by more than this near the picture's centre (about a twentieth of a pixel). */
export const SLIP_MAX = 1e-4;
/** When the rest of a piece is cut afresh, the next end is looked for this far from the cut made last; beyond it the hidden cut would be far too long. */
const CHAIN_REACH = 6.5;
const STRETCHED = 'this cut cannot be made here: what it leaves of the piece would be too stretched to cut afresh (make a shorter cut first)';
/** ... or if it would be longer than this: such a cut cannot be drawn or held exactly. */
export const CUT_LEN_MAX = 12;

/** A hidden cut longer than this is left only where there is no other way: the next cut has to be told over the tiles on either side of it. */
const HIDDEN_LONG = 13;
/**
 * Make the cut. A cut that this arithmetic cannot make exactly (the shape is too stretched: something that must
 * close does not, to the last digits it should) is refused with that reason, like one that would move the pattern.
 * What is left of the piece is cut afresh by the nearest end each time. Beside a cut 11 long that is often another one as long, and the hidden cut round those two is 17 long. Where that comes of it, or
 * nothing at all, it is cut afresh once more, by the end that leaves the shortest hidden cut.
 */
export function cut(st0, x, y, { walkMax = WALK_MAX, lookMax = LOOK_MAX, other = 0 } = {}) {
  // (a surface as it opens is told with care too where it is cut: tree.js, LONG)
  const st = { ...st0, asOpened: false }, longest = (r) => Math.max(...Object.values(r.st.cuts).map((c) => c.len));
  let made = null, why = null;
  for (const shortest of [false, true]) {
    try { const now = cutRaw(st, x, y, walkMax, lookMax, shortest, other); if (!made || longest(now) < longest(made)) made = now; } catch (e) { why ??= e; }
    if (made ? longest(made) <= HIDDEN_LONG : !/^carve: |too stretched|no shortest arc/.test(why.message)) break;
  }
  if (made) { if (!made.fresh) made.st.asOpened = !!st0.asOpened; return made; }
  if (/^carve: /.test(why.message) && !/not parted from the rest/.test(why.message)) throw new Error('this cut cannot be made exactly here: the shape is too stretched (' + why.message.slice(7) + ')');
  throw why;
}
/** The hidden cut that the one found (findArc) is already, or null: its line is then a side of a tile that the arc runs along. */
function hiddenOne(st, { geo, hit, fr, loc, hidden, inP }) {
  const arc = segStart(frameToward(hit.a, hit.b), hit.d), other = apply(reflect(arc.n), loc.line);
  for (const t of tilesAlong(geo, arc, fr, hidden, inP)) for (let i = 0; i < 3; i++) {
    const e = st.pants[t.y][i];
    if (e.c === undefined || st.cuts[e.c].vis) continue;
    const m = apply(t.M, geo.hex[t.y].end[i].n);
    if (sameLine(m, loc.line) || sameLine(m, other)) return e.c;
  }
  return null;
}
/** What the new pants P0 make afresh: the hidden cuts that their cut crosses (`crossed`, names), and the hidden pants those held together round x (`inZ`, numbers). */
function cutAfresh(st, { geo, fr, hidden, inPiece, inP }, P0, x, y) {
  // the crossed ones: on the tiles that one turn of the new cut runs through
  const crossed = new Set();
  alongTurn(geo, fr, P0.K, P0.len, hidden, inP, (t, seg) => {
    for (let i = 0; i < 3; i++) {
      const e = st.pants[t.y][i];
      if (e.c === undefined || st.cuts[e.c].vis) continue;
      const m = apply(t.M, geo.hex[t.y].end[i].n);
      if (Math.abs(mdot(m, seg.n)) >= 1 - 1e-12) continue;
      const s = coordIn(seg, meet(seg.n, m)).s;
      if (s > -1e-6 && s < seg.len + 1e-6) crossed.add(String(e.c));
    }
  });
  const homeX = homeOf(geo, x, inPiece).y, todo = [homeX];
  let inZ = new Set(todo);
  while (todo.length) { const yy = todo.pop(); for (const e of st.pants[yy]) if (e.c !== undefined && crossed.has(String(e.c))) for (const s of geo.sides[e.c]) if (!inZ.has(s.y)) { inZ.add(s.y); todo.push(s.y); } }
  // (all of the piece if that cannot be told)
  if (!crossed.size || !inZ.has(homeOf(geo, y, inPiece).y)) {
    inZ = new Set(st.pants.map((_, yy) => yy).filter(inPiece));
    crossed.clear();
    for (const yy of inZ) for (const e of st.pants[yy]) if (e.c !== undefined && !st.cuts[e.c].vis) crossed.add(String(e.c));
  }
  return { crossed, inZ };
}
function cutRaw(st, x, y, walkMax, lookMax, shortest, other) {
  const A = findArc(st, x, y, null, walkMax, lookMax, other), { geo, inPiece, fr } = A;
  if (A.tooLong) throw new Error('these two are too far apart: the cut round them would be ' + A.len.toFixed(1) + ' long (this page goes to ' + CUT_LEN_MAX + ')');
  const born = (st.born || 0) + 1;
  // 1. is the cut one of the hidden ones? Then it is shown.
  const old = hiddenOne(st, A);
  if (old !== null) { const out = cloneState(st); out.cuts[old].vis = born; out.born = born; return { st: out, id: old, fresh: false }; }
  // the twist of a cut that leads out of what is cut afresh: the pants beyond it stand next to the tile where this copy of it was found
  // (lf.N: where the new pants stand beside that tile, where it was found in coordinates of its own)
  const outTwist = (m, i, lf) => {
    const e = m.ends[i], t = lf.tile, N = lf.N || m.N, o = geo.sides[e.c].find((q) => !(q.y === t.y && q.i === lf.i)), Ho = geo.hex[o.y];
    const Tout = mul(evenAt(geo, t, lf.i), geo.glueOf[t.y + ':' + lf.i]), FB = mul(Tout, Ho.end[o.i].K);
    return twistOf(mul(N, m.H.end[i].K), FB, st.cuts[e.c].len, null, altFrame(Tout, Ho, o.i));
  };
  // the first pants: of its two hexagons, the one that keeps the twist of x (or of y) within a quarter turn
  // (not asked of a waist whose other end lies in this piece too: what it is glued to may be cut afresh as well)
  let P0 = A.orient(false);
  {
    const k = P0.ends.findIndex((e) => e.c !== undefined && !isMirror(st, e.c) && !isCross(st, e.c) && !(e.s !== undefined && inPiece(geo.sides[e.c][1 - e.s].y)));
    if (k >= 0 && Math.abs(outTwist(P0, k, P0.lifts[k])) > QUARTER) P0 = A.orient(true);
  }
  let view = mul(fr.W, P0.N);
  if (view[8] > FAR) view = nearestCopy(geo, fr.from, P0.N) || view;
  // 2. the hidden cuts the new one crosses, and 3. Z: the hidden pants those cuts held together round x
  const { crossed, inZ } = cutAfresh(st, A, P0, x, y), within = (c) => crossed.has(String(c)), inZt = (t) => inZ.has(t.y);
  const zEnds = [];
  for (const yy of inZ) for (const e of st.pants[yy]) if (e.f !== undefined || !within(e.c)) zEnds.push(e);
  let free = zEnds.filter((e) => !same(e, x) && !same(e, y));
  if (free.length < 2) throw new Error('carve: nothing is left beyond the cut');

  // 4. the new pants, each where it was found (in the coordinates of its own walk): { ends, H, N, lifts }
  const out = cloneState(st);
  for (const c of crossed) delete out.cuts[c];
  const newId = () => out.nextCut++;
  const idCut = newId(), fresh = new Set([idCut]);
  const made = [{ ends: [P0.ends[0], P0.ends[1], { c: idCut }], H: P0.H, N: P0.N, lifts: [P0.lifts[0], P0.lifts[1], null] }];
  out.cuts[idCut] = { len: P0.len, tw: 0, vis: born, way: A.way };
  let cur = { id: idCut, K: P0.K, len: P0.len, alt: altFrame(P0.N, P0.H, 2) };
  const carry = (Li) => { if (Li) cur = { ...cur, K: mul(Li, cur.K), alt: cur.alt ? mul(Li, cur.alt) : null }; };
  // `cur` held to its own line in the coordinates it is now used in (anchor)
  const hold = () => {
    const a = anchor(geo, fr, cur.K, cur.len, inZt, within);
    if (a) cur = { ...cur, K: a.K, alt: cur.alt ? onLine(cur.alt, a.n) : null };
    return !!a;
  };
  // the cut `cur` as a start, in coordinates whose centre lies at its middle
  const curStart = () => {
    carry(restand(geo, fr, pointOn(cur.K, cur.len / 2), inZt, within));
    hold();
    return segStart(cur.K, cur.len);
  };
  // the nearest free end beyond `cur`, or that which leaves the shortest cut round the two
  const freeEnd = (s) => {
    const nearestOf = (ends) => nearest(st, geo, s, ends, within, fr.from, CHAIN_REACH, walkMax);
    if (!shortest || free.length < 3) return nearestOf(free);
    const third = (h) => (h ? thirdFrom({ cuff: cur.len }, endSpec(st, h.end), h.d) : Infinity);
    return free.map((e) => nearestOf([e])).reduce((a, b) => (third(b) < third(a) ? b : a));
  };
  // ... measured from close by (and from the line held again there)
  const next = () => {
    const s = curStart();
    let h = freeEnd(s);
    if (!h) return null;
    const { way = 0 } = h, r = refine(st, geo, fr, s, h, inZt, within);
    if (r) {
      carry(r.Li);
      h = r.hit;
      if (hold()) h = { ...reach(segStart(cur.K, cur.len), targetOf(geo.hex[h.tile.y].end[h.i], h.tile.M), true), tile: h.tile, i: h.i, end: h.end };
    }
    return { ...h, way };
  };
  // one more pair of pants on the cut `cur`, with the end found at `h`; of its two hexagons the one that keeps cur's twist within a quarter turn
  const grow = (h, third) => {
    const sc = { cuff: cur.len }, sv = endSpec(st, h.end);
    let P = pantsOn(sc, sv, h.a, h.b, h.d, third), ci = 0;
    let tw = twistOf(cur.K, mul(P.N, P.H.end[0].K), cur.len, cur.alt);
    if (Math.abs(tw) > QUARTER) { P = pantsOn(sv, sc, h.b, h.a, h.d, third); ci = 1; tw = twistOf(cur.K, mul(P.N, P.H.end[1].K), cur.len, cur.alt); }
    out.cuts[cur.id].tw = tw;
    return { ...P, ci };
  };
  // ... and that pair of pants among those made: its end ci is `cur`, its other end was found at `h`, and its third is known
  const place = (p, h, third, lift) => {
    const ends = [null, null, third], lifts = [null, null, lift];
    ends[p.ci] = { c: cur.id }; ends[1 - p.ci] = h.end; lifts[1 - p.ci] = { tile: h.tile, i: h.i };
    made.push({ ends, H: p.H, N: p.N, lifts });
  };
  while (free.length > 2) {
    const h = next();
    if (!h) throw new Error(STRETCHED);
    const p = grow(h, null), id = newId();
    fresh.add(id);
    out.cuts[id] = { len: p.H.end[2].len, tw: 0, vis: 0, way: h.way };
    place(p, h, { c: id }, null);
    cur = { id, K: mul(p.N, p.H.end[2].K), len: p.H.end[2].len, alt: null };
    free = free.filter((e) => !same(e, h.end));
  }
  if (free.every((e) => e.f !== undefined && st.orders[e.f] === 2)) {
    // the two ends left are two cone points of order 2: they lie ON the cut, and the last pair of pants is squeezed onto it
    curStart();
    let best = null;
    alongTurn(geo, fr, cur.K, cur.len, within, inZt, (t, seg, s0) => {
      for (let i = 0; i < 3; i++) {
        const e = st.pants[t.y][i];
        if (e.f === undefined || !free.some((q) => same(q, e))) continue;
        const q = coordIn(seg, apply(t.M, geo.hex[t.y].end[i].P));
        if (Math.abs(q.h) > 1e-5 || q.s < -1e-7 || q.s > seg.len + 1e-7) continue;
        let at = s0 + q.s;
        if (at >= cur.len - 1e-9) at -= cur.len;
        const tw = wrapTw((at - cur.len / 2) / cur.len);
        if (!best || Math.abs(tw) < Math.abs(best.tw) - 1e-9) best = { tw, s: Math.max(0, at), end: e };
      }
    });
    if (!best) throw new Error('carve: the two cone points of order 2 were not found on their cut');
    const H = hexagon([{ cuff: cur.len }, { cone: 2 }, { cone: 2 }]);
    out.cuts[cur.id].tw = best.tw;
    made.push({ ends: [{ c: cur.id }, free.find((e) => !same(e, best.end)), best.end], H, N: mulAll(cur.K, tx(best.s), ROT_PI, inv(H.end[0].K)), lifts: [null, null, null] });
  } else {
    const h = next();
    if (!h) throw new Error(STRETCHED);
    const other = free.find((e) => !same(e, h.end));
    const p = grow(h, endSpec(st, other));
    // the third end is where it must be; if it is a cut, find the tile that has that very line as a side
    let lift = null;
    if (other.c !== undefined) {
      // (a short stretch of that line from the pants' own foot: any tile along it will do. From close by: beside a cut 11 long it lies 6 away, and was told there to the third place)
      const f2 = { ...fr }, foot = posOf(mul(p.N, p.H.end[2].K)), Li = foot[2] > FAR ? restand(geo, f2, foot, inZt, within) : null, N = Li ? mul(Li, p.N) : p.N;
      const line = apply(N, p.H.end[2].n), probe = segStart(mul(N, p.H.end[2].K), Math.min(1, p.H.end[2].len));
      for (const t of tilesAlong(geo, probe, f2, within, inZt, 1e-6)) {
        for (let i = 0; i < 3 && !lift; i++) if (same(st.pants[t.y][i], other) && sameLine(apply(t.M, geo.hex[t.y].end[i].n), line)) lift = { tile: t, i, N };
        if (lift) break;
      }
      if (!lift) throw new Error('carve: the last pair of pants does not end on the cut it should');
    }
    place(p, h, other, lift);
  }

  // 5. the new tree: the pants outside Z as they were, then the new ones
  const keep = st.pants.map((_, yy) => yy).filter((yy) => !inZ.has(yy));
  out.pants = keep.map((yy) => st.pants[yy].map((e) => ({ ...e })));
  const base = out.pants.length;
  for (const m of made) out.pants.push(m.ends.map((e) => ({ ...e })));
  // 6. the twists of the cuts that lead out of what was cut afresh, read off the picture. (The print stays wound about them as it is)
  const retell = (c, tw) => { const x = out.cuts[c]; if (x.tw0 !== undefined) x.tw0 += tw - x.tw; x.tw = tw; };
  for (const m of made) for (let i = 0; i < 3; i++) {
    const e = m.ends[i];
    if (e.c === undefined || fresh.has(e.c) || isMirror(st, e.c) || isCross(st, e.c)) continue;        // (a mirror or crosscap has no twist)
    const far = e.s !== undefined ? geo.sides[e.c][1 - e.s] : null;
    if (!far || !inZ.has(far.y)) { retell(e.c, outTwist(m, i, m.lifts[i])); continue; }
    // a waist with BOTH ends in what was cut afresh: the new pants at its o- end against the new pants at its o+
    // end, the latter carried across the waist by the motion that carried the old one there. (Read once, from o-.)
    if (e.s !== 0) continue;
    const m1 = made.find((q) => q.ends.some((x) => same(x, { c: e.c, s: 1 }))), i1 = m1.ends.findIndex((x) => same(x, { c: e.c, s: 1 }));
    const lf0 = m.lifts[i], lf1 = m1.lifts[i1];
    if (!lf0 || !lf1) throw new Error('carve: an end of a handle was not found where it was looked for');
    const Tout = mul(evenAt(geo, lf0.tile, lf0.i), geo.glueOf[lf0.tile.y + ':' + lf0.i]), N1 = mul(Tout, mul(inv(evenAt(geo, lf1.tile, lf1.i)), lf1.N || m1.N)), N0 = lf0.N || m.N;
    retell(e.c, twistOf(mul(N0, m.H.end[i].K), mul(N1, m1.H.end[i1].K), st.cuts[e.c].len, altFrame(N0, m.H, i), altFrame(N1, m1.H, i1)));
  }
  for (const c of fresh) { const x = out.cuts[c]; x.tw0 = x.tw; x.len0 = x.len; }
  out.root = base; out.view = view; out.born = born;
  const bad = checkState(out);
  if (bad) throw new Error('carve: ' + bad);
  reroot(out);
  const slip = snapView(st, geo, out);
  if (!(slip < SLIP_MAX)) throw new Error('this cut cannot be made exactly here: the shape is too stretched (the pattern would slip by ' + (slip === Infinity ? 'much' : slip.toExponential(1)) + ')');
  return { st: out, id: idCut, fresh: true, crossed: [...crossed], slip };
}

/**
 * The new tree stands where its first pants were found, and that can be far from the picture's centre, where a
 * rounding error is a small turn that swings the centre by much more. So the new picture is laid exactly on the old
 * one: the cone points near the centre are looked up in both, and the view is moved by the motion that carries one
 * new point onto its old twin and the line to a second onto its old line, of all such pairs the one that leaves the
 * others nearest their twins. Then the two pictures are compared at the cone points near the centre: the largest
 * distance between a point and its twin is returned (the pattern must not have moved; a cut that cannot be made
 * exactly, in a shape too stretched for the arithmetic, is refused by the caller).
 */
function snapView(st, geo, out) {
  let R, olds = [], span;
  // (deep in a cusp there may be no two lines of the pattern within 4 of each other: then those within 8)
  for (span of [4, 8]) { for (R = 2.5; R <= 7.5 && olds.length < 8; R += 1) olds = landmarks(st, geo, R, span); if (olds.length > 1) break; }
  olds = olds.slice(0, 14);
  const twin = (news, o, tol) => { let best = null; for (const q of news) if (q.tag === o.tag) { const d = dist(o.p, q.p); if (d < tol && (!best || d < best.d)) best = { d, q }; } return best; };
  let news = landmarks(out, geometry(out), R + 0.5, span + 0.5);
  // (each point put back on the plane: the new picture's are reached through its root, which can stand 4 away, and
  // come out up to a ten-millionth off it; a frame built on such a point is no motion, and the view it moved, made one
  // again by tidy where its root stands, swung the centre by a hundredth. And of the pairs, the best: either picture
  // holds its points only to about a ten-millionth, and a pair taken as it came, one of them at that error and the two
  // close together, turned the rest by twenty times as much. A cut of twelve cone points of order 2 was refused for
  // the one, and slipped by 2e-6 for the other. Where a waist is 6 long its copies crowd, and all fourteen points can
  // lie within 0.3 of one another: then those that lie the farthest apart do.)
  const tw = [];
  for (const o of olds) { const b = twin(news, o, 3e-2); if (b) tw.push([unitPt(o.p), unitPt(b.q.p)]); }
  const far = Math.max(...tw.flatMap(([o]) => tw.map(([p]) => dist(o, p)))), apart = far > 0.3 ? 0.3 : Math.max(0.1, 0.8 * far);
  let lay = null;
  for (const [o0, n0] of tw) for (const [o1, n1] of tw) {
    if (!(dist(o0, o1) > apart)) continue;
    const A = mul(frameToward(o0, o1), inv(frameToward(n0, n1)));
    let w = 0;
    for (const [o, n] of tw) w = Math.max(w, dist(o, apply(A, n)));
    if (!lay || w < lay.w) lay = { A, w };
  }
  if (!lay) return Infinity;
  const now = mul(lay.A, out.view), g = geometry(out);
  out.view = g.long ? neatTile(g, now) : tidy(now);
  news = landmarks(out, geometry(out), R + 0.5, span + 0.5);
  let worst = 0;
  for (const o of olds) { const b = twin(news, o, Infinity); worst = Math.max(worst, b ? b.d : Infinity); }
  return worst;
}
/**
 * The tiles that reach within R of the picture's centre (by the distance to the tile itself, not to its middle: a
 * pair of pants with a long cuff is two long thin hexagons, whose middles lie far from much of what they hold).
 */
function tilesTouching(g, R, max = 6000) {
  const here = { kind: 'pt', p: [0, 0, 1] }, start = rootTile(g);
  const seen = new TileSet(), heap = new Heap(), out = [];
  // (those first whose middles are nearest, so that each is told by a way that leads to it from the middle, and is as exact as its place can be. In the order of the steps one line of ooooooo was listed
  // several times over, a little beside itself; the cut that had moved nothing was refused for it)
  const add = (t) => { if (isNew(seen, t)) { t.lb = t.Mc[8]; heap.push(t); } };
  add({ y: start.y, par: start.par, M: start.M, Mc: mul(start.M, g.C[start.y]) });
  while (heap.size && out.length < max) {
    const t = heap.pop();
    out.push(t);
    for (const r of g.nb[t.y][t.par]) {
      const Mc = mul(t.Mc, r.Mc), M = mul(Mc, g.Ci[r.y]);
      if (gapTo(here, g.hex[r.y], M) <= R) add({ y: r.y, par: r.par, M, Mc });
    }
  }
  return out;
}
const sameVec = (u, v) => Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) + Math.abs(u[2] - v[2]) < 1e-5 * (1 + Math.abs(v[2]));
/**
 * Points of the pattern that no cut moves, near the picture's centre, nearest first: the copies of the cone points,
 * and (a surface of handles alone has none of those) the feet of the common perpendiculars between neighbouring
 * copies of the handles' waists. Each { tag, p }: two pictures of one pattern have the same points under the same tags.
 */
export function landmarks(state, g, R, pairMax = 4) {
  const pts = [], lines = [], cusps = [];
  for (const t of tilesTouching(g, R)) for (let i = 0; i < 3; i++) {
    const e = state.pants[t.y][i], E = g.hex[t.y].end[i], point = e.f !== undefined || e.k !== undefined;
    if (point && E.kind === 'cusp') {
      // (a cusp is no point; but two copies of cusps give one: below. A corner at infinity is one too: named k and its number)
      const X = apply(t.M, E.X), f = e.f !== undefined ? e.f : 'k' + e.k;
      if (X[2] < Math.exp(R) && !cusps.some((q) => q.f === f && sameVec(q.X, X))) cusps.push({ f, X });
    } else if (point) {
      const p = apply(t.M, E.P), tag = e.f !== undefined ? 'f' + e.f : 'k' + e.k;
      if (p[2] < Math.cosh(R) && !pts.some((q) => q.tag === tag && dist(q.p, p) < 1e-5)) pts.push({ tag, p });
    } else if (!e.twin && (e.s !== undefined || state.cuts[e.c].mir !== undefined || state.cuts[e.c].cross !== undefined)) {
      let n = apply(t.M, E.n);
      if (n[2] < 0 || (n[2] === 0 && (n[0] < 0 || (n[0] === 0 && n[1] < 0)))) n = [-n[0], -n[1], -n[2]];
      if (!lines.some((q) => q.c === e.c && sameVec(q.n, n))) lines.push({ c: e.c, n });
    }
  }
  // (a line with normal n passes asinh |n_z| from the centre: only those within R are sure to be listed in both pictures)
  lines.sort((a, b) => Math.abs(a.n[2]) - Math.abs(b.n[2]));
  // (the nine nearest, and all that are as near as the ninth: which of those came first is chance, and another in the other picture)
  const near = lines.filter((l) => Math.abs(l.n[2]) < Math.sinh(R) * 0.999).filter((l, k, all) => k < 9 || Math.abs(l.n[2]) < Math.abs(all[8].n[2]) + 1e-3);
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const a = near[i], b = near[j], gg = Math.abs(mdot(a.n, b.n));
    if (!(gg > 1 + 1e-9) || Math.acosh(gg) > pairMax) continue;
    const perp = commonPerp(a.n, b.n);
    pts.push({ tag: 'w' + a.c + '|' + b.c, p: meet(a.n, perp) }, { tag: 'w' + b.c + '|' + a.c, p: meet(b.n, perp) });
  }
  // two copies of cusps: where the line between their ideal points crosses the horocycle of length 1 of each
  for (let i = 0; i < cusps.length; i++) for (let j = i + 1; j < cusps.length; j++) {
    const a = cusps[i], b = cusps[j], gg = -mdot(a.X, b.X) / 2;
    if (!(gg > 0) || Math.log(gg) > pairMax) continue;
    pts.push({ tag: 'h' + a.f + '|' + b.f, p: horoFootTo(a.X, b.X) }, { tag: 'h' + b.f + '|' + a.f, p: horoFootTo(b.X, a.X) });
  }
  // a cusp and a cone point near it: where the line from the point to the cusp crosses that horocycle
  for (const a of cusps) for (const q of pts.slice()) { if (q.tag[0] !== 'f') continue; const d = horoDist(q.p, a.X); if (d < pairMax) pts.push({ tag: 'h' + a.f + '|' + q.tag, p: horoFoot(q.p, a.X) }); }
  return pts.filter((q) => q.p.every(Number.isFinite)).sort((a, b) => a.p[2] - b.p[2]);
}

/** Hide a cut again: the pieces on its two sides are one piece, and its numbers stay as hidden coordinates. */
export function join(st0, c) { const st = cloneState(st0); if (st.cuts[c] && !isWaist(st, c) && !isMirror(st, c) && !isCross(st, c) && !isArc(st, c) && st.cuts[c].crown === undefined) st.cuts[c].vis = 0; return st; }   // (a handle's waist, mirror, crosscap, crown neck or mirror arc stays)

export { Heap, gapTo, segStart as _segStart };
