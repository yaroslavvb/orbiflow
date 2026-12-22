// Draw's own loop and the page's meters. The things of a drawing move by themselves while the pattern stands, in a
// loop of the view's own (src/draw-view.js). Since Mon 14 Dec 2026 that loop asks for its frames through the page's
// clock, which tells the meters of every beat (requestFrame of src/ahead.js); it says of each picture of things that
// move that it is one (onFrame), and when they stop (onIdle), as the Clocks' loop does since 504503a. Before that a
// print's own motion was in no count: not in the top line, and not in the telemetry.
//
// Held here, with no browser: how the loop asks, that a frame in which nothing was drawn is no frame to the meters,
// and that the page hands both views the same clock and the same meters. That a turning wheel is counted and a held
// one is not is the browser's, in the section "A print that moves by itself is frames to the meter"
// (tools/check/meters/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrawView } from '../src/draw-view.js';
import { pageSrc } from './support/page-src.js';

const stand = () => {
  const asked = [], cancelled = [], framed = [];
  let idle = 0;
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const canvas = { hidden: true, width: 400, height: 400, style: {}, getContext: () => ctx2d };
  const view = createDrawView({
    canvas, isShown: () => true, pictureDue: () => true, paneAnimating: () => false,
    requestFrame: (fn) => { asked.push(fn); return asked.length; }, cancelFrame: (id) => cancelled.push(id),
    onFrame: (t) => framed.push(t), onIdle: () => { idle++; },
    getModel: () => null, getBase: () => null, getPlan: () => null, getDisc: () => null,
    getItems: () => [], getPicked: () => null, onSet: () => {}, dark: () => true,
  });
  return { view, asked, cancelled, framed, idles: () => idle };
};

test('Draw\'s own loop asks for its frames through the page\'s clock, and never the browser itself', () => {
  const had = globalThis.requestAnimationFrame, direct = [];
  globalThis.requestAnimationFrame = (cb) => { direct.push(cb); return 1; };
  try {
    const { view, asked, cancelled } = stand();
    view.setOn(true);
    assert.equal(asked.length, 1, 'turned on, it asks once');
    for (let i = 0; i < 5; i++) asked.shift()(1000 + 16.67 * i);
    assert.equal(asked.length, 1, 'and each frame asks for the next one');
    view.setOn(false);
    assert.equal(cancelled.length, 1, 'turned off, it takes its asking back');
    assert.equal(direct.length, 0, 'the browser was not asked');
  } finally {
    if (had === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = had;
  }
});

test('a frame in which Draw drew nothing that moves is no frame to the meters, and ends no streak that was not begun', () => {
  const { view, asked, framed, idles } = stand();
  view.setOn(true);
  for (let i = 0; i < 8; i++) asked.shift()(1000 + 16.67 * i);
  assert.deepEqual(framed, [], 'with no surface there is no drawing: nothing was drawn');
  view.setOn(false);
  assert.equal(idles(), 0, 'and no motion of its own had begun');
});

test('the page hands the prints with a loop of their own its clock and its meters: the Clocks and Draw alike', () => {
  const page = pageSrc();
  const part = (start, end) => { const i = page.indexOf(start); assert.ok(i > 0, start); return page.slice(i, page.indexOf(end, i)); };
  // (page-copies.js: what both are handed, and what a frame of either's own motion is)
  const asked = part('const asked = {', '\n};'), ownFrame = part('const ownFrame = (view) => (t) => {', '\n};');
  assert.match(asked, /pictureDue, requestFrame, cancelFrame,/, "the page's clock");
  assert.match(asked, /onIdle: \(\) => pageFidelity\.endStreak\('pattern'\)/, 'where its motion ends, the streak ends');
  assert.match(ownFrame, /pageFidelity\.recordFrame\('pattern', t\);/, "a picture of its own motion is one of the pattern's frames");
  assert.match(ownFrame, /pageFidelity\.getSkipLog\(\)\?\.noteFrameRendered\?\.\(/, "and one of the telemetry's");
  for (const [create, view] of [['createClocksView', 'clocksView'], ['createDrawView', 'drawView']]) {
    const wiring = part(`${create}({`, '\n});');
    assert.match(wiring, /^create\w+\(\{\s*\.\.\.asked,/, `${create}: the page's clock`);
    assert.ok(wiring.includes(`onFrame: ownFrame(() => ${view}),`), `${create}: its own motion is counted`);
  }
});
