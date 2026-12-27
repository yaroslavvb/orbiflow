// The shutter of the Unfold and Zip panes (src/vendor/zipper/render3d.js, "The shutter"): its pure parts.
// The pixels themselves are measured in a browser (tools/perf/motion-naturalness.mjs and its capture of #unfc).
import test from 'node:test';
import assert from 'node:assert/strict';

import * as camera from '../src/vendor/zipper/render3d-camera.js';
import * as shutter from '../src/vendor/zipper/render3d-shutter.js';
import { packLines } from '../src/vendor/zipper/render3d-lines.js';
import { LINE_WAY_VS } from '../src/vendor/zipper/render3d-shaders.js';
import { shader } from './_glsl-card.js';

const R3 = { ...camera, ...shutter, packLines };
const {
  srgbToLin, linToSrgb, momentsFor, capFor, cameraBetween, screenTravel, exposureJitter, shiftCamera, exposedValue,
  createExposureGuard, cameraMatrices, makeCamera, qAxisAngle,
  EXPOSE_GAP, EXPOSE_JOIN, EXPOSE_READS, EXPOSE_MOST, EXPOSE_BUDGET, EXPOSE_BLAME, EXPOSE_LEAST, EXPOSE_LAYERS, EXPOSE_MIN,
} = R3;

test('how many moments: a group of them at any speed, smeared into one another where they stand apart, and never one sharp picture', () => {
  assert.deepEqual(momentsFor(0), { n: 0, reads: 1, gap: 0, capped: false });
  assert.equal(momentsFor(EXPOSE_MIN * 0.99).n, 0, 'a way in which nothing goes far is a still');
  // his spin on his pane: 45.5 css px a frame, twice that with its soft end, a canvas of 1588 x 1511
  const most = capFor(1588 * 1511);
  assert.equal(most, 16);
  for (const way of [EXPOSE_MIN, 1, 3.8, 7.6, 15.2, 30.3, 45.5, 48, 91, 190, 400]) {
    const m = momentsFor(way, most, true);
    assert.equal(m.n, Math.min(most, Math.max(EXPOSE_LAYERS, Math.ceil(way / EXPOSE_JOIN))), `${way} px`);
    assert.ok(Math.abs(m.n * m.reads * m.gap - way) < 1e-9, 'they span the whole way');
    assert.ok(!m.capped && m.gap <= EXPOSE_GAP + 1e-9, `${way} px: what the eye is shown is ${m.gap} px apart`);
    assert.equal(m.reads === 1, way <= EXPOSE_LAYERS * EXPOSE_GAP, `${way} px: smeared only where they stand apart`);
  }
  // frames that come late take moments away, and the rest are smeared further
  const few = momentsFor(91, EXPOSE_LEAST, true);
  assert.deepEqual([few.n, few.reads, few.capped], [EXPOSE_LEAST, Math.ceil(91 / EXPOSE_LEAST), false]);
  // a way that the reads do not fill says so
  assert.equal(momentsFor(2 * EXPOSE_LEAST * EXPOSE_READS, EXPOSE_LEAST, true).capped, true);
  // where a card cannot smear them: 1 css px apart, and a cap that binds says so without shortening the way
  for (const way of [EXPOSE_MIN, 7.6, 15.2, 45.5, 48, 90, 400]) {
    const m = momentsFor(way);
    assert.equal(m.n, Math.min(EXPOSE_MOST, Math.max(EXPOSE_LAYERS, Math.ceil(way))));
    assert.ok(m.reads === 1 && Math.abs(m.n * m.gap - way) < 1e-9);
    assert.equal(m.capped, way > EXPOSE_MOST * EXPOSE_GAP + 1e-9);
  }
  assert.equal(momentsFor(45.5, EXPOSE_LAYERS).n, EXPOSE_LAYERS, 'a context that cannot add groups up: as many as the layers hold');
  // the cap by the canvas's pixels: all of them for a small canvas, never fewer than the least
  assert.equal(capFor(600 * 600), EXPOSE_MOST);
  assert.equal(capFor(1e9), EXPOSE_LEAST);
  assert.equal(capFor(EXPOSE_BUDGET / 20), 20);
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

// (The two short strokes of an arrow on the patch's edge reach out over the bare ground. The ways were drawn by a line's middle alone, so the outer half of its smear had none, and the moments stood there one by one: a row of bright dots
// beside the tip's way, found Sun 27 Dec 2026 by tools/sharp-layers.mjs in the Zip of 22∞)
test('a line is smeared as wide as it is drawn: wherever a short one has been between two moments, its round ends and soft edge too, there is its way', () => {
  const W = 300, H = 240, half = [W / 2, H / 2], sh = shader(LINE_WAY_VS), slid = ([x, y]) => [[2 / W, 0, 0, 0], [0, 2 / H, 0, 0], [0, 0, 1, 0], [(2 * x) / W - 1, (2 * y) / H - 1, 0, 1]];
  for (const dpr of [1, 2, 3]) for (const [dx, dy] of [[70, 0], [30, 24], [0, -60], [-4, 5], [46, 30]]) {
    const A = [0, 0], B = [14 * dpr, 7 * dpr], from = [110.3, 100.7], to = [from[0] + dx, from[1] + dy], width = 2.6;
    sh.set({ uVP: slid(to), uVPs: slid(from), uHalf: half, uStepScale: 0.5, uDpr: dpr });
    const put = [[0, -1], [1, -1], [0, 1], [1, 1]].map((aCorner) => { const { gl_Position: g, vD } = sh.run({ aCorner, aA: [...A, 0], aB: [...B, 0], aParam: [width, 0, 0, 0] }); assert.ok(Math.abs(vD[0] - dx / 2) < 1e-3 && Math.abs(vD[1] - dy / 2) < 1e-3, `the way: ${vD}`); return [(g[0] / g[3] + 1) * half[0], (g[1] / g[3] + 1) * half[1]]; });
    const side = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]), inOne = ([a, b, c], x, y) => { const s = [side(a, b, x, y), side(b, c, x, y), side(c, a, x, y)]; return s.every((v) => v >= 0) || s.every((v) => v <= 0); };
    // (the small drawing has a point to two pixels, and the gather asks the four of them about a pixel: blur3.js, wayRound)
    const told = (i, j) => inOne([put[0], put[1], put[2]], 2 * i + 1, 2 * j + 1) || inOne([put[1], put[2], put[3]], 2 * i + 1, 2 * j + 1), known = new Map(), at = (i, j) => { const k = 1000 * j + i; if (!known.has(k)) known.set(k, told(i, j)); return known.get(k); };
    const bare = new Set(); let drawn = 0;
    for (let m = 0; m <= 8; m++) {
      const s = [from[0] + (dx * m) / 8, from[1] + (dy * m) / 8], l2 = B[0] ** 2 + B[1] ** 2;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = x + 0.5 - s[0], v = y + 0.5 - s[1], t = Math.min(1, Math.max(0, (u * B[0] + v * B[1]) / l2));
        if (Math.hypot(u - t * B[0], v - t * B[1]) > (width * dpr) / 2 + 0.5) continue;
        drawn++; const i = Math.floor((x + 0.5) / 2 - 0.5), j = Math.floor((y + 0.5) / 2 - 0.5);
        if (![0, 1, 2, 3].some((k) => at(i + (k & 1), j + (k >> 1)))) bare.add(1000 * y + x);
      }
    }
    assert.ok(drawn > 300 && bare.size === 0, `${dx}, ${dy} at ${dpr} pixels to a css px: ${bare.size} places of the line have no way`);
  }
});

// (Beside the smear of the patch's own edge there were stripes, one for each moment, in a fast turn: a pixel sees the edge at one moment and the sheet at the others, and the sheet's way at those was longer or shorter by a tenth and more. Sun 27 Dec 2026)
test('of the sheet and a line that a pixel sees in turn the line has the say how far it is smeared: its way is told as of a place so much nearer to the eye', () => {
  const near = 0.2, far = 8.2, up = (far + near) / (near - far), by = (2 * far * near) / (near - far), eye = [[2, 0, 0, 0], [0, 2, 0, 0], [0, 0, up, -1], [0, 0, by, 0]], depthAt = (z) => (up * z + by) / -z, sh = shader(LINE_WAY_VS);
  sh.set({ uVP: eye, uVPs: eye, uHalf: [300, 200], uStepScale: 1, uDpr: 2 });
  for (const nearer of [0, 0.25]) for (const [x, z] of [[0, -4], [1, -3.6]]) {
    sh.set({ uNearer: [up, nearer] }); const { gl_Position: g } = sh.run({ aCorner: [x, 1], aA: [0, 0, -4], aB: [0.5, 0.2, -3.6], aParam: [2.6, 0, 0, 0] });
    assert.ok(Math.abs(g[2] / g[3] - depthAt(z + nearer)) < 1e-5, `${nearer} nearer, end ${x}: ${g[2] / g[3]}, and a place there has ${depthAt(z + nearer)}`);
  }
});
