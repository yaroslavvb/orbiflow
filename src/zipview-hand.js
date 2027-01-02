// zipview-hand.js — the hand on the patch of Zip it up (zipview.js), which has all that the Surface's has (gl3.js): a drag turns it and lets it spin on, and with Shift or Command turns it in its picture; two fingers on a trackpad turn it, and zoom it
// with Option, Command or Z, and so does a mouse's wheel with no key; and the frames that such a hand draws, told to the page.

import { requestFrame, requestBeat, cancelFrame, framesAhead } from './ahead.js';
import { loop, pictureDue } from './loop.js';
import { azElRollOf, createTurner, createSpinStepper, qangle, flingVelocity, SPIN_TAU, SPIN_TURN, qmul, qunit } from './turn.js';
import { createTwinTracker, RUN_TAU, stampOf, trimTrail, TWIN_LIFT, twinReleaseVelocities } from './release.js';
import { slideTurn, wheelTurn, wheelUnit } from './wheel-kind.js';
import { createWheelReader } from './wheel-route.js';
import { asksForPlace, createPlaceHand, placeUnit } from './place-hand.js';
import { asksForTurn, createTurnHand } from './turn-hand.js';
import { figureTurns } from './turn-stops.js';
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
  let dragMoved = 0, dragCrossed = false, dragLastDead = null, dragTrail = [];
  let pairLeft = -Infinity;                // when the first of two fingers lifted
  let madeX = 0, madeY = 0;                // how far a drag has turned the patch since the last picture, px
  /** What runs on of a hand's turn stops: the spin after a drag, and what two fingers that twist, or a wheel with Shift, have it turn in its picture still. */
  function stopSpin(idle = false) {
    const was = spin.active() || !!spinRaf || spinLastT > 0 || !!rolls;     // (one that ran out by itself is no longer active: until Wed 23 Dec 2026 nobody was told, and the rest after it was a gap)
    spin.stop(); rolls = null;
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
  function firstView(home = false, said = null) { roundHand.drop(); if (home) figurePlace.put([0, 0]); stageNow().R.setView({ az: DEFAULT_AZ, el: DEFAULT_EL, zoom: 1, ...said, put: figurePlace.now() }, 'cut'); takeView(); }
  /**
   * The turn that a hand has made, handed to the stage and said to be a motion: also of a hand that had stood still, and turned the patch and let go
   * between two pictures (no pointer is down by the time that is drawn, and until Sun 27 Dec 2026 it was a sharp one), and while a step plays.
   */
  const showTurn = () => { stageNow().R.setView({ q: turner.q }, 'move'); watchView(); };
  /**
   * The patch `by` times as large, by the wheel or a key. how: 'cut', a jump drawn sharp, at once. A wheel's is a motion, and the
   * stage draws it as it does a turn, a picture to a frame: a wheel may speak twice in one, and each word had a picture of its own, exposed over half of the step.
   * at: where the wheel's cursor is, [x, y] of the window: that place of the patch stays there. (A key is at none, and zooms about its middle, and so does a wheel while a finger or a button turns it)
   */
  function zoomPatch(by, how, at = null) {
    const { R } = stageNow(), v = R.getView();
    R.setView({ zoom: Math.max(0.5, Math.min(3.2, v.zoom * by)), at }, how);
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
  function drop() { dragPts.clear(); dragTrail = []; placeHand.letGo(); roundHand.drop(); rolls = null; }

  // ---- a hand whose way comes through by and by, a picture at a time: the whole patch goes along in its pane, with Alt and a drag or with three fingers, and is not turned (place-hand.js); and with Shift or Command and a drag, or a wheel, it turns in its picture
  // (turn-hand.js). As over the Pattern and the Surface
  // (heardBelow: the two that the renderer's own hand had before the third came down;  rolls: what it still turns in its picture with no hand on it, by a wheel with Shift, or as two fingers that turned it have let go: { left, radians anticlockwise, tau, ms, at, the
  // place of the window that it turns about })
  const placeHand = createPlaceHand(), roundHand = createTurnHand(), heardBelow = new Set(), WHEEL_TAU = 26;
  let goesRaf = 0, goesLast = 0, rolls = null;
  const goesOn = () => { if (!goesRaf) goesRaf = requestFrame(goesTick); }, goes = () => placeHand.moving() || roundHand.moving() || !!rolls;
  function goesTick(t) {
    goesRaf = 0;
    const stage = stageNow();
    if (!isOpen() || !stage || !goes()) { goesLast = 0; return; }
    if (!pictureDue(t)) { goesOn(); return; }
    const dt = goesLast > 0 ? Math.min(50, Math.max(2, t - goesLast)) : 16.6667, by = roundHand.play(dt);
    goesLast = t;
    placeHand.play(dt, stage.R.putBy);
    // (about the patch's own middle, and it holds no other place)
    if (by) { turner.roll(by); stage.R.setView({ q: turner.q }, 'move'); }
    if (rolls) {
      const { left, tau, at } = rolls, part = Math.abs(left) < 1e-3 ? left : left * (1 - Math.exp(-dt / tau));
      stage.R.rollBy(part, at); takeView();
      rolls = part === left ? null : { left: left - part, tau, at };
    }
    figurePlace.put(stage.R.getView().put);
    onTurn();
    const more = goes();
    // (while a step plays that draws every picture, with the hand's way in it, as startSpin has it: drawn here as well, the second of the two had gone no way, and all of the hand's stroke was seen sharp)
    if (!isBusy()) stage.R.render();
    watchKey = viewKey();
    if (onFrame && !isBusy() && Number.isFinite(t)) onFrame(t);
    if (more) goesOn();
    else { goesLast = 0; if (!placeHand.held() && !roundHand.held() && onIdle && !isBusy()) onIdle(); }
  }
  /** Heard before the patch's own hands hear it, and kept from them. */
  function placeHears(ev) {
    if (ev.type === 'pointerdown') {
      if (!isOpen() || !stageNow() || ev.target !== els.canvas) return;
      if (!placeHand.held()) {
        if (!asksForPlace(ev) && !(ev.pointerType === 'touch' && [...dragPts.values()].filter((p) => p.touch).length === 2)) return;
        stopSpin(true); unwatch(); heardBelow.clear();
        for (const [pointerId, p] of dragPts) { placeHand.take({ pointerId, clientX: p.x, clientY: p.y, pointerType: 'touch' }); heardBelow.add(pointerId); }
        dragPts.clear(); dragTrail = []; roundHand.drop();
      }
      placeHand.take(ev);
      try { els.canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the hand works without */ }
    } else {
      if (!placeHand.has(ev)) return;
      if (ev.type === 'pointermove') placeHand.goes(ev); else placeHand.lifts(ev);
      if (ev.type !== 'pointermove' && heardBelow.delete(ev.pointerId)) return;
    }
    ev.stopPropagation();
    goesOn();
  }
  /** Shift or Command with a press: the patch turns about its own middle, and comes to rest where it stands upright, as it opens, or a quarter or a half round from there. */
  function takesRound(ev) {
    const { left, top } = els.canvas.getBoundingClientRect(), { R } = stageNow(), [x, y] = R.middle();
    unwatch();
    roundHand.take(ev, [ev.clientX, ev.clientY], [left + x, top + y], placeUnit(...R.clear()) * R.getView().zoom, () => figureTurns([azElRollOf(turner.q).roll]));
  }
  // A finger, a pencil or the mouse on the patch: the free quaternion trackball and the 500 ms flick inertia of the
  // main 3D Surface viewer (uniform across all 3D views).
  function turnDown(ev) {
    if (!isOpen() || !stageNow() || ev.target !== els.canvas || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    stopSpin(true);
    // (turns: with Shift or Command held, from the press to its end, whatever the key does meanwhile: gl3.js)
    dragPts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, pen: ev.pointerType === 'pen', touch: ev.pointerType === 'touch', turns: !dragPts.size && asksForTurn(ev) });
    takeView();
    if (dragPts.size === 1) {
      dragMoved = madeX = madeY = 0; dragCrossed = false;
      const t = performance.now(), s = stampOf(ev);
      dragLastDead = { x: ev.clientX, y: ev.clientY, t, s };
      dragTrail = [dragLastDead];
      roundHand.drop(); pairGo = null;
      if (dragPts.get(ev.pointerId).turns) takesRound(ev);
    } else {
      dragTrail = []; dragMoved = 99; roundHand.drop(); for (const p of dragPts.values()) p.turns = false;
      twin = { tracker: createTwinTracker(), from: turner.q }; markPair();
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
      // (taken anew where the key 0 has put the patch home under it: it turns on from there)
      if (p.turns) { if (!roundHand.has(ev)) takesRound(ev); roundHand.goes([p.x, p.y]); stage.R.setView({ q: turner.q }); goesOn(); return; }
      if (!dragCrossed) {
        dragCrossed = true;
        dragTrail = dragLastDead ? [dragLastDead] : [];
      }
      const t = performance.now();
      dragTrail.push({ x: p.x, y: p.y, t, s: stampOf(ev) });
      trimTrail(dragTrail, t, 120);
      turner.turn(dx * SPIN_TURN, dy * SPIN_TURN, t);
    } else { dragMoved = 99; markPair(ev.pointerId); takeView(); }      // (a pinch and a twist are the renderer's: render3d-hand.js)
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
    if (dragPts.size === 1) { dragTrail = []; dragCrossed = false; dragLastDead = null; pairLeft = performance.now(); takeView(); pairLets(ev, stage.R); return; }
    if (dragPts.size !== 0) return;
    if (p.turns) { if (roundHand.has(ev)) roundHand.lifts(); stage.R.setView({ q: turner.q }); goesOn(); return; }
    if (dragMoved > 5 && ev.type === 'pointerup') {
      // (of two that let go in a flick one is down for a moment longer, and goes on as it lifts: that is the end of their pinch, and throws nothing, as on the Surface. Two pictures of it turned the patch by 60 degrees, until Thu 31 Dec 2026)
      const both = performance.now() - pairLeft < TWIN_LIFT;
      if (both && pairGo) { rolls = pairGo; unwatch(); goesOn(); return; }
      stage.R.setView({ q: turner.q });
      const fv = both ? null : flingVelocity(dragTrail, stampOf(ev), { isPen: !!p.pen });
      if (fv) startSpin(fv.vx, fv.vy, (madeX * fv.vx + madeY * fv.vy) / (fv.vx * fv.vx + fv.vy * fv.vy));
    }
  }
  /** Two fingers are down: where they are goes into their trail, by which it is told how fast they turned as they let go (release.js, as on the Surface). */
  let twin = null, pairGo = null;          // (pairGo: what the two would have it turn on by, as the first of them lifts: `rolls`, below, once the other has lifted too, if that is at once)
  function markPair(id) { const [a, b] = [...dragPts.values()]; if (b) twin?.tracker.mark(a.x, a.y, b.x, b.y, performance.now(), id); }
  /** The first of them has lifted: the patch turns on, if they had it turn, as soon as the other one does. */
  function pairLets(ev, R) {
    const { tracker, from } = twin ?? {}, [a] = dragPts.values(), at = [(a.x + ev.clientX) / 2, (a.y + ev.clientY) / 2];
    twin = null;
    tracker?.finish();
    const go = tracker && ev.type === 'pointerup' && !R.reducedMotion && qangle(from, turner.q) > 1e-6 ? twinReleaseVelocities(tracker.trail, { now: performance.now(), allowZoom: false }) : null;
    pairGo = go ? { left: -go.w * RUN_TAU, tau: RUN_TAU, at } : null;
  }
  /** Two fingers on a trackpad: they turn the patch, with Option, Command or Z zoom it, and with Shift turn it in its picture; and a mouse's wheel zooms it with no key (wheel-route.js, as over the Pattern and the Surface). */
  const asked = createWheelReader({ zoomKey: () => zHeld, shifted: 'turn' });
  function turnWheel(ev) {
    if (!isOpen() || !stageNow() || ev.target !== els.canvas) return;
    // (what a wheel with Shift has still to go comes with the next pictures, whatever the wheel does then. As on the Surface)
    if (rolls?.tau !== WHEEL_TAU) stopSpin(true);
    asked.read(ev, stampOf(ev));
    const { does } = asked;
    // (a pinch, a wheel with Control and a mouse's with no key are the renderer's: render3d-hand.js)
    if (does === 'zoom' && !asked.alt && !asked.meta && !zHeld) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (does === 'zoom') {
      const dy = Math.max(-1600, Math.min(1600, ev.deltaY * wheelUnit(ev)));
      if (dy) zoomPatch(Math.exp(Math.max(-0.28, Math.min(0.28, -dy * 0.0025))), undefined, dragPts.size ? null : [ev.clientX, ev.clientY]);
      return;
    }
    if (does === 'none' || dragPts.size > 0) return;
    if (does === 'turn') {
      rolls = { left: (rolls?.left ?? 0) + (asked.kind === 'mouse' ? wheelTurn(ev) : slideTurn(ev)), tau: WHEEL_TAU, at: [ev.clientX, ev.clientY] };
      unwatch(); goesOn();
      return;
    }
    const unit = ev.deltaMode === 1 ? 30 : ev.deltaMode === 2 ? 300 : 1;
    const dx = Math.max(-240, Math.min(240, ev.deltaX * unit)), dy = Math.max(-240, Math.min(240, ev.deltaY * unit));
    if (!dx && !dy) return;
    takeView();
    turner.turn(-dx * 0.0045, -dy * 0.0045, performance.now());
    showTurn();
  }
  // The frames a hand draws when it turns the patch. The steps report theirs as they play (routed through
  // ahead.js requestFrame with the exact rAF timestamp `t`); a turn, a pinch or the wheel is drawn by the
  // stage itself (the renderer). While the view is being moved, every animation frame in which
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
    // (the bubble phase of the canvas's parent: after the renderer's own hand, and what this one does is the last word)
    const turnTarget = els.canvas.parentElement || els.stageEl || els.canvas;
    turnTarget.addEventListener('pointerdown', turnDown);
    turnTarget.addEventListener('pointermove', turnMove);
    turnTarget.addEventListener('pointerup', turnUp);
    turnTarget.addEventListener('pointercancel', turnUp);
    turnTarget.addEventListener('gesturechange', (ev) => {
      if (!isOpen() || !stageNow() || ev.target !== els.canvas) return;
      stopSpin(false);
      takeView();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (ev) => { if (isOpen() && (ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) zHeld = true; });
      window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') zHeld = false; });
      window.addEventListener('blur', () => { zHeld = false; drop(); });
    }
    els.root.addEventListener('wheel', turnWheel, { capture: true, passive: false });
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) els.root.addEventListener(type, placeHears, { capture: true });
    // (an iPad tells of its fingers in gesture events as well. The renderer's own hand takes those for a pinch as soon as one of the two that it knows of is up)
    els.root.addEventListener('gesturechange', (ev) => { if (placeHand.on()) { ev.preventDefault(); ev.stopPropagation(); } }, { capture: true, passive: false });
  }

  return { listen, stopSpin, spinning: () => spin.active(), firstView, zoomPatch, tip, drop, letZ() { zHeld = false; }, watchView, unwatch };
}
