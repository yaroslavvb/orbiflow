// The Cut (src/carve.js). Its test on extreme shapes, the slowest of the unit suite, is in carve-extreme.test.js, so that
// `node --test` runs it beside this file; the helpers both share are in _carve-helpers.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, dist, frameToward, inv, mdot, pointOn } from '../src/hyp.js';
import { defaultState, geometry, checkState, pieces, partOf, cloneState, setTwist, setLength } from '../src/tree.js';
import { tilesWithin } from '../src/tile-walk.js';
import { cut, join, canCut, findArc, SLIP_MAX } from '../src/carve.js';
import { decode, featuresOf } from '../src/model.js';
import { locate } from '../src/tile-locate.js';
import { rng, SIGS, randomState } from './support.js';
import { copies, samePattern, pick } from './_carve-helpers.js';

test('a cut shows a hidden cut where there is one, and does not move the pattern', () => {
  const st = defaultState([3, 3, 3, 3]), before = copies(st, 3.5);
  const r = cut(st, { f: 0 }, { f: 1 });
  assert.equal(r.fresh, false);
  assert.equal(r.st.cuts[r.id].vis, 1);
  assert.equal(samePattern(before, copies(r.st, 3.5), 1e-6, 3.3), null);
  assert.deepEqual(partOf(r.st, r.id).map((s) => s.join('')).sort(), ['01', '23']);
  // the same curve, named by the other pair
  const r2 = cut(st, { f: 2 }, { f: 3 });
  assert.equal(r2.fresh, false);
});

test('a cut round another pair re-cuts the piece and does not move the pattern', () => {
  const R = rng(3);
  for (const orders of [[3, 3, 3, 3], [2, 2, 2, 3], [2, 3, 4, 5], [2, 2, 3, 3]]) {
    for (let trial = 0; trial < 8; trial++) {
      const st = trial === 0 ? defaultState(orders) : randomState(orders, R), before = copies(st, 3.2);
      for (const [a, b] of [[0, 2], [1, 2], [0, 3], [1, 3]]) {
        const r = cut(st, { f: a }, { f: b });
        assert.equal(checkState(r.st), null);
        assert.equal(samePattern(before, copies(r.st, 3.2), 1e-6, 3.0), null, `${orders.join('')} trial ${trial} pair ${a}${b}`);
        const parts = partOf(r.st, r.id).map((s) => s.join('')).sort();
        assert.ok(parts.includes([a, b].sort().join('')), `${orders.join('')}: the cut parts ${parts.join(' | ')}`);
        assert.equal(pieces(r.st).list.length, 2);
      }
    }
  }
});

test('cut after cut, any two ends of any piece, down to pairs of pants', () => {
  const R = rng(17);
  let fresh = 0, shown = 0;
  for (const orders of SIGS) {
    for (let trial = 0; trial < 5; trial++) {
      let st = trial === 0 ? defaultState(orders) : randomState(orders, R, { spread: 0.6 });
      const before = copies(st, 2.6);
      for (let step = 0; step < 12; step++) {
        const P = pieces(st), big = P.list.filter((p) => p.ends.length >= 4);
        if (!big.length) break;
        const piece = pick(R, big), x = pick(R, piece.ends);
        let y = pick(R, piece.ends);
        while (y === x) y = pick(R, piece.ends);
        assert.ok(canCut(st, x, y).ok);
        const r = cut(st, x, y);
        if (r.fresh) fresh++; else shown++;
        assert.equal(checkState(r.st), null);
        assert.equal(pieces(r.st).list.length, P.list.length + 1);
        assert.equal(samePattern(before, copies(r.st, 2.6), 2e-5, 2.4), null, `${orders.join('')} trial ${trial} step ${step}`);
        st = r.st;
      }
      const P = pieces(st);
      assert.ok(P.list.every((p) => p.ends.length === 3), 'all pieces are pairs of pants');
      assert.equal(Object.values(st.cuts).filter((c) => c.vis).length, Math.max(0, orders.length - 3));
    }
  }
  assert.ok(fresh > 20 && shown > 5, `fresh ${fresh}, shown ${shown}`);
});

test('a cut joined and made again is the same cut; sliders after a cut still give a pattern', () => {
  const R = rng(29);
  for (const orders of [[2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6], [3, 3, 3, 3]]) {
    let st = randomState(orders, R);
    const r = cut(st, { f: 0 }, { f: 2 });
    const j = join(r.st, r.id);
    assert.equal(pieces(j).list.length, 1);
    const again = cut(j, { f: 0 }, { f: 2 });
    assert.equal(again.fresh, false);
    assert.equal(again.id, r.id);
    // move the new cut: the state stays a tiling
    st = cloneState(r.st);
    setTwist(st, r.id, 0.3); setLength(st, r.id, st.cuts[r.id].len * 0.8);
    assert.equal(checkState(st), null);
    const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(4));
    assert.ok(tiles.length > 20);
  }
});

test('a cut joined and made again is the same cut also where another loop is as long', () => {
  let tried = 0;
  for (const sig of ['3333', '2345', '22222', '222222', '22233', 'iiii', '2222i', 'o33', 'o222', 'oo', 'ooo']) {
    const st = decode('#k=' + sig).st, ends = featuresOf(decode('#k=' + sig)).map((q) => q.end);
    for (const [i, x] of ends.entries()) for (const y of ends.slice(i + 1)) {
      if (!canCut(st, x, y).ok) continue;
      const r = cut(st, x, y), again = cut(join(r.st, r.id), x, y);
      assert.ok(!again.fresh && again.id === r.id, `${sig} about ${JSON.stringify(x)} and ${JSON.stringify(y)}: another cut`); tried++;
    }
  }
  assert.ok(tried > 90, `${tried} pairs`);
});

test('what cannot be cut is refused with a reason', () => {
  const st = defaultState([2, 3, 7]);
  assert.equal(canCut(st, { f: 0 }, { f: 1 }).ok, false);
  const s4 = cut(defaultState([3, 3, 3, 3]), { f: 0 }, { f: 1 }).st;
  assert.equal(canCut(s4, { f: 0 }, { f: 1 }).ok, false);
  assert.equal(canCut(s4, { f: 0 }, { f: 2 }).ok, false);
  assert.equal(canCut(s4, { f: 0 }, { f: 0 }).ok, false);
});

test('the arc found is the shortest: no copy of the other end is nearer', () => {
  const R = rng(41);
  for (const orders of [[3, 3, 3, 3], [2, 3, 4, 5, 6], [2, 2, 2, 2, 2]]) {
    for (let trial = 0; trial < 6; trial++) {
      const st = randomState(orders, R), all = copies(st, 5);
      const A = findArc(st, { f: 0 }, { f: 2 });
      let best = Infinity;
      for (const q of all[2]) best = Math.min(best, dist(A.a, q));
      assert.ok(Math.abs(best - A.d) < 1e-7, `${orders.join('')}: ${A.d} against ${best}`);
      assert.ok(Math.abs(mdot(A.line, A.line) - 1) < 1e-9);
    }
  }
});

test('of two arcs that are equally long the same one is found whatever the last digits, and it is the one on the side in sight', () => {
  // (about P and R of 3333 there are two loops of one length, and so about many two ends of a surface that is alike on either side. The last digits chose between them until Fri 25 Dec 2026: Safari's engine offered another loop
  // than Chrome's on 38 pairs of 236, and a page that was loaded again another one than before, for an address has five decimals of a Length)
  const inDisc = ([u, v, w]) => [u / (1 + w), v / (1 + w)];
  /** The arc, as the hexagon has it that the first end belongs to, and which parity the hexagon has that holds its middle. */
  const arc = (st, x, y) => {
    const { geo, a, b, d } = findArc(st, x, y), { y: home } = x.f !== undefined ? geo.home[x.f] : geo.sides[x.c][x.s], back = inv(geo.M[home]);
    return { d, home, at: [a, b].flatMap((q) => inDisc(apply(back, q))), par: () => locate(geo, pointOn(frameToward(a, b), 0.45 * d), { y: st.root, par: 0, M: geo.M[st.root] }, 6000).par };
  };
  const moved = (st, how) => { const s = cloneState(st); Object.values(s.cuts).forEach(how); return s; }, apart = (p, q) => Math.max(...p.at.map((v, i) => Math.abs(v - q.at[i])));
  let ties = 0, seams = 0;
  for (const sig of ['3333', '2345', '22222', '222222', '22233', 'iiii', '2222i', 'o33', 'oii', 'o222', 'oo', 'ooo']) {
    const st = decode('#k=' + sig).st, ends = featuresOf(decode('#k=' + sig)).map((q) => q.end);
    for (const x of ends) for (const y of ends) {
      if (x === y || !canCut(st, x, y).ok) continue;
      const own = arc(st, x, y), says = `${sig} about ${JSON.stringify(x)} and ${JSON.stringify(y)}`;
      for (const e of [-4e-15, 3e-14, 1e-9, 4e-6]) assert.ok(apart(own, arc(moved(st, (c, i) => { c.len *= 1 + (i % 2 ? -e : e); }), x, y)) < 1e-3, `${says}: another arc with the Lengths moved by ${e}`);
      // (of an arc's copies about a cone point it is the one along that hexagon, where the two are ends of it: the line between their two names in the picture, and not one that leaves for the rim)
      const hex = geometry(st).hex[own.home], [p, q] = [x, y].map((e) => hex.end[st.pants[own.home].findIndex((o) => o.f !== undefined && o.f === e.f)]);
      if (p?.P && q?.P) { seams++; assert.ok(apart(own, { at: [...inDisc(p.P), ...inDisc(q.P)] }) < 1e-6, `${says}: the arc is not where the hexagon has them`); }
      // (where there are two, a hair of a Twist makes the one shorter, and a hair to the other side the other)
      if (![1e-3, -1e-3].every((e) => arc(moved(st, (c) => { if (!(c.mir >= 0)) c.tw += e; }), x, y).d < own.d - 1e-5)) continue;
      ties++; assert.equal(own.par(), x.c !== undefined && y.c !== undefined ? 0 : 1, `${says}: it is the loop on the far side`);
    }
  }
  assert.ok(ties > 80 && seams > 15, `${ties} pairs with two arcs, ${seams} along a seam`);
});

test('every cut of a shape with a long chain is made, whatever the last digits of its lengths', { timeout: 300000 }, () => {
  // His note of Sat 12 Dec 2026, 17:54: on twelve cone points of order 2, "when I did Z2 and P2 and I press cut and
  // nothing is happening. Oh, it says the cut cannot be made exactly here. The shape is too stretched. I don't see why
  // it would be too stretched." Which cuts were refused there turned on the last digit of the lengths (here three of
  // its 28, his iPad another): each pair of pants of the chain that cuts the piece afresh was built on a place of the
  // cut before, found up to 8 along it, where that cut was known 1500 times less well than at its start; and the new
  // picture was laid on the old by a frame built on points off the plane. The class: every pair of cone points in one
  // piece of the shapes with the longest chains, his as it was and the defaults, with the lengths as they are and
  // moved in their last digits; each cut made, and the pattern not moved by a tenth of what is refused (the worst
  // here, P2+X2 of his with the lengths 3e-14 longer, moves it by 1.2e-6: a margin of 80 for another device's digits).
  const shapes = [
    ['his twelve 2s', decode('#k=222222222222&p=f6-f7-c1.f8-f9-c2.f10-f11-c3.c2-c3-c4.f4-f3-c5.f5-c5-c6.c1-c6-c7.c4-c7-c8.f2-f1-c9.c8-c9-f0&c=3.32577_0.5_0/3.32577_0_0/3.32577_0_0/6.02549_0.5_0/3.32577_0_1/5.10675_0_0/6.50212_0_0/5.10675_0_0/3.32577_0_2&v=7_0.5482088905_1.6649940405_-1.6380763713').st, [0, -2, 1]],
    ['twelve 2s', defaultState(Array(12).fill(2)), [0]],
    ['five 2s and five 3s', defaultState([2, 2, 2, 2, 2, 3, 3, 3, 3, 3]), [0]],
  ];
  const refused = [];
  let made = 0, worst = 0;
  for (const [name, st0, nudges] of shapes) for (const k of nudges) {
    const st = cloneState(st0);
    for (const c of Object.values(st.cuts)) c.len *= 1 + k * 3e-14;
    for (let a = 0; a < st.orders.length; a++) for (let b = a + 1; b < st.orders.length; b++) {
      if (!canCut(st, { f: a }, { f: b }).ok) continue;
      let r;
      try { r = cut(st, { f: a }, { f: b }); } catch (e) { refused.push(`${name}${k ? ` x(1${k > 0 ? '+' : ''}${k * 3}e-14)` : ''} ${a}+${b}: ${e.message}`); continue; }
      assert.equal(checkState(r.st), null);
      if (r.fresh) worst = Math.max(worst, r.slip);
      made++;
    }
  }
  assert.deepEqual(refused, []);
  assert.ok(worst < SLIP_MAX / 10, `the pattern slipped by ${worst.toExponential(1)}`);
  assert.ok(made > 180, `made ${made}`);
});
