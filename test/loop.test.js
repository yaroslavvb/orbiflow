import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrameLoop, DEFAULT_SLACK_BUDGET_MS, attachFastStepUpPacer } from '../src/loop.js';
import { createPerf } from '../src/perf.js';
import { createSyncMonitor, STEADY_SLOW_SHARE } from '../src/vsync.js';
import { setFlags, resetFlags } from '../src/flags.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';

function makeHarness(startNow = 1000) {
  let clock = startNow;
  let nextId = 1;
  const rafQueue = new Map();
  let handoverCb = null;
  let clockCb = null;
  let frameEndEndedCb = null;
  let frameEndArmedSerial = -1;
  const frameEndAfterQueue = [];
  let frameEndScheduled = false;

  const requestFrame = (cb) => {
    const id = nextId++;
    rafQueue.set(id, cb);
    return id;
  };
  const cancelFrame = (id) => {
    rafQueue.delete(id);
  };
  const onHandover = (cb) => { handoverCb = cb; };
  const onClock = (cb) => { clockCb = cb; };
  const createFrameEndClock = (ended) => {
    frameEndEndedCb = ended;
    return {
      arm(n) {
        frameEndArmedSerial = n;
        frameEndScheduled = true;
      },
      after(fn) {
        frameEndAfterQueue.push(fn);
        frameEndScheduled = true;
      },
      close() {
        frameEndAfterQueue.length = 0;
        frameEndArmedSerial = -1;
        frameEndScheduled = false;
      },
    };
  };

  return {
    now: () => clock,
    advance(ms) { clock += ms; },
    setNow(ms) { clock = ms; },
    pendingFrames: () => rafQueue.size,
    emitHandover(t, lateMs) { if (handoverCb) handoverCb(t, lateMs); },
    emitClock(t) { if (clockCb) clockCb(t); },
    stepFrame(t) {
      clock = t;
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of entries) cb(t);
      return entries.length;
    },
    flushFrameEnd(at = clock) {
      if (!frameEndScheduled) return false;
      frameEndScheduled = false;
      const serial = frameEndArmedSerial;
      frameEndArmedSerial = -1;
      if (serial >= 0 && frameEndEndedCb) frameEndEndedCb(serial, at);
      while (frameEndAfterQueue.length) {
        const fn = frameEndAfterQueue.shift();
        fn();
      }
      return true;
    },
    opts: {
      now: () => clock,
      requestFrame,
      cancelFrame,
      onHandover,
      onClock,
      createFrameEndClock,
    },
  };
}

test('loop.js runs stages in deterministic (order, seq) order and supports replace/unregister', () => {
  const h = makeHarness(100);
  const perf = createPerf({ now: h.now });
  const lp = createFrameLoop({ ...h.opts, perf });
  try {
    const order = [];
    lp.registerStage('late', () => { order.push('late'); }, { order: 50 });
    lp.registerStage('mid-a', () => { order.push('mid-a'); }, { order: 20 });
    lp.registerStage('early', () => { order.push('early'); }, { order: 10 });
    lp.registerStage('mid-b', () => { order.push('mid-b'); }, { order: 20 });

    assert.deepEqual(lp.stageNames(), ['early', 'mid-a', 'mid-b', 'late']);

    lp.request('init');
    lp.request('dup'); // coalesced
    assert.equal(h.pendingFrames(), 1);

    h.stepFrame(116.67);
    assert.deepEqual(order, ['early', 'mid-a', 'mid-b', 'late']);
    assert.equal(h.pendingFrames(), 0);

    // Replace existing stage order and unregister another
    lp.registerStage('late', () => { order.push('late-moved'); }, { order: 5 });
    assert.equal(lp.unregisterStage('mid-a'), true);
    assert.equal(lp.unregisterStage('missing'), false);
    assert.deepEqual(lp.stageNames(), ['late', 'early', 'mid-b']);

    order.length = 0;
    lp.request('second');
    h.stepFrame(133.33);
    assert.deepEqual(order, ['late-moved', 'early', 'mid-b']);
  } finally {
    lp.close();
  }
});

test('loop.js wraps spans in perf.js, supports perfSpan:false containers and gpuStage finish hooks', () => {
  const h = makeHarness(0);
  const perf = createPerf({ now: h.now, gpuStage: true });
  const lp = createFrameLoop({ ...h.opts, perf });
  try {
    const leafSpan = perf.registerStage('leaf.gpu');
    let gpuFlushes = 0;
    let handoverSeen = null;

    lp.configure({
      onHandoverEvent: (t, lateMs) => { handoverSeen = { t, lateMs }; },
      beforeFrame: () => ({ run: true, pace: { stepSec: 1 / 60 }, keepGoing: false }),
    });

    lp.registerStage('cpu.work', () => { h.advance(2.5); }, { order: 10, gpuFinish: () => {} });
    lp.registerStage('container', () => {
      h.advance(0.5);
      perf.startSpan(leafSpan);
      h.advance(1.5);
      perf.endSpan(leafSpan, () => { gpuFlushes++; h.advance(4.0); });
    }, { order: 20, perfSpan: false });

    h.emitHandover(16.67, 1.25);
    assert.deepEqual(handoverSeen, { t: 16.67, lateMs: 1.25 });

    lp.request('draw');
    h.stepFrame(16.67);

    const rec = perf.ring(1)[0];
    assert.ok(rec, 'expected one completed perf frame');
    assert.equal(gpuFlushes, 1);
    assert.ok(Math.abs(rec.stages['cpu.work'] - 2.5) < 1e-6);
    assert.ok(Math.abs(rec.stages['leaf.gpu'] - 1.5) < 1e-6);
    assert.equal(rec.stages.container, undefined, 'perfSpan:false container should not register a span');
    assert.ok(Math.abs(rec.stageGpu['leaf.gpu'] - 4.0) < 1e-6);
    // scriptTotalMs excludes gpuStage wait (2.5 + 0.5 + 1.5 = 4.5 ms, not 8.5 ms)
    assert.ok(Math.abs(rec.scriptTotalMs - 4.5) < 1e-6);
    assert.ok(Math.abs(rec.handoverMs - 1.25) < 1e-6);
  } finally {
    lp.close();
  }
});

test('loop reports the timestamp and draw interval separately from the end marker', () => {
  const h = makeHarness();
  let observed;
  const lp = createFrameLoop({ ...h.opts, onFrameEnd: (...args) => { observed = args; } });
  try {
    lp.registerStage('draw', () => { h.advance(2); lp.armFrameEnd(7); });
    lp.request('one frame');
    h.stepFrame(1100);
    h.flushFrameEnd(1130);
    assert.deepEqual(observed, [7, 1130, 1100, 1100, 1102]);
  } finally {
    lp.close();
  }
});

test('loop.js later() runs post-frame after onFrameEnd, deduplicates keys, and respects budget slicing', () => {
  const h = makeHarness(0);
  const perf = createPerf({ now: h.now });
  const events = [];
  const lp = createFrameLoop({
    ...h.opts,
    perf,
    defaultSlackBudgetMs: DEFAULT_SLACK_BUDGET_MS,
    onFrameEnd: (serial) => { events.push(`frameEnd:${serial}`); },
  });
  try {
    lp.registerStage('draw', () => {
      events.push('draw');
      lp.armFrameEnd(7);
      // Duplicate key keeps latest callback and FIFO slot
      lp.later('k1', () => { events.push('k1-stale'); }, 3);
      lp.later('k2', () => { events.push('k2'); h.advance(1); }, 3);
      lp.later('k1', () => { events.push('k1-fresh'); h.advance(3.5); }, 3);
      lp.later('k3-cancelled', () => { events.push('k3-should-not-run'); }, 3);
      lp.cancelLater('k3-cancelled');
    }, { order: 10 });

    lp.request('work');
    h.stepFrame(16.67);
    assert.deepEqual(events, ['draw']);

    // First post-frame flush runs frameEnd first, then k1 (3.5 ms >= 3 ms budget), deferring k2
    h.flushFrameEnd(20);
    assert.deepEqual(events, ['draw', 'frameEnd:7', 'k1-fresh']);
    assert.equal(lp.stats().slackPending, 1);
    assert.equal(lp.stats().slackDefers, 1);

    // Next frame armed -> deferred k2 runs cleanly after its frameEnd
    lp.request('next');
    h.stepFrame(33.33);
    h.flushFrameEnd(36);
    // k1 was re-queued by draw stage; k2 runs first (FIFO), then k1 runs because k2 took 1 ms < 3 ms
    assert.ok(events.includes('k2'), 'deferred slack slice k2 should run in next turn');
  } finally {
    lp.close();
  }
});

// His ask of Wed 23 Dec 2026 ("drops in frames, hitches"): what a timer asked for ran at once, at any moment of a frame.
test('what a timer calls for comes after the next picture, what a hand asks for as soon as it can, and at rest both do', () => {
  const h = makeHarness(0), order = [];
  let going = true;
  const lp = createFrameLoop({ ...h.opts, pacer: { div: () => 1 }, beforeFrame: () => ({ run: true, keepGoing: going }) });
  try {
    lp.registerStage('draw', () => { order.push('picture'); });
    lp.request('play');
    h.stepFrame(10);
    h.advance(9);
    lp.afterPicture('report', () => { order.push('work'); }, 1);       // (7 ms before the next picture)
    h.flushFrameEnd();
    assert.deepEqual(order, ['picture'], 'nothing of a timer\'s is put before a picture that is due');
    h.stepFrame(26.7);
    h.flushFrameEnd();
    assert.deepEqual(order, ['picture', 'picture', 'work'], 'it comes right after the next');
    lp.later('play', () => { order.push('a hand\'s'); }, 1);
    h.flushFrameEnd();
    assert.equal(order.at(-1), 'a hand\'s', 'a hand waits for no picture');
    going = false;
    h.stepFrame(43.3);
    assert.equal(lp.isActive(), false);
    lp.afterPicture('report', () => { order.push('at rest'); }, 1);
    h.flushFrameEnd();
    assert.equal(order.at(-1), 'at rest', 'with no picture to come it waits for none');
  } finally {
    lp.close();
  }
});

test('a pending GPU poll gets one slice per turn even when the clock stands still', () => {
  const h = makeHarness(0), lp = createFrameLoop(h.opts);
  try {
    const events = [];
    let polls = 0;
    lp.later('readback', () => {
      events.push('poll');
      return ++polls < 5;
    });
    lp.later('meter', () => { events.push('paint'); });
    h.flushFrameEnd();
    assert.deepEqual(events, ['poll', 'paint']);
    assert.equal(lp.stats().slackPending, 1);
  } finally {
    lp.close();
  }
});

// Found while the telemetry's fixes were joined (24 Dec 2026): a painter's programs waited for a turn that a screen of 120 Hz never gave them
// while the pictures were late, and they were late for want of these programs.
test('what has to come has a turn of its own where the pictures leave no time over, and is done once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const BEAT = 1000 / 120, h = makeHarness(0), did = [];
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', now: h.now }), { maxClockHz: 120 });
  const lp = createFrameLoop({ ...h.opts, pacer, beforeFrame: (at) => { const s = pacer.step(at); return { run: s.draw, pace: s, keepGoing: true }; } });
  let at = 0;
  const beats = (n, gaps) => { for (let i = 0; i < n; i++) { const ms = gaps[i % gaps.length] * BEAT; at += ms; h.advance(ms); t.mock.timers.tick(ms); h.stepFrame(at); h.flushFrameEnd(); } };
  const steps = (name, n) => () => { did.push(name + n); return --n > 0; };
  try {
    lp.request('play');
    beats(120, [1]);                                                    // (light pictures, on the screen's own 120 Hz)
    assert.equal(pacer.div(), 2);
    lp.soon('light', steps('a', 3));
    beats(9, [1]);
    assert.deepEqual(did, ['a3', 'a2', 'a1'], 'the beats without a picture are its turns, as they are of later()');
    const LATE = [...new Array(15).fill(2), 3];                         // (every callback a picture, one in sixteen a beat late)
    did.length = 0; beats(32, LATE);
    lp.later('waits', () => { did.push('waited'); });
    lp.soon('comes', steps('b', 3));
    beats(5, LATE); assert.deepEqual(did, ['b3'], 'after 50 ms its first step, without a beat to spare');
    beats(64, LATE); assert.deepEqual(did, ['b3', 'b2', 'b1'], 'the others in their turns; and what can wait still does');
    beats(90, [1]); assert.deepEqual(did, ['b3', 'b2', 'b1', 'waited'], 'which comes when there is time again; and nothing is done twice');
    beats(32, LATE);
    // (one that is asked for again starts anew, one that is taken back never comes, and nothing comes from a loop that is closed)
    lp.soon('again', () => { did.push('old'); }); beats(2, LATE); lp.soon('again', () => { did.push('new'); }); lp.soon('gone', () => { did.push('gone'); }); lp.cancelLater('gone');
    did.length = 0; beats(16, LATE); assert.deepEqual(did, ['new']);
    lp.soon('from within', () => { lp.soon('from within', () => { did.push('second'); }); });
    beats(16, LATE); assert.deepEqual(did, ['new', 'second'], 'a step that asks for another under its own name');
    // (how long a turn may be is told to it: one of its own costs a picture all the same, and may be let be longer than what a picture leaves over)
    did.length = 0; lp.soon('long', (ms) => { did.push(ms); }, 50, undefined, 8); beats(16, LATE);
    lp.soon('short', (ms) => { did.push(ms); }); beats(16, LATE); assert.deepEqual(did, [8, DEFAULT_SLACK_BUDGET_MS]);
    lp.soon('closed', () => { did.push('closed'); }); lp.close();
    t.mock.timers.tick(1000); assert.equal(did.includes('closed'), false);
  } finally {
    lp.close();
  }
});

// His laptop, Fri 1 Jan 2027, from 01:28 on: a panel of 120 Hz, ∗632, mostly in the Jets and more often than not with nobody touching it, and some 1,270 pictures each kept back for one refresh in eleven minutes, at the times at which the line at the top is painted. It was painted in the beat
// between two pictures, and that is a frame of the browser's own with nothing new in it but the line.
test('what one sees change while pictures move goes over with a picture, and never in the beat between two', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const BEAT = 1000 / 120, h = makeHarness(0), did = [], drawn = new Set();
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', now: h.now }), { maxClockHz: 120 });
  let at = 0;
  const lp = createFrameLoop({ ...h.opts, pacer, beforeFrame: (when) => { const s = pacer.step(when); if (s.draw) drawn.add(when); return { run: s.draw, pace: s, keepGoing: true }; } });
  const beats = (n) => { for (let i = 0; i < n; i++) { at += BEAT; h.advance(BEAT); t.mock.timers.tick(BEAT); h.stepFrame(at); h.flushFrameEnd(); } };
  const line = (name) => () => { did.push([name, at]); };
  try {
    lp.withPicture('rests', line('rests')); h.flushFrameEnd(); t.mock.timers.tick(1); h.flushFrameEnd();
    assert.deepEqual(did.map(([name]) => name), ['rests'], 'at rest it is done at once, as with later()');
    lp.request('play'); beats(120);
    assert.equal(pacer.div(), 2);
    // asked for after a picture as well as after the beat without one
    for (let i = 0; i < 12; i++) {
      did.length = 0; lp.withPicture('line', line('old')); lp.withPicture('line', line('line')); beats(2);
      assert.equal(did.length, 1, 'once, by the newest word'); assert.equal(did[0][0], 'line');
      assert.ok(drawn.has(did[0][1]), 'in the frame of a picture'); beats(1 + (i % 3));
    }
    did.length = 0; lp.later('small', line('small')); beats(2);
    assert.equal(drawn.has(did[0][1]), false, 'small work that nobody sees has the beat without a picture, as ever');
    // one that is taken back; one whose motion ends before the next picture; one of a loop that is closed
    did.length = 0; lp.withPicture('gone', line('gone')); assert.equal(lp.cancelLater('gone'), true); assert.equal(lp.cancelLater('gone'), false); beats(4); assert.equal(did.length, 0);
    lp.withPicture('last', line('last')); lp.setPaused(true);
    t.mock.timers.tick(240); h.flushFrameEnd(); assert.equal(did.length, 0);
    t.mock.timers.tick(20); assert.deepEqual(did.map(([name]) => name), ['last'], 'it does not wait for ever for a picture that does not come');
    lp.setPaused(false); lp.request('play'); beats(40); did.length = 0; lp.withPicture('closed', line('closed')); lp.close(); t.mock.timers.tick(1000); assert.equal(did.length, 0);
  } finally {
    lp.close();
  }
});

// What a fresh reader found the same night. With the Swirls at rest the line was still painted in the beat between, 6 times of 17, in Draw as often, in Zip it up 9 times of 15 under a hand: each of these has a loop of its own, and to this one nothing moved. And where the page is so slow that the next beat is at
// the door as a picture's task ends, or draws inside the browser's frame, the turn after the picture is the beat between.
test('and that is the picture\'s own task, whichever loop draws it and however long it takes', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const BEAT = 1000 / 120, h = makeHarness(0), did = [];
  let at = 0, isPicture = false, goesOn = false;
  const pace = { hz: 120, div: 2 }, pacer = { div: () => pace.div, hz: () => pace.hz };
  const lp = createFrameLoop({ ...h.opts, pacer, beforeFrame: () => ({ run: isPicture, pace, keepGoing: goesOn }) });
  const line = (name = 'line') => () => { did.push([name, isPicture]); }, pass = (ms) => { at += ms; h.advance(ms); t.mock.timers.tick(ms); };
  // a beat of this loop. The end of the picture's task is heard of only when the next beat has begun
  const beat = (picture) => { pass(BEAT); isPicture = picture; h.stepFrame(at); };
  // a picture of another loop, and the beat after it: this one waits for no frame
  const other = (ask) => { isPicture = true; lp.armFrameEnd(1); isPicture = false; h.flushFrameEnd(); ask?.(); pass(2 * BEAT); };
  try {
    goesOn = true; lp.request('play'); beat(true);
    for (let i = 0; i < 6; i++) {
      beat(false); if (i % 2) lp.withPicture('line', line());
      h.flushFrameEnd(); if (!(i % 2)) lp.withPicture('line', line());
      assert.equal(did.length, i, 'not in the beat between'); beat(true); assert.deepEqual(did.at(-1), ['line', true]); assert.equal(did.length, i + 1, 'before the browser can take the picture without it');
    }
    // one that was asked for at 60 Hz, when its turn was whatever time is left, as the clock goes up; and the other way about
    did.length = 0; beat(false); pace.div = 1; lp.withPicture('line', line('at 60')); pace.div = 2; lp.withPicture('line', line('at 120')); h.flushFrameEnd(); beat(false); h.flushFrameEnd();
    assert.equal(did.length, 0); beat(true); assert.deepEqual(did, [['at 120', true]]);
    did.length = 0; beat(false); lp.withPicture('line', line('at 120')); pace.div = 1; lp.withPicture('line', line('at 60')); h.flushFrameEnd(); beat(true); h.flushFrameEnd(); t.mock.timers.tick(1); h.flushFrameEnd();
    assert.deepEqual(did.map(([name]) => name), ['at 60'], 'once, by the newest word');
    // another loop's pictures
    pace.div = 2; goesOn = false; beat(false); pass(200); h.flushFrameEnd(); assert.equal(lp.isActive(), false); did.length = 0;
    other(); for (let i = 1; i < 8; i++) { other(() => lp.withPicture('line', line())); assert.deepEqual(did.slice(i - 1), [], 'it waits for the next of them'); isPicture = true; lp.armFrameEnd(2); isPicture = false; h.flushFrameEnd(); assert.deepEqual(did.at(-1), ['line', true]); pass(2 * BEAT); }
    // the last of them has been, and then nothing moves any more
    other(() => lp.withPicture('line', line('last'))); pass(2 * BEAT); assert.notEqual(did.at(-1)[0], 'last'); pass(250); assert.deepEqual(did.at(-1), ['last', false]);
    lp.withPicture('line', line('rests')); h.flushFrameEnd(); assert.deepEqual(did.at(-1), ['rests', false], 'at once');
  } finally {
    lp.close();
  }
});

// Found while the fixes of 23 Dec 2026 stood together: the telemetry's report is asked for by a timer, and waited for a beat without a picture.
// On 120 Hz there is none while pictures come late, and a minute of such a motion was one report, made as the page was put away.
test('what a timer calls for comes within a second or so even where every beat draws a picture, and once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const BEAT = 1000 / 120, h = makeHarness(0), did = [];
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', now: h.now }), { maxClockHz: 120 });
  const lp = createFrameLoop({ ...h.opts, pacer, beforeFrame: (at) => { const s = pacer.step(at); return { run: s.draw, pace: s, keepGoing: true }; } });
  let at = 0;
  const beats = (n, gaps) => { for (let i = 0; i < n; i++) { const ms = gaps[i % gaps.length] * BEAT; at += ms; h.advance(ms); t.mock.timers.tick(ms); h.stepFrame(at); h.flushFrameEnd(); } };
  const LATE = [...new Array(15).fill(2), 3];                           // (every callback a picture, one in sixteen a beat late)
  const report = () => { did.push('report'); };
  try {
    lp.request('play');
    beats(120, [1]);
    assert.equal(pacer.div(), 2);
    lp.afterPicture('report', report, 0.5);
    beats(4, [1]); assert.deepEqual(did, ['report'], 'where a beat has no picture, it comes on that beat');
    did.length = 0; beats(32, LATE);
    lp.afterPicture('report', report, 0.5);
    beats(32, LATE); assert.deepEqual(did, [], 'where none has, half a second is no reason to stand in a picture\'s way');
    beats(48, LATE); assert.deepEqual(did, ['report']);
    beats(120, [1]); assert.deepEqual(did, ['report'], 'and it does not come a second time when there is a beat to spare');
  } finally {
    lp.close();
  }
});

test('loop.js later() supports continuation slices returning true', async () => {
  const h = makeHarness(0);
  const lp = createFrameLoop({ ...h.opts, perf: createPerf({ now: h.now }) });
  try {
    let steps = 0;
    lp.later('chunked', () => {
      steps++;
      h.advance(2.5);
      return steps < 3;
    }, 2.0);

    // Flush slice 1
    h.flushFrameEnd();
    assert.equal(steps, 1);
    assert.equal(lp.stats().slackPending, 1);

    // At rest (no pending rAF), loop schedules a setTimeout(0) turn -> allow macrotask + flush
    await new Promise((r) => setTimeout(r, 15));
    h.flushFrameEnd();
    assert.equal(steps, 2);

    await new Promise((r) => setTimeout(r, 15));
    h.flushFrameEnd();
    assert.equal(steps, 3);
    assert.equal(lp.stats().slackPending, 0);
  } finally {
    lp.close();
  }
});

test('loop.js coordinates shared pacer lifecycle and visibilitychange reset', () => {
  const h = makeHarness(0);
  const lp = createFrameLoop({ ...h.opts, perf: createPerf({ now: h.now }) });
  try {
    let resets = 0, probes = 0, cadenceResets = 0, hides = 0, shows = 0;
    const fakePacer = {
      resetDisplayRate() { resets++; },
      probeDisplayHz(n) { probes += n; },
      resetCadence() { cadenceResets++; },
    };
    lp.setPacer(fakePacer);
    assert.equal(lp.getPacer(), fakePacer);

    // Minimal EventTarget-like doc stub
    let visHandler = null;
    const fakeDoc = {
      hidden: false,
      addEventListener(type, fn) { if (type === 'visibilitychange') visHandler = fn; },
      removeEventListener(type, fn) { if (type === 'visibilitychange' && visHandler === fn) visHandler = null; },
    };
    lp.bindVisibility(fakeDoc, {
      onHide: () => { hides++; },
      onShow: () => { shows++; },
      probe: 14,
    });
    assert.ok(visHandler);

    fakeDoc.hidden = true;
    visHandler();
    assert.equal(hides, 1);
    assert.equal(resets, 0);

    fakeDoc.hidden = false;
    visHandler();
    assert.equal(shows, 1);
    assert.equal(resets, 1);
    assert.equal(probes, 14);

    // Completing an idle frame resets cadence on the shared pacer
    lp.registerStage('noop', () => {}, { order: 1 });
    lp.request('once');
    h.stepFrame(16.67);
    assert.equal(cadenceResets, 1);

    lp.resetPacer({ probe: 10 });
    assert.equal(resets, 2);
  } finally {
    lp.close();
  }
});

test('vsync.js Blind Spot #2: steady 20 ms crawl records slowFrames and top-2 perf culprits when absSlowShare is set', () => {
  const T = 1000 / 60;
  const mon = createSyncMonitor({ absSlowShare: STEADY_SLOW_SHARE });
  let clock = 1000;
  const perf = createPerf({ now: () => clock });
  const spPressure = perf.registerStage('fluid.pressure');
  const spRender = perf.registerStage('fluid.render');
  const spFeed = perf.registerStage('jets.feed');

  // Run 40 steady slow frames (each 20 ms -> usual converges to 20 ms, spike detector alone would stay blind!)
  for (let i = 0; i < 40; i++) {
    const t = 1000 + i * (2 * T);
    clock = t;
    perf.beginFrame(t);
    perf.startSpan(spFeed); clock += 0.8; perf.endSpan(spFeed);
    perf.startSpan(spPressure); clock += 13.0; perf.endSpan(spPressure);
    perf.startSpan(spRender); clock += 6.2; perf.endSpan(spRender);
    perf.endFrame();

    const sn = mon.frame('pattern', t, 60, 1);
    mon.ended(sn, t + 20, () => {
      const rec = perf.ring(1)[0];
      const top = Object.entries(rec.stages)
        .filter(([, v]) => v >= 0.5)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k, v]) => `${k} ${v.toFixed(1)} ms`);
      return top.join(', ');
    });
  }

  const st = mon.stats();
  assert.ok(st.slow >= 30, `expected steady 20 ms crawl to record slow frames, got ${st.slow}`);
  assert.ok(st.slowFrames.length > 0);
  const lastSlow = st.slowFrames[st.slowFrames.length - 1];
  assert.match(lastSlow.what, /fluid\.pressure 13\.0 ms/);
  assert.match(lastSlow.what, /fluid\.render 6\.2 ms/);

  // Contrast: steady fast frames (3 ms < 0.45 * 16.67 ms = 7.5 ms) must record 0 slowFrames
  const fastMon = createSyncMonitor({ absSlowShare: STEADY_SLOW_SHARE });
  for (let i = 0; i < 40; i++) {
    const t = 1000 + i * T;
    const sn = fastMon.frame('pattern', t, 60, 1);
    fastMon.ended(sn, t + 3.0);
  }
  assert.equal(fastMon.stats().slow, 0);
});

test('pacer.fastStepUp: synthetic 60->120->60 Hz bursts lock in <4 frames with 0 false skips in vsync (handover & Android shown modes)', () => {
  const T60 = 1000 / 60;
  const T120 = 1000 / 120;
  const up4 = (x) => 4 * Math.ceil(x / 4);

  function runSequence({ trust, burstBeats }) {
    resetFlags();
    const h = makeHarness(1000);
    const lp = createFrameLoop({ ...h.opts, perf: createPerf({ now: h.now }) });
    const rawPacer = createMotionPacer({ rate: '60hz', shutter: 2 });
    lp.setPacer(rawPacer);
    assert.equal(lp.getPacer(), rawPacer, 'setPacer wraps motionPacer in-place preserving identity');
    const mon = createSyncMonitor({ trust, absSlowShare: STEADY_SLOW_SHARE });

    const presQueue = [];
    let t = 1000;
    let lastDrawT = 0;
    let fastDrawsAt120 = 0;
    let lockBeat = -1;
    let releaseBeat = -1;
    let drewDuringBurst = 0;

    function driveBeat(nextT, phase, idx) {
      mon.clock(nextT);
      if (lastDrawT > 0) mon.handed(nextT, 0.5);
      const p = rawPacer.step(nextT, { policy: 'catch' });
      if (phase === 'burst' && lockBeat < 0 && rawPacer.div() === 2) lockBeat = idx;
      if (phase === 'return' && releaseBeat < 0 && rawPacer.div() === 1) releaseBeat = idx;
      if (p.draw) {
        if (phase === 'burst') {
          drewDuringBurst++;
          if (lastDrawT > 0 && nextT - lastDrawT < 12) fastDrawsAt120++;
        }
        const sn = mon.frame('pattern', nextT, p.hz, p.div);
        mon.ended(sn, nextT + 2.5);
        presQueue.push([sn, nextT + 70]);
        if (presQueue.length > 5) {
          const [ps, at] = presQueue.shift();
          mon.presented(ps, up4(at));
        }
        lastDrawT = nextT;
      }
      return p;
    }

    // Phase 1: 60 beats at steady 60 Hz (pacer locks to 60 Hz, every=1)
    for (let i = 0; i < 60; i++) {
      if (i > 0) t += T60;
      driveBeat(t, 'pre', i);
    }
    assert.equal(rawPacer.hz(), 60);
    assert.equal(rawPacer.div(), 1);
    assert.equal(rawPacer.info().every, 1);
    assert.equal(rawPacer.info().paceHz, 60);
    assert.equal(mon.stats().displayHz, 60);
    assert.equal(mon.stats().every, 1);
    assert.equal(mon.stats().skips, 0);

    // Phase 2: Chrome Android 60->120 Hz touch burst (even beat count so finger lift lands on a drawn 60 Hz beat)
    for (let i = 1; i <= burstBeats; i++) {
      t += T120;
      driveBeat(t, 'burst', i);
    }
    assert.equal(lockBeat, 3, `expected lock on 3rd 120 Hz beat (~25 ms), got beat ${lockBeat}`);
    assert.equal(fastDrawsAt120, 0, `expected 0 <12 ms overshoot frames before div=2 kicks in, got ${fastDrawsAt120}`);
    assert.equal(rawPacer.hz(), 120);
    assert.equal(rawPacer.div(), 2);
    assert.equal(rawPacer.drawHz(), 60);
    assert.equal(rawPacer.info().every, 2);
    assert.equal(rawPacer.info().paceHz, 120);
    assert.equal(rawPacer.info().fastStepUp, true);
    assert.equal(mon.stats().displayHz, 120);
    assert.equal(mon.stats().every, 2);
    assert.equal(mon.stats().skips, 0, `unexpected skips during 120 Hz burst: ${JSON.stringify(mon.stats().events)}`);

    // Phase 3: Finger lifts -> Chrome returns 120->60 Hz
    let returnDraws = 0;
    for (let i = 1; i <= 30; i++) {
      t += T60;
      const p = driveBeat(t, 'return', i);
      if (p.draw) returnDraws++;
    }
    for (const [ps, at] of presQueue) mon.presented(ps, up4(at));

    assert.equal(releaseBeat, 24, `expected clean handback on 24th 60 Hz beat (~400 ms hysteresis), got beat ${releaseBeat}`);
    assert.equal(returnDraws, 30, 'every single 60 Hz beat after finger lift must draw with zero stutter');
    assert.equal(rawPacer.hz(), 60);
    assert.equal(rawPacer.div(), 1);
    assert.equal(rawPacer.drawHz(), 60);
    assert.equal(rawPacer.info().every, 1);
    assert.equal(rawPacer.info().paceHz, 60);
    assert.equal(rawPacer.info().fastStepUp, false);
    assert.equal(mon.stats().displayHz, 60);
    assert.equal(mon.stats().every, 1);
    assert.equal(mon.stats().skips, 0, `expected 0 false skips across 60->120->60 (trust=${trust}, burst=${burstBeats}): ${JSON.stringify(mon.stats().events)}`);

    lp.close();
    return { lockBeat, fastDrawsAt120, releaseBeat, drewDuringBurst };
  }

  // Test both short touch bursts (<0.5 s where base motionPacer never catches up) and long bursts (>1.5 s where it does),
  // under both desktop handover mode (trust: false) and Android shown mode (trust: true).
  runSequence({ trust: false, burstBeats: 48 });
  runSequence({ trust: true, burstBeats: 48 });
  runSequence({ trust: false, burstBeats: 240 });
  runSequence({ trust: true, burstBeats: 240 });
});

test('pacer.fastStepUp: strict 60 Hz spacing forbids < 13 ms phaseAligned double-draws during glitchy Android 60->120->60 Hz onset', () => {
  resetFlags();
  const T60 = 1000 / 60;
  const T120 = 1000 / 120;
  const rawPacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', shutter: 2 }));
  let t = 5500;
  let lastDrawT = 0;
  let minDrawGap = Infinity;
  let doubleDraws = 0;
  let maxSteadyReturnGap = 0;

  const drive = (ts, inReturn, returnIdx = -1) => {
    const p = rawPacer.step(ts);
    if (p.draw) {
      if (lastDrawT > 0) {
        const gap = ts - lastDrawT;
        if (gap < minDrawGap) minDrawGap = gap;
        if (gap < 13.0) doubleDraws++;
        if (inReturn && returnIdx >= 1) maxSteadyReturnGap = Math.max(maxSteadyReturnGap, gap);
      }
      lastDrawT = ts;
    }
    return p;
  };

  // Steady 60 Hz EVEN phase before touch
  for (let i = 0; i < 10; i++) {
    if (i > 0) t += T60;
    drive(t, false);
  }

  // Glitchy Android touch-down onset: +8.3, +16.7, then steady 120 Hz.
  // phaseAligned must NOT bypass the 13.0 ms min-spacing guard to force an 8.33 ms double-draw.
  t += T120; drive(t, false);
  t += T60;  drive(t, false);
  for (let i = 0; i < 141; i++) {
    t += T120;
    drive(t, false);
  }

  // Return to 60 Hz: first beat catches phase, subsequent beats all draw smoothly at 16.67 ms
  for (let i = 0; i < 20; i++) {
    t += T60;
    const p = drive(t, true, i);
    assert.equal(p.draw, true, `60 Hz return beat ${i} must draw`);
  }

  assert.equal(doubleDraws, 0, `expected zero < 13 ms double-draws, got ${doubleDraws} (min=${minDrawGap.toFixed(2)} ms)`);
  assert.ok(minDrawGap >= 13.0, `min draw spacing must stay >= 13.0 ms, got ${minDrawGap.toFixed(2)} ms`);
  assert.ok(maxSteadyReturnGap < 18.5, `steady 60 Hz return beats must stay < 18.5 ms, got ${maxSteadyReturnGap.toFixed(2)} ms`);
  resetFlags();
});

test('pacer.fastStepUp: zero d1 <-> d2 flapping on iPad 120 Hz with intermittent 16.67 ms frames', () => {
  resetFlags();
  const T60 = 1000 / 60;
  const T120 = 1000 / 120;
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', shutter: 2 }), { maxClockHz: 120 });
  let t = 1000;
  let lastDrawT = 0;
  let minDrawGap = Infinity;
  let divFlips = 0;

  // Warm up on iPad 120 Hz so div locks at 2
  for (let i = 0; i < 24; i++, t += T120) {
    const p = pacer.step(t, { policy: 'catch' });
    if (p.draw) lastDrawT = t;
  }
  assert.equal(pacer.hz(), 120);
  assert.equal(pacer.div(), 2);

  // Simulate GPU pressure / touch jitter: bursts of 1..12 consecutive 16.67 ms frames interleaved with 8.33 ms frames
  const slowBurstLengths = [1, 3, 6, 10, 12, 6, 8];
  for (const slowLen of slowBurstLengths) {
    for (let i = 0; i < slowLen; i++) {
      t += T60;
      const p = pacer.step(t, { policy: 'catch' });
      assert.equal(p.draw, true, `16.67 ms beat during div=2 must draw smoothly at 60 fps (slowLen=${slowLen}, i=${i})`);
      if (pacer.div() !== 2) divFlips++;
      if (lastDrawT > 0) minDrawGap = Math.min(minDrawGap, t - lastDrawT);
      lastDrawT = t;
    }
    for (let i = 0; i < 8; i++) {
      t += T120;
      const p = pacer.step(t, { policy: 'catch' });
      if (pacer.div() !== 2) divFlips++;
      if (p.draw) {
        if (lastDrawT > 0) minDrawGap = Math.min(minDrawGap, t - lastDrawT);
        lastDrawT = t;
      }
    }
  }

  assert.equal(divFlips, 0, `expected zero d1 <-> d2 flips across intermittent 16.67 ms frames, got ${divFlips}`);
  assert.equal(pacer.hz(), 120);
  assert.equal(pacer.div(), 2);
  assert.ok(minDrawGap >= 13.0, `min draw spacing must stay >= 13.0 ms, got ${minDrawGap.toFixed(2)} ms`);

  // Genuine sustained 60 Hz return (>= 24 consecutive 16.67 ms frames) DOES release cleanly to div=1
  for (let i = 0; i < 24; i++) {
    t += T60;
    const p = pacer.step(t, { policy: 'catch' });
    assert.equal(p.draw, true);
  }
  assert.equal(pacer.hz(), 60);
  assert.equal(pacer.div(), 1);
  resetFlags();
});

test('pacer.fastStepUp: quantized integer 120 Hz timestamps, stray short intervals, >100 ms / <2 ms filtering, native rate & flag off', () => {
  resetFlags();
  const T60 = 1000 / 60;
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', shutter: 2 }));
  let t = 1000;

  // Steady 60 Hz with occasional 2-beat 8.33 ms glitches (< 3 consecutive) must NOT false-trigger
  for (let i = 0; i < 60; i++) {
    if (i === 25 || i === 45) {
      t += 8.33; pacer.step(t);
      t += 8.33; pacer.step(t);
    } else {
      t += T60; pacer.step(t);
    }
    assert.equal(pacer.div(), 1, `2 stray fast beats must not step up at i=${i}`);
  }

  // Duplicate sub-2 ms burst and >100 ms idle jump are ignored cleanly
  pacer.step(t + 0.5);
  assert.equal(pacer.div(), 1);
  t += 250; // idle jump > 100 ms
  pacer.step(t);
  assert.equal(pacer.div(), 1);

  // Quantized integer Chrome Android 120 Hz timestamps (8, 9, 8, 9 ms) snap cleanly to 120 Hz / every=2
  const deltas = [8, 9, 8, 9, 8, 9, 8, 9, 8, 9];
  let draws = 0;
  for (const dt of deltas) {
    t += dt;
    const p = pacer.step(t);
    if (p.draw) draws++;
  }
  assert.equal(pacer.hz(), 120);
  assert.equal(pacer.div(), 2);
  assert.equal(pacer.info().fastStepUp, true);
  assert.ok(draws <= 6, `expected ~5-6 draws over 10 quantized 120 Hz beats, got ${draws}`);

  // Disabling flag('pacer.fastStepUp') immediately bypasses fast override
  setFlags({ 'pacer.fastStepUp': false });
  assert.equal(pacer.div(), 1);
  assert.equal(pacer.info().fastStepUp, false);
  setFlags({ 'pacer.fastStepUp': true });

  // Re-trigger fast step-up, then verify rate:'native' forces div=1
  for (let i = 0; i < 4; i++) { t += 8.3333; pacer.step(t); }
  assert.equal(pacer.div(), 2);
  pacer.setConfig({ rate: 'native' });
  for (let i = 0; i < 6; i++) {
    t += 8.3333;
    const p = pacer.step(t);
    assert.equal(p.draw, true);
    assert.equal(p.div, 1);
  }
  assert.equal(pacer.div(), 1);
  resetFlags();
});

test('loop.js dispatches slack on empty odd (!p.draw) beats at div>=2 and falls back when div===1 or idle', () => {
  resetFlags();
  const T60 = 1000 / 60;
  const T120 = 1000 / 120;
  const h = makeHarness(1000);
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', shutter: 2 }));
  const events = [];
  let keepGoing = true;
  let serial = 0;

  const lp = createFrameLoop({
    ...h.opts,
    perf: createPerf({ now: h.now }),
    pacer,
    onFrameEnd: (sn) => { events.push(`frameEnd:${sn}`); },
    beforeFrame: (t) => {
      const p = pacer.step(t, { policy: 'catch' });
      if (!p.draw) return { run: false, keepGoing };
      return { run: true, pace: p, keepGoing };
    },
    afterFrame: () => {
      lp.armFrameEnd(++serial);
      return { keepGoing };
    },
  });

  try {
    let armSlack = false;
    let sliceSteps = 0;
    lp.registerStage('work', () => {
      events.push(`draw:${pacer.div()}`);
      if (armSlack) {
        armSlack = false;
        lp.later('domain', () => {
          sliceSteps++;
          events.push(`slack:slice${sliceSteps}`);
          h.advance(1.0);
          return sliceSteps < 2;
        }, 0.01);
      }
    }, { order: 10 });

    // Ramp 60 -> 120 Hz so pacer locks div=2
    let t = 1000;
    lp.request('start');
    for (let i = 0; i < 6; i++) {
      if (i > 0) t += T60;
      h.stepFrame(t);
      h.flushFrameEnd(t + 2);
    }
    for (let i = 0; i < 4; i++) {
      t += T120;
      h.stepFrame(t);
      h.flushFrameEnd(t + 2);
    }
    assert.equal(pacer.div(), 2, 'pacer locked at div=2');

    // Clear log and advance until next draw beat queues 2-slice slack
    events.length = 0;
    sliceSteps = 0;
    armSlack = true;
    let drawBeatHit = false;
    for (let i = 0; i < 3 && !drawBeatHit; i++) {
      events.length = 0;
      t += T120;
      h.stepFrame(t);
      h.flushFrameEnd(t + 2);
      if (events.some((e) => e === 'draw:2')) drawBeatHit = true;
    }
    assert.equal(drawBeatHit, true, 'expected a draw beat at div=2');
    // Crucial: slack MUST NOT have run on the busy draw beat!
    assert.deepEqual(events.filter((e) => e.startsWith('slack:')), [], 'slack must not run on busy draw beat at div=2');
    assert.equal(lp.stats().slackPending, 1);

    // Next 120 Hz beat is an empty odd (!p.draw) beat -> Slice 1 runs here!
    events.length = 0;
    t += T120;
    h.stepFrame(t);
    h.flushFrameEnd(t + 2);
    assert.deepEqual(events, ['slack:slice1'], 'Slice 1 must run on empty odd (!p.draw) beat');
    assert.equal(lp.stats().slackPending, 1);

    // Next 120 Hz beat is a draw beat -> Slice 2 MUST NOT run on this busy draw beat!
    events.length = 0;
    t += T120;
    h.stepFrame(t);
    h.flushFrameEnd(t + 2);
    assert.equal(events.includes('draw:2'), true);
    assert.equal(events.includes('slack:slice2'), false, 'Slice 2 must wait for next empty beat');

    // Next empty odd beat -> Slice 2 runs cleanly!
    events.length = 0;
    t += T120;
    h.stepFrame(t);
    h.flushFrameEnd(t + 2);
    assert.deepEqual(events, ['slack:slice2']);
    assert.equal(lp.stats().slackPending, 0);

    // Idle fallback: if motion stops on a draw beat while div=2, slack queued on that beat still drains!
    events.length = 0;
    keepGoing = false;
    t += T120;
    lp.later('idle-tail', () => { events.push('slack:idle-tail'); }, 4);
    h.stepFrame(t);
    h.flushFrameEnd(t + 2);
    assert.equal(events.includes('slack:idle-tail'), true, 'slack must drain immediately when loop stops at rest');
  } finally {
    lp.close();
    resetFlags();
  }
});

test('reused afterFrame endInfo object records each frame live handoverMs without sticking on frame 0', () => {
  const h = makeHarness(1000);
  const p = createPerf({ now: h.now });
  const sharedEndInfo = { keepGoing: true, flags: null, knobs: null, skip: false, lateKind: '', cause: '' };
  const lp = createFrameLoop({
    ...h.opts,
    perf: p,
    onHandoverEvent() {},
    beforeFrame() { return { run: true, keepGoing: true }; },
    afterFrame() { return sharedEndInfo; },
  });
  lp.registerStage('noop', () => {}, { order: 10 });
  lp.request('init');

  const handovers = [7.8, 0.9, 1.3, 0.7];
  for (let i = 0; i < handovers.length; i++) {
    const t = 1000 + i * 16.6667;
    h.emitHandover(t, handovers[i]);
    h.stepFrame(t);
  }
  lp.close();

  assert.equal(sharedEndInfo.handoverMs, undefined, 'loop must not mutate caller reused endInfo object');
  const got = p.ring().map((r) => Number(r.handoverMs.toFixed(1)));
  assert.deepEqual(got, handovers, 'perf ring must reflect each frame handoverMs instead of freezing on frame 0');
});

test('loop.setPaused cancels active rAF, blocks new ticks, and resumes cleanly with pacer reset', () => {
  const h = makeHarness(1000);
  let resets = 0;
  let ticks = 0;
  const lp = createFrameLoop({
    ...h.opts,
    pacer: {
      step: (t) => ({ draw: true, stepSec: 1 / 60, t }),
      div: () => 1,
      resetCadence: () => { resets += 1; },
    },
    beforeFrame() { return { run: true, keepGoing: true }; },
    afterFrame() { return { keepGoing: true }; },
  });
  lp.registerStage('count', () => { ticks += 1; }, { order: 1 });
  lp.request('init');

  h.stepFrame(1000);
  h.stepFrame(1016.7);
  assert.equal(ticks, 2);

  // Pausing cancels scheduled rAF and resets cadence
  assert.equal(lp.setPaused(true), true);
  assert.equal(lp.isPaused(), true);
  assert.equal(lp.isActive(), false);
  assert.equal(resets, 1);

  // Calling request while paused stays paused and steps nothing
  lp.request('wake-attempt');
  h.stepFrame(5000);
  assert.equal(ticks, 2);
  assert.equal(lp.isPaused(), true);

  // Resuming resets cadence and re-arms pending animation cleanly
  assert.equal(lp.setPaused(false), false);
  assert.equal(lp.isPaused(), false);
  assert.equal(resets, 2);
  h.stepFrame(5016.7);
  assert.equal(ticks, 3);
  lp.close();
});

test('loop.js reschedules external request() deferred by 13 ms pacer guard without dropping drag frames or breaking 60 Hz lock', () => {
  resetFlags();
  const T120 = 1000 / 120;
  const h = makeHarness(1000);
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', shutter: 2 }));
  let dirty = false;
  const drawnAt = [];

  const lp = createFrameLoop({
    ...h.opts,
    perf: createPerf({ now: h.now }),
    pacer,
    beforeFrame(t) {
      const p = pacer.step(t, { policy: 'catch' });
      if (!p.draw) {
        // Simulate caller with patAnim === false returning keepGoing:false on an odd 120 Hz beat
        return { run: false, keepGoing: false, resetCadence: true };
      }
      if (!dirty) return { run: false, keepGoing: false, resetCadence: true };
      dirty = false;
      return { run: true, pace: p, keepGoing: false };
    },
    afterFrame() { return { keepGoing: false }; },
  });
  lp.registerStage('draw', (ctx) => { drawnAt.push(ctx.t); }, { order: 10 });

  try {
    // Warm up 120 Hz pacer so div=2 and 13.0 ms spacing guard is active
    let t = 1000;
    for (let i = 0; i < 6; i++) {
      dirty = true;
      lp.request('warmup');
      h.stepFrame(t);
      t += T120;
    }
    const baseCount = drawnAt.length;
    const lastWarmDraw = drawnAt[drawnAt.length - 1];

    // Simulate out-of-phase pointermove arriving right after a drawn 60 Hz beat:
    // next rAF is only +8.33 ms after lastWarmDraw (< 13.0 ms guard).
    const oddT = lastWarmDraw + T120;
    dirty = true;
    lp.request('drag');
    h.stepFrame(oddT);
    assert.equal(drawnAt.length, baseCount, 'odd +8.33 ms beat must NOT draw (< 13 ms 60 Hz lock)');
    assert.equal(lp.isActive(), true, 'deferred request() must automatically schedule the next 60 Hz rAF');

    // Very next beat (+16.67 ms >= 13.0 ms) draws the deferred drag update automatically without needing another pointermove!
    const evenT = oddT + T120;
    h.stepFrame(evenT);
    assert.equal(drawnAt.length, baseCount + 1, 'deferred drag update must draw on the next valid 60 Hz slot');
    assert.ok(evenT - lastWarmDraw >= 13.0, '60 Hz draw-spacing guard preserved');
    assert.equal(lp.isActive(), false, 'loop stops cleanly once deferred frame completes with keepGoing:false');

    // Spurious request() when nothing is dirty drains in <= 1 alignment beat and stops (no runaway loop)
    lp.request('spurious');
    h.stepFrame(evenT + T120);
    if (lp.isActive()) h.stepFrame(evenT + 2 * T120);
    assert.equal(lp.isActive(), false, 'idle request stops cleanly after alignment beat');
  } finally {
    lp.close();
    resetFlags();
  }
});

// Fri 11 Dec, 18:19, 532 Clocks on iPad. The count appeared only when Play stopped.
// Check the ink put on the canvas. sync.get().mark.face computes a fresh reading even if the ink is stale.
test('the meter shows skips during Play when every callback draws on a 120 Hz screen', async (t) => {
  const { loop } = await import('../src/loop.js');
  const { createPageMeter } = await import('../src/page-meter.js');
  const h = makeHarness();
  t.mock.method(performance, 'now', h.now);
  t.mock.method(globalThis, 'setTimeout', () => 0); // skip-colour fade after the run
  const pace = { hz: 120, div: 2 };
  const pacer = { hz: () => 120, div: () => 2, drawHz: () => 60 };
  let draw = true, otherWork = 0, notifications = 0;
  loop.configure({ ...h.opts, pacer, beforeFrame: () => ({ run: draw, keepGoing: true, pace }) });
  const paints = [];
  const canvas = {
    setTransform() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
    measureText: (s) => ({ width: s.length * 6 }),
    clearRect() { paints.push(''); },
    fillText(s) { paints[paints.length - 1] += s; },
  };
  const meter = createPageMeter({
    host: 'localhost', fpsCanvas: { getContext: () => canvas },
    getMotionPacer: () => pacer, isDark: () => false, getTimes: () => null,
    getSkipLog: () => ({ onSkipsChanged() { notifications++; } }),
  });
  const unregister = loop.registerStage('test-meter', ({ t }) => {
    meter.recordFrame('pattern', t, pace);
    loop.later('other', () => { otherWork++; });
  });
  try {
    meter.paintLatency(true);
    loop.request('play');
    let painted = 0, paintedAt = 0;
    for (let i = 1; i <= 40; i++) {
      h.stepFrame(1000 + i * 25);
      h.advance(2);
      h.flushFrameEnd();
      const count = meter.syncMon.skips(), late = meter.syncMon.hitches();
      assert.equal(notifications, count, 'the collector remains current');
      if (paints.length > painted) { painted = paints.length; paintedAt = i; }
      assert.ok(i - paintedAt <= 10, `${25 * (i - paintedAt)} ms old: the line is never more than a quarter of a second behind`);
      if (paintedAt === i && i > 6) {
        assert.ok(count > 0 && late > count, count + ' pictures are missing, by ' + late + ' draws that each came half a picture late');
        // (one account: what the rate has less than 60, this first second of Play has in skips. Until Sat 12 Dec 2026 it
        // was 40 from the first frames on, with 8 skips counted in a second where 20 pictures were missing. The count beside
        // the rate is of hitches since Sat 19 Dec 2026, the draws that came late or left a picture out, each once: his ask of
        // 16:23 that day, "the skips and late should probably be unified")
        assert.match(paints.at(-1), new RegExp('^' + (60 - count) + ' fps[*] · ' + late + ' hitch(es)? · '));
      }
    }
    assert.ok(painted >= 5 && paints.length <= 6, 'coalesce skips instead of redrawing on every late frame');
    assert.equal(otherWork, 0, 'no heavy work moved to the busy draw beat');
    // Sat 12 Dec, 17:45. In the last twelve seconds of this Play there
    // was one miss. It must appear on the next handover even if the line
    // just refreshed. Do not wait for a spare beat, hover or Pause.
    for (let i = 1; i <= 20; i++) {
      h.stepFrame(2000 + i * (1000 / 60));
      h.advance(2);
      h.flushFrameEnd();
    }
    const before = meter.syncMon.skips(), late = meter.syncMon.hitches(), told = notifications;
    meter.paintLatency(true);
    h.stepFrame(2000 + 23 * (1000 / 60));
    h.advance(2);
    h.flushFrameEnd();
    const count = meter.syncMon.skips();
    assert.equal(count, before + 2, 'two pictures were left out (three sixtieths of a second between two): one account, skip-account.js');
    assert.equal(meter.syncMon.hitches(), late + 1, 'by one draw');
    assert.match(paints.at(-1), new RegExp(' · ' + (late + 1) + ' hitch(es)? · '));
    assert.equal(notifications, told + 1, 'and the collector is told of them at once');
    assert.equal(otherWork, 0);
    draw = false;
    h.stepFrame(h.now() + 8);
    h.flushFrameEnd();
    assert.equal(otherWork, 1, 'the next empty beat runs the waiting work');
  } finally {
    unregister();
    loop.close();
    meter.fidelity.dispose();
  }
});

test('servicing the last waiting task on a busy beat leaves the idle queue ready', () => {
  const h = makeHarness(), pacer = { div: () => 2 };
  const lp = createFrameLoop({ ...h.opts, pacer, beforeFrame: () => ({ run: false }) });
  try {
    lp.request('play');
    lp.later('meter.paint', () => {});
    assert.equal(lp.cancelLater('meter.paint'), true);
    h.stepFrame(1017);
    assert.equal(lp.isActive(), false);
    let ran = false;
    lp.later('idle', () => { ran = true; });
    h.flushFrameEnd();
    assert.ok(ran, 'idle work no longer waits for a frame that never arrives');
  } finally {
    lp.close();
  }
});

test('LTPO 13.5 ms jittered beat at div=2 draws during overrideActive and after handback while <13.0 ms stays blocked', () => {
  const T120 = 1000 / 120;
  let nowMs = 1000;
  const base = createMotionPacer({ rate: '60hz', now: () => nowMs });
  const pacer = attachFastStepUpPacer(base, { now: () => nowMs });
  for (let i = 0; i < 60; i++) {
    pacer.step(nowMs, { tap: false });
    nowMs += T120;
  }
  assert.equal(pacer.div(), 2, 'established div=2 on 120 Hz');

  const tapRes = pacer.step(nowMs + 14.0, { tap: true });
  assert.equal(tapRes.draw, true, 'tap wakes draw');
  let lastDraw = nowMs + 14.0;
  nowMs = lastDraw;

  nowMs += 13.5;
  const jitterOk = pacer.step(nowMs, { tap: false });
  assert.equal(jitterOk.draw, true, '13.5 ms (>= 13.0 ms) LTPO beat at div=2 must draw during overrideActive');
  lastDraw = nowMs;

  nowMs += 10.0;
  const tooFast = pacer.step(nowMs, { tap: false });
  assert.equal(tooFast.draw, false, '<13.0 ms beat MUST stay blocked under 60hz policy');

  let released = null;
  let prev = lastDraw;
  for (let i = 0; i < 30; i++) {
    prev += 16.67;
    nowMs = prev;
    const r = pacer.step(prev, { tap: false });
    if (i >= 24 && r.draw && !released) released = r;
  }
  assert.ok(released, 'draw occurred after SLOW_RELEASE_STREAK release');
  assert.equal(released.fresh, false, 'handback to base pacer preserves fresh=false continuity');
  assert.ok(released.stepSec > 0.01 && released.stepSec < 0.04, `continuous stepSec on handback, got ${released.stepSec}`);

  nowMs = prev + 13.5;
  const afterHandbackOk = pacer.step(nowMs, { tap: false });
  assert.equal(afterHandbackOk.draw, true, '13.5 ms (>= 13.0 ms) beat draws after handback to baseDiv=2');
  nowMs += 9.0;
  const afterHandbackBlocked = pacer.step(nowMs, { tap: false });
  assert.equal(afterHandbackBlocked.draw, false, '<13.0 ms beat stays blocked after handback to baseDiv=2');
});
