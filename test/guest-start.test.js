// guest-start.test.js — what the first press of Unfold or Zip it up may wait for: nothing.
//
// The press made it all in one piece until Wed 23 Dec 2026: a second WebGL2 context, seven programs one after another, each
// with its questions to the card, and the paper's own print, which a painted figure never shows. The page stood still for 80
// to 150 ms of it on his laptop and up to 420 ms on his phone.
// Held here: the programs are begun together and nothing is asked of the card while it makes them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxyMockGl } from './_gl-mock.js';
import { createRenderer } from '../src/vendor/zipper/render3d.js';
import { createSkinBake } from '../src/skin-bake.js';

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
  assert.equal(card.calls('linkProgram'), 7);
  assert.deepEqual(card.askedSince(), []);
  // (a frame that is asked for meanwhile waits for them, and asks the card for no more than whether they are done)
  for (let i = 0; i < 5; i++) { R.setMarkers([]); frame(); assert.equal(R.ready(), false); }
  assert.deepEqual([card.askedSince(), card.calls('drawArrays'), card.calls('clear'), R.stats.frames], [[], 0, 0, 0]);
  card.made = true;
  assert.equal(R.ready(), true);
  R.render();
  assert.deepEqual([R.ok, R.stats.frames, card.calls('linkProgram')], [true, 1, 7]);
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
  assert.equal(R.ready(), true, 'nothing to wait for while there is no context');
  card.log.length = 0;
  for (const f of card.canvas.heard.webglcontextrestored) f({});
  assert.deepEqual([card.calls('linkProgram'), R.ok, R.stats.frames], [7, true, 1]);
});

test('the program that lays the figure\'s print on the sheet is begun with its maker, and waited for by the first who needs it', () => {
  const card = cardOf(), bake = createSkinBake(card.gl);
  assert.equal(card.calls('linkProgram'), 1);
  assert.deepEqual([bake.ready(), card.askedSince()], [false, []]);
  card.made = true;
  assert.equal(bake.ready(), true);
});
