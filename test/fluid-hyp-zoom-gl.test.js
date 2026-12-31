// fluid-hyp-zoom-gl.test.js — unit & mock-WebGL2 tests for the conformal Poincaré-disc nested hyperbolic zoom solver.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, cutsOf, doCut, refresh, setTw } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { packSplatPktMeta } from '../src/fluid-zoom-core.js';
import { apply, inv, mdot, mul, rot, toOrigin, tx, ty } from '../src/hyp.js';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import {
  SPHERE_ZOOM_SHADERS,
  SPHERE_ZOOM_SPLAT_SHADERS,
} from '../src/fluid-sphere-zoom-gl.js';
import {
  ZOOM_SHADERS,
  ZOOM_SPLAT_SHADERS,
} from '../src/fluid-zoom-gl.js';
import {
  HYP_ZOOM_SHADERS,
  HYP_ZOOM_SPLAT_SHADERS,
  HYP_ZOOM_INK_SHADERS,
  HYP_ZOOM_TAU_S,
  poincareToHyp,
  hypToPoincare,
  uhpToHyp,
  hypToUhp,
  rectGridSize,
  snapHypSpan,
  findBestHypShift,
  createFluidHypZoomGL,
} from '../src/fluid-hyp-zoom-gl.js';
import { createCoarseSplat } from '../src/fluid-hyp-zoom-parts.js';
import { FLUID_SHADERS } from '../src/fluid-shaders-display.js';
import { inkOverGLSL, fluidDarkMode } from '../src/fluid-shaders-common.js';
import { createMockGl, checkBalanced as _checkBalanced } from './_gl-mock.js';
import { deviceView } from '../src/device-profile.js';
import { saidOnce } from './_glsl-card.js';
const checkBalanced = (src, name) => _checkBalanced(src, name, assert);

test('HYP_ZOOM_SHADERS are valid GLSL ES 3.00, balanced, and keep fragment uniforms well below 180 vec4s', () => {
  const entries = Object.entries(HYP_ZOOM_SHADERS).filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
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
    assert.ok(!/\buWallW\s*\[\s*\d+\s*\]/.test(src), `${name}: must pack walls in texture instead of uWallW[72] uniform array`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
  assert.ok(HYP_ZOOM_SHADERS.HYP_ZOOM_VORTICITY_CASCADE_FS.includes('return 1.0 / max(0.04, shrinkWin(w, mode));'));
  assert.ok(!HYP_ZOOM_SHADERS.HYP_ZOOM_ADVECT_DYE_FS.includes('foldHypDomain'), 'dye advection uses SIM_RES parentDyeAnchorFbo');
  assert.ok(!HYP_ZOOM_SHADERS.HYP_ZOOM_MACCORMACK_DYE_FS.includes('foldHypDomain'), 'MacCormack dye uses SIM_RES parentDyeAnchorFbo');
});

test('poincareToHyp and hypToPoincare round-trip accurately on H^2 and clamp safely near rim', () => {
  for (const z of [[0, 0], [0.25, -0.35], [-0.6, 0.45], [0.85, 0.2]]) {
    const p = poincareToHyp(z);
    assert.ok(Math.abs(mdot(p, p) + 1) < 1e-11, `hyperboloid norm at ${z}`);
    const zr = hypToPoincare(p);
    assert.ok(Math.hypot(zr[0] - z[0], zr[1] - z[1]) < 1e-12, `round-trip at ${z}`);
  }
  // Corner of [-0.92, 0.92]^2 lies outside unit disc; poincareToHyp clamps safely
  const corner = poincareToHyp([0.92, 0.92]);
  assert.ok(Number.isFinite(corner[2]) && corner[2] > 1);
  assert.ok(Math.abs(mdot(corner, corner) + 1) < 1e-10);
});

test('snapHypSpan quantizes halfR in half-octaves with hysteresis and clamps to (0.01, 0.92]', () => {
  const h0 = snapHypSpan(0.36, 0);
  assert.ok(h0 >= 0.36 && h0 <= 0.55, `h0=${h0} hugs 0.36`);
  // Small zoom jitter within hysteresis band holds exact halfR
  assert.equal(snapHypSpan(h0 * 0.78, h0), h0);
  // Stepping closer shrinks halfR
  const hDeep = snapHypSpan(h0 * 0.45, h0);
  assert.ok(hDeep < h0 * 0.75, `hDeep=${hDeep} < ${h0}`);
  // Clamping bounds (0.01, 0.92]
  const hMin = snapHypSpan(0.001, 0);
  assert.ok(hMin > 0.01 && hMin <= 0.05, `min clamped > 0.01, got ${hMin}`);
  const hMax = snapHypSpan(1.5, 0);
  assert.equal(hMax, 0.92);
});

function createMockWebGL2({ parallel = false } = {}) {
  return createMockGl({
    shaders: [HYP_ZOOM_SHADERS, HYP_ZOOM_SPLAT_SHADERS], ext: 'parallel', parallel, completion: true, uniforms: 'tag',
    without: [
      'TEXTURE_CUBE_MAP', 'TEXTURE_CUBE_MAP_POSITIVE_X', 'TEXTURE_WRAP_R', 'REPEAT', 'RG32F', 'UNIFORM_BUFFER', 'DYNAMIC_DRAW',
      'INVALID_INDEX', 'POINTS', 'ZERO', 'CONSTANT_COLOR', 'uniform1iv', 'getUniformBlockIndex', 'uniformBlockBinding',
      'createBuffer', 'bindBuffer', 'bufferData', 'bufferSubData', 'bindBufferBase', 'checkFramebufferStatus', 'blendColor',
      'uniform1fv', 'uniform3f', 'uniform4f',
    ],
  });
}

test('createFluidHypZoomGL activates on 23i zoom & 22-wall oof at 1x, ramps blendAlpha cleanly, and steps PDE', () => {
  resetFlags();
  assert.equal(flag('fluid.hypZoom'), true);

  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const sharedVao = env.gl.createVertexArray();
  const perfCounts = new Map();
  const perf = { addCount: (k, n) => perfCounts.set(k, (perfCounts.get(k) || 0) + n) };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, emptyVao: sharedVao, perf });

  assert.equal(hz.simRes, 192);
  assert.equal(hz.dyeRes, 1024);
  assert.equal(hz.isReady(), true);
  assert.equal(env.events.programsCompiled, 9);

  const parentVelTex = { id: 901, attach: (u) => u };
  const parentDyeTex = { id: 902, attach: (u) => u };

  // Non-H domain stays inactive
  const d33 = buildFluidDomain(makeModel(parseSignature('3*3')));
  assert.equal(hz.syncWindow(d33, { zoom: 4.0, parentPpt: 4.0, parentVelTex, parentDyeTex }), false);
  assert.equal(hz.isActive(), false);
  assert.equal(hz.blendWeight(), 0);

  // 23i at 1x with low parentPpt stays inactive
  const d23i = buildFluidDomain(makeModel(parseSignature('23i')));
  assert.equal(hz.syncWindow(d23i, { zoom: 1.0, parentPpt: 1.2, parentVelTex, parentDyeTex }), false);
  assert.equal(hz.isActive(), false);

  // 23i zoomed (zoom = 3.0): cold init with dt = 0 starts blendWeight at 0 (zero pop)
  assert.equal(hz.syncWindow(d23i, {
    M: mul(tx(0.15), rot(0.2)),
    wantHalfR: 0.34,
    zoom: 3.0,
    parentPpt: 2.5,
    parentVelTex,
    parentDyeTex,
    parentDyeRes: 512,
    simTime: 0,
    dt: 0,
  }), true);
  assert.equal(hz.isActive(), true);
  assert.equal(hz.blendWeight(), 0, 'cold init starts blendWeight at 0');
  assert.ok(hz.halfR() >= 0.34 && hz.halfR() <= 0.52);
  assert.equal(env.events.texSubImageCalls, 1, 'uploads 64x4 wall texture once per domain');
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS'), 2, 'cold init initializes vel + dye');

  // Temporal ramp over tau = 0.28 s
  const w1 = (hz.syncWindow(d23i, {
    M: mul(tx(0.15), rot(0.2)),
    wantHalfR: 0.34,
    zoom: 3.0,
    parentPpt: 2.5,
    parentVelTex,
    parentDyeTex,
    parentDyeRes: 512,
    simTime: 1 / 60,
    dt: 1 / 60,
  }), hz.blendWeight());
  const expected1 = 1 - Math.exp(-(1 / 60) / HYP_ZOOM_TAU_S);
  assert.ok(Math.abs(w1 - expected1) < 1e-6, `ramp step ${w1} matches tau=${HYP_ZOOM_TAU_S}`);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS'), 2, 'stationary camera skips shiftInit');

  // Panning triggers exact hyperbolic shiftInit
  assert.equal(hz.syncWindow(d23i, {
    M: mul(tx(0.25), rot(0.25)),
    wantHalfR: 0.34,
    zoom: 3.0,
    parentPpt: 2.5,
    parentVelTex,
    parentDyeTex,
    parentDyeRes: 512,
    simTime: 2 / 60,
    dt: 1 / 60,
  }), true);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS'), 4, 'camera motion triggers vel+dye shiftInit');

  // Step runs conformal PDE (1 SIM_RES parent-dye anchor + 10 pressure iters + MacCormack)
  env.events.drawsByTag.clear();
  assert.equal(hz.step({ dt: 1 / 60, simTime: 2 / 60, parentVelTex, parentDyeTex, parentDyeRes: 512 }), true);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS'), 1);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_CURL_FS'), 1);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_VORTICITY_CASCADE_FS'), 1);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_DIV_FS'), 1);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_PRESSURE_FS'), 10);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_GRAD_SUB_FS'), 1);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_ADVECT_VEL_FS'), 1);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_ADVECT_DYE_FS'), 1);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_MACCORMACK_DYE_FS'), 1);

  // Smooth fade-out when dropping below threshold
  const wBeforeFade = hz.blendWeight();
  assert.equal(hz.syncWindow(d23i, {
    M: mul(tx(0.25), rot(0.25)),
    wantHalfR: 0.34,
    zoom: 1.0,
    parentPpt: 1.2,
    parentVelTex,
    parentDyeTex,
    parentDyeRes: 512,
    dt: 0.05,
  }), true, 'remains active while smoothly fading out');
  assert.ok(hz.blendWeight() < wBeforeFade && hz.blendWeight() > 0);
  for (let i = 0; i < 40; i++) {
    hz.syncWindow(d23i, { zoom: 1.0, parentPpt: 1.2, parentVelTex, parentDyeTex, dt: 0.1 });
  }
  assert.equal(hz.isActive(), false);
  assert.equal(hz.blendWeight(), 0);

  // Wide 22-wall oof at 1x activates via parentPpt > 1.8
  const doof = buildFluidDomain(makeModel(parseSignature('oof')));
  assert.ok(doof.walls.length >= 16, `oof has many walls (${doof.walls.length})`);
  assert.equal(hz.syncWindow(doof, {
    wantHalfR: 0.90,
    zoom: 1.0,
    parentPpt: 2.8,
    parentVelTex,
    parentDyeTex,
    parentDyeRes: 512,
    dt: 1 / 60,
  }), true);
  assert.equal(hz.isActive(), true);
  assert.equal(hz.halfR(), 0.92);

  // Flag off disables immediately
  setFlags({ 'fluid.hypZoom': false });
  assert.equal(hz.syncWindow(doof, { zoom: 3.0, parentPpt: 3.0, parentVelTex, parentDyeTex }), false);
  assert.equal(hz.isActive(), false);

  // Dispose releases 9 programs, 10 FBOs (+parentDyeAnchorFbo), 11 textures (10 FBOs + wallTex), and preserves caller emptyVao
  hz.dispose();
  assert.equal(env.events.deletedPrograms, 9);
  assert.equal(env.events.deletedFbos, 10);
  assert.equal(env.events.deletedTextures, 11);
  assert.equal(env.events.deletedVaos, 0);
  resetFlags();
});

test('createFluidHypZoomGL supports phone resolutions and lazy KHR_parallel_shader_compile', () => {
  const env = createMockWebGL2({ parallel: true });
  const hz = createFluidHypZoomGL(env.gl, {
    velFmt: { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR },
    dyeFmt: { internal: env.gl.RGBA8, format: env.gl.RGBA, type: env.gl.UNSIGNED_BYTE, filter: env.gl.LINEAR },
    scalarFmt: { internal: env.gl.R16F, format: env.gl.RED, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR },
    dev: deviceView({ isPhone: true }),
  });
  assert.equal(hz.simRes, 128);
  assert.equal(hz.dyeRes, 512);
  assert.equal(hz.pressureIters, 8);
  assert.equal(hz.pollReady(), false);
  assert.equal(hz.isReady(), false);

  const d23i = buildFluidDomain(makeModel(parseSignature('23i')));
  assert.equal(hz.syncWindow(d23i, { zoom: 3.0, parentPpt: 2.5 }), false);

  env.finishCompile();
  assert.equal(hz.pollReady(), true);
  assert.equal(hz.isReady(), true);
  hz.dispose();
  assert.equal(env.events.deletedVaos, 1, 'owns and deletes internally created VAO');
});

test('createFluidHypZoomGL supports staggered warmup, UHP child C/Cinv frame, C2 detail, and applySplatBatch', () => {
  const env = createMockWebGL2();
  resetFlags();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, staggered: true });
  assert.equal(hz.isReady(), false);
  for (let i = 0; i < 20 && !hz.isReady(); i++) hz.warmStep(2);
  assert.equal(hz.pollReady(), true);

  const d33 = buildFluidDomain(makeModel(parseSignature('3333')));
  const C = tx(1.2);
  const tex = { attach: (u) => u };
  assert.equal(hz.syncWindow(d33, { C, wantHalfR: 0.45, zoom: 1.0, parentPpt: 2.2, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512, dt: 0.1 }), true);
  hz.syncWindow(d33, { C, wantHalfR: 0.45, zoom: 1.0, parentPpt: 2.2, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512, dt: 0.1 });
  assert.ok(hz.detailWeight() > 0.25);
  assert.ok(Math.abs(hz.childInvC()[8] - C[8]) < 1e-6);

  assert.equal(hz.applySplatBatch([
    { kind: 'H', copies: [{ q: [0, 0, 1], v: [2, 0] }], color: [0.3, 0.8, 0.9], radius: 0.06, alphaGain: 1.35 },
  ]), true);
  assert.equal(hz.step({ dt: 1 / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512 }), true);

  // 1/3-octave cascades down to 32x zoom
  const h1 = hz.halfR();
  hz.syncWindow(d33, { C, wantHalfR: 0.04, zoom: 32.0, parentPpt: 12.0, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, dt: 0.05 });
  assert.ok(hz.halfR() < h1 * 0.25 && hz.halfR() >= 0.015);
  assert.equal(hz.didTransition().kind, 'octave');

  hz.dispose();
});

test('findBestHypShift tracks 1-hop, cone-rotation, and 2-hop wall crossings on 24i without pops', () => {
  const d24i = buildFluidDomain(makeModel(parseSignature('24i')));
  assert.ok(d24i.walls.length >= 2, '24i has multiple Dirichlet walls');
  const prevM = tx(0.15);

  // 1-hop wall jump + small step: naive inv(prevM)*nextM has large shift even if S[8] <= 1.8
  const w0 = d24i.walls[0];
  const next1Hop = mul(w0.g, mul(prevM, tx(0.015)));
  const s1 = findBestHypShift(prevM, next1Hop, d24i.walls);
  const pTest = hypToPoincare([
    s1[0] * 0 + s1[1] * 0 + s1[2],
    s1[3] * 0 + s1[4] * 0 + s1[5],
    s1[6] * 0 + s1[7] * 0 + s1[8],
  ]);
  assert.ok(Math.hypot(pTest[0], pTest[1]) < 0.02, `1-hop shift stays tiny (${pTest})`);

  // Pure cone rotation around origin (S[8] == 1.0, missed by S[8] <= 1.8 check)
  const coneWalls = [{ g: rot(-Math.PI / 2) }, { g: rot(Math.PI / 2) }];
  const prevC = rot(0.2);
  const nextConeHop = mul(rot(Math.PI / 2), mul(prevC, tx(0.01)));
  const sCone = findBestHypShift(prevC, nextConeHop, coneWalls);
  const q6 = poincareToHyp([0.6, 0]);
  const r6 = hypToPoincare([
    sCone[0] * q6[0] + sCone[1] * q6[1] + sCone[2] * q6[2],
    sCone[3] * q6[0] + sCone[4] * q6[1] + sCone[5] * q6[2],
    sCone[6] * q6[0] + sCone[7] * q6[1] + sCone[8] * q6[2],
  ]);
  assert.ok(Math.hypot(r6[0] - 0.6, r6[1]) < 0.03, `cone rotation shift recovers identity + small step (${r6})`);

  // 2-hop corner crossing across two distinct walls
  const w1 = d24i.walls[1 % d24i.walls.length];
  const next2Hop = mul(w1.g, mul(w0.g, mul(prevM, tx(0.01))));
  const s2 = findBestHypShift(prevM, next2Hop, d24i.walls);
  const r2 = hypToPoincare([
    s2[0] * q6[0] + s2[1] * q6[1] + s2[2] * q6[2],
    s2[3] * q6[0] + s2[4] * q6[1] + s2[5] * q6[2],
    s2[6] * q6[0] + s2[7] * q6[1] + s2[8] * q6[2],
  ]);
  assert.ok(Math.hypot(r2[0] - 0.6, r2[1]) < 0.03, `2-hop corner shift recovers identity + small step (${r2})`);
});

test('createFluidHypZoomGL preserves fluid across sameFamily slider rebuilds and unifies Jets turbulence/viscosity', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const tex = { attach: (u) => u };
  const mA = makeModel(parseSignature('iiii'));
  const dA = buildFluidDomain(mA);
  const mB = makeModel(parseSignature('iiii'));
  const c0 = cutsOf(mB)[0];
  const cutId = c0 ? c0.id : Number(Object.keys(mB.st.cuts)[0]);
  setTw(mB, cutId, ((c0 ? c0.tw : mB.st.cuts[cutId].tw) || 0) + 0.35);
  const dB = buildFluidDomain(mB);
  assert.notEqual(dA.key, dB.key);

  hz.setTuning({ velFade: 0.992, curl: 6, viscosity: 0.5 });
  hz.syncWindow(dA, { zoom: 2.5, parentPpt: 2.4, wantHalfR: 0.5, parentVelTex: tex, parentDyeTex: tex, dt: 0.1 });
  hz.syncWindow(dA, { zoom: 2.5, parentPpt: 2.4, wantHalfR: 0.5, parentVelTex: tex, parentDyeTex: tex, dt: 0.2 });
  hz.didTransition(); // drain initial 'init'
  const bBefore = hz.blendWeight();
  assert.ok(bBefore > 0.5);

  // Slider twist rebuild within same family must NOT cold-init (uForceInit === 0, blend preserved, no 'init' transition)
  hz.syncWindow(dB, { M: tx(0.01), zoom: 2.5, parentPpt: 2.4, wantHalfR: 0.5, parentVelTex: tex, parentDyeTex: tex, dt: 1 / 60 });
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_SHIFT_INIT_FS').uForceInit, 0);
  assert.ok(hz.blendWeight() >= bBefore, 'blendWeight remains continuous across sameFamily slider rebuild');
  assert.equal(hz.didTransition(), null, 'sameFamily slider rebuild does not emit abrupt init transition');

  // Jets curl=6 keeps uCascadeAmp === 0 and scales curl proportionally without 32.0 floor
  hz.step({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentVelTex: tex, parentDyeTex: tex });
  const vortMid = env.events.uniformsByTag.get('HYP_ZOOM_VORTICITY_CASCADE_FS');
  assert.equal(vortMid.uCascadeAmp, 0);
  assert.ok(vortMid.uCurlStrength > 0 && vortMid.uCurlStrength <= 6.0001);
  const smoothMid = vortMid.uVelSmooth;

  hz.step({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 1.0, parentVelTex: tex, parentDyeTex: tex });
  const vortHigh = env.events.uniformsByTag.get('HYP_ZOOM_VORTICITY_CASCADE_FS');
  assert.equal(vortHigh.uCascadeAmp, 0);
  assert.ok(vortHigh.uVelSmooth > smoothMid, 'higher viscosity raises uVelSmooth');

  hz.dispose();
});

test('where a slider gives the piece another middle the window stays under the picture; and a piece of the same key that is another has its own walls', () => {
  resetFlags();
  const env = createMockWebGL2(), shifts = [], uploads = [];
  env.gl.uniformMatrix3fv = (at, _, m) => { if (at?.name === 'uShiftM') shifts.push(Array.from(m)); };
  const put = env.gl.texSubImage2D; env.gl.texSubImage2D = (...a) => { uploads.push(a); return put?.(...a); };
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR }, tex = { attach: (u) => u };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt }), own = buildFluidDomain(makeModel(parseSignature('2223')));
  // (the same piece told round another middle: fluid-domain-kernel.js, fartherDomainH)
  const round = (S, key) => { const Si = inv(S), into = (g) => mul(mul(S, g), Si); return { ...own, key, mid: S, midInv: Si, walls: own.walls.map((w) => { const g = into(w.g); return { ...w, g, gInv: into(w.gInv), w: [g[2], g[5], g[8]] }; }) }; };
  const one = round(mul(tx(0.25), rot(0.3)), own.key), other = round(mul(rot(-0.7), tx(0.4)), own.key + '9'), view = tx(0.1), at = (d, more) => hz.syncWindow(d, { M: mul(d.mid, view), wantHalfR: 0.34, zoom: 3, parentPpt: 2.5, parentVelTex: tex, parentDyeTex: tex, dt: 0.1, ...more });
  assert.equal(at(one), true); at(one);
  shifts.length = 0;
  at(other);
  const off = (m) => Math.max(...m.map((x, i) => Math.abs(x - (i % 4 ? 0 : 1))));
  assert.ok(shifts.every((m) => off(m) < 1e-6), `the picture stood still, and the window with it (${shifts.map((m) => off(m).toFixed(3)).join(' ')})`);
  uploads.length = 0;
  at(other); assert.equal(uploads.length, 0, 'the same piece: its walls are here');
  at({ ...one, key: other.key }); assert.ok(uploads.length > 0, 'another piece by that key: its walls are told anew');
  hz.dispose();
});

test('under a slider the window goes over to the next piece with the piece\'s own ink, as the two lie under one picture, and its picture stands still', () => {
  // (a Twist leaves the tile in the middle where it is, and a piece that stands on the pair of pants across the cut slides under it: until Mon 28 Dec 2026 the window kept its camera in the piece's frame, and leapt by as much as the
  // slider had gone in nine pictures, 60 px on the band. slider-hold.js)
  resetFlags();
  const env = createMockWebGL2(), shifts = [];
  env.gl.uniformMatrix3fv = (at, _, m) => { if (at?.name === 'uShiftM') shifts.push(Array.from(m)); };
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR }, tex = { attach: (u) => u }, off = (m) => Math.max(...m.map((x, i) => Math.abs(x - (i % 4 ? 0 : 1))));
  const m = makeModel(parseSignature('3333')), { id } = doCut(m, { f: 0 }, { f: 1 }), y = 1 - buildFluidDomain(m).domPants, M = m.geo.M[y];
  // (the tile in the middle is of the other pair of pants than the piece's own)
  m.st.root = y; m.st.view = mul(toOrigin(apply(M, m.geo.hex[y].centre)), M); refresh(m);
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt }), at = (d) => hz.syncWindow(d, { M: picToDomMatrix(m, d).M, wantHalfR: 0.34, zoom: 3, parentPpt: 2.5, parentVelTex: tex, parentDyeTex: tex, dt: 0.1 });
  setTw(m, id, 0.01); const one = buildFluidDomain(m); assert.equal(at(one), true); at(one);
  setTw(m, id, 0.1); at(one);
  const other = buildFluidDomain(m), from = picToDomMatrix(m, one).M, to = picToDomMatrix(m, other).M;
  assert.ok(off(mul(to, inv(from))) > 0.1, 'the one piece lies elsewhere in the picture than the other');
  shifts.length = 0; hz.goesOver?.(other, { from, to }); at(other);
  assert.ok(shifts.every((m) => off(m) < 1e-6), `the picture stood still, and the window with it (${shifts.map((m) => off(m).toFixed(3)).join(' ')})`);
  hz.dispose();
});

// His note of Tue 8 Dec 2026: "when I uncheck the checkbox it uses a single scale, and when I zoom in, instead of
// adding more turbulence, I just get nice flowing lines" (fluid-quality.js, ONE_SCALE).
test('one scale: with multiscale off the hyperbolic window takes the parent\'s flow at every step and runs none of its own', async () => {
  const { ONE_SCALE } = await import('../src/fluid-quality.js');
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const vel = { attach: (u) => u, w: 160, h: 160 }, dye = { attach: (u) => u, w: 1024, h: 1024 };
  const d33 = buildFluidDomain(makeModel(parseSignature('3333')));
  const FLOW = ['HYP_ZOOM_CURL_FS', 'HYP_ZOOM_VORTICITY_CASCADE_FS', 'HYP_ZOOM_DIV_FS', 'HYP_ZOOM_PRESSURE_FS', 'HYP_ZOOM_GRAD_SUB_FS', 'HYP_ZOOM_ADVECT_VEL_FS'];
  const draws = () => Object.fromEntries(env.events.drawsByTag);
  const since = (a, b, tag) => (b[tag] || 0) - (a[tag] || 0);
  const args = { dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 };

  assert.equal(hz.isMultiscale(), true, 'a window makes eddies of its own until it is told not to');
  hz.setTuning({ velFade: 0.992, curl: 6, viscosity: 0.5 });
  assert.equal(hz.isMultiscale(), true, 'a tuning that does not speak of it leaves it');
  hz.syncWindow(d33, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 });
  hz.syncWindow(d33, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.2 });

  // as it always ran: its own flow, and the parent's ink (read sharpened into the coarse grid the window is drawn to it by) once a step
  let a = draws();
  assert.equal(hz.step(args), true);
  let b = draws();
  for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale runs ${tag}`);
  assert.equal(since(a, b, 'HYP_ZOOM_SHIFT_INIT_FS'), 1, 'one pass of the parent\'s ink, none of its flow');
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_SHIFT_INIT_FS').uParentCrisp, 0.45);
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_MACCORMACK_DYE_FS').uAnchorRate, 0.85);
  const lockMulti = env.events.uniformsByTag.get('HYP_ZOOM_MACCORMACK_DYE_FS').uDyeLock;
  assert.ok(lockMulti >= 2.6 / 60 - 1e-9, `the eddies' window is held to the parent's ink at 2.6 a second or more (${lockMulti})`);

  // one scale
  hz.setTuning({ multiscale: false });
  assert.equal(hz.isMultiscale(), false);
  for (let i = 0; i < 40; i++) hz.step(args);                               // (past the first half second, in which any window is held hard to the parent)
  a = draws();
  assert.equal(hz.step(args), true);
  b = draws();
  for (const tag of FLOW) assert.equal(since(a, b, tag), 0, `one scale does not run ${tag}`);
  assert.equal(since(a, b, 'HYP_ZOOM_SHIFT_INIT_FS'), 2, 'two passes from the parent: its flow, then its ink');
  const init = env.events.uniformsByTag.get('HYP_ZOOM_SHIFT_INIT_FS');
  assert.equal(init.uIsVel, 0, 'the last of the two is the ink');
  assert.equal(init.uParentCrisp, ONE_SCALE.parentCrisp, 'read smooth: no ripple to beat against the window\'s grid');
  assert.equal(init.uVelBox, 0, 'the mean over a cell is for the flow alone');
  assert.equal(init.uCascadeAmp, 0);
  const mc = env.events.uniformsByTag.get('HYP_ZOOM_MACCORMACK_DYE_FS');
  assert.equal(mc.uAnchorRate, ONE_SCALE.anchorRate);
  assert.ok(Math.abs(mc.uDyeLock - ONE_SCALE.anchorRate / 60) < 1e-9, `drawn to the parent's at ${ONE_SCALE.anchorRate} a second, no harder (${mc.uDyeLock})`);

  // a push goes to the parent alone; the ink is still laid in the window
  a = draws();
  assert.equal(hz.applySplatBatch([{ kind: 'H', copies: [{ q: [0, 0, 1], v: [2, 0] }], color: [0.3, 0.8, 0.9], radius: 0.06 }]), true);
  b = draws();
  assert.equal(since(a, b, 'HYP_ZOOM_SPLAT_VEL_FS'), 0, 'one scale: no push into the window');
  assert.equal(since(a, b, 'HYP_ZOOM_SPLAT_DYE_FS'), 1, 'the ink is laid there');

  // and back
  hz.setTuning({ multiscale: true });
  a = draws();
  hz.step(args);
  b = draws();
  for (const tag of FLOW) assert.ok(since(a, b, tag) >= 1, `multiscale again runs ${tag}`);
  assert.equal(since(a, b, 'HYP_ZOOM_SHIFT_INIT_FS'), 1);
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_SHIFT_INIT_FS').uParentCrisp, 0.45);
  hz.dispose();
});

test('the hyperbolic window leaves out a well\'s ink far up a cusp, as the disc\'s grid does, and takes everything else', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const vel = { attach: (u) => u, w: 160, h: 160 }, dye = { attach: (u) => u, w: 1024, h: 1024 };
  const d = buildFluidDomain(makeModel(parseSignature('24i')));
  hz.syncWindow(d, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 });
  hz.syncWindow(d, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.2 });
  assert.equal(hz.isActive(), true);
  const draws = () => Object.fromEntries(env.events.drawsByTag);
  const since = (a, b, tag) => (b[tag] || 0) - (a[tag] || 0);
  // (a cusp whose chart is the plain one: a point at the height y of it has s = ln y)
  const up = (y) => [0, (1 - y * y) / (2 * y), (1 + y * y) / (2 * y)];
  const cusps = [{ Finv: [1, 0, 0, 0, 1, 0, 0, 0, 1] }];
  const high = { kind: 'H', inkOnly: true, deep: 1, radius: 0.1, color: [0.2, 0.7, 0.5], copies: [{ q: up(Math.exp(2.5)) }, { q: up(Math.exp(4)) }] };
  const low = { kind: 'H', inkOnly: true, deep: 1, radius: 0.1, color: [0.2, 0.7, 0.5], copies: [{ q: up(Math.exp(0.7)) }] };
  const jet = { kind: 'H', radius: 0.06, color: [0.3, 0.8, 0.9], copies: [{ q: up(Math.exp(2.5)), v: [2, 0] }] };

  // told of the cusps, it lays nothing of the high well
  let a = draws();
  assert.equal(hz.applySplatBatch([high], { cusps }), false, 'nothing was laid');
  let b = draws();
  assert.equal(since(a, b, 'HYP_ZOOM_SPLAT_DYE_FS'), 0);
  assert.equal(since(a, b, 'HYP_ZOOM_SPLAT_VEL_FS'), 0);
  // a well that reaches the blend, and a jet up the cusp, are laid as ever (the jet with its push)
  a = draws();
  assert.equal(hz.applySplatBatch([high, low, jet], { cusps }), true);
  b = draws();
  assert.equal(since(a, b, 'HYP_ZOOM_SPLAT_DYE_FS'), 1, 'one pass of ink for the two that are laid');
  assert.equal(since(a, b, 'HYP_ZOOM_SPLAT_VEL_FS'), 1, 'and the jet\'s push');
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_SPLAT_DYE_FS').uPktCount, 2, 'two packets, not three');
  // not told of any cusp (a surface whose cusps have no solver running), it lays the high well too
  a = draws();
  assert.equal(hz.applySplatBatch([high]), true);
  assert.equal(hz.applySplatBatch([high], { cusps: null }), true);
  assert.equal(hz.applySplatBatch([high], { cusps: [] }), true);
  b = draws();
  assert.equal(since(a, b, 'HYP_ZOOM_SPLAT_DYE_FS'), 3);
  hz.dispose();
});

test('createFluidHypZoomGL batches up to 48 copies / 12 packets per chunk (222f klein 4->2 chunks) and supports async splat compile', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const tex = { attach: (u) => u, w: 224, h: 224 };
  const d222f = buildFluidDomain(makeModel(parseSignature('222f')));
  hz.syncWindow(d222f, { zoom: 2.0, parentPpt: 2.5, wantHalfR: 0.4, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, dt: 0.1 });
  hz.syncWindow(d222f, { zoom: 2.0, parentPpt: 2.5, wantHalfR: 0.4, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, dt: 0.2 });

  // 8 packets x 10 copies = 80 copies -> 2 chunks at 48-copy cap (vs 4 chunks previously)
  const pkts = Array.from({ length: 8 }, (_, p) => ({
    kind: 'H',
    radius: 0.05,
    color: [0.3, 0.7, 0.9],
    copies: Array.from({ length: 10 }, (__, c) => ({ q: [0.05 * c, 0.02 * p, Math.hypot(0.05 * c, 0.02 * p, 1)], v: [1, 0] })),
  }));
  env.events.drawsByTag.clear();
  assert.equal(hz.applySplatBatch(pkts), true);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SPLAT_VEL_FS'), 2, '80 copies pack into 2 velocity chunks');
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SPLAT_DYE_FS'), 2, '80 copies pack into 2 dye chunks');
  hz.dispose();

  // Async KHR_parallel_shader_compile stages splat shaders with zero LINK_STATUS stalls while incomplete
  let compileDone = false;
  let linkCalls = 0;
  const origExt = env.gl.getExtension.bind(env.gl);
  const origParam = env.gl.getProgramParameter.bind(env.gl);
  env.gl.getExtension = (n) => (n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : origExt(n));
  env.gl.getProgramParameter = (p, pn) => {
    if (pn === 0x91B1) return compileDone;
    if (pn === env.gl.LINK_STATUS) linkCalls++;
    return origParam(p, pn);
  };
  const hzAsync = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, staggered: true });
  hzAsync.warmStep(2);
  assert.equal(linkCalls, 0, 'never queries LINK_STATUS before COMPLETION_STATUS_KHR');
  compileDone = true;
  for (let i = 0; i < 20 && !hzAsync.warmStep(2); i++) { /* finish staged batches */ }
  hzAsync.syncWindow(d222f, { zoom: 2.0, parentPpt: 2.5, wantHalfR: 0.4, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, dt: 0.1 });
  hzAsync.syncWindow(d222f, { zoom: 2.0, parentPpt: 2.5, wantHalfR: 0.4, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 1024, dt: 0.2 });
  assert.equal(hzAsync.applySplatBatch([pkts[0]]), true);
  hzAsync.dispose();
});

test('zoom dye splats visit only the copies in each packet, in order', () => {
  // 24∞ has four jets and two wells. The two one-copy packets would overlap if the end were inclusive.
  const counts = [2, 4, 3, 4, 1, 1];
  // (behind the two ends how many times as fast its ink is laid, for of two jets one may stand open and the other be narrow)
  const colors = new Float32Array(4 * counts.length), ranges = new Float32Array(3 * counts.length);
  let start = 0;
  counts.forEach((count, p) => {
    packSplatPktMeta(colors, ranges, p, p === 1 ? { inkRate: 5 } : {}, p < 4, start, start + count);
    start += count;
  });
  assert.deepEqual([...ranges], [0, 2, 1, 2, 6, 5, 6, 9, 1, 9, 13, 1, 13, 14, 1, 14, 15, 1]);
  for (const fs of [HYP_ZOOM_SPLAT_SHADERS.HYP_ZOOM_SPLAT_DYE_FS, SPHERE_ZOOM_SPLAT_SHADERS.SPHERE_ZOOM_SPLAT_DYE_FS]) {
    const capacity = fs.match(/uniform vec4 uSplat[QP]R\[(\d+)\]/)[1];
    assert.ok(fs.includes(`int iStart = max(i0, 0), iEnd = min(i1, min(uCopyCount, ${capacity}));`));
    assert.ok(fs.includes('if (iStart >= iEnd) continue;'));
    assert.ok(fs.includes('for (int i = iStart; i < iEnd; i++)'));
    assert.ok(fs.includes('[iStart].w, minR)'));
  }
});

test('all zoom GLSL shaders have zero duplicate uniform or main()-scope declarations (PowerVR redefinition regression)', () => {
  const bundles = [
    ['HYP_ZOOM_SHADERS', HYP_ZOOM_SHADERS],
    ['HYP_ZOOM_SPLAT_SHADERS', HYP_ZOOM_SPLAT_SHADERS],
    ['SPHERE_ZOOM_SHADERS', SPHERE_ZOOM_SHADERS],
    ['SPHERE_ZOOM_SPLAT_SHADERS', SPHERE_ZOOM_SPLAT_SHADERS],
    ['ZOOM_SHADERS', ZOOM_SHADERS],
    ['ZOOM_SPLAT_SHADERS', ZOOM_SPLAT_SHADERS],
  ];
  for (const [bName, obj] of bundles) {
    for (const [sName, text] of Object.entries(obj)) {
      const tag = `${bName}.${sName}`, src = saidOnce(text);   // (what two of its pieces bring along the card reads once: fluid-sheets.js)
      // 1. Uniform uniqueness
      const uniforms = new Set();
      for (const m of src.matchAll(/\buniform\s+[A-Za-z0-9_]+\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]*\])?\s*;/g)) {
        assert.equal(uniforms.has(m[1]), false, `${tag}: duplicate uniform ${m[1]}`);
        uniforms.add(m[1]);
      }
      // 2. Top-level variable declarations inside void main()
      const mainIdx = src.indexOf('void main()');
      if (mainIdx < 0) continue;
      const bodyStart = src.indexOf('{', mainIdx);
      let depth = 0;
      let cur = '';
      const mainDecls = new Set();
      for (let i = bodyStart; i < src.length; i++) {
        const ch = src[i];
        if (ch === '{') {
          depth++;
          cur = '';
          continue;
        }
        if (ch === '}') {
          depth--;
          cur = '';
          if (depth === 0) break;
          continue;
        }
        if (depth === 1) {
          cur += ch;
          if (ch === ';') {
            const stmt = cur.replace(/\/\/[^\n]*/g, '').trim();
            cur = '';
            const dm = stmt.match(/^(?:bool|int|uint|float|vec[234]|ivec[234]|uvec[234]|mat[234])\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
            if (dm) {
              assert.equal(mainDecls.has(dm[1]), false, `${tag}: duplicate top-level main() declaration ${dm[1]}`);
              mainDecls.add(dm[1]);
            }
          }
        }
      }
      const needCascadeMatches = src.match(/\bbool\s+needCascade\b/g) || [];
      assert.ok(needCascadeMatches.length <= 1, `${tag}: expected <= 1 bool needCascade, saw ${needCascadeMatches.length}`);
    }
  }
});

test('hypZoomGL dyeOnly skips velocity splats and velocity/pressure PDE passes while fading dye', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const vel = { attach: (u) => u, w: 160, h: 160 }, dye = { attach: (u) => u, w: 1024, h: 1024 };
  const d = buildFluidDomain(makeModel(parseSignature('oo')));
  hz.syncWindow(d, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1, dyeOnly: true });
  hz.syncWindow(d, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.2, dyeOnly: true });

  env.events.drawsByTag.clear();
  assert.equal(hz.applySplatBatch([{ kind: 'H', radius: 0.06, color: [0.3, 0.8, 0.9], copies: [{ q: [0, 0, 1], v: [2, 0] }] }], { dyeOnly: true }), true);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SPLAT_VEL_FS') || 0, 0, 'dyeOnly skips velocity splats');
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SPLAT_DYE_FS'), 1, 'dyeOnly still runs dye splat');

  env.events.drawsByTag.clear();
  assert.equal(hz.step({ dt: 1 / 60, velFade: 0.9, dyeFade: 0.9885, curlStrength: 0, viscosity: 0.5, parentVelTex: vel, parentDyeTex: dye, dyeOnly: true }), true);
  for (const tag of ['HYP_ZOOM_CURL_FS', 'HYP_ZOOM_VORTICITY_CASCADE_FS', 'HYP_ZOOM_DIV_FS', 'HYP_ZOOM_PRESSURE_FS', 'HYP_ZOOM_GRAD_SUB_FS', 'HYP_ZOOM_ADVECT_VEL_FS']) {
    assert.equal(env.events.drawsByTag.get(tag) || 0, 0, `dyeOnly skips ${tag}`);
  }
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_ADVECT_DYE_FS'), 1, 'dyeOnly fades dye via HYP_ZOOM_ADVECT_DYE_FS');
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_ADVECT_DYE_FS').uDt, 0, 'dyeOnly advects with uDt = 0');
  hz.dispose();
  resetFlags();
});

test('hypZoomGL at default DYE_RES=1024 uses 512x512 coarse splat + hardware blend blit without leaking FBOs', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 1024 });
  const vel = { attach: (u) => u, w: 160, h: 160 }, dye = { attach: (u) => u, w: 1024, h: 1024 };
  const d = buildFluidDomain(makeModel(parseSignature('2*32')));
  hz.syncWindow(d, { zoom: 1.5, parentPpt: 2.5, wantHalfR: 0.65, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 512, dt: 0.1 });
  hz.syncWindow(d, { zoom: 1.5, parentPpt: 2.5, wantHalfR: 0.65, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 512, dt: 0.2 });

  let lastSplatRes2 = null;
  const origUniform2i = env.gl.uniform2i;
  env.gl.uniform2i = (loc, x, y) => {
    if (loc?.name === 'uRes2') lastSplatRes2 = [x, y];
    return origUniform2i(loc, x, y);
  };
  env.events.drawsByTag.clear();
  env.events.uniformsByTag.clear();
  assert.equal(hz.applySplatBatch([{ kind: 'H', radius: 0.06, color: [0.3, 0.8, 0.9], copies: [{ q: [0, 0, 1], v: [2, 0] }] }]), true);
  assert.equal(env.events.drawsByTag.get('HYP_ZOOM_SPLAT_DYE_FS'), 1);
  assert.deepEqual(lastSplatRes2, [512, 512], '1024 child splat renders at 512x512');
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_SPLAT_DYE_FS').uAddOnly, 1, 'uses additive-only mode for hardware blend blit');
  assert.equal(env.events.drawsByTag.get('unknown'), 1, 'hardware-blends 512x512 splat result into 1024x1024 dye');
  hz.dispose();
  assert.equal(env.events.deletedFbos, 11, 'cleans up lazily-created splatTmpFbo + 10 base FBOs');
  resetFlags();
});

test('hypZoomGL caps high-wall (333333) dyeRes <= 1280 and low-zoom desktop dyeRes <= 1536, with clean exit cooldown', () => {
  resetFlags();
  setFlags({ 'fluid.hypZoom': true });
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 2560 });
  const vel = { attach: (u) => u, w: 224, h: 224 }, dye = { attach: (u) => u, w: 1024, h: 1024 };

  // High-wall 333333 (18 walls) caps child dyeRes from 2560 down to 1280
  const d36 = buildFluidDomain(makeModel(parseSignature('333333')));
  assert.ok(d36.walls.length >= 12);
  assert.equal(hz.syncWindow(d36, { zoom: 2.0, parentPpt: 3.5, wantHalfR: 0.4, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 }), true);
  assert.equal(hz.dyeRes, 1280, '333333 caps hypZoomGL dyeRes to 1280');

  // Fade out completely, stop right on fade completion (stateAge = 0), then ensure marginal parentPpt
  // does not immediately re-enter during the 2.5s high-wall exit cooldown
  for (let i = 0; i < 40 && hz.isActive(); i++) {
    hz.syncWindow(d36, { zoom: 1.0, parentPpt: 0.8, wantHalfR: 0.6, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1, forceFadeOut: true });
  }
  assert.equal(hz.isActive(), false, '333333 faded out cleanly');
  assert.equal(hz.syncWindow(d36, { zoom: 1.0, parentPpt: 2.4, enterPpt: 2.1, exitPpt: 1.8, wantHalfR: 0.6, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 }), false,
    'marginal parentPpt stays blocked during 2.5s high-wall exit cooldown (prevents thrash)');

  // Low-wall 3333 at zoom=1.2 caps at 1536, and upgrades cleanly back to 2560 at zoom=4
  const d3333 = buildFluidDomain(makeModel(parseSignature('3333')));
  assert.equal(hz.syncWindow(d3333, { zoom: 1.2, parentPpt: 2.5, wantHalfR: 0.5, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 }), true);
  assert.equal(hz.dyeRes, 1536, 'low-zoom (< 1.45) desktop hypZoomGL caps dyeRes to 1536');
  assert.equal(hz.syncWindow(d3333, { zoom: 4.0, parentPpt: 6.0, wantHalfR: 0.15, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 }), true);
  assert.equal(hz.dyeRes, 2560, 'deep zoom (>= 1.60) on low-wall 3333 restores full 2560 dyeRes');

  hz.dispose();
  resetFlags();
});

test('tabletHigh hypZoomGL uses simRes=144 and dyeRes=768 by default/scroll, upgrading to 1024 only when deeply zoomed at rest', () => {
  resetFlags();
  setFlags({ 'fluid.hypZoom': true });
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, tabletHigh: true, dev: deviceView({}, 'tablet_high') });
  const vel = { attach: (u) => u, w: 160, h: 160 }, dye = { attach: (u) => u, w: 1024, h: 1024 };
  assert.equal(hz.simRes, 144, 'tabletHigh hypZoomGL simRes is 144');
  assert.equal(hz.dyeRes, 768, 'tabletHigh hypZoomGL starts at 768 dyeRes');

  const d3333 = buildFluidDomain(makeModel(parseSignature('3333')));
  assert.equal(hz.syncWindow(d3333, { zoom: 1.4, parentPpt: 2.6, wantHalfR: 0.45, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 }), true);
  assert.equal(hz.dyeRes, 768, 'normal zoom stays at 768 on tablet_high');

  // Deep zoom while camera is moving stays at 768
  const M0 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const M1 = [Math.cosh(0.2), 0, Math.sinh(0.2), 0, 1, 0, Math.sinh(0.2), 0, Math.cosh(0.2)];
  for (let i = 0; i < 6; i++) {
    hz.syncWindow(d3333, { M: i % 2 === 0 ? M0 : M1, zoom: 2.5, parentPpt: 4.5, wantHalfR: 0.2, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.016 });
  }
  assert.equal(hz.dyeRes, 768, 'moving deep zoom stays at 768 on tablet_high');

  // Deep zoom stationary for >= 8 frames upgrades to 1024, and zooming back out < 1.75 restores 768
  for (let i = 0; i < 10; i++) {
    hz.syncWindow(d3333, { M: M0, zoom: 2.5, parentPpt: 4.5, wantHalfR: 0.2, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.016 });
  }
  assert.equal(hz.dyeRes, 1024, 'deep zoom at rest upgrades tablet_high child dyeRes to 1024');

  hz.syncWindow(d3333, { M: M0, zoom: 1.5, parentPpt: 2.6, wantHalfR: 0.45, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.016 });
  assert.equal(hz.dyeRes, 768, 'zooming below 1.75 restores 768 on tablet_high');

  hz.dispose();
  resetFlags();
});

// The piece's ink is brought into the window's frame at every step on a laptop, and at every other one on an iPad and where few pressure steps are left. Ink that is a step old came in over the border as a comb of stripes: ∗642 on the band at 14
// times, at the iPad's kind of card. (Found as the lane was settled, Sat 26 Dec 2026, Hub #570.)
test('what comes in over the border of the fine window is taken from the piece only where its ink was brought in at this step and at the one before', () => {
  resetFlags();
  const domain = buildFluidDomain(makeModel(parseSignature('3333'))), tex = { attach: (u) => u, w: 512, h: 512 };
  for (const [name, tabletHigh, pressureIters, want] of [['a laptop', false, 12, [0, 1, 1, 1, 1, 1]], ['an iPad', true, 12, [0, 0, 0, 0, 0, 0]], ['a laptop at its lowest', false, 4, [0, 0, 0, 0, 0, 0]]]) {
    const { gl } = createMockWebGL2(), fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }, told = []; let last = null;
    const was = gl.uniform1f; gl.uniform1f = (at, v) => { if (at?.name === 'uInkIn') last = v; was(at, v); };
    const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, tabletHigh, multiscale: false });
    for (let i = 0; i < 6; i++) {
      assert.ok(hz.syncWindow(domain, { zoom: 20, parentPpt: 9, wantHalfR: 0.11, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512, dt: 1 / 60 }));
      last = null; hz.step({ dt: 1 / 60, simTime: i / 60, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512, pressureIters }); told.push(last);
    }
    assert.deepEqual(told, want, name);
    hz.dispose();
  }
});

test('a paused off-centre 3333 grid follows the camera through a wall and back without resampling', () => {
  resetFlags();
  const { gl } = createMockWebGL2();
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const tex = { attach: u => u };
  const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const domain = buildFluidDomain(makeModel(parseSignature('3333')));
  const opts = { M: tx(0), C: tx(2), zoom: 4, parentPpt: 4, parentVelTex: tex, parentDyeTex: tex };
  assert.ok(hz.syncWindow(domain, opts));
  const writes = hz.dyeReprojections(), dye = hz.dyeTex();
  for (const [dx, cross] of [[0.001, false], [0.1, true], [-0.05, true], [0, false]]) {
    hz.trackPausedCamera({ M: cross ? mul(domain.walls[0].g, tx(dx)) : tx(dx) });
    const expected = tx(dx - 2);
    assert.ok(hz.childInvC().every((x, i) => Math.abs(x - expected[i]) < 1e-8));
    assert.equal(hz.dyeReprojections(), writes);
    assert.equal(hz.dyeTex(), dye);
  }
  // (as a zoom passes 16 times the camera is told from another frame, which stands far out on the rim, and the picture's middle with it: hyp-deep-zoom.js)
  for (const [dx, S] of [[0.05, mul(rot(0.7), ty(-5))], [0.05, mul(rot(-2), ty(7))], [0.02, tx(0)]]) {
    hz.trackPausedCamera({ M: mul(tx(dx), S), C: mul(inv(S), tx(2)) });
    const expected = mul(tx(dx - 2), S), now = hz.childInvC();
    assert.ok(now.every((x, i) => Math.abs(x - expected[i]) < 1e-6 * Math.max(1, Math.abs(expected[i]))), `${now} for ${expected}`);
    assert.equal(hz.dyeReprojections(), writes);
  }
  hz.dispose();
});

test('the fine Jets window stays on the moving surface as its opacity falls', () => {
  resetFlags();
  const env = createMockWebGL2(), gl = env.gl;
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const tex = { attach: u => u };
  for (const [sig, offset] of [['23i', 0], ['22ii', 0.34], ['*642', -0.46]]) {
    const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const domain = buildFluidDomain(makeModel(parseSignature(sig)));
    const start = sig === '23i' ? tx(2.03) : rot(-0.78);
    const opts = { M: start, C: tx(offset), zoom: 2, parentPpt: 4, dt: 0.1, parentVelTex: tex, parentDyeTex: tex };
    for (let i = 0; i < 10; i++) assert.ok(hz.syncWindow(domain, opts));
    let blend = hz.blendWeight();
    for (let i = 1; i <= 12; i++) {
      // Crossing a wall changes the representative of the camera, never its apparent travel.
      const camera = mul(start, tx(-0.024 * i));
      const M = i >= 4 ? mul(domain.walls[0].g, camera) : camera;
      assert.ok(hz.syncWindow(domain, { M, forceFadeOut: true, dt: 1 / 60 }));
      const target = tx(-offset - 0.024 * i);
      assert.ok(hz.childInvC().every((x, j) => Math.abs(x - target[j]) < 1e-8), sig + ' frame ' + i);
      assert.ok(hz.blendWeight() < blend && hz.blendWeight() > 0);
      blend = hz.blendWeight();
    }
    hz.dispose();
  }
});

test('band detail follows both directions and wall crossings between grid shifts', () => {
  resetFlags();
  for (const sig of ['iif', 'iii', '3333']) {
    const env = createMockWebGL2(), gl = env.gl;
    const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
    const tex = { attach: u => u };
    const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const domain = buildFluidDomain(makeModel(parseSignature(sig)));
    const opts = { isBand: true, wantHalfR: 0.89, zoom: 1, parentPpt: 4, parentVelTex: tex, parentDyeTex: tex };
    const draws = () => env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS');
    assert.ok(hz.syncWindow(domain, opts));
    let anchor = 0, shifts = 0;
    for (let i = 1; i <= 120; i++) {
      const travel = 0.004415 * Math.min(i, 120 - i);
      const M = i >= 31 && i < 90 ? mul(domain.walls[0].g, tx(travel)) : tx(travel);
      const before = draws();
      assert.ok(hz.syncWindow(domain, { ...opts, M }));
      if (draws() > before) { anchor = travel; shifts++; }
      const expected = tx(travel - anchor);
      assert.ok(hz.childInvC().every((x, j) => Math.abs(x - expected[j]) < 1e-8), sig + ' frame ' + i);
    }
    assert.ok(shifts > 0 && shifts < 60, sig);
    const before = draws();
    hz.syncWindow(domain, { ...opts, M: tx(0.3) });
    assert.ok(draws() > before, sig + ' large move');
    hz.dispose();
  }
});

test('a portrait fullscreen half-plane can shed the square pane and follow Play without filtering each step', () => {
  resetFlags();
  const env = createMockWebGL2(), gl = env.gl;
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const tex = { attach: u => u };
  const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dev: deviceView({ isPhone: true }) });
  const domain = buildFluidDomain(makeModel(parseSignature('*642')));
  const opts = { C: tx(0.4), isUhp: true, zoom: 1, parentPpt: 4, parentVelTex: tex, parentDyeTex: tex };
  hz.syncWindow(domain, { ...opts, wantHalfR: 0.38 });
  const square = hz.halfR();
  hz.syncWindow(domain, { ...opts, wantHalfR: 0.26 });
  const portrait = hz.halfR();
  assert.ok(portrait >= 0.26 && portrait < 0.8 * square);
  const draws = () => env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS');
  const init = draws();
  let anchor = 0;
  for (let i = 1; i <= 60; i++) {
    const before = draws();
    hz.syncWindow(domain, { ...opts, M: tx(0.002 * i), wantHalfR: i % 2 ? 0.25 : 0.26 });
    if (draws() > before) anchor = i;
    const expected = tx(-0.4 + 0.002 * (i - anchor));
    assert.ok(hz.childInvC().every((x, j) => Math.abs(x - expected[j]) < 1e-8), 'lookup frame ' + i);
    assert.equal(hz.halfR(), portrait);
  }
  assert.ok(draws() > init && draws() - init < 60, 'recenter periodically, without a velocity + dye resample each frame');
  hz.dispose();
});

test('desktop zoom reuses cleared dye storage during a pinch and releases it at rest or teardown', t => {
  resetFlags();
  const pending = new Map();
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => { pending.set(fn, ms); return fn; });
  t.mock.method(globalThis, 'clearTimeout', fn => pending.delete(fn));
  for (const side of [2048, 2560]) {
    const { gl } = createMockWebGL2();
    const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
    const alive = new Set(), sizes = [], cleared = new Set();
    let bound = null;
    gl.createFramebuffer = () => { const f = {}; alive.add(f); return f; };
    gl.bindFramebuffer = (_, f) => { bound = f; };
    gl.deleteFramebuffer = f => assert.ok(alive.delete(f), 'a framebuffer was released twice');
    gl.texImage2D = (_t, _l, _i, w) => { if (w >= 1536) sizes.push(w); };
    gl.clear = () => cleared.add(bound);
    const child = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: side });
    const domain = buildFluidDomain(makeModel(parseSignature('*642')));
    const tex = { attach: unit => unit };
    const zoom = z => child.syncWindow(domain, { zoom: z, parentPpt: 2.4, parentVelTex: tex, parentDyeTex: tex });
    const warm = alive.size;
    const initial = child.dyeTex().fbo;
    assert.equal(zoom(1.3), true);
    assert.equal(child.dyeRes, 1536);
    assert.equal(alive.size, warm + 3);
    assert.equal(zoom(1.5), true);
    assert.equal(child.dyeRes, 1536, 'retain the low grid through the hysteresis interval');
    cleared.clear();
    zoom(1.7);
    assert.equal(child.dyeRes, side);
    assert.equal(child.didTransition().kind, 'init');
    assert.ok(cleared.has(initial), 'no old dye may survive a size change');
    zoom(1.3);
    zoom(1.8);
    assert.deepEqual(sizes, [side, side, side, 1536, 1536, 1536]);
    assert.equal(pending.size, 1);
    assert.equal(alive.size, warm + 3, 'at most one spare');
    for (const [fn, ms] of pending) {
      // (a pinch in and out again takes up to a second. Until Tue 29 Dec 2026 it was held for 120 ms)
      assert.ok(ms > 300 && ms <= 1000);
      pending.delete(fn); fn();
    }
    assert.equal(alive.size, warm);
    assert.ok(alive.has(child.dyeTex().fbo));
    zoom(1.3);
    assert.equal(sizes.length, 9, 'expired storage is allocated again');
    child.invalidate();
    assert.equal(alive.size, warm);
    assert.equal(pending.size, 0);
    zoom(2);
    child.dispose();
    assert.equal(alive.size, 0);
    assert.equal(pending.size, 0);
  }
});

test('a high-wall switch releases the spare, context loss forgets it without GL calls', t => {
  resetFlags();
  const pending = new Set();
  t.mock.method(globalThis, 'setTimeout', fn => { pending.add(fn); return fn; });
  t.mock.method(globalThis, 'clearTimeout', fn => pending.delete(fn));
  const { gl } = createMockWebGL2();
  gl.canvas = new EventTarget();
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 2560 });
  const disc = buildFluidDomain(makeModel(parseSignature('*642')));
  const many = buildFluidDomain(makeModel(parseSignature('333333')));
  const tex = { attach: unit => unit };
  const sync = (domain, zoom) => hz.syncWindow(domain, { zoom, parentPpt: 3.5, parentVelTex: tex, parentDyeTex: tex });
  sync(disc, 1.3);
  assert.equal(pending.size, 1);
  sync(many, 2);
  assert.equal(hz.dyeRes, 1280);
  assert.equal(pending.size, 0);
  sync(disc, 2);
  sync(disc, 1.3);
  assert.equal(pending.size, 1);
  let deletes = 0;
  gl.deleteFramebuffer = gl.deleteTexture = () => { deletes++; };
  gl.canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.equal(pending.size, 0);
  assert.equal(deletes, 0);
  hz.dispose();
});

test('a panned disc keeps overlapping dye and velocity registered through a wall and fade', () => {
  resetFlags();
  const env = createMockWebGL2(), gl = env.gl;
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const tex = { attach: u => u };
  const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d = buildFluidDomain(makeModel(parseSignature('3333')));
  const opts = { wantHalfR: .22, zoom: 12, parentPpt: 4, parentVelTex: tex, parentDyeTex: tex };
  const draws = () => env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS');
  assert.ok(hz.syncWindow(d, { ...opts, C: tx(1) }));
  let anchor = 1, shifts = 0, blend = hz.blendWeight();
  for (let i = 1; i <= 80; i++) {
    const camera = .0007 * i, offset = 1 + .0006 * i;
    const M = i >= 25 && i < 65 ? mul(d.walls[0].g, tx(camera)) : tx(camera);
    const before = draws();
    assert.ok(hz.syncWindow(d, { ...opts, M, C: tx(offset) }));
    if (draws() > before) {
      assert.equal(draws() - before, 2, 'one shift each for velocity and dye');
      anchor = camera + offset;
      shifts++;
    }
    const expected = tx(camera - anchor);
    assert.ok(hz.childInvC().every((x, j) => Math.abs(x - expected[j]) < 1e-8), 'frame ' + i);
    assert.ok(hz.blendWeight() >= blend, 'no reinitialization');
    blend = hz.blendWeight();
  }
  assert.ok(shifts > 0 && shifts < 40);
  assert.ok(hz.syncWindow(d, { M: tx(.059), forceFadeOut: true }));
  assert.ok(hz.childInvC().every((x, j) => Math.abs(x - tx(.059 - anchor)[j]) < 1e-8));
  hz.dispose();
});

test('a tablet returns to fine detail after stopping within the margin of a shifted disc', () => {
  resetFlags();
  const { gl } = createMockWebGL2();
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const tex = { attach: u => u };
  const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, tabletHigh: true });
  const d = buildFluidDomain(makeModel(parseSignature('3333')));
  const opts = { zoom: 8, parentPpt: 5, parentVelTex: tex, parentDyeTex: tex };
  hz.syncWindow(d, { ...opts, C: tx(.5), wantHalfR: .6 });
  hz.syncWindow(d, { ...opts, C: tx(.55), wantHalfR: .38 });
  assert.ok(hz.halfR() < .5, 'shed a stale wider window after zoom');
  const anchor = hz.childInvC();
  hz.syncWindow(d, { ...opts, C: tx(.551), wantHalfR: .38 });
  assert.ok(hz.childInvC().every((x, j) => Math.abs(x - anchor[j]) < 1e-9));
  assert.equal(hz.dyeRes, 768);
  for (let i = 0; i < 10; i++) hz.syncWindow(d, { ...opts, C: tx(.551), wantHalfR: .38 });
  assert.equal(hz.dyeRes, 1024);
  hz.dispose();
});

/** Of the edges of a picture of jets, how many times as strong they are once it has been read out of itself so often, each time at a place
 * between the texels, as sampleDyeCrisp2 reads: five taps of Catmull-Rom, sharpened, and no further out than the taps. */
function edgesLeft(sharpen, readings, N = 64) {
  const wrap = (d) => d - N * Math.round(d / N), blobs = [[17, 20, 11, 1], [46, 44, 14, 0.7], [44, 12, 7, 0.85]];
  const lay = (X, Y) => Float64Array.from({ length: N * N }, (_, k) => {
    const x = (k % N) + X, y = Math.floor(k / N) + Y, blob = Math.max(...blobs.map(([cx, cy, r, a]) => a / (1 + Math.exp(Math.hypot(wrap(x - cx), wrap(y - cy)) - r))));
    return blob * (0.8 + 0.2 * Math.cos((x + y) * Math.PI / 4));
  });
  const edges = (a) => a.reduce((s, v, k) => s + Math.abs(v - a[k - (k % N) + ((k + 1) % N)]) + Math.abs(v - a[(k + N) % (N * N)]), 0);
  const cubic = (f) => [-0.5 * f ** 3 + f * f - 0.5 * f, 1.5 * f ** 3 - 2.5 * f * f + 1, -1.5 * f ** 3 + 2 * f * f + 0.5 * f, 0.5 * f ** 3 - 0.5 * f * f];
  let a = lay(0, 0), X = 0, Y = 0;
  for (let i = 1; i <= readings; i++) {
    const sx = (i * 0.618) % 1, sy = (i * 0.414) % 1, u = cubic(sx), v = cubic(sy), mx = u[1] + u[2], my = v[1] + v[2], hx = u[2] / mx, hy = v[2] / my;
    const w = [u[0] * my, mx * v[0], mx * my, mx * v[3], u[3] * my], sum = w.reduce((p, q) => p + q), from = a;
    const at = (x, y) => from[((y + N) % N) * N + ((x + N) % N)], down = (x, y) => (1 - hy) * at(x, y) + hy * at(x, y + 1), across = (x, y) => (1 - hx) * at(x, y) + hx * at(x + 1, y);
    a = from.map((_, k) => {
      const x = k % N, y = Math.floor(k / N), t = [down(x - 1, y), across(x, y - 1), (1 - hx) * down(x, y) + hx * down(x + 1, y), across(x, y + 2), down(x + 2, y)];
      const read = t.reduce((s, q, j) => s + w[j] * q, 0) / sum + sharpen * (t[2] - 0.25 * (t[0] + t[1] + t[3] + t[4]));
      return Math.min(Math.max(...t), Math.max(Math.min(...t), read));
    });
    X += sx; Y += sy;
  }
  return edges(a) / edges(lay(X, Y));
}

test('ink that a scroll reads out of the window again and again keeps its edges: they do not fade away, and they do not tear', () => {
  // (a scroll fills the window anew at nearly every picture. With 0.55, from 16 Dec 2026 on, the edges were 1.7 times as strong after 40 pictures and 2.9 times after 240: saw teeth, seen beside Orbiflow Mini. With the 0.15 after that they were 1.1 and 1.4
  // times; but what was soft became steps, test/ink-carried.test.js. Now, with next to none, the shapes keep theirs, and the waves of six texels that lie all over them here fade in the first second: a third of all that is counted, and a twentieth more in the three after it)
  const m = HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS.match(/sampleDyeCrisp2\(\s*uSelf\s*,\s*prevUv\s*,\s*prevResF\s*,\s*[^?]+\?\s*([0-9.]+)\s*:\s*([0-9.]+)\s*\)/);
  assert.ok(m, 'the window reads its own ink with a sharpening for a scroll, and one for a new size');
  for (const readings of [40, 240]) {
    const left = edgesLeft(Number(m[1]), readings);
    assert.ok(left > 0.55 && left < 1.1, `after ${readings} readings with ${m[1]} the edges are ${left.toFixed(2)} times what they were`);
  }
});

test('centered disc keeps grid across small pan steps', () => {
  resetFlags();
  const env = createMockWebGL2(), gl = env.gl;
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const tex = { attach: u => u };
  const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d = buildFluidDomain(makeModel(parseSignature('*2223')));
  const opts = { wantHalfR: 0.78, zoom: 1.5, parentPpt: 2.6, parentVelTex: tex, parentDyeTex: tex };
  const draws = () => env.events.drawsByTag.get('HYP_ZOOM_SHIFT_INIT_FS') || 0;
  assert.ok(hz.syncWindow(d, { ...opts, M: tx(0) }));
  let anchor = 0, shifts = 0;
  for (let i = 1; i <= 40; i++) {
    const camera = 0.0025 * i;
    const before = draws();
    assert.ok(hz.syncWindow(d, { ...opts, M: tx(camera) }));
    if (draws() > before) {
      assert.equal(draws() - before, 2, 'recentering shifts both vel and dye once');
      anchor = camera;
      shifts++;
    }
    const expected = tx(camera - anchor);
    assert.ok(hz.childInvC().every((x, j) => Math.abs(x - expected[j]) < 1e-8), `centered disc frame ${i} tracks camera`);
  }
  assert.ok(shifts > 0 && shifts < 20, `centered disc skips redundant per-frame reprojection (${shifts}/40 frames shifted)`);
  hz.dispose();
});

test('a window filled anew is told how coarse its own ink may have lain, by the piece and by the screen', () => {
  // (his note of Wed 23 Dec 2026, 23:08, the traces in the black areas under a fast scroll: until then any ink was kept)
  resetFlags();
  const env = createMockWebGL2(), gl = env.gl;
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const tex = { attach: u => u };
  const hz = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const d = buildFluidDomain(makeModel(parseSignature('3333')));
  const finest = 4 * Math.max(...d.domHalf) / 512;
  const opts = { wantHalfR: 0.92, zoom: 1.3, parentPpt: 2.6, parentVelTex: tex, parentDyeTex: tex, parentDyeRes: 512 };
  let told = null;
  const set2f = gl.uniform2f;
  gl.uniform2f = (l, x, y) => { if (l?.name === 'uOwnTo') told = [x, y]; set2f(l, x, y); };
  assert.ok(hz.syncWindow(d, { ...opts, M: tx(0) }));
  for (const [unitPx, most] of [[undefined, 1.5 * finest], [1e6, 1.5 * finest], [50, 2.4 / 50]]) {
    assert.ok(hz.syncWindow(d, { ...opts, M: tx(unitPx ? Math.log(unitPx) : 0.3), unitPx }));
    assert.deepEqual(told.map((x) => x.toFixed(6)), [most, most * 4 / 3].map((x) => x.toFixed(6)), `${unitPx} px a unit`);
  }
  assert.equal(hz.coarseInk(), 0);
  hz.dispose();
});

test('Jets display and ink shaders preserve uDyeOnly guard, dark-edge relief on black ground, and bounded Catmull-Rom crispness', () => {
  assert.equal(fluidDarkMode(true, true), 2);
  assert.equal(fluidDarkMode(true, false), 1);
  assert.equal(fluidDarkMode(false, true), 0);

  for (const [name, src] of [
    ['DISPLAY_H_FS', FLUID_SHADERS.DISPLAY_H_FS],
    ['DISPLAY_H_FAST_FS', FLUID_SHADERS.DISPLAY_H_FAST_FS],
    ['DISPLAY_CACHED_H_FS', FLUID_SHADERS.DISPLAY_CACHED_H_FS],
    ['DISPLAY_E_FS', FLUID_SHADERS.DISPLAY_E_FS],
  ]) {
    assert.ok(src.includes('reliefOn = uDyeOnly != 0 ? 0.0 : 1.0'), `${name}: keeps uDyeOnly reliefOn guard`);
    assert.ok(src.includes('darkEdge'), `${name}: includes darkEdge bevel for dark Jets ground`);
    assert.ok(src.includes('edgeSpec'), `${name}: includes edgeSpec threshold for clean dark ground`);
    assert.ok(src.includes('gradMag') && src.includes('crowdFade * reliefOn;'), `${name}: includes gradient-coupled micro-contrast fading via reliefOn on zoom`);
  }

  for (const [name, src] of [
    ['DISPLAY_H_FS', FLUID_SHADERS.DISPLAY_H_FS],
    ['DISPLAY_H_FAST_FS', FLUID_SHADERS.DISPLAY_H_FAST_FS],
    ['DISPLAY_CACHED_H_FS', FLUID_SHADERS.DISPLAY_CACHED_H_FS],
    ['DISPLAY_E_FS', FLUID_SHADERS.DISPLAY_E_FS],
  ]) {
    assert.ok(src.includes('(0.28) * (t2 - 0.25 * (t0 + t1 + t3 + t4))'), `${name}: applies bounded 0.28 Catmull-Rom sharpening`);
    assert.ok(src.includes('clamp(resCol + (0.28)'), `${name}: clamps sharpened Catmull-Rom sample to [nbMin, nbMax]`);
    assert.ok(src.includes('nbMin, nbMax)'), `${name}: uses neighbor clamp bounds [nbMin, nbMax]`);
  }

  const inkSrc = inkOverGLSL('col', 'uDye');
  assert.ok(inkSrc.includes('uDark > 1.5') && inkSrc.includes('darkEdge') && inkSrc.includes('edgeSpec'), 'inkOverGLSL applies darkEdge/edgeSpec on dark Jets ground');
});

test('uhpToHyp/hypToUhp round-trip cleanly including high y, rectGridSize preserves area/bounds, and ink/splat shaders are valid GLSL ES 3.00', () => {
  for (const u of [[0, 1], [1.25, 0.3], [-2.5, 4.0], [0.4, 150.0], [-0.15, 0.05]]) {
    const p = uhpToHyp(u);
    assert.ok(Math.abs(mdot(p, p) + 1) < 1e-10, `hyperboloid norm at uhp ${u}`);
    const ur = hypToUhp(p);
    assert.ok(Math.hypot(ur[0] - u[0], ur[1] - u[1]) < 1e-10 * Math.max(1, Math.abs(u[0]), u[1]), `uhp round-trip at ${u}`);
  }
  const [w1, h1] = rectGridSize(2560, 1.5, 8192, 256, 64);
  assert.ok(w1 % 64 === 0 && h1 % 64 === 0 && w1 > h1);
  assert.ok(Math.abs(w1 * h1 - 2560 * 2560) / (2560 * 2560) < 0.08, `area preserved (${w1}x${h1})`);
  const [wc, hc] = rectGridSize(1280, 1.8, 1280, 256, 64);
  assert.ok(wc <= 1280 && hc <= 1280 && wc >= 256 && hc >= 256);

  for (const [name, src] of [...Object.entries(HYP_ZOOM_INK_SHADERS), ...Object.entries(HYP_ZOOM_SPLAT_SHADERS)]) {
    if (!name.endsWith('_VS') && !name.endsWith('_FS')) continue;
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    checkBalanced(src, name);
  }
});

test('createFluidHypZoomGL supports rectangular grids and seamless disc <-> local UHP reprojection', () => {
  resetFlags();
  const env = createMockWebGL2();
  const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
  const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
  const parentVelTex = { attach: (u) => u, w: 160, h: 160 };
  const parentDyeTex = { attach: (u) => u, w: 1024, h: 1024 };
  const d = buildFluidDomain(makeModel(parseSignature('3333')));

  // Start in disc mode (winMode=0) with rectangular half-span
  assert.equal(hz.syncWindow(d, {
    M: mul(tx(0.1), rot(0.1)), wantHalfR: 0.45, zoom: 8, parentPpt: 4,
    winMode: 0, winCenter: [0, 0], winHalf: [0.45, 0.3], feather: 0.04,
    parentVelTex, parentDyeTex, parentDyeRes: 1024, dt: 0.1,
  }), true);
  const w0 = hz.winInfo();
  assert.equal(w0.mode, 0);
  assert.equal(w0.feather, 0.04);
  assert.ok(w0.dyeW > w0.dyeH, `expected wide disc grid, got ${w0.dyeW}x${w0.dyeH}`);
  const bBefore = hz.blendWeight();
  assert.ok(bBefore > 0.25);

  // Switch to local UHP mode (winMode=1) with similar aspect: reprojects cleanly without cold reset
  env.events.drawsByTag.clear();
  env.events.uniformsByTag.clear();
  assert.equal(hz.syncWindow(d, {
    M: mul(tx(0.12), rot(0.1)), wantHalfR: 0.45, zoom: 12, parentPpt: 4,
    winMode: 1, winCenter: [0, 1], winHalf: [0.45, 0.3], feather: 0.04,
    parentVelTex, parentDyeTex, parentDyeRes: 1024, dt: 0.05,
  }), true);
  const w1 = hz.winInfo();
  assert.equal(w1.mode, 1);
  assert.ok(hz.blendWeight() > bBefore, 'disc -> local UHP switch keeps blendAlpha rising (no pop)');
  assert.equal(env.events.uniformsByTag.get('HYP_ZOOM_SHIFT_INIT_FS')?.uForceInit, 0, 'reprojects from uSelf across mode switch');
  assert.ok(hz.leastInk() > 0 && Number.isFinite(hz.leastInk()));
  hz.dispose();
  resetFlags();
});

test('a card that refuses the pass of the coarse splats is asked for it once, and the fine splats go on without it', () => {
  // (until Tue 22 Dec 2026 its program was begun again at every chunk of splats after the refusal)
  for (const parallel of [true, false]) {
    const { gl } = createMockGl({ ext: 'parallel', parallel }), coarse = createCoarseSplat(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR });
    let begun = 0;
    gl.getProgramParameter = () => true;
    coarse.setRuntime({ hasParallelCompile: parallel, startBatch: () => { begun++; return [{ prog: {}, vs: {}, fs: {} }]; }, linkCompiledItem: () => { throw new Error('refused'); } });
    for (let i = 0; i < 6; i++) assert.equal(coarse.ready(), false);
    assert.equal(begun, 1, parallel ? 'made beside the frames' : 'made at once');
    assert.equal(coarse.drop(), null);
  }
});
