// zip-hand.test.js — the patch of Zip it up under a hand that lets go (zipview-hand.js): the Surface's own rules, which it had two faults of too (Fri 25 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';

import { createPatchHand } from '../src/zipview-hand.js';
import { setFramesAhead, isFrameHandoverPending } from '../src/ahead.js';
import { swapGlobals } from './_dom.js';
import { FRAME, slipsAlone, throwsEvenly, turned } from './_figure-hand.js';

/** ahead: the page's loops draw after the browser's frame, for the next one, as they do in a browser (ahead.js); and shown() is every picture so far, the stage's own of a hand's turn, drawn in the frame, among them. */
function patch(ahead = false) {
  let now = 5000, asked = [], beat = now, view = { q: [0, 0, 0, 1], zoom: 1 };
  const heard = {}, listener = (where) => ({ addEventListener(type, fn) { (heard[`${where} ${type}`] ||= []).push(fn); } }), canvas = { ...listener('canvas'), parentElement: listener('stage') };
  const own = performance.now, was = swapGlobals({ requestAnimationFrame: (cb) => { asked.push({ cb }); return asked.length; }, cancelAnimationFrame: (id) => { if (asked[id - 1]) asked[id - 1].cb = null; } });
  performance.now = () => now; setFramesAhead(ahead);
  const shown = [], take = () => { shown.push(view.q); };
  const R = { getView: () => view, setView(v) { view = { ...view, ...v }; }, render: take, reducedMotion: false };
  const hand = createPatchHand({ canvas, root: listener('root') }, { stageNow: () => ({ R }), isOpen: () => true, isBusy: () => false }, { onFrame() {}, onStill() {}, onIdle() {} });
  hand.listen();
  return {
    q: () => view.q.slice(), wait(ms) { now += ms; }, end() { performance.now = own; setFramesAhead(true); was.restore(); },
    say(type, pointerId, [clientX, clientY], more = {}) { const ev = { type, pointerId, pointerType: 'touch', target: canvas, clientX, clientY, button: 0, timeStamp: now, ...more }; for (const where of ['canvas', 'stage']) for (const fn of heard[`${where} ${type}`] || []) fn(ev); },
    frame() { now = beat = Math.max(beat + FRAME, now); const list = asked; asked = []; for (const { cb } of list) cb?.(now); },
    shown, async wholeFrame() { this.frame(); if (shown.at(-1) !== view.q) take(); while (isFrameHandoverPending()) await new Promise((r) => setImmediate(r)); },
  };
}

test('the patch that a hand throws spins on at the hand\'s pace, whenever in the frame it let go: no double step', () => throwsEvenly(patch, ['touch', 'pen', 'mouse']));

test('and in every picture, for the run is drawn after the browser\'s frame and the hand in it: the one at the lift goes on, and so does the first of the run', async () => {
  for (const [when, at, up] of [['late in the frame', 15, 15.5], ['early in it', 1, 2], ['halfway', 8, 8.5], ['in the next', 15, FRAME + 2]]) {
    const R = patch(true);
    try {
      let x = 200;
      const move = () => { R.wait(at); x += 16; R.say('pointermove', 1, [x, 300]); };
      R.say('pointerdown', 1, [x, 300]); await R.wholeFrame();
      for (let i = 0; i < 12; i++) { move(); await R.wholeFrame(); }
      const before = R.shown.length;
      move();
      if (up < FRAME) R.wait(up - at); else { await R.wholeFrame(); R.wait(up - FRAME); }
      R.say('pointerup', 1, [x, 300]);
      for (let i = 0; i < 4; i++) await R.wholeFrame();
      const pace = (16 * 0.008 * 180) / Math.PI, steps = R.shown.slice(before).map((q, i) => turned(R.shown[before + i - 1], q));
      assert.ok(steps.length >= 5 && Math.max(...steps) < 1.02 * pace && Math.min(...steps) > 0.8 * pace, `let go ${when}: ${steps.map((s) => s.toFixed(2)).join(' ')} for ${pace.toFixed(2)} a picture`);
    } finally { R.end(); }
  }
});

test('after a pinch the finger that stays, and slips by a px as it lifts, turns the patch by that px: it is not thrown from where the other finger came down', () => slipsAlone(patch));
