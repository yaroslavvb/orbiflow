import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, settle, recentre, viewToken, setLen, cutsOf, doCut, encode, decode } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { ORIGIN, mul, dist, tx, turnAbout } from '../src/hyp.js';

// His notes of Fri 4 Dec 2026 on where a kaleidoscope stands:
//   "the star 2223, when I click reload, it's not really centered. So I want to make sure that reload chooses the
//    canonical, locations in the [Poincaré] disk at least"
//   "Looking at star 246 and clicking reload doesn't place it in a nice way, so need some kind of canonical centering
//    view"
// A polygon kaleidoscope now stands with a corner in the middle and a side of the polygon straight up (tree.js,
// kaleidoscopeView), and Centre stands every surface as its page opened it (model.js, recentre: st.home; tree.js,
// homeRoot).

const model = (t) => makeModel(parseSignature(t));
const deg = (a) => (a * 180) / Math.PI;
const turnGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const UP = Math.PI / 2;
/** The corners a picture lists: those that are points [k, p], nearest the middle first, and those at infinity [k, X]. */
function corners(m, R = 4.2) {
  const sc = scene(m, R);
  return {
    pts: (sc.corners || []).filter((c) => !c.ideal).map((c) => ({ k: c.k, p: c.p, d: dist(ORIGIN, c.p), a: Math.atan2(c.p[1], c.p[0]) })).sort((x, y) => x.d - y.d),
    tips: (sc.tips || []).map((c) => ({ k: c.k, X: c.X, a: Math.atan2(c.X[1], c.X[0]) })).sort((x, y) => x.X[2] - y.X[2]),
  };
}
/** How far the picture b is from the picture a: each corner of b near the middle has a corner of a of its own kind on it. */
function apart(a, b, near = 2.6) {
  let worst = 0, n = 0;
  for (const q of b.pts) {
    if (q.d > near) continue;
    let best = Infinity;
    for (const p of a.pts) if (p.k === q.k) best = Math.min(best, dist(p.p, q.p));
    worst = Math.max(worst, best); n++;
  }
  for (const q of b.tips.slice(0, 6)) {
    let best = Infinity;
    for (const p of a.tips) if (p.k === q.k) best = Math.min(best, Math.hypot(p.X[0] - q.X[0], p.X[1] - q.X[1], p.X[2] - q.X[2]) / q.X[2]);
    worst = Math.max(worst, best); n++;
  }
  return { worst, n };
}
const push = (m) => { shift(m, mul(turnAbout([0.3, 0.2, Math.sqrt(1 + 0.13)], 0.7), tx(0.9))); settle(m); };

// the surface; the corner in the middle (its place in the signature); the corner straight up
const STANDS = [
  ['*246', 2, 1], ['*237', 2, 1], ['*238', 2, 1], ['*334', 2, 0], ['*344', 1, 2], ['*552', 0, 1],
  ['*2223', 3, 0], ['*3333', 0, 1], ['*22222', 0, 1], ['*2222222', 0, 1], ['*2223333322', 3, 4],
  ['*23∞', 0, 2], ['*2∞∞', 0, 1], ['*∞2∞', 1, 0], ['*24∞', 0, 2], ['*3∞∞', 0, 1], ['*222∞', 0, 3], ['*∞∞3∞', 2, 3],
];

test('a polygon kaleidoscope opens with a corner in the middle and a side of the polygon straight up', () => {
  for (const [t, mid, up] of STANDS) {
    const m = model(t), cs = m.st.corners, c = corners(m);
    assert.equal(m.st.mirrorDouble, 'poly', t);
    assert.ok(c.pts.length > 3, `${t}: a picture`);
    assert.ok(c.pts[0].k === mid && c.pts[0].d < 1e-9, `${t}: corner ${mid} in the middle, not corner ${c.pts[0].k} at ${c.pts[0].d}`);
    if (cs[up] === Infinity) assert.ok(c.tips.some((q) => q.k === up && turnGap(q.a, UP) < 1e-9), `${t}: the corner at infinity ${up} straight up, not at ${c.tips.slice(0, 4).map((q) => deg(q.a))}`);
    else {
      const above = c.pts.filter((q) => q.d > 1e-9 && turnGap(q.a, UP) < 1e-9).sort((x, y) => x.d - y.d)[0];
      assert.ok(above && above.k === up, `${t}: corner ${up} straight up, not ${above ? above.k : 'none'}`);
      // (and nothing between the two: it is the polygon's side that runs up)
      assert.ok(!c.pts.some((q) => q.d > 1e-9 && q.d < above.d - 1e-9 && turnGap(q.a, UP) < 1e-6), `${t}: the side to corner ${up}`);
    }
  }
});

test('which corner: the highest order, the first of several; which side: to the neighbour of the higher order', () => {
  for (const [t, mid, up] of STANDS) {
    const cs = model(t).st.corners, m = cs.length;
    if (m === 3 && cs.includes(2) && cs.includes(Infinity)) continue;      // (∗2 q ∞ stands as 2 q ∞ does: below)
    const finite = cs.filter((x) => x !== Infinity), top = Math.max(...finite);
    assert.equal(mid, cs.indexOf(top), `${t}: the first corner of order ${top}`);
    const next = (mid + 1) % m, prev = (mid + m - 1) % m;
    assert.equal(up, cs[prev] > cs[next] ? prev : next, `${t}: of corners ${prev} and ${next}`);
  }
});

test('the picture is its own mirror image left to right, and turns onto itself about its middle', () => {
  for (const [t, mid] of STANDS) {
    const m = model(t), c = corners(m), p = m.st.corners[mid];
    let n = 0;
    for (const q of c.pts) {
      if (q.d > 2.4) continue;
      const flip = [-q.p[0], q.p[1], q.p[2]], a = (2 * Math.PI) / p, turned = [q.p[0] * Math.cos(a) - q.p[1] * Math.sin(a), q.p[0] * Math.sin(a) + q.p[1] * Math.cos(a), q.p[2]];
      for (const [what, w] of [['mirror image', flip], ['turn', turned]]) assert.ok(c.pts.some((r) => r.k === q.k && dist(r.p, w) < 1e-7), `${t}: the ${what} of corner ${q.k} at ${q.d.toFixed(3)}`);
      n++;
    }
    // (the corners at infinity too: each one's mirror image is a corner at infinity of its kind)
    for (const q of c.tips.slice(0, 6)) { assert.ok(c.tips.some((r) => r.k === q.k && Math.hypot(r.X[0] + q.X[0], r.X[1] - q.X[1], r.X[2] - q.X[2]) < 1e-7 * q.X[2]), `${t}: the mirror image of the corner at infinity ${q.k} at ${deg(q.a)}`); n++; }
    assert.ok(n >= 3, `${t}: ${n} corners looked at`);
  }
});

test('∗2 q ∞ stands as 2 q ∞ does: its corners at infinity at the compass points', () => {
  for (const t of ['*23∞', '*2∞∞', '*∞2∞']) {
    const four = corners(model(t)).tips.slice(0, 4).map((q) => q.a);
    for (const want of [0, UP, Math.PI, -UP]) assert.ok(four.some((a) => turnGap(a, want) < 1e-9), `${t}: no corner at infinity at ${deg(want)} among ${four.map(deg)}`);
  }
  // (and 2 3 ∞ itself has its cone points and cusps where ∗2 3 ∞ has its corners)
  const a = scene(model('23∞'), 3.2), b = corners(model('*23∞'), 3.2);
  for (const c of a.cones.filter((x) => !x.port && dist(ORIGIN, x.p) < 2)) assert.ok(b.pts.some((q) => dist(q.p, c.p) < 1e-7), `2 3 ∞'s point of order ${c.f} at ${dist(ORIGIN, c.p).toFixed(3)} is a corner of ∗2 3 ∞`);
});

test('every corner at infinity: the middle of their horocycles, the first corner straight up', () => {
  for (const [t, n] of [['*∞∞∞', 3], ['*∞∞∞∞', 4]]) {
    const tips = corners(model(t)).tips.slice(0, n);
    assert.ok(turnGap(tips.find((q) => q.k === 0).a, UP) < 1e-9, `${t}: its first corner at ${tips.map((q) => deg(q.a))}`);
    // (the nearest n are one polygon's, equally far and evenly round)
    for (const q of tips) assert.ok(Math.abs(q.X[2] - tips[0].X[2]) < 1e-9, `${t}: equally far`);
    const round = tips.map((q) => q.a).sort((x, y) => x - y);
    for (let i = 1; i < n; i++) assert.ok(Math.abs(round[i] - round[i - 1] - (2 * Math.PI) / n) < 1e-9, `${t}: evenly round`);
  }
});

test('Centre stands a kaleidoscope as it opened: the picture, and the view by its numbers', () => {
  for (const t of [...STANDS.map((s) => s[0]), '*∞∞∞', '*∞∞∞∞', '3*4', '4*3', '2*32', '2*222', '3*∞', '*3*', '*22*22', '*2×', '*2*3']) {
    const m = model(t), a = corners(m), tok = viewToken(m);
    recentre(m);
    assert.equal(viewToken(m), tok, `${t}: Centre on a page just opened`);
    push(m);
    assert.ok(apart(a, corners(m)).worst > 0.05, `${t}: the picture was moved`);
    recentre(m);
    const back = apart(a, corners(m));
    assert.ok(back.worst < 1e-7 && back.n >= 3, `${t}: Centre: ${back.worst} over ${back.n} corners`);
    assert.equal(viewToken(m), tok, `${t}: Centre after a move`);
  }
});

test('a corner stays in the middle, and its side up, whatever the polygon\'s shape', () => {
  for (const [t, mid, up] of [['*2223', 3, 0], ['*3333', 0, 1], ['*22222', 0, 1], ['*222∞', 0, 3]]) {
    const m = model(t), cut = cutsOf(m)[0];
    assert.ok(cut, `${t}: an arc`);
    for (const k of [0.8, 1.3]) {
      setLen(m, cut.id, cut.len * k);
      push(m); recentre(m);
      const c = corners(m);
      assert.ok(c.pts[0].k === mid && c.pts[0].d < 1e-9, `${t}, its arc ${k} times as long: corner ${mid} in the middle, not ${c.pts[0].k} at ${c.pts[0].d}`);
      if (m.st.corners[up] === Infinity) assert.ok(c.tips.some((q) => q.k === up && turnGap(q.a, UP) < 1e-9), `${t}, ${k}: the corner at infinity up`);
      else assert.ok(c.pts.some((q) => q.k === up && q.d > 1e-9 && turnGap(q.a, UP) < 1e-9), `${t}, ${k}: corner ${up} straight up`);
    }
  }
});

test('no other surface is stood anew', () => {
  // (as they opened before this: the view's numbers, taken on the commit before. And oo as it opens since Sat 2 Jan 2027: open-side.test.js)
  const WAS = { '3333': '0_-1.5707963268_0.6584789485_1.5707963268', '237': '0_-1.292411404_0.1892979967_1.292411404', '23∞': '0_0_0.2746530722_0', o33: '1_-0.2893204796_0.9800506235_1.5003801639', oo: '0_-1.5707963268_1.1965481133_1.5707963268', '22*3': '1_0.6634549322_0.8321861002_0.7523866826', '3*4': '0_0_0.3635199197_0', '2*222': '1_-1.7520371313_1.1642545241_1.7520371313', '*3*': '0_-1.5707963268_0.7639094946_1.5707963268', '*22*22': '1_-1.5707963268_0.8344792726_1.5707963268', 'o*': '0_-1.5707963268_0.6969259266_1.5707963268', '×××': '0_-1.5707963268_0.8344792726_1.5707963268' };
  for (const [t, tok] of Object.entries(WAS)) assert.equal(viewToken(model(t)), tok, t);
});

test('Centre stands any surface as it opened: one built on the middle pair of its tree too', () => {
  // (six features or more: ooooooo opened on its pair 11 and came back on its first)
  for (const t of ['ooooooo', 'oooooo', '2222222222', '22222222222', 'o22222', 'ooooo33', '3333', '237', 'o33', '22*3', 'o*', '×××']) {
    const m = model(t), tok = viewToken(m), root = m.st.root;
    recentre(m);
    assert.equal(viewToken(m), tok, `${t}: Centre on a page just opened`);
    push(m); assert.notEqual(viewToken(m), tok, `${t}: moved`);
    recentre(m);
    assert.equal(viewToken(m), tok, `${t}: Centre after a move`);
    assert.equal(m.st.root, root, `${t}: on the pair of pants it opened on`);
  }
  assert.ok(model('ooooooo').st.root > 0 && model('2222222222').st.root > 0, 'these two do open on another pair than the first');
});

test('a page opened on an address comes back to what that address shows; so does a surface after a Cut', () => {
  for (const t of ['*2223', '*2222222', '2*222', '*22*22', 'ooooooo', '3333', 'o33']) {
    const base = encode(model(t)), m = decode(base), tok = viewToken(m);
    push(m); recentre(m);
    assert.equal(viewToken(m), tok, `${t}: opened on ${base.slice(0, 40)}`);
  }
  // (a Cut makes a new state: Centre then shows what a page opened on the new address shows)
  for (const [t, x, y] of [['3333', { f: 0 }, { f: 1 }], ['33333', { f: 0 }, { f: 2 }], ['o33', { f: 0 }, { f: 1 }]]) {
    const m = model(t);
    doCut(m, x, y);
    push(m); recentre(m);
    // (the address rounds the lengths to five places, so the two views agree as far as the page itself asks: page-address.js, sameView)
    const got = viewToken(m).split('_'), want = viewToken(decode(encode(m))).split('_');
    assert.ok(got.length === want.length && got[0] === want[0] && got.every((v, i) => Math.abs(Number(v) - Number(want[i])) < 5e-5), `${t}, cut: Centre ${got.join('_')} against a page opened on its address, ${want.join('_')}`);
  }
});
