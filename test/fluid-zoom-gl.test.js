// fluid-zoom-gl.test.js — unit & mock-WebGL2 tests for the nested multi-scale Euclidean wallpaper zoom solver.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { computeViewportPptGrid } from '../src/fluid-quality.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import { setFlags, resetFlags } from '../src/flags.js';
import { ZOOM_SHADERS, ZOOM_SPLAT_SHADERS, snapSpan, snapZoomWindow, createFluidZoomGL } from '../src/fluid-zoom-gl.js';
import { createMockGl, mountCanvas, checkBalanced as _checkBalanced } from './_gl-mock.js';
import { deviceView } from '../src/device-profile.js';
const checkBalanced = (src, name) => _checkBalanced(src, name, assert);

test('ZOOM_SHADERS are valid GLSL ES 3.00 with balanced delimiters and zero WebGL1 tokens', () => {
  const entries = Object.entries(ZOOM_SHADERS).filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 10);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('precision highp int;'), `${name}: missing precision highp int`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('uniform sampler2D uChildDye;'));
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('uniform vec4 uChildRect;'));
});

test('snapZoomWindow quantizes span with hysteresis and produces exact integer texel pan shifts', () => {
  const simRes = 256;
  const w0 = snapZoomWindow(0.3, -0.2, 1.65, simRes, 0);
  assert.ok(w0.span >= 1.65 && w0.span <= 2.1, `snapped span ${w0.span} hugs wantSpan=1.65`);
  // Small zoom jitter within hysteresis band preserves exact span (zero octave thrashing)
  const wJitter = snapZoomWindow(0.3, -0.2, w0.span * 0.80, simRes, w0.span);
  assert.equal(wJitter.span, w0.span);
  // Panning shifts origin by exact integer multiples of simDx
  const wPan = snapZoomWindow(0.3 + 7.2 * w0.simDx, -0.2 - 3.8 * w0.simDx, w0.span * 0.82, simRes, w0.span);
  assert.equal(wPan.span, w0.span);
  const dxTex = (wPan.originX - w0.originX) / w0.simDx;
  const dyTex = (wPan.originY - w0.originY) / w0.simDx;
  assert.ok(Math.abs(dxTex - Math.round(dxTex)) < 1e-9, `exact integer X shift, got ${dxTex}`);
  assert.ok(Math.abs(dyTex - Math.round(dyTex)) < 1e-9, `exact integer Y shift, got ${dyTex}`);
  // Zooming much closer steps down cleanly to a finer span
  const wDeep = snapZoomWindow(0.3, -0.2, w0.span * 0.50, simRes, w0.span);
  assert.ok(wDeep.span < w0.span * 0.8, `deep zoom steps down span (${wDeep.span} < ${w0.span})`);
});

function createMockWebGL2() {
  const { gl, events } = createMockGl({
    shaders: [ZOOM_SHADERS, ZOOM_SPLAT_SHADERS, FLUID_SHADERS], uniforms: 'program',
    without: ['TEXTURE_CUBE_MAP', 'TEXTURE_CUBE_MAP_POSITIVE_X', 'TEXTURE_WRAP_R', 'ONE_MINUS_SRC_ALPHA', 'uniform1iv'],
  });
  return { gl, events, ...mountCanvas(gl) };
}

test('createFluidGL lazily activates nested zoom solver on zoomed 3*3 wallpaper and steps cleanly', () => {
  const env = createMockWebGL2();
  try {
    setFlags({ 'fluid.bloom': false });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const d33 = buildFluidDomain(makeModel(parseSignature('3*3')));
    f.setDomain(d33, { preserve: false, burst: false });
    // (the ink's folding, which a piece that turns under a hand takes, is one of the first programs since Wed 23 Dec 2026; the one that mended the ink is none since Thu 31 Dec)
    assert.equal(env.events.programsCompiled, 22, '1x wallpaper compiles 0 zoom shaders (remapP precompiled)');
    assert.equal(f.stats().zoomActive, false);

    // 1x render keeps zoom solver inactive and uncompiled
    const idVi = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 1, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(env.events.programsCompiled, 22);
    assert.equal(f.stats().zoomActive, false);

    // Zoomed 4.5x render on 3*3 lazily compiles the 9 nested child programs (remapP already precompiled)
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(env.events.programsCompiled, 31, 'zoomed wallpaper lazily compiles 9 zoom programs');
    assert.equal(f.stats().zoomActive, true);
    assert.ok(f.stats().zoomSpan > 0 && f.stats().zoomSpan < 2.2, `child span ${f.stats().zoomSpan} tightly frames 4.5x view`);

    // Stepping advances the nested PDE child solver (vorticity cascade + pressure + dye)
    env.events.drawsByTag.clear();
    assert.equal(f.step(1 / 60), true);
    assert.equal(env.events.drawsByTag.get('ZOOM_VORTICITY_CASCADE_FS'), 1);
    assert.equal(env.events.drawsByTag.get('ZOOM_PRESSURE_FS'), 8);
    assert.deepEqual(['ZOOM_ADVECT_DYE_FS', 'ZOOM_MACCORMACK_DYE_FS'].map((tag) => env.events.drawsByTag.get(tag) || 0), [1, 0], 'its ink goes in one pass');

    // Zooming back out to 1x fades out the nested child solver smoothly (dwell + crossfade) without popping
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 1.0, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().zoomActive, true, 'dwell + smooth crossfade keeps child active initially');
    for (let i = 0; i < 160 && f.stats().zoomActive; i++) {
      assert.equal(f.step(1 / 60), true);
      assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 1.0, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    }
    assert.equal(f.stats().zoomActive, false, 'nested child solver finishes fading out smoothly');

    // Direct dispose releases all 9 programs and 9 FBOs/textures
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    env.events.deletedPrograms = 0;
    env.events.deletedFbos = 0;
    env.events.deletedTextures = 0;
    zg.dispose();
    assert.equal(env.events.deletedPrograms, 9);
    assert.equal(env.events.deletedFbos, 9);
    assert.equal(env.events.deletedTextures, 9);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('fluid-zoom-gl defers zoomGL activation while zooming:true and supports non-blocking KHR_parallel_shader_compile', () => {
  const env = createMockWebGL2();
  try {
    let compileDone = false;
    const origGetExt = env.gl.getExtension.bind(env.gl);
    const origGetProgParam = env.gl.getProgramParameter.bind(env.gl);
    env.gl.getExtension = (name) => {
      if (name === 'KHR_parallel_shader_compile') return { COMPLETION_STATUS_KHR: 0x91B1 };
      return origGetExt(name);
    };
    env.gl.getProgramParameter = (prog, pname) => {
      if (pname === 0x91B1) return compileDone;
      return origGetProgParam(prog, pname);
    };

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const d33 = buildFluidDomain(makeModel(parseSignature('3*3')));
    f.setDomain(d33, { preserve: false, burst: false });
    const idVi = [1, 0, 0, 0, 1, 0, 0, 0, 1];

    // Active pinch-zoom kicks off background compile via KHR_parallel_shader_compile while holding DYE_RES & zoomActive steady
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, zooming: true, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().dyeRes, 512, 'zooming: true holds dyeRes steady during pinch');
    assert.equal(f.stats().zoomActive, false, 'zooming: true defers zoomGL activation');

    // Settle frame while shaders are still compiling in background: remains non-blocking and inactive
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, zooming: false, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().dyeRes, 1024, 'settled zoom upgrades dyeRes to 1024');
    assert.equal(f.stats().zoomActive, false, 'still non-blocking while COMPLETION_STATUS_KHR is false');

    // Once background shader compile completes, next frame activates zoomGL cleanly
    compileDone = true;
    assert.equal(f.render({ W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, zooming: false, picToDom: { kind: 'E', Vi: idVi }, dark: true }), true);
    assert.equal(f.stats().zoomActive, true, 'zoomGL activates seamlessly once COMPLETION_STATUS_KHR is true');
  } finally {
    env.restore();
  }
});

test('fluid-zoom-gl ramps blendAlpha smoothly with tau=0.28s, scales curl by smoothstep, and decays cleanly on zoom-out', () => {
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const d42 = buildFluidDomain(makeModel(parseSignature('4*2')));
    const tex = { attach: (u) => u };

    // Cold init starts blendAlpha at 0 (zero pop) and reports init transition
    assert.equal(zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 1.4, zoom: 4.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.equal(zg.isActive(), true);
    assert.equal(zg.blendWeight(), 0, 'cold init starts blendAlpha at 0');
    assert.deepEqual(zg.didTransition(), { kind: 'init', prevSpan: 0, newSpan: zg.rect().span, abrupt: false });
    assert.equal(zg.didTransition(), null, 'didTransition consumes once');

    // Stepping advances blendAlpha toward targetBlend with tau=0.28s and scales curl by smoothstep
    const dt = 1 / 60;
    const k = 1 - Math.exp(-dt / 0.28);
    assert.equal(zg.step({ dt, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, curlStrength: 28 }), true);
    const b1 = zg.blendWeight();
    assert.ok(Math.abs(b1 - k) < 1e-6, `step 1 blendAlpha=${b1} matches exp ramp ${k}`);
    const u1 = env.events.uniformsByTag.get('ZOOM_VORTICITY_CASCADE_FS');
    const s1 = b1 * b1 * (3 - 2 * b1);
    assert.ok(Math.abs(u1.uCascadeAmp - 0.28 * s1) < 1e-5, 'cascadeAmp scaled by unified viscosity & smoothstep(blendAlpha)');
    assert.ok(Math.abs(u1.uCurlStrength - 28 * s1) < 1e-4, 'curlStrength scaled proportionally by smoothstep(blendAlpha) without 2.2x jump');

    // Jets curl=6 keeps uCascadeAmp === 0 and scales curl proportionally with viscosity
    assert.equal(zg.step({ dt, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, curlStrength: 6, viscosity: 0.5 }), true);
    const uJets = env.events.uniformsByTag.get('ZOOM_VORTICITY_CASCADE_FS');
    assert.equal(uJets.uCascadeAmp, 0, 'Jets child curl=6 runs without synthetic curl-noise cascade');
    assert.ok(uJets.uCurlStrength > 0 && uJets.uCurlStrength <= 6.0001);
    const smoothMid = uJets.uVelSmooth;
    assert.equal(zg.step({ dt, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, curlStrength: 6, viscosity: 1.0 }), true);
    assert.ok(env.events.uniformsByTag.get('ZOOM_VORTICITY_CASCADE_FS').uVelSmooth > smoothMid);

    // Advance ~1.4s -> approaches 1.0 smoothly
    for (let i = 0; i < 84; i++) {
      assert.equal(zg.step({ dt, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, curlStrength: 28 }), true);
    }
    assert.ok(zg.blendWeight() > 0.99, `blendAlpha ramps near 1.0, got ${zg.blendWeight()}`);

    // Zooming out (gain < 1.12) keeps active while blendAlpha >= 0.005 and ramps toward 0
    assert.equal(zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 8.0, zoom: 1.0, dt: 0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.equal(zg.isActive(), true, 'stays active while ramping out');
    const bBeforeDecay = zg.blendWeight();
    assert.equal(zg.step({ dt, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.ok(zg.blendWeight() < bBeforeDecay && zg.blendWeight() > 0.5, 'smoothly decays rather than snapping off in 1 frame');

    // Decay until below 0.005 -> deactivates cleanly
    let steps = 0;
    while (zg.isActive() && steps < 400) {
      zg.step({ dt, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 });
      steps++;
    }
    assert.equal(zg.isActive(), false, 'deactivates once blendAlpha < 0.005');
    assert.equal(zg.blendWeight(), 0);
    assert.ok(steps > 60 && steps < 200, `decay took ${steps} frames (~1.5s at tau=0.28s)`);

    // Re-activate and verify invalidate() snaps blendAlpha cleanly to 0
    assert.equal(zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 1.4, zoom: 4.0, dt: 0.1, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.ok(zg.blendWeight() > 0.2);
    zg.invalidate();
    assert.equal(zg.isActive(), false);
    assert.equal(zg.blendWeight(), 0);
    zg.dispose();
  } finally {
    env.restore();
  }
});

test('fluid-zoom-gl preserves blendAlpha and seeds from previous child on half-octave transitions', () => {
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const d42 = buildFluidDomain(makeModel(parseSignature('4*2')));
    const tex = { attach: (u) => u };

    assert.equal(zg.syncWindow(d42, { camX: 0.1, camY: -0.2, wantSpan: 2.0, zoom: 3.0, dt: 0.8, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.deepEqual(zg.didTransition().kind, 'init');
    const prevRect = zg.rect();
    const prevBlend = zg.blendWeight();
    assert.ok(prevBlend > 0.9);

    // Pan slightly (same span) -> no transition
    assert.equal(zg.syncWindow(d42, { camX: 0.14, camY: -0.18, wantSpan: 2.0, zoom: 3.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.equal(zg.didTransition(), null);
    const beforeOctaveRect = zg.rect();

    // Zoom deeper -> half-octave switch keeps blendAlpha continuous and passes prevChild uniforms to shiftInitP
    assert.equal(zg.syncWindow(d42, { camX: 0.14, camY: -0.18, wantSpan: 0.9, zoom: 6.5, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.ok(zg.rect().span < beforeOctaveRect.span * 0.8, 'switched to finer octave span');
    assert.ok(Math.abs(zg.blendWeight() - prevBlend) < 1e-6, 'blendAlpha preserved across octave step (no pop)');
    const tr = zg.didTransition();
    assert.deepEqual(tr, { kind: 'octave', prevSpan: beforeOctaveRect.span, newSpan: zg.rect().span, abrupt: false });

    const shiftUniforms = env.events.uniformsByTag.get('ZOOM_SHIFT_INIT_FS');
    assert.equal(shiftUniforms.uHasPrevChild, 1);
    assert.deepEqual(shiftUniforms.uPrevOrigin, [beforeOctaveRect.originX, beforeOctaveRect.originY]);
    assert.equal(shiftUniforms.uPrevSpan, beforeOctaveRect.span);
    assert.equal(shiftUniforms.uPrevTex, 2);

    zg.dispose();
  } finally {
    env.restore();
  }
});

// (Its own ink stood still while it was shut: opened over that it showed what had been there seconds ago, a fifth of it still after ten pictures. On an iPad a second zoom has had a window again since Thu 31 Dec 2026)
test('a window of the plane that opens again begins with the piece\'s ink, and one that is laid anew where a zoom rests reads its own by the sharper of its two readings', () => {
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR }, zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt }), d42 = buildFluidDomain(makeModel(parseSignature('4*2'))), tex = { attach: (u) => u };
    const from = () => { const { uForceInit, uHasPrevChild, uShiftTexels } = env.events.uniformsByTag.get('ZOOM_SHIFT_INIT_FS'); return [uForceInit, uHasPrevChild, ...uShiftTexels]; };
    const sync = (wantSpan, zoom, more = {}) => zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan, zoom, dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, ...more }), shut = () => { sync(8, 1, { forceFadeOut: true }); while (zg.isActive()) zg.step({ dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }); };
    sync(1.4, 4); assert.deepEqual(from(), [1, 0, 0, 0], 'the first time: the piece\'s');
    sync(0.8, 6); assert.deepEqual(from(), [1, 1, 0, 0], 'another square, while it is open: its own, at the size that it had');
    shut(); sync(0.8, 6); assert.deepEqual(from(), [1, 0, 0, 0], 'opened again with the square that it had last: the piece\'s');
    shut(); sync(0.5, 8); assert.deepEqual(from(), [1, 0, 0, 0], 'and with another');
    // (a square of 0.84 is held down to a wish of 0.52)
    sync(0.8, 6); shut(); sync(0.55, 8); assert.deepEqual([from()[1], zg.rect().span], [0, snapSpan(0.55)], 'and as large as one that opens there for the first time, not as the last one was');
    // (and one that is not half as fine again as the piece's ink waits until the last has been gone for half a second)
    while (sync(8, 1, { forceFadeOut: true })); let waited = 0; while (waited < 99 && !sync((4 * zg.dyeRes) / 1024 / 1.42, 2)) waited++; assert.ok(waited > 9 && waited < 40, `it comes after ${waited} pictures`);
    // (a window of 0.71 is held down to a wish of 0.44, and at the rest it is as fine as that asks)
    sync(0.7, 7); const held = zg.rect().span, view = { zoom: 8, W: 1200, H: 800 }; for (let i = 0; i < 12; i++) sync(0.5, 8, { view });
    assert.equal(zg.rect().span, held); sync(0.5, 8, { view }); assert.ok(zg.rect().span < 0.8 * held, `${zg.rect().span} for ${held}`); assert.deepEqual(from(), [1, 2, 0, 0], 'at the rest: its own, read sharply');
    zg.dispose();
  } finally { env.restore(); }
});

test('fluid-zoom-gl supports Friezes (22i) and Rosettes (. / *3.) including 1x viewport-fitted dot', () => {
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const tex = { attach: (u) => u };

    // 1. Rosette `.` (1.) activates even at zoom=1.0 because ROSETTE_CELL=6.4 > viewport span -> gain >= 1.12
    const dDot = buildFluidDomain(makeModel(parseSignature('.')));
    assert.equal(zg.syncWindow(dDot, { camX: 3.2, camY: 3.2, wantSpan: 4.5, zoom: 1.0, dt: 0.5, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.equal(zg.isActive(), true);
    assert.equal(zg.step({ dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    const uDot = env.events.uniformsByTag.get('ZOOM_VORTICITY_CASCADE_FS');
    assert.equal(uDot.uDomainType, 2);
    assert.equal(uDot.uSymCount, 1);
    assert.deepEqual(uDot.uDomCenter, [0.5, 0.5]);
    assert.ok(Math.abs(uDot.uRosette[0] - 0.5 * dDot.rosette.rim) < 1e-6);
    assert.ok(Math.abs(uDot.uRosette[1] - 0.5 * dDot.rosette.fade) < 1e-6);

    // 2. Dihedral rosette `*3.` keeps off-mirror domCenter for symmetry folding
    const dStar3Dot = buildFluidDomain(makeModel(parseSignature('*3.')));
    assert.equal(zg.syncWindow(dStar3Dot, { camX: 3.2, camY: 3.2, wantSpan: 4.5, zoom: 1.0, dt: 0.5, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.equal(zg.step({ dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    const uStar3 = env.events.uniformsByTag.get('ZOOM_VORTICITY_CASCADE_FS');
    assert.equal(uStar3.uDomainType, 2);
    assert.equal(uStar3.uSymCount, 6);
    assert.ok(Math.hypot(uStar3.uDomCenter[0] - 0.5, uStar3.uDomCenter[1] - 0.5) > 0.1);

    // 3. Frieze `22i` activates when zoomed / gain >= 1.12 and binds uDomainType=1
    const d22i = buildFluidDomain(makeModel(parseSignature('22i')));
    assert.equal(zg.syncWindow(d22i, { camX: 0, camY: 0, wantSpan: 1.6, zoom: 3.0, dt: 0.5, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    assert.equal(zg.step({ dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), true);
    const u22i = env.events.uniformsByTag.get('ZOOM_VORTICITY_CASCADE_FS');
    assert.equal(u22i.uDomainType, 1);
    assert.equal(u22i.uSymCount, 2);
    assert.deepEqual(u22i.uRosette, [0, 0]);

    // 4. Wallpaper `4*2` at 1x with gain < 1.12 stays inactive
    zg.invalidate();
    const d42 = buildFluidDomain(makeModel(parseSignature('4*2')));
    assert.equal(zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 5.0, zoom: 1.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024 }), false);
    assert.equal(zg.isActive(), false);

    zg.dispose();
  } finally {
    env.restore();
  }
});

test('the ring keeps every frieze period under the same grid through turns and zooms', () => {
  const env = createMockWebGL2();
  env.gl.scissor = () => {};
  try {
    setFlags({ 'fluid.bloom': false });
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    f.setVisible(true);
    const size = { W: 1705, H: 1082, dpr: 2 };
    for (const sig of [...EUCLID_FRIEZES, '*22i + TC']) {
      const tc = sig.endsWith('TC'), m = makeModel(parseSignature(tc ? '*22i' : sig));
      if (tc) tcSet({ ...tcParse('p3.021.102.012_t2.0.0.1'), sig: tcSigOf(m) });
      const domain = buildFluidDomain(m);
      assert.equal(domain.e1[0], tc ? 6 : 2, sig);
      f.setDomain(domain, { preserve: false, burst: false });
      for (const [zoom, offset] of [[tc ? 1.037 : 1.5, -0.2508167], [2.4, 4.25]]) {
        const Vi = [1, 0, offset, 0, 1, 0, 0, 0, 1];
        const frame = { ...size, chart: 'ring', zoom, picToDom: { kind: 'E', Vi }, dark: true };
        for (let i = 0; i < 8; i++) { f.step(1 / 60); f.render(frame); }
        const u = env.events.uniformsByTag.get('DISPLAY_E_FS');
        const [originX, originY, invSpan, blend] = u.uChildRect, span = 1 / invSpan;
        assert.ok(blend > 0 && span * 0.85 > Math.max(domain.e1[0], 2 * domain.stripHalf), sig);
        assert.equal(originX, -span / 2, sig);
        assert.equal(originY, -span / 2, sig);
        if (tc) assert.equal(span, 8, 'the 12-copy view uses the window measured by the GPU check');
        const ec = { active: true, originX, originY, span, dyeRes: u.uChildDyeRes, blendWeight: 1 };
        const opts = { ...size, zoom, Vi, subtype: 'frieze', dyeRes: u.uDyeRes, gridSize: 9 };
        const plain = computeViewportPptGrid(domain, 'ring', opts);
        const fine = computeViewportPptGrid(domain, 'ring', { ...opts, euclidChild: ec });
        const gain = fine.centerPpt / plain.centerPpt;
        assert.ok(gain < 1 && fine.samples.length > 4, sig);
        assert.ok(fine.samples.every(({ ppt }, i) => Math.abs(ppt / plain.samples[i].ppt - gain) < 1e-6),
          sig + ' every visible location receives the same improvement at its radius');
      }
    }
  } finally {
    tcClear();
    resetFlags();
    env.restore();
  }
});

test('fluid-zoom-gl supports staggered warmup, C2 quintic detailWeight/lock, and direct applySplatBatch', () => {
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, staggered: true });
    assert.equal(zg.isReady(), false);
    assert.equal(env.events.programsCompiled, 0);
    for (let i = 0; i < 20 && !zg.isReady(); i++) zg.warmStep(2);
    assert.equal(zg.pollReady(), true);

    const d42 = buildFluidDomain(makeModel(parseSignature('4*2')));
    const tex = { attach: (u) => u };
    assert.equal(zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 1.5, zoom: 3.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512, dt: 0.016 }), true);
    assert.ok(zg.detailWeight() >= 0 && zg.detailWeight() < 0.05);

    zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 1.5, zoom: 3.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512, dt: 0.1 });
    zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 1.5, zoom: 3.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512, dt: 0.1 });
    assert.ok(zg.detailWeight() > 0.25);

    assert.equal(zg.applySplatBatch([
      { kind: 'E', uv: [0.5, 0.5], v: [2, 1], color: [0.9, 0.3, 0.2], radius: 0.05, alphaGain: 1.3 },
    ]), true);
    assert.ok(env.events.uniformsByTag.get('ZOOM_SPLAT_DYE_FS'));
    assert.equal(zg.step({ dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512 }), true);
    assert.ok(env.events.uniformsByTag.get('ZOOM_VORTICITY_CASCADE_FS').uVelLock >= 0);

    zg.dispose();
  } finally {
    env.restore();
  }
});

test('snapZoomWindow 1/4-octave steps, phone 1024 dyeRes, and dwell+hysteresis guard prevent zoom thrash', () => {
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zgPhone = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dev: deviceView({ isPhone: true }) });
    assert.equal(zgPhone.dyeRes, 1024, 'phone child zoom solver upgrades default DYE_RES from 512 to 1024');
    assert.equal(zgPhone.simRes, 128);

    // 1/4-octave snap quantization yields finer span match (~<= 1.19x vs 1.26x)
    const snapped = snapZoomWindow(0, 0, 1.05, 128, null);
    assert.ok(snapped.span > 1.0 && snapped.span <= 1.25, `1/4-octave span=${snapped.span}`);

    const d3s3 = buildFluidDomain(makeModel(parseSignature('3*3')));
    const tex = { attach: (u) => u };
    assert.equal(zgPhone.syncWindow(d3s3, { camX: 0, camY: 0, wantSpan: 4.3, zoom: 3.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 384, dt: 1 / 60 }), true);
    assert.equal(zgPhone.didTransition()?.kind, 'init');

    // Jitter near boundary within dwell window must keep active with 0 transitions
    let thrashCount = 0;
    for (let i = 0; i < 10; i++) {
      const span = i % 2 === 0 ? 4.5 : 4.2;
      assert.equal(zgPhone.syncWindow(d3s3, { camX: 0, camY: 0, wantSpan: span, zoom: 1.02, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 384, dt: 1 / 60 }), true);
      if (zgPhone.didTransition()) thrashCount++;
      zgPhone.step({ dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 384 });
    }
    assert.equal(thrashCount, 0, 'dwell + gain hysteresis hold child window steady without thrashing');
    assert.equal(zgPhone.isActive(), true);

    zgPhone.dispose();
  } finally {
    env.restore();
  }
});

// His note of Tue 8 Dec 2026: "when I uncheck the checkbox it uses a single scale, and when I zoom in, instead of
// adding more turbulence, I just get nice flowing lines" (fluid-quality.js, ONE_SCALE).
test('one scale: with multiscale off the window takes the parent\'s flow at every step and runs none of its own', async () => {
  const { ONE_SCALE } = await import('../src/fluid-quality.js');
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const d42 = buildFluidDomain(makeModel(parseSignature('4*2')));
    const vel = { attach: (u) => u, w: 160, h: 160 }, dye = { attach: (u) => u, w: 1024, h: 1024 };
    const dt = 1 / 60, FLOW = ['ZOOM_CURL_FS', 'ZOOM_VORTICITY_CASCADE_FS', 'ZOOM_DIV_FS', 'ZOOM_PRESSURE_FS', 'ZOOM_GRAD_SUB_FS', 'ZOOM_ADVECT_VEL_FS'];
    const draws = () => Object.fromEntries(env.events.drawsByTag);
    const since = (a, b, tag) => (b[tag] || 0) - (a[tag] || 0);
    const args = { dt, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, curlStrength: 6, viscosity: 0.5 };

    assert.equal(zg.isMultiscale(), true, 'a window makes eddies of its own until it is told not to');
    assert.equal(zg.syncWindow(d42, { camX: 0, camY: 0, wantSpan: 1.4, zoom: 4.0, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 }), true);

    // as it always ran: every pass of its own flow, the ink drawn to the parent's as hard as ever, the parent's ink read sharpened
    let a = draws();
    assert.equal(zg.step(args), true);
    let b = draws();
    for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale runs ${tag}`);
    assert.equal(since(a, b, 'ZOOM_SHIFT_INIT_FS'), 0, 'and reads nothing afresh from the parent');
    assert.equal(since(a, b, 'ZOOM_MACCORMACK_DYE_FS'), 1);
    assert.equal(env.events.uniformsByTag.get('ZOOM_MACCORMACK_DYE_FS').uAnchorRate, 0.85);
    assert.equal(env.events.uniformsByTag.get('ZOOM_MACCORMACK_DYE_FS').uParentCrisp, 0.45);

    // one scale: one pass reads the parent's flow (its mean over one of the parent's cells), and nothing of the window's own flow runs
    zg.setTuning({ multiscale: false });
    assert.equal(zg.isMultiscale(), false);
    a = draws();
    assert.equal(zg.step(args), true);
    b = draws();
    for (const tag of FLOW) assert.equal(since(a, b, tag), 0, `one scale does not run ${tag}`);
    assert.equal(since(a, b, 'ZOOM_SHIFT_INIT_FS'), 1, 'the flow is read from the parent once a step');
    const init = env.events.uniformsByTag.get('ZOOM_SHIFT_INIT_FS');
    assert.equal(init.uIsVel, 1);
    assert.equal(init.uForceInit, 1);
    assert.equal(init.uCascadeAmp, 0, 'no noise is laid on it');
    assert.ok(Math.abs(init.uVelBox - ONE_SCALE.velBox / 160) < 1e-12, `the mean over one parent cell (uVelBox ${init.uVelBox})`);
    assert.equal(since(a, b, 'ZOOM_ADVECT_DYE_FS'), 1, 'the ink is carried as before');
    assert.equal(since(a, b, 'ZOOM_MACCORMACK_DYE_FS'), 1);
    const mc = env.events.uniformsByTag.get('ZOOM_MACCORMACK_DYE_FS');
    assert.equal(mc.uAnchorRate, ONE_SCALE.anchorRate, 'drawn to the parent\'s more gently');
    assert.equal(mc.uParentCrisp, ONE_SCALE.parentCrisp, 'and the parent\'s ink is read smooth');
    assert.ok(ONE_SCALE.anchorRate < 0.85 && ONE_SCALE.parentCrisp < 0.45);

    // a push goes to the parent alone; the ink is still laid in the window, as fine as its grid
    a = draws();
    assert.equal(zg.applySplatBatch([{ kind: 'E', uv: [0.5, 0.5], v: [3, 0], color: [0.3, 0.8, 0.9], radius: 0.1 }]), true);
    b = draws();
    assert.equal(since(a, b, 'ZOOM_SPLAT_VEL_FS'), 0, 'one scale: no push into the window');
    assert.equal(since(a, b, 'ZOOM_SPLAT_DYE_FS'), 1, 'the ink is laid there');

    // a window brought in from the parent while at one scale reads its ink smooth, and its flow as the mean
    assert.equal(zg.syncWindow(d42, { camX: 0.9, camY: 0, wantSpan: 0.35, zoom: 8.0, dt, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 }), true);
    assert.equal(env.events.uniformsByTag.get('ZOOM_SHIFT_INIT_FS').uParentCrisp, ONE_SCALE.parentCrisp);

    // and back: everything of its own runs again
    zg.setTuning({ multiscale: true });
    a = draws();
    assert.equal(zg.step(args), true);
    b = draws();
    for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale again runs ${tag}`);
    assert.equal(since(a, b, 'ZOOM_SHIFT_INIT_FS'), 0);
    assert.equal(env.events.uniformsByTag.get('ZOOM_MACCORMACK_DYE_FS').uAnchorRate, 0.85);
    a = draws();
    zg.applySplatBatch([{ kind: 'E', uv: [0.5, 0.5], v: [3, 0], color: [0.3, 0.8, 0.9], radius: 0.1 }]);
    assert.equal(since(a, draws(), 'ZOOM_SPLAT_VEL_FS'), 1, 'and a push goes into the window again');
    zg.dispose();
  } finally {
    env.restore();
  }
});

test('one scale: the fluid hands the choice to its window, and a tuning that does not speak of it leaves it', () => {
  const env = createMockWebGL2();
  try {
    setFlags({ 'fluid.bloom': false });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('3*3'))), { preserve: false, burst: false });
    const idVi = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const view = { W: 1200, H: 900, dpr: 2, chart: 'disc', zoom: 4.5, picToDom: { kind: 'E', Vi: idVi }, dark: true };
    assert.equal(f.stats().multiscale, true, 'a fluid is multiscale until it is told not to be');
    assert.equal(f.setTuning({ velFade: 0.992, dyeFade: 0.9955, curl: 6, viscosity: 0.5, multiscale: false }).multiscale, false);
    assert.equal(f.setTuning({ viscosity: 0.3 }).multiscale, false, 'a tuning that names only the viscosity leaves the choice');
    assert.equal(f.stats().multiscale, false);

    // the window is made after the choice: it is told at its birth
    assert.equal(f.render(view), true);
    assert.equal(f.stats().zoomActive, true);
    env.events.drawsByTag.clear();
    assert.equal(f.step(1 / 60), true);
    assert.equal(env.events.drawsByTag.get('ZOOM_VORTICITY_CASCADE_FS') || 0, 0, 'one scale: the window runs no flow of its own');
    assert.equal(env.events.drawsByTag.get('ZOOM_PRESSURE_FS') || 0, 0);
    assert.equal(env.events.drawsByTag.get('ZOOM_SHIFT_INIT_FS'), 1, 'it reads the parent\'s');
    assert.equal(env.events.drawsByTag.get('ZOOM_ADVECT_DYE_FS'), 1, 'and carries its own ink');
    assert.ok(env.events.uniformsByTag.get('ZOOM_SHIFT_INIT_FS').uVelBox > 0, 'as the mean over a parent cell: the parent says how many cells it has');

    // told while it runs. (The window is made anew, by the next picture: since Wed 23 Dec 2026 one made at one scale has none of
    // the six programs of a flow of its own, which drew nothing and were linked in the first second of every visit)
    assert.equal(f.setTuning({ velFade: 0.992, dyeFade: 0.9955, curl: 6, viscosity: 0.5, multiscale: true }).multiscale, true);
    assert.equal(f.render(view), true);
    env.events.drawsByTag.clear();
    assert.equal(f.step(1 / 60), true);
    assert.equal(env.events.drawsByTag.get('ZOOM_VORTICITY_CASCADE_FS'), 1, 'multiscale: its own flow again');
    assert.equal(env.events.drawsByTag.get('ZOOM_PRESSURE_FS'), 8);

    // put back to how a fluid is made: multiscale (the page tells it otherwise, and opens at one scale)
    f.setTuning({ multiscale: false });
    assert.equal(f.setTuning().multiscale, true, 'called with nothing, the fluid is as it was made');
  } finally {
    resetFlags();
    env.restore();
  }
});

test('createFluidZoomGL suppress holds window steady during fast Riemann motion and resumes at rest', () => {
  const env = createMockWebGL2();
  try {
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const zg = createFluidZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const d632 = buildFluidDomain(makeModel(parseSignature('632')));
    const vel = { attach: (u) => u, w: 256, h: 256 }, dye = { attach: (u) => u, w: 1024, h: 1024 };
    assert.equal(zg.syncWindow(d632, { camX: -5.5, camY: -12.5, wantSpan: 2.5, zoom: 1.8, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 }), true);
    const rect0 = zg.rect();

    env.events.drawsByTag.clear();
    assert.equal(zg.syncWindow(d632, { camX: -8.0, camY: -10.0, wantSpan: 2.5, zoom: 1.8, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, suppress: true }), true);
    assert.deepEqual(zg.rect(), rect0, 'suppressed syncWindow holds window origin steady');
    assert.equal(env.events.drawsByTag.get('ZOOM_SHIFT_INIT_FS') || 0, 0, 'suppressed syncWindow skips shiftInit');
    assert.equal(zg.step({ dt: 1 / 60, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 }), false, 'suppressed step skips child PDE');

    assert.equal(zg.syncWindow(d632, { camX: -8.0, camY: -10.0, wantSpan: 2.5, zoom: 1.8, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, suppress: false }), true);
    assert.ok(Math.hypot(zg.rect().originX - rect0.originX, zg.rect().originY - rect0.originY) > 1.0, 'unsuppressed syncWindow recenters');
    assert.equal(zg.step({ dt: 1 / 60, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 }), true, 'unsuppressed step resumes PDE');
    zg.dispose();
  } finally {
    env.restore();
  }
});
