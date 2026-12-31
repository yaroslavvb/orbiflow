// page-open-hand.test.js — a hand on a surface that Unfold has laid open (src/page-open-hand.js): which pointers, swipes and pinches are its, and how the picture comes home before the tile folds up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, clock, drag, notches, openSheet, pinchOf, reader, swipe, twoFingers } from './_open-hand-helpers.js';
import { farOf } from '../src/open-hand.js';
import { restand, shift, standAt } from '../src/model.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { locate } from '../src/tile-locate.js';

const KAPPA = { H: 1, E: 0, S: -1 };
/** A place of the pane by its way from the middle, and how far the picture has gone under the hand. */
const at = (x, y) => [40 + 600 + x, 60 + 400 + y], far = (S) => farOf(S.print.hand, KAPPA[S.m.kind]);
const home = (S, most = 80) => { let n = 0; while (S.print.hand && n < most) { S.frames(); n++; } return n; };
const A = at(-60, 40), B = at(60, 0);
/** Whatever can take hold of the picture, and then goes on with it for `n` frames, `each` before each of them. */
const HOLDS = {
  finger: (S, n = 6, each) => { S.say('pointerdown', 1, B); for (let k = 1; k <= n; k++) { each?.(k); S.say('pointermove', 1, at(60 + 5 * k, 3 * k)); S.frames(); } },
  mouse: (S, n = 6, each) => { S.say('pointerdown', 1, B, { pointerType: 'mouse' }); for (let k = 1; k <= n; k++) { each?.(k); S.say('pointermove', 1, at(60 + 5 * k, 3 * k), { pointerType: 'mouse' }); S.frames(); } },
  swipe: (S, n = 6, each) => { clock.now += 250; swipe(S, n, -6, -2, B, each); },
  pinch: (S, n = 6, each) => { pinchOf(S, 'gesturestart', 0, A); for (let k = 1; k <= n; k++) { each?.(k); pinchOf(S, 'gesturechange', k, A); } },
};

test('a mouse and a finger that came down before the tile lay flat take hold of it at their next move, where they are then', () => {
  for (const pointerType of ['mouse', 'touch', 'pen']) for (const sig of ['3333', '442']) {
    const S = openSheet(sig, { t: 0.4 }), says = `${sig}, ${pointerType}`;
    assert.equal(S.parts.openHand.on(), false, says);
    S.say('pointerdown', 1, A, { pointerType }); S.say('pointermove', 1, at(-40, 30), { pointerType }); S.frames();
    assert.ok(!S.disc.hasHand() && !S.print.hand, `${says}: until then the figure has it`);
    S.way(0, 0); S.frames();
    assert.ok(S.parts.openHand.on() && !S.disc.hasHand(), says);
    S.say('pointermove', 1, at(-30, 30), { pointerType });
    assert.ok(S.disc.hasHand(), `${says}: it has hold of it`); S.frames();
    assert.ok(far(S) < 1e-9, `${says}: and has moved nothing yet`);
  }
});

test('and what they take hold of then goes with them; one that has no button down does not take it, nor a second button', () => {
  for (const pointerType of ['mouse', 'touch']) {
    const S = openSheet('3333', { t: 0.4 });
    S.say('pointerdown', 1, A, { pointerType }); S.way(0, 0); S.frames();
    S.say('pointermove', 1, at(-30, 30), { pointerType }); S.frames();
    const held = S.under(at(-30, 30));
    for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, at(-30 + 8 * k, 30 - 2 * k), { pointerType }); S.frames(); }
    S.frames(20);
    assert.ok(apart(S.at(held), at(66, 6)) < 0.01, `${pointerType}: ${apart(S.at(held), at(66, 6)).toFixed(2)} px off`);
    S.say('pointerup', 1, at(66, 6), { pointerType }); S.frames(60);
    assert.equal(S.disc.hasHand(), false);
  }
  // (a second button that is held from before, one that comes down on it, and a mouse that only goes over it)
  for (const before of [true, false]) for (const buttons of [2, 0]) {
    const S = openSheet('3333', { t: before ? 0.4 : 0 }), was = S.stands(), says = `buttons ${buttons}, down ${before ? 'before' : 'on it'}`;
    if (buttons) S.say('pointerdown', 1, A, { pointerType: 'mouse', button: 2, buttons });
    S.way(0, 0); S.frames();
    for (let k = 1; k <= 12; k++) { S.say('pointermove', 1, at(-60 + 10 * k, 40), { pointerType: 'mouse', button: -1, buttons }); S.frames(); }
    S.frames(20);
    assert.deepEqual([S.stands(), S.print.hand, S.disc.hasHand()], [was, null, false], says);
  }
  // (and nothing on another part of the page is its: the strip of keys stands over the picture)
  const S = openSheet('3333'), other = { target: { id: 'unf-range' } };
  S.say('pointerdown', 1, A, other); S.say('pointermove', 1, B, other); S.say('wheel', 0, A, { ...other, deltaX: 0, deltaY: 30, deltaMode: 0 }); S.frames(5);
  assert.ok(!S.disc.hasHand() && !S.print.hand);
});

test('a pointer that is held as the tile begins to fold is let go of, and turns the figure from there on', () => {
  for (const pointerType of ['mouse', 'touch']) {
    const S = openSheet('3333'), was = S.stands();
    S.say('pointerdown', 1, A, { pointerType }); S.frames();
    assert.ok(S.disc.hasHand());
    S.way(0.05, 0);
    assert.equal(S.disc.hasHand(), false, `${pointerType}: at once`);
    for (let k = 1; k <= 20; k++) {
      S.way(0.05 + 0.01 * k, 0);
      // (the stage hears it as well, on the same canvas, and turns the figure by it: gl3.js. Nothing here keeps it from that)
      const ev = S.say('pointermove', 1, at(-60 + 9 * k, 40), { pointerType });
      assert.equal(ev.stopped, 0, pointerType); S.frames();
    }
    assert.deepEqual([S.stands(), S.disc.hasHand(), S.disc.moving()], [was, false, false], `${pointerType}: and the Pattern stays`);
    assert.ok(Math.abs(S.told.t - 0.25) < 1e-9, pointerType);
    S.say('pointerup', 1, B, { pointerType }); S.way(0, 0); S.frames();
    S.say('pointermove', 1, A, { pointerType, buttons: 0 }); S.frames();
    assert.equal(S.disc.hasHand(), false, `${pointerType}: and once it is up it is forgotten`);
  }
});

/**
 * Is it the picture of before, whatever it is called? The tile that a place of it lies in is there in both, of one kind and with its middle at one place. (restand of model.js asks for a tile by its matrix. On
 * 22∗3 a mirror goes through the tile: it has two of them, and the walk may come by the other one)
 */
function onePicture(m, was) {
  const { st } = m, { view, root } = st, spots = Array.from({ length: 24 }, (_, k) => { const r = 0.12 * (k + 1), a = 2.4 * k; return [r * Math.cos(a), r * Math.sin(a), Math.hypot(1, r)]; });
  const tiles = () => spots.map((p) => { const q = locate(m.geo, p); return [q.y, ...apply(q.M, m.geo.hex[q.y].centre)]; }), now = tiles();
  st.root = was.root; standAt(m, was.view);
  const then = tiles();
  st.root = root; standAt(m, view);
  return now.every((q, k) => q.every((v, i) => Math.abs(v - then[k][i]) < 1e-4 * then[k][3]));
}

test('a hand that has gone as far as it may, three units and more among the copies, and brought it nearer comes home to the very view, tile, size and middle that were there before it', () => {
  for (const sig of ['3333', 'o3', '22*3', '*238c', 'oo', '442', 'o', '**', '532', '*4.']) for (const tile of [0, 0.9]) {
    // (he has slid the Pattern a little, and its view is told from a tile that is not the nearest any more: of itself it would not be told from that one again)
    const ready = (m) => { if (m.kind === 'H') shift(m, mul(rot(0.9), mul(tx(1.9), rot(-0.9)))); };
    const S = openSheet(sig, { tile, ready, ...(/^(442|o|\*\*|532)$/.test(sig) ? null : { zoom: 1.4, off: [0.2, -0.1] }) }), was = S.stands(), perm = S.m.st.colorPerm?.slice(), says = `${sig} at ${tile}`;
    const places = [[0, 0], [0.2, 0.1]].map(([a, b]) => (S.m.kind === 'H' ? [a, b, Math.hypot(1, a, b)] : S.m.kind === 'S' ? [a, b, Math.sqrt(1 - a * a - b * b)] : [a, b, 1])), stood = places.map((p) => S.at(p));
    for (let n = 0; n < 24 && far(S) < 6; n++) { drag(S, at(-150, 30), at(160, -20 + 3 * n), { moves: 10, stay: 4 })(); S.frames(5); }
    twoFingers(S, [at(-60, 0), at(60, 0)], [at(-70, 30), at(75, -40)], { moves: 10 })(); S.frames(100);
    if (S.m.kind === 'H') assert.ok(far(S) > (tile ? 3 : 0.1), `${says}: it has gone ${far(S).toFixed(1)}`);
    assert.ok(S.page.view.patZoom > 1.1 * was.zoom, says);
    // (the way there has the view told from other tiles, and the last thing of it is its first name again. Both are to name one picture, on ∗238c in the same colours, or what the tile wears would leap)
    const { nameAgain } = S.parts.pane; let one = null;
    S.parts.pane.nameAgain = (name) => {
      const { st } = S.m, { view, root, colorPerm } = st;
      one = S.m.kind === 'H' ? (restand(S.m, was.view, was.root, 1e-5) && String(st.colorPerm) === String(perm)) || (!perm && onePicture(S.m, was)) : was.view.every((v, i) => Math.abs(v - st.view[i]) < 1e-9);
      if (S.m.kind === 'H') { Object.assign(st, { root }, colorPerm && { colorPerm }); standAt(S.m, view); }
      nameAgain(name);
    };
    const secs = S.parts.openHand.comeBack();
    assert.ok(secs > 0.29 && secs <= 0.7, `${says}: in ${secs} s`); assert.ok(S.disc.moving(), `${says}: and it is on its way`);
    const steps = [];
    for (let last = places.map((p) => S.at(p)); S.print.hand && steps.length < 80;) { S.frames(); const px = places.map((p) => S.at(p)); steps.push(Math.max(...px.map((q, i) => apart(q, last[i])))); last = px; }
    assert.ok(Math.abs(steps.length / 60 - secs) < 0.04, `${says}: ${steps.length} frames for ${secs.toFixed(2)} s`);
    // (it sets off gently, goes at one stretch and comes gently to its end. From five units off it was thrown about the pane from the twentieth picture on, till Thu 24 Dec 2026)
    const most = Math.max(...steps);
    assert.ok([0, ...steps, 0].every((v, i, all) => !i || Math.abs(v - all[i - 1]) < 0.3 * most), `${says}: it leaps, px a frame: ${steps.map((v) => v.toFixed(0)).join(' ')}`);
    assert.equal(one, true, `${says}: the picture that it came to is another one than was there before`);
    assert.deepEqual(S.stands(), was, says); assert.deepEqual(S.m.st.colorPerm?.slice(), perm, `${says}: and in the same colours`);
    places.forEach((p, i) => assert.ok(apart(S.at(p), stood[i]) < 1e-6, `${says}: the tile lies as it did`));
    assert.equal(S.disc.moving(), false, says);
  }
});

test('however often it is thrown, what lies open goes eight units at the most, and comes home from there at one stretch', () => {
  // (from fourteen units on, where one strong flick took it, two motions had no digits left to tell a third by: the picture stood still on its way home for 0.7 s and leapt 350 to 620 px in its last picture. Now it stays in
  // sight, open-wall.js, and no hand comes so far)
  for (const sig of ['3333', 'oo', '22*3']) for (const [dx, dy] of [[1, 0.2], [-0.6, 0.8]]) {
    const S = openSheet(sig, { tile: 0.999 }), says = `${sig}, ${dx}, ${dy}`, P = [0.1, 0.05, Math.hypot(1, 0.1, 0.05)], steps = [];
    for (let n = 0; n < 10; n++) { drag(S, at(-160 * dx, -160 * dy), at(240 * dx, 240 * dy), { moves: 5, stay: 0 })(); S.frames(50); assert.ok(far(S) < 8, `${says}: it has gone ${far(S)} after ${n + 1} throws`); }
    assert.ok(far(S) > 6, `${says}: ${far(S)}`);
    S.parts.openHand.comeBack();
    for (let last = S.at(P); S.print.hand && steps.length < 80;) { S.frames(); const q = S.at(P); steps.push(apart(q, last)); last = q; }
    const most = Math.max(...steps); assert.ok(steps.length < 45 && [0, ...steps, 0].every((v, i, all) => !i || Math.abs(v - all[i - 1]) < 0.3 * most), `${says}: px a frame ${steps.map((v) => v.toFixed(0)).join(' ')}`);
  }
});

test('where there is nothing to bring back it takes no time', () => {
  const S = openSheet('3333', { tile: 0.5 });
  assert.equal(S.parts.openHand.comeBack(), 0);
  S.way(0.5, 0);
  assert.equal(S.parts.openHand.comeBack(), 0);
  // (a hand that has gone and come again by itself has left nothing either)
  const T = openSheet('442'), was = T.stands();
  drag(T, A, B, { stay: 30 }); for (let k = 1; k <= 10; k++) { T.say('pointermove', 1, at(60 - 12 * k, 4 * k)); T.frames(); } T.frames(60); T.say('pointerup', 1, A); T.frames(5);
  assert.ok(T.print.hand && far(T) < 1e-9);
  assert.equal(T.parts.openHand.comeBack(), 0); assert.equal(T.print.hand, null);
  T.stands().view.forEach((v, i) => assert.ok(Math.abs(v - was.view[i]) < 1e-9));
});

test('the tile lies flat until the picture is home, and then the fold comes up with the thumb, without a leap', () => {
  for (const sig of ['3333', '442', 'o', '**', '532', '*4.']) for (const mode of ['paint', 'plane']) {
    const S = openSheet(sig, { tile: 0.2, mode }), says = `${sig}, ${mode}`;
    drag(S, at(-80, 30), at(120, -40))(); S.frames(90);
    if (sig === '*4.') notches(S, 3, B);
    const had = S.print.hand;
    assert.ok(had, says);
    // the thumb goes back through the tile and on into the fold in a third of a second, to 0.4 of it, and stays there
    let t = 0, waited = 0, moves = [];
    for (let k = 1; k <= 90; k++) {
      const j = Math.max(-0.4, 0.2 - 0.03 * k), was = S.told.t;
      S.way(Math.max(0, -j), Math.max(0, j)); S.frames(); t = S.told.t;
      if (S.print.hand) { assert.equal(t, 0, `${says}: it folds while the picture is still away`); if (j < 0) waited++; }
      assert.ok(t >= was - 1e-12, `${says}: it goes back a little, from ${was} to ${t}`);
      moves.push(t - was);
    }
    assert.ok(waited > 3, `${says}: it has waited for ${waited} frames`);
    assert.ok(Math.max(...moves) < 0.07, `${says}: it comes up by ${Math.max(...moves).toFixed(3)} in one frame`);
    assert.ok(Math.abs(t - 0.4) < 1e-9, `${says}: and is at ${t}, where the thumb is`);
    // (from there on it is the thumb's: nothing is left that would hold it back)
    S.way(0.55, 0); assert.equal(S.told.t, 0.55, says); assert.equal(S.disc.moving(), false, says);
  }
});

test('a pointer that is kept down and goes on fast does not keep the tile from folding', () => {
  // (in the one picture between the way back and the fold it took hold of the tile again, slid it, and that had to come back: with a mouse that went 30 px at a time it never folded. Found Thu 24 Dec 2026)
  for (const pointerType of ['mouse', 'touch']) {
    const S = openSheet('3333', { tile: 0.1 });
    S.say('pointerdown', 1, A, { pointerType }); S.frames();
    let i = 0, folded = null;
    for (let k = 0; k < 90 && folded === null; k++) {
      const j = Math.max(-0.3, 0.1 - 0.02 * k);
      S.way(Math.max(0, -j), Math.max(0, j));
      for (let q = 0; q < 2; q++) { i++; S.say('pointermove', 1, at(200 * Math.sin(0.15 * i) - 60, 60 * Math.cos(0.15 * i) - 20), { pointerType }); }
      S.frames();
      if (S.told.t > 0.29) folded = k;
    }
    assert.ok(folded !== null && folded < 60, `${pointerType}: it has folded in frame ${folded}`);
  }
});

test('a thumb that trembles, or goes back a little, leaves the picture where the hand has put it; one that comes near the tile takes it back', () => {
  const slid = (tile) => { const S = openSheet('3333', { tile }); drag(S, A, B)(); S.frames(90); return S; };
  for (const tile of [0.7, 0.9, 0.36]) {
    const S = slid(tile), was = S.stands(), gone = far(S);
    for (const to of [-0.01, 0, 0.01, -0.01, 0, -0.005]) { S.way(0, tile + to); S.frames(3); }
    assert.deepEqual(S.stands(), was, `at ${tile}`); assert.equal(far(S), gone);
    assert.equal(S.disc.moving(), false);
  }
  // (in among the first copies too, as long as it goes on or trembles)
  const S = slid(0.1), was = S.stands();
  for (const to of [0.12, 0.2, 0.19, 0.24, 0.2]) { S.way(0, to); S.frames(3); }
  assert.deepEqual(S.stands(), was); assert.ok(far(S) > 0.1);
  S.way(0, 0.16); S.frames();
  assert.ok(S.disc.moving(), 'it goes home');
  assert.ok(home(S) > 10 && S.print.hand === null);
  // and from far out it is home by the time that the tile is there
  const T = slid(0.8);
  for (let k = 1; k <= 60; k++) { T.way(0, 0.8 - (0.8 * k) / 60); T.frames(); if (0.8 - (0.8 * k) / 60 > 0.36) assert.ok(far(T) > 0.1 && !T.disc.moving(), `at ${0.8 - (0.8 * k) / 60}`); }
  assert.equal(T.print.hand, null);
});

test('a swipe on a trackpad is the picture’s that it began on: one that turned the figure does not slide the tile, and one that slid it does not stop the way back', () => {
  const S = openSheet('3333', { t: 0.3 }), was = S.stands();
  swipe(S, 40, 12, 3, A, (k) => S.way(Math.max(0, 0.3 - 0.02 * k), 0));
  assert.ok(S.parts.openHand.on() && S.print.hand === null, 'the tile lies flat by now');
  assert.deepEqual(S.stands(), was);
  // (no event for a quarter of a second, and it is another swipe)
  clock.now += 250;
  swipe(S, 10, 12, 3, A); S.frames(40);
  assert.ok(far(S) > 0.2, `it has slid it by ${far(S)}`);
  // it runs on, as the system adds to it, while the picture is taken back
  swipe(S, 6, 9, 2, A);
  S.parts.openHand.comeBack();
  let n = 0;
  swipe(S, 60, 6, 1, A, () => { n += +!!S.print.hand; });
  assert.ok(n > 15 && n < 45, `it is home after ${n} frames, though the swipe goes on`);
  assert.deepEqual([S.stands(), S.print.hand], [was, null]);
});

test('Safari’s pinch belongs to what it began on, and what still comes of it once the picture is taken back does nothing', () => {
  const pinch = (S, type, k) => pinchOf(S, type, k, A);
  // one that turned the figure does nothing to the tile
  const S = openSheet('3333', { t: 0.2 }), was = S.stands();
  pinch(S, 'gesturestart', 0); S.way(0, 0); for (let k = 1; k <= 8; k++) pinch(S, 'gesturechange', k); pinch(S, 'gestureend', 8); S.frames(30);
  assert.deepEqual([S.stands(), S.print.hand], [was, null]);
  // one that has turned the tile, and goes on while this goes home, or folds up
  for (const goes of ['home', 'folds up']) {
    const T = openSheet('3333'), had = T.stands();
    pinch(T, 'gesturestart', 0); if (goes === 'home') for (let k = 1; k <= 8; k++) pinch(T, 'gesturechange', k);
    assert.ok(T.disc.hasHand() && !!T.print.hand === (goes === 'home'));
    if (goes === 'home') T.parts.openHand.comeBack(); else T.way(0.1, 0);
    assert.equal(T.disc.hasHand(), false);
    for (let k = 9; k <= 40; k++) pinch(T, 'gesturechange', k); pinch(T, 'gestureend', 40);
    T.frames(5);
    assert.deepEqual([T.stands(), T.print.hand, T.disc.hasHand(), T.disc.moving()], [had, null, false, false], `it ${goes}`);
  }
});

test('a hand that comes down while the picture comes home has it, where it is by then', () => {
  const S = openSheet('3333', { tile: 0.8 });
  drag(S, A, at(150, -60))(); S.frames(120);
  const all = far(S);
  S.parts.openHand.comeBack(); S.frames(12);
  const part = far(S), stood = S.stands();
  assert.ok(part > 0.1 * all && part < 0.95 * all, `${part} of ${all}`);
  S.say('pointerdown', 1, B); S.frames(20);
  assert.deepEqual(S.stands(), stood, 'it stays there'); assert.equal(S.disc.hasHand(), true);
  S.say('pointerup', 1, B); S.frames(5);
  assert.ok(S.parts.openHand.comeBack() > 0); home(S);
  assert.equal(S.print.hand, null);
  // (and so has every other: each of them goes on with it, and it does not go home under them. Until Fri 25 Dec 2026 only a finger was tried)
  for (const [name, hold] of Object.entries(HOLDS)) {
    const T = openSheet('3333', { tile: 0.8 }); drag(T, A, at(150, -60))(); T.frames(120);
    T.parts.openHand.comeBack(); T.frames(8);
    hold(T, 40); T.frames(10);
    assert.ok(T.print.hand && far(T) > 0.3 * all, `${name}: ${T.print.hand ? far(T) : 'it is home'}, and it was ${all}`);
  }
});

test('a thumb that dips into the fold and comes back to the tile has the picture go on home, and a hand can take hold of it there', () => {
  // (the tile was deaf until the picture was home, up to 0.7 s: this slid away under the finger that held it, and a swipe was dead to its end. Found Fri 25 Dec 2026)
  for (const [name, hold] of Object.entries(HOLDS)) {
    const slid = (dips) => {
      const S = openSheet('3333', { tile: 0.2 });
      drag(S, A, at(130, -30))(); S.frames(60);
      if (dips) { S.way(0.1, 0); S.frames(2); } else { S.way(0, 0); S.frames(2); }
      S.way(0, 0); S.frames(4);
      return S;
    };
    const S = slid(true), stood = far(S);
    assert.ok(S.disc.moving() && stood > 0.5, `${name}: it is on its way home`);
    hold(S, 30);
    const T = slid(false); hold(T, 30);
    assert.ok(S.print.hand && Math.abs(far(S) - far(T)) < 1e-9, `${name}: it is ${S.print.hand ? far(S).toFixed(2) : 'home'} away, and with no dip ${far(T).toFixed(2)}`);
    if (name !== 'pinch') assert.equal(S.told.t, 0);
  }
});

test('while the thumb is in the fold and the picture still on its way home, no hand keeps it from folding, nor holds it up', () => {
  // (each of them took hold of the tile again, and slid it, and that had to come back: a tile under a hand that goes on never folded)
  let alone = null;
  for (const [name, hold] of [['no hand', (S, n, each) => { for (let k = 1; k <= n; k++) { each(k); S.frames(); } }], ...Object.entries(HOLDS)]) {
    const S = openSheet('3333', { tile: 0.2 });
    drag(S, A, at(130, -30))(); S.frames(60);
    S.way(0.3, 0); S.frames(3);
    assert.ok(S.print.hand && S.told.t === 0 && S.disc.moving(), name);
    let folded = null, was = far(S); const since = clock.now;
    hold(S, 70, (k) => {
      if (S.print.hand) { assert.ok(far(S) <= was + 1e-9, `${name}: in frame ${k} it goes away again, to ${far(S)}`); was = far(S); }
      if (folded === null && S.told.t > 0.299) folded = clock.now - since;
    });
    alone ??= folded;
    assert.ok(folded !== null && folded < 1000 && Math.abs(folded - alone) < 35, `${name}: it has folded in ${folded} ms, and with no hand in ${alone}`); assert.equal(S.print.hand, null);
  }
});

test('how far the thumb has gone back is told from when a hand last did anything, whatever hand', () => {
  // (from the last hand on it was told, before: a tremble of the thumb then took home what this one had slid)
  for (const [name, hold] of Object.entries(HOLDS)) {
    const S = openSheet('3333', { tile: 0.5 });
    drag(S, A, B)(); S.frames(60); S.parts.openHand.comeBack(); home(S);
    S.way(0, 0.3); S.frames(2); hold(S, 8);
    if (name === 'finger' || name === 'mouse') S.say('pointerup', 1, at(100, 24)); if (name === 'pinch') pinchOf(S, 'gestureend', 8, A);
    S.frames(200);
    const stood = S.stands();
    assert.ok(S.print.hand, name); S.way(0, 0.29); S.frames(3); S.way(0, 0.3); S.frames(3);
    assert.deepEqual([S.stands(), S.disc.moving()], [stood, false], name);
  }
});

test('what is under way is over once the picture goes home, once it is home, and once Unfold is shut or at its end', () => {
  // a flick runs on, and the picture is taken home: it is there when it said, and stays there
  const S = openSheet('3333', { tile: 0.8 }), was = S.stands();
  drag(S, A, B, { moves: 5, stay: 0 })(); S.frames(2); assert.ok(S.disc.moving());
  const secs = S.parts.openHand.comeBack(), n = home(S);
  assert.ok(Math.abs(n / 60 - secs) < 0.04, `${n} frames for ${secs} s`); S.frames(60);
  assert.deepEqual([S.stands(), S.print.hand, S.disc.moving()], [was, null, false], 'and nothing runs on');
  // (the address waits for a picture that moves, page-url.js, and is told when it is home)
  const T = openSheet('3333', { tile: 0.8 }); drag(T, A, B)(); T.frames(90); T.parts.openHand.comeBack(); T.frames(5);
  let told = T.said.url; while (T.print.hand) { told = T.said.url; T.frames(); }
  assert.ok(T.said.url > told, 'the address is told in the frame that it is home in');
  // shut on its way: nothing is carried any more, and the Pattern stays where it is
  const Q = openSheet('3333', { tile: 0.8 }); drag(Q, A, B)(); Q.frames(90); Q.parts.openHand.comeBack(); Q.frames(5);
  Q.parts.openHand.unroll(null); assert.equal(Q.disc.moving(), false);
  const stood = Q.stands(); Q.frames(40); assert.deepEqual(Q.stands(), stood);
  // and so at the end, where the Pattern itself stands
  const E = openSheet('3333', { tile: 0.95 }); drag(E, A, B)(); E.frames(90); E.parts.openHand.comeBack(); E.frames(5);
  E.toEnd(); E.frames(); const there = E.stands(); E.frames(60); assert.deepEqual([E.stands(), E.disc.moving()], [there, false]);
});

test('a hand there does nothing but slide it: no ink runs under it, and a tap sets no Play going, there nor at the end', () => {
  // (a drag on the Fluid paints under the Pattern's own tab, and a tap on a turning point turns the picture about it)
  const S = openSheet('3333', { tile: 0.6, kind: 'fluid' }), tap = (p) => { S.say('pointerdown', 1, p); S.say('pointerup', 1, p); S.frames(3); };
  drag(S, A, B)(); S.frames(40); assert.ok(far(S) > 0.2); tap(A); tap(at(0, 0));
  assert.deepEqual([S.said.painted, S.said.tapped], [0, 0]);
  S.toEnd(); S.frames(3); S.page.print.kind = 'pebbles'; tap(A); assert.equal(S.said.tapped, 0);
});

test('a swipe that began on the open copies is the Pattern’s at the end, where the stage still hears it', () => {
  // (a browser sends all of a swipe to what it began on, and that stage lies clear over the Pattern by then)
  const [on, off] = [true, false].map((goesOn) => {
    const S = openSheet('3333', { tile: 0.97 });
    swipe(S, 6, 9, 2, A); assert.ok(S.print.hand); assert.equal(S.page.hand.lastWheelAt, clock.now - 1000 / 60, 'the meters are told of it');
    S.toEnd(); S.frames();
    for (let k = 0; k < 10; k++) { if (goesOn) S.say('wheel', 0, A, { deltaX: 9, deltaY: 2, deltaMode: 0, wheelDeltaX: -27, wheelDeltaY: -6, latched: true }); S.frames(); }
    S.frames(40); return S.stands().view;
  });
  assert.ok(on.some((v, i) => Math.abs(v - off[i]) > 0.05), `${on}, and where it ended before ${off}`);
});

test('the keys of Reload take it back, and two taps do not: they bring it nearer (two-taps.test.js). A second button opens nothing there', () => {
  const S = openSheet('3333', { tile: 0.8 }), was = S.stands();
  drag(S, A, B)(); S.frames(90);
  assert.equal(S.say('contextmenu', 0, A).stopped, 1);
  S.say('dblclick', 0, A); S.frames(90); assert.ok(S.print.hand && far(S) > 0.1, 'the browser\'s own event does nothing');
  S.parts.openHand.comeBack();
  assert.ok(home(S) > 10); assert.deepEqual(S.stands(), was);
  S.way(0.5, 0);
  assert.equal(S.say('contextmenu', 0, A).stopped, 0, 'and the figure’s own menu is not kept back');
});

test('a key brings it nearer about its middle, and stops the way home', () => {
  for (const sig of ['3333', '442', '532', '*4.', 'o']) {
    const S = openSheet(sig, { tile: 0.4 }), { mid } = S.picture(), held = S.under(mid), { zoom } = S.stands();
    S.parts.openHand.zoomBy(Math.log(1.2)); S.frames(60);
    assert.ok(Math.abs(S.page.view.patZoom / zoom - 1.2) < 1e-9 && apart(S.at(held), mid) < 1e-6, `${sig}: ${S.page.view.patZoom}`);
    S.parts.openHand.comeBack(); S.frames(5); S.parts.openHand.zoomBy(Math.log(1.2)); S.frames(60);
    assert.ok(S.print.hand && S.page.view.patZoom > 1.3 * zoom, sig);
  }
});

test('where he asks for less motion it is home at once, and the fold is where the thumb is', () => {
  reader.calm = true;
  try {
    const S = openSheet('3333', { tile: 0.3 }), was = S.stands();
    drag(S, A, B)(); S.frames(30); notches(S, 2, B);
    assert.ok(far(S) > 0.1);
    assert.equal(S.parts.openHand.comeBack(), 0);
    assert.deepEqual([S.stands(), S.print.hand], [was, null]);
    drag(S, A, B)(); S.frames(30);
    S.way(0.4, 0); assert.equal(S.print.hand, null); S.frames();
    assert.deepEqual([S.told.t, S.stands()], [0.4, was]);
  } finally { reader.calm = false; }
});

test('what an address says of a hand is done as the page opens, and then the picture lies as he left it', () => {
  for (const [sig, how] of [['3333', { zoom: 1.4, off: [0.2, -0.1] }], ['oo', {}], ['442', {}], ['532', {}], ['*4.', {}], ['o', {}]]) for (const tile of [0, 0.6]) {
    const S = openSheet(sig, { tile, ...how }), says = `${sig} at ${tile}`;
    assert.equal(S.parts.openHand.part(), null, says);
    drag(S, A, B)(); S.frames(90); notches(S, 2, at(80, 50));
    const said = S.parts.openHand.part(), { zoom, off } = S.stands();
    assert.deepEqual(said.now, { zoom, off }, says); assert.deepEqual([said.zoom, said.by], [how.zoom ?? 1, S.print.hand.by], says);
    // another visit: the Pattern as it stood before the hand, and the hand's part put on it before anything is drawn. (Until the tile lies flat there is no picture for it)
    const T = openSheet(sig, { t: 0.7, ...how }), was = T.stands(), put = () => T.parts.openHand.put({ by: said.by, ...said.now });
    put(); assert.deepEqual([T.stands(), T.print.hand], [was, null], `${says}: no tile lies there`);
    T.way(0, 0); T.way(0, tile); put(); T.frames(3);
    const a = S.stands(), b = T.stands(), off2 = Math.max(Math.abs(a.zoom - b.zoom), ...a.off.map((v, i) => Math.abs(v - b.off[i])));
    assert.ok(off2 < 1e-9, says);
    // (where the first page has it at the wall, open-wall.js, the second brings it in once more, by a hundredth of a px)
    for (const p of [at(0, 0), at(70, -40)]) assert.ok(apart(T.at(S.under(p)), p) < 0.05, `${says}: ${apart(T.at(S.under(p)), p)} px off`);
    T.frames(5); T.parts.openHand.comeBack(); home(T);
    assert.deepEqual(T.stands(), was, `${says}: and it goes home as after a hand`);
  }
  // (on its way home it is told as it stands when that is over. And at the end the Pattern has all of it)
  const S = openSheet('3333');
  drag(S, A, B)(); S.frames(60); S.parts.openHand.comeBack();
  const { by, zoom, off, now } = S.parts.openHand.part(); assert.deepEqual([by, now.zoom, now.off], [[1, 0, 0, 0, 1, 0, 0, 0, 1], zoom, off]); home(S);
  drag(S, A, B)(); S.frames(60); S.way(0, 1); assert.equal(S.parts.openHand.part(), null);
});

test('it holds the open tile and its copies, and neither the figure nor the Pattern at the end', () => {
  const S = openSheet('3333', { t: 0.5 }), { openHand } = S.parts;
  assert.equal(openHand.on(), false); S.way(0, 0); assert.equal(openHand.on(), true); S.way(0, 0.99); assert.equal(openHand.on(), true);
  drag(S, A, B)(); S.frames(90);
  const held = S.under(B), stood = S.stands();
  S.toEnd(); S.frames(3);
  assert.equal(openHand.on(), false);
  // the Pattern stands there as the picture stood
  const there = S.disc.toScreen(S.disc.toPoint(B[0] - 40, B[1] - 60).p), px = S.at(held);
  assert.deepEqual(S.stands(), stood); assert.ok(apart([there[0] + 40, there[1] + 60], B) < 1e-6 && apart(px, B) < 6, `${apart(px, B)}`);
  // and a way back that begins there begins where that stands: what a hand did on the way out has been the Pattern's since
  S.disc.pointer({ type: 'pointerdown', pointerId: 5, pointerType: 'touch', clientX: 500, clientY: 400, button: 0, timeStamp: clock.now, preventDefault() {} }); S.frames();
  for (let k = 1; k <= 8; k++) { S.disc.pointer({ type: 'pointermove', pointerId: 5, pointerType: 'touch', clientX: 500 + 9 * k, clientY: 400, button: 0, buttons: 1, timeStamp: clock.now, preventDefault() {} }); S.frames(); }
  S.frames(20);
  S.fromEnd(0.999); S.frames(2);
  assert.equal(S.print.hand, null); assert.equal(S.disc.hasHand(), false, 'and a pointer that is down on it is let go of: it would not be heard to lift');
  assert.ok(Math.acosh(S.told.shape.goes[8]) < 1.2, 'the copy that opens is the nearest one there'); assert.equal(S.parts.openHand.on(), true);
  // (also where nothing was done there: it is not brought home from the end)
  const Q = openSheet('3333', { tile: 0.8 }); drag(Q, A, B)(); Q.frames(90);
  const as = Q.stands(); Q.toEnd(); Q.frames(3); Q.fromEnd(0.95); Q.frames(2);
  assert.equal(Q.print.hand, null);
  for (let k = 1; k <= 30; k++) { Q.way(0, 0.95 - (0.95 * k) / 30); Q.frames(); assert.ok(!Q.disc.moving()); }
  assert.deepEqual(Q.stands(), as);
  // (and straight into the fold, by a press on the thumb's rail: it stands there at once. It waited half-way up, and for ever, for a picture that nothing brought home. A walk by lot found it, Fri 25 Dec 2026)
  const R = openSheet('3333', { tile: 0.8 }); drag(R, A, B)(); R.frames(90);
  R.toEnd(); R.frames(3); R.fromEnd(0, 0.4); R.frames(2);
  assert.deepEqual([R.told.t, R.print.hand, R.disc.moving()], [0.4, null, false]);
  // (and the donut's tile, which has the hand's part from the end on, comes to lie in the middle again and not beside it)
  const D = openSheet('o', { tile: 0.8 }); drag(D, A, B)(); D.frames(90);
  D.toEnd(); D.frames(3); D.fromEnd(0, 0.4); D.frames(2); D.way(0, 0); D.frames(2);
  assert.deepEqual([D.told.t, D.told.hand, D.print.hand], [0, null, null]);
  // (Plain has no Pattern at the end, and the hand is its to the last)
  const P = openSheet('3333', { mode: 'plane', tile: 0.9 }); P.way(0, 1); P.frames(2);
  assert.equal(P.parts.openHand.on(), true); drag(P, A, B)(); assert.ok(far(P) > 0.1);
  P.parts.openHand.unroll(null); assert.equal(P.parts.openHand.on(), false); assert.equal(P.print.hand, null);
});

test('another chart: the Pattern stands in the middle of its pane, and so it does when the picture has come home', () => {
  const S = openSheet('3333', { tile: 0.6, zoom: 1.5, off: [0.3, -0.2] }), was = S.stands();
  drag(S, A, B)(); S.frames(90); notches(S, 2, at(80, 40));
  const { by } = S.print.hand;
  S.parts.charts.setChart('klein'); S.frames(3);
  assert.deepEqual(S.print.hand.by, by); assert.deepEqual([S.print.hand.zoom, S.print.hand.off], [1.5, [0, 0]]); assert.deepEqual(S.stands().off, [0, 0]);
  S.parts.openHand.comeBack(); home(S);
  assert.deepEqual(S.stands(), { ...was, off: [0, 0] });
  // (the band and the half-plane have no middle but the pane's: they stood aside by as much as the wheel had taken the open tile's, once Unfold was shut or at its end. A walk by lot found it, Fri 25 Dec 2026)
  for (const chart of ['band', 'uhp']) for (const ends of [(Q) => Q.parts.openHand.unroll(null), (Q) => Q.toEnd()]) {
    const Q = openSheet('3333', { tile: 0.6, chart });
    notches(Q, 2, at(160, 90)); Q.frames(60);
    assert.ok(Math.hypot(...Q.stands().off) > 0.05, chart); ends(Q); Q.frames(2);
    assert.deepEqual(Q.stands().off, [0, 0], chart);
  }
  // (the ring has its end nearer than the plane: the picture is told of it at once, and not at the hand's next motion, when it shrank to less than two thirds. A walk by lot found it, Fri 25 Dec 2026)
  const F = openSheet('22i', { tile: 0.6, zoom: 5.4 }); drag(F, A, B)(); F.frames(90);
  F.parts.charts.setChart('ring'); F.frames(3);
  const { patZoom } = F.page.view;
  assert.ok(patZoom < 5); assert.deepEqual([F.told.zoom, F.told.hand.zoom], [patZoom, patZoom]);
});

test('and so it does where the chart is taken on its way home', () => {
  // (the way was told as it set out, with the middle that the Pattern had in the chart before. Found Fri 25 Dec 2026)
  for (const [from, to] of [['disc', 'klein'], ['klein', 'disc'], ['disc', 'band'], ['disc', 'uhp']]) for (const after of [0, 3, 12, 20]) {
    const S = openSheet('3333', { tile: 0.8, chart: from, zoom: 1.5, off: [0.3, -0.2] }), says = `${from} to ${to}, ${after} frames on its way`;
    drag(S, A, at(120, -60))(); S.frames(90); notches(S, 2, at(80, 40));
    S.parts.openHand.comeBack(); S.frames(after);
    S.parts.charts.setChart(to); home(S); assert.equal(S.print.hand, null, says);
    const { zoom, off, view } = S.stands(), { mid } = S.picture();
    assert.deepEqual([zoom, off], [1.5, [0, 0]], says); assert.ok(apart(mid, at(0, 0)) < 1e-9, says);
    // (and it is where that chart would have had it with no hand. The band turns the Pattern to stand level as it is taken, by where that is then: it is not level any more when that is home, whenever it was taken)
    const N = openSheet('3333', { tile: 0.8, chart: from, zoom: 1.5, off: [0.3, -0.2] }); N.parts.charts.setChart(to);
    if (to !== 'band') view.forEach((v, i) => assert.ok(Math.abs(v - N.stands().view[i]) < 1e-6, `${says}: another place`));
  }
});

test('a chart that has the ball stand by its own axes has there what the hand did too, and stands by them again when the picture has come home; and the globe has what was done meanwhile', () => {
  // (the strip leaned once the picture had come home, and at the end the globe had nothing of a slide that was made while the Pattern had the strip. A walk by lot found it, Fri 25 Dec 2026)
  const off = (M, N) => Math.max(...M.map((v, i) => Math.abs(v - N[i])));
  // (one of all the charts: Mercator's strip had such a stand too, until Wed 30 Dec 2026)
  for (const chart of ['lee']) {
    const S = openSheet('532', { tile: 0.4 }), { setChart } = S.parts.charts, stands = () => S.stands().view, one = () => off(mul(S.print.hand.by, S.print.hand.view), stands()), globe = stands();
    setChart(chart); const own = stands(); setChart('globe');
    assert.ok(off(stands(), globe) < 1e-12 && off(own, globe) > 0.1, chart);
    drag(S, A, B)(); S.frames(60);
    const { by } = S.print.hand;
    setChart(chart); S.frames(3);
    assert.ok(off(S.print.hand.by, by) < 1e-12 && one() < 1e-9 && off(S.print.hand.view, own) < 1e-9, `${chart}: ${one()}`);
    drag(S, B, at(20, 90))(); S.frames(60);
    assert.ok(off(S.print.hand.by, by) > 0.1);
    setChart('globe'); S.frames(3);
    assert.ok(one() < 1e-9 && off(S.print.hand.view, globe) < 1e-9, `${chart}, and the globe: ${one()}`);
    // (a chart that stands as the globe does changes nothing)
    for (const alike of ['stereo', 'mercator', 'peirce']) { const before = S.print.hand; setChart(alike); S.frames(3); assert.ok(off(S.print.hand.by, before.by) < 1e-12 && off(S.print.hand.view, before.view) < 1e-12 && one() < 1e-9, alike); }
    setChart(chart); S.parts.openHand.comeBack(); home(S);
    assert.ok(S.print.hand === null && off(stands(), own) < 1e-9, `${chart}, home: ${off(stands(), own)}`);
    setChart('globe'); assert.ok(off(stands(), globe) < 1e-9);
  }
});

test('as the copies go in the picture comes in with them by and by, and where they stop it rests in sight; a hand has it where it holds it, and it comes in as that lets go', () => {
  // (a copy by the disc's rim goes in by half a unit in one picture, and took all of it along at a stroke. A walk by lot found it, Fri 25 Dec 2026)
  const over = (S) => S.parts.stage.sheetSeen().wall.over;
  for (const [sig, a] of [['3333', 4.9], ['*237', 0.7], ['2223', 4.9], ['442', 0.7]]) {
    const S = openSheet(sig, { tile: 0.97, fenced: true }), says = sig, by = sig === '442' ? [1, 0, 12 * Math.cos(a), 0, 1, 12 * Math.sin(a), 0, 0, 1] : mul(rot(a), mul(tx(5.5), rot(-a)));
    S.parts.openHand.put({ by }); S.frames(3);
    let was = far(S); const steps = [], look = () => { steps.push(was - far(S)); was = far(S); };
    for (let tile = 0.96; tile > 0.4; tile -= 0.018) { S.way(0, tile); S.frames(); look(); }
    let n = 0;
    while (S.frames() && n < 90) { n++; look(); }
    // (and it neither sets off at a stroke nor stops at one, though a whole turn of copies is gone at one)
    const most = Math.max(...steps), jerk = Math.max(...steps.slice(1).map((v, i) => Math.abs(v - steps[i])));
    assert.ok(most > 0.05 && most < (sig === '442' ? 0.4 : 0.25) && jerk < 0.1, `${says}: by ${most.toFixed(2)} in one picture, and by ${jerk.toFixed(2)} more than in the one before`);
    assert.ok(n < 60 && over(S) < 2e-3 && S.print.hand && !S.disc.moving(), `${says}: ${n} pictures, ${over(S)} beyond`);
    // (and what he holds meanwhile stays where he has it: until Fri 25 Dec 2026 it was taken from under the finger)
    const Q = openSheet(sig, { tile: 0.97, fenced: true }); Q.parts.openHand.put({ by }); Q.frames(3);
    Q.say('pointerdown', 1, A); Q.say('pointermove', 1, at(-50, 40)); Q.frames(20);
    const held = Q.under(at(-50, 40)), stood = far(Q);
    for (let tile = 0.96; tile > 0.5; tile -= 0.03) { Q.way(0, tile); Q.frames(); }
    assert.ok(Q.disc.hasHand() && over(Q) > 0.3 && Math.abs(far(Q) - stood) < 1e-6 && held.every(Number.isFinite), `${says}: ${over(Q)} beyond, under a hand`);
    assert.equal(Q.disc.moving(), false, `${says}: and it goes nowhere`);
    Q.say('pointerup', 1, at(-50, 40)); Q.frames(60);
    assert.ok(over(Q) < 2e-3 && !Q.disc.moving(), `${says}: ${over(Q)} beyond, let go of`);
  }
});

test('whatever throws in a hand’s call, the disc is the Pattern’s again, and the next hand finds all as it is', () => {
  const S = openSheet('3333', { tile: 0.4 }), { camera } = S.parts, { movePattern } = camera, was = S.disc.rect();
  S.say('pointerdown', 1, A, { pointerType: 'mouse' }); S.frames();
  camera.movePattern = () => { throw new Error('a fault of the page'); };
  S.say('pointermove', 1, at(-30, 20), { pointerType: 'mouse' });
  assert.throws(() => S.frames(), /a fault of the page/);
  camera.movePattern = movePattern; S.page.hand.inTick = false;
  assert.equal(S.disc.isElsewhere(), false); assert.deepEqual(S.disc.rect(), was);
  // (it rests there, or its lift would throw the picture as far as it may go)
  S.frames(15); S.say('pointerup', 1, at(-30, 20), { pointerType: 'mouse' }); S.frames(30);
  const held = S.under(A); drag(S, A, B, { pointerType: 'mouse' });
  assert.ok(apart(S.at(held), B) < 0.01);
});
