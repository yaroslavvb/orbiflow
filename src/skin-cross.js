// skin-cross.js — the painted figure of a hyperbolic surface with a cross-cap and anything else beside it: cones, mirrors, handles, funnels, cusps.
// Pure: no DOM, no WebGL.
//
// His ask of Wed 23 Dec 2026, 23:08: "I just noticed that o∗642 has no unfolding, so also check the completeness of the unfolding functionality and fill in
// the cases which are missing." These surfaces had a figure with no print on it.
//
// The sheet is made of two parts. Its body (skin-caps.js) is a front and a back, each a polygon with the surface's ends for its sides, a cross-cap one of them: Unfold itself opens a
// cross-cap among cones another way, along a line from cone to cone, and that tile is no polygon and its mirror image. A mirror with corners is a ring of its own on
// the body (skin-crown.js). So the body is that of the surface with plain mirrors, and any corners go. Where there is nothing but one such mirror
// and one cross-cap, the page draws a Möbius band, and the band is all ring.
//
// Each patch of the sheet is laid on the pattern by itself, and then all of it is made even at once (skin-relax.js).
//
//   crossKeyOf(model)             the name of the sheet of such a surface, or null for every other surface
//   crossSheet(model, tools)      the sheet, as skin-sheet.js keeps it for a surface, or null
//   crossPlaces(model, sheet, …)  where its points lie in the pattern: { mesh, P, from }, or null
// (Both are made in steps: in-steps.js)

import { asItStands, placesOf, pointsOn } from './body-places.js';
import { build } from './figure-layout.js';
import { pose } from './figure.js';
import { I3, ORIGIN, apply, dist, footOn, inv, mcross, mdot, mul, toOrigin, unitPt } from './hyp.js';
import { cutsOf, makeModel, piecesOf, sigOf } from './model.js';
import { bandEndsOf, leftAt, openEndsOf } from './rim.js';
import { bodySheet } from './skin-caps.js';
import { bandOn, crownChart, cupOn, rimLines, ringOn } from './skin-crown.js';
import { createSheet } from './skin-cut.js';
import { cellOf, frontOf, skinMap } from './skin-map.js';
import { partedOnCuts } from './skin-lines.js';
import { createRelaxer, turnedOver } from './skin-relax.js';
import { carried, twinsOf } from './skin-shown.js';
import { geometry, keyOf } from './tree.js';
import { hypUnfoldKey } from './unfold-hyp.js';
import { canUnfold } from './unfold.js';

/** An edge of the sheet is no longer than this in the pattern, where halving it twice can see to that (skin-sheet.js, LONGEST). */
const LONGEST = 0.2;

/** An edge of the sheet runs no farther than this under the figure, as a share of its size: about the foot of a cross-cap the sheet starts with few points, and there it was flat, and shone as a pane of glass. */
const UNDER = 0.002;

/** Less than this left to see of a point (rim.js, leftAt), and it is gone. */
const GONE = 1e-3;

/** Two neighbours that stand closer than this on the figure, as a share of its size (a tenth of a dot on a screen), are one point; but not where they lie farther apart in the pattern than that, as they do round a needle. */
const SPOT = 1e-4, SAME = 0.05;

/** Less than this share of a print turned over is no dot on the screen; and from the other on it is as much as anyone would see (loosened). */
const SPECK = 1e-6, MUCH = 1e-3;

/** So many points are laid in the pattern before the page may have a picture. */
const AT_ONCE = 6000;

const plainSig = (sig) => ({ ...sig, mirrors: sig.mirrors.map(() => []) });

const keys = new WeakMap();
/** The surfaces that this is for: hyperbolic, a cross-cap, and beside it a cone point, a mirror, a handle or a funnel. (Cross-caps alone are Unfold's sheet as it is, and stay so.) */
export function crossKeyOf(m) {
  if (!m || m.kind !== 'H' || m.st.elementary || !m.st.X || !(m.st.orders.length || m.st.H || m.st.B)) return null;
  if (keys.has(m.st)) return keys.get(m.st);
  const sig = sigOf(m), band = isBand(m), body = band ? 'band' : hypUnfoldKey(plainSig(sig));
  keys.set(m.st, body && (band || canUnfold(body)) ? `cross ${body} ${JSON.stringify([sig.orders, sig.mirrors])}` : null);
  return keys.get(m.st);
}
/** One mirror with corners and one cross-cap, and nothing else: the page's figure is a band. */
const isBand = ({ st }) => st.X === 1 && st.B === 1 && !st.orders.length && !st.H && !st.F && st.crowns.length === 1 && st.crowns[0].corners.length > 0;

/**
 * The surface with a plain mirror for every crown: { body (a model, as far as skinMap asks), at (for each of its pairs of pants the surface's), from (carries the body's home frame to the surface's) }.
 * Its pairs of pants, its cuts and their Lengths and Twists are the surface's own. What lies beyond a crown's neck is taken off, and the neck is the mirror.
 */
function bodyOf({ st, geo }) {
  const gone = new Set(), cuts = { ...st.cuts };
  st.crowns.forEach(({ neck, corners }, k) => {
    if (!corners.length) return;
    const walk = [st.pants.findIndex((p) => p[0].c === neck && p[1].twin)];
    for (let y; (y = walk.pop()) !== undefined;) { if (y < 0 || gone.has(y)) continue; gone.add(y); for (const e of st.pants[y]) if (e.c !== undefined && e.c !== neck) for (const s of geo.sides[e.c]) walk.push(s.y); }
    const { crown, ...cut } = cuts[neck];
    cuts[neck] = { ...cut, mir: k, tw: 0 };
  });
  const at = st.pants.map((_, y) => y).filter((y) => !gone.has(y)), root = Math.max(0, at.indexOf(st.root)), view = geo.M[at[root]];
  const own = { ...st, pants: at.map((y) => st.pants[y]), cuts, corners: [], crowns: [], root, view };
  return { body: { kind: 'H', st: own, geo: geometry(own) }, at, from: mul(inv(st.view), view) };
}
/** What each end of that surface's front is known by, however it is cut: a cone point's number, a mirror's, a funnel's, a cross-cap's; a handle's by its cut. */
const tagOf = ({ st: { cuts } }) => ({ kind, f, c, s }) => (kind === 'point' ? f : kind === 'cuff' ? c + '/' + s : cuts[c].cross ?? cuts[c].mir);

/**
 * The sheet of the surface on the page's own figure of it at home, as skin-sheet.js has the others: { cross: true, scene, home, pose, pos, centre, radius, rails, seams, ends, featOf }, and of its body what skin-caps.js tells
 * beside: onto, tagAt, crowns (each with its `shape`, skin-crown.js). joined(lines): lines end to end, as few as they make.
 */
export function* crossSheet(model, { joined }) {
  const m = makeModel(sigOf(model)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, P = pose(build(view), view);
  const sheet = { cross: true, home: m, pose: P, centre: P.centre, radius: P.radius };
  if (isBand(m)) {
    const shape = bandOn(P.pieces[0]);
    return { ...sheet, scene: null, pos: null, shape, featOf: () => undefined, rails: joined(rimLines(shape)), seams: [], ends: bandEndsOf(P.pieces[0]) };
  }
  yield;
  const { body } = bodyOf(m), front = frontOf(body), on = front && (yield* bodySheet(front.ends, tagOf(body), P));
  if (!on) return null;
  yield;
  const crowns = on.crowns.map(({ s, end }) => ({ s, shape: cupOn(P.pieces[0], end) }));
  return { ...sheet, ...on, crowns, featOf: (cls) => ({ f: on.tagAt({ kind: 'point', cls }) }), rails: [...on.rails, ...crowns.flatMap(({ shape }) => joined(rimLines(shape)))], ends: openEndsOf(P) };
}

// ---- how the body's sheet is sewn ---------------------------------------------------------------------------------------

/** The rim of a list of triangles: the edges that only one of them has, { a, b } as it runs round, and which leaf of the fold the triangle is on. */
function rimOf(tri, n, leafOf) {
  const once = new Map();
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); once.set(key, once.has(key) ? null : { a, b, leaf: leafOf(tri[t], tri[t + 1], tri[t + 2]) }); }
  return [...once.values()].filter(Boolean);
}

/**
 * What is sewn to what on a book's sheet (unfold-handle.js): a cell and its mirror image over the hinge, so two leaves. -> { sewn, mirrors, crossed, creases, still, feet }.
 * Over a seam the two leaves meet point for point. A handle's cuff meets the other one of the same handle on the same leaf, where the figure has them in one place. A cross-cap's side meets the other leaf's
 * the other way along: what stands s from its one end there, stands s from the other end here. crossed: the points of each cross-cap's line; creases: those of every other line of the pattern that the sheet is folded or
 * sewn along, the seams, the hinge and the waists of its handles. feet: by the cell's side, each mirror's two edges, from the corner before it to the one after. (rim: the sheet's, as rimOf has it, where it is known.)
 */
export function sewnOf({ U, piece, pos, tri }, scene, rim = null) {
  const { cell } = scene.hyp.handle.W, { sides, normals: N } = cell, k = sides.length, n = piece.length, hinge = cell.hinge, uAt = (i) => U.subarray(3 * i, 3 * i + 3);
  const off = (i, s) => Math.abs(mdot(uAt(i), N[s])) / U[3 * i + 2];
  /** Which leaf a triangle is on: a point of the hinge is listed with one of the two, and the corner farthest from it tells. */
  const leafOf = (a, b, c) => piece[[a, b, c].reduce((x, y) => (off(y, hinge) > off(x, hinge) ? y : x))];
  /** The side of the cell that the edge from a to b lies on, −1: none. (The points of Unfold's mesh are told to some seven digits.) */
  const sideOf = (a, b) => { let least = 1e-6, at = -1; for (let j = 0; j < k; j++) { const d = Math.max(off(a, j), off(b, j)); if (d < least) { least = d; at = j; } } return at; };
  const groups = new Map(), still = new Set(), sewn = [], mirrors = [], crossed = [], creases = [], feet = new Map();
  for (const e of rim || rimOf(tri, n, leafOf)) {
    const s = sideOf(e.a, e.b), key = s + '/' + e.leaf;
    if (s < 0) { still.add(e.a); still.add(e.b); continue; }
    if (!groups.has(key)) groups.set(key, { s, leaf: e.leaf, type: sides[s].type, unit: sides[s].unit, edges: [] });
    groups.get(key).edges.push(e);
  }
  const end = (s, t) => { const c = mcross(N[s], N[t]); return unitPt(c[2] < 0 ? [-c[0], -c[1], -c[2]] : c); };
  /** How far along the side s a place of the cell is: told in lengths, for toward a point at infinity all places of a flat picture run together. */
  const along = (s) => { const way = mcross(N[s], footOn(ORIGIN, N[s])); return (u) => Math.asinh(mdot(u, way)); };
  /** The points of two edges of the sheet, each once, and which of the second is at the same mark as one of the first: the nearest, and no farther off than `off`. apart(m, m2): how far two marks are. */
  const sew = (p, q, mark, other, apart, off) => {
    const all = [...new Set(q.edges.flatMap((e) => [e.a, e.b]))].map((i) => [i, other(i)]), near = new Map(), a = [], b = [], seen = new Set();
    const find = (i) => { if (!near.has(i)) { const m = mark(i); let best = off, at; for (const [j, x] of all) { const d = apart(m, x); if (d < best) { best = d; at = j; } } near.set(i, at); } return near.get(i); };
    let turn = 0;
    for (const e of p.edges) {
      const x = find(e.a), y = find(e.b);
      if (x === undefined || y === undefined) { still.add(e.a); still.add(e.b); continue; }
      // (two edges that run the same way along are sewn with the other hand)
      if (!turn) { const f = q.edges.find((g) => (g.a === x && g.b === y) || (g.a === y && g.b === x)); if (f) turn = f.a === x ? -1 : 1; }
      for (const [i, j] of [[e.a, x], [e.b, y]]) if (!seen.has(i)) { seen.add(i); a.push(i); b.push(j); }
    }
    if (a.length > 1) sewn.push({ a, b, turn: turn || 1, s: p.s });
  };
  /** The points of a side, each once, in the order that they have along it. */
  const inTurn = (g, at) => [...new Set(g.edges.flatMap((e) => [e.a, e.b]))].sort((i, j) => at(i) - at(j));
  const onLine = (x, y) => Math.abs(x - y), spot = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], inSpace = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), none = { edges: [] };
  for (const g of groups.values()) {
    const { s, leaf, type } = g;
    const far = along(s), at = (i) => far(uAt(i));
    if (type === 'mirror') {
      const points = [...new Set(g.edges.flatMap((e) => [e.a, e.b]))], way = far(end((s + k - 1) % k, s)) < far(end(s, (s + 1) % k)) ? 1 : -1;
      mirrors.push({ s, points });
      if (!feet.has(s)) feet.set(s, []);
      feet.get(s)[leaf] = { points: points.slice().sort((i, j) => way * (at(i) - at(j))), along: way * (at(g.edges[0].b) - at(g.edges[0].a)) > 0 ? 1 : -1 };
    } else if (type === 'cuff') {
      const o = [...groups.values()].find((h) => h.type === 'cuff' && h.s > s && h.unit === g.unit && h.leaf === leaf);
      if (o) { creases.push(inTurn(g, at)); sew(g, o, spot, spot, inSpace, 1e-4); }
    } else if (type === 'cross') {
      if (leaf) continue;
      const both = far(end((s + k - 1) % k, s)) + far(end(s, (s + 1) % k));
      crossed.push(inTurn(g, at));
      sew(g, groups.get(s + '/1') || none, (i) => both - at(i), at, onLine, 1e-6);
    } else if (type === 'open') for (const e of g.edges) { still.add(e.a); still.add(e.b); }
    else if (!leaf) { creases.push(inTurn(g, at)); sew(g, groups.get(s + '/1') || none, at, at, onLine, 1e-6); }
  }
  // (the hinge is no side with a rim: the leaves hang together there, and its points have triangles of both)
  const leaves = new Uint8Array(n), far = along(hinge);
  for (let t = 0; t < tri.length; t += 3) { const l = 1 << leafOf(tri[t], tri[t + 1], tri[t + 2]); for (let q = 0; q < 3; q++) leaves[tri[t + q]] |= l; }
  creases.push(Array.from(leaves.keys()).filter((i) => leaves[i] === 3).sort((i, j) => far(uAt(i)) - far(uAt(j))));
  return { sewn, mirrors, crossed, creases, still, feet };
}

// ---- the sheet, whole ---------------------------------------------------------------------------------------------------

/** The ways that the front's ends can go on the cell's, as skinMap keeps one: every turn of the one list on the other, and the other way round, that has the same kinds. */
function waysOf(F, C) {
  const n = F.length, out = [];
  for (const turn of [1, -1]) for (let r = 0; r < n; r++) {
    const at = F.map((_, i) => (((turn * i + r) % n) + n) % n), unit = new Map();
    if (F.every((a, i) => { const b = C[at[i]]; if (a.kind !== b.kind || (a.kind === 'point' && a.order !== b.order)) return false; if (a.kind !== 'cuff') return true; if (!unit.has(a.c)) unit.set(a.c, b.unit); return unit.get(a.c) === b.unit; }) && new Set(unit.values()).size === unit.size) out.push({ at, turn, crowns: F.map(() => null) });
  }
  return out;
}

/** Where the crowns of the surface stand on the body's map: for each { k, s (the cell's side), F (for each leaf, the motion from the neck's own frame to the pattern's home frame) }; null where one of them is not to be told. */
function necksOf(m, { body, at, from }, map) {
  const all = m.st.crowns.flatMap(({ neck, corners }, k) => {
    const e = corners.length ? map.ends.find((x) => x.kind === 'mirror' && x.c === neck) : null, chart = e && crownChart(m, k);
    if (!chart) return [];
    const y = map.patches[e.q].y, { refl } = body.geo.hex[y], over = mul(m.geo.glueOf[at[y] + ':' + e.i], chart.N);
    return [{ k, chart, s: e.to.side, F: map.lifts.slice(0, 2).map(({ back, at: M }) => mul(mul(from, map.frame), mul(back ? mul(M[e.q], refl[(e.i + 1) % 3]) : M[e.q], over))) }];
  });
  return all.length === m.st.crowns.filter(({ corners }) => corners.length).length ? all : null;
}

const placeAt = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
/** Neighbours on the sheet that stand in one place on the figure, and in one place in the pattern as it is laid there (P: the body's; where a cross-cap begins there are four or more such pairs): [[i, j]]. Of the points in `still` none is asked. */
function spotsOf(pos, tri, still, size, P) {
  const out = [], n = P.length / 3;
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = tri[t + k], j = tri[t + ((k + 1) % 3)];
    if (i < n && j < n && !still.has(i) && !still.has(j) && Math.hypot(pos[3 * i] - pos[3 * j], pos[3 * i + 1] - pos[3 * j + 1], pos[3 * i + 2] - pos[3 * j + 2]) < SPOT * size && dist(placeAt(P, i), placeAt(P, j)) < SAME) out.push([i, j]);
  }
  return out;
}

const uOf = (p) => Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, p[0] / p[2])));
/** For each leaf of the body: where along a crown's neck its seam A stands, and how far along the foot has gone at the angle s of the ring. */
function halvesOf(neck, ring, feet, P) {
  return [0, 1].map((h) => {
    const back = inv(neck.F[h]), u = feet[h].points.map((i) => uOf(apply(back, placeAt(P, i)))), s = ring.footAt[h];
    return { F: neck.F[h], u: u[0], end: u[u.length - 1], along(x) { let j = 0; while (j + 2 < s.length && s[j + 1] < x) j++; return u[j] - u[0] + Math.max(0, Math.min(1, (x - s[j]) / Math.max(1e-12, s[j + 1] - s[j]))) * (u[j + 1] - u[j]); } };
  });
}

/**
 * What the sheet of a band is made of: { pos, tri, relaxer, piece, lay }. A band is laid in the pattern as its ring has it, at every state anew, and is not made even: lay(m) -> { places, home } for the surface m, as placesOf
 * (body-map.js) gives them, in the frame of the crown's neck, which is the line along the band's middle.
 * It is so narrow for all that the pattern has across it that the print is drawn out many times along it; there the middle of its neighbours takes a point farther still from where it belongs, and with corners enough and
 * short Lengths the slivers of the mesh turned over, in shards along the rim. Laid, no triangle ever turns over, and the print is drawn out half as much (seen by a reader on ∗22222×, Thu 24 Dec 2026).
 * But by the mouth of an open end what is laid so has a bend all the way from the rim to the middle line, where the pattern's own rim turns up to the corner. So the band with one corner, at infinity, has its places at rest on the
 * surface as it opens, as the other crowns that have one (skin-mouth.js); and from there they go with the laid ones, each with the triangle that it is in. (With a second corner that turned over up to a tenth of the print along the slider,
 * and with less of the way to where they rest the bend was as it was: those are as they were laid.)
 */
function* bandMesh({ shape }, m) {
  const ring = ringOn(shape), chart = crownChart(m, 0), ways = chart ? [1, -1].map((dir) => ring.fit(chart, 0, dir)).filter(Boolean) : [], fit = ways.find((w) => w.own) || ways[0];
  if (!fit) return null;
  yield;
  const pos = Float32Array.from(ring.pos), tri = Uint16Array.from(ring.tri), piece = ring.points.map((p) => p.h), n = piece.length, relaxer = yield* createRelaxer({ pos, tri, sewn: ring.sewn, mirrors: ring.sides.map((s) => s.points), still: ring.still });
  const laid = (chart) => ring.places(chart, fit, I3, null, new Float64Array(3 * n), 0);
  let rested = (places) => places;
  if (shape.rim.far.length === 1 && shape.rim.far[0]) {
    yield;
    const P = laid(chart), Q = yield* relaxer.settleSmall(P);
    yield;
    rested = carried({ tri, twin: twinsOf(tri, n), piece, crown: new Uint8Array(tri.length / 3) }, P, ring.sewn, Q);
  }
  return { pos, tri, relaxer, piece, lay(m) { const c = crownChart(m, 0); return c && { places: rested(laid(c)), home: mul(inv(m.st.view), mul(m.geo.M[c.y], c.N)) }; } };
}

/**
 * The same for all others: the body's sheet, cut finer for its map, and a ring on it for each crown. Of the ways its ends can go on the cell's (a mirror with corners on the figure's end that has a crown, and a plain one on one
 * that has none), each with the front on the pattern's front and on its back (a surface with a mirror has both hands in its pattern), those come first in which the most ends go on the figure's own of their name; and of
 * all that have as many, the first in which the crowns' corners go on the figure's, each on the one of its own number. Where there is none, the first in which their orders do.
 */
function* bodyMesh(sheet, m) {
  const parts = bodyOf(m), tag = tagOf(parts.body), F = frontOf(parts.body), C = F && cellOf(sheet.scene);
  if (!C || F.ends.length !== C.ends.length) return null;
  const same = (a, b) => (tag(a) === sheet.tagAt(b) ? 1 : 0), first = skinMap(parts.body, sheet.scene, same);
  if (!first) return null;
  const goes = (a, b) => { if (a.kind !== 'mirror') return true; const own = m.st.crowns[tag(a)], on = sheet.crowns.find((x) => x.s === b.side); return own && own.corners.length ? !!on && on.shape.rim.k === own.corners.length : !on; };
  const ways = [first.fit, ...waysOf(F.ends, C.ends)].filter(({ at }) => F.ends.every((a, i) => goes(a, C.ends[at[i]]))).map((as) => ({ as, named: F.ends.reduce((sum, a, i) => sum + same(a, C.ends[as.at[i]]), 0) })).sort((a, b) => b.named - a.named);
  let spare = null, most = 0;
  for (const { as: way, named } of ways) {
    if (spare && named < most) break;
    for (const as of [way, { at: way.at, turn: way.turn, crowns: way.crowns, flip: 1 - (way.flip || 0) }]) {
      const map = as === first.fit ? first : skinMap(parts.body, sheet.scene, same, as), got = map && (yield* ringed(sheet, m, parts, map, as));
      if (got?.own) return yield* got.mesh();
      if (got && !spare) { spare = got; most = named; }
    }
  }
  return spare && (yield* spare.mesh());
}
/** One of those ways: { own: has every corner its own number?, * mesh(): what bodyMesh is to give }; null where the corners do not go on the figure's. */
function* ringed(sheet, m, parts, map, as) {
  const { scene } = sheet, necks = necksOf(m, parts, map);
  if (!necks) return null;
  const cutting = createSheet(scene, sheet.pos, sheet.onto);
  yield;
  cutting.raise(UNDER * sheet.radius);
  yield;
  cutting.refine(map.place, LONGEST);
  yield;
  const cut = cutting.done(), { sewn, mirrors, crossed, creases, still, feet } = sewnOf(cut, scene), body = cut.piece.length, P = new Float64Array(3 * body);
  const u = [0, 0, 0], p = [0, 0, 0], lay = function* (parts, map, P) { const W = mul(parts.from, map.frame); for (let i = 0; i < body; i++) { if (i && !(i % AT_ONCE)) yield; for (let k = 0; k < 3; k++) u[k] = cut.U[3 * i + k]; P.set(apply(W, map.place(u, cut.piece[i], p)), 3 * i); } };
  yield;
  yield* lay(parts, map, P);
  yield;
  // (what has faded at the tip of a cusp's needle stays: the rows that go on there are all in one place on the figure)
  for (let i = 0; i < body; i++) if (leftAt(sheet.ends, [cut.pos[3 * i], cut.pos[3 * i + 1], cut.pos[3 * i + 2]]) < GONE) still.add(i);
  const pos = [cut.pos], tri = Array.from(cut.tri), piece = Array.from(cut.piece), rims = mirrors.filter(({ s }) => !necks.some((x) => x.s === s)).map(({ points }) => points), rings = [];
  let n = body;
  for (const neck of necks) {
    const { shape } = sheet.crowns.find(({ s }) => s === neck.s), foot = feet.get(neck.s), base = n, on = (v) => (v < 0 ? -1 - v : base + v);
    const ring = ringOn(shape, foot.map((f) => f.points.map((i) => ({ i, phi: shape.angle([cut.pos[3 * i], cut.pos[3 * i + 1], cut.pos[3 * i + 2]]) })))), halves = halvesOf(neck, ring, foot, P), fit = ring.fit(neck.chart, halves[0].u, halves[0].end > halves[0].u ? 1 : -1);
    if (!fit) return null;
    // (the ring's triangles run as the body's do, which have the foot on their other side)
    const turned = foot[0].along > 0 ? 1 : 0;
    for (let t = 0; t < ring.tri.length; t += 3) tri.push(on(ring.tri[t]), on(ring.tri[t + 1 + turned]), on(ring.tri[t + 2 - turned]));
    // (its seams go on from the body's)
    ring.sewn.forEach(({ a, b, turn }, x) => { const [f, g] = foot.map((l) => l.points[x ? l.points.length - 1 : 0]), own = { a: a.map(on), b: b.map(on), turn }; if (f !== g) { own.a.unshift(f); own.b.unshift(g); } sewn.push(own); });
    for (const side of ring.sides) rims.push(side.points.map(on));
    for (const v of ring.still) still.add(on(v));
    pos.push(ring.pos); piece.push(...ring.points.map((p) => p.h));
    rings.push({ ring, neck, fit, halves, base });
    n += ring.points.length;
    yield;
  }
  return { own: rings.every(({ fit }) => fit.own), * mesh() {
    const all = new Float32Array(3 * n); { let o = 0; for (const x of pos) { all.set(x, o); o += x.length; } }
    const T = n > 65535 ? Uint32Array.from(tri) : Uint16Array.from(tri), one = spotsOf(all, tri, still, sheet.radius, P);
    yield;
    const relaxer = yield* createRelaxer({ pos: all, tri: T, sewn, mirrors: [...rims, ...crossed], creases, still, one });
    const places = new Float64Array(3 * n);
    places.set(P);
    for (const { ring, neck, fit, halves, base } of rings) ring.places(neck.chart, fit, null, halves, places, base);
    return { pos: all, tri: T, relaxer, piece, P: places };
  } };
}

const rested = new WeakMap();
/**
 * The sheet with its print at rest, for the surface as it opens: { pos, norm, tri, piece, P (where its points lie, about a middle), centre (carries that middle's frame into the pattern's home frame), told (what crossPlaces
 * keeps: the same points in the words of other cuts) }; or of a band { pos, norm, tri, piece, lay }; or null. Made once for a sheet, in steps.
 */
function* atRest(sheet, middleOf, pause) {
  if (rested.has(sheet)) return rested.get(sheet);
  const mesh = yield* (sheet.shape ? bandMesh : bodyMesh)(sheet, sheet.home);
  let out = null;
  yield;
  if (mesh && (mesh.lay || mesh.P.every(Number.isFinite))) {
    const { pos, relaxer, piece, P, lay } = mesh;
    relaxer.weld(pos);
    yield;
    const tri = relaxer.drawn();
    yield;
    const norm = relaxer.normals();
    yield;
    if (lay) out = { pos, norm, tri, piece, lay };
    else {
      const centre = inv(about(P, middleOf)), even = { pos, norm, tri, piece, P: yield* relaxer.settle(P) };
      yield;
      out = { ...(yield* partedOnCuts(even, yield* pointsOn(sheet.home, even.P, centre, sheet.home, pause))), centre, relaxer, told: new Map() };
    }
  }
  rested.set(sheet, out);
  return out;
}
/** The places P told about their own middle, where they have the most digits; the motion that carries them there. */
function about(P, middleOf) {
  const W = toOrigin(middleOf(P));
  for (let i = 0; i < P.length; i += 3) { const [x, y] = apply(W, [P[i], P[i + 1], P[i + 2]]); P[i] = x; P[i + 1] = y; P[i + 2] = Math.hypot(1, x, y); }
  return W;
}
/**
 * The places that a slider has carried the print to, and where a little of it is turned over there (at the very end of several sliders at once) after a few rounds more, of which each goes the farther the more that is: so
 * the print goes over from the one to the other as evenly as the slider goes. The points on the lines of the cuts go with the two that they lie between.
 */
function* loosened({ relaxer, tri, ends }, places) {
  const n = places.length / 3 - ends.length, ended = (i) => (i < n ? relaxer.ended(i) : ended(ends[i - n][0]) && ended(ends[i - n][1])), over = turnedOver(places, tri, ended);
  if (!(over > SPECK)) return places;
  yield;
  const part = Math.min(1, over / MUCH), out = new Float64Array(places.length);
  out.set(yield* relaxer.loosen(places.subarray(0, 3 * n), part));
  ends.forEach(([i, j, t], k) => {
    const v = 3 * (n + k), mid = (A) => unitPt([0, 1, 2].map((q) => A[3 * i + q] + t * (A[3 * j + q] - A[3 * i + q]))), was = mid(places);
    out.set(unitPt(mid(out).map((x, q) => x + (1 - part) * (places[v + q] - was[q]))), v);
  });
  return out;
}
/** How the surface is cut, in a word: its pairs of pants, and by what name each of their ends goes. */
const cutsWord = ({ st }) => st.pants.map((p) => p.map(keyOf).join()).join(';');
/**
 * Where every point of the sheet lies in the pattern: { mesh: { pos, norm, tri, piece }, P (three numbers a point), from }, or null. The places are told in a frame of their own, with their middle at its origin, for there
 * they have the most digits; `from` carries the pattern's home frame to it. middleOf(places): the middle of the disc that holds them.
 *
 * The print is made even once, on the surface as it opens. A Length, a Twist and a cut of his carry it on by the map that the scissors have (body-map.js), so it is the same print whether they are up or not, it goes from
 * step to step as evenly as the slider does, and what was on the screen before is nobody's business.
 */
export function* crossPlaces(model, sheet, { middleOf, pause }) {
  const mesh = yield* atRest(sheet, middleOf, pause), own = (p) => (p && p.places.every(Number.isFinite) ? { mesh, P: p.places, from: mul(about(p.places, middleOf), inv(p.home)) } : null);
  if (!mesh) return null;
  if (mesh.lay) return own(mesh.lay(asItStands(model)));
  const { told } = mesh, word = cutsWord(model);
  if (!told.has(word)) told.set(word, yield* pointsOn(sheet.home, mesh.P, mesh.centre, model, pause));
  const points = told.get(word);
  if (!points) return null;
  yield;
  const { places, home } = placesOf(points, model, { places: new Float64Array(3 * points.n), whole: true });
  yield;
  return own({ places: yield* loosened(mesh, places), home });
}
