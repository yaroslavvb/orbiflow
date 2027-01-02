// fluid-cusp-gl.test.js — unit & mock-WebGL2 tests for the conformal hyperbolic cusp solver
// (src/fluid-cusp-gl.js), cusp frame extraction (src/fluid-domain.js), and hyperbolic fluid fixes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, setLen, setTw, refresh } from '../src/model.js';
import { buildFluidDomain, foldPoint, picToDomMatrix, starterSplats, MAX_FLUID_CUSPS, tcSigOf } from '../src/fluid-domain.js';
import { apply, mdot, mul, rot, tx } from '../src/hyp.js';
import { setFlags } from '../src/flags.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { knob, knobDefs, setKnob, clearForcedKnobs } from '../src/knobs.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import {
  MAX_CUSP_PATCHES,
  CUSP_Y_MIN,
  CUSP_Y_MAX,
  CUSP_S_MIN,
  CUSP_S_MAX,
  CUSP_SHADERS,
  fromCuspXY,
  toCuspXY,
  cuspBasis,
  domainVelToCusp,
  createFluidCuspGL,
} from '../src/fluid-cusp-gl.js';
import { TUNE, buildJets, jetPackets } from '../src/jets.js';
import { CHARTS } from '../src/chart.js';
import { TIP_INK, veilAt, veilMap } from '../src/fluid-veil.js';
import { createMockGl, mountCanvas, checkBalanced as _checkBalanced } from './_gl-mock.js';
import { pick } from '../tools/lib/devices.mjs';

const checkBalanced = (src, name) => _checkBalanced(src, name, assert);

test('CUSP_SHADERS are valid GLSL ES 3.00 with balanced delimiters and zero WebGL1 tokens', () => {
  const entries = Object.entries(CUSP_SHADERS).filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 17);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('void main()'), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
  assert.ok(CUSP_Y_MIN > 0 && CUSP_Y_MAX > CUSP_Y_MIN);
  assert.ok(Math.abs(CUSP_S_MIN - Math.log(CUSP_Y_MIN)) < 1e-12);
  assert.ok(CUSP_S_MAX > 5.5);
  assert.equal(MAX_CUSP_PATCHES, MAX_FLUID_CUSPS);
});

test('hyperbolic anti-strobe, bicubic REMAP_FS, and weighted-Jacobi shader invariants hold', () => {
  assert.equal(TUNE.every, 1, 'wells fire smoothly every frame with zero period-4 strobe');
  assert.ok(FLUID_SHADERS.REMAP_FS.includes('sampleDyeCrispClamp('), 'REMAP_FS resamples dye with 5-tap Catmull-Rom');
  assert.ok(FLUID_SHADERS.SPLAT_DYE_FS.includes('uSplatHard > 0.5 ? 0.14 : 1.5'), 'SPLAT_DYE_FS uses gentle per-frame well rate');
  assert.ok(FLUID_SHADERS.PRESSURE_FS.includes('mix(pC, p, 0.85)'), 'PRESSURE_FS uses weighted Jacobi for uMode == 0');
  for (const name of ['DISPLAY_H_FS', 'DISPLAY_H_FAST_FS']) {
    assert.ok(FLUID_SHADERS[name].includes('uniform int uCuspCount;'), `${name} declares cusp uniforms`);
    assert.ok(FLUID_SHADERS[name].includes('sampleCuspDye('), `${name} blends high-res cusp patches`);
  }
});

test('fromCuspXY, toCuspXY, cuspBasis, and domainVelToCusp are exact hyperbolic isometries', () => {
  const m = makeModel(parseSignature('25i'));
  const d = buildFluidDomain(m);
  assert.equal(d.cusps.length, 1);
  const cusp = d.cusps[0];

  for (const x of [-0.35, 0, 0.27, 0.83]) {
    for (const y of [0.7, 1.0, 2.5, 8.0]) {
      const p = fromCuspXY(x, y);
      assert.ok(Math.abs(mdot(p, p) + 1) < 1e-11, `hyperboloid norm at (${x}, ${y})`);
      const [xr, yr] = toCuspXY(p);
      assert.ok(Math.abs(xr - x) < 1e-11 && Math.abs(yr - y) < 1e-11, `round-trip at (${x}, ${y})`);

      const { ex, ey } = cuspBasis(x, y);
      assert.ok(Math.abs(mdot(p, ex)) < 1e-11, 'ex tangent to H^2');
      assert.ok(Math.abs(mdot(p, ey)) < 1e-11, 'ey tangent to H^2');
      assert.ok(Math.abs(mdot(ex, ex) - 1) < 1e-11, '|ex| = 1');
      assert.ok(Math.abs(mdot(ey, ey) - 1) < 1e-11, '|ey| = 1');
      assert.ok(Math.abs(mdot(ex, ey)) < 1e-11, 'ex perp ey');

      // Velocity pushforward from Poincaré domain tangent frame preserves hyperbolic speed identically
      const q = apply(cusp.F, p);
      const vDom = [1.3, -0.7];
      const out = domainVelToCusp(cusp.Finv, q, vDom);
      assert.ok(Math.abs(out.xs - x) < 1e-10 && Math.abs(out.ys - y) < 1e-10);
      assert.ok(Math.abs(Math.hypot(out.vx, out.vy) - Math.hypot(vDom[0], vDom[1])) < 1e-11, 'speed preserved');
    }
  }
});

test('buildFluidDomain extracts accurate cusps and ideal corners across orbifolds', () => {
  const cases = [
    { sig: '23i', count: 1, ideals: 0 },
    { sig: '25i', count: 1, ideals: 0 },
    { sig: 'iif', count: 2, ideals: 0 },
    { sig: 'iiii', count: 4, ideals: 0 },
    { sig: '*23i', count: 1, ideals: 1 },
    { sig: '22*i', count: 1, ideals: 1 },
    { sig: '*iii', count: 3, ideals: 3 },
    { sig: '3333', count: 0, ideals: 0 },
    { sig: 'ff', count: 0, ideals: 0 },
  ];
  for (const tc of cases) {
    const m = makeModel(parseSignature(tc.sig));
    const d = buildFluidDomain(m);
    assert.equal(d.cusps.length, tc.count, `${tc.sig}: cusp count`);
    assert.equal(d.cusps.filter((c) => c.ideal).length, tc.ideals, `${tc.sig}: ideal corner count`);
    for (const c of d.cusps) {
      // Period-1 invariance (and mirror invariance for ideal corners) under foldPoint at y = 2.0
      for (const x of [0.13, 0.37, 0.71]) {
        const a = foldPoint(d, apply(c.F, fromCuspXY(x, 2.0))).q;
        const b = foldPoint(d, apply(c.F, fromCuspXY(x + 1, 2.0))).q;
        const dist = Math.acosh(Math.max(1, -mdot(a, b)));
        assert.ok(dist < 1e-4, `${tc.sig} ${c.key}: period-1 fold mismatch ${dist}`);
        // No wall crossing above y = 1.20
        const f12 = foldPoint(d, apply(c.F, fromCuspXY(x, 1.25)));
        const [, yOut] = toCuspXY(apply(c.Finv, f12.q));
        assert.ok(Math.abs(yOut - 1.25) < 1e-2, `${tc.sig} ${c.key}: y=1.25 shifted to ${yOut}`);
        if (c.ideal) {
          const mPt = foldPoint(d, apply(c.F, fromCuspXY(1 - x, 2.0))).q;
          const mDist = Math.acosh(Math.max(1, -mdot(a, mPt)));
          assert.ok(mDist < 1e-4, `${tc.sig} ${c.key}: mirror x <-> 1-x mismatch ${mDist}`);
        }
      }
    }
  }
});

function createMockWebGL2() {
  const { gl, events } = createMockGl({
    shaders: [CUSP_SHADERS, FLUID_SHADERS],
    without: ['TEXTURE_CUBE_MAP', 'TEXTURE_CUBE_MAP_POSITIVE_X', 'TEXTURE_WRAP_R', 'ONE_MINUS_SRC_ALPHA', 'uniform1iv', 'deleteVertexArray', 'uniform2i'],
  });
  return { events, ...mountCanvas(gl) };
}

test('band Play spreads the cusp pressure solves across four ticks without losing dye updates', () => {
  const [{ viewport: { width: W, height: H }, dpr }] = pick('laptop');
  // (each with its window of finer ink open. 24i stood here for one cusp: since Sun 27 Dec 2026 its ink is sharp on the band with no
  // window, and its cusp goes at every tick, as in the disc)
  for (const sig of ['222i', 'iif', 'iii', '*iii', 'iiii']) {
    const env = createMockWebGL2();
    try {
      const f = createFluidGL(env.overlayCanvas);
      f.setVisible(true);
      const m = makeModel(parseSignature(sig)), domain = buildFluidDomain(m);
      f.setDomain(domain, { preserve: false, burst: false });
      const view = { W, H, dpr, chart: 'band', playing: true, picToDom: picToDomMatrix(m, domain), dark: true };
      const step = () => {
        env.events.drawsByTag.clear();
        f.render(view);
        f.step(1 / 60, { playing: true, gpuClass: 'desktop_high', tier: 0 });
      };
      for (let i = 0; i < 14; i++) step();
      for (let cycle = 0; cycle < 2; cycle++) {
        let vel = 0, dye = 0;
        for (let i = 0; i < 4; i++) {
          step();
          const v = env.events.drawsByTag.get('CUSP_COUPLE_VEL_FS') || 0;
          const d = env.events.drawsByTag.get('CUSP_COUPLE_DYE_FS') || 0;
          assert.ok(v <= 1 && v <= d && d <= Math.ceil(domain.cusps.length / 2), sig);
          vel += v;
          dye += d;
        }
        assert.equal(vel, domain.cusps.length, sig);
        assert.equal(dye, domain.cusps.length * 2, sig);
      }
    } finally { env.restore(); }
  }
});

test('createFluidGL lazily initializes cusp solver on cusped domains and handles preserve, multi-cusp, ideal corners, and context loss', () => {
  const env = createMockWebGL2();
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    // Lightweight init compiles 0 2D shaders upfront (spheres skip all H/E shaders & FBOs!)
    assert.equal(env.events.programsCompiled, 0);
    assert.equal(f.stats().cuspCount, 0);

    // Non-cusped hyperbolic domain lazily compiles the 22 core 2D+remap+spark programs and keeps cuspGL uninitialized
    // (one more since Wed 23 Dec 2026: the ink's folding, which a piece that turns under a hand takes, is one of the first. And one fewer since Thu 31 Dec: the ink goes in one pass, and the program that mended it is made for who asks)
    const d3333 = buildFluidDomain(makeModel(parseSignature('3333')));
    f.setDomain(d3333, { preserve: false });
    assert.equal(env.events.programsCompiled, 22);
    assert.equal(f.stats().cuspCount, 0);

    // Cusped domain (25i) lazily compiles the 16 cusp programs and activates 1 cusp patch
    const m25i = makeModel(parseSignature('25i'));
    const d25i = buildFluidDomain(m25i);
    f.setDomain(d25i, { preserve: false, burst: false });
    assert.equal(env.events.programsCompiled, 38);
    assert.equal(f.stats().cuspCount, 1);

    // Feed real Jets packets (jets + deep wells) and step + render across all charts
    const jets = buildJets(m25i, d25i);
    for (const pkt of jetPackets(jets, 0.5, 1 / 60)) f.queueSplat(pkt);
    assert.equal(f.step(1 / 60), true);
    for (const chart of CHARTS) {
      assert.equal(f.render({ W: 400, H: 400, dpr: 2, chart, picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true }), true);
    }

    // Slider preserve on iiii (4 cusps, Length + Twist) and ideal corner *23i
    let m4 = makeModel(parseSignature('iiii'));
    f.setDomain(buildFluidDomain(m4), { preserve: false });
    assert.equal(f.stats().cuspCount, 4);
    if (m4.cuts && m4.cuts.length) {
      setLen(m4, m4.cuts[0].id, 2.6);
      setTw(m4, m4.cuts[0].id, 0.25);
    }
    f.setDomain(buildFluidDomain(m4), { preserve: true, remapM: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    assert.equal(f.stats().cuspCount, 4);
    assert.equal(f.step(1 / 60), true);

    f.setDomain(buildFluidDomain(makeModel(parseSignature('iif'))), { preserve: false });
    assert.equal(f.stats().cuspCount, 2);
    assert.equal(f.step(1 / 60), true);

    f.setDomain(buildFluidDomain(makeModel(parseSignature('*23i'))), { preserve: false });
    assert.equal(f.stats().cuspCount, 1);
    assert.equal(f.step(1 / 60), true);

    // Switching back to non-cusped H or E disables cusp slots cleanly
    f.setDomain(d3333, { preserve: false });
    assert.equal(f.stats().cuspCount, 0);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('2222'))), { preserve: false });
    assert.equal(f.stats().cuspCount, 0);

    // Context loss & restore on cusped domain
    f.setDomain(d25i, { preserve: false });
    assert.equal(f.stats().cuspCount, 1);
    env.listeners.get('webglcontextlost')({ preventDefault() {} });
    assert.equal(f.stats().cuspCount, 0);
    env.listeners.get('webglcontextrestored')();
    assert.equal(f.stats().cuspCount, 1);
    assert.equal(f.step(1 / 60), true);
  } finally {
    env.restore();
  }
});

test('cusp solver fuses mirror sync, batches splats, reports perfHooks/knobs, caches static displayUvFbo, and paces peripheral cusps', () => {
  const env = createMockWebGL2();
  try {
    let fboPasses = 0;
    const perf = {
      registerStage: () => 0,
      registerGl: () => {},
      unregisterGl: () => {},
      startSpan: () => {},
      endSpan: () => {},
      addCount: (k, n) => { if (k === 'fboPasses') fboPasses += n; },
    };
    const f = createFluidGL(env.overlayCanvas, { perf });
    f.setVisible(true);

    // 1. Ideal corner (*23i): fused mirror symmetry eliminates all CUSP_SYNC_* draws (the cusp has no seep: its rate was
    // always 0, and its program and its uniforms are gone)
    const mStar = makeModel(parseSignature('*23i'));
    const dStar = buildFluidDomain(mStar);
    f.setDomain(dStar, { preserve: false, burst: false });
    f.setTuning({ seep: 0.15, seepCap: 0.7, seepReach: 2 });
    const jetsStar = buildJets(mStar, dStar);
    for (const pkt of jetPackets(jetsStar, 0.5, 1 / 60)) f.queueSplat(pkt);
    env.events.drawsByTag.clear();
    fboPasses = 0;
    assert.equal(f.step(1 / 60), true);
    assert.equal(env.events.drawsByTag.get('CUSP_SYNC_VEL_FS') || 0, 0, 'fused *23i must skip CUSP_SYNC_VEL_FS');
    assert.equal(env.events.drawsByTag.get('CUSP_SYNC_DYE_FS') || 0, 0, 'fused *23i must skip CUSP_SYNC_DYE_FS');
    assert.equal(CUSP_SHADERS.CUSP_SEEP_DYE_FS, undefined, 'the cusp has no seep program');
    assert.ok((env.events.drawsByTag.get('CUSP_SPLAT_DYE_FS') || 0) <= 1, 'batched cusp splats collapse to <=1 dye pass');
    assert.ok(fboPasses > 30, `perfHooks must include cusp FBO passes, got ${fboPasses}`);

    // Unfused fallback restores explicit vel/dye sync passes
    setFlags({ 'fluid.fusePasses': false });
    try {
      env.events.drawsByTag.clear();
      assert.equal(f.step(1 / 60), true);
      assert.ok((env.events.drawsByTag.get('CUSP_SYNC_VEL_FS') || 0) >= 4);
      assert.ok((env.events.drawsByTag.get('CUSP_SYNC_DYE_FS') || 0) >= 1);
    } finally {
      setFlags({ 'fluid.fusePasses': true });
    }

    // 2. Knobs: fluid.pressureIters reduces cusp passes, and the ink goes in the one that reads it sharp
    env.events.drawsByTag.clear();
    assert.equal(f.step(1 / 60, { pressureIters: 5, dyeAdvect: 'semilag' }), true);
    assert.equal(env.events.drawsByTag.get('CUSP_PRESSURE_FS'), 5);
    assert.equal(env.events.drawsByTag.get('CUSP_MACCORMACK_DYE_FS') || 0, 0);

    // 3. Static displayUvFbo caching on stationary cusped views (25i UHP) using texture unit 5
    const m25i = makeModel(parseSignature('25i'));
    const d25i = buildFluidDomain(m25i);
    f.setDomain(d25i, { preserve: false, burst: false });
    const renderArgs = { W: 800, H: 600, dpr: 2, chart: 'uhp', picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true };
    env.events.drawsByTag.clear();
    assert.equal(f.render(renderArgs), true); // frame 1 of fresh domain -> bakes RGBA32F displayUvFbo + draws DISPLAY_CACHED_H_FS immediately
    assert.equal(env.events.drawsByTag.get('BAKE_DISPLAY_UV_FS'), 1);
    assert.equal(env.events.drawsByTag.get('DISPLAY_CACHED_H_FS'), 1);
    assert.equal(env.events.lastDisplayUvUnit, 5, 'uDisplayUv must bind to unit 5 to avoid uCuspDye0..3 on units 1..4');
    assert.equal(f.render(renderArgs), true); // frame 2 -> reuses cache with 0 rebake!
    assert.equal(env.events.drawsByTag.get('BAKE_DISPLAY_UV_FS'), 1);
    assert.equal(env.events.drawsByTag.get('DISPLAY_CACHED_H_FS'), 2);
    assert.equal(f.render(renderArgs), true); // frame 3 -> reuses cache with 0 rebake!
    assert.equal(env.events.drawsByTag.get('BAKE_DISPLAY_UV_FS'), 1);
    assert.equal(env.events.drawsByTag.get('DISPLAY_CACHED_H_FS'), 3);

    // 4. Visibility-gated cusp pacing (fluid.lazyCusp): 23i disc stays 1x, iiii disc staggers velocity
    const m23i = makeModel(parseSignature('23i'));
    f.setDomain(buildFluidDomain(m23i), { preserve: false, burst: false });
    const discArgs = { W: 1280, H: 960, dpr: 2, chart: 'disc', picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true };
    f.render(discArgs);
    for (let i = 0; i < 8; i++) f.step(1 / 60);
    env.events.drawsByTag.clear();
    f.step(1 / 60);
    assert.equal(env.events.drawsByTag.get('CUSP_PRESSURE_FS'), 8, 'prominent 23i cusp must stay at full 1x rate');
    assert.deepEqual(['CUSP_ADVECT_DYE_FS', 'CUSP_MACCORMACK_DYE_FS'].map((tag) => env.events.drawsByTag.get(tag) || 0), [1, 0], 'a prominent 23i cusp carries its ink in one pass');

    const m4 = makeModel(parseSignature('iiii'));
    f.setDomain(buildFluidDomain(m4), { preserve: false, burst: false });
    f.render(discArgs);
    for (let i = 0; i < 8; i++) f.step(1 / 60);
    env.events.drawsByTag.clear();
    let lazyPress = 0;
    for (let i = 0; i < 6; i++) {
      f.step(1 / 60);
    }
    lazyPress = env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0;
    setFlags({ 'fluid.lazyCusp': false });
    let fullPress = 0;
    try {
      env.events.drawsByTag.clear();
      for (let i = 0; i < 6; i++) f.step(1 / 60);
      fullPress = env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0;
    } finally {
      setFlags({ 'fluid.lazyCusp': true });
    }
    assert.equal(fullPress, 6 * 4 * 6);
    assert.ok(lazyPress < fullPress * 0.5, `lazyCusp should cut peripheral iiii velocity/pressure passes by >50% (got ${lazyPress} vs ${fullPress})`);

    // Active FN slider pauses multi-cusp velocity+pressure solves while keeping dye alive
    env.events.drawsByTag.clear();
    f.step(1 / 60, { sliderActive: true });
    assert.equal(env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0, 0, 'sliderActive pauses unzoomed cusp pressure passes');
  } finally {
    env.restore();
  }
});

test('createFluidCuspGL dispose releases all GL programs, textures, and FBOs', () => {
  const env = createMockWebGL2();
  try {
    const gl = env.overlayCanvas.parentElement ? null : null;
    void gl;
    // Create directly through document mock canvas context
    const ctx = globalThis.document.createElement('canvas').getContext('webgl2');
    const fmt = { internal: ctx.RGBA16F, format: ctx.RGBA, type: ctx.HALF_FLOAT, filter: ctx.LINEAR };
    const cg = createFluidCuspGL(ctx, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, lutFmt: fmt });
    const d25i = buildFluidDomain(makeModel(parseSignature('25i')));
    cg.setDomain(d25i, { box: { cx: 0, cy: 0, hx: 0.96, hy: 0.96 } });
    assert.equal(cg.count(), 1);
    cg.dispose();
    assert.equal(cg.count(), 0);
    assert.equal(env.events.deletedPrograms, 16);
    assert.ok(env.events.deletedFbos >= 11);
    assert.ok(env.events.deletedTextures >= 11);
  } finally {
    env.restore();
  }
});

test('fluid.cuspCadence knob supports auto, half (round-robin <=1 cusp/frame), zoom (disc bypass / UHP zoom active), and off', () => {
  const def = knobDefs()['fluid.cuspCadence'];
  assert.ok(def, 'fluid.cuspCadence knob must be registered');
  assert.deepEqual(def.levels, ['auto', 'half', 'zoom', 'off']);
  assert.equal(def.def, 'auto');

  const env = createMockWebGL2();
  const cuspCountWrites = [];
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');
  const origU1i = gl.uniform1i;
  gl.uniform1i = (loc, v) => {
    if (loc && loc.name === 'uCuspCount') cuspCountWrites.push(v);
    origU1i(loc, v);
  };
  try {
    clearForcedKnobs();
    setKnob('fluid.cuspCadence', 'auto');
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);

    // 1. 'half' on prominent 23i (1 cusp): velocity+pressure steps every 2nd frame, dye every frame via semilag
    const m23i = makeModel(parseSignature('23i'));
    f.setDomain(buildFluidDomain(m23i), { preserve: false, burst: false });
    const discArgs = { W: 800, H: 800, dpr: 2, chart: 'disc', picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true };
    f.render(discArgs);
    setKnob('fluid.cuspCadence', 'half');
    let velFrames23i = 0, dyeFrames23i = 0;
    for (let i = 0; i < 6; i++) {
      env.events.drawsByTag.clear();
      f.step(1 / 60, { pressureIters: 6, dyeAdvect: 'semilag' });
      const pDraws = env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0;
      const dDraws = env.events.drawsByTag.get('CUSP_ADVECT_DYE_FS') || 0;
      assert.ok(pDraws === 0 || pDraws === 6, `23i half cadence must run 0 or 6 pressure draws/frame, got ${pDraws}`);
      if (pDraws > 0) velFrames23i++;
      if (dDraws > 0) dyeFrames23i++;
      assert.equal(env.events.drawsByTag.get('CUSP_MACCORMACK_DYE_FS') || 0, 0);
    }
    assert.equal(velFrames23i, 3, '23i half cadence steps velocity on exactly 3 of 6 frames');
    assert.equal(dyeFrames23i, 6, '23i half cadence steps semilag dye on all 6 frames');

    // 2. 'half' on multi-cusp iii (3 cusps): round-robin strictly steps AT MOST 1 cusp per frame (zero spikes!)
    const m3i = makeModel(parseSignature('iii'));
    f.setDomain(buildFluidDomain(m3i), { preserve: false, burst: false });
    f.render(discArgs);
    for (let i = 0; i < 6; i++) {
      env.events.drawsByTag.clear();
      f.step(1 / 60, { pressureIters: 6, dyeAdvect: 'semilag' });
      const pDraws = env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0;
      assert.ok(pDraws <= 6, `iii half cadence must step <= 1 cusp/frame (<=6 pressure draws), got ${pDraws}`);
      assert.equal(env.events.drawsByTag.get('CUSP_ADVECT_DYE_FS'), 3, 'all 3 visible cusps keep 60 Hz dye advection');
    }

    // 3. 'zoom' on standard disc views (23i & iii): bypasses cuspGL completely (0 cusp FBOs, uCuspCount=0)
    setKnob('fluid.cuspCadence', 'zoom');
    for (const sig of ['23i', 'iii']) {
      f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
      cuspCountWrites.length = 0;
      f.render(discArgs);
      assert.equal(cuspCountWrites[cuspCountWrites.length - 1], 0, `${sig} disc under zoom cadence must set uCuspCount=0`);
      env.events.drawsByTag.clear();
      f.step(1 / 60, { pressureIters: 6, dyeAdvect: 'semilag' });
      assert.equal(env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0, 0, `${sig} disc under zoom cadence must run 0 cusp pressure passes`);
      assert.equal(env.events.drawsByTag.get('CUSP_ADVECT_DYE_FS') || 0, 0, `${sig} disc under zoom cadence must run 0 cusp dye passes`);
    }

    // 4. 'zoom' on zoomed UHP 25i (exact user-25i-cusp-uhp view: cov60 >= 0.55 && maxS >= 3.2): activates cuspGL!
    const m25i = makeModel(parseSignature('25i'));
    m25i.st.view = mul(rot(1.6209946127), mul(tx(2.6315124494), rot(1.0365760769)));
    refresh(m25i);
    const d25i = buildFluidDomain(m25i);
    f.setDomain(d25i, { preserve: false, burst: false });
    const uhpZoomArgs = { W: 800, H: 600, dpr: 2, chart: 'uhp', picToDom: picToDomMatrix(m25i, d25i), dark: true };
    cuspCountWrites.length = 0;
    f.render(uhpZoomArgs);
    assert.equal(cuspCountWrites[cuspCountWrites.length - 1], 1, 'zoomed 25i UHP under zoom cadence must activate uCuspCount=1');
    env.events.drawsByTag.clear();
    f.step(1 / 60, { pressureIters: 6 });
    assert.equal(env.events.drawsByTag.get('CUSP_PRESSURE_FS'), 6, 'zoomed 25i UHP under zoom cadence must step cuspGL');

    // 5. 'off' bypasses cuspGL completely even on zoomed 25i UHP (0 cusp FBOs, uCuspCount=0)
    setKnob('fluid.cuspCadence', 'off');
    assert.equal(knob('fluid.cuspCadence'), 'off');
    cuspCountWrites.length = 0;
    f.render(uhpZoomArgs);
    assert.equal(cuspCountWrites[cuspCountWrites.length - 1], 0, 'off cadence must force uCuspCount=0 even on zoomed UHP');
    env.events.drawsByTag.clear();
    f.step(1 / 60, { pressureIters: 6 });
    assert.equal(env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0, 0);
    assert.equal(env.events.drawsByTag.get('CUSP_ADVECT_DYE_FS') || 0, 0);
  } finally {
    setKnob('fluid.cuspCadence', 'auto');
    clearForcedKnobs();
    env.restore();
  }
});

test('∞∞f (desktop) and 24∞ (iPad touch) stagger cusp solves round-robin for <=55 and <=46 FBO passes', () => {
  const env = createMockWebGL2();
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');
  const prevWin = globalThis.window;
  const origParam = gl.getParameter ? gl.getParameter.bind(gl) : () => 0;
  const origBindFb = gl.bindFramebuffer.bind(gl);
  const origDraw = gl.drawArrays.bind(gl);
  let curFbo = null;
  let fboDraws = 0;
  gl.bindFramebuffer = (t, fb) => { curFbo = fb; return origBindFb(t, fb); };
  gl.drawArrays = (...a) => { if (curFbo) fboDraws++; return origDraw(...a); };

  try {
    clearForcedKnobs();
    // 1. Desktop ∞∞f (2 cusps): round-robin steps at most 1 cusp velocity/pressure solve per frame while keeping <= 55 FBO passes
    globalThis.window = { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) };
    gl.getParameter = (p) => (p === 0x0D33 ? 8192 : origParam(p));
    const fDesk = createFluidGL(env.overlayCanvas);
    fDesk.setVisible(true);
    const mOOf = makeModel(parseSignature('∞∞f'));
    const dOOf = buildFluidDomain(mOOf);
    fDesk.setDomain(dOOf, { preserve: false, burst: false });
    const M0 = picToDomMatrix(mOOf, dOOf);
    for (let i = 0; i < 6; i++) {
      fDesk.render({ W: 1440, H: 900, dpr: 2, chart: 'disc', picToDom: M0, dark: true });
      fDesk.step(1 / 60, { gpuClass: 'desktop_high', tier: 0 });
    }
    const deskFbos = [];
    for (let i = 0; i < 6; i++) {
      fboDraws = 0;
      for (const pkt of starterSplats(dOOf, 2, { scale: 200 })) fDesk.queueSplat(pkt);
      fDesk.step(1 / 60, { gpuClass: 'desktop_high', tier: 0 });
      fDesk.render({ W: 1440, H: 900, dpr: 2, chart: 'disc', picToDom: M0, dark: true });
      deskFbos.push(fboDraws);
    }
    assert.ok(Math.max(...deskFbos) <= 55, `∞∞f desktop FBO passes must stay <= 55 (got ${deskFbos.join(',')})`);

    // 2. iPad touch 24∞ (1 cusp, tablet_high): staggered velocity/pressure keeps FBO passes <= 46
    globalThis.window = { innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) };
    const fIpad = createFluidGL(env.overlayCanvas);
    fIpad.setVisible(true);
    const m24i = makeModel(parseSignature('24∞'));
    const d24i = buildFluidDomain(m24i);
    fIpad.setDomain(d24i, { preserve: false, burst: false });
    const M24 = picToDomMatrix(m24i, d24i);
    for (let i = 0; i < 6; i++) {
      fIpad.render({ W: 1024, H: 1366, dpr: 2, chart: 'disc', zoom: 1.5, picToDom: M24, dark: true });
      fIpad.step(1 / 60, { gpuClass: 'tablet_high', tier: 0 });
    }
    const ipadFbos = [];
    for (let i = 0; i < 6; i++) {
      fboDraws = 0;
      for (const pkt of starterSplats(d24i, 2, { scale: 200 })) fIpad.queueSplat(pkt);
      fIpad.step(1 / 60, { gpuClass: 'tablet_high', tier: 0 });
      fIpad.render({ W: 1024, H: 1366, dpr: 2, chart: 'disc', zoom: 1.5, picToDom: M24, dark: true });
      ipadFbos.push(fboDraws);
    }
    assert.ok(Math.max(...ipadFbos) <= 46, `24∞ iPad FBO passes must stay <= 46 (got ${ipadFbos.join(',')})`);
    assert.ok(Math.min(...ipadFbos) < Math.max(...ipadFbos), `24∞ iPad staggers cusp solve (${ipadFbos.join(',')})`);
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    clearForcedKnobs();
    env.restore();
  }
});

test('CUSP_BAKE_COUPLE_FS uses uCoupleHi rather than hardcoded 1.25 / 0.20 early-outs, and TIP_INK clears the [0.60, 0.95] handoff band', () => {
  const fs = CUSP_SHADERS.CUSP_BAKE_COUPLE_FS;
  assert.match(fs, /uniform float uCoupleHi;/);
  assert.match(fs, /if \(y > uCoupleHi\)/);
  assert.match(fs, /if \(s > uCoupleHi\)/);
  assert.doesNotMatch(fs, /if \(y > 1\.25\)/);
  assert.doesNotMatch(fs, /if \(s > 0\.20\)/);

  assert.ok(TIP_INK[0] >= 0.95, `TIP_INK[0] (${TIP_INK[0]}) must stay >= 0.95 so tc cusped surfaces do not clip ink at the [0.60, 0.95] cusp handoff`);
  assert.ok(TIP_INK[1] <= 1.25 + 1e-9 && TIP_INK[1] > TIP_INK[0], `TIP_INK[1] (${TIP_INK[1]}) stays within CORE_S_MAX (1.25)`);

  // Verify veilMap/veilAt builds on tc-mode cusped domains and keeps ink opaque past s = 0.80 (inside [0.60, 0.95]).
  try {
    for (const [sig, tc] of [['23∞', 'c2.0.1'], ['24∞', 'c2.0.1'], ['33∞', 'c3.0.1'], ['22*∞', 'c2.0.1']]) {
      const m = makeModel(parseSignature(sig));
      tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
      const dom = buildFluidDomain(m);
      assert.ok(dom.tips && dom.tips.length > 0, `${sig} tc: domain has tips for cusp veil`);
      const vmap = veilMap(dom);
      assert.ok(vmap instanceof Uint8Array && vmap.length > 0, `${sig} tc: veilMap builds for cusped domain`);
      assert.ok(vmap.some((v) => v < 255), `${sig} tc: veilMap encodes cusp fade inside domain box`);
    }
    const synthetic = { tips: [[0, 1, 1]], cuffs: [] };
    assert.equal(veilAt(synthetic, [0, -Math.sinh(0.80), Math.cosh(0.80)]), 1, 'veilAt stays opaque at s=0.80 (past old 0.60 cutoff)');
    const mid = veilAt(synthetic, [0, -Math.sinh(1.10), Math.cosh(1.10)]);
    assert.ok(mid > 0 && mid < 1, `veilAt transitions smoothly inside [0.95, 1.25] (s=1.10 -> ${mid})`);
    assert.equal(veilAt(synthetic, [0, -Math.sinh(1.30), Math.cosh(1.30)]), 0, 'veilAt reaches zero past TIP_INK[1] (1.25)');
  } finally {
    tcClear();
  }
});

test('the veil of a copied piece has at every texel the byte that its formula gives there, though most of them are read off a table', () => {
  // (under a slider it is made anew for every picture. By the formula alone that took 4 to 5 ms on the Intel for a tube of two colours, and 2 to 3 so. Wed 30 Dec 2026)
  try {
    for (const [sig, tc] of [['ff', 'c2.1'], ['fx', 'c3.1'], ['oof', 'c2.0.1.0.0'], ['ff∞', 'c2.1.0'], ['*23∞', 'c2.1.1.1']]) {
      tcClear(); const m = makeModel(parseSignature(sig)); tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
      const res = 200, d = buildFluidDomain(m), map = veilMap(d, res), [cx, cy] = d.domCenter, [hx, hy] = d.domHalf; let off = 0, fades = 0;
      for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
        const x = cx + ((2 * (i + 0.5)) / res - 1) * hx, y = cy + ((2 * (j + 0.5)) / res - 1) * hy, r2 = x * x + y * y; if (r2 >= 0.9999) continue;
        const byte = Math.round(255 * veilAt(d, [(2 * x) / (1 - r2), (2 * y) / (1 - r2), (1 + r2) / (1 - r2)]));
        if (map[j * res + i] !== byte) off++; if (byte > 0 && byte < 255) fades++;
      }
      assert.ok(off === 0 && fades > 200, `${sig} ${tc}: ${off} texels have another, and ${fades} lie where the ink goes out`);
    }
  } finally { tcClear(); }
});

test('n-1216-095156: createFluidCuspGL stages non-blocking parallel compiles via KHR_parallel_shader_compile without LINK_STATUS waits', () => {
  const env = createMockWebGL2();
  const gl = globalThis.document.createElement('canvas').getContext('webgl2');
  let compileDone = false;
  let linkStatusCalls = 0;
  const origGetExt = gl.getExtension.bind(gl);
  const origGetParam = gl.getProgramParameter.bind(gl);
  gl.getExtension = (name) => (
    name === 'KHR_parallel_shader_compile'
      ? { COMPLETION_STATUS_KHR: 0x91B1 }
      : origGetExt(name)
  );
  gl.getProgramParameter = (p, pname) => {
    if (pname === 0x91B1) return compileDone;
    if (pname === gl.LINK_STATUS) linkStatusCalls++;
    return origGetParam(p, pname);
  };
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    // Warm base 2D H programs first on a non-cusped surface so we isolate the *642 -> 23i cusp switch
    f.setDomain(buildFluidDomain(makeModel(parseSignature('*642'))), { preserve: false, burst: false });
    const m23i = makeModel(parseSignature('23i'));
    const dom23i = buildFluidDomain(m23i);
    const linksBefore = linkStatusCalls;
    f.setDomain(dom23i, { preserve: false, burst: false });
    assert.equal(linkStatusCalls, linksBefore, 'switching *642 -> 23i performs 0 synchronous LINK_STATUS waits when KHR_parallel_shader_compile is available');

    const drawsBeforeWait = env.events.drawsByTag.get('CUSP_BAKE_COUPLE_FS') || 0;
    f.step(1 / 60);
    f.render({ W: 800, H: 800, dpr: 2, chart: 'disc', picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true });
    assert.equal(linkStatusCalls, linksBefore, 'waiting frames do not query LINK_STATUS while COMPLETION_STATUS_KHR is false');
    assert.equal(env.events.drawsByTag.get('CUSP_BAKE_COUPLE_FS') || 0, drawsBeforeWait, 'couple LUT bake waits until cusp programs finish compiling');

    // Once parallel compilation finishes, pollReady/step completes linking across frames and bakes couple LUTs cleanly
    compileDone = true;
    for (let i = 0; i < 4; i++) {
      f.step(1 / 60);
      f.render({ W: 800, H: 800, dpr: 2, chart: 'disc', picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true });
    }
    assert.ok((env.events.drawsByTag.get('CUSP_BAKE_COUPLE_FS') || 0) >= drawsBeforeWait + 2, 'bakes couple LUTs once parallel programs finish');
    assert.ok((env.events.drawsByTag.get('CUSP_PRESSURE_FS') || 0) > 0, 'cusp pressure solve begins once ready');
  } finally {
    env.restore();
  }
});
