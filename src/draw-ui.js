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
// tools and what undoes them, then what the moving things say, and Solve. How wide and how opaque, and the counts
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

import { toward, beginLine, extendLine, slide } from './draw-geom.js';
import {
  undo, redo, canUndo, canRedo, clearDrawing, thinLine, makeStroke, makeElement, addItem, replaceItem, replaceItems,
  removeItems, foldItem, foldedItems, unfolded, hitItems, packDrawing, unpackDrawing, starterDrawing, copyNear, gripOn, sameCopy, movedItem, sizedItem,
} from './draw-model.js';
import { DRAW_PERIOD, CANNON, solveCannon, closeWheel, gapsOf, restand } from './draw-motion.js';
import { inkCss } from './draw-view.js';
import { wheelSlide } from './wheel-slide.js';

export const DRAW_STORE = 'orbiflow.draw.1.';
export const DRAW_TOOL_STORE = 'orbiflow.draw.tool';
export const DRAW_TOOLS = Object.freeze(['hand', 'pen', 'eraser', 'wheel', 'cannon', 'pulse']);
/** The inks every copy shows alike, with their names. */
export const DRAW_FIXED_INKS = Object.freeze([['#ffffff', 'White'], ['#f2b134', 'Gold'], ['#111318', 'Black']]);
const SOLVE_STEP_MS = 110;          // how long each Newton step is shown
const HIT_PX = 18;                  // how near a press must be to a thing to mean that thing
const LEAST_MOVE_PX = 0.75;         // a pen's point nearer than this to the last one is not kept
const THIN_PX = 0.35;               // a finished stroke keeps the points that stand farther than this from its line
const TAP_PX = 4;                   // a press that moved less than this is a tap
const TOUCH_TAP_PX = 10;            // and a finger's that moved less than this: a finger does not stand still on glass
export const GRIP_PX = 22;          // how near a press must be to a chosen thing's middle or end to take it by that, on the screen
const SIZE_LEAST_PX = 8;            // the nearest its middle that a thing's end can be put
const PALM_MS = 350;                // a finger that lands this soon after a pencil lifted is the hand that held it
const TAKEN_MS = 350, TAKEN_PX = 12;   // a line younger or shorter than this, when a second finger comes down, was the start of two fingers
const WHEEL_TAP_PX = 56, CANNON_TAP_PX = 260, PULSE_TAP_PX = 90;   // what a tap stands, by the screen

const ICONS = {
  hand: '<path d="M6.2 9.3V4.4a1.1 1.1 0 0 1 2.2 0v4M8.4 8.2V3.3a1.1 1.1 0 0 1 2.2 0v4.9M10.6 8.4V4.2a1.1 1.1 0 0 1 2.2 0v5M12.8 9.4V6.3a1.1 1.1 0 0 1 2.2 0v5.2c0 3.2-1.9 5.2-4.9 5.2-2.3 0-3.4-.9-4.6-2.7L3.3 10.7a1.1 1.1 0 0 1 1.8-1.3l1.1 1.5"/>',
  pen: '<path d="M14.4 3.1a1.9 1.9 0 0 1 2.7 2.7L7.6 15.3 3.4 16.6l1.3-4.2z"/><path d="M12.8 4.7l2.5 2.5"/>',
  eraser: '<path d="M8.7 16.4H5.9l-2.6-2.6a1.5 1.5 0 0 1 0-2.1l7.4-7.4a1.5 1.5 0 0 1 2.1 0l3.9 3.9a1.5 1.5 0 0 1 0 2.1l-6.1 6.1h6.2"/><path d="M7.2 8.2l4.9 4.9"/>',
  wheel: '<circle cx="10" cy="10" r="6.6"/><path d="M10 10V3.4M10 10l5.7 3.3M10 10l-5.7 3.3"/><circle cx="10" cy="10" r="1" fill="currentColor" stroke="none"/>',
  cannon: '<circle cx="5.6" cy="14.4" r="2.6"/><path d="M7.4 12.6l5-5"/><circle cx="14.2" cy="5.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="17" cy="3" r=".8" fill="currentColor" stroke="none"/>',
  pulse: '<circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="3.9"/><circle cx="10" cy="10" r="7" stroke-dasharray="2.2 2.6"/>',
  undo: '<path d="M7 5.2L3.6 8.6 7 12"/><path d="M3.8 8.6h7.6a4.3 4.3 0 0 1 0 8.6H8.6"/>',
  redo: '<path d="M13 5.2l3.4 3.4L13 12"/><path d="M16.2 8.6H8.6a4.3 4.3 0 0 0 0 8.6h2.8"/>',
  clear: '<path d="M4.4 6h11.2M8 6V4.2h4V6M6 6l.7 10h6.6L14 6M8.6 8.6v5M11.4 8.6v5"/>',
};
const TOOL_NAMES = { hand: 'Move', pen: 'Pen', eraser: 'Eraser', wheel: 'Wheel', cannon: 'Cannon', pulse: 'Pulse' };
const svg = (d, size = 20) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

function el(doc, tag, attrs = {}, html = '') {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === false || v == null) continue; if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : String(v)); }
  if (html) e.innerHTML = html;
  return e;
}
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
/** An ink of his own choosing: a colour that is none of the bar's own. */
const isOwnInk = (ink) => typeof ink === 'string' && ink[0] === '#' && !DRAW_FIXED_INKS.some(([fixed]) => fixed === ink);
/** A gap as a few figures: a length of the surface. */
export const gapText = (g) => (!(g > 0) ? '0' : g >= 0.095 ? g.toFixed(2) : g >= 0.00095 ? g.toFixed(3) : g.toExponential(0).replace('e-', 'e−'));

/**
 * deps: { bar (the element the bar is built in), stage (the pattern's stage: it is told the tool, for the pointer's
 * shape), view (draw-view.js), isOn () (Draw is the print, and a drag on the picture is the hand's), doc, store (the
 * browser's own, or none), redraw () (the page draws the pattern's pane again), onAct (what) (for the telemetry),
 * dark () }.
 */
export function createDrawUi(deps) {
  const doc = deps.doc || (typeof document !== 'undefined' ? document : null), bar = deps.bar, view = deps.view;
  const win = deps.win || (doc && doc.defaultView) || null;
  const none = {
    isPainting: () => false, onPaintStart() {}, onPaintMove() {}, onPaintEnd() {}, sync() {}, itemsFor: () => ({ items: [], rev: '' }), picked: () => null, pickedCopy: () => null,
    onSet() {}, state: () => ({ on: false }), setTool() {}, setInk() {}, set() {}, solve: () => Promise.resolve(null), undo() {}, redo() {}, clear() {},
    items: () => [], folded: () => [], saveNow() {}, gripAt: () => '', hitAt: () => [], copyAt: () => null,
  };
  if (!doc || !bar || !view) return none;
  const store = deps.store || null;
  const isOn = () => !!(deps.isOn && deps.isOn());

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

  let pickedId = null;                  // the id of the thing the counts in the bar belong to
  // (and the copy of it that shows the two places a hand takes it by: the pattern's symmetry that carries the thing
  // as the drawing keeps it to that copy. null: the copy he made. The copy the hand last touched: where he stood the
  // thing, where he tapped it, where he left it)
  let pickedM = null;
  const pick = (id, M = null) => { pickedId = id || null; pickedM = pickedId ? M : null; };
  const drawings = new Map();           // the surface's name → its drawing
  let cur = null, curSig = '', curKind = '', curSet = null, curLocate = null;
  let stroke = null;                    // the line under the pen: { id (the pointer's), line, px, style, scale }
  let stand = null;                     // the thing being stood: { id, type, P, scale, at, hit, item, moved }; or
                                        // the chosen thing in the hand: the same with { grip, of } (see onPaintStart)
  let solving = null;                   // a Solve that is being shown
  let penId = null, penUpAt = -Infinity;   // the pencil that is down, and when the last one lifted
  let saveTimer = 0, liveRev = 0, barDue = false;

  // ---- the store --------------------------------------------------------------------------------------------
  function load(sig, kind) {
    if (!store || !sig) return null;
    try { const text = store.getItem(DRAW_STORE + sig); return text ? unpackDrawing(JSON.parse(text), kind) : null; } catch { return null; }
  }
  /**
   * Whether his drawing of this surface is in the browser's store, said in the bar where it is not: '' (it is, or
   * nothing of his is there to keep), 'none' (the browser gives the page no store), 'full', 'refused'. The word is
   * the drawing's own, so that it is still said when he comes back to the surface. (Until Mon 14 Dec 2026 a save
   * that failed said nothing: the drawing was there until the page was closed, and then it was not.)
   */
  const sayKept = (why) => { if (cur && (cur.notKept || '') !== why) { cur.notKept = why; sayState(); } };
  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    // (the first drawing a surface comes with is not his: it is kept once he has changed it. An empty one is kept
    // too, so that what he cleared stays cleared)
    if (!cur || !curSig || cur.starter) return;
    if (!store) { sayKept('none'); return; }
    try { store.setItem(DRAW_STORE + curSig, JSON.stringify(packDrawing(cur, curKind))); sayKept(''); }
    catch (e) { sayKept(e && /quota|full/i.test(`${e.name} ${e.message}`) ? 'full' : 'refused'); }
  }
  const save = () => { if (!saveTimer) saveTimer = setTimeout(saveNow, 400); };
  /** His own from here on. */
  const mine = () => { if (cur && cur.starter) cur.starter = false; };

  /** The drawing of the surface that is up, read or made where there is none yet. `fr`: the view's word of the piece. */
  function adopt(fr) {
    if (cur && fr.sig === curSig && fr.kind === curKind) {
      // (a new piece of the same surface: a slider has given it another shape, or the assignment changed. The copy that
      // showed the chosen thing's two places was one of the old piece's: the copy he made shows them now)
      if (fr.set !== curSet) { curSet = fr.set; curLocate = fr.locate; pickedM = null; barSoon(); }
      return;
    }
    if (cur) saveNow();
    curSig = fr.sig; curKind = fr.kind; curSet = fr.set; curLocate = fr.locate;
    let dr = drawings.get(curSig) || null;
    if (dr && dr.kind !== curKind) dr = null;
    if (!dr) dr = load(curSig, curKind);
    if (!dr) {
      // (where the picture shows it: the view says, which knows the picture)
      const at = fr.start ? fr.start() : { c: fr.set.q || fr.set.p0, r: fr.set.room || 1 };
      dr = starterDrawing(fr.kind, at.c, at.r);
    }
    dr.kind = curKind;
    drawings.set(curSig, dr);
    cur = dr; pick(null); stroke = null; stand = null;
    barSoon();
  }
  /** The view asks, each frame: the things of this piece's drawing, folded, and a word that changes when they do. */
  function itemsFor(fr) {
    adopt(fr);
    return { items: foldedItems(cur, fr.set, fr.locate), rev: curSig + ':' + cur.rev };
  }
  /** The piece as it is now, with the drawing that goes with it; null where the print has nothing to stand on. */
  function frame() {
    const fr = view.frame();
    if (!fr) return null;
    adopt(fr);
    return fr;
  }
  const folded = () => (cur && curSet ? foldedItems(cur, curSet, curLocate) : []);

  // ---- the bar ----------------------------------------------------------------------------------------------
  bar.textContent = '';
  bar.classList.add('draw-bar');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Draw');
  const rowTools = el(doc, 'div', { class: 'draw-row draw-tools', role: 'radiogroup', 'aria-label': 'Tool' });
  const toolKeys = {};
  for (const t of DRAW_TOOLS) {
    const b = el(doc, 'button', { class: 'draw-key', type: 'button', role: 'radio', 'data-tool': t, 'aria-checked': 'false', 'aria-label': TOOL_NAMES[t], title: TOOL_NAMES[t] }, svg(ICONS[t]));
    b.addEventListener('click', () => setTool(t));
    toolKeys[t] = b; rowTools.appendChild(b);
  }
  const rowInks = el(doc, 'div', { class: 'draw-row draw-inks', role: 'radiogroup', 'aria-label': 'Color' });
  const rowSize = el(doc, 'div', { class: 'draw-row draw-sizes' });
  const sizeIn = el(doc, 'input', { type: 'range', min: 1, max: 40, step: 0.5, value: chosen.sizePx, class: 'draw-range', 'aria-label': 'Width', title: 'Width' });
  const alphaIn = el(doc, 'input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: chosen.alpha, class: 'draw-range', 'aria-label': 'Opacity', title: 'Opacity' });
  const sizeDot = el(doc, 'span', { class: 'draw-dot', 'aria-hidden': 'true' });
  rowSize.append(sizeDot, sizeIn, el(doc, 'span', { class: 'draw-fade', 'aria-hidden': 'true' }), alphaIn);
  const rowOpts = el(doc, 'div', { class: 'draw-row draw-opts' });
  const rowActs = el(doc, 'div', { class: 'draw-row draw-acts' });
  const rowState = el(doc, 'div', { class: 'draw-row draw-state' });
  const undoKey = el(doc, 'button', { class: 'draw-key', type: 'button', 'aria-label': 'Undo', title: 'Undo' }, svg(ICONS.undo));
  const redoKey = el(doc, 'button', { class: 'draw-key', type: 'button', 'aria-label': 'Redo', title: 'Redo' }, svg(ICONS.redo));
  const clearKey = el(doc, 'button', { class: 'draw-key', type: 'button', 'aria-label': 'Clear', title: 'Clear' }, svg(ICONS.clear));
  const chip = el(doc, 'span', { class: 'draw-chip', role: 'status', 'aria-live': 'polite' });
  // (said only where the browser did not keep his drawing: saveNow)
  const lost = el(doc, 'span', { class: 'draw-chip draw-lost', role: 'status', 'aria-live': 'polite' }, 'not kept');
  lost.hidden = true;
  const solveKey = el(doc, 'button', { class: 'draw-solve', type: 'button' }, 'Solve');
  rowActs.append(undoKey, redoKey, clearKey);
  rowState.append(lost, chip, solveKey);
  // (the two keys of a narrow window: the ink that is up, and the pen's point as wide and as opaque as it is; behind
  // them the inks, and the sizes with the counts. In a wide window neither key is shown and all of it stands open)
  const more = el(doc, 'div', { class: 'draw-more' });
  more.append(rowSize, rowOpts);
  const rowPops = el(doc, 'div', { class: 'draw-row draw-pops' });
  const inkKey = el(doc, 'button', { class: 'draw-key draw-pop-key draw-ink-key', type: 'button', 'aria-label': 'Color', title: 'Color', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, '<span class="draw-ink-now" aria-hidden="true"></span>');
  const moreKey = el(doc, 'button', { class: 'draw-key draw-pop-key draw-more-key', type: 'button', 'aria-label': 'Width, opacity and counts', title: 'Width, opacity and counts', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, '<span class="draw-dot" aria-hidden="true"></span>');
  const inkNow = inkKey.firstChild, moreDot = moreKey.firstChild;
  rowPops.append(inkKey, moreKey);
  // (the tools and what undoes them first: on a phone they are one row; then the inks, the sizes, the counts of the
  // tool that is up, and what the moving things say of themselves)
  bar.append(rowTools, rowActs, rowInks, more, rowPops, rowState);
  // (two fingers on a trackpad slide either slider, as they slide every slider of the page: wheel-slide.js)
  wheelSlide(sizeIn, { over: sizeIn });
  wheelSlide(alphaIn, { over: alphaIn });

  /** What stands open behind one of the two keys: '' | 'inks' | 'more'. */
  let pop = '';
  function setPop(p) {
    pop = p || '';
    if (pop) bar.dataset.pop = pop; else delete bar.dataset.pop;
    inkKey.setAttribute('aria-expanded', String(pop === 'inks'));
    moreKey.setAttribute('aria-expanded', String(pop === 'more'));
  }
  inkKey.addEventListener('click', () => setPop(pop === 'inks' ? '' : 'inks'));
  moreKey.addEventListener('click', () => setPop(pop === 'more' ? '' : 'more'));
  // (a press anywhere else shuts it; on the picture that press is the first point of a line as well)
  if (doc.addEventListener) {
    doc.addEventListener('pointerdown', (ev) => {
      const t = ev.target;
      if (pop && !(t && t.closest && t.closest('.draw-more, .draw-inks, .draw-pop-key'))) setPop('');
    }, true);
  }
  /**
   * In a narrow window: whether the inks have their row, or stand behind their key. They have it where the page is
   * then no taller than its window; the page is asked, so that a frame round it, or a bar of the browser's, counts.
   */
  const narrow = win && win.matchMedia ? win.matchMedia('(max-width: 639px)') : null;
  function fit() {
    // (where the bar lies on the picture, what else stands at the picture's foot stands above it: the cut view's
    // own key and its line of help. page.css, --draw-lift)
    // (and only where the bar is shown: with Zip it up, Unfold or the surface in front the page's styles put it
    // away, and what stands at the picture's foot is lifted over nothing)
    const cs = !bar.hidden && win && win.getComputedStyle ? win.getComputedStyle(bar) : null;
    const lifts = !!cs && cs.display !== 'none' && cs.position === 'fixed';
    const rootStyle = doc.documentElement && doc.documentElement.style;
    if (rootStyle && rootStyle.setProperty) { if (lifts) rootStyle.setProperty('--draw-lift', `${Math.round(bar.offsetHeight) + 8}px`); else rootStyle.removeProperty('--draw-lift'); }
    if (!narrow || !narrow.matches || bar.hidden) {
      if (bar.dataset.fit) delete bar.dataset.fit;
      if (pop) setPop('');
      return;
    }
    bar.dataset.fit = 'roomy';
    const root = doc.documentElement;
    // (where the bar lies on the picture, as it does with the picture alone on the screen, it takes no room of the
    // page's and would only hide more of the picture: the inks stay behind their key)
    const onPicture = win.getComputedStyle ? win.getComputedStyle(bar).position === 'fixed' : false;
    // (and with the scissors on, a phone's page keeps to its window by making the picture smaller: every row of the
    // bar is then taken from the picture, which had 172 px of a window of 771 left with the inks in their rows)
    const squeezes = !!(root && root.classList && root.classList.contains('toy'));
    if (onPicture || squeezes || (root && root.scrollHeight > win.innerHeight + 1)) bar.dataset.fit = 'tight';
    if (pop === 'inks' && bar.dataset.fit !== 'tight') setPop('');
  }
  if (win && win.addEventListener) win.addEventListener('resize', () => { if (isOn()) fit(); });
  // (the bar is as tall as what it holds, and that changes with the tool)
  if (win && typeof win.ResizeObserver === 'function') new win.ResizeObserver(() => { if (isOn()) fit(); }).observe(bar);
  // (a page that is put away or left before the store's 400 ms are over keeps its last line too: on a phone the
  // browser may not bring the page back)
  // (and the line that was under the pen as the page was left is a line of the drawing first: letGo)
  const keepOnLeave = () => { if (isOn()) letGo(); if (saveTimer) saveNow(); };
  if (win && win.addEventListener) { win.addEventListener('pagehide', keepOnLeave); win.addEventListener('blur', () => { if (isOn()) letGo(); }); }
  if (doc.addEventListener) doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') keepOnLeave(); });

  /**
   * A count with a key either side: { root, say() }. `hi`: the most, or a function that gives it now, as
   * { most, why } (why the count stops short of what the key goes to elsewhere: the key says it).
   */
  function stepper(label, lo, hi, step, get, put, show = (v) => String(v)) {
    const root = el(doc, 'span', { class: 'draw-step', role: 'group', 'aria-label': label });
    const less = el(doc, 'button', { class: 'draw-step-key', type: 'button', 'aria-label': `${label}: fewer` }, '−');
    const more = el(doc, 'button', { class: 'draw-step-key', type: 'button', 'aria-label': `${label}: more` }, '+');
    const val = el(doc, 'span', { class: 'draw-step-val' });
    const top = () => (typeof hi === 'function' ? hi() : { most: hi, why: '' });
    const say = () => {
      const v = get(), t = top();
      val.textContent = `${label} ${show(v)}`; less.disabled = v <= lo + 1e-9; more.disabled = v >= t.most - 1e-9;
      if (more.disabled && t.why) more.title = t.why; else more.removeAttribute('title');
    };
    less.addEventListener('click', () => { put(clamp(Math.round((get() - step) / step) * step, lo, top().most)); say(); });
    more.addEventListener('click', () => { put(clamp(Math.round((get() + step) / step) * step, lo, top().most)); say(); });
    root.append(less, val, more);
    say();
    return { root, say };
  }
  const pickedItem = () => (cur && pickedId ? cur.items.find((x) => x.id === pickedId) || null : null);
  /** A count of the thing that is chosen, or of the next one made: read, and changed (one step of undo). */
  const optOf = (type, key, own) => { const it = pickedItem(); return it && it.type === type ? it[own] : chosen[key]; };
  const setOpt = (type, key, own, v) => {
    chosen[key] = v; keepChosen();
    const it = pickedItem();
    if (it && it.type === type && cur && it[own] !== v) { mine(); replaceItem(cur, it.id, { ...it, [own]: v }); changed('option'); }
  };
  const turnsText = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2));
  /**
   * The most balls a period: eight, and for a cannon that is chosen no more than stay in the air at once (CANNON,
   * draw-motion.js: its balls last `life` periods each, as Solve timed them).
   */
  const BALLS_MOST = 8;
  const ballsMost = () => {
    const it = pickedItem();
    if (!it || it.type !== 'cannon') return { most: BALLS_MOST, why: '' };
    const fit = Math.max(it.n, Math.floor(CANNON.inAir / it.life + 1e-9));
    return fit < BALLS_MOST ? { most: fit, why: `Its balls fly ${it.life >= 10 ? Math.round(it.life) : Math.round(10 * it.life) / 10} periods each: more of them would crowd the way` } : { most: BALLS_MOST, why: '' };
  };
  const steppers = {
    beads: stepper('Beads', 0, 8, 1, () => optOf('stroke', 'beads', 'beads'), (v) => setOpt('stroke', 'beads', 'beads', v)),
    spokes: stepper('Spokes', 1, 12, 1, () => optOf('wheel', 'spokes', 'n'), (v) => setOpt('wheel', 'spokes', 'n', v)),
    turns: stepper('Turns', -4, 4, 0.25, () => optOf('wheel', 'turns', 'speed'), (v) => setOpt('wheel', 'turns', 'speed', v), turnsText),
    balls: stepper('Balls', 1, ballsMost, 1, () => optOf('cannon', 'balls', 'n'), (v) => setOpt('cannon', 'balls', 'n', v)),
    rings: stepper('Rings', 1, 6, 1, () => optOf('pulse', 'rings', 'n'), (v) => setOpt('pulse', 'rings', 'n', v)),
  };
  const OPTS = { pen: ['beads'], wheel: ['spokes', 'turns'], cannon: ['balls'], pulse: ['rings'], hand: [], eraser: [] };
  const typeOfTool = (t) => (t === 'pen' ? 'stroke' : t);

  function inkRow() {
    rowInks.textContent = '';
    const tc = curSet && curSet.on ? curSet.tc : null, n = tc && tc.n > 1 ? tc.n : 0, dark = deps.dark ? !!deps.dark() : true;
    const add = (ink, label) => {
      const b = el(doc, 'button', { class: 'draw-ink', type: 'button', role: 'radio', 'data-ink': ink, 'aria-checked': String(chosen.ink === ink), 'aria-label': label, title: label });
      b.style.setProperty('--draw-ink', inkCss(ink, tc, 0, dark));
      b.addEventListener('click', () => { setInk(ink); if (pop === 'inks') setPop(''); });
      rowInks.appendChild(b);
    };
    // (with colours in "Time + Color", as many inks as it has; else the eight of the page's palette)
    const count = n || 8;
    if (chosen.ink[0] === 'c' && Number(chosen.ink[1]) >= count) chosen.ink = 'c0';
    for (let c = 0; c < count; c++) add('c' + c, `Color ${c + 1}`);
    rowInks.appendChild(el(doc, 'span', { class: 'draw-gap', 'aria-hidden': 'true' }));
    for (const [ink, name] of DRAW_FIXED_INKS) add(ink, name);
    // (any other colour: the browser's own chooser, behind a wheel of colours; its middle is the colour it gave last)
    const ownLab = el(doc, 'label', { class: 'draw-own', title: 'Another color' });
    const own = el(doc, 'input', { type: 'color', 'aria-label': 'Another color', value: isOwnInk(chosen.ink) ? chosen.ink : '#7aa2ff' });
    own.addEventListener('input', () => setInk(own.value.toLowerCase()));
    ownLab.appendChild(own);
    rowInks.appendChild(ownLab);
  }

  function syncBar() {
    for (const t of DRAW_TOOLS) { toolKeys[t].setAttribute('aria-checked', String(chosen.tool === t)); toolKeys[t].tabIndex = chosen.tool === t ? 0 : -1; }
    rowOpts.textContent = '';
    for (const k of OPTS[chosen.tool] || []) { steppers[k].say(); rowOpts.appendChild(steppers[k].root); }
    rowOpts.hidden = !rowOpts.childElementCount;
    rowSize.hidden = chosen.tool === 'hand' || chosen.tool === 'eraser';
    rowInks.hidden = chosen.tool === 'hand' || chosen.tool === 'eraser';
    for (const b of rowInks.querySelectorAll('.draw-ink')) b.setAttribute('aria-checked', String(b.dataset.ink === chosen.ink));
    const ownLab = rowInks.querySelector('.draw-own');
    if (ownLab) {
      if (isOwnInk(chosen.ink)) { ownLab.dataset.on = '1'; ownLab.style.setProperty('--draw-ink', chosen.ink); }
      else { delete ownLab.dataset.on; ownLab.style.removeProperty('--draw-ink'); }
    }
    const tc = curSet && curSet.on ? curSet.tc : null, dark = deps.dark ? !!deps.dark() : true;
    for (const dot of [sizeDot, moreDot]) {
      dot.style.setProperty('--draw-ink', inkCss(chosen.ink, tc, 0, dark));
      dot.style.setProperty('--draw-d', `${clamp(chosen.sizePx, 2, 22)}px`);
      dot.style.opacity = String(chosen.alpha);
    }
    inkNow.style.setProperty('--draw-ink', inkCss(chosen.ink, tc, 0, dark));
    inkKey.hidden = rowInks.hidden;
    moreKey.hidden = rowSize.hidden && rowOpts.hidden;
    rowPops.hidden = inkKey.hidden && moreKey.hidden;
    if ((pop === 'inks' && inkKey.hidden) || (pop === 'more' && moreKey.hidden)) setPop('');
    undoKey.disabled = !cur || !canUndo(cur) || !!solving;
    redoKey.disabled = !cur || !canRedo(cur) || !!solving;
    clearKey.disabled = !cur || !cur.items.length || !!solving;
    bar.dataset.tool = chosen.tool;
    if (deps.stage) { if (isOn()) deps.stage.dataset.drawTool = chosen.tool; else delete deps.stage.dataset.drawTool; }
    sayState();
    fit();
  }
  /** The bar brought up to date after the frame that found it out of date (the view asks in the middle of a frame). */
  function barSoon() {
    if (barDue) return;
    barDue = true;
    const run = () => { barDue = false; if (isOn()) { inkRow(); syncBar(); } };
    if (typeof queueMicrotask === 'function') queueMicrotask(run); else setTimeout(run, 0);
  }

  /** What stands in the way of a closed picture, said in the bar; and whether Solve has anything to do. */
  function gaps() {
    if (!cur || !curSet) return null;
    const loop = !!(curSet.on && curSet.tc && curSet.tc.m > 1), g = gapsOf(folded(), curSet, curLocate, loop);
    // (a cannon on a pattern where no way closes is not open: nothing can be done for it)
    const never = g.cannons.filter((c) => c.never).length, open = g.cannons.filter((c) => !c.closed && !c.never).length, closed = g.cannons.length - open - never;
    const seams = g.wheels.filter((w) => w.seam > 1e-9).length + g.beads.filter((b) => b.seam > 1e-9).length;
    return { loop, g, open, closed, never, seams, todo: open + seams, moving: g.cannons.length + g.wheels.length + g.beads.length + cur.items.filter((x) => x.type === 'pulse').length };
  }
  const NOT_KEPT = {
    none: 'This browser gives the page no place to keep a drawing: it lasts until the page is closed.',
    full: 'The browser\'s store for this page is full: this drawing lasts until the page is closed.',
    refused: 'The browser would not keep this drawing: it lasts until the page is closed.',
  };
  function sayState() {
    const why = cur ? cur.notKept || '' : '';
    lost.hidden = !why;
    if (why) lost.title = NOT_KEPT[why] || NOT_KEPT.refused; else lost.removeAttribute('title');
    if (solving) return;
    const s = gaps();
    if (!s) { chip.textContent = ''; solveKey.hidden = true; rowState.hidden = lost.hidden; return; }
    const problem = deps.currentLoopProblem?.();
    if (problem) {
      solveKey.hidden = true;
      chip.textContent = 'No loop found';
      chip.title = problem;
      rowState.hidden = false;
      return;
    }
    solveKey.hidden = !s.todo;
    bar.dataset.loop = s.loop ? '1' : '0';
    if (!s.moving) chip.textContent = '';
    else if (s.never && !s.todo) chip.textContent = 'No cannon loop';
    else {
      const head = s.loop ? `loop ${DRAW_PERIOD} s` : 'free';
      chip.textContent = s.todo ? `${head} · gap ${gapText(s.g.worst)}` : s.closed ? `${head} · closed` : head;
    }
    chip.title = s.never && !s.todo ? 'This pattern has no translation that can return a ball to its cannon.' : '';
    rowState.hidden = !chip.textContent && solveKey.hidden && lost.hidden;
  }

  function setTool(t) {
    if (!DRAW_TOOLS.includes(t)) return;
    endStroke(false); stand = null; view.setLive(null);
    if (pop) setPop('');
    chosen.tool = t; keepChosen();
    const it = pickedItem();
    if (it && it.type !== typeOfTool(t)) pick(null);
    syncBar();
    view.touch();
    if (deps.redraw) deps.redraw();
  }
  function setInk(ink) {
    chosen.ink = ink; keepChosen();
    const it = pickedItem();
    if (it && cur && it.ink !== ink && chosen.tool !== 'eraser' && chosen.tool !== 'hand') { mine(); replaceItem(cur, it.id, { ...it, ink }); changed('ink'); }
    syncBar();
  }
  sizeIn.addEventListener('input', () => { chosen.sizePx = Number(sizeIn.value) || 6; keepChosen(); syncBar(); });
  alphaIn.addEventListener('input', () => { chosen.alpha = clamp(Number(alphaIn.value) || 1, 0.05, 1); keepChosen(); syncBar(); });

  /** The drawing has changed: the picture, the store, the bar. */
  function changed(what) {
    view.touch();
    if (deps.redraw) deps.redraw();
    save();
    syncBar();
    if (deps.onAct) deps.onAct(what);
  }
  const afterHistory = () => { if (pickedId && !cur.items.some((x) => x.id === pickedId)) pick(null); };
  const doUndo = () => { if (cur && !solving && undo(cur)) { mine(); afterHistory(); changed('undo'); } };
  const doRedo = () => { if (cur && !solving && redo(cur)) { mine(); afterHistory(); changed('redo'); } };
  const doClear = () => { if (cur && !solving && clearDrawing(cur)) { mine(); pick(null); changed('clear'); } };
  undoKey.addEventListener('click', doUndo);
  redoKey.addEventListener('click', doRedo);
  clearKey.addEventListener('click', doClear);
  solveKey.addEventListener('click', () => { solve(); });

  // ---- the hand ---------------------------------------------------------------------------------------------
  /** The picture's point under the hand as a point of the piece's frame, and how many pixels a length is there. */
  function under(fr, at) {
    if (!at || !at.p) return null;
    const P = fr.toPiece(at.p), scale = fr.scaleAt(at.p);
    return scale > 0 && Number.isFinite(scale) && P.every(Number.isFinite) ? { P, scale } : null;
  }
  const styleNow = (scale) => ({ ink: chosen.ink, w: chosen.sizePx / scale, a: chosen.alpha, beads: chosen.beads, speed: 1, r: 0 });

  function endStroke(keep) {
    const s = stroke;
    stroke = null;
    if (!s) return;
    view.setLive(null);
    if (!keep || !cur) return;
    const item = makeStroke(curKind, thinLine(curKind, s.line.raw, THIN_PX / s.scale), s.style);
    if (!item) return;
    mine();
    addItem(cur, item);
    pick(item.id);
    changed('stroke');
  }

  /** What stands under the eraser goes; 1 where something went (one step of undo), else 0. */
  function erase(fr, u) {
    if (!cur) return 0;
    const ids = hitItems(folded(), fr.set, fr.locate, u.P, Math.max(6, 0.5 * chosen.sizePx + 5) / u.scale);
    if (!ids.length) return 0;
    mine(); removeItems(cur, ids); if (ids.includes(pickedId)) pick(null); changed('erase');
    return 1;
  }

  /** How far a press of this hand may move and still be a tap. */
  const slopOf = (hand) => (hand === 'touch' ? TOUCH_TAP_PX : TAP_PX);
  /** The thing that is being stood, as the hand has it now: from the press at s.P to the point P1. */
  function standing(fr, s, P1) {
    const kind = fr.kind, way = toward(kind, s.P, P1), far = way.d ? way.s : 0, tap = !(far * s.scale > slopOf(s.hand));
    const w = chosen.sizePx / s.scale, base = { ink: chosen.ink, a: chosen.alpha }, D = tap ? null : way.d;
    if (s.type === 'wheel') {
      const r = tap ? WHEEL_TAP_PX / s.scale : far;
      return makeElement(kind, 'wheel', s.P, D, { ...base, w: Math.min(w, 0.4 * r), r, n: chosen.spokes, speed: chosen.turns });
    }
    if (s.type === 'cannon') {
      // (a ball flies four times as far as the drag is long, in one period; a ball is a little wider than the line)
      const reach = tap ? CANNON_TAP_PX / s.scale : 4 * far;
      return makeElement(kind, 'cannon', s.P, D, { ...base, w, r: Math.max(1.4 * w, 5 / s.scale), n: chosen.balls, speed: reach, life: 1 });
    }
    return makeElement(kind, 'pulse', s.P, D, { ...base, w, n: chosen.rings, speed: tap ? PULSE_TAP_PX / s.scale : far, life: 1 });
  }
  const showStanding = (fr, item, type) => {
    const f = foldItem(item, fr.set, fr.locate);
    view.setLive({ items: [f], ways: type === 'cannon' ? [f] : [], rev: ++liveRev });
  };
  /** The chosen thing as the hand has it now, in place of the one that stands (which is not drawn meanwhile). */
  const showHeld = (fr, item) => {
    const f = foldItem(item, fr.set, fr.locate);
    view.setLive({ items: [f], ways: item.type === 'cannon' ? [f] : [], hide: new Set([item.id]), rev: ++liveRev });
  };

  /**
   * What a press at `u` takes the chosen thing `own` by, or null: by the one copy that shows its two places, where
   * the picture shows that copy (the view's frame says). Every other place of the picture is free: a stroke begun
   * there stands a new thing, as it did, however many copies the pattern has.
   */
  const gripOf = (fr, own, u) => {
    // (where the press and each place stand on the screen, as the picture shows them)
    const at = fr.screenAt(u.P);
    if (!at) return null;
    return gripOn(fr.kind, own, pickedM, u.P, (X) => { const s = fr.screenAt(X); return s ? Math.hypot(s[0] - at[0], s[1] - at[1]) / GRIP_PX : Infinity; });
  };
  // (two symmetries show one copy where they put its middle within a tenth of the piece's room of each other)
  const sameTol = (set) => (set && set.room > 0 ? 0.1 * set.room : 1e-6);
  // (the thing of the tool in hand that a press at u is on, the last made first, and the copy of it whose middle is
  // nearest the press: { hit, near: { M, at } }; or null where the press is on none)
  const tapOn = (fr, u, tool) => {
    const ids = hitItems(folded(), fr.set, fr.locate, u.P, HIT_PX / u.scale);
    const hit = ids.map((id) => cur.items.find((x) => x.id === id)).find((x) => x && x.type === tool);
    return hit ? { hit, near: copyNear(fr.set, fr.locate, hit.at, u.P, Infinity) } : null;
  };
  const handOf = (ev) => (ev && ev.pointerType === 'pen' ? 'pen' : ev && ev.pointerType === 'touch' ? 'touch' : 'mouse');
  /**
   * The hand is gone without a word: the window was left or put away, and a press whose release goes elsewhere never
   * ends here. A line stays as far as it was drawn; a thing half stood is not stood; what the eraser took stays
   * taken. Nothing is left that would refuse the next press: until Mon 14 Dec 2026 a mark whose end was lost stood
   * open for good, and no pointer could make another.
   */
  function letGo() {
    if (stroke) endStroke(true);
    if (stand) { const s = stand; stand = null; view.setLive(null); if (s.type !== 'eraser' && deps.redraw) deps.redraw(); }
    penId = null;
  }
  function onPaintStart(at, pointerId, xy, t, ev) {
    if (solving) return;
    const hand = handOf(ev);
    if (hand === 'pen') {
      // (a finger that was making a mark when the pencil came down is the hand that holds the pencil: its mark goes)
      if (stroke && stroke.hand === 'touch') endStroke(false);
      if (stand && stand.hand === 'touch') onPaintEnd(stand.id, false, null, 0, null);
      penId = pointerId;
    } else if (hand === 'touch' && (penId !== null || clock() - penUpAt < PALM_MS)) return;
    // (one mark at a time: the pointer that began it makes it, and one that comes down meanwhile makes none. But a
    // mouse is one thing and so is a pencil: where it comes down while a mark of its own is in the making, that
    // mark's end never came, its release having gone to another window, and the mark ends here)
    const open = stroke || stand;
    if (open) { if (hand === 'touch' || open.hand !== hand) return; letGo(); if (hand === 'pen') penId = pointerId; }
    const fr = frame(), u = fr && under(fr, at);
    if (!u) return;
    const tool = chosen.tool;
    if (tool === 'eraser') { stroke = null; stand = { id: pointerId, hand, type: 'eraser', took: 0 }; stand.took += erase(fr, u); return; }
    if (tool === 'pen') {
      stroke = { id: pointerId, hand, line: beginLine(fr.set, fr.locate, u.P), px: [xy[0], xy[1]], style: styleNow(u.scale), scale: u.scale, far: 0, t0: clock() };
      pick(null);
      view.setLive({ parts: stroke.line.parts, style: stroke.style, rev: ++liveRev });
      return;
    }
    if (tool === 'wheel' || tool === 'cannon' || tool === 'pulse') {
      // (the thing that is chosen is in the hand where the press is on its middle or on its end, the two places the
      // picture marks on one copy of it: the middle carries it, the end gives it its size and its heading again. His
      // note, Mon 14 Dec 2026, 16:26: "I need to have editing for the wheels, like selecting a wheel. I should be
      // able to … move it around." A tap anywhere else on a thing of this kind chooses it, with the two places on
      // the copy under the tap; on the copy that has them it lets the thing go. A stroke begun anywhere but on the
      // two places stands a new thing, as it did. So a wheel can still be stood inside a wheel)
      const own = pickedItem(), grip = own && own.type === tool ? gripOf(fr, own, u) : null;
      if (grip) { stand = { id: pointerId, hand, type: tool, P: u.P, scale: u.scale, at: [xy[0], xy[1]], hit: own.id, item: null, moved: 0, grip, of: own }; return; }
      const on = tapOn(fr, u, tool), hit = on && on.hit;
      stand = { id: pointerId, hand, type: tool, P: u.P, scale: u.scale, at: [xy[0], xy[1]], hit: hit ? hit.id : null, item: null, moved: 0 };
      if (hit) {
        // (what a tap here will do: `same`, it is on the copy that has the two places; `copy`, the copy under it)
        const near = on.near;
        stand.same = hit.id === pickedId && !!near && sameCopy(fr.kind, hit, near.M, pickedM, sameTol(fr.set));
        stand.copy = near ? near.M : null;
      } else { stand.item = standing(fr, stand, u.P); if (stand.item) showStanding(fr, stand.item, tool); }
    }
  }
  /** One more place of the line under the pen; true where the line grew by it. */
  function lineTo(fr, at, xy) {
    const u = under(fr, at);
    if (!u) return false;
    const d = Math.hypot(xy[0] - stroke.px[0], xy[1] - stroke.px[1]);
    if (d < LEAST_MOVE_PX) return false;
    // (how far the hand went, as a length of the surface: by the smaller of the chart's sizes at the two ends)
    const grew = extendLine(stroke.line, u.P, d / Math.min(u.scale, stroke.lastScale || u.scale));
    stroke.px = [xy[0], xy[1]]; stroke.lastScale = u.scale; stroke.far += d;
    return grew;
  }
  function onPaintMove(from, to, pointerId, xy, t, ev) {
    if (solving) return;
    const fr = frame();
    if (!fr) return;
    if (stroke && stroke.id === pointerId) {
      // (a pencil, and a fast mouse, report several places between two frames: every one is a place of the line)
      const more = ev && deps.placeOf && typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
      let grew = false;
      if (more && more.length > 1) {
        for (const e of more) { const pl = deps.placeOf(e); if (pl && pl.at) grew = lineTo(fr, pl.at, pl.xy) || grew; }
      } else grew = lineTo(fr, to, xy);
      if (grew) view.setLive({ parts: stroke.line.parts, style: stroke.style, rev: ++liveRev });
      return;
    }
    const u = under(fr, to);
    if (!u) return;
    if (!stand || stand.id !== pointerId) return;
    if (stand.type === 'eraser') { stand.took += erase(fr, u); return; }
    stand.moved = Math.max(stand.moved, Math.hypot(xy[0] - stand.at[0], xy[1] - stand.at[1]));
    if (stand.hit && stand.moved <= slopOf(stand.hand)) return;
    if (stand.grip) {
      // (by where the hand is now, from where it took hold: the hand brought back puts the thing back. A place the
      // numbers do not carry leaves it where it last was)
      const g = stand.grip, next = g.what === 'move'
        ? movedItem(fr.kind, stand.of, g.M, slide(fr.kind, stand.P, u.P))
        : sizedItem(fr.kind, stand.of, g.M, u.P, SIZE_LEAST_PX / stand.scale);
      if (next) { stand.item = next; showHeld(fr, next); }
      return;
    }
    stand.hit = null;
    stand.item = standing(fr, stand, u.P);
    if (stand.item) showStanding(fr, stand.item, stand.type);
  }
  /**
   * The hand has let go. Or a second finger has come down (pattern-gestures.js ends the first finger's stroke with no
   * place: `at` and `xy` are null): the two hold the picture between them now, as with every print, and what the first
   * had begun was the start of that and no mark of his. A line that young or that short is dropped, a thing half
   * stood is not stood, and what the eraser took in that touch comes back. A line he had been drawing stays.
   */
  function onPaintEnd(pointerId, wasTap, at, unit, xy) {
    if (pointerId === penId) { penId = null; penUpAt = clock(); }
    // (a pointer that made no mark, the hand that holds the pencil or one that came down during a mark, ends none)
    if (!(stroke && stroke.id === pointerId) && !(stand && stand.id === pointerId)) return;
    // (with the scissors on, a tap on one of the cut view's marks chooses that mark, as it does under the Jets: the
    // press was no mark of his, and goes the way of a touch that a second finger took. But a tap on a thing of the
    // tool in hand, or on the chosen thing's two places, is the thing's (Mon 14 Dec 2026): on ∗2222's opening view a
    // mark is within reach of about a quarter of the picture and of up to a sixth of a thing, and a thing there was
    // chosen by one tap and not by the next. With another tool in hand the same tap chooses the mark)
    const onThing = !!(stand && stand.id === pointerId && (stand.hit || stand.grip));
    const cut = !onThing && !!(wasTap && at && at.p && (stroke || stand) && deps.cutTap && deps.cutTap(at.p, unit));
    const taken = cut || (at == null && xy == null && wasTap === false);
    if (stroke && stroke.id === pointerId) { endStroke(!(taken && (clock() - stroke.t0 < TAKEN_MS || stroke.far < TAKEN_PX))); return; }
    if (!stand || stand.id !== pointerId) return;
    const s = stand;
    stand = null;
    view.setLive(null);
    if (s.type === 'eraser') {
      if (taken && cur && s.took) { for (let i = 0; i < s.took; i++) undo(cur); cur.future.length = Math.max(0, cur.future.length - s.took); changed('erase-back'); }
      return;
    }
    if (!cur || taken) { if (deps.redraw) deps.redraw(); return; }
    if (s.grip && s.item) {
      // (the chosen thing where the hand left it: one step of undo. What Solve had found for it is to find again)
      mine();
      replaceItem(cur, s.of.id, s.item);
      changed(s.grip.what);
      return;
    }
    // (a press that did not move: on a thing of this kind it chooses that thing, with its two places on the copy
    // under the press; on the copy of the chosen one that has them it lets the thing go, so that the ring and the two
    // places leave the picture. No press on a thing does nothing)
    if (s.grip) { if (s.moved <= slopOf(s.hand)) pick(null); syncBar(); view.touch(); if (deps.redraw) deps.redraw(); return; }
    if (s.hit) { if (s.hit === pickedId && s.same) pick(null); else pick(s.hit, s.copy); syncBar(); view.touch(); if (deps.redraw) deps.redraw(); return; }
    if (!s.item) return;
    mine();
    addItem(cur, s.item);
    pick(s.item.id);
    changed(s.type);
  }

  // ---- Solve ------------------------------------------------------------------------------------------------
  /**
   * Every wheel that leaves a seam gets the nearest speed that closes; every cannon whose way is open is moved until
   * it closes. The cannons' Newton steps are shown one after another. Resolves to { closed, failed, steps, gap,
   * wheels }, or to null where there was nothing to stand on.
   */
  function solve({ show = true } = {}) {
    const fr = frame();
    if (!fr || !cur || solving) return Promise.resolve(null);
    // Never solve on the unshifted fallback after the requested plan failed.
    const problem = deps.currentLoopProblem?.();
    if (problem) return Promise.resolve({ closed: 0, failed: 1, problem });
    const plans = [], changes = [];
    for (const f of foldedItems(cur, fr.set, fr.locate)) {
      const it = f.of;
      if (it.type === 'wheel' && fr.loop) { const next = closeWheel(it); if (next.speed !== it.speed) changes.push([it.id, next]); }
      if (it.type === 'stroke' && it.beads > 0 && fr.loop && Math.abs(it.speed - Math.round(it.speed)) > 1e-9) changes.push([it.id, { ...it, speed: Math.round(it.speed) || (it.speed < 0 ? -1 : 1) }]);
      if (it.type === 'cannon' && !f.closed) plans.push({ f, res: solveCannon(fr.set, fr.locate, f, DRAW_PERIOD) });
    }
    const wheels = changes.length;
    const finish = () => {
      let closed = 0, failed = 0, steps = 0, gap = 0;
      for (const p of plans) {
        if (!p.res.ok) { failed++; continue; }
        closed++; changes.push([p.f.id, unfolded(fr.kind, p.res.el)]);
        steps = Math.max(steps, p.res.steps.length - 1); gap = Math.max(gap, p.res.gap);
      }
      solving = null;
      view.setLive(null);
      if (changes.length) { mine(); replaceItems(cur, changes); }
      changed('solve');
      if (plans.length) {
        if (failed) {
          chip.textContent = closed ? `${closed} closed · ${failed} failed` : 'No cannon loop found';
          chip.title = plans.find(p => !p.res.ok).res.why;
        } else {
          chip.textContent = `${fr.loop ? `loop ${DRAW_PERIOD} s` : 'free'} · closed in ${steps} step${steps === 1 ? '' : 's'}`;
        }
      }
      return { closed, failed, steps, gap, wheels };
    };
    const most = plans.reduce((n, p) => Math.max(n, p.res.ok ? p.res.steps.length : 0), 0);
    if (!show || !most || typeof setTimeout !== 'function') return Promise.resolve(finish());
    // (the steps, shown: each cannon where the step has it, its way dashed, and how far it still is from closing)
    solving = { k: 0 };
    syncBar();
    solveKey.disabled = true;
    const hide = new Set(plans.filter((p) => p.res.ok).map((p) => p.f.id));
    return new Promise((done) => {
      const tick = () => {
        const k = solving.k, items = [];
        let gap = 0;
        for (const p of plans) {
          if (!p.res.ok) continue;
          const st = p.res.steps[Math.min(k, p.res.steps.length - 1)];
          gap = Math.max(gap, st.gap);
          items.push(restand(fr.set, fr.locate, { ...p.f, speed: st.len / p.f.life, closed: null }, st.q, st.dir));
        }
        view.setLive({ items, ways: items, hide, rev: ++liveRev });
        if (deps.redraw) deps.redraw();
        chip.textContent = `step ${Math.min(k, most - 1)} · gap ${gapText(gap)}`;
        if (k >= most - 1) { setTimeout(() => { solveKey.disabled = false; done(finish()); }, 2 * SOLVE_STEP_MS); return; }
        solving.k++;
        setTimeout(tick, SOLVE_STEP_MS);
      };
      tick();
    });
  }

  // ---- keys -------------------------------------------------------------------------------------------------
  function onKey(ev) {
    if (!isOn()) return;
    // (Escape shuts what stands open behind a key of the bar, and does nothing else that time)
    if (ev.key === 'Escape' && pop) { setPop(''); ev.preventDefault(); ev.stopPropagation(); return; }
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && (ev.key === 'z' || ev.key === 'Z')) { ev.preventDefault(); if (ev.shiftKey) doRedo(); else doUndo(); }
  }
  if (doc.addEventListener) doc.addEventListener('keydown', onKey);

  inkRow();
  syncBar();

  return {
    /** A drag on the picture draws (or stands a thing, or erases): every tool but the hand. */
    isPainting: () => isOn() && chosen.tool !== 'hand' && !solving,
    onPaintStart, onPaintMove, onPaintEnd,
    itemsFor,
    /** The thing the bar's counts belong to, for the view to ring (a moving thing, while its own tool is up). */
    picked: () => (isOn() && pickedId && chosen.tool !== 'hand' && chosen.tool !== 'eraser' && chosen.tool !== 'pen' ? pickedId : null),
    /** And the copy of it that shows the two places a hand takes it by: the pattern's symmetry to that copy, or null for the copy he made. */
    pickedCopy: () => pickedM,
    /** The print, the surface, the assignment or the theme has changed. */
    sync: () => {
      const on = isOn();
      bar.hidden = !on;
      if (!on) { endStroke(false); stand = null; penId = null; view.setLive(null); saveNow(); if (pop) setPop(''); fit(); if (deps.stage) delete deps.stage.dataset.drawTool; return; }
      frame(); inkRow(); syncBar();
    },
    /** The view has a new piece (another surface, another shape, another assignment). */
    onSet: () => { if (isOn()) barSoon(); },
    setTool, setInk, solve, undo: doUndo, redo: doRedo, clear: doClear,
    /** For a check, and for the page's own interface: what is chosen, set from outside. */
    set: (o) => {
      for (const k of Object.keys(o || {})) if (k in chosen && k !== 'tool' && k !== 'ink' && Number.isFinite(o[k])) chosen[k] = o[k];
      sizeIn.value = String(chosen.sizePx); alphaIn.value = String(chosen.alpha);
      syncBar();
    },
    state: () => {
      const s = isOn() ? gaps() : null, n = (t) => (cur ? cur.items.filter((x) => x.type === t).length : 0);
      return {
        on: isOn(), tool: chosen.tool, ink: chosen.ink, sizePx: chosen.sizePx, alpha: chosen.alpha, picked: pickedId, sig: curSig,
        items: cur ? cur.items.length : 0, strokes: n('stroke'), wheels: n('wheel'), cannons: n('cannon'), pulses: n('pulse'), starter: !!(cur && cur.starter),
        canUndo: !!(cur && canUndo(cur)), canRedo: !!(cur && canRedo(cur)), loop: !!(s && s.loop), solving: !!solving,
        gap: s ? s.g.worst : 0, open: s ? s.open : 0, closed: s ? s.closed : 0, seams: s ? s.seams : 0, never: s ? s.never : 0,
        chip: chip.textContent, solveShown: !solveKey.hidden, fit: bar.dataset.fit || '', pop,
        notKept: cur ? cur.notKept || '' : '', notKeptShown: !lost.hidden && !rowState.hidden,
      };
    },
    /** For a check: what a press at this place of the window would take the chosen thing by, 'move', 'size' or ''. */
    gripAt: (clientX, clientY) => {
      const fr = frame(), pl = fr && deps.placeOf ? deps.placeOf({ clientX, clientY }) : null, u = pl ? under(fr, pl.at) : null, own = pickedItem();
      const g = u && own && own.type === chosen.tool ? gripOf(fr, own, u) : null;
      return g ? g.what : '';
    },
    /** For a check: the things of the tool in hand that a press at this place of the window would be on (a tap there chooses the first), their ids. */
    hitAt: (clientX, clientY) => {
      const fr = frame(), pl = fr && deps.placeOf ? deps.placeOf({ clientX, clientY }) : null, u = pl ? under(fr, pl.at) : null;
      if (!u || !cur) return [];
      return hitItems(folded(), fr.set, fr.locate, u.P, HIT_PX / u.scale).filter((id) => { const x = cur.items.find((y) => y.id === id); return !!x && x.type === chosen.tool; });
    },
    /**
     * For a check: where a tap at this place of the window would put the two places, the middle of that copy as a place
     * of the window, [x, y]; null where the press is on no thing of the tool in hand, or the picture does not show it.
     */
    copyAt: (clientX, clientY) => {
      const fr = frame(), pl = fr && deps.placeOf ? deps.placeOf({ clientX, clientY }) : null, u = pl ? under(fr, pl.at) : null;
      const on = u && cur ? tapOn(fr, u, chosen.tool) : null, s = on && on.near ? fr.screenAt(on.near.at) : null;
      return s ? [clientX - pl.xy[0] + s[0], clientY - pl.xy[1] + s[1]] : null;
    },
    /** For a check: the drawing's things as they are kept, and as the piece has them. */
    items: () => (cur ? cur.items : []),
    folded,
    saveNow,
  };
}
