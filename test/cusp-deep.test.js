// cusp-deep.test.js — a view that stands far from the tile it is told from, as deep in a cusp of the half-plane, where a finger may go twelve units in (model.js, CUSP_DEPTH_MAX_UHP): its hand (hyp.js, flipOf), and what the page
// makes of it as it stands anew on a nearer copy (tree.js, standInCusp).
import assert from 'node:assert/strict';
import test from 'node:test';
import { FLIP_X, FLIP_Y, I3, ORIGIN, apply, flipOf, horo, horoFoot, horoFrame, inv, matDiff, mul, rot, tidy, tidyHigh, tidyInto, tx } from '../src/hyp.js';
import { cuspDepth, CUSP_DEPTH_MAX_UHP, deepestCusp, makeModel, parseSignature, placed, refreshView, ROOT_NEAR, rootAt, settle, shift } from '../src/model.js';
import { locate } from '../src/tile-locate.js';

const TAU = 2 * Math.PI;
/** Numbers by lot, the same at every run. */
const lot = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('a motion that leads up to seventeen units has the hand that it had, by whichever way it is made neat', () => {
  const some = lot(3), wrong = {};
  for (const far of [6, 9, 12, 14, 17]) for (let i = 0; i < 300; i++) {
    // (made of five, as a view is of the steps of a hand: so its last digits are what they are there)
    let M = rot(TAU * some());
    for (let k = 0; k < 5; k++) M = mul(M, mul(tx(far / 5), rot(0.2 * (some() - 0.5))));
    const over = i % 2 === 1; if (over) M = mul(M, FLIP_Y);
    for (const [name, neat] of [['tidyHigh', tidyHigh(M)], ['tidy', tidy(M)], ['tidyInto', tidyInto([], M)]]) if (flipOf(neat) < 0 !== over) wrong[`${name} at ${far}`] = (wrong[`${name} at ${far}`] || 0) + 1;
  }
  assert.deepEqual(wrong, {});
});
test('a finger that goes into a cusp of the half-plane as deep as it may, about in there and out again has the picture under it all the way, and never its mirror image', () => {
  const turned = [];
  for (const [name, seed] of [['iii', 13], ['9i9', 13], ['oooi', 2]]) {
    const some = lot(seed), m = makeModel(parseSignature(name)), hand = flipOf(m.st.view), at = locate(m.geo, ORIGIN, null, 4000, null, 1e-9, false, null, {});
    const cusp = deepestCusp(m.geo, at) || [...m.geo.hex.keys()].map((y) => deepestCusp(m.geo, { y, M: m.geo.M[y] })).find(Boolean); let up = Math.atan2(cusp[1], cusp[0]), deepest = 0, first = '';
    for (let i = 0; i < 72; i++) {
      // (in by a quarter of a unit a step and a little to the side, a few steps about down there, and out; a step that has no tile under the middle is taken back, as page-camera.js does)
      const deep = cuspDepth(m), into = i < 60, on = into ? (deep < 11.7 ? -0.25 : 0.1 * (some() - 0.5)) : 0.8, side = 0.3 * (some() - 0.5) * (into ? 1 : 0.1);
      const S = mul(mul(mul(rot(up), tx(on)), rot(-up)), mul(mul(rot(up + TAU / 4), tx(side)), rot(-up - TAU / 4))), was = { view: m.st.view, root: m.st.root, _held: m.st._held };
      shift(m, S);
      const there = () => m.st.view.every(Number.isFinite) && placed(m); let ok = there();
      if (ok && rootAt(m)[2] > ROOT_NEAR) { settle(m); ok = there(); }
      if (!ok || cuspDepth(m) > Math.max(CUSP_DEPTH_MAX_UHP, deep)) { Object.assign(m.st, was); refreshView(m); continue; }
      const c = apply(S, [Math.cos(up), Math.sin(up), 1]); up = Math.atan2(c[1], c[0]); deepest = Math.max(deepest, cuspDepth(m));
      if (!first && flipOf(m.st.view) !== hand) first = `${name}: turned over at step ${i}, ${cuspDepth(m).toFixed(1)} deep`;
    }
    assert.ok(deepest > 9.5, `${name}: ${deepest.toFixed(1)} deep`);
    if (first) turned.push(first);
  }
  assert.deepEqual(turned, []);
});

/** The surface `name`, its page standing on the tile y so deep in the cusp at the end i, and `along` that cusp's horocycle, once round it one unit. */
function standing(name, y, i, deep, along, turn = 0.7, over = false) {
  const m = makeModel(parseSignature(name)), { X } = m.geo.hex[y].end[i], K = horoFrame(horoFoot(m.geo.hex[y].centre, X), X), C = Math.cosh(deep), S = Math.sinh(deep);
  m.st.root = y; m.st.view = mul(mul(rot(turn), over ? FLIP_X : I3), mul(horo(-along * Math.exp(-deep)), mul([1, 0, 0, 0, C, S, 0, S, C], inv(K))));
  refreshView(m);
  return { m, X };
}
/** Every cusp that a tile of the surface runs into, [tile, end]. */
const cuspsOf = (name) => [...makeModel(parseSignature(name)).geo.hex].flatMap(({ end }, y) => [0, 1, 2].filter((i) => end[i].kind === 'cusp').map((i) => [y, i]));
const NAMES = ['9i9', 'iii', '3ii', 'oooi', 'ooi', '*23i', '2*i3', '*iii', 'xxi'];

test('as the page stands anew deep in a cusp the picture is not turned, and goes no deeper: the cusp lies where it lay', () => {
  let n = 0;
  for (const name of NAMES) for (const [y, i] of cuspsOf(name)) for (const [deep, along] of [[7.2, 300], [8, -900], [9.5, 5e3], [10.5, 2e4], [11.9, -7e4]]) for (const over of /[*x]/.test(name) ? [false, true] : [false]) {
    const { m, X } = standing(name, y, i, deep, along, n, over), was = apply(m.st.view, X), hand = flipOf(m.st.view);
    settle(m); n++;
    const now = apply(m.st.view, m.geo.hex[m.st.root].end[i].X), beside = Math.hypot(now[0] - was[0], now[1] - was[1]) / was[2], says = `${name}, tile ${y}, ${deep} deep, ${along} along`;
    // (by the walk from copy to copy this was up to 2, the cusp on the other side of the picture. Twelve deep the view itself has four digits of it)
    assert.ok(beside < 1e-3, `${says}: the cusp lies ${beside.toExponential(1)} of its way off`);
    assert.equal(flipOf(m.st.view), hand, `${says}: its hand`);
    assert.ok(Math.abs(cuspDepth(m) - deep) < 1e-3, `${says}: ${cuspDepth(m)}`);
  }
  assert.ok(n > 60, `${n} views`);
});

test('and it is the same picture: come out of the cusp again, each place is on the copy of the tile that it was on', () => {
  for (const name of NAMES) for (const [y, i] of cuspsOf(name)) for (const along of [-9.3, 3.2, 14.6]) {
    const deep = 7.1, { m, X } = standing(name, y, i, deep, along), N = apply(m.st.view, X), way = Math.atan2(N[1], N[0]), out = mul(mul(rot(way), tx(deep)), rot(-way)), was = m.st.view.slice(), root = m.st.root;
    settle(m);
    assert.ok(matDiff(m.st.view, was) > 1, `${name}: it stands anew`);
    // (a few places there, whose tile is walked to from either view)
    const seen = (view, r) => { const q = makeModel(parseSignature(name)); q.st.root = r; q.st.view = tidyHigh(mul(out, view)); refreshView(q); return [ORIGIN, [0.6, 0, Math.hypot(1, 0.6)], [-0.4, 0.7, Math.hypot(1, 0.4, 0.7)]].map((p) => locate(q.geo, p, null, 4000, null, 1e-9, false, null, {})); };
    const before = seen(was, root), after = seen(m.st.view, m.st.root);
    before.forEach((t, k) => { const now = after[k], says = `${name}, tile ${y}, ${along} along, place ${k}`; assert.deepEqual([now.y, now.par], [t.y, t.par], says); assert.ok(matDiff(now.M, t.M) < 1e-3, `${says}: ${matDiff(now.M, t.M)}`); });
  }
});
