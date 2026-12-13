// pattern-gestures.js — pointer, wheel, inertia, two-finger touch, and Safari trackpad gesture controller
// extracted from disc.js. Attaches all input handlers and motion stepping methods directly onto the disc object `D`.

import { dist } from './hyp.js';
import { releaseKeep, stampOf } from './release.js';
import { createWheelKind, wheelZoom } from './wheel-kind.js';
import { createWheelRoute, wheelIsPinch, ctrlHeld, wheelModHeld } from './wheel-route.js';

/**
 * Wire pointer, wheel, inertia, two-finger pinch/rotate, and Safari gesture listeners onto `canvas` and `D`.
 * Preserves `createDisc(...)`'s external API verbatim.
 */
/** Shift and a slide of two fingers over the picture: radians of turn for a pixel, and how long after the last of it the turn is over, ms. */
export const SHIFT_TURN = Math.PI / 520, SHIFT_REST = 180;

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
  const sTailInt = (u) => u - u * u + (u * u * u) / 3;
  const sTailVel = (u) => { const w = 1 - u; return w * w; };
  if (D.lockY === undefined) D.lockY = false;
  const calm = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pts = new Map();
  let moved = 0, last = null, pend = null, trail = [], run = null, caught = false;
  let twin = null, many = false;
  const TWIN_LIFT = 70, TWIN_SLIDES = 1.5;
  const SPIN_MAX = (2 * Math.PI) / RUN_TAU;
  const ZOOM_RUN_TAU = 250, ZOOM_RUN_MAX = Math.LN2 / ZOOM_RUN_TAU, TWIN_MIX = 0.5;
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
  // Pairs wait until both fingers update (`twin.half`) before stamping `twin.trail`, avoiding half-step speed inflation.
  const twinKeep = (mk) => { const tr = twin.trail; tr.push(mk); while (tr.length > 2 && mk.t - tr[0].t > 120) tr.shift(); };
  const twinMark = (id) => {
    const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
    if (!a || !b) return;
    const at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x), t: performance.now() };
    const h = twin.half;
    if (id === undefined || (h && h.id !== id)) { twin.half = null; twin.solo = 0; twinKeep(at); }
    else { if (h) { twinKeep(h.at); twin.solo++; } twin.half = { id, at }; }
  };
  const twinWhole = () => { const h = twin.half; twin.half = null; if (h && twin.solo > 0) twinKeep(h.at); };
  const twinWindow = (tr, lockY = false) => {
    if (calm || !tr || tr.length < 2) return null;
    const end = tr[tr.length - 1];
    if (performance.now() - end.t > 70) return null;
    let first = end;
    for (let i = tr.length - 2; i >= 0 && end.t - tr[i].t <= 90; i--) first = tr[i];
    if (first === end) first = tr[tr.length - 2];
    const dt = end.t - first.t;
    if (dt < 8) return null;
    const sx = end.x - first.x, sy = lockY ? 0 : end.y - first.y;
    const da = Math.atan2(Math.sin(end.a - first.a), Math.cos(end.a - first.a));
    const parted = Math.abs(end.d - first.d) / 2, arc = (Math.abs(da) * (end.d + first.d)) / 4;
    return { first, end, dt, sx, sy, slid: Math.hypot(sx, sy), da, parted, arc };
  };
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
  const twinSpin = (tr) => {
    if (D.lockY || D.kind === 'B') return null;
    const wv = twinWindow(tr, false);
    if (!wv || !(wv.end.d > 24 && wv.first.d > 24)) return null;
    if (!(wv.arc >= TWIN_MIX * wv.parted) || wv.slid > TWIN_SLIDES * Math.max(wv.arc, wv.parted)) return null;
    let w = wv.da / wv.dt;
    const k = 1 / (2 * Math.tan(wv.da / 2)), rc = getRect();
    let cx = (wv.first.x + wv.end.x) / 2 - wv.sy * k - rc.left, cy = (wv.first.y + wv.end.y) / 2 + wv.sx * k - rc.top;
    if (!D.toPoint(cx, cy)) { cx = wv.end.x - rc.left; cy = wv.end.y - rc.top; if (!D.toPoint(cx, cy)) return null; }
    const far = twinFar(wv.end, rc, cx, cy, false);
    if (Math.abs(w) * far < RUN_MIN) return null;
    if (Math.abs(w) > SPIN_MAX) w = Math.sign(w) * SPIN_MAX;
    return { w, cx, cy, r: far, reach: reachFrom(cx, cy), first: wv.first, end: wv.end, da: wv.da };
  };
  const twinJoin = (spin, zoom) => {
    const c = twinStill(spin.first, spin.end, spin.da, zoom.s), rc = getRect();
    if (!c) return;
    const x = c[0] - rc.left, y = c[1] - rc.top;
    if (!D.toPoint(x, y)) return;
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
    if (!D.toPoint(zx, zy)) { zx = wv.end.x - rc.left; zy = D.lockY ? getCy() : wv.end.y - rc.top; if (!D.toPoint(zx, zy)) return null; }
    const far = twinFar(wv.end, rc, zx, zy, D.lockY);
    if (Math.abs(z) * far < RUN_MIN) return null;
    if (Math.abs(z) > ZOOM_RUN_MAX) z = Math.sign(z) * ZOOM_RUN_MAX;
    return { z, zx, zy, zr: far, zreach: reachFrom(zx, zy), s };
  };
  const HOLD_MS = 80;
  let heldAt = -1e9;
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
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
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
      if (distCoord(pend.from, pend.to) < DRAG_EPS) pend = null;
      return true;
    }
    dragMissed += 1;
    if (dragMissed >= 3) return flush();
    const gapF = Math.min(0.82, 1.45 * baseF);
    const mid = lerpCoord(pend.from, pend.to, gapF), from = pend.from;
    pend.from = mid;
    wayEnds();
    onPan(from, mid);
    if (distCoord(pend.from, pend.to) < DRAG_EPS) pend = null;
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
    chartId: D.euclidChart === 'proj' ? 1 : D.euclidChart === 'riemann' ? 2 : D.euclidChart === 'ring' ? 3 : D.euclidChart === 'logpolar' ? 4 : 0,
    originScale: D.scaleE,
    Rpx: getRpx(),
    ringMid: 0.54 * getRpx(),
    lpScale: 100,
  });
  const activeChart = () => (D.kind === 'S' ? (D.sphereChart || 'globe') : D.kind === 'E' ? (D.euclidChart || 'plane') : D.chart);
  const coordAt = (at, x, y) => {
    if (!at) return null;
    if (D.kind === 'H' && D.chart === 'uhp') { const G = geom(); return [(x - G.cx) / G.S, (G.y0 - y) / G.S]; }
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
      if (Ge.chartId === 4) {
        return at.lp || [(x - getCx()) / Ge.lpScale, -(y - getCy()) / Ge.lpScale];
      }
    }
    return at.z;
  };
  /** What the fingers have painted since the page opened: strokes begun, moves of a stroke handed on, taps (for the checks). */
  const painted = { strokes: 0, moves: 0, taps: 0 };
  D.painted = () => ({ ...painted });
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
        moved = 0; pend = null; invalidateRect(); caught = false; acc = [0, 0];
      } else {
        const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen';
        try { (ev.target && ev.target.setPointerCapture ? ev.target : canvas).setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the paint works without */ }
        if (pts.size === 0) invalidateRect();
        // (keep any ongoing Play or coast running while painting so a held pen paints a continuous trail over the moving surface)
        const [x, y] = local(ev);
        const lastAt = D.toPoint(x, y);
        pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, touch: ev.pointerType === 'touch', pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY, painting: true, moved: 0, lastAt });
        painted.strokes++;
        onPaintStart(lastAt, ev.pointerId, [x, y], ev.timeStamp);
        return;
      }
    }
    const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen', busy = !!run || wheeling;
    const originScale = D.kind === 'H'
      ? geom().originScale
      : D.kind === 'S'
      ? (D.sphereChart === 'peirce' ? getSphereGeom().S : getSphereGeom().originScale)
      : D.kind === 'E' && D.euclidChart && D.euclidChart !== 'plane'
      ? getEuclidGeom().originScale
      : D.scaleE;
    const panLeft = Math.hypot(rem[0], rem[1]) + Math.hypot(lead[0], lead[1])
      + Math.hypot(wm0x, wm0y) + Math.hypot(wm1x, wm1y) + Math.hypot(wm2x, wm2y);
    const fast = (run ? (run.turn ? Math.max(Math.abs(run.w) * run.r, Math.abs(run.z) * run.zr) : Math.hypot(run.vx, run.vy)) : 0) > CATCH_SPEED || panLeft * originScale > CATCH_LEFT;
    const endDirect = !!(run && run.direct) && !wheeling;
    if (busy) {
      run = null;
      clearPan();
      if (endDirect) onPanEnd();
    }
    try { (ev.target && ev.target.setPointerCapture ? ev.target : canvas).setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the drag works without */ }
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY });
    if (pts.size === 1) {
      moved = 0; pend = null; resetHardDrag(); resetSoftDrag(); invalidateRect(); caught = busy && fast; many = false; twin = null; twinGo = null;
      const [x, y] = local(ev), t = performance.now();
      // (a finger on the glass: a swipe of its own, from the middle; its way is kept as it lies on the screen)
      if (soft) { last = null; acc = [0, 0]; trail = [{ x: ev.clientX, y: ev.clientY, t, s: stampOf(ev) }]; }
      else {
        const at = D.toPoint(x, y);
        last = at ? { z: coordAt(at, x, y), p: at.p } : null;
        trail = last ? [{ x, y, t, s: stampOf(ev), z: last.z, p: last.p }] : [];
      }
      heldAt = t; onMotion();
    } else {
      // (a second finger: the two hold the picture between them, twin above; a third changes nothing, and the two
      // that came first go on. A mouse or a pencil with a finger: nothing moves until one alone is left.)
      flush(); flushSoftDrag(); last = null; trail = []; many = true;
      if (pts.size === 2 && [...pts.values()].every((q) => q.soft && !q.painting)) { const ids = [...pts.keys()]; twin = { ids, was: ids.map((id) => [pts.get(id).x, pts.get(id).y]), dirty: false, trail: [], half: null, solo: 0 }; twinGo = null; twinMark(); heldAt = performance.now(); onMotion(); }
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
      if (p.lastAt && at) { painted.moves++; onPaintMove(p.lastAt, at, ev.pointerId, [x, y], ev.timeStamp); }
      p.lastAt = at;
      return;
    }
    const starting = moved <= 5 && !many;
    if (p.pen && pts.size === 1) moved = Math.max(moved, off); else moved += Math.abs(ddx) + Math.abs(ddy);
    p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size !== 1) {
      last = null;
      if (twin && twin.ids.includes(ev.pointerId)) { twin.dirty = true; twinMark(ev.pointerId); heldAt = performance.now(); onMotion(); }
      return;
    }
    if (D.kind === 'B') return;
    if (moved <= 5) return;
    if (p.soft) {
      const t = performance.now();
      heldAt = t;
      const ty = D.lockY && trail.length ? trail[0].y : p.y;
      trail.push({ x: p.x, y: ty, t, s: stampOf(ev) });
      while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
      // A slow stroke can spend several events inside the tap tolerance.
      // Once it is a drag, include that travel exactly once.
      const dx = starting ? p.x - p.x0 : ddx, dy = starting ? p.y - p.y0 : ddy;
      let rawDx = -dx, rawDy = D.lockY ? 0 : -dy;
      if (D.kind === 'E' && D.euclidChart === 'ring') {
        const Ge = getEuclidGeom();
        const r = getRect();
        const rx = p.x - r.left - getCx(), ry = p.y - r.top - getCy();
        const rMin = 0.25 * (Ge.Rpx || getRpx());
        const r2 = Math.max(rx * rx + ry * ry, rMin * rMin);
        const rMid = Ge.ringMid || 0.54 * getRpx();
        const w = (-ry * dx + rx * dy) / r2;
        rawDx = -w * rMid;
        rawDy = 0;
      }
      queueSoftDrag(rawDx, rawDy, t);
      return;
    }
    const [x, y] = local(ev), at = D.toPoint(x, y), now = at ? { z: coordAt(at, x, y), p: at.p } : null, t = performance.now();
    // (the moves of one frame are made as one, in D.step: a finger that comes back into the disc from outside it
    // takes hold again where it now is; trail and heldAt are only updated while inside the disc)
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
      onMotion();
    } else if (now) {
      heldAt = t;
      trail = [{ x, y, t, s: stampOf(ev), z: now.z, p: now.p }];
    }
    last = now;
  };
  /**
   * A pointer lets go while it moves: the picture runs on. True if it does. `up`: the letting go's own time.
   * All the times here are the events' own (`s`), not the times the page came to hear of them.
   */
  const fling = (direct = false, up = NaN, carry = null) => {
    if (calm || trail.length < 2) return false;
    const end = trail[trail.length - 1];
    let from = trail.length - 1;
    for (let i = trail.length - 2; i >= 0 && end.s - trail[i].s <= 90; i--) from = i;
    if (from === trail.length - 1) from = trail.length - 2;                 // (moves that come far apart, as where a frame takes long: the one before the last)
    const first = trail[from], dt = end.s - first.s;
    if (dt < 4) return false;
    // (the share of its mean speed the run sets out with: none where the hand had slowed to a stop, or had stood)
    const rel = releaseKeep(trail, from, up);
    const keep = rel.keep;
    let vx = (keep * (end.x - first.x)) / dt, vy = D.lockY ? 0 : (keep * (end.y - first.y)) / dt;
    let s = Math.hypot(vx, vy);
    // Preserve peak release speed on accelerating fast flicks so a slower approach in the 90 ms window
    // does not dilute a rapid end-of-stroke whip.
    if (keep >= 0.85 && trail.length - from >= 3) {
      let tailFrom = trail.length - 1;
      for (let i = trail.length - 2; i >= from && end.s - trail[i].s <= 35; i--) tailFrom = i;
      if (trail.length - 1 - tailFrom >= 2) {
        const tailFirst = trail[tailFrom], tailDt = end.s - tailFirst.s;
        if (tailDt >= 12) {
          const tvx = (keep * (end.x - tailFirst.x)) / tailDt;
          const tvy = D.lockY ? 0 : (keep * (end.y - tailFirst.y)) / tailDt;
          const ts = Math.hypot(tvx, tvy);
          if (ts > 1.25 * s && ts >= 1.0 && (tvx * vx + tvy * vy) > 0.85 * s * ts) {
            vx = tvx; vy = tvy; s = ts;
          }
        }
      }
    }
    if (s < RUN_MIN) return false;
    if (direct && D.kind === 'H' && first.p && end.p) {
      const G = geom();
      const dScr = Math.hypot(end.x - first.x, end.y - first.y) / G.originScale;
      const dHyp = dist(first.p, end.p);
      if (dScr > 1e-6 && Number.isFinite(dHyp)) {
        const gain = Math.max(D.chart === 'uhp' ? 0.4 : 1, Math.min(2.5, dHyp / dScr));
        vx *= gain; vy *= gain;
        s = Math.hypot(vx, vy);
      }
    } else if (direct && D.kind === 'S' && (D.sphereChart === 'stereo' || D.sphereChart === 'projdisc' || D.sphereChart === 'lambert') && first.p && end.p) {
      const Gs = getSphereGeom();
      const dScr = Math.hypot(end.x - first.x, end.y - first.y) / Gs.originScale;
      const dS = 2 * Math.asin(Math.min(1, Math.hypot(end.p[0] - first.p[0], end.p[1] - first.p[1], end.p[2] - first.p[2]) / 2));
      if (dScr > 1e-6 && Number.isFinite(dS)) {
        const gain = Math.max(0.35, Math.min(2.5, dS / dScr));
        vx *= gain; vy *= gain;
        s = Math.hypot(vx, vy);
      }
    }
    if (s > RUN_MAX) { vx *= RUN_MAX / s; vy *= RUN_MAX / s; }
    let lastX = end.x, lastY = end.y;
    if (!direct && typeof getRect === 'function') {
      const rc = getRect();
      lastX = end.x - rc.left;
      lastY = end.y - rc.top;
    }
    // A mouse lift already moved the picture from the last filtered place to the pointer. At the drag's
    // speed, how much of the next frame has that used? Start the coast in the time left, at its full speed.
    const span = carry ? distCoord(first.z, end.z) : 0;
    const spent = span > DRAG_EPS ? dt * distCoord(carry.from, carry.to) / span : 0;
    run = { vx, vy, prev: 0, direct, lastX, lastY, spent };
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
    if (p && !p.painting && twin && twin.ids.includes(ev.pointerId)) stepTwin();
    // (where the hand is as it lets go, for D.hand: the pair while both are still known, this finger alone)
    const pairHand = p && !p.painting && twin && twin.ids.includes(ev.pointerId) ? handNow() : null;
    const lone = p && !p.painting ? (() => { const r = getRect(); return { x: p.x - r.left, y: p.y - r.top, r: 0, soft: !!p.soft }; })() : null;
    pts.delete(ev.pointerId);
    if (!p) return;
    if (p.painting) {
      const [x, y] = local(ev), at = D.toPoint(x, y), tap = p.moved <= 5 && ev.type === 'pointerup';
      if (tap && at) painted.taps++;
      onPaintEnd(ev.pointerId, tap, at, at ? 1 / scaleAt(at.p) : 0, [x, y]);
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
      twin = null; wayEnds(); onPanEnd();
      if (pairHand) handWas = pairHand;
    }
    if (pts.size) { last = null; trail = []; return; }
    const pair = twinGo; twinGo = null;
    // (the run of a pair is the pair's, and is led from where the pair was; any other is this finger's own)
    const pairRun = !!(many && pair && performance.now() - pair.at < TWIN_LIFT);
    if (lone && !pairRun) handWas = lone;
    if (D.kind === 'B') { if (many) onPanEnd(); return; }
    if (many) {                                                             // (two fingers that came down and went up again chose nothing)
      if (!(ev.type === 'pointerup' && p.soft && moved > 5)) { onPanEnd(); return; }
      // (the two of a pair are up, one a moment after the other: the run is the pair's, or there is none. A finger
      // that stayed on longer runs on as one finger does)
      if (pairRun) {
        if (pair.go) { run = { vx: pair.go.vx, vy: pair.go.vy, prev: 0, direct: true }; onMotion(); }
        // (a turn, a zoom, or both: one run, `turn`, with the speed of each; a speed of 0 is a part it has not)
        else if (pair.spin || pair.zoom) {
          const sp = pair.spin || { w: 0, cx: 0, cy: 0, r: 0, reach: 0 }, zm = pair.zoom || { z: 0, zx: 0, zy: 0, zr: 0, zreach: 0 };
          run = { vx: 0, vy: 0, prev: 0, direct: true, turn: true, w: sp.w, cx: sp.cx, cy: sp.cy, r: sp.r, reach: sp.reach, z: zm.z, zx: zm.zx, zy: zm.zy, zr: zm.zr, zreach: zm.zreach };
          onMotion();
        }
      }
      else fling(false, stampOf(ev));
      return;
    }
    if (moved <= 5 && ev.type === 'pointerup') { if (!caught) { const [x, y] = local(ev), at = D.toPoint(x, y); if (at) onTap(at.p, 1 / scaleAt(at.p)); } }
    else if (p.soft) { if (ev.type === 'pointerup') fling(false, stampOf(ev)); } // (a swipe: the frame that plays out the last of it tells the page that it is over)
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
  // Two fingers on a trackpad (a wheel): one swipe is one drag too, of a finger that went down on the middle of the
  // disc. Where that finger is, is kept as the swipe's whole way so far (acc, a vector of lengths: the finger stands
  // that far from the middle in that direction), so that fingers that come back to where they set out bring the
  // picture back to where it was. A swipe that has gone 2.6 from where it began takes hold afresh at the middle (a
  // finger that far out is 0.86 of the way to the rim, where a move across goes 2.6 times as far as a move along);
  // under the page's rule that turns nothing, as nothing does. It costs this alone: a round of the fingers wider
  // than that does not bring the picture back to the very place it left.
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
  const WHEEL_STEPPED_MIN_MS = 22, WHEEL_STEPPED_GAP_MS = 250;
  let acc = [0, 0], lastWheel = -1e9, rem = [0, 0], lead = [0, 0], wPrev = 0, wm0x = 0, wm1x = 0, wm2x = 0, wm0y = 0, wm1y = 0, wm2y = 0, frameMs = 8.3333, frameN = 0, wheeling = false, wheelKind = 'H', wheelChart = 'disc';
  let zRem = 0, zLead = 0, zm0 = 0, zm1 = 0, zm2 = 0, zPrev = 0, zooming = false, zAnchor = null;
  const clearPan = () => {
    rem = [0, 0]; lead = [0, 0];
    wm0x = wm1x = wm2x = wm0y = wm1y = wm2y = 0;
  };
  const sampleFrameMs = (raw) => {
    if (raw >= 3 && raw <= 35) {
      const k = frameN < 6 ? 0.5 : 0.15;
      frameMs = frameN === 0 ? raw : frameMs * (1 - k) + raw * k;
      frameN++;
    }
  };
  // Held-finger touch cadence smoother: spreads out-of-phase 60/120 Hz pointermove bursts across
  // ~1 frame with sub-frame lead and snaps cleanly on lift/pause.
  const softPend = { dx: 0, dy: 0 }, softCarry = { dx: 0, dy: 0, left: 0 };
  let softMoveAt = -1e9, softGapMs = 0, softStepPrev = 0;
  let softLastX = 0, softLastY = 0, softFrames = 0;
  const resetSoftDrag = () => {
    softPend.dx = 0; softPend.dy = 0;
    softCarry.dx = 0; softCarry.dy = 0; softCarry.left = 0;
    softMoveAt = -1e9; softGapMs = 0; softStepPrev = 0; softLastX = softLastY = softFrames = 0;
  };
  const flushSoftDrag = () => {
    const sx = softCarry.dx + softPend.dx, sy = softCarry.dy + softPend.dy;
    const at = softMoveAt > -1e8 ? softMoveAt : performance.now();
    softPend.dx = 0; softPend.dy = 0;
    softCarry.dx = 0; softCarry.dy = 0; softCarry.left = 0;
    if (sx || sy) swipe(sx, sy, at);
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
      swipe(ex, ey, softMoveAt > -1e8 ? softMoveAt : now);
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
    swipe(ex, ey, softMoveAt > -1e8 ? softMoveAt : now);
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
  const queueZoom = (dLogZ, x, y, bridge = 0) => {
    if (!Number.isFinite(dLogZ) || !dLogZ) return;
    zm0 += dLogZ * bridge;
    zRem += dLogZ * (1 - bridge);
    zAnchor = [x, y];
    if (!zooming) { zooming = true; zPrev = 0; }
    onMotion();
  };
  D.zoomBy = (dLogZ, x = getCx(), y = getCy()) => queueZoom(dLogZ, x, y);
  const fingerAt = (v) => { const d = Math.hypot(v[0], v[1]); if (d < 1e-12) return [0, 0]; const r = Math.tanh(d / 2) / d; return [v[0] * r, v[1] * r]; };
  /** A swipe goes on by (dx, dy), as a wheel tells of it (css pixels; the picture goes the other way), at the time `when`. */
  const swipe = (dx, dy, when, bridge = 0) => {
    if (D.kind === 'B') return;
    if (D.lockY) { dy = 0; if (!dx) return; }
    const curChart = activeChart();
    if (wheelKind !== D.kind || wheelChart !== curChart) { clearPan(); acc = [0, 0]; wheelKind = D.kind; wheelChart = curChart; }
    if (!wheeling && when - lastWheel > 250) acc = [0, 0];
    lastWheel = when;
    let vx, vy;
    if (D.kind === 'H') {
      const G = geom();
      wayGoes(dx, dy, when);
      if (D.chart === 'uhp') {
        vx = -dx / G.S; vy = dy / G.S;
      } else if (D.chart === 'klein') {
        vx = -dx / G.Rpx; vy = dy / G.Rpx;
      } else {
        vx = (-2 * dx) / G.Rpx; vy = (2 * dy) / G.Rpx;
      }
      const vd = Math.hypot(vx, vy);
      if (vd > 12) { vx *= 12 / vd; vy *= 12 / vd; }
    } else if (D.kind === 'S') {
      const Gs = getSphereGeom();
      if (Gs.chartId === 2) {
        vx = -dx / Gs.S; vy = dy / Gs.S;
      } else {
        const sc = Gs.originScale || getRpx();
        vx = -dx / sc; vy = dy / sc;
        const vd = Math.hypot(vx, vy);
        if (vd > 6) { vx *= 6 / vd; vy *= 6 / vd; }
      }
    } else {
      const Ge = getEuclidGeom();
      if (Ge.chartId === 1) {
        const sc = Ge.originScale || D.scaleE;
        vx = -dx / sc; vy = dy / sc;
        const vd = Math.hypot(vx, vy);
        if (vd > 12) { vx *= 12 / vd; vy *= 12 / vd; }
      } else if (Ge.chartId === 2) {
        const sc = Ge.originScale || getRpx();
        vx = -dx / sc; vy = dy / sc;
        const vd = Math.hypot(vx, vy);
        if (vd > 6) { vx *= 6 / vd; vy *= 6 / vd; }
      } else if (Ge.chartId === 3) {
        const sc = Ge.ringMid || 0.54 * getRpx();
        vx = -dx / sc; vy = 0;
      } else if (Ge.chartId === 4) {
        const sc = Ge.lpScale || 100;
        vx = -dx / sc; vy = dy / sc;
      } else {
        vx = -dx / D.scaleE; vy = dy / D.scaleE;
      }
    }
    wm0x += vx * bridge; wm0y += vy * bridge;
    rem[0] += vx * (1 - bridge); rem[1] += vy * (1 - bridge);
    if (!wheeling) { wheeling = true; wPrev = 0; onMotion(); }
  };
  /** A wheel event over the disc: true if it was taken (the page then scrolls nothing). */
  // (D.stop does not end a wheel's stream: a coast that still comes after the picture was stopped, by a press or by
  //  a new surface, is the same coast, and a key that is down by then should make no zoom of it either)
  const wheelOf = createWheelKind(), wheelRoute = createWheelRoute();
  D.wheelKind = () => lastWheelKind;
  let lastWheelKind = '';
  D.wheel = (ev) => {
    const r = wheeling || zooming ? getWheelRect() : getRect();
    // (a mouse's wheel, or two fingers on a trackpad: every event is read, so that a swipe is one stream)
    const tWheel = Number.isFinite(ev.timeStamp) ? ev.timeStamp : performance.now();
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
      const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1;
      const d = Math.max(-240, Math.min(240, (Math.abs(ev.deltaX) >= Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) * unit));
      if (!d) return true;
      gest.x = x; gest.y = y; gest.turn += d * SHIFT_TURN;
      clearTimeout(shiftRest);
      shiftRest = setTimeout(() => { if ((gest.made || gest.turn) && !gest.over) { gest.over = true; onMotion(); } }, SHIFT_REST);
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
      const dLogZ = mouse ? wheelZoom(ev) : isPinch ? -dy * 0.01 : Math.max(-0.28, Math.min(0.28, -dy * 0.0025));
      // His note of Wed 9 Dec 2026, 11:32, on the laptop with a mouse, the disc of 3333 in front: "The mouse is
      // simultaneously zoom and turn." A zoom about the point under the pointer keeps that point where it is by
      // sliding the pattern under it. On a flat picture the two together are a zoom about the pointer and no more.
      // On a disc of the hyperbolic plane, and on the sphere, the picture's frame stays in the middle of the pane,
      // so the slide shows as itself: the whole pattern rolls while it zooms (by 3.6 across one zoom out from 1 to
      // 0.43 with the pointer where his was, a fifth of the pane under the middle; the README has the table). So a
      // mouse's wheel zooms those about the middle, where nothing has to slide. Fingers keep the point between them
      // as they did: a pinch on a trackpad, which holds the pointer still, and on the glass.
      const rolls = mouse && ((D.kind === 'H' && D.chart !== 'uhp') || (D.kind === 'S' && D.sphereChart !== 'peirce') || (D.kind === 'E' && (D.euclidChart === 'proj' || D.euclidChart === 'riemann')));
      const [ax, ay] = !rolls && D.toPoint(bx, by) ? [bx, D.lockY ? getCy() : by] : [getCx(), getCy()];
      if (mouse) gest.turn = 0;
      run = null;
      queueZoom(dLogZ, ax, ay, smoothMouse ? 1 : steppedShare(tWheel, does));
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
      swipe(-w * (Ge.ringMid || 0.54 * getRpx()), 0, tWheel, panBridge);
      return true;
    }
    swipe(dx, dy, tWheel, panBridge);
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
  const gest = { runs: 0, rot: 0, scale: 1, turn: 0, seamZm: false, seamRo: false, x: 0, y: 0, made: false, over: false };
  const gForget = () => {
    gest.runs = 0; gest.rot = 0; gest.scale = 1; gest.seamZm = false; gest.seamRo = false;
    if ((gest.made || gest.turn) && !gest.over) { gest.over = true; onMotion(); }
  };
  /** A gesture event of Safari's over the picture: true if it was taken (the page then keeps it from the pane). */
  D.gesture = (ev) => {
    const r = getRect(), has = Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY) && (ev.clientX || ev.clientY);
    const x = has ? ev.clientX - r.left : getCx(), y = has ? ev.clientY - r.top : getCy();
    if (x < 0 || x > r.width || y < 0 || y > r.height) return false;
    ev.preventDefault();
    if (pts.size) return true;                                             // (fingers on the glass: the twin's)
    if (ev.type === 'gesturestart') {
      if (gest.runs <= 0) { gest.runs = 0; gest.rot = 0; gest.scale = 1; gest.seamZm = false; gest.seamRo = false; }
      else { gest.seamZm = true; gest.seamRo = true; }
      gest.runs++;
      return true;
    }
    if (ev.type === 'gestureend') {
      gest.runs = Math.max(0, gest.runs - 1);
      if (gest.runs <= 0) gForget(); else { gest.seamZm = true; gest.seamRo = true; }
      return true;
    }
    const sc = Number.isFinite(ev.scale) && ev.scale > 0 && ev.scale !== 1 ? ev.scale : null;
    const ro = Number.isFinite(ev.rotation) && ev.rotation !== 0 ? ev.rotation : null;
    if (gest.runs <= 0) {
      gest.runs = 1; gest.rot = ro || 0; gest.scale = sc || 1; gest.seamZm = false; gest.seamRo = false;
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
    const atPt = D.toPoint(x, y);
    if (D.kind === 'B' || D.lockY || !atPt) dRo = 0;
    const ax = atPt ? x : getCx(), ay = D.lockY ? getCy() : (atPt ? y : getCy());
    let any = false;
    if (dZm) { run = null; queueZoom(dZm, ax, ay); any = true; }
    if (dRo) { gest.turn -= dRo * DEG; gest.x = x; gest.y = y; any = true; }
    if (any) onMotion();
    return true;
  };
  /** The turn two fingers on a trackpad have made since the page was last told, made as one. True if anything was made. */
  const stepGesture = () => {
    let any = false;
    if (gest.turn) {
      const a = gest.turn, at = D.toPoint(gest.x, gest.y);
      gest.turn = 0;
      if (at && D.kind !== 'B' && !D.lockY) { run = null; wayEnds(); handWas = { x: gest.x, y: gest.y, r: 0 }; onTurn(at.p, a); gest.made = true; any = true; }
    }
    if (gest.over) { gest.over = false; if (gest.made) { gest.made = false; onPanEnd(); } }
    return any;
  };
  const stepDt = (now, prev, dtOverrideMs) => {
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) return Math.min(50, Math.max(2, dtOverrideMs));
    if (prev) { const raw = now - prev; sampleFrameMs(raw); return raw > 0 ? Math.min(40, Math.max(2, raw)) : frameMs; }
    return frameMs;
  };
  const panMultiStep = (sx, sy) => {
    const d = Math.hypot(sx, sy);
    if (!(d > 1e-6)) return;
    const parts = Math.max(1, Math.ceil(d / 0.45));
    for (let i = 0; i < parts; i++) onPan([0, 0], [sx / parts, sy / parts], i + 1 < parts);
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
        if (at) onTurn(at.p, -run.w * spin.far);
        run.w = at ? run.w * spin.k : 0;
      }
      if (run.z) {
        const zoom = travel(Math.abs(run.z) * run.zreach, dt, ZOOM_RUN_TAU, 'zoomTail');
        const took = onZoom(Math.exp(run.z * zoom.far), run.zx, run.zy);
        run.z = took === false ? 0 : run.z * zoom.k;
      }
      if (!run.w && !run.z) { run = null; onPanEnd(); return false; }
      return true;
    }
    const speed = Math.hypot(run.vx, run.vy);
    const { k, far } = travel(speed, dt, RUN_TAU, 'tail');
    const finished = run.tail === 1 || !speed;
    if (run.direct || (D.kind === 'E' && D.euclidChart === 'ring')) {
      if (D.kind === 'H') {
        const G = geom();
        let sx = (run.vx * far) / G.originScale, sy = (-run.vy * far) / G.originScale;
        const sd = Math.hypot(sx, sy);
        if (sd > 12) { sx *= 12 / sd; sy *= 12 / sd; }
        if (sx || sy) {
          let blocked = false;
          if (D.chart === 'uhp') blocked = onPan([0, 1], [sx, Math.exp(sy)], false, true) === false;
          else {
            const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
            for (let i = 0; i < parts; i++) if (onPan([0, 0], fingerAt([sx / parts, sy / parts]), i + 1 < parts, true) === false) blocked = true;
          }
          if (blocked) {
            run.vx *= 0.25; run.vy *= 0.25;
            if (Math.hypot(run.vx, run.vy) < RUN_END * 4) { run = null; onPanEnd(); return false; }
          }
        }
      } else if (D.kind === 'S' || (D.kind === 'E' && D.euclidChart === 'riemann')) {
        const isE = D.kind === 'E', Gs = isE ? getEuclidGeom() : getSphereGeom();
        const stepPxX = run.vx * far, stepPxY = run.vy * far;
        run.vx *= k; run.vy *= k;
        if (!isE && Gs.chartId === 2) {
          const sx = stepPxX / Gs.S, sy = -stepPxY / Gs.S;
          if (sx || sy) onPan([0, 0], [sx, sy], false);
        } else {
          const sc = Gs.originScale || getRpx();
          panMultiStep(stepPxX / sc, -stepPxY / sc);
        }
        if (finished) { run = null; onPanEnd(); return false; }
        return true;
      } else if (D.kind === 'E' && D.euclidChart === 'ring') {
        const Ge = getEuclidGeom();
        const w = ringTangentW(run.lastX ?? getCx(), run.lastY ?? getCy(), run.vx, run.vy, Ge);
        if (run.direct) { const dTh = w * far; if (dTh) onPan([0, 0], [dTh, 0], false); }
        else swipe(-w * (Ge.ringMid || 0.54 * getRpx()) * far, 0, now);
        run.vx *= k; run.vy *= k;
        if (finished) { const was = run.direct; run = null; if (was) onPanEnd(); return false; }
        return true;
      } else if (D.kind !== 'B') {
        const Ge = D.kind === 'E' && D.euclidChart && D.euclidChart !== 'plane' ? getEuclidGeom() : null;
        const sc = Ge ? (Ge.chartId === 4 ? (Ge.lpScale || 100) : (Ge.originScale || D.scaleE)) : D.scaleE;
        const sx = (run.vx * far) / sc, sy = (-run.vy * far) / sc;
        if (sx || sy) onPan([0, 0], [sx, sy], false);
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
  const stepTwin = () => {
    if (!twin || !twin.dirty) return false;
    twin.dirty = false;
    const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
    if (!a || !b) return false;
    const was = twin.was, now = [[a.x, a.y], [b.x, b.y]];
    twin.was = now;
    const dx = (now[0][0] + now[1][0] - was[0][0] - was[1][0]) / 2, dy = D.lockY ? 0 : (now[0][1] + now[1][1] - was[0][1] - was[1][1]) / 2;
    const ux = was[1][0] - was[0][0], uy = was[1][1] - was[0][1], vx = now[1][0] - now[0][0], vy = now[1][1] - now[0][1];
    // (the angle from where the line between the two was to where it is: on the glass y runs down, in the picture up.
    // Fingers that all but touch have no line to turn. Frieze strips stay horizontal and vertically centered: lockY
    // disables manual two-finger rotation and locks zoom/slide vertically to the strip centerline.)
    const d0 = Math.hypot(ux, uy), d1 = Math.hypot(vx, vy), apart = d0 > 24 && d1 > 24;
    const turn = (!D.lockY && apart) ? -Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) : 0;
    const rawLogZ = apart ? Math.log(d1 / d0) : 0;
    const dLogZ = Math.abs(rawLogZ) > 1e-6 ? Math.max(-0.5, Math.min(0.5, rawLogZ)) : 0;
    if (!dx && !dy && !turn && !dLogZ) return false;
    if (D.kind !== 'B' && (dx || dy)) { wayEnds(); slideBy(dx, dy); }
    const r = getRect();
    const mx = (now[0][0] + now[1][0]) / 2 - r.left, my = D.lockY ? getCy() : (now[0][1] + now[1][1]) / 2 - r.top;
    if (dLogZ) { wayEnds(); onZoom(Math.exp(dLogZ), mx, my); }
    if (D.kind !== 'B' && !D.lockY && turn) {
      const at = D.toPoint(mx, my);
      if (at) onTurn(at.p, turn);
    }
    return true;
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
        const sc = Ge ? (Ge.chartId === 4 ? (Ge.lpScale || 100) : (Ge.originScale || D.scaleE)) : D.scaleE;
        onPan([0, 0], [dx / sc, -dy / sc], true);
      }
      return;
    }
    const G = geom();
    if (D.chart === 'uhp') { onPan([0, 1], [dx / G.S, Math.exp(-dy / G.S)], true, true); return; }
    const k = (D.chart === 'klein' ? 1 : 2) / G.Rpx;
    let sx = dx * k, sy = -dy * k;
    const sd = Math.hypot(sx, sy);
    if (sd > 3) { sx *= 3 / sd; sy *= 3 / sd; }
    const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
    for (let i = 0; i < parts; i++) onPan([0, 0], fingerAt([sx / parts, sy / parts]), true, true);
  };
  /** Is the picture still on its way (a swipe being played out, a zoom, a run, a move of the finger not yet made)? */
  D.moving = () => wheeling || zooming || !!pend || !!run || !!(twin && twin.dirty) || !!gest.turn || gest.over || !!softPend.dx || !!softPend.dy || softCarry.left > 0;
  D.holding = () => (pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS;
  D.hasHand = () => pts.size > 0;
  /**
   * Where the hand is that moves the picture, or last was (a run, a swipe being played out): { x, y, r }, px of the
   * picture's frame; r is half of how far two fingers are apart, 0 for one finger, a mouse, a wheel (whose hand is
   * the pointer) or a trackpad's twist. Null before any hand. A page that keeps a picture by a point asks it: what
   * a slide is to be made into there depends on where the hand is (page.js, movePattern, of a rosette). The run two
   * fingers leave is led from where the two were, with their distance, so that it sets out as it went under them;
   * a finger that stays on longer leads its own.
   * One finger on the glass is played out through the swipe's filter (stepWheel), a little behind the finger. The
   * hand that leads the picture is then where the finger was when it made the part that is played now: the finger,
   * less what is still to be played of its way. So the turns of a picture kept by a point add up to the angle the
   * finger went round, exactly, however fast it went. A mouse that holds the picture is played out a little behind it
   * as well (stepHardDrag), and its hand is told the same way. (Until Sat 12 Dec 2026 a mouse's was the pointer itself:
   * a drag that set out near a rosette's centre turned it by 0.84 to 0.94 rad where the pointer went 1.01 round.)
   */
  D.hand = () => {
    const h = handNow() || handWas;
    if (!h) return null;
    const activeSoft = h.soft && D.kind === 'E' && (!D.euclidChart || D.euclidChart === 'plane');
    const k = activeSoft && wheeling && wheelKind === 'E' ? D.scaleE : 0;
    const sx = activeSoft ? (softPend.dx + softCarry.dx) : 0;
    const sy = activeSoft ? (softPend.dy + softCarry.dy) : 0;
    const left = !h.soft && pend && pts.size === 1 && D.kind === 'E' && (!D.euclidChart || D.euclidChart === 'plane') ? D.scaleE : 0;   // (a mouse's)
    const mx = left ? (pend.to[0] - pend.from[0]) * left : 0, my = left ? (pend.to[1] - pend.from[1]) * left : 0;
    return { x: h.x - (rem[0] + lead[0]) * k + sx - mx, y: h.y + (rem[1] + lead[1]) * k + sy + my, r: h.r };
  };
  D.isAutonomous = () => !!run && pts.size === 0 && !pend;
  /** One frame of the zoom being played out via exponential smoothing; true while there is more to come. */
  const stepZoom = (now, dtOverrideMs = NaN) => {
    if (!zooming) return false;
    const dt = stepDt(now, zPrev, dtOverrideMs);
    zPrev = now;
    let step = 0;
    let moreCrisp = Math.abs(zRem) >= ZOOM_EPS || Math.abs(zLead) >= ZOOM_EPS;
    if (zRem || zLead) {
      const a = 1 - Math.exp(-dt / ZOOM_TAU);
      const m = zRem * a; zRem -= m; zLead += m;
      const s = zLead * a; zLead -= s; step += s;
      moreCrisp = Math.abs(zRem) >= ZOOM_EPS || Math.abs(zLead) >= ZOOM_EPS;
      if (!moreCrisp) { step += zRem + zLead; zRem = zLead = 0; }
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
    const more = moreCrisp || moreMouse;
    if (step) {
      const ax = zAnchor ? zAnchor[0] : getCx();
      const ay = D.lockY ? getCy() : (zAnchor ? zAnchor[1] : getCy());
      onZoom(Math.exp(step), ax, ay);
    }
    if (!more) { zooming = false; zPrev = 0; zAnchor = null; onPanEnd(); }
    return more;
  };
  /** One frame of the swipe being played out; true while there is more to come. */
  const stepWheel = (now, dtOverrideMs = NaN) => {
    if (!wheeling) return false;
    const dt = stepDt(now, wPrev, dtOverrideMs);
    wPrev = now;
    if (D.lockY) { rem[1] = 0; lead[1] = 0; wm0y = wm1y = wm2y = 0; }
    let sx = 0, sy = 0;
    const eps = wheelKind === 'H' ? WHEEL_EPS : 2.5e-5;
    let moreCrisp = Math.hypot(rem[0], rem[1]) >= eps || Math.hypot(lead[0], lead[1]) >= eps;
    if (rem[0] || rem[1] || lead[0] || lead[1]) {
      const a = 1 - Math.exp(-dt / WHEEL_TAU), mx = rem[0] * a, my = rem[1] * a;
      rem[0] -= mx; rem[1] -= my; lead[0] += mx; lead[1] += my;
      const stepX = lead[0] * a, stepY = lead[1] * a;
      lead[0] -= stepX; lead[1] -= stepY; sx += stepX; sy += stepY;
      // A steady finger may deliver one sample on this tick and three
      // on the next. Redistribute only travel already queued in lead.
      // Debiting it here keeps both the endpoint and D.hand exact. Leave
      // starts, catches and reversals alone.
      if (pts.size === 1 && !twin && now - softMoveAt < 36) {
        const change = Math.hypot(sx - softLastX, sy - softLastY);
        const last = Math.hypot(softLastX, softLastY);
        if (++softFrames > 8 && last > eps && change > 0 && change < 0.5 * last) {
          const share = Math.min(0.55, 3 * (0.5 - change / last), 0.35 * Math.hypot(lead[0], lead[1]) / change);
          const dx = share * (softLastX - sx), dy = share * (softLastY - sy);
          sx += dx; sy += dy;
          lead[0] -= dx; lead[1] -= dy;
        }
        softLastX = sx; softLastY = sy;
      } else softLastX = softLastY = softFrames = 0;
      moreCrisp = Math.hypot(rem[0], rem[1]) >= eps || Math.hypot(lead[0], lead[1]) >= eps;
      if (!moreCrisp) { sx += rem[0] + lead[0]; sy += rem[1] + lead[1]; rem = [0, 0]; lead = [0, 0]; }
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
    const more = moreCrisp || moreMousePan;
    if (wheelKind === 'H') {
      if (wheelChart === 'uhp') {
        if (sx || sy) onPan([0, 1], [sx, Math.exp(sy)], false, true);
      } else {
        const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
        if (sx || sy) {
          const anew = way.fresh || way.straight;
          way.fresh = false;
          for (let i = 0; i < parts; i++) {
            if (anew) acc = [0, 0];
            const next = [acc[0] + sx / parts, acc[1] + sy / parts];
            onPan(fingerAt(acc), fingerAt(next), i + 1 < parts, anew);
            acc = anew || Math.hypot(next[0], next[1]) > 2.6 ? [0, 0] : next;
          }
        }
      }
    } else if ((wheelKind === 'S' && wheelChart !== 'peirce') || (wheelKind === 'E' && wheelChart === 'riemann')) {
      panMultiStep(sx, sy);
    } else if (wheelKind !== 'B' && (sx || sy)) {
      onPan([0, 0], [sx, sy], false);
    }
    if (!more) { wheeling = false; wPrev = 0; onPanEnd(); }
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
    const tw = stepTwin(), gs = stepGesture();
    const g = stepRun(now, dtOverrideMs), w = stepWheel(now, dtOverrideMs), z = stepZoom(now, dtOverrideMs);
    return g || w || z || tw || gs || hd || !!pend || softCarry.left > 0 || ((pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS);
  };
  /** Drop every move still on its way (the page shows another pattern, or the same one from its opening place). */
  D.stop = () => { pend = null; resetHardDrag(); last = null; run = null; twinGo = null; wheeling = false; resetWheelCadence(); clearPan(); acc = [0, 0]; wPrev = 0; zooming = false; zRem = 0; zLead = 0; zm0 = 0; zm1 = 0; zm2 = 0; zPrev = 0; zAnchor = null; resetSoftDrag(); if (twin) twin.dirty = false; gest.turn = 0; gest.seamZm = false; gest.seamRo = false; gest.made = false; gest.over = false; wayEnds(); };
  /** For the checks: are two fingers holding the picture? */
  D.twin = () => !!twin;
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
