// skin-cross.js — the painted figure of a hyperbolic surface with a cross-cap and anything else beside it: cones, mirrors, handles, funnels, cusps.
// Pure: no DOM, no WebGL.
//
// His ask of Wed 23 Dec 2026, 23:08: "I just noticed that o∗642 has no unfolding, so also check the completeness of the unfolding functionality and fill in
// the cases which are missing." These surfaces had a figure with no print on it.
//
// The sheet is made of two parts. Its body is Unfold's own closed sheet, laid on the page's figure point for point (skin-sheet.js does the same for all other
// surfaces). It is the fold that parts a surface into a front and a back, each a polygon with the surface's ends for its sides, a cross-cap one of them: Unfold itself opens a
// cross-cap among cones another way, along a line from cone to cone, and that tile is no polygon and its mirror image. A mirror with corners is a ring of its own on
// the body (skin-crown.js). So the body is the fold of the surface with plain mirrors, and any corners go. Where there is nothing but one such mirror
// and one cross-cap, the page draws a Möbius band, and the band is all ring.
//
// Each patch of the sheet is laid on the pattern by itself, and then all of it is made even at once (skin-relax.js).
//
//   crossKeyOf(model)             the name of the sheet of such a surface, or null for every other surface
//   crossSheet(model, tools)      the sheet, as skin-sheet.js keeps it for a surface, or null
//   crossPlaces(model, sheet, …)  where its points lie in the pattern: { mesh, places }, or null

import { build } from './figure-layout.js';
import { pose } from './figure.js';
import { apply, dist, inv, mcross, mdot, mul, unitPt } from './hyp.js';
import { cutsOf, featuresOf, makeModel, piecesOf, sigOf } from './model.js';
import { bandEndsOf, openEndsOf } from './rim.js';
import { bandOn, crownChart, cupOn, rimLines, ringOn } from './skin-crown.js';
import { createSheet } from './skin-cut.js';
import { cellOf, frontOf, skinMap } from './skin-map.js';
import { createRelaxer } from './skin-relax.js';
import { geometry, isGeoStale } from './tree.js';
import { buildUnfoldBook } from './unfold-handle.js';
import { hypUnfoldKey } from './unfold-hyp.js';
import { canUnfoldCrosscapHyp } from './unfold-crosscap-hyp.js';
import { buildUnfold, canUnfold, mapUnfold } from './unfold.js';

/** An edge of the sheet is no longer than this in the pattern, where halving it twice can see to that (skin-sheet.js, LONGEST). */
const LONGEST = 0.2;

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

/** Unfold's closed sheet with a front and a back, by its key. */
function foldOf(key) {
  if (!canUnfoldCrosscapHyp(key)) return buildUnfold(key, { bare: true });
  const book = buildUnfoldBook(key, { bakePrint: false });
  if (book) mapUnfold(book, 1);
  return book;
}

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

/**
 * The sheet of the surface on the page's own figure of it at home, as skin-sheet.js has the others: { cross: true, scene, home, pose, pos, centre, radius, rails, seams, ends, featOf }. laid(scene, pose, feats) lays Unfold's
 * sheet on a figure: { pos, featOf, seams, rails }, or null; joined(lines): lines end to end, as few as they make.
 */
export function crossSheet(model, { laid, joined }) {
  const m = makeModel(sigOf(model)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, P = pose(build(view), view);
  const sheet = { cross: true, home: m, pose: P, centre: P.centre, radius: P.radius };
  if (isBand(m)) {
    const shape = bandOn(P.pieces[0]);
    return { ...sheet, scene: null, pos: null, shape, featOf: () => undefined, rails: joined(rimLines(shape)), seams: [], ends: bandEndsOf(P.pieces[0]) };
  }
  // (to the fold a crown is a plain mirror at the end of its neck)
  const bare = { ...P, pieces: P.pieces.map((p) => ({ ...p, ends: (p.ends || []).map((e) => (e.kind === 'crown' ? { ...e, kind: 'mirror' } : e)) })) };
  const scene = foldOf(hypUnfoldKey(plainSig(sigOf(m)))), on = scene && laid(scene, bare, featuresOf(m));
  if (!on) return null;
  const crowns = P.pieces.flatMap((p) => (p.ends || []).filter((e) => e.kind === 'crown').map((e) => ({ c: e.c, shape: cupOn(p, e) })));
  const atFoot = (q) => crowns.some(({ shape }) => { const f = shape.at(0, shape.angle(q)); return Math.hypot(f[0] - q[0], f[1] - q[1], f[2] - q[2]) < 1e-3; });
  return { ...sheet, scene, ...on, crowns, rails: [...on.rails.filter((r) => !r.points.every(atFoot)), ...crowns.flatMap(({ shape }) => joined(rimLines(shape)))], ends: openEndsOf(P) };
}

// ---- how the body's sheet is sewn ---------------------------------------------------------------------------------------

/** The rim of a list of triangles: the edges that only one of them has, { a, b } as it runs round, and which leaf of the fold the triangle is on. */
function rimOf(tri, n, leafOf) {
  const once = new Map();
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); once.set(key, once.has(key) ? null : { a, b, leaf: leafOf(tri[t], tri[t + 1], tri[t + 2]) }); }
  return [...once.values()].filter(Boolean);
}

/**
 * What is sewn to what on a book's sheet (unfold-handle.js): a cell and its mirror image over the hinge, so two leaves. -> { sewn, mirrors, still, feet }.
 * Over a seam the two leaves meet point for point. A handle's cuff meets the other one of the same handle on the same leaf, where the figure has them in one place. A cross-cap's side meets the other leaf's
 * the other way along: what stands s from its one end there, stands s from the other end here. feet: by the cell's side, each mirror's two edges, from the corner before it to the one after.
 */
function sewnOf({ U, piece, pos, tri }, scene) {
  const { cell } = scene.hyp.handle.W, { sides, normals: N } = cell, k = sides.length, n = U.length, hinge = cell.hinge;
  const flat = (u) => [u[0] / u[2], u[1] / u[2]], onSide = (i, s) => Math.abs(mdot(U[i], N[s])) < 1e-7 * U[i][2], leafOf = (a, b, c) => piece[[a, b, c].find((i) => !onSide(i, hinge)) ?? a];
  const groups = new Map(), still = new Set(), sewn = [], mirrors = [], feet = new Map();
  for (const e of rimOf(tri, n, leafOf)) {
    const s = N.findIndex((_, j) => onSide(e.a, j) && onSide(e.b, j)), key = s + '/' + e.leaf;
    if (s < 0) { still.add(e.a); still.add(e.b); continue; }
    if (!groups.has(key)) groups.set(key, { s, leaf: e.leaf, type: sides[s].type, unit: sides[s].unit, edges: [] });
    groups.get(key).edges.push(e);
  }
  const end = (s, t) => { const c = mcross(N[s], N[t]); return unitPt(c[2] < 0 ? [-c[0], -c[1], -c[2]] : c); };
  /** The points of a side, each once, and how they are met: `to` gives where a point of it is looked for on the other. */
  const sew = (p, q, spot, other) => {
    const at = new Map(), a = [], b = [];
    for (const e of q.edges) for (const i of [e.a, e.b]) at.set(other(i), i);
    const seen = new Set(), find = (key) => { for (const x of key) if (at.has(x)) return at.get(x); return undefined; };
    let turn = 0;
    for (const e of p.edges) {
      const x = find(spot(e.a)), y = find(spot(e.b));
      if (x === undefined || y === undefined) { still.add(e.a); still.add(e.b); continue; }
      // (two edges that run the same way along are sewn with the other hand)
      if (!turn) { const f = q.edges.find((g) => (g.a === x && g.b === y) || (g.a === y && g.b === x)); if (f) turn = f.a === x ? -1 : 1; }
      for (const [i, j] of [[e.a, x], [e.b, y]]) if (!seen.has(i)) { seen.add(i); a.push(i); b.push(j); }
    }
    if (a.length > 1) sewn.push({ a, b, turn: turn || 1, s: p.s });
  };
  // (a place on the flat cell, and its neighbours in a fine grid: the two leaves' points are the same to the last few bits)
  const G = 1e6, cells = ([x, y]) => { const X = Math.round(x * G), Y = Math.round(y * G), out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push((X + i) + ',' + (Y + j)); return out; }, cellAt = ([x, y]) => Math.round(x * G) + ',' + Math.round(y * G);
  const R = 2e4, inSpace = (i) => { const q = [0, 1, 2].map((c) => Math.round(pos[3 * i + c] * R)), out = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) out.push([q[0] + x, q[1] + y, q[2] + z].join()); return out; }, spaceAt = (i) => [0, 1, 2].map((c) => Math.round(pos[3 * i + c] * R)).join();
  for (const g of groups.values()) {
    const { s, leaf, type } = g;
    if (type === 'mirror') {
      const points = [...new Set(g.edges.flatMap((e) => [e.a, e.b]))];
      mirrors.push({ s, points });
      if (!feet.has(s)) feet.set(s, []);
      const from = end((s + k - 1) % k, s), way = (i) => -mdot(U[i], from);
      feet.get(s)[leaf] = { points: points.slice().sort((i, j) => way(i) - way(j)), along: way(g.edges[0].b) > way(g.edges[0].a) ? 1 : -1 };
    } else if (type === 'cuff') {
      const o = [...groups.values()].find((h) => h.type === 'cuff' && h.s > s && h.unit === g.unit && h.leaf === leaf);
      if (o) sew(g, o, inSpace, spaceAt);
    } else if (type === 'cross') {
      if (leaf) continue;
      const A = end((s + k - 1) % k, s), B = end(s, (s + 1) % k), mid = unitPt([A[0] + B[0], A[1] + B[1], A[2] + B[2]]), over = (u) => { const d = -2 * mdot(u, mid); return unitPt([d * mid[0] - u[0], d * mid[1] - u[1], d * mid[2] - u[2]]); };
      sew(g, groups.get(s + '/1') || { edges: [] }, (i) => cells(flat(over(U[i]))), (i) => cellAt(flat(U[i])));
    } else if (type === 'open') for (const e of g.edges) { still.add(e.a); still.add(e.b); }
    else if (!leaf) sew(g, groups.get(s + '/1') || { edges: [] }, (i) => cells(flat(U[i])), (i) => cellAt(flat(U[i])));
  }
  return { sewn, mirrors, still, feet };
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

/** Where the crowns of the surface stand on the body's map: for each { k, s (the cell's side), F (for each leaf, the motion from the neck's own frame to the pattern's home frame) }. */
function necksOf(m, { body, at, from }, map) {
  return m.st.crowns.flatMap(({ neck, corners }, k) => {
    const e = corners.length ? map.ends.find((x) => x.kind === 'mirror' && x.c === neck) : null, chart = e && crownChart(m, k);
    if (!chart) return [];
    const y = map.patches[e.q].y, { refl } = body.geo.hex[y], over = mul(m.geo.glueOf[at[y] + ':' + e.i], chart.N);
    return [{ k, chart, s: e.to.side, F: map.lifts.slice(0, 2).map(({ back, at: M }) => mul(from, mul(back ? mul(M[e.q], refl[(e.i + 1) % 3]) : M[e.q], over))) }];
  });
}

const placeAt = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], uOf = (p) => Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, p[0] / p[2])));
/** For each leaf of the body: where along a crown's neck its seam A stands, and how far along the foot has gone at the angle s of the ring. */
function halvesOf(neck, ring, feet, P) {
  return [0, 1].map((h) => {
    const back = inv(neck.F[h]), u = feet[h].points.map((i) => uOf(apply(back, placeAt(P, i)))), s = ring.footAt[h];
    return { F: neck.F[h], u: u[0], end: u[u.length - 1], along(x) { let j = 0; while (j + 2 < s.length && s[j + 1] < x) j++; return u[j] - u[0] + Math.max(0, Math.min(1, (x - s[j]) / Math.max(1e-12, s[j + 1] - s[j]))) * (u[j + 1] - u[j]); } };
  });
}

/** What the sheet of a band is made of: { pos, tri, n, relaxer, place(m, P) }, place writing where its points lie in the pattern of the surface m. */
function bandMesh({ shape }, m) {
  const ring = ringOn(shape), chart = crownChart(m, 0), fit = chart && (ring.fit(chart, 0, 1) || ring.fit(chart, 0, -1));
  if (!fit) return null;
  const pos = Float32Array.from(ring.pos), tri = Uint16Array.from(ring.tri), relaxer = createRelaxer({ pos, tri, sewn: ring.sewn, mirrors: ring.sides.map((s) => s.points), still: ring.still });
  // (its frame is the crown's neck, which is the line along its middle)
  return { pos, tri, relaxer, n: ring.points.length, piece: ring.points.map((p) => p.h), place(m, P) { const c = crownChart(m, 0); ring.places(c, fit, mul(inv(m.st.view), mul(m.geo.M[c.y], c.N)), null, P, 0); return true; } };
}

/** The same for all others: the body's sheet, cut finer for its map, and a ring on it for each crown. The first of the ways its ends can go on the cell's in which the crowns' corners go on the figure's as well. */
function bodyMesh(sheet, m) {
  const parts = bodyOf(m), F = frontOf(parts.body), C = F && cellOf(sheet.scene);
  if (!C || F.ends.length !== C.ends.length) return null;
  const prefer = (a, b) => { const f = b.cls === undefined ? null : sheet.featOf(b.cls); return f && a.f !== undefined && f.f === a.f ? 1 : 0; }, first = skinMap(parts.body, sheet.scene, prefer);
  if (!first) return null;
  for (const as of [first.fit, ...waysOf(F.ends, C.ends)]) {
    const map = as === first.fit ? first : skinMap(parts.body, sheet.scene, prefer, as), got = map && ringed(sheet, m, parts, map, as);
    if (got) return got;
  }
  return null;
}
function ringed(sheet, m, parts, map, as) {
  const { scene } = sheet, cutting = createSheet(scene, sheet.pos);
  cutting.cut(map.lines);
  cutting.refine((u, leaf) => map.place(u, leaf), dist, LONGEST);
  const cut = cutting.done(), { sewn, mirrors, still, feet } = sewnOf(cut, scene), necks = necksOf(m, parts, map), body = cut.U.length, P = new Float64Array(3 * body);
  const lay = (parts, map, P) => cut.U.forEach((u, i) => P.set(apply(parts.from, map.place(u, cut.piece[i])), 3 * i));
  lay(parts, map, P);
  const pos = [cut.pos], tri = Array.from(cut.tri), piece = cut.piece.slice(), rims = mirrors.filter(({ s }) => !necks.some((x) => x.s === s)).map(({ points }) => points), rings = [];
  let n = body;
  for (const neck of necks) {
    const { shape } = sheet.crowns.find(({ c }) => c === m.st.crowns[neck.k].neck) || sheet.crowns[neck.k], foot = feet.get(neck.s), base = n, on = (v) => (v < 0 ? -1 - v : base + v);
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
    rings.push({ ring, k: neck.k, s: neck.s, fit, base });
    n += ring.points.length;
  }
  const all = new Float32Array(3 * n); { let o = 0; for (const x of pos) { all.set(x, o); o += x.length; } }
  const T = n > 65535 ? Uint32Array.from(tri) : Uint16Array.from(tri), relaxer = createRelaxer({ pos: all, tri: T, sewn, mirrors: rims, still });
  return {
    pos: all, tri: T, relaxer, n, piece, rings,
    place(m, P) {
      const parts = bodyOf(m), map = skinMap(parts.body, scene, () => 0, as);
      if (!map) return false;
      lay(parts, map, P);
      const necks = necksOf(m, parts, map);
      for (const { ring, k, s, fit, base } of rings) { const neck = necks.find((x) => x.k === k); if (!neck || neck.s !== s) return false; ring.places(neck.chart, fit, null, halvesOf(neck, ring, feet.get(s), P), P, base); }
      return true;
    },
  };
}

const made = new WeakMap();
/**
 * Where every point of the sheet lies in the pattern: { mesh: { pos, norm, tri, piece }, places (three numbers a point, in the pattern's home frame) }, or null. cutsOf(model): a word for the way a surface is cut. For each way the
 * sheet is made and settled once: for a surface cut as it is at home by its shape there, else by the first shape asked for.
 */
export function crossPlaces(model, sheet, cutsOf) {
  const m = isGeoStale(model) ? { ...model, geo: geometry(model.st) } : model, cuts = cutsOf(m);
  if (!made.has(sheet)) made.set(sheet, new Map());
  const kept = made.get(sheet), placed = (mesh, m) => { const P = new Float64Array(3 * mesh.n); return mesh.place(m, P) && P.every(Number.isFinite) ? P : null; };
  if (!kept.has(cuts)) {
    const first = cutsOf(sheet.home) === cuts ? sheet.home : m, mesh = (sheet.shape ? bandMesh : bodyMesh)(sheet, first), P = mesh && placed(mesh, first);
    kept.set(cuts, P ? { ...mesh, norm: mesh.relaxer.normals(), bent: mesh.relaxer.settle(P) } : null);
  }
  const mesh = kept.get(cuts), P = mesh && placed(mesh, m);
  return P ? { mesh, places: mesh.relaxer.relax(P, mesh.bent) } : null;
}
