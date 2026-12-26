// The page's own cut (src/carve.js) where a surface is long and thin: cuts 9 to 14 long over three handles and more, and what the search for them costs. Klein's surface (Hub #549) is
// such a one, and so is any with its Lengths and Twists well away from where it opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, doCut, encode, endTokens, makeModel, pan, preview, setTw, settle } from '../src/model.js';
import { cuttablePieces } from '../src/pants-cuts.js';
import { cut, findArc, landmarks } from '../src/carve.js';
import { dist } from '../src/hyp.js';
import { geometry } from '../src/tree.js';
import { TileSet } from '../src/tile-set.js';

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

test('and wherever a hand has slid the pattern', () => {
  // (these four are 11 and 12 long. At one view in sixteen they were refused, "the shape is too stretched": every length and twist was right, and the picture was lost on the way from where the first new pants lay to its middle)
  const PAIRS = [[{ c: 3, s: 1 }, { c: 1, s: 1 }], [{ c: 4, s: 0 }, { c: 2, s: 0 }], [{ c: 4, s: 0 }, { c: 1, s: 1 }], [{ c: 3, s: 1 }, { c: 1, s: 0 }]], refused = [];
  let seed = 3, moved = 0;
  const lot = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < 80; k++) {
    const m = makeModel('oooo');
    for (let s = 0; s <= k % 5; s++) { const w = 2 * Math.PI * lot(), h = 0.2 + 0.6 * lot(); pan(m, [0, 0], [h * Math.cos(w), h * Math.sin(w)]); settle(m); }
    const was = landmarks(m.st, geometry(m.st), 2.5).slice(0, 8);
    let r;
    try { r = cut(m.st, ...PAIRS[k % 4]); } catch (e) { refused.push(`${JSON.stringify(PAIRS[k % 4])}: ${e.message}`); continue; }
    const now = landmarks(r.st, geometry(r.st), 3.2, 4.5);
    for (const { tag, p } of was) moved = Math.max(moved, Math.min(...now.filter((q) => q.tag === tag).map((q) => dist(p, q.p))));
  }
  assert.deepEqual(refused, []);
  assert.ok(moved < 1e-4, `the pattern moved by ${moved}`);
});

/**
 * Cuts one after another, told in words: c2- c3+ (sides of the waists 2 and 3), f0 f5 (cone points), c4 (a cross-cap, a mirror, or a cut that was made before). By what the last of each asks for: without it that one is refused, or
 * is not offered. (Which of two arcs as long as each other is taken hangs on the last digit, and what comes after on that: a few ask for it in one engine and not in the other.) Of the second cuts and those after them that oooo,
 * ooo, oo3, ooox and the twelve cone points of order 2 or 3 offer, as they open or slid by a hand, 1 in 6 was refused until Sat 26 Dec 2026, "the shape is too stretched" (their note of Sat 12 Dec, 17:54, was of such a third cut)
 */
const LATER = {
  'the third end of a long hexagon, gone to along a seam': ['ooox: c2- c3+, c4 c1+, c3- c1-', 'oooo: c1+ c3-, c3+ c4+, c2+ c4-', 'oooo: c2- c2+, c6 c3-, c4+ c1-, c4- c3+, c10 c15'],
  'a step across a long cut, and through a cross-cap on one': ['ooooo: c3- c1-, c3+ c2+', 'ooox: c3- c1-, c2+ c1+, c3+ c2-'],
  'the tile under a point, looked for from middle to middle': ['oooo: c3- c2+, c1- c2-, c3+ c1+', '333333333333: f1 f6, f4 f10, f8 f7, c14 f11, c15 f5', 'ooooo: c3+ c2+, c3- c5+, c4- c5-, c4+ c20'],
  'the tiles along an arc, from middle to middle too': ['222222222222: f7 f11, f5 f1, f8 f2, c14 f3', '333333333333: f10 f5, f4 f3, c10 f8, f9 f11', '333333333333: f9 f4, f5 f1, f3 c14, f0 f2'],
  'a tree stood anew by its middle': ['ooo2: c2- c3+, c8 f0', 'ooo2: c2- c3+, c3- c1-, c2+ f0', 'ooo: c3+ c2-, c1+ c7'],
  'the copy of an end that is the nearest to the picture\'s middle': ['oooo: c1- c3+, c2- c3-', 'oooi: c3- f0, c2+ c3+, c1+ c8'],
  'the third end of the last pants, told from close by': ['ooox: c2+ c4, c2- c3+, c1+ c1-, c5 c9', 'ooox: c3- c1+, c2+ c4, c9 c3+', 'oooo: c3- c1+, c2+ c4+, c3+ c10, c17 c4-, c13 c2-'],
  'the piece cut afresh by the ends that leave short cuts': ['ooooo: c4+ c3-, c5+ c1-', 'oooo: c2- c4+, c1+ c3+'],
  'a point that lies on the border of a piece, and comes out a ten-millionth beyond it': ['oooo: c1+ c3-, c3+ c2-, c1- c4-, c13 c2+, c10 c14', 'ooooo: c1+ c3-, c5+ c4-, c2- c3+, c18 c2+'],
  'all of it': ['oooo: c4- c3-, c2+ c4+, c2- c1+', 'oooi: c1+ c3-, c2- f0', '333333333333: f2 f9, f7 f1', '333333333333: f10 f6, f4 f11, f9 f1, c14 f2, f7 f8, f3 c22'],
};
const endOf = (w) => (w[0] === 'f' ? { f: Number(w.slice(1)) } : { c: Number.parseInt(w.slice(1), 10), ...(/[-+]$/.test(w) ? { s: w.endsWith('+') ? 1 : 0 } : {}) });
/** The cut round x and y made in m, as the page makes it: as long as it was shown, and the pattern where it was. */
function madeRight(m, x, y, said) {
  const shown = preview(m, x, y), near = landmarks(m.st, geometry(m.st), 2.5), was = (near.length ? near : landmarks(m.st, geometry(m.st), 4.5, 8)).slice(0, 8);
  assert.ok(shown.ok, `${said}: ${shown.why}`);
  let id;
  try { ({ id } = doCut(m, x, y)); } catch (e) { assert.fail(`${said}: ${e.message}`); }
  assert.ok(Math.abs(m.st.cuts[id].len - shown.len) < 1e-5, `${said}: ${m.st.cuts[id].len} long, shown as ${shown.len}`);
  const now = near.length ? landmarks(m.st, geometry(m.st), 3.2, 4.5) : landmarks(m.st, geometry(m.st), 5.2, 8.5), moved = Math.max(...was.map(({ tag, p }) => Math.min(...now.filter((q) => q.tag === tag).map((q) => dist(p, q.p)))));
  assert.ok(was.length && moved < 1e-4, `${said}: the pattern moved by ${moved}`);
}

test('and so is a cut that is made after others', () => {
  for (const [part, list] of Object.entries(LATER)) for (const told of list) {
    const [name, cuts] = told.split(': '), m = makeModel(name);
    for (const pair of cuts.split(', ')) madeRight(m, ...pair.split(' ').map(endOf), `${part}: ${told}, at ${pair}`);
  }
});

/** Surfaces told by their addresses, with two ends of one piece: each was refused once. */
const TOLD = [
  // (a waist is 6 long: the points that the check compares crowd, all within 0.3 of one another)
  ['k=ooo&p=aAd.bBe.cCf.def&c=6.51731_0_1_o0/2.01419_-0.28104_2_o1/2_-0.43997_3_o2/3.6_0_0/3.6_0_0/3.6_0_0&v=0_2.3239671881_1.4584664633_-1.5425937243', 'C', 'b'],
  ['k=ooo&p=aAd.bBe.cCf.def&c=2_0_1_o0/6.17783_0_2_o1/3.08617_0.4849_3_o2/3.6_0_0/3.6_0_0/3.6_0_0&v=1_2.2113855272_2.4086148119_1.5817641713', 'a', 'c'],
  // (two tiles told one line up to a thousandth beside itself)
  ['k=ooo*&p=aAe.bBf.cCg.efh.hgd&c=5.73892_-0.24449_1_o0/2_0_2_o1/1.63225_0.23923_3_o2/5.83381_0_4_m0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&v=3_-2.5059201388_1.3552890303_-1.5028650079', 'c', 'b'],
  // (the first new pants lie 14 from the picture's middle)
  ['k=ooooi&p=aAe.bBf.cCg.dDh.efi.igj.jh0&c=3.78899_0_1_o0/2_-0.12547_2_o1/5.15447_0.30795_3_o2/6.68031_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&v=3_1.0110575615_3.5413995192_-1.5150225968', 'b', '0'],
  // (the picture stands deep in the cusp, and no two lines of the pattern are within 4 of each other there)
  ['k=ooi&p=aAc.bBd.cd0&c=5.42966_-0.42782_1_o0/1.10033_-0.06162_2_o1/3.6_0_0/3.6_0_0&v=2_0.3824718755_4.3940231339_-1.570976227', '0', 'A'],
  // (there are hidden cuts 10 and 11 long already, and this one leaves one of 13.61)
  ['k=ooooo&p=eEf.Bah.hgi.iAb.dcj.jgk.kfl.ClD&c=2_0.16562_1_o0/2_-0.16562_2_o1/2_-0.25329_3_o2/2_-0.25329_4_o3/2_0_5_o4/3.6_0.37044_0/3.6_-0.37956_0/9.16359_0.25_6/7.1315_-0.25_0/10.5587_0.15091_7/10.96521_0.12097_0/10.5587_0.15091_0&v=3_-2.7474694569_0.6801735917_-0.8410398446', 'A', 'C'],
];

test('and where the sliders and other cuts have drawn the surface out', () => {
  for (const [address, a, b] of TOLD) { const m = decode(address), tok = endTokens(m); madeRight(m, tok.end(a), tok.end(b), `${address}, ${a} and ${b}`); }
});

test('the address of what a cut leaves brings that surface back', () => {
  // (a hidden cut over 13 long came back as one of 13, and with it another surface)
  const [address, a, b] = TOLD.at(-1), m = decode(address), tok = endTokens(m), lengths = (m) => Object.values(m.st.cuts).map((c) => c.len.toFixed(4));
  doCut(m, tok.end(a), tok.end(b));
  assert.ok(Math.max(...Object.values(m.st.cuts).map((c) => c.len)) > 13.5);
  assert.deepEqual(lengths(decode(encode(m))), lengths(m));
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

test('nor does a search go on where no digit is left', () => {
  // (15 units off a corner beside the line of a cut 12 long came out as lying on it, and the walk went on along that line: 53,000 tiles and more, and up to three seconds)
  const m = decode('k=333333333333&p=f10-f11-c1.f4-f2-c2.f6-c2-c3.f5-c3-c5.c5-c4-f3.f0-f8-c6.c6-c4-c7.c1-c7-c8.f1-c8-c9.c9-f7-f9&c=4.413490254535274_0.15179528967409828_0/6.903576187121187_-0.15071586900803133_1/10.77004137339035_0.1597658116008579_2/7.365695522083936_-0.0982398119136224_0/9.492453749179433_0.231312045810107_3/9.059914390645499_-0.25000000000004574_4/12.381520431845848_0.061875342925364445_0/12.30045796021296_0.2443302306329031_0/6.903576187121057_-0.22412187869404332_0&v=6_-0.4580994925_0.6637442122_1.2791059207');
  const tok = endTokens(m), P = TileSet.prototype, { addIdxXYZ } = P;
  let tiles = 0;
  P.addIdxXYZ = function (...a) { const took = addIdxXYZ.apply(this, a); if (took) tiles++; return took; };
  try { madeRight(m, tok.end('9'), tok.end('Y'), 'the twelve cone points of order 3 after four cuts'); } finally { P.addIdxXYZ = addIdxXYZ; }
  assert.ok(tiles < 40000, `${tiles} tiles`);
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
