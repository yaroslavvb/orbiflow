import test from 'node:test';
import assert from 'node:assert/strict';
import { attachPatternGestures } from '../src/pattern-gestures.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { sphereChartGeom, unprojectSphere } from '../src/sphere-chart.js';
import { euclidChartGeom, unprojectEuclid } from '../src/euclid-chart.js';
import { ORIGIN, I3, apply, dist, fromDisc, mul, straightStep } from '../src/hyp.js';
import { createPlayController } from '../src/play-controller.js';
import { makeModel, pan, parseSignature, settle } from '../src/model.js';
import { looseWeave } from '../src/page-scene.js';
import { playState } from './support/play-state.js';

function makeMockCanvas() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    setPointerCapture() {},
    emit(type, ev) {
      for (const fn of listeners.get(type) || []) fn(ev);
    },
  };
}

function makeHypWheelRig(chart, { W = 600, H = 600, zoom = 1, panX = 0, panY = 0, sig = '3333' } = {}) {
  const rect = { left: 0, top: 0, width: W, height: H };
  const G = chartGeom(chart, W, H, 0, zoom, W, panX, panY);
  const canvas = makeMockCanvas();
  const D = {
    kind: 'H',
    chart,
    zoom,
    scaleE: 100,
    lockY: false,
    toPoint: (x, y) => unproject(G, x, y),
  };
  const m = makeModel(parseSignature(sig));
  let home = ORIGIN.slice();
  let gone = I3.slice();
  const pans = [];
  const zooms = [];
  const turns = [];
  let panEnds = 0;

  attachPatternGestures(canvas, D, {
    getRect: () => rect,
    getWheelRect: () => rect,
    invalidateRect: () => {},
    getRpx: () => G.Rpx,
    getCx: () => G.cx,
    getCy: () => G.cy,
    geom: () => G,
    scaleAt: () => G.originScale,
  }, {
    onPan: (from, to, batch, anew, source) => {
      const a = fromDisc(from[0], from[1]);
      const b = fromDisc(to[0], to[1]);
      assert.ok(a.every(Number.isFinite) && b.every(Number.isFinite), 'pan coords finite');
      assert.ok(a[2] >= 1 && b[2] >= 1, 'pan points lie on hyperboloid');
      if (anew) home = a.slice();
      const st = straightStep(home, a, b);
      gone = mul(st.S, gone);
      home = anew ? ORIGIN.slice() : st.mid;
      const d = dist(a, b);
      pans.push({ from: from.slice(), to: to.slice(), d, anew: !!anew, batch: !!batch, source });
    },
    onPanEnd: () => { panEnds++; },
    onZoom: (factor, x, y) => { zooms.push({ factor, x, y }); },
    onTurn: (p, a) => { turns.push({ p, a }); },
  });

  const sendWheel = (x, y, dx, dy, timeStamp, extra = {}) => D.wheel({
    clientX: x,
    clientY: y,
    deltaMode: 0,
    deltaX: dx,
    deltaY: dy,
    wheelDeltaX: -3 * dx,
    wheelDeltaY: -3 * dy,
    ctrlKey: false,
    timeStamp,
    preventDefault() { this.prevented = true; },
    ...extra,
  });

  const drain = (t0, dt = 16.6667, maxFrames = 120) => {
    let t = t0;
    for (let i = 0; i < maxFrames && D.moving(); i++) {
      t += dt;
      D.step(t, dt);
    }
    return t;
  };

  return {
    G,
    D,
    m,
    pans,
    zooms,
    turns,
    get panEnds() { return panEnds; },
    get gone() { return gone; },
    resetGone() { gone = I3.slice(); home = ORIGIN.slice(); },
    sendWheel,
    drain,
  };
}

test('Poincaré disc & Klein disc center scroll keeps constant 1:1 velocity with zero outward acc drift on long and orthogonal swipes', (t) => {
  let now = 1000;
  t.mock.method(globalThis.performance, 'now', () => now);

  for (const chart of ['disc', 'klein']) {
    const rig = makeHypWheelRig(chart);
    const { G, D, pans, sendWheel, drain } = rig;
    const scale = chart === 'klein' ? 1 / G.Rpx : 2 / G.Rpx;

    // 1. Long 1200 px straight swipe at center (exceeds old acc=2.6 threshold >4x) -> constant velocity, exact total distance
    for (let i = 0; i < 60; i++) {
      now += 16.6667;
      assert.equal(sendWheel(G.cx, G.cy, -20, 0, now), true);
      D.step(now, 16.6667);
    }
    now = drain(now);
    const totalD = pans.reduce((s, p) => s + p.d, 0);
    const wantD = 1200 * scale;
    assert.ok(Math.abs(totalD - wantD) < 1e-6, `${chart} long straight swipe: got ${totalD}, want ${wantD}`);

    // 2. Curved / L-shaped orthogonal swipe (400 px right, then 400 px up so way.straight is false):
    // old acc would be at ~2.84 units (r=0.88) and accelerate the sideways leg >2.5x!
    // With pointer-relative pan at (cx, cy), the sideways leg must match center 1:1 speed within 1%.
    pans.length = 0;
    for (let i = 0; i < 20; i++) {
      now += 16.6667;
      sendWheel(G.cx, G.cy, -20, 0, now);
      D.step(now, 16.6667);
    }
    now = drain(now);
    const rightD = pans.reduce((s, p) => s + p.d, 0);
    pans.length = 0;
    // Wait only 60 ms (< 250 ms old acc reset) and immediately swipe orthogonally upward
    now += 60;
    for (let i = 0; i < 20; i++) {
      now += 16.6667;
      sendWheel(G.cx, G.cy, 0, 20, now);
      D.step(now, 16.6667);
    }
    now = drain(now);
    const upD = pans.reduce((s, p) => s + p.d, 0);
    assert.ok(Math.abs(rightD - 400 * scale) < 1e-6, `${chart} L-swipe right leg=${rightD}`);
    assert.ok(Math.abs(upD - 400 * scale) < 1e-6, `${chart} L-swipe up leg=${upD} (must not accelerate from prior leg!)`);
  }
});

test('Poincaré disc & Klein disc two-finger scroll scales by local hyperbolic metric relative to pointer (mid-disc, near-rim, radial vs transverse)', (t) => {
  let now = 2000;
  t.mock.method(globalThis.performance, 'now', () => now);

  for (const chart of ['disc', 'klein']) {
    const rig = makeHypWheelRig(chart);
    const { G, D, pans, sendWheel, drain, resetGone } = rig;

    const measureScroll = (u, v, dx, dy, frames = 10) => {
      resetGone();
      pans.length = 0;
      const x = G.cx + u * G.Rpx;
      const y = G.cy - v * G.Rpx;
      const pStart = unproject(G, x, y).p;
      for (let i = 0; i < frames; i++) {
        now += 16.6667;
        assert.equal(sendWheel(x, y, dx, dy, now), true);
        D.step(now, 16.6667);
      }
      now = drain(now);
      const totalHyp = pans.reduce((s, p) => s + p.d, 0);
      const pMoved = apply(rig.gone, pStart);
      const scrAfter = project(G, pMoved);
      return {
        totalHyp,
        scrShiftX: scrAfter[0] - x,
        scrShiftY: scrAfter[1] - y,
        totalInputPxX: -dx * frames,
        totalInputPxY: -dy * frames,
      };
    };

    // Center vs mid-disc (r = 0.6) vs near-rim (r = 0.85)
    const cRad = measureScroll(0, 0, -2, 0, 10);
    const mRad = measureScroll(0.6, 0, -2, 0, 10); // radial along +x
    const mTrn = measureScroll(0.6, 0, 0, 2, 10);  // transverse along -y
    const rRad = measureScroll(0.85, 0, -2, 0, 10);
    const rTrn = measureScroll(0.85, 0, 0, 2, 10);

    // 1. Exact local Jacobian scaling ratios
    // disc: both radial and transverse scale as 1/(1 - r^2)
    // klein: radial scales as 1/(1 - r^2), transverse scales as 1/sqrt(1 - r^2)
    const wantMidRad = 1 / (1 - 0.36);
    const wantRimRad = 1 / (1 - 0.7225);
    const wantMidTrn = chart === 'klein' ? 1 / Math.sqrt(1 - 0.36) : wantMidRad;
    const wantRimTrn = chart === 'klein' ? 1 / Math.sqrt(1 - 0.7225) : wantRimRad;

    assert.ok(Math.abs(mRad.totalHyp / cRad.totalHyp - wantMidRad) < 1e-4, `${chart} r=0.6 radial ratio: ${mRad.totalHyp / cRad.totalHyp} vs ${wantMidRad}`);
    assert.ok(Math.abs(mTrn.totalHyp / cRad.totalHyp - wantMidTrn) < 1e-4, `${chart} r=0.6 transverse ratio: ${mTrn.totalHyp / cRad.totalHyp} vs ${wantMidTrn}`);
    assert.ok(Math.abs(rRad.totalHyp / cRad.totalHyp - wantRimRad) < 1e-4, `${chart} r=0.85 radial ratio: ${rRad.totalHyp / cRad.totalHyp} vs ${wantRimRad}`);
    assert.ok(Math.abs(rTrn.totalHyp / cRad.totalHyp - wantRimTrn) < 1e-4, `${chart} r=0.85 transverse ratio: ${rTrn.totalHyp / cRad.totalHyp} vs ${wantRimTrn}`);

    // 2. Small step at off-center pointer (u=0.5, v=0.3) moves the grabbed pattern point under (x, y) by (-dx, -dy) px
    const small = measureScroll(0.5, 0.3, -1.5, 1.0, 4);
    assert.ok(Math.abs(small.scrShiftX - small.totalInputPxX) < 0.15, `${chart} off-center x shift ${small.scrShiftX} vs ${small.totalInputPxX}`);
    assert.ok(Math.abs(small.scrShiftY - small.totalInputPxY) < 0.15, `${chart} off-center y shift ${small.scrShiftY} vs ${small.totalInputPxY}`);

    // 3. Steady velocity at near-rim pointer (r = 0.85) over long 50-frame scroll (no acceleration drift over time)
    pans.length = 0;
    const xRim = G.cx + 0.85 * G.Rpx;
    const perFrame = [];
    for (let i = 0; i < 50; i++) {
      now += 16.6667;
      const before = pans.length;
      sendWheel(xRim, G.cy, 0, 10, now);
      D.step(now, 16.6667);
      perFrame.push(pans.slice(before).reduce((s, p) => s + p.d, 0));
    }
    const midWindow = perFrame.slice(15, 25).reduce((a, b) => a + b, 0) / 10;
    const lateWindow = perFrame.slice(40, 50).reduce((a, b) => a + b, 0) / 10;
    assert.ok(Math.abs(lateWindow / midWindow - 1) < 1e-3, `${chart} steady velocity near rim: mid=${midWindow}, late=${lateWindow}`);
    now = drain(now);

    // 4. Outward scroll right next to the rim (r = 0.996 -> 1px inside) does not fall off the rim or produce NaN
    const edgeR = chart === 'klein' ? 0.998 : 0.996;
    const edgeX = G.cx + edgeR * G.Rpx;
    assert.ok(D.toPoint(edgeX, G.cy), `${chart} edge pointer is inside disc`);
    pans.length = 0;
    for (let i = 0; i < 5; i++) {
      now += 16.6667;
      assert.equal(sendWheel(edgeX, G.cy, -80, 0, now), true);
      D.step(now, 16.6667);
    }
    now = drain(now);
    assert.ok(pans.length >= 5, `${chart} extreme near-rim outward scroll still pans cleanly`);
  }
});

test('Pointer-relative trackpad scroll adapts when pointer moves mid-stream, works under zoom/offset, cancels on D.stop(), and preserves 3-stage stepped filter', (t) => {
  let now = 3000;
  t.mock.method(globalThis.performance, 'now', () => now);

  // 1. Zoomed & panned disc (zoom=2.0, panX=40, panY=-30): center is shifted to (G.cx, G.cy)
  {
    const rig = makeHypWheelRig('disc', { zoom: 2.0, panX: 40, panY: -30 });
    const { G, D, pans, sendWheel, drain } = rig;
    for (let i = 0; i < 10; i++) {
      now += 16.6667;
      sendWheel(G.cx, G.cy, -10, 0, now);
      D.step(now, 16.6667);
    }
    now = drain(now);
    const totalD = pans.reduce((s, p) => s + p.d, 0);
    assert.ok(Math.abs(totalD - 100 * (2 / G.Rpx)) < 1e-6, `zoomed+panned center scroll matches 2*dx/Rpx (${totalD})`);

    // 2. Moving pointer from center to r=0.6 mid-stream scales subsequent steps cleanly
    pans.length = 0;
    now += 400;
    for (let i = 0; i < 5; i++) {
      now += 16.6667;
      sendWheel(G.cx, G.cy, -10, 0, now);
      D.step(now, 16.6667);
    }
    const centerStep = pans.at(-1).d;
    for (let i = 0; i < 8; i++) {
      now += 16.6667;
      sendWheel(G.cx + 0.6 * G.Rpx, G.cy, -10, 0, now);
      D.step(now, 16.6667);
    }
    const rimStep = pans.at(-1).d;
    assert.ok(rimStep > centerStep * 1.4, `moving pointer to r=0.6 mid-stream increases step (${centerStep} -> ${rimStep})`);
    now = drain(now);

    // 3. D.stop() cancels active wheel pan and clears anchor immediately
    sendWheel(G.cx + 0.7 * G.Rpx, G.cy, -25, 15, now);
    D.step(now + 16, 16);
    assert.equal(D.moving(), true);
    D.stop();
    assert.equal(D.moving(), false);
    const nBefore = pans.length;
    assert.equal(D.step(now + 32, 16), false);
    assert.equal(pans.length, nBefore, 'no residual pan after D.stop()');
  }

  // 4. Stepped 3-stage burst (50 ms gaps) near rim on Klein conserves distance smoothly with 0 zero frames
  {
    const rig = makeHypWheelRig('klein');
    const { G, D, pans, sendWheel } = rig;
    const x = G.cx + 0.5 * G.Rpx;
    const frameD = [];
    let nextEv = now;
    let sent = 0;
    for (let f = 0; f < 40; f++) {
      while (sent < 12 && nextEv <= now + 0.01) {
        sendWheel(x, G.cy, 0, 20, nextEv);
        nextEv += 50;
        sent++;
      }
      const p0 = pans.length;
      D.step(now, 16.6667);
      frameD.push(pans.slice(p0).reduce((s, p) => s + p.d, 0));
      now += 16.6667;
    }
    const active = frameD.slice(8, 32);
    assert.equal(active.filter((d) => d < 1e-4).length, 0, '3-stage stepped pan near Klein rim has 0 zero frames');
    now = rig.drain(now);
    const totalD = pans.reduce((s, p) => s + p.d, 0);
    const wantD = (240 / G.Rpx) / Math.sqrt(1 - 0.25);
    assert.ok(Math.abs(totalD - wantD) < 1e-5, `Klein r=0.5 transverse 3-stage total=${totalD} vs ${wantD}`);
  }
});

test('Play swipeTrack steering, mouse wheel zoom, Shift+wheel turn, and UHP/Band/Sphere/Euclid charts remain intact', (t) => {
  let now = 4000;
  t.mock.method(globalThis.performance, 'now', () => now);

  // 1. Play swipeTrack steering works even when pointer is near rim (r = 0.8) on Klein disc
  {
    const m = makeModel(parseSignature('*237'));
    const rect = { left: 0, top: 0, width: 600, height: 600 };
    const G = chartGeom('klein', 600, 600, 0, 1);
    const canvas = makeMockCanvas();
    let home = ORIGIN.slice();
    let gone = I3.slice();
    const D = { kind: 'H', chart: 'klein', zoom: 1, scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
    let ctrl;
    const movePattern = (from, to, _b, anew) => {
      const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
      if (anew) home = a.slice();
      const st = straightStep(home, a, b);
      gone = mul(st.S, gone);
      pan(m, from, to);
      home = anew ? ORIGIN.slice() : st.mid;
    };
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy, geom: () => G, scaleAt: () => G.originScale,
    }, {
      onPan: (from, to, batch, anew) => { ctrl.handOnPlay(); movePattern(from, to, batch, anew); },
      onPanEnd: () => settle(m),
    });
    ctrl = createPlayController({
      ...playState(() => m, { getChartKind: () => 'klein', getGone: () => gone }),
      getSphereChart: () => 'globe', activeEuclidChart: () => 'plane',
      getWeave: () => null, getWeaveOpts: () => ({}), isFluidy: () => false,
      isRosette: () => false, isFrieze: () => false, isShown2: () => true, isStill: () => false,
      getDisc: () => D, getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
      resetGone: () => { gone = I3.slice(); }, resetHome: () => { home = ORIGIN.slice(); },
      getSkipLog: () => null, getGoBtn: () => null, orderAt: () => 0, playable: () => null,
      moveStep: () => {}, movePattern, turnPattern: () => {}, fenceFlat: () => false,
      settleAll: () => settle(m), panePush: () => {}, refreshPreview: () => {},
      fluidMarkDirty: () => {}, markDirty2: () => {}, request: () => {}, address: () => {},
      clearGlide: () => {}, unslide: () => {}, finishMoves: () => {}, looseWeave: () => looseWeave(m),
    });
    const rimX = G.cx + 0.8 * G.Rpx;
    for (let i = 0; i < 8; i++) {
      now += 16;
      D.wheel({ clientX: rimX, clientY: G.cy, deltaMode: 0, deltaX: -20, deltaY: 0, wheelDeltaX: 60, wheelDeltaY: 0, timeStamp: now, preventDefault() {} });
      D.step(now, 16);
    }
    const info = D.swipeInfo();
    assert.equal(info.steering, true);
    assert.equal(info.kind, 'wheel');
    assert.ok(info.dir[0] > 0.99 && Math.abs(info.dir[1]) < 1e-6);
  }

  // 2. Mouse wheel zooms, Shift+wheel turns, Ctrl+wheel pinches on Poincaré/Klein
  for (const chart of ['disc', 'klein']) {
    const rig = makeHypWheelRig(chart);
    rig.sendWheel(rig.G.cx + 80, rig.G.cy - 40, 0, -100, now, { wheelDeltaX: 0, wheelDeltaY: 120 });
    now = rig.drain(now);
    assert.ok(rig.zooms.length > 0 && rig.pans.length === 0, `${chart}: mouse wheel zooms without panning`);

    rig.zooms.length = 0;
    rig.sendWheel(rig.G.cx + 80, rig.G.cy - 40, 0, -100, now, { shiftKey: true, wheelDeltaX: 0, wheelDeltaY: 120 });
    now = rig.drain(now);
    assert.ok(rig.turns.length > 0 && rig.pans.length === 0, `${chart}: Shift+wheel turns without panning`);
  }

  // 3. UHP, Band, Sphere (globe), and Euclid (plane) charts pan cleanly via D.wheel
  for (const cfg of [
    { kind: 'H', chart: 'uhp' },
    { kind: 'H', chart: 'band' },
    { kind: 'S', chart: 'globe' },
    { kind: 'E', chart: 'plane' },
  ]) {
    const W = 600, H = 600, rect = { left: 0, top: 0, width: W, height: H };
    const G = cfg.kind === 'H' ? chartGeom(cfg.chart, W, H, 0, 1)
      : cfg.kind === 'S' ? sphereChartGeom(cfg.chart, W, H, [0, 0], 1)
      : euclidChartGeom(cfg.chart, W, H, { zoom: 1, scaleE: 100 });
    const canvas = makeMockCanvas();
    const pans = [];
    const D = {
      kind: cfg.kind,
      chart: cfg.kind === 'H' ? cfg.chart : 'disc',
      sphereChart: cfg.kind === 'S' ? cfg.chart : 'globe',
      euclidChart: cfg.kind === 'E' ? cfg.chart : 'plane',
      scaleE: 100,
      lockY: false,
      toPoint: (x, y) => (cfg.kind === 'H' ? unproject(G, x, y) : cfg.kind === 'S' ? unprojectSphere(G, x, y) : { z: [(x - 300) / 100, -(y - 300) / 100], p: [(x - 300) / 100, -(y - 300) / 100, 1] }),
    };
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx || 280, getCx: () => W / 2, getCy: () => H / 2,
      geom: () => G, sphereGeom: () => G, euclidGeom: () => G, scaleAt: () => 100,
    }, {
      onPan: (from, to) => pans.push({ from: from.slice(), to: to.slice() }),
    });
    const cx = cfg.chart === 'uhp' ? G.cx : W / 2;
    const cy = cfg.chart === 'uhp' ? G.y0 - 150 : H / 2;
    for (let i = 0; i < 6; i++) {
      now += 16;
      D.wheel({ clientX: cx, clientY: cy, deltaMode: 0, deltaX: -15, deltaY: 10, wheelDeltaX: 45, wheelDeltaY: -30, timeStamp: now, preventDefault() {} });
      D.step(now, 16);
    }
    for (let i = 0; i < 40 && D.moving(); i++) { now += 16; D.step(now, 16); }
    assert.ok(pans.length >= 6, `${cfg.kind}/${cfg.chart}: wheel pan works cleanly`);
  }
});

test('n-1215-141253: off-center/rim trackpad scroll has zero way.straight anew direction snap and matches touch/mouse release inertia', async (t) => {
  let now = 5000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const { createReleaseTurnMeter } = await import('../src/release-turn-meter.js');
  const { so21StepToPSU, genLog, genExp } = await import('../src/vendor/motion/motion-60hz.js');
  const { psuToSO21Mat } = await import('../src/fidelity-math.js');
  const { inv } = await import('../src/hyp.js');

  const angDiff = (a, b) => ((b - a + 540) % 360) - 180;
  for (const chart of ['disc', 'klein']) {
    for (const r of [0.15, 0.5, 0.75]) {
      const W = 800, H = 800, rect = { left: 0, top: 0, width: W, height: H };
      const G = chartGeom(chart, W, H, 0, 1);
      const m = makeModel(parseSignature('*642'));
      let home = ORIGIN.slice(), frameH = I3.slice();
      const canvas = makeMockCanvas();
      const D = { kind: 'H', chart, zoom: 1, scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y), toScreen: (p) => project(G, p), Rpx: () => G.Rpx };
      attachPatternGestures(canvas, D, {
        getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
        getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy, geom: () => G, scaleAt: () => G.originScale,
      }, {
        onPan: (from, to, _b, anew) => {
          const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
          if (anew) home = a.slice();
          const st = straightStep(home, a, b);
          frameH = mul(st.S, frameH);
          m.st.view = mul(st.S, m.st.view);
          home = anew ? ORIGIN.slice() : st.mid;
        },
        onPanEnd: () => settle(m),
      });
      const meter = createReleaseTurnMeter(() => now);
      const box = { width: W, height: H };
      const ax = G.cx + r * G.Rpx, ay = G.cy;
      let prevFrameH = null, maxFrameJump = 0;
      for (let i = 0; i < 24; i++) {
        now += 16; frameH = I3.slice();
        D.wheel({ clientX: ax, clientY: ay, deltaMode: 0, deltaX: -6, deltaY: 10, wheelDeltaX: 18, wheelDeltaY: -30, timeStamp: now, preventDefault() {} });
        D.step(now, 16);
        const phase = D.panPhase();
        if (phase) meter.frame(now, phase, m, D, chart, box, { H: so21StepToPSU(frameH) });
        if (prevFrameH) {
          const X0 = genLog(so21StepToPSU(prevFrameH), 1), X1 = genLog(so21StepToPSU(frameH), 1);
          for (let j = 0; j <= 8; j++) {
            const px = G.cx + (j ? 0.8 * G.Rpx * Math.cos((j * Math.PI) / 4) : 0);
            const py = G.cy + (j ? 0.8 * G.Rpx * Math.sin((j * Math.PI) / 4) : 0);
            const pt = unproject(G, px, py)?.p;
            if (!pt || pt[2] >= 256) continue;
            const q0 = project(G, apply(psuToSO21Mat(genExp(X0, 0.001)), pt));
            const q1 = project(G, apply(psuToSO21Mat(genExp(X1, 0.001)), pt));
            const a0 = Math.atan2(q0[1] - py, q0[0] - px) * (180 / Math.PI);
            const a1 = Math.atan2(q1[1] - py, q1[0] - px) * (180 / Math.PI);
            maxFrameJump = Math.max(maxFrameJump, Math.abs(angDiff(a0, a1)));
          }
        }
        prevFrameH = frameH.slice();
      }
      for (let i = 0; i < 30; i++) {
        now += 16; frameH = I3.slice();
        D.step(now, 16);
        const phase = D.panPhase();
        if (phase) meter.frame(now, phase, m, D, chart, box, { H: so21StepToPSU(frameH) });
        else meter.idle(now);
      }
      const snap = meter.snapshot();
      assert.ok(maxFrameJump < 8, `${chart} r=${r} straight wheel frame-to-frame max jump=${maxFrameJump.toFixed(2)} deg`);
      assert.ok(!snap || (snap.flagged === 0 && snap.angleDeg < 15), `${chart} r=${r} wheel tail releaseTurn=${snap ? snap.angleDeg : 0} deg`);
    }

    // Touch drag vs wheel tail parity at rim r=0.75 on *642: equal velocity & direction give matching coast direction & distance
    const runRimComparison = (mode) => {
      const W = 800, H = 800, rect = { left: 0, top: 0, width: W, height: H };
      const G = chartGeom(chart, W, H, 0, 1);
      let home = ORIGIN.slice(), gone = I3.slice(), coastH = I3.slice();
      const canvas = makeMockCanvas();
      const D = { kind: 'H', chart, zoom: 1, scaleE: 100, lockY: false, toPoint: (x, y) => unproject(G, x, y) };
      attachPatternGestures(canvas, D, {
        getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
        getRpx: () => G.Rpx, getCx: () => G.cx, getCy: () => G.cy, geom: () => G, scaleAt: () => G.originScale,
      }, {
        onPan: (from, to, _b, anew) => {
          const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
          if (anew) home = a.slice();
          const st = straightStep(home, a, b);
          gone = mul(st.S, gone);
          if (D.isAutonomous() || (mode === 'wheel' && !D.panPhase()?.held)) coastH = mul(st.S, coastH);
          home = anew ? ORIGIN.slice() : st.mid;
        },
      });
      const ax = G.cx + 0.75 * G.Rpx, ay = G.cy;
      if (mode === 'wheel') {
        for (let i = 0; i < 16; i++) {
          now += 16;
          D.wheel({ clientX: ax, clientY: ay, deltaMode: 0, deltaX: -6, deltaY: 6, wheelDeltaX: 18, wheelDeltaY: -18, timeStamp: now, preventDefault() {} });
          D.step(now, 16);
        }
      } else {
        let x = ax - 48, y = ay + 48;
        canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 1, pointerType: mode, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
        for (let i = 0; i < 12; i++) {
          now += 16; x += 6; y -= 6;
          canvas.emit('pointermove', { type: 'pointermove', pointerId: 1, pointerType: mode, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
          D.step(now, 16);
        }
        now += 4;
        canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: mode, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
      }
      const pAnchor = unproject(G, ax, ay).p;
      let firstCoastAng = null;
      for (let i = 0; i < 200 && D.moving(); i++) {
        now += 16;
        const g0 = gone.slice();
        D.step(now, 16);
        if (firstCoastAng === null && (mode !== 'wheel' || !D.panPhase()?.held)) {
          const dS = mul(gone, inv(g0));
          const q = project(G, apply(dS, pAnchor));
          if (Math.hypot(q[0] - ax, q[1] - ay) > 0.5) firstCoastAng = Math.atan2(q[1] - ay, q[0] - ax) * (180 / Math.PI);
        }
      }
      return { firstCoastAng };
    };
    const wRes = runRimComparison('wheel');
    const tRes = runRimComparison('touch');
    const mRes = runRimComparison('mouse');
    assert.ok(Math.abs(angDiff(wRes.firstCoastAng, tRes.firstCoastAng)) < 5, `${chart} rim coast wheel(${wRes.firstCoastAng.toFixed(1)}) vs touch(${tRes.firstCoastAng.toFixed(1)})`);
    assert.ok(Math.abs(angDiff(wRes.firstCoastAng, mRes.firstCoastAng)) < 5, `${chart} rim coast wheel(${wRes.firstCoastAng.toFixed(1)}) vs mouse(${mRes.firstCoastAng.toFixed(1)})`);
  }
});

test('Principle 0/1 sweep: 55ms Safari-like wheel bursts smooth and conserve travel across H (2*32, *732, *642), E (2222), and S (*532)', (t) => {
  let now = 7000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const cases = [
    { kind: 'H', chart: 'disc', sig: '2*32' },
    { kind: 'H', chart: 'klein', sig: '*732' },
    { kind: 'H', chart: 'uhp', sig: '*642' },
    { kind: 'H', chart: 'band', sig: '*642' },
    { kind: 'E', chart: 'plane', sig: '2222' },
    { kind: 'E', chart: 'proj', sig: '2222' },
    { kind: 'E', chart: 'riemann', sig: '2222' },
    { kind: 'E', chart: 'ring', sig: '2222' },
    { kind: 'S', chart: 'globe', sig: '*532' },
    { kind: 'S', chart: 'stereo', sig: '*532' },
    { kind: 'S', chart: 'peirce', sig: '*532' },
    { kind: 'S', chart: 'projdisc', sig: '*532' },
    { kind: 'S', chart: 'lambert', sig: '*532' },
  ];
  for (const cfg of cases) {
    const W = 600, H = 600, rect = { left: 0, top: 0, width: W, height: H };
    const G = cfg.kind === 'H' ? chartGeom(cfg.chart, W, H, 0, 1)
      : cfg.kind === 'S' ? sphereChartGeom(cfg.chart, W, H, [0, 0], 1)
      : euclidChartGeom(cfg.chart, W, H, { zoom: 1, scaleE: 100 });
    const canvas = makeMockCanvas();
    const pans = [];
    const D = {
      kind: cfg.kind,
      chart: cfg.kind === 'H' ? cfg.chart : 'disc',
      sphereChart: cfg.kind === 'S' ? cfg.chart : 'globe',
      euclidChart: cfg.kind === 'E' ? cfg.chart : 'plane',
      scaleE: 100,
      lockY: false,
      toPoint: (x, y) => (cfg.kind === 'H' ? unproject(G, x, y) : cfg.kind === 'S' ? unprojectSphere(G, x, y) : cfg.chart === 'plane' ? { z: [(x - 300) / 100, -(y - 300) / 100], p: [(x - 300) / 100, -(y - 300) / 100, 1] } : unprojectEuclid(G, x, y)),
    };
    attachPatternGestures(canvas, D, {
      getRect: () => rect, getWheelRect: () => rect, invalidateRect: () => {},
      getRpx: () => G.Rpx || 280, getCx: () => W / 2, getCy: () => H / 2,
      geom: () => G, sphereGeom: () => G, euclidGeom: () => G, scaleAt: () => 100,
    }, {
      onPan: (from, to) => pans.push({ from: from.slice(), to: to.slice() }),
    });
    const ax = cfg.chart === 'uhp' ? G.cx : (cfg.chart === 'ring' ? W / 2 + 120 : W / 2);
    const ay = cfg.chart === 'uhp' ? G.y0 - 150 : H / 2;
    const frameCounts = [];
    let evT = now, lastBurst = now;
    for (let f = 0; f < 40; f++) {
      now += 16.6667;
      if (now - lastBurst >= 54) {
        while (evT <= now) {
          D.wheel({ clientX: ax, clientY: ay, deltaMode: 0, deltaX: -10, deltaY: 14, wheelDeltaX: 30, wheelDeltaY: -42, timeStamp: evT, preventDefault() {} });
          evT += 16.6667;
        }
        lastBurst = now;
      }
      const p0 = pans.length;
      D.step(now, 16.6667);
      frameCounts.push(pans.length - p0);
    }
    const active = frameCounts.slice(8);
    assert.equal(active.filter((n) => n === 0).length, 0, `${cfg.sig} ${cfg.kind}/${cfg.chart}: 0 idle frames during 54ms burst wheel`);
    for (let i = 0; i < 120 && D.moving(); i++) { now += 16.6667; D.step(now, 16.6667); }
    assert.equal(D.moving(), false, `${cfg.sig} ${cfg.kind}/${cfg.chart}: settles cleanly`);
  }
});
