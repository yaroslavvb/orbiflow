// unfold-handle-copies.js — the copies of the tile of a surface with handles, out to the edge of the picture. Pure.

import { form, onSheet, mul, apply, inv, ident, toDisc, dist, footOn } from './vendor/folding/hyperbolic/h2.js';
import { TIMING } from './vendor/folding/hyperbolic/tiling.js';
import { PI } from './unfold-scene.js';

// ---- the pattern's copies ----------------------------------------------------------------------------------------------
// tiling.js grows the pattern by products of the side pairings, out to a rim of the disc. A tile with handles is
// large: its pairings are slides of 5 to 10 and their matrices have entries in the thousands, so a product that comes
// back toward the middle loses most of its digits, and a few layers out a copy is no longer told from the copy it is
// (two handles and a wider rim: the layers never end). So the copies of such a tile are collected here:
//   - those, and only those, whose tile reaches the part of the disc that is looked at (within SHOW of its radius):
//     a large tile whose middle lies far beyond the rim still covers a good part of the picture;
//   - a copy is the copy already there if it lies within SAME of it (a hyperbolic length): far more than rounding,
//     far less than two copies can be apart;
//   - every product carries a bound on its error (the digits its factors lose), and a copy whose place is not known
//     to within KNOWN is left out rather than drawn in a wrong place.
/** The part of the disc the pattern is to cover, by its radius; the most copies. */
export const SHOW = 0.986, COPIES_MOST = 2400;
/** Two copies nearer than SAME are one; a copy whose place is not known to within KNOWN is left out (hyperbolic lengths). */
const SAME = 0.1, KNOWN = 1e-3;
/** The share of their digits the side pairings themselves have lost (products of two reflections in far lines). */
const ROUNDING = 3e-14;
/**
 * An index of points of the plane by where they lie, with cells as wide in the hyperbolic measure everywhere (rings
 * about the origin half a unit wide, each cut into arcs half a unit long): find(p) is a stored point within SAME of p.
 */
class Near {
  constructor() { this.map = new Map(); this.pts = []; }
  cells(p, each) {
    const rho = Math.acosh(Math.max(1, p[2])), th = Math.atan2(p[1], p[0]) + PI, k = Math.floor(rho / 0.5);
    for (let dk = -1; dk <= 1; dk++) {
      const kk = k + dk;
      if (kk < 0) continue;
      // (the innermost ring is one cell: its arcs would all meet at the origin)
      const m = kk === 0 ? 1 : Math.ceil((2 * PI * Math.sinh(0.5 * (kk + 1))) / 0.5), j = Math.min(m - 1, Math.floor((th / (2 * PI)) * m));
      if (dk === 0 && each === null) return kk + ':' + j;
      if (each) for (let dj = m > 2 ? -1 : 0; dj <= (m > 1 ? 1 : 0); dj++) each(kk + ':' + ((j + dj + m) % m));
    }
    return null;
  }
  find(p) {
    let hit = -1;
    this.cells(p, (key) => {
      const list = this.map.get(key);
      if (!list || hit >= 0) return;
      for (const id of list) if (dist(this.pts[id], p) < SAME) { hit = id; return; }
    });
    return hit;
  }
  add(p) {
    const id = this.pts.length, key = this.cells(p, null);
    this.pts.push([p[0], p[1], p[2]]);
    const list = this.map.get(key);
    if (list) list.push(id); else this.map.set(key, [id]);
    return id;
  }
}
/** How far the point q is from the tile D (0 inside). */
function fromTile(D, q) {
  const ne = D.edges.length;
  let best = Infinity, out = false;
  for (let e = 0; e < ne; e++) {
    const s = form(q, D.edges[e].normal);
    if (!(s < 0)) continue;
    out = true;
    const a = D.verts[e], b = D.verts[(e + 1) % ne], f = footOn(D.edges[e].normal, q), l = dist(a, b);
    const d = dist(a, f) + dist(f, b) <= l + 1e-6 * (1 + l) ? Math.asinh(-s) : Math.min(dist(q, a), dist(q, b));
    if (d < best) best = d;
  }
  return out ? best : 0;
}
/**
 * The pattern's first copies, a colour of edge at a time. His note of Fri 11 Dec 2026, 23:01, on oo: "it's too
 * crowded. I think I should unfold one edge type at a time. So first, just the pink, starting with the smallest
 * edges ... start with the simplest edge. So this is the pink edge, which will give two tiles, then ... the
 * lavender, which only has two, and then the gold, which has four, and the magenta, which has four." Until then
 * they came in two crowds, the copies across every cuff and then those across the rest (six and six on oo).
 * The colour with the fewest edges first; of two with as many, a handle's cuffs before a stretch of the rim, and
 * then the earlier colour: on oo that is his order, 2, 2, 4, 4. Each takes as long as a zipper of any other
 * surface (tiling.js, TIMING.first) while they are few; from FIRST_MANY colours on they share FIRST_ALL seconds,
 * and none goes faster than FIRST_LEAST (seven handles have fourteen colours).
 * Returns what buildPlan takes as limits: { firstKey, firstOrder, firstSeconds }.
 */
export const FIRST_ALL = 4.25, FIRST_MANY = 6, FIRST_LEAST = 0.45;
export function firstCopies(D) {
  const keyOf = (e) => (e.kind === 'mirror' ? 'm' + e.mirror : 'c' + e.hue);
  const count = new Map(), cuff = new Map(), mir = new Map(), ord = new Map();
  for (const e of D.edges) {
    if (e.kind === 'open' || (e.kind !== 'mirror' && e.hue < 0)) continue;
    const k = keyOf(e);
    count.set(k, (count.get(k) || 0) + 1);
    if (e.type === 'cuff') cuff.set(k, true);
    if (e.kind === 'mirror') { mir.set(k, true); ord.set(k, e.mirror | 0); }
    else ord.set(k, e.hue);
  }
  const groupKey = (g) => keyOf(D.edges[g.edges[0]]);
  return {
    firstKey: (e) => keyOf(e),
    firstOrder: (a, b) => {
      const ka = groupKey(a), kb = groupKey(b);
      return (count.get(ka) - count.get(kb))
        || ((mir.get(ka) ? 1 : 0) - (mir.get(kb) ? 1 : 0))
        || ((cuff.get(kb) ? 1 : 0) - (cuff.get(ka) ? 1 : 0))
        || (ord.get(ka) - ord.get(kb));
    },
    firstSeconds: (n) => (n < FIRST_MANY ? TIMING.first : Math.max(FIRST_LEAST, FIRST_ALL / n)),
  };
}

/** The copies of the tile that reach the shown part of the disc, in tiling.js's shape (buildPlan, limits.grow). */
export function growCopies(W, show = SHOW, most = COPIES_MOST) {
  const D = W.D, ne = D.edges.length, c0 = D.centre, far = 2 * Math.atanh(show), mid = [0, 0, 1];
  const lens = D.edges.map((e) => (e.g ? dist(c0, apply(e.g, c0)) : 0));
  const index = new Near(), d0 = toDisc(c0);
  const copies = [{ index: 0, g: ident(), parent: -1, depth: 0, edge: -1, centre: c0.slice(), r: Math.hypot(d0[0], d0[1]), flip: 0, err: 0, d: 0 }];
  index.add(c0);
  let layer = [0];
  while (layer.length && copies.length < most) {
    const fresh = new Near(), found = [];
    for (const a of layer) {
      const h = copies[a];
      for (let i = 0; i < ne; i++) {
        if (!D.edges[i].g) continue;
        const g = mul(h.g, D.edges[i].g), raw = apply(g, c0);
        if (!Number.isFinite(raw[0] + raw[1] + raw[2]) || !(raw[2] > 0)) continue;
        // (err: the share of its digits the product has lost; a point that far out is moved by that share of cosh dc)
        const c = onSheet(raw), dc = Math.acosh(Math.max(1, c[2])), err = (h.err + ROUNDING) * Math.exp(Math.max(0, h.d + lens[i] - dc));
        if (err * Math.cosh(dc) > KNOWN) continue;
        if (index.find(c) >= 0) continue;
        if (fromTile(D, apply(inv(g), mid)) > far) continue;
        const d = toDisc(c), at = fresh.find(c), cand = { g, parent: a, edge: i, centre: c, r: Math.hypot(d[0], d[1]), flip: h.flip ^ D.edges[i].flip, err, d: dc };
        // (the parent nearest the middle of the disc: the pattern grows outward)
        if (at < 0) { fresh.add(c); found.push(cand); } else if (h.r < copies[found[at].parent].r - 1e-9) found[at] = cand;
      }
    }
    const next = [];
    for (const f of found) {
      if (copies.length >= most) break;
      index.add(f.centre);
      const id = copies.length;
      copies.push({ index: id, g: f.g, parent: f.parent, depth: copies[f.parent].depth + 1, edge: f.edge, centre: f.centre, r: f.r, flip: f.flip, err: f.err, d: f.d });
      next.push(id);
    }
    layer = next;
  }
  return copies;
}
