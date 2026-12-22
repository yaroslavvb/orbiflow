// A figure that was cut comes together before its sheet opens (src/unfold-gather.js): no first leg fades from one shape to
// another, whatever was done to the figure before.
//
// His words of Fri 11 Dec 2026, 20:54: "The transition is clunky. I need smooth transitions for all examples". The starts
// had been mended for the figure that a surface opens with. 3333 cut in two balls with the scissors, or joined again after
// a Twist, still faded: the two balls through the pillow. The class is every surface that can be cut, from the catalogue's
// own list, in one cut and in as many as it takes, twisted, and joined again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeOnFigure } from '../src/unfold-figure.js';
import { gatherOf } from '../src/unfold-gather.js';
import { build, retarget } from '../src/figure-layout.js';
import { keyOf } from '../src/figure-sizes.js';
import { planCut, planJoin } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { canCutM, cutsOf, doCut, doJoin, encode, featuresOf, makeModel, parseSignature, piecesOf, setTw } from '../src/model.js';
import { CATALOGUE, keptSurface, plainFade, unfoldKeyOf, len, sub } from './_unfold-start-helpers.js';

const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
/** The first two features that the scissors take, of those given; null where there are none. */
const pairOf = (m, skip = 0) => { const F = featuresOf(m).filter((f) => f.end); let n = 0; for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) { try { if (canCutM(m, F[i].end, F[j].end).ok && n++ >= skip) return [F[i].end, F[j].end]; } catch { /* not these two */ } } return null; };
/** A surface as the page has it after some cuts: { m, L, ids }. */
function cutUp(sig, { most = 1, skip = 0, tw = 0, rejoin = false } = {}) {
  const m = makeModel(parseSignature(sig)), ids = [];
  let L = build(viewOf(m));
  for (let k = 0; k < most; k++) {
    const pair = pairOf(m, k ? 0 : skip);
    if (!pair) break;
    const { id } = doCut(m, ...pair);
    L = planCut(L, viewOf(m), { x: keyOf(pair[0]), y: keyOf(pair[1]), id }).pop().to; ids.push(id);
  }
  if (tw) { for (const id of ids) setTw(m, id, tw); L = retarget(L, viewOf(m)); }
  if (rejoin) for (const id of ids.slice().reverse()) { doJoin(m, id); L = planJoin(L, viewOf(m), id).pop().to; }
  return { m, L, ids };
}
/** The surfaces of the catalogue that the scissors part and that have an unfolding. */
const CUT = CATALOGUE.filter((s) => { if (!unfoldKeyOf(makeModel(parseSignature(s)))) return false; const { L, ids } = cutUp(s); return ids.length > 0 && Object.keys(L.pieces).length > 1; });
const starts = (sig, { m, L }) => { const { S } = keptSurface(sig), feats = featuresOf(m), here = placeOnFigure(S, { pose: pose(L, viewOf(m)), feats }), g = gatherOf(m, L); return { S, feats, here, g, whole: g ? placeOnFigure(S, { pose: g.pose, feats }) : null }; };

test('every surface that the scissors part comes together into a figure its sheet starts on: cut once, cut elsewhere, cut up, twisted, and joined again after a Twist', () => {
  assert.ok(CUT.length >= 19 && ['2222', '3333', '222f', '333*i', 'iiii', 'oo', 'ffff'].every((s) => CUT.includes(s)), `surfaces that part: ${CUT.join(' ')}`);
  let faded = 0, n = 0;
  for (const s of CUT) for (const [name, how] of Object.entries({ cut: {}, 'cut elsewhere': { skip: 1 }, 'cut up': { most: 5 }, twisted: { tw: 0.3 }, 'joined again': { tw: 0.3, rejoin: true } })) {
    const c = cutUp(s, how);
    if (!c.ids.length) continue;
    const { here, g, whole } = starts(s, c);
    n++;
    if (!plainFade(here)) continue;                                           // (its sheet starts on it as it stands)
    faded++;
    assert.ok(g, `${s}, ${name}: it does not come together`);
    assert.ok(whole && !plainFade(whole), `${s}, ${name}: the sheet fades in beside the figure it came together in`);
    assert.ok(g.seconds > 0.4 && g.seconds < 2.2 + 1e-9, `${s}, ${name}: in ${g.seconds.toFixed(2)} s`);
  }
  assert.ok(n > 70 && faded > 60, `states ${n}, of which ${faded} had a fade of two shapes`);
});

test('on the way the figure starts as it stands, ends as the surface opens, goes by small steps, and stays in its frame; the surface and its layout are left as they are', () => {
  for (const [s, how] of [['3333', {}], ['3333', { tw: 0.3 }], ['3333', { tw: 0.3, rejoin: true }], ['2345', { skip: 1 }], ['22222', { most: 5 }], ['222222', { most: 5 }], ['222f', {}], ['333*i', {}], ['oo', { most: 2 }]]) {
    const { m, L } = cutUp(s, how), name = `${s} ${JSON.stringify(how)}`, was = encode(m) + JSON.stringify(L), g = gatherOf(m, L), now = pose(L, viewOf(m)), home = keptSurface(s).fig.pose;
    const at = (x) => { const q = g.at(x); return { p: pose(q.layout, q.view), f: q.frame }; }, first = at(0), last = at(1);
    assert.equal(JSON.stringify(first.p.pieces), JSON.stringify(now.pieces), `${name}: it begins as it stands`);
    assert.ok(len(sub(first.f.c, now.centre)) < 1e-9 && Math.abs(first.f.r - now.radius) < 1e-9, `${name}: in its own frame`);
    assert.equal(last.p.pieces.length, 1, `${name}: one ball`);
    assert.ok(len(sub(last.f.c, g.pose.centre)) < 1e-9 && Math.abs(last.f.r - g.pose.radius) < 1e-9, `${name}: in the whole figure's frame`);
    if (!home.tubes || !home.tubes.length) for (const e of home.pieces[0].ends) { const q = last.p.pieces[0].ends.find((x) => x.f === e.f && x.kind === e.kind); assert.ok(q && len(sub(q.dir, e.dir)) < 1e-6, `${name}: an end stands elsewhere than when the surface opens`); }
    // the tips, the balls' middles and the necks from one frame of the screen to the next (60 a second)
    const n = Math.ceil(60 * g.seconds), tips = (p) => { const o = new Map(); for (const q of p.pieces) for (const e of q.ends || []) if (e.tip && Number.isInteger(e.f)) o.set(e.f, e.tip); return o; };
    let before = first, most = 0, out = 0;
    for (let i = 1; i <= n; i++) {
      const q = at(i / n), A = tips(before.p), B = tips(q.p);
      for (const [f, t] of A) if (B.has(f)) most = Math.max(most, len(sub(B.get(f), t)) / q.f.r);
      for (const b of q.p.pieces) if (b.R) out = Math.max(out, (len(sub(b.c, q.f.c)) + b.R) / q.f.r);
      before = q;
    }
    assert.ok(most < 0.12, `${name}: a cone point goes ${most.toFixed(3)} of the picture's radius in one frame`);
    assert.ok(out < 1.03, `${name}: a ball stands ${out.toFixed(2)} times as far out as the picture reaches`);
    assert.equal(encode(m) + JSON.stringify(L), was, `${name}: the surface or its layout was changed`);
  }
});

test('a figure that stands as its surface opens has nothing to gather, nor has one the scissors do not part', () => {
  for (const s of CATALOGUE) {
    const m = makeModel(parseSignature(s)), L = build(viewOf(m));
    // (an odd number of points past ten is laid out on one ring first: none of the catalogue has so many)
    assert.equal(gatherOf(m, L), null, s);
  }
  assert.equal(gatherOf(null, null), null);
});

test('more points than six: the sheet starts on the figure, also where every other point stands before the picture\'s plane or behind it', () => {
  // (bestMatch gave up past six points, and the page stands more than ten in two rows, 20 degrees before the plane and behind)
  for (const s of ['2222222', '2222222222', '222222222222', '*2222222', '*iiiiiii']) assert.ok(!plainFade(keptSurface(s).pl) && keptSurface(s).pl.sets, `${s}: the sheet fades in beside the page's figure`);
  // 11: two of its points stand one over the other, and it is laid out first
  const m = makeModel(parseSignature('22222222222')), { whole, here } = starts('22222222222', { m, L: build(viewOf(m)) });
  assert.ok(plainFade(here) && whole && !plainFade(whole), '22222222222');
});
