import test from 'node:test';
import assert from 'node:assert/strict';
import { createSkipLogger } from '../src/skip-log.js';

// Sat 12 Dec 18:08, 13504. A redraw of the Jets after contact does not mean the picture moved.
function cameraRig(t, chart = 'riemann', kind = 'E', sig = '3•') {
  let time = 2200, frames = 0, painting = false;
  const target = new EventTarget();
  const log = createSkipLogger({
    now: () => 10_000 + time, perfNow: () => time,
    getSync: () => ({ frames, skips: 0 }), getFidelity: () => ({ pops: 0 }),
    getView: () => ({ sig, chart, kind, print: 'jets', mode: 'pattern' }),
    storage: null, sessionStorage: null, attachLifecycle: false, visitDwellMs: 0, batchDelayMs: 0, idleFlushDelayMs: 0,
  });
  log.attachGestureCapture({ patternEl: target, getPatternRect: () => ({ left: 0, top: 0, width: 936, height: 864 }), isPainting: () => painting });
  log.onViewChange('init');
  t.after(() => log.close());
  return {
    log,
    paint: () => { painting = true; },
    event(type, at, x = 300, ptr = 'touch', late = 0) {
      time = at + late;
      const ev = Object.assign(new Event(type), { pointerId: 1, pointerType: ptr, clientX: x, clientY: 280, deltaX: 12, deltaY: 0 });
      Object.defineProperty(ev, 'timeStamp', { value: at });
      target.dispatchEvent(ev);
    },
    draw(at, px, turn) { time = at; frames++; log.noteFrameRendered(); log.noteCameraFrame(px, turn); },
    trace: () => log.flush('manual').trace,
  };
}

test('3• Riemann Jets waits for the first changed camera frame and includes time spent before dispatch', t => {
  const { log, event, draw, trace } = cameraRig(t);
  event('pointerdown', 2278);
  draw(2290, 0);
  event('pointermove', 2300, 295, 'touch', 100);
  draw(2410, 0);
  assert.equal(log.api().cameraStart(), null);
  event('pointermove', 2425, 260);
  draw(2615.4, 12);
  draw(2620, 18);
  event('pointerup', 2621, 260);
  const first = log.api().cameraStart();
  assert.equal(first.op, 'drag');
  assert.equal(first.firstFrameMs, 315.4);
  assert.equal(first.dispatchMs, 100);
  const step = trace().find(s => s.op === 'drag');
  assert.equal(step.actualMs, 315.4);
  assert.equal(step.ms, 100);
});

test('tap, paint, cancelled gesture and a changed view cannot leave a stale start', t => {
  const { log, event, draw, paint } = cameraRig(t);
  event('pointerdown', 2210); event('pointermove', 2220, 299); event('pointerup', 2230, 299);
  draw(2250, 20);
  event('pointerdown', 2260); event('pointermove', 2270, 250); event('pointercancel', 2275, 250);
  draw(2280, 10);
  event('pointerdown', 2290); event('pointermove', 2300, 250); log.onViewChange('tab'); draw(2310, 10);
  event('pointerup', 2320, 250);
  paint();
  event('pointerdown', 2400); event('pointermove', 2450, 260); draw(2470, 40); event('pointerup', 2490, 260);
  assert.equal(log.api().cameraStart(), null);
});

test('first change survives an early lift and measures wheel and Play independently on all three geometries', t => {
  for (const [kind, chart, sig] of [['E', 'riemann', '3•'], ['H', 'disc', '433'], ['S', 'globe', '532']]) {
    const { log, event, draw, trace } = cameraRig(t, chart, kind, sig);
    for (const [i, ptr] of ['touch', 'pen', 'mouse'].entries()) {
      const at = 2250 + i * 100;
      event('pointerdown', at, 300, ptr);
      event('pointermove', at + 10, 280, ptr);
      event('pointerup', at + 15, 280, ptr);
      draw(at + 25, 5);
      assert.equal(log.api().cameraStart().firstFrameMs, 15);
    }
    event('wheel', 2600); draw(2605, 0); draw(2612, 5);
    assert.equal(log.api().cameraStart().firstFrameMs, 12);
    log.recordEvent('play', { to: 'on', startedAt: 2610 });
    if (chart === 'riemann') draw(2630, 0, 0.019);
    else draw(2630, 2);
    assert.equal(log.api().cameraStart().firstFrameMs, 20);
    const steps = trace();
    assert.deepEqual(steps.filter(s => s.op === 'drag').map(s => s.actualMs), [15, 15, 15]);
    assert.equal(steps.find(s => s.op === 'wheel').actualMs, 12);
    assert.equal(steps.find(s => s.op === 'play').actualMs, 20);
  }
});
