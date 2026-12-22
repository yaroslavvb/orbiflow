// The shutter of the Unfold and Zip panes (src/vendor/zipper/render3d.js, "The shutter"): its pure parts.
// The pixels themselves are measured in a browser (tools/perf/motion-naturalness.mjs and its capture of #unfc).
import test from 'node:test';
import assert from 'node:assert/strict';

import * as camera from '../src/vendor/zipper/render3d-camera.js';
import * as shutter from '../src/vendor/zipper/render3d-shutter.js';
import { packLines } from '../src/vendor/zipper/render3d-lines.js';

const R3 = { ...camera, ...shutter, packLines };
const {
  srgbToLin, linToSrgb, momentsFor, capFor, cameraBetween, screenTravel, exposureJitter, shiftCamera, exposedValue,
  createExposureGuard, smearOf, cameraMatrices, makeCamera, qAxisAngle,
  EXPOSE_GAP, EXPOSE_MOST, EXPOSE_BUDGET, EXPOSE_BLAME, EXPOSE_LEAST, EXPOSE_LAYERS, EXPOSE_MIN, LABEL_SMEAR_MIN, LABEL_FAINTEST,
} = R3;

test('how many moments: 1 css px apart, never one sharp picture, and a cap that binds says so without shortening the step', () => {
  assert.deepEqual(momentsFor(0), { n: 0, gap: 0, capped: false });
  assert.equal(momentsFor(EXPOSE_MIN * 0.99).n, 0, 'a step in which nothing goes far is a still');
  for (const travel of [EXPOSE_MIN, 1, 3.8, 7.6, 15.2, 30.3, 45.5, 48, 90, 400]) {
    const m = momentsFor(travel);
    assert.ok(m.n >= EXPOSE_LEAST && m.n <= EXPOSE_MOST, `${travel} px: ${m.n} moments`);
    assert.ok(Math.abs(m.n * m.gap - travel) < 1e-9, 'the moments span the whole step, whatever the cap');
    assert.equal(m.capped, travel > EXPOSE_MOST * EXPOSE_GAP + 1e-9);
    if (!m.capped) assert.ok(m.gap <= EXPOSE_GAP + 1e-9, `${travel} px: ${m.gap} px apart`);
  }
  // his spin on his pane: 45.5 css px a frame, a canvas of 1588 x 1511
  const most = capFor(1588 * 1511);
  assert.equal(most, 16);
  const his = momentsFor(45.5, most);
  assert.equal(his.n, 16); assert.equal(his.capped, true); assert.ok(Math.abs(his.gap - 45.5 / 16) < 1e-9);
  assert.equal(momentsFor(15.2, most).capped, false);
  // the cap by the canvas's pixels: all of them for a small canvas, never fewer than the least
  assert.equal(capFor(600 * 600), EXPOSE_MOST);
  assert.equal(capFor(1e9), EXPOSE_LEAST);
  assert.equal(capFor(EXPOSE_BUDGET / 20), 20);
  assert.equal(momentsFor(45.5, EXPOSE_LAYERS).n, EXPOSE_LAYERS, 'a context that cannot add groups up: as many as the layers hold');
});

test('the moments stand evenly between the last frame\'s view and this one, none ahead and none before', () => {
  const a = { q: [0, 0, 0, 1], zl: 0, center: [0, 0, 0], radius: 1 };
  const b = { q: qAxisAngle(0, 1, 0, 0.096), zl: Math.log(1.2), center: [0.2, 0, -0.1], radius: 1.5 };
  const out = { q: [0, 0, 0, 1], zl: 0, center: [0, 0, 0], radius: 1 };
  const N = 16, angles = [];
  for (let i = 0; i < N; i++) {
    const f = (i + 0.5) / N;
    cameraBetween(a, b, f, out);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(out.q[3])));
    angles.push(ang);
    assert.ok(Math.abs(ang - 0.096 * f) < 1e-9, 'the view turns at a steady rate about one axis');
    assert.ok(Math.abs(out.zl - Math.log(1.2) * f) < 1e-12);
    assert.ok(Math.abs(out.center[0] - 0.2 * f) < 1e-12);
    assert.ok(Math.abs(out.radius - Math.pow(1.5, f)) < 1e-12);
  }
  assert.ok(angles[0] > 0 && angles[N - 1] < 0.096, 'nothing before the first view, nothing at or past the last');
  for (let i = 1; i < N; i++) assert.ok(Math.abs(angles[i] - angles[i - 1] - 0.096 / N) < 1e-9, 'evenly spaced');
  const mean = angles.reduce((s, v) => s + v, 0) / N;
  assert.ok(Math.abs(mean - 0.048) < 1e-9, 'centred half a step behind the frame\'s own view');
});

test('how far the fastest point goes on the screen, and the shift of a fraction of a pixel that smooths the moments', () => {
  const A = makeCamera(), B = makeCamera(), rest = [0, 0, 0, 1];
  cameraMatrices(rest, 1, [0, 0, 0], 1, 921 / 876, A);
  cameraMatrices(R3.qNormalize(R3.qMul(qAxisAngle(0, 1, 0, 0.096), rest)), 1, [0, 0, 0], 1, 921 / 876, B);
  const pts = new Float32Array([0, 0, 0, 0.9, 0, 0, 0, 0, 0.9, 0, 0.9, 0, 50, 50, 50]);
  const far = screenTravel(A.pv, B.pv, pts, 5, 1, 921, 876);
  assert.ok(far > 20 && far < 60, `a turn of 0.096 rad of a figure that fills the pane: ${far} css px`);
  assert.equal(screenTravel(A.pv, A.pv, pts, 5, 1, 921, 876), 0);
  assert.equal(screenTravel(A.pv, B.pv, new Float32Array([50, 50, 50]), 1, 1, 921, 876), 0, 'what is never in the picture leaves no trace');

  for (const n of [4, 8, 16, 48]) {
    const j = exposureJitter(n, new Float32Array(2 * n));
    let mx = 0, my = 0, worst = 0;
    for (let i = 0; i < n; i++) { mx += j[2 * i]; my += j[2 * i + 1]; worst = Math.max(worst, Math.abs(j[2 * i]), Math.abs(j[2 * i + 1])); }
    assert.ok(Math.abs(mx) < 1e-5 && Math.abs(my) < 1e-5, 'the moments together are not shifted');
    assert.ok(worst <= 0.75, `${n}: no moment more than about half a pixel off (${worst})`);
  }
  // shiftCamera moves the whole picture by a part of the canvas, whatever the depth
  const before = [0.9, 0.2, 0.3].map(Number);
  const proj = (M, p) => { const v = M.pv, w = v[3] * p[0] + v[7] * p[1] + v[11] * p[2] + v[15]; return [(v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12]) / w, (v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13]) / w]; };
  const p0 = proj(A, before), q0 = proj(A, [0, 0, -0.5]);
  shiftCamera(A, 0.002, -0.001);
  const p1 = proj(A, before), q1 = proj(A, [0, 0, -0.5]);
  for (const [u, v] of [[p0, p1], [q0, q1]]) { assert.ok(Math.abs(v[0] - u[0] - 0.002) < 1e-6); assert.ok(Math.abs(v[1] - u[1] + 0.001) < 1e-6); }
});

test('the moments are added up in linear light, over the ground, and what is clear stays clear', () => {
  for (const v of [0, 0.02, 0.2, 0.5, 0.8, 1]) assert.ok(Math.abs(linToSrgb(srgbToLin(v)) - v) < 1e-9);
  for (const back of [0, 19 / 255, 0.5, 1]) {
    // nothing drawn at any moment: the canvas stays clear there, and the page's ground shows as it is
    const clear = exposedValue([0, 0, 0, 0], [0, 0, 0, 0], back);
    assert.ok(Math.abs(clear.a) < 1e-9 && Math.abs(clear.c) < 1e-9 && Math.abs(clear.x - back) < 1e-9);
    // the same solid value at every moment: itself
    const solid = exposedValue([0.6, 0.6, 0.6, 0.6], [1, 1, 1, 1], back);
    assert.ok(Math.abs(solid.a - 1) < 1e-9 && Math.abs(solid.c - 0.6) < 1e-9);
  }
  // a white sheet there for half the exposure, over a black ground: half the LIGHT (0.735 stored), not half the value
  const half = exposedValue([1, 1, 0, 0], [1, 1, 0, 0], 0);
  assert.ok(Math.abs(half.x - linToSrgb(0.5)) < 1e-9 && half.x > 0.73);
  assert.ok(Math.abs(half.c + (1 - half.a) * 0 - half.x) < 1e-9 && half.c <= half.a + 1e-9, 'the cover is as much as shows that light');
  // a dark line there for a quarter of the exposure, over a white ground: lighter than a quarter of the way in stored values
  const line = exposedValue([0, 0, 0, 0.1], [0, 0, 0, 1], 1);
  assert.ok(line.x > 1 - 0.25 * 0.9, `${line.x}`);
  assert.ok(Math.abs(line.c + (1 - line.a) * 1 - line.x) < 1e-9, 'what is put on the canvas shows that value over the ground');
  for (const back of [0, 19 / 255, 1]) for (const c of [[0.3, 0, 0.9, 0.5], [1, 1, 1, 0], [0, 0.2, 0.2, 0]]) {
    const a = c.map((v) => (v > 0 ? 1 : 0)), r = exposedValue(c, a, back);
    assert.ok(r.c >= -1e-12 && r.c <= r.a + 1e-12 && r.a <= 1 + 1e-12, 'a premultiplied value a canvas can hold');
    assert.ok(Math.abs(r.c + (1 - r.a) * back - r.x) < 1e-6, `over ${back}: ${r.c} + ${1 - r.a} x ground shows ${r.x}`);
  }
});

test('frames first: the guard lowers the cap when the frames after exposed ones come late, and never leaves a moving frame sharp', () => {
  const G = createExposureGuard(16, 60, 5, 300);
  assert.equal(G.most, 16);
  for (let i = 0; i < 200; i++) G.heed(16, false, 1);
  assert.equal(G.most, 16, 'frames on time change nothing');
  for (let i = 0; i < 3; i++) G.heed(16, true, 2);
  assert.equal(G.most, 16, 'a frame late now and then changes nothing');
  for (let i = 0; i < 2; i++) G.heed(16, true, 2);
  assert.ok(G.most < 16 && G.most >= EXPOSE_LEAST, `five late of sixty: fewer moments (${G.most})`);
  assert.equal(G.most, 8, 'frames two apart: half the moments');
  // late frames with few moments are not the moments' doing
  const H = createExposureGuard(16, 60, 5, 300);
  for (let i = 0; i < 40; i++) H.heed(EXPOSE_BLAME - 2, true, 2);
  assert.equal(H.most, 16);
  // however late, never below the least
  const K = createExposureGuard(48, 60, 5, 300);
  for (let i = 0; i < 2000; i++) K.heed(K.most, true, 3);
  assert.ok(K.most >= EXPOSE_LEAST, `${K.most}`);
  // what was taken is tried again when the frames keep their time
  const L = createExposureGuard(16, 60, 5, 50);
  for (let i = 0; i < 5; i++) L.heed(16, true, 2);
  const low = L.most;
  for (let i = 0; i < 400; i++) L.heed(L.most, false, 1);
  assert.ok(L.most > low, `${low} -> ${L.most}`);
  L.reset();
  assert.equal(L.most, 16);
});

test('a label of the page in an exposed frame: over the way its point went, fainter by as much as it is longer', () => {
  assert.equal(smearOf(0, 0, 14), null);
  assert.equal(smearOf(LABEL_SMEAR_MIN * 0.9, 0, 14), null, 'a short way is drawn sharp');
  assert.equal(smearOf(NaN, 0, 14), null);
  const s = smearOf(42, 0, 14);
  assert.equal(s.way, 42); assert.equal(s.k, 4); assert.equal(s.opacity, 0.25);
  assert.ok(Math.abs(s.k * 14 - (14 + 42)) < 1e-9, 'as long as its own size and its way together');
  assert.ok(Math.abs(s.k * 14 * s.opacity - 14) < 1e-9, 'and no more ink than it has');
  assert.match(s.tf, /^ rotate\(0\.0000rad\) scaleX\(4\.000\) rotate\(-?0\.0000rad\)$/);
  const up = smearOf(0, -28, 14);
  assert.ok(Math.abs(up.ang + Math.PI / 2) < 1e-9);
  assert.equal(smearOf(1000, 0, 14).opacity, LABEL_FAINTEST, 'not let vanish on the fastest turn');
});


test('large exposures add full-size samples only after timely, distinct GPU results and shed them under pressure', () => {
  const budget = R3.createMotionBudget(), base = capFor(1945 * 1234);
  assert.equal(base, 16);
  let frame = 0;
  function record(ms, { n = base + budget.extra, lag = 1, inFlight = 0, timed = true } = {}) {
    frame++;
    budget.record(n, base, { gpuFrameSeq: frame, gpuSampleFrame: frame - lag, gpuMs: ms,
      gpuInFlight: inFlight, timerSupported: timed });
  }
  for (const opts of [{ timed: false }, { n: 8 }, { inFlight: 2 }, { lag: 20 }]) {
    for (let i = 0; i < 12; i++) record(4, opts);
    assert.equal(budget.extra, 0);
  }
  budget.reset();
  for (let i = 0; i < 6; i++) record(5, { lag: i }); // one timer read six times
  assert.equal(budget.extra, 0);
  record(6); record(6);
  assert.equal(budget.extra, 4);
  for (let i = 0; i < 15; i++) record(7);
  assert.equal(budget.extra, 8);
  assert.equal(momentsFor(32, base + budget.extra).gap, 32 / 24);
  record(14); record(14);
  assert.equal(budget.extra, 0);
  for (const opts of [{ inFlight: 2 }, { n: 0 }, { timed: false }, { lag: 20 }]) {
    for (let i = 0; i < 8; i++) record(7);
    assert.ok(budget.extra > 0);
    for (let i = 0; i < 10; i++) record(7, opts);
    assert.equal(budget.extra, 0);
  }
});

test('the hidden line pass follows the current drawable lines, including default x-ray ink', () => {
  const state = { data: new Float32Array(0), pts: new Float32Array(0), cum: new Float32Array(1) };
  const line = { points: [0, 0, 0, 1, 0, 0] };
  for (const [lines, xray] of [
    [[line], true], [[{ ...line, xray: 0 }], false],
    [[{ ...line, xray: 0 }, { ...line, xray: 0.2 }], true],
    [[{ ...line, width: 0 }, { ...line, alpha: 0 }], false], [[], false],
  ]) {
    R3.packLines(lines, 1, 1, state);
    assert.equal(state.xray, xray);
  }
});
