// page-open-hand.js — a hand on a surface that Unfold has laid open: on its flat tile, and on the copies as they come.
//
// Asked on Thu 24 Dec 2026 whether a drag there should turn the sheet or slide the picture, as it does at the end of Unfold, he said: "Slide it". The picture is flat from the tile on, and it is the Pattern's:
// so the hand is the Pattern's own (pattern-gestures.js), with all that it can do: a drag and its run, two fingers that slide, turn and zoom, a trackpad, a wheel. Until then none of it moved anything there.
//
//   on()          does a hand on the stage hold the open tile and its copies now?
//   step(t, dt)   the frame's step of the Pattern's hand, wherever it is; and of the picture's way back
//   moved(M)      the Pattern has gone by the motion M (page-camera.js): what lies open goes with it (open-hand.js, torus-print.js)
//   zoomBy(log)   a key brings it nearer, about the middle, by that logarithm
//   comeBack()    the picture goes back to where it would have been without the hand, before the tile folds up. → the seconds that it takes
//   way(journey)  the way as the stage is to show it: the tile stays flat until the picture is back
//
// What the hand does is done to the Pattern itself, which stands behind this stage as it will at the end: its view, its zoom and its middle. The hand's px are told to it in the picture as it is seen here, which is
// larger and higher up as yet (disc.js, seenAs).

import { request } from './loop.js';
import { nowMs } from './browser.js';
import { farOf, isNone, lessOf } from './open-hand.js';
import { PLANES, mul } from './three-planes.js';
import { smooth } from './gl-math.js';

/** So long the picture takes to come back, s: for a hand's width and for a long way. */
const BACK = 0.3, BACK_FAR = 0.12, BACK_MOST = 0.7;

export function createPageOpenHand({ page, parts, dom: { $, stage3El } }) {
  const { disc, stage } = parts;
  const print = () => parts.loop.torusPrint;
  // (home: the way back that is under way, { at: when it began, ms, less })
  let home = null;
  const goHome = (way) => { home = way; disc.carried = !!way; };
  const kappaOf = () => ({ H: 1, E: 0, S: -1 })[page.view.m.kind];

  const on = () => !!page.view.m && print().flat;
  /** What the hand does, done where the picture is seen. */
  function onSheet(act) {
    const seen = on() ? stage.sheetSeen() : null;
    if (!seen) return act();
    const zoom = page.view.patZoom, off = disc.placed().off.join();
    page.hand.onSheet = true;
    try { return disc.seenAs({ ...seen, zoom }, act); } finally {
      page.hand.onSheet = false;
      if (page.view.patZoom !== zoom || disc.placed().off.join() !== off) print().movedBy();
    }
  }

  function moved(M) { if (on()) print().movedBy(M); }

  function comeBack() {
    const { hand } = print();
    if (!hand || !on()) return 0;
    if (!home) {
      disc.stop();
      const now = { zoom: page.view.patZoom, off: disc.placed().off };
      if (isNone(hand, now)) { print().letGo(); return 0; }
      const s = Math.min(BACK_MOST, BACK + BACK_FAR * farOf(hand, kappaOf()) + BACK_FAR * Math.abs(Math.log(now.zoom / hand.zoom)));
      goHome({ at: nowMs(), ms: 1000 * s, less: lessOf(hand, kappaOf(), now) });
      request();
    }
    return Math.max(0, home.ms - (nowMs() - home.at)) / 1000;
  }
  /** One step of the way back: the Pattern goes it, and what lies open goes along. */
  function stepHome(t) {
    if (!home) return false;
    const { hand } = print();
    if (!hand || !on()) { goHome(null); return false; }
    const s = Math.min(1, Math.max(0, (t - home.at) / home.ms)), to = home.less(smooth(s)), plane = PLANES[kappaOf()];
    parts.camera.carryBy(mul(to.by, plane.inv(hand.by)));
    if (page.view.patZoom !== to.zoom || to.off.some((v, i) => v !== disc.placed().off[i])) parts.camera.placeAt(to.zoom, to.off);
    if (s < 1) return true;
    goHome(null);
    print().letGo();
    parts.url.touch();
    return true;
  }
  /** Does the way go back from where the stage has it? Then the picture does first, and the tile stays flat until it is there. */
  let last = null;
  function way(journey) {
    const was = last;
    last = journey;
    if (!journey || !was || !print().hand) { if (!journey) goHome(null); return journey; }
    if (journey.t > was.t || journey.tile < was.tile) comeBack();
    return home && journey.t > 0 ? { ...journey, t: 0, tile: 0 } : journey;
  }

  function step(t, dtMs) {
    const swiping = onSheet(() => disc.step(t, dtMs)), was = !!home, homing = stepHome(t);
    // (and the way is told as it is by now, which the stage was not to show until the picture was back)
    if (was && !home && last?.t > 0) { print().unfold(last); }
    return swiping || homing;
  }

  // ---- the pointers, the wheel and Safari's two fingers on the stage, before the stage's own hand hears of them (gl3.js), which turns the figure while that is closed or still opens.
  // A pointer that came down here stays the Pattern's until it is lifted. One that came down before the tile lay flat, and turned the figure, holds the picture from its next move on.
  const canvas = $('c3'), mine = new Set(), old = new Set();
  const told = (ev, type) => ({
    type, target: canvas, preventDefault() {},
    ...Object.fromEntries(['pointerId', 'pointerType', 'button', 'clientX', 'clientY', 'shiftKey', 'ctrlKey', 'altKey', 'metaKey', 'timeStamp', 'isPrimary'].map((k) => [k, ev[k]])),
  });
  function pointer(ev) {
    if (ev.target !== canvas) return;
    const { pointerId: id, type } = ev, ends = type === 'pointerup' || type === 'pointercancel';
    if (type === 'pointerdown') {
      if (!on()) { old.add(id); return; }
      goHome(null);
      if (onSheet(() => disc.pointer(ev))) { mine.add(id); ev.stopPropagation(); }
      return;
    }
    if (mine.has(id)) {
      if (ends) mine.delete(id);
      // (the way has gone on under it, back into the fold: it holds nothing any more. At the end the Pattern itself stands there)
      if (on() || parts.print.lent()) onSheet(() => disc.pointer(ev)); else { disc.pointer(told(ev, 'pointercancel')); mine.delete(id); }
      if (!old.has(id)) ev.stopPropagation();
      if (ends) old.delete(id);
      return;
    }
    if (ends) { old.delete(id); return; }
    if (old.has(id) && on() && (ev.buttons || ev.pointerType !== 'mouse')) {
      goHome(null);
      if (onSheet(() => disc.pointer(told(ev, 'pointerdown')))) mine.add(id);
    }
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage3El.addEventListener(type, pointer, { capture: true });
  const taken = (what) => (ev) => { if (ev.target === canvas && on() && (goHome(null), onSheet(() => disc[what](ev)))) ev.stopPropagation(); };
  stage3El.addEventListener('wheel', taken('wheel'), { capture: true, passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage3El.addEventListener(type, taken('gesture'), { capture: true, passive: false });

  // (0 and Home bring it back, + and - are the zoom's, as at the end; the arrows are the way's own, unfoldview.js)
  stage3El.addEventListener('keydown', (ev) => {
    if (ev.target !== canvas || !on() || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const log = { '+': 1, '=': 1, '-': -1, _: -1 }[ev.key];
    if (log) zoomBy(log * Math.log(1.2)); else if (ev.key === '0' || ev.key === 'Home') comeBack(); else return;
    ev.preventDefault(); ev.stopPropagation();
  }, { capture: true });
  stage3El.addEventListener('dblclick', (ev) => { if (ev.target === canvas && comeBack()) ev.stopPropagation(); }, { capture: true });
  const zoomBy = (log) => onSheet(() => disc.zoomBy(log));

  return { on, step, moved, zoomBy, comeBack, way };
}
