// fluid-shock-gl.test.js — unit & mock-WebGL2 tests for the velocity-guided coherence-enhancing shock filter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import {
  SHOCK_SHADERS,
  computeShockPlan,
  createFluidShockPass,
} from '../src/fluid-shock-gl.js';

function checkBalanced(src, name) {
  let p = 0, b = 0, s = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '(') p++; else if (c === ')') p--;
    else if (c === '{') b++; else if (c === '}') b--;
    else if (c === '[') s++; else if (c === ']') s--;
    assert.ok(p >= 0 && b >= 0 && s >= 0, `${name}: unbalanced delimiter at offset ${i}`);
  }
  assert.equal(p, 0, `${name}: unclosed (`);
  assert.equal(b, 0, `${name}: unclosed {`);
  assert.equal(s, 0, `${name}: unclosed [`);
}

test('SHOCK_SHADERS are valid GLSL ES 3.00 with balanced delimiters and rim guards', () => {
  const entries = Object.entries(SHOCK_SHADERS).filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 8);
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
  assert.ok(SHOCK_SHADERS.SHOCK_TENSOR_FS.includes('smoothstep(0.92, 0.995, minA)'));
  assert.ok(SHOCK_SHADERS.SHOCK_STEP_FS.includes('clamp(col, 0.0, c0.a)'));
});

test('computeShockPlan gates cleanly on paused, ppt, motion, tier, phone, and overlay', () => {
  assert.equal(computeShockPlan({ ppt: 14.9, paused: false }).active, false);
  assert.equal(computeShockPlan({ ppt: 1.0, paused: true }).active, false);
  assert.equal(computeShockPlan({ ppt: 2.0, paused: true }).active, false);
  assert.equal(computeShockPlan({ ppt: 10, paused: true, flagOn: false }).active, false);
  assert.equal(computeShockPlan({ ppt: 10, paused: true, overlay: true }).active, false);
  assert.equal(computeShockPlan({ ppt: 10, paused: true, tier: 2 }).active, false);
  assert.equal(computeShockPlan({ ppt: 10, paused: true, shut: true, shutOpen: 1.0 }).active, false);
  assert.equal(computeShockPlan({ ppt: 10, paused: true, shut: true, shutOpen: 0.4 }).active, false);
  assert.equal(computeShockPlan({ ppt: 10, paused: true, seeding: true }).active, false);

  const low = computeShockPlan({ ppt: 2.6, paused: true });
  const mid = computeShockPlan({ ppt: 3.8, paused: true });
  const high = computeShockPlan({ ppt: 14.9, paused: true });
  assert.equal(low.active, true);
  assert.equal(mid.active, true);
  assert.equal(high.active, true);
  assert.ok(low.strength < mid.strength && mid.strength < high.strength && high.strength === 1);
  assert.ok(low.iters <= high.iters && low.iters >= 3);
  assert.equal(high.iters, 8);
  assert.ok(high.maxRadius <= 14 && high.maxRadius >= 8);
  assert.ok(high.tensorScale >= 16);

  // Paused wheel/touch zoom & gentle scroll stay sharp while capping iterations for 60 Hz headroom.
  const pausedZoom = computeShockPlan({ ppt: 12, paused: true, zooming: true, movingTouch: true });
  assert.equal(pausedZoom.active, true);
  assert.equal(pausedZoom.strength, 1);
  assert.equal(pausedZoom.iters, 4);

  const pausedScroll = computeShockPlan({ ppt: 20, paused: true, motionAlpha: 0.6, shut: false });
  assert.equal(pausedScroll.active, true);
  assert.ok(pausedScroll.strength >= 0.75 && pausedScroll.strength <= 1);
  assert.equal(pausedScroll.iters, 4);

  const phoneScroll = computeShockPlan({ ppt: 20, paused: true, isPhone: true, motionAlpha: 0.6, shut: false });
  assert.equal(phoneScroll.active, true);
  assert.ok(phoneScroll.strength >= 0.75);
  assert.equal(phoneScroll.iters, 3);

  // Phone budget caps iterations and stride.
  const phoneHigh = computeShockPlan({ ppt: 20, paused: true, isPhone: true });
  assert.equal(phoneHigh.iters, 5);
  assert.equal(phoneHigh.maxRadius, 7.5);
  assert.equal(phoneHigh.tensorScale, 14);
});

function createMockShockGL({ parallelCompile = false } = {}) {
  let nextId = 1;
  let compileDone = !parallelCompile;
  const events = {
    programsCompiled: 0,
    deletedPrograms: 0,
    deletedFbos: 0,
    deletedTextures: 0,
    deletedVaos: 0,
    fboAllocFormats: [],
    drawsByTag: new Map(),
    boundTargetFbo: null,
    linkStatusCalls: 0,
  };
  const uniformNames = new Map();
  let curProg = null;
  function tagShader(src) {
    for (const [k, v] of Object.entries(SHOCK_SHADERS)) if (v === src) return k;
    return 'unknown';
  }
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1, TEXTURE2: 0x84c2,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601, CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    RGBA16F: 0x881a, HALF_FLOAT: 0x140b, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004,
    getExtension: (n) => (parallelCompile && n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : null),
    createProgram: () => ({ id: nextId++, uniforms: [], tag: '' }),
    deleteProgram: () => { events.deletedPrograms++; },
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => {
      const matches = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)];
      s.uniforms = matches.map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => {
      if (s.uniforms) p.uniforms.push(...s.uniforms);
      if (s.type === gl.FRAGMENT_SHADER) p.tag = tagShader(s.src);
    },
    linkProgram: (p) => {
      events.programsCompiled++;
      p.uniforms = [...new Set(p.uniforms)];
      uniformNames.set(p, p.uniforms);
    },
    getProgramParameter: (p, pname) => {
      if (pname === 0x91B1) return compileDone;
      if (pname === gl.LINK_STATUS) { events.linkStatusCalls++; return true; }
      if (pname === gl.ACTIVE_UNIFORMS) return (uniformNames.get(p) || []).length;
      return 0;
    },
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    useProgram: (p) => { curProg = p; },
    createVertexArray: () => ({ id: nextId++ }),
    deleteVertexArray: () => { events.deletedVaos++; },
    bindVertexArray: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => { events.deletedTextures++; },
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texImage2D: (_t, _l, intFmt, w, h) => { events.fboAllocFormats.push([intFmt, w, h]); },
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => { events.deletedFbos++; },
    bindFramebuffer: (_t, fbo) => { events.boundTargetFbo = fbo; },
    framebufferTexture2D: () => {},
    viewport: () => {},
    clearColor: () => {},
    clear: () => {},
    disable: () => {},
    drawArrays: () => {
      const tag = curProg ? curProg.tag : 'unknown';
      events.drawsByTag.set(tag, (events.drawsByTag.get(tag) || 0) + 1);
    },
    uniform1i: () => {},
    uniform1f: (loc, val) => {
      if (loc) {
        events.uniform1fCalls ??= [];
        events.uniform1fCalls.push([curProg?.tag || '', loc.name, val]);
      }
    },
    uniform2f: () => {},
    uniform4f: () => {},
    uniformMatrix3fv: () => {},
  };
  return {
    gl,
    events,
    setCompileDone(v) { compileDone = v; },
  };
}

test('createFluidShockPass refuses non-float GPUs cleanly with zero allocations', () => {
  resetFlags();
  const env = createMockShockGL();
  const sharedVao = env.gl.createVertexArray();
  const shock = createFluidShockPass(env.gl, sharedVao, { isFloat: false });
  assert.equal(env.events.programsCompiled, 0);
  assert.equal(shock.beginScene(800, 600), false);
  assert.equal(env.events.fboAllocFormats.length, 0);
  shock.dispose();
  assert.equal(env.events.deletedVaos, 0);
});

test('createFluidShockPass lazily compiles velocity programs, runs RGBA16F passes across H/E/S, and frees owned resources', () => {
  resetFlags();
  assert.equal(flag('fluid.shockFilter'), true);

  const env = createMockShockGL();
  const sharedVao = env.gl.createVertexArray();
  const shock = createFluidShockPass(env.gl, sharedVao, { isFloat: true });
  assert.equal(env.events.programsCompiled, 4);
  assert.equal(shock.isReady(), true);

  assert.equal(shock.beginScene(800, 600), true);
  assert.deepEqual(env.events.fboAllocFormats, [
    [env.gl.RGBA16F, 800, 600],
    [env.gl.RGBA16F, 800, 600],
    [env.gl.RGBA16F, 400, 300],
    [env.gl.RGBA16F, 400, 300],
    [env.gl.RGBA16F, 200, 150],
  ]);

  const tex = { id: 999 };
  const cube = { id: 1000 };
  assert.equal(shock.renderVelocityH({
    velTex: tex, chartId: 0, uhp: [0, 1, 1, 0], center: [400, 300], rpx: 250, size: [800, 600],
    picToDom: [1, 0, 0, 0, 1, 0, 0, 0, 1], domCenter: [0, 0], domHalf: [0.96, 0.96],
  }), true);
  assert.equal(env.events.programsCompiled, 5);
  assert.equal(env.events.drawsByTag.get('SHOCK_VEL_H_FS'), 1);

  assert.equal(shock.renderVelocityE({
    velTex: tex, center: [400, 300], size: [800, 600], scaleE: 200,
    vi0: [1, 0, 0], vi1: [0, 1, 0], inv: [1, 0, 0, 1],
    euclidParam: [0, 0, 0, 0], riemannT: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  }), true);
  assert.equal(shock.renderVelocityS({
    velCubeTex: cube, sphereChart: 0, sphereScale: 1, center: [400, 300], rpx: 250, size: [800, 600],
    picToDom: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  }), true);
  assert.equal(env.events.programsCompiled, 7);

  // 6 iterations -> tensor/blur refreshed on it = 0 and it = 3 (2x tensor, 8x blur), 6x step, 1x blit when targetFbo: null
  env.events.drawsByTag.clear();
  const outTex = shock.apply({ wPx: 800, hPx: 600, strength: 1, iters: 6, maxRadius: 5, tensorScale: 14, targetFbo: null });
  assert.ok(outTex);
  assert.equal(env.events.drawsByTag.get('SHOCK_TENSOR_FS'), 2);
  assert.equal(env.events.drawsByTag.get('SHOCK_TENSOR_BLUR_FS'), 8);
  assert.equal(env.events.drawsByTag.get('SHOCK_STEP_FS'), 6);
  assert.equal(env.events.drawsByTag.get('SHOCK_BLIT_FS'), 1);
  assert.equal(env.events.boundTargetFbo, null);

  // Without targetFbo (for bloom input), skips extra blit pass.
  env.events.drawsByTag.clear();
  assert.equal(shock.beginScene(800, 600), true);
  assert.ok(shock.apply({ wPx: 800, hPx: 600, strength: 1, iters: 4, maxRadius: 4, tensorScale: 10 }));
  assert.equal(env.events.drawsByTag.get('SHOCK_TENSOR_FS'), 2);
  assert.equal(env.events.drawsByTag.get('SHOCK_TENSOR_BLUR_FS'), 8);
  assert.equal(env.events.drawsByTag.get('SHOCK_STEP_FS'), 4);
  assert.equal(env.events.drawsByTag.get('SHOCK_BLIT_FS') || 0, 0);

  setFlags({ 'fluid.shockFilter': false });
  assert.equal(shock.beginScene(800, 600), false);
  resetFlags();

  shock.dispose();
  assert.equal(env.events.deletedPrograms, 7);
  assert.equal(env.events.deletedFbos, 5);
  assert.equal(env.events.deletedTextures, 5);
  assert.equal(env.events.deletedVaos, 0);
});

test('createFluidShockPass keeps full-res scene FBOs, half-res tensor FBOs, and pools 2 sizes cleanly', () => {
  resetFlags();
  const env = createMockShockGL();
  const shock = createFluidShockPass(env.gl, env.gl.createVertexArray(), { isFloat: true });
  assert.equal(shock.beginScene(4266, 2834), true);
  assert.equal(env.events.fboAllocFormats.length, 5);
  const [sceneInFmt, sceneOutFmt, tenAFmt, tenBFmt, velFmt] = env.events.fboAllocFormats;
  assert.deepEqual(sceneInFmt, [env.gl.RGBA16F, 4266, 2834]);
  assert.deepEqual(sceneOutFmt, [env.gl.RGBA16F, 4266, 2834]);
  assert.deepEqual(tenAFmt, [env.gl.RGBA16F, 2133, 1417]);
  assert.deepEqual(tenBFmt, [env.gl.RGBA16F, 2133, 1417]);
  assert.ok(velFmt[1] <= tenAFmt[1] && velFmt[2] <= tenAFmt[2]);

  // Second size keeps both pooled; returning to 4266x2834 reuses without allocating; third size evicts oldest.
  env.events.fboAllocFormats.length = 0;
  assert.equal(shock.beginScene(800, 600), true);
  assert.equal(env.events.fboAllocFormats.length, 5);
  assert.equal(env.events.deletedFbos, 0);

  env.events.fboAllocFormats.length = 0;
  assert.equal(shock.beginScene(4266, 2834), true);
  assert.equal(env.events.fboAllocFormats.length, 0);

  assert.equal(shock.beginScene(1024, 768), true);
  assert.equal(env.events.deletedFbos, 5); // evicted 800x600 bundle

  shock.dispose();
  assert.equal(env.events.deletedFbos, 15); // 5 (800x600) + 5 (4266x2834) + 5 (1024x768)
});

test('createFluidShockPass respects parallel compile and forceSync on cold paused loads', () => {
  resetFlags();
  const env = createMockShockGL({ parallelCompile: true });
  const shock = createFluidShockPass(env.gl, null, { isFloat: true });
  assert.equal(env.events.linkStatusCalls, 0);
  assert.equal(shock.isReady(), false);
  assert.equal(shock.beginScene(640, 480, { forceSync: false }), false);
  assert.equal(env.events.linkStatusCalls, 0);

  // forceSync: true completes synchronously even before COMPLETION_STATUS_KHR becomes true.
  assert.equal(shock.beginScene(640, 480, { forceSync: true }), true);
  assert.equal(shock.isReady(), true);
  assert.equal(env.events.linkStatusCalls, 4);

  shock.dispose();
  assert.equal(env.events.deletedVaos, 1, 'disposes self-created VAO');
});

test('shock filter scales stride/tensor across zoom depths (z=4..32), conserves scroll (mAlpha > 0) strength, and keeps dark/light parity', () => {
  resetFlags();
  // 1. Zoom-depth scaling across ppt in [4, 8, 16, 24, 36]
  const ppts = [4, 8, 16, 24, 36];
  const plans = ppts.map((ppt) => computeShockPlan({ ppt, paused: true }));
  for (let i = 1; i < plans.length; i++) {
    assert.ok(plans[i].maxRadius >= plans[i - 1].maxRadius, `maxRadius non-decreasing from ppt=${ppts[i - 1]} to ${ppts[i]}`);
    assert.ok(plans[i].tensorScale >= plans[i - 1].tensorScale, `tensorScale non-decreasing from ppt=${ppts[i - 1]} to ${ppts[i]}`);
  }
  assert.ok(plans[3].maxRadius >= 12 && plans[4].maxRadius === 14, 'high-zoom desktop/tablet reaches 14px multi-scale stride');
  assert.ok(plans[4].tensorScale === 26, 'high-zoom desktop/tablet reaches 26px tensor smoothing');

  // 2. Scroll stability (mAlpha > 0): stays active with bounded 4-iter budget and >= 0.75 strength
  for (const mAlpha of [0, 0.15, 0.35, 0.6, 0.9, 1.0]) {
    const p = computeShockPlan({ ppt: 22, paused: true, motionAlpha: mAlpha, shut: false });
    assert.equal(p.active, true, `active at mAlpha=${mAlpha}`);
    assert.ok(p.strength >= 0.75, `strength stays >= 0.75 at mAlpha=${mAlpha} (got ${p.strength})`);
    assert.equal(p.iters, mAlpha > 0.15 ? 4 : 8, `iters bounded at mAlpha=${mAlpha}`);
    assert.equal(p.maxRadius, Math.min(14, 0.62 * 22));
  }

  // 3. Shader invariants: sub-stride monotonic ramp guard, stride-normalized edgeGate, curveBias guard, dark/light symmetry
  const stepSrc = SHOCK_SHADERS.SHOCK_STEP_FS;
  assert.ok(stepSrc.includes('0.5 * dn'), 'sub-stride monotonicity guard protects thin crisp features');
  assert.ok(stepSrc.includes('gNorm'), 'stride-normalized gradient gate prevents soft mist terracing');
  assert.ok(stepSrc.includes('tensorTangentAt') && stepSrc.includes('tDiff'), 'curved streamline tangent smoothing preserves contour continuity');
  assert.ok(!stepSrc.includes('lightIn('), 'inflection detection stays in display color space for dark/light parity');

  // 4. Mock-GL uniform verification for zoomed (maxRadius=14, tensorScale=26) vs mid (maxRadius=5, tensorScale=10)
  const env = createMockShockGL();
  const shock = createFluidShockPass(env.gl, env.gl.createVertexArray(), { isFloat: true });
  assert.equal(shock.beginScene(1600, 1200), true);
  shock.apply({ wPx: 1600, hPx: 1200, strength: 1, iters: 8, maxRadius: 14, tensorScale: 26 });
  const stepStrides = env.events.uniform1fCalls.filter(([tag, name]) => tag === 'SHOCK_STEP_FS' && name === 'uStride').map(([, , v]) => v);
  const tensorStrides = env.events.uniform1fCalls.filter(([tag, name]) => tag === 'SHOCK_TENSOR_FS' && name === 'uStride').map(([, , v]) => v);
  assert.equal(stepStrides.length, 8);
  assert.equal(stepStrides[0], 14);
  assert.equal(stepStrides[7], 1);
  assert.ok(tensorStrides[0] > 6 && tensorStrides[0] <= 10, `zoomed tensor stride scaled cleanly: ${tensorStrides[0]}`);
  shock.dispose();
});
