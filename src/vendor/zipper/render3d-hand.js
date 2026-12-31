// render3d-hand.js — the hand on the 3D pane (render3d.js): a drag turns the view and lets it spin on, two fingers, a wheel
// or a trackpad zoom and roll it, the keys do either and take it home, two taps on one place bring it nearer there (two-taps.js).
// A hand that zooms it holds the place of it that is under the hand (../../figure-hold.js).

import { stampOf } from '../../release.js';
import { createTaps } from '../../two-taps.js';
import { createPair } from '../../figure-hold.js';
import { DEG, ZL_MIN, ZL_MAX, SPIN_TAU } from './render3d-camera.js';

const ARIA_LABEL = 'Fold in 3D. Drag or arrow keys to turn; scroll, pinch, double-tap, + or − to zoom; 0 or Home to reset.';

/** The canvas of one pane (createRenderer's record) made ready for a hand, and listened to. */
export function installHand(pane, { touchCamera, stopMotion, rotateBy, zoomTarget, zoomIs, comeNearer, looksAt, gripAt, gripBetween, hold, resetView, schedule, invalidate }) {
  const { canvas, labelLayer, cam, expo, input } = pane, taps = createTaps();

  function sensitivity() {
    const s = Math.PI / (0.85 * Math.max(1, Math.min(pane.cssW, pane.cssH)));
    return Math.min(0.011, Math.max(0.0045, s));       // radians per css px
  }
  function pushHist(t, rx, ry, rz) {
    const h = input.hist;
    h.push([t, rx, ry, rz]);
    while (h.length > 16 || (h.length > 1 && t - h[0][0] > 110)) h.shift();
  }
  function releaseSpin(t) {
    const h = input.hist;
    if (pane.still || h.length < 2 || t - h[h.length - 1][0] > 70) return;     // reduced motion: the view stops with the hand
    let sx = 0, sy = 0, sz = 0;
    for (let i = 1; i < h.length; i++) { sx += h[i][1]; sy += h[i][2]; sz += h[i][3]; }
    const dt = Math.max(h[h.length - 1][0] - h[0][0], 8) / 1000;
    let ox = sx / dt, oy = sy / dt, oz = sz / dt;
    const sp = Math.hypot(ox, oy, oz);
    if (sp < 0.25) return;
    if (sp > 14) { const k = 14 / sp; ox *= k; oy *= k; oz *= k; }
    cam.omega[0] = ox; cam.omega[1] = oy; cam.omega[2] = oz; cam.spinning = true;
    pane.lastAdvance = performance.now();
    schedule();
  }
  function pinchState() {
    const it = input.pointers.values(), a = it.next().value, b = it.next().value;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), ang: Math.atan2(b.y - a.y, b.x - a.x), t: performance.now(), vel: 0 };
  }
  /** Two fingers zoom the picture: they hold what was between them as they came down, and once they are known to pinch it goes with them. (Two that slide together move nothing)   id: the one that has moved */
  function holdBetween(now, prev, id) {
    const { first } = input;
    if (first.goes) { hold.goes(now.x - prev.x, now.y - prev.y); return; }
    // (before this word of theirs has zoomed it: where the last one left it, both of them have been told of)
    if (first.held !== first.from) { first.held = first.from; gripAt(first.from.x, first.from.y); }
    const { at, from } = first.pinchOf(id, now); first.from = from;
    if (at) { first.goes = true; gripBetween(at, now); }
  }
  function zoomBy(dl, now) {               // add dl to the log zoom target; elastic beyond the limits
    cam.wheelAt = now; cam.glide = null;
    if (pane.still) {                      // reduced motion: the zoom is set at once, and stops at its limits
      cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw + dl)); zoomIs(cam.zlRaw); cam.zlVel = 0;
      expo.cut = true;                     // (a jump: drawn sharp)
      touchCamera(); invalidate();
      return;
    }
    cam.zlRaw = Math.min(ZL_MAX + 0.6, Math.max(ZL_MIN - 0.6, cam.zlRaw + dl));
    if (!pane.lastAdvance || now - pane.lastAdvance > 100) pane.lastAdvance = now;
    invalidate();
  }
  function endPinch(now) {                 // the zoom glides on a little in the direction the fingers were moving
    const p = input.pinch;
    input.pinching = false; input.pinch = null;
    if (!p) return;
    // (none after two that have only slid: a browser tells of one after the other, and that they part between the two and close again was taken for their speed. An even slide made the patch 17 % larger as they lifted, until Thu 31 Dec 2026)
    const v = !pane.still && input.first.goes && now - p.t < 80 ? Math.max(-3, Math.min(3, p.vel)) : 0;
    cam.zlVel = v; cam.zlRaw += 0.05 * v;
    cam.wheelAt = now - 200;               // release the elastic limit at once
    hold.lifts();
  }
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (input.pointers.size >= 2) return;
    // No preventDefault here: the browser's own mousedown default gives the canvas keyboard focus without
    // drawing a focus ring (a scripted focus() would draw one). Scrolling is already off through touch-action.
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    input.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = performance.now();
    if (input.pointers.size === 1) {
      stopMotion();
      input.dragging = true; input.hist.length = 0;
      input.tap = { t: stampOf(e), x: e.clientX, y: e.clientY, moved: false, type: e.pointerType };
      canvas.style.cursor = 'grabbing';
    } else {
      input.tap = null; taps.forget(); input.hist.length = 0;
      input.pinching = true; input.pinch = pinchState(); input.first = { from: input.pinch, held: null, goes: false, pinchOf: createPair(input.pinch) };
      looksAt(input.pinch.x, input.pinch.y);
    }
  }
  function onPointerMove(e) {
    const p = input.pointers.get(e.pointerId);
    if (!p) { hold.points(); return; }
    const now = performance.now();
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (input.pointers.size === 1) {
      const tap = input.tap;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > (tap.type === 'mouse' ? 4 : 10)) tap.moved = true;
      if (dx || dy) {
        const s = sensitivity(), rx = dy * s, ry = dx * s;
        rotateBy(rx, ry, 0);
        pushHist(now, rx, ry, 0);
        invalidate();
      }
    } else if (input.pointers.size === 2 && input.pinch) {
      const prev = input.pinch, cur = pinchState();
      const dl = Math.log(cur.d / prev.d);
      let da = cur.ang - prev.ang;
      if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
      const dt = Math.max(1, cur.t - prev.t) / 1000;
      cur.vel = 0.6 * prev.vel + 0.4 * (dl / dt);
      input.pinch = cur;
      holdBetween(cur, prev, e.pointerId);
      zoomBy(dl, now);
      if (da) { rotateBy(0, 0, -da); pushHist(now, 0, 0, -da); }   // twist turns the picture about the line of sight
      zoomIs(zoomTarget()); cam.zlVel = 0; touchCamera();
    }
    e.preventDefault();
  }
  function onPointerUp(e) {
    if (!input.pointers.has(e.pointerId)) return;
    input.pointers.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const now = performance.now();
    if (input.pointers.size === 1) {            // one finger of a pinch lifted: the other goes on turning
      endPinch(now); input.pairLeft = now;
      input.hist.length = 0;
      pane.lastAdvance = now; schedule();
    } else if (input.pointers.size === 0) {
      endPinch(now);
      const wasDrag = input.dragging;
      input.dragging = false;
      canvas.style.cursor = 'grab';
      const tap = input.tap;
      input.tap = null;
      if (e.type === 'pointerup' && tap && !tap.moved) {
        // (by the events' own times: a page that is busy as a step plays hears of them late)
        const at = stampOf(e);
        if (taps.isSecond({ type: tap.type, x: tap.x, y: tap.y, at, held: at - tap.t })) comeNearer(e.clientX, e.clientY, tap.type !== 'mouse');
      } else { taps.forget(); if (wasDrag && e.type === 'pointerup') releaseSpin(now); }
      pane.lastAdvance = performance.now(); schedule();
    }
  }
  /** A trackpad or a wheel zooms it about its cursor; or about its middle while a finger, or a button, is down and turns it, and where the cursor is beside the picture (isBeside: page-ui-input.js). */
  function handZooms(e) { if (input.pointers.size || e.isBeside) hold.drop(); else gripAt(e.clientX, e.clientY); }
  function onWheel(e) {
    e.preventDefault();
    let d = e.deltaY;
    if (e.deltaMode === 1) d *= 30; else if (e.deltaMode === 2) d *= 300;
    d = Math.max(-240, Math.min(240, d));
    if (d) handZooms(e);
    zoomBy(-d * (e.ctrlKey ? 0.011 : 0.0016), performance.now());   // ctrl+wheel = trackpad pinch in Chrome / Firefox
  }
  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = 9 * DEG;
    let rx = 0, ry = 0;
    if (e.key === 'ArrowLeft') ry = -step; else if (e.key === 'ArrowRight') ry = step;
    else if (e.key === 'ArrowUp') rx = -step; else if (e.key === 'ArrowDown') rx = step;
    else if (/^[-+=_]$/.test(e.key)) { hold.drop(); zoomBy(/[+=]/.test(e.key) ? Math.log(1.2) : -Math.log(1.2), performance.now() - 200); e.preventDefault(); return; }
    else if (e.key === 'Home' || e.key === '0') { resetView(); e.preventDefault(); return; }
    else return;
    e.preventDefault();
    cam.glide = null;
    if (pane.still) { rotateBy(rx, ry, 0); expo.cut = true; invalidate(); return; }     // reduced motion: the whole step at once, drawn sharp
    // an impulse of momentum: the turn glides in and totals `step`
    cam.omega[0] += rx / SPIN_TAU; cam.omega[1] += ry / SPIN_TAU;
    const sp = Math.hypot(cam.omega[0], cam.omega[1], cam.omega[2]);
    if (sp > 9) { const k = 9 / sp; cam.omega[0] *= k; cam.omega[1] *= k; cam.omega[2] *= k; }
    cam.spinning = true;
    if (!pane.rafId) pane.lastAdvance = performance.now();
    schedule();
  }
  // Safari sends trackpad pinch and rotate as gesture events; magnify and rotate may arrive as separate streams,
  // so each has its own accumulator and a field at its neutral value is left alone.
  function onGestureStart(e) { e.preventDefault(); input.gesture = { scale: 1, rot: 0 }; stopMotion(); }
  function onGestureChange(e) {
    e.preventDefault();
    if (input.pointers.size >= 2) return;        // touch pinch is already handled through pointer events
    const g = input.gesture || (input.gesture = { scale: 1, rot: 0 });
    const now = performance.now();
    if (e.scale > 0 && e.scale !== 1) { handZooms(e); zoomBy(Math.log(e.scale / g.scale), now); g.scale = e.scale; }
    if (Number.isFinite(e.rotation) && e.rotation !== 0) { rotateBy(0, 0, -(e.rotation - g.rot) * DEG); g.rot = e.rotation; invalidate(); }
  }
  function onGestureEnd(e) { e.preventDefault(); input.gesture = null; cam.wheelAt = performance.now() - 200; schedule(); }
  function onTouchMove(e) { if (e.cancelable) e.preventDefault(); }      // belt and braces: a drag never scrolls the page

  canvas.style.touchAction = 'none';
  canvas.style.userSelect = 'none';
  canvas.style.webkitUserSelect = 'none';
  canvas.style.webkitTouchCallout = 'none';
  canvas.style.webkitTapHighlightColor = 'transparent';
  canvas.style.cursor = 'grab';
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
  // role application: a screen reader hands the arrow keys to the canvas (as for the plane view)
  if (!canvas.hasAttribute('role')) canvas.setAttribute('role', 'application');
  if (!canvas.hasAttribute('aria-roledescription')) canvas.setAttribute('aria-roledescription', '3D view');
  if (!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label', ARIA_LABEL);
  if (labelLayer) labelLayer.style.pointerEvents = 'none';     // (the labels lie over the canvas: the hand goes through them)
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('lostpointercapture', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('gesturestart', onGestureStart, { passive: false });
  canvas.addEventListener('gesturechange', onGestureChange, { passive: false });
  canvas.addEventListener('gestureend', onGestureEnd, { passive: false });
}
