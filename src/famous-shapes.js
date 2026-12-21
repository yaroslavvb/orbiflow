// famous-shapes.js — the shapes at which a surface is made of whole triangles of a mirror group, and the Quotient there.
//
// His pick of Sun 20 Dec 2026, the fifth of six steps (subtiling.js): "Famous shapes become places a surface can go
// to. This is the large one: each shape's lengths and twists have to be found."
//
// A surface with handles has no bigger group at a shape taken at random: its Quotient is the fan. At a few shapes it
// has the most symmetry a surface of its kind can have, and is then made of whole triangles of a mirror group ∗pqr:
// Bolza's surface, of 96 triangles of ∗238; Klein's, of 336 of ∗237. Such a shape is a place in the surface's own
// sliders: a pattern of pairs of pants, and a Length and a Twist for every cut. FAMOUS_SHAPES lists the ones that have
// been found, each with where its triangles lie: the frame F of one triangle (its first corner at F's origin, a side
// along F's first axis) in the own coordinates of the hexagon of one pair of pants.
//
// How a shape was found is in tools/famous-shape.mjs: the surface's own motions must each carry the triangles onto
// triangles, and how far a placement is from that is a number (`miss`); the tool searches the placements for one where
// it is nothing. The layer asks the same number again before it draws, so a list that no longer fits the page's
// geometry draws the fan, and a unit test says so.
//
//   famousAt(model)                 -> the shape of FAMOUS_SHAPES the model stands at, or null
//   famousOf(model, hue, palette)   -> the layer there: { out (by tile, front and back apart: .byTile, .byPar), fills,
//                                      name: 'Quotient', info }, or null where the model stands at none
//   famousInfo(model)               -> { name, label, quotient, tilesPerDomain, exact, shape } there, or null

import { decode } from './model.js';
import { geometry, cloneState, tilesWithin } from './tree.js';
import { I3, apply, mul, inv, mdot, mcross, unitLn, reflect, dist, det } from './hyp.js';
import { clipConvex, normalsOf, wholeOf, partsOf, areaOf, fillStrand, hypLineStrand, shapeKey } from './hyp-pieces.js';
import { PANTS_INK, CUT_RIB, CUT_WMAX } from './pants-look.js';

/**
 * The shapes found. `address`: the place, as the page's address has it (the pairs of pants `p`, and for every cut its
 * Length and its Twist in turns). `group`: the orders of the triangle's corners, the first at F's origin and the
 * second on F's first axis. `root`: the pair of pants in whose hexagon's coordinates F is.
 */
export const FAMOUS_SHAPES = Object.freeze([
  Object.freeze({
    // (the waists of the two handles are systoles, 2 acosh(1 + sqrt 2), the neck between them 2 acosh(3 + 2 sqrt 2);
    // no twist: the page's own pairs of pants of oo, reached by its three Length sliders alone)
    id: 'bolza', name: 'Bolza’s surface', sign: '∗238', group: [3, 2, 8], root: 0,
    address: 'k=oo&p=aAc.cbB&c=3.057141838962_0_1_o0/3.057141838962_0_2_o1/4.896904895356_0_0',
    F: [0.866025403784, -0.5, 0, 0.533402096794, 0.923879532511, 0.371579315164, 0.185789657582, 0.321797126453, 1.066804193588],
  }),
  Object.freeze({
    // (four pairs of pants, any two sharing one cut, all six cuts a systole long and twisted by three eighths)
    id: 'klein', name: 'Klein’s surface', sign: '∗237', group: [3, 2, 7], root: 3,
    address: 'k=ooo&p=adC.beA.cfB.def&c=3.93594624883_0.375_1_o0/3.93594624883_0.375_2_o1/3.93594624883_0.375_3_o2/3.93594624883_0.375_0/3.93594624883_0.375_0/3.93594624883_0.375_0',
    F: [0, -1, 0, 1.76029324671, 0, 1.4486657014, 1.4486657014, 0, 1.76029324671],
  }),
]);

/** How near a cut's Length (as a share of it) and its Twist (in turns) must be to a shape's for the model to stand there. */
export const SHAPE_NEAR = 5e-5;
/** How far a corner's image may land from a corner (hyperbolic length) for the triangles to be drawn. */
export const SHAPE_FITS = 2e-3;

// ---- a mirror group's triangle, and folding a point into it

/** The triangle with angles pi/p at the origin, pi/q on the first axis and pi/r: its corners, its sides' outward normals, its mirrors. */
export function triangleOf(p, q, r) {
  const a = Math.PI / p, b = Math.PI / q, c = Math.PI / r;
  const AB = Math.acosh((Math.cos(c) + Math.cos(a) * Math.cos(b)) / (Math.sin(a) * Math.sin(b)));
  const AC = Math.acosh((Math.cos(b) + Math.cos(a) * Math.cos(c)) / (Math.sin(a) * Math.sin(c)));
  const A = [0, 0, 1], B = [Math.sinh(AB), 0, Math.cosh(AB)], C = [Math.sinh(AC) * Math.cos(a), Math.sinh(AC) * Math.sin(a), Math.cosh(AC)];
  let nBC = unitLn(mcross(B, C));
  if (mdot(A, nBC) > 0) nBC = [-nBC[0], -nBC[1], -nBC[2]];
  const normals = [[0, -1, 0], [-Math.sin(a), Math.cos(a), 0], nBC];
  return { A, B, C, normals, mirrors: normals.map(reflect), area: Math.PI - a - b - c };
}
/** A point folded into the triangle by its mirrors: the point it lands on, or null where it does not land. */
export function fold(tri, x, max = 4000) {
  let p = x;
  for (let it = 0; it < max; it++) {
    let worst = 1e-11, k = -1;
    for (let i = 0; i < 3; i++) { const s = mdot(p, tri.normals[i]); if (s > worst) { worst = s; k = i; } }
    if (k < 0) return p;
    p = apply(tri.mirrors[k], p);
  }
  return null;
}
/**
 * How far the placement F is from fitting the motions: each must carry the triangles onto triangles, so the images
 * of the first two corners, folded back, must land on those corners. The largest miss (hyperbolic length).
 */
export function miss(tri, F, motions) {
  const Fi = inv(F);
  let worst = 0;
  for (const g of motions) {
    const G = mul(Fi, mul(g, F));
    for (const X of [tri.A, tri.B]) {
      const got = fold(tri, apply(G, X));
      if (!got) return Infinity;
      const d = dist(got, X);
      if (d > worst) worst = d;
    }
  }
  return worst;
}

// ---- where a model stands

const refs = new Map();
/** A shape's own state, read from its address once. */
function refOf(sh) {
  if (!refs.has(sh.id)) { let m = null; try { m = decode(sh.address); } catch { m = null; } refs.set(sh.id, m && m.st ? m.st : null); }
  return refs.get(sh.id);
}
const turnsApart = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };
function standsAt(st, sh) {
  const ref = refOf(sh);
  if (!ref || st.elementary || st.mirrorDouble || ref.pants.length !== st.pants.length) return false;
  if ((st.H || 0) !== (ref.H || 0) || st.orders.length !== ref.orders.length || (st.B || 0) !== (ref.B || 0) || (st.F || 0) !== (ref.F || 0) || (st.X || 0) !== (ref.X || 0)) return false;
  for (let y = 0; y < ref.pants.length; y++) for (let i = 0; i < 3; i++) { const a = st.pants[y][i], b = ref.pants[y][i]; if (!a || !b || a.c !== b.c || a.s !== b.s || a.f !== b.f) return false; }
  for (const id of Object.keys(ref.cuts)) {
    const a = st.cuts[id], b = ref.cuts[id];
    if (!a || !(Math.abs(a.len - b.len) <= SHAPE_NEAR * (1 + b.len)) || !(turnsApart(a.tw || 0, b.tw || 0) <= SHAPE_NEAR)) return false;
  }
  return Object.keys(st.cuts).length === Object.keys(ref.cuts).length;
}
/**
 * The surface laid out about the hexagon the shape's frame is given in: one tile of each pair of pants, front
 * (0 .. P-1) and back (P .. 2P-1), the nearest the middle; and the surface's own motions near it. null where a tile
 * is not found, or where the shape's triangles do not fit the motions (the list no longer fits the page's geometry).
 */
function laidOut(model, sh) {
  const st = cloneState(model.st);
  st.root = sh.root; st.view = I3.slice();
  const geo = geometry(st), P = st.pants.length, tri = triangleOf(...sh.group);
  const tiles = tilesWithin(geo, Math.cosh(6.5)), rep = Array.from({ length: 2 * P }, () => null), motions = [];
  for (const t of tiles) {
    if (!t || t.y < 0 || t.y >= P) continue;
    const k = t.par ? t.y + P : t.y;
    if (!rep[k] || t.M[8] < rep[k].M[8]) rep[k] = t;
    if (t.y === sh.root && !t.par && t.M[8] > 1 + 1e-9 && det(t.M) > 0 && t.M[8] < Math.cosh(5.3)) motions.push(t.M);
  }
  if (rep.some((t) => !t) || !motions.length) return null;
  const fit = miss(tri, sh.F, motions);
  return fit <= SHAPE_FITS ? { st, geo, P, tri, rep, fit } : null;
}
/**
 * The shape of FAMOUS_SHAPES a model stands at: the same pairs of pants, every Length and Twist the shape's, and
 * the shape's triangles fitting the surface's own motions. null where it stands at none.
 */
export function famousAt(model) {
  const memo = memoOf(model);
  return memo && memo.at ? memo.at.shape : null;
}
/** What is known of a model's shape, kept with the model while the shape stands: { at: { shape, lay } or null, made }. */
function memoOf(model) {
  if (!model || model.kind !== 'H' || !model.st || !model.geo || !model.st.pants || !model.st.pants.length) return null;
  const key = shapeKey(model.st);
  if (!model._famous || model._famous.key !== key) {
    let at = null;
    for (const sh of FAMOUS_SHAPES) {
      if (!sh.F || !standsAt(model.st, sh)) continue;
      let lay = null;
      try { lay = laidOut(model, sh); } catch { lay = null; }
      if (lay) at = { shape: sh, lay };
      break;
    }
    model._famous = { key, at, made: undefined };
  }
  return model._famous;
}

// ---- the layer at a shape

const segsOf = (a, b) => Math.max(2, Math.min(16, Math.ceil(dist(a, b) / 0.4)));
const midOf = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** A line between two triangles: half its width on the surface, and its width on the screen at most (px). As subtiling.js. */
const EDGE_RIB = 0.008, EDGE_WMAX = 1.6;

/**
 * The triangles of the group that lie within `reach` of the middle of the root hexagon's coordinates, the first of
 * them at the frame F: [{ tri: [three points], odd }], odd for an image by an odd count of mirrors.
 *
 * Each is the first triangle carried by a word in the three mirrors of the triangle in its own frame: the word's
 * matrix is kept, and the next triangle across a side is that matrix times the side's mirror. (Mirroring a triangle
 * in a line through two of its own corners, as they came out of the last mirroring, loses a digit at every step: at
 * 4.8 from the middle the corners were 2e-6 off the plane, the same triangle came back as a new one, and the walk
 * never ended. First try, Sun 20 Dec 2026.)
 */
function trianglesWithin(tri, F, reach) {
  const zmax = Math.cosh(reach), corners = [tri.A, tri.B, tri.C], sum = [tri.A[0] + tri.B[0] + tri.C[0], tri.A[1] + tri.B[1] + tri.C[1], tri.A[2] + tri.B[2] + tri.C[2]];
  // (a triangle by its middle, in the frame of the first: two that differ are a triangle's width apart)
  const key = (G) => { const c = apply(G, sum), k = 1 / Math.sqrt(Math.max(1e-300, c[2] * c[2] - c[0] * c[0] - c[1] * c[1])); return Math.round(c[0] * k * 1e4) + ':' + Math.round(c[1] * k * 1e4); };
  // (the side k of the triangle runs from corner k to the next: AB is the mirror 0, BC the mirror 2, CA the mirror 1)
  const mirrorOfSide = [tri.mirrors[0], tri.mirrors[2], tri.mirrors[1]];
  const seen = new Set([key(I3)]), out = [], todo = [{ G: I3, odd: 0 }];
  while (todo.length && out.length < 80000) {
    const t = todo.pop(), W = mul(F, t.G);
    out.push({ tri: corners.map((v) => apply(W, v)), odd: t.odd });
    for (let k = 0; k < 3; k++) {
      const G = mul(t.G, mirrorOfSide[k]), W2 = mul(F, G);
      if (Math.min(apply(W2, tri.A)[2], apply(W2, tri.B)[2], apply(W2, tri.C)[2]) > zmax) continue;
      const id = key(G);
      if (seen.has(id)) continue;
      seen.add(id);
      todo.push({ G, odd: 1 - t.odd });
    }
  }
  return out;
}

function buildAt(sh, lay, hue, palette) {
  const { st, geo, P, tri, rep, fit } = lay;
  let reach = 0;
  for (const t of rep) { const H = geo.hex[t.y], far = Math.max(...wholeOf(H).map((v) => Math.acosh(Math.max(1, apply(t.M, v)[2])))); if (far > reach) reach = far; }
  const all = trianglesWithin(tri, sh.F, reach + 0.2);
  const out = new Array(2 * P);
  let fills = 0, area = 0;
  for (let k = 0; k < 2 * P; k++) {
    const t = rep[k], y = t.y, H = geo.hex[y], Ci = geo.Ci[y] || I3, Mi = inv(t.M), [light, deep] = palette[hue[y] % palette.length];
    const whole = wholeOf(H), sides = normalsOf(whole);
    // (how far the hexagon reaches from its own middle, to pass by the triangles that cannot touch it)
    const mid = H.centre, wide = Math.max(...whole.map((v) => dist(mid, v)));
    const strands = [], lines = [], drawn = new Set();
    const onRim = (m) => sides.some((n) => Math.abs(mdot(m, n)) < 1e-7 * (1 + m[2]));
    for (const { tri: T, odd } of all) {
      let Th = T.map((v) => apply(Mi, v));
      if (Math.min(dist(mid, Th[0]), dist(mid, Th[1]), dist(mid, Th[2])) > wide + 1.2) continue;
      // (counter-clockwise in the hexagon's own coordinates: a back tile is laid turned over)
      if (det([...Th[0], ...Th[1], ...Th[2]]) < 0) Th = [Th[0], Th[2], Th[1]];
      const piece = clipConvex(Th, sides);
      if (piece.length < 3) continue;
      const a = areaOf(piece);
      if (!(a > 1e-9)) continue;
      const tone = odd ? deep : light, f = fillStrand(piece.map((v) => apply(Ci, v)), tone, tone);
      if (!f) continue;
      strands.push(f); fills++; area += a;
      for (let i = 0; i < piece.length; i++) {
        const p = piece[i], q = piece[(i + 1) % piece.length], m = midOf(p, q), s = Math.sqrt(Math.max(1e-300, m[2] * m[2] - m[0] * m[0] - m[1] * m[1]));
        if (onRim([m[0] / s, m[1] / s, m[2] / s])) continue;
        const [u, v] = p[0] + p[1] < q[0] + q[1] ? [p, q] : [q, p], id = [u[0], u[1], v[0], v[1]].map((z) => Math.round(z * 1e6)).join(':');
        if (drawn.has(id)) continue;
        drawn.add(id);
        const ln = hypLineStrand(apply(Ci, p), apply(Ci, q), { look: 'edge', rib: EDGE_RIB, wmax: EDGE_WMAX, color: deep, segs: segsOf(p, q) });
        if (ln) { ln.flipColor = deep; lines.push(ln); }
      }
    }
    const hexParts = partsOf(H);
    for (const [p, q] of hexParts.seams) {
      const ln = hypLineStrand(apply(Ci, p), apply(Ci, q), { look: 'edge', rib: EDGE_RIB, wmax: EDGE_WMAX, color: deep, segs: segsOf(p, q) });
      if (ln) { ln.flipColor = deep; lines.push(ln); }
    }
    for (const [p, q] of hexParts.cuffs) {
      const ln = hypLineStrand(apply(Ci, p), apply(Ci, q), { look: 'plain', rib: CUT_RIB, wmax: CUT_WMAX, color: PANTS_INK, segs: segsOf(p, q) });
      if (ln) { ln.flipColor = PANTS_INK; lines.push(ln); }
    }
    let far = 0;
    for (const s of strands) if (s.reach > far) far = s.reach;
    out[k] = Object.assign([...strands, ...lines], { strands: true, reach: far });
  }
  out.byTile = true; out.byPar = P;
  return { out, fills, area, fit, name: 'Quotient', group: { sign: sh.sign }, info: infoOf(sh, st) };
}
function infoOf(sh, st) {
  const n = Math.round((4 * Math.PI * ((st.H || 0) - 1)) / triangleOf(...sh.group).area);
  return { name: 'Quotient', label: `Quotient: ${n} triangles of ${sh.sign}, at ${sh.name}`, quotient: sh.sign, tilesPerDomain: n, exact: true, shape: sh.id };
}

/** The layer at the shape a model stands at, built once while the shape stands; null where it stands at none. */
export function famousOf(model, hue, palette) {
  const memo = memoOf(model);
  if (!memo || !memo.at) return null;
  if (memo.made === undefined) memo.made = buildAt(memo.at.shape, memo.at.lay, hue, palette);
  return memo.made;
}
/** What the layer is at the shape a model stands at; null where it stands at none (or the shape's triangles no longer fit). */
export function famousInfo(model) {
  const sh = famousAt(model);
  return sh ? infoOf(sh, model.st) : null;
}
