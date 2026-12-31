// hand-chart.js — the pattern's charts as a hand meets them (pattern-gestures.js): where a point of the screen is in the
// chart that is shown, how far two places are from each other there, and which step of the picture goes with a step of
// the screen. It asks the pane and keeps nothing of the hand.

import { fromDisc, toDisc } from './hyp.js';
import { isRadialChart } from './radial-chart.js';
import { EUCLID_CHART_IDS, ringRadius } from './euclid-chart.js';
import { RING_BAND_HALF } from './exposure.js';
import { clamp, combine3, smoothstep } from './gl-math.js';
import { SPHERE_CHART_IDS } from './sphere-chart.js';
import { PLANE_ID, PROJ_ID, RIEMANN_ID, RING_ID, GLOBE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';
import { flatSphereDisc, isSheetChart, liesLevel, asBall } from './chart-kinds.js';
import { isStripChart } from './strip-chart.js';
import { holeRadius, isRingChart, waistRadius } from './ring-chart.js';

/** Where the middle's point of the band comes to that goes sx along the strip and sy up, in the plane's own unit. */
const bandStep = (sx, sy) => [sx, Math.atan(Math.sinh(sy))];
export const fingerAt = (v) => { const d = Math.hypot(v[0], v[1]); if (d < 1e-12) return [0, 0]; const r = Math.tanh(d / 2) / d; return [v[0] * r, v[1] * r]; };
/** Map a wheel-filter step (sx, sy) at normalized disc/klein pointer (u, v) via the chart Jacobian to a geodesic step, of `most` units at the most. */
const hypWheelStep = (chart, u, v, sx, sy, most = 12) => {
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
  const cap = d > most ? most / d : 1;
  return { p, v: [vx * cap, vy * cap, vz * cap], d: d * cap, from: toDisc(p) };
};

/**
 * D: the pane. Then its sizes and its charts' geometry, as attachPatternGestures is given them; and what moves the
 * picture: onPan(from, to, more, anew, source).
 */
export function createHandChart(D, { getRect, getRpx, getCx, getCy, geom, sphereGeom, euclidGeom }, onPan) {
  // THE BAND (chart.js). Its places are [along, up], the strip's own measure, and a point of the pattern stays under the
  // hand that holds it, along the strip and across it: every step of a hand is handed on as the two places it goes
  // between. A step with no hand on the picture, a wheel's and a coast's, is the middle's. Off the edges the hand holds
  // the last place short of them.
  // THE GEODESIC STRIP (strip-chart.js) is to a hand what the band is, and its places are the same everywhere: so far along the
  // line and so far off it, told from the pane's middle, for the line itself goes with the hand (page-camera.js, slideStrip).
  // A RING, a frieze's (euclid-chart.js) or a tube's (ring-chart.js), goes round and no other way: a place of it is its angle from the top, and a hand has it go round by as much as it goes round the middle itself, wherever it is.
  const ofTube = () => D.kind === 'H' && isRingChart(D.chart), onRing = () => ofTube() || (D.kind === 'E' && D.euclidChart === 'ring');
  const onHalfPlane = () => D.kind === 'H' && D.chart === 'uhp', onBand = () => D.kind === 'H' && liesLevel(D.chart) && !ofTube(), onStrip = () => D.kind === 'H' && isStripChart(D.chart);
  // THE DEEP CAMERA (hyp-deep-zoom.js). Past 16 times a chart is held by the places of that camera, whichever chart it is, and
  // every step of a hand is the way of one of them over the screen: the camera's own unit is as long as it says only where
  // the camera stands, and with the rim in the picture that is another place than the hand's.
  const deepNow = () => (D.kind === 'H' && D.deep ? D.deep() : null);
  /** Px of the screen for one unit of a swipe or a coast there: as much as either may ask for is counted in it. */
  const deepPx = (deep) => Math.max(1, deep.scalePx);
  /** The place at (x, y) goes by (dx, dy) px of the screen; or, where that is beyond the rim or all but on it, the one a quarter of the picture inside. False where a fence stops it. */
  const slideDeep = (x, y, dx, dy, more, source) => {
    const { W, H, deep } = geom(), inside = deep.h0Px - (x - W / 2) * deep.nx - (y - H / 2) * deep.ny, least = Math.max(4, 2 * Math.hypot(dx, dy));
    if (deep.mode !== 2 && inside < least) { const by = Math.max(least, 0.25 * Math.min(W, H)) - inside; x -= by * deep.nx; y -= by * deep.ny; }
    const from = D.toPoint(x, y), to = D.toPoint(x + dx, y + dy);
    return !from || !to || onPan(from.z, to.z, more, true, source) !== false;
  };
  // THE RADIAL VIEWS (radial-chart.js). Far from the middle such a picture is pressed thin across its radius: a point
  // held there and carried a finger's width sideways would go many of the plane's units, and the whole picture would
  // whirl. So in them every hand slides the picture as if it held the middle (a wheel's step and a coast's are the
  // middle's in every chart), and turns it about the middle. A zoom, by two fingers, a wheel or the card, is about the
  // middle too: the picture is a disc about it, and the place under the hand is kept by no slide of the plane.
  const radialNow = () => D.kind === 'H' && isRadialChart(D.chart);
  const activeChart = () => (D.kind === 'S' ? (D.sphereChart || 'globe') : D.kind === 'E' ? (D.euclidChart || 'plane') : D.chart);
  const getSphereGeom = () => {
    if (sphereGeom) return sphereGeom();
    const sc = D.sphereChart || 'globe';
    const chartId = SPHERE_CHART_IDS[sc] ?? GLOBE_ID;
    const R = getRpx();
    return { chart: sc, chartId, Rpx: R, S: R, originScale: chartId === PROJDISC_ID || chartId === LAMBERT_ID ? 0.5 * R : R };
  };
  const getEuclidGeom = () => (euclidGeom ? euclidGeom() : {
    chart: D.euclidChart || 'plane',
    chartId: EUCLID_CHART_IDS[D.euclidChart] ?? PLANE_ID,
    originScale: D.scaleE,
    Rpx: getRpx(),
    ringMid: 0.54 * getRpx(),
  });
  /** The geometry of a chart that bends the plane (proj, riemann, the ring); null in the plain one, and off the plane. */
  const bentGeom = () => (D.kind === 'E' && D.euclidChart && D.euclidChart !== 'plane' ? getEuclidGeom() : null);
  /** The ring that is up, by its geometry; and the radius that it has where the strip that is laid round it has its middle line. */
  const ringNow = () => (ofTube() ? geom() : getEuclidGeom()), ringMid = (Ge) => (Ge.ringMid ?? (ofTube() ? waistRadius(Ge) : 0)) || 0.54 * getRpx();
  /** The radius of the hole in it, px. (A flat strip is wound round as far out as any print of it reaches: exposure.js) */
  const ringHole = (Ge) => (ofTube() ? holeRadius(Ge) : Ge.ringKappa > 0 ? ringRadius(Ge, -RING_BAND_HALF) : 0);
  /**
   * How far round, radians, as a clock goes, a hand takes a ring that goes straight from the px (x0, y0) to (x1, y1). Over the ring that is the angle that it goes round the middle, and what it holds stays under it. In the hole it holds nothing: there it turns the ring no faster
   * than it would on the edge of the hole, and the less the nearer to the middle it passes; and what it has under it as it comes out is what it holds from there on. (By the angle alone a finger that passed 8 px beside the middle whipped the ring round by 74 degrees in one
   * picture, and one that went through it by 180. Until Wed 30 Dec 2026)
   */
  const roundBy = (x0, y0, x1, y1) => {
    const a = [x0 - getCx(), y0 - getCy()], d = [x1 - x0, y1 - y0], hole = ringHole(ringNow()), far = a[0] * a[0] + a[1] * a[1], long = d[0] * d[0] + d[1] * d[1], goes = a[0] * d[0] + a[1] * d[1], past = a[0] * d[1] - a[1] * d[0];
    if (!(long > 0)) return 0;
    // (from which part of the way to which it is in the hole)
    const cuts = goes * goes - long * (far - hole * hole), half = cuts > 0 ? Math.sqrt(cuts) : 0, enters = cuts > 0 ? clamp((-goes - half) / long, 0, 1) : 1, leaves = cuts > 0 ? clamp((half - goes) / long, 0, 1) : 1, rest = 1 - leaves;
    return Math.atan2(enters * past, far + enters * goes) + (leaves > enters ? (past * (leaves - enters)) / (hole * hole) : 0) + Math.atan2(rest * past, far + 2 * leaves * goes + leaves * leaves * long + rest * (goes + leaves * long));
  };
  /** Px of the screen for one of the plane's units at the picture's middle (Ge: bentGeom's), and for one of the sphere's (on a sheet of it: anywhere). */
  const planePx = (Ge) => (Ge && Ge.originScale) || D.scaleE;
  const spherePx = (Gs) => (isSheetChart(Gs.chartId) ? Gs.S : Gs.originScale || getRpx());

  /**
   * Where a hand at (x, y) of the pane has hold of the picture: there. But of a ball that is drawn larger than all of it has room for, and that draws back as it turns (disc.js, ownBall), the rim comes in, and goes by under the hand. By the rim a px
   * is many degrees, and beside it none: the ball whirled there, and then stood still. So a hand has hold of such a one no farther out than HOLDS of its radius.
   * on: a finger or a mouse is on it, and keeps its place. Then that is so only as far as the ball has still to draw back: from LEFT times its own size on. One that has drawn back, or hardly has to, is held as far out as NEARLY of its radius, and at 0.98 of
   * that a place is 2 to 4 px beside the finger. (At HOLDS it slipped by up to 18 px there, on 223 too, which draws back by a thirtieth, and on ∗332 half open. Held to the very rim, as the Pattern's globe is, it leapt as a finger went over that: by 7 to 11
   * degrees for 8 px. So the turn goes evenly over the rim. Both by the second reader, Mon 28 Dec 2026)
   */
  const HOLDS = 0.8, NEARLY = 0.95, LEFT = [1, 1.25];
  function holdAt(x, y, on = false) {
    const own = ownBall(), r = getRpx(), dx = x - getCx(), dy = y - getCy(), far = Math.hypot(dx, dy), most = own && r * (on ? NEARLY - (NEARLY - HOLDS) * smoothstep(...LEFT, r / own) : HOLDS);
    return own && far > most ? [getCx() + (dx * most) / far, getCy() + (dy * most) / far] : [x, y];
  }
  const ownBall = () => D.ownBall?.() ?? 0;

  const local = (ev) => { const r = getRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  const BAND_EDGE = 1.5;
  const stripAt = (x, y) => { const { upright, W, H, S } = geom(), right = (x - W / 2) / S, up = (H / 2 - y) / S; return upright ? [up, -right] : [right, up]; };
  const bandAt = (x, y) => { if (onStrip()) return stripAt(x, y); const G = geom(); return G.upright ? [(G.cy - y) / G.S, Math.max(-BAND_EDGE, Math.min(BAND_EDGE, (G.cx - x) / G.S))] : [(x - G.cx) / G.S, Math.max(-BAND_EDGE, Math.min(BAND_EDGE, (G.cy - y) / G.S))]; };
  const coordAt = (at, x, y) => {
    if (!at) return null;
    if (ofTube()) return [Math.atan2(x - getCx(), -(y - getCy())), 0];
    if (deepNow()) return at.z;
    if (onHalfPlane()) { const G = geom(); return [(x - G.cx) / G.S, (G.y0 - y) / G.S]; }
    if (onBand()) return bandAt(x, y);
    if (D.kind === 'S') {
      if (D.sphereChart === 'stereo' || D.sphereChart === 'projdisc' || D.sphereChart === 'lambert') return at.p;
      if (isSheetChart(D.sphereChart)) return at.pq || at.z;
    }
    const Ge = bentGeom();
    if (Ge) {
      if (Ge.chartId === PROJ_ID) {
        const dx = x - getCx(), dy = y - getCy(), maxR = 0.96 * Ge.Rpx, r = Math.hypot(dx, dy);
        if (r > maxR && r > 1e-9) {
          const sc = maxR / r;
          const clamped = D.toPoint(getCx() + dx * sc, getCy() + dy * sc);
          if (clamped) return clamped.z;
        }
        return at.z;
      }
      if (Ge.chartId === RIEMANN_ID) {
        if (at.s2) return at.s2;
        const ux = (x - getCx()) / Ge.Rpx, uy = -(y - getCy()) / Ge.Rpx;
        const r2 = ux * ux + uy * uy;
        if (r2 >= 1) { const r = Math.sqrt(r2) || 1; return [ux / r, uy / r, 0]; }
        return [ux, uy, Math.sqrt(1 - r2)];
      }
      if (Ge.chartId === RING_ID) {
        return [Number.isFinite(at.ringTheta) ? at.ringTheta : Math.atan2(x - getCx(), -(y - getCy())), 0];
      }
    }
    return at.z;
  };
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
    if (onRing()) to = [from[0] + roundBy(fx, fy, tx, ty), 0];
    if (D.lockY) to = [to[0], from[1]];
    return { from, to };
  };
  const distCoord = (a, b) => {
    if (!a || !b) return 0;
    if (a.length === 3 || b.length === 3) return Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
    const plain = !deepNow();
    if (plain && onHalfPlane()) {
      const v0 = Math.max(1e-6, a[1]), v1 = Math.max(1e-6, b[1]);
      return Math.hypot((b[0] - a[0]) / v0, Math.log(v1 / v0));
    }
    if (plain && onBand() && !onStrip()) {
      const c = Math.max(0.07, Math.min(Math.cos(a[1]), Math.cos(b[1])));
      return Math.hypot(b[0] - a[0], b[1] - a[1]) / c;
    }
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (D.kind === 'H' && !(plain && (onStrip() || onRing()))) {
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
    if (onHalfPlane() && !deepNow() && a[1] > 1e-9 && b[1] > 1e-9) {
      return [a[0] + (b[0] - a[0]) * f, D.lockY ? a[1] : a[1] * Math.pow(b[1] / a[1], f)];
    }
    return [a[0] + (b[0] - a[0]) * f, D.lockY ? a[1] : a[1] + (b[1] - a[1]) * f];
  };

  /**
   * How far a hand at that place turns a ring as it goes by (vx, vy): by the angle round the middle, and nearer to that than the hole's edge, or than a quarter of the picture's radius, no faster than there. Two fingers with that place between them, r px from either, turn the line between them by w as well: a ring goes round and no other way, and
   * this is the turn that comes nearest to what both of them did.
   */
  const ringTangentW = (localX, localY, vx, vy, Ge, r = 0, w = 0) => {
    const rx = localX - getCx(), ry = localY - getCy(), rMin = Math.max(0.25 * (Ge.Rpx || getRpx()), r ? 0 : ringHole(Ge));
    return (-ry * vx + rx * vy + r * r * w) / Math.max(rx * rx + ry * ry + r * r, rMin * rMin);
  };
  const panMultiStep = (sx, sy, source = 'drag') => {
    const d = Math.hypot(sx, sy);
    if (!(d > 0)) return;
    const parts = Math.max(1, Math.ceil(d / 0.45));
    for (let i = 0; i < parts; i++) onPan([0, 0], [sx / parts, sy / parts], i + 1 < parts, false, source);
  };
  /**
   * By the rim of a disc a px is many units, and a slide there takes the whole picture along by hundreds of px. What Unfold has laid open has places that it goes no farther than, and leapt from the one to the other. So in the last
   * fifteenth of the way to the rim it goes no more than eight times as far as it would in the middle, and nowhere more than a unit in one picture. (x, y): the step as it would be in the middle. (On a ball it has no such places, and
   * goes by its rim as the Pattern does: open-wall.js)
   */
  const mostOf = (x, y) => (D.wall ? Math.min(1, 8 * Math.hypot(x, y)) : 12);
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
    if (G.deep) { const k = deepPx(G.deep); return slideDeep(hasAnchor ? ax : G.W / 2, hasAnchor ? ay : G.H / 2, k * sx, -k * sy, false, source); }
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
    if (isStripChart(chart)) return onPan([0, 0], G.upright ? [sy, -sx] : [sx, sy], false, true, source) !== false;
    if (hasAnchor) {
      const Rpx = G.Rpx || getRpx() || 1;
      const u = (ax - cx) / Rpx, v = -(ay - cy) / Rpx;
      const atCenter = Math.hypot(u, v) < 1e-6;
      if (freshReset && !atCenter) onPan([0, 0], [0, 0], true, true, source);
      const step = hypWheelStep(chart, u, v, sx, sy, mostOf(sx, sy));
      if (!step) return true;
      const parts = Math.max(1, Math.ceil(step.d));
      const subD = step.d / parts;
      const sh = Math.sinh(subD) / step.d;
      const ch = Math.cosh(subD);
      const to = toDisc(combine3(ch, step.p, sh, step.v));
      // Only pass anew=true directly when anchored at [0,0]; off-center steps keep straightStep home continuous.
      const stepAnew = atCenter ? !!(anew || freshReset) : false;
      let blocked = false;
      for (let i = 0; i < parts; i++) if (onPan(step.from, to, i + 1 < parts, stepAnew, source) === false) blocked = true;
      return !blocked;
    }
    // (a radial view keeps home from step to step, as the discs do under a hand. Taken anew at each, a swipe that went round three times in 60 px left the soft disc of ∗642 turned by 74 degrees)
    const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy))), own = !!(freshReset || !isRadialChart(chart));
    let blocked = false;
    for (let i = 0; i < parts; i++) if (onPan([0, 0], fingerAt([sx / parts, sy / parts]), i + 1 < parts, own, source) === false) blocked = true;
    return !blocked;
  };
  /** Shared pointer-anchored S^2 step for spherical charts (except Peirce) and Euclidean Riemann sphere. */
  const stepAnchoredS2 = (isE, Gs, ax, ay, stepPxX, stepPxY, source) => {
    const chart = isE ? 'riemann' : D.sphereChart;
    if (chart && Number.isFinite(ax) && Number.isFinite(ay)) {
      [ax, ay] = holdAt(ax, ay);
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
          // (by the edge the place under the finger goes more slowly than the ball turns, and at the edge itself not at all. Riemann's sphere may be as large as it likes: it is held a quarter of a px inside)
          const maxR2 = chart === 'globe' ? 0.998 : flatSphereDisc(chart) || asBall(chart) ? Math.max(0.9995, isE ? 1 - 0.5 / denom : 0) : Infinity;
          if (r2 > maxR2) { const s = Math.sqrt(maxR2 / r2); u *= s; v *= s; r2 = maxR2; }
          let p, dp;
          if (chart === 'globe' || asBall(chart)) {
            const z = Math.sqrt(Math.max(isE ? 0 : 1e-6, 1 - r2)), dot = u * du + v * dv;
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
          if (!(rawAng > 0)) return;
          const ang = Math.min(Math.PI, rawAng), scale = ang / rawAng;
          const parts = Math.max(1, Math.ceil(ang / 0.25)), subAng = ang / parts;
          const c = Math.cos(subAng), s = (Math.sin(subAng) / ang) * scale;
          const q = combine3(c, p, s, dp);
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
  /**
   * The picture goes by (dx, dy) px of the screen, at once: as a swipe's step does (the middle of the picture goes as
   * far as the fingers went), without the swipe's filter. Each is a plain slide of the middle along its own line; or, in the
   * deep camera and on Riemann's sphere, of the place (x, y) between the fingers.
   */
  const slideBy = (dx, dy, x = NaN, y = NaN) => {
    if (D.lockY) dy = 0;
    if (!dx && !dy) return;
    if (D.kind === 'B') return;
    if (D.kind === 'S') {
      const sc = spherePx(getSphereGeom());
      onPan([0, 0], [dx / sc, -dy / sc], true);
      return;
    }
    if (D.kind !== 'H') {
      const Ge = bentGeom(), sc = planePx(Ge);
      // (Riemann's sphere goes with the place between the fingers, which away from its middle goes less far for the same turn)
      if (Ge && Ge.chartId === RIEMANN_ID && Number.isFinite(x + y)) { stepAnchoredS2(true, Ge, x, y, dx, dy, 'drag'); return; }
      onPan([0, 0], [dx / sc, -dy / sc], true);
      return;
    }
    const G = geom();
    if (G.deep) { const at = Number.isFinite(x + y); slideDeep(at ? x : G.W / 2, at ? y : G.H / 2, dx, dy, true); return; }
    if (onHalfPlane()) { onPan([0, 1], [dx / G.S, Math.exp(-dy / G.S)], true, true); return; }
    if (onStrip()) { onPan([0, 0], G.upright ? [-dy / G.S, -dx / G.S] : [dx / G.S, -dy / G.S], true, true); return; }
    if (onBand()) { onPan([0, 0], G.upright ? bandStep(-dy / G.S, -dx / G.S) : bandStep(dx / G.S, -dy / G.S), true, true); return; }
    const k = isRadialChart(D.chart) ? 1 / G.originScale : (D.chart === 'klein' ? 1 : 2) / G.Rpx;
    let sx = dx * k, sy = -dy * k;
    const sd = Math.hypot(sx, sy);
    if (sd > 3) { sx *= 3 / sd; sy *= 3 / sd; }
    const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
    for (let i = 0; i < parts; i++) onPan([0, 0], fingerAt([sx / parts, sy / parts]), true, false);
  };

  return {
    onBand, onStrip, onRing, ofTube, ringNow, deepNow, deepPx, radialNow, activeChart, getSphereGeom, getEuclidGeom, bentGeom, ringMid, planePx, spherePx, ownBall, holdAt,
    local, bandAt, coordAt, edgePoint, stepCoord, distCoord, lerpCoord,
    roundBy, ringTangentW, stepAnchoredHyp, stepAnchoredS2, stepAnchoredProj, slideBy,
  };
}
