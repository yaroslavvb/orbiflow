// zipview-hand.js — the hand on the patch of Zip it up (zipview.js): a drag turns it and lets it spin on, two fingers on a
// trackpad or a wheel turn it too, and zoom it with Option, Command or Z; and the frames that such a hand draws, told to the page.

import { requestFrame, requestBeat, cancelFrame, framesAhead } from './ahead.js';
import { loop, pictureDue } from './loop.js';
import { createTurner, createSpinStepper, flingVelocity, SPIN_TAU, SPIN_TURN, SPIN_CATCH, qmul, qunit } from './turn.js';
import { stampOf, trimTrail, TWIN_LIFT } from './release.js';
import { wheelUnit } from './wheel-kind.js';
import { watchModifiers, wheelIsPinch, wheelModHeld } from './wheel-route.js';
import { asksForPlace, createPlaceHand } from './place-hand.js';
import { DEFAULT_AZ, DEFAULT_EL } from './vendor/zipper/render3d-camera.js';

/**
 *   stageNow()   the stage (vendor/zipper/stage.js), null before it is made;   isOpen(), isBusy(): is the view up, does a step play
 *   figurePlace  where the Surface's figure stands in its pane, that a hand has put it: the patch stands there too. { now() -> [x, y], put([x, y]) }
 *   onFrame(t), onStill(t), onIdle()   what the page asks to be told of the frames (or null): one that a hand drew, one with
 *                nothing to draw, and that no more will come
 *   onTurn()     a hand has turned the patch or brought it nearer, or the turn that it gave it goes on: the address says how it stands
 */
export function createPatchHand(els, { stageNow, isOpen, isBusy, figurePlace = { now: () => [0, 0], put: () => {} } }, { onFrame, onStill, onIdle, onTurn = () => {} }) {
  // Shared drift-free quaternion trackball & damped flick-spin inertia (uniform with release.js: RUN_TAU = 500 ms).
  const turner = createTurner();
  const spin = createSpinStepper({ tau: SPIN_TAU, turn: SPIN_TURN });
  let spinRaf = 0, spinLastT = -Infinity;
  let zHeld = false;                       // the Z key is down: a wheel zooms
  const dragPts = new Map();
  let dragMoved = 0, dragCrossed = false, dragLastDead = null, dragTrail = [], dragCaught = false;
  let pairLeft = -Infinity;                // when the first of two fingers lifted
  let madeX = 0, madeY = 0;                // how far a drag has turned the patch since the last picture, px
  function stopSpin(idle = false) {
    const was = spin.active() || !!spinRaf || spinLastT > 0;     // (one that ran out by itself is no longer active: until Wed 23 Dec 2026 nobody was told, and the rest after it was a gap)
    spin.stop();
    if (spinRaf) { cancelFrame(spinRaf); spinRaf = 0; }
    spinLastT = -Infinity;
    if (idle && was && onIdle && !isBusy()) onIdle();
  }
  /** The way the stage has the patch turned, read into the trackball. */
  const takeView = () => { turner.set(stageNow().R.getView().q); };
  /**
   * spent: so many ms of its first picture the drag's own last step has had. (The two of them were 14.6 degrees where the hand went 7.3, until Fri 25 Dec 2026)
   * The drag is drawn by the stage inside the browser's frame, and the run after it, for the next one (ahead.js). So at the lift the run
   * turns the patch on at once by what the drag has left of the picture that comes now, and its own first picture is a refresh later.
   * Until Sun 27 Dec 2026 nothing did: the picture at the lift stood where the last one had, or nearly, and was a sharp one in the middle of a flick.
   * While a step plays that draws every picture, the hand's turn and the run's with it: the run turns the patch and draws nothing. (Each was drawn twice over until
   * then, and the second of the two, seen for itself, had hardly moved, and was sharp or half as long)
   */
  function startSpin(vx, vy, spent = 0) {
    const stage = stageNow();
    if (!isOpen() || !stage || stage.R.reducedMotion) return;
    stopSpin(false);
    takeView();
    if (!spin.start(vx, vy, SPIN_TURN)) return;
    /** The patch turned on by so many ms of the run. -> does that go on? */
    const turnOn = (t, dtMs) => {
      const st = dtMs > 0.5 ? spin.step(t, dtMs) : { dq: [0, 0, 0, 1], more: true }, q = qunit(qmul(st.dq, stage.R.getView().q));
      turner.set(q);
      stage.R.setView({ q }, 'move');
      onTurn();
      return st.more;
    };
    const left = 16.6667 - Math.max(0, spent), ahead = framesAhead();
    let played = false;                      // did a step play at the turn before this one
    if (ahead) turnOn(performance.now(), left);
    const tick = (t) => {
      spinRaf = 0;
      if (!isOpen() || !spin.active()) { stopSpin(true); return; }
      if (!pictureDue(t)) { spinRaf = requestFrame(tick); return; }
      unwatch();                             // (not before: the picture at the lift is the hand's, and is told as those before it)
      // (the step's last picture has just been drawn, with the turn as the one before left it: the run goes on from that at the next)
      const landed = played && !isBusy();
      played = isBusy();
      if (landed) { spinLastT = t; spinRaf = requestFrame(tick); return; }
      const more = turnOn(t, spinLastT > 0 ? Math.min(50, Math.max(2, t - spinLastT)) : ahead ? loop.getPacer()?.nominalMs?.() || 16.6667 : left);
      spinLastT = t;
      if (!played) stage.R.render();
      watchKey = viewKey();
      if (onFrame && !isBusy() && Number.isFinite(t)) onFrame(t);
      if (more) spinRaf = requestFrame(tick);
      else stopSpin(true);
    };
    spinRaf = requestFrame(tick);
  }
  /** The eye as the view opens with it, or as an address has it (`said`: { q, zoom, lean }). home: and the patch in the middle of its pane. */
  function firstView(home = false, said = null) { if (home) figurePlace.put([0, 0]); stageNow().R.setView({ az: DEFAULT_AZ, el: DEFAULT_EL, zoom: 1, ...said, put: figurePlace.now() }, 'cut'); takeView(); }
  /**
   * The turn that a hand has made, handed to the stage and said to be a motion: also of a hand that had stood still, and turned the patch and let go
   * between two pictures (no pointer is down by the time that is drawn, and until Sun 27 Dec 2026 it was a sharp one), and while a step plays.
   */
  const showTurn = () => { stageNow().R.setView({ q: turner.q }, 'move'); watchView(); };
  /**
   * The patch `by` times as large (0: as it was first), by the wheel or a key. how: 'cut', a jump drawn sharp, at once. A wheel's is a motion, and the
   * stage draws it as it does a turn, a picture to a frame: a wheel may speak twice in one, and each word had a picture of its own, exposed over half of the step.
   * at: where the wheel's cursor is, [x, y] of the window: that place of the patch stays there. (A key is at none, and zooms about its middle, and so does a wheel while a finger or a button turns it)
   */
  function zoomPatch(by, how, at = null) {
    const { R } = stageNow(), v = R.getView();
    R.setView({ zoom: by ? Math.max(0.5, Math.min(3.2, v.zoom * by)) : 1, put: by ? v.put : [0, 0], at }, how);
    if (how) R.render();
    watchView();
  }
  /** The patch tipped toward the eye or away from it by a key: the whole step at once, drawn sharp. */
  function tip(by) {
    const { R } = stageNow();
    takeView();
    turner.turn(0, by, performance.now());
    R.setView({ q: turner.q }, 'cut');
    R.render();
    watchView();
  }
  function drop() { dragPts.clear(); dragTrail = []; placeHand.letGo(); }

  // ---- the whole patch goes along in its pane, with Alt and a drag or with three fingers, and is not turned (place-hand.js, as over the Pattern and the Surface)
  const placeHand = createPlaceHand(), heardBelow = new Set();      // (heardBelow: the two that the renderer's own hand had before the third came down)
  let placeRaf = 0, placeLast = 0;
  function placeTick(t) {
    placeRaf = 0;
    const stage = stageNow();
    if (!isOpen() || !stage || !placeHand.moving()) { placeLast = 0; return; }
    if (!pictureDue(t)) { placeRaf = requestFrame(placeTick); return; }
    const dt = placeLast > 0 ? Math.min(50, Math.max(2, t - placeLast)) : 16.6667;
    placeLast = t;
    const more = placeHand.play(dt, stage.R.putBy);
    figurePlace.put(stage.R.getView().put);
    // (while a step plays that draws every picture, with the hand's way in it, as startSpin has it: drawn here as well, the second of the two had gone no way, and all of the hand's stroke was seen sharp)
    if (!isBusy()) stage.R.render();
    watchKey = viewKey();
    if (onFrame && !isBusy() && Number.isFinite(t)) onFrame(t);
    if (more) placeRaf = requestFrame(placeTick);
    else { placeLast = 0; if (!placeHand.held() && onIdle && !isBusy()) onIdle(); }
  }
  /** Heard before the patch's own hands hear it, and kept from them. */
  function placeHears(ev) {
    if (ev.type === 'pointerdown') {
      if (!isOpen() || !stageNow() || ev.target !== els.canvas) return;
      if (!placeHand.held()) {
        if (!asksForPlace(ev) && !(ev.pointerType === 'touch' && [...dragPts.values()].filter((p) => p.touch).length === 2)) return;
        stopSpin(true); unwatch(); heardBelow.clear();
        for (const [pointerId, p] of dragPts) { placeHand.take({ pointerId, clientX: p.x, clientY: p.y, pointerType: 'touch' }); heardBelow.add(pointerId); }
        dragPts.clear(); dragTrail = [];
      }
      placeHand.take(ev);
      try { els.canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the hand works without */ }
    } else {
      if (!placeHand.has(ev)) return;
      if (ev.type === 'pointermove') placeHand.goes(ev); else placeHand.lifts(ev);
      if (ev.type !== 'pointermove' && heardBelow.delete(ev.pointerId)) return;
    }
    ev.stopPropagation();
    if (!placeRaf) placeRaf = requestFrame(placeTick);
  }
  // A finger, a pencil or the mouse on the patch: the free quaternion trackball and the 500 ms flick inertia of the
  // main 3D Surface viewer (uniform across all 3D views).
  function turnDown(ev) {
    if (!isOpen() || !stageNow() || ev.target !== els.canvas || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const wasFast = spin.speed() > SPIN_CATCH;
    stopSpin(true);
    dragPts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, pen: ev.pointerType === 'pen', touch: ev.pointerType === 'touch' });
    takeView();
    if (dragPts.size === 1) {
      dragMoved = madeX = madeY = 0; dragCrossed = false; dragCaught = wasFast;
      const t = performance.now(), s = stampOf(ev);
      dragLastDead = { x: ev.clientX, y: ev.clientY, t, s };
      dragTrail = [dragLastDead];
    } else {
      dragTrail = []; dragMoved = 99; dragCaught = false;
    }
  }
  function turnMove(ev) {
    const stage = stageNow();
    if (!isOpen() || !stage) return;
    const p = dragPts.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY;
    if (dragPts.size === 1) {
      if (p.pen) dragMoved = Math.max(dragMoved, Math.abs(p.x - p.x0) + Math.abs(p.y - p.y0));
      else dragMoved += Math.abs(dx) + Math.abs(dy);
      if (dragMoved <= 5) {
        dragLastDead = { x: p.x, y: p.y, t: performance.now(), s: stampOf(ev) };
        stage.R.setView({ q: turner.q });
        return;
      }
      if (!dragCrossed) {
        dragCrossed = true;
        dragTrail = dragLastDead ? [dragLastDead] : [];
      }
      const t = performance.now();
      dragTrail.push({ x: p.x, y: p.y, t, s: stampOf(ev) });
      trimTrail(dragTrail, t, 120);
      turner.turn(dx * SPIN_TURN, dy * SPIN_TURN, t);
    } else dragMoved = 99;                                   // (a pinch: render3d zooms, and the turn is kept, which turning.js's level() would otherwise strip of its roll)
    showTurn();
    if (dragPts.size === 1 && watchId) { madeX += dx; madeY += dy; }
  }
  function turnUp(ev) {
    const p = dragPts.get(ev.pointerId);
    if (!p) return;
    dragPts.delete(ev.pointerId);
    const stage = stageNow();
    if (!isOpen() || !stage) { drop(); return; }
    // (of two fingers one is left, and its speed is measured from where it is: not from where the other had come down, or a slip of a px at the lift spins the patch by 30 degrees)
    if (dragPts.size === 1) { dragTrail = []; dragCrossed = false; dragLastDead = null; pairLeft = performance.now(); takeView(); return; }
    if (dragPts.size !== 0) return;
    if (dragMoved <= 5) {
      if (dragCaught && ev.type === 'pointerup') stage.R.setView({ q: turner.q });
      return;
    }
    if (ev.type === 'pointerup') {
      stage.R.setView({ q: turner.q });
      // (of two that let go in a flick one is down for a moment longer, and goes on as it lifts: that is the end of their pinch, and throws nothing, as on the Surface. Two pictures of it turned the patch by 60 degrees, until Thu 31 Dec 2026)
      const fv = performance.now() - pairLeft < TWIN_LIFT ? null : flingVelocity(dragTrail, stampOf(ev), { isPen: !!p.pen });
      if (fv) startSpin(fv.vx, fv.vy, (madeX * fv.vx + madeY * fv.vy) / (fv.vx * fv.vx + fv.vy * fv.vy));
    }
  }
  /** Two fingers on a trackpad, or a wheel: they turn the patch, and with Option, Command or Z zoom it. */
  function turnWheel(ev) {
    if (!isOpen() || !stageNow() || ev.target !== els.canvas) return;
    stopSpin(true);
    if (wheelModHeld(ev, 'alt') || wheelModHeld(ev, 'meta') || zHeld) {
      ev.preventDefault();
      ev.stopPropagation();
      const dy = Math.max(-1600, Math.min(1600, ev.deltaY * wheelUnit(ev)));
      if (dy) zoomPatch(Math.exp(Math.max(-0.28, Math.min(0.28, -dy * 0.0025))), undefined, dragPts.size ? null : [ev.clientX, ev.clientY]);
      return;
    }
    if (wheelIsPinch(ev) || wheelModHeld(ev, 'ctrl')) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (dragPts.size > 0) return;
    const unit = ev.deltaMode === 1 ? 30 : ev.deltaMode === 2 ? 300 : 1;
    const dx = Math.max(-240, Math.min(240, ev.deltaX * unit)), dy = Math.max(-240, Math.min(240, ev.deltaY * unit));
    if (!dx && !dy) return;
    takeView();
    turner.turn(-dx * 0.0045, -dy * 0.0045, performance.now());
    showTurn();
  }
  // The frames a hand draws when it turns the patch. The steps report theirs as they play (routed through
  // ahead.js requestFrame with the exact rAF timestamp `t`); a turn, a pinch or the wheel is drawn by the
  // stage itself (turning.js, the renderer). While the view is being moved, every animation frame in which
  // it has changed is reported as a frame, and one in which it has not as a frame with nothing to draw. (The
  // frames that are pictures, by the page's pacer: the stage draws in no other.)
  let watchId = 0, watchKey = '', watchStill = 0, watchLive = false;
  // (to nine places: the turn read into the trackball and back is the same turn, and may be another in its last digit. And with its place in the pane, and how far aside it stands there for a hand that holds a place of it: the key 0 on a patch that a hand has
  // put aside and not turned changes the one alone, and two fingers that go along as they pinch the other)
  const viewKey = () => { try { const { q, zoom, put = [], lean = [] } = stageNow().R.getView(); return [...q, zoom, ...put, ...lean].map((v) => v.toFixed(9)).join(); } catch { return ''; } };
  function watchTick(t) {
    watchId = 0;
    if (!isOpen() || !stageNow()) { watchLive = false; return; }
    if (!pictureDue(t)) { watchId = requestBeat(watchTick); return; }
    madeX = madeY = 0;
    const k = viewKey();
    if (k !== watchKey) { watchKey = k; watchStill = 0; watchLive = true; figurePlace.put(stageNow().R.getView().put); onTurn(); if (onFrame && !isBusy()) onFrame(t); }
    else if (watchLive) { watchStill++; if (watchStill <= 2) { if (onStill && !isBusy()) onStill(t); } else { watchLive = false; if (onIdle && !isBusy()) onIdle(); } }
    else watchStill++;
    if (watchStill < 45) watchId = requestBeat(watchTick);
  }
  function watchView() {
    if (!stageNow() || !(onFrame || onIdle)) return;
    onTurn();
    watchStill = 0;
    if (!watchId) { if (!watchLive) watchKey = viewKey(); watchId = requestBeat(watchTick); }
  }
  function unwatch() { if (watchId) { cancelFrame(watchId); watchId = 0; watchLive = false; } }

  /** The hand's listeners, once the stage stands. */
  function listen() {
    // (gesturechange: a trackpad's pinch in Safari, and two fingers that part over the bar or a card beside the patch, which the page tells it in the same words: page-ui-input.js. Until Thu 31 Dec 2026 the address did not hear of them)
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown', 'gesturechange']) els.canvas.addEventListener(type, watchView, { passive: true });
    // (the bubble phase of the canvas's parent, registered after createStage's turning.js: what the hand does here is the last word)
    const turnTarget = els.canvas.parentElement || els.stageEl || els.canvas;
    turnTarget.addEventListener('pointerdown', turnDown);
    turnTarget.addEventListener('pointermove', turnMove);
    turnTarget.addEventListener('pointerup', turnUp);
    turnTarget.addEventListener('pointercancel', turnUp);
    turnTarget.addEventListener('gesturechange', (ev) => {
      if (!isOpen() || !stageNow() || ev.target !== els.canvas) return;
      stopSpin(false);
      stageNow().R.setView({ q: turner.q });
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (ev) => { if (isOpen() && (ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) zHeld = true; });
      window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') zHeld = false; });
      window.addEventListener('blur', () => { zHeld = false; drop(); });
    }
    watchModifiers();
    els.root.addEventListener('wheel', turnWheel, { capture: true, passive: false });
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) els.root.addEventListener(type, placeHears, { capture: true });
    // (an iPad tells of its fingers in gesture events as well. The renderer's own hand takes those for a pinch as soon as one of the two that it knows of is up)
    els.root.addEventListener('gesturechange', (ev) => { if (placeHand.on()) { ev.preventDefault(); ev.stopPropagation(); } }, { capture: true, passive: false });
  }

  return { listen, stopSpin, spinning: () => spin.active(), firstView, zoomPatch, tip, drop, letZ() { zHeld = false; }, watchView, unwatch };
}
