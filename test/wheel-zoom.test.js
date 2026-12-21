import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { attachPatternGestures } from '../src/pattern-gestures.js';
import { WHEEL } from '../src/wheel-kind.js';
import { makeModel, pan, shift } from '../src/model.js';
import { chartGeom, unproject, project, uhpBorelMotion, uhpAnchorZoom, UHP_ZOOM_MIN } from '../src/chart.js';
import { euclidChartGeom, unprojectEuclid, projectEuclid, defaultRiemannView } from '../src/euclid-chart.js';
import { flatFit } from '../src/euclidean.js';
import { fromDisc, apply, inv } from '../src/hyp.js';
import { invMove } from '../src/flat.js';

function makeWheelRig(opts = {}) {
  const listeners = new Map();
  const canvas = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    setPointerCapture() {},
  };
  const zooms = [];
  const pans = [];
  const turns = [];
  let panEnds = 0;
  let motions = 0;
  const D = {
    kind: opts.kind || 'E',
    chart: opts.chart || 'disc',
    scaleE: 100,
    lockY: !!opts.lockY,
    toPoint: (x, y) => ({ z: [(x - 200) / 100, -(y - 200) / 100], p: [(x - 200) / 100, -(y - 200) / 100, 1] }),
  };
  const rect = { left: 10, top: 20, width: 400, height: 400 };
  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: () => rect,
      invalidateRect: () => {},
      getRpx: () => 200,
      getCx: () => 200,
      getCy: () => 200,
      geom: () => ({ S: 100, Rpx: 200, cx: 200, y0: 200, originScale: 100 }),
      scaleAt: () => 100,
    },
    {
      onPan: (from, to) => { pans.push({ from, to }); },
      onPanEnd: () => { panEnds++; },
      onMotion: () => { motions++; },
      onTurn: (p, a) => { turns.push({ p, a }); },
      onZoom: (factor, x, y, twin, source) => { zooms.push({ factor, log: Math.log(factor), x, y, source }); },
    },
  );
  return {
    D,
    zooms,
    pans,
    turns,
    get panEnds() { return panEnds; },
    get motions() { return motions; },
    wheel(ev) {
      return D.wheel({
        clientX: 210,
        clientY: 220,
        deltaMode: 0,
        deltaX: 0,
        preventDefault() {},
        ...ev,
      });
    },
  };
}

function runSchedule(rig, events, dt, maxMs = 2500, useOverride = true) {
  const steps = [];
  let ei = 0;
  let t = 0;
  for (let frame = 0; t <= maxMs; frame++) {
    while (ei < events.length && events[ei].t <= t + 1e-9) {
      rig.wheel({ ...events[ei].ev, timeStamp: events[ei].t });
      ei++;
    }
    const before = rig.zooms.length;
    const active = rig.D.step(t, useOverride ? dt : NaN);
    let frameLog = 0;
    for (let i = before; i < rig.zooms.length; i++) frameLog += rig.zooms[i].log;
    steps.push({ t, log: frameLog, active });
    if (ei >= events.length && !active && frame > 0) break;
    t += dt;
  }
  return steps;
}

test('a wheel keeps its source through the eased tail without labeling the next independent zoom', () => {
  for (const ev of [{ deltaY: -4, wheelDeltaY: 120 }, { deltaY: -16, ctrlKey: true }]) {
    const rig = makeWheelRig({ kind: 'H' });
    const steps = runSchedule(rig, [{ t: 0, ev }], 1000 / 60);
    assert.ok(steps.some(s => s.t > 120 && s.log !== 0));
    assert.ok(rig.zooms.every(z => z.source === 'wheel'));
    rig.zooms.length = 0;
    rig.D.zoomBy(0.12);
    runSchedule(rig, [], 1000 / 60);
    assert.ok(rig.zooms.length && rig.zooms.every(z => z.source !== 'wheel'));
  }
});

test('discrete mouse-wheel notches 80ms apart glide smoothly without per-notch step-jerks at 60Hz and 120Hz', () => {
  for (const dt of [16.6667, 8.3333]) {
    const rig = makeWheelRig({ kind: 'E' });
    const nNotches = 10;
    const events = Array.from({ length: nNotches }, (_, i) => ({
      t: i * 80,
      ev: { deltaY: -4.000244140625, wheelDeltaY: 120 },
    }));
    const steps = runSchedule(rig, events, dt);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    assert.ok(Math.abs(totalLog - nNotches * WHEEL.zoom) < 1e-6, `dt=${dt}: total=${totalLog}`);
    assert.equal(rig.D.wheelKind(), 'mouse');
    assert.equal(rig.panEnds, 1);

    // Steady-state glide window across notches 5..9: low ripple, no stop-start troughs
    const steady = steps.filter((f) => f.t >= 400 && f.t <= 720).map((f) => f.log);
    const maxS = Math.max(...steady);
    const minS = Math.min(...steady);
    const ripple = (maxS - minS) / maxS;
    assert.ok(ripple < 0.18, `dt=${dt}: steady-state ripple=${(ripple * 100).toFixed(1)}% must stay smooth (<18%)`);

    // Frame-to-frame velocity jumps stay small (normalized to 16.67ms frame)
    let maxJump = 0;
    for (let i = 1; i < steps.length; i++) {
      maxJump = Math.max(maxJump, Math.abs(steps[i].log - steps[i - 1].log) * (16.6667 / dt));
    }
    assert.ok(maxJump < 0.005, `dt=${dt}: maxJump=${maxJump.toFixed(4)} must avoid sawtooth lurches`);

    // C1 smooth ramp-in on frame 1 (no abrupt first-frame jump)
    const firstActive = steps.find((f) => f.log > 0);
    assert.ok(firstActive && firstActive.log < 0.005, `dt=${dt}: gentle frame-1 start=${firstActive?.log}`);
  }
});

test('fast macOS-accelerated mouse wheel spin glides smoothly and conserves all notches', () => {
  const rig = makeWheelRig({ kind: 'E' });
  const events = [
    { t: 0, ev: { deltaY: -4.000244140625, wheelDeltaY: 120 } },
    { t: 16, ev: { deltaY: -40, wheelDeltaY: 120 } },
    { t: 32, ev: { deltaY: -40, wheelDeltaY: 120 } },
    { t: 48, ev: { deltaY: -80, wheelDeltaY: 240 } },
  ];
  const steps = runSchedule(rig, events, 16.6667);
  const totalLog = steps.reduce((s, f) => s + f.log, 0);
  assert.ok(Math.abs(totalLog - 5 * WHEEL.zoom) < 1e-6, `totalLog=${totalLog}`);
  assert.equal(rig.D.wheelKind(), 'mouse');

  const peak = Math.max(...steps.map((f) => f.log));
  let maxJump = 0;
  for (let i = 1; i < steps.length; i++) maxJump = Math.max(maxJump, Math.abs(steps[i].log - steps[i - 1].log));
  assert.ok(peak < 0.06, `peak step ${peak.toFixed(4)} stays bounded (was ~0.158)`);
  assert.ok(maxJump < 0.015, `max frame jump ${maxJump.toFixed(4)} stays smooth (was ~0.053)`);
});

test('trackpad pinch (ctrlKey) stays crisp and responsive', () => {
  const rig = makeWheelRig({ kind: 'E' });
  rig.wheel({ deltaY: -15, ctrlKey: true, timeStamp: 0 });
  let cum = 0;
  for (let i = 1; i <= 6; i++) {
    const before = rig.zooms.length;
    rig.D.step(i * 16, 16);
    for (let j = before; j < rig.zooms.length; j++) cum += rig.zooms[j].log;
  }
  // 2-stage 24ms filter reaches ~91% of 0.15 within 96ms (6 frames)
  assert.ok(cum / 0.15 > 0.85, `pinch 96ms progress=${(cum / 0.15).toFixed(3)}`);
  for (let i = 7; i <= 20; i++) {
    const before = rig.zooms.length;
    rig.D.step(i * 16, 16);
    for (let j = before; j < rig.zooms.length; j++) cum += rig.zooms[j].log;
  }
  assert.equal(rig.D.moving(), false, 'pinch settles within ~320ms');
  assert.ok(Math.abs(cum - 0.15) < 1e-6);
});

test('mouse wheel reversal, pinch interleaving, and D.stop() conserve or clear cleanly', () => {
  // Direction reversal cancels cleanly without premature snap
  {
    const rig = makeWheelRig({ kind: 'E' });
    const events = [
      { t: 0, ev: { deltaY: -4.000244140625, wheelDeltaY: 120 } },
      { t: 32, ev: { deltaY: -40, wheelDeltaY: 120 } },
      { t: 64, ev: { deltaY: 4.000244140625, wheelDeltaY: -120 } },
      { t: 96, ev: { deltaY: 40, wheelDeltaY: -120 } },
    ];
    const steps = runSchedule(rig, events, 16.6667);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    assert.ok(Math.abs(totalLog) < 1e-6, `exact reversal cancels to 0, got ${totalLog}`);
  }

  // Interleaving mouse wheel and ctrlKey pinch conserves both
  {
    const rig = makeWheelRig({ kind: 'E' });
    const events = [
      { t: 0, ev: { deltaY: -4.000244140625, wheelDeltaY: 120 } },
      { t: 48, ev: { deltaY: -10, ctrlKey: true } },
    ];
    const steps = runSchedule(rig, events, 16.6667);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    assert.ok(Math.abs(totalLog - (WHEEL.zoom + 0.1)) < 1e-6, `combined total=${totalLog}`);
  }

  // D.stop() cancels pending mouse zoom immediately
  {
    const rig = makeWheelRig({ kind: 'E' });
    rig.wheel({ deltaY: -4.000244140625, wheelDeltaY: 120, timeStamp: 0 });
    rig.D.step(16, 16);
    assert.equal(rig.D.moving(), true);
    rig.D.stop();
    assert.equal(rig.D.moving(), false);
    const n = rig.zooms.length;
    assert.equal(rig.D.step(32, 16), false);
    assert.equal(rig.zooms.length, n);
  }
});

test('stepZoom calibrates frameMs from rAF intervals when dtOverrideMs is omitted', () => {
  const rig = makeWheelRig({ kind: 'E' });
  // Run one pinch zoom at 60Hz (16.67ms intervals) without dtOverrideMs
  rig.wheel({ deltaY: -10, ctrlKey: true, timeStamp: 100 });
  let t = 100;
  for (let i = 0; i < 30 && rig.D.moving(); i++) {
    t += 16.6667;
    rig.D.step(t);
  }
  assert.equal(rig.D.moving(), false);

  // Subsequent zoom burst starts frame-1 using the calibrated ~16.67ms step, not 8.33ms
  rig.zooms.length = 0;
  rig.wheel({ deltaY: -10, ctrlKey: true, timeStamp: t + 100 });
  rig.D.step(t + 116.6667);
  const f1 = rig.zooms[0].log;
  const expected60 = 0.1 * Math.pow(1 - Math.exp(-16.6667 / 24), 2);
  assert.ok(Math.abs(f1 - expected60) < 2e-3, `frame-1 log=${f1} should match 60Hz calibrated dt (~${expected60.toFixed(4)})`);
});

test('modifier + genuine mouse wheel zoom uses 3-stage MOUSE_ZOOM_TAU smoothing instead of 2-stage jitter', () => {
  const rig = makeWheelRig({ kind: 'E' });
  const events = Array.from({ length: 8 }, (_, i) => ({
    t: i * 80,
    ev: { deltaY: -4.000244140625, wheelDeltaY: 120, altKey: true },
  }));
  const steps = runSchedule(rig, events, 16.6667);
  const steady = steps.filter((f) => f.t >= 280 && f.t <= 560).map((f) => f.log);
  const maxS = Math.max(...steady);
  const minS = Math.min(...steady);
  const ripple = (maxS - minS) / maxS;
  assert.ok(ripple < 0.20, `modifier+mouse zoom ripple=${(ripple * 100).toFixed(1)}% should stay smooth`);
  assert.equal(rig.D.wheelKind(), 'mouse');
});

test('high-res Windows mouse wheel burst zooms purely around pointer with zero pan mixing across E and H', () => {
  for (const opts of [{ kind: 'E' }, { kind: 'H', chart: 'disc' }, { kind: 'H', chart: 'klein' }, { kind: 'H', chart: 'uhp' }]) {
    const rig = makeWheelRig(opts);
    const events = [
      { t: 0, ev: { clientX: 290, clientY: 340, deltaY: -100, wheelDeltaY: 120 } },
      { t: 16, ev: { clientX: 290, clientY: 340, deltaY: -50, wheelDeltaY: 60 } },
      { t: 32, ev: { clientX: 290, clientY: 340, deltaY: -25, wheelDeltaY: 30 } },
      { t: 48, ev: { clientX: 290, clientY: 340, deltaY: -12.5, wheelDeltaY: 15 } },
      { t: 64, ev: { clientX: 290, clientY: 340, deltaY: -100, wheelDeltaY: 120 } },
    ];
    const steps = runSchedule(rig, events, 16.6667);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    const expectedLog = ((120 + 60 + 30 + 15 + 120) / 120) * WHEEL.zoom;
    assert.ok(Math.abs(totalLog - expectedLog) < 1e-6, `${opts.kind}/${opts.chart || 'plane'}: totalLog=${totalLog} vs ${expectedLog}`);
    assert.equal(rig.pans.length, 0, `${opts.kind}/${opts.chart || 'plane'}: zero pan calls during high-res wheel zoom`);
    assert.ok(rig.zooms.every((z) => z.x === 280 && z.y === 320), `${opts.kind}/${opts.chart || 'plane'}: all zoom steps anchored at pointer (280, 320)`);
  }
});

test('plain mouse wheel zoom cancels any active residual wheel pan so zoom and pan never overlap', () => {
  const rig = makeWheelRig({ kind: 'E' });
  // Start a trackpad slide pan
  rig.wheel({ clientX: 250, clientY: 250, deltaY: 20, wheelDeltaY: -60, timeStamp: 0 });
  rig.D.step(16, 16);
  const pansBefore = rig.pans.length;
  assert.ok(pansBefore > 0, 'slide started panning');
  // After stream gap, plain mouse wheel zooms at (290, 340) -> clears residual wheel pan immediately
  rig.wheel({ clientX: 290, clientY: 340, deltaY: -100, wheelDeltaY: 120, timeStamp: 300 });
  for (let i = 1; i <= 40; i++) rig.D.step(300 + i * 16, 16);
  assert.equal(rig.pans.length, pansBefore, 'no further pan steps after mouse wheel zoom begins');
  assert.ok(rig.zooms.length > 0 && rig.zooms.every((z) => z.x === 280 && z.y === 320));
});

test('pure Euclidean scroll-wheel zoom centered at pointer (interior, rim boundary, and exterior) across E and H with zero hyperbolic translation', () => {
  const W = 1100, H = 800;
  const RpxBase = Math.max(10, (0.94 * Math.min(W, H)) / 2);
  const notches = 6;
  const totalFactor = Math.exp(notches * WHEEL.zoom);
  const wheelEv = (x, y, dir, t) => ({
    clientX: x, clientY: y, deltaMode: 0, deltaX: 0,
    deltaY: dir * 100, wheelDeltaX: 0, wheelDeltaY: -dir * 120,
    timeStamp: t, preventDefault() {},
  });

  // 1. Euclidean plane (wallpapers & frieze) and screen-offset charts (proj & riemann, including right on the rim!)
  for (const [sig, chart, px, py, subtype] of [
    ['2222', 'plane', 792, 240, 'wallpaper'],
    ['*632', 'plane', 310, 560, 'wallpaper'],
    ['2222', 'proj', 710, 290, 'wallpaper'],
    ['*632', 'proj', W / 2 + RpxBase, H / 2, 'wallpaper'], // exact rim boundary!
    ['2222', 'riemann', 670, 310, 'wallpaper'],
    ['*632', 'riemann', W / 2 - RpxBase, H / 2, 'wallpaper'], // exact rim boundary!
    ['*22i', 'plane', 792, 240, 'frieze'],
  ]) {
    const m = makeModel(sig);
    const view0 = m.st.view.slice();
    let zoom = 1, panX = 0, panY = 0;
    const rv = defaultRiemannView(subtype);
    const scaleE = (z) => flatFit(W, H, { cellScale: 1, disc: RpxBase }) * z;
    const geomOf = (z) => (chart === 'plane'
      ? null
      : euclidChartGeom(chart, W, H, { subtype, zoom: z, scaleE: scaleE(z), cellScale: 1, riemannView: rv, fitW: W, panX, panY }));
    const toPt = (x, y) => {
      if (chart !== 'plane') return unprojectEuclid(geomOf(zoom), x, y);
      const s = scaleE(zoom);
      return { z: [(x - W / 2) / s, -(y - H / 2) / s], p: [(x - W / 2) / s, -(y - H / 2) / s, 1] };
    };
    const toScr = (p) => {
      if (chart !== 'plane') return projectEuclid(geomOf(zoom), p);
      const s = scaleE(zoom);
      return [W / 2 + p[0] * s, H / 2 - p[1] * s];
    };
    const lockY = subtype === 'frieze';
    const anchorY = lockY ? H / 2 : py;
    // Track an interior world point (always valid even when pointer is on the rim!)
    const sampleScr0 = [W / 2 + 80, H / 2 - 50];
    const sampleModel = apply(invMove(m.st.view), [...toPt(sampleScr0[0], sampleScr0[1]).z, 1]);
    const D = { kind: 'E', euclidChart: chart, scaleE: scaleE(1), lockY, toPoint: toPt };
    const canvas = { addEventListener() {}, setPointerCapture() {} };
    attachPatternGestures(canvas, D, {
      getRect: () => ({ left: 0, top: 0, width: W, height: H }),
      getWheelRect: () => ({ left: 0, top: 0, width: W, height: H }),
      invalidateRect: () => {},
      getRpx: () => RpxBase * zoom,
      getCx: () => W / 2 + panX,
      getCy: () => H / 2 + panY,
      geom: () => ({ S: scaleE(zoom), Rpx: RpxBase * zoom, cx: W / 2 + panX, y0: H, originScale: scaleE(zoom) }),
      euclidGeom: () => geomOf(zoom) || { chartId: 0, originScale: scaleE(zoom) },
      scaleAt: () => scaleE(zoom),
    }, {
      onZoom: (factor, ax, ay) => {
        if (chart !== 'plane') {
          const prevZ = zoom;
          zoom = Math.max(0.35, Math.min(8, zoom * factor));
          const f = zoom / prevZ;
          panX = ax + f * ((W / 2 + panX) - ax) - W / 2;
          panY = ay + f * ((H / 2 + panY) - ay) - H / 2;
          D.scaleE = scaleE(zoom);
          return true;
        }
        const before = toPt(ax, ay);
        zoom = Math.max(0.35, Math.min(8, zoom * factor));
        D.scaleE = scaleE(zoom);
        const after = toPt(ax, ay);
        pan(m, before.z, lockY ? [after.z[0], before.z[1]] : after.z);
        if (lockY) m.st.view[5] = 0;
        return true;
      },
    });
    for (let i = 0; i < notches; i++) D.wheel(wheelEv(px, py, -1, i * 40));
    for (let f = 1; f <= 80; f++) D.step(notches * 40 + f * 16, 16);
    const scrIn = toScr(apply(m.st.view, sampleModel));
    const wantIn = [px + totalFactor * (sampleScr0[0] - px), anchorY + totalFactor * (sampleScr0[1] - anchorY)];
    assert.ok(Math.hypot(scrIn[0] - wantIn[0], scrIn[1] - wantIn[1]) < 1e-5, `E/${sig}/${chart}: pure Euclidean dilation`);
    if (chart !== 'plane') {
      assert.deepEqual(m.st.view, view0, `E/${sig}/${chart}: zero pattern translation/rolling`);
    }
    // Round-trip zoom out -> exact return
    for (let i = 0; i < notches; i++) D.wheel(wheelEv(px, py, 1, 2000 + i * 40));
    for (let f = 1; f <= 80; f++) D.step(2000 + notches * 40 + f * 16, 16);
    const scrOut = toScr(apply(m.st.view, sampleModel));
    assert.ok(Math.abs(zoom - 1) < 1e-6 && Math.abs(panX) < 1e-6 && Math.abs(panY) < 1e-6, `E/${sig}/${chart}: exact round-trip`);
    assert.ok(Math.hypot(scrOut[0] - sampleScr0[0], scrOut[1] - sampleScr0[1]) < 1e-5, `E/${sig}/${chart}: sample returned`);
  }

  // 2. Hyperbolic disc & klein: PURE EUCLIDEAN ZOOM around interior, near-rim, exact boundary, AND exterior pointer!
  //    Zero hyperbolic translation (m.st.view stays completely untouched!).
  for (const [sig, chart, label, px, py] of [
    ['3333', 'disc', 'interior', 670, 310],
    ['3333', 'disc', 'near-rim', W / 2 + 0.995 * RpxBase, H / 2],
    ['3333', 'disc', 'exact-boundary', W / 2 + RpxBase, H / 2],
    ['3333', 'disc', 'exterior-near-rim', W / 2 + 1.08 * RpxBase, H / 2 - 40],
    ['23i', 'disc', 'exact-boundary-top', W / 2, H / 2 - RpxBase],
    ['of', 'disc', 'exact-boundary-diag', W / 2 + RpxBase * Math.SQRT1_2, H / 2 + RpxBase * Math.SQRT1_2],
    ['3333', 'klein', 'interior', 670, 310],
    ['of', 'klein', 'exact-boundary', W / 2 - RpxBase, H / 2],
  ]) {
    const m = makeModel(sig);
    const view0 = m.st.view.slice();
    let zoom = 1, panX = 0, panY = 0;
    const geomOf = (z) => chartGeom(chart, W, H, 0, z, W, panX, panY);
    const toPt = (x, y) => unproject(geomOf(zoom), x, y);
    // Track both an interior hyperbolic point AND the right-rim boundary point!
    const interiorPt = fromDisc(0.3, -0.25);
    const interiorScr0 = project(geomOf(1), interiorPt);
    const rimDir = [Math.cos(0.4), Math.sin(0.4)];
    const rimScr0 = [W / 2 + RpxBase * rimDir[0], H / 2 - RpxBase * rimDir[1]];
    const D = { kind: 'H', chart, scaleE: 1, lockY: false, toPoint: toPt };
    const canvas = { addEventListener() {}, setPointerCapture() {} };
    attachPatternGestures(canvas, D, {
      getRect: () => ({ left: 0, top: 0, width: W, height: H }),
      getWheelRect: () => ({ left: 0, top: 0, width: W, height: H }),
      invalidateRect: () => {},
      getRpx: () => geomOf(zoom).Rpx,
      getCx: () => W / 2 + panX,
      getCy: () => H / 2 + panY,
      geom: () => geomOf(zoom),
      scaleAt: () => geomOf(zoom).originScale,
    }, {
      onZoom: (factor, ax, ay) => {
        const prevZ = zoom;
        const nextZoom = Math.max(0.35, Math.min(32, zoom * factor));
        if (Math.abs(nextZoom - prevZ) < 1e-9) return false;
        const f = nextZoom / prevZ;
        panX = ax + f * ((W / 2 + panX) - ax) - W / 2;
        panY = ay + f * ((H / 2 + panY) - ay) - H / 2;
        zoom = nextZoom;
        return true;
      },
    });
    for (let i = 0; i < notches; i++) D.wheel(wheelEv(px, py, -1, i * 40));
    for (let f = 1; f <= 80; f++) D.step(notches * 40 + f * 16, 16);
    const GIn = geomOf(zoom);
    const interiorScrIn = project(GIn, interiorPt);
    const rimScrIn = [GIn.cx + GIn.Rpx * rimDir[0], GIn.cy - GIn.Rpx * rimDir[1]];
    const wantInterior = [px + totalFactor * (interiorScr0[0] - px), py + totalFactor * (interiorScr0[1] - py)];
    const wantRim = [px + totalFactor * (rimScr0[0] - px), py + totalFactor * (rimScr0[1] - py)];
    assert.deepEqual(m.st.view, view0, `H/${sig}/${chart} (${label}): ZERO hyperbolic translation`);
    assert.ok(Math.hypot(interiorScrIn[0] - wantInterior[0], interiorScrIn[1] - wantInterior[1]) < 1e-5, `H/${sig}/${chart} (${label}): interior pure Euclidean zoom`);
    assert.ok(Math.hypot(rimScrIn[0] - wantRim[0], rimScrIn[1] - wantRim[1]) < 1e-5, `H/${sig}/${chart} (${label}): boundary pure Euclidean zoom`);
    // If pointer was on the rim (distance from original center === RpxBase), the rim point at pointer stays pinned to (px, py)!
    if (Math.abs(Math.hypot(px - W / 2, py - H / 2) - RpxBase) < 1e-6) {
      assert.ok(Math.abs(Math.hypot(px - GIn.cx, py - GIn.cy) - GIn.Rpx) < 1e-5, `H/${sig}/${chart} (${label}): boundary stays pinned under pointer`);
    }
    // Round-trip zoom out -> exact original center & radius
    for (let i = 0; i < notches; i++) D.wheel(wheelEv(px, py, 1, 2000 + i * 40));
    for (let f = 1; f <= 80; f++) D.step(2000 + notches * 40 + f * 16, 16);
    assert.ok(Math.abs(zoom - 1) < 1e-6 && Math.abs(panX) < 1e-6 && Math.abs(panY) < 1e-6, `H/${sig}/${chart} (${label}): exact round-trip`);
  }

  // 3. Hyperbolic UHP: pure Euclidean screen dilation via uhpAnchorZoom + Borel motion
  for (const [sig, px, py] of [
    ['3333', 792, 240],
    ['23i', 320, 620],
    ['of', 750, 795], // near bottom rim
  ]) {
    const m = makeModel(sig);
    let zoom = 1;
    const geomOf = (z) => chartGeom('uhp', W, H, 0, z, W);
    const toPt = (x, y) => unproject(geomOf(zoom), x, y);
    const sampleScr0 = [500, 350];
    const sampleModel = apply(inv(m.st.view), toPt(sampleScr0[0], sampleScr0[1]).p);
    const D = { kind: 'H', chart: 'uhp', scaleE: 1, lockY: false, toPoint: toPt };
    const canvas = { addEventListener() {}, setPointerCapture() {} };
    attachPatternGestures(canvas, D, {
      getRect: () => ({ left: 0, top: 0, width: W, height: H }),
      getWheelRect: () => ({ left: 0, top: 0, width: W, height: H }),
      invalidateRect: () => {},
      getRpx: () => geomOf(zoom).Rpx,
      getCx: () => W / 2,
      getCy: () => H / 2,
      geom: () => geomOf(zoom),
      scaleAt: () => geomOf(zoom).originScale,
    }, {
      onZoom: (factor, ax, ay) => {
        const G1 = geomOf(zoom);
        const yEff = Math.min(ay, G1.y0 - 0.5);
        const beforeUhp = [(ax - G1.cx) / G1.S, (G1.y0 - yEff) / G1.S];
        const nextZoom = Math.max(UHP_ZOOM_MIN, Math.min(32, uhpAnchorZoom(G1, zoom, factor, yEff)));
        if (Math.abs(nextZoom - zoom) < 1e-9) return false;
        zoom = nextZoom;
        const G2 = geomOf(zoom);
        const afterUhp = [(ax - G2.cx) / G2.S, (G2.y0 - yEff) / G2.S];
        shift(m, uhpBorelMotion(0, beforeUhp, afterUhp).S);
        return true;
      },
    });
    for (let i = 0; i < notches; i++) D.wheel(wheelEv(px, py, -1, i * 40));
    for (let f = 1; f <= 80; f++) D.step(notches * 40 + f * 16, 16);
    const scrIn = project(geomOf(zoom), apply(m.st.view, sampleModel));
    const wantIn = [px + totalFactor * (sampleScr0[0] - px), py + totalFactor * (sampleScr0[1] - py)];
    assert.ok(Math.hypot(scrIn[0] - wantIn[0], scrIn[1] - wantIn[1]) < 1e-4, `H/${sig}/uhp: pure Euclidean screen dilation`);
  }

  // 4. Source contract on page.js: screen-space pure Euclidean zoom via disc.setZoomAbout (no hyperbolic translation on disc/klein)
  const pageSrc = fs.readFileSync(new URL('../src/page.js', import.meta.url), 'utf8');
  const zoomFn = pageSrc.slice(pageSrc.indexOf('function zoomPattern('), pageSrc.indexOf('function setZoom('));
  assert.match(zoomFn, /if \(zoomAxis && patZoom === 1 && !playCtrl\.getPlay\(\)\)[^}]*movePattern\(\[0, 1\], \[0, factor\]/,
    'only the catalog opening at 1× takes the unbounded vertical route');
  assert.match(zoomFn, /disc\.setZoomAbout\(page\.view\.patZoom,\s*x,\s*y\)/, 'zoomPattern uses disc.setZoomAbout for pure Euclidean screen zoom');
  assert.ok(!/r2\(beforePt\.z\)/.test(zoomFn), 'zoomPattern does not translate Poincaré/Klein discs hyperbolically during zoom');
  assert.match(zoomFn, /uhpAnchorZoom\(/, 'zoomPattern uses uhpAnchorZoom for uniform UHP screen zoom around pointer');
});

test('Shift + mouse wheel smoothly animates by exactly 15 degrees (pi/12) per notch around pointer in E and H without poisoning zoom stream', () => {
  const FIFTEEN = Math.PI / 12;
  const runTurns = (rig, events, dt = 16.6667, maxMs = 2500) => {
    const steps = [];
    let ei = 0, t = 0;
    for (let frame = 0; t <= maxMs; frame++) {
      while (ei < events.length && events[ei].t <= t + 1e-9) {
        rig.wheel({ ...events[ei].ev, timeStamp: events[ei].t });
        ei++;
      }
      const before = rig.turns.length;
      const active = rig.D.step(t, dt);
      let frameTurn = 0;
      for (let i = before; i < rig.turns.length; i++) frameTurn += rig.turns[i].a;
      steps.push({ t, a: frameTurn, active });
      if (ei >= events.length && !active && frame > 0) break;
      t += dt;
    }
    return steps;
  };

  for (const opts of [{ kind: 'E' }, { kind: 'H', chart: 'disc' }, { kind: 'H', chart: 'klein' }, { kind: 'H', chart: 'uhp' }]) {
    const rig = makeWheelRig(opts);
    // 1. Single Shift-swapped Windows Chrome mouse notch down -> smoothly glides to exact +15° around pointer (280, 320)
    const stepsPos = runTurns(rig, [{
      t: 0,
      ev: { clientX: 290, clientY: 340, shiftKey: true, deltaX: 100, deltaY: 0, wheelDeltaX: -120, wheelDeltaY: 0 },
    }]);
    const totalPos = stepsPos.reduce((s, f) => s + f.a, 0);
    assert.ok(rig.turns.length >= 20, `${opts.kind}/${opts.chart || 'plane'}: smooth multi-frame transition (got ${rig.turns.length} frames)`);
    assert.ok(stepsPos[0].a > 0 && stepsPos[0].a < FIFTEEN * 0.05, `${opts.kind}/${opts.chart || 'plane'}: gentle C1 frame-1 ramp-in (${stepsPos[0].a})`);
    assert.ok(Math.abs(totalPos - FIFTEEN) < 1e-9, `${opts.kind}/${opts.chart || 'plane'}: +15° got ${totalPos * 180 / Math.PI}°`);
    assert.ok(rig.turns.every((tr) => tr.p[0] === 0.8 && tr.p[1] === -1.2 && tr.p[2] === 1), 'every animated frame rotates around pointer point');
    assert.equal(rig.zooms.length, 0);
    assert.equal(rig.pans.length, 0);
    assert.equal(rig.panEnds, 1);

    // 2. Shift + mouse notch up (unswapped) -> smoothly glides to exact -15°
    const turnCountBefore = rig.turns.length;
    const stepsNeg = runTurns(rig, [{
      t: 0,
      ev: { clientX: 290, clientY: 340, shiftKey: true, deltaX: 0, deltaY: -100, wheelDeltaX: 0, wheelDeltaY: 120 },
    }]);
    const totalNeg = stepsNeg.reduce((s, f) => s + f.a, 0);
    assert.ok(rig.turns.length - turnCountBefore >= 20, `${opts.kind}/${opts.chart || 'plane'}: smooth multi-frame negative turn`);
    assert.ok(Math.abs(totalNeg + FIFTEEN) < 1e-9, `${opts.kind}/${opts.chart || 'plane'}: -15° got ${totalNeg * 180 / Math.PI}°`);

    // 3. Releasing Shift immediately afterward (within 220ms) zooms smoothly instead of panning!
    assert.equal(rig.wheel({
      clientX: 290, clientY: 340, shiftKey: false, deltaX: 0, deltaY: -100, wheelDeltaX: 0, wheelDeltaY: 120, timeStamp: 180,
    }), true);
    for (let i = 1; i <= 50; i++) rig.D.step(180 + i * 16, 16);
    assert.ok(rig.zooms.length >= 20, `${opts.kind}/${opts.chart || 'plane'}: smooth zoom after Shift release`);
    assert.equal(rig.pans.length, 0, `${opts.kind}/${opts.chart || 'plane'}: no stray pan after Shift+wheel`);
  }

  // 4. Rapid consecutive Shift+mouse-wheel notches glide smoothly at 60Hz and 120Hz with exact total conservation
  for (const dt of [16.6667, 8.3333]) {
    const rig = makeWheelRig({ kind: 'H', chart: 'disc' });
    const nNotches = 8;
    const events = Array.from({ length: nNotches }, (_, i) => ({
      t: i * 80,
      ev: { clientX: 290, clientY: 340, shiftKey: true, deltaX: 100, deltaY: 0, wheelDeltaX: -120, wheelDeltaY: 0 },
    }));
    const steps = runTurns(rig, events, dt);
    const total = steps.reduce((s, f) => s + f.a, 0);
    assert.ok(Math.abs(total - nNotches * FIFTEEN) < 1e-6, `dt=${dt}: 8 notches = 120°, got ${total * 180 / Math.PI}°`);
    const steady = steps.filter((f) => f.t >= 320 && f.t <= 560).map((f) => f.a);
    const ripple = (Math.max(...steady) - Math.min(...steady)) / Math.max(...steady);
    assert.ok(ripple < 0.18, `dt=${dt}: steady rotation ripple=${(ripple * 100).toFixed(1)}% must stay smooth (<18%)`);
  }

  // 5. Mid-flight reversal cancels cleanly to 0°, and D.stop() halts immediately
  {
    const rig = makeWheelRig({ kind: 'E' });
    const steps = runTurns(rig, [
      { t: 0, ev: { shiftKey: true, deltaX: 100, deltaY: 0, wheelDeltaX: -120, wheelDeltaY: 0 } },
      { t: 60, ev: { shiftKey: true, deltaX: -100, deltaY: 0, wheelDeltaX: 120, wheelDeltaY: 0 } },
    ]);
    const total = steps.reduce((s, f) => s + f.a, 0);
    assert.ok(Math.abs(total) < 1e-6, `mid-flight turn reversal cancels to 0°, got ${total * 180 / Math.PI}°`);

    rig.wheel({ shiftKey: true, deltaX: 100, deltaY: 0, wheelDeltaX: -120, wheelDeltaY: 0, timeStamp: 1000 });
    rig.D.step(1016, 16);
    assert.equal(rig.D.moving(), true);
    rig.D.stop();
    assert.equal(rig.D.moving(), false);
    const n = rig.turns.length;
    assert.equal(rig.D.step(1032, 16), false);
    assert.equal(rig.turns.length, n);
  }

  // 6. Trackpad Shift+slide remains immediate (1-frame synchronous), while Ctrl+mouse wheel zooms smoothly
  {
    const rig = makeWheelRig({ kind: 'E' });
    rig.wheel({ shiftKey: true, deltaX: 20, deltaY: 0, wheelDeltaX: -60, wheelDeltaY: 0, timeStamp: 0 });
    rig.D.step(16, 16);
    assert.equal(rig.turns.length, 1, 'trackpad Shift+slide applies synchronously in 1 frame');

    const rigCtrl = makeWheelRig({ kind: 'H', chart: 'disc' });
    const steps = runSchedule(rigCtrl, [{
      t: 0,
      ev: { clientX: 290, clientY: 340, ctrlKey: true, deltaY: -100, wheelDeltaY: 120 },
    }], 16.6667);
    const totalLog = steps.reduce((s, f) => s + f.log, 0);
    assert.ok(rigCtrl.zooms.length >= 20, `Ctrl+mouse wheel animates smoothly (${rigCtrl.zooms.length} frames)`);
    assert.ok(steps[0].log > 0 && steps[0].log < WHEEL.zoom * 0.05, 'Ctrl+mouse wheel starts with gentle C1 ramp-in');
    assert.ok(Math.abs(totalLog - WHEEL.zoom) < 1e-6, `Ctrl+mouse wheel conserves WHEEL.zoom (${totalLog})`);
  }
});
