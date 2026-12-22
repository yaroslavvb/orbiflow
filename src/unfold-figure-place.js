// unfold-figure-place.js — a place of the closed sheet on the page's figure (unfold-figure.js): its turn, size and shift, where
// each of its points starts there, and the stand-in for a figure that no way fits. Pure: no DOM, no WebGL.

import { toKleinPt, fromKleinPt } from './unfold-scene.js';
import { inPlane, turnAbout } from './unfold-cell.js';
import { add, addScaled, dot } from './vendor/zipper/geo/vec.js';
import { quatOfFrame, likeOntoLike } from './unfold-fit.js';
import { mapUnfold } from './unfold.js';

// ---- the first leg: The Folding's coordinates laid on the page's figure ---------------------------------------------
// His note, Sun 6 Dec 2026, 17:23: "I think it would be nicer if the fold unfold would actually stay in the same view,
// so maybe it would nicely transform from, uh, the sphere to the pillow and then do the cut and then do the tiling."
//
// figure.js lays a sphere's cone points on a ring in the plane y = 0 through the middle of its ball, and a plate of
// mirrors in that plane too, with y toward the eye at home. The Folding's tile lies in its plane z = 0 and folds up
// toward +z. So its x, y, z go to the figure's U, V, N below, turned in the plane as the corners ask: the flaps open
// toward the eye (his words on The twist of o, 28-29 Nov 2026: "I want the cut facing the camera, so that when it's
// cut I can see it being cut"). Nothing of The Folding's world is moved: the view looks at it through the page's
// camera (eyeFor), and only the first leg's points are made here.
export const PLANE_U = [-1, 0, 0], PLANE_V = [0, 0, 1], PLANE_N = [0, 1, 0], PLANE = { U: PLANE_U, V: PLANE_V, N: PLANE_N };

/** Of the page's frame, the share that a surface standing in for the figure fills (a figure the fold cannot be matched to). */
export const STAND_IN = 0.8;
/**
 * How a stand-in with no marked point is turned in the plane, by The Folding's fold: its tube lies along x, and the
 * page's stands upright; its band lies flat at the top, and the page's at the left; its ring opens at the left, and
 * the page's handle has its waist on top. (The band's and the ring's are worked out from the figure where there is a
 * motion, unfold-lead.js: these are for a figure the motion does not know.)
 */
const STAND_TURN = Object.freeze({ cylinder: Math.PI / 2, mobius: Math.PI / 2, torus: -Math.PI / 2 });

/** The points of the orbifold the fold marks, folded: one for each class, where its first copy lies at t = 1. */
export function foldedCorners(scene) {
  const seen = new Map();
  for (const c of scene.cones) if (!seen.has(c.cls)) seen.set(c.cls, { cls: c.cls, order: c.order, onMirror: c.onMirror, xy: [c.p[0], c.p[1]], z: c.p[2] });
  return [...seen.values()];
}
/** Which side of the folded sheet each piece of the tile is on: +1 toward +z (a flap), -1 (the base). By the piece's mean height. */
export function sidesOf(scene) {
  if (scene.sides) return scene.sides;                // (a surface that says itself which leaf a piece is: unfold-sph.js, whose sheet is not flat)
  const sum = new Map(), cnt = new Map(), { M, n, pos } = scene;
  for (let v = 0; v < n; v++) { const c = M.cell[v]; sum.set(c, (sum.get(c) || 0) + pos[3 * v + 2]); cnt.set(c, (cnt.get(c) || 0) + 1); }
  const side = new Map();
  for (const [c, s] of sum) side.set(c, s / cnt.get(c) >= 0 ? 1 : -1);
  return side;
}
/**
 * A sheet that is a grid in its plane (the Klein bottle's) stands sheared on the page's figure, and a square of it cut by
 * the diagonal that is the long one there bends over the figure in a ridge. So each square takes the diagonal that is
 * the shorter where the sheet starts (from: its points there); in the plane and rolled up the squares stand upright, and
 * either will do.
 */
export function cutSquares(scene, from) {
  const { xy, cell } = scene.M, tri = Uint32Array.from(scene.M.tri), seen = new Map(), n = scene.n;
  const flat = (a, b) => (xy[2 * a] - xy[2 * b]) ** 2 + (xy[2 * a + 1] - xy[2 * b + 1]) ** 2;
  const there = (a, b) => (from[3 * a] - from[3 * b]) ** 2 + (from[3 * a + 1] - from[3 * b + 1]) ** 2 + (from[3 * a + 2] - from[3 * b + 2]) ** 2;
  for (let j = 0; j < tri.length; j += 3) {
    const l = [0, 1, 2].map((e) => flat(tri[j + e], tri[j + ((e + 1) % 3)])), most = Math.max(...l), e = l.indexOf(most);
    if (Math.abs(2 * most - l[0] - l[1] - l[2]) > 1e-3 * most) continue;      // (no right angle: not half a square)
    const a = tri[j + e], b = tri[j + ((e + 1) % 3)], c = tri[j + ((e + 2) % 3)], k = a < b ? a * n + b : b * n + a, o = seen.get(k);
    if (o === undefined) { seen.set(k, [j, c]); continue; }
    const [i, d] = o;
    if (cell[a] !== cell[b] || cell[c] !== cell[d] || cell[a] !== cell[c] || !(there(c, d) < there(a, b))) continue;
    tri[j] = a; tri[j + 1] = d; tri[j + 2] = c; tri[i] = d; tri[i + 1] = b; tri[i + 2] = c;
  }
  scene.M.tri = tri;
}

/** Where a point of the world is in the picture's plane, from the point c of it. */
export const planar = (X, c) => inPlane(X, c, PLANE);
/** The order of the figure's feature f, 0 for none. (A cusp's order is Infinity, and so is that of the tile's point at infinity: unfold-hyp.js) */
export const orderOf = (feats, f) => (feats[f] && (Number.isFinite(feats[f].order) || feats[f].order === Infinity) ? feats[f].order : 0);
/**
 * A plate's corner points and the page's features they are: the corner feature a point names (its `idx`) if that
 * one has the point's order, and else the first of its order that no other point has (a kaleidoscope of the sphere
 * lists the corners of ∗22N as 2, 2, N on its plate and as N, 2, 2 among its features). With none of its order:
 * the feature it names, as before.
 * (withIdeal: the corners at infinity count too, among the plate's points and among the features: a kaleidoscope
 * whose tile reaches the rim, unfold-hyp.js)
 */
export function cornerFeatsOf(feats, cps, withIdeal = false) {
  const list = feats.filter((x) => x.kind === 'corner' || (withIdeal && x.kind === 'ideal-corner')), taken = new Set(), out = new Array(cps.length).fill(null);
  cps.forEach((cp, i) => { const ft = list[cp.idx]; if (ft && ft.order === cp.order && !taken.has(ft)) { out[i] = ft; taken.add(ft); } });
  cps.forEach((cp, i) => { if (out[i]) return; const ft = list.find((x) => x.order === cp.order && !taken.has(x)); if (ft) { out[i] = ft; taken.add(ft); } });
  cps.forEach((cp, i) => { if (!out[i]) out[i] = list[cp.idx] || list[i] || null; });
  return out;
}
/** The Folding's coordinates laid in the world: cf on cw, the axes x, y, z along ax, ay, az, sc times as large. */
export const makeXform = (sc, ax, ay, cf, cw, az = PLANE_N) => {
  const toWorld = (p, out = [0, 0, 0]) => {
    const x = (p[0] - cf[0]) * sc, y = (p[1] - cf[1]) * sc, z = (p[2] - cf[2]) * sc;
    out[0] = cw[0] + x * ax[0] + y * ay[0] + z * az[0]; out[1] = cw[1] + x * ax[1] + y * ay[1] + z * az[1]; out[2] = cw[2] + x * ax[2] + y * ay[2] + z * az[2];
    return out;
  };
  const toFold = (X, out = [0, 0, 0]) => {
    const d = [X[0] - cw[0], X[1] - cw[1], X[2] - cw[2]];
    out[0] = cf[0] + dot(d, ax) / sc; out[1] = cf[1] + dot(d, ay) / sc; out[2] = cf[2] + dot(d, az) / sc;
    return out;
  };
  return { q: quatOfFrame(ax, ay, az), toWorld, toFold };
};
/** The place of the sheet turned by `turn` in the picture's plane; its points' starts are not told yet. */
export function similarity({ scene, home, match, err }, kind, sc, turn, cf, cw) {
  const ct = Math.cos(turn), st = Math.sin(turn);
  const ax = [ct * PLANE_U[0] + st * PLANE_V[0], ct * PLANE_U[1] + st * PLANE_V[1], ct * PLANE_U[2] + st * PLANE_V[2]];
  const ay = [-st * PLANE_U[0] + ct * PLANE_V[0], -st * PLANE_U[1] + ct * PLANE_V[1], -st * PLANE_U[2] + ct * PLANE_V[2]];
  return { kind, sc, turn, cf, cw, ...makeXform(sc, ax, ay, cf, cw), home, match, id: scene.id, err, sets: null };
}
/**
 * What the first leg moves, the sheet first: [{ arr: its points, from: where they start, to: where they end }].
 *   start(x, y, leaf, out, z)   puts into `out` where a point of the closed sheet starts, in The Folding's coordinates
 *   flat          the start asks for a point's place on the flat tile too. The double line is a line of the closed shape
 *                 and has none: it stays where it is, and shows at the end of the leg
 *   start.past    whether a point of a line is at its end at a corner at infinity (unfold-cell.js, pastEnd)
 *   round         the axles that points start turned round, and how far (unfold-cell.js, TURN_MOST), in The Folding's
 *                 coordinates: such a point's start is kept as it stands unturned, with its turn beside it
 */
export function makeStartSets(scene, start, flat = false, round = null) {
  const { past } = start, side = sidesOf(scene), sideOf = (cell, z) => (side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1), tmp = [0, 0, 0];
  const pair = (arr, cellAt, xy = null, line = false) => {
    const to = Float32Array.from(arr), from = new Float32Array(arr.length), spin = round ? new Float32Array(arr.length / 3) : null, axle = round ? new Uint8Array(arr.length / 3) : null;
    for (let k = 0, i = 0; k < arr.length; k += 3, i++) {
      if (flat) start(arr[k], arr[k + 1], sideOf(cellAt(i), arr[k + 2]), tmp, arr[k + 2], xy[2 * i], xy[2 * i + 1]);
      else start(arr[k], arr[k + 1], sideOf(cellAt(i), arr[k + 2]), tmp, arr[k + 2]);
      if (round) { axle[i] = round.at.i; spin[i] = round.at.by; turnAbout(round.axles[axle[i]], -spin[i], tmp); }
      from[k] = tmp[0]; from[k + 1] = tmp[1]; from[k + 2] = tmp[2];
    }
    // (a line that runs to a corner at infinity goes over to the corner itself at its end. At the start that end is open,
    //  its two mirrors apart: the line stops on its own side of it)
    if (line && past) for (const way of [1, -1]) {
      const n = arr.length / 3, at = (i) => 3 * (way > 0 ? i : n - 1 - i);
      let m = 0;
      while (m < n && past(arr[at(m)], arr[at(m) + 1], arr[at(m) + 2])) m++;
      if (m < n) for (let i = 0; i < m; i++) { for (let j = 0; j < 3; j++) from[at(i) + j] = from[at(m) + j]; if (round) { spin[at(i) / 3] = spin[at(m) / 3]; axle[at(i) / 3] = axle[at(m) / 3]; } }
    }
    return round ? { arr, from, to, spin, axle } : { arr, from, to };
  };
  const sets = [pair(scene.pos, (v) => scene.M.cell[v], scene.M.xy)];
  for (const e of scene.edges) sets.push(pair(e.out, (i) => (e.cells ? e.cells[i] : -1), e.pts, true));
  for (const c of scene.creases) sets.push(pair(c.out, () => c.cell, c.xy));
  for (const c of scene.cones) sets.push(pair(c.p, () => c.cell, [c.x, c.y]));
  if (!flat) for (const a of scene.axis || []) sets.push(pair(a, () => -1));
  return sets;
}
/** A place asked for points of the disc: the starts of unfold-lead.js and unfold-lead-hyp.js are told on the disc, whichever chart the scene is drawn in. */
export const onDisc = (place, klein) => (klein ? { ...place, toWorld: (p, out) => place.toWorld(toKleinPt(p[0], p[1], p[2] || 0), out) } : place);
/** A start that is told on the disc and into the world, (x, y, z, leaf, out) -> out, as makeStartSets asks for one. */
export function startOn(place, told, klein) {
  const W = [0, 0, 0], { past } = told;
  if (!klein) return Object.assign((x, y, sd, out, z, fx, fy) => place.toFold(told(x, y, z, sd, W, fx, fy), out), { past });
  return Object.assign((x, y, sd, out, z, fx, fy) => { const p = fromKleinPt(x, y, z || 0); return place.toFold(told(p[0], p[1], p[2], sd, W, fx, fy), out); },
    { past: past && ((x, y, z) => { const p = fromKleinPt(x, y, z || 0); return past(p[0], p[1], p[2]); }) });
}
/** The closed sheet of a hyperbolic scene, drawn in the chart given. */
export function drawIn(scene, chart) { scene.hyp.chart = chart; mapUnfold(scene, 1); }

/**
 * The folded surface stands where the figure does, somewhat smaller than its frame: what the view fades to where
 * there is no matching. Its marked points take the features of their kind and order; and it is turned in the
 * plane, about its middle, so that they stand as near as a turn brings them to where the figure has those
 * features (the tips of its spikes, a plate's corners and the cone points on it). Of two points of one kind and
 * order, each takes the feature that asks the lesser turn of the whole. With nothing to go by: STAND_TURN.
 */
export function standIn(on) {
  const { scene, feats, corners, home, match } = on, F = scene.frame, sc = (STAND_IN * home.r) / F.radius, cf = F.center.slice(), cw = home.c.slice(), marks = figureMarks(on, cw);
  const src = corners.map((c) => ({ c, a: [(c.xy[0] - cf[0]) * sc, (c.xy[1] - cf[1]) * sc], want: c.onMirror ? 'corner' : 'cone' }));
  for (const h of scene.anchors || []) if (h && (h.kind === 'handle' || h.kind === 'cross')) src.push({ c: { cls: -1, order: 0 }, a: [(h.xy[0] - cf[0]) * sc, (h.xy[1] - cf[1]) * sc], want: h.kind });
  const best = likeOntoLike(src, marks);
  match.clear();
  // (a point whose place on the figure is not known still takes a feature of its kind and order, for its colour)
  const left = feats.map((x) => x);
  if (best) src.forEach((sr, i) => { if (sr.want !== 'handle' && sr.want !== 'cross' && best.pick[i] >= 0) { const f = marks[best.pick[i]].f; match.set(sr.c.cls, f); const k = left.findIndex((x) => x && x.i === f); if (k >= 0) left[k] = null; } });
  for (const sr of src) {
    if (sr.want === 'handle' || sr.want === 'cross' || match.has(sr.c.cls)) continue;
    const k = left.findIndex((x) => x && x.kind === sr.want && x.order === sr.c.order);
    match.set(sr.c.cls, k >= 0 ? left[k].i : -1);
    if (k >= 0) left[k] = null;
  }
  // (scene.standTurn: a surface that says how it stands itself: unfold-handle.js, its first handle on top)
  const turn = best && best.got ? best.turn : Number.isFinite(scene.standTurn) ? scene.standTurn : STAND_TURN[scene.group.fold] || 0;
  return similarity(on, 'fade', sc, turn, cf, cw);
}
/** What the figure marks, from the point cw of the picture's plane: [{ f: the feature it is, or -1; kind, order, xy }]. */
function figureMarks({ pose, feats }, cw) {
  const marks = [];
  for (const p of pose.pieces) {
    for (const e of p.ends || []) {
      if (e.kind === 'spike' && Number.isInteger(e.f) && e.tip) marks.push({ f: e.f, kind: 'cone', order: orderOf(feats, e.f), xy: planar(e.tip, cw) });
      else if (e.kind === 'cross' && e.dir) marks.push({ f: -1, kind: 'cross', order: 0, xy: planar(addScaled(p.c, e.dir, p.R), cw) });
    }
    if (!p.plate) continue;
    const fts = cornerFeatsOf(feats, p.plate.cornerPts || []);
    (p.plate.cornerPts || []).forEach((cp, i) => {
      const ft = fts[i];
      if (!cp.ideal && ft) marks.push({ f: ft.i, kind: 'corner', order: cp.order, xy: planar(add(p.c, cp.p), cw) });
    });
    for (const ic of p.plate.interiorCones || []) if (Number.isInteger(ic.f) && ic.tip) marks.push({ f: ic.f, kind: 'cone', order: ic.order, xy: planar(add(p.c, ic.tip), cw) });
  }
  // (the figure's handles: each where the middle of its tube's line is, the far end of its loop; and the
  // surface's own, where it says they stand when it is closed: scene.anchors, unfold-handle.js. They take part in
  // the turn, and in nothing else.)
  for (const tb of pose.tubes || []) if (tb && tb.path && tb.path.length > 2) marks.push({ f: -1, kind: 'handle', order: 0, xy: planar(tb.path[tb.path.length >> 1], cw) });
  return marks;
}
