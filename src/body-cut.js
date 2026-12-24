// body-cut.js — the closed body of a surface opened along the model's own cuts, with its pieces standing a little apart.
//
// His ask of Wed 23 Dec 2026, 22:45: "Right now, the Fenchel–Nielsen cut thing looks good, but it uses a different shape than default. Ideally, use the
// same shape, and the cut functionality works with it." A cut of the model is a closed geodesic, and on the body (body-map.js) it is a line of the mesh. The
// mesh is opened there: a white cuff on either side, as wide everywhere, and the pieces move apart with a thin gap between them. Closed again, it is the
// body to the last point.
//
// Pure: no DOM, no WebGL.
//
//   shownCuts(st)       -> [c, …]     the cuts that open: a handle's own and those he has made, as they are shown
//   cutBody(body, model, { cuts, gap, cuff }) -> cut
//        A body itself (placesOf(cut, model) gives its places at every step of a slider), made finer along the edges of the cuffs, with:
//          sides   for each cut its two sides: { c, s, y, i, key, rim, from, count, other }: the pants y and the end i of it, the end's name (tree.js, keyOf), and
//                  rim, the numbers of its points in order round the cut; the two rims of a cut list the same points of the body, and the last is joined to the first.
//                  (A cut round two cone points of order 2 is a slit, slitOf: one of its sides has no rim, and the other has `lips` too, for each point of its rim the one across)
//          tri     its triangles in order: first the print, then the cuff of each side, from triangle `from` on, `count` of them
//          print   how many triangles wear the print
//          hexagons  the triangles hexagon by hexagon, those of the print and then those of each cuff: [{ side (−1: the print), y, par, tile, from, count }]
//          band    for each triangle the side whose cuff it is of, or −1
//          open    how its points stand apart, all its cuts open (spreadOf)
//        It holds for as long as the same cuts are shown and fits(body, model): a Length and a Twist change nothing of it.
//   spreadOf(cut, { cuts, gap }) -> { D, pieces, pieceOf, piece, gap }     where the points go when these of its cuts are open
//        D       a vector for each point: it stands at X + apart·D, apart from 0 (closed) to 1
//        pieces  [{ pants, shift }], pieceOf: for each pair of pants the number of its piece, piece: for each triangle; gap: how wide the cuts open, every one as wide
//        With a part of its cuts the rest stay closed: so a new cut can open while those before it stand open already.
//   standAt(cut, spread, apart, out) -> out     the positions, three numbers a point
//   namesOn(cut, { eye, up })  -> [{ key, c, s, f, y, i, point, x, out }]   where each end's name stands: beside the point, and the way out from there. A point has a
//                          number of the cut body, so with standAt it goes with its piece; x is where it is on the closed body. eye, up: where the eye is, as two
//                          vectors square to each other; the home eye if nothing is said
//   numbersOn(cut, { eye })    -> [{ c, points, x, out }]    where each cut's number stands: on the two points of its rims nearest the eye
//   loopOn(body, model, [a, b]) -> { len, tri, at, x, n } | null     the closed curve that the page's Cut would cut along, about the ends a and b
//   hitOn(mesh, positions, from, way) -> { tri, at, t } | null       what a ray meets first
//   endAt(cut, tri, at) -> { piece, y, i, key, c, f, s, off }        the piece a point of the body belongs to, and the end of it that is nearest (off: how far)

import { apply, I3, inv, mcross, mdot, mul, tx, unitLn, unitPt } from './hyp.js';
import { findArc } from './carve.js';
import { keyOf, stepOf } from './tree.js';
import { createKnife, sidesOver } from './body-mesh.js';
import { createTiles, finish, inHexagons, isJoint, ON_LINE, SLIPPED, trueMotion } from './body-map.js';

/** How far the pieces stand apart, and how wide a cuff is: in radii of the body. */
export const GAP = 0.12, CUFF = 0.045;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const at3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];

/** A point nearer to the edge of a cuff than this share of its width is taken to be on it: no sliver is left there. */
const BY_EDGE = 0.006;

/** The cuts of the model that are shown, and part the body: with a pair of pants on either side. */
export const shownCuts = (st) => Object.keys(st.cuts).filter((c) => st.cuts[c].vis && isJoint(st.cuts[c])).map(Number);

// ---- the rims and their cuffs -------------------------------------------------------------------------------------------

/** The frame of a side: how far a place q of its hexagon (q in the hexagon's own frame) lies from the cut, and how far along it. par: is it the back hexagon? */
function sideFrame({ ref: { geo } }, { y, i }) {
  const { n, K, len } = geo.hex[y].end[i], k = inv(K);
  return {
    len,
    from: (q) => q[0] * n[0] + q[1] * n[1] - q[2] * n[2],
    along: (q, par) => { const s = Math.atanh((k[0] * q[0] + k[1] * q[1] + k[2] * q[2]) / (k[6] * q[0] + k[7] * q[1] + k[8] * q[2])) * (par ? -1 : 1); return s - len * Math.floor(s / len); },
  };
}
/** The points of the pants y, each once, with its place in its own hexagon: f(i, q, par). */
function eachPointOf(body, y, f) {
  const { tiles: { list }, triTile, tri, P } = body, seen = new Uint8Array(P.length / 3), back = new Map();
  for (let j = 0; j < triTile.length; j++) {
    const t = list[triTile[j]];
    if (t.y !== y) continue;
    if (!back.has(triTile[j])) back.set(triTile[j], inv(t.M));
    const M = back.get(triTile[j]);
    for (let k = 0; k < 3; k++) {
      const i = tri[3 * j + k];
      if (seen[i]) continue;
      seen[i] = 1;
      f(i, apply(M, [P[3 * i], P[3 * i + 1], P[3 * i + 2]]), t.par);
    }
  }
}
/** The points of a side's rim in order round the cut, each point of the body once: [{ i, s }]. every: called with each number that such a point has. */
function rimOf(body, side, every = null) {
  // (those that were put on the curve. After some long cuts the hexagons beside it agree no better than to a ten-thousandth on where that is, and there are other points as near)
  const { twin, on } = body, F = sideFrame(body, side), its = new Set(), rim = [], seen = new Set();
  on.forEach((c, i) => { if (c === side.c) its.add(twin[i]); });
  eachPointOf(body, side.y, (i, q, par) => {
    if (!its.has(twin[i]) || !(Math.abs(F.from(q)) < SLIPPED)) return;
    if (every) every(i);
    if (!seen.has(twin[i])) { seen.add(twin[i]); rim.push({ i, s: F.along(q, par) }); }
  });
  return rim.sort((a, b) => a.s - b.s);
}

/**
 * Two cone points of order 2 hold nothing of the surface between them and the cut round them: that pair of pants is squeezed to the segment from the one to the other, and the cut round it
 * is a slit there, with both its lips on the other side. So that side has all of the rim: along the one lip and back along the other, joined where they meet in the cone points.
 * node: what stays together when the cuts are open (cutBody).
 */
function slitOf(body, side, node) {
  const { twin, on } = body, F = sideFrame(body, side), its = new Set(), first = new Map(), rim = [], half = F.len / 2, end = (s) => Math.min(s, Math.abs(s - half), F.len - s) < 1e-6 * F.len;
  on.forEach((c, i) => { if (c === side.c) its.add(twin[i]); });
  eachPointOf(body, side.y, (i, q, par) => {
    if (!its.has(twin[i]) || !(Math.abs(F.from(q)) < SLIPPED)) return;
    const s = F.along(q, par), lip = `${end(s) ? '' : par}:${twin[i]}`;
    if (!first.has(lip)) { first.set(lip, i); rim.push({ i, s: end(s) && F.len - s < half / 2 ? 0 : s, par }); }
    node[i] = first.get(lip);
  });
  rim.sort((a, b) => a.s - b.s);
  side.rim = rim.map(({ i }) => i);
  side.lips = rim.map(({ i, par }) => first.get(`${1 - par}:${twin[i]}`) ?? i);
}

/**
 * How far the points of the body lie from the nearest rim of the sides, in space, as far as a cuff goes: { d, whose }, for each point by its `node`, Infinity beyond.
 * From every rim on over the triangles, on its own side of the cut and over the curves that are not cut, as far as the next rim: so a cuff goes over a hidden
 * curve that runs beside it, and two cuffs that meet are one.
 */
function fromRims({ n, tri, X }, node, sides, wide) {
  // the triangles about each point
  const start = new Int32Array(n + 1), about = new Int32Array(tri.length), d = new Float64Array(n).fill(Infinity), whose = new Int8Array(n).fill(-1);
  for (let j = 0; j < tri.length; j++) start[node[tri[j]] + 1]++;
  for (let v = 0; v < n; v++) start[v + 1] += start[v];
  const fill = start.slice();
  for (let j = 0; j < tri.length; j++) about[fill[node[tri[j]]]++] = j - (j % 3);
  const own = new Float64Array(n).fill(Infinity), at = new Int32Array(n);
  sides.forEach(({ rim }, side) => {
    const m = rim.length, R = Float64Array.from(rim.flatMap((i) => at3(X, i)));
    /** The way from the point v to the rim, looked for from its k-th point on; sets `spot`, the point of the rim it is nearest to. */
    let spot = 0;
    const near = (v, k) => {
      const x = X[3 * v], y = X[3 * v + 1], z = X[3 * v + 2], far = (q) => { const a = 3 * (((q % m) + m) % m); return (x - R[a]) ** 2 + (y - R[a + 1]) ** 2 + (z - R[a + 2]) ** 2; };
      let best = Infinity;
      for (const way of [1, -1]) for (let q = 0, e = far(k); q < m; q++) { const g = far(k + way); if (!(g < e)) break; e = g; k += way; }
      for (let q = -4; q < 4; q++) {
        const a = 3 * ((((k + q) % m) + m) % m), b = 3 * ((((k + q + 1) % m) + m) % m), u = R[b] - R[a], t = R[b + 1] - R[a + 1], w = R[b + 2] - R[a + 2], p = x - R[a], r = y - R[a + 1], c = z - R[a + 2];
        const f = Math.max(0, Math.min(1, (p * u + r * t + c * w) / (u * u + t * t + w * w || 1)));
        best = Math.min(best, (p - f * u) ** 2 + (r - f * t) ** 2 + (c - f * w) ** 2);
      }
      spot = ((k % m) + m) % m;
      return Math.sqrt(best);
    };
    const todo = rim.map((i, k) => { own[node[i]] = 0; at[node[i]] = k; return node[i]; });
    for (const v of todo) {
      if (own[v] > wide) continue;
      for (let q = start[v]; q < start[v + 1]; q++) for (let c = 0; c < 3; c++) {
        const w = node[tri[about[q] + c]];
        // (met before from the same part of the rim: nothing new. A curve can come back close to itself)
        if (w === v || (own[w] < Infinity && Math.min(Math.abs(at[w] - at[v]), m - Math.abs(at[w] - at[v])) < 6)) continue;
        const e = near(w, at[v]);
        if (e < own[w] - 1e-12) { own[w] = e; at[w] = spot; todo.push(w); }
      }
    }
    for (const v of todo) { if (own[v] < d[v]) { d[v] = own[v]; whose[v] = side; } own[v] = Infinity; }
  });
  return { d, whose };
}

export function cutBody(body, model, { cuts = shownCuts(model.st), gap = GAP, cuff = CUFF } = {}) {
  const { tiles, ref: { st, geo }, base, twin } = body, wide = cuff * base.size, knife = createKnife(body), triTile = Array.from(body.triTile);
  const sides = cuts.flatMap((c) => geo.sides[c].map(({ y, i }, s) => ({ c: Number(c), s, y, i, key: keyOf(st.pants[y][i]) })));
  // the two rims of a cut, point for point; and what stays together when the cuts are open: a point of one is another on either side of it (its `node`)
  const node = Int32Array.from(twin);
  for (let k = 0; k < sides.length; k += 2) {
    sides[k].other = k + 1; sides[k + 1].other = k;
    const lone = [sides[k], sides[k + 1]].find(({ y }) => geo.hex[y].flat);
    if (lone) { lone.rim = []; slitOf(body, sides[lone.other], node); continue; }
    const [a, b] = [sides[k], sides[k + 1]].map((side) => { const first = new Map(); return rimOf(body, side, (i) => { if (!first.has(twin[i])) first.set(twin[i], i); node[i] = first.get(twin[i]); }); }), to = new Map(b.map(({ i }) => [twin[i], i])), both = a.filter(({ i }) => to.has(twin[i]));
    sides[k].rim = both.map(({ i }) => i); sides[k + 1].rim = both.map(({ i }) => to.get(twin[i]));
  }
  // (what is not to be drawn onto the edge of a cuff: the points of the sheet's own edges, which are there twice, and those on a hexagon's sides)
  const many = new Uint8Array(body.n);
  for (const t of twin) many[t] = Math.min(2, many[t] + 1);
  for (let i = 0; i < body.n; i++) { let zero = 0; for (let k = 0; k < 6; k++) if (body.W[6 * i + k] < 1e-9) zero++; if (many[twin[i]] > 1 || zero > body.polys[tiles.list[body.tile[i]].y].nought) knife.hold(i); }
  // the cuffs: the mesh is cut along the line that keeps the same way from the rims, and what lies between is theirs
  const { d, whose } = fromRims(body, node, sides, wide), f = knife.each((i) => { const x = d[node[i]] - wide; return !(x < Infinity) ? 1 : Math.abs(x) < BY_EDGE * wide ? 0 : x; });
  for (const j of knife.cut(f)) triTile.push(triTile[j]);
  const { tri } = knife, band = triTile.map((_, j) => {
    let side = -1, least = Infinity;
    for (let k = 0; k < 3; k++) { const i = tri[3 * j + k]; if (f.a[i] > 0) return -1; if (i < body.n && d[node[i]] < least) { least = d[node[i]]; side = whose[node[i]]; } }
    return side;
  });
  const cut = finish(knife, triTile, body);
  // the print first, then cuff by cuff, and each of them hexagon by hexagon
  const hexagon = triTile.map((t) => 2 * tiles.list[t].y + tiles.list[t].par), order = Array.from(band.keys()).sort((a, b) => band[a] - band[b] || hexagon[a] - hexagon[b] || a - b);
  cut.tri = Uint32Array.from(order.flatMap((j) => [cut.tri[3 * j], cut.tri[3 * j + 1], cut.tri[3 * j + 2]]));
  cut.triTile = Uint16Array.from(order, (j) => triTile[j]);
  cut.band = Int8Array.from(order, (j) => band[j]);
  cut.print = band.filter((b) => b < 0).length;
  cut.hexagons = [];
  order.forEach((j, k) => {
    const last = cut.hexagons.at(-1);
    if (last && last.side === band[j] && 2 * last.y + last.par === hexagon[j]) last.count++; else cut.hexagons.push({ side: band[j], y: hexagon[j] >> 1, par: hexagon[j] & 1, tile: triTile[j], from: k, count: 1 });
  });
  let from = cut.print;
  sides.forEach((side, k) => { side.from = from; side.count = band.filter((b) => b === k).length; from += side.count; });
  cut.cuts = cuts.map(Number); cut.sides = sides; cut.gap = gap;
  cut.open = spreadOf(cut);
  return cut;
}

// ---- the pieces apart ---------------------------------------------------------------------------------------------------

/** The bend beside a cut reaches no farther from it than this, in the pattern. */
const BEND = 2.2;

/** So many places along a cut have a way of their own out of it. */
const PLACES = 96;
/** Over so much of the body's size those ways are evened out along the cut: a rim that winds a little opens straight. */
const EVENED = 0.07;
/**
 * Which way a cut opens at each place along it: in the body's own surface, square to the cut, from its side 0 to its side 1. -> { ways: PLACES unit vectors, len }. (A handle's own
 * cut goes round a tube and opens along that. One that he makes may go over the body, in at one hole and out at another, and then no one way is square to all of it. A slit opens
 * like a mouth, most in its middle)
 */
function courseOf(cut, k, near, Q) {
  if (!cut.sides[k].rim.length) k = cut.sides[k].other;
  const { X, N, tile, sides, ref: { geo }, tiles: { list }, base: { size } } = cut, { rim, c, y, i } = sides[k], m = rim.length, { len } = geo.hex[y].end[i], ways = new Float64Array(3 * PLACES), sum = new Float64Array(PLACES), step = Math.max(1, Math.round(m / 60));
  let round = 0;
  rim.forEach((p, j) => {
    const a = rim[(j + m - step) % m], b = rim[(j + step) % m], n = at3(N, p), t = sub(at3(X, b), at3(X, a)), way = unit(cross(n, t)), s = alongOf(near.get(2 * list[tile[p]].y + list[tile[p]].par), Q, p);
    round += Math.sqrt(dot(sub(at3(X, rim[(j + 1) % m]), at3(X, p)), sub(at3(X, rim[(j + 1) % m]), at3(X, p))));
    if (s === null) return;
    const at = PLACES * (s / len - Math.floor(s / len)), q = Math.floor(at) % PLACES, u = at - Math.floor(at), z = (q + 1) % PLACES;
    for (let r = 0; r < 3; r++) { ways[3 * q + r] += (1 - u) * way[r]; ways[3 * z + r] += u * way[r]; }
    sum[q] += 1 - u; sum[z] += u;
  });
  // (a place with no point of the rim near it takes after its neighbours)
  for (let left = PLACES; left > 0 && sum.some((x) => !(x > 1e-6)); left--) for (let q = 0; q < PLACES; q++) if (!(sum[q] > 1e-6)) for (const z of [(q + PLACES - 1) % PLACES, (q + 1) % PLACES]) if (sum[z] > 1e-6) { for (let r = 0; r < 3; r++) ways[3 * q + r] += ways[3 * z + r] / sum[z]; sum[q] += 1; }
  for (let times = Math.min(60, Math.ceil(2 * ((EVENED * size * PLACES) / (round || 1)) ** 2)); times >= 0; times--) {
    const was = ways.slice();
    for (let q = 0; q < PLACES; q++) {
      const v = [0, 1, 2].map((r) => was[3 * ((q + PLACES - 1) % PLACES) + r] + 2 * was[3 * q + r] + was[3 * ((q + 1) % PLACES) + r]), l = Math.hypot(...v) || 1;
      for (let r = 0; r < 3; r++) ways[3 * q + r] = v[r] / l;
    }
  }
  // (which way it is: from the rim into the cuff of side 1)
  const { tri } = cut, slit = !!sides[k].lips, to = slit ? sides[k] : sides[k + 1], on = new Set(to.rim), first = new Map(to.rim.map((p, j) => [p, j]));
  let side = 0;
  for (let j = to.from; j < to.from + to.count; j++) {
    const v = [tri[3 * j], tri[3 * j + 1], tri[3 * j + 2]], r = v.filter((p) => on.has(p));
    if (r.length !== 2) continue;
    const s = alongOf(near.get(2 * list[tile[rim[first.get(r[0])]]].y + list[tile[rim[first.get(r[0])]]].par), Q, rim[first.get(r[0])]), q = 3 * (Math.floor(PLACES * ((s ?? 0) / len - Math.floor((s ?? 0) / len))) % PLACES);
    side += dot(sub(at3(X, v.find((p) => !on.has(p))), at3(X, r[0])), [ways[q], ways[q + 1], ways[q + 2]]);
  }
  if ((side < 0) !== slit) for (let q = 0; q < ways.length; q++) ways[q] = -ways[q];
  if (slit) for (let q = 0; q < ways.length; q++) ways[q] *= Math.sqrt(Math.abs(Math.sin((2 * Math.PI * Math.floor(q / 3)) / PLACES)));
  return { c, len, ways, slit };
}
/** How far along the cut the point i of the body lies, one of its rim: by the copy of the cut that it is on. */
function alongOf(lines, Q, i) {
  let s = null, least = Infinity;
  for (const [n, , F] of lines ?? []) { const d = Math.abs(Q[3 * i] * n[0] + Q[3 * i + 1] * n[1] - Q[3 * i + 2] * n[2]); if (d < least) { least = d; s = footOf(F, Q, i); } }
  return s;
}
/** Where on the line whose frame F takes it to the x axis the foot of the point i is. */
const footOf = (F, Q, i) => { const x = Q[3 * i], y = Q[3 * i + 1], z = Q[3 * i + 2]; return Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, (F[0] * x + F[1] * y + F[2] * z) / (F[6] * x + F[7] * y + F[8] * z)))); };

/** Every copy of the cut c that comes near a hexagon: for each hexagon, front or back, by 2y + par, a list of [n, way, F] in its own frame: n points to the cut's side 1, way says on which side the hexagon lies, and F takes the copy to the x axis, along which it goes. */
function copiesNear({ ref: { geo } }, c, reach) {
  // (a slit is told from the side that is there: slitOf. A turn about one of its cone points lays its line on itself the other way round)
  const slit = geo.sides[c].some((o) => geo.hex[o.y].flat), { y, i } = geo.sides[c].find((o) => !geo.hex[o.y].flat), E = geo.hex[y].end[i], out = new Map(), n0 = E.n.map((v) => -v), k = inv(E.K), tiles = createTiles(geo, y), corners = [];
  // all that lies near the one copy, for one length of it: every hexagon near any copy is one of these, moved by the pattern
  const edge = (t) => {
    const { y: z, M } = tiles.list[t], pts = (corners[z] ??= geo.hex[z].flat ? geo.hex[z].end.filter((e) => e.kind === 'cone').map((e) => e.P) : cornersOf(geo.hex[z]));
    let near = Infinity, lo = Infinity, hi = -Infinity;
    for (const p of pts) { const q = apply(M, p), z1 = apply(k, q), s = Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, z1[0] / z1[2]))); near = Math.min(near, Math.abs(Math.asinh(mdot(q, n0)))); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    return { near, lo, hi };
  };
  const todo = [0], seen = new Set(todo);
  for (let a = 0; a < todo.length && a < 4000; a++) {
    const { near, lo, hi } = edge(todo[a]);
    if (near > reach || lo > 0.51 * E.len || hi < -0.51 * E.len) continue;
    const { y: z, par, M } = tiles.list[todo[a]], key = 2 * z + par, n = apply(inv(M), n0);
    if (!out.has(key)) out.set(key, []);
    if (!out.get(key).some(([m]) => [1, -1].some((w) => (w > 0 || slit) && Math.abs(m[0] - w * n[0]) + Math.abs(m[1] - w * n[1]) + Math.abs(m[2] - w * n[2]) < 1e-6 * (1 + Math.abs(n[2]))))) out.get(key).push([n, mdot(geo.hex[z].centre, n) > 0 ? 1 : -1, mul(k, M)]);
    for (const { id } of tiles.next(todo[a])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  return out;
}
/** Every point of the body in the frame of its own hexagon, as the reference has it. */
function inOwnFrames({ P, n, tile, tiles: { list } }) {
  const Q = new Float64Array(3 * n), back = [];
  for (let i = 0; i < n; i++) {
    const M = (back[tile[i]] ??= inv(list[tile[i]].M)), x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    for (let k = 0; k < 3; k++) Q[3 * i + k] = M[3 * k] * x + M[3 * k + 1] * y + M[3 * k + 2] * z;
  }
  return Q;
}
/** Points all round a hexagon: its corners and some along its sides. */
function cornersOf(H) {
  const sides = H.sides.filter((s) => s.chord === undefined), pts = [], meet = (a, b) => { const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])], q = -mdot(c, c), r = (c[2] < 0 ? -1 : 1) / Math.sqrt(Math.max(1e-300, q)); return c.map((v) => v * r); };
  const corner = sides.map((s, k) => meet(sides[(k + sides.length - 1) % sides.length].n, s.n)).filter((p) => p.every(Number.isFinite) && p[2] < 1e6);
  corner.forEach((p, k) => { const q = corner[(k + 1) % corner.length]; for (let t = 0; t < 8; t++) { const u = p.map((v, j) => (1 - t / 8) * v + (t / 8) * q[j]), l = Math.sqrt(Math.max(1e-300, -mdot(u, u))); pts.push(u.map((v) => v / l)); } });
  return pts;
}

/** The unknowns x of G x = b (the last column), by Gauss: G is small, and not singular. */
function solve(G) {
  const n = G.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(G[r][i]) > Math.abs(G[p][i])) p = r;
    [G[i], G[p]] = [G[p], G[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const k = G[r][i] / G[i][i]; if (k) for (let q = i; q <= n; q++) G[r][q] -= k * G[i][q]; }
  }
  return G.map((r, i) => r[n] / r[i]);
}

/** How much a cut minds that its two pieces slip along each other, beside how much it minds that its gap is not as wide as the rest. */
const SLIP = 0.03;

export function spreadOf(cut, { cuts = cut.cuts, gap = cut.gap } = {}) {
  const { ref: { st, geo }, tiles: { list }, sides, base, n, tile, P } = cut, wide = gap * base.size, open = new Set(cuts.map(Number)), pieceOf = st.pants.map(() => -1), pieces = [], D = new Float64Array(3 * n);
  for (let y = 0; y < pieceOf.length; y++) {
    if (pieceOf[y] >= 0) continue;
    const pants = [y];
    pieceOf[y] = pieces.length;
    for (const z of pants) for (const e of st.pants[z]) if (e.c !== undefined && isJoint(st.cuts[e.c]) && !open.has(Number(e.c))) for (const o of geo.sides[e.c]) if (pieceOf[o.y] < 0) { pieceOf[o.y] = pieces.length; pants.push(o.y); }
    pieces.push({ pants, shift: [0, 0, 0] });
  }
  cut.courses ??= new Map();
  if (open.size) cut.own ??= inOwnFrames(cut);
  const Q = cut.own, courses = sides.flatMap((side, k) => {
    if (side.s !== 0 || !open.has(side.c) || !(side.rim.length || sides[side.other].rim.length)) return [];
    if (!cut.courses.has(side.c)) { const near = copiesNear(cut, side.c, BEND); cut.courses.set(side.c, { ...courseOf(cut, k, near, Q), near }); }
    const course = cut.courses.get(side.c), its = pieceOf[side.rim.length ? side.y : sides[side.other].y];
    return [{ ...course, A: course.slit ? its : pieceOf[side.y], B: course.slit ? its : pieceOf[sides[side.other].y] }];
  });
  // the pieces: each moves as one, so that every cut between two of them opens by the gap, as near as may be, all along it
  const m = pieces.length;
  if (m > 1) {
    const G = Array.from({ length: 3 * m }, () => new Float64Array(3 * m + 1));
    for (const { A, B, ways } of courses) {
      if (A === B) continue;
      for (let i = 0; i < 3; i++) {
        const mean = [0, 0, 0];
        let all = 0;
        for (let q = 0; q < PLACES; q++) { for (let j = 0; j < 3; j++) mean[j] += (ways[3 * q + i] * ways[3 * q + j]) / PLACES; all += ways[3 * q + i] / PLACES; }
        for (let j = 0; j < 3; j++) { const w = (1 - SLIP) * mean[j] + (i === j ? SLIP : 0); G[3 * A + i][3 * A + j] += w; G[3 * B + i][3 * B + j] += w; G[3 * A + i][3 * B + j] -= w; G[3 * B + i][3 * A + j] -= w; }
        G[3 * B + i][3 * m] += wide * all; G[3 * A + i][3 * m] -= wide * all;
      }
    }
    // (together they stay where they are: the least push toward the middle)
    for (let i = 0; i < 3 * m; i++) G[i][i] += 1e-5;
    const S = solve(G);
    pieces.forEach((p, k) => { p.shift = [S[3 * k], S[3 * k + 1], S[3 * k + 2]]; });
  }
  for (let i = 0; i < n; i++) { const s = pieces[pieceOf[list[tile[i]].y]].shift; D[3 * i] = s[0]; D[3 * i + 1] = s[1]; D[3 * i + 2] = s[2]; }
  // a cut with one piece on both sides, a handle's own as he meets it first: the two ends bend away from each other, less and less with the way from the cut. And so
  // where the pieces as they stand open a cut by more or by less than the others, or aslant (Klein's four), or not at all, on the far side of a cut that is no plane curve:
  // every cut opens by the gap, and straight, all along it
  for (const { len, ways, near, A, B } of courses) {
    const more = Float64Array.from(ways, (w, q) => (wide * w - pieces[B].shift[q % 3] + pieces[A].shift[q % 3]) / 2);
    if (!more.some((x) => Math.abs(x) > 5e-4 * wide)) continue;
    // (as far as half the way to its next copy, and beyond: the bends of two copies add up; at the copy itself the other's has died away)
    let room = BEND;
    for (const l of near.values()) for (let a = 0; a < l.length; a++) for (let b = 0; b < a; b++) { const x = Math.abs(mdot(l[a][0], l[b][0])); if (x > 1 + 1e-6) room = Math.min(room, 0.95 * Math.acosh(x)); }
    const beside = list.map((t) => near.get(2 * t.y + t.par)), far = Math.sinh(room);
    for (let i = 0; i < n; i++) {
      const lines = beside[tile[i]];
      if (!lines) continue;
      for (let k = 0; k < lines.length; k++) {
        const line = lines[k][0], d = Math.abs(Q[3 * i] * line[0] + Q[3 * i + 1] * line[1] - Q[3 * i + 2] * line[2]);
        if (!(d < far)) continue;
        const r = Math.asinh(d) / room, w = lines[k][1] * (1 - r * r * (3 - 2 * r)), s = footOf(lines[k][2], Q, i) / len, at = PLACES * (s - Math.floor(s)), q = Math.floor(at) % PLACES, u = at - Math.floor(at), z = (q + 1) % PLACES;
        for (let j = 0; j < 3; j++) D[3 * i + j] += w * ((1 - u) * more[3 * q + j] + u * more[3 * z + j]);
      }
    }
  }
  return { D, pieces, pieceOf, piece: Uint8Array.from(cut.triTile, (t) => pieceOf[list[t].y]), gap: wide };
}

export function standAt({ X }, { D }, apart, out = new Float32Array(X.length)) {
  for (let i = 0; i < X.length; i++) out[i] = X[i] + apart * D[i];
  return out;
}

// ---- names, numbers, and what a point belongs to ------------------------------------------------------------------------

/** The rim of any end of the surface that has one (a mirror, a cross-cap, a funnel's waist), or the point it ends in: the points' numbers. */
function pointsOfEnd(cut, y, i) {
  const { ref: { geo } } = cut, E = geo.hex[y].end[i], out = [];
  if (E.kind === 'cuff') return rimOf(cut, { y, i }).map((p) => p.i);
  let best = -1, least = Infinity;
  // (one that is squeezed to a segment has no points of its own: its cone points are at the ends of the slit, slitOf, and are its neighbour's)
  const own = geo.hex[y].flat ? geo.nb[y][0].find((r) => !geo.hex[r.y].flat) : null, P = own ? apply(inv(own.M), E.P) : E.P;
  eachPointOf(cut, own ? own.y : y, (k, q, par) => { if (own && par !== own.par) return; const d = E.kind === 'cusp' ? -q[2] : -mdot(q, P); if (d < least) { least = d; best = k; } });
  if (best >= 0) out.push(best);
  return out;
}

/** What an eye sees of the body with its pieces apart, coarsely: is there any of it before or behind the place x? */
function shadowOf({ X, n, tri, base: { middle, size }, open: { D } }, eye, up) {
  const CELLS = 128, wide = (2.8 * size) / CELLS, right = cross(up, eye), seen = new Uint8Array(CELLS * CELLS), U = new Float64Array(n), V = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = X[3 * i] + D[3 * i] - middle[0], y = X[3 * i + 1] + D[3 * i + 1] - middle[1], z = X[3 * i + 2] + D[3 * i + 2] - middle[2];
    U[i] = (x * right[0] + y * right[1] + z * right[2]) / wide + CELLS / 2; V[i] = (x * up[0] + y * up[1] + z * up[2]) / wide + CELLS / 2;
  }
  for (let j = 0; j < tri.length; j += 3) {
    const a = tri[j], b = tri[j + 1], c = tri[j + 2], ax = U[a], ay = V[a], bx = U[b], by = V[b], cx = U[c], cy = V[c], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    // (the side that the eye sees is enough)
    if (area > 0) continue;
    const x1 = Math.min(CELLS - 1, Math.max(ax, bx, cx)), y1 = Math.min(CELLS - 1, Math.max(ay, by, cy));
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= x1; x++) {
      const p = x + 0.5, q = y + 0.5;
      if ((bx - ax) * (q - ay) - (by - ay) * (p - ax) <= 0 && (cx - bx) * (q - by) - (cy - by) * (p - bx) <= 0 && (ax - cx) * (q - cy) - (ay - cy) * (p - cx) <= 0) seen[y * CELLS + x] = 1;
    }
  }
  return (p) => { const d = sub(p, middle), x = Math.floor(dot(d, right) / wide + CELLS / 2), y = Math.floor(dot(d, up) / wide + CELLS / 2); return x >= 0 && y >= 0 && x < CELLS && y < CELLS && seen[y * CELLS + x] === 1; };
}
/** How far from its rim a name stands, and how near two names of different cuts may come to each other in the eye's view, in radii of the body. */
const BY_NAME = 0.09, CROWDED = 0.22;

/**
 * Beside the rim, where the eye sees none of the body behind the name: outside its outline, or in a hole; and if there are several such places, one that is far
 * from the names of the other cuts, and from the middle. The two names of a cut stand at one point of it, each on its own side of the gap.
 */
export function namesOn(cut, { eye, up } = cut.base) {
  const { ref: { st }, base: { middle, size }, open: { D }, X, N, sides } = cut, covers = shadowOf(cut, eye, up), flat = (x) => { const a = dot(x, eye); return x.map((v, q) => v - a * eye[q]); }, things = [], seen = new Set();
  // a cut has two ends there, and any other end of the surface is by itself
  sides.forEach((side) => { if (side.s === 0) things.push([side, sides[side.other]]); });
  st.pants.forEach((p, y) => p.forEach((e, i) => {
    const key = keyOf(e);
    // (a cut that is not shown has no ends)
    if (e.twin || e.k !== undefined || (e.c !== undefined && isJoint(st.cuts[e.c])) || seen.has(key)) return;
    seen.add(key);
    things.push([{ key, c: e.c, s: e.s, f: e.f, y, i, rim: pointsOfEnd(cut, y, i) }]);
  }));
  /** The way out from the k-th point of a rim: away from the body, and to the side's own piece. */
  const outOf = (x, k) => { const n = at3(N, x.rim[k]); return x.count === undefined ? n : unit(inward(cut, x, k).map((t, q) => n[q] + 0.8 * t)); };
  const spot = (x, k) => { const v = x.rim[k], o = outOf(x, k); return [0, 1, 2].map((q) => X[3 * v + q] + D[3 * v + q] + BY_NAME * size * o[q]); };
  // for each point of the rim how good a place it is, but for the names of the others, and where its names stand in the eye's view
  const choices = things.map((ends) => ends[0].rim.map((v, k) => {
    const d = sub(at3(X, v), middle), spots = ends.map((x) => spot(x, k));
    return { good: Math.hypot(...flat(d)) + 1e-3 * dot(d, eye) + 10 * size * spots.filter((p) => !covers(p)).length, spots: spots.map(flat) };
  }));
  // (each chooses with the others where they are; after a time or two none moves any more)
  const at = things.map(() => -1), names = things.map(() => []);
  for (let round = 0; round < 3; round++) choices.forEach((places, t) => {
    const others = names.filter((_, o) => o !== t).flat();
    let best = -1, most = -Infinity;
    places.forEach(({ good, spots }, k) => { for (const p of spots) for (const o of others) good -= 10 * Math.max(0, CROWDED * size - Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2])); if (good > most) { most = good; best = k; } });
    at[t] = best;
    names[t] = best < 0 ? [] : places[best].spots;
  });
  return things.flatMap((ends, t) => (at[t] < 0 ? [] : ends.map((x) => ({ key: x.key, c: x.c, s: x.s, f: x.f, y: x.y, i: x.i, point: x.rim[at[t]], x: at3(X, x.rim[at[t]]), out: outOf(x, at[t]) }))));
}
/** The way from the rim into the side's own piece, along the body, at the k-th of its points. */
function inward({ X, N }, { rim, s, lips }, k) {
  const m = rim.length, a = at3(X, rim[(k + m - 1) % m]), b = at3(X, rim[(k + 1) % m]), t = unit(sub(b, a)), n = at3(N, rim[k]);
  // (a rim is told in the order of side 0, which has its pants on the left of it, seen from outside; the page's body is seen from inside by its pattern)
  const w = unit(cross(n, t));
  return s === 0 || lips ? w.map((v) => -v) : w;
}

export function numbersOn(cut, { eye } = cut.base) {
  const { base: { middle }, X, N, sides } = cut;
  return sides.filter((x) => x.s === 0 && (x.rim.length || sides[x.other].rim.length)).map((x) => {
    const side = x.rim.length ? x : sides[x.other];
    let best = 0, most = -Infinity;
    // (a slit's in the middle of it: its ends are cone points, which have names of their own)
    const ends = side.lips ? side.rim.filter((v, k) => side.lips[k] === v).map((v) => at3(X, v)) : [];
    side.rim.forEach((v, k) => { const x = at3(X, v), d = ends.length ? Math.min(...ends.map((e) => Math.hypot(...sub(x, e)))) : dot(sub(x, middle), eye) + 0.2 * Math.min(0, dot(at3(N, v), eye)); if (d > most) { most = d; best = k; } });
    const points = [side.rim[best], (side.lips ?? sides[side.other].rim)[best]];
    return { c: side.c, points, x: at3(X, points[0]), out: at3(N, points[0]) };
  });
}

/** positions: where the points stand (standAt); from, way: the ray. -> the first triangle it meets, `at` the shares of its corners there, t how far along. */
export function hitOn({ tri }, positions, from, way) {
  let best = null, least = Infinity;
  for (let j = 0; j < tri.length; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2], ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const e1x = positions[b] - ax, e1y = positions[b + 1] - ay, e1z = positions[b + 2] - az, e2x = positions[c] - ax, e2y = positions[c + 1] - ay, e2z = positions[c + 2] - az;
    const px = way[1] * e2z - way[2] * e2y, py = way[2] * e2x - way[0] * e2z, pz = way[0] * e2y - way[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-18) continue;
    const sx = from[0] - ax, sy = from[1] - ay, sz = from[2] - az, u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (way[0] * qx + way[1] * qy + way[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (t > 0 && t < least) { least = t; best = { tri: j / 3, at: [1 - u - v, u, v], t }; }
  }
  return best;
}

export function endAt(cut, j, at) {
  const { tiles: { list }, triTile, tri, P, ref: { st, geo } } = cut, t = list[triTile[j]], v = [0, 1, 2].map((k) => 3 * tri[3 * j + k]), H = geo.hex[t.y];
  const p = [0, 1, 2].map((k) => at[0] * P[v[0] + k] + at[1] * P[v[1] + k] + at[2] * P[v[2] + k]), l = Math.sqrt(-mdot(p, p)), q = apply(inv(t.M), p.map((x) => x / l));
  let best = 0, least = Infinity;
  H.end.forEach((E, i) => { const d = E.kind === 'cuff' ? Math.abs(Math.asinh(mdot(q, E.n))) : E.kind === 'cusp' ? Math.max(0, 3 - Math.acosh(Math.max(1, q[2]))) : Math.acosh(Math.max(1, -mdot(q, E.P))); if (d < least) { least = d; best = i; } });
  const e = st.pants[t.y][best], side = cut.sides && cut.sides.find((x) => x.y === t.y && x.i === best), lone = e.c === undefined ? null : geo.nb[t.y][t.par].find((r) => geo.hex[r.y].flat && geo.sides[e.c].some((o) => o.y === r.y));
  // (beside a slit it is one of its cone points)
  if (lone) {
    let its = null;
    geo.hex[lone.y].end.forEach((E, i) => { if (E.kind !== 'cone') return; const d = Math.acosh(Math.max(1, -mdot(q, apply(lone.M, E.P)))); if (!its || d < its.off) its = { i, off: d }; });
    if (its) { const { f: feature } = st.pants[lone.y][its.i]; return { piece: cut.open ? cut.open.pieceOf[t.y] : 0, y: lone.y, i: its.i, key: keyOf(st.pants[lone.y][its.i]), c: undefined, f: feature, s: undefined, off: its.off }; }
  }
  return { piece: cut.open ? cut.open.pieceOf[t.y] : 0, y: t.y, i: best, key: keyOf(e), c: e.c, f: e.f, s: side ? side.s : e.s, off: least };
}

// ---- the loop about two ends --------------------------------------------------------------------------------------------

/** For each body the sides of its triangles, over its sewn edges and its cuts too (sidesOver): kept with its triangles. */
const overOf = new WeakMap(), over = ({ tri, twin, n }) => { if (!overOf.has(tri)) overOf.set(tri, sidesOver(tri, n, twin)); return overOf.get(tri); };
/**
 * The hexagons that a side of the hexagon y, par can lead to: [{ y, par, M, steps }], M where it stands beside this one, steps the way there. Mostly it is one step; but
 * a pair of pants with two cone points of order 2 is squeezed to a segment and holds nothing of the print, and the way goes on through it.
 */
function beyondOf(geo, y, par) {
  const out = [], todo = [{ y, par, M: I3, steps: [] }];
  for (const a of todo) for (const r of geo.nb[a.y][a.par]) {
    const b = { y: r.y, par: r.par, M: mul(a.M, r.M), steps: [...a.steps, { y: a.y, par: a.par, via: r.via }] };
    if (!geo.hex[r.y].flat) out.push(b); else if (b.steps.length < 5) todo.push(b);
  }
  return out;
}
/**
 * The loop is drawn so far to the left of its line. A line that he may cut along can be a curve the mesh is cut along already, a hidden cut or a seam: its points
 * are then a hair to either side of the line, or on it, and beside it (farther than ON_LINE) every one of them is on the same side. After some long cuts the hexagons on
 * its two sides may have the curve itself a ten-thousandth apart, and a line between them lies in neither: then it is drawn farther out, which nobody sees.
 */
const BESIDE = [2.3 * ON_LINE, 30 * ON_LINE, 300 * ON_LINE];
/**
 * So well the two sides of a seam or of a cut agree at least on where it lies, in the pattern. (The page's Cut may move the pattern by a ten-thousandth near the middle
 * of the picture, carve.js, SLIP_MAX, and by more farther out; after three long cuts the sides of a body that he has cut stood a thousandth apart, which nobody sees)
 */
const AGREE = 0.02;
/** The loop may begin so far from where its two ends are nearest each other. */
const NEAR = 0.05;
/**
 * The line of the loop, once more: the axis of the motion that goes round the one end and then round the other. findArc has it by the two points where the ends are
 * nearest each other, right to a millionth; and what is wrong with a line grows with the exponential of the way along it: a turn 9 long came back half a radius of
 * the body from where it began. In the frame of the arc, where nothing is far.
 */
function lineOf({ geo, loc: { K, len, lifts } }) {
  const [a, b] = lifts.map(({ tile: { y, M }, i }) => mul(mul(M, geo.hex[y].gen[i]), inv(M))), u0 = [K[0], K[3], K[6]], n0 = [K[1], K[4], K[7]], p0 = [K[2], K[5], K[8]];
  let line = null, least = 1e-2;
  for (const g of [mul(a, b), mul(b, a), mul(a, inv(b)), mul(inv(b), a)]) {
    if (!(Math.abs((g[0] + g[4] + g[8] - 1) / (2 * Math.cosh(len)) - 1) < 1e-3)) continue;
    const m = unitLn([-g[5] - g[7], g[2] + g[6], g[3] - g[1]]), n = mdot(m, n0) < 0 ? m.map((v) => -v) : m, off = Math.abs(mdot(n, p0)) + Math.abs(mdot(n, u0));
    if (off < least) { least = off; line = n; }
  }
  if (!line) return K;
  const d = mdot(p0, line), p = unitPt(p0.map((v, k) => v - d * line[k])), u = mcross(line, p);
  return [u[0], line[0], p[0], u[1], line[1], p[1], u[2], line[2], p[2]];
}

/**
 * The closed geodesic about two ends of a piece, where the body has it: in order round the loop, for each of its points the triangle it goes into (tri), the shares
 * of that triangle's corners (at, three a point), where it stands on the closed body (x) and the normal there (n). From each point to the next it is straight, in
 * that triangle. a, b: ends as the page's Cut takes them. Null where the page has no such cut.
 */
export function loopOn(body, model, [a, b]) {
  let arc;
  try { arc = findArc(model.st, a, b, model.geo); } catch { return null; }
  if (!arc || arc.tooLong) return null;
  for (const beside of BESIDE) { const loop = roundBy(body, model, arc, beside); if (loop) return loop; }
  return null;
}
/** The loop of that arc (carve.js, findArc), so far to the left of its line; null where the way over the triangles does not come back to where it began. */
function roundBy(body, model, arc, beside) {
  const { geo } = model, { ref, tiles: { list }, triTile, tri, X, N, P } = body, { len, fr: { from } } = arc, K0 = lineOf(arc), Q = inHexagons(body, model), across = over(body), own = new Map(), h = [0, 0, 0];
  triTile.forEach((t, j) => { const key = 2 * list[t].y + list[t].par; if (!own.has(key)) own.set(key, []); own.get(key).push(j); });
  // K, in the frame of a hexagon: the motion that takes the way along the x axis to the line; its second column is the line's normal
  const height = (K, j, k) => { const i = 3 * tri[3 * j + k]; return Q[i] * K[1] + Q[i + 1] * K[4] - Q[i + 2] * K[7] - beside; };
  /** Where the line crosses the side k of the triangle j, of whose ends it leaves one on either side: { s (how far along it), u (the share of the side gone) }. */
  const crossing = (K, F, j, k) => { const l = (k + 1) % 3, i = 3 * tri[3 * j + k], o = 3 * tri[3 * j + l], u = Math.max(0, Math.min(1, h[k] / (h[k] - h[l]))), z = apply(F, [0, 1, 2].map((d) => (1 - u) * Q[i + d] + u * Q[o + d])); return { s: Math.atanh(z[0] / z[2]), u }; };
  // the triangle the line begins in: looked for in the hexagon that holds the beginning, and in those about it, for a Twist slides the print over the hexagon's sides
  const tiles = createTiles(geo, from.y, from.par, from.M), todo = [tiles.find([K0[2], K0[5], K0[8]])], seen = new Set(todo);
  let j = -1, k = -1, K = null, u = 0, s = 0, up = false;
  for (let q = 0; q < todo.length && q < 400 && j < 0; q++) {
    const { y, par, M } = tiles.list[todo[q]], F = mul(inv(K0), M), own1 = mul(inv(M), K0);
    let near = NEAR;
    for (const o of own.get(2 * y + par) || []) {
      for (let c = 0; c < 3; c++) h[c] = height(own1, o, c);
      const sides = [0, 1, 2].filter((c) => (h[c] >= 0) !== (h[(c + 1) % 3] >= 0));
      if (!sides.length) continue;
      const [p, r] = sides.map((c) => ({ ...crossing(own1, F, o, c), c })).sort((p, r) => p.s - r.s);
      // (it may begin on a side of two triangles, or by the last digits of a place between them. Any triangle that the line goes through will do: the nearest)
      const off = Math.max(0, p.s, -r.s);
      if (off < near && r.s - p.s > 1e-8) { near = off; j = o; k = p.c; K = own1; ({ u, s } = p); up = h[k] >= 0; }
    }
    if (j < 0) for (const { id } of tiles.next(todo[q])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  if (j < 0) return null;
  // from there triangle by triangle, over the sides that the line crosses, until it is back. (Of the side it comes over, the end k is on the same hand all the way: up)
  const inOwn = (t, i) => apply(inv(list[t].M), at3(P, i)), sides = new Map(), first = 3 * j + k, began = s, out = { len, tri: [], at: [], x: [], n: [] };
  let gone = 0, before = 0;
  for (let steps = 0; steps < 60000; steps++) {
    const l = (k + 1) % 3, c = (k + 2) % 3, v = 3 * tri[3 * j + k], w = 3 * tri[3 * j + l], at = [0, 0, 0], mix = (A) => [0, 1, 2].map((q) => (1 - u) * A[v + q] + u * A[w + q]);
    const so = gone + s - began, x = mix(X);
    if (steps && (so > len + 1e-6 || (3 * j + k === first && so > len - 1e-3))) {
      // it is as far as it is long, and should stand where it began: on the same side of the same triangle, or, where a point of the mesh lies on the line to the last
      // digits, to its left now and to its right when it began, on a side next to that one
      const part = Math.min(1, (len - before) / Math.max(1e-9, so - before)), i = out.x.length - 3;
      return Math.hypot(...x.map((z, q) => out.x[i + q] + part * (z - out.x[i + q]) - out.x[q])) < 0.01 * body.base.size ? { ...out, tri: Uint32Array.from(out.tri), at: Float64Array.from(out.at), x: Float64Array.from(out.x), n: Float64Array.from(out.n) } : null;
    }
    before = so;
    at[k] = 1 - u; at[l] = u;
    out.tri.push(j); out.at.push(...at); out.x.push(...x); out.n.push(...unit(mix(N)));
    for (let q = 0; q < 3; q++) h[q] = height(K, j, q);
    const exit = (h[c] >= 0) === up ? l : c, beyond = across[3 * j + exit];
    if (beyond < 0) return null;
    ({ s, u } = crossing(K, inv(K), j, exit));
    const o = (beyond - (beyond % 3)) / 3, e = beyond % 3, a1 = tri[3 * j + exit], b1 = tri[3 * j + ((exit + 1) % 3)], a2 = tri[3 * o + ((e + 1) % 3)], b2 = tri[3 * o + e];
    if (a1 !== a2 || b1 !== b2) {
      // (into another hexagon, or over a sewn edge: the reference says which step of the pattern it is)
      const t = list[triTile[j]], z = list[triTile[o]], pa = inOwn(triTile[j], a1), pb = inOwn(triTile[j], b1), qa = inOwn(triTile[o], a2), qb = inOwn(triTile[o], b2);
      const off = (M) => { const x = M ? apply(M, qa) : qa, y = M ? apply(M, qb) : qb; return Math.hypot(x[0] - pa[0], x[1] - pa[1], y[0] - pb[0], y[1] - pb[1]); };
      if (!sides.has(2 * t.y + t.par)) sides.set(2 * t.y + t.par, beyondOf(ref.geo, t.y, t.par));
      let least = t.y === z.y && t.par === z.par ? off(null) : Infinity, way = [];
      for (const r of sides.get(2 * t.y + t.par)) if (r.y === z.y && r.par === z.par) { const d = off(r.M); if (d < least) { least = d; way = r.steps; } }
      if (!(least < AGREE)) return null;
      // (made a motion again each time: what is wrong with its last digit grows with the square of the way)
      K = trueMotion(mul(way.reduce((A, step) => mul(inv(stepOf(geo, step.y, step.par, step.via).M), A), K), tx(s)));
      gone += s; s = 0;
    }
    // (it goes over that side the other way round)
    j = o; k = e; u = 1 - u;
  }
  return null;
}
