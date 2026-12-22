// middle-pair.test.js — a surface of handles and ends with a funnel among them is built standing on the pair of pants
// in the middle of its tree, on the closed geodesic through that pair's body.
//
// His note of Sun 6 Dec 2026, 13:24, at oof (two handles and a funnel): "the default view is actually the animation
// is quite blurry and seems to have wrong scale ... So either improve the rendering or change the, the default
// starting position for that shape when I switch to that shape". It stood on its first pair, its first handle's own,
// with the middle of the picture on that handle's waist (tree.js: defaultState, standsMid, funnelView, bodyLine).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, settle, recentre, viewToken, encode, decode, funnelDepth } from '../src/model.js';
import { geometry, middlePair, standsMid, bodyLine, lineUnder, closedLines, alongFunnel, funnelAt, checkState, MID } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { ORIGIN, mul, tx, turnAbout, mdot, apply, toOrigin, footOn } from '../src/hyp.js';

const model = (t) => makeModel(parseSignature(t));
const push = (m) => { shift(m, mul(turnAbout([0.3, 0.2, Math.sqrt(1 + 0.13)], 0.7), tx(0.9))); settle(m); };
const off = (l) => Math.abs(Math.asinh(mdot(ORIGIN, l.n)));
/** How far the middle of the pair the picture stands on is from the middle of the picture. */
const pairOff = (m) => { const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre); return Math.acosh(Math.max(1, c[2])); };
/**
 * Do two view tokens say the same picture: the same pair, and the numbers within 1e-5? (An address writes a sphere's
 * cut lengths to a few places, so a page opened on it differs from the page opened on the symbol in the seventh.)
 */
const sameTok = (a, b) => { const x = a.split('_'), y = b.split('_'); return x.length === y.length && x[0] === y[0] && x.every((v, j) => !j || Math.abs(Number(v) - Number(y[j])) < 1e-5); };
/** The same state seen from the middle of the pair it stands on. */
const fromPair = (m) => { const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre); return geometry({ ...m.st, view: mul(toOrigin(c), m.st.view) }); };

// the surface; the pair it is built standing on
const MIDDLE = [['oof', 2], ['ooff', 2], ['ooof', 3], ['offf', 1], ['offff', 1], ['oooff', 3], ['oof*', 2], ['oxxf', 1]];
// left as they open: on the first pair (ooooooo and oooooo on the top of their balanced tree, as since 4 Dec)
const LEFT = ['oo', 'ooo', 'oooo', 'ooooo', 'of', 'off', 'ofx', 'of*', 'o2f', 'o33f', 'oo*', 'o*', 'fff', '22f', '2222f', '33ff'];

test('middlePair: the pair of pants whose farthest pair is nearest; the first of several; 0 for a tree of one or two pairs, or in two parts', () => {
  const f = (k) => ({ f: k }), c = (k) => ({ c: k });
  const chain = (n) => Array.from({ length: n }, (_, j) => [j ? c(j) : f(90), f(j), j < n - 1 ? c(j + 1) : f(91)]);
  assert.equal(middlePair({ pants: chain(1) }), 0);
  assert.equal(middlePair({ pants: chain(2) }), 0);
  assert.equal(middlePair({ pants: chain(3) }), 1);
  assert.equal(middlePair({ pants: chain(4) }), 1, 'of two as near, the first');
  assert.equal(middlePair({ pants: chain(5) }), 2);
  assert.equal(middlePair({ pants: chain(7) }), 3);
  // (a star: three pairs that all open from a fourth, listed last)
  assert.equal(middlePair({ pants: [[f(0), f(1), c(1)], [f(2), f(3), c(2)], [f(4), f(5), c(3)], [c(1), c(2), c(3)]] }), 3);
  // (a handle's own pair has its waist twice: that joins it to no other pair)
  assert.equal(middlePair({ pants: [[{ c: 1, s: 0 }, { c: 1, s: 1 }, c(4)], [{ c: 2, s: 0 }, { c: 2, s: 1 }, c(5)], [c(4), c(5), c(3)]] }), 2);
  // (in two parts: no pair reaches every other)
  assert.equal(middlePair({ pants: [[f(0), f(1), c(1)], [c(1), f(2), f(3)], [f(4), f(5), c(2)], [c(2), f(6), f(7)]] }), 0);
  // (a chain of three and a pair by itself: the lone pair has nothing far from it, and is not the middle of anything)
  assert.equal(middlePair({ pants: [...chain(3), [f(7), f(8), f(9)]] }), 0);
});

test('a surface of handles and ends with a funnel among them, and no cone point, is built standing on its middle pair; the others as they were', () => {
  for (const [t, y] of MIDDLE) {
    const m = model(t);
    assert.equal(checkState(m.st), null, t);
    assert.equal(m.st.home, y, `${t}: built standing on its pair ${y}`);
    assert.equal(m.st.root, y, `${t}: and the picture is on that pair`);
    assert.equal(middlePair(m.st), y, `${t}: which is the middle one`);
    assert.equal(standsMid(m.st, m.st.home), true, t);
  }
  for (const t of LEFT) {
    const m = model(t);
    assert.equal(m.st.home, 0, `${t}: built standing on its first pair`);
    assert.equal(standsMid(m.st, m.st.home), false, t);
  }
  // (the closed surfaces of three handles and more have a middle pair too, and are left on the first: the shared
  // pane cuts its tile about the pair the picture stands on, and about the middle pair of ooo the tile does not close)
  assert.ok(middlePair(model('ooo').st) > 0 && middlePair(model('oooo').st) > 0);
  assert.equal(model('ooooooo').st.home, 11);
  assert.equal(model('oooooo').st.home, 9);
  assert.equal(standsMid(model('ooooooo').st, 11), false, 'one of six features and more stands by its own rule');
  // (asked of another pair than the middle one: no)
  assert.equal(standsMid(model('oof').st, 0), false);
  assert.equal(standsMid(model('oof').st, 1), false);
  // (a closed surface asked of its middle pair: no, it has no funnel)
  assert.equal(standsMid(model('ooo').st, middlePair(model('ooo').st)), false);
  assert.equal(standsMid(model('oooo').st, middlePair(model('oooo').st)), false);
  assert.equal(standsMid(null), false);
});

test('such a surface opens on the shortest closed geodesic through the body of its middle pair, upright, with that pair in the middle of the picture', () => {
  for (const [t] of MIDDLE) {
    const m = model(t);
    assert.ok(m.st.view.every(Number.isFinite), t);
    // (the middle of the picture is on a line, upright: an end straight up, the other straight down)
    const l = lineUnder(m.geo);
    assert.ok(l, `${t}: the middle is on a closed geodesic`);
    const ends = [l.to, l.from].sort((a, b) => b[1] - a[1]);
    assert.ok(Math.abs(ends[0][0]) < 1e-9 && Math.abs(ends[0][1] - 1) < 1e-9, `${t}: an end straight up (${ends[0]})`);
    assert.ok(Math.abs(ends[1][0]) < 1e-9 && Math.abs(ends[1][1] + 1) < 1e-9, `${t}: the other straight down (${ends[1]})`);
    assert.equal(alongFunnel(m.geo, l), false, `${t}: not along a funnel`);
    assert.equal(funnelAt(m.geo), null, `${t}: the middle is in no funnel`);
    assert.equal(funnelDepth(m), -Infinity, t);
    // (the middle pair is in the middle: within a hundredth of a unit, where it was two units off)
    assert.ok(pairOff(m) < 0.01, `${t}: the pair's middle is ${pairOff(m)} from the picture's`);
    // (seen from the pair's middle, it is the shortest of the lines that pass within MID.NEAR of it)
    const g = fromPair(m), b = bodyLine(g);
    assert.ok(b && Math.abs(b.len - l.len) < 1e-6, `${t}: the line through the pair's body, ${b && b.len} against ${l.len}`);
    assert.ok(b.off <= MID.NEAR && b.len <= MID.LONG, t);
    for (const k of closedLines(g, MID.REACH)) if (off(k) <= MID.NEAR && !alongFunnel(g, k)) assert.ok(k.len > b.len - 1e-6, `${t}: a shorter one through the body, ${k.len} against ${b.len}`);
    // (the shortest closed geodesic of all is a handle's waist, and it is far from there: the reason for the rule)
    const waists = closedLines(g, 5.5).filter((k) => k.len < 2.1);
    assert.ok(waists.length >= 1 && waists.every((k) => off(k) > 1.5), `${t}: the waists are ${waists.map((k) => off(k).toFixed(2))} off`);
    // (a slide along the line by its length lays the pattern on itself)
    const far = [0, Math.sinh(l.len), Math.cosh(l.len)];
    const a = locate(m.geo, ORIGIN), z = locate(m.geo, far);
    if (a && z) assert.equal(a.y, z.y, `${t}: the line's length brings its point to its own copy`);
  }
  // (going up along that line, and down, the middle never comes into a funnel: it is a closed geodesic of the surface)
  for (const t of ['oof', 'offf']) {
    const m = model(t);
    for (const sg of [1, -1]) for (let d = 0.25; d <= 12; d += 0.25) {
      assert.equal(funnelAt(m.geo, [0, sg * Math.sinh(d), Math.cosh(d)]), null, `${t}: ${sg > 0 ? 'up' : 'down'} by ${d}`);
    }
  }
  // (oof: 5.59 long, where a waist is 2; ooff: 6.05)
  assert.ok(Math.abs(lineUnder(model('oof').geo).len - 5.591) < 1e-3);
  assert.ok(Math.abs(lineUnder(model('ooff').geo).len - 6.0471) < 1e-3);
});

test('bodyLine: null where no closed geodesic passes through the middle of the picture; lineUnder: null off every line', () => {
  // (of, as it opens, stands on its shortest closed geodesic: that one is under the middle, and it is the body line too)
  const of = model('of');
  assert.ok(Math.abs(lineUnder(of.geo).len - 1.7751) < 1e-3);
  // (pushed off: on no line)
  const m = model('oof'); push(m);
  assert.equal(lineUnder(m.geo), null);
  // (a line is told by where it passes, not by where it is listed from: from a point a unit off the pair's middle
  // the body line of there is another or none, never one that passes farther than MID.NEAR)
  const b = bodyLine(m.geo);
  if (b) assert.ok(b.off <= MID.NEAR && b.len <= MID.LONG);
  // (the shortest of those that pass near, not the nearest: seen from a point of a longer line that passes through
  // the body of oof's middle pair, the body line is still the shorter one beside it)
  const o = model('oof'), g = fromPair(o), short = bodyLine(g);
  const longer = closedLines(g, MID.REACH).filter((l) => l.len > short.len + 0.3 && off(l) < 0.15 && !alongFunnel(g, l)).sort((a, z) => off(a) - off(z))[0];
  assert.ok(longer, 'a longer line passes through the body too');
  const g2 = geometry({ ...g.st, view: mul(toOrigin(footOn(ORIGIN, longer.n)), g.st.view) }), b2 = bodyLine(g2);
  assert.ok(closedLines(g2, MID.REACH).some((l) => Math.abs(l.len - longer.len) < 1e-6 && off(l) < 1e-9), 'the picture stands on the longer line');
  assert.ok(b2 && Math.abs(b2.len - short.len) < 1e-6 && b2.off > 1e-4, `the body line there is the shorter one, ${b2 && b2.len} long and ${b2 && b2.off} off`);
  // (a funnel's cuff is never taken: 22f is a tube whose one closed geodesic is the cuff)
  const tube = model('22f');
  assert.equal(lineUnder(tube.geo), null);
});

test('a page opened on its address is the page opened on its symbol, and Centre brings both back to it', () => {
  for (const t of [...MIDDLE.map((x) => x[0]), 'ooooooo', 'oooooo', '2222222222', 'ooo', 'of', 'off', 'o33', '*2223']) {
    const m = model(t), tok = viewToken(m), text = encode(m);
    assert.ok(!/[?&]v=/.test(text), `${t}: its address needs no view (${text.slice(-40)})`);
    const a = decode(text);
    assert.ok(a, t);
    assert.equal(a.st.home, m.st.home, `${t}: the address stands on the pair the symbol does`);
    const tokA = viewToken(a);
    assert.ok(sameTok(tokA, tok), `${t}: and shows the same picture (${tokA} against ${tok})`);
    push(a); assert.notEqual(viewToken(a), tokA, `${t}: moved`);
    recentre(a);
    assert.equal(viewToken(a), tokA, `${t}: Centre on the page opened on the address`);
    push(m); recentre(m);
    assert.equal(viewToken(m), tok, `${t}: Centre on the page opened on the symbol`);
    assert.equal(m.st.root, a.st.root, t);
  }
});

test('an address with other pants than the surface is built with stands on its first pair, and one with a view where the view says', () => {
  // (oof cut otherwise: the second handle's waist is a cuff between two pairs)
  const alt = decode('k=oof&p=aAd.dbe.eBc&c=2_0_1_o0/2_0_2_o1/2.4_0_3_m0/3.6_0_0/3.6_0_0');
  assert.ok(alt && checkState(alt.st) === null);
  assert.equal(alt.st.home, 0);
  // (a link written before Sun 6 Dec 2026 with a view: the view names its pair, and the picture is the one it was)
  const m = model('oof'), old = decode(`${encode(m)}&v=0_0_0_0`);
  assert.equal(old.st.root, 0, 'the picture stands where the link says');
  assert.equal(old.st.home, m.st.home, 'and Centre brings it to where the surface opens');
  recentre(old);
  assert.equal(viewToken(old), viewToken(m));
});
