// open-hand-meets.test.js — a hand on an open tile that something else comes to meanwhile: the end of Unfold and the way back from it, another print, another disc, Unfold shut in the middle, a camera that the stage
// has not, a second hand on the thumb; and a plane that is slid past the copies that were planned. Four readers found each of these on the built page in the night to Fri 25 Dec 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, clock, drag, notches, openSheet, swipe } from './_open-hand-helpers.js';
import { PLANES, apply } from '../src/three-planes.js';
import { createPanDrift } from '../src/pan-drift.js';
import { scene } from '../src/pattern.js';
import { settle } from '../src/model.js';
import { inv3 } from '../src/gl-math.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';

const at = (x, y) => [40 + 600 + x, 60 + 400 + y], A = at(-60, 40), B = at(60, 0);
const home = (S, most = 80) => { let n = 0; while (S.print.hand && n < most) { S.frames(); n++; } return n; };

test('a plane that is slid, or drawn back, has tiles all over its pane, however far, and those that were planned are the first of them', () => {
  // (under Plain two drags over 442 left half of the pane bare, and one flick all of it; with a print half of it had no edges at the end. And drawn back about a place by the pane's side its other side was bare)
  for (const sig of ['442', '*632', '22x', 'o', '**', '22i']) for (const mode of ['plane', 'paint']) for (const back of [false, true]) {
    const S = openSheet(sig, { tile: 0.95, mode }), says = `${sig}, ${mode}${back ? ', drawn back' : ''}`, level = S.m.st.frieze;
    if (back) notches(S, -9, at(-420, -200)); else for (let n = 0; n < 9; n++) { drag(S, at(-380, 60), at(380, level ? 60 : -90), { moves: 10, stay: 4 })(); S.frames(30); }
    const { shape } = S.told, copies = shape.whole(null, [-600, 0, 600].flatMap((x) => [-400, 0, 400].map((y) => S.under(at(x, y)))));
    for (let i = 0; i < shape.copies.count; i++) assert.deepEqual([...copies.at(i, 1)], [...shape.copies.at(i, 1)], `${says}: tile ${i}`);
    // (each place of the pane, of a strip those along it, lies on a tile)
    const { uv, tri } = shape.flat, spots = Array.from({ length: 300 }, (_, k) => at(((k * 71) % 1180) - 590, level ? 0 : ((k * 137) % 780) - 390)), at3 = (k) => [uv[2 * k], uv[2 * k + 1]];
    const lies = (q) => { for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]].map(at3), side = (p, r) => (r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0]), all = [side(a, b), side(b, c), side(c, a)]; if (all.every((v) => v > -1e-7) || all.every((v) => v < 1e-7)) return true; } return false; };
    const near = (tiles) => { const backs = Array.from({ length: tiles.count }, (_, i) => PLANES[0].inv(tiles.at(i, 1))); return spots.filter((p) => { const q = S.under(p); return backs.some((B) => lies(apply(B, q))); }).length; };
    if (!(level && back)) assert.equal(near(copies), 300, `${says}: places of the pane with a tile`);
    if (!back) assert.ok(near(shape.copies) < 300, `${says}: and the planned ones alone do not reach`);
  }
});

test('the donut’s tiles go with the pattern at the end of Unfold, and set out from there', () => {
  // (the net of their edges leapt by up to half a repeat at the first px of a drag there, and in the first picture of the way back; and it stood still while the print slid under it)
  for (const slidBefore of [false, true]) {
    const S = openSheet('o', { tile: 0.9 }), says = slidBefore ? 'slid on the way' : 'not slid on the way';
    if (slidBefore) { drag(S, A, at(66, -16))(); S.frames(90); }
    S.toEnd(); S.frames(3);
    const [ax, down, bx, below] = S.told.shape.basis, spots = [[0, 0, 1], [0.3, -0.2, 1]], unit = S.picture().r, a = [ax * unit, down * unit], b = [bx * unit, below * unit], area = a[0] * b[1] - a[1] * b[0];
    /** How far two places of the pane are apart, whole repeats of the pattern aside. */
    const less = (p, q) => { const d = [p[0] - q[0], p[1] - q[1]], m = Math.round((d[0] * b[1] - d[1] * b[0]) / area), n = Math.round((a[0] * d[1] - a[1] * d[0]) / area); return Math.hypot(d[0] - m * a[0] - n * b[0], d[1] - m * a[1] - n * b[1]); };
    const was = spots.map((p) => S.at(p));
    drag(S, A, at(-20, 90), { moves: 8, stay: 10 }); // (it stays held, 40 px to the right and 50 down)
    spots.forEach((p, i) => assert.ok(less(S.at(p), [was[i][0] + 40, was[i][1] + 50]) < 0.3, `${says}: at the end a tile's corner is ${less(S.at(p), [was[i][0] + 40, was[i][1] + 50]).toFixed(1)} px from where the pattern went`));
    S.say('pointerup', 1, at(-20, 90)); S.frames(60);
    const there = spots.map((p) => S.at(p)); S.fromEnd(0.99999); S.frames();
    spots.forEach((p, i) => assert.ok(less(S.at(p), there[i]) < 0.6, `${says}: as the way sets out it is ${less(S.at(p), there[i]).toFixed(1)} px from where it was`));
    // (and it comes home before the tile folds, to a tile in the middle)
    S.way(0, 0); S.parts.openHand.comeBack(); home(S); assert.equal(S.print.hand, null, says);
    assert.ok(apart(S.at([0, 0, 1]), S.picture().mid) < 0.01, says);
  }
});

test('another print under a slid tile has its own copy lie open at once, and nothing leaps as that comes home', () => {
  // (the Kagome has its bands in other colours in some copies: the tile became another one in the last picture of its way home, 394 px off on 532)
  for (const sig of ['532', '3333', '442', 'o']) for (const [from, to] of [['pebbles', 'kagome'], ['kagome', 'pebbles']]) {
    const S = openSheet(sig, { tile: 0.6, kind: from }), says = `${sig}, ${from} and then ${to}`, spots = S.m.kind === 'H' ? [[0, 0, 1]] : S.m.kind === 'S' ? [[0, 0, 1]] : [[0, 0, 1], [0.3, 0.2, 1]];
    drag(S, A, B)(); S.frames(80);
    S.page.print.kind = to; S.print.reset('paint'); S.frames(6);
    S.parts.openHand.comeBack();
    const steps = []; for (let last = spots.map((p) => S.at(p)); S.print.hand && steps.length < 80;) { S.frames(); const now = spots.map((p) => S.at(p)); steps.push(Math.max(...now.map((q, i) => apart(q, last[i])))); last = now; }
    assert.ok(steps.length > 10 && steps.at(-1) < 3 && Math.max(...steps) < 25, `${says}: ${steps.map((v) => v.toFixed(0)).join(' ')}`);
  }
});

test('and so it is where Time + Color is put on under a slid tile, or taken off', () => {
  // (its copies have looks of their own then, and another one of them is the tile. That came with the last picture of the way home, up to 300 px off)
  for (const [sig, words] of [['442', 't4.1.1'], ['532', 't2.0.1'], ['2222', 'c2.0.0.1_t2.0.0.1'], ['*442', 'c2.1.0'], ['333', 't3.1.1'], ['632', 't6.1.2'], ['3333', 'c2.0.0.1_t2.0.0.1']]) for (const on of [true, false]) try {
    const S = openSheet(sig, { tile: 0.6, kind: 'scrolls', ready: (m) => { if (!on) tcSet({ ...tcParse(words), sig: tcSigOf(m) }); } }), says = `${sig}, ${words} ${on ? 'put on' : 'taken off'}`, was = S.told.shape.alike();
    drag(S, A, B)(); S.frames(80);
    if (on) tcSet({ ...tcParse(words), sig: tcSigOf(S.m) }); else tcClear();
    S.page.pane.dirty2 = true; S.frames(6); S.parts.openHand.comeBack();
    const steps = []; for (let last = S.at([0, 0, 1]); S.print.hand && steps.length < 80;) { S.frames(); const now = S.at([0, 0, 1]); steps.push(apart(now, last)); last = now; }
    assert.ok(was === on && S.told.shape.alike() !== on, `${says}: its copies have looks of their own, or have none any more`);
    assert.ok(steps.length > 10 && steps.at(-1) < 3 && Math.max(...steps) < 25, `${says}: ${steps.map((v) => v.toFixed(0)).join(' ')}`);
  } finally { tcClear(); }
});

test('a zoom of Riemann’s sphere that is nearer than the plane goes is put aside by a hand, and given back', () => {
  // (at 126 times the open tile of 442 shrank to a sixteenth of its size at the first px of a drag, and hardly followed the finger)
  for (const [sig, zoom] of [['442', 30], ['o', 100], ['632', 12]]) {
    const S = openSheet(sig, { tile: 0.6, flat: 'riemann', zoom });
    const was = S.stands(), { r } = S.picture(), held = S.under(A);
    drag(S, A, B)();
    assert.ok(Math.abs(S.picture().r - r) < 1e-6 * r && apart(S.at(held), B) < 0.05, `${sig} at ${zoom} times: ${S.picture().r} of ${r}, and what was held is ${apart(S.at(held), B).toFixed(1)} px off`);
    S.frames(120); S.parts.openHand.comeBack(); home(S); S.frames(2);
    assert.deepEqual(S.stands(), was, `${sig}: the sphere as he had it`);
  }
});

test('a finger that is kept down while the other hand draws the thumb over the end and back holds the picture again', () => {
  for (const sig of ['3333', '442', '532']) {
    const S = openSheet(sig, { tile: 0.95 });
    drag(S, A, B);
    S.toEnd(); S.frames(3); S.fromEnd(0.8); S.frames(3);
    S.say('pointermove', 1, at(62, 0)); S.frames();
    const held = S.under(at(62, 0));
    for (let k = 1; k <= 10; k++) { S.say('pointermove', 1, at(62 - 6 * k, 3 * k)); S.frames(); }
    S.frames(20); assert.ok(apart(S.at(held), at(2, 30)) < 0.1, `${sig}: ${apart(S.at(held), at(2, 30)).toFixed(1)} px off`);
    S.say('pointerup', 1, at(2, 30)); S.frames(60); assert.equal(S.disc.hasHand(), false, sig);
  }
});

test('a throw ends as Unfold is shut, and the Pattern goes no farther', () => {
  // (it went on in the small stage that the closed figure is drawn on, hundreds of units in a second)
  const S = openSheet('3333', { tile: 0.7 });
  drag(S, A, B, { moves: 6, stay: 0 })(); S.frames(4); assert.ok(S.disc.moving(), 'it runs');
  S.parts.openHand.unroll(null); const { view } = S.stands();
  assert.equal(S.disc.moving(), false); S.frames(60); assert.deepEqual(S.stands().view, view);
});

test('the end of Unfold comes before the picture is home: the Pattern has the rest of the way at once', () => {
  const S = openSheet('3333', { tile: 0.97, zoom: 1.3, off: [0.1, 0] }), was = S.stands();
  drag(S, A, at(140, -60))(); S.frames(90); S.parts.openHand.comeBack(); S.frames(5); assert.ok(S.print.hand);
  S.toEnd(); S.frames(3);
  assert.deepEqual(S.stands(), was);
});

test('another disc taken on the way home has its middle in the middle, as when it is taken before or after', () => {
  for (const when of [0, 6, 40]) {
    const S = openSheet('3333', { tile: 0.8, zoom: 2, off: [0.3, -0.2] });
    drag(S, A, B)(); S.frames(60); S.parts.openHand.comeBack(); S.frames(when);
    S.page.view.chartKind = 'klein'; S.disc.setViewOffset(0, 0); S.parts.openHand.chartTaken(); S.frames(60);
    assert.deepEqual([S.stands().off, S.print.hand], [[0, 0], null], `taken ${when} pictures on`);
  }
});

test('a tile brought nearer by a key stays so as the way goes on, though a hand was there farther on before', () => {
  const S = openSheet('3333', { tile: 0.95 });
  drag(S, A, B)(); S.frames(40); S.parts.openHand.comeBack(); home(S);
  S.way(0, 0.3); S.frames(3); S.parts.openHand.zoomBy(Math.log(1.44)); S.frames(60); assert.ok(Math.abs(S.page.view.patZoom - 1.44) < 1e-6);
  S.way(0, 0.31); S.frames(60); S.way(0, 0.5); S.frames(40);
  assert.ok(Math.abs(S.page.view.patZoom - 1.44) < 1e-6, `${S.page.view.patZoom}`);
});

test('where the thumb has dipped into the fold and come back, a finger takes hold of the picture on its way home at once', () => {
  const S = openSheet('3333', { tile: 0, fenced: false });
  drag(S, A, at(200, -90))(); S.frames(60);
  S.way(0.1, 0); S.frames(4); S.way(0, 0); S.frames(2); assert.ok(S.print.hand && S.disc.moving(), 'it is on its way home');
  S.say('pointerdown', 1, A); S.frames(); const held = S.under(A);
  for (let k = 1; k <= 8; k++) { S.say('pointermove', 1, at(-60 + 8 * k, 40)); S.frames(); }
  S.frames(20); assert.ok(apart(S.at(held), at(4, 40)) < 0.1, `${apart(S.at(held), at(4, 40)).toFixed(1)} px off`);
});

test('what is left of a swipe that slid the tile does not turn the figure as that folds up', () => {
  const S = openSheet('3333', { tile: 0 });
  let held = 0;
  const goesOn = () => S.say('wheel', 0, B, { deltaX: 6, deltaY: 2, deltaMode: 0, stopPropagation() { held++; } });
  swipe(S, 12, 9, -4, B); S.parts.openHand.comeBack();
  for (let n = 0; S.print.hand && n < 80; n++) { goesOn(); S.frames(); } assert.ok(!S.print.hand && !held, 'it comes home all the same');
  S.way(0.3, 0); for (let k = 0; k < 6; k++) { goesOn(); S.frames(); }
  assert.equal(held, 6, 'each of them is held back');
  clock.now += 400; const next = { n: 0 };
  S.say('wheel', 0, B, { deltaX: 6, deltaY: 2, deltaMode: 0, stopPropagation() { next.n++; } }); assert.equal(next.n, 0, 'and the next one is the figure’s');
});

test('Safari’s two fingers are no hand of their own while fingers are down, and are over as the pointer leaves', () => {
  const S = openSheet('3333', { tile: 0.9 }), turned = (k) => ({ scale: 1 + 0.03 * k, rotation: 2 * k });
  S.say('pointerdown', 1, A); S.say('pointerdown', 2, B); S.frames();
  S.say('gesturestart', 0, at(0, 0), turned(0)); S.say('gesturechange', 0, at(0, 0), turned(3)); S.frames(3);
  assert.equal(S.print.hand, null, 'an iPad tells of its fingers by their pointers');
  S.say('pointerup', 1, A); S.say('pointerup', 2, B); S.frames(30); assert.equal(S.disc.hasHand(), false);
  S.say('gesturestart', 0, at(0, 0), turned(0)); for (let k = 1; k <= 5; k++) { S.say('gesturechange', 0, at(0, 0), turned(k)); S.frames(); }
  assert.ok(S.print.hand && S.disc.hasHand(), 'a trackpad’s two');
  S.say('pointerleave', 1, at(0, 0)); S.frames(240); assert.equal(S.disc.hasHand(), false);
  // (nor where the fingers came down before the tile lay flat, and have it only from their next move on: a hand was left then that never lifted, with every other test of it passing)
  const Q = openSheet('3333', { t: 0.4 }), [C, D] = [at(-60, 40), at(60, 0)];
  Q.say('pointerdown', 1, C); Q.say('pointerdown', 2, D); Q.frames(); Q.way(0, 0); Q.frames();
  Q.say('gesturestart', 0, at(0, 0), turned(0));
  for (let k = 1; k <= 6; k++) { Q.say('pointermove', 1, [C[0] - 2 * k, C[1]]); Q.say('pointermove', 2, [D[0] + 3 * k, D[1]]); Q.say('gesturechange', 0, at(0, 0), turned(k)); Q.frames(); }
  assert.ok(Q.print.hand && Q.disc.hasHand(), 'the pointers have it');
  Q.say('pointerup', 1, [C[0] - 12, C[1]]); Q.say('gestureend', 0, at(0, 0), turned(6)); Q.say('pointerup', 2, [D[0] + 18, D[1]]); Q.frames(200);
  assert.deepEqual([Q.disc.hasHand(), Q.disc.moving()], [false, false]);
});

test('nothing but a hand that comes down on it keeps the picture from coming home: no second button of a mouse, and no finger that was down before and goes on', () => {
  // (each of the two has a line of its own in page-open-hand.js, which could be taken out with every test passing)
  for (const [says, meanwhile] of [['a second button', (S, i) => { if (i === 4) S.say('pointerdown', 1, at(0, 0), { pointerType: 'mouse', button: 2, buttons: 2 }); }], ['a finger that goes on', (S, i) => S.say('pointermove', 2, at(130 - 3 * i, -30))]]) {
    const S = openSheet('3333', { tile: 0.8 }), finger = says.includes('finger'), lift = drag(S, at(-60, 40), at(130, -30), { id: 2 });
    if (!finger) { lift(); S.frames(90); }
    S.parts.openHand.comeBack(); let n = 0;
    while (S.print.hand && n < 90) { n++; meanwhile(S, n); S.frames(); }
    assert.ok(n < 45, `${says}: ${n} pictures`);
  }
});

test('the stage moves the tile alone from the hand’s first touch on: it is told of its copies’ way, and not of a figure that lies flat', () => {
  // (the mesh that folds is only turned in the picture, and stays in its middle: gl3-printed.js)
  for (const sig of ['3333', '442', '532', 'o', '**']) { const S = openSheet(sig, { tile: 0 }); assert.equal(S.told.tile, 0, sig); drag(S, A, B); assert.ok(S.told.tile > 0 && S.told.tile < 1e-3 && S.told.hand, `${sig}: ${S.told.tile}`); }
});

test('the Pattern has the marks of its own place, though the picture of the tile has been painted from another', () => {
  // (that picture left the page's camera where it was painted from, and the next step of a hand was added to it: at the end of Unfold the marks were those of a place two units and a half away)
  for (const [sig, tile] of [['3333', 0], ['3333', 0.75], ['23oo', 0.75]]) {
    const S = openSheet(sig, { tile }), { setChart } = S.disc;
    /** How far the marks that the page has for its view are from those that are walked anew for it. */
    const far = () => { const kept = scene(S.m, 4).cones; return Math.max(...scene(S.m, 4, { cache: false }).cones.filter(({ p }) => p[2] < 6).map(({ p }) => Math.min(...kept.map(({ p: q }) => Math.hypot(q[0] - p[0], q[1] - p[1]))))); };
    let painted = 0;
    S.disc.setChart = (...v) => { painted++; assert.ok(far() < 1e-6, `${sig} at ${tile}: in the picture of the tile`); return setChart(...v); };
    for (const [from, to] of [[A, B], [at(40, -20), at(-40, -60)], [A, at(-120, 80)]]) {
      drag(S, from, to)(); S.frames(60); S.page.pane.dirty2 = true; S.frames(2);
      drag(S, from, [from[0] + 30, from[1] - 40])(); S.frames(60);
      assert.ok(far() < 1e-6, `${sig} at ${tile}: ${far()} from where the hand has left it`);
    }
    S.toEnd(); S.frames(2);
    assert.ok(painted > 2 && far() < 1e-6, `${sig} at ${tile}: at the end, after ${painted} pictures`);
  }
});

test('what a tile far out reads is painted from near the tile that the pattern is told from, and is the pattern as it lies there', () => {
  // (the painters on the card have seven digits. From eight units off the Pebbles of oo lay 40 px beside their tiles, until the hand had rested and they leapt)
  for (const [sig, chart] of [['3333', null], ['*237', 'klein'], ['4*3', null], ['oo', 'klein']]) {
    const S = openSheet(sig, { tile: 0.94, chart }), { setChart } = S.disc, says = `${sig}${chart ? ` in ${chart}` : ''}`, asPlace = ({ p }) => [p[0], p[1], p[2]];
    let from = null, marks = [], own = null, far = 0;
    S.disc.setChart = (...v) => { if (!S.m.st.view.every((x, i) => x === S.pageView[i])) { from = S.m.st.view.slice(); const s = scene(S.m, 3); marks = [...(s.cones || []), ...(s.corners || [])].map(asPlace).filter((p) => p[2] < 5); } return setChart(...v); };
    const paint = () => { S.pageView = S.m.st.view.slice(); S.page.pane.dirty2 = true; S.frames(2); };
    S.pageView = S.m.st.view.slice();
    for (let n = 0; n < 4; n++) {
      drag(S, at(-420, 0), at(200, 120), { moves: 12, stay: 6 })(); S.frames(40); settle(S.m); S.print.stoodAnew(); S.print.rested(); paint();
      const { shape, hand } = S.told, read = shape.view, copies = shape.whole();
      far = Math.max(far, hand.by[8]);
      if (hand.by[8] > 40) assert.ok(from[8] < 30, `${says}: painted from ${Math.acosh(from[8]).toFixed(1)} units off`);
      // (each mark of the picture, as a place of the tile that it lies on)
      const onEach = marks.map((p) => { const q = apply(inv3(read), p); let best = [[0, 0, Infinity]]; for (let i = 0; i < copies.count; i++) { const t = apply(PLANES[1].inv(copies.at(i, 1)), q), more = t[2] - best[0][2]; if (more < -1e-6) best = [t]; else if (more < 1e-6) best.push(t); } return best; }), places = onEach.map((all) => all[0]);
      // (one on the side between two copies is a place of each, and which of them is the nearer goes by the last digit)
      own ??= onEach.flat();
      for (const p of places) assert.ok(own.some((q) => PLANES[1].dist(p, q) < 2e-3), `${says}: a mark of the picture lies where the tile has none, ${Math.min(...own.map((q) => PLANES[1].dist(p, q))).toFixed(3)} off`);
      if (sig !== 'oo') assert.ok(places.length > 3, `${says}: ${places.length} marks`);
    }
    assert.ok(far > 40, `${says}: a hand has gone ${Math.acosh(far).toFixed(1)} units`);
  }
});

test('a stroke that holds what lies open is no drift, wherever the eye is on its own way; and one that ends at the wall is none', () => {
  // (the meter set the hand's places in the pane beside the Pattern's motion, and the rest of the eye's way lies between the two: each stroke on oo told of a drift, of 2 to 13 px a step, from its first step on.
  // Found Fri 25 Dec 2026)
  for (const [sig, tile, chart] of [['oo', 0, null], ['oo', 0.4, 'klein'], ['*642', 0.4, null], ['3333', 0.8, null], ['442', 0.5, null], ['532', 0.3, null]]) for (const [dx, dy] of [[200, 30], [520, 90]]) {
    const S = openSheet(sig, { tile, chart }), told = [], drift = createPanDrift({ now: () => clock.now, frame: () => clock.now, emit: (kind, e) => { told.push([kind, e.driftPx]); return true; } }), says = `${sig} at ${tile}, ${dx} px`;
    S.parts.meters.getPanDrift = () => drift;
    const from = [40 + 600 - 60, 60 + 400 + 20];
    drag(S, from, [from[0] + dx, from[1] + dy], { moves: 14, stay: 16 })(); S.frames(60);
    const { samples, maxErrorPx } = drift.snapshot();
    assert.ok(samples > 4 && maxErrorPx < 0.05, `${says}: ${samples} steps, the worst ${maxErrorPx} px off`);
    assert.deepEqual(told, [], says);
  }
});
