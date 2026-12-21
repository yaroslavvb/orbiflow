// Principle 10 (n-1214-155443): meter for post-hand Play heading jumps and post-swipe contradictions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import { attachPatternGestures } from '../src/pattern-gestures.js';
import { createPlayController } from '../src/play-controller.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { makeModel, parseSignature, applyView, pan, shift, settle, placed, cuspDepth, CUSP_DEPTH_MAX } from '../src/model.js';
import { WEAVE } from '../src/page-scene.js';
import { looseWeave } from '../src/page-weave.js';
import { ORIGIN, apply, mul, tidy, fromDisc, straightStep, turnAbout } from '../src/hyp.js';
import { stepSphere, panPeirce } from '../src/sphere.js';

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

/**
 * Integrated Play + pattern-gestures rig across H (disc/klein/uhp), S (globe/stereo/peirce), and E (plane/frieze).
 * Mirrors page.js wiring without DOM or WebGL.
 */
function makeIntegratedRig(sig, { view = null, chartKind = 'disc', sphereChart = 'globe', euclidChart = 'plane', rate = 1 } = {}) {
  const m = makeModel(parseSignature(sig));
  if (view) applyView(m, view);
  let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let home = ORIGIN.slice();
  const flips = [];
  const events = [];
  const canvas = makeMockCanvas();
  const rect = { left: 0, top: 0, width: 600, height: 600 };
  const D = {
    kind: m.kind,
    chart: chartKind,
    sphereChart,
    euclidChart,
    scaleE: 100,
    lockY: !!(m.st && m.st.frieze),
    toPoint: (x, y) => {
      const u = (x - 300) / 250, v = -(y - 300) / 250;
      if (m.kind === 'H') {
        if (chartKind === 'uhp') return { z: [u, Math.max(0.05, v + 1)], p: ORIGIN.slice() };
        const r2 = u * u + v * v;
        if (r2 >= 0.99) return null;
        return { z: [u, v], p: fromDisc(u, v) };
      }
      if (m.kind === 'S') {
        const r2 = u * u + v * v;
        return { z: [u, v], p: r2 < 1 ? [u, v, Math.sqrt(1 - r2)] : [u / Math.sqrt(r2), v / Math.sqrt(r2), 0] };
      }
      return { z: [(x - 300) / 100, -(y - 300) / 100], p: [(x - 300) / 100, -(y - 300) / 100, 1] };
    },
  };
  let ctrl = null;

  const moveStep = (step) => {
    const S = step && step.S;
    if (!S || !S.every(Number.isFinite)) return false;
    const was = { view: m.st.view.slice(), root: m.st.root, gone, home };
    shift(m, S);
    if (step.mid) home = step.mid;
    gone = tidy(mul(S, gone));
    if (!m.st.elementary) {
      const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (!(c[2] < Math.cosh(2.2))) settle(m);
    }
    if (!placed(m) || cuspDepth(m) > CUSP_DEPTH_MAX + 1e-6) {
      m.st.view = was.view; m.st.root = was.root; gone = was.gone; home = was.home;
      return false;
    }
    ctrl.ride(S);
    return true;
  };

  const movePattern = (from, to, batch = false, anew = false) => {
    if (m.kind === 'S') {
      if (sphereChart === 'peirce') panPeirce(m.st, to[0] - from[0], to[1] - from[1]);
      else pan(m, from, to);
      return true;
    }
    if (m.kind === 'E') {
      const frieze = !!(m.st && m.st.frieze);
      pan(m, from, frieze ? [to[0], from[1]] : to);
      if (frieze) m.st.view[5] = 0;
      return true;
    }
    const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
    if (anew) home = a.slice();
    const step = straightStep(home, a, b);
    const ok = moveStep(step);
    if (anew) home = ORIGIN.slice();
    return ok;
  };

  const turnPattern = (p, a, _free = false, _own = false, rotation = null) => {
    if (m.kind === 'S') { stepSphere(m.st, p[0] * a, p[1] * a, p[2] * a, rotation); return; }
    if (m.kind === 'E') {
      const c = Math.cos(a), s = Math.sin(a), V = m.st.view;
      m.st.view = [c * V[0] - s * V[3], c * V[1] - s * V[4], c * V[2] - s * V[5], s * V[0] + c * V[3], s * V[1] + c * V[4], s * V[2] + c * V[5], 0, 0, 1];
      return;
    }
    if (p && p[2] >= 1) { moveStep({ S: turnAbout(p, a) }); home = ORIGIN.slice(); }
  };

  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: () => rect,
      invalidateRect: () => {},
      getRpx: () => 250,
      getCx: () => 300,
      getCy: () => 300,
      geom: () => ({ S: 250, Rpx: 250, cx: 300, y0: 300, originScale: 250 }),
      scaleAt: () => 250,
    },
    {
      onPan: (from, to, batch = false, anew = false) => { ctrl.handOnPlay(); movePattern(from, to, batch, anew); },
      onTurn: (p, a) => { ctrl.handOnPlay(); turnPattern(p, a); },
      onPanEnd: () => { if (m.kind === 'H') settle(m); },
      onMotion: () => {},
      onZoom: () => {},
    },
  );

  ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => chartKind, getGone: () => gone }),
    getSphereChart: () => sphereChart,
    activeEuclidChart: () => euclidChart,
    getWeave: () => null,
    getWeaveOpts: () => WEAVE,
    isFluidy: () => false,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => D,
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; },
    resetHome: () => { home = ORIGIN.slice(); },
    getSkipLog: () => ({ recordEvent: (op, detail) => events.push({ op, detail }), recordAction() {} }),
    getGoBtn: () => null,
    orderAt: (f) => (m.st && m.st.orders && m.st.orders[f]) || 0,
    playable: () => null,
    moveStep,
    movePattern,
    turnPattern,
    fenceFlat: () => false,
    settleAll: () => { if (m.kind === 'H') settle(m); },
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => looseWeave(m),
    onPlayDirFlip: (d) => flips.push(d),
  });

  if (rate !== 1) ctrl.setPath({ rate, dir: null }, true);
  return { m, D, canvas, ctrl, flips, events, moveStep };
}

test('D.swipeInfo distinguishes steering trackpad swipes and flings from tiny pre-pinch slides, held drags, and turns', (t) => {
  let now = 1000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const { D, canvas } = makeIntegratedRig('*237');

  // 1. Tiny 17 px pre-pinch slide (Mon 7 Dec 19:46): NOT a steering swipe
  D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -4, deltaY: 8, wheelDeltaX: 12, wheelDeltaY: -24, timeStamp: now, preventDefault() {} });
  now += 16;
  D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -4, deltaY: 9, wheelDeltaX: 12, wheelDeltaY: -27, timeStamp: now, preventDefault() {} });
  assert.equal(D.swipeInfo().steering, false, '17 px pre-pinch slide must not mark steering');

  // 2. Deliberate trackpad swipe (10 wheel events of 20 px right -> deltaX = -20 -> math +x): IS steering
  now += 400;
  for (let i = 0; i < 10; i++) {
    D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -20, deltaY: 0, wheelDeltaX: 60, wheelDeltaY: 0, timeStamp: now, preventDefault() {} });
    D.step(now, 16);
    now += 16;
  }
  const sw = D.swipeInfo();
  assert.equal(sw.steering, true, '200 px trackpad wheel swipe marks steering');
  assert.equal(sw.kind, 'wheel');
  assert.ok(sw.dir[0] > 0.99 && Math.abs(sw.dir[1]) < 1e-6, `rightward swipe dir=${sw.dir}`);

  // 3. Held drag (53 px, paused 150 ms before release): clears previous swipe and is NOT steering
  now += 400;
  canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300, clientY: 300, timeStamp: now, target: canvas });
  for (let i = 1; i <= 8; i++) {
    now += 16;
    canvas.emit('pointermove', { type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300 + i * 6, clientY: 300 - i * 3, timeStamp: now, target: canvas });
    D.step(now, 16);
  }
  now += 150; // held still before lifting
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 348, clientY: 276, timeStamp: now, target: canvas });
  assert.equal(D.swipeInfo().steering, false, 'held drag released at rest must not mark steering');

  // 4. Touch/pen flick released in motion: IS steering with math (+right, +up) direction
  for (const pointerType of ['touch', 'pen']) {
    now += 400;
    canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 2, pointerType, button: 0, clientX: 300, clientY: 300, timeStamp: now, target: canvas });
    for (let i = 1; i <= 8; i++) {
      now += 16;
      canvas.emit('pointermove', { type: 'pointermove', pointerId: 2, pointerType, button: 0, clientX: 300, clientY: 300 - i * 16, timeStamp: now, target: canvas });
      D.step(now, 16);
    }
    now += 8;
    canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType, button: 0, clientX: 300, clientY: 300 - 128, timeStamp: now, target: canvas });
    const fl = D.swipeInfo();
    assert.equal(fl.steering, true, `${pointerType} flick marks steering`);
    assert.equal(fl.kind, 'fling');
    assert.ok(fl.dir[1] > 0.99 && Math.abs(fl.dir[0]) < 1e-6, `${pointerType} upward flick dir=${fl.dir}`);
    D.stop();
  }
});

test('Play meter has zero false play-dir-flip alarms on Mon 7 Dec gestures (17 px pre-pinch slide, held drag, pure turn)', (t) => {
  let now = 1000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const { D, canvas, ctrl, flips } = makeIntegratedRig('*237');
  assert.equal(ctrl.goOn(true), true);
  for (let i = 0; i < 20; i++) { now += 16.67; ctrl.stepPlay(now, 16.67); }

  // 17 px accidental slide + pinch zoom
  D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -4, deltaY: 8, wheelDeltaX: 12, wheelDeltaY: -24, timeStamp: now, preventDefault() {} });
  now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
  D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -4, deltaY: 9, wheelDeltaX: 12, wheelDeltaY: -27, timeStamp: now, preventDefault() {} });
  for (let i = 0; i < 40; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
  assert.equal(flips.length, 0, `17 px pre-pinch slide caused false flips: ${JSON.stringify(flips)}`);

  // Short held drag (53 px, held 150 ms)
  canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 280, clientY: 315, timeStamp: now, target: canvas });
  for (let i = 1; i <= 9; i++) {
    now += 16.67;
    canvas.emit('pointermove', { type: 'pointermove', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 280 + 5 * i, clientY: 315 - 3 * i, timeStamp: now, target: canvas });
    D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
  }
  for (let i = 0; i < 10; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 325, clientY: 288, timeStamp: now, target: canvas });
  for (let i = 0; i < 20; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
  assert.equal(flips.length, 0, `held 53 px drag caused false flips: ${JSON.stringify(flips)}`);
  assert.equal(ctrl.playSummary().dirFlips, 0);

  // Pure rotation via Safari gesturechange
  D.gesture({ type: 'gesturestart', clientX: 300, clientY: 300, timeStamp: now, preventDefault() {} });
  for (let i = 1; i <= 6; i++) {
    now += 16.67;
    D.gesture({ type: 'gesturechange', clientX: 300, clientY: 300, scale: 1, rotation: i * 15, timeStamp: now, preventDefault() {} });
    D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
  }
  now += 120;
  D.gesture({ type: 'gestureend', clientX: 300, clientY: 300, scale: 1, rotation: 90, timeStamp: now, preventDefault() {} });
  for (let i = 0; i < 20; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
  assert.equal(flips.length, 0, `pure 90 deg rotation caused false flips: ${JSON.stringify(flips)}`);
});

test('Play meter catches an abrupt unblended heading jump on hand resync and a post-swipe heading contradiction', () => {
  // Directly verify the meter on a mock disc whose swipeInfo reports a rightward swipe while Play stays going upward/leftward
  const flips = [];
  const recorded = [];
  let moving = true;
  let sw = { seq: 1, kind: 'wheel', dir: [1, 0], px: 200, netPx: 200, steering: true };
  const m = makeModel(parseSignature('532'));
  const ctrl = createPlayController({
    ...playState(() => m),
    getSphereChart: () => 'globe', activeEuclidChart: () => 'plane',
    getWeave: () => null, getWeaveOpts: () => WEAVE, isFluidy: () => false,
    isRosette: () => false, isFrieze: () => false, isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => moving, swipeInfo: () => sw }),
    getPaneState: () => ({ paneOn: false }),
    resetGone: () => {}, resetHome: () => {},
    getSkipLog: () => ({ recordEvent: (op, detail) => recorded.push({ op, detail }), recordAction() {} }),
    getGoBtn: () => null, orderAt: () => 0, playable: () => null,
    moveStep: () => {}, movePattern: () => {}, turnPattern: () => {}, fenceFlat: () => false, settleAll: () => {},
    panePush: () => {}, refreshPreview: () => {}, fluidMarkDirty: () => {}, markDirty2: () => {},
    request: () => {}, address: () => {}, clearGlide: () => {}, unslide: () => {}, finishMoves: () => {},
    looseWeave: () => ({ classes: [], lmin: 0 }),
    onPlayDirFlip: (d) => flips.push(d),
  });
  assert.equal(ctrl.goOn(true), true);
  // Set axis so Play moves straight UP (dirDeg = 90) while swipe was RIGHT (dirDeg = 0),
  // and mark handledSwipeSeq=1 beforehand so steering skips this swipe (simulating unfixed Play).
  const q = ctrl.getPlay();
  q.axis = [-1, 0, 0];
  q.handledSwipeSeq = 1;
  assert.equal(computePlayDirDeg(q, 'S'), 90);
  // Step once while moving so activeSwipe is observed, then stop moving so meter checks the contradiction.
  ctrl.stepPlay(16, 16);
  moving = false;
  q.axis = [-1, 0, 0];
  ctrl.stepPlay(32, 16);
  assert.equal(flips.length, 1, 'meter must emit play-dir-flip when Play contradicts a steering swipe by 90 deg');
  assert.equal(flips[0].reason, 'hand-swipe');
  assert.ok(flips[0].deltaDeg >= 85 && flips[0].deltaDeg <= 95, `deltaDeg=${flips[0].deltaDeg}`);
  assert.ok(recorded.some((e) => e.op === 'play-dir-flip' && e.detail.reason === 'hand-swipe'));
  assert.equal(ctrl.playSummary().dirFlips, 1);
});

const angApart = (a, b) => Math.abs((((b - a) % 360) + 540) % 360 - 180);

test('n-1214-155443 class sweep: trackpad wheel swipes persist Play heading across Disc, Klein, Globe, Stereo, Projdisc, Lambert, Peirce, Plane, and Frieze with 0 flips', (t) => {
  let now = 1000;
  t.mock.method(globalThis.performance, 'now', () => now);
  const cases = [
    ['3333 disc x16 (his view)', '3333', { view: '1_2.4030578977_1.4909779401_1.4179155326', chartKind: 'disc', rate: 16 }, [90, -90, 180]],
    ['3333 disc x1', '3333', { view: '1_2.4030578977_1.4909779401_1.4179155326', chartKind: 'disc', rate: 1 }, [90, -60]],
    ['3333 klein x16', '3333', { view: '1_2.4030578977_1.4909779401_1.4179155326', chartKind: 'klein', rate: 16 }, [90, -120]],
    ['*237 disc x4', '*237', { chartKind: 'disc', rate: 4 }, [90, -90]],
    ['24i disc x4 (cusped)', '24i', { chartKind: 'disc', rate: 4 }, [90, -90]],
    ['433 disc x4', '433', { chartKind: 'disc', rate: 4 }, [75]],
    ['532 globe', '532', { sphereChart: 'globe', rate: 1 }, [90, 180]],
    ['532 stereo', '532', { sphereChart: 'stereo', rate: 1 }, [-90]],
    ['*532 projdisc', '*532', { sphereChart: 'projdisc', rate: 1 }, [60]],
    ['532 lambert', '532', { sphereChart: 'lambert', rate: 1 }, [-110]],
    ['532 peirce', '532', { sphereChart: 'peirce', rate: 1 }, [90, 45]],
    ['2222 plane', '2222', { euclidChart: 'plane', rate: 1 }, [90, -45, 180]],
    ['*632 plane', '*632', { euclidChart: 'plane', rate: 1 }, [120]],
  ];
  for (const [label, sig, opts, offsets] of cases) {
    const { m, D, ctrl, flips } = makeIntegratedRig(sig, opts);
    assert.equal(ctrl.goOn(true), true, label);
    for (let i = 0; i < 30; i++) { now += 16.67; ctrl.stepPlay(now, 16.67); }
    for (const delta of offsets) {
      now += 400; // fresh wheel gesture
      const before = ctrl.playSummary().dirDeg;
      assert.ok(Number.isFinite(before), `${label}: finite heading before swipe`);
      const wantDeg = ((((before + delta) % 360) + 540) % 360) - 180;
      const rad = (wantDeg * Math.PI) / 180;
      const dx = -28 * Math.cos(rad), dy = 28 * Math.sin(rad);
      for (let i = 0; i < 20; i++) {
        now += 16.67;
        D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: dx, deltaY: dy, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy, timeStamp: now, preventDefault() {} });
        D.step(now, 16.67);
        ctrl.stepPlay(now, 16.67);
      }
      // Run past wheel drain and any smooth line blend, tracking max single-frame heading jump after drain
      let prevAfter = null, maxPostJump = 0;
      for (let i = 0; i < 120; i++) {
        now += 16.67;
        D.step(now, 16.67);
        ctrl.stepPlay(now, 16.67);
        if (!D.moving() && !D.hasHand()) {
          const d = ctrl.playSummary().dirDeg;
          if (prevAfter !== null && d !== null) maxPostJump = Math.max(maxPostJump, angApart(prevAfter, d));
          prevAfter = d;
        }
      }
      const after = ctrl.playSummary();
      const err = angApart(wantDeg, after.dirDeg);
      assert.ok(err < 18, `${label} (+${delta} deg): wanted ${wantDeg.toFixed(1)}, got ${after.dirDeg} (err=${err.toFixed(1)} deg)`);
      assert.ok(maxPostJump < 12, `${label} (+${delta} deg): no abrupt post-drain heading snap (max ${maxPostJump.toFixed(1)} deg/frame)`);
      assert.equal(flips.length, 0, `${label} (+${delta} deg): 0 play-dir-flip anomalies (got ${JSON.stringify(flips)})`);
      if (m.kind === 'H') {
        assert.ok(after.len > 0 && after.lap, `${label} (+${delta} deg): settled on closed periodic geodesic (len=${after.len})`);
      }
    }
  }

  // Frieze (*22i): horizontal swipes steer Play left or right while preserving exact period
  {
    const { D, ctrl, flips } = makeIntegratedRig('*22i', { euclidChart: 'plane', rate: 1 });
    assert.equal(ctrl.goOn(true), true);
    for (let i = 0; i < 20; i++) { now += 16.67; ctrl.stepPlay(now, 16.67); }
    for (const [sign, want] of [[1, 0], [-1, 180]]) {
      now += 400;
      for (let i = 0; i < 12; i++) {
        now += 16.67;
        D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -sign * 24, deltaY: 0, wheelDeltaX: sign * 72, wheelDeltaY: 0, timeStamp: now, preventDefault() {} });
        D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
      }
      for (let i = 0; i < 60; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
      const s = ctrl.playSummary();
      assert.ok(angApart(want, s.dirDeg) < 1, `frieze swipe ${sign}: wanted ${want}, got ${s.dirDeg}`);
      assert.ok(s.len > 0, 'frieze keeps exact period');
      assert.equal(flips.length, 0);
    }
  }

  // Wallpaper arbitrary-angle long run wraps cleanly via lattice basis without unbounded drift
  for (const sig of ['2222', '*632', '22x']) {
    const { m, D, ctrl, flips } = makeIntegratedRig(sig, { euclidChart: 'plane', rate: 16 });
    assert.equal(ctrl.goOn(true), true, sig);
    for (let i = 0; i < 10; i++) { now += 16.67; ctrl.stepPlay(now, 16.67); }
    const rad = (37 * Math.PI) / 180;
    for (let i = 0; i < 12; i++) {
      now += 16.67;
      D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -25 * Math.cos(rad), deltaY: 25 * Math.sin(rad), wheelDeltaX: 75 * Math.cos(rad), wheelDeltaY: -75 * Math.sin(rad), timeStamp: now, preventDefault() {} });
      D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
    }
    for (let i = 0; i < 600; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
    const s = ctrl.playSummary();
    assert.ok(angApart(37, s.dirDeg) < 1, `${sig} diagonal heading persisted: ${s.dirDeg}`);
    assert.ok(Math.hypot(m.st.view[2], m.st.view[5]) < 36 && s.laps >= 1, `${sig} lattice-wrapped cleanly (${m.st.view[2].toFixed(1)}, ${m.st.view[5].toFixed(1)}, laps=${s.laps})`);
    assert.equal(flips.length, 0, `${sig} diagonal long run: 0 flips`);
  }

  // UHP: Play stays upright along the chart's own zoom (never fights into a tilted line or logs a dir flip)
  for (const sig of ['3333', '23i']) {
    const { D, ctrl, flips } = makeIntegratedRig(sig, { chartKind: 'uhp', rate: 4 });
    assert.equal(ctrl.goOn(true), true, `${sig} uhp`);
    for (let i = 0; i < 20; i++) { now += 16.67; ctrl.stepPlay(now, 16.67); }
    for (let i = 0; i < 14; i++) {
      now += 16.67;
      D.wheel({ clientX: 300, clientY: 300, deltaMode: 0, deltaX: -24, deltaY: 10, wheelDeltaX: 72, wheelDeltaY: -30, timeStamp: now, preventDefault() {} });
      D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
    }
    for (let i = 0; i < 120; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
    assert.equal(ctrl.isOn(), true, `${sig} uhp still playing after swipe`);
    assert.equal(flips.length, 0, `${sig} uhp swipe: 0 play-dir-flip anomalies`);
  }
});

test('n-1214-155443 pointer sweep: finger, Apple Pencil, and mouse flicks steer Play cleanly; held drags keep Play line', (t) => {
  let now = 1000;
  t.mock.method(globalThis.performance, 'now', () => now);
  for (const [sig, opts] of [['3333', { chartKind: 'disc', rate: 4 }], ['3333', { chartKind: 'klein', rate: 4 }], ['532', { sphereChart: 'globe', rate: 1 }], ['2222', { euclidChart: 'plane', rate: 1 }]]) {
    for (const pointerType of ['touch', 'pen', 'mouse']) {
      const { D, canvas, ctrl, flips } = makeIntegratedRig(sig, opts);
      assert.equal(ctrl.goOn(true), true);
      for (let i = 0; i < 20; i++) { now += 16.67; ctrl.stepPlay(now, 16.67); }
      const before = ctrl.playSummary().dirDeg;
      const wantDeg = ((((before + 90) % 360) + 540) % 360) - 180;
      const rad = (wantDeg * Math.PI) / 180;
      // Screen coords: +x right, +y down -> math direction rad is screen (+cos, -sin)
      const vx = 14 * Math.cos(rad), vy = -14 * Math.sin(rad);
      let x = 300, y = 300;
      canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 3, pointerType, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
      for (let i = 1; i <= 8; i++) {
        now += 16.67; x += vx; y += vy;
        canvas.emit('pointermove', { type: 'pointermove', pointerId: 3, pointerType, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
        D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
      }
      now += 8;
      canvas.emit('pointerup', { type: 'pointerup', pointerId: 3, pointerType, button: 0, clientX: x, clientY: y, timeStamp: now, target: canvas });
      for (let i = 0; i < 240; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
      const after = ctrl.playSummary();
      const err = angApart(wantDeg, after.dirDeg);
      assert.ok(err < 18, `${sig} ${opts.chartKind || opts.sphereChart || opts.euclidChart} ${pointerType}: wanted ${wantDeg.toFixed(1)}, got ${after.dirDeg} (err=${err.toFixed(1)})`);
      assert.equal(flips.length, 0, `${sig} ${pointerType}: 0 play-dir-flip anomalies`);
    }
  }

  // Held positioning drag (160 ms pause before lift) on Globe and Plane preserves original Play heading (Sun 6 Dec)
  for (const [sig, opts] of [['532', { sphereChart: 'globe' }], ['*632', { euclidChart: 'plane' }]]) {
    const { D, canvas, ctrl, flips } = makeIntegratedRig(sig, opts);
    assert.equal(ctrl.goOn(true), true);
    for (let i = 0; i < 20; i++) { now += 16.67; ctrl.stepPlay(now, 16.67); }
    const before = ctrl.playSummary().dirDeg;
    canvas.emit('pointerdown', { type: 'pointerdown', pointerId: 9, pointerType: 'mouse', button: 0, clientX: 260, clientY: 320, timeStamp: now, target: canvas });
    for (let i = 1; i <= 10; i++) {
      now += 16.67;
      canvas.emit('pointermove', { type: 'pointermove', pointerId: 9, pointerType: 'mouse', button: 0, clientX: 260 + i * 12, clientY: 320 - i * 8, timeStamp: now, target: canvas });
      D.step(now, 16.67); ctrl.stepPlay(now, 16.67);
    }
    for (let i = 0; i < 12; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
    canvas.emit('pointerup', { type: 'pointerup', pointerId: 9, pointerType: 'mouse', button: 0, clientX: 380, clientY: 240, timeStamp: now, target: canvas });
    for (let i = 0; i < 30; i++) { now += 16.67; D.step(now, 16.67); ctrl.stepPlay(now, 16.67); }
    assert.equal(flips.length, 0, `${sig} held drag: 0 flips`);
    if (sig === '*632') assert.ok(angApart(before, ctrl.playSummary().dirDeg) < 1e-6, 'flat held drag preserves exact Play direction');
  }
});
