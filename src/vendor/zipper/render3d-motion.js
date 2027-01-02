// render3d-motion.js — the camera of the 3D pane (render3d.js) as it moves: turned, zoomed, set to a view or a frame, and
// what it does of itself after a hand: the spin that runs out, the zoom on its spring, the glide home, the frame that eases.

import { openCanvasBounds } from '../../open-space.js';
import { placePx, placeUnit } from '../../place-hand.js';
import { createApproach, GIVES } from '../../two-taps.js';
import { NOT_ASIDE, asZoomed, asideAt, createFigureHold, offMiddle } from '../../figure-hold.js';
import { TWIN_LIFT } from '../../release.js';
import { meetsFirst } from '../../gl3-pick.js';
import { smooth } from './geo/vec.js';
import {
  DEFAULT_AZ, DEFAULT_EL, FOV_Y, ZL_MIN, ZL_MAX, SPIN_TAU, qMul, qAngle, qAxisAngle, qNormalize, qSlerp, viewFromAzEl, cameraMatrices, makeCamera, softLimit,
} from './render3d-camera.js';

const ZOOM_OVER = Math.log(1.05);  // how far past a zoom limit the picture can be pushed before it springs back
const ZOOM_W0 = 24, ZOOM_ZETA = 0.75;   // zoom spring: natural frequency (rad/s), damping ratio (slight overshoot)
const FRAME_TAU = 0.16;            // s; easing of setFrame
const RESET_DUR = 0.35;            // s; resetView glide
const COMES_TAU = 0.05;            // s; what two fingers hold comes between them, where their middle had slipped before they were taken to pinch

/** The camera at the default view, before a frame is set. */
export const restingCamera = () => ({
  q: viewFromAzEl().q,
  zl: 0, zlVel: 0, zlRaw: 0,             // log zoom: shown, its velocity, the (unclamped) target
  wheelAt: -1e9,                         // time of the last wheel / gesture input (the elastic limit releases after it)
  omega: [0, 0, 0], spinning: false,     // rotation momentum (rad/s, camera space)
  center: [0, 0, 0], radius: 1, tCenter: [0, 0, 0], tRadius: 1, framed: false, easing: false,
  put: [0, 0],                           // where a hand has put the picture in its pane: right and down, in place-hand.js's placeUnit
  lean: [0, 0],                          // how much farther it stands aside for a place of it that a hand holds, as it comes nearer (figure-hold.js; gl3.js has the same of the Surface's figure)
  glide: null,                           // resetView animation {q0, q1, z0, z1, p0, l0, t}
});

/** The camera of one pane (createRenderer's record) as it moves. */
export function createCameraMotion(pane, { schedule, invalidate, settleLabels }) {
  const { canvas, surf, cam, M, expo, input } = pane;
  const def = viewFromAzEl();
  // (two taps: the way nearer, and the zoom it set out from.  aside: how far a hand that holds a place of it has taken it aside, as figure-hold.js tells it; heldBy: how it was turned as that took hold;  comes: how far the place has still to come after
  //  the hand, css px)
  let near = createApproach(), nearFrom = 0, aside = NOT_ASIDE, heldBy = null, comes = [0, 0];
  const leansBy = (now) => { aside = now; cam.lean = asideAt(aside, Math.exp(cam.zl)); };
  let matVersion = 0;                      // the camera's version that M is of
  const eyeNow = makeCamera();             // the camera as it stands, for a hand that holds a place: between two pictures it may be ahead of M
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
  const isZooming = () => near.isOn() || Math.abs(cam.zl - zoomTarget()) > 1e-5 || Math.abs(cam.zlVel) > 1e-4 || cam.zlRaw > ZL_MAX || cam.zlRaw < ZL_MIN;
  const isComing = () => hold.isOn() && !!(comes[0] || comes[1]);
  function isAnimating() { return !!cam.glide || cam.spinning || cam.easing || isZooming() || isComing(); }
  /** Reduced motion: whatever is moving by itself (reset glide, momentum, zoom spring, eased frame, a gliding label) is put at its end. */
  function settleMotion() {
    const g = cam.glide;
    if (g) { cam.q = g.q1.slice(); cam.zlRaw = g.z1; cam.glide = null; leansBy(NOT_ASIDE); }
    if (near.isOn()) { cam.zlRaw = cam.zl + near.left(); near.clear(); }
    cam.spinning = false; cam.omega[0] = cam.omega[1] = cam.omega[2] = 0;
    cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw)); zoomIs(cam.zlRaw); cam.zlVel = 0;
    if (cam.easing) { cam.center = cam.tCenter.slice(); cam.radius = cam.tRadius; cam.easing = false; }
    if (hold.isOn()) { hold.goes(...comes); comes = [0, 0]; touchCamera(); keepHold(); }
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
    cam.put = g.p0.map((v) => v * (1 - u)); leansBy({ ...NOT_ASIDE, lean: g.l0.map((v) => v * (1 - u)) });
    if (g.t >= 1) cam.glide = null;
  }
  function spinOn(dt) {
    const o = cam.omega, k = Math.exp(-dt / SPIN_TAU);
    let step = SPIN_TAU * (1 - k);              // exact integral of the decaying spin: the same glide at any frame rate
    if (Math.hypot(o[0], o[1], o[2]) * k < 0.02) { step = SPIN_TAU; cam.spinning = false; }   // the (invisible) rest at once
    rotateBy(o[0] * step, o[1] * step, o[2] * step);
    o[0] *= k; o[1] *= k; o[2] *= k;
  }
  /** It is so near now, in logarithm: by a key, or by a hand, and where that holds a place it has the last word, as the next picture comes (keepHold). */
  function zoomIs(zl) {
    const was = Math.exp(cam.zl), now = Math.exp(zl);
    cam.zl = zl;
    if (now !== was) leansBy(asZoomed(aside, was, now));
  }
  /** Two taps on the place (x, y) of the window: nearer, and that place of the picture stays there. tapped: a finger's, or a pencil's */
  function comeNearer(x, y, tapped) {
    if (!near.isOn()) near = createApproach(pane.still);
    nearFrom = cam.zl;
    holds((...at) => hold.take(...at, { always: true, tapped }), x, y);
    cam.glide = null; cam.zlRaw = cam.zl; cam.zlVel = 0;
    near.add();
    pane.lastAdvance = performance.now();
    invalidate();
  }
  // ---- a hand holds the place of the picture that is under it (figure-hold.js)
  const hold = createFigureHold({
    placeOn, off: offOf, pane: () => [pane.cssW, pane.cssH, placeUnit(...clear())],
    stands: () => ({ zoom: Math.exp(cam.zl), aside, kind: '', frame: frameNow(), by: [...cam.q, ...cam.put, ...cam.center, cam.radius, pane.cssW, pane.cssH, pane.openW, pane.content] }),
    isAtWork: () => input.pinching || isZooming() || isComing(),
  });
  /** The place (x, y) of the window, in the pane. */
  const inPane = (x, y) => { const { left, top } = canvas.getBoundingClientRect(); return [x - left, y - top]; };
  /** A hand at the place (x, y) of the window takes hold of it (`take`: hold.take, hold.grip). */
  function holds(take, x, y) { heldBy = cam.q.slice(); comes = [0, 0]; take(...inPane(x, y)); }
  const gripAt = (x, y) => holds(hold.grip, x, y), looksAt = (x, y) => hold.looks(...inPane(x, y));
  /** What two fingers have hold of is to come so far, css px, between them. */
  function comesBy(x, y) { comes = [x, y]; }
  /** The frame that the picture is seen in: its middle, how far the eye is from that at a zoom of 1, and how large a length of 1 is seen from 1 away. */
  function frameNow() {
    matricesOf(cam, eyeNow);
    const high = pane.cssH / (2 * Math.tan(FOV_Y / 2) * placeUnit(...clear()));
    return { middle: cam.center.slice(), far: eyeNow.dist * Math.exp(cam.zl), wide: high, high };
  }
  /** How far from the picture's middle a place of it is seen at any zoom, as it is turned now, in the measure of its own place. */
  function offOf(p, { middle, ...eye } = frameNow()) {
    matricesOf(cam, eyeNow);
    const { rot } = eyeNow, along = (row) => p.reduce((sum, x, i) => sum + (x - middle[i]) * rot[3 * row + i], 0);
    return offMiddle({ right: along(0), up: along(1), near: along(2), ...eye });
  }
  /** The picture's middle goes aside by as much as keeps the place where the hand has it. */
  function keepHold() {
    // (turned by a hand it holds no other place, but for what turns it about the one that it holds: rollBy. And of two fingers that let go in a flick the last goes on for a moment, and turns it by that: what they had is held through the run)
    if (qAngle(cam.q, heldBy) > 1e-6) { if (performance.now() - (input.pairLeft ?? -Infinity) < TWIN_LIFT) heldBy = cam.q.slice(); else hold.drop(); }
    if (!(placeUnit(...clear()) > 0)) hold.drop();
    if (!hold.isOn()) return;
    hold.keep(leansBy); touchCamera();
  }
  /** What stands at (x, y) of the pane: of the surface, and where there is none, between its pieces, the place in the plane of the middle. null: neither, and it comes nearer about its middle. */
  function placeOn(x, y) {
    matricesOf(cam, eyeNow);
    const { rot, proj, dist } = eyeNow, a = ((2 * x) / Math.max(1, pane.cssW) - 1 + proj[8]) / proj[0], b = (1 - (2 * y) / Math.max(1, pane.cssH) + proj[9]) / proj[5];
    const eye = [0, 1, 2].map((i) => cam.center[i] + dist * rot[6 + i]), way = [0, 1, 2].map((i) => a * rot[i] + b * rot[3 + i] - rot[6 + i]);
    const seen = meetsFirst(eye, way, { at: surf.pos, stride: 3, corners: surf.tri, n: 3 * surf.m }), far = seen < Infinity ? seen : Math.hypot(a, b) * dist < cam.radius ? dist : Infinity;
    return far < Infinity ? way.map((v, i) => eye[i] + far * v) : null;
  }
  /** The way nearer, by dt seconds. At its end the picture gives way a little and comes back, for no tap is dead. */
  function nearOn(dt) {
    const by = near.step(1000 * dt), was = cam.zl;
    cam.zl = Math.max(ZL_MIN, Math.min(Math.max(ZL_MAX, was), was + by));
    if (by > 0 && was >= ZL_MAX) { if (was < nearFrom + GIVES) { nearFrom = -Infinity; near.give(); } else near.clear(); }
    cam.zlRaw += cam.zl - was;             // (what a wheel or two fingers ask for meanwhile is theirs, and goes on)
    leansBy(aside);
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
    const dt = Math.min(0.05, (now - pane.lastAdvance) / 1000);
    pane.lastAdvance = now;
    let moved = false;
    if (dt > 0) {
      if (near.isOn()) { nearOn(dt); moved = true; }
      if (cam.glide) { glideOn(dt); moved = true; } else {
        if (cam.spinning && !input.dragging) { spinOn(dt); moved = true; }
        if (zoomOn(dt, now)) moved = true;
      }
      if (cam.easing) { easeOn(dt); moved = true; }
      if (isComing()) { const k = 1 - Math.exp(-dt / COMES_TAU), go = Math.hypot(...comes) < 0.05 ? comes : comes.map((v) => v * k); hold.goes(...go); comes = comes.map((v, i) => v - go[i]); moved = true; }
    }
    if (hold.isOn()) keepHold();           // (also where no time has gone by: a pinch has the zoom at once)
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
    return placePx([c.put[0] + x, c.put[1] + y], 1, [wide / 2, high / 2], [wide, high], [pane.cssW, pane.cssH], Math.hypot(x, y) * placeUnit(wide, high));
  }
  /** Where the picture's middle stands in the pane, css px. */
  const middle = () => { const at = putPx(cam); return clear().map((v, i) => v / 2 + at[i]); };
  /** A hand turns the picture by g about the line of sight, radians anticlockwise: about the place that it holds, or, where it holds none, about the picture's middle. at: where that is that holds one, [x, y] of the window, and has not been told of yet (a wheel's cursor) */
  function rollBy(g, at = null) {
    if (!g) return;
    if (at) gripAt(...at);
    stopMotion();
    rotateBy(0, 0, g);
    if (hold.isOn()) heldBy = cam.q.slice();
    expo.move = true;
    invalidate();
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
  /** The view that the picture is in, or is on its way to: q, how near, where a hand has put it, and lean, how much farther aside it stands for a place that a hand has held, and the zoom at which nothing of that is left. */
  function getView() {
    const zoom = Math.exp(Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw))), then = hold.isOn() ? hold.asideFor(zoom) : asZoomed(aside, Math.exp(cam.zl), zoom), [x, y] = asideAt(then, zoom);
    // (what two fingers have carried it along by is gone where it is half as large: figure-hold.js)
    return { q: cam.q.slice(), zoom, put: cam.put.slice(), ...(x || y ? { lean: [x, y, then.lean[0] || then.lean[1] ? then.stood : zoom / 2] } : null) };
  }
  function setView(v, how) {
    if (!v) return;
    if (how === 'cut') expo.cut = true; else if (how === 'move') expo.move = true;
    stopMotion();
    let q = null;
    if (v.q && v.q.length === 4 && Number.isFinite(v.q[0] + v.q[1] + v.q[2] + v.q[3])) q = [+v.q[0], +v.q[1], +v.q[2], +v.q[3]];
    else if (Number.isFinite(v.az) || Number.isFinite(v.el)) q = viewFromAzEl(Number.isFinite(v.az) ? v.az : DEFAULT_AZ, Number.isFinite(v.el) ? v.el : DEFAULT_EL).q;
    if (q) cam.q = qNormalize(q);
    if (v.put && Number.isFinite(v.put[0] + v.put[1])) cam.put = [v.put[0], v.put[1]];
    if (v.zoom > 0 && Number.isFinite(+v.zoom)) { near.clear(); if (v.at) gripAt(...v.at); else hold.drop(); cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, Math.log(+v.zoom))); zoomIs(cam.zlRaw); cam.zlVel = 0; }
    // (as it was first)
    if (+v.zoom === 1 && !v.at) leansBy(NOT_ASIDE);
    if (v.lean?.length === 3 && v.lean.every(Number.isFinite) && v.lean[2] < Math.exp(cam.zl)) leansBy({ ...NOT_ASIDE, lean: v.lean.slice(0, 2), stood: v.lean[2] });
    touchCamera(); invalidate();
  }
  function resetView() {
    stopMotion(); near.clear(); hold.drop();
    if (pane.still) { cam.q = def.q.slice(); cam.zl = cam.zlRaw = 0; cam.zlVel = 0; cam.put = [0, 0]; leansBy(NOT_ASIDE); expo.cut = true; touchCamera(); invalidate(); return; }
    cam.glide = { q0: cam.q.slice(), q1: def.q.slice(), z0: cam.zl, z1: 0, p0: cam.put.slice(), l0: cam.lean.slice(), t: 0 };
    pane.lastAdvance = performance.now();
    invalidate();
  }

  return {
    touchCamera, matricesOf, updateMatrices, frameMatrices, rotateBy, zoomTarget, isAnimating, followMotionPreference, advance,
    setFrame, stopMotion, getView, setView, putBy, rollBy, middle, resetView, zoomIs, comeNearer, looksAt, gripAt, comesBy, hold, clear,
  };
}
