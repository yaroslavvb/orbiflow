// cusp-deep.test.js — a view that stands far from the tile it is told from, as deep in a cusp of the half-plane, where a finger may go twelve units in (model.js, CUSP_DEPTH_MAX_UHP): its hand (hyp.js, flipOf), which copy holds a place
// down there (tile-locate.js, roundCusp) and what the page makes of the view as it stands anew on it (tree.js, reroot), its word in a link (model.js, viewToken), and the colors that come out of the cusp with it (tc-kernel.js, toldOn).
import assert from 'node:assert/strict';
import test from 'node:test';
import { FLIP_X, FLIP_Y, I3, ORIGIN, apply, flipOf, horo, horoFoot, horoFrame, inv, matDiff, mul, rot, slide, tidy, tidyHigh, tidyInto, tx } from '../src/hyp.js';
import { cuspDepth, CUSP_DEPTH_MAX_UHP, decode, deepestCusp, encode, makeModel, parseSignature, placed, refreshView, ROOT_NEAR, rootAt, settle, shift, viewToken } from '../src/model.js';
import { beyondSides, locate } from '../src/tile-locate.js';
import { holdOf } from '../src/slider-hold.js';
import { pageOf } from './_tc-page.js';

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
      if (rootAt(m)[2] > ROOT_NEAR) settle(m);
      const ok = m.st.view.every(Number.isFinite) && placed(m);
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
const NAMES = ['9i9', 'iii', '3ii', 'oooi', 'ooi', '*23i', '2*i3', '*iii', 'xxi', '25i', 'o3i'];
/** The ideal point, in the picture, of the cusp that the middle is in, by the tile that holds the middle. */
const cuspHere = ({ geo }) => { const t = locate(geo, ORIGIN, null, 16000, null, 1e-9, false, null, {}); return t && deepestCusp(geo, t); };
/** Does the cusp X lie where it was to lie, `to`, seen from the middle, and as deep in? (Two thousandths of a radian are a px at the foot of the half-plane. The view itself has some four digits of it, eleven deep) */
function sameCusp(X, to, says) {
  assert.ok(X, `${says}: no tile under the middle has the cusp`);
  const beside = Math.hypot(X[0] - to[0] * (X[2] / to[2]), X[1] - to[1] * (X[2] / to[2])) / X[2];
  assert.ok(beside < 2e-3, `${says}: the cusp lies ${beside.toExponential(1)} of its way off`);
  assert.ok(Math.abs(Math.log(X[2] / to[2])) < 2e-3, `${says}: ${-Math.log(X[2])} deep`);
}

test('as the page stands anew deep in a cusp the picture is not turned, and goes no deeper: the cusp lies where it lay, and the page stands on a tile that holds the place it was asked for, thousands of copies on', () => {
  let n = 0;
  for (const name of NAMES) for (const [y, i] of cuspsOf(name)) for (const [deep, along] of [[3, 40], [4.3, -200], [6.5, 1500], [7.2, 300], [8, -900], [9.5, 5e3], [10.2, -3e4]]) for (const over of /[*x]/.test(name) ? [false, true] : [false]) for (const aside of [0, 1.3]) {
    // (`aside`: of the middle of a pane whose panel takes a part of it, as a slider asks: model.js, holdStill)
    const { m, X } = standing(name, y, i, deep, along, n, over), was = apply(m.st.view, X), hand = flipOf(m.st.view), out = Math.atan2(was[1], was[0]) + TAU / 4, at = apply(mul(rot(out), tx(aside)), ORIGIN), says = `${name}, tile ${y}, ${deep} deep, ${along} along, ${aside} aside`;
    const t = locate(m.geo, at, null, 400); assert.ok(t && t.y === y, `${says}: no tile is found there`);
    sameCusp(apply(t.M, X), was, `${says}, the tile there`);
    settle(m, at); n++;
    sameCusp(apply(m.st.view, m.geo.hex[m.st.root].end[i].X), was, says);
    assert.equal(flipOf(m.st.view), hand, `${says}: its hand`);
    const beyond = Math.max(beyondSides(m.geo.hex[y], t.M, at), holdOf(m.geo.hex[m.st.root], m.st.view, at).beyond); assert.ok(beyond < 2e-4, `${says}: the place lies ${beyond} outside of the tile`);
  }
  assert.ok(n > 250, `${n} views`);
});

test('nor is it where a hand comes in at one step, from a tile that does not run into that cusp', () => {
  // (the walk comes by the first tile that does, and went on round the cusp some thousand times from there. The page itself stands on such a tile beside the cusp until two deep: the image of the cusp's own over the seam across from it)
  for (const name of ['oooi', '2222222i', '23i', '25i']) for (const [y, i] of cuspsOf(name)) for (const deep of [4, 6, 7.5, 9]) for (const aside of [-1.1, 0.6]) {
    const m = makeModel(parseSignature(name)), { hex } = m.geo, others = [...hex.keys()].filter((q) => q !== y && !hex[q].flat); m.st.root = others[0] ?? y; refreshView(m);
    shift(m, slide(rootAt(m), ORIGIN));
    const M = others.length ? m.geo.M[y] : mul(m.geo.M[y], hex[y].refl[i]), X = apply(M, hex[y].end[i].X), way = Math.atan2(X[1], X[0]);
    const S = mul(mul(rot(way + TAU / 4), mul(tx(aside), rot(-TAU / 4))), mul(tx(-deep - Math.log(X[2])), rot(-way)));
    shift(m, S); settle(m);
    sameCusp(cuspHere(m), apply(S, X), `${name}, ${deep} deep, ${aside} aside`);
  }
});

test('nor under a quick hand, a unit and more a step, from where the pattern goes out of the half-plane at its foot', () => {
  // (from two deep on, where a hand goes in the half-plane alone, and the pattern reaches forty px up from its foot. By the walk from copy to copy it was turned there by up to half a turn, from four and a half deep on, at steps of a fifth of a unit)
  for (const [name, size] of [['25i', 0.25], ['25i', 1], ['4ii', 1], ['xxi', 0.3], ['26i', 0.2], ['*23i', 0.6]]) {
    const some = lot(29), m = makeModel(parseSignature(name)), [y, i] = cuspsOf(name)[0]; let X = apply(m.geo.M[y], m.geo.hex[y].end[i].X);
    for (let k = 0; k < 40 + 9 / size; k++) {
      const way = Math.atan2(X[1], X[0]), deep = -Math.log(X[2]), on = deep < 6.5 ? -size : size * (some() - 0.5), S = mul(mul(rot(way + TAU / 4), mul(tx(2.8 * size * (some() - 0.5)), rot(-TAU / 4))), mul(tx(on), rot(-way)));
      shift(m, S); if (rootAt(m)[2] > ROOT_NEAR) settle(m);
      X = apply(S, X);
      if (X[2] < Math.exp(-1)) { const now = cuspHere(m); sameCusp(now, X, `${name}, steps of ${size}, step ${k}, ${deep.toFixed(1)} deep`); X = now; }
    }
  }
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

test('a link that is made deep in a cusp opens the picture that it was made in', () => {
  // (∞∞∞ and 25∞ came back turned by up to half a turn from eleven deep: there how the tile lies turned was told by numbers that had no digit left)
  for (const name of ['iii', '25i', '9i9', '2*i3', 'oooi']) for (const [y, i] of cuspsOf(name)) for (const deep of [3.2, 7, 10, 11, 11.7]) for (const turn of [0.4, 2.9, 5.1]) {
    const { m, X } = standing(name, y, i, deep, 0.31, turn, /[*x]/.test(name) && turn > 3), o = decode(`#${encode(m)}&chart=uhp&v=${viewToken(m)}`), says = `${name}, tile ${y}, ${deep} deep, turned by ${turn}`;
    const to = apply(m.st.view, X), now = cuspHere(o);
    assert.ok(now, `${says}: it opens there`);
    const beside = Math.hypot(now[0] / now[2] - to[0] / to[2], now[1] / now[2] - to[1] / to[2]);
    assert.ok(beside < 1e-2 && Math.abs(Math.log(now[2] / to[2])) < 1e-2, `${says}: the cusp lies ${beside.toExponential(1)} of its way off, ${-Math.log(now[2])} deep`);
    assert.equal(flipOf(o.st.view), flipOf(m.st.view), says);
  }
});

test('with colors on, the picture has the ones that it had when a hand has gone into a cusp, far to the side there, back and out again, in long steps and in short ones', (t) => {
  // (the colors are counted on as the page stands anew: that count ended after 400 rounds, and from four deep on it went by a view that the walk had turned)
  for (const [sig, law] of [['23i', 'c3.1.0'], ['iii', 'c3.1.1']]) for (const [deep, aside] of [[4, 2.5], [6, 0.5], [7, 2.5]]) {
    const it = pageOf(t, parseSignature(sig), law, false, true), { m } = it, says = `${sig}, ${law}, ${deep} deep, ${aside} aside`;
    try {
      shift(m, mul(mul(rot(0.13), tx(0.11)), rot(-0.13)));
      const before = it.look().split(' '), [y, i] = cuspsOf(sig)[0], X = apply(m.geo.M[y], m.geo.hex[y].end[i].X), way = Math.atan2(X[1], X[0]), go = (S, times) => { for (let k = 0; k < times; k++) { shift(m, S); if (rootAt(m)[2] > ROOT_NEAR) settle(m); it.look(); } };
      const down = (d) => mul(mul(rot(way), tx(-d)), rot(-way)), round = (u) => mul(mul(rot(way + TAU / 4), horo(u)), rot(-way - TAU / 4)), all = deep + Math.log(X[2]);
      go(down(all / 6), 6); assert.ok(Math.abs(cuspDepth(m) - deep) < 1e-2, `${says}: ${cuspDepth(m)}`);
      go(round(aside), 1); go(round(-aside / 16), 16); go(down(-all / 6), 6);
      // (one of the places may lie on the border of two copies)
      const other = it.look().split(' ').filter((v, k) => v !== before[k]).length; assert.ok(other < 2, `${says}: ${other} of ${before.length} places have other colors`);
    } finally { it.end(); }
  }
});
