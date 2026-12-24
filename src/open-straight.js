// open-straight.js — the sides of an open tile made straight.
//
// The front of a figure is cut from its middle to its ends, and most such cuts are straight ways through the pattern, so that the tile has straight sides. A cut that
// goes to where the sheet passes through itself changes the piece it is in on the way, and some figures come as one sheet whose own border is as crooked as the lines
// they are cut along (open-halves.js): there a side comes out bent or wavy, and since every copy draws it, the whole pattern does.
//
// What lies between such a side and the straight way from its one end to the other is taken off here, and put on where the tile is glued to it: the tile stays one tile
// of the pattern. All of that is one question for each triangle: which of its copies in the pattern lie within the straight sides, and what part of them does.
//
//   straightened(plane, sheet, found, rest) -> the sheet again, or null where its sides are straight already or the ways between its corners would cross. In steps (in-steps.js)
//        sheet    { closed, places, tri, from, about, root, ... } as open-sheet.js cuts it: about, side (3 f + k) of its border -> the side it is glued to, { a, b, f, k }
//        found    its glued sides and its mirrors, { sides: [{ g }], border: [{ from, to, side, points }] }
//
// Only on the plane and the hyperbolic plane: on the sphere the corners of a tile may lie opposite one another, and there are many straight ways between those.
//
// Pure: no DOM, no GL.

import { I3, apply, det, mul } from './hyp.js';
import { createRest } from './in-steps.js';

const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
/** Which way round three places run, as twice the size of their triangle: seen from the first of them, where the numbers are small. */
const wayOf = (plane, a, b, c) => { const T = plane.toOrigin(a), p = apply(T, b), q = apply(T, c); return p[0] * q[1] - p[1] * q[0]; };
/** So near to a corner, as a share of the edge, a side goes through the corner: it is moved there, and no sliver is left. */
const SNAP = 0.16;
/** So far off its straight way, as a share of the tile's reach, a side is let be. */
const BENT = 0.008;
/** So near a side, in lengths of the plane, a point is on it. */
const ON = 1e-9;
/** So near together, in lengths of the plane, two points are one that are the same on the figure: a sheet, and the motions told of it, are true to about a hundred-thousandth. */
const SAME = 1e-4;

/** Why the last tile asked was left as it was: for a test to say. */
export const last = { why: '' };
const no = (reason) => { last.why = reason; return null; };

export function* straightened(plane, sheet, { sides, border }, rest = createRest()) {
  if (plane.kappa < 0 || !sides.length) return no('round, or nothing glued');
  const { tri } = sheet, n = sheet.places.length, m = tri.length / 3, K = border.length, P = sheet.places.slice(), X = Float64Array.from(sheet.closed), glued = border.map((b) => b.side >= 0);
  if (border.some((b, k) => b.to !== border[(k + 1) % K].from)) return no('its border is not one round');
  // The outline of the new tile: for each glued side one straight way, for a mirror and an end the line that is there. (How far a place is off a way is a sum over the
  // place's numbers, and how far along it one such sum over another: so the way is met at a share of an edge that the edge's ends tell.)
  const ways = [], picture = (p) => [p[0] / p[2], p[1] / p[2]];
  let reach = 0, bent = 0;
  for (let k = 0; k < K; k++) {
    const b = border[k], runs = glued[k] ? [[b.from, b.to]] : b.points.slice(1).map((p, i) => [b.points[i], p]);
    reach = Math.max(reach, plane.dist(P[border[0].from], P[b.from]));
    for (const [u, v] of runs) {
      const line = plane.line(P[u], P[v]), T = plane.toOrigin(P[u]), to = apply(T, P[v]), l = Math.hypot(to[0], to[1]) || 1, x = to[0] / l, y = to[1] / l;
      ways.push({ line, ahead: [0, 1, 2].map((q) => x * T[q] + y * T[3 + q]), deep: [T[6], T[7], T[8]], far: l / to[2], a: P[u], b: P[v], glued: glued[k], back: glued[k] ? plane.inv(sides[b.side].g) : null });
    }
    if (glued[k]) { const { line } = ways[ways.length - 1]; for (const p of b.points) bent = Math.max(bent, Math.abs(plane.off(P[p], line))); }
  }
  if (!(bent > BENT * reach)) return no('straight');
  yield* rest();

  // The points that are one on the closed figure, each with the motion that carries the first of them to it.
  const one = Int32Array.from({ length: n }, (_, i) => i), by = new Array(n).fill(I3), beside = new Map(), kin = new Map(), runOf = new Map();
  border.forEach((b, k) => { for (let i = 0; i + 1 < b.points.length; i++) runOf.set(b.points[i] * n + b.points[i + 1], k); if (glued[k]) for (const p of b.points) beside.set(p, []); });
  for (const [x, o] of sheet.about) {
    const f = Math.floor(x / 3), k = x % 3, a = tri[3 * f + k], b = tri[3 * f + (k + 1) % 3], r = runOf.get(a * n + b);
    if (r === undefined || !glued[r]) continue;
    const { g } = sides[border[r].side];
    beside.get(a).push([o.a, g]); beside.get(b).push([o.b, g]);
  }
  for (const p of beside.keys()) {
    if (kin.has(one[p])) continue;
    const all = [p], met = new Set(all);
    // (a point beside p lies where the side's motion carries it to p: its places are those of p with that taken off)
    for (const i of all) for (const [q, g] of beside.get(i) || []) if (!met.has(q)) { met.add(q); all.push(q); one[q] = p; by[q] = mul(plane.inv(g), by[i]); }
    kin.set(p, all);
  }
  const held = new Set(border.flatMap((b, k) => (glued[k] ? [b.from, b.to] : b.points)).map((i) => one[i]));
  yield* rest();

  const straight = ways.filter((w) => w.glued), W = straight.length, outline = ways.map((w) => [picture(w.a), picture(w.b)]);
  const off = (w, p) => { const v = plane.off(p, w.line); return Math.abs(v) < ON * p[2] ? 0 : v; }, along = ({ ahead, deep }, p) => (ahead[0] * p[0] + ahead[1] * p[1] + ahead[2] * p[2]) / (deep[0] * p[0] + deep[1] * p[1] + deep[2] * p[2]);
  /** Within the outline, by how often it crosses the way out from there? (In a picture in which straight ways are straight.) */
  const within = ([x, y]) => { let is = false; for (const [[a, b], [c, d]] of outline) if ((b > y) !== (d > y) && x < a + ((y - b) / (d - b)) * (c - a)) is = !is; return is; };
  /** Where the edge p q crosses the way w, as a share of the edge; −1 where it does not. a, b: how far its ends are off the way. */
  const crossing = (w, p, q, a, b) => { if (!(a * b < 0)) return -1; const s = a / (a - b), l = along(w, mix(p, q, s)); return l > 1e-9 && l < w.far - 1e-9 ? s : -1; };
  // (which side of each way is out of the tile: the tile lies on one hand all round)
  let round = 0;
  for (const [[a, b], [c, d]] of outline) round += a * d - b * c;
  for (const w of straight) { const [a, b] = picture(w.a), [c, d] = picture(w.b), k = 0.01 * Math.sign(round), x = (a + c) / 2 - k * (d - b), y = (b + d) / 2 + k * (c - a), z = plane.kappa ? 1 / Math.sqrt(1 - x * x - y * y) : 1; w.out = -Math.sign(plane.off([x * z, y * z, z], w.line)); }

  // Each triangle: as it lies, where it lies within the outline; or else the motions of its copies that reach into it. What lies beyond a side comes in again over the one
  // that this side is glued to, and near a corner from there over the next.
  const offs = new Float64Array(n * W), loose = new Map(), told = [P[border[0].from], P[border[Math.floor(K / 3)].from], P[border[Math.floor((2 * K) / 3)].from]], same = (g, h) => told.every((p) => plane.dist(plane.unit(apply(g, p)), plane.unit(apply(h, p))) < 1e-3);
  for (let i = 0; i < n; i++) { for (let k = 0; k < W; k++) offs[i * W + k] = off(straight[k], P[i]); if (!(i & 127)) yield* rest(); }
  const beyond = (w, p) => { const d = off(w, p) * w.out, l = along(w, p) / w.far; return d > 0 && d < 1.5 * bent && l > -0.3 && l < 1.3; };
  const copiesOf = (p) => {
    const all = [[I3, p]];
    for (let i = 0; i < all.length && all.length < 32; i++) for (const w of straight) {
      const [g, q] = all[i];
      if (!q.some((v) => beyond(w, v))) continue;
      const h = mul(w.back, g);
      if (!all.some((c) => same(c[0], h))) all.push([h, p.map((v) => plane.unit(apply(h, v)))]);
    }
    return all.map(([g]) => g);
  };
  const cornersOf = (f) => [P[tri[3 * f]], P[tri[3 * f + 1]], P[tri[3 * f + 2]]];
  for (let f = 0; f < m; f++) {
    const u = W * tri[3 * f], v = W * tri[3 * f + 1], w = W * tri[3 * f + 2];
    let is = true;
    for (let k = 0; k < W && is; k++) { const o = straight[k].out; is = offs[u + k] * o <= 0 && offs[v + k] * o <= 0 && offs[w + k] * o <= 0; }
    if (!is) {
      const p = cornersOf(f), [a, b, c] = p.map(picture);
      is = within([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]) && !straight.some((s, k) => crossing(s, p[0], p[1], offs[u + k], offs[v + k]) >= 0 || crossing(s, p[1], p[2], offs[v + k], offs[w + k]) >= 0 || crossing(s, p[2], p[0], offs[w + k], offs[u + k]) >= 0);
      if (!is) loose.set(f, copiesOf(p));
    }
    if (!(f & 63)) yield* rest();
  }

  // Points that are nearly on a side are moved onto it, each along the edge that crosses the side nearest to it.
  const nearest = new Map(), moved = new Set();
  for (const [f, copies] of loose) {
    const p = cornersOf(f);
    for (const g of copies) {
      const q = g === I3 ? p : p.map((v) => plane.unit(apply(g, v)));
      for (const w of straight) {
        const d = q.map((v) => off(w, v));
        for (let k = 0; k < 3; k++) {
          const j = (k + 1) % 3, s = crossing(w, q[k], q[j], d[k], d[j]);
          if (s < 0) continue;
          for (const [u, v, x] of [[k, j, s], [j, k, 1 - s]]) { const i = tri[3 * f + u], c = one[i]; if (x < SNAP && !held.has(c) && !(nearest.get(c)?.x <= x)) nearest.set(c, { x, i, j: tri[3 * f + v] }); }
        }
      }
    }
    if (!(f & 15)) yield* rest();
  }
  // (none past the line between two of its neighbours: that triangle would be turned over)
  const fans = new Map([...nearest.keys()].flatMap((c) => (kin.get(c) || [c]).map((p) => [p, []]))), over = (p, to) => { const u = fans.get(p); for (let k = 0; k < u.length; k += 2) if (wayOf(plane, P[p], P[u[k]], P[u[k + 1]]) * wayOf(plane, to, P[u[k]], P[u[k + 1]]) < 0) return true; return false; };
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) fans.get(tri[t + k])?.push(tri[t + (k + 1) % 3], tri[t + (k + 2) % 3]);
  for (const [c, { x, i, j }] of [...nearest].sort((a, b) => a[1].x - b[1].x)) {
    if (moved.has(one[j])) continue;
    const place = plane.unit(apply(plane.inv(by[i]), plane.unit(mix(P[i], P[j], x))));
    if ((kin.get(c) || [c]).some((p) => over(p, p === c ? place : plane.unit(apply(by[p], place))))) continue;
    const stand = [0, 1, 2].map((k) => X[3 * i + k] + x * (X[3 * j + k] - X[3 * i + k]));
    for (const p of kin.get(c) || [i]) { P[p] = p === c ? place : plane.unit(apply(by[p], place)); for (let k = 0; k < 3; k++) X[3 * p + k] = stand[k]; }
    moved.add(c);
  }
  yield* rest();

  // The new tile: what lies within it of every copy.
  const out = { closed: [], places: [], tri: [], from: [] }, points = new Map(), owner = [];
  /** The new tile's number of a point: by what it is on the figure (`key`), and where it lies. */
  const point = (key, place, stand, i) => {
    const l = points.get(key), had = l?.find((j) => plane.dist(out.places[j], place) < SAME);
    if (had !== undefined) return had;
    const j = out.places.length;
    out.places.push(place); out.closed.push(stand[0], stand[1], stand[2]); out.from.push(i); owner.push(key);
    if (l) l.push(j); else points.set(key, [j]);
    return j;
  };
  const standOf = (v) => v.stand ?? [X[3 * v.i], X[3 * v.i + 1], X[3 * v.i + 2]], number = (v) => (v.key ? point(v.key, v.place, v.stand, -1) : point(one[v.i], v.place, standOf(v), sheet.from[v.i]));
  /** A point on an edge of a triangle, or of a part of one: named by the edge of the figure that it is on. */
  const between = (u, v, s) => {
    const ends = [...new Set([u, v].flatMap((p) => p.ends ?? [p.i]))];
    return { place: plane.unit(mix(u.place, v.place, s)), stand: mix(standOf(u), standOf(v), s), ends, key: ends.map((i) => one[i]).sort((x, y) => x - y).join() };
  };
  const add = (list, turned) => {
    const r = turned ? list.slice().reverse() : list;
    // (a part with four corners or more is cut along its shortest way across)
    while (r.length > 3) {
      let best = 0, least = Infinity;
      for (let i = 0; i < r.length; i++) { const d = plane.dist(out.places[r[i]], out.places[r[(i + 2) % r.length]]); if (d < least) { least = d; best = i; } }
      out.tri.push(r[best], r[(best + 1) % r.length], r[(best + 2) % r.length]);
      r.splice((best + 1) % r.length, 1);
    }
    out.tri.push(r[0], r[1], r[2]);
  };
  const size = (list) => { let s = 0; for (let i = 0; i < list.length; i++) { const [a, b] = picture(list[i]), [c, d] = picture(list[(i + 1) % list.length]); s += a * d - b * c; } return Math.abs(s) / 2; };
  const heart = plane.unit(cornersOf(sheet.root).reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]));
  /** The parts of a triangle that the ways cut it into, each its corners in turn. (No two ways cross within it: they meet at corners of the tile alone, and those are points of it.) */
  const partsOf = (first) => straight.reduce((parts, w) => parts.flatMap((part) => {
    const d = part.map((v) => off(w, v.place)), L = part.length, met = [];
    if (!(Math.min(...d) < 0 && Math.max(...d) > 0)) return [part];
    for (let k = 0; k < L; k++) { const j = (k + 1) % L; if (d[k] === 0) met.push([k, 0]); else if (d[k] * d[j] < 0) met.push([k, d[k] / (d[k] - d[j])]); }
    if (met.length !== 2) return [part];
    const [a, b] = met.map(([k, s]) => (s ? between(part[k], part[(k + 1) % L], s) : part[k])), l = along(w, mix(a.place, b.place, 0.5));
    if (!(l > 0 && l < w.far)) return [part];
    const [[u, x], [v, y]] = met, here = [a], there = [b];
    for (let k = u + 1; k <= v; k++) here.push(part[k]);
    if (y) here.push(b);
    for (let k = v + 1; k <= u + L; k++) there.push(part[k % L]);
    if (x) there.push(a);
    return [here, there];
  }), [first]);
  let root = -1, area = 0;
  for (let f = 0; f < m; f++) {
    if (!(f & 63)) yield* rest();
    const p = cornersOf(f), copies = loose.get(f);
    if (!copies) {
      if (f === sheet.root) root = out.tri.length / 3;
      area += size(p);
      out.tri.push(...p.map((place, k) => number({ i: tri[3 * f + k], place })));
      continue;
    }
    for (const g of copies) for (const part of partsOf(p.map((v, k) => ({ i: tri[3 * f + k], place: g === I3 ? v : plane.unit(apply(g, v)) })))) {
      const at = part.map((v) => picture(v.place));
      if (part.length < 3 || !within([at.reduce((s, q) => s + q[0], 0) / at.length, at.reduce((s, q) => s + q[1], 0) / at.length])) continue;
      const list = part.map(number), few = list.filter((v, i) => v !== list[(i + 1) % list.length]);
      if (few.length < 3) continue;
      area += size(part.map((v) => v.place));
      if (g === I3 && f === sheet.root && root < 0) root = out.tri.length / 3;
      add(few, det(g) < 0);
    }
  }
  // (all of it is there, and nothing twice: else the straight ways are the sides of no tile)
  const whole = size(ways.map((w) => w.a));
  if (!(Math.abs(area - whole) < 1e-3 * whole)) return no(`its parts make ${(area / whole).toFixed(5)} of it`);
  yield* rest();

  // What is glued to what round it: a point of a side lies where the side's motion carries one that is the same on the figure.
  const N = out.places.length, edges = new Map(), about = new Map();
  for (let x = 0; x < out.tri.length; x++) { const a = out.tri[x], b = out.tri[x - (x % 3) + (x + 1) % 3]; if (!edges.delete(b * N + a)) edges.set(a * N + b, x); if (!(x & 255)) yield* rest(); }
  for (const [e, x] of edges) {
    const a = Math.floor(e / N), b = e % N, p = out.places[a], q = out.places[b], half = mix(p, q, 0.5);
    let w = null, least = SAME;
    for (const o of straight) { const l = along(o, half), d = Math.max(Math.abs(plane.off(p, o.line)) / p[2], Math.abs(plane.off(q, o.line)) / q[2]); if (l > 0 && l < o.far && d < least) { least = d; w = o; } }
    if (!w) continue;
    const mate = (i) => { const r = plane.unit(apply(w.back, out.places[i])); return (points.get(owner[i]) || []).find((j) => plane.dist(out.places[j], r) < SAME); }, c = mate(a), d = mate(b), y = c === undefined || d === undefined ? undefined : edges.get(c * N + d) ?? edges.get(d * N + c);
    if (y === undefined) return no('an edge of it is glued to nothing');
    about.set(x, { a: c, b: d, f: Math.floor(y / 3), k: y % 3 });
  }
  if (root < 0) { let best = Infinity; for (let t = 0; t < out.tri.length; t += 3) { const d = plane.dist(heart, out.places[out.tri[t]]); if (d < best) { best = d; root = t / 3; } } }
  last.why = '';
  return { ...sheet, ...out, root, about };
}
