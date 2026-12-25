// What is chosen under the scissors, in the address (`s=`: src/model.js, chosenWords and chosenOf): each feature of each surface comes back, and a cut as well, and the scissors with them. Until Fri 25 Dec 2026 a corner of a
// mirror had no word of its own, nor the mirror of a ball or the ends of a tube: a reload let go of them, and on ∗642 and its like the scissors were gone too. DESIGN_PRINCIPLES.md, 5; his ask of Sun 29 Nov 2026: "make sure that
// the URL encoded whatever I'm doing on the screen". (The page itself writes and reads such a link in test/address-page.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { canCutM, chosenOf, chosenWords, cutsOf, decode, doCut, doJoin, encode, featuresOf, piecesOf } from '../src/model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { build } from '../src/figure-layout.js';
import { PRINTS } from '../src/print-kinds.js';
import { FAMOUS } from '../src/famous-data.js';

const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: PRINTS, eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
const link = (sig) => '#k=' + sig.replace(/∗/g, '*').replace(/∞/g, 'i').replace(/×/g, 'x').replace(/•/g, '.');
function addressOf(m, sel, decomposing) {
  const viewOf = () => ({ orders: m.st.orders ?? [], pieces: piecesOf(m), cuts: cutsOf(m) });
  return '#' + fullAddress({ m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane', opensIn: () => 'plane', print: { kind: 'chain', theta: [] }, patZoom: 1, viewOffset: [0, 0], stageView: EYE, eye0: EYE, sel, mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing, playPath: null });
}
/** All that can be chosen on a surface, by names that are the same in the page that an address opens (that one numbers its cuts anew): a feature by its place in the row, a cut that was made by its own. */
function choices(m) {
  const row = featuresOf(m).map((x, i) => [`${x.name}, the feature ${i}`, x.end]);
  return new Map([...row, ...cutsOf(m).filter((c) => c.o === undefined && c.mir === undefined && c.crown === undefined && c.cross === undefined && c.arc === undefined && c.halfFunnel === undefined).map((c, i) => [`the cut ${i}`, { c: c.id }])]);
}
const nameOf = (m, end) => [...choices(m)].find(([, e]) => JSON.stringify(e) === JSON.stringify(end))?.[0];

// (the catalogue, and of what can be typed the kinds that it has not: mirrors of every sort beside one another, funnels, half-funnels, tubes, the widest rows there are)
const TYPED = ['3∗3∗3', '2∗2∗2', '∗2∗3', '∗∗∗', '∗3∗4∗5', 'o∗2', 'o22∗3', 'oo∗642', 'f∗2', '2f∗3', 'fff', 'ff', 'f∗', 'f×', 'f3∗4', '∗∞∞∞', '3∗∞', '∗33×', '∗∞∞×', '∗∞3∗', 'f∗∞2', 'o∗∞2', '∗23|∗', '∗|∗|∗', '2×', '7×', '∗77', '∗22(12)', '2∗(12)', '∗5•', '7•', '∗•', '∗7', '∗37', '∗2∞', '7', '37', '2∞', '22×', '∗×', '∗∗', '∞∗', '∗22∞', 'o××', '2.2.10',
  '2'.repeat(24), 'o'.repeat(12), '×'.repeat(24), 'f'.repeat(24), '∗' + '2'.repeat(12) + '∗' + '3'.repeat(12), '3∗' + '2'.repeat(16), '∗' + '2'.repeat(16) + '|∗'.repeat(15)];   // (the last has 32, as many as a name can give: a place is one digit, of 36)
const SIGS = [...new Set([...FAMOUS.entries.map((x) => x.sig), ...TYPED])];

test('what is chosen comes back in the page that the address opens, one or two of whatever a surface has, and the scissors with it', () => {
  let one = 0, two = 0, places = 0;
  for (const sig of SIGS) {
    const m = decode(link(sig));
    assert.ok(m, `${sig} is read`);
    const all = [...choices(m)], again = decode('#' + encode(m));
    for (const [name, end] of all) {
      const words = addressOf(m, [end], true), look = lookOf(words, decode(words), OPTS);
      assert.match(words, /&s=[A-Za-z0-9.]+(&|$)/, `${sig}, ${name}: ${words}`);
      assert.deepEqual(chosenOf(again, look.s).map((e) => nameOf(again, e)), [name], `${sig}: ${words}`);
      assert.equal(look.dec, true, `${sig}, ${name}: the scissors are on, by ${words}`);
      one++; if (look.s[0] === '.') places++;
    }
    for (const [a, x] of all) for (const [b, y] of all) if (a !== b) { two++; assert.deepEqual(chosenOf(again, chosenWords(m, [x, y])).map((e) => nameOf(again, e)), [a, b], `${sig}: ${chosenWords(m, [x, y])}`); }
  }
  assert.ok(one > 650 && two > 5000 && places > 200, `${one} by themselves, ${two} in pairs, ${places} by their place in the row`);
});

test('and so it does once a hand has cut the surface and joined it again, in a page that numbers the cuts anew', () => {
  let tried = 0, renamed = 0;
  for (const sig of ['3333', '22222', '2345', 'o33', 'oo', 'oxx', '33∗23', 'oo∗642', '∗∗∗', '3∗3∗3', 'ff∗2', 'o∞∞', '222222', '×××2']) {
    const m = decode(link(sig));
    for (let k = 0; k < 6; k++) {
      const all = [...choices(m)], pairs = all.flatMap(([, x], i) => all.slice(i + 1).map(([, y]) => [x, y])).filter(([x, y]) => canCutM(m, x, y).ok);
      const made = cutsOf(m).filter((c) => c.o === undefined && c.mir === undefined && c.crown === undefined && c.cross === undefined);
      if (pairs.length && (k < 2 || k % 2)) { try { doCut(m, ...pairs[(7 * k + 3) % pairs.length]); } catch { continue; } } else if (made.length) doJoin(m, made[0].id); else continue;
      const again = decode('#' + encode(m));
      if (Object.keys(again.st.cuts).join() !== Object.keys(m.st.cuts).join()) renamed++;
      for (const [name, end] of choices(m)) {
        const words = addressOf(m, [end], true), look = lookOf(words, again, OPTS);
        assert.deepEqual(chosenOf(again, look.s).map((e) => nameOf(again, e)), [name], `${sig}, step ${k}: ${words}`);
        tried++;
      }
    }
  }
  assert.ok(tried > 250 && renamed > 40, `${tried} tried, ${renamed} pages whose cuts have other numbers`);
});

test('the letters that an address had before are read as they were, and a word that names nothing chooses nothing', () => {
  const ends = (sig, words) => chosenOf(decode(link(sig)), words);
  assert.deepEqual(ends('3333', '02'), [{ f: 0 }, { f: 2 }]);
  assert.deepEqual(ends('3333', '012'), [{ f: 1 }, { f: 2 }], 'two at the most, the last ones');
  assert.deepEqual(ends('oo', 'aA'), [{ c: 1, s: 0 }, { c: 1, s: 1 }]);
  assert.deepEqual(ends('∗642', 'x'), []);
  for (const words of ['', '.', '..', '.z', '.-', 'zz', '9', '.9.8', '%', 'é']) assert.deepEqual(ends('3333', words), [], words);
  for (const [sig, words] of [['∗532', 'a'], ['∗2222', 'x'], ['∗642', '']]) assert.deepEqual(ends(sig, words), [], `${sig} with s=${words}, as links had it for any of its corners`);
});
