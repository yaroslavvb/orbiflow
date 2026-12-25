// _worn-places.js — is a painted figure a picture of its surface? What the test of the worn places shares (worn-places.test.js) with longer sweeps by hand.
//
// A figure that wears its print is a mesh in space, each of whose points has a place in the pattern of the hyperbolic plane. It is the surface, once and whole, if
//   no triangle's places run the other way round than the rest (a fold in the map), and none does on the flat cell that the sheet was made of;
//   the triangles' areas in the pattern add up to the surface's own (Gauss and Bonnet: 2π times what the orbifold's features cost), but for what is cut off a
//     cusp and what a funnel's bell shows beyond its waist;
//   where two edges of the mesh lie on each other in space, the motion between their places is one of the pattern's own;
//   an edge that lies on no other is on a mirror of the pattern, or is the rim of a funnel's bell, or crosses the end of a cusp: and each such end is cut across once;
//   round a point of the figure the places' angles add up to a whole turn, to a turn over n at a cone point of the order n, to half of that on a mirror; and
//     the cone point of the name f stands at the tip of its own spike.
import { apply, frameToward, inv, mdot, mul, tidy, turnAbout, windOf, FLIP_X, I3, ORIGIN } from '../src/hyp.js';
import { areaOfState, conePoint, geometry, inCollar, seamsMirror } from '../src/tree.js';
import { cornerSpots } from '../src/rim.js';
import { COLLAR } from '../src/vendor/folding/hyperbolic/mesh.js';
import { apartOn } from './_skin-helpers.js';

/** Points of the figure that stand nearer than this share of its size are one. */
const NEAR = 3e-6;
/** A cusp's horn, and the open end of a mirror's corner at infinity, ends where it is a twentieth as wide as at its foot, and a cusp's own room is no wider than 6: so much of the surface, by its area, may be left beyond. */
const TIP = 0.3;
/** A place far from the middle is told no nearer than this, by the last digits of the map's own motions: so an angle beside a short edge is told no better than this by the edge's length. */
const DIGITS = 2e-8;
/** The room of a cusp: as far down as a horocycle of this length its horn may be cut across. (The end of a needle is not cut along one: at a corner of a mirror one side may reach farther up than the other.) */
const ROOM = 2;

// Far out a place's numbers are large (a corner on a crown's long arm reaches z = 1,000,000 and more), and what lies between two places there is a small difference of them. So nothing is told by such
// differences: a point is told along the way from the middle of things to a and across it, by v = z + the part along, whose terms do not cancel, and the part across (as `windOf` in hyp.js has it).
/** How the plane is seen from a, which is carried to the middle along the way between them: `at(x)`: [along, across, height] of the point x; `back(t)`: the point again. */
function seenFrom(a) {
  const r = Math.hypot(a[0], a[1]), [e, f] = r > 1e-12 ? [a[0] / r, a[1] / r] : [1, 0], v = Math.hypot(1, r) + r, of = (v, s) => { const u = (1 + s * s) / v; return [(v - u) / 2, s, (v + u) / 2]; };
  return { at: (x) => of((x[2] + e * x[0] + f * x[1]) / v, e * x[1] - f * x[0]), back: ([x, y, z]) => { const [t, s, h] = of((z + x) * v, y); return [e * t - f * s, f * t + e * s, h]; } };
}
/** A point put back on the plane by its height: its other two numbers say where it is to the last digit, and by its square, the difference of numbers as large as the height's, it would come off by a thousandth far out. */
const upright = ([x, y]) => [x, y, Math.hypot(1, x, y)];
/** The distance between two points of the plane. */
const dist = (a, b) => { const [x, y] = seenFrom(a).at(b); return Math.asinh(Math.hypot(x, y)); };
// A motion of the plane is kept as two frames, the one it carries to the other, and never multiplied out: far from the middle the entries of the product are the difference of numbers a million
// times as large, and a point carried by it would come out a thousandth off.
/** The frame at a whose first axis points toward b: how the plane is seen from it, and the turn there. */
function stand(a, b) {
  const { at, back } = seenFrom(a), t = at(b), l = Math.hypot(t[0], t[1]);
  return { at, back, c: t[0] / l, s: t[1] / l };
}
/** The motion h = { from, to, way } (way -1: turned over the first axis) at the point x. */
function carry({ from, to, way }, x) {
  const p = from.at(x), u = from.c * p[0] + from.s * p[1], v = way * (from.c * p[1] - from.s * p[0]);
  return to.back([to.c * u - to.s * v, to.s * u + to.c * v, p[2]]);
}

/**
 * The surface's own picture of a point of the plane: which hexagon, its front or its back, and where in it; { funnel } in an open one. `home`: from the frame the points are told in to
 * the surface's own. The walk goes from the tile of the first pair of pants to the next, the nearest first, and tells the point anew in each: a far tile's own motion, a product of large
 * ones, would lose the last five digits (tile-locate.js goes by those, which is enough for a picture).
 */
function reducer(m, home) {
  const geo = geometry({ ...m.st, view: I3 }), one = seamsMirror(geo.st);
  /** The tile that holds what `at` tells of the tile it is asked in: { y, par, u } or { funnel, end }; `along(tile, step)` makes the next tile's of a tile's. */
  const walk = (start, along) => {
    const far = (t) => -mdot(t.u, geo.hex[t.y].centre), word = ({ y, par, u }) => [y, par, (u[0] / u[2]).toFixed(7), (u[1] / u[2]).toFixed(7), u[2].toPrecision(5)].join();
    const waits = [{ ...start, d: far(start) }], seen = new Set([word(start)]);
    for (let left = 4000; waits.length && left > 0; left--) {
      let k = 0;
      for (let i = 1; i < waits.length; i++) if (waits[i].d < waits[k].d) k = i;
      const t = waits.splice(k, 1)[0], H = geo.hex[t.y];
      if (H.sides.every((s) => s.chord !== undefined || !(mdot(t.u, s.n) > 1e-7))) return t;
      for (const i of (geo.open && geo.open[t.y]) || []) if (mdot(t.u, H.end[i].n) < -1e-7) return { funnel: t, end: i };
      for (const r of geo.nb[t.y][t.par]) {
        const to = { ...along(t, r), y: r.y, par: r.par }, w = word(to);
        if (!seen.has(w)) { seen.add(w); waits.push({ ...to, d: far(to) }); }
      }
    }
    return null;
  };
  // (the points are told in a frame that may lie far from the first pair of pants: that way is gone once, with the whole frame, and straightened at its end)
  const own = { y: geo.st.root, par: 0, u: apply(home, ORIGIN), H: home }, t0 = walk(own, (t, r) => { const H = mul(inv(r.M), t.H); return { H, u: apply(H, ORIGIN) }; });
  const first = t0 && !t0.funnel ? { y: t0.y, par: t0.par, H: tidy(t0.H) } : own;
  const reduce = (x) => walk({ y: first.y, par: first.par, u: upright(apply(first.H, upright(x))) }, (t, r) => ({ u: upright(apply(inv(r.M), t.u)) }));
  // (a crown's pairs of pants are their own mirror images: the top one, with the neck twice, from side to side, the others front to back)
  const twin = (y) => geo.st.pants[y].some((e) => e.twin), flat = (y) => one || (inCollar(geo.st.pants[y]) && !twin(y));
  /** A point in a funnel by the waist it is beyond: how far round it, and how far beyond. */
  const inFunnel = ({ funnel: { y, par, u }, end }) => { const e = geo.hex[y].end[end], p = apply(inv(e.K), u), h = Math.asinh(p[1]); return { c: geo.st.pants[y][end].c, len: e.len, h, x: (par ? -1 : 1) * Math.asinh(p[0] / Math.cosh(h)) }; };
  /** Are two points of the plane one of the surface? */
  const same = (a, b, tol = 2e-5) => {
    const p = reduce(a), q = reduce(b);
    if (!p || !q || !p.funnel !== !q.funnel) return false;
    if (p.funnel) {
      const f = inFunnel(p), g = inFunnel(q), apart = (d) => Math.cosh(f.h) * Math.abs(d - f.len * Math.round(d / f.len));
      return f.c === g.c && Math.abs(f.h - g.h) < tol && (apart(f.x - g.x) < tol || (one && apart(f.x + g.x) < tol));
    }
    if (p.y !== q.y || (p.par !== q.par && !flat(p.y))) return false;
    return dist(p.u, q.u) < tol || (twin(p.y) && dist(apply(FLIP_X, p.u), q.u) < tol);
  };
  return { geo, reduce, same };
}

/** The share of the figure whose print is turned over: the triangles whose places run the other way round than most, by how much of the figure they are. */
export function turnedOver(shape) {
  const { pos, tri, places } = shape.mesh.at(1), at = (v) => pos.subarray(3 * v, 3 * v + 3);
  let all = 0, one = 0, other = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [at(tri[t]), at(tri[t + 1]), at(tri[t + 2])], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), way = windOf(places, tri[t], tri[t + 1], tri[t + 2]);
    all += area;
    if (way > 1e-13) one += area; else if (way < -1e-13) other += area;
  }
  return Math.min(one, other) / all;
}

/** Of the points `some`, those that stand together on the figure have one number. */
function sewn(pos, some, near) {
  const id = new Int32Array(pos.length / 3).fill(-1), grid = new Map(), k = 1 / (4 * near);
  for (const i of some) {
    const p = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], c = p.map((x) => Math.round(x * k));
    let to = -1;
    for (let a = -1; a <= 1 && to < 0; a++) for (let b = -1; b <= 1 && to < 0; b++) for (let d = -1; d <= 1 && to < 0; d++) for (const j of grid.get([c[0] + a, c[1] + b, c[2] + d].join()) || []) if (Math.hypot(pos[3 * j] - p[0], pos[3 * j + 1] - p[1], pos[3 * j + 2] - p[2]) < near) { to = id[j]; break; }
    id[i] = to < 0 ? i : to;
    const key = c.join(), l = grid.get(key);
    if (l) l.push(i); else grid.set(key, [i]);
  }
  return id;
}

/** The angle at a of the triangle a b c of the plane, a carried to the middle: from the products of far places the angle of a flat corner would have lost half its digits. */
function angleAt(a, b, c) {
  const W = seenFrom(a), u = W.at(b), v = W.at(c);
  return Math.atan2(Math.abs(u[0] * v[1] - u[1] * v[0]), u[0] * v[0] + u[1] * v[1]);
}

/**
 * What is wrong with a worn figure: { worn, faults: [a line each], n, triangles, area, expected, turned (the share of its area that is turned over), turnedCount, glued, free, motions }.
 *   m      the model, shape: what wornShape made of it
 *   tips   the figure's spikes, by the number of their cone point: [{ f, at }] (at: the tip in the figure's world), where the caller knows them
 * `strangers`: the spikes that wear another cone point of their order than the one of their own name, which is no fault of the picture.
 */
export function faultsOf(m, shape, { tips = [] } = {}) {
  const faults = [], say = (s) => { if (faults.length < 12) faults.push(s); };
  if (!shape) return { worn: false, faults: ['no worn figure'] };
  const { pos, tri, places } = shape.mesh.at(1), n = pos.length / 3, st = m.st, P = new Array(n);
  if (!places || places.length !== 3 * n) return { worn: true, faults: ['no places'] };
  // (in the frame of the tile's own middle, where the numbers are smallest)
  for (let i = 0; i < n; i++) P[i] = [places[3 * i], places[3 * i + 1], places[3 * i + 2]];

  // ---- no fold, and the area
  let up = 0, down = 0, turned = 0, worst = 0;
  const signs = new Int8Array(tri.length / 3);
  // (tan(area / 2) = the places' determinant over 1 + the cosh of the three sides)
  const cosh = (a, b) => seenFrom(a).at(b)[2], size = Float64Array.from({ length: tri.length / 3 }, (_, t) => windOf(places, tri[3 * t], tri[3 * t + 1], tri[3 * t + 2]) / 2);
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [P[tri[t]], P[tri[t + 1]], P[tri[t + 2]]], area = 2 * Math.atan2(2 * Math.abs(size[t / 3]), 1 + cosh(a, b) + cosh(b, c) + cosh(c, a)); signs[t / 3] = Math.sign(size[t / 3]); if (signs[t / 3] > 0) up += area; else down += area; }
  const way = up >= down ? 1 : -1, area = Math.abs(up - down), over = Math.min(up, down);
  for (let t = 0; t < tri.length; t += 3) if (signs[t / 3] === -way) { const a = Math.abs(size[t / 3]); if (a > 1e-9) turned++; worst = Math.max(worst, a); }
  if (turned) say(`${turned} triangles are turned over, the largest ${worst.toExponential(1)}, ${((100 * over) / (up + down)).toFixed(3)} % of the area`);
  // (and on the flat cell, where the edges are straight, each has a width and its piece's own way round: Unfold tells a front from a back by that)
  const { cellAt, piece } = shape.mesh.at(1);
  if (cellAt && piece) {
    const C = Array.from({ length: n }, (_, i) => [cellAt[3 * i] / cellAt[3 * i + 2], cellAt[3 * i + 1] / cellAt[3 * i + 2]]), hands = new Map();
    let flat = 0;
    const width = (t) => { const [a, b, c] = [C[tri[t]], C[tri[t + 1]], C[tri[t + 2]]], away = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; return ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / Math.max(1e-300, away(a, b), away(a, c), away(b, c)); };
    for (const by of [(k, x) => hands.set(k, (hands.get(k) || 0) + Math.sign(x)), (k, x) => { if (!(x * hands.get(k) > 0) || Math.abs(x) < 1e-9) flat++; }]) for (let t = 0; t < tri.length; t += 3) { const k = piece[tri[t]]; if (piece[tri[t + 1]] === k && piece[tri[t + 2]] === k) by(k, width(t)); }
    if (flat) say(`${flat} triangles have no width on the cell, or run the wrong way round there`);
  }
  const expected = areaOfState(st), waists = Object.values(st.cuts).filter((c) => c.open), most = expected + (seamsMirror(st) ? 0.5 : 1) * waists.reduce((s, c) => s + c.len * Math.sinh(COLLAR), 0), cusps = st.orders.filter((o) => o === Infinity).length + (st.corners || []).filter((o) => o === Infinity).length;
  if (!(area > expected - TIP * cusps - 1e-4 * (1 + expected)) || !(area < most + 1e-4 * (1 + expected))) say(`area ${area.toFixed(5)}, and the surface has ${expected.toFixed(5)}${waists.length ? ' to ' + most.toFixed(5) : ''}`);

  // ---- the seams
  const seen = new Map(), by = new Map(), { geo, reduce, same } = reducer(m, shape.home), one = Int32Array.from({ length: n }, (_, i) => i), of = (i) => { while (one[i] !== i) i = one[i] = one[one[i]]; return i; }, join = (a, b) => { one[of(a)] = of(b); };
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = tri[t + k], b = tri[t + ((k + 1) % 3)], c = tri[t + ((k + 2) % 3)], key = a < b ? a * n + b : b * n + a;
    seen.set(key, seen.has(key) ? null : { a, b, c });
  }
  // (the edges that have no length on the figure)
  const shut = [];
  const id = sewn(pos, new Set([...seen.values()].flatMap((e) => (e ? [e.a, e.b] : []))), NEAR * shape.radius);
  for (const e of seen.values()) { if (!e) continue; const a = id[e.a], b = id[e.b]; if (a === b) { join(e.a, e.b); shut.push(e); continue; } const key = a < b ? a * n + b : b * n + a, l = by.get(key); if (l) l.push(e); else by.set(key, [e]); }
  /** The end without end whose room the point x is in, in a word: a funnel's or a cusp's; null for a point of neither. (A corner at infinity is told as half of a cusp, whose horocycle is twice as long.) */
  const roomOf = (x) => {
    const r = reduce(x), word = (y, i) => { const e = geo.st.pants[y][i]; return e.f !== undefined ? 'f' + e.f : e.k !== undefined ? 'k' + e.k : 'c' + e.c; };
    if (!r) return null;
    if (r.funnel) return word(r.funnel.y, r.end);
    const deep = geo.hex[r.y].end.map((e, i) => ({ i, h: e.X ? -mdot(r.u, e.X) / (geo.st.pants[r.y][i].k === undefined ? 1 : 2) : Infinity })).sort((a, b) => a.h - b.h)[0];
    return deep.h < ROOM ? word(r.y, deep.i) : null;
  };
  // (the edges that cross an end, by the end's word)
  const across = new Map();
  // (the motions that were found to be the pattern's own, from the edges whose places are nearest: a far one's own numbers would say less. An edge goes by one of them if it carries the two ends where they belong)
  // (a motion that was found far from here has no digits left for these points: what it makes of them is then nowhere near, or no point at all)
  /** How near to one another the places of two points are that are one on the surface, D carried to A: the farther out, the fewer digits the motions between have left. */
  const near = (D, A) => 1e-7 + 1e-12 * A[2] * D[2];
  const motions = [], carried = (h, D, A) => { const p = carry(h, D); return Math.hypot(p[0] - A[0], p[1] - A[1], p[2] - A[2]) < 0.01 * A[2] && dist(p, A) < near(D, A); }, known = (D, E, A, B, way) => motions.find((h) => h.ok && h.way === way && carried(h, D, A) && carried(h, E, B));
  /**
   * Is h one of the pattern's motions? Asked at three points a good way off the edge it was found at: one is moved by less than it is told by where the triangle beside the edge is a sliver.
   * (off: how far the ends of that edge may be from where they belong, as a share of its length: which way it runs is told no better, nor where the three points go)
   */
  const inGroup = (h, off) => {
    let yes = 0, no = 0;
    for (const [x, y] of [[0.13, 0.21], [0.31, -0.17], [-0.22, 0.16], [0.07, -0.3], [0.2, 0.27]]) {
      const { back, c, s } = h.from, at = back([c * x - s * y, s * x + c * y, Math.hypot(1, x, y)]);
      if (same(at, carry(h, at), 2e-5 + 0.7 * off)) yes++; else no++;
      if (yes === 3) return true;
      if (no === 3) return false;
    }
    return false;
  };
  let glued = 0, free = 0, many = 0, apart = 0;
  // (the nearest first, and of those that are equally far the longest: which way a seam runs is told by the length of its edge, and the short ones beside it go by the motion of the long one)
  const far = (e) => Math.max(P[e.a][2], P[e.b][2]), rows = [...by.values()].map((l) => ({ l, far: Math.ceil(Math.log2(Math.max(...l.map(far)))), long: dist(P[l[0].a], P[l[0].b]) })).sort((a, b) => a.far - b.far || b.long - a.long).map((x) => x.l), alone = [];
  for (const l of rows) {
    if (l.length > 2) { many++; continue; }
    const [e, o] = l, A = P[e.a], B = P[e.b], long = dist(A, B);
    if (!o) { free++; alone.push(e); continue; }
    glued++;
    join(e.a, id[o.a] === id[e.a] ? o.a : o.b); join(e.b, id[o.a] === id[e.a] ? o.b : o.a);
    const back = id[o.a] !== id[e.a], D = P[back ? o.b : o.a], E = P[back ? o.a : o.b];
    if (!(long > 1e-7)) continue;
    // (a needle's two sides stand so near at its end that their lengths tell nothing there)
    apart = Math.max(apart, Math.abs(long - dist(D, E)) / Math.max(long, 1e-3));
    if (Math.abs(long - dist(D, E)) > 1e-6 * Math.max(1, long)) say(`two edges that are one on the figure at ${[0, 1, 2].map((k) => (pos[3 * e.a + k] - shape.centre[k]).toFixed(3))} are ${long.toFixed(5)} and ${dist(D, E).toFixed(5)} long in the pattern`);
    if (long < 1e-3) continue;
    // (the triangles of the two edges stand on the two sides of the seam: the motion is one that keeps the way round, unless the two edges run the same way)
    const way = back ? 1 : -1;
    if (known(D, E, A, B, way)) continue;
    const h = { from: stand(D, E), to: stand(A, B), way }, ok = inGroup(h, near(D, A) / long);
    motions.push({ ...h, ok });
    if (!ok) say(`the seam at ${[0, 1, 2].map((k) => (pos[3 * e.a + k] - shape.centre[k]).toFixed(3))} is sewn by a motion that is none of the pattern's`);
  }
  // (a mirror is told by the whole of a straight run of free edges, and not by each: far out a short one does not say well which way it runs, and a needle may be cut off so nearly along its
  // mirror that the edge there would pass for one on it. Where the rim turns by a ten-thousandth it is another run)
  const beside = new Map(), run = new Map(alone.map((e) => [e, e])), first = (e) => { while (run.get(e) !== e) e = run.get(e); return e; }, runs = new Map(), other = (e, i) => (e.a === i ? e.b : e.a);
  for (const e of alone) for (const i of [e.a, e.b]) if (beside.has(i)) beside.get(i).push(e); else beside.set(i, [e]);
  for (const [i, l] of beside) {
    const [x, y] = l.map((e) => P[other(e, i)]);
    if (l.length === 2 && Math.PI - angleAt(P[i], x, y) < 1e-4 + DIGITS / Math.min(dist(P[i], x), dist(P[i], y))) run.set(first(l[0]), first(l[1]));
  }
  for (const e of alone) { const k = first(e); if (runs.has(k)) runs.get(k).push(e); else runs.set(k, [e]); }
  const endsOf = (list) => { const l = list.flatMap((e) => [e.a, e.b]), ends = l.filter((i, k) => l.indexOf(i) === l.lastIndexOf(i)).sort((i, j) => P[i][2] - P[j][2]); return ends.length === 2 ? ends : [list[0].a, list[0].b]; };
  const longOf = (list) => { const [i, j] = endsOf(list); return dist(P[i], P[j]); }, lying = new Map();
  for (const list of runs.values()) {
    const [i, j] = endsOf(list);
    if (!(dist(P[i], P[j]) > 1e-6)) continue;
    const F = stand(P[i], P[j]), h = { from: F, to: F, way: -1 };
    lying.set(list, { h, ok: inGroup(h, DIGITS / dist(P[i], P[j])) });
  }
  // (where a horn of a corner at infinity is a hundred-thousandth wide at its end, the cut across it goes so slantwise that it passes for a mirror. But no two mirrors meet up there: where the rim has a
  // sharp corner in that room and both of the runs that make it pass for one, the shorter is the cut)
  const cutsAcross = (list) => list.every((e) => roomOf(P[e.a]) && roomOf(P[e.a]) === roomOf(P[e.b])) && endsOf(list).some((v) => {
    const l = beside.get(v), [x, y] = l.map((e) => runs.get(first(e))), beyond = list === x ? y : x;
    return l.length === 2 && x !== y && lying.get(beyond)?.ok && angleAt(P[v], P[other(l[0], v)], P[other(l[1], v)]) < 0.1 && longOf(list) < longOf(beyond);
  });
  for (const [list, { h, ok }] of lying) {
    if (!ok || !cutsAcross(list)) { motions.push({ ...h, ok }); if (ok) continue; }
    for (const e of list) {
      const end = roomOf(P[e.a]);
      if (end && end === roomOf(P[e.b])) { if (!across.has(end)) across.set(end, []); across.get(end).push([e.a, e.b]); } else say(`a free edge at ${[0, 1, 2].map((k) => (pos[3 * e.a + k] - shape.centre[k]).toFixed(3))} is on no mirror`);
    }
  }
  // (where a horn runs out into a point)
  for (const e of shut) {
    if (!(dist(P[e.a], P[e.b]) > 1e-6)) continue;
    const end = roomOf(P[e.a]);
    if (end && end === roomOf(P[e.b])) { if (!across.has(end)) across.set(end, []); across.get(end).push([e.a, e.b]); } else say(`an edge of the length ${dist(P[e.a], P[e.b]).toExponential(1)} in the pattern has none on the figure, at ${[0, 1, 2].map((k) => (pos[3 * e.a + k] - shape.centre[k]).toFixed(3))}`);
  }
  if (many) say(`${many} edges of the figure have more than two sheets`);
  // (each end that has no end is cut across once, by one run of edges: round a cusp or a funnel, from side to side at a corner)
  const ended = new Set(), endless = [...st.orders.flatMap((o, f) => (o === Infinity ? ['f' + f] : [])), ...(st.corners || []).flatMap((o, k) => (o === Infinity ? ['k' + k] : [])), ...Object.entries(st.cuts).flatMap(([c, x]) => (x.open ? ['c' + c] : []))];
  for (const [end, list] of across) {
    const up = new Map(), top = (i) => { while (up.has(i)) i = up.get(i); return i; };
    for (const [a, b] of list) { const x = top(id[a]), y = top(id[b]); if (x !== y) up.set(x, y); ended.add(id[a]).add(id[b]); }
    const runs = new Set(list.flat().map((i) => top(id[i]))).size;
    if (runs > 1) say(`the end ${end} is cut across ${runs} times`);
  }
  if (endless.sort().join() !== [...across.keys()].sort().join()) say(`the ends ${[...across.keys()].sort().join()} are cut across where the surface has ${endless.join()}`);

  // ---- the angle round each point: whole at a plain one, a turn over n at a cone point
  const round = new Map(), short = new Map(), rim = new Set();
  for (const l of by.values()) if (l.length === 1) { rim.add(of(l[0].a)); rim.add(of(l[0].b)); }
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = tri[t + k], j = of(i), x = P[tri[t + ((k + 1) % 3)]], y = P[tri[t + ((k + 2) % 3)]];
    round.set(j, (round.get(j) || 0) + angleAt(P[i], x, y)); short.set(j, Math.min(short.get(j) ?? Infinity, dist(P[i], x), dist(P[i], y)));
  }
  const cones = [], corners = [], endedAt = new Set([...ended].map(of));
  for (const [i, a] of round) {
    const whole = rim.has(i) ? Math.PI : 2 * Math.PI;
    if (Math.abs(a - whole) < 1e-4 + DIGITS / short.get(i) || endedAt.has(i)) continue;
    const order = whole / a;
    if (order > 1.5 && Math.abs(order - Math.round(order)) < 1e-3 * order) (rim.has(i) ? corners : cones).push({ i, order: Math.round(order) });
    else say(`round the point at ${[0, 1, 2].map((k) => (pos[3 * i + k] - shape.centre[k]).toFixed(3))} the angles add up to ${(a / Math.PI).toFixed(5)} π`);
  }
  const list = (x) => x.filter((o) => o !== Infinity).sort((a, b) => a - b).join();
  if (list(cones.map((c) => c.order)) !== list(st.orders)) say(`cone points ${list(cones.map((c) => c.order))} where the surface has ${list(st.orders)}`);
  if (list(corners.map((c) => c.order)) !== list(st.corners || [])) say(`corners ${list(corners.map((c) => c.order))} where the surface has ${list(st.corners || [])}`);
  const strangers = [];
  for (const { f, at } of tips) {
    const order = st.orders[f];
    if (order === Infinity) continue;
    const c = cones.reduce((best, x) => { const d = Math.hypot(...[0, 1, 2].map((k) => pos[3 * x.i + k] - at[k])); return !best || d < best.d ? { ...x, d } : best; }, null);
    if (!c || c.d > 0.02 * shape.radius) { say(`no cone point stands at the tip of f${f}`); continue; }
    const Q = apply(inv(shape.home), conePoint(geo, f)), a = 2 * Math.PI / order;
    if (c.order !== order) say(`the tip of f${f}, of the order ${order}, wears a cone point of the order ${c.order}`);
    // (at the point itself several tiles meet: the pattern turned about both is asked beside them)
    const beside = (p, w) => apply(mul(turnAbout(p, w), frameToward(p, [0, 0, 1])), [Math.sinh(0.05), 0, Math.cosh(0.05)]);
    if (!Array.from({ length: 720 }, (_, i) => (i * a) / 720).some((w) => [1, -1].some(() => same(beside(P[c.i], 0.01), beside(Q, w), 2e-3)))) strangers.push(f);
  }
  return { worn: true, faults, n, triangles: tri.length / 3, area, expected, turned, over: over / (up + down), glued, free, many, apart, motions: motions.length, strangers };
}

/** The tips of the figure's spikes, by the number of the cone point: a ball's, or a plate's one. */
export function tipsOf(shape) {
  const { pose } = shape.sheet, out = [], { pos } = shape.mesh.at(1), n = pos.length / 3;
  for (const p of pose.pieces) if (!p.shape) for (const e of p.ends || []) {
    if (e.kind !== 'spike' || e.cusp || e.f === undefined) continue;
    let best = -1, far = -Infinity;
    for (let i = 0; i < n; i++) { const d = [0, 1, 2].map((k) => pos[3 * i + k] - p.c[k]), h = d[0] * e.dir[0] + d[1] * e.dir[1] + d[2] * e.dir[2], w = Math.hypot(...d); if (h > 0.999 * w && h > far) { far = h; best = i; } }
    if (best >= 0) out.push({ f: e.f, at: [pos[3 * best], pos[3 * best + 1], pos[3 * best + 2]] });
  }
  return out;
}

/** The corners of the figure's mirrors that wear another corner of the pattern than the one of their own number: [{ k, apart: how far the two are from each other on the surface }]. */
export function cornersAstray(m, shape) {
  const geo = geometry({ ...m.st, view: I3 }), { pos } = shape.mesh.at(1), n = pos.length / 3, at = (k) => { const y = m.st.pants.findIndex((p) => p.some((e) => e.k === k)); return apply(geo.M[y], geo.hex[y].end[m.st.pants[y].findIndex((e) => e.k === k)].P); };
  return shape.sheet.pose.pieces.flatMap((p) => cornerSpots(p).flatMap(({ idx, at: to, e }) => {
    // (a ball's crown numbers its corners for itself, a plate and a tube have the surface's own numbers)
    const k = idx + (e ? Math.min(...Object.values(m.st.crowns).find((c) => c && c.neck === e.c).corners) : 0);
    let best = -1, far = Infinity;
    for (let i = 0; i < n; i++) { const d = Math.hypot(pos[3 * i] - to[0], pos[3 * i + 1] - to[1], pos[3 * i + 2] - to[2]); if (d < far) { far = d; best = i; } }
    const apart = far < 0.05 * shape.radius ? apartOn(m, shape, best, at(k)) : Infinity;
    return apart < 1e-3 ? [] : [{ k, apart }];
  }));
}
