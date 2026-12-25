// input.js and input/. What the wheel and the trackpad do, and how the trail of a hand is
// read. How the picture then feels is in feel.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts } from '../charts.js';
import { trail } from '../input/trail.js';
import { ORIGIN, mul, placeOf, total } from '../math.js';
import { pacing } from '../timing.js';
import { decode, encode } from '../viewer/link.js';
import { close, dice, load, sampleFor, screens, stand, tick } from './kit.js';

// One notch of a mouse's wheel, away from the hand, as Chrome on a Mac tells of it.
const notch = { deltaY: -4.000244140625, wheelDeltaY: 120 };

test('a notch of a mouse zooms, whatever a browser makes of it, and two fingers slide', () => {
  const { eye, step, send } = stand(load('#k=*642&paused=1'));
  const after = (event) => {
    const { zoom, matrix } = eye.pose();
    step(60);
    send('wheel', { deltaX: 0, ...event });
    step(60);
    const now = eye.pose();
    return [Math.log(now.zoom / zoom), String(now.matrix) !== String(matrix)];
  };
  const one = after(notch)[0];
  close(one, 0.14, 'Chrome on a Mac', 1e-3);
  for (const [name, event, notches] of [
    ['a quick turn on a Mac', { deltaY: 40.0024, wheelDeltaY: -120 }, -1],
    ['Windows', { deltaY: -100, wheelDeltaY: 120 }, 1],
    ['Windows, magnified', { deltaY: 80, wheelDeltaY: -120 }, -1],
    ['a fine wheel', { deltaY: -12.5, wheelDeltaY: 15 }, 1 / 8],
    ['Firefox', { deltaMode: 1, deltaY: 3, wheelDeltaY: -120 }, -1],
    ['nine notches at once', { deltaY: -36.0022, wheelDeltaY: 1080 }, 3],
  ])
    close(after(event)[0], notches * one, name, 1e-3);
  // Fingers have three counts to a pixel, also where these make whole notches.
  for (const deltaY of [0.25, 1.5, 40, -80, 120, -400]) {
    const [zoomed, slid] = after({ deltaY, wheelDeltaY: Math.trunc(-3 * deltaY) });
    close(zoomed, 0, String(deltaY));
    assert.ok(slid, String(deltaY));
  }
});

test('with Shift a notch turns by 15 degrees, also where it comes sideways', () => {
  for (const event of [notch, { deltaX: -4.000244140625, wheelDeltaX: 120 }]) {
    const { eye, step, send } = stand(load('#k=*642&paused=1'));
    const { turned } = eye.view();
    send('wheel', { ...event, shiftKey: true });
    step(60);
    close(Math.abs(eye.view().turned - turned), Math.PI / 12, JSON.stringify(event), 1e-3);
  }
});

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
    send('wheel', notch);
    step(45);
    assert.ok(eye.pose().zoom > start.zoom, id);
    const zoomed = eye.pose();
    send('wheel', { deltaY: 20, shiftKey: true });
    step(45);
    close(eye.pose().zoom, zoomed.zoom);
    if (id === 'band') assert.deepEqual(eye.pose(), zoomed);
    else assert.notDeepEqual(eye.pose().matrix, zoomed.matrix, id);
    // Two fingers on a trackpad part and turn, as Safari tells of them, and then rest.
    const { turned } = eye.view();
    send('gesturestart', { scale: 1, rotation: 0 });
    for (let i = 1; i <= 10; i++) {
      step();
      send('gesturechange', { scale: 2 ** (i / 10), rotation: i });
    }
    step(20);
    send('gestureend', { scale: 2, rotation: 10 });
    step(45);
    close(eye.pose().zoom, 2 * zoomed.zoom);
    if (id !== 'band') close(eye.view().turned - turned, (-10 * Math.PI) / 180, id);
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
      return G.dist(ORIGIN, placeOf(mul(G.inverse(before), eye.pose().course)));
    }
    close(way(162, 2) / way(40.5, 0.5), 4, id, 0.02);
    close(way(2, 162) / way(0.5, 40.5), 4, id, 0.02);
  }
});

test('a card knows where a glide will end, and a new start forgets the turns', () => {
  const state = load('#k=*642&paused=1');
  const { eye, hand, step, send } = stand(state);
  send('wheel', { deltaY: -8.00048828125, wheelDeltaY: 240 });
  send('wheel', { deltaY: 260, wheelDeltaY: -780, shiftKey: true });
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

test('a press takes over from a pinch on a trackpad, and one whose end got lost is forgotten', () => {
  const mouse = { pointerId: 1, pointerType: 'mouse', button: 0 };
  const pressed = ({ send, step, eye }) => {
    const { matrix } = eye.pose();
    send('pointerdown', mouse);
    for (let i = 1; i <= 20; i++) {
      step();
      send('pointermove', { ...mouse, at: [10 * i, 0] });
    }
    step(5);
    send('pointerup', { ...mouse, at: [200, 0] });
    step(200);
    assert.notDeepEqual(eye.pose().matrix, matrix);
  };
  const zoomed = (send, step, eye) => {
    const { zoom } = eye.view();
    send('wheel', notch);
    step(200);
    assert.ok(eye.view().zoom > zoom);
  };
  for (const ends of [true, false]) {
    const page = stand(load('#k=*642&paused=1&print=quotient'));
    const { eye, step, send } = page;
    send('gesturestart', { scale: 1.02, rotation: 0 });
    step(2);
    send('gesturechange', { scale: 1.1, rotation: 0 });
    // Two fingers that press a trackpad are its second button.
    send('pointerdown', { ...mouse, button: 2 });
    send('pointerup', { ...mouse, button: 2 });
    if (ends) send('gestureend', { scale: 1.2, rotation: 0 });
    else pressed(page);
    step(300);
    zoomed(send, step, eye);
    send('gesturestart', { scale: 1, rotation: 0 });
    step(60);
    zoomed(send, step, eye);
    pressed(page);
  }
});

test('a scroll at the rim leaves the numbers of the view sound', () => {
  for (const id of ['disc', 'klein'])
    for (const deltaX of [-240, 240]) {
      const state = load(`#k=*642&chart=${id}&paused=1`);
      const { eye, step, send } = stand(state);
      const at = [eye.view().radius - 3, 0];
      for (let i = 0; i < 40; i++) {
        send('wheel', { at, deltaX: deltaX * Math.exp(-i / 14), deltaY: 0.01 });
        step();
      }
      const { matrix } = eye.pose();
      close(mul(state.scene.G.inverse(matrix), matrix), [1, 0, 0, 0, 1, 0, 0, 0, 1], id, 1e-6);
    }
});
