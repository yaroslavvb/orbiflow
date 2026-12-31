// page-camera.js — how the pattern is moved, turned and zoomed, by a hand and by Play.
//
// A move changes the surface's own view (model.js, pan and shift) and tells what goes by it: the picture that is up
// (disc.carry), the exposure of the frame (the loop's camAcc), the pane, Play's line, the chosen marks. Each of the
// geometries has its own way to be moved; on the hyperbolic plane every move goes through moveStep.
//
//   movePattern(from, to, …)     the point under the hand goes where the hand went, in the chart's own coordinates
//   movePlane(dx, dy)            a flat pattern goes on its plane, in whatever chart that is seen
//   turnPattern(p, angle, …)     about the point p; a hand turns Riemann's sphere about a place of it, as it is seen
//   carryBy(M)                   the whole picture goes by the motion M;  placeAt(zoom, off)  it stands so near, its middle there
//   moveStep(step, …)            one step of the hyperbolic plane (hyp.js, straightStep and its kin). One that would go
//                                too deep into a cusp or a funnel is taken back, and halved up to three times
//   movePlace(dx, dy)            the whole picture goes along in its pane, and the surface lies still in it
//   zoomPattern(factor, x, y)    about a point of the screen, or about the middle
//   zoomEnd(x, y)                how far in one may go there
//   setZoom(z)                   to a number, about the middle
//   applyDeepShift(S)            the picture's frame is another, and nothing moves on the screen (hyp-deep-zoom.js)

import { request } from './loop.js';
import { pan, shift, fence, forgetCam, refreshView, cuspDepth, CUSP_DEPTH_MAX, CUSP_DEPTH_MAX_UHP, funnelDepth, FUNNEL_DEPTH_MAX, placed, rootAt, ROOT_NEAR } from './model.js';
import { uhpBorelMotion, uhpAnchorZoom, bandMotion, toBand } from './chart.js';
import { slideLevel } from './band-line.js';
import { DEEP_ENTER_LOG_Z, DEEP_EXIT_LOG_Z, safeLinearZoom, enterDeepFromChart, exitDeepToChart, stepDeepAside, stepDeepZoom, deepUnproject } from './hyp-deep-zoom.js';
import { euclidZoomEnd, isFrieze, isRosette, stepRiemannView, spinRiemannView } from './euclid-chart.js';
import { isStripLevel } from './euclidean.js';
import { zoomToward, ZOOM_MAX } from './chart-common.js';
import { apply, mul, inv, fromDisc, tidy, straightStep, partStep, leashed, turnAbout, rot, tx, ORIGIN } from './hyp.js';
import { funnelAt, funnelled } from './tree.js';
import { transpose3, wrapPi } from './gl-math.js';
import { atMost } from './release.js';
import { so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { psuMul } from './vendor/psu.js';
import { rosetteLocked, rosetteMiddle, rosetteTurn, rosetteShare } from './euclid-rosette.js';
import { stepSphere, panPeirce } from './sphere.js';
import { AIM, aimedStep, funnelDragStep } from './page-views.js';
import { isFlow } from './print-kinds.js';
import { straightRim, liesLevel, isSheetChart, asBall } from './chart-kinds.js';
import { isStripChart, stripOfPx } from './strip-chart.js';
import { isRingChart } from './ring-chart.js';
import { isRadialChart, radialIndex, radialLeash, radialParam } from './radial-chart.js';
import { IN_SIGHT } from './place-hand.js';
import { tcStandAgain, tcStanding } from './tc-kernel.js';
import { PLANES, partWay } from './three-planes.js';

const ROSETTE_GRIP_PX = 28;
/** A place that is no farther than so from the finger is held, px. */
const HELD_PX = 0.05;
/** The most a zoom deep in the picture goes in one step, in logarithm: each step's motion stays of the order of 1. */
const DEEP_STEP = 1;

/** The farthest that a change of the camera's frame takes the picture's middle in one go. */
const GO_MOST = 3;
/**
 * A motion that takes the picture's middle far off, as the same one in several goes: a turn about the middle, and the slide part by part. From the disc's own middle to a place by its rim it is
 * seven units and more, and so far the camera's frame went at every zoom through 16 times until Sun 27 Dec 2026. From there the tile under the picture was not found where a surface has two half turns side by side: 2223, zoomed to 28 times by the keys and on by a wheel, had an empty pane, and each notch took up to four
 * seconds of looking. And a view that an address had told, in some seven digits, was none any more after one such motion: 3333, zoomed to 40 times, loaded again and zoomed on. Until Sat 26 Dec 2026.
 */
function inGoes(S) {
  const far = Math.acosh(Math.max(1, S[8]));
  if (!(far > 2 * GO_MOST)) return [S];
  // (which way it goes and how it turns are told by its largest numbers alone, which have all their digits)
  const n = Math.ceil(far / GO_MOST), way = Math.atan2(S[5], S[2]), part = mul(mul(rot(way), tx(far / n)), rot(-way));
  return [rot(way - Math.atan2(S[7], S[6])), ...Array.from({ length: n }, () => part)];
}

/** A point of the plane in the half-plane whose point at infinity is straight up: [u, v]. */
function halfPlaneOf(p) {
  const den = p[1] > 0 ? (1 + p[0] * p[0]) / Math.max(1e-12, p[2] + p[1]) : Math.max(1e-12, p[2] - p[1]);
  return [p[0] / den, 1 / den];
}

/** A motion that is kept, where there is one. */
const copyOf = (M) => (M ? M.slice() : null);

/** Half of a step of moveStep's; null for one that cannot be parted. */
function halfOf(step) {
  if (step.part) { const frac = (step.frac || 1) * 0.5; return { S: step.part(frac), part: step.part, frac, depthAt: step.depthAt }; }
  return step.F ? partStep(step, step.d / 2) : null;
}

/** So far the hyperbolic plane goes in one step at the most. The tile that its middle comes to is looked for from the last one, and after a step of six and a half it was not found on 22222: the picture stayed where it was. */
const STRIDE = 2;
/** The motion M in steps no longer than that: all of its turn with the first, and straight on. */
export function stridesOf(M) {
  const far = Math.asinh(Math.hypot(M[2], M[5])), n = Math.ceil(far / STRIDE);
  if (n < 2) return [M];
  const way = Math.atan2(M[5], M[2]), S = mul(mul(rot(way), tx(far / n)), rot(-way));
  return [mul(S, rot(Math.atan2(M[3] - M[1], M[0] + M[4]))), ...new Array(n - 1).fill(S)];
}

export function createPageCamera({ page, ask, parts }) {
  const { fluid, disc, pane: { pane } } = parts;
  const { patZoomMin } = ask;
  // (a hand on the open tile of Unfold and its copies is on a disc, on the globe or on the plane, whichever chart he has the Pattern in: page-open-hand.js)
  const onSheet = () => disc.isElsewhere(), chartKind = () => (onSheet() ? 'disc' : page.view.chartKind);
  const activeSphereChart = () => (onSheet() ? 'globe' : ask.activeSphereChart()), activeEuclidChart = () => (onSheet() ? 'plane' : ask.activeEuclidChart());
  const lockedRosette = () => (onSheet() ? isRosette(page.view.m) && rosetteLocked(page.view.m.st.rosette) : ask.lockedRosette());
  // (and the deep camera is the Pattern's alone, and so is what Riemann's sphere has beyond the plane's nearest: torus-print.js, endOf. Of a ball the two ends are the open one's own, as those of the globe)
  const patZoomMax = () => (onSheet() ? Math.min(ask.patZoomMax(activeSphereChart()), page.view.m.kind === 'E' ? ZOOM_MAX : Math.exp(DEEP_ENTER_LOG_Z)) : ask.patZoomMax()), clampPatZoom = (z) => Math.min(patZoomMax(), ask.clampPatZoom(z, activeSphereChart()));
  const { railUhp, aimedDisc, railAlong, aims, aim, aimKept, aimNow } = parts.aim;

  // (the hyperbolic picture's own motion since the Clocks last looked: clocks-view.js tells by it which copy of one
  // frame is which copy of a later one, whatever tile the picture has been stood on in between. `serial` counts the
  // times the picture was stood anew, with no motion to say where it went.)
  const clocksCam = { M: [1, 0, 0, 0, 1, 0, 0, 0, 1], serial: 0 };
  const clocksCamAnew = () => { clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; clocksCam.serial++; };
  /** The way the picture goes is counted from where it stands now. */
  function standAnew() { page.view.home = ORIGIN.slice(); page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; page.view.trip = 0; clocksCamAnew(); }

  // ---- what every move tells

  /** The picture has made the motion M. An open tile of Unfold and its copies go with it (page-open-hand.js), and the mark that a tapped turn is about (play-carry.js). */
  const tell = (M) => { parts.openHand.moved(M); parts.play?.carryTurn?.(M); };

  /** Under a hand on the open tile the picture that this wears is another only once the copies fill it: until then it is not drawn for a step, but the stage is (torus-print.js, steady). */
  const stageAlone = () => { if (!parts.loop.torusPrint.steady) return false; page.pane.scStale = true; request(); return true; };
  /** The pattern moved: it is drawn again (its marks' canvas is left alone under a fluid that has the picture to itself). */
  function markPatternDirty() {
    if (stageAlone()) return;
    if (parts.loop.isFluidBare()) { fluid.setNeedsRender(true); page.pane.scStale = true; }
    else { fluid.markDirty(); page.pane.dirty2 = true; }
    request();
  }
  /** One move more, `trip` far. */
  function noteMove(trip = 0) {
    page.view.moves++; page.view.trip += trip; page.view.movedAt = performance.now();
    markPatternDirty();
  }
  /** The exposure of the frame, and of the meter's window: a motion of a flat pattern, [cos, sin, dx, dy]. */
  const exposeFlat = (c, s, dx, dy) => { parts.loop.camAcc.addE([c, s, dx, dy], page.hand.inTick); tell([c, -s, dx, s, c, dy, 0, 0, 1]); };
  /** A move that comes between two frames is of the next one: its pose before the move is kept. */
  const holdPose = () => { if (!page.hand.inTick) parts.loop.beforePan(); };

  // ---- the sphere

  /** (What Unfold has laid open may be a ball that draws back as it turns: then a place that is held goes to where it is under the hand after that. page-open-hand.js, lands) */
  function slideSphere(from, to, held = true, sample = null) {
    const st = page.view.m.st, dx = to[0] - from[0], dy = to[1] - from[1];
    if (isSheetChart(activeSphereChart())) { panPeirce(st, dx, dy); disc.setPeircePan(st.peircePan); }
    else {
      const was = st.view.slice(), own = disc.ownBall?.(), at = own && held ? parts.openHand.lands(from, to) : null;
      // (the meter of the drift asks where the place is seen by then. What no hand holds, or no farther than so, it does not judge)
      if (sample && own) { if (at && at.off < HELD_PX) { sample.then = at.then; sample.radius = disc.Rpx(); } else sample.excluded = true; }
      pan(page.view.m, from, at?.to ?? to); tell(mul(st.view, transpose3(was)));
    }
    noteMove(Math.hypot(dx, dy));
  }

  // ---- the flat patterns

  const rosettePoint = () => rosetteMiddle(page.view.m.st.view);
  /** Where the hand is on the plane, and how far it reaches there; null where there is none. */
  function handFlat() {
    const h = disc.hand(), at = h ? disc.toPoint(h.x, h.y) : null;      // (pattern-gestures.js gives the disc its hand)
    return at && disc.scaleE > 0 ? { x: at.z[0], y: at.z[1], r: h.r / disc.scaleE } : null;
  }
  /** Hold a flat pattern where it may be (euclidean.js, fenceEuclid). → was it brought back? */
  function fenceFlat() {
    const m = page.view.m;
    if (isRosette(m)) { const [halfW, halfH] = disc.halfE(); return fence(m, halfW, halfH); }
    const r = (disc.RpxBase() * page.view.patZoom) / disc.scaleE;
    return fence(m, r, r);
  }
  /** The marks of the cut to come go with the plane. */
  function carryMarksFlat(at) {
    const pv = page.choice.pv;
    if (pv && pv.a) for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = at(pv[k]);
  }
  /** A strip that lies level keeps its line in the middle to the last digit. (One in the middle of a half turn leapt to that height, by up to half the window: strip-level.js. Until Wed 30 Dec 2026) */
  function keepLevel({ st }) { if (st.frieze && isStripLevel(st.view)) st.view[5] = 0; }
  /** Slide the plane by (dx, dy): a frieze along its strip alone, a rosette no further than it may go. */
  function slidePlane(dx, dy, counts = true) {
    const m = page.view.m;
    if (isFrieze(m)) dy = 0;
    if (page.choice.pv) carryMarksFlat((q) => [q[0] + dx, q[1] + dy, 1]);
    const x0 = m.st.view[2], y0 = m.st.view[5];
    pan(m, ORIGIN, [dx, dy]);
    keepLevel(m);
    const held = fenceFlat();
    if (held && isRosette(m)) { dx = m.st.view[2] - x0; dy = m.st.view[5] - y0; }
    exposeFlat(1, 0, dx, dy);
    if (counts) page.view.trip += Math.hypot(dx, dy);
    disc.carryFlat(dx, dy); page.view.movedAt = performance.now();
    markPatternDirty();
  }
  /** The plane itself goes, in whatever chart it is seen and whatever a hand does there: by Play, on the inverted plane. */
  const movePlane = (dx, dy) => { page.hand.probedSlideId = null; page.view.moves++; slidePlane(dx, dy); };
  /** On the ring a turn of it is a slide of the strip that is laid round it. */
  function slideRing(turn, counts) {
    page.view.moves++;
    slidePlane(parts.charts.activeEuclidGeom().ringKappa * turn, 0, counts);
  }
  /** The Riemann sphere that the plane is laid on is seen another way. */
  function rollRiemann(R, trip) {
    page.view.riemannView = R;
    disc.setRiemannView(R);
    noteMove(trip);
  }
  function slideFlat(from, to) {
    const ec = activeEuclidChart(), dx = to[0] - from[0], dy = to[1] - from[1];
    if (asBall(ec)) rollRiemann(stepRiemannView(page.view.riemannView, from, to), Math.hypot(dx, dy));
    else if (ec === 'ring') slideRing(wrapPi(dx), true);
    else if (!lockedRosette()) slidePlane(dx, dy);
    else {
      const P = rosettePoint(), h = handFlat();
      if (h) turnPattern(P, rosetteTurn(h.x - P[0], h.y - P[1], dx, dy, h.r, ROSETTE_GRIP_PX / disc.scaleE), false, true);
    }
  }
  /** The plane goes by the motion M. */
  function carryPlane(M) {
    const at = (q) => [M[0] * q[0] + M[1] * q[1] + M[2], M[3] * q[0] + M[4] * q[1] + M[5], 1];
    carryMarksFlat(at);
    page.view.m.st.view = mul(M, page.view.m.st.view); page.view.moves++;
    exposeFlat(M[0], M[3], M[2], M[5]);
    disc.carryFlatBy(at); page.view.movedAt = performance.now();
  }
  /** Turn the plane by a about p. */
  function rotatePlane(a, [px, py], rotation) {
    const [c, s] = rotation ?? [Math.cos(a), Math.sin(a)];
    carryPlane([c, -s, px - c * px + s * py, s, c, py - s * px - c * py, 0, 0, 1]);
  }
  function turnFlat(p, a, free, own, rotation) {
    const ec = activeEuclidChart();
    if (!free) {
      if (asBall(ec)) { rollRiemann(spinRiemannView(page.view.riemannView, a, p)); return; }
      if (ec === 'ring') { slideRing(-a, false); return; }
      if (isFrieze(page.view.m)) return;
      if (!own && lockedRosette()) {
        const P = rosettePoint(), h = handFlat();
        a *= h ? rosetteShare(h.x - P[0], h.y - P[1], h.r) : 1;
        p = P;
        if (Math.abs(a) < 1e-12) return;
      }
    }
    const x0 = page.view.m.st.view[2], y0 = page.view.m.st.view[5];
    rotatePlane(a, p, rotation);
    if (!free && fenceFlat()) {
      const hx = page.view.m.st.view[2] - x0, hy = page.view.m.st.view[5] - y0;
      disc.carryFlat(hx, hy);
      exposeFlat(1, 0, hx, hy);
    }
    markPatternDirty();
  }

  // ---- the hyperbolic plane: a slide of a hand, on each chart

  /** A place that a hand is on, in the Pattern. On the open tile of Unfold it is told in the picture as that is seen there, and the rest of the eye's own way lies between the two. */
  const inPattern = (p) => (onSheet() ? parts.loop.torusPrint.inPattern(p) : p);

  function slideHalfPlane(from, to, batch, sample, anchor) {
    if (sample) sample.halfPlane = true;
    const target = anchor ? to : railUhp(from, to), step = uhpBorelMotion(page.view.uhpAngle, from, target);
    if (!step) return false;
    const applied = funnelDragStep(page.view.m, step, page.view.home, page.view.uhpAngle);
    if (sample && (target !== to || applied !== step)) sample.excluded = true;
    return moveStep(applied, 0, batch, anchor, sample);
  }
  function slideBand(from, to, batch, sample) {
    if (sample) sample.band = true;
    const depth = parts.charts.bandNow(), back = parts.charts.bandBack();
    let step = bandMotion(depth, from, to);
    // (as funnelDragStep does: the middle goes no further into a funnel than it may, and along its waist as far as the hand)
    const f = step && funnelled(page.view.m.st) ? funnelAt(page.view.m.geo, apply(inv(step.S), ORIGIN)) : null;
    if (f && f.depth > FUNNEL_DEPTH_MAX) {
      const c = Math.cosh(FUNNEL_DEPTH_MAX), s = Math.sinh(FUNNEL_DEPTH_MAX);
      step = bandMotion(depth, toBand(f.foot.map((x, i) => c * x - s * f.n[i])), [0, 0]);
      if (sample && step) sample.excluded = true;
    }
    // (and the line is brought back to the last digit, from which a long way takes it: band-line.js, createLineKept)
    if (step && back) step.S = mul(step.S, back);
    return step ? moveStep(step, 0, batch, false, sample) : false;
  }
  /**
   * On the geodesic strip (strip-chart.js) a hand has the surface go along its own line, and up and down its ends the picture in its pane, for that line stands level where the chart has it. Both take every place of the picture as far,
   * so what a hand holds stays under it.
   */
  function slideStrip([along, off], [toAlong, toOff], batch, sample) {
    const { S, upright } = disc.hypGeom(), up = (toOff - off) * S;
    if (sample) sample.aside = disc.lineAside();
    const went = up ? movePlace(...(upright ? [-up, 0] : [0, -up])) : [0, 0];
    if (sample && Math.abs(went[upright ? 0 : 1] + up) > 1e-6) sample.excluded = true;      // (where it goes no farther, strip-chart.js, handReach, the hand slips on purpose)
    return along === toAlong ? !!(went[0] || went[1]) : moveStep({ S: slideLevel(page.view.m, toAlong - along) }, 0, batch, false, sample);
  }
  /** A tube's ring (ring-chart.js) goes round by `turn` radians, as a clock's hand, and that is a slide of the surface along its waist: what a hand holds goes round with it, whichever way that hand is off the circle. */
  function slideRound(turn, batch, sample) {
    if (!turn) return false;
    if (sample) sample.round = true;
    return moveStep({ S: slideLevel(page.view.m, turn / disc.hypGeom().rn) }, 0, batch, false, sample);
  }
  /** A straight slide is about where the hand took hold (home). One that is a move of its own (anew) takes hold at its own start, and lets go after it; or, 'kept', the hand goes on from what that took hold of. */
  const takeHold = (a, anew) => { if (anew) page.view.home = a.slice(); };
  const letGo = (anew) => { if (anew && anew !== 'kept') page.view.home = ORIGIN.slice(); };
  /** Past 16 times (hyp-deep-zoom.js) the picture is a half-plane's, slid by its own exact motion; or, in mode 2, a disc's. */
  function slideDeep(deep, a, b, batch, anew, sample) {
    if (deep.mode !== 2) {
      const step = uhpBorelMotion(0, halfPlaneOf(a), halfPlaneOf(b));
      if (!step) return false;
      return moveStep({ ...step, allowExcursion: true }, 0, batch, true, sample);
    }
    takeHold(a, anew);
    const moved = moveStep({ ...straightStep(page.view.home, a, b), allowExcursion: true }, 0, batch, true, sample);
    letGo(anew);
    return moved;
  }
  function slideDisc(from, to, batch, anew, sample, anchor) {
    const [a, b] = [from, to].map((z) => inPattern(fromDisc(z[0], z[1])));
    if (!(a[2] >= 1) || !(b[2] >= 1) || !Number.isFinite(a[2] + b[2])) return false;
    if (sample && onSheet()) sample.left = parts.loop.torusPrint.eyeNow();
    const deep = disc.deep();
    if (deep) return slideDeep(deep, a, b, batch, anew, sample);
    const side = anchor ? null : aimedDisc(!(to[1] - from[1] > Math.abs(to[0] - from[0])));
    if (side !== null) {
      if (sample) sample.excluded = true; // A rail or aimed slide can deliberately change the endpoint.
      const along = railAlong(from, to, a, b), rail = along !== null;
      const step = rail ? uhpBorelMotion(0, [0, 1], [0, Math.exp(along)]) : aimedStep(a, b, side);
      const moved = step ? moveStep(funnelDragStep(page.view.m, step, page.view.home, rail ? 0 : side), 0, batch) : true;
      page.view.home = ORIGIN.slice();
      return moved;
    }
    takeHold(a, anew);
    const step = straightStep(page.view.home, a, b), applied = funnelDragStep(page.view.m, step, page.view.home);
    if (sample && applied !== step) sample.excluded = true;
    const moved = moveStep(applied, 0, batch, anchor, sample), chart = chartKind();
    if (isRadialChart(chart)) page.view.home = leashed(page.view.home, radialLeash(radialIndex(chart), radialParam(chart)));
    letGo(anew);
    return moved;
  }

  /**
   * The point `from` of the pattern goes to `to`.
   *   batch    more of this motion comes: the pane is told after the last of it
   *   anew     a move of its own, not the next of a hand's; or 'kept', the first of one that goes on from there
   *   sample   what the meter of the hand's own slides keeps of it
   *   anchor   it holds a point under a pointer: nothing may change where it ends
   *   held     the point is under a finger or a mouse, or was as that let go. (Two fingers on a trackpad hold none)
   */
  function movePattern(from, to, batch = false, anew = false, sample = null, anchor = false, held = true) {
    const m = page.view.m, was = cuts, isJustCut = m.kind === 'H' && performance.now() - cutAt < JUST, deep = isJustCut && cuspDepth(m);
    const moved = slidePattern(from, to, batch, anew, sample, anchor, held);
    isPressing = cuts > was || (isJustCut && cuspDepth(m) >= deep);
    return moved;
  }
  function slidePattern(from, to, batch, anew, sample, anchor, held) {
    const kind = page.view.m.kind;
    if (kind === 'B') return;
    page.hand.probedSlideId = null;
    if (kind === 'S') return slideSphere(from, to, held, sample);
    if (kind === 'E') return slideFlat(from, to);
    if (disc.deep()) return slideDisc(from, to, batch, anew, sample, anchor);     // (whichever chart it is: slideDeep)
    if (chartKind() === 'uhp') return slideHalfPlane(from, to, batch, sample, anchor);
    if (chartKind() === 'band') return slideBand(from, to, batch, sample);
    if (isStripChart(chartKind())) return slideStrip(from, to, batch, sample);
    if (isRingChart(chartKind())) return slideRound(wrapPi(to[0] - from[0]), batch, sample);
    return slideDisc(from, to, batch, anew, sample, anchor);
  }

  /** `free`: by Play, whatever a hand may do; `own`: a slide of a rosette, which is this turn already; `held`: two fingers turn it as they hold it. */
  function turnPattern(p, a, free = false, own = false, rotation = null, held = false) {
    const kind = page.view.m.kind;
    if (!p || !Number.isFinite(a) || Math.abs(a) < 1e-9 || !p.every(Number.isFinite) || kind === 'B') return;
    page.hand.probedSlideId = null;
    if (kind === 'S') {
      const { st } = page.view.m, was = st.view.slice(), stood = !free && disc.ownBall?.() ? [disc.Rpx(), disc.cx(), disc.cy()] : null; stepSphere(st, p[0] * a, p[1] * a, p[2] * a, rotation); tell(mul(st.view, transpose3(was))); noteMove();
      // (and where that is a ball that has another size by it, and with that its middle a little higher or lower, the place about which it was turned stays where it was)
      if (stood) { const [r, x, y] = stood, now = disc.Rpx(); slideSphere(p, [(p[0] * r + x - disc.cx()) / now, (p[1] * r + disc.cy() - y) / now]); }
      return;
    }
    if (kind === 'E') { turnFlat(p, a, free, own, rotation); return; }
    if (!(p[2] >= 1)) return;
    if (isRingChart(chartKind()) && !free) { slideRound(-a, true); return; }
    if (liesLevel(chartKind()) && !free) return;                        // (it lies level, as a frieze does: a hand slides it and turns nothing)
    const S = turnAbout(inPattern(p), a), made = moveStep({ S }, 0, true);
    // (no two fingers keep the line between them still, and with home let go of at each turn, however small, three small rounds of them left the disc turned by 66 degrees. So it stays where it stands in the pane: then
    // all their turns are about the one place that they hold, and once their line is back nothing is left of them. A radial view is turned about its middle, wherever they are, and home goes round with it)
    if (!held) page.view.home = ORIGIN.slice();
    else if (made && isRadialChart(chartKind())) page.view.home = apply(S, page.view.home);
  }

  // ---- one step of the hyperbolic plane

  /** The marks of the cut to come, and the place on its way to the middle, go with the plane. */
  function carryMarks(S) {
    const pv = page.choice.pv, glide = page.hand.glide;
    if (pv && pv.a) { pv.a = apply(S, pv.a); pv.b = apply(S, pv.b); if (pv.line) pv.line = apply(S, pv.line); }
    if (glide) { glide.p = apply(S, glide.p); if (glide.lay) glide.lay = apply(S, glide.lay); }
  }
  /**
   * So do the whole motion since home, which begins again where it outgrows its digits, and the camera of the Clocks. (It is made tidy by the squares of its numbers, and of those of a million four digits are left, some fifteen units on. Until Tue 29 Dec 2026
   * it began again at a million million: a finger that went round a long tube's ring, ring-chart.js, came by twenty units in one stroke, and from there on it was no motion, and then no number. The view that is chosen next is turned by it: page-charts.js, leaveBand.)
   */
  function carryFrames(S) {
    page.view.gone = tidy(mul(S, page.view.gone));
    if (!(Math.abs(page.view.gone[8]) < 1e6)) page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    clocksCam.M = mul(S, clocksCam.M);
  }
  /** Keep the view as it stands. → takes the page back to it from a step S */
  function keepView() {
    const st = page.view.m.st, geo = page.view.m.geo, glide = page.hand.glide;
    const { view, root, _held } = st, stood = tcStanding(st), home = page.view.home, gone = page.view.gone, trip = page.view.trip;
    const M = clocksCam.M, B = parts.pane.B, p = glide && glide.p, lay = glide && glide.lay;
    const cam = geo ? { cam: copyOf(geo.cam), camPrev: copyOf(geo.camPrev), camEpoch: geo.camEpoch || 0 } : null;
    return (S) => {
      const m = page.view.m;
      m.st.view = view; m.st.root = root; m.st._held = _held; tcStandAgain(m.st, stood);
      page.view.home = home; page.view.gone = gone; page.view.trip = trip;
      clocksCam.M = M; parts.pane.B = B;
      if (page.hand.glide) { page.hand.glide.p = p; page.hand.glide.lay = lay; }
      refreshView(m);
      if (m.geo) Object.assign(m.geo, cam, { _expectedView: view.slice(), _expectedRoot: root });
      parts.cuts.refreshPreview();
      disc.carry(inv(S));
    };
  }
  /** Of what the middle is deeper in than this step may take it, and deeper than it was: a 'cusp', a 'funnel', or nothing, ''. */
  function tooDeep(step, cuspWas, funnelWas) {
    const m = page.view.m, cuspMax = step.allowExcursion || chartKind() === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
    const funnelMax = step.allowExcursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
    return cuspDepth(m) > Math.max(cuspMax, cuspWas) + 1e-9 ? 'cusp' : funnelDepth(m) > Math.max(funnelMax, funnelWas) + 1e-9 ? 'funnel' : '';
  }
  /**
   * How often the wall of a cusp has cut a step short, a hand's, a run's or Play's, and when it did so last, ms; and whether the last slide of a hand, or of what that threw, presses on against it: its own step was cut, or one within the last two pictures (JUST, ms), and it does not lead out again.
   */
  const JUST = 50;
  let cuts = 0, cutAt = -1e9, isPressing = false;
  /** On the band: how far its line lies under the middle now, or that it has to be looked up again. */
  function followBand(step, S) {
    if (step.depthAt) page.view.bandDepth = step.depthAt(step.frac || 1);
    else if (!page.view.bandLost && liesLevel(page.view.chartKind)) {                      // (Play's own slide along the band's line leaves it where it is)
      const c = Math.cosh(page.view.bandDepth), s = Math.sinh(page.view.bandDepth), n = apply(S, [0, c, -s]);
      page.view.bandLost = !(Math.abs(n[0]) + Math.abs(n[1] - c) + Math.abs(n[2] + s) < 1e-7 * c);
    }
  }
  /** The companion pane goes with a view that was stood on another copy of itself along the zoom's line (uhp-axis.js, advance). */
  const turnPane = (before, after) => { if (parts.pane.on && parts.pane.B) parts.pane.B = mul(parts.pane.B, mul(inv(before), after)); };
  /** A surface that is aimed (funnel-aim.js, createFunnelAim) keeps its aim, and looks for it again after a way. */
  function followAim(S) {
    if (!aims()) return;
    if (aim.top || aim.bot) aimKept(S);
    aim.travel += Math.acosh(Math.max(1, S[8]));
    if (aim.travel > (aim.top || aim.bot ? AIM.EVERY : AIM.SEEK)) aimNow();
  }

  /**
   * Move the plane by step.S. A step (hyp.js, chart.js) may say more: `mid`, where the hand's hold is after it; `part`,
   * itself by a share, and `frac`, the share that this one is; `depthAt`, the band's depth after a share; `psu`, S as the
   * meters count it; `allowExcursion`, that it may go into a cusp or a funnel as deep as the half-plane does.
   *   halved   how often it was cut in two already
   *   batch    more of this motion comes: the pane is told after the last of it
   *   aiming   the step is its own aim
   */
  function moveStep(step, halved = 0, batch = false, aiming = false, sample = null) {
    const own = step && step.S, m = page.view.m;
    if (!own || !own.every(Number.isFinite) || (step.mid && !step.mid.every(Number.isFinite))) return false;
    // (what Unfold has laid open is told from where it lay before the hand, however far that is by now. A long step at once took the digits from that, and so did one that is no motion to its last digits: one finger that goes
    // over the disc makes ten units, and by the rim the straight step has nine digits left)
    if (onSheet() && own[8] > Math.cosh(STRIDE) && !step.part) return inStrides(step, batch, aiming, sample);
    const S = onSheet() ? tidy(own) : own;
    const cuspWas = cuspDepth(m), funnelWas = funnelDepth(m), takeBack = keepView();
    carryMarks(S);
    disc.carry(S); page.view.movedAt = performance.now();
    shift(m, S);
    if (step.mid) page.view.home = step.mid;
    carryFrames(S);
    page.view.trip += Math.acosh(Math.max(1, S[8])); page.view.moves++;
    // Capture the applied pose before standing() can replace the root frame.
    if (sample) sample.after = m.geo.M?.[sample.root];
    if (!standing()) { takeBack(S); return false; }
    // (or farther than a hand may go on what Unfold has laid open: until Fri 25 Dec 2026 a finger that went round by the disc's rim took all digits from the numbers)
    const deep = tooDeep(step, cuspWas, funnelWas);
    if (deep || parts.openHand.isTooFar(S)) {
      takeBack(S);
      if (deep === 'cusp') { cuts++; cutAt = performance.now(); }
      if (sample) sample.excluded = true; // Depth limit deliberately shortens this motion.
      return halved < 3 && moveStep(halfOf(step), halved + 1, batch);
    }
    tell(S);
    followBand(step, S);
    parts.play?.ride(S);
    const gS = step.psu || so21StepToPSU(S), anchor = page.pane.sharpAnchor;
    parts.loop.camAcc.addH(gS, page.hand.inTick);
    if (anchor) { anchor.accH = psuMul(gS, anchor.accH); anchor.moves = page.view.moves; }
    if (page.view.zoomAxis && !page.view.zoomAxis.advance(S, turnPane)) page.view.zoomAxis = null;
    if (!page.view.zoomAxis && !aiming) followAim(S);
    if (!batch && !page.hand.inTick) parts.pane.panePush(true);
    markPatternDirty();
    return true;
  }

  /** A long step of a hand on what Unfold has laid open, a stride at a time; one that goes too deep, or too far, is the last of them. (The meter of the drift takes none of it: the picture stands on another tile after each) */
  function inStrides({ S, mid, allowExcursion }, batch, aiming, sample) {
    if (sample) sample.excluded = true;
    const all = stridesOf(S), last = all.length - 1;
    return all.every((S, i) => moveStep({ S, part: partWay(PLANES[1], S), mid: i < last ? undefined : mid, allowExcursion }, 0, batch || i < last, aiming));
  }

  /** Is the middle on the surface? The view is brought back to a tile near the middle when it has gone far from its own. */
  function standing() {
    const m = page.view.m;
    if (m.kind !== 'H') return true;
    if (!m.st.view.every(Number.isFinite)) return false;
    if (m.st.elementary) return true;
    const c = rootAt(m);
    if (!c.every(Number.isFinite)) return false;
    if (c[2] < ROOT_NEAR) return true;
    parts.pane.settleAll();
    return m.st.view.every(Number.isFinite) && placed(m);
  }

  /** The whole picture goes by the motion M, whatever asks for it: as an open tile comes back to where it lay before a hand, and as an address has one slid (page-open-hand.js). */
  function carryBy(M) {
    const { kind } = page.view.m;
    if (kind === 'H') { for (const S of stridesOf(M)) moveStep({ S, allowExcursion: true }, 0, true, true); page.view.home = ORIGIN.slice(); return; }
    if (kind === 'S') { turnPattern([0, 0, 1], 1, true, false, M); return; }
    carryPlane(M);
    markPatternDirty();
  }

  /** The Pattern stands so near, and has its middle there in its pane: as before a hand on what Unfold has laid open. */
  function placeAt(zoom, off) {
    page.view.patZoom = zoom;
    page.view.patLogZoom = Math.log(zoom);
    disc.setViewOffset(...off);
    pane.setZoom(zoom, { sync: false });
    markZoomDirty();
  }

  // ---- a zoom

  /** What a zoom tells the exposure, the pane and the address: by how much, in logarithm, and how far the chart's own middle went with it, or past 16 times what stands in the pane's (camera-accumulator.js). */
  function noteZoom(by, dx, dy) {
    parts.loop.camAcc.addZoom(by, dx, dy, !!disc.deep());
    if (page.hand.inTick) return;
    if (parts.pane.on) parts.pane.panePush(false);
    parts.url.touch();
  }
  /** The pattern is drawn again at its new size. (A fluid that has the picture to itself draws alone, where the rim it stands in is still good.) */
  function markZoomDirty() {
    if (stageAlone()) return;
    const m = page.view.m, alone = parts.loop.isFluidBare() && parts.loop.isBareFluidRimCurrent();
    if (alone || (!!m && m.kind === 'E' && asBall(activeEuclidChart()))) page.pane.scStale = true;
    if (alone) fluid.setNeedsRender(true); else fluid.markDirty();
    page.pane.dirty2 = true;
    page.view.movedAt = performance.now();
    request();
  }

  // Past 16 times the picture has a camera of its own, the deep one (hyp-deep-zoom.js).

  /**
   * The picture is the same, seen from another frame: S brings it back to the old one. onward: that frame is a step of a zoom away
   * from the old one, and the tiles are walked on from there as after any step of a hand. (Until Thu 24 Dec 2026 every step let the
   * kept camera go, and at 32 times on ∗642 each picture of a pinch walked its thirteen thousand tiles afresh.) The way into the deep
   * camera and out of it is a leap.
   * Whoever holds on to a place or a line of the picture is told in the new frame too: Play its line and its laps, a mouse what it holds. (Until Sun 27 Dec 2026 Play left its line with each step of a zoom past 16 times, and a wheel turned while
   * a mouse held the picture threw it 116 px aside.)
   */
  function applyDeepShift(S_picToOld, onward = false) {
    const m = page.view.m;
    if (!m || m.kind !== 'H' || !S_picToOld || !S_picToOld.every(Number.isFinite)) return;
    const S = inv(S_picToOld);
    inGoes(S).forEach((go, i) => { if (i) parts.pane.settleAll(); shift(m, go); });
    carryFrames(S);
    parts.play?.reframe(S);
    carryMarks(S);
    disc.carry(S);
    // (into the camera and out of it, the hand's places on the band and in the half-plane are of another kind, hand-chart.js: it takes hold anew. And so is the slide that brings the place under the hand back there, to the exposure)
    const same = onward || !straightRim(chartKind()) ? S : null;
    disc.reframe(same);
    parts.loop.camAcc.reframe(same);
    parts.pane.settleAll();
    if (!onward) forgetCam(m);
    page.view.moves++;
  }
  /** Go in at the view as it is, for a zoom about the place (ax, ay) of the pane. */
  function enterDeep(W, H, ax, ay) {
    const { deep, T_enter } = enterDeepFromChart(disc.hypGeom(), W, H, page.view.patLogZoom), round = !straightRim(chartKind());
    applyDeepShift(T_enter);
    parts.loop.camAcc.passZoom(0.5 * W - (round ? disc.cx() : ax), 0.5 * H - (round ? disc.cy() : ay), round ? 1 : 0);
    disc.passDeep({ ...deep, mid: disc.freeMid() }, { x: ax - 0.5 * W, y: ay - 0.5 * H });
    return disc.deep();
  }
  /**
   * The pane has changed, and the picture is past 16 times: what the disc cannot do for its camera by itself (disc.js, fitDeep), for the picture's own frame moves with it. What stood in the middle of the part that the panel leaves free stands
   * there again: until Sun 27 Dec 2026 it was 124 px aside as an iPad was turned round at 25 times. And the picture of a strip, far inside of it, is turned with the strip as at every other zoom: it stood as it was, and made its quarter turn
   * in one step on the way out, where the strip's edge came near.
   * While the Surface alone is in front, and not at the end of Unfold, the disc has another stage, of its own size, and the picture is stood as the Pattern comes. A camera that a link has told knows no middle: it is of the first pane that it is drawn in, as the link was.
   */
  function standInPane() {
    if (page.view.m?.kind !== 'H' || !disc.deep() || !(parts.layout.shown2() || parts.print.lent())) return;
    const { width: W, height: H } = disc.rect(), mid = disc.freeMid(), d = disc.deep(), aside = mid - (d.mid ?? mid);
    if (d.mode === 2 && chartKind() === 'band' && disc.hypGeom().upright !== Math.abs(d.nx) > 0.5) {
      applyDeepShift(rot(Math.abs(d.nx) > 0.5 ? Math.PI / 2 : -Math.PI / 2));
      disc.setDeep({ ...d, nx: d.ny, ny: d.nx, mid });
    } else if (Math.abs(aside) > 0.01) {
      const { deep, S_picToOld } = stepDeepAside(d, W, H, aside, 0, disc.RpxBase(), disc.SBase());
      applyDeepShift(S_picToOld, true);
      disc.setDeep({ ...deep, mid });
    } else { if (d.mid === undefined) disc.setDeep({ ...d, mid }); return; }
    page.pane.scStale = true;
    page.pane.dirty2 = true;
    page.view.movedAt = performance.now();
    fluid.markDirty();
    parts.url.touch();                                    // (a link tells the picture from the pane's middle, and it stands elsewhere from there now)
  }
  /** Zoom the deep camera d by `by` about `at`: { ax, ay } on the screen, and the pane's sizes; the picture goes with it. → the camera after it */
  function stepDeep(d, by, at) {
    while (Math.abs(by) > 1e-12) {
      const part = atMost(by, DEEP_STEP), { deep, S_picToOld } = stepDeepZoom(d, at.W, at.H, part, at.ax, at.ay, at.RpxBase, at.SBase);
      applyDeepShift(S_picToOld, true);
      d = deep;
      by -= part;
    }
    return d;
  }
  /** Out of the deep camera, to the chart at this zoom. → what a hand's zoom there has made since the last picture (camera-accumulator.js, passZoom) */
  function leaveDeep(logZ, off, W, H) {
    page.view.patLogZoom = logZ;
    page.view.patZoom = safeLinearZoom(logZ);
    disc.passDeep(null, { z: page.view.patZoom, off });
    const round = !straightRim(chartKind());
    return parts.loop.camAcc.passZoom(round ? disc.cx() - 0.5 * W : 0, round ? disc.cy() - 0.5 * H : 0, round ? 1 : 0);
  }
  /**
   * What a zoom of the deep camera by `by`, in logarithm, about the place (x, y) px from the pane's middle is on the straight chart that the picture has come out to: that is zoomed about a place of its own, and the slide beside it brings the place under the
   * hand back. The exposure hears of it as of any zoom there. (Until Mon 28 Dec 2026 the one picture in which a zoom came out on the band or in the half-plane stood sharp among smeared ones.)
   */
  function tellSlideBeside({ by, x, y }, W, H) {
    const G = halfPlane(), at = pointUnder(0.5 * W + x, 0.5 * H + y, G), f = Math.exp(by), was = at && (G ? [f * at[0], 1 + f * (at[1] - 1)] : [f * at[0], f * at[1]]);
    const back = was && (G ? uhpBorelMotion(page.view.uhpAngle, at, was) : bandMotion(parts.charts.bandNow(), at, was));
    if (back) parts.loop.camAcc.addH(so21StepToPSU(inv(back.S)), page.hand.inTick);
  }
  function zoomDeep(logZ, x, y) {
    if (Math.abs(logZ - page.view.patLogZoom) < 1e-11) return false;
    // (the band goes along its own line as far as 16 times, zoomPlain, and is a picture like the others from there on)
    if (!disc.deep() && chartKind() === 'band' && page.view.patLogZoom < DEEP_ENTER_LOG_Z) zoomPlain(Math.exp(DEEP_ENTER_LOG_Z - page.view.patLogZoom), x, y);
    standInPane();
    holdPose();
    const { width: W, height: H } = disc.rect(), RpxBase = disc.RpxBase(), SBase = disc.SBase();
    // (about the middle of the part that the panel leaves free, where there is no pointer: as in zoomPlain. Until Sun 27 Dec 2026 what stood there went 78 px aside as Play was zoomed by half)
    const [midX, midY] = disc.middle(), ax = Number.isFinite(x) ? x : midX, ay = Number.isFinite(y) ? y : midY;
    const from = disc.deep() || enterDeep(W, H, ax, ay), to = Math.max(logZ, Math.min(from.logZ, DEEP_EXIT_LOG_Z)), out = to <= DEEP_EXIT_LOG_Z;
    const d = stepDeep(from, to - from.logZ, { W, H, ax, ay, RpxBase, SBase });
    const by = to - from.logZ, came = -Math.expm1(-by);
    disc.zoomedDeep(by, ax - 0.5 * W, ay - 0.5 * H);
    parts.loop.camAcc.addZoom(by, came * (0.5 * W - ax), came * (0.5 * H - ay), true);        // (noteZoom, below, tells the rest of it)
    if (out) {
      const at = exitDeepToChart(d, W, H, RpxBase, SBase, disc.fitW()), held = chartKind() === 'band' ? deepUnproject(d, W, H, ax, ay) : null;
      // (the camera stands upright on the rim, and the half-plane's chart may stand turned: that turn is put back)
      applyDeepShift(chartKind() === 'uhp' ? mul(at.T_exit, rot(page.view.uhpAngle)) : at.T_exit);
      const made = leaveDeep(at.logZ, [at.viewOffX, at.viewOffY], W, H);
      // (the strip lies in the middle of the picture again, and the place is brought back under the pointer, as in zoomPlain)
      const was = held && toBand(apply(inv(at.T_exit), held.p)), now = held && pointUnder(ax, ay, null);
      if (was && now && Math.hypot(was[0] - now[0], was[1] - now[1]) > 1e-9) movePattern(was, now, true, true);
      // (which is no way that the picture came)
      if (straightRim(chartKind())) { parts.loop.camAcc.reframe(null); if (made) tellSlideBeside(made, W, H); }
    } else {
      disc.setDeep(d);
      page.view.patLogZoom = d.logZ;
      page.view.patZoom = safeLinearZoom(d.logZ);
    }
    parts.meters.governor.suppressMotionAdaptation(1500);
    page.pane.sharpAnchor = null;
    disc.invalidateSharpAnchor();
    pane.setZoom(page.view.patZoom, { sync: false });
    noteZoom(0, 0, 0);
    page.pane.scStale = true;
    page.pane.dirty2 = true;
    fluid.markDirty();
    page.view.movedAt = performance.now();
    request();
    // (out of it at 15.5 times, and the rest of the way as any zoom goes)
    const more = logZ - page.view.patLogZoom;
    if (out && more < -1e-6) zoomPattern(Math.exp(more), x, y, more);
    return true;
  }

  /**
   * How far in a hand may go about the point (x, y) of the screen, or about its middle: on a flat surface that goes by the
   * place there (euclid-chart.js, euclidZoomEnd), on the others by the chart alone.
   */
  function zoomEnd(x = NaN, y = NaN) {
    if (page.view.m?.kind !== 'E') return patZoomMax();
    return euclidZoomEnd(disc.euclidGeom(), ...(Number.isFinite(x + y) ? [x, y] : disc.middle(true)));
  }
  // (what the hand that zooms a flat picture has had: how far in, where it left it, and when)
  const pull = { far: 1, left: 0, at: -Infinity }, PULL_MS = 250;
  /** The zoom of a flat picture a step on from `was`: softly to the end that its place has (chart-common.js, zoomToward). */
  function zoomOfFlat(was, factor, x, y) {
    const end = zoomEnd(x, y), now = performance.now();
    if (was !== pull.left || now - pull.at > PULL_MS) pull.far = was;
    const next = zoomToward(was, factor, end, pull.far);
    Object.assign(pull, { far: Math.max(pull.far, next), left: next, at: now });
    return next;
  }

  /** Is a zoom about a point a zoom of the screen: the chart's middle and radius are scaled about it, with no motion of the plane or the sphere? (In the geodesic strip up and down its ends alone: along its line the surface is brought back under the point, as on the band) */
  function zoomsOnScreen() {
    const kind = page.view.m.kind, chart = chartKind();
    if (kind === 'H') return !straightRim(chart);
    return kind === 'E' && (activeEuclidChart() !== 'plane' || lockedRosette());
  }
  /** The half-plane as it stands now (disc.js, hypGeom), where that is the chart. */
  const halfPlane = () => (page.view.m.kind === 'H' && chartKind() === 'uhp' ? disc.hypGeom() : null);
  /**
   * On the other charts the zoom is about the chart's own middle, and the point under the pointer is then brought back
   * under it: that point, in the coordinates of a slide on this chart. G: the half-plane, on that chart. → null: there is none
   */
  function pointUnder(x, y, G) {
    if (G) { const v = (G.y0 - y) / G.S; return G.S > 0 && v > 1e-4 ? [(x - G.cx) / G.S, v] : null; }
    const kind = page.view.m.kind, p = disc.toPoint(x, y);
    if (!p) return null;
    if (kind === 'E') return p.z;
    if (kind === 'S') return isSheetChart(activeSphereChart()) ? p.pq : p.p;
    if (isStripChart(chartKind())) return [stripOfPx(disc.hypGeom(), x, y)[0], 0];
    const b = toBand(p.p);
    return b && Math.abs(b[1]) < 1.5 ? b : null;
  }
  function zoomPlain(factor, x, y) {
    const m = page.view.m, was = page.view.patZoom, flat = m?.kind === 'E';
    // (about the middle of the picture, which a ball or a disc that was zoomed in about a pointer has its own far away from: under Play the hyperbolic ones still went by their own until Sat 26 Dec 2026, and out of the pane)
    if (!Number.isFinite(x + y) && zoomsOnScreen()) [x, y] = disc.middle(factor > 1);
    // (a rosette is zoomed about its point, wherever the hand is: that stands in the middle of the picture for good. His notes of Sat 5 Dec 2026, 17:19, and Sun 6 Dec, 16:00)
    const pointed = !!m && m.kind !== 'B' && !(flat && lockedRosette()) && Number.isFinite(x) && Number.isFinite(y), onScreen = pointed && zoomsOnScreen();
    const held = pointed && (!onScreen || (m.kind === 'H' && isStripChart(chartKind()))), G = held ? halfPlane() : null;
    // (the point is held above the half-plane's foot; and on a frieze, which goes along its strip alone, at the strip's height)
    if (G) y = Math.min(y, G.y0 - 0.5);
    else if (held && isFrieze(m)) y = disc.cy();
    const before = held ? pointUnder(x, y, G) : null;
    const next = clampPatZoom(before && G ? uhpAnchorZoom(G, was, factor, y) : flat ? zoomOfFlat(was, factor, x, y) : was * factor);
    if (Math.abs(next - was) < 1e-9) return false;
    // A final two-finger sample can arrive on release, before the next
    // animation tick. Include its pivot correction even for a fixed midpoint.
    holdPose();
    page.view.patZoom = next;
    page.view.patLogZoom = Math.log(next);
    parts.meters.governor.suppressMotionAdaptation(1500);
    const cx = disc.cx(), cy = disc.cy();
    if (onScreen) {
      disc.setZoomAbout(next, x, y);
      page.pane.sharpAnchor = null;
      disc.invalidateSharpAnchor();
    } else disc.setZoomAbout(next);
    if (m?.kind === 'S' && onSheet()) parts.openHand.resized();
    // Only the displacement caused by this gesture can be exposed.
    // A layout change or a recentre between draws must stay sharp.
    const dx = disc.cx() - cx, dy = disc.cy() - cy;
    pane.setZoom(next, { sync: false });
    if (before) {
      const after = pointUnder(x, y, halfPlane());
      if (after) movePattern(before, after, true, true, null, !(m.kind === 'H' && liesLevel(chartKind())));
      keepLevel(m);
    }
    noteZoom(Math.log(next / Math.max(1e-6, was)), dx, dy);
    markZoomDirty();
    return true;
  }
  /**
   * Past 16 times the camera knows zooms alone. A slide of the screen by d is one: in, about the place d short of the pane's middle, to twice the size, and out
   * again about the place d beyond it. (Where the rim would leave the pane it goes as far as leaves some of the picture there.)
   */
  function slideDeepScreen(dx, dy) {
    const deep = disc.deep(), { width: W, height: H } = disc.rect(), at = { W, H, RpxBase: disc.RpxBase(), SBase: disc.SBase() };
    const { nx, ny, h0Px } = deep, least = IN_SIGHT - (Math.abs(nx) * W + Math.abs(ny) * H) / 2, short = Math.max(0, least - (h0Px + dx * nx + dy * ny));
    dx += short * nx; dy += short * ny;
    const nearer = stepDeep(deep, Math.LN2, { ...at, ax: 0.5 * W - dx, ay: 0.5 * H - dy });
    disc.setDeep({ ...stepDeep(nearer, -Math.LN2, { ...at, ax: 0.5 * W + dx, ay: 0.5 * H + dy }), logZ: deep.logZ });
    disc.zoomedDeep(0, dx, dy);
    page.pane.scStale = true;
    return [dx, dy];
  }
  /**
   * A hand takes the whole picture along in its pane, (dx, dy) px, and the surface lies still in it (place-hand.js). To the exposure that is a zoom that
   * made nothing larger and took the chart's middle along (exposure.js, SLIDE_AS_ZOOM). → how far it went
   */
  function movePlace(dx, dy) {
    holdPose();
    const went = disc.deep() ? slideDeepScreen(dx, dy) : disc.shiftBy(dx, dy, isFlow(page.print.kind) || page.print.kind === 'draw');
    if (!went[0] && !went[1]) return went;
    page.pane.sharpAnchor = null;
    disc.invalidateSharpAnchor();
    noteZoom(0, ...went);
    markZoomDirty();
    return went;
  }
  /**
   * The catalog's closed UHP line can travel indefinitely in either direction with the rim at the foot: a zoom goes along
   * it. A sideways pan leaves that line (moveStep). Free views and explicit optical zooms keep the pointer as their pivot.
   */
  function zoomAlongAxis(factor) {
    if (Math.abs(factor - 1) < 1e-9) return false;
    holdPose();
    const moved = movePattern([0, 1], [0, factor], false, true, null, true);
    if (moved && !page.hand.inTick) parts.url.touch();
    return moved;
  }

  /**
   * Zoom by a factor about the point (x, y) of the screen, or about the middle; dLogZ: the factor's logarithm, where that is
   * known better; tapped: it is a double tap's (two-taps.js), and keeps the place that was tapped under the finger wherever
   * that is: in the half-plane as a catalogue opens it as well, whose zoom goes along its line for a wheel and a pinch, so that it has no end, and takes every place but the line's foot away from the hand.
   */
  function zoomPattern(factor, x = NaN, y = NaN, dLogZ = NaN, tapped = false) {
    if (!Number.isFinite(factor) || !(factor > 0)) return false;
    const m = page.view.m, play = parts.play.getPlay(), deep = disc.deep();
    if (page.view.zoomAxis && page.view.patZoom === 1 && !deep && !play && !onSheet() && !tapped) return zoomAlongAxis(factor);
    if (play && play.kind === 'go') x = y = NaN;                                // (Play has the picture by its middle)
    const by = Number.isFinite(dLogZ) ? dLogZ : Math.log(factor);
    if (m && m.kind === 'H' && by !== 0) {
      // (a view whose zoom has an end, a radial one, stops there: the deep camera past 16 is not for it)
      const logZ = Math.min(Math.log(patZoomMax()), Math.max(Math.log(patZoomMin()), page.view.patLogZoom + by));
      if (deep || logZ > DEEP_ENTER_LOG_Z) return zoomDeep(logZ, x, y);
    }
    return zoomPlain(Number.isFinite(dLogZ) ? Math.exp(dLogZ) : factor, x, y);
  }

  /** Zoom to z about the middle; `quiet`: the address is not written for it. → the zoom that it came to */
  function setZoom(z, quiet = false) {
    const m = page.view.m, next = clampPatZoom(z);
    if (m && m.kind === 'H' && (disc.deep() || next > Math.exp(DEEP_ENTER_LOG_Z))) {
      zoomPattern(next / Math.max(1e-12, page.view.patZoom), NaN, NaN, Math.log(next) - page.view.patLogZoom);
      disc.leapt();
      parts.loop.camAcc.leapt();
    } else {
      page.view.patZoom = next;
      page.view.patLogZoom = Math.log(next);
      parts.meters.governor.suppressMotionAdaptation(1500);
      disc.setDeep(null);
      disc.setZoom(next);
      pane.setZoom(next, { sync: false });
      if (parts.pane.on) parts.pane.panePush(false);
      markZoomDirty();
    }
    if (!quiet) parts.url.address();
    return page.view.patZoom;
  }

  return { clocksCam, clocksCamAnew, standAnew, fenceFlat, movePattern, isAtCusp: () => isPressing, movePlane, turnPattern, moveStep, carryBy, placeAt, movePlace, applyDeepShift, standInPane, zoomPattern, zoomEnd, setZoom };
}
