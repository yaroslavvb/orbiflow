// unfold-cell.js — the cell T of a surface of the hyperbolic plane, as its closed sheet has it, read for the starts of
// Unfold's first leg (unfold-lead.js): its corners and sides in their order round it, its mouths with the corners of
// their mirrors, where a point of the sheet is in it, and its inside laid out evenly from its rim. Pure.
//
// The closed sheet of a surface with cone points, cusps, mirrors and funnels is T twice over, a leaf toward the eye and
// a leaf behind, joined along T's glued sides and open along each mirror or waist (hyperbolic/fold.js). So where a
// point of it starts on the page's figure is a question about T: each side of T goes along a line of the figure, and
// the inside between.
//
// Points are h2.js's, [x, y, w] of the hyperboloid; "the paper" is the Poincare disc the closed sheet lies on.

import { form, apply, footOn, dist, fromDisc, ORIGIN } from './vendor/folding/hyperbolic/h2.js';
import { towardRim } from './vendor/folding/hyperbolic/kaleido.js';
import { COLLAR } from './vendor/folding/hyperbolic/mesh.js';

export const TAU = 2 * Math.PI;
export const wrapTau = (a) => { const r = a % TAU; return r < 0 ? r + TAU : r; };
export const wrapPi = (a) => a - TAU * Math.round(a / TAU);
export const clampNum = (x, a, b) => (x < a ? a : x > b ? b : x);
// (a ray that ends at a corner at infinity is cut this near the paper's rim)
const RIM_NEAR = 1 - 1e-9;
/** A point is on T's rim from this share of its ray on: the sheet's points are single precision numbers. */
export const ON_RIM = 1 - 2e-5;

/** The picture's plane { U, V, N } through c (unfold-figure-place.js, whose own it is): where the world's point X is in it, [u, v]; and the point that is h over (u, v), into `out`. */
export const inPlane = (X, c, { U, V }) => [(X[0] - c[0]) * U[0] + (X[1] - c[1]) * U[1] + (X[2] - c[2]) * U[2], (X[0] - c[0]) * V[0] + (X[1] - c[1]) * V[1] + (X[2] - c[2]) * V[2]];
export const overPlane = (c, { U, V, N }, u, v, h, out) => { for (let i = 0; i < 3; i++) out[i] = c[i] + u * U[i] + v * V[i] + h * N[i]; return out; };

/**
 * T as the closed sheet has it, on the root's cell, or null for a surface with no such cell, or one whose middle is
 * not the paper's. The index j counts round T, counter-clockwise for the eye.
 *   bv[j], bs[j]    its j-th corner, and the side from there to the next, by their numbers in the cell
 *   ang[j]          the way to that corner from T's middle;  middleOf(j, m): to the middle of the m sides from there
 *   ideal(j), feature(j)   whether it is at infinity; the point of the surface that stands there, or null
 *   glued(j), open(j)      whether the side from there is glued, or a funnel's waist
 *   sides[j]        { n: its normal, into T;  m: where its circle's middle is on the paper;  a0, da: the first ray that
 *                   ends on it and how far round the last is;  va, vb, len: its two ends and its length; a corner at
 *                   infinity has the mouth of its needle for the side's end }
 *   mouths          its runs of sides that are not glued: { side: the run's first j, sides: how many, flare: a funnel's
 *                   waist, and what mouthCorners says of the mirror's corners }
 *   needlesOn(a)    the corners at infinity on a mouth, or on any run of sides: { q: which corner of the run; n1, n2,
 *                   mouth: inNeedle's; xi: the point of the paper's rim }
 */
export function cellOf(H) {
  const O = H && H.O, K = O && O.K, mesh = H && H.mesh;
  if (!K || !O.glued || !O.features || !mesh || !mesh.pieces || H.round || H.handle) return null;
  const k = K.k, Rm = mesh.pieces[mesh.root].M, nrm = K.normals.map((n) => apply(Rm, n));
  if (nrm.some((n) => !(form(ORIGIN, n) > 1e-6))) return null;
  const idealV = (i) => !!(K.ideal && K.ideal[i]), corner = (i) => apply(Rm, idealV(i) ? K.xi[i] : K.verts[i]);
  const angV = [];
  for (let i = 0; i < k; i++) { const v = corner(i); angV.push(Math.atan2(v[1], v[0])); }
  let way = 0;
  for (let i = 0; i < k; i++) way += wrapPi(angV[(i + 1) % k] - angV[i]);
  if (Math.abs(Math.abs(way) - TAU) > 1e-6) return null;
  const bv = [], bs = [];
  for (let j = 0; j < k; j++) { const i = way > 0 ? j : k - 1 - j; bv.push(i); bs.push(way > 0 ? i : (i + k - 1) % k); }
  const at = (j) => ((j % k) + k) % k, ideal = (j) => idealV(bv[at(j)]), feature = (j) => O.features[bv[at(j)]] || null, glued = (j) => !!O.glued[bs[at(j)]], open = (j) => !!(O.opens && O.opens[bs[at(j)]]);
  // a side that runs to a corner at infinity ends at the mouth of the needle there
  const tips = [...(H.tips || []), ...(H.cusps || [])];
  const endOf = (n, j) => {
    const i = bv[at(j)];
    if (!idealV(i)) return corner(i);
    const x = tips.find((q) => q.cls === i), p0 = footOn(n, ORIGIN);
    return x ? towardRim(p0, x.xi, Math.max(0, Math.log(Math.max(1e-300, form(p0, x.n1) + form(p0, x.n2)) / x.mouth))) : corner(i);
  };
  const sides = [];
  for (let j = 0; j < k; j++) {
    const n = nrm[bs[j]], da = wrapTau(angV[bv[at(j + 1)]] - angV[bv[j]]), va = endOf(n, j), vb = endOf(n, j + 1);
    if (!(da > 1e-9)) return null;
    sides.push({ n, m: [n[0] / n[2], n[1] / n[2]], a0: angV[bv[j]], da, va, vb, len: dist(va, vb) });
  }
  const mouths = [];
  for (let j = 0; j < k; j++) {
    if (glued(j) || !glued(j - 1)) continue;
    let m = 1;
    while (m < k && !glued(j + m)) m++;
    const on = [], flare = open(j);
    for (let q = 0; q <= m; q++) on.push(feature(j + q));
    // (a mouth's own corners are its mirror's: no cone point, no end at infinity that is none, and none missing between two of its sides)
    if (on.some((g, q) => (g ? g.kind === 'cone' : ideal(j + q) || (q > 0 && q < m)) || (flare && (g || m > 1)))) return null;
    mouths.push(mouthCorners({ side: j, sides: m, flare }, on));
  }
  return {
    k, bv, bs, ang: bv.map((i) => angV[i]), ideal, feature, glued, open, sides, mouths,
    middleOf: (j, m) => { const a = angV[bv[at(j)]]; return a + wrapTau(angV[bv[at(j + m)]] - a) / 2; },
    needlesOn: (a) => needlesOf(H.tips || [], bv, way > 0).map((nd) => ({ ...nd, q: at(nd.j - a.side) })).filter((nd) => nd.q <= a.sides),
  };
}
/** The needles of some corners at infinity, each with its two sides in the order round T: { j, n1, n2, mouth, xi }. */
function needlesOf(tips, bv, forward) {
  return tips.map((x) => ({ j: bv.indexOf(x.cls), n1: forward ? x.n1 : x.n2, n2: forward ? x.n2 : x.n1, mouth: x.mouth, xi: x.xi, law: x.law }));
}

/**
 * The corners of a mirror along a mouth, a run of T's sides: on[q] is what stands at the run's q-th corner. The run is
 * half of the mirror, the leaf toward the eye's; the leaf behind has the other half, the same way along. So a corner at
 * either end of the run is one corner, and one inside it is two.
 *   at[q]     the place of the run's q-th corner, 0..1 along the run: the mirror's corners are evenly round it
 *   corners   every corner of the mirror: { turn: the angle round the mouth (0 the run's end, pi its beginning, between
 *             them on the side toward the eye), order }
 */
export function mouthCorners(a, on) {
  const m = a.sides, first = on[0] ? 1 : 0, last = on[m] ? 1 : 0, n = 2 * (m - 1) + first + last;
  a.at = on.map((g, q) => (q === 0 ? 0 : q === m ? 1 : (first ? 2 * q : 2 * q - 1) / n));
  a.corners = [];
  on.forEach((g, q) => {
    if (!g) return;
    const turn = Math.PI * (1 - a.at[q]);
    a.corners.push({ turn, order: g.order });
    if (q > 0 && q < m) a.corners.push({ turn: -turn, order: g.order });
  });
  return a;
}
/**
 * The least turn that brings each of some corners round a circle onto a mark of its order, { turn, order } both, the
 * marks evenly round; null where they do not go together.
 */
export function turnOnto(corners, marks) {
  const n = corners.length;
  if (marks.length !== n) return null;
  if (!n) return 0;
  let best = null;
  for (const mk of marks) {
    const turn = wrapPi(mk.turn - corners[0].turn);
    const fits = corners.every((c) => marks.some((x) => x.order === c.order && Math.abs(wrapPi(x.turn - c.turn - turn)) < 1e-6));
    if (fits && (best === null || Math.abs(turn) < Math.abs(best) - 1e-9)) best = turn;
  }
  return best;
}

/**
 * How far an end of the sheet may start turned round its axle (a tube's axis, a crown's neck) against where it is to go,
 * and still go straight there. Its ring draws together on the way, to three fifths at this turn and to a line at half a
 * turn (the page's Twist turns an end that far): past this it goes round the axle instead. A tube's end, which is as wide
 * as the figure, goes round from half of it on. A plan's start says so by its `round`:
 * { axles: [{ o, d }]: a point of each axle and its direction, at: { i, by }: the axle that the point last asked for is
 * turned round, and how far }. unfold-first-leg.js, mapLead, takes the turn back as the leg goes on.
 */
export const TURN_MOST = 0.6 * Math.PI;
/** Turn the point that stands at P[k], P[k + 1], P[k + 2] by the angle a round the axle { o, d }. */
export function turnAbout({ o, d }, a, P, k = 0) {
  const cs = Math.cos(a), sn = Math.sin(a), x = P[k] - o[0], y = P[k + 1] - o[1], z = P[k + 2] - o[2], h = (x * d[0] + y * d[1] + z * d[2]) * (1 - cs);
  P[k] = o[0] + x * cs + (d[1] * z - d[2] * y) * sn + d[0] * h;
  P[k + 1] = o[1] + y * cs + (d[2] * x - d[0] * z) * sn + d[1] * h;
  P[k + 2] = o[2] + z * cs + (d[0] * y - d[1] * x) * sn + d[2] * h;
  return P;
}

/**
 * The two mouths of a sheet on the two rims of a tube of the page (rim.js, tubeRims: high its upper rim, low its lower;
 * a funnel's bell is none): upper and lower are the mouths' corners as mouthCorners has them. Round the tube the angle
 * goes from the picture's left, 0, by the eye to its right, pi; the upper rim is walked from right to left, the lower back.
 * -> { up, low: how far each mouth has to turn round the tube for its corners to come on the rim's; most: the farther of
 * the two }, or null where they do not go together.
 */
export function ontoRims(upper, lower, high, low) {
  const marks = (r) => (r ? r.rim.orders.map((order, i) => ({ turn: r.rim.mid(i), order })) : []);
  const up = turnOnto(upper, marks(high)), lo = turnOnto(lower.map((c) => ({ turn: Math.PI - c.turn, order: c.order })), marks(low));
  return up === null || lo === null ? null : { up, low: lo, most: Math.max(Math.abs(up), Math.abs(lo)) };
}

/**
 * The paper's point under a point of the closed sheet (hyperbolic/fold.js: the puff lifts a point off the paper at
 * right angles), into `at`: P, on the hyperboloid; Q and f, the same before it is brought to the hyperboloid, which
 * stay exact near the paper's rim. On the rim itself, where a corner at infinity can be to the last digit (∞5∗23, typed),
 * f and Q are 0, the end of a needle (inNeedle), and P is far out that way: with no P the sheet had a point nowhere.
 * klein: the sheet is drawn in the Klein disc.
 */
export function paperOf(x, y, z, at, klein = false) {
  const r2 = x * x + y * y + z * z, f = r2 < 1 ? (klein ? 1 / Math.sqrt(1 - r2) : 1 / (1 - r2)) : 0, Q = at.Q, P = at.P;
  Q[0] = (klein ? x : 2 * x) * f; Q[1] = (klein ? y : 2 * y) * f; Q[2] = (klein ? 1 : 1 + r2) * f; at.f = f;
  if (!f) { const r = Math.sqrt(r2); P[0] = (1e8 * x) / r; P[1] = (1e8 * y) / r; P[2] = 1e8; return at; }
  const l = Math.sqrt(Math.max(1e-300, Q[2] * Q[2] - Q[0] * Q[0] - Q[1] * Q[1]));
  P[0] = Q[0] / l; P[1] = Q[1] / l; P[2] = Q[2] / l;
  return at;
}
/** Where a point (paperOf) is in a needle: t, its width over the width of the needle's mouth; w, 0 on its first side, 1 on its second. */
export function acrossNeedle(nd, { Q, f }) {
  const a = Math.max(0, form(Q, nd.n1)), b = Math.max(0, form(Q, nd.n2));
  return { t: f > 0 ? (a + b) / nd.mouth : 0, w: a + b > 1e-300 ? a / (a + b) : 0.5 };
}
/** The same as a figure has it, whose horn may show more of the needle than Unfold's does: t by the needle's own `law` (skin-ball.js, hornLaw), where it has one. */
export function inNeedle(nd, at) {
  const x = acrossNeedle(nd, at);
  if (nd.law) x.t = nd.law(x.t);
  return x;
}
/** A point of a funnel's collar (hyperbolic/mesh.js): { sd: the waist it is beyond, tau: its place along it, far: its share of the collar's width }, or null for a point within T. */
export function inCollar(waists, P) {
  let sd = null, deep = -1e-7;
  for (const s of waists) { const v = form(P, s.n); if (v < deep) { deep = v; sd = s; } }
  return sd ? { sd, tau: shareOf(sd, footOn(sd.n, P)), far: clampNum(Math.asinh(-deep) / COLLAR, 0, 1) } : null;
}
/** The page's bell (figure-sizes.js, BELL), which is such a collar, at the share `far` of its length: how far up its axis from the rim (A) and how far out (B), in the rim's radii. */
export function onBell(rings, far) {
  const last = rings.length - 1, q = far * last, i = Math.min(last - 1, Math.floor(q)), f = q - i, r0 = rings[i], r1 = rings[i + 1];
  return { A: r0.A + (r1.A - r0.A) * f, B: r0.B + (r1.B - r0.B) * f };
}
/**
 * The ray from T's middle through the point P: the side sd it ends on, how far round it is from that side's first ray
 * (dth), and the point's share u of it. (A ray through a corner belongs to either of the corner's sides: the side whose
 * span of directions it is in, or is nearest to, and there at the corner.)
 */
export function rayOf(sides, P) {
  const th = Math.atan2(P[1], P[0]), re = Math.hypot(P[0], P[1]) / (1 + P[2]);
  let sd = sides[0], dth = 0, slack = Infinity;
  for (let j = 0; j < sides.length && slack > 0; j++) {
    const q = wrapTau(th - sides[j].a0), da = sides[j].da, over = q <= da ? 0 : Math.min(q - da, TAU - q);
    if (over < slack) { slack = over; sd = sides[j]; dth = q <= da ? q : q - da < TAU - q ? da : 0; }
  }
  return { sd, dth, u: re > 1e-12 ? Math.min(1, re / endOfRay(sd, dth)) : 0 };
}
/** How far out on the paper the ray dth round from the side's first ray ends. */
function endOfRay(sd, dth) {
  const em = Math.cos(sd.a0 + dth) * sd.m[0] + Math.sin(sd.a0 + dth) * sd.m[1];
  return em > 1 ? em - Math.sqrt(em * em - 1) : 1;
}
/** A side's share at a point of it: 0 at its first end, 1 at its second, by the way along it. */
export function shareOf(sd, q) { const a = dist(sd.va, q), b = dist(sd.vb, q); return a <= sd.len && b <= sd.len ? a / sd.len : a < b ? 0 : 1; }
const B = [0, 0, 0];
/** The same where the ray dth round from the side's first ray ends. */
export function shareAt(sd, dth) {
  const re = Math.min(endOfRay(sd, dth), RIM_NEAR);
  return shareOf(sd, fromDisc(re * Math.cos(sd.a0 + dth), re * Math.sin(sd.a0 + dth), B));
}

/** A side's share where that ray ends as the sheet's own points go along it (hyperbolic/mesh.js, fineCell): by the straight line from its one end to its other, on the Klein disc. */
export function shareStraight(sd, dth) {
  const ct = Math.cos(sd.a0 + dth), st = Math.sin(sd.a0 + dth), em = Math.max(1, ct * sd.m[0] + st * sd.m[1]), { va, vb } = sd;
  const ax = va[0] / va[2], ay = va[1] / va[2], bx = vb[0] / vb[2] - ax, by = vb[1] / vb[2] - ay, f = ((ct / em - ax) * bx + (st / em - ay) * by) / (bx * bx + by * by);
  return f <= 0 ? 0 : f >= 1 ? 1 : f;
}

/** How far down each of some needles the sheet goes: its least width there, over the needle's mouth's. (The sheet stops short of infinity.) */
export function howDeep(scene, needles) {
  const at = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 }, least = needles.map(() => 1);
  for (let v = 0; v < scene.n; v++) { paperOf(scene.pos[3 * v], scene.pos[3 * v + 1], scene.pos[3 * v + 2], at); needles.forEach((nd, i) => { least[i] = Math.min(least[i], inNeedle(nd, at).t); }); }
  return least;
}
/** How far down a needle a point is, where the needle is t as wide as its mouth: 0 at the mouth, 1 at the sheet's end, which is `long` as wide. By the paper's own length: there a needle narrows evenly to its point, and the sheet's points stand evenly along it. */
export const downIn = (t, long) => Math.min(1, Math.max(0, (1 - t) / (1 - long)));
/** -> (x, y, z): whether a point of one of the closed sheet's lines is in the last hundredth of one of some needles: there a line leaves its own side and goes over to the corner itself. */
export function pastEnd(needles) {
  const at = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 };
  return (x, y, z) => { paperOf(x, y, z, at); return needles.some((nd) => inNeedle(nd, at).t < 0.01); };
}

/** A line of the figure, place(x) for x in 0..1, gone along evenly: -> (f) => the x at the share f of its length. */
export function evenWay(place, M = 256) {
  const len = new Float64Array(M + 1);
  for (let i = 1, a = place(0); i <= M; i++) { const b = place(i / M); len[i] = len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); a = b; }
  return (f) => {
    const l = Math.min(1, Math.max(0, f)) * len[M];
    let lo = 0, hi = M;
    while (hi - lo > 1) { const mi = (lo + hi) >> 1; if (len[mi] <= l) lo = mi; else hi = mi; }
    return (lo + (l - len[lo]) / Math.max(1e-12, len[hi] - len[lo])) / M;
  };
}

/**
 * T's rim as a ring of places, once round: along each side from its first end to its second, and across the mouth of
 * each of some needles (needlesOn), from its first side to its second.
 *   rim(sd, dth, q, P)    puts into q = [a, b] where the side sd goes at its ray dth, which ends at the point P
 *   across(nd, w, q, P)   the same at the share w of the way across the mouth of the needle nd
 */
export function ringOf(sides, rim, needles = [], across = null, M = 28) {
  const k = sides.length, ring = [], q = [0, 0], keep = (P) => ring.push([P[0] / P[2], P[1] / P[2], q[0], q[1]]);
  /** The point the share f of the way from a to b. */
  const between = (a, b, f) => { const l = dist(a, b), s0 = Math.sinh((1 - f) * l), s1 = Math.sinh(f * l), s = Math.sinh(l); return l > 1e-12 ? [0, 1, 2].map((i) => (s0 * a[i] + s1 * b[i]) / s) : a.slice(); };
  sides.forEach((sd, j) => {
    const nd = needles.find((x) => x.j === j);
    if (nd) for (let i = 0; i < 9; i++) {
      const C = between(sides[(j + k - 1) % k].vb, sd.va, i / 9), a = form(C, nd.n1), b = form(C, nd.n2), P = towardRim(C, nd.xi, Math.log((a + b) / nd.mouth));
      across(nd, a / (a + b), q, P);
      keep(P);
    }
    for (let i = 0; i < M; i++) {
      const P = between(sd.va, sd.vb, i / M), th = wrapTau(Math.atan2(P[1], P[0]) - sd.a0);
      rim(sd, th <= sd.da ? th : th - sd.da < TAU - th ? sd.da : 0, q, P);
      keep(P);
    }
  });
  return ring;
}
/**
 * The inside of a ring of places laid out evenly from it, on a plane: a point of T takes the mean of the places its rim
 * has (ringOf), each by how near it is and how wide it is seen from the point (mean value coordinates, on the Klein disc,
 * where T has straight sides). ring: counter-clockwise, [x, y: where it is on the Klein disc; a, b: where it goes].
 * -> (P, out): the place of the point P, inside it, into out = [a, b]
 */
export function evenWithin(ring) {
  const X = ring.map((r) => r[0]), Y = ring.map((r) => r[1]), A = ring.map((r) => r[2]), C = ring.map((r) => r[3]), n = X.length;
  /** tan of half the angle two places are seen under (below 0 where the ring bows in and is seen from behind) */
  const seen = (ax, ay, ra, bx, by, rb) => (ra * rb - ax * bx - ay * by) / (ax * by - ay * bx || 1e-300);
  // (asked by every point of the sheet, of every place of the ring: Math.hypot is ten times a square root's work, for a last digit)
  const far = (x, y) => Math.sqrt(x * x + y * y);
  return (P, out) => {
    const x = P[0] / P[2], y = P[1] / P[2], lx = X[n - 1] - x, ly = Y[n - 1] - y;
    let tx = X[0] - x, ty = Y[0] - y, rt = far(tx, ty), was = seen(lx, ly, far(lx, ly), tx, ty, rt), W = 0, a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0, nx = X[j] - x, ny = Y[j] - y, rn = far(nx, ny), now = seen(tx, ty, rt, nx, ny, rn), w = (was + now) / Math.max(1e-300, rt);
      W += w; a += w * A[i]; b += w * C[i];
      tx = nx; ty = ny; rt = rn; was = now;
    }
    out[0] = a / W; out[1] = b / W;
    return out;
  };
}
