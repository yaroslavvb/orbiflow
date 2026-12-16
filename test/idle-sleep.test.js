import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_IDLE_SLEEP_MS,
  DEFAULT_UNFOCUSED_IDLE_MS,
  parseIdleSleepMs,
  createIdleSleepController,
  createUnfocusedIdleController,
} from '../src/idle-sleep.js';

function makeFakeTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      let arr = listeners.get(type);
      if (!arr) { arr = []; listeners.set(type, arr); }
      arr.push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    emit(type, ev = {}) {
      const arr = listeners.get(type);
      if (!arr) return;
      for (const fn of [...arr]) fn({ type, ...ev });
    },
    count: (type) => (listeners.get(type) ? listeners.get(type).length : 0),
  };
}

function makeFakeTimers() {
  let nextId = 1;
  let nowMs = 10_000;
  const tasks = new Map();
  return {
    now: () => nowMs,
    setTimeout(fn, delay) {
      const id = nextId++;
      tasks.set(id, { id, fn, at: nowMs + Math.max(0, delay) });
      return { id, unref() {} };
    },
    clearTimeout(handle) {
      if (handle && typeof handle === 'object') tasks.delete(handle.id);
    },
    advanceBy(ms) {
      const target = nowMs + ms;
      while (true) {
        let next = null;
        for (const t of tasks.values()) {
          if (t.at <= target && (!next || t.at < next.at)) next = t;
        }
        if (!next) break;
        nowMs = next.at;
        tasks.delete(next.id);
        next.fn();
      }
      nowMs = target;
    },
    pendingCount: () => tasks.size,
  };
}

test('parseIdleSleepMs handles default 5 min, disable flags, seconds, and ms', () => {
  assert.equal(DEFAULT_IDLE_SLEEP_MS, 300_000);
  assert.equal(DEFAULT_UNFOCUSED_IDLE_MS, 300_000);
  assert.equal(parseIdleSleepMs('', ''), 300_000);
  assert.equal(parseIdleSleepMs('?idleSleep=0', ''), 0);
  assert.equal(parseIdleSleepMs('?idleSleep=off', ''), 0);
  assert.equal(parseIdleSleepMs('', '#k=24i&idleSleep=false'), 0);
  assert.equal(parseIdleSleepMs('?idleSleep=120', ''), 120_000);
  assert.equal(parseIdleSleepMs('?idleSleep=500ms', ''), 500);
  assert.equal(parseIdleSleepMs('?idleSleep=300', '#idleSleep=15'), 15_000);
  assert.equal(parseIdleSleepMs('?idleSleep=invalid', ''), 300_000);
});

test('createIdleSleepController sleeps after 5 min even while focused, and wakes cleanly on user input', () => {
  const win = makeFakeTarget();
  const doc = makeFakeTarget();
  doc.hidden = false;
  doc.hasFocus = () => true;
  const timers = makeFakeTimers();
  const events = [];

  const ctrl = createIdleSleepController({
    timeoutMs: 300_000,
    win,
    doc,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    now: timers.now,
    moveThrottleMs: 10_000,
    onSleep: (info) => events.push(['sleep', info.reason, Math.round(info.afterMs), info.focused]),
    onWake: (info) => events.push(['wake', info.reason, info.focused]),
  });

  // Focused window arms immediately
  assert.equal(ctrl.isFocused(), true);
  assert.equal(ctrl.isSleeping(), false);
  assert.equal(timers.pendingCount(), 1);

  // Throttled pointermove while focused & awake resets the 5-min countdown
  timers.advanceBy(200_000);
  win.emit('pointermove');
  assert.equal(ctrl.isSleeping(), false);
  timers.advanceBy(200_000); // only 200s since move -> still awake
  assert.equal(ctrl.isSleeping(), false);

  // Full 300s with no user input puts focused window to sleep
  timers.advanceBy(105_000);
  assert.equal(ctrl.isSleeping(), true);
  assert.deepEqual(events, [['sleep', 'timeout', 300_000, true]]);

  // Passive pointermove does NOT wake a sleeping window
  win.emit('pointermove');
  assert.equal(ctrl.isSleeping(), true);

  // Explicit user input wakes immediately and re-arms
  win.emit('pointerdown');
  assert.equal(ctrl.isSleeping(), false);
  assert.deepEqual(events, [['sleep', 'timeout', 300_000, true], ['wake', 'pointerdown', true]]);
  assert.equal(timers.pendingCount(), 1);

  // Second sleep cycle: keydown and wheel wake cleanly
  timers.advanceBy(300_000);
  assert.equal(ctrl.isSleeping(), true);
  win.emit('keydown');
  assert.equal(ctrl.isSleeping(), false);
  assert.equal(ctrl.stats().wakeCount, 2);

  timers.advanceBy(300_000);
  assert.equal(ctrl.isSleeping(), true);
  win.emit('wheel');
  assert.equal(ctrl.isSleeping(), false);
  assert.equal(ctrl.stats().wakeCount, 3);

  ctrl.close();
  assert.equal(timers.pendingCount(), 0);
});

test('createUnfocusedIdleController sleeps after timeout while unfocused, preserves remaining time across blur, and wakes on focus/visibility/input', () => {
  const win = makeFakeTarget();
  const doc = makeFakeTarget();
  let focusedNow = true;
  doc.hidden = false;
  doc.hasFocus = () => focusedNow;
  const timers = makeFakeTimers();
  const events = [];

  const ctrl = createUnfocusedIdleController({
    timeoutMs: 300_000,
    win,
    doc,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    now: timers.now,
    moveThrottleMs: 10_000,
    onSleep: (info) => events.push(['sleep', info.reason, Math.round(info.afterMs)]),
    onWake: (info) => events.push(['wake', info.reason, info.focused]),
  });

  // 200s idle while focused, then blur -> only 100s left, NOT another 300s
  timers.advanceBy(200_000);
  focusedNow = false;
  win.emit('blur');
  assert.equal(ctrl.isFocused(), false);
  assert.equal(ctrl.isSleeping(), false);
  timers.advanceBy(99_000);
  assert.equal(ctrl.isSleeping(), false);
  timers.advanceBy(1_000);
  assert.equal(ctrl.isSleeping(), true);
  assert.deepEqual(events, [['sleep', 'timeout', 300_000]]);

  // Focus wakes immediately
  focusedNow = true;
  win.emit('focus');
  assert.equal(ctrl.isSleeping(), false);
  assert.deepEqual(events, [['sleep', 'timeout', 300_000], ['wake', 'focus', true]]);

  // Hidden tab also sleeps after timeout, and becoming visible wakes it
  focusedNow = false;
  doc.hidden = true;
  doc.emit('visibilitychange');
  timers.advanceBy(300_000);
  assert.equal(ctrl.isSleeping(), true);
  doc.hidden = false;
  focusedNow = true;
  doc.emit('visibilitychange');
  assert.equal(ctrl.isSleeping(), false);
  assert.equal(ctrl.stats().wakeCount, 2);

  ctrl.close();
  assert.equal(timers.pendingCount(), 0);
});

test('createIdleSleepController disables automatic sleep when timeoutMs is 0', () => {
  const win = makeFakeTarget();
  const doc = makeFakeTarget();
  doc.hidden = false;
  doc.hasFocus = () => true;
  const timers = makeFakeTimers();
  let sleeps = 0;

  const ctrl = createIdleSleepController({
    timeoutMs: 0,
    win,
    doc,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    now: timers.now,
    onSleep: () => { sleeps += 1; },
  });

  assert.equal(timers.pendingCount(), 0);
  timers.advanceBy(600_000);
  assert.equal(sleeps, 0);
  assert.equal(ctrl.isSleeping(), false);
  ctrl.close();
});
