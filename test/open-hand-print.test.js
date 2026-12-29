// open-hand-print.test.js — what an open tile and its copies wear while a hand slides them (src/torus-print.js): a picture that is of the one tile is not drawn again for every step, and one of the pattern as it
// stands is, and lies where the pattern is by then; the stage is told of every step, and the disc is laid for the next picture only when the hand's call is over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, clock, drag, notches, openSheet, twoFingers } from './_open-hand-helpers.js';
import { loop } from '../src/loop.js';
import { scene } from '../src/pattern.js';
import { farOf } from '../src/open-hand.js';
import { sheetOnScreen } from '../src/gl3-printed.js';
import { locate } from '../src/tile-locate.js';
import { torusCell } from '../src/torus-print.js';
import { PLANES, apply, mul, sameView } from '../src/three-planes.js';
import { inv3 } from '../src/gl-math.js';
import { inv, rot } from '../src/hyp.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { settle } from '../src/model.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { packed, sightOf } from '../src/open-picture.js';
import { besideThePage, drawsOf } from './_print-card.js';

const at = (x, y) => [40 + 600 + x, 60 + 400 + y], A = at(-60, 40), B = at(90, -30);
/** Where the first of the copies' own picture gives way to the Pattern's, of their way (torus-print.js, MOST_OUT). */
const MOST_OUT = 0.56;
/** An open surface in that print, with an assignment where one is given. */
const sheet = (sig, tile, { kind = 'pebbles', tc = '', ...how } = {}) => { tcClear(); const S = openSheet(sig, { tile, kind, ready: (m) => { if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) }); }, ...how }); return S; };

// Which of them wear a picture of the one tile, up to which place of the copies' way: on the globe to the end, elsewhere until the pattern itself comes up between the copies. o and ∗∗ have the pattern's repeat from
// the first on; so has a flat surface whose copies have colours of their own, as soon as they come. In the disc and on the globe such copies have a picture of the pattern round the tile, with room for some of a slide.
const WEARS = [
  ['3333', {}, MOST_OUT], ['*237', { chart: 'klein' }, MOST_OUT], ['*238c', {}, MOST_OUT], ['3333', { kind: 'scrolls', tc: 'c2.1.0.0.1' }, MOST_OUT], ['442', {}, MOST_OUT], ['22i', {}, MOST_OUT], ['*4.', {}, MOST_OUT], ['532', {}, 1],
  ['442', { kind: 'scrolls', tc: 'c2.1.0.1' }, 0], ['o', {}, -1], ['**', {}, -1], ['332', { kind: 'scrolls', tc: 'c3.1.2.0' }, 1], ['3333', { kind: 'quotient' }, -1], ['3333', { mode: 'plane' }, -1],
];

test('a print that stands is not drawn again under a hand on the flat tile, and is once the pattern itself comes up between the copies; the stage is told of every step', () => {
  for (const [sig, how, till] of WEARS) for (const tile of [0, 0.3, 0.55, 0.6, 0.9]) {
    const S = sheet(sig, tile, how), says = `${sig} ${JSON.stringify(how)} at ${tile}`, had = { ...S.said }, worn = S.told.cell;
    assert.equal(S.print.steady, tile <= till, says);
    let told = 0;
    S.say('pointerdown', 1, A); S.frames();
    for (let k = 1; k <= 20; k++) { const n = S.said.stage; S.say('pointermove', 1, at(-60 + 7.5 * k, 40 - 3.5 * k)); S.frames(); if (S.said.stage > n) told++; }
    assert.ok(told >= 18, `${says}: the stage is told of ${told} steps of 20`);
    const drawn = S.said.draws - had.draws;
    // (a print that is a rule, and Plain, have no picture at all)
    if (how.kind === 'quotient' || how.mode) assert.equal(drawn, 0, says);
    // (that is laid anew every half unit of a slide, and where the globe has turned by more than its room: open-picture.js)
    else if (tile <= till && !S.told.cell.own && (tile > 0 || S.m.kind === 'S')) assert.ok(drawn <= 6, `${says}: it is painted ${drawn} times in 20 steps`);
    else if (tile <= till) { assert.deepEqual([drawn, S.said.asked - had.asked], [0, 0], `${says}: it is painted again`); assert.equal(S.told.cell, worn, says); }
    // (and the pattern's own picture stands under a hand: on the plane, where it goes on without end, once for all, and in the disc for a third of its radius. A rosette's does not go on, and the globe's is a cap of it)
    else if (!S.m.st.rosette && S.m.kind !== 'S') assert.ok(drawn <= (S.m.kind === 'H' ? 5 : 2), `${says}: it is painted ${drawn} times in 20 steps`);
    else assert.ok(drawn >= 18, `${says}: it is painted ${drawn} times in 20 steps`);
    // (nor as it runs on, or is brought nearer: once at the most, where the page reads the tile off another copy)
    if (tile <= till) { S.say('pointerup', 1, B); S.frames(60); notches(S, 2, B); assert.ok(S.said.draws - had.draws <= (S.told.cell.own || S.m.kind === 'E' ? 2 : 9), `${says}: ${S.said.draws - had.draws} times more as it is brought nearer`); }
  }
  tcClear();
});

test('what the copies read while that picture stands is what lies there: it is read where the tile lay as it was drawn', () => {
  for (const [sig, how] of [['3333', {}], ['*237', { chart: 'klein' }], ['*238c', {}], ['oo', {}], ['442', {}], ['22i', {}], ['o', {}], ['**', {}], ['442', { kind: 'scrolls', tc: 'c2.1.0.1' }]]) for (const tile of [0.6, 0.9]) for (const px of [2, 9, 16]) {
    const S = sheet(sig, tile, how), says = `${sig} ${how.kind ?? ''} at ${tile}, ${px} px a step`, places = [[0, 0], [0.2, 0.1], [-0.3, 0.4]].map(([x, y]) => (S.m.kind === 'H' ? [x, y, Math.hypot(1, x, y)] : [x, y, 1]));
    // (seven units away, where the wall is, the numbers have four digits left: 6e-5 on one machine and 1.4e-4 on another)
    // (told.cell is the picture that is worn, and said.view the view that the last one was drawn from: they are one, for here none comes late. home: the tile's place then, for the page may tell the pattern from
    // another tile since. Far out, where all tiles are alike, it is drawn as the page tells the pattern then: the tile's place by that name is as good, and open-hand-meets.test.js holds the two to be one pattern)
    let homes = [], drawn = -1;
    const look = () => {
      const { shape, cell } = S.told; if (S.said.draws !== drawn) { ({ draws: drawn } = S.said); homes = [shape.home, ...(S.m.kind === 'H' && shape.alike() ? [mul(inv(S.m.st.view), shape.near)] : [])]; }
      // (the first step wears the pattern as it goes, and any copy is as good there)
      if (!cell.seen) return;
      const back = S.m.kind === 'H' ? inv(S.said.view) : inv3(S.said.view), eye = cell.home ? mul(S.said.view, cell.home) : null;
      for (const p of places) { const q = apply(shape.view, p), there = apply(back, eye ? apply(eye, q) : q), lies = homes.map((home) => apply(home, p)); assert.ok(lies.some((l) => there.every((v, i) => Math.abs(v / there[2] - l[i] / l[2]) < 1e-3)), `${says}: it reads ${there}, and ${lies.join(' or ')} lies there`); }
    };
    S.say('pointerdown', 1, A); S.frames();
    for (let k = 1; k <= 20; k++) { S.say('pointermove', 1, at(-60 + px * k, 40 - 0.4 * px * k)); S.frames(); if (S.said.view) look(); }
    assert.ok(S.told.cell.seen, `${says}: it stands`);
    // at rest it is drawn once more where it had been drawn too small, and let go of with the hand's part
    S.say('pointerup', 1, at(-60 + 20 * px, 40 - 8 * px)); S.frames(); for (let n = 0; n < 600 && S.disc.moving(); n++) S.frames(); S.frames(3); const { draws } = S.said; S.print.rested(); S.frames(3); look();
    assert.ok(S.said.draws - draws <= 1, says);
  }
  tcClear();
});

test('with the scissors on, and shut, nothing stands so: the picture there is of the small pane, or of the closed figure', () => {
  const S = sheet('3333', 0.3);
  assert.equal(S.print.steady, true);
  S.page.layout.decomposing = true; assert.equal(S.print.steady, false); S.page.layout.decomposing = false;
  S.way(0.4, 0); S.frames(2); assert.equal(S.print.steady, false);
});

test('the disc is laid for the next picture when the hand’s call is over, and not in it', () => {
  // (in the call the disc is the open picture, and is told the Pattern's middle and size when it ends: laid in it, two fingers lost their picture by hundreds of px)
  for (const [sig, how] of WEARS) for (const tile of [0, 0.7]) {
    const S = sheet(sig, tile, how), says = `${sig} ${JSON.stringify(how)} at ${tile}`;
    twoFingers(S, [at(-60, 0), at(60, 0)], [at(-90, 30), at(80, -40)])(); S.frames(100); notches(S, 2, B);
    assert.deepEqual(S.said.within, [], says);
    // and it is laid by then: what is drawn next is as large as the tile's own picture wants it, or the Pattern as it stands, whatever the hand has done with its size
    if (how.kind !== 'quotient' && !how.mode) { const { cell } = S.told; if (cell.lens) assert.ok(Math.abs(S.disc.zoom - cell.lens) < 1e-9 * cell.lens || cell.plane, `${says}: ${S.disc.zoom}, and not ${cell.lens}`); }
  }
  tcClear();
});

/** The place of the pattern that a place of the tile wears now: through the picture that is on it (told.cell), and what that picture is of. */
const wornAt = (S, p) => { const q = apply(mul(S.told.cell.home, S.told.shape.view), p); return [q[0] / q[2], q[1] / q[2]]; };

test('o and ∗∗, which wear the pattern’s repeat, wear at each place what lay there before the hand, in every picture, and once they are home', () => {
  for (const [sig, how] of [['o', {}], ['**', {}], ['o', { kind: 'scrolls', tc: 'c2.1.0' }], ['o', { ready: (m) => { m.st.view = mul(rot(0.7), m.st.view); } }], ['442', { kind: 'scrolls', tc: 'c2.1.0.1' }]]) for (const tile of [0, 0.4, 0.8, 1 - 1e-9]) {
    const S = sig === '442' && tile === 0 ? null : sheet(sig, tile, how), says = `${sig} ${how.kind ?? ''} at ${tile}`;
    if (!S) continue;
    const places = [[0.1, 0.2, 1], [-0.3, 0.15, 1], [0.4, -0.25, 1]], was = places.map((p) => wornAt(S, p)), { inverse } = S.told.cell, V = S.m.st.view;
    // (the repeat's own sides, in the pattern: a place and the same place a repeat on wear one thing)
    const sides = (() => { const [a, b, c, d] = inverse, D = a * d - b * c, turned = inv3([V[0], V[1], 0, V[3], V[4], 0, 0, 0, 1]); return [[d / D, -b / D], [-c / D, a / D]].map(([x, y]) => apply(turned, [x, -y, 0])); })();
    const gap = (p, q) => { const dx = q[0] - p[0], dy = q[1] - p[1], [[ax, ay], [bx, by]] = sides, D = ax * by - ay * bx, u = (dx * by - dy * bx) / D, v = (ax * dy - ay * dx) / D; return Math.hypot((u - Math.round(u)) * ax + (v - Math.round(v)) * bx, (u - Math.round(u)) * ay + (v - Math.round(v)) * by); };
    let most = 0;
    const look = () => places.forEach((p, i) => { most = Math.max(most, gap(was[i], wornAt(S, p))); });
    S.say('pointerdown', 1, at(-60, 0)); S.say('pointerdown', 2, at(60, 0)); S.frames(); look();
    for (let k = 1; k <= 24; k++) { S.say('pointermove', 1, at(-60 - 2 * k, 2 * k)); S.say('pointermove', 2, at(60 + k, -3 * k)); S.frames(); look(); }
    S.say('pointerup', 1, at(-108, 48)); S.say('pointerup', 2, at(84, -72)); for (let k = 0; k < 100; k++) { S.frames(); look(); }
    assert.ok(most < 1e-6, `${says}: the print slips by ${most} on the tile`);
    assert.ok(farOf(S.print.hand, 0) > 0.05 && Math.abs(S.print.hand.by[1]) > 0.3, `${says}: and it has been slid and turned`);
    // (home again it is of the Pattern's own view. Until Fri 25 Dec 2026 it was read there as it had lain under the hand, and the chainmail of ∗∗ stood 40 px beside its tile until something else moved)
    S.parts.openHand.comeBack(); for (let k = 0; k < 80; k++) S.frames(); look();
    assert.ok(!S.print.hand && most < 1e-6, `${says}: home, and the print is ${most} beside its place`);
  }
  tcClear();
});

test('and in a print that is a rule, which the card reckons for each place of the tile, they lie where they lay', () => {
  for (const sig of ['o', '**', '3333', '442']) {
    const S = sheet(sig, 0.4, { kind: 'quotient' }), { home } = S.told.shape;
    twoFingers(S, [at(-60, 0), at(60, 0)], [at(-90, 30), at(80, -40)])(); S.frames(100);
    // (as long as the page tells the pattern from the same tile, which so short a way leaves it)
    assert.ok(S.print.hand && S.told.shape.home !== home, sig); S.told.shape.home.forEach((v, i) => assert.ok(Math.abs(v - home[i]) < 1e-7, `${sig}: ${v}, and it was ${home[i]}`));
  }
});

test('o that two fingers turn is turned once, and its tile is the one that it was', () => {
  // (its sides are read off the Pattern, which is turned with it: until the hand kept them the tile was made of turned sides and turned as well)
  const S = sheet('o', 0.3), { uv } = S.told.shape.flat, corners = [0, 1, 2, 3].map((i) => [uv[2 * i], uv[2 * i + 1], 1]), was = corners.map(S.at), had = Float32Array.from(uv), { mid } = S.picture();
  twoFingers(S, [[mid[0] - 80, mid[1]], [mid[0] + 80, mid[1]]], [[mid[0], mid[1] + 80], [mid[0], mid[1] - 80]], { stay: 40 });
  assert.deepEqual(Float32Array.from(S.told.shape.flat.uv), had);
  corners.map(S.at).forEach((q, i) => { const [x, y] = [was[i][0] - mid[0], was[i][1] - mid[1]]; assert.ok(apart(q, [mid[0] + y, mid[1] - x]) < 0.5, `corner ${i} is at ${q.map((v) => v.toFixed(1))}, and a quarter turn takes it to ${[mid[0] + y, mid[1] - x].map((v) => v.toFixed(1))}`); });
  // and the Pattern with it
  assert.ok(Math.abs(Math.atan2(S.m.st.view[3], S.m.st.view[0]) - Math.PI / 2) < 0.01);
  assert.ok(S.told.cell.seen && S.told.cell.key !== torusCell(S.m, 'pebbles').key, 'its picture is the one that was there as the hand came');
});

test('home again from two fingers’ turn the tile of o stands as it stood, in a print that is a rule and under Plain too; and so it does in the page that a link opened, or where he has taken another print under the hand', () => {
  // (in the Quotient nothing is painted that would have said so: by a turn of 46 degrees it stayed turned by three, and in the link's page by all of them, as long as Unfold stood open. And so it did under Plain, where that was
  // taken while it was turned. Found Fri 25 Dec 2026)
  const MODES = { quotient: {}, pebbles: {}, chain: {}, plain: { mode: 'plane' } }, close = (a, b, say) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${say}: ${a}, and not ${b}`));
  for (const [name, how] of Object.entries(MODES)) for (const tile of [0, 0.5]) for (const then of ['', 'link', 'plain', 'quotient', 'pebbles']) {
    const says = `${name} at ${tile}${then && `, then ${then}`}`, take = (S) => { if (!then || then === 'link') return; S.page.print.unpainted = then === 'plain'; if (then !== 'plain') S.page.print.kind = then; S.parts.print.syncTorus(true, true, true); S.frames(3); };
    // (another print may have a repeat of another size: with no hand it is the one to come to)
    const [N, S] = [0, 1].map(() => sheet('o', tile, { kind: how.mode ? 'quotient' : name, ...how })); take(N);
    if (then === 'link') {
      // (as page-load.js has it: the hand's part is put, and then the print is laid on the figure once more)
      S.parts.openHand.put({ by: mul(rot(0.8), [1, 0, 0.3, 0, 1, -0.2, 0, 0, 1]), zoom: null, off: null });
      S.parts.print.syncTorus(true, true, true); S.frames(3);
    } else { twoFingers(S, [at(-90, 0), at(90, 0)], [at(-60, -70), at(70, 60)])(); S.frames(60); take(S); }
    assert.ok(Math.abs(Math.atan2(S.m.st.view[3], S.m.st.view[0])) > 0.5 && S.print.hand, says);
    close(S.told.shape.basis, N.told.shape.basis, `${says}: under the hand the sides of its tile are its own`);
    S.parts.openHand.comeBack(); S.frames(80);
    assert.equal(S.print.hand, null, says);
    close(S.told.shape.basis, N.told.shape.basis, `${says}: home, the sides of its tile`); close(S.told.cell.home, N.told.cell.home, `${says}: and the repeat that the closed one wears as it folds up`);
  }
});

test('another print, or an assignment, under a strip that a hand has slid: its picture lies on the tile, at once and once it is home', () => {
  // (the strip of ∗∗ is read by its repeat, and that was laid by the hand after the strip had been: the chainmail stood half a repeat beside its tile until the hand moved again. Found Fri 25 Dec 2026)
  /** How far the print lies beside its tile, of the pattern's repeat: a place of the tile told by its own way into the pattern, and by the picture's. */
  const beside = ({ told: { cell, shape } }) => { const N = mul(inv3(cell.home), shape.home); return Math.max(...[[0.1, 0.2, 1], [-0.3, 0.15, 1], [0.4, -0.25, 1]].flatMap((p) => { const a = apply(N, p), b = apply(shape.view, p); return [0, 1].map((i) => { const x = a[i] / a[2] - b[i] / b[2]; return Math.abs(x - Math.round(x)); }); })); };
  for (const sig of ['**', 'o']) for (const [from, to, tc, then] of [['pebbles', 'chain', '', ''], ['quotient', 'pebbles', '', ''], ['scrolls', 'clocks', 'c2.1.0', 'c2.1.0'], ['scrolls', 'scrolls', '', 'c2.1.0'], ['scrolls', 'scrolls', 'c2.1.0', '']]) for (const tile of [0, 0.7]) {
    const S = sheet(sig, tile, { kind: from, tc }), says = `${sig}, ${from} ${tc} to ${to} ${then} at ${tile}`;
    drag(S, at(-60, 0), at(100, 30))(); S.frames(60);
    S.page.print.kind = to; tcClear(); if (then) tcSet({ ...tcParse(then), sig: tcSigOf(S.m) });
    if (from === to) S.wake(); else S.parts.print.syncTorus(true, true, true);
    for (let k = 0; k < 4; k++) { S.frames(); assert.ok(beside(S) < 1e-6, `${says}: picture ${k + 1} lies ${beside(S)} of a repeat beside its tile`); }
    S.parts.openHand.comeBack(); S.frames(80);
    assert.ok(!S.print.hand && beside(S) < 1e-6, `${says}: home it lies ${beside(S)} beside it`);
  }
  tcClear();
});

test('where another picture lies on every copy the tile wears its own place, and is painted anew no oftener than the page tells its view from another tile', () => {
  // (∗238c: the picture is made in the colours of the tile that the view is told from)
  const S = sheet('*238c', 0.5), { asked } = S.said;
  let anew = 0, { root } = S.m.st, V = S.m.st.view;
  for (let n = 0; n < 5; n++) {
    S.say('pointerdown', 1, at(-150, 30)); S.frames();
    for (let k = 1; k <= 12; k++) {
      S.say('pointermove', 1, at(-150 + 26 * k, 30)); S.frames();
      // (a step of a hand is a small one: a view that leaps is told from another tile)
      if (S.m.st.root !== root || S.m.st.view.some((v, i) => Math.abs(v - V[i]) > 0.5 * (1 + Math.abs(V[i])))) anew++;
      ({ root, view: V } = S.m.st);
    }
    S.frames(12); S.say('pointerup', 1, at(162, 30)); S.frames(2);
    const { shape } = S.told, there = mul(S.m.st.view, shape.home), lies = mul(S.print.hand.by, shape.goes);
    there.forEach((v, i) => assert.ok(Math.abs(v - lies[i]) < 1e-6 * (1 + Math.abs(v)), `after ${n + 1} drags it wears another copy's`));
  }
  assert.ok(farOf(S.print.hand, 1) > 0.4 && anew > 0, `it has gone ${farOf(S.print.hand, 1)}, told anew ${anew} times`);
  // (and once for each half unit that its middle goes after the hand)
  assert.ok(S.said.asked > asked && S.said.asked - asked <= anew + 10, `asked for ${S.said.asked - asked} times, and told anew ${anew}`);
});

/** Is the tile that lies open one of the pattern's, as that stands now? By three of its places: each is to be the same place of the surface as by the tile's own frame. (In the hyperbolic plane) */
function isCopy(S, own) {
  const { m, told: { shape } } = S, { inv: back } = PLANES[1], places = (M) => [[0.1, 0.05], [-0.2, 0.15], [0.05, -0.3]].map(([x, y]) => { const q = apply(M, [x, y, Math.hypot(1, x, y)]), t = locate(m.geo, q); return [t.y, ...apply(back(t.M), q)]; });
  const a = places(shape.near), b = places(mul(m.st.view, own));
  return a.every((p, i) => p.every((v, k) => Math.abs(v - b[i][k]) < 1e-5 * (1 + Math.abs(v))));
}
/** Where the Pattern itself, which stands in the pane at the end, has a place of the open tile: px of the window. */
const onPattern = (S, p) => { const [x, y] = S.disc.toScreen(apply(S.told.shape.near ?? S.told.shape.goes, p)); return [x + 40, y + 60]; };

test('from a hand’s first touch on the stage is told of a little of the copies’ way: the tile alone is the mesh that folds, and no hand moves that', () => {
  // (without that line the flat tile stood still under every hand, and the tests of it passed: they said it themselves. Found Fri 25 Dec 2026)
  const cam = { VP: new Float32Array(16), q: [0, 0, 0, 1], eye: [0, 0, 5], dist: 5, tg: [0, 0, 0], P: new Float32Array(16).fill(1) };
  for (const mode of ['paint', 'plane']) for (const sig of ['3333', '*642', '442', 'o', '**', '532', '*4.']) {
    const S = sheet(sig, 0, { mode }), says = `${sig}, ${mode}`, tell = S.parts.stage.setTorusUnfold, told = [];
    assert.deepEqual([S.told.t, S.told.tile, S.told.hand], [0, 0, null], says);
    S.parts.stage.setTorusUnfold = (w) => { told.push(w); tell(w); };
    const before = S.told, { mid } = S.picture(), from = [mid[0] - 50, mid[1] + 20], to = [mid[0] + 30, mid[1] - 10];
    drag(S, from, to)(); S.frames(60); S.parts.openHand.zoomBy(0.3); S.frames(30);
    const under = told.filter((w) => w.hand);
    assert.ok(under.length > 20 && under.every((w) => w.t === 0 && w.tile > 0 && w.tile < 1e-6), `${says}: told of a hand ${under.length} times, and once that the way is at ${under.find((w) => !(w.tile > 0))?.tile}`);
    // (where the stage itself draws the middle of what it opens: gl3-printed.js)
    if (S.told.shape.shut && sig !== '*4.') { const [a, b] = [before, S.told].map((w) => sheetOnScreen(w, cam, 1200, 800, 1200).mid), went = Math.hypot(a.x - b.x, a.y - b.y); assert.ok(went > 60, `${says}: a hand has gone 85 px, and the middle ${went}`); }
    S.parts.openHand.comeBack(); for (let n = 0; S.print.hand && n < 90; n++) S.frames();
    assert.deepEqual([S.told.tile, S.told.hand], [0, null], `${says}: and home it is the tile alone again`);
  }
});

test('another print, or another assignment, under a hand: the tile of the donut is that print’s, and what lies open stays where the hand has it', () => {
  // (the sides of the donut's tile were kept from the hand's first touch: chosen in the list under a slid tile, the Quotient lay on one twice as long as its own. Found Fri 25 Dec 2026)
  const TWO = 'c2.1.0', sides = (S) => { const { basis } = S.told.shape; return [0, 2].map((i) => Math.hypot(basis[i], basis[i + 1])); };
  const turns = (S) => { S.say('pointerdown', 1, at(-60, 0)); S.say('pointerdown', 2, at(60, 0)); S.frames(); for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, at(-60 - k, 3 * k)); S.say('pointermove', 2, at(60 + k, -4 * k)); S.frames(); } S.frames(20); S.say('pointerup', 1, at(-72, 36)); S.say('pointerup', 2, at(72, -48)); S.frames(120); };
  for (const [from, to, tc, then] of [['scrolls', 'quotient', TWO, TWO], ['scrolls', 'pebbles', TWO, TWO], ['quotient', 'scrolls', TWO, TWO], ['scrolls', 'scrolls', '', TWO], ['scrolls', 'scrolls', TWO, '']]) for (const tile of [0, 0.4, 0.9]) {
    const [N, S] = [false, true].map((hand) => {
      const T = sheet('o', tile, { kind: from, tc }); if (hand) turns(T);
      const mid = T.at([0, 0, 1]), was = sides(T);
      T.page.print.kind = to; tcClear(); if (then) tcSet({ ...tcParse(then), sig: tcSigOf(T.m) });
      if (from !== to) T.parts.print.syncTorus(true, true, true);
      T.wake(); T.frames(4);
      const now = T.at([0, 0, 1]); assert.ok(apart(now, mid) < 1e-6, `${from} to ${to} at ${tile}: the tile's middle has gone ${apart(now, mid)} px`);
      return Object.assign(T, { was });
    });
    const says = `${from} ${tc} to ${to} ${then} at ${tile}`, [a, b] = [N, S].map(sides);
    assert.ok(Math.abs(a[0] * a[1] - N.was[0] * N.was[1]) > 0.5, `${says}: with no hand its sides were ${N.was}, and are ${a}`);
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${says}: its sides are ${b}, and with no hand ${a}`));
  }
  tcClear();
  for (const [sig, how, to] of [['3333', {}, 'quotient'], ['oo', { kind: 'quotient' }, 'pebbles'], ['442', {}, 'scrolls'], ['**', {}, 'quotient'], ['532', {}, 'quotient'], ['3333', { mode: 'plane' }, null]]) for (const tile of [0, 0.4, 0.9]) {
    const S = sheet(sig, tile, how), P = S.m.kind === 'H' ? [0.2, 0.1, Math.hypot(1, 0.2, 0.1)] : S.m.kind === 'S' ? [0.2, 0.1, Math.sqrt(0.95)] : [0.2, 0.1, 1];
    drag(S, at(-30, 20), at(40, -15))(); S.frames(60); const was = S.at(P), { by } = S.print.hand;
    if (to) S.page.print.kind = to; else S.page.print.unpainted = false;                              // (from Plain: the print that he had)
    S.parts.print.syncTorus(true, true, true); S.wake(); S.frames(4);
    assert.ok(apart(S.at(P), was) < 1e-6 && S.print.hand?.by === by, `${sig} to ${to ?? 'its print'} at ${tile}: it leaps by ${apart(S.at(P), was)} px`);
  }
});

test('shut where a hand has it, and opened again, it lies where the Pattern stands now', () => {
  // (∗∗ rolls out as it lies: it lay where it had been before the hand, 91 px off, and the Pattern leapt there at the end. Found by a walk by lot, Fri 25 Dec 2026)
  for (const sig of ['**', 'o', '442', '22i', '3333', '532']) for (const [kind, mode] of [['quotient', 'paint'], ['pebbles', 'paint'], ['pebbles', 'plane']]) {
    if (sig === 'o' && mode === 'plane') continue;                       // (its tile is of the repeat that it was laid for, and nothing lays another under Plain: 2 px)
    const S = sheet(sig, 0.9, { kind, mode }), says = `${sig}, ${kind}, ${mode}`, P = S.m.kind === 'H' ? [0.2, 0.1, Math.hypot(1, 0.2, 0.1)] : S.m.kind === 'S' ? [0.2, 0.1, Math.sqrt(0.95)] : [0.2, 0.1, 1];
    twoFingers(S, [at(-90, 0), at(90, 0)], [at(-60, -70), at(100, 40)])(); S.frames(60); S.parts.openHand.unroll(null); S.frames(2); S.way(0, 0.9); S.frames(2);
    const lies = S.at(P); S.parts.print.syncTorus(true, true, true); S.frames(2);
    assert.ok(apart(S.at(P), lies) < 1e-6, `${says}: it lies ${apart(S.at(P), lies)} px beside where it lies once it is laid anew`);
  }
});

test('at the end the edges lie on the Pattern where the hand has left it, and go with it when that is slid on', () => {
  for (const [sig, how] of [['3333', {}], ['*642', {}], ['oo', {}], ['3333', { chart: 'klein', zoom: 1.4, off: [0.2, -0.1] }], ['442', {}], ['532', {}], ['22i', {}], ['**', {}]]) {
    const S = sheet(sig, 0.95, how), says = `${sig} ${how.chart ?? ''}`, { home } = S.told.shape, places = [[0.1, 0.05], [-0.2, 0.15]].map(([x, y]) => (S.m.kind === 'H' ? [x, y, Math.hypot(1, x, y)] : S.m.kind === 'S' ? [x, y, Math.sqrt(1 - x * x - y * y)] : [x, y, 1]));
    const lies = (what) => { assert.ok(S.told.lines && S.told.tile === 1, `${says}: ${what}`); for (const p of places) assert.ok(apart(S.at(p), onPattern(S, p)) < 1e-6, `${says}, ${what}: a place of the tile stands at ${S.at(p)}, and the Pattern has it at ${onPattern(S, p)}`); if (S.m.kind === 'H') assert.ok(isCopy(S, home), `${says}, ${what}: no copy of the tile lies there`); };
    drag(S, A, B)(); S.frames(90); notches(S, 2, A); S.way(0, 1 - 1e-9); S.frames(2); const slid = S.at(places[0]);
    S.toEnd(); S.frames(3); lies('as it comes to the end'); assert.ok(apart(S.at(places[0]), slid) < 1e-3, `${says}: it leaps there by ${apart(S.at(places[0]), slid)} px`);
    drag(S, at(-30, 0), at(70, 30))(); S.frames(120); notches(S, -1, B); S.frames(3); lies('slid on there');
    S.fromEnd(0.9); S.frames(3); if (S.m.kind === 'H') assert.ok(isCopy(S, home), `${says}: and on the way back`);
  }
});

test('the globe’s picture round the tile, where copies differ, is laid anew when the hand has turned it a third of a radian on, and is drawn all the while', () => {
  const S = sheet('332', 0.3, { kind: 'scrolls', tc: 'c3.1.2.0' }), asked = S.said.asked, seen = () => S.told.cell.seen;
  const first = seen();
  S.say('pointerdown', 1, A); S.frames();
  let turned = 0, changes = 0, last = first;
  for (let k = 1; k <= 60; k++) { S.say('pointermove', 1, at(-60 + 4 * k, 40)); S.frames(); if (seen() !== last && seen().some((v, i) => Math.abs(v - last[i]) > 1e-9)) { changes++; last = seen(); } }
  S.frames(20);
  turned = farOf(S.print.hand, -1);
  assert.ok(turned > 0.5, `${turned}`);
  assert.ok(changes >= 1 && changes <= Math.ceil(turned / 0.35) + 1, `${changes} times for ${turned.toFixed(2)} radians`);
  assert.ok(S.said.asked - asked <= changes + 1);
  tcClear();
});

test('what lies open is drawn sharp for it, since the stage exposes it with the hand’s own way; the closed figure’s picture is as ever', () => {
  const stood = (S) => { let sharp = 0, drawn = 0; S.print.through(() => { drawn++; }, (draw) => { sharp++; draw(); }); return [drawn, sharp]; };
  for (const [sig, tile] of [['3333', 0.7], ['o', 0], ['o', 0.7], ['442', 0.7], ['3333', 0.2], ['532', 0.5]]) assert.deepEqual(stood(sheet(sig, tile)), [1, 1], `${sig} at ${tile}`);
  for (const sig of ['o', '**']) { const S = sheet(sig, 0); S.way(0.5, 0); S.frames(2); assert.deepEqual(stood(S), [1, 0], sig); }
});

test('the Pattern’s painter is not warmed on the resting tile while a hand is on it, or its run goes on', () => {
  // (a print that is a rule has nothing painted, and two pictures of it are drawn while the tile rests, 40 ms each: a hand would feel them)
  const S = sheet('3333', 0, { kind: 'quotient', t: 0.5 });
  S.way(0, 0.05); S.frames(2); S.say('pointerdown', 1, A); S.frames();
  for (let k = 1; k <= 12; k++) { S.way(0, Math.max(0, 0.05 - 0.01 * k)); S.say('pointermove', 1, at(-60 + 9 * k, 40)); S.frames(); }
  assert.ok(S.disc.hasHand()); assert.equal(S.said.draws, 0);
  S.say('pointerup', 1, at(48, 40)); S.way(0, 0); S.frames(); S.way(0, 0); S.frames();
  assert.ok(S.disc.moving()); assert.equal(S.said.draws, 0);
  S.frames(200); S.frames(5, () => S.way(0, 0));
  assert.equal(S.said.draws, 2, 'and when it rests they are');
});

test('Time + Color put on while a hand is far out: the copies have looks of their own then, and the picture is painted by the tile’s own name from there on', () => {
  // (where all tiles are alike a far picture goes by the name that the page has for the place, and keeps it while the page tells the pattern from another tile: that is another copy, and with an assignment it has other colours)
  const S = sheet('3333', 0.94, { kind: 'scrolls' });
  const slide = (a, b) => { drag(S, a, b, { moves: 10, stay: 4 })(); S.frames(40); settle(S.m); S.print.stoodAnew(); S.print.layAnew(); S.frames(3); };
  for (let n = 0; n < 3; n++) slide(at(-420, 0), at(200, 90));
  S.print.rested(); S.frames(3);
  assert.ok(S.told.shape.alike() && S.told.hand.by[8] > 100 && S.said.view[8] < 30, 'alike, far out, and painted from near by');
  tcSet({ ...tcParse('c2.1.0.0.1'), sig: tcSigOf(S.m) }); S.wake(); S.frames(4);
  let named = 0, root = S.m.st.view;
  for (let n = 0; n < 12; n++) {
    slide(at(0, 0), at(n % 2 ? 30 : -20, 25));
    if (!sameView(root, S.m.st.view)) named++;
    root = S.m.st.view;
    const { shape } = S.told, E = mul(mul(S.said.view, shape.home), inv3(shape.view));
    assert.ok(!shape.alike(), 'each copy has a look of its own');
    assert.ok(E[8] < 1 + 1e-6 && Math.abs(E[1]) < 1e-3, `after ${n + 1} strokes the tile lies ${Math.acosh(Math.max(1, E[8])).toFixed(2)} from where it is read`);
  }
  assert.ok(named > 3, `the page has named the place anew ${named} times`);
  tcClear();
});

test('a picture of the tile, drawn from a place of its own between two steps of a hand, leaves the Pattern its own marks', () => {
  // (the tiles are counted by a camera, which that picture took with it: at the end of Unfold the Pattern stood there with the marks of another place. Found Fri 25 Dec 2026)
  const far = (m) => { const near = (more) => scene(m, 4, more).cones.filter((c) => c.p[2] < 5), all = near({ cache: false }); return Math.max(...near({}).map((c) => Math.min(...all.map((d) => Math.hypot(c.p[0] - d.p[0], c.p[1] - d.p[1]))))); };
  for (const [sig, tile] of [['3333', 0.5], ['642', 0.9]]) {
    const S = sheet(sig, tile), from = at(-60, 40); S.say('pointerdown', 1, from); S.frames();
    for (let k = 1; k <= 12; k++) { S.print.through(() => scene(S.m, 4, {}), (draw) => draw()); S.say('pointermove', 1, [from[0] + 14 * k, from[1] + 4 * k]); S.frames(); const off = far(S.m); assert.ok(off < 1e-9, `${sig} at ${tile}, step ${k}: a mark ${off} off`); }
  }
});

// ---- the finer parts of that picture, once the hand rests (torus-print.js, paintParts)
/** Frames, with the page's timers and its spare time: one turn of that comes after each picture. → go(S, n, each), and go.turns, how many were taken */
function withTurns(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { afterPicture } = loop, turns = []; loop.afterPicture = (key, fn, ...more) => (key === 'finer parts' ? turns.push(fn) : afterPicture(key, fn, ...more)); t.after(() => { loop.afterPicture = afterPicture; });
  const go = (S, n, each = () => {}) => { for (let i = 0; i < n; i++) { S.frames(1); t.mock.timers.tick(17); const fn = turns.shift(); if (fn) { go.turns++; if (fn(5)) turns.unshift(fn); } each(i); } };
  return Object.assign(go, { turns: 0 });
}
const by = (S) => [...(S.print.hand?.by ?? []), S.page.view.patZoom];
/** Until the picture stands (a swipe runs on), and then so many frames. */
const PLANE = { H: PLANES[1], E: PLANES[0], S: PLANES[-1] }, PANE = { width: 1200, height: 800, openW: 1200, density: 2 }, ABOUT = [[560, 440], [600, 420], [530, 480], [640, 470], [500, 400]];
/** The wheel, a notch at a time, and the picture runs on after each. */
const nearer = (S, go, n) => { for (let k = 0; k < Math.abs(n); k++) { S.say('wheel', 0, [560, 440], { deltaX: 0, deltaY: n > 0 ? -4.000244 : 4.000244, deltaMode: 0, wheelDeltaY: n > 0 ? 120 : -120 }); go(S, 4); } };
/**
 * Does the card show the places `xs` of the open tile where the finer parts were painted with them? By the lines of the program (_print-card.js): each is read off a part at the place where that part's stage had it. (On the plane a repeat on is as
 * good.) spots: where each was in each part (S.said.apart, S.said.marks). -> how many of them are read off a part
 */
function readsRight(S, xs, spots, says) {
  const { parts, cell, partsIn } = S.told, draws = drawsOf(S.told, PANE, { places: packed(parts, partsIn?.size ?? 2048) }, 2048), plane = PLANE[S.m.kind]; let n = 0;
  xs.forEach((x, k) => {
    const [px, py] = S.at(x), gx = (2 * (px - 40)) / PANE.width - 1, gy = 1 - (2 * (py - 60)) / PANE.height, d = Math.max(Math.abs(gx), Math.abs(gy)) < 1 && draws.find((q) => { const y = q.x(gx, gy); return y && plane.dist(y, x) < 1e-5; }), got = d && d.shows(gx, gy);
    for (const [i, u, v] of got ? got.from : []) {
      const { by: [a, b, c, e], room } = parts[i], [du, dv] = spots[i][k].map((s, n_) => (s - 290) / 580 / room[n_] + 0.5 - [u, v][n_]), det = a * e - b * c, whole = [(e * du - c * dv) / det, (a * dv - b * du) / det], { inverse, ends = [0, 0] } = (partsIn ?? { cell }).cell, off = whole.map((w, n_) => (inverse && !ends[n_] ? w - Math.round(w) : w));
      assert.ok(Math.hypot(...off) < 2e-6, `${says}: place ${k} of the tile is read at ${u}, ${v} of part ${i + 1}, and was painted ${off.map((w) => w * 580)} px beside that`);
    }
    n += !!got && got.from.length > 0;
  });
  return n;
}
function stands(S, go, n, each) { for (let i = 0, was = [], still = 0; still < 3; i++) { assert.ok(i < 400); go(S, 1); const now = by(S); still = now.every((v, k) => v === was[k]) ? still + 1 : 0; was = now; } go(S, n, each); }

test('what a hand has brought nearer is painted finer once the hand rests, a part to a picture, and nothing is painted for that under a hand; it goes with the picture that it is a part of', (t) => {
  const go = withTurns(t);
  for (const [sig, tile, how] of [['3333', 0], ['*237', 0.3, { chart: 'klein' }], ['532', 0], ['3333', 0.9], ['oo', 0.5], ['442', 0], ['442', 0.9], ['o', 0.9], ['532', 0.4], ['3333', 0, { kind: 'scrolls' }], ['3333', 0, { kind: 'weave' }]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true, ...how }), says = `${sig} ${how?.kind ?? ''} at ${tile}`, { stage } = S.parts, calls = []; let canvas = null;
    for (const f of ['setPart', 'wearParts', 'setTorusTile']) { const own = stage[f]; stage[f] = (...a) => { calls.push(f === 'setPart' && !a[1] ? 'dropped' : f); if (f === 'setPart' && a[1]) canvas = a[1]; return own(...a); }; }
    { const { rested } = S.print; S.print.rested = () => { calls.push('rested'); rested(); }; }
    S.wake(); go(S, 4);
    // (the wheel comes a notch at a time, and the picture runs on after each: nothing is painted before that is over)
    nearer(S, go, S.m.kind === 'E' ? 14 : 9); const xs = ABOUT.map((p) => S.under(p)); S.said.marks = xs;
    assert.equal(S.said.apart.length, 0, `${says}: painted while it comes nearer`);
    let most = 0, was = 0; stands(S, go, 40, () => { most = Math.max(most, S.said.apart.length - was); was = S.said.apart.length; });
    const { parts } = S.told, painted = S.said.apart.map(({ finer }) => finer), spots = S.said.apart.map((a) => a.spots);
    // (and the Pattern's stage has back what it showed, for what is painted from it next)
    assert.ok(canvas?.width === 1, `${says}: the canvas that they were laid on has ${canvas?.width} px yet`);
    assert.ok(parts?.length > 0, `${says}: ${S.told.zoom} times nearer, and no part`); assert.deepEqual(painted, [...parts.map(({ k }) => k), 1], says); assert.ok(most <= 2, `${says}: ${most} at once`);
    // (and not before the hand's rest is told, with which the picture itself may be made finer)
    assert.deepEqual(calls.filter((c) => c !== 'setTorusTile' && c !== 'dropped'), ['rested', ...parts.map(() => 'setPart'), 'wearParts'], says);
    // Each part is the same pattern, where the card reads it
    assert.equal(readsRight(S, xs, spots, says), xs.length, `${says}: each of these places is read off a part`);
    // A hand takes hold again: what was sharp stays so, and nothing is painted. (Nor does it go where the page has the picture painted again meanwhile, as its governor does on a slow machine)
    const drawn = S.said.draws, n = S.said.apart.length;
    S.say('pointerdown', 1, [600, 440]);
    for (let k = 1; k <= 12; k++) { if (k === 9) assert.equal(S.said.draws, drawn, `${says}: painted under the hand`); if (k > 8) S.wake(); S.say('pointermove', 1, [600 + 2 * k, 440 + k]); go(S, 1); assert.equal(S.told.parts, parts, `${says}: step ${k} of a hand`); }
    assert.deepEqual([S.said.draws, S.said.apart.length], [drawn + 4, n], `${says}: painted under the hand`);
    // (and as the pattern's own picture is painted anew for where it lies now, the one before it is worn with its parts until that has its own)
    S.say('pointerup', 1, [624, 452]); let bare = 0; stands(S, go, 40, () => { bare += !S.told.parts; }); assert.equal(bare, 0, `${says}: ${bare} pictures with no parts, though the hand rests`);
    // Another print: that picture is gone, and its parts with it
    calls.length = 0; S.page.print.kind = S.page.print.kind === 'pebbles' ? 'rings' : 'pebbles'; S.print.reset('paint', S.page.view.patZoom); assert.ok(calls.includes('dropped') && !S.told.parts, `${says}: another print`);
    assert.ok(!S.disc.finer || S.disc.finer === 1, says);
  }
});

test('after a small move of the hand the parts that are worn do, unless it has brought a strip into the pane that is soft; and where the rest has the picture painted anew that one is worn in the end, with parts of its own', (t) => {
  const go = withTurns(t); let anew = 0, same = 0;
  for (const [sig, tile, how] of [['3333', 0], ['532', 0], ['3333', 0.9], ['oo', 0.5], ['442', 0.9], ['3333', 0, { kind: 'weave' }]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true, ...how }), says = `${sig} at ${tile}`; S.wake(); go(S, 4); nearer(S, go, S.m.kind === 'E' ? 14 : 9); stands(S, go, 40);
    const { parts, cell } = S.told, n = S.said.apart.length, drawn = S.said.draws; assert.ok(parts?.length, says);
    S.say('pointerdown', 1, [600, 440]); for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, [600 + k, 440 + k / 2]); go(S, 1); }
    const look = sightOf(S.told, PANE, 2048), soft = Array.from({ length: 40 * 26 }, (_, i) => look(-1 + (i % 40) / 19.5, -1 + Math.floor(i / 40) / 12.5)).some((p) => p?.seen > 1.6); S.say('pointerup', 1, [612, 446]); stands(S, go, 40);
    if (S.said.draws === drawn) { same += !soft; assert.deepEqual([S.told.parts === parts, S.told.cell === cell, S.said.apart.length === n], [!soft, true, !soft], `${says}: ${soft ? 'a strip of it is soft still' : 'painted once more'}`); } else { anew++; assert.ok(S.told.cell !== cell && S.told.parts !== parts && !S.told.partsIn, `${says}: the picture before it is worn still`); }
  }
  assert.ok(anew === 1 && same >= 3, `the disc among its copies alone is painted from where it stands: ${anew}; and ${same} times nothing was painted`);
});

test('what was as fine as the screen under a hand is so once it rests, where the rest has the picture painted anew too: that one waits, and its parts are asked for by what is seen meanwhile', (t) => {
  // (the disc's picture is painted from where it stands as a hand rests. Drawn back from close by it is a px and a quarter of the screen's to one there, for which nothing is painted; and the parts of the one before had been finer)
  const go = withTurns(t); let anew = 0, close = 0;
  for (const [sig, tile, back, how] of [['3333', 0.9, 6], ['3333', 0.7, 6], ['*237', 0.9, 6, { chart: 'klein' }], ['3333', 0.9, 4]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true, ...how }), says = `${sig} at ${tile}, ${back} notches back`; S.disc.renderPath = () => 'domain-gl'; S.wake(); go(S, 4); nearer(S, go, 9); stands(S, go, 40); nearer(S, go, -back);
    S.say('pointerdown', 1, [560, 440]); for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, [560 + 2 * k, 440 + k]); go(S, 1); } S.say('pointerup', 1, [584, 452]);
    const places = Array.from({ length: 96 }, (_, i) => [-1 + ((i % 12) + 0.5) / 6, -1 + (Math.floor(i / 12) + 0.5) / 4]); let was = null;
    stands(S, go, 40, () => {
      const { cell, parts, zoom, off } = S.told, now = sightOf(S.told, PANE, 2048), seen = places.map((p) => now(...p));
      if (was && was.zoom === zoom && `${was.off}` === `${off}` && (was.cell !== cell || was.parts !== parts)) { anew += was.cell !== cell; seen.forEach((p, i) => { const q = was.seen[i]; if (p && q && q.seen < 1.1) { close += p.soft > 1.15 && p.soft < 1.3; assert.ok(p.seen < Math.max(1.2, 1.1 * q.seen), `${says}: a place of the pane went from ${q.seen.toFixed(2)} px to ${p.seen.toFixed(2)} at rest`); } }); }
      was = { cell, parts, zoom, off, seen };
    });
  }
  assert.ok(anew > 0 && close > 0, `${anew} pictures were painted anew at rest, and ${close} places in them were a little coarser than the screen by themselves`);
});

/** At every place of the pane that a part of an earlier picture has: is it the same place of the surface as the one that the picture of now has there? (In Poincaré's disc. from: the view that the earlier one was drawn from) -> [how many are, how many are not] */
function sameInk(S, from) {
  const { parts, partsIn, cell } = S.told, draws = drawsOf(S.told, PANE, { places: packed(parts, partsIn?.size ?? 2048) }, 2048), { inv: back, lift } = PLANES[1], n = [0, 0];
  const named = ([x, y], { lens = 1 }, view) => { const q = apply(back(view), lift((x - 0.5) / 0.47 / lens, (0.5 - y) / 0.47 / lens)), t = locate(S.m.geo, q); return [t.y, ...apply(back(t.M), q)]; };
  for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) for (const d of draws) {
    const gx = -1 + (i + 0.5) / 6, gy = -1 + (j + 0.5) / 4, x = d.x(gx, gy), got = x && (d.uniforms.uDepth > 0.999 || PLANES[1].dist(x, [0, 0, 1]) < 0.8) ? d.shows(gx, gy) : null;
    for (const [k, u, v] of got?.from ?? []) { const { by: [a, b, c, e], mid } = parts[k], det = a * e - b * c, p = u - 0.5, q = v - 0.5, there = [mid[0] + (e * p - c * q) / det, mid[1] + (a * q - b * p) / det], one = named(got.at, cell, S.said.view), two = named(there, partsIn.cell, from); n[+one.some((w, m) => Math.abs(w - two[m]) > 1e-4)]++; }
  }
  return n;
}

test('a stroke that takes the picture so far that it is painted anew about another place leaves what was sharp as it was: the parts stay, and each place of them is read where it had been painted', (t) => {
  // (the disc's picture is drawn anew after half a unit and more, and the globe's after a third of a radian: torus-print.js, drawnFrom and turnedBy. Until Fri 25 Dec 2026 the parts went with it, all at once in the middle of a stroke of 300 to 700 px,
  // and the print was soft for as long as the finger was down)
  const go = withTurns(t); let anew = 0, laid = 0;
  for (const [sig, tile, notch, how] of [['3333', 0.9, 6], ['3333', 0.7, 8], ['237', 0.6, 4], ['*237', 0.9, 5, { chart: 'klein' }], ['332', 0.5, 4, { kind: 'scrolls', tc: 'c3.1.2.0' }], ['442', 0.9, 13]]) {
    // (the folding painter draws the pattern of such a tile, with lines that are as wide by the plane's own measure wherever the picture has its middle)
    const S = sheet(sig, tile, { size: [1200, 800], apart: true, ...how }), says = `${sig} ${how?.kind ?? ''} at ${tile}`; S.disc.renderPath = () => 'domain-gl'; S.wake(); go(S, 4);
    nearer(S, go, notch); const xs = ABOUT.map((p) => S.under(p)); S.said.marks = xs; stands(S, go, 40);
    const { parts, cell } = S.told, spots = S.said.apart.map((a) => a.spots), look = () => sightOf(S.told, PANE, 2048), n = S.said.apart.length, { view } = S.said, { root } = S.m.st; assert.ok(parts?.length, says); assert.equal(readsRight(S, xs, spots, says), xs.length, says);
    let from = null, inks = [0, 0]; S.say('pointerdown', 1, [720, 440]);
    for (let k = 1; k <= 60; k++) {
      S.say('pointermove', 1, [720 - 7 * k, 440 + 1.5 * k]); go(S, 1); from ??= S.told.cell !== cell && S.told.partsIn ? k : null;
      assert.equal(S.told.parts, parts, `${says}: gone after ${7 * k} px of a stroke`);
      if (k % 6 === 0) { const seen = readsRight(S, xs, spots, `${says}, ${7 * k} px on`), there = xs.map((x) => S.at(x)).filter(([x, y]) => x > 45 && x < 1235 && y > 65 && y < 855); assert.equal(seen, there.length, `${says}, ${7 * k} px on: ${seen} of the ${there.length} places in sight are sharp`);
        // (and all else in the pane, too: the copies that are on their way as well, which have the ink of another one in the new picture)
        if (from && k % 18 === 0) { const { none, laid: read } = besideThePage(S.told, PANE, 2048, { nx: 10, ny: 7 }); assert.ok(!none, `${says}, ${7 * k} px on: ${none}`); laid += read; }
        if (from && sig === '3333' && !how && S.m.st.root === root) inks = sameInk(S, view).map((c, i) => c + inks[i]);
        for (const [x, y] of there) { const p = look()((2 * (x - 40)) / 1200 - 1, 1 - (2 * (y - 60)) / 800); assert.ok(p && p.seen < 2.2, `${says}, ${7 * k} px on: ${p?.seen} px of the screen to one of what is read`); } }
    }
    if (sig === '3333' && !how) assert.ok(inks[0] > 60 && inks[1] < 0.05 * inks[0], `${says}: ${inks[0]} places are the same in both pictures, and ${inks[1]} not`);
    anew += !!from; assert.equal(S.said.apart.length, n, `${says}: painted under the hand`); if (S.m.kind !== 'E') assert.ok(from, `${says}: the picture is another by the end of the stroke`);
    // (and at rest the new picture has its own)
    S.say('pointerup', 1, [300, 530]); let bare = 0; stands(S, go, 40, () => { bare += !S.told.parts; }); assert.ok(!bare && S.told.parts !== parts && !S.told.partsIn, `${says}: at rest`);
  }
  assert.ok(anew >= 4 && laid > 100, `the picture was painted anew under ${anew} of the strokes, and ${laid} places were read off the parts of the one before`);
});

test('where a painter holds its lines to so many px of the picture, as the Scrolls\' outlines are always, the finer parts go once those are another width than the new picture has them, and by and by', (t) => {
  // (3333 in the Scrolls, pulled 220 px on an iPad: outlines three times as wide, and a blur, for as long as the finger was held. And where they went, they went at a stroke. Found by three readers, Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [sig, tile, notch, how, stays] of [['3333', 0.95, 0, { kind: 'scrolls', card: 'mobile' }, false], ['3333', 0.95, 5, { kind: 'scrolls' }, false], ['732', 0.95, 12, { kind: 'scrolls' }, true], ['3333', 0.4, 5, { kind: 'scrolls', tc: 'c2.1.0.0.1' }, false], ['oo', 0.95, 9, { kind: 'chain' }, false], ['*237', 0.9, 3, { kind: 'chain', chart: 'klein' }, false]]) {
    const { card, ...more } = how, S = sheet(sig, tile, { size: [1200, 800], apart: true, ...more }), says = `${sig} ${how.kind} at ${tile}, ${notch} notches`; S.said.reach = 0.3; S.disc.renderPath = () => 'chain-gl'; if (card) { S.parts.stage.card = () => card; S.print.reset('paint', 1); } S.wake(); go(S, 4); nearer(S, go, notch); stands(S, go, 40);
    const { parts, cell } = S.told, size = card ? 1160 : 2048, film = [], wide = (told) => { const look = sightOf(told, PANE, size), l = []; for (let x = -0.9; x < 1; x += 0.2) for (let y = -0.9; y < 1; y += 0.2) { const p = look(x, y); if (p?.was) l.push(p.was / p.soft); } return l.filter((k) => k > 1.25 || k < 0.8).length / Math.max(1, l.length); }; assert.ok(parts?.length, says);
    S.say('pointerdown', 1, [1200, 440]); for (let k = 1; k <= 150; k++) { S.say('pointermove', 1, [1200 - 8 * Math.min(k, 130), 440]); const was = S.told.cell; go(S, 1); const { told } = S, there = told.parts === parts; film.push({ there, anew: told.cell !== was && told.cell !== cell, goes: !!told.partsGo, much: there ? told.partsMuch : 0, wide: there && told.partsIn ? wide(told) : 0 }); }
    const first = film.findIndex(({ goes }) => goes), over = film.findIndex(({ there }) => !there); assert.ok(first > 0 && over > first && film.slice(over).every(({ there }) => !there), `${says}: they begin to go at ${first}, and are gone at ${over}`);
    assert.ok(over - first >= 9 && over - first <= 11 && film.every(({ much }, i) => !i || much > film[i - 1].much - 0.26), `${says}: gone in ${over - first} pictures, ${film.slice(first, over + 1).map(({ much }) => much.toFixed(2))}`);
    // (asked as another picture is worn, and not before. Near by one of them may still do)
    assert.equal(film.findIndex(({ anew }) => anew) < first, stays, `${says}: ${film.map(({ anew }, i) => anew && i).filter(Boolean)}, and they go from ${first} on`); assert.ok(film[first].anew && film.every(({ anew, goes, wide }) => !anew || goes || wide <= 0.15), `${says}: ${film.map(({ wide }) => wide.toFixed(2))}`);
    S.say('pointerup', 1, [160, 440]); stands(S, go, 40); assert.ok(S.told.parts && !S.told.partsIn && !S.told.partsGo && S.told.partsMuch === 1, `${says}: at rest`);
  }
});

test('the finer parts that go take a step in every frame, also where the hand stands still by then', (t) => {
  // (a mouse and two fingers have no way of their own left once they stop: the parts stood half gone for ten pictures, and the rest went at a stroke. Found Fri 25 Dec 2026)
  const go = withTurns(t); let gone = 0;
  for (let far = 200; far <= 900; far += 50) {
    const S = sheet('3333', 0.95, { size: [1200, 800], apart: true, kind: 'scrolls' }), film = []; S.said.reach = 0.3; S.disc.renderPath = () => 'chain-gl'; S.parts.stage.card = () => 'mobile'; S.print.reset('paint', 1); S.wake(); go(S, 4); stands(S, go, 40);
    const { parts } = S.told, much = () => { film.push(S.told.parts === parts ? S.told.partsMuch : 0); }; assert.ok(parts?.length);
    S.say('pointerdown', 1, [1100, 440], { pointerType: 'mouse' }); for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, [1100 - (far * k) / 12, 440], { pointerType: 'mouse' }); go(S, 1); }
    // (the stage asks for its next picture as long as there are any on their way: gl3.js, tick)
    for (let k = 0; k < 40; k++) { if (S.told.partsGo) { S.page.pane.dirty3 = true; loop.request(); } go(S, 1, much); }
    const stood = film.filter((v, i) => i && v > 0 && v < 1 && v === film[i - 1]).length; gone += film.some((v) => v > 0 && v < 1);
    assert.equal(stood, 0, `pulled ${far} px and held: ${film.slice(0, 20).map((v) => v.toFixed(2))}`); S.say('pointerup', 1, [1100 - far, 440], { pointerType: 'mouse' });
  }
  assert.ok(gone >= 2, `on their way as the hand stopped: ${gone}`);
});

test('past a funnel\'s waist, where the sheet comes up over its copies, each of the two reads the parts of the picture before by its own place in that', () => {
  // (the sheet did by the last copy's: the same print, read at another place of it that is as good, and softer. 23f in the Scrolls, two strokes one way, found Fri 25 Dec 2026)
  let both = 0, other = 0;
  for (const [sig, tile] of [['of', 0.86]]) for (let n = 0; n < 8; n++) {
    // (far from the tile, where the copies that have come to rest are drawn each by itself. The picture before had its middle a unit and a half from there, on each side in turn. Farther on yet, where two strokes more bring it since Mon 28 Dec
    // 2026, the last copy lies where the sheet does)
    const S = sheet(sig, tile, { size: [1200, 800] }); notches(S, 8, [560, 440]); for (let s = 0; s < 3; s++) { drag(S, [420, 160], [860, 800])(); S.frames(40); } const { cell, shape } = S.told, d = 1.5, a = (n * Math.PI) / 4, view = mul(PLANES[1].toOrigin([Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]), shape.view), parts = [{ at: [0.5, 0.5], k: 2, turn: 0, room: [1, 1], mid: [0.5, 0.5], by: [2, 0, 0, 2] }];
    const draws = drawsOf({ ...S.told, parts, partsIn: { cell, view, size: 2048 } }, PANE, { places: packed(parts, 2048) }, 2048), at = draws.findIndex((q) => q.sheet), want = mul(view, inv(shape.view)), off = ({ uniforms: { uPartsFrom: M } }) => Math.max(...M.map((v, i) => Math.abs(v - want[i]))); if (at < 1) continue;
    both++; other += off(draws[at - 1]) > 0.01; assert.ok(off(draws[at]) < 1e-9, `${sig} at ${tile}, ${n}: the sheet reads its parts by ${draws[at].uniforms.uPartsFrom.map((v) => v.toFixed(2))}, and lies by ${want.map((v) => v.toFixed(2))}`);
  }
  assert.ok(both === 8 && other > 1, `${both} pictures had both, and in ${other} of them the last copy reads its parts elsewhere`);
});

test('as a hand draws the picture back a finer part that would be read at less than half its size gives way to that by and by, for the card has it in one size alone', (t) => {
  // (all its smaller sizes were a quarter of what the card held for the parts, up to 64 MB at his iPad's size, Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [sig, tile, how] of [['3333', 0, {}], ['442', 0.3, {}], ['3333', 0.95, { kind: 'scrolls' }]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true, ...how }), says = `${sig} at ${tile}`; S.said.reach = 0.3; S.wake(); go(S, 4); nearer(S, go, 12); stands(S, go, 40); const { parts } = S.told; assert.ok(parts?.length, says);
    // (about the place that it is drawn back from: what comes in from beyond the parts is soft at once, as ever)
    const places = Array.from({ length: 63 }, (_, i) => [-0.24 + 0.06 * (i % 9), -0.18 + 0.06 * Math.floor(i / 9)]), look = () => { const at = sightOf(S.told, PANE, 2048); return places.map((p) => at(...p)); }; let was = look(), gone = 0, held = 0, checked = 0;
    for (let k = 0; k < 14; k++) {
      S.say('wheel', 0, [640, 460], { deltaX: 0, deltaY: 4.000244, deltaMode: 0, wheelDeltaY: -120 });
      for (let j = 0; j < 3; j++) { go(S, 1); if (S.told.parts !== parts) break; const now = look(); now.forEach((p, i) => { const q = was[i]; if (!p || !q) return; const small = Math.min(...parts.map((part) => part.k)) / p.soft; assert.ok(p.seen < 1.3 * Math.max(q.seen, 1), `${says}, ${k} notches back: from ${q.seen.toFixed(2)} to ${p.seen.toFixed(2)} px of the screen to one`); if (small > 3) { gone++; assert.equal(p.seen, p.soft, `${says}: read ${small.toFixed(1)} times smaller than it was painted`); } held += p.seen < 0.6 * p.soft; }); was = now; }
      if (S.told.parts === parts && k % 5 === 4) { const { none } = besideThePage(S.told, PANE, 2048, { nx: 10, ny: 7 }); assert.ok(!none, `${says}, ${k} notches back: ${none}`); checked++; }
    }
    assert.ok(gone > 50 && held > 50 && checked, `${says}: ${held} places read off a part, ${gone} where it had given way`);
  }
});

test('under a hand that goes far each place is read off the finer of the two pictures, the one painted anew and the parts of the one before: nowhere is it coarser than it would be without those', (t) => {
  // (what a hand draws in from the rim of the picture was a few px of an old part, stretched over the middle of the pane: 71 px of the screen to one, where the new picture had 1.4, for as long as the finger was held. Found Fri 25 Dec 2026)
  const go = withTurns(t); let off = 0, on = 0;
  for (const [sig, tile, notch, how] of [['3333', 0.8, 0, { kind: 'pebbles' }], ['3333', 0.95, 5, { kind: 'rings' }], ['*237', 0.8, 0, { kind: 'chain', chart: 'klein' }], ['oo', 0.8, 0, {}], ['3333', 0.95, 5, { kind: 'scrolls' }], ['532', 0.6, 3, { kind: 'scrolls', tc: 'c2.1.0' }]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true, ...how }), says = `${sig} ${how.kind ?? ''} at ${tile}`; S.said.reach = 0.3; S.disc.renderPath = () => 'domain-gl'; S.parts.stage.card = () => 'mobile'; S.print.reset('paint', 1); let size = 1160; { const { stage } = S.parts, own = stage.setTorusTile; stage.setTorusTile = (c) => { size = c?.width ?? size; own(c); }; } S.wake(); go(S, 4); nearer(S, go, notch); stands(S, go, 40);
    assert.ok(S.told.parts?.length, `${says}: parts at rest`); S.say('pointerdown', 1, [1050, 440]); let worn = S.told.cell;
    for (let k = 1; k <= 90; k++) {
      S.say('pointermove', 1, [1050 - 10 * Math.min(k, 60), 440 + 2 * Math.min(k, 60)]); go(S, 1);
      // (and those of which nothing is seen any more are given back as the next picture comes: the card would hold them, and the next ones beside them)
      if (S.told.partsIn && S.told.cell !== worn) { const at = sightOf(S.told, PANE, size); let seen = 0; for (let x = -0.975; x < 1; x += 0.05) for (let y = -0.975; y < 1; y += 0.05) { const p = at(x, y); seen += !!p && p.seen < 0.95 * p.soft; } assert.ok(seen, `${says}, step ${k}: parts of which nothing is seen`); }
      worn = S.told.cell; if (k % 5) continue;
      const look = sightOf(S.told, PANE, size); for (let x = -0.95; x < 1; x += 0.1) for (let y = -0.95; y < 1; y += 0.15) { const p = look(x, y); if (!p || !S.told.partsIn) continue; assert.ok(p.seen < 1.001 * p.soft, `${says}, step ${k}: ${p.seen.toFixed(1)} px of the screen to one, and ${p.soft.toFixed(1)} without the parts`); if (p.was) { on += p.seen < 0.9 * p.soft; off += p.seen === p.soft; } }
      // (and the card has it so: _print-card.js)
      if (S.told.partsIn && k % 30 === 0) { const { none } = besideThePage(S.told, PANE, size, { nx: 12, ny: 8 }); assert.ok(!none, `${says}, step ${k}: ${none}`); }
    }
    if (sig === '3333' && !notch) assert.ok(!S.told.parts, `${says}: gone, by the end of a long stroke`);
    S.say('pointerup', 1, [450, 560]); stands(S, go, 40);
  }
  assert.ok(on > 200 && off > 1000, `${on} places are read off an old part, and ${off} are not, where one reaches`);
});

test('with no hand on it what lies open is painted finer as well, where it is soft: as it is laid open, and as the thumb has come back a little from the end of Unfold', (t) => {
  // (the hand's part is dropped as the way sets out from the end, and until Fri 25 Dec 2026 only what a hand had touched was asked: 3333, brought six times nearer at the very end, had edges of 1.6 px there and of 19 as the thumb came back a little)
  const go = withTurns(t);
  for (const [sig, soft] of [['oo', true], ['x', true], ['3333', false], ['*237', false]]) {
    const S = sheet(sig, 0, { size: [1200, 800], apart: true }); S.wake(); go(S, 60); assert.ok(!S.print.hand); assert.equal(!!S.told.parts, soft, `${sig}, untouched`);
    const n = S.said.apart.length; go(S, 200); assert.equal(S.said.apart.length, n, `${sig}: and once`);
  }
  for (const [sig, tile] of [['3333', 0.96], ['442', 0.96], ['3333', 0.9]]) {
    const S = sheet(sig, 0.95, { size: [1200, 800], apart: true }), says = `${sig} at ${tile}`; S.toEnd(); go(S, 3); nearer(S, go, S.m.kind === 'E' ? 14 : 9); S.frames(100);
    S.fromEnd(tile); S.wake(); go(S, 4); assert.ok(!S.print.hand && S.told.zoom > 3, says); const xs = ABOUT.map((p) => S.under(p)); S.said.marks = xs; go(S, 60);
    assert.ok(S.told.parts?.length, `${says}: ${S.told.zoom.toFixed(1)} times nearer, and no part`); assert.equal(readsRight(S, xs, S.said.apart.map((a) => a.spots), says), xs.length, says);
    // (a hand that comes then moves the picture, and what was sharp stays so from its first px on)
    const { parts } = S.told, spots = S.said.apart.map((a) => a.spots); S.say('pointerdown', 1, [600, 440]); for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, [600 + 3 * k, 440 + k]); go(S, 1); assert.equal(S.told.parts, parts, `${says}: step ${k} of a hand`); assert.equal(readsRight(S, xs, spots, `${says}, step ${k}`), xs.length, says); }
  }
});

test('as the way of Unfold goes on the finer parts go by and by where the lines become others with it, and as the tile folds up; and what no picture needs any more the card has back', (t) => {
  const go = withTurns(t), much = (S) => (S.told.parts ? S.told.partsMuch : 0);
  for (const [sig, from, to, stay] of [['3333', 0, 0.2, false], ['3333', 0.3, 0.1, false], ['532', 0.2, 0.5, true], ['442', 0.1, 0.4, true]]) {
    const S = sheet(sig, from, { size: [1200, 800], apart: true }), says = `${sig}, from ${from} to ${to}`, { stage } = S.parts; let dropped = 0; const { setPart } = stage; stage.setPart = (k, c, n) => { dropped += !c; return setPart(k, c, n); };
    S.wake(); go(S, 4); nearer(S, go, 9); stands(S, go, 40); assert.equal(much(S), 1, says); dropped = 0;
    const film = []; for (let i = 1; i <= 40; i++) { S.way(0, from + ((to - from) * i) / 40); go(S, 1); film.push(much(S)); }
    if (stay) { assert.ok(film.every((v) => v === 1), `${says}: ${film}`); continue; }
    // (a fiftieth of the way to a picture, and a fourth of them in each at the most)
    film.forEach((v, i) => assert.ok(v <= (film[i - 1] ?? 1) + 1e-9 && v > (film[i - 1] ?? 1) - 0.25, `${says}, picture ${i}: ${film.map((x) => x.toFixed(2))}`)); assert.ok(film.at(-1) === 0 && dropped > 0 && film.some((v) => v > 0.2 && v < 0.8), `${says}: ${film.map((x) => x.toFixed(2))}`);
  }
  // It folds up, and is shut. (With no hand on it; one that a hand has slid comes home first)
  for (const sig of ['oo', 'x']) {
    const S = sheet(sig, 0, { size: [1200, 800], apart: true }), { stage } = S.parts, film = []; S.wake(); go(S, 60); assert.equal(much(S), 1, sig); let held = 1; const { setPart } = stage; stage.setPart = (k, c, n) => { held = c ? 1 : 0; return setPart(k, c, n); };
    for (let i = 1; i <= 30; i++) { S.way(i / 60, 0); go(S, 1); film.push(much(S)); } film.forEach((v, i) => assert.ok(v <= (film[i - 1] ?? 1) && v > (film[i - 1] ?? 1) - 0.15, `${sig}: ${film.map((x) => x.toFixed(2))}`)); assert.deepEqual([film.at(-1), held], [0, 0], `${sig}: folded half way up`);
  }
  // And home again the picture is as fine as it was before the hand: that has no need of them
  const S = sheet('3333', 0.3, { size: [1200, 800], apart: true }), { stage } = S.parts; S.wake(); go(S, 4); nearer(S, go, 9); stands(S, go, 40); assert.ok(S.told.parts); let held = 1; const { setPart } = stage; stage.setPart = (k, c, n) => { held = c ? 1 : 0; return setPart(k, c, n); };
  S.parts.openHand.comeBack(); for (let k = 0; S.print.hand && k < 120; k++) go(S, 1); go(S, 60); assert.deepEqual([S.told.parts, held], [undefined, 0], 'home');
});

test('a card that lost what it had, and is there again, is given the finer parts anew', (t) => {
  // (until Fri 25 Dec 2026 they were taken to be worn still, and what they had been painted for stayed soft: an edge went from 2.8 px to 9 and stayed so)
  const go = withTurns(t), S = sheet('3333', 0, { size: [1200, 800], apart: true }); S.wake(); go(S, 4); nearer(S, go, 9); stands(S, go, 40);
  const { parts } = S.told, n = S.said.apart.length; assert.ok(parts); for (const type of ['webglcontextlost', 'webglcontextrestored']) for (const fn of S.c3.heard[type] ?? []) fn({ preventDefault() {} });
  go(S, 60); assert.ok(S.told.parts?.length && S.told.parts !== parts && S.said.apart.length > n, 'painted again');
});

test('a finer part gives way to the picture itself where its own print ends toward the rim, if that picture has its print to the rim, as the folding painter\'s has', (t) => {
  // (the smallest Pebbles of 3333 were gone in a strip by the rim as the part came: found Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [tile, path, how, want] of [[0.9, 'domain-gl', {}, [1.825, 2].map((d) => 0.47 * Math.tanh(d))], [0.9, 'domain-gl', { chart: 'klein' }, [3.65, 4].map((d) => 0.47 * Math.tanh(d))], [0.9, 'chain-gl', {}, null], [0, 'domain-gl', {}, null]]) {
    const S = sheet('3333', tile, { size: [1200, 800], apart: true, ...how }), says = `${tile} ${path} ${how.chart ?? ''}`; S.disc.renderPath = () => path; S.disc.wholeTo = () => 4;
    S.wake(); go(S, 4); notches(S, 9, [560, 440]); stands(S, go, 40);
    assert.ok(S.told.parts?.length, says); for (const { ends } of S.told.parts) assert.deepEqual(ends?.map((v) => +v.toFixed(9)) ?? null, want?.map((v) => +v.toFixed(9)) ?? null, says);
  }
});

test('the lines in the finer parts of a picture that the folding painter drew are as wide as in its cell where the parts lie, and one width in all of them', (t) => {
  // (its cell is the disc about the cell's own middle, and a line there is wider by the plane's measure the farther from that. With what the most of a tile has everywhere a ring of the Ripples on o33 went from 40 px to 23 as the parts
  // came: found Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [tile, zoomed, how, slid] of [[0.9, 9, {}], [0.95, 12, { chart: 'klein' }], [0.8, 5, {}], [0.6, 9, {}, true], [0.7, 8, {}, true]]) {
    const S = sheet('o33', tile, { size: [1200, 800], apart: true, ...how }), says = `at ${tile} ${how.chart ?? ''}${slid ? ', slid' : ''}`, asked = S.said.places = []; S.disc.renderPath = () => 'domain-gl';
    S.disc.widerAt = (m, q) => { asked.push(apply(inv3(m.st.view), q)); return 1 + 0.3 * asked.length; }; S.wake(); go(S, 60); asked.length = S.said.apart.length = 0; nearer(S, go, zoomed);
    // (and slid on as well: the page tells the pattern from another tile then, and the picture is drawn by the name that it had)
    if (slid) { stands(S, go, 40); S.say('pointerdown', 1, [600, 440]); for (let k = 1; k <= 14; k++) { S.say('pointermove', 1, [600 + 20 * k, 440 - 7 * k]); go(S, 1); } asked.length = S.said.apart.length = 0; S.say('pointerup', 1, [880, 342]); } stands(S, go, 40);
    const n = S.told.parts?.length, apart = S.said.apart.filter(({ finer }) => finer > 1), unit = 2 / (0.47 * 580); assert.ok(n && apart.length === n && asked.length === n, `${says}: ${n} parts, ${apart.length} painted, asked about ${asked.length} places`);
    asked.forEach((_, i) => { const [x, y] = apart[i].spots.at(i - n); assert.ok(Math.hypot(x - 290, y - 290) < 1e-6, `${says}: it was asked about the middle of part ${i + 1}, and that lies ${x - 290}, ${y - 290} px beside`); });
    for (const { px } of apart) assert.ok(Math.abs(px[0] / unit - (1 + 0.15 * (n + 1))) < 1e-6 && px[1] === 0, `${says}: ${px[0] / unit} px of the picture, and ${1 + 0.15 * (n + 1)} is their mean`);
  }
});

test('the Ripples have no finer parts where the folding painter drew them: how many rings there are goes by its px, and a part had others', (t) => {
  // (every second ring of ∗238c went out as the parts came, and ∗237 had as many again: found Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [kind, path, has] of [['ripples', 'domain-gl', false], ['ripples', 'chain-gl', true], ['pebbles', 'domain-gl', true]]) {
    const S = sheet('o33', 0.9, { size: [1200, 800], apart: true, kind }); S.disc.renderPath = () => path; S.disc.widerAt = () => 1; S.wake(); go(S, 4); nearer(S, go, 9); stands(S, go, 40);
    assert.equal(!!S.told.parts?.length, has, `${kind}, ${path}`);
  }
});

test('where something in the print changes the picture and its finer parts give way to the new ones in one frame; under a slider, which changes it in every frame, the picture goes with that and the parts come when it is over', (t) => {
  const go = withTurns(t);
  for (const [sig, tile] of [['3333', 0], ['532', 0], ['3333', 0.9]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true }), says = `${sig} at ${tile}`, { stage } = S.parts, frames = []; let calls = [];
    for (const f of ['setPart', 'wearParts', 'setTorusTile']) { const own = stage[f]; stage[f] = (...a) => { calls.push(f === 'setPart' && !a[1] ? 'dropped' : f); return own(...a); }; }
    S.wake(); go(S, 4); notches(S, 9, [560, 440]); stands(S, go, 40); const had = S.told.parts; assert.ok(had?.length, says);
    const film = (n, each = () => {}) => { frames.length = 0; for (let i = 0; i < n; i++) { each(i); calls = []; go(S, 1); frames.push([calls, S.told.parts]); } };
    film(30, (i) => { if (!i) S.wake(); });
    const at = frames.findIndex(([c]) => c.includes('setTorusTile')); assert.ok(at >= 0 && at < 12, `${says}: the new picture is there in frame ${at}`);
    assert.deepEqual(frames[at][0].filter((c) => c !== 'setPart'), ['wearParts', 'setTorusTile'], `${says}: with its parts`); frames.forEach(([c, parts], i) => assert.ok(parts && (i <= at || !c.includes('setTorusTile')), `${says}, frame ${i}: ${c}`)); assert.ok(S.told.parts !== had, `${says}: they are painted anew`);
    // From dark to light the page goes at once, and the print with it: the parts come as soon as they can be painted. (Until Fri 25 Dec 2026 they waited as for a hand, and for a third of a second all of it was soft)
    film(40, (i) => { if (!i) { S.said.light = true; S.way(0, tile); S.wake(); } }); const soft = frames.filter(([, parts]) => !parts).length; assert.ok(soft > 0 && soft <= S.told.parts?.length + 5, `${says}: ${soft} pictures with no parts`);
    // (one that is drawn slowly makes a new picture in every third frame)
    for (const each of [1, 3]) {
      film(24, (i) => { if (i % each === 0) S.wake(); }); assert.ok(frames.slice(2 * each).every(([c, parts], i) => c.includes('setTorusTile') === (i % each === 0) && !parts), `${says}: a slider is seen in each of its pictures, one in ${each}, and waits for nothing`);
      film(40); assert.ok(S.told.parts?.length, `${says}: and once it stands the parts are there`);
    }
  }
});

test('a picture that is painted again while its finer parts are on their way has them all from then: none of the one before is worn with it', (t) => {
  // (on an iPad a hand's rest makes the picture itself finer, and that came in the middle of them: three were of the one size and three of the other, and the card took the first three alone. Found Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const late of [1, 2]) {
    const S = sheet('oo', 0.5, { size: [1200, 800], apart: true }), { stage } = S.parts, calls = []; let n = 0;
    for (const f of ['setPart', 'wearParts', 'setTorusTile']) { const own = stage[f]; stage[f] = (...a) => { calls.push(f === 'setPart' && !a[1] ? 'dropped' : f); if (calls.at(-1) === 'setPart' && ++n === late) S.wake(); return own(...a); }; }
    S.wake(); go(S, 4); calls.length = 0; notches(S, 6, [560, 440]); stands(S, go, 90);
    const { parts } = S.told, from = calls.lastIndexOf('setTorusTile'); assert.ok(parts.length > late && from > 0, `${parts.length} parts, and the picture again after ${late}`);
    assert.deepEqual(calls.slice(from + 1).filter((c) => c !== 'dropped'), [...parts.map(() => 'setPart'), 'wearParts'], `painted again after ${late}: ${calls.join(' ')}`); assert.equal(calls.slice(0, from).includes('wearParts'), false, 'and none was worn before');
  }
  // (and where that goes on in every frame none is painted meanwhile, to be thrown away in the next)
  const S = sheet('oo', 0.5, { size: [1200, 800], apart: true }); S.wake(); go(S, 4); notches(S, 6, [560, 440]);
  for (let i = 0; !S.said.apart.length; i++) { assert.ok(i < 200); go(S, 1); }
  const n = S.said.apart.length, { turns } = go; for (let i = 0; i < 30; i++) { S.wake(); go(S, 1); } assert.equal(S.said.apart.length, n, 'painted under a slider'); assert.ok(go.turns - turns <= 1, `nor are they looked for: ${go.turns - turns} times in 30 frames`);
});

test('nothing is painted finer of a print that runs, nor of one that is a rule, nor of the bare figure, nor where no hand has been', (t) => {
  const go = withTurns(t);
  for (const [how, n] of [[{ kind: 'jets' }, 9], [{ kind: 'clocks' }, 9], [{ kind: 'quotient' }, 9], [{ mode: 'plane' }, 9], [{}, 0]]) {
    const S = sheet('3333', 0, { size: [1200, 800], apart: true, ...how }); S.wake(); go(S, 4);
    if (n) notches(S, n, [560, 440]);
    stands(S, go, 60); assert.deepEqual([S.said.apart.length, S.told.parts], [0, undefined], JSON.stringify(how));
  }
});

test('that the folding painter drew the picture is said of its finer parts, and not of what is painted after them', (t) => {
  // (it stayed so once the parts were there, and as the thumb went back the tile's own picture was painted by that painter, as a part is: the bands of 3333's Voronoi were half as wide again on his iPad, and in a page that a link had opened there
  // the closed figure had them so for good. Found Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [sig, kind] of [['3333', 'chain'], ['23f', 'pebbles']]) {
    const S = sheet(sig, 0.9, { size: [1200, 800], apart: true, kind }); S.disc.renderPath = () => 'domain-gl'; S.disc.widerAt = () => 1; S.wake(); go(S, 4); nearer(S, go, 9); stands(S, go, 40);
    const parts = S.said.apart.filter(({ finer }) => finer > 1); assert.ok(S.told.parts?.length && parts.length && parts.every(({ folded }) => folded), `${sig}: ${parts.length} parts`); assert.equal(S.said.apart.at(-1).folded, false, `${sig}: and the picture, that is shown again`);
    for (const tile of [0.8, 0.55, 0.3, 0]) { S.way(0, tile); go(S, 3); assert.deepEqual([S.disc.folded, S.disc.finer], [false, 1], `${sig}, back at ${tile}`); }
  }
});

test('which finer parts there are to be is thought out in short turns of the page, and anew where a finger has moved the picture meanwhile', (t) => {
  // (in one turn it was 12 to 20 ms on the mini, a third of a second after each rest: a finger that came down then waited for it. Found Fri 25 Dec 2026)
  t.mock.timers.enable({ apis: ['setTimeout'] }); const { afterPicture } = loop, turns = []; loop.afterPicture = (key, fn, ...more) => (key === 'finer parts' ? turns.push(fn) : afterPicture(key, fn, ...more)); t.after(() => { loop.afterPicture = afterPicture; });
  // (a clock that goes on by half a millisecond whenever it is looked at in such a turn)
  let at = clock.now, goes = 0; Object.defineProperty(clock, 'now', { configurable: true, get: () => (at += goes), set: (v) => { at = v; } }); t.after(() => { Object.defineProperty(clock, 'now', { configurable: true, writable: true, value: at }); });
  for (const [sig, tile] of [['3333', 0], ['ooo', 0.24], ['532', 0]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true }), film = []; let painted = 0; const own = S.parts.stage.setPart; S.parts.stage.setPart = (k, picture, ...a) => { painted += !!picture; return own(k, picture, ...a); };
    const go = (n) => { for (let i = 0; i < n; i++) { S.frames(1); t.mock.timers.tick(17); const fn = turns.shift(); if (!fn) continue; const t0 = at, was = painted; goes = 1 / 2; const more = fn(5); goes = 0; film.push([at - t0, painted - was, S.said.apart.length]); if (more) turns.unshift(fn); } };
    S.wake(); go(4); for (let k = 0; k < 9; k++) { S.say('wheel', 0, [560, 440], { deltaX: 0, deltaY: -4.000244, deltaMode: 0, wheelDeltaY: 120 }); go(4); }
    // (until it thinks, and a finger comes down in the middle of that, slides it on and is lifted)
    for (let i = 0; film.length < 2 && i < 200; i++) go(1); assert.ok(film.length === 2 && !painted, `${sig}: ${film.length} turns, ${painted} parts painted`);
    S.say('pointerdown', 1, [600, 440]); for (let k = 1; k <= 10; k++) { S.say('pointermove', 1, [600 + 9 * k, 440]); go(1); } go(10); S.say('pointerup', 1, [690, 440]); assert.equal(painted, 0, `${sig}: painted under the hand`); go(120);
    const long = film.map(([ms]) => ms), thinks = film.filter(([, n]) => !n).length, { parts } = S.told; assert.ok(thinks >= 5 && Math.max(...long) < 8, `${sig}: ${thinks} turns of thinking, the longest ${Math.max(...long).toFixed(1)} ms`);
    assert.ok(parts?.length === painted && !S.told.partsIn, `${sig}: ${painted} painted, ${parts?.length} worn`); const look = sightOf(S.told, PANE, 2048); for (let x = -0.95; x < 1; x += 0.1) for (let y = -0.95; y < 1; y += 0.1) { const p = look(x, y); assert.ok(!p || p.seen < 1.75, `${sig}: ${p?.seen} px of the screen to one, for where the finger has left it`); }
  }
});

test('what is half made of the finer parts as a finger comes down is given back by the card', (t) => {
  // (up to 6144 by 4096 px of it stayed there after Unfold was shut: found Fri 25 Dec 2026)
  const go = withTurns(t), S = sheet('ooo', 0, { size: [1200, 800], apart: true }), { stage } = S.parts; let next = 0, worn = 0; const { setPart, wearParts } = stage;
  stage.setPart = (k, c, n) => { if (c) next = k + 1; else { next = 0; if (!n) worn = 0; } return setPart(k, c, n); }; stage.wearParts = () => { worn = next; next = 0; return wearParts(); };
  S.wake(); go(S, 4); nearer(S, go, 5); for (let i = 0; !next; i++) { assert.ok(i < 200, 'nothing is painted'); go(S, 1); } assert.ok(!worn && !S.told.parts, 'the first of several');
  S.say('pointerdown', 1, [600, 440]); for (let k = 1; k <= 12; k++) { if (k === 2) S.wake(); S.say('pointermove', 1, [600 + 3 * k, 440]); go(S, 1); } assert.equal(next, 0, 'broken off');
  S.say('pointerup', 1, [636, 440]); stands(S, go, 60); assert.ok(worn > 1 && S.told.parts?.length === worn, `at rest ${worn} are worn`);
});

test('a hand\'s rest that is told once the Pattern itself stands at the end of Unfold leaves that as it stands, and the print lies on its tiles on the way back', (t) => {
  // (the rest is told a quarter of a second after the last move, and for less than half a second there the figure's last picture is still on its way out. The Pattern's disc was laid for a picture of the figure then, and on the way back the print stood
  // 160 px beside its own edges, in the live build until a hand moved it. Found Fri 25 Dec 2026)
  const go = withTurns(t), wheel = (S, n) => { for (let k = 0; k < n; k++) { S.say('wheel', 0, [560, 440], { deltaX: 0, deltaY: -4.000244, deltaMode: 0, wheelDeltaY: 120 }); go(S, 2); } }; let told = 0;
  for (const wait of [20, 38, 44, 50, 58]) {
    const S = sheet('3333', 0.97, { size: [1200, 800], apart: true, marked: true, kind: 'chain' }), says = `${wait} frames after the last notch`; let rests = 0; const { rested } = S.print; S.print.rested = () => { rests += S.page.print.torusMode === 'tiled'; rested(); };
    S.wake(); go(S, 4); wheel(S, 7); go(S, wait); S.toEnd(); go(S, 60); told += rests;
    assert.ok(Math.abs(S.disc.zoom - S.page.view.patZoom) < 1e-9 && S.disc.zoom > 2 && S.disc.chart === 'disc', `${says}: the Pattern stands ${S.disc.zoom} times nearer, and he has it at ${S.page.view.patZoom}`);
    wheel(S, 3); go(S, 60); S.fromEnd(0.97); S.wake(); go(S, 4); assert.deepEqual([S.disc.viewOffset(), S.disc.zoom], [[0, 0], 1], `${says}: the picture is painted with its middle in the middle`);
  }
  assert.ok(told > 0, 'and there was one that was told at the end');
});

test('the finer parts of the Scrolls end where the picture has dots for them', (t) => {
  // (a crisp dot of 50 px stood where the picture under it, painted anew by then, had a scroll. 732, found Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [sig, tile, n, how, r] of [['732', 0.95, 8, {}, 0.3], ['*732', 0.95, 8, { chart: 'klein' }, 0.3], ['732', 0.3, 16, {}, 0.3]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true, kind: 'scrolls', ...how }), says = `${sig} at ${tile} ${how.chart ?? ''}`; S.said.reach = r; S.disc.renderPath = () => '2d'; S.wake(); go(S, 4); nearer(S, go, n); stands(S, go, 40);
    const { parts, cell } = S.told, R = 0.47 * 580 * (cell.lens ?? 1), pole = cell.pole ?? 1; assert.ok(parts?.length, says);
    // (a scroll whose middle lies d from the middle of the picture reaches so many px there, clocks-fold-gl.js, unitBy: a whole one has 6)
    const far = (px) => { const z = Math.cosh(2 * Math.atanh(Math.min(0.999999, px / R))), y = pole ? z : Math.cosh(Math.atanh(Math.min(0.999999, px / R))); return Math.acosh(y); }, size = (d) => (pole ? (r * R) / (1 + Math.cosh(d)) : (r * R) / Math.cosh(d) ** 1.5), unit = R / 580;
    for (const { ends } of parts) { assert.ok(ends?.[1] > ends[0], says); assert.ok(size(far(ends[1] * 580) + r) > 5.99, `${says}: a scroll at their end reaches ${size(far(ends[1] * 580) + r)} px`); if (ends[1] < 0.999 * unit) assert.ok(size(far(ends[1] * 580) + r) < 6.01, says); }
  }
});

test('where the rest has the picture itself painted finer, what was sharp stays worn until that has its parts, and those come at once', (t) => {
  // (on an iPad, whose card has a picture of 1160 px, and where the page paints that again all the while that a pinch runs on. oo is soft there as it is laid open, and has parts before any hand. As a pinch had come to rest they went with their picture, for that was taken for another print, and the new ones were painted a
  // third of a second later: sharp, soft and sharp again. Found Fri 25 Dec 2026)
  const go = withTurns(t);
  for (const [sig, tile] of [['oo', 0], ['oo', 0.4], ['x', 0]]) {
    const S = sheet(sig, tile, { size: [1200, 800], apart: true }), says = `${sig} at ${tile}`, { stage } = S.parts, calls = []; stage.card = () => 'mobile'; let now = 0;
    for (const f of ['setTorusTile', 'wearParts']) { const own = stage[f]; stage[f] = (...a) => { calls.push([f, now, a[0]?.width]); return own(...a); }; } { const { rested } = S.print; S.print.rested = () => { calls.push(['rested', now]); rested(); }; }
    S.print.reset('paint', 1); S.wake(); go(S, 60); const had = S.told.parts; assert.ok(had?.length && calls.some(([f, , w]) => f === 'setTorusTile' && w === 1160), `${says}: parts of the small picture, ${JSON.stringify(calls)}`);
    calls.length = 0; let bare = 0; const film = (S2, n) => go(S2, n, () => { now++; bare += !S.told.parts; }); for (let k = 0; k < 6; k++) { S.say('wheel', 0, [560, 440], { deltaX: 0, deltaY: -4.000244, deltaMode: 0, wheelDeltaY: 120 }); film(S, 4); } for (let was = 0; was !== S.page.view.patZoom;) { was = S.page.view.patZoom; S.wake(); film(S, 1); } film(S, 90);
    const [, rest] = calls.find(([f]) => f === 'rested'), [, wore] = calls.find(([f]) => f === 'wearParts') ?? [], [, came, width] = calls.filter(([f]) => f === 'setTorusTile').at(-1);
    assert.deepEqual([bare, width, S.told.parts !== had], [0, 2048, true], `${says}: ${bare} frames with no parts`); assert.ok(wore - rest <= 14 && came === wore, `${says}: the parts are there ${wore - rest} frames after the rest, and the picture ${came - rest}`);
  }
});

test('while the 2D canvas stands in for a painter whose programs are on their way no part is painted, and all of them come once it is there', (t) => {
  const go = withTurns(t);
  for (const sig of ['3333', '532', '442']) {
    const S = sheet(sig, 0.4, { size: [1200, 800], apart: true }); let waits = true; S.disc.awaitsPainter = () => waits; S.wake(); go(S, 4); nearer(S, go, S.m.kind === 'E' ? 14 : 9); stands(S, go, 120);
    assert.equal(S.said.apart.length, 0, `${sig}: ${S.said.apart.length} painted by the stand-in`); assert.ok(!S.told.parts);
    waits = false; S.wake(); go(S, 60); assert.ok(S.told.parts?.length > 0 && S.said.apart.length >= S.told.parts.length, `${sig}: none once the painter is there`);
  }
});

test('on an iPad the Scrolls are sent to the card no larger under a hand that has brought them nearer than before it, for they are painted again many times in a swipe, and their finer parts have them sharp at rest', (t) => {
  const go = withTurns(t);
  for (const [sig, notch] of [['732', 9], ['3333', 6]]) {
    const S = sheet(sig, 0.95, { size: [1200, 800], apart: true, kind: 'scrolls' }), { stage } = S.parts, { setTorusTile } = stage; let sent = []; S.said.reach = 0.3; stage.card = () => 'mobile'; stage.setTorusTile = (c, ...more) => { if (c) sent.push(c.width); return setTorusTile(c, ...more); };
    S.print.reset('paint', 1); S.wake(); go(S, 4); nearer(S, go, notch); stands(S, go, 60); assert.ok(S.told.parts?.length, sig);
    const look = sightOf(S.told, PANE, 1160), soft = Array.from({ length: 24 * 16 }, (_, i) => look(-0.6 + (i % 24) / 20, -0.6 + Math.floor(i / 24) / 13)).filter((p) => p?.seen > 1.7).length; assert.ok(soft < 8, `${sig}: ${soft} of 384 places are soft at rest`);
    sent = []; S.say('pointerdown', 1, [900, 440]); for (let k = 1; k <= 60; k++) { S.say('pointermove', 1, [900 - 9 * k, 440]); go(S, 1); }
    assert.ok(sent.length > 0 && sent.every((w) => w === 1160), `${sig}: ${sent}`); S.say('pointerup', 1, [360, 440]);
  }
});

test('while a picture that has been drawn is on its way from the card no part is painted of the one before it', (t) => {
  // (in WebKit it comes a tenth of a second after it was drawn. The parts of the one before were painted meanwhile, worn for one frame, and gone with that: found on 33f, Fri 25 Dec 2026)
  t.mock.timers.enable({ apis: ['setTimeout'] }); const { afterPicture } = loop, turns = []; loop.afterPicture = (key, fn, ...more) => (key === 'finer parts' ? turns.push(fn) : afterPicture(key, fn, ...more)); t.after(() => { loop.afterPicture = afterPicture; });
  // (the page has several turns to a frame where nothing moves)
  const go = (S, n, each = () => {}) => { for (let i = 0; i < n; i++) { S.frames(1); for (let j = 0; j < 4; j++) { t.mock.timers.tick(4.25); const fn = turns.shift(); if (fn && fn(5)) turns.unshift(fn); } each(); } };
  const wheel = (S, n) => { for (let k = 0; k < Math.abs(n); k++) { S.say('wheel', 0, [580, 460], { deltaX: 0, deltaY: n > 0 ? -4.000244 : 4.000244, deltaMode: 0, wheelDeltaY: n > 0 ? 120 : -120 }); go(S, 4); } }; let late = 0;
  for (const sig of ['3333', '33f']) {
    const S = sheet(sig, 0.8, { size: [1200, 800], apart: true, late: true }), { stage } = S.parts, calls = []; stage.card = () => 'mobile';
    for (const f of ['setTorusTile', 'setPart', 'wearParts']) { const own = stage[f]; stage[f] = (...a) => { if (f !== 'setPart' || a[1]) calls.push(f === 'setTorusTile' ? `tile ${a[0]?.width}` : f); return own(...a); }; } { const { rested } = S.print; S.print.rested = () => { calls.length = 0; rested(); }; }
    S.print.reset('paint', 1); S.wake(); go(S, 30); wheel(S, 6); go(S, 100);
    // (a slide, and the picture stands about another place; and back again, for which one of the card's own size will do, of the same place: drawn, and nothing else is another)
    S.say('pointerdown', 1, [640, 460]); for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, [640 + 7.5 * k, 460]); go(S, 1); } go(S, 6); S.say('pointerup', 1, [730, 460]); go(S, 80);
    wheel(S, -5); const drawn = S.said.draws; let worn = false; go(S, 90, () => { worn ||= calls.includes('tile 1160'); late += S.said.draws > drawn && !worn; });
    assert.deepEqual([calls.filter((c) => c === 'wearParts').length, calls.filter((c) => c === 'setPart').length, worn], [1, S.told.parts?.length, true], `${sig}: ${calls.join(', ')}`);
  }
  assert.ok(late > 4, `it was on its way in ${late} frames`);
});
