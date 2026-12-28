// input.js and input/. What the wheel and the trackpad do, and how the trail of a hand is
// read. How the picture then feels is in feel.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { charts } from '../charts.js';
import { trail } from '../input/trail.js';
import { ORIGIN, mul, near, placeOf, total } from '../math.js';
import { pacing } from '../timing.js';
import { decode, encode } from '../viewer/link.js';
import { close, dice, load, sampleFor, screens, stand, tick } from './kit.js';

// One notch of a mouse's wheel, away from the hand, as Chrome on a Mac tells of it.
const notch = { deltaY: -4.000244140625, wheelDeltaY: 120 };
// A step of two fingers down a trackpad, on a page that is magnified so many times.
const finger = (pixels, magnified = 1) => ({
  deltaY: pixels / magnified,
  wheelDeltaY: Math.trunc(-3 * pixels),
});
const slide = [1, 3, 8, 15, 22, 30, 40, 36, 24, 12, 5, 2];

// What some events do, each so many ms after the one before.
function deed(events, { gap = 16, more = {} } = {}) {
  const { eye, step, send } = stand(load('#k=*642&paused=1'));
  const [start, { turned }] = [eye.pose(), eye.view()];
  const zooms = [];
  let time = 0;
  const all = events.map((event) => ({ ...event, ...more }));
  for (let picture = 0; picture < 60 + (all.length * gap * 60) / 1000; picture++) {
    while (all.length && time <= (picture * 1000) / 60) {
      send('wheel', all.shift());
      time += gap;
    }
    step();
    zooms.push(Math.log(eye.pose().zoom / start.zoom));
  }
  const { matrix } = eye.pose();
  return {
    zoom: zooms.at(-1),
    zooms,
    moved: !near(matrix, start.matrix, 1e-9),
    turned: eye.view().turned - turned,
  };
}

test('a notch of a mouse zooms by 15 %, as Chrome, Firefox and Windows tell of it', () => {
  for (const [name, event, notches] of [
    ['a Mac', notch, 1],
    ['a Mac, the page at 110 %', { deltaY: 3.6365, wheelDeltaY: -109 }, -109 / 120],
    ['a quick one there', { deltaY: 40.0024, wheelDeltaY: -120 }, -1],
    ['a spin', { deltaY: 413.79, wheelDeltaY: -1200 }, -3],
    ['Windows', { deltaY: -100, wheelDeltaY: 120 }, 1],
    ['Windows, the page at 125 %', { deltaY: 80, wheelDeltaY: -96 }, -96 / 120],
    ['a fine wheel', { deltaY: -12.5, wheelDeltaY: 15 }, 1 / 8],
    ['Firefox', { deltaMode: 1, deltaY: 3, wheelDeltaY: -120 }, -1],
  ])
    close(deed([event]).zoom, 0.14 * notches, name, 1e-4);
  // As in the full app fingers that go down or to the right turn the picture clockwise.
  for (const event of [notch, { deltaX: -4.000244140625, wheelDeltaX: 120 }])
    close(deed([event], { more: { shiftKey: true } }).turned, -Math.PI / 12, 'with Shift');
  close(deed([{ deltaY: -52 }], { more: { shiftKey: true } }).turned, -Math.PI / 10, 'with Shift');
});

test('notches that come one by one make an even zoom', () => {
  const steps = deed(Array(14).fill(notch), { gap: 80 }).zooms.map((z, i, all) => z - (all[i - 1] ?? 0));
  const steady = steps.slice(24, 60);
  assert.ok(Math.min(...steady) > 0.8 * Math.max(...steady), steady.map((x) => x.toFixed(3)).join(' '));
});

test('two fingers slide, also on a page that is magnified', () => {
  for (const magnified of [1, 1.05, 1.1, 1.2, 1.25, 1.4, 2, 3, 4])
    for (const way of [1, -1]) {
      const { zoom, moved, turned } = deed(slide.map((pixels) => finger(way * pixels, magnified)));
      assert.deepEqual([zoom, moved, turned], [0, true, 0], magnified + ' times');
    }
  for (const pixels of [0.25, 1.5, 40, -80, 120, -400]) close(deed([finger(pixels)]).zoom, 0, String(pixels));
});

test('a key that comes down while a slide runs out is not about it, and a pinch is', () => {
  const coast = [18, 14, 11, 8, 6, 4, 3, 2, 1];
  for (const key of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
    const { zoom, turned } = deed([
      ...slide.map((p) => finger(p)),
      ...coast.map((p) => ({ ...finger(p), [key]: true })),
    ]);
    assert.deepEqual([zoom, turned], [0, 0], key);
  }
  const pinch = { deltaY: -2.5, wheelDeltaY: 120, ctrlKey: true };
  close(deed([...slide.map((p) => finger(p)), ...Array(8).fill(pinch)]).zoom, 0.2, 'a pinch');
});

// Where a hand is on the picture. The middle of a ring is a hole, and a rosette goes round its own.
function middleOf({ id, along, middle = [0, along && id === 'plane' ? 0.5 : 0] }, eye) {
  const { radius } = eye.view();
  return [middle[0] * radius, -middle[1] * radius];
}

test('wheel and trackpad actions stay distinct across all projections', () => {
  for (const chart of charts) {
    const { id } = chart;
    const { eye, step, send } = stand(load(`#k=${sampleFor(chart)}&chart=${id}&paused=1`));
    const start = eye.pose();
    send('wheel', { deltaX: 12, deltaY: 3, at: middleOf(chart, eye) });
    step(1);
    assert.notDeepEqual(eye.pose(), start, id);
    close(eye.pose().zoom, start.zoom);
    step(10);
    send('wheel', notch);
    step(90);
    assert.ok(eye.pose().zoom > start.zoom, id);
    const zoomed = eye.pose();
    send('wheel', { deltaY: 20, shiftKey: true });
    step(45);
    close(eye.pose().zoom, zoomed.zoom);
    if (chart.level) assert.deepEqual(eye.pose(), zoomed);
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
    if (!chart.level) close(eye.view().turned - turned, (-10 * Math.PI) / 180, id);
  }
});

test('a scroll twice as long goes twice as far, in every chart', () => {
  for (const chart of charts) {
    const { id, kind, pans, along } = chart;
    if (pans || (along && kind === 'rosette')) continue;
    // How far one scroll of so many pixels takes the middle of the view. The course is
    // that of the hand alone, over all walls.
    function way(deltaX, deltaY) {
      const state = load(`#k=${sampleFor(chart)}&chart=${id}&paused=1`);
      const { eye, step, send } = stand(state);
      const { G } = state.scene;
      const before = eye.pose().course;
      send('wheel', { deltaX, deltaY, at: middleOf(chart, eye) });
      step(8);
      return G.dist(ORIGIN, placeOf(mul(G.inverse(before), eye.pose().course)));
    }
    close(way(162, 2) / way(40.5, 0.5), 4, id, 0.02);
    if (kind !== 'strip') close(way(2, 162) / way(0.5, 40.5), 4, id, 0.02);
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
