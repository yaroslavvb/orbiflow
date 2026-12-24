// commas.js — rigid comma & motif placements tied to feature frames across H^2, E^2, S^2.
//   commaPolys(order, size, kind), sizesFor(model), framesOf(model, theta), retie(before, after, theta),
//   cornerSizes(model, style), polysFor(model, sizes), figuresFor(model, sizes, style), placesFor(model, sizes, style)

import { mul, inv, apply, rot, tx, ty, dist, mdot, horo, horoDist, matDiff, lineThrough, footOn, side } from './hyp.js';
import { modelOf, move } from './flat.js';
import { scene, cornerFrame, playableNearH } from './pattern.js';
import { featuresOf, isCorner } from './model.js';
import { commasEuclid } from './euclid-prints.js';
import { commasSphere } from './sphere.js';
import { figure, kaleido, lone, lift, lifted, like, isMotif, reachOf, cornerReachOf, buildCommaPoly } from './motifs.js';
import { inCollar } from './tree.js';
import { cutFeat } from './scene-by-feature.js';
import { isPort } from './marks.js';

export { commasEuclid, commasSphere };

// The painter reads the same cell at each new pose. Only the signature, its two
// dimensions and the kind of figure affect its outlines, frames or choice of rim.
// Keep one drawing per live state. Callers that edit sizes or polygons still get
// their own arrays from commasEuclid.
const fixedCells = new WeakMap();
export function fixedEuclidFigures(st, style = 'commas') {
  const hit = fixedCells.get(st);
  if (hit && hit.key === st.key && hit.len === st.len && hit.tw === st.tw && hit.style === style) return hit.figures;
  const figures = commasEuclid(st, style);
  fixedCells.set(st, { key: st.key, len: st.len, tw: st.tw, style, figures });
  return figures;
}

/**
 * One end of a handle is printed as a single comma beside its waist, this large and with its middle this far from the
 * waist: as large as leaves it on its own side of the waist and clear of the other commas at the shapes the page opens
 * with (the nearest other comma's middle is then 1.35 away or more; a comma reaches 0.83 of its size from its middle).
 */
const PORT_SIZE = 0.7, PORT_OFF = 0.62;
/**
 * A cusp is printed as one comma a turn: a pinwheel of infinitely many about a point infinitely far. The commas
 * stand a little INSIDE its horocycle of length 1 (CUSP_OFF is how far outside), where no other feature's print can
 * come (on 23∞ the cone point of order 2 lies on that horocycle); the turns are 0.74 apart there, so the comma is small.
 */
const CUSP_SIZE = 0.33, CUSP_OFF = -0.3;
/**
 * ... and where the cusp has room (`room`: how far its horocycle of length 1 is from the nearest other feature, at
 * the shape the surface opens with), larger and farther out, up to the size of a handle's: the turns are e^off apart
 * at the distance off outside the horocycle, and the comma keeps to the cusp's own half of the room.
 */
const CUSP_SIZE_MAX = 0.7;
const cuspSize = (room) => Math.max(CUSP_SIZE, Math.min(CUSP_SIZE_MAX, CUSP_SIZE + 0.16 * room));
/** How far outside the horocycle of length 1 a cusp's comma of that size stands (inside it, when negative). */
export const cuspOff = (size) => CUSP_OFF + ((size - CUSP_SIZE) / (CUSP_SIZE_MAX - CUSP_SIZE)) * 0.8;
const up = (h) => [1, 0, 0, 0, Math.cosh(h), Math.sinh(h), 0, Math.sinh(h), Math.cosh(h)];

/** The commas of one cone point: p of them, a head and a tail that curls on round the point. */
export function commaPolys(order, size, kind) {
  const p = order, rh = 0.6 * size, a = Math.min(0.38 * rh, (1.9 * rh) / p), sweep = Math.min(2.0, (0.94 * 2 * Math.PI) / p), out = [];
  const N = p > 18 ? 7 : p > 9 ? 11 : 16;
  const at = (r, phi) => (kind === 'H' ? [Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)] : [r * Math.cos(phi), r * Math.sin(phi), 1]);
  for (let k = 0; k < p; k++) out.push(buildCommaPoly(N, 10, rh, a, sweep, 1, at, (2 * Math.PI * k) / p));
  return out;
}

/** How large a corner's print is, where it has the room (cornerFit, below: where it has not, as large as fits). */
export const CORNER_SIZE = 0.62;
/**
 * The print of a corner of order p, where 2 p mirror lines' rays meet: one small comma in every wedge between two
 * of them, each the mirror image of its neighbours, so that the print has the corner's own symmetry and no more.
 * In a frame whose x axis runs along one of the mirrors.
 *
 * A corner AT INFINITY (order Infinity): the mirror's lines through it never meet; they cross every horocycle round
 * it, half a unit apart on the one of length 1, and between each two lies a strip that narrows towards the corner
 * for ever. What a circle round a corner is, a horocycle is here: one comma lies ALONG the horocycle in every strip,
 * each the mirror image of its neighbours. Two commas are given, in the frame of a scene's entry for such a corner
 * (on the horocycle of length 1 at the foot of one of the lines, heading along it, the corner on the right): the
 * one in the strip ahead and its mirror image in the strip behind. They stand IDEAL_OFF outside that horocycle,
 * where a strip is as wide as a wedge of a corner of order 2 is at its commas, and are as large as those.
 *   A SMALLER print of such a corner (cornerFit, below) is the same two commas made smaller, and it stands as much
 * further up the cusp as it is smaller (idealOff): there the strips are as much narrower, so it fills its strip as
 * the full one fills its own. A finite corner's smaller print draws in towards its corner; this is the same thing.
 */
export const IDEAL_OFF = 0.25;
/** Where the print of a corner at infinity stands, by its size: how far outside the corner's horocycle of length 1. */
export const idealOff = (size) => IDEAL_OFF + Math.log(Math.min(1, Math.max(1e-6, size / CORNER_SIZE)));
export function kaleidoPolys(order, size) {
  if (order === Infinity) {
    // (s along the horocycle of length 1, h outside it: the point horo(s) ty(h) O. At the height h a strip is e^h / 2 wide.)
    const off = idealOff(size), E = Math.exp(off), W = E / 2, rh = 0.6 * size, a = Math.min(0.34 * rh, 0.22 * W), s0 = (1.25 * a) / E, sweep = Math.max(0.02, 0.5 - 2 * s0), N = 10;
    const at = (s, h) => apply(horo(s), [0, Math.sinh(h), Math.cosh(h)]);
    const one = (hand) => {
      const poly = [];
      // the side away from the corner, from the head to the tip; the side towards it, back; then the round of the head
      for (let i = 0; i <= N; i++) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(hand * (s0 + sweep * u), off - 0.08 * rh * u + v)); }
      for (let i = N; i >= 0; i--) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(hand * (s0 + sweep * u), off - 0.08 * rh * u - v)); }
      for (let i = 1; i < 6; i++) { const t = Math.PI + (Math.PI * i) / 6; poly.push(at(hand * (s0 + (0.9 * a * Math.sin(t)) / E), off + a * Math.cos(t))); }
      return poly;
    };
    return [one(1), one(-1)];
  }
  const p = order, w = Math.PI / p, rh = 0.6 * size, a = Math.min(0.34 * rh, 0.22 * rh * w), phi0 = 1.25 * (a / rh), sweep = Math.max(0.05, w - 2 * phi0), N = p > 18 ? 4 : p > 9 ? 7 : 10;
  const at = (r, phi) => [Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)];
  const one = (base, hand) => buildCommaPoly(N, 6, rh, a, sweep, hand, at, base + hand * phi0);
  const out = [];
  for (let k = 0; k < p; k++) { out.push(one((2 * Math.PI * k) / p, 1)); out.push(one((2 * Math.PI * k) / p, -1)); }
  return out;
}

const isBoundary = (x) => x.kind === 'funnel' || x.kind === 'mirror' || x.kind === 'cross';
const isBoundaryOnly = (feats) => feats.length > 0 && feats.every(isBoundary);
/** An end of a handle, or half a funnel. */
const isEnd = (x) => x.kind === 'port' || x.kind === 'halfFunnel';
/** Is the print one comma beside the feature's line? An end's is; a boundary's only on a surface that has nothing else. */
const isOneComma = (x, boundaryOnly) => isEnd(x) || (boundaryOnly && isBoundary(x));
/** The things an elementary surface has a print for: its features, or its waist where it has none. */
const onElementary = (feats) => (feats.length ? feats : [{ i: 0 }]);

/** Of the way between two prints' points, how much the two prints may take up between them. */
const FIT = 0.9;
/** The smallest a print is made for want of room, as a cone point's is. */
const SIZE_MIN = 0.16;
/** How near a mirror the commas of a corner at infinity may come, in half thicknesses of a comma (as near as to their strip's own side). */
const IDEAL_CLEAR = 0.35;
/**
 * Room for the corners' prints (his note, Fri 4 Dec 2026, at ∗238 in the commas: "commas seem to be overlapping.
 * Like, I don't actually see the comma, so there's something is wrong with the choice of location or scale").
 * Until then a corner's print had ONE size, CORNER_SIZE, on every surface: its commas stand 0.37 from the corner
 * and reach 0.4 to 0.5 from it, whatever stands near. On ∗238 the corners of order 2 and 3 are 0.36 apart: each
 * one's commas lay beyond the other corner, in the tiles round it, and no comma could be told from the heap. So it
 * was on seven of the famous surfaces of the hyperbolic plane that have a mirror (∗237, ∗238, ∗239, ∗245, ∗642,
 * ∗452, ∗23∞), on many more that are not famous (∗2223, ∗334, ∗246, ∗24∞, ...), and where a cone point stands
 * close to a crown's corner (2∗23, 5∗2).
 *   A print keeps within a ball round its point, and two balls that do not meet hold two prints that do not: for
 * every two things that carry such a print, a corner among them, the two reaches may add up to FIT of the way from
 * one to the nearest copy of the other (a corner's own other copies count: its mirror image in the side across
 * the tile is one, so its commas stay on its side of that mirror). Three steps:
 *   1. A thing whose pairs all have that room keeps the size it had; one that has not is made smaller by the worst
 *      of its pairs' shortfalls, and so is the other of the pair, by as much: then every pair fits, in whatever
 *      order they are taken. A cusp's horocycle does not give way (as for a cone point, sizesFor). Nothing is made
 *      smaller than SIZE_MIN.
 *   2. Room is given back. Step 1 measures every pair at the two usual sizes, so a corner beside one that has just
 *      been made small is made smaller than it now needs (∗238: the corner of order 8, for the two that crowd each
 *      other). Each thing in turn, the tightest first, grows as far as the others' sizes now leave it room, and
 *      never past its usual size: every pair still fits after each.
 *   3. A corner at infinity has no point to keep near: its commas lie along a horocycle, and a smaller print of it
 *      stands further up the cusp (kaleidoPolys), where nothing else is. So it goes last and takes the largest size
 *      at which its commas keep clear of the finite things' balls and of every mirror but the sides of their own
 *      strips (on ∗23∞ the side across the tile runs between the corner's usual horocycle and the corner: the
 *      commas lay across it, in the next tiles, on their own mirror images).
 *   Two cone points are sized for each other already (sizesFor); a cone point is made smaller here only where a
 * corner is in its way.
 * Returns { cone: [what each cone point's size is to be multiplied by], corner: [each corner's size, by its number] }.
 */
function cornerFit(model, sc, sizes, style = 'commas') {
  const orders = (model.st && model.st.orders) || [], corners = (model.st && model.st.corners) || [];
  const cone = orders.map(() => 1), corner = corners.map(() => CORNER_SIZE);
  if (model.kind !== 'H' || !corners.length) return { cone, corner };
  const nearest = (list) => { let b = null; for (const c of list) if (!b || c.p[2] < b.p[2]) b = c; return b; };
  // (the things with a print round a point: usual, the size it has where it has the room; per, how far a print of size 1 reaches)
  const things = [];
  orders.forEach((p, f) => { if (!Number.isFinite(p)) return; const at = (sc.cones || []).filter((c) => c.f === f); if (at.length) things.push({ f, at, base: nearest(at), usual: sizes[f], per: reachOf(p), size: sizes[f] }); });
  corners.forEach((p, k) => { if (!Number.isFinite(p)) return; const at = (sc.corners || []).filter((c) => c.k === k && !c.ideal); if (at.length) things.push({ k, at, base: nearest(at), usual: CORNER_SIZE, per: cornerReachOf(p), size: CORNER_SIZE }); });
  const isCone = (a) => a.k === undefined;
  // (how far it is from each thing to the nearest copy of each other, and of itself)
  const gap = things.map((a) => things.map((b) => { let D = Infinity; for (const c of b.at) { const x = dist(c.p, a.base.p); if (x > 1e-6 && x < D) D = x; } return D; }));
  for (let i = 0; i < things.length; i++) for (let j = 0; j < i; j++) gap[i][j] = gap[j][i] = Math.min(gap[i][j], gap[j][i]);
  // (a corner beside a cusp: as far as 0.45 of the way to the cusp's horocycle of length 1)
  const cap = things.map((a) => { let z = Infinity; if (!isCone(a)) for (const c of sc.ideal || []) z = Math.min(z, (0.45 * Math.max(0, horoDist(a.base.p, c.X) + 0.05)) / a.per); return z; });
  // 1. every pair fits
  const fit = things.map((a, i) => {
    let t = Math.min(1, cap[i] / a.usual);
    things.forEach((b, j) => { if (!(isCone(a) && isCone(b)) && gap[i][j] < Infinity) t = Math.min(t, (FIT * gap[i][j]) / (a.per * a.usual + b.per * b.usual)); });
    return t;
  });
  things.forEach((a, i) => { a.size = Math.max(Math.min(a.usual, SIZE_MIN), a.usual * fit[i]); });
  // 2. room given back, the tightest first
  for (const i of things.map((_, i) => i).sort((x, y) => fit[x] - fit[y])) {
    const a = things[i];
    let s = Math.min(a.usual, cap[i]);
    things.forEach((b, j) => {
      if ((isCone(a) && isCone(b)) || !(gap[i][j] < Infinity)) return;
      s = Math.min(s, j === i ? (FIT * gap[i][j]) / (2 * a.per) : (FIT * gap[i][j] - b.per * b.size) / a.per);
    });
    if (s > a.size) a.size = s;
  }
  for (const a of things) { if (isCone(a)) cone[a.f] = a.usual > 0 ? a.size / a.usual : 1; else corner[a.k] = a.size; }
  // 3. the corners at infinity
  corners.forEach((p, k) => {
    if (p !== Infinity) return;
    const base = nearest((sc.corners || []).filter((c) => c.k === k && c.ideal));
    if (!base) return;
    const X = apply(base.T, [0, -1, 1]), far = 3.2;                       // (its ideal point, as its horocycle of length 1)
    // (how far a point is from a stretch of mirror: from its line where the foot is on the stretch, else from an end)
    const off = (q, w) => { const f = footOn(q, w.n); return dist(f, w.A) <= w.L + 1e-9 && dist(f, w.B) <= w.L + 1e-9 ? Math.abs(side(q, w.n)) : Math.min(dist(q, w.A), dist(q, w.B)); };
    const walls = [];
    for (const sg of sc.segs || []) {
      const A = sg[0], B = sg[1], L = dist(A, B);
      if (Math.min(dist(A, base.p), dist(B, base.p)) > far + L) continue;
      const n = lineThrough(A, B);
      // (a side of one of this corner's own strips: a line to the corner has <n, X> = 0, and any other mirror, which
      // stays out of the horocycle or dips a little way into it, has it near 1 or more. A stretch that runs between
      // two corners at infinity ends FAR away, and its normal is good to 1e-5 only: so the wide margin.)
      if (Math.abs(mdot(n, X)) < 1e-3) continue;
      const w = { A, B, n, L };
      w.near = off(base.p, w);
      if (w.near < far) walls.push(w);
    }
    const balls = [];
    for (const b of things) for (const c of b.at) { const r = b.per * b.size, near = dist(c.p, base.p) - r; if (near < far) balls.push({ p: c.p, r, near }); }
    const clear = (size) => {
      const need = IDEAL_CLEAR * Math.min(0.34 * 0.6 * size, 0.11 * Math.exp(idealOff(size)));
      const pts = [];
      let reach = 0;
      for (const poly of (isMotif(style) ? idealFigure(style, size).under : kaleidoPolys(Infinity, size))) for (const v of poly) { const q = apply(base.T, v); pts.push(q); reach = Math.max(reach, dist(q, base.p)); }
      // (only what the commas can reach from where the corner's frame stands)
      for (const b of balls) if (b.near < reach) for (const q of pts) if (dist(q, b.p) < b.r) return false;
      for (const w of walls) if (w.near < reach + need) for (const q of pts) if (off(q, w) < need) return false;
      return true;
    };
    let size = CORNER_SIZE;
    while (size > SIZE_MIN && !clear(size)) size *= 0.95;
    corner[k] = Math.max(SIZE_MIN, size);
  });
  return { cone, corner };
}
const cornerMemo = new WeakMap();
/** What the sizes of a surface's prints depend on, of the print: only the figure a corner at infinity has. */
const sizeKey = (style) => (isMotif(style) ? style : 'commas');
/**
 * How large each corner's print is, by the corner's number (st.corners): CORNER_SIZE where it has the room, and as
 * large as fits where it has not (cornerFit). For the corners of a crown, which are no features of their own; a
 * mirror polygon's corners are features, and sizesFor gives theirs.
 */
export function cornerSizes(model, style = 'commas') {
  const corners = (model.st && model.st.corners) || [];
  if (model.kind !== 'H' || model.st.elementary || !corners.length) return corners.map(() => CORNER_SIZE);
  const key = sizeKey(style);
  if (!cornerMemo.has(model) || !cornerMemo.get(model)[key]) sizesFor(model, style);
  return ((cornerMemo.get(model) || {})[key] || corners.map(() => CORNER_SIZE)).slice();
}

/**
 * The copies of all cone points near the picture's centre, and for each cone point the distance to its nearest
 * neighbour. style: the print the sizes are for (a print of motifs.js keeps every figure within the room its comma
 * has, so the sizes are the commas'; but for a corner at infinity, whose figure is fitted as it is: cornerFit).
 */
export function sizesFor(model, style = 'commas') {
  if (model.kind === 'B') return [];
  if (model.kind === 'S') return [commasSphere(model.st).size];
  if (model.kind === 'E' && model.euclid) return commasEuclid(model.st).size;
  const n = model.st.orders.length, sc = scene(model, model.kind === 'H' ? 4.6 : 6), d = new Array(n).fill(Infinity);
  const far = (p, q) => (model.kind === 'H' ? dist(p, q) : Math.hypot(p[0] - q[0], p[1] - q[1]));
  for (let f = 0; f < n; f++) {
    // its copy nearest the centre, and that copy's nearest neighbour
    let base = null;
    for (const c of sc.cones) if (c.f === f && (!base || (model.kind === 'H' ? c.p[2] < base.p[2] : Math.hypot(c.p[0], c.p[1]) < Math.hypot(base.p[0], base.p[1])))) base = c;
    if (!base) continue;
    for (const c of sc.cones) { const x = far(c.p, base.p); if (x > 1e-6 && x < d[f]) d[f] = x; }
    // (a cusp near by: its commas keep to less than half of the way from its horocycle of length 1 to anything, so
    // that horocycle counts as a neighbour's place)
    for (const c of sc.ideal || []) { const x = horoDist(base.p, c.X) + 0.05; if (x < d[f]) d[f] = Math.max(0, x); }
  }
  const sizes = d.map((x) => Math.max(SIZE_MIN, Math.min(0.9, 0.46 * (Number.isFinite(x) ? x : 1.2))));
  // (then one size for every end of a handle, cusp, crown, corner, crosscap, or elementary waist)
  const feats = featuresOf(model);
  if (model.kind === 'H' && model.st.elementary) return feats.length ? feats.map(() => PORT_SIZE) : [PORT_SIZE];
  // (a corner's print by the room it has, and a cone point's made smaller where a corner is in its way: cornerFit)
  const fit = cornerFit(model, sc, sizes, style);
  fit.cone.forEach((t, f) => { if (t < 1) sizes[f] = Math.max(Math.min(sizes[f], SIZE_MIN), sizes[f] * t); });
  { const memo = cornerMemo.get(model) || {}; memo[sizeKey(style)] = fit.corner; cornerMemo.set(model, memo); }
  const boundaryOnly = isBoundaryOnly(feats);
  for (const x of feats) {
    if (x.kind !== 'cone') {
      sizes[x.i] = isOneComma(x, boundaryOnly) ? PORT_SIZE
        : x.kind === 'cusp' ? CUSP_SIZE
        : isCorner(x) ? fit.corner[x.corner] ?? CORNER_SIZE
        : x.kind === 'crown' ? CORNER_SIZE
        : 0;
    }
  }
  // (a cusp: by its room. Its copy nearest the middle, and the nearest of everything else to that copy's horocycle)
  for (const x of feats) {
    if (x.kind !== 'cusp') continue;
    let own = null, room = Infinity;
    for (const c of sc.ideal || []) if (c.f === x.end.f && (!own || c.X[2] < own.X[2])) own = c;
    if (!own) continue;
    for (const c of sc.cones) room = Math.min(room, horoDist(c.p, own.X));
    for (const c of sc.ideal) { if (c === own) continue; const g = -mdot(own.X, c.X) / 2; if (g > 1e-9) room = Math.min(room, Math.log(g)); }
    for (const l of sc.lines) room = Math.min(room, Math.log(Math.max(1e-9, Math.abs(mdot(l.n, own.X)))));
    sizes[x.i] = cuspSize(Math.max(0, Number.isFinite(room) ? room : 0));
  }
  return sizes;
}
/** The outlines of every feature's print: a pinwheel for a cone point, one comma for an end of a handle or pure boundary feature. */
export const polysFor = (model, sizes) => {
  if (model.kind === 'B' || model.kind === 'S') return [];
  if (model.kind === 'E' && model.euclid) return commasEuclid(model.st).polys;
  const feats = featuresOf(model);
  if (model.kind === 'H' && model.st.elementary) return onElementary(feats).map((_, idx) => commaPolys(1, (sizes && sizes[idx]) || PORT_SIZE, 'H'));
  const boundaryOnly = isBoundaryOnly(feats);
  return feats.map((x) => (
    x.kind === 'cone' ? commaPolys(x.order, sizes[x.i], model.kind)
      : isOneComma(x, boundaryOnly) ? commaPolys(1, sizes[x.i] || PORT_SIZE, 'H')
      : x.kind === 'cusp' ? commaPolys(1, sizes[x.i], 'H').map((poly) => like(poly, poly.map((q) => apply(ty(cuspOff(sizes[x.i])), q))))
      : isCorner(x) ? kaleidoPolys(x.order, sizes[x.i] || CORNER_SIZE)
      : null
  ));   // (a mirror beside cone/port features has no print of its own: the pattern is reflected in it)
};

/**
 * The figure of a corner AT INFINITY in a print of motifs.js, in the frame of a scene's entry for it (as
 * kaleidoPolys's): between each two of the mirror's lines through the corner lies a strip, half a unit wide on the
 * corner's horocycle of length 1; a lone figure stands in the middle of the strip ahead, idealOff(size) outside that
 * horocycle, as large as leaves it clear of the strip's two sides, and its mirror image in the strip behind.
 * Returns { polys, under }: the figures and their edges.
 */
function idealFigure(style, size) {
  const off = idealOff(size), E = Math.exp(off), got = lone(style, 0.17 * E);
  // (s along the horocycle of length 1 and h outside it; at the height h a length x along it is x / e^h of s)
  const at = (q, hand) => { const h = off + q[1]; return apply(horo(hand * (0.25 + q[0] / Math.exp(h))), [0, Math.sinh(h), Math.cosh(h)]); };
  const both = (polys) => polys.map((poly) => like(poly, poly.map((q) => at(q, 1)))).concat(polys.map((poly) => like(poly, poly.map((q) => at(q, -1)).reverse())));
  return { polys: both(got.fill), under: both(got.edge) };
}
/** The figure of a corner of order p (or at infinity) in a print of motifs.js: { polys, under }. */
export function cornerFigure(style, order, size) {
  if (order === Infinity) return idealFigure(style, size);
  return lifted(kaleido(style, order, size), 'H');
}
/**
 * The outlines of every feature's figure in a print of motifs.js, as polysFor gives the commas', and each figure's
 * dark edge (a little larger, to be painted under it): { polys: [per feature], under: [per feature] }.
 */
export function figuresFor(model, sizes, style) {
  if (model.kind === 'B' || model.kind === 'S') return { polys: [], under: [] };
  if (model.kind === 'E' && model.euclid) { const got = commasEuclid(model.st, style); return { polys: got.polys, under: got.under }; }
  const kind = model.kind, feats = featuresOf(model), polys = [], under = [];
  const put = (got, T = null) => {
    const on = (poly) => { const q = lift(poly, kind === 'H' ? 'H' : 'E'); return T ? like(q, q.map((v) => apply(T, v))) : q; };
    polys.push(got.fill.map(on)); under.push(got.edge.map(on));
  };
  if (kind === 'H' && model.st.elementary) { onElementary(feats).forEach((_, idx) => put(figure(style, 1, (sizes && sizes[idx]) || PORT_SIZE))); return { polys, under }; }
  const boundaryOnly = isBoundaryOnly(feats);
  for (const x of feats) {
    if (x.kind === 'cone') put(figure(style, x.order, sizes[x.i]));
    else if (isOneComma(x, boundaryOnly)) put(figure(style, 1, sizes[x.i] || PORT_SIZE));
    else if (x.kind === 'cusp') put(figure(style, 1, sizes[x.i]), ty(cuspOff(sizes[x.i])));
    else if (isCorner(x)) { const got = cornerFigure(style, x.order, sizes[x.i] || CORNER_SIZE); polys.push(got.polys); under.push(got.under); }
    else { polys.push(null); under.push(null); }
  }
  return { polys, under };
}

/**
 * Where the figures of a print of motifs.js stand, as discs: for every copy that a scene holds, the figure's middle and
 * the reach it keeps within (a figure keeps inside its disc, edge and all: so two discs apart are two figures apart).
 * theta: the angles the frames are made with. A corner at infinity and a crown have no disc. Each disc: { f: the
 * feature's index (a corner that is no feature: the count of features + its number), p, r }.
 */
function discsIn(model, sc, sizes, theta, cornerSize = null) {
  if (!model || model.kind !== 'H' || model.st.elementary) return [];
  const feats = featuresOf(model), frames = framesOf(model, theta), out = [], O = [0, 0, 1];
  const at = new Map(feats.map((x) => [x.key, x])), boundaryOnly = isBoundaryOnly(feats);
  for (const c of sc.cones) { const x = feats[c.f]; if (x && x.kind === 'cone' && sizes[x.i] > 0) out.push({ f: x.i, p: c.p, r: reachOf(x.order) * sizes[x.i] }); }
  for (const r of sc.rows || []) {
    const x = cutFeat(at, r);
    if (!x || !isEnd(x)) continue;
    out.push({ f: x.i, p: apply(mul(r.F, frames[x.i]), O), r: reachOf(1) * (sizes[x.i] || PORT_SIZE) });
  }
  if (boundaryOnly) {
    for (const e of sc.edges || []) {
      const x = cutFeat(at, e);
      if (x) out.push({ f: x.i, p: apply(mul(e.F, frames[x.i]), O), r: reachOf(1) * (sizes[x.i] || PORT_SIZE) });
    }
  }
  for (const r of sc.cusps || []) {
    const size = sizes[r.f];
    if (size > 0) out.push({ f: r.f, p: apply(mul(r.F, mul(frames[r.f], ty(cuspOff(size)))), O), r: reachOf(1) * size });
  }
  for (const c of sc.corners || []) {
    if (c.ideal) continue;
    const x = at.get('k' + c.k), p = (model.st.corners || [])[c.k];
    const size = x ? sizes[x.i] : cornerSize ? cornerSize[c.k] : CORNER_SIZE;
    if (p > 0 && size > 0) out.push({ f: x ? x.i : feats.length + c.k, p: c.p, r: cornerReachOf(p) * size });
  }
  return out;
}
/** discsIn of the scene out to `radius` about the picture's middle. */
export const figureDiscs = (model, sizes, theta, radius = 3.6, cornerSize = null) => (
  !model || model.kind !== 'H' || model.st.elementary ? [] : discsIn(model, scene(model, radius), sizes, theta, cornerSize));
/**
 * The pairs of discs that meet, each pair of features once with its worst meeting: [{ a, b, need, have }] (need: the
 * two reaches together; have: how far apart the two middles are), worst first. Only pairs with a disc within `near`
 * of the picture's middle are looked at (every pair has a copy there; the scene's far discs miss neighbours).
 */
export function discsMeeting(discs, near = 2.2) {
  const worst = new Map(), lim = Math.cosh(near);
  for (const a of discs) {
    if (a.p[2] > lim) continue;
    for (const b of discs) {
      if (a === b) continue;
      const have = dist(a.p, b.p);
      if (have < 1e-6 || a.r + b.r <= have) continue;
      const key = a.f < b.f ? a.f + ' ' + b.f : b.f + ' ' + a.f, was = worst.get(key);
      if (!was || was.need / was.have < (a.r + b.r) / have) worst.set(key, { a: Math.min(a.f, b.f), b: Math.max(a.f, b.f), need: a.r + b.r, have });
    }
  }
  return [...worst.values()].sort((p, q) => q.need / q.have - p.need / p.have);
}
/** In how many places along its waist an end's figure is tried (placesFor). */
const PLACE_STEPS = 24;
/** A figure that still meets another is made smaller by what parts them, and this much more. */
const PLACE_GAP = 0.985;
/** No figure is made smaller than this (a size; the least a cone point's comma has is SIZE_MIN). */
const PLACE_MIN = 0.08;
/**
 * A print of motifs.js on a surface of the hyperbolic plane: its figures are fitted to each other AT THE SHAPE THE
 * SURFACE OPENS WITH, and then kept for good, as the sizes are (a motif is laid once, and then only moved with what
 * it is tied to).
 *
 * The commas of a handle's end stood where the pair of pants' seam leaves the waist, which on a surface with one
 * cone point is right under that point (o2 as it opens: the two middles 0.47 apart, the reaches 0.75 and 0.58; the
 * old commas lie on each other there as well, and no size mends it: the three figures' discs, at the sizes the
 * commas have, are as large as the whole surface). So:
 *   1. while two figures' discs meet, each end of a handle that has not all its room is slid along its waist, in
 *      turn, to the place where it stands best (the least, over the pairs it is in, of how far apart two middles are
 *      to the two reaches together); of two places as good, the one nearer where it stood;
 *   2. whatever still meets is made smaller, both of a pair alike, until they touch.
 * A surface whose figures are clear of each other where the commas stood is left exactly as it was.
 *   -> { shift: [per feature: how far along its waist, 0 for everything but such an end], size, cornerSize }
 */
export function placesFor(model, sizes, style, cornerSize = null) {
  const shift = sizes.map(() => 0), size = sizes.slice(), corner = cornerSize ? cornerSize.slice() : null;
  const out = { shift, size, cornerSize: corner };
  if (!isMotif(style) || !model || model.kind !== 'H' || model.st.elementary) return out;
  const feats = featuresOf(model), sc = scene(model, 3.6), cuts = model.st.cuts || {};
  const discsAt = (th) => discsIn(model, sc, size, th, corner);
  if (!discsMeeting(discsAt(shift)).length) return out;
  const riders = feats.filter((x) => isEnd(x) && x.end && cuts[x.end.c] && cuts[x.end.c].len > 0);
  // (how well an end's figure stands: its copy nearest the middle against every other disc)
  const ease = (x, th) => {
    const discs = discsAt(th);
    let base = null, least = Infinity;
    for (const d of discs) if (d.f === x.i && (!base || d.p[2] < base.p[2])) base = d;
    if (!base) return Infinity;
    for (const d of discs) { if (d !== base) { const t = dist(base.p, d.p) / (base.r + d.r); if (t < least) least = t; } }
    return least;
  };
  for (let round = 0; round < 3; round++) {
    let moved = false;
    for (const x of riders) {
      const L = cuts[x.end.c].len, was = shift[x.i];
      let best = was, top = ease(x, shift);
      if (top >= 1) continue;
      for (let j = 0; j < PLACE_STEPS; j++) {
        const s = (j <= PLACE_STEPS / 2 ? j : j - PLACE_STEPS) * (L / PLACE_STEPS), th = shift.slice();
        th[x.i] = s;
        const got = ease(x, th);
        if (got > top + 1e-9 || (got > top - 1e-9 && Math.abs(s) < Math.abs(best) - 1e-9)) { top = got; best = s; }
      }
      if (best !== was) { shift[x.i] = best; moved = true; }
    }
    if (!moved) break;
  }
  for (let pass = 0; pass < 4; pass++) {
    const meet = discsMeeting(discsAt(shift));
    if (!meet.length) break;
    const less = new Map();
    for (const v of meet) for (const f of [v.a, v.b]) less.set(f, Math.min(less.get(f) ?? 1, (PLACE_GAP * v.have) / v.need));
    for (const [f, t] of less) {
      if (f < size.length) size[f] = Math.max(PLACE_MIN, (size[f] || PORT_SIZE) * t);
      else if (corner) corner[f - size.length] = Math.max(PLACE_MIN, (corner[f - size.length] ?? CORNER_SIZE) * t);
    }
  }
  return out;
}

/** Whether each feature's commas attach to `sc.rims` rather than `sc.cones` (`byF`). */
export function usesRimsFor(model) {
  if (!model || model.kind === 'B' || model.kind === 'S') return [];
  if (model.kind === 'E') {
    if (model.euclid) return fixedEuclidFigures(model.st).usesRims;
    return model.st.orders.map(() => false);
  }
  const feats = featuresOf(model);
  if (model.st.elementary) return onElementary(feats).map(() => false);
  const boundaryOnly = isBoundaryOnly(feats);
  return feats.map((x) => boundaryOnly && isBoundary(x));
}

/**
 * C for every feature: a scene's cone entry { f, T } has its commas at T * C_f * polygon; a row { c, s, F } of a
 * handle's end has its comma at F * C * polygon, theta along the waist from the row's point and PORT_OFF off it;
 * a cusp's entry { f, F } likewise, theta along its horocycle (how far off it the comma stands is in the comma's own
 * outline: polysFor).
 */
export function framesOf(model, theta) {
  if (model.kind === 'B' || model.kind === 'S') return [];
  if (model.kind === 'E') {
    if (model.euclid) return fixedEuclidFigures(model.st).frames;
    const m = modelOf(model.st);
    return model.st.orders.map((_, f) => mul(move(m.pts[f][0], m.pts[f][1]), rot(theta[f] || 0)));
  }
  const feats = featuresOf(model);
  if (model.st.elementary) return onElementary(feats).map((_, idx) => mul(tx((theta && theta[idx]) || 0), up(PORT_OFF)));
  return feats.map((x) => {
    if (x.kind === 'cone') return mul(cornerFrame(model.geo, x.end.f), rot(theta[x.i] || 0));
    if (x.kind === 'port' || isBoundary(x)) return mul(tx(theta[x.i] || 0), up(PORT_OFF));
    if (x.kind === 'halfFunnel') {
      const cut = x.end && x.end.c !== undefined ? model.st.cuts[x.end.c] : null;
      const mid = cut ? 0.25 * cut.len : 0.6;
      return mul(tx(mid + (theta[x.i] || 0)), up(PORT_OFF));
    }
    if (x.kind === 'cusp') return horo(theta[x.i] || 0);
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  });
}

/**
 * Which way the pattern's own mark at the point q of the picture lies: a direction there, the first column of its frame
 * (marks.js, markTurn, turns the mark by it), or null where no mark stands. Told by the model alone, never by the scene
 * that the last picture was drawn from, which may be an older one.
 */
export function markHeadingAt(model, q, theta = []) {
  const { kind } = model, near = kind === 'H' ? playableNearH(model, q, 0.15) : null;
  const list = near ? near.cones.concat(near.corners.map((c) => ({ ...c, corner: true })))
    : kind === 'H' ? [] : scene(model, kind === 'E' ? Math.hypot(q[0], q[1]) + 0.2 : 2, { cache: false }).cones.filter((c) => !isPort(c));
  let own = null, least = 1e-4 * (kind === 'H' ? 1 + q[2] : 1);
  for (const c of list) {
    const d = Math.hypot(c.p[0] - q[0], c.p[1] - q[1], kind === 'E' ? 0 : c.p[2] - q[2]);
    if (d < least) { least = d; own = c; }
  }
  if (!own) return null;
  const C = own.corner || kind === 'S' ? null : framesOf(model, theta)[own.f], T = C ? mul(own.T, C) : own.T;
  return [T[0], T[3], T[6]];
}

/**
 * The angles for the model `after` that leave every comma where it is in the model `before` (same pattern, another
 * way of cutting it, or another view).
 */
export function retie(before, after, theta) {
  if (after.kind === 'B' || after.kind === 'S') return theta.slice();
  if (after.kind === 'E') {
    if (after.euclid) return theta.slice();
    const turn = (V) => Math.atan2(V[3], V[0]);
    return theta.map((t) => (t || 0) + turn(before.st.view) - turn(after.st.view));
  }
  const n = after.st.orders.length;
  const oldC = framesOf(before, theta), newC = framesOf(after, new Array(theta.length).fill(0)), out = new Array(Math.max(n, theta.length)).fill(0);
  for (let f = 0; f < n; f++) {
    if (after.st.orders[f] === Infinity) continue;                        // (a cusp: below, with the lines)
    const h = after.geo.home[f], Wnew = mul(after.geo.M[h.y], newC[f]), p = [Wnew[2], Wnew[5], Wnew[8]];
    const sc = scene(before, Math.acosh(Math.max(1, p[2])) + 0.6);
    let hit = null;
    for (const c of sc.cones) if (c.f === f && dist(c.p, p) < 1e-5) { hit = c; break; }
    if (!hit) { out[f] = theta[f] || 0; continue; }
    const rel = mul(inv(Wnew), mul(hit.T, oldC[f]));
    out[f] = Math.atan2(rel[3], rel[0]);
  }
  // an end of a handle: its comma rides on the waist; the new pair of pants there starts its side of the waist at
  // another point of it, so the comma's place along the waist is counted from that point instead
  // (a mirror and a crown's neck have no comma, but the points of their rims in the chainmail are counted from such a
  // place too: read again in the same way, a Cut leaves the chainmail as it is, point for point)
  for (const x of featuresOf(after)) {
    if (x.kind === 'cone') continue;
    if (x.kind === 'cusp') {
      // a cusp's comma rides on its horocycle: the new pair of pants' frame stands at another point of it, and the
      // comma's place is counted from there (one turn is one unit)
      const hm = after.geo.home[x.end.f], Fn = mul(after.geo.M[hm.y], after.geo.hex[hm.y].end[hm.i].K);
      const sc = scene(before, Math.acosh(Math.max(1, Fn[8])) + 0.6);
      let best = null;
      for (const r of sc.cusps || []) {
        if (r.f !== x.end.f) continue;
        const rel = mul(inv(Fn), r.F), u = rel[2];
        if (matDiff(rel, horo(u)) > 1e-5 * (1 + u * u)) continue;         // not this copy of the cusp
        if (best === null || Math.abs(u) < Math.abs(best)) best = u;
      }
      const was = theta[x.i] || 0;
      out[x.i] = best === null ? was : best + was - Math.round(best + was);
      continue;
    }
    if (after.st.elementary) continue;
    const port = x.kind === 'port', c = x.end && x.end.c, s = x.end && x.end.s;
    if (c === undefined || !after.st.cuts[c] || !after.geo.sides[c]) continue;
    const L = after.st.cuts[c].len, at = port ? after.geo.sides[c][s] : after.geo.sides[c].find((q) => q && !inCollar(after.st.pants[q.y])) || after.geo.sides[c][0];
    if (!at) continue;
    const Fn = mul(after.geo.M[at.y], after.geo.hex[at.y].end[at.i].K);
    const sc = scene(before, Math.acosh(Math.max(1, Fn[8])) + 0.6);
    let best = null;
    for (const r of port ? sc.rows : sc.edges || []) {
      if (String(r.c) !== String(c) || (port && r.s !== s)) continue;
      const rel = mul(inv(Fn), r.F);
      if (Math.abs(rel[5]) > 1e-5 * (1 + Math.abs(rel[8])) || rel[0] < 0 || rel[4] < 0) continue;       // not this copy of the waist, or not this side of it
      const d = Math.asinh(rel[2]);
      if (best === null || Math.abs(d) < Math.abs(best)) best = d;
    }
    const was = theta[x.i] || 0;
    out[x.i] = best === null ? was : best + was - L * Math.round((best + was) / L);
  }
  return out;
}
