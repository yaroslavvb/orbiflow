import test from 'node:test';
import assert from 'node:assert/strict';

// A browser's frame clock, by hand: callbacks wait until frame(t) is called.
let waiting = [], nextId = 1;
globalThis.requestAnimationFrame = (cb) => { const id = nextId++; waiting.push({ id, cb }); return id; };
globalThis.cancelAnimationFrame = (id) => { waiting = waiting.filter((w) => w.id !== id); };
const frame = (t) => { const list = waiting; waiting = []; for (const w of list) w.cb(t); };
// (A task: a timer, and then one whole turn of the loop. The frame's task is posted as a message, and a message
//  posted before a timer is delivered after it when the machine is busy: with the timer alone this file failed
//  about one run in three on a loaded machine, 11 Dec 2026.)
const task = () => new Promise((r) => setTimeout(() => setImmediate(() => setTimeout(r, 0)), 5));

const { begunWith, requestFrame, requestBeat, cancelFrame, setFramesAhead, framesAhead, onHandover, onClock, restedFor, isFrameHandoverPending } = await import('../src/ahead.js');

test('a frame asked for through requestFrame is drawn in a task after the browser\'s frame, with that frame\'s time', async () => {
  assert.equal(framesAhead(), true);
  const seen = [], handed = [];
  onHandover((t, took) => handed.push([t, took >= 0 && took < 1000]));
  const id = requestFrame((t) => { seen.push(['a', t]); requestFrame((t2) => seen.push(['a2', t2])); });
  requestFrame((t) => seen.push(['b', t]));
  assert.ok(id < 0);
  const t1 = performance.now();
  frame(t1);
  assert.deepEqual(seen, [], 'nothing is drawn inside the frame');
  await task();
  assert.deepEqual(seen, [['a', t1], ['b', t1]], 'both loops, in the order they asked, in one task');
  assert.deepEqual(handed, [[t1, true]], 'the frame is reported once, before the drawing');
  const t2 = performance.now();
  frame(t2);
  await task();
  assert.deepEqual(seen[2], ['a2', t2]);
  assert.equal(handed.length, 2);
  onHandover(null);
});

test('a frame asked for can be taken back, before the browser\'s frame and after it', async () => {
  const seen = [];
  const a = requestFrame(() => seen.push('a'));
  cancelFrame(a);
  assert.equal(waiting.length, 0, 'taken back from the browser too');
  const b = requestFrame(() => seen.push('b'));
  const c = requestFrame(() => seen.push('c'));
  frame(2000);
  cancelFrame(b);                       // (already on its way to the task)
  await task();
  assert.deepEqual(seen, ['c']);
  cancelFrame(c);                       // (already run: nothing to do)
  cancelFrame(0);
  const n = requestAnimationFrame(() => seen.push('native'));
  cancelFrame(n);                       // (a plain id is passed on)
  frame(2016.7);
  await task();
  assert.deepEqual(seen, ['c']);
});

test('one loop that throws does not take the other with it', async () => {
  const seen = [], errors = [];
  const before = globalThis.reportError;
  globalThis.reportError = (e) => errors.push(e.message);
  requestFrame(() => { throw new Error('first loop broke'); });
  requestFrame(() => seen.push('second'));
  frame(3000);
  await task();
  globalThis.reportError = before;
  assert.deepEqual(seen, ['second']);
  assert.deepEqual(errors, ['first loop broke']);
});

test('setFramesAhead(false): the callback runs inside the browser\'s frame, as with requestAnimationFrame', async () => {
  setFramesAhead(false);
  assert.equal(framesAhead(), false);
  const seen = [];
  const id = requestFrame((t) => seen.push(t));
  assert.ok(id > 0);
  frame(4000);
  assert.deepEqual(seen, [4000]);
  const id2 = requestFrame((t) => seen.push(t));
  cancelFrame(id2);
  frame(4016.7);
  assert.deepEqual(seen, [4000]);
  setFramesAhead(true);
  // a frame asked for while it was off is still drawn inside; the next one is drawn ahead
  const order = [];
  requestFrame(() => order.push('ahead'));
  frame(4033.4);
  order.push('frame over');
  await task();
  assert.deepEqual(order, ['frame over', 'ahead']);
});

test('onClock is told of every frame the browser called a loop for, once, drawn ahead or inside the call', async () => {
  const told = [];
  onClock((t) => told.push(t));
  requestFrame(() => {});
  requestFrame(() => {});
  frame(5000);
  assert.deepEqual(told, [5000], 'two loops in one frame are one beat, told inside the frame');
  await task();
  setFramesAhead(false);
  const seen = [];
  requestFrame((t) => seen.push(t));
  frame(5016.7);
  setFramesAhead(true);
  assert.deepEqual(told, [5000, 5016.7]);
  assert.deepEqual(seen, [5016.7], 'and the loop is called as before');
  onClock(null);
  requestFrame(() => {});
  frame(5033.4);
  await task();
  assert.deepEqual(told, [5000, 5016.7], 'nobody is told once the listener is gone');
});

test('requestBeat: a loop that looks on is called inside the browser\'s frame, and the clock is told of every beat of it', () => {
  // (the hand's turn in Zip it up, drawn by the stage there: until Sat 12 Dec 2026 the meter heard of its pictures alone, every
  // second beat of a 120 Hz screen, and took an on-time one after a late one for the refresh before)
  let id = 0;
  const told = [], seen = [], on = (t) => { seen.push(t); id = requestBeat(on); };
  onClock((t) => told.push(t));
  id = requestBeat(on);
  assert.ok(id > 0, 'the browser\'s own id, which cancelFrame takes back');
  frame(7000); frame(7008.3); frame(7016.7);
  assert.deepEqual(seen, [7000, 7008.3, 7016.7], 'inside the frame, with its time');
  assert.deepEqual(told, seen);
  onClock(null);
  frame(7025);
  assert.deepEqual([seen.length, told.length], [4, 3], 'with nobody to tell, the loop goes on');
  cancelFrame(id);
  assert.equal(waiting.length, 0);
});

test('a loop that looks on waits for its frame as the others do: it ends a rest, and the page is at rest when it stops', async (t) => {
  // (Zip it up with a hand on it, until Wed 23 Dec 2026: the flick after a drag was told a rest as long as the drag, and the
  // first touch after a rest was told none. Drawn inside the call, no loop was told any)
  let now = 9000;
  t.mock.method(performance, 'now', () => now);
  const told = [], beat = async () => { now += 16; frame(now); await task(); };
  onClock((at, rested) => told.push(rested));
  t.after(() => { onClock(null); setFramesAhead(true); });
  for (const ahead of [true, false]) {
    setFramesAhead(ahead);
    requestFrame(() => {});
    await beat();
    told.length = 0;
    now += 700;                                               // nothing moves
    let id = requestBeat(function look() { id = requestBeat(look); });
    for (let i = 0; i < 20; i++) await beat();                // a hand's drag, drawn by another
    requestFrame(() => {});                                   // the flick after it, drawn by the loop itself
    cancelFrame(id);
    await beat();
    now += 300;
    id = requestBeat(() => {});
    now += 5;
    cancelFrame(id);                                          // asked for and taken back: the rest goes on
    now += 200;
    requestFrame(() => {});
    await beat();
    assert.deepEqual(told, [700, ...Array(20).fill(0), 500], ahead ? 'drawn ahead' : 'drawn inside the call');
  }
});

test('scheduler.postTask user-blocking priority and trusted discrete input rescue flush queued frames', async () => {
  const prevScheduler = globalThis.scheduler;
  const prevWindow = globalThis.window;
  const listeners = new Map();
  const postTasks = [];
  globalThis.scheduler = {
    postTask(fn, opts) {
      postTasks.push({ fn, opts });
      return Promise.resolve();
    },
  };
  globalThis.window = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
  };
  try {
    const seen = [];
    requestFrame((t) => seen.push(['first', t]));
    frame(6000);
    assert.equal(postTasks.length, 1);
    assert.equal(postTasks[0].opts.priority, 'user-blocking');
    assert.deepEqual(seen, [], 'deferred task has not flushed yet');

    // Untrusted synthetic event must NOT prematurely flush the draw-ahead queue.
    for (const fn of listeners.get('pointerdown') || []) fn({ isTrusted: false });
    assert.deepEqual(seen, [], 'untrusted event does not flush');

    // Trusted discrete input (e.g. MouseDown/PointerDown arriving post-commit before Chromium pauses tasks) rescues immediately.
    for (const fn of listeners.get('pointerdown') || []) fn({ isTrusted: true });
    assert.deepEqual(seen, [['first', 6000]], 'trusted pointerdown flushes queued frame before DeferRendererTasksAfterInput');

    // When the deferred postTask later runs, queue is already empty so callback runs strictly once.
    postTasks[0].fn();
    assert.deepEqual(seen, [['first', 6000]], 'deferred task after rescue is a no-op');

    // Trusted wheel input arriving post-commit also flushes queued draw-ahead work before input task deferral.
    requestFrame((t) => seen.push(['wheel', t]));
    assert.equal(isFrameHandoverPending(), false);
    frame(6016.7);
    assert.equal(isFrameHandoverPending(), true);
    assert.equal(seen.length, 1);
    for (const fn of listeners.get('wheel') || []) fn({ isTrusted: true });
    assert.equal(isFrameHandoverPending(), false);
    assert.deepEqual(seen, [['first', 6000], ['wheel', 6016.7]], 'trusted wheel flushes queued frame');

    // createFrameEndClock in vsync.js also includes 'wheel' in rescueTypes so DeferRendererTasksAfterInput cannot starve it.
    const { createFrameEndClock } = await import('../src/vsync.js');
    const endedCalls = [];
    const clock = createFrameEndClock((n) => endedCalls.push(n));
    clock.arm(42);
    for (const fn of listeners.get('wheel') || []) fn({ isTrusted: true });
    assert.deepEqual(endedCalls, [42], 'trusted wheel flushes createFrameEndClock before DeferRendererTasksAfterInput');
    clock.close();
  } finally {
    if (prevScheduler === undefined) delete globalThis.scheduler; else globalThis.scheduler = prevScheduler;
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
  }
});

test('onClock is told how long no loop had waited for a frame: a rest is told from a page that is stuck', async () => {
  // (the Unfold rests 0.9 s between two tiles, and until Sat 12 Dec 2026 the meter called each rest a skip of 55 refreshes)
  const told = [];
  onClock((t, rested) => told.push([t, rested]));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  requestFrame(() => {});
  const began = performance.now();
  frame(6000);
  await task();
  await wait(60);                        // nobody waits for a frame: the page rests
  assert.ok(restedFor() >= 55, `${restedFor()} ms of rest so far`);
  const slept = performance.now() - began;   // (what that came to: a busy machine makes more of 60 ms)
  requestFrame(() => { requestFrame(() => {}); });
  await wait(60);                        // the browser is slow to call it, and that is no rest
  assert.equal(restedFor(), 0);
  frame(6130);
  await task();
  await wait(60);                        // the loop asked again at once: the page waits all the while
  frame(6200);
  await task();
  assert.deepEqual(told.map(([t]) => t), [6000, 6130, 6200]);
  assert.ok(told[1][1] >= 55 && told[1][1] < slept + 30, `${told[1][1]} ms of rest before the second, of the ${slept} slept: the browser's own 60 ms are not in it`);
  assert.equal(told[2][1], 0);
  // a frame asked for and taken back is a rest from then on
  const id = requestFrame(() => {});
  cancelFrame(id);
  await wait(60);
  requestFrame(() => {});
  frame(6300);
  await task();
  assert.ok(told[3][1] >= 55, `${told[3][1]} ms`);
  onClock(null);
});

test('the page began with a frame when its first loop did, whatever that one took: no other loop of it began late for that', async (t) => {
  // (at the first press of the Surface's tab on a phone the Swirls' own loop stood 26 ms for its card, and the page's, which came after it, told of a machine that was busy with other things: 16 of 877 episodes of a test, Sat 2 Jan 2027)
  let now = 5000;
  t.mock.method(performance, 'now', () => now);
  const late = [], asks = (ms) => requestFrame((at) => { late.push(begunWith(at) - at); now += ms; });
  asks(26); asks(3); asks(0);
  frame(5000); now += 4; await task();
  assert.deepEqual(late, [4, 4, 4], 'each of them goes by the first');
  asks(0); now = 5040; frame(5033); now += 2; await task();
  assert.equal(late[3], 9, 'and by that of its own frame');
  assert.equal(begunWith(6000), now, 'a frame that they are not at begins now');
});
