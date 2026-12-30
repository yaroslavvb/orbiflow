// draw-ui.js — the Draw print's hand and its bar: what a finger, a pencil or a mouse does on the picture while Draw
// is the print, and the tools he chooses among (draw-model.js has what a drawing is, draw-view.js how it is shown).
//
// His words (Sat 12 Dec 2026, 19:51): "It should be like a drawing app. I should be able to select a color and a
// couple of drawing tools, and just draw on the [Orbiflow] directly. It should support both, iPad, the, phone, and
// the MacBook." And typed at 21:20: "I'm kind of inspired by the design of the IOrnament app … so reuse those
// controls if possible. On the draw app, in addition to drawing, implement an animation functionality. For
// instance, I should be able to deploy some common animating elements, like spinning wheels, or also maybe cannons
// which shoot balls in some directions … once I start adding constraints, looping kicks in, and I may need an
// interface for solving. Maybe it animates approximately, but there is an extra button called "Solve," which does
// the Newton steps and solves for the orbit. Until then, it just shows something approximate."
//
// The bar, as a drawing app has it: the tools (the hand that moves the picture, the pen, the eraser, and the three
// things that move by themselves: a wheel, a cannon, a pulse), the inks, how wide and how opaque, undo, redo and
// clear. An ink of the first group is one of the colours of "Time + Color": a copy of another kind shows it as the
// colour the assignment carries it to. An ink of the second group is the same in every copy.
//
// On a phone held upright the bar stands under the page's own keys, which keep their place, and is two rows: the
// tools and what undoes them, then what the moving things say, and Solve. (Held on its side, the phone has the bar
// in the column, in the same two rows.) How wide and how opaque, and the counts
// of the tool, stand behind a key there; the inks have a row of their own between the two where the page then
// still fits its window, and stand behind a key where it does not (the Pixel 10 in Spacesheep's frame, 721 px tall:
// as it was, four rows between the picture and the page's keys, those keys were below the window's foot).
//
// The hand: one finger draws and two move the picture, as where the Fluid is painted (pattern-gestures.js); a
// pencil and a mouse draw. A wheel is stood by a press at its middle and a drag to its rim; a cannon by a press
// where it stands and a drag along its aim, a quarter as far as a ball is to fly; a pulse by a press and a drag to
// where its ring ends. A press alone stands one of a size the screen gives. A press on a thing with its own tool
// chooses it, and the counts in the bar are then that thing's.
//
// Solve: nothing is solved until he asks. A wheel in a loop gets the nearest speed that brings every spoke onto a
// spoke when the period comes round; a cannon is moved, by damped Newton steps that are shown one after another,
// until its ball comes in at a copy of the cannon, along that copy's aim, as that copy fires (draw-motion.js).
//
// The parts: the drawing that is up and the store (draw-keep.js), the bar (draw-bar.js), the hand (draw-hand.js) and Solve
// (draw-solve.js). Here: what is chosen, how a drawing is changed, the keys, and what the page asks. They share one
// record, `ui`.

import { undo, redo, canUndo, canRedo, clearDrawing, addItems, replaceItem, movesByItself } from './draw-model.js';
import { isTypingTarget } from './browser.js';
import { clamp } from './gl-math.js';
import { createDrawKeep } from './draw-keep.js';
import { createDrawBar, DRAW_TOOLS } from './draw-bar.js';
import { createDrawHand } from './draw-hand.js';
import { createDrawSolve } from './draw-solve.js';

const DRAW_TOOL_STORE = 'orbiflow.draw.tool';

/**
 * deps: { bar (the element the bar is built in), stage (the pattern's stage: it is told the tool, for the pointer's
 * shape), view (draw-view.js), isOn () (Draw is the print, and a drag on the picture is the hand's), doc, store (the
 * browser's own, or none), redraw () (the page draws the pattern's pane again), onAct (what) (for the telemetry),
 * retell () (the drawing is another one than the address says), dark () }.
 */
export function createDrawUi(deps) {
  const doc = deps.doc || (typeof document !== 'undefined' ? document : null), bar = deps.bar, view = deps.view;
  const win = deps.win || (doc && doc.defaultView) || null;
  const none = {
    isPainting: () => false, onPaintStart() {}, onPaintMove() {}, onPaintEnd() {}, sync() {}, itemsFor: () => ({ items: [], rev: '' }), picked: () => null, pickedCopy: () => null,
    onSet() {}, state: () => ({ on: false }), setTool() {}, setInk() {}, set() {}, solve: () => Promise.resolve(null), undo() {}, redo() {}, clear() {},
    items: () => [], folded: () => [], saveNow() {}, gripAt: () => '', hitAt: () => [], copyAt: () => null, open() {}, word: () => '', isLent: () => false,
  };
  if (!doc || !bar || !view) return none;
  const store = deps.store || null;
  const isOn = () => !!(deps.isOn && deps.isOn());
  const isDark = () => (deps.dark ? !!deps.dark() : true);
  const redraw = () => { if (deps.redraw) deps.redraw(); };
  const loopProblem = () => deps.currentLoopProblem?.();

  // ---- what is chosen ---------------------------------------------------------------------------------------
  const chosen = { tool: 'pen', ink: 'c0', sizePx: 6, alpha: 1, beads: 0, spokes: 5, turns: 1, balls: 2, rings: 1 };
  try {
    const kept = store ? JSON.parse(store.getItem(DRAW_TOOL_STORE) || 'null') : null;
    if (kept && typeof kept === 'object') {
      if (DRAW_TOOLS.includes(kept.tool)) chosen.tool = kept.tool;
      if (typeof kept.ink === 'string' && /^(c[0-7]|#[0-9a-f]{6})$/.test(kept.ink)) chosen.ink = kept.ink;
      for (const [k, lo, hi] of [['sizePx', 1, 40], ['alpha', 0.1, 1], ['beads', 0, 8], ['spokes', 1, 12], ['turns', -4, 4], ['balls', 1, 8], ['rings', 1, 6]]) if (Number.isFinite(kept[k])) chosen[k] = clamp(kept[k], lo, hi);
    }
  } catch { /* nothing kept, or not ours */ }
  const keepChosen = () => { try { if (store) store.setItem(DRAW_TOOL_STORE, JSON.stringify(chosen)); } catch { /* a full store */ } };

  /** What the hand and the bar share, and the drawing's keeper with them. */
  const ui = Object.seal({
    chosen,
    cur: null, sig: '', kind: '',         // the drawing that is up, and the surface it is of: its name and its geometry
    set: null, locate: null,              // that surface's piece as the view has it (draw-view.js, frame)
    pickedId: null,                       // the id of the thing the counts in the bar belong to
    // (and the copy of it that shows the two places a hand takes it by: the pattern's symmetry that carries the thing
    // as the drawing keeps it to that copy. null: the copy he made. The copy the hand last touched: where he stood the
    // thing, where he tapped it, where he left it)
    pickedM: null,
    pickedBy: 0,                          // on a tube's ring: that copy was told so many repeats nearer than it stands (ring-copies.js, handRound)
    solving: null,                        // a Solve that is being shown
    liveRev: 0,                           // a new number for each thing the view is shown in the hand
  });
  const parts = {};                       // (the parts by name, each made below: a part takes another's function where it uses it)

  // ---- what is chosen, and the thing the counts belong to ---------------------------------------------------
  const pick = (id, M = null, by = 0) => { ui.pickedId = id || null; ui.pickedM = ui.pickedId ? M : null; ui.pickedBy = ui.pickedId ? by : 0; noteBy(); };
  const pickedItem = () => (ui.cur && ui.pickedId ? ui.cur.items.find((x) => x.id === ui.pickedId) || null : null);
  // (how far round a tube's ring the copy with the two places stood of each thing as it was: a thing is never changed, only replaced. So a step back has the two where he took it, and one on where he left it)
  const stoodBy = new WeakMap(), noteBy = () => { const it = pickedItem(); if (it) stoodBy.set(it, ui.pickedBy); };
  /** A count of the thing that is chosen, or of the next one made: read, and changed (one step of undo). */
  const optOf = (type, key, own) => { const it = pickedItem(); return it && it.type === type ? it[own] : chosen[key]; };
  const setOpt = (type, key, own, v) => {
    chosen[key] = v; keepChosen();
    const it = pickedItem();
    if (it && it.type === type && ui.cur && it[own] !== v) putInPlace(it.id, { ...it, [own]: v }, 'option');
  };
  const typeOfTool = (t) => (t === 'pen' ? 'stroke' : t);
  function setTool(t) {
    if (!DRAW_TOOLS.includes(t)) return;
    parts.hand.drop(); view.setLive(null);
    parts.bar.shut();
    chosen.tool = t; keepChosen();
    const it = pickedItem();
    if (it && it.type !== typeOfTool(t)) pick(null);
    showPicked();
  }
  function setInk(ink) {
    chosen.ink = ink; keepChosen();
    const it = pickedItem();
    if (it && ui.cur && it.ink !== ink && chosen.tool !== 'eraser' && chosen.tool !== 'hand') putInPlace(it.id, { ...it, ink }, 'ink');
    parts.bar.sync();
  }

  // ---- a drawing is changed ----------------------------------------------------------------------------------
  /** His own from here on, be it the one that the surface came with or a link's. */
  const mine = () => { if (ui.cur) { ui.cur.starter = ui.cur.lent = false; ui.cur.loan = null; } };
  /** But no step back or forward makes a link's his, where he has changed nothing: his own is the step before it, and stays in the store. (Found Mon 28 Dec 2026, before it was live: Undo and then Redo put the link's in its place there) */
  const stepped = () => { const { cur } = ui; if (cur.loan) cur.lent = cur.items === cur.loan; else mine(); };
  /** What the address says of the drawing is to be said anew (draw-keep.js, word). */
  const retell = () => { if (deps.retell) deps.retell(); };
  /** The drawing has changed: the picture, the store, the bar. */
  function changed(what) {
    view.touch();
    redraw();
    parts.keep.save();
    parts.bar.sync();
    retell();
    if (deps.onAct) deps.onAct(what);
  }
  /** Another thing is chosen, or none, and the drawing is as it was: the bar, and the ring in the picture. */
  function showPicked() { parts.bar.sync(); view.touch(); redraw(); retell(); }
  /** A thing he has made goes into the drawing, and is the one that is chosen: one step of undo. (A line may come in two, and `by`: how many repeats nearer it was told: draw-hand.js) */
  function addMade(items, by = 0) { const last = items.at(-1); mine(); addItems(ui.cur, items); pick(last.id, null, by); changed(last.type); }
  /** `next` in the place of the thing of this id: one step of undo. */
  function putInPlace(id, next, what) { mine(); replaceItem(ui.cur, id, next); noteBy(); changed(what); }
  const afterHistory = () => { const it = pickedItem(); if (!it) pick(null); else ui.pickedBy = stoodBy.get(it) ?? ui.pickedBy; };
  const doUndo = () => { if (ui.cur && !ui.solving && undo(ui.cur)) { stepped(); afterHistory(); changed('undo'); } };
  const doRedo = () => { if (ui.cur && !ui.solving && redo(ui.cur)) { stepped(); afterHistory(); changed('redo'); } };
  const doClear = () => { if (ui.cur && !ui.solving && clearDrawing(ui.cur)) { mine(); pick(null); changed('clear'); } };

  parts.acts = { pick, pickedItem, optOf, setOpt, keepChosen, setTool, setInk, mine, retell, changed, showPicked, addMade, putInPlace, undo: doUndo, redo: doRedo, clear: doClear };
  const keep = parts.keep = createDrawKeep({ ui, parts, store, view });
  const inBar = parts.bar = createDrawBar({ ui, parts, doc, win, bar, stage: deps.stage, isOn, isDark, loopProblem });
  const hand = parts.hand = createDrawHand({ ui, parts, view, redraw, placeOf: deps.placeOf, cutTap: deps.cutTap });
  const solve = parts.solve = createDrawSolve({ ui, parts, view, redraw, loopProblem });

  // (a page that is put away or left before the store's 400 ms are over keeps its last line too: on a phone the
  // browser may not bring the page back)
  // (and the line that was under the pen as the page was left is a line of the drawing first: letGo)
  const keepOnLeave = () => { if (isOn()) hand.letGo(); keep.saveDue(); };
  // (and another tab may have the same drawing open: what it has kept comes here, and is asked for when this one is seen again, for one that slept may not have heard)
  if (win && win.addEventListener) { win.addEventListener('pagehide', keepOnLeave); win.addEventListener('blur', () => { if (isOn()) hand.letGo(); }); win.addEventListener('storage', (ev) => keep.heard(ev.key)); }
  if (doc.addEventListener) doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') keepOnLeave(); else keep.heard(); });

  // ---- keys -------------------------------------------------------------------------------------------------
  function onKey(ev) {
    if (!isOn()) return;
    // (Escape shuts what stands open behind a key of the bar, and does nothing else that time)
    if (ev.key === 'Escape' && inBar.shut()) { ev.preventDefault(); ev.stopPropagation(); return; }
    if (isTypingTarget(ev.target)) return;
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); if (ev.shiftKey) doRedo(); else doUndo(); }
  }
  if (doc.addEventListener) doc.addEventListener('keydown', onKey);

  inBar.inks();
  inBar.sync();

  return {
    /** A drag on the picture draws (or stands a thing, or erases): every tool but the hand. */
    isPainting: () => isOn() && chosen.tool !== 'hand' && !ui.solving,
    onPaintStart: hand.start, onPaintMove: hand.move, onPaintEnd: hand.end,
    itemsFor: keep.itemsFor,
    /** The thing the bar's counts belong to, for the view to ring (a moving thing, while its own tool is up). */
    picked: () => (isOn() && ui.pickedId && movesByItself(chosen.tool) ? ui.pickedId : null),
    /** And the copy of it that shows the two places a hand takes it by: the pattern's symmetry to that copy, or null for the copy he made. */
    pickedCopy: () => (ui.pickedBy ? keep.frame()?.round?.from(ui.pickedBy, ui.pickedM) ?? ui.pickedM : ui.pickedM),
    /** The print, the surface, the assignment or the theme has changed. */
    sync: () => {
      const on = isOn();
      bar.hidden = !on;
      if (!on) { hand.off(); view.setLive(null); keep.saveNow(); inBar.shut(); inBar.fit(); if (deps.stage) delete deps.stage.dataset.drawTool; return; }
      keep.frame(); inBar.inks(); inBar.sync();
    },
    /** The view has a new piece (another surface, another shape, another assignment). */
    onSet: () => { if (isOn()) inBar.soon(); },
    setTool, setInk, solve, undo: doUndo, redo: doRedo, clear: doClear,
    /** For a check, and for the page's own interface: what is chosen, set from outside. */
    set: (o) => {
      for (const k of Object.keys(o || {})) if (k in chosen && k !== 'tool' && k !== 'ink' && Number.isFinite(o[k])) chosen[k] = o[k];
      inBar.sliders();
      inBar.sync();
    },
    state: () => {
      const { cur, solving } = ui, s = isOn() ? inBar.gaps() : null, b = inBar.told(), n = (t) => (cur ? cur.items.filter((x) => x.type === t).length : 0);
      return {
        on: isOn(), tool: chosen.tool, ink: chosen.ink, sizePx: chosen.sizePx, alpha: chosen.alpha, picked: ui.pickedId, sig: ui.sig,
        items: cur ? cur.items.length : 0, lent: keep.isLent(), strokes: n('stroke'), wheels: n('wheel'), cannons: n('cannon'), pulses: n('pulse'), starter: !!(cur && cur.starter),
        canUndo: !!(cur && canUndo(cur)), canRedo: !!(cur && canRedo(cur)), loop: !!(s && s.loop), solving: !!solving,
        gap: s ? s.g.worst : 0, open: s ? s.open : 0, closed: s ? s.closed : 0, seams: s ? s.seams : 0, never: s ? s.never : 0,
        chip: b.chip, solveShown: b.solveShown, fit: b.fit, pop: b.pop,
        notKept: cur ? cur.notKept || '' : '', notKeptShown: b.notKeptShown,
      };
    },
    // (what a press at a place of the window would do: draw-hand.js)
    gripAt: hand.gripAt, hitAt: hand.hitAt, copyAt: hand.copyAt,
    /** For a check: the drawing's things as they are kept, and as the piece has them. */
    items: () => (ui.cur ? ui.cur.items : []),
    folded: keep.folded,
    saveNow: keep.saveNow,
    // (the drawing and the address: draw-keep.js)
    open: keep.open, word: keep.word, isLent: keep.isLent,
  };
}
