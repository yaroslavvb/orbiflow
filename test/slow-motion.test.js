import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFidelityTracker } from '../src/fidelity.js';

const stream = (options = {}) => {
  let t = 1000;
  const meter = createFidelityTracker({nowFn: () => t});
  function step(x, y = 0, dtMs = 1000/60, extra = {}) {
    t += dtMs;
    return meter.sampleDragCadence({ t, dtMs, stepPx: Math.hypot(x,y), dxPx:x, dyPx:y,
      moving: !!(x || y), ...options, ...extra });
  }
  return {meter, step};
};
// (an uneven step of the camera is an anomaly and no pop: it reads no picture)
const jerks = (meter) => meter.get().anomalies.filter(a => a.kind === 'motion-cadence-jerk');

for (const mode of ['playing','coasting']) {
  test(mode+' detects a change of heading at unchanged speed and a short freeze below the old eight-pixel threshold', () => {
    // Include the projected pace of the recorded 642, 25∞ and rosette runs.
    for (const speed of [0.72, 1.349, 2, 2.944, 5.755]) for (const hz of [60,120]) for (const rev of [false,true]) for (const sign of [-1,1]) {
      const {meter, step} = stream({[mode]:true});
      const dt = 1000/hz;
      for (let i=0;i<14;i++) step(speed*sign,0,dt);
      assert.equal(jerks(meter).length,0);
      if (!rev) step(0,0,dt);
      const result = step((rev?-1:2)*speed*sign,0,dt);
      assert.equal(result.jerk,true);
      assert.equal(meter.pops(),0);
      const [event] = jerks(meter);
      assert.ok(event);
      assert.equal(!!event.headingJump,rev);
      assert.equal(!!event.freezeJump,!rev);
    }
  });
  test(mode+' ignores ordinary arcs, the actual end of a glide, a quiet interval and recovery after a longer frame', () => {
    const {meter,step} = stream({[mode]:true});
    for (let i=0;i<120;i++) {
      const a = i*0.12, v = 4*Math.exp(-i/30);
      step(Math.cos(a)*v,Math.sin(a)*v);
    }
    for (let i=0;i<40;i++) step(0);
    for (let i=0;i<20;i++) step(2);
    step(4,0,1000/30);
    meter.suppress(500);
    step(-2);
    assert.equal(jerks(meter).length,0);
  });
}
test('manual direction changes and a transition into Play start fresh', () => {
  for (const opts of [{holding:true},{wheeling:true},{zooming:true},{sliding:true}]) {
    const {meter,step} = stream();
    for (let i=0;i<14;i++) step(2,0,16,opts);
    step(-2,0,16,opts);
    step(2,0,16,{playing:true});
    assert.equal(jerks(meter).length,0);
  }
});
