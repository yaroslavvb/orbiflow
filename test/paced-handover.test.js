import test from 'node:test';
import assert from 'node:assert/strict';
import { requestFrame, cancelFrame, onClock, onHandover } from '../src/ahead.js';
import { createFrameLoop, attachFastStepUpPacer } from '../src/loop.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';

// Control browser refreshes and post-commit tasks independently. A task may
// still be waiting when the browser takes the next list of rAF callbacks.
function browser(t) {
  let now = 0, id = 0;
  const frames = new Map(), tasks = [];
  const set = (name, value) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  };
  set('requestAnimationFrame', cb => { frames.set(++id, cb); return id; });
  set('cancelAnimationFrame', id => frames.delete(id));
  set('scheduler', { postTask(fn) { tasks.push(fn); return Promise.resolve(); } });
  set('performance', { now: () => now });
  t.after(() => { onClock(null); onHandover(null); });
  return {
    beat(ts, lag = 0) {
      now = ts + lag;
      for (const [id, cb] of [...frames]) if (frames.delete(id)) cb(ts);
    },
    advance(ms) { now += ms; },
    drain() { while (tasks.length) tasks.shift()(); },
    frames, tasks,
  };
}

test('handover distinguishes a late callback from a delayed task, including a reserved refresh', t => {
  const b = browser(t), times = [];
  const loop = createFrameLoop({
    onHandoverEvent: (ts, total, lag) => times.push([ts, total, lag]),
    pacer: { div: () => 2 },
    beforeFrame(ts) {
      if (ts === 108) b.advance(3);
      return { run: true, keepGoing: ts < 116 };
    },
  });
  loop.request('wheel');
  b.beat(100, 4);
  b.advance(1);
  b.drain();
  b.beat(108);
  b.beat(116, 2); // rescues the delayed 108 task before scheduling the new one
  b.advance(1);
  b.drain();
  loop.close();
  assert.deepEqual(times, [[100, 5, 4], [108, 10, 0], [116, 6, 2]]);
});

test('fast wheel on a 120 Hz screen keeps its 60 draw beats when a paced task stalls every half second', t => {
  const b = browser(t);
  function play(reserve, hz, blocked = false) {
    const draws = [], handed = [], ticks = [];
    const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: false }), { maxClockHz: hz });
    const step = 1000 / hz;
    for (let i = 1; i <= 120; i++) pacer.observeTs(i * step);
    const loop = createFrameLoop({
      pacer, requestFrame: reserve ? requestFrame : cb => requestFrame(cb),
      beforeFrame(ts) {
        ticks.push(ts);
        const pace = pacer.step(ts);
        if (pace.draw) draws.push(performance.now());
        return { run: pace.draw, pace, keepGoing: true };
      },
    });
    onHandover((ts, ms) => handed.push([ts, ms]));
    loop.request('wheel');
    for (let i = 0; i < hz * 3; i++) {
      if (blocked && i % 60 === 32) continue; // browser itself also missed a refresh
      b.beat((121 + i) * step);
      if (hz === 120 && i % 60 === 31) continue;
      b.drain();
    }
    loop.close();
    assert.equal(b.frames.size, 0);
    return { draws, ticks, handed };
  }
  const unarmed = play(false, 120), armed = play(true, 120);
  const worst = run => Math.round(Math.max(...run.draws.slice(1).map((v,i) => v - run.draws[i])) * 10) / 10;
  const normal = [worst(unarmed), worst(armed)];
  // Losing a browser refresh changes the pacer's phase. Delaying an
  // actual drawing is still costly. Count those gaps, not just the worst.
  const blocked = [false, true].map(reserve => {
    const { draws } = play(reserve, 120, true);
    return [draws.length, draws.filter((d, i) => d - draws[i - 1] > 30).length];
  });
  t.diagnostic(JSON.stringify({ normal, blocked }));
  assert.deepEqual(normal, [25, 16.7]);
  assert.deepEqual(blocked, [[174, 6], [177, 3]]);
  assert.equal(armed.draws.length, 180);
  assert.equal(armed.ticks.length, 360);
  assert.equal(armed.handed.filter(([, ms]) => ms > 8).length, 6, 'late handovers still measured');
  assert.deepEqual(play(false, 60), play(true, 60));
});

test('a delayed end task cannot put queued work ahead of the next 60 Hz draw', t => {
  const b = browser(t);
  for (const second of ['continue', 'rest', 'idle']) {
    const times = [], order = [];
    let frame = 0;
    const loop = createFrameLoop({
      pacer: { div: () => 1 },
      onHandoverEvent: (ts, total) => times.push(total),
      beforeFrame() {
        frame++;
        order.push('frame' + frame);
        if (frame === 1) loop.later('probe', () => { order.push('probe'); b.advance(8); });
        return { run: frame !== 2 || second !== 'idle', keepGoing: frame < (second === 'rest' ? 2 : 3) };
      },
    });
    loop.request('play');
    b.beat(100);
    b.tasks.shift()(); // First draw. Its end task is still queued when the browser asks for the next.
    b.beat(100 + 1000 / 60, 0.5);
    b.drain();
    if (second !== 'rest') { b.beat(100 + 2000 / 60); b.drain(); }
    loop.close();
    assert.equal(times[1], 0.5, second);
    assert.deepEqual(order, ['frame1', 'frame2', 'probe', ...(second === 'rest' ? [] : ['frame3'])]);
    assert.equal(b.frames.size, 0);
  }
});

test('late spare beats leave queued work for the next spare beat or rest, even during handover rescue', t => {
  const b = browser(t);
  for (const hz of [120, 144]) for (const delay of ['rescue', 'late', 'overdue']) for (const stop of [false, true]) {
    const step = 1000 / hz, draws = [], jobs = [], handovers = [];
    let beat = 0;
    const loop = createFrameLoop({
      pacer: { div: () => 2, nominalMs: () => step },
      onHandoverEvent: (ts, total) => handovers.push(total),
      beforeFrame() {
        const n = beat++;
        if (n === 0) loop.later('meter', ms => { jobs.push([beat, ms]); b.advance(4); }, 4);
        if (n % 2 === 0) draws.push(performance.now());
        return { run: n % 2 === 0, keepGoing: n < (stop ? 2 : 4) };
      },
    });
    loop.request('wheel');
    b.beat(100);
    b.drain();
    const next = 100 + (delay === 'overdue' ? 4 : 2) * step;
    b.beat(100 + step, delay === 'overdue' ? 2.75 * step : delay === 'late' ? step - 1 : 0);
    if (delay !== 'rescue') b.drain();
    b.beat(next, Math.max(0, performance.now() - next));
    b.drain();
    if (!stop) {
      b.beat(next + step);
      b.drain();
      b.beat(next + 2 * step);
      b.drain();
    }
    loop.close();
    assert.equal(draws[1], next, hz + ' Hz ' + delay + ' extra time before draw (ms) ' + (draws[1] - next));
    assert.deepEqual(jobs, [[stop ? 3 : 4, 4]], 'same job runs once with its full budget');
    assert.equal(handovers.length, beat);
    assert.ok(handovers[1] >= step - 1.01, 'late callback is still counted');
    assert.equal(b.frames.size, 0);
  }
});

test('repeated late beats still service one FIFO item after drawing and honor replacement and cancellation', t => {
  const b = browser(t), events = [];
  let n = 0;
  const loop = createFrameLoop({
    pacer: { div: () => 2, nominalMs: () => 8 },
    beforeFrame() {
      const draw = n++ % 2 === 0;
      if (draw) events.push('draw');
      return { run: draw, keepGoing: n < 9 };
    },
  });
  loop.request('wheel');
  loop.later('domain', () => events.push('old'));
  const cancel = loop.later('cancel', () => events.push('cancelled'));
  loop.later('readback', () => events.push('readback'));
  for (let i = 0; i < 9; i++) {
    if (i === 2) {
      cancel();
      loop.later('domain', () => events.push('updated'));
    }
    b.beat(100 + 8 * i, i % 2 ? 7.5 : 0);
    b.drain();
  }
  loop.close();
  assert.deepEqual(events, ['draw', 'draw', 'draw', 'updated', 'draw', 'draw', 'readback']);
});

test('native lag counts only prior draw and queue time inside the wait, excluding post-commit delay', t => {
  const b = browser(t), times = [];
  const loop = createFrameLoop({
    onHandoverEvent: (...args) => times.push(args),
    beforeFrame(ts) {
      if (ts === 100) {
        b.advance(12);
        loop.later('probe', () => { b.advance(3); });
      }
      return { run: true, keepGoing: ts < 124 };
    },
  });
  loop.request('wheel');
  b.beat(100);
  b.drain();
  b.beat(108, 9);
  b.advance(2);
  b.drain();
  b.beat(124, 12);
  b.drain();
  loop.close();
  assert.deepEqual(times, [[100, 0, 0], [108, 11, 9, 4, 3], [124, 12, 12, 0, 0]]);
});

test('a picture of another loop than the page\'s own is timed as well, and the frame that waits for it says so: the Swirls and Draw at rest', t => {
  const b = browser(t), times = [], ended = [];
  let end = null;
  const loop = createFrameLoop({
    onHandoverEvent: (...args) => times.push(args), onClockEvent() {}, onFrameEnd: (...args) => ended.push(args), now: () => performance.now(),
    createFrameEndClock: (fn) => ({ arm(n) { end = () => fn(n, performance.now()); }, after() {}, close() {} }), beforeFrame: () => ({ run: true }),
  });
  let n = 0, id = 0;
  const swirls = ts => { b.advance(ts === 116 ? 12 : 2); loop.armFrameEnd(n++, ts); b.advance(1); id = requestFrame(swirls); };
  id = requestFrame(swirls);
  for (const [ts, lag] of [[100, 1], [108, 0], [116, 0], [124, 5], [132, 0]]) { b.beat(ts, lag); b.drain(); end(); }
  // (and then the page's own loop again)
  cancelFrame(id);
  loop.request('drag'); b.beat(140); b.drain(); loop.armFrameEnd(n++, 140); end();
  loop.close();
  assert.deepEqual(ended, [[0, 104, 100, 101, 104], [1, 111, 108, 108, 111], [2, 129, 116, 116, 129], [3, 132, 124, 129, 132], [4, 135, 132, 132, 135], [5, 140, 140, 140, 140]], 'each with its frame, and from when to when it was drawn');
  assert.deepEqual(times, [[100, 1, 1], [108, 0, 0], [116, 0, 0], [124, 5, 5, 5, 0], [132, 0, 0], [140, 0, 0]], 'the long one was at work for 5 ms of the next');
});

test('in WebKit, where a frame has the time at which it began, what held it is told from when it was due: a beat after the one before, or after the page had asked for it', t => {
  const b = browser(t), times = [], was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { vendor: 'Apple Computer, Inc.', userAgent: '' }, configurable: true });
  t.after(() => was ? Object.defineProperty(globalThis, 'navigator', was) : delete globalThis.navigator);
  const loop = createFrameLoop({
    onHandoverEvent: (...args) => times.push(args.map(ms => +ms.toFixed(1))), onClockEvent() {}, pacer: { div: () => 1, hz: () => 60 },
    beforeFrame(ts) {
      if (ts === 200) { b.advance(30); loop.later('probe', () => { b.advance(5); }); }
      return { run: true, keepGoing: ts < 240 };
    },
  });
  loop.request('drag');
  for (const ts of [183.3, 200]) { b.beat(ts); b.drain(); }
  b.beat(236); b.drain();                      // (it was due at 216.7, and the page was through with the draw at 230 and with its queue at 235)
  b.beat(252); b.drain();                      // (and this one 16 ms after it)
  loop.later('probe', () => { b.advance(20); }); b.drain();
  b.advance(400);                              // (nothing waits for a frame meanwhile)
  loop.request('drag'); b.beat(690); b.drain();
  loop.close();
  assert.deepEqual(times, [[183.3, 0, 0], [200, 0, 0], [236, 0, 0, 13.3, 5], [252, 0, 0], [690, 0, 0]]);
});

test('cancellation, stopping, and stale posted tasks leave no extra ticks or handovers', t => {
  const b = browser(t), ticks = [], beats = [];
  onClock(ts => beats.push(ts));
  const cb = ts => { ticks.push(ts); if (ts === 20) requestFrame(cb); };
  const id = requestFrame(cb, true);
  b.beat(10);
  cancelFrame(id);
  assert.equal(b.frames.size, 0);
  b.drain();
  requestFrame(cb, true);
  b.beat(20);
  b.beat(30);
  assert.deepEqual(ticks, [20]);
  b.tasks.shift()();
  assert.deepEqual(ticks, [20], 'old post cannot flush a newer frame');
  b.drain();
  requestFrame(cb, true);
  b.beat(40);
  b.drain();
  assert.equal(b.frames.size, 0);
  assert.deepEqual(beats, [10, 20, 30, 40]);
  assert.deepEqual(ticks, [20, 30, 40]);
});
