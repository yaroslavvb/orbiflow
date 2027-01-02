import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_IDLE_SLEEP_MS,
  DEFAULT_UNFOCUSED_IDLE_MS,
  parseIdleSleepMs,
  createIdleSleepController,
  createUnfocusedIdleController,
} from '../src/idle-sleep.js';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

test('the press that wakes the page is told from the next one (n-1220-200335): by a pointer, a finger, a key, and a click into a window that lay behind another', () => {
  const win = makeFakeTarget(), doc = makeFakeTarget(), timers = makeFakeTimers();
  doc.hidden = false;
  doc.hasFocus = () => true;
  const ctrl = createIdleSleepController({ timeoutMs: 300_000, win, doc, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, now: timers.now });
  const sleep = () => { timers.advanceBy(300_000); assert.equal(ctrl.isSleeping(), true); };
  win.emit('pointerdown');
  assert.equal(ctrl.wokenByPress(), false, 'awake');
  for (const [name, events] of [['a mouse', ['pointerdown']], ['a finger', ['pointerdown', 'touchstart']], ['a key', ['keydown']]]) {
    sleep();
    for (const type of events) win.emit(type);
    assert.deepEqual([ctrl.isSleeping(), ctrl.wokenByPress()], [false, true], name);
    timers.advanceBy(5); win.emit(events[0]);
    assert.equal(ctrl.wokenByPress(), false, `${name}: the next press, however soon`);
  }
  // the press is over soon after it is let go: a click that comes with none of its own (a screen reader's) is not that press
  for (const [down, up] of [['pointerdown', 'pointerup'], ['pointerdown', 'pointercancel'], ['keydown', 'keyup']]) {
    sleep();
    win.emit(down); timers.advanceBy(3000); assert.equal(ctrl.wokenByPress(), true, `${down}, held`);
    win.emit(up); timers.advanceBy(5); assert.equal(ctrl.wokenByPress(), true, `${up}, and its click`);
    timers.advanceBy(1000); assert.equal(ctrl.wokenByPress(), false, `a second after ${up}`);
  }
  // the window's focus wakes the page a moment before the click that brought it reaches the page
  sleep();
  win.emit('focus'); timers.advanceBy(40); win.emit('pointerdown');
  assert.equal(ctrl.wokenByPress(), true);
  sleep();
  win.emit('focus'); timers.advanceBy(2000); win.emit('pointerdown');
  assert.equal(ctrl.wokenByPress(), false, 'a press two seconds after the window came back is a press');
  // a wheel wakes the page and presses nothing
  sleep();
  win.emit('wheel'); win.emit('pointerdown');
  assert.equal(ctrl.wokenByPress(), false);
  ctrl.close();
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

// Found while the telemetry's fixes were joined (24 Dec 2026): under the Clocks, which never rest, and under Play the page that slept asked
// itself every fifth of a second whether the Surface might be made ready (page-boot.js), three times a second whether the catalog's next
// sheet might be made (famous-warm.js), and twice a second whether the card of Time + Color might (tc-ui.js).
// (And up to Thu 31 Dec 2026 the picture that stood meanwhile was the last moving one, under Play smeared by its way: a sixth of the pixels of ∗642 in the Commas.)
test('a page that sleeps asks nothing of its loop until it is touched, though what was up never rested, and the picture that stays is at rest', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-asleep-')), env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  try {
    const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
    assert.equal(build.status, 0, build.stderr);
    const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), mark = (words) => ({ act: 'mark', words }), sleeping = { act: 'run', js: 'return o.idleSleep.get().sleeping' }, smeared = { act: 'run', js: 'return o.motion.get().lastBlur' }, time = { act: 'run', js: 'return [{ jets: () => o.jets().clock, waves: () => o.waves().t, clocks: () => o.clocks().t }[o.state().print]?.() ?? null, o.jetsTurn().solve.left]' };
    // (it falls asleep after so many of these as `after` says, a sixtieth of a second each, and draws on for some 70 more. What had been set to come once a little later has come and gone by the mark. Where time turns round the flow is solved for beforehand, for
    //  some seconds, and that stands too)
    for (const [address, after = 300] of [['#k=532&print=clocks'], ['#k=*642&print=commas&play=1'], ['#k=532&print=clocks&play=1'], ['#k=*442&print=jets&play=1'], ['#k=*442&print=jets&tc=c2.0.0.1_t2.0.0.r0', 90], ['#k=532&print=waves&play=1']]) {
      const walk = { id: 'asleep', device: 'laptop', person: true, address: `?idleSleep=${after / 60}${address}`, theme: 'dark',
        steps: [...rest(after - 20), smeared, ...rest(30), time, ...rest(170), time, sleeping, smeared, mark('asleep'), ...rest(180), mark('touched'), sleeping, { act: 'wheel', x: 0.55, y: 0.45, dx: 20, dy: 10 }, ...rest(60), sleeping] };
      const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk });
      assert.equal(fell, undefined);
      const [was, then, stands, ...rests] = lines.filter((l) => l.startsWith('  gives ')).map((l) => JSON.parse(l.slice(8)));
      assert.deepEqual([was, ...rests], [/play=1/.test(address), true, false, true, false], address);
      assert.ok(then[0] === null || then[0] > 0, `${address}: its time went on, ${then}`); assert.deepEqual(stands, then, `${address}: and the print stands from the moment on in which the page fell asleep`);
      if (after < 300) { assert.ok(then[1] > 0, `${address}: in the middle of a solve, ${then}`); continue; }      // (the bar of that goes on by a timer of its own)
      const asleep = lines.indexOf('-- asleep'), touched = lines.indexOf('-- touched'), runs = (part) => part.filter((l) => /^(timeout|interval|task|idle|frame) \d+ runs/.test(l)).length;
      assert.equal(runs(lines.slice(asleep, touched)), 0, `${address}: in three seconds of sleep`);
      assert.ok(runs(lines.slice(touched)) > 60, `${address}: awake again`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
