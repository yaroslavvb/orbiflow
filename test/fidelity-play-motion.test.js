// Continuous Play on H, E and S: ordinary steps, interrupted drawing,
// repeated holds and centred turns, with pause, speed and timing controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCameraFidelityMotion, createFidelityTracker } from '../src/fidelity.js';
import { defaultRiemannView, RING_KAPPA } from '../src/euclid-chart.js';
import { DEVICES } from '../tools/lib/devices.mjs';

function stream(hz = 60) {
  let t = 1000;
  const dtMs = 1000 / hz;
  const meter = createFidelityTracker({ nowFn: () => t });
  function step(dxPx, opts = {}, elapsed = dtMs) {
    t += elapsed;
    return meter.sampleDragCadence({ t, dtMs, dxPx, stepPx: Math.abs(dxPx), moving: !!dxPx, playing: true, ...opts });
  }
  function steady(speed = 1.35) {
    for (let i = 0; i < 14; i++) step(speed);
  }
  return { meter, step, steady, dtMs, events: () => meter.get().anomalies };
}

test('Play resumes at ordinary speed after a hold or repeated missed steps without claiming a display skip', () => {
  for (const hz of [60, 120]) for (const speed of [0.72, 1.35, 5.75]) for (const draws of [true, false]) {
    for (const repeated of [false, true]) {
      const { meter, step, steady, dtMs, events } = stream(hz);
      steady(speed);
      for (let i = 0; i < 3; i++) {
        step(0, { drew: draws });
        if (repeated && i < 2) step(speed);
      }
      assert.equal(events().length, 0);
      const recovery = step(speed);
      assert.ok(!recovery.stall && !recovery.jerk);
      assert.equal(meter.pops(), 0);
      const [event] = events();
      assert.equal(event.kind, 'visual-stall');
      assert.equal(event.source, repeated ? 'repeated' : 'resumed');
      assert.equal(event.heldFrames, repeated ? 1 : 3);
      assert.equal(event.durationMs, Math.round(dtMs * event.heldFrames));
      assert.equal(event.streak, 3);
    }
  }
});

test('a non-drawing fourth beat does not discard a Play hold while Jets keeps drawing', () => {
  for (const hz of [60, 120]) for (let skipped = 0; skipped < 4; skipped++) {
    const { step, steady, dtMs, events } = stream(hz);
    steady();
    for (let i = 0; i < 4; i++) step(0, { drew: i !== skipped });
    assert.equal(events().length, 0);
    for (let i = 0; i < 18; i++) step(0);
    assert.equal(events().length, 1);
    assert.equal(events()[0].heldFrames, 5);
    assert.equal(events()[0].durationMs, Math.round(5 * dtMs));
  }
});

test('short holds require uninterrupted steady Play and corroborated recovery', () => {
  for (const control of ['pause', 'suppress', 'slide', 'coast', 'no draws', 'slow', 'ease', 'turn', 'late', 'short', 'creep']) {
    const { step, steady, meter, events } = stream();
    const speed = control === 'slow' ? 0.4 : 2;
    steady(speed);
    if (control === 'ease') for (const x of [1.7, 1.2, 0.8, 0.45]) step(x);
    step(0);
    if (control === 'suppress') meter.suppress(250);
    step(control === 'creep' ? 0.12 : 0, {
      playing: control !== 'pause', sliding: control === 'slide', coasting: control === 'coast',
    });
    if (control !== 'short') step(0);
    step(control === 'turn' ? -speed : speed, { drew: control !== 'no draws' }, control === 'late' ? 50 : undefined);
    assert.equal(events().length, 0, control);
  }
});

const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rosetteView = defaultRiemannView('rosette');
function rotations(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [
    { kind: 'H', chart: 'disc', frameAccH: [Math.cos(a / 2), Math.sin(a / 2), 0, 0, 0] },
    { kind: 'E', chart: 'plane', frameAccE: [c, s, 0, 0] },
    { kind: 'E', chart: 'ring', euclidSubtype: 'frieze', frameAccE: [1, 0, RING_KAPPA * a, 0] },
    { kind: 'E', chart: 'riemann', euclidSubtype: 'rosette', frameAccE: [c, s, 0, 0],
      riemannView: rosetteView, prevRiemannView: rosetteView },
    { kind: 'S', chart: 'disc', sphereView: [c, -s, 0, s, c, 0, 0, 0, 1], prevSphereView: identity },
  ];
}

test('centred H, E and S turns retain their direction through cadence without moving the projected centre', () => {
  for (const { viewport: { width: W, height: H } } of DEVICES) {
    const turns = a => rotations(a).map(opts => computeCameraFidelityMotion({ W, H, ...opts }));
    const ahead = turns(0.012), back = turns(-0.012);
    for (const [i, motion] of ahead.entries()) {
      const { step, events } = stream();
      const spin = ({ flowPx, turnPx }) => step(0, { moving: true, stepPx: Math.max(flowPx, Math.abs(turnPx)), turnPx });
      assert.ok(Math.hypot(...motion.shiftUv) < 1e-8);
      assert.ok(Math.abs(motion.turnPx) > 0.7);
      for (let j = 0; j < 16; j++) spin(motion);
      assert.equal(events().length, 0);
      assert.equal(spin(back[i]).jerk, true);
      assert.equal(events()[0].headingJump, true);
    }
    const { step, events } = stream();
    const rosette = ahead[3];
    assert.ok(rosette.flowPx < 0.01 && Math.abs(rosette.rotRad) < 1e-8);
    for (let j = 0; j < 12; j++) step(0, { moving: true, stepPx: rosette.turnPx, turnPx: rosette.turnPx });
    for (let j = 0; j < 4; j++) step(0);
    assert.equal(events()[0].kind, 'visual-stall');
  }
});

test('steady Play reports a short step and matching jump after normal speed returns', () => {
  for (const hz of [60, 120]) for (const fraction of [0.1, 0.5]) for (const turn of [false, true]) {
    const { step, events, meter } = stream(hz);
    const advance = u => turn ? step(0, { stepPx: u * 8, moving: true, turnPx: u * 8 }) : step(u * 8);
    for (let i = 0; i < 25; i++) advance(1);
    advance(fraction);
    advance(2 - fraction);
    assert.equal(meter.pops(), 0);
    const confirmed = advance(1);
    assert.ok(confirmed.jerk && !confirmed.stall);
    advance(1);
    assert.equal(meter.pops(), 0);                                   // (it reads no picture: a pop is one that steps)
    const [event] = events();
    assert.equal(event.kind, 'motion-cadence-jerk');
    assert.equal(event.sawtooth, true);
    assert.equal(event.prevStepPx, fraction * 8);
    assert.equal(event.stepPx, (2 - fraction) * 8);
    assert.equal(event.emaPx, 8);
  }
});

test('small variations, deliberate speed changes, no draw, pauses and late clocks are not Play recovery pops', () => {
  for (const control of ['small', 'ease', 'sustained', 'pause', 'slide', 'coast', 'suppress', 'late', 'no draw']) {
    const { step, steady, events, meter } = stream();
    const speed = control === 'small' ? 2 : 8;
    steady(speed);
    step(speed / 2, { drew: control !== 'no draw', playing: control !== 'pause', sliding: control === 'slide',
      coasting: control === 'coast' }, control === 'late' ? 29 : undefined);
    if (control === 'suppress') meter.suppress(200);
    step(speed * (control === 'ease' ? 0.8 : 1.5));
    for (let i = 0; i < 5; i++) step(speed * (control === 'sustained' ? 1.5 : 1));
    assert.equal(events().length, 0, control);
    assert.equal(meter.pops(), 0, control);
  }
});
