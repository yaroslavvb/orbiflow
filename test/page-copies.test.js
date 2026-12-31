// page-copies.test.js: when what one press can bring is begun before the press (src/page-copies.js, prepareAhead): once nothing has
// been drawn for a second, one thing at a time, and not while the page moves, sleeps or has the Surface in front; and under a picture that moves
// when a hand is at the key of a list, or the list is open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageCopies } from '../src/page-copies.js';
import { shaderCompile } from '../src/shader-compile.js';
import { thePace } from '../src/first-draw.js';
import { loop } from '../src/loop.js';
import { decode } from '../src/model.js';
import { roomsNow } from '../src/rooms.js';

/** The page round a pane of a ball that says what it is asked to begin; its clock goes by `to(ms)`. */
function page(t) {
  let now = 0;
  const begun = [], timers = [], turns = [], is = { front: true, moves: false, asleep: false, making: false, figure: false, left: 0, ball: 0, forPress: 0, beside: 0, names: 0, list: '', fluid: false, quick: true, hand: false, play: false, short: 0, waves: 0, kept: false, told: true }, nothing = new Proxy({}, { get: () => () => null });
  const keys = Object.fromEntries(['print-pick', 'print-menu', 'views-key', 'tab-surface'].map((id) => [id, { heard: {}, addEventListener(type, fn) { this.heard[type] = fn; } }]));
  t.mock.method(performance, 'now', () => now);
  let made = 0;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...a) => { timers.push({ id: ++made, at: now + ms, fn: () => fn(...a) }); timers.sort((x, y) => x.at - y.at); return made; });
  t.mock.method(globalThis, 'clearTimeout', (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); });
  t.mock.method(loop, 'isActive', () => is.moves);
  t.mock.method(loop, 'isPaused', () => is.asleep);
  for (const way of ['afterPicture', 'soon']) t.mock.method(loop, way, (key, fn) => { turns.push({ key, fn }); });
  t.mock.method(shaderCompile, 'getState', () => ({ active: is.making }));
  t.mock.method(thePace, 'isBack', () => is.kept);
  t.mock.method(thePace, 'isTold', () => is.told);
  const disc = { kind: 'S', sphereChart: 'globe', draw() {}, mayComeAhead: () => is.quick, prepareGL: () => begun.push('pane'), prepareAhead: () => begun.push(disc.sphereChart), getChainGL: () => null, firstDraw: () => is.left > 0 && !!begun.push('draw' + is.left--), firstDrawForPress: ({ moves, whole }) => begun.includes('pane') && is.forPress > 0 && !!begun.push((moves ? 'move' : 'rest') + (whole ? 'all' : '') + is.forPress--), hasFirstDraws: () => is.left > 0,
    prepareBall: () => is.ball > 0 && !!begun.push('ball' + is.ball--), prepareList: () => is.short > 0 && !!begun.push('short' + is.short--),
    hasHand: () => is.hand, moving: () => false, prepareAside: () => is.beside > 0 && !!begun.push('beside' + is.beside--),
    nameAhead: () => is.names > 0 && !!is.names--, hasNamesToCome: () => is.names > 0 };
  const parts = Object.fromEntries(['fluid', 'timeColor', 'play', 'loop', 'meters', 'pacer', 'cuts', 'pick'].map((k) => [k, nothing])), governor = { get tier() { return is.late ? 1 : 0; } };
  parts.fluid = new Proxy({ prepareFields: (kind) => is.waves > 0 && !!begun.push('waves' + kind + is.waves--) }, { get: (o, name) => o[name] ?? (() => null) });
  Object.assign(parts, { meters: new Proxy({}, { get: (_, name) => (name === 'governor' ? governor : () => null) }), stage: { isComing: () => is.figure }, play: { getPlay: () => is.play }, printMenu: { isPrintMenuOpen: () => is.list.startsWith('prints'), isWholeListOpen: () => is.list === 'prints, all' }, views: { isNoteOpen: () => is.list === 'views' } });
  const view = { m: { kind: 'S' } }, copies = createPageCopies({
    page: { print: { kind: 'quotient' }, view, pane: {}, hand: {}, choice: { sel: [] }, layout: {} }, ask: { paintingTorus: () => false, fluidy: () => is.fluid },
    parts: { ...parts, disc, camera: { clocksCam: {} }, layout: { shown2: () => is.front }, theme: { isDark: () => false } }, dom: { $: (id) => keys[id] ?? null, stage2: null },
  });
  const to = (ms) => { while (timers.length && timers[0].at <= ms) { const next = timers.shift(); now = next.at; next.fn(); } now = ms; return [begun.join(' '), timers.length]; };
  /** The same, with a picture drawn at each sixtieth of a second, after which one waiting turn is taken. */
  const runTo = (ms) => { while (now + 1000 / 60 <= ms) { to(now + 1000 / 60); disc.draw({}); turns.splice(0, 1)[0]?.fn(); } return begun.join(' '); };
  return { is, disc, view, to, runTo, turns, copies, hand: (key, type, pointerType = 'mouse') => keys[key].heard[type]({ pointerType }), draw: () => disc.draw({}) };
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
  assert.deepEqual(p.to(8600), ['pane globe draw3 draw2 draw1', 0], 'a picture that they asked for is no end of the rest');
  p.is.left = 1; p.disc.sphereChart = 'lee'; p.draw();
  assert.deepEqual(p.to(16000), ['pane globe draw3 draw2 draw1 pane lee draw1', 0]);
});

// (the Waves have a drawing context and programs of their own. Made at the first rest of each visit they were eight programs more of every one, and the budget of each view that rests was over, Wed 30 Dec 2026. They came to the short list a day later)
test('the Waves\' programs are made once the list is open, in either form, behind all else, as the page rests and under a picture that moves; and never for a visit that does not come that way', (t) => {
  const p = page(t);
  Object.assign(p.is, { waves: 2, left: 1 }); p.draw();
  assert.deepEqual(p.to(3000), ['pane globe draw1', 0], 'not at a rest');
  p.hand('print-pick', 'pointerenter');
  assert.deepEqual(p.to(4000), ['pane globe draw1', 0], 'nor for a hand at the key of the list');
  p.is.list = 'prints'; p.copies.onList();
  assert.deepEqual(p.to(5000), ['pane globe draw1 wavesS2 wavesS1', 0], 'as it opens under a press');
  p.is.list = 'prints, all'; p.disc.kind = 'H'; p.disc.chart = 'disc'; p.is.waves = 1; p.draw();
  assert.match(p.to(8000)[0], / wavesH1$/, 'a surface of another geometry has another program');
  t.mock.restoreAll();
  // (under the running Jets, which never rest)
  const q = page(t);
  Object.assign(q.is, { moves: true, fluid: true, waves: 2 });
  q.hand('print-pick', 'pointerenter');
  assert.equal(q.runTo(2000), 'pane globe', 'they are two presses from here');
  q.is.list = 'prints';
  assert.equal(q.runTo(2500), 'pane globe', 'and nobody looks for them');
  q.hand('print-menu', 'pointerenter');
  assert.equal(q.runTo(3000), 'pane globe wavesS2 wavesS1', 'as the hand comes into the list');
  t.mock.restoreAll();
  // (and after a drag, by which the pane has a look at its first draws before it again, and finds none: no turn came after that one, and the list stood open with nothing made. A reader's find, Thu 31 Dec 2026)
  const r = page(t);
  r.is.left = 1; r.draw(); r.to(3000); r.is.left = 1; r.draw();
  Object.assign(r.is, { left: 0, waves: 2, list: 'prints' }); r.copies.onList();
  assert.deepEqual(r.to(6000), ['pane globe draw1 wavesS2 wavesS1', 0]);
  t.mock.restoreAll();
});
test('… and not for a surface that has no Waves, nor where the browser has no room for every painter\'s context: there the press opens it', (t) => {
  const p = page(t);
  p.is.waves = 1; p.is.list = 'prints, all'; p.disc.kind = 'E'; p.disc.euclidChart = 'plane'; p.view.m = decode('k=(13).'); p.draw();
  assert.doesNotMatch(p.to(4000)[0], /waves/, 'a rosette of thirteen, which the fluid has no piece of');
  p.view.m = decode('k=7.'); p.disc.euclidChart = 'riemann'; p.draw();
  assert.match(p.to(8000)[0], /wavesE1$/);
  t.mock.restoreAll();
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro XL)' }, configurable: true, writable: true });
  t.after(() => { if (was) Object.defineProperty(globalThis, 'navigator', was); else delete globalThis.navigator; });
  assert.equal(roomsNow().most < 8, true, 'Chrome on Android keeps eight');
  const q = page(t);
  q.is.waves = 1; q.is.list = 'prints, all'; q.draw(); q.copies.onList();
  assert.deepEqual(q.to(4000), ['pane globe', 0]);
});

// (Mon 28 Dec 2026: they were made at the first rest of any surface, and fell under an Unfold; then with no surface but a ball, and a finger on one that had just been pressed met them all)
test('the first draws of a ball as it moves are made while the page rests on another surface, before the rest of what the pane\'s painter has to make, and none under a picture that moves', (t) => {
  const p = page(t);
  Object.assign(p.disc, { kind: 'H', chart: 'disc' });
  Object.assign(p.is, { ball: 2, left: 1 }); p.draw();
  assert.deepEqual(p.to(3000), ['pane globe ball2 ball1 draw1', 0]);
  Object.assign(p.is, { ball: 1, left: 0, moves: true, list: 'prints' }); p.disc.chart = 'klein';
  assert.equal(p.runTo(6000), 'pane globe ball2 ball1 draw1 pane globe', 'though a press is near');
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

// (out of the running Jets every press set out cold until Sun 27 Dec 2026: another painter stood in for the print's own for 0.6 to 2.5 s, softer, and then it jumped)
test('under a picture that moves it is begun when a press is near: a mouse rests on the key of the prints, a finger comes down on it, or their list is open', (t) => {
  for (const [how, comes] of [
    ['a mouse', (p) => { p.hand('print-pick', 'pointerenter'); assert.equal(p.runTo(1050), '', 'one that passes over it asks for nothing'); }],
    ['a finger', (p) => p.hand('print-pick', 'pointerdown', 'touch')], ['the list, by the keyboard', (p) => { p.is.list = 'prints'; }],
  ]) {
    const p = page(t);
    Object.assign(p.is, { moves: true, left: 1, forPress: 3, fluid: true });
    assert.equal(p.runTo(1000), '', 'the Jets never rest');
    comes(p);
    assert.equal(p.runTo(how === 'the list, by the keyboard' ? 2300 : 1400), 'pane rest3 rest2 rest1 globe', `${how}: the painter, the first draws that a print at rest waits for, and then what else a press may ask for`);
    p.is.forPress = 1; p.disc.sphereChart = 'lee';
    if (how === 'a finger') { p.hand('print-pick', 'pointerleave', 'touch'); assert.equal(p.runTo(5000), 'pane rest3 rest2 rest1 globe', 'and nothing once it has gone, with no list open'); }
    t.mock.restoreAll();
  }
});

test('the views\' list has it begun for a print of the pane\'s, and not for a fluid, which makes its own; and a card that would hold each picture for it, in its line, is left alone', (t) => {
  for (const [list, more, made] of [['views', {}, 'pane globe'], ['views', { fluid: true }, ''], ['prints', { quick: false }, ''], ['', {}, '']]) {
    const p = page(t);
    Object.assign(p.is, { moves: true, list }, more);
    assert.equal(p.runTo(3000), made, JSON.stringify({ list, ...more }));
    assert.deepEqual([p.copies.isNear('prints'), p.copies.isNear('views')], [list === 'prints', list === 'views']);
    t.mock.restoreAll();
  }
});

// (a print that runs by itself is no hand: Mon 28 Dec 2026. What a press can bring stood still under it until one was near, and a quick one found nothing linked)
test('beside a print that runs by itself what holds no picture of it goes on, a step at a time, once nothing has been made and nobody has touched the page for a while', (t) => {
  const p = page(t);
  Object.assign(p.is, { moves: true, fluid: true, beside: 3, making: true });
  assert.equal(p.runTo(2000), '', 'the page is at its own programs');
  p.is.making = false;
  assert.equal(p.runTo(4000), '', 'and has just been through with them');
  assert.match(p.runTo(6500), /^beside3 beside2/);
  p.is.hand = true;
  const had = p.runTo(6600);
  assert.equal(p.runTo(9000), had, 'none under a hand');
  p.is.hand = false;
  assert.equal(p.runTo(12000), 'beside3 beside2 beside1');
  p.is.beside = 1;
  assert.equal(p.runTo(20000), 'beside3 beside2 beside1', 'and it is through with them');
  p.disc.sphereChart = 'lee'; p.is.play = true;
  assert.equal(p.runTo(30000), 'beside3 beside2 beside1', 'nor under Play');
  p.is.play = false;
  assert.equal(p.runTo(40000), 'beside3 beside2 beside1 beside1', 'another view may ask for others');
});

// (the card has one line for all the canvases: joined as they were, the print of the Surface was drawn with 0.4 s later than without this, and a quick press found it not there)
test('and none of it while the Surface has programs of its own to come, or a hand is at its tab', (t) => {
  for (const [how, waits, goes] of [
    ['its programs', (p) => { p.is.figure = true; }, (p) => { p.is.figure = false; }],
    ['a hand', (p) => p.hand('tab-surface', 'pointerenter'), (p) => p.hand('tab-surface', 'pointerleave')],
  ]) {
    const p = page(t);
    Object.assign(p.is, { moves: true, fluid: true, beside: 2 });
    waits(p);
    assert.equal(p.runTo(9000), '', how);
    assert.equal(p.copies.isNear('figure'), how === 'a hand');
    goes(p);
    assert.equal(p.runTo(18000), 'beside2 beside1', `${how}, and then it goes on`);
    t.mock.restoreAll();
  }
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

// (the price of the flat Quotient's one mesh, n-1229-164402: it shares no program with another print any more, and the 2D canvas had the first press of each. None of them was ever drawn with ahead at rest)
test('before all of that a page that rests draws with what the prints of the short list are drawn with, whatever else is being made; and where the system has kept those programs it does not wait a second for it', (t) => {
  for (const [how, kept, list, first] of [['a card that is new to them', false, '', 1000], ['one that has them', true, '', 200], ['a hand at the list, and a card that would hold it up', false, 'prints', 1000]]) {
    const p = page(t);
    Object.assign(p.is, { short: 3, making: true, kept, list }); p.draw();
    assert.equal(p.to(first - 10)[0], '', `${how}: the picture has just come`);
    assert.equal(p.to(first + 220)[0], 'short3 short2 short1', how);
    assert.equal(p.to(first + 900)[0], 'short3 short2 short1', 'the others wait until nothing is being made');
    p.is.making = false;
    assert.deepEqual(p.to(4000), ['short3 short2 short1 pane globe', 0], 'and come after that; then nothing waits');
    p.disc.sphereChart = 'lee'; p.is.short = 1; p.draw();
    assert.match(p.to(9000)[0], /globe short1 pane lee$/, 'another chart has other ones');
    t.mock.restoreAll();
  }
});

test('none of it under a hand, under Play, under a print that runs by itself, or on a page that nobody sees', (t) => {
  const p = page(t);
  Object.assign(p.is, { short: 3, kept: true, moves: true, play: true }); p.draw();
  assert.equal(p.to(5000)[0], '');
  Object.assign(p.is, { moves: false, play: false });
  p.to(5300);
  assert.match(p.to(5310)[0], /^short3/, 'once it rests');
  const had = p.to(5320)[0]; p.is.moves = true;
  assert.equal(p.to(8000)[0], had, 'and no more as soon as a hand is there');
  const was = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: { hidden: true }, configurable: true, writable: true });
  t.after(() => { if (was) Object.defineProperty(globalThis, 'document', was); else delete globalThis.document; });
  p.is.moves = false;
  assert.equal(p.to(20_000)[0], had, 'out of sight nothing is made');
  globalThis.document.hidden = false;
  assert.match(p.to(21_500)[0], /short1/, 'and it goes on once the page is back');
});

test('beside a print that runs by itself it does not wait for three seconds, nor for the Surface\'s programs, where the system has kept all of them', (t) => {
  const p = page(t);
  Object.assign(p.is, { moves: true, fluid: true, beside: 3, kept: true, figure: true, making: true });
  assert.equal(p.runTo(400), '', 'not while anything is being made');
  p.is.making = false;
  assert.equal(p.runTo(900), 'beside3 beside2 beside1');
  p.is.hand = true; p.is.beside = 1; p.disc.sphereChart = 'lee';
  assert.equal(p.runTo(3000), 'beside3 beside2 beside1', 'none under a hand');
  p.is.hand = false; p.is.late = true; p.is.figure = false;
  assert.equal(p.runTo(4000), 'beside3 beside2 beside1', 'and a card that is late with the pictures has it after three, as one that is new to them');
  assert.equal(p.runTo(9000), 'beside3 beside2 beside1 beside1');
  t.mock.restoreAll();
  // (what that is told by comes with the print's own first programs)
  const q = page(t);
  Object.assign(q.is, { moves: true, fluid: true, beside: 1, told: false });
  assert.equal(q.runTo(600), '');
  Object.assign(q.is, { told: true, kept: true });
  assert.equal(q.runTo(900), 'beside1', 'it is looked for four times a second until then');
});
