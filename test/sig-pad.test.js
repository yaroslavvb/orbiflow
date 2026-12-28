// The page's own keypad for a signature (his note of Sun 6 Dec 2026, 16:48): its keys, and what each does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PAD_ROWS, PAD_MAX, formatTypedSig, padKey, padPress } from '../src/sig-pad.js';
import { parseSignature, sigTextOf, MAX_ORDER } from '../src/signature.js';

const run = (state, ids) => ids.reduce((s, id) => padPress({ text: s.text, start: s.caret, end: s.caret }, id), state);

test('the keys: the signs he names stand in the first two rows, each once, and every sign is one the page reads', () => {
  const all = PAD_ROWS.flat(), ids = all.map((k) => k.id);
  assert.equal(new Set(ids).size, ids.length, 'no key twice');
  assert.deepEqual(PAD_ROWS[0].map((k) => k.id), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
  const two = [...PAD_ROWS[0], ...PAD_ROWS[1]].map((k) => k.id);
  for (const s of ['o', 'f', '•', '∗']) assert.ok(two.includes(s), `"${s}" is among the first two rows (his words: "Numbers, O, F, dot, and star")`);
  for (const k of all) { assert.ok(k.say && typeof k.say === 'string', k.id + ' has a name for a reader'); assert.equal(padKey(k.id), k); }
  assert.deepEqual(all.filter((k) => k.kind !== 'sign').map((k) => k.kind).sort(), ['back', 'done', 'kbd']);
  // (each sign alone is read by the page's parser as a sign, not refused as a character it does not know)
  for (const k of all.filter((q) => q.kind === 'sign')) {
    const r = parseSignature(k.put === '(' || k.put === ')' || k.put === '0' || k.put === '1' ? '(10)23' : k.put === '|' ? '∗|∗|∗' : k.put === '•' ? '5•' : k.put === '∗' ? '∗532' : k.put === 'f' ? '22f' : k.put === '×' ? '2×3×' : k.put === '∞' ? '23∞' : k.put === 'o' ? 'o2' : k.put + '37');
    assert.ok(r.orders, `${k.put}: ${r.error || ''}`);
    assert.ok(!/unexpected character/.test(parseSignature(k.put).error || ''), k.put + ' is a character the page knows');
  }
  assert.equal(padKey('q'), null);
});

test('a sign goes in at the caret, and the caret goes after it', () => {
  assert.deepEqual(padPress({ text: '23' }, '7'), { text: '237', caret: 3, did: true });
  assert.deepEqual(padPress({ text: '27', start: 1, end: 1 }, '3'), { text: '237', caret: 2, did: true });
  assert.deepEqual(padPress({ text: '' }, 'o'), { text: 'o', caret: 1, did: true });
  assert.deepEqual(padPress({ text: '2997', start: 1, end: 3 }, '3'), { text: '237', caret: 2, did: true }, 'a selection is typed over');
  assert.deepEqual(padPress({ text: '2997', start: 3, end: 1 }, '3'), { text: '237', caret: 2, did: true }, 'whichever way it was made');
  assert.deepEqual(padPress({ text: '23', start: 99, end: 99 }, '7').text, '237', 'a caret past the end is the end');
  assert.equal(run({ text: '', caret: 0 }, ['2', '∗', '∞']).text, '2∗∞');
  assert.equal(run({ text: '', caret: 0 }, ['(', '1', '2', ')', '3', '∗']).text, '(12)3∗');
  assert.equal(run({ text: '', caret: 0 }, ['5', '•']).text, '5•');
  assert.equal(run({ text: '', caret: 0 }, ['∗', '|', '∗', '|', '∗']).text, '∗|∗|∗');
});

test('Delete: one sign back from the caret; a selection; nothing at the start', () => {
  assert.deepEqual(padPress({ text: '237' }, 'back'), { text: '23', caret: 2, did: true });
  assert.deepEqual(padPress({ text: '237', start: 1, end: 1 }, 'back'), { text: '37', caret: 0, did: true });
  assert.deepEqual(padPress({ text: '237', start: 0, end: 0 }, 'back'), { text: '237', caret: 0, did: false });
  assert.deepEqual(padPress({ text: '2997', start: 1, end: 3 }, 'back'), { text: '27', caret: 1, did: true });
  // (his notes of Sat 12 Dec 2026, 17:28, "it should let me edit the thing I've entered", and of the next day, 09:00, "I should be able to, append to it and press backspace")
  assert.equal(run({ text: '3333', caret: 4 }, ['back', 'back', 'back', 'back']).text, '', 'pressed again and again, it empties the text one sign at a time');
  assert.equal(run({ text: '3333', caret: 4 }, ['2']).text, '33332', 'a sign is added to what is there');
  assert.equal(run({ text: '3333', caret: 4 }, ['back', '2']).text, '3332');
  assert.deepEqual(padPress({ text: '' }, 'back'), { text: '', caret: 0, did: false });
  assert.deepEqual(padPress({ text: '2∗∞' }, 'back'), { text: '2∗', caret: 2, did: true }, 'a sign of the page is one character');
  assert.deepEqual(padPress({ text: '2\u{1F4A5}' }, 'back'), { text: '2', caret: 1, did: true }, 'a pasted sign of two units goes whole');
});

test('the field\'s limit: a sign that would pass it changes nothing', () => {
  assert.equal(PAD_MAX, 32);
  const full = '2'.repeat(32);
  assert.deepEqual(padPress({ text: full }, '3'), { text: full, caret: 32, did: false });
  assert.equal(padPress({ text: '2'.repeat(31) }, '3').text.length, 32);
  assert.deepEqual(padPress({ text: full, start: 0, end: 4 }, '3').text.length, 29, 'a selection makes way first');
});

test('the keyboard\'s key, Done and a key that is not there type nothing and leave the text as it stands', () => {
  for (const id of ['kbd', 'done', 'nope']) {
    assert.deepEqual(padPress({ text: '237' }, id), { text: '237', caret: 3, did: false });
    assert.deepEqual(padPress({ text: '237', start: 1, end: 1 }, id), { text: '237', caret: 1, did: false });
  }
});

test('what the pad can type is all that the page reads but the comma and the space: an order of ten or more by parentheses', () => {
  assert.ok(MAX_ORDER >= 10);
  for (const [ids, want] of [[['(', '1', '2', ')', '(', '1', '2', ')', '(', '1', '2', ')'], 3], [['2', '(', '9', '9', ')', '∞'], 3]]) {
    const r = parseSignature(run({ text: '', caret: 0 }, ids).text);
    assert.ok(r.orders && r.orders.length === want, JSON.stringify(r));
  }
});

/** What stands in the field after `keys` typed one after another, at the end of `text` or at its place `at`: the text, and where the caret is. */
const typed = (keys, text = '', at = text.length) => [...keys].reduce(([v, c], k) => { const now = v.slice(0, c) + k + v.slice(c), f = formatTypedSig(now, c + 1); return [f.text, f.caret ?? now.length]; }, [text, at]);

test('infinity is typed by its word, letter by letter, as it is pasted', () => {
  // (the i is an ∞ as soon as it is typed, before the word is whole: until Thu 24 Dec 2026 the field made ∞nf of inf, and ∞nf∞n∞ty of infinity, and the n was refused)
  for (const t of ['inf', 'Inf', 'INF', 'infinity', '22 inf', '22inf', 'inf inf', '2 3 infinity', '2,3,inf', '*inf', '22*infinity', 'inff', '23i', 'iii', 'infinf']) {
    const [text, caret] = typed(t), whole = formatTypedSig(t, t.length).text;
    assert.equal(text, whole, t); assert.equal(caret, text.length, `${t}: the caret`);
    assert.doesNotMatch(text, /n/, t); assert.doesNotMatch(parseSignature(text).error ?? '', /unexpected character/, t);
  }
  assert.deepEqual(typed('inf', '23', 1), ['2∞3', 2], 'between two signs, with the caret behind the new one');
  assert.deepEqual(typed('infinity', '23', 1), ['2∞3', 2]);
  assert.equal(sigTextOf(parseSignature(typed('22 inf')[0])), '22∞');
});

test('a dot that ends no rosette is told what a dot does; and an order of ten or more, how it is written with one', () => {
  for (const t of ['2.3.', 'o.', 'x.', '5.5.', '3.i.', '*2.3.', '22s.', '|.']) assert.equal(parseSignature(typed(t)[0]).error, 'a dot ends a rosette (5•, ∗5•) or parts two orders (2.3.13)', t);
  assert.deepEqual(parseSignature(typed('2.3.13')[0]).orders, [2, 3, 13], 'and the name is read as soon as it is whole');
  for (let n = 10; n <= MAX_ORDER; n++) for (const star of ['', '*', 's']) {
    const { error } = parseSignature(typed(`${star}${n}.`)[0]), [, name] = /^for orders 10 or more, use parentheses: (\S+)$/.exec(error) ?? [];
    const r = parseSignature(name);
    assert.ok(r.rosette && (star ? r.mirrors[0] : r.orders)[0] === n, `${star}${n}.: "${error}"`);
  }
});

test('what is said of a sign that the page does not know names every sign that it does', () => {
  const { error } = parseSignature('3q');
  assert.match(error, /^unexpected character "q": type /);
  // (the pad's own signs, each by the key that types it)
  for (const { put } of PAD_ROWS.flat().filter((k) => k.kind === 'sign' && !/[\d()]/.test(k.put))) assert.ok(error.includes({ '∗': '(* or s)', '•': 'a dot at the end for a rosette (5.)', '×': '(x)', '∞': '∞ / i' }[put] ?? `(${put})`), `${put}: "${error}"`);
});
