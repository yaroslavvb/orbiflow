// zip-hand.test.js — the patch of Zip it up under a hand that lets go (zipview-hand.js): the Surface's own rules, which it had two faults of too (Fri 25 Dec 2026).
import test from 'node:test';

import { createPatchHand } from '../src/zipview-hand.js';
import { setFramesAhead } from '../src/ahead.js';
import { swapGlobals } from './_dom.js';
import { FRAME, slipsAlone, throwsEvenly } from './_figure-hand.js';

function patch() {
  let now = 5000, asked = [], beat = now, view = { q: [0, 0, 0, 1], zoom: 1 };
  const heard = {}, listener = (where) => ({ addEventListener(type, fn) { (heard[`${where} ${type}`] ||= []).push(fn); } }), canvas = { ...listener('canvas'), parentElement: listener('stage') };
  const own = performance.now, was = swapGlobals({ requestAnimationFrame: (cb) => { asked.push({ cb }); return asked.length; }, cancelAnimationFrame: (id) => { if (asked[id - 1]) asked[id - 1].cb = null; } });
  performance.now = () => now; setFramesAhead(false);
  const R = { getView: () => view, setView(v) { view = { ...view, ...v }; }, render() {}, reducedMotion: false };
  const hand = createPatchHand({ canvas, root: listener('root') }, { stageNow: () => ({ R }), isOpen: () => true, isBusy: () => false }, { onFrame() {}, onStill() {}, onIdle() {} });
  hand.listen();
  return {
    q: () => view.q.slice(), wait(ms) { now += ms; }, end() { performance.now = own; setFramesAhead(true); was.restore(); },
    say(type, pointerId, [clientX, clientY], more = {}) { const ev = { type, pointerId, pointerType: 'touch', target: canvas, clientX, clientY, button: 0, timeStamp: now, ...more }; for (const where of ['canvas', 'stage']) for (const fn of heard[`${where} ${type}`] || []) fn(ev); },
    frame() { now = beat = Math.max(beat + FRAME, now); const list = asked; asked = []; for (const { cb } of list) cb?.(now); },
  };
}

test('the patch that a hand throws spins on at the hand\'s pace, whenever in the frame it let go: no double step', () => throwsEvenly(patch, ['touch', 'pen', 'mouse']));

test('after a pinch the finger that stays, and slips by a px as it lifts, turns the patch by that px: it is not thrown from where the other finger came down', () => slipsAlone(patch));
