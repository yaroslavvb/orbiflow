// tile-locate.js — which tile of a surface (tree.js) holds a point, walking from one to the next.

import { FLIP_X, I3, apply, flipOf, horo, inv, isBesideH, matDiff, mul, mulInto, applyInto, invInto, mdot, ORIGIN, rot, tidyHigh, ty } from './hyp.js';
import { TileSet } from './tile-set.js';

/** Is this step of a walk (its name, an entry's `via`) across a cut that `cross` does not let it cross? */
export const barred = (via, cross) => (via.mirror !== undefined ? !cross(via.mirror) : via.cross !== undefined ? !cross(via.cross) : via.cut !== undefined && !cross(via.cut));
/** How far the point x lies beyond the farthest of the sides of the tile of hexagon H carried by M (the sinh of it); 0 if beyond none. (The chord where a hexagon with a cusp is cut off for measuring is no side of it.) */
export function beyondSides(H, M, x) {
  applyInto(_locV, invInto(_locInv, M), x);
  let far = 0;
  for (let k = 0; k < H.sides.length; k++) {
    const s = H.sides[k];
    if (s.chord === undefined) {
      const d = mdot(_locV, s.n);
      if (d > far) far = d;
    }
  }
  return far;
}

/** So deep in a cusp, and deeper, the copy that holds a place is reckoned (roundCusp). A hand goes there in the half-plane alone: in every other chart the middle stays at 2 (model.js, CUSP_DEPTH_MAX) */
const DEEP = Math.exp(-2.1);
/** The end of the tile of hexagon H carried by M whose cusp the point x lies deep in; -1: it runs into no such one. (No two can be: the horocycles of length 1 of two cusps do not meet) */
export function cuspUnder(H, M, x) {
  for (let i = 0; H.cusped && i < 3; i++) {
    if (H.end[i].kind !== 'cusp') continue;
    const N = apply(M, H.end[i].X), level = -mdot(x, N);
    if (N[2] > 0 && level > 0 && level < DEEP) return i;
  }
  return -1;
}
/**
 * Of the copies round a cusp of the tile of hexagon H carried by M, which runs into it at its end i, the one by the point x, which lies deep in that cusp: { M, its frame; at, how far along x lies there: from 0 to a half in the tile itself,
 * up to a quarter before that and after in its mirror images }. Where the cusp lies in the picture, how deep the picture's middle is in it and how far along the horocycle say how the tile lies, and whole rounds of the cusp are taken
 * from the last of them.
 * A walk goes there from copy to copy, thousands of them for a finger's step, and each step multiplies what the last one left. That took the digits by which a picture knows which way the cusp lies. The page stands anew by it at each step of a
 * hand: from five deep on it was turned at one step or another, and from eight on at each, by up to half a turn, and nine swipes into the cusp of 9∞9 in the half-plane led to an empty pane that no swipe led out of (Wed 30 Dec 2026).
 */
export function roundCusp(H, M, i, x) {
  // (K heads along the cusp's horocycle of length 1 from where the tile begins there, with the cusp to its right, and once round is one unit)
  const { X, K } = H.end[i], N = apply(M, X), Ki = inv(K), back = inv(M), across = (p) => apply(Ki, apply(back, p))[0], along = across(x) / -mdot(x, N), rounds = Math.floor(along + 0.25);
  // (the way along is gone at the middle's own depth, where it is short. Up at the horocycle it has the square of the rounds in it, and with x a unit beside the middle, nine deep, the cusp lay on the other side after that)
  const upright = mul(horo(rounds * N[2] - across(ORIGIN)), mul(ty(-Math.log(N[2])), Ki));
  return { M: mul(rot(Math.atan2(N[1], N[0]) + Math.PI / 2), flipOf(M) < 0 ? mul(FLIP_X, upright) : upright), at: along - rounds };
}

const _locatePool = [], _locM = new Float64Array(9), _locInv = new Float64Array(9), _locV = new Float64Array(3);
/**
 * In an OPEN FUNNEL no tile holds x, and a walk for one would go through all its `max` tiles to say so. So: a tile
 * with an open cuff that x lies beyond ends the walk at once (beyond that line there is no tile at all: this whoever
 * asks). And for one who gives `out`: a tile whose open cuff x lies ON ends the walk once two dozen tiles in a row
 * have come no nearer to x than the nearest before them (the walk takes the nearest tile first: by then it has been
 * all round x), and out is told out.funnel (that tile) and out.end (which of its ends the cuff is). (Without `out`
 * the walk goes on to its end, as it always did: a cut's arc that ends on a cuff asks for a tile of one piece
 * there, whichever comes.)
 */
/** The tile that holds the point x (walking from `from`); null if none is found within `max` tiles. accept(tile): of the tiles that hold x (on a border there are several), take one that passes. A pair of pants squeezed onto a segment holds no point but those of its segment; it is looked at only with flatOk. cross(c): the cuts the walk may cross (a piece that has both ends of a handle meets copies of itself across the waist: only a walk that stays inside knows which copy a tile belongs to). */
export function locate(geo, x, from = null, max = 4000, accept = null, tol = 1e-9, flatOk = false, cross = null, out = null) {
  if (geo.st.elementary) return null;
  const startM = from ? from.M : geo.M[geo.st.root];
  const start = from ? { y: from.y, par: from.par, M: from.M, rel: I3 } : { y: geo.st.root, par: 0, M: startM, rel: I3 };
  // (from middle to middle where the tiles are long, Mc: the origin of such a hexagon's own frame lies far off it, and each step by those frames cost five digits)
  if (geo.long) start.Mc = mul(startM, geo.C[start.y]);
  // (high up in a cusp. Without one a root so far off is a long tile's, or that of a tree which is to be stood here)
  const highAlt = Math.abs((start.Mc || startM)[8]) > 512 && (!geo.long || geo.hex[start.y].cusped), byMiddles = geo.long && !highAlt;
  const seen = _locatePool.pop() || new TileSet(512);
  seen.clear();
  try {
    const heap = [], push = (t, d) => { t.d = d; let i = heap.length; heap.push(t); while (i > 0) { const p = (i - 1) >> 1; if (heap[p].d <= heap[i].d) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l].d < heap[m].d) m = l; if (r < heap.length && heap[r].d < heap[m].d) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    applyInto(_locV, startM, geo.hex[start.y].centre);
    if (highAlt) seen.add(start.y, start.par, _locV, TileSet.slack(_locV[2]));
    else seen.add(start.y, start.par, _locV);
    const scoreOf = (tM, H, centreDist) => {
      if (!highAlt || (H.flat && !flatOk)) return centreDist;
      const maxD = beyondSides(H, tM, x);
      return (maxD > 1 ? Math.asinh(maxD) : maxD) + 1e-10 * centreDist;
    };
    push(start, scoreOf(startM, geo.hex[start.y], -mdot(_locV, x)));
    let count = 0, edge = null, left = 0, best = Infinity;
    while (heap.length && count++ < max) {
      const t = pop(), H = geo.hex[t.y], op = geo.open ? geo.open[t.y] : null;
      if (t.d < best - 1e-12) { best = t.d; left = 24; }
      const near = highAlt ? Math.max(tol, 1e-12 * Math.abs(t.M[8]) * Math.max(1, Math.abs(x[2]))) : tol;
      let haveLoc = false;
      if (flatOk || !H.flat) {
        applyInto(_locV, invInto(_locInv, t.M), x);
        haveLoc = true;
        let inside = true;
        // (all of the tile: where a hexagon with a cusp is cut off for measuring, its chord, is no side of it)
        for (let k = 0; k < H.sides.length; k++) { const s = H.sides[k]; if (s.chord === undefined && mdot(_locV, s.n) > near) { inside = false; break; } }
        if (inside && (!accept || accept(t))) return t;
        // (who takes any tile that holds x is spared the way round a cusp: it is that copy, or its image in one of the two sides that run into the cusp. By the rim of the picture, eleven units from its middle and more, the numbers do not say so any more, and it is walked as ever)
        const i = accept ? -1 : cuspUnder(H, t.M, x);
        if (i >= 0) {
          const { M, at } = roundCusp(H, t.M, i, x), beside = at < 0 ? H.refl[(i + 1) % 3] : at > 0.5 ? H.refl[(i + 2) % 3] : null, own = beside ? mul(M, beside) : M;
          if (beyondSides(H, own, x) < 1e-2) return { y: t.y, par: beside ? 1 - t.par : t.par, M: own, Mc: geo.long ? mul(own, geo.C[t.y]) : null };
          haveLoc = false;
        }
      }
      if (op) {
        if (!haveLoc) applyInto(_locV, invInto(_locInv, t.M), x);
        for (let k = 0; k < op.length; k++) {
          const i = op[k], s = mdot(_locV, H.end[i].n);
          if (s < -near) { if (out) { out.funnel = t; out.end = i; } return null; }
          if (out && s <= near && !edge) edge = { t, i };
        }
      }
      if (edge && --left < 0) break;
      const list = geo.nb[t.y][t.par];
      for (let k = 0; k < list.length; k++) {
        const r = list[k];
        if (cross && barred(r.via, cross)) continue;
        if (highAlt) {
          mulInto(_locM, t.rel, r.M);
          const nRel = Math.abs(_locM[8]) > 512 ? tidyHigh(_locM) : _locM.slice();
          const nM = mul(startM, nRel);
          applyInto(_locV, nM, geo.hex[r.y].centre);
          if (seen.add(r.y, r.par, _locV, TileSet.slack(_locV[2]))) {
            push({ y: r.y, par: r.par, rel: nRel, M: nM }, scoreOf(nM, geo.hex[r.y], -mdot(_locV, x)));
          }
        } else {
          const nMc = byMiddles ? mul(t.Mc, r.Mc) : null, nM = nMc ? mul(nMc, geo.Ci[r.y]) : mulInto(_locM, t.M, r.M).slice();
          applyInto(_locV, nM, geo.hex[r.y].centre);
          if (seen.add(r.y, r.par, _locV)) {
            push({ y: r.y, par: r.par, M: nM, Mc: nMc }, -mdot(_locV, x));
          }
        }
      }
    }
    if (edge && out) { out.funnel = edge.t; out.end = edge.i; }
    return null;
  } finally {
    _locatePool.push(seen);
  }
}

/**
 * The names of the steps (tree.js, stepOf) from the tile `from` to the first one that `is` lets pass, of those that lie the nearest to `goal` first, and whatever steps `is` gives after them: a list. Null where none of the
 * first `max` tiles is it. By its steps a tile is known when a slider has given the surface another shape.
 */
export function stepsTo(geo, from, goal, is, max = 300) {
  const { hex } = geo, middle = (y, M) => apply(M, hex[y].centre), at = middle(from.y, from.M), seen = new TileSet(256), open = [{ y: from.y, par: from.par, M: from.M, d: -mdot(at, goal), up: null, via: null }];
  seen.add(from.y, from.par, at);
  for (let n = 0; open.length && n < max; n++) {
    let k = 0;
    for (let i = 1; i < open.length; i++) if (open[i].d < open[k].d) k = i;
    const t = open[k], last = open.pop(), more = is(t);
    if (last !== t) open[k] = last;
    if (more) {
      const way = more.slice();
      for (let s = t; s.up; s = s.up) way.push(s.via);
      return way.reverse();
    }
    for (const r of geo.nb[t.y][t.par]) {
      const M = mul(t.M, r.M), c = middle(r.y, M);
      if (seen.add(r.y, r.par, c)) open.push({ y: r.y, par: r.par, M, d: -mdot(c, goal), up: t, via: r.via });
    }
  }
  return null;
}
/**
 * The steps from the pair of pants y, as it stands in its own frame, to where the motion G of the pattern carries it, in that frame. The walk
 * takes the tile nearest to there first, and a generator's is found among the first ten. Null where it is not come to.
 *
 * More than one motion may lay the tile on one spot. A pair of pants with two cone points of order 2 is a segment, and there lies
 * its mirror image too, which has the other hand. And a collar's top pair is turned over in its own mirror, which has a name of
 * its own. (Until Fri 25 Dec 2026 the walk ended at the first tile on the spot: no half turn of 22∗3 was found and no mirror of
 * 3∗33, and after one long step of a slider the two half turns of 22∗3 had changed places)
 */
export function wayTo(geo, y, G, max = 300) {
  const hand = flipOf(G), isTop = geo.st.pants[y].some((e) => e.twin), { centre } = geo.hex[y], goal = apply(G, centre), onSpot = ([a, b]) => isBesideH(goal[0], goal[1], a - goal[0], b - goal[1], 0.05 ** 2);
  const first = (is) => stepsTo(geo, { y, par: 0, M: I3 }, goal, (t) => (t.y !== y ? null : isTop && !is(t.M) && is(mul(t.M, FLIP_X)) ? [{ flip: 1 }] : is(t.M) ? [] : null), max);
  // (to its last digits, as the generators are since Tue 29 Dec 2026, it puts the tile on its spot. And else it leads far, and is known to four places: it may put the tile beside that. Until Wed 30 Dec 2026 all were asked so, and a mirror eight
  //  units off was taken for one a unit beside it, which the walk came by first: after a step of a slider the colors were another map's)
  return first((M) => flipOf(M) === hand && onSpot(apply(M, centre))) || first((M) => flipOf(M) === hand && matDiff(M, G) <= 1e-2 * G[8]);
}

/** The tile under the middle of the picture, mirror image or not (the walks that list what is drawn set out from it), or null (in an open funnel there is none: funnelAt). */
export const tileHere = (geo, from = null) => {
  if (geo.st.elementary) return null;
  const maxSteps = (geo.st.view && Math.abs(geo.st.view[8]) > 512) ? 16000 : 4000;
  return locate(geo, ORIGIN, from, maxSteps, null, 1e-9, false, null, geo.open ? {} : null);
};
