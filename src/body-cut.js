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
//   cutBody(body, model, { cuts, gap, cuff }) -> cut          cutting(…, pause): the same in steps (in-steps.js); and so are spreadOf and spreading(…, pause)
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
//   namesOn(cut, { eye, up, was })  -> [{ key, c, s, f, y, i, point, by, x, out }]   where each end's name stands: beside the point, and the way out from there (by: the point that is to be seen for the name to be shown). A point has a
//                          number of the cut body, so with standAt it goes with its piece; x is where it is on the closed body. eye, up: where the eye is, as two
//                          vectors square to each other; the home eye if nothing is said. was: what it said last, where he turns the body: a name stays where it stands until
//                          another place is better by far
//   pointsOfEnd(cut, y, i)     -> [point, …]     the rim of the end i of the pants y, in turn (a mirror's, a cross-cap's, a funnel's waist), or the point it ends in
//   numbersOn(cut, { eye })    -> [{ c, points, x, out }]    where each cut's number stands: on the two points of its rims nearest the eye
//   arcsOn(cut)                -> [{ c, line, along }]    the arcs across a plate that are shown: the points of each in turn, on the mesh; along: it runs along a mirror's side. Nothing opens along them
//   loopOn(body, model, [a, b], other) -> { len, tri, at, x, n } | null     the closed curve that the page's Cut would cut along, about the ends a and b; other: another way round the two, by its number, or null where there is no such way (carve.js, Two ways)
//   facing(loop, eye)          -> { long, seen }: its length on the shape, and how much of it faces an eye: each piece by how squarely it looks that way, as a share of all of it
//   hitOn(mesh, positions, from, way) -> { tri, at, t } | null       what a ray meets first
//   endAt(cut, tri, at) -> { piece, y, i, key, c, f, s, off }        the piece a point of the body belongs to, and the end of that piece that is nearest (off: how far, in the pattern)

import { apply, dist, horoDist, I3, inv, mcross, mdot, mul, tx, unitLn, unitPt } from './hyp.js';
import { findArc } from './carve.js';
import { keyOf, stepOf } from './tree.js';
import { createKnife } from './body-mesh.js';
import { finish, inHexagons, isJoint, isRound, ON_LINE, SLIPPED, trueMotion } from './body-map.js';
import { openingOf, wayOut } from './body-spread.js';
import { createTiles, sidesOver } from './body-tiles.js';
import { crownNames, crownOver, pastEdge, ringNear } from './body-crown.js';
import { evenCuffs } from './body-cuffs.js';
import { createRest, whole } from './in-steps.js';

/** How far the pieces stand apart, and how wide a cuff is: in radii of the body. */
export const GAP = 0.12, CUFF = 0.045;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const at3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];

/** The neck of a crown may be thin, and the page's sheet has a seam there that sets the cut aside by up to a third of the neck's radius. Up to this radius, in radii of the body, it opens as a plain ring (body-crown.js, ringNear), and from half as much again on as every other line. */
const NECK = 0.2;
/** A point nearer to the edge of a cuff than this share of its width is taken to be on it: no sliver is left there. */
const BY_EDGE = 0.006;

/** The cuts of the model that are shown, and part the body: with a pair of pants on either side, and closed. */
export const shownCuts = (st) => Object.keys(st.cuts).filter((c) => st.cuts[c].vis && isRound(st.cuts[c])).map(Number);

// ---- the rims and their cuffs -------------------------------------------------------------------------------------------

/**
 * The frame of a side: how far a place q of its hexagon (q in the hexagon's own frame) lies from the cut, and how far along it. par: is it the back hexagon? The way along goes by side 0 of the cut on
 * its right and side 1 on its left, seen from outside; so where the pattern lies on the body as its own mirror image (body-tiles.js, hand) it is told backwards.
 */
function sideFrame({ tiles: { hand }, ref: { geo } }, { y, i }) {
  const { n, K, len } = geo.hex[y].end[i], k = inv(K);
  return {
    len,
    from: (q) => q[0] * n[0] + q[1] * n[1] - q[2] * n[2],
    along: (q, par) => { const s = Math.atanh((k[0] * q[0] + k[1] * q[1] + k[2] * q[2]) / (k[6] * q[0] + k[7] * q[1] + k[8] * q[2])) * (par ? -hand : hand); return s - len * Math.floor(s / len); },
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

/** How far along the cut of the flat pair of pants y the cone points at its ends are, seen from the other side (F: sideFrame): a Twist slides them, over the hexagons' sides too. */
function conesAlong({ ref: { geo } }, y, F) { const beyond = geo.nb[y][0].find((r) => !geo.hex[r.y].flat); return geo.hex[y].end.map((e) => (e.kind === 'cone' ? F.along(apply(inv(beyond.M), e.P), beyond.par) : undefined)); }

/**
 * Two cone points of order 2 hold nothing of the surface between them and the cut round them: that pair of pants is squeezed to the segment from the one to the other, and the cut round it
 * is a slit there, with both its lips on the other side. So that side has all of the rim: along the one lip and back along the other, joined where they meet in the cone points.
 * node: what stays together when the cuts are open (cutBody).
 */
function slitOf(body, side, node) {
  const { twin, on, ref: { geo } } = body, F = sideFrame(body, side), its = new Set(), rim = [], half = F.len / 2;
  // (where the first cone point is along the cut. The other is half the way round)
  const { y } = geo.sides[side.c].find((x) => geo.hex[x.y].flat), begin = conesAlong(body, y, F).find((x) => x !== undefined);
  on.forEach((c, i) => { if (c === side.c) its.add(twin[i]); });
  eachPointOf(body, side.y, (i, q, par) => {
    if (!its.has(twin[i]) || !(Math.abs(F.from(q)) < SLIPPED)) return;
    const s = F.along(q, par) - begin;
    rim.push({ i, s: s - F.len * Math.floor(s / F.len) });
  });
  const ends = [0, half].map((e) => { let best = null, least = Infinity; for (const { i, s } of rim) { const d = Math.min(Math.abs(s - e), F.len - Math.abs(s - e)); if (d < least) { least = d; best = twin[i]; } } return best; }), first = new Map();
  for (const p of rim) {
    const e = ends.indexOf(twin[p.i]);
    if (e >= 0) p.s = e * half;
    p.lip = e >= 0 ? '' : p.s < half ? 0 : 1;
    const key = `${p.lip}:${twin[p.i]}`;
    if (!first.has(key)) first.set(key, p);
    node[p.i] = first.get(key).i;
  }
  const own = [...first.values()].sort((a, b) => a.s - b.s);
  side.rim = own.map(({ i }) => i);
  side.lips = own.map(({ i, lip }) => first.get(`${lip === '' ? '' : 1 - lip}:${twin[i]}`)?.i ?? i);
}

/**
 * How far the points of the body lie from the nearest rim of the sides, in space, as far as a cuff goes: { d, whose }, for each point by its `node`, Infinity beyond.
 * From every rim on over the triangles, on its own side of the cut and over the curves that are not cut, as far as the next rim: so a cuff goes over a hidden
 * curve that runs beside it, and two cuffs that meet are one.
 */
export function fromRims({ n, tri, X }, node, sides, wide) {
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

export const cutBody = (body, model, options) => whole(cutting(body, model, options, createRest()));
export function* cutting(body, model, { cuts = shownCuts(model.st), gap = GAP, cuff = CUFF } = {}, pause) {
  const { tiles, ref: { st, geo }, base, twin } = body, wide = cuff * base.size, knife = createKnife({ ...body, weld: twin }), triTile = Array.from(body.triTile), facet = Array.from(body.facet);
  const sides = cuts.flatMap((c) => geo.sides[c].map(({ y, i }, s) => ({ c: Number(c), s, y, i, key: keyOf(st.pants[y][i]) })));
  // the two rims of a cut, point for point; and what stays together when the cuts are open: a point of one is another on either side of it (its `node`)
  const node = Int32Array.from(twin);
  for (let k = 0; k < sides.length; k += 2) {
    yield* pause();
    sides[k].other = k + 1; sides[k + 1].other = k;
    const lone = [sides[k], sides[k + 1]].find(({ y }) => geo.hex[y].flat);
    if (lone) { lone.rim = []; slitOf(body, sides[lone.other], node); continue; }
    const [a, b] = [sides[k], sides[k + 1]].map((side) => { const first = new Map(); return rimOf(body, side, (i) => { if (!first.has(twin[i])) first.set(twin[i], i); node[i] = first.get(twin[i]); }); }), to = new Map(b.map(({ i }) => [twin[i], i])), both = a.filter(({ i }) => to.has(twin[i]));
    sides[k].rim = both.map(({ i }) => i); sides[k + 1].rim = both.map(({ i }) => to.get(twin[i]));
  }
  yield* pause();
  // (what is not to be drawn onto the edge of a cuff: the points of the sheet's own edges, which are there twice, and those on a hexagon's sides)
  const many = new Uint8Array(body.n);
  for (const t of twin) many[t] = Math.min(2, many[t] + 1);
  for (let i = 0; i < body.n; i++) { let zero = 0; for (let k = 0; k < 6; k++) if (body.W[6 * i + k] < 1e-9) zero++; if (many[twin[i]] > 1 || zero > body.polys[tiles.list[body.tile[i]].y].nought) knife.hold(i); }
  // the cuffs: the mesh is cut along the line that keeps the same way from the rims, and what lies between is theirs
  const { d, whose } = fromRims(body, node, sides, wide);
  yield* pause();
  const f = knife.each((i) => { const x = d[node[i]] - wide; return !(x < Infinity) ? 1 : Math.abs(x) < BY_EDGE * wide ? 0 : x; });
  for (const j of knife.cut(f)) { triTile.push(triTile[j]); facet.push(facet[j]); }
  yield* pause();
  const { tri } = knife, band = triTile.map((_, j) => {
    let side = -1, least = Infinity;
    for (let k = 0; k < 3; k++) { const i = tri[3 * j + k]; if (f.a[i] > 0) return -1; if (i < body.n && d[node[i]] < least) { least = d[node[i]]; side = whose[node[i]]; } }
    return side;
  });
  yield* pause();
  const cut = finish(knife, triTile, { ...body, facet });
  yield* pause();
  // the print first, then cuff by cuff, each of them hexagon by hexagon, and a hexagon tile by tile of it (body-print.js, runsOf)
  // (numbers alone are put in order in a tenth of the time)
  const hexagon = triTile.map((t) => 2 * tiles.list[t].y + tiles.list[t].par), count = band.length, room = 2 * geo.hex.length, order = Float64Array.from(band, (b, j) => (((b + 1) * room + hexagon[j]) * tiles.list.length + triTile[j]) * count + j).sort().map((x) => x % count);
  yield* pause();
  { const from = cut.tri; cut.tri = new Uint32Array(3 * count); order.forEach((j, k) => { for (let q = 0; q < 3; q++) cut.tri[3 * k + q] = from[3 * j + q]; }); }
  cut.triTile = Uint16Array.from(order, (j) => triTile[j]);
  cut.facet = Int32Array.from(order, (j) => facet[j]);
  cut.band = Int8Array.from(order, (j) => band[j]);
  cut.print = band.filter((b) => b < 0).length;
  cut.hexagons = [];
  order.forEach((j, k) => {
    const last = cut.hexagons.at(-1);
    if (last && last.side === band[j] && 2 * last.y + last.par === hexagon[j]) last.count++; else cut.hexagons.push({ side: band[j], y: hexagon[j] >> 1, par: hexagon[j] & 1, tile: triTile[j], from: k, count: 1 });
  });
  let from = cut.print;
  sides.forEach((side, k) => { side.from = from; side.count = band.filter((b) => b === k).length; from += side.count; });
  cut.cuts = cuts.map(Number); cut.sides = sides; cut.gap = gap; cut.wide = wide;
  // (a point that the cuffs' edges have made is on no rim)
  cut.node = Int32Array.from(cut.twin, (t, i) => (i < body.n ? node[i] : t));
  yield* pause();
  cut.open = yield* spreading(cut, {}, pause);
  return cut;
}

// ---- the pieces apart ---------------------------------------------------------------------------------------------------

/**
 * The lines the body is cut along, as they open: for each cut { c, closed, x, J, R, sides } (body-spread.js, wayOut and openingOf), sides: the numbers of its rim's points on either side.
 */
export function* coursesOf({ X, N, sides, base: { size }, ref: { st } }, pause) {
  const courses = [];
  for (const side of sides.filter((x) => x.s === 0)) {
    yield* pause();
    const has = side.rim.length ? side : sides[side.other], { rim, lips } = has;
    // (a slit is a line from the one cone point to the other, and its two lips are the two halves of the rim)
    const half = lips ? rim.findIndex((i, q) => q > 0 && lips[q] === i) : -1, line = lips ? rim.slice(0, half + 1) : rim, x = new Float64Array(3 * line.length), n = new Float64Array(3 * line.length), far = [0];
    line.forEach((i, q) => { x.set(at3(X, i), 3 * q); n.set(at3(N, i), 3 * q); if (q) far.push(far[q - 1] + Math.hypot(...sub(at3(X, i), at3(X, line[q - 1])))); });
    const plain = lips || st.cuts[side.c].crown === undefined ? 0 : Math.max(0, Math.min(1, 3 - far.at(-1) / (Math.PI * NECK * size)));
    const ring = plain ? ringNear(x).map((v, q) => x[q] + plain * (v - x[q])) : x, { J, R } = yield* wayOut(ring, n, { closed: !lips, size }, pause);
    if (plain) ring.forEach((v, q) => { R[q] += v - x[q]; });
    // (it opens like a mouth, most in its middle)
    if (lips) far.forEach((f, q) => { const wide = Math.sqrt(Math.max(0, Math.sin((Math.PI * f) / far.at(-1)))); for (let k = 0; k < 3; k++) J[3 * q + k] *= wide; });
    // (the way out is to the left of the line as the rim runs: into the piece of side 1, and out of the piece a slit is in, on the lip that it runs along)
    courses.push({ c: side.c, closed: !lips, x, J, R, sides: lips ? [rim.slice(1, half), lips.slice(1, half)] : [rim, sides[side.other].rim] });
  }
  return courses;
}

export const spreadOf = (cut, options) => whole(spreading(cut, options, createRest()));
export function* spreading(cut, { cuts = cut.cuts, gap = cut.gap } = {}, pause) {
  const { ref: { st, geo }, tiles: { list }, sides, base, n, tile } = cut, wide = gap * base.size, open = new Set(cuts.map(Number).filter((c) => sides.some((s) => s.c === c))), pieceOf = st.pants.map(() => -1), pieces = [];
  for (let y = 0; y < pieceOf.length; y++) {
    if (pieceOf[y] >= 0) continue;
    const pants = [y];
    pieceOf[y] = pieces.length;
    for (const z of pants) for (const e of st.pants[z]) if (e.c !== undefined && isJoint(st.cuts[e.c]) && !open.has(Number(e.c))) for (const o of geo.sides[e.c]) if (pieceOf[o.y] < 0) { pieceOf[o.y] = pieces.length; pants.push(o.y); }
    pieces.push({ pants, shift: [0, 0, 0] });
  }
  const D = new Float64Array(3 * n);
  if (open.size) {
    cut.courses ??= yield* coursesOf(cut, pause);
    cut.opening ??= yield* openingOf(cut, cut.courses, pause);
    // (each cut by itself, once for a mesh, and they add up: one that opens leaves those that stand open as they are, and their cuffs)
    cut.alone ??= new Map();
    for (const [k, { c }] of cut.courses.entries()) {
      if (!open.has(c)) continue;
      const word = `${c} ${wide}`;
      if (!cut.alone.has(word)) { const its = yield* cut.opening([k], wide, pause); yield* evenCuffs(cut, its, c, pause); cut.alone.set(word, its); }
      const its = cut.alone.get(word);
      for (let i = 0; i < D.length; i++) D[i] += its[i];
    }
    yield* pause();
    // (how far each piece goes as a whole)
    const many = pieces.map(() => 0);
    for (let i = 0; i < n; i++) { const p = pieceOf[list[tile[i]].y]; many[p]++; for (let k = 0; k < 3; k++) pieces[p].shift[k] += D[3 * i + k]; }
    pieces.forEach((p, k) => { p.shift = p.shift.map((v) => v / (many[k] || 1)); });
  }
  return { D, pieces, pieceOf, piece: Uint8Array.from(cut.triTile, (t) => pieceOf[list[t].y]), gap: wide };
}

export function standAt({ X }, { D }, apart, out = new Float32Array(X.length)) {
  for (let i = 0; i < X.length; i++) out[i] = X[i] + apart * D[i];
  return out;
}

// ---- names, numbers, and what a point belongs to ------------------------------------------------------------------------

/** The rim of any end of the surface that has one (a mirror, a cross-cap, a funnel's waist), or the point it ends in: the points' numbers. */
export function pointsOfEnd(cut, y, i) {
  const { ref: { st, geo } } = cut, H = geo.hex[y], E = H.end[i];
  // (where the sheet lies on the side of its mirror image, that has the points: the funnel of f∗2345 had no name under the scissors until Thu 24 Dec 2026)
  if (E.kind === 'cuff') {
    const { c } = st.pants[y][i];
    for (const j of [i, ...st.pants[y].flatMap((e, k) => (e.twin && e.c === c ? [k] : []))]) { const rim = rimOf(cut, { y, i: j, c: Number(c) }).map((p) => p.i); if (rim.length) return rim; }
    return [];
  }
  let best = -1, least = Infinity;
  // (a cone point alone in a mirror with corners has its image beyond the mirror, and the body has one of the two: whichever half of the pattern its sheet is)
  const own = st.pants[y].flatMap((e, j) => (keyOf(e) === keyOf(st.pants[y][i]) ? [j] : []));
  // (two cone points of order 2 and their cut are a segment, with no point of the body of its own: they are on that cut, and there with the pair of pants beyond it)
  if (H.flat) {
    const c = Number(st.pants[y].find((e) => e.c !== undefined).c), side = { ...geo.sides[c].find((x) => !geo.hex[x.y].flat), c }, F = sideFrame(cut, side), along = conesAlong(cut, y, F);
    for (const p of rimOf(cut, side)) for (const j of own) { const d = Math.abs(p.s - along[j]), off = Math.min(d, F.len - d); if (off < least) { least = off; best = p.i; } }
  // (a cusp is as near as its horocycle is small: a pair of pants may have two, or three)
  } else { const to = own.map((j) => (H.end[j].kind === 'cusp' ? H.end[j].X : H.end[j].P)); eachPointOf(cut, y, (k, q) => { for (const x of to) { const d = -mdot(q, x); if (d < least) { least = d; best = k; } } }); }
  return best < 0 ? [] : [best];
}

/** The eye's view of the body with its pieces apart, coarsely, is told in so many cells each way; a name is as wide as so many of them, and one that stands in front of the body is so well seen. */
const CELLS = 128, LETTER = 5, IN_FRONT = 0.3;
/** So far behind the front of the body, in its radii, a place of it is not seen. */
const BEHIND = 0.05;
/** { clear, hidden }: how well an eye sees a name at the place p, from 0 to 1: all of it where nothing of the body is before or behind it, and not at all behind the body; and whether a place p of the body is hidden. */
function clearOf({ X, n, tri, base: { middle, size }, open: { D } }, eye, up) {
  const wide = (2.8 * size) / CELLS, right = cross(up, eye), near = new Float32Array(CELLS * CELLS).fill(-Infinity), U = new Float64Array(n), V = new Float64Array(n), W = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = X[3 * i] + D[3 * i] - middle[0], y = X[3 * i + 1] + D[3 * i + 1] - middle[1], z = X[3 * i + 2] + D[3 * i + 2] - middle[2];
    U[i] = (x * right[0] + y * right[1] + z * right[2]) / wide + CELLS / 2; V[i] = (x * up[0] + y * up[1] + z * up[2]) / wide + CELLS / 2; W[i] = x * eye[0] + y * eye[1] + z * eye[2];
  }
  for (let j = 0; j < tri.length; j += 3) {
    const a = tri[j], b = tri[j + 1], c = tri[j + 2], ax = U[a], ay = V[a], bx = U[b], by = V[b], cx = U[c], cy = V[c], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area === 0) continue;
    const x1 = Math.min(CELLS - 1, Math.max(ax, bx, cx)), y1 = Math.min(CELLS - 1, Math.max(ay, by, cy));
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= x1; x++) {
      const p = x + 0.5, q = y + 0.5, u = ((cx - bx) * (q - by) - (cy - by) * (p - bx)) / area, v = ((ax - cx) * (q - cy) - (ay - cy) * (p - cx)) / area, w = 1 - u - v;
      if (u >= 0 && v >= 0 && w >= 0) { const at = u * W[a] + v * W[b] + w * W[c]; if (at > near[y * CELLS + x]) near[y * CELLS + x] = at; }
    }
  }
  /** May the place p of the body itself be hidden by the body? From 0 to 1, by how many of the cells about it have more of the body before it. */
  const hidden = (p) => {
    const d = sub(p, middle), a = Math.floor(dot(d, right) / wide + CELLS / 2), b = Math.floor(dot(d, up) / wide + CELLS / 2), at = dot(d, eye) + BEHIND * size;
    let sum = 0;
    for (let k = -1; k <= 1; k++) for (let l = -1; l <= 1; l++) sum += +(near[(b + k) * CELLS + a + l] > at);
    return Math.min(1, sum / 3);
  };
  // (a cell at the edge of the name counts by the part of it that the name is on: so it is seen better or worse by little and little as he turns the body)
  const clear = (p) => {
    const d = sub(p, middle), x = dot(d, right) / wide + (CELLS - LETTER) / 2, y = dot(d, up) / wide + (CELLS - LETTER) / 2, a = Math.floor(x), b = Math.floor(y), at = dot(d, eye), share = (k, f) => (k === 0 ? 1 - f : k === LETTER ? f : 1);
    let sum = 0;
    for (let k = 0; k <= LETTER; k++) for (let l = 0; l <= LETTER; l++) { const u = a + l, v = b + k, z = u >= 0 && v >= 0 && u < CELLS && v < CELLS ? near[v * CELLS + u] : -Infinity; sum += share(l, x - a) * share(k, y - b) * (z === -Infinity ? 1 : z < at ? IN_FRONT : 0); }
    return sum / (LETTER * LETTER);
  };
  return { clear, hidden };
}
/** How far from its rim a name stands; so near to another it can hardly be read, and so near it is a crowd; and by so much another place is to be better for a name to leave the one it has: in radii of the body. */
const BY_NAME = 0.09, READ = 0.14, CROWDED = 0.22, STAYS = 0.6;

/**
 * Beside the rim, where the eye sees the name well: outside the outline of the body, or in a hole; and if there are several such places, one that is far
 * from the other names, and from the middle. The two names of a cut stand at one point of it, each on its own side of the gap. (Of a slit's one side is nothing: its one name is beside it.)
 */
export function namesOn(cut, { eye, up, was = [] } = cut.base) {
  const { ref: { st }, base: { middle, size }, open: { D }, X, N, sides } = cut, { clear, hidden } = clearOf(cut, eye, up), flat = (x) => { const a = dot(x, eye); return x.map((v, q) => v - a * eye[q]); }, things = [], seen = new Set();
  // a cut has two ends there, and any other end of the surface is by itself
  sides.forEach((side) => { if (side.s === 0) things.push([side, sides[side.other]].filter((x) => x.rim.length)); });
  st.pants.forEach((p, y) => p.forEach((e, i) => {
    const key = keyOf(e);
    // (a cut that is not shown has no ends)
    if (e.twin || e.k !== undefined || (e.c !== undefined && isJoint(st.cuts[e.c])) || seen.has(key)) return;
    seen.add(key);
    // (a half funnel's name goes out past the edge there, as a crown's does: straight at the eye it stood over the funnel's own skirt)
    const rim = pointsOfEnd(cut, y, i);
    things.push([{ key, c: e.c, s: e.s, f: e.f, y, i, rim, edge: st.cuts[e.c]?.halfFunnel !== undefined ? pastEdge(cut, rim) : undefined }]);
  }));
  // (a mirror with corners, and its corners: past the body's edge there)
  const crowns = crownNames(cut, (y, i) => pointsOfEnd(cut, y, i)), edge = pastEdge(cut, crowns.flatMap((x) => x.rim));
  for (const x of crowns) things.push([{ ...x, edge }]);
  /** The way out from the k-th point of a rim: away from the body, and to the side's own piece. */
  const outOf = (x, k) => { const n = at3(N, x.rim[k]); return x.edge ? x.edge.get(x.rim[k]) : x.count === undefined ? n : unit(inward(cut, x, k).map((t, q) => n[q] + 0.8 * t)); };
  const spot = (x, k) => { const v = x.rim[k], o = outOf(x, k); return [0, 1, 2].map((q) => X[3 * v + q] + D[3 * v + q] + BY_NAME * size * o[q]); };
  const apart = (p, o) => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) / size, close = (d) => 40 * Math.max(0, READ - d);
  // where each stood when it was asked last: two sides of one cut, and two cuts, may have the same name
  const last = things.map(([x]) => { const o = x && was.find((w) => w.key === x.key && w.s === x.s && w.y === x.y && w.i === x.i); return o ? x.rim.indexOf(o.point) : -1; });
  // for each point of the rim how good a place it is, but for the names of the others, and where its names stand in the eye's view
  const choices = things.map((ends, t) => (ends[0]?.rim ?? []).map((v, k) => {
    const d = sub(at3(X, v), middle), spots = ends.map((x) => spot(x, k)), seen = spots.map(flat);
    // (of two places as good it is the upper one, and the nearer)
    return { good: (Math.hypot(...flat(d)) + 0.3 * dot(d, up) + 1e-3 * dot(d, eye)) / size + 3 * spots.reduce((s, p) => s + clear(p), 0) - (seen.length > 1 ? close(apart(...seen)) : 0) + (k === last[t] ? STAYS : 0), spots: seen };
  }));
  // (each chooses with the others where they are; after a time or two none moves any more)
  const at = things.map(() => -1), names = things.map((_, t) => (last[t] < 0 ? [] : choices[t][last[t]].spots));
  for (let round = 0; round < 3; round++) choices.forEach((places, t) => {
    const others = names.filter((_, o) => o !== t).flat();
    let best = -1, most = -Infinity;
    places.forEach(({ good, spots }, k) => { for (const p of spots) for (const o of others) { const d = apart(p, o); good -= close(d) + 10 * Math.max(0, CROWDED - d); } if (good > most) { most = good; best = k; } });
    at[t] = best;
    names[t] = best < 0 ? [] : places[best].spots;
  });
  // (the stage shows a name while the place that it is for is seen: gl3-names.js, place. The far rim of a crown is behind the near one, and may be nearer to the name: which is for all of that mirror, so
  // it goes by the nearest place of it that is seen)
  const goesBy = (x, k) => {
    if (!x.edge || x.order) return x.rim[k];
    const name = flat(spot(x, k)), far = x.rim.map((v) => { const p = [0, 1, 2].map((q) => X[3 * v + q] + D[3 * v + q]); return apart(flat(p), name) + 3 * hidden(p); });
    return x.rim[far.indexOf(Math.min(...far))];
  };
  return things.flatMap((ends, t) => (at[t] < 0 ? [] : ends.map((x) => ({ key: x.key, c: x.c, s: x.s, f: x.f, k: x.k, order: x.order, y: x.y, i: x.i, point: x.rim[at[t]], by: goesBy(x, at[t]), x: at3(X, x.rim[at[t]]), out: outOf(x, at[t]) }))));
}
/** The way from the rim into the side's own piece, along the body, at the k-th of its points. */
function inward({ X, N }, { rim, s, lips }, k) {
  const m = rim.length, a = at3(X, rim[(k + m - 1) % m]), b = at3(X, rim[(k + 1) % m]), t = unit(sub(b, a)), n = at3(N, rim[k]);
  // (a rim is told in the order that has side 0 on the right of it and side 1 on the left, seen from outside: sideFrame)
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

/**
 * The arcs that are shown, from mirror to mirror between two corners (∗2223 has one): each a line of the mesh, along which nothing opens: [{ c, line: its points in turn }].
 */
export function arcsOn(cut) {
  const { ref: { st, geo } } = cut;
  return Object.keys(st.cuts).filter((c) => st.cuts[c].vis && st.cuts[c].arc !== undefined).map(Number).map((c) => {
    // (a pair of pants with two corners of order 2, or with a cone point of order 2 and its image in the mirror, is squeezed to a segment and holds none of the points)
    const flat = geo.sides[c].find((q) => geo.hex[q.y].flat), side = { ...geo.sides[c].find((q) => q !== flat), c }, rim = rimOf(cut, side), { len } = st.cuts[c];
    if (flat && st.pants[flat.y].some((e) => e.twin)) {
      // (from the mirror it runs to the cone point, and back along itself. The body has one of the two that stand there)
      const far = (s, x) => Math.abs(s - x - len * Math.round((s - x) / len)), least = (x) => Math.min(...rim.map(({ s }) => far(s, x)));
      const [cone] = conesAlong(cut, flat.y, sideFrame(cut, side)).filter((x) => x !== undefined).sort((x, y) => least(x) - least(y));
      return { c, line: rim.sort((a, b) => far(b.s, cone) - far(a.s, cone)).map((p) => p.i) };
    }
    // (they are told round the whole curve, of which the arc is a half: it begins after the widest gap)
    const gap = (k) => (rim[k].s - rim.at(k - 1).s + len) % len || len, first = rim.reduce((best, _, k) => (gap(k) > gap(best) ? k : best), 0);
    // (about two corners of order 2 it is the side between them: it lies in the mirror's red rail)
    return { c, line: rim.map((_, k) => rim[(first + k) % rim.length].i), along: !!flat };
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

/** How many hexagons are looked at for the nearest end: the ends of a piece are not far. */
const LOOKED_AT = 600;
/**
 * The end of its piece that a point of the body is nearest to, at the shares `at` of the corners of the triangle j. A curve that is not shown is no end, and the page's Cut does not take it for one: so
 * the way goes on over it, from hexagon to hexagon, the nearest first, to a cone point, a cusp, a mirror, a cross-cap, a funnel, or a side of a cut that is open. (From a cusp the way is
 * counted to its horocycle of length 1: carve.js.) All that hangs on the neck of a crown is the crown, and its corners mean nothing by themselves.
 */
export function endAt(cut, j, at) {
  const { tiles: { list }, triTile, tri, P, ref: { st, geo } } = cut, own = list[triTile[j]], v = [0, 1, 2].map((k) => 3 * tri[3 * j + k]), shown = new Set(cut.cuts || []);
  const p = [0, 1, 2].map((k) => at[0] * P[v[0] + k] + at[1] * P[v[1] + k] + at[2] * P[v[2] + k]), l = Math.sqrt(-mdot(p, p)), q = apply(inv(own.M), p.map((x) => x / l));
  const tiles = createTiles(geo, own.y, own.par), todo = [{ t: 0, far: 0 }], seen = new Set([0]), crown = crownOver(st)[own.y];
  if (crown !== undefined) return { piece: cut.open ? cut.open.pieceOf[own.y] : 0, y: own.y, i: 0, key: 'c' + crown, c: crown, off: 0 };
  let best = null, off = Infinity;
  for (let count = 0; todo.length && count < LOOKED_AT; count++) {
    // (the nearest of those that are left; it is no farther than the farthest of its sides that the point is beyond)
    const { t, far } = todo.splice(todo.reduce((k, x, i) => (x.far < todo[k].far ? i : k), 0), 1)[0], { y, M } = tiles.list[t], x = apply(inv(M), q);
    if (far > off) break;
    geo.hex[y].end.forEach((E, i) => {
      const { c } = st.pants[y][i];
      if (c !== undefined && isJoint(st.cuts[c]) && st.cuts[c].crown === undefined && !shown.has(Number(c))) return;
      const d = E.kind === 'cuff' ? Math.abs(Math.asinh(mdot(x, E.n))) : E.kind === 'cusp' ? Math.max(0, horoDist(x, E.X)) : dist(x, E.P);
      if (d < off - 1e-12) { off = d; best = { y, i }; }
    });
    for (const { id, via } of tiles.next(t)) {
      if (seen.has(id) || via.mirror !== undefined || via.cross !== undefined || (via.cut !== undefined && shown.has(Number(via.cut)))) continue;
      seen.add(id); todo.push({ t: id, far: Math.asinh(Math.max(0, tiles.beyond(id, q))) });
    }
  }
  // (the image of a mirror or of a cone point beyond the mirror is itself)
  const { twin, ...e } = st.pants[best.y][best.i], side = cut.sides && cut.sides.find((x) => x.y === best.y && x.i === best.i);
  return { piece: cut.open ? cut.open.pieceOf[own.y] : 0, ...best, key: keyOf(e), c: e.c, f: e.f, k: e.k, s: side ? side.s : e.s, off };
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
export function loopOn(body, model, [a, b], other = 0) {
  let arc;
  try { arc = findArc(model.st, a, b, model.geo, undefined, undefined, other); } catch { return null; }
  if (!arc || arc.tooLong) return null;
  for (const beside of BESIDE) { const loop = roundBy(body, model, arc, beside); if (loop) return loop; }
  return null;
}
export function facing({ x, n }, eye) {
  let seen = 0, all = 0;
  for (let i = 0; i < x.length; i += 3) {
    const j = (i + 3) % x.length, long = Math.hypot(x[j] - x[i], x[j + 1] - x[i + 1], x[j + 2] - x[i + 2]);
    all += long; seen += (long * Math.max(0, dot(at3(n, i / 3), eye) + dot(at3(n, j / 3), eye))) / 2;
  }
  return { long: all, seen: all ? seen / all : 0 };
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
