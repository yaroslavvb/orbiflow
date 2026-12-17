// How the parts of the meter's line are placed (src/meter-line.js): his note of Sun 6 Dec 2026, 15:54, "I don't
// want it to jerk when it switches from sixty to one hundred and twenty hertz, so pad it properly so that they don't
// slide around. And also the quality, maybe, uh, shorten the quality indicator"; and of 18:29, "if the skips
// increases, I don't want this to affect the text after. So pre-allocate some space".
import test from 'node:test';
import assert from 'node:assert/strict';
import { meterParts, readTopline, COUNT_DIGITS, countParts, evenCount, partRoom, placeLine } from '../src/meter-line.js';

// (a font of one width for the numbers, kind 1: 6.6 px a letter; and one of many widths for the words, kind 0)
const WIDE = { m: 9, w: 9, l: 3, i: 3, f: 4, t: 4, r: 4, ' ': 3, '·': 3, ',': 3 };
const measure = (t, kind) => (kind ? 6.6 * [...t].length : [...t].reduce((s, ch) => s + (WIDE[ch] || 6), 0));
const near = (a, b) => Math.abs(a - b) < 1e-9;

const line = (readings = {}) => meterParts({ fps: '60', fpsUnit: 'fps', skips: '0 skips', pops: '0 pops', ...readings }, {});
const AT = { fps: 0, skips: 3, skipWord: 4, pops: 6, popWord: 7 };

test('the short line only expands for active readings and nonzero warnings', () => {
  const ink = extra => line(extra).map(part => part[0]).join('');
  assert.equal(ink({ hz: '120', grade: 'blurry', quality: 'low', lateStarts: 2 }), '60 fps · 0 skips · 0 pops');
  assert.equal(ink({ fpsUnit: 'fps*', lateWarning: '10 late' }).replace(/\s*·\s*/g, ' · '), '60 fps* · 0 skips · 0 pops · 10 late');
  assert.equal(ink({ fpsUnit: 'fps*', ghost: '2 ghosts', tcReading: '0.1' }), '60 fps* · 0 skips · 0 pops · 2 ghosts · TC 0.1');
});

test('meter diagnostics keep false and zero and omit unknown or invalid observations', () => {
  const good = { paintedLine: 'x'.repeat(120), pageTimingOnly: false, ghostFrames: 0 };
  assert.deepEqual(readTopline({ ...good, paintedLine: 'x'.repeat(256), lateStarts: -1, screenHz: null,
    screenSkips: 0.3, sharpnessGrade: 'other', unknown: 'ignored' }), good);
  assert.deepEqual(readTopline({}), {});
});

test('a count of one takes the room of its plural, and no other text is touched', () => {
  assert.equal(evenCount('1 skip'), '1 skip ');
  assert.equal(evenCount('1 pop'), '1 pop ');
  assert.equal(evenCount('1 ghost'), '1 ghost ');
  assert.equal(measure(evenCount('1 skip'), 1), measure('2 skips', 1));
  assert.equal(measure(evenCount('1 pop'), 1), measure('0 pops', 1));
  assert.equal(measure(evenCount('1 ghost'), 1), measure('2 ghosts', 1));
  for (const t of ['0 skips', '2 skips', '11 skips', '21 skips', '0 pops', '31 pops', '2 ghosts', '12 ghosts', '1 the screen\'s', '', '1', '1 skips']) assert.equal(evenCount(t), t);
});

test('a part with no slot takes its own width', () => {
  assert.deepEqual(partRoom([' fps', 0, ''], measure), { room: measure(' fps', 0), own: measure(' fps', 0), at: 0 });
});

test('a number stands at the right of a slot three digits wide', () => {
  const two = partRoom(['60', 1, '', 3], measure), three = partRoom(['120', 1, '', 3], measure), one = partRoom(['—', 1, '', 3], measure);
  assert.ok(near(two.room, 19.8) && near(three.room, 19.8) && near(one.room, 19.8));
  assert.ok(near(two.at, 6.6) && near(three.at, 0) && near(one.at, 13.2));
  assert.ok(near(two.at + two.own, three.at + three.own), 'the last digit of 60 ends where the last digit of 120 does');
});

test('a number longer than its slot takes its own width: nothing is written over', () => {
  const r = partRoom(['1000', 1, '', 3], measure);
  assert.ok(near(r.room, 26.4) && near(r.own, 26.4) && near(r.at, 0));
});

test('a word stands at the left of a slot as wide as the widest of its words', () => {
  const widest = Math.max(measure('sharp', 0), measure('soft', 0), measure('blurry', 0));
  for (const w of ['sharp', 'soft', 'blurry']) {
    const r = partRoom([w, 0, '', ['sharp', 'soft', 'blurry']], measure);
    assert.ok(near(r.room, widest) && r.at === 0 && near(r.own, measure(w, 0)), w);
  }
  assert.ok(measure('soft', 0) < widest, 'the words differ in width, or the slot would do nothing');
});

test('a rate of one figure, two or three: the same', () => {
  const lines = ['60', '120', '9.5', '57', '—'].map((fps) => placeLine(line({ fps }), measure, 14));
  for (const l of lines.slice(1)) {
    l.at.forEach((p, i) => { if (i !== 0) assert.ok(near(p.x, lines[0].at[i].x), `part ${i}`); });
    assert.ok(near(l.width, lines[0].width));
  }
});

test('one skip or two, one pop or none: what stands after the count keeps its place', () => {
  const a = placeLine(line({ skips: '1 skip', pops: '1 pop' }), measure), b = placeLine(line({ skips: '2 skips', pops: '0 pops' }), measure);
  a.at.forEach((p, i) => assert.ok(near(p.x, b.at[i].x), `part ${i}`));
  assert.ok(near(a.width, b.width));
});

test('a count apart from its word: the number, and the word with the space before it', () => {
  assert.deepEqual(countParts('0 skips'), ['0', ' skips']);
  assert.deepEqual(countParts('12 skips'), ['12', ' skips']);
  assert.deepEqual(countParts('1 skip'), ['1', ' skip '], 'the word of one is as wide as the plural');
  assert.deepEqual(countParts('1 pop'), ['1', ' pop ']);
  assert.deepEqual(countParts('1 ghost'), ['1', ' ghost ']);
  assert.deepEqual(countParts('12 ghosts'), ['12', ' ghosts']);
  assert.deepEqual(countParts('345 pops'), ['345', ' pops']);
  assert.deepEqual(countParts("2 the screen's"), ['2', " the screen's"]);
  for (const t of ['', 'skips', '— skips', '1', '12', 'no skips', ' 3 skips', '1.5 skips']) assert.deepEqual(countParts(t), [t, ''], `"${t}" is no count`);
  for (const t of ['0 skips', '1 skip', '7 pops', '1 pop', '999 skips']) { const [n, w] = countParts(t); assert.equal(n + w, evenCount(t), `"${t}" is all there`); }
  assert.equal(COUNT_DIGITS, 3);
});

test('a count that gains a figure moves nothing that stands after it: 9, 10, 100 and 999 skips or pops', () => {
  const base = placeLine(line({ skips: '9 skips', pops: '9 pops' }), measure, 14);
  for (const n of ['0', '1', '10', '57', '100', '999']) {
    for (const which of ['skips', 'pops']) {
      const one = n === '1' ? which.slice(0, -1) : which;
      const l = placeLine(line({ skips: '9 skips', pops: '9 pops', [which]: `${n} ${one}` }), measure, 14);
      l.at.forEach((p, i) => { if (i !== AT[which]) assert.ok(near(p.x, base.at[i].x) && near(p.left, base.at[i].left), `${n} ${one}: part ${i}`); });
      assert.ok(near(l.width, base.width), `${n} ${one}: the line is as long`);
      const a = l.at[AT[which]], b = base.at[AT[which]];
      assert.ok(near(a.x + a.own, b.x + b.own), `${n} ${one}: the number ends where it ended, beside its word`);
      assert.ok(near(a.left, b.left) && near(a.room, measure('000', 1)), `${n} ${one}: its slot is three digits wide`);
    }
  }
});

test('a count past 999 takes its own width, and only then does what stands after it move, by one figure', () => {
  const a = placeLine(line({ skips: '999 skips' }), measure), b = placeLine(line({ skips: '1000 skips' }), measure);
  assert.ok(near(b.width - a.width, 6.6));
  assert.ok(near(a.at[AT.skips].left, b.at[AT.skips].left) && near(b.at[AT.skips].x, b.at[AT.skips].left), 'the number begins where its slot begins');
  assert.ok(near(b.at[AT.skipWord].x - a.at[AT.skipWord].x, 6.6) && near(b.at[AT.popWord].x - a.at[AT.popWord].x, 6.6));
  assert.ok(near(a.at[2].x, b.at[2].x), 'and nothing before it moves');
});

test('the parts stand one after the other from the lead on, and the width is the sum of their rooms', () => {
  const parts = line(), l = placeLine(parts, measure, 14);
  let x = 14;
  l.at.forEach((p, i) => { assert.ok(near(p.left, x), `part ${i}`); assert.ok(p.x >= p.left - 1e-9 && p.x + p.own <= p.left + p.room + 1e-9, `part ${i} is inside its room`); x += p.room; });
  assert.ok(near(l.width, x));
  assert.ok(near(placeLine(parts, measure).width, l.width - 14));
  assert.deepEqual(placeLine([], measure, 5), { at: [], width: 5 });
});
