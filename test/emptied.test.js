// What the page keeps from one picture to the next, on a 2D canvas or in a context, and the browser takes away. With its graphics process, which a phone ends for a page that was put away, all such pictures go: each 2D canvas comes back empty
// (`contextrestored`), and each context with nothing of what was made in it. Until Mon 28 Dec 2026 the page went on with the empty ones: a drawing had no strokes, the Clocks on a ball no outlines, the figure on the Surface no print, and
// the Jets in Peirce's square and Lee's triangle were black, until something else was put on. Here by canvases that only count; in Chrome, whose graphics process is ended: tools/check/ui/on-a-phone-no-picture-stands-empty-….
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClocksPaint } from '../src/clocks-paint.js';
import { createDrawView } from '../src/draw-view.js';
import { foldedItems, makeElement, makeStroke } from '../src/draw-model.js';
import { setFramesAhead } from '../src/ahead.js';
import { clockInk } from '../src/clocks-view.js';
import { SCROLLS } from '../src/clocks.js';
import { createSheetLut } from '../src/sphere-chart.js';
import { LEE_ID, PEIRCE_ID } from '../src/chart-ids.js';
import { createProxyMockGl } from './_gl-mock.js';
import { swapGlobals } from './_dom.js';
import { lay } from './_draw-helpers.js';

/** Canvases that count what is painted on each, and are emptied as a browser empties them. */
function canvases() {
  const all = [], make = () => {
    const cv = Object.assign(new EventTarget(), { width: 0, height: 0, hidden: false, style: {}, painted: 0, setAttribute() {}, remove() {}, getContext: (kind) => (kind === '2d' ? d2 : null) });
    const d2 = new Proxy({ canvas: cv }, { get: (o, k) => (k in o ? o[k] : k === 'fill' || k === 'stroke' ? () => { cv.painted++; } : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
    all.push(cv);
    return cv;
  };
  return { all, make, empty: (cv) => { cv.painted = 0; cv.dispatchEvent(new Event('contextrestored')); } };
}

test('the Clocks\' empty parts and their outlines, which are painted once while the picture stands, are painted anew, and a picture is asked for', (t) => {
  const C = canvases(), page = swapGlobals({ document: { createElement: C.make } });
  t.after(page.restore);
  let asked = 0;
  const bucket = (name) => ({ both: name, fill: null, edge: null, pole: null, poled: false, body: 1, line: 1, sizes: [] }), laid = { stamp: 1, paths: [bucket('a scroll')], items: [[]], faint: [[]], flats: [[]], slid: [[]], flatKept: [null], dots: [[]], dotted: 0, frames: 1 };
  const paint = createClocksPaint({ width: 100, height: 100 }, () => { asked++; }), g = C.make().getContext('2d'), cls = [{ ph: 0.2, ink: clockInk(1, 0), part: 0.4, span: SCROLLS.map(() => null), sweep: null }];
  const frame = () => { paint(g, { W: 100, H: 100, dark: true, laid, still: false }, cls, { dPhi: 0, soft: 0 }, null, true); return C.all.slice(1).map((cv) => cv.painted); };
  assert.deepEqual([frame(), frame()], [[1, 1], [1, 1]], 'once, and kept');
  for (const cv of C.all.slice(1)) C.empty(cv);
  assert.ok(asked >= 1);
  assert.deepEqual(frame(), [1, 1]);
});

test('so are the strokes under what moves in a drawing; and the drawing\'s own canvas, where nothing moves', (t) => {
  for (const things of [[makeStroke('E', [0.1, 0.1, 1, 0.4, 0.3, 1], { ink: 'c1', w: 0.03 }), makeElement('E', 'cannon', [0.2, 0.2, 1], [1, 0.3, 0], { r: 0.03, n: 2, speed: 0.6, life: 3 })], [makeStroke('E', [0.1, 0.1, 1, 0.4, 0.3, 1], { ink: 'c1', w: 0.03 })]]) {
    const C = canvases(), page = swapGlobals({ document: { timeline: { currentTime: 1000 }, createElement: C.make }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, Path2D: class { moveTo() {} lineTo() {} closePath() {} arc() {} rect() {} addPath() {} }, getComputedStyle: () => ({ backgroundColor: 'rgb(0, 0, 0)' }) });
    setFramesAhead(false); t.after(() => { page.restore(); setFramesAhead(true); });
    const { m, base } = lay('2222'), canvas = Object.assign(C.make(), { parentElement: { insertBefore() {} }, nextSibling: null });
    const disc = { kind: 'E', euclidChart: 'plane', rect: () => ({ width: 800, height: 600, left: 0, top: 0 }), unitAt: () => 0.01, toScreen: (p) => [400 + 100 * p[0], 300 - 100 * p[1]], toPoint: (x, y) => [(x - 400) / 100, (300 - y) / 100, 1] };
    let asked = 0;
    const view = createDrawView({
      canvas, isShown: () => true, pictureDue: () => true, paneAnimating: () => false, requestFrame: () => 1, cancelFrame() {}, redraw() { asked++; }, dark: () => true,
      getModel: () => m, getBase: () => base, getPlan: () => ({ tc: null }), getDisc: () => disc, getItems: (fr) => ({ items: foldedItems({ items: things }, fr.set, fr.locate), rev: 1 }), getPicked: () => null, onSet() {},
    });
    view.setOn(true); view.sync({ kind: 'E', rest: true });
    const kept = C.all.filter((cv) => cv !== canvas && cv.painted > 0), on = things.length > 1 ? kept : [canvas], had = on.map((cv) => cv.painted);
    assert.equal(kept.length, things.length > 1 ? 1 : 0, 'the strokes have a canvas of their own where something moves');
    assert.ok(had[0] > 0);
    view.sync({ kind: 'E', rest: true });
    assert.deepEqual(on.map((cv) => cv.painted), had, 'and are not painted again while the picture stands');
    asked = 0;
    for (const cv of on) C.empty(cv);
    assert.ok(asked >= 1, 'a picture is asked for');
    view.sync({ kind: 'E', rest: true });
    assert.deepEqual(on.map((cv) => cv.painted), had);
    view.setOn(false);
  }
});

test('the table of a ball\'s sheet goes with its context, whoever still holds it', () => {
  for (const id of [PEIRCE_ID, LEE_ID]) {
    let made = 0;
    const card = createProxyMockGl(), canvas = new EventTarget(), gl = new Proxy(card, { get: (o, k) => (k === 'canvas' ? canvas : k === 'createTexture' ? () => ({ of: ++made }) : o[k]) });
    const first = createSheetLut(gl, id), again = createSheetLut(gl, id);
    assert.ok(first && again.tex === first.tex && made === 1, 'one for a context');
    canvas.dispatchEvent(new Event('webglcontextlost'));
    const next = createSheetLut(gl, id);
    assert.ok(next.tex !== first.tex && made === 2);
    first.dispose(); again.dispose();
    assert.equal(createSheetLut(gl, id).tex, next.tex, 'and who lets go of the old one takes nothing from the new');
  }
});

test('the picture that the figure on the Surface wears is laid on a canvas that says so when it is emptied', () => {
  const src = fs.readFileSync(new URL('../src/torus-print.js', import.meta.url), 'utf8');
  assert.match(src, /const newTile = \(\) => whenEmptied\(document\.createElement\('canvas'\), onLines\);/);
  assert.doesNotMatch(src, /\btile = document\.createElement/, 'and there is no other');
});
