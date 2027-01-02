// pattern-gestures.js — pointer, wheel, inertia, two-finger touch, and Safari trackpad gesture controller
// extracted from disc.js. Attaches all input handlers and motion stepping methods directly onto the disc object `D`.

import { calmMotion } from './browser.js';
import { clamp } from './gl-math.js';
import { createHandChart, fingerAt } from './hand-chart.js';
import { createApproach, createTaps, GIVES, NEARER } from './two-taps.js';
import { asksForPlace, createPlaceHand } from './place-hand.js';
import { apply, fromDisc, toDisc } from './hyp.js';
import { asksForTurn, createTurnHand } from './turn-hand.js';
import { isRadialChart } from './radial-chart.js';
import {
  flingVelocity, stepCoastingTail, createGestureTracker, createTwinTracker, createStepClock, twinWindow, twinRound, TWIN_LIFT, TWIN_SLIDES, TWIN_MIX, stampOf, trimTrail, atMost,
  LOOSENS, playedPart, RUN_TAU, ZOOM_RUN_TAU, RUN_MIN, RUN_END, CATCH_SPEED, CATCH_LEFT, TURN_RUN_MAX, ZOOM_RUN_MAX,
} from './release.js';
import { wheelLooks, wheelUnit, wheelZoom, wheelTurn } from './wheel-kind.js';
import { createWheelReader } from './wheel-route.js';
import { PROJ_ID, RIEMANN_ID } from './chart-ids.js';
import { holeRadius, waistNear } from './ring-chart.js';
import { straightRim, liesLevel, isSheetChart, asBall } from './chart-kinds.js';
import { throwWall } from './euclid-chart.js';

/** Shift and a slide of two fingers over the picture: radians of turn for a pixel, and how long after the last of it the turn is over, ms. */
const SHIFT_TURN = Math.PI / 520, SHIFT_REST = 180;
/** The place that the turn of a frieze's ring is told by: any will do (page-camera.js, turnFlat). */
const RING_MIDDLE = Object.freeze({ p: Object.freeze([0, 0, 1]) });
/** A run comes to a stop before a wall in about so long, ms. */
const BRAKES = 120;
/** And one that has gone past the inverted plane's comes back to it at this pace, ms (stepHome). */
const HOMING = 130;

const maxSoftStep = previous => Math.max(4, previous * 1.5);
/** How much of a step (sx, sy) is made in a picture that others take along by (bx, by): all of it, or as much as leaves the two together no longer than `most`, or than what those others do alone. */
const partBeside = (sx, sy, bx, by, most) => {
  const own = Math.hypot(sx, sy), along = (sx * bx + sy * by) / own, room = Math.max(0, most * most - bx * bx - by * by);
  return Math.min(1, (Math.sqrt(along * along + room) - along) / own);
};
/**
 * The step, px, that is as much shorter than the `last` as the next will be than it, if nothing more comes: of the finger's two filters the second has `left` px yet to go and the first `behind`,
 * and a frame plays out the part `a` of each. (Something of the way is left for the next in any case.)
 */
const evenStep = (a, last, left, behind) => Math.min(0.8 * left, (last + a * (left + a * behind)) / (2 + a));
const softLeadMs = (lag, vx, vy) => {
  if (!lag) return 0;
  const v2 = vx * vx + vy * vy;
  return v2 > 1e-9 ? Math.max(0, Math.min(80, (lag.x * vx + lag.y * vy) / v2)) : 0;
};
const twinStill = (first, end, da, s) => {
  const co = s * Math.cos(da), si = s * Math.sin(da), det = (1 - co) * (1 - co) + si * si;
  if (!(det > 1e-9)) return null;
  const bx = end.x - (co * first.x - si * first.y), by = end.y - (si * first.x + co * first.y);
  return [((1 - co) * bx - si * by) / det, (si * bx + (1 - co) * by) / det];
};

/** The fastest a slide runs on, px/ms. */
const RUN_MAX = 12;
/**
 * What two fingers that let go leave behind, from their trail `tr`: a slide { vx, vy }, a turn or a zoom about a place of
 * the canvas; null where there was too little of it. join has a turn and a zoom go about one place, where there is one.
 */
const createTwinRelease = (D, { getRect, getCx, getCy }) => {
  /** How far the canvas goes on from (x, y): to its furthest corner. */
  const reachFrom = (x, y) => { const rc = getRect(), W = rc.width || 2 * getCx(), H = rc.height || 2 * getCy(); return Math.max(Math.hypot(x, y), Math.hypot(W - x, y), Math.hypot(x, H - y), Math.hypot(W - x, H - y)); };
  const onCanvas = (rc, x, y) => {
    const W = rc.width || 2 * getCx(), H = rc.height || 2 * getCy();
    return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= W && (D.lockY || (y >= 0 && y <= H));
  };
  const far = (end, rc, fx, fy) => {
    const ux = (end.d / 2) * Math.cos(end.a), uy = (end.d / 2) * Math.sin(end.a);
    const mx = end.x - rc.left - fx, my = D.lockY ? 0 : end.y - rc.top - fy;
    return Math.max(Math.hypot(mx + ux, my + uy), Math.hypot(mx - ux, my - uy));
  };
  /** (x, y), where the picture stood still under the fingers, if it is a place of the picture on the canvas; else the middle between them at the end, if that is. */
  const centre = (rc, x, y, end) => {
    if (onCanvas(rc, x, y) && D.toPoint(x, y)) return [x, y];
    const ex = end.x - rc.left, ey = D.lockY ? getCy() : end.y - rc.top;
    return D.toPoint(ex, ey) ? [ex, ey] : null;
  };
  const slide = (tr) => {
    const w = twinWindow(tr, { now: performance.now(), lockY: D.lockY });
    if (!w || w.slid <= TWIN_SLIDES * Math.max(w.parted, w.arc)) return null;
    let vx = w.sx / w.dt, vy = w.sy / w.dt;
    const sp = Math.hypot(vx, vy);
    if (sp < RUN_MIN) return null;
    if (sp > RUN_MAX) { vx *= RUN_MAX / sp; vy *= RUN_MAX / sp; }
    return { vx, vy };
  };
  const spin = (tr) => {
    if (D.lockY) return null;
    const wv = twinRound(tr, { now: performance.now() });
    if (!wv || !(wv.arc >= TWIN_MIX * wv.parted)) return null;
    const w = wv.da / wv.dt;
    const k = 1 / (2 * Math.tan(wv.da / 2)), rc = getRect();
    const at = centre(rc, (wv.first.x + wv.end.x) / 2 - wv.sy * k - rc.left, (wv.first.y + wv.end.y) / 2 + wv.sx * k - rc.top, wv.end);
    if (!at) return null;
    const [cx, cy] = at, r = far(wv.end, rc, cx, cy);
    if (Math.abs(w) * r < RUN_MIN) return null;
    return { w: atMost(w, TURN_RUN_MAX), cx, cy, r, reach: reachFrom(cx, cy), first: wv.first, end: wv.end, da: wv.da };
  };
  const zoom = (tr) => {
    const wv = twinRound(tr, { now: performance.now(), lockY: D.lockY });
    if (!wv || !(wv.parted >= TWIN_MIX * wv.arc)) return null;
    const s = wv.end.d / wv.first.d;
    const z = Math.log(s) / wv.dt;
    if (!Number.isFinite(z) || !z) return null;
    const rc = getRect(), still = twinStill(wv.first, wv.end, 0, s);
    const at = centre(rc, (still ? still[0] : wv.end.x) - rc.left, D.lockY ? getCy() : (still ? still[1] : wv.end.y) - rc.top, wv.end);
    if (!at) return null;
    const [zx, zy] = at, zr = far(wv.end, rc, zx, zy);
    if (Math.abs(z) * zr < RUN_MIN) return null;
    return { z: atMost(z, ZOOM_RUN_MAX), zx, zy, zr, zreach: reachFrom(zx, zy), s };
  };
  const join = (spin, zoom) => {
    const c = twinStill(spin.first, spin.end, spin.da, zoom.s), rc = getRect();
    if (!c) return;
    const x = c[0] - rc.left, y = c[1] - rc.top;
    if (!onCanvas(rc, x, y) || !D.toPoint(x, y)) return;
    spin.cx = zoom.zx = x; spin.cy = zoom.zy = y; spin.reach = zoom.zreach = reachFrom(x, y);
  };
  return { slide, spin, zoom, join, reachFrom };
};

// Straight-swipe detector (`way`): straight trackpad swipes re-anchor bearings (`anew`) to eliminate
// rounding wiggle in H; curved rounds keep origin bearings so closed loops remain drift-free.
const WAY_PX = 160, WAY_HAIR = 1.5, WAY_REST = 1200, WAY_MOST = 400;
const createSwipeWay = (getRpx) => {
  const way = { steps: [], at: -1e9, straight: false, fresh: false };
  /** The fingers of a swipe go on by (dx, dy) px of the screen at the time t (ms). */
  way.goes = (dx, dy, t) => {
    const L = Math.hypot(dx, dy);
    if (!(L > 0)) return;
    if (t - way.at > WAY_REST) { way.steps.length = 0; way.fresh = true; }
    way.at = t;
    way.steps.push([dx, dy, L]);
    const need = Math.min(WAY_PX, Math.max(60, 0.4 * getRpx()));
    let len = 0, i = way.steps.length;
    while (i > 0 && len < need && way.steps.length - i < WAY_MOST) { i--; len += way.steps[i][2]; }
    if (i > 0) way.steps.splice(0, i);
    way.straight = false;
    if (len < need) return;
    // (the line from where that stretch begins to where it ends, and how far from it the stretch goes; a stretch
    // that turns back on itself has no such line)
    let X = 0, Y = 0;
    for (const q of way.steps) { X += q[0]; Y += q[1]; }
    const C = Math.hypot(X, Y);
    if (!(C > 0.5 * len)) return;
    let x = 0, y = 0, off = 0;
    for (const q of way.steps) { x += q[0]; y += q[1]; off = Math.max(off, Math.abs(x * Y - y * X) / C); }
    way.straight = off <= WAY_HAIR;
  };
  /** A hand that is no swipe moves the picture: the swipe that follows sets out afresh. */
  way.ends = () => { way.steps.length = 0; way.at = -1e9; way.straight = false; way.fresh = false; };
  return way;
};

// A single missed sample must not send an entire trackpad gesture through the
// much longer mouse filter. Identify a stepped stream by two successive gaps.
// Once moving, crossfade *new* deltas over 300 ms so the old filter can drain
// without a dip or surge. Each delta is counted exactly once, even on reversal.
const WHEEL_STEPPED_MIN_MS = 22, WHEEL_STEPPED_GAP_MS = 250;
const createSteppedShare = () => {
  let lastWheelEvAt = -1e9, lastRoute = '', gaps = 0, prevSlow = false, stepped = 0;
  const reset = () => { gaps = stepped = 0; lastWheelEvAt = -1e9; };
  const share = (when, route) => {
    const gap = when - lastWheelEvAt;
    if (route !== lastRoute || gap < 0 || gap > WHEEL_STEPPED_GAP_MS) {
      reset();
    } else if (gap > 0) {
      const slow = gap >= WHEEL_STEPPED_MIN_MS;
      gaps++;
      if (gaps >= 2 && slow === prevSlow) {
        const change = gaps === 2 ? 1 : gap / 300;
        stepped = slow ? Math.min(1, stepped + change) : Math.max(0, stepped - change);
      }
      prevSlow = slow;
    }
    lastRoute = route;
    lastWheelEvAt = when;
    return stepped;
  };
  return { share, reset };
};

// Discrete mouse wheel notches arrive 40-100 ms apart; a 3-stage C1 critically-damped
// filter bridges rapid notches or stepped trackpad bursts (inter-arrival >= 22 ms) into a
// continuous exponential glide without sawtooth jerks, while crisp trackpad gestures stay on 2-stage.
// (play(dt, step): `step` with what one frame of dt ms lets out, and with all of it once less than eps is left;
//  plus(d): d with all that is still to be let out)
const createNotchGlide = (tau, eps) => {
  let a = 0, b = 0, c = 0;
  const on = () => Math.abs(a) + Math.abs(b) + Math.abs(c) >= eps;
  return {
    on,
    add(d) { a += d; },
    clear() { a = b = c = 0; },
    plus: (d) => d + a + b + c,
    play(dt, step) {
      if (!(a || b || c)) return step;
      const k = 1 - Math.exp(-dt / tau);
      const m0 = a * k; a -= m0; b += m0;
      const m1 = b * k; b -= m1; c += m1;
      const s = c * k; c -= s; step += s;
      if (!on()) { step += a + b + c; a = b = c = 0; }
      return step;
    },
  };
};

const empty4 = (q) => { q.b0 = q.b1 = q.r0 = q.r1 = 0; };
const size4 = (q) => Math.abs(q.b0) + Math.abs(q.b1) + Math.abs(q.r0) + Math.abs(q.r1);
// (least(): so little of what was held back is made at once, in the unit of what is pushed)
const createBurstBuffer = (minStallMs, least = () => 1e-6) => {
  const pend = { b0: 0, b1: 0, r0: 0, r1: 0, count: 0, minT: Infinity, maxT: -Infinity, has: false };
  const carry = { b0: 0, b1: 0, r0: 0, r1: 0, left: 0 };
  let evAt = -1e9, recvAt = -1e9, burstGap = 0, idleFrames = 0;
  const emptyPend = () => {
    empty4(pend);
    pend.count = 0; pend.minT = Infinity; pend.maxT = -Infinity; pend.has = false;
    burstGap = 0; idleFrames = 0;
  };
  const reset = () => { emptyPend(); empty4(carry); carry.left = 0; };
  const hardReset = () => { reset(); evAt = -1e9; recvAt = -1e9; };
  const push = (b0, b1, r0, r1, evT, recvT) => {
    const evGap = (evAt > -1e8 && evT >= evAt) ? evT - evAt : 0;
    const recvGap = (recvAt > -1e8 && recvT >= recvAt) ? recvT - recvAt : 0;
    if (evAt <= -1e8 || evGap >= 120 || recvGap >= 120) {
      burstGap = 0; idleFrames = 0;
    } else {
      const g = Math.max(evGap, recvGap);
      if (g > 0) burstGap = Math.max(burstGap, g);
    }
    evAt = evT; recvAt = recvT;
    pend.b0 += b0; pend.b1 += b1; pend.r0 += r0; pend.r1 += r1;
    pend.count += 1;
    if (evT < pend.minT) pend.minT = evT;
    if (evT > pend.maxT) pend.maxT = evT;
    pend.has = true;
  };
  const hasCarry = () => carry.left > 0 || size4(carry) > 1e-3 * least();
  const take = (nomDt) => {
    const carried = hasCarry();
    if (!pend.has && !carried) { idleFrames += 1; return null; }
    if (!pend.has) {
      const f = carry.left > 1 ? 1 / carry.left : 1;
      const b0 = carry.b0 * f, b1 = carry.b1 * f, r0 = carry.r0 * f, r1 = carry.r1 * f;
      carry.b0 -= b0; carry.b1 -= b1; carry.r0 -= r0; carry.r1 -= r1;
      carry.left = carry.left > 1 ? carry.left - 1 : 0;
      if (carry.left === 0) empty4(carry);
      idleFrames = 0;
      return { b0, b1, r0, r1 };
    }
    const batchSpan = pend.count > 1 ? Math.max(0, pend.maxT - pend.minT) : 0;
    const idleGap = (idleFrames > 0 && idleFrames * nomDt < 120) ? idleFrames * nomDt : 0;
    const stall = Math.max(burstGap, batchSpan, idleGap);
    let b0, b1, r0, r1;
    if (stall >= Math.max(minStallMs, 1.75 * nomDt) && stall < 120) {
      const k = Math.min(5, Math.max(2, Math.round(stall / nomDt)));
      const totB0 = carry.b0 + pend.b0, totB1 = carry.b1 + pend.b1;
      const totR0 = carry.r0 + pend.r0, totR1 = carry.r1 + pend.r1;
      b0 = totB0 / k; b1 = totB1 / k; r0 = totR0 / k; r1 = totR1 / k;
      carry.b0 = totB0 - b0; carry.b1 = totB1 - b1;
      carry.r0 = totR0 - r0; carry.r1 = totR1 - r1;
      carry.left = k - 1;
    } else {
      // Normal cadence resumed: deliver new input immediately and bleed any prior burst carry smoothly to zero lag.
      const bleed = !carried ? 1
        : (size4(carry) < least()) ? 1
        : (carry.b0 * pend.b0 + carry.b1 * pend.b1 + carry.r0 * pend.r0 + carry.r1 * pend.r1 < 0) ? 1
        : 0.15;
      const cb0 = carry.b0 * bleed, cb1 = carry.b1 * bleed, cr0 = carry.r0 * bleed, cr1 = carry.r1 * bleed;
      carry.b0 -= cb0; carry.b1 -= cb1; carry.r0 -= cr0; carry.r1 -= cr1;
      carry.left = size4(carry) > least() ? Math.max(1, carry.left - 1) : 0;
      if (carry.left === 0) empty4(carry);
      b0 = pend.b0 + cb0; b1 = pend.b1 + cb1; r0 = pend.r0 + cr0; r1 = pend.r1 + cr1;
    }
    emptyPend();
    return { b0, b1, r0, r1 };
  };
  const drainAll = () => {
    const out = { b0: carry.b0 + pend.b0, b1: carry.b1 + pend.b1, r0: carry.r0 + pend.r0, r1: carry.r1 + pend.r1 };
    reset();
    return out;
  };
  const active = () => pend.has || hasCarry();
  return { push, take, drainAll, active, reset, hardReset };
};

/**
 * Wire pointer, wheel, inertia, two-finger pinch/rotate, and Safari gesture listeners onto `canvas` and `D`.
 * Preserves `createDisc(...)`'s external API verbatim.
 */
export function attachPatternGestures(
  canvas,
  D,
  { getRect, getWheelRect, invalidateRect, getRpx, getCx, getCy, geom, sphereGeom = null, euclidGeom = null, scaleAt, isElsewhere = () => false },
  {
    onTap = () => {},
    onPan = () => {},
    onPanEnd = () => {},
    onMotion = () => {},
    onTurn = () => {},
    onZoom = () => {},
    onPlace = () => null,
    turnStops = () => null,
    levels = { isOn: () => false, step: () => false },
    isWheelZoomKey = () => false,
    isPainting = () => false,
    onPaintStart = () => {},
    onPaintMove = () => {},
    onPaintEnd = () => {},
  } = {},
) {
  // ---- taps, drags, inertia & two-finger touch
  // Hyperbolic mouse drags send frame-coalesced (from, to) through straightStep so closed loops avoid rotation drift;
  // touch/mouse release decays via RUN_TAU = 500 ms with a soft landing on every chart.
  const {
    onBand, onStrip, onRing, ofTube, ringNow, deepNow, deepPx, radialNow, activeChart, getSphereGeom, getEuclidGeom, bentGeom, ringMid, planePx, spherePx, ownBall, holdAt,
    local, bandAt, coordAt, edgePoint, stepCoord, distCoord, lerpCoord,
    roundBy, ringTangentW, stepAnchoredHyp, stepAnchoredS2, stepAnchoredProj, slideBy,
  } = createHandChart(D, { getRect, getRpx, getCx, getCy, geom, sphereGeom, euclidGeom }, onPan);
  const letGo = createTwinRelease(D, { getRect, getCx, getCy }), { reachFrom } = letGo;
  if (D.lockY === undefined) D.lockY = false;
  const calm = calmMotion();
  const pts = new Map();
  let contactSeq = 0, wheelInput = 0;
  let foundFar = 0;                       // (how far out the last stroke found the inverted plane's infinity: homeFrom)
  let moved = 0, last = null, pend = null, trail = [], run = null, caught = false;
  let mouseSeenInside = false, mouseOutPt = null;
  let twin = null, many = false;
  // (two taps on one place: takesBack undoes what the first of them has done, and tapFrom is how near the picture was as the second came)
  const taps = createTaps();
  let takesBack = null, tapFrom = 0;
  const TWIN_SYNC_MS = 22, TWIN_PARTNER_MS = 50, LATE = 0.7;
  const twinPend = { dx: 0, dy: 0, turn: 0, dLogZ: 0, x0: 0, y0: 0, mx: 0, my: 0, has: false };
  const twinCarry = { dx: 0, dy: 0, turn: 0, dLogZ: 0, x: 0, y: 0, left: 0 };
  let twinPairAt = -1e9, twinGapMs = 0, twinBurstGap = 0, twinStepPrev = 0;
  const emptyTwinPend = () => { twinPend.dx = twinPend.dy = twinPend.turn = twinPend.dLogZ = 0; twinPend.has = false; };
  const emptyTwinCarry = () => { twinCarry.dx = twinCarry.dy = twinCarry.turn = twinCarry.dLogZ = 0; twinCarry.left = 0; };
  const resetTwinCadence = () => {
    emptyTwinPend(); emptyTwinCarry();
    twinPairAt = -1e9; twinGapMs = 0; twinBurstGap = 0; twinStepPrev = 0;
  };
  const makeTwin = (ids) => ({
    ids,
    was: ids.map((id) => [pts.get(id).x, pts.get(id).y]),
    mask: 0,
    moveAt: [-1e9, -1e9],
    firstAt: 0,
    solo: 0,
    went: null,
    tracker: createTwinTracker(),
    get trail() { return this.tracker.trail; },
  });
  let twinGo = null, justMade = null;                                      // (justMade: what two fingers did since the last frame, made as one of them let go)
  let handWas = null;
  const handOf = (q) => { const r = getRect(); return { x: q.x - r.left, y: q.y - r.top, r: 0, soft: !!q.soft }; };
  const place = createPlaceHand(), round = createTurnHand();
  // (is it on another stage that shows the picture, that hand? What stands upright is shown there then: page-open-hand.js)
  let roundElsewhere = false;
  const handNow = () => {
    if (place.held()) { const [x, y] = place.at(); return handOf({ x, y }); }
    if (twin) {
      const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
      if (a && b) { const r = getRect(); return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top, r: Math.hypot(b.x - a.x, b.y - a.y) / 2 }; }
    }
    if (pts.size === 1) { const q = pts.values().next().value; if (!q.painting) return handOf(q); }
    return null;
  };
  // Pairs wait until both fingers update (release.js createTwinTracker) before stamping trail, avoiding half-step speed inflation.
  const twinMark = (id) => {
    const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
    if (!a || !b) return;
    twin.tracker.mark(a.x, a.y, b.x, b.y, performance.now(), id);
  };
  const HOLD_MS = 80;
  let heldAt = -1e9;
  const SWIPE_STEER_PX = 52, SWIPE_COH_PX = 35, SWIPE_GAP_MS = 250, SWIPE_DECAY_PX = 120;
  let swipeSeq = 0;
  const swipeTrack = { seq: 0, kind: 'none', netX: 0, netY: 0, dirX: 0, dirY: 0, px: 0, dir: null, steering: false, at: -1e9 };
  /** A swipe that a wall has refused, which way it went (x to the right, y up), and until when what comes that way in one stream with it, or less than 60 degrees aside, is taken for its coast, ms: a system plays one on for about so long. */
  const PLAYS_ON = 1000;
  let walled = null;
  const clearSwipeTrack = () => {
    swipeTrack.kind = 'none'; swipeTrack.netX = 0; swipeTrack.netY = 0;
    swipeTrack.dirX = 0; swipeTrack.dirY = 0; swipeTrack.px = 0;
    swipeTrack.dir = null; swipeTrack.steering = false; swipeTrack.at = -1e9;
  };
  const recordFlingSwipe = (vx, vy, at = performance.now(), lastX = getCx(), lastY = getCy()) => {
    let mx = vx, my = D.lockY ? 0 : -vy;
    if (onRing()) {
      const Ge = ringNow();
      const w = ringTangentW(lastX, lastY, vx, vy, Ge);
      mx = w * ringMid(Ge);
      my = 0;
    }
    const sp = Math.hypot(mx, my);
    if (!(sp > 1e-6)) return;
    const farPx = sp * RUN_TAU;
    swipeTrack.seq = ++swipeSeq;
    swipeTrack.kind = 'fling';
    swipeTrack.netX = (mx / sp) * farPx;
    swipeTrack.netY = (my / sp) * farPx;
    swipeTrack.dirX = mx / sp;
    swipeTrack.dirY = my / sp;
    swipeTrack.px = farPx;
    swipeTrack.dir = [mx / sp, my / sp];
    swipeTrack.steering = farPx >= SWIPE_STEER_PX * 0.75;
    swipeTrack.at = at;
  };
  const way = createSwipeWay(getRpx), wayGoes = way.goes, wayEnds = way.ends;
  const DRAG_TAU = 22, DRAG_EPS = 1e-4;
  /**
   * A mouse's drag has come to where the mouse is when so many px are left of the way. The steps to there get shorter, and the last of them are too short to be exposed: so the picture that stays under a hand that holds still is a sharp one, and the page
   * waits for no rest. (On a ball that is many times as large as the picture it was over at 0.4 px until Wed 30 Dec 2026: all that a slow drag had left was made in one step, and its smear stood for two pictures and then went at a stroke, on the
   * inverted plane, and on Riemann's sphere from some twelve times on)
   */
  const DRAG_LEFT_PX = 0.04;
  /** The picture is told in another frame of its deep camera (page-camera.js, applyDeepShift): S from the old one to the new. What a mouse holds, and how far it has yet to go, is told in that one too; or let go of (null), and the mouse's next move takes hold where it is. */
  D.reframe = (S) => {
    round.anew();
    if (!S) { last = pend = null; resetHardDrag(); if (run) run.behind = null; return; }
    const told = (z) => (z ? toDisc(apply(S, fromDisc(z[0], z[1]))) : z);
    if (last) last.z = told(last.z);
    for (const way of [pend, run?.behind]) if (way) { way.from = told(way.from); way.to = told(way.to); }
  };
  /** A least step in the chart's own unit, `eps`, and no more than `px` of the screen: on Riemann's sphere, a thousand times nearer, a ten-thousandth of its radius is 50. */
  const leastStep = (eps, px) => (D.kind === 'E' && asBall(D.euclidChart) ? Math.min(eps, px / getRpx()) : eps);
  let dragPrev = 0, dragFresh = false, dragMissed = 0;
  const resetHardDrag = () => { dragPrev = 0; dragFresh = false; dragMissed = 0; };
  /** A mouse has the picture go from one place to another: played out by stepHardDrag. */
  const dragBy = (step) => { pend = step; dragFresh = true; dragMissed = 0; onMotion(); };
  const flush = () => { if (!pend) { resetHardDrag(); return false; } const p = pend; pend = null; resetHardDrag(); wayEnds(); onPan(p.from, p.to); return true; };
  // On another stage (disc.js, seenAs) the picture grows, or goes, by itself while a mouse holds it, as the copies of an open tile come; and so it does anywhere for as long as two taps bring it nearer. So what the mouse has still to go is
  // kept there in px of the pane, `px`, and told in the picture as it is now: told in the one before, a mouse that hardly moved took the plane along with it, up to 10 px a picture.
  const growsAlone = () => isElsewhere() || zTap.isOn();
  /** The place of the picture that a hand at (x, y) has hold of. A ring goes round under a hand that is in its hole too, or beside it, where there is nothing of the pattern. */
  const heldAtPx = (x, y) => D.toPoint(x, y) || (onRing() ? RING_MIDDLE : null);
  const placeNow = ([x, y]) => { const at = heldAtPx(x, y); return at && coordAt(at, x, y); };
  const retell = (way = pend) => {
    if (!way?.px || !growsAlone()) return;
    const from = placeNow(way.px[0]), to = placeNow(way.px[1]);
    if (from && to) Object.assign(way, { from, to: D.lockY ? [to[0], from[1]] : onRing() ? [from[0] + roundBy(...way.px[0], ...way.px[1]), 0] : to });
  };
  /** The picture goes a part f of the way that a mouse has it go (pend, or what was left of that as it let go). */
  const makePart = (way, f) => {
    const { from } = way, mid = way.from = lerpCoord(from, way.to, f);
    // (in Klein's disc a part of the way is not that part of its px. A half-plane and the band are told by px of their own)
    if (way.px) { const [a, b] = way.px; way.px = [(D.kind === 'H' && !straightRim(D.chart) && !onBand() && !onRing() && D.toScreen(fromDisc(...mid))) || a.map((v, i) => v + f * (b[i] - v)), b]; }
    wayEnds();
    onPan(from, mid, false, false, 'drag');
  };
  const stepHardDrag = (now, dtOverrideMs = NaN) => {
    if (!pend) { resetHardDrag(); return false; }
    retell();
    const dt = clock.since(now, dragPrev, dtOverrideMs, 16.6667);
    dragPrev = now;
    const least = leastStep(DRAG_EPS, DRAG_LEFT_PX);
    if (!(distCoord(pend.from, pend.to) >= least)) return flush();
    let f = 1 - Math.exp(-dt / DRAG_TAU);
    if (dragFresh) {
      dragFresh = false;
      dragMissed = 0;
    } else {
      dragMissed += 1;
      if (dragMissed >= 3) return flush();
      f = Math.min(0.82, 1.45 * f);
    }
    makePart(pend, f);
    if (distCoord(pend.from, pend.to) < least) flush();
    return true;
  };
  /** A turn by `a` about what a hand is on, or about the picture's middle in a radial view. (Riemann's sphere is told the place of the ball, as a slide is.) */
  const turnOn = (at, a, held = false) => { const on = (radialNow() && D.toPoint(getCx(), getCy())) || at; onTurn(on.s2 || on.p, a, held); };
  /** The hand at (x, y) turns the picture by `a` about `at`, now. */
  const handTurns = (x, y, at, a) => { run = null; clearSwipeTrack(); wayEnds(); handWas = { x, y, r: 0 }; turnOn(at, a); };
  /** What the fingers have painted since the page opened: strokes begun, moves of a stroke handed on, taps (for the checks). */
  const painted = { strokes: 0, moves: 0, taps: 0 };
  D.painted = () => ({ ...painted });
  const capture = (ev) => { try { (ev.target && ev.target.setPointerCapture ? ev.target : canvas).setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the hand works without */ } };
  /**
   * A press with Alt, or a third finger beside two, takes the whole picture along in its pane (place-hand.js), and nothing else comes of it: no stroke of paint, no choice, no turn. What the picture was doing under
   * a hand ends as it is (but what was still to come of the hand's way comes); and while it is held so, every pointer more is one more of that hand, till the last is up. → was it one? (Never over a bad surface's diagram, which no hand moves.)
   */
  const takesPlace = (ev) => {
    if (D.kind === 'B') return false;
    const theirs = [...pts].filter(([, q]) => !q.painting);
    if (!place.held()) {
      if (!asksForPlace(ev) && !(ev.pointerType === 'touch' && theirs.filter(([, q]) => q.touch).length === 2)) return false;
      invalidateRect();
      // (as far as the two slid it, it goes on with the three. A strip went along its line alone, and a ring did not go their way at all. And where their moves come farther apart than the pictures it sets off as from a stand: this hand parts none of its moves, and went by 12 px and by none in turns)
      const slid = twin && !onRing() && twinGapMs < 1.45 * nominalFrameMs(16.6667) ? (wentAlong(twin.ids[0]) + wentAlong(twin.ids[1])) / 2 : 0, goes = [slid, D.lockY ? 0 : slid];
      if (twin) stepTwin(performance.now(), NaN, true);
      flush(); flushSoftDrag(); isGone();
      run = null; twin = null; twinGo = null; round.drop(); last = null; trail = [];
      clearPan(); resetTwinCadence(); clearSwipeTrack();
      if (turning) clearTurn();
      for (const [pointerId, q] of theirs) { place.take({ pointerId, clientX: q.x, clientY: q.y, pointerType: 'touch' }, goes); pts.delete(pointerId); }
    }
    capture(ev);
    place.take(ev);
    heldAt = performance.now(); onMotion();
    return true;
  };
  const down = (ev) => {
    if (takesPlace(ev)) return;
    if (D.kind === 'B' && ev.pointerType !== 'touch') return;
    // Where the page paints (the Fluid print's Draw), ONE finger draws, and two do what two do everywhere else: they
    // hold the picture between them, slide it and turn it (his note, Thu 3 Dec 2026, 23:38: "in the [Poincaré] disk,
    // I'm drawing with one finger. I can use two fingers to pan"). Until then every finger that came down drew a
    // stroke of its own, and only the Pan switch (or a trackpad) moved the picture under the paint. The finger that
    // came down first has drawn what it has drawn: its stroke ends where the second finger found it, as no tap, and
    // neither draws again until both are lifted (the one that is left when the other lifts slides the picture on, as
    // it does with any print). A pencil goes on drawing whatever a finger does, and so does a mouse.
    const sliding = pts.size > 0 && [...pts.values()].some((q) => !q.painting);   // (fingers that already hold the picture: one more is theirs)
    if (D.kind !== 'B' && isPainting() && !sliding && !(ev.pointerType === 'mouse' && ev.button !== 0)) {
      const only = pts.size === 1 ? pts.entries().next().value : null;
      if (ev.pointerType === 'touch' && only && only[1].painting && only[1].touch) {
        onPaintEnd(only[0], false, null, 0, null);
        pts.set(only[0], { x: only[1].x, y: only[1].y, soft: true, touch: true });
        moved = 0; pend = null; invalidateRect(); caught = false;
      } else {
        const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen';
        capture(ev);
        if (pts.size === 0) invalidateRect();
        // (keep any ongoing Play or coast running while painting so a held pen paints a continuous trail over the moving surface)
        const [x, y] = local(ev);
        const lastAt = D.toPoint(x, y);
        pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, touch: ev.pointerType === 'touch', pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY, painting: true, moved: 0, lastAt });
        painted.strokes++;
        onPaintStart(lastAt, ev.pointerId, [x, y], ev.timeStamp, ev);
        return;
      }
    }
    // (in a radial view a mouse's drag goes the soft way too: that way is told in px, which the middle's step is made of. And so it does on a ball that draws back as it turns, and may be gone from under the mouse then)
    const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen' || radialNow() || ownBall() > 0, busy = !!run || wheeling || softPos.active;
    const Ge = bentGeom();
    const originScale = D.kind === 'H'
      ? geom().originScale
      : D.kind === 'S'
      ? (isSheetChart(D.sphereChart) ? getSphereGeom().S : getSphereGeom().originScale)
      : Ge ? Ge.originScale : D.scaleE;
    const panLeft = Math.hypot(rem[0], rem[1]) + Math.hypot(lead[0], lead[1])
      + Math.hypot(wm0x, wm0y) + Math.hypot(wm1x, wm1y) + Math.hypot(wm2x, wm2y);
    const softLeft = softPos.active ? Math.hypot(softPos.rx + softPos.lx, softPos.ry + softPos.ly) : 0;
    const fast = (run ? (run.turn ? Math.max(Math.abs(run.w) * run.r, Math.abs(run.z) * run.zr) : Math.hypot(run.vx, run.vy)) : 0) > CATCH_SPEED || panLeft * originScale > CATCH_LEFT || softLeft > CATCH_LEFT;
    const ends = (!!run || softPos.active) && !wheeling;
    const wall = pts.size ? null : wallNow();
    if (wall?.at) foundFar = run?.home?.to ?? Math.hypot(...wall.at);
    if (busy) {
      run = null;
      clearPan();
      if (!pts.size) { resetSoftDrag(); if (ends) onPanEnd(); }
    }
    if (turning) clearTurn();
    capture(ev);
    contactSeq++;
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, touch: ev.pointerType === 'touch', pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY, since: stampOf(ev) });
    if (pts.size === 1) {
      moved = 0; pend = null; resetHardDrag(); resetSoftDrag(); resetTwinCadence(); invalidateRect(); caught = busy && fast; many = false; twin = null; twinGo = null; round.drop();
      clearSwipeTrack();
      const [x, y] = local(ev), t = performance.now(), at = heldAtPx(x, y);
      // (a strip and the band lie level, whoever turns them. A ring goes round under any drag, and by this hand it has the stops)
      if (asksForTurn(ev) && !D.lockY && !onBand()) {
        const mid = turnMiddle();
        roundElsewhere = isElsewhere(); round.take(ev, [x, y], mid, () => turnStops(...mid), onRing() ? roundBy : null);
        last = null; mouseSeenInside = false; mouseOutPt = null; trail = [];
        heldAt = t; onMotion();
        return;
      }
      if (soft) {
        // Touch and pen track the grabbed point under the pointer through a smoothed screen coordinate (n-1214-152434).
        last = null; mouseSeenInside = false; mouseOutPt = null;
        initSoftPos(x, y);
        softPos.close = ev.pointerType === 'mouse' && ownBall() > 0;
        trail = [{ x, y, t, s: stampOf(ev), z: at ? coordAt(at, x, y) : null, p: at ? at.p : null }];
      } else {
        last = at ? { z: coordAt(at, x, y), p: at.p, x, y } : null;
        mouseSeenInside = !!at;
        mouseOutPt = at ? null : { x, y };
        trail = last ? [{ x, y, t, s: stampOf(ev), z: last.z, p: last.p }] : [];
      }
      heldAt = t; onMotion();
    } else {
      // (a second finger: the two hold the picture between them, twin above. A third takes the whole of it along, takesPlace.
      // A mouse or a pencil with a finger: nothing moves until one alone is left.)
      // What the picture has still to go of the first one's way comes with the next pictures, beside what the two do: a finger's two filters hold back some two steps of it. (Made at once as the second came down it was a hop: 48 px in a picture where the finger went 16, and 110 out
      // on a disc. Until Wed 30 Dec 2026)
      round.drop();
      flushSoftDrag(); isGone(); last = null; trail = []; many = true;
      if (pts.size === 2 && [...pts.values()].every((q) => q.soft && !q.painting)) { resetTwinCadence(); twin = makeTwin([...pts.keys()]); twinGo = null; twinMark(); const { x, y } = handNow(); takeHold(x, y); heldAt = performance.now(); onMotion(); }
    }
  };
  const move = (ev) => {
    if (place.has(ev)) { place.goes(ev); heldAt = performance.now(); onMotion(); return; }
    const p = pts.get(ev.pointerId);
    if (!p) return;
    const ddx = ev.clientX - p.x, ddy = ev.clientY - p.y;
    // (a pen's tip trembles on the glass where a finger's touch stands still: its way is how far it is from where it
    // came down, not how far it has gone, so that a tap of the pen is a tap. His note of Sat 5 Dec 2026, 23:25: "the
    // pen on an iPad should behave ... largely like the finger")
    const off = p.pen ? Math.abs(ev.clientX - p.x0) + Math.abs(ev.clientY - p.y0) : 0;
    if (p.painting) {
      if (p.pen) p.moved = Math.max(p.moved, off); else p.moved += Math.abs(ddx) + Math.abs(ddy);
      p.x = ev.clientX; p.y = ev.clientY;
      const [x, y] = local(ev), at = D.toPoint(x, y);
      if (p.lastAt && at) { painted.moves++; onPaintMove(p.lastAt, at, ev.pointerId, [x, y], ev.timeStamp, ev); }
      p.lastAt = at;
      return;
    }
    if (p.pen && pts.size === 1) moved = Math.max(moved, off); else moved += Math.abs(ddx) + Math.abs(ddy);
    p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size !== 1) {
      last = null;
      if (twin && twin.ids.includes(ev.pointerId)) {
        const idx = twin.ids[0] === ev.pointerId ? 0 : 1;
        const bit = 1 << idx;
        const t = performance.now();
        if (!twin.mask) twin.firstAt = t;
        else if ((twin.mask & bit) && !(twin.mask & (3 ^ bit))) twin.solo++;
        twin.mask |= bit;
        twin.moveAt[idx] = t;
        twinMark(ev.pointerId);
        if (twin.mask === 3) queueTwinPair(t);
        heldAt = t; onMotion();
      }
      return;
    }
    if (D.kind === 'B') return;
    if (moved <= 5) return;
    if (round.has(ev)) { round.goes(local(ev)); heldAt = performance.now(); onMotion(); return; }
    if (p.soft) {
      const [x, y] = local(ev), at = heldAtPx(x, y), t = performance.now();
      heldAt = t;
      const ty = D.lockY && trail.length ? trail[0].y : y;
      trail.push({ x, y: ty, t, s: stampOf(ev), z: at ? coordAt(at, x, y) : null, p: at ? at.p : null });
      trimTrail(trail, t, 120);
      // Keep the queued target anchored to exact local CSS pointer coordinates so tap-tolerance release,
      // 2->1 transitions, and rim crossings never accumulate drift.
      const queuedX = softPos.x + softPos.rx + softPos.lx + softPend.dx + softCarry.dx;
      const queuedY = softPos.y + softPos.ry + softPos.ly + softPend.dy + softCarry.dy;
      const dx = x - queuedX, dy = D.lockY ? 0 : y - queuedY;
      queueSoftDrag(dx, dy, t);
      return;
    }
    const [x, y] = local(ev), at = heldAtPx(x, y), now = at ? { z: coordAt(at, x, y), p: at.p, x, y } : null, t = performance.now();
    // (the picture grows, or goes, by itself: the pointer's last px is another place of it by now, and what a mouse held slips under it as under a finger, and does not leap back)
    const here = !!last && growsAlone();
    if (here) { last.z = placeNow([last.x, last.y]) ?? last.z; retell(); }
    // (the moves of one frame are made as one, in D.step: a pointer that exits/re-enters across a chart rim
    // clips symmetrically to the boundary so round trips keep 0 px slip, while starting outside does not jump)
    if (last && now) {
      if (onRing()) now.z = [last.z[0] + roundBy(last.x, last.y, x, y), 0];
      heldAt = t;
      const zFrom = pend ? pend.from : last.z;
      const zNow = D.lockY ? [now.z[0], zFrom[1]] : now.z;
      const ty = D.lockY && trail.length ? trail[0].y : y;
      trail.push({ x, y: ty, t, s: stampOf(ev), z: zNow, p: now.p });
      trimTrail(trail, t, 120);
      mouseSeenInside = true;
      mouseOutPt = null;
      dragBy({ from: zFrom, to: zNow, px: here ? [pend?.px?.[0] ?? [last.x, last.y], [x, y]] : null });
    } else if (last && !now) {
      const edge = edgePoint(last.x, last.y, x, y, true);
      if (edge) {
        const zFrom = pend ? pend.from : last.z;
        const sc = stepCoord(null, last.x, last.y, edge.at, edge.x, edge.y, zFrom);
        if (sc) dragBy({ from: zFrom, to: sc.to });
      }
      mouseOutPt = { x, y };
    } else if (now) {
      if (mouseSeenInside && mouseOutPt) {
        const edge = edgePoint(mouseOutPt.x, mouseOutPt.y, x, y, false);
        if (edge) {
          flush();
          const sc = stepCoord(edge.at, edge.x, edge.y, at, x, y);
          if (sc) {
            if (onRing()) now.z = sc.to;
            dragBy(sc);
          }
        }
      }
      heldAt = t;
      trail = [{ x, y, t, s: stampOf(ev), z: now.z, p: now.p }];
      mouseSeenInside = true;
      mouseOutPt = null;
    } else {
      mouseOutPt = { x, y };
    }
    last = now;
  };
  const resolveReleaseAnchor = (end, isSoft) => {
    const pick = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return heldAtPx(x, y) ? [x, y] : null;
    };
    if (isSoft && softPos.has) {
      const hit = pick(softPos.x, softPos.y);
      if (hit) return hit;
    }
    const endHit = pick(end.x, end.y);
    if (endHit) return endHit;
    for (let i = trail.length - 1; i >= 0; i--) {
      const pt = trail[i];
      if (!pt.p) continue;
      const hit = pick(pt.x, pt.y);
      if (hit) return hit;
    }
    return [NaN, NaN];
  };
  /** Which hand that is, for the meters. (A mouse goes the fingers' way in a radial view and on a ball that draws back, and is no finger) */
  const sourceOf = (p) => (p.pen ? 'pen' : p.touch ? 'touch' : 'mouse');
  /**
   * A pointer lets go while it moves: the picture runs on. True if it does. `up`: the letting go's own time.
   * All the times here are the events' own (`s`), not the times the page came to hear of them.
   */
  const fling = (up, carry = null, isPen = false, softLag = null, isSoft = false, releaseSource = 'mouse') => {
    // (the speed it sets out with, by the 3D views' rule, with the peak of an accelerating whip so that a slower approach
    // does not dilute it: release.js)
    const fv = flingVelocity(trail, up, { isPen, min: RUN_MIN, lockY: D.lockY, tailPeak: true });
    if (!fv) return false;
    const { first, end, dt } = fv;
    let { vx, vy } = fv;
    const s = fv.speed;
    if (calm) {
      recordFlingSwipe(vx, vy, Number.isFinite(up) ? up : performance.now(), end.x, end.y);
      return false;
    }
    if (s > RUN_MAX) { vx *= RUN_MAX / s; vy *= RUN_MAX / s; }
    const [lastX, lastY] = resolveReleaseAnchor(end, isSoft);
    // A mouse is ahead of the picture as it lets go, by its last move and by what the drag's filter has kept back. The picture goes that way first, as fast as the drag went, and runs on from where the pointer
    // was. (Made at once it came on top of a frame's own step: 38 px where the hand went 20, until Fri 25 Dec 2026)
    const span = carry ? distCoord(first.z, end.z) : 0;
    const behind = carry && { ...carry, ms: span > leastStep(DRAG_EPS, 0.4) ? Math.min(80, dt * distCoord(carry.from, carry.to) / span) : 0 };
    const leadMs = softLeadMs(softLag, vx, vy);
    // Keep the last displayed step across the reset of the drag filter.
    // The first picture after a lift uses the same limit as a held stroke.
    const releaseStep = isSoft && !many && softPos.active ? softPos.prevMag : 0;
    const fresh = !!(isSoft && softPos.fresh);
    run = { vx, vy, prev: 0, lastX, lastY, behind, leadMs, releaseStep, anew: fresh, releaseSource };
    recordFlingSwipe(vx, vy, Number.isFinite(up) ? up : performance.now(), Number.isFinite(lastX) ? lastX : getCx(), Number.isFinite(lastY) ? lastY : getCy());
    // (D.hand: the run is led from where the finger let go, whole; what was still to be played of the finger's own
    // way goes with it)
    if (handWas && handWas.soft) handWas = { x: handWas.x, y: handWas.y, r: handWas.r };
    onMotion();
    return true;
  };
  /** What two fingers leave a ring as they let go: it goes on round as both had it go (hand-chart.js, ringTangentW). A turn about its middle, whose speed is told R px beside that. */
  const roundOf = (trail) => {
    const q = twinWindow(trail, { now: performance.now() });
    if (!q) return null;
    const { left, top } = getRect(), Ge = ringNow(), R = ringMid(Ge), { first, end, dt } = q;
    const w = ringTangentW((first.x + end.x) / 2 - left, (first.y + end.y) / 2 - top, q.sx, q.sy, Ge, (first.d + end.d) / 4, q.da) / dt, v = Math.abs(w) * R;
    return v < RUN_MIN || v * dt < TWIN_MIX * q.parted ? null : { w: atMost(w, RUN_MAX / R), cx: getCx() + R, cy: getCy(), r: R, reach: R };
  };
  /**
   * The pointer p has come up where it went down. The second time on one place is no tap of its own: the picture comes nearer there, what the first tap has chosen, or let go of, is as it was, and a turn that it has begun goes back (two-taps.js). The first may have caught a
   * picture that ran on, which is all that it did.
   */
  // (only the main button's: a right click asks for what stands under it, page-places.js, installRightClick; on a Mac the
  // main button with Control is one)
  const tap = (ev, p) => {
    if (ev.pointerType === 'mouse' && (ev.button > 0 || ev.ctrlKey)) return;
    const [x, y] = local(ev), again = taps.isSecond({ type: ev.pointerType, x: ev.clientX, y: ev.clientY, at: stampOf(ev), held: stampOf(ev) - p.since }), back = takesBack;
    takesBack = null;
    if (again) { back?.(); tapFrom = D.zoom; queueZoom(NEARER, ...zoomsAbout(x, y), 0, 'tap'); return; }
    if (caught) return;
    const at = D.toPoint(x, y) || (D.toRimPoint && D.toRimPoint(x, y));
    if (at) takesBack = onTap(at.p, 1 / scaleAt(at.p)) ?? null;
  };
  const up = (ev) => {
    if (place.has(ev)) { place.lifts(ev); if (place.moving()) onMotion(); else if (!place.held()) onPanEnd(); return; }
    const p = pts.get(ev.pointerId), lifted = ev.type === 'pointerup', ofPair = p && !p.painting && twin && twin.ids.includes(ev.pointerId);
    // (one of two fingers lets go: what the two did since the last frame is made first, while both are still known.
    // It was asked for after the finger was forgotten, and so was never made: the picture ended a frame's worth of
    // the fingers' way short of them, and a turn or a zoom as much)
    if (ofPair) stepTwin(performance.now(), NaN, true);
    // (where the hand is as it lets go, for D.hand: the pair while both are still known, this finger alone)
    const pairHand = ofPair ? handNow() : null, along = ofPair ? wentAlong(ev.pointerId) : 0;
    const lone = p && !p.painting ? handOf(p) : null;
    pts.delete(ev.pointerId);
    if (!p) return;
    if (p.painting) {
      const [x, y] = local(ev), at = D.toPoint(x, y), tapped = p.moved <= 5 && lifted;
      if (tapped && at) painted.taps++;
      onPaintEnd(ev.pointerId, tapped, at, at ? 1 / scaleAt(at.p) : 0, [x, y], ev);
      return;
    }
    if (many || moved > 5 || !lifted) taps.forget();
    // (what a mouse alone has still to go is made at the end, once the hand is known that it is told of: D.hand)
    if (many && !pts.size) flush();
    flushSoftDrag();
    // (one of the two lets go: what they did is done, and the one that is left goes on alone from where it is)
    if (ofPair) {
      const lifts = lifted && D.kind !== 'B', runs = lifts && !calm;
      twin.tracker.finish();
      const ring = onRing(), spin = !runs ? null : ring ? roundOf(twin.trail) : letGo.spin(twin.trail), zoom = runs ? letGo.zoom(twin.trail) : null;
      if (spin && zoom && !ring) letGo.join(spin, zoom);
      twinGo = { at: performance.now(), go: runs && !ring ? letGo.slide(twin.trail) : null, spin, zoom };
      softGapMs = twinGapMs;                                               // (its moves come as far apart as theirs did)
      twin = null; wayEnds(); resetTwinCadence();
      if (pts.size === 0 && !lifts) onPanEnd();
      if (pairHand) handWas = pairHand;
    }
    if (pts.size) {
      last = null; trail = [];
      if (pts.size === 1) {
        const remPt = pts.values().next().value;
        if (remPt && remPt.soft && !remPt.painting) {
          const rc = getRect();
          takeOver(remPt.x - rc.left, remPt.y - rc.top, along);
        }
      }
      return;
    }
    const pair = twinGo; twinGo = null;
    if (round.has(ev)) {
      round.lifts();
      // (what is left of a glide, and the sign as it goes, take pictures that a page at rest does not make)
      if (moved <= 5 && lifted) tap(ev, p); else if (round.moving()) onMotion(); else onPanEnd();
      return;
    }
    const softLag = softPos.active ? { x: softPos.rx + softPos.lx, y: softPos.ry + softPos.ly } : null;
    // (the run of a pair is the pair's, and is led from where the pair was; any other is this finger's own)
    const pairRun = !!(many && pair && performance.now() - pair.at < TWIN_LIFT);
    if (lone && !pairRun) handWas = lone;
    if (D.kind === 'B') { if (many) onPanEnd(); return; }
    const softFling = () => { if (fling(stampOf(ev), null, !!p.pen, softLag, true, sourceOf(p))) resetSoftDrag(); else if (!softPos.active) onPanEnd(); };
    if (many) {                                                             // (two fingers that came down and went up again chose nothing)
      if (!(lifted && p.soft && moved > 5)) { resetSoftDrag(); onPanEnd(); return; }
      // (the two of a pair are up, one a moment after the other: the run is the pair's, or there is none. A finger
      // that stayed on longer runs on as one finger does)
      if (pairRun) {
        // (what a slide has still to go is in its run, leadMs, and what the one that lifted last did after the other was the end of what they did together. But what was still to come of one finger's way before the two is played out)
        if (pair.go || !isLate) resetSoftDrag();
        // (at the place between the two, as one finger's run goes on at its own; or as they slid the picture beside it, by its middle)
        const [lastX, lastY] = handWas && D.toPoint(handWas.x, handWas.y) ? [handWas.x, handWas.y] : [NaN, NaN];
        // (what they did last was made as the first of them let go. Where that was in this frame too, it is so much of the frame that the run has not: a step of each was 40 px where the fingers went 20)
        const did = justMade || { dx: 0, dy: 0, turn: 0, z: 0 };
        if (pair.go) {
          const { vx, vy } = pair.go;
          run = { vx, vy, prev: 0, lastX, lastY, spent: (did.dx * vx + did.dy * vy) / (vx * vx + vy * vy), releaseSource: 'pair', leadMs: softLeadMs(softLag, vx, vy) };
          recordFlingSwipe(vx, vy, performance.now(), lastX, lastY); onMotion();
        }
        // (a turn, a zoom, or both: one run, `turn`, with the speed of each; a speed of 0 is a part it has not)
        else if (pair.spin || pair.zoom) {
          const sp = pair.spin || { w: 0, cx: 0, cy: 0, r: 0, reach: 0 }, zm = pair.zoom || { z: 0, zx: 0, zy: 0, zr: 0, zreach: 0 };
          const zmZ = zm.z && zoomWall && zm.z * zoomWall > 0 ? 0 : zm.z;
          if (sp.w || zmZ) {
            if (onRing() && sp.w) recordFlingSwipe(0, sp.w * sp.r, performance.now(), sp.cx, sp.cy);
            run = { vx: 0, vy: 0, prev: 0, spun: sp.w && -did.turn / sp.w, grown: zmZ && did.z / zmZ, turn: true, fromTwin: true, w: sp.w, cx: sp.cx, cy: sp.cy, r: sp.r, reach: sp.reach, z: zmZ, zx: zm.zx, zy: zm.zy, zr: zm.zr, zreach: zm.zreach };
            onMotion();
          } else if (!softPos.active) {
            onPanEnd();
          }
        } else if (!softPos.active) {
          onPanEnd();
        }
      } else softFling();
      return;
    }
    if (moved <= 5 && lifted) { resetSoftDrag(); tap(ev, p); }
    else if (p.soft) {
      if (lifted) softFling();
      else { resetSoftDrag(); onPanEnd(); }
    }
    else if (lifted && fling(stampOf(ev), pend)) { pend = null; resetHardDrag(); }  // (kind: 'mouse')
    else { flush(); onPanEnd(); }
  };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  /**
   * A pointer event that fell on a canvas lying under this one (the page's pane, which would make of it a drag of
   * its own): taken here instead, as this canvas's own. True if it was taken (the page then keeps it from the pane).
   */
  D.pointer = (ev) => {
    if (ev.type === 'pointerdown') { if (D.kind === 'B' && ev.pointerType !== 'touch') return false; if (ev.pointerType === 'mouse' && ev.button !== 0) return false; down(ev); return true; }
    if (!pts.has(ev.pointerId) && !place.has(ev)) return false;
    if (ev.type === 'pointermove') move(ev); else up(ev);
    return true;
  };
  // Two fingers on a trackpad (a wheel): on Poincaré and Klein discs, each step moves the picture relative to the
  // pointer's current place `(x, y)` on screen (`wAnchor`) via the local chart Jacobian and geodesic exponential map,
  // so keeping the pointer at the centre gives steady 1:1 centre motion with no outward drift, while pointing near the
  // rim scales continuously by the hyperbolic metric just like dragging there.
  // Where one swipe ends and the next begins is told by the events' own times (a quarter of a second with none, and
  // nothing left to play out), not by a timer of the page: a frame that takes long must not cut a swipe in two.
  //
  // Played out frame by frame across hyperbolic, flat and spherical geometries via the
  // 2-stage exponential tangent-space filter (24 ms per stage), seeding frame-1 dt from prior rAF intervals.
  const WHEEL_TAU = 24, WHEEL_EPS = 1e-5;
  const ZOOM_TAU = 24, ZOOM_EPS = 1e-4;
  // (a mouse's notches are played out by createNotchGlide; a slide's, along and across together, in stepWheel)
  const MOUSE_ZOOM_TAU = 52, MOUSE_ZOOM_EPS = 5e-5;
  const MOUSE_PAN_TAU = 52, MOUSE_PAN_EPS = 1e-5;
  const MOUSE_TURN_TAU = 52, MOUSE_TURN_EPS = 1e-4;
  const zNotch = createNotchGlide(MOUSE_ZOOM_TAU, MOUSE_ZOOM_EPS), tNotch = createNotchGlide(MOUSE_TURN_TAU, MOUSE_TURN_EPS), zTap = createApproach(calm);
  let rem = [0, 0], lead = [0, 0], wPrev = 0, wAnchor = null, wm0x = 0, wm1x = 0, wm2x = 0, wm0y = 0, wm1y = 0, wm2y = 0, wheeling = false, wheelKind = 'H', wheelChart = 'disc';
  let wPxPerUnit = 0, wPrevPx = 0;
  let zRem = 0, zLead = 0, zPrev = 0, zPrevLog = 0, zooming = false, zAnchor = null, zoomWall = 0;
  let tPrev = 0, turning = false, tAnchor = null;
  // (a hundred thousand times in on Riemann's sphere all of a swipe is less than that millionth of its radius)
  const wBurst = createBurstBuffer(36, () => leastStep(1e-6, 5e-4)), zBurst = createBurstBuffer(36), gTurnBurst = createBurstBuffer(28);
  const clearPan = () => {
    rem = [0, 0]; lead = [0, 0];
    wm0x = wm1x = wm2x = wm0y = wm1y = wm2y = 0;
    wPrevPx = 0;
    wBurst.reset();
    wAnchor = null;
  };
  /** Something else than a slide is asked of the wheel: what the slide had still to go is let go. */
  const dropSwipe = () => { if (!wheeling) return; wheeling = false; clearPan(); wPrev = 0; clearSwipeTrack(); };
  const endZoom = () => { zooming = false; zPrev = 0; zPrevLog = 0; zAnchor = null; zBurst.reset(); };
  const dropZoom = () => { zRem = zLead = 0; zNotch.clear(); zTap.clear(); endZoom(); };
  const clearTurn = () => {
    turning = false;
    tNotch.clear();
    tPrev = 0;
    tAnchor = null;
  };
  const clock = createStepClock(8.3333);
  const nominalFrameMs = (dt) => (clock.n > 0 ? clock.ms : (clock.pace > 0 ? clock.pace : (dt <= 35 ? dt : 16.6667)));
  // Held-finger/pen touch cadence smoother + screen-space point-under-pointer tracker (n-1214-152434):
  // spreads out-of-phase 60/120 Hz pointermove bursts across ~1 frame and smoothly advances the local screen point
  // through a 2-stage 24 ms filter before mapping `(old, next)` via `D.toPoint` + `coordAt` -> `onPan(from, to)`,
  // so touch and pen keep the exact grabbed point under the pointer on every chart, matching mouse with zero slip.
  const SOFT_EPS = 1e-3;
  const softPend = { dx: 0, dy: 0 }, softCarry = { dx: 0, dy: 0, left: 0 };
  const softPos = { has: false, active: false, fresh: false, close: false, seenInside: false, x: 0, y: 0, rx: 0, ry: 0, lx: 0, ly: 0, prev: 0, prevMag: 0, prevMs: 0, inX: 0, inY: 0, lastX: 0, lastY: 0, frames: 0, loose: 1, unit: 0 };
  let softMoveAt = -1e9, softGapMs = 0, softStepPrev = 0, tookAt = -1e9;    // (tookAt: when it took over from two)
  // (isOwn: a step of that one finger's way is being made, whoever else is at the picture by now: D.hand.  beside: how far, px, those others have taken its place along since the last picture.  softPos.unit: px for one unit of the pattern there, in the last picture.
  // isLate: something of its way was still to come as the two let go)
  let isOwn = false, isLate = false, beside = [0, 0];
  const restSoftPos = () => {
    softPos.active = false;
    softPos.rx = 0; softPos.ry = 0; softPos.lx = 0; softPos.ly = 0;
    softPos.prev = 0; softPos.prevMag = 0; softPos.inX = 0; softPos.inY = 0; softPos.lastX = 0; softPos.lastY = 0; softPos.frames = 0;
    beside = [0, 0];
  };
  /** A hand takes hold of the picture at (x, y): one finger, or two by the place between them. */
  const takeHold = (x, y) => {
    softPos.has = true;
    // (in a radial view every hand holds the middle, wherever it comes down)
    softPos.fresh = radialNow() || (D.kind === 'H' && !straightRim(D.chart) && !onBand() && !onRing() && Math.hypot(x - getCx(), y - getCy()) <= 0.25 * getRpx());
    softPos.seenInside = !!heldAtPx(x, y);
  };
  const initSoftPos = (x, y) => {
    restSoftPos();
    softPos.close = isLate = false; softPos.loose = 1;
    takeHold(x, y);
    softPos.x = x; softPos.y = y;
  };
  /** Is it a rosette that is kept by its point, on its own plane, where a slide turns it round that (page-camera.js, slideFlat)? */
  const goesRound = () => D.kept && D.euclidChart === 'plane';
  /** What the two have done of late (queueTwinPair), if they are on the move. */
  const pairWent = () => (twin && performance.now() - Math.max(...twin.moveAt) < TWIN_PARTNER_MS ? twin.went : null);
  /**
   * How much of the last steps of the finger that is left as the other one lifts, 0 to 1, the picture had slid along with, under both: all of it where they went side by side, and none of it where they parted or turned, for that is no slide and ends with them. (Of a ring: by the turn that came nearest to what both did,
   * beside the finger's own. A rosette that is kept by its point goes round that as a hand far from it has it go, and the two between them had it go otherwise)
   */
  const wentAlong = (lifts) => {
    const went = pairWent(), i = 1 - (twin?.ids.indexOf(lifts) ?? 0), at = pts.get(twin?.ids[i]);
    if (!went || !at || goesRound()) return 0;
    const [sx, sy] = went.steps[i], { x, y, r } = handNow(), { left, top } = getRect(), Ge = onRing() && ringNow(), own = Ge ? ringTangentW(at.x - left, at.y - top, sx, sy, Ge) : sx * sx + sy * sy;
    return own ? clamp((Ge ? ringTangentW(x, y, went.dx, went.dy, Ge, r, -went.turn) : went.dx * sx + went.dy * sy) / own, 0, 1) : 0;
  };
  /** The one that is left of two, at (x, y), goes on from there. What was still to come of a way before the two is now of its own: the place that this brings to it is what it holds. `along`: how much of its way the picture goes already (wentAlong); by the rest it sets off as from a stand. */
  const takeOver = (x, y, along) => {
    const left = [softPos.rx + softPos.lx, softPos.ry + softPos.ly], full = playedPart(softPos.prevMs || clock.ms, WHEEL_TAU), holds = 2 * softPos.prevMag * (1 - full);
    isLate = softPos.active;
    takeHold(x, y);
    softPos.x = x - left[0]; softPos.y = y - left[1];
    // (a way that was still to come: as loosely as that is of what the two filters would hold back at this pace)
    softPos.loose = Math.max(1 - along, holds > 0 ? Math.min(1, (Math.hypot(...left) * full) / holds) : 0);
    softMoveAt = -1e9; tookAt = performance.now();
  };
  /** Px for one unit of the pattern at that place of the pane; 0 where there is nothing of it. */
  const unitAt = (x, y) => { const at = D.toPoint(x, y); return at ? scaleAt(at.p) : 0; };
  /** While others have the picture: is the place that a hand holds beside it by now? Then it holds nothing, and nothing more comes of its way. (Those took the place back in over the rim, and there it had the picture go by 144 px at a stroke) */
  const isGone = () => {
    if (!softPos.active || !(pts.size > 1 || place.held())) return false;
    const isBeside = !(radialNow() || ownBall() || heldAtPx(softPos.x, softPos.y));
    if (isBeside) restSoftPos(); else softPos.unit = unitAt(softPos.x, softPos.y);
    return isBeside;
  };
  /**
   * And it goes with what those others do: along by (dx, dy), and then `grown` times as large and round by `a`, as a clock goes, about (px, py). Its way is no longer for that in the pattern's own measure: by the rim of a disc a px is many units, and a rest of 30 px that was taken there had the middle of
   * the picture go by 160 in one. (These three by the second reader, Wed 30 Dec 2026)
   */
  const carryRest = (dx, dy, grown = 1, a = 0, px = 0, py = 0) => {
    if (!softPos.active) return;
    const c = grown * Math.cos(a), s = grown * Math.sin(a), u = softPos.x + dx - px, v = softPos.y + dy - py, x = px + c * u - s * v, y = py + s * u + c * v;
    beside = [beside[0] + x - softPos.x, beside[1] + y - softPos.y];
    const was = grown * softPos.unit, unit = onRing() || radialNow() ? 0 : unitAt(x, y), k = unit > 0 && was > 0 ? Math.min(1, unit / was) : 1, goes = (rx, ry) => [k * (c * rx - s * ry), k * (s * rx + c * ry)];
    Object.assign(softPos, { x, y, unit });
    [softPos.rx, softPos.ry] = goes(softPos.rx, softPos.ry); [softPos.lx, softPos.ly] = goes(softPos.lx, softPos.ly);
  };
  /** A hand that came down by the middle takes home anew with its first step. (Two fingers keep what they took hold of, the middle as it is seen: on Unfold's open tile that is not the Pattern's own) */
  const takeHome = () => { if (softPos.fresh && !(isOwn && pts.size > 1)) { softPos.fresh = false; onPan([0, 0], [0, 0], true, twin ? 'kept' : true); } };
  const emptySoftDrag = () => { softPend.dx = 0; softPend.dy = 0; softCarry.dx = 0; softCarry.dy = 0; softCarry.left = 0; };
  const resetSoftDrag = () => {
    emptySoftDrag();
    restSoftPos();
    softPos.has = false; softPos.fresh = false; softPos.seenInside = false;
    softMoveAt = -1e9; softGapMs = 0; softStepPrev = 0;
  };
  /** A finger goes from one place of the pane to another, and the picture with it; or two fingers, by the place between them. */
  const applySoftScreenStep = (oldX, oldY, newX, newY, source, on = null) => {
    if (D.kind === 'B') return;
    if (oldX === newX && oldY === newY) return;
    if (radialNow()) {
      // (the middle's step: as far as the hand went, at the middle's scale)
      const k = 1 / Math.max(1e-9, geom().originScale);
      const sx = (newX - oldX) * k, sy = -(newY - oldY) * k;
      takeHome();
      wayEnds();
      const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
      for (let i = 0; i < parts; i++) onPan([0, 0], fingerAt([sx / parts, sy / parts]), i + 1 < parts, false, source);
      return;
    }
    if (ownBall()) {
      // (on: is it on the ball there, and holds a place of it? Over the rim it goes in two parts, the one so and the other as beside the ball; and where it has hold is asked for the middle of the step. So a step out and the same step in undo each other, and a hand that
      // comes back as it went finds the ball as it was: to a degree, where it was three off)
      const [was, is] = [D.toPoint(oldX, oldY), D.toPoint(newX, newY)].map(Boolean), edge = on === null && was !== is ? edgePoint(oldX, oldY, newX, newY, was) : null;
      if (edge) { applySoftScreenStep(oldX, oldY, edge.x, edge.y, source, was); applySoftScreenStep(edge.x, edge.y, newX, newY, source, is); return; }
      const mx = (oldX + newX) / 2, my = (oldY + newY) / 2, [x, y] = holdAt(mx, my, on ?? was); oldX += x - mx; oldY += y - my; newX += x - mx; newY += y - my;
    }
    let a = heldAtPx(oldX, oldY), b = heldAtPx(newX, newY);
    let fx = oldX, fy = oldY, tx = newX, ty = newY;
    if (!a && !b) return;
    if (a && !b) {
      softPos.seenInside = true;
      const edge = edgePoint(oldX, oldY, newX, newY, true);
      if (!edge) return;
      b = edge.at; tx = edge.x; ty = edge.y;
    } else if (!a && b) {
      if (!softPos.seenInside) { softPos.seenInside = true; return; }
      const edge = edgePoint(oldX, oldY, newX, newY, false);
      if (!edge) return;
      a = edge.at; fx = edge.x; fy = edge.y;
    } else {
      softPos.seenInside = true;
    }
    const sc = stepCoord(a, fx, fy, b, tx, ty);
    if (!sc) return;
    takeHome();
    wayEnds();
    onPan(sc.from, sc.to, false, false, source);
  };
  /** One frame of the way that the whole picture goes with a hand. Where it has none of its own in the pane (disc.js, goesIn) it fills that from rim to rim, and goes as under one finger; so no way is dead. */
  let placePrev = 0;
  const stepPlace = (now, dtOverrideMs = NaN) => {
    if (!place.moving()) { placePrev = 0; return false; }
    const dt = clock.step(now, placePrev, dtOverrideMs);
    placePrev = now;
    const more = place.play(dt, (dx, dy, atX, atY) => {
      const goes = D.goesIn?.() ?? [], own = [goes[0] ? dx : 0, goes[1] ? dy : 0], went = (own[0] || own[1]) && onPlace(...own) || own, slides = [dx - own[0], dy - own[1]];
      if (slides[0] || slides[1]) { const { left, top } = getRect(), x = atX - left + went[0], y = atY - top + went[1]; applySoftScreenStep(x, y, x + slides[0], y + slides[1], 'place'); }
      const made = [went[0] + slides[0], went[1] + slides[1]];
      carryRest(...made);
      return made;
    });
    if (!more && !place.held()) onPanEnd();
    return more;
  };
  const pushSoftDelta = (sx, sy) => {
    if (!sx && !sy) return;
    if (D.lockY) { sy = 0; if (!sx) return; }
    softPos.inX += sx; softPos.inY += sy;
    if (!softPos.active) {
      // Prime the second filter stage on the first move from rest so frame 0 -> frame 1 accelerates smoothly without a 3x jump.
      softPos.lx += sx;
      softPos.ly += sy;
      softPos.active = true;
      softPos.prev = 0;
      softPos.prevMag = 0;
      onMotion();
    } else {
      softPos.rx += sx;
      softPos.ry += sy;
    }
  };
  const flushSoftDrag = () => {
    const sx = softCarry.dx + softPend.dx, sy = softCarry.dy + softPend.dy;
    emptySoftDrag();
    if (sx || sy) pushSoftDelta(sx, sy);
  };
  /**
   * The step (sx, sy) of a frame of `dt` ms, longer where the picture would slow by a jolt. What evens out a finger's late moves (stepSoftPos) takes that from the way that is left, and lets go where a step is under half of the last. So under
   * a finger that stopped dead the picture went 4 px, 3.6, 1.7, 1.4 and 0.6, and as its smear goes by the step, one frame was an eighth sharper than the one before it (until Tue 29 Dec 2026).
   * A finger that goes back is taken to go on so: the picture turns round with it as soon as it can.
   */
  const slowEvenly = (sx, sy, a, dt) => {
    const step = Math.hypot(sx, sy), last = softPos.prevMs > 0 ? softPos.prevMag * dt / softPos.prevMs : 0;
    const lx = softPos.lx + sx, ly = softPos.ly + sy, left = Math.hypot(lx, ly), back = Math.min(0, softPos.inX * lx + softPos.inY * ly);
    const part = step < last && left > 0 ? evenStep(a, last, left, (softPos.rx * lx + softPos.ry * ly + back) / left) / left : 0;
    if (!(part * left > step)) return [sx, sy];
    softPos.lx = lx * (1 - part); softPos.ly = ly * (1 - part);
    return [lx * part, ly * part];
  };
  const stepSoftPos = (now, dtOverrideMs = NaN) => {
    if (!softPos.active) return false;
    const dt = clock.step(now, softPos.prev, dtOverrideMs);
    softPos.prev = now;
    if (D.lockY) { softPos.ry = 0; softPos.ly = 0; }
    // (a ball that draws back has to follow a mouse as closely as every other picture does: by the one filter of stepHardDrag, and with no bound on how it sets out. By the finger's two it was twice as far behind, on balls that hardly draw back too)
    const { close } = softPos;
    if (close) { softPos.lx += softPos.rx; softPos.ly += softPos.ry; softPos.rx = softPos.ry = 0; }
    const a = playedPart(dt, close ? DRAG_TAU : WHEEL_TAU, close ? 1 : softPos.loose);
    softPos.loose = Math.min(1, softPos.loose + dt / LOOSENS);
    const mx = softPos.rx * a, my = softPos.ry * a;
    softPos.rx -= mx; softPos.ry -= my;
    softPos.lx += mx; softPos.ly += my;
    let sx = softPos.lx * a, sy = softPos.ly * a;
    softPos.lx -= sx; softPos.ly -= sy;
    if (pts.size === 1 && !twin && !close && now - softMoveAt < 36) {
      const change = Math.hypot(sx - softPos.lastX, sy - softPos.lastY);
      const last = Math.hypot(softPos.lastX, softPos.lastY);
      if (++softPos.frames > 8 && last > SOFT_EPS && change > 0 && change < 0.5 * last) {
        const share = Math.min(0.55, 3 * (0.5 - change / last), 0.35 * Math.hypot(softPos.lx, softPos.ly) / change);
        const dx = share * (softPos.lastX - sx), dy = share * (softPos.lastY - sy);
        sx += dx; sy += dy;
        softPos.lx -= dx; softPos.ly -= dy;
      }
      softPos.lastX = sx; softPos.lastY = sy;
    } else {
      softPos.lastX = softPos.lastY = softPos.frames = 0;
    }
    if (pts.size < 2 && !twin && !close) [sx, sy] = slowEvenly(sx, sy, a, dt);
    softPos.inX = softPos.inY = 0;
    // Bound abrupt per-frame acceleration during fast strokes so motion-blur shutters keep a full soft end,
    // returning any excess to softPos.lx/ly so zero displacement is lost and final pointer lock remains exact.
    if (softPos.prevMag > 0 && (pts.size || place.held()) && !close && (sx || sy)) {
      const keep = partBeside(sx, sy, ...beside, maxSoftStep(softPos.prevMag));
      if (keep < 1) {
        softPos.lx += sx * (1 - keep);
        softPos.ly += sy * (1 - keep);
        sx *= keep;
        sy *= keep;
      }
    }
    softPos.prevMag = Math.hypot(sx + beside[0], sy + beside[1]); softPos.prevMs = dt; beside = [0, 0];
    const more = Math.hypot(softPos.rx, softPos.ry) >= SOFT_EPS || Math.hypot(softPos.lx, softPos.ly) >= SOFT_EPS;
    if (!more) {
      sx += softPos.rx + softPos.lx; sy += softPos.ry + softPos.ly;
      softPos.rx = softPos.ry = softPos.lx = softPos.ly = 0;
    }
    const oldX = softPos.x, oldY = softPos.y;
    softPos.x += sx; softPos.y += sy;
    isOwn = true;
    if (sx || sy) applySoftScreenStep(oldX, oldY, softPos.x, softPos.y);
    isOwn = false;
    if (more && isGone()) return false;
    if (!more) {
      softPos.active = false;
      softPos.prev = 0;
      softPos.prevMag = 0;
      if (pts.size === 0 && !run) onPanEnd();
    }
    return more;
  };
  const queueSoftDrag = (dx, dy, t) => {
    if (!dx && !dy) return;
    // (one that has rested sets off as a new press does. And how long the one that two leave behind stood before its first move is not how far apart its moves come: taken for that, its moves were parted among two and three pictures, 5 15 12 12 17 px where it went 14 in each)
    const gap = t - Math.max(softMoveAt, tookAt);
    if (gap >= 120) softPos.loose = 1; else if (gap > 1 && softMoveAt > tookAt) softGapMs = softGapMs ? 0.65 * softGapMs + 0.35 * gap : gap;
    softMoveAt = t;
    softPend.dx += dx;
    softPend.dy += dy;
    onMotion();
  };
  const stepSoftDrag = (now, dtOverrideMs = NaN) => {
    if (!softPend.dx && !softPend.dy && softCarry.left <= 0) {
      softStepPrev = now;
      return;
    }
    const dt = clock.since(now, softStepPrev, dtOverrideMs);
    softStepPrev = now;
    if (!pts.size || (softMoveAt > -1e8 && now - softMoveAt >= Math.max(36, 1.8 * dt))) {
      flushSoftDrag();
      return;
    }
    if (!softPend.dx && !softPend.dy) {
      const f = 1 / softCarry.left;
      const ex = softCarry.dx * f, ey = softCarry.dy * f;
      softCarry.dx -= ex; softCarry.dy -= ey; softCarry.left -= 1;
      pushSoftDelta(ex, ey);
      return;
    }
    const ratio = softGapMs > 0 && dt > 0 ? softGapMs / dt : 1;
    const k = ratio >= 1.45 ? Math.min(3, Math.max(2, Math.round(ratio))) : 1;
    if (k <= 1) {
      flushSoftDrag();
      return;
    }
    const ex = softCarry.dx + softPend.dx / k;
    const ey = softCarry.dy + softPend.dy / k;
    softCarry.dx = softPend.dx * ((k - 1) / k);
    softCarry.dy = softPend.dy * ((k - 1) / k);
    softCarry.left = k - 1;
    softPend.dx = 0; softPend.dy = 0;
    pushSoftDelta(ex, ey);
  };
  const { share: steppedShare, reset: resetWheelCadence } = createSteppedShare();
  // Wheel easing can continue well after the capture timeout. The
  // changing zoom is still an effect of the original wheel samples.
  let zoomSource;
  const queueZoom = (dLogZ, x, y, bridge = 0, source, when = NaN, recvNow = NaN) => {
    if (!Number.isFinite(dLogZ) || !dLogZ) return;
    if (!wheeling) clearSwipeTrack();
    if ((source === 'wheel' || source === 'gesture') && bridge < 1) {
      const tW = Number.isFinite(when) ? when : performance.now();
      const tR = Number.isFinite(recvNow) ? recvNow : performance.now();
      zBurst.push(dLogZ * bridge, 0, dLogZ * (1 - bridge), 0, tW, tR);
    } else if (source === 'tap') {
      zTap.add(dLogZ);
    } else {
      zNotch.add(dLogZ * bridge);
      zRem += dLogZ * (1 - bridge);
    }
    zAnchor = [x, y];
    zoomSource = source;
    if (!zooming) { zooming = true; zPrev = 0; }
    onMotion();
  };
  const queueTurn = (dTurn, x, y) => {
    if (!Number.isFinite(dTurn) || !dTurn) return;
    if (D.kind === 'B' || D.lockY) return;
    run = null;
    clearSwipeTrack();
    wayEnds();
    tNotch.add(dTurn);
    tAnchor = [x, y];
    if (!turning) { turning = true; tPrev = 0; }
    onMotion();
  };
  /**
   * The middle of the picture. It is the chart's own but where a zoom about a pointer has taken that aside: on a disc of the
   * hyperbolic plane, past 16 times too, and on a flat surface's ball, disc or ring, at a thousand times half a million px
   * outside the picture. (Until Sat 26 Dec 2026 the discs were left out here, and − left the pane empty.)
   */
  // (where that is bare, the picture standing beside it, it is the chart's own if that is in the pane: from the keys the picture grows where it stands. If it is out of the pane, the pane's middle has the picture come in as it
  // grows smaller; and what a hand has put half out of the pane grows larger, `nearer`, about the place there that is nearest to its own middle, for about the pane's it would go out of sight. Past 16 times it is the pane's:
  // the camera goes by the window there, and the chart's own middle is where it was as that was gone into)
  // (a tube's ring has nothing in its middle, and grew out of the pane on every side about that: there it is the place of its waist, about which the pattern lies, that is nearest to the pane's middle: the one at the top as it opens)
  D.middle = (nearer = false) => {
    const own = [getCx(), getCy()], mid = D.paneMiddle?.() ?? own, { width, height } = getRect();
    if (ofTube()) return waistNear(geom(), ...mid);
    if (D.toPoint(...mid) || D.deep?.()) return mid;
    const near = [Math.min(width, Math.max(0, own[0])), Math.min(height, Math.max(0, own[1]))], isIn = near[0] === own[0] && near[1] === own[1];
    return isIn || (nearer && D.placed?.().byHand) ? near : mid;
  };
  /** The place that a zoom at (x, y) leaves where it is: that one, or in the hole of a tube's ring, where nothing stands, the nearest of its waist. (Two fingers hold what is under them, on either side of it, and zoom about their own middle) */
  const zoomsAbout = (x, y) => { if (!ofTube()) return [x, y]; const G = geom(); return Math.hypot(x - G.cx, y - G.cy) < holeRadius(G) ? waistNear(G, x, y) : [x, y]; };
  /** A zoom by the + and − keys, about the picture's middle. */
  D.zoomBy = (dLogZ, x = D.middle(dLogZ > 0)[0], y = D.middle(dLogZ > 0)[1]) => queueZoom(dLogZ, x, y);
  /**
   * What the picture is turned about where the hand points at no place of it (a mouse's drag with Shift):
   * the chart's own middle, so that a ball or a disc turns where it stands; or the picture's, where that is
   * out of sight, as a ball's is that was zoomed in about a pointer. (One that has another size once it is turned aside, open-ball.js, always by its own: that leaves it as large as it is. About the pane's it drew back, and from under that)
   */
  const turnMiddle = () => {
    const own = [getCx(), getCy()], { width, height } = getRect(), mid = D.middle();
    return onRing() || ownBall() || (own[0] > 0 && own[0] < width && own[1] > 0 && own[1] < height) || !D.toPoint(...mid) ? own : mid;
  };
  /** The place that a turn about (x, y) of the pane is told by. (A ring goes round and no other way, and in its middle there is no place of the pattern) */
  const turnsAt = (x, y) => (onRing() ? RING_MIDDLE : D.toPoint(x, y));
  /** One frame of a turn about the middle (turn-hand.js). */
  let roundPrev = 0;
  const stepRound = (now, dtOverrideMs = NaN) => {
    if (!round.moving()) { roundPrev = 0; return false; }
    const dt = clock.step(now, roundPrev, dtOverrideMs), [cx, cy] = round.middle(), at = turnsAt(cx, cy);
    roundPrev = now;
    if (!at) { round.drop(); onPanEnd(); return false; }
    const by = round.play(dt), more = round.moving();
    if (by) handTurns(...round.at(), at, by);
    if (!more && !round.held()) onPanEnd();
    return more;
  };
  /** A swipe goes on by (dx, dy), as a wheel tells of it (css pixels; the picture goes the other way), at the time `when`. */
  const swipe = (dx, dy, when, bridge, ax, ay, recvNow) => {
    if (D.kind === 'B') return;
    if (D.lockY) { dy = 0; if (!dx) return; }
    const curChart = activeChart();
    wheelInput++;
    if (swipeTrack.kind !== 'wheel' || when - swipeTrack.at > SWIPE_GAP_MS) {
      clearSwipeTrack();
      swipeTrack.seq = ++swipeSeq;
      swipeTrack.kind = 'wheel';
    }
    swipeTrack.at = when;
    const mx = -dx, my = D.lockY ? 0 : dy, st = Math.hypot(mx, my);
    // (fingers that go another way are heard at once)
    if (walled && !(walled.seq === swipeTrack.seq && when < walled.until && mx * walled.x + my * walled.y > 0.5 * st * Math.hypot(walled.x, walled.y))) walled = null;
    if (walled) return;
    if (st > 0) {
      swipeTrack.px += st;
      swipeTrack.netX += mx;
      swipeTrack.netY += my;
      const k = Math.exp(-st / SWIPE_DECAY_PX);
      swipeTrack.dirX = swipeTrack.dirX * k + mx;
      swipeTrack.dirY = swipeTrack.dirY * k + my;
      const dm = Math.hypot(swipeTrack.dirX, swipeTrack.dirY);
      if (dm > 1e-6) swipeTrack.dir = [swipeTrack.dirX / dm, swipeTrack.dirY / dm];
      if (Math.hypot(swipeTrack.netX, swipeTrack.netY) >= SWIPE_STEER_PX && dm >= SWIPE_COH_PX) {
        swipeTrack.steering = true;
      }
    }
    if (wheelKind !== D.kind || wheelChart !== curChart) { clearPan(); wheelKind = D.kind; wheelChart = curChart; }
    if (Number.isFinite(ax) && Number.isFinite(ay)) wAnchor = [ax, ay];
    // (px of the screen for one unit where the wheel's step is made, and the most units one event may ask for; round the
    // ring the fingers' way comes with nothing across it)
    let px, vCap = 0;
    if (onRing()) px = ringMid(ringNow());
    else if (D.kind === 'H') {
      const G = geom();
      wayGoes(dx, dy, when);
      const { deep } = G;
      px = deep ? deepPx(deep)
        : straightRim(D.chart) || liesLevel(D.chart) ? G.S
        : D.chart === 'klein' ? G.Rpx
        : isRadialChart(D.chart) ? G.originScale
        : G.Rpx / 2;
      vCap = 12;
    } else if (D.kind === 'S') {
      const Gs = getSphereGeom();
      px = ownBall() || spherePx(Gs);
      if (!isSheetChart(Gs.chartId)) vCap = 6;
    } else {
      const Ge = getEuclidGeom();
      if (Ge.chartId === PROJ_ID) { px = planePx(Ge); vCap = 12; }
      else if (Ge.chartId === RIEMANN_ID) { px = Ge.originScale || getRpx(); vCap = 6; }
      else px = D.scaleE;
    }
    let vx = -dx / px, vy = dy / px;
    const pxMag = Math.hypot(dx, dy), vMag = Math.hypot(vx, vy);
    if (vMag > 0 && pxMag > 0) wPxPerUnit = pxMag / vMag;
    if (vCap > 0 && vMag > vCap) { vx *= vCap / vMag; vy *= vCap / vMag; }
    wBurst.push(vx * bridge, vy * bridge, vx * (1 - bridge), vy * (1 - bridge), when, recvNow);
    // (there each swipe takes home anew, as each finger that comes down does)
    if (!wheeling) { wheeling = true; wPrev = 0; if (radialNow()) way.fresh = true; onMotion(); }
  };
  /** A wheel event over the disc: true if it was taken (the page then scrolls nothing). */
  // (D.stop does not end a wheel's stream: a coast that still comes after the picture was stopped, by a press or by
  //  a new surface, is the same coast, and a key that is down by then should make no zoom of it either)
  const asked = createWheelReader({ zoomKey: isWheelZoomKey, shifted: 'turn' });
  D.wheelKind = () => asked.kind;
  D.wheel = (ev) => {
    const r = wheeling || zooming || turning ? getWheelRect() : getRect();
    // (a mouse's wheel, or two fingers on a trackpad: every event is read, so that a swipe is one stream)
    const tRecv = performance.now();
    const tWheel = Number.isFinite(ev.timeStamp) ? ev.timeStamp : tRecv;
    asked.read(ev, tWheel);
    const { does, keyed, shift } = asked, x = ev.clientX - r.left, y = ev.clientY - r.top, outside = x < 0 || x > r.width || y < 0 || y > r.height;
    if (does === 'none') {
      if (outside) return false;
      ev.preventDefault();
      return true;
    }
    // Shift held and two fingers sliding (or a wheel): a TURN of the picture about the point under the pointer.
    // His note, Fri 4 Dec 2026, 23:02: "My two fingers rotation is still not working on my M5 Chrome. Ideally, I
    // want to be able to rotate the pattern". Chrome on a Mac tells a page nothing of two fingers that turn about
    // each other on a trackpad (D.gesture, below: Safari alone does), so there is nothing to listen to there; this
    // is the turn that can be had in it. SHIFT_TURN radians for a pixel of the slide (a slide of 260 px is a
    // quarter turn); fingers going right, or down, turn it clockwise. With Shift a browser may tell of an up and
    // down slide as a sideways one, so the larger of the two is taken. The turn is made once a frame with the
    // trackpad twist's (stepGesture), and ends as that does once no more comes for SHIFT_REST ms.
    if (does === 'turn') {
      // (x, y: by the rect read at this handler's top, as the twist's are; a second reading is of another kind)
      if (outside) return false;
      ev.preventDefault();
      if (pts.size || D.kind === 'B' || D.lockY) return true;
      if (asked.kind === 'mouse') {
        const dTurn = wheelTurn(ev);
        if (!dTurn) return true;
        clearTimeout(shiftRest);
        dropSwipe();
        const atPtr = turnsAt(x, y);
        const atCtr = atPtr ? null : D.toPoint(getCx(), getCy());
        if (!atPtr && !atCtr) return true;
        const [ax, ay] = atPtr ? [x, y] : [getCx(), getCy()];
        queueTurn(dTurn, ax, ay);
        return true;
      }
      const d = Math.max(-240, Math.min(240, (Math.abs(ev.deltaX) >= Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) * wheelUnit(ev)));
      if (!d) return true;
      gest.x = x; gest.y = y; gTurnBurst.push(0, 0, d * SHIFT_TURN, 0, tWheel, tRecv);
      clearTimeout(shiftRest);
      shiftRest = setTimeout(() => { if ((gest.made || gest.turn || gTurnBurst.active()) && !gest.over) { gest.over = true; onMotion(); } }, SHIFT_REST);
      onMotion();
      return true;
    }
    // His note of Mon 7 Dec 2026, 10:14: "If I'm using the mouse, the mouse button should zoom in and out. Right now
    // it's scrolling up and down in the pattern view, but it should zoom in and out instead." So a mouse's wheel
    // zooms with no key held, about the point under the pointer, a notch at a time (wheel-kind.js tells it from two
    // fingers on a trackpad, which slide the picture as before).
    if (does === 'zoom') {
      const box = Number.isFinite(r.width) && Number.isFinite(r.height) ? r : getRect();
      const bx = ev.clientX - box.left, by = ev.clientY - box.top;
      const inBox = bx >= 0 && bx <= box.width && by >= 0 && by <= box.height;
      if (!inBox) return false;
      ev.preventDefault();
      const dy = Math.max(-1600, Math.min(1600, ev.deltaY * wheelUnit(ev)));
      if (!dy) return true;
      const isPinch = asked.pinched(ev, dy);
      // (notches: a mouse's wheel, with Control held or with nothing)
      const notched = asked.mouse || (!isPinch && asked.ctrl && wheelLooks(ev) === 'mouse');
      const dLogZ = notched ? wheelZoom(ev) : isPinch ? -dy * 0.01 : Math.max(-0.28, Math.min(0.28, -dy * 0.0025));
      // Mouse-wheel zoom anchors at the pointer anywhere in the canvas for Euclidean and Hyperbolic charts (including
      // on/outside the Poincaré or Klein disc boundary for pure Euclidean zoom), along the strip centerline on band
      // (the geodesic strip, whose ends go on, is zoomed about the pointer itself), and center-only on curved spheres.
      const rolls = notched && (D.kind === 'S' && !isSheetChart(D.sphereChart));
      const freeAnchor = !rolls && (D.kind === 'E' || D.kind === 'H');
      const [ax, ay] = notched && onBand() && !onStrip()
        ? (geom().upright ? [getCx(), by] : [bx, getCy()])
        : (freeAnchor || (!rolls && D.toPoint(bx, by))) ? zoomsAbout(bx, D.lockY ? getCy() : by) : [getCx(), getCy()];
      if (notched) {
        gest.turn = 0;
        dropSwipe();
      }
      run = null;
      queueZoom(dLogZ, ax, ay, notched || (asked.kind === 'mouse' && !asked.ctrl) ? 1 : steppedShare(tWheel, does), 'wheel', tWheel, tRecv);
      return true;
    }
    const at = outside ? D.toPoint(x, y) : heldAtPx(x, y);
    // (a slide that goes on under a key that came down part-way: off the picture it moves nothing, and is still
    //  kept from the browser, which would zoom the page for a wheel with Control)
    // (nor is a ball that has drawn back from under the pointer: his next slide is to bring it round again)
    if (!at && !(ownBall() && !outside)) { if ((!keyed && !shift) || outside) return false; ev.preventDefault(); return true; }
    ev.preventDefault();
    const unit = ev.deltaMode === 1 ? 30 : ev.deltaMode === 2 ? 300 : 1, dx = Math.max(-2000, Math.min(2000, ev.deltaX * unit)), dy = D.lockY ? 0 : Math.max(-2000, Math.min(2000, ev.deltaY * unit));
    if (!dx && !dy) return true;
    run = null;                                                            // (a swipe takes over from a run)
    handWas = { x, y, r: 0 };                                              // (the hand of a wheel is where the pointer is)
    const panBridge = steppedShare(tWheel, does);
    // His note of Mon 7 Dec 2026, 10:12, of a frieze on its ring: "I do a two-finger scroll ... it should behave
    // similar to a three-dimensional shape. So on the right side of the page, it should scroll clockwise. On the left
    // side, it should scroll counterclockwise ... similar to what happens if I hold one finger down and scroll." So
    // two fingers turn the ring as one finger does that drags where the pointer is: by the part of their way that
    // goes round the middle (the same rule, and the same least radius, as the finger's above). Until then only the
    // sideways part counted, the same way wherever the pointer stood.
    if (onRing()) {
      const Ge = ringNow(), w = ringTangentW(x, y, -dx, -dy, Ge);          // (the fingers go by (-dx, -dy))
      swipe(-w * ringMid(Ge), 0, tWheel, panBridge, NaN, NaN, tRecv);
      return true;
    }
    swipe(dx, dy, tWheel, panBridge, x, y, tRecv);
    return true;
  };
  // Two fingers on a Mac's trackpad (his note, Fri 4 Dec 2026, in Safari: "The two-finger thing on my macOS still
  // does nothing, so I need to add that"). Two fingers on GLASS slide and turn the picture since the night before
  // (twin, above); on a trackpad the two that slide came here as a wheel (swipe, above) and slid it, but the two
  // that TURN about each other came as nothing this page listened to. Safari tells of them in gesture events of its
  // own: gesturestart, gesturechange and gestureend, with ev.rotation, the angle the fingers have turned since the
  // start of the run, in degrees, clockwise positive (and ev.scale, how far they have parted: the picture has one
  // size, and a pinch over it changes nothing, as on the glass; the events are taken, so Safari does not zoom the
  // page under a twist). The picture turns by that angle about the point of the pattern under the pointer, made
  // once a frame as the twin's turn is (onTurn). Chrome and Firefox on a Mac send a pinch as a wheel with ctrl (not
  // taken here: the browser zooms the page) and are told NOTHING of a twist, so there is nothing to listen to there.
  // Two fingers on a touch screen are pointers, and their gesture events are let go.
  let shiftRest = 0;
  // A pinch and a twist made together both move the picture, each from its first event on (his note of Tue 8 Dec
  // 2026, 14:28, in Safari on the Mac: "I can rotate with fingers and I can zoom out, but there is no simultaneous
  // zoom and rotation, so it should handle the same way as, uh, is done on the iPad"). From Fri 4 Dec to then each
  // was held back while the other was on, until it had gone 7 degrees or 8 % by itself; a trackpad needs no such
  // slack from the page, since macOS sends a pinch or a twist only once it has made out that the fingers are making
  // one (what the events tell is release.js createGestureTracker's to read).
  const gest = {
    tracker: createGestureTracker(),
    turn: 0, x: 0, y: 0, ax: 0, ay: 0, hasPos: false,
    made: false, over: false,
  };
  /** The fingers are at (x, y), and zoom about (ax, ay): there, or the middle where they are off the picture. */
  const gestAt = (x, y, ax, ay) => { gest.x = x; gest.y = y; gest.ax = ax; gest.ay = ay; gest.hasPos = true; };
  let gTurnPrev = 0;
  const gReset = () => {
    gest.tracker.reset(); gest.hasPos = false;
    gTurnBurst.reset(); gTurnPrev = 0;
  };
  const drainTwist = () => { const left = gTurnBurst.drainAll().r0; if (left) gest.turn += left; };
  const gForget = () => {
    drainTwist();
    gReset();
    if ((gest.made || gest.turn) && !gest.over) { gest.over = true; onMotion(); }
  };
  const flushGestureTurn = () => {
    if (!gest.turn) return false;
    const a = gest.turn, at = heldAtPx(...holdAt(gest.x, gest.y));
    gest.turn = 0;
    if (at && D.kind !== 'B' && !D.lockY) { handTurns(gest.x, gest.y, at, a); gest.made = true; return true; }
    return false;
  };
  /** A gesture event of Safari's over the picture: true if it was taken (the page then keeps it from the pane). */
  D.gesture = (ev) => {
    const r = getRect(), has = Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY) && (ev.clientX || ev.clientY);
    const inRect = has && ev.clientX >= r.left && ev.clientX <= r.left + r.width && ev.clientY >= r.top && ev.clientY <= r.top + r.height;
    if (ev.type === 'gestureend' && gest.tracker.runs > 0) {
      ev.preventDefault();
      if (pts.size || place.on()) return true;
      gest.tracker.end();
      if (gest.tracker.runs > 0) return true;
      drainTwist();
      const did = gest.turn, turned = flushGestureTurn();
      const gv = !calm && D.kind !== 'B' ? gest.tracker.release(stampOf(ev), { allowSpin: !D.lockY }) : null;
      let w = gv ? gv.w : 0, z = gv ? gv.z : 0;
      if (z && zoomWall && z * zoomWall > 0) z = 0;
      let cx = gest.hasPos ? gest.x : getCx(), cy = gest.hasPos ? gest.y : getCy();
      if (w && !heldAtPx(cx, cy)) { cx = getCx(); cy = getCy(); if (!D.toPoint(cx, cy)) w = 0; }
      let zx = gest.hasPos ? gest.ax : getCx(), zy = D.lockY ? getCy() : (gest.hasPos ? gest.ay : getCy());
      if (z && !D.toPoint(zx, zy)) { zx = getCx(); zy = getCy(); if (!D.toPoint(zx, zy)) z = 0; }
      gReset();
      if (w || z) {
        // Hand off smoothly to iPad-matched spin/zoom inertia (n-1214-141808); clear smoother buffer on zoom handoff.
        if (z) dropZoom();
        if (w) clearTurn();
        gest.made = false; gest.over = false;
        run = {
          vx: 0, vy: 0, prev: 0, spun: w && turned ? -did / w : 0, turn: true,   // (the twist's last step is of this frame: so much of it the run has not)
          w, cx, cy, r: w ? gv.r : 0, reach: w ? reachFrom(cx, cy) : 0,
          z, zx, zy, zr: z ? gv.r : 0, zreach: z ? reachFrom(zx, zy) : 0,
        };
        handWas = { x: w ? cx : zx, y: w ? cy : zy, r: 0 };
        onMotion();
      } else if (gest.made && !gest.over) {
        gest.over = true;
        onMotion();
      }
      return true;
    }
    const x = has ? ev.clientX - r.left : getCx(), y = has ? ev.clientY - r.top : getCy();
    if (x < 0 || x > r.width || y < 0 || y > r.height) return false;
    ev.preventDefault();
    if (pts.size || place.on()) return true;                               // (fingers on the glass: the twin's, or takesPlace's)
    if (ev.type === 'gesturestart') {
      if (gest.tracker.runs <= 0) {
        if (run) { run = null; if (!wheeling) onPanEnd(); }
        if (turning) clearTurn();
        gReset();
        zoomWall = 0;
        const atPt = heldAtPx(x, y);
        gestAt(x, y, atPt ? x : getCx(), D.lockY || !atPt ? getCy() : y);
      }
      gest.tracker.start();
      return true;
    }
    if (ev.type === 'gestureend') return true;
    const atPt = heldAtPx(x, y);
    const ax = atPt ? x : getCx(), ay = D.lockY || !atPt ? getCy() : y;
    if (!gest.tracker.read(ev)) {
      gTurnBurst.reset(); gTurnPrev = 0;
      gestAt(x, y, ax, ay);
      return true;
    }
    const dZm = gest.tracker.dZm, dRo = D.kind === 'B' || D.lockY || !atPt ? 0 : gest.tracker.dRo;
    if (inRect || !gest.hasPos) gestAt(x, y, ax, ay);
    const t = performance.now(), s = stampOf(ev);
    let any = false;
    if (dZm) {
      gest.tracker.zoomed(dZm, t, s);
      run = null; queueZoom(dZm, ax, ay, 0, 'gesture', s, t); any = true;
    }
    if (dRo) {
      gest.tracker.turned(dRo, t, s);
      gTurnBurst.push(0, 0, -dRo, 0, s, t); gest.x = x; gest.y = y; any = true;
    }
    if (any) onMotion();
    return true;
  };
  /** The turn two fingers on a trackpad have made since the page was last told, made as one. True if anything was made. */
  const stepGesture = (now = performance.now(), dtOverrideMs = NaN) => {
    const dt = clock.step(now, gTurnPrev, dtOverrideMs);
    gTurnPrev = now;
    const fed = gTurnBurst.take(nominalFrameMs(dt));
    if (fed) gest.turn += fed.r0;
    const any = flushGestureTurn();
    if (!gTurnBurst.active()) gTurnPrev = 0;
    if (gest.over && !gTurnBurst.active()) { gest.over = false; if (gest.made) { gest.made = false; onPanEnd(); } }
    return any;
  };

  // Integrate the exponential until 3 * RUN_END, then a quadratic
  // matching velocity and acceleration at both joins. The tail lasts
  // 2 tau and covers the remaining 2 * RUN_END * tau, ending at rest.
  // Spin and pinch can finish on different frames of the same gesture.
  const travel = (speed, dt, tau, key) => stepCoastingTail(run, speed, dt, tau, key, RUN_END);

  /** What a run goes no farther than: Unfold's (page-open-hand.js), or the inverted plane's own (euclid-chart.js, throwWall). */
  const wallNow = () => D.wall ?? (D.kind === 'E' && D.euclidChart === 'inverted' ? throwWall(getEuclidGeom()) : null);
  /**
   * A throw that has the inverted plane past its wall comes back, or a few in a row would take it out of sight by their own strokes: to the wall, or to as far out as the stroke that threw it had found it, which is where a
   * hand had put it. off: where infinity is, from the place that it comes to, px. Null where it is there.
   */
  function homeFrom({ at, most }) {
    const far = Math.hypot(...at), over = far - Math.max(most, foundFar);
    return over > 0.5 ? { off: at.map((v) => (v * over) / far), to: far - over } : null;
  }
  /** One frame of that: at first as the hand let go, and then back, and to rest without going past (a spring that is damped just so). */
  function stepHome(r, dt) {
    const k = Math.exp(-dt / HOMING), v = [r.vx, r.vy], w = r.home.off.map((x, i) => v[i] + x / HOMING), now = r.home.off.map((x, i) => (x + w[i] * dt) * k), step = now.map((x, i) => x - r.home.off[i]);
    [r.vx, r.vy] = v.map((u, i) => (u - (w[i] * dt) / HOMING) * k);
    r.home.off = now;
    if (step[0] || step[1]) stepAnchoredS2(true, getEuclidGeom(), r.lastX, r.lastY, ...step, 'drag');
    return Math.hypot(...now) < 0.3 && Math.hypot(r.vx, r.vy) < RUN_END ? endRun() : true;
  }
  const endRun = () => { run = null; onPanEnd(); return false; };
  /** One frame of a run: it glides along a geodesic, with no filter that has to start up. */
  const stepRun = (now, dtOverrideMs = NaN) => {
    if (!run) return false;
    if (D.lockY) run.vy = 0;
    let dt = clock.ofRun(run, now, dtOverrideMs);
    // (what the hand did in this very frame, as it let go, was so much of it already: `spent` of a slide, and of a turn and a zoom that are let go together each its own part. A rest of a rounding's size is none: a zoom of
    // nothing was taken for one that can go no farther, and the run was over)
    const left = (had) => (dt - had > 1e-3 ? dt - had : 0);
    if (run.spent > 0) {
      dt = left(run.spent);
      run.spent = 0;
      if (!dt) return true;
    }
    if (run.behind) {
      const { behind } = run, over = dt - behind.ms;
      retell(behind);
      makePart(behind, over < 0 ? dt / behind.ms : 1);
      if (over < 0) { behind.ms = -over; return true; }
      run.behind = null;
      dt = left(behind.ms);
      if (!dt) return true;
    }
    if (run.turn) {
      const dtW = run.spun > 0 ? left(run.spun) : dt, dtZ = run.grown > 0 ? left(run.grown) : dt;
      run.spun = run.grown = 0;
      if (run.w && dtW) {
        const ring = onRing(), at = ring || (D.kind !== 'B' && !D.lockY ? D.toPoint(...holdAt(run.cx, run.cy)) : null);
        const spin = travel(Math.abs(run.w) * run.reach, dtW, RUN_TAU, 'spinTail');
        if (ring) onPan([0, 0], [run.w * spin.far, 0], false, false); else if (at) turnOn(at, -run.w * spin.far);
        run.w = at ? run.w * spin.k : 0;
      }
      if (run.z && dtZ) {
        const zoom = travel(Math.abs(run.z) * run.zreach, dtZ, ZOOM_RUN_TAU, 'zoomTail');
        const dLogZRun = run.z * zoom.far;
        const took = onZoom(Math.exp(Math.max(-2, Math.min(2, dLogZRun))), run.zx, run.zy, !!run.fromTwin, undefined, dLogZRun);
        run.z = took === false ? 0 : run.z * zoom.k;
      }
      if (!run.w && !run.z) return endRun();
      return true;
    }
    // (the picture is another stage's, and there is a place that it goes no farther than: before that the run slows down, and ends at it. wall: page-open-hand.js)
    const wall = wallNow();
    if (wall) {
      const far = BRAKES * Math.hypot(run.vx, run.vy), room = wall.room(BRAKES * run.vx, BRAKES * run.vy);
      if (!run.home && room < BRAKES * RUN_END && wall.at) run.home = homeFrom(wall);
      if (run.home) return stepHome(run, dt);
      if (room < far) { if (room < BRAKES * RUN_END) return endRun(); run.vx *= room / far; run.vy *= room / far; }
    }
    const speed = Math.hypot(run.vx, run.vy);
    // Advance only part of the glide while it catches up. Clipping the
    // velocity or the resulting displacement would shorten the throw.
    if (run.releaseStep > 0) {
      const cap = maxSoftStep(run.releaseStep);
      if (speed * dt > cap) {
        dt = cap / speed;
        run.releaseStep = cap;
      } else run.releaseStep = 0;
    }
    let leadFar = 0;
    if (run.leadMs > 0) {
      leadFar = Math.min(dt, run.leadMs);
      run.leadMs -= leadFar;
      dt -= leadFar;
    }
    const { k, far: decayFar } = dt > 0 ? travel(speed, dt, RUN_TAU, 'tail') : { k: 1, far: 0 };
    const far = leadFar + decayFar;
    const finished = run.tail === 1 || !speed;
    const src = 'drag', ax = run.lastX, ay = run.lastY;
    if (onRing()) {
      const Ge = ringNow(), dTh = ringTangentW(run.lastX ?? getCx(), run.lastY ?? getCy(), run.vx, run.vy, Ge) * far;
      if (dTh) onPan([0, 0], [dTh, 0], false, false, src);
    } else if (D.kind === 'H') {
      const G = geom(), unit = G.deep ? deepPx(G.deep) : G.originScale;
      let sx = (run.vx * far) / unit, sy = (-run.vy * far) / unit;
      const sd = Math.hypot(sx, sy);
      if (sd > 12) { sx *= 12 / sd; sy *= 12 / sd; }
      const freshReset = !!run.anew;
      run.anew = false;
      // (one that a wall refuses is over, as a zoom's is: page-disc.js, onPan)
      if ((sx || sy) && !stepAnchoredHyp(D.chart, ax, ay, sx, sy, freshReset, freshReset, src)) return endRun();
    } else if (D.kind === 'S' || (D.kind === 'E' && asBall(D.euclidChart))) {
      const isE = D.kind === 'E', Gs = isE ? getEuclidGeom() : getSphereGeom();
      const stepPxX = run.vx * far, stepPxY = run.vy * far;
      run.vx *= k; run.vy *= k;
      if (!isE && isSheetChart(Gs.chartId)) {
        const sx = stepPxX / Gs.S, sy = -stepPxY / Gs.S;
        if (sx || sy) onPan([0, 0], [sx, sy], false, false, src);
        // (Mercator's strip goes up and down only while its middle line is in sight. Where it stands, the run is over that
        // way: it went on for three seconds over a picture that stood still, and a tap in them only caught it)
        if (sy && Gs.oy !== undefined && getSphereGeom().oy === Gs.oy) run.vy = 0;
      } else if (stepPxX || stepPxY) stepAnchoredS2(isE, Gs, ax, ay, stepPxX, stepPxY, src);
      return finished ? endRun() : true;
    } else if (D.kind !== 'B') {
      const Ge = bentGeom(), sc = planePx(Ge);
      const sx = (run.vx * far) / sc, sy = (-run.vy * far) / sc;
      if (sx || sy) {
        if (Ge && Ge.chartId === PROJ_ID) stepAnchoredProj(Ge, ax, ay, sx, sy, src);
        else onPan([0, 0], [sx, sy], false, false, src);
      }
    }
    run.vx *= k; run.vy *= k;
    return finished ? endRun() : true;
  };
  /**
   * The two fingers' moves since the page was last told of them, made as one: the slide of the point between them,
   * then the turn about the point of the picture that is there now. True if anything was made.
   */
  const queueTwinPair = (t) => {
    if (!twin) return;
    const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
    twin.mask = 0;
    twin.solo = 0;
    if (!a || !b) return;
    const was = twin.was, now = [[a.x, a.y], [b.x, b.y]], isOn = t - twinPairAt < TWIN_PARTNER_MS;
    twin.was = now;
    if (twinPairAt > -1e8) {
      const gap = t - twinPairAt;
      if (gap > 1 && gap < 120) {
        twinGapMs = twinGapMs ? 0.65 * twinGapMs + 0.35 * gap : gap;
        twinBurstGap = gap;
      }
    }
    twinPairAt = t;
    const rawDx = (now[0][0] + now[1][0] - was[0][0] - was[1][0]) / 2;
    const rawDy = D.lockY ? 0 : (now[0][1] + now[1][1] - was[0][1] - was[1][1]) / 2;
    const dx = Math.abs(rawDx) > 1e-9 ? rawDx : 0, dy = Math.abs(rawDy) > 1e-9 ? rawDy : 0;
    const ux = was[1][0] - was[0][0], uy = was[1][1] - was[0][1], vx = now[1][0] - now[0][0], vy = now[1][1] - now[0][1];
    // (the angle from where the line between the two was to where it is: on the glass y runs down, in the picture up.
    // Fingers that all but touch have no line to turn. Frieze strips stay horizontal and vertically centered: lockY
    // disables manual two-finger rotation and locks zoom/slide vertically to the strip centerline.)
    const d0 = Math.hypot(ux, uy), d1 = Math.hypot(vx, vy), apart = d0 > 24 && d1 > 24;
    const turn = (!D.lockY && apart) ? -Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) : 0;
    const rawLogZ = apart ? Math.log(d1 / d0) : 0;
    const dLogZ = Math.abs(rawLogZ) > 1e-6 ? Math.max(-0.5, Math.min(0.5, rawLogZ)) : 0;
    // (what they have done of late, for the one that is left as the other lifts: wentAlong. That one has often stood for the last of their steps)
    const before = isOn ? twin.went : null, late = (v, o) => v + LATE * (o ?? 0);
    twin.went = { dx: late(dx, before?.dx), dy: late(dy, before?.dy), turn: late(turn, before?.turn), steps: now.map((at, i) => [late(at[0] - was[i][0], before?.steps[i][0]), D.lockY ? 0 : late(at[1] - was[i][1], before?.steps[i][1])]) };
    if (!dx && !dy && !turn && !dLogZ) return;
    const r = getRect();
    const x0 = (was[0][0] + was[1][0]) / 2 - r.left, y0 = D.lockY ? getCy() : (was[0][1] + was[1][1]) / 2 - r.top;
    const mx = (now[0][0] + now[1][0]) / 2 - r.left, my = D.lockY ? getCy() : (now[0][1] + now[1][1]) / 2 - r.top;
    if (!twinPend.has) {
      twinPend.has = true;
      twinPend.x0 = x0; twinPend.y0 = y0;
    }
    twinPend.dx += dx; twinPend.dy += dy;
    twinPend.turn += turn; twinPend.dLogZ += dLogZ;
    twinPend.mx = mx; twinPend.my = my;
  };
  const applyTwinSlice = (dx, dy, turn, dLogZ, px0, py0, pmx, pmy) => {
    if (!dx && !dy && !turn && !dLogZ) return false;
    const ring = onRing(), round = ring ? ringTangentW(px0, py0, dx, dy, ringNow(), handNow()?.r, -turn) : 0;
    if (onBand() && !deepNow() && (dx || dy)) {
      wayEnds();
      onPan(bandAt(px0, py0), bandAt(px0 + dx, py0 + dy), true, true);
    } else if (ring) {
      // (by their way and by the line between them in one: with each of the two in full it went twice as far as fingers that go round with it)
      if (round) { wayEnds(); onPan([0, 0], [round, 0], true); }
    } else if (D.kind !== 'B' && (dx || dy)) {
      wayEnds();
      // (as one finger's step, at the place between the two: his note of Sat 5 Dec 2026, 16:45. It was the middle's until Fri 25 Dec, and the place between them slipped, by 21 px in 90 beside the middle of the
      // disc and by 67 in the half-plane. Beside the picture, and in the deep camera, it is slideBy's still)
      if (deepNow() || !(radialNow() || ownBall() || D.toPoint(px0, py0))) slideBy(dx, dy, px0, py0); else applySoftScreenStep(px0, py0, px0 + dx, py0 + dy);
    }
    const py = D.lockY ? getCy() : pmy;
    let grown = 1, turned = 0;
    if (dLogZ) { wayEnds(); const took = onZoom(Math.exp(Math.max(-2, Math.min(2, dLogZ))), pmx, py, true, undefined, dLogZ) !== false; zoomWall = took ? 0 : (dLogZ > 0 ? 1 : -1); if (took) grown = Math.exp(dLogZ); }
    if (D.kind !== 'B' && !D.lockY && turn && !ring) {
      const at = D.toPoint(...holdAt(pmx, py));
      if (at) { turnOn(at, turn, true); turned = onBand() ? 0 : -turn; }
    }
    if (ring) { carryRest(0, 0, 1, round, getCx(), getCy()); carryRest(0, 0, grown, 0, pmx, py); } else carryRest(dx, dy, grown, turned, pmx, py);
    justMade = { dx, dy, turn: ring ? -round : turn, z: dLogZ };
    return true;
  };
  const flushTwin = () => {
    const sx = twinCarry.dx + twinPend.dx;
    const sy = twinCarry.dy + twinPend.dy;
    const st = twinCarry.turn + twinPend.turn;
    const sz = twinCarry.dLogZ + twinPend.dLogZ;
    const px0 = twinCarry.left > 0 ? twinCarry.x : twinPend.x0;
    const py0 = twinCarry.left > 0 ? twinCarry.y : twinPend.y0;
    const pmx = twinPend.has ? twinPend.mx : twinCarry.x + sx;
    const pmy = twinPend.has ? twinPend.my : twinCarry.y + sy;
    emptyTwinPend(); emptyTwinCarry();
    return applyTwinSlice(sx, sy, st, sz, px0, py0, pmx, pmy);
  };
  const stepTwin = (now = performance.now(), dtOverrideMs = NaN, flushAll = false) => {
    if (twin && twin.mask) {
      const other = twin.mask === 1 ? 1 : 0;
      const partnerActive = twin.moveAt[other] > -1e8 && (now - twin.moveAt[other]) < TWIN_PARTNER_MS;
      if (flushAll || twin.mask === 3 || twin.solo > 0 || !partnerActive || (now - twin.firstAt) >= TWIN_SYNC_MS) {
        queueTwinPair(now);
      }
    }
    if (!twinPend.has && twinCarry.left <= 0) {
      twinStepPrev = now;
      return false;
    }
    const dt = clock.since(now, twinStepPrev, dtOverrideMs);
    twinStepPrev = now;
    if (flushAll || !twin || (twinPairAt > -1e8 && now - twinPairAt >= Math.max(36, 1.8 * dt))) return flushTwin();
    if (!twinPend.has) {
      const f = 1 / twinCarry.left;
      const ex = twinCarry.dx * f, ey = twinCarry.dy * f, et = twinCarry.turn * f, ez = twinCarry.dLogZ * f;
      const px0 = twinCarry.x, py0 = twinCarry.y;
      twinCarry.dx -= ex; twinCarry.dy -= ey; twinCarry.turn -= et; twinCarry.dLogZ -= ez;
      twinCarry.x += ex; twinCarry.y += ey;
      twinCarry.left -= 1;
      return applyTwinSlice(ex, ey, et, ez, px0, py0, twinCarry.x, twinCarry.y);
    }
    const burst = twinBurstGap >= 1.75 * dt ? twinBurstGap : 0;
    const ratio = Math.max(twinGapMs, burst) > 0 && dt > 0 ? Math.max(twinGapMs, burst) / dt : 1;
    const k = Math.max(ratio >= 1.45 ? Math.min(3, Math.max(2, Math.round(ratio))) : 1, twinCarry.left > 0 ? twinCarry.left + 1 : 1);
    if (k <= 1) return flushTwin();
    const totDx = twinCarry.dx + twinPend.dx;
    const totDy = twinCarry.dy + twinPend.dy;
    const totTurn = twinCarry.turn + twinPend.turn;
    const totZ = twinCarry.dLogZ + twinPend.dLogZ;
    const px0 = twinCarry.left > 0 ? twinCarry.x : twinPend.x0;
    const py0 = twinCarry.left > 0 ? twinCarry.y : twinPend.y0;
    const ex = totDx / k, ey = totDy / k, et = totTurn / k, ez = totZ / k;
    const nx = px0 + ex, ny = py0 + ey;
    twinCarry.dx = totDx - ex;
    twinCarry.dy = totDy - ey;
    twinCarry.turn = totTurn - et;
    twinCarry.dLogZ = totZ - ez;
    twinCarry.x = nx; twinCarry.y = ny;
    twinCarry.left = k - 1;
    emptyTwinPend();
    return applyTwinSlice(ex, ey, et, ez, px0, py0, nx, ny);
  };
  /** Does a move that the hand has asked for wait for a frame that makes it? */
  const waiting = () => place.moving() || round.moving() || !!pend || softCarry.left > 0 || softPos.active || twinCarry.left > 0 || twinPend.has || !!(twin && twin.mask) || gTurnBurst.active() || wBurst.active() || zBurst.active();
  /** Is the picture still on its way (a swipe being played out, a zoom, a turn, a run, a move of the finger not yet made)? */
  // (carried: does the page take the picture somewhere by itself, frame by frame? page-open-hand.js, the way back)
  D.carried = () => false;
  D.moving = () => D.carried() || levels.isOn() || wheeling || zooming || turning || !!run || !!gest.turn || gest.over || !!softPend.dx || !!softPend.dy || waiting();
  D.holding = () => (pts.size === 1 || !!twin || place.held()) && performance.now() - heldAt < HOLD_MS;
  D.hasHand = () => pts.size > 0 || place.held() || gest.tracker.runs > 0;
  /** Do two fingers have hold of the picture, whether they move or not: on the glass, or on a trackpad in Safari, which tells when they are lifted? (Of a trackpad's pinch in Chrome, a wheel's to the page, nobody tells the end.) */
  D.pinched = () => !!twin || gest.tracker.runs > 0;
  /**
   * Where the hand is that moves the picture, or last was (a run, a swipe being played out): { x, y, r }, px of the
   * picture's frame; r is half of how far two fingers are apart, 0 for one finger, a mouse, a wheel (whose hand is
   * the pointer) or a trackpad's twist. Null before any hand. A page that keeps a picture by a point asks it: what
   * a slide is to be made into there depends on where the hand is (page-camera.js, movePattern, of a rosette). The run two
   * fingers leave is led from where the two were, with their distance, so that it sets out as it went under them;
   * a finger that stays on longer leads its own.
   * One finger or pen on the glass is played out through the screen-space smoother (stepSoftPos), a little behind the
   * pointer, so softPos is the exact place the picture has reached under it. A mouse is played out through stepHardDrag
   * and reported the same way.
   */
  D.hand = () => {
    if (isOwn) return { x: softPos.x, y: softPos.y, r: 0 };
    const h = handNow() || handWas;
    if (!h) return null;
    if (h.soft && softPos.has && (pts.size === 1 || (!pts.size && softPos.active))) return { x: softPos.x, y: softPos.y, r: h.r };
    const way = pts.size === 1 ? pend : pts.size ? null : run?.behind;       // (a mouse's, and what it left as it let go)
    const left = !h.soft && way && D.kind === 'E' && (!D.euclidChart || D.euclidChart === 'plane') ? D.scaleE : 0;
    const mx = left ? (way.to[0] - way.from[0]) * left : 0, my = left ? (way.to[1] - way.from[1]) * left : 0;
    return { x: h.x - mx, y: h.y + my, r: h.r };
  };
  D.isAutonomous = () => !!run && pts.size === 0 && !pend;
  // Wheel events can already contain OS inertia. Only the end of input to
  // our filter is observable. Never interpret that as a finger lifting.
  D.panPhase = () => {
    if (zooming || turning || gest.turn || gTurnBurst.active() || pts.size > 2 || place.on()) return null;
    if (pts.size) {
      const p = pts.values().next().value;
      if (p.painting) return null;
      const source = pts.size === 2 ? 'pair' : sourceOf(p);
      return { source, seq: contactSeq, held: true };
    }
    if (run?.releaseSource) return { source: run.releaseSource, seq: contactSeq, held: false };
    if (wheeling && swipeTrack.kind === 'wheel') {
      return { source: 'wheel', seq: wheelInput, stream: swipeTrack.seq, until: swipeTrack.at + SWIPE_GAP_MS };
    }
    return null;
  };
  /** Direction and kind of the latest trackpad wheel swipe or fling, for Play heading tracking and steering. */
  D.swipeInfo = () => ({
    seq: swipeTrack.seq,
    kind: swipeTrack.kind,
    dir: swipeTrack.dir ? swipeTrack.dir.slice() : null,
    px: swipeTrack.px,
    netPx: Math.hypot(swipeTrack.netX, swipeTrack.netY),
    steering: swipeTrack.steering,
  });
  /** One frame of the zoom being played out via exponential smoothing; true while there is more to come. */
  const stepZoom = (now, dtOverrideMs = NaN) => {
    if (!zooming) return false;
    const dt = clock.step(now, zPrev, dtOverrideMs);
    zPrev = now;
    const fed = zBurst.take(nominalFrameMs(dt));
    if (fed) { zNotch.add(fed.b0); zRem += fed.r0; }
    let step = 0;
    if (zRem || zLead) {
      const a = 1 - Math.exp(-dt / ZOOM_TAU);
      const m = zRem * a; zRem -= m; zLead += m;
      const s = zLead * a; zLead -= s; step += s;
    }
    // (a hand that comes down on the way nearer after two taps holds its own place, and the rest of the way is about that, wherever the picture has brought it by now. It was about the tapped one: what a finger took hold of a tenth of a second
    // after them went 110 px from it)
    if (zTap.isOn() && handNow()) { const { x, y } = D.hand(); zAnchor = pend?.px?.[0] ?? [x, y]; }
    step = zNotch.play(dt, step) + zTap.step(dt);
    const moreMouse = zNotch.on() || zTap.isOn();
    if (!moreMouse && zPrevLog > 0) {
      const cap = Math.max(0.025, zPrevLog * 2.0);
      if (Math.abs(step) > cap) {
        const keep = cap / Math.abs(step);
        zLead += step * (1 - keep);
        step *= keep;
      }
    }
    let moreCrisp = Math.abs(zRem) >= ZOOM_EPS || Math.abs(zLead) >= ZOOM_EPS;
    if (!moreCrisp && (zRem || zLead)) { step += zRem + zLead; zRem = zLead = 0; }
    const more = moreCrisp || moreMouse || zBurst.active();
    zPrevLog = Math.abs(step);
    if (step) {
      const ax = zAnchor ? zAnchor[0] : getCx();
      const ay = D.lockY ? getCy() : (zAnchor ? zAnchor[1] : getCy());
      const took = onZoom(Math.exp(Math.max(-2, Math.min(2, step))), ax, ay, false, zoomSource, step) !== false;
      if (took) {
        zoomWall = 0;
      } else {
        zoomWall = step > 0 ? 1 : -1;
        // (a double tap in a picture that is as near as it comes, or all but: it says so by giving way a little and coming back. tapFrom: once)
        if (zoomSource === 'tap' && step > 0 && D.zoom < (1 + GIVES) * tapFrom) {
          tapFrom = zRem = zLead = 0; zNotch.clear(); zTap.give();
          return true;
        }
        // At a zoom ceiling or floor (e.g. z=8 on sphere/plane, z=32 on H, z=0.35 min), drop any remaining
        // queued zoom pushing into the same wall so zooming does not hold D.moving()/paneAnimating() true
        // across frames that draw nothing and freeze Clocks/Draw animation (n-1212-195919).
        const restZ = zBurst.active() ? zBurst.drainAll() : null;
        const rest = zNotch.plus(zRem + zLead) + zTap.left() + (restZ ? restZ.b0 + restZ.r0 : 0);
        if (step * rest >= 0) {
          dropZoom(); onPanEnd();
          return false;
        }
        if (restZ) zBurst.push(restZ.b0, 0, restZ.r0, 0, now, now);
      }
    }
    if (!more) { endZoom(); onPanEnd(); }
    return more;
  };
  /** One frame of discrete mouse Shift+wheel rotation played out via 3-stage C1 smoothing; true while more to come. */
  const stepTurn = (now, dtOverrideMs = NaN) => {
    if (!turning) return false;
    const dt = clock.step(now, tPrev, dtOverrideMs);
    tPrev = now;
    const step = tNotch.play(dt, 0), more = tNotch.on();
    if (step) {
      const ax = tAnchor ? tAnchor[0] : getCx();
      const ay = tAnchor ? tAnchor[1] : getCy();
      const at = D.kind !== 'B' && !D.lockY ? (turnsAt(ax, ay) || D.toPoint(getCx(), getCy())) : null;
      if (at) {
        handTurns(ax, ay, at, step);
      } else {
        clearTurn(); onPanEnd();
        return false;
      }
    }
    if (!more) { clearTurn(); onPanEnd(); }
    return more;
  };
  /** One frame of the swipe being played out; true while there is more to come. */
  const stepWheel = (now, dtOverrideMs = NaN) => {
    if (!wheeling) return false;
    const dt = clock.step(now, wPrev, dtOverrideMs);
    wPrev = now;
    const fed = wBurst.take(nominalFrameMs(dt));
    if (fed) { wm0x += fed.b0; wm0y += fed.b1; rem[0] += fed.r0; rem[1] += fed.r1; }
    if (D.lockY) { rem[1] = 0; lead[1] = 0; wm0y = wm1y = wm2y = 0; }
    let sx = 0, sy = 0;
    const eps = wheelKind === 'H' ? WHEEL_EPS : leastStep(2.5e-5, 0.1), slowEps = leastStep(MOUSE_PAN_EPS, 0.03);
    if (rem[0] || rem[1] || lead[0] || lead[1]) {
      const a = 1 - Math.exp(-dt / WHEEL_TAU), mx = rem[0] * a, my = rem[1] * a;
      rem[0] -= mx; rem[1] -= my; lead[0] += mx; lead[1] += my;
      const stepX = lead[0] * a, stepY = lead[1] * a;
      lead[0] -= stepX; lead[1] -= stepY; sx += stepX; sy += stepY;
    }
    let moreMousePan = Math.hypot(wm0x, wm0y) + Math.hypot(wm1x, wm1y) + Math.hypot(wm2x, wm2y) >= slowEps;
    if (wm0x || wm0y || wm1x || wm1y || wm2x || wm2y) {
      const am = 1 - Math.exp(-dt / MOUSE_PAN_TAU);
      const m0x = wm0x * am, m0y = wm0y * am; wm0x -= m0x; wm0y -= m0y; wm1x += m0x; wm1y += m0y;
      const m1x = wm1x * am, m1y = wm1y * am; wm1x -= m1x; wm1y -= m1y; wm2x += m1x; wm2y += m1y;
      const px = wm2x * am, py = wm2y * am; wm2x -= px; wm2y -= py; sx += px; sy += py;
      moreMousePan = Math.hypot(wm0x, wm0y) + Math.hypot(wm1x, wm1y) + Math.hypot(wm2x, wm2y) >= slowEps;
      if (!moreMousePan) { sx += wm0x + wm1x + wm2x; sy += wm0y + wm1y + wm2y; wm0x = wm1x = wm2x = wm0y = wm1y = wm2y = 0; }
    }
    if (!moreMousePan && wPrevPx > 0 && wPxPerUnit > 0) {
      const magPx = Math.hypot(sx, sy) * wPxPerUnit;
      const capPx = Math.max(8, wPrevPx * 2.0);
      if (magPx > capPx) {
        const keep = capPx / magPx;
        lead[0] += sx * (1 - keep);
        lead[1] += sy * (1 - keep);
        sx *= keep;
        sy *= keep;
      }
    }
    const moreCrisp = Math.hypot(rem[0], rem[1]) >= eps || Math.hypot(lead[0], lead[1]) >= eps;
    if (!moreCrisp && (rem[0] || rem[1] || lead[0] || lead[1])) { sx += rem[0] + lead[0]; sy += rem[1] + lead[1]; rem = [0, 0]; lead = [0, 0]; }
    const more = moreCrisp || moreMousePan || wBurst.active();
    wPrevPx = wPxPerUnit > 0 ? Math.hypot(sx, sy) * wPxPerUnit : 0;
    const ax = wAnchor ? wAnchor[0] : NaN, ay = wAnchor ? wAnchor[1] : NaN;
    if (wheelKind === 'H' && !onRing()) {
      if (sx || sy) {
        const wasFresh = way.fresh;
        way.fresh = false;
        // (one that a wall refuses is over, and what the system plays on of it is not heard: swipe)
        if (!stepAnchoredHyp(wheelChart, ax, ay, sx, sy, way.straight, wasFresh, 'wheel')) {
          walled = { seq: swipeTrack.seq, until: swipeTrack.at + PLAYS_ON, x: sx, y: sy };
          wheeling = false; clearPan(); wPrev = 0; onPanEnd();
          return false;
        }
      }
    } else if ((wheelKind === 'S' && !isSheetChart(wheelChart)) || (wheelKind === 'E' && asBall(wheelChart))) {
      if (sx || sy) {
        const isE = wheelKind === 'E', Gs = isE ? getEuclidGeom() : getSphereGeom();
        const sc = ownBall() || Gs.originScale || getRpx();
        // (a trackpad's own run comes as the wheel's, and nothing tells it from the fingers: it comes to the same place, a sixth of what is left at a picture)
        const wall = isE && !D.wall ? wallNow() : null, far = Math.hypot(sx, sy) * sc, held = wall ? Math.min(1, wall.room(sx, -sy) / (6 * far)) : 1;
        stepAnchoredS2(isE, Gs, ax, ay, sx * sc * held, -sy * sc * held, 'wheel');
      }
    } else if (wheelKind !== 'B' && (sx || sy)) {
      const Ge = wheelKind === 'E' && wheelChart && wheelChart !== 'plane' ? getEuclidGeom() : null;
      if (Ge && Ge.chartId === PROJ_ID) stepAnchoredProj(Ge, ax, ay, sx, sy, 'wheel');
      else onPan([0, 0], [sx, sy], false, false, 'wheel');
    }
    if (!more) { wheeling = false; wPrev = 0; wPrevPx = 0; wAnchor = null; wBurst.reset(); onPanEnd(); }
    return more;
  };
  /**
   * One frame (now: its time, ms; dtOverrideMs: paced nominal step): the finger's moves since the last one are made,
   * and a swipe or a fling goes one step on. True while the page should ask for another frame: there is more to come
   * without the finger, or a hand is down and at work (HOLD_MS).
   */
  D.step = (now, dtOverrideMs = NaN) => {
    const hd = stepHardDrag(now, dtOverrideMs), pl = stepPlace(now, dtOverrideMs), rd = stepRound(now, dtOverrideMs);
    stepSoftDrag(now, dtOverrideMs);
    const tw = stepTwin(now, dtOverrideMs), sp = stepSoftPos(now, dtOverrideMs), gs = stepGesture(now, dtOverrideMs);
    const g = stepRun(now, dtOverrideMs); justMade = null;
    const w = stepWheel(now, dtOverrideMs), z = stepZoom(now, dtOverrideMs), tr = stepTurn(now, dtOverrideMs);
    // (a wheel under a hand that turns the picture: the pattern stands upright at other turns then)
    if (g || w || z || tr) round.anew();
    // (what the hand does of this picture is made: a strip goes level under it by itself, strip-level.js)
    const wasOn = levels.isOn(), lv = levels.step(Number.isFinite(dtOverrideMs) && dtOverrideMs > 0 ? dtOverrideMs : clock.ms, D.hasHand() && `${contactSeq} ${pts.size}`);
    if (wasOn && !lv) onPanEnd();
    return g || w || z || tr || tw || gs || hd || sp || pl || rd || lv || waiting() || D.holding();
  };
  /** Drop every move still on its way (the page shows another pattern, or the same one from its opening place). but: 'zoom', that one goes on. */
  D.stop = (but = null) => {
    pend = null; resetHardDrag(); last = null; mouseSeenInside = false; mouseOutPt = null;
    run = null; twinGo = null; round.drop(); place.drop();
    wheeling = false; resetWheelCadence(); clearPan(); wBurst.hardReset(); wPrev = 0;
    if (but !== 'zoom') { dropZoom(); zBurst.hardReset(); zoomWall = 0; }
    clearTurn(); clearTimeout(shiftRest);
    resetSoftDrag(); resetTwinCadence(); clearSwipeTrack(); walled = null;
    if (twin) { twin.mask = 0; twin.solo = 0; }
    gReset(); gTurnBurst.hardReset(); gest.turn = 0; gest.made = false; gest.over = false;
    wayEnds();
  };
  /** How much farther the picture may run on by itself: { room(x, y) }, so many px of that way (open-wall.js, wallOf); null: as far as it likes (page-open-hand.js, onSheet). */
  D.wall = null;
  /** Every pointer that is down on the picture is let go of, and a pinch too, with nothing of it running on: what they hold goes to another stage, and none of them would be heard to lift here. */
  D.letGo = () => {
    for (const [pointerId, { x, y }] of [...pts]) up({ type: 'pointercancel', pointerId, clientX: x, clientY: y });
    if (place.on()) { place.letGo(); onPanEnd(); }
    gForget();
  };
  /** For the checks: are two fingers holding the picture? */
  D.twin = () => !!twin;
  /** For the checks: what the hand that turns the picture about its middle has done (turn-hand.js, state), or null. */
  D.turnHand = () => round.state();
  /** What stands upright where that hand has the picture come to rest, and the middle of the turn, px: { of, by, glow, middle } (turn-hand.js, sign), or null. */
  D.turnSign = () => { const sign = round.sign(); return sign && { ...sign, middle: round.middle(), elsewhere: roundElsewhere }; };
  canvas.addEventListener('wheel', D.wheel, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) canvas.addEventListener(type, D.gesture, { passive: false });
  // (a run whose end never came here is not waited for: the pointer gone from the picture, or the window from the front, ends it)
  canvas.addEventListener('pointerleave', gForget);
  if (typeof window !== 'undefined') window.addEventListener('blur', gForget);
  // Suppress iPadOS long-press Look Up / Copy callout and text selection on the pattern canvas.
  canvas.addEventListener('contextmenu', (ev) => { ev.preventDefault(); });
  canvas.addEventListener('selectstart', (ev) => { ev.preventDefault(); });
  canvas.addEventListener('touchstart', (ev) => { if (ev.target === canvas) ev.preventDefault(); }, { passive: false });
}
