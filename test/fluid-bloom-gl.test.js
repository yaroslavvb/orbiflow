// fluid-bloom-gl.test.js — unit & mock-WebGL2 tests for the Pavel Dobryakov-style fluid bloom pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import {
  BLOOM_SHADERS,
  computeBloomMipSizes,
  createFluidBloomPass,
} from '../src/fluid-bloom-gl.js';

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

test('BLOOM_SHADERS are valid GLSL ES 3.00 and protect light-mode #f3faf8 ground', () => {
  const entries = Object.entries(BLOOM_SHADERS).filter(([k]) => k.endsWith('_VS') || k.endsWith('_FS'));
  assert.equal(entries.length, 5);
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
  assert.ok(BLOOM_SHADERS.BLOOM_PREFILTER_FS.includes('smoothstep(0.06, 0.22, length(col - vec3(0.953, 0.980, 0.973)))'));
  assert.ok(BLOOM_SHADERS.BLOOM_PREFILTER_FS.includes('uniform vec2 uSrcTexelSize;'));
  assert.ok(BLOOM_SHADERS.BLOOM_PREFILTER_FS.includes('prefilterTap'));
  assert.ok(BLOOM_SHADERS.BLOOM_COMPOSITE_FS.includes('vec4(outRgb, s.a)'));
  assert.ok(BLOOM_SHADERS.BLOOM_COMPOSITE_FS.includes('uniform vec2 uBloomTexelSize;'));
});

test('computeBloomMipSizes builds 4 half-res mip levels and caps <= 256 on phones', () => {
  const desk = computeBloomMipSizes(2560, 1600, false);
  assert.deepEqual(desk, [
    { w: 1280, h: 800 },
    { w: 640, h: 400 },
    { w: 320, h: 200 },
    { w: 160, h: 100 },
  ]);
  const phone = computeBloomMipSizes(1170, 2532, true);
  assert.equal(phone.length, 4);
  assert.ok(phone[0].w <= 256 && phone[0].h <= 256, `phone mip0 capped <= 256: ${JSON.stringify(phone[0])}`);
  assert.equal(phone[0].h, 256);
  const tablet = computeBloomMipSizes(2732, 2048, false, true);
  assert.equal(tablet[0].w, 512);
  assert.ok(tablet[0].h <= 512, `tablet mip0 capped <= 512: ${JSON.stringify(tablet[0])}`);
});

function createMockBloomGL() {
  let nextId = 1;
  const events = {
    programsCompiled: 0,
    deletedPrograms: 0,
    deletedFbos: 0,
    deletedTextures: 0,
    deletedVaos: 0,
    fboAllocSizes: [],
    drawsByTag: new Map(),
    uniformHistory: [],
    blendCalls: [],
    boundTargetFbo: null,
  };
  const uniformNames = new Map();
  let curProg = null;
  function tagShader(src) {
    for (const [k, v] of Object.entries(BLOOM_SHADERS)) if (v === src) return k;
    return 'unknown';
  }
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601, CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    RGBA8: 0x8058, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004, ONE: 1, CONSTANT_COLOR: 0x8001,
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
    getProgramParameter: (p, pname) => (pname === gl.LINK_STATUS ? true : pname === gl.ACTIVE_UNIFORMS ? (uniformNames.get(p) || []).length : 0),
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
    texImage2D: (_t, _l, _int, w, h) => { events.fboAllocSizes.push([w, h]); },
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => { events.deletedFbos++; },
    bindFramebuffer: (_t, fbo) => { events.boundTargetFbo = fbo; },
    framebufferTexture2D: () => {},
    viewport: () => {},
    clearColor: () => {},
    clear: () => {},
    enable: (cap) => { if (cap === gl.BLEND) events.blendCalls.push('enable'); },
    disable: (cap) => { if (cap === gl.BLEND) events.blendCalls.push('disable'); },
    blendColor: () => {},
    blendFunc: () => {},
    drawArrays: () => {
      const tag = curProg ? curProg.tag : 'unknown';
      events.drawsByTag.set(tag, (events.drawsByTag.get(tag) || 0) + 1);
    },
    uniform1i: () => {},
    uniform2f: (loc, x, y) => {
      if (loc) events.uniformHistory.push([loc.name, [x, y]]);
    },
    uniform1f: (loc, val) => {
      if (loc) events.uniformHistory.push([loc.name, val]);
    },
  };
  return { gl, events };
}

test('createFluidBloomPass manages sceneFbo, 4-level mip pyramid, dark/light intensities, and flag toggling', () => {
  resetFlags();
  assert.equal(flag('fluid.bloom'), true);

  const env = createMockBloomGL();
  const sharedVao = env.gl.createVertexArray();
  const bloom = createFluidBloomPass(env.gl, sharedVao, { isPhone: false });
  assert.equal(env.events.programsCompiled, 4);

  assert.equal(bloom.beginScene(1024, 768), true);
  assert.deepEqual(env.events.fboAllocSizes, [
    [1024, 768],
    [512, 384],
    [256, 192],
    [128, 96],
    [64, 48],
  ]);
  const sf = bloom.sceneFbo();
  assert.equal(sf.w, 1024);
  assert.equal(sf.h, 768);
  assert.equal(bloom.sceneTex(), sf.tex);
  assert.equal(env.events.boundTargetFbo, sf.fbo);

  // Dark mode composite
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 1024, hPx: 768, intensityScale: 1.0 }), true);
  assert.equal(env.events.drawsByTag.get('BLOOM_PREFILTER_FS'), 1);
  assert.equal(env.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS'), 3);
  assert.equal(env.events.drawsByTag.get('BLOOM_UPSAMPLE_FS'), 3);
  assert.equal(env.events.drawsByTag.get('BLOOM_COMPOSITE_FS'), 1);
  assert.equal(env.events.boundTargetFbo, null);
  assert.equal(env.events.blendCalls.at(-1), 'disable');

  const darkIntensity = env.events.uniformHistory.find(([n]) => n === 'uIntensity')[1];
  const darkThresh = env.events.uniformHistory.find(([n]) => n === 'uThreshold')[1];
  const darkKnee = env.events.uniformHistory.find(([n]) => n === 'uKnee')[1];
  assert.ok(Math.abs(darkIntensity - 0.36) < 1e-6);
  assert.ok(Math.abs(darkThresh - 0.34) < 1e-6);
  assert.ok(Math.abs(darkKnee - 0.25) < 1e-6);

  // Same-size second frame reuses all 5 FBOs with zero reallocations
  env.events.fboAllocSizes.length = 0;
  env.events.uniformHistory.length = 0;
  assert.equal(bloom.beginScene(1024, 768), true);
  assert.equal(env.events.fboAllocSizes.length, 0);
  assert.equal(bloom.endAndComposite({ dark: false, wPx: 1024, hPx: 768, intensityScale: 0.5 }), true);
  const lightIntensity = env.events.uniformHistory.find(([n]) => n === 'uIntensity')[1];
  assert.ok(Math.abs(lightIntensity - 0.05) < 1e-6, 'light mode uses 0.10 * intensityScale');

  // Resizing to a second size pools the first cleanly; returning to the first reuses it with 0 allocs; a third evicts the LRU entry
  assert.equal(bloom.beginScene(800, 600), true);
  assert.equal(env.events.deletedFbos, 0);
  assert.equal(env.events.deletedTextures, 0);
  assert.equal(bloom.sceneFbo().w, 800);

  env.events.fboAllocSizes.length = 0;
  assert.equal(bloom.beginScene(1024, 768), true);
  assert.equal(env.events.fboAllocSizes.length, 0);

  assert.equal(bloom.beginScene(640, 480), true);
  assert.equal(env.events.deletedFbos, 5); // evicted 800x600
  assert.equal(env.events.deletedTextures, 5);
  assert.equal(bloom.beginScene(800, 600), true); // restore 800x600 for rest of test
  assert.equal(env.events.deletedFbos, 10); // evicted 1024x768

  // Motion surrogate: motionAlpha > 0.35 drops to 2 mip levels and smoothly attenuates intensity (1 - 0.65 * motionAlpha)
  env.events.drawsByTag.clear();
  env.events.uniformHistory.length = 0;
  assert.equal(bloom.beginScene(800, 600), true);
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 800, hPx: 600, intensityScale: 1.0, motionAlpha: 1.0 }), true);
  assert.equal(env.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS'), 1, '2-level bloom runs only 1 downsample pass');
  assert.equal(env.events.drawsByTag.get('BLOOM_UPSAMPLE_FS'), 1, '2-level bloom runs only 1 upsample pass');
  const motionIntensity = env.events.uniformHistory.find(([n]) => n === 'uIntensity')[1];
  assert.ok(Math.abs(motionIntensity - 0.36 * 0.35) < 1e-6, `expected 0.126, got ${motionIntensity}`);

  // Flag off returns false from beginScene
  setFlags({ 'fluid.bloom': false });
  assert.equal(bloom.beginScene(800, 600), false);

  bloom.dispose();
  assert.equal(env.events.deletedPrograms, 4);
  assert.equal(env.events.deletedFbos, 20);
  assert.equal(env.events.deletedTextures, 20);
  assert.equal(env.events.deletedVaos, 0);
  resetFlags();
});

test('createFluidBloomPass uses KHR_parallel_shader_compile non-blockingly and caps high-motion levels to 2', () => {
  resetFlags();
  const env = createMockBloomGL();
  let compileDone = false;
  let linkStatusCalls = 0;
  const origExt = env.gl.getExtension ? env.gl.getExtension.bind(env.gl) : () => null;
  const origParam = env.gl.getProgramParameter.bind(env.gl);
  env.gl.getExtension = (n) => (n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : origExt(n));
  env.gl.getProgramParameter = (p, pn) => {
    if (pn === 0x91B1) return compileDone;
    if (pn === env.gl.LINK_STATUS) linkStatusCalls++;
    return origParam(p, pn);
  };
  const vao = env.gl.createVertexArray();
  const bloom = createFluidBloomPass(env.gl, vao, { isPhone: false });
  assert.equal(linkStatusCalls, 0, 'does not block on LINK_STATUS at creation when KHR_parallel_shader_compile is present');
  assert.equal(bloom.isReady(), false);
  assert.equal(bloom.beginScene(1024, 768), false, 'skips bloom FBO bind until async shaders complete');
  assert.equal(linkStatusCalls, 0, 'never queries LINK_STATUS while COMPLETION_STATUS_KHR is false');

  compileDone = true;
  assert.equal(bloom.beginScene(1024, 768), true, 'becomes ready immediately once async shaders complete');
  assert.equal(linkStatusCalls, 4);

  // Explicit levels: 4 is still clamped to 2 when motionAlpha > 0.35
  env.events.drawsByTag.clear();
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 1024, hPx: 768, levels: 4, motionAlpha: 0.8 }), true);
  assert.equal(env.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS'), 1);
  assert.equal(env.events.drawsByTag.get('BLOOM_UPSAMPLE_FS'), 1);

  // Fast single-mip bloom (mobile/tablet motion) skips downsample + upsample FBO passes cleanly
  env.events.drawsByTag.clear();
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 1024, hPx: 768, levels: 2, motionAlpha: 0.5, fast: true }), true);
  assert.equal(env.events.drawsByTag.get('BLOOM_PREFILTER_FS'), 1);
  assert.equal(env.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS') || 0, 0);
  assert.equal(env.events.drawsByTag.get('BLOOM_UPSAMPLE_FS') || 0, 0);
  assert.equal(env.events.drawsByTag.get('BLOOM_COMPOSITE_FS'), 1);

  // ensureTargets() prepares FBOs without overwriting the caller's sceneTex override.
  assert.equal(bloom.ensureTargets(1280, 960), true);
  assert.equal(bloom.sceneFbo().w, 1280);
  assert.equal(bloom.sceneFbo().h, 960);
  const customTex = { id: 4242 };
  const boundUnits = [];
  const origBindTex = env.gl.bindTexture;
  env.gl.bindTexture = (_target, tex) => { boundUnits.push(tex); };
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 1280, hPx: 960, levels: 2, sceneTex: customTex }), true);
  env.gl.bindTexture = origBindTex;
  assert.ok(boundUnits.includes(customTex), 'endAndComposite reads the provided sceneTex override');

  bloom.dispose();
  assert.equal(env.events.deletedPrograms, 4);
  resetFlags();
});

test('large touch canvases keep 2-level bloom pyramid under fast/motion and bind anti-aliased prefilter & composite tent uniforms', () => {
  resetFlags();
  const env = createMockBloomGL();
  const vao = env.gl.createVertexArray();
  const bloom = createFluidBloomPass(env.gl, vao, { isPhone: false, isTouch: true });

  // iPad Chrome dimensions: 2752x1788 -> mip0 capped at 512x333 (stride ~5.38x)
  assert.equal(bloom.beginScene(2752, 1788), true);
  env.events.drawsByTag.clear();
  env.events.uniformHistory.length = 0;
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 2752, hPx: 1788, levels: 2, motionAlpha: 0.9, fast: true }), true);
  assert.equal(env.events.drawsByTag.get('BLOOM_PREFILTER_FS'), 1);
  assert.equal(env.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS'), 1, 'tablet keeps 2-level downsample instead of single unblurred mip');
  assert.equal(env.events.drawsByTag.get('BLOOM_UPSAMPLE_FS'), 1, 'tablet keeps 2-level upsample instead of single unblurred mip');
  assert.equal(env.events.drawsByTag.get('BLOOM_COMPOSITE_FS'), 1);

  const srcTexel = env.events.uniformHistory.find(([n]) => n === 'uSrcTexelSize')[1];
  assert.ok(Math.abs(srcTexel[0] - 1 / 2752) < 1e-9 && Math.abs(srcTexel[1] - 1 / 1788) < 1e-9, 'prefilter receives scene texel size');
  const bloomTent = env.events.uniformHistory.find(([n]) => n === 'uBloomTexelSize')[1];
  assert.ok(Math.abs(bloomTent[0] - 0.5 / 512) < 1e-9 && Math.abs(bloomTent[1] - 0.5 / 333) < 1e-9, 'coarse tablet bloom enables composite tent');

  // Non-coarse 2x multi-level desktop keeps composite tent disabled (0, 0)
  const deskEnv = createMockBloomGL();
  const deskBloom = createFluidBloomPass(deskEnv.gl, deskEnv.gl.createVertexArray(), { isPhone: false, isTouch: false });
  assert.equal(deskBloom.beginScene(1024, 768), true);
  deskEnv.events.uniformHistory.length = 0;
  assert.equal(deskBloom.endAndComposite({ dark: true, wPx: 1024, hPx: 768, levels: 4, motionAlpha: 0 }), true);
  const deskTent = deskEnv.events.uniformHistory.find(([n]) => n === 'uBloomTexelSize')[1];
  assert.deepEqual(deskTent, [0, 0], '2x multi-level bloom keeps single-tap composite');

  // Single-mip phone motion enables composite tent as well
  const phoneEnv = createMockBloomGL();
  const phoneBloom = createFluidBloomPass(phoneEnv.gl, phoneEnv.gl.createVertexArray(), { isPhone: true, isTouch: true });
  assert.equal(phoneBloom.beginScene(842, 842), true);
  phoneEnv.events.uniformHistory.length = 0;
  phoneEnv.events.drawsByTag.clear();
  assert.equal(phoneBloom.endAndComposite({ dark: true, wPx: 842, hPx: 842, levels: 2, motionAlpha: 0.6, fast: true }), true);
  assert.equal(phoneEnv.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS') || 0, 0);
  const phoneTent = phoneEnv.events.uniformHistory.find(([n]) => n === 'uBloomTexelSize')[1];
  assert.ok(phoneTent[0] > 0 && phoneTent[1] > 0, 'single-mip phone bloom enables composite tent');

  bloom.dispose();
  deskBloom.dispose();
  phoneBloom.dispose();
  resetFlags();
});
