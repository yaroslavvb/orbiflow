// The place Reload goes to, in the address (`at=`): page-address.js, centreAtToken and centreAtOf.
// His note of Fri 18 Dec 2026, 09:37 (n-1218-093718): "it should remember it, so clicking the center again should
// center at the same point." A kept place is a piece of state, so a link reopens it (DESIGN_PRINCIPLES.md, 5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { centreAtToken, centreAtOf } from '../src/page-address.js';
import { makeModel } from '../src/model.js';
import { namedPlaces } from '../src/gen-names.js';
import { CARDS } from '../src/cards.js';

test('n-1218-093718: every named place of every catalogue surface has a word in the address that reads back as its id', () => {
  const sigs = [...new Set([...Object.values(CARDS).map((c) => c.sig), '*642', '2222', '3333', 'o', 'oo', '**', '*×', '22f', '2i', '*23i', 'ff', '∞∞', '5.', 'o33'])];
  let places = 0, surfaces = 0;
  for (const sig of sigs) {
    let m;
    try { m = makeModel(sig); } catch { continue; }
    if (!m || m.kind === 'B') continue;
    surfaces++;
    for (const pl of namedPlaces(m)) {
      const word = centreAtToken(pl.id);
      assert.match(word, /^[a-z0-9]+$/, `${sig} ${pl.label}: its word needs no escape in an address (id ${pl.id})`);
      assert.equal(centreAtOf(word), pl.id, `${sig} ${pl.label}`);
      places++;
    }
  }
  assert.ok(surfaces > 20 && places > 60, `swept ${surfaces} surfaces, ${places} places`);
});

test('n-1218-093718: no place, and a word that names none, are none', () => {
  assert.equal(centreAtToken(null), '');
  assert.equal(centreAtToken('origin'), '');
  for (const bad of [null, '', 'x1', 'k', 'k1-', 'c1+', 'f0;drop', 'k1&play=1', 'c1pp']) assert.equal(centreAtOf(bad), null, String(bad));
  assert.equal(centreAtOf('c1p'), 'c1+');
  assert.equal(centreAtOf('c12m'), 'c12-');
});
