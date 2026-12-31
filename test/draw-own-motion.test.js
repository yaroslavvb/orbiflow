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
import { createClocksView } from '../src/clocks-view.js';
import { createDrawView } from '../src/draw-view.js';
import { createPageCopies } from '../src/page-copies.js';
import { foldedItems, makeElement } from '../src/draw-model.js';
import { setFramesAhead } from '../src/ahead.js';
import { pageSrc } from './support/page-src.js';
import { lay } from './_draw-helpers.js';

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

/** A browser that gives its frames when it is told to: `beat()` is one, and `t` the time that it says. */
function browser(t) {
  let asked = [];
  const timeline = { currentTime: 1000 }, given = {
    document: { timeline, createElement: () => ({ getContext: () => ctx }) },
    requestAnimationFrame: (fn) => asked.push(fn), cancelAnimationFrame: () => {}, Path2D: function () { return ctx; },
  };
  for (const key of Object.keys(given)) {
    const had = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value: given[key], configurable: true, writable: true });
    t.after(() => { if (had) Object.defineProperty(globalThis, key, had); else delete globalThis[key]; });
  }
  setFramesAhead(false);
  t.after(() => setFramesAhead(true));
  return { timeline, asks: () => asked.length, beat() { timeline.currentTime += 1000 / 60; for (const fn of asked.splice(0)) fn(timeline.currentTime); return timeline.currentTime; } };
}
const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const plain = { kind: 'E', euclidChart: 'plane', rect: () => ({ width: 800, height: 600, left: 0, top: 0 }), unitAt: () => 0.01, toScreen: (p) => [400 + 100 * p[0], 300 - 100 * p[1]], toPoint: (x, y) => [(x - 400) / 100, (300 - y) / 100, 1] };

/**
 * A print that moves by itself, while the pane draws in every fifth beat: of a pattern at rest (a painter has come, a mark is lit),
 * or of one that moves, which the page's loop has then counted. The page's loop runs before the print's in the beat, or after it.
 */
const DRAWS = [['first', false], ['first', true], ['last', false], ['last', true]];
function frames(b, told, view, order, moves, paneDraws) {
  for (let i = 0; i < 4; i++) b.beat();
  told.frames.length = 0;
  const want = [];
  for (let i = 0; i < 20; i++) {
    const at = b.timeline.currentTime + 1000 / 60, draws = i % 5 === 2;
    const pane = () => { if (!draws) return; if (moves) { told.counted = at; told.frames.push(at); } paneDraws(); };
    if (order === 'first') { b.timeline.currentTime = at; pane(); b.timeline.currentTime = at - 1000 / 60; }
    assert.equal(b.beat(), at);
    if (order === 'last') pane();
    want.push(at);
  }
  return want;
}

test('a picture that the pane makes while Draw goes on by itself is a frame of Draw\'s own, and no beat stands empty', (t) => {
  for (const [order, moves] of DRAWS) {
    const b = browser(t), told = { frames: [], idles: 0, counted: 0 }, { m, base } = lay('2222');
    const wheel = { ...makeElement('E', 'wheel', [0.1, 0.1, 1], [1, 0, 0], { r: 0.2, speed: 1 }), id: 1 };
    const view = createDrawView({
      canvas: { hidden: true, width: 0, height: 0, style: {}, getContext: () => ctx }, isShown: () => true, pictureDue: () => true, paneAnimating: () => false,
      requestFrame: (fn) => requestAnimationFrame(fn), cancelFrame: () => {},
      onFrame: (at) => told.frames.push(at), onIdle: () => { told.idles++; },
      onPaneFrame: (at) => { if (told.counted === at) return false; told.frames.push(at); return true; },
      getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => plain,
      getItems: (fr) => ({ items: foldedItems({ items: [wheel] }, fr.set, fr.locate), rev: 1 }), getPicked: () => null, onSet: () => {}, dark: () => true,
    });
    view.setOn(true);
    const want = frames(b, told, view, order, moves, () => view.sync({ kind: 'E', rest: !moves }));
    assert.deepEqual([...new Set(told.frames)], want, `the page's loop ${order}, the pattern ${moves ? 'moves' : 'at rest'}`);
    assert.equal(told.idles, 0);
    view.setOn(false);
  }
});

test('and one that it makes while the Clocks go on by themselves is told to the page\'s meters once, and each that they make to the governor of the quality', (t) => {
  for (const [order, moves] of DRAWS) {
    const b = browser(t), told = { frames: [], looks: [], idles: 0, counted: 0 }, { m, base } = lay('2222'), nothing = new Proxy({}, { get: () => () => null });
    const canvas = { hidden: true, width: 0, height: 0, style: {}, getContext: () => ctx }, disc = { ...plain, draw() {}, moving: () => false, prepareGL() {}, prepareAhead() {}, getChainGL: () => null };
    const { clocksView } = createPageCopies({
      page: { print: { kind: 'clocks' }, view: { m }, pane: {}, hand: {}, choice: { sel: [] }, layout: {} }, ask: { paintingTorus: () => false },
      parts: {
        ...Object.fromEntries(['fluid', 'play', 'cuts', 'pick'].map((k) => [k, nothing])), disc, camera: { clocksCam: {} }, theme: { isDark: () => true }, pane: {},
        pacer: { getConfig: () => ({ shutter: 1 }) }, layout: { shown2: () => false, patternNeeded: () => true },
        timeColor: { scrollBase: () => base, clocksPlan: () => null }, loop: { asSeen: (draw) => draw(), noteOwnFrame() {} },
        meters: {
          recordFrame: (pane, at) => { assert.equal(pane, 'pattern'); told.frames.push(at); }, endStreak: () => { told.idles++; }, getLastActiveAt: () => told.counted,
          governor: { tier: 0 }, meter: { noteGpuMetrics() {} }, sampleGovernor: (at, print) => { told.looks.push(at); assert.deepEqual(print, { isFluid: false }); }, fidelity: nothing, getSkipLog: () => null,
        },
      }, dom: { $: (id) => (id === 'clocks' ? canvas : null), stage2: null },
    });
    clocksView.setOn(true);
    const want = frames(b, told, clocksView, order, moves, () => clocksView.sync({ kind: 'E', rest: !moves }));
    assert.deepEqual([...new Set(told.frames)], want, `the page's loop ${order}, the pattern ${moves ? 'moves' : 'at rest'}`);
    if (order === 'first') assert.equal(told.frames.length, want.length, 'and none of them twice');
    // (at rest these are the only pictures there are: until Mon 28 Dec 2026 a card that was late with them alone was late unseen)
    const looks = told.looks.filter((at) => at >= told.frames[0]);      // (`frames` counts anew once it runs)
    assert.ok(looks.length > 9 && looks.every((at) => told.frames.includes(at)), JSON.stringify([looks, told.frames]));
    assert.equal(told.idles, 0);
    clocksView.setOn(false);
  }
});

// (Until Fri 25 Dec 2026 a print that was stopped by its key asked for a frame at every refresh of the screen, and drew nothing in it)
test('a print that is stopped asks for no frame, the Clocks and Draw alike; a picture of it that went through a shutter it still looks after, and let go it runs on from where it stood', (t) => {
  for (const [name, create] of [['the Clocks', createClocksView], ['Draw', createDrawView]]) {
    const b = browser(t), told = { frames: 0, idles: 0, asked: 0, drawn: 0 }, { m, base } = lay('2222');
    t.mock.method(performance, 'now', () => b.timeline.currentTime);
    const wheel = { ...makeElement('E', 'wheel', [0.1, 0.1, 1], [1, 0, 0], { r: 0.2, speed: 1 }), id: 1 };
    const own = new Proxy({}, { get: (o, k) => (k === 'clearRect' ? () => { told.drawn++; } : k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
    const view = create({
      canvas: { hidden: true, width: 0, height: 0, style: {}, getContext: () => own }, isShown: () => true, pictureDue: () => true, paneAnimating: () => false,
      requestFrame: (fn) => requestAnimationFrame(fn), cancelFrame: () => {},
      onFrame: () => { told.frames++; }, onIdle: () => { told.idles++; }, onPaneFrame: () => true, redraw: () => { told.asked++; },
      getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => plain,
      getItems: (fr) => ({ items: foldedItems({ items: [wheel] }, fr.set, fr.locate), rev: 1 }), getPicked: () => null, onSet: () => {}, dark: () => true,
    });
    const drawn = () => { const n = told.drawn; told.drawn = 0; return n > 0; }, atRest = () => view.sync({ kind: 'E', rest: true });
    view.setOn(true); atRest();
    for (let i = 0; i < 4; i++) { b.beat(); assert.equal(b.asks(), 1, `${name}: while it runs each frame asks for the next`); }
    // stopped before a frame in which the pane draws, too: the page is told that its motion is over
    view.pause(true); const at = view.time(), next = b.timeline.currentTime + 1000 / 60;
    b.timeline.currentTime = next; atRest(); b.timeline.currentTime = next - 1000 / 60;
    assert.equal(b.beat(), next);
    assert.deepEqual([b.asks(), told.idles], [0, 1], `${name}: stopped, it asks no more`);
    for (let i = 0; i < 30; i++) b.beat();
    assert.deepEqual([b.asks(), told.idles, view.time()], [0, 1, at], name);
    // whatever is changed about it comes with a picture of the pane, or from the hand
    drawn(); m.st.view = [1, 0, 0.3, 0, 1, 0.1, 0, 0, 1]; atRest();
    assert.deepEqual([drawn(), b.asks()], [true, 0], `${name}: it is drawn as the pane is`);
    view.seek(at + 1); assert.deepEqual([drawn(), b.asks()], [true, 0], `${name}: at another moment`);
    // the pane has it in a picture of its own, exposed: should the sharp one not come, it is asked for
    assert.equal(view.paintInto(ctx), true); view.sync({ kind: 'E', motion: { kind: 'E', open: 1 / 60 } });
    assert.equal(b.asks(), 1, `${name}: a picture through a shutter is looked after`);
    for (let i = 0; i < 16; i++) b.beat();
    assert.deepEqual([b.asks(), told.asked > 0], [1, true], name);
    atRest(); b.beat();
    assert.equal(b.asks(), 0, `${name}: the sharp one is there`);
    const frames = told.frames;
    view.pause(false);
    assert.equal(b.asks(), 1, `${name}: let go`);
    for (let i = 0; i < 6; i++) b.beat();
    assert.deepEqual([b.asks(), told.frames - frames], [1, 6], `${name}: and it runs`);
    assert.ok(Math.abs(view.time() - (at + 1) - 0.1) < 1e-6, `${name}: from where it stood`);
    view.setOn(false);
    performance.now.mock.restore();
  }
});

test('the page hands the prints with a loop of their own its clock and its meters: the Clocks and Draw alike', () => {
  const page = pageSrc();
  const part = (start, end) => { const i = page.indexOf(start); assert.ok(i > 0, start); return page.slice(i, page.indexOf(end, i)); };
  // (page-copies.js: what both are handed, and what a frame of either's own motion is)
  const asked = part('const asked = {', '\n};'), ownFrame = part('const ownFrame = (view) => (t) => {', '\n};');
  assert.match(asked, /pictureDue, requestFrame, cancelFrame,/, "the page's clock");
  assert.match(asked, /onIdle: \(\) => endStreak\('pattern'\)/, 'where its motion ends, the streak ends');
  assert.match(asked, /onStood: \(\) => \{ if \(paintingTorus\(\)\) torusPrint\.paint\(\); \}/, 'and a figure that wears the print is painted with the picture that it stands in');
  assert.match(ownFrame, /recordFrame\('pattern', t\);/, "a picture of its own motion is one of the pattern's frames");
  assert.match(ownFrame, /getSkipLog\(\)\?\.noteFrameRendered\?\.\(/, "and one of the telemetry's");
  for (const [create, view] of [['createClocksView', 'clocksView'], ['createDrawView', 'drawView']]) {
    const wiring = part(`${create}({`, '\n});');
    assert.match(wiring, /^create\w+\(\{\s*\.\.\.asked,/, `${create}: the page's clock`);
    assert.ok(wiring.includes(`onFrame: ownFrame(() => ${view}), onPaneFrame: paneFrame,`), `${create}: its own motion is counted, in the pane's pictures of it too`);
  }
});
