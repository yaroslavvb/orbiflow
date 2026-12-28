// guest-start.test.js — what the first press of Unfold or Zip it up may wait for: nothing.
//
// The press made it all in one piece until Wed 23 Dec 2026: a second WebGL2 context, seven programs one after another, each
// with its questions to the card, and the paper's own print, which a painted figure never shows. The page stood still for 80
// to 150 ms of it on his laptop and up to 420 ms on his phone. And the Pattern's painter was warmed for 700 ms by a clock that
// asked the figure alone whether it stood still: under an Unfold that played.
// Held here: the programs are begun together and nothing is asked of the card while it makes them; what is left is made a piece
// a frame; the paper's print is worked out when it is read; the painter is warmed by two pictures, and never while anything on
// the page moves. The press itself is held to it in the browser (tools/check/unfold/the-press-of-unfold-and-zip-waits-for-nothing.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxyMockGl } from './_gl-mock.js';
import { createRenderer } from '../src/vendor/zipper/render3d.js';
import { createSkinBake } from '../src/skin-bake.js';
import { inTurns } from '../src/guesthelp.js';
import { setFramesAhead } from '../src/ahead.js';
import { bakeDiscs } from '../src/vendor/folding/hyperbolic/print.js';
import { bakeShapes } from '../src/vendor/folding/shapes.js';
import { buildUnfold } from '../src/unfold.js';
import { createTorusPrint } from '../src/torus-print.js';
import { decode } from '../src/model.js';

const DONE = 0x91b1;                       // COMPLETION_STATUS_KHR
/**
 * A card that makes its programs in its own time, and writes down all it is told. card.made: are they done; card.refuses(source):
 * a shader it cannot make; card.log: [name, what] of each call; askedSince(): the questions since the first program was begun, for
 * the answer to each waits for all that the card has in hand (but whether a program is done, which it says at once).
 */
function cardOf() {
  const inner = createProxyMockGl(), card = { made: false, refuses: () => false, log: [] };
  const own = {
    getExtension: (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: DONE } : {}),
    shaderSource: (sh, text) => { inner.shaderSource(sh, text); sh.text = text; },
    attachShader: (p, sh) => { inner.attachShader(p, sh); (p.texts ||= []).push(sh.text); },
    getProgramParameter: (p, what) => (what === DONE ? card.made : what === inner.LINK_STATUS ? !p.texts.some(card.refuses) : inner.getProgramParameter(p, what)),
  };
  card.gl = new Proxy(inner, {
    get(t, k) {
      const f = own[k] ?? t[k];
      return typeof f !== 'function' ? f : (...a) => { card.log.push([k, a[1] === DONE ? 'done?' : k === 'getExtension' ? a[0] : '']); return f(...a); };
    },
  });
  card.calls = (name) => card.log.filter(([k]) => k === name).length;
  // (an extension that is on already is no question: the browser knows it)
  card.askedSince = () => {
    const from = card.log.findIndex(([k]) => k === 'compileShader'), on = new Set(card.log.slice(0, from).filter(([k]) => k === 'getExtension').map(([, what]) => what));
    return card.log.slice(from).filter(([k, what]) => /^(?:get|check|is|read)/.test(k) && what !== 'done?' && !(k === 'getExtension' && on.has(what))).map(([k, what]) => (k + ' ' + what).trim());
  };
  card.canvas = {
    clientWidth: 400, clientHeight: 300, width: 0, height: 0, style: {}, parentElement: null, heard: {},
    getContext: () => card.gl, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }),
    hasAttribute: () => true, getAttribute: () => null, setAttribute() {}, addEventListener(type, fn) { (this.heard[type] ||= []).push(fn); },
  };
  inner.canvas = card.canvas;
  return card;
}
/** The browser's frames, by hand: frame() runs those that were asked for. */
function frames(t) {
  const was = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  let id = 0, wants = new Map(), at = 1000;
  globalThis.requestAnimationFrame = (f) => { wants.set(++id, f); return id; };
  globalThis.cancelAnimationFrame = (k) => { wants.delete(k); };
  t.after(() => { [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = was; });
  return () => { const now = [...wants.values()]; wants = new Map(); at += 1000 / 60; for (const f of now) f(at); return now.length; };
}

test('the renderer under Unfold and Zip begins all its programs at once, and asks the card nothing while it makes them', (t) => {
  const frame = frames(t), card = cardOf(), R = createRenderer(card.canvas, {});
  assert.equal(card.calls('linkProgram'), 10, 'the scene\'s, the shutter\'s and the signs\'');
  assert.deepEqual(card.askedSince(), []);
  // (a frame that is asked for meanwhile waits for them, and asks the card for no more than whether they are done)
  for (let i = 0; i < 5; i++) { R.setMarkers([]); frame(); assert.equal(R.ready(), false); }
  assert.deepEqual([card.askedSince(), card.calls('drawArrays'), card.calls('clear'), R.stats.frames], [[], 0, 0, 0]);
  card.made = true;
  assert.equal(R.ready(), true);
  R.render();
  assert.deepEqual([R.ok, R.stats.frames, card.calls('linkProgram')], [true, 1, 10]);
});

test('a caller that will not wait for the card has its picture at once, as before', (t) => {
  frames(t);
  const card = cardOf(), R = createRenderer(card.canvas, {});
  R.render();
  assert.deepEqual([R.ready(), R.stats.frames], [true, 1]);
});

test('a card that cannot make the programs draws nothing and says so; without the shutter\'s alone every picture is sharp', (t) => {
  frames(t);
  const said = [];
  t.mock.method(console, 'error', (e) => said.push(String(e))); t.mock.method(console, 'warn', () => {});
  const card = cardOf(), R = createRenderer(card.canvas, {});
  card.made = true; card.refuses = (text) => /uOpacity/.test(text);
  assert.deepEqual([R.ready(), R.ok, said.length], [true, false, 1]);
  R.render();
  assert.deepEqual([R.stats.frames, said.length], [0, 1]);
  const sharp = cardOf(), S = createRenderer(sharp.canvas, {});
  sharp.made = true; sharp.refuses = (text) => /sampler2DArray/.test(text);
  assert.equal(S.ready(), true);
  S.render();
  assert.deepEqual([S.ok, S.stats.frames], [true, 1]);
});

test('a lost context begins them again', (t) => {
  frames(t);
  const card = cardOf(), R = createRenderer(card.canvas, {});
  card.made = true; R.ready();
  for (const f of card.canvas.heard.webglcontextlost) f({ preventDefault() {} });
  assert.deepEqual([R.ready(), R.ready(true)], [false, true], 'who waits goes on waiting, for it is on its way back; and who cannot wait goes on without it');
  card.log.length = 0;
  for (const f of card.canvas.heard.webglcontextrestored) f({});
  assert.deepEqual([card.calls('linkProgram'), R.ok, R.stats.frames], [10, true, 1]);
});

// (Mon 28 Dec 2026: of 226 pictures of a visit three stood empty, Zip it up opened a second time at a place on its way)
test('a guest whose context was let go of while it was shut is drawn once its programs are there again, however soon it was opened', async (t) => {
  const frame = frames(t), card = cardOf();
  let isOpen = true;
  const R = createRenderer(card.canvas, { isUsed: () => isOpen });
  card.made = true; R.render();
  isOpen = false;
  for (const f of card.canvas.heard.webglcontextlost) f({ preventDefault() {} });
  isOpen = true; card.made = false;
  assert.equal(R.ready(true), true, 'it is opened at once, and has no picture yet');
  R.setMarkers([]); frame();
  card.log.length = 0;
  for (const f of card.canvas.heard.webglcontextrestored) f({});
  for (let i = 0; i < 3; i++) frame();
  // (whether a context is lost the browser knows by itself)
  assert.deepEqual([R.stats.frames, card.askedSince().filter((q) => q !== 'isContextLost')], [0, []], 'the card is not waited for');
  card.made = true;
  // (a caller that draws by himself, as this one did above, is left to it for a few pictures)
  await new Promise((ok) => { setTimeout(ok, 200); });
  for (let i = 0; i < 3; i++) frame();
  assert.equal(R.stats.frames, 1);
});

test('the program that lays the figure\'s print on the sheet is begun with its maker, and waited for by the first who needs it', (t) => {
  frames(t);
  // (as Unfold makes it: beside a renderer whose own programs the card still has in hand)
  const card = cardOf(), R = createRenderer(card.canvas, {}), bake = createSkinBake(card.gl, { aniso: R.aniso });
  assert.equal(card.calls('linkProgram'), 11);
  assert.deepEqual([bake.ready(), card.askedSince()], [false, []]);
  card.made = true;
  assert.equal(bake.ready(), true);
});

/** A card whose context goes and comes back: what it makes knows the context it was made in, and what is used of an earlier one is refused. nulls: what it makes while it is gone is nothing (else a dead object). */
function cardThatGoes(nulls) {
  const { gl } = cardOf(), heard = {}, card = { lost: false, of: 0, refused: new Set(), drawn: 0, uses: null };
  const make = (k) => (...a) => (card.lost && nulls ? null : Object.assign(gl[k](...a) ?? {}, { of: card.lost ? -1 : card.of }));
  const use = (k) => (...a) => { const x = a.at(-1); if (x && typeof x === 'object' && !card.lost && x.of !== card.of) card.refused.add(k); if (k === 'useProgram') card.uses = x; };
  const own = { isContextLost: () => card.lost, getExtension: () => null, getShaderParameter: () => (card.lost ? null : true), getProgramParameter: (p, what) => (card.lost ? null : gl.getProgramParameter(p, what)) };
  for (const k of ['createProgram', 'createShader', 'createTexture', 'createFramebuffer', 'createBuffer', 'createVertexArray']) own[k] = make(k);
  for (const k of ['useProgram', 'bindTexture', 'bindFramebuffer']) own[k] = use(k);
  own.drawElements = () => { if (!card.lost && card.uses?.of === card.of) card.drawn++; };
  const canvas = { width: 400, height: 300, addEventListener: (type, f) => (heard[type] ||= []).push(f) };
  card.gl = new Proxy(gl, { get: (t, k) => (k === 'canvas' ? canvas : own[k] ?? t[k]) });
  card.goes = () => { card.lost = true; for (const f of heard.webglcontextlost) f({}); };
  card.comes = () => { card.lost = false; card.of++; for (const f of heard.webglcontextrestored) f({}); };
  return card;
}
const SQUARE = { uv: Float32Array.of(-.3, -.3, .3, -.3, .3, .3, -.3, .3), tile: Float32Array.of(-1, -1, 1, -1, 1, 1, -1, 1), tri: Uint16Array.of(0, 1, 2, 0, 2, 3) }, STRAIGHT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const WORN = { shape: { id: 'painted', view: STRAIGHT, front: 'up', turn: 0, camera: () => STRAIGHT, mesh: { at: () => SQUARE } }, picture: { width: 64, height: 64 }, front: [1, 1, 1], back: [0, 0, 0] };

test('a print that comes while the context is gone leaves nothing of it with the maker: the print is laid again by what the new one made', () => {
  for (const nulls of [true, false]) {
    const card = cardThatGoes(nulls), bake = createSkinBake(card.gl), lay = () => { try { return bake.lay(WORN, 256).tex; } catch { return null; } };
    assert.ok(lay() && card.drawn > 0, 'it is laid');
    card.goes();
    lay();                                                                      // (the Jets' next picture, or a play's next step)
    card.comes(); card.drawn = 0;
    const tex = lay();
    assert.deepEqual([[...card.refused], card.drawn > 0, tex?.of], [[], true, 1], nulls ? 'nothing made meanwhile' : 'dead objects made meanwhile');
  }
});

test('what a guest takes to make goes a piece a frame, or all at once for a hand that will not wait', (t) => {
  const frame = frames(t), did = [];
  setFramesAhead(false); t.after(() => setFramesAhead(true));
  function* work() { let now = false; for (const k of 'abcd') { did.push(k + (now ? '!' : '')); now = yield; } }
  inTurns(work());
  assert.deepEqual(did, [], 'nothing of it in the press');
  frame(); assert.deepEqual(did, ['a']);
  frame(); frame(); frame(); assert.deepEqual(did, ['a', 'b', 'c', 'd']);
  frame(); assert.equal(frame(), 0, 'and no frame is asked for when all is made');
  did.length = 0;
  const quick = inTurns(work());
  frame(); quick.now();
  assert.deepEqual([did, frame()], [['a', 'b!', 'c!', 'd!'], 0]);
  did.length = 0;
  const gone = inTurns(work());
  frame(); gone.drop();
  assert.deepEqual([frame(), did], [0, ['a']]);
});

test('the paper\'s own print is worked out when it is read: a sheet that wears the figure\'s never shows it', () => {
  let read = 0;
  const discs = new Proxy([0.1, 0.2, 0.3, -0.4, 0.1, 0.2], { get(t, k) { if (typeof k === 'string' && /^\d+$/.test(k)) read++; return t[k]; } });
  const print = bakeDiscs(discs, [-1, -1, 2], 64);
  assert.deepEqual([read, print.discs, print.tex.size], [0, 2, 64]);
  const data = print.tex.data;
  assert.ok(read > 0 && data.length === 64 * 64 && data.some((v) => v > 128) && data.some((v) => v < 128));
  assert.equal(print.tex.data, data, 'once');
  // (and so on a sheet of each kind: flat, hyperbolic, with a handle, of the sphere)
  for (const key of ['2222', '*632', '**', 'h:2.3.7', 'h:*6.4.2', 'h:o2', 's:5.3.2', 's:x']) {
    const own = buildUnfold(key, {}).print, tex = own.tex ?? bakeShapes(own);
    assert.equal(typeof Object.getOwnPropertyDescriptor(tex, 'data').get, 'function', key);
  }
});

// ---- the Pattern's painter, warm before its first picture is needed

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
/** A painted figure and the page's loop: go(ms) lets the time pass, a frame where one is asked for (or every frame, `on`). */
function pageOf(t, hash, kind = 'quotient') {
  const world = { now: 5000, busy: false, dark: true, asked: true, painted: [] };
  t.mock.method(performance, 'now', () => world.now);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const m = decode(hash), page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: false, mainTab: 'surface' } };
  const disc = { cellScale: 1, setChart() {}, setZoom() {}, invalidateSize() {} }, stage = { setTorusUnfold() {}, setSkin() {}, setTorusTile() {}, card: () => 'desktop_high' };
  const stage2 = { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) };
  world.page = page;
  world.print = createTorusPrint({ stage, stage2, disc, page, isDark: () => world.dark, onCellChange: () => { world.asked = true; }, busy: () => world.busy });
  world.go = (ms, on = false) => {
    for (let k = 0; k < ms; k += 20) {
      world.now += 20; t.mock.timers.tick(20);
      if (!world.asked && !on) continue;
      world.asked = false;
      const drew = !world.print.ruled;                  // (page-loop.js, renderPattern)
      if (drew) world.painted.push(world.now);
      world.print.paint(drew);
    }
  };
  world.print.reset('paint', 1);
  return world;
}

test('the Pattern\'s painter is warmed by two pictures, one frame after the other, when all of the page has stood still', (t) => {
  for (const hash of ['k=oo', 'k=*642', 'k=237', 'k=x']) {
    const w = pageOf(t, hash);
    w.go(8000);
    assert.equal(w.painted.length, 2, hash);
    assert.ok(w.painted[0] >= 5600 && w.painted[1] === w.painted[0] + 20, `${hash}: at ${w.painted}`);
    t.mock.reset(); t.mock.timers.reset();
  }
});

test('nothing is painted for it under an Unfold that plays, nor in a frame that a hand has reached first', (t) => {
  const w = pageOf(t, 'k=*642');
  w.go(200);
  // (his phone, 23 Dec 2026: pressed soon after the figure was drawn; the journey's frames are the guest's, and the page's loop rests)
  w.busy = true; w.go(4000);
  assert.deepEqual(w.painted, []);
  w.busy = false; w.go(3000);
  assert.equal(w.painted.length, 2);
  // by night the painter has other strands: two pictures more, and none while the page's loop is drawing something
  w.dark = false; w.print.reset('paint', 1);
  w.go(3000, true);
  assert.equal(w.painted.length, 2, 'the loop drew something in every frame');
  // (it is asked for, and then a hand is there first)
  for (let k = 0; k < 200 && !w.asked; k++) { w.now += 20; t.mock.timers.tick(20); }
  assert.deepEqual([w.asked, w.print.ruled], [true, false], 'the frame is asked for');
  w.busy = true;
  assert.equal(w.print.ruled, true, 'but the hand is there');
  w.go(400); w.busy = false; w.go(3000);
  assert.equal(w.painted.length, 4, 'both come when the hand has gone');
  // (and a hand that comes down between the two)
  w.dark = true; w.print.reset('paint', 1); w.asked = true;
  for (let k = 0; k < 200 && w.painted.length < 5; k++) w.go(20);
  w.busy = true; w.go(400);
  assert.equal(w.painted.length, 5);
  w.busy = false; w.go(3000);
  assert.equal(w.painted.length, 6);
});

// (Mon 28 Dec 2026, ∗642 opened out of the Jets: the program of a flick follows on the first picture of the Quotient, and came when the way had set out. The picture that it wants was painted as that passed the tile, in the middle of the motion)
test('a picture that is asked for on the way is painted while the tile rests, and not where the way goes on from it at once', (t) => {
  for (const [hash, passes, more] of [['k=x', false, 1], ['k=*642', true, 0]]) {
    const w = pageOf(t, hash);
    w.go(4000);
    const { length } = w.painted;
    w.busy = true; w.print.unfold({ t: 0.5, tile: 0, passes });
    w.print.painterCame(); w.go(1000);
    assert.equal(w.painted.length, length, `${hash}: none on the way`);
    w.print.unfold({ t: 0, tile: 0, passes }); w.go(100);
    assert.equal(w.painted.length, length + more, `${hash}: at the tile`);
    t.mock.reset(); t.mock.timers.reset();
  }
});

test('programs that the warming began, and that come when it is over, have a picture painted with them at the next rest', (t) => {
  // (page-disc.js: the painter says that they are there, and a frame is asked for, which the loop leaves out where the print is a rule)
  const come = (w) => { w.print.painterCame(); w.asked = true; };
  for (const after of [20, 160, 400]) {
    const w = pageOf(t, 'k=2222');
    while (!w.painted.length) w.go(20);
    w.go(after);
    const { length } = w.painted;
    come(w); w.go(4000);
    assert.equal(w.painted.length, length + 1, `${after} ms after they were begun`);
    // (the globe's come after the painter's own)
    w.busy = true; come(w); w.go(4000);
    assert.equal(w.painted.length, length + 1, 'none under a play or a hand');
    w.busy = false; w.go(4000);
    assert.equal(w.painted.length, length + 2);
    t.mock.reset(); t.mock.timers.reset();
  }
  // (before the warming they add nothing to it, and a print that is painted all the time needs none)
  const early = pageOf(t, 'k=2222'); early.go(100); come(early); early.go(4000);
  assert.equal(early.painted.length, 2);
  t.mock.reset(); t.mock.timers.reset();
  const weave = pageOf(t, 'k=2222', 'weave'); weave.go(100); come(weave); weave.go(4000);
  assert.equal(weave.print.ruled, false);
});

test('the other theme has the painter warmed again, though one frame shows it and no more is asked for', (t) => {
  const w = pageOf(t, 'k=*642');
  w.go(4000);
  assert.equal(w.painted.length, 2);
  w.dark = false; w.asked = true; w.go(4000);
  assert.equal(w.painted.length, 4);
});
