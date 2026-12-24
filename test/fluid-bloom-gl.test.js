// fluid-bloom-gl.test.js — unit & mock-WebGL2 tests for the Pavel Dobryakov-style fluid bloom pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import {
  BLOOM_SHADERS,
  computeBloomMipSizes,
  createFluidBloomPass,
} from '../src/fluid-bloom-gl.js';

import { createMockGl, checkBalanced as _checkBalanced } from './_gl-mock.js';
import { deviceView } from '../src/device-profile.js';

const checkBalanced = (src, name) => _checkBalanced(src, name, assert);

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
  const { gl, events } = createMockGl({
    shaders: [BLOOM_SHADERS],
    without: ['getExtension', 'getUniformBlockIndex', 'uniformBlockBinding', 'checkFramebufferStatus'],
    own: (_gl, ev) => {
      ev.fboAllocSizes = [];
      ev.uniformHistory = [];
      ev.blendCalls = [];
      ev.boundTargetFbo = null;
      return {
        texImage2D: (_t, _l, _int, w, h) => { ev.fboAllocSizes.push([w, h]); },
        bindFramebuffer: (_t, fbo) => { ev.boundTargetFbo = fbo; },
        enable: (cap) => { if (cap === _gl.BLEND) ev.blendCalls.push('enable'); },
        disable: (cap) => { if (cap === _gl.BLEND) ev.blendCalls.push('disable'); },
        uniform1i: () => {},
        uniform2f: (loc, x, y) => { if (loc) ev.uniformHistory.push([loc.name, [x, y]]); },
        uniform1f: (loc, val) => { if (loc) ev.uniformHistory.push([loc.name, val]); },
      };
    },
  });
  return { gl, events };
}

test('createFluidBloomPass manages sceneFbo, 4-level mip pyramid, dark/light intensities, and flag toggling', () => {
  resetFlags();
  assert.equal(flag('fluid.bloom'), true);

  const env = createMockBloomGL();
  const sharedVao = env.gl.createVertexArray();
  const bloom = createFluidBloomPass(env.gl, sharedVao);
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

  // The glow of a moving picture is the glow it has at rest, as strong and of as many mips: the pass has no word for motion
  env.events.drawsByTag.clear();
  env.events.uniformHistory.length = 0;
  assert.equal(bloom.beginScene(800, 600), true);
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 800, hPx: 600, intensityScale: 1.0, motionAlpha: 1.0 }), true);
  assert.equal(env.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS'), 3, 'as many mips in motion as at rest');
  assert.equal(env.events.drawsByTag.get('BLOOM_UPSAMPLE_FS'), 3, 'as many mips in motion as at rest');
  const motionIntensity = env.events.uniformHistory.find(([n]) => n === 'uIntensity')[1];
  assert.ok(Math.abs(motionIntensity - 0.36) < 1e-6, `as strong in motion as at rest: expected 0.36, got ${motionIntensity}`);

  // On the light ground a smear makes more light of the same glow, and it is divided by as much; on the dark one it is not
  const glowOf = (o) => { env.events.uniformHistory.length = 0; bloom.beginScene(800, 600); bloom.endAndComposite({ wPx: 800, hPx: 600, ...o }); return env.events.uniformHistory.find(([n]) => n === 'uIntensity')[1]; };
  const light = [0, 0.02, 0.1, 0.6, 1e6].map((smear) => glowOf({ dark: false, smear }));
  assert.ok(Math.abs(light[0] - 0.10) < 1e-9, 'a picture at rest has its whole glow');
  for (let i = 1; i < light.length; i++) assert.ok(light[i] < light[i - 1] && light[i] > 0.10 / 1.86, `the longer the smear, the less of it: ${light}`);
  assert.ok(Math.abs(glowOf({ dark: true, smear: 0.6 }) - 0.36) < 1e-9);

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

test('createFluidBloomPass uses KHR_parallel_shader_compile non-blockingly, and one mip where the pass is a fast one', () => {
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
  const bloom = createFluidBloomPass(env.gl, vao);
  assert.equal(linkStatusCalls, 0, 'does not block on LINK_STATUS at creation when KHR_parallel_shader_compile is present');
  assert.equal(bloom.isReady(), false);
  assert.equal(bloom.beginScene(1024, 768), false, 'skips bloom FBO bind until async shaders complete');
  assert.equal(linkStatusCalls, 0, 'never queries LINK_STATUS while COMPLETION_STATUS_KHR is false');

  compileDone = true;
  assert.equal(bloom.beginScene(1024, 768), true, 'becomes ready immediately once async shaders complete');
  assert.equal(linkStatusCalls, 4);

  // Fast single-mip bloom (a phone at a lowered level) skips downsample + upsample FBO passes cleanly
  env.events.drawsByTag.clear();
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 1024, hPx: 768, levels: 2, fast: true }), true);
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

test('large touch canvases keep 2-level bloom pyramid under a fast pass and bind anti-aliased prefilter & composite tent uniforms', () => {
  resetFlags();
  const env = createMockBloomGL();
  const vao = env.gl.createVertexArray();
  const bloom = createFluidBloomPass(env.gl, vao, { dev: deviceView({ isTouch: true }) });

  // iPad Chrome dimensions: 2752x1788 -> mip0 capped at 512x333 (stride ~5.38x)
  assert.equal(bloom.beginScene(2752, 1788), true);
  env.events.drawsByTag.clear();
  env.events.uniformHistory.length = 0;
  assert.equal(bloom.endAndComposite({ dark: true, wPx: 2752, hPx: 1788, levels: 2, fast: true }), true);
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
  const deskBloom = createFluidBloomPass(deskEnv.gl, deskEnv.gl.createVertexArray());
  assert.equal(deskBloom.beginScene(1024, 768), true);
  deskEnv.events.uniformHistory.length = 0;
  assert.equal(deskBloom.endAndComposite({ dark: true, wPx: 1024, hPx: 768, levels: 4 }), true);
  const deskTent = deskEnv.events.uniformHistory.find(([n]) => n === 'uBloomTexelSize')[1];
  assert.deepEqual(deskTent, [0, 0], '2x multi-level bloom keeps single-tap composite');

  // The single mip of a phone at a lowered level enables composite tent as well
  const phoneEnv = createMockBloomGL();
  const phoneBloom = createFluidBloomPass(phoneEnv.gl, phoneEnv.gl.createVertexArray(), { dev: deviceView({ isPhone: true, isTouch: true }) });
  assert.equal(phoneBloom.beginScene(842, 842), true);
  phoneEnv.events.uniformHistory.length = 0;
  phoneEnv.events.drawsByTag.clear();
  assert.equal(phoneBloom.endAndComposite({ dark: true, wPx: 842, hPx: 842, levels: 2, fast: true }), true);
  assert.equal(phoneEnv.events.drawsByTag.get('BLOOM_DOWNSAMPLE_FS') || 0, 0);
  const phoneTent = phoneEnv.events.uniformHistory.find(([n]) => n === 'uBloomTexelSize')[1];
  assert.ok(phoneTent[0] > 0 && phoneTent[1] > 0, 'single-mip phone bloom enables composite tent');

  bloom.dispose();
  deskBloom.dispose();
  phoneBloom.dispose();
  resetFlags();
});
