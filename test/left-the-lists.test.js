// ∗238c, the octagon kaleidoscope whose three colours its mirrors swap, is in no list any more, and a link to it goes on opening. His note of Mon 28 Dec 2026, 14:33 (n-1228-143336): "I can get rid of the Star238C. This is, an old
// group which is deprecated by the coloring functionality".
//
// The class is every list that leads a visitor to a surface, and every surface in them that would be another one with a coloring: those are made under "Time + Color" now, on the surface itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMOUS } from '../src/famous-data.js';
import { BOARDS, peekOf, traysOf } from '../src/famous-trays.js';
import { CATALOG_TABS, famousTree } from '../src/famous.js';
import { CARDS } from '../src/cards-data.js';
import { cardFor, readingOf } from '../src/cards.js';
import { PLAY_CACHE } from '../src/play-cache-data.js';
import { keyOfSig } from '../src/describe.js';
import { parseSignature, sigTextOf } from '../src/signature.js';
import { decode, encode, sigText } from '../src/model.js';
import { named } from '../src/page-address.js';
import { catalogAxis } from '../src/uhp-axis.js';
import { defaultUhpAngle } from '../src/chart.js';
import { catalog } from '../mini/catalog.js';

const OLD = '*238c', isOld = (sig) => !!parseSignature(String(sig)).colorSym;
const read = (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; };

test('no list of the page has a surface that is another one with a coloring: the catalogue, its bags and trays, its three tabs, the cards and what they lead to', () => {
  assert.ok(isOld(OLD) && isOld('∗238c') && !isOld('*238'), 'what is looked for');
  const lists = {
    'the catalogue': FAMOUS.entries.map((e) => e.ascii),
    'the bags': famousTree(read).cats.flatMap((c) => [...peekOf(c), ...traysOf(c).flatMap((t) => t.lines.flat())]).filter(Boolean).map((e) => e.ascii ?? e.sig),
    'the cards': Object.values(CARDS).filter((c) => c.ascii).map((c) => c.ascii),
  };
  for (const [name, list] of Object.entries(lists)) { assert.ok(list.length > 100, `${name}: ${list.length}`); assert.deepEqual(list.filter(isOld), [], name); }
  // (one surface, one key: none is there twice, with colours or without)
  const seen = new Map();
  for (const e of FAMOUS.entries) { const k = keyOfSig(parseSignature(e.ascii)); assert.ok(!seen.has(k), `${e.sig} is ${seen.get(k)}`); seen.set(k, e.sig); }
});

test('what a list names is there: each key of a tray and of a tab, and each relative that a card leads to', () => {
  const ids = new Set(FAMOUS.entries.map((e) => e.id));
  // (a place on a tray whose surface has gone was left empty without a word, and the row under it stood as if one were there)
  const boards = [...Object.values(BOARDS), ...CATALOG_TABS.map((t) => t.trays)].flat(), keys = boards.flatMap((t) => t.lines.flat()).filter(Boolean);
  assert.ok(keys.length > 130, `${keys.length} places`);
  assert.deepEqual(keys.filter((id) => !ids.has(id)), []);
  assert.deepEqual(Object.entries(CARDS).flatMap(([id, c]) => c.kin.filter((k) => !CARDS[k.id]).map((k) => `${id}: ${k.id}`)), []);
});

test('on the tray of the octagons each group with a mirror stands over its own turns, with no place left empty', () => {
  const tray = traysOf(famousTree(read).cats.find((c) => c.id === 'hyperbolic-triangles')).find((t) => t.id === 'octagons');
  assert.deepEqual(tray.lines.map((l) => l.map((e) => e?.sig ?? null)), [['∗238', '∗248', '∗288'], ['238', '248', '288']]);
});

test('a link to it opens it as before, however it is written, and the page writes the same link', () => {
  for (const hash of ['#k=*238c&print=jets', '#k=∗238c', '#*238c', '#k=s238c&print=pebbles&marks=1', '#k=*238c&print=scrolls']) {
    const m = decode(named(hash));
    assert.equal(sigText(m), OLD, hash);
    assert.deepEqual([m.st.colorSym, m.st.colorPerm], ['star238c', [0, 1, 2]], hash);
    assert.match(encode(m), /^k=\*238c&/);
  }
  // (its card is that of the triangle, and the letter is told beside the others)
  const sig = parseSignature(OLD);
  assert.deepEqual(cardFor(sig), { id: 'star-238', own: true });
  assert.equal(readingOf(sig).at(-1).sym, 'c');
});

test('and it moves as before: its line for Play is made ahead, and its half-plane goes along that without end', () => {
  // (what a build makes ahead is no list that anybody sees. For an evening it had left that too: a pinch in the half-plane of an old link then made the picture larger where it stood, and outward did nothing. That it goes on both ways
  //  and opens again on its line is test/uhp-axis.test.js's)
  const m = decode(named('#k=*238c&chart=uhp')), plain = decode(named('#k=*238&chart=uhp'));
  assert.deepEqual(PLAY_CACHE[encode(m)], PLAY_CACHE[encode(plain)], 'the lines of the triangle, which its colours do not move');
  assert.ok(catalogAxis(m, defaultUhpAngle(m))?.line.len > 0);
});

test('and Orbiflow Mini, whose list is its own, has none either', () => {
  assert.ok(catalog.includes('∗238') || catalog.includes('*238'), catalog.slice(0, 8).join(' '));
  assert.deepEqual(catalog.filter((sig) => /238c/.test(sig)), []);
});
