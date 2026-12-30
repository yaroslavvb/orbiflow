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

/** The line on a clock of its own, and a context whose draws it hears. go(ms): so much later, with what was put off until then. picture(draws): one picture's work. */
function lineOn({ from = 100 } = {}) {
  let at = from, due = [];
  const line = createCardLine({ now: () => at, later: (fn, ms) => { due.push({ fn, at: at + ms }); return due.length; } }), drawn = [];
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
