// skin-mouth.js — the print by the mouth of an open end: where a point of the sheet stands on a crown that has a corner at infinity. Pure: no DOM, no WebGL.
//
// A mirror's loop with a corner at infinity runs up both sides of an open end there (open-end.js), and the sheet's needle goes up between them. Where the one began the lines of the print had spikes: on
// 333∗∞, o∗∞ and 22∗∞ the edges of the Pebbles ended in teeth, and a line of the Quotient came to a point and ran back (QUEUE.md, item 61, met on Fri 25 Dec 2026). A sheet is told onto its figure from its rim
// (skin-ball.js, crownWay in unfold-lead.js; the plates' and the tubes' own ways in unfold-lead-hyp.js), and the rim turns by a quarter within a hundredth of the figure at each side of the mouth. That bend
// was carried in over the whole crown, down the cup as far as its neck: beside it a line of the pattern turned by up to 170 degrees within three pixels of his screen.
//
// So the crown is laid out once more. Its part of the sheet, as it stands, is a mesh of its own, with the rim cut fine, and each of its points goes, over and over, to the middle of its neighbours in the pattern, as
// on a figure with a cross-cap (skin-relax.js). A point of a mirror slides along it. A cone point, a corner, the line that the crown hangs on and the end's last pale stretch stay. What comes to rest has no bend that
// the figure has not, and a line comes to the mirror at the angle that it has in the pattern. Then a point of the sheet stands where that has its place: the sheet's own points and their places are what they were,
// a Length and a Twist move them as they did, and what is no such crown is let be. As an end pales its points go back to where they stood, for there the sheet is cut off, and Unfold goes by that last row.
//
//   evenMouths(sheet, map, ends, size, rest)   -> in steps (in-steps.js), the sheet with another `stand`, and its `pos` by that; null where it has no such crown
//       sheet   what skin-twin.js has made: { scene, pos, stand, … };  map: the surface's own at home (skin-map.js);  ends: what of the figure runs on for ever (rim.js, openEndsOf);  size: the figure's

import { smoothstep } from './gl-math.js';
import { ORIGIN, footOn, mdot, unitPt, windOf } from './hyp.js';
import { createRest } from './in-steps.js';
import { endLeft } from './open-end.js';
import { sewnOf } from './skin-cross.js';
import { createSheet } from './skin-cut.js';
import { between, createRelaxer } from './skin-relax.js';
import { leafAt, twinsOf, whereShown } from './skin-shown.js';
import { towardRim } from './vendor/folding/hyperbolic/kaleido.js';

/** An edge of the crown's rim is halved until its middle stands no farther than this from the figure's own, or it is no longer than that: shares of the figure's size (0.001 is half a pixel of his laptop's). */
const OFF = 0.001, SHORT = 0.016;
/** How far up in an end the point is by which its rows are told; and from which share of its length on they are brought level. */
const FAR_UP = 10, WELL = 0.15;
/** From this share of its length on an end stands as it stood; and so does what stood at its tip, beginning here. */
const BACK = 0.75, TIP = 0.95;

const next = (h) => (h % 3 === 2 ? h - 2 : h + 1), last = (h) => (h % 3 ? h - 1 : h + 2);
const spot = (A, v) => [A[3 * v], A[3 * v + 1], A[3 * v + 2]];

export function* evenMouths(sheet, map, ends, size, rest = createRest()) {
  const { scene, stand } = sheet, { mesh, handle: { W } } = scene.hyp, { sides, cell: { normals } } = W, p = [0, 0, 0], endless = (s) => sides[s % sides.length].cornerOrder === Infinity;
  const mouths = map.ends.filter((e) => e.kind === 'crown' && e.to.sides.some((s) => endless(s) || endless(s + 1))).map((e) => e.q);
  if (!mouths.length) return null;
  const waists = normals.filter((_, s) => sides[s].type === 'open'), seams = normals.filter((_, s) => sides[s].type === 'outer' || sides[s].type === 'inner');
  /** Which such crown the point u of the cell is on, −1: none. (What lies beyond a funnel's waist is on none.) */
  const crownAt = (u) => (waists.some((n) => mdot(u, n) < -1e-9) ? -1 : mouths.indexOf(map.patchOf(u)));
  /** The leaf that a point is asked on: a point of a seam is one point, and both leaves have it from the same. */
  const leafOf = (u, leaf) => (leaf && !seams.some((n) => Math.abs(mdot(u, n)) < 1e-9 * u[2]) ? 1 : 0);
  const cutting = createSheet(scene, sheet.pos, (_, u, leaf) => stand(u, leaf));
  cutting.cut(map.lines);
  yield* rest();
  const crowns = yield* crownsOf(cutting.done(), crownAt, stand, size, rest), n = crowns.piece.length, P = new Float64Array(3 * n), level = yield* endsLevel(sheet, map, ends, leafOf, rest);
  yield* rest();
  const { sewn, mirrors, still } = sewnOf(crowns, scene, rimOf(crowns));
  for (const v of sharedBy(crowns)) still.add(v);
  for (let v = 0; v < n; v++) { if (!(v & 127)) yield* rest(); P.set(map.place(level(spot(crowns.U, v), crowns.piece[v]), crowns.piece[v], p), 3 * v); }
  const relaxer = yield* createRelaxer({ pos: crowns.pos, tri: crowns.tri, sewn, mirrors: mirrors.map(({ points }) => points), still }), Q = yield* relaxer.settleSmall(P);
  yield* rest();
  /** The figure's own point between some of the mesh, by where they are on the cell. */
  const amid = (v, as, leaf) => { const u = [0, 0, 1]; v.forEach((i, j) => { for (let k = 0; k < 2; k++) u[k] += (as[j] * crowns.U[3 * i + k]) / crowns.U[3 * i + 2]; }); return stand(unitPt(u), leaf); };
  const shown = yield* whereShown(crowns, Q, sewn, { amid, onto: sheet.onto, spikes: sheet.spikes.filter((x) => !x.low) }, rest), pos = new Float32Array(3 * mesh.n), needles = ends.filter((e) => e.pow === 1);
  // (as an end pales it goes back to where it stood: at its tip the sheet is cut off as it was, and what opens it finds the same rows there, whose places in the pattern run up into the thousands)
  const now = (u, leaf) => {
    const c = crownAt(u);
    if (c < 0) return stand(u, leaf);
    const l = leafOf(u, leaf), is = shown(map.place(u, l, p), l, c), was = stand(u, l), left = Math.min(...needles.map((e) => Math.min(endLeft(upOf(e, is) / BACK), 1 - smoothstep(TIP, 1, upOf(e, was)))));
    if (left === 1) return is;
    return left > 0 ? sheet.onto(is.map((x, k) => was[k] + left * (x - was[k]))) : was;
  };
  for (let v = 0; v < mesh.n; v++) { if (!(v & 31)) yield* rest(); pos.set(now(spot(mesh.U, v), mesh.piece[v]), 3 * v); }
  return { ...sheet, pos, stand: now };
}

/**
 * The points that two crowns share. Those of a tube hang on one line, and it stays as well: the scissors part the tube along it. (Left free it came to rest aslant: on ∗∞∞∗∞∞ and ∗3∞∗3∞ the cut, which had been level, rose by 0.3 of the
 * figure's size from the one side of the tube to the other.)
 */
const sharedBy = ({ tri, piece, crown }) => { const on = new Int32Array(piece.length).fill(-1), out = new Set(); tri.forEach((v, h) => { const c = crown[Math.floor(h / 3)]; if (on[v] < 0) on[v] = c; else if (on[v] !== c) out.add(v); }); return out; };
/** The edges that only one triangle has, as skin-cross.js reads them. */
const rimOf = (mesh) => { const out = []; mesh.twin.forEach((g, h) => { if (g < 0) out.push({ a: mesh.tri[h], b: mesh.tri[next(h)], leaf: leafAt(mesh, h) }); }); return out; };

/**
 * The crowns of a sheet as a mesh of their own, { U, piece, pos, tri, twin, crown } (skin-shown.js; U: each point in the cell); crownAt(u): the number of the one that a point of the cell is on, −1: none. The rims are cut fine, so that
 * they turn by the mouth as the figure does. And two triangles have the other diagonal of their four corners wherever the angles across from the one they share are more than half a turn together (Delaunay): then each point is drawn to
 * its neighbours by weights that are none less than nothing (skin-relax.js), however thin the triangles were. (The line between two crowns stays one of edges.)
 */
function* crownsOf(sheet, crownAt, stand, size, rest) {
  const U = [], piece = [], pos = [], T = [], crown = [], to = new Int32Array(sheet.piece.length).fill(-1), add = (u, leaf, p) => { U.push(u[0], u[1], u[2]); pos.push(p[0], p[1], p[2]); return piece.push(leaf) - 1; };
  /** The middle of these points of the cell. */
  const middle = (A, ...v) => { let x = 0, y = 0; for (const i of v) { x += A[3 * i] / A[3 * i + 2]; y += A[3 * i + 1] / A[3 * i + 2]; } return unitPt([x, y, v.length]); };
  for (let t = 0; t < sheet.tri.length; t += 3) {
    if (!(t & 255)) yield* rest();
    const v = [sheet.tri[t], sheet.tri[t + 1], sheet.tri[t + 2]], on = crownAt(middle(sheet.U, ...v));
    if (on < 0) continue;
    crown.push(on);
    for (const i of v) T.push(to[i] < 0 ? (to[i] = add(spot(sheet.U, i), sheet.piece[i], spot(sheet.pos, i))) : to[i]);
  }
  yield* rest();
  const twin = twinsOf(T, piece.length), mesh = { U, piece, pos, tri: T, twin, crown }, pair = (h, g) => { twin[h] = g; if (g >= 0) twin[g] = h; };
  for (let h = 0; h < T.length; h++) while (twin[h] < 0) {
    const nh = next(h), a = T[h], b = T[nh], c = T[last(h)], [ax, ay, az] = spot(pos, a), [bx, by, bz] = spot(pos, b);
    if (Math.hypot(ax - bx, ay - by, az - bz) <= SHORT * size) break;
    yield* rest();
    const u = middle(U, a, b), leaf = leafAt(mesh, h), p = stand(u, leaf);
    if (Math.hypot(p[0] - (ax + bx) / 2, p[1] - (ay + by) / 2, p[2] - (az + bz) / 2) <= OFF * size) break;
    // (a b c in two at the new point v: h runs to it now, and k on from it)
    const v = add(u, leaf, p), k = T.push(v, b, c) - 3;
    T[nh] = v; twin.push(-1, -1, -1); crown.push(crown[Math.floor(h / 3)]);
    pair(k + 1, twin[nh]); pair(k + 2, nh);
  }
  const queue = [], waits = new Uint8Array(T.length);
  for (let h = 0; h < T.length; h++) if (twin[h] > h) { queue.push(h); waits[h] = 1; }
  /** The cotangent of the corner c on the figure, across from the edge from a to b. */
  const cot = (c, a, b) => {
    const x = pos[3 * a] - pos[3 * c], y = pos[3 * a + 1] - pos[3 * c + 1], z = pos[3 * a + 2] - pos[3 * c + 2], u = pos[3 * b] - pos[3 * c], v = pos[3 * b + 1] - pos[3 * c + 1], w = pos[3 * b + 2] - pos[3 * c + 2];
    return (x * u + y * v + z * w) / Math.max(1e-300, Math.sqrt((y * w - z * v) ** 2 + (z * u - x * w) ** 2 + (x * v - y * u) ** 2));
  };
  for (let left = 20 * T.length; queue.length && left > 0; left--) {
    if (!(left & 63)) yield* rest();
    const h = queue.pop(), g = twin[h];
    waits[h] = 0;
    if (g < 0) continue;
    const nh = next(h), ng = next(g), lh = last(h), lg = last(g), a = T[h], b = T[nh], c = T[lh], d = T[lg], ad = twin[ng], bc = twin[nh];
    if (!(cot(c, a, b) + cot(d, a, b) < -1e-9) || crown[Math.floor(h / 3)] !== crown[Math.floor(g / 3)] || leafAt(mesh, h) !== leafAt(mesh, g) || (ad >= 0 && T[last(ad)] === c) || (bc >= 0 && T[last(bc)] === d)) continue;
    // (and on the cell, where the edges are straight, the two others have to run the same way round)
    const way = Math.sign(windOf(U, a, b, c)), least = 1e-9 * U[3 * a + 2] * U[3 * b + 2] * U[3 * c + 2];
    if (!(way * windOf(U, a, d, c) > least) || !(way * windOf(U, d, b, c) > least)) continue;
    T[nh] = d; T[ng] = c;
    pair(h, ad); pair(g, bc); pair(nh, ng);
    for (const e of [h, g, lh, lg]) if (twin[e] >= 0 && !waits[e] && !waits[twin[e]]) { waits[e] = 1; queue.push(e); }
  }
  return { ...mesh, U: Float64Array.from(U) };
}

/**
 * -> (u, leaf) => the point of the cell that u goes to for the ends of the crowns to be cut off level before they come to rest. On the cell and on the figure an end's last row is straight across, but the map draws the two sides of a
 * needle out unlike, one by up to three times as much as the other: so in the pattern it lies aslant, and before a row that does what comes to rest would be folded. So the points of an end go on, each along its own way out to the corner
 * and the more the farther up they are, until the last row is level, as far up as its farthest point was. (Of a point on a seam both leaves say the same. The sheet's own points stay where they are on the cell.)
 */
function* endsLevel({ scene: { hyp: { mesh, handle: { W } } }, pos }, { place }, ends, leafOf, rest) {
  const { sides, cell: { ideal, xi, normals, k } } = W, two = new Float64Array(6), D = new Float64Array(9), isSeam = (s) => sides[s].type === 'outer' || sides[s].type === 'inner';
  // (a point far up beside each corner, on the seam that runs there, for that is one line on both leaves, or on a mirror: in the cell, and in the pattern on either leaf. How low another point is in the end is told by how far it is from there)
  const tips = sides.flatMap((_, s) => {
    if (!ideal[s]) return [];
    const u = towardRim(footOn(ORIGIN, normals[[s, (s + k - 1) % k].find(isSeam) ?? s]), xi[s], FAR_UP);
    return [{ xi: xi[s], u, p: [place(u, 0), place(u, 1)], first: 0, last: Infinity, least: Infinity, part: 1 }];
  }), of = (u) => tips.reduce((a, b) => (mdot(u, b.xi) > mdot(u, a.xi) ? b : a)), on = [];
  /** How much farther from there the point is in the pattern than in the cell. */
  const drawn = (u, leaf, end) => { const l = leafOf(u, leaf); two.set(place(u, l)); two.set(end.p[l], 3); between(two, 0, 3, D); return -D[8] / mdot(u, end.u); };
  yield* rest();
  for (let v = 0; v < mesh.n; v++) if (ends.some((e) => upOf(e, spot(pos, v)) > WELL)) { const u = spot(mesh.U, v), end = of(u), low = -mdot(u, end.u); on.push([v, u, end, low]); end.first = Math.max(end.first, low); end.last = Math.min(end.last, low); }
  for (const [v, u, end, low] of on) if (low < 1.05 * end.last) end.least = Math.min(end.least, drawn(u, mesh.piece[v], end));
  const level = (u, leaf) => {
    const end = of(u), low = -mdot(u, end.u);
    if (!(low < end.first)) return u;
    // (by as much as the last row has to go on where this way comes to it, or by its share of that lower down: so no point overtakes the next)
    const up = Math.min(1, Math.log(end.first / low) / Math.log(end.first / end.last)), far = Math.log(drawn(towardRim(u, end.xi, Math.log(low / end.last)), leaf, end) / end.least);
    return towardRim(u, end.xi, end.part * up * Math.max(0, far));
  }, U = Float64Array.from(mesh.U), over = new Set();
  // (a triangle that is a sliver from the start may go over where its corners go on by unlike ways: then all of that end goes on by less)
  for (let r = 0; r < 12 && (!r || over.size); r++) {
    for (const end of over) end.part *= 0.8;
    over.clear();
    for (let v = 0; v < mesh.n; v++) { if (!(v & 31)) yield* rest(); U.set(level(spot(mesh.U, v), mesh.piece[v]), 3 * v); }
    for (let t = 0; t < mesh.tri.length; t += 3) { const v = [mesh.tri[t], mesh.tri[t + 1], mesh.tri[t + 2]]; if (!(windOf(U, ...v) * windOf(mesh.U, ...v) > 0)) for (const i of v) over.add(of(spot(mesh.U, i))); }
  }
  return level;
}
/** How far up the open end `end` (rim.js, openEndsOf) the point p stands: 0 at its mouth, 1 at its tip; −1 for what is beside it. */
const upOf = ({ at, way }, p) => { const v = [p[0] - at[0], p[1] - at[1], p[2] - at[2]], t = v[0] * way[0] + v[1] * way[1] + v[2] * way[2], ww = way[0] ** 2 + way[1] ** 2 + way[2] ** 2; return v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - t * t / ww < 0.16 / ww ? t : -1; };
