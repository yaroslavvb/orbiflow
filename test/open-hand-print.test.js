// open-hand-print.test.js — what an open tile and its copies wear while a hand slides them (src/torus-print.js): a picture that is of the one tile is not drawn again for every step, and one of the pattern as it
// stands is, and lies where the pattern is by then; the stage is told of every step, and the disc is laid for the next picture only when the hand's call is over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, drag, notches, openSheet, twoFingers } from './_open-hand-helpers.js';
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
    if (from === to) S.page.pane.dirty2 = true; else S.parts.print.syncTorus(true, true, true);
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
      if (from === to) { T.page.pane.dirty2 = true; T.frames(4); } else { T.parts.print.syncTorus(true, true, true); T.frames(4); }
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
    S.parts.print.syncTorus(true, true, true); S.frames(4);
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
  S.frames(200); S.way(0, 0); S.frames(5);
  assert.equal(S.said.draws, 2, 'and when it rests they are');
});

test('Time + Color put on while a hand is far out: the copies have looks of their own then, and the picture is painted by the tile’s own name from there on', () => {
  // (where all tiles are alike a far picture goes by the name that the page has for the place, and keeps it while the page tells the pattern from another tile: that is another copy, and with an assignment it has other colours)
  const S = sheet('3333', 0.94, { kind: 'scrolls' });
  const slide = (a, b) => { drag(S, a, b, { moves: 10, stay: 4 })(); S.frames(40); settle(S.m); S.print.stoodAnew(); S.print.layAnew(); S.frames(3); };
  for (let n = 0; n < 3; n++) slide(at(-420, 0), at(200, 90));
  S.print.rested(); S.frames(3);
  assert.ok(S.told.shape.alike() && S.told.hand.by[8] > 100 && S.said.view[8] < 30, 'alike, far out, and painted from near by');
  tcSet({ ...tcParse('c2.1.0.0.1'), sig: tcSigOf(S.m) }); S.page.pane.dirty2 = true; S.frames(4);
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
