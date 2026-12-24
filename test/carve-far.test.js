// The page's own cut (src/carve.js) where a surface is long and thin: cuts 9 to 14 long over three handles and more, and what the search for them costs. Klein's surface (Hub #549) is
// such a one, and so is any with its Lengths and Twists well away from where it opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, doCut, endTokens, makeModel, preview, setTw } from '../src/model.js';
import { cuttablePieces } from '../src/pants-cuts.js';
import { findArc } from '../src/carve.js';
import { geometry } from '../src/tree.js';

/** Every cut that a surface offers as it opens: which are made, and of which the page says no. */
function tried(name) {
  const refused = [];
  let made = 0;
  for (const ends of cuttablePieces(makeModel(name).st)) for (let i = 0; i < ends.length; i++) for (let k = i + 1; k < ends.length; k++) {
    const m = makeModel(name);
    if (!preview(m, ends[i], ends[k]).ok) continue;
    try { doCut(m, ends[i], ends[k]); made++; } catch (e) { refused.push(`${JSON.stringify(ends[i])} ${JSON.stringify(ends[k])}: ${e.message}`); }
  }
  return { made, refused };
}

test('a cut that is offered is made, however far apart its ends are', () => {
  // (of the 28 on oooo 13 were refused until Thu 24 Dec 2026, of the 29 on ooooooo 21, and 6 of the 10 on oo3: "the shape is too stretched". The cuts were right: one tile stood several times in the list
  // that the check compares, a hundred-thousandth beside itself)
  for (const [name, least] of [['oo', 6], ['oo3', 10], ['oooo', 28]]) {
    const { made, refused } = tried(name);
    assert.deepEqual(refused, [], name);
    assert.ok(made >= least, `${name}: ${made} cuts`);
  }
});

test('two ends are found soon, also on a surface that is drawn out: the page waits for it at every step of a slider', () => {
  // (the arc was found after 65, 39 and 19 tiles, and the tile at its end then looked for among 30,000 by how near their middles are: 5 to 45 s, in which the page stood still)
  for (const [address, a, b, len] of [
    ['k=ooo&p=bcd.ACe.def.faB&c=2.79071_-0.21658_1_o0/2_-0.3335_2_o1/2_0.09807_3_o2/1.52422_0.18915_4/9.02289_0.0198_5/11.02928_0.10915_0', { c: 2, s: 1 }, { c: 1, s: 0 }, 10.95891],
    ['k=ooo&p=cdB.CAe.def.fab&c=2_-0.15913_1_o0/2.42136_0.31346_2_o1/2_0.28552_3_o2/3.6_0.14838_0/8.59193_-0.19713_4/8.59193_-0.19713_0', { c: 2, s: 0 }, { c: 3, s: 0 }, 8.80225],
  ]) {
    const { st } = decode(address), geo = geometry(st), t0 = performance.now(), arc = findArc(st, a, b, geo), ms = performance.now() - t0;
    assert.ok(Math.abs(arc.len - len) < 1e-4, `${address}: ${arc.len} long`);
    assert.ok(ms < 3000, `${address}: found in ${ms.toFixed(0)} ms`);
  }
});

test('where a turn of the curve begins, the shortest arc is not passed over', () => {
  // (both copies of it lie at an end of the turn, a billionth before and a billionth behind: each was taken for one of the next turn, and the cut was the next longer, 11.91 for 8.59)
  const m = decode('k=ooo'), tok = endTokens(m);
  doCut(m, tok.end('a'), tok.end('b'));
  for (const [c, tw] of [[1, 0.5], [2, 0.5], [3, -0.5]]) setTw(m, c, tw);
  const long = (a, b) => findArc(m.st, a, b, geometry(m.st)).len;
  for (const [a, b] of [[{ c: 2, s: 1 }, { c: 1, s: 1 }], [{ c: 2, s: 1 }, { c: 3, s: 1 }], [{ c: 1, s: 1 }, { c: 3, s: 1 }]]) {
    assert.ok(Math.abs(long(a, b) - long(b, a)) < 1e-3, `${JSON.stringify(a)} ${JSON.stringify(b)}: ${long(a, b)} long, and ${long(b, a)} from the other end`);
  }
});
