// skin-twin.js — the sheet a hyperbolic surface wears where its own unfolding has none that lies on its figure. Pure: no DOM, no WebGL.
//
// His ask of Wed 23 Dec 2026, typed: "o∗642 has no unfolding, so also check the completeness of the unfolding functionality and fill in the cases which are
// missing." Unfold's tile is a cell and its mirror image, and a mirror whose corners read differently in the two directions has no axis to double a cell
// along; and a pillow of many points of a high order has a tile that reaches too far for the search that makes it. But a sheet that only lies on the figure
// cares how many ends the surface has and of what kind, and not what their orders are: where each of its points lies in the pattern is told by the surface's
// own pairs of pants (skin-map.js). So the sheet is made for the surface as it stands, from a cell with a corner for each of its ends: a look-alike's.
//
// A mirror with m corners is parted at two places opposite each other, q and p, so that as many corners stand on the one half as on the other: a corner of the
// cell is then one corner of the surface on the one leaf and another on the other. Any corner or any middle of a side may be q; the one is taken at which the
// surface's own seams meet the mirror with the least lean (skin-map.js, partCrown): at home that is the middle of its longest side.
//
//   twinSheet(home, pose, rest) -> in steps (in-steps.js), { scene, pos, rails, stand } | null     home: the surface as it opens; pose: the page's figure of it; stand: skin-ball.js, ballSheet
//
// The figure is a ball (skin-ball.js), a plate with a cone point or a cusp on it, or a tube; of the last two the ways onto the figure are Unfold's own
// (unfold-lead-hyp.js, conedPlan and sleevePlan), asked with this cell.

import { apply, form, unit } from './vendor/folding/hyperbolic/h2.js';
import { makeWorld } from './unfold-handle-cell.js';
import { conedPlan, sleevePlan } from './unfold-lead-hyp.js';
import { plateLaw } from './gl3-mesh.js';
import { plateSheet } from './open-end.js';
import { wrapPi } from './unfold-cell.js';
import { cross3 as cross, dot3 as dot } from './gl-math.js';
import { createRest } from './in-steps.js';
import { cornerSpots } from './rim.js';
import { TIP_MOUTH, ballSheet, cellMesh, readCell, rimLines } from './skin-ball.js';
import { frontOf, partCrown, ringOf, skinMap } from './skin-map.js';

/** The order of a corner of the cell that is a corner of the order a on the one leaf and of the order b on the other: its angle is the mean of the two, so that the cell is as large as the surface's own. */
const between = (a, b) => (a === b ? a : 2 / (1 / a + 1 / b));

/**
 * The ways to part a crown in two halves, each { q, p, one, two, cost }, the best first: q and p the crown's corners there (null: the middle of a side), one and
 * two the corners from q to p, on the front of the surface's own pairs of pants and on its back. A corner at infinity stands only opposite another, for the
 * sheet has a needle there.
 */
export function partings(ring, H, orderOf) {
  const { m } = ring, out = [], k = (j) => ring.around(j).k;
  for (let j = -m; j < m; j++) for (const atCorner of [true, false]) {
    const r = Math.floor((m - (atCorner ? 1 : 0)) / 2), end = m - (atCorner ? 1 : 0) - 2 * r, q = atCorner ? k(j) : null, p = end ? k(j + r + 1) : null;
    const one = Array.from({ length: r }, (_, n) => k(j + 1 + n)), two = Array.from({ length: r }, (_, n) => k(j + m - (atCorner ? 1 : 0) - n)), of = (list) => list.map(orderOf);
    if (one.some((x, n) => (orderOf(x) === Infinity) !== (orderOf(two[n]) === Infinity))) continue;
    const parted = partCrown(ring, H, { q: atCorner ? orderOf(q) : 0, p: end ? orderOf(p) : 0, halves: [of(one), of(two)] }, j);
    if (parted) out.push({ q, p, one, two, cost: parted.cost });
  }
  return out.sort((a, b) => a.cost - b.cost);
}

/** What the cell has to have for the surface: its parts (unfold-handle-cell.js, makeWorld), how each of its mirrors is parted (null for one with no corner), and the names of its ends; null for a surface with an end that is none of these. */
function partsOf(home, front) {
  const { st, geo } = home, orderOf = (k) => st.corners[k], parts = { handles: 0, cones: [], funnels: 0, mirrors: [], axes: [] }, ways = [], names = [];
  // (the cell lists its ends in one order: handles, cone points, funnels, mirrors; and so does the front of a surface as it opens, from one of them on)
  const n = front.ends.length, stageOf = (i) => ({ cuff: 0, point: 1, open: 2, mirror: 3, crown: 3 })[front.ends[((i % n) + n) % n].kind], start = front.ends.findIndex((_, i) => stageOf(i) < stageOf(i - 1));
  let stage = 0;
  for (let i = 0; i < n; i++) {
    const e = front.ends[(Math.max(0, start) + i) % n], now = stageOf(Math.max(0, start) + i);
    if (now === undefined || now < stage) return null;
    stage = now;
    names.push(e.kind === 'point' ? { f: e.f } : e.kind === 'cuff' ? { c: e.c, s: e.s } : { c: e.kind === 'crown' ? st.crowns[front.patches[e.q].crown].neck : e.c });
    if (e.kind === 'cuff') parts.handles += e.s ? 0 : 1;
    if (e.kind === 'point') { if (e.f !== parts.cones.length) return null; parts.cones.push(e.order); }
    if (e.kind === 'open') parts.funnels++;
    if (e.kind === 'mirror') { parts.mirrors.push([]); parts.axes.push({ q: 2, p: 2, side: [] }); ways.push(null); }
    if (e.kind === 'crown') {
      const { y, crown } = front.patches[e.q], way = partings(ringOf(st, geo, y, crown), geo.hex[y], orderOf)[0], twice = (x) => (x === null ? 2 : 2 * orderOf(x));
      if (!way) return null;
      parts.mirrors.push(st.crowns[crown].corners.map(orderOf));
      parts.axes.push({ q: twice(way.q), p: twice(way.p), side: way.one.map((x, n) => between(orderOf(x), orderOf(way.two[n]))) });
      ways.push({ ...way, crown, first: Math.min(...st.crowns[crown].corners) });
    }
  }
  return { parts, ways, names };
}

/** The sheet on a ball. Round the figure's crown its corners come the other way than along the front, so that the half toward the eye is the back of the pairs of pants, and the cell, behind, their front: with a crown and without, for a Twist to turn every print the same way. */
function* onBall(W, pose, names, ways, rest, patterns) {
  const sheet = yield* ballSheet(pose, W, names, ways.map((w) => w && [w.q, ...w.two, w.p].map((x) => (x === null ? null : x - w.first))), rest, patterns);
  return sheet && { ...sheet, flip: 0, halves: ways.map((w) => w && [w.one, w.two]) };
}

/** Every turn that brings the corners round a mouth onto the rim's, { turn, order } both; null for a mouth with none, which may stand any way. */
function turnsOnto(corners, marks) {
  if (!corners.length || marks.length !== corners.length) return marks.length === corners.length ? null : [];
  return marks.map((k) => wrapPi(k.turn - corners[0].turn)).filter((turn) => corners.every((c) => marks.some((k) => k.order === c.order && Math.abs(wrapPi(k.turn - c.turn - turn)) < 1e-6)));
}
/**
 * How far each mouth of a tube has to turn for its corners to come on the rim's (as unfold-cell.js has it, ontoRims), the two as nearly alike as can be: by what the one turns farther
 * than the other the print is sheared all the way down the tube, and a turn of the whole tube is none. An Unfold that starts from the paper asks that each turn little instead.
 */
function alike(upper, lower, high, low) {
  const marks = (r) => (r ? r.rim.orders.map((order, i) => ({ turn: r.rim.mid(i), order })) : []);
  const ups = turnsOnto(upper, marks(high)), lows = turnsOnto(lower.map((c) => ({ turn: Math.PI - c.turn, order: c.order })), marks(low));
  let best = null;
  for (const up of ups || lows || [0]) for (const lo of lows || [up]) {
    const shear = wrapPi(lo - up), most = Math.max(Math.abs(up), Math.abs(up + shear));
    if (!best || Math.abs(shear) < Math.abs(best.shear) - 1e-6 || (Math.abs(shear) < Math.abs(best.shear) + 1e-6 && most < best.most - 1e-9)) best = { up, low: up + shear, most, shear };
  }
  return best;
}

/**
 * The sheet on a plate or on a tube, by the plans that Unfold has for them. A plan finds which corner goes on which by their orders: here each corner of the
 * cell has a number for its order, and the two corners of the figure that stand there on the two leaves the same one.
 */
function* byPlan(W, pose, ways, orderOf, rest, patterns) {
  const p = pose.pieces[0], signs = new Map(), signOf = (r, x) => 1000 + 50 * r + x;
  ways.forEach((w, r) => { if (w) [w.q, ...w.one, w.p].forEach((x, i) => { for (const c of [x, i && i <= w.two.length ? w.two[i - 1] : null]) if (c !== null) signs.set(c, orderOf(c) === Infinity ? Infinity : signOf(r, i)); }); });
  const M = W.mirrors, cornerSign = (s) => { const r = M.findIndex((x) => s >= x.firstSide && s <= x.lastSide + 1), i = s - M[r].firstSide, w = ways[r], c = i === 0 ? w.q : i > w.one.length ? w.p : w.one[i - 1]; return signs.get(c); };
  const { read, H, cusps, tips } = readCell(W, cornerSign, p.tube ? TIP_MOUTH : 1);
  yield* rest();
  const mesh = cellMesh(W, [...cusps, ...tips], patterns), n = mesh.n, pos = new Float32Array(3 * n);
  yield* rest();
  for (let v = 0; v < n; v++) { const c = 1 / (1 + mesh.U[3 * v + 2]); pos[3 * v] = c * mesh.U[3 * v]; pos[3 * v + 1] = c * mesh.U[3 * v + 1]; }
  // (the page's tube has the crowns in the order the surface lists them, whichever of them the front comes to first)
  const [first, second] = ways.filter(Boolean).sort((a, b) => a.crown - b.crown), signed = (w, list) => (w ? list.map((_, i) => signs.get(w.first + i)) : list);
  const q = p.plate ? { ...p, plate: { ...p.plate, cornerPts: p.plate.cornerPts.map((c) => ({ ...c, order: signs.get(c.idx) })) } } : { ...p, tube: { ...p.tube, corners: signed(first, p.tube.corners || []), corners2: signed(second, p.tube.corners2 || []) } };
  const asked = { n, pos, hyp: H }, posed = { ...pose, pieces: [q] }, plan = p.plate ? conedPlan(asked, posed, { U: [-1, 0, 0], V: [0, 0, 1], N: [0, 1, 0] }, heightOf(p.plate)) : sleevePlan(asked, posed, { onto: alike });
  if (!plan) return null;
  yield* rest();
  const start = plan.make(), out = [0, 0, 0], onLeaf = (u, side) => { const c = 1 / (1 + u[2]); start(c * u[0], c * u[1], 0, side, out); return out.slice(); };
  // (the cell goes behind, as on a ball; and a plan may have turned the tube half round)
  let ahead = 0;
  for (let v = 0; p.tube && v < n; v += 8) { const u = [mesh.U[3 * v], mesh.U[3 * v + 1], mesh.U[3 * v + 2]]; ahead += onLeaf(u, 1)[1] - onLeaf(u, -1)[1]; }
  const side = ahead > 0 ? -1 : 1, stand = (u, piece) => onLeaf(u, piece ? -side : side), at = new Float32Array(3 * n);
  for (let v = 0; v < n; v++) { if (!(v & 63)) yield* rest(); at.set(stand([mesh.U[3 * v], mesh.U[3 * v + 1], mesh.U[3 * v + 2]], mesh.piece[v]), 3 * v); }
  // which of the two stands on which leaf: the nearer
  const spots = cornerSpots(p, true), nearest = (P, among) => among.reduce((best, c) => { const s = spots.find((x) => x.idx === c), d = s ? Math.hypot(s.at[0] - P[0], s.at[1] - P[1], s.at[2] - P[2]) : Infinity; return !best || d < best.d ? { c, d } : best; }, null).c;
  const halves = ways.map((w, r) => w && [0, 1].map((leaf) => w.one.map((x, i) => nearest(stand(cornerAt(W, M[r].firstSide + 1 + i), leaf), [x, w.two[i]]))));
  // which half of the surface the cell goes on, where no corner says it: the one that has the print turned as on every other figure, a Twist too
  let outward = 0;
  for (let t = 0; t < mesh.tri.length; t += 3) { const [a, b, c] = [0, 1, 2].map((i) => [0, 1, 2].map((j) => at[3 * mesh.tri[t + i] + j] - pose.centre[j])); outward += dot(a, cross(b, c)); }
  return { scene: { n, hyp: { mesh, handle: { W } }, M: { xy: mesh.uv, tri: mesh.tri } }, pos: at, rails: rimLines(W, mesh, at), folds: p.plate && read ? raysOf(W, read) : [], stand, spikes: thorns(p), flip: outward > 0 === ccw(mesh) ? 1 : 0, halves };
}
/**
 * How high the page's plate stands over (u, v), by its own law (gl3-mesh.js, plateLaw): the stage's mesh of it has 24 rows, and between them a sheet with others would lie on flats. Null where its cone
 * point is not at its middle: that one's thorn is a mesh of its own.
 */
function heightOf(pl) {
  const [cone] = pl.interiorCones || [], ring = pl.contour, n = ring && ring.length;
  if (!cone || pl.interiorCones.length > 1 || Math.hypot(cone.u, cone.v) > 1e-4 || pl.round || pl.hemisphere || (pl.halfFunnels || []).length) return null;
  const open = pl.horns && pl.horns.length, law = plateLaw(pl, ring, open ? plateSheet(pl) : null, cone);
  if (open) return (u, v) => law(u, v, 0).h;
  /** The share of the way out to the contour: the ray through the point meets it on the side j. */
  const past = (j, u, v) => ring[j].u * v - ring[j].v * u, way = Math.sign(ring.reduce((sum, q, j) => sum + past(j, ring[(j + 1) % n].u, ring[(j + 1) % n].v), 0));
  let j = 0;
  return (u, v) => {
    if (Math.hypot(u, v) < 1e-9) return law(u, v, 0).h;
    // (the points asked for lie near one another, and so does the side: from the last one on)
    for (let i = 0; i < n && !(way * past(j, u, v) >= 0 && way * past((j + 1) % n, u, v) <= 0 && ring[j].u * u + ring[j].v * v > 0); i++) j = (j + 1) % n;
    const a = ring[j], b = ring[(j + 1) % n], du = b.u - a.u, dv = b.v - a.v;
    return law(u, v, Math.min(1, Math.max(0, (u * dv - v * du) / (a.u * dv - a.v * du)))).h;
  };
}
/** The thorns of a plate, each with how far up it a point of the figure is (skin-ball.js, spikesOn). */
const thorns = (p) => ((p.plate && p.plate.interiorCones) || []).map(({ u, v, r0 }) => ({ up: ([x, , z]) => Math.max(-0.5, 1 - Math.hypot(p.c[0] - x - u, z - p.c[2] - v) / r0) }));
/** A plate is laid by the rays from its cone point to its rim (conedPlan), and beside one that ends in a corner of the rim the way over the plate turns: these rays, as lines of the cell. The sheet is to have edges along them, and none across. */
function raysOf(W, read) {
  const { verts, ideal, xi } = W.cell, s = W.sides.findIndex((sd) => sd.cone >= 0), eye = ideal[s] ? xi[s] : verts[s], [{ firstSide, lastSide }] = W.mirrors, ends = [];
  for (let i = firstSide; i <= lastSide; i++) { if (i > firstSide) ends.push(read.sides[i].va); if (i < lastSide) ends.push(read.sides[i].vb); }
  return ends.map((P) => { const [a, b, c] = cross(eye, P); return unit([a, b, -c]); }).filter((l, i, all) => !all.slice(0, i).some((x) => Math.abs(form(x, l)) > 1 - 1e-9));
}
/** Does the cell's own leaf run counter-clockwise in its mesh? */
const ccw = ({ tri, U, piece }) => { for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]].map((v) => [U[3 * v], U[3 * v + 1], U[3 * v + 2]]), s = dot(a, cross(b, c)); if (!piece[tri[t]] && !piece[tri[t + 1]] && !piece[tri[t + 2]] && Math.abs(s) > 1e-6) return s > 0; } return true; };
/** The cell's corner s, or a point well down the needle that ends there. */
const cornerAt = ({ cell }, s) => cell.verts[s % cell.k];

/** Has the surface a front with something in it, for a sheet to lie on? (22f has none: two points of order 2 and a waist; nor has a tube without a corner) */
export function hasFront(home) {
  const front = frontOf(home);
  return !!front && front.patches.some(({ y, crown }) => crown >= 0 || !home.geo.hex[y].flat);
}
/** The sheet of a surface made for it, from a cell with as many corners as it has ends. */
export function* twinSheet(home, pose, rest = createRest()) {
  const front = frontOf(home), p = pose.pieces.length === 1 ? pose.pieces[0] : null, had = front && p && partsOf(home, front);
  if (!had) return null;
  yield* rest();
  const { parts, ways, names } = had, orderOf = (k) => home.st.corners[k], W = makeWorld('twin', parts);
  if (!W || W.sides.some((s, i) => !(form([0, 0, 1], W.cell.normals[i]) > 0))) return null;
  yield* rest();
  const read = ({ q, p }, halves, as) => ({ q: q === null ? as(null) : as(q), p: p === null ? as(null) : as(p), halves: halves.map((list) => list.map(as)) });
  /** What the cell stands for (skin-map.js, cellOf), its own leaf on the half `flip` of the surface, the corners of its mirrors on the two leaves as `halves` has them. */
  const toldOf = (flip, halves) => ({ points: parts.cones, flip, crowns: new Map(W.mirrors.flatMap((M, r) => (ways[r] ? [[M.firstSide, { ...read(ways[r], halves[r], (k) => (k === null ? 0 : orderOf(k))), named: read(ways[r], halves[r], (k) => k) }]] : []))) });
  // (for an end without end, how the pattern lies in it, which the sheet has to know as it is made. How a plate or a tube has the surface's halves on its two leaves is seen only then: every way that may be)
  const patterns = [];
  for (const [flip, over] of !W.cell.hasIdeal ? [] : p.shape ? [[0, 0], [0, 1], [1, 0], [1, 1]] : [[0, 0]]) {
    const map = skinMap(home, { hyp: { mesh: W, handle: { W } }, told: toldOf(flip, ways.map((w) => w && (over ? [w.two, w.one] : [w.one, w.two]))) });
    if (map) patterns.push(map.place);
    yield* rest();
  }
  const sheet = p.shape ? (p.plate || p.tube ? yield* byPlan(W, pose, ways, orderOf, rest, patterns) : null) : yield* onBall(W, pose, names, ways, rest, patterns);
  if (!sheet || !sheet.pos.every(Number.isFinite)) return null;
  // (its cone points, as Unfold's own scenes list theirs: where each is on the flat tile, and its number)
  sheet.scene.cones = W.sides.flatMap((x, s) => (x.cone >= 0 ? [{ q: apply(W.A, W.cell.verts[s % W.cell.k]), order: parts.cones[x.cone], cls: x.cone }] : []));
  sheet.scene.told = toldOf(sheet.flip, sheet.halves);
  return sheet;
}
