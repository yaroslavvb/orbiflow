// A drawing with many things that move by themselves, while the pattern stands (src/draw-view.js, layAtRest; src/draw-chip.js). Painted on the canvas copy by copy his of Sat 19 Dec 2026 on ∗642 held the page 38 to 49 ms a picture, and the
// same drawing in motion, which the graphics card lays, a third of that. DESIGN_PRINCIPLES.md, 8. Here, with a card that only listens: who lays which picture, that the lines are laid once, and that at no moment both canvases have the drawing, or
// neither. That the two pictures are one is the browser's to say (tools/check/draw/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrawView } from '../src/draw-view.js';
import { foldedItems, makeElement, makeStroke } from '../src/draw-model.js';
import { shaderCompile } from '../src/shader-compile.js';
import { setFramesAhead } from '../src/ahead.js';
import { createProxyMockGl } from './_gl-mock.js';
import { lay } from './_draw-helpers.js';

/** A page in which 2222 stands in Draw, with these things. `beat()` is a frame of the browser's; `ink`: what was painted on the print's own canvas since it was last asked, and `told`, what the cards were told. */
function page(t, items, { hasCard = true } = {}) {
  const cards = [], calls = [], timeline = { currentTime: 1000 };
  let asked = [], painted = 0, rev = 1, drawn = items, tc = null;
  const silent = (count) => new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'fill' || k === 'stroke' ? () => { painted += count; } : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const canvasOf = (own = 0) => {
    const mock = createProxyMockGl(), d2 = silent(own), cv = { width: 0, height: 0, hidden: false, style: {}, setAttribute() {}, addEventListener() {}, remove() {}, getContext: (kind) => (kind === '2d' ? d2 : !hasCard ? null : (cards.includes(cv) || cards.push(cv), cv.gl)) };
    cv.gl = new Proxy(mock, { get: (o, k) => (k === 'canvas' ? cv : typeof o[k] === 'function' && k !== 'isContextLost' ? (...a) => { calls.push([k, ...a.map((v) => (ArrayBuffer.isView(v) ? v.slice() : v))]); return o[k](...a); } : o[k]) });
    return cv;
  };
  const given = { document: { timeline, createElement: () => canvasOf() }, requestAnimationFrame: (fn) => asked.push(fn), cancelAnimationFrame() {}, Path2D: function () { return silent(0); }, getComputedStyle: () => ({ backgroundColor: 'rgb(0, 0, 0)' }) };
  for (const key of Object.keys(given)) { const had = Object.getOwnPropertyDescriptor(globalThis, key); Object.defineProperty(globalThis, key, { value: given[key], configurable: true, writable: true }); t.after(() => { if (had) Object.defineProperty(globalThis, key, had); else delete globalThis[key]; }); }
  setFramesAhead(false); t.after(() => setFramesAhead(true));
  const { m, base } = lay('2222'), canvas = Object.assign(canvasOf(1), { parentElement: { insertBefore() {} }, nextSibling: null });
  const disc = { kind: 'E', euclidChart: 'plane', rect: () => ({ width: 800, height: 600, left: 0, top: 0 }), unitAt: () => 0.01, toScreen: (p) => [400 + 100 * p[0], 300 - 100 * p[1]], toPoint: (x, y) => [(x - 400) / 100, (300 - y) / 100, 1] };
  const view = createDrawView({
    canvas, isShown: () => true, pictureDue: () => true, paneAnimating: () => false, requestFrame: (fn) => requestAnimationFrame(fn), cancelFrame() {}, redraw() {}, dark: () => true,
    getModel: () => m, getBase: () => base, getPlan: () => ({ tc }), getDisc: () => disc, getItems: (fr) => ({ items: foldedItems({ items: drawn }, fr.set, fr.locate), rev }), getPicked: () => null, onSet() {},
  });
  view.setOn(true); view.sync({ kind: 'E', rest: true });
  t.after(() => view.setOn(false));
  return {
    view, ink: () => { const n = painted; painted = 0; return n; }, told: () => calls.splice(0), beat() { timeline.currentTime += 1000 / 60; for (const fn of asked.splice(0)) fn(timeline.currentTime); },
    now: (its) => { drawn = its; rev++; view.touch(); }, inColour: (text) => { ({ tc } = lay('2222', text)); }, rests: () => view.sync({ kind: 'E', rest: true }), moves: () => { const gl = canvasOf().gl; return () => { const done = view.paintMesh(gl, 'pane', 1600, 1200); view.sync({ kind: 'E', motion: { open: 1 / 60 } }); return done; }; },
  };
}
const line = (x) => makeStroke('E', [x, 0.1, 1, x + 0.3, 0.3, 1], { ink: 'c1', w: 0.03 }), cannon = (x, n = 12) => makeElement('E', 'cannon', [x, 0.2, 1], [1, 0.3, 0], { r: 0.03, n, speed: 0.6, life: 3 });
const count = (calls, name) => calls.filter(([k]) => k === name).length;

test('many things that move are laid by the card while the pattern stands: the lines under them once, and nothing on the canvas', async (t) => {
  const many = [line(0.1), line(0.2), ...Array.from({ length: 12 }, (_, i) => cannon(0.05 * i))], P = page(t, many);
  P.beat(); assert.ok(P.ink() > 0 && !P.view.state().mesh.atRest, 'the canvas has it until the card\'s part is made');
  await shaderCompile.whenIdle(); P.beat(); await shaderCompile.whenIdle(); P.beat();
  assert.equal(P.view.state().mesh.atRest, true, P.view.state().mesh.why); assert.ok(P.view.state().balls > 6000);
  P.ink(); P.told();
  for (let i = 0; i < 5; i++) {
    P.beat();
    const told = P.told();
    assert.deepEqual([P.ink(), count(told, 'blitFramebuffer'), P.view.state().mesh.atRest], [0, 1, true], 'one copy of the lines, and what moves');
    assert.ok(count(told, 'drawArraysInstanced') > 1 && count(told, 'texImage2D') === 0);
  }
  const under = () => { P.beat(); return count(P.told(), 'clear'); }, usual = under();
  assert.equal(under(), usual);
  // (another line, by the hand: the lines are laid anew in that picture, and once)
  P.now([...many, line(0.4)]); P.beat(); assert.ok(count(P.told(), 'clear') > usual); assert.equal(under(), usual); assert.equal(P.ink(), 0);
  // (and in the picture that shows other colours over the same view)
  P.inColour('c2.1.0.0'); P.beat(); assert.ok(count(P.told(), 'clear') > usual); assert.equal(P.view.state().N, 2); P.inColour(''); P.beat(); P.told(); assert.equal(under(), usual); P.ink();
  // (stopped, it stands as it is, by the same painter)
  P.view.pause(true); P.view.seek(P.view.time()); assert.deepEqual([P.ink(), P.view.state().mesh.atRest], [0, true]); P.view.pause(false);
});

test('what is kept from one picture to the next is what a picture that is laid anew has: a wheel, a cannon, a pulse and a line with beads', async (t) => {
  const E = (type, x, o) => makeElement('E', type, [x, 0.25, 1], [1, 0.2, 0], { ink: 'c2', w: 0.02, a: 0.7, ...o }), things = [line(0.1), makeStroke('E', [0.1, 0.4, 1, 0.5, 0.5, 1], { ink: 'c3', w: 0.02, beads: 5, speed: 1 }), ...Array.from({ length: 12 }, (_, i) => cannon(0.05 * i))];
  for (const x of [0.15, 0.3]) things.push(E('wheel', x, { r: 0.12, n: 5, speed: 2 }), E('pulse', x + 0.05, { n: 3, speed: 0.4, life: 1 }));
  const P = page(t, things), moving = P.moves();
  for (let i = 0; i < 3; i++) { P.beat(); await shaderCompile.whenIdle(); }
  moving(); await shaderCompile.whenIdle(); P.rests();
  for (const at of [0.4, 2.9]) {
    // (the stretches that went to the card last, of the picture that stands and of the pane's)
    const last = (paint) => { P.told(); paint(); return P.told().filter(([k, , data]) => k === 'bufferData' && data instanceof Float32Array).at(-1)[2]; };
    P.view.pause(true, at + 0.1); P.view.seek(at + 0.05);
    const stands = last(() => P.view.seek(at));
    assert.equal(P.view.state().mesh.atRest, true); assert.ok(stands.length > 1e4);
    assert.deepEqual(stands, last(() => assert.equal(moving(), true))); P.rests();
  }
});

test('a hand that moves the pattern takes the picture over from the card at rest, and gives it back, with none in between on the canvas; and never two of them', async (t) => {
  const P = page(t, [line(0.1), ...Array.from({ length: 12 }, (_, i) => cannon(0.05 * i))]), moving = P.moves();
  P.beat(); await shaderCompile.whenIdle(); P.beat(); await shaderCompile.whenIdle(); P.beat();
  moving(); await shaderCompile.whenIdle(); P.rests(); P.ink();
  for (let i = 0; i < 3; i++) {
    assert.equal(P.view.state().mesh.atRest, true);
    assert.equal(moving(), true);
    assert.deepEqual([P.view.state().mesh.atRest, P.view.state().baked, P.ink()], [false, true, 0], 'the pane has it');
    P.rests(); assert.deepEqual([P.view.state().mesh.atRest, P.view.state().baked, P.ink()], [true, false, 0], 'and at rest the card again');
  }
});

test('a few things are the canvas\'s, and no context is opened for them; from many to few it goes over once, and not to and fro', async (t) => {
  const few = [line(0.1), cannon(0.1)], P = page(t, few);
  for (let i = 0; i < 4; i++) { P.beat(); await shaderCompile.whenIdle(); }
  assert.ok(P.ink() > 0); assert.deepEqual([P.view.state().mesh.atRest, count(P.told(), 'linkProgram')], [false, 0]);
  const many = [...few, ...Array.from({ length: 40 }, (_, i) => cannon(0.02 * i, 4))];
  P.now(many); for (let i = 0; i < 4; i++) { P.beat(); await shaderCompile.whenIdle(); }
  assert.equal(P.view.state().mesh.atRest, true); P.ink();
  // (as many as lie between the two marks stay where they are)
  let things = many;
  const lays = () => P.view.state().balls + P.view.state().prims;
  while (lays() > 5500) { things = things.slice(0, -1); P.now(things); P.beat(); assert.deepEqual([P.view.state().mesh.atRest, P.ink()], [true, 0], `${lays()} of them`); }
  assert.ok(lays() > 4000, `${lays()}`); P.beat(); P.beat(); assert.equal(P.view.state().mesh.atRest, true);
  P.now(few); P.beat(); P.beat(); assert.equal(P.view.state().mesh.atRest, false); assert.ok(P.ink() > 0);
  P.now(things); P.beat(); P.beat(); assert.equal(P.view.state().mesh.atRest, false, `${lays()} of them, from below`);
});

test('a page that opens on more than the canvas can lay has what moves in the middle of the picture until the card\'s part is made, and then all of it; and where no card is to come the canvas has all of it', async (t) => {
  const pulses = Array.from({ length: 6 }, (_, i) => makeElement('E', 'pulse', [0.1 * i, 0.2, 1], [1, 0, 0], { ink: 'c2', w: 0.02, n: 12, speed: 0.9, life: 2 })), lays = (P) => P.view.state().balls + P.view.state().prims;
  const Q = page(t, pulses, { hasCard: false }); Q.beat(); await shaderCompile.whenIdle(); Q.beat(); const all = lays(Q); assert.ok(Q.ink() > 0 && all > 3000); Q.view.setOn(false);
  const P = page(t, pulses); P.beat();
  assert.ok(lays(P) < 0.5 * all && lays(P) > 0.05 * all && P.ink() > 0, `${lays(P)} of ${all}`);
  await shaderCompile.whenIdle(); P.beat(); await shaderCompile.whenIdle(); P.beat();
  assert.equal(P.view.state().mesh.atRest, true); assert.ok(lays(P) > 0.9 * all, `${lays(P)} of ${all}`);
  P.ink(); P.beat(); assert.deepEqual([P.view.state().mesh.atRest, P.ink()], [true, 0]);
});
