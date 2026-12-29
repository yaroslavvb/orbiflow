// Play on the inverted plane (src/play-view.js, onInverted): the pattern goes on its plane, round infinity, which stays where it stood in the pane. As on Riemann's sphere, Play had turned the ball that the picture is drawn
// from, and that is 128 times larger than the picture: its own way took infinity out of the pane in five seconds and left one cell there for an hour, and a named way did it in a frame or two.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayRig } from './support/play-rig.js';
import { projectEuclid, unprojectEuclid, spinRiemannView } from '../src/euclid-chart.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { modelOf } from '../src/flat.js';
import { TC_PERIOD } from '../src/tc-store.js';
import { mul } from '../src/hyp.js';
import { computeCameraFidelityMotion } from '../src/fidelity-math.js';

const GROUPS = ['2222', ...EUCLID_WALLPAPERS];                              // (all seventeen: 2222 is no part of that list)
const W = 1717, H = 852, R = 0.47 * H, FRAME = 1000 / 60;
const rigOf = (sig) => createPlayRig(sig, { chart: 'inverted', W, H });
const ball = (rig) => rig.paintView().euclidGeom.riemannView.slice();
const infinity = (rig) => { const { cx, cy, Rpx, riemannView: M } = rig.paintView().euclidGeom; return [cx - Rpx * M[2], cy + Rpx * M[5]]; };
/** A hand slides the picture by so many px. */
const slide = (rig, dx, dy) => { const { Rpx } = rig.paintView().euclidGeom; rig.movePattern([0, 0], [dx / Rpx, -dy / Rpx]); };
/** How many px a second what stands at (x, y) goes, by the picture before and after a frame of Play. */
function paceAt(rig, x, y) {
  const G = rig.paintView().euclidGeom, { p } = unprojectEuclid(G, x, y), was = rig.m.st.view.slice(), turned = ball(rig);
  rig.run(1);
  const M = mul(rig.m.st.view, inv3(was)), to = projectEuclid(rig.paintView().euclidGeom, [M[0] * p[0] + M[1] * p[1] + M[2], M[3] * p[0] + M[4] * p[1] + M[5], 1]);
  assert.deepEqual(ball(rig), turned, 'infinity stays');
  return (1000 * Math.hypot(to[0] - x, to[1] - y)) / FRAME;
}
/** The inverse of a motion of the plane. */
const inv3 = ([a, b, x, c, d, y]) => { const n = a * d - b * c; return [d / n, -b / n, (b * y - d * x) / n, -c / n, a / n, (c * x - a * y) / n, 0, 0, 1]; };
/** How far the picture is from the one that it was: the least shift between the two by the surface's own slides, and what else there is between them. */
function offLattice(m, was) {
  const { v1, v2 } = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st), M = mul(inv3(was), m.st.view), det = v1[0] * v2[1] - v1[1] * v2[0];
  const a = (M[2] * v2[1] - M[5] * v2[0]) / det, b = (v1[0] * M[5] - v1[1] * M[2]) / det;
  return Math.max(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b)), Math.abs(M[0] - 1), Math.abs(M[1]));
}

test('every wallpaper group: Play goes along the plane by its shortest slide, 100 px a second half the pane from infinity, and that stays in the middle', () => {
  for (const sig of GROUPS) {
    const rig = rigOf(sig), { ctrl } = rig;
    assert.equal(ctrl.goOn(true), true, sig);
    const q = ctrl.getPlay(), { len } = q, was = rig.m.st.view.slice();
    assert.ok(q.t && !q.axis && len > 0, sig);
    // (a whole length of it, to the last frame: the picture is itself, and nothing leaps on the way)
    rig.run(60);
    let step = null;
    while (q.done < len) {
      const V = rig.m.st.view.slice(); rig.run(1);
      const now = Math.hypot(rig.m.st.view[2] - V[2], rig.m.st.view[5] - V[5]);
      if (step !== null && q.done < 32) assert.ok(Math.abs(now / step - 1) < 1e-6, `${sig}: a step of ${now} after one of ${step}`);
      step = now;
    }
    const over = q.done - len, M = rig.m.st.view.slice();
    rig.m.st.view = [M[0], M[1], M[2] - q.t[0] * over, M[3], M[4], M[5] - q.t[1] * over, 0, 0, 1];
    assert.ok(offLattice(rig.m, was) < 1e-6, `${sig}: after its length ${len} it is ${offLattice(rig.m, was)} from itself`);
    rig.m.st.view = M;
    assert.ok(Math.abs(paceAt(rig, W / 2, H / 2 - R) - 100) < 2, sig);
    assert.ok(Math.hypot(infinity(rig)[0] - W / 2, infinity(rig)[1] - H / 2) < 1e-6);
  }
});

test('and by every way that is named and every stop of the dial, in the middle of the pane no faster than on the plane at 8 times, wherever a hand has slid infinity', () => {
  for (const sig of GROUPS) {
    const rig = rigOf(sig), { ctrl } = rig, ways = ctrl.pathWays().map((w) => w.dir ?? w.id), angles = ctrl.pathTicks();
    assert.ok(ways.includes('spin') && angles.length >= 2 && ways.every(Boolean), `${sig}: ${ways}`);
    ctrl.goOn(true);
    for (const [dx, dy] of [[0, 0], [300, 0], [900, 700], [4000, -2000]]) {
      slide(rig, dx, dy);
      for (const dir of [...ways, ...angles]) {
        ctrl.setPath({ rate: 1, dir }, true);
        rig.run(80);
        const q = ctrl.getPlay(), at = infinity(rig), what = `${sig} ${dir}, infinity at ${at.map(Math.round)}`;
        assert.ok(q && q.v > 0 && Number.isFinite(q.v), what);
        assert.equal(!!q.axis, dir === 'spin', what);
        rig.run(1);
        // (`own`: the pace of the way's leg, wherever infinity is. A turn takes the pane's middle no farther in a radian than half the diagonal)
        const leg = q.legs?.list?.[q.legs.k], own = leg ? leg.way / leg.time : (q.genLen || q.len) / TC_PERIOD, most = own * ((8 * R) / 2.35) * rig.paintView().euclidGeom.cellScale, half = (Math.PI / TC_PERIOD) * 0.5 * Math.hypot(W, H);
        const pace = dir === 'spin' ? q.v * Math.hypot(at[0] - W / 2, at[1] - H / 2) : paceAt(rig, W / 2 + 1, H / 2 + 1);
        assert.ok(pace < 1.05 * (q.t ? most : dir === 'spin' ? 2 * half : half), `${what}: ${pace} px a second`);
        assert.ok(Math.hypot(infinity(rig)[0] - at[0], infinity(rig)[1] - at[1]) < 1e-3, `${what}: it went to ${infinity(rig)}`);
      }
    }
  }
});

test('a named way keeps the beat of the plane: a slide of 442 is through in a period, a quarter turn about its 4-center too, and the turn about infinity is one round a period', () => {
  for (const [dir, way] of [['orbit.4.0', Math.PI / 2], ['spin', 2 * Math.PI]]) {
    const rig = rigOf('442'); rig.ctrl.setPath({ rate: 1, dir }, true); rig.ctrl.goOn(true);
    assert.ok(Math.abs(rig.ctrl.getPlay().v - way / TC_PERIOD) < 1e-12, dir);
  }
  for (const sig of ['442', '632', '*632', 'o']) for (const dir of rigOf(sig).ctrl.pathTicks()) {
    const pace = (chart) => { const { ctrl } = createPlayRig(sig, { chart, W, H }); ctrl.setPath({ rate: 1, dir }, true); return ctrl.goSpeed(ctrl.goOn(true) && ctrl.getPlay()); };
    assert.ok(Math.abs(pace('inverted') / pace('plane') - 1) < 1e-9, `${sig} ${dir}`);
  }
});

test('a hand that slides infinity aside, and a zoom, leave the way as it was, and the pace goes with them in no leap', () => {
  const rig = rigOf('*632'), { ctrl } = rig;
  ctrl.goOn(true); rig.run(90);
  const t = ctrl.getPlay().t.slice();
  let v = ctrl.getPlay().v;
  const step = (what) => { rig.run(1); const q = ctrl.getPlay(); assert.ok(Math.abs(q.v / v - 1) < 0.12, `${what}: ${v} to ${q.v}`); assert.deepEqual(q.t, t); v = q.v; };
  for (let i = 0; i < 100; i++) { slide(rig, 15, -8); step(`slid ${i}`); }
  assert.ok(Math.abs(paceAt(rig, W / 2, H / 2) - 100) < 2);
  for (let i = 0; i < 100; i++) { slide(rig, -15, 8); step(`back ${i}`); }
  for (let z = 1; z < 2000; z *= 1.1) { rig.setZoom(z); step(`${z} times`); }
  // (a cell half the pane from infinity is a few px there: so near they go by no faster than at 8 times)
  assert.ok(v < 2.1, `${v} units a second`);
});

test('a swipe on it slides infinity, and Play goes on the way it went', () => {
  let swipe = null, held = false;
  const base = rigOf('442'), disc = { stop() {}, hasHand: () => held, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => base.paintView().euclidGeom, paintView: () => base.paintView() };
  const rig = createPlayRig('442', { chart: 'inverted', W, H, deps: { getDisc: () => disc } });
  rig.ctrl.goOn(true); rig.run(40);
  const { t, len } = rig.ctrl.getPlay(), was = t.slice();
  held = true; swipe = { seq: 1, steering: true, dir: [0, 1], kind: 'wheel' }; rig.ctrl.handOnPlay(); rig.run(20); held = false; rig.run(60);
  assert.deepEqual(rig.ctrl.getPlay().t, was); assert.equal(rig.ctrl.getPlay().len, len);
  assert.equal(rig.ctrl.playSummary().dirFlips, 0);
});

test('the meter sees it go: as far as the place that goes farthest, by the way of the pane\'s middle, and a turn about infinity as that turn of the ball', () => {
  const told = (G, more) => computeCameraFidelityMotion({ kind: 'E', chart: 'inverted', W, H, Rpx: G.Rpx, scaleE: G.scaleE, cellScale: G.cellScale, zoom: G.zoom, prevZoom: G.zoom, riemannView: G.riemannView, prevRiemannView: G.riemannView, ballAt: [G.cx, G.cy], ...more });
  for (const sig of GROUPS) for (const zoom of [0.5, 1, 8, 300]) for (const aside of [[0, 0], [250, -90], [1500, 700]]) {
    const rig = rigOf(sig), name = `${sig} at ${zoom} times, infinity ${aside} aside`;
    rig.setZoom(zoom); slide(rig, ...aside); rig.ctrl.goOn(true); rig.run(60);
    const G = rig.paintView().euclidGeom, was = rig.m.st.view.slice(); rig.run(1);
    const M = mul(rig.m.st.view, inv3(was)), E = [M[0], M[3], M[2], M[5]], cam = told(G, { frameAccE: E });
    const went = (x, y) => { const { p } = unprojectEuclid(G, x, y), to = projectEuclid(G, [p[0] + E[2], p[1] + E[3], 1]); return [to[0] - x, to[1] - y]; }, corners = [[0, 0], [W, 0], [0, H], [W, H]].map((c) => Math.hypot(...went(...c)));
    assert.ok(cam.flowPx > 0 && cam.flowPx >= Math.max(...corners) - 1e-6 && cam.flowPx < 1.3 * Math.max(...corners), `${name}: told ${cam.flowPx}, and a corner went ${corners}`);
    const mid = went(W / 2 + 0.5, H / 2 + 0.5);
    assert.ok(Math.hypot(cam.shiftUv[0] * W - mid[0], -cam.shiftUv[1] * H - mid[1]) < 0.02 * cam.flowPx + 1e-3, `${name}: its middle ${cam.shiftUv.map((v, i) => v * [W, -H][i])}, not ${mid}`);
    assert.ok(aside[0] || (cam.turnPx === 0 && cam.rotRad === 0), `${name}: a slide is no turn`);
  }
  const G = rigOf('442').paintView().euclidGeom, a = 0.01, plane = told(G, { frameAccE: [Math.cos(a), Math.sin(a), 0, 0] }), ball = told(G, { prevRiemannView: spinRiemannView(G.riemannView, a) });
  assert.ok(Math.abs(plane.rotRad - ball.rotRad) < 1e-6 && Math.abs(plane.flowPx / ball.flowPx - 1) < 0.02, `${plane.rotRad} ${plane.flowPx}, ${ball.rotRad} ${ball.flowPx}`);
  assert.equal(told(G, { frameAccE: [1, 0, 0, 0] }).speedPx, 0);
});
