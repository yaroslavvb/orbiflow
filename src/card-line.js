// card-line.js — the page's questions to its graphics card: when one is asked, and for how long the page stood for the answer.
//
// What a card is told is told and done with. A question is answered when the card has come to it, behind all that every context of the page has given it before, and the page stands until then: whether a program has linked and where its
// uniforms are, whether a target is whole, the size of a canvas, an error. In the middle of a picture that is all of the picture's passes, 4 to 9 ms on his Pixel 10 for each question, and behind the 262 of a kept flow it was 0.1 s (Wed 30 Dec 2026).
// So whoever has one comes through here:
//
//   ask(what, question)    asks it now, and keeps account of the wait (`what`: a word of the telemetry's)
//   early(question)        one that can wait is asked as the next picture begins: nothing of that has been given to the card, and what it had of the last is done. Where no picture comes, a little later. Each function once
//   isPlaying()            do pictures come one after another, on which something is drawn?
//   hasBegun()             has there been one?
//   isResting()            has no loop of the page had a picture for so long that nobody would see one stand? (Also one that is painted on a 2D canvas: the Clocks run there until their painter comes)
//   isFree()               would one be answered at once? Where nothing has been given to the card since a picture began last, or since it was seen to be through, or no picture has begun for a while (isClear); and where the card is at nothing long (holdWhile)
//   takeWaits()            the longest that the page stood for since this was asked last, for the telemetry: { what, at, ms }, the first of them first. at: ms after the first picture of the visit; before that, less than nothing
//
// The page's contexts are opened in one place (rooms.js), which has each heard here (hears): what is drawn on any of them is counted.

import { nowMs } from './browser.js';
import { onPicture } from './ahead.js';

/** So long after the last picture began the card is taken to be through with it, ms: two pictures' time, or twice as long as between the last two, where the card is behind. */
const STILL_MS = 34, REST_MS = 500;
/** And where one that was asked as a picture began has waited all the same, for the rest of the picture before, none is asked there for so many times as long. */
const PATIENCE = 4;
/** A wait that is told of, ms, and how many of them are kept; and of those before the first picture. */
const TOLD_MS = 4, KEPT = 3, KEPT_BEFORE = 1;

export function createCardLine({ now = nowMs, later = (fn, ms) => setTimeout(fn, ms) } = {}) {
  const put = new Set(), each = [];
  let longest = [];                             // (the longest waits, the longest first)
  // (how much has been drawn on the page's contexts, and up to where the card is known to have come)
  let given = 0, done = 0, beganAt = -Infinity, drewAt = -Infinity, firstAt = NaN, gapMs = 0, patientTill = 0, timer = null, away = () => false;
  const isClear = () => given === done || now() - beganAt > Math.max(STILL_MS, 2 * gapMs), isFree = () => isClear() && !away();
  const run = (fn) => { try { fn(); } catch (err) { console.error(err); } };
  function answer() { const all = [...put]; put.clear(); all.forEach(run); }
  /** No picture may come any more: those that are left are asked as soon as the card is free. */
  function look() {
    timer = null;
    if (put.size) { if (isFree()) answer(); else wait(); }
  }
  function wait() { timer ??= later(look, STILL_MS + 6); }
  function note(what, at, ms) {
    if (ms >= TOLD_MS) longest = [...longest, { what, at, ms }].sort((a, b) => b.ms - a.ms).slice(0, 2 * KEPT);
  }
  return {
    isFree, isClear,
    isPlaying: () => now() - drewAt < STILL_MS,
    hasBegun: () => !Number.isNaN(firstAt),
    isResting: () => now() - beganAt > REST_MS / 2,
    ask(what, question) {
      const at = now();
      try { return question(); } finally { note(what, at, now() - at); }
    },
    early(question) { if (isFree()) run(question); else { put.add(question); wait(); } },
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
    cameTo(n) { done = Math.max(done, n); },
    /** While the card is at something long (`fn`) a question would wait for all of that: nothing is asked before it is through. */
    holdWhile(fn) { away = fn; },
    /** fn() is called as each picture begins, where the card is not away. */
    everyTime(fn) { each.push(fn); },
    /** A picture begins (ahead.js). The card is through with the last one, which it was given a frame ago; or it is behind, and then what is asked now waits for the rest of that. */
    pictureBegins() {
      const at = now();
      gapMs = at - beganAt < REST_MS ? at - beganAt : 0; beganAt = at; done = given;
      if (away() || at < patientTill) return;
      each.forEach(run); answer();
      if (now() - at >= TOLD_MS) patientTill = now() + PATIENCE * (now() - at);
    },
    /** And all that any loop gives the card of it is given. The first in which there was anything is the first picture. */
    pictureEnds() {
      if (given <= done) return;
      drewAt = beganAt;
      if (Number.isNaN(firstAt)) firstAt = beganAt;
    },
  };
}
/** The page's, for all its contexts: the card has one line. */
export const theLine = createCardLine();
onPicture(() => theLine.pictureBegins(), () => theLine.pictureEnds());
