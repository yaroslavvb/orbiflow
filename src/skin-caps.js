// skin-caps.js — the body of a painted figure with a cross-cap on it, as one sheet: all of the figure but its crowns (skin-cross.js). Pure: no DOM, no WebGL.
//
// The figure is a ball, and its sheet is the one that skin-ball.js lays on any ball: a cell twice over, a polygon with the surface's ends for its sides and its corners, each of them laid on the end of
// the figure that has its name, wherever that one points, with every neck as hollow as the figure has it. (Until Thu 24 Dec 2026 it was Unfold's closed sheet that was drawn over the figure. Each of its
// ends went to the nearest of the figure's that was still free, and the figure was taken to have all of them in the picture's plane. So two mirrors of ∗∗∗2× changed places and the tube of the third ran
// through the body, and ooooo∗2×, whose twelve feet stand before that plane and behind it, had its mirror's hole where there is no mirror.)
//
// Two kinds of ends are told to skin-ball.js in words that it has. A cross-cap is a port with half a tube: the tube begins at the cap's foot, and its waist is the line that the cap is pinched along.
// And a mirror with corners is a plain one, at the end of its neck: the crown on it is a ring of its own (skin-crown.js).
//
//   bodySheet(ends, tagOf, P)   -> in steps, { scene, pos, onto, tagAt, crowns, rails, seams }, or null
//     ends     the ends of the surface's front, each mirror with corners a plain one (skin-map.js, frontOf); tagOf(e): what each of them is known by
//     P        the page's figure of the surface (figure.js, pose)
//     scene, pos   the cell's mesh, and where the figure has each point of it (skin-ball.js, ballSheet)
//     onto     (p, u, leaf) => what the place p beside the figure is on it, the point u of the cell on that leaf
//     tagAt    (e) => the tag of the front's end that the cell's end e (skin-map.js, cellOf) was made for
//     crowns   for each crown { s: the side of the cell that its neck is on, end: the figure's }
//     rails    the rims of the plain mirrors, as lines; seams: the lines that the cross-caps are pinched along

import { apply, footOn, form, onSheet } from './vendor/folding/hyperbolic/h2.js';
import { crosscapPoint } from './gl3-mesh.js';
import { add3 as add, cross3 as cross, dot3 as dot, norm3 as unit, scale3 as scale } from './gl-math.js';
import { ballSheet } from './skin-ball.js';
import { createRest } from './in-steps.js';
import { isMouth, makeWorld } from './unfold-handle-cell.js';
import { HORN_LOG, ballReach } from './unfold-lead.js';

/** The kinds of ends in the order that a cell has them round it (unfold-handle-cell.js, rimSides), and the figure and the front too. */
const STAGE = { cuff: 0, point: 1, open: 2, mirror: 3, cross: 4 };
/** Toward the eye. */
const EYE = [0, 1, 0];

/** The front's ends from the first of the cell's on; null where they come round in another order. */
function inTurn(ends) {
  const n = ends.length, first = Math.max(0, ends.findIndex((e, i) => STAGE[e.kind] < STAGE[ends[(i + n - 1) % n].kind])), list = ends.map((_, i) => ends[(first + i) % n]);
  return list.every((e, i) => e.kind in STAGE && (!i || STAGE[list[i - 1].kind] <= STAGE[e.kind])) ? list : null;
}

/** The axes of an end on its ball, as skin-ball.js has them: E across it, the way that the ends go round, and N toward the eye. */
const axesOf = (D) => { const N = unit(add(EYE, scale(D, -dot(EYE, D)))); return { E: cross(N, D), N }; };

/** The cross-cap e of the ball as a port and the half of a tube on it: { port, tube }. */
function capOn(ball, e) {
  const port = { ...e, kind: 'port', rimH: ball.R * Math.cos(e.thB), rimR: ball.R * Math.sin(e.thB), blend: 0 }, at = crosscapPoint(ball, e), { E, N } = axesOf(e.dir);
  // (the cap's own angle begins at the way its front is turned: gl3-mesh.js)
  const f1 = unit(add(e.front, scale(e.dir, -dot(e.front, e.dir)))), f2 = cross(e.dir, f1);
  /** The point the part `up` of the way from the foot to the pinched line, the share sig of the half turn round from −E to E, by the side of the eye (1) or by the other (0). */
  const half = (up, sig, piece) => { const c = -Math.cos(Math.PI * sig), s = (piece ? 1 : -1) * Math.sin(Math.PI * sig), v = [0, 1, 2].map((i) => c * E[i] + s * N[i]); return at(1 - up, Math.atan2(dot(v, f2), dot(v, f1))); };
  const way = (sig) => Array.from({ length: 25 }, (_, i) => half(i / 24, sig, 1));
  return { port, tube: { c: e.c, x: port, half: () => half, path: [...way(0), ...way(1).reverse().slice(1)] } };
}

/** A circle on the ball's end e: its neck's rim, once round. */
const ringOf = (ball, e, many = 96) => { const { E, N } = axesOf(e.dir); return Array.from({ length: many + 1 }, (_, i) => { const a = (2 * Math.PI * (i % many)) / many, x = e.rimR * Math.cos(a), y = e.rimR * Math.sin(a); return [0, 1, 2].map((k) => ball.c[k] + e.dir[k] * e.rimH + x * E[k] + y * N[k]); }); };

/**
 * The mesh of the cell and where its points are, with every edge halved, and halved again, that the figure bends well away from: where the ends stand in rings the seam swings from
 * ring to ring in a few of the mesh's steps. An edge of the rim lies on another, over a seam or round a handle's tube, and both are halved or neither.
 *   stand   (u, piece) => where the point u of the cell is on the leaf `piece`
 */
function* finer(W, { scene: { hyp: { mesh } }, pos, stand }, size, rest) {
  const { normals } = W.cell, U = [...mesh.U], piece = [...mesh.piece], fade = mesh.fade ? [...mesh.fade] : null, P = [...pos], on = (v) => normals.findIndex((nm) => Math.abs(form([U[3 * v], U[3 * v + 1], U[3 * v + 2]], nm)) < 1e-9 * U[3 * v + 2]);
  // (the points stay where they are, and so an edge that is straight enough is so for good: a round looks at what the one before it has cut, and at no other)
  let tri = [...mesh.tri];
  const straight = new Set(), whole = [], keyOf = (a, b) => (a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a);
  for (let round = 0; round < 4; round++) {
    const edges = new Map(), told = new Map(), spot = (v) => [0, 1, 2].map((i) => Math.round((P[3 * v + i] / size) * 1e6)).join();
    for (let t = 0; t < tri.length; t += 3) {
      if (!(t & 511)) yield* rest();
      for (let i = 0; i < 3; i++) { const a = tri[t + i], b = tri[t + ((i + 1) % 3)], k = keyOf(a, b), e = edges.get(k); if (e) e.rim = false; else edges.set(k, { a, b, rim: true, mid: -1 }); }
    }
    let any = false, asked = 0;
    for (const e of edges.values()) {
      if (!(asked++ & 15)) yield* rest();
      const { a, b, rim } = e, long = Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
      if (!(long > 0.02 * size) || straight.has(keyOf(a, b))) continue;
      const pair = rim ? [spot(a), spot(b)].sort().join('|') : '';
      let u = onSheet([0, 1, 2].map((i) => U[3 * a + i] + U[3 * b + i]));
      if (rim) { const s = on(a); if (s >= 0 && s === on(b)) u = footOn(normals[s], u); }
      // (the hinge's points are the cell's: an edge from one of them to its mirror image is on that)
      const leaf = Math.max(piece[a], piece[b]), q = stand(u, leaf), off = Math.hypot(...[0, 1, 2].map((i) => q[i] - (P[3 * a + i] + P[3 * b + i]) / 2)), bends = rim && told.has(pair) ? told.get(pair) : off > 0.08 * long;
      if (rim) told.set(pair, bends);
      if (!bends) { straight.add(keyOf(a, b)); continue; }
      any = true; e.mid = U.length / 3;
      U.push(...u); P.push(...q); piece.push(leaf); if (fade) fade.push((fade[a] + fade[b]) / 2);
    }
    if (!any) break;
    const out = [];
    for (let t = 0; t < tri.length; t += 3) {
      if (!(t & 1023)) yield* rest();
      const v = [tri[t], tri[t + 1], tri[t + 2]], m = [0, 1, 2].map((i) => edges.get(keyOf(v[i], v[(i + 1) % 3])).mid), many = m.filter((x) => x >= 0).length;
      if (!many) { whole.push(...v); continue; }
      if (many === 3) { out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); continue; }
      // (turned so that its first edge is halved, and with two of them its last too)
      const i = many === 1 ? m.findIndex((x) => x >= 0) : (m.findIndex((x) => x < 0) + 2) % 3, [a, b, c] = [v[i], v[(i + 1) % 3], v[(i + 2) % 3]], ab = m[i], ca = m[(i + 2) % 3];
      if (many === 1) out.push(a, ab, c, ab, b, c);
      else out.push(a, ab, ca, ab, b, c, ab, c, ca);
    }
    tri = out;
  }
  tri = [...whole, ...tri];
  yield* rest();
  const n = U.length / 3, X = new Float64Array(3 * n), uv = new Float32Array(2 * n);
  for (let v = 0; v < n; v++) { if (!(v & 1023)) yield* rest(); const x = apply(W.A, [U[3 * v], U[3 * v + 1], U[3 * v + 2]]); if (piece[v]) x[0] = -x[0]; X.set(x, 3 * v); uv[2 * v] = x[0] / (1 + x[2]); uv[2 * v + 1] = x[1] / (1 + x[2]); }
  yield* rest();
  const fine = { ...mesh, n, X, U: Float64Array.from(U), uv, piece: Uint16Array.from(piece), tri: Uint32Array.from(tri), ...(fade ? { fade: Float32Array.from(fade) } : {}) };
  return { scene: { n, hyp: { mesh: fine, handle: { W } }, M: { xy: uv, tri: fine.tri } }, pos: Float32Array.from(P), stand };
}

export function* bodySheet(ends, tagOf, P) {
  const ball = P.pieces.length === 1 ? P.pieces[0] : null, list = inTurn(ends), many = (kind) => list.filter((e) => e.kind === kind).length;
  if (!list || !ball || ball.shape || !(ball.R > 0)) return null;
  const plain = Array.from({ length: many('mirror') }, () => []), parts = { handles: many('cuff') / 2, cross: many('cross'), cones: list.filter((e) => e.kind === 'point').map((e) => e.order), funnels: many('open'), mirrors: plain, axes: plain.map(() => ({ q: 2, p: 2, side: [] })) };
  const W = makeWorld('body', parts);
  if (!W || W.sides.some((_, s) => !(form([0, 0, 1], W.cell.normals[s]) > 0))) return null;
  yield;
  const caps = ball.ends.filter((e) => e.kind === 'cross').map((e) => capOn(ball, e)), own = ball.ends.map((e) => (e.kind === 'crown' ? { ...e, kind: 'mirror' } : e.kind === 'cross' ? caps.find((x) => x.tube.c === e.c).port : e));
  // (with as many rings as Unfold's own, and a horn's end in whole triangles: this sheet is laid on the figure here, and neither made finer for it nor rid of its slivers by skin-smooth.js and
  // skin-even.js. A coarse one has parts turned over as soon as a Length is pulled out)
  const rest = createRest(), laid = yield* ballSheet({ ...P, pieces: [{ ...ball, ends: own }], tubes: [...(P.tubes || []), ...caps.map((x) => x.tube)] }, W, list.map(({ kind, f, c, s }) => (kind === 'point' ? { f } : kind === 'cuff' ? { c, s } : { c })), plain.map(() => null), rest, [], { share: 1, across: false });
  if (!laid || !laid.pos.every(Number.isFinite)) return null;
  yield;
  // (where all the ends stand in the picture's plane the mesh is fine enough as it is)
  const sheet = own.every((e) => Math.abs(e.dir[1]) < 1e-6) ? laid : yield* finer(W, laid, ball.R, rest);
  yield;
  // (the cell's ends in their order, as the front's are: a cone point is known by its number, every other end by its side)
  const tags = new Map(), at = [], key = (e) => (e.kind === 'point' ? 'f' + e.cls : 's' + e.side);
  W.sides.forEach(({ type, cone }, s) => { if (cone >= 0) at.push({ kind: 'point', cls: cone }); if (type !== 'outer' && type !== 'inner') at.push({ kind: type, side: s }); });
  list.forEach((e, i) => tags.set(key(at[i]), tagOf(e)));
  const reach = ballReach({ R: ball.R, ends: own }, HORN_LOG), { mouths, depth, cell } = W, waists = W.sides.flatMap(({ type }, s) => (type === 'open' ? [cell.normals[s]] : []));
  /** In a handle's tube, on a cross-cap, or beyond the waist of a funnel: there the figure is no height over the ball. */
  const beside = (u) => mouths.some((m) => form(u, m.n) < Math.sinh(depth) - 1e-9) || waists.some((n) => form(u, n) < 1e-9);
  /** On a round body, a spike or a neck a place goes straight out from the ball's middle, or in; and beside those it goes where the sheet has it. */
  const onto = (p, u, leaf) => { if (beside(u)) return sheet.stand(u, leaf); const v = [p[0] - ball.c[0], p[1] - ball.c[1], p[2] - ball.c[2]], l = Math.hypot(v[0], v[1], v[2]), k = l > 0 ? reach(scale(v, 1 / l)) / l : 1; return [ball.c[0] + k * v[0], ball.c[1] + k * v[1], ball.c[2] + k * v[2]]; };
  return {
    scene: sheet.scene, pos: sheet.pos, onto, tagAt: (e) => tags.get(key(e)),
    crowns: list.flatMap((e, i) => { const end = e.kind === 'mirror' && ball.ends.find((x) => x.kind === 'crown' && x.c === e.c); return end ? [{ s: at[i].side, end }] : []; }),
    rails: ball.ends.filter((e) => e.kind === 'mirror' && !e.flare).map((e) => ({ points: ringOf(ball, e), closed: true })),
    seams: ball.ends.filter((e) => e.kind === 'cross').map((e) => ({ points: [-1, 1].map((k) => add(ball.c, scale(e.dir, ball.R + e.H + k * e.k))), closed: false })),
  };
}
