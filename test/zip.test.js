// Zip it up's model: a surface's patch word (zipword.js, zipview.js's steps) and the pieces its first steps cut the
// patch into (zippieces.js). (zipword.test.js and zippieces.test.js until Sun 13 Dec 2026; zippieces' tests are the
// block at the end, with their own featsOf and list of surfaces.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { patchOf, linkOf, sayStart, sayZip, sayDone, whatOf, countsFor } from '../src/zipword.js';
import { stepsOf, stepCountOf } from '../src/zipview.js';
import { piecesOf, layoutOf, centreOf, sayPieces, sayJoin, whatJoin, PIECE_GAP, PIECE_NEAR, PIECE_PAIR } from '../src/zippieces.js';
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { nameOf } from '../src/describe.js';
import { census, nameOf as tidyOf, fromWords, zip, zips } from '../src/vendor/zipper/zipper/engine.js';
import { regularCorners } from '../src/vendor/zipper/zipper/parts.js';

const featsOf = (text) => { const s = parseSignature(text); assert.ok(s.orders, text + ': ' + s.error); return { sig: s, feats: featuresOf(makeModel(s)) }; };
// the surfaces on the page's chips, and some typed ones
const ALL = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f',
  '237', 'ooo', 'oo2*', '2**', '2f*', 'fff', 'o∞', '2*2*2', 'o*23', '33*2∞'];

test('the patch of a surface: a pair of edges for a point, four for a handle, a seam and an open rim for a mirror', () => {
  assert.equal(patchOf(featsOf('3333').feats).words[0], 'P P- Q Q- R R- S S-');
  assert.equal(patchOf(featsOf('o33').feats).words[0], 'P P- Q Q- a b a- b-');
  assert.equal(patchOf(featsOf('oo').feats).words[0], 'a1 b1 a1- b1- a2 b2 a2- b2-');
  assert.equal(patchOf(featsOf('333*').feats).words[0], 'P P- Q Q- R R- h m! h-');
  assert.equal(patchOf(featsOf('22f').feats).words[0], 'P P- Q Q- h m! h-');
  assert.equal(patchOf(featsOf('33*23').feats).words[0], 'P P- Q Q- h mx1! mx2! h-');
  assert.equal(patchOf(featsOf('o*').feats).words[0], 'a b a- b- h m! h-');
  assert.equal(patchOf(featsOf('2**').feats).words[0], 'P P- h1 m1! h1- h2 m2! h2-');
  // the points first, then the seams, then each handle's a and b
  assert.deepEqual(patchOf(featsOf('o2*').feats).order, ['P', 'h', 'a', 'b']);
  assert.deepEqual(patchOf(featsOf('oo2').feats).order, ['P', 'a1', 'b1', 'a2', 'b2']);
});

test('the names and colours on the patch are the page\'s own', () => {
  const { feats } = featsOf('o33'), p = patchOf(feats);
  assert.equal(p.zips.get('P').label, 'P3'); assert.equal(p.zips.get('P').color, feats[0].color);
  assert.equal(p.zips.get('Q').label, 'Q3'); assert.equal(p.zips.get('Q').color, feats[1].color);
  assert.deepEqual(p.zips.get('a').ends, ['o⁻', 'o⁺']);
  assert.equal(p.zips.get('a').color, feats[2].color); assert.equal(p.zips.get('b').color, feats[3].color);
  const q = patchOf(featsOf('33*23').feats);
  assert.equal(q.zips.get('h').feat, '∗23'); assert.equal(q.zips.get('h').rim, 'crown'); assert.equal(q.free, 2);
  assert.equal(patchOf(featsOf('23∞').feats).zips.get('R').kind, 'cusp');
});

test('the patch, with every pair glued at once, is the surface: its handles, its holes, two-sided (an independent count)', () => {
  for (const text of ALL) {
    const { feats } = featsOf(text), p = patchOf(feats), want = countsFor(feats);
    const pieces = census(p.words);
    assert.equal(pieces.length, 1, text + ': one piece');
    assert.equal(pieces[0].twoSided, true, text + ': two-sided');
    const tidy = tidyOf(pieces[0]);
    assert.deepEqual({ o: tidy.o, star: tidy.star, x: tidy.x }, { o: want.o, star: want.star, x: 0 }, text + ': ' + p.words[0]);
    assert.equal(pieces[0].free, p.free, text + ': its free edges');
    assert.equal(p.edges, 2 * p.order.length + p.free, text + ': every edge is in a pair or free');
  }
});

test('zipped pair by pair in the patch\'s order, it ends as the same surface, and every step has room on the ball', () => {
  for (const text of ALL) {
    const { feats } = featsOf(text), p = patchOf(feats), want = countsFor(feats), all = stepsOf(p);
    assert.equal(all.tooBig, false, text + ': fits');
    assert.equal(all.done, true, text + ': nothing left to zip');
    assert.equal(all.steps.length, p.order.length, text + ': a step for every pair');
    assert.equal(all.hist.length, p.order.length + 1);
    assert.deepEqual(all.counts, [{ o: want.o, star: want.star, x: 0, X: 0 }], text + ': ' + JSON.stringify(all.counts));
    // what each kind of pair does, as the captions say it: a point, a seam and a handle's a close a rim on itself (a
    // cap); a handle's b joins two rims by a tube (a handle)
    all.steps.forEach((s, k) => {
      const z = p.zips.get(s.id);
      assert.equal(s.info.kind, z.kind === 'waist' ? 'handle' : 'cap', `${text} step ${k} (${s.id}, ${z.kind})`);
      if (z.kind === 'tube') assert.equal(s.info.newRims.length, 2, text + ': a handle\'s a leaves two holes');
      if (z.kind === 'seam') assert.ok(s.info.newRims.length >= 1, text + ': a seam leaves the open rim');
    });
    // the patch is flat until the first zip, and a ball after it
    assert.deepEqual(all.hist[0].looks.map((l) => l.kind), ['poly']);
    if (all.steps.length) assert.deepEqual(all.hist[1].looks.map((l) => l.kind), ['ball']);
  }
});

test('a surface too large for the twelve-site ball stops where it no longer fits, and says so', () => {
  const s = parseSignature('ooooooo');
  if (!s.orders) return;                         // (the page does not take it: nothing to draw)
  const all = stepsOf(patchOf(featuresOf(makeModel(s))));
  assert.equal(all.tooBig, true);
  assert.equal(all.done, false);
});

test('the same patch opens in Classification of Surfaces from an address its viewer takes', () => {
  for (const text of ALL) {
    const p = patchOf(featsOf(text).feats), link = linkOf(p);
    const hash = link.slice(link.indexOf('#'));
    assert.match(hash, /^#[A-Za-z0-9_.=%&/-]*$/, text + ': ' + hash);
    const w = decodeURIComponent(hash.split('&').find((x) => x.startsWith('w=')).slice(2));
    assert.deepEqual(w.split('|'), p.words, text);
    assert.doesNotThrow(() => fromWords(w.split('|')));
  }
});

test('what is said: the patch, each zip, and the end', () => {
  const { sig, feats } = featsOf('o33'), p = patchOf(feats), all = stepsOf(p);
  assert.equal(sayStart(p), 'One patch: a polygon with eight edges. They go in four pairs, two of a colour, and each pair is zipped together, tail to tail and head to head. The bold pair is next.');
  // (nothing is named: a pair is two edges of one colour, and what a zip makes is said by its kind)
  assert.match(sayZip(p.zips.get('P'), true), /^First the patch is blown up into a ball with a hole.*a cone point of order 3\.$/);
  assert.equal(sayZip(p.zips.get('Q')), 'Two edges that meet at a corner are zipped. The seam ends at that corner: a cone point of order 3.');
  assert.equal(sayZip(p.zips.get('a')), 'Two edges are zipped. Two holes are left, each with one edge of the next pair on its rim: the two ends of a handle.');
  assert.equal(sayZip(p.zips.get('b')), 'The two holes grow tubes that meet: the handle. Where they meet is its waist.');
  assert.equal(sayDone(p, nameOf(sig)), 'Nothing is left to zip. A torus with two cone points of order 3.');
  for (const z of p.zips.values()) assert.doesNotMatch(sayZip(z, true) + sayZip(z), /[PQ]3|o[⁻⁺]/, 'no name of a feature in what is said');
  assert.deepEqual([...p.zips.values()].map(whatOf), ['a cone point of order 3', 'a cone point of order 3', 'the first pair of a handle', 'the second pair of a handle']);
  const m = patchOf(featsOf('333*').feats);
  assert.match(sayStart(m), /^One patch: a polygon with nine edges\. The edge without an arrow stays open\. The others go in four pairs/);
  assert.match(sayZip(m.zips.get('h')), /The hole at its end stays open: its rim is the mirror\.$/);
  assert.match(sayZip(patchOf(featsOf('22f').feats).zips.get('h')), /it is the open funnel, where the surface flares out\.$/);
  assert.match(sayZip(patchOf(featsOf('33*23').feats).zips.get('h')), /its rim is the crown, a mirror with two corners\.$/);
  assert.match(sayStart(patchOf(featsOf('33*23').feats)), /The two edges without an arrow stay open\./);
  assert.match(sayZip(patchOf(featsOf('23∞').feats).zips.get('R')), /a cusp, a point infinitely far off\.$/);
  assert.equal(whatOf(patchOf(featsOf('23∞').feats).zips.get('R')), 'a cusp');
  assert.equal(whatOf(m.zips.get('h')), 'the seam to a mirror');
  assert.equal(sayDone(patchOf(featsOf('oo').feats), 'A closed surface of genus 2.'), 'Nothing is left to zip. A closed surface of genus 2.');
});

// His notes: Fri 4 Dec 2026, 09:16, "when an orbifold only has a single tile, when zip it up has zero steps, I should just not show that button"; Sun 20 Dec, 09:27, "I opened the
// Star 642 and I don't see the zip-proof button"; Mon 28 Dec, 14:43, on a table where 34 of 133 surfaces said "no zips": "when I only have a single zip in the zip proof, I still want to
// include it." So none has zero steps any more.
test('every surface has something to zip: the whole book, and a typed one of each kind that the page takes, with one feature or with many', () => {
  const TYPED = ['*77', '*(13)(13)', '*2ii', '*2222222222222', '*2|*3', '*|*|*|*', '*23|*4', '(12).', '*(12).', '2', '7', 'i', '23', '*2', '*7', '*i', '*23', '*2i', 'xxxxxxxxx'], bad = [];
  let one = 0, alone = 0;
  for (const text of new Set([...FAMOUS.entries.map((e) => e.ascii), ...ALL, ...TYPED])) {
    const p = patchOf(featsOf(text).feats), all = stepsOf(p), n = stepCountOf(p);
    if (n < 1 || (all.done !== !all.tooBig)) bad.push(`${text}: ${n} steps, ${p.words[0]}`);
    // (a feature alone is one piece, with nothing to be put together first: a pair for each thing but a handle, which has two)
    if (p.parts.length === 1) { alone++; if (n !== (p.parts[0].type === 'handle' ? 2 : 1)) bad.push(`${text}, one feature: ${n} steps`); }
    one += n === 1 ? 1 : 0;
  }
  assert.deepEqual(bad, []);
  assert.ok(one > 60 && alone === one + 1, `${one} surfaces with a single zip, ${alone} with one feature`);
});

test('a mirror alone is the piece that it is beside a cone point: ∗23 of 2∗23, corner for corner', () => {
  for (const corners of ['', '2', '7', '22', '23', '237', '2222', '2i', 'iii', '222222']) {
    const alone = patchOf(featsOf('*' + corners).feats), beside = patchOf(featsOf('9*' + corners).feats), [h, k] = [alone, beside].map((p) => p.zips.get('h'));
    assert.equal('P P- ' + alone.words[0], beside.words[0], '∗' + corners);
    assert.deepEqual([h.rim, h.stretches, h.corners, h.first, h.tips.map((t) => [t.at, t.order])], [k.rim, k.stretches, k.corners, k.first, k.tips.map((t) => [t.at, t.order])], '∗' + corners);
  }
});

test('how many steps a patch has: its pieces\' and then its zips\', and one for a kaleidoscope, the seam of its mirror', () => {
  const count = (text) => stepCountOf(patchOf(featsOf(text).feats));
  // (every surface that was on the page's row, and the typed ones, has a step)
  for (const text of ALL) assert.ok(count(text) >= 1, text + ' has a step');
  // (the count is the pieces' steps and then the zips': what the view counts)
  for (const text of ['3333', 'oo', '333*', '22f', '234567']) { const p = patchOf(featsOf(text).feats), pcs = piecesOf(p); assert.equal(count(text), (pcs ? pcs.steps.length : 0) + stepsOf(p).steps.length, text); }
  // (a corner at infinity is a corner like any other: ∗∞∞∞ was read as a surface with no feature and zipped into a
  // sphere, until Sun 6 Dec 2026)
  for (const text of ['*', '*22', '*237', '*532', '*632', '*2222', '*3333', '*23∞', '*22222', '*∞∞∞', '*∞∞∞∞', '*2∞∞']) assert.equal(count(text), 1, text + ' has one step');
  for (const text of ['3*2', '2*22', '2*∞∞']) assert.equal(count(text), 3, text + ': two pieces, and a zip in each');
});

test('a mirror and its corners alone: a seam, and as many mirror edges as it has corners, two on ∗22 (which had three until Fri 25 Dec 2026)', () => {
  const alone = (s) => s.orders && !s.orders.length && s.mirrors.length === 1 && s.mirrors[0].length > 0 && ![s.handles, s.cross, s.funnels, s.halfFunnels].some((n) => n > 0);
  const names = [...new Set([...FAMOUS.entries.map((e) => e.ascii), '*22', '*33', '*77', '*(12)(12)', '*25', '*5', '*2ii'])].filter((t) => alone(parseSignature(t)));
  let two = 0;
  for (const t of names) {
    const { sig, feats } = featsOf(t), p = patchOf(feats), ends = feats.filter((x) => x.kind === 'end').length, corners = sig.mirrors[0].length;
    if (ends) continue;                                  // (a frieze's or a rosette's mirror is open in places too: below)
    assert.deepEqual(p.tokens, ['h', ...Array.from({ length: corners }, (_, i) => `m${corners > 1 ? 'x' + (i + 1) : ''}!`), 'h-'], t);
    assert.deepEqual([p.free, p.parts.map((q) => q.e), stepCountOf(p)], [corners, [corners + 2], 1], t);
    assert.equal(tidyOf(census(p.words)[0]).star, 1, t + ': one disc with one rim');
    two += corners === 2 ? 1 : 0;
  }
  assert.ok(names.length > 25 && two >= 5, `${names.length} such mirrors, ${two} of two corners`);
});

// ---- The open flat surfaces (the friezes and the rosettes), and what an audit of every surface found beside them.
// His note of Sat 5 Dec 2026, 22:54, of a rosette's Surface: "does it make sense to use the cone and the zipper tape?
// Also, I also need to check if it's correct."

// What surface a signature is, read off its own symbols: no model, no features, no patch.
//   handles     an o each
//   crosscaps   an x each
//   rims        a mirror for every * (a * after a half-funnel | is the same mirror going on), a funnel for every f,
//               and on an open flat surface the ends that no mirror runs out to: a frieze's i before any *, and the
//               far side of a rosette that has no mirror
const FRIEZE = new Set(['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']);
function surfaceOf(ascii) {
  const rosette = ascii.endsWith('.'), body = rosette ? ascii.slice(0, -1) : ascii;
  const count = (re) => (body.match(re) || []).length;
  const stars = count(/(?<!\|)\*/g);
  const ends = FRIEZE.has(ascii) ? (body.split('*')[0].match(/i/g) || []).length : rosette && !stars ? 1 : 0;
  return { o: count(/o/g), x: count(/x/g), star: stars + count(/f/g) + ends };
}
// (the patch of a signature, glued by the engine of Classification of Surfaces, against that)
function audit(ascii) {
  const s = parseSignature(ascii);
  if (!s.orders) return null;
  const m = makeModel(s);
  if (m.kind === 'B') return null;                            // (a bad orbifold: there is no surface to zip)
  const feats = featuresOf(m), p = patchOf(feats), want = surfaceOf(ascii), pieces = census(p.words);
  assert.equal(pieces.length, 1, ascii + ': one piece');
  const tidy = tidyOf(pieces[0]);
  assert.equal(pieces[0].twoSided, want.x === 0, ascii + ': two-sided or not');
  assert.equal(2 * tidy.o + tidy.x, 2 * want.o + want.x, ascii + ': its handles and crosscaps, ' + p.words[0]);
  assert.equal(tidy.star, want.star, ascii + ': its rims, ' + p.words[0]);
  assert.deepEqual(countsFor(feats), want, ascii + ': countsFor');
  assert.equal(pieces[0].free, p.free, ascii + ': its free edges');
  assert.equal(p.edges, 2 * p.order.length + p.free, ascii + ': every edge is in a pair or free');
  const all = stepsOf(p);
  if (!all.tooBig) {
    assert.equal(all.done, true, ascii + ': nothing left to zip');
    assert.equal(all.counts.length, 1, ascii + ': one surface at the end');
    assert.equal(all.counts[0].star, want.star, ascii + ': its rims, zipped pair by pair');
    assert.equal(2 * all.counts[0].o + all.counts[0].x + all.counts[0].X, 2 * want.o + want.x, ascii + ': its handles and crosscaps, zipped pair by pair');
  }
  return p;
}

test('every surface of the book: its patch, glued, is the surface its signature writes (handles, crosscaps, rims)', () => {
  let n = 0;
  for (const e of FAMOUS.entries) if (audit(e.ascii)) n++;
  assert.ok(n >= 115, 'the book was read: ' + n + ' surfaces');
  // (and typed ones the book does not have: corners at infinity, two mirrors with corners, the surfaces of one curve)
  for (const t of ['*iii', '2*ii', '*iiii', '22*i', '2*i3', '*2i3', '3*i', 'o*i', '*i*i', '**i', 'x*i', '2*iii', '*ii2', 'f*i', 'i*i', 'ii*i', 'o*22', '*2|*3', 'of*2', '2**3', '*x2',
    'xf', 'fx', 'f*', 'ff', '2x*', 'ooo', 'o2x', '*2*3', '*23*45', '*3*i', '*3*', '2*2*3', 'o*2*3', '*2*3*4', '2*3*', 'xff', 'x2f', '22f', 'off', '(12).', '*(12).', '2.', '*2.']) {
    assert.ok(audit(t), t + ' is a surface the page takes');
  }
});

test('an open end that a mirror runs out to is a stretch of that mirror\'s rim: the strip between two mirrors is one disc', () => {
  const wordOf = (t) => patchOf(featsOf(t).feats).words[0];
  // the seven friezes
  assert.equal(wordOf('ii'), 'h1 m1! h1- h2 m2! h2-');        // a cylinder: two ends of its own
  assert.equal(wordOf('ix'), 'x x h m! h-');                  // a Möbius band: one
  assert.equal(wordOf('i*'), 'h1 m1! h1- h2 m2! h2-');        // a mirror and an end
  assert.equal(wordOf('*ii'), 'h e1! m1! e2! m2! h-');        // the strip between two mirrors: mirror, end, mirror, end
  assert.equal(wordOf('22i'), 'P P- Q Q- h m! h-');
  assert.equal(wordOf('2*i'), 'P P- h e! m! h-');             // one mirror, and it runs out to the one end
  assert.equal(wordOf('*22i'), 'h m1! m2! e! m3! h-');
  // the rosettes
  for (const t of ['5.', '2.', '(12).']) assert.equal(wordOf(t), 'P P- e!', t);
  assert.equal(wordOf('.'), 'h m! h-');                       // (the plane: its one rim is the open end, as each of the two of ∞∞ is)
  assert.equal(wordOf('*.'), 'h e! m! h-');
  for (const t of ['*5.', '*2.', '*(12).']) assert.equal(wordOf(t), 'h m1! e! m2! h-', t);
  // and a mirror that runs out into half-funnels
  assert.equal(wordOf('*|*|*'), 'h e1! m1! e2! m2! e3! m3! h-');
  assert.equal(wordOf('*2|*3'), 'h m1! m2! e1! m3! e2! m4! h-');
  // how many rims each has, written out (a strip, a wedge, a half-plane and the plane are discs: one rim)
  const RIMS = { ii: 2, ix: 1, 'i*': 2, '*ii': 1, '22i': 1, '2*i': 1, '*22i': 1, '5.': 1, '2.': 1, '.': 1, '*.': 1, '*5.': 1, '*2.': 1 };
  for (const [t, rims] of Object.entries(RIMS)) {
    const p = patchOf(featsOf(t).feats), c = census(p.words);
    assert.equal(c.length, 1, t); assert.equal(tidyOf(c[0]).star, rims, t + ': ' + p.words[0]);
    assert.equal(stepsOf(p).counts[0].star, rims, t + ': zipped pair by pair');
  }
  // the seam's record: which rim it runs to, and how much of it is open
  const z = patchOf(featsOf('2*i').feats).zips.get('h');
  assert.deepEqual({ rim: z.rim, stretches: z.stretches, corners: z.corners, open: z.open, feat: z.feat }, { rim: 'mirror', stretches: 2, corners: 0, open: 1, feat: '∗∞' });
  assert.deepEqual([...patchOf(featsOf('ii').feats).zips.values()].map((q) => q.rim), ['end', 'end']);
  assert.deepEqual([...patchOf(featsOf('i*').feats).zips.values()].map((q) => q.rim), ['mirror', 'end']);
  assert.deepEqual(patchOf(featsOf('*ii').feats).parts.map((q) => [q.type, q.kind, q.e, q.sym]), [['rim', 'mirror', 6, '∗∞₁∞₂']]);
  // a corner of such a mirror is where two of its stretches meet, and never where it runs out: the first where the word begins, at the end of the last stretch
  for (const [t, at] of Object.entries({ '*5.': [2], '*22i': [3, 0], '*2|*3': [5, 0], '*234|*5': [7, 0, 1, 2], '*2|*|*': [6], '*|*|*': [], '*ii': [], '*.': [] })) {
    const p = patchOf(featsOf(t).feats), { tips, stretches, open } = p.zips.get('h'), rim = p.tokens.slice(1, -1), orders = featsOf(t).feats.filter((x) => x.kind === 'corner').map((x) => x.order);
    assert.deepEqual([rim.length, tips.map((c) => c.at), tips.map((c) => c.order)], [stretches, at, orders], t);
    assert.ok(open >= 1 && tips.every((c) => /^m/.test(rim[c.at]) && /^m/.test(rim[(c.at + 1) % stretches])), t + ': ' + rim.join(' '));
  }
  // a mark that is not there changes the patch: the end gets a rim of its own again (what the page drew before)
  const bare = featsOf('*ii').feats.map((x) => ({ ...x, onMirror: undefined }));
  assert.equal(tidyOf(census(patchOf(bare).words)[0]).star, 3, 'without the mark: a ball with three holes');
});

test('a rosette\'s turn is one wedge and one zip; what has no turn of its own is one zip too, the seam out to its rim', () => {
  const count = (t) => stepCountOf(patchOf(featsOf(t).feats));
  for (const t of ['5.', '2.', '3.', '(12).']) {
    const p = patchOf(featsOf(t).feats);
    assert.equal(count(t), 1, t + ': one step');
    assert.equal(piecesOf(p), null, t + ': one piece, nothing to put together first');
    assert.deepEqual(p.order, ['P']);
    assert.deepEqual(p.parts.map((q) => [q.type, q.kind, q.e]), [['point', 'cone', 3]]);
    assert.equal(p.rosette.n, featsOf(t).sig.orders[0]);
  }
  for (const t of ['.', '*.', '*5.', '*2.', '*(12).', '*ii', '*22i']) { const p = patchOf(featsOf(t).feats); assert.deepEqual([count(t), p.order, p.rosette], [1, ['h'], undefined], t); }
  assert.equal(count('2*i'), 3);
  assert.equal(count('ii'), 3);
});

test('what is said of an open flat surface: an open end, never a funnel; a wedge that is a part of a turn wide', () => {
  const P = (t) => patchOf(featsOf(t).feats);
  assert.equal(sayStart(P('5.')), 'One patch: a wedge of the plane, a fifth of a turn wide, drawn as a triangle. Its far side, the edge without an arrow, stays open: the plane runs out there for ever. The two sides that meet at the point are the pair to zip, tail to tail and head to head.');
  assert.match(sayStart(P('2.')), /a wedge of the plane, half a turn wide/);
  assert.match(sayStart(P('(12).')), /a wedge of the plane, a twelfth of a turn wide/);
  assert.match(sayStart(P('(13).')), /a wedge of the plane, 1\/13 of a turn wide/);
  // (of one pair it is not said that "each" is zipped, nor which is next)
  const one = 'are a pair, of one colour, to be zipped together, tail to tail and head to head.';
  assert.equal(sayStart(P('.')), `One patch: a polygon with three edges. The edge without an arrow stays open. The others ${one}`);
  assert.equal(sayStart(P('*5.')), `One patch: a polygon with five edges. The three edges without an arrow stay open. The others ${one}`);
  assert.equal(sayStart(P('x')), `One patch: a polygon with two edges. They ${one}`);
  assert.match(sayZip(P('.').zips.get('h'), true), /^First the patch is blown up into a ball with a hole.*it is the open end, where the surface runs on for ever\.$/);
  assert.match(sayZip(P('*237').zips.get('h')), /its rim is the crown, a mirror with three corners\.$/);
  assert.match(sayZip(P('*5.').zips.get('h')), /its rim is the crown, a mirror with a corner, and where the mirror runs out the rim is open \(the open end\)\.$/);
  // (a half-funnel is an end of a mirror, and no corner)
  assert.match(sayZip(P('*|*|*').zips.get('h')), /its rim is the mirror, and where the mirror runs out the rim is open \(the three open ends\)\.$/);
  assert.equal(sayDone(P('5.'), 'A cone that runs out for ever.'), 'The rim that is left is the far side of the wedge: the open end. Nothing is left to zip. A cone that runs out for ever.');
  assert.equal(sayDone(P('.'), 'The whole plane.'), 'Nothing is left to zip. The whole plane.');
  assert.equal(sayDone(P('ii'), 'A cylinder.'), 'Nothing is left to zip. A cylinder.');
  assert.match(sayZip(P('ii').zips.get('h1')), /The hole at its end stays open: it is the open end, where the surface runs on for ever\.$/);
  assert.equal(whatOf(P('ii').zips.get('h1')), 'the seam to an open end');
  assert.match(sayZip(P('2*i').zips.get('h')), /its rim is the mirror, and where the mirror runs out the rim is open \(the open end\)\.$/);
  assert.match(sayPieces(piecesOf(P('ii'))), /^Two pieces: two bands for the open ends\./);
  assert.match(sayPieces(piecesOf(P('22i'))), /a band for the open end\./);
  assert.match(sayPieces(piecesOf(P('i*'))), /two bands for the mirror and the open end\./);
  // (no flat surface has a funnel: that is an end of the hyperbolic plane)
  for (const t of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i', '5.', '.', '*.', '*5.']) {
    const p = P(t), pcs = piecesOf(p);
    const said = [sayStart(p), sayStart(p, true), sayDone(p, ''), pcs ? sayPieces(pcs) : '', ...[...p.zips.values()].flatMap((z) => [sayZip(z, true), sayZip(z), whatOf(z)]),
      ...(pcs ? pcs.steps.map((_, k) => sayJoin(pcs, k) + ' ' + whatJoin(pcs, k)) : [])].join(' ');
    assert.doesNotMatch(said, /funnel/i, t + ': ' + said);
  }
  // (and a hyperbolic one keeps its own)
  assert.match(sayZip(P('22f').zips.get('h')), /it is the open funnel, where the surface flares out\.$/);
  assert.match(sayPieces(piecesOf(P('22f'))), /a band for the open funnel\./);
});

test('a corner at infinity is a corner; a corner is of the mirror it lies on; the funnel of ∗f and of ×f is a rim', () => {
  const P = (t) => patchOf(featsOf(t).feats);
  // ∗∞∞∞ is a disc of mirrors as ∗237 is (it was zipped into a sphere), and 2∗∞∞ has its crown (it had none)
  assert.equal(P('*∞∞∞').words[0], 'h mx1! mx2! mx3! h-');
  assert.equal(P('*∞∞∞∞').words[0], 'h mx1! mx2! mx3! mx4! h-');
  assert.equal(P('2*∞∞').words[0], 'P P- h mx1! mx2! h-');
  assert.equal(P('2*∞∞').zips.get('h').rim, 'crown');
  assert.equal(P('2*∞3').words[0], 'P P- h mx1! mx2! h-');
  // two mirrors with a corner each: a band (it was drawn as one disc with both corners on its rim)
  assert.equal(P('*2*3').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.equal(P('*23*45').words[0], 'h1 m1x1! m1x2! h1- h2 m2x1! m2x2! h2-');
  assert.deepEqual([...P('*23*45').zips.values()].map((z) => [z.rim, z.corners, z.feat]), [['crown', 2, '∗23'], ['crown', 2, '∗45']]);
  assert.equal(P('*∞*∞').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.deepEqual(featsOf('*23*45').feats.map((x) => x.mirrorOf), [0, 0, 1, 1]);
  assert.deepEqual(featsOf('*2345').feats.map((x) => x.mirrorOf), [0, 0, 0, 0]);
  assert.deepEqual(countsFor(featsOf('*3*').feats), { o: 0, star: 2, x: 0 });          // (it said one)
  // the surfaces of one curve: the funnel has no curve of its own, and is a rim of the patch
  assert.equal(P('f*').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.deepEqual([...P('f*').zips.values()].map((z) => z.rim), ['mirror', 'funnel']);
  assert.equal(P('xf').words[0], 'x x h m! h-');
  assert.equal(census(P('xf').words)[0].twoSided, false);
  assert.equal(P('ff').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.deepEqual(featsOf('ff').feats.map((x) => !!x.funnelToo), [false, false]);
  assert.deepEqual(featsOf('f*').feats.map((x) => !!x.funnelToo), [true]);
});

// ---- the pieces of a patch (zippieces.js; until Sun 13 Dec 2026 zippieces.test.js). Its helpers stay with its tests
// in this block: its featsOf answers the features themselves, and its ALL is zipword's thirty and seven more.
{
  const featsOf = (text) => { const s = parseSignature(text); assert.ok(s.orders, text + ': ' + s.error); return featuresOf(makeModel(s)); };
  const both = (text) => { const patch = patchOf(featsOf(text)); return { patch, pieces: piecesOf(patch) }; };
  // the surfaces on the page's chips, and some typed ones
  const ALL = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f',
    '237', 'ooo', 'oo2*', '2**', '2f*', 'fff', 'o∞', '2*2*2', 'o*23', '33*2∞', 'o2', '22*2222', 'o22', 'oooo', '2222*', '2*', '22*222222'].filter((t) => !!parseSignature(t).orders);

  // ---- two plane figures: do they overlap (more than touching)?
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const properCross = (a, b, c, d) => { const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b), e = 1e-9; return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e)); };
  const inside = (p, poly) => { let w = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) w = !w; } return w; };
  const shrunk = (poly, k = 0.999) => { const c = centreOf(poly); return poly.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); };
  function overlap(A, B) {
    for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (properCross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
    return shrunk(A).some((p) => inside(p, B)) || shrunk(B).some((p) => inside(p, A));
  }
  const area = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

  test('the pieces of a patch: one for each feature, and the middle where there are three or more', () => {
    const { patch, pieces } = both('o33');
    assert.equal(patch.words[0], 'P P- Q Q- a b a- b-');
    assert.deepEqual(pieces.words, ['P P- c1', 'Q Q- c2', 'a b a- b- c3', 'c1- c2- c3-']);
    assert.equal(pieces.middle, true);
    assert.deepEqual(pieces.groups.map((g) => [g.type, g.parts.length]), [['point', 2], ['handle', 1]]);
    assert.deepEqual(pieces.steps.map((s) => s.parts), [[0, 1], [2]]);
    assert.deepEqual(pieces.parts.map((p) => p.sym), ['3', '3', 'o']);
    assert.deepEqual(both('333*').pieces.words, ['P P- c1', 'Q Q- c2', 'R R- c3', 'h m! h- c4', 'c1- c2- c3- c4-']);
    assert.deepEqual(both('23∞').pieces.parts.map((p) => p.sym), ['2', '3', '∞']);
    assert.deepEqual(both('33*23').pieces.parts.map((p) => [p.type, p.e, p.sym]), [['point', 2, '3'], ['point', 2, '3'], ['rim', 4, '∗23']]);
    assert.deepEqual(both('22f').pieces.parts.map((p) => p.sym), ['2', '2', 'f']);
    // two pieces alone: no middle, one edge between them
    const two = both('oo').pieces;
    assert.equal(two.middle, false);
    assert.deepEqual(two.words, ['a1 b1 a1- b1- c1', 'a2 b2 a2- b2- c1-']);
    assert.equal(two.steps.length, 1);
    assert.deepEqual(two.parts.map((p) => p.sym), ['o₁', 'o₂']);
    // the kinds come in the patch's order: the points, the handles, the rims
    assert.deepEqual(both('oo2*').pieces.groups.map((g) => g.type), ['point', 'handle', 'rim']);
  });

  test('zipped along their gray edges, in any order, the pieces are the patch (Classification of Surfaces\' own engine)', () => {
    const cyc = (w) => { const t = w.split(' '); return t.map((_, i) => t.slice(i).concat(t.slice(0, i)).join(' ')); };
    for (const text of ALL) {
      const { patch, pieces } = both(text);
      if (!pieces) { assert.ok(patch.parts.length < 2, text); continue; }
      for (const order of [pieces.attach, pieces.attach.slice().reverse()]) {
        let st = fromWords(pieces.words);
        assert.equal(st.comps.length, pieces.N + (pieces.middle ? 1 : 0), text);
        for (const id of order) { const r = zip(st, id); assert.equal(r.info.kind, 'join', text + ' ' + id); st = r.state; }
        assert.equal(st.comps.length, 1, text);
        assert.equal(st.comps[0].rims.length, 1, text);
        const got = st.comps[0].rims[0].map((e) => e.id + (e.s > 0 ? '' : e.s < 0 ? '-' : '!')).join(' ');
        assert.ok(cyc(patch.words[0]).includes(got), `${text}: ${got} is not ${patch.words[0]} read from another corner`);
        assert.deepEqual([...zips(st).keys()].sort(), patch.order.slice().sort(), text);
      }
      // and all glued at once they are the same surface as the patch
      assert.deepEqual(census(pieces.words), census(patch.words), text);
    }
  });

  test('a surface with one feature has nothing to cut its patch into', () => {
    for (const text of ['*2222', '*', '*23∞']) { const s = parseSignature(text); if (!s.orders) continue; const patch = patchOf(featuresOf(makeModel(s))); if (patch.parts.length === 1) assert.equal(piecesOf(patch), null, text); }
    assert.equal(piecesOf({ parts: [{ type: 'rim', kind: 'crown', t0: 0, e: 5 }], tokens: ['h', 'm1!', 'm2!', 'm3!', 'h-'], edges: 5 }), null);
  });

  test('in place and settled, the pieces are the regular patch Classification of Surfaces draws', () => {
    for (const text of ALL) {
      const { patch, pieces } = both(text);
      if (!pieces) continue;
      const lay = layoutOf(pieces, 1), { pts } = regularCorners(patch.edges, 1);
      assert.equal(pts.length, patch.edges, text);
      for (const p of pieces.parts) lay.placed(p.i, 1, 1).forEach((q, k) => { const want = pts[(p.t0 + k) % patch.edges]; assert.ok(Math.hypot(q[0] - want[0], q[1] - want[1]) < 1e-12, `${text}: corner ${p.t0 + k}`); });
      // every corner keeps its angle as the patch settles: only the corners where pieces meet move, straight out
      for (let k = 0; k < patch.edges; k++) {
        const a = lay.corner(k, 0), b = lay.corner(k, 0.5), c = lay.corner(k, 1);
        assert.ok(Math.abs(Math.atan2(a[1], a[0]) - Math.atan2(c[1], c[0])) < 1e-12 && Math.abs(Math.atan2(b[1], b[0]) - Math.atan2(c[1], c[0])) < 1e-12, text);
        const meet = pieces.parts.some((p) => p.t0 === k);
        assert.ok(Math.abs(Math.hypot(a[0], a[1]) - (meet ? lay.Rm : 1)) < 1e-12, text);
      }
      assert.ok(lay.Rm >= 0.5 && lay.Rm <= 0.72, text);
    }
  });

  test('apart, no piece lies on another or on the middle, and each is clear of its place', () => {
    for (const text of ALL) {
      const { pieces } = both(text);
      if (!pieces) continue;
      const lay = layoutOf(pieces, 1), shapes = pieces.parts.map((p) => lay.placed(p.i, 0, 0)), mid = lay.middle(0);
      // listed clockwise, as the drawing wants them
      for (const s of shapes) assert.ok(area(s) < -1e-4, text + ': a piece is listed clockwise and has an inside');
      if (mid) assert.ok(area(mid) < -1e-4, text + ': the middle too');
      for (let i = 0; i < shapes.length; i++) {
        if (mid) assert.ok(!overlap(shapes[i], mid), `${text}: piece ${i} lies on the middle`);
        for (let j = i + 1; j < shapes.length; j++) assert.ok(!overlap(shapes[i], shapes[j]), `${text}: pieces ${i} and ${j} overlap`);
        // how far its zipped edge is from where it belongs, across the chord
        const clear = lay.offset[i][0] * lay.normal[i][0] + lay.offset[i][1] * lay.normal[i][1];
        assert.ok(clear >= (pieces.middle ? 0.5 * (PIECE_GAP - PIECE_NEAR) + PIECE_NEAR : PIECE_PAIR) - 1e-9, `${text}: piece ${i} is ${clear.toFixed(3)} from its place`);
      }
      assert.ok(lay.extent > 1 && lay.extent < 1 + PIECE_GAP + 1e-9, `${text}: everything within ${lay.extent.toFixed(3)}`);
      // in place, a piece and the middle share their chord exactly
      const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-12;
      if (mid) pieces.parts.forEach((p, i) => { const o = lay.placed(i, 0, 1); assert.ok(near(o[0], mid[i]) && near(o[o.length - 1], mid[(i + 1) % mid.length]), text); });
    }
  });

  test('like pieces go together: a group on one side of the middle is drawn away as one', () => {
    const { pieces } = both('o33'), lay = layoutOf(pieces, 1);
    // the two wedges: the same way but for their small spread; the handle's piece: straight out
    const d = [lay.offset[0][0] - lay.offset[1][0], lay.offset[0][1] - lay.offset[1][1]];
    assert.ok(Math.hypot(d[0], d[1]) < 2 * PIECE_NEAR + 1e-9);
    assert.ok(Math.abs(Math.hypot(lay.offset[2][0], lay.offset[2][1]) - PIECE_GAP) < 1e-12);
    // three wedges all round the middle (237): each its own way, the full gap
    const w = layoutOf(both('237').pieces, 1);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(w.offset[i][0] - PIECE_GAP * w.normal[i][0]) < 1e-12 && Math.abs(w.offset[i][1] - PIECE_GAP * w.normal[i][1]) < 1e-12);
    // the first wedge points up: the patch's first edge is on top
    assert.ok(w.normal[0][1] > 0.8);
  });

  test('what the page says of the pieces', () => {
    assert.equal(sayPieces(both('237').pieces), 'Four pieces: the middle, and round it three wedges for the cone points. First each is zipped to the middle, gray edge to gray edge.');
    assert.equal(sayPieces(both('23∞').pieces), 'Four pieces: the middle, and round it three wedges for the cone points and the cusp. First each is zipped to the middle, gray edge to gray edge.');
    assert.equal(sayPieces(both('o33').pieces), 'Four pieces: the middle, and round it two wedges for the cone points and a five-sided piece for the handle. First each is zipped to the middle, gray edge to gray edge.');
    assert.equal(sayPieces(both('oo').pieces), 'Two pieces: two five-sided pieces for the handles. First the two are zipped together, gray edge to gray edge.');
    assert.equal(sayPieces(both('o*').pieces), 'Two pieces: a five-sided piece for the handle and a band for the mirror. First the two are zipped together, gray edge to gray edge.');
    assert.match(sayPieces(both('oo2*').pieces), /^Five pieces: the middle, and round it a wedge for the cone point, two five-sided pieces for the handles and a band for the mirror\./);
    assert.match(sayPieces(both('22f').pieces), /a band for the open funnel\./);
    assert.match(sayPieces(both('33*23').pieces), /a band for the crown\./);
    assert.equal(sayJoin(both('237').pieces, 0), 'The wedges are zipped to the middle. The two coloured sides of each are a pair still to zip: a cone point.');
    assert.match(sayJoin(both('23∞').pieces, 0), /a pair still to zip: a point\.$/);
    assert.match(sayJoin(both('o33').pieces, 1), /^The five-sided piece is zipped to the middle\. Its coloured sides are two pairs still to zip: the handle\.$/);
    assert.match(sayJoin(both('333*').pieces, 1), /^The band is zipped to the middle\. Its two ends are a pair still to zip; what lies between stays open: the mirror\.$/);
    assert.equal(sayJoin(both('oo').pieces, 0), 'The two pieces are zipped together: one seam, and it is gone.');
    assert.equal(whatJoin(both('237').pieces, 0), 'the wedges to the middle');
    assert.equal(whatJoin(both('o33').pieces, 1), 'the five-sided piece to the middle');
    // no caption is longer than the four lines a phone gives it (about 58 letters a line at 448 px)
    for (const text of ALL) {
      const { patch, pieces } = both(text);
      if (!pieces) continue;
      assert.ok(sayPieces(pieces).length <= 232, `${text}: ${sayPieces(pieces).length} letters`);
      pieces.steps.forEach((_, k) => { const s = sayJoin(pieces, k) + (k === pieces.steps.length - 1 ? ' ' + sayStart(patch, true) : ''); assert.ok(s.length <= 232, `${text} step ${k}: ${s.length} letters`); });
    }
  });
}
