// tiling.js — the PATTERN: the copies of a hyperbolic tile, made and gathered. Pure: no DOM.
// It is The Folding's src/replicate.js and src/tiling3d.js in the hyperbolic plane.
//
// The tile D is a Dirichlet cell; its edge i is paired by D.edges[i].g, and D ∩ g(D) is that edge. By Poincaré's
// polygon theorem the side pairings generate the group, and the tiling grows out of D across its own edges: the copy
// across edge i of the copy h(D) is h g_i (D). Breadth first; layer k = the copies whose shortest word has k letters.
// The copies shown are those whose middle lies within `rim` of the Poincaré disc's radius (fewer when that is more
// than `copies`): toward the rim they are as many as one likes and as small.
//
// Each copy comes out of its parent h(D) by a rigid motion of hyperbolic SPACE from the identity to its side pairing,
// carried by h — the motions of The Folding, in the Poincaré ball:
//   rotation      turns about its cone point, over the paper (a hair above it)
//   translation   slides along its axis, over the paper
//   reflection    a half-turn of space about the mirror line, UNDER the paper: it comes up on the far side with its
//                 back up (the sand side)
//   glide         that half-turn while it slides along the axis, sunk by its own half-width
//   parabolic     (a tile with a cusp: domain.js) slides round its cusp, along the horocycles about that point of the
//                 rim, over the paper
// On the paper each of them ends as the side pairing itself, so the copies at rest are exactly the tiles g(D).
//
//   buildPlan(O, D, limits)       -> plan: { copies, layers, phases, T (seconds), stops }
//   placement(plan, c, s, out16)  the 4 x 4 isometry of space that puts the tile where copy c is at s in [0, 1]
//   buildTiling(O, D, plan, opts) -> T: one mesh for all the copies;  mapTiling(T, u) fills it for the progress u
//   planCaption(plan, tau)        the words for what acts at tau

import { apply, mul, onSheet, toDisc, toKlein, rotationAbout, translationAlong, det, form } from './h2.js';
import { embed, mul4, rotLine, liftAt } from './h3.js';
import { PointIndex } from './kaleido.js';
import { buildMesh } from './mesh.js';
import { OVER, START_S, rideOver } from '../tiling3d.js';
import { smooth } from '../../zipper/geo/vec.js';

/**
 * What is shown: copies whose middle is within `rim` of the disc's radius, at most `copies` of them.
 * A tile with an open edge (domain.js: a surface with a funnel) is large, and its copies are few and far apart: the
 * middle of one may lie beyond the rim while half of it is in the picture. Such a copy is shown too while one of
 * its corners is within `reach` of the disc's radius.
 */
const LIMITS = Object.freeze({ rim: 0.99, copies: 9000, reach: 0.985 });
/**
 * A tile that reaches the rim (domain.js, D.cusped). Round a point of the rim where copies meet, they stand in a
 * row without end, each with a needle to that point; their middles near the rim fast, their needles stay long. Cut
 * by the middles alone, the row stops early and leaves two bites out of the picture beside each such point, a
 * tenth of the radius long. So a copy is shown too while one of its needles is at least NEEDLE of the radius long
 * in the picture: the bites are then no longer than that.
 */
export const NEEDLE = 0.035;
/**
 * Timing (seconds), as The Folding's REP_TIMING: in the first layer each zipper (and each mirror) moves alone, `first`
 * s each; from the second layer on a layer moves at once, `next` s, then shorter by `decay` per layer down to `min`,
 * and all of them together take at most `later` s.
 */
export const TIMING = Object.freeze({ first: 0.85, next: 0.9, decay: 0.82, min: 0.3, later: 5.4 });
/** The outlines of the copies: drawn for every edge whose disc span exceeds OUTLINE[0], full from OUTLINE[1]; at most OUTLINE_MAX edges (always including first-layer copies). */
export const OUTLINE = Object.freeze([0.015, 0.045]), OUTLINE_MAX = 2200;
/**
 * A tile that does not reach the rim: the edges between its copies go out to the rim with them. His note of Fri 18 Dec
 * 2026, 13:32, on 732 unfolded: "the edges between tiles ... cut off at some point, so I want the edges between tiles
 * to extend all the way to infinity." Every edge of every copy is an outline there: one shorter than OUTLINE[1] pales
 * with its length and no further than OUTLINE_FAINT, so the net thins toward the rim and never stops; an edge shorter
 * than OUTLINE_STRAIGHT is drawn by its two ends. At most OUTLINE_ALL of them, the longest first.
 * A tile that reaches the rim keeps the rule above: its outer edges hug the horocycles and pack into blobs, and he
 * asked that they be "essentially invisible" after a couple of recursions (Mon 14 Dec 2026, 22:13, on 24∞;
 * unfold-copies.js, CUSP_EDGE_FADE).
 */
export const OUTLINE_FAINT = 0.3, OUTLINE_STRAIGHT = 0.02, OUTLINE_ALL = 40000;

const LIFT_RAMP = 0.20;
const liftArc = (s) => (s <= 0 || s >= 1 ? 0 : s < LIFT_RAMP ? smooth(s / LIFT_RAMP) : s > 1 - LIFT_RAMP ? smooth((1 - s) / LIFT_RAMP) : 1);
const gcd = (a, b) => { while (b) { const t = a % b; a = b; b = t; } return a; };
const domeAt = (px, py, cusped) => { const r2 = px * px + py * py; return cusped ? Math.max(0, 1 - r2) : Math.max(0.2, 1 - 0.75 * r2); };

/** Project hyperboloid vertex `(x, y, w)` through `M` into the Poincaré (or Klein) ball and apply pseudo-3D dome lift `dz`. */
function projectMotion(M, x, y, w, dz, cusped, out, o, isKlein = false) {
  const k2 = 1 / ((isKlein ? 0 : 1) + M[12] * x + M[13] * y + M[15] * w);
  const px = (M[0] * x + M[1] * y + M[3] * w) * k2, py = (M[4] * x + M[5] * y + M[7] * w) * k2;
  let pz = (M[8] * x + M[9] * y + M[11] * w) * k2;
  if (dz > 0) pz += dz * domeAt(px, py, cusped);
  out[o] = px; out[o + 1] = py; out[o + 2] = pz;
}

/** The disc of the Poincaré (or Klein) picture that holds the hyperbolic disc about c of radius R: [x, y, radius]. */
export function discOf(c, R, isKlein = false) {
  const d = Math.acosh(Math.max(1, c[2])), l = Math.hypot(c[0], c[1]) || 1;
  if (isKlein) {
    const a = Math.tanh(d - R), b = Math.tanh(d + R), m = (a + b) / 2;
    const shD = Math.sinh(d), chR = Math.cosh(R), shR = Math.sinh(R);
    return [(c[0] / l) * m, (c[1] / l) * m, shR / Math.sqrt(shD * shD + chR * chR)];
  }
  const a = Math.tanh((d - R) / 2), b = Math.tanh((d + R) / 2), m = (a + b) / 2;
  return [(c[0] / l) * m, (c[1] / l) * m, (b - a) / 2];
}

/**
 * Which copies beyond the rim of the plan are kept: (g, c) -> is it so for the copy g, whose middle is c? On a tile that reaches the
 * rim, one with a needle `needle` long in the picture, from its middle to the rim; on a tile with an open side, one with a corner in reach.
 */
function beyondRim(D, reach, needle, isKlein) {
  const longNeedle = !D.cusped ? null : (g, c) => {
    const d = isKlein ? toKlein(c) : toDisc(c);
    for (const x of D.xi) {
      if (!x) continue;
      const w = g[6] * x[0] + g[7] * x[1] + g[8] * x[2], ex = (g[0] * x[0] + g[1] * x[1] + g[2] * x[2]) / w - d[0], ey = (g[3] * x[0] + g[4] * x[1] + g[5] * x[2]) / w - d[1];
      if (ex * ex + ey * ey >= needle * needle) return true;
    }
    return false;
  };
  const reach2 = reach * reach;
  const inReach = !(D.O && D.O.opened) ? null : (g) => {
    for (const v of D.verts) { const w = g[6] * v[0] + g[7] * v[1] + g[8] * v[2]; if (w >= 1 && (w - 1) / (w + 1) <= reach2) return true; }
    return false;
  };
  return (g, c) => (longNeedle && longNeedle(g, c)) || (inReach && inReach(g));
}
/** The copies of the tile whose middle lies within `rim` of the middle of the disc, or that are kept beyond it: a layer at a time, the tile first, each after its parent. */
function growLayers(D, rim, keptBeyond) {
  const index = new PointIndex(), copies = [];
  const c0 = D.centre, d0 = toDisc(c0);
  copies.push({ index: 0, g: [1, 0, 0, 0, 1, 0, 0, 0, 1], parent: -1, depth: 0, edge: -1, centre: c0.slice(), r: Math.hypot(d0[0], d0[1]), flip: 0 });
  index.add(c0);
  let layer = [0];
  while (layer.length) {
    const found = new Map();                                 // id of the centre -> the best way there
    for (const a of layer) {
      const h = copies[a];
      for (let i = 0; i < D.edges.length; i++) {
        if (!D.edges[i].g) continue;                           // (an open edge, a funnel's waist: no copy lies across it)
        const g = mul(h.g, D.edges[i].g), c = onSheet(apply(g, c0)), d = toDisc(c), r = Math.hypot(d[0], d[1]);
        if (r > rim && !keptBeyond(g, c)) continue;
        if (index.find(c) >= 0) continue;
        const key = Math.round(c[0] * 1e5) + ',' + Math.round(c[1] * 1e5);
        const was = found.get(key);
        // the parent nearest the middle of the disc: the pattern grows outward
        if (!was || h.r < copies[was.parent].r - 1e-9) found.set(key, { g, parent: a, edge: i, centre: c, r });
      }
    }
    const next = [];
    for (const f of found.values()) {
      if (index.find(f.centre) >= 0) continue;
      index.add(f.centre);
      const id = copies.length;
      copies.push({ index: id, g: f.g, parent: f.parent, depth: copies[f.parent].depth + 1, edge: f.edge, centre: f.centre, r: f.r, flip: det(f.g) < 0 ? 1 : 0 });
      next.push(id);
    }
    layer = next;
  }
  return copies;
}
/**
 * The phases: the first layer zipper by zipper (and mirror by mirror), then layer by layer. -> { phases, t: when the last one ends }
 * (limits.firstKey: another way to say which copies of the first layer move together, by the edge each crosses;
 *  limits.firstOrder: the order of those groups, a comparison of two of them { key, edges: [index…] };
 *  limits.firstSeconds: how long each takes, given how many there are. unfold-handle.js uses all three.)
 */
function layerPhases(D, copies, layers, lim) {
  const phases = [], T = TIMING;
  const firstKeys = [];
  for (const c of copies) {
    if (c.depth !== 1) continue;
    const e = D.edges[c.edge], key = typeof lim.firstKey === 'function' ? String(lim.firstKey(e, c.edge)) : e.kind === 'mirror' ? 'm' + c.edge : 'z' + e.cls;
    if (!firstKeys.includes(key)) firstKeys.push(key);
    c.phaseKey = key;
  }
  // the order of the first layer's phases: by the angle of the edge's middle round the tile, from the right (stable)
  const groups = firstKeys.map((key) => ({ key, members: copies.filter((c) => c.depth === 1 && c.phaseKey === key) }));
  for (const g of groups) g.edges = g.members.map((c) => c.edge);
  if (typeof lim.firstOrder === 'function') groups.sort(lim.firstOrder);
  const first = typeof lim.firstSeconds === 'function' ? Math.max(0.1, Number(lim.firstSeconds(groups.length)) || T.first) : T.first;
  let t = 0;
  for (const g of groups) {
    phases.push({ layer: 1, key: g.key, t0: t, t1: t + first, copies: g.members.map((c) => c.index), edge: g.members[0].edge });
    t += first;
  }
  const later = [];
  for (let k = 2; k <= layers; k++) later.push(Math.max(T.min, T.next * T.decay ** (k - 2)));
  const sum = later.reduce((s, x) => s + x, 0), squeeze = sum > T.later ? T.later / sum : 1;
  for (let k = 2; k <= layers; k++) {
    const d = later[k - 2] * squeeze;
    phases.push({ layer: k, key: 'layer' + k, t0: t, t1: t + d, copies: copies.filter((c) => c.depth === k).map((c) => c.index), edge: -1 });
    t += d;
  }
  return { phases, t };
}
/**
 * Closed tiles and closed-core cusped tiles (everything without an open funnel). Every point inside the
 * inner rim is already covered; the missing pieces lie in the annulus outside that circle. The rim costs
 * no time on the slider, so the final layer runs all the way to Pattern (15 Dec 14:18; cusped: 14 Dec 22:13).
 */
function rimFill(D, rim, needle, isKlein) {
  const reachR = D.cusped ? D.body : D.radius;
  let inner = isKlein ? Math.tanh(2 * Math.atanh(rim) - reachR) : Math.tanh(Math.atanh(rim) - reachR / 2);
  const rimPic = isKlein ? (2 * rim) / (1 + rim * rim) : rim;
  if (D.cusped) inner = Math.min(inner, rimPic - 1.1 * needle);
  return inner > 0.6 ? { inner } : null;
}
/**
 * Stagger individual copies within each phase (ordered counter-clockwise round the disc) and assign
 * non-colliding pseudo-3D height tiers so simultaneous flying tiles glide cleanly over one another without crossing.
 */
function staggerCopies(D, copies, phases) {
  const tileScale = Math.tanh((D.cusped ? (D.body || 0.5) : D.radius) / 2);
  for (let pIdx = 0; pIdx < phases.length; pIdx++) {
    const ph = phases[pIdx], M = ph.copies.length, span = ph.t1 - ph.t0;
    const isLast = pIdx === phases.length - 1;
    // Keep the final phase's stagger <= 0.44 so every copy in the last layer moves at its midpoint.
    // On small-tile phase 0 (tileScale < 0.45), ease stagger down so the opening camera zoom-out stays smooth.
    let stagger = M <= 1 ? 0 : isLast ? 0.44 : M === 2 ? 0.50 : ph.layer === 1 ? (M >= 6 ? 0.62 : 0.54) : 0.72;
    if (pIdx === 0 && !isLast && tileScale < 0.45) stagger *= smooth(Math.max(0, (tileScale - 0.28) / 0.17));
    const ordered = ph.copies.slice().sort((ia, ib) => {
      const ca = copies[ia], cb = copies[ib];
      const da = toDisc(ca.centre), db = toDisc(cb.centre);
      return (Math.atan2(da[1], da[0]) - Math.atan2(db[1], db[0])) || (ca.r - cb.r) || (ca.index - cb.index);
    });
    const active = M <= 1 || stagger <= 0 ? M : Math.min(M, Math.ceil(((1 - stagger) / stagger) * (M - 1)) + 1);
    let stride = active > 2 ? Math.max(1, Math.round(active * 0.61803398875)) : 1;
    while (active > 1 && gcd(stride, active) !== 1) stride++;
    for (let idx = 0; idx < M; idx++) {
      const c = copies[ordered[idx]], frac = M > 1 ? idx / (M - 1) : 0;
      c.t0 = ph.t0 + stagger * frac * span;
      c.t1 = ph.t1 - stagger * (1 - frac) * span;
      c.phase = pIdx;
      const kind = D.edges[c.edge].motion.kind;
      if (kind === 'reflection' || kind === 'glide') {
        c.lift = 0;
      } else {
        const depthFactor = 1 / Math.sqrt(Math.max(1, c.depth));
        const hMin = (0.008 + 0.018 * tileScale) * depthFactor;
        const hMax = (0.022 + 0.068 * tileScale) * depthFactor;
        const slot = active > 1 ? (idx * stride) % active : 0;
        const tier = active > 1 ? slot / (active - 1) : 0.5;
        c.lift = hMin + (hMax - hMin) * tier;
      }
    }
  }
}

export function buildPlan(O, D, limits = {}) {
  const lim = { ...LIMITS, ...limits }, isKlein = lim.chart === 'klein', needle = lim.needle > 0 ? lim.needle : NEEDLE;
  const keptBeyond = beyondRim(D, lim.reach, needle, isKlein);
  // (limits.grow: another way to the copies, for a tile so large that growLayers' products lose their digits: a
  // function that returns them in this shape, the tile first, each after its parent)
  const own = typeof lim.grow === 'function';
  let rim = lim.rim, copies = own ? lim.grow() : growLayers(D, rim, keptBeyond);
  for (let it = 0; !own && it < 12 && copies.length > lim.copies + 1; it++) {
    // a smaller disc: the radius within which `copies` of them lie
    const rs = copies.map((c) => c.r).sort((a, b) => a - b);
    rim = Math.min(rim - 1e-4, rs[Math.min(rs.length - 1, lim.copies)]);
    copies = growLayers(D, rim, keptBeyond);
  }
  const layers = copies.reduce((k, c) => Math.max(k, c.depth), 0), { phases, t } = layerPhases(D, copies, layers, lim);
  const fill = !own && !(D.O && D.O.opened) && lim.fill !== false && layers >= 2 && rim > 0 && rim < 1 ? rimFill(D, rim, needle, isKlein) : null;
  staggerCopies(D, copies, phases);
  copies[0].t0 = copies[0].t1 = 0; copies[0].phase = -1; copies[0].lift = 0;
  const total = Math.max(t, 0.5);
  // the bounding disc of every copy in the picture
  for (const c of copies) c.disc = discOf(c.centre, D.radius, isKlein);
  const stops = phases.slice(0, -1).map((ph) => ({ t: ph.t1 / total, label: '' }));
  return { O, D, copies, layers, phases, T: total, rim, fill, over: lim.over > 0 ? lim.over : 0, stops, chart: isKlein ? 'klein' : 'disc' };
}

/** The parabolic motion I + A at the share s of its way: I + s A + (s² − s) / 2 A² (A³ = 0, so this is exp(s log(I + A))). */
export function parabolicAt(m, s, out = new Array(9)) {
  const A = m.A, B = m.A2, h = (s * s - s) / 2;
  for (let i = 0; i < 9; i++) out[i] = s * A[i] + h * B[i];
  out[0] += 1; out[4] += 1; out[8] += 1;
  return out;
}

/**
 * The motion of a side pairing in the tile's own frame: the 4 x 4 isometry of space at s in [0, 1], from the identity
 * to (on the paper) the pairing itself. `lift`: a height in hyperbolic units for a turn or a slide (0: in the paper).
 */
export function motionAt(D, edge, s, lift = 0, out = new Array(16)) {
  const e = D.edges[edge], m = e.motion;
  if (m.kind === 'parabolic') {
    const g = parabolicAt(m, s);
    embed(g, out);
    if (lift) mul4(liftAt(onSheet(apply(g, D.centre)), lift), out, out);
    return out;
  }
  if (m.kind === 'rotation') {
    embed(rotationAbout(m.centre, s * m.angle), out);
  } else if (m.kind === 'translation') {
    embed(translationAlong(m.base, m.dir, m.normal, s * m.length), out);
  } else if (m.kind === 'reflection') {
    // about the mirror line, the tile's side going DOWN: e.normal points into the tile
    rotLine(e.normal, -Math.PI * s, out);
    return out;
  } else if (m.kind === 'glide') {
    // the normal of the axis that points to the tile's middle, so that most of the tile goes down; then sunk by `dip`
    const side = form(D.centre, m.normal) >= 0 ? 1 : -1, nn = [side * m.normal[0], side * m.normal[1], side * m.normal[2]];
    const A = rotLine(nn, -Math.PI * s), B = embed(translationAlong(m.base, m.dir, m.normal, s * m.length));
    mul4(A, B, out);
    let dip = 0;
    for (const v of D.verts) dip = Math.max(dip, Math.asinh(Math.abs(form(v, m.normal))));
    const mid = onSheet(apply(translationAlong(m.base, m.dir, m.normal, s * m.length), D.centre));
    mul4(liftAt(mid, -dip * Math.sin(Math.PI * s)), out, out);
    return out;
  } else { embed([1, 0, 0, 0, 1, 0, 0, 0, 1], out); return out; }
  if (lift) {
    const g = m.kind === 'rotation' ? rotationAbout(m.centre, s * m.angle) : translationAlong(m.base, m.dir, m.normal, s * m.length);
    mul4(liftAt(onSheet(apply(g, D.centre)), lift), out, out);
  }
  return out;
}

/** Where copy c is at s: the isometry of space that carries the flat tile there (the parent's element, then the motion). */
export function placement(plan, c, s, out = new Array(16)) {
  if (c.index === 0) return embed([1, 0, 0, 0, 1, 0, 0, 0, 1], out);
  const D = plan.D, parent = plan.copies[c.parent];
  if (s >= 1) return embed(c.g, out);
  // Copies with pseudo-3D lift (`c.lift > 0`) stay flat in H^2 during placement and get their z arc in mapTiling
  // so overlapping copies remain in disjoint z planes across the entire Poincaré disc.
  let lift = 0;
  if (!(c.lift > 0) && c.lift !== 0) lift = rideOver(plan.over > 0 ? plan.over : OVER * Math.sqrt(D.area), c.index, s);
  const m = motionAt(D, c.edge, s, lift);
  return mul4(embed(parent.g), m, out);
}

// ---- the mesh of the pattern -----------------------------------------------------------------------------------------
// A copy near the rim is a few pixels wide; one in the middle is as large as the tile. So the copies do not share one
// triangulation: each takes the coarsest of a ladder of meshes of the tile (mesh.js densities) whose straight triangle
// edges stray from the true arcs of its outline by less than a tolerance (a share of the disc's radius; tighter for
// the copies near the middle, which the eye sees from near while the first layers are made). The tile itself keeps
// the mesh it is folded with (opts.tileMesh), so nothing moves when the fold hands over to the pattern.
//
// Copies of different meshes share no vertices along a zipper, and the coarser one's chords would leave slivers of
// nothing against the finer one's arcs. So every mesh of the ladder is GROWN a hair: the vertices of its outline move
// outward by a little more than the sagitta of its longest chord (a corner: along its bisector, as far as both of
// its edges need, at most twice that). The copies then overlap by less than the tolerance, and an overlap shows
// nothing: the print is the group's own, the same in both.

/** The ladder of mesh densities (mesh.js), coarse to fine. */
export const DENSITIES = Object.freeze([1, 2, 3, 4, 6, 8, 10, 14]);
/**
 * A copy's chords may stray from its arcs by TOLERANCE disc radii at the rim, and by that times max(NEAR, r) at the
 * radius r of its middle. More vertices than MAX_VERTICES: the tolerance is loosened until they fit.
 */
export const TOLERANCE = 1e-3, NEAR = 0.35, MAX_VERTICES = 64000;
/**
 * A tile that reaches the rim (domain.js, D.cusped) may have this many vertices: the copies in the rows round its
 * points on the rim (NEEDLE) are long, thin and bent, and each needs a mesh fine enough along its needle.
 */
export const MAX_VERTICES_RIM = 150000;
/** A mesh of the ladder is grown by GROW times the sagitta (in hyperbolic length) of its longest chord. */
export const GROW = 1.2;
/**
 * A tile that reaches the rim (domain.js, D.cusped). Down its needles a mesh has chords that are long in the
 * plane's own measure and short in the picture, and the square of such a length is no sagitta any more: grown by
 * it, a needle would be drawn many times its width, and a coarse copy near the rim would cover the middle of the
 * picture. So such a tile's meshes are not grown once for all the copies that take them. EACH COPY's outline is
 * grown by what that copy's own chords stray from their arcs in the picture (grownOutline): a little more than it
 * needs, wherever it lies. A chord counts only as far as CHORD_DEEP beyond the tile's corners in the plane, in this
 * and in how far a mesh strays: that is as deep as a needle has rows (mesh.js, NEEDLE_DEEP), and the one chord
 * beyond them bends by a few degrees in the copies that are shown. No vertex is moved by more than GROW_MOST.
 */
export const CHORD_DEEP = 5.4, GROW_MOST = 0.2;

/**
 * The part of a chord that is measured (a tile that reaches the rim): P[o .. o + 5] holds its two ends on the
 * hyperboloid; an end deeper than CHORD_DEEP is moved up the chord's own geodesic to that depth. false: all of it is
 * deeper.
 */
function measuredPart(D, P, o) {
  const sd = D.seed, deep = Math.cosh(D.body + CHORD_DEEP);
  const wa = P[o + 2] * sd[2] - P[o] * sd[0] - P[o + 1] * sd[1], wb = P[o + 5] * sd[2] - P[o + 3] * sd[0] - P[o + 4] * sd[1];
  if (wa <= deep && wb <= deep) return true;
  if (wa > deep && wb > deep) return false;
  const sh = wa <= wb ? o : o + 3, dp = wa <= wb ? o + 3 : o;
  const ax = P[sh], ay = P[sh + 1], aw = P[sh + 2], ch = Math.max(1, aw * P[dp + 2] - ax * P[dp] - ay * P[dp + 1]), l = Math.acosh(ch), sn = Math.sqrt(ch * ch - 1);
  if (!(sn > 1e-12)) return false;
  const ux = (P[dp] - ch * ax) / sn, uy = (P[dp + 1] - ch * ay) / sn, uw = (P[dp + 2] - ch * aw) / sn;
  let lo = 0, hi = l;
  for (let it = 0; it < 44; it++) {
    const mid = (lo + hi) / 2, c = Math.cosh(mid), q = Math.sinh(mid), x = c * ax + q * ux, y = c * ay + q * uy, w = c * aw + q * uw;
    if (w * sd[2] - x * sd[0] - y * sd[1] > deep) hi = mid; else lo = mid;
  }
  if (!(lo > 1e-9)) return false;
  const c = Math.cosh(lo), q = Math.sinh(lo);
  P[dp] = c * ax + q * ux; P[dp + 1] = c * ay + q * uy; P[dp + 2] = c * aw + q * uw;
  return true;
}

/** One mesh of the tile as the pattern uses it: its outline's chords, and (grow) its outline moved outward. */
function makeLevel(D, M, grow) {
  const nv = M.n, tri = M.tri, X0 = M.X, count = new Map();
  for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = tri[t + e], b = tri[t + ((e + 1) % 3)], key = a < b ? a * nv + b : b * nv + a;
    count.set(key, (count.get(key) || 0) + 1);
  }
  const ends = [];
  for (const [key, c] of count) if (c === 1) ends.push(Math.floor(key / nv), key % nv);
  // every chord of the outline: its two ends and the middle of its arc, on the hyperboloid
  // (a tile that reaches the rim: the part of each chord that is measured, measuredPart; all of the outline is grown)
  const all = ends.length / 2, E = new Float64Array(6 * all), chordV = [];
  let ns = 0;
  for (let i = 0; i < all; i++) {
    const a = 3 * ends[2 * i], b = 3 * ends[2 * i + 1], o = 6 * ns;
    E[o] = X0[a]; E[o + 1] = X0[a + 1]; E[o + 2] = X0[a + 2]; E[o + 3] = X0[b]; E[o + 4] = X0[b + 1]; E[o + 5] = X0[b + 2];
    if (!D.cusped) { ns++; continue; }
    if (!measuredPart(D, E, o)) continue;
    chordV.push(ends[2 * i], ends[2 * i + 1]);
    ns++;
  }
  const seg = new Float64Array(9 * ns);
  let lmax = 0;
  for (let i = 0; i < ns; i++) {
    const a = 6 * i, b = a + 3, o = 9 * i;
    const mx = E[a] + E[b], my = E[a + 1] + E[b + 1], mw = E[a + 2] + E[b + 2], q = Math.sqrt(mw * mw - mx * mx - my * my);
    seg[o] = E[a]; seg[o + 1] = E[a + 1]; seg[o + 2] = E[a + 2]; seg[o + 3] = E[b]; seg[o + 4] = E[b + 1]; seg[o + 5] = E[b + 2];
    seg[o + 6] = mx / q; seg[o + 7] = my / q; seg[o + 8] = mw / q;
    lmax = Math.max(lmax, Math.acosh(Math.max(1, E[a + 2] * E[b + 2] - E[a] * E[b] - E[a + 1] * E[b + 1])));
  }
  let X = X0, uv = M.uv, delta = 0;
  if (grow && ns && !D.cusped) {
    delta = (GROW * lmax * lmax) / 8;
    X = Float64Array.from(X0); uv = Float32Array.from(M.uv);
    for (const v of new Set(ends)) {
      const x = [X0[3 * v], X0[3 * v + 1], X0[3 * v + 2]];
      let ux = 0, uy = 0, uw = 0, k = 0;
      // (an open edge is not grown: the tile's collar lies beyond it, and no other copy)
      for (const e of D.edges) if (e.kind !== 'open' && Math.abs(form(x, e.normal)) < 1e-7 * (1 + x[2])) { ux -= e.normal[0]; uy -= e.normal[1]; uw -= e.normal[2]; k++; }
      const len = Math.sqrt(Math.max(0, ux * ux + uy * uy - uw * uw));   // 1 on an edge, 2 sin(α/2) at a corner of angle α
      if (!k || len < 1e-9) continue;
      const d = k === 1 ? delta : Math.min((2 * delta) / len, 2 * delta), ch = Math.cosh(d), sh = Math.sinh(d) / len;
      const y = onSheet([x[0] * ch + ux * sh, x[1] * ch + uy * sh, x[2] * ch + uw * sh]), q = toDisc(y);
      X[3 * v] = y[0]; X[3 * v + 1] = y[1]; X[3 * v + 2] = y[2]; uv[2 * v] = q[0]; uv[2 * v + 1] = q[1];
    }
  }
  return { density: M.density, mesh: M, nv, mt: tri.length / 3, tri, X, uv, X0, seg, ns, delta, copies: 0, outline: D.cusped ? ends : null, chordV: D.cusped ? chordV : null, rim: null, need: null };
}

/** (A tile that reaches the rim.) The vertices of a level's outline that lie on the tile's edges, and the way out of the tile at each. */
function rimOf(D, L) {
  const X0 = L.X0, v = [], u = [], kk = [], ll = [];
  for (const i of new Set(L.outline)) {
    const x = [X0[3 * i], X0[3 * i + 1], X0[3 * i + 2]];
    let ux = 0, uy = 0, uw = 0, k = 0;
    for (const e of D.edges) if (Math.abs(form(x, e.normal)) < 1e-7 * (1 + x[2])) { ux -= e.normal[0]; uy -= e.normal[1]; uw -= e.normal[2]; k++; }
    const len = Math.sqrt(Math.max(0, ux * ux + uy * uy - uw * uw));   // 1 on an edge, 2 sin(α/2) at a corner of angle α
    if (!k || len < 1e-9) continue;
    v.push(i); u.push(ux, uy, uw); kk.push(k); ll.push(len);
  }
  return { v: Uint32Array.from(v), u: Float64Array.from(u), k: Uint8Array.from(kk), len: Float64Array.from(ll) };
}

/**
 * (A tile that reaches the rim.) The outline of the copy g of a level, grown for that copy: -> { v: the vertices,
 * X: Float64Array(3n) where they go, in the tile's frame, uv: Float32Array(2n) their paper coordinates, most: the
 * farthest any of them moves }.
 * A chord of the outline strays from its arc by d in the picture (as strayOf measures it). A vertex that moves out
 * by the hyperbolic length e moves in the picture by e (1 − r²) / 2, r its distance from the middle of the disc. So
 * an end of that chord has to move by d / ((1 − r²) / 2), and each vertex takes GROW times the most its chords ask.
 */
export function grownOutline(D, L, g, isKlein = false) {
  const R = L.rim || (L.rim = rimOf(D, L)), need = L.need || (L.need = new Float64Array(L.nv)), A = L.seg, V = L.chordV;
  need.fill(0);
  const base = isKlein ? 0 : 1;
  for (let i = 0, o = 0; i < L.ns; i++, o += 9) {
    const wa = 1 / (base + g[6] * A[o] + g[7] * A[o + 1] + g[8] * A[o + 2]);
    const ax = (g[0] * A[o] + g[1] * A[o + 1] + g[2] * A[o + 2]) * wa, ay = (g[3] * A[o] + g[4] * A[o + 1] + g[5] * A[o + 2]) * wa;
    const wb = 1 / (base + g[6] * A[o + 3] + g[7] * A[o + 4] + g[8] * A[o + 5]);
    const bx = (g[0] * A[o + 3] + g[1] * A[o + 4] + g[2] * A[o + 5]) * wb, by = (g[3] * A[o + 3] + g[4] * A[o + 4] + g[5] * A[o + 5]) * wb;
    const wm = 1 / (base + g[6] * A[o + 6] + g[7] * A[o + 7] + g[8] * A[o + 8]);
    const mx = (g[0] * A[o + 6] + g[1] * A[o + 7] + g[2] * A[o + 8]) * wm, my = (g[3] * A[o + 6] + g[4] * A[o + 7] + g[5] * A[o + 8]) * wm;
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), d = l > 1e-300 ? Math.abs((mx - ax) * dy - (my - ay) * dx) / l : 0;
    // ((1 − r²) / 2 of a point of the hyperboloid is 1 / (1 + w): wa, wb; in Klein geodesics are straight so d ≈ 0)
    const va = V[2 * i], vb = V[2 * i + 1], na = d / wa, nb = d / wb;
    if (na > need[va]) need[va] = na;
    if (nb > need[vb]) need[vb] = nb;
  }
  const n = R.v.length, X = new Float64Array(3 * n), uv = new Float32Array(2 * n), X0 = L.X0;
  let most = 0;
  for (let j = 0; j < n; j++) {
    const v = R.v[j], delta = Math.min(GROW * need[v], GROW_MOST), len = R.len[j];
    const d = R.k[j] === 1 ? delta : Math.min((2 * delta) / len, 2 * delta), ch = Math.cosh(d), sh = Math.sinh(d) / len;
    const y = onSheet([X0[3 * v] * ch + R.u[3 * j] * sh, X0[3 * v + 1] * ch + R.u[3 * j + 1] * sh, X0[3 * v + 2] * ch + R.u[3 * j + 2] * sh]), q = toDisc(y);
    X[3 * j] = y[0]; X[3 * j + 1] = y[1]; X[3 * j + 2] = y[2]; uv[2 * j] = q[0]; uv[2 * j + 1] = q[1];
    if (d > most) most = d;
  }
  return { v: R.v, X, uv, most };
}

/** How far the chords of a level's outline stray from its arcs in the copy g of the tile: disc radii. */
export function strayOf(L, g) {
  const A = L.seg;
  let worst = 0;
  for (let i = 0, o = 0; i < L.ns; i++, o += 9) {
    let w = 1 / (1 + g[6] * A[o] + g[7] * A[o + 1] + g[8] * A[o + 2]);
    const ax = (g[0] * A[o] + g[1] * A[o + 1] + g[2] * A[o + 2]) * w, ay = (g[3] * A[o] + g[4] * A[o + 1] + g[5] * A[o + 2]) * w;
    w = 1 / (1 + g[6] * A[o + 3] + g[7] * A[o + 4] + g[8] * A[o + 5]);
    const bx = (g[0] * A[o + 3] + g[1] * A[o + 4] + g[2] * A[o + 5]) * w, by = (g[3] * A[o + 3] + g[4] * A[o + 4] + g[5] * A[o + 5]) * w;
    w = 1 / (1 + g[6] * A[o + 6] + g[7] * A[o + 7] + g[8] * A[o + 8]);
    const mx = (g[0] * A[o + 6] + g[1] * A[o + 7] + g[2] * A[o + 8]) * w, my = (g[3] * A[o + 6] + g[4] * A[o + 7] + g[5] * A[o + 8]) * w;
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), d = l > 1e-300 ? Math.abs((mx - ax) * dy - (my - ay) * dx) / l : 0;
    if (d > worst) worst = d;
  }
  return worst;
}

/**
 * A thin strip of the same paper behind the jagged edge, in the plane of the copies.
 * Draw it first so the opaque tiles cover it from either side. Its triangles collapse
 * to a point until the endpoint, keeping one mesh for scrubbing in both directions.
 */
const RIM_STEPS = 240; // matches the circle in unfold-hyp.js
function makeRim(D, inner, first, tri, uv) {
  const points = new Float32Array(6 * RIM_STEPS), centre = toDisc(D.centre);
  const rUv = D.cusped ? Math.min(0.6, Math.tanh((D.body || 1) / 2)) : 0;
  for (let i = 0; i < RIM_STEPS; i++) {
    const a = 2 * Math.PI * i / RIM_STEPS, x = Math.cos(a), y = Math.sin(a);
    const p = first + 2 * i, q = first + 2 * ((i + 1) % RIM_STEPS);
    points.set([inner * x, inner * y, 0, x, y, 0], 6 * i);
    tri.set([p, p + 1, q, q, p + 1, q + 1], 6 * i);
    uv.set(centre, 2 * p);
    if (D.cusped) uv.set([centre[0] + rUv * x, centre[1] + rUv * y], 2 * (p + 1));
    else uv.set(toDisc(D.verts[i % D.verts.length]), 2 * (p + 1));
  }
  return points;
}

/**
 * Which mesh each copy of the tile takes: 0 the tile's own (own), else 1 + its place on the ladder: the coarsest that strays no
 * further than the tolerance where the copy lies. The tolerance is loosened until all of them have no more than `budget`
 * vertices. -> { level, n: how many vertices, tol }
 */
function pickLevels(copies, own, ladder, budget, tol) {
  const K = copies.length, level = new Uint8Array(K);
  let n = 0;
  for (let round = 0; round < 12; round++) {
    n = own.nv;
    for (let k = 1; k < K; k++) {
      const c = copies[k], t = tol * Math.max(NEAR, c.r);
      let li = 0;
      while (li < ladder.length - 1 && strayOf(ladder[li], c.g) > t) li++;
      level[k] = li + 1; n += ladder[li].nv;
    }
    if (n <= budget) break;
    tol *= 1.3;
  }
  return { level, n, tol };
}
/** How long the edge b of the tile (a boundary of its mesh) is in the picture in the copy g, and where its middle is there. base: 1 the Poincaré disc, 0 the Klein disc. */
function edgeSpan(g, b, base) {
  const m = b.X.length / 3, step = Math.max(1, Math.floor(m / 12));
  let len = 0, px = 0, py = 0;
  for (let i = 0; i < m; i += step) {
    const x = b.X[3 * i], y = b.X[3 * i + 1], w = b.X[3 * i + 2];
    const d = 1 / (base + g[6] * x + g[7] * y + g[8] * w);
    const dx = (g[0] * x + g[1] * y + g[2] * w) * d, dy = (g[3] * x + g[4] * y + g[5] * w) * d;
    if (i > 0) len += Math.hypot(dx - px, dy - py);
    px = dx; py = dy;
  }
  const li = m - 1, lx = b.X[3 * li], ly = b.X[3 * li + 1], lw = b.X[3 * li + 2];
  const ld = 1 / (base + g[6] * lx + g[7] * ly + g[8] * lw);
  len += Math.hypot((g[0] * lx + g[1] * ly + g[2] * lw) * ld - px, (g[3] * lx + g[4] * ly + g[5] * lw) * ld - py);
  // Symmetric midpoint between floor((m-1)/2) and ceil((m-1)/2) so reversed mate edges match exactly.
  const ia = (m - 1) >> 1, ib = m >> 1;
  const xm = 0.5 * (b.X[3 * ia] + b.X[3 * ib]), ym = 0.5 * (b.X[3 * ia + 1] + b.X[3 * ib + 1]), wm = 0.5 * (b.X[3 * ia + 2] + b.X[3 * ib + 2]);
  const dm = 1 / (base + g[6] * xm + g[7] * ym + g[8] * wm);
  return { len, mx: (g[0] * xm + g[1] * ym + g[2] * wm) * dm, my: (g[3] * xm + g[4] * ym + g[5] * wm) * dm };
}
/**
 * Outlines for every edge large enough in the disc to stay readable (measured by the edge's own disc span,
 * not the copy's centre, which lies near the rim on cusped, funnel, and handled tiles). Always keep first-layer
 * copies so moving seams stay visible. An edge two copies share is drawn once while both lie in the paper: by the
 * nearer of the two (`dup`: the copy that draws it instead; the tile draws its own edges).
 * rim: the tile's edges as its finest mesh has them. -> { outlines, whole, capped }
 */
function outlinesOf(D, copies, rim, isKlein) {
  const base = isKlein ? 0 : 1;
  const keyOf = (q) => Math.round(q[0] * 2e4) + ',' + Math.round(q[1] * 2e4);
  const at = new Map(copies.map((c) => [keyOf(c.centre), c.index]));
  // (whole: a tile that does not reach the rim has every edge of every copy, out to the rim: OUTLINE_FAINT)
  const whole = !D.cusped, most = whole ? OUTLINE_ALL : OUTLINE_MAX;
  const cands = [];
  for (let k = 1; k < copies.length; k++) {
    const c = copies[k], g = c.g;
    for (const b of rim) {
      const { len, mx, my } = edgeSpan(g, b, base);
      if (c.depth === 1 || whole || len > OUTLINE[0]) cands.push({ c, b, len, mx, my });
    }
  }
  cands.sort((a, b) => (b.c.depth === 1 ? 1 : 0) - (a.c.depth === 1 ? 1 : 0) || b.len - a.len || a.c.r - b.c.r || a.c.index - b.c.index);
  const want = cands.slice(0, most), capped = cands.length > most;
  const s0 = capped ? Math.max(OUTLINE[0], cands[most].len) : OUTLINE[0], s1 = Math.max(OUTLINE[1], s0 + 0.01);
  const byCopy = new Map();
  for (const item of want) {
    let list = byCopy.get(item.c.index);
    if (!list) { list = []; byCopy.set(item.c.index, list); }
    list.push(item);
  }
  const outlines = [];
  for (const { c, b, len, mx, my } of want) {
    const alpha = whole ? Math.max(OUTLINE_FAINT, Math.min(1, len / OUTLINE[1])) : Math.max(0, Math.min(1, (len - s0) / (s1 - s0)));
    const k = b.piece.length, idx = [];
    const every = len > 0.25 ? 1 : len > 0.1 ? 2 : whole && len < OUTLINE_STRAIGHT ? Math.max(1, k - 1) : 4;
    for (let i = 0; i < k; i += every) idx.push(i);
    if (idx[idx.length - 1] !== k - 1) idx.push(k - 1);
    const X = new Float64Array(3 * idx.length);
    idx.forEach((i, j) => { X[3 * j] = b.X[3 * i]; X[3 * j + 1] = b.X[3 * i + 1]; X[3 * j + 2] = b.X[3 * i + 2]; });
    const nb = D.edges[b.edge].g ? at.get(keyOf(onSheet(apply(mul(c.g, D.edges[b.edge].g), D.centre)))) : undefined;
    const o = nb === undefined ? null : copies[nb];
    let dup = -1;
    if (o) {
      if (o.index === 0) dup = 0;
      else if (o.r < c.r - 1e-12 || (Math.abs(o.r - c.r) <= 1e-12 && o.index < c.index)) {
        const oList = byCopy.get(o.index);
        if (oList && oList.some((m) => Math.hypot(m.mx - mx, m.my - my) < 2e-3)) dup = o.index;
      }
    }
    outlines.push({ copy: c.index, edge: b.edge, kind: b.kind, cls: b.cls, X, out: new Float32Array(3 * idx.length), shown: false, moving: false, under: false, alpha, dup, first: c.depth === 1, state: -1 });
  }
  return { outlines, whole, capped };
}

/**
 * One mesh for all the copies of the plan (the tile first): positions for mapTiling to fill.
 *   opts.tileMesh    the mesh the tile itself is drawn with (mesh.js; default: the finest of the ladder)
 *   opts.tileDisc    [x, y, radius]: the frame the folded tile ends on (see below)
 *   opts.meshOf      (density) -> a mesh of the tile in mesh.js's shape (n, X, uv, tri, density, boundary), where the
 *                    tile's meshes are not mesh.js's own
 *   opts.densities, opts.tolerance, opts.vertices     the ladder, the tolerance and the most vertices (the constants)
 * -> T = { plan, levels: [the tile's own mesh, then the ladder], level: Uint8Array (a copy's mesh), off: Uint32Array
 *          (its first vertex),
 *          n, m, pos, tri, uv, outlines: [{ copy, edge, kind, cls, X, out, shown, moving, under, alpha, first }],
 *          frame, shown, u, tolerance }
 */
export function buildTiling(O, D, plan, opts = {}) {
  const copies = plan.copies, K = copies.length, isKlein = (opts.chart || plan.chart) === 'klein';
  // (opts.meshOf: another maker of the tile's meshes by their density, for a tile that is not a kaleidoscope's)
  const meshOf = opts.meshOf || ((density) => buildMesh(O, D, { density, edgeStep: 0.06 }));
  const ladder = (opts.densities || DENSITIES).map((density) => makeLevel(D, meshOf(density), true));
  const fine = ladder[ladder.length - 1];
  const own = makeLevel(D, opts.tileMesh || fine.mesh, false), all = [own, ...ladder];
  const { level, n: copiesSize, tol } = pickLevels(copies, own, ladder, opts.vertices || (D.cusped ? MAX_VERTICES_RIM : MAX_VERTICES), opts.tolerance || TOLERANCE);
  const off = new Uint32Array(K + 1), toff = new Uint32Array(K + 1);
  // Keep the vertices of the copies contiguous. The rim's vertices follow them,
  // but its triangles precede theirs in the renderer's draw order.
  const rimSize = plan.fill ? 2 * RIM_STEPS : 0;
  let m = rimSize, turned = 0;
  toff[0] = m;
  for (const L of all) L.copies = 0;
  for (let k = 0; k < K; k++) { const L = all[level[k]]; off[k + 1] = off[k] + L.nv; m += L.mt; toff[k + 1] = m; L.copies++; }
  const n = copiesSize + rimSize;
  const pos = new Float32Array(3 * n), tri = new Uint32Array(3 * m), uv = new Float32Array(2 * n);
  const rimPoints = plan.fill && makeRim(D, plan.fill.inner, off[K], tri, uv);
  // (a tile with collars, mesh.js COLLAR: how far each vertex of each copy has paled)
  const fade = all.some((L) => L.mesh.fade) ? new Float32Array(n) : null;
  // (a tile that reaches the rim: each copy's own grown outline, grownOutline; the tile itself is as it is)
  const rims = D.cusped ? new Array(K).fill(null) : null;
  for (let k = 0, o = 3 * toff[0]; k < K; k++) {
    const L = all[level[k]], b = off[k], t = L.tri;
    uv.set(L.uv, 2 * b);
    if (fade && L.mesh.fade) fade.set(L.mesh.fade, b);
    for (let i = 0; i < t.length; i++) tri[o + i] = t[i] + b;
    o += t.length;
    if (rims && k > 0) {
      const G = grownOutline(D, L, copies[k].g, isKlein);
      rims[k] = G;
      for (let j = 0; j < G.v.length; j++) { uv[2 * (b + G.v[j])] = G.uv[2 * j]; uv[2 * (b + G.v[j]) + 1] = G.uv[2 * j + 1]; }
    }
    // A tile that reaches the rim has triangles down its needles that are many times longer than wide, and the
    // picture bends: where a copy lies, three corners of such a triangle can stand the other way round than in the
    // tile, and it would show the paper's other side, a speck of the wrong colour. So each copy's triangles are
    // named in the order they have in the picture where the copy lies (clockwise for a copy that is turned over).
    if (rims) turned += windAsDrawn(L, rims[k], copies[k].g, tri, o - t.length, isKlein);
  }
  const { outlines, whole, capped } = outlinesOf(D, copies, fine.mesh.boundary, isKlein);
  const state = new Int8Array(K).fill(-1);                    // what pos holds of each copy: −1 nothing, 0 hidden, 2 landed (1: moving, always redone)
  // the discs the frame is made of: each copy's own, but the tile's may be given (opts.tileDisc: [x, y, radius], the
  // frame the folded tile ends on) so the eye does not step where the fold hands over to the pattern
  const discs = copies.map((c) => c.disc);
  if (opts.tileDisc) discs[0] = [opts.tileDisc[0], opts.tileDisc[1], opts.tileDisc[2]];
  // (whole: every edge of every copy is an outline, out to the rim; capped: the plan had more edges than are drawn, so a
  // missing one is a cut of the budget and no fault: unfold-outline-check.js)
  return { O, D, plan, levels: all, level, off, n, m, pos, tri, uv, fade, outlines, whole, capped, state, discs, rimPoints, sOf: new Float32Array(K), frame: null, shown: 0, u: -1,
    size: Math.sqrt(D.area), tolerance: tol, rims, turned };
}

const M16 = new Array(16);
/** The pattern at the progress u (0 the tile alone, 1 every copy made): fills T.pos, the outlines and T.frame. */
export function mapTiling(T, u) {
  const { plan, levels, level, off, pos, state, discs, sOf, rims } = T, copies = plan.copies, D = plan.D;
  const isKlein = !!(plan && plan.chart === 'klein'), base = isKlein ? 0 : 1;
  const tau = Math.max(0, Math.min(1, u)) * plan.T;
  const hd = isKlein ? toKlein(D.centre) : toDisc(D.centre);
  if (T.rimPoints && (u >= 1) !== (T.u >= 1)) {
    if (u >= 1) pos.set(T.rimPoints, 3 * off[copies.length]);
    else pos.fill(0, 3 * off[copies.length]);
  }
  let shown = 0, ext = 0;
  for (let k = 0; k < copies.length; k++) {
    const c = copies[k];
    let code = 2, s = 1;                                      // copyState, without its object
    if (k > 0) {
      if (tau <= c.t0) { code = 0; s = 0; }
      else if (tau < c.t1) { s = smooth((tau - c.t0) / (c.t1 - c.t0)); if (s > START_S) code = 1; else { code = 0; s = 0; } }
    }
    sOf[k] = s;
    if (code) shown++;
    if (code !== 1 && state[k] === code) continue;
    state[k] = code;
    const L = levels[level[k]], X = L.X, nv = L.nv;
    let o = 3 * off[k];
    if (code === 0) { for (let v = 0; v < nv; v++, o += 3) { pos[o] = hd[0]; pos[o + 1] = hd[1]; pos[o + 2] = 0; } continue; }
    // (a tile that reaches the rim: this copy's own grown outline takes the place of those vertices)
    const G = rims ? rims[k] : null;
    if (code === 2) {
      const g = c.g;
      for (let v = 0; v < nv; v++, o += 3) {
        const x = X[3 * v], y = X[3 * v + 1], w = X[3 * v + 2];
        const k2 = 1 / (base + g[6] * x + g[7] * y + g[8] * w);
        pos[o] = (g[0] * x + g[1] * y + g[2] * w) * k2; pos[o + 1] = (g[3] * x + g[4] * y + g[5] * w) * k2; pos[o + 2] = 0;
      }
      if (G) for (let j = 0, b = 3 * off[k]; j < G.v.length; j++) {
        const x = G.X[3 * j], y = G.X[3 * j + 1], w = G.X[3 * j + 2], q = b + 3 * G.v[j];
        const k2 = 1 / (base + g[6] * x + g[7] * y + g[8] * w);
        pos[q] = (g[0] * x + g[1] * y + g[2] * w) * k2; pos[q + 1] = (g[3] * x + g[4] * y + g[5] * w) * k2; pos[q + 2] = 0;
      }
      continue;
    }
    const M = placement(plan, c, s, M16);
    const dz = c.lift > 0 ? c.lift * liftArc(s) : 0, cusped = !!(D && D.cusped);
    for (let v = 0; v < nv; v++, o += 3) projectMotion(M, X[3 * v], X[3 * v + 1], X[3 * v + 2], dz, cusped, pos, o, isKlein);
    if (G) for (let j = 0, b = 3 * off[k]; j < G.v.length; j++) projectMotion(M, G.X[3 * j], G.X[3 * j + 1], G.X[3 * j + 2], dz, cusped, pos, b + 3 * G.v[j], isKlein);
  }
  // the frame: a disc about a point that goes from the tile's middle to the disc's as the pattern grows; every copy
  // counts by how far it has come (so the frame is continuous in u)
  const reach = (c, cx, cy) => { const d = discs[c.index], r = Math.hypot(d[0] - cx, d[1] - cy) + d[2]; return isKlein ? Math.min(r, Math.hypot(cx, cy) + 1) : r; };
  for (let k = 0; k < copies.length; k++) {
    if (!state[k]) continue;
    const c = copies[k], s = sOf[k], own = reach(c, 0, 0);
    ext = Math.max(ext, c.parent < 0 || s >= 1 ? own : (1 - s) * reach(copies[c.parent], 0, 0) + s * own);
  }
  const e0 = reach(copies[0], 0, 0), q = e0 < 1 ? Math.max(0, Math.min(1, (ext - e0) / (1 - e0))) : 1;
  const cx = discs[0][0] * (1 - q), cy = discs[0][1] * (1 - q);
  let rad = 0;
  for (let k = 0; k < copies.length; k++) {
    if (!state[k]) continue;
    const c = copies[k], s = sOf[k], own = reach(c, cx, cy);
    rad = Math.max(rad, c.parent < 0 || s >= 1 ? own : (1 - s) * reach(copies[c.parent], cx, cy) + s * own);
  }
  T.frame = { center: [cx, cy, 0], radius: rad };
  T.grown = q;
  if (D.cusped) {
    // A tile that reaches the rim: so does every copy, and a copy's own disc says nothing (the tile's may even
    // pass the rim, being a disc about a long shape). The frame goes from the tile's disc to the whole disc as the
    // copy that has come farthest comes.
    const f = rimFrame(discs[0], sOf, state);
    T.frame = { center: [f[0], f[1], 0], radius: f[2] };
    T.grown = f[3];
  }
  for (const L of T.outlines) {
    const k = L.copy, code = state[k];
    L.shown = code > 0 && !(code === 2 && L.dup >= 0 && state[L.dup] === 2); L.moving = code === 1;
    if (!code) { L.state = 0; continue; }
    if (code === 2 && L.state === 2) continue;
    L.state = code;
    const c = copies[k], s = code === 2 ? 1 : sOf[k], M = placement(plan, c, s, M16), p = L.X, o = L.out;
    const dz = code === 1 && c.lift > 0 ? c.lift * liftArc(s) : 0, cusped = !!(D && D.cusped);
    L.under = code === 1 && (D.edges[c.edge].motion.kind === 'reflection' || D.edges[c.edge].motion.kind === 'glide');
    for (let i = 0, kk = p.length / 3; i < kk; i++) projectMotion(M, p[3 * i], p[3 * i + 1], p[3 * i + 2], dz, cusped, o, 3 * i, isKlein);
  }
  T.shown = shown; T.u = u; T.tau = tau;
  return T;
}

/**
 * (A tile that reaches the rim.) The triangles of the copy g of the level L, as the picture has them where the copy
 * lies (its outline grown: G, or null for the tile itself): a triangle whose corners stand the other way round there
 * than the copy does has two of its corners exchanged in `tri` (from `at`, the copy's first index). -> how many.
 */
const XY = { a: new Float64Array(0) };
function windAsDrawn(L, G, g, tri, at, isKlein = false) {
  const nv = L.nv, X = L.X0, base = isKlein ? 0 : 1;
  if (XY.a.length < 2 * nv) XY.a = new Float64Array(2 * nv);
  const xy = XY.a;
  for (let v = 0; v < nv; v++) {
    const x = X[3 * v], y = X[3 * v + 1], w = X[3 * v + 2], k = 1 / (base + g[6] * x + g[7] * y + g[8] * w);
    xy[2 * v] = (g[0] * x + g[1] * y + g[2] * w) * k; xy[2 * v + 1] = (g[3] * x + g[4] * y + g[5] * w) * k;
  }
  if (G) for (let j = 0; j < G.v.length; j++) {
    const x = G.X[3 * j], y = G.X[3 * j + 1], w = G.X[3 * j + 2], k = 1 / (base + g[6] * x + g[7] * y + g[8] * w), v = G.v[j];
    xy[2 * v] = (g[0] * x + g[1] * y + g[2] * w) * k; xy[2 * v + 1] = (g[3] * x + g[4] * y + g[5] * w) * k;
  }
  const want = det(g) < 0 ? -1 : 1, t = L.tri;
  let turned = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = 2 * t[i], b = 2 * t[i + 1], c = 2 * t[i + 2];
    const cr = (xy[b] - xy[a]) * (xy[c + 1] - xy[a + 1]) - (xy[b + 1] - xy[a + 1]) * (xy[c] - xy[a]);
    if (cr * want >= 0) continue;
    const x = tri[at + i + 1];
    tri[at + i + 1] = tri[at + i + 2]; tri[at + i + 2] = x;
    turned++;
  }
  return turned;
}

/**
 * (A tile that reaches the rim.) The disc that frames the pattern: the tile's own disc d0 = [x, y, radius] while it
 * is alone, the whole disc of the plane once a copy has landed, and between them by how far the farthest copy has
 * come (S[k]; shown: which copies count, or none for all that have begun). -> [x, y, radius, q].
 */
export function rimFrame(d0, S, shown = null) {
  let q = 0;
  for (let k = 1; k < S.length; k++) if ((!shown || shown[k]) && S[k] > q) q = S[k];
  return [d0[0] * (1 - q), d0[1] * (1 - q), (1 - q) * d0[2] + q, q];
}

/** What a copy does on its way out of its parent, in words, by the kind of its motion (a turn names its point). */
export const MOTION_WORDS = Object.freeze({
  translation: 'a slide along its axis',
  parabolic: 'slides round the cusp ∞',
  reflection: 'turns over its mirror, under the paper',
  glide: 'a glide: turns over its axis while it slides',
});
/**
 * The words for what acts at tau: the first layer names its motion, the later ones their number. '' when nothing moves.
 *   motionOf(ph)   the motion of a phase of the first layer;   words: as MOTION_WORDS
 */
export function phaseCaption(plan, tau, motionOf, words) {
  const ph = plan.phases.find((p) => tau > p.t0 && tau <= p.t1);
  if (!ph) return '';
  if (ph.layer > 1) return `layer ${ph.layer} of ${plan.layers}`;
  const m = motionOf(ph);
  if (m.kind !== 'rotation') return words[m.kind];
  const order = Math.round((2 * Math.PI) / Math.abs(m.angle));
  return order === 2 ? 'a half-turn about the cone point 2' : `turns by ±2π/${order} about the cone point ${order}`;
}
export const planCaption = (plan, tau) => (tau > 0 && tau < plan.T ? phaseCaption(plan, tau, (ph) => plan.D.edges[ph.edge].motion, MOTION_WORDS) : '');
