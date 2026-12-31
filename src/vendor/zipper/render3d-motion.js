// render3d-motion.js — the camera of the 3D pane (render3d.js) as it moves: turned, zoomed, set to a view or a frame, and
// what it does of itself after a hand: the spin that runs out, the zoom on its spring, the glide home, the frame that eases.

import { openCanvasBounds } from '../../open-space.js';
import { placePx, placeUnit } from '../../place-hand.js';
import { createApproach, GIVES } from '../../two-taps.js';
import { meetsFirst } from '../../gl3-pick.js';
import { smooth } from './geo/vec.js';
import {
  DEFAULT_AZ, DEFAULT_EL, ZL_MIN, ZL_MAX, SPIN_TAU, qMul, qAngle, qAxisAngle, qNormalize, qSlerp, viewFromAzEl, cameraMatrices, softLimit,
} from './render3d-camera.js';

const ZOOM_OVER = Math.log(1.05);  // how far past a zoom limit the picture can be pushed before it springs back
const ZOOM_W0 = 24, ZOOM_ZETA = 0.75;   // zoom spring: natural frequency (rad/s), damping ratio (slight overshoot)
const FRAME_TAU = 0.16;            // s; easing of setFrame
const RESET_DUR = 0.35;            // s; resetView glide

/** The camera at the default view, before a frame is set. */
export const restingCamera = () => ({
  q: viewFromAzEl().q,
  zl: 0, zlVel: 0, zlRaw: 0,             // log zoom: shown, its velocity, the (unclamped) target
  wheelAt: -1e9,                         // time of the last wheel / gesture input (the elastic limit releases after it)
  omega: [0, 0, 0], spinning: false,     // rotation momentum (rad/s, camera space)
  center: [0, 0, 0], radius: 1, tCenter: [0, 0, 0], tRadius: 1, framed: false, easing: false,
  put: [0, 0],                           // where a hand has put the picture in its pane: right and down, in place-hand.js's placeUnit
  lean: [0, 0], stood: 1,              // how much farther two taps have taken it, about the place that was tapped, and the zoom at which nothing of that is left (gl3.js has the same of the Surface's figure)
  glide: null,                           // resetView animation {q0, q1, z0, z1, p0, l0, t}
});

/** The camera of one pane (createRenderer's record) as it moves. */
export function createCameraMotion(pane, { schedule, invalidate, settleLabels }) {
  const { canvas, surf, cam, M, expo, input } = pane;
  const def = viewFromAzEl();
  // (two taps: the way nearer, the zoom it set out from, and what of the picture is held where the finger was, { p, x, y })
  let near = createApproach(), nearFrom = 0, spot = null;
  let matVersion = 0;                      // the camera's version that M is of
  // reduced motion: `still` while it applies (see the top of render3d.js)
  let motionQuery = null;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try { motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch { motionQuery = null; }
  }
  pane.still = !!(motionQuery && motionQuery.matches);
  function touchCamera() { pane.camVersion++; surf.sortDirty = true; }
  function syncOpenBounds() {
    const b = openCanvasBounds(canvas, pane.cssW, pane.cssH);
    if (Math.abs(b.openW - pane.openW) > 0.25 || Math.abs(b.shiftX - pane.shiftX) > 1e-6) {
      pane.openW = b.openW;
      pane.shiftX = b.shiftX;
      touchCamera();
      pane.roomChanged();
    }
  }
  /** The matrices of the camera c (cam, or a moment between two of its views) for the canvas as it is, into out. */
  function matricesOf(c, out) {
    const aspect = pane.cssW > 0 && pane.cssH > 0 ? pane.cssW / pane.cssH : 1, openAspect = pane.cssH > 0 ? (pane.openW > 0 ? pane.openW : pane.cssW) / pane.cssH : 1;
    const [x, y] = c.put ? putPx(c) : [0, 0];
    cameraMatrices(c.q, Math.exp(c.zl), c.center, Math.max(c.radius, 1e-9), aspect, out, openAspect, pane.shiftX + (2 * x) / Math.max(1, pane.cssW), (-2 * y) / Math.max(1, pane.cssH));
  }
  function updateMatrices() {
    if (matVersion === pane.camVersion) return;
    matVersion = pane.camVersion;
    matricesOf(cam, M);
  }
  /** The matrices for the frame about to be drawn, the part of the canvas that the page leaves open measured again. */
  function frameMatrices() { updateMatrices(); syncOpenBounds(); updateMatrices(); }
  function rotateBy(rx, ry, rz) {            // rotation vector (axis * angle) in camera space
    const ang = Math.hypot(rx, ry, rz);
    if (!(ang > 0)) return;
    qNormalize(qMul(qAxisAngle(rx, ry, rz, ang), cam.q, cam.q));
    touchCamera();
  }
  function zoomTarget() { return softLimit(cam.zlRaw, ZL_MIN, ZL_MAX, ZOOM_OVER); }
  function isAnimating() {
    return !!cam.glide || cam.spinning || cam.easing || near.isOn() || Math.abs(cam.zl - zoomTarget()) > 1e-5 || Math.abs(cam.zlVel) > 1e-4 ||
      cam.zlRaw > ZL_MAX || cam.zlRaw < ZL_MIN;
  }
  /** Reduced motion: whatever is moving by itself (reset glide, momentum, zoom spring, eased frame, a gliding label) is put at its end. */
  function settleMotion() {
    const g = cam.glide;
    if (g) { cam.q = g.q1.slice(); cam.zlRaw = g.z1; cam.glide = null; cam.lean = [0, 0]; }
    if (near.isOn()) { cam.zlRaw = cam.zl + near.left(); near.clear(); }
    cam.spinning = false; cam.omega[0] = cam.omega[1] = cam.omega[2] = 0;
    cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw)); zoomIs(cam.zlRaw); if (spot) holdSpot(); spot = null; cam.zlVel = 0;
    if (cam.easing) { cam.center = cam.tCenter.slice(); cam.radius = cam.tRadius; cam.easing = false; }
    settleLabels();
    expo.cut = true;                       // (a jump to the end of what was moving: drawn sharp)
    touchCamera(); invalidate();
  }
  function onMotionPreference() {
    const s = !!(motionQuery && motionQuery.matches);
    if (s === pane.still) return;
    pane.still = s;
    if (pane.still) settleMotion();
  }
  function followMotionPreference() {
    if (!motionQuery) return;
    if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', onMotionPreference);
    else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(onMotionPreference);   // Safari < 14
  }
  // The camera's animations, each by dt seconds: the glide back to the default view, the spin a hand let go of, the
  // zoom on its spring (did it move?), the frame easing to what must stay in view.
  function glideOn(dt) {
    const g = cam.glide;
    g.t = Math.min(1, g.t + dt / RESET_DUR);
    const u = smooth(g.t);
    qSlerp(g.q0, g.q1, u, cam.q);
    cam.zl = cam.zlRaw = g.z0 + (g.z1 - g.z0) * u; cam.zlVel = 0;
    cam.put = g.p0.map((v) => v * (1 - u)); cam.lean = g.l0.map((v) => v * (1 - u));
    if (g.t >= 1) cam.glide = null;
  }
  function spinOn(dt) {
    const o = cam.omega, k = Math.exp(-dt / SPIN_TAU);
    let step = SPIN_TAU * (1 - k);              // exact integral of the decaying spin: the same glide at any frame rate
    if (Math.hypot(o[0], o[1], o[2]) * k < 0.02) { step = SPIN_TAU; cam.spinning = false; }   // the (invisible) rest at once
    rotateBy(o[0] * step, o[1] * step, o[2] * step);
    o[0] *= k; o[1] *= k; o[2] *= k;
  }
  /** It is so near now, in logarithm. What two taps have shifted goes along in proportion: the zoom is about that place as well, in and out. */
  function zoomIs(zl) {
    const was = Math.exp(cam.zl), now = Math.exp(zl);
    if (now !== was && (cam.lean[0] || cam.lean[1])) { const k = Math.max(0, now - cam.stood) / Math.max(1e-9, was - cam.stood); cam.lean = cam.lean.map((v) => v * k); }
    cam.zl = zl;
  }
  /** Two taps on the place (x, y) of the window: nearer, and that place of the picture stays there. Out of the round frame that it is fitted into it comes nearer about its middle. */
  function comeNearer(x, y) {
    const { left, top } = canvas.getBoundingClientRect();
    if (!near.isOn()) near = createApproach(pane.still);
    if (!cam.lean[0] && !cam.lean[1]) cam.stood = Math.exp(cam.zl);
    nearFrom = cam.zl;
    spot = placeOn(x - left, y - top);
    cam.glide = null; cam.zlRaw = cam.zl; cam.zlVel = 0;
    near.add();
    pane.lastAdvance = performance.now();
    invalidate();
  }
  /** What stands at (x, y) of the pane: of the surface, and where there is none, between its pieces, the place in the plane of the middle. null: neither. */
  function placeOn(x, y) {
    updateMatrices();
    const { rot, proj, dist } = M, a = ((2 * x) / Math.max(1, pane.cssW) - 1 + proj[8]) / proj[0], b = (1 - (2 * y) / Math.max(1, pane.cssH) + proj[9]) / proj[5];
    const eye = [0, 1, 2].map((i) => cam.center[i] + dist * rot[6 + i]), way = [0, 1, 2].map((i) => a * rot[i] + b * rot[3 + i] - rot[6 + i]);
    const seen = meetsFirst(eye, way, { at: surf.pos, stride: 3, corners: surf.tri, n: 3 * surf.m }), far = seen < Infinity ? seen : Math.hypot(a, b) * dist < cam.radius ? dist : Infinity;
    return far < Infinity ? { p: way.map((v, i) => eye[i] + far * v), x, y } : null;
  }
  function holdSpot() {
    touchCamera(); updateMatrices();
    const { pv } = M, [px, py, pz] = spot.p, w = pv[3] * px + pv[7] * py + pv[11] * pz + pv[15], unit = placeUnit(...clear());
    if (!(w > 0) || !(unit > 0)) return;
    const x = (0.5 + (0.5 * (pv[0] * px + pv[4] * py + pv[8] * pz + pv[12])) / w) * pane.cssW, y = (0.5 - (0.5 * (pv[1] * px + pv[5] * py + pv[9] * pz + pv[13])) / w) * pane.cssH;
    cam.lean = [cam.lean[0] + (spot.x - x) / unit, cam.lean[1] + (spot.y - y) / unit];
  }
  /** The way nearer, by dt seconds. At its end the picture gives way a little and comes back, for no tap is dead. */
  function nearOn(dt) {
    const by = near.step(1000 * dt), was = cam.zl;
    cam.zl = Math.max(ZL_MIN, Math.min(Math.max(ZL_MAX, was), was + by));
    if (by > 0 && was >= ZL_MAX) { if (was < nearFrom + GIVES) { nearFrom = -Infinity; near.give(); } else near.clear(); }
    cam.zlRaw += cam.zl - was;             // (what a wheel or two fingers ask for meanwhile is theirs, and goes on)
    if (spot) holdSpot();
    if (!near.isOn()) spot = null;
  }
  function zoomOn(dt, now) {
    // the elastic zoom limit lets go once the wheel / pinch has stopped
    if ((cam.zlRaw > ZL_MAX || cam.zlRaw < ZL_MIN) && !input.pinching && now - cam.wheelAt > 140) cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw));
    const target = zoomTarget();
    if (input.pinching) { zoomIs(target); return false; }      // fingers hold the zoom directly
    if (pane.still) {                                          // no spring: a jump, drawn sharp
      if (cam.zl === target && !cam.zlVel) return false;
      zoomIs(target); cam.zlVel = 0; expo.cut = true;
      return true;
    }
    if (!(Math.abs(cam.zl - target) > 1e-5 || Math.abs(cam.zlVel) > 1e-4)) return false;
    const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
    let { zl } = cam;
    for (let i = 0; i < steps; i++) {
      cam.zlVel += (-ZOOM_W0 * ZOOM_W0 * (zl - target) - 2 * ZOOM_ZETA * ZOOM_W0 * cam.zlVel) * h;
      zl += cam.zlVel * h;
    }
    if (Math.abs(zl - target) <= 1e-5 && Math.abs(cam.zlVel) <= 1e-4) { zl = target; cam.zlVel = 0; }
    zoomIs(zl);
    return true;
  }
  function easeOn(dt) {
    const k = 1 - Math.exp(-dt / FRAME_TAU);
    let err = 0;
    for (let i = 0; i < 3; i++) { cam.center[i] += (cam.tCenter[i] - cam.center[i]) * k; err = Math.max(err, Math.abs(cam.tCenter[i] - cam.center[i])); }
    cam.radius += (cam.tRadius - cam.radius) * k;
    err = Math.max(err, Math.abs(cam.tRadius - cam.radius));
    if (err < 2e-4 * cam.tRadius) { cam.center = cam.tCenter.slice(); cam.radius = cam.tRadius; cam.easing = false; }
  }
  /** Advance every camera animation to time `now` (ms). */
  function advance(now) {
    let dt = (now - pane.lastAdvance) / 1000;
    pane.lastAdvance = now;
    if (!(dt > 0)) return;
    if (dt > 0.05) dt = 0.05;
    let moved = false;
    if (near.isOn()) { nearOn(dt); moved = true; }
    if (cam.glide) { glideOn(dt); moved = true; } else {
      if (cam.spinning && !input.dragging) { spinOn(dt); moved = true; }
      if (zoomOn(dt, now)) moved = true;
    }
    if (cam.easing) { easeOn(dt); moved = true; }
    if (moved) { touchCamera(); pane.needsDraw = true; expo.own = true; }   // (the renderer's own motion: a step to expose)
  }

  function setFrame(f, immediate = false) {
    if (!f || !f.center || !(f.radius > 0) || !Number.isFinite(f.center[0] + f.center[1] + f.center[2] + f.radius)) return;
    const c = [+f.center[0], +f.center[1], +f.center[2]], r = +f.radius;
    const same = cam.framed && Math.abs(r - cam.tRadius) < 1e-9 * r && Math.hypot(c[0] - cam.tCenter[0], c[1] - cam.tCenter[1], c[2] - cam.tCenter[2]) < 1e-9 * r;
    cam.tCenter = c; cam.tRadius = r;
    if (immediate || !cam.framed) {
      cam.center = c.slice(); cam.radius = r; cam.easing = false; cam.framed = true;
      pane.dashUnit = r;
      touchCamera(); invalidate();
    } else if (pane.still) {               // reduced motion: the frame is taken at once (the dashes keep their length)
      if (!same || cam.easing) { cam.center = c.slice(); cam.radius = r; cam.easing = false; expo.cut = true; touchCamera(); invalidate(); }
    } else if (!same || cam.easing) {
      cam.easing = true;
      if (!pane.lastAdvance || performance.now() - pane.lastAdvance > 100) pane.lastAdvance = performance.now();
      schedule();
    }
  }

  function stopMotion() { cam.glide = null; cam.spinning = false; cam.omega[0] = cam.omega[1] = cam.omega[2] = 0; }
  // ---- where a hand has put the picture in its pane (place-hand.js)
  /** What of the canvas the page leaves clear, css px: [wide, high]. */
  const clear = () => [pane.openW > 0 ? pane.openW : pane.cssW, pane.cssH];
  /** The camera's place in css px: as much of it as leaves the picture's middle in the pane. */
  function putPx(c) {
    const [wide, high] = clear(), [x, y] = c.lean ?? [0, 0];
    return placePx([c.put[0] + x, c.put[1] + y], 1, [wide / 2, high / 2], [wide, high], [pane.cssW, pane.cssH], x || y ? (Math.exp(c.zl) - (c.stood ?? 1)) * placeUnit(wide, high) : 0);
  }
  /** The picture goes (dx, dy) css px along with a hand. -> how far it went */
  function putBy(dx, dy) {
    const was = putPx(cam), unit = placeUnit(...clear());
    if (!(unit > 0)) return [0, 0];
    cam.put = [(was[0] + dx) / unit - cam.lean[0], (was[1] + dy) / unit - cam.lean[1]];
    const now = putPx(cam);
    cam.put = now.map((v, i) => v / unit - cam.lean[i]);
    expo.move = true;
    touchCamera(); invalidate();
    return [now[0] - was[0], now[1] - was[1]];
  }
  function getView() { return { q: cam.q.slice(), zoom: Math.exp(Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw))), put: cam.put.slice(), ...(cam.lean[0] || cam.lean[1] ? { lean: [...cam.lean, cam.stood] } : null) }; }
  function setView(v, how) {
    if (!v) return;
    if (how === 'cut') expo.cut = true; else if (how === 'move') expo.move = true;
    stopMotion();
    let q = null;
    if (v.q && v.q.length === 4 && Number.isFinite(v.q[0] + v.q[1] + v.q[2] + v.q[3])) q = [+v.q[0], +v.q[1], +v.q[2], +v.q[3]];
    else if (Number.isFinite(v.az) || Number.isFinite(v.el)) q = viewFromAzEl(Number.isFinite(v.az) ? v.az : DEFAULT_AZ, Number.isFinite(v.el) ? v.el : DEFAULT_EL).q;
    // (turned by a hand it holds no other place)
    if (q && spot && qAngle(qNormalize(q), cam.q) > 1e-6) spot = null;
    if (q) cam.q = qNormalize(q);
    if (v.put && Number.isFinite(v.put[0] + v.put[1])) cam.put = [v.put[0], v.put[1]];
    if (v.zoom > 0 && Number.isFinite(+v.zoom)) { near.clear(); spot = null; cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, Math.log(+v.zoom))); zoomIs(cam.zlRaw); cam.zlVel = 0; }
    // (as it was first)
    if (+v.zoom === 1) cam.lean = [0, 0];
    if (v.lean?.length === 3 && v.lean.every(Number.isFinite) && v.lean[2] < Math.exp(cam.zl)) { cam.lean = v.lean.slice(0, 2); cam.stood = v.lean[2]; }
    touchCamera(); invalidate();
  }
  function resetView() {
    stopMotion(); near.clear(); spot = null;
    if (pane.still) { cam.q = def.q.slice(); cam.zl = cam.zlRaw = 0; cam.zlVel = 0; cam.put = [0, 0]; cam.lean = [0, 0]; expo.cut = true; touchCamera(); invalidate(); return; }
    cam.glide = { q0: cam.q.slice(), q1: def.q.slice(), z0: cam.zl, z1: 0, p0: cam.put.slice(), l0: cam.lean.slice(), t: 0 };
    pane.lastAdvance = performance.now();
    invalidate();
  }

  return {
    touchCamera, matricesOf, updateMatrices, frameMatrices, rotateBy, zoomTarget, isAnimating, followMotionPreference, advance,
    setFrame, stopMotion, getView, setView, putBy, resetView, zoomIs, comeNearer, clear,
  };
}
