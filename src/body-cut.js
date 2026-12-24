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
//                  rim, the numbers of its points in order round the cut; the two rims of a cut list the same points of the body, and the last is joined to the first
//          tri     its triangles in order: first the print, then the cuff of each side, from triangle `from` on, `count` of them
//          print   how many triangles wear the print
//          band    for each triangle the side whose cuff it is of, or −1
//          open    how its points stand apart, all its cuts open (spreadOf)
//        It holds for as long as the same cuts are shown and fits(body, model): a Length and a Twist change nothing of it.
//   spreadOf(cut, { cuts, gap }) -> { D, pieces, pieceOf, gaps }     where the points go when these of its cuts are open
//        D       a vector for each point: it stands at X + apart·D, apart from 0 (closed) to 1
//        pieces  [{ pants, shift }], pieceOf: for each pair of pants the number of its piece; gaps: how wide each cut opens
//        With a part of its cuts the rest stay closed: so a new cut can open while those before it stand open already.
//   standAt(cut, spread, apart, out) -> out     the positions, three numbers a point
//   namesOn(cut)        -> [{ key, c, s, y, i, point, x, out }]      where each end's name stands: beside the point, and the way out from there
//   numbersOn(cut)      -> [{ c, points, x, out }]    where each cut's number stands: on the two points of its rims nearest the eye at home
//   loopOn(body, model, [a, b]) -> { len, tri, at, x, n } | null     the closed curve that the page's Cut would cut along
//   hitOn(mesh, positions, from, way) -> { tri, at, t } | null       what a ray meets first
//   endAt(cut, model, tri, at) -> { piece, y, key, c, s, off }      the piece a point of the body belongs to, and the end of it that is nearest

import { apply, inv, mdot, mul } from './hyp.js';
import { findArc } from './carve.js';
import { keyOf } from './tree.js';
import { createKnife } from './body-mesh.js';
import { createTiles, finish, isJoint, ON_LINE, placesOf, standOn } from './body-map.js';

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
/** The points of a side's rim in order round the cut, each point of the body once: [{ i, s }]. */
function rimOf(body, side) {
  const F = sideFrame(body, side), on = [], seen = new Set();
  eachPointOf(body, side.y, (i, q, par) => { if (Math.abs(F.from(q)) < 3 * ON_LINE && !seen.has(body.twin[i])) { seen.add(body.twin[i]); on.push({ i, s: F.along(q, par) }); } });
  return on.sort((a, b) => a.s - b.s);
}

/** How far each point of the side's pants lies from its rim, in space: looked for near the place along the cut that it stands over. Infinity for all others. */
function fromRim(body, side, rim) {
  const F = sideFrame(body, side), out = new Float64Array(body.n).fill(Infinity), n = rim.length, { X } = body, R = Float64Array.from(rim.flatMap(({ i }) => at3(X, i)));
  eachPointOf(body, side.y, (i, q, par) => {
    if (F.from(q) > 2) return;
    const s = F.along(q, par), x = X[3 * i], y = X[3 * i + 1], z = X[3 * i + 2];
    let lo = 0, hi = n, best = Infinity;
    while (lo < hi) { const m = (lo + hi) >> 1; if (rim[m].s < s) lo = m + 1; else hi = m; }
    for (let k = -9; k < 9; k++) {
      const a = 3 * ((((lo + k) % n) + n) % n), b = 3 * ((((lo + k + 1) % n) + n) % n), u = R[b] - R[a], v = R[b + 1] - R[a + 1], w = R[b + 2] - R[a + 2], p = x - R[a], r = y - R[a + 1], c = z - R[a + 2];
      const t = Math.max(0, Math.min(1, (p * u + r * v + c * w) / (u * u + v * v + w * w || 1))), d = (p - t * u) ** 2 + (r - t * v) ** 2 + (c - t * w) ** 2;
      if (d < best) best = d;
    }
    out[i] = Math.sqrt(best);
  });
  return out;
}

export function cutBody(body, model, { cuts = shownCuts(model.st), gap = GAP, cuff = CUFF } = {}) {
  const { tiles, ref: { st, geo }, base } = body, wide = cuff * base.size, knife = createKnife(body);
  const sides = cuts.flatMap((c) => geo.sides[c].map(({ y, i }, s) => ({ c: Number(c), s, y, i, key: keyOf(st.pants[y][i]) }))), triTile = Array.from(body.triTile), band = new Array(triTile.length).fill(-1);
  // (what is not to be drawn onto the edge of a cuff: the points of the sheet's own edges, which are there twice, and those on a hexagon's sides)
  const many = new Uint8Array(body.n);
  for (const t of body.twin) many[t] = Math.min(2, many[t] + 1);
  for (let i = 0; i < body.n; i++) { let zero = 0; for (let k = 0; k < 6; k++) if (body.W[6 * i + k] < 1e-9) zero++; if (many[body.twin[i]] > 1 || zero > body.polys[tiles.list[body.tile[i]].y].nought) knife.hold(i); }
  // each cuff: the mesh is cut along the line that keeps the same way from the rim, and what lies between is the cuff's
  const now = { ...body };
  sides.forEach((side, k) => {
    const d = fromRim(now, side, rimOf(now, side)), f = knife.each((i) => { const x = d[i] - wide; return !(x < Infinity) ? 1 : Math.abs(x) < BY_EDGE * wide ? 0 : x; });
    for (const j of knife.cut(f, (j) => tiles.list[triTile[j]].y === side.y)) { triTile.push(triTile[j]); band.push(band[j]); }
    const { tri } = knife;
    for (let j = 0; j < triTile.length; j++) if (tiles.list[triTile[j]].y === side.y && f.a[tri[3 * j]] <= 0 && f.a[tri[3 * j + 1]] <= 0 && f.a[tri[3 * j + 2]] <= 0) band[j] = k;
    const m = knife.done(), more = m.n - now.n;
    // (a new point is no other's twin as far as the rims go)
    Object.assign(now, { X: m.X, N: m.N, P: m.P, tri: m.tri, n: m.n, triTile, twin: more ? [...now.twin, ...Array.from({ length: more }, (_, i) => now.n + i)] : now.twin });
  });
  const cut = finish(knife, triTile, body);
  // the print first, then cuff by cuff
  const order = Array.from(band.keys()).sort((a, b) => band[a] - band[b] || a - b);
  cut.tri = Uint32Array.from(order.flatMap((j) => [cut.tri[3 * j], cut.tri[3 * j + 1], cut.tri[3 * j + 2]]));
  cut.triTile = Uint16Array.from(order, (j) => triTile[j]);
  cut.band = Int8Array.from(order, (j) => band[j]);
  cut.print = band.filter((b) => b < 0).length;
  let from = cut.print;
  sides.forEach((side, k) => { side.from = from; side.count = band.filter((b) => b === k).length; from += side.count; });
  // the two rims of a cut, point for point
  for (let k = 0; k < sides.length; k += 2) {
    const [a, b] = [rimOf(cut, sides[k]), new Map(rimOf(cut, sides[k + 1]).map(({ i }) => [cut.twin[i], i]))];
    sides[k].rim = a.map(({ i }) => i); sides[k + 1].rim = a.map(({ i }) => b.get(cut.twin[i])); sides[k].other = k + 1; sides[k + 1].other = k;
  }
  cut.cuts = cuts.map(Number); cut.sides = sides; cut.gap = gap;
  cut.open = spreadOf(cut);
  return cut;
}

// ---- the pieces apart ---------------------------------------------------------------------------------------------------

/** The bend beside a cut that has one piece on both sides reaches no farther from it than this, in the pattern. */
const BEND = 2.2;

/** The plane a cut lies in, near enough: { c, mid, normal }, the normal of the area its rim goes round, from its side 0 to its side 1. */
function planeOf(cut, k) {
  const { X, sides } = cut, R = sides[k].rim.map((i) => at3(X, i)), mid = [0, 1, 2].map((q) => R.reduce((t, p) => t + p[q], 0) / R.length);
  let area = [0, 0, 0];
  R.forEach((p, j) => { const w = cross(sub(p, mid), sub(R[(j + 1) % R.length], mid)); area = area.map((x, q) => x + w[q]); });
  let normal = unit(area), way = 0;
  // (which way it points: from the rim into the cuff of side 1)
  const { tri } = cut, rim = new Set(sides[k + 1].rim);
  for (let j = sides[k + 1].from; j < sides[k + 1].from + sides[k + 1].count; j++) {
    const v = [tri[3 * j], tri[3 * j + 1], tri[3 * j + 2]], on = v.filter((i) => rim.has(i));
    if (on.length === 2) way += dot(sub(at3(X, v.find((i) => !rim.has(i))), at3(X, on[0])), normal);
  }
  if (way < 0) normal = normal.map((x) => -x);
  return { c: sides[k].c, mid, normal };
}

/** Every copy of the cut c that comes near a hexagon: for each hexagon, front or back, by 2y + par, a list of [n, way] in its own frame: n points to the cut's side 1, and way says on which side the hexagon lies. */
function copiesNear({ ref: { geo } }, c, reach) {
  const { y, i } = geo.sides[c][0], E = geo.hex[y].end[i], out = new Map(), n0 = E.n.map((v) => -v), k = inv(E.K), tiles = createTiles(geo, y);
  // all that lies near the one copy, for one length of it: every hexagon near any copy is one of these, moved by the pattern
  const edge = (t) => {
    const { y: z, M } = tiles.list[t], H = geo.hex[z], pts = H.corners || cornersOf(H);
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
    if (!out.get(key).some(([m]) => Math.abs(m[0] - n[0]) + Math.abs(m[1] - n[1]) + Math.abs(m[2] - n[2]) < 1e-6 * (1 + Math.abs(n[2])))) out.get(key).push([n, mdot(geo.hex[z].centre, n) > 0 ? 1 : -1]);
    for (const { id } of tiles.next(todo[a])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  return out;
}
/** Points all round a hexagon: its corners and some along its sides. */
function cornersOf(H) {
  const sides = H.sides.filter((s) => s.chord === undefined), pts = [], meet = (a, b) => { const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])], q = -mdot(c, c), r = (c[2] < 0 ? -1 : 1) / Math.sqrt(Math.max(1e-300, q)); return c.map((v) => v * r); };
  const corner = sides.map((s, k) => meet(sides[(k + sides.length - 1) % sides.length].n, s.n)).filter((p) => p.every(Number.isFinite) && p[2] < 1e6);
  corner.forEach((p, k) => { const q = corner[(k + 1) % corner.length]; for (let t = 0; t < 8; t++) { const u = p.map((v, j) => (1 - t / 8) * v + (t / 8) * q[j]), l = Math.sqrt(Math.max(1e-300, -mdot(u, u))); pts.push(u.map((v) => v / l)); } });
  return (H.corners = pts);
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
  const planes = sides.flatMap((side, k) => (side.s === 0 && open.has(side.c) ? [{ ...planeOf(cut, k), A: pieceOf[side.y], B: pieceOf[sides[side.other].y] }] : []));
  // the pieces: each moves as one, so that every cut between two of them opens by the same gap, as near as may be, square to the plane it lies in
  const m = pieces.length;
  if (m > 1) {
    const G = Array.from({ length: 3 * m }, () => new Float64Array(3 * m + 1));
    for (const { A, B, normal } of planes) {
      if (A === B) continue;
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) { const w = (1 - SLIP) * normal[i] * normal[j] + (i === j ? SLIP : 0); G[3 * A + i][3 * A + j] += w; G[3 * B + i][3 * B + j] += w; G[3 * A + i][3 * B + j] -= w; G[3 * B + i][3 * A + j] -= w; }
        G[3 * B + i][3 * m] += wide * normal[i]; G[3 * A + i][3 * m] -= wide * normal[i];
      }
    }
    // (together they stay where they are: the least push toward the middle)
    for (let i = 0; i < 3 * m; i++) G[i][i] += 1e-5;
    const S = solve(G);
    pieces.forEach((p, k) => { p.shift = [S[3 * k], S[3 * k + 1], S[3 * k + 2]]; });
  }
  for (let i = 0; i < n; i++) { const s = pieces[pieceOf[list[tile[i]].y]].shift; D[3 * i] = s[0]; D[3 * i + 1] = s[1]; D[3 * i + 2] = s[2]; }
  // a cut with one piece on both sides, a handle's own as he meets it first: the two ends bend away from each other, less and less with the way from the cut
  const gaps = Object.fromEntries(planes.map(({ c, A, B, normal }) => [c, A === B ? wide : dot(sub(pieces[B].shift, pieces[A].shift), normal)]));
  for (const { c, A, B, normal } of planes) {
    if (A !== B) continue;
    const near = copiesNear(cut, c, BEND), back = new Map();
    // (as far as half the way to its next copy, and beyond: the bends of two copies add up; at the copy itself the other's has died away)
    let room = BEND;
    for (const l of near.values()) for (let a = 0; a < l.length; a++) for (let b = 0; b < a; b++) { const x = Math.abs(mdot(l[a][0], l[b][0])); if (x > 1 + 1e-6) room = Math.min(room, 0.95 * Math.acosh(x)); }
    for (let i = 0; i < n; i++) {
      const t = list[tile[i]], l = near.get(2 * t.y + t.par);
      if (!l) continue;
      if (!back.has(tile[i])) back.set(tile[i], inv(t.M));
      const q = apply(back.get(tile[i]), [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
      let w = 0;
      for (const [line, way] of l) { const r = Math.abs(Math.asinh(q[0] * line[0] + q[1] * line[1] - q[2] * line[2])) / room; if (r < 1) w += way * (1 - r * r * (3 - 2 * r)); }
      if (w) for (let k = 0; k < 3; k++) D[3 * i + k] += w * (wide / 2) * normal[k];
    }
  }
  return { D, pieces, pieceOf, gaps, planes };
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
  eachPointOf(cut, y, (k, q) => { const d = E.kind === 'cusp' ? -q[2] : -mdot(q, E.P); if (d < least) { least = d; best = k; } });
  if (best >= 0) out.push(best);
  return out;
}

/** Beside the rim, on the outline of the body as the home eye sees it: a name there stands clear of the body, and says which side of the gap it is of. */
export function namesOn(cut) {
  const { ref: { st }, base: { eye, middle }, X, N, sides, twin } = cut, out = [], seen = new Set();
  st.pants.forEach((p, y) => p.forEach((e, i) => {
    if (e.twin || e.k !== undefined) return;
    const side = sides.find((x) => x.y === y && x.i === i), key = keyOf(e), s = side ? side.s : e.s;
    if (!side && e.c !== undefined && isJoint(st.cuts[e.c]) && seen.has(key + ':' + (s ?? ''))) return;
    seen.add(key + ':' + (s ?? ''));
    const points = side ? side.rim : pointsOfEnd(cut, y, i);
    let best = -1, most = -Infinity;
    // (the two names of a cut stand at one point of it)
    const lead = side && side.s === 1 ? sides[side.other].rim : points;
    lead.forEach((v, k) => { const d = sub(at3(X, v), middle), a = dot(d, eye), off = Math.hypot(...d.map((t, q) => t - a * eye[q])) + 1e-3 * a; if (off > most) { most = off; best = k; } });
    if (best < 0) return;
    const v = points[best], normal = at3(N, v);
    out.push({ key, c: e.c, s, f: e.f, y, i, point: v, x: at3(X, v), out: side ? unit(normal.map((t, q) => t + 0.8 * inward(cut, side, best)[q])) : normal });
  }));
  return out;
}
/** The way from the rim into the side's own piece, along the body, at the k-th of its points. */
function inward({ X, N }, { rim, s }, k) {
  const m = rim.length, a = at3(X, rim[(k + m - 1) % m]), b = at3(X, rim[(k + 1) % m]), t = unit(sub(b, a)), n = at3(N, rim[k]);
  // (a rim is told in the order of side 0, which has its pants on the left of it, seen from outside; the page's body is seen from inside by its pattern)
  const w = unit(cross(n, t));
  return s === 0 ? w.map((v) => -v) : w;
}

export function numbersOn(cut) {
  const { base: { eye, middle }, X, N, sides } = cut;
  return sides.filter((x) => x.s === 0).map((side) => {
    let best = 0, most = -Infinity;
    side.rim.forEach((v, k) => { const d = dot(sub(at3(X, v), middle), eye) + 0.2 * Math.min(0, dot(at3(N, v), eye)); if (d > most) { most = d; best = k; } });
    const points = [side.rim[best], sides[side.other].rim[best]];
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

export function endAt(cut, model, j, at) {
  const { tiles: { list }, triTile, tri, P, ref: { st, geo } } = cut, t = list[triTile[j]], v = [0, 1, 2].map((k) => 3 * tri[3 * j + k]), H = geo.hex[t.y];
  const p = [0, 1, 2].map((k) => at[0] * P[v[0] + k] + at[1] * P[v[1] + k] + at[2] * P[v[2] + k]), l = Math.sqrt(-mdot(p, p)), q = apply(inv(t.M), p.map((x) => x / l));
  let best = 0, least = Infinity;
  H.end.forEach((E, i) => { const d = E.kind === 'cuff' ? Math.abs(Math.asinh(mdot(q, E.n))) : E.kind === 'cusp' ? Math.max(0, 3 - Math.acosh(Math.max(1, q[2]))) : Math.acosh(Math.max(1, -mdot(q, E.P))); if (d < least) { least = d; best = i; } });
  const e = st.pants[t.y][best], side = cut.sides && cut.sides.find((x) => x.y === t.y && x.i === best);
  return { piece: cut.open ? cut.open.pieceOf[t.y] : 0, y: t.y, i: best, key: keyOf(e), c: e.c, f: e.f, s: side ? side.s : e.s, off: least };
}

// ---- the loop about two ends --------------------------------------------------------------------------------------------

/**
 * The closed geodesic about two ends of a piece, where the body has it: in order round the loop, for each of its points the triangle it is in (tri), the shares
 * of that triangle's corners (at, three a point), where it stands on the closed body (x) and the normal there (n). a, b: ends as the page's Cut takes them.
 * It goes over the body by the hexagons of the model that the line runs through: each lies once on the body.
 */
export function loopOn(body, model, [a, b]) {
  const { st, geo } = model, back = inv(st.view);
  let arc;
  try { arc = findArc(st, a, b, geo); } catch { return null; }
  if (!arc || arc.tooLong) return null;
  const { len } = arc, line = apply(back, arc.line), K = mul(back, arc.K), way = createTiles(geo, st.root, 0, mul(back, geo.M[st.root])), pointAt = (s) => { const c = Math.cosh(s), h = Math.sinh(s); return [K[0] * h + K[2] * c, K[3] * h + K[5] * c, K[6] * h + K[8] * c]; };
  const { tiles: { list }, triTile, tri, X, N, n } = body, { places } = placesOf(body, model, { places: new Float64Array(3 * n), whole: true }), { at } = standOn(body, model, true), byTile = new Map();
  for (let j = 0; j < triTile.length; j++) { if (!byTile.has(triTile[j])) byTile.set(triTile[j], []); byTile.get(triTile[j]).push(j); }
  const parts = [], F = inv(K);
  // hexagon by hexagon along the line
  let s = 0, t = way.find(pointAt(1e-6));
  for (let k = 0; k < 400 && s < len - 1e-9; k++) {
    const { y, par, M, sides } = way.list[t], H = geo.hex[y];
    let end = Infinity;
    for (let q = 0; q < sides.length; q += 3) {
      // (where the line leaves the hexagon: the first side it crosses from the inside)
      const u = sides[q] * K[0] + sides[q + 1] * K[3] - sides[q + 2] * K[6], v = sides[q] * K[2] + sides[q + 1] * K[5] - sides[q + 2] * K[8], x = Math.abs(u) > Math.abs(v) ? Math.atanh(-v / u) : NaN;
      if (x > s + 1e-9 && x < end && u > 0) end = x;
    }
    if (!(end < Infinity) || H.flat) return null;
    const local = apply(inv(M), line);
    for (const [own, js] of byTile) {
      if (list[own].y !== y || list[own].par !== par) continue;
      const Mt = at(own), l = apply(Mt, local), go = mul(mul(F, M), inv(Mt));
      for (const j of js) {
        const h = [0, 1, 2].map((q) => { const i = 3 * tri[3 * j + q]; return places[i] * l[0] + places[i + 1] * l[1] - places[i + 2] * l[2]; });
        if ((h[0] >= 0) === (h[1] >= 0) && (h[1] >= 0) === (h[2] >= 0)) continue;
        const ends = [];
        for (let q = 0; q < 3; q++) {
          const r = (q + 1) % 3;
          if ((h[q] >= 0) === (h[r] >= 0)) continue;
          const u = h[q] / (h[q] - h[r]), i = 3 * tri[3 * j + q], o = 3 * tri[3 * j + r], z = apply(go, [0, 1, 2].map((d) => (1 - u) * places[i + d] + u * places[o + d])), w = [0, 0, 0];
          w[q] = 1 - u; w[r] = u;
          ends.push({ s: Math.atanh(z[0] / z[2]), w });
        }
        ends.sort((p, q) => p.s - q.s);
        // (the walk ends in the hexagon it began in: that one is met twice, and each time gives the part between its own ends)
        const lo = Math.max(ends[0].s, s - 1e-9), hi = Math.min(ends[1].s, len);
        if (hi - lo > 1e-9) parts.push({ j, lo: ends[0].s, hi: ends[1].s, a: ends[0].w, b: ends[1].w });
      }
    }
    s = end;
    t = way.find(pointAt(s + 1e-7), t);
  }
  parts.sort((p, q) => p.lo + p.hi - q.lo - q.hi);
  if (!parts.length) return null;
  const out = { len, tri: [], at: [], x: [], n: [], whole: 0 };
  for (const p of parts) {
    // (the part that holds the beginning of the line begins there)
    let { lo, a: w } = p;
    if (lo < 0) { const u = -lo / (p.hi - lo); w = w.map((v, k) => (1 - u) * v + u * p.b[k]); lo = 0; }
    if (lo > len - 1e-9) continue;
    out.whole += Math.min(p.hi, len) - lo;
    const v = [0, 1, 2].map((k) => tri[3 * p.j + k]), mix = (A) => [0, 1, 2].map((q) => w[0] * A[3 * v[0] + q] + w[1] * A[3 * v[1] + q] + w[2] * A[3 * v[2] + q]);
    out.tri.push(p.j); out.at.push(...w); out.x.push(...mix(X)); out.n.push(...unit(mix(N)));
  }
  return { ...out, tri: Uint32Array.from(out.tri), at: Float64Array.from(out.at), x: Float64Array.from(out.x), n: Float64Array.from(out.n) };
}
