// open-hand-beside.test.js — what else of the page goes by a hand on the open tile: the name that the Pattern's view has again when it is home (model.js, nameView), the chart that it stands in at the end
// (page-charts.js, afterSheet), the camera's own motions (page-camera.js, carryBy and placeAt), and what the card is told of the copies (gl3-printed.js, landing).
import test from 'node:test';
import assert from 'node:assert/strict';
import { drag, notches, openSheet } from './_open-hand-helpers.js';
import { shapeOf, CELL } from './_open-helpers.js';
import { CUSP_DEPTH_MAX, cuspDepth, makeModel, nameView, parseSignature, placed, rootAt, settle, shift, whileNamed, ROOT_NEAR } from '../src/model.js';
import { locate } from '../src/tile-locate.js';
import { scene } from '../src/pattern.js';
import { createPrintPass } from '../src/gl3-printed.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { openShape } from '../src/open-unfold.js';
import { moved } from '../src/open-hand.js';
import { skinPrint } from '../src/skin-print.js';
import { PLANES, mul } from '../src/three-planes.js';
import { apply, rot } from '../src/hyp.js';
import { baseFluidDomain, picToPieceRaw, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcCopyWord, tcLocate, tcStandOn, tcStanding, tcViewInto } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { valKey } from '../src/tc-group.js';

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

test('on the open tile a hand is on a disc, on the plane or on the globe, whichever chart he has the Pattern in: it goes as in that one', () => {
  // (the half-plane with its line, as the page opens it: under its own tab a wheel goes along that, until a hand has slid it. And the round and the flat charts, which had no row here until Fri 25 Dec 2026: with the page's own chart taken for
  // the open one, what a finger held on Peirce's square was 190 px off)
  const HAND = (S) => { notches(S, 1, at(70, 50)); drag(S, A, B)(); S.frames(90); notches(S, 2, at(70, 50)); }, ROWS = [['3333', 'disc', ['band', 'uhp', 'equi', 'log']], ['532', 'globe', ['peirce', 'stereo', 'lambert']], ['442', 'plane', ['riemann']], ['22i', 'plane', ['ring', 'riemann']], ['*4.', 'plane', ['riemann']]];
  const places = (S) => [[0, 0], [0.2, 0.1], [-0.15, 0.3]].map(([x, y]) => S.at(S.m.kind === 'H' ? [x, y, Math.hypot(1, x, y)] : S.m.kind === 'S' ? [x, y, Math.sqrt(1 - x * x - y * y)] : [x, y, 1]));
  for (const [sig, own, charts] of ROWS) {
    const D = openSheet(sig, { tile: 0.4, chart: own }); HAND(D);
    for (const chart of charts) {
      const S = openSheet(sig, { tile: 0.4, chart }), says = `${sig} in ${chart}`;
      if (chart === 'uhp') { S.parts.charts.openAxis(false); assert.ok(S.page.view.zoomAxis, says); }
      HAND(S);
      D.print.hand.by.forEach((v, i) => assert.ok(Math.abs(v - S.print.hand.by[i]) < 1e-9, `${says}: ${S.print.hand.by}, and in ${own} ${D.print.hand.by}`));
      assert.ok(Math.abs(D.page.view.patZoom - S.page.view.patZoom) < 1e-12, `${says}: ${S.page.view.patZoom}`);
      const there = places(D); places(S).forEach((px, i) => assert.ok(Math.hypot(px[0] - there[i][0], px[1] - there[i][1]) < 1e-6, `${says}: a place stands at ${px}, and in ${own} at ${there[i]}`));
    }
  }
  // (and no nearer than a chart's own numbers go: the deep camera, past 16 times, is the Pattern's alone, and so is what the ball has past the plane's 8)
  for (const [sig, chart, most] of [['3333', 'disc', 16], ['442', 'plane', 8], ['442', 'riemann', 8]]) {
    const N = openSheet(sig, { tile: 0.9, chart }); notches(N, 40, A);
    assert.ok(N.page.view.patZoom <= most + 1e-9 && N.page.view.patZoom > 0.75 * most && !N.disc.placed().deep, `${sig} in ${chart}: ${N.page.view.patZoom}`);
  }
});

test('past 16 times the Pattern keeps its deep camera while the tile only lies open. A hand there puts it aside, and gives it back', () => {
  // (the frame's step went through the hand's call with no hand there: whoever had it at 29 times and pressed Unfold found it at 16. Found Thu 24 Dec 2026. The open picture is as large as at home meanwhile, and a hand's
  // first motion does not change that)
  for (const [chart, mode] of [['disc', 'paint'], ['klein', 'paint'], ['disc', 'plane']]) for (const tile of [0, 0.6, 0.85, 0.95]) for (const touched of [false, true]) {
    const S = openSheet('3333', { tile: 0.95, chart, mode });
    // (Plain has no Pattern at the end: it is taken so near under its own tab)
    if (mode === 'paint') { S.toEnd(); S.frames(3); notches(S, 24, at(60, 40)); S.frames(20); } else S.parts.camera.setZoom(29);
    const { deep } = S.stands(), { patZoom } = S.page.view;
    assert.ok(deep && patZoom > 25, `${patZoom}`);
    if (mode === 'paint') S.fromEnd(0.95);
    S.way(0, tile); S.frames(30);
    assert.deepEqual([S.stands().deep, S.page.view.patZoom], [deep, patZoom], `at ${tile}, with no hand`);
    if (touched) {
      const was = S.stands(), { patLogZoom } = S.page.view, large = S.picture().r, asLeft = (says) => assert.deepEqual([S.stands().deep, S.page.view.patZoom, S.page.view.patLogZoom, S.stands()], [deep, patZoom, patLogZoom, was], says);
      S.say('pointerdown', 1, A); S.frames(4); assert.deepEqual([S.picture().r, S.stands().deep], [large, deep], `at ${tile}: a finger is down, and has not moved`); S.say('pointerup', 1, A); S.frames(4); asLeft('a press');
      S.say('pointerdown', 1, A); S.frames();
      const held = S.under(A); drag(S, A, B); const [x, y] = S.at(held);
      assert.ok(Math.hypot(x - B[0], y - B[1]) < 0.01 && !S.disc.placed().deep && Math.abs(S.picture().r - large) < 1e-6 * large, `at ${tile}: ${S.picture().r} of ${large}, ${x - B[0]}, ${y - B[1]}`);
      S.say('pointerup', 1, B); S.frames(90); S.parts.openHand.comeBack(); S.frames(60); asLeft('and home again');
    } else if (mode === 'paint') { S.way(0, 0.95); S.toEnd(); S.frames(3); assert.deepEqual([S.stands().deep, S.page.view.patZoom], [deep, patZoom], 'and at the end he has it as he left it'); assert.ok(S.disc.deep()); }
  }
});

test('a finger that trembles on the open tile and slides nothing takes nothing from the Pattern, though the other hand draws the thumb into the fold meanwhile and shuts it', () => {
  const S = openSheet('3333', { tile: 0.95 }); S.toEnd(); S.frames(3); notches(S, 24, at(60, 40)); S.frames(20); S.fromEnd(0.95); S.way(0, 0); S.frames(20);
  const was = S.stands(); assert.ok(S.disc.placed().deep);
  S.say('pointerdown', 1, A); S.say('pointermove', 1, at(-59.5, 40)); S.frames(3); assert.equal(S.print.hand, null);
  S.way(0.3, 0); S.frames(3); assert.deepEqual(S.stands(), was, 'in the fold'); S.parts.openHand.unroll(null); S.frames(3); assert.deepEqual(S.stands(), was, 'and shut');
});

test('what was put aside is the Pattern’s again as soon as the picture is home, while the fold comes up with the thumb, and stays so where Unfold is shut meanwhile', () => {
  const S = openSheet('3333', { tile: 0.95 }); S.toEnd(); S.frames(3); notches(S, 24, at(60, 40)); S.frames(20); S.fromEnd(0.95); S.way(0, 0.4); S.frames(20);
  const was = S.stands(); assert.ok(S.disc.placed().deep); drag(S, A, B)(); S.frames(60); S.way(0.3, 0); assert.ok(S.print.hand);
  for (let n = 0; S.print.hand && n < 60; n++) S.frames(); assert.ok(S.told.t < 0.05, `it waited for the picture, and folds from ${S.told.t} on`);
  for (let n = 0; n < 6; n++) { assert.deepEqual(S.stands(), was, `picture ${n} of the fold`); S.frames(); }
  assert.ok(S.told.t < 0.3); S.parts.openHand.unroll(null); S.frames(3); assert.deepEqual(S.stands(), was, 'and shut');
});

test('at the end of Unfold the Pattern stays where he has it, though a hand had put something of it aside on the way there; so it does on the way back, shut, and as it is opened again', () => {
  // (the first drag there, or the first notch, gave it back: the Pattern leapt from 1 to 29 times, and to the place from before all of it. Found Fri 25 Dec 2026)
  const DEEP = [(S) => { S.toEnd(); S.frames(3); notches(S, 24, at(60, 40)); S.frames(20); S.fromEnd(0.95); S.frames(20); assert.ok(S.disc.placed().deep); }, '3333', { tile: 0.95 }], BALL = [() => {}, '442', { tile: 0.9, chart: 'riemann', zoom: 30, off: [-4, 3] }];
  for (const [ready, sig, how] of [DEEP, BALL]) for (const does of ['a drag', 'a notch']) for (const then of ['back', 'shut']) {
    const S = openSheet(sig, how), says = `${sig}, ${does} there, and ${then}`; ready(S);
    const { zoom } = S.stands(); drag(S, A, B)(); S.frames(60); S.toEnd(); S.frames(4);
    const came = S.stands().zoom; assert.ok(came < zoom / 3 && !S.disc.placed().deep, `${says}: ${came} times, and it was ${zoom}`);
    if (does === 'a drag') { drag(S, at(0, 0), at(50, 30))(); S.frames(2); } else notches(S, -1, at(90, 50));
    const has = S.stands(), stays = (what) => { S.frames(60); assert.deepEqual(S.stands(), has, `${says}: ${what}`); };
    assert.ok(Math.abs(has.zoom / came - (does === 'a drag' ? 1 : 0.87)) < 0.01, `${says}: ${came} times, and then ${has.zoom}`); stays('at the end');
    if (then === 'back') { S.fromEnd(0.9); stays('back among the copies'); } else S.parts.openHand.unroll(null);
    stays('later'); S.way(0, 0.6); stays('opened again'); S.way(0, 0); stays('and at the tile');
  }
});

test('the end of Unfold comes while the picture is still on its way home: the Pattern has what was put aside again, too', () => {
  for (const [sig, how, ready] of [['3333', { tile: 0.95 }, (S) => { S.toEnd(); S.frames(3); notches(S, 24, at(60, 40)); S.frames(20); S.fromEnd(0.95); S.frames(20); }], ['442', { tile: 0.9, chart: 'riemann', zoom: 30, off: [-4, 3] }]]) for (const after of [0, 5, 12]) {
    const S = openSheet(sig, how); ready?.(S); const was = S.stands(); drag(S, A, B)(); S.frames(60); S.parts.openHand.comeBack(); S.frames(after); assert.ok(S.print.hand && S.stands().zoom < was.zoom / 3);
    S.toEnd(); S.frames(1); assert.deepEqual(S.stands(), was, `${sig}, ${after} pictures on its way`);
  }
});

test('the charts are told once of what a hand has done: what he does with the Pattern at the end after that is its own', () => {
  // (a ball that he had zoomed there about a place beside its middle leapt by a hundred px as another print was chosen, or Unfold shut)
  for (const later of [(S) => { S.page.print.kind = 'kagome'; S.parts.print.syncTorus(true, true, true); }, (S) => S.parts.openHand.unroll(null)]) {
    const S = openSheet('442', { tile: 0.9, chart: 'riemann', zoom: 5, off: [-1.5, 1] }); drag(S, A, B)(); S.frames(60); notches(S, -2, A); S.toEnd(); S.frames(3);
    const told = S.stands().off; notches(S, 3, at(200, 100)); S.frames(3); const has = S.stands(); assert.ok(Math.hypot(has.off[0] - told[0], has.off[1] - told[1]) > 0.3 && S.print.hand, `${has.off}`);
    later(S); S.frames(5); assert.deepEqual(S.stands(), has);
  }
});

/** So far a place of the tile stands from there, px. */
const px = (S, p, q) => { const [x, y] = S.at(p); return Math.hypot(x - q[0], y - q[1]); };

test('a flat Pattern on a ball or a ring: the open picture is as large as it lay under a hand, home the ball stands as it did, and at the end the pane has in its middle what it had', () => {
  // (Past 8 times the open picture shrank to 8 parts of the Pattern's zoom with the first px of a drag. Under Plain, which has the plane's middle in the pane's own, it leapt then by as much as a wheel had brought the
  // ball aside, 600 px on the built page; and a ball that was made smaller on the open tile stood outside the pane at the end. Found Fri 25 Dec 2026)
  for (const mode of ['paint', 'plane']) for (const [sig, chart, zoom, off] of [['442', 'riemann', 3, [0.4, -0.2]], ['442', 'riemann', 5, [-1.4, -0.8]], ['442', 'riemann', 12, [0, 0]], ['442', 'riemann', 30, [-12, 7]], ['22i', 'ring', 2, [0, 0]], ['o', 'riemann', 100, [0, 0]], ['*4.', 'riemann', 3, [0.3, 0.2]]]) for (const tile of [0, 0.4, 0.9]) {
    const S = openSheet(sig, { tile, mode, chart, zoom, off }), says = `${sig} in ${chart} ${zoom} times, ${mode}, at ${tile}`, was = S.stands(), { r, mid } = S.picture(), P = [0.2, 0.1, 1], stood = S.at(P);
    S.say('pointerdown', 1, A); S.frames(3); assert.deepEqual([S.stands(), S.picture().r, S.picture().mid], [was, r, mid], `${says}: a finger is down, and has not moved`); S.say('pointerup', 1, A); S.frames(3); assert.deepEqual([S.stands(), S.print.hand], [was, null], says);
    if (sig !== '*4.') {
      const from = at(-60, 0), to = at(50, 0), held = S.under(from); drag(S, from, to)();
      assert.ok(px(S, held, to) < 0.01 && Math.abs(S.picture().r - r) < 1e-9 * r, `${says}: what a finger held is ${px(S, held, to)} px off, and it is ${S.picture().r / r} times as large`); S.frames(120);
    }
    for (const n of [-3, 2]) {
      // (about the pointer; but a rosette about its point, which stands in the middle for good: his note of Sun 6 Dec 2026, 16:00)
      const Q = at(70, 0), size = S.picture().r, stays = sig === '*4.' ? S.picture().mid : Q, held = S.under(stays); notches(S, n, Q);
      assert.ok(px(S, held, stays) < 0.01 && (n < 0 ? S.picture().r < 0.8 * size : S.picture().r > 1.15 * size), `${says}, ${n} notches: ${px(S, held, stays)} px off, and ${S.picture().r / size} times as large`);
    }
    if (tile > 0.8 && mode === 'paint') {
      const { zoom: near } = S.stands(); S.toEnd(); S.frames(3);
      const { zoom: z, off: o } = S.stands(); assert.equal(z, near, says); o.forEach((v, i) => assert.ok(Math.abs(v / z - off[i] / zoom) < 1e-9, `${says}: at the end the ball's middle is ${o} aside at ${z} times, and it was ${off} at ${zoom}`));
      continue;
    }
    S.parts.openHand.comeBack(); for (let n = 0; S.print.hand && n < 90; n++) S.frames();
    assert.deepEqual(S.stands(), was, `${says}: home`); assert.ok(px(S, P, stood) < 1e-6 && Math.abs(S.picture().r - r) < 1e-9 * r, says);
  }
  // (at the end of its zoom there is no nearer; and shut where it lies slid, the ball stands by the same rule as at the end)
  const E = openSheet('442', { tile: 0.4, chart: 'riemann', zoom: 30 }); notches(E, 3, A); assert.deepEqual([E.page.view.patZoom, E.print.hand], [30, null]);
  const T = openSheet('442', { tile: 0.4, chart: 'riemann', zoom: 5, off: [-1.5, 1] }); drag(T, A, at(-10, 30))(); T.frames(60); notches(T, -3, A); T.parts.openHand.unroll(null);
  const { zoom, off } = T.stands(); assert.ok(zoom < 4 && Math.abs(off[0] / zoom + 0.3) < 1e-9 && Math.abs(off[1] / zoom - 0.2) < 1e-9, `${zoom} times, ${off}`);
});

test('where another chart brings the Pattern back out of a cusp under a hand, the open tile goes with it: it lies on a copy still', () => {
  // (the half-plane has it as deep as it likes, and a disc two units: page-charts.js, fenceIn)
  for (const goesHome of [false, true]) {
    const S = openSheet('23i', { chart: 'uhp', tile: 0.95 }), { home } = S.told.shape, { inv } = PLANES[1];
    S.toEnd(); for (let k = 0; k < 8; k++) { S.parts.camera.moveStep({ S: slide(0.5, -Math.PI / 2), allowExcursion: true }, 0, true, true); S.frames(); }
    const deep = cuspDepth(S.m); assert.ok(deep > CUSP_DEPTH_MAX + 1, `it is ${deep} deep`);
    S.fromEnd(0.95); S.frames(2); drag(S, at(-20, 0), at(20, 10))(); S.frames(60); assert.ok(S.print.hand);
    if (goesHome) { S.parts.openHand.comeBack(); S.frames(8); }
    const told = [], { moved: tell } = S.parts.openHand; S.parts.openHand.moved = (M) => { told.push(M); tell(M); };
    S.parts.charts.setChart('disc'); S.frames(2);
    assert.ok(told.length && cuspDepth(S.m) < CUSP_DEPTH_MAX + 0.01, `${told.length} motions, and it is ${cuspDepth(S.m)} deep`);
    const places = (M) => [[0.1, 0.05], [-0.1, 0.1]].map(([x, y]) => { const q = M.slice(0, 9), p = [x, y, Math.hypot(1, x, y)], w = [0, 3, 6].map((r) => q[r] * p[0] + q[r + 1] * p[1] + q[r + 2] * p[2]), t = locate(S.m.geo, w), b = inv(t.M); return [t.y, ...[0, 3, 6].map((r) => b[r] * w[0] + b[r + 1] * w[1] + b[r + 2] * w[2])]; });
    const a = places(S.told.shape.near), b = places(mul(S.m.st.view, home)); a.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - b[i][k]) < 1e-5 * (1 + Math.abs(v)), `${p}, and the tile's own place is ${b[i]}`)));
  }
});

test('a view that stands elsewhere for a moment is put back whole, whatever is asked meanwhile and where the asking throws', () => {
  for (const sig of ['3333', '*238c', 'ff', '442', '532']) {
    const m = makeModel(parseSignature(sig)), away = m.kind === 'H' ? slide(1.4, sig === 'ff' ? 0 : 2) : rot(0.7);
    if (m.kind === 'H') { shift(m, slide(0.7, sig === 'ff' ? 0 : 1)); placed(m); }
    const all = () => structuredClone([m.st.view, m.st.root, m.st.colorPerm, m.geo?.M, m.geo?._expectedView, m.geo?._expectedRoot, m.geo?._originRel, m.geo?.cam]), was = all(), name = { view: mul(away, m.st.view), root: m.st.root, perm: m.st.colorPerm && [2, 0, 1] };
    assert.deepEqual(whileNamed(m, name, () => { if (m.kind === 'H') placed(m); return m.st.view.slice(); }), name.view, `${sig}: it stands there`);
    assert.deepEqual(all(), was, sig);
    assert.throws(() => whileNamed(m, name, () => { throw new Error('no'); }), /no/);
    assert.deepEqual(all(), was, `${sig}: and after a throw`);
  }
});

test('an address that is asked for beside a slid tile leaves the picture alone: it is not told, laid or drawn again', () => {
  // (the view came back from the place before the hand as a copy of itself, and the open figure took that for a picture that had moved. Found by the page twin, Fri 25 Dec 2026)
  for (const sig of ['3333', '*238c', 'o3']) {
    const S = openSheet(sig, { tile: 0.8 }), { m, print, parts, said } = S;
    drag(S, A, B)(); S.frames(60);
    const { view, colorPerm } = m.st, was = { ...said };
    for (let k = 0; k < 5; k++) {
      assert.ok(parts.openHand.part().by, sig);
      assert.ok(print.told && m.st.view === view && m.st.colorPerm === colorPerm, `${sig}: the figure knows the picture still`);
      S.frames(2);
    }
    assert.deepEqual({ ...said }, was, sig);
  }
});

test('another chart taken while what lies open is slid: at home the Pattern is as though no hand had been there, and the tile does not leap as it comes there', () => {
  // (the band was levelled, and taken leave of, by the Pattern as it lay slid: its line was not level at home, and the tile leapt by up to 340 px as the band was taken and by 270 more as it came home. Found by a walk by lot,
  // Fri 25 Dec 2026)
  const P = [0.1, 0.05, Math.hypot(1, 0.1, 0.05)];
  for (const sig of ['3333', '*642', 'o3', 'of']) for (const before of [false, true]) for (const [from, to] of [['disc', 'band'], ['klein', 'band'], ['band', 'disc'], ['band', 'uhp'], ['disc', 'uhp'], ['disc', 'klein'], ['uhp', 'equi']]) {
    const [S, N] = [0, 1].map(() => { const T = openSheet(sig, { tile: 0.8, chart: from }); if (before) { T.parts.camera.carryBy(slide(1.1, 0)); T.parts.print.syncTorus(true, true, true); T.frames(2); } return T; }), says = `${sig}${before ? ', slid before' : ''}, ${from} to ${to}`;
    drag(S, A, B)(); S.frames(60); const [was, stood] = [S, N].map((T) => T.at(P)); S.parts.charts.setChart(to); N.parts.charts.setChart(to); S.frames(1); N.frames(1);
    if (px(N, P, stood) < 1e-6) assert.ok(px(S, P, was) < 1e-6, `${says}: it leaps by ${px(S, P, was)} px as the chart is taken, and with no hand not at all`);
    S.parts.openHand.comeBack(); const steps = []; for (let last = S.at(P); S.print.hand && steps.length < 90;) { S.frames(); steps.push(px(S, P, last)); last = S.at(P); }
    assert.ok(steps.length > 10 && steps.at(-1) < 3, `${says}: px a picture ${steps.map((v) => v.toFixed(0)).join(' ')}`);
    S.stands().view.forEach((v, i) => assert.ok(Math.abs(v - N.stands().view[i]) < 1e-6, `${says}: home the Pattern stands at ${S.stands().view}, and with no hand at ${N.stands().view}`)); assert.ok(Math.abs(S.page.view.uhpAngle - N.page.view.uhpAngle) < 1e-6, `${says}: turned by ${S.page.view.uhpAngle}, and by ${N.page.view.uhpAngle}`);
  }
});

test('with Time + Color another chart or another print taken beside a slid tile leaves each place of the picture on its copy, and a way home that the end of Unfold cuts short ends on the copy of before the hand', () => {
  // (the Pattern is stood for a moment as it was before the hand, and then as it is. Both went through the count of the copies as one picture by two names, and half of the views came out on another copy)
  const PLACES = [[0, 0], [0.4, 0.1], [-0.3, 0.5], [0.9, 0.7], [-1.1, 0.2]].map(([x, y]) => [x, y, Math.hypot(1, x, y)]);
  let away = 0;
  try {
    for (const [sig, law] of [['3333', 'c3.0.1.2'], ['*642', 'c2.0.0.1'], ['o3', 'c3.1.0']]) for (const a of [0.3, 2.1, 4.4]) for (const does of ['the band', 'the half-plane', 'the disc', 'another print', 'the end']) {
      tcClear();
      const S = openSheet(sig, { tile: 0.8, chart: does === 'the disc' ? 'klein' : null }), { m, print, page, parts } = S;
      tcSet({ ...tcParse(law), sig: tcSigOf(m) });
      const base = baseFluidDomain(m), { tc } = tcPlanOn(m, base), look = () => { const T = tcViewInto(tc, picToPieceRaw(m, base), m.st); return PLACES.map((x) => valKey(tc.vals[tcLocate(tc, apply(T, x)).vi])).join(' '); };
      const opened = look(), stood = S.stands().view, by = [160 * Math.cos(a), 160 * Math.sin(a)], says = `${sig}, a hand to ${a}, ${does}`;
      for (let k = 0; k < 2; k++) { drag(S, at(-by[0] / 2, -by[1] / 2), at(by[0] / 2, by[1] / 2))(); S.frames(60); }
      const { view, root } = S.stands(), right = look();
      if (tcStanding(m.st).get(tc.uid).vi) away++;
      if (does === 'the end') {
        parts.openHand.comeBack(); S.frames(3); look(); S.toEnd(); S.frames(2);
        S.stands().view.forEach((v, i) => assert.ok(Math.abs(v - stood[i]) < 1e-9, `${says}: the Pattern stands as it did before the hand`));
        assert.equal(look(), opened, says);
        continue;
      }
      if (does === 'another print') { page.print.kind = 'clocks'; print.reset('paint', 1); } else parts.charts.setChart({ 'the band': 'band', 'the half-plane': 'uhp', 'the disc': 'disc' }[does]);
      S.frames(2);
      assert.deepEqual([S.stands().root, S.stands().view], [root, view], `${says}: what lies slid stays where it is`);
      assert.equal(look(), right, says);
    }
  } finally { tcClear(); }
  assert.ok(away > 15, `${away} of 45 views stood on another copy than the first`);
});

test('an assignment that is put on, changed or taken up beside a slid tile: the address opens the same colours, and the Pattern has them at home and at the end', () => {
  // (the address says which copy the Pattern stood on before the hand, and by then there was no assignment, or another: the link opened in other colours. Found on the built page, Fri 25 Dec 2026)
  const PLACES = [[0, 0], [0.4, 0.1], [-0.3, 0.5], [0.9, 0.7], [-1.1, 0.2]].map(([x, y]) => [x, y, Math.hypot(1, x, y)]), put = (m, law) => { tcSet({ ...tcParse(law), sig: tcSigOf(m) }); return tcPlanOn(m, baseFluidDomain(m)).tc; };
  const look = (m, tc) => { const T = tcViewInto(tc, picToPieceRaw(m, tc.base), m.st); return PLACES.map((x) => valKey(tc.vals[tcLocate(tc, apply(T, x)).vi])).join(' '); };
  let said = 0;
  try {
    for (const [sig, before, law] of [['3333', '', 'c3.0.1.2'], ['3333', 'c3.1.1.1', 'c3.0.1.2'], ['o3', '', 'c3.1.0'], ['o3', 'c2.0.1', 'c3.1.0_t2.0.1'], ['*642', '', 'c2.0.0.1']]) for (const a of [0.3, 2.1, 4.4]) for (const then of ['the link', 'home', 'the end']) {
      tcClear();
      const S = openSheet(sig, { tile: 0.8 }), { m, parts } = S, by = [160 * Math.cos(a), 160 * Math.sin(a)], says = `${sig}, a hand to ${a}, then ${law}, ${then}`, stood = S.stands().view;
      if (before) look(m, put(m, before));
      for (let k = 0; k < 2; k++) { drag(S, at(-by[0] / 2, -by[1] / 2), at(by[0] / 2, by[1] / 2))(); S.frames(60); }
      const tc = put(m, law), right = look(m, tc), part = parts.openHand.part(), word = tcCopyWord(part.stood, tc);
      if (word) said++;
      // (what the page opens by it: page-load.js and page-open-hand.js, put)
      const N = openSheet(sig, { tile: 0.8 });
      if (word) tcStandOn(N.m.st, word);
      if (then === 'the link') { look(N.m, tc); N.parts.openHand.put({ by: part.by, zoom: null, off: null }); assert.equal(look(N.m, tc), right, `${says}: ${word || 'no copy'}`); continue; }
      parts.openHand.comeBack(); S.frames(then === 'home' ? 90 : 3); if (then === 'the end') { S.toEnd(); S.frames(2); }
      S.stands().view.forEach((v, i) => assert.ok(Math.abs(v - stood[i]) < 1e-9, `${says}: the Pattern stands as it did before the hand`));
      assert.equal(look(m, tc), look(N.m, tc), says);
    }
  } finally { tcClear(); }
  assert.ok(said > 10, `${said} of 45 links name a copy`);
});

test('another chart taken with no hand there, or in the fold: what lies open is told how the Pattern stands in it, and does not leap under the first px of a drag', () => {
  for (const [sig, from, to, zoom, off] of [['3333', 'disc', 'klein', 1.5, [0.3, -0.2]], ['3333', 'klein', 'band', 1.5, [0.3, -0.2]], ['442', 'riemann', 'plane', 5, [-1.4, 0.8]], ['22i', 'riemann', 'ring', 5, [0.5, 0]]]) {
    const S = openSheet(sig, { tile: 0.98, chart: from, zoom, off }), says = `${sig}, ${from} to ${to}`; if (zoom === 1.5) { S.way(0.3, 0); S.frames(2); } S.parts.charts.setChart(to); S.way(0, 0.98); S.frames(2);
    assert.deepEqual([S.told.zoom, S.told.off], [S.stands().zoom, [0, 0]], says);
    const held = S.under(A); drag(S, A, at(-40, 40)); assert.ok(px(S, held, at(-40, 40)) < 0.05 || sig === '22i', `${says}: what a finger holds is ${px(S, held, at(-40, 40))} px off`);
  }
});

test('the companion pane goes with a picture that is named anew, and the list of what is printed is made anew where a hand has slid it', () => {
  // (as in the first test here: told from a tile that is not the nearest any more)
  const S = openSheet('3333', { tile: 0.4, ready: (m) => shift(m, slide(1.9, 0.9)) }), { pane } = S.parts, { st } = S.m, first = { view: st.view.slice(), root: st.root }, there = (B) => mul(B, PLANES[1].inv(S.m.st.view));
  settle(S.m);
  assert.ok(st.view.some((v, i) => Math.abs(v - first.view[i]) > 0.1), 'it goes by another name');
  Object.assign(pane, { on: true, B: mul(rot(0.3), st.view) }); const was = there(pane.B);
  pane.nameAgain(first); there(pane.B).forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 1e-9, `${there(pane.B)}, and it was ${was}`)); pane.on = false;
  // (the picture that the tile wears stands, and nothing draws the Pattern meanwhile: slid or brought nearer, that has another list by then)
  drag(S, A, B)(); S.frames(30);
  for (const does of [() => drag(S, B, A)(), () => notches(S, 1, A)]) { S.page.pane.scStale = false; does(); assert.equal(S.page.pane.scStale, true); S.frames(30); }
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

test('a strip that a hand has slid along has tiles which its opening had not planned, and in a print that is a rule each of them has a beginning', () => {
  // (the stage asked the planned ones for the place of such a tile, there was none, and it threw in every picture: 22∞, ∗22∞ and ∗∞∞ in the Quotient, from 0.9 of Unfold on. Nor was an address written any more.
  // Found on the built page, Fri 25 Dec 2026, 02:33)
  const gl = new Proxy({ createBuffer: () => ({}), createVertexArray: () => ({}) }, { get: (o, k) => (k in o ? o[k] : /^[A-Z0-9_]+$/.test(String(k)) ? String(k) : () => null) });
  for (const sig of ['22i', '*22i', '*ii', 'ii', '2*i']) for (const off of [0.7, -3.1, 9.4]) {
    const m = makeModel(parseSignature(sig)), pass = createPrintPass(gl, { p: {}, u: new Proxy({}, { get: (o, k) => String(k) }) }, 3), before = shapeOf(m), begun = [];
    const wear = { on: true, rule: skinPrint(m, 'quotient', { dark: true }), look() {}, rim() {}, from: (u, { at: from }) => begun.push(from) }, S = [1, 0, off, 0, 1, 0, 0, 0, 1];
    m.st.view = mul(S, m.st.view);
    const hand = moved(null, S, { zoom: 1, off: [0, 0], goes: before.goes }), shape = openShape(m, printedUnfold(m, CELL), true, 1, hand);
    const draw = () => { begun.length = 0; pass({ shape, t: 0, tile: 0.95, zoom: 1, cellScale: 1, hand, view: m.st.view, cell: CELL }, { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1] }, 1000, 800, () => {}, 1000, { wear, px: 2 }); return begun.slice(); };
    const first = draw(), says = `${sig}, ${off} along`;
    assert.ok(first.length > before.copies.count, `${says}: ${first.length} tiles, and ${before.copies.count} were planned`);
    assert.ok(first.every(Boolean), says);
    // (and what is reckoned for them is kept, as it is for the others. The first of the list is the sheet under them, which goes with the picture)
    const kept = draw().filter((x) => first.includes(x)).length;
    assert.ok(kept >= first.length - 1, `${says}: ${first.length - kept} are reckoned anew`);
  }
});
