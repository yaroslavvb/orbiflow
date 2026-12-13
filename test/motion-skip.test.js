import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { normalizeCause } from '../src/skip-log-format.js';

const wheel = { wheeling: true, wheelKind: 'pad' };
const motions = { wheel, zoom: { ...wheel, zooming: true }, play: { playing: true }, coast: { coasting: true } };

// Hold just the camera while callbacks and handovers continue on the beat.
// A running fluid still draws those beats. A static print can sit them out.
function run({ motion, hz = 60, div = 1, trust = false, drawStill = true, suppress = false, steps = [0, 0, 18] }) {
  const mon = createSyncMonitor({ targetHz: 60, trust });
  let t = 1000;
  const tracker = createFidelityTracker({ nowFn: () => t });
  if (suppress) tracker.suppress(1000);
  const dtMs = 1000 * div / hz;
  for (const stepPx of [...Array(14).fill(6), ...steps]) {
    t += dtMs;
    const moving = stepPx > 0, drew = moving || drawStill;
    const s = drew ? mon.frame('pattern', t, hz, div) : mon.idle(t);
    if (drew && trust) mon.presented(s, t + 20);
    const r = tracker.sampleDragCadence({ ...motion, zooming: motion.zooming && moving, moving, stepPx, dtMs, t });
    mon.noteDragFrame(t, { holding: false, moving, drew, stepPx, jerk: r.jerk, stall: r.stall });
  }
  return { mon, t };
}

// (one run in the log, and by his rule of Fri 11 Dec 2026, 21:52, "If it's 59 frames per second, then every [second] I
// expect a skip", as many skips as pictures it left out: skip-account.js)
test('a frozen camera catching up on punctual frames is one entry, and a skip for each picture left out, even without a held pointer', () => {
  for (const [mode, motion] of Object.entries(motions)) {
    for (const [hz, div] of [[60, 1], [120, 2]]) for (const drawStill of [true, false]) {
      for (const steps of [[0, 12], [0, 0, 18]]) {
        const { mon } = run({ motion, hz, div, drawStill, steps });
        const st = mon.stats();
        assert.equal(st.skips, steps.length - 1, `${mode} at ${hz}/${div} Hz, drew still frames ${drawStill}, steps ${steps}`);
        assert.equal(mon.fpsLine(), 60 - st.skips, 'and the rate says the same');
        assert.equal(st.events.length, 1);
        assert.deepEqual(st.events[0].kinds, ['cadence']);
        assert.equal(st.events[0].refreshes, steps.length - 1);
        assert.equal(normalizeCause(st.events[0]), mode + '-cadence');
        assert.equal(st.clockSkips, 0);
        assert.equal(st.screenSkips, 0);
      }
    }
  }
});

test('no camera skip for a speed change alone, discrete input, interrupted motion or a sub-budget gap', () => {
  for (const motion of Object.values(motions)) {
    for (const steps of [[6, 6, 6], [6, 20, 6], [0, 0, 6], [0, 0, 0, 0, 30], [0, 0, 0]]) {
      assert.equal(run({ motion, steps }).mon.skips(), 0);
    }
    assert.equal(run({ motion, suppress: true }).mon.skips(), 0);
    assert.equal(run({ motion, hz: 120, steps: [0, 12] }).mon.skips(), 0);
  }
  for (const motion of [{}, { sliding: true }, { ...wheel, wheelKind: 'mouse' }, { ...wheel, wheelKind: 'mouse', zooming: true }]) {
    assert.equal(run({ motion }).mon.skips(), 0);
  }
});

test('handover, trusted presentation and camera reports of one missed picture merge without a negative display count', () => {
  const { mon, t } = run({ motion: wheel, steps: [0, 12] });
  assert.equal(mon.skips(), 1);
  mon.handed(t + 16, 10);
  assert.equal(mon.skips(), 2, 'the picture after the freeze missed its refresh too');
  assert.equal(mon.stats().events.length, 1);
  assert.deepEqual(mon.lastEvent().kinds, ['cadence', 'late']);
  assert.equal(mon.stats().screenSkips, 0);
  const trusted = run({ motion: motions.play, trust: true, steps: [0, 12] });
  const s = trusted.mon.frame('pattern', trusted.t + 1000 / 60, 60, 1);
  trusted.mon.presented(s, trusted.t + 20);
  assert.equal(trusted.mon.skips(), 1);
  assert.deepEqual(trusted.mon.lastEvent().kinds, ['cadence', 'lost']);
  const shown = run({ motion: wheel, trust: true, steps: [6] });
  const at = shown.t + 1000 / 60;
  const late = shown.mon.frame('pattern', at, 60, 1);
  shown.mon.presented(late, shown.t + 20);
  shown.mon.noteDragFrame(at, { moving: true, stall: { mode: 'wheel', gapMs: 33.3 } });
  assert.equal(shown.mon.skips(), 1);
  assert.equal(shown.mon.stats().inTimeSkips, 0, 'a camera freeze is not solely a missed presentation');
});

test('an external display is timed by its own refresh, with one skip across duplicate reports and streams', () => {
  for (const [display, pacer] of [[60, 120], [120, 60]]) {
    const mon = createSyncMonitor({ targetHz: 60 });
    const frame = i => 1000 + i * 1000 / 60;
    for (let i = 0; i < 25; i++) {
      mon.frame('pattern', frame(i), pacer, pacer / 60);
      mon.frame('surface', frame(i), pacer, pacer / 60);
    }
    const at = frame(11) + 2.5 * 1000 / display;
    assert.equal(mon.screen(at, 1, 'held', display), true);
    assert.equal(mon.screen(at, 1, 'lost', display), true);
    assert.equal(mon.lastEvent().first, 11);
    assert.equal(mon.lastEvent().refreshes, 1);
    assert.equal(mon.skips(), 1);
    mon.reset();
    assert.equal(mon.screen(at, 1, 'held', display), false);
    assert.equal(mon.skips(), 0);
  }
});
