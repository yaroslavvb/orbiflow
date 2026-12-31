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

test('a second finger, a pencil or a mouse that comes to a finger that turns the figure, and a third to two that pinch it: what is still to go of their way comes with the next pictures, all of it, and the figure does not stand dead', () => {
  // (it stood in the very next picture, two steps of the finger short of where that had it, until Wed 30 Dec 2026)
  for (const pointerType of ['touch', 'pen', 'mouse']) for (const px of [6, 16]) {
    const R = figure(), steps = [], P = [300, 300], frame = () => { const q = R.q(); R.frame(); steps.push(turned(q, R.q())); };
    try {
      R.say('pointerdown', 1, P); frame();
      for (let i = 0; i < 10; i++) { P[0] += px; R.say('pointermove', 1, P); frame(); }
      R.say('pointerdown', 2, [P[0] - 60, 420], { pointerType }); const n = steps.length; for (let i = 0; i < 40; i++) frame();
      const said = `${pointerType}, ${px} px a picture: ${steps.slice(n - 2, n + 8).map((v) => v.toFixed(1)).join(' ')} degrees`;
      assert.ok(Math.abs(steps.reduce((a, b) => a + b, 0) - 10 * px * 0.008 * 180 / Math.PI) < 0.1, `${said}, and in all ${steps.reduce((a, b) => a + b, 0).toFixed(1)}`);
      for (let i = n; i < n + 6; i++) assert.ok(steps[i] <= steps[i - 1] + 1e-9 && steps[i] > 0.5 * steps[i - 1], said);
    } finally { R.end(); }
  }
  const R = figure(), P = [[340, 300], [460, 300]], grows = [], frame = () => { const z = R.zoom(); R.frame(); grows.push(Math.log(R.zoom() / z)); };
  try {
    P.forEach((p, i) => R.say('pointerdown', i + 1, p)); R.frame();
    for (let i = 0; i < 12; i++) { P[0][0] -= 6; P[1][0] += 6; P.forEach((p, k) => R.say('pointermove', k + 1, p)); frame(); }
    R.say('pointerdown', 3, [400, 460]); const n = grows.length; for (let i = 0; i < 40; i++) frame();
    for (let i = n; i < n + 6; i++) assert.ok(grows[i] <= grows[i - 1] && grows[i] > 0.5 * grows[i - 1], `a third beside two that pinch: larger by ${grows.slice(n - 2, n + 8).map((v) => (100 * v).toFixed(1)).join(' ')} % a picture`);
    assert.ok(Math.abs(R.zoom() - (120 + 12 * 12) / 120) < 0.12 * R.zoom(), `as much larger as they parted: ${R.zoom()}`);
  } finally { R.end(); }
});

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
