// pattern-gestures.js — pointer, wheel, inertia, two-finger touch, and Safari trackpad gesture controller
// extracted from disc.js. Attaches all input handlers and motion stepping methods directly onto the disc object `D`.

import { dist, fromDisc, toDisc } from './hyp.js';
import { isRadialChart } from './radial-chart.js';
import { EUCLID_CHART_IDS } from './euclid-chart.js';
import { flingVelocity, gestureReleaseVelocity, GEST_R, createTwinTracker, twinWindow as sharedTwinWindow, TWIN_LIFT, TWIN_SLIDES, TWIN_MIX, stampOf } from './release.js';
import { createWheelKind, wheelLooks, wheelZoom, wheelTurn } from './wheel-kind.js';
import { createWheelRoute, wheelIsPinch, ctrlHeld, wheelModHeld } from './wheel-route.js';

/**
 * Wire pointer, wheel, inertia, two-finger pinch/rotate, and Safari gesture listeners onto `canvas` and `D`.
 * Preserves `createDisc(...)`'s external API verbatim.
 */
/** Shift and a slide of two fingers over the picture: radians of turn for a pixel, and how long after the last of it the turn is over, ms. */
export const SHIFT_TURN = Math.PI / 520, SHIFT_REST = 180;
/** Shift-drag rotation: magnetic snap radius (radians), minimum pointer distance from centre (px), and canonical symmetry angles (radians). */
export const SHIFT_SNAP_RAD = (4.5 * Math.PI) / 180;
export const SHIFT_SNAP_MIN_R = 8;
export const SHIFT_SNAP_ANGLES = Object.freeze([0, 45, 60, 90, 120, 135, 180, 225, 240, 270, 300, 315].map((d) => (d * Math.PI) / 180));
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Snap a cumulative rotation angle (radians) to the nearest target in `targets` (modulo 2π)
 * when within `snapRad`, preserving winding so deltas never jump across ±π.
 */
export function snapTurnAngle(raw, targets = SHIFT_SNAP_ANGLES, snapRad = SHIFT_SNAP_RAD) {
  if (!Number.isFinite(raw) || !targets || !targets.length || !(snapRad > 0)) {
    return { angle: raw, snapped: false, target: NaN };
  }
  let best = NaN, bestAbs = Infinity, bestDiff = 0;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!Number.isFinite(t)) continue;
    const diff = wrapPi(raw - t);
    const ad = Math.abs(diff);
    if (ad < bestAbs) { bestAbs = ad; bestDiff = diff; best = t; }
  }
  if (bestAbs <= snapRad) return { angle: raw - bestDiff, snapped: true, target: best };
  return { angle: raw, snapped: false, target: NaN };
}

export function attachPatternGestures(
  canvas,
  D,
  { getRect, getWheelRect, invalidateRect, getRpx, getCx, getCy, geom, sphereGeom = null, euclidGeom = null, scaleAt },
  {
    onTap = () => {},
    onPan = () => {},
    onPanEnd = () => {},
    onReset = () => {},
    onMotion = () => {},
    onTurn = () => {},
    onZoom = () => {},
    getSnapAngles = () => null,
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
  const RUN_TAU = 500, RUN_MIN = 0.08, RUN_MAX = 12, RUN_END = 0.02, CATCH_SPEED = 0.15, CATCH_LEFT = 12;
  const TAIL_V = 3 * RUN_END;
  const maxSoftStep = previous => Math.max(4, previous * 1.5);
  const sTailInt = (u) => u - u * u + (u * u * u) / 3;
  const sTailVel = (u) => { const w = 1 - u; return w * w; };
  if (D.lockY === undefined) D.lockY = false;
  const calm = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pts = new Map();
  let contactSeq = 0, wheelInput = 0;
  let moved = 0, last = null, pend = null, trail = [], run = null, caught = false;
  let mouseSeenInside = false, mouseOutPt = null;
  let twin = null, many = false, shiftDrag = null;
  const canShiftRotate = (ev) => !!(
    ev && ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey
    && ev.pointerType === 'mouse' && ev.button === 0
    && D.kind !== 'B' && !D.lockY && !onBand()
    && !(D.kind === 'E' && getEuclidGeom().chartId === 3)
  );
  const TWIN_SYNC_MS = 22, TWIN_PARTNER_MS = 50;
  const twinPend = { dx: 0, dy: 0, turn: 0, dLogZ: 0, x0: 0, y0: 0, mx: 0, my: 0, has: false };
  const twinCarry = { dx: 0, dy: 0, turn: 0, dLogZ: 0, x: 0, y: 0, left: 0 };
  let twinPairAt = -1e9, twinGapMs = 0, twinBurstGap = 0, twinStepPrev = 0;
  const resetTwinCadence = () => {
    twinPend.dx = 0; twinPend.dy = 0; twinPend.turn = 0; twinPend.dLogZ = 0; twinPend.has = false;
    twinCarry.dx = 0; twinCarry.dy = 0; twinCarry.turn = 0; twinCarry.dLogZ = 0; twinCarry.left = 0;
    twinPairAt = -1e9; twinGapMs = 0; twinBurstGap = 0; twinStepPrev = 0;
  };
  const makeTwin = (ids) => ({
    ids,
    was: ids.map((id) => [pts.get(id).x, pts.get(id).y]),
    dirty: false,
    mask: 0,
    moveAt: [-1e9, -1e9],
    firstAt: 0,
    solo: 0,
    tracker: createTwinTracker(),
    get trail() { return this.tracker.trail; },
  });
  const SPIN_MAX = (2 * Math.PI) / RUN_TAU;
  const ZOOM_RUN_TAU = 250, ZOOM_RUN_MAX = Math.LN2 / ZOOM_RUN_TAU;
  let twinGo = null;
  let handWas = null;
  const handNow = () => {
    if (twin) {
      const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
      if (a && b) { const r = getRect(); return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top, r: Math.hypot(b.x - a.x, b.y - a.y) / 2 }; }
    }
    if (pts.size === 1) { const q = pts.values().next().value; if (!q.painting) { const r = getRect(); return { x: q.x - r.left, y: q.y - r.top, r: 0, soft: !!q.soft }; } }
    return null;
  };
  // Pairs wait until both fingers update (release.js createTwinTracker) before stamping trail, avoiding half-step speed inflation.
  const twinMark = (id) => {
    const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
    if (!a || !b) return;
    twin.tracker.mark(a.x, a.y, b.x, b.y, performance.now(), id);
  };
  const twinWhole = () => { twin.tracker.finish(); };
  const twinWindow = (tr, lockY = false) => (calm ? null : sharedTwinWindow(tr, { now: performance.now(), lockY }));
  const twinFar = (end, rc, fx, fy, lockY = false) => {
    const ux = (end.d / 2) * Math.cos(end.a), uy = (end.d / 2) * Math.sin(end.a);
    const mx = end.x - rc.left - fx, my = lockY ? 0 : end.y - rc.top - fy;
    return Math.max(Math.hypot(mx + ux, my + uy), Math.hypot(mx - ux, my - uy));
  };
  const twinSpeed = (tr) => {
    const w = twinWindow(tr, D.lockY);
    if (!w || w.slid <= TWIN_SLIDES * Math.max(w.parted, w.arc)) return null;
    let vx = w.sx / w.dt, vy = w.sy / w.dt;
    const sp = Math.hypot(vx, vy);
    if (sp < RUN_MIN) return null;
    if (sp > RUN_MAX) { vx *= RUN_MAX / sp; vy *= RUN_MAX / sp; }
    return { vx, vy };
  };
  const twinStill = (first, end, da, s) => {
    const co = s * Math.cos(da), si = s * Math.sin(da), det = (1 - co) * (1 - co) + si * si;
    if (!(det > 1e-9)) return null;
    const bx = end.x - (co * first.x - si * first.y), by = end.y - (si * first.x + co * first.y);
    return [((1 - co) * bx - si * by) / det, (si * bx + (1 - co) * by) / det];
  };
  const reachFrom = (x, y) => { const rc = getRect(), W = rc.width || 2 * getCx(), H = rc.height || 2 * getCy(); return Math.max(Math.hypot(x, y), Math.hypot(W - x, y), Math.hypot(x, H - y), Math.hypot(W - x, H - y)); };
  const onCanvas = (rc, x, y, lockY = false) => {
    const W = rc.width || 2 * getCx(), H = rc.height || 2 * getCy();
    return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= W && (lockY || (y >= 0 && y <= H));
  };
  const twinSpin = (tr) => {
    if (D.lockY || D.kind === 'B') return null;
    const wv = twinWindow(tr, false);
    if (!wv || !(wv.end.d > 24 && wv.first.d > 24)) return null;
    if (!(wv.arc >= TWIN_MIX * wv.parted) || wv.slid > TWIN_SLIDES * Math.max(wv.arc, wv.parted)) return null;
    let w = wv.da / wv.dt;
    const k = 1 / (2 * Math.tan(wv.da / 2)), rc = getRect();
    let cx = (wv.first.x + wv.end.x) / 2 - wv.sy * k - rc.left, cy = (wv.first.y + wv.end.y) / 2 + wv.sx * k - rc.top;
    if (!onCanvas(rc, cx, cy) || !D.toPoint(cx, cy)) { cx = wv.end.x - rc.left; cy = wv.end.y - rc.top; if (!D.toPoint(cx, cy)) return null; }
    const far = twinFar(wv.end, rc, cx, cy, false);
    if (Math.abs(w) * far < RUN_MIN) return null;
    if (Math.abs(w) > SPIN_MAX) w = Math.sign(w) * SPIN_MAX;
    return { w, cx, cy, r: far, reach: reachFrom(cx, cy), first: wv.first, end: wv.end, da: wv.da };
  };
  const twinJoin = (spin, zoom) => {
    const c = twinStill(spin.first, spin.end, spin.da, zoom.s), rc = getRect();
    if (!c) return;
    const x = c[0] - rc.left, y = c[1] - rc.top;
    if (!onCanvas(rc, x, y) || !D.toPoint(x, y)) return;
    spin.cx = zoom.zx = x; spin.cy = zoom.zy = y; spin.reach = zoom.zreach = reachFrom(x, y);
  };
  const twinZoom = (tr) => {
    if (D.kind === 'B') return null;
    const wv = twinWindow(tr, D.lockY);
    if (!wv || !(wv.end.d > 24 && wv.first.d > 24)) return null;
    if (!(wv.parted >= TWIN_MIX * wv.arc) || wv.slid > TWIN_SLIDES * Math.max(wv.arc, wv.parted)) return null;
    const s = wv.end.d / wv.first.d;
    let z = Math.log(s) / wv.dt;
    if (!Number.isFinite(z) || !z) return null;
    const rc = getRect(), still = twinStill(wv.first, wv.end, 0, s);
    let zx = (still ? still[0] : wv.end.x) - rc.left, zy = D.lockY ? getCy() : (still ? still[1] : wv.end.y) - rc.top;
    if (!onCanvas(rc, zx, zy, D.lockY) || !D.toPoint(zx, zy)) { zx = wv.end.x - rc.left; zy = D.lockY ? getCy() : wv.end.y - rc.top; if (!D.toPoint(zx, zy)) return null; }
    const far = twinFar(wv.end, rc, zx, zy, D.lockY);
    if (Math.abs(z) * far < RUN_MIN) return null;
    if (Math.abs(z) > ZOOM_RUN_MAX) z = Math.sign(z) * ZOOM_RUN_MAX;
    return { z, zx, zy, zr: far, zreach: reachFrom(zx, zy), s };
  };
  const HOLD_MS = 80;
  let heldAt = -1e9;
  const SWIPE_STEER_PX = 52, SWIPE_COH_PX = 35, SWIPE_GAP_MS = 250, SWIPE_DECAY_PX = 120;
  let swipeSeq = 0;
  const swipeTrack = { seq: 0, kind: 'none', netX: 0, netY: 0, dirX: 0, dirY: 0, px: 0, dir: null, steering: false, at: -1e9 };
  const clearSwipeTrack = () => {
    swipeTrack.kind = 'none'; swipeTrack.netX = 0; swipeTrack.netY = 0;
    swipeTrack.dirX = 0; swipeTrack.dirY = 0; swipeTrack.px = 0;
    swipeTrack.dir = null; swipeTrack.steering = false; swipeTrack.at = -1e9;
  };
  const recordFlingSwipe = (vx, vy, at = performance.now(), lastX = getCx(), lastY = getCy()) => {
    let mx = vx, my = D.lockY ? 0 : -vy;
    if (D.kind === 'E' && D.euclidChart === 'ring') {
      const Ge = getEuclidGeom();
      const w = ringTangentW(lastX, lastY, vx, vy, Ge);
      mx = w * (Ge.ringMid || 0.54 * getRpx());
      my = 0;
    }
    const sp = Math.hypot(mx, my);
    if (!(sp > 1e-6)) return;
    swipeSeq++;
    const farPx = sp * RUN_TAU;
    swipeTrack.seq = swipeSeq;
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
  const local = (ev) => { const r = getRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  // Straight-swipe detector (`way`): straight trackpad swipes re-anchor bearings (`anew`) to eliminate
  // rounding wiggle in H; curved rounds keep origin bearings so closed loops remain drift-free.
  const WAY_PX = 160, WAY_HAIR = 1.5, WAY_REST = 1200, WAY_MOST = 400;
  const way = { steps: [], at: -1e9, straight: false, fresh: false };
  /** The fingers of a swipe go on by (dx, dy) px of the screen at the time t (ms). */
  const wayGoes = (dx, dy, t) => {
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
  const wayEnds = () => { way.steps.length = 0; way.at = -1e9; way.straight = false; way.fresh = false; };
  const DRAG_TAU = 22, DRAG_EPS = 1e-4;
  let dragPrev = 0, dragFresh = false, dragMissed = 0;
  const resetHardDrag = () => { dragPrev = 0; dragFresh = false; dragMissed = 0; };
  const distCoord = (a, b) => {
    if (!a || !b) return 0;
    if (a.length === 3 || b.length === 3) return Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
    if (D.kind === 'H' && D.chart === 'uhp') {
      const v0 = Math.max(1e-6, a[1]), v1 = Math.max(1e-6, b[1]);
      return Math.hypot((b[0] - a[0]) / v0, Math.log(v1 / v0));
    }
    if (D.kind === 'H' && D.chart === 'band') {
      const c = Math.max(0.07, Math.min(Math.cos(a[1]), Math.cos(b[1])));
      return Math.hypot(b[0] - a[0], b[1] - a[1]) / c;
    }
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (D.kind === 'H') {
      const r2 = Math.max(a[0] * a[0] + a[1] * a[1], b[0] * b[0] + b[1] * b[1]);
      return (2 * d) / Math.max(1e-4, 1 - r2);
    }
    return d;
  };
  const lerpCoord = (a, b, f) => {
    if (!a || !b || !(f > 0)) return a;
    if (f >= 1) return b;
    if (a.length === 3 || b.length === 3) {
      const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * f;
      const l = Math.hypot(x, y, z);
      if (l < 1e-6) {
        const ox = Math.abs(a[2] || 0) < 0.9 ? -a[1] : 0, oy = Math.abs(a[2] || 0) < 0.9 ? a[0] : -(a[2] || 0), oz = Math.abs(a[2] || 0) < 0.9 ? 0 : a[1];
        const ol = Math.hypot(ox, oy, oz) || 1, ang = Math.PI * f, ca = Math.cos(ang), sa = Math.sin(ang);
        return [a[0] * ca + (ox / ol) * sa, a[1] * ca + (oy / ol) * sa, (a[2] || 0) * ca + (oz / ol) * sa];
      }
      return [x / l, y / l, z / l];
    }
    if (D.kind === 'H' && D.chart === 'uhp' && a[1] > 1e-9 && b[1] > 1e-9) {
      return [a[0] + (b[0] - a[0]) * f, D.lockY ? a[1] : a[1] * Math.pow(b[1] / a[1], f)];
    }
    return [a[0] + (b[0] - a[0]) * f, D.lockY ? a[1] : a[1] + (b[1] - a[1]) * f];
  };
  const flush = () => { if (!pend) { resetHardDrag(); return false; } const p = pend; pend = null; resetHardDrag(); wayEnds(); onPan(p.from, p.to); return true; };
  const stepHardDrag = (now, dtOverrideMs = NaN) => {
    if (!pend) { resetHardDrag(); return false; }
    if (pts.size !== 1) return flush();
    let dt = 16.6667;
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) dt = Math.min(50, Math.max(2, dtOverrideMs));
    else if (dragPrev > 0 && now > dragPrev) dt = Math.min(50, Math.max(2, now - dragPrev));
    dragPrev = now;
    if (!(distCoord(pend.from, pend.to) >= DRAG_EPS)) return flush();
    const baseF = 1 - Math.exp(-dt / DRAG_TAU);
    if (dragFresh) {
      dragFresh = false;
      dragMissed = 0;
      const mid = lerpCoord(pend.from, pend.to, baseF), from = pend.from;
      pend.from = mid;
      wayEnds();
      onPan(from, mid);
      if (distCoord(pend.from, pend.to) < DRAG_EPS) flush();
      return true;
    }
    dragMissed += 1;
    if (dragMissed >= 3) return flush();
    const gapF = Math.min(0.82, 1.45 * baseF);
    const mid = lerpCoord(pend.from, pend.to, gapF), from = pend.from;
    pend.from = mid;
    wayEnds();
    onPan(from, mid);
    if (distCoord(pend.from, pend.to) < DRAG_EPS) flush();
    return true;
  };
  const getSphereGeom = () => {
    if (sphereGeom) return sphereGeom();
    const sc = D.sphereChart || 'globe';
    const chartId = sc === 'stereo' ? 1 : sc === 'peirce' ? 2 : sc === 'projdisc' ? 3 : sc === 'lambert' ? 4 : 0;
    const R = getRpx();
    return { chart: sc, chartId, Rpx: R, S: R, originScale: chartId === 3 || chartId === 4 ? 0.5 * R : R };
  };
  const getEuclidGeom = () => (euclidGeom ? euclidGeom() : {
    chart: D.euclidChart || 'plane',
    chartId: EUCLID_CHART_IDS[D.euclidChart] ?? 0,
    originScale: D.scaleE,
    Rpx: getRpx(),
    ringMid: 0.54 * getRpx(),
  });
  // THE BAND (chart.js). Its places are [along, up], the strip's own measure, and a point of the pattern stays under the
  // hand that holds it, along the strip and across it: every step of a hand is handed on as the two places it goes
  // between. A step with no hand on the picture, a wheel's and a coast's, is the middle's. Off the edges the hand holds
  // the last place short of them.
  const onBand = () => D.kind === 'H' && D.chart === 'band';
  // THE RADIAL VIEWS (radial-chart.js). Far from the middle such a picture is pressed thin across its radius: a point
  // held there and carried a finger's width sideways would go many of the plane's units, and the whole picture would
  // whirl. So in them every hand slides the picture as if it held the middle (a wheel's step and a coast's are the
  // middle's in every chart), and turns it about the middle. A zoom, by two fingers, a wheel or the card, is about the
  // middle too: the picture is a disc about it, and the place under the hand is kept by no slide of the plane.
  const radialNow = () => D.kind === 'H' && isRadialChart(D.chart);
  /** A turn by `a` about what a hand is on, or about the picture's middle in a radial view. */
  const turnOn = (at, a) => { const mid = radialNow() ? D.toPoint(getCx(), getCy()) : null; onTurn((mid || at).p, a); };
  const BAND_EDGE = 1.5;
  const bandAt = (x, y) => { const G = geom(); return G.upright ? [(G.cy - y) / G.S, Math.max(-BAND_EDGE, Math.min(BAND_EDGE, (G.cx - x) / G.S))] : [(x - G.cx) / G.S, Math.max(-BAND_EDGE, Math.min(BAND_EDGE, (G.cy - y) / G.S))]; };
  /** Where the middle's point comes to that goes sx along the strip and sy up, in the plane's own unit. */
  const bandStep = (sx, sy) => [sx, Math.atan(Math.sinh(sy))];
  /** How much faster the middle goes up and down than a hand at the height y does that carries the pattern. */
  const bandRise = (y) => { const G = geom(); return Math.min(2.5, 1 / Math.max(0.1, Math.cos((G.cy - y) / G.S))); };
  const activeChart = () => (D.kind === 'S' ? (D.sphereChart || 'globe') : D.kind === 'E' ? (D.euclidChart || 'plane') : D.chart);
  const coordAt = (at, x, y) => {
    if (!at) return null;
    if (D.kind === 'H' && D.chart === 'uhp') { const G = geom(); return [(x - G.cx) / G.S, (G.y0 - y) / G.S]; }
    if (onBand()) return bandAt(x, y);
    if (D.kind === 'S') {
      if (D.sphereChart === 'stereo' || D.sphereChart === 'projdisc' || D.sphereChart === 'lambert') return at.p;
      if (D.sphereChart === 'peirce') return at.pq || at.z;
    }
    if (D.kind === 'E' && D.euclidChart && D.euclidChart !== 'plane') {
      const Ge = getEuclidGeom();
      if (Ge.chartId === 1) {
        const dx = x - getCx(), dy = y - getCy(), maxR = 0.96 * Ge.Rpx, r = Math.hypot(dx, dy);
        if (r > maxR && r > 1e-9) {
          const sc = maxR / r;
          const clamped = D.toPoint(getCx() + dx * sc, getCy() + dy * sc);
          if (clamped) return clamped.z;
        }
        return at.z;
      }
      if (Ge.chartId === 2) {
        if (at.s2) return at.s2;
        const ux = (x - getCx()) / Ge.Rpx, uy = -(y - getCy()) / Ge.Rpx;
        const r2 = ux * ux + uy * uy;
        if (r2 >= 1) { const r = Math.sqrt(r2) || 1; return [ux / r, uy / r, 0]; }
        return [ux, uy, Math.sqrt(1 - r2)];
      }
      if (Ge.chartId === 3) {
        return [Number.isFinite(at.ringTheta) ? at.ringTheta : Math.atan2(x - getCx(), -(y - getCy())), 0];
      }
    }
    return at.z;
  };
  /** What the fingers have painted since the page opened: strokes begun, moves of a stroke handed on, taps (for the checks). */
  const painted = { strokes: 0, moves: 0, taps: 0 };
  D.painted = () => ({ ...painted });
  const edgePoint = (x0, y0, x1, y1, wantFromStart) => {
    let lo = 0, hi = 1, best = null, bx = x0, by = y0;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) * 0.5;
      const mx = x0 + (x1 - x0) * mid, my = y0 + (y1 - y0) * mid;
      const pt = D.toPoint(mx, my);
      if (wantFromStart) {
        if (pt) { lo = mid; best = pt; bx = mx; by = my; } else hi = mid;
      } else {
        if (pt) { hi = mid; best = pt; bx = mx; by = my; } else lo = mid;
      }
    }
    return best ? { at: best, x: bx, y: by } : null;
  };
  const stepCoord = (fromAt, fx, fy, toAt, tx, ty, prevZ = null) => {
    const from = prevZ || coordAt(fromAt, fx, fy);
    let to = coordAt(toAt, tx, ty);
    if (!from || !to) return null;
    if (D.kind === 'E' && D.euclidChart === 'ring') {
      to = [from[0] + Math.atan2(Math.sin(to[0] - from[0]), Math.cos(to[0] - from[0])), 0];
    }
    if (D.lockY) to = [to[0], from[1]];
    return { from, to };
  };
  const down = (ev) => {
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
        pts.set(only[0], { x: only[1].x, y: only[1].y, soft: true });
        moved = 0; pend = null; invalidateRect(); caught = false;
      } else {
        const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen';
        try { (ev.target && ev.target.setPointerCapture ? ev.target : canvas).setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the paint works without */ }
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
    // (in a radial view a mouse's drag goes the soft way too: that way is told in px, which the middle's step is made of)
    const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen' || radialNow(), busy = !!run || wheeling || softPos.active;
    const originScale = D.kind === 'H'
      ? geom().originScale
      : D.kind === 'S'
      ? (D.sphereChart === 'peirce' ? getSphereGeom().S : getSphereGeom().originScale)
      : D.kind === 'E' && D.euclidChart && D.euclidChart !== 'plane'
      ? getEuclidGeom().originScale
      : D.scaleE;
    const panLeft = Math.hypot(rem[0], rem[1]) + Math.hypot(lead[0], lead[1])
      + Math.hypot(wm0x, wm0y) + Math.hypot(wm1x, wm1y) + Math.hypot(wm2x, wm2y);
    const softLeft = softPos.active ? Math.hypot(softPos.rx + softPos.lx, softPos.ry + softPos.ly) : 0;
    const fast = (run ? (run.turn ? Math.max(Math.abs(run.w) * run.r, Math.abs(run.z) * run.zr) : Math.hypot(run.vx, run.vy)) : 0) > CATCH_SPEED || panLeft * originScale > CATCH_LEFT || softLeft > CATCH_LEFT;
    const endDirect = (!!(run && run.direct) || softPos.active) && !wheeling;
    if (busy) {
      run = null;
      clearPan();
      resetSoftDrag();
      if (endDirect) onPanEnd();
    }
    if (turning) clearTurn();
    try { (ev.target && ev.target.setPointerCapture ? ev.target : canvas).setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the drag works without */ }
    contactSeq++;
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY });
    if (pts.size === 1) {
      moved = 0; pend = null; resetHardDrag(); resetSoftDrag(); resetTwinCadence(); invalidateRect(); caught = busy && fast; many = false; twin = null; twinGo = null; shiftDrag = null;
      clearSwipeTrack();
      const [x, y] = local(ev), t = performance.now(), at = D.toPoint(x, y);
      if (canShiftRotate(ev)) {
        const cx = getCx(), cy = getCy();
        const dx = x - cx, dy = y - cy;
        const hasAng = Math.hypot(dx, dy) >= SHIFT_SNAP_MIN_R;
        const custom = typeof getSnapAngles === 'function' ? getSnapAngles() : null;
        shiftDrag = {
          active: true,
          pointerId: ev.pointerId,
          cx, cy,
          hasAng,
          prevAng: hasAng ? Math.atan2(dy, dx) : 0,
          rawTurn: 0,
          appliedTurn: 0,
          snapped: false,
          targets: Array.isArray(custom) && custom.length ? custom : SHIFT_SNAP_ANGLES,
        };
        last = null; mouseSeenInside = false; mouseOutPt = null; trail = [];
        heldAt = t; onMotion();
        return;
      }
      if (soft) {
        // Touch and pen track the grabbed point under the pointer through a smoothed screen coordinate (n-1214-152434).
        last = null; mouseSeenInside = false; mouseOutPt = null;
        initSoftPos(x, y);
        trail = [{ x, y, t, s: stampOf(ev), z: at ? coordAt(at, x, y) : null, p: at ? at.p : null }];
      } else {
        last = at ? { z: coordAt(at, x, y), p: at.p, x, y } : null;
        mouseSeenInside = !!at;
        mouseOutPt = at ? null : { x, y };
        trail = last ? [{ x, y, t, s: stampOf(ev), z: last.z, p: last.p }] : [];
      }
      heldAt = t; onMotion();
    } else {
      // (a second finger: the two hold the picture between them, twin above; a third changes nothing, and the two
      // that came first go on. A mouse or a pencil with a finger: nothing moves until one alone is left.)
      shiftDrag = null;
      flush(); flushSoftDrag(); flushSoftPos(); last = null; trail = []; many = true;
      if (pts.size === 2 && [...pts.values()].every((q) => q.soft && !q.painting)) { resetTwinCadence(); twin = makeTwin([...pts.keys()]); twinGo = null; twinMark(); heldAt = performance.now(); onMotion(); }
    }
  };
  const move = (ev) => {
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
    const starting = moved <= 5 && !many;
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
        twin.dirty = true;
        twinMark(ev.pointerId);
        if (twin.mask === 3) queueTwinPair(t);
        heldAt = t; onMotion();
      }
      return;
    }
    if (D.kind === 'B') return;
    if (moved <= 5) return;
    if (shiftDrag && shiftDrag.active && shiftDrag.pointerId === ev.pointerId) {
      const [x, y] = local(ev), dx = x - shiftDrag.cx, dy = y - shiftDrag.cy, t = performance.now();
      if (Math.hypot(dx, dy) < SHIFT_SNAP_MIN_R) return;
      const ang = Math.atan2(dy, dx);
      if (!shiftDrag.hasAng) {
        shiftDrag.prevAng = ang;
        shiftDrag.hasAng = true;
        heldAt = t;
        return;
      }
      const dPtr = wrapPi(ang - shiftDrag.prevAng);
      shiftDrag.prevAng = ang;
      shiftDrag.rawTurn += -dPtr;
      const snapped = snapTurnAngle(shiftDrag.rawTurn, shiftDrag.targets, SHIFT_SNAP_RAD);
      shiftDrag.snapped = snapped.snapped;
      const delta = snapped.angle - shiftDrag.appliedTurn;
      heldAt = t;
      if (Math.abs(delta) > 1e-7) {
        const mid = D.toPoint(shiftDrag.cx, shiftDrag.cy);
        if (mid) {
          run = null; clearSwipeTrack(); wayEnds();
          handWas = { x, y, r: 0 };
          turnOn(mid, delta);
          shiftDrag.appliedTurn = snapped.angle;
          onMotion();
        }
      }
      return;
    }
    if (p.soft) {
      const [x, y] = local(ev), at = D.toPoint(x, y), t = performance.now();
      heldAt = t;
      const ty = D.lockY && trail.length ? trail[0].y : y;
      trail.push({ x, y: ty, t, s: stampOf(ev), z: at ? coordAt(at, x, y) : null, p: at ? at.p : null });
      while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
      // Keep the queued target anchored to exact local CSS pointer coordinates so tap-tolerance release,
      // 2->1 transitions, and rim crossings never accumulate drift.
      const queuedX = softPos.x + softPos.rx + softPos.lx + softPend.dx + softCarry.dx;
      const queuedY = softPos.y + softPos.ry + softPos.ly + softPend.dy + softCarry.dy;
      const dx = x - queuedX, dy = D.lockY ? 0 : y - queuedY;
      queueSoftDrag(dx, dy, t);
      return;
    }
    const [x, y] = local(ev), at = D.toPoint(x, y), now = at ? { z: coordAt(at, x, y), p: at.p, x, y } : null, t = performance.now();
    // (the moves of one frame are made as one, in D.step: a pointer that exits/re-enters across a chart rim
    // clips symmetrically to the boundary so round trips keep 0 px slip, while starting outside does not jump)
    if (last && now) {
      if (D.kind === 'E' && D.euclidChart === 'ring') {
        now.z = [last.z[0] + Math.atan2(Math.sin(now.z[0] - last.z[0]), Math.cos(now.z[0] - last.z[0])), 0];
      }
      heldAt = t;
      const zFrom = pend ? pend.from : last.z;
      const zNow = D.lockY ? [now.z[0], zFrom[1]] : now.z;
      const ty = D.lockY && trail.length ? trail[0].y : y;
      trail.push({ x, y: ty, t, s: stampOf(ev), z: zNow, p: now.p });
      while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
      pend = { from: zFrom, to: zNow };
      dragFresh = true;
      dragMissed = 0;
      mouseSeenInside = true;
      mouseOutPt = null;
      onMotion();
    } else if (last && !now) {
      const edge = edgePoint(last.x, last.y, x, y, true);
      if (edge) {
        const zFrom = pend ? pend.from : last.z;
        const sc = stepCoord(null, last.x, last.y, edge.at, edge.x, edge.y, zFrom);
        if (sc) {
          pend = { from: zFrom, to: sc.to };
          dragFresh = true;
          dragMissed = 0;
          onMotion();
        }
      }
      mouseOutPt = { x, y };
    } else if (now) {
      if (mouseSeenInside && mouseOutPt) {
        const edge = edgePoint(mouseOutPt.x, mouseOutPt.y, x, y, false);
        if (edge) {
          flush();
          const sc = stepCoord(edge.at, edge.x, edge.y, at, x, y);
          if (sc) {
            if (D.kind === 'E' && D.euclidChart === 'ring') now.z = sc.to;
            pend = sc;
            dragFresh = true;
            dragMissed = 0;
            onMotion();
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
  const softLeadMs = (lag, vx, vy) => {
    if (!lag) return 0;
    const v2 = vx * vx + vy * vy;
    return v2 > 1e-9 ? Math.max(0, Math.min(80, (lag.x * vx + lag.y * vy) / v2)) : 0;
  };
  const resolveReleaseAnchor = (direct, end, isSoft) => {
    const pick = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return D.toPoint(x, y) ? [x, y] : null;
    };
    if (isSoft && softPos.has) {
      const hit = pick(softPos.x, softPos.y);
      if (hit) return hit;
    }
    const rc = !direct && typeof getRect === 'function' ? getRect() : null;
    const ex = rc ? end.x - rc.left : end.x;
    const ey = rc ? end.y - rc.top : end.y;
    const endHit = pick(ex, ey);
    if (endHit) return endHit;
    for (let i = trail.length - 1; i >= 0; i--) {
      const pt = trail[i];
      if (!pt.p) continue;
      const px = rc ? pt.x - rc.left : pt.x;
      const py = rc ? pt.y - rc.top : pt.y;
      const hit = pick(px, py);
      if (hit) return hit;
    }
    return [NaN, NaN];
  };
  /**
   * A pointer lets go while it moves: the picture runs on. True if it does. `up`: the letting go's own time.
   * All the times here are the events' own (`s`), not the times the page came to hear of them.
   */
  const fling = (direct = false, up = NaN, carry = null, isPen = false, softLag = null, isSoft = false) => {
    // (the speed it sets out with, by the 3D views' rule, with the peak of an accelerating whip so that a slower approach
    // does not dilute it: release.js)
    const fv = flingVelocity(trail, up, { isPen, min: RUN_MIN, lockY: D.lockY, tailPeak: true });
    if (!fv) return false;
    const { first, end, dt } = fv;
    let { vx, vy } = fv;
    const s = fv.speed;
    if (calm) {
      let lx = end.x, ly = end.y;
      if (!direct && typeof getRect === 'function') { const rc = getRect(); lx = end.x - rc.left; ly = end.y - rc.top; }
      recordFlingSwipe(vx, vy, Number.isFinite(up) ? up : performance.now(), lx, ly);
      return false;
    }
    if (s > RUN_MAX) { vx *= RUN_MAX / s; vy *= RUN_MAX / s; }
    const [lastX, lastY] = resolveReleaseAnchor(direct, end, isSoft);
    // A mouse lift already moved the picture from the last filtered place to the pointer. At the drag's
    // speed, how much of the next frame has that used? Start the coast in the time left, at its full speed.
    const span = carry ? distCoord(first.z, end.z) : 0;
    const spent = span > DRAG_EPS ? dt * distCoord(carry.from, carry.to) / span : 0;
    const leadMs = softLeadMs(softLag, vx, vy);
    // Keep the last displayed step across the reset of the drag filter.
    // The first picture after a lift uses the same limit as a held stroke.
    const releaseStep = isSoft && !many && softPos.active ? softPos.prevMag : 0;
    const fresh = !!(isSoft && softPos.fresh);
    run = { vx, vy, prev: 0, direct, lastX, lastY, spent, leadMs, releaseStep, anew: fresh,
      releaseSource: isPen ? 'pen' : isSoft ? 'touch' : 'mouse' };
    recordFlingSwipe(vx, vy, Number.isFinite(up) ? up : performance.now(), Number.isFinite(lastX) ? lastX : getCx(), Number.isFinite(lastY) ? lastY : getCy());
    // (D.hand: the run is led from where the finger let go, whole; what was still to be played of the finger's own
    // way goes with it)
    if (handWas && handWas.soft) handWas = { x: handWas.x, y: handWas.y, r: handWas.r };
    onMotion();
    return true;
  };
  const up = (ev) => {
    const p = pts.get(ev.pointerId);
    // (one of two fingers lets go: what the two did since the last frame is made first, while both are still known.
    // It was asked for after the finger was forgotten, and so was never made: the picture ended a frame's worth of
    // the fingers' way short of them, and a turn or a zoom as much)
    if (p && !p.painting && twin && twin.ids.includes(ev.pointerId)) stepTwin(performance.now(), NaN, true);
    // (where the hand is as it lets go, for D.hand: the pair while both are still known, this finger alone)
    const pairHand = p && !p.painting && twin && twin.ids.includes(ev.pointerId) ? handNow() : null;
    const lone = p && !p.painting ? (() => { const r = getRect(); return { x: p.x - r.left, y: p.y - r.top, r: 0, soft: !!p.soft }; })() : null;
    pts.delete(ev.pointerId);
    if (!p) return;
    if (p.painting) {
      const [x, y] = local(ev), at = D.toPoint(x, y), tap = p.moved <= 5 && ev.type === 'pointerup';
      if (tap && at) painted.taps++;
      onPaintEnd(ev.pointerId, tap, at, at ? 1 / scaleAt(at.p) : 0, [x, y], ev);
      return;
    }
    const carry = pend;
    flush();
    flushSoftDrag();
    // (one of the two lets go: what they did is done, and the one that is left goes on alone from where it is)
    if (twin && twin.ids.includes(ev.pointerId)) {
      const lifts = ev.type === 'pointerup' && D.kind !== 'B';
      twinWhole();
      const spin = lifts ? twinSpin(twin.trail) : null, zoom = lifts ? twinZoom(twin.trail) : null;
      if (spin && zoom) twinJoin(spin, zoom);
      twinGo = { at: performance.now(), go: lifts ? twinSpeed(twin.trail) : null, spin, zoom };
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
          initSoftPos(remPt.x - rc.left, remPt.y - rc.top);
        }
      }
      return;
    }
    const pair = twinGo; twinGo = null;
    if (shiftDrag && shiftDrag.pointerId === ev.pointerId) {
      shiftDrag = null;
      if (moved <= 5 && ev.type === 'pointerup') {
        if (!caught) { const [x, y] = local(ev), at = D.toPoint(x, y) || (D.toRimPoint && D.toRimPoint(x, y)); if (at) onTap(at.p, 1 / scaleAt(at.p)); }
      } else {
        onPanEnd();
      }
      return;
    }
    const softLag = softPos.active ? { x: softPos.rx + softPos.lx, y: softPos.ry + softPos.ly } : null;
    // (the run of a pair is the pair's, and is led from where the pair was; any other is this finger's own)
    const pairRun = !!(many && pair && performance.now() - pair.at < TWIN_LIFT);
    if (lone && !pairRun) handWas = lone;
    if (D.kind === 'B') { if (many) onPanEnd(); return; }
    if (many) {                                                             // (two fingers that came down and went up again chose nothing)
      if (!(ev.type === 'pointerup' && p.soft && moved > 5)) { resetSoftDrag(); onPanEnd(); return; }
      // (the two of a pair are up, one a moment after the other: the run is the pair's, or there is none. A finger
      // that stayed on longer runs on as one finger does)
      if (pairRun) {
        resetSoftDrag();
        if (pair.go) { run = { vx: pair.go.vx, vy: pair.go.vy, prev: 0, direct: true, releaseSource: 'pair', leadMs: softLeadMs(softLag, pair.go.vx, pair.go.vy) }; recordFlingSwipe(pair.go.vx, pair.go.vy, performance.now()); onMotion(); }
        // (a turn, a zoom, or both: one run, `turn`, with the speed of each; a speed of 0 is a part it has not)
        else if (pair.spin || pair.zoom) {
          const sp = pair.spin || { w: 0, cx: 0, cy: 0, r: 0, reach: 0 }, zm = pair.zoom || { z: 0, zx: 0, zy: 0, zr: 0, zreach: 0 };
          const zmZ = zm.z && zoomWall && zm.z * zoomWall > 0 ? 0 : zm.z;
          if (sp.w || zmZ) {
            run = { vx: 0, vy: 0, prev: 0, direct: true, turn: true, fromTwin: true, w: sp.w, cx: sp.cx, cy: sp.cy, r: sp.r, reach: sp.reach, z: zmZ, zx: zm.zx, zy: zm.zy, zr: zm.zr, zreach: zm.zreach };
            onMotion();
          } else {
            onPanEnd();
          }
        } else {
          onPanEnd();
        }
      } else if (fling(true, stampOf(ev), null, !!p.pen, softLag, true)) {
        resetSoftDrag();
      } else if (!softPos.active) {
        onPanEnd();
      }
      return;
    }
    if (moved <= 5 && ev.type === 'pointerup') { resetSoftDrag(); if (!caught) { const [x, y] = local(ev), at = D.toPoint(x, y) || (D.toRimPoint && D.toRimPoint(x, y)); if (at) onTap(at.p, 1 / scaleAt(at.p)); } }
    else if (p.soft) {
      if (ev.type === 'pointerup' && fling(true, stampOf(ev), null, !!p.pen, softLag, true)) resetSoftDrag();
      else if (ev.type !== 'pointerup') { resetSoftDrag(); onPanEnd(); }
      else if (!softPos.active) onPanEnd();
    }
    else if (!(ev.type === 'pointerup' && fling(true, stampOf(ev), carry))) onPanEnd(); // (kind: 'mouse')
  };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  /**
   * A pointer event that fell on a canvas lying under this one (the page's pane, which would make of it a drag of
   * its own): taken here instead, as this canvas's own. True if it was taken (the page then keeps it from the pane).
   */
  D.pointer = (ev) => {
    if (ev.type === 'pointerdown') { if (D.kind === 'B' && ev.pointerType !== 'touch') return false; if (ev.pointerType === 'mouse' && ev.button !== 0) return false; down(ev); return true; }
    if (!pts.has(ev.pointerId)) return false;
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
  // Discrete mouse wheel notches arrive 40-100 ms apart; a 3-stage C1 critically-damped
  // filter bridges rapid notches or stepped trackpad bursts (inter-arrival >= 22 ms) into a
  // continuous exponential glide without sawtooth jerks, while crisp trackpad gestures stay on 2-stage.
  const MOUSE_ZOOM_TAU = 52, MOUSE_ZOOM_EPS = 5e-5;
  const MOUSE_PAN_TAU = 52, MOUSE_PAN_EPS = 1e-5;
  const MOUSE_TURN_TAU = 52, MOUSE_TURN_EPS = 1e-4;
  const WHEEL_STEPPED_MIN_MS = 22, WHEEL_STEPPED_GAP_MS = 250;
  let lastWheel = -1e9, rem = [0, 0], lead = [0, 0], wPrev = 0, wAnchor = null, wm0x = 0, wm1x = 0, wm2x = 0, wm0y = 0, wm1y = 0, wm2y = 0, frameMs = 8.3333, frameN = 0, lastGoodDt = 0, wheeling = false, wheelKind = 'H', wheelChart = 'disc';
  let wPxPerUnit = 0, wPrevPx = 0;
  let zRem = 0, zLead = 0, zm0 = 0, zm1 = 0, zm2 = 0, zPrev = 0, zPrevLog = 0, zooming = false, zAnchor = null, zoomWall = 0;
  let tm0 = 0, tm1 = 0, tm2 = 0, tPrev = 0, turning = false, tAnchor = null;
  const createBurstBuffer = (minStallMs = 36) => {
    const pend = { b0: 0, b1: 0, r0: 0, r1: 0, count: 0, minT: Infinity, maxT: -Infinity, has: false };
    const carry = { b0: 0, b1: 0, r0: 0, r1: 0, left: 0 };
    let evAt = -1e9, recvAt = -1e9, burstGap = 0, idleFrames = 0;
    const reset = () => {
      pend.b0 = pend.b1 = pend.r0 = pend.r1 = 0;
      pend.count = 0; pend.minT = Infinity; pend.maxT = -Infinity; pend.has = false;
      carry.b0 = carry.b1 = carry.r0 = carry.r1 = 0; carry.left = 0;
      burstGap = 0; idleFrames = 0;
    };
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
    const take = (nomDt) => {
      const hasCarry = carry.left > 0 || Math.abs(carry.b0) + Math.abs(carry.b1) + Math.abs(carry.r0) + Math.abs(carry.r1) > 1e-9;
      if (!pend.has && !hasCarry) { idleFrames += 1; return null; }
      if (!pend.has) {
        const f = carry.left > 1 ? 1 / carry.left : 1;
        const b0 = carry.b0 * f, b1 = carry.b1 * f, r0 = carry.r0 * f, r1 = carry.r1 * f;
        carry.b0 -= b0; carry.b1 -= b1; carry.r0 -= r0; carry.r1 -= r1;
        carry.left = carry.left > 1 ? carry.left - 1 : 0;
        if (carry.left === 0) carry.b0 = carry.b1 = carry.r0 = carry.r1 = 0;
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
        const bleed = !hasCarry ? 1
          : (Math.abs(carry.b0) + Math.abs(carry.b1) + Math.abs(carry.r0) + Math.abs(carry.r1) < 1e-6) ? 1
          : (carry.b0 * pend.b0 + carry.b1 * pend.b1 + carry.r0 * pend.r0 + carry.r1 * pend.r1 < 0) ? 1
          : 0.15;
        const cb0 = carry.b0 * bleed, cb1 = carry.b1 * bleed, cr0 = carry.r0 * bleed, cr1 = carry.r1 * bleed;
        carry.b0 -= cb0; carry.b1 -= cb1; carry.r0 -= cr0; carry.r1 -= cr1;
        const leftMag = Math.abs(carry.b0) + Math.abs(carry.b1) + Math.abs(carry.r0) + Math.abs(carry.r1);
        carry.left = leftMag > 1e-6 ? Math.max(1, carry.left - 1) : 0;
        if (carry.left === 0) carry.b0 = carry.b1 = carry.r0 = carry.r1 = 0;
        b0 = pend.b0 + cb0; b1 = pend.b1 + cb1; r0 = pend.r0 + cr0; r1 = pend.r1 + cr1;
      }
      pend.b0 = pend.b1 = pend.r0 = pend.r1 = 0;
      pend.count = 0; pend.minT = Infinity; pend.maxT = -Infinity; pend.has = false;
      burstGap = 0; idleFrames = 0;
      return { b0, b1, r0, r1 };
    };
    const drainAll = () => {
      const out = { b0: carry.b0 + pend.b0, b1: carry.b1 + pend.b1, r0: carry.r0 + pend.r0, r1: carry.r1 + pend.r1 };
      reset();
      return out;
    };
    const active = () => pend.has || carry.left > 0 || Math.abs(carry.b0) + Math.abs(carry.b1) + Math.abs(carry.r0) + Math.abs(carry.r1) > 1e-9;
    return { push, take, drainAll, active, reset, hardReset };
  };
  const wBurst = createBurstBuffer(36), zBurst = createBurstBuffer(36), gTurnBurst = createBurstBuffer(28);
  const clearPan = () => {
    rem = [0, 0]; lead = [0, 0];
    wm0x = wm1x = wm2x = wm0y = wm1y = wm2y = 0;
    wPrevPx = 0;
    wBurst.reset();
    wAnchor = null;
  };
  const clearTurn = () => {
    turning = false;
    tm0 = tm1 = tm2 = 0;
    tPrev = 0;
    tAnchor = null;
  };
  const sampleFrameMs = (raw) => {
    if (raw >= 3 && raw <= 35) {
      const k = frameN < 6 ? 0.5 : 0.15;
      frameMs = frameN === 0 ? raw : frameMs * (1 - k) + raw * k;
      frameN++;
    }
  };
  const nominalFrameMs = (dt) => (frameN > 0 ? frameMs : (lastGoodDt > 0 ? lastGoodDt : (dt <= 35 ? dt : 16.6667)));
  // Held-finger/pen touch cadence smoother + screen-space point-under-pointer tracker (n-1214-152434):
  // spreads out-of-phase 60/120 Hz pointermove bursts across ~1 frame and smoothly advances the local screen point
  // through a 2-stage 24 ms filter before mapping `(old, next)` via `D.toPoint` + `coordAt` -> `onPan(from, to)`,
  // so touch and pen keep the exact grabbed point under the pointer on every chart, matching mouse with zero slip.
  const SOFT_EPS = 1e-3;
  const softPend = { dx: 0, dy: 0 }, softCarry = { dx: 0, dy: 0, left: 0 };
  const softPos = { has: false, active: false, fresh: false, seenInside: false, x: 0, y: 0, rx: 0, ry: 0, lx: 0, ly: 0, prev: 0, prevMag: 0, lastX: 0, lastY: 0, frames: 0 };
  let softMoveAt = -1e9, softGapMs = 0, softStepPrev = 0;
  let softLastX = 0, softLastY = 0, softFrames = 0;
  const initSoftPos = (x, y) => {
    softPos.has = true; softPos.active = false;
    softPos.fresh = D.kind === 'H' && D.chart !== 'uhp' && D.chart !== 'band' && Math.hypot(x - getCx(), y - getCy()) <= 0.25 * getRpx();
    softPos.seenInside = !!D.toPoint(x, y);
    softPos.x = x; softPos.y = y;
    softPos.rx = 0; softPos.ry = 0; softPos.lx = 0; softPos.ly = 0;
    softPos.prev = 0; softPos.prevMag = 0; softPos.lastX = 0; softPos.lastY = 0; softPos.frames = 0;
  };
  const resetSoftDrag = () => {
    softPend.dx = 0; softPend.dy = 0;
    softCarry.dx = 0; softCarry.dy = 0; softCarry.left = 0;
    softPos.has = false; softPos.active = false; softPos.fresh = false; softPos.seenInside = false;
    softPos.rx = 0; softPos.ry = 0; softPos.lx = 0; softPos.ly = 0;
    softPos.prev = 0; softPos.prevMag = 0; softPos.lastX = 0; softPos.lastY = 0; softPos.frames = 0;
    softMoveAt = -1e9; softGapMs = 0; softStepPrev = 0; softLastX = softLastY = softFrames = 0;
  };
  const applySoftScreenStep = (oldX, oldY, newX, newY) => {
    if (D.kind === 'B') return;
    if (oldX === newX && oldY === newY) return;
    if (radialNow()) {
      // (the middle's step: as far as the hand went, at the middle's scale)
      const k = 1 / Math.max(1e-9, geom().originScale);
      const sx = (newX - oldX) * k, sy = -(newY - oldY) * k;
      if (softPos.fresh) { softPos.fresh = false; onPan([0, 0], [0, 0], true, true); }
      wayEnds();
      const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
      for (let i = 0; i < parts; i++) onPan([0, 0], fingerAt([sx / parts, sy / parts]), i + 1 < parts, true);
      return;
    }
    let a = D.toPoint(oldX, oldY), b = D.toPoint(newX, newY);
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
    if (softPos.fresh) {
      softPos.fresh = false;
      onPan([0, 0], [0, 0], true, true);
    }
    wayEnds();
    onPan(sc.from, sc.to, false, false);
  };
  const pushSoftDelta = (sx, sy) => {
    if (!sx && !sy) return;
    if (D.lockY) { sy = 0; if (!sx) return; }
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
    softPend.dx = 0; softPend.dy = 0;
    softCarry.dx = 0; softCarry.dy = 0; softCarry.left = 0;
    if (sx || sy) pushSoftDelta(sx, sy);
  };
  const flushSoftPos = () => {
    if (!softPos.active) return;
    const dx = softPos.rx + softPos.lx, dy = softPos.ry + softPos.ly;
    softPos.rx = 0; softPos.ry = 0; softPos.lx = 0; softPos.ly = 0;
    softPos.active = false; softPos.prev = 0; softPos.prevMag = 0; softPos.lastX = 0; softPos.lastY = 0; softPos.frames = 0;
    if (dx || dy) {
      const oldX = softPos.x, oldY = softPos.y;
      softPos.x += dx; softPos.y += dy;
      applySoftScreenStep(oldX, oldY, softPos.x, softPos.y);
    }
  };
  const stepSoftPos = (now, dtOverrideMs = NaN) => {
    if (!softPos.active) return false;
    const dt = stepDt(now, softPos.prev, dtOverrideMs);
    softPos.prev = now;
    if (D.lockY) { softPos.ry = 0; softPos.ly = 0; }
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const mx = softPos.rx * a, my = softPos.ry * a;
    softPos.rx -= mx; softPos.ry -= my;
    softPos.lx += mx; softPos.ly += my;
    let sx = softPos.lx * a, sy = softPos.ly * a;
    softPos.lx -= sx; softPos.ly -= sy;
    if (pts.size === 1 && !twin && now - softMoveAt < 36) {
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
    // Bound abrupt per-frame acceleration during fast strokes so motion-blur shutters keep a full soft end,
    // returning any excess to softPos.lx/ly so zero displacement is lost and final pointer lock remains exact.
    if (softPos.prevMag > 0 && pts.size === 1 && !twin) {
      const mag = Math.hypot(sx, sy);
      const cap = maxSoftStep(softPos.prevMag);
      if (mag > cap) {
        const keep = cap / mag;
        softPos.lx += sx * (1 - keep);
        softPos.ly += sy * (1 - keep);
        sx *= keep;
        sy *= keep;
      }
    }
    softPos.prevMag = Math.hypot(sx, sy);
    const more = Math.hypot(softPos.rx, softPos.ry) >= SOFT_EPS || Math.hypot(softPos.lx, softPos.ly) >= SOFT_EPS;
    if (!more) {
      sx += softPos.rx + softPos.lx; sy += softPos.ry + softPos.ly;
      softPos.rx = softPos.ry = softPos.lx = softPos.ly = 0;
    }
    const oldX = softPos.x, oldY = softPos.y;
    softPos.x += sx; softPos.y += sy;
    if (sx || sy) applySoftScreenStep(oldX, oldY, softPos.x, softPos.y);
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
    if (softMoveAt > -1e8) {
      const gap = t - softMoveAt;
      if (gap > 1 && gap < 120) softGapMs = softGapMs ? 0.65 * softGapMs + 0.35 * gap : gap;
    }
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
    let dt = frameMs;
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) {
      dt = Math.min(50, Math.max(2, dtOverrideMs));
    } else if (softStepPrev) {
      const raw = now - softStepPrev;
      dt = raw > 0 ? Math.min(50, Math.max(2, raw)) : frameMs;
    }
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
  // A single missed sample must not send an entire trackpad gesture through the
  // much longer mouse filter. Identify a stepped stream by two successive gaps.
  // Once moving, crossfade *new* deltas over 300 ms so the old filter can drain
  // without a dip or surge. Each delta is counted exactly once, even on reversal.
  let lastWheelEvAt = -1e9, lastRoute = '', gaps = 0, prevSlow = false, stepped = 0;
  const resetWheelCadence = () => { gaps = stepped = 0; lastWheelEvAt = -1e9; };
  const steppedShare = (when, route) => {
    const gap = when - lastWheelEvAt;
    if (route !== lastRoute || gap < 0 || gap > WHEEL_STEPPED_GAP_MS) {
      resetWheelCadence();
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
    } else {
      zm0 += dLogZ * bridge;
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
    tm0 += dTurn;
    tAnchor = [x, y];
    if (!turning) { turning = true; tPrev = 0; }
    onMotion();
  };
  D.zoomBy = (dLogZ, x = getCx(), y = getCy()) => queueZoom(dLogZ, x, y);
  /** A turn asked for by a control (the view's card): played out as the wheel's turn is, about the picture's middle.
   *  A positive turn takes the picture anticlockwise on the screen. */
  D.turnBy = (dTurn, x = getCx(), y = getCy()) => queueTurn(dTurn, x, y);
  const fingerAt = (v) => { const d = Math.hypot(v[0], v[1]); if (d < 1e-12) return [0, 0]; const r = Math.tanh(d / 2) / d; return [v[0] * r, v[1] * r]; };
  /** Map a wheel-filter step (sx, sy) at normalized disc/klein pointer (u, v) via the chart Jacobian to a geodesic step. */
  const hypWheelStep = (chart, u, v, sx, sy) => {
    const isKlein = chart === 'klein';
    const maxR2 = isKlein ? 0.9998 : 0.9985;
    let r2 = u * u + v * v;
    if (!Number.isFinite(r2)) return null;
    if (r2 > maxR2) {
      const s = Math.sqrt(maxR2 / r2);
      u *= s; v *= s; r2 = maxR2;
    }
    let p, vx, vy, vz;
    if (isKlein) {
      const inv = 1 - r2;
      const pz = 1 / Math.sqrt(inv);
      const pz3 = pz / inv;
      const dot = u * sx + v * sy;
      p = [u * pz, v * pz, pz];
      vx = pz * sx + dot * pz3 * u;
      vy = pz * sy + dot * pz3 * v;
      vz = dot * pz3;
    } else {
      const inv = 1 - r2;
      const inv2 = inv * inv;
      const dot = u * sx + v * sy;
      p = fromDisc(u, v);
      vx = (inv * sx + 2 * u * dot) / inv2;
      vy = (inv * sy + 2 * v * dot) / inv2;
      vz = (2 * dot) / inv2;
    }
    const d2 = vx * vx + vy * vy - vz * vz;
    if (!(d2 > 1e-24)) return null;
    const d = Math.sqrt(d2);
    const cap = d > 12 ? 12 / d : 1;
    return { p, v: [vx * cap, vy * cap, vz * cap], d: d * cap, from: toDisc(p) };
  };
  /** A swipe goes on by (dx, dy), as a wheel tells of it (css pixels; the picture goes the other way), at the time `when`. */
  let panSource = 'drag';
  const swipe = (dx, dy, when, bridge = 0, source = 'drag', ax = NaN, ay = NaN, recvNow = NaN) => {
    if (D.kind === 'B') return;
    if (D.lockY) { dy = 0; if (!dx) return; }
    const curChart = activeChart();
    panSource = source;
    if (source === 'wheel') {
      wheelInput++;
      if (swipeTrack.kind !== 'wheel' || when - swipeTrack.at > SWIPE_GAP_MS) {
        swipeSeq++;
        swipeTrack.seq = swipeSeq;
        swipeTrack.kind = 'wheel';
        swipeTrack.netX = 0; swipeTrack.netY = 0;
        swipeTrack.dirX = 0; swipeTrack.dirY = 0;
        swipeTrack.px = 0; swipeTrack.dir = null; swipeTrack.steering = false;
      }
      swipeTrack.at = when;
      const mx = -dx, my = D.lockY ? 0 : dy, st = Math.hypot(mx, my);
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
    }
    if (wheelKind !== D.kind || wheelChart !== curChart) { clearPan(); wheelKind = D.kind; wheelChart = curChart; }
    if (Number.isFinite(ax) && Number.isFinite(ay)) wAnchor = [ax, ay];
    lastWheel = when;
    let vx, vy, vCap = 0;
    if (D.kind === 'H') {
      const G = geom();
      wayGoes(dx, dy, when);
      if (G.deep) {
        const s = G.deep.mode === 2 ? Math.max(1, G.deep.scalePx) : G.deep.mode === 3 ? Math.sqrt(Math.max(1, G.deep.vRefPx)) : Math.max(1, G.deep.vRefPx);
        vx = -dx / s; vy = dy / s;
      } else if (D.chart === 'uhp' || D.chart === 'band') {
        vx = -dx / G.S; vy = dy / G.S;
      } else if (D.chart === 'klein') {
        vx = -dx / G.Rpx; vy = dy / G.Rpx;
      } else if (isRadialChart(D.chart)) {
        vx = -dx / G.originScale; vy = dy / G.originScale;
      } else {
        vx = (-2 * dx) / G.Rpx; vy = (2 * dy) / G.Rpx;
      }
      vCap = 12;
    } else if (D.kind === 'S') {
      const Gs = getSphereGeom();
      if (Gs.chartId === 2) {
        vx = -dx / Gs.S; vy = dy / Gs.S;
      } else {
        const sc = Gs.originScale || getRpx();
        vx = -dx / sc; vy = dy / sc;
        vCap = 6;
      }
    } else {
      const Ge = getEuclidGeom();
      if (Ge.chartId === 1) {
        const sc = Ge.originScale || D.scaleE;
        vx = -dx / sc; vy = dy / sc;
        vCap = 12;
      } else if (Ge.chartId === 2) {
        const sc = Ge.originScale || getRpx();
        vx = -dx / sc; vy = dy / sc;
        vCap = 6;
      } else if (Ge.chartId === 3) {
        const sc = Ge.ringMid || 0.54 * getRpx();
        vx = -dx / sc; vy = 0;
      } else {
        vx = -dx / D.scaleE; vy = dy / D.scaleE;
      }
    }
    const pxMag = Math.hypot(dx, dy), vMag = Math.hypot(vx, vy);
    if (vMag > 1e-12 && pxMag > 0) wPxPerUnit = pxMag / vMag;
    if (vCap > 0 && vMag > vCap) { vx *= vCap / vMag; vy *= vCap / vMag; }
    if (source === 'wheel' && lastWheelKind !== 'mouse') {
      const tR = Number.isFinite(recvNow) ? recvNow : performance.now();
      wBurst.push(vx * bridge, vy * bridge, vx * (1 - bridge), vy * (1 - bridge), when, tR);
    } else {
      wm0x += vx * bridge; wm0y += vy * bridge;
      rem[0] += vx * (1 - bridge); rem[1] += vy * (1 - bridge);
    }
    if (!wheeling) { wheeling = true; wPrev = 0; onMotion(); }
  };
  /** A wheel event over the disc: true if it was taken (the page then scrolls nothing). */
  // (D.stop does not end a wheel's stream: a coast that still comes after the picture was stopped, by a press or by
  //  a new surface, is the same coast, and a key that is down by then should make no zoom of it either)
  const wheelOf = createWheelKind(), wheelRoute = createWheelRoute();
  D.wheelKind = () => lastWheelKind;
  let lastWheelKind = '';
  D.wheel = (ev) => {
    const r = wheeling || zooming || turning ? getWheelRect() : getRect();
    // (a mouse's wheel, or two fingers on a trackpad: every event is read, so that a swipe is one stream)
    const tRecv = performance.now();
    const tWheel = Number.isFinite(ev.timeStamp) ? ev.timeStamp : tRecv;
    const pinch = wheelIsPinch(ev);
    // Keep browser trackpad pinches (ctrlKey + 120-notch wheelDeltaY) from poisoning wheelOf into 'mouse'.
    lastWheelKind = pinch ? 'pad' : wheelOf.kind(ev, tWheel);
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    // A slide of two fingers does what it began as, to the end of its coast (wheel-route.js; his note of Wed 9 Dec
    // 2026, 10:31: "when I release ... the trackpad on my laptop and I press down Control, it, uh, zooms in rapidly
    // ... If I'm not touching, the Control should not zoom it in"): a key that comes down part-way makes no zoom, and
    // no turn, of what is left of it, and a key let go ends the zoom or the turn it began. A pinch, and a mouse's
    // notch, are no part of a slide: each does what it asks as it comes.
    // On trusted browser events, wheelModHeld requires an observed keydown so a stuck OS/Chrome modifier flag
    // (e.g. Option/Alt stuck after a global hotkey or tab switch) never hijacks two-finger trackpad pan/rotation into zoom.
    const ctrlZoom = wheelModHeld(ev, 'ctrl');
    const altZoom = wheelModHeld(ev, 'alt');
    const metaZoom = wheelModHeld(ev, 'meta');
    const shiftTurn = wheelModHeld(ev, 'shift');
    const keyed = !!(pinch || ctrlZoom || altZoom || metaZoom || isWheelZoomKey());
    const want = shiftTurn && !keyed ? 'turn' : (lastWheelKind === 'mouse' && !shiftTurn) || keyed ? 'zoom' : 'slide';
    const inSlide = wheelRoute.began(tWheel) === 'slide';
    const does = lastWheelKind === 'mouse' || (!(inSlide && (ctrlHeld() || isWheelZoomKey())) && pinch) ? want : wheelRoute.of(want, tWheel);
    if (does === 'none') {
      if (x < 0 || x > r.width || y < 0 || y > r.height) return false;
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
      if (x < 0 || x > r.width || y < 0 || y > r.height) return false;
      ev.preventDefault();
      if (pts.size || D.kind === 'B' || D.lockY) return true;
      if (lastWheelKind === 'mouse') {
        const dTurn = wheelTurn(ev);
        if (!dTurn) return true;
        clearTimeout(shiftRest);
        if (wheeling) { wheeling = false; clearPan(); wPrev = 0; clearSwipeTrack(); }
        const atPtr = D.toPoint(x, y);
        const atCtr = atPtr ? null : D.toPoint(getCx(), getCy());
        if (!atPtr && !atCtr) return true;
        const [ax, ay] = atPtr ? [x, y] : [getCx(), getCy()];
        queueTurn(dTurn, ax, ay);
        return true;
      }
      const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1;
      const d = Math.max(-240, Math.min(240, (Math.abs(ev.deltaX) >= Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) * unit));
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
    const mouse = lastWheelKind === 'mouse' && !keyed && !shiftTurn;
    const smoothMouse = lastWheelKind === 'mouse' && !pinch && !ctrlZoom;
    if (does === 'zoom') {
      const box = Number.isFinite(r.width) && Number.isFinite(r.height) ? r : getRect();
      const bx = ev.clientX - box.left, by = ev.clientY - box.top;
      const inBox = bx >= 0 && bx <= box.width && by >= 0 && by <= box.height;
      if (!inBox) return false;
      ev.preventDefault();
      const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1;
      const dy = Math.max(-1600, Math.min(1600, ev.deltaY * unit));
      if (!dy) return true;
      const isPinch = pinch && !altZoom && !metaZoom && !isWheelZoomKey() && ev.deltaMode === 0 && Math.abs(dy) < 40;
      const ctrlMouse = !isPinch && ctrlZoom && wheelLooks(ev) === 'mouse';
      const dLogZ = (mouse || ctrlMouse) ? wheelZoom(ev) : isPinch ? -dy * 0.01 : Math.max(-0.28, Math.min(0.28, -dy * 0.0025));
      // Mouse-wheel zoom anchors at the pointer anywhere in the canvas for Euclidean and Hyperbolic charts (including
      // on/outside the Poincaré or Klein disc boundary for pure Euclidean zoom), along the strip centerline on band,
      // and center-only on curved spheres.
      const rolls = (mouse || ctrlMouse) && (D.kind === 'S' && D.sphereChart !== 'peirce');
      const freeAnchor = !rolls && (D.kind === 'E' || D.kind === 'H');
      const [ax, ay] = (mouse || ctrlMouse) && onBand()
        ? (geom().upright ? [getCx(), by] : [bx, getCy()])
        : (freeAnchor || (!rolls && D.toPoint(bx, by))) ? [bx, D.lockY ? getCy() : by] : [getCx(), getCy()];
      if (mouse || ctrlMouse) {
        gest.turn = 0;
        if (wheeling) { wheeling = false; clearPan(); wPrev = 0; clearSwipeTrack(); }
      }
      run = null;
      queueZoom(dLogZ, ax, ay, (smoothMouse || ctrlMouse) ? 1 : steppedShare(tWheel, does), 'wheel', tWheel, tRecv);
      return true;
    }
    const at = D.toPoint(x, y);
    // (a slide that goes on under a key that came down part-way: off the picture it moves nothing, and is still
    //  kept from the browser, which would zoom the page for a wheel with Control)
    if (!at) { if (!keyed && !shiftTurn) return false; if (x < 0 || x > r.width || y < 0 || y > r.height) return false; ev.preventDefault(); return true; }
    ev.preventDefault();
    const unit = ev.deltaMode === 1 ? 30 : ev.deltaMode === 2 ? 300 : 1, dx = Math.max(-2000, Math.min(2000, ev.deltaX * unit)), dy = D.lockY ? 0 : Math.max(-2000, Math.min(2000, ev.deltaY * unit));
    if (!dx && !dy) return true;
    run = null;                                                            // (a swipe takes over from a run)
    handWas = { x, y, r: 0 };                                              // (the hand of a wheel is where the pointer is)
    const panBridge = smoothMouse ? 1 : steppedShare(tWheel, does);
    // His note of Mon 7 Dec 2026, 10:12, of a frieze on its ring: "I do a two-finger scroll ... it should behave
    // similar to a three-dimensional shape. So on the right side of the page, it should scroll clockwise. On the left
    // side, it should scroll counterclockwise ... similar to what happens if I hold one finger down and scroll." So
    // two fingers turn the ring as one finger does that drags where the pointer is: by the part of their way that
    // goes round the middle (the same rule, and the same least radius, as the finger's above). Until then only the
    // sideways part counted, the same way wherever the pointer stood.
    if (D.kind === 'E' && D.euclidChart === 'ring') {
      const Ge = getEuclidGeom();
      const rx = x - getCx(), ry = y - getCy(), rMin = 0.25 * (Ge.Rpx || getRpx()), r2 = Math.max(rx * rx + ry * ry, rMin * rMin);
      const w = (ry * dx - rx * dy) / r2;                                  // (the fingers go by (-dx, -dy))
      swipe(-w * (Ge.ringMid || 0.54 * getRpx()), 0, tWheel, panBridge, 'wheel', NaN, NaN, tRecv);
      return true;
    }
    swipe(dx, dy, tWheel, panBridge, 'wheel', x, y, tRecv);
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
  // A number that leaps (a run whose start was not seen here) is taken up from where it is and turns nothing; two
  // fingers on a touch screen are pointers, and their gesture events are let go.
  const DEG = Math.PI / 180, PINCH_LEAP = 0.35, TWIST_LEAP = 40;
  let shiftRest = 0;
  // A pinch and a twist made together both move the picture, each from its first event on (his note of Tue 8 Dec
  // 2026, 14:28, in Safari on the Mac: "I can rotate with fingers and I can zoom out, but there is no simultaneous
  // zoom and rotation, so it should handle the same way as, uh, is done on the iPad"). From Fri 4 Dec to then each
  // was held back while the other was on, until it had gone 7 degrees or 8 % by itself; a trackpad needs no such
  // slack from the page, since macOS sends a pinch or a twist only once it has made out that the fingers are making
  // one. seamZm, seamRo: a second run has begun, or one of two has ended, with the fingers still on the pad; Safari
  // may count its two numbers on from where they stood or begin them again from rest (that part of WebKit is not
  // public), so the next number is read against both and the nearer is taken (gl3.js has the same, and the reasons).
  const gest = {
    runs: 0, rot: 0, scale: 1, rotAcc: 0, zoomAcc: 0,
    rotTrail: [], zoomTrail: [],
    turn: 0, seamZm: false, seamRo: false,
    x: 0, y: 0, ax: 0, ay: 0, hasPos: false,
    made: false, over: false,
  };
  let gTurnPrev = 0;
  const gReset = () => {
    gest.runs = 0; gest.rot = 0; gest.scale = 1; gest.rotAcc = 0; gest.zoomAcc = 0;
    gest.rotTrail.length = 0; gest.zoomTrail.length = 0;
    gest.seamZm = false; gest.seamRo = false; gest.hasPos = false;
    gTurnBurst.reset(); gTurnPrev = 0;
  };
  const gForget = () => {
    const remTurn = gTurnBurst.drainAll().r0;
    if (remTurn) gest.turn += remTurn;
    gReset();
    if ((gest.made || gest.turn) && !gest.over) { gest.over = true; onMotion(); }
  };
  const flushGestureTurn = () => {
    if (!gest.turn) return false;
    const a = gest.turn, at = D.toPoint(gest.x, gest.y);
    gest.turn = 0;
    if (at && D.kind !== 'B' && !D.lockY) { run = null; clearSwipeTrack(); wayEnds(); handWas = { x: gest.x, y: gest.y, r: 0 }; turnOn(at, a); gest.made = true; return true; }
    return false;
  };
  /** A gesture event of Safari's over the picture: true if it was taken (the page then keeps it from the pane). */
  D.gesture = (ev) => {
    const r = getRect(), has = Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY) && (ev.clientX || ev.clientY);
    const inRect = has && ev.clientX >= r.left && ev.clientX <= r.left + r.width && ev.clientY >= r.top && ev.clientY <= r.top + r.height;
    if (ev.type === 'gestureend' && gest.runs > 0) {
      ev.preventDefault();
      if (pts.size) return true;
      gest.runs = Math.max(0, gest.runs - 1);
      if (gest.runs > 0) { gest.seamZm = true; gest.seamRo = true; return true; }
      const remTurn = gTurnBurst.drainAll().r0;
      if (remTurn) gest.turn += remTurn;
      flushGestureTurn();
      const canSpin = D.kind !== 'B' && !D.lockY;
      const canZoom = D.kind !== 'B';
      const gv = !calm && D.kind !== 'B'
        ? gestureReleaseVelocity(gest.rotTrail, gest.zoomTrail, stampOf(ev), {
            min: RUN_MIN, far: GEST_R, mix: TWIN_MIX, maxSpin: SPIN_MAX, maxZoom: ZOOM_RUN_MAX, allowSpin: canSpin, allowZoom: canZoom,
          })
        : null;
      let w = gv ? gv.w : 0, z = gv ? gv.z : 0;
      if (z && zoomWall && z * zoomWall > 0) z = 0;
      let cx = gest.hasPos ? gest.x : getCx(), cy = gest.hasPos ? gest.y : getCy();
      if (w && !D.toPoint(cx, cy)) { cx = getCx(); cy = getCy(); if (!D.toPoint(cx, cy)) w = 0; }
      let zx = gest.hasPos ? gest.ax : getCx(), zy = D.lockY ? getCy() : (gest.hasPos ? gest.ay : getCy());
      if (z && !D.toPoint(zx, zy)) { zx = getCx(); zy = getCy(); if (!D.toPoint(zx, zy)) z = 0; }
      gReset();
      if (w || z) {
        // Hand off smoothly to iPad-matched spin/zoom inertia (n-1214-141808); clear smoother buffer on zoom handoff.
        if (z) { zRem = zLead = zm0 = zm1 = zm2 = 0; zooming = false; zPrev = 0; zPrevLog = 0; zBurst.reset(); zAnchor = null; }
        if (w) clearTurn();
        gest.made = false; gest.over = false;
        run = {
          vx: 0, vy: 0, prev: 0, direct: true, turn: true,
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
    if (pts.size) return true;                                             // (fingers on the glass: the twin's)
    if (ev.type === 'gesturestart') {
      if (gest.runs <= 0) {
        const endDirect = !!(run && run.direct) && !wheeling;
        if (run) { run = null; if (endDirect) onPanEnd(); }
        if (turning) clearTurn();
        gReset();
        zoomWall = 0;
        const atPt = D.toPoint(x, y);
        gest.x = x; gest.y = y; gest.ax = atPt ? x : getCx(); gest.ay = D.lockY ? getCy() : (atPt ? y : getCy()); gest.hasPos = true;
      } else {
        gest.seamZm = true; gest.seamRo = true;
      }
      gest.runs++;
      return true;
    }
    if (ev.type === 'gestureend') return true;
    const sc = Number.isFinite(ev.scale) && ev.scale > 0 && ev.scale !== 1 ? ev.scale : null;
    const ro = Number.isFinite(ev.rotation) && ev.rotation !== 0 ? ev.rotation : null;
    const atPt = D.toPoint(x, y);
    const ax = atPt ? x : getCx(), ay = D.lockY ? getCy() : (atPt ? y : getCy());
    if (gest.runs <= 0) {
      gReset();
      gest.runs = 1; gest.rot = ro || 0; gest.scale = sc || 1;
      gest.x = x; gest.y = y; gest.ax = ax; gest.ay = ay; gest.hasPos = true;
      return true;
    }
    let dZm = 0, dRo = 0;
    if (sc !== null) {
      if (gest.seamZm) { gest.seamZm = false; if (Math.abs(Math.log(sc)) < Math.abs(Math.log(sc / gest.scale))) gest.scale = 1; }
      const d = Math.log(sc / gest.scale); gest.scale = sc; if (Math.abs(d) < PINCH_LEAP) dZm = d;
    }
    if (ro !== null) {
      if (gest.seamRo) { gest.seamRo = false; if (Math.abs(ro) < Math.abs(ro - gest.rot)) gest.rot = 0; }
      const d = ro - gest.rot; gest.rot = ro; if (Math.abs(d) < TWIST_LEAP) dRo = d;
    }
    if (D.kind === 'B' || D.lockY || !atPt) dRo = 0;
    if (inRect || !gest.hasPos) { gest.x = x; gest.y = y; gest.ax = ax; gest.ay = ay; gest.hasPos = true; }
    const t = performance.now(), s = stampOf(ev);
    let any = false;
    if (dZm) {
      gest.zoomAcc += dZm;
      gest.zoomTrail.push({ x: gest.zoomAcc * GEST_R, y: 0, t, s });
      while (gest.zoomTrail.length > 2 && t - gest.zoomTrail[0].t > 140) gest.zoomTrail.shift();
      run = null; queueZoom(dZm, ax, ay, 0, 'gesture', s, t); any = true;
    }
    if (dRo) {
      gest.rotAcc += dRo * DEG;
      gest.rotTrail.push({ x: gest.rotAcc * GEST_R, y: 0, t, s });
      while (gest.rotTrail.length > 2 && t - gest.rotTrail[0].t > 140) gest.rotTrail.shift();
      gTurnBurst.push(0, 0, -dRo * DEG, 0, s, t); gest.x = x; gest.y = y; any = true;
    }
    if (any) onMotion();
    return true;
  };
  /** The turn two fingers on a trackpad have made since the page was last told, made as one. True if anything was made. */
  const stepGesture = (now = performance.now(), dtOverrideMs = NaN) => {
    const dt = stepDt(now, gTurnPrev, dtOverrideMs);
    gTurnPrev = now;
    const fed = gTurnBurst.take(nominalFrameMs(dt));
    if (fed) gest.turn += fed.r0;
    const any = flushGestureTurn();
    if (!gTurnBurst.active()) gTurnPrev = 0;
    if (gest.over && !gTurnBurst.active()) { gest.over = false; if (gest.made) { gest.made = false; onPanEnd(); } }
    return any;
  };
  const stepDt = (now, prev, dtOverrideMs) => {
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) {
      const clamped = Math.min(50, Math.max(2, dtOverrideMs));
      if (clamped >= 3 && clamped <= 35) lastGoodDt = clamped;
      return clamped;
    }
    if (prev) { const raw = now - prev; sampleFrameMs(raw); return raw > 0 ? Math.min(40, Math.max(2, raw)) : frameMs; }
    return frameMs;
  };
  const panMultiStep = (sx, sy, source = 'drag') => {
    const d = Math.hypot(sx, sy);
    if (!(d > 1e-6)) return;
    const parts = Math.max(1, Math.ceil(d / 0.45));
    for (let i = 0; i < parts; i++) onPan([0, 0], [sx / parts, sy / parts], i + 1 < parts, false, source);
  };
  /**
   * Shared pointer-anchored hyperbolic step used by both trackpad wheel (`stepWheel`) and
   * touch/pen/mouse drag inertia (`stepRun`) so both produce identical rim speed & direction.
   * Returns false only when blocked by a cusp/funnel fence.
   */
  const stepAnchoredHyp = (chart, ax, ay, sx, sy, anew, freshReset, source) => {
    if (!(sx || sy)) return true;
    const G = geom();
    const cx = Number.isFinite(G.cx) ? G.cx : getCx();
    const cy = Number.isFinite(G.cy) ? G.cy : getCy();
    // (a radial view has no anchor: its every step is the middle's)
    const hasAnchor = Number.isFinite(ax) && Number.isFinite(ay) && !isRadialChart(chart);
    if (chart === 'uhp') {
      if (hasAnchor) {
        const y0 = Number.isFinite(G.y0) ? G.y0 : cy;
        const S = G.S || G.originScale || 1;
        const v = (y0 - ay) / S;
        if (v > 0.004) {
          const u = (ax - cx) / S;
          const stepLog = Math.max(-12, Math.min(12, sy / v));
          return onPan([u, v], [u + sx, v * Math.exp(stepLog)], false, true, source) !== false;
        }
      }
      return onPan([0, 1], [sx, Math.exp(sy)], false, true, source) !== false;
    }
    if (chart === 'band') {
      const upright = !!G.upright;
      if (hasAnchor) {
        const S = G.S || G.originScale || 1;
        const v = upright ? (cx - ax) / S : (cy - ay) / S;
        if (Math.abs(v) < 1.5708 - 0.004) {
          const u = upright ? (cy - ay) / S : (ax - cx) / S;
          const du = upright ? sy : sx, dv = upright ? -sx : sy;
          let y0 = Math.max(-BAND_EDGE, Math.min(BAND_EDGE, v));
          if (y0 + dv > BAND_EDGE) y0 = Math.max(-BAND_EDGE, BAND_EDGE - dv);
          else if (y0 + dv < -BAND_EDGE) y0 = Math.min(BAND_EDGE, -BAND_EDGE - dv);
          const y1 = Math.max(-BAND_EDGE, Math.min(BAND_EDGE, y0 + dv));
          return onPan([u, y0], [u + du, y1], false, true, source) !== false;
        }
      }
      return onPan([0, 0], upright ? bandStep(sy, -sx) : bandStep(sx, sy), false, true, source) !== false;
    }
    if (hasAnchor) {
      const Rpx = G.Rpx || getRpx() || 1;
      const u = (ax - cx) / Rpx, v = -(ay - cy) / Rpx;
      const atCenter = Math.hypot(u, v) < 1e-6;
      if (freshReset && !atCenter) onPan([0, 0], [0, 0], true, true, source);
      const step = hypWheelStep(chart, u, v, sx, sy);
      if (!step) return true;
      const parts = Math.max(1, Math.ceil(step.d));
      const subD = step.d / parts;
      const sh = Math.sinh(subD) / step.d;
      const ch = Math.cosh(subD);
      const to = toDisc([
        ch * step.p[0] + sh * step.v[0],
        ch * step.p[1] + sh * step.v[1],
        ch * step.p[2] + sh * step.v[2],
      ]);
      // Only pass anew=true directly when anchored at [0,0]; off-center steps keep straightStep home continuous.
      const stepAnew = atCenter ? !!(anew || freshReset) : false;
      let blocked = false;
      for (let i = 0; i < parts; i++) if (onPan(step.from, to, i + 1 < parts, stepAnew, source) === false) blocked = true;
      return !blocked;
    }
    const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
    let blocked = false;
    for (let i = 0; i < parts; i++) if (onPan([0, 0], fingerAt([sx / parts, sy / parts]), i + 1 < parts, true, source) === false) blocked = true;
    return !blocked;
  };
  /** Shared pointer-anchored S^2 step for spherical charts (except Peirce) and Euclidean Riemann sphere. */
  const stepAnchoredS2 = (isE, Gs, ax, ay, stepPxX, stepPxY, source) => {
    const chart = isE ? 'riemann' : D.sphereChart;
    if (chart && Number.isFinite(ax) && Number.isFinite(ay)) {
      const at0 = D.toPoint(ax, ay);
      const pt = isE ? at0?.s2 : at0?.p;
      if (pt && pt.length === 3 && Math.abs(pt[0] * pt[0] + pt[1] * pt[1] + pt[2] * pt[2] - 1) < 1e-3) {
        const cx = Number.isFinite(Gs.cx) ? Gs.cx : getCx();
        const cy = Number.isFinite(Gs.cy) ? Gs.cy : getCy();
        const denom = !isE && chart === 'stereo' ? Gs.S : (Gs.Rpx || getRpx());
        if (denom > 0) {
          let u = (ax - cx) / denom, v = -(ay - cy) / denom;
          const du = stepPxX / denom, dv = -stepPxY / denom;
          let r2 = u * u + v * v;
          const maxR2 = chart === 'globe' ? 0.998 : (chart === 'lambert' || chart === 'projdisc' || chart === 'riemann') ? 0.9995 : Infinity;
          if (r2 > maxR2) { const s = Math.sqrt(maxR2 / r2); u *= s; v *= s; r2 = maxR2; }
          let p, dp;
          if (chart === 'globe' || chart === 'riemann') {
            const z = Math.sqrt(Math.max(1e-6, 1 - r2)), dot = u * du + v * dv;
            p = [u, v, z]; dp = [du, dv, -dot / z];
          } else if (chart === 'lambert') {
            const sq = Math.sqrt(Math.max(1e-6, 1 - r2)), s = 2 * sq, dot = u * du + v * dv;
            p = [s * u, s * v, 1 - 2 * r2];
            dp = [s * du - (2 * u / sq) * dot, s * dv - (2 * v / sq) * dot, -4 * dot];
          } else {
            const inv = 1 / (1 + r2), inv2 = 2 * inv * inv, dot = u * du + v * dv;
            p = [2 * u * inv, 2 * v * inv, (1 - r2) * inv];
            dp = [inv2 * ((1 + r2) * du - 2 * u * dot), inv2 * ((1 + r2) * dv - 2 * v * dot), -2 * inv2 * dot];
          }
          const rawAng = Math.hypot(dp[0], dp[1], dp[2]);
          if (!(rawAng > 1e-12)) return;
          const ang = Math.min(Math.PI, rawAng), scale = ang / rawAng;
          const parts = Math.max(1, Math.ceil(ang / 0.25)), subAng = ang / parts;
          const c = Math.cos(subAng), s = (Math.sin(subAng) / ang) * scale;
          const q = [c * p[0] + s * dp[0], c * p[1] + s * dp[1], c * p[2] + s * dp[2]];
          for (let i = 0; i < parts; i++) onPan(p, q, i + 1 < parts, false, source);
          return;
        }
      }
    }
    const sc = Gs.originScale || getRpx();
    panMultiStep(stepPxX / sc, -stepPxY / sc, source);
  };
  /** Shared pointer-anchored step for Euclidean Gnomonic projection (`proj`). */
  const stepAnchoredProj = (Ge, ax, ay, sx, sy, source) => {
    if (Number.isFinite(ax) && Number.isFinite(ay) && Number.isFinite(Ge.projR)) {
      const cx = Number.isFinite(Ge.cx) ? Ge.cx : getCx();
      const cy = Number.isFinite(Ge.cy) ? Ge.cy : getCy();
      const Rpx = Ge.Rpx || getRpx() || 1;
      const ux = (ax - cx) / Rpx, uy = -(ay - cy) / Rpx;
      const r2 = ux * ux + uy * uy;
      if (r2 < 0.9994) {
        const inv = 1 - r2, s = 1 / (inv * Math.sqrt(inv)), dot = ux * sx + uy * sy;
        onPan([0, 0], [(inv * sx + ux * dot) * s, (inv * sy + uy * dot) * s], false, false, source);
        return;
      }
    }
    onPan([0, 0], [sx, sy], false, false, source);
  };
  const ringTangentW = (localX, localY, vx, vy, Ge) => {
    const rx = localX - getCx(), ry = localY - getCy(), rMin = 0.25 * (Ge.Rpx || getRpx());
    return (-ry * vx + rx * vy) / Math.max(rx * rx + ry * ry, rMin * rMin);
  };

  // Integrate the exponential until 3 * RUN_END, then a quadratic
  // matching velocity and acceleration at both joins. The tail lasts
  // 2 tau and covers the remaining 2 * RUN_END * tau, ending at rest.
  // Spin and pinch can finish on different frames of the same gesture.
  function travel(speed, dt, tau, key) {
    const k = Math.exp(-dt / tau);
    if (!run[key] && speed * k > TAIL_V) return { k, far: tau * (1 - k) };
    const first = !run[key] && speed > TAIL_V ? Math.min(dt, tau * Math.log(speed / TAIL_V)) : 0;
    const u0 = run[key] || 0, duration = 2 * tau;
    const u1 = Math.min(1, u0 + (dt - first) / duration);
    const end = Math.exp(-first / tau), gain = end / sTailVel(u0);
    run[key] = u1;
    return {
      far: tau * (1 - end) + gain * duration * (sTailInt(u1) - sTailInt(u0)),
      k: gain * sTailVel(u1),
    };
  }

  /** One frame of a run (`direct` inertia glides along a geodesic without filter startup lag). */
  const stepRun = (now, dtOverrideMs = NaN) => {
    if (!run) return false;
    if (D.lockY) run.vy = 0;
    let dt = Number.isFinite(dtOverrideMs) && dtOverrideMs > 0
      ? Math.min(50, Math.max(2, dtOverrideMs))
      : (run.prev ? Math.min(50, Math.max(2, now - run.prev)) : frameMs);
    run.prev = now;
    if (run.spent > 0) {
      dt = Math.max(0, dt - run.spent);
      run.spent = 0;
      if (!dt) return true;
    }
    if (run.turn) {
      if (run.w) {
        const at = D.kind !== 'B' && !D.lockY ? D.toPoint(run.cx, run.cy) : null;
        const spin = travel(Math.abs(run.w) * run.reach, dt, RUN_TAU, 'spinTail');
        if (at) turnOn(at, -run.w * spin.far);
        run.w = at ? run.w * spin.k : 0;
      }
      if (run.z) {
        const zoom = travel(Math.abs(run.z) * run.zreach, dt, ZOOM_RUN_TAU, 'zoomTail');
        const dLogZRun = run.z * zoom.far;
        const took = onZoom(Math.exp(Math.max(-2, Math.min(2, dLogZRun))), run.zx, run.zy, !!run.fromTwin, undefined, dLogZRun);
        run.z = took === false ? 0 : run.z * zoom.k;
      }
      if (!run.w && !run.z) { run = null; onPanEnd(); return false; }
      return true;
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
    const isPair = run.releaseSource === 'pair';
    const src = 'drag';
    const ax = isPair ? NaN : run.lastX;
    const ay = isPair ? NaN : run.lastY;
    if (run.direct || (D.kind === 'E' && D.euclidChart === 'ring')) {
      if (D.kind === 'H') {
        const G = geom();
        let sx = (run.vx * far) / G.originScale, sy = (-run.vy * far) / G.originScale;
        const sd = Math.hypot(sx, sy);
        if (sd > 12) { sx *= 12 / sd; sy *= 12 / sd; }
        const freshReset = !!run.anew;
        run.anew = false;
        if ((sx || sy) && !stepAnchoredHyp(D.chart, ax, ay, sx, sy, freshReset, freshReset, src)) {
          run.vx *= 0.25; run.vy *= 0.25;
          if (Math.hypot(run.vx, run.vy) < RUN_END * 4) { run = null; onPanEnd(); return false; }
        }
      } else if (D.kind === 'S' || (D.kind === 'E' && D.euclidChart === 'riemann')) {
        const isE = D.kind === 'E', Gs = isE ? getEuclidGeom() : getSphereGeom();
        const stepPxX = run.vx * far, stepPxY = run.vy * far;
        run.vx *= k; run.vy *= k;
        if (!isE && Gs.chartId === 2) {
          const sx = stepPxX / Gs.S, sy = -stepPxY / Gs.S;
          if (sx || sy) onPan([0, 0], [sx, sy], false, false, src);
        } else if (stepPxX || stepPxY) {
          stepAnchoredS2(isE, Gs, ax, ay, stepPxX, stepPxY, src);
        }
        if (finished) { run = null; onPanEnd(); return false; }
        return true;
      } else if (D.kind === 'E' && D.euclidChart === 'ring') {
        const Ge = getEuclidGeom();
        const w = ringTangentW(run.lastX ?? getCx(), run.lastY ?? getCy(), run.vx, run.vy, Ge);
        if (run.direct) { const dTh = w * far; if (dTh) onPan([0, 0], [dTh, 0], false, false, src); }
        else swipe(-w * (Ge.ringMid || 0.54 * getRpx()) * far, 0, now);
        run.vx *= k; run.vy *= k;
        if (finished) { const was = run.direct; run = null; if (was) onPanEnd(); return false; }
        return true;
      } else if (D.kind !== 'B') {
        const Ge = D.kind === 'E' && D.euclidChart && D.euclidChart !== 'plane' ? getEuclidGeom() : null;
        const sc = Ge ? (Ge.originScale || D.scaleE) : D.scaleE;
        const sx = (run.vx * far) / sc, sy = (-run.vy * far) / sc;
        if (sx || sy) {
          if (Ge && Ge.chartId === 1) stepAnchoredProj(Ge, ax, ay, sx, sy, src);
          else onPan([0, 0], [sx, sy], false, false, src);
        }
      }
      run.vx *= k; run.vy *= k;
      if (finished) { run = null; onPanEnd(); return false; }
      return true;
    }
    swipe(-run.vx * far, -run.vy * far, now);
    run.vx *= k; run.vy *= k;
    if (finished) run = null;
    return true;
  };
  /**
   * The two fingers' moves since the page was last told of them, made as one: the slide of the point between them,
   * then the turn about the point of the picture that is there now. True if anything was made.
   */
  const queueTwinPair = (t) => {
    if (!twin) return;
    const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
    if (!a || !b) { twin.mask = 0; twin.solo = 0; twin.dirty = false; return; }
    const was = twin.was, now = [[a.x, a.y], [b.x, b.y]];
    twin.was = now;
    twin.mask = 0;
    twin.solo = 0;
    twin.dirty = false;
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
    if (onBand() && (dx || dy)) {
      wayEnds();
      onPan(bandAt(px0, py0), bandAt(px0 + dx, py0 + dy), true, true);
    } else if (D.kind !== 'B' && (dx || dy)) { wayEnds(); slideBy(dx, dy); }
    const py = D.lockY ? getCy() : pmy;
    if (dLogZ) { wayEnds(); const took = onZoom(Math.exp(Math.max(-2, Math.min(2, dLogZ))), pmx, py, true, undefined, dLogZ) !== false; zoomWall = took ? 0 : (dLogZ > 0 ? 1 : -1); }
    if (D.kind !== 'B' && !D.lockY && turn) {
      const at = D.toPoint(pmx, py);
      if (at) turnOn(at, turn);
    }
    return true;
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
    let dt = frameMs;
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) {
      dt = Math.min(50, Math.max(2, dtOverrideMs));
    } else if (twinStepPrev) {
      const raw = now - twinStepPrev;
      dt = raw > 0 ? Math.min(50, Math.max(2, raw)) : frameMs;
    }
    twinStepPrev = now;
    if (flushAll || !twin || (twinPairAt > -1e8 && now - twinPairAt >= Math.max(36, 1.8 * dt))) {
      const sx = twinCarry.dx + twinPend.dx;
      const sy = twinCarry.dy + twinPend.dy;
      const st = twinCarry.turn + twinPend.turn;
      const sz = twinCarry.dLogZ + twinPend.dLogZ;
      const px0 = twinCarry.left > 0 ? twinCarry.x : twinPend.x0;
      const py0 = twinCarry.left > 0 ? twinCarry.y : twinPend.y0;
      const pmx = twinPend.has ? twinPend.mx : twinCarry.x + sx;
      const pmy = twinPend.has ? twinPend.my : twinCarry.y + sy;
      twinPend.dx = twinPend.dy = twinPend.turn = twinPend.dLogZ = 0; twinPend.has = false;
      twinCarry.dx = twinCarry.dy = twinCarry.turn = twinCarry.dLogZ = 0; twinCarry.left = 0;
      return applyTwinSlice(sx, sy, st, sz, px0, py0, pmx, pmy);
    }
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
    if (k <= 1) {
      const sx = twinCarry.dx + twinPend.dx;
      const sy = twinCarry.dy + twinPend.dy;
      const st = twinCarry.turn + twinPend.turn;
      const sz = twinCarry.dLogZ + twinPend.dLogZ;
      const px0 = twinCarry.left > 0 ? twinCarry.x : twinPend.x0;
      const py0 = twinCarry.left > 0 ? twinCarry.y : twinPend.y0;
      const pmx = twinPend.mx, pmy = twinPend.my;
      twinPend.dx = twinPend.dy = twinPend.turn = twinPend.dLogZ = 0; twinPend.has = false;
      twinCarry.dx = twinCarry.dy = twinCarry.turn = twinCarry.dLogZ = 0; twinCarry.left = 0;
      return applyTwinSlice(sx, sy, st, sz, px0, py0, pmx, pmy);
    }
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
    twinPend.dx = twinPend.dy = twinPend.turn = twinPend.dLogZ = 0; twinPend.has = false;
    return applyTwinSlice(ex, ey, et, ez, px0, py0, nx, ny);
  };
  /**
   * The picture goes by (dx, dy) px of the screen, at once: as a swipe's step does (the middle of the picture goes as
   * far as the fingers went), without the swipe's filter. Each is a plain slide of the middle along its own line.
   */
  const slideBy = (dx, dy) => {
    if (D.lockY) dy = 0;
    if (!dx && !dy) return;
    if (D.kind === 'B') return;
    if (D.kind === 'S') {
      const Gs = getSphereGeom();
      const sc = Gs.chartId === 2 ? Gs.S : (Gs.originScale || getRpx());
      onPan([0, 0], [dx / sc, -dy / sc], true);
      return;
    }
    if (D.kind !== 'H') {
      const Ge = D.kind === 'E' && D.euclidChart && D.euclidChart !== 'plane' ? getEuclidGeom() : null;
      if (Ge && Ge.chartId === 3) {
        const sc = Ge.ringMid || 0.54 * getRpx();
        onPan([0, 0], [dx / sc, 0], true);
      } else {
        const sc = Ge ? (Ge.originScale || D.scaleE) : D.scaleE;
        onPan([0, 0], [dx / sc, -dy / sc], true);
      }
      return;
    }
    const G = geom();
    if (D.chart === 'uhp') { onPan([0, 1], [dx / G.S, Math.exp(-dy / G.S)], true, true); return; }
    if (onBand()) { onPan([0, 0], G.upright ? bandStep(-dy / G.S, -dx / G.S) : bandStep(dx / G.S, -dy / G.S), true, true); return; }
    const k = isRadialChart(D.chart) ? 1 / G.originScale : (D.chart === 'klein' ? 1 : 2) / G.Rpx;
    let sx = dx * k, sy = -dy * k;
    const sd = Math.hypot(sx, sy);
    if (sd > 3) { sx *= 3 / sd; sy *= 3 / sd; }
    const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
    for (let i = 0; i < parts; i++) onPan([0, 0], fingerAt([sx / parts, sy / parts]), true, true);
  };
  /** Is the picture still on its way (a swipe being played out, a zoom, a turn, a run, a move of the finger not yet made)? */
  D.moving = () => wheeling || zooming || turning || !!pend || !!run || !!(twin && (twin.dirty || twin.mask)) || twinPend.has || twinCarry.left > 0 || !!gest.turn || gest.over || gTurnBurst.active() || wBurst.active() || zBurst.active() || !!softPend.dx || !!softPend.dy || softCarry.left > 0 || softPos.active;
  D.holding = () => (pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS;
  D.hasHand = () => pts.size > 0 || gest.runs > 0;
  /**
   * Where the hand is that moves the picture, or last was (a run, a swipe being played out): { x, y, r }, px of the
   * picture's frame; r is half of how far two fingers are apart, 0 for one finger, a mouse, a wheel (whose hand is
   * the pointer) or a trackpad's twist. Null before any hand. A page that keeps a picture by a point asks it: what
   * a slide is to be made into there depends on where the hand is (page.js, movePattern, of a rosette). The run two
   * fingers leave is led from where the two were, with their distance, so that it sets out as it went under them;
   * a finger that stays on longer leads its own.
   * One finger or pen on the glass is played out through the screen-space smoother (stepSoftPos), a little behind the
   * pointer, so softPos is the exact place the picture has reached under it. A mouse is played out through stepHardDrag
   * and reported the same way.
   */
  D.hand = () => {
    const h = handNow() || handWas;
    if (!h) return null;
    if (h.soft && softPos.has && (pts.size === 1 || softPos.active)) return { x: softPos.x, y: softPos.y, r: h.r };
    const left = !h.soft && pend && pts.size === 1 && D.kind === 'E' && (!D.euclidChart || D.euclidChart === 'plane') ? D.scaleE : 0;   // (a mouse's)
    const mx = left ? (pend.to[0] - pend.from[0]) * left : 0, my = left ? (pend.to[1] - pend.from[1]) * left : 0;
    return { x: h.x - mx, y: h.y + my, r: h.r };
  };
  D.isAutonomous = () => !!run && pts.size === 0 && !pend;
  // Wheel events can already contain OS inertia. Only the end of input to
  // our filter is observable. Never interpret that as a finger lifting.
  D.panPhase = () => {
    if (zooming || turning || gest.turn || gTurnBurst.active() || pts.size > 2) return null;
    if (pts.size) {
      const p = pts.values().next().value;
      if (p.painting) return null;
      const source = pts.size === 2 ? 'pair' : p.pen ? 'pen' : p.soft ? 'touch' : 'mouse';
      return { source, seq: contactSeq, held: true };
    }
    if (run?.releaseSource) return { source: run.releaseSource, seq: contactSeq, held: false };
    if (wheeling && panSource === 'wheel' && swipeTrack.kind === 'wheel') {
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
    const dt = stepDt(now, zPrev, dtOverrideMs);
    zPrev = now;
    const fed = zBurst.take(nominalFrameMs(dt));
    if (fed) { zm0 += fed.b0; zRem += fed.r0; }
    let step = 0;
    if (zRem || zLead) {
      const a = 1 - Math.exp(-dt / ZOOM_TAU);
      const m = zRem * a; zRem -= m; zLead += m;
      const s = zLead * a; zLead -= s; step += s;
    }
    let moreMouse = Math.abs(zm0) + Math.abs(zm1) + Math.abs(zm2) >= MOUSE_ZOOM_EPS;
    if (zm0 || zm1 || zm2) {
      const am = 1 - Math.exp(-dt / MOUSE_ZOOM_TAU);
      const m0 = zm0 * am; zm0 -= m0; zm1 += m0;
      const m1 = zm1 * am; zm1 -= m1; zm2 += m1;
      const s = zm2 * am; zm2 -= s; step += s;
      moreMouse = Math.abs(zm0) + Math.abs(zm1) + Math.abs(zm2) >= MOUSE_ZOOM_EPS;
      if (!moreMouse) { step += zm0 + zm1 + zm2; zm0 = zm1 = zm2 = 0; }
    }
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
        // At a zoom ceiling or floor (e.g. z=8 on sphere/plane, z=32 on H, z=0.35 min), drop any remaining
        // queued zoom pushing into the same wall so zooming does not hold D.moving()/paneAnimating() true
        // across frames that draw nothing and freeze Clocks/Draw animation (n-1212-195919).
        const restZ = zBurst.active() ? zBurst.drainAll() : null;
        const rest = zRem + zLead + zm0 + zm1 + zm2 + (restZ ? restZ.b0 + restZ.r0 : 0);
        if (step * rest >= 0) {
          zRem = zLead = zm0 = zm1 = zm2 = 0;
          zooming = false; zPrev = 0; zPrevLog = 0; zAnchor = null; zBurst.reset(); onPanEnd();
          return false;
        }
        if (restZ) zBurst.push(restZ.b0, 0, restZ.r0, 0, now, now);
      }
    }
    if (!more) { zooming = false; zPrev = 0; zPrevLog = 0; zAnchor = null; zBurst.reset(); onPanEnd(); }
    return more;
  };
  /** One frame of discrete mouse Shift+wheel rotation played out via 3-stage C1 smoothing; true while more to come. */
  const stepTurn = (now, dtOverrideMs = NaN) => {
    if (!turning) return false;
    const dt = stepDt(now, tPrev, dtOverrideMs);
    tPrev = now;
    let step = 0;
    let more = Math.abs(tm0) + Math.abs(tm1) + Math.abs(tm2) >= MOUSE_TURN_EPS;
    if (tm0 || tm1 || tm2) {
      const am = 1 - Math.exp(-dt / MOUSE_TURN_TAU);
      const m0 = tm0 * am; tm0 -= m0; tm1 += m0;
      const m1 = tm1 * am; tm1 -= m1; tm2 += m1;
      const s = tm2 * am; tm2 -= s; step += s;
      more = Math.abs(tm0) + Math.abs(tm1) + Math.abs(tm2) >= MOUSE_TURN_EPS;
      if (!more) { step += tm0 + tm1 + tm2; tm0 = tm1 = tm2 = 0; }
    }
    if (step) {
      const ax = tAnchor ? tAnchor[0] : getCx();
      const ay = tAnchor ? tAnchor[1] : getCy();
      const at = D.kind !== 'B' && !D.lockY ? (D.toPoint(ax, ay) || D.toPoint(getCx(), getCy())) : null;
      if (at) {
        run = null; clearSwipeTrack(); wayEnds();
        handWas = { x: ax, y: ay, r: 0 };
        turnOn(at, step);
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
    const dt = stepDt(now, wPrev, dtOverrideMs);
    wPrev = now;
    const fed = wBurst.take(nominalFrameMs(dt));
    if (fed) { wm0x += fed.b0; wm0y += fed.b1; rem[0] += fed.r0; rem[1] += fed.r1; }
    if (D.lockY) { rem[1] = 0; lead[1] = 0; wm0y = wm1y = wm2y = 0; }
    let sx = 0, sy = 0;
    const eps = wheelKind === 'H' ? WHEEL_EPS : 2.5e-5;
    if (rem[0] || rem[1] || lead[0] || lead[1]) {
      const a = 1 - Math.exp(-dt / WHEEL_TAU), mx = rem[0] * a, my = rem[1] * a;
      rem[0] -= mx; rem[1] -= my; lead[0] += mx; lead[1] += my;
      const stepX = lead[0] * a, stepY = lead[1] * a;
      lead[0] -= stepX; lead[1] -= stepY; sx += stepX; sy += stepY;
    }
    let moreMousePan = Math.hypot(wm0x, wm0y) + Math.hypot(wm1x, wm1y) + Math.hypot(wm2x, wm2y) >= MOUSE_PAN_EPS;
    if (wm0x || wm0y || wm1x || wm1y || wm2x || wm2y) {
      const am = 1 - Math.exp(-dt / MOUSE_PAN_TAU);
      const m0x = wm0x * am, m0y = wm0y * am; wm0x -= m0x; wm0y -= m0y; wm1x += m0x; wm1y += m0y;
      const m1x = wm1x * am, m1y = wm1y * am; wm1x -= m1x; wm1y -= m1y; wm2x += m1x; wm2y += m1y;
      const px = wm2x * am, py = wm2y * am; wm2x -= px; wm2y -= py; sx += px; sy += py;
      moreMousePan = Math.hypot(wm0x, wm0y) + Math.hypot(wm1x, wm1y) + Math.hypot(wm2x, wm2y) >= MOUSE_PAN_EPS;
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
    if (wheelKind === 'H') {
      if (sx || sy) {
        const wasFresh = way.fresh;
        way.fresh = false;
        stepAnchoredHyp(wheelChart, ax, ay, sx, sy, way.straight, wasFresh, panSource);
      }
    } else if ((wheelKind === 'S' && wheelChart !== 'peirce') || (wheelKind === 'E' && wheelChart === 'riemann')) {
      if (sx || sy) {
        const isE = wheelKind === 'E', Gs = isE ? getEuclidGeom() : getSphereGeom();
        const sc = Gs.originScale || getRpx();
        stepAnchoredS2(isE, Gs, ax, ay, sx * sc, -sy * sc, panSource);
      }
    } else if (wheelKind !== 'B' && (sx || sy)) {
      const Ge = wheelKind === 'E' && wheelChart && wheelChart !== 'plane' ? getEuclidGeom() : null;
      if (Ge && Ge.chartId === 1) stepAnchoredProj(Ge, ax, ay, sx, sy, panSource);
      else onPan([0, 0], [sx, sy], false, false, panSource);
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
    const hd = stepHardDrag(now, dtOverrideMs);
    stepSoftDrag(now, dtOverrideMs);
    const sp = stepSoftPos(now, dtOverrideMs);
    const tw = stepTwin(now, dtOverrideMs), gs = stepGesture(now, dtOverrideMs);
    const g = stepRun(now, dtOverrideMs), w = stepWheel(now, dtOverrideMs), z = stepZoom(now, dtOverrideMs), tr = stepTurn(now, dtOverrideMs);
    return g || w || z || tr || tw || gs || hd || sp || !!pend || softCarry.left > 0 || softPos.active || twinCarry.left > 0 || twinPend.has || !!(twin && twin.mask) || gTurnBurst.active() || wBurst.active() || zBurst.active() || ((pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS);
  };
  /** Drop every move still on its way (the page shows another pattern, or the same one from its opening place). */
  D.stop = () => { pend = null; resetHardDrag(); last = null; mouseSeenInside = false; mouseOutPt = null; run = null; twinGo = null; shiftDrag = null; wheeling = false; resetWheelCadence(); clearPan(); wBurst.hardReset(); wPrev = 0; zooming = false; zRem = 0; zLead = 0; zm0 = 0; zm1 = 0; zm2 = 0; zPrev = 0; zPrevLog = 0; zBurst.hardReset(); zAnchor = null; zoomWall = 0; clearTurn(); clearTimeout(shiftRest); resetSoftDrag(); resetTwinCadence(); clearSwipeTrack(); if (twin) { twin.dirty = false; twin.mask = 0; twin.solo = 0; } gReset(); gTurnBurst.hardReset(); gest.turn = 0; gest.made = false; gest.over = false; wayEnds(); };
  /** For the checks: are two fingers holding the picture? */
  D.twin = () => !!twin;
  /** For the checks: current Shift-drag rotation state, or null. */
  D.shiftDrag = () => (shiftDrag ? { active: true, rawTurn: shiftDrag.rawTurn, appliedTurn: shiftDrag.appliedTurn, snapped: shiftDrag.snapped } : null);
  canvas.addEventListener('wheel', D.wheel, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) canvas.addEventListener(type, D.gesture, { passive: false });
  // (a run whose end never came here is not waited for: the pointer gone from the picture, or the window from the front, ends it)
  canvas.addEventListener('pointerleave', gForget);
  if (typeof window !== 'undefined') window.addEventListener('blur', gForget);
  canvas.addEventListener('dblclick', () => onReset());
  // Suppress iPadOS long-press Look Up / Copy callout and text selection on the pattern canvas.
  canvas.addEventListener('contextmenu', (ev) => { ev.preventDefault(); });
  canvas.addEventListener('selectstart', (ev) => { ev.preventDefault(); });
  canvas.addEventListener('touchstart', (ev) => { if (ev.target === canvas) ev.preventDefault(); }, { passive: false });
}
