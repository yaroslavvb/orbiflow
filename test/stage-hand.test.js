// stage-hand.test.js — the Surface's figure under a hand that lets go, and under fingers of which one leaves (gl3.js): the stage itself, with a card that draws nothing, by a clock turned by hand. (Fri 25 Dec 2026)
import test from 'node:test';
import assert from 'node:assert/strict';

import { createStage3 } from '../src/gl3.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { createProxyMockGl } from './_gl-mock.js';
import { FRAME, slipsAlone, throwsEvenly, turned } from './_figure-hand.js';

function figure() {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) } });
  const heard = {}, gl = createProxyMockGl(), rect = { left: 0, top: 0, width: 800, height: 600 };
  const canvas = gl.canvas = { width: 0, height: 0, style: {}, clientWidth: 800, clientHeight: 600, getContext: (kind) => (kind === 'webgl2' ? gl : null), addEventListener(type, fn) { (heard[type] ??= []).push(fn); }, setAttribute() {}, setPointerCapture() {}, getBoundingClientRect: () => rect };
  // (the sheet of Unfold is over the figure, which is not drawn: the hand turns the eye all the same)
  const S = createStage3(canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }) }); S.veil(true); S.render(clock.now());
  let beat = clock.now();
  return {
    q: () => S.camera().q.slice(), zoom: () => S.camera().zoom, wait(ms) { clock.tick(ms); }, end() { page.restore(); clock.uninstall(); },
    say(type, pointerId, [clientX, clientY], more = {}) { for (const fn of heard[type] || []) fn({ type, pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX, clientY, button: 0, buttons: 1, timeStamp: clock.now(), preventDefault() {}, stopPropagation() {}, ...more }); },
    frame() { const to = Math.max(beat + FRAME, clock.now()); clock.tick(to - clock.now()); beat = to; S.tick(clock.now(), { draw: true, stepSec: 1 / 60 }); },
  };
}

test('a figure that a mouse or a pencil throws turns on at the hand\'s pace, whenever in the frame it let go: no double step', () => throwsEvenly(figure, ['pen', 'mouse']));

test('after a pinch the finger that stays, and slips by a px as it lifts, turns the figure by that px: it is not thrown from where the other finger came down', () => slipsAlone(figure));

test('of three fingers on the figure one leaves, whichever: the two that stay go on from where they are, and it does not leap', () => {
  // (a slip of a px after it turned the figure by up to 93 degrees and made it a quarter larger or smaller)
  for (const lifts of [1, 2, 3]) {
    const R = figure(), P = { 1: [340, 300], 2: [460, 300], 3: [420, 470] };
    try {
      R.say('pointerdown', 1, P[1]); R.say('pointerdown', 2, P[2]); R.frame();
      for (let i = 0; i < 12; i++) { P[1][0] -= 2; P[1][1] -= 3; P[2][0] += 2; P[2][1] += 3; R.say('pointermove', 1, P[1]); R.say('pointermove', 2, P[2]); R.frame(); }
      for (let i = 0; i < 30; i++) R.frame();
      R.say('pointerdown', 3, P[3]); R.frame();
      const q = R.q(), z = R.zoom(), slips = lifts === 2 ? 1 : 2;
      assert.ok(z > 1.3 && turned([0, 0, 0, 1], q) > 0, 'the two have pinched and turned it');
      R.say('pointerup', lifts, P[lifts]); R.frame(); P[slips][0] += 1; R.say('pointermove', slips, P[slips]);
      for (let i = 0; i < 60; i++) R.frame();
      assert.ok(turned(q, R.q()) < 0.5 && Math.abs(Math.log(R.zoom() / z)) < 0.02, `finger ${lifts} lifts, another slips by a px: turned by ${turned(q, R.q()).toFixed(1)} degrees, zoom ${z.toFixed(2)} to ${R.zoom().toFixed(2)}`);
    } finally { R.end(); }
  }
});
