// fluid-sphere-zoom-gl.test.js — unit & mock-WebGL2 tests for conformal stereographic spherical zoom solver.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, nearbySplatCopiesS, picToDomMatrix, tcSigOf, MAX_SPLAT_COPIES } from '../src/fluid-domain.js';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import {
  SPHERE_ZOOM_SHADERS,
  SPHERE_ZOOM_SPLAT_SHADERS,
  SPHERE_ZOOM_TAU_S,
  MAX_SPHERE_ZOOM_GROUP,
  stereoToS2,
  s2ToStereo,
  snapSphereSpan,
  createFluidSphereZoomGL,
} from '../src/fluid-sphere-zoom-gl.js';
import { SPHERE_ZOOM_TURN_SHOW_FS } from '../src/fluid-sphere-zoom-shaders.js';
import { sphereChartPace, SPHERE_FLUID_SHADERS, buildSphereMrtShader } from '../src/fluid-sphere-shaders.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { TURN_PROGRAMS } from '../src/fluid-turn-shaders.js';
import { turnFor, TURN_SOLVE } from '../src/tc-turn.js';
import { tcParse, tcSet, tcClear } from '../src/tc-store.js';
import { buildJets, jetPackets, JET_ENGINE } from '../src/jets.js';
import { createMockGl, mountCanvas, wholeText, checkBalanced as _checkBalanced } from './_gl-mock.js';
import { deviceView } from '../src/device-profile.js';
import { mul3 } from '../src/gl-math.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { computeSphereChildPlan } from '../src/fluid-child-plan.js';
import { shader } from './_glsl-card.js';
const checkBalanced = (src, name) => _checkBalanced(src, name, assert);

test('SPHERE_ZOOM_SHADERS and splat shaders are valid GLSL ES 3.00 and balanced', () => {
  const entries = [
    ...Object.entries(SPHERE_ZOOM_SHADERS),
    ...Object.entries(SPHERE_ZOOM_SPLAT_SHADERS),
    ['SPHERE_ZOOM_TURN_SHOW_FS', SPHERE_ZOOM_TURN_SHOW_FS],
  ].filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 15);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('precision highp int;'), `${name}: missing precision highp int`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
});

test('stereoToS2 / s2ToStereo round-trip on S^2 and snapSphereSpan quantizes cleanly', () => {
  for (const w of [[0, 0], [0.2, -0.3], [-0.45, 0.35], [0.7, 0.1]]) {
    const p = stereoToS2(w);
    const norm = Math.hypot(p[0], p[1], p[2]);
    assert.ok(Math.abs(norm - 1) < 1e-12);
    const wr = s2ToStereo(p);
    assert.ok(Math.hypot(wr[0] - w[0], wr[1] - w[1]) < 1e-12);
  }
  const h0 = snapSphereSpan(0.24, 0);
  assert.ok(h0 >= 0.24 && h0 <= 0.32);
  assert.equal(snapSphereSpan(h0 * 0.78, h0), h0);
  assert.ok(snapSphereSpan(h0 * 0.45, h0) < h0 * 0.8);
});

function createMockWebGL2({ parallel = false } = {}) {
  return createMockGl({
    shaders: [{ ...SPHERE_ZOOM_SHADERS, ...SPHERE_ZOOM_SPLAT_SHADERS }], ext: 'parallel', parallel, completion: true, uniforms: 'tag',
    without: [
      'REPEAT', 'FRAMEBUFFER_COMPLETE', 'RG32F', 'UNIFORM_BUFFER', 'DYNAMIC_DRAW', 'INVALID_INDEX', 'POINTS', 'ZERO',
      'CONSTANT_COLOR', 'uniform1iv', 'getUniformBlockIndex', 'uniformBlockBinding', 'createBuffer', 'bindBuffer',
      'bufferData', 'bufferSubData', 'bindBufferBase', 'checkFramebufferStatus', 'blendColor', 'uniform1fv',
    ],
  });
}

test('createFluidSphereZoomGL activates on *532 zoom, bakes O(1) fold LUT, ramps C2 detail, splats, and composites', () => {
  resetFlags();
  assert.equal(flag('fluid.sphereZoom'), true);

  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  assert.equal(sz.simRes, 192);
  assert.equal(sz.dyeRes, 1024);
  assert.equal(sz.isReady(), true);
  assert.equal(env.events.programsCompiled, 11);

  const d532 = buildFluidDomain(makeModel(parseSignature('*532')));
  const cubeTex = { tex: { id: 888 } };

  // Inactive at 1x with low parentPpt
  assert.equal(sz.syncWindow(d532, { zoom: 1.0, parentPpt: 1.1, parentDyeTex: cubeTex }), false);
  assert.equal(sz.isActive(), false);

  // Active at 4x
  assert.equal(sz.syncWindow(d532, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0 }), true);
  assert.equal(sz.isActive(), true);
  assert.equal(sz.blendWeight(), 0);
  assert.equal(env.events.texSubImageCalls, 1, 'uploads the table of the group once');
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_BAKE_FOLD_FS'), 1);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2);

  // Ramp blendAlpha & detailWeight (safeDt clamps single frame to 0.1s)
  sz.syncWindow(d532, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0.1 });
  sz.syncWindow(d532, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0.1 });
  assert.ok(sz.blendWeight() > 0.4 && sz.detailWeight() > 0.2);

  // Splat injection & step
  assert.equal(sz.applySplatBatch([
    { kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }], color: [0.2, 0.9, 0.8], radius: 0.04, alphaGain: 1.2 },
  ]), true);
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: cubeTex }), true);
  assert.equal(sz.composite({ wPx: 1280, hPx: 800, W: 1280, H: 800, cx: 640, cy: 400, Rpx: 1504, zoom: 4 }), true);

  // Flag off disables
  setFlags({ 'fluid.sphereZoom': false });
  assert.equal(sz.syncWindow(d532, { zoom: 4.0, parentPpt: 4.5 }), false);
  assert.equal(sz.isActive(), false);

  sz.dispose();
  assert.equal(env.events.deletedPrograms, 13);
  resetFlags();
});

// A packet of the jets carries twelve copies of its spot at most, those about the base cell, and the window may show any part of
// the sphere. Until Sun 13 Dec 2026 it laid its ink at those twelve and nowhere else: at rest in the stereographic view of 532 the
// other 48 copies had only what the base picture lent them, and stood dim. Here: every group with more than twelve elements,
// the place brought home by the window's own table (128 by 128 places), against the whole orbit.
test('the window lays a jet on every copy: the place is brought home before it meets the twelve copies', () => {
  const N = 128, ap = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (p) => { const l = Math.hypot(...p); return p.map((x) => x / l); };
  const fold = (u, v) => [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)];
  const encode = ([x, y, z]) => { const t = Math.abs(x) + Math.abs(y) + Math.abs(z); let u = x / t, v = y / t; if (z < 0) [u, v] = fold(u, v); return [u / 2 + 0.5, v / 2 + 0.5]; };
  const decode = (a, b) => { let u = a * 2 - 1, v = b * 2 - 1; const z = 1 - Math.abs(u) - Math.abs(v); if (z < 0) [u, v] = fold(u, v); return unit([u, v, z]); };
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const somewhere = () => { const z = 2 * rnd() - 1, t = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z); return [r * Math.cos(t), r * Math.sin(t), z]; };
  for (const sig of ['532', '*532', '432', '*432', '3*2', '*332', '*77', '2*9', '229', '*229', '22(40)', '*22(40)']) {
    const d = buildFluidDomain(makeModel(parseSignature(sig))), G = d.group, p0 = unit(d.p0 || [0, 0, 1]), r = d.splatRadius || 0.14;
    assert.ok(G.length > 12 && G.length <= MAX_SPHERE_ZOOM_GROUP, `${sig}: ${G.length} elements`);
    const table = new Int32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const p = decode((i + 0.5) / N, (j + 0.5) / N); let best = -9; G.forEach((g, k) => { const x = dot(ap(g, p), p0); if (x > best) { best = x; table[j * N + i] = k; } }); }
    const ink = (p, spots) => 1 - Math.exp(-1.5 * Math.min(1.2, spots.reduce((a, q) => { const e = ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2) / (r * r); return a + (e < 14 ? Math.exp(-e) : 0); }, 0)));
    let worst = 0, missed = 0;
    for (let s = 0; s < 12; s++) {
      const twelve = nearbySplatCopiesS(d, somewhere(), [0, 0, 0], r, MAX_SPLAT_COPIES).map((c) => c.p), all = G.map((g) => ap(g, twelve[0]));
      assert.equal(twelve.length, 12);
      for (let t = 0; t < 200; t++) {
        // (places near the spots, where there is ink to miss, and places anywhere)
        const q = t & 1 ? somewhere() : unit(all[Math.floor(rnd() * all.length)].map((x) => x + (rnd() - 0.5) * 2 * r)), [u, v] = encode(q);
        const home = ap(G[table[Math.min(N - 1, Math.floor(v * N)) * N + Math.min(N - 1, Math.floor(u * N))]], q), want = ink(q, all);
        worst = Math.max(worst, Math.abs(want - ink(home, twelve))); missed = Math.max(missed, Math.abs(want - ink(q, twelve)));
      }
    }
    assert.ok(worst < 0.06, `${sig}: at worst ${worst.toFixed(3)} of the ink astray`);
    assert.ok(missed > 0.5, `${sig}: and without the way home whole copies have none (${missed.toFixed(2)})`);
  }
  // the shaders: the table holds which element brings a place home, and both the ink and the push are laid there
  const { SPHERE_ZOOM_BAKE_FOLD_FS } = SPHERE_ZOOM_SHADERS, { SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS } = SPHERE_ZOOM_SPLAT_SHADERS;
  assert.ok(SPHERE_ZOOM_BAKE_FOLD_FS.includes('bestDet = r0.w * float(i + 1);') && SPHERE_ZOOM_BAKE_FOLD_FS.includes(`i < ${MAX_SPHERE_ZOOM_GROUP};`));
  for (const fs of [SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS]) assert.match(fs, /home = sphereHome\(/);
  assert.match(SPHERE_ZOOM_SPLAT_DYE_FS, /dot\(home - uSplatPR\[i\]\.xyz/);
  assert.match(SPHERE_ZOOM_SPLAT_VEL_FS, /push = r0 \* push\.x \+ r1 \* push\.y \+ r2 \* push\.z;/, 'the push is carried back by the transpose');
});

test('createFluidSphereZoomGL supports staggered rest warmup and mobile phone grid', () => {
  const env = createMockWebGL2({ parallel: true });
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dev: deviceView({ isPhone: true }), staggered: true });
  assert.equal(sz.simRes, 128);
  assert.equal(sz.dyeRes, 512);
  assert.equal(sz.isReady(), false);
  assert.equal(env.events.programsCompiled, 0);

  // Staggered warmup queues 2 shaders per call
  for (let i = 0; i < 6; i++) sz.warmStep(2);
  assert.equal(env.events.programsCompiled, 11);
  assert.equal(sz.isReady(), false);

  env.finishCompile();
  for (let i = 0; i < 5; i++) sz.warmStep(2);
  assert.equal(sz.isReady(), true);
  sz.dispose();
});

test('createFluidSphereZoomGL enforces 1.48/1.24 hysteresis, 0.35s dwell guard, and smooth fadeout without pops', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 2048 });
  assert.equal(sz.dyeRes, 2048, 'desktop_high override supports 2048 nested dyeRes');
  const d222 = buildFluidDomain(makeModel(parseSignature('222')));
  const cubeTex = { tex: { id: 901 } };

  // Hysteresis enter threshold: 1.44 < 1.48 stays inactive when parentPpt < 1.85
  assert.equal(sz.syncWindow(d222, { wantHalfR: 0.72, zoom: 1.44, parentPpt: 1.54, parentDyeTex: cubeTex, dt: 1 / 60 }), false);
  assert.equal(sz.isActive(), false);

  // Crossing enter threshold activates cleanly
  assert.equal(sz.syncWindow(d222, { wantHalfR: 0.65, zoom: 1.55, parentPpt: 1.90, parentDyeTex: cubeTex, dt: 1 / 60 }), true);
  assert.equal(sz.isActive(), true);
  assert.equal(sz.didTransition()?.kind, 'init');

  // Ramp up inside dwell window, then jitter zoom between 1.30 and 1.50 -> must NOT drop or thrash
  let transitions = 0;
  for (let i = 0; i < 12; i++) {
    const z = i % 2 === 0 ? 1.32 : 1.52;
    assert.equal(sz.syncWindow(d222, { wantHalfR: 0.68, zoom: z, parentPpt: 1.35, parentDyeTex: cubeTex, dt: 1 / 60 }), true);
    if (sz.didTransition()) transitions++;
    sz.step({ dt: 1 / 60, parentDyeTex: cubeTex });
  }
  assert.equal(transitions, 0, 'hysteresis + dwell prevent child-drop/child-init thrashing on boundary jitter');
  assert.equal(sz.isActive(), true);
  assert.ok(sz.blendWeight() > 0.3);

  // Even during zoom-out below exit threshold, min dwell (0.35s) holds active briefly then fades smoothly without abrupt pop
  for (let i = 0; i < 6; i++) {
    assert.equal(sz.syncWindow(d222, { wantHalfR: 1.0, zoom: 1.05, parentPpt: 0.9, parentDyeTex: cubeTex, dt: 1 / 60 }), true);
    sz.step({ dt: 1 / 60, parentDyeTex: cubeTex });
  }
  assert.equal(sz.isActive(), true, 'dwell + smooth fadeout prevents immediate frame-1 drop');

  let sawAbrupt = false;
  let fadeSteps = 0;
  for (let i = 0; i < 240 && sz.isActive(); i++) {
    sz.syncWindow(d222, { wantHalfR: 1.0, zoom: 1.0, parentPpt: 0.9, parentDyeTex: cubeTex, dt: 1 / 60 });
    const tr = sz.didTransition();
    if (tr && tr.abrupt) sawAbrupt = true;
    sz.step({ dt: 1 / 60, parentDyeTex: cubeTex });
    fadeSteps++;
  }
  assert.equal(sz.isActive(), false, 'fades out to inactive cleanly');
  assert.equal(sz.blendWeight(), 0, 'blendWeight settles cleanly at 0');
  assert.ok(fadeSteps > 30, `smooth fadeout spans ${fadeSteps} frames rather than snapping off`);
  assert.equal(sawAbrupt, false, 'smooth crossfade never marks transition abrupt');

  // Verify activePlay composite preserves child opacity under nTaps=8, whereas idle gesture fades it down
  const szPlay = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  for (let i = 0; i < 40; i++) {
    szPlay.syncWindow(d222, { wantHalfR: 0.4, zoom: 3.21, parentPpt: 3.5, parentDyeTex: cubeTex, dt: 1 / 60 });
    szPlay.step({ dt: 1 / 60, parentDyeTex: cubeTex });
  }
  assert.ok(szPlay.blendWeight() > 0.9);
  szPlay.composite({ W: 900, H: 900, zoom: 3.21, nTaps: 8, motionAlpha: 0.4, activePlay: true });
  const wPlay = szPlay.effectiveBlendWeight();
  assert.ok(wPlay > 0.9, `activePlay nTaps=8 preserves effectiveBlendWeight (${wPlay})`);
  szPlay.composite({ W: 900, H: 900, zoom: 3.21, nTaps: 8, motionAlpha: 0.4, activePlay: false });
  const wIdle = szPlay.effectiveBlendWeight();
  assert.ok(wIdle < 0.1, `non-Play nTaps=8 fades child weight (${wIdle})`);
  szPlay.dispose();

  sz.dispose();
  resetFlags();
});

test('createFluidSphereZoomGL unifies Jets turbulence/viscosity and projects parentVelTex', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d432 = buildFluidDomain(makeModel(parseSignature('*432')));
  const dyeCube = { tex: { id: 101 } };
  const velCube = { tex: { id: 102 } };

  sz.setTuning({ velFade: 0.992, curl: 6, viscosity: 0.5 });
  assert.equal(sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.1 }), true);
  sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.2 });

  const shiftU = env.events.uniformsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS');
  assert.equal(shiftU.uHasParentVel, 1);
  assert.equal(shiftU.uCascadeAmp, 0);

  sz.step({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentDyeTex: dyeCube });
  const vortMid = env.events.uniformsByTag.get('SPHERE_ZOOM_VORTICITY_CASCADE_FS');
  assert.equal(vortMid.uCascadeAmp, 0);
  assert.ok(vortMid.uCurlStrength > 0 && vortMid.uCurlStrength <= 6.0001);
  const smoothMid = vortMid.uVelSmooth;

  sz.step({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 1.0, parentDyeTex: dyeCube });
  const vortHigh = env.events.uniformsByTag.get('SPHERE_ZOOM_VORTICITY_CASCADE_FS');
  assert.equal(vortHigh.uCascadeAmp, 0);
  assert.ok(vortHigh.uVelSmooth > smoothMid);

  sz.dispose();
  resetFlags();
});

// His note of Tue 8 Dec 2026: "when I uncheck the checkbox it uses a single scale, and when I zoom in, instead of
// adding more turbulence, I just get nice flowing lines" (fluid-quality.js, ONE_SCALE).
test('one scale: with multiscale off the sphere\'s window takes the parent\'s flow at every step and runs none of its own', async () => {
  const { ONE_SCALE } = await import('../src/fluid-quality.js');
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d432 = buildFluidDomain(makeModel(parseSignature('*432')));
  const dyeCube = { tex: { id: 101 } }, velCube = { tex: { id: 102 } };
  const FLOW = ['SPHERE_ZOOM_CURL_FS', 'SPHERE_ZOOM_VORTICITY_CASCADE_FS', 'SPHERE_ZOOM_DIV_FS', 'SPHERE_ZOOM_PRESSURE_FS', 'SPHERE_ZOOM_GRAD_SUB_FS', 'SPHERE_ZOOM_ADVECT_VEL_FS'];
  const draws = () => Object.fromEntries(env.events.drawsByTag);
  const since = (a, b, tag) => (b[tag] || 0) - (a[tag] || 0);
  const args = { dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentDyeTex: dyeCube, parentVelTex: velCube, parentSimRes: 208 };

  assert.equal(sz.isMultiscale(), true, 'a window makes eddies of its own until it is told not to');
  sz.setTuning({ velFade: 0.992, curl: 6, viscosity: 0.5 });
  assert.equal(sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.1 }), true);
  sz.syncWindow(d432, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.2 });

  let a = draws();
  assert.equal(sz.step(args), true);
  let b = draws();
  for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale runs ${tag}`);
  assert.equal(since(a, b, 'SPHERE_ZOOM_SHIFT_INIT_FS'), 0, 'and reads nothing afresh from the parent');
  assert.equal(env.events.uniformsByTag.get('SPHERE_ZOOM_MACCORMACK_DYE_FS').uAnchorRate, 0.85);

  sz.setTuning({ multiscale: false });
  assert.equal(sz.isMultiscale(), false);
  for (let i = 0; i < 40; i++) sz.step(args);                               // (past the first half second, in which any window is held hard to the parent)
  a = draws();
  assert.equal(sz.step(args), true);
  b = draws();
  for (const tag of FLOW) assert.equal(since(a, b, tag), 0, `one scale does not run ${tag}`);
  assert.equal(since(a, b, 'SPHERE_ZOOM_SHIFT_INIT_FS'), 1, 'the flow is read from the parent once a step');
  const init = env.events.uniformsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS');
  assert.equal(init.uIsVel, 1);
  assert.equal(init.uForceInit, 1);
  assert.equal(init.uHasParentVel, 1);
  assert.equal(init.uCascadeAmp, 0);
  assert.ok(Math.abs(init.uVelBox - (2 * ONE_SCALE.velBox) / 208) < 1e-12, `the mean over one cell of a cube's face 208 across (uVelBox ${init.uVelBox})`);
  const mc = env.events.uniformsByTag.get('SPHERE_ZOOM_MACCORMACK_DYE_FS');
  assert.equal(mc.uAnchorRate, ONE_SCALE.anchorRate);
  assert.ok(Math.abs(mc.uDyeLock - ONE_SCALE.anchorRate / 60) < 1e-9, `drawn to the parent's at ${ONE_SCALE.anchorRate} a second, no harder (${mc.uDyeLock})`);

  // with no flow of the parent's to read (a caller that hands none), the window's own goes on: nothing stops dead
  a = draws();
  sz.step({ ...args, parentVelTex: null });
  b = draws();
  assert.ok(since(a, b, 'SPHERE_ZOOM_ADVECT_VEL_FS') >= 1, 'without the parent\'s flow the window keeps its own');

  sz.setTuning({ multiscale: true });
  a = draws();
  sz.step(args);
  b = draws();
  for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale again runs ${tag}`);
  assert.equal(env.events.uniformsByTag.get('SPHERE_ZOOM_MACCORMACK_DYE_FS').uAnchorRate, 0.85);
  sz.dispose();
  resetFlags();
});

test('sphereZoomGL pole-drift deadband and fast-drag suppression skip redundant reprojection and step passes', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d532 = buildFluidDomain(makeModel(parseSignature('532')));
  const dyeCube = { tex: { id: 101 } }, velCube = { tex: { id: 102 } };

  const rotZ = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  };
  const rotY = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, 0, s, 0, 1, 0, -s, 0, c];
  };

  // Cold init seeds vel+dye once (2 shift-init draws)
  sz.syncWindow(d532, { B: rotZ(0), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 0.1 });
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2);

  // Small pole drift (0.02 rad < 0.15 * 0.25 = 0.0375) AND arbitrary in-plane twist keep shift-init draws at 0
  env.events.drawsByTag.set('SPHERE_ZOOM_SHIFT_INIT_FS', 0);
  sz.syncWindow(d532, { B: rotZ(0.45), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  sz.syncWindow(d532, { B: rotY(0.02), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 0, 'twist and sub-deadband pole drift skip SPHERE_ZOOM_SHIFT_INIT_FS');

  // Larger pole drift (> 0.15 * 0.25) reprojects cleanly when not suppressed
  sz.syncWindow(d532, { B: rotY(0.06), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2, 'super-deadband pole drift reprojects');

  // Fast drag suppression skips shift-init and GPU PDE step, then re-syncs cleanly when drag settles
  env.events.drawsByTag.clear();
  sz.syncWindow(d532, { B: rotY(0.25), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60, suppress: true });
  assert.equal(sz.isSuppressed(), true);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS') || 0, 0, 'suppressed drag skips reprojection');
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: dyeCube, parentVelTex: velCube }), false, 'suppressed drag skips sphereZoomGL.step');
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_PRESSURE_FS') || 0, 0, 'suppressed step runs 0 pressure passes');

  // Settle: suppress=false clears suppression and reprojects child window to settled basis
  sz.syncWindow(d532, { B: rotY(0.25), wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60, suppress: false });
  assert.equal(sz.isSuppressed(), false);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 2, 'settling re-syncs suppressed child window');
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: dyeCube, parentVelTex: velCube }), true);

  // One-scale mode skips redundant SPHERE_ZOOM_SHIFT_INIT_FS when parentStepped is false
  sz.setTuning({ multiscale: false });
  env.events.drawsByTag.set('SPHERE_ZOOM_SHIFT_INIT_FS', 0);
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: dyeCube, parentVelTex: velCube, parentStepped: true }), true);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 1, 'runs one-scale velocity projection when parent stepped');
  env.events.drawsByTag.set('SPHERE_ZOOM_SHIFT_INIT_FS', 0);
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: dyeCube, parentVelTex: velCube, parentStepped: false }), true);
  assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: dyeCube, parentVelTex: velCube, parentStepped: false }), true);
  assert.equal(env.events.drawsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS'), 0, 'skips redundant cubemap vel pullback while parentStepped=false');
  sz.dispose();
  resetFlags();
});

test('a zoom that comes to rest while the window is held, as under a fast Play, leaves it as fine as any other once it is let go', () => {
  const { gl } = createMockWebGL2(), fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }, sz = createFluidSphereZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt }), d532 = buildFluidDomain(makeModel(parseSignature('532'))), dyeCube = { tex: { id: 101 } }, velCube = { tex: { id: 102 } };
  const ask = (zoom, wantHalfR, suppress, n) => { for (let i = 0; i < n; i++) sz.syncWindow(d532, { wantHalfR, zoom, view: { zoom, W: 1200, H: 800 }, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60, suppress }); return sz.halfR(); };
  // (its steps hold a side of .4 where .25 is asked)
  assert.equal(ask(3, 0.4, false, 20), 0.4); assert.equal(ask(4.8, 0.25, true, 40), 0.4, 'nothing of it is seen, and it stays as it is'); assert.equal(ask(4.8, 0.25, false, 20), 0.25);
  sz.dispose();
});

test('sphereZoomGL sphereShutFade smoothly suppresses unshuttered child during Play shutter travel and recovers at rest', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d532 = buildFluidDomain(makeModel(parseSignature('532')));
  const dyeCube = { tex: { id: 201 } }, velCube = { tex: { id: 202 } };
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let i = 0; i < 100; i++) {
    sz.syncWindow(d532, { B: id, wantHalfR: 0.24, zoom: 16.0, parentPpt: 8.0, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  }
  const compOpts = { wPx: 1200, hPx: 800, W: 1200, H: 800, cx: 600, cy: 400, Rpx: 380, curDpr: 2, chart: 'stereo', zoom: 16, dark: true, picToDom: { kind: 'S', view: id }, open: 2.0, nTaps: 8 };
  assert.equal(sz.composite({ ...compOpts, activePlay: false, motionAlpha: 0, nTaps: 0, travelPx: 0 }), true);
  assert.ok(sz.blendWeight() > 0.99, `child blend reaches ~1 (${sz.blendWeight()})`);
  assert.ok(sz.effectiveBlendWeight() > 0.99);
  assert.equal(sz.isShutFaded(), false);
  // Play frame 1 with 49 px/frame travel starts fading smoothly (> 0.5 after 1 step, preserving Play frame-1 continuity)
  assert.equal(sz.composite({ ...compOpts, activePlay: true, motionAlpha: 0.25, travelPx: 49 }), true);
  assert.ok(sz.effectiveBlendWeight() > 0.5 && sz.effectiveBlendWeight() < 1, `frame 1 smooth fade (${sz.effectiveBlendWeight()})`);
  // Continued Play travel fades effectiveBlendWeight below 0.01 and triggers isShutFaded()
  for (let i = 0; i < 20; i++) {
    sz.composite({ ...compOpts, activePlay: true, motionAlpha: 0.25, travelPx: 49 });
  }
  assert.ok(sz.effectiveBlendWeight() <= 0.01, `sustained Play travel fades unshuttered child out (${sz.effectiveBlendWeight()})`);
  assert.equal(sz.isShutFaded(), true);

  // Stopping Play / settling recovers smoothly toward 1.0
  for (let i = 0; i < 12; i++) {
    sz.composite({ ...compOpts, activePlay: false, motionAlpha: 0, nTaps: 0, travelPx: 0 });
  }
  assert.ok(sz.effectiveBlendWeight() > 0.9, `settling restores child blend smoothly (${sz.effectiveBlendWeight()})`);
  assert.equal(sz.isShutFaded(), false);

  // Non-Play fast hand drag snaps shut immediately
  assert.equal(sz.composite({ ...compOpts, activePlay: false, motionAlpha: 0.9, nTaps: 8, travelPx: 80 }), false);
  assert.equal(sz.effectiveBlendWeight(), 0);
  sz.dispose();
  resetFlags();
});

test('createFluidSphereZoomGL queues splat shaders alongside core on tablets/desktop and defers on phones', () => {
  const fmt = { internal: 0x881a, format: 0x1908, type: 0x140b, filter: 0x2601 };

  const envTab = createMockWebGL2({ parallel: true });
  const szTab = createFluidSphereZoomGL(envTab.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, staggered: true });
  for (let i = 0; i < 6; i++) szTab.warmStep(2);
  // 11 core shaders + 2 early-queued splat shaders = 13 compiled programs while parallel compile runs
  assert.equal(envTab.events.programsCompiled, 13, 'non-phone stages splat shaders with core at rest');
  envTab.finishCompile();
  for (let i = 0; i < 5; i++) szTab.warmStep(2);
  assert.equal(szTab.isReady(), true);
  assert.equal(szTab.isSplatReady(), true, 'non-phone finishes splat programs at rest');
  szTab.dispose();

  const envPhone = createMockWebGL2({ parallel: true });
  const szPhone = createFluidSphereZoomGL(envPhone.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dev: deviceView({ isPhone: true }), staggered: true });
  for (let i = 0; i < 6; i++) szPhone.warmStep(2);
  assert.equal(envPhone.events.programsCompiled, 11, 'phone defers splat staging until core is ready');
  envPhone.finishCompile();
  for (let i = 0; i < 5; i++) szPhone.warmStep(2);
  assert.equal(szPhone.isReady(), true);
  assert.equal(szPhone.isSplatReady(), false, 'phone does not bundle splat links before core readiness');
  szPhone.warmStep(1);
  assert.equal(envPhone.events.programsCompiled, 13, 'phone stages splats via warmStep once core is ready');
  szPhone.dispose();
});

test('sphereZoomGL scales PDE advection dt and jet splats by chart pace while keeping brush strokes and dissipation wall-clock', () => {
  resetFlags();
  const env = createMockWebGL2();
  const u1f = [];
  const u3fv = [];
  let activeTag = '';
  const origUse = env.gl.useProgram.bind(env.gl);
  env.gl.useProgram = (p) => { activeTag = (p && p.tag) || ''; origUse(p); };
  const origUniform1f = env.gl.uniform1f.bind(env.gl);
  env.gl.uniform1f = (loc, v) => { if (loc) u1f.push({ tag: activeTag, name: loc.name, v }); origUniform1f(loc, v); };
  const origUniform3fv = env.gl.uniform3fv.bind(env.gl);
  env.gl.uniform3fv = (loc, v) => { if (loc && loc.name === 'uSplatV3') u3fv.push({ tag: activeTag, v: Array.from(v.slice(0, 6)) }); origUniform3fv(loc, v); };

  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d532 = buildFluidDomain(makeModel(parseSignature('*532')));
  const dyeCube = { tex: { id: 301 } }, velCube = { tex: { id: 302 } };
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let i = 0; i < 40; i++) {
    sz.syncWindow(d532, { B: id, wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  }
  sz.setTuning({ multiscale: true });
  const dt = 1 / 60;
  for (const chart of ['globe', 'projdisc', 'stereo']) {
    const pace = sphereChartPace(chart);
    sz.composite({ wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart, zoom: 4, picToDom: { view: id } });
    u1f.length = 0;
    u3fv.length = 0;
    sz.applySplatBatch([
      { kind: 'S', copies: [{ p: [0, 0, 1], v: [0.4, 0, 0] }], radius: 0.05, color: [1, 0, 0] },
      { kind: 'S', copies: [{ p: [0, 0, 1], v: [0.4, 0, 0] }], radius: 0.05, color: [0, 1, 0], isBrush: true },
    ]);
    if (pace === 1) {
      assert.equal(u3fv.length, 1);
      assert.ok(Math.abs(u3fv[0].v[0] - 0.4) < 1e-5 && Math.abs(u3fv[0].v[3] - 0.4) < 1e-5, `${chart}: fast path keeps both splats at 1x`);
    } else {
      assert.equal(u3fv.length, 2);
      assert.ok(Math.abs(u3fv[0].v[0] - 0.4) < 1e-5, `${chart}: child jet splat keeps 1x force (advection uDt carries pace ${pace})`);
      assert.ok(Math.abs(u3fv[1].v[0] - 0.4 / pace) < 1e-5, `${chart}: child brush splat divides by pace`);
    }

    assert.equal(sz.step({ dt, dyeFade: 0.9955, parentDyeTex: dyeCube, parentVelTex: velCube }), true);
    const advDt = u1f.filter((x) => x.name === 'uDt' && (x.tag === 'SPHERE_ZOOM_ADVECT_VEL_FS' || x.tag === 'SPHERE_ZOOM_ADVECT_DYE_FS' || x.tag === 'SPHERE_ZOOM_MACCORMACK_DYE_FS'));
    assert.ok(advDt.length >= 2);
    for (const u of advDt) assert.ok(Math.abs(u.v - dt * pace) < 1e-6, `${chart} ${u.tag}: uDt=${u.v}`);
    const dissip = u1f.find((x) => x.tag === 'SPHERE_ZOOM_MACCORMACK_DYE_FS' && x.name === 'uDissip');
    assert.ok(dissip && Math.abs(dissip.v - 0.9955) < 1e-6, `${chart}: child dyeDissip stays wall-clock`);
  }
  sz.dispose();
  resetFlags();
});

test('sphereZoomGL uses continuous uGroupTex curl cascade, crisp parent init, clamped Catmull semilag (>512), and uMsCascade composite', () => {
  const { SPHERE_ZOOM_VORTICITY_CASCADE_FS, SPHERE_ZOOM_SHIFT_INIT_FS, SPHERE_ZOOM_ADVECT_DYE_FS, SPHERE_ZOOM_COMPOSITE_FS } = SPHERE_ZOOM_SHADERS;
  assert.ok(SPHERE_ZOOM_VORTICITY_CASCADE_FS.includes('sSymCurlUnfolded('), 'curl cascade evaluates smooth group-transformed coords without 128x128 NEAREST UV staircasing');
  assert.ok(SPHERE_ZOOM_VORTICITY_CASCADE_FS.includes('uniform sampler2D uGroupTex;'));
  assert.ok(SPHERE_ZOOM_VORTICITY_CASCADE_FS.includes('clamp(14.0 / max(0.02, uHalfR), 16.0, 240.0)'));
  assert.ok(SPHERE_ZOOM_SHIFT_INIT_FS.includes('sampleCubeCrispInit(pWorld, uParentCrisp'));
  assert.ok(SPHERE_ZOOM_ADVECT_DYE_FS.includes('sampleZoomDyeClamped(uDye, uvOut, uTexelSize)'));
  assert.ok(SPHERE_ZOOM_ADVECT_DYE_FS.includes('if (sz.x <= 512) return texture(tex, uv);'));
  assert.ok(SPHERE_ZOOM_COMPOSITE_FS.includes('sampleSphereChildCrisp(uChildDye, cUv, uChildDyeRes'));
  assert.ok(SPHERE_ZOOM_COMPOSITE_FS.includes('uMsCascade > 0.5 && ppt > 2.2'));

  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 1280 });
  const d532 = buildFluidDomain(makeModel(parseSignature('*532')));
  const dyeCube = { tex: { id: 401 } }, velCube = { tex: { id: 402 } };
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let i = 0; i < 12; i++) {
    sz.syncWindow(d532, { B: id, wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentVelTex: velCube, parentDyeTex: dyeCube, dt: 1 / 60 });
  }
  const shiftU = env.events.uniformsByTag.get('SPHERE_ZOOM_SHIFT_INIT_FS');
  assert.equal(shiftU.uParentCrisp, 0.45);
  assert.equal(sz.step({ dt: 1 / 60, dyeAdvect: 'semilag', parentDyeTex: dyeCube, parentVelTex: velCube }), true);
  assert.equal(env.events.uniformsByTag.get('SPHERE_ZOOM_ADVECT_DYE_FS').uAnchorRate, 0.85);
  assert.ok(env.events.uniformsByTag.get('SPHERE_ZOOM_VORTICITY_CASCADE_FS').uGroupTex !== undefined);

  assert.equal(sz.composite({ wPx: 1200, hPx: 800, W: 1200, H: 800, cx: 600, cy: 400, Rpx: 380, chart: 'globe', zoom: 4, picToDom: { view: id } }), true);
  assert.equal(env.events.uniformsByTag.get('SPHERE_ZOOM_COMPOSITE_FS').uMsCascade, 1.0);
  sz.setTuning({ multiscale: false });
  assert.equal(sz.composite({ wPx: 1200, hPx: 800, W: 1200, H: 800, cx: 600, cy: 400, Rpx: 380, chart: 'globe', zoom: 4, picToDom: { view: id } }), true);
  assert.equal(env.events.uniformsByTag.get('SPHERE_ZOOM_COMPOSITE_FS').uMsCascade, 0.0);
  sz.dispose();
  resetFlags();
});

// ---- a window that lies over a picture at rest: what it hides wholly the ball does not paint (since Mon 28 Dec 2026: the card's time for the step that the ball takes in every picture)

/** The two pictures of a frame at a pixel, by the shaders' own texts: the ball's, and the window's over it. null where one has nothing there. */
function underAndOver(chart, zoom, view, W = 1717, H = 908) {
  const ball = shader(SPHERE_FLUID_SHADERS.DISPLAY_FS), over = shader(SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_COMPOSITE_FS);
  const G = sphereChartGeom(chart, W, H, null, zoom, W), { B, wantHalfR } = computeSphereChildPlan(chart, { W, H, zoom, peircePan: null, view, Gs: G });
  const back = (m) => [m.slice(0, 3), m.slice(3, 6), m.slice(6, 9)], ink = () => [0.2, 0.3, 0.1, 0.6];      // (the way back, a matrix by its columns)
  const both = { uSphereChart: G.chartId, uSphereScale: G.S, uPeircePan: [G.ox || 0, G.oy || 0], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uDpr: 1, uSize: [W, H], uInvPxScale: [1, 1], uPicToDom: back(view), uDark: 2 };
  ball.set({ ...both, uDyeCube: ink, uDyeFaceRes: 768, uWinInv: back(B) }); over.set({ ...both, uChildDye: ink, uChildDyeRes: 1280, uBInv: back(B), uHalfR: wantHalfR, uBlendWeight: 1 });
  const at = (sh, [x, y], more) => { sh.set({ ...more, gl_FragCoord: [x, y, 0, 1] }); return sh.run()?.o ?? null; };
  return { ball: (p, covered = true) => at(ball, p, { uWinHalf: covered ? wantHalfR : 0 }), over: (p) => at(over, p) };
}
test('what the ball leaves out of a still picture its window covers wholly, on every chart; and of what the window covers wholly the ball paints little', () => {
  const c = Math.cos(0.7), s = Math.sin(0.7), view = mul3([c, 0, s, 0, 1, 0, -s, 0, c], [1, 0, 0, 0, c, -s, 0, s, c]), said = [];
  for (const [chart, zoom] of [['globe', 1.6], ['globe', 4], ['stereo', 1.522], ['projdisc', 1.6], ['lambert', 1.6], ['peirce', 1.8], ['mercator', 1.6], ['lee', 1.6]]) {
    const { ball, over } = underAndOver(chart, zoom, view);
    let out = 0, hidden = 0, seen = 0;
    for (let x = 8.5; x < 1717; x += 34) for (let y = 7.5; y < 908; y += 30) {
      const under = ball([x, y]), whole = ball([x, y], false), top = over([x, y]), left = !!under && under.every((v, i) => v === [0, 0, 0, 1][i]);
      if (left) { out++; assert.ok(top && top[3] === 1 && whole[0] > 0.02, `${chart} at ${zoom}: the ball leaves out ${x}, ${y}, where the window has ${top?.[3]}`); } else assert.deepEqual(under, whole, `${chart} at ${zoom}: ${x}, ${y} is painted as without the window`);
      if (top && top[3] === 1) hidden++; if (whole) seen++;
    }
    said.push(`${chart} at ${zoom}: ${out} of ${hidden} hidden places are left out, of ${seen} of the ball`);
    assert.ok(hidden > 100 && out > 0.88 * hidden && out <= hidden, said.at(-1));
  }
});

test('the window says that it will hide the ball only when it is going to be laid at its full weight in that frame', () => {
  resetFlags();
  const env = createMockWebGL2(), fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  // (two alike, of which one is never asked: to ask changes nothing of how the window goes on)
  const [sz, twin] = [0, 1].map(() => createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 1280 })), d = buildFluidDomain(makeModel(parseSignature('*532')));
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1], cube = { tex: { id: 401 } }, vel = { tex: { id: 402 } }, sync = () => [sz, twin].forEach((w) => w.syncWindow(d, { B: id, wantHalfR: 0.4, zoom: 3, parentPpt: 3, parentVelTex: vel, parentDyeTex: cube, dt: 1 / 60 }));
  /** A frame: what the window says before it, and with what weight it is laid then. */
  const frame = (how) => {
    const says = sz.covers(how), again = sz.covers(how);
    assert.deepEqual(says, again);
    for (const w of [sz, twin]) w.composite({ wPx: 1200, hPx: 800, W: 1200, H: 800, cx: 600, cy: 400, Rpx: 380, chart: 'globe', zoom: 3, picToDom: { view: id }, ...how });
    const weight = sz.effectiveBlendWeight();
    assert.equal(weight, twin.effectiveBlendWeight(), 'it is laid with the weight of the one that nobody asks');
    return { says, weight };
  };
  assert.equal(sz.covers(), null, 'there is no window yet');
  const REST = { motionAlpha: 0, nTaps: 0 }, came = [];
  for (let i = 0; i < 400; i++) { sync(); const { says, weight } = frame(REST); came.push(weight); assert.equal(!!says, weight > 0.9995, `frame ${i} of its coming, ${weight}`); if (says) assert.deepEqual(says, { B: sz.basis(), halfR: sz.halfR() }); }
  assert.ok(came[0] < 0.5 && came.at(-1) > 0.9995 && came.findIndex((w) => w > 0.9995) < 120, `it comes in ${came.findIndex((w) => w > 0.9995)} frames`);
  // (a fast turn fades it, and it is not back at once; a slow drag leaves it; a fast Play takes it off)
  for (const how of [{ motionAlpha: 0.7, nTaps: 7 }, { motionAlpha: 1, nTaps: 10 }, { motionAlpha: 0.3, nTaps: 0 }, { motionAlpha: 1, nTaps: 4, activePlay: true, travelPx: 30 }]) {
    let both = 0;
    for (let i = 0; i < 12; i++) { sync(); const { says, weight } = frame(how); assert.ok(!says || weight > 0.9995 || how.travelPx, `${JSON.stringify(how)}: it says so with a weight of ${weight}`); both += !!says; }
    assert.equal(both > 0, how.motionAlpha === 0.3, JSON.stringify(how));
    for (let i = 0; i < 40; i++) { sync(); const { says, weight } = frame(REST); assert.equal(!!says, weight > 0.9995); }
  }
  sz.dispose(); twin.dispose(); assert.equal(sz.covers(REST), null);
});

// ---- "Time + Color" with a time reversal: the film run backwards, laid over the window's own ink

/**
 * What each draw reads and writes: { tag, set: its numbers, reads: { a sampler's name: its texture }, side: the width it is drawn at, film: the
 * samplers behind which there is a picture with the film in it, in the moment of the draw } (`isFilm(tag)`: whether a program makes such a picture).
 */
function watchPictures(gl, isFilm) {
  const units = {}, samplers = new Map(), given = new Map(), made = new Map(), withFilm = new Set(), draws = [];
  const KIND = { [gl.SAMPLER_2D]: gl.TEXTURE_2D, [gl.SAMPLER_CUBE]: gl.TEXTURE_CUBE_MAP, [gl.SAMPLER_2D_ARRAY]: gl.TEXTURE_2D_ARRAY };
  let prog = null, unit = 0, fbo = null, side = 0;
  const over = (name, told) => { const was = gl[name]; gl[name] = (...a) => { told(...a); return was?.(...a); }; };
  const keep = (loc, v) => { if (loc && prog) { if (!given.has(prog)) given.set(prog, {}); given.get(prog)[loc.name] = v; } };
  const samplersOf = (p) => {
    if (!samplers.has(p)) samplers.set(p, Array.from({ length: gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) }, (_, i) => gl.getActiveUniform(p, i)).filter(({ type }) => KIND[type]));
    return samplers.get(p);
  };
  over('useProgram', (p) => { prog = p; });
  over('activeTexture', (u) => { unit = u - gl.TEXTURE0; });
  over('bindTexture', (target, tex) => { units[`${unit}|${target}`] = tex; });
  over('uniform1i', keep);
  over('uniform1f', keep);
  over('viewport', (_x, _y, w) => { side = w; });
  over('bindFramebuffer', (_target, f) => { fbo = f; });
  over('framebufferTexture2D', (_target, _at, _kind, tex) => { made.set(fbo, [...(made.get(fbo) || []), tex]); });
  over('drawArrays', () => {
    const into = made.get(fbo) || [], reads = Object.fromEntries(samplersOf(prog).map(({ name, type }) => [name, units[`${given.get(prog)?.[name] ?? 0}|${KIND[type]}`]]));
    draws.push({ tag: prog.tag, set: { ...given.get(prog) }, reads, side, film: Object.keys(reads).filter((name) => withFilm.has(reads[name])) });
    for (const tex of into) if (isFilm(prog.tag)) withFilm.add(tex); else withFilm.delete(tex);
  });
  return { take: () => draws.splice(0) };
}

test('the window under a film: what it shows is the film\'s two inks, and no step and no filling of it reads that picture', () => {
  resetFlags();
  const env = createMockGl({ shaders: [{ ...SPHERE_ZOOM_SHADERS, ...SPHERE_ZOOM_SPLAT_SHADERS, SPHERE_ZOOM_TURN_SHOW_FS }], ext: null }), { gl } = env;
  const w = watchPictures(gl, (tag) => tag === 'SPHERE_ZOOM_TURN_SHOW_FS');
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const sz = createFluidSphereZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt }), d = buildFluidDomain(makeModel(parseSignature('432')));
  const cube = { tex: { id: 'the ball\'s ink' } }, flow = { tex: { id: 'the ball\'s flow' } }, turned = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
  const sync = (a) => sz.syncWindow(d, { B: turned(a), wantHalfR: 0.3, zoom: 4, parentPpt: 4, parentVelTex: flow, parentDyeTex: cube, dt: 0.1 });
  const lay = () => sz.composite({ wPx: 900, hPx: 900, W: 900, H: 900, cx: 450, cy: 450, Rpx: 1600, zoom: 4, dark: true, jets: true });
  const film = { blown: { tex: { id: 'what was blown' } }, caught: { tex: { id: 'what will be caught' } }, sides: [512, 512], cells: [512, 512], gain: 1, much: [1, 1], page: { cols: new Float32Array(9), half: [0.6, 0.5] }, tellPartner() {} };
  assert.equal(sz.showFilm(film), false, 'a window that is shut has no picture of a film');
  for (let i = 0; i < 6; i++) sync(0);
  w.take();

  for (const semilag of [false, true]) for (let i = 1; i <= 3; i++) {
    // a frame: the window's step, the filling of a view that has moved, the film's picture, and the window laid over the ball
    sz.applySplatBatch([{ kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }], color: [0.2, 0.9, 0.8], radius: 0.04 }]);
    assert.equal(sz.step({ dt: 1 / 60, parentDyeTex: cube, parentVelTex: flow, dyeAdvect: semilag ? 'semilag' : 'maccormack' }), true);
    sync(0.2 * i);
    const before = w.take();
    assert.ok(before.some((x) => x.tag === 'SPHERE_ZOOM_SHIFT_INIT_FS') && before.some((x) => x.tag === 'SPHERE_ZOOM_ADVECT_DYE_FS'), 'the view was filled and the ink stepped');
    assert.deepEqual(before.filter((x) => x.film.length).map((x) => `${x.tag} reads ${x.film}`), [], 'and nothing of the film was read for it');
    assert.equal(sz.showFilm(film), true);
    const [pass, ...more] = w.take();
    assert.equal(more.length, 0, 'one pass');
    assert.deepEqual([pass.tag, pass.reads.uInk, pass.reads.uBlown, pass.reads.uCaught], ['SPHERE_ZOOM_TURN_SHOW_FS', sz.dyeTex().tex, film.blown.tex, film.caught.tex]);
    assert.notEqual(sz.shownTex(), sz.dyeTex());
    assert.equal(lay(), true);
    assert.deepEqual(w.take().map((x) => [x.tag, x.film]), [['SPHERE_ZOOM_COMPOSITE_FS', ['uChildDye']]], 'the window shows the picture with the film in it');
  }
  // where no film is shown, or the piece has no page, the window shows its own ink
  for (const none of [null, { ...film, page: null }]) {
    assert.equal(sz.showFilm(none), false);
    assert.equal(sz.shownTex(), sz.dyeTex());
    w.take(); lay();
    const [{ reads, film: seen }] = w.take();
    assert.deepEqual([reads.uChildDye, seen], [sz.dyeTex().tex, []]);
  }
  assert.equal(sz.showFilm(film), true);
  sz.invalidate();
  assert.equal(sz.shownTex(), sz.dyeTex(), 'and so does one that was shut');
  sz.dispose();
  assert.equal(env.events.deletedPrograms, env.events.programsCompiled, 'the film\'s program goes with the window\'s');
  resetFlags();
});

/** Every program of a ball's Jets by its name: the ball's, its window's, the film's; the rest are 'other'. */
const NAMES = new Map([
  ...Object.entries(TURN_PROGRAMS).map(([name, [, fs]]) => [wholeText(fs), 'film:' + name]), [SPHERE_ZOOM_TURN_SHOW_FS, 'film:window'],
  ...Object.entries({ ...SPHERE_ZOOM_SHADERS, ...SPHERE_ZOOM_SPLAT_SHADERS }).map(([name, fs]) => [fs, name]),
  ...Object.entries(SPHERE_FLUID_SHADERS).filter(([name]) => /_FS$/.test(name)).flatMap(([name, fs]) => [[fs, name], ...[3, 6].map((w) => [buildSphereMrtShader(name, w), name])]),
]);
/** The Jets of `sig` under the assignment `text` on a card that only writes down, through the page's engine: step(dt), draw() and what each asked of the card. */
function jetsOnPaper(sig, text, { chart = 'globe', zoom = 1, W = 1705, H = 1082, dpr = 2 } = {}) {
  const PARAMS = { 0x8824: 8, 0x8cdf: 8, 0x0d33: 16384, 0x1f01: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)' };
  const env = createMockGl({
    tagOf: (src) => NAMES.get(src) || 'other', ext: null,
    own: () => ({
      TEXTURE_2D_ARRAY: 0x8c1a, MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, MAX_TEXTURE_SIZE: 0x0d33, RENDERER: 0x1f01, RG8: 0x822b, SRGB8_ALPHA8: 0x8c43, MAX: 0x8008, FUNC_ADD: 0x8006,
      getExtension: () => null, getParameter: (name) => PARAMS[name] ?? null, drawBuffers() {}, texImage3D() {}, framebufferTextureLayer() {}, generateMipmap() {}, blendEquation() {}, scissor() {},
    }),
  });
  globalThis.window = { innerWidth: W, innerHeight: H, devicePixelRatio: dpr, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {} };
  globalThis.screen = { width: W, height: H };
  const card = watchPictures(env.gl, (tag) => /^film:(ballShow|window)/.test(tag)), mounted = mountCanvas(env.gl), fluid = createFluidGL(mounted.overlayCanvas, {});
  fluid.setVisible(true);
  fluid.setTuning({ ...JET_ENGINE, multiscale: false });
  const m = makeModel(parseSignature(sig));
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), jets = buildJets(m, d), back = jets.jets.map((j) => d.tc.vals[j.tcv].r), turn = turnFor(d), period = turn.period;
  const at = { chart, zoom, tier: 0, view: picToDomMatrix(m, d), clock: 0, gain: 0, given: 0 };                         // (given: how many pushes the jets have asked for)
  const draw = () => { fluid.render({ W, H, dpr, chart: at.chart, zoom: at.zoom, picToDom: at.view, dark: true, jets: true, tier: at.tier }); return card.take(); };
  fluid.setDomain(d, { preserve: false, burst: false, chart }); draw(); fluid.setDomain(d, { preserve: false, burst: false, chart });
  return {
    at, fluid, period, draw,
    /** One step of the loop: the jets, those of the copies that run backwards silent, and the film's clock (fluid-turn-solve.js, drive). */
    step(dt = 1 / 60) {
      at.clock += dt;
      jetPackets(jets, at.clock, dt, undefined, true).forEach((packet, i) => { if (!back[i]) { fluid.queueSplat(packet); if (!packet.inkOnly) at.given++; } });
      fluid.setHoldClock(at.clock);
      at.gain = fluid.turnStats().ready ? Math.min(1, at.gain + dt / TURN_SOLVE.ramp) : 0;
      fluid.setTurn({ on: true, clock: at.clock, gain: at.gain, nozzle: jets.radius, jets });
      fluid.step(dt, { tier: 0 });
      return card.take();
    },
    restore() { tcClear(); mounted.restore(); delete globalThis.window; delete globalThis.screen; resetFlags(); },
  };
}

/** A ball's film whole and shown: its first three pictures, which have no ink of their own yet, a period and a tenth, and the while in which it comes in. */
function solveOnPaper(p) {
  for (let i = 0; i < 60 * (0.5 + 1.1 * p.period + TURN_SOLVE.ramp) + 6; i++) { p.step(); if (i % 8 === 0) p.draw(); }
  assert.equal(p.fluid.turnStats().gain, 1, 'the film is whole and shown');
}
const SHOWS = /^(DISPLAY_FS|TENT_PASS1_FS|TENT_PASS2_FS|SPHERE_ZOOM_COMPOSITE_FS)$/;

test('432 under his note\'s assignment, through the page\'s engine: ball and window show the film in every frame, on every chart and through the window\'s coming and going, and no step reads a picture with it', () => {
  const p = jetsOnPaper('432', 'c2.1.0_t2.r0.0'), seen = { open: 0, shut: 0 }, sides = new Set();
  const run = (frames, what) => {
    for (let i = 0; i < frames; i++) {
      const stepped = p.step(), frame = p.draw(), at = `${what}, frame ${i}: `, shows = frame.filter((x) => SHOWS.test(x.tag)), window = shows.some((x) => /COMPOSITE/.test(x.tag));
      assert.deepEqual(shows.map((x) => [x.tag, x.film]), [['DISPLAY_FS', ['uDyeCube']], ...(window ? [['SPHERE_ZOOM_COMPOSITE_FS', ['uChildDye']]] : [])], at + 'ball and window show the film');
      assert.deepEqual([...stepped, ...frame].filter((x) => x.film.length && !SHOWS.test(x.tag)).map((x) => `${x.tag} reads ${x.film}`), [], at + 'and nothing else reads it');
      // (the side of the ink's faces is another two levels down: the picture with the film has it in the same frame)
      const side = p.fluid.stats().sphereDyeFaceRes;
      assert.deepEqual([...new Set(frame.filter((x) => x.tag === 'film:ballShow3').map((x) => x.side))], [side], at + 'the cube with the film is as fine as the ink');
      assert.equal(shows[0].set.uDyeFaceRes, side, at + 'and the picture is told so');
      sides.add(side);
      seen[window ? 'open' : 'shut']++;
    }
  };
  try {
    solveOnPaper(p);
    run(6, 'the globe');
    p.at.zoom = 4; run(40, 'zoomed 4 times');
    assert.ok(seen.open >= 30, `the window comes in (${seen.open} frames)`);
    p.at.zoom = 1; run(60, 'and back');
    assert.ok(seen.shut >= 20, `and goes (${seen.shut} frames)`);
    for (const chart of ['stereo', 'peirce', 'projdisc', 'lambert', 'lee', 'mercator', 'globe']) { p.at.chart = chart; run(30, chart); }
    p.at.tier = 2; run(20, 'two levels down'); p.at.tier = 0; run(20, 'and up again');
    assert.deepEqual([...sides].sort(), [512, 768]);
    assert.equal(p.fluid.turnStats().misses, 0);
    assert.ok(p.fluid.turnStats().ready, 'and none of it ended the film');
  } finally { p.restore(); }
});

test('432 on the stereographic view, at home and under its window: the jets and the time all come to the ball that is filmed; and a print that stands takes no pass over the ball for a frame', () => {
  const p = jetsOnPaper('432', 'c2.1.0_t2.r0.0', { chart: 'stereo' });
  try {
    solveOnPaper(p);
    const pace = sphereChartPace('stereo');
    // (at home the ball's own picture is as fine as the screen, and it has no window; from two and a half times on the window's ink is the finer. Until Thu 31 Dec 2026 it was there at twice: plan-fluid-render.js, sphereChildEnter)
    for (const zoom of [1, 4]) {
      p.at.zoom = zoom;
      for (let i = 0; i < 30; i++) { p.step(); p.draw(); }                     // (until the window has come)
      const before = p.at.given;
      let laid = 0, inked = 0, carried = 0, steps = 0, layers = 0;
      for (let i = 0; i < 120; i++) {
        for (const x of p.step()) {
          // (of its ink none, which nobody sees under a whole film: fluid-gl-film.js, readUnseen. A pass of the pushes writes all six faces)
          if (x.tag === 'SPLAT_VEL_FS') laid += x.set.uPktCount;
          if (/^(SPLAT_DYE_FS|ADVECT_DYE_FS|MACCORMACK_DYE_FS)$/.test(x.tag)) inked++;
          if (x.tag === 'ADVECT_VEL_FS') { carried += x.set.uDt / pace; steps++; }
        }
        layers += p.draw().filter((x) => x.tag === 'film:layer').length;
      }
      assert.deepEqual([laid, inked], [p.at.given - before, 0], `zoom ${zoom}: every push of two seconds comes to the ball, and no ink of its own`);
      assert.ok(Math.abs(carried - 2) < 1e-9, `zoom ${zoom}: and its flow is carried for ${carried.toFixed(3)} s`);
      assert.equal(steps, 120, `zoom ${zoom}: in every frame`);
      assert.equal(layers, 240, `zoom ${zoom}: and both the film's inks move in every one`);
    }
    // (a slow screen, and one whose pictures stand for a sixtieth of a second to a fifth: over a whole period, in which the film's time comes twice
    //  to the clock's own, no picture finds the film missing)
    for (const beat of [[1 / 25], [1 / 20], [1 / 60, 0.15, 1 / 40, 1 / 25, 0.2, 1 / 60, 1 / 60, 0.07, 1 / 30, 1 / 25, 0.11]]) for (let t = 0, i = 0; t < 2 * p.period; i++) {
      const dt = beat[i % beat.length];
      p.step(dt); t += dt;
      const own = p.draw().filter((x) => SHOWS.test(x.tag) && !x.film.length).map((x) => x.tag);
      assert.deepEqual(own, [], `pictures of ${beat.map((x) => x.toFixed(3))} s, the clock at ${p.at.clock.toFixed(2)}`);
    }

    const films = (frame) => frame.filter((x) => /^film/.test(x.tag)).map((x) => x.tag);
    const home = p.at.view, turned = (a) => ({ ...home, view: mul3([Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], home.view) });
    p.draw();
    for (const a of [0.01, 0.02, 0.03]) { p.at.view = turned(a); assert.deepEqual(films(p.draw()), ['film:window'], 'the window\'s own picture, which a hand moves over the ball'); }
    p.at.chart = 'globe'; p.at.zoom = 1; p.at.view = turned(0);
    for (let i = 0; i < 90; i++) { p.step(); p.draw(); }                       // (until the window has gone)
    for (const a of [0.01, 0.02, 0.03]) { p.at.view = turned(a); const frame = p.draw(); assert.deepEqual(films(frame), []); assert.deepEqual(frame.find((x) => x.tag === 'DISPLAY_FS').film, ['uDyeCube'], 'and the ball still shows the film'); }
    p.fluid.clear();
    assert.deepEqual(films(p.draw()), ['film:ballShow3', 'film:ballShow3'], 'made empty, it is made again');
  } finally { p.restore(); }
});
