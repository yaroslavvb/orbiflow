// A hand on the picture, by the events that a browser gives.
import assert from 'node:assert/strict';
import test from 'node:test';
import { hand } from '../hand.js';

/** A canvas that nobody sees, and what the hand said about it. */
function glass({ catches = false } = {}) {
  const canvas = new EventTarget();
  Object.assign(canvas, { getBoundingClientRect: () => ({ left: 0, top: 0 }), setPointerCapture() {} });
  const said = [];
  const say = (name) => (...values) => said.push([name, ...values]); // prettier-ignore
  const touch = hand(canvas, { catches: () => catches, pressed: say('pressed'), tapped: say('tapped'), thrown: say('thrown'), zoomed: say('zoomed') });
  const send = (type, t, more) => {
    const event = Object.assign(new Event(type, { cancelable: true }), more);
    Object.defineProperty(event, 'timeStamp', { value: t });
    canvas.dispatchEvent(event);
    return event;
  };
  const point = (type, t, x, y, more = {}) => send('pointer' + type, t, { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y, ...more });
  /** One straight stroke, a report each 8 ms. */
  const stroke = (from, to, [x, y], [dx, dy], more) => {
    for (let t = from; t <= to; t += 8) point('move', t, x + (dx * (t - from)) / 1000, y + (dy * (t - from)) / 1000, more);
  };
  return { said, touch, send, point, stroke, names: () => said.map(([name]) => name) };
}

test('a tap may slip a bit, a finger more than a mouse', () => {
  for (const [pointerType, slip, names] of [['touch', 8, ['pressed', 'tapped']], ['touch', 14, ['pressed', 'thrown']], ['mouse', 8, ['pressed', 'thrown']]]) { // prettier-ignore
    const it = glass();
    it.point('down', 0, 100, 100, { pointerType });
    it.point('move', 20, 100 + slip, 100, { pointerType });
    it.point('up', 200, 100 + slip, 100, { pointerType });
    assert.deepEqual(it.names(), names, `${pointerType} ${slip}`);
  }
});

test('a hand that moves on throws with its speed, and one that rests or creeps does not', () => {
  const go = (speed, waits = 0) => {
    const it = glass();
    it.point('down', 0, 100, 100);
    it.stroke(8, 120, [100, 100], [speed, 0]);
    it.point('up', 122 + waits, 100 + 0.112 * speed, 100);
    return it.said.at(-1);
  };
  const [name, velocity] = go(1500);
  assert.equal(name, 'thrown');
  assert.ok(Math.abs(velocity[0] - 1500) < 60 && Math.abs(velocity[1]) < 1, velocity);
  assert.equal(go(1500, 80)[1], null); // it stood still before it let go
  assert.equal(go(90)[1] ?? null, null);
});

test('two fingers that part after a pinch throw nothing', () => {
  const it = glass();
  it.point('down', 0, 100, 100);
  it.point('down', 4, 200, 100, { pointerId: 2 });
  for (let t = 10; t <= 100; t += 10) {
    it.point('move', t, 100 - t, 100);
    it.point('move', t, 200 + t, 100, { pointerId: 2 });
  }
  it.point('up', 104, 0, 100);
  it.point('move', 110, 320, 100, { pointerId: 2 });
  it.point('up', 116, 330, 100, { pointerId: 2 });
  const zoom = it.said.filter(([name]) => name === 'zoomed').reduce((all, [, by]) => all * by, 1);
  assert.ok(Math.abs(zoom - 3) < 0.01, zoom);
  assert.equal(it.said.at(-1)[1], null);
  assert.ok(!it.names().includes('tapped'));
});

test('a pen has the picture for itself', () => {
  const it = glass();
  it.point('down', 0, 400, 400); // the palm comes first
  it.point('down', 10, 100, 100, { pointerId: 2, pointerType: 'pen' });
  it.point('down', 20, 420, 420, { pointerId: 3 });
  it.stroke(24, 100, [100, 100], [1000, 0], { pointerId: 2, pointerType: 'pen' });
  const { from, to } = it.touch.step(100);
  assert.ok(from[1] === 100 && to[1] === 100, `${from} ${to}`);
});

test('a press on what was thrown catches it, and a hand that only presses elsewhere takes nothing', () => {
  for (const catches of [true, false]) {
    const it = glass({ catches });
    it.point('down', 0, 100, 100);
    assert.equal(!!it.touch.step(8), catches);
    it.point('up', 60, 100, 100);
    assert.deepEqual(it.names(), catches ? ['pressed', 'thrown', 'tapped'] : ['pressed', 'tapped']);
  }
});

test('two fingers on a trackpad slide the pattern, and a wheel or a pinch sizes it where the pointer is', () => {
  const it = glass();
  const pad = { deltaMode: 0, deltaX: 12, deltaY: 0, wheelDeltaX: -36, wheelDeltaY: 0, clientX: 50, clientY: 60 };
  for (let t = 100; t < 200; t += 16) it.send('wheel', t, pad);
  assert.ok(it.touch.step(200).by[0] < 0);
  it.send('wheel', 900, { deltaMode: 0, deltaX: 0, deltaY: -100, wheelDeltaX: 0, wheelDeltaY: 120, clientX: 50, clientY: 60 });
  const [name, by, at] = it.said.at(-1);
  assert.equal(name, 'zoomed');
  assert.ok(by > 1.05);
  assert.deepEqual(at, [50, 60]);
  // Safari has events of its own for two fingers on a trackpad.
  it.send('gesturestart', 2000, { scale: 1, clientX: 5, clientY: 6 });
  it.send('gesturechange', 2016, { scale: 1.5, clientX: 5, clientY: 6 });
  assert.deepEqual(it.said.at(-1), ['zoomed', 1.5, [5, 6]]);
});

test('no press leaves a click behind for what comes to lie under the finger', () => {
  assert.ok(glass().send('touchstart', 0, {}).defaultPrevented);
});
