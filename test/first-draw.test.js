// first-draw.test.js: a program's first draw, made ahead of the picture that needs it (src/first-draw.js). What it leaves on the card;
// how much the card is given at a time; and the compile queue, which is done only when its programs have been drawn with.
// What the page does with them, frame by frame, is in fluid-first-draws.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cardIsBusy, createMet, createPace, createTurns, drawFirst, forgetTurns, nameOfTexts, thePace, turnsOf } from '../src/first-draw.js';
import { createGpuFrameMonitor, onMade } from '../src/gpu-monitor.js';
import { onSmallPicture } from '../src/programs-ahead.js';
import { createShaderCompileManager } from '../src/shader-compile.js';
import { createZoomRuntime } from '../src/fluid-zoom-runtime.js';
import { createMockGl } from './_gl-mock.js';

/** A stand-in card with a clock of its own, which is through with its work when `card.through` says so. khr: whether it says when a program is linked. */
function slowCard({ khr = true, fences = true } = {}) {
  const card = { at: 0, through: true, linked: true, links: 0, calls: [], made: [] };
  const { gl } = createMockGl({
    own: () => ({
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3, MAX: 0x8008, FUNC_ADD: 0x8006, TEXTURE_2D_ARRAY: 0x8c1a,
      ...(fences ? { fenceSync: () => ({}), clientWaitSync: () => (card.through ? 3 : 2), deleteSync() {} } : {}),
      getExtension: () => (khr ? { COMPLETION_STATUS_KHR: 0x91B1 } : null),
    }),
  });
  const query = gl.getProgramParameter;
  gl.getProgramParameter = (p, key) => { if (key === 0x91B1) return card.linked; if (key === gl.LINK_STATUS) card.links++; return query(p, key); };
  return { gl, card, now: () => card.at };
}

/** `n` first draws for the turns, each a thousand characters of source long. */
const some = (card, n, how = {}) => Array.from({ length: n }, (_, i) => ({ weight: 1000, draw: () => card.made.push(i), ...how }));

test('a page that waits for its picture has the card make as many at a time as take it some 40 ms, by how long the last took', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now });
  assert.equal(turns.busy(), false, 'nothing waits');
  for (const one of some(card, 10)) turns.add(one);
  assert.ok(turns.busy());
  assert.equal(card.made.length, 1, 'the first alone: nobody knows yet how quick the card is');
  card.through = false; card.at = 400;
  assert.ok(turns.busy());
  assert.equal(card.made.length, 1, 'the card is still at it');
  card.through = true; card.at = 410;
  assert.ok(turns.busy());
  assert.equal(card.made.length, 2, '410 ms for one: one more');
  card.at += 26; turns.busy();
  assert.equal(card.made.length, 6, '10 ms for one, and a picture\'s time until the page saw it: four of them take 40');
  card.at += 56; turns.busy();
  assert.deepEqual(card.made, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(turns.busy() === false && card.made.length === 10, 'and it is through');
});

// The second visit, on a card that kept what it built: the time until the page looks again is no work of the card's, and counted as such it
// gave one or two of them a picture's time apiece (measured Thu 24 Dec 2026: a pattern came to its card 100 to 270 ms later than in one go).
test('a card that kept what it built has them all in three turns, though the page looks at it once in a picture\'s time', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now });
  for (const one of some(card, 40)) turns.add(one);
  const made = [];
  while (turns.busy()) { made.push(card.made.length); card.at += 17; }
  assert.deepEqual(made, [1, 9, 40]);
});

/** What a browser keeps for a page, from one visit to the next. */
const drawer = (kept = {}) => ({ kept, getItem: (key) => kept[key] ?? null, setItem(key, value) { kept[key] = value; } });
// (the page's own, as it opens here: it is read once, by the first who asks)
Object.defineProperty(globalThis, 'localStorage', { value: drawer({ 'orbiflow.card': JSON.stringify({ browser: globalThis.navigator?.userAgent || '', met: ['0', '1', '2'] }) }), configurable: true, writable: true });

// Under a hand the page looks at its card once in 30 to 50 ms, which is all that it can say of how long the card was at it: on every visit
// after the first 3333's Quotient came to its card 380 ms later than before (Chrome on an M5, Thu 24 Dec 2026).
test('what the card made on an earlier visit it is given in one go, and nobody waits; what a new build brought has its turns', () => {
  const box = drawer(), visit = (names, browser = 'one') => {
    const { gl, card, now } = slowCard(), turns = createTurns(gl, { now, card: new Set(), met: createMet({ storage: () => box, browser }) });
    some(card, names.length).forEach((one, i) => turns.add({ ...one, key: nameOfTexts('v', names[i]) + 'canvas' }));
    const made = [];
    while (turns.busy()) { made.push(card.made.length); card.at += 60; }
    return { made, all: card.made.length };
  };
  const names = [...'abcdefghijkl'];
  assert.ok(visit(names).made.length > 6, 'nobody knows them: a few at a time');
  assert.deepEqual(visit(names), { made: [], all: 12 }, 'all of them before the page looks at its card once');
  assert.deepEqual(visit(['a', 'X', 'b', 'Y', 'c']), { made: [3, 5], all: 5 }, 'a turn for each of the two that are new, and the others beside them');
  assert.deepEqual(visit(['X', 'Y', 'a']), { made: [], all: 3 }, 'which it knows from then on');
  assert.ok(visit(names, 'another').made.length > 6, 'another browser, or its next version, builds them again');

  // (a page that may keep nothing, and one that finds there what it cannot read)
  for (const storage of [() => { throw new Error('nothing may be kept'); }, () => drawer({ 'orbiflow.card': '{"browser":"one"}' }), () => drawer({ 'orbiflow.card': 'x' })]) {
    const { gl, card, now } = slowCard(), turns = createTurns(gl, { now, card: new Set(), met: createMet({ storage, browser: 'one' }) });
    for (const one of some(card, 3)) turns.add({ ...one, key: 'a' });
    while (turns.busy()) card.at += 60;
    assert.equal(card.made.length, 3);
  }
});

// (what they are built by has the links beside the card's line to do as well, and they wait behind those: src/card-programs.js, isCrowded)
test('in a crowd of links that go beside the card\'s line no first draw is made once there is a picture, but what the card made on an earlier visit; and before there is one they are, for nobody sees what stands', () => {
  const visit = ({ hasBegun = true, isPlaying = true, running = true, key = '' } = {}) => {
    const { gl, card, now } = slowCard(), asked = [], at = { links: 9 }, turns = createTurns(gl, {
      now, card: new Set(), met: { has: (name) => name === 'met', add() {} }, pace: createPace(), line: { hasBegun: () => hasBegun, isPlaying: () => isPlaying },
      links: { isCrowded(isAwaited) { asked.push(isAwaited); return at.links > (isAwaited ? 6 : 3); } },
    });
    for (const one of some(card, 2, { running, key })) turns.add(one);
    /** Whether the card is still at them, and how many were made. */
    const look = (links) => { at.links = links; card.at += 60; return [turns.busy(), card.made.length]; };
    return { look, asked };
  };
  const beside = visit();
  assert.deepEqual([beside.look(9), beside.look(4), beside.look(3), beside.look(3), beside.look(3)], [[true, 0], [true, 0], [true, 1], [true, 2], [false, 2]], 'as soon as the crowd has thinned, one in a picture');
  assert.ok(beside.asked.every((isAwaited) => isAwaited === false));
  // where no picture runs beside it whoever waits is better off with every hand at work: a print that was pressed
  const awaited = visit({ running: false, isPlaying: false });
  assert.deepEqual([awaited.look(7), awaited.look(6)[1] > 0], [[true, 0], true]);
  assert.deepEqual(visit({ hasBegun: false }).look(20), [true, 1], 'the opening');
  assert.deepEqual(visit({ key: 'met' }).look(20)[1], 1, 'what it made before takes next to nothing, crowd or not');
});

// (the first pictures after a press are the dearest there are: src/card-line.js, hush)
test('in the first pictures of a press no first draw is made that they are drawn without, whether the card met it on an earlier visit or not, and behind them they are; what a picture waits for is made as ever', () => {
  const visit = ({ running = true, key = '' } = {}) => {
    const { gl, card, now } = slowCard(), at = { isHushed: true }, line = { hasBegun: () => true, isPlaying: () => true, isHushed: () => at.isHushed };
    const turns = createTurns(gl, { now, line, card: new Set(), met: { has: (name) => name === 'met', add() {} }, pace: createPace(), links: { isCrowded: () => false } });
    for (const one of some(card, 2, { running, key })) turns.add(one);
    /** Whether the card is still at them, and how many were made. */
    return (isHushed) => { at.isHushed = isHushed; card.at += 17; return [turns.busy(), card.made.length]; };
  };
  for (const key of ['', 'met']) { const look = visit({ key }); assert.deepEqual([look(true), look(true), look(false), look(true)], [[true, 0], [true, 0], [true, 1], [true, 1]], key); }
  assert.deepEqual(visit({ running: false })(true), [true, 1]);
});

test('one that was not made after all is not known on the next visit', () => {
  const box = drawer(), { gl, card, now } = slowCard(), turns = createTurns(gl, { now, card: new Set(), met: createMet({ storage: () => box, browser: 'one' }) });
  const [a, b, c] = some(card, 3);
  turns.add({ ...a, key: 'made' }); turns.add({ ...b, key: 'none', draw: () => false }); turns.add({ ...c, key: 'thrown', draw() { throw new Error('no such target'); } });
  while (turns.busy()) card.at += 60;
  assert.deepEqual(JSON.parse(box.kept['orbiflow.card']).met, ['made']);
});

test('what the card was at when its context was lost is not known on the next visit', () => {
  const box = drawer(), { gl, card, now } = slowCard(), turns = createTurns(gl, { now, card: new Set(), met: createMet({ storage: () => box, browser: 'one' }) });
  const [a, b] = some(card, 2);
  turns.add({ ...a, key: 'made' }); turns.add({ ...b, key: 'at it' });
  turns.busy(); card.at += 60; turns.busy();
  gl.isContextLost = () => true;
  assert.ok(turns.isThrough());
  assert.deepEqual(JSON.parse(box.kept['orbiflow.card']).met, ['made']);
});

test('who keeps an order of his own has one key for all that he made: known on the next visit, once the card is through with it', () => {
  const box = drawer(), visit = () => { const { gl, card, now } = slowCard(); return { card, turns: createTurns(gl, { now, card: new Set(), met: createMet({ storage: () => box, browser: 'one' }) }) }; };
  const { card, turns } = visit();
  card.through = false;
  turns.sent(); turns.sent('all of it');
  assert.deepEqual([turns.busy(), turns.isMet('all of it'), box.kept], [true, false, {}]);
  card.through = true; turns.busy();
  assert.deepEqual([turns.isMet('all of it'), visit().turns.isMet('all of it'), visit().turns.isMet('')], [false, true, false]);
});

// (the paces of an M4 in Chrome, Tue 29 Dec 2026: 3.4 to 6 ms for a thousand signs that it had never met, .1 to .7 for those that macOS had kept from another browser. The page's own record knows nothing of these)
test('by the time that its first draws take it is known whether the system has kept what is built at them, though no visit of the page\'s told: then none of them is waited for', (t) => {
  /** So many programs of ten thousand signs, at so many ms a thousand; looked at every `look` ms. */
  const take = (msPerThousand, { n = 4, look = 4, running = false, own = false } = {}) => {
    const { gl, card, now } = slowCard(), pace = createPace(), turns = createTurns(gl, { now, card: new Set(), met: createMet({ storage: () => drawer(), browser: 'one' }), pace });
    let until = 0, all = 0;
    const draw = () => { until = Math.max(until, card.at) + 10 * msPerThousand; all++; };
    const step = () => { card.through = card.at >= until; };
    if (own) for (let i = 0; i < n; i++) { draw(); turns.sent('', 10000); while (step(), !turns.isThrough()) card.at += look; }
    else { for (let i = 0; i < n; i++) turns.add({ weight: 10000, draw, running }); while (step(), turns.busy()) card.at += look; }
    assert.equal(all, n);
    return [pace.isKept(), turns.isKnown('a program that no visit has met'), turns.isMet('a program that no visit has met')];
  };
  for (const ms of [0.1, 0.4, 0.7]) for (const how of [{}, { look: 17 }, { own: true }]) assert.deepEqual(take(ms, how), [true, true, false], `${ms} ms, ${JSON.stringify(how)}`);
  for (const ms of [3.4, 6, 20]) for (const how of [{}, { look: 17 }, { own: true }]) assert.deepEqual(take(ms, how), [false, false, false], `${ms} ms, ${JSON.stringify(how)}`);
  assert.equal(take(0.1, { n: 1 })[0], false, 'one short program tells nothing');
  assert.equal(take(0.1, { running: true })[0], false, 'nor do those under a picture that moves: that the card is through is seen with the next one');
  assert.equal(take(3.4, { look: 400 })[0], false, 'and a page that looked away for long knows nothing of how long it was');
  assert.equal(take(0.1, { look: 400 })[0], false);
  // (a part may be kept: the opening's of the Jets, and nothing of the prints that nobody has pressed)
  const pace = createPace();
  pace.note(200_000, 20);
  assert.ok(pace.isKept());
  for (let i = 0; i < 8; i++) pace.note(2000, 9, 1);
  assert.ok(pace.isKept(), 'short ones that were through some time between two looks say nothing');
  pace.note(12000, 60, 44);
  assert.equal(pace.isKept(), false, 'what was given to it last tells, however much went quickly before');
  pace.note(12000, 4); pace.note(12000, 4);
  assert.ok(pace.isKept());
  const blind = createPace(), unseen = slowCard({ fences: false }), untold = createTurns(unseen.gl, { now: unseen.now, card: new Set(), met: createMet({ storage: () => drawer(), browser: 'one' }), pace: blind });
  for (let i = 0; i < 4; i++) { untold.add({ weight: 10000, draw() {} }); while (untold.busy()) unseen.card.at += 4; }
  assert.equal(blind.isTold(), false, 'a card without fences never says');
  t.mock.method(pace, 'isKept', () => true);
  const turns = createTurns(slowCard().gl, { card: new Set(), met: createMet({ storage: () => drawer({ 'orbiflow.card': JSON.stringify({ browser: 'one', met: ['met'] }) }), browser: 'one' }), pace });
  assert.deepEqual([turns.isKnown('met', 1e6), turns.isKnown('new', 24000), turns.isKnown('new', 24001)], [true, true, false], 'and by that word no more goes in one than the longest program has');
  assert.equal(thePace.isKept(), false, 'the page has one pace for all its contexts');
});

// (who comes back to the same address: all of an opening is in the page's record, nobody looks how long that takes, and by the time alone nothing was told on any visit after the first. In Chrome on an M4 with a profile that is kept the 2D
//  canvas had the Weave for three pictures out of 2222's Jets on the third visit, and 2345's Quotient for four, where a browser of its own for each visit had none: Wed 30 Dec 2026)
test('and by the page\'s own record: a visit whose first draws are all in it opens as the last one did; what is not in it is new to the card all the same, and one that takes long says so of the rest', () => {
  const box = drawer(), names = ['a', 'b', 'c', 'd'], visit = (more = [], msPerThousand = 5) => {
    const { gl, card, now } = slowCard(), pace = createPace(), turns = createTurns(gl, { now, card: new Set(), met: createMet({ storage: () => box, browser: 'one' }), pace });
    let until = 0;
    const isMet = names.map((key) => turns.isMet(key));
    for (const key of [...names, ...more]) turns.add({ weight: 5000, key, draw() { if (!turns.isMet(key)) until = Math.max(until, card.at) + 5 * msPerThousand; } });
    for (card.through = card.at >= until; turns.busy(); card.through = card.at >= until) card.at += 4;
    return [isMet.every(Boolean), pace.isTold(), pace.isKept(), pace.isBack(), turns.isKnown('a program that no visit has met')];
  };
  assert.deepEqual(visit(), [false, true, false, false, false], 'the first visit, on a card that is new to all of them');
  assert.deepEqual(visit(), [true, true, false, true, false], 'the next: told by the record, and by that alone');
  assert.deepEqual(visit(['w', 'x', 'y', 'z'], 6), [true, true, false, false, false], 'some that a release has brought take their time, and the page is not taken for one that has them all');
  assert.deepEqual(visit(['quick'], 0.1), [true, true, false, true, false]);
  // … and what somebody has drawn under a picture is in it by its names, all that went in one go
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now, card: new Set(), met: createMet({ storage: () => box, browser: 'one' }), pace: createPace() });
  turns.sent(['one', 'two'], 9000); turns.busy(); turns.noted('three');
  const next = createMet({ storage: () => box, browser: 'one' });
  assert.deepEqual(['one', 'two', 'three', 'a'].map((key) => next.has(key)), [true, true, true, true]);
});

// (his Pixel 10 keeps the programs of a visit, and builds some of what it draws with anew: half a ms for a thousand signs, by the first pictures of three visits of Tue 29 Dec 2026, 0.12 to 0.13 s for the forty of an opening. All of them went to it in one, behind no fence, and
//  whoever had a question then stood for them all)
test('what an earlier visit made is given in one go before the first picture, and nobody waits for it, but everybody knows that the card is at it; beside a picture that moves so much of it as takes a quarter of one, by how long the last took, and one until that is known', () => {
  const box = drawer(), record = createMet({ storage: () => box, browser: 'one' }), keys = [...'abcdefghij'];
  record.add(keys);
  /** Ten of them of so many signs, at so many ms a thousand; how many had been given at each picture's beginning, 17 ms apart, and whether the card was known to be at one. `lag`: the page hears of a fence so long after. */
  const visit = (ms, running, { pace = createPace(), weight = 1000, lag = 0 } = {}) => {
    const { gl, card, now } = slowCard(), its = new Set(), turns = createTurns(gl, { now, card: its, met: record, pace }), given = [];
    let until = 0;
    const look = () => { card.through = card.at >= until + (card.made.length ? lag : 0); };
    for (const key of keys) turns.add({ weight, key, running, draw() { card.made.push(key); until = Math.max(until, card.at) + (ms * weight) / 1000; } });
    for (let n = 0; n < 24; n++) { look(); const more = turns.busy(); look(); given.push([card.made.length, more, turns.isThrough(), its.size > 0]); card.at += 17; }
    return { given, pace };
  };
  const { given: opening, pace } = visit(0.5, false);
  assert.deepEqual(opening[0], [10, false, true, true], 'all of them, and the picture is drawn behind them');
  assert.deepEqual(visit(12, false).given.slice(0, 2), [[10, false, true, true], [10, true, true, true]], 'and whoever comes with another while it is at them waits for his turn');
  assert.deepEqual([visit(6, false, { weight: 5000 }).pace.isSlowAgain(), pace.isSlowAgain()], [true, false]);
  // (his phone's browser hears of a fence some 40 ms after the card was through. By a long batch that is nothing, and a short one tells nothing then: one that has kept them was taken for a slow one, and as somebody who comes for the first time)
  assert.deepEqual([visit(0.5, false, { lag: 40 }).pace.isSlowAgain(), visit(0.5, false, { lag: 40, weight: 5000 }).pace.isSlowAgain()], [null, false]);
  const { given: beside } = visit(0.1, true);
  assert.deepEqual(beside.slice(0, 4).map(([n]) => n), [1, 10, 10, 10], 'one, and nobody knows how long; then the rest');
  const slow = createPace(); slow.noteAgain(40_000, 80);                                       // (2 ms for a thousand signs)
  const { given: few } = visit(2, true, { pace: slow });
  assert.deepEqual(few.map(([n]) => n).slice(0, 5), [2, 4, 6, 8, 10], 'two of them are 4 ms, a quarter of a picture');
  assert.ok(few.slice(0, 4).every(([, more]) => more), 'and whoever waits for them is told so');
});

test('and by that time a card that builds them all anew at each visit is found out: they are waited for as on the first, and it is not taken for one that has kept them', () => {
  const box = drawer(), record = createMet({ storage: () => box, browser: 'one' }), { gl, card, now } = slowCard(), its = new Set(), pace = createPace(), turns = createTurns(gl, { now, card: its, met: record, pace });
  record.add(['a', 'b']);
  assert.deepEqual([pace.isSlowAgain(), pace.roomAgain(4)], [null, 0], 'nobody knows yet');
  pace.noteMet(20_000); pace.noteAgain(12_000, 72); assert.deepEqual([pace.isSlowAgain(), pace.isBack()], [null, true], 'by the record it has them, and a short batch that took long says nothing');
  pace.noteAgain(40_000, 240);
  assert.deepEqual([pace.isSlowAgain(), pace.isBack(), Math.round(pace.roomAgain(6))], [true, false, 1000]);
  card.through = false; turns.noted('c', 3000);
  assert.deepEqual([its.size, turns.busy(), turns.isThrough()], [1, true, false], 'one that was drawn under a picture has its fence too');
  card.through = true; assert.deepEqual([turns.busy(), turns.isThrough(), its.size], [false, true, 0]);
  assert.deepEqual([turns.isKnown('a', 0, 3000), turns.isKnown('a', 0, 4000)], [true, false], 'of what it has met no more goes under one picture than takes it a picture\'s time');
  for (let i = 0; i < 12; i++) pace.noteAgain(4000, 1);
  assert.deepEqual([pace.isSlowAgain(), pace.isBack()], [false, true], 'what was given to it last tells');
  card.through = false; turns.noted('d', 3000); assert.equal(turns.busy(), false, 'where it takes next to nothing there is none');
});

test('under a picture that moves it makes one at a time, however quick it is', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now });
  for (const one of [...some(card, 3, { running: true }), ...some(card, 2)]) turns.add(one);
  for (const n of [1, 2, 3]) { assert.ok(turns.busy()); assert.equal(card.made.length, n); }
  turns.busy();
  assert.equal(card.made.length, 4, 'what was asked for before a picture comes after them');
});

test('they wait for as long as the page says so, though the card is free, and go on after that', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now });
  let moves = true;
  turns.holdWhile(() => moves);
  assert.deepEqual([turns.isHeld(), turns.busy()], [false, false], 'nothing waits');
  for (const one of some(card, 3)) turns.add(one);
  assert.deepEqual([turns.busy(), turns.busy(), turns.isHeld(), card.made.length], [true, true, true, 0]);
  moves = false;
  assert.deepEqual([turns.busy(), turns.isHeld(), card.made.length], [true, false, 1]);
  moves = true; card.at += 400;
  assert.deepEqual([turns.busy(), card.made.length], [true, 1], 'a hand has come between two of them');
  moves = false;
  while (turns.busy()) card.at += 400;
  assert.deepEqual(card.made, [0, 1, 2]);
});

test('some may wait and the others not: whoever holds them is told which is the next', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now, card: new Set() }), [a, b, c] = some(card, 3);
  let moves = true;
  turns.holdWhile((one) => !!one.last && moves);
  turns.add({ ...c, last: true }); turns.add(a); turns.add(b);
  while (turns.busy() && !turns.isHeld()) card.at += 100;
  assert.deepEqual([card.made, turns.isThrough()], [[0, 1], true]);
  moves = false;
  while (turns.busy()) card.at += 100;
  assert.deepEqual(card.made, [0, 1, 2]);
});

test('a card without fences has them one after another too; one that fails is passed over; and a lost context has none', () => {
  const { gl, card } = slowCard({ fences: false }), turns = createTurns(gl);
  for (const one of some(card, 3, { running: true })) turns.add(one);
  assert.deepEqual([turns.busy(), turns.busy(), turns.busy(), turns.busy()], [true, true, false, false]);
  assert.equal(card.made.length, 3);

  turns.add({ weight: 1, draw() { throw new Error('no such target'); } });
  turns.add(some(card, 1)[0]);
  while (turns.busy());
  assert.equal(card.made.length, 4);

  assert.equal(turnsOf(gl), turnsOf(gl), 'one queue on a context, whoever asks');
  turnsOf(gl).add(some(card, 1)[0]);
  forgetTurns(gl);
  assert.equal(turnsOf(gl).busy(), false);
  assert.equal(card.made.length, 4);
});

// The card has one thread for all the contexts of a page: two that each kept to a line of their own came to it together, and a question on
// the one waited for the first draws of the other (his ask of Wed 23 Dec 2026, 12:40: "drops in frames, hitches").
test('the page has one line to its card: a context waits with its first draws while the card is at another\'s, and who has a question is told', () => {
  const a = slowCard(), b = slowCard(), one = new Set(), mine = createTurns(a.gl, { now: a.now, card: one }), other = createTurns(b.gl, { now: b.now, card: one });
  assert.equal(cardIsBusy(one), false);
  for (const draw of some(a.card, 2)) mine.add(draw);
  for (const draw of some(b.card, 1)) other.add(draw);
  mine.busy();
  a.card.through = false; a.card.at = 100;
  assert.deepEqual([cardIsBusy(one), other.busy(), b.card.made.length], [true, true, 0], 'the other context\'s are not given to it');
  a.card.through = true;
  assert.deepEqual([other.busy(), b.card.made.length], [true, 1], 'and are, when it is through');
  b.card.through = false;
  assert.deepEqual([mine.busy(), a.card.made.length], [true, 1]);
  b.card.through = true;
  while (mine.busy() || other.busy()) a.card.at += 100;
  assert.deepEqual([a.card.made, b.card.made, cardIsBusy(one)], [[0, 1], [0], false]);
  // (and what somebody draws who keeps an order of his own: programs-ahead.js, the Surface's, the ball's)
  mine.sent();
  a.card.through = false;
  assert.deepEqual([cardIsBusy(one), mine.isThrough()], [true, false]);
  a.card.through = true;
  assert.deepEqual([cardIsBusy(one), mine.isThrough()], [false, true]);
});

// (by the standard its fence fails at the next look. Where the answer is "not yet" for all that, no other context had a turn, and nobody asked the card anything, for eight seconds)
test('a context that is lost with a first draw at the card holds nobody up: the others have their turns at once', () => {
  const a = slowCard(), b = slowCard(), one = new Set(), mine = createTurns(a.gl, { now: a.now, card: one }), other = createTurns(b.gl, { now: b.now, card: one });
  mine.add(some(a.card, 1)[0]); other.add(some(b.card, 1)[0]);
  mine.busy();
  a.card.through = false;
  assert.deepEqual([cardIsBusy(one), other.busy(), b.card.made.length], [true, true, 0]);
  a.gl.isContextLost = () => true;
  assert.deepEqual([cardIsBusy(one), other.busy(), b.card.made.length], [false, true, 1]);
});

test('a first draw that no picture waits for lets those go first that one waits for, and is not waited for', () => {
  const { gl, card, now } = slowCard(), turns = createTurns(gl, { now, card: new Set() });
  const [a, b, c, d] = some(card, 4);
  turns.add(a); turns.add({ ...c, last: true }); turns.add({ ...d, last: true }); turns.add(b);
  const seen = [];
  for (let n = 0; n < 9 && turns.busy(); n++) { card.at += 100; seen.push(turns.isThrough()); }
  assert.deepEqual([card.made, seen], [[0, 1, 2, 3], [false, true, true, true]]);
});

test('a batch asks nothing of the card while it is at the first draw of another context', () => {
  const { gl, card } = slowCard(), other = slowCard(), clock = steps(), queue = createShaderCompileManager(clock);
  let asked = 0, made = null;
  const query = gl.getProgramParameter;
  gl.getProgramParameter = (...a) => { asked++; return query(...a); };
  other.card.through = false;
  turnsOf(other.gl).sent();
  queue.compileBatchAsync(gl, [['v', 'a'], ['v', 'b']], { onDone(all) { made = all; } });
  for (let n = 0; n < 20; n++) clock.step();
  assert.deepEqual([asked, card.links, made], [0, 0, null]);
  other.card.through = true;
  for (let n = 0; n < 20 && !made; n++) clock.step();
  assert.equal(made?.length, 2);
  forgetTurns(other.gl);
});

test('a first draw goes into one pixel of a picture of its own, and leaves the card as it was, in the middle of a picture too', () => {
  const { gl, card } = slowCard(), made = { textures: 0, targets: 0 };
  const told = (name) => { const was = gl[name]; gl[name] = (...a) => { card.calls.push([name, ...a]); return was?.(...a); }; };
  for (const name of ['drawArrays', 'scissor', 'viewport', 'checkFramebufferStatus', 'texImage3D', 'drawBuffers', 'blendEquation', 'uniform1i', 'clear']) told(name);
  for (const [name, by, kind] of [['createTexture', 1, 'textures'], ['deleteTexture', -1, 'textures'], ['createFramebuffer', 1, 'targets'], ['deleteFramebuffer', -1, 'targets']]) { const was = gl[name]; gl[name] = (...a) => { made[kind] += by; return was(...a); }; }
  const on = new Set(), bound = {};
  gl.enable = (what) => on.add(what); gl.disable = (what) => on.delete(what);
  let unit = gl.TEXTURE0;
  gl.activeTexture = (u) => { unit = u; };
  gl.bindTexture = (target, tex) => { bound[unit + ' ' + target] = tex; };
  gl.bindFramebuffer = (_, fbo) => { bound.target = fbo; };
  gl.bindVertexArray = (vao) => { bound.corners = vao; };
  Object.assign(gl, { FRAMEBUFFER_BINDING: 0x8ca6, VERTEX_ARRAY_BINDING: 0x85b5, getParameter: (what) => (what === 0x8ca6 ? bound.target : what === 0x85b5 ? bound.corners : null) ?? null });

  const u = { uCube: 'cube', uStack: 'stack', uDye: 'dye' }, types = { uCube: gl.SAMPLER_CUBE, uStack: gl.SAMPLER_2D_ARRAY, uDye: gl.SAMPLER_2D };
  const half = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
  drawFirst(gl, 'corners', { prog: 'p', u, types }, { into: [half, half], blend: ['ONE', 'ONE'], max: true });
  const did = (name) => card.calls.filter(([n]) => n === name).map(([, ...a]) => a);
  assert.deepEqual(did('drawArrays'), [[gl.TRIANGLES, 0, 3]]);
  assert.deepEqual(did('scissor'), [[0, 0, 1, 1]]);
  assert.equal(did('drawBuffers')[0][0].length, 2, 'into both at once');
  assert.deepEqual(did('uniform1i'), [['cube', 1], ['stack', 2], ['cube', 0], ['stack', 0]], 'a cube and a stack are read from units of their own');
  assert.deepEqual(did('blendEquation').at(-1), [gl.FUNC_ADD]);
  assert.deepEqual([did('checkFramebufferStatus').length, did('viewport').length], [0, 0], 'nothing is asked of the card, and the engines keep their viewports');
  assert.ok(Object.values(bound).every((b) => b === null), 'nothing is left bound');
  assert.deepEqual([on.size, made.textures, made.targets], [0, 0, 0]);

  // (the chart of a sphere asks for its programs when the glow's scene is bound already: the picture went on the bare canvas in each
  //  frame that made one of its first draws, and the empty scene was laid over it)
  Object.assign(bound, { target: 'the scene', corners: 'its corners' });
  drawFirst(gl, 'corners', { prog: 'p' }, { into: half });
  assert.deepEqual([bound.target, bound.corners], ['the scene', 'its corners'], 'what was bound is bound again');

  // (where the canvas is what it draws on, its corner is emptied)
  drawFirst(gl, 'corners', { prog: 'p' }, { into: null });
  assert.deepEqual([did('drawArrays').at(-1)[0], did('clear').length, on.size, made.textures], [gl.TRIANGLES, 1, 0, 0]);
});

/** The page's timers, one step at a time. */
function steps() {
  let now = 0, id = 0;
  const waiting = new Map();
  return {
    now: () => now,
    pass(ms) { now += ms; },
    schedule: (fn, ms = 0) => { waiting.set(++id, { fn, at: now + ms }); return id; },
    clearSchedule: (which) => waiting.delete(which),
    step() {
      const [next] = [...waiting].sort(([, a], [, b]) => a.at - b.at);
      if (!next) return false;
      waiting.delete(next[0]); now = Math.max(now, next[1].at); next[1].fn();
      return true;
    },
  };
}

for (const khr of [true, false]) {
  test(`a batch of programs is done when each has been drawn with${khr ? '' : ', also where the card does not say when one is linked'}`, async () => {
    const { gl, card } = slowCard({ khr }), clock = steps(), queue = createShaderCompileManager(clock);
    let results = null;
    const ways = [2, 0, 1], drawn = [];
    queue.compileBatchAsync(gl, [['v', 'a'], ['v', 'b'], ['v', 'c']], {
      finalizeSliceMs: 6, onDone(all) { results = all; },
      firstDraws: (idx, made) => Array.from({ length: ways[idx] }, (_, i) => ({ weight: 1, draw() { assert.ok(made.prog); drawn.push(idx + '.' + i); card.through = false; } })),
    });
    for (let n = 0; n < 40 && !drawn.length; n++) clock.step();
    const links = card.links;
    assert.deepEqual(drawn, ['0.0']);
    for (let n = 0; n < 10; n++) clock.step();
    assert.deepEqual([drawn.length, card.links, results], [1, links, null], 'while the card is at one, it is asked nothing');
    // (as the page's own clock goes on, the card is through with it by the next look)
    for (let n = 0; n < 60 && !results; n++) { card.through = true; clock.step(); }
    assert.deepEqual([...drawn].sort(), ['0.0', '0.1', '2.0']);
    assert.ok(results?.length === 3 && results.every((made) => made?.prog));
    assert.deepEqual([queue.getState().done, queue.getState().active], [3, false]);
  });
}

// (the second visit: given a few of them between every few questions, the pattern came to its card 100 to 270 ms later than in one go, Thu 24 Dec 2026)
test('programs that are linked all at once are all asked for before the first of them is drawn with', () => {
  const { gl } = slowCard(), clock = steps(), queue = createShaderCompileManager(clock), done = [], ask = gl.getProgramParameter;
  gl.getProgramParameter = (p, key) => { if (key === gl.LINK_STATUS) { done.push('asked'); clock.pass(3); } return ask(p, key); };
  queue.compileBatchAsync(gl, Array.from({ length: 12 }, (_, i) => ['v', 'f' + i]), {
    finalizeSliceMs: 6, onDone() { done.push('ready'); }, firstDraws: () => [{ weight: 1000, draw() { done.push('drawn'); } }],
  });
  while (clock.step());
  assert.deepEqual(done, [...Array(12).fill('asked'), ...Array(12).fill('drawn'), 'ready']);
});

test('a batch whose first draws the card has made on an earlier visit is done as soon as its programs have linked', () => {
  const { gl, card } = slowCard(), clock = steps(), queue = createShaderCompileManager(clock), drawn = [];
  let made = null;
  queue.compileBatchAsync(gl, [['v', 'a'], ['v', 'b'], ['v', 'c']], {
    firstDraws: (idx) => [{ weight: 1000, key: String(idx), draw() { drawn.push(idx); card.through = false; } }], onDone(all) { made = all; },
  });
  for (let n = 0; n < 4; n++) clock.step();
  assert.deepEqual([made?.length, drawn, cardIsBusy()], [3, [0, 1, 2], true], 'though the card has not come to them yet, as everybody else is told');
  card.through = true;
  assert.equal(cardIsBusy(), false);
});

test('a batch that is let go draws with nothing more', () => {
  const { gl, card } = slowCard(), clock = steps(), queue = createShaderCompileManager(clock);
  const drawn = [];
  const job = queue.compileBatchAsync(gl, [['v', 'a'], ['v', 'b']], { firstDraws: (idx) => [{ weight: 1, running: true, draw() { drawn.push(idx); card.through = false; } }] });
  for (let n = 0; n < 40 && !drawn.length; n++) clock.step();
  job.cancel();
  card.through = true;
  while (turnsOf(gl).busy());
  assert.deepEqual(drawn, [0]);
});

// (On a phone the window of finer ink of a curved surface has another size in the half-plane, and is made anew as the chart changes: 24 Dec 2026.)
test('nor does a window of finer ink that is let go', () => {
  const { gl, card } = slowCard(), drawn = [], deleted = new Set(), kind = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  gl.deleteProgram = (prog) => { deleted.add(prog); };
  const rt = createZoomRuntime(gl, {
    label: 'window', coreFsList: ['a', 'b', 'c'], getSplatFsList: () => [], staggered: true, onAssignCore() {}, onAssignSplat() {}, onSplatReady: () => true,
    firstDraws: (_, { prog }) => [{ weight: 1, running: true, draw() { drawn.push(deleted.has(prog) ? 'with one that is deleted' : 'first'); card.through = false; } }],
    simRes: 8, dyeRes: 8, velFmt: kind, dyeFmt: kind, scalarFmt: kind, multiscale: false,
  });
  for (let n = 0; n < 40 && !drawn.length; n++) rt.warmStep(1, true);
  assert.deepEqual(drawn, ['first'], 'the other two wait for the card');
  rt.dispose();
  for (let n = 0; n < 9; n++) { card.through = true; turnsOf(gl).busy(); }
  assert.deepEqual([drawn, deleted.size], [['first'], 3]);
});

test('of a first draw the page\'s meter hears that a program was made, and nothing of the few px that it draws into; of a target that a painter makes it hears as before', () => {
  // (what held a lost picture goes by that: late-picture.js. At the first press of the Surface's tab a release's 508 losses of 959 on a phone were laid to targets, and there were none but these: Sat 2 Jan 2027)
  const { gl } = slowCard(), told = [], heard = () => told.splice(0), mon = createGpuFrameMonitor(gl), into = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  onMade((what) => told.push(what));
  try {
    drawFirst(gl, null, { prog: {} }, { into }); assert.deepEqual(heard(), ['compiled']);
    drawFirst(gl, null, { prog: {} }, { into: null }); assert.deepEqual(heard(), ['compiled'], 'into the canvas too');
    onSmallPicture(gl, () => { gl.createFramebuffer(); }); assert.deepEqual(heard(), ['compiled'], 'and by a painter\'s own way, whatever it takes for it');
    assert.throws(() => onSmallPicture(gl, () => { throw new Error('no such program'); })); heard();
    gl.createFramebuffer(); assert.deepEqual(heard(), ['fboAlloc'], 'also after one that failed');
  } finally { onMade(null); mon.dispose(); }
});
