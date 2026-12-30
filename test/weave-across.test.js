// weave-across.test.js — the Weave that the page shows of a hyperbolic surface is one at every Length and every Twist: two of its bands cross, each seven tenths of a full one at the least (src/weave-across.js; src/page-weave.js, weaveOn).
//
// Until Tue 29 Dec 2026 a band went by the shortest closed line of the surface alone. As a slider made one line very short all the others left with it: each of the 79 sliders of the catalogue came to Lengths with bands side by side and
// nothing across them, and `fff`, all ends, opened so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMOUS } from '../src/famous-data.js';
import { WEAVE } from '../src/flat-weave.js';
import { cutsOf, doCut, featuresOf, makeModel, parseSignature, piecesOf, rangeOf, setLen, setTw } from '../src/model.js';
import { createPageWeave, looseWeave, weaveOn } from '../src/page-weave.js';
import { scene } from '../src/pattern.js';
import { areaOfState, funnelled } from '../src/tree.js';
import { turnOf } from '../src/weave-across.js';
import { bandOf, isLone, plainOf, weave } from '../src/weave.js';
import { crossOf } from '../src/weaving.js';
import { rng } from './support.js';

const made = (sig) => makeModel(parseSignature(sig)), hasTwist = (c) => c.mir === undefined && c.cross === undefined && c.arc === undefined;
/** The page's own hyperbolic surfaces, by name. */
const LISTED = [...new Set(FAMOUS.entries.map((e) => e.sig))].filter((sig) => made(sig).kind === 'H');
/** And others that one may type: cones, cusps, funnels, handles, crosscaps, mirrors with corners up to six. */
const TYPED = '972f×× oofff *5∞75 f*∞5 63f*2 22f× 2∞** ∞3**3 ∞*7∞ **2 9f*∞ oo72 4ff o24 *552 46× 92f*5243 f×× *2732 364× 2f××× 6*22 *∞37*432 o** *52*2 2f× o* f××× 3×× *2∞7 *37∞7 *2* ×××× ff** *2|*|* *|*|*|* fffff'.split(' ');

/** The bands of a weave: each class with its share of a full band. */
const bandsOf = (W) => W.classes.map((c, k) => ({ c, s: bandOf(W, k).half / W.W0 })).filter(({ s }) => s > 0);
/** How much of a full band the narrower one has of the best two that cross; a line that crosses itself does so alone. */
function wovenAt(W) {
  const on = bandsOf(W);
  let best = 0;
  on.forEach((a, i) => { for (const b of on.slice(i)) { const s = Math.min(a.s, b.s); if (s > best && (a === b ? !a.c.simple : crossOf(W, a.c, b.c))) best = s; } });
  return best;
}
const words = (W) => bandsOf(W).map(({ c, s }) => `${c.len.toFixed(3)}${c.simple ? '' : ' (across itself)'} at ${s.toFixed(2)}`).join(', ');
/** By how much the page narrows all the bands of a small surface, by the length that they are measured by (page-weave.js, WEAVE_NARROW). */
const narrowed = (unit) => Math.min(1, (0.032 * unit) / WEAVE.W0);
/** What a weave draws, for one to be set beside another: its bands, or those that have more than `least` of a full one. */
const drawn = (W, least = 0) => bandsOf(W).filter(({ s }) => s > least).map(({ c, s }) => `${c.len.toFixed(7)} ${c.simple} ${s.toFixed(6)}`).sort();
/** The weave as the shortest line alone has it, which was the page's own. */
function byTheShortest(m) {
  const W = weave(m, null, funnelled(m.st) ? { ...WEAVE, CUT: 2.35, FADE0: 1.55 } : WEAVE);
  return isLone(W) ? looseWeave(m) : W;
}
/** A surface with no area has one closed line and no other: a funnel's waist, the core of a Möbius band, the segment between two points of order two. */
const hasOneLine = (m) => areaOfState(m.st) < 1e-9;

/** The surface m, with its slider `id` at the Lengths and Twists given: calls see(W, where) at each. */
function along(m, { id, ...cut }, lengths, twists, see) {
  for (const L of lengths) for (const tw of hasTwist(cut) ? twists : [0]) { setLen(m, id, L); if (hasTwist(cut)) setTw(m, id, tw); see(weaveOn(m), `Length ${L.toFixed(2)}, Twist ${tw} of cut ${id}`); }
}
/** The weave W of m has two bands that cross, and is no scribble: no more bands, taken together, than it had by the shortest line alone, or seven, and one for each pair of pants. (By the lengths alone what crosses a short line would have brought forty) */
function isWoven(m, W, at) {
  const s = wovenAt(W), all = (V) => bandsOf(V).reduce((sum, b) => sum + b.s, 0);
  assert.ok(s >= 0.7, `${at}: two bands that cross have ${s.toFixed(2)} of a full one at the best; there are ${words(W)}`);
  assert.ok(all(W) <= 7 + m.st.pants.length || all(W) <= all(byTheShortest(m)) + 1e-6, `${at}: a scribble, ${words(W)}`);
}

test('on every surface of the catalogue, at every Length and Twist, two bands cross, and there are not many; Play has the lines that it had', () => {
  const alone = [];
  let states = 0, sliders = 0;
  for (const sig of LISTED) {
    const m = made(sig);
    if (hasOneLine(m)) { assert.equal(weaveOn(m).classes.length, 1, sig); alone.push(sig); continue; }
    isWoven(m, weaveOn(m), `${sig} as it opens`);
    for (const cut of cutsOf(m)) {
      const { lo, hi } = rangeOf(m, cut.id), a = made(sig);
      sliders++;
      along(a, cut, [lo, 0.8, 1.2, 1.7, 2.5, 3.5, 5, hi], [0, 0.13, 0.5], (W, at) => {
        states++;
        isWoven(a, W, `${sig}, ${at}`);
        if (states % 5 === 0) assert.deepEqual(drawn(plainOf(W)), drawn(weave(a, null, { ...WEAVE, CUT: W.CUT, FADE0: W.opt.FADE0 })), `${sig}, ${at}: what Play goes by`);
      });
    }
  }
  assert.ok(sliders >= 78 && states > 1100, `${sliders} sliders, ${states} states`);
  assert.deepEqual(alone, ['ff', '22f']);
});

test('and on surfaces that one types, with up to three cuts of one\'s own', () => {
  const R = rng(5);
  let states = 0, cuts = 0;
  for (const sig of TYPED) {
    const m = made(sig);
    assert.ok(m.kind === 'H' && !hasOneLine(m), sig);
    isWoven(m, weaveOn(m), `${sig} as it opens`);
    for (let n = 0; n < 3; n++) {
      const all = cutsOf(m), cut = all[Math.floor(R() * all.length)];
      if (cut) { const { lo, hi } = rangeOf(m, cut.id); along(m, cut, [[lo, 1.1, 3.4, hi][Math.floor(R() * 4)]], [R() - 0.5], (W, at) => { states++; isWoven(m, W, `${sig} after ${n} cuts, ${at}`); }); }
      const open = piecesOf(m).find((p) => p.ends.length >= 4);
      if (!open) continue;
      const i = Math.floor(R() * open.ends.length), j = (i + 1 + Math.floor(R() * (open.ends.length - 1))) % open.ends.length;
      try { doCut(m, open.ends[i], open.ends[j]); cuts++; } catch { /* (too long a cut, or none there) */ }
      isWoven(m, weaveOn(m), `${sig} after ${n + 1} cuts`);
    }
  }
  assert.ok(states > 80 && cuts > 20, `${states} states, ${cuts} cuts`);
});

test('what was a weave as it opens is that weave still, line by line and as wide; the others have become one', () => {
  const changed = [];
  for (const sig of LISTED) {
    const m = made(sig), was = byTheShortest(m), now = weaveOn(m);
    if (hasOneLine(m) || wovenAt(was) >= 0.7) { assert.deepEqual(drawn(now), drawn(was), sig); assert.equal(narrowed(now.unit ?? now.lmin), narrowed(was.lmin), `${sig}: as narrow as it was`); } else { isWoven(m, now, sig); changed.push(sig); }
  }
  // (three of them had two bands that crossed, the narrower with less than that)
  assert.deepEqual(changed.sort(), ['222f', '22∗∞', '2∗32', 'fff', 'ffff', 'ff∞', 'o2', '∗22∗', '∗|∗|∗'].sort());
});

/** Takes a slider of the surface m through the values given, as the page does: the lines in hand are followed, and looked for anew where they may not do any more. How much a band changes in a step, and how often it looked. */
function pulled(m, set, values, name) {
  const out = { leap: 0, at: '', walks: 0 };
  let W = null, was = null;
  values.forEach((v, i) => {
    const keys = W?.classes.map((c) => c.key), at = `${name} ${v.toFixed(3)}`;
    set(v); W = weaveOn(m, W);
    if (i) { assert.equal(W.fresh, false, `${at}: the frame waited for a walk`); assert.deepEqual(W.classes.map((c) => c.key), keys, at); }
    if (W.stale >= 1) { W = weave(m, null, { was: W }); out.walks++; }
    const now = new Map(bandsOf(W).map(({ c, s }) => [c.key, s]));
    for (const k of new Set([...now.keys(), ...(was ?? now).keys()])) {
      const x = (was ?? now).get(k) ?? 0, y = now.get(k) ?? 0;
      if (Math.abs(y - x) > out.leap) { out.leap = Math.abs(y - x); out.at = `${at}: a band from ${x.toFixed(2)} to ${y.toFixed(2)} of a full one`; }
    }
    was = now;
    isWoven(m, W, `${at}, followed`);
    if (i % 80 === 40) assert.deepEqual(drawn(W), drawn(weaveOn(m)), `${at}: followed, and looked for anew`);
  });
  return out;
}
const steps = (from, to, by) => { const n = Math.round((to - from) / by); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); };

test('under a Length no band leaps and no frame waits for a walk: in a hundredth of it none changes by more than 0.08 of a full one', (t) => {
  // (two handles, one with a cone point, a crosscap, a mirror, all ends, and ends beside points of order two. Then those on which the first drafts of the rule leapt: where a line is crossed by one that runs square to two mirrors, where
  // the first two that cross are longer than a walk goes, and where the shortest of all has one side)
  for (const [sig, nth = 0] of [['oo'], ['o3'], ['23×'], ['23∗'], ['fff'], ['222f'], ['5f∗'], ['f*376', 2], ['9f*∞', 1], ['93*42'], ['*|*|*6|*3', 4], ['o×']]) {
    const m = made(sig), { id } = cutsOf(m)[nth], { lo, hi } = rangeOf(m, id), all = steps(lo, hi, 0.01), p = pulled(m, (v) => setLen(m, id, v), all, `${sig}, Length of cut ${id}`);
    t.diagnostic(`${sig}: ${all.length} steps, ${p.walks} walks, at the most ${p.leap.toFixed(3)}. ${p.at}`);
    assert.ok(p.leap <= 0.08, p.at);
    assert.ok(p.walks <= all.length / 5, `${sig}: ${p.walks} walks in ${all.length} steps`);
  }
});

test('nor under a Twist, in a thousandth of it, where the cut is no longer than 3.5', (t) => {
  for (const [sig, L] of [['oo', 1.2], ['oo', 3.5], ['o3', 3.5], ['222f', 3.5]]) {
    const m = made(sig), { id } = cutsOf(m)[0];
    setLen(m, id, L);
    const p = pulled(m, (v) => setTw(m, id, v), steps(-0.5, 0.5, 0.001), `${sig}, Length ${L}, Twist`);
    t.diagnostic(`${sig} at ${L}: ${p.walks} walks, at the most ${p.leap.toFixed(3)}. ${p.at}`);
    assert.ok(p.leap <= 0.1, p.at);
  }
});

test('a line that crosses itself does not flick in and out under the Twist of a long cut, as the lines of a fan take turns', () => {
  // (o∗∞ and of with a cut five long: it lies across a tiny line, and so does the line beside it in the fan, which crosses the mirror, or runs past the funnel, too. A draft of the rule asked which of the two had the band, and in four
  // thousandths of the Twist the line that crosses itself went from 0.62 of a band to none)
  for (const sig of ['o∗∞', 'of']) {
    const m = made(sig), { id } = cutsOf(m)[0];
    setLen(m, id, 5);
    const has = steps(-0.012, 0.012, 0.001).map((tw) => { setTw(m, id, tw); return Math.max(0, ...bandsOf(weaveOn(m)).filter(({ c }) => !c.simple).map(({ s }) => s)); });
    assert.ok(Math.min(...has) > 0.5 && Math.max(...has) - Math.min(...has) < 0.05, `${sig}: ${has.map((s) => s.toFixed(2)).join(' ')}`);
  }
});

test('the bands are the surface\'s own: a Cut changes none of them, but across a line under half a unit long, where the page\'s cut has the band', () => {
  // (a line that is longer than a walk goes is known where it is a cut: there one may come with a Cut that has less than a hundredth of a band)
  const R = rng(11);
  let cuts = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', 'o∞∞', '333∗', '∗222222', 'ffff', '972f××']) for (let n = 0; n < 4; n++) {
    const m = made(sig);
    for (const c of cutsOf(m)) if (n) { setLen(m, c.id, 1 + 3 * R()); if (hasTwist(c)) setTw(m, c.id, R() - 0.5); }
    const was = weaveOn(m), open = piecesOf(m).find((p) => p.ends.length >= 4);
    if (!open || was.lmin < 0.5) continue;
    try { doCut(m, open.ends[n % 2], open.ends[2 + (n % 2)]); } catch { continue; }
    assert.deepEqual(drawn(weaveOn(m), 0.01), drawn(was, 0.01), `${sig}, ${n}: after a Cut`);
    cuts++;
  }
  assert.ok(cuts >= 20, `${cuts} cuts`);
});

test('to find them takes no more than half as much again as it did, in the middle of the catalogue, and nowhere so much that a walk is cut short', () => {
  const more = [];
  for (const sig of LISTED) {
    const m = made(sig);
    if (m.st.elementary || !cutsOf(m).length) continue;
    const now = weaveOn(m), was = byTheShortest(m);
    more.push(now.walk.tiles / was.walk.tiles);
    for (const { id } of cutsOf(m)) for (const L of [0.6, 7]) { const a = made(sig), { lo, hi } = rangeOf(a, id); setLen(a, id, Math.max(lo, Math.min(hi, L))); const W = weaveOn(a); assert.ok(W.capped !== 'tiles' && W.capped !== 'classes' && W.walk.dropped === 0, `${sig}, cut ${id} at ${L}: ${W.capped}, ${W.walk.dropped} dropped`); }
  }
  more.sort((a, b) => a - b);
  assert.ok(more[more.length >> 1] <= 1.5, `in the middle ${more[more.length >> 1].toFixed(2)} times as many tiles`);
});

test('while a slider moves the weave in hand says how far to look: one search does where a surface that is opened there takes two or three, and it finds the same', () => {
  let slid = 0, opened = 0;
  for (const sig of ['oo', 'ooo', 'o33', '∗2223', '∗3333', '333∗∞', '23∗', 'fff']) for (const L of [0.8, 1.7, 2.3, 3.5, 5, 6.5]) {
    const m = made(sig), { id } = cutsOf(m)[0];
    setLen(m, id, L);
    const was = weaveOn(m);
    setLen(m, id, 1.05 * L);
    const now = weave(m, null, { was }), anew = weaveOn(m);
    assert.deepEqual(drawn(now), drawn(anew), `${sig} at ${1.05 * L}`);
    slid += now.walk.tiles; opened += anew.walk.tiles;
  }
  assert.ok(slid < 0.9 * opened, `${slid} tiles walked through, and ${opened} by surfaces opened there`);
});

test('the Kagome, which goes by the same lines, does not go black at a stroke where one of its two bands has no width for a while', () => {
  // (23∗ between Lengths 2.34 and 2.9, where the line that is pulled has no band, and ff∞ from 6.12 on. The page took such a weave for one of lines that cross themselves alone, which has no Kagome, and drew none of it)
  for (const [sig, from, to] of [['23∗', 2, 3.2], ['ff∞', 5.8, 6.5]]) {
    const m = made(sig), { id } = cutsOf(m)[0], feats = featuresOf(m), noop = () => {}, drawn = [];
    const { wv, weaveOf } = createPageWeave({ page: { view: { m, feats, featAt: new Map(feats.map((x) => [x.key, x])) }, print: { kind: 'kagome' } }, getDisc: () => ({ sightOf: () => Infinity }), getTimes: () => ({}), ensureGeoFresh: noop, woven: noop, say: noop, markDirty2AndRequest: noop }, { sceneRadius: () => 4 });
    for (const L of steps(from, to, 0.02)) { setLen(m, id, L); weaveOf(scene(m, 4), new Set()); drawn.push(new Map(wv.picked.flatMap((p) => p.classes).map((c) => [c.key, c.drawn]))); }
    drawn.forEach((now, i) => {
      assert.ok(Math.max(0, ...now.values()) > 0.9, `${sig}, step ${i}: no band at all`);
      if (i) for (const k of new Set([...now.keys(), ...drawn[i - 1].keys()])) assert.ok(Math.abs((now.get(k) ?? 0) - (drawn[i - 1].get(k) ?? 0)) < 0.2, `${sig}, step ${i}: a band from ${drawn[i - 1].get(k)} to ${now.get(k)}`);
    });
  }
});

test('a line that crosses a short one is hardly longer with a turn more round it, and by how much is known: so of a fan one line is chosen, and by degrees', () => {
  // (the handle with a cusp: with no Twist the squarest line across a cut that is `a` long, and those with a turn more one way and the other. Half of each and half a turn are the sides of a right triangle, and turnOf is what is left of
  // that where the line across is long)
  const m = made('o∞'), { id } = cutsOf(m)[0];
  for (const a of [0.6, 1.2]) {
    setLen(m, id, a); setTw(m, id, 0);
    const W = weave(m, null, { CUT: 5.2 / a }), cut = W.classes.find((c) => c.cut === id), [across, left, right] = W.classes.filter((c) => c.simple && c !== cut && crossOf(W, c, cut)).sort((p, q) => p.len - q.len), more = left.len - across.len;
    assert.ok(Math.abs(left.len - right.len) < 1e-9 && Math.abs(Math.cosh(left.len / 2) - Math.cosh(a / 2) * Math.cosh(across.len / 2)) < 1e-9, `${a}: ${across.len}, ${left.len}, ${right.len}`);
    assert.ok(more > turnOf(a) && more < 1.2 * turnOf(a), `${a}: ${more.toFixed(4)} longer, and a turn is ${turnOf(a).toFixed(4)}`);
  }
});
