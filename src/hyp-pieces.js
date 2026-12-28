// hyp-pieces.js — convex pieces of the hyperbolic plane, and the strands the painters take of them.
//
// The layers that fill the picture tile by tile (the Pants, pants-print.js; the Quotient, subtiling.js)
// are made of the same things: a hexagon of a pair of pants as convex pieces (its polygon, and the horn beyond the
// chord of every cusp), a piece cut by a line or by another piece, a filled piece as a strand whose points the
// painters' smooth curve keeps straight, and a line. They are here, once.
//
// Points are points of the hyperboloid [x, y, z], counter-clockwise round a piece; a line is its normal n, and the
// inner side of it is where <x, n> <= 0.

import { apply, mdot, mcross, unitPt, unitLn, dist, triArea } from './hyp.js';
import { PANTS_INK, CUT_RIB, CUT_WMAX } from './pants-look.js';

/**
 * How far beyond its horocycle of length 1 a cusp's horn is filled. There the horn is a thousandth of a unit wide.
 * Deeper, a tile's own coordinates grow like e^depth, and the painters' tests of a piece (which way round it runs,
 * whether its middle sees all of it) are products of three such numbers: at 10 they no longer tell. The half plane
 * can stand 12 deep in a cusp (model.js, CUSP_DEPTH_MAX_UHP): below this depth a layer shows the ground there.
 */
export const HORN = 7;
/** Corners nearer each other than this are one corner: a side that short would need its own fine points, and shows as nothing. */
export const MERGE = 1e-4;
const TOL = 1e-10;

/** The outward normals of a convex polygon's sides (side k from point k to the next). */
export function normalsOf(verts) {
  const n = verts.length, out = new Array(n);
  for (let k = 0; k < n; k++) {
    let ln = unitLn(mcross(verts[k], verts[(k + 1) % n])), far = 0;
    // (outward: every other corner lies on its inner side; the one farthest from the line says which side that is)
    for (let j = 0; j < n; j++) { if (j === k || j === (k + 1) % n) continue; const d = mdot(verts[j], ln) / (1 + verts[j][2]); if (Math.abs(d) > Math.abs(far)) far = d; }
    if (far > 0) ln = [-ln[0], -ln[1], -ln[2]];
    out[k] = ln;
  }
  return out;
}
const within = (x, n) => mdot(x, n) <= TOL * (1 + Math.abs(x[2]));
/** Where the side from a (inside) to b (outside), or the other way, crosses the line n. */
export function crossing(a, b, da, db) { return unitPt([a[0] * db - b[0] * da, a[1] * db - b[1] * da, a[2] * db - b[2] * da]); }

/** What of the convex polygon `poly` lies on the inner side of every line of `normals`: a convex polygon, or []. */
export function clipConvex(poly, normals) {
  let cur = poly;
  for (const n of normals) {
    if (cur.length < 3) return [];
    const out = [];
    for (let i = 0; i < cur.length; i++) {
      const a = cur[i], b = cur[(i + 1) % cur.length], da = mdot(a, n), db = mdot(b, n), ina = within(a, n), inb = within(b, n);
      if (ina) out.push(a);
      if (ina !== inb && da * db < 0) out.push(crossing(a, b, da, db));
    }
    cur = out;
  }
  const kept = [];
  for (const p of cur) if (!kept.length || dist(kept[kept.length - 1], p) > MERGE) kept.push(p);
  while (kept.length > 1 && dist(kept[0], kept[kept.length - 1]) <= MERGE) kept.pop();
  return kept.length >= 3 ? kept : [];
}
/** What of the stretch from a to b lies on the inner side of every line: [a, b], or null. */
export function clipSegment(a, b, normals) {
  for (const n of normals) {
    const da = mdot(a, n), db = mdot(b, n), ina = within(a, n), inb = within(b, n);
    if (!ina && !inb) return null;
    if (ina === inb) continue;
    if (!(da * db < 0)) { if (ina) b = a; else a = b; continue; }
    const x = crossing(a, b, da, db);
    if (ina) b = x; else a = x;
  }
  return dist(a, b) > 1e-6 ? [a, b] : null;
}
/** The way to the middle of a and b (unitPt of it is the point half-way between them). */
export const midOf = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Is the stretch from p to q new to `drawn`, the set of those met? It is noted there: by its two ends to a `grid`-th of a unit, either way round. */
export function newStretch(drawn, p, q, grid = 1e6) {
  const [u, v] = p[0] + p[1] < q[0] + q[1] ? [p, q] : [q, p], key = [u[0], u[1], v[0], v[1]].map((z) => Math.round(z * grid)).join(':');
  if (drawn.has(key)) return false;
  drawn.add(key);
  return true;
}
/**
 * The lines between the pieces of a polygon, each once: draw(p, q) for every side of the piece `poly` that lies on no side
 * of the polygon (`sides`, their normals) and is not in `drawn` yet, the set of those met.
 */
export function innerSides(poly, sides, drawn, draw) {
  const onRim = (m) => sides.some((n) => Math.abs(mdot(m, n)) < 1e-7 * (1 + m[2]));
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], m = midOf(p, q), s = Math.sqrt(Math.max(1e-300, m[2] * m[2] - m[0] * m[0] - m[1] * m[1]));
    if (onRim([m[0] / s, m[1] / s, m[2] / s])) continue;
    if (newStretch(drawn, p, q)) draw(p, q);
  }
}
/** The area of a convex polygon. */
export function areaOf(poly) {
  let s = 0;
  for (let i = 1; i + 1 < poly.length; i++) s += triArea(poly[0], poly[i], poly[i + 1]);
  return Math.abs(s);
}

/** A cusp's point HORN beyond its horocycle of length 1, on the seam through p (a point of that horocycle). */
const deepOf = (e) => { const k = Math.exp(-HORN), sh = Math.sinh(HORN); return (p) => [k * p[0] + sh * e.X[0], k * p[1] + sh * e.X[1], k * p[2] + sh * e.X[2]]; };

/**
 * A hexagon as convex pieces, in its standard position: its polygon (cut off at a cusp's chord, pants.js), and for
 * every cusp the horn beyond that chord, between the two seams that run to the cusp, HORN deep. (A pair of pants
 * squeezed onto a segment has no area: no piece.) Its cuffs, each the stretch [from, to]; and its seams, each with the
 * stretch of it that runs on into a cusp's horn.
 */
export function partsOf(H) {
  const regions = [], cuffs = [], seams = [], n = H.verts.length;
  if (!H.flat && n >= 3) regions.push(H.verts);
  for (let i = 0; i < 3; i++) {
    const e = H.end[i];
    if (e.kind !== 'cusp' || H.flat) continue;
    const deep = deepOf(e);
    regions.push([e.ta, deep(e.a), deep(e.b), e.tb]);
    seams.push([e.ta, deep(e.a)], [e.tb, deep(e.b)]);
  }
  for (const s of H.sides) {
    if (s.cuff !== undefined) cuffs.push([H.verts[s.from], H.verts[(s.from + 1) % n]]);
    else if (s.seam !== undefined) seams.push([H.verts[s.from], H.verts[(s.from + 1) % n]]);
  }
  return { regions, cuffs, seams };
}

/**
 * A hexagon whole, as ONE convex piece: its polygon with every cusp's chord pushed out to the end of the horn (the
 * two ends of a chord lie on the seams that run into the cusp, so the piece stays convex). [] for a pair of pants
 * squeezed onto a segment.
 */
export function wholeOf(H) {
  const n = H.verts.length;
  if (H.flat || n < 3) return [];
  const out = [];
  for (let k = 0; k < n; k++) {
    const side = H.sides.find((s) => s.from === k);
    if (side && side.chord !== undefined) { const e = H.end[side.chord], deep = deepOf(e); out.push(deep(e.a), deep(e.b)); k++; continue; }
    out.push(H.verts[k]);
  }
  return out;
}

/**
 * The cusps that a hexagon runs into, in the coordinates that Ci takes its standard position to: X, the ideal point of each with its horocycle of length 1, and `along`, by which a place p
 * is told along the horocycles round it, in turns of the cusp: <p, along> / -<p, X> (turnsUp). On the one of the two seams that run up it that is 0, and on the other a half.
 */
export const cuspsOf = (H, Ci) => H.end.filter((e) => e.kind === 'cusp').map((e) => ({ X: apply(Ci, e.X), along: apply(Ci, [e.K[0], e.K[3], e.K[6]]) }));
/** Where the place p lies by such a cusp: how far along its horocycles, in turns, and how long the one through p is: 1 is the one of X, and up the cusp they are shorter and shorter. */
export const turnsUp = (p, { X, along }) => { const long = -mdot(p, X); return { at: mdot(p, along) / long, long }; };
/** The place that far up the cusp on the line that runs up it through p, where the horocycles are `long`. */
export function raisedTo(p, { X }, long) {
  const k = long / -mdot(p, X), b = (1 - k * k) / (2 * long);
  return [k * p[0] + b * X[0], k * p[1] + b * X[1], k * p[2] + b * X[2]];
}

// ---- strands

// What a strand was made of, beside the points the painters' curve needs: a line's two ends, a filled piece's sides. The
// sheet of a tile (tile-sheet.js) lays a piece by them, as finely as a copy is large, where the strand's points are as
// many for a copy of one pixel as for one of five hundred. Kept beside the strand and not on it: a strand can go to a
// worker, and a function cannot.
const MADE_OF = new WeakMap();
/** [a, b] of a line, the sides of a filled piece (curveFill's), or undefined for a strand not made here. */
export const madeOf = (strand) => MADE_OF.get(strand);

/** Sample a hyperbolic geodesic segment from `a` to `b` into `steps + 1` unit hyperboloid points. */
export function sampleHypSeg(a, b, steps = 4) {
  const ch = -mdot(a, b);
  if (!(ch > 1 + 1e-10)) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      out.push(unitPt([a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t]));
    }
    return out;
  }
  const d = Math.acosh(ch);
  const sh = Math.sinh(d);
  if (!(sh > 1e-12) || !Number.isFinite(sh)) {
    return [a.slice(), b.slice()];
  }
  const out = new Array(steps + 1);
  out[0] = [a[0], a[1], a[2]];
  out[steps] = [b[0], b[1], b[2]];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const w0 = Math.sinh((1 - t) * d) / sh;
    const w1 = Math.sinh(t * d) / sh;
    out[i] = [w0 * a[0] + w1 * b[0], w0 * a[1] + w1 * b[1], w0 * a[2] + w1 * b[2]];
  }
  return out;
}

/** A line between two pieces: half its width on the surface, and its width on the screen at most (px). */
export const EDGE_RIB = 0.008, EDGE_WMAX = 1.6;
/** In how many steps the painters are given a line from a to b. */
export const segsOf = (a, b) => Math.max(2, Math.min(16, Math.ceil(dist(a, b) / 0.4)));
/** Build an open hyperbolic geodesic line strand from `a` to `b`. */
export function hypLineStrand(a, b, { look = 'edge', rib = EDGE_RIB, wmax = EDGE_WMAX, color = null, segs = 4 } = {}) {
  const d = dist(a, b);
  if (!(d > 1e-5)) return null;
  const pts = sampleHypSeg(a, b, segs);
  let maxZ = 1;
  for (let i = 0; i < pts.length; i++) if (pts[i][2] > maxZ) maxZ = pts[i][2];
  const obj = {
    open: true,
    look,
    rib,
    wmax,
    reach: Math.acosh(Math.max(1, maxZ)),
    h: d / segs,
  };
  if (color) obj.color = color;
  MADE_OF.set(pts, [a, b]);
  return Object.assign(pts, obj);
}

/** A stretch of a line in the cuts' ink, the same in a mirror image; and a cut's, as a bold line. */
export function inkStrand(a, b, look, rib, wmax) {
  const s = hypLineStrand(a, b, { look, rib, wmax, color: PANTS_INK, segs: segsOf(a, b) });
  if (s) s.flipColor = PANTS_INK;
  return s;
}
export const cutStrand = (a, b) => inkStrand(a, b, 'plain', CUT_RIB, CUT_WMAX);
/** A list of strands as a print's entry: with how far the farthest of them reaches, and the cusps that its tile runs into (cuspsOf). */
export function entryOf(strands, cusps = []) {
  let reach = 0;
  for (const s of strands) if (s.reach > reach) reach = s.reach;
  return Object.assign(strands, { strands: true, reach, cusps });
}

/** The steps in which the sides of a filled piece are laid, by how long each is (len(i), i below n): their lengths, how many steps, and how long one is. */
export function sideSteps(n, len) {
  const lens = new Array(n), segs = new Array(n), step = new Array(n);
  for (let i = 0; i < n; i++) { const d = len(i); lens[i] = d; segs[i] = Math.max(2, Math.min(24, Math.ceil(d / 0.45))); step[i] = d / segs[i]; }
  return { lens, segs, step };
}
const LOG4 = Math.log(4);
/** Side i of such a piece: its points at(t) after its first corner, closing in on both corners (curveFill says why). */
export function laySide(pts, at, { lens, segs, step }, i) {
  const n = lens.length, d = lens[i], s = step[i];
  // (how many quarterings bring this side's step down to the corner's: three at least, ten at most)
  const fine = (other) => Math.max(3, Math.min(10, Math.ceil(Math.log((64 * s) / Math.min(s, other)) / LOG4 - 1e-9)));
  const k0 = fine(step[(i + n - 1) % n]), k1 = fine(step[(i + 1) % n]);
  for (let k = k0; k >= 1; k--) pts.push(at(s / 4 ** k / d));
  for (let j = 1; j < segs[i]; j++) pts.push(at(j / segs[i]));
  for (let k = 1; k <= k1; k++) pts.push(at(1 - s / 4 ** k / d));
}

/**
 * A filled piece, its sides any curves: sides[i] = { len, at(t) }, with at(0) the corner it starts at and at(1) the
 * corner the next side starts at (`from`, where given, is that first corner as it stands; `straight`: the side is a
 * line of the plane).
 *
 * The painters lay a smooth curve through a strand's points (smooth.js: Catmull-Rom, every step taken as equally
 * long), so a side's points are not laid evenly: towards each corner they close in by a quarter at a time, down to a
 * 64th of the step of the shorter of the two sides that meet there. Then a corner stays a corner (the curve cuts it
 * by less than a thousandth of a step), and no stretch is more than four times its neighbour: the curve never runs
 * past a point and back. Where it did (one more point 0.02 from each corner, between steps of 0.4: first try, Sat 19
 * Dec 2026) the mesh maker no longer saw the whole piece from its middle, cut it by its corners instead, and took
 * the cut of another piece with as many points: sides came out as straight chords.
 *
 * flipColor: its colour in a copy that is a mirror image (the same one, where nothing is said).
 */
export function curveFill(sides, color, flipColor = color) {
  const n = sides.length;
  if (n < 2) return null;
  const steps = sideSteps(n, (i) => sides[i].len), pts = [];
  let maxZ = 1, top = 0;
  for (let i = 0; i < n; i++) {
    const { len: d, at } = sides[i];
    pts.push(sides[i].from || at(0));
    if (!(d > 0) || !Number.isFinite(d) || sides[i].point) continue;
    laySide(pts, at, steps, i);
    if (steps.step[i] > top) top = steps.step[i];
  }
  if (pts.length < 3) return null;
  for (const p of pts) if (p[2] > maxZ) maxZ = p[2];
  MADE_OF.set(pts, sides);
  return Object.assign(pts, { open: false, look: 'fill', color, flipColor, reach: Math.acosh(Math.max(1, maxZ)), h: top });
}

/** The sides of a convex piece whose corners are `verts`, all of them lines of the plane. */
export const straightSides = (verts) => verts.map((p, i) => {
  const q = verts[(i + 1) % verts.length], d = dist(p, q), sh = Math.sinh(d);
  return {
    len: d, from: p, straight: true, point: !(sh > 0) || !Number.isFinite(sh),
    at: (u) => { const w0 = Math.sinh((1 - u) * d) / sh, w1 = Math.sinh(u * d) / sh; return [w0 * p[0] + w1 * q[0], w0 * p[1] + w1 * q[1], w0 * p[2] + w1 * q[2]]; },
  };
});
/** A filled convex piece with straight sides: its corners, counter-clockwise. */
export function fillStrand(verts, color, flipColor = color) {
  if (verts.length < 3 || !(areaOf(verts) > 1e-7)) return null;
  return curveFill(straightSides(verts), color, flipColor);
}

/** A state's pairs of pants as a word: what every end of each is, a feature, a corner or a side of a cut. */
export const pantsWord = (st) => (st.pants || []).map((p) => p.map((e) => (e.f !== undefined ? 'f' + e.f : e.k !== undefined ? 'k' + e.k : 'c' + e.c + (e.twin ? 't' : e.s === undefined ? '' : e.s ? 'p' : 'm'))).join('-')).join('.');
/**
 * A state's shape as a word: its pairs of pants, and every cut's Length and Twist. What a layer makes of a shape is
 * kept with the model under this word: geometry(st) is made anew at every slide of the picture, which changes
 * neither, so nothing kept on it lasts a drag.
 */
export function shapeKey(st) {
  const ids = Object.keys(st.cuts || {});
  return pantsWord(st)
    + '&' + ids.map((id) => id + ':' + st.cuts[id].len + ':' + (st.cuts[id].tw || 0)).join('/') + '&' + (st.mirrorDouble || '') + (st.elementary || '');
}

/**
 * A colour for every pair of pants of a state, out of N: of the colours that no pair of pants across one of its cuts
 * has, the one given least so far. So each has a colour of its own while the palette lasts (Klein's four), and where
 * there are more, two that share a cut still differ. sides: geometry(st).sides.
 */
export function pantsColouring(st, sides, N) {
  const P = st.pants.length, near = st.pants.map(() => new Set()), col = new Array(P).fill(-1), given = new Array(N).fill(0);
  for (const c of Object.keys(sides)) { const s = sides[c]; if (s && s[0] && s[1] && s[0].y !== s[1].y) { near[s[0].y].add(s[1].y); near[s[1].y].add(s[0].y); } }
  for (let y = 0; y < P; y++) {
    const used = new Set([...near[y]].map((z) => col[z]));
    let best = -1;
    for (let k = 0; k < N; k++) if (!used.has(k) && (best < 0 || given[k] < given[best])) best = k;
    col[y] = best < 0 ? y % N : best;
    given[col[y]] += 1;
  }
  return col;
}
