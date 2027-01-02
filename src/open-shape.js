// open-shape.js — a surface as Unfold opens it: the page's own figure, cut into one tile and laid flat, and the copies of the tile. Pure: no DOM, no GL.
//
// His words of Wed 23 Dec 2026: "make sure that all catalog surfaces and all the surfaces I've opened … have consistent unfolding visualizations … also maybe redo the
// unfolding animations to be more pretty". Until then a surface opened in one of two ways: a dozen of them in their print, by a fold that each had to itself, and all the
// others as a sheet of paper that first became another shape. Now there is one way. The figure that stands on the page is the one that opens, in the print it wears: its
// back stays whole and is the middle of the tile, its front is cut from the middle and turns outward in petals (open-sheet.js), and bends no more than it has to
// (unbend.js). Then the copies come out from under one another (open-copies.js).
//
//   openParts(figure, { pole, sheet })     in steps (in-steps.js): all of it that does not depend on where the pattern is looked at from
//        figure           { plane, pos, places, standard, folded, tri, fade, piece, rails, pinch, home, ends }: what open-sheet.js takes, its points in the PAPER frame: the
//                         figure's middle at the origin, its size 1, x to the right, y up and z to the eye that looks at its front; `home` carries its places to the pattern
//        pole             on the hyperbolic plane, which disc it opens into: 1 Poincaré's, 0 Klein's (disc-pole.js). The tile's frame, its cut and its copies are the same in both
//        sheet            the open sheet of the same figure, where it is there already (of the other disc's opening)
//        exact            function* (into, ring, rest) -> (g, p) => what the motion g is meant to be, or null where the pattern has no such motion (open-exact.js)
//        -> { plane, n, tri, uv, places, closed, into, wide, broad, reach, size, unit, turn3, petals, outward, ways, ring, unbend, seams, left, rims, comma, flat, copiesTo(far), … } or null.
//           beyond: the tile is not the one that the closed figure wears, but its mirror image; uv: where a point lies in Poincaré's disc, `wide` how far that goes out; broad: how far it goes out in the disc it opens into;
//           into: from the tile's frame to the figure's places; outward: is the front of a triangle the figure's outside; left: how much there is left to see of a point
//           where an end runs on for ever (null: of all of it all); rims: its mirrors' rims and the lines it passes through itself along, as points of the tile; edges: its border, stretch by
//           stretch (open-edges.js, edgesOf); comma: where its motif lies (open-comma.js)
//   openMesh(opening)     the mesh on its way, at(t): 1 closed, 0 flat
//   paperOf(worn, behind)  that figure, of the page's own as it wears its print (skin-sheet.js); behind: turned round, for an eye that looks at it from behind.  paperAxes(behind): the PAPER frame's axes then
//
// THE TILE'S OWN FRAME. The open tile lies with its middle at the origin and as the figure's back lay, so that it opens without a roll; seen from the eye it shows the
// pattern as it is, and not its mirror image. A place of the tile is told there. The picture unit: the picture's half height (0.47 of it), as printFrame has it
// (printed-unfold.js): the flat tile is `size` times its place in the flat picture, which on the hyperbolic plane is the disc of its pole.

import { I3, PLANES, apply, det, mul, onto } from './three-planes.js';
import { carried, middleOfPlaces, openSheet } from './open-sheet.js';
import { wayOf } from './open-glue.js';
import { turnsOf, unbendOf } from './unbend.js';
import { finer, settled } from './open-fine.js';
import { openCopies, seamsOf, waysOf } from './open-copies.js';
import { edgesOf } from './open-edges.js';
import { commaSought } from './open-comma.js';
import { facesOf } from './open-faces.js';
import { seenAt } from './disc-pole.js';
import { closedSeams, computeSeamNormals } from './double-mesh.js';
import { partedBy } from './seam-light.js';
import { leftAt } from './rim.js';
import { createRest } from './in-steps.js';
import { smooth } from './vendor/zipper/geo/vec.js';

/** The open tile reaches so far from the picture's middle, of its half height. */
const FILL = 0.93, FILL_FLAT = 0.86;
/** An end that fades on the closed figure is whole when so much of the way is made. */
export const WHOLE = 0.25;
/** The paper frame's axes in the figure's own world: the eye that looks at the front of a figure stands in +y, and z is up. */
export const PAPER = Object.freeze({ r: [-1, 0, 0], u: [0, 0, 1], e: [0, 1, 0] });
/** The same frame for an eye that looks from behind: turned half round about its upright. */
const ROUND = Object.freeze({ r: [1, 0, 0], u: [0, 0, 1], e: [0, -1, 0] });
export const paperAxes = (behind) => (behind ? ROUND : PAPER);
/** A point there, and back. */
const faceRound = ([x, y, z]) => [-x, y, -z];
/** A figure as the paper has it, seen from behind: what was its back is its front, and is what is cut. */
const fromBehind = (f) => ({ ...f, behind: true, pos: f.pos.map((v, i) => (i % 3 === 1 ? v : -v)), rails: f.rails.map((l) => l.map(faceRound)), pinch: f.pinch.map((l) => l.map(faceRound)), world: (p) => f.world(faceRound(p)) });

/** Points of the figure's own world as the paper has them: its middle at the origin, its size 1. */
const inPaper = ({ centre: [cx, cy, cz], radius }, X) => { const out = new Float64Array(X.length), k = 1 / radius; for (let i = 0; i < X.length; i += 3) { out[i] = -(X[i] - cx) * k; out[i + 1] = (X[i + 2] - cz) * k; out[i + 2] = (X[i + 1] - cy) * k; } return out; };
/**
 * Which side of a shut shape's triangles is its outside: 1, their front, or 2, their back. X: its points; w: its middle and size, where it has the figure's own world, and neither where it has the paper's frame.
 * (On the page's shapes a ball's triangles lie one way round and a plate's the other. Until Thu 24 Dec 2026 the stage took them all for a ball's, and under Plain the plate ∗2223 stood there in its inside's
 * sand, with the scissors on or put away again, and turned teal as it began to open)
 */
export const sideOf = (w, X, tri) => (outwardOf(w.radius ? inPaper(w, X) : X, tri) ? 1 : 2);

/** The figure that open-sheet.js takes, of the page's own as it wears its print: a shape of skin-sheet.js (wornShape); or of a drawing that is a printed mesh (printed-unfold.js), which has the paper's frame itself. */
export const paperOf = (w, behind = false) => { const f = w.radius ? standsOf(w) : leavesOf(w); return behind ? fromBehind(f) : f; };
function standsOf(w) {
  const m = w.mesh.at(1), plane = PLANES[w.kappa], n = m.pos.length / 3, pos = inPaper(w, m.pos), k = 1 / w.radius, [cx, cy, cz] = w.centre;
  const turn = (v) => [-(v[0] - cx) * k, (v[2] - cz) * k, (v[1] - cy) * k], line = ({ points, closed }) => { const out = points.map(turn); if (closed) out.push(out[0]); return out; };
  const three = (a) => Array.from({ length: n }, (_, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]]), places = three(m.places), folded = !!m.cellAt;
  return { plane, pos, places, standard: folded ? three(m.cellAt) : places, folded, tri: Array.from(m.tri), fade: m.fade || null, piece: m.piece || null, rails: (w.rails || []).map(line), pinch: (w.seams || []).map(line), home: w.home, ends: w.ends || [], world: ([x, y, z]) => [cx - x / k, cy + z / k, cz + y / k] };
}

const threes = (a) => Array.from({ length: a.length / 3 }, (_, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]]);
/** The same of a body with a back and a front leaf and no ends: oo, ooo, a cushion. */
function leavesOf(w) {
  const { pos, tri, places, piece, cellAt } = w.mesh.at(1);
  return { plane: PLANES[1], pos: Float64Array.from(pos), places: threes(places), standard: threes(cellAt), folded: true, tri: Array.from(tri), fade: null, piece, rails: [], pinch: [], home: w.home, ends: [], world: (p) => p };
}

/** So many triangles are asked for it, the nearest to the tile's middle. */
const ASKED = 40;
/** The motion that carries the tile's frame to the figure's places: told by triangles whose corners are the figure's own, the largest near the middle. */
function* backTo(plane, O, places, rest) {
  const { tri, from } = O, P = O.places;
  if (!O.petals) return I3;
  const off = Float64Array.from(P, (p) => plane.dist(O.middle, p)), near = [];
  yield* rest();
  // (in rounds, each twice as wide as the one before, until there are enough)
  for (let wide = Math.max(...O.border.map((b) => off[b.from])) / 8, had = 0; near.length < 4 * ASKED && had < 8; wide *= 2, had++) {
    near.length = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t], b = tri[t + 1], c = tri[t + 2];
      if (off[a] > wide || from[a] < 0 || from[b] < 0 || from[c] < 0) continue;
      const l = plane.dist(P[a], P[b]), h = plane.dist(P[a], P[c]);
      if (l > 1e-3 && h > 1e-3) near.push({ v: [a, b, c], far: off[a] - Math.min(l, h) });
    }
    yield* rest();
  }
  near.sort((a, b) => a.far - b.far);
  let best = null, least = Infinity, tried = 0;
  for (const { v } of near) {
    const a = v.map((i) => P[i]), b = v.map((i) => places[from[i]]);
    if (Math.abs(plane.dist(a[0], a[1]) - plane.dist(b[0], b[1])) > 1e-5) continue;
    for (const side of [1, -1]) {
      const g = onto(plane, b[0], b[1], a[0], a[1], side), d = plane.dist(plane.unit(apply(g, a[2])), b[2]);
      if (d < least) { least = d; best = g; }
    }
    if (++tried >= ASKED && least < 1e-5) break;
  }
  return least < 1e-3 ? best : null;
}

/** The turn nearest to the matrix M (row by row), the mean of many turns: Horn's quaternion. (`level`: of those that do not roll it in the picture.) */
function turnNear(M, level = false) {
  const [xx, yx, zx, xy, yy, zy, xz, yz, zz] = M;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  // (the largest eigenvalue's vector: by powers of the matrix, moved up so that all its eigenvalues are positive)
  let up = 0; for (const r of N) up = Math.max(up, r.reduce((s, v) => s + Math.abs(v), 0));
  let q = [1, 0.01, 0.02, 0.03];
  for (let k = 0; k < 400; k++) {
    if (level) q[3] = 0;
    const p = N.map((r, i) => r.reduce((s, v, j) => s + v * q[j], up * q[i])), l = Math.hypot(...p) || 1;
    q = p.map((v) => v / l);
  }
  if (level) { const l = Math.hypot(q[0], q[1], q[2]) || 1; q = [q[0] / l, q[1] / l, q[2] / l, 0]; }
  const [s, x, y, z] = q[0] < 0 ? q.map((v) => -v) : q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - s * z), 2 * (x * z + s * y), 2 * (x * y + s * z), 1 - 2 * (x * x + z * z), 2 * (y * z - s * x), 2 * (x * z - s * y), 2 * (y * z + s * x), 1 - 2 * (x * x + y * y)];
}

/**
 * The tile's middle: where the disc is seen from with as much of the tile on one side as on the other (the mean of its places in the picture from there is the middle itself).
 * A horn runs out to the rim from there and draws the middle no farther its way for being long. On the plane and the sphere the middle of what holds it.
 */
function* middleOf(plane, { places, tri }, rest) {
  if (plane.kappa <= 0) return middleOfPlaces(plane, places);
  const m = tri.length / 3, at = new Float64Array(3 * m), how = new Float64Array(m);
  let all = 0, x = 0, y = 0, z = 0;
  for (let f = 0; f < m; f++) {
    const p = places[tri[3 * f]], q = places[tri[3 * f + 1]], r = places[tri[3 * f + 2]], u = p[0] + q[0] + r[0], v = p[1] + q[1] + r[1], w = p[2] + q[2] + r[2], l = Math.sqrt(Math.max(1e-300, w * w - u * u - v * v));
    // (how large it is on the hyperbolic plane: half the product of its two sides and of the sine between, near enough for one so small)
    const size = Math.abs(wayOf(plane, p, q, r)) / 2;
    at[3 * f] = u / l; at[3 * f + 1] = v / l; at[3 * f + 2] = w / l; how[f] = size;
    all += size; x += (size * u) / w; y += (size * v) / w; z += size;
    if (!(f & 255)) yield* rest();
  }
  let c = plane.unit([x, y, z]);
  for (let k = 0; k < 40; k++) {
    const T = plane.toOrigin(c);
    x = y = 0;
    for (let f = 0; f < m; f++) { const a = at[3 * f], b = at[3 * f + 1], d = at[3 * f + 2], h = how[f] / (1 + T[6] * a + T[7] * b + T[8] * d); x += h * (T[0] * a + T[1] * b + T[2] * d); y += h * (T[3] * a + T[4] * b + T[5] * d); }
    x /= all; y /= all;
    c = plane.unit(apply(plane.inv(T), plane.lift(x, y)));
    if (Math.hypot(x, y) < 1e-6) break;
    yield* rest();
  }
  return c;
}

/** How large the triangle of three points in space is. */
const wideOf = (a, b, c) => { const u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => c[k] - a[k]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };

/** How large the triangle of three points of a flat picture is. */
const spanOf = (P, a, b, c) => Math.abs((P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0])) / 2;

/** The other way up is as good for a tile where the mean of its turns is as near to that as the first share of how near it is to the best, and the best has the whole figure lean by more than the second (radians). */
const HARDLY = 0.7, LEANS = 0.5;

/**
 * How the tile is laid down: `lay`, the motion of its places into its own frame, and `turn3`, a turn of the whole closed figure in space that the opening need not make by bending
 * (the figure is turned so by the eye's way: gl3-printed.js). A figure with a front and a back needs none, for the tile's middle is its back and lies as that did; a hat, a
 * plate, a cross-cap is turned to where it faces the eye with the side that it shows it. (Both are the same whichever disc it opens into, by which only `scale` goes: how much
 * larger its flat picture is on the closed figure)
 */
function* layOf(plane, O, pole, rest) {
  const T = plane.toOrigin(yield* middleOf(plane, O, rest)), X = O.closed, { tri, petals } = O, on = yield* carried(plane, T, O.places, rest), flat = on.map(plane.flat), into = pole === 1 ? null : on.map((p) => seenAt(p, pole));
  const use = [];
  let closedArea = 0, flatArea = 0;
  for (let t = 0; t < tri.length; t += 3) {
    if (!(t % 384)) yield* rest();
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    if (petals && X[3 * a + 2] + X[3 * b + 2] + X[3 * c + 2] > 0) continue;
    const ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
    const own = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2, its = plane.kappa < 0 ? wideOf(on[a], on[b], on[c]) : spanOf(flat, a, b, c);
    closedArea += own; flatArea += into ? spanOf(into, a, b, c) : its;
    use.push([a, b, c, Math.sqrt(own * its)]);
  }
  const scale = Math.sqrt(closedArea / Math.max(1e-12, flatArea)), turnBy = (co, si, over) => [co, over ? si : -si, 0, si, over ? -co : co, 0, 0, 0, 1];
  if (petals) {
    // each side of the back's triangles, as it lies in the figure seen from the eye, against its own in the tile: laid down as it is, or turned over
    let a = 0, b = 0, a2 = 0, b2 = 0;
    for (let t = 0; t < use.length; t++) {
      if (!(t & 255)) yield* rest();
      for (let k = 0; k < 3; k++) {
        const p = use[t][k], q = use[t][(k + 1) % 3], dx = X[3 * q] - X[3 * p], dy = X[3 * q + 1] - X[3 * p + 1], fx = flat[q][0] - flat[p][0], fy = flat[q][1] - flat[p][1];
        a += fx * dx + fy * dy; b += fx * dy - fy * dx; a2 += fx * dx - fy * dy; b2 += fx * dy + fy * dx;
      }
    }
    const over = Math.hypot(a2, b2) > Math.hypot(a, b), l = over ? Math.hypot(a2, b2) : Math.hypot(a, b), co = (over ? a2 : a) / l, si = (over ? b2 : b) / l;
    return { lay: mul(turnBy(co, si, over), T), turn3: null, scale };
  }
  // Of all the turns that the triangles make, the mean, with the tile laid down as it is and turned over: what is left of it when the roll in the picture is taken off is the
  // turn of the whole figure in space, and the smaller of the two is taken. (The roll is no turn of the figure: the tile lies so rolled.)
  let best = null;
  const tiltOf = (Q) => Math.acos(Math.max(-1, Math.min(1, (Q[0] + Q[4] + Q[8] - 1) / 2))), nearTo = (Q, M) => Q.reduce((sum, v, k) => sum + v * M[k], 0);
  for (const over of [false, true]) {
    const open = new Float64Array(X.length), M = new Float64Array(9);
    flat.forEach(([x, y], i) => { open[3 * i] = x; open[3 * i + 1] = over ? -y : y; });
    const { R, thin } = yield* turnsOf(X, open, tri, rest);
    use.forEach(([, , , w], t) => { if (!thin[t]) for (let k = 0; k < 9; k++) M[k] += w * R[9 * t + k]; });
    const Q = turnNear(M), roll = Math.atan2(Q[3] - Q[1], Q[0] + Q[4]), co = Math.cos(roll), si = Math.sin(roll), up = mul([co, si, 0, -si, co, 0, 0, 0, 1], Q), tilt = tiltOf(up);
    if (!best || tilt < best.tilt - 1e-6) best = { over, up, tilt, co, si: -si, M, near: nearTo(Q, M) };
  }
  // (on a plate with a horn and a cone point as much of the sheet rolls the one way as the other: the mean hardly tells which way up the tile lies, and it turned over in the picture as it opened. Then it lies as its pattern stands, if the figure leans by no more for that: f∗∞ would go over by 177 degrees)
  const { M, co, si } = best, round = mul([-co, si, 0, -si, -co, 0, 0, 0, 1], M);
  if (best.tilt > LEANS && nearTo(turnNear(round, true), round) > HARDLY * best.near) { const up = turnNear(M, true), tilt = tiltOf(up); if (tilt < best.tilt) best = { over: best.over, up, tilt, co: 1, si: 0 }; }
  return { lay: mul(turnBy(best.co, best.si, best.over), T), turn3: best.tilt > 1e-3 ? best.up : null, scale };
}

/** A polygon (its corners in order, in the plane) as triangles: ear after ear, the best shaped first. */
export function earsOf(P) {
  const area = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
  let sum = 0;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; sum += p[0] * q[1] - p[1] * q[0]; }
  const left = Array.from({ length: P.length }, (_, i) => i), tri = [];
  if (sum < 0) left.reverse();
  const isEar = (k) => {
    const n = left.length, a = left[(k + n - 1) % n], b = left[k], c = left[(k + 1) % n];
    if (!(area(a, b, c) > 1e-14)) return -1;
    for (const p of left) if (p !== a && p !== b && p !== c && area(a, b, p) >= -1e-14 && area(b, c, p) >= -1e-14 && area(c, a, p) >= -1e-14 && !(P[p][0] === P[a][0] && P[p][1] === P[a][1]) && !(P[p][0] === P[b][0] && P[p][1] === P[b][1]) && !(P[p][0] === P[c][0] && P[p][1] === P[c][1])) return -1;
    // (how round it is: its height over its longest side)
    const l = Math.max(Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]), Math.hypot(P[c][0] - P[b][0], P[c][1] - P[b][1]), Math.hypot(P[a][0] - P[c][0], P[a][1] - P[c][1]));
    return area(a, b, c) / (l * l);
  };
  let how = left.map((_, k) => isEar(k));
  while (left.length > 3) {
    let k = 0;
    for (let i = 1; i < left.length; i++) if (how[i] > how[k]) k = i;
    const n = left.length;
    if (how[k] >= 0) tri.push(left[(k + n - 1) % n], left[k], left[(k + 1) % n]);
    left.splice(k, 1); how.splice(k, 1);
    const m = left.length, i = (k + m - 1) % m, j = k % m;
    how[i] = isEar(i); how[j] = isEar(j);
  }
  if (area(left[0], left[1], left[2]) > 0) tri.push(...left);
  return tri;
}

/** The tile's border as few points as draw it: its corners, and between them as many as keep a side in its place wherever a copy lies. */
function rimOf(plane, O, P) {
  const ring = O.round;
  if (!ring) return null;
  const corner = new Set(O.border.map((b) => b.from)), n = ring.length, out = [], most = plane.kappa ? 0.3 : Infinity;
  const first = Math.max(0, ring.findIndex((i) => corner.has(i)));
  // (from corner to corner, a stretch is taken as long as no point between lies off it)
  for (let k = 0; k < n;) {
    const a = ring[(first + k) % n];
    out.push(a);
    let j = k + 1;
    while (j < n && !corner.has(ring[(first + j) % n])) {
      const b = ring[(first + j + 1) % n], l = plane.dist(P[a], P[b]);
      if (l > most) break;
      let off = 0;
      if (l > 1e-9) { const line = plane.line(P[a], P[b]); for (let i = k + 1; i <= j; i++) off = Math.max(off, Math.abs(plane.off(P[ring[(first + i) % n]], line))); }
      if (off > 1.5e-3) break;
      j++;
    }
    k = j;
  }
  return out;
}

/**
 * Is the front of the sheet's triangles the outside of the closed figure? By the volume they enclose. A flat plate (∗n•) encloses none: its outside is the side that it shows the eye, as the page's own figure has
 * it, along the third axis that it is told in. (Until Thu 24 Dec 2026 a digit's last place said it there, and under Plain the plate changed from the one colour to the other at the press)
 */
function outwardOf(X, tri) {
  let v = 0, up = 0, far = 0;
  for (let i = 0; i < X.length; i++) far = Math.max(far, Math.abs(X[i]));
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2];
    v += X[a] * (X[b + 1] * X[c + 2] - X[b + 2] * X[c + 1]) - X[a + 1] * (X[b] * X[c + 2] - X[b + 2] * X[c]) + X[a + 2] * (X[b] * X[c + 1] - X[b + 1] * X[c]);
    up += (X[b] - X[a]) * (X[c + 1] - X[a + 1]) - (X[b + 1] - X[a + 1]) * (X[c] - X[a]);
  }
  return Math.abs(v) > 1e-3 * far ** 3 ? v > 0 : up > 0;
}
/** What the closed figure has of each point, where an end of it runs on for ever and fades (rim.js); null where none does. */
function* leftOf({ ends, world }, closed, rest) {
  if (!ends.length) return null;
  const left = new Float32Array(closed.length / 3);
  for (let i = 0; i < left.length; i++) { left[i] = leftAt(ends, world([closed[3 * i], closed[3 * i + 1], closed[3 * i + 2]])); if (!(i & 127)) yield* rest(); }
  return left.some((v) => v < 1) ? left : null;
}
/** So little is left to see of an end's own rim, all along it. */
const GONE = 0.01;
/**
 * The sides, the mirrors and the border of an open sheet, each side and mirror as the pattern has it, without what lies along the rim of an end: there nothing is left to see. At the tip of a horn
 * the figure is as thin as a mirror's rim, and stands as closed as a seam does, and was taken for the one or the other: on o∗23∞ and ∞∗∞ every copy of the tile came twice for it.
 * left: how much is left to see of each point, or null. inTile(q): a side or a mirror in the tile's frame. meant(g): the motion that it is meant to be, null where there is none. between(a, b): how far two
 * points of the sheet are from one another in the pattern. A side is told with how long it is, that they may come one after the other (open-copies.js, waysOf).
 */
function endsOff(O, left, inTile, meant, between) {
  const long = (of, k) => O.border.reduce((s, b) => (b[of] === k ? b.points.reduce((l, i, j) => l + (j ? between(b.points[j - 1], i) : 0), s) : s), 0);
  const told = (of) => O[of + 's'].map((q, k) => { const { g } = inTile(q); return { g: meant(g) ?? g, long: long(of, k) }; }), all = { side: told('side'), mirror: told('mirror') };
  // (what is no motion of the pattern, and runs into where an end has faded, is that end's own rim, though its last point be a little more than gone)
  const none = Object.fromEntries(['side', 'mirror'].map((of) => [of, O[of + 's'].map((q) => meant(inTile(q).g) === null)])), false_ = (b) => (b.side >= 0 ? none.side[b.side] : none.mirror[b.mirror]);
  const gone = (b) => (b.side >= 0 || b.mirror >= 0) && !!left && (b.points.every((i) => left[i] < GONE) || (false_(b) && b.points.some((i) => left[i] < GONE)));
  if (!O.border.some(gone)) return { sides: all.side, mirrors: all.mirror, border: O.border };
  const border = O.border.map((b) => (gone(b) ? { ...b, side: -1, mirror: -1 } : { ...b }));
  const kept = (of) => { const at = all[of].map(() => -1), out = []; for (const b of border) if (b[of] >= 0) { if (at[b[of]] < 0) at[b[of]] = out.push(all[of][b[of]]) - 1; b[of] = at[b[of]]; } return out; };
  return { sides: kept('side'), mirrors: kept('mirror'), border };
}
/** The mirrors' rims along the tile, as few lines as they make: [{ points, closed }]. */
function rimsOf(border) {
  const out = [];
  let run = null;
  for (const b of border) {
    if (b.mirror < 0) { run = null; continue; }
    if (run && run.points[run.points.length - 1] === b.from) run.points.push(...b.points.slice(1)); else out.push(run = { points: b.points.slice(), closed: false });
    if (run.points[0] === run.points[run.points.length - 1]) { run.points.pop(); run.closed = true; run = null; }
  }
  // (the border begins somewhere: the last line may run on in the first)
  const a = out[0], z = out[out.length - 1];
  if (out.length > 1 && !a.closed && !z.closed && z.points[z.points.length - 1] === a.points[0]) { out.pop(); a.points.unshift(...z.points.slice(0, -1)); }
  return out;
}

/**
 * The border of a tile of the globe, with a point wherever the copy over that side has one of its own. Without them what two copies share is two rows of chords whose corners stand at other places, and between
 * the two the globe's far side was to be seen, near its rim, in rows of hairs. (His note of Fri 11 Dec 2026, 20:35: "When I spin the sphere, I see the unevenness")
 */
function metBy(plane, ring, sides) {
  const out = ring.slice(), next = (k) => out[(k + 1) % out.length], NEAR = 2e-3, OFF = 3e-3;
  for (const { g } of sides) {
    for (const p of ring) {
      const q = plane.unit(apply(g, p)), k = out.findIndex((a, i) => { const b = next(i), l = plane.dist(a, b); return plane.dist(a, q) < l && plane.dist(q, b) < l && Math.abs(plane.off(q, plane.line(a, b))) < OFF; });
      if (k >= 0 && plane.dist(out[k], q) > NEAR && plane.dist(next(k), q) > NEAR) out.splice(k + 1, 0, q);
    }
  }
  return out;
}

/**
 * A copy on the globe has corners so near one another, radians: its chords then lie no farther below the globe than half a pixel of a large screen, and the globe's outline, the edges on it and Plain's comma are round.
 * (They were twice as long until Thu 24 Dec 2026, and had corners to be seen.) The whole globe is of 30,000 to 60,000 triangles so, however many copies it takes.
 */
const CHORD = 2 * Math.sin(0.06 / 2);
/** And one that turns over a mirror of the disc has none longer than this, of the disc's radius: a chord of its side's arc is then less than a pixel from it on a laptop. */
const UPRIGHT = 0.08;

export function* openParts(figure, { pole = 1, sheet = null, rest = createRest(), exact = null } = {}) {
  const { plane } = figure, O = sheet ?? (yield* openSheet(figure, rest)), G = O && (yield* backTo(plane, O, figure.places, rest));
  if (!G) return null;
  let { lay, turn3, scale } = yield* layOf(plane, O, pole, rest), into = G, over = null;
  // The tile shows the pattern as it is. Where it would show its mirror image, it is told as another tile of the pattern, which has a mirror between the two. (None of the page's own figures
  // needs that any more: skin-hand.js. A print that has other colours in a mirror image changes them there as the figure opens)
  if (det(figure.home) * det(G) * det(lay) < 0) {
    let least = Infinity;
    for (const { g } of [...O.sides, ...O.mirrors]) if (det(g) < 0) { const d = plane.dist(O.middle, plane.unit(apply(g, O.middle))); if (d < least) { least = d; over = g; } }
    if (!over) return null;
    into = mul(G, over);
  }
  into = mul(into, plane.inv(lay));
  const n = O.n, P = yield* carried(plane, lay, O.places, rest);
  yield* rest();
  const back = plane.inv(lay), inTile = ({ g }) => ({ g: mul(mul(lay, g), back) });
  // (flat: where it lies in the picture that it opens into)
  const uv = new Float32Array(2 * n), flat = new Float64Array(2 * n), places = new Float64Array(3 * n), seen = pole === 1 ? plane.flat : (p) => seenAt(p, pole);
  let wide = 0, reach = 0, most = 0;
  P.forEach((p, i) => { const [x, y] = plane.flat(p), [a, b] = seen(p); uv[2 * i] = x; uv[2 * i + 1] = y; flat[2 * i] = a; flat[2 * i + 1] = b; places.set(p, 3 * i); wide = Math.max(wide, Math.hypot(x, y)); most = Math.max(most, Math.hypot(a, b)); reach = Math.max(reach, plane.dist([0, 0, 1], p)); });
  // (where a tile runs so far out in the pattern that its numbers have no digit left, it does not open)
  if (!Number.isFinite(reach)) return null;
  yield* rest();
  // the triangles run round as the eye sees them in the flat tile
  let sum = 0;
  const tri = n > 65535 ? new Uint32Array(O.tri) : new Uint16Array(O.tri);
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [2 * tri[t], 2 * tri[t + 1], 2 * tri[t + 2]]; sum += (flat[b] - flat[a]) * (flat[c + 1] - flat[a + 1]) - (flat[b + 1] - flat[a + 1]) * (flat[c] - flat[a]); }
  if (sum < 0) for (let t = 0; t < tri.length; t += 3) { const x = tri[t + 1]; tri[t + 1] = tri[t + 2]; tri[t + 2] = x; }
  yield* rest();
  // The way from the one to the other. The back keeps its size on the way, and the eye goes back as the petals come out (gl3-printed.js, `unit`)
  const closed = turn3 ? Float64Array.from(O.closed, (_, i) => { const r = i % 3, k = i - r; return turn3[3 * r] * O.closed[k] + turn3[3 * r + 1] * O.closed[k + 1] + turn3[3 * r + 2] * O.closed[k + 2]; }) : O.closed;
  // (on the sphere it lies on the globe that it is a piece of, whose radius is the unit then, and whose top it has its middle at: `broad`, how far it reaches as that is seen)
  const round = plane.kappa < 0, broad = round ? P.reduce((m, p) => Math.max(m, p[2] > 0 ? Math.hypot(p[0], p[1]) : 1), 0) : most;
  const long = Math.max(0.9, Math.min(2.4, scale * broad)) / broad, size = (plane.kappa ? FILL : FILL_FLAT) / broad, open = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) { const p = round ? [P[i][0], P[i][1], P[i][2] - 1] : [flat[2 * i], flat[2 * i + 1], 0]; for (let k = 0; k < 3; k++) open[3 * i + k] = long * p[k]; }
  // (two petals are a cross-cap and nothing else: that it untwists is what there is to see, and it has the whole way for it)
  const unbend = yield* unbendOf({ closed, open, tri, root: O.root, alone: O.petals === 2 }, rest), seams = closedSeams(closed), left = yield* leftOf(figure, O.closed, rest);
  yield* rest();
  const ring = rimOf(plane, O, P), rim = ring || O.border.map((b) => b.from), ringAt = rim.map((i) => P[i]);
  // (nor where one of its sides' motions has none: that one carries no place of the tile to a place of the plane)
  if (![...O.sides, ...O.mirrors].every((q) => { const { g } = inTile(q); return ringAt.some((p) => plane.unit(apply(g, p)).every(Number.isFinite)); })) return null;
  const meant = exact ? yield* exact(into, ringAt, rest) : (g) => g, { sides, mirrors, border } = endsOff(O, left, inTile, meant, (a, b) => plane.dist(P[a], P[b])), ways = waysOf(plane, sides, mirrors, ringAt);
  yield* rest();
  // (looked for from a few hundred of the tile's points)
  const every = Math.max(1, Math.floor(n / 300)), at = (i) => [uv[2 * i], uv[2 * i + 1]], comma = yield* commaSought(border.flatMap((b) => b.points.slice(0, -1)).map(at), Array.from({ length: Math.floor(n / every) }, (_, i) => at(i * every)), plane.kappa, rest);
  yield* rest();
  // (where the sheet comes back turned over, it has no outside of its own)
  const { faces = null, front = outwardOf(closed, tri) } = O.over.length ? yield* facesOf(closed, tri, rest) : {};
  let tile = null, small, copies = null;
  return {
    comma, plane, pole, beyond: !!over, n, tri, uv, places, closed, into, outward: front, faces, wide, broad, reach, size, unit: long / size, turn3, petals: O.petals, border, ways, ring: ringAt, unbend, seams, fade: O.fade, left, rims: rimsOf(border), edges: edgesOf(border, seamsOf(plane, sides, ways, ringAt), ring && rim, round ? (a, b) => plane.dist(P[a], P[b]) < CHORD : null), pinch: figure.pinch, sheet: O,
    /** The tile alone, light enough to be drawn for every copy. */
    get flat() {
      if (!tile) {
        // (in triangles as it lies in the picture that it opens into)
        const line = ring && (round ? metBy(plane, ringAt, sides) : ringAt);
        tile = line ? { uv: Float32Array.from(line.flatMap((p) => plane.flat(p))), tri: Uint16Array.from(earsOf(line.map(seen))) } : { uv, tri };
        // (in Klein's disc a straight side stays one in every copy, and so in the plane)
        if (line && plane.kappa > 0 && pole === 1) tile = settled(tile);
        // (a tile that goes half round the globe is as light as its own mesh)
        if (round) tile = finer(plane, tile, CHORD, n) ?? finer(plane, { uv, tri }, CHORD, 65535) ?? { uv, tri };
      }
      return tile;
    },
    /** The same in small triangles, for a copy that turns over a mirror of Poincare's disc (in Klein's a straight side stays one); null where none does. */
    fine() { return (small ??= (plane.kappa > 0 && pole === 1 && mirrors.length && finer(plane, this.flat, UPRIGHT, 65535)) || false) || null; },
    /** Its copies, out to where the picture ends: in steps, the first time they are asked for. */
    * copiesTo(far) { return (copies ??= yield* openCopies({ plane, sides, mirrors, ring: ringAt, reach: far, meant }, rest)); },
  };
}

/** The mesh of an open sheet as the printed pass has its meshes: at(1) is the closed figure, at(0) lies flat on its picture, `size` times as large. */
export function openMesh(opening) {
  const { n, tri, uv, unbend, seams, unit, left, sheet } = opening, pos = new Float32Array(3 * n), norm = new Float32Array(3 * n), mesh = { pos, norm, uv, tri }, lit = sheet.over.length ? partedBy(seams, sheet.over, sheet.along) : { seams, signs: null };   // (over a cross-cap the sheet comes back turned over)
  let last = -1;
  return {
    at(t) {
      if (t === last) return mesh;
      last = t;
      unbend.at(smooth(1 - t), pos);
      for (let i = 0; i < 3 * n; i++) pos[i] /= unit;
      computeSeamNormals(mesh, lit.seams, lit.signs);
      // (a normal is as long as there is of its point left to see: gl3-printed.js, endLeft. What fades on the closed figure is all there as soon as it has begun to open)
      if (left && t > 1 - WHOLE) {
        const k = smooth((1 - t) / WHOLE);
        for (let i = 0; i < n; i++) if (left[i] < 1) { const l = Math.max(0.002, left[i] + k * (1 - left[i])); norm[3 * i] *= l; norm[3 * i + 1] *= l; norm[3 * i + 2] *= l; }
      }
      return mesh;
    },
  };
}
