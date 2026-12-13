// zipview.js — Interactive "Zip it up" patch-assembly player inside the Surface stage using Classification of Surfaces.

import { fromWords, zip, zips, isDone, countsOf } from './vendor/zipper/zipper/engine.js';
import { buildScene, nextLooks, polyLook, rimKeys, makeNeighbours, fits, ballOf, slots } from './vendor/zipper/zipper/view.js';
import { playZip } from './vendor/zipper/zipper/moves.js';
import { createStage } from './vendor/zipper/stage.js';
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
import { createHelp, fade } from './guesthelp.js';
import { createTurner, createSpinStepper, flingVelocity, SPIN_TAU, SPIN_TURN, SPIN_CATCH, qmul, qunit } from './turn.js';
import { stampOf } from './release.js';
import { watchModifiers, wheelIsPinch, wheelModHeld } from './wheel-route.js';
import { getApi } from './api.js';

// The page's shutter in frames (orbiflow.motion.set({ shutter }); 0: off, as a measuring tool's sharp pass asks): the
// renderer's exposure of a turn follows it (render3d.js, "The shutter"). Where no page answers, it is on.
const pageShutter = () => {
  try { const m = getApi().motion, v = m && typeof m.get === 'function' ? m.get().shutter : undefined; return Number.isFinite(v) ? v : true; } catch (e) { return true; }
};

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
 * createZipView(els, opts) -> { open, close, isOpen, pos, go, to, settle, resetView, theme, state }
 *   els    { root, host, stageEl, canvas, labels, cap, back, next, backDot, nextDot, scrub, range, ticks, count,
 *            help, pop, more, key, under }
 *          root: the layer in the Surface's box; host: the box; stageEl: what holds the canvas and its labels;
 *          key: the key on the Surface that opens and shuts the view; under: the Surface's own canvas and labels,
 *          which give way while the view is up
 *   opts   { isDark(), onChange(), onFrame(at), onStill(at), onIdle() }: is the page dark now; something of the view changed; and the
 *          hooks of the page's counter of frames: a frame of motion was drawn at the frame time `at`, the frame clock came
 *          and nothing had moved, the motion is over
 */
export function createZipView(els, { isDark = () => false, onChange = () => {}, onFrame = null, onStill = null, onIdle = null } = {}) {
  let stage = null, patch = null, all = null, pos = 0, busy = null, open = false, picks = [], name = '', back = null, plays = 0, zipZHeld = false, help = null, endFade = null;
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
  const colorOf = (id) => { const z = patch && patch.zips.get(id); return z ? z.rgb : [0.4, 0.4, 0.45]; };
  const nextId = () => (all && pos >= T && pos - T < all.steps.length ? all.steps[pos - T].id : null);
  // (the frame of one flat patch of radius 1: view.js's slot for one piece, and the 0.8 it has for flat pictures)
  const FLAT = slots(1).frame.radius * 0.8;

  function syncTheme() {
    if (!stage) return;
    setDark(!!isDark());
    stage.R.setStyle({ front: THEME.front, back: THEME.back, opacity: THEME.opacity, background: null });
  }
  function ensureStage() {
    if (stage) return stage;
    stage = createStage(els.canvas, els.labels);
    // (a turn or a zoom of the patch by hand is exposed over each frame's step, while the page's shutter is on; a
    //  key's whole step and the first view are jumps, drawn sharp; a step of the zipping changes the shape, and is
    //  drawn sharp too: render3d.js, "The shutter")
    if (stage.R && typeof stage.R.setShutter === 'function') stage.R.setShutter(pageShutter);
    if (stage.R && typeof stage.R.setTurn === 'function') stage.R.setTurn(pictureDue);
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
   * The points zipped among the first k steps, as dots on the ball that `looks` draws. A cone point is where its
   * seam ended; the tidy picture keeps no seam, so the dots stand in a ring round the place where the patch's rim
   * was when they were zipped (site 0 of the ball: the rim stays there while the points are zipped), in the patch's
   * order. They ride the ball: it is turned anew whenever what stands on it changes.
   */
  function dotsFor(k, looks) {
    if (!all || !looks.length || looks[0].kind !== 'ball') return [];
    const pts = [];
    for (let i = 0; i < k && i < all.steps.length; i++) { const z = patch.zips.get(all.steps[i].id); if (z.kind === 'cone' || z.kind === 'cusp') pts.push(z); }
    if (!pts.length) return [];
    const slot = slots(looks.length).list[0], site = ballOf(slot, 20, looks[0]).sites[0].site, rho = 0.55 * slot.R;
    return pts.map((z) => { const phi = Math.PI / 2 + (2 * Math.PI * z.index) / Math.max(1, z.of); return { p: site.point(rho * Math.cos(phi), rho * Math.sin(phi), 0.012 * slot.R), color: z.rgb, size: 9, alpha: 1, xray: 0.3, shape: 'dot' }; });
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
    const live = { j: pcs.steps.map((_, s) => (s < pos ? 1 : 0)), v: 0 };
    picks = [];
    stage.extraMarkers = pieceLabels(live);
    stage.setScene(piecesScene(live), { center: [0, 0, 0], radius: FLAT * lay.extent }, reframe);
    panel();
  }

  /** The tidy picture of what is zipped so far: the next pair is drawn bolder. Nothing is named: a pair is two edges of one colour. */
  function show(reframe) {
    if (!stage || !all) return;
    if (pos < T) { showPieces(reframe); return; }
    const { state, looks } = all.hist[pos - T];
    const built = buildScene(state, looks, { colorOf, hot: nextId, n: state.comps.length > 2 ? 30 : 40 });
    picks = built.picks;
    const dots = dotsFor(pos - T, looks);
    stage.extraMarkers = dots.length ? () => dots : null;
    const flat = looks.every((l) => l.kind === 'poly');
    stage.setScene(built.scene, flat ? { center: built.frame.center, radius: built.frame.radius * 0.8 } : built.frame, reframe);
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
  function panel() {
    // e: how many of the patch's own pairs are zipped (below 0 while it is still in pieces)
    const n = N(), e = pos - T, own = all.steps.length;
    const z = e >= 0 && e < own ? patch.zips.get(all.steps[e].id) : null, zb = e > 0 ? patch.zips.get(all.steps[e - 1].id) : null;
    const joinNext = pos < T, joinBack = pos > 0 && pos <= T;
    els.count.textContent = n ? `${pos} of ${n}` : '';
    els.back.disabled = pos <= 0; els.next.disabled = pos >= n;
    setDot(els.backDot, zb ? zb.color : joinBack ? GRAY : null);
    setDot(els.nextDot, z ? z.color : joinNext ? GRAY : null);
    els.back.title = pos > 0 ? 'Unzip' : 'Nothing is zipped'; els.next.title = pos < n ? 'Zip' : 'All zipped';
    if (els.range) {
      els.range.max = String(Math.max(1, n)); els.range.value = String(pos); els.range.disabled = !n;
      els.range.setAttribute('aria-valuetext', n ? `${pos} of ${n} steps zipped` : 'Nothing to zip');
      if (els.scrub) els.scrub.style.setProperty('--p', n ? (pos / n).toFixed(5) : '0');
    }
    els.back.setAttribute('aria-label', zb ? 'Back: unzip ' + whatOf(zb) : joinBack ? 'Back: unzip ' + whatJoin(pcs, pos - 1) : 'Back');
    els.next.setAttribute('aria-label', z ? 'Forward: zip ' + whatOf(z) : joinNext ? 'Forward: zip ' + whatJoin(pcs, pos) : 'All zipped');
    let say;
    if (pos < T) say = pos === 0 ? sayPieces(pcs) : sayJoin(pcs, pos - 1);
    else if (e === 0) say = T ? sayJoin(pcs, T - 1) + ' ' + sayStart(patch, true) : sayStart(patch);
    else say = sayZip(zb, e === 1);
    if (pos >= n && n) say += ' ' + (all.done ? sayDone(patch, name) : all.tooBig ? 'What is left makes more holes and handles than this ball has room for.' : '');
    if (stage && !stage.R.ok) say = 'This device does not draw it. ' + say;
    els.cap.textContent = say;
    els.root.dataset.pos = String(pos); els.root.dataset.busy = busy ? '1' : '0'; els.root.dataset.phase = pos < T ? 'pieces' : 'patch';
    onChange();
  }

  /** The phases of a step, taken from moves.js on a stage that draws nothing. [{ scene, frame, seconds, step(u) }] */
  function capture(s) {
    if (!s) return [];
    const cached = capturedPhases.get(s);
    if (cached) return cached;
    const phases = [];
    let cur = null;
    const quiet = {
      R: { reducedMotion: false },
      setScene(scene, frame) { cur = { scene, frame }; },
      refresh() {},
      animate(seconds, step, done) { phases.push({ scene: cur ? cur.scene : null, frame: cur ? cur.frame : null, seconds, step }); cur = null; done(); return () => {}; },
    };
    try { playZip({ stage: quiet, before: s.before, looks: s.looks0, after: s.after, looksAfter: s.looksAfter, info: s.info, id: s.id, colorOf, done: () => {} }); } catch (e) { return []; }
    capturedPhases.set(s, phases);
    return phases;
  }

  function cancelPreCapture() {
    if (preCapTimer) { clearTimeout(preCapTimer); preCapTimer = 0; }
  }
  function schedulePreCapture() {
    cancelPreCapture();
    if (!open || !all || !stage || !stage.R.ok || stage.R.reducedMotion) return;
    const idx = pos < T ? 0 : pos - T;
    const s = idx >= 0 && idx < all.steps.length ? all.steps[idx] : null;
    if (!s || capturedPhases.has(s)) return;
    const snapAll = all;
    preCapTimer = setTimeout(() => {
      preCapTimer = 0;
      if (!open || all !== snapAll || busy) return;
      capture(s);
    }, 16);
  }

  function runPhases(phases, dir, stepPhase, land) {
    let i = dir > 0 ? 0 : phases.length - 1, stop = null, over = false;
    const run = () => {
      if (over) return;
      if (i < 0 || i >= phases.length) { over = true; busy = null; if (onIdle) onIdle(); land(); return; }
      const ph = phases[i]; i += dir;
      stop = stepPhase(ph, run);
    };
    busy = { finish() { if (over) return; over = true; if (stop) stop(); busy = null; if (onIdle) onIdle(); land(); } };
    els.root.dataset.busy = '1';
    run();
  }

  /** Play a step's motion: dir +1 the zip, -1 the zip run backwards. land() when it is over, or cut short. */
  function play(s, dir, land) {
    stopSpin(false);
    const phases = stage.R.ok && !stage.R.reducedMotion ? capture(s) : [];
    if (!phases.length) { land(); return; }
    plays++;
    const dots = dotsFor(all.steps.indexOf(s), s.looks0);
    stage.extraMarkers = dots.length ? () => dots : null;
    runPhases(phases, dir, (ph, run) => {
      if (!ph.scene && dir < 0) { run(); return null; }
      if (ph.scene) { ph.step(dir > 0 ? 0 : 1); stage.setScene(ph.scene, ph.frame, false); }
      return animatePhase(ph.seconds * (dir > 0 ? 1 : 0.85), (u, t) => { ph.step(dir > 0 ? u : 1 - u); if (onFrame && Number.isFinite(t)) onFrame(t); }, run);
    }, land);
  }
  /** Piece-assembly animation before zipping (dir +1 joins a group to the middle; -1 reverses). */
  function playPre(k, dir, land) {
    stopSpin(false);
    if (!stage.R.ok || stage.R.reducedMotion) { land(); return; }
    plays++;
    const last = k === T - 1, apart = FLAT * lay.extent;
    const live = { j: pcs.steps.map((_, s) => (s < k ? 1 : 0)), v: 0 };
    const phases = [{ seconds: 0.9, set: (u) => { live.j[k] = smooth(u); } }];
    if (last) phases.push({ seconds: 0.8, set: (u) => { live.v = smooth(u); }, radius: [apart, FLAT] });
    if (dir < 0) { live.j[k] = 1; if (last) live.v = 1; }
    stage.extraMarkers = pieceLabels(live);
    stage.setScene(piecesScene(live), { center: [0, 0, 0], radius: dir < 0 && last ? FLAT : apart }, false);
    runPhases(phases, dir, (ph, run) => {
      if (ph.radius) stage.R.setFrame({ center: [0, 0, 0], radius: ph.radius[dir > 0 ? 1 : 0] }, false);
      return animatePhase(ph.seconds * (dir > 0 ? 1 : 0.85), (u, t) => { ph.set(dir > 0 ? u : 1 - u); if (onFrame && Number.isFinite(t)) onFrame(t); }, run);
    }, land);
  }
  /** Whatever is in motion lands at once. */
  const settle = () => { if (busy) busy.finish(); };

  /** One step forward (+1) or back (-1). A press while a step is still in motion lands it first. */
  function go(dir) {
    if (!open || !all) return;
    stopSpin(false);
    cancelPreCapture();
    settle();
    if (dir > 0 && pos < N()) {
      // (what this step does is said as it begins, to be read while it runs)
      if (pos < T) { els.cap.textContent = sayJoin(pcs, pos); playPre(pos, 1, () => { pos++; show(false); schedulePreCapture(); }); return; }
      const e = pos - T;
      els.cap.textContent = sayZip(patch.zips.get(all.steps[e].id), e === 0);
      play(all.steps[e], 1, () => { pos++; show(false); schedulePreCapture(); });
    } else if (dir < 0 && pos > 0) {
      if (pos <= T) playPre(pos - 1, -1, () => { pos--; show(false); schedulePreCapture(); });
      else play(all.steps[pos - T - 1], -1, () => { pos--; show(false); schedulePreCapture(); });
    }
  }
  /** Straight to k zips done, with no motion. */
  function to(k) {
    if (!all) return;
    stopSpin(false);
    cancelPreCapture();
    settle();
    pos = Math.max(0, Math.min(N(), Math.round(Number(k)) || 0));
    if (open) { show(true); schedulePreCapture(); }
  }

  els.next.addEventListener('click', () => go(1));
  els.back.addEventListener('click', () => go(-1));
  // (the rail: dragged, or a press on it, straight to that step with no motion; the arrows step with the motion, below)
  if (els.range) {
    enhanceRange(els.range);
    els.range.addEventListener('input', () => { const k = Math.round(Number(els.range.value)); if (Number.isFinite(k) && k !== pos) to(k); });
  }
  help = createHelp(els.help, els.pop);
  els.root.addEventListener('keydown', (ev) => {
    const t = ev.target, inNote = !!(t && typeof t.closest === 'function' && t.closest('.jpop'));
    if (inNote || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    // (Space and Enter on a key or a link are that key's or that link's own)
    const own = !!(t && typeof t.closest === 'function' && t.closest('button, a'));
    if (ev.key === 'ArrowRight' || ((ev.key === ' ' || ev.key === 'Enter') && !own)) { go(1); ev.preventDefault(); ev.stopPropagation(); }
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
     * at: how many zips are already done; link: the same patch elsewhere; from: the element to give the keyboard
     * back to on close.
     */
    open(p, { name: nm = '', at = 0, link = '', from = null } = {}) {
      const was = open;
      patch = p; name = nm; back = from;
      for (const z of patch.zips.values()) z.rgb = rgbOf(z.color);
      all = stepsOf(patch);
      pcs = piecesOf(patch); lay = pcs ? layoutOf(pcs, 1) : null; T = pcs ? pcs.steps.length : 0;
      pos = Math.max(0, Math.min(N(), Math.round(Number(at)) || 0));
      if (els.more) { const row = els.more.parentElement; if (row) row.hidden = !link; if (link) els.more.href = link; }
      if (endFade) { endFade(); endFade = null; }
      els.root.hidden = false; open = true;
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
      settle();
      if (watchId) { cancelAnimationFrame(watchId); watchId = 0; watchLive = false; }
      if (stage) stage.stopAll();
      if (onIdle) onIdle();
      zipZHeld = false;
      if (help) help.close();
      open = false;
      if (els.host && els.host.dataset.guest === 'zip') delete els.host.dataset.guest;
      if (els.bar && els.bar.dataset.guest === 'zip') delete els.bar.dataset.guest;
      if (els.key) els.key.setAttribute('aria-pressed', 'false');
      // (the Surface's figure comes back as the patch goes; the strip goes at once)
      if (endFade) { endFade(); endFade = null; }
      const under = (els.under || []).filter(Boolean), shut = () => { endFade = null; if (open) return; els.root.hidden = true; delete els.root.dataset.closing; if (els.stageEl) els.stageEl.style.opacity = ''; };
      els.root.dataset.closing = '1';
      endFade = fade([{ els: [els.stageEl], from: 1, to: 0 }, { els: under, from: 0, to: 1 }], now || !stage || stage.R.reducedMotion ? 0 : SWAP_MS, shut);
      onChange();
      if (focus && back && typeof back.focus === 'function') { try { back.focus({ preventScroll: true }); } catch { /* no matter */ } }
    },
    isOpen: () => open,
    pos: () => pos,
    go, to, settle,
    /** The eye as the view opens with it (the Surface's round arrow, while this view is up). */
    resetView() { if (!open || !stage) return; stopSpin(true); stage.R.setView({ az: 0, el: 55, zoom: 1 }, 'cut'); const v0 = stage.R.getView(); if (v0 && v0.q) turner.set(v0.q); stage.R.render(); watchView(); },
    /** The page turned to night or to day. */
    theme() { syncTheme(); if (open && !busy) show(false); },
    /** The renderer's word on the frame it shows, or is about to draw: was it exposed, with how many moments, how far apart (render3d.js, R.blurInfo). */
    blurInfo() { return stage && stage.R && typeof stage.R.blurInfo === 'function' ? stage.R.blurInfo() : null; },
    /**
     * For the checks: where it stands and what it shows. pre: how many of the steps put the pieces together;
     * pieces: how many pieces the patch opens in; apart: how many of them are not yet in place; names: what
     * stands on them now (the renderer keeps a label it no longer shows, hidden); shapes: each piece's corners on the screen, as they lie now (css px in the canvas).
     */
    state: () => ({ open, pos, steps: N(), pre: T, phase: !all ? '' : pos < T ? 'pieces' : 'patch', pieces: pcs ? pcs.N + (pcs.middle ? 1 : 0) : 0, apart: pcs && pos < T ? pcs.parts.filter((p) => p.step >= pos).length : 0, pieceWords: pcs ? pcs.words.slice() : [], names: els.labels ? [...els.labels.children].filter((x) => x.style.display !== 'none').map((x) => x.textContent).filter(Boolean) : [],
      shapes: pcs && stage && pos < T && !busy ? [...pcs.parts.map((p) => lay.placed(p.i, 0, p.step < pos ? 1 : 0)), ...(pcs.middle ? [lay.middle(0)] : [])].map((pts) => pts.map((q) => { const s = stage.R.project([q[0], q[1], 0]); return [Math.round(s[0]), Math.round(s[1])]; })) : [],
      busy: !!busy, plays, done: !!(all && all.done && pos >= N()), tooBig: !!(all && all.tooBig), word: patch ? patch.words[0] : '', order: patch ? patch.order.slice() : [], kinds: all ? all.steps.map((s) => s.info.kind) : [], counts: all ? all.counts : [], looks: all && pos >= T ? all.hist[pos - T].looks.map((l) => l.kind) : [], picks: picks.length, drawn: !!(stage && stage.R.ok), zoom: stage && stage.R.getView ? stage.R.getView().zoom : 1, cap: els.cap.textContent,
      count: els.count ? els.count.textContent : '', rail: els.range ? { max: Number(els.range.max), value: Number(els.range.value), text: els.range.getAttribute('aria-valuetext') || '' } : null,
      ticks: els.ticks ? [...els.ticks.children].map((i) => i.style.background) : [], backDot: els.backDot && !els.backDot.hidden ? els.backDot.style.background : '', nextDot: els.nextDot && !els.nextDot.hidden ? els.nextDot.style.background : '',
      help: !!(help && help.isOpen()), closing: els.root.dataset.closing === '1', spinning: spin.active(), q: stage && stage.R.getView ? stage.R.getView().q : null,
      // (blur: the shutter's word on the frame shown; frames, moments: the renderer's count of frames and the last one's moments)
      blur: stage && stage.R && typeof stage.R.blurInfo === 'function' ? stage.R.blurInfo() : null, frames: stage && stage.R && stage.R.stats ? stage.R.stats.frames : 0, moments: stage && stage.R && stage.R.stats ? stage.R.stats.moments || 0 : 0 }),
  };
  return api;
}
