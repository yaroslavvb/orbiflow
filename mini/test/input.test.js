// input.js and input/. How the hand moves the picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts } from '../charts.js';
import { contacts } from '../input/contacts.js';
import { trail } from '../input/trail.js';
import { apply, mul, total } from '../math.js';
import { pacing } from '../timing.js';
import { decode, encode } from '../viewer/link.js';
import { close, dice, load, sampleFor, screens, stand, tick } from './kit.js';

test('wheel and trackpad actions stay distinct across all projections', () => {
  for (const chart of charts) {
    const { id } = chart;
    const { eye, step, send } = stand(load(`#k=${sampleFor(chart)}&chart=${id}&paused=1`));
    const start = eye.pose();
    send('wheel', { deltaX: 12, deltaY: 3 });
    step(1);
    assert.notDeepEqual(eye.pose(), start, id);
    close(eye.pose().zoom, start.zoom);
    step(10);
    send('wheel', { deltaY: -120 });
    step(45);
    assert.ok(eye.pose().zoom > start.zoom, id);
    const zoomed = eye.pose();
    send('wheel', { deltaY: 20, shiftKey: true });
    step(45);
    close(eye.pose().zoom, zoomed.zoom);
    if (id === 'band') assert.deepEqual(eye.pose(), zoomed);
    else assert.notDeepEqual(eye.pose().matrix, zoomed.matrix, id);
    send('gesturestart', { scale: 1, rotation: 0 });
    send('gesturechange', { scale: 1.5, rotation: 5 });
    send('gesturechange', { scale: 2, rotation: 10 });
    send('gestureend');
    step(45);
    close(eye.pose().zoom, 2 * zoomed.zoom);
  }
});

test('a scroll twice as long goes twice as far, in every chart', () => {
  for (const chart of charts) {
    const { id, kind, pans } = chart;
    if (pans) continue;
    // How far one scroll of so many pixels takes the middle of the view. The course is
    // that of the hand alone, over all walls.
    function way(deltaX, deltaY) {
      const state = load(`#k=${sampleFor(chart)}&chart=${id}&paused=1`);
      const { eye, step, send } = stand(state);
      const { G } = state.scene;
      const before = eye.pose().course;
      send('wheel', { deltaX, deltaY });
      step(8);
      return G.dist(G.origin, apply(mul(G.inverse(before), eye.pose().course), G.origin));
    }
    close(way(162, 2) / way(40.5, 0.5), 4, id, 0.02);
    close(way(2, 162) / way(0.5, 40.5), 4, id, 0.02);
  }
});

test('a card knows where a glide will end, and a new start forgets the turns', () => {
  const state = load('#k=*642&paused=1');
  const { eye, hand, step, send } = stand(state);
  send('wheel', { deltaY: -240 });
  send('wheel', { deltaY: 260, shiftKey: true });
  hand.turnBy(0.25);
  const { zoom, turned } = hand.goal();
  assert.ok(zoom > 1.2 && Math.abs(turned) > 0.5);
  step(3);
  assert.ok(eye.view().zoom < zoom);
  close([hand.goal().zoom, hand.goal().turned], [zoom, turned]);
  step(200);
  close([eye.view().zoom, eye.view().turned], [zoom, turned]);
  hand.zoomTo(1e6);
  assert.equal(hand.goal().zoom, 128);
  hand.stop();
  eye.reset();
  assert.deepEqual(hand.goal(), { zoom: 1, turned: 0 });
});

test('a point stays under the finger that drags it, in every chart', () => {
  const { width, height } = screens[0];
  for (const chart of charts) {
    const { id } = chart;
    const state = load(`#k=${sampleFor(chart)}&chart=${id}&paused=1`);
    // Without walls the pose stays in one tile.
    state.scene = { ...state.scene, walls: [] };
    const { eye, step, send } = stand(state);
    const finger = (type, at) => send('pointer' + type, { pointerId: 1, button: 0, at });
    function under([x, y]) {
      const { matrix, center, radius } = eye.view();
      const z = [(width / 2 + x - center[0]) / radius, (center[1] - height / 2 - y) / radius];
      return apply(matrix, state.chart.toModel(z));
    }
    // Near the middle, then near the rim.
    for (const x of [-60, -0.85 * eye.view().radius]) {
      const held = under([x, 40]);
      finger('down', [x, 40]);
      for (let i = 1; i <= 10; i++) {
        step();
        finger('move', [x + 14 * i, 40 - 9 * i]);
      }
      step(20);
      close(under([x + 140, -50]), held, id, 1e-6);
      finger('up', [x + 140, -50]);
      step(60);
    }
  }
});

test('wheel zoom settles at the pointer on all screens, even when paused', () => {
  const state = load('#k=*642&paused=1');
  for (const screen of screens) {
    const { eye, step, send } = stand(state, screen);
    const { width, height } = screen;
    const { radius, center } = eye.view();
    const at = [-0.06 * width, -0.01 * height];
    send('wheel', { at, ctrlKey: true, deltaY: -100 * Math.log(2) });
    step();
    assert.ok(eye.view().radius > radius && eye.view().radius < radius * 2);
    step(60);
    close(eye.view().radius, 2 * radius);
    close(eye.view().center, [center[0] - at[0], center[1] - at[1]]);
  }
});

test('a diagonal fling at either end of a narrow band keeps a restorable pose', () => {
  for (const side of [-1, 1]) {
    const state = load('#k=*642&chart=band&paused=1');
    const { eye, step, send } = stand(state, screens[3]);
    const { radius } = eye.view();
    eye.reset({ zoom: 0.18 });
    const finger = (type, i) =>
      send('pointer' + type, { pointerId: 1, button: 0, at: [side * (0.9 * radius - 45 * i), i] });
    finger('down', 0);
    for (let i = 1; i <= 4; i++) {
      step();
      finger('move', i);
    }
    finger('up', 4);
    step(3);
    const moving = eye.pose();
    for (let i = 0; i < 45; ++i) {
      step();
      assert.ok(decode(encode(state, eye.pose())).pose);
    }
    assert.notDeepEqual(eye.pose().matrix, moving.matrix);
  }
});

test('a hand that is heard unevenly moves the picture evenly', () => {
  // WebKit begins its frames up to 4 ms after the refresh.
  for (const late of [0, 4])
    for (const rate of [30, 60, 75, 90, 120, 125]) {
      const path = trail();
      const pacer = pacing();
      const random = dice(rate);
      const steps = [];
      let heard = 0;
      path.start(0, [0]);
      for (let k = 1; k < 400; k++) {
        const now = (k * 1000) / 60 + late * random();
        const { at } = pacer.step(now);
        for (let t; (t = ((heard + 1) * 1000) / rate + random()) <= now; heard++) path.add(t, [0.6 * t]);
        const [[a], [b]] = path.read(at);
        steps.push(b - a);
      }
      const off = steps.slice(20).map((x) => (x - 10) ** 2);
      const rms = Math.sqrt(total(off) / off.length);
      assert.ok(rms < (late ? 0.6 : 0.1), `${rate} events a second, up to ${late} ms late: off by ${rms} px`);
      path.read();
      assert.deepEqual(...path.read());
    }
});

test('a hand that is seldom heard is followed at most 50 ms behind', () => {
  // It moves a pixel a millisecond.
  for (const gap of [40, 62, 125]) {
    const path = trail();
    path.start(0, [0]);
    for (let now = 0; now < 2000; now += tick) {
      const heard = now - (now % gap);
      if (path.marks().at(-1).t < heard) path.add(heard, [heard]);
      const [, [place]] = path.read(now);
      assert.ok(place >= Math.min(heard, now - 51), `${now - place} px behind at ${now}, every ${gap} ms`);
    }
  }
});

// Fingers on a canvas, as [time, type, ...[id, x, y]], and what a picture at
// every 60th of a second makes of them.
function touch(events, until = 900) {
  const heard = {};
  const canvas = {
    addEventListener: (type, f) => (heard[type] = f),
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  const moves = [];
  let move;
  const hand = contacts(canvas, (m) => (move = m));
  for (let now = 1000 / 60; now < until; now += 1000 / 60) {
    while (events[0]?.[0] <= now) {
      const [timeStamp, type, pointerId, clientX, clientY] = events.shift();
      heard['pointer' + type]({ type: 'pointer' + type, timeStamp, pointerId, clientX, clientY, button: 0 });
    }
    move = { from: [0, 0], to: [0, 0], scale: 1, angle: 0 };
    hand.step(now, 1 / 60);
    moves.push({ ...move, now, way: move.to[0] - move.from[0] });
  }
  return moves;
}
const sweep = (rate, last, place) =>
  Array.from({ length: Math.floor((last * rate) / 1000) }, (_, i) => place(((i + 0.7) * 1000) / rate));

test('a picture goes on from the hand into the glide without a leap, at one pixel a millisecond', () => {
  const drag = (rate, wait = 0) => [
    [0, 'down', 1, 100, 100],
    ...sweep(rate, 200, (t) => [t, 'move', 1, 100 + t, 100]),
    [200, 'move', 1, 300, 100],
    [200 + wait, 'up', 1, 300, 100],
  ];
  for (const rate of [60, 120, 240]) {
    const steps = touch(drag(rate)).filter(({ now }) => now > 100 && now < 300);
    for (const { way, now } of steps)
      assert.ok(way > 11 && way < 20, `${rate} a second: ${way} px at ${now}`);
  }
  // A throw goes on for about as far as it would get in half a second.
  const far = total(touch(drag(120), 5000).map(({ way }) => way));
  assert.ok(far > 700 && far < 800, `${far} px`);
  // A hand that rests before it lifts lets go of a still picture.
  assert.ok(touch(drag(120, 90)).every(({ now, way }) => now < 320 || !way));
  // One that only stops for a moment is followed as closely as before.
  const go = (t) => Math.min(t, 150) + Math.max(0, t - 190);
  let x = 0;
  const pause = touch([
    [0, 'down', 1, 100, 100],
    ...sweep(120, 500, (t) => [t, 'move', 1, 100 + go(t), 100]).filter(([t]) => t < 150 || t > 190),
  ]);
  for (const { way, now } of pause) {
    x += way;
    if (now > 210 && now < 480) assert.ok(go(now) - x < 16, `${go(now) - x} px behind at ${now}`);
  }
  // Whoever asks for less motion gets the way of the finger, and no glide.
  globalThis.matchMedia = () => ({ matches: true });
  const whole = total(touch(drag(120)).map(({ way }) => way));
  delete globalThis.matchMedia;
  assert.ok(Math.abs(whole - 200) < 1e-9);
});

test('two fingers side by side neither zoom nor turn, though one is heard before the other', () => {
  // The second one lifts on the way, and nothing of the way is lost.
  const both = (t) => [1, 2].map((id) => [t, 'move', id, 100 * id + 0.5 * t, 300]);
  const events = [
    [0, 'down', 1, 100, 300],
    [0, 'down', 2, 200, 300],
    ...sweep(120, 300, both).flat(),
    [300, 'move', 1, 250, 300],
    [300, 'up', 2, 350, 300],
    ...sweep(120, 100, (t) => [300 + t, 'move', 1, 250 + 0.5 * t, 300]),
    [400, 'move', 1, 300, 300],
  ];
  const moves = touch(events);
  for (const { scale, angle, now, way } of moves) {
    assert.ok(Math.abs(scale - 1) < 1e-9 && Math.abs(angle) < 1e-9);
    if (now > 100 && now < 380) assert.ok(way > 6 && way < 11, `${way} px at ${now}`);
  }
  assert.ok(Math.abs(total(moves.map(({ way }) => way)) - 200) < 1e-9);
});
