// *238c in the address: the group of the triangle 2 3 8 with three colours that its mirrors permute. A view goes with colours there (tree.js, advanceStar238cPerm), for the page tells it from whatever tile the middle is
// on. An address said the view alone, and a link made after a drag opened in other colours (found Thu 24 Dec 2026, with the hand on the open tile: src/page-open-hand.js). DESIGN_PRINCIPLES.md, 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, decode, makeModel, piecesOf, refreshView, settle } from '../src/model.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { build } from '../src/figure-layout.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { foldPoint } from '../src/fluid-domain-fold.js';

const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: ['chain'], eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
function addressOf(m, more = {}) {
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  return fullAddress({ m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', print: { kind: 'chain', theta: [] }, patZoom: 1, viewOffset: [0, 0], stageView: EYE, eye0: EYE, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, playPath: null, ...more });
}
const opened = (words) => { const m = decode(words), { colorPerm } = lookOf('#' + words, m, OPTS); if (colorPerm) m.st.colorPerm = colorPerm; return m; };       // (src/page-load.js, load)
const slide = (m, M) => { m.st.view = mul(M, m.st.view); refreshView(m); settle(m); };
/** The colour that each of eighty places of the picture has. */
function inksOf(m) { const domain = baseFluidDomain(m), T = picToDomMatrix(m, domain); return Array.from({ length: 80 }, (_, k) => foldPoint(domain, apply(mul(T.M, mul(rot(2.4 * k), tx(0.04 * k + 0.011))), [0, 0, 1]), 48, T.colorPerm).colorId).join(''); }

test('a link made after a drag opens in the same colours', () => {
  const m = makeModel('*238c'), seen = new Set();
  assert.doesNotMatch(addressOf(m), /dp=/, 'as it opens there is nothing to say');
  for (let k = 0; k < 14; k++) {
    slide(m, mul(mul(rot(k), tx(0.9)), rot(0.3)));
    const words = addressOf(m), again = opened(words);
    seen.add(m.st.colorPerm.join(''));
    assert.equal(/&dp=/.test(words), m.st.colorPerm.join('') !== '012', words);
    assert.equal(inksOf(again), inksOf(m), `${k}: ${words}`);
    assert.equal(addressOf(again), words, 'and the same words again');
  }
  assert.ok(seen.size >= 4, `${seen.size} orders of the three`);
});

test('and one made while a hand has slid the open tile has those of before it, for the view is told from there', () => {
  const m = makeModel('*238c');
  for (let k = 0; m.st.colorPerm.join('') === '012'; k++) slide(m, mul(rot(k), tx(0.8)));
  const { view, root, colorPerm: perm } = m.st, before = addressOf(m), hand = { by: tx(2.4), view: view.slice(), root, perm: perm.slice(), zoom: 1, off: [0, 0], now: { zoom: 1, off: [0, 0] } }, was = inksOf(m);
  slide(m, hand.by);
  const words = addressOf(m, { hand, unfPos: 0.62 });
  assert.equal(new URLSearchParams(words).get('dp'), perm.join(''));
  assert.equal(new URLSearchParams(words).get('v'), new URLSearchParams(before).get('v'));
  assert.equal(inksOf(opened(words)), was);
});

test('what is no order of three colours is not taken, nor any of a surface that has none', () => {
  for (const dp of ['', '012345', '011', '333', 'abc', '01']) assert.equal(lookOf(`#k=*238c&dp=${dp}`, makeModel('*238c'), OPTS).colorPerm, null, dp);
  assert.deepEqual(lookOf('#k=*238c&dp=201', makeModel('*238c'), OPTS).colorPerm, [2, 0, 1]);
  for (const sig of ['3333', '442', '532', '23']) assert.equal(lookOf(`#k=${sig}&dp=201`, makeModel(sig), OPTS).colorPerm, null, sig);
});
