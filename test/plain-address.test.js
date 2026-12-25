// Plain in the address (`coat=plane`): a surface that he has cut and looks at in Plain comes back in Plain (src/page-address.js, lookOf). Where the cut is another than the surface opens with, its shape is
// made after the address is read (src/page-body.js), and until Thu 24 Dec 2026 the page asked for it before: 333∗ and oo came back in their print.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lookOf } from '../src/page-address.js';
import { decode, doCut, encode, makeModel, setLen } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { PRINTS } from '../src/print-kinds.js';
import { printedShape } from '../src/printed-shapes.js';

const opts = { prints: PRINTS, eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };

test('a surface that was cut comes back in Plain, whichever two ends it was cut about', () => {
  let bare = 0;
  for (const [sig, a, b] of [['333*', { c: 1 }, { f: 0 }], ['oo', { c: 1, s: 0 }, { c: 2, s: 0 }], ['o33', { f: 0 }, { f: 1 }], ['2222', { f: 0 }, { f: 1 }], ['3333', { f: 1 }, { f: 2 }], ['oxx', { c: 2 }, { c: 3 }], ['234567', { f: 0 }, { f: 3 }]]) {
    const m = makeModel(parseSignature(sig));
    doCut(m, a, b); if (m.kind === 'H') setLen(m, Object.keys(m.st.cuts).at(-1), 3);
    const words = encode(m), again = decode(words);
    if (!printedShape(again)) bare++;
    assert.equal(lookOf(`#${words}&print=chain&coat=plane&tab=surface`, again, opts).unpainted, true, `${sig}: ${words}`);
    assert.equal(lookOf(`#${words}&print=chain&tab=surface`, again, opts).unpainted, false, `${sig} in its print`);
  }
  assert.ok(bare >= 2, 'some of them have no shape yet as the address is read');
});
