// The row of a surface's features under the scissors (src/page-cards.js, buildFeats). A tap points a feature out, in both pictures and in the row (since Sun 29 Nov 2026), so the chip that was pressed is lit, and no other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMOUS } from '../src/famous-data.js';
import { featuresOf, makeModel, parseSignature } from '../src/model.js';
import { createPageCards } from '../src/page-cards.js';
import { swapGlobals } from './_dom.js';

/** What the cards of the cuts are made of, which stand beside the row: it takes whatever is done to it. */
const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.iterator ? function* () { yield any; yield any; } : k === Symbol.toPrimitive ? () => '' : any), set: () => true, apply: () => any });
/** A chip of the row, with what it says of itself and what it hears. */
function chip() {
  const said = {}, heard = {};
  return { dataset: {}, style: {}, setAttribute: (k, v) => { said[k] = v; }, getAttribute: (k) => said[k], addEventListener: (k, f) => { heard[k] = f; }, press: () => heard.click() };
}
/** The row as the page builds it for a surface. */
function rowOf(sig) {
  const m = makeModel(parseSignature(sig)), feats = featuresOf(m).map((x, i) => ({ ...x, i })), chips = [], cut2 = {};
  const row = { set textContent(_) { chips.length = 0; }, appendChild: (b) => { if (b !== cut2) chips.push(b); }, querySelector: () => cut2, querySelectorAll: () => chips };
  const page = { view: { m, feats, featAt: new Map(feats.map((x) => [x.key, x])) }, choice: { sel: [] }, hand: {} };
  const cards = createPageCards({ page, dom: { $: (id) => (id === 'feats' ? row : any) }, parts: { places: {}, layout: { syncOpen() {} }, cuts: { promote: (end) => end, choose: (end) => { page.choice.sel = [end]; cards.syncCards(); } } } });
  cards.buildCards();
  return { feats, chips, lit: () => chips.filter((b) => b.getAttribute('aria-pressed') === 'true') };
}

test('a feature that is pressed in the row is lit there, and it alone: also the open end of a rosette and of a strip', () => {
  const dom = swapGlobals({ document: { createElement: (name) => (name === 'button' ? chip() : any), activeElement: null } });
  try {
    const names = [...new Set([...FAMOUS.entries.map((e) => e.ascii), '7.', '*7.', '.', '*.', 'ii', '*ii', '22i', '1', 'o23', 'f22', '2*33', '*|*|*'])];
    let ends = 0;
    for (const sig of names) {
      const { feats, chips, lit } = rowOf(sig);
      assert.deepEqual(chips.filter((b) => !b.dataset.cut).map((b) => b.textContent), feats.map((x) => x.name), sig);
      feats.forEach((x, i) => { chips[i].press(); assert.deepEqual(lit(), [chips[i]], `${sig}: ${x.name}`); });
      ends += feats.filter((x) => x.kind === 'end').length;
    }
    assert.ok(names.length > 115 && ends > 20, `${names.length} surfaces, ${ends} open ends`);
  } finally { dom.restore(); }
});
