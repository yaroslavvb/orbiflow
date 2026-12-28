// "Time + Color" on a hyperbolic surface, in the address: which copy of the pattern a view stands on (`copy=`: tc-kernel.js, tcCopyWord). The page tells a view from whatever tile its middle is on, and the
// copies are counted from there: until Fri 25 Dec 2026 a link made after a drag had the first copy where another one was, and all of the picture came in other colours. DESIGN_PRINCIPLES.md, 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOT_NEAR, cutsOf, decode, piecesOf, rootAt, settle, shift } from '../src/model.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { baseFluidDomain, picToPieceRaw, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcCopyWord, tcLocate, tcStandOn, tcStanding, tcViewInto } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet, tcSetLiveTest } from '../src/tc-store.js';
import { valKey } from '../src/tc-group.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { build } from '../src/figure-layout.js';
import { apart, drag as stroke, openSheet } from './_open-hand-helpers.js';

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
      assert.equal(tcCopyWord(tcStanding(m.st), null), wordOf(m), `${sig}, ${k}: as long as the piece of another print is still to be made, the plan of the one before says it`);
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
  // (the page says so of every link that has an assignment, whether it names a copy or not: `opened`, above, is that line. And what each jet has: test/jets-keep.test.js)
  assert.match(fs.readFileSync(new URL('../src/page-load.js', import.meta.url), 'utf8'), /if \(a\) \{ tcSet\(\{ \.\.\.a, sig: tcSigOf\(page\.view\.m\) \}\); if \(!copyStands\) tcStandOn\(page\.view\.m\.st, look\.copy\); tcEachAsked\(look\.each\); \}/);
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

// ---- while a hand has slid what Unfold has laid open (src/page-open-hand.js): the address has the view of before the hand, and so the copy that that stands on

test('an assignment put on or taken off under a hand: the copy of the tile that lies open is the one that would with no hand, and nothing leaps as the picture comes home', (t) => {
  // (the hand's part went on from the copy of before: that became another one in the last picture of its way home, 270 px off on 442 and 390 on 532, and in the page of a link at once. Found Fri 25 Dec 2026)
  t.after(tcClear);
  const LAW = { 442: 'c2.1.0', '*2222': 'c2.1.0.1.0', 532: 'c2.1.0', '*33': 'c2.1.0', '*642': 'c2.0.0.1', o3: 'c3.1.0', '*2223': 'c2.1.0.1.0', '**': 'c2.1.0', '3333': 'c3.1.1.1' };
  for (const [sig, law] of Object.entries(LAW)) for (const on of [true, false]) {
    const says = `${sig}, ${on ? 'put on' : 'taken off'}`, set = (m, is) => { tcClear(); if (is) tcSet({ ...tcParse(law), sig: tcSigOf(m) }); };
    // (the strip as he has it a repeat and a half along, or its own copy is the nearest)
    const page = (hand) => { const S = openSheet(sig, { tile: 0.24, kind: 'scrolls', ready: (m) => { set(m, !on); if (sig === '**') m.st.view = mul([1, 0, 2.6, 0, 1, 0.2, 0, 0, 1], m.st.view); } }); if (hand) { stroke(S, [580, 500], [700, 460])(); S.frames(80); } set(S.m, on); S.wake(); S.frames(4); return S; };
    const N = page(false), S = page(true), { goes } = N.told.shape;
    S.told.shape.goes.forEach((v, i) => assert.ok(Math.abs(v - goes[i]) < 1e-6 * (1 + Math.abs(v)), `${says}: ${S.told.shape.goes}, and with no hand ${goes}`));
    S.parts.openHand.comeBack();
    const steps = []; for (let last = S.at([0, 0, 1]); S.print.hand && steps.length < 80;) { S.frames(); const now = S.at([0, 0, 1]); steps.push(apart(now, last)); last = now; }
    S.frames(3);
    assert.ok(steps.length > 10 && steps.at(-1) < 4 && Math.max(...steps) < 25, `${says}: ${steps.map((v) => v.toFixed(0)).join(' ')}`); assert.ok(apart(S.at([0, 0, 1]), N.at([0, 0, 1])) < 1e-3, `${says}: and it is home`);
  }
});

test('an assignment that the page keeps for another print changes nothing of what lies open: no address says it', (t) => {
  // (the strip of ∗∗ was rolled out on its own copy in the Quotient, wherever he had slid that before, and in the page of a link on the nearest one)
  t.after(() => { tcClear(); tcSetLiveTest(null); });
  const goes = (sig, law) => { const S = openSheet(sig, { tile: 0.24, kind: 'quotient', ready: (m) => { tcClear(); tcSetLiveTest(() => false); if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) }); if (m.kind === 'E') m.st.view = mul([1, 0, 2.6, 0, 1, 0.2, 0, 0, 1], m.st.view); else for (let k = 0; k < 3; k++) drag(m, 2.1 * k + 0.4, 1.9); } }); stroke(S, [580, 500], [700, 460])(); S.frames(40); return S.told.shape.goes; };
  for (const [sig, law] of [['**', 'c2.1.0'], ['442', 'c2.1.0'], ['3333', 'c3.1.1.1'], ['oo', 'c2.1.0.0.0']]) { const none = goes(sig, ''); goes(sig, law).forEach((v, i) => assert.ok(Math.abs(v - none[i]) < 1e-6 * (1 + Math.abs(v)), `${sig}: the tile goes to ${v}, and with none to ${none[i]}`)); }
});

const LAWS = [['3333', 'c3.1.1.1'], ['3333', 'c3.0.1.2'], ['o3', 'c3.1.0'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['23∞', 'c3.1.0_t2.0.1']];
/** The painter of a print looks by the view, as for each of its pictures (print-canvas.js, pieceFrames), with a plan of its own: another print has another. */
const painter = (m) => { const tc = planOf(m); return () => Array.from({ length: 60 }, (_, k) => valKey(tc.vals[tcLocate(tc, apply(mul(tcViewInto(tc, picToPieceRaw(m, tc.base), m.st), mul(rot(2.4 * k), tx(0.04 * k + 0.02))), [0, 0, 1])).vi])).join(' '); };
/** A surface in the Scrolls that he has dragged `far` times in the Pattern, and then `strokes` times as it lay open. */
function slidOpen(sig, law, { far = 3, strokes = 3, tile = 0.4 } = {}) {
  let look = null;
  const S = openSheet(sig, { tile, kind: 'scrolls', ready: (m) => { tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) }); look = painter(m); look(); for (let k = 0; k < far; k++) drag(m, 2.1 * k + 0.4, 1.9); look(); } });
  for (let k = 0; k < strokes; k++) { stroke(S, [500, 480], [760, k % 2 ? 560 : 440], { moves: 10, stay: 4 })(); S.frames(40); look(); }
  assert.ok(S.print.hand, sig);
  return Object.assign(S, { look });
}
// (how 2222 was told before a cut is kept in the same place, and a hand changes nothing of it: dropped where the end of Unfold came before the picture was home, it had the next cut change all colours. The reader of that mend, Sat 26 Dec 2026)
test('2222 under a hand: how it was told before a cut stays, whether the picture comes home or the end of Unfold comes first, and the address says it all the while', (t) => {
  t.after(tcClear);
  const word = '-1_0_0_-1_0_1', saidOf = (list) => tcCopyWord(list, null);
  for (const ended of [false, true]) {
    const S = openSheet('2222', { tile: 0.4, kind: 'scrolls', ready: (m) => { tcClear(); tcSet({ ...tcParse('c2.0.1.1'), sig: tcSigOf(m) }); tcStandOn(m.st, word); } }), { m } = S;
    assert.equal(saidOf(tcStanding(m.st)), word);
    stroke(S, [500, 480], [760, 440], { moves: 10, stay: 4 })(); S.frames(40);
    assert.ok(S.print.hand); assert.equal(saidOf(S.parts.openHand.part().stood), word, 'under the hand');
    if (ended) { S.parts.openHand.comeBack(); S.frames(6); S.toEnd(); S.frames(4); } else goHome(S);
    assert.equal(S.print.hand, null); assert.equal(saidOf(tcStanding(m.st)), word, ended ? 'at the end' : 'home');
  }
});
const goHome = (S) => { S.parts.openHand.comeBack(); for (let k = 0; S.print.hand && k < 90; k++) S.frames(); assert.equal(S.print.hand, null); };

test('another print under the hand and back, and another chart and back, leave each place in its colours', (t) => {
  // (the page told what the print has lie open from the Pattern as it stood before the hand, and stood that there for a moment. The copies were counted on by it as though it were the same picture: far out all of 3333 had
  // other colours after the Clocks and back. Found Fri 25 Dec 2026)
  t.after(tcClear);
  for (const [sig, law] of LAWS) for (const far of [0, 3]) {
    const S = slidOpen(sig, law, { far }), was = S.look(), says = `${sig}, ${law}, ${far}`;
    for (const kind of ['clocks', 'scrolls']) { S.page.print.kind = kind; S.parts.print.syncTorus(true, true, true); S.frames(3); assert.equal(S.look(), was, `${says}: the print ${kind}`); }
    const p = S.at([0, 0, 1]);
    for (const chart of ['band', 'disc', 'uhp', 'disc']) { S.parts.charts.setChart(chart); S.frames(3); if (apart(S.at([0, 0, 1]), p) < 1e-6) assert.equal(S.look(), was, `${says}: the chart ${chart}`); }
  }
});

test('the address has the copy that the view of before the hand stands on, by the print and the assignment that he has now', (t) => {
  // (it was kept from the hand's first touch, and knew nothing of the plan that another print makes, nor of another assignment: the word was gone, and the link had other colours. Found Fri 25 Dec 2026)
  t.after(tcClear);
  const said = new Set();
  const OTHER = { 3333: 'c3.0.2.1', o3: 'c3.0.1', '*642': 'c2.0.0.1', '23∞': 'c3.1.0' };
  for (const [sig, law] of LAWS) for (const then of ['', law, OTHER[sig]]) for (const ended of [false, true]) {
    const S = slidOpen(sig, law), { m } = S, says = `${sig}, ${law}, then ${then || 'nothing'}`;
    // another print, or another assignment, comes while it is slid, and looks by the view as that stands
    if (then) { if (then !== law) { tcClear(); tcSet({ ...tcParse(then), sig: tcSigOf(m) }); } S.look = painter(m); S.look(); }
    const { tc } = [...tcStanding(m.st).values()].at(-1), word = tcCopyWord(S.parts.openHand.part().stood, tc);
    said.add(word);
    // home again, or at the end of Unfold before the picture has come home, the Pattern stands as it did, and says so
    if (ended) { S.parts.openHand.comeBack(); S.frames(6); S.toEnd(); S.frames(4); } else goHome(S);
    assert.equal(tcCopyWord(tcStanding(m.st), tc), word, `${says}: ${ended ? 'at the end' : 'home'}`);
  }
  assert.ok(said.size > 2, `${[...said]}`);
});
