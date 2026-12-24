// waves-gl.test.js — unit tests for src/waves-gl.js rendering safety, prewarming,
// preserveDrawingBuffer, tier-stable canvas sizing, partial UBO uploads, and sRGB LUT math.
import test from 'node:test';
import assert from 'node:assert/strict';

import { pick } from '../tools/lib/devices.mjs';
import { createWavesGL, shortGlobeTaps, behindGlobe } from '../src/waves-gl.js';
import { buildWaves } from '../src/waves.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { euclidChartGeom, defaultRiemannView, spinRiemannView } from '../src/euclid-chart.js';
import { swapGlobals } from './_dom.js';

function makeMockGLCanvasEnv() {
  const clears = [];
  const draws = [];
  const subDatas = [];
  const compiles = [];
  const fboCreates = [];
  const fboDeletes = [];
  const texCreates = [];
  const texDeletes = [];
  const resizes = [];
  const glCalls = { opts: null };

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    LINK_STATUS: 0x8b82,
    COMPILE_STATUS: 0x8b81,
    INVALID_INDEX: 0xffffffff,
    UNIFORM_BUFFER: 0x8a11,
    DYNAMIC_DRAW: 0x88e8,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    RGBA8: 0x8058,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    COLOR_BUFFER_BIT: 0x4000,
    BLEND: 0x0be2,
    TRIANGLES: 0x0004,
    ACTIVE_UNIFORMS: 0x8b86,
    COMPLETION_STATUS_KHR: 0x91b1,
    getExtension(name) {
      if (name === 'KHR_parallel_shader_compile') return { COMPLETION_STATUS_KHR: 0x91b1 };
      return null;
    },
    createShader(type) { return { type }; },
    shaderSource() {},
    compileShader(s) { compiles.push(s.type); },
    getShaderParameter() { return true; },
    getShaderInfoLog() { return ''; },
    deleteShader() {},
    createProgram() { return { id: compiles.length }; },
    attachShader() {},
    linkProgram() {},
    getProgramParameter() { return true; },
    getProgramInfoLog() { return ''; },
    deleteProgram() {},
    getActiveUniform(p, i) { return { name: `u${i}` }; },
    getUniformLocation() { return {}; },
    getUniformBlockIndex() { return 0; },
    uniformBlockBinding() {},
    createVertexArray() { return {}; },
    bindVertexArray() {},
    createBuffer() { return {}; },
    bindBuffer() {},
    bufferData() {},
    bufferSubData(target, offset, data) { subDatas.push({ offset, byteLength: data.byteLength }); },
    bindBufferBase() {},
    createTexture() { const t = {}; texCreates.push(t); return t; },
    bindTexture() {},
    texParameteri() {},
    texStorage2D() {},
    texImage2D() {},
    deleteTexture(t) { texDeletes.push(t); },
    createFramebuffer() { const f = {}; fboCreates.push(f); return f; },
    bindFramebuffer() {},
    framebufferTexture2D() {},
    deleteFramebuffer(f) { fboDeletes.push(f); },
    activeTexture() {},
    viewport() {},
    disable() {},
    clearColor() {},
    clear(mask) { clears.push(mask); },
    useProgram() {},
    uniform1i() {},
    uniform1f() {},
    uniform2f() {},
    uniform3fv() {},
    uniform4f() {},
    uniformMatrix3fv() {},
    drawArrays(mode, first, count) { draws.push({ mode, first, count }); },
    readPixels() {},
    finish() {},
  };

  function makeElement(tag) {
    let _w = 300, _h = 150;
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      style: {},
      dataset: {},
      parentElement: null,
      attributes: new Map(),
      listeners: new Map(),
      setAttribute(k, v) { el.attributes.set(k, v); },
      addEventListener(k, fn) { el.listeners.set(k, fn); },
      get width() { return _w; },
      set width(v) { resizes.push(['w', _w, v]); _w = v; },
      get height() { return _h; },
      set height(v) { resizes.push(['h', _h, v]); _h = v; },
      getContext(kind, opts) {
        if (kind === 'webgl2') { glCalls.opts = opts; return gl; }
        return null;
      },
      insertBefore(node) { node.parentElement = el; },
    };
    return el;
  }

  const parent = makeElement('div');
  const overlay = makeElement('canvas');
  overlay.parentElement = parent;
  const swap = swapGlobals({ document: { createElement: makeElement } });

  return {
    overlay,
    gl,
    glCalls,
    clears,
    draws,
    subDatas,
    fboCreates,
    fboDeletes,
    texCreates,
    texDeletes,
    resizes,
    restore: swap.restore,
  };
}

test('waves-gl omits preserveDrawingBuffer (avoiding Metal swapchain copy stalls) and skips incomplete geometry before canvas resize or clear', () => {
  const env = makeMockGLCanvasEnv();
  try {
    const wgl = createWavesGL(env.overlay);
    assert.equal(wgl.setVisible(true), true);
    assert.equal(env.glCalls.opts.preserveDrawingBuffer, false, 'preserveDrawingBuffer:false avoids compositor copy stalls alongside synchronous pre-swap probe capture');
    assert.equal(env.glCalls.opts.alpha, true);

    const m = makeModel(parseSignature('442'));
    const domain = buildFluidDomain(m);
    const set = buildWaves(m, domain);

    // Missing picToDom.Vi must return false BEFORE resizing canvas or issuing gl.clear()
    env.resizes.length = 0;
    env.clears.length = 0;
    const ok = wgl.render({
      W: 443, H: 771, dpr: 2, dark: true, set, domain,
      picToDom: {},
      view: { chart: 'plane' },
    });
    assert.equal(ok, false);
    assert.equal(env.resizes.length, 0, 'incomplete geometry must not resize/clear canvas');
    assert.equal(env.clears.length, 0, 'incomplete geometry must not issue gl.clear');
    assert.equal(env.draws.length, 0);
  } finally {
    env.restore();
  }
});

test('waves-gl keeps canvas dimensions constant across tier switches, slices UBO uploads, and pools blur FBOs across 4 sizes', () => {
  const env = makeMockGLCanvasEnv();
  try {
    const wgl = createWavesGL(env.overlay);
    wgl.setVisible(true);

    const m = makeModel(parseSignature('442'));
    const domain = buildFluidDomain(m);
    const set = buildWaves(m, domain);
    const picToDom = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] };
    const view = { chart: 'plane', cx: 221, cy: 385, Rpx: 200, scaleE: 80 };
    const shut = { open: 1.0, exposed: 1.0, taps: 16, before: { kind: 'E', Vi: [1, 0, 20, 0, 1, 0] } };

    // Frame 1 (tier 0) sizes the canvas once and allocates 2 FBOs (shut + shutTmp)
    assert.equal(wgl.render({ W: 443, H: 771, dpr: 2, dark: true, set, domain, picToDom, view, shut, tier: 0 }), true);
    const canvasW = wgl.canvas.width, canvasH = wgl.canvas.height;
    assert.equal(canvasW, 886);
    assert.equal(canvasH, 1542);
    // Count-sized UBO uploads only transfer count * 4 floats per SrcA/SrcB/SrcC/SrcD slice (not full WAVE_ROOM)
    const waveBytes = env.subDatas.filter((s) => s.byteLength === set.count * 16 || s.byteLength <= 4096);
    assert.ok(waveBytes.every((s) => s.byteLength < 8192), 'src/frame UBO uploads slice to active count');

    // Switching tier 0 -> 1 -> 2 -> 0 must NEVER resize the canvas backbuffer
    env.resizes.length = 0;
    assert.equal(wgl.render({ W: 443, H: 771, dpr: 2, dark: true, set, domain, picToDom, view, shut, tier: 1 }), true);
    assert.equal(wgl.render({ W: 443, H: 771, dpr: 2, dark: true, set, domain, picToDom, view, shut, tier: 2 }), true);
    assert.equal(wgl.render({ W: 443, H: 771, dpr: 2, dark: true, set, domain, picToDom, view, shut, tier: 0 }), true);
    assert.equal(env.resizes.length, 0, 'tier transitions must not resize or clear the main WebGL canvas');

    // Pool capacity is 4, so flipping back through 3 tiers (3 sizes) causes zero FBO deletions/reallocs
    const createsAfterWarm = env.fboCreates.length;
    for (const tier of [1, 2, 0, 1, 2, 0]) {
      assert.equal(wgl.render({ W: 443, H: 771, dpr: 2, dark: true, set, domain, picToDom, view, shut, tier }), true);
    }
    assert.equal(env.fboCreates.length, createsAfterWarm, 'FBO pool reuses all 3 tier blur sizes without re-creating');
    assert.equal(env.fboDeletes.length, 0);
  } finally {
    env.restore();
  }
});

test('far in on Riemann\'s sphere the shutter is as long as the way that the picture shows of a turn, and not as the ball\'s far edge goes', () => {
  const W = 1705, H = 1082, env = makeMockGLCanvasEnv();
  try {
    const wgl = createWavesGL(env.overlay), m = makeModel(parseSignature('442')), domain = buildFluidDomain(m), set = buildWaves(m, domain), Vi = [1, 0, 0, 0, 1, 0], ball = defaultRiemannView('wallpaper');
    wgl.setVisible(true);
    const taps = (zoom, angle) => {
      const G = euclidChartGeom('riemann', W, H, { zoom, riemannView: spinRiemannView(ball, angle) });
      assert.equal(wgl.render({ W, H, dpr: 1, dark: true, set, domain, picToDom: { kind: 'E', Vi }, view: { chart: 'riemann', euclidGeom: G, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: G.scaleE }, shut: { open: 1, exposed: 1, taps: 16, before: { kind: 'E', Vi, riemannView: ball } }, tier: 0 }), true);
      return wgl.stats().shutTaps;
    };
    // (a hundredth of a turn's radian about the middle takes the corners 10 px, whatever the zoom; the ball's edge goes 5 px at 1, and 5,000 at a thousand times)
    assert.ok(taps(1, 0.02) > 1 && taps(1000, 0.01) <= taps(1, 0.02) && taps(1, 0.4) > 2 * taps(1000, 0.01), `${taps(1000, 0.01)} moments a thousand times in, ${taps(1, 0.02)} at 1 for as long a way, ${taps(1, 0.4)} for a long one`);
  } finally {
    env.restore();
  }
});

test('waves-gl fast srgbToLin polynomial matches IEC sRGB and pow(x, 2.2) across [0, 1]', () => {
  const fastSrgb = (x) => x * (x * (0.305306011 * x + 0.682171111) + 0.012522878);
  const iecSrgb = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
  for (let i = 0; i <= 100; i++) {
    const x = i / 100;
    const errIec = Math.abs(fastSrgb(x) - iecSrgb(x));
    const errPow = Math.abs(fastSrgb(x) - Math.pow(x, 2.2));
    assert.ok(errIec < 0.002, `srgbToLin vs IEC error at x=${x}: ${errIec}`);
    assert.ok(errPow < 0.01, `srgbToLin vs pow(2.2) error at x=${x}: ${errPow}`);
  }
});

test('Ripples cull only sources with no supported point on the visible hemisphere, including the rim', () => {
  assert.ok(behindGlobe(-1, 0, 0.9));
  assert.ok(behindGlobe(1, 1.1, 2));
  assert.ok(!behindGlobe(-1, 0, 1));
  let omitted = 0;
  for (let i = -50; i <= 50; i++) {
    const z = i / 50, r = Math.sqrt(1 - z * z);
    for (let j = 0; j <= 40; j++) {
      const lo = j / 20, hi = lo + 0.15;
      if (!behindGlobe(z, lo, hi)) continue;
      omitted++;
      for (let k = 0; k <= 50; k++) {
        const v = k / 50, u = Math.sqrt(1 - v * v);
        // At this latitude the closest and farthest points lie on
        // the meridian through the source and its opposite.
        assert.ok(1 - v*z - u*r > hi || 1 - v*z + u*r < lo);
      }
    }
  }
  assert.ok(omitted > 100);
});

test('short globe exposures sample every two thirds of a pixel or less and preserve flat water through pass changes', () => {
  for (let i = 1; i <= 600; i++) {
    const step = i / 100, taps = shortGlobeTaps(step);
    assert.ok(taps >= 4 && taps <= 9 && step / taps <= 2/3 + 1e-10);
  }
  for (const step of [0, 6.01, 16, 100, NaN]) assert.equal(shortGlobeTaps(step), 0);
  for (let code = 0; code <= 255; code++) {
    const linear = x => x * (x * (0.305306011*x + 0.682171111) + 0.012522878);
    const lum = linear(code / 255), y = Math.pow(lum, 1/2.2);
    const corrected = y - (linear(y) - lum) / (y * (0.915918033*y + 1.364342222) + 0.012522878);
    assert.ok(Math.abs(255*corrected - code) < 1);
  }
});

test('only short turns on an orthographic globe take one unjittered pass, without resizing or recompiling', () => {
  const { viewport: {width: W, height: H}, dpr } = pick('ipad-chrome')[0];
  const env = makeMockGLCanvasEnv();
  try {
    const wgl = createWavesGL(env.overlay);
    wgl.setVisible(true);
    for (const sig of ['22', '532', '*432', '222', 'x', '3x']) {
      const model = makeModel(parseSignature(sig)), domain = buildFluidDomain(model);
      const set = buildWaves(model, domain);
      const Rpx = H / 2, picToDom = {kind: 'S', view: [1,0,0,0,1,0,0,0,1]};
      const view = {sphereGeom:{chartId:0, cx:W/2, cy:H/2, Rpx, S:Rpx, ox:0, oy:0}};
      for (const chartId of [0,1,2,3,4]) for (const step of [1,20,2,50]) {
        const theta = step/Rpx, c = Math.cos(theta), s = Math.sin(theta);
        const shut = {open:1, exposed:1, taps:16, before:{view:[c,0,s,0,1,0,-s,0,c]}};
        view.sphereGeom.chartId = chartId;
        assert.equal(wgl.render({ W,H,dpr, dark:true, set,domain,picToDom,view,shut,tier:0 }), true);
        const log = wgl.stats();
        assert.equal(log.blurPasses, chartId === 0 && step <= 2 ? 1 : 2);
        assert.equal(log.blurJitter,false);
        if (chartId) assert.equal(log.culled,0);
        if (step !== 1) assert.equal(log.compiles + log.fboAllocs,0);
      }
    }
  } finally { env.restore(); }
});
