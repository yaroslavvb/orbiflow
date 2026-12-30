// unfold-lead.js — where a point of The Folding's closed surface starts on the page's figure, for the figures that
// unfold-figure-ways.js does not know itself (it has the ball whose ends are all cone points, and the plates of mirrors). Of the
// plane: the tube (**), the Möbius band (*x), the ball with a handle (o), the balls with two cone points and a mirror's
// neck (22*) or cross-cap (22x), and the Klein bottle (xx). Of the sphere: the ball with two spikes (22, 33) and the
// round plate with a cone point (2*). Of the hyperbolic plane: the ball with necks, bells and crowns; its tubes and
// plates are in unfold-lead-hyp.js. Pure: no DOM, no WebGL.
//
// His words, 10 Dec 2026: "Some of the wallpaper groups: the transition is a little clunky. Make the transition
// better"; and Fri 11 Dec 2026, 20:54, on ∗642: "The transition is clunky. I need smooth transitions for all examples".
// Until then these went from the page's figure to The Folding's by a fade: two different shapes, one through the other,
// for a second and a half. Here each gets a motion, as the pillows and the plates have: every point of the sheet
// starts on the page's own figure and travels straight to where The Folding has it.
//
// Each plan answers, for unfold-figure.js's placeOnFigure:
//   kind    the name of the motion ('tube', 'band', 'handle', 'pouch', 'crosscap', 'bottle', 'necks', 'spindle',
//           'cone-plate', 'plate')
//   turn    how The Folding's world is to stand in the picture's plane for this figure (radians), or undefined to
//           keep the stand-in's; marks, waist: what unfold-figure.js is to find the turn by; least: true where the start stays
//           as it is and the closed sheet turns to where its points have the least way to go, all of them together
//   match   Map: a class of marked points -> the page's feature it is, where the plan decides it (the pouch)
//   flat    true where the start asks for a point's place on the flat tile too (the bottle: its sheet passes through itself)
//   oneSided   true for a figure that the page draws in one colour, having one side: the bottle and the band (unfold-first-leg.js, mapLead)
//   make(sim) -> start(x, y, z, sd, out, fx, fy): for a point of the closed surface (The Folding's coordinates; sd: +1
//           the leaf toward the eye, -1 the other; fx, fy: its place on the flat tile), where it starts, in the WORLD.
//           sim is the place (toWorld, sc).
// A plan is null where the figure is not the one it knows: the caller then fades, as before. test/unfold-starts.test.js
// holds that no surface of the catalogue comes to that.
//
// The page's figure, as figure.js poses it and gl3.js draws it (the world's y is toward the eye at home, z is up):
//   **   pieces[0].tube: variant 'annulus', an upright cylinder of radius waistR and half height halfH about the
//        piece's middle (gl3-mesh.js, emitTube).
//   *x   variant 'mobius': the band (waistR + w cos(u/2)) (cos u, sin u), w sin(u/2), w in [-halfH, halfH], tipped
//        back by MOBIUS_TILT about the world's x (gl3-mesh.js's own number, read from there). Its half twist is left-handed. The Folding's own band is the mirror
//        image (its ring is drawn in a left-handed frame: folds/roll.js, mobiusFold), and no motion takes a band to
//        its mirror image without passing through itself: the page takes the other twist (TUNE.mobius.twist there),
//        which The Folding has always offered.
//   o    a ball with two ports and one handle: a tube of radius rho along tubes[0].path, from rim to rim.
//   22*  a ball with two spikes and a neck that ends in the mirror's rim.
//   xx   a ball with a pinched cap at either end of one axis (gl3-mesh.js, crosscapPoint).
// A neck's profile is gl3-figure.js's neckRings (a Hermite curve from the ball to the rim), a spike's is spikeRings
// (R + h (1 - g / th0)^1.5 at the angle g from its axis): both are repeated here, and test/unfold-lead.test.js holds them
// to the page's own numbers. A mirror with corners is its crown, whose shape is the figure's own (rim.js, cupOf).

import { MOBIUS_TILT, MOBIUS_FLARE, crosscapPoint, CROSSCAP_ANGLE_POWER } from './gl3-mesh.js';
import { HORN_LEN, endHalf } from './open-end.js';
import { cupOf } from './rim.js';
import { sub, scale, addScaled, dot, cross, len, norm, smooth } from './vendor/zipper/geo/vec.js';
import { cellOf, clampNum, downIn, evenWay, evenWithin, howDeep, inCollar, inNeedle, onBell, overPlane, paperOf, pastEnd, rayOf, ringOf, shareAt, shareStraight, turnOnto, wrapPi, wrapTau, ON_RIM, TAU, TURN_MOST } from './unfold-cell.js';
import { conedPlan, skirtsPlan, sleevePlan } from './unfold-lead-hyp.js';

export { MOBIUS_TILT, MOBIUS_FLARE };

/**
 * A neck's profile (gl3-figure.js, neckRings): for the angle g from the neck's axis, how far the surface is from the ball's
 * middle. R: the ball's radius; e: the end ({ thB, rimH, rimR, blend }).
 * -> { rim: the angle of the rim, foot: where the neck leaves the ball (thB), at(g) }
 * Past the foot it is the ball's own radius; inside the rim, the rim's.
 */
export function neckProfile(R, e, m = 64) {
  const thB = e.thB, p0x = R * Math.cos(thB), p0y = R * Math.sin(thB), p1x = e.rimH, p1y = e.rimR;
  const t0x = Math.sin(thB), t0y = -Math.cos(thB);
  const chx = p1x - p0x, chy = p1y - p0y, L = Math.hypot(chx, chy);
  let t1x = L > 1e-6 ? chx / L : t0x, t1y = L > 1e-6 ? chy / L : t0y;
  const blend = Number.isFinite(e.blend) ? e.blend : 0;
  t1x = t1x + (1 - t1x) * blend; t1y = t1y * (1 - blend);
  const l1 = Math.hypot(t1x, t1y) || 1; t1x /= l1; t1y /= l1;
  const G = new Float64Array(m + 1), Rd = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) {
    const t = i / m, h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
    const A = h00 * p0x + h10 * t0x * L + h01 * p1x + h11 * t1x * L, B = Math.max(0, h00 * p0y + h10 * t0y * L + h01 * p1y + h11 * t1y * L);
    G[i] = Math.atan2(B, A); Rd[i] = Math.hypot(A, B);
  }
  // (the angle falls from the foot to the rim: where the curve should turn back for a moment, the table is held level)
  for (let i = 1; i <= m; i++) if (G[i] > G[i - 1]) G[i] = G[i - 1];
  const rim = G[m], foot = G[0];
  return {
    rim, foot,
    at(g) {
      if (!(g < foot)) return R;
      if (g <= rim) return Rd[m];
      let lo = 0, hi = m;                                                     // G[lo] >= g > G[hi]
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (G[mid] >= g) lo = mid; else hi = mid; }
      const d = G[lo] - G[hi], f = d > 1e-12 ? (G[lo] - g) / d : 0;
      return Rd[lo] + (Rd[hi] - Rd[lo]) * f;
    },
  };
}

/**
 * How far a ball of the page's figure reaches along a direction: its radius, with its spikes and its necks.
 * piece: a pose's piece with no shape of its own ({ c, R, ends }). -> (d: unit) => the distance from its middle, or
 * null for a ball with an end this does not know (a cross-cap; a cusp, unless hornLog is given).
 * hornLog: a cusp's horn stands h s^1.5 high at the angle g from its axis, s = ln(th0 / g) / hornLog, 1 at most
 * (gl3-figure.js, hornRings; HORN_LOG).
 */
export function ballReach(piece, hornLog = 0) {
  const R = piece.R, spikes = [], necks = [];
  for (const e of piece.ends || []) {
    if (e.kind === 'spike' && (!e.cusp || hornLog > 0)) spikes.push({ dir: e.dir, th0: e.th0, h: e.h, cusp: !!e.cusp });
    else if ((e.kind === 'neck' || e.kind === 'port' || e.kind === 'mirror') && Number.isFinite(e.thB) && Number.isFinite(e.rimH) && Number.isFinite(e.rimR)) necks.push({ dir: e.dir, prof: neckProfile(R, e) });
    else return null;
  }
  return (d) => {
    let r = R;
    for (const s of spikes) {
      const g = Math.acos(clampNum(dot(d, s.dir), -1, 1));
      if (g < s.th0) r += s.cusp ? s.h * Math.pow(Math.min(1, Math.log(s.th0 / Math.max(g, 1e-12)) / hornLog), 1.5) : s.h * Math.pow(1 - g / s.th0, 1.5);
    }
    for (const k of necks) { const g = Math.acos(clampNum(dot(d, k.dir), -1, 1)); if (g < k.prof.foot) r = k.prof.at(g); }
    return r;
  };
}

// ---- a cusp: the sheet's needle on the figure's horn --------------------------------------------------------------------

/** A cusp's horn on the page's figure narrows to a twentieth of its foot (gl3-figure.js, hornRings: T0 = 0.05). */
export const HORN_LOG = Math.log(20), HORN_TOP = 0.05;
/** A pillow's needle is on the horn where it is no wider than its mouth, and comes off it by HORN_BLEND times that width. */
export const HORN_BLEND = 2.2;
/** A cusp's needle counts as begun where it is this share as wide as at the middle of the cell. */
export const HORN_MOUTH = 0.35;

/**
 * The needle of a cusp (unfold-hyp.js names them: the rim's point, the two sides, the mouth's width) with the figure's
 * horn e for it: { n1, n2, mouth } the needle's, A the horn's axis, B across it in the figure's plane toward the needle's
 * second side, as the place carries the paper's own direction, th0 the horn's foot. Null where B is along the axis.
 */
export function hornOf(cusp, e, toWorld) {
  const w = sub(toWorld([cusp.across[0], cusp.across[1], 0]), toWorld([0, 0, 0])), B = addScaled(w, e.dir, -dot(w, e.dir)), l = len(B);
  return l > 1e-9 ? { n1: cusp.n1, n2: cusp.n2, mouth: cusp.mouth, A: e.dir, B: [B[0] / l, B[1] / l, B[2] / l], th0: e.th0 } : null;
}
/**
 * Near a cusp a point goes by where it is in the needle (unfold-cell.js, inNeedle: t, w): how wide the needle is there,
 * against its width at the mouth, is how far up the horn it starts (the horn's own width falls the same way), and its
 * share of the way across, from one side of the needle to the other, is its share of half the way round the horn, on its
 * leaf's side s. H: hornOf's, with C across the horn toward the eye. d, the direction from the ball's middle, is bent in place.
 */
export function bendOnHorn(d, H, { t, w }, s) {
  if (!(t < HORN_BLEND)) return;
  const mix = smooth((HORN_BLEND - t) / (HORN_BLEND - 1));
  const g = H.th0 * Math.max(HORN_TOP, Math.min(1, t)), cg = Math.cos(g), sg = Math.sin(g), cw = -Math.cos(Math.PI * w), sw = Math.sin(Math.PI * w) * s;
  for (let i = 0; i < 3; i++) d[i] = (1 - mix) * d[i] + mix * (cg * H.A[i] + sg * (cw * H.B[i] + sw * H.C[i]));
  const l = len(d) || 1;
  d[0] /= l; d[1] /= l; d[2] /= l;
}

// ---- ** : the tube ---------------------------------------------------------------------------------------------------

/**
 * The tube: both are cylinders, and The Folding's stands upright on the page (STAND_TURN). A point keeps its
 * direction from the axis and its share of the length: the tube only changes its proportions.
 */
function tubePlan(scene, pose) {
  const p = pose.pieces.length === 1 ? pose.pieces[0] : null, tb = p && p.tube, P = scene.fold && scene.fold.params;
  if (!tb || tb.variant !== 'annulus' || tb.style === 'funnel' || (tb.corners || []).length || (tb.corners2 || []).length) return null;
  if (!P || !P.roll || !P.center || !(P.radius > 0) || !(tb.waistR > 0) || !(tb.halfH > 0)) return null;
  // (The Folding's tube: a circle of P.radius about the line through P.center across the roll)
  const ax = [-P.roll[1], P.roll[0]];
  let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < scene.n; v++) { const h = (scene.pos[3 * v] - P.center[0]) * ax[0] + (scene.pos[3 * v + 1] - P.center[1]) * ax[1]; if (h < lo) lo = h; if (h > hi) hi = h; }
  if (!(hi > lo)) return null;
  const mid = (lo + hi) / 2, half = (hi - lo) / 2;
  return {
    kind: 'tube',
    make(sim) {
      // (the axis in the world; the page's is the world's z)
      const o = sim.toWorld([P.center[0], P.center[1], P.center[2]]), a1 = sim.toWorld([P.center[0] + ax[0], P.center[1] + ax[1], P.center[2]]);
      const aw = norm(sub(a1, o));
      if (Math.abs(aw[2]) < 0.999) return null;                               // (not upright: no motion)
      const up = aw[2] < 0 ? -1 : 1, W = [0, 0, 0];
      return (x, y, z, sd, out) => {
        sim.toWorld([x, y, z], W);
        const h = ((x - P.center[0]) * ax[0] + (y - P.center[1]) * ax[1] - mid) / half;
        let rx = W[0] - o[0], ry = W[1] - o[1];
        const l = Math.hypot(rx, ry);
        if (l > 1e-9) { rx /= l; ry /= l; } else { rx = 0; ry = 1; }
        out[0] = p.c[0] + tb.waistR * rx; out[1] = p.c[1] + tb.waistR * ry; out[2] = p.c[2] + up * h * tb.halfH;
        return out;
      };
    },
  };
}

// ---- *x : the Möbius band --------------------------------------------------------------------------------------------

/**
 * The band: The Folding's is (R + c cos al) (cos th n + sin th d) + c sin al z, al = chi th, about its middle, with
 * n across the strip and d along it; the page's is the same band with u for th, in its own frame. With the page's
 * twist (chi < 0) and n standing where the page's band lies flat (the turn below), the two differ by the tip of the
 * page's band and by their proportions alone.
 */
function bandPlan(scene, pose) {
  const p = pose.pieces.length === 1 ? pose.pieces[0] : null, tb = p && p.tube, P = scene.fold && scene.fold.params;
  if (!tb || tb.variant !== 'mobius' || !P || !P.along || !P.across || !P.center || !(P.ringRadius > 0) || !(P.halfWidth > 0)) return null;
  if (!(P.twist < 0)) return null;                                           // (the mirror image of the page's band)
  const n = P.across, d = P.along, C = P.center, chi = P.twist / 2, flare = !!(tb.flare && tb.flare[0]);
  const ct = Math.cos(MOBIUS_TILT), st = Math.sin(MOBIUS_TILT);
  return {
    kind: 'band', oneSided: true,
    // (n, the way the band lies flat, to the world's +x, where the page's does. The Folding's x, y stand on U, V
    // turned by `turn`, and U is the world's -x: a direction at the angle a of The Folding's plane is seen at
    // a + turn, and the world's +x at pi)
    turn: Math.PI - Math.atan2(n[1], n[0]),
    make() {
      return (x, y, z, sd, out) => {
        const X = (x - C[0]) * n[0] + (y - C[1]) * n[1], Y = (x - C[0]) * d[0] + (y - C[1]) * d[1], Z = z - C[2];
        const th = Math.atan2(Y, X), al = chi * th, c = (Math.hypot(X, Y) - P.ringRadius) * Math.cos(al) + Z * Math.sin(al);
        const s = clampNum(c / P.halfWidth, -1.5, 1.5), w = s * tb.halfH * (flare ? 1 + MOBIUS_FLARE * s * s : 1);
        const thA = th / 2, rad = tb.waistR + w * Math.cos(thA), lx = rad * Math.cos(th), ly = rad * Math.sin(th), lz = w * Math.sin(thA);
        out[0] = p.c[0] + lx; out[1] = p.c[1] + ly * ct - lz * st; out[2] = p.c[2] + ly * st + lz * ct;
        return out;
      };
    },
  };
}

// ---- o : the ball with a handle --------------------------------------------------------------------------------------

/**
 * A tube's line by its arc length: acc how far each point of its path is along it, total the whole, and dirAt its
 * direction there, as gl3.js's tube has it: out of the port `first` at its first point, into the port `last` at its
 * last, and along its neighbours between.
 */
export function tubeLine(path, first, last) {
  const end = path.length - 1, acc = new Float64Array(end + 1);
  for (let i = 1; i <= end; i++) acc[i] = acc[i - 1] + len(sub(path[i], path[i - 1]));
  return { acc, total: acc[end], dirAt: path.map((_, i) => norm(i === 0 ? first.dir : i === end ? scale(last.dir, -1) : sub(path[i + 1], path[i - 1]))) };
}

/**
 * The ball with a handle is a torus whose way round the ring goes up the handle and back through the ball, and whose
 * way round the tube goes round the handle. On the ball, the circles round the tube are the circles of the pencil
 * that holds the two rims (each a circle about a point of the plane of the handle, none meeting another): from one
 * rim, widening to the great circle half-way, to the other rim. Each circle, on the ball and on the handle, is
 * measured from its side away from the hole toward the eye, as The Folding's ring is.
 *
 * A point of the ring takes the circle whose middle is seen from the ring's middle in the same direction, so the
 * circles' middles travel straight outward or inward and nothing slides round the ring.
 */
function handlePlan(scene, pose) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null, tubes = pose.tubes || [], P = scene.fold && scene.fold.params;
  if (!ball || ball.shape || tubes.length !== 1 || !P || !P.center || !(P.ringRadius > 0) || !(P.tubeRadius > 0)) return null;
  const ports = (ball.ends || []).filter((e) => e.kind === 'port');
  if (ports.length !== 2 || ball.ends.length !== 2) return null;
  const tb = tubes[0], path = tb.path, rho = tb.rho, reach = ballReach(ball);
  if (!reach || !path || path.length < 3 || !(rho > 0)) return null;
  const c0 = ball.c;
  // (the handle lies in the plane y = the ball's middle: the picture's plane at home)
  if (ports.some((e) => Math.abs(e.dir[1]) > 1e-6) || path.some((q) => Math.abs(q[1] - c0[1]) > 1e-6)) return null;
  // the path from port A to port B
  const near = (q, e) => Math.hypot(q[0] - e.rimC[0], q[1] - e.rimC[1], q[2] - e.rimC[2]);
  const A = near(path[0], ports[0]) <= near(path[0], ports[1]) ? ports[0] : ports[1], B = A === ports[0] ? ports[1] : ports[0];
  const gr = Math.atan2(A.rimR, A.rimH);
  if (Math.abs(Math.atan2(B.rimR, B.rimH) - gr) > 1e-6 || Math.abs(A.rimR - rho) > 0.05 * rho) return null;
  // the frame of the plane: m between the two ports, ex from A's side to B's
  const sx = A.dir[0] + B.dir[0], sz = A.dir[2] + B.dir[2], dx = B.dir[0] - A.dir[0], dz = B.dir[2] - A.dir[2];
  const ls = Math.hypot(sx, sz), ld = Math.hypot(dx, dz);
  if (!(ls > 1e-6) || !(ld > 1e-6)) return null;
  const m = [sx / ls, 0, sz / ls], ex = [dx / ld, 0, dz / ld], delta = Math.atan2(ld / 2, ls / 2);
  if (!(delta > gr + 1e-3)) return null;
  // the pencil: its two limit points at the angles -+alpha from m, tan(alpha / 2) = k
  const zin = Math.tan((delta - gr) / 2), k = Math.sqrt(Math.tan((delta + gr) / 2) * zin), s0 = Math.log((k + zin) / (k - zin));
  const W3 = [0, 0, 0];
  /** The ball's circle at s (s0: B's rim; -s0: A's): the point at the angle f round it (0: away from the hole; pi/2: toward the eye). */
  const onBall = (s, f, out) => {
    const tin = 2 * Math.atan(k * Math.tanh(s / 2)), tout = 2 * Math.atan2(k * Math.cosh(s / 2), Math.sinh(s / 2));
    const tc = (tin + tout) / 2, g = (tout - tin) / 2, cg = Math.cos(g), sg = Math.sin(g), cf = Math.cos(f), sf = Math.sin(f);
    // (in the plane's frame: n = sin tc ex + cos tc m, e1 = cos tc ex - sin tc m)
    const a = cg * Math.sin(tc) + sg * cf * Math.cos(tc), b = cg * Math.cos(tc) - sg * cf * Math.sin(tc);
    W3[0] = a * ex[0] + b * m[0]; W3[1] = sg * sf; W3[2] = a * ex[2] + b * m[2];
    const r = reach(W3);
    out[0] = c0[0] + r * W3[0]; out[1] = c0[1] + r * W3[1]; out[2] = c0[2] + r * W3[2];
    return out;
  };
  // the handle: its line by arc length, from A's rim to B's
  const fromA = near(path[0], A) <= near(path[path.length - 1], A), { acc, total, dirAt } = tubeLine(path, fromA ? A : B, fromA ? B : A);
  const tan = [0, 0, 0], mid = [0, 0, 0];
  /** The handle's line at u (0: A's rim, 1: B's): its point (mid) and its direction from A to B (tan), in the world. */
  const onLine = (u) => {
    const s = (fromA ? u : 1 - u) * total, sg = fromA ? 1 : -1;
    let i = 1;
    while (i < acc.length - 1 && acc[i] < s) i++;
    const f = acc[i] > acc[i - 1] ? Math.max(0, Math.min(1, (s - acc[i - 1]) / (acc[i] - acc[i - 1]))) : 0, a = path[i - 1], b = path[i], ta = dirAt[i - 1], tb3 = dirAt[i];
    mid[0] = a[0] + (b[0] - a[0]) * f; mid[1] = a[1] + (b[1] - a[1]) * f; mid[2] = a[2] + (b[2] - a[2]) * f;
    const q = norm([sg * (ta[0] + (tb3[0] - ta[0]) * f), 0, sg * (ta[2] + (tb3[2] - ta[2]) * f)]);
    tan[0] = q[0]; tan[1] = 0; tan[2] = q[2];
  };
  /** The handle's circle at u: the point at the angle f round it. Away from the hole is the line's direction turned a quarter, from ex toward m. */
  const onHandle = (u, f, out) => {
    onLine(u);
    const ta = tan[0] * ex[0] + tan[2] * ex[2], tb2 = tan[0] * m[0] + tan[2] * m[2];        // (in the plane's frame)
    const oa = -tb2, ob = ta, cf = Math.cos(f), sf = Math.sin(f);
    out[0] = mid[0] + rho * cf * (oa * ex[0] + ob * m[0]); out[1] = mid[1] + rho * sf; out[2] = mid[2] + rho * cf * (oa * ex[2] + ob * m[2]);
    return out;
  };
  return {
    kind: 'handle',
    /** Where the handle's waist is seen from: the seam round the tube opens there. (unfold-figure.js works the turn out.) */
    waist: path[path.length >> 1].slice(),
    make(sim) {
      const Cw = sim.toWorld([P.center[0], P.center[1], P.center[2]]), Rr = sim.sc * P.ringRadius;
      const inPlane = (X) => [(X[0] - Cw[0]) * ex[0] + (X[2] - Cw[2]) * ex[2], (X[0] - Cw[0]) * m[0] + (X[2] - Cw[2]) * m[2]];
      // the way round: K steps of the handle from A to B, then K of the ball from B back to A; for each, the
      // direction its circle's middle is seen in from the ring's middle
      const K = 192, om = new Float64Array(2 * K + 1), q0 = [0, 0, 0], q1 = [0, 0, 0];
      const middle = (i) => {
        if (i <= K) { onLine(i / K); return inPlane(mid); }
        const s = s0 - ((i - K) / K) * 2 * s0;
        onBall(s, 0, q0); onBall(s, Math.PI, q1);
        return inPlane([(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2, (q0[2] + q1[2]) / 2]);
      };
      let way = 0;
      for (let i = 0; i <= 2 * K; i++) {
        const q = middle(i), a = Math.atan2(q[1], q[0]);
        if (i === 0) { om[0] = a; continue; }
        let d = a - om[i - 1];
        d -= TAU * Math.round(d / TAU);
        om[i] = om[i - 1] + d;
        if (i === 1) way = d < 0 ? -1 : 1;
        if (!(d * way > 0)) return null;                                      // (the ring's middle does not see the way round in order)
      }
      if (Math.abs(Math.abs(om[2 * K] - om[0]) - TAU) > 1e-3) return null;
      const W = [0, 0, 0];
      return (x, y, z, sd, out) => {
        sim.toWorld([x, y, z], W);
        const q = inPlane(W), rr = Math.hypot(q[0], q[1]), f = Math.atan2(W[1] - Cw[1], rr - Rr);
        // (the ring's angle, brought into the table's span)
        let a = Math.atan2(q[1], q[0]) - om[0];
        a = way > 0 ? a - TAU * Math.floor(a / TAU) : a - TAU * Math.ceil(a / TAU);
        a += om[0];
        let lo = 0, hi = 2 * K;
        while (hi - lo > 1) { const mi = (lo + hi) >> 1; if ((om[mi] - a) * way <= 0) lo = mi; else hi = mi; }
        const dd = om[hi] - om[lo], g = lo + (Math.abs(dd) > 1e-12 ? (a - om[lo]) / dd : 0);
        if (g <= K) return onHandle(g / K, f, out);
        return onBall(s0 - ((g - K) / K) * 2 * s0, f, out);
      };
    },
  };
}

// ---- 22* : the ball with two cone points and a mirror's neck ------------------------------------------------------------

/**
 * The pouch: two leaves over one rectangle, joined along three sides (the crease, the seam, and the side folded on
 * itself between the two cone points) and open along the fourth, the mirror. On the ball the leaf toward the eye is
 * the half toward the eye less the mouth of the neck, the other leaf the other half; their common rim is the great
 * circle in the picture's plane: from the mouth round to one spike (the crease), on through the point behind the
 * neck to the other spike (the side between the cone points), and back to the mouth (the seam). A point of a leaf
 * is as far along the line from the leaf's middle to its rim as its start is from the half's pole to that rim's
 * place on the ball.
 */
function pouchPlan(scene, pose, feats) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null;
  if (!ball || ball.shape || (pose.tubes || []).length || scene.group.fold !== 'hinge') return null;
  const ends = ball.ends || [], spikes = ends.filter((e) => e.kind === 'spike' && !e.cusp), necks = ends.filter((e) => e.kind === 'mirror' || e.kind === 'neck');
  if (ends.length !== 3 || spikes.length !== 2 || necks.length !== 1) return null;
  const neck = necks[0], reach = ballReach(ball);
  if (!reach || ends.some((e) => Math.abs(e.dir[1]) > 1e-6)) return null;
  // the folded sheet: a rectangle, the mirror along one side, the crease along a side next to it
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let v = 0; v < scene.n; v++) { const x = scene.pos[3 * v], y = scene.pos[3 * v + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const eps = 1e-4 * Math.max(x1 - x0, y1 - y0);
  if (!(x1 - x0 > 100 * eps) || !(y1 - y0 > 100 * eps)) return null;
  const mirror = scene.edges.filter((e) => e.mirror), crease = scene.creases;
  if (mirror.length !== 1 || crease.length !== 1) return null;
  /** The side of the rectangle that every point of a line lies on: 'x0' | 'x1' | 'y0' | 'y1' | null. */
  const sideOf = (arr) => {
    const on = { x0: true, x1: true, y0: true, y1: true };
    for (let k = 0; k < arr.length; k += 3) {
      if (Math.abs(arr[k] - x0) > eps) on.x0 = false;
      if (Math.abs(arr[k] - x1) > eps) on.x1 = false;
      if (Math.abs(arr[k + 1] - y0) > eps) on.y0 = false;
      if (Math.abs(arr[k + 1] - y1) > eps) on.y1 = false;
    }
    const got = Object.keys(on).filter((s) => on[s]);
    return got.length === 1 ? got[0] : null;
  };
  const mouthSide = sideOf(mirror[0].out), creaseSide = sideOf(crease[0].out);
  if (!mouthSide || !creaseSide || mouthSide[0] === creaseSide[0]) return null;
  // p: 0 on the crease, 1 on the seam; q: 0 on the mouth, 1 on the side between the cone points
  const alongX = creaseSide[0] === 'x';
  const pOf = alongX ? (x) => (creaseSide === 'x0' ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0)) : (x, y) => (creaseSide === 'y0' ? (y - y0) / (y1 - y0) : (y1 - y) / (y1 - y0));
  const qOf = alongX ? (x, y) => (mouthSide === 'y0' ? (y - y0) / (y1 - y0) : (y1 - y) / (y1 - y0)) : (x) => (mouthSide === 'x0' ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0));
  // the two cone points: one where the crease ends, one where the seam ends
  const seen = new Map();
  for (const c of scene.cones) if (!seen.has(c.cls)) seen.set(c.cls, c);
  const cones = [...seen.values()];
  if (cones.length !== 2 || cones.some((c) => c.onMirror)) return null;
  const at = (c) => [pOf(c.p[0], c.p[1]), qOf(c.p[0], c.p[1])];
  const cc = cones.find((c) => { const a = at(c); return Math.abs(a[0]) < 1e-3 && Math.abs(a[1] - 1) < 1e-3; });
  const cs = cones.find((c) => { const a = at(c); return Math.abs(a[0] - 1) < 1e-3 && Math.abs(a[1] - 1) < 1e-3; });
  if (!cc || !cs || cc === cs) return null;
  // which way round the leaf goes, seen from the eye (The Folding's z is toward the eye): the turn from the way p
  // grows to the way q grows, +1 counter-clockwise
  const turnWay = alongX
    ? (creaseSide === 'x0' ? 1 : -1) * (mouthSide === 'y0' ? 1 : -1)
    : -(creaseSide === 'y0' ? 1 : -1) * (mouthSide === 'x0' ? 1 : -1);
  // on the ball: en the neck's axis, ep across it in the picture's plane, on the crease's side. On the half toward
  // the eye p grows against ep and q against en (from the mouth toward the pole): seen from the eye that turn is
  // (ep x en) . Y, which is to be the leaf's own, or the leaf would have to pass through itself on its way.
  const en = neck.dir, ep = [turnWay * -en[2], 0, turnWay * en[0]];
  const psiOf = (d) => Math.atan2(dot(d, ep), dot(d, en));
  const psi = spikes.map((e) => psiOf(e.dir));
  const ic = psi[0] > 0 ? 0 : 1, is = 1 - ic;
  if (!(psi[ic] > 0) || !(psi[is] < 0)) return null;                         // (both spikes on one side of the neck)
  const prof = neckProfile(ball.R, neck), gm = prof.rim, psiC = psi[ic], psiS = psi[is];
  if (!(psiC > gm + 1e-3) || !(-psiS > gm + 1e-3)) return null;
  const match = new Map();
  if (Number.isInteger(spikes[ic].f)) match.set(cc.cls, spikes[ic].f);
  if (Number.isInteger(spikes[is].f)) match.set(cs.cls, spikes[is].f);
  const c0 = ball.c, B = [0, 0, 0], D = [0, 0, 0];
  /** The rim's place on the ball for the rectangle's rim point (p, q), on the leaf sd. */
  const rimAt = (p, q, side, sd) => {
    if (side === 3) {                                                       // the mouth: the half of the neck's rim on this leaf's side
      const f = Math.PI * p, cg = Math.cos(gm), sg = Math.sin(gm);
      B[0] = cg * en[0] + sg * Math.cos(f) * ep[0]; B[1] = sd * sg * Math.sin(f); B[2] = cg * en[2] + sg * Math.cos(f) * ep[2];
      return;
    }
    const a = side === 0 ? gm + q * (psiC - gm) : side === 2 ? -gm + q * (psiS + gm) : psiC + p * (TAU + psiS - psiC);
    B[0] = Math.cos(a) * en[0] + Math.sin(a) * ep[0]; B[1] = 0; B[2] = Math.cos(a) * en[2] + Math.sin(a) * ep[2];
  };
  return {
    kind: 'pouch', match,
    /** The pouch's marks and where the figure has them, for the turn: [fold x, fold y] -> world point. */
    marks: [
      { a: [cc.p[0], cc.p[1]], b: spikes[ic].tip },
      { a: [cs.p[0], cs.p[1]], b: spikes[is].tip },
      { a: alongX ? [(x0 + x1) / 2, mouthSide === 'y0' ? y0 : y1] : [mouthSide === 'x0' ? x0 : x1, (y0 + y1) / 2], b: neck.rimC },
    ],
    make() {
      return (x, y, z, sd, out) => {
        const p = clampNum(pOf(x, y), 0, 1), q = clampNum(qOf(x, y), 0, 1), dx = p - 0.5, dy = q - 0.5, ax = Math.abs(dx), ay = Math.abs(dy);
        const u = Math.min(1, 2 * Math.max(ax, ay)), s = sd < 0 ? -1 : 1;
        if (u < 1e-9) { const r = reach([0, s, 0]); out[0] = c0[0]; out[1] = c0[1] + s * r; out[2] = c0[2]; return out; }
        if (ay >= ax) rimAt(0.5 + dx / (2 * ay), dy < 0 ? 0 : 1, dy < 0 ? 3 : 1, s); else rimAt(dx < 0 ? 0 : 1, 0.5 + dy / (2 * ax), dx < 0 ? 0 : 2, s);
        // (from the pole of this leaf's half, [0, s, 0], along the great circle to the rim's place: u of the way)
        const om = Math.acos(clampNum(s * B[1], -1, 1)), so = Math.sin(om);
        const k0 = so > 1e-9 ? Math.sin((1 - u) * om) / so : 1 - u, k1 = so > 1e-9 ? Math.sin(u * om) / so : u;
        D[0] = k1 * B[0]; D[1] = k0 * s + k1 * B[1]; D[2] = k1 * B[2];
        const l = Math.hypot(D[0], D[1], D[2]) || 1; D[0] /= l; D[1] /= l; D[2] /= l;
        const r = reach(D);
        out[0] = c0[0] + r * D[0]; out[1] = c0[1] + r * D[1]; out[2] = c0[2] + r * D[2];
        return out;
      };
    },
  };
}

// ---- 22× : a ball with two spikes and a pinched cap -------------------------------------------------------------------

/**
 * His note of Fri 11 Dec, 18:27, on the first moments of 22×.
 * Both figures have a line of self-intersection. On The Folding's closed Pocket it runs along y, with
 * x = z = 0 in the normalised coordinates of folds/crosscap.js. The ends x = ±1, y = 1 are the cones.
 * Use the direction around that line as longitude about the cap, and measure latitude from a point
 * between the cleft and the edge joining the two cones. This keeps the sheet on the corresponding side
 * of the ball throughout the motion. The two pinches and both cone points have the same start as on
 * the Surface, and the two lips of the Pocket meet along exactly the cap's double line.
 */
function crosscapPlan(scene, pose) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null;
  const f = scene.fold.frame, map = scene.fold.finalMap;
  if (!ball || !ball.ends || ball.shape || !f || !map) return null;
  const cap = ball.ends.find((e) => e.kind === 'cross'), spikes = ball.ends.filter((e) => e.kind === 'spike' && !e.cusp);
  if (!cap || !cap.front || spikes.length < 2 || ball.ends.length !== spikes.length + 1 || Math.abs(cap.dir[1]) > 1e-6 || cap.front[1] < 0.99999) return null;
  if (spikes.some((e) => Math.abs(e.dir[1]) > 1e-6)) return null;
  const axis = cap.dir, across = [axis[2], 0, -axis[0]];
  const reach = ballReach({ R: ball.R, ends: spikes }), atCap = crosscapPoint(ball, cap);
  if (!reach) return null;
  /**
   * The plan for either way the spikes stand. lay(X, Y, r, cs, sn, out) takes a point of the closed sheet to the ball:
   * X, Y as above, r how far it is from the pinched line, and (cs, sn) its longitude about it.
   */
  const planBy = (match, lay) => ({
    kind: 'crosscap', match,
    make: () => (x, y, z, sd, out) => {
      const X = (x - f.xc) / f.hx, Y = (y - f.yc) / f.hy, Z = z / (f.hz * map.gamma);
      const r = Math.hypot(X, Z);
      // On the pinched line longitude is lost. Y / mu is the square of its cosine.
      if (r < 1e-6 && Y < 0.5 * (1 + map.mu)) return atCap(0, Math.acos(Math.sqrt(clampNum(Y / map.mu, 0, 1))), out);
      return lay(X, Y, r, r ? Z / r : 0, r ? X / r : 1, out);
    },
  });
  // At this longitude the cleft begins at Y = mu cos²: the latitude's point is midway from there to the cones' edge.
  const midAt = (cs) => 0.5 * (1 + map.mu * cs * cs);
  const onCap = (a, lon, out) => atCap(Math.pow(a / cap.thB, 1 / CROSSCAP_ANGLE_POWER), lon, out);
  /** From the ball's middle in the direction `out` to the ball. */
  const onBall = (out) => { const rad = reach(out); for (let i = 0; i < 3; i++) out[i] = ball.c[i] + rad * out[i]; return out; };
  if (spikes.length === 2 && spikes.every((e) => dot(e.dir, axis) < 0)) {
    const along = spikes.map((e) => dot(e.dir, across));
    if (along[0] * along[1] >= 0) return null;
    const right = along[0] > 0 ? spikes[0] : spikes[1], left = right === spikes[0] ? spikes[1] : spikes[0];
    const tilt = (e) => -Math.abs(dot(e.dir, across)) / dot(e.dir, axis);
    const kRight = tilt(right), kLeft = tilt(left);
    const match = new Map(scene.cones.map((c) => [c.cls, (c.p[0] < f.xc ? left : right).f]));
    return planBy(match, (X, Y, r, cs, sn, out) => {
      // Choose the slope on each side so that the ray through its cone (r = Y = 1) points along that spike.
      const mid = midAt(cs), slope = 0.5 * ((1 + sn) * kRight + (1 - sn) * kLeft);
      const a = Math.atan2(r * slope * (1 - mid), mid - Y);
      if (a < cap.thB) return onCap(a, Math.atan2(-sn, cs), out);
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let i = 0; i < 3; i++) out[i] = ca * axis[i] + sa * (i === 1 ? cs : sn * across[i]);
      return onBall(out);
    });
  }
  // General k >= 3 (or outer spikes past the equator): map cone points along Y = 1 smoothly onto the k spikes in the y = 0 plane.
  const spikesSorted = spikes.map((e) => ({ e, beta: Math.atan2(dot(e.dir, across), -dot(e.dir, axis)) })).sort((a, b) => b.beta - a.beta);
  const byCls = new Map();
  for (const c of scene.cones) if (!byCls.has(c.cls)) byCls.set(c.cls, { cls: c.cls, X: (c.p[0] - f.xc) / f.hx });
  const conesSorted = [...byCls.values()].sort((a, b) => b.X - a.X);
  if (conesSorted.length !== spikesSorted.length) return null;
  const match = new Map();
  conesSorted.forEach((c, i) => match.set(c.cls, spikesSorted[i].e.f));
  const betaOf = (x) => {
    if (x >= conesSorted[0].X) return spikesSorted[0].beta;
    const last = conesSorted.length - 1;
    if (x <= conesSorted[last].X) return spikesSorted[last].beta;
    for (let i = 0; i < last; i++) {
      if (x >= conesSorted[i + 1].X) {
        const span = conesSorted[i].X - conesSorted[i + 1].X;
        const w = span > 1e-12 ? (conesSorted[i].X - x) / span : 0;
        return spikesSorted[i].beta + w * (spikesSorted[i + 1].beta - spikesSorted[i].beta);
      }
    }
    return spikesSorted[last].beta;
  };
  const k0 = 1.5;
  return planBy(match, (X, Y, r, cs, sn, out) => {
    const mid = midAt(cs), a0 = Math.atan2(r * k0 * (1 - mid), mid - Y);
    const wY = smooth((Y - mid) / (1 - mid)), xc = clampNum(X, -1, 1);
    const dB = wY > 0 ? wY * (betaOf(xc) - Math.atan(k0 * xc)) : 0;
    const v0 = Math.cos(a0), s0 = Math.sin(a0), v1 = s0 * cs, v2 = s0 * sn;
    const cd = Math.cos(dB), sdB = Math.sin(dB);
    const va = v0 * cd + v2 * sdB, vc = -v0 * sdB + v2 * cd;
    const a = Math.acos(clampNum(va, -1, 1));
    if (a < cap.thB) return onCap(a, Math.atan2(-vc, v1), out);
    for (let i = 0; i < 3; i++) out[i] = va * axis[i] + (i === 1 ? v1 : vc * across[i]);
    return onBall(out);
  });
}

// ---- ×× : a ball with a pinched cap at either end ------------------------------------------------------------------------

/**
 * The Klein bottle, the last of the flat ones that faded. On the page it is a ball with a cross-cap at either end of one
 * axis; in The Folding one tube, which hooks over and comes in through its own wall (folds/bottle.js). Both are the
 * plane of ×× rolled up: xi across its glide axes and eta along them, where (xi, eta) is the same point of the surface
 * as (xi + b, eta) and as (−xi, eta + A).
 *
 * On the ball the two kinds of glide axis, xi = 0 and xi = b / 2, are the two lines the caps are pinched along. So a
 * ring of the tube, all the xi at one eta, is a great circle through both caps, and from one end of the tube to the
 * other the rings turn half way round the ball's axis: that is how the tube's end meets its beginning turned over.
 *
 * That leaves free how evenly the rings turn (TURN) and where along each ring the caps are met (SLIP): the ways from the
 * one picture to the other. These leave the sheet's points the least way to go to the bottle as it stands upright, all
 * of them together, among those that cover the ball once and turn nowhere slower than half as fast as they would evenly:
 * found by a search, and test/unfold-lead.test.js holds the way they go. (In half turns of eta, e = pi eta / A: TURN has
 * the period of a half turn and SLIP changes its sign over one, as the surface asks.)
 */
const near = (x) => x * x * (2 - x);          // (slow at the pinched line, so that the sheet's points beside it stand close to it, and the cap's end is a line and no row of teeth)
const TURN = Object.freeze({ at: 2.03, c2: 0.27, s2: -0.23, c4: 0.07, s4: 0.01 }), SLIP = Object.freeze({ c1: -0.11, s1: 0.3, c3: -0.08, s3: 0.01 }), CAP_SHARE = 0.55;
function bottlePlan(scene, pose) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null, P = scene.fold.params, caps = (ball && ball.ends) || [];
  if (!ball || ball.shape || !P || !P.axis || !P.center || !(P.glide > 0 && P.period > 0) || caps.length !== 2 || caps.some((e) => e.kind !== 'cross' || !e.front || e.front[1] < 0.99999 || Math.abs(e.dir[1]) > 1e-6)) return null;
  if (dot(caps[0].dir, caps[1].dir) > -1 + 1e-6 || Math.abs(caps[0].thB - caps[1].thB) > 1e-9) return null;
  // (the cap on the picture's right, the world's −x, has the axes xi = b / 2)
  const [right, left] = caps[0].dir[0] < caps[1].dir[0] ? caps : [caps[1], caps[0]], atRight = crosscapPoint(ball, right), atLeft = crosscapPoint(ball, left);
  const D = right.dir, N = right.front, X = cross(D, N), { axis, across, glide: A, period: b } = P, O = P.center, all = 2 * CAP_SHARE + Math.PI - 2 * right.thB;
  return {
    kind: 'bottle', turn: 0, flat: true, oneSided: true,
    make() {
      return (x, y, z, sd, out, fx, fy) => {
        const xi = (fx - O[0]) * across[0] + (fy - O[1]) * across[1], e = (Math.PI * ((fx - O[0]) * axis[0] + (fy - O[1]) * axis[1])) / A;
        let u = xi / b - (SLIP.c1 * Math.cos(e) + SLIP.s1 * Math.sin(e) + SLIP.c3 * Math.cos(3 * e) + SLIP.s3 * Math.sin(3 * e));
        u -= Math.round(u);
        const th = TURN.at - e - (u < 0 ? Math.PI : 0) + TURN.c2 * Math.cos(2 * e) + TURN.s2 * Math.sin(2 * e) + TURN.c4 * Math.cos(4 * e) + TURN.s4 * Math.sin(4 * e);
        // along the great circle: from the right cap's line, over the ball, to the left one's
        const m = (1 - 2 * Math.abs(u)) * all;
        if (m < CAP_SHARE) return atRight(near(m / CAP_SHARE), th, out);
        if (all - m < CAP_SHARE) return atLeft(near((all - m) / CAP_SHARE), -th, out);
        const al = right.thB + m - CAP_SHARE, ca = Math.cos(al), sa = Math.sin(al), cs = Math.cos(th), sn = Math.sin(th);
        for (let i = 0; i < 3; i++) out[i] = ball.c[i] + ball.R * (ca * D[i] + sa * (cs * N[i] + sn * X[i]));
        return out;
      };
    },
  };
}

// ---- a ball with necks, of the hyperbolic plane: a mirror's rim or a funnel beside cone points and cusps -----------------

/** How far a crown's points stand round its neck from where the sheet's corners would come (turnOnto). */
export const crownMark = (e, i) => ((i + 0.5) * TAU) / e.corners.length + Math.PI / 2 + (e.roll || 0);   // (round the neck as the mouth's own angle goes: gl3.js's radAt, from `front`)
const crownTurn = (a, e) => turnOnto(a.corners, e.corners.map((order, i) => ({ turn: crownMark(e, i), order })));
/**
 * The way along a crown for the points of the sheet near its mouth: a.put(d, ...) for a direction d from the ball's
 * middle. The neck, the gap and the cup are one surface of revolution in the picture, but the cup widens, so a ray from
 * the ball's middle meets it twice: a point goes by its way along the line from the cup's rim to the ball instead, its
 * share of the angle from the mouth's circle to a circle on the ball short of the next end.
 *
 * The cup is the page's own (rim.js, cupOf): a tooth of its rim for every corner, an open end for one at infinity. There
 * the sheet has a needle, which goes up the end by the length of both (a.up), from the needle's mouth across the end's.
 * a.turn: how far the crown's corners stand round the neck from the sheet's, where that is known (skin-ball.js) and not to be found by their orders.
 */
export function crownWay(a, scene, ball, ends, cell, N) {
  const e = a.to.e, R = ball.R, cup = cupOf({ ...ball, c: [0, 0, 0] }, e), { rim } = cup, prof = a.prof, turn = a.turn === undefined ? crownTurn(a, e) : a.turn;
  const D = e.dir, ey = cross(N, D), foot = (x) => (x.kind === 'spike' ? x.th0 : x.thB), wide = rim.wide[0];
  // how far round the crown's axis the ball is its own
  let far = 1.35;
  for (const x of ends) if (x !== e) { const room = Math.acos(clampNum(dot(x.dir, D), -1, 1)) - foot(x) - foot(e); if (!(room > 0.02)) return false; far = Math.min(far, foot(e) + (x.kind === 'crown' ? 0.5 : 0.85) * room); }
  // the neck's line, by its length from the rim: the angle from the axis at each step
  const M = 64, len = new Float64Array(M + 1), ang = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) {
    ang[i] = prof.rim + ((prof.foot - prof.rim) * i) / M;
    if (i > 0) { const r0 = prof.at(ang[i - 1]), r1 = prof.at(ang[i]); len[i] = len[i - 1] + Math.hypot(r1 * Math.cos(ang[i]) - r0 * Math.cos(ang[i - 1]), r1 * Math.sin(ang[i]) - r0 * Math.sin(ang[i - 1])); }
  }
  // (long: the cup's length from the gap to its rim, where no corner stands)
  const long = Math.hypot(cup.body, rim.r - cup.rho), toNeck = long + cup.h0 - e.rimH, toBall = toNeck + len[M], all = toBall + R * (far - prof.foot);
  /** The line at the length m down from the cup's rim, where no corner stands: [its height along the axis, its radius]. */
  const line = (m) => {
    if (m <= long) { const q = cup.at(1 - m / long, 0), h = dot(q, D); return [h, Math.sqrt(Math.max(0, dot(q, q) - h * h))]; }
    if (m <= toNeck) return [e.rimH + (toNeck - m), e.rimR];
    let g = prof.foot + (m - toBall) / R;
    if (m < toBall) { const l = m - toNeck; let lo = 0, hi = M; while (hi - lo > 1) { const mi = (lo + hi) >> 1; if (len[mi] <= l) lo = mi; else hi = mi; } g = ang[lo] + ((ang[hi] - ang[lo]) * (l - len[lo])) / Math.max(1e-12, len[hi] - len[lo]); }
    const q = prof.at(g);
    return [q * Math.cos(g), q * Math.sin(g)];
  };
  // the turn is made on the way down, most where the neck is thin, so that the sheet is wrung least: by the cube of 1 / its radius
  const TW = 96, wrung = new Float64Array(TW + 1);
  for (let i = 1; i <= TW; i++) wrung[i] = wrung[i - 1] + Math.pow(line((all * (i - 0.5)) / TW)[1], -3);
  const turnAt = (m) => { const x = clampNum(m / all, 0, 1) * TW, i = Math.min(TW - 1, Math.floor(x)); return turn * (1 - (wrung[i] + (wrung[i + 1] - wrung[i]) * (x - i)) / wrung[TW]); };
  /** The point at the angle chi round the neck (from the neck's own across, toward the eye) and the length m down from the cup's rim; up an open end for m < 0. (a.turned: how far it is turned round the neck, if a crown is turned so far that it has to go round: TURN_MOST) */
  a.round = Math.abs(turn) > TURN_MOST; a.turned = 0;
  const place = (chi, m, s) => {
    const by = turnAt(m), phi = s * chi + by, about = phi - Math.PI / 2 - (e.roll || 0);
    if (a.round) a.turned = by;
    if (m < 0) { const i = Math.min(rim.k - 1, Math.floor((wrapTau(about) * rim.k) / TAU)), z = -m / Math.hypot(1, cup.lean); return cup.past(i, z, wrapPi(about - rim.mid(i)) * (rim.r + cup.lean * z)); }
    if (m <= long) return cup.at(1 - m / long, about);
    const [h, r] = line(m), c = r * Math.cos(phi), n = r * Math.sin(phi);
    return [0, 1, 2].map((i) => D[i] * h + ey[i] * c + N[i] * n);
  };
  /** What the place q beside the crown is on it: straight out from its axis on the gap, the cup's wall and an open end (and beside them as far out as they are), from the ball's middle on the neck; null for one nearer to the ball or to another end. */
  a.onto = (q) => {
    const h = dot(q, D), w = addScaled(q, D, -h), r = Math.max(1e-12, Math.hypot(...w)), g = Math.atan2(r, h);
    if (!(g < far)) return null;
    if (!(h > e.rimH)) return g < prof.foot ? scale(q, prof.at(g) / Math.hypot(h, r)) : null;
    const up = (h - cup.h0) / cup.topAt(Math.atan2(dot(w, cup.out(TAU / 4)), dot(w, cup.e1)));
    return addScaled(scale(D, h), w, (up <= 0 ? e.rimR : up < 1 ? cup.rho * (1 + 0.42 * up ** 1.5) : rim.r + cup.lean * Math.max(0, h - cup.h0 - cup.body - rim.high)) / r);
  };
  const slope = R * (far - prof.rim);                                         // (the ball's own way, where the one meets the other)
  a.put = (d, s, out) => {
    const g = Math.acos(clampNum(dot(d, D), -1, 1)), x = Math.max(0, g - prof.rim) / (far - prof.rim);
    if (!(g < far)) return false;
    let chi = Math.atan2(s * dot(d, N), dot(d, ey));
    if (chi < -Math.PI / 2) chi += TAU;                                       // (a point of the outline, by rounding on the other side of it)
    const q = place(chi, slope * x + (all - slope) * x * (2 - x), s);
    for (let i = 0; i < 3; i++) out[i] = q[i];
    return true;
  };
  // the mouth's way round the neck, whose angle falls from a corner's first side to its second as the rim goes round
  // counter-clockwise: along its side q, evenly by the length of the cup's rim (which stands steep beside an open end)
  a.wall = Array.from({ length: a.sides }, (_, q) => {
    const j = a.side + q, t0 = a.at[q] + (cell.ideal(j) ? wide / Math.PI : 0), t1 = a.at[q + 1] - (cell.ideal(j + 1) ? wide / Math.PI : 0), tau = (x) => t0 + (t1 - t0) * x, pace = evenWay((x) => place(Math.PI * (1 - tau(x)), 0, 1));
    return (f) => tau(pace(f));
  });
  // and up its open ends
  const needles = cell.needlesOn(a), deep = howDeep(scene, needles);
  a.needles = needles.map((nd, i) => ({ ...nd, long: deep[i], x0: nd.q === 0 ? 0 : 1, x1: nd.q === a.sides ? 0 : -1 }));
  /** Where the needle's point at the share w of the way across stands in the mouth, as a share of half its width. */
  const across = (nd, w) => nd.x0 * (1 - w) + nd.x1 * w;
  a.across = (nd, w) => a.at[nd.q] - (across(nd, w) * wide) / Math.PI;
  a.up = (nd, t, w, s, out) => {
    const far1 = downIn(t, nd.long), m = -HORN_LEN * far1, r = rim.r - (cup.lean * m) / Math.hypot(1, cup.lean);
    const q = place(Math.PI * (1 - a.at[nd.q]) + (across(nd, w) * rim.half[0] * endHalf(far1)) / r, m, s);
    for (let i = 0; i < 3; i++) out[i] = q[i];
  };
  return a.needles.every((nd) => nd.long > 0 && nd.long < 1);
}

/**
 * A sphere with cone points, cusps, mirrors and funnels: 23∗, ∗∗∗, fff, 23f, 222f, 2f∗, ff∞, 22∗∞.
 * His note of Fri 11 Dec 2026, 18:27, on 22×: "the initial transition is kind of clunky; I need to make sure the
 * transitions are nice at the very beginning." These went from the page's figure to the sheet by a fade of two shapes.
 *
 * On the page: one ball whose ends lie in the picture's plane, a spike for a cone point, a horn for a cusp, a neck
 * for a mirror (it ends in the rim; with corners on it, in a crown: rim.js, cupOf) or for a funnel (past the rim it
 * flares into a bell: figure-sizes.js, BELL). In The
 * Folding: the kaleidoscope's cell T twice over, a leaf toward the eye and a leaf behind, joined along T's glued
 * sides and open along each mirror or waist, a mouth; beyond a waist the sheet runs on in a collar
 * (hyperbolic/mesh.js, COLLAR).
 *
 * The leaf toward the eye starts on the half of the ball toward the eye, less the necks' mouths. T's rim goes once
 * round that half's: a glued side along the great circle in the picture's plane, from one end's place to the next (a
 * cone point at its spike's tip; a mouth's end where its neck's rim crosses that circle), a mouth along the half of
 * its neck's rim on the leaf's side, evenly, since a waist is a circle of the surface. A point of T keeps its
 * direction from T's middle, which says where on that rim its ray ends, and its share of the ray is its share of the
 * way from the half's pole to that place. A point of a collar keeps its place along the waist and its share of the
 * collar's width: the page's bell is such a collar's own shape (a surface of revolution of curvature -1), so the
 * bell only shortens. Near a cusp the needle goes by its width, as a pillow's does (unfold-figure.js, placeOnFigure). A
 * mirror with corners goes along its crown's rim, a corner of it to a point of the cup and one at infinity up an open
 * end, and the sheet near it along the neck and over the gap (crownWay).
 *
 *   frame   { U, V, N }: the picture's plane, unfold-figure-place.js's own
 */
function necksPlan(scene, pose, feats, frame) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null;
  if (!frame || !ball || ball.shape || (pose.tubes || []).length) return null;
  const { U, V, N } = frame, ends = ball.ends || [];
  if (ends.length < 2 || ends.some((e) => !e.dir || Math.abs(dot(e.dir, N)) > 1e-6)) return null;
  const H = scene.hyp, cell = cellOf(H);
  if (!cell) return null;
  // T's ends, in their order round it: a cone point or a cusp at a corner, and a mouth
  const { k, ang, sides } = cell, tEnds = [];
  for (let j = 0; j < k; j++) {
    const f = cell.feature(j), a = cell.mouths.find((x) => x.side === j);
    if (f && f.kind === 'cone') tEnds.push({ type: f.ideal ? 'cusp' : 'spike', order: f.order, at: j, ang: ang[j], cls: cell.bv[j] });
    if (a) tEnds.push({ ...a, type: a.corners.length ? 'crown' : 'neck', ang: a.corners.length ? cell.middleOf(j, a.sides) : Math.atan2(sides[j].m[1], sides[j].m[0]) });
  }
  if (!cell.mouths.length) return null;                                       // (cone points alone: a pillow, which has its own motion)
  // the ball's ends, counter-clockwise for the eye
  const orderOf = (f) => (feats && feats[f] && Number.isFinite(feats[f].order) ? feats[f].order : 0);
  const bEnds = [];
  for (const e of ends) {
    const az = Math.atan2(dot(e.dir, V), dot(e.dir, U));
    if (e.kind === 'spike') bEnds.push({ type: e.cusp ? 'cusp' : 'spike', order: e.cusp ? Infinity : orderOf(e.f), az, e });
    else if (e.kind === 'mirror' && Number.isFinite(e.thB) && Number.isFinite(e.rimH) && Number.isFinite(e.rimR)) bEnds.push({ type: 'neck', flare: !!(e.flare && e.bell && e.bell.rings), az, e });
    else if (e.kind === 'crown' && e.front && e.corners && e.corners.length && Number.isFinite(e.thB) && Number.isFinite(e.rimH) && Number.isFinite(e.rimR)) bEnds.push({ type: 'crown', corners: e.corners, az, e });
    else return null;
  }
  bEnds.sort((a, b) => a.az - b.az);
  const n = tEnds.length;
  if (n !== bEnds.length) return null;
  // like onto like, in the same order round: of the ways that fit, the one whose turn leaves the ends nearest
  const same = (a, b) => a.type === b.type && (a.type === 'neck' ? a.flare === b.flare : a.type === 'crown' ? crownTurn(a, b.e) !== null : a.type === 'cusp' || a.order === b.order);
  let best = null;
  for (let r = 0; r < n; r++) {
    let S = 0, C = 0, ok = true;
    for (let j = 0; j < n && ok; j++) {
      const a = tEnds[j], b = bEnds[(j + r) % n];
      if (!same(a, b)) ok = false;
      else { S += Math.sin(b.az - a.ang); C += Math.cos(b.az - a.ang); }
    }
    if (!ok) continue;
    const turn = Math.atan2(S, C), err = n - Math.hypot(S, C);
    if (!best || err < best.err - 1e-9 || (Math.abs(err - best.err) <= 1e-9 && Math.abs(turn) < Math.abs(best.turn) - 1e-9)) best = { r, turn, err };
  }
  if (!best) return null;
  const match = new Map(), atCorner = new Map(), atSide = new Map();
  tEnds.forEach((a, j) => {
    a.to = bEnds[(j + best.r) % n];
    if (a.type === 'neck' || a.type === 'crown') { a.prof = neckProfile(ball.R, a.to.e); for (let q = 0; q < a.sides; q++) atSide.set((a.side + q) % k, a); }
    else { atCorner.set(a.at, a); if (Number.isInteger(a.to.e.f)) match.set(a.cls, a.to.e.f); }
  });
  // where each corner of T stands on the great circle of the picture's plane: an end's own place, or where a neck's
  // rim crosses that circle, on the corner's side of the neck
  const azV = new Array(k);
  for (let j = 0; j < k; j++) {
    const a = atCorner.get(j), after = atSide.get(j), before = atSide.get((j + k - 1) % k);
    if (a) azV[j] = a.to.az;
    else if (after && !before) azV[j] = after.to.az - after.prof.rim;
    else if (before && !after) azV[j] = before.to.az + before.prof.rim;
    else if (!after || after !== before) return null;                         // (a corner inside a mouth: its place is the mouth's own)
  }
  const crowns = tEnds.filter((a) => a.type === 'crown'), reach = ballReach(crowns.length ? { R: ball.R, ends: ends.filter((e) => e.kind !== 'crown') } : ball, HORN_LOG);
  if (!reach) return null;
  for (const a of crowns) if (!crownWay(a, scene, ball, ends, cell, N)) return null;
  let round = 0;
  for (let j = 0; j < k; j++) {
    const sd = sides[j], mouth = atSide.get(j) || null;
    sd.mouth = mouth; sd.az0 = azV[j]; sd.daz = 0;
    if (mouth) {
      const e = mouth.to.e;
      sd.wall = mouth.wall ? mouth.wall[(j - mouth.side + k) % k] : (f) => f;
      if (!(sd.len > 1e-9)) return null;
      sd.e = e; sd.ax = e.dir;
      sd.ey = cross(N, e.dir);                                                // (across the neck, in the plane, counter-clockwise of its axis)
      sd.cg = Math.cos(mouth.prof.rim); sd.sg = Math.sin(mouth.prof.rim);
      sd.open = mouth.flare;
      if (mouth.flare) { const rings = e.bell.rings; sd.rings = rings; if (rings.length < 2) return null; }
      if (mouth.side === j) round += 2 * mouth.prof.rim;
    } else {
      sd.daz = wrapTau(azV[(j + 1) % k] - azV[j]);
      round += sd.daz;
      if (crowns.length) {
        // (from needle's mouth to needle's mouth where a corner is at infinity: a horn has its own width there)
        const wide = (q) => { const a = atCorner.get(q); return a && a.type === 'cusp' ? a.to.e.th0 : 0; };
        sd.az0 += wide(j); sd.daz -= wide(j) + wide((j + 1) % k);
        if (!(sd.daz > 0)) return null;
        sd.pace = evenWay((x) => {
          const az = sd.az0 + sd.daz * x, ca = Math.cos(az), sa = Math.sin(az), d = [0, 1, 2].map((i) => ca * U[i] + sa * V[i]), o = [0, 0, 0];
          return crowns.some((a) => a.put(d, 1, o)) ? o : d.map((c) => c * reach(d));
        });
      }
    }
  }
  if (Math.abs(round - TAU) > 1e-6) return null;                              // (the ends do not stand in T's order round the ball)
  const cusps = (H.cusps || []).map((cu) => ({ cu, a: tEnds.find((x) => x.type === 'cusp' && x.cls === cu.cls) })).filter((x) => x.a && x.cu.mouth > 0);
  return {
    kind: 'necks', turn: best.turn, match,
    make(sim) {
      const c0 = ball.c, P = [0, 0, 0], d = [0, 0, 0], db = [0, 0, 0];
      const horns = cusps.map(({ cu, a }) => hornOf(cu, a.to.e, sim.toWorld)).filter(Boolean).map((H) => ({ ...H, C: N }));
      /** Where the mouth of the side sd is at the share tau of its way round, on the leaf s: the direction from the ball's middle. */
      const mouthDir = (sd, tau, s) => { const cs = -Math.cos(Math.PI * tau), sn = Math.sin(Math.PI * tau) * s; for (let i = 0; i < 3; i++) db[i] = sd.cg * sd.ax[i] + sd.sg * (cs * sd.ey[i] + sn * N[i]); };
      /** Where the rim of T goes at the share f of the side sd. */
      const rimDir = (sd, f, s) => {
        if (sd.mouth) mouthDir(sd, sd.wall(f), s);
        else {
          const az = sd.az0 + sd.daz * (sd.pace ? sd.pace(f) : f), ca = Math.cos(az), sa = Math.sin(az);
          for (let i = 0; i < 3; i++) db[i] = ca * U[i] + sa * V[i];
        }
      };
      const shareOn = (sd, dth) => (sd.mouth ? shareAt(sd, dth) : sd.pace ? shareStraight(sd, dth) : dth / sd.da);
      // With a crown the inside of T is laid out evenly from its rim, on the half of the ball as it is seen from the
      // pole behind it: the rays from T's middle bend at each of its corners, and a crown's neck, wrung and drawn out,
      // showed every bend as a fold of the sheet. (A ball without one keeps its points where they have always started.)
      const seen = (q) => { const c = 1 / (1 + dot(db, N)); q[0] = c * dot(db, U); q[1] = c * dot(db, V); };
      const even = crowns.length ? evenWithin(ringOf(sides, (sd, dth, q) => { rimDir(sd, shareOn(sd, dth), 1); seen(q); }, crowns.flatMap((a) => a.needles), (nd, w, q) => {
        const a = crowns.find((x) => x.needles.includes(nd));
        mouthDir(sides[a.side], a.across(nd, w), 1); seen(q);
      })) : null, flat = [0, 0], at = { P, Q: [0, 0, 0], f: 0 };
      const waists = sides.filter((sd) => sd.open);
      const turns = crowns.some((a) => a.round) ? { axles: crowns.map((a) => ({ o: c0, d: a.to.e.dir })), at: { i: 0, by: 0 } } : null;
      /** A point of the crown a, told from the ball's middle: into the world, and by how far it is turned. */
      const onCrown = (a, out) => { for (let i = 0; i < 3; i++) out[i] += c0[i]; if (turns) { turns.at.i = crowns.indexOf(a); turns.at.by = a.turned; } return out; };
      return Object.assign((x, y, z, side, out) => {
        const s = side < 0 ? -1 : 1;
        if (turns) turns.at.by = 0;
        paperOf(x, y, z, at);
        // beyond a waist: the collar, on the bell
        const col = inCollar(waists, P);
        if (col) {
          const { sd, tau } = col, { e, ax, ey } = sd, bell = onBell(sd.rings, col.far);
          const cs = -Math.cos(Math.PI * tau), sn = Math.sin(Math.PI * tau) * s, h = e.rimH + e.rimR * bell.A, w = e.rimR * bell.B;
          for (let i = 0; i < 3; i++) out[i] = c0[i] + ax[i] * h + w * (cs * ey[i] + sn * N[i]);
          return out;
        }
        // up a crown's open end
        for (const a of crowns) for (const nd of a.needles) { const { t, w } = inNeedle(nd, at); if (t < 1) { a.up(nd, t, w, s, out); return onCrown(a, out); } }
        // in T: the side its ray ends on, and where. (A ray through a corner belongs to either of the corner's sides:
        // the side whose span of directions it is in, or is nearest to, and there at the corner.)
        const { sd, dth, u } = rayOf(sides, P);
        rimDir(sd, shareOn(sd, dth), s);
        // from the half's pole toward that place, by the point's share of its ray
        const cw = clampNum(s * dot(db, N), -1, 1), om = u * Math.acos(cw), co = Math.cos(om), so = Math.sin(om);
        let ql = 0;
        for (let i = 0; i < 3; i++) { d[i] = db[i] - cw * s * N[i]; ql += d[i] * d[i]; }
        ql = Math.sqrt(ql) || 1;
        for (let i = 0; i < 3; i++) d[i] = co * s * N[i] + (so * d[i]) / ql;
        if (even && u < ON_RIM) {
          even(P, flat);
          const q = 2 / (1 + flat[0] * flat[0] + flat[1] * flat[1]);
          for (let i = 0; i < 3; i++) d[i] = q * (flat[0] * U[i] + flat[1] * V[i]) + s * (q - 1) * N[i];
        }
        // near a cusp: by where the point is in the needle
        for (const Hn of horns) bendOnHorn(d, Hn, inNeedle(Hn, at), s);
        // by a crown: along its neck, over the gap and up its cup
        for (const a of crowns) if (a.put(d, s, out)) return onCrown(a, out);
        const r = reach(d);
        for (let i = 0; i < 3; i++) out[i] = c0[i] + r * d[i];
        return out;
      }, { past: pastEnd(crowns.flatMap((a) => a.needles)), round: turns });
    },
  };
}

// ---- 22, 33 and 2∗, of the sphere: two cone points, or one and a mirror ------------------------------------------------------

/**
 * The spindle, 22 and 33. The closed sheet is a lune twice over, a leaf toward the eye and a leaf behind, joined along
 * both its sides from one cone point to the other; the page's figure is a ball with a spike at either end of one
 * axis. So both are globes about one axis. A point keeps how far it has come from one cone point to the other, and its
 * share of the lune's width is its share of half the way round the ball, on its leaf's side.
 */
function spindlePlan(scene, pose, frame) {
  const H = scene.hyp, G = H.globe, K = H.W && H.W.K, ball = pose.pieces.length === 1 ? pose.pieces[0] : null;
  if (!frame || !G || !K || K.k !== 2 || G.verts.length !== 2 || !ball || ball.shape || (pose.tubes || []).length) return null;
  const { U, V, N } = frame, ends = ball.ends || [], reach = ballReach(ball), n = K.orders[0];
  if (ends.length !== 2 || !reach || ends.some((e) => e.kind !== 'spike' || e.cusp || Math.abs(dot(e.dir, N)) > 1e-6) || dot(ends[0].dir, ends[1].dir) > -1 + 1e-9) return null;
  // (the lune's cone points are in the paper's plane, one at either end of its middle meridian: the first goes to the
  //  spike that asks the lesser turn)
  const a = G.verts[0], at = Math.atan2(a[1], a[0]), turns = ends.map((e) => wrapPi(Math.atan2(dot(e.dir, V), dot(e.dir, U)) - at)), i = Math.abs(turns[0]) <= Math.abs(turns[1]) ? 0 : 1;
  const A = ends[i].dir, X = cross(N, A), xf = [-a[1], a[0]];                 // (X, and xf on the paper: across the axis, a quarter turn on from it)
  const match = new Map(scene.cones.map((c) => [c.cls, ends[c.p[0] * a[0] + c.p[1] * a[1] > 0 ? i : 1 - i].f]));
  return {
    kind: 'spindle', turn: turns[i], match,
    make() {
      const d = [0, 0, 0];
      return (x, y, z, side, out) => {
        const w = [x - G.centre[0], y - G.centre[1], z - G.centre[2]], l = Math.hypot(w[0], w[1], w[2]) || 1;
        const al = Math.acos(clampNum((w[0] * a[0] + w[1] * a[1]) / l, -1, 1)), lon = clampNum(n * Math.atan2(w[0] * xf[0] + w[1] * xf[1], w[2]), -Math.PI / 2, Math.PI / 2);
        const ca = Math.cos(al), sa = Math.sin(al), cl = Math.cos(lon) * (side < 0 ? -1 : 1), sl = Math.sin(lon);
        for (let k = 0; k < 3; k++) d[k] = ca * A[k] + sa * (cl * N[k] + sl * X[k]);
        const r = reach(d);
        for (let k = 0; k < 3; k++) out[k] = ball.c[k] + r * d[k];
        return out;
      };
    },
  };
}

/**
 * How high a plate stands at (u, v), its share r of the way from the plate's middle to its rim (gl3-mesh.js,
 * emitPlate, for a plate with no mouth): its dome, and the cone points on it.
 */
export function plateLift(plate) {
  const dome = Number.isFinite(plate.dome) ? plate.dome : 0, ics = plate.interiorCones || [];
  let maxR2 = 0.25;
  for (const q of plate.contour) maxR2 = Math.max(maxR2, q.u * q.u + q.v * q.v);
  return (u, v, r) => {
    let h = dome * Math.max(0, 1 - 0.55 * ((u * u + v * v) / maxR2)) * (1 - Math.pow(r, 3.2));
    for (const ic of ics) { const dc = Math.hypot(u - ic.u, v - ic.v); if (dc < ic.r0) h += ic.h * Math.pow(1 - dc / ic.r0, 1.5); }
    return h;
  };
}

/**
 * A cone point in a mirror that has no corner, 2∗ and 3∗. The closed sheet is a sector of half the globe twice over,
 * joined along the two sides that meet at the cone point and open along the mirror, a quarter turn away from it; the
 * page's figure is a round plate with the cone point in its middle. As with one corner on the mirror (4∗2, 3∗3:
 * unfold-figure-ways.js), each leaf starts on half of the plate, the plate closes like a book, and a point keeps its share of the
 * way from the cone point to the mirror. No corner says where the two leaves are to join: they join where the sheet
 * has the least way to go.
 */
function bareConePlan(scene, pose, frame) {
  const H = scene.hyp, K = H.W && H.W.K, glued = H.W && H.W.glued, p = pose.pieces.length === 1 ? pose.pieces[0] : null, pl = p && p.plate, ics = (pl && pl.interiorCones) || [];
  if (!frame || !H.globe || !K || K.k !== 3 || !glued[0] || glued[1] || !glued[2] || K.orders[1] !== 2 || K.orders[2] !== 2) return null;
  if (!pl || pl.round || pl.hemisphere || ics.length !== 1 || (pl.cornerPts || []).length || (pl.halfFunnels || []).length || !pl.contour || pl.contour.length < 3) return null;
  const ic = ics[0], rim = roundRim(pl.contour, ic), G = H.globe, lift = plateLift(pl);
  if (!rim) return null;
  // the sector as seen from the cone point: e1 along the first side that meets there, e2 across it toward the other
  const a = K.verts[0], k1 = dot(K.verts[1], a), e1 = norm(K.verts[1].map((x, i) => x - k1 * a[i])), k2 = dot(K.verts[2], a), k3 = dot(K.verts[2], e1), e2 = norm(K.verts[2].map((x, i) => x - k2 * a[i] - k3 * e1[i]));
  const span = Math.PI / K.orders[0], way = dot(a, cross(e1, e2)) > 0 ? 1 : -1;
  const match = new Map(scene.cones.map((c) => [c.cls, ic.f]));
  return {
    kind: 'cone-plate', match,
    make(sim) {
      let J = 0;
      const start = (x, y, z, side, out) => {
        const w = [x - G.centre[0], y - G.centre[1], z - G.centre[2]], l = Math.hypot(w[0], w[1], w[2]) || 1;
        const r = clampNum(Math.acos(clampNum(dot(w, a) / l, -1, 1)) / (Math.PI / 2), 0, 1), s = clampNum(Math.atan2(dot(w, e2), dot(w, e1)) / span, 0, 1);
        const th = J + (side < 0 ? -way : way) * Math.PI * s, u = ic.u + r * rim * Math.cos(th), v = ic.v + r * rim * Math.sin(th);
        return overPlane(p.c, frame, u, v, lift(u, v, r), out);
      };
      // where the leaves join: the turn of the plate's start that brings it nearest to the closed sheet
      const S = leastTurn(scene, sim, p.c, frame, start);
      J = S;
      return start;
    },
  };
}
/** How far a rim of the figure that is a circle about a point c is from it, or 0 where it is no circle. */
function roundRim(contour, c) {
  let lo = Infinity, hi = 0;
  for (const q of contour) { const d = Math.hypot(q.u - c.u, q.v - c.v); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  return hi - lo < 0.01 * hi ? hi : 0;
}
/** The turn of a start about c in the picture's plane that leaves its points the least way to go to the closed sheet, all of them together. (Of the closed sheet, for a start that stays: the same, the other way.) */
export function leastTurn(scene, sim, c, { U, V }, start) {
  const side = scene.sides, A = [0, 0, 0], B = [0, 0, 0];
  let sn = 0, cs = 0;
  for (let v = 0; v < scene.n; v++) {
    const x = scene.pos[3 * v], y = scene.pos[3 * v + 1], z = scene.pos[3 * v + 2], cell = scene.M.cell[v];
    sim.toWorld([x, y, z], A); start(x, y, z, side && side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1, B);
    for (let i = 0; i < 3; i++) { A[i] -= c[i]; B[i] -= c[i]; }
    const a0 = dot(A, U), a1 = dot(A, V), b0 = dot(B, U), b1 = dot(B, V);
    sn += b0 * a1 - b1 * a0; cs += b0 * a0 + b1 * a1;
  }
  return Math.hypot(sn, cs) > 1e-9 ? Math.atan2(sn, cs) : 0;
}

/**
 * The plan of the first leg's motion for a flat surface that rolls shut, keeps a mouth or has a cross-cap, for the
 * sphere's with two cone points or with one in a bare mirror, and of the hyperbolic plane for a ball with necks and for
 * the tubes and plates of unfold-lead-hyp.js.
 *   scene  unfold.js's scene, mapped closed (t = 1);   pose, feats   the page's figure
 *   frame  the picture's plane (necksPlan); without it a hyperbolic scene has no plan
 */
export function leadPlan(scene, pose, feats, frame = null) {
  if (!scene || !scene.group || !pose || !pose.pieces) return null;
  const fold = scene.group.fold;
  if (scene.hyp) {
    try {
      if (frame && fold === 'disc') return scene.hyp.round ? null : skirtsPlan(scene, pose, frame);
      if (fold === 'crosscap') return crosscapPlan(scene, pose);
      if (fold !== 'hinge' || !frame) return null;
      return scene.hyp.round ? spindlePlan(scene, pose, frame) || bareConePlan(scene, pose, frame) : necksPlan(scene, pose, feats, frame) || sleevePlan(scene, pose, frame) || conedPlan(scene, pose, frame);
    } catch { return null; }
  }
  try {
    if (fold === 'cylinder') return tubePlan(scene, pose);
    if (fold === 'mobius') return bandPlan(scene, pose);
    if (fold === 'torus') return handlePlan(scene, pose);
    if (fold === 'crosscap') return crosscapPlan(scene, pose);
    if (fold === 'klein') return bottlePlan(scene, pose);
    if (fold === 'hinge') return pouchPlan(scene, pose, feats);
  } catch { /* a figure this was not written for: no motion */ }
  return null;
}
