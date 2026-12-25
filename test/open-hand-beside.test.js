// open-hand-beside.test.js — what else of the page goes by a hand on the open tile: the name that the Pattern's view has again when it is home (model.js, nameView), the chart that it stands in at the end
// (page-charts.js, afterSheet), the camera's own motions (page-camera.js, carryBy and placeAt), and what the card is told of the copies (gl3-printed.js, landing).
import test from 'node:test';
import assert from 'node:assert/strict';
import { drag, notches, openSheet } from './_open-hand-helpers.js';
import { shapeOf, CELL } from './_open-helpers.js';
import { makeModel, nameView, parseSignature, placed, rootAt, settle, shift, ROOT_NEAR } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { createPrintPass } from '../src/gl3-printed.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { openShape } from '../src/open-unfold.js';
import { moved } from '../src/open-hand.js';
import { skinPrint } from '../src/skin-print.js';
import { PLANES, mul } from '../src/three-planes.js';
import { rot } from '../src/hyp.js';

const slide = (d, a) => PLANES[1].inv(PLANES[1].toOrigin([Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]));
const at = (x, y) => [40 + 600 + x, 60 + 400 + y], A = at(-60, 40), B = at(90, -30);
/** What of the pattern stands about the picture's middle: its corners and cone points within two units of it. */
const seenIn = (m) => { const { corners = [], cones = [] } = scene(m, 3, { cache: false }); return [...corners, ...cones].map((c) => c.p).filter((p) => p[2] < Math.cosh(2)).map((p) => p.map((v) => v.toFixed(4)).join(' ').replace(/-0\.0000/g, '0.0000')).sort(); };

test('a view that is told from a tile again is the same picture under its first name, and the tiles are laid for it', () => {
  for (const sig of ['3333', '22*3', '*238c', 'o3', '23i']) {
    const m = makeModel(parseSignature(sig));
    // (so far from the tile that it is told from that another one is nearer, and of the other kind where the surface has two)
    const other = (a) => { const q = makeModel(parseSignature(sig)); shift(q, slide(1.9, a)); settle(q); return q.st.root !== m.st.root; };
    shift(m, slide(1.9, [0.9, 1.8, 2.7, 3.6, 4.5, 5.4].find(other) ?? 0.9));
    const first = { view: m.st.view.slice(), root: m.st.root, perm: m.st.colorPerm?.slice() }, was = seenIn(m), given = structuredClone(first);
    // a hand takes it four units away and back, and the page tells it from the nearest tile as it goes
    for (const S of [slide(0.5, 2), PLANES[1].inv(slide(0.5, 2))]) for (let k = 0; k < 8; k++) { shift(m, S); if (rootAt(m)[2] >= ROOT_NEAR) settle(m); }
    settle(m);
    assert.deepEqual(seenIn(m), was, `${sig}: the same picture`); assert.ok(m.st.view.some((v, i) => Math.abs(v - first.view[i]) > 0.1) && placed(m), `${sig}: by another name`);
    if (sig === '3333') assert.notEqual(m.st.root, first.root);
    nameView(m, first);
    assert.deepEqual([m.st.view.slice(), m.st.root, m.st.colorPerm?.slice()], [first.view, first.root, first.perm], sig);
    assert.deepEqual(seenIn(m), was, `${sig}: and still`);
    assert.deepEqual([m.geo._expectedView, m.geo._expectedRoot, m.geo._originRel ?? null], [first.view, first.root, null], `${sig}: and expected there`);
    // (what it was named by is not the page's own to write into)
    assert.notEqual(m.st.view, first.view, sig); shift(m, slide(0.3, 0)); if (m.st.colorPerm) m.st.colorPerm.reverse();
    assert.deepEqual(first, given, sig);
  }
  // (a flat and a round surface have one tile to tell it from)
  for (const sig of ['442', '532']) { const m = makeModel(parseSignature(sig)), view = mul(rot(0.4), m.st.view), keys = Object.keys(m.st); nameView(m, { view, root: undefined, perm: undefined }); assert.deepEqual(m.st.view.slice(), view); assert.deepEqual(Object.keys(m.st), keys); }
});

test('at the end the Pattern stands by the rule of its own chart: on the band level again, in the half-plane with its line upright, and on the four that the stage has it goes on running', () => {
  for (const chart of ['disc', 'klein', 'band', 'uhp', 'equi']) for (const slid of [true, false]) {
    const S = openSheet('3333', { chart, tile: 0.8 }), says = `${chart}${slid ? ', slid' : ''}`;
    // (taken as a hand takes it, it stands on its line)
    if (chart === 'band') { S.parts.charts.setChart('disc'); S.parts.charts.setChart('band'); }
    if (slid) drag(S, A, B, { stay: 0 })();
    S.frames(2);
    const was = S.stands();
    S.toEnd();
    const runs = slid && ['disc', 'klein'].includes(chart);
    assert.equal(S.disc.moving(), runs, `${says}: ${runs ? 'its run is stopped' : 'it runs on by the way of another picture'}`);
    if (chart === 'band') { const { depth, off } = S.parts.charts.bandState(); assert.ok(Math.abs(depth) < 1e-9 && off < 1e-6, `${says}: its line is ${depth} off the middle, and ${off} off where the page has it`); }
    if (!slid) assert.deepEqual(S.stands(), was, says);
  }
  // (he has slid the band off its line there, and Unfold leaves it so where no hand has touched the open tile)
  const L = openSheet('3333', { chart: 'band', tile: 0.8 }); L.toEnd(); drag(L, A, at(-60, -20))(); L.frames(120);
  const { depth } = L.parts.charts.bandState(), left = L.stands();
  assert.ok(Math.abs(depth) > 0.1, `${depth}`); L.fromEnd(0.8); L.way(0, 0.2); L.frames(3); L.toEnd();
  assert.deepEqual([L.stands(), L.parts.charts.bandState().depth], [left, depth]);
  // (a surface with a funnel has the half-plane turned to a closed line of it, which is another way up after a slide)
  const F = openSheet('of', { chart: 'uhp', tile: 0.8 }), angle = F.page.view.uhpAngle;
  drag(F, A, at(40, 130))(); F.frames(90); F.toEnd();
  assert.equal(F.disc.uhpAngle, F.page.view.uhpAngle); assert.equal(F.page.view.uhpAngle, F.parts.aim.uhpAngleFor(F.m, 'uhp')); assert.ok(Math.abs(F.page.view.uhpAngle - angle) > 0.01, `${angle}, and now ${F.page.view.uhpAngle}`);
  // the round and the flat charts that the stage does not unfold onto
  for (const [sig, key, chart] of [['532', 'sphereChart', 'stereo'], ['442', 'wallpaperChart', 'riemann']]) {
    const S = openSheet(sig, { tile: 0.8 }); S.page.view[key] = chart;
    drag(S, A, B, { stay: 0 })(); S.frames(2); assert.ok(S.disc.moving()); S.toEnd(); assert.equal(S.disc.moving(), false, sig);
  }
});

test('on the open tile a hand is on a disc, whichever chart he has the Pattern in: it goes as in the disc', () => {
  const HAND = (S) => { drag(S, A, B)(); S.frames(90); notches(S, 2, at(70, 50)); };
  const D = openSheet('3333', { tile: 0.4 }); HAND(D);
  for (const chart of ['band', 'uhp', 'equi', 'log']) {
    const S = openSheet('3333', { tile: 0.4, chart }); HAND(S);
    D.print.hand.by.forEach((v, i) => assert.ok(Math.abs(v - S.print.hand.by[i]) < 1e-9, `${chart}: ${S.print.hand.by}`));
    assert.ok(Math.abs(D.page.view.patZoom - S.page.view.patZoom) < 1e-12 && D.disc.placed().off.every((v, i) => Math.abs(v - S.disc.placed().off[i]) < 1e-12), chart);
    assert.equal(S.page.view.chartKind, chart);
  }
  // (and no nearer than a chart's own numbers go: the deep camera, past 16 times, is the Pattern's alone)
  const N = openSheet('3333', { tile: 0.9 }); notches(N, 40, A);
  assert.ok(N.page.view.patZoom <= 16 + 1e-9 && N.page.view.patZoom > 12 && !N.disc.placed().deep, `${N.page.view.patZoom}`);
});

test('past 16 times the Pattern keeps its deep camera while the tile only lies open. A hand there puts it aside, and gives it back', () => {
  // (the frame's step went through the hand's call with no hand there: whoever had it at 29 times and pressed Unfold found it at 16. Found Thu 24 Dec 2026. The open picture is as large as at home meanwhile, and a hand's
  // first motion does not change that)
  for (const tile of [0, 0.6, 0.93]) for (const touched of [false, true]) {
    const S = openSheet('3333', { tile: 0.95 });
    S.toEnd(); S.frames(3); notches(S, 24, at(60, 40)); S.frames(20);
    const { deep } = S.disc.placed(), { patZoom } = S.page.view;
    assert.ok(deep && patZoom > 25, `${patZoom}`);
    S.fromEnd(0.95); S.way(0, tile); S.frames(30);
    assert.deepEqual([S.disc.placed().deep, S.page.view.patZoom], [deep, patZoom], `at ${tile}, with no hand`);
    if (touched) {
      const was = S.stands(), { patLogZoom } = S.page.view, large = S.picture().r, asLeft = (says) => assert.deepEqual([S.disc.placed().deep, S.page.view.patZoom, S.page.view.patLogZoom, S.stands()], [deep, patZoom, patLogZoom, was], says);
      S.say('pointerdown', 1, A); S.frames(4); S.say('pointerup', 1, A); S.frames(4); asLeft('a press');
      S.say('pointerdown', 1, A); S.frames();
      const held = S.under(A); drag(S, A, B); const [x, y] = S.at(held);
      assert.ok(Math.hypot(x - B[0], y - B[1]) < 0.01 && !S.disc.placed().deep && Math.abs(S.picture().r - large) < 1e-6 * large, `at ${tile}: ${S.picture().r} of ${large}, ${x - B[0]}, ${y - B[1]}`);
      S.say('pointerup', 1, B); S.frames(90); S.parts.openHand.comeBack(); S.frames(60); asLeft('and home again');
    } else { S.way(0, 0.95); S.toEnd(); S.frames(3); assert.deepEqual([S.disc.deep(), S.page.view.patZoom], [deep, patZoom], 'and at the end he has it as he left it'); }
  }
});

test('the camera carries the whole picture by a motion, on each of the three, and puts it as near and as far aside as it is told', () => {
  for (const [sig, M] of [['3333', mul(slide(0.4, 1), rot(0.3))], ['532', mul(PLANES[-1].inv(PLANES[-1].toOrigin([0.3, 0.4, Math.sqrt(0.75)])), rot(0.5))], ['442', [Math.cos(0.4), -Math.sin(0.4), 0.7, Math.sin(0.4), Math.cos(0.4), -0.2, 0, 0, 1]]]) {
    const S = openSheet(sig, { tile: 0.4 }), was = S.stands().view, { camera } = S.parts, told = [];
    const { moved: tell } = S.parts.openHand; S.parts.openHand.moved = (T) => { told.push(T); tell(T); };
    camera.carryBy(M);
    mul(M, was).forEach((v, i) => assert.ok(Math.abs(v - S.m.st.view[i]) < 1e-9, sig));
    assert.equal(told.length, 1, `${sig}: the open tile hears of it once`); told[0].forEach((v, i) => assert.ok(Math.abs(v - M[i]) < 1e-9, sig));
    camera.placeAt(2.5, sig === '3333' ? [0.3, -0.4] : [0, 0]);
    assert.deepEqual([S.page.view.patZoom, S.disc.placed().off], [2.5, sig === '3333' ? [0.3, -0.4] : [0, 0]], sig); assert.ok(Math.abs(S.page.view.patLogZoom - Math.log(2.5)) < 1e-12, sig);
  }
});

test('where the print of each copy begins is reckoned once, and kept while a hand slides the open tile', () => {
  // (four walks through the pants for every copy, for some hundred of them, in each picture of a drag. A slide makes the shape anew at each step, and it was reckoned anew by that)
  const gl = new Proxy({ createBuffer: () => ({}), createVertexArray: () => ({}) }, { get: (o, k) => (k in o ? o[k] : /^[A-Z0-9_]+$/.test(String(k)) ? String(k) : () => null) });
  for (const [sig, tile] of [['3333', 0.4], ['oo', 0.5], ['442', 0.4]]) {
    const m = makeModel(parseSignature(sig)), pass = createPrintPass(gl, { p: {}, u: new Proxy({}, { get: (o, k) => String(k) }) }, 3), before = shapeOf(m), kappa = m.kind === 'H' ? 1 : 0;
    let begun = null;
    const rule = skinPrint(m, 'quotient', { dark: true }), wearing = (r) => ({ on: true, rule: r, look() {}, rim() {}, from: (u, { at: from }) => begun.push(from) });
    const draw = (shape, hand, r = rule) => { begun = []; pass({ shape, t: 0, tile, zoom: 1, cellScale: 1, hand, view: m.st.view, cell: CELL }, { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1] }, 1000, 800, () => {}, 1000, { wear: wearing(r), px: 2 }); return begun; };
    const first = draw(before, null);
    assert.ok(new Set(first).size > 2, `${sig}: ${first.length} are on their way`);
    // twenty steps of a hand, and a shape for each. (The page tells the view from the same tile all the while)
    let hand = null;
    const S = kappa ? slide(0.02, 0.5) : [1, 0, 0.03, 0, 1, 0.02, 0, 0, 1];
    for (let k = 0; k < 20; k++) {
      hand = moved(hand, S, { zoom: 1, off: [0, 0], goes: before.goes });
      if (kappa) shift(m, S); else m.st.view = mul(S, m.st.view);
      const shape = openShape(m, printedUnfold(m, CELL), true, 1, hand), now = draw(shape, hand);
      assert.notEqual(shape, before); assert.equal(now.length, first.length, sig);
      // (those that have come to rest are drawn as one, and that begins at the tile's own place: it is the first of them)
      assert.ok(now.filter((x) => first.includes(x)).length >= first.length - 1, `${sig}, step ${k}: ${now.filter((x) => !first.includes(x)).length} of ${now.length} are reckoned anew`);
    }
    // another rule, and another place of the pattern on the tile, have beginnings of their own
    const other = skinPrint(m, 'quotient', { dark: false });
    assert.equal(draw(before, null, other).filter((x) => first.includes(x)).length, 0, `${sig}: another rule`);
    const again = draw(before, null), away = { ...before, home: mul(before.home, before.copies.at(3, 1)) };
    assert.equal(draw(away, null).filter((x) => again.includes(x)).length, 0, `${sig}: another place`);
  }
});
