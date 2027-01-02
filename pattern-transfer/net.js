// Cut any surface into triangles of one kind, so that a pattern of the plane knows where to go.
//
// Some points of the surface are chosen as the vertices of a net. Its faces are the ones of Delaunay, which is the side of
// a convex hull that looks at the eye in all three geometries, and with cusps among the vertices it is the one of Epstein
// and Penner. Each face is cut from its middle C into flags: triangles V, M, C with a vertex, the middle of an edge and the
// middle of a face. Whoever crosses a side of a flag comes to its neighbor, which has the same two corners there. So do the
// triangles of ∗632 and of ∗442, and that is all that carry.js needs.
import { copiesOf, homeOf } from '../mini/fold.js';
import { TIP, apply, dot, cross, minus, mul, near, placeOf, sum, times } from '../mini/math.js';
import { sitesOf } from '../pattern-lab/sites.js';

const ideal = (G, v) => G.kind === 'H' && Math.abs(G.form(v, v)) < 1e-6 * Math.max(1, v[2] * v[2]);
const MOST = 400; // flags that a surface may have

/** The hull's side of four points: negative where p lies below the plane of a, b and c, which a face may not have. */
function below(G, a, b, c, p) {
  const up = ([x, y, z]) => (G.kind === 'E' ? [x, y, x * x + y * y] : [x, y, z]);
  const [o, u, v, w] = [a, b, c, p].map(up);
  const n = cross(minus(u, o), minus(v, o));
  // Seen from the eye, which for a ball and a hyperboloid is the pole's origin, the face runs the way of a clock or against it.
  const size = Math.hypot(...n) * Math.max(1e-9, Math.hypot(...minus(w, o)));
  return (G.kind === 'S' ? -1 : 1) * (dot(n, minus(w, o)) / size);
}
const left = (a, b, p) => dot(cross(a, b), p) / (Math.hypot(...a) * Math.hypot(...b) * Math.hypot(...p));

/** The face to the left of an edge: its corners in order, or nothing where the surface is open there. */
function faceBy(G, points, a, b) {
  let best = null;
  for (const p of points) {
    if (left(a, b, p) < 1e-9 || near(p, a, 1e-7) || near(p, b, 1e-7)) continue;
    if (!best || below(G, a, b, best, p) < -1e-9) best = p;
  }
  if (!best) return null;
  const all = points.filter((p) => near(p, a, 1e-7) || near(p, b, 1e-7) || Math.abs(below(G, a, b, best, p)) < 1e-7);
  const middle = G.norm(all.reduce(sum)), back = G.inverse(G.lift(middle));
  const turn = (p) => { const [x, y] = apply(back, p); return Math.atan2(y, x); };
  const from = turn(a);
  return all.sort((p, q) => ((turn(p) - from + 4 * Math.PI + 1e-9) % (2 * Math.PI)) - ((turn(q) - from + 4 * Math.PI + 1e-9) % (2 * Math.PI)));
}

/**
 * Which flags wear the pattern and which its other side. Neighbors take turns, and then it goes on over every side as in the
 * plane. At a mirror it meets itself. Where the surface has a glide and no mirror, that cannot be had everywhere: then some
 * sides of flags are like mirrors, and a pattern that has a hand folds back there in place of being torn.
 */
function hands(flags) {
  flags[0].side = flags[0].hand;
  const queue = [0];
  for (const i of queue) for (const k of flags[i].to) if (flags[k].side === undefined) { flags[k].side = -flags[i].side; queue.push(k); }
}

/** The motions of a surface and its sites, made once. */
const known = new WeakMap();
export function groundOf(scene) {
  if (!known.has(scene)) {
    // Copies enough for the largest face, and not more than it takes an instant to go through.
    const { G, center, area, reach, inradius } = scene, many = 700;
    const far = G.kind === 'S' ? 9 : G.kind === 'H' ? Math.max(2 * Math.min(reach, 4) + 1, Math.acosh(1 + (many * area) / (2 * Math.PI))) : 14 * Math.max(reach, inradius);
    const { kinds } = sitesOf(scene);
    // (a cusp between mirrors that the sites left out, for want of copies)
    for (const f of scene.features) if (f.order === Infinity && f.kind !== 'rim' && !kinds.some((k) => near(placeOf(k.frame), placeOf(f.home), 1e-6))) kinds.push({ kind: 2, order: Infinity, frame: f.home });
    const motions = copiesOf(scene, center, (p) => G.dist(p, center), far).map((c) => c.motion);
    // (that list ends at 250, which is fewer than stand about a cone of a high order: turn those next to it all the way round)
    for (const k of kinds) if (isFinite(k.order) && k.order > 24) {
      const seen = motions.map((m) => apply(m, center)), close = motions.slice(0, 24);
      for (let i = 0; i < k.order; i++) for (const m of close) { const g = mul(G.rotate(placeOf(k.frame), (2 * Math.PI * i) / k.order), m), p = apply(g, center); if (!seen.some((q) => near(p, q, 1e-5 * Math.max(1, p[2])))) { seen.push(p); motions.push(g); } }
    }
    known.set(scene, { kinds, motions });
  }
  return known.get(scene);
}

/** The vertices that the sites of some kinds give, near the cell. A cusp is a point of the light cone, as far up it as its nearest copy allows. */
function pointsOf(scene, kinds) {
  const { G } = scene, { motions } = groundOf(scene), out = [];
  for (const kind of kinds) {
    const one = kind.kind >= 2;
    let p = one ? apply(kind.frame, TIP) : placeOf(kind.frame);
    if (one) {
      let least = Infinity;
      for (const g of motions) { const d = -G.form(p, apply(g, p)); if (d > 1e-7) least = Math.min(least, d); }
      if (isFinite(least)) p = times(Math.sqrt(3 / least), p);
    }
    for (const g of motions) { const q = apply(g, p); if (!out.some((o) => near(o, q, 1e-6 * Math.max(1, Math.abs(q[2]))))) out.push(q); }
  }
  return out;
}

const areaOf = (G, [a, b, c]) => {
  const [p, q, r] = [a, b, c].map((v) => (ideal(G, v) ? times(1, v) : v));
  const angle = (o, u, w) => {
    if (ideal(G, o)) return 0;
    const back = G.inverse(G.lift(o)), [x, y] = [u, w].map((v) => { const d = apply(back, v); return Math.atan2(d[1], d[0]); });
    const t = Math.abs(x - y);
    return Math.min(t, 2 * Math.PI - t);
  };
  return Math.abs(angle(p, q, r) + angle(q, r, p) + angle(r, p, q) - Math.PI);
};

/**
 * The net of a surface over the sites of some kinds.
 * { flags: [{ corners: [V, M, C], to: [across MC, across VC, across VM], degree: [of V, of C], hand }] }, or nothing where
 * those points make none: they are too few on the ball, or the surface runs out for ever.
 */
export function netOf(scene, kinds) {
  const { G, center } = scene, { motions } = groundOf(scene);
  const points = pointsOf(scene, kinds);
  if (points.length < 3 || points.length > 6000) return null;
  const homeward = (p) => { const L = G.lift(p); return mul(homeOf(scene, L), G.inverse(L)); };
  const flags = [], faces = [], queue = [];

  // One flag of each orbit. How far its middle is from the middle of the cell, once it is home, is the same for all of an orbit.
  function find([v, m, c]) {
    const mid = G.norm(sum(sum(v, m), c)), g = homeward(mid), p = apply(g, mid), depth = G.dist(p, center);
    const same = flags.findIndex((f) => Math.abs(f.depth - depth) < 1e-5 && motions.some((h) => near(apply(h, p), f.mid, 1e-5)));
    return { same, g, p, depth };
  }
  function addFace(face) {
    const c = G.norm(face.reduce(sum)), g = homeward(c), here = face.map((p) => apply(g, p)), C = apply(g, c), made = [];
    here.forEach((v, i) => {
      for (const [a, b] of [[v, here[(i + 1) % here.length]], [v, here[(i - 1 + here.length) % here.length]]]) {
        const corners = [a, G.norm(sum(a, b)), C], { same, p, depth } = find(corners);
        if (same >= 0) continue;
        // (kept where its middle is at home, so that what is near it is near the cell)
        const h = homeward(G.norm(corners.reduce(sum)));
        flags.push({ corners: corners.map((q) => apply(h, q)), mid: p, depth, other: apply(h, b), sides: here.length, ring: here.map((q) => apply(h, q)) });
        made.push(flags.length - 1);
      }
    });
    if (made.length) { faces.push(C); queue.push(...made); }
    return flags.length <= MOST;
  }
  const first = points.filter((p) => !ideal(G, p)).concat(points).reduce((a, p) => (!a || -G.form(p, center) < -G.form(a, center) - 1e-9 ? p : a), null);
  const start = G.kind === 'H' ? first : points.reduce((a, p) => (G.dist(p, center) < G.dist(a, center) - 1e-9 ? p : a));
  const gap = (p) => (G.kind === 'H' ? -G.form(p, start) : G.dist(p, start));
  const next = points.filter((p) => !near(p, start, 1e-7)).reduce((a, p) => (!a || gap(p) < gap(a) - 1e-9 ? p : a), null);
  if (!next) return null;
  const one = faceBy(G, points, start, next);
  if (!one || one.length < 3 || !addFace(one)) return null;
  // Over each edge to the face beyond it.
  while (queue.length) {
    const f = flags[queue.pop()], [v] = f.corners, w = f.other;
    const inner = left(v, w, f.corners[2]) > 0, face = faceBy(G, points, inner ? w : v, inner ? v : w);
    if (!face || face.length < 3 || !addFace(face)) return null;
    f.beyond = face;
  }
  const who = (corners) => find(corners).same;
  for (const f of flags) {
    const [v, m, c] = f.corners, w = f.other, C2 = G.norm(f.beyond.reduce(sum));
    const i = f.ring.findIndex((p) => near(p, v, 1e-6 * Math.max(1, v[2]))), n = f.ring.length;
    const beside = [f.ring[(i + 1) % n], f.ring[(i + n - 1) % n]].find((p) => !near(p, w, 1e-6 * Math.max(1, w[2])));
    f.to = [who([w, m, c]), who([v, G.norm(sum(v, beside)), c]), who([v, m, C2])];
    if (f.to.some((k) => k < 0)) return null;
    f.hand = Math.sign(left(v, m, c));
  }
  // How many faces stand about a vertex: walk round it until the edge is the first one again.
  for (const f of flags) {
    const [v] = f.corners;
    if (ideal(G, v)) { f.degree = [Infinity, f.sides]; continue; }
    const g = homeward(v), V = apply(g, v), W = apply(g, f.other);
    let edge = W, n = 0;
    do {
      const face = faceBy(G, points, V, edge);
      if (!face) return null;
      const i = face.findIndex((p) => near(p, V, 1e-6 * Math.max(1, V[2])));
      edge = face[(i - 1 + face.length) % face.length];
    } while (++n < 200 && !near(edge, W, 1e-5 * Math.max(1, W[2])));
    if (n === 200) return null;
    f.degree = [n, f.sides];
  }
  // All of the surface, once: a net that lacks a face, or has one twice, is none.
  if (G.kind !== 'E' && Math.abs(flags.reduce((a, f) => a + areaOf(G, f.corners), 0) / scene.area - 1) > 1e-3) return null;
  if (flags.some((f, i) => f.to.some((k, side) => flags[k].to[side] !== i))) return null;
  // (a cone of order n turns what stands at it into itself, so a vertex there has a multiple of n faces)
  const orders = kinds.filter((k) => k.kind < 2 && k.order > 2);
  for (const f of flags) for (const k of orders) if (isFinite(f.degree[0]) && motions.some((g) => near(apply(g, placeOf(k.frame)), f.corners[0], 1e-5)) && f.degree[0] % k.order) return null;
  hands(flags);
  return { flags, points: points.length };
}
