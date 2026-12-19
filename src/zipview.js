// zipview.js — Interactive "Zip it up" patch-assembly player inside the Surface stage using Classification of Surfaces.

import { fromWords, zip, zips, isDone, countsOf } from './vendor/zipper/zipper/engine.js';
import { buildScene, nextLooks, polyLook, rimKeys, makeNeighbours, fits, ballOf, slots } from './vendor/zipper/zipper/view.js';
import { playZip } from './vendor/zipper/zipper/moves.js';
import { createStage } from './vendor/zipper/stage.js';
import { __test as R3 } from './vendor/zipper/render3d.js';
import { THEME, setDark } from './vendor/zipper/theme.js';
import { Scene } from './vendor/zipper/geo/scene.js';
import { flatSite } from './vendor/zipper/geo/sites.js';
import { smooth } from './vendor/zipper/geo/vec.js';
import { addCornerPoly } from './vendor/zipper/zipper/parts.js';
import { wordLines } from './vendor/zipper/zipper/draw.js';
import { sayStart, sayZip, sayDone, whatOf } from './zipword.js';
import { piecesOf, layoutOf, centreOf, sayPieces, sayJoin, whatJoin } from './zippieces.js';
import { requestFrame, requestBeat, cancelFrame } from './ahead.js';
import { pictureDue } from './loop.js';
import { enhanceRange } from './vendor/folding/timeline.js';
import { holdOf, zipAt, thumbOf, phaseAt, partAt } from './ziprail.js';
import { wheelSlide, railTrack } from './wheel-slide.js';
import { fade, placeGuestMarks } from './guesthelp.js';
import { createTurner, createSpinStepper, flingVelocity, SPIN_TAU, SPIN_TURN, SPIN_CATCH, qmul, qunit } from './turn.js';
import { stampOf } from './release.js';
import { watchModifiers, wheelIsPinch, wheelModHeld } from './wheel-route.js';
import { pageShutter } from './api.js';
import { defineFlag, flag } from './flags.js';
import { crossFilm, isCrossDisc } from './zip-unfold.js';
import { addSpike, coneRing, coneDir, spikeDims, dirBetween, roomFor, MARK_BEYOND } from './zipspike.js';
import { crossShown } from './unfold.js';

// One press of the key plays every step that is left, one after another, with a moment's rest after each; a press on
// the way stops it where it is, and the next press goes on from there. His note of Mon 14 Dec 2026, 15:12, on the two
// guests of the Surface: "a selector in the unfold, which can select between the zip proof and the unfolding, and it
// will reuse the play bar. Also, I don't need the reverse play button, just the forward"; and of Unfold's key, Thu 10
// Dec, 17:29: "Make it so that it's just a single press ... it should happen autonomously". With the flag off the key
// plays one step a press, as it did (`opt=zip.through:0`).
defineFlag('zip.through', true, { desc: 'One press of Zip it up\'s key plays every step that is left, with a rest after each; off: one step a press' });
// A zip that Unfold shows made another way is played as Unfold plays it, on the unfolding's own sheet (zip-unfold.js):
// the crosscap of ×. His note of Mon 14 Dec 2026, 10:15: "for X, the projective plane, there's a very nice unfolding
// where it shows how the cross cup is created. And the zip proof uses a different motion, so I want to reuse the
// unfolding motion; it looks nicer". With the flag off it is the zipper's own motion, as it was (`opt=zip.unfold:0`).
defineFlag('zip.unfold', true, { desc: 'Zip it up plays the unfolding\'s own motion where Unfold shows the same thing made (the crosscap of ×); off: the zipper\'s own' });
/** The rest after a step, before the next begins by itself, ms. A zip's own motion ends in a rest (moves.js); the pieces' coming together does not. */
export const STEP_REST_MS = 450;

const rgbOf = (hex) => { const h = String(hex || '').replace('#', ''), v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h; const n = parseInt(v, 16); return Number.isFinite(n) && v.length === 6 ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] : [0.4, 0.4, 0.45]; };

/**
 * All the steps of a patch, worked out at once (pure bookkeeping, no drawing):
 *   hist[k]   { state, looks } after k zips;   steps[k]   what takes hist[k] to hist[k + 1]
 * A step the twelve-site ball has no room for ends the list (tooBig).
 */
export function stepsOf(patch) {
  const state0 = fromWords(patch.words);
  const hist = [{ state: state0, looks: state0.comps.map(() => polyLook()) }], steps = [];
  let tooBig = false;
  for (const id of patch.order) {
    const { state: before, looks: looksBefore } = hist[hist.length - 1];
    const where = zips(before).get(id);
    if (!where) break;
    // two rims of one ball are joined by a tube: the two holes have to be neighbours first (as Zip it up does)
    let looks0 = looksBefore;
    if (where[0].c === where[1].c && where[0].r !== where[1].r && looksBefore[where[0].c].kind === 'ball') {
      looks0 = looksBefore.slice();
      const old = looksBefore[where[0].c], l = { kind: 'ball', rims: new Map(old.rims), tubes: old.tubes.map((t) => ({ ...t })), caps: old.caps.slice() };
      const keys = rimKeys(before.comps[where[0].c]);
      makeNeighbours(l, keys[where[0].r], keys[where[1].r]);
      looks0[where[0].c] = l;
    }
    const { state: after, info } = zip(before, id);
    if (!fits(after.comps[info.to])) { tooBig = true; break; }
    const looksAfter = nextLooks(looks0, before, info, after);
    steps.push({ id, before, looks0, after, looksAfter, info });
    hist.push({ state: after, looks: looksAfter });
  }
  return { hist, steps, tooBig, done: isDone(hist[hist.length - 1].state), counts: hist[hist.length - 1].state.comps.map(countsOf) };
}

/**
 * How many steps the view has for a patch: those that bring its pieces together, then its zips. None for a
 * kaleidoscope such as ∗237, whose patch is its one tile with every edge a mirror: there is nothing to zip.
 */
export function stepCountOf(patch) {
  const pcs = piecesOf(patch);
  return (pcs ? pcs.steps.length : 0) + stepsOf(patch).steps.length;
}

/**
 * The motion of a step (one of stepsOf's), as a row of phases taken from moves.js on a stage that draws nothing:
 * [{ scene, frame, seconds, step(u) }]. A phase draws any of its moments (u: 0 .. 1) whatever was drawn before it:
 * its scene is a function of u alone. One with no scene is a rest on the picture before it.
 */
export function phasesOf(s, colorOf, point = null) {
  const phases = [];
  let cur = null;
  const quiet = {
    R: { reducedMotion: false },
    setScene(scene, frame) { cur = { scene, frame }; },
    refresh() {},
    animate(seconds, step, done) { phases.push({ scene: cur ? cur.scene : null, frame: cur ? cur.frame : null, seconds, step }); cur = null; done(); return () => {}; },
  };
  try { playZip({ stage: quiet, before: s.before, looks: s.looks0, after: s.after, looksAfter: s.looksAfter, info: s.info, id: s.id, colorOf, point, done: () => {} }); } catch { return []; }
  return phases;
}

/**
 * createZipView(els, opts) -> { open, close, isOpen, pos, go, play, pause, toggle, to, settle, resetView, theme, blurInfo, state }
 *   els    { root, host, stageEl, canvas, labels, cap, nav, next, nextDot, scrub, range, ticks, count, key, under }
 *          root: the layer in the Surface's box; host: the box; stageEl: what holds the canvas and its labels;
 *          next: the strip's one key, which plays the steps and stops them; key: the key on the Surface that opens
 *          and shuts the view; under: the Surface's own canvas and labels, which give way while the view is up
 *   opts   { isDark(), onChange(), onFrame(at), onStill(at), onIdle() }: is the page dark now; something of the view changed; and the
 *          hooks of the page's counter of frames: a frame of motion was drawn at the frame time `at`, the frame clock came
 *          and nothing had moved, the motion is over
 */
export function createZipView(els, { isDark = () => false, onChange = () => {}, onFrame = null, onStill = null, onIdle = null } = {}) {
  // (pos: the steps that are done; part, 0 .. 1: how far the next one has come, where a hand or a key has left it)
  let stage = null, patch = null, all = null, pos = 0, part = 0, busy = null, open = false, closing = false, picks = [], name = '', back = null, plays = 0, zipZHeld = false, endFade = null;
  let markLayer = null, activeMarks = null, activeCones = null;   // (activeCones: the spikes on the stage now, for the checks)
  // (the cone points of the patch: the ring they stand on and how large their spikes are, the colours of their tips
  //  for the renderer, and the points themselves, each with how far its mark's far side is from its ball's middle,
  //  in ball radii: zipspike.js)
  let ring = coneRing(null), tips = [], points = [];
  const markEls = [];
  // (auto: the key's play is on, step after step; restTimer: the rest between two of its steps is running)
  let auto = false, restTimer = 0;
  /** How long one picture takes to give way to the other in the box, ms. */
  const SWAP_MS = 180;
  const capturedPhases = new WeakMap();
  let preCapTimer = 0;
  // Shared drift-free quaternion trackball & damped flick-spin inertia (uniform with gl3.js: RUN_TAU = 500 ms).
  const turner = createTurner();
  const spin = createSpinStepper({ tau: SPIN_TAU, turn: SPIN_TURN });
  let spinRaf = 0, spinLastT = -Infinity;
  const dragPts = new Map();
  let dragMoved = 0, dragCrossed = false, dragLastDead = null, dragTrail = [], dragCaught = false;
  function stopSpin(idle = false) {
    const was = spin.active() || !!spinRaf;
    spin.stop();
    if (spinRaf) { cancelFrame(spinRaf); spinRaf = 0; }
    spinLastT = -Infinity;
    if (idle && was && onIdle && !busy) onIdle();
  }
  function startSpin(vx, vy, scale = SPIN_TURN) {
    if (!open || !stage || !stage.R || stage.R.reducedMotion) return false;
    stopSpin(false);
    const v0 = stage.R.getView();
    if (!v0 || !v0.q) return false;
    turner.set(v0.q);
    if (!spin.start(vx, vy, scale)) return false;
    if (watchId) { cancelAnimationFrame(watchId); watchId = 0; watchLive = false; }
    const tick = (t) => {
      spinRaf = 0;
      if (!open || !stage || !spin.active()) { stopSpin(true); return; }
      if (!pictureDue(t)) { spinRaf = requestFrame(tick); return; }
      const dtMs = spinLastT > 0 ? Math.min(50, Math.max(2, t - spinLastT)) : 16.6667;
      spinLastT = t;
      const st = spin.step(t, dtMs);
      if (!st) { stopSpin(true); return; }
      const cur = stage.R.getView();
      if (!cur || !cur.q) { stopSpin(true); return; }
      const nextQ = qunit(qmul(st.dq, cur.q));
      turner.set(nextQ);
      stage.R.setView({ q: nextQ }, 'move');
      stage.R.render();
      watchKey = viewKey();
      if (onFrame && !busy && Number.isFinite(t)) onFrame(t);
      if (st.more) spinRaf = requestFrame(tick);
      else stopSpin(true);
    };
    spinRaf = requestFrame(tick);
    return true;
  }
  // The pieces the patch opens in (null: a patch with one feature), where they lie, and how many presses bring them
  // together. pos counts those presses first and then the patch's own zips: pos - T of them are done.
  let pcs = null, lay = null, T = 0;
  const N = () => (all ? T + all.steps.length : 0);
  const at = () => pos + part;
  const place = (x) => { const q = Math.max(0, Math.min(N(), Number(x) || 0)), k = Math.floor(q + 1e-6); pos = k; part = q - k > 1e-6 ? q - k : 0; };
  const colorOf = (id) => { const z = patch && patch.zips.get(id); return z ? z.rgb : [0.4, 0.4, 0.45]; };
  const nextId = () => (all && pos >= T && pos - T < all.steps.length ? all.steps[pos - T].id : null);
  /**
   * The unfolding's own motion for the patch's zip e, where Unfold shows the same thing made (zip-unfold.js), with
   * the picture it ends on; null: the zipper's own (moves.js).
   */
  const films = new WeakMap();
  function filmOf(e) {
    const s = all && e >= 0 ? all.steps[e] : null;
    if (!s || !flag('zip.unfold')) return null;
    if (!films.has(s)) films.set(s, isCrossDisc(s) ? crossFilm({ id: s.id, sense: s.before.comps[0].rims[0][0].s, color: () => colorOf(s.id), flat: FLAT, ball: slots(1).frame.radius }) : null);
    return films.get(s);
  }
  // (the frame of one flat patch of radius 1: view.js's slot for one piece, and the 0.8 it has for flat pictures)
  const FLAT = slots(1).frame.radius * 0.8;

  function syncTheme() {
    if (!stage) return;
    setDark(!!isDark());
    stage.R.setStyle({ front: THEME.front, back: THEME.back, opacity: THEME.opacity, background: null, palette: tips.map((rgb) => ({ front: rgb, back: rgb })) });
  }
  function ensureMarkLayer() {
    if (markLayer || typeof document === 'undefined') return;
    const host = els.stageEl || (els.canvas && els.canvas.parentElement);
    if (!host) return;
    markLayer = document.createElement('div');
    markLayer.className = 'labels zip-marks';
    markLayer.setAttribute('aria-hidden', 'true');
    host.appendChild(markLayer);
  }
  function placeMarks() {
    if (!markLayer) return;
    placeGuestMarks(markLayer, markEls, activeMarks ? activeMarks() : [], {
      R: stage ? stage.R : null,
      smearOf: R3.smearOf,
      cls: 'zip-mark',
      checkHidden: true,
      hideBehind: false,
    });
  }
  function ensureStage() {
    if (stage) return stage;
    stage = createStage(els.canvas, els.labels);
    ensureMarkLayer();
    // (a turn or a zoom of the patch by hand is exposed over each frame's step, while the page's shutter is on; a
    //  key's whole step and the first view are jumps, drawn sharp; a step of the zipping changes the shape, and is
    //  drawn sharp too: render3d.js, "The shutter")
    if (stage.R && typeof stage.R.setShutter === 'function') stage.R.setShutter(pageShutter);
    if (stage.R && typeof stage.R.setTurn === 'function') stage.R.setTurn(pictureDue);
    if (stage.R && typeof stage.R.onDraw === 'function') stage.R.onDraw(() => { if (open || closing) placeMarks(); });
    // (the stage follows the device's light or dark setting by itself; the page may be set the other way: say so after it)
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { syncTheme(); if (open && !busy) show(false); });
    syncTheme();
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) els.canvas.addEventListener(type, watchView, { passive: true });
    // Listen in bubble phase on canvas.parentElement (registered after createStage's turning.js) so Zip It Up uses the
    // same free quaternion trackball + 500 ms flick inertia as the main 3D Surface viewer (uniform across all 3D views).
    const turnTarget = els.canvas.parentElement || els.stageEl || els.canvas;
    turnTarget.addEventListener('pointerdown', (ev) => {
      if (!open || !stage || ev.target !== els.canvas || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      const wasFast = spin.speed() > SPIN_CATCH;
      stopSpin(true);
      dragPts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, soft: ev.pointerType === 'touch', pen: ev.pointerType === 'pen' });
      const v = stage.R.getView();
      if (v && v.q) turner.set(v.q);
      if (dragPts.size === 1) {
        dragMoved = 0; dragCrossed = false; dragCaught = wasFast;
        const t = performance.now(), s = stampOf(ev);
        dragLastDead = { x: ev.clientX, y: ev.clientY, t, s };
        dragTrail = [dragLastDead];
      } else {
        dragTrail = []; dragMoved = 99; dragCaught = false;
      }
    });
    turnTarget.addEventListener('pointermove', (ev) => {
      if (!open || !stage) return;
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
        while (dragTrail.length > 2 && t - dragTrail[0].t > 120) dragTrail.shift();
        turner.turn(dx * SPIN_TURN, dy * SPIN_TURN, t);
        stage.R.setView({ q: turner.q });
        watchView();
      } else if (dragPts.size >= 2) {
        dragMoved = 99;
        // Preserve orientation across pinch (turning.js's level() would otherwise strip roll) while render3d zooms.
        stage.R.setView({ q: turner.q });
        watchView();
      }
    });
    const onDragEnd = (ev) => {
      const p = dragPts.get(ev.pointerId);
      if (!p) return;
      dragPts.delete(ev.pointerId);
      if (!open || !stage) { dragPts.clear(); dragTrail = []; return; }
      if (dragPts.size === 1) {
        dragTrail = [];
        const v = stage.R.getView();
        if (v && v.q) turner.set(v.q);
        return;
      }
      if (dragPts.size !== 0) return;
      if (dragMoved <= 5) {
        if (dragCaught && ev.type === 'pointerup') stage.R.setView({ q: turner.q });
        return;
      }
      if (ev.type === 'pointerup') {
        stage.R.setView({ q: turner.q });
        const fv = flingVelocity(dragTrail, stampOf(ev), { isPen: !!p.pen });
        if (fv) startSpin(fv.vx, fv.vy, SPIN_TURN);
      }
    };
    turnTarget.addEventListener('pointerup', onDragEnd);
    turnTarget.addEventListener('pointercancel', onDragEnd);
    turnTarget.addEventListener('gesturechange', (ev) => {
      if (!open || !stage || ev.target !== els.canvas) return;
      stopSpin(false);
      stage.R.setView({ q: turner.q });
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (ev) => { if (open && (ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) zipZHeld = true; });
      window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') zipZHeld = false; });
      window.addEventListener('blur', () => { zipZHeld = false; dragPts.clear(); dragTrail = []; });
    }
    watchModifiers();
    els.root.addEventListener('wheel', (ev) => {
      if (!open || !stage || ev.target !== els.canvas) return;
      stopSpin(true);
      if (wheelModHeld(ev, 'alt') || wheelModHeld(ev, 'meta') || zipZHeld) {
        ev.preventDefault();
        ev.stopPropagation();
        const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1;
        const dy = Math.max(-1600, Math.min(1600, ev.deltaY * unit));
        if (!dy) return;
        const dZm = Math.max(-0.28, Math.min(0.28, -dy * 0.0025));
        const v = stage.R.getView();
        if (!v || !v.q) return;
        const nz = Math.max(0.5, Math.min(3.2, (v.zoom || 1) * Math.exp(dZm)));
        stage.R.setView({ q: v.q, zoom: nz });
        stage.R.render();
        watchView();
        return;
      }
      if (wheelIsPinch(ev) || wheelModHeld(ev, 'ctrl')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (dragPts.size > 0) return;
      const unit = ev.deltaMode === 1 ? 30 : ev.deltaMode === 2 ? 300 : 1;
      const dx = Math.max(-240, Math.min(240, ev.deltaX * unit)), dy = Math.max(-240, Math.min(240, ev.deltaY * unit));
      if (!dx && !dy) return;
      const v = stage.R.getView();
      if (!v || !v.q) return;
      turner.set(v.q);
      turner.turn(-dx * 0.0045, -dy * 0.0045, performance.now());
      stage.R.setView({ q: turner.q });
      watchView();
    }, { capture: true, passive: false });
    return stage;
  }
  // The frames a hand draws when it turns the patch. The steps report theirs as they play (routed through
  // ahead.js requestFrame with the exact rAF timestamp `t`); a turn, a pinch or the wheel is drawn by the
  // stage itself (turning.js, the renderer). While the view is being moved, every animation frame in which
  // it has changed is reported as a frame, and one in which it has not as a frame with nothing to draw. (The
  // frames that are pictures, by the page's pacer: the stage draws in no other.)
  let watchId = 0, watchKey = '', watchStill = 0, watchLive = false;
  const viewKey = () => { try { return JSON.stringify(stage.R.getView()); } catch { return ''; } };
  function watchTick(t) {
    watchId = 0;
    if (!open || !stage) { watchLive = false; return; }
    if (!pictureDue(t)) { watchId = requestBeat(watchTick); return; }
    const k = viewKey();
    if (k !== watchKey) { watchKey = k; watchStill = 0; watchLive = true; if (onFrame && !busy) onFrame(t); }
    else if (watchLive) { watchStill++; if (watchStill <= 2) { if (onStill && !busy) onStill(t); } else { watchLive = false; if (onIdle && !busy) onIdle(); } }
    else watchStill++;
    if (watchStill < 45) watchId = requestBeat(watchTick);
  }
  function watchView() {
    if (!stage || !(onFrame || onIdle)) return;
    watchStill = 0;
    if (!watchId) { if (!watchLive) watchKey = viewKey(); watchId = requestBeat(watchTick); }
  }
  /** Run one animation phase on ahead.js requestFrame(), in the frames that are pictures, passing their exact timestamp `t` to step(u, t). */
  function animatePhase(seconds, step, done) {
    if (!stage || stage.R.reducedMotion || !(seconds > 0)) {
      step(1, NaN);
      if (stage) stage.refresh();
      if (done) done();
      return () => {};
    }
    let t0 = -1, id = 0, stopped = false;
    const durMs = 1000 * seconds;
    const tick = (t) => {
      id = 0;
      if (stopped) return;
      if (!pictureDue(t)) { id = requestFrame(tick); return; }
      if (t0 < 0) t0 = t - 1000 / 60;
      const u = Math.max(0, Math.min(1, (t - t0) / durMs));
      step(u, t);
      stage.refresh();
      if (u < 1) id = requestFrame(tick);
      else if (done) done();
    };
    id = requestFrame(tick);
    return () => { stopped = true; if (id) { cancelFrame(id); id = 0; } };
  }

  /**
   * Keep site 0 aimed toward the viewer when all holes, handles and crosscaps are zipped and cone/cusp marks remain
   * on site 0, so the finished ball does not swing sideways at the last step.
   */
  function aimedLooks(looks, hasCones) {
    if (!hasCones || !looks.length || looks[0].kind !== 'ball') return looks;
    const l = looks[0];
    if (l.rims.size || l.tubes.length || l.caps.length) return looks;
    return [{ ...l, aim: [0] }, ...looks.slice(1)];
  }
  /**
   * The cone points (and cusps) zipped among the first k steps, on the ball that `looks` draws. A cone point is where
   * its seam ended; the tidy picture keeps no seam, so the points stand in a ring about the place where the patch's
   * rim was when they were zipped (site 0 of the ball: the rim stays there while the points are zipped), in the
   * patch's order. They ride the ball: it is turned anew whenever what stands on it changes. Each is a spike in the
   * shape the Surface's own figure gives a cone point, its mark beyond the tip (zipspike.js): his note of Fri 18 Dec
   * 2026, 13:33, "I want the endpoints to be more pointed, like in the original visualization of the shape."
   */
  const coneSite = (looks) => { const slot = slots(looks.length).list[0]; return { slot, site: ballOf(slot, 20, aimedLooks(looks, true)[0]).sites[0].site }; };
  /** A cone point as it stands on that ball: its place, its order (a cusp: without end) and the tint of its tip. */
  const coneAt = (z, { slot, site }) => ({ id: z.id, kind: z.kind, order: z.order, spike: z.kind === 'cusp' ? Infinity : z.order, color: z.color, c: slot.center, R: slot.R, dir: coneDir(site, ring.psi, z.index, z.of), tint: z.tip || 0 });
  function conesFor(k, looks) {
    if (!all || !looks.length || looks[0].kind !== 'ball') return [];
    const pts = [];
    for (let i = 0; i < k && i < all.steps.length; i++) { const z = patch.zips.get(all.steps[i].id); if (z.kind === 'cone' || z.kind === 'cusp') pts.push(z); }
    if (!pts.length) return [];
    const where = coneSite(looks);
    return pts.map((z) => coneAt(z, where));
  }
  /** The spike of a cone point as a part of a scene: where it stands now, and how far it has risen. */
  const spikeOn = (scene, cn, dir = () => cn.dir, grow = () => 1) => addSpike(scene, { c: cn.c, R: cn.R, order: cn.spike, k: ring.k, dir, grow, tint: cn.tint });
  /** The mark of a cone point: beyond its spike's tip. */
  const markOf = (cn, spike, alpha = 1) => ({ id: cn.id, kind: cn.kind, order: cn.order, color: cn.color, p: spike.beyond(), alpha, xray: 0.3 });
  /**
   * Room in a ball's frame for the spikes and the marks beyond them: all the patch's points, as they stand on the ball
   * that `looks` draws, whether zipped yet or not. So a ball of a patch with cone points is framed with that room from
   * its first picture, and no zip of a point moves the eye. The view's strip of keys lies over the foot of the box, so
   * what points down has the room the bare ball has there (zipspike.js, roomFor).
   */
  function withRoom(frame, looks) {
    if (!frame || !points.length || !looks || !looks.length || looks[0].kind !== 'ball') return frame;
    const where = coneSite(looks), slot = where.slot, c = frame.center;
    const need = roomFor(points.map(({ z, far }) => ({ dir: coneDir(where.site, ring.psi, z.index, z.of), far })), slots(1).frame.radius);
    return { center: c, radius: Math.max(frame.radius, Math.hypot(slot.center[0] - c[0], slot.center[1] - c[1], slot.center[2] - c[2]) + need * slot.R) };
  }
  /**
   * The spikes of a step's phase, added to its scene once: those of the points zipped before, as they stand; and, in
   * the phase that zips a point, that point's own. It rises where the two edges meet (the corner of the purse:
   * moves.js) as the purse closes, and goes from there to its place on the ring, so that the tidy picture after the
   * step finds it where the step left it. -> the marks of that scene, read at every frame.
   */
  function spikesOf(ph, prev, z, after) {
    const sc = ph.scene;
    if (!sc.zipSpikes) {
      const live = { u: 0 }, kit = { live, prev: prev.map((cn) => ({ cn, spike: spikeOn(sc, cn) })), own: null };
      if (sc.coneFns.length && after && (z.kind === 'cone' || z.kind === 'cusp')) {
        const cn = coneAt(z, after);
        // (the corner on the purse's rim, from the ball's middle; before the mark is there: the point's place on the ring)
        const meet = () => {
          const m = sc.positions ? sc.coneMarks()[0] : null;
          if (!m || !m.p) return null;
          const v = [m.p[0] - cn.c[0], m.p[1] - cn.c[1], m.p[2] - cn.c[2]], l = Math.hypot(v[0], v[1], v[2]);
          return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : null;
        };
        // (it stands at the corner while the purse closes, and goes to its place over the last two fifths, as the seam's
        //  arrows go: moves.js fades them from 0.7)
        const dir = () => { const from = meet(); return from ? dirBetween(from, cn.dir, smooth((live.u - 0.6) / 0.4)) : cn.dir; };
        const spike = spikeOn(sc, cn, dir, () => smooth((live.u - 0.1) / 0.75));
        kit.own = { cn, spike, alpha: () => smooth(Math.min(1, live.u / 0.25)) };
      }
      sc.zipSpikes = kit;
    }
    const kit = sc.zipSpikes;
    if (!kit.prev.length && !kit.own) return { live: kit.live, marks: null, cones: null };
    return {
      live: kit.live,
      marks: () => {
        const out = kit.prev.map(({ cn, spike }) => markOf(cn, spike));
        if (kit.own) { const a = kit.own.alpha(); if (a > 0.01) out.push(markOf(kit.own.cn, kit.own.spike, a)); }
        return out;
      },
      cones: () => (kit.own ? [...kit.prev, kit.own] : kit.prev),
    };
  }

  /**
   * The pieces as they lie. live.j[s]: how far step s has brought its pieces in (0 apart, 1 in place); live.v: how
   * far the whole has settled into the regular patch. Both are read at every frame, so a motion only changes them.
   * A piece is that page's flat polygon (addCornerPoly) with its word round it (wordLines): its own sides in their
   * colours, and the edge it is zipped by in gray, as the side of the middle that faces it is. No edge is drawn
   * bolder here: which goes to which is plain from where they lie.
   */
  function piecesScene(live) {
    const scene = new Scene(), site = flatSite([0, 0, 0]), size = 0.11, K = 8;
    for (const part of pcs.parts) {
      const corners = () => lay.placed(part.i, live.v, live.j[part.step]), m = part.e + 1;
      const poly = addCornerPoly(scene, { site, corners, K, hub: () => centreOf(corners()) });
      scene.addLines((sc) => {
        const edges = part.edges.map((e, k) => ({ id: e.id, s: e.s, f0: k / m, f1: (k + 1) / m, color: e.s ? colorOf(e.id) : THEME.ink }));
        if (live.j[part.step] < 1) edges.push({ id: 'join' + part.step, s: part.attachS, f0: part.e / m, f1: 1, color: THEME.soft });
        return wordLines(sc, poly.ring, poly.n, edges, { size });
      });
    }
    if (pcs.middle) {
      const n = pcs.parts.length, corners = () => lay.middle(live.v);
      const poly = addCornerPoly(scene, { site, corners, K, hub: () => centreOf(corners()) });
      scene.addLines((sc) => wordLines(sc, poly.ring, poly.n, pcs.parts.filter((p) => live.j[p.step] < 1).map((p) => ({ id: 'join' + p.step, s: -1, f0: p.i / n, f1: (p.i + 1) / n, color: THEME.soft })), { size }));
    }
    return scene;
  }
  /** What stands on the pieces: on each, how the signature writes its feature. Gone once the whole begins to settle. */
  const pieceLabels = (live) => () => {
    if (live.v > 0) return [];
    // (the middle has no name on it: it is the one in the middle, and a triangle of it has no room for the words)
    return pcs.parts.map((part) => { const c = centreOf(lay.placed(part.i, 0, live.j[part.step])); return { p: [c[0], c[1], 0.02], color: [0.5, 0.5, 0.55], size: 1, alpha: 0, shape: 'dot', label: part.sym }; });
  };
  /** The picture while the patch is still in pieces: the first `pos` steps have brought theirs in. */
  function showPieces(reframe) {
    lie = { j: pcs.steps.map((_, s) => (s < pos ? 1 : 0)), v: 0 };
    const live = lie;
    picks = [];
    activeMarks = null; activeCones = null;
    stage.extraMarkers = pieceLabels(live);
    stage.setScene(piecesScene(live), { center: [0, 0, 0], radius: FLAT * lay.extent }, reframe);
    placeMarks();
    panel();
  }

  /** The picture where it stands: a step on its way, or the tidy picture of what is zipped so far: the next pair is drawn bolder. Nothing is named: a pair is two edges of one colour. */
  function show(reframe) {
    if (!stage || !all) return;
    if (part > 0) {
      const row = rowOf(pos), to = phaseAt(row, part);
      if (to) { picks = []; put(row[to.i], to.u, to.u, reframe); panel(); return; }
      place(Math.round(at()));                              // (a step with no motion to show has no way to stop on)
    }
    shown = null;
    if (pos < T) { showPieces(reframe); return; }
    // (a patch whose last zip was an unfolding's motion rests on what that ends on: the Surface's own figure)
    const own = pos > T && pos - T === all.steps.length ? filmOf(pos - T - 1) : null;
    if (own) {
      const rest = own.tidy();
      picks = [];
      activeMarks = null; activeCones = null;
      stage.extraMarkers = null;
      stage.setScene(rest.scene, rest.frame, reframe);
      placeMarks();
      panel();
      return;
    }
    const { state, looks } = all.hist[pos - T];
    const cones = conesFor(pos - T, looks);
    const built = buildScene(state, aimedLooks(looks, cones.length > 0), { colorOf, hot: nextId, n: state.comps.length > 2 ? 30 : 40 });
    picks = built.picks;
    const spikes = cones.map((cn) => spikeOn(built.scene, cn));
    activeMarks = cones.length ? () => cones.map((cn, i) => markOf(cn, spikes[i])) : null;
    activeCones = cones.length ? () => cones.map((cn, i) => ({ cn, spike: spikes[i] })) : null;
    stage.extraMarkers = null;
    const flat = looks.every((l) => l.kind === 'poly');
    stage.setScene(built.scene, flat ? { center: built.frame.center, radius: built.frame.radius * 0.8 } : withRoom(built.frame, looks), reframe);
    placeMarks();
    panel();
  }

  /** The colour of the pair (or, gray, of the join) a key would zip or unzip: a dot at the key's corner. */
  const GRAY = '#8a8a94';
  const setDot = (el, colour) => { if (!el) return; el.hidden = !colour; if (colour) el.style.background = colour; };
  /** The rail's stops: one for each step, in the colour of the pair it zips (gray: the pieces coming together). */
  function ticks() {
    if (!els.ticks) return;
    const n = N();
    let html = '';
    for (let k = 1; k <= n; k++) { const e = k - 1 - T; html += `<i style="left:${((100 * k) / n).toFixed(3)}%;background:${e >= 0 ? patch.zips.get(all.steps[e].id).color : GRAY}"></i>`; }
    els.ticks.innerHTML = html;
  }
  /** What step k does, said as it begins (or while a hand holds it on its way), to be read while it runs. */
  const sayStep = (k) => (k < T ? sayJoin(pcs, k) : sayZip(patch.zips.get(all.steps[k - T].id), k === T, howOf(k - T)));
  /** How zip e is shown, for the words: 'fold' as Unfold shows it, '' as the zipper does. */
  const howOf = (e) => (filmOf(e) ? 'fold' : '');
  /** The thumb, where the zipping is: at the hand while one slides it, and evenly along while a step plays. */
  function rail() {
    if (!els.range) return;
    const n = N();
    if (!held) els.range.value = String(thumbOf(at(), n, busy ? 0 : hold));
    if (els.scrub) els.scrub.style.setProperty('--p', n ? (Number(els.range.value) / n).toFixed(5) : '0');
  }
  let drawn = '';
  function panel() {
    rail();
    const n = N(), mid = part > 0, going = stops() && playing(), key = [pos, mid, n, !!busy, going, stops(), stage ? stage.R.ok : '', name].join();
    if (key !== drawn || !mid) {
      drawn = key;
      // e: how many of the patch's own pairs are zipped (below 0 while it is still in pieces). On its way, a step is
      // the one that the key goes on with. zb: the pair zipped last, for the words.
      const e = pos - T, own = all.steps.length;
      const z = e >= 0 && e < own ? patch.zips.get(all.steps[e].id) : null, zb = mid ? z : e > 0 ? patch.zips.get(all.steps[e - 1].id) : null;
      const joinNext = pos < T, done = pos >= n;
      els.count.textContent = n ? `${pos} of ${n}` : '';
      // (the key: Pause while its play is on; else it zips what is next, and with all of it zipped it begins again.
      //  With the flag off it is a key of single steps, and gray once all is zipped)
      const again = done && stops();
      els.next.disabled = !n || (done && !again);
      els.next.dataset.state = going ? 'pause' : again ? 'again' : 'zip';
      setDot(els.nextDot, going || done ? null : z ? z.color : joinNext ? GRAY : null);
      els.next.title = going ? 'Pause' : again ? 'Zip again' : done ? 'All zipped' : 'Zip';
      if (els.range) {
        els.range.disabled = !n;
        els.range.setAttribute('aria-valuetext', n ? `${pos} of ${n} steps zipped${mid ? ', the next on its way' : ''}` : 'Nothing to zip');
      }
      els.next.setAttribute('aria-label', going ? 'Pause' : !n ? 'Nothing to zip' : again ? 'Zip again: from the pieces' : done ? 'All zipped' : 'Zip ' + (z ? whatOf(z) : whatJoin(pcs, pos)) + (through() && pos + 1 < n ? ', and then the rest' : ''));
      // (a step that the key has just begun says what it does from its first moment, before it has come any way)
      let say;
      if (mid || (busy && busy.dir > 0)) say = sayStep(pos);
      else if (pos < T) say = pos === 0 ? sayPieces(pcs) : sayJoin(pcs, pos - 1);
      else if (e === 0) say = T ? sayJoin(pcs, T - 1) + ' ' + sayStart(patch, true) : sayStart(patch);
      else say = sayZip(zb, e === 1, howOf(e - 1));
      if (pos >= n && n) say += ' ' + (all.done ? sayDone(patch, name) : all.tooBig ? 'What is left makes more holes and handles than this ball has room for.' : '');
      if (stage && !stage.R.ok) say = 'This device does not draw it. ' + say;
      els.cap.textContent = say;
      els.root.dataset.pos = String(pos); els.root.dataset.busy = busy ? '1' : '0'; els.root.dataset.playing = going ? '1' : '0'; els.root.dataset.phase = pos < T ? 'pieces' : 'patch';
    }
    // (the address follows where it rests, and is not written for every place a hand passes)
    if (!held) onChange();
  }

  /** The phases of a step, worked out once. */
  function capture(s) {
    if (!s) return [];
    if (!capturedPhases.has(s)) capturedPhases.set(s, phasesOf(s, colorOf, patch ? patch.zips.get(s.id) : null));
    return capturedPhases.get(s);
  }

  function cancelPreCapture() {
    if (preCapTimer) { clearTimeout(preCapTimer); preCapTimer = 0; }
  }
  function schedulePreCapture() {
    cancelPreCapture();
    if (!open || !all || !stage || !stage.R.ok || stage.R.reducedMotion) return;
    const idx = pos < T ? 0 : pos - T;
    const s = idx >= 0 && idx < all.steps.length ? all.steps[idx] : null;
    if (!s || capturedPhases.has(s) || filmOf(idx)) return;         // (an unfolding's motion is not the zipper's to work out)
    const snapAll = all;
    preCapTimer = setTimeout(() => {
      preCapTimer = 0;
      if (!open || all !== snapAll || busy) return;
      capture(s);
    }, 16);
  }

  /**
   * What step k shows on its way, as a row of phases: [{ scene, marks, seconds, rest, set(u), frame | radius(u) }].
   * The pieces come together first (one scene, its shape read from how they lie at every frame), then each zip has
   * the phases of moves.js. A phase draws any moment u of itself, in any order: a play runs through them, and the
   * hand on the rail stops wherever it likes.
   */
  let rows = new Map(), shown = null, lie = null;
  function rowOf(k) {
    // (a zip that plays an unfolding's motion has that film's own row, asked for each time: the flag may change live)
    const film = k >= T ? filmOf(k - T) : null;
    if (film) return film.row;
    if (!rows.has(k)) rows.set(k, k < T ? joinRow(k) : zipRow(k - T));
    return rows.get(k);
  }
  function zipRow(e) {
    const s = all.steps[e], z = patch.zips.get(s.id), prev = conesFor(e, s.looks0);
    const after = s.looksAfter && s.looksAfter.length && s.looksAfter[0].kind === 'ball' ? coneSite(s.looksAfter) : null;
    return capture(s).map((ph) => {
      const kit = ph.scene ? spikesOf(ph, prev, z, after) : null;
      return {
        scene: ph.scene,
        frame: withRoom(ph.frame, after ? s.looksAfter : s.looks0),
        marks: null,
        coneMarks: kit ? kit.marks : null,
        cones: kit ? kit.cones : null,
        seconds: ph.seconds,
        rest: !ph.scene,
        set: kit ? (u) => { kit.live.u = u; ph.step(u); } : ph.step,
      };
    });
  }
  /** Piece-assembly before the zips: a group joins the middle, and after the last of them the whole settles into the regular patch. */
  function joinRow(k) {
    const apart = FLAT * lay.extent, live = { j: pcs.steps.map((_, s) => (s < k ? 1 : 0)), v: 0 };
    const scene = piecesScene(live), marks = pieceLabels(live);
    const row = [{ scene, live, marks, seconds: 0.9, radius: () => apart, set: (u) => { live.j[k] = smooth(u); live.v = 0; } }];
    if (k === T - 1) row.push({ scene, live, marks, seconds: 0.8, radius: (u) => apart + (FLAT - apart) * smooth(u), set: (u) => { live.j[k] = 1; live.v = smooth(u); } });
    return row;
  }
  /** Phase ph at its moment u, on the stage. toward: the moment the camera's frame goes to (a play's: the phase's end). */
  function put(ph, u, toward = u, cut = false) {
    ph.set(u);
    if (ph.live) lie = ph.live;
    activeMarks = ph.coneMarks || null;
    activeCones = ph.cones || null;
    const frame = ph.radius ? { center: [0, 0, 0], radius: ph.radius(toward) } : ph.frame;
    if (cut || !shown || shown.scene !== ph.scene) { stage.extraMarkers = ph.marks; stage.setScene(ph.scene, frame, cut); }
    else { if (ph.radius) stage.R.setFrame(frame, false); stage.refresh(); }
    placeMarks();
    shown = ph;
  }

  /**
   * Play step k from `from` (0 undone .. 1 done) to its end (dir +1) or back to its beginning (-1, the zip run
   * backwards), and land there. The thumb goes along, and a hand on the rail takes over from where it is.
   */
  function play(k, dir, from) {
    stopSpin(false);
    const land = () => { pos = dir > 0 ? k + 1 : k; part = 0; show(false); schedulePreCapture(); };
    const row = stage.R.ok && !stage.R.reducedMotion ? rowOf(k) : [], begin = phaseAt(row, from);
    if (!begin) { land(); goOn(false); return; }
    plays++;
    let { i, u: u0 } = begin, stop = null, over = false;
    const quit = () => { if (over) return false; over = true; if (stop) stop(); busy = null; if (onIdle) onIdle(); return true; };
    const next = () => {
      if (over) return;
      if (i < 0 || i >= row.length) { const rested = dir > 0 && row.length > 0 && !!row[row.length - 1].rest; quit(); land(); goOn(rested); return; }
      const here = i, ph = row[here], a = u0, b = dir > 0 ? 1 : 0;
      i += dir; u0 = 1 - b;
      // (the moment the finished picture is left to be looked at: not on the way back)
      if (ph.rest) { if (dir < 0) next(); else stop = animatePhase(ph.seconds, (x, t) => { if (onFrame && Number.isFinite(t)) onFrame(t); }, next); return; }
      put(ph, a, b);
      stop = animatePhase(ph.seconds * Math.abs(b - a) * (dir > 0 ? 1 : 0.85), (x, t) => {
        const u = a + (b - a) * x;
        ph.set(u);
        pos = k; part = partAt(row, here, u);
        rail();
        if (onFrame && Number.isFinite(t)) onFrame(t);
      }, next);
    };
    busy = { dir, finish() { if (quit()) land(); }, halt() { if (quit()) place(at()); } };
    els.root.dataset.busy = '1';
    next();
  }
  /** Whatever is in motion lands at once, and the key's play is over. */
  const settle = () => { const was = auto; stopAuto(); if (busy) busy.finish(); else if (was && open && all) panel(); };

  // ---- the key's play: step after step, a rest between
  /** Does a press of the key stop a play that is on (the flag on), or is it a key of single steps (off)? */
  const stops = () => !!flag('zip.through');
  /** Does one press play all that is left? Not where nothing moves: there a press is a step. */
  const through = () => stops() && !!stage && stage.R.ok && !stage.R.reducedMotion;
  /** Is a play on: a step in motion, or the rest before the next of the key's? */
  const playing = () => auto || !!busy;
  function stopAuto() { auto = false; if (restTimer) { clearTimeout(restTimer); restTimer = 0; } }
  /** A step of the key's play has landed: the next one after a moment, until none is left. rested: the step's own motion ended in a rest. */
  function goOn(rested) {
    if (!auto) return;
    if (!open || at() >= N()) { stopAuto(); panel(); return; }
    restTimer = setTimeout(() => { restTimer = 0; if (open && auto) step(1); else stopAuto(); }, rested ? 0 : STEP_REST_MS);
  }
  /** The key: plays what is left; with a play on, stops it where it is; with all of it zipped, begins again from the pieces. */
  function toggle() {
    if (!open || !all || !N()) return;
    if (!stops()) { go(1); return; }                          // (the flag off: one step a press, and a step on its way lands first)
    if (playing()) { pause(); return; }
    stopSpin(false);
    cancelPreCapture();
    letGo();
    auto = through();
    if (at() >= N()) {
      // (from the end: the pieces again, at once, and on from there after the moment it takes to see them)
      if (auto) restTimer = setTimeout(() => { restTimer = 0; if (open && auto) step(1); else stopAuto(); }, STEP_REST_MS);
      place(0); show(true);
      return;
    }
    step(1);
  }
  /** The play stops where it is: a step on its way stays as far as it has come. */
  function pause() {
    if (!open || !all) return;
    stopAuto();
    if (busy) busy.halt();
    panel();
    schedulePreCapture();
  }

  // ---- the hand on the rail: a finger, a pencil or the mouse on the strip, or two fingers on a trackpad over it
  let held = false, hold = holdOf(0), want = null, handRaf = 0, handStill = 0, handLive = false;
  /** How much of the rail holds a whole step: a few px, whatever the rail's length and the number of steps. */
  const measure = () => { if (els.scrub) hold = holdOf(railTrack(els.scrub) / Math.max(1, N())); };
  /** The hand has come down: what plays stops where it is, and the thumb stands exactly there. */
  function grab() {
    if (!open || !all || held) return;
    stopSpin(false);
    cancelPreCapture();
    stopAuto();
    if (busy) busy.halt();
    measure();
    rail();
    held = true;
  }
  /** One picture a frame, in the frames that are pictures by the page's pacer, for the last place the hand asked for. */
  function handTick(t) {
    handRaf = 0;
    if (!open || !stage) { handLive = false; return; }
    if (!pictureDue(t)) { handRaf = requestFrame(handTick); return; }
    if (want !== null) { handTo(); handStill = 0; handLive = true; if (onFrame) onFrame(t); }
    else if (handLive && ++handStill <= 2) { if (onStill) onStill(t); }
    else { if (handLive && onIdle) onIdle(); handLive = false; return; }
    handRaf = requestFrame(handTick);
  }
  function handTo() {
    const x = zipAt(want, N(), hold);
    want = null;
    if (Math.abs(x - at()) < 1e-6) { rail(); return; }
    place(x);
    show(false);
  }
  function handMoved() {
    if (!open || !all) return;
    if (!held) grab();
    want = Number(els.range.value);
    rail();
    if (!handRaf) handRaf = requestFrame(handTick);
  }
  /** The hand is gone: the thumb settles on what is shown, and the address says it. */
  function letGo() {
    if (want !== null) handTo();
    if (!held) return;
    held = false;
    if (open && all) { panel(); schedulePreCapture(); }
  }

  /**
   * One step forward (+1) or back (-1): an arrow of the keyboard, or the key with the flag off. A step still in
   * motion the same way lands first; one going the other way is turned round. The key's play is over.
   */
  function go(dir) {
    if (!open || !all) return;
    stopAuto();
    step(dir);
  }
  function step(dir) {
    if (!open || !all) return;
    stopSpin(false);
    cancelPreCapture();
    letGo();
    if (busy) { if (busy.dir === dir) busy.finish(); else busy.halt(); cancelPreCapture(); }
    const x = at();
    if (dir > 0 ? x >= N() : x <= 0) { if (auto) { stopAuto(); panel(); } return; }
    const k = dir > 0 ? Math.floor(x) : Math.ceil(x) - 1;
    if (dir > 0) els.cap.textContent = sayStep(k);
    play(k, dir, x - k);
    panel();
  }
  /** Straight to x steps done (part of the next one too), with no motion. */
  function to(x) {
    if (!all) return;
    stopSpin(false);
    cancelPreCapture();
    letGo();
    settle();
    place(x);
    if (open) { show(true); schedulePreCapture(); }
  }

  els.next.addEventListener('click', toggle);
  // (the rail: dragged, pressed, or slid with two fingers over the strip, to any place on the way, and the picture
  //  with it; the arrows step with the motion, below)
  if (els.range) {
    if (els.scrub) {
      els.scrub.addEventListener('pointerdown', (ev) => { if (ev.pointerType !== 'mouse' || ev.button === 0) grab(); });      // (before the rail's own hand reads the thumb)
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) els.scrub.addEventListener(type, () => letGo());
      wheelSlide(els.range, { over: els.nav || els.scrub, track: () => railTrack(els.scrub), onStart: grab });
    }
    enhanceRange(els.range);
    els.range.addEventListener('input', handMoved);
    els.range.addEventListener('change', letGo);
  }
  els.root.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    // (Space and Enter on a key are that key's own; elsewhere in the view they are the strip's key: play, or pause.
    //  The arrows go a step at a time, on and back)
    const own = !!(t && typeof t.closest === 'function' && t.closest('button, a'));
    if ((ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space' || ev.key === 'Enter') && !own) { if (!ev.repeat) toggle(); ev.preventDefault(); ev.stopPropagation(); }
    else if (ev.key === 'ArrowRight') { go(1); ev.preventDefault(); ev.stopPropagation(); }
    else if (ev.key === 'ArrowLeft') { go(-1); ev.preventDefault(); ev.stopPropagation(); }
    else if (ev.key === 'Home') { to(0); ev.preventDefault(); ev.stopPropagation(); }
    else if (ev.key === 'End') { to(N()); ev.preventDefault(); ev.stopPropagation(); }
    else if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && stage) {
      stopSpin(false);
      const v = stage.R.getView();
      if (v && v.q) {
        turner.set(v.q);
        turner.turn(0, ev.key === 'ArrowUp' ? 0.09 : -0.09, performance.now());
        stage.R.setView({ q: turner.q }, 'cut');
        stage.R.render();
        watchView();
        ev.preventDefault(); ev.stopPropagation();
      }
    }
    else if ((ev.key === '+' || ev.key === '=' || ev.key === '-' || ev.key === '_' || ev.key === '0') && stage) {
      stopSpin(false);
      const v = stage.R.getView();
      if (v && v.q) {
        const nz = ev.key === '0' ? 1 : Math.max(0.5, Math.min(3.2, (v.zoom || 1) * (ev.key === '+' || ev.key === '=' ? 1.2 : 1 / 1.2)));
        stage.R.setView({ q: v.q, zoom: nz }, 'cut');
        stage.R.render();
        watchView();
        ev.preventDefault(); ev.stopPropagation();
      }
    }
    else if (ev.key === 'Escape') { api.close(); ev.preventDefault(); ev.stopPropagation(); }
  }, true);

  const api = {
    /**
     * Open on a patch (zipword.js patchOf). name: the surface in words, said when nothing is left to zip;
     * at: how many steps are already done (2.4: and the third has come so far); from: the element to give the
     * keyboard back to on close. It opens standing still: the key plays it.
     */
    open(p, { name: nm = '', at: from0 = 0, from = null } = {}) {
      const was = open;
      stopAuto();
      if (busy) busy.halt();                                 // (a step of the patch before this one: it ends where it is)
      patch = p; name = nm; back = from;
      for (const z of patch.zips.values()) z.rgb = rgbOf(z.color);
      // (the cone points: their ring; a tint for each colour of theirs, 4 and up, sixteen at the most; and each with
      //  how far out its mark stands. A mark is some 12 px across: a twentieth of the ball's radius on his smallest screen.)
      ring = coneRing(patch); tips = []; points = [];
      { const seen = new Map();
        for (const z of patch.zips.values()) {
          if (z.kind !== 'cone' && z.kind !== 'cusp') continue;
          if (!seen.has(z.color) && tips.length < 16) { seen.set(z.color, tips.length); tips.push(z.rgb); }
          z.tip = seen.has(z.color) ? 4 + seen.get(z.color) : 0;
          points.push({ z, far: 1 + spikeDims(z.kind === 'cusp' ? Infinity : z.order, 1, ring.k).h + MARK_BEYOND + 0.06 });
        } }
      all = stepsOf(patch);
      pcs = piecesOf(patch); lay = pcs ? layoutOf(pcs, 1) : null; T = pcs ? pcs.steps.length : 0;
      rows = new Map(); shown = null; held = false; want = null; drawn = '';
      place(from0);
      if (endFade) { endFade(); endFade = null; }
      els.root.hidden = false; open = true; closing = false;
      delete els.root.dataset.closing;
      if (els.host) els.host.dataset.guest = 'zip';
      if (els.bar) els.bar.dataset.guest = 'zip';          // (the scissors are put away while it is open, as under Unfold)
      if (els.key) els.key.setAttribute('aria-pressed', 'true');
      ensureStage();
      stopSpin(false);
      dragPts.clear(); dragTrail = [];
      syncTheme();
      stage.R.resize();
      stage.R.setView({ az: 0, el: 55, zoom: 1 }, 'cut');
      { const v0 = stage.R.getView(); if (v0 && v0.q) turner.set(v0.q); }
      if (els.range) els.range.max = String(Math.max(1, N()));
      measure();
      ticks();
      show(true);
      schedulePreCapture();
      // (the Surface's own figure gives way to the patch: not at a stroke)
      const under = (els.under || []).filter(Boolean);
      if (was) fade([{ els: under, from: 0, to: 0 }], 0);
      else endFade = fade([{ els: [els.stageEl], from: 0, to: 1 }, { els: under, from: 1, to: 0 }], stage.R.reducedMotion ? 0 : SWAP_MS, () => { endFade = null; });
      try { els.next.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ }
    },
    /** Shut. focus: give the keyboard back to the key that opened it; now: with no fade (another view takes the box). */
    close({ focus = true, now = false } = {}) {
      if (!open) return;
      stopSpin(false);
      dragPts.clear(); dragTrail = [];
      cancelPreCapture();
      letGo();
      settle();
      if (handRaf) { cancelFrame(handRaf); handRaf = 0; } handLive = false;
      if (watchId) { cancelAnimationFrame(watchId); watchId = 0; watchLive = false; }
      if (stage) stage.stopAll();
      if (onIdle) onIdle();
      zipZHeld = false;
      open = false;
      if (els.host && els.host.dataset.guest === 'zip') delete els.host.dataset.guest;
      if (els.bar && els.bar.dataset.guest === 'zip') delete els.bar.dataset.guest;
      if (els.key) els.key.setAttribute('aria-pressed', 'false');
      // (the Surface's figure comes back as the patch goes; the strip goes at once)
      if (endFade) { endFade(); endFade = null; }
      const under = (els.under || []).filter(Boolean), shut = () => { endFade = null; closing = false; if (open) return; activeMarks = null; activeCones = null; placeMarks(); els.root.hidden = true; delete els.root.dataset.closing; if (els.stageEl) els.stageEl.style.opacity = ''; };
      closing = true;
      els.root.dataset.closing = '1';
      endFade = fade([{ els: [els.stageEl], from: 1, to: 0 }, { els: under, from: 0, to: 1 }], now || !stage || stage.R.reducedMotion ? 0 : SWAP_MS, shut);
      onChange();
      if (focus && back && typeof back.focus === 'function') { try { back.focus({ preventScroll: true }); } catch { /* no matter */ } }
    },
    isOpen: () => open,
    /** How many steps are done, and how far the next one has come, to a thousandth (the address says it). */
    pos: () => Math.round(1000 * at()) / 1000,
    go, to, settle, toggle, pause,
    /** The key's play, from where it stands (from the pieces, where all is zipped). Nothing where it is on already. */
    play() { if (!playing()) toggle(); },
    /** The eye as the view opens with it (the Surface's target key, while this view is up). */
    resetView() { if (!open || !stage) return; stopSpin(true); stage.R.setView({ az: 0, el: 55, zoom: 1 }, 'cut'); const v0 = stage.R.getView(); if (v0 && v0.q) turner.set(v0.q); stage.R.render(); watchView(); },
    /** The page turned to night or to day. */
    theme() { syncTheme(); if (open && !busy) show(false); },
    getGpuMetrics() { return stage?.R?.getGpuMetrics?.(); },
    /** The renderer's word on the frame it shows, or is about to draw: was it exposed, with how many moments, how far apart (render3d.js, R.blurInfo). */
    blurInfo() { return stage && stage.R && typeof stage.R.blurInfo === 'function' ? stage.R.blurInfo() : null; },
    /**
     * For the checks: where it stands and what it shows. pre: how many of the steps put the pieces together;
     * pieces: how many pieces the patch opens in; apart: how many of them are not yet in place; names: what
     * stands on them now (the renderer keeps a label it no longer shows, hidden); shapes: each piece's corners on the screen, as they lie now (css px in the canvas).
     */
    state: () => ({ open, pos: at(), part, held, steps: N(), pre: T, phase: !all ? '' : pos < T ? 'pieces' : 'patch', pieces: pcs ? pcs.N + (pcs.middle ? 1 : 0) : 0, apart: pcs && pos < T ? pcs.parts.filter((p) => p.step >= pos).length : 0, pieceWords: pcs ? pcs.words.slice() : [], lie: pcs && lie && pos < T ? { j: lie.j.slice(), v: lie.v } : null, names: els.labels ? [...els.labels.children].filter((x) => x.style.display !== 'none').map((x) => x.textContent).filter(Boolean) : [],
      shapes: pcs && stage && lie && pos < T && !busy ? [...pcs.parts.map((p) => lay.placed(p.i, lie.v, lie.j[p.step])), ...(pcs.middle ? [lay.middle(lie.v)] : [])].map((pts) => pts.map((q) => { const s = stage.R.project([q[0], q[1], 0]); return [Math.round(s[0]), Math.round(s[1])]; })) : [],
      busy: !!busy, auto, resting: !!restTimer, through: through(), next: els.next.dataset.state || '', plays, done: !!(all && all.done && pos >= N()), tooBig: !!(all && all.tooBig), word: patch ? patch.words[0] : '', order: patch ? patch.order.slice() : [], kinds: all ? all.steps.map((s) => s.info.kind) : [], motions: all ? all.steps.map((_, e) => (filmOf(e) ? 'unfold' : 'zip')) : [],
      // (the red line where the sheet on the stage passes through itself, as Unfold's state has it: read only when asked for)
      get cross() { return crossShown(stage && stage.scene ? stage.scene.lines() : []); }, counts: all ? all.counts : [], looks: all && pos >= T ? all.hist[pos - T].looks.map((l) => l.kind) : [], picks: picks.length, drawn: !!(stage && stage.R.ok), zoom: stage && stage.R.getView ? stage.R.getView().zoom : 1, cap: els.cap.textContent,
      count: els.count ? els.count.textContent : '', rail: els.range ? { max: Number(els.range.max), value: Number(els.range.value), text: els.range.getAttribute('aria-valuetext') || '' } : null,
      ticks: els.ticks ? [...els.ticks.children].map((i) => i.style.background) : [], nextDot: els.nextDot && !els.nextDot.hidden ? els.nextDot.style.background : '',
      closing: els.root.dataset.closing === '1', spinning: spin.active(), q: stage && stage.R.getView ? stage.R.getView().q : null,
      // (blur: the shutter's word on the frame shown; frames, moments: the renderer's count of frames and the last one's moments)
      blur: stage && stage.R && typeof stage.R.blurInfo === 'function' ? stage.R.blurInfo() : null, frames: stage && stage.R && stage.R.stats ? stage.R.stats.frames : 0, moments: stage && stage.R && stage.R.stats ? stage.R.stats.moments || 0 : 0,
      // (ball: the first ball of the picture, where its middle stands in the canvas and how wide its round is there, css px;
      //  null while the patch is still flat. For the checks that look at the ball's own light, beside its spikes.)
      get ball() {
        const looks = all && stage && stage.R.project && pos >= T ? all.hist[Math.min(pos - T, all.hist.length - 1)].looks : null;
        if (!looks || !looks.length || looks[0].kind !== 'ball') return null;
        const slot = slots(looks.length).list[0], c = slot.center, o = stage.R.project(c);
        if (!o || !o[2]) return null;
        let r = 0;
        for (const e of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const q = stage.R.project([c[0] + slot.R * e[0], c[1] + slot.R * e[1], c[2] + slot.R * e[2]]); if (q && q[2]) r = Math.max(r, Math.hypot(q[0] - o[0], q[1] - o[1])); }
        return { c: [Math.round(10 * o[0]) / 10, Math.round(10 * o[1]) / 10], r: Math.round(10 * r) / 10 };
      },
      // (cones: the spikes of the cone points on the stage now: where each one's foot and tip stand in the canvas, css px,
      //  how high it has risen, in ball radii, and how wide its foot is, as an angle of the ball. Worked out when asked for.)
      get cones() {
        if (!stage || !activeCones || !stage.R.project) return [];
        const at = (p) => { const s = stage.R.project(p); return s && s[2] ? [Math.round(10 * s[0]) / 10, Math.round(10 * s[1]) / 10] : null; };
        return activeCones().map(({ cn, spike }) => { const f = spike.foot(), q = spike.tip(); return { id: cn.id, kind: cn.kind, order: cn.order, foot: at(f), tip: at(q), height: Math.hypot(q[0] - f[0], q[1] - f[1], q[2] - f[2]) / cn.R, wide: spike.dims.th0 }; });
      },
      marks: els.canvas ? markEls.filter((el) => el._c && el._c.vis).map((el) => { const r = el.getBoundingClientRect(), c = els.canvas.getBoundingClientRect(); return { id: el.dataset.id || '', kind: el.dataset.kind || '', order: Number(el.dataset.order), alpha: el.style.opacity === '' ? 1 : Number(el.style.opacity), x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top, fill: el.firstChild ? el.firstChild.style.fill : '' }; }) : [] }),
  };
  return api;
}
