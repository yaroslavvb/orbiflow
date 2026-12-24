// What the card Time + Color says of a half on which nothing is on, and which counts it offers (tc-open.js: openingOf,
// plainHalf), against the solver: every surface of the catalogue, each set of its generators, the offsets in time and
// the colorings.
//
// Found on 532, Sat 12 Dec 2026: its group allows no offsets, and the card said "Each generator can play the picture
// later by a part of the period" over a row of counts that were all gray. Principle 0: the class is every surface; and
// his note of Fri 11 Dec 2026, 11:36: "if a period has no possible settings, gray it out".
import test from 'node:test';
import assert from 'node:assert/strict';

import { precoded } from '../tools/jets-list.mjs';
import { makeModel } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcGroup, tcGenSets, tcRows, tcCheck, TC_MAX_INDEX } from '../src/tc-kernel.js';
import { offsetsOpen, imageOf, permId, permIsId, permMul } from '../src/tc-group.js';
import { tcClear } from '../src/tc-store.js';
import { openingOf, plainHalf, tcKeyOff } from '../src/tc-ui.js';

const COLORS = [2, 3, 4, 5, 6, 7, 8], PARTS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];   // (the period is cut in twelve at most: tc-store.js)
// (surfaces that only a hand types: cone points whose orders share nothing, and some that share a 7, a 9 or an 11)
const TYPED = ['2.3.11', '2.5.7', '2.3.5.7', '3.7.7', '7.7.7', '3.4.7', '77', '9.', '22.3.5', '11.11.11', '(11).', '14.21.5'];

/** The surface `sig` as the card has it: null where the page has no fluid's piece of it, and so no Time + Color. */
function surface(sig) {
  tcClear();
  const m = makeModel(sig), base = m.kind === 'B' ? null : baseFluidDomain(m);
  if (!base || !tcGroup(base)) return null;
  const sets = tcGenSets(base), one = sets.some((s) => s.length < 2);
  return { sig, base, sets, at: sets.map((gens, s) => { const k = gens.length, rows = tcRows(base, s); return { s, k, rows, gens, open: openingOf(rows, k, one), had: new Map() }; }) };
}
const memo = new Map();
const all = (list) => list.map((sig) => { if (!memo.has(sig)) memo.set(sig, surface(sig)); return { sig, it: memo.get(sig) }; });
/** How many of the set's generators have an offset to take in `n` parts (or colors): what the solver itself lists. */
function takers(w, n) {
  // (with six generators or more the list of twelfths is long to make: an offset in twelfths and one in sixths are
  //  there or not there together, by the same halves and thirds)
  const c = n === 12 && w.k > 5 ? 6 : n;
  if (!w.had.has(c)) w.had.set(c, w.gens.filter((_, i) => offsetsOpen(w.rows, w.k, c, i).length > 1).length);
  return w.had.get(c);
}

/** Every permutation of n colours whose order divides p (any, if p is 0). */
function perms(n, p) {
  const out = [], go = (head, left) => {
    if (left.length) { left.forEach((x, i) => go(head.concat([x]), left.filter((_, j) => j !== i))); return; }
    let q = permId(n);
    for (let i = 0; i < p; i++) q = permMul(head, q);
    if (permIsId(q)) out.push(head);
  };
  go([], permId(n));
  return out;
}
/** The colorings of the surface in n colors other than the plain one, by trying every permutation for every generator; `first`, where given, stands for the first generator's. */
function* colorings(it, n, first = null) {
  const gens = it.sets[0], own = gens.map((g, i) => (first && !i ? [first] : perms(n, g.what.type === 'mirror' ? 2 : g.what.type === 'turn' ? g.what.order : 0))), im = [];
  const go = function* (i) {
    if (i === gens.length) { if (!im.every((x) => permIsId(x.p)) && tcCheck(it.base, 0, im, 1).ok) yield im.slice(); return; }
    for (const p of own[i]) { im[i] = { p, t: 0 }; yield* go(i + 1); }
  };
  yield* go(0);
}

test('the catalogue: the surfaces on which nothing can be set, the same ones for the offsets in time and for the colors', () => {
  const none = { time: [], color: [], piece: [], other: [] };
  for (const { sig, it } of all(precoded())) {
    if (!it) { none.piece.push(sig); continue; }
    const o = it.at[0].open;
    if (!o.part) none.time.push(sig);
    if (!o.turn) none.color.push(sig);
    if (o.parts.length > 7) none.other.push(sig + ' ' + o.part);
  }
  assert.deepEqual(none.time.sort(), ['.', '1', '237', '532'], 'no offset in time');
  assert.deepEqual(none.color.sort(), ['.', '1', '237', '532'], 'no coloring');
  assert.deepEqual(none.other, ['7. 7'], 'one surface whose offsets are in none of the parts the card lists: its own is listed with them');
  assert.deepEqual(none.piece.sort(), ['*7.', '*8.'], 'no piece for the fluid, and no Time + Color on the page');
});

test('the counts are those that the solver gives an offset, on every surface and in each set of its generators', () => {
  for (const { sig, it } of all(precoded().concat(TYPED))) {
    if (!it) continue;
    it.at.forEach((w) => {
      const o = w.open, what = `${sig}, set ${w.s}`;
      assert.deepEqual(o, it.at[0].open, `${what}: the sets of one group leave the same open`);
      if (o.part) {
        assert.ok(takers(w, o.part) > 0 && o.parts.includes(o.part), `${what}: ${o.part} parts have an offset`);
        assert.ok(o.parts.every((n) => n >= o.part || !takers(w, n)), `${what}: and no smaller count on offer has`);
      } else { assert.equal(o.parts.length, 0); for (const n of PARTS) assert.equal(takers(w, n), 0, `${what}: no offset in ${n} parts`); }
      assert.equal(o.turn, COLORS.find((n) => takers(w, n)) || 0, `${what}: the least colors that an offset turns`);
    });
  }
  assert.deepEqual(memo.get('(11).').at[0].open.parts, [2, 3, 4, 5, 6, 8, 11, 12], 'an eleventh of a turn: elevenths, with the parts the card lists');
  assert.equal(memo.get('(11).').at[0].open.turn, 0, 'and no coloring: the card has eight colors');
});

// His ask of Wed 23 Dec 2026, 12:40: "look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches". The key was told by the
// group's own generators and relations, in the task of the letter that was typed: 575 ms on oooo and 185 on ooo, in Node on the lab's Intel.
test('the bar\'s key is gray where the group leaves nothing open, on every surface, and asks no group for it', () => {
  const ENDS = ['2.3.i', '5.7.i', '2.3f', '7ff', '5.ii', '13.13.2', '26.39.5', 'ff', '3.5x', 'o2.3.5', '2.3.5*', 'x', '2.3.7*2'];   // (what no surface of the catalogue has: open ends beside orders that share nothing)
  let gray = 0;
  for (const { sig, it } of all(precoded().concat(TYPED, ENDS))) {
    if (!it) continue;
    const m = makeModel(sig), base = baseFluidDomain(m), o = it.at[0].open;
    if (m.st.colorSym) continue;                                                // (it has a coloring of its own, and says so)
    assert.equal(tcKeyOff(m, base), o.part || o.turn ? '' : 'No offsets here', sig);
    assert.equal(tcKeyOff(m, base, { still: true }), o.turn ? '' : 'No offsets here', `${sig}, in a print that stands still`);
    assert.equal(base._tcGroup, undefined, `${sig}: its group is not made for it`);
    if (!o.part) gray++;
  }
  assert.ok(gray > 4);
});

test('a count of colors is said to have no coloring where every permutation of every generator was tried and none fits', () => {
  const gray = new Map();
  for (const { sig, it } of all(precoded().concat(TYPED))) {
    if (!it || !it.sets[0].length) continue;
    const o = it.at[0].open;
    for (const n of o.empty) {
      assert.equal(colorings(it, n).next().done, true, `${sig} in ${n} colors: none`);
      gray.set(sig, (gray.get(sig) || []).concat([n]));
    }
    assert.ok(!o.turn || !o.empty.includes(o.turn), `${sig}: the count that an offset turns is open`);
  }
  for (const [sig, want] of [['333', [2]], ['3333', [2]], ['3.', [2]], ['5.', [2, 3, 4]], ['552', [2, 3, 4]], ['7.', [2, 3, 4, 5, 6]], ['77', [2, 3, 4, 5, 6]], ['*632', undefined], ['532', [2, 3, 4]], ['237', [2, 3, 4]]]) assert.deepEqual(gray.get(sig), want, sig);
  // (five colors can be permuted on 14.21.5, as on 532, and the least that an offset turns is seven: the card does not
  //  say that five have no coloring)
  const odd = memo.get('14.21.5');
  assert.ok(odd.at[0].open.turn === 7 && !colorings(odd, 5).next().done && !odd.at[0].open.empty.includes(5), '14.21.5');
});

test('where no offset gives a coloring the permutations that do are more than the page can keep, so the half says no more', () => {
  const sizes = (it, n, first) => { const out = new Set(); let c = 0; for (const im of colorings(it, n, first)) { c++; const q = imageOf(im, 1, 200); out.add(q ? q.list.length : 'more'); assert.equal(imageOf(im, 1, TC_MAX_INDEX), null, `${it.sig} in ${n}: more than ${TC_MAX_INDEX} kinds of copy`); } return { c, out: [...out] }; };
  const ico = all(['532'])[0].it, k237 = all(['237'])[0].it;
  for (const n of [2, 3, 4]) assert.equal(sizes(ico, n).c, 0, `532 in ${n}`);
  const five = sizes(ico, 5);
  assert.ok(five.c > 0); assert.deepEqual(five.out, [60], '532 in five colors: all sixty turns');
  assert.equal(k237.sets[0][0].what.order, 7);
  const seven = sizes(k237, 7, [1, 2, 3, 4, 5, 6, 0]);   // (the turn by a seventh goes round the seven colors: they can be named so)
  assert.ok(seven.c > 0); assert.ok(seven.out.every((x) => x === 168 || x === 'more'), `237 in seven colors: ${seven.out.join()}`);
});

test('the words: what the card says of a half with nothing on is true of every surface, in every count it can show', () => {
  const said = new Set(), tell = (h) => said.add(h.note.replace(/\d+|halves|thirds|quarters|fifths|sixths|sevenths|7ths|11ths|eighths|twelfths/, '#'));
  for (const { sig, it } of all(precoded().concat(TYPED))) {
    if (!it) continue;
    for (const w of it.at) {
      const o = w.open, what = `${sig}, set ${w.s}`;
      for (const m of o.parts.length ? o.parts : [2]) {
        const h = plainHalf('time', { ...o, m, here: takers(w, m) > 0 });
        tell(h);
        // (His notes of Sun 13 Dec 2026, 09:14 & 12:56: no explanation sentence when offsets are open; principle 9.)
        assert.equal(h.note === '', takers(w, m) > 0, `${what}, ${m} parts: "${h.note}"`);
        assert.equal(h.bare, !o.parts.some((x) => takers(w, x)), `${what}: the words alone where no part of the period has any`);
        assert.equal(h.note === 'No offsets here', h.bare, `${what}: "${h.note}"`);
      }
      for (const n of COLORS) for (const generic of [false, true]) {
        const h = plainHalf('color', { ...o, n, here: takers(w, n) > 0, generic });
        tell(h);
        assert.equal(h.bare, !COLORS.some((x) => takers(w, x)), `${what}: the words alone where no count of colors has a coloring`);
        assert.equal(h.note === '', (!generic && takers(w, n) > 0) || (generic && COLORS.some((x) => x <= n && takers(w, x))), `${what}, ${generic ? 'any' : 'cyclic'} ${n} colors: "${h.note}"`);
        if (h.note === 'No offsets here') assert.equal(takers(w, n), 0, `${what}, ${n} colors`);
      }
    }
  }
  assert.deepEqual([...said].sort(), ['', 'No coloring of this surface in # colors.', 'No offsets here', 'No offsets in # of the period on this surface.'], 'no filler explanation sentences remain; only honest status lines where nothing can be set');
});
