// open-sheet.js — a closed figure that wears its print, cut open: the one way in which every surface unfolds.
//
// His ask of Wed 23 Dec 2026, 22:45: "I want to make sure that all catalog surfaces and all the surfaces I've opened ... have consistent
// unfolding visualizations ... and also maybe redo the unfolding animations to be more pretty". Until then two engines did it, with a tile, a
// fold and an end of their own for each kind of surface.
//
// THE CUT. A figure with a front and a back (a ball with its cone points, its handles, its mirrors' rims all round) is two leaves, mirror images
// in the seams where they meet. The back stays whole: it is the middle of the tile. The front is cut from its middle, where the eye looks, to every
// end: to a cone's tip, to the nearest point of a rim. So it falls into petals, one for each seam, and each petal turns outward about its seam and
// comes to lie beside the back. (His words of 20 Dec: "make sure the things unfold from the front so it's easier to see this way".) A figure of one
// leaf, a plate or a hat, keeps the cut that its sheet has. The front is the side that the eye sees: one that is looked at from behind is turned round
// before it comes here (open-shape.js, paperOf), and then what was its back is cut.
//
// THE PAPER'S FRAME. x to the right, y up, z toward the eye, as the closed figure stands; and the open tile lies in the plane z = 0, turned so that
// its middle lies as the back did. The eye looks into the opened figure and sees the pattern from within, as it stands on the Pattern.
//
//   openSheet({ plane, pos, places, standard, tri, fade, rails, pinch, piece, folded, behind })  -> { n, closed, places, tri, fade, root, middle, petals, sides, mirrors, border }
//        plane      one of three-planes.js; pos: 3n numbers in the paper's frame about the figure's middle; places: n vectors; standard: the same
//                   for the tile that no Length and no Twist has changed, in which the cuts are straight lines (the places, where there is none);
//                   rails: the rims of its mirrors, pinch: the lines along which a cross-cap passes through itself, each a list of points in the paper's
//                   frame; piece: for each point the piece of the sheet it is on, where the sheet is made of pieces;
//                   folded: `standard` is given with the front laid on the back, both in one frame, as a cell and its mirror images are;
//                   behind: it has been turned round
//        closed     Float64Array, where each point of the sheet stands on the closed figure; places: where it lies in the pattern (n vectors), all in
//                   one frame, the back's
//        root       a triangle at the middle of the back; middle: the place that the picture of the tile is drawn about
//        petals     how many the front fell into, 0 for a figure that keeps its cut
//        sides      the motions that carry the tile to its neighbours across glued sides, each way: [{ g, edges, length }]
//        mirrors    the mirrors along its border: [{ g, edges, length }]
//        over, along  the points that are one on the closed figure, two and two: over a cross-cap's rim, where the sheet comes back turned over, and everywhere else
//        border     the border, round the tile: [{ from, to (points), side (number in sides, or −1), mirror (number in mirrors, or −1), points (all of them, in turn) }]
//
// Pure: no DOM, no GL.

import { I3, apply, det, mul } from './hyp.js';
import { PLANES, onto } from './three-planes.js';
import { createRest } from './in-steps.js';
import { FITS, NEAR, across, chord, fromLine, gluedOf, runsOf, sewn, wayOf } from './open-glue.js';
import { ALONE, aloneOf, borderOf, matesOf, nextOf } from './open-mates.js';
import { cleaned, evened, stitched } from './open-even.js';
import { halved, roundChart } from './open-halves.js';
import { straightened } from './open-straight.js';

export { wayOf };

const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];

/** Places carried by a motion, in steps. */
export function* carried(plane, g, places, rest) {
  const out = new Array(places.length);
  for (let i = 0; i < places.length; i++) { out[i] = plane.unit(apply(g, places[i])); if (!(i & 255)) yield* rest(); }
  return out;
}

/**
 * Of some triangles of the sheet, a mesh of its own in one frame: parts that hang together only through a glued edge are brought together over it, and the edge is
 * closed. mates: what lies beyond each side (open-mates.js); beside: where the sheet is cut, a side -> the one it is glued to, { a, b, f, k }; sides: all of the sides where
 * it is. -> { X, P, S, from, tri, src (the triangle that each was), at(f, i) (the number of the point i of the triangle f here), whole }
 */
function* leafOf(plane, { X, places, standard, tri, folded, near }, { mates, beside, sides }, faces, first, rest) {
  const n = X.length / 3, up = new Int32Array(tri.length / 3).fill(-1), find = (f) => { while (up[f] !== f) f = up[f] = up[up[f]]; return f; };
  for (const f of faces) up[f] = f;
  // its parts: the triangles that hang together by their edges (two petals of a pillow have a corner in common, and are two)
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    for (let k = 0; k < 3; k++) { const o = mates[3 * f + k], g = o < 0 ? -1 : Math.floor(o / 3); if (g >= 0 && g < f && up[g] >= 0) up[find(f)] = find(g); }
    if (!(i & 511)) yield* rest();
  }
  // (from a frame about the first part itself: the figure's own may stand nine off, and a part hung on it from there comes by numbers that are worn)
  const between = new Map(), parts = new Map([[find(first), { P: plane.kappa > 0 ? plane.toOrigin(places[tri[3 * first]]) : I3, S: I3 }]]);
  for (const x of sides) {
    const f = Math.floor(x / 3), o = beside.get(x);
    if (up[f] < 0 || !o || o.over || up[o.f] < 0) continue;
    // (over a handle's waist the leaf comes back to itself elsewhere in the cell: it goes on beyond it, and does not end there)
    if (folded && chord(standard[tri[x]], standard[o.a]) + chord(standard[tri[nextOf(x)]], standard[o.b]) > 1e-3) continue;
    const p = find(f), q = find(o.f);
    if (p === q) continue;
    const pair = { e: { a: tri[x], b: tri[nextOf(x)], f }, o }, l = between.get(p) || new Map();
    between.set(p, l);
    if (l.has(q)) l.get(q).push(pair); else l.set(q, [pair]);
  }
  for (const queue = [find(first)]; queue.length;) {
    const p = queue.shift(), at = parts.get(p);
    for (const [q, pairs] of between.get(p) || []) {
      if (parts.has(q)) continue;
      // (the longest stretch that one motion carries over: where a horn is thin an edge may have been glued to its neighbour's)
      let g = null, most = 0;
      for (const r of yield* runsOf(plane, tri, places, pairs, false, rest)) { const long = r.g ? r.at.reduce((s, i) => s + plane.dist(places[pairs[i].e.a], places[pairs[i].e.b]), 0) : 0; if (long > most) { most = long; g = r.g; } }
      const s = folded ? I3 : standard === places ? g : across(plane, tri, standard, standard, pairs);
      if (!g || !s) continue;
      parts.set(q, { P: mul(at.P, g), S: mul(at.S, s) }); queue.push(q);
    }
  }
  yield* rest();
  // its points once each: two along the cuts that lie together in the frame are one (and stand together on the figure, where the frame is not a cell's own)
  const cut = new Set();
  for (const x of sides) if (up[Math.floor(x / 3)] >= 0) { cut.add(tri[x]); cut.add(tri[nextOf(x)]); }
  let lone = 0;
  for (const f of faces) if (up[f] === f) lone++;
  const id = folded ? null : sewn(X, cut, near), together = new Map(), out = { X: [], P: [], S: [], from: [], tri: [], src: [], whole: lone === parts.size };
  // (the number of a point in the first part that has it, and in the others)
  const partAt = new Int32Array(n).fill(-1), number = new Int32Array(n), others = new Map(), laid = (g, p) => (g === I3 ? p : plane.unit(apply(g, p)));
  const cellOf = (S) => { const [x, y] = plane.flat(S); return [Math.round(x * 4096), Math.round(y * 4096)]; };
  out.at = (f, i) => {
    const p = find(f);
    if (partAt[i] === p) return number[i];
    if (partAt[i] >= 0) { const known = others.get(p * n + i); if (known !== undefined) return known; }
    const M = parts.get(p), S = laid(M.S, standard[i]), P = standard === places ? S : laid(M.P, places[i]);
    let k;
    if (cut.has(i)) {
      if (id) k = (together.get(id[i]) || []).find((j) => plane.dist(out.S[j], S) < 1e-4);
      else { const [x, y] = cellOf(S); for (let u = -1; u <= 1 && k === undefined; u++) for (let v = -1; v <= 1 && k === undefined; v++) k = (together.get(`${x + u},${y + v}`) || []).find((j) => plane.dist(out.S[j], S) < 1e-6); }
    }
    if (k === undefined) {
      k = out.X.length; out.X.push([X[3 * i], X[3 * i + 1], X[3 * i + 2]]); out.S.push(S); out.P.push(P); out.from.push(i);
      if (cut.has(i)) { const key = id ? id[i] : cellOf(S).join(), l = together.get(key); if (l) l.push(k); else together.set(key, [k]); }
    }
    if (partAt[i] < 0) { partAt[i] = p; number[i] = k; } else others.set(p * n + i, k);
    return k;
  };
  for (let t = 0; t < faces.length; t++) {
    const f = faces[t];
    if (!(t & 127)) yield* rest();
    if (!parts.has(find(f))) continue;
    const a = out.at(f, tri[3 * f]), b = out.at(f, tri[3 * f + 1]), c = out.at(f, tri[3 * f + 2]);
    if (a !== b && b !== c && a !== c) { out.tri.push(a, b, c); out.src.push(f); }
  }
  return out;
}

/** Edges put one after another: the points of the one round that they make, in turn; null where they make none, or more than one. */
function oneRound(edges) {
  const next = new Map(), out = [];
  for (const { a, b } of edges) { if (next.has(a)) return null; next.set(a, b); }
  if (!edges.length) return null;
  for (let i = edges[0].a; ;) { out.push(i); i = next.get(i); if (i === undefined) return null; if (i === out[0]) break; if (out.length > edges.length) return null; }
  return out.length === edges.length ? out : null;
}

/** The border of a leaf as one round of its points, and its edges: of the largest of its parts, where the end of a funnel is a part of its own. null where that part is no disc. */
function* roundOf(tri, n, rest) {
  const all = aloneOf(tri, yield* matesOf(tri, n, rest)), whole = oneRound(all);
  if (whole) return { ring: whole, edges: all };
  const up = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, size = new Map();
  for (let t = 0; t < tri.length; t += 3) { const a = find(tri[t]); up[find(tri[t + 1])] = a; up[find(tri[t + 2])] = a; }
  for (let t = 0; t < tri.length; t += 3) { const p = find(tri[t]); size.set(p, (size.get(p) || 0) + 1); }
  yield* rest();
  const main = [...size].reduce((a, b) => (b[1] > a[1] ? b : a))[0], edges = all.filter((e) => find(e.a) === main), ring = oneRound(edges);
  return ring && { ring, edges };
}

/** So near to a corner, as a share of the edge, a line that is cut along goes through the corner: it is moved there, and no sliver is left. */
const SNAP = 0.16;

/** So near to a side of its triangle, as a share of the triangle, a new point is put on that side: else a cut from it through the sliver between began a hair away from it, and the tile had two sides more, too short to be seen. */
const BESIDE = 0.12;

/** A leaf with a point of its own at the place s of its standard frame: a corner that is there, or one moved there, or a new one. -> its number */
function pointAt(plane, L, s) {
  const { S, tri, X, P } = L;
  let best = null;
  // (every triangle of the leaf is asked, some ten thousand: so with no arrays of their own)
  const on = (p, q) => s[0] * (p[1] * q[2] - p[2] * q[1]) + s[1] * (p[2] * q[0] - p[0] * q[2]) + s[2] * (p[0] * q[1] - p[1] * q[0]);
  for (let t = 0; t < tri.length; t += 3) {
    // (s as a sum of the three corners' vectors: all of one sign inside)
    const a = S[tri[t]], b = S[tri[t + 1]], c = S[tri[t + 2]], u = on(b, c), v = on(c, a), w = on(a, b), sum = u + v + w;
    if (!(Math.abs(sum) > 1e-14)) continue;
    const least = Math.min(u / sum, v / sum, w / sum);
    if (!best || least > best.least) best = { least, w: [u / sum, v / sum, w / sum], t };
  }
  if (!best || best.least < -0.05) return -1;
  const { w, t } = best, blend = (A) => [0, 1, 2].map((k) => w[0] * A[tri[t]][k] + w[1] * A[tri[t + 1]][k] + w[2] * A[tri[t + 2]][k]), k = w.indexOf(Math.max(...w));
  const least = w.indexOf(Math.min(...w)), side = !(w[k] > 0.6 && !L.fixed?.has(tri[t + k])) && w[least] < BESIDE;
  if (side) { const rest = 1 - w[least]; w[least] = 0; for (let i = 0; i < 3; i++) w[i] /= rest; }
  const x = blend(X), p = plane.unit(blend(P)), at = side ? (L.flat ?? plane).unit(blend(S)) : s;
  if (w[k] > 0.6 && !L.fixed?.has(tri[t + k])) { const i = tri[t + k]; X[i] = x; P[i] = p; S[i] = at; return i; }
  const i = X.length, [a, b, c] = [0, 1, 2].map((j) => tri[t + (least + j) % 3]);
  X.push(x); P.push(p); S.push(at); L.from.push(-1);
  if (!side) { tri.splice(t, 3, a, b, i, b, c, i, c, a, i); return i; }
  // (it lies on the side from b to c: the triangle beyond has it as well)
  for (let u = 0; u < tri.length; u += 3) for (let j = 0; j < 3; j++) if (tri[u + j] === c && tri[u + (j + 1) % 3] === b) { const d = tri[u + (j + 2) % 3]; tri.splice(u, 3, c, i, d); tri.push(i, b, d); u = tri.length; break; }
  tri.splice(t, 3, a, b, i); tri.push(a, i, c);
  return i;
}

/** A leaf cut along the straight way (in its standard frame) from its point `pole` as far as it goes through its point `aim`: no triangle has points on both sides of it. `on`: for each point the number of the line it is on, this one's being `line` */
/** Two sides of the tile that a glide brings one onto the other, and that bend by less than this where they meet, a ratio of lengths, are meant to be one straight side. */
const BENDS = 0.2;
/**
 * The place nearest to p of the flat plane that lies on the line of a glide which brings one corner of the tile to the next, and that one to the one after; null where there is no such glide, or it is far.
 * (The Klein bottle's tile is a triangle: one of its sides is two such, and was bent in its middle by seven degrees, for the middle of the figure's front lay beside the line)
 */
function onGlide(plane, ways, p) {
  const K = ways.length, step = (k) => mul(ways[(k + 1) % K], plane.inv(ways[k])), half = (a, b) => [0, 1, 2].map((i) => (a[i] + b[i]) / 2);
  let best = null;
  for (let k = 0; k < K; k++) {
    const h = step(k), next = step((k + 1) % K);
    if (!(det(h) < 0) || h.some((v, i) => Math.abs(v - next[i]) > 1e-3 * (1 + Math.abs(v)))) continue;
    // (half-way between a place and where the glide brings it is a place of its line, and twice the glide goes along that)
    const c = plane.unit(apply(ways[k], p)), to = plane.unit(apply(h, c)), far = plane.unit(apply(h, to)), m = half(c, to), x = far[0] - c[0], y = far[1] - c[1], l = Math.hypot(x, y);
    if (!(l > 1e-9)) continue;
    const along = ((c[0] - m[0]) * x + (c[1] - m[1]) * y) / (l * l), on = [m[0] + along * x, m[1] + along * y, 1], off = (4 * Math.hypot(on[0] - c[0], on[1] - c[1])) / l;
    if (off < BENDS && (!best || off < best.off)) best = { off, at: plane.unit(apply(plane.inv(ways[k]), on)) };
  }
  return best?.at ?? null;
}
/** Where a place of the flat plane is on the chart that the leaf is cut on; null outside of it. */
function chartOf(plane, { P, S, tri, flat }, [x, y]) {
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]], p = P[a], q = P[b], r = P[c], D = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    if (Math.abs(D) < 1e-14) continue;
    const v = ((x - p[0]) * (r[1] - p[1]) - (y - p[1]) * (r[0] - p[0])) / D, w = ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / D, u = 1 - v - w;
    if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) return (flat ?? plane).unit([0, 1, 2].map((k) => u * S[a][k] + v * S[b][k] + w * S[c][k]));
  }
  return null;
}

function* cutAlong(plane, L, pole, aim, on, number, rest) {
  const { S, X, P, from, tri } = L, flat = L.flat ?? plane, line = flat.line(S[pole], S[aim]), T = flat.toOrigin(S[pole]), way = apply(T, S[aim]), n = S.length, d = new Array(n), along = new Array(n);
  // how far each point is off the way, and how far along it (both are sums over a vector's numbers, so between two points they go straight)
  const ahead = [0, 1, 2].map((k) => T[k] * way[0] + T[3 + k] * way[1]);
  for (let i = 0; i < n; i++) { const p = S[i], v = flat.off(p, line); d[i] = Math.abs(v) < 1e-9 ? 0 : v; along[i] = ahead[0] * p[0] + ahead[1] * p[1] + ahead[2] * p[2]; if (!(i & 1023)) yield* rest(); }
  d[pole] = d[aim] = 0;
  const lies = (i) => { if (i !== pole) on[i] = number; };
  const crossing = (a, b) => { if (!(d[a] * d[b] < 0)) return -1; const s = d[a] / (d[a] - d[b]); return along[a] + s * (along[b] - along[a]) > 0 ? s : -1; };
  // corners that are nearly on it are moved onto it, each along the edge that crosses it nearest to it. (Most triangles have nothing to do with the way: `met` are those that may)
  const nearest = new Map(), met = [];
  for (let t = 0; t < tri.length; t += 3) {
    if (!(t % 3072)) yield* rest();
    const x = d[tri[t]], y = d[tri[t + 1]], z = d[tri[t + 2]];
    if ((x > 0 && y > 0 && z > 0) || (x < 0 && y < 0 && z < 0)) continue;
    met.push(t);
    for (let k = 0; k < 3; k++) {
      const a = tri[t + k], b = tri[t + (k + 1) % 3], s = crossing(a, b);
      if (d[a] === 0 && along[a] > 0) lies(a);
      if (s < 0) continue;
      for (const [i, j, w] of [[a, b, s], [b, a, 1 - s]]) if (w < SNAP && !L.fixed.has(i) && (!nearest.has(i) || nearest.get(i).x > w)) nearest.set(i, { x: w, j });
    }
  }
  const about = new Map([...nearest.keys()].map((i) => [i, []]));
  for (let t = 0; t < tri.length; t += 3) { for (let k = 0; k < 3; k++) about.get(tri[t + k])?.push(tri[t + (k + 1) % 3], tri[t + (k + 2) % 3]); if (!(t % 1536)) yield* rest(); }
  for (const [i, { x, j }] of nearest) {
    // (one that is on the border stays on it: it is moved along a border edge alone. And none is moved past the line between two of its neighbours: that triangle would be turned over)
    if ((L.edge.has(i) && !L.edge.has(j)) || d[j] === 0) continue;
    const p = plane.unit(mix(P[i], P[j], x)), u = about.get(i);
    let over = false;
    for (let k = 0; k < u.length && !over; k += 2) over = wayOf(plane, P[i], P[u[k]], P[u[k + 1]]) * wayOf(plane, p, P[u[k]], P[u[k + 1]]) < 0;
    if (over) continue;
    X[i] = mix(X[i], X[j], x); P[i] = p; S[i] = flat.unit(mix(S[i], S[j], x)); along[i] += x * (along[j] - along[i]); d[i] = 0; lies(i); L.fixed.add(i);
  }
  const made = new Map(), N = 2 * n + 3 * met.length;
  const between = (a, b) => {
    const key = a < b ? a * N + b : b * N + a, had = made.get(key);
    if (had !== undefined) return had;
    const s = d[a] / (d[a] - d[b]), i = X.length;
    X.push(mix(X[a], X[b], s)); P.push(plane.unit(mix(P[a], P[b], s))); S.push(flat.unit(mix(S[a], S[b], s))); from.push(-1); d.push(0); along.push(along[a] + s * (along[b] - along[a])); on[i] = number; L.fixed.add(i);
    if (L.edge.has(a) && L.edge.has(b)) L.edge.add(i);
    made.set(key, i);
    return i;
  };
  const gap = (p, q) => flat.dist(S[p], S[q]), put = (t, ...v) => { for (let k = 0; k < 3; k++) tri[t + k] = v[k]; for (let k = 3; k < v.length; k++) tri.push(v[k]); };
  for (const t of met) {
    const v = [tri[t], tri[t + 1], tri[t + 2]], crossed = [0, 1, 2].filter((k) => crossing(v[k], v[(k + 1) % 3]) >= 0);
    if (!crossed.length) continue;
    if (crossed.length === 1) {
      // from the corner that is on it to the side across (and where the way begins or ends inside a triangle, the side it leaves by is cut in two all the same: its neighbour has it so)
      const k = crossed[0], a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], i = between(a, b);
      put(t, a, i, c, i, b, c);
      continue;
    }
    const k = [0, 1, 2].find((x) => !crossed.includes(x)), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], i = between(b, c), j = between(c, a);
    // (the four-sided part along its shorter way across)
    if (gap(a, i) < gap(b, j)) put(t, a, b, i, a, i, j, j, i, c); else put(t, a, b, j, b, i, j, j, i, c);
  }
  yield* rest();
}

/**
 * The petal that each triangle of a front is of, once it is cut from its middle to every end: what still hangs together with the seam; `seams`: a border edge, a · points + b ->
 * the seam it is of; `on`: the line that a point is on. A sliver between two cuts hangs together with none, and goes with a triangle beside it.
 */
function* petalsOf({ tri, X }, pole, on, seams, rest) {
  const n = X.length, m = tri.length / 3, out = new Int32Array(m).fill(-1), queue = new Int32Array(m), mates = yield* matesOf(tri, n, rest);
  const cut = (a, b) => (a === pole ? on[b] !== undefined : b === pole ? on[a] !== undefined : on[a] !== undefined && on[a] === on[b]);
  let tail = 0;
  for (let x = 0; x < tri.length; x++) if (mates[x] === ALONE) { const f = Math.floor(x / 3), s = seams.get(tri[x] * n + tri[nextOf(x)]); if (s !== undefined && out[f] < 0) { out[f] = s; queue[tail++] = f; } }
  for (const past of [false, true]) for (let q = 0; q < tail; q++) {
    const f = queue[q];
    if (!(q & 255)) yield* rest();
    for (let x = 3 * f; x < 3 * f + 3; x++) {
      const o = mates[x], g = o < 0 ? -1 : Math.floor(o / 3);
      if (g < 0 || out[g] >= 0 || (!past && cut(tri[x], tri[nextOf(x)]))) continue;
      out[g] = out[f]; queue[tail++] = g;
    }
  }
  return out;
}

/** Why the last figure asked was not cut into petals: for a test to say. */
export const why = { last: '' };
const no = (reason) => { why.last = reason; return null; };

/** The triangles of the front and of the back: by the pieces that the sheet was made of, each of which is on one side; or by where each triangle stands. null where there are no two such sides. */
function* sidesOfEye(plane, { X, standard, tri, piece, folded, behind }, tall, rest) {
  const m = tri.length / 3, high = new Float64Array(m), flat = 2e-3 * tall, split = (front) => { const out = [[], []]; for (let f = 0; f < m; f++) out[front(f) ? 0 : 1].push(f); return out[0].length && out[1].length ? out : null; };
  for (let f = 0; f < m; f++) high[f] = (X[3 * tri[3 * f] + 2] + X[3 * tri[3 * f + 1] + 2] + X[3 * tri[3 * f + 2] + 2]) / 3;
  yield* rest();
  // (of a cell and its mirror images the cell is the back, though its end at a mirror with corners may stand forward; and seen from behind the front. In the cell's own frame the images' triangles run the other way round)
  if (folded) {
    const way = new Float64Array(m);
    let cell = 0;
    for (let f = 0; f < m; f++) {
      const a = tri[3 * f], b = tri[3 * f + 1], c = tri[3 * f + 2];
      way[f] = wayOf(plane, standard[a], standard[b], standard[c]);
      if (piece[a] === 0 && piece[b] === 0 && piece[c] === 0) cell += way[f];
      if (!(f & 511)) yield* rest();
    }
    return split((f) => (behind ? -way[f] : way[f]) * cell < 0 || (way[f] === 0 && high[f] > 0));
  }
  if (piece) {
    const by = new Map();
    // (a point of a crease is counted to one of its two pieces: a triangle with points of two of them goes by where it stands)
    for (let f = 0; f < m; f++) { const p = piece[tri[3 * f]]; if (p !== piece[tri[3 * f + 1]] || p !== piece[tri[3 * f + 2]]) continue; let v = by.get(p); if (!v) by.set(p, v = [0, 0]); v[high[f] > 0 ? 0 : 1] += Math.abs(high[f]); }
    yield* rest();
    if (by.size > 1 && [...by.values()].every(([a, b]) => Math.min(a, b) < 0.35 * (a + b))) return split((f) => { const p = piece[tri[3 * f]], [a, b] = by.get(p); return p === piece[tri[3 * f + 1]] && p === piece[tri[3 * f + 2]] ? a > b : high[f] > 0; });
  }
  for (let t = 0; t < 3 * m; t += 3) { const a = X[3 * tri[t] + 2], b = X[3 * tri[t + 1] + 2], c = X[3 * tri[t + 2] + 2]; if (Math.max(a, b, c) > flat && Math.min(a, b, c) < -flat) return null; }
  return split((f) => high[f] > 0);
}

/**
 * The front and the back, with the few triangles of the one that stand alone among those of the other counted to where they stand: where a figure's sheet is
 * folded over, or a triangle is as thin as a line, the way that it runs round says nothing of its side. And at the tip of a cross-cap's line a triangle may lie in the
 * plane between front and back: there the sheet goes on over the line, from the one side to the other. inPlane: does a triangle lie so?
 */
function* gathered(two, tri, mates, beside, inPlane, rest) {
  const m = tri.length / 3, up = Int32Array.from({ length: m }, (_, f) => f), find = (f) => { while (up[f] !== f) f = up[f] = up[up[f]]; return f; }, isFront = new Uint8Array(m), size = new Int32Array(m);
  for (const f of two[0]) isFront[f] = 1;
  for (const [x, o] of beside) { const f = Math.floor(x / 3); if (o.over && isFront[f] === isFront[o.f] && inPlane(f)) isFront[f] = 1 - isFront[f]; }
  for (let x = 0; x < 3 * m; x++) {
    const f = Math.floor(x / 3), over = mates[x] < 0 ? beside.get(x) : null, g = mates[x] >= 0 ? Math.floor(mates[x] / 3) : over && !over.over ? over.f : -1;
    if (g >= 0 && isFront[g] === isFront[f]) up[find(f)] = find(g);
    if (!(x & 1023)) yield* rest();
  }
  for (let f = 0; f < m; f++) size[find(f)]++;
  yield* rest();
  const out = [[], []];
  for (let f = 0; f < m; f++) out[(isFront[f] === 1) === (size[find(f)] >= FEW * m) ? 0 : 1].push(f);
  return out;
}
/** A part of so small a share of all the triangles is none of the sheet's own. */
const FEW = 0.004;

/** Whether two layouts of the same points are the same but for a motion: told by points that lie not far out in either. */
function alike(plane, P, S) {
  const near = P.map((_, i) => i).filter((i) => P[i][2] < 60 && S[i][2] < 60), step = Math.max(1, Math.floor(near.length / 40)), some = near.filter((_, k) => !(k % step));
  if (some.length < 8) return false;
  for (const i of some) for (const j of some) { const d = plane.dist(S[i], S[j]); if (Math.abs(plane.dist(P[i], P[j]) - d) > 1e-5 * (1 + d)) return false; }
  return true;
}

/** The triangle that the axis of the eye goes through, of those that stand higher than `least`; −1 where it meets none. */
function overAxis(X, tri, least) {
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2];
    if (X[a + 2] < least || X[b + 2] < least || X[c + 2] < least) continue;
    const u = X[a] * X[b + 1] - X[a + 1] * X[b], v = X[b] * X[c + 1] - X[b + 1] * X[c], w = X[c] * X[a + 1] - X[c + 1] * X[a];
    if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) return t / 3;
  }
  return -1;
}

/** The cut of a figure with a front and a back: the whole back and the front's petals about it; null where the figure is of another kind. */
function* petals(plane, figure, rest) {
  const { near, pinch } = figure;
  let { X, tri } = figure, n0 = X.length / 3, low = 0, high = 0;
  for (let i = 2; i < X.length; i += 3) { low = Math.min(low, X[i]); high = Math.max(high, X[i]); }
  const tall = high - low;
  if (!(low < -0.12 * tall && high > 0.12 * tall)) return no('one leaf');
  let two = yield* sidesOfEye(plane, figure, tall, rest);
  yield* rest();
  // (one sheet all round is cut in two first. Not a band, which the axis of the eye goes through the hole of: it has no middle to be cut from, and opens as it is)
  if (!two && overAxis(X, tri, 0.3 * high) < 0) return no('no middle');
  let mates = yield* matesOf(tri, n0, rest), cuts = aloneOf(tri, mates), glued = yield* gluedOf(X, cuts, near, pinch, figure.folded ? figure.standard : null, figure.known, rest);
  if (!two) {
    const half = yield* halved(plane, figure, cuts, glued, tall, rest);
    if (!half) return no('no front and back');
    ({ X, tri } = figure = half); n0 = X.length / 3; two = yield* sidesOfEye(plane, figure, tall, rest);
    if (!two) return no('no front and back');
    mates = yield* matesOf(tri, n0, rest); cuts = aloneOf(tri, mates); glued = yield* gluedOf(X, cuts, near, pinch, null, figure.known, rest);
  }
  // what lies beside each triangle where the sheet is cut
  const beside = new Map();
  for (const [e, o] of glued) beside.set(3 * e.f + e.k, o);
  const inPlane = (f) => [0, 1, 2].every((k) => Math.abs(X[3 * tri[3 * f + k] + 2]) < 1e-6 * tall);
  const [front, back] = yield* gathered(two, tri, mates, beside, inPlane, rest), isFront = new Uint8Array(tri.length / 3);
  for (const f of front) isFront[f] = 1;
  const sheet = { mates, beside, sides: cuts.map((e) => 3 * e.f + e.k) };
  // the middle of the back: where the axis of the eye comes out of it
  let floor = back[0], most = -Infinity;
  for (const f of back) { const a = 3 * tri[3 * f], b = 3 * tri[3 * f + 1], c = 3 * tri[3 * f + 2], v = -(X[a + 2] + X[b + 2] + X[c + 2]) / 3 - (2 * Math.hypot(X[a] + X[b] + X[c], X[a + 1] + X[b + 1] + X[c + 1])) / 3; if (v > most) { most = v; floor = f; } }
  yield* rest();
  // (and that of the front: a leaf begun at one of its ends has the other end sixteen off)
  let roof = front[0]; most = -Infinity;
  for (const f of front) { const a = 3 * tri[3 * f], b = 3 * tri[3 * f + 1], c = 3 * tri[3 * f + 2], v = (X[a + 2] + X[b + 2] + X[c + 2]) / 3 - (2 * Math.hypot(X[a] + X[b] + X[c], X[a + 1] + X[b + 1] + X[c + 1])) / 3; if (v > most) { most = v; roof = f; } }
  const B = yield* leafOf(plane, figure, sheet, back, floor, rest), A = yield* leafOf(plane, figure, sheet, front, roof, rest);
  if (!A.whole || !B.whole) return no(`in parts: front ${A.whole}, back ${B.whole}`);
  // (each about its own middle: far out the numbers are large, and a motion told by them is none. And where no Length and no Twist has changed the tile, as the cell
  // itself has it: a piece far from the middle comes by a long way of motions, and has lost digits)
  for (const L of [A, B]) if (figure.folded && alike(plane, L.P, L.S)) L.P = L.S.slice();
  for (const L of [A, B]) L.P = yield* carried(plane, plane.toOrigin(middleOfPlaces(plane, L.P)), L.P, rest);
  const own = yield* roundOf(A.tri, A.X.length, rest);
  if (!own) return no('the front is no disc');
  // Round the front: which of its edges are seams, and the motion that brings the front beside the back over each. (Back and front as one list of triangles.)
  const { ring } = own, N = ring.length, k0 = B.X.length, F0 = B.tri.length / 3, both = B.tri.slice(), bothP = B.P.concat(A.P), backAt = new Int32Array(tri.length / 3).fill(-1), edgeAt = new Map(own.edges.map((e) => [e.a, e]));
  for (const i of A.tri) both.push(i + k0);
  B.src.forEach((f, t) => { backAt[f] = t; });
  const ringSide = new Map(ring.map((a, i) => { const { f, k } = edgeAt.get(a); return [a * n0 + ring[(i + 1) % N], 3 * A.src[f] + k]; }));
  yield* rest();
  const seam = ring.map((a, i) => {
    const b = ring[(i + 1) % N], { f, k } = edgeAt.get(a), x = 3 * A.src[f] + k, o = beside.get(x), direct = mates[x];
    // (what the sheet has beyond it, or what is glued to it; a triangle of the front is no seam)
    const e = o ? (isFront[o.f] ? null : o) : direct < 0 || isFront[Math.floor(direct / 3)] ? null : { a: tri[x], b: tri[nextOf(x)], f: Math.floor(direct / 3) };
    return e && backAt[e.f] >= 0 ? { e: { a: B.at(e.f, e.a), b: B.at(e.f, e.b), f: backAt[e.f] }, o: { a: a + k0, b: b + k0, f: f + F0 } } : null;
  });
  yield* rest();
  const runs = (yield* runsOf(plane, both, bothP, seam, true, rest)).map((r) => ({ ...r, end: !r.g }));
  const seams = runs.filter((r) => !r.end);
  if (seams.length < 2) return no(`seams: ${seams.length}`);
  // the ends, between each seam and the next: a tip, or the foremost point of a rim. (A handle's waist is such a rim twice, once from either side, and a cross-cap's line four times: they take one
  // place. By themselves two sides of a waist whose top is flat took two points beside each other, and the tile had a side between them, a hair long.)
  const aims = [], taken = [], placeOf = (p) => A.X[p].map((x) => Math.round(1e5 * x)).join();
  runs.forEach((r, i) => {
    if (r.end) return;
    const after = runs[(i + 1) % runs.length];
    if (!after.end) { aims.push({ point: ring[after.at[0]], tip: true }); return; }
    const pts = [...after.at.map((k) => ring[k]), ring[(after.at[after.at.length - 1] + 1) % N]], places = pts.map(placeOf), twin = taken.find((t) => places.includes(t.place) && t.places.has(places[pts.length >> 1]));
    let best = pts[0], top = -Infinity;
    // (of two that stand equally far to the front the one nearer the middle of the rim)
    pts.forEach((p, k) => { const v = twin ? places[k] === twin.place : A.X[p][2] - 1e-4 * tall * Math.abs(k / (pts.length - 1) - 0.5); if (v > top) { top = v; best = p; } });
    if (!twin) taken.push({ place: placeOf(best), places: new Set(places) });
    aims.push({ point: best, tip: false });
  });
  if (figure.halves) { A.S = yield* roundChart(plane, A, ring, aims.map(({ point }) => ring.indexOf(point)), rest); A.flat = PLANES[0]; }
  // the middle of the front: over the middle of the back
  A.fixed = new Set(ring); A.edge = new Set(ring);
  yield* rest();
  let pole = -1, least = Infinity;
  const tops = A.X.map((x, i) => i).filter((i) => A.X[i][2] > 0.3 * high);
  for (const i of tops) { const v = Math.hypot(A.X[i][0], A.X[i][1]) - 1e-3 * A.X[i][2]; if (v < least) { least = v; pole = i; } }
  if (pole < 0 || A.edge.has(pole)) return no('no middle');
  if (least > 0.004 * tall) {
    // (between its points: in the triangle that the axis goes through)
    let s = null;
    for (let t = 0; t < A.tri.length && !s; t += 3) {
      const [a, b, c] = [A.tri[t], A.tri[t + 1], A.tri[t + 2]], [p, q, r] = [A.X[a], A.X[b], A.X[c]];
      if (p[2] + q[2] + r[2] < high) continue;
      const D = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      if (Math.abs(D) < 1e-12) continue;
      const u = ((q[0]) * (r[1]) - (q[1]) * (r[0])) / D, v = ((r[0]) * (p[1]) - (r[1]) * (p[0])) / D, w = 1 - u - v;
      if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) s = (A.flat ?? plane).unit([0, 1, 2].map((k) => u * A.S[a][k] + v * A.S[b][k] + w * A.S[c][k]));
    }
    if (s) { const i = pointAt(plane, A, s); if (i >= 0) pole = i; }
  }
  // (the corners of the tile are this place, brought over each seam. Over a cross-cap of the flat plane three of them follow one another by one glide, and are on one line only where the place is on the glide's own)
  const onLine = plane.kappa ? null : onGlide(plane, seams.map((r) => r.g), A.P[pole]);
  if (onLine) { const s = chartOf(plane, A, onLine), i = s ? pointAt(plane, A, s) : -1; if (i >= 0) pole = i; }
  A.fixed.add(pole);
  yield* rest();
  const K = seams.length, on = [], seamAt = new Map(seams.flatMap((r, k) => r.at.map((i) => [i, k])));
  for (let k = 0; k < aims.length; k++) yield* cutAlong(plane, A, pole, aims[k].point, on, k, rest);
  const petal = yield* petalsOf(A, pole, on, new Map([...seamAt].map(([i, k]) => [ring[i] * A.X.length + ring[(i + 1) % N], k])), rest);
  const out = { closed: [], places: [], tri: [], from: [] }, put = (x, p, i) => { out.closed.push(...x); out.places.push(p); out.from.push(i); return out.places.length - 1; };
  B.X.forEach((x, i) => put(x, B.P[i], B.from[i]));
  for (const i of B.tri) out.tri.push(i);
  // (the points of a seam are the back's own)
  const g = seams.map((r) => r.g), sewnTo = seams.map(() => new Map());
  seams.forEach((r, k) => { for (const i of r.at) if (seam[i]) { sewnTo[k].set(ring[i], seam[i].e.a); sewnTo[k].set(ring[(i + 1) % N], seam[i].e.b); } });
  yield* rest();
  const wayRound = (L) => { let sum = 0; for (let t = 0; t < L.tri.length; t += 3) if (L.P[L.tri[t]][2] < 30) sum += wayOf(plane, L.P[L.tri[t]], L.P[L.tri[t + 1]], L.P[L.tri[t + 2]]); return Math.sign(sum) || 1; }, facing = wayRound(A) * wayRound(B);
  const number = seams.map(() => new Map()), corners = [], F1 = out.tri.length / 3;   // (corners: of each triangle of the front as it is in the tile, its points in the leaf)
  for (let t = 0; t < A.tri.length; t += 3) {
    if (!(t % 768)) yield* rest();
    const v = [A.tri[t], A.tri[t + 1], A.tri[t + 2]], k = petal[t / 3];
    const [a, b, c] = v.map((i) => {
      if (sewnTo[k].has(i)) return sewnTo[k].get(i);
      if (!number[k].has(i)) number[k].set(i, put(A.X[i], plane.unit(apply(g[k], A.P[i])), A.from[i]));
      return number[k].get(i);
    });
    // (over a cross-cap the sheet comes back turned over, and in a cell's own frame the front is a mirror image: in the tile all triangles run one way round)
    if (det(g[k]) * facing > 0) { out.tri.push(a, b, c); corners.push(v); } else { out.tri.push(a, c, b); corners.push([v[0], v[2], v[1]]); }
  }
  // What is glued to what round the tile: along the front's cuts the same edge of the leaf in the petal beside, and everywhere else what the sheet had glued there.
  // (Known from the cut, and not found again by what stands together: at the end of a horn all of it does.)
  const about = new Map(), leaf = new Map(), ofBack = new Map(), swap = (e) => ({ ...e, a: e.b, b: e.a }), pairOf = (u, w) => (u < w ? u * A.X.length + w : w * A.X.length + u), cutUp = [];
  const edges = aloneOf(out.tri, yield* matesOf(out.tri, out.places.length, rest));
  for (const e of edges) {
    if (e.f < F1) { ofBack.set(3 * B.src[e.f] + e.k, e); continue; }
    e.u = corners[e.f - F1][e.k]; e.w = corners[e.f - F1][(e.k + 1) % 3];
    const key = pairOf(e.u, e.w), l = leaf.get(key);
    if (l) l.push(e); else leaf.set(key, [e]);
    cutUp.push(e);
  }
  yield* rest();
  // (where a side of the sheet is on the tile now, its ends in the order asked)
  const onTile = (o) => {
    if (!isFront[o.f]) { const e = ofBack.get(3 * o.f + o.k); return e && (e.a === B.at(o.f, o.a) ? e : swap(e)); }
    const u = A.at(o.f, o.a), e = (leaf.get(pairOf(u, A.at(o.f, o.b))) || [])[0];
    return e && (e.u === u ? e : swap(e));
  };
  const tell = (e, o) => { if (o) about.set(3 * e.f + e.k, o); };
  for (const [side, e] of ofBack) { const o = beside.get(side); if (o) tell(e, onTile(o)); }
  let asked = 0;
  for (const e of cutUp) {
    if (!(asked++ & 511)) yield* rest();
    const l = leaf.get(pairOf(e.u, e.w));
    if (l.length === 2) { const o = l[l[0] === e ? 1 : 0]; tell(e, o.u === e.u ? o : swap(o)); continue; }
    const straight = ringSide.get(e.u * n0 + e.w), side = straight ?? ringSide.get(e.w * n0 + e.u), o = side === undefined ? undefined : beside.get(side);
    if (o) tell(e, onTile(straight === undefined ? swap(o) : o));
  }
  // (the back's triangle at its middle, among the triangles as they are now)
  let root = 0, best = Infinity;
  for (let t = 0; t < B.tri.length; t += 3) { let x = 0, y = 0; for (let k = 0; k < 3; k++) { x += B.X[B.tri[t + k]][0] / 3; y += B.X[B.tri[t + k]][1] / 3; } const z = B.X[B.tri[t]][2], v = Math.hypot(x, y) - 0.02 * Math.abs(z); if (z < 0 && v < best) { best = v; root = t / 3; } }
  why.last = '';
  yield* rest();
  return { ...out, root, about, edges, petals: K, first: figure.first, runs: runs.map((r) => [r.end ? 'end' : 'seam', r.at.length]) };
}

/** The sheet as the figure has it cut: for a plate, a hat, a donut, a band. */
const asCut = ({ X, places, tri, first }) => ({ closed: Array.from(X), places: places.slice(), tri: Array.from(tri), from: places.map((_, i) => i), first, root: -1, petals: 0 });

/** So many ways out from the middle are looked along for the places that lie farthest. */
const ROUND = 128;
/** The middle of the smallest disc that holds the places, near enough (Badoiu and Clarkson: a step toward the farthest, shorter each time). Only the farthest each way out count. */
export function middleOfPlaces(plane, places) {
  let c = places[0].slice();
  for (const p of places) for (let k = 0; k < 3; k++) c[k] += p[k];
  c = plane.unit(c);
  const T = plane.toOrigin(c), far = new Float64Array(ROUND).fill(-Infinity), last = new Array(ROUND).fill(null);
  for (const p of places) {
    const x = T[0] * p[0] + T[1] * p[1] + T[2] * p[2], y = T[3] * p[0] + T[4] * p[1] + T[5] * p[2], z = T[6] * p[0] + T[7] * p[1] + T[8] * p[2], d = plane.kappa > 0 ? z : plane.kappa < 0 ? -z : x * x + y * y, k = Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 0.5) * ROUND * (1 - 1e-9));
    if (d > far[k]) { far[k] = d; last[k] = p; }
  }
  const some = last.filter(Boolean);
  for (let k = 1; k <= 80; k++) {
    let best = null, most = -1;
    for (const p of some) { const d = plane.dist(c, p); if (d > most) { most = d; best = p; } }
    if (!(most > 1e-9)) break;
    const t = 1 / (k + 1);
    if (!plane.kappa) c = mix(c, best, t);
    else { const f = plane.kappa > 0 ? Math.sinh : Math.sin, a = f(most * (1 - t)), b = f(most * t); c = plane.unit([a * c[0] + b * best[0], a * c[1] + b * best[1], a * c[2] + b * best[2]]); }
  }
  return c;
}

/** The glued sides and the mirrors of the open sheet: each stretch of its border, and the motion over it. */
/** The parts of a border whose motions are known: as `runsOf` tells them. */
function runsBy(motion, loop) {
  const runs = [], by = loop.map((e) => motion.get(3 * e.f + e.k) ?? null);
  by.forEach((side, i) => { const run = runs[runs.length - 1]; if (run && run.side === side) run.at.push(i); else runs.push({ at: [i], side, g: side?.g ?? null }); });
  if (runs.length > 1 && runs[0].side === runs[runs.length - 1].side) runs[0].at = [...runs.pop().at, ...runs[0].at];
  return runs;
}

function* sidesOf(plane, sheet, { near, rails, pinch, known }, rest) {
  const { closed, places, tri } = sheet, edges = sheet.edges ?? aloneOf(tri, yield* matesOf(tri, places.length, rest)), found = sheet.about ? null : yield* gluedOf(closed, edges, near, pinch, null, known, rest), about = new Map(edges.map((e) => [e, sheet.about ? sheet.about.get(3 * e.f + e.k) : found.get(e)]).filter(([, o]) => o)), next = new Map(edges.map((e) => [e.a, e]));
  yield* rest();
  const long = (e) => plane.dist(places[e.a], places[e.b]), sum = (list) => list.reduce((s, e) => s + long(e), 0), c = middleOfPlaces(plane, places);
  // (two motions are one where they carry three places of the tile alike)
  const three = [c, places[edges[0].a], places[edges[Math.floor(edges.length / 3)].a], places[edges[Math.floor((2 * edges.length) / 3)].a]], same = (g, h) => three.every((p) => plane.dist(plane.unit(apply(g, p)), plane.unit(apply(h, p))) < 2e-3);
  const sides = [], mirrors = [], border = [], done = new Set(), over = [], along = [], rounds = [];
  // (which points are one on the closed figure, and whether the sheet comes back turned over there: the triangle beside then runs the same way along the edge)
  for (const [e, o] of about) { const same3 = [0, 1, 2].some((k) => tri[3 * o.f + k] === o.a && tri[3 * o.f + (k + 1) % 3] === o.b), list = same3 ? over : along; list.push([e.a, o.a], [e.b, o.b]); }
  const note = (list, g, own) => { let i = list.findIndex((s) => same(s.g, g)); if (i < 0) { i = list.length; list.push({ g, edges: 0, length: 0 }); } list[i].edges += own.length; list[i].length += sum(own); return i; };
  for (const first of edges) {
    if (done.has(first)) continue;
    const loop = [];
    for (let e = first; e && !done.has(e); e = next.get(e.b)) { done.add(e); loop.push(e); }
    rounds.push(loop);
    for (const { at, g, spare } of sheet.motion ? runsBy(sheet.motion, loop) : yield* runsOf(plane, tri, places, loop.map((e) => ({ e, o: about.get(e) })), loop[loop.length - 1].b === first.a, rest)) {
      yield* rest();
      const own = at.map((i) => loop[i]);
      if (g) { border.push({ from: own[0].a, to: own[own.length - 1].b, side: note(sides, g, own), mirror: -1, spare, edges: own }); continue; }
      // what is glued to nothing: along a mirror's rim, line by line, or an end
      // (along the rim and not across it: the last row of a needle is so narrow that all of it is as near to the rim as that)
      const isRim = (e) => { const [p, q] = [e.a, e.b].map((i) => [closed[3 * i], closed[3 * i + 1], closed[3 * i + 2]]), tall = near / NEAR, l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); return rails.some((r) => { const off = fromLine(p, r) + fromLine(q, r); return off < 3e-3 * tall && (off < l / 2 || l < 1e-6 * tall); }); };
      let line = null;
      for (const e of own) {
        // (a sharp corner of a closed plate is round, and a little off its rail there: what goes on along the mirror's own line is that mirror's. ∗632 and ∗442 had a gap in their red so)
        const on = isRim(e), last = border[border.length - 1], l = long(e), straightOn = line && last === line && line.rim && (l < 1e-6 || Math.abs(plane.off(places[e.b], line.l)) < FITS * l);
        if (line && last === line && (line.rim ? straightOn : !on)) {
          line.edges.push(e); line.to = e.b;
          if (on) { line.sure = e.b; if (plane.kappa >= 0 || plane.dist(places[line.from], places[e.b]) < Math.PI / 2) line.l = plane.line(places[line.from], places[e.b]); }
          continue;
        }
        border.push(line = { from: e.a, to: e.b, sure: e.b, side: -1, mirror: -1, rim: on, edges: [e], l: on && l > 1e-6 ? plane.line(places[e.a], places[e.b]) : [0, 0, 0] });
      }
    }
  }
  // (a loop may have begun in the middle of a mirror)
  // (on the sphere it may go half round, or all round: its line is told by the point of it that stands the most across from where it begins)
  const across = (r) => (plane.kappa < 0 ? r.edges.map((e) => places[e.b]).reduce((m, p) => (Math.abs(plane.dot(places[r.from], p)) < Math.abs(plane.dot(places[r.from], m)) ? p : m)) : places[r.sure]);
  for (const r of border) if (r.rim) { const a = places[r.from], b = across(r); if (plane.dist(a, b) > 1e-6) r.mirror = note(mirrors, onto(plane, a, b, a, b, -1), r.edges); }
  // (the border as one round of its points, where it is one)
  return { sides, mirrors, border: border.map(({ from, to, side, mirror, spare = [0, 0], edges: own }) => ({ from, to, side, mirror, spare, length: sum(own), points: [own[0].a, ...own.map((e) => e.b)] })), over, along, round: rounds.length === 1 && rounds[0][rounds[0].length - 1].b === rounds[0][0].a ? rounds[0].map((e) => e.a) : null };
}

/**
 * Into so many pieces, at the most, the border of a tile comes that can open: into 46 on seven handles, and into 262 there at the ends of their sliders, where it does not open any more. One that reaches 12.5 and more from its middle,
 * where its numbers have no digit left, came in 1,400 to 10,000. Every step after this one goes over each of them, and the page was at work on it for minutes.
 */
const PIECES = 400;
/** -> null where the numbers of the tile give out */
export function* openSheet({ plane, pos, places, standard = places, tri, fade = null, rails = [], pinch = [], piece = null, folded = false, behind = false }, rest = createRest()) {
  let far = 0;
  for (let i = 0; i < pos.length; i++) far = Math.max(far, Math.abs(pos[i]));
  const near = NEAR * far;
  let figure = { X: pos, places, standard, tri, near, piece, rails, pinch, folded, behind };
  figure.tri = yield* cleaned(plane, figure, rest);
  figure.tri = yield* stitched(plane, figure, rest);
  figure = yield* evened(plane, figure, rest);
  figure.tri = yield* cleaned(plane, figure, rest);
  let sheet = (yield* petals(plane, figure, rest)) || asCut(figure), found = yield* sidesOf(plane, sheet, figure, rest);
  if (found.border.length > PIECES) return null;
  // (a cut that goes over from one piece of the sheet to another is not straight yet)
  const straight = sheet.petals ? yield* straightened(plane, sheet, found, rest) : null;
  if (straight) { sheet = straight; found = yield* sidesOf(plane, sheet, figure, rest); }
  const n = sheet.places.length;
  let middle;
  if (sheet.petals) {
    // the place of the back's middle: where the axis of the eye goes through its triangle
    const v = [0, 1, 2].map((k) => sheet.tri[3 * sheet.root + k]), x = v.map((i) => [sheet.closed[3 * i], sheet.closed[3 * i + 1]]), D = (x[1][0] - x[0][0]) * (x[2][1] - x[0][1]) - (x[1][1] - x[0][1]) * (x[2][0] - x[0][0]);
    const clip = (w) => Math.max(0, Math.min(1, w)), a = Math.abs(D) > 1e-14 ? clip((x[1][0] * x[2][1] - x[1][1] * x[2][0]) / D) : 1 / 3, b = Math.abs(D) > 1e-14 ? clip((x[2][0] * x[0][1] - x[2][1] * x[0][0]) / D) : 1 / 3, c = clip(1 - a - b), P = sheet.places;
    middle = plane.unit([0, 1, 2].map((k) => a * P[v[0]][k] + b * P[v[1]][k] + c * P[v[2]][k]));
  } else {
    middle = middleOfPlaces(plane, sheet.places);
    // the triangle that lies nearest to it
    const off = Float64Array.from(sheet.places, (p) => plane.dist(middle, p));
    let best = Infinity;
    for (let t = 0; t < sheet.tri.length; t += 3) { const d = off[sheet.tri[t]] + off[sheet.tri[t + 1]] + off[sheet.tri[t + 2]]; if (d < best) { best = d; sheet.root = t / 3; } }
  }
  yield* rest();
  const from = sheet.first ? sheet.from.map((i) => (i < 0 ? -1 : sheet.first[i])) : sheet.from;
  return { n, closed: Float64Array.from(sheet.closed), places: sheet.places, tri: sheet.tri, fade: fade && Float32Array.from(from, (i) => (i < 0 ? 0 : fade[i])), from, root: sheet.root, middle, petals: sheet.petals, runs: sheet.runs, about: sheet.about, ...found };
}

export const inner = { leafOf, borderOf, gluedOf, gathered, matesOf, roundOf, runsOf, sidesOfEye, cleaned, stitched, evened, halved, NEAR };
