// Riemann's sphere Play axis tests (n-1214-213820):
// Play spins about a 3D axis fixed in the Riemann sphere (equatorial symmetry axes picked by the dial on
// wallpapers, polar axis [0, 0, 1] on rosettes), carried rigidly across hand drags, wheel turns, and twists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import { makeModel, parseSignature } from '../src/model.js';
import { euclidSubtype, euclidChartGeom, defaultRiemannView, stepRiemannView, spinRiemannView } from '../src/euclid-chart.js';
import { createPlayController } from '../src/play-controller.js';
import { riemannAxisStep } from '../src/play-step.js';
import { rodrigues, mul3, apply3 } from '../src/gl-math.js';
import { TC_PERIOD } from '../src/tc-store.js';
import { load, stand } from '../mini/test/kit.js';

const WEAVE = { W0: 0.055, CUT: 2.2, FADE0: 2.1, simple: true };

const matT = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const sphereAxis = (R, viewAxis) => apply3(matT(R), viewAxis);
const vecErr = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const matErr = (A, B) => Math.max(...A.map((v, i) => Math.abs(v - B[i])));

function makeRiemannRig(sig, { R0 = null, W = 1705, H = 1026 } = {}) {
  const m = makeModel(parseSignature(sig));
  const sub = euclidSubtype(m) || 'wallpaper';
  let R = R0 ? R0.slice() : defaultRiemannView(sub);
  let hand = false;
  let moving = false;
  let swipe = null;
  const turns = [];
  const dirFlips = [];

  const geomNow = () => euclidChartGeom('riemann', W, H, { subtype: sub, zoom: 1, riemannView: R });

  const ctrl = createPlayController({
    ...playState(() => m),
    getSphereChart: () => 'globe',
    activeEuclidChart: () => 'riemann',
    getWeave: () => null,
    getWeaveOpts: () => WEAVE,
    isFluidy: () => false,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({
      stop() {},
      hasHand: () => hand,
      moving: () => moving,
      swipeInfo: () => swipe,
      euclidGeom: geomNow,
      paintView: () => {
        const ge = geomNow();
        return {
          kind: 'E', chart: 'riemann', W, H, zoom: 1,
          originScale: ge.originScale, scaleE: ge.scaleE, Rpx: ge.Rpx, cx: W / 2, cy: H / 2,
          geom: null, sphereGeom: null, euclidGeom: ge,
        };
      },
    }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => {},
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt: () => 0,
    playable: () => null,
    moveStep: () => {},
    movePattern: (from, to) => { R = stepRiemannView(R, from, to); },
    turnPattern: (p, by) => { turns.push({ p, by }); },
    fenceFlat: () => false,
    settleAll: () => {},
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => ({ classes: [], lmin: 0 }),
    onPlayDirFlip: (d) => dirFlips.push(d),
  });

  return {
    m,
    ctrl,
    getR: () => R.slice(),
    drag: (from, to) => { R = stepRiemannView(R, from, to); },
    twist: (ang) => { R = spinRiemannView(R, ang); },
    setHand: (v) => { hand = v; },
    setMoving: (v) => { moving = v; },
    setSwipe: (v) => { swipe = v; },
    turns,
    dirFlips,
  };
}

test('riemannAxisStep reproduces exact rodrigues(axis, by) * R across all octants and signs', () => {
  const R0 = defaultRiemannView('wallpaper');
  const axes = [
    [1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1],
    [1, 1, 1], [-1, 2, -0.5], [0.2, -0.3, 0.93], [-0.4, -0.5, -0.77],
  ];
  for (const raw of axes) {
    const l = Math.hypot(raw[0], raw[1], raw[2]);
    const u = [raw[0] / l, raw[1] / l, raw[2] / l];
    for (const ang of [0.005, 0.12, -0.07, 1.1]) {
      const step = riemannAxisStep(u, ang);
      assert.ok(step, `axis ${u} ang ${ang}`);
      const got = stepRiemannView(R0, step.from, step.to);
      const want = mul3(rodrigues(u[0] * ang, u[1] * ang, u[2] * ang), R0);
      assert.ok(matErr(got, want) < 1e-11, `axis ${u} ang ${ang}: maxErr=${matErr(got, want)}`);
    }
  }
});

test('n-1214-213820 wallpaper class sweep: Play spins about sphere-fixed axis, carried by drags/twists/wheels, and dial picks sphere axis', () => {
  for (const sig of ['442', '2222', '*632', '333', 'o']) {
    const rig = makeRiemannRig(sig);
    const { ctrl } = rig;
    assert.equal(ctrl.goOn(true), true, sig);
    const q0 = ctrl.playSummary();
    assert.ok(q0 && Array.isArray(q0.axis), `${sig}: Play has 3D sphere axis`);
    const aSphere0 = sphereAxis(rig.getR(), q0.axis);
    assert.ok(Math.abs(aSphere0[2]) < 1e-9, `${sig}: wallpaper axis lies in sphere equator (${aSphere0})`);

    // Advance 25 Play frames and check actual SO(3) rotation axis matches q.axis and sphere axis stays invariant
    let prevR = rig.getR();
    for (let i = 0; i < 25; i++) {
      ctrl.stepPlay(1000 + i * 16.67, 16.67);
      const curR = rig.getR();
      const q = ctrl.playSummary();
      const dR = mul3(curR, matT(prevR));
      // dR leaves q.axis invariant: dR * q.axis == q.axis
      assert.ok(vecErr(apply3(dR, q.axis), q.axis) < 1e-9, `${sig} frame ${i}: spin preserves axis`);
      assert.ok(vecErr(sphereAxis(curR, q.axis), aSphere0) < 1e-9, `${sig} frame ${i}: sphere-fixed axis invariant`);
      prevR = curR;
    }

    // Manual 3D drag UP + diagonal + two-finger twist during Play (including trackpad wheel swipeInfo!)
    const axisBeforeDrag = ctrl.playSummary().axis.slice();
    rig.setHand(true);
    rig.setSwipe({ seq: 1, steering: true, dir: [0, 1], kind: 'wheel' });
    rig.drag([0, 0], [0.25, 0.55]);
    ctrl.stepPlay(1500, 16.67);
    rig.twist(0.65);
    ctrl.stepPlay(1517, 16.67);
    rig.setHand(false);
    for (let i = 0; i < 15; i++) ctrl.stepPlay(1534 + i * 16.67, 16.67);

    const qAfter = ctrl.playSummary();
    const tiltDeg = Math.acos(Math.max(-1, Math.min(1,
      axisBeforeDrag[0] * qAfter.axis[0] + axisBeforeDrag[1] * qAfter.axis[1] + axisBeforeDrag[2] * qAfter.axis[2]))) * 180 / Math.PI;
    assert.ok(tiltDeg > 15, `${sig}: hand drag+twist tilted view-space spin axis (got ${tiltDeg.toFixed(1)}°)`);
    assert.ok(vecErr(sphereAxis(rig.getR(), qAfter.axis), aSphere0) < 1e-9, `${sig}: sphere-fixed axis survived drag+twist+wheel`);
    assert.equal(rig.dirFlips.length, 0, `${sig}: zero false dir flips on sphere drag/wheel`);

    // Dial picks a different axis relative to the tilted sphere's own frame
    const ticks = ctrl.pathTicks();
    assert.ok(ticks.length >= 2, `${sig}: dial has symmetry ticks (${ticks})`);
    const Rtilted = rig.getR();
    const pickA = ticks[0];
    const pickB = ticks.find((deg) => Math.abs(((deg - pickA + 540) % 360) - 180) >= 40) ?? ticks[1];
    ctrl.setPath({ rate: 16, dir: pickA }, true);
    ctrl.stepPlay(1900, 16.67);
    const axisA = sphereAxis(rig.getR(), ctrl.playSummary().axis);
    const radA = (pickA * Math.PI) / 180;
    assert.ok(vecErr(axisA, [-Math.sin(radA), Math.cos(radA), 0]) < 0.03, `${sig} dir=${pickA}: axis relative to sphere`);

    ctrl.setPath({ rate: 16, dir: pickB }, true);
    ctrl.stepPlay(1917, 16.67);
    const axisB = sphereAxis(rig.getR(), ctrl.playSummary().axis);
    const radB = (pickB * Math.PI) / 180;
    assert.ok(vecErr(axisB, [-Math.sin(radB), Math.cos(radB), 0]) < 0.03, `${sig} dir=${pickB}: axis relative to sphere`);
    assert.ok(vecErr(axisA, axisB) > 0.5, `${sig}: distinct dial picks give distinct sphere axes`);

    // Reverse rate flips spin sense about the exact same tilted axis
    const axBeforeRev = ctrl.playSummary().axis.slice();
    ctrl.setPath({ rate: -16, dir: pickB }, true);
    ctrl.stepPlay(1934, 16.67);
    const axAfterRev = ctrl.playSummary().axis;
    assert.ok(vecErr(axAfterRev, [-axBeforeRev[0], -axBeforeRev[1], -axBeforeRev[2]]) < 0.03, `${sig}: negative rate reverses spin about same tilted sphere axis`);

    // Rate-only change keeps tilted axis without resync
    const Rnow = rig.getR();
    assert.ok(Rtilted.length === 9 && Rnow.length === 9);
    ctrl.setPath({ rate: -4, dir: pickB }, true);
    assert.equal(ctrl.playSummary().resync, false, `${sig}: rate-only change does not resync`);
    ctrl.stopPlay();
  }
});

test('n-1214-213820 rosette class sweep: Play spins riemannView about sphere polar axis [0,0,1] and tilts with drags/twists', () => {
  for (const sig of ['5.', '*3.', '2.', '.', '8.']) {
    const rig = makeRiemannRig(sig);
    const { ctrl } = rig;
    const flatViewBefore = rig.m.st.view.slice();
    assert.equal(ctrl.goOn(true), true, sig);
    const q0 = ctrl.playSummary();
    assert.ok(q0 && q0.spin && Array.isArray(q0.axis), `${sig}: rosette on Riemann has 3D polar axis`);
    assert.ok(vecErr(sphereAxis(rig.getR(), q0.axis), [0, 0, 1]) < 1e-9, `${sig}: starts around sphere polar axis [0,0,1]`);

    const R0 = rig.getR();
    for (let i = 0; i < 20; i++) ctrl.stepPlay(1000 + i * 16.67, 16.67);
    assert.ok(matErr(rig.getR(), R0) > 0.05, `${sig}: Play rotated riemannView`);
    assert.deepEqual(rig.m.st.view, flatViewBefore, `${sig}: flat m.st.view untouched`);
    assert.equal(rig.turns.length, 0, `${sig}: did not use screen-fixed spinRiemannView/turnPattern`);
    assert.ok(vecErr(sphereAxis(rig.getR(), ctrl.playSummary().axis), [0, 0, 1]) < 1e-9, `${sig}: polar axis invariant`);

    // Tilt sphere dramatically by hand drag + twist
    const axBefore = ctrl.playSummary().axis.slice();
    rig.drag([0, 0], [0.5, -0.45]);
    ctrl.stepPlay(1400, 16.67);
    rig.twist(-0.8);
    ctrl.stepPlay(1417, 16.67);
    for (let i = 0; i < 15; i++) ctrl.stepPlay(1434 + i * 16.67, 16.67);

    const axAfter = ctrl.playSummary().axis;
    const tiltDeg = Math.acos(Math.max(-1, Math.min(1,
      axBefore[0] * axAfter[0] + axBefore[1] * axAfter[1] + axBefore[2] * axAfter[2]))) * 180 / Math.PI;
    assert.ok(tiltDeg > 25, `${sig}: hand drag+twist tilted rosette polar axis (${tiltDeg.toFixed(1)}°)`);
    assert.ok(vecErr(sphereAxis(rig.getR(), axAfter), [0, 0, 1]) < 1e-9, `${sig}: polar axis stayed locked to sphere [0,0,1]`);
    ctrl.stopPlay();
  }
});

test('n-1214-213820 episode 18318 tilted ball: dir=0 spins about R_ball * [0, 1, 0], not screen [0, 1, 0]', () => {
  const [w, x, y, z] = [0.6963037, 0.6166644, 0.3249628, 0.1711295];
  const Rball = [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
  const rig = makeRiemannRig('442', { R0: Rball });
  rig.ctrl.setPath({ rate: 16, dir: 0 }, true);
  rig.ctrl.goOn(true);
  const ax = rig.ctrl.playSummary().axis;
  const wantViewAxis = apply3(Rball, [0, 1, 0]);
  assert.ok(vecErr(ax, wantViewAxis) < 1e-6, `expected R_ball*[0,1,0]=${wantViewAxis}, got ${ax}`);
  // Confirm it is far from screen [0, 1, 0] (episode 18318 had sphere +Y pointing nearly straight at viewer!)
  assert.ok(vecErr(ax, [0, 1, 0]) > 1.0, `axis must be sphere-fixed, not screen [0,1,0] (got ${ax})`);
});

const WALLPAPERS = ['o', '2222', '22*', '22x', '**', '*x', 'xx', '*2222', '2*22', '442', '*442', '4*2', '333', '*333', '3*3', '632', '*632'], TURN = 2 * Math.PI;
/** The way that Play sets out on, at speed 1: its axis on the ball itself, and its pace. */
function wayOf(sig, dir) {
  const rig = makeRiemannRig(sig);
  rig.ctrl.setPath({ rate: 1, dir }, true);
  assert.equal(rig.ctrl.goOn(true), true, `${sig} ${dir}`);
  const q = rig.ctrl.playSummary();
  return { axis: sphereAxis(rig.getR(), q.axis), v: q.v, Rpx: euclidChartGeom('riemann', 1705, 1026, {}).Rpx };
}

test('a way that has a name goes once round the ball in a period, a glide too, and a turn by its own angle', () => {
  for (const [sig, dir, angle] of [['*442', 'mirror', TURN], ['*442', 'mirror.0', TURN], ['22x', 'glide', TURN], ['xx', 'glide.0', TURN], ['*x', 'glide', TURN], ['o', 'handle.0', TURN], ['o', 'slide', TURN], ['2222', 'spin', TURN], ['442', 'orbit.4', TURN / 4]]) {
    const { v } = wayOf(sig, dir);
    assert.ok(Math.abs(v * TC_PERIOD - angle) < 1e-9, `${sig} ${dir}: ${v * TC_PERIOD} for ${angle}`);
  }
});

// His word of Tue 29 Dec 2026, 07:14, to the question whether Play should roll the ball in Orbiflow Mini too: "match full and mini behavior".
test('Orbiflow Mini rolls its ball about the same axis and as fast, unasked and by the same link', () => {
  const ways = [...WALLPAPERS.map((sig) => [sig, null]), ['442', 0], ['442', 90], ['2222', 180], ['*442', 270], ['*442', 'mirror.0'], ['22x', 'glide'], ['o', 'handle.0']];
  for (const [sig, dir] of ways) {
    const name = `${sig} ${dir ?? 'unasked'}`, full = wayOf(sig, dir), state = load(`#k=${sig}&chart=riemann&play=1${dir === null ? '' : `&dir=${dir}`}`), { eye, step } = stand(state);
    step(30);
    const was = eye.pose().ball;
    step(6);
    // (the ball of Mini leads from the picture to the ball, the one of the full app from the ball to the picture)
    const back = mul3(was, matT(eye.pose().ball)), axis = [back[7] - back[5], back[2] - back[6], back[3] - back[1]], sine = Math.hypot(...axis) / 2, pace = 10 * Math.atan2(sine, (back[0] + back[4] + back[8] - 1) / 2);
    const byPixels = dir === null || Number.isFinite(dir);
    assert.ok(Math.abs(byPixels ? pace * eye.view().radius - full.v * full.Rpx : pace - full.v) < 1e-6 * (byPixels ? full.Rpx : 1), `${name}: ${pace} beside ${full.v}`);
    // (each app stands by its own mirror or handle for a way that it names, and on four groups the full app's shortest slide lies across, or aslant)
    if (byPixels && !(dir === null && ['22*', '22x', '*x', '2*22'].includes(sig))) assert.ok(vecErr(axis.map((x) => x / (2 * sine)), full.axis) < 1e-6, `${name}: ${axis.map((x) => x / (2 * sine))} beside ${full.axis}`);
  }
});
