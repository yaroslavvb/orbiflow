// unfold-figure-ways.js — the ways of a closed sheet onto the page's figure where the figure is a ball with spikes or a plate:
// a pillow on the ball, a tile on the plate, a pouch on the plate with a cone point (unfold-figure.js chooses). Pure.

import { wrapPi } from './gl-math.js';
import { meanOf } from './vendor/folding/geom.js';
import { ballReach, bendOnHorn, hornOf, plateLift, HORN_LOG } from './unfold-lead.js';
import { inNeedle, overPlane, paperOf as paperUnder, TAU } from './unfold-cell.js';
import { mirrorsStart, plateFace } from './unfold-lead-hyp.js';
import { apply as applyH, inv as invH, boost as boostH } from './vendor/folding/hyperbolic/h2.js';
import { add, addScaled, cross, dot, norm, scale, smooth } from './vendor/zipper/geo/vec.js';
import { homeAxes } from './round-plate.js';
import { qmul, rollQ } from './turn.js';
import { PLANE_U, PLANE_V, PLANE_N, PLANE, STAND_IN, sidesOf, planar, orderOf, cornerFeatsOf, makeXform, similarity, makeStartSets, onDisc, startOn, drawIn, standIn } from './unfold-figure-place.js';
import { cross2, bestMatch, quatOfFrame, sectorsOf, rimAlong } from './unfold-fit.js';

/** How far toward its sides a leaf of the ball goes over by the map of its middle, which has no corners (the ball's start, below). */
const MIDDLE = 0.8;
/** The ends of a ball may stand this far out of the picture's plane (the sine of it), and its sheet still start on it: of more than ten the page stands every other one 20 degrees before the plane and behind it (figure-homes.js, placeHomes). */
const OFF_PLANE = 0.64;

/**
 * A kaleidoscope of the sphere. The page's plate is the piece of the sphere itself (round-plate.js lays it on the
 * plate, turned to the eye), and so is the tile (unfold-sph.js). So the tile is put where the plate is, point on
 * point: its globe on the plate's sphere, corner on corner, by a turn of space and not of the plane alone. Nothing
 * has to move in the first leg: the sheet comes up on the figure (a stand-in that stands exactly: `exact`).
 */
export function onRoundPlate({ scene, feats, corners, one, home }) {
  const rd = one.plate.round, G = scene.hyp.globe, cps = (one.plate.cornerPts || []).filter((cp) => !cp.ideal);
  if (!(rd.R > 0) || !rd.c || !rd.mid || cps.length !== G.verts.length) return null;
  const un = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : null; };
  const xs = cps.map((cp) => un([cp.u - rd.c[0], cp.v - rd.c[1], cp.h - rd.c[2]]));
  if (xs.some((x) => !x)) return null;
  // (two directions of the tile and the two of the plate they go to: its first two corners; a lune's corner and its
  // middle, its corners being opposite; half the sphere's middle, and its side −y, where its comma lies
  // (unfold-sph.js), to the side of the dome the eye at home sees)
  const n = G.verts.length, two = n >= 3 ? [[G.verts[0], xs[0]], [G.verts[1], xs[1]]] : n === 2 ? [[G.verts[0], xs[0]], [G.mid, rd.mid]] : [[G.mid, rd.mid], [[0, -1, 0], homeAxes().e]];
  const frame = (p, q) => {
    const a = un(p);
    if (!a) return null;
    const k = dot(q, a), b = un([q[0] - k * a[0], q[1] - k * a[1], q[2] - k * a[2]]);
    return b ? [a, b, cross(a, b)] : null;
  };
  const Fm = frame(two[0][0], two[1][0]), Ft = frame(two[0][1], two[1][1]);
  if (!Fm || !Ft) return null;
  // (a direction w of the tile is the plate's sum of (w · Fm[i]) Ft[i], in the plate's u, v, h)
  const onPlate = (w) => { const k = [dot(w, Fm[0]), dot(w, Fm[1]), dot(w, Fm[2])]; return [k[0] * Ft[0][0] + k[1] * Ft[1][0] + k[2] * Ft[2][0], k[0] * Ft[0][1] + k[1] * Ft[1][1] + k[2] * Ft[2][1], k[0] * Ft[0][2] + k[1] * Ft[1][2] + k[2] * Ft[2][2]]; };
  for (let i = 0; i < n; i++) { const x = onPlate(G.verts[i]); if (Math.hypot(x[0] - xs[i][0], x[1] - xs[i][1], x[2] - xs[i][2]) > 2e-3) return null; }
  const inWorld = (p) => [p[0] * PLANE_U[0] + p[1] * PLANE_V[0] + p[2] * PLANE_N[0], p[0] * PLANE_U[1] + p[1] * PLANE_V[1] + p[2] * PLANE_N[1], p[0] * PLANE_U[2] + p[1] * PLANE_V[2] + p[2] * PLANE_N[2]];
  const ax = inWorld(onPlate([1, 0, 0])), ay = inWorld(onPlate([0, 1, 0])), az = inWorld(onPlate([0, 0, 1]));
  const sc = rd.R / G.radius, cf = G.centre.slice(), cw = overPlane(one.c, PLANE, rd.c[0], rd.c[1], rd.c[2], [0, 0, 0]);
  // (the tile's corner that lies at the vertex i of its globe stands on the plate's corner point i: it is the
  // feature that point is)
  const fts = cornerFeatsOf(feats, cps), match = new Map();
  for (const c of corners) {
    let at = -1, d = 1e-3 * G.radius;
    G.verts.forEach((v, i) => { const e = Math.hypot(c.xy[0] - G.centre[0] - G.radius * v[0], c.xy[1] - G.centre[1] - G.radius * v[1], c.z - G.centre[2] - G.radius * v[2]); if (e < d) { d = e; at = i; } });
    const ft = at >= 0 ? fts[at] : null;
    if (!ft || ft.order !== c.order) return null;
    match.set(c.cls, ft.i);
  }
  return { kind: 'fade', exact: true, sc, turn: 0, cf, cw, ...makeXform(sc, ax, ay, cf, cw, az), home, match, id: scene.id, err: 0, sets: null };
}

/** The spikes of a ball, for the corners of a pillow to go to: [{ order, f, xy, end }], or null for a ball or a sheet with anything else on it. (A pillow of the sphere lies on a globe, so its corners are not in the plane z = 0: unfold-sph.js) */
export function ballSpikes({ scene, feats, corners, one, round }) {
  if (!corners.every((c) => !c.onMirror && (round || Math.abs(c.z) < 1e-6 * scene.size + 1e-9)) || one.ends.length !== corners.length || !one.ends.every((e) => e.kind === 'spike' && Math.abs(e.dir[1]) < OFF_PLANE)) return null;
  return one.ends.map((e) => ({ order: orderOf(feats, e.f), f: e.f, xy: planar(addScaled(one.c, e.dir, one.R + e.h), one.c), end: e }));
}
/** The corners of a plate of mirrors, for those of a tile: [{ order, f, xy }], or null where they are not as many, or a cone point is among them. */
export function plateCorners({ feats, corners, one }) {
  if (!corners.every((c) => c.onMirror) || (one.plate.interiorCones || []).length) return null;
  // (a tile with a corner at infinity has that corner among its marked points, and the plate has its tip)
  const far = corners.some((c) => c.order === Infinity), cps = (one.plate.cornerPts || []).filter((cp) => far || !cp.ideal);
  if (cps.length !== corners.length) return null;
  const fts = cornerFeatsOf(feats, cps, far);
  return cps.map((cp, i) => ({ order: cp.order, f: fts[i] ? fts[i].i : -1, xy: planar(add(one.c, cp.p), one.c) }));
}
/** The sheet's corners on the figure's, each on its like: `kind` 'morph' or 'plate', dst: ballSpikes' or plateCorners'. Null where they do not go together. */
export function onCorners(on, kind, dst) {
  // (a ball's sheet is laid by its sectors, whichever way they have to go, and ballStart sees whether the corners go round alike: a long thin one, 22n of a large n, fits no ball's three spikes)
  const { scene, corners, one, match } = on, M = dst && bestMatch(corners, dst, kind === 'morph' ? 1 : undefined);
  if (!M) return null;
  const f = M.fit, o = one.c, to = M.perm.map((j) => dst[j]);
  on.err = f.err;
  corners.forEach((c, k) => match.set(c.cls, to[k].f));
  const place = similarity(on, kind, f.s, f.turn, [f.ca[0], f.ca[1], 0], [o[0] + f.cb[0] * PLANE_U[0] + f.cb[1] * PLANE_V[0], o[1] + f.cb[0] * PLANE_U[1] + f.cb[1] * PLANE_V[1], o[2] + f.cb[0] * PLANE_U[2] + f.cb[1] * PLANE_V[2]]);
  const start = kind === 'morph' ? ballStart(on, place, to) : plateStart(on, place, to, M.perm);
  if (!start) return standIn(on);
  place.sets = makeStartSets(scene, start);
  return place;
}
/**
 * Where the points of a pillow start on the ball whose spikes its corners go to (to: ballSpikes' own, in the corners'
 * order). The leaf toward the eye starts on the half of the ball toward the eye. Null where the corners are not once round.
 */
function ballStart({ scene: { hyp }, corners, one: ball, round, klein }, place, to) {
  const { toFold } = place;
  // The sectors are read where the sides of the folded sheet are straight, as they are in the plane: a hyperbolic
  // cell's in its Klein disc, a round one's on the globe seen from its middle. (Read in the paper's own picture, whose
  // sides bow in or out, the two leaves stopped short of the ball's rim or stood past it, and the ball that he turned
  // was cut off flat between its spikes: his note of Fri 11 Dec 2026, 20:35, on 532: "When I spin the sphere, I see
  // the unevenness".)
  const eyeIn = round && hyp.globe ? hyp.globe.centre : null;
  const straight = !hyp || klein ? (x, y) => [x, y]
    : eyeIn ? (x, y, z) => { const k = 1 / Math.max(1e-6, z - eyeIn[2]); return [(x - eyeIn[0]) * k, (y - eyeIn[1]) * k]; }
    : (x, y, z) => { const k = 2 / (1 + x * x + y * y + z * z); return [k * x, k * y]; };
  const pts = corners.map((c) => straight(c.xy[0], c.xy[1], c.z)), src = sectorsOf(pts), at = { k: 0, al: 0, be: 0 };
  if (!src.convex) return null;
  const tgt = src.order.map((i) => to[i]), psi = tgt.map((d) => Math.atan2(dot(d.end.dir, PLANE_V), dot(d.end.dir, PLANE_U)));
  const dpsi = psi.map((p, k) => { let d = psi[(k + 1) % psi.length] - p; while (d <= 0) d += 2 * Math.PI; return d; });
  if (Math.abs(dpsi.reduce((s, d) => s + d, 0) - 2 * Math.PI) > 1e-6) return null;
  // The middle of a leaf. The sectors' rings are polygons, and beside the middle, where a ring is small, a line of the
  // sheet broke where it went from one sector to the next: a notch in 532's seam, in the middle of the ball. So the
  // middle goes over by one linear map, the one that brings the corners nearest to their places, and gives way to the
  // sectors on the way to the sides. (Its scale stands between the polygon's corners and the middles of its sides.)
  const E = [0, 0, 0, 0], D = [0, 0, 0];
  src.order.forEach((i, k) => {
    const x = pts[i][0] - src.c[0], y = pts[i][1] - src.c[1], ca = Math.cos(psi[k]), sa = Math.sin(psi[k]);
    E[0] += ca * x; E[1] += ca * y; E[2] += sa * x; E[3] += sa * y; D[0] += x * x; D[1] += x * y; D[2] += y * y;
  });
  // (where the line that the leaves join along leaves the picture's plane for an end that stands before it or behind it:
  //  each end's own angle from the plane, gone over to from one to the next, and less and less toward the two poles)
  const lean = tgt.map((d) => Math.asin(Math.max(-1, Math.min(1, dot(d.end.dir, PLANE_N))))), leans = lean.some((x) => Math.abs(x) > 1e-3);
  const leanAt = (az) => {
    let a = az - psi[0], k = 0;
    a -= 2 * Math.PI * Math.floor(a / (2 * Math.PI));
    while (k < psi.length - 1 && a > dpsi[k]) a -= dpsi[k++];
    return lean[k] + ((lean[(k + 1) % psi.length] - lean[k]) * (1 - Math.cos((Math.PI * Math.min(a, dpsi[k])) / dpsi[k]))) / 2;
  };
  const wide = 1 / Math.sqrt(Math.cos(Math.PI / psi.length)) / (D[0] * D[2] - D[1] * D[1]);
  const L = [(E[0] * D[2] - E[1] * D[1]) * wide, (E[1] * D[0] - E[0] * D[1]) * wide, (E[2] * D[2] - E[3] * D[1]) * wide, (E[3] * D[0] - E[2] * D[1]) * wide];
  const reach = ballReach(ball, HORN_LOG), W = [0, 0, 0], paper = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 };
  // A cusp. The pillow has a needle there, two leaves of it, that runs to the rim of its world and is thinner
  // than a line for most of the way; the figure has a horn. The sectors above would lay the needle along one line
  // of the horn. So near a cusp a point goes by where it is in the needle (unfold-lead.js, bendOnHorn).
  const horns = [];
  for (const cu of (hyp && hyp.cusps) || []) {
    const k = corners.findIndex((c) => c.cls === cu.cls), e = k >= 0 ? to[k].end : null;
    if (!e || !e.cusp || !(cu.mouth > 0)) continue;
    const H = hornOf(cu, e, place.toWorld);
    if (!H) continue;
    const c = cross(H.A, H.B);
    horns.push({ ...H, C: scale(c, dot(c, PLANE_N) < 0 ? -1 : 1) });
  }
  return (x, y, sd, out, z) => {
    const st = straight(x, y, z);
    src.at(st[0], st[1], at);
    const u0 = Math.min(1, at.al + at.be), tau = at.al + at.be > 1e-12 ? at.be / (at.al + at.be) : 0, az2 = psi[at.k] + tau * dpsi[at.k];
    const dx = st[0] - src.c[0], dy = st[1] - src.c[1], lx = L[0] * dx + L[1] * dy, ly = L[2] * dx + L[3] * dy, part = smooth(u0 / MIDDLE);
    const px = lx + part * (u0 * Math.cos(az2) - lx), py = ly + part * (u0 * Math.sin(az2) - ly), u = Math.min(1, Math.hypot(px, py));
    const ca = u > 1e-12 ? px / u : 1, sa = u > 1e-12 ? py / u : 0, up = (1 - u) * (sd < 0 ? -1 : 1), lat = (up * Math.PI) / 2 + (leans ? leanAt(Math.atan2(sa, ca)) * (1 - up * up) : 0), sn = Math.cos(lat), cs = Math.sin(lat);
    const d = [cs * PLANE_N[0] + sn * (ca * PLANE_U[0] + sa * PLANE_V[0]), cs * PLANE_N[1] + sn * (ca * PLANE_U[1] + sa * PLANE_V[1]), cs * PLANE_N[2] + sn * (ca * PLANE_U[2] + sa * PLANE_V[2])];
    if (horns.length) {
      paperUnder(x, y, z, paper, klein);
      for (const H of horns) bendOnHorn(d, H, inNeedle(H, paper), sd < 0 ? -1 : 1);
    }
    const r = reach(d);
    W[0] = ball.c[0] + r * d[0]; W[1] = ball.c[1] + r * d[1]; W[2] = ball.c[2] + r * d[2];
    return toFold(W, out);
  };
}
/** Where the points of a tile start on the plate whose corners its own go to (to: plateCorners' own, in the corners' order; perm: which of the plate's each is). Null where the corners are not once round. */
function plateStart({ scene, pose, corners, one: plate, klein }, place, to, perm) {
  const src = sectorsOf(corners.map((c) => c.xy));
  if (!src.convex) return null;
  // (as high as the page's plate stands there. In the hyperbolic plane a plate's mirrors are bowed, and one may run
  //  on up a horn, ∗∞∞∞: the sheet's go along them)
  const face = plateFace(pose, plate, PLANE);
  if (klein) drawIn(scene, 'disc');
  const up = scene.hyp ? mirrorsStart(scene, pose, face, PLANE, (cls) => perm[corners.findIndex((c) => c.cls === cls)], onDisc(place, klein).toWorld) : null;
  if (klein) drawIn(scene, 'klein');
  if (up) return startOn(place, up, klein);
  const T = src.order.map((i) => to[i].xy), tc = meanOf(T), W = [0, 0, 0], at = { k: 0, al: 0, be: 0 };
  return (x, y, sd, out) => {
    src.at(x, y, at);
    const P = T[at.k], Q = T[(at.k + 1) % T.length];
    const px = tc[0] + at.al * (P[0] - tc[0]) + at.be * (Q[0] - tc[0]), py = tc[1] + at.al * (P[1] - tc[1]) + at.be * (Q[1] - tc[1]);
    return place.toFold(overPlane(plate.c, PLANE, px, py, face.lift(px, py), W), out);
  };
}

/** A plate with one cone point on it and n corners of one order on its mirror, and a sheet with the same: { cps, ic: the plate's, mir, con: the sheet's }, or null. */
function coneAndCorners({ corners, one: { plate } }, n) {
  const cps = (plate.cornerPts || []).filter((cp) => !cp.ideal), ics = plate.interiorCones || [], mir = corners.filter((c) => c.onMirror), con = corners.filter((c) => !c.onMirror);
  return cps.length === n && ics.length === 1 && mir.length === n && con.length === 1 && cps.every((cp) => cp.order === mir[0].order) && ics[0].order === con[0].order ? { cps, ic: ics[0], mir, con: con[0] } : null;
}
/** The point of a plate that is the share r of the way from its cone point ic to its rim, along the direction theta from the plate's middle: (r, theta, out) into the world. */
function conePlate({ c, plate }, ic) {
  const lift = plateLift(plate);
  return (r, theta, out) => {
    const rb = rimAlong(plate.contour, theta), u = (1 - r) * ic.u + r * rb * Math.cos(theta), v = (1 - r) * ic.v + r * rb * Math.sin(theta);
    return overPlane(c, PLANE, u, v, lift(u, v, r), out);
  };
}
/** A plate with a cone point and two corners of one order, 2∗22 and its like. A leaf of the pouch is a rectangle with the cone point at one of its corners: it starts on half of the plate, by its shares of the two sides that meet there. */
export function twoCornerPlate(on) {
  const { scene, feats, one, home } = on, got = coneAndCorners(on, 2);
  if (!got) return null;
  const { cps, ic, mir, con } = got, cx0 = con.xy[0], cy0 = con.xy[1], dx = mir[0].xy[0] - cx0, dy = mir[0].xy[1] - cy0;
  if (!(Math.abs(dx) > 1e-9 && Math.abs(dy) > 1e-9)) return null;
  const cf = scene.frame.center, fts = cornerFeatsOf(feats, cps), match = new Map();
  const cpSorted = cps.slice().sort((a, b) => b.u - a.u), mirSorted = mir.slice().sort((a, b) => b.z - a.z);
  mirSorted.forEach((c, k) => { const ft = fts[cps.indexOf(cpSorted[k])]; match.set(c.cls, ft ? ft.i : -1); });
  match.set(con.cls, ic.f);
  const place = similarity({ scene, home, match, err: 0 }, 'cone-plate', (STAND_IN * home.r) / scene.frame.radius, 0, cf, home.c.slice());
  const { contour, dome } = one.plate, W = [0, 0, 0];
  place.cf = [cf[0], cf[1], 0];
  place.sets = makeStartSets(scene, (x, y, sd, out) => {
    const s = Math.max(0, Math.min(1, (x - cx0) / dx)), t = Math.max(0, Math.min(1, (y - cy0) / dy)), r = Math.max(s, t);
    const alpha = r > 1e-12 ? (Math.PI / 2) * ((s - t) / r) : 0, theta = sd >= 0 ? alpha : Math.PI - alpha, rb = rimAlong(contour, theta);
    const u = (1 - r) * ic.u + r * rb * Math.cos(theta), v = (1 - r) * ic.v + r * rb * Math.sin(theta);
    const dc = Math.hypot(u - ic.u, v - ic.v), h = dome * (1 - r * r) + (dc < ic.r0 ? ic.h * Math.pow(1 - dc / ic.r0, 1.5) : 0);
    return place.toFold(overPlane(one.c, PLANE, u, v, h, W), out);
  });
  return place;
}
/** How high a hill stands over each place of its foot. line: the hill's points [along, up], from the foot's far end to where `along` is 0. */
const hillOf = (line) => (x) => {
  let lo = 0, hi = line.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m][0] >= x) lo = m; else hi = m; }
  const [p, q] = [line[lo], line[hi]], long = p[0] - q[0];
  return long > 1e-12 ? q[1] + ((p[1] - q[1]) * Math.min(long, x - q[0])) / long : q[1];
};
/**
 * A hat of the sphere, 2∗3, 3∗2 and their like: where on half of its plate a point of the sheet's leaf starts. (x, y, z) -> [its share of the way from the cone point to the rim, the turn from the way to the corner]. rimAt(turn): how far the rim is
 * there from the cone point.
 *
 * The cell and the half plate are each drawn as a hill. Its foot is the way from the cone point to the corner. The way from the cone point to where the two leaves join at the mirror stands upright on that: on the plate the two are half a turn apart
 * and in the cell the order's share of that, and both are told as a quarter turn. The mirror, or the rim, is the slope. A point keeps its share of the foot and its share of the height over it. So a line of the print that goes over either way to the
 * other leaf goes on there without a bend. Near the cone point, as far out as a circle about it has room on the plate, a way out keeps its share as well, as on the flat hats: by the turns alone all that is near would stand crowded about the point.
 *
 * (Those are told by the shares of a flat triangle. Here all of the cell that lies between the mirror, an arc of a great circle, and its chord was pressed onto the rim by that until Wed 30 Dec 2026: a fifth of the tile of 2∗2, 29 % of 2∗8's. The
 * print was broken along the line from the cone point to the corner, and the rim had a step where the leaves join.)
 */
function hatOnGlobe({ globe: { centre }, W: { K } }, rimAt) {
  const [o, k, v] = K.verts, n = K.orders[0], toward = (p, q) => { const c = dot(p, q); return norm(q.map((x, i) => x - c * p[i])); }, e = toward(o, v), side = cross(o, e), f = dot(side, k) < 0 ? scale(side, -1) : side, g = toward(v, k), long = Math.atan2(dot(k, g), dot(k, v));
  const hill = (far, turn) => [far * Math.cos(turn), far * Math.sin(turn)], along = (at) => Array.from({ length: 193 }, (_, i) => at(i / 192));
  const onCell = (p) => { const x = dot(p, e), y = dot(p, f); return hill(Math.atan2(Math.hypot(x, y), dot(p, o)) ** (n / 2), (n / 2) * Math.atan2(Math.max(0, y), x)); };
  const mirror = hillOf(along((s) => onCell(v.map((x, i) => Math.cos(s * long) * x + Math.sin(s * long) * g[i])))), rim = hillOf(along((s) => hill(Math.sqrt(rimAt(Math.PI * s)), (Math.PI * s) / 2)));
  const wide = Math.sqrt(rimAt(0)) / onCell(v)[0], room = Math.min(...along((s) => rimAt(Math.PI * s))), about = (q) => q ** (1 / n) - (1 - 1 / n) * q * (1 - q);
  return (x, y, z) => {
    // (the closed sheet stands off the globe, one leaf inside it and one outside: from the globe's middle both are seen on the cell)
    const [a, b] = onCell(norm([x - centre[0], y - centre[1], z - centre[2]])), high = mirror(a), u = wide * a, w = high > 1e-9 ? Math.min(1, b / high) * rim(u) : 0, turn = 2 * Math.atan2(w, u), far = u * u + w * w;
    return [Math.min(1, (far < room ? room * about(far / room) : far) / rimAt(turn)), turn];
  };
}
/** A plate with a cone point and one corner, of the plane or the sphere, 4∗2 and 2∗3 and their like. A leaf of the pouch is a triangle with the cone point at one of its corners: it starts on half of the plate, on the plane by its shares of the two sides that meet there. */
export function oneCornerPlate(on) {
  const { scene, one } = on, got = coneAndCorners(on, 1);
  if (!got) return null;
  const { cps, ic, mir, con } = got, O = con.xy, V = mir[0].xy, ex = V[0] - O[0], ey = V[1] - O[1], el = Math.hypot(ex, ey);
  let kx = 0, ky = 0, far = 0;
  for (let v = 0; v < scene.n; v++) {
    const x = scene.pos[3 * v] - O[0], y = scene.pos[3 * v + 1] - O[1], d = Math.abs(ex * y - ey * x);
    if (d > far) { far = d; kx = x; ky = y; }
  }
  const det = ex * ky - ey * kx;
  if (!(el > 1e-9 && Math.abs(det) > 1e-6 * el * el)) return null;
  const base = standIn(on), tip = Math.atan2(cps[0].v, cps[0].u), way = det > 0 ? 1 : -1, onPlate = conePlate(one, ic), W = [0, 0, 0];
  const onTriangle = (x, y) => {
    const px = x - O[0], py = y - O[1];
    const a = Math.max(0, (px * ky - py * kx) / det), b = Math.max(0, (ex * py - ey * px) / det);
    return [Math.min(1, a + b), Math.PI * (a + b > 1e-12 ? b / (a + b) : 0)];
  };
  const onHalf = on.round ? hatOnGlobe(scene.hyp, (turn) => rimAlong(one.plate.contour, tip + turn)) : onTriangle;
  const sets = makeStartSets(scene, (x, y, sd, out, z) => {
    const [r, turn] = onHalf(x, y, z);
    return base.toFold(onPlate(r, tip + (sd < 0 ? -way : way) * turn, W), out);
  });
  // The two halves of the plate have to turn up onto the two faces of a pouch. Carry
  // them round together. The spike's axis becomes the outward bisector at O, and
  // the line from the spike to the corner becomes the transverse towards V. Moving
  // points on straight chords instead would turn one leaf through itself (4∗2, 3∗3).
  const kl = Math.hypot(kx, ky);
  const angle = Math.atan2(ey / el - ky / kl, ex / el - kx / kl);
  const cx = Math.cos(angle), cy = Math.sin(angle);
  const pouch = quatOfFrame([cx, cy, 0], [0, 0, way], [way * cy, -way * cx, 0]);
  const edge = Math.atan2(cps[0].v - ic.v, cps[0].u - ic.u) - base.turn;
  const carry = qmul(pouch, rollQ(-edge));
  return { ...base, kind: 'cone-plate', err: 0, sets, carry };
}
/**
 * The same plate, of the hyperbolic plane: a cone point on it and corners on its mirror, however many (3∗4, 4∗3,
 * 2∗32; typed, 2∗33 or 2∗222). These began with a fade of two shapes (his note of Fri 11 Dec 2026, 20:54, on ∗642
 * unfolding: "The transition is clunky. I need smooth transitions for all examples"; QUEUE.md, item 14). The sheet
 * is the cell T twice over, a leaf toward the eye and a leaf behind, joined along the two sides that meet at the
 * cone point and open along the mirror, which is every other side. So the plate's rim is walked once by the two
 * leaves: from the far end of one joined side, along the front leaf's mirror to the far end of the other, and
 * back along the leaf behind. A point of T goes by where it is as seen from the cone point: its share of the way
 * round, between the corners of T on either side of it, is its share of the way round the plate between the
 * plate's corners that those are, on its leaf's side; its share r of the way out to the mirror is its share of
 * the way from the plate's cone point to the plate's rim there. Both are read in T's own geometry: with the cone
 * point brought to the paper's middle, a ray from it is straight and each mirror a circle.
 * Null when the cell is not a cone point with mirrors round it, or the plate's corners are not the cell's.
 */
export function conePlateHyp(on) {
  const { scene, one } = on, pl = one.plate, cps = pl.cornerPts || [], ics = pl.interiorCones || [];
  const { O: Oh, mesh } = scene.hyp, Kh = Oh.K, k = Kh ? Kh.k : 0;
  // (with a corner at infinity, 3∗∞, a needle of the sheet goes up a horn of the plate: unfold-lead-hyp.js, conedPlan)
  if (k < 3 || ics.length !== 1 || !cps.length || cps.some((cp) => cp.ideal)) return null;
  // the cone point: the corner of T whose two sides are glued, every other side a mirror
  let iC = -1;
  for (let i = 0; i < k && iC < 0; i++) { const f = Oh.features[i]; if (f && f.kind === 'cone' && !f.ideal && f.order === ics[0].order && Oh.glued[i] && Oh.glued[(i + k - 1) % k]) iC = i; }
  if (iC < 0) return null;
  for (let j = 1; j <= k - 2; j++) { const s = (iC + j) % k; if (Oh.glued[s] || (Oh.opens && Oh.opens[s])) return null; }
  // T's other corners in turn, 1 to k − 1: the first and the last are where the leaves join; one between them is a
  // corner of the plate twice, once on each leaf, and so must be a corner
  const feat = (j) => Oh.features[(iC + j) % k] || null;
  for (let j = 1; j <= k - 1; j++) { const f = feat(j); if (f ? f.kind !== 'corner' || f.ideal : j > 1 && j < k - 1) return null; }
  // T as seen from the cone point
  const Rm = mesh.pieces[mesh.root].M, Bi = invH(boostH(applyH(Rm, Kh.verts[iC])));
  const dirOf = (j) => { const p = applyH(Bi, applyH(Rm, Kh.verts[(iC + j) % k])); return Math.atan2(p[1], p[0]); };
  const a1 = dirOf(1), way = wrapPi(dirOf(k - 1) - a1) > 0 ? 1 : -1;
  // (A[j]: how far round corner j stands from corner 1, the way the front leaf is walked; mir[j]: the mirror from corner j to the next)
  const A = [0, 0], mir = [null];
  for (let j = 2; j <= k - 1; j++) { A.push(A[j - 1] + way * wrapPi(dirOf(j) - dirOf(j - 1))); if (!(A[j] > A[j - 1] + 1e-9)) return null; }
  for (let j = 1; j <= k - 2; j++) { const nM = applyH(Bi, applyH(Rm, Kh.normals[(iC + j) % k])); if (!(Math.abs(nM[2]) > 1e-12)) return null; mir.push([nM[0] / nM[2], nM[1] / nM[2]]); }
  const join = bookRim(k, feat, cps, way);
  if (!join) return null;
  const { J, S } = join, onPlate = conePlate(one, ics[0]), paper = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 }, P = [0, 0, 0], W = [0, 0, 0];
  /** Where on the plate a point of the closed sheet starts, in the world. */
  const startW = (x, y, z, sd, out) => {
    // (the paper's point under this point of the ball's picture: hyperbolic/fold.js lifts a point off the paper at right angles)
    applyH(Bi, paperUnder(x, y, z, paper, on.klein).P, P);
    const re = Math.hypot(P[0], P[1]) / (1 + P[2]);
    const a = re > 1e-12 ? Math.max(0, Math.min(A[k - 1], way * wrapPi(Math.atan2(P[1], P[0]) - a1))) : 0;
    let j = 1;
    while (j < k - 2 && a > A[j + 1]) j++;
    const s = S[j] + (S[j + 1] - S[j]) * ((a - A[j]) / (A[j + 1] - A[j]));
    const dir = a1 + way * a, em = Math.cos(dir) * mir[j][0] + Math.sin(dir) * mir[j][1], Re = em > 1 ? em - Math.sqrt(em * em - 1) : 1;
    const r = Math.min(1, re / Re);
    return onPlate(r, J + (sd < 0 ? -way : way) * Math.PI * s, out);
  };
  // The closed sheet stands in the figure's place, turned so that its points have the least way to go, all of
  // them together. (The stand-in's own turn sets the sheet's corners on the plate's. Here a corner of the plate
  // may be a corner of both leaves, which lie one over the other when the sheet is closed, and then the corners
  // ask for no turn at all: 2∗33 stood a quarter turn off, and a third of its triangles turned over on the way.)
  const base0 = standIn(on), side = sidesOf(scene);
  let sn = 0, cs = 0, aa = 0, bb = 0;
  for (let v = 0; v < scene.n; v++) {
    const x = scene.pos[3 * v], y = scene.pos[3 * v + 1], z = scene.pos[3 * v + 2], cell = scene.M.cell[v];
    const b = planar(startW(x, y, z, side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1, W), base0.cw), a = [(x - base0.cf[0]) * base0.sc, (y - base0.cf[1]) * base0.sc];
    sn += cross2(a, b); cs += a[0] * b[0] + a[1] * b[1]; aa += a[0] * a[0] + a[1] * a[1]; bb += b[0] * b[0] + b[1] * b[1];
  }
  const base = Math.hypot(sn, cs) > 1e-6 * (aa + bb) + 1e-12 ? similarity(on, 'fade', base0.sc, Math.atan2(sn, cs), base0.cf, base0.cw) : base0;
  return { ...base, kind: 'cone-plate', err: 0, sets: makeStartSets(scene, startOn(base, startW, false)) };
}
/**
 * The rim of that plate walked once by the two leaves. feat(j): what stands at T's corner j, counted from the cone point; k:
 * how many T has; cps: the plate's corners; way: which way round the front leaf is walked.
 * -> { J: where on the rim the leaves join first; S[j]: how far past it corner j stands on the front leaf, in half turns },
 * or null where the plate's corners are not T's
 */
function bookRim(k, feat, cps, way) {
  // the walk round the plate's rim: [corner of T, leaf] in turn (leaf 0 where the leaves join)
  const walk = [];
  if (feat(1)) walk.push({ j: 1, leaf: 0 });
  for (let j = 2; j <= k - 2; j++) walk.push({ j, leaf: 1 });
  if (feat(k - 1)) walk.push({ j: k - 1, leaf: 0 });
  for (let j = k - 2; j >= 2; j--) walk.push({ j, leaf: -1 });
  const n = walk.length;
  if (n !== cps.length) return null;
  // the plate's corners the same way round, from each in turn: the walk must name their orders
  const ring = cps.map((cp) => ({ cp, a: Math.atan2(cp.v, cp.u) })).sort((p, q) => way * (p.a - q.a));
  const far = walk.findIndex((wk) => wk.leaf === 0 && wk.j === k - 1), past = (a, from) => { const d = (way * (a - from)) % TAU; return d < -1e-9 ? d + TAU : Math.max(0, d); };
  for (let step = 0; step < n; step++) {
    if (!walk.every((wk, i) => feat(wk.j).order === ring[(i + step) % n].cp.order)) continue;
    // (the plate's angle of each. J, where the leaves join first: at corner 1 if the plate has it; else half a
    //  turn before the other join; else midway from the last corner of the leaf behind to the first of the front)
    const ang = walk.map((wk, i) => ring[(i + step) % n].a);
    const J = walk[0].leaf === 0 && walk[0].j === 1 ? ang[0] : far >= 0 ? ang[far] - way * Math.PI : ang[0] - way * past(ang[0], ang[n - 1]) / 2;
    // (S[j]: how far past J corner j stands on the front leaf, in half turns; the leaf behind must mirror it)
    const S = new Array(k).fill(-1); S[1] = 0; S[k - 1] = 1;
    let fits = true;
    walk.forEach((wk, i) => {
      const p = past(ang[i], J) / Math.PI;
      if (wk.leaf === 0) fits = fits && (wk.j === 1 ? Math.min(p, 2 - p) : Math.abs(p - 1)) < 1e-3;
      else if (wk.leaf > 0) S[wk.j] = p;
      else fits = fits && Math.abs(2 - p - S[wk.j]) < 1e-3;
    });
    for (let j = 2; j <= k - 1 && fits; j++) fits = S[j] > S[j - 1] + 1e-6;
    if (fits) return { J, S };
  }
  return null;
}
