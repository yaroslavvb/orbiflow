// ahead.js — Draw-ahead frame scheduler (requestFrame/cancelFrame): runs callbacks in a post-rAF task so heavy
// rendering completes before the next BeginMainFrame deadline; setFramesAhead(false) reverts to direct rAF.

import { defineFlag, flag } from './flags.js';

/**
 * How many ms the next picture's work stays behind the browser's own for this frame. 0, as it is: it follows at once. For a trial on his laptop (?opt=ahead.wait:4), whose losses under Play are the
 * window server's (Sun 27 Dec 2026, 20:29: "a significant number of hitches"): it had nothing new to show for a refresh, with every picture of the page there in time. It lays the screen together on the
 * same card, for the next refresh, just when a picture's work begins there; begun some ms later, that work leaves it the card first. Whether that is worth the time that the picture loses, only his
 * card says.
 */
defineFlag('ahead.wait', 0, { type: 'number', min: 0, max: 8, desc: 'How many ms the next picture\'s work stays behind the browser\'s own for this frame (a trial)' });

let on = true;                    // false: a callback runs inside requestAnimationFrame, as the browser calls it
let port = null, posted = false, postSeq = 0, queue = [], nextId = 1;
const waiting = new Map();        // our id -> { id, cb, raf, t }
const looking = new Set();        // the browser's ids of the frames asked for through requestBeat
let continuation = null;          // reserved refresh offered only to the callback currently running
let handover = null;              // (told of every frame the browser asked for: its time, and how long after it the page answered)
let lastT = -1;
let clock = null, clockT = -1;    // (told of every frame in which the browser called a loop of the page, drawn in or not: its time, once)
let restFrom = 0, restedMs = 0;   // (since when no loop of the page waits for a frame, and how long that had lasted when one asked again)
let inputRescueBound = false;
let press = null;                 // (told of every press and lift, before the page's own listeners are)
const worked = { t: -1, from: 0, to: 0 };
/** The newest frame after which the page's loops drew: its time, and from when to when they were at it, whichever of them it was. */
export const lastWork = () => worked;
const begun = { t: -1, from: 0 };
/** When the page's loops began with the frame of time `t`, whichever of them was the first: what that one does is no late start of the next. (Now, where they draw inside the browser's own frame) */
export const begunWith = (t) => (begun.t === t ? begun.from : performance.now());
let begins = null, ends = null, begunT = -1;    // (told as the work of a picture begins, before any loop has given the card anything of it, and as all of it is done: card-line.js)
function begin(t) { if (begins && t !== begunT) { begunT = t; try { begins(); } catch (err) { report(err); } } }
function beat(t) { if (clock && t !== clockT) { clockT = t; clock(t, restedMs); restedMs = 0; } }
function noteRest() { if (clock && !waiting.size && !looking.size) restFrom = performance.now(); }
function endRest() { if (restFrom > 0) { restedMs += performance.now() - restFrom; restFrom = 0; } }
/** How long no loop of the page has waited for a frame, ms; 0 while one does. */
export const restedFor = () => (restFrom > 0 ? performance.now() - restFrom : 0);
function hasPostTask() {
  return typeof scheduler === 'object' && scheduler !== null && typeof scheduler.postTask === 'function';
}
function canDefer() {
  return hasPostTask() || typeof MessageChannel === 'function';
}
// Chromium's DeferRendererTasksAfterInput pauses ALL renderer JS tasks (including MessageChannel
// and user-blocking scheduler.postTask!) between a discrete input event (MouseDown/MouseUp/etc.)
// and the next BeginMainFrame commit. If discrete input arrives in the sub-millisecond window
// after BeginMainFrame::commit but before flush() gets its turn, flush() is starved for a full
// 16.67 ms vsync and misses scheduling the next frame's rAF (real dropped frame + 17+ ms skip).
// Input events never dispatch after FireAnimationFrame inside BeginMainFrame, so any trusted
// discrete input that arrives while `posted && queue.length` is strictly post-commit and can
// safely flush the draw-ahead queue immediately before DeferRendererTasksAfterInput pauses tasks.
// The same inputs rescue the end-of-frame clock (vsync.js, createFrameEndClock), from this one list.
export const RESCUE_INPUT_TYPES = Object.freeze(['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel', 'keydown', 'keyup']);
function rescueOnInput(ev) {
  if (!ev || !ev.isTrusted) return;
  if (posted && queue.length) flush();
  if (press && /^(?:pointer|mouse)/.test(ev.type)) press(ev);
}
function bindInputRescue() {
  if (inputRescueBound || typeof window !== 'object' || !window || typeof window.addEventListener !== 'function') return;
  inputRescueBound = true;
  const opts = { capture: true, passive: true };
  for (const type of RESCUE_INPUT_TYPES) {
    window.addEventListener(type, rescueOnInput, opts);
  }
}

function report(err) {
  if (typeof reportError === 'function') reportError(err);
  else setTimeout(() => { throw err; });
}
// (the frame the browser asked for is out of the way now: its callbacks, and what the browser itself did to hand
// the picture over. How long that took, from the frame's own time, is what the page can know of being in time.)
function tellHandover(list) {
  if (handover && list.length && list[0].t !== lastT && list.some((e) => e.cb)) {
    lastT = list[0].t;
    handover(lastT, performance.now() - lastT, list[0].rafLagMs);
  }
}
function flush() {
  posted = false;
  const list = queue;
  queue = [];
  tellHandover(list);
  if (list.length) { begun.t = list[0].t; begun.from = performance.now(); }
  if (list.some((e) => e.cb)) begin(list[0].t);
  const from = performance.now();
  for (let i = 0; i < list.length; i++) {
    const e = list[i], cb = e.cb;
    if (!cb) continue;
    e.cb = null;
    waiting.delete(e.id);
    const saved = continuation;
    continuation = e.next;
    try { cb(e.t); } catch (err) { report(err); }
    finally {
      if (continuation) cancelAnimationFrame(continuation.raf);
      continuation = saved;
    }
  }
  if (ends) ends();
  if (list.length) { worked.t = list[0].t; worked.from = from; worked.to = performance.now(); }
  noteRest();
}
/** The task after the browser's frame: its handover is told of, and what waited for it is drawn, at once or `ahead.wait` ms from now. Until then it can be asked for (flush), as by a press or an older beat's picture. */
function takeTurn(gen) {
  if (!posted || gen !== postSeq) return;
  const ms = flag('ahead.wait');
  if (!(ms > 0)) { flush(); return; }
  tellHandover(queue);
  const go = () => { if (posted && gen === postSeq) flush(); };
  if (hasPostTask()) scheduler.postTask(go, { priority: 'user-blocking', delay: ms }).catch(report); else setTimeout(go, ms);
}
function post() {
  if (posted) return;
  posted = true;
  const gen = ++postSeq;
  bindInputRescue();
  // Prefer Prioritized Task Scheduling at user-blocking priority when available (Chrome/Edge),
  // falling back to MessageChannel on Safari/WebKit and older runtimes.
  if (hasPostTask()) {
    scheduler.postTask(() => takeTurn(gen), { priority: 'user-blocking' }).catch(report);
    return;
  }
  // (made at the first use, and never in a test under node: an open port keeps a process alive)
  if (!port) {
    const ch = new MessageChannel();
    ch.port1.onmessage = ({ data }) => takeTurn(data);
    if (typeof ch.port1.unref === 'function') ch.port1.unref();
    port = ch.port2;
  }
  port.postMessage(gen);
}

/** True when a draw-ahead task is posted after rAF commit and waiting to flush. */
export function isFrameHandoverPending() {
  return posted && queue.length > 0;
}

function arrive(e, t, rafLagMs = performance.now() - t) {
  e.raf = 0;
  // A delayed post for the intervening beat must not swallow the draw
  // beat. Finish only older work, retaining its actual handover delay.
  if (posted && queue.length && queue[0].t < t) flush();
  if (!e.cb) return;
  beat(t);
  e.t = t;
  e.rafLagMs = rafLagMs;
  if (e.reserve) {
    const slot = e.next = { cb: e.cb, raf: 0, entry: null };
    slot.raf = requestAnimationFrame((nextT) => {
      // Record callback entry before rescuing work from the older beat.
      const lag = performance.now() - nextT;
      if (e.cb) flush();
      if (slot.entry) arrive(slot.entry, nextT, lag);
    });
  }
  queue.push(e);
  post();
}

/** Draw after commit. A paced loop can book the next refresh before the
 * intervening beat's task. Only its own synchronous re-request can use it. */
export function requestFrame(cb, reserve = false) {
  if (!on || !canDefer()) return requestBeat(cb);
  endRest();
  bindInputRescue();
  const e = { id: nextId++, cb, raf: 0, t: 0, reserve, next: null };
  waiting.set(e.id, e);
  if (continuation && continuation.cb === cb) {
    e.raf = continuation.raf;
    continuation.entry = e;
    continuation = null;
  } else {
    e.raf = requestAnimationFrame((t) => arrive(e, t));
  }
  return -e.id;
}
/**
 * As requestAnimationFrame(cb), and cb(t) runs inside the frame: for a loop that looks on while another one draws (the
 * hand's turn in Zip it up, drawn by the stage there). The clock is told of the beat, as of every frame a loop asks for,
 * and while such a loop waits the page is not at rest. (Until Wed 23 Dec 2026 it was, to the clock: the first pictures of
 * every flick in Zip it up came after "a rest" as long as the drag before it, and nothing late in them was counted.)
 */
export function requestBeat(cb) {
  endRest();
  const id = requestAnimationFrame((t) => { looking.delete(id); beat(t); begin(t); cb(t); if (ends) ends(); noteRest(); });
  looking.add(id);
  return id;
}
/** As cancelAnimationFrame(id), for an id that requestFrame or requestBeat gave. */
export function cancelFrame(id) {
  if (!(id < 0)) {
    if (id) cancelAnimationFrame(id);
    if (looking.delete(id)) noteRest();
    return;
  }
  const e = waiting.get(-id);
  if (!e) return;
  if (e.raf) cancelAnimationFrame(e.raf);
  if (e.next) cancelAnimationFrame(e.next.raf);
  e.cb = null;
  waiting.delete(e.id);
  noteRest();
}
/** `begun()` is called as the work of each picture begins, whichever loop draws it, before the first of them has drawn anything; and `done()` after the last of them. */
export function onPicture(begun, done) { begins = begun; ends = done; }
/** fn(ev) is told of every press and lift of a finger or a button as the browser tells the page of it, before any listener of the page's own (loop.js). */
export function onPress(fn) { press = typeof fn === 'function' ? fn : null; }
/** The browser is asked once more for the frame that a loop waits for: Chrome on Android gives one at the next refresh if it is asked while it tells the page of a finger. */
export function askAtOnce() { if (waiting.size || looking.size) requestAnimationFrame(() => {}); }
/** Frames drawn ahead (true, the default) or inside the browser's call (false). Takes hold with the next frame asked for. */
export function setFramesAhead(v) { on = !!v; }
export function framesAhead() { return on && canDefer(); }
/**
 * fn(t, tookMs, rafLagMs) is called once for every frame the browser asked for while frames are drawn ahead, straight after
 * it: t the frame's time, tookMs how long after that time the frame was out of the way. In that frame the picture
 * drawn before was handed over, so a long tookMs is a picture handed over late: the main thread was busy when the
 * browser asked (a drawing that ran into the next frame), or something else on the page held the frame up.
 * rafLagMs measures time from t to the first draw callback. The remainder includes work before flush.
 */
export function onHandover(fn) { handover = typeof fn === 'function' ? fn : null; }
/**
 * fn(t, restedMs) is called once for every frame in which the browser called one of the page's loops, whether anything
 * is drawn in it or not: t the frame's time. The beat of those times is the screen's refresh rate as far as a page can
 * know it (vsync.js, clock(): the Hertz in the line at the top). Nothing more is asked of the browser for it.
 * restedMs: how long no loop of the page had been waiting for a frame when this one was asked for (0 while one always
 * is). A page at rest owes the screen nothing in that time; a page that is stuck waits for its frame all the while.
 */
export function onClock(fn) { clock = typeof fn === 'function' ? fn : null; }
