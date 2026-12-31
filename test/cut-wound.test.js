// A cut lies where he sees it in his link and after a reload too. He cuts 2223 about P and R and draws the Twist to the left: the shape's own body winds the print on with it, and the cut runs across the front. The page of his address had the Length and the
// Twist alone. By these the print may be wound about the cut the one way or the other, and it took the nearer: from about .45 of Twist on that was a body with the cut on its back (src/body-chain.js; DESIGN_PRINCIPLES.md, 5).
// Found in the pass over the live page of Wed 30 Dec 2026. Now the address says how the shape is wound where its numbers do not (`wound=`: src/model.js, woundWord), and of a cut
// that was made on a shape which he had slid the way to it (`from=`: wentWord).
import test from 'node:test';
import assert from 'node:assert/strict';
import { eyeOf, HOME, scissorsOn } from './_cut-page.js';
import { apartOn } from './_skin-helpers.js';
import { apply, inv } from '../src/hyp.js';
import { encode, makeModel, parseSignature, setLen, setTw } from '../src/model.js';

const BACK = eyeOf(Math.PI - 0.32, 0.2), cut = (...ends) => (S) => S.choose(...ends).cut(), slide = (tw, len, c) => (S) => S.slide({ tw, len }, c), join = (S) => S.join(), behind = (S) => { S.eye = BACK; };
/** What hands do, and what the address has to say of it: how the shape is wound, or by which way he came to it (a cut that is made on a shape that he had slid) */
const HANDS = [
  ['2223', [cut('0', '2'), slide(-0.25)], 'wound'],
  ['2223', [cut('0', '2'), slide(0.1)], ''],
  ['2223', [behind, cut('0', '2'), slide(0.25)], 'wound'],
  ['3333', [cut('0', '2'), slide(0.2)], 'wound'],
  ['3333', [cut('0', '2'), slide(0.4, 4.44)], 'wound'],
  ['22222', [cut('0', '2'), slide(-0.25)], 'wound'],
  ['22222', [cut('0', '2'), cut('b', '3'), slide(0.45)], 'wound'],
  ['222222', [cut('1', '4'), slide(0.45)], 'wound'],
  ['222i', [cut('1', '3'), slide(0.3)], 'wound'],
  // (a cut that a surface has of its own, drawn to the slider's right end: half a turn is as far the one way as the other)
  ['222i', [cut('2', '3'), slide(0.5, 1.9)], 'wound'],
  ['o22', [cut('0', '1'), slide(0.5)], 'wound'],
  ['3333', [cut('0', '1'), slide(0.45)], ''],
  ['oo', [cut('a', 'b'), slide(0.3)], ''],
  // (oo and ooo, which nobody has cut, a page with the numbers alone lays by a map of their own: a seventh of oo's picture was another in its link)
  ['oo', [slide(0.3, 3.4, 1)], 'wound'],
  ['ooo', [slide(undefined, 3.2, 1)], 'wound'],
  // (joined again, and cut across: until Thu 31 Dec 2026 the new cut was on the other side in the page of the link every second time, however little the first had been slid)
  ['2223', [cut('0', '1'), slide(0.05), join, cut('0', '2')], 'from'],
  ['2223', [cut('0', '1'), slide(-0.05), join, cut('0', '2'), slide(-0.3)], 'from'],
  ['3333', [cut('0', '2'), slide(-0.4, 2.5), join, cut('0', '1'), slide(0.2)], 'from'],
  // (the third by its length, for the second winds about Q: the way says ~~)
  ['2225', [cut('0', '1'), slide(0.13, 3), join, cut('0', '2')], 'from'],
  ['222i', [cut('0', '1'), slide(0.2), join, cut('1', '3'), slide(-0.1), join, cut('2', '3')], 'from'],
  ['22222', [cut('0', '1'), slide(0.3, 3), cut('a', '3'), slide(0.1)], 'from'],
  // (a second cut across the first, about two ends that can be ringed one way alone: nothing but its Twist says which of two mirror images this shape is)
  ['oof', [cut('a', 'B'), join, cut('b', 'c'), slide(-0.5, 4.5, 1)], 'wound'],
  // (turned so far that the shape is made afresh for the last cut, by its numbers: the way that he came says nothing of that one)
  ['2223i', [cut('0', '3'), slide(0.04), join, cut('0', '2'), slide(0.5), cut('1', '3')], 'wound'],
];
const away = (a, b) => Math.max(...a.map((p) => Math.min(...b.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
/** How far the cuts of the one page lie from those of the other on the shape, in its sizes, and at how many of a hundred places of it the two show other places of the surface. */
function between(A, B) {
  const { cut: { X, n } } = A.figure, at = Array.from({ length: 100 }, (_, k) => { const i = Math.floor((k * n) / 100); return [X[3 * i], X[3 * i + 1], X[3 * i + 2]]; });
  const home = (p) => apply(inv(A.m.st.view), p), a = A.prints(at), b = B.prints(at);
  return { lips: Math.max(away(A.lips(), B.lips()), away(B.lips(), A.lips())) / A.figure.size, print: a.filter((p, k) => apartOn(A.m, { home: null }, home(p), home(b[k])) > 0.12).length };
}

test('in the page of its address a cut lies where he saw it, and so does the print, however far its Twist was drawn; and the address says how the shape is wound only where it has to', () => {
  for (const [sig, hand, said] of HANDS) {
    const A = scissorsOn(`k=${sig}&tab=surface&dec=1`, HOME);
    for (const does of hand) does(A);
    const words = A.words(), B = scissorsOn(words, HOME), { lips, print } = between(A, B), name = `${sig}, ${words.slice(words.indexOf('&p='))}`;
    assert.ok(lips < 0.04, `${name}: the cut is ${lips.toFixed(2)} of the shape's size away`);
    assert.ok(print <= 4, `${name}: ${print} of 100 places show another part of the surface`);
    assert.equal(/&(wound|from)=/.exec(words)?.[1] ?? '', said, name);
    // (and that page writes the same address)
    for (const word of [/&c=[^&]*/, /&(wound|from)=[^&]*/]) assert.equal(B.words().match(word)?.[0], words.match(word)?.[0], name);
  }
});

// (Half a turn, which is as far to the one side as to the other, and a Length on more than three pairs of pants: the page put the word behind any such link. That on oo and ooo is of a shape laid otherwise than the numbers alone have it, and loaded again
// a quarter of the shape showed another place)
test('an address that opens right without the word is not made longer as it is opened, and loaded again it shows the same', () => {
  for (const [sig, tw, by] of [['oo', 0.5, 1.6], ['ooo', 0.3, 1.6], ['3333', 0.5, 1], ['3333', -0.5, 1], ['222222', 0.1, 1.7]]) {
    const m = makeModel(parseSignature(sig)); setTw(m, 1, tw); setLen(m, 1, by * m.st.cuts[1].len);
    const A = scissorsOn(encode(m) + '&tab=surface&dec=1', HOME), words = A.words(), { print } = between(A, scissorsOn(words, HOME)), name = `${sig} at a Twist of ${tw}, ${by} times as long`;
    assert.doesNotMatch(words, /&(wound|from)=/, name); assert.ok(print <= 2, `${name}: ${print} of 100 places show another part of the surface`);
  }
});

test('with the Pattern alone in front, as on a phone, the shape that comes after it is cut where it would have been with the Surface there, and in the page of its address too', () => {
  for (const [sig, a, b, tw] of [['2223', '1', '3'], ['2223', '0', '2'], ['222i', '1', '3'], ['2223', '0', '2', 0.05], ['22222', '0', '2', 0.2]]) {
    const [S, Z] = ['pattern', 'surface'].map((tab) => { const it = scissorsOn(`k=${sig}&tab=${tab}&dec=1`, HOME); if (tw) it.choose('0', '1').cut().slide({ tw }).join(); return it.choose(a, b); }); assert.equal(S.figure, null, 'there is no shape yet');
    const words = S.cut().words(), size = Z.cut().figure.size, far = away(Z.lips(), S.front().lips()) / size, off = away(S.lips(), scissorsOn(words, HOME).front().lips()) / size, name = `${sig}${tw ? ` slid by ${tw}` : ''}, ${a} and ${b}`;
    assert.ok(far < 0.03, `${name}: ${far.toFixed(2)} of its size away`); assert.ok(off < 0.03, `${name}: ${off.toFixed(2)} away in the page of its address`);
  }
});
