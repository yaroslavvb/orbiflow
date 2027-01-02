// card-line.test.js: the page's questions to its graphics card (src/card-line.js): when each is asked, for how long the page stood for the
// answers, and that nobody in src/ asks one past it. What a whole visit asks, on a card with time in it, is in first-second.test.js.
//
// His phone, Tue 29 Dec 2026 (episodes 46816, 46841, 46972 and 46978): a view opened, and within half a second its page stood twice for a
// tenth of a second. A question about a program, one of some twenty in those seconds, was answered when the card was through with a film of 87 pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCardLine } from '../src/card-line.js';
import { formatCardWaits } from '../src/skip-log-format.js';
import { throughCollector, visit } from './support/visual-report.js';

/** The line on a clock of its own, and a context whose draws it hears. go(ms): so much later, with what was put off until then. picture(draws): one picture's work. `rested()`: for how long no loop of the page has waited for one, ms. */
function lineOn({ from = 100, rested = () => 0 } = {}) {
  let at = from, due = [];
  const line = createCardLine({ now: () => at, rested, later: (fn, ms) => { due.push({ fn, at: at + ms }); return due.length; } }), drawn = [];
  globalThis.WebGL2RenderingContext = class { drawArrays(...a) { drawn.push(['arrays', ...a]); } drawElements(...a) { drawn.push(['elements', ...a]); } drawArraysInstanced(...a) { drawn.push(['many', ...a]); } drawElementsInstanced(...a) { drawn.push(['manyElements', ...a]); } };
  const gl = new WebGL2RenderingContext();
  line.hears(gl);
  const go = (ms) => { at += ms; for (const one of due.filter((x) => x.at <= at)) { due = due.filter((x) => x !== one); one.fn(); } };
  const picture = (n = 1, inIt = () => {}) => { line.pictureBegins(); for (let i = 0; i < n; i++) gl.drawArrays(4, 0, 3); inIt(); line.pictureEnds(); };
  return { line, gl, drawn, go, picture, waits: (ms, what = 'linked') => line.ask(what, () => { at += ms; return 'told'; }) };
}
test.afterEach(() => { delete globalThis.WebGL2RenderingContext; });

test('a question that can wait is asked as the next picture begins, before any of that is drawn; at once where the card has nothing; and each once', () => {
  const { line, go, picture, drawn } = lineOn(), asked = [], one = () => asked.push(drawn.length), other = () => asked.push('other');
  line.early(one);
  assert.deepEqual(asked, [0], 'nothing has been given to the card yet');
  picture(3, () => { line.early(one); line.early(one); line.early(other); assert.deepEqual([line.isClear(), line.isFree(), asked.length], [false, false, 1]); });
  assert.equal(asked.length, 1, 'not behind the picture either: the card is at it');
  go(17); picture(2);
  assert.deepEqual(asked, [0, 3, 'other'], 'before the first draw of the next, in the order in which they came');
  go(17); picture(1);
  assert.equal(asked.length, 3);
});

test('where no picture comes it is asked a little later; and while the card is at something long, by whoever knows of it, not before that is over', () => {
  const { line, go, picture } = lineOn(), asked = [];
  picture(1, () => line.early(() => asked.push('one')));
  go(30); assert.deepEqual(asked, []);
  go(10); assert.deepEqual(asked, ['one']);
  let away = true;
  line.holdWhile(() => away);
  line.early(() => asked.push('two'));
  for (let i = 0; i < 5; i++) { go(17); picture(1); }
  assert.deepEqual([asked, line.isFree()], [['one'], false], 'not as a picture begins');
  go(400); assert.deepEqual([asked, line.isClear(), line.isFree()], [['one'], true, false], 'nor later, however long it takes');
  away = false; go(41);
  assert.deepEqual([asked, line.isFree()], [['one', 'two'], true]);
});

test('the card is known to be through where nothing was given to it since a picture began, where a fence has said so, and where no picture has begun for two of them', () => {
  const { line, gl, go, picture, drawn } = lineOn();
  picture(2);
  assert.deepEqual([line.isClear(), line.isPlaying()], [false, true]);
  const end = line.end();
  gl.drawElements(4, 6, 5123, 0);
  line.cameTo(end); assert.equal(line.isClear(), false, 'something was given behind that fence');
  line.cameTo(line.end()); assert.equal(line.isClear(), true);
  line.cameTo(0); assert.equal(line.isClear(), true, 'an older one takes nothing back');
  gl.drawArraysInstanced(4, 0, 3, 9); gl.drawElementsInstanced(4, 6, 5123, 0, 9);
  assert.deepEqual([line.isClear(), drawn.slice(-3)], [false, [['elements', 4, 6, 5123, 0], ['many', 4, 0, 3, 9], ['manyElements', 4, 6, 5123, 0, 9]]], 'every kind of draw is heard, and drawn');
  go(35); assert.deepEqual([line.isClear(), line.isPlaying()], [true, false]);
  go(17); picture(0); assert.equal(line.isPlaying(), false, 'one in which nothing was drawn is no picture');
});

test('a card that is behind is asked seldom: where a question waited though a picture had only begun, the next ones wait for four times as long, and are asked together', () => {
  const { line, go, picture, waits } = lineOn(), asked = [];
  let behind = 30;
  line.everyTime(() => { asked.push('each'); waits(behind); });
  for (let i = 0; i < 9; i++) { picture(3); go(20); }
  assert.equal(asked.length, 2, 'the first, and one 120 ms later');
  behind = 0; go(120); for (let i = 0; i < 5; i++) { picture(3); go(20); }
  assert.equal(asked.length, 2 + 5, 'and each time again, once that is over and it is through as they begin');
  // (between two pictures that come 50 ms apart it is not taken to be through after two pictures' time of sixty a second)
  picture(3); go(50); picture(3); go(40); assert.equal(line.isClear(), false);
  go(61); assert.equal(line.isClear(), true);
  go(900); picture(3); go(35); assert.equal(line.isClear(), true, 'a rest between two is no such time');
});

/** The same line with a card that is `behind` so many ms: each picture has a fence behind it, which that comes to so long after. */
function withFences(options) {
  const it = lineOn(options), { line, go } = it, sent = [];
  let at = 0;
  const card = { behind: 0 }, look = () => { while (sent.length && sent[0].till <= at) line.cameTo(sent.shift().end); return sent.length > 0; };
  return { ...it, card, go(ms) { at += ms; go(ms); }, picture(n, inIt) { it.picture(n, () => { inIt?.(); sent.push({ till: at + card.behind, end: line.end() }); line.isFenced(look); }); } };
}

test('a question that nobody waits for is asked as a picture begins that finds the card free, by the word of a fence, or after so long; as others can wait it would stand for the pictures before that one', () => {
  const it = withFences(), { line, go, picture, card } = it, asked = [], ask = (what) => () => asked.push(what);
  line.whenFree(ask('at once')); assert.deepEqual(asked, ['at once'], 'nothing has been given to the card yet');
  card.behind = 40;
  picture(3, () => { line.whenFree(ask('free')); line.whenFree(ask('in time'), 100); line.early(ask('early')); });
  for (let i = 0; i < 4; i++) { go(17); picture(3); }
  assert.deepEqual(asked, ['at once', 'early'], 'each picture finds the two before it in the line');
  go(17); picture(3); go(17); picture(3); assert.deepEqual(asked.slice(2), ['in time'], 'after a tenth of a second');
  card.behind = 10; for (let i = 0; i < 4; i++) { go(17); picture(3); }
  assert.deepEqual(asked.slice(3), ['free'], 'and once it is through, once');
  // (and what is laid over the last fence of a picture by a painter that puts none keeps nobody waiting: the marks over the Jets)
  const { gl } = it, marks = () => gl.drawArrays(4, 0, 3);
  card.behind = 40; picture(3, () => line.whenFree(ask('under marks'))); marks();
  for (let i = 0; i < 4; i++) { go(17); picture(3); marks(); }
  assert.equal(asked.length, 4); card.behind = 10; for (let i = 0; i < 4; i++) { go(17); picture(3); marks(); }
  assert.deepEqual(asked.splice(4), ['under marks']);
  // where no picture comes any more it is asked by itself
  picture(3, () => line.whenFree(ask('at rest'))); go(33); assert.equal(asked.length, 4); go(45); assert.deepEqual(asked.slice(4), ['at rest']);
  // and where nobody says how far the card is, as the next picture begins (WebKit: gpu-monitor.js)
  const mute = lineOn(); mute.picture(3, () => mute.line.whenFree(ask('mute'))); assert.equal(asked.length, 5);
  mute.go(17); mute.picture(3, () => assert.deepEqual(asked.slice(5), ['mute']));
  mute.line.hush(); for (let i = 0; i < 4; i++) { mute.go(17); mute.picture(3); } assert.equal(mute.line.isHushed(), false, 'and nobody is quiet after the third picture of a press');
});

test('no rest is a picture that takes the page long, nor a card that a fence says to be at work', () => {
  const { line, go, picture, card } = withFences(), seen = [];
  picture(2); go(17);
  // (until Thu 31 Dec 2026 a rest was counted from the last picture's beginning, and at the end of one that had stood for a tenth of a second the card was taken to be through with it)
  picture(2, () => { go(100); seen.push(line.isClear()); }); seen.push(line.isClear());
  go(20); seen.push(line.isClear());
  assert.deepEqual(seen, [false, false, false]);
  go(600); assert.equal(line.isClear(), true);
  card.behind = 400; picture(2); go(300); assert.equal(line.isClear(), false, 'by the clock alone it would have been through long ago');
  go(101); assert.equal(line.isClear(), true);
});

test('from a press to the third picture after it nothing is asked that can wait, and then not before the card is free, or a quarter of a second has gone by since the first', () => {
  // (`beats`: of the screen, to a picture: at 120 Hz nothing is drawn in every second one. `draws`: none where the print is painted on a 2D canvas, and then nobody counts its pictures)
  for (const [behind, beats, draws, at] of [[0, 1, 3, 4], [30, 1, 3, 1 + 15], [0, 2, 3, 3.5], [0, 1, 0, 1 + 15]]) {
    const { line, go, picture, card } = withFences(), asked = [];
    let n = 0;
    line.everyTime(() => asked.push(['each', n]));
    const next = (inIt) => { n = Math.floor(n) + 1; go(17 / beats); picture(draws, inIt); if (beats > 1) { n += 0.5; go(17 / beats); picture(0); } };
    for (let i = 0; i < 3; i++) next();
    asked.length = n = 0; card.behind = behind;
    line.hush(); line.early(() => asked.push(['early', n])); line.whenFree(() => asked.push(['free', n]), 10);
    assert.deepEqual([asked, line.isHushed(), line.isClear()], [[], true, false], 'not in the press either');
    for (let i = 0; i < 24; i++) next(() => { if (n === 2) line.early(() => asked.push(['later', n])); });
    assert.deepEqual([asked.find(([what]) => what === 'each'), asked.find(([what]) => what === 'early'), asked.find(([what]) => what === 'later')].map(([, k]) => k), [at, at, at], `a card that is ${behind} ms behind, ${beats} beats to a picture, ${draws} draws`);
    assert.deepEqual([line.isHushed(), asked.filter(([what]) => what !== 'each').length], [false, 3], 'each once');
  }
});

test('while what the press brings waits for its programs all is asked as ever, and its own first three pictures are left alone; a press after which no picture comes keeps nobody waiting', () => {
  let isComing = true, n = 0, isAtRest = false;
  const { line, go, picture } = withFences({ rested: () => (isAtRest ? 40 : 0) }), asked = [];
  line.everyTime(() => asked.push(n));
  const next = () => { go(17); n++; picture(3); };
  next(); line.hush(() => isComing);
  for (let i = 0; i < 5; i++) next();
  assert.deepEqual([line.isHushed(), line.isAtPress()], [false, true], 'what is made ready for a later hand waits all the same');
  isComing = false;
  for (let i = 0; i < 5; i++) next();
  assert.deepEqual(asked, [1, 2, 3, 4, 5, 6, 10, 11]);
  const late = [];
  picture(3); line.hush(); line.early(() => late.push('early')); line.whenFree(() => late.push('free'));
  go(41); assert.deepEqual([late, line.isHushed()], [[], true], 'the page waits for its next picture, and the card keeps it from that');
  isAtRest = true; go(41); assert.deepEqual([late, line.isHushed()], [['early', 'free'], false]); isAtRest = false;
  // (and where nobody knows of a rest it is over half a second after the press)
  picture(3); line.hush(); go(480); assert.equal(line.isHushed(), true); go(21); assert.equal(line.isHushed(), false);
  // (nor is anybody quiet for one that has been waited for so long that another print may have been chosen since)
  isComing = true; line.hush(() => isComing); for (let i = 0; i < 16; i++) next();
  isComing = false; asked.length = n = 0; for (let i = 0; i < 3; i++) next(); assert.deepEqual(asked, [1, 2, 3]);
  // (and the pictures of a hand that comes a second later are no first ones)
  go(1000); asked.length = 0; n = 0; next(); assert.deepEqual(asked, [1]);
});

// On a phone somebody went from the Surface to the Pattern, to another surface, to the Commas and to the Scrolls, all of them at rest: each press one picture, .2 to .4 s apart. The quiet of the first press lasted for all of them, and behind it the card was taken to be at work for twice as long as
// two of them lay apart. So the Scrolls' programs, long there, were asked for after 0.9 s, and their picture came so much later (test/rooms-page.test.js, which found it, Thu 31 Dec 2026).
test('on a page at rest the time between two pictures says nothing of the card, and a press from which no picture follows another keeps nobody quiet for long', () => {
  let since = 0, at = 0;
  const { line, gl, go, picture } = lineOn({ rested: () => at - since }), wait = (ms) => { at += ms; go(ms); }, one = () => { since = at; picture(3); };
  one(); wait(17); line.hush(); one();
  for (const ms of [170, 430, 430]) { wait(ms); one(); gl.drawArrays(4, 0, 3); wait(33); assert.equal(line.isClear(), false); wait(2); assert.deepEqual([line.isHushed(), line.isClear()], [false, true], `a picture ${ms} ms after the one before`); }
  // (while the page waits for a picture that the card keeps it from, the same gap tells how far that is behind)
  const late = lineOn(); late.picture(3); late.go(430); late.picture(3); late.go(700); assert.equal(late.line.isClear(), false); late.go(161); assert.equal(late.line.isClear(), true);
});

test('what each picture is to ask first is asked first, but not while the card is away; one that throws takes none of the others with it', (t) => {
  t.mock.method(console, 'error', () => {});
  const { line, picture } = lineOn(), asked = [];
  let away = false;
  line.holdWhile(() => away);
  line.everyTime(() => { asked.push('each'); throw new Error('a context that went'); });
  picture(1, () => { line.early(() => { throw new Error('and another'); }); line.early(() => asked.push('late')); });
  picture(1); assert.deepEqual(asked, ['each', 'each', 'late']);
  away = true; picture(1); assert.equal(asked.length, 3);
  assert.equal(console.error.mock.callCount(), 3);
});

test('a wait is told of by its question, and by when it was: the longest before the first picture, and the longest three after it, once', () => {
  const { line, go, picture, waits } = lineOn();
  assert.equal(waits(30, 'size'), 'told', 'the answer comes through');
  waits(50, 'target'); go(20);
  picture(0); waits(3); picture(1);                      // (the first in which anything is drawn: 1,203 ms of this clock, less a thousand)
  go(247); waits(109, 'linked'); go(10); waits(5, 'block'); waits(3, 'error'); go(80); assert.throws(() => line.ask('error', () => { go(99); throw new Error('gone'); }), /gone/); waits(12, 'uniforms');
  const told = line.takeWaits();
  assert.deepEqual(told.map(({ what, at, ms }) => [what, Math.round(at), ms]), [['target', -73, 50], ['linked', 247, 109], ['error', 454, 99], ['uniforms', 553, 12]]);
  assert.equal(formatCardWaits(told), 'stood for its card: target 50 ms at -0.07, linked 109 ms at 0.25, error 99 ms at 0.45, uniforms 12 ms at 0.55');
  assert.deepEqual([line.takeWaits(), formatCardWaits([]), formatCardWaits(undefined)], [[], '', ''], 'and nothing of them the next time');
  waits(2); assert.deepEqual(line.takeWaits(), [], 'one that nobody could see is none');
});

test('an episode carries it as a note, which the collector keeps to the last letter', (t) => {
  let told = [{ what: 'target', at: -73, ms: 1234.4 }, { what: 'uniforms', at: 12249.6, ms: 1109.2 }, { what: 'uniforms', at: 13453, ms: 1100 }, { what: 'uniforms', at: 14453, ms: 1103 }];
  const { logger, sent } = visit({}, { getCardWaits: () => { const now = told; told = []; return now; } });
  t.after(() => logger.close());
  logger.recordAction('drag'); logger.flush('marker');
  const note = sent[0].slowNotes.at(-1);
  assert.equal(note, 'stood for its card: target 1234 ms at -0.07, uniforms 1109 ms at 12.25, uniforms 1100 ms at 13.45, uniforms 1103 ms at 14.45'.slice(0, 120), 'the longest that there can be, and no place in it that says who or where one is');
  assert.equal(throughCollector(sent[0]).slowNotes.at(-1), note);
  logger.recordAction('drag'); logger.flush('marker');
  assert.ok(!sent[1].slowNotes.some((x) => /stood for its card/.test(x)), 'and an episode without one has none');
  assert.equal(formatCardWaits([{ what: 'linked', at: NaN, ms: 40 }]), 'stood for its card: linked 40 ms as it opened', 'before any picture');
});

test('nobody in src/ asks the card past it: whether a program linked, what it has, where its blocks are, whether a target is whole, another size of its canvas, an error', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url)), raw = /\.(?:checkFramebufferStatus|getError|getUniformBlockIndex)\(|\b(?:LINK_STATUS|ACTIVE_UNIFORMS)\b|\b(?:gl|chainGL)\.canvas\.width = |canvas\.width = wPx/;
  // (the engine of the still patterns that Orbiflow has from elsewhere asks where its four blocks are, once, right behind the question whether its program linked: gl-utils.js, linkProgram.
  //  And a check's own picture of Draw, whose pixels are read at once: draw-beside.js)
  const isLetOff = (file, line) => (file === 'vendor/motion/pattern-gl.js' && /getUniformBlockIndex\(mainProg, name\)/.test(line)) || (file === 'draw-beside.js' && /gl\.canvas\.width = w;/.test(line));
  const found = [];
  let through = 0;
  for (const file of fs.readdirSync(root, { recursive: true }).map(String).filter((name) => /\.js$/.test(name) && !/worker-data\.js$/.test(name))) {
    fs.readFileSync(root + file, 'utf8').split('\n').forEach((line, i) => {
      const code = line.replace(/\/\/.*$|^\s*\*.*$|\/\*.*?\*\//g, '').replace(/typeof gl\.\w+/g, '');
      if (!raw.test(code)) return;
      if (/theLine\.ask\('\w{4,8}', \(\) =>/.test(code)) through++; else if (!isLetOff(file, code)) found.push(`${file}:${i + 1} ${code.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual([found, through >= 8], [[], true]);
});
