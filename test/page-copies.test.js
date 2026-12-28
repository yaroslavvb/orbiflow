// page-copies.test.js: when what one press can bring is begun before the press (src/page-copies.js, prepareAhead): once nothing has
// been drawn for a second, one thing at a time, and not while the page moves, sleeps or has the Surface in front.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageCopies } from '../src/page-copies.js';
import { shaderCompile } from '../src/shader-compile.js';
import { loop } from '../src/loop.js';

/** The page round a pane of a ball that says what it is asked to begin; its clock goes by `to(ms)`. */
function page(t) {
  let now = 0;
  const begun = [], timers = [], turns = [], is = { front: true, moves: false, asleep: false, making: false, left: 0, names: 0 }, nothing = new Proxy({}, { get: () => () => null });
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => timers.push({ at: now + ms, fn }));
  t.mock.method(loop, 'isActive', () => is.moves);
  t.mock.method(loop, 'isPaused', () => is.asleep);
  t.mock.method(loop, 'afterPicture', (key, fn) => { turns.push({ key, fn }); });
  t.mock.method(shaderCompile, 'getState', () => ({ active: is.making }));
  const disc = { kind: 'S', sphereChart: 'globe', draw() {}, prepareGL: () => begun.push('pane'), prepareAhead: () => begun.push(disc.sphereChart), getChainGL: () => null, firstDraw: () => is.left > 0 && !!begun.push('draw' + is.left--), hasFirstDraws: () => is.left > 0,
    nameAhead: () => is.names > 0 && !!is.names--, hasNamesToCome: () => is.names > 0 };
  const parts = Object.fromEntries(['fluid', 'timeColor', 'play', 'loop', 'meters', 'pacer', 'cuts', 'pick'].map((k) => [k, nothing]));
  createPageCopies({
    page: { print: { kind: 'quotient' }, view: { m: { kind: 'S' } }, pane: {}, hand: {}, choice: { sel: [] }, layout: {} }, ask: { paintingTorus: () => false },
    parts: { ...parts, disc, camera: { clocksCam: {} }, layout: { shown2: () => is.front }, theme: { isDark: () => false } }, dom: { $: () => null, stage2: null },
  });
  const to = (ms) => { while (timers.length && timers[0].at <= ms) { const next = timers.shift(); now = next.at; next.fn(); } now = ms; return [begun.join(' '), timers.length]; };
  return { is, disc, to, turns, draw: () => disc.draw({}) };
}

test('what one press can bring is begun once nothing has been drawn for a second, one thing at a time, and then nothing waits', (t) => {
  const p = page(t);
  for (const at of [0, 400, 900]) { p.to(at); p.draw(); }
  assert.deepEqual(p.to(1890), ['', 1]);
  assert.deepEqual(p.to(1910), ['pane', 1]);
  p.is.making = true;
  assert.deepEqual(p.to(4000), ['pane', 1], 'the next waits until that is made');
  p.is.making = false;
  assert.deepEqual(p.to(5000), ['pane globe', 0]);
  p.draw();
  assert.deepEqual(p.to(9000), ['pane globe', 0], 'the same picture again brings nothing more');
  p.disc.sphereChart = 'lee'; p.draw();
  assert.deepEqual(p.to(12000), ['pane globe pane lee', 0]);
});

test('then the first draws that another print or chart would wait for, one at a time, for as long as there are more, and at every rest: also of a painter that came long after the page', (t) => {
  const p = page(t);
  p.is.left = 3; p.draw();
  assert.deepEqual(p.to(1410), ['pane globe draw3', 1]);
  p.is.moves = true;
  assert.deepEqual(p.to(8000), ['pane globe draw3', 1], 'none under a hand');
  p.is.moves = false;
  assert.deepEqual(p.to(8430), ['pane globe draw3 draw2', 1]);
  p.draw();
  assert.deepEqual(p.to(8500), ['pane globe draw3 draw2 draw1', 0], 'a picture that they asked for is no end of the rest');
  p.is.left = 1; p.disc.sphereChart = 'lee'; p.draw();
  assert.deepEqual(p.to(16000), ['pane globe draw3 draw2 draw1 pane lee draw1', 0]);
});

// (*642's Quotient, whose context was taken away while the page was put away: the Chain chosen seven seconds after it was back stood for 687 ms
// under the first move, by the times of an M5, and for 361 on the live page of that day)
test('a painter whose context was taken away and given back has them all made again at the next rest, though the same view is up', (t) => {
  const p = page(t);
  p.is.left = 1; p.draw();
  assert.deepEqual(p.to(3000), ['pane globe draw1', 0]);
  p.is.left = 2; p.draw();                                                             // (it is back, and the pane is drawn by it)
  assert.deepEqual(p.to(3900), ['pane globe draw1', 1], 'not before the page has rested');
  assert.deepEqual(p.to(6000), ['pane globe draw1 draw2 draw1', 0], 'and nothing else is asked for anew');
});

test('and nothing is begun while the page moves, sleeps or has the Surface in front; asleep, nothing in it wakes to look', (t) => {
  const p = page(t);
  p.draw(); p.is.moves = true;
  assert.deepEqual(p.to(60_000), ['', 1]);
  p.is.moves = false; p.is.asleep = true;
  assert.deepEqual(p.to(600_000), ['', 0]);
  p.is.asleep = false; p.draw();
  assert.deepEqual(p.to(603_000), ['pane globe', 0]);
  p.disc.sphereChart = 'peirce'; p.draw(); p.is.front = false;
  assert.deepEqual(p.to(620_000), ['pane globe', 0]);
  p.is.front = true; p.draw();
  assert.deepEqual(p.to(630_000), ['pane globe pane peirce', 0]);
});

// (their first scroll under the Jets or the Clocks, where no rest comes, stood for the 23 to 49 ms of it: Sun 27 Dec 2026)
test('the letters of the names in a picture are made between two pictures, and wait for no rest: they are the page\'s own work, and no question to its card', (t) => {
  const p = page(t);
  p.draw(); assert.equal(p.turns.length, 0, 'none are up');
  p.is.moves = true; p.is.names = 3; p.draw();
  assert.deepEqual([p.turns.map(({ key }) => key), p.is.names], [['names'], 3], 'not in the picture itself');
  let n = 0; while (p.turns[0].fn()) n++;
  assert.deepEqual([n, p.is.names], [3, 0]);
  p.draw(); assert.equal(p.turns.length, 1, 'and they are asked for once');
});
