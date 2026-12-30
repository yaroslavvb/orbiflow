// The generators of a surface that was cut, and slid: the page that its link opens lists the ones that the page that made the link did, in another browser too. The link says every Length and Twist to its last digit where "Time + Color" is on
// (page-url.test.js), so the shape is the same; but the sines of the other browser are not. Until Tue 29 Dec 2026 it listed others on 27 of 60 shapes of `ooo` and on 39 of 60 of `oooo`, and the link had other colors there, or none. (gens-lists.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, decode, doCut, encode, makeModel, parseSignature, piecesOf, rangeOf, refresh, setLen, setTw } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcRelations } from '../src/tc-kernel.js';
import { rng } from './support.js';
import { alike, elsewhere, listOf, told } from './_tc-lists.js';

/** Up to three cuts about ends by lot, and before one time in three and behind one in two every Length anywhere that its slider goes, and any Twist. How many cuts there were. */
function cutByLot(m, lot) {
  const slide = () => { const { lo, hi } = rangeOf(m); for (const { id } of cutsOf(m)) { if (lot() < 0.7) setLen(m, id, lo * (hi / lo) ** lot(), true); if (lot() < 0.6) setTw(m, id, lot() - 0.5, true); } refresh(m); };
  let cuts = 0;
  if (lot() < 0.33) slide();
  for (let k = 0; k < 3; k++) {
    const pairs = piecesOf(m).filter(({ ends }) => ends.length > 3).flatMap(({ ends }) => ends.flatMap((a, i) => ends.slice(i + 1).map((b) => [a, b]))), [a, b] = pairs[Math.floor(pairs.length * lot())] || [];
    try { doCut(m, a, b); cuts++; } catch { continue; }   // (there is none round those two)
    if (lot() < 0.5) slide();
  }
  return cuts;
}

test('after up to three cuts, with the sliders anywhere, the page of a link lists the generators that the page did which made it, in a browser with other last digits', () => {
  const other = [];
  let asked = 0;
  for (const sig of ['ooo', 'oo', 'oooo', 'o2222', 'oox', 'oo2', 'o222', 'o2x', 'o3*', 'o**', '3333', '333*', '2222*', '33*3*', '222x']) for (let k = 0; k < 12; k++) {
    const m = makeModel(sig), lot = rng(1000 * k + 7 * sig.length + sig.charCodeAt(0));
    if (!cutByLot(m, lot)) continue;
    const words = encode(m, true), here = listOf(m), there = elsewhere(k + 1, () => listOf(decode(words)), 2);
    asked++;
    if (!alike(here, there)) other.push(`${words}: ${told(here)}; there ${told(there)}`);
    if (!tcRelations(baseFluidDomain(m)).whole) other.push(`${words}: not whole`);
  }
  assert.deepEqual(other, []);
  assert.ok(asked > 165, `${asked} shapes`);
});

test('and so it does where no cut was made and some of the surface\'s own are as long as a slider makes them', () => {
  // (the page tells such a surface as it opens by another way than its link: tree.js, `asOpened`)
  const other = [];
  for (const sig of ['2222222222222', '3333333333333', 'o22222222', '222222222222*', '3333333333x', 'oo222222222', '2345672345672', 'xxxxxxxx', 'iiiiiiiiii', 'ffffffff', 'ooooooo']) {
    const m = makeModel(parseSignature(sig)), words = encode(m, true), here = listOf(m);
    for (const there of [listOf(decode(words)), elsewhere(5, () => listOf(decode(words)), 2)]) if (!alike(here, there)) other.push(`${sig}: ${told(here)}; there ${told(there)}`);
  }
  assert.deepEqual(other, []);
});
