// flow-in-every-picture.test.js — in how many of twenty pictures the ink of the Jets takes a step, on the page's own engine and a card that draws nothing: every class of card at each of its levels, a ball in each of its maps and the planes, with nobody's
// hand on them, under a slow and a quick one, in a zoom, under Play and under a pencil.
//
// Until Thu 31 Dec 2026 a phone put off every second step of a ball from level 1 on, at rest too, and level 1 is the best that the Pixel 10's card is given: there the ink of every ball stood still in one picture of two and went two steps in the next, for as long as
// anybody looked. (The phone's own meter had counted it: of 64 pictures of a ball at rest 32 were the one before once more, of 3,150 of a plane 13.) And under a finger it was so on both phones, on the planes too, where the window of finer ink went on by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFluidGL } from '../src/fluid-gl.js';
import { createFluidStep } from '../src/fluid-step.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { classifyGpu } from '../src/device-profile.js';
import { makeModel, parseSignature } from '../src/model.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';
import { swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';

/** The classes of card, by the names that they give themselves: [who, the card, the window's sides, touch, the levels that such a card may be at]. */
const DEVICES = [
  ['a Pixel 10', 'PowerVR D-Series DXT-48-1536', [443, 771], true, [1, 2]], ['a Pixel 9', 'Mali-G715', [448, 875], true, [0, 1, 2]], ['an old phone', 'Mali-G78', [412, 800], true, [2]],
  ['an iPad', 'Apple GPU', [1376, 894], true, [0, 1, 2]], ['a laptop', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)', [1705, 1082], false, [0]], ['a small computer', 'Intel(R) UHD Graphics 630', [1440, 780], false, [1, 2, 3]],
];
const HANDS = {
  'at rest': {}, 'under a slow hand': { swipeFast: true, motionAlpha: 0.22, px60: 3 }, 'under a quick one': { swipeFast: true, motionAlpha: 0.75, px60: 12 },
  'in a zoom': { zooming: true, motionAlpha: 0.6 }, 'under Play': { playing: true, motionAlpha: 0.6 }, 'under a pencil': { painting: true, motionAlpha: 0.6 },
};
const VIEWS = [...SPHERE_CHARTS.map((chart) => ['432', chart]), ['2222', 'plane'], ['3333', 'disc'], ['23∞', 'uhp']];

/** An engine on such a card, and what it says of its steps. */
function engineOn([, card, [width, height], touch]) {
  const isPhone = Math.min(width, height) <= 500, { gpuClass } = classifyGpu(card, { isPhone, isTouch: touch, highResTablet: touch && !isPhone });
  const { gl } = createMockGl({ shaders: null, without: ['ONE_MINUS_SRC_ALPHA', 'deleteVertexArray', 'uniform2i'], own: (g) => ({ RENDERER: 0x1F01, MAX_TEXTURE_SIZE: 0x0D33, getParameter: (p) => (p === 0x1F01 ? card : 16384), uniformBlockBinding() {}, bufferSubData() {}, generateMipmap() {}, checkFramebufferStatus: () => g.FRAMEBUFFER_COMPLETE }) });
  const canvas = { width: 0, height: 0, style: {}, setAttribute() {}, getAttribute: () => null, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null), parentElement: { insertBefore() {} } };
  const globals = swapGlobals({ document: { createElement: () => canvas }, screen: { width, height }, window: { devicePixelRatio: 2, innerWidth: width, innerHeight: height, matchMedia: (q) => ({ matches: touch && /coarse/.test(q) }) } });
  const engine = createFluidGL({ parentElement: canvas.parentElement, setAttribute() {} }, { gpuClass });
  engine.setVisible(true);
  /** Twenty pictures of a view under a hand: in how many the ink went on, and how much of their third of a second. */
  const twenty = (sig, chart, tier, hand) => {
    const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), picToDom = picToDomMatrix(m, d), how = { tier, movingTouch: touch && !!hand.swipeFast, ...hand };
    engine.setDomain(d, { preserve: false, burst: false, chart });
    let taken = 0, ms = 0;
    for (let i = 0; i < 24; i++) {
      const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
      engine.step(1 / 60, { ...how, stepClock });
      engine.render({ W: width, H: height, dpr: 2, chart, zoom: 1, uhpAngle: 0, picToDom, ...how });
      if (i >= 4) { taken += stepClock.steps > 0 ? 1 : 0; ms += stepClock.ms; }
    }
    return { taken, ms };
  };
  return { gpuClass, twenty, done: () => globals.restore() };
}

test('the ink of a ball and of the planes goes on in every picture at the full level and at level 1, at rest and under any hand; what puts steps off is level 2, and on a tablet level 1 under a quick hand', () => {
  let views = 0;
  for (const device of DEVICES) {
    const [who, , , , levels] = device, on = engineOn(device), strong = ['desktop_high', 'tablet_high'].includes(on.gpuClass);
    try {
      for (const tier of levels) for (const [sig, chart] of VIEWS) for (const [what, hand] of Object.entries(HANDS)) {
        const isBall = SPHERE_CHARTS.includes(chart), isQuick = what === 'under a quick one', saves = !(hand.zooming || hand.playing || hand.painting) && (tier >= 2 ? isBall || isQuick : tier === 1 && strong && !!hand.swipeFast && (isBall || isQuick));
        const { taken, ms } = on.twenty(sig, chart, tier, hand), at = `${who}, level ${tier}, ${sig} ${chart}, ${what}`;
        assert.equal(taken, saves ? 10 : 20, at);
        assert.ok(Math.abs(ms - 1000 / 3) < 17, `${at}: and no time is lost, ${ms.toFixed(0)} ms of 333`);
        views++;
      }
    } finally { on.done(); }
  }
  assert.ok(views > 500, `${views} views`);
});

test('told that several of its steps go to one picture, the engine takes those of a ball by twos on a weak card, and one by one on a strong one, on a plane, and where it is not told', () => {
  // (the loop's word has to come through the engine to the ball's own step. Without it the solve of a time reversal took a phone's card twice the passes)
  for (const [device, tier, sig, chart, taken] of [[0, 1, '432', 'globe', 10], [0, 1, '2*2', 'stereo', 10], [5, 1, '432', 'globe', 10], [0, 1, '2222', 'plane', 20], [3, 0, '432', 'globe', 20], [4, 0, '432', 'globe', 20]]) {
    const on = engineOn(DEVICES[device]), at = `${DEVICES[device][0]}, level ${tier}, ${sig} ${chart}`;
    try { for (const inPairs of [true, false]) assert.equal(on.twenty(sig, chart, tier, { inPairs }).taken, inPairs ? taken : 20, `${at}, ${inPairs ? 'in pairs' : 'one by one'}`); } finally { on.done(); }
  }
});

test('the steps of a solve and of a stopped print that is grown go by twos on a weak card, as before, for several of them are one picture; those of a print that runs, and of a hand on one that stands, do not', () => {
  const told = [], none = () => {}, loop = { jetClock: 0, needsSeed: false, seedRemaining: 0, brushPending: false, fluidDomain: { tc: null } };
  let left = 0, stopped = false;
  const solve = { drive: none, follow: none, isDue: () => false, left: () => left, isWalking: () => false, stepOf: () => 1, took: (n = 1) => { left = Math.max(0, left - n); }, told: none, hasFilm: () => false, canBegin: () => false, begin: () => 0, takeFilm: none, frameSteps: () => 3, flowOnly: () => true };
  const step = createFluidStep({
    loop, solve, ask: { isJetsOn: () => true, standsIn: () => false, isClocksOverlay: () => false, engineLive: () => true, turnWanted: () => left > 0 }, settings: { checkFeedback: none }, feed: { run: none, echoes: none }, reqFrame: none, isPrintPaused: () => stopped, ensureFluidDomain: none, sideAt: none,
    fluidGL: { setHoldClock: none, step: (dt, opts) => { told.push(!!opts.inPairs); return true; } },
  });
  const picture = () => { told.length = 0; step.run(1 / 60, { tier: 1 }); return told.slice(); };
  assert.deepEqual(picture(), [false], 'a print that runs');
  left = 6;
  assert.deepEqual([picture(), picture()], [[true, true, true], [true, true, true]], 'a solve, three steps to a picture');
  assert.deepEqual(picture(), [false], 'and it runs on');
  stopped = true; loop.seedRemaining = 2;
  assert.deepEqual(picture(), [true, true], 'a stopped print is grown');
  loop.brushPending = true;
  assert.deepEqual([picture(), picture()], [[false], []], 'a hand\'s step on it, and no other');
});
