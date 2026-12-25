// "Time + Color" on a hyperbolic surface, in the address: which copy of the pattern a view stands on (`copy=`: tc-kernel.js, tcCopyWord). The page tells a view from whatever tile its middle is on, and the
// copies are counted from there: until Fri 25 Dec 2026 a link made after a drag had the first copy where another one was, and all of the picture came in other colours. DESIGN_PRINCIPLES.md, 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOT_NEAR, cutsOf, decode, piecesOf, rootAt, settle, shift } from '../src/model.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { baseFluidDomain, picToPieceRaw, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcCopyWord, tcLocate, tcStandOn, tcStanding, tcViewInto } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { valKey } from '../src/tc-group.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { build } from '../src/figure-layout.js';

tcSetRetryMs(0);
const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: ['scrolls'], eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
function addressOf(m, tc, more = {}) {
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  return fullAddress({ m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', print: { kind: 'scrolls', theta: [] }, tc, patZoom: 1, viewOffset: [0, 0], stageView: EYE, eye0: EYE, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, playPath: null, ...more });
}
const planOf = (m) => tcPlanOn(m, baseFluidDomain(m)).tc, wordOf = (m) => tcCopyWord(tcStanding(m.st), planOf(m));
/** On which copy each of sixty places of the picture lies, by its value. */
function look(m) { const tc = planOf(m), T = tcViewInto(tc, picToPieceRaw(m, tc.base), m.st); return Array.from({ length: 60 }, (_, k) => valKey(tc.vals[tcLocate(tc, apply(mul(T, mul(rot(2.4 * k), tx(0.04 * k + 0.02))), [0, 0, 1])).vi])).join(' '); }
const drag = (m, a, d) => { for (let k = 0; k < 6; k++) { shift(m, mul(mul(rot(a), tx(d / 6)), rot(-a))); if (!(rootAt(m)[2] < ROOT_NEAR)) settle(m); } };
/** As src/page-load.js opens it. */
function opened(words) { const m = decode(words); tcStandOn(m.st, lookOf('#' + words, m, OPTS).copy); return m; }

test('a link made after a drag has each place on the copy that it was on', (t) => {
  t.after(tcClear);
  for (const [sig, law] of [['3333', 'c3.1.1.1'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['o3', 'c3.1.0'], ['23∞', 'c3.1.0_t2.0.1'], ['*2223', 'g1_t6.0.0.3']]) {
    const m = decode('k=' + sig), said = new Set();
    tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    look(m);
    assert.doesNotMatch(addressOf(m, law, { copy: wordOf(m) }), /copy=/, `${sig}: as it opens there is nothing to say`);
    for (let k = 0; k < 10; k++) {
      drag(m, 2.1 * k, 1.9);
      const was = look(m), words = addressOf(m, law, { copy: wordOf(m) });
      said.add(wordOf(m));
      tcSet({ ...tcParse(law), sig: tcSigOf(m) });                              // (another page: a plan of its own)
      const again = opened(words);
      assert.equal(look(again), was, `${sig}, ${k}: ${words}`);
      assert.equal(addressOf(again, law, { copy: wordOf(again) }), words, 'and the same words again');
      // (this one goes on with the plan that the other has made)
      tcStandOn(m.st, wordOf(again) || '0'); look(m);
    }
    assert.ok(said.size >= 2, `${sig}: ${[...said]}`);
  }
});

test('a link that opens with Play on, and is told from other tiles before anybody has looked, has each place on its copy too', (t) => {
  t.after(tcClear);
  let away = 0;
  for (const [sig, law] of [['3333', 'c3.0.1.2'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['o3', 'c3.1.0']]) for (let k = 0; k < 6; k++) {
    const m = decode('k=' + sig);
    tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    look(m); drag(m, 1.3 * k, 2.6); look(m);
    const words = addressOf(m, law, { copy: wordOf(m) }), looked = opened(words), late = opened(words);
    look(looked);
    for (const q of [looked, late]) for (let i = 0; i < 3; i++) drag(q, 0.9 * k + i, 2.1);
    const word = tcCopyWord(tcStanding(late.st), null);
    assert.equal(look(late), look(looked), `${sig}, ${k}: ${words}`);
    if (word === '' && wordOf(late)) away++;
  }
  assert.ok(away > 5, `${away} of 18 stood on a copy that nobody could have named before a plan had looked`);
  // (under a print without colours nobody ever looks, and what is kept for the first who does has an end: Play goes on for hours)
  const m = opened('k=3333');
  for (let i = 0; i < 90; i++) drag(m, 0.3 * i, 2.1);
  assert.ok(tcStanding(m.st) === null, 'nothing is kept any more');
  // (the page says so of every link that has an assignment, whether it names a copy or not: `opened`, above, is that line)
  assert.match(fs.readFileSync(new URL('../src/page-load.js', import.meta.url), 'utf8'), /if \(a\) \{ tcSet\(\{ \.\.\.a, sig: tcSigOf\(page\.view\.m\) \}\); tcStandOn\(page\.view\.m\.st, look\.copy\); \}/);
});

test('a flat surface and a round one have no copy to name, whatever assignments come one after the other', (t) => {
  t.after(tcClear);
  for (const [sig, ...laws] of [['442', 'c2.1.0', 'c4.1.1', 't2.0.1'], ['332', 'c3.1.2', 't3.1.2'], ['22i', 'c2.1.0', 't2.0.1']]) {
    const m = opened('k=' + sig);
    for (const law of laws) { tcSet({ ...tcParse(law), sig: tcSigOf(m) }); assert.equal(tcCopyWord(tcStanding(m.st), planOf(m)), '', `${sig} under ${law}`); }
  }
});

test('words that name no copy leave the view on the first', (t) => {
  t.after(tcClear);
  for (const word of ['', '1', '_1', '1.2.0', '1.2.0|1', '9.1_0', '1.2.0_100', '1.2.0_1x', '__', '1.2.0_0&play=1']) assert.equal(lookOf(`#k=3333&copy=${encodeURIComponent(word)}`, decode('k=3333'), OPTS).copy, '', word);
  const law = 'c3.0.1.2', m = decode('k=3333');
  tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const first = look(m), other = decode('k=3333');
  tcStandOn(other.st, '2.1.0_0');                                               // (no copy of 3333 under this assignment)
  assert.equal(look(other), first);
  tcStandOn(other.st, '1.2.0_0');
  assert.equal(tcCopyWord(tcStanding(other.st), null), '1.2.0_0', 'and it is said again before anybody has looked by it');
  assert.notEqual(look(other), first);
});
