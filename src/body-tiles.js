// body-tiles.js — the hexagons of a pattern that a surface's body lies over, and how the sheet it is made of is sewn by them.
//
// A body (body-mesh.js) is a sheet laid over the whole surface with its edges sewn. The sheet's points know their places in the pattern, and the pattern is made of the hexagons of
// the surface's pairs of pants (tree.js). What is one point of the surface and what are two, only the pattern can say.
// Pure: no DOM, no WebGL.
//
//   createTiles(geo, y0, par0, M0)  -> { geo, list, next, beyond, find, sheetOf, hand }     the hexagons that a walk has met
//   tilesUnder(home, centre)        -> the same for the surface as it opens, about the middle of a body's sheet
//   laidByTiles(P, tiles, about, part, laid)     the places of a sheet, each part of it laid by the hexagon that it lies on
//   sewnAsLaid(body, tiles)         -> for each point the first that is the same one of the surface

import { apply, det, dist, I3, inv, mul, unitPt } from './hyp.js';

/** A tile's middle is found again this near, however long the numbers. */
const SAME_TILE = 1e-3;

/**
 * The hexagons of a pattern that a walk has met, each known by the word of steps that leads to it from the first (tree.js, stepOf): such a word stands for
 * one tile whatever the Lengths and the Twists are. The first is the hexagon of the pants y0, front (par 0) or back (1), and stands at M0, near the middle.
 *   list            [{ y, par, M, Mc, up, via }]: Mc: the same as M from the hexagon's middle; up, via: the tile whose neighbour it is told as, and the step
 *   next(t)         the tiles round it: [{ id, via }]
 *   find(p, t)      the tile that holds the point p, looked for from the tile t
 *   beyond(t, p)    how far p is beyond the tile's farthest side (its sinh); 0 or less inside. An open funnel's waist is no side
 *   sheetOf(t)      its copy of the pair of pants, by a number: tiles that a walk over seams alone joins have the same
 *   hand            1; or −1 where the pattern stands there as its own mirror image, so that a front hexagon is seen as a back one is elsewhere. The page may tell a surface so after a cut of
 *                   his (it stands on an image of a tile then, with a view that turns the plane over: tree.js, reroot). It is one all over a body's sheet, which ends at a mirror and at a cross-cap
 *
 * Every word goes outward: a tile is told by the neighbour of it that is nearest to the middle. A step multiplies what is off in the last digit by the square of how far out it goes, and
 * brings it back when it comes back; but a way along the rim of a wide sheet comes to its far side with the error of the near one, multiplied over and over. On a surface with seven
 * handles two ways to one tile were a hundredth apart, and the mesh was cut along both. And the steps go from middle to middle (tree.js, Mc): a hexagon's own frame begins at a corner of
 * it, which beside a cut 9 long lies far from most of it.
 */
export function createTiles(geo, y0, par0 = 0, M0 = I3) {
  const list = [], at = new Map(), of = [], { st } = geo;
  const top = (t) => { while (of[t] !== t) t = of[t] = of[of[t]]; return t; };
  const slot = (y, par, c, dx = 0, dy = 0) => `${y},${par},${Math.round((c[0] / c[2]) * 1e6) + dx},${Math.round((c[1] / c[2]) * 1e6) + dy}`, middle = (Mc) => [Mc[2], Mc[5], Mc[8]];
  /** The tile y, par with its middle at c, if it has been met; or −1. */
  function known(y, par, c) {
    // (its middle may be rounded either way)
    for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) for (const id of at.get(slot(y, par, c, dx, dy)) || []) if (dist(middle(list[id].Mc), c) < SAME_TILE) return id;
    return -1;
  }
  function add(y, par, Mc, up, via, M = mul(Mc, geo.Ci[y])) {
    const id = list.length, H = geo.hex[y], sides = [], key = slot(y, par, middle(Mc));
    for (const s of H.sides) if (s.chord === undefined && !(s.cuff !== undefined && st.cuts[st.pants[y][s.cuff].c].open)) sides.push(...apply(M, s.n));
    list.push({ y, par, M, Mc, up, via, next: null, sides: Float64Array.from(sides), flat: H.flat });
    of.push(id);
    if (at.has(key)) at.get(key).push(id); else at.set(key, [id]);
    return id;
  }
  /** The tile y, par that stands about Mc, met by a word that goes outward; −1 where there is none (then nothing beside it is nearer to the middle than it is). */
  function outward(y, par, Mc) {
    const c = middle(Mc), had = known(y, par, c);
    if (had >= 0) return had;
    let least = c[2], by = null;
    for (const r of geo.nb[y][par]) { const A = mul(Mc, r.Mc); if (A[8] < least - 1e-9) { least = A[8]; by = { y: r.y, par: r.par, A }; } }
    const u = by ? outward(by.y, by.par, by.A) : -1;
    if (u < 0) return -1;
    // (the step back: two pairs of pants may touch more than once)
    let step = null, off = Infinity;
    for (const r of geo.nb[by.y][by.par]) if (r.y === y && r.par === par) { const A = mul(list[u].Mc, r.Mc), d = dist(middle(A), c); if (d < off) { off = d; step = { A, via: r.via }; } }
    return step ? add(y, par, step.A, u, step.via) : -1;
  }
  add(y0, par0, mul(M0, geo.C[y0]), -1, null, M0);
  const next = (t) => (list[t].next ??= geo.nb[list[t].y][list[t].par].map((r) => {
    const Mc = mul(list[t].Mc, r.Mc), far = outward(r.y, r.par, Mc), id = far >= 0 ? far : add(r.y, r.par, Mc, t, r.via);
    if (r.via.seam !== undefined) of[top(id)] = top(t);
    return { id, via: r.via };
  }));
  const beyond = (t, p) => {
    const { sides, flat } = list[t];
    // (a squeezed pair of pants, a segment, holds nothing; the way may lead through it)
    let far = flat ? 1e-6 : -Infinity;
    for (let k = 0; k < sides.length; k += 3) { const d = p[0] * sides[k] + p[1] * sides[k + 1] - p[2] * sides[k + 2]; if (d > far) far = d; }
    return far;
  };
  function find(p, t = 0, tol = 1e-10) {
    let d = beyond(t, p);
    for (let left = 400; left > 0 && d > tol; left--) {
      let best = -1, least = d;
      for (const { id } of next(t)) { const e = beyond(id, p); if (e < least - 1e-15) { least = e; best = id; } }
      if (best < 0) break;
      t = best; d = least;
    }
    if (d <= tol) return t;
    // (none of its neighbours is nearer: all round it, ring by ring, for the nearest)
    let best = t, least = d;
    const seen = new Set([t]), todo = [t];
    for (let k = 0; k < todo.length && k < 600 && least > 1e-7; k++) for (const { id } of next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); const e = beyond(id, p); if (e < least) { least = e; best = id; } }
    return best;
  }
  return { geo, list, next, beyond, find, sheetOf: top, hand: (det(M0) < 0) === (par0 === 1) ? 1 : -1 };
}

/** The tiles of a surface as it opens, about the middle of its body's sheet: `centre` carries a place there into the home frame. */
export function tilesUnder({ st, geo }, centre) {
  const W = mul(st.view, centre), out = createTiles(geo, st.root, 0, geo.M[st.root]), { y, par, M } = out.list[out.find([W[2], W[5], W[8]])];
  return createTiles(geo, y, par, mul(inv(W), M));
}

/**
 * The points of a sheet, laid in the home frame part by part, as places about its middle, each part by the hexagon it lies on. The page's map (skin-map.js) lays a surface's back out from one seam,
 * one pair of pants after another, and with seven handles the last of them stand a hundredth off, and a little askew: the sheet's outline runs beside the seams it is to lie on, and the mesh
 * would be cut along both. The tile that stands there has the same motion, to the last digit.
 *   P       the places, three numbers a point: changed
 *   about   the motion from the home frame to the middle of the sheet
 *   part    for each point the number of the part it was laid with; laid: for each part { y, A }: its pair of pants, and the motion it was laid with
 */
export function laidByTiles(P, tiles, about, part, laid) {
  const { geo, list } = tiles, own = new Map();
  for (const [k, { y, A }] of laid) {
    const near = mul(about, A), { y: z, M } = list[tiles.find(unitPt(apply(near, geo.hex[y].centre)))];
    if (z === y && dist(apply(M, geo.hex[y].centre), unitPt(apply(near, geo.hex[y].centre))) < ASKEW) own.set(k, { M, back: inv(A), right: inverse(mul(inv(A), A)) });
  }
  for (let i = 0; i < part.length; i++) { const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], t = own.get(part[i]); P.set(unitPt(t ? apply(t.M, apply(t.right, apply(t.back, p))) : apply(about, p)), 3 * i); }
}
/** (Farther off than this it is not the tile that the part was laid on.) */
const ASKEW = 0.05;
/** The inverse of any three by three near to nought turned and nought moved. (A motion's own is hyp.js, inv; one that is a motion but for its last digits is put right by this, in two steps: in one, all of its long numbers would be lost in each other.) */
function inverse(A) {
  const cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], r = [A.slice(0, 3), A.slice(3, 6), A.slice(6, 9)], c = [cross(r[1], r[2]), cross(r[2], r[0]), cross(r[0], r[1])], d = r[0][0] * c[0][0] + r[0][1] * c[0][1] + r[0][2] * c[0][2];
  return [0, 1, 2].flatMap((k) => [c[0][k] / d, c[1][k] / d, c[2][k] / d]);
}

/**
 * Two edges of a painted sheet that are one stand no farther apart than BESIDE, as a share of the figure's size; and a motion of the pattern lays the one as near the other as ONTO, as a share of its
 * length, or as HAIR (at the outside of a wide figure's handle an edge as long as any other is a thousandth in the pattern).
 */
const BESIDE = 2e-3, ONTO = 0.02, HAIR = 3e-4;
/**
 * A painted sheet sewn as the pattern has it: for each point the first that is the same one of the surface. Two edges of the sheet are one where they stand by each other on the figure and a
 * motion of the pattern lays the one on the other, with their triangles on either side of it. (By where they stand alone it cannot be told. With a cusp or a funnel among the ends of the
 * surface the figure has the two copies of a handle's seam up to 7e-4 of its size apart; at the tip of a cusp there are many within a millionth of each other; and where a cross-cap passes
 * through itself, two that are not one stand at one place.) Points that are one are put at one place then, the middle between them.
 */
export function sewnAsLaid({ X, P, tri, size }, tiles) {
  const { geo, list } = tiles, n = X.length / 3, near = BESIDE * size, open = [], back = new Map(), grid = new Map(), one = Int32Array.from({ length: n }, (_, i) => i), top = (i) => { while (one[i] !== i) i = one[i] = one[one[i]]; return i; }, box = (p) => p.map((x) => Math.floor(x / near));
  let last = 0;
  sidesOver(tri, n).forEach((o, at) => {
    if (o >= 0) return;
    const j = at - (at % 3), v = [0, 1, 2].map((k) => tri[j + ((at + k) % 3)]), p = v.map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]), t = last = tiles.find(unitPt([0, 1, 2].map((k) => p[0][k] + p[1][k] + p[2][k])), last), { y, par, M } = list[t];
    if (!back.has(t)) back.set(t, inv(M));
    const mid = [0, 1, 2].map((k) => (X[3 * v[0] + k] + X[3 * v[1] + k]) / 2), key = box(mid).join();
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(open.length);
    open.push({ v, mid, y, par, q: p.map((x) => apply(back.get(t), x)), long: dist(p[0], p[1]), to: null });
  });
  /**
   * The motions from the hexagon y, par to the ones beside it, and to the ones beside those: [{ y, par, M }]. Over a mirror there is nothing; and a pair of pants with two cone points of order 2
   * is squeezed to a segment: the way leads through it, over the cut and round one of its points back to the hexagon it came from.
   */
  const steps = new Map(), stepsFrom = (y, par) => {
    if (!steps.has(2 * y + par)) {
      const out = [{ y, par, M: I3, c: geo.hex[y].centre, left: 2, long: 0 }];
      for (const s of out) for (const r of s.long < 6 ? geo.nb[s.y][s.par] : []) {
        const M = mul(s.M, r.M), c = apply(M, geo.hex[r.y].centre), left = geo.hex[r.y].flat ? s.left : s.left - 1;
        if (r.via.mirror === undefined && left >= 0 && !out.some((o) => o.y === r.y && o.par === r.par && o.left >= left && dist(o.c, c) < SAME_TILE)) out.push({ y: r.y, par: r.par, M, c, left, long: s.long + 1 });
      }
      steps.set(2 * y + par, out);
    }
    return steps.get(2 * y + par);
  };
  const side = ([a, b, c]) => (a[1] * b[2] - a[2] * b[1]) * c[0] + (a[2] * b[0] - a[0] * b[2]) * c[1] + (a[0] * b[1] - a[1] * b[0]) * c[2], off = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
  open.forEach((e, k) => {
    let least = Math.max(HAIR, ONTO * Math.min(1, e.long));
    const [x, y, z] = box(e.mid);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const o of grid.get(`${x + a},${y + b},${z + c}`) || []) {
      const f = open[o];
      if (o === k || off(e.mid, f.mid) > near) continue;
      for (const s of stepsFrom(e.y, e.par)) {
        if (s.y !== f.y || s.par !== f.par) continue;
        const q = f.q.map((p) => apply(s.M, p)), same = Math.max(dist(q[0], e.q[0]), dist(q[1], e.q[1])), turned = Math.max(dist(q[0], e.q[1]), dist(q[1], e.q[0])), d = Math.min(same, turned);
        if (d < least && side(e.q) * side(same < turned ? q : [q[1], q[0], q[2]]) < 0) { least = d; e.to = same < turned ? [f.v[0], f.v[1]] : [f.v[1], f.v[0]]; }
      }
    }
  });
  for (const { v, to } of open) if (to) for (const k of [0, 1]) { const a = top(v[k]), b = top(to[k]); one[Math.max(a, b)] = Math.min(a, b); }
  const many = new Int32Array(n), sum = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) { const t = (one[i] = top(i)); many[t]++; for (let k = 0; k < 3; k++) sum[3 * t + k] += X[3 * i + k]; }
  for (let i = 0; i < n; i++) if (many[one[i]] > 1) for (let k = 0; k < 3; k++) X[3 * i + k] = sum[3 * one[i] + k] / many[one[i]];
  return one;
}

/**
 * For each side of a triangle, by 3j + k from its corner k to the next, the side of the other triangle there, or −1 where there is none. n: how many points there are;
 * id: the number each goes by, if two of them can be one. (A splinter two of whose corners are one point has no sides.)
 */
export function sidesOver(tri, n, id = null) {
  const over = new Int32Array(tri.length).fill(-1), first = new Int32Array(n).fill(-1), next = new Int32Array(tri.length), name = (i) => (id ? id[tri[i]] : tri[i]), end = (i) => name(i % 3 === 2 ? i - 2 : i + 1);
  for (let i = 0; i < tri.length; i++) {
    const a = name(i), b = end(i), c = name(i - (i % 3) + ((i + 2) % 3));
    if (a === b || b === c || c === a) continue;
    // (the sides that begin at a point stand in a row; the one beyond runs the other way, but over the sewn edge of a cross-cap)
    let o = first[b];
    while (o >= 0 && !(over[o] < 0 && end(o) === a)) o = next[o];
    if (o < 0) for (o = first[a]; o >= 0 && !(over[o] < 0 && end(o) === b); ) o = next[o];
    if (o >= 0) { over[i] = o; over[o] = i; } else { next[i] = first[a]; first[a] = i; }
  }
  return over;
}
