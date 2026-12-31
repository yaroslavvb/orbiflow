// A cut that one sees. On 2223 one chose Q and S and pressed Cut: the row counted a cut, its card came, and the shape looked whole, for it was open on its back. Two ends that lie across from each other can be ringed over the front of a shape or over
// its back, both ways as long, and of the two the page took the first by its hexagons (src/carve.js, Two ways). Found in the pass over the live page of Wed 30 Dec 2026, on 2223, 2225, 222∞, 222f and the like of them.
// (Two of order 2 beside each other are cut along the edge between them, and there is one way as short: the next is over twice as long and winds round the whole shape. Where that edge is on the far side the cut is there too.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { eyeOf, HOME, scissorsOn, seenOf } from './_cut-page.js';

/** The pairs of a shape that lie across from each other, by the letters of an address. */
const ACROSS = { 2223: ['02', '13'], 2225: ['02', '13'], '222i': ['02', '13'], '222f': ['02', '1a'], '222x': ['02', '1a'], '22ii': ['02', '13'], 2233: ['02', '13'], 22222: ['02', '03', '13', '14', '24'], 222222: ['02', '03', '04', '13', '14', '15', '24', '25', '35'] };
const BACK = eyeOf(Math.PI - 0.32, 0.2), open = (sig, eye) => scissorsOn(`k=${sig}&tab=surface&dec=1`, eye), at3 = (A) => Array.from({ length: A.length / 3 }, (_, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]]);
const off = (a, b) => Math.max(...a.map((p) => Math.min(...b.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));

test('two ends that lie across from each other are ringed on the side of the shape that one looks at', () => {
  for (const [sig, pairs] of Object.entries(ACROSS)) for (const [from, eye] of [['as it opens', HOME], ['from behind', BACK]]) {
    const S = open(sig, eye);
    for (const [a, b] of pairs) {
      const seen = seenOf(S.choose(a, b).offered(), S);
      assert.ok(seen > 0.15, `${sig} ${from}, ${a} and ${b}: ${seen.toFixed(2)} of the loop faces the eye`);
      S.choose(a, b);                                                          // (each once more: nothing is chosen)
    }
  }
});

test('and on a shape that a hand has slid, where the one way is longer than the other', () => {
  // (2223 slid by a twentieth of a turn along its cut about P and Q, and joined: the shortest loop about P and R was on the back every second time)
  let far = 0;
  for (const [sig, pairs] of [['2223', ['02', '13']], ['222i', ['02', '13']], ['22222', ['02', '13', '14']]]) for (const tw of [-0.2, -0.05, 0.05, 0.2]) {
    const S = open(sig, HOME).choose('0', '1').cut().slide({ tw }).join();
    for (const [a, b] of pairs) { const seen = seenOf(S.choose(a, b).offered(), S); assert.ok(seen > 0.15, `${sig} slid by ${tw}, ${a} and ${b}: ${seen.toFixed(2)} of the loop faces the eye`); if (S.page.choice.over) far++; S.choose(a, b); }
  }
  assert.ok(far > 8, `${far} of them are the longer`);
});

test('whichever of the two is chosen first it is the same loop, and one that winds about another end is passed over for the one in sight', () => {
  // (2225 slid by an eighth of a turn along its cut about P and Q: from P to R the page tried the next in length alone, which winds about Q, and stayed with the loop on the back; from R to P it found the one over the front)
  for (const [sig, eye, pairs] of [['2225', HOME, ['02', '13']], ['222i', HOME, ['01', '02', '23']], ['22222', BACK, ['14']]]) {
    const S = open(sig, eye).choose('0', '1').cut().slide({ tw: 0.13, len: 3 }).join();
    for (const [a, b] of pairs) {
      const [one, two] = [[a, b], [b, a]].map((ends) => { const loop = S.choose(...ends).offered(), seen = seenOf(loop, S); S.choose(...ends); assert.equal(S.page.choice.sel.length, 0); return { at: at3(loop.x), seen }; });
      for (const { seen } of [one, two]) assert.ok(seen > 0.15, `${sig}, ${a} and ${b}: ${seen.toFixed(2)} of the loop faces the eye`);
      assert.ok(off(one.at, two.at) < 0.03 * S.figure.size, `${sig}: ${a} and ${b} and the other way round`);
    }
  }
});

test('and along the loop that is offered they are cut', () => {
  for (const [sig, a, b, eye] of [['2223', '0', '2', HOME], ['2223', '1', '3', HOME], ['2223', '0', '2', BACK], ['222i', '1', '3', HOME], ['222f', '1', 'a', HOME], ['22222', '2', '4', BACK], ['222222', '1', '4', BACK], ['3333', '1', '3', BACK]]) {
    const S = open(sig, eye).choose(a, b), loop = S.offered(), far = off(at3(loop.x), S.cut().lips()) / S.figure.size;
    assert.ok(far < 0.04, `${sig}, ${a} and ${b}: the cut lies ${far.toFixed(3)} of the shape's size from the loop that was offered`);
  }
});

test('where both ways are in sight, or neither is, the first stays; and so it does for the ends of handles', () => {
  for (const sig of ['2233', '3333', '2345', '22ii', 'o22', 'oo']) {
    const ends = /^o/.test(sig) ? (sig === 'oo' ? ['a', 'A', 'b', 'B'] : ['0', '1', 'a', 'A']) : ['0', '1', '2', '3'], S = open(sig, HOME);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      S.choose(ends[i], ends[j]);
      assert.ok(!S.page.choice.over, `${sig}, ${ends[i]} and ${ends[j]}`);
      assert.ok(S.offered(), `${sig}, ${ends[i]} and ${ends[j]}: there is a loop`);
      S.choose(ends[i], ends[j]); assert.equal(S.page.choice.sel.length, 0);
    }
  }
});

test('the loop keeps its side while the shape is turned or a slider is drawn, a tap that is taken back takes back its side, and an address has it', () => {
  const S = open('22222', BACK).choose('0', '1').cut(), apart = (a, b) => off(at3(a.x), at3(b.x)) / S.figure.size;
  S.choose('a', '3');
  const side = S.page.choice.over, was = S.offered();
  S.eye = HOME;
  assert.ok(apart(S.offered(), was) < 1e-6, 'the shape is turned');
  S.slide({ tw: S.m.st.cuts[S.page.choice.openCut].tw + 0.05 });
  assert.equal(S.page.choice.over, side); assert.ok(apart(S.offered(), was) < 0.25, 'a slider is drawn');
  // (2223 from behind: the loop about P and R is the other one. A third end that is tapped and taken back, for two taps are a zoom, leaves it there)
  const Z = open('2223', BACK).choose('0', '2'), loop = Z.offered();
  assert.equal(Z.page.choice.over, 1);
  const back = Z.tap('1'); assert.equal(Z.page.choice.over, 0, 'two that stand beside each other have one way');
  back(); assert.equal(Z.page.choice.over, 1); assert.ok(apart(Z.offered(), loop) < 1e-6);
  const words = Z.words(); assert.match(words, /&s=02~(&|$)/);
  const again = scissorsOn(words, HOME); assert.ok(apart(again.offered(), loop) < 1e-3, 'the page of its address offers the same');
  assert.equal(again.words().match(/&s=[^&]*/)[0], '&s=02~');
  assert.ok(off(again.cut().lips(), Z.cut().lips()) < 0.01 && !/&s=/.test(Z.words()), 'and cuts there');
  // (and one that says a way which is not there offers the first)
  const none = scissorsOn('k=2223&tab=surface&dec=1&s=13~~~~~~~~~', HOME); assert.equal(none.page.choice.over, 0); assert.ok(none.page.choice.pv.ok && none.offered());
  // (an address of before says no side, and offers what it did)
  const old = scissorsOn('k=2223&tab=surface&dec=1&s=13', HOME); assert.equal(old.page.choice.over, 0); assert.ok(seenOf(old.offered(), old) < 0.01);
});
