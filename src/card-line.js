// card-line.js — the page's questions to its graphics card: when one is asked, and for how long the page stood for the answer.
//
// What a card is told is told and done with. A question is answered when the card has come to it, behind all that every context of the page has given it before, and the page stands until then: whether a program has linked and where its
// uniforms are, whether a target is whole, the size of a canvas, an error. In the middle of a picture that is all of the picture's passes, 4 to 9 ms on his Pixel 10 for each question, and behind the 262 of a kept flow it was 0.1 s (Wed 30 Dec 2026).
// So whoever has one comes through here:
//
//   ask(what, question)    asks it now, and keeps account of the wait (`what`: a word of the telemetry's)
//   early(question)        one that can wait is asked as the next picture begins: nothing of that has been given to the card, and what it had of the last is done. Where no picture comes, a little later. Each function once
//   whenFree(question, within)   one that nobody waits for is asked as a picture begins that finds the card free, by the word of a fence, and not only by the clock: a card that is late has the last pictures in its line still as the next one begins. After `within` ms as any that can wait (none given: never
//                          under pictures that go on). Where no picture comes, a little later, as early
//   hush(isComing)         a press brings another picture, and that and the next two have more for the card than any other: what can wait is asked after them, as soon as the card is free again, or a quarter of a second after the first. `isComing()`: it waits for its programs still, and until it is there all is asked as ever.
//                          Where no picture follows the page rests, and nobody is quiet then
//   isAtPress()            are those pictures still to come, or on, whether they wait for programs or not? What is made ready for some later hand comes after them
//   isPlaying()            do pictures come one after another, on which something is drawn?
//   hasBegun()             has there been one?
//   isResting()            has no loop of the page had a picture for so long that nobody would see one stand? (Also one that is painted on a 2D canvas: the Clocks run there until their painter comes)
//   isFree()               would one be answered at once? Where nothing has been given to the card since a picture began last, or since it was seen to be through, or no picture has been given to it for a while and no fence says that it is at one (isClear); and where the card is at nothing long (holdWhile). Not while
//                          a press has everybody quiet (isHushed)
//   takeWaits()            the longest that the page stood for since this was asked last, for the telemetry: { what, at, ms }, the first of them first. at: ms after the first picture of the visit; before that, less than nothing
//
// The page's contexts are opened in one place (rooms.js), which has each heard here (hears): what is drawn on any of them is counted.

import { nowMs } from './browser.js';
import { onPicture, restedFor } from './ahead.js';

/** So long after the last picture was given to it the card is taken to be through with that, ms: two pictures' time; or twice as long as between the last two, while the page waits for the next, for then that tells how far the card is behind. */
const STILL_MS = 34, REST_MS = 500;
/** And where one that was asked as a picture began has waited all the same, for the rest of the picture before, none is asked there for so many times as long. */
const PATIENCE = 4;
/** So many pictures from a press on nobody asks who can wait, and after them until the card is free, but no longer than so many ms from the first of them on (hush). Nor is anybody quiet for a picture that has waited for its programs so long since the press: by then another print may have been chosen. */
const HUSHED = 3, HUSH_MS = 250;
/** A wait that is told of, ms, and how many of them are kept; and of those before the first picture. */
const TOLD_MS = 4, KEPT = 3, KEPT_BEFORE = 1;

/** `rested()`: for how long no loop of the page has waited for a picture, ms (ahead.js). */
export function createCardLine({ now = nowMs, later = (fn, ms) => setTimeout(fn, ms), rested = restedFor } = {}) {
  const put = new Set(), each = [], patient = new Map(), fences = new Set();      // (patient: by each question that waits until the card is free, until when. fences: who has some in the line, isThrough)
  let longest = [];                             // (the longest waits, the longest first)
  // (how much has been drawn on the page's contexts; up to where the card is taken to have come; up to where a fence has said so; and how much it was as this picture began, and as the last one did in which anything was drawn)
  let given = 0, done = 0, known = 0, before = 0, last = 0, beganAt = -Infinity, drewAt = -Infinity, firstAt = NaN, gapMs = 0, patientTill = 0, timer = null, away = () => false;
  let isAtPicture = false, endedAt = -Infinity;
  let hushed = null;                            // (after a press, `from`: { left, till, isComing }, how many pictures are still to be drawn, and until when it goes on at the most)
  let isTold = false;                           // (does anybody say how far the card has come?)
  // (two pictures with a rest between them lie apart for want of anything to draw. A phone that had gone from the Surface to the Commas and to the Scrolls, with nothing in motion, asked for the programs of these a second later than it could have, for the two before lay .4 s apart: test/rooms-page.test.js)
  const pageRests = () => rested() > STILL_MS, stillMs = () => (pageRests() ? STILL_MS : Math.max(STILL_MS, 2 * gapMs));
  // (no rest is a picture that takes the page long, which was given to the card just now: until Thu 31 Dec 2026 that went by when it had begun, and at the end of one that had stood for 0.1 s the meter asked for errors, behind all of its passes. Nor is it one where a fence says that the card is at work
  //  still: a browser whose card is far behind asks for no picture either)
  const rests = () => !isAtPicture && now() - endedAt > stillMs() && !isAtWork();
  const isAtPress = () => !!hushed && now() < hushed.till && !pageRests(), isHushed = () => isAtPress() && !hushed.isComing();
  const isClear = () => !isHushed() && (given === done || rests()), isFree = () => isClear() && !away();
  /** Are there fences that the card has not come to? (They are looked at here, between two pictures of whoever put them there.) */
  function isAtWork() { for (const look of [...fences]) if (!look()) fences.delete(look); return fences.size > 0; }
  /**
   * Has the last of them said that it is through? Not every painter puts one behind what it draws (the marks over the Jets are laid by one that does not), so it is enough that none is left, and that the last one was put in the last picture. Where nobody says so (gpu-monitor.js, WebKit) it is taken to be
   * through with the last picture as the next one begins, as for any that can wait.
   */
  const isThrough = () => !isTold || known === given || (!isAtWork() && known > last);
  /** A picture begins some time after a press: what is left of the hush, or null. */
  function hushAt(at) {
    if (hushed.isComing()) return at - hushed.from > HUSH_MS ? null : hushed;
    hushed.till = Math.min(hushed.till, at + HUSH_MS);
    return at >= hushed.till || (hushed.left <= 0 && isThrough()) ? null : hushed;
  }
  const run = (fn) => { try { fn(); } catch (err) { console.error(err); } };
  /** Those that wait for the next picture, and of those that wait for a free card the ones whose time has come. */
  function answer(isAtRest = false) {
    const all = [...put];
    put.clear();
    if (patient.size) { const at = now(), isOn = isAtRest || isThrough(); for (const [question, until] of patient) if (isOn || at >= until) { patient.delete(question); all.push(question); } }
    all.forEach(run);
  }
  /** No picture may come any more: those that are left are asked as soon as the card is free. */
  function look() {
    timer = null;
    if (isFree()) answer(rests());
    if (put.size || patient.size) wait();
  }
  function wait() { timer ??= later(look, STILL_MS + 6); }
  function note(what, at, ms) {
    if (ms >= TOLD_MS) longest = [...longest, { what, at, ms }].sort((a, b) => b.ms - a.ms).slice(0, 2 * KEPT);
  }
  return {
    isFree, isClear, isHushed, isAtPress,
    isPlaying: () => now() - drewAt < STILL_MS,
    hasBegun: () => !Number.isNaN(firstAt),
    isResting: () => now() - beganAt > REST_MS / 2,
    ask(what, question) {
      const at = now();
      try { return question(); } finally { note(what, at, now() - at); }
    },
    early(question) { if (isFree()) run(question); else { put.add(question); wait(); } },
    whenFree(question, within = Infinity) {
      if (isFree() && (isThrough() || rests())) { run(question); return; }
      if (!patient.has(question)) patient.set(question, now() + within);
      wait();
    },
    hush(isComing = () => false) { const from = now(); hushed = { from, left: HUSHED, till: from + REST_MS, isComing }; },
    takeWaits() {
      const isBefore = (x) => !(x.at >= firstAt), all = [...longest.filter(isBefore).slice(0, KEPT_BEFORE), ...longest.filter((x) => !isBefore(x)).slice(0, KEPT)];
      longest = [];
      return all.sort((a, b) => a.at - b.at).map((x) => ({ ...x, at: x.at - firstAt }));
    },
    /** What is drawn on that context is counted. (A test's stand-in is none of the browser's, and is left as it is.) */
    hears(gl) {
      if (typeof WebGL2RenderingContext !== 'function' || !(gl instanceof WebGL2RenderingContext)) return;
      const its = WebGL2RenderingContext.prototype;     // (looked up at each call: a tool may have its own way there by then)
      gl.drawArrays = (a, b, c) => { given++; its.drawArrays.call(gl, a, b, c); };
      gl.drawElements = (a, b, c, d) => { given++; its.drawElements.call(gl, a, b, c, d); };
      gl.drawArraysInstanced = (a, b, c, d) => { given++; its.drawArraysInstanced.call(gl, a, b, c, d); };
      gl.drawElementsInstanced = (a, b, c, d, e) => { given++; its.drawElementsInstanced.call(gl, a, b, c, d, e); };
    },
    /** How far the line goes just now; and that the card has come as far as that, which a fence behind it has said. */
    end: () => given,
    cameTo(n) { done = Math.max(done, n); known = Math.max(known, n); },
    /** Somebody has put a fence there: `look()` says of all that the card has come to how far that was (cameTo), and whether there are others still (gpu-monitor.js). */
    isFenced(look) { isTold = true; fences.add(look); },
    /** While the card is at something long (`fn`) a question would wait for all of that: nothing is asked before it is through. */
    holdWhile(fn) { away = fn; },
    /** fn() is called as each picture begins, where the card is not away. */
    everyTime(fn) { each.push(fn); },
    /** A picture begins (ahead.js). The card is through with the last one, which it was given a frame ago; or it is behind, and then what is asked now waits for the rest of that. */
    pictureBegins() {
      const at = now();
      gapMs = at - beganAt < REST_MS ? at - beganAt : 0; beganAt = at; if (given > before) last = before; before = done = given; isAtPicture = true;
      if (hushed) hushed = hushAt(at);
      if ((hushed && !hushed.isComing()) || away() || at < patientTill) return;
      each.forEach(run); answer();
      if (now() - at >= TOLD_MS) patientTill = now() + PATIENCE * (now() - at);
    },
    /** And all that any loop gives the card of it is given. The first in which there was anything is the first picture. (On a screen of 120 Hz every second one is a beat in which nothing is drawn) */
    pictureEnds() {
      isAtPicture = false; endedAt = now();
      if (given === before) return;
      if (hushed && !hushed.isComing()) hushed.left--;
      drewAt = beganAt;
      if (Number.isNaN(firstAt)) firstAt = beganAt;
    },
  };
}
/** The page's, for all its contexts: the card has one line. */
export const theLine = createCardLine();
onPicture(() => theLine.pictureBegins(), () => theLine.pictureEnds());
