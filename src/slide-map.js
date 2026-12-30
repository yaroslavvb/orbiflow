// slide-map.js — how each place of a hyperbolic surface's pattern, as a slider has it now, lies in the pattern of the shape that the surface had a moment ago. Pure: no DOM, no WebGL.
//
// The fluid is kept on one piece of the surface (fluid-domain.js), and a slider gives the surface another shape at every picture. His note of Fri 18 Dec 2026, 10:09, of a Twist under the Jets: "they're jerky. Find a way to move this
// motion with less jerkiness". On a flat surface the ink shears with the lattice. On a hyperbolic one it was read into each new piece by one rigid motion: so it went with the pattern in the middle of the picture alone, and tore along the
// walls of the piece.
//
// The pattern is laid of tiles: the hexagons of the surface's pairs of pants, front and back (pants.js, tree.js). Two shapes of one surface have the same tiles, known by the steps from one to the next (stepOf): over a seam, or over a cut so
// many rounds along it. So the map goes tile by tile, and by that it carries the one group of the pattern into the other: what lies on a copy goes to the same place of the same copy.
//
//   A hexagon goes onto the same hexagon of the other shape corner to corner, by Wachspress' coordinates (they take a convex polygon onto a convex polygon one to one; skin-map.js has them for the figure), and each side onto itself with every
//   place at the same share of its length, as slider-hold.js has it. So two tiles agree on the side that they share, and what stands on a side in the middle of the pane stays there. A cusp's end goes over by the cusp's own motion, for it is
//   the same in every shape, and what lies beyond a funnel's waist stays so far from it as it was.
//   A Twist leaves the hexagons as they are and slides those on one side of the cut along it. The pattern's lines break there. The ink does not: it is drawn along on either side, by less and less with the way from the cut, in a collar.
//
// Everything is told in the frame at the middle of a hexagon (geo.hc, geo.nb's Mc), where the numbers are the smallest. The card works the same map out for each of its pixels, from the numbers of a hexagon (fluid-slide-shaders.js).

import { I3, FLIP_X, ORIGIN, apply, applyInto, dist, frameAt, inv, mcross, mdot, mul, neg, offAxis, tx } from './hyp.js';
import { stepOf } from './tree.js';
import { TileSet, knownWithin } from './tile-set.js';

/** A hexagon with a cusp at each end has the most sides: three seams, and three chords where it is cut off (pants.js). */
export const MOST_SIDES = 9;
/** What an end of a hexagon asks beside its sides: nothing; the ink slides along a cut in a collar; beyond the side is a cusp; beyond it a funnel. */
export const NO_END = 0, COLLAR = 1, CUSP = 2, FUNNEL = 3;

/** On a side the way to it is no less than this. */
const NEAR_NOUGHT = 1e-9;
/** A collar goes no farther than this share of the way to what is beside it: it must not reach a cone point, a mirror or the next collar (skin-map.js, SHORT_OF). */
const SHORT_OF = 0.95;
/** The collars are made narrower for what stands in the middle of the pane, but to no less than this share of their room. */
const SPARED = 0.4;
/** By which part of the whole a Twist slides the ink at the depth r of a collar, from the cut (0) to the rim (1), where it begins from nothing without a bend. All of the way in nearly even steps, for the steepest one draws the ink out the most. */
export const slid = (r) => (r < 1 ? 1 - 1.25 * r + 0.25 * r ** 5 : 0);
const STEEPEST = 1.25;

// ---- one hexagon onto the other

/** The hexagon y of a geometry as a polygon in its middle's frame: its corners, the lines of its sides with the hexagon on their positive side, and how long each is. */
function polygonOf({ hc }, y) {
  const { verts, sides } = hc[y], m = verts.length;
  return { m, corners: verts, lines: sides.map((s) => neg(s.n)), long: verts.map((v, k) => dist(v, verts[(k + 1) % m])) };
}
/** The frame at the first corner of a side, along it, the hexagon to its left. */
const alongSide = ({ corners, lines }, k) => frameAt(corners[k], mcross(lines[k], corners[k]));

/**
 * What takes a polygon onto the same one of another shape, as its numbers (hexOf) say: (p, out), for a place inside or on the rim. A corner weighs by the sine of its angle over the ways to its two sides.
 * On a side only the side's own two corners count, and their sum is the place atanh(b sinh d / (a + b cosh d)) from the first. It is given the same share of the new side's length, and the correction fades with the side's weight inside.
 */
function polygonOnto({ m, lines, sines, sides, corners }) {
  const l = new Float64Array(m), w = new Float64Array(m);
  return (p, out) => {
    for (let k = 0; k < m; k++) l[k] = Math.max(NEAR_NOUGHT, mdot(p, lines[k]));
    let total = 0;
    for (let k = 0; k < m; k++) total += w[k] = sines[k] / (l[k] * l[k ? k - 1 : m - 1]);
    for (let k = 0; k < m; k++) w[k] /= total;
    for (let k = 0; k < m; k++) {
      const { ratio, whole, ch, sh } = sides[k], q = k + 1 < m ? k + 1 : 0, x = w[k], y = w[q];
      const s = ratio * Math.atanh(Math.min(1 - 1e-7, (y * sh) / (x + y * ch))), A = Math.sinh(whole - s), B = Math.sinh(s), more = ((x + y) * (y * A - x * B)) / (A + B);
      w[k] += more; w[q] -= more;
    }
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < m; k++) { const c = corners[k]; x += w[k] * c[0]; y += w[k] * c[1]; z += w[k] * c[2]; }
    const s = 1 / Math.sqrt(Math.max(1e-30, z * z - x * x - y * y));
    out[0] = x * s; out[1] = y * s; out[2] = z * s;
    return out;
  };
}

/**
 * The hexagon y of `now` with all that says how it lies in that of `was`:
 *   m, from, lines, sines, sides, corners   its corners, its sides' lines, the sine of the angle at each corner, { d: how long the side is, ratio, whole, ch, sh } of each side, and the corners of the hexagon that was (polygonOnto)
 *   ends                              of each of its three ends what it asks (NO_END, …): { kind, side: the number of its side, K, Ki, by, wide }. A collar: the frame along the cut in the shape that was, by how much the ink there goes along it
 *                                     and how far the collar goes. A cusp: K the motion that takes the one onto the other. A funnel: the frames along its waist, Ki the way into that of now, and by, how many times as long it was
 *   isStill                           neither its sides nor a Twist changes it
 *   isFlat                            two cone points of order 2 and their cut: a segment with nothing in it (but the funnel beyond, of 22f)
 *   onto(par, p, out)                 the map: the place p of that hexagon, front (0) or back (1), in the hexagon that was
 */
function hexOf(now, was, y, collars) {
  const a = polygonOf(now, y), b = polygonOf(was, y), { m, lines } = a, isFlat = now.hex[y].flat, of = now.hex[y].sides, isStill = a.long.every((d, k) => Math.abs(d - b.long[k]) < 1e-12);
  const h = {
    m, from: a.corners, lines, isFlat, isStill: isStill && !collars.length, isRigid: isStill || isFlat, corners: b.corners,
    sines: lines.map((n, k) => { const c = mcross(lines[k ? k - 1 : m - 1], n); return Math.sqrt(Math.max(1e-30, -mdot(c, c))); }),
    sides: a.long.map((d, k) => ({ d, ratio: d > 1e-9 ? b.long[k] / d : 1, whole: Math.max(1e-9, b.long[k]), ch: Math.cosh(d), sh: Math.sinh(d) })),
    ends: now.st.pants[y].map((e, i) => {
      const side = of.findIndex((s) => s.chord === i || s.cuff === i), collar = collars.find((c) => c.i === i);
      if (side >= 0 && of[side].chord !== undefined) return { kind: CUSP, side, K: mul(alongSide(b, side), inv(alongSide(a, side))), Ki: I3, by: 0, wide: 0 };
      if (e.c !== undefined && now.st.cuts[e.c].open) return { kind: FUNNEL, side, K: alongSide(b, side), Ki: inv(alongSide(a, side)), by: b.long[side] / a.long[side], wide: 0 };
      return collar ? { kind: COLLAR, side, ...collar } : { kind: NO_END, side, K: I3, Ki: I3, by: 0, wide: 0 };
    }),
  };
  const inside = h.isRigid ? (p, out) => { out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; return out; } : polygonOnto(h);
  h.onto = (par, p, out) => {
    for (const { kind, side, K, Ki, by } of h.ends) {
      // (a place on the side itself is the same by either. In a hexagon with nothing in it, 22f's, there is this alone, for what lies a hair on this side of its waist too)
      if (!(kind >= CUSP) || !(isFlat || mdot(p, lines[side]) < 1e-9)) continue;
      if (kind === CUSP) return applyInto(out, K, p);
      const q = apply(Ki, p);
      return applyInto(out, K, offAxis(by * Math.asinh(q[0] / Math.hypot(1, q[1])), Math.asinh(q[1])));
    }
    inside(p, out);
    for (const { kind, K, Ki, by, wide } of h.ends) {
      if (kind !== COLLAR) continue;
      const q = apply(Ki, out), s = by * slid(Math.abs(Math.asinh(q[1])) / wide);
      if (s) applyInto(out, K, apply(tx(par ? -s : s), q));
    }
    return out;
  };
  return h;
}

// ---- a Twist

/** How far a collar may go from the cut at the end i of the hexagon y; 0 for one with nothing in it. */
function roomAt({ hex }, y, i) {
  const H = hex[y], end = H.end[i];
  if (H.flat) return 0;
  const apart = (n) => Math.acosh(Math.max(1, Math.abs(mdot(end.n, n))));
  const others = H.end.flatMap((e, j) => (j === i || e.kind === 'cusp' ? [] : [e.kind === 'cuff' ? apart(e.n) / 2 : Math.asinh(Math.abs(mdot(e.P, end.n)))]));
  return Math.min(Math.asinh(1 / Math.sinh(end.len / 2)), SHORT_OF * Math.min(...others));
}

/**
 * The collars of each hexagon where a Twist slides something between the two shapes: [y] → [{ i, K, Ki, by, wide }], as in hexOf. The two sides of a cut take of the way what their collars are wide.
 * `mid`: the place in the middle of the pane, { y, p }, in the hexagon of the shape that was. What stands there does not go, so the collar ends short of it, where there is room for the ink to go all the same.
 */
function collarsOf(now, was, mid) {
  const { st, hex, sides, Ci } = was, out = st.pants.map(() => []);
  for (const [c, { len, tw }] of Object.entries(st.cuts)) {
    const by = ((tw || 0) - (now.st.cuts[c].tw || 0)) * len, [a, b] = sides[c] || [];
    if (!(Math.abs(by) > 1e-12) || !a || !b) continue;
    const rooms = [a, b].map(({ y, i }) => roomAt(was, y, i)), sum = (l) => l[0] + l[1];
    let wide = [a, b].map(({ y, i }, side) => (mid?.y === y ? Math.min(rooms[side], 0.9 * Math.asinh(Math.abs(mdot(mid.p, apply(Ci[y], hex[y].end[i].n))))) : rooms[side]));
    // (two cone points of order 2 have nothing in their own piece, whose cut runs from the one to the other and back: there all of the way is the other side's. With the middle of the pane on that line, as 22∗∞ opens, or close by it, the
    // ink had no room left to go along in, and was cut in two along the line. So the middle goes with it there, as the two cone points do)
    if (sum(wide) < SPARED * sum(rooms)) wide = rooms;
    [a, b].forEach(({ y, i }, side) => {
      if (!(wide[side] > 1e-6)) return;
      const add = (at, K) => out[y].push({ i: at, K, Ki: inv(K), by: (by * wide[side]) / (wide[0] + wide[1]), wide: wide[side] }), { K } = hex[y].end[i];
      add(i, mul(Ci[y], K));
      // (the top of a crown's collar has the cut twice, the second time as the mirror image of the first: tree.js, addCollarChain)
      if (i === 0 && st.pants[y][1].twin) add(1, mul(Ci[y], mul(FLIP_X, K)));
    });
  }
  return out;
}

// ---- the map

/** How many times as long a short line of the ink may be made at the most, as the hexagons' numbers say: by the change of a side's length, or where one place slides past the next by g for each unit of the way between them. */
function drawnOut(hexes) {
  let most = 1;
  for (const h of hexes) {
    if (!h.isRigid) for (const { d, ratio } of h.sides) if (d > 1e-3) most = Math.max(most, ratio, 1 / ratio);
    for (const { kind, by, wide } of h.ends) {
      if (kind === FUNNEL) most = Math.max(most, by, 1 / by);
      else if (kind === COLLAR) { const g = (STEEPEST * Math.abs(by)) / wide; most = Math.max(most, g / 2 + Math.sqrt(1 + (g * g) / 4)); }
    }
  }
  return most;
}

/** A geometry (tree.js) with the cuts that its surface has as this is asked: the state's own are changed under it by the next slider. */
export const shapeNow = (geo) => ({ ...geo, st: { ...geo.st, cuts: Object.fromEntries(Object.entries(geo.st.cuts).map(([id, c]) => [id, { ...c }])) } });

/**
 * The map from the pattern of the geometry `now` to that of `was` (shapeNow), the same surface in another shape. `mid`: collarsOf.
 *   hexes                       hexOf, for each pair of pants
 *   drawn                       drawnOut
 *   tiles(first, isNear)        the tiles of now that isNear lets in, { y, par, A, B }: how the tile stands, by the frame at its middle, and how its like stands in the shape that was. `first`: one of them all, from which the
 *                               walk goes to the one that holds the origin and out from there. isNear(y, A)
 */
export function slideMap(now, was, mid = null) {
  const collars = collarsOf(now, was, mid), hexes = now.hc.map((_, y) => hexOf(now, was, y, collars[y])), steps = now.nb.map(() => [null, null]);
  /** The steps from a tile to those beside it, in the one shape and in the other. */
  const stepsFrom = (y, par) => (steps[y][par] ??= now.nb[y][par].map((r) => ({ y: r.y, par: r.par, a: r.Mc, b: stepOf(was, y, par, r.via).Mc })));
  /** Whether a tile holds the origin, what lies beyond its cusps and its funnels with it. (A flat one holds nothing beside that.) */
  function isHome({ y, A }) {
    const { isFlat, lines, ends } = hexes[y], p = apply(inv(A), ORIGIN), goesOn = (k) => ends.some((e) => e.side === k && e.kind >= CUSP);
    return lines.every((l, k) => mdot(p, l) >= 0 || goesOn(k)) && (!isFlat || lines.some((_, k) => goesOn(k)));
  }
  const seen = new TileSet(512), isNew = ({ y, par, A }) => seen.addXYZ(y, par, A[2], A[5], A[8], TileSet.slack(A[8])), next = (t, r, A) => ({ y: r.y, par: r.par, A, B: mul(t.B, r.b) });
  /** From a tile to the one that holds the origin: each time by the one of all that were met whose middle is the nearest. (Where a flat hexagon lies between two others the way goes over it, though the next is no nearer.) */
  function homeFrom(first) {
    const met = [first];
    seen.clear(knownWithin(now)); isNew(first);
    for (let k = 0; k < 800 && met.length; k++) {
      let i = 0; for (let j = 1; j < met.length; j++) if (met[j].A[8] < met[i].A[8]) i = j;
      const t = met[i]; if (isHome(t)) return t;
      met[i] = met.at(-1); met.pop();
      for (const r of stepsFrom(t.y, t.par)) { const to = next(t, r, mul(t.A, r.a)); if (isNew(to)) met.push(to); }
    }
    return first;
  }
  function tiles(first, isNear) {
    const out = [homeFrom(first)];
    seen.clear(knownWithin(now)); isNew(out[0]);
    for (let q = 0; q < out.length && out.length < 4000; q++) for (const r of stepsFrom(out[q].y, out[q].par)) {
      const A = mul(out[q].A, r.a);
      if (isNear(r.y, A) && isNew({ y: r.y, par: r.par, A })) out.push(next(out[q], r, A));
    }
    return out;
  }
  return { hexes, drawn: drawnOut(hexes), tiles, stepsFrom };
}

/** The same of a tube, which has no tiles: the whole plane is one, told along its waist, and beside that nothing changes. `now`, `was`: how long the waist is. */
export function tubeMap(now, was) {
  const by = was / now, tube = { m: 0, from: [], lines: [], sines: [], sides: [], corners: [], isFlat: true, isStill: by === 1, isRigid: true, ends: [{ kind: FUNNEL, side: -1, K: I3, Ki: I3, by, wide: 0 }] };
  tube.onto = (_, p, out) => applyInto(out, I3, offAxis(by * Math.asinh(p[0] / Math.hypot(1, p[1])), Math.asinh(p[1])));
  return { hexes: [tube], drawn: Math.max(by, 1 / by), tiles: ({ A, B }) => [{ y: 0, par: 0, A, B }] };
}

// ---- where a tile lies, for the card

/** What is laid over a tile goes so far over its sides, and one of its triangles is so long at the most: a side is bent in the picture of the disc, and the triangles are not. */
const OVER = 0.04, LONG = 0.36;
/** … and so far out in a funnel or into a cusp, in these steps: to where the picture of the disc has its last texel. By the rim a funnel's triangles are narrow, for the picture goes on there behind the straight line between two of their corners. */
const OUT = [0, 0.35, 0.7, 1.05, 1.4, 1.9, 2.6, 3.6, 7], NARROW = 0.08;
/** The place x along a side of the polygon, and h over it, on the polygon's side. */
const besideSide = (corners, line, x, h) => { const v = corners, F = frameAt(v, mcross(line, v)); return apply(F, offAxis(x, h)); };
/** Into the cusp at the end `side` of a hexagon: (p, far), the place so far on from p towards its tip, along the lines that end there, as those of the seams on either side do. */
function intoCusp({ m, lines }, side) {
  const X = mcross(lines[(side + m - 1) % m], lines[(side + 1) % m]), tip = X[2] < 0 ? neg(X) : X;
  return (p, far) => { const k = Math.sinh(far) / -mdot(p, tip), e = Math.exp(-far); return [e * p[0] + k * tip[0], e * p[1] + k * tip[1], e * p[2] + k * tip[2]]; };
}
/** What lies beyond each end of a hexagon in a cusp or a funnel: { corners, the farthest of them as good as on the rim; sides: the lines about it, with it on their positive side }, in the frame of the hexagon's middle. */
export function outerParts(h) {
  const DEEP = 12, { m, lines } = h;
  return h.ends.filter((e) => e.kind >= CUSP && e.side >= 0).map(({ kind, side }) => {
    const { d } = h.sides[side], at = (x, far) => besideSide(h.from[side], lines[side], x, -far);
    const deep = kind === FUNNEL ? [at(0, DEEP), at(d / 2, DEEP), at(d, DEEP)] : [intoCusp(h, side)(at(d / 2, 0), DEEP)];
    return { corners: [at(0, 0), at(d, 0), ...deep], sides: [neg(lines[side]), lines[(side + m - 1) % m], lines[(side + 1) % m]] };
  });
}
/**
 * Triangles that hold all of a hexagon (hexOf), and what lies beyond its ends in a cusp or a funnel, with some room round it: three numbers to a corner, in the frame of its middle. Which places are the tile's own is told by its
 * sides' lines: here none is to be missed. (A tube's one tile is the whole plane, and has none.)
 */
export function coverOf(h) {
  const { from, lines, sides, ends, isFlat } = h, out = [], put = (...corners) => { for (const c of corners) out.push(c[0], c[1], c[2]); }, parts = (d, long = LONG) => Math.max(1, Math.ceil(d / long));
  if (!isFlat) {
    const rim = lines.flatMap((line, k) => { const { d } = sides[k], n = parts(d); return Array.from({ length: n + 1 }, (_, j) => besideSide(from[k], line, (d * j) / n, -OVER)); });
    rim.forEach((c, j) => put(ORIGIN, c, rim[(j + 1) % rim.length]));
  }
  for (const { kind, side } of ends) {
    if (kind < CUSP || side < 0) continue;
    const { d } = sides[side], line = lines[side], n = kind === CUSP ? 1 : parts(d, NARROW), into = kind === CUSP && intoCusp(h, side);
    const row = (far) => Array.from({ length: n + 1 }, (_, j) => (into ? into(besideSide(from[side], line, j ? d + 0.2 : -0.2, 0.05), far) : besideSide(from[side], line, -OVER + ((d + 2 * OVER) * j) / n, OVER - far)));
    OUT.map(row).reduce((was, now) => { for (let j = 0; j < n; j++) put(was[j], now[j], now[j + 1], was[j], now[j + 1], was[j + 1]); return now; });
  }
  return Float32Array.from(out);
}
