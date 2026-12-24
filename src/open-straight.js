// open-straight.js — the sides of an open tile made straight.
//
// The front of a figure is cut from its middle to its ends, and most such cuts are straight ways through the pattern, so that the tile has straight sides. A cut that
// goes to where the sheet passes through itself changes the piece it is in on the way, and some figures come as one sheet whose own border is as crooked as the lines
// they are cut along (open-halves.js): there a side comes out bent or wavy, and since every copy draws it, the whole pattern does.
//
// What lies between such a side and the straight way from its one end to the other is taken off here, and put on where the tile is glued to it: the tile stays one tile
// of the pattern. All of that is one question for each triangle: which of its copies in the pattern lie within the straight sides, and what part of them does.
//
//   straightened(plane, sheet, found, rest) -> the sheet again, with `motion` too: side (3 f + k) of its border -> the side of `found` that it is a part of; or null where its sides are straight already or the ways between its corners would cross. In steps (in-steps.js)
//        sheet    { closed, places, tri, from, about, root, ... } as open-sheet.js cuts it: about, side (3 f + k) of its border -> the side it is glued to, { a, b, f, k }
//        found    its glued sides and its mirrors, { sides: [{ g }], border: [{ from, to, side, points }] }
//
// Only on the plane and the hyperbolic plane: on the sphere the corners of a tile may lie opposite one another, and there are many straight ways between those.
//
// Pure: no DOM, no GL.

import { apply, det } from './hyp.js';
import { wayOf } from './open-glue.js';
import { aloneOf, matesOf } from './open-mates.js';

const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
/** So near to a corner, as a share of the edge, a side goes through the corner: it is moved there, and no sliver is left. */
const SNAP = 0.16;
/** An edge that is less than this share of the tile's own picture may be left glued to nothing: at the end of a horn the two sides of a seam have not always the same points. */
const SEEN = 2e-3;
/** No triangle is left less than this share of its size when a point of it is moved onto a side. */
const FLAT = 0.02;
/** So far off its straight way, as a share of half the way from the one end of the tile to the other, a side is let be. */
const BENT = 0.008;
/** So near a side, in lengths of the plane, a point is on it: a side that the figure has straight itself is so to about a ten-millionth, and an edge may be no longer than a few of these. */
const ON = 3e-5;
/**
 * So near together, in lengths of the plane, two points are one that are the same on the figure: a sheet, and the motions told of it, are true to about a hundred-thousandth.
 * Far out, and in a horn, to less: there it is a tenth of the edges they are on.
 */
const SAME = 1e-4, nearBy = (long) => Math.max(SAME, 0.1 * long);

/** Why the last tile asked was left as it was: for a test to say. */
export const last = { why: '' };
const no = (reason) => { last.why = reason; return null; };

export function* straightened(plane, sheet, { sides, border }, rest) {
  if (plane.kappa < 0 || !sides.length) return no('round, or nothing glued');
  const { tri } = sheet, n = sheet.places.length, m = tri.length / 3, K = border.length, P = sheet.places.slice(), X = Float64Array.from(sheet.closed), glued = border.map((b) => b.side >= 0);
  if (border.some((b, k) => b.to !== border[(k + 1) % K].from)) return no('its border is not one round');
  // The outline of the new tile: for each glued side one straight way, for a mirror and an end the line that is there. (How far a place is off a way is a sum over the
  // place's numbers, and how far along it one such sum over another: so the way is met at a share of an edge that the edge's ends tell.)
  const ways = [], core = [], picture = (p) => [p[0] / p[2], p[1] / p[2]];
  let reach = 0, bent = 0;
  for (let k = 0; k < K; k++) {
    // (from the first point to the last that its motion carries over, so that the side it is glued to is as long: a cut may begin or end with an edge of next to no length
    // that is another side's)
    const b = border[k], { points } = b, [a, z] = glued[k] ? [b.spare[0], points.length - 1 - b.spare[1]] : [points.length, points.length], way = (u, v, is) => {
      const line = plane.line(P[u], P[v]), T = plane.toOrigin(P[u]), to = apply(T, P[v]), l = Math.hypot(to[0], to[1]) || 1, x = to[0] / l, y = to[1] / l;
      ways.push({ line, ahead: [0, 1, 2].map((q) => x * T[q] + y * T[3 + q]), deep: [T[6], T[7], T[8]], far: l / to[2], a: P[u], b: P[v], glued: is, side: is ? sides[b.side] : null, back: is ? plane.inv(sides[b.side].g) : null, turned: is && det(sides[b.side].g) < 0 });
      if (is) for (const p of points.slice(a, z + 1)) bent = Math.max(bent, Math.abs(plane.off(P[p], line)));
    };
    for (const o of border) reach = Math.max(reach, plane.dist(P[o.from], P[b.from]) / 2);
    for (let i = 0; i + 1 < points.length; i++) if (i < a || i >= z) way(points[i], points[i + 1], false); else if (i === a) way(points[a], points[z], true);
    core.push([a, z]);
  }
  if (!(bent > BENT * reach)) return no('straight');
  yield* rest();

  // The points that are one on the closed figure: each with those beside it, and the motion that puts them where they are when it is moved. (One after another, and never
  // two motions at once: far out in the plane the numbers of a motion are so large that a product of two is no longer true.)
  const one = Int32Array.from({ length: n }, (_, i) => i), beside = new Map(), kin = new Map(), runOf = new Map(), backs = sides.map(({ g }) => plane.inv(g));
  border.forEach((b, k) => { if (glued[k]) b.points.forEach((p, i) => { beside.set(p, []); if (i >= core[k][0] && i < core[k][1]) runOf.set(p * n + b.points[i + 1], k); }); });
  for (const [x, o] of sheet.about) {
    const f = Math.floor(x / 3), k = x % 3, a = tri[3 * f + k], b = tri[3 * f + (k + 1) % 3], r = runOf.get(a * n + b);
    if (r === undefined) continue;
    const back = backs[border[r].side];
    beside.get(a).push([o.a, back]); beside.get(b).push([o.b, back]);
  }
  /** Where all that are one with p lie when p lies at `place`: [[point, place]], p first. */
  const together = (p, place) => { const all = [[p, place]], met = new Set([p]); for (const [i, at] of all) for (const [q, back] of beside.get(i) || []) if (!met.has(q)) { met.add(q); all.push([q, plane.unit(apply(back, at))]); } return all; };
  for (const p of beside.keys()) if (!kin.has(one[p])) { const all = together(p, P[p]).map(([q]) => q); for (const q of all) one[q] = p; kin.set(p, all); }
  const held = new Set(border.flatMap((b, k) => (glued[k] ? b.points.filter((_, i) => i <= core[k][0] || i >= core[k][1]) : b.points)).map((i) => one[i]));
  yield* rest();

  const straight = ways.filter((w) => w.glued), W = straight.length, outline = ways.map((w) => [picture(w.a), picture(w.b)]);
  const off = (w, p) => { const v = plane.off(p, w.line); return Math.abs(v) < ON ? 0 : v; }, along = ({ ahead, deep }, p) => (ahead[0] * p[0] + ahead[1] * p[1] + ahead[2] * p[2]) / (deep[0] * p[0] + deep[1] * p[1] + deep[2] * p[2]);
  /** Within the outline, by how often it crosses the way out from there? (In a picture in which straight ways are straight.) */
  const within = ([x, y]) => { let is = false; for (const [[a, b], [c, d]] of outline) if ((b > y) !== (d > y) && x < a + ((y - b) / (d - b)) * (c - a)) is = !is; return is; };
  /** Where the edge p q crosses the way w, as a share of the edge; −1 where it does not. a, b: how far its ends are off the way. */
  const crossing = (w, p, q, a, b) => { if (!(a * b < 0)) return -1; const s = a / (a - b), l = along(w, mix(p, q, s)); return l > 1e-9 && l < w.far - 1e-9 ? s : -1; };
  // (which side of each way is out of the tile: the tile lies on one hand all round)
  let round = 0;
  for (const [[a, b], [c, d]] of outline) round += a * d - b * c;
  for (const w of straight) { const [a, b] = picture(w.a), [c, d] = picture(w.b), k = 0.01 * Math.sign(round), x = (a + c) / 2 - k * (d - b), y = (b + d) / 2 + k * (c - a), z = plane.kappa ? 1 / Math.sqrt(1 - x * x - y * y) : 1; w.out = -Math.sign(plane.off([x * z, y * z, z], w.line)); }

  // Each triangle: as it lies, where it lies within the outline; or else the ways to its copies that reach into it. What lies beyond a side comes in again over the one
  // that this side is glued to, and near a corner from there over the next.
  const offs = new Float64Array(n * W), loose = new Map();
  for (let i = 0; i < n; i++) { for (let k = 0; k < W; k++) offs[i * W + k] = off(straight[k], P[i]); if (!(i & 127)) yield* rest(); }
  const beyond = (w, p) => { const d = off(w, p) * w.out, l = along(w, p) / w.far; return d > 0 && d < 1.5 * bent && l > -0.3 && l < 1.3; };
  /** Where a place lies in a copy that is got to over these ways. (One motion after another: see `together`) */
  const overWays = (path, p) => path.reduce((q, w) => plane.unit(apply(w.back, q)), p);
  const copiesOf = (p) => {
    const all = [{ path: [], at: p }], long = Math.max(plane.dist(p[0], p[1]), plane.dist(p[1], p[2]), plane.dist(p[2], p[0]));
    for (let i = 0; i < all.length && all.length < 32; i++) for (const w of straight) {
      const { path, at } = all[i];
      if (!at.some((v) => beyond(w, v))) continue;
      // (got to by two ways it is the same copy where it lies in the same place: two that are not are apart by a good part of its size)
      const to = at.map((v) => plane.unit(apply(w.back, v)));
      if (!all.some((c) => to.every((v, k) => plane.dist(v, c.at[k]) < 0.1 * long))) all.push({ path: [...path, w], at: to });
    }
    return all.map(({ path }) => path);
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
    for (const path of copies) {
      const q = cornersOf(f).map((v) => overWays(path, v));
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
  // (none onto the line between two of its neighbours, or past it: that triangle would have no size left, or be turned over)
  const fans = new Map([...nearest.keys()].flatMap((c) => (kin.get(c) || [c]).map((p) => [p, []]))), over = (p, to) => { const u = fans.get(p); for (let k = 0; k < u.length; k += 2) { const was = wayOf(plane, P[p], P[u[k]], P[u[k + 1]]), is = wayOf(plane, to, P[u[k]], P[u[k + 1]]); if (is * Math.sign(was) < FLAT * Math.abs(was)) return true; } return false; };
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) fans.get(tri[t + k])?.push(tri[t + (k + 1) % 3], tri[t + (k + 2) % 3]);
  for (const [c, { x, i, j }] of [...nearest].sort((a, b) => a[1].x - b[1].x)) {
    if (moved.has(one[j])) continue;
    const all = together(i, plane.unit(mix(P[i], P[j], x)));
    if (all.some(([p, to]) => over(p, to))) continue;
    const stand = [0, 1, 2].map((k) => X[3 * i + k] + x * (X[3 * j + k] - X[3 * i + k]));
    for (const [p, to] of all) { P[p] = to; for (let k = 0; k < 3; k++) X[3 * p + k] = stand[k]; }
    moved.add(c);
  }
  yield* rest();

  // The new tile: what lies within it of every copy.
  const out = { closed: [], places: [], tri: [], from: [] }, points = new Map(), owner = [];
  /** The new tile's number of a point: by what it is on the figure (`key`), and where it lies, to so much as `near`. */
  const point = (key, place, stand, i, near) => {
    const l = points.get(key), had = l?.find((j) => plane.dist(out.places[j], place) < near);
    if (had !== undefined) return had;
    const j = out.places.length;
    out.places.push(place); out.closed.push(stand[0], stand[1], stand[2]); out.from.push(i); owner.push(key);
    if (l) l.push(j); else points.set(key, [j]);
    return j;
  };
  const standOf = (v) => v.stand ?? [X[3 * v.i], X[3 * v.i + 1], X[3 * v.i + 2]], number = (v, near) => (v.key ? point(v.key, v.place, v.stand, -1, near) : point(one[v.i], v.place, standOf(v), sheet.from[v.i], near));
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
    const p = cornersOf(f), copies = loose.get(f), near = nearBy(Math.min(plane.dist(p[0], p[1]), plane.dist(p[1], p[2]), plane.dist(p[2], p[0])));
    if (!copies) {
      if (f === sheet.root) root = out.tri.length / 3;
      area += size(p);
      out.tri.push(...p.map((place, k) => number({ i: tri[3 * f + k], place }, near)));
      continue;
    }
    for (const path of copies) for (const part of partsOf(p.map((v, k) => ({ i: tri[3 * f + k], place: overWays(path, v) })))) {
      const at = part.map((v) => picture(v.place));
      if (part.length < 3 || !within([at.reduce((s, q) => s + q[0], 0) / at.length, at.reduce((s, q) => s + q[1], 0) / at.length])) continue;
      const list = part.map((v) => number(v, near)), few = list.filter((v, i) => v !== list[(i + 1) % list.length]);
      if (few.length < 3) continue;
      area += size(part.map((v) => v.place));
      if (!path.length && f === sheet.root && root < 0) root = out.tri.length / 3;
      add(few, path.filter((w) => w.turned).length % 2 === 1);
    }
  }
  // (all of it is there, and nothing twice: else the straight ways are the sides of no tile)
  const whole = size(ways.map((w) => w.a));
  if (!(Math.abs(area - whole) < 1e-3 * whole)) return no(`its parts make ${(area / whole).toFixed(5)} of it`);
  yield* rest();

  // What is glued to what round it: a point of a side lies where the side's motion carries one that is the same on the figure.
  const N = out.places.length, edges = aloneOf(out.tri, yield* matesOf(out.tri, N, rest)), at = new Map(edges.map((e) => [e.a * N + e.b, e])), about = new Map(), motion = new Map(), wide = Math.max(...straight.map((w) => Math.hypot(...plane.flat(w.a))));
  /** The point that lies where the motion of a side carries this one, and is the same on the figure. */
  const mate = (w, i, near) => {
    const r = plane.unit(apply(w.back, out.places[i]));
    let best = -1;
    for (const j of points.get(owner[i]) || []) { const d = plane.dist(out.places[j], r); if (d < near) { near = d; best = j; } }
    return best;
  };
  // (nor may it be pinched: at the end of a horn there is next to nothing between its sides)
  if (new Set(edges.map((e) => e.a)).size < edges.length) return no('it is pinched');
  let c0 = 0;
  for (const { a, b, f, k } of edges) {
    if (!(++c0 & 15)) yield* rest();
    const p = out.places[a], q = out.places[b], half = mix(p, q, 0.5);
    let w = null, least = SAME;
    for (const o of straight) { const l = along(o, half), d = Math.max(Math.abs(plane.off(p, o.line)) / p[2], Math.abs(plane.off(q, o.line)) / q[2]); if (l > 0 && l < o.far && d < least) { least = d; w = o; } }
    if (!w) continue;
    motion.set(3 * f + k, w.side);
    const near = nearBy(plane.dist(p, q)), c = mate(w, a, near), d = mate(w, b, near), y = c < 0 || d < 0 ? undefined : at.get(c * N + d) ?? at.get(d * N + c);
    if (y) { about.set(3 * f + k, { a: c, b: d, f: y.f, k: y.k }); continue; }
    const u = plane.flat(p), v = plane.flat(q);
    if (!(Math.hypot(u[0] - v[0], u[1] - v[1]) < SEEN * wide)) return no('an edge of it is glued to nothing');
  }
  if (root < 0) { let best = Infinity; for (let t = 0; t < out.tri.length; t += 3) { const d = plane.dist(heart, out.places[out.tri[t]]); if (d < best) { best = d; root = t / 3; } } }
  last.why = '';
  return { ...sheet, ...out, root, about, motion, edges };
}
