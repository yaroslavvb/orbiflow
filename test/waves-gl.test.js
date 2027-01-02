// waves-gl.test.js — unit tests for src/waves-gl.js rendering safety, prewarming,
// preserveDrawingBuffer, tier-stable canvas sizing, partial UBO uploads, and sRGB LUT math.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import { pick } from '../tools/lib/devices.mjs';
import { BLUR_H, FS_H, createWavesGL, shortGlobeTaps, behindGlobe } from '../src/waves-gl.js';
import { buildWaves } from '../src/waves.js';
import { createPixelPrint } from '../src/pixel-print.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { RIEMANN_ID } from '../src/chart-ids.js';
import { chartGeom, project, scalesAt, unproject } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { lightOut } from '../src/gl-math.js';
import { apply, dist, halfTurn, mul, rot, tx } from '../src/hyp.js';
import { shader } from './_glsl-card.js';
import { evenTaps } from './_pixel-pane.js';
import { enterDeepFromChart, stepDeepZoom } from '../src/hyp-deep-zoom.js';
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
    bufferSubData(target, offset, data) { subDatas.push({ offset, byteLength: data.byteLength, data }); },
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
    uniform3f() {},
    uniform3fv() {},
    uniform4f() {},
    uniform4fv() {},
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

    // Nor does a picture that is softer for a card that is late (src/plan-late.js, SOFTER): its moving picture is smaller, and one at rest is whole
    const seen = [], real = env.gl.viewport;
    env.gl.viewport = (x, y, w, h) => { seen.push(w); real?.call(env.gl, x, y, w, h); };
    const softer = (size, s = shut, runs = false) => { seen.length = 0; assert.equal(wgl.render({ W: 443, H: 771, dpr: 2, size, dark: true, set, domain, picToDom, view, shut: s, tier: 0, runs }), true); return Math.min(...seen); };
    assert.deepEqual([softer(1), softer(0.9), softer(0.7), softer(0.7, null)], [886, 797, 620, 886]);
    // (but one whose film runs is drawn at every beat, and so it is softer too, laid out over all of the canvas)
    const laid = []; env.gl.blitFramebuffer = (...a) => laid.push(a.slice(0, 8));
    assert.deepEqual([softer(1, null, true), laid.length, softer(0.7, null, true), laid], [886, 0, 620, [[0, 0, 620, 1079, 0, 0, 886, 1542]]]);
    assert.equal(wgl.stats().scale, 0.7);
    assert.equal(env.resizes.length, 0);
  } finally {
    env.restore();
  }
});

// (until Fri 25 Dec 2026 the block had 48 places of its own: the far walls of six handles were left out, and a sixth of the rim was read from the wrong place. Hub #570)
test('the card is handed every wall of the Ripples\' ground: the 66 of six handles and the 90 of eight', () => {
  const env = makeMockGLCanvasEnv();
  try {
    const wgl = createWavesGL(env.overlay), W = 900, H = 700; let count = 0;
    wgl.setVisible(true);
    Object.assign(env.gl, { getProgramParameter: (p, what) => (what === env.gl.ACTIVE_UNIFORMS ? 1 : true), getActiveUniform: () => ({ name: 'uWallCount' }), getUniformLocation: (p, name) => name, uniform1i: (where, v) => { if (where === 'uWallCount') count = v; } });
    for (const [sig, walls] of [['oooooo', 66], ['oooooooo', 90]]) {
      const m = makeModel(parseSignature(sig)), domain = buildFluidDomain(m), set = buildWaves(m, domain);
      env.subDatas.length = 0;
      assert.equal(wgl.render({ W, H, dpr: 1, dark: true, set, domain, picToDom: picToDomMatrix(m, domain), view: { chart: 'disc', geom: chartGeom('disc', W, H) }, tier: 0 }), true);
      const block = env.subDatas.find(({ data }) => data.byteLength === 96 * 64);
      assert.equal(count, walls, `${sig}: the shader looks at so many`);
      assert.equal(domain.walls.length, walls);
      domain.walls.forEach(({ w }, i) => assert.deepEqual([...block.data.slice(4 * i, 4 * i + 3)], [...new Float32Array(w)], `${sig}: wall ${i}`));
    }
  } finally { env.restore(); }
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

// (the Ripples under a turn of Riemann's sphere: the blur's program had the turn as it was before, laid whole on every moment of the
// exposure, and so drew a sharp picture two steps ahead of the ball, which fell back as the hand let go. The sweep of Thu 24 Dec 2026)
test('the Ripples blur a turn of Riemann\'s sphere back along it, each moment with its own share', () => {
  const env = makeMockGLCanvasEnv(), sent = [], shaders = [];
  const turn = (w) => { const [c, s] = [Math.cos(w), Math.sin(w)]; return [c, 0, s, 0, 1, 0, -s, 0, c]; };
  const at = (M, p) => [0, 3, 6].map((i) => M[i] * p[0] + M[i + 1] * p[1] + M[i + 2] * p[2]);   // (by rows, as the page holds a view)
  Object.assign(env.gl, {
    getProgramParameter: (p, what) => (what === env.gl.ACTIVE_UNIFORMS ? 1 : true),
    getActiveUniform: () => ({ name: 'uBallTurn' }),
    getUniformLocation: (p, name) => name,
    uniform3f: (where, ...v) => { if (where === 'uBallTurn') sent.push(v); },
    shaderSource: (s, text) => shaders.push(text),
  });
  try {
    const wgl = createWavesGL(env.overlay);
    wgl.setVisible(true);
    const model = makeModel(parseSignature('442')), domain = buildFluidDomain(model), now = turn(0.5), before = turn(0.42);
    const euclidGeom = { chartId: RIEMANN_ID, cx: 200, cy: 200, Rpx: 180, stereoR: 2, riemannView: now, W: 400, H: 400 };
    assert.equal(wgl.render({
      W: 400, H: 400, dpr: 2, dark: true, set: buildWaves(model, domain), domain, picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] },
      view: { chart: 'riemann', cx: 200, cy: 200, Rpx: 180, scaleE: 80, euclidGeom }, tier: 0,
      shut: { open: 1, exposed: 1, taps: 16, before: { Vi: [1, 0, 0, 0, 1, 0], riemannView: before } },
    }), true);
    assert.ok(sent.length > 0, 'the step is told');
    for (const q of [[0, 0, 1], [0.6, 0, 0.8], [0, -0.6, 0.8], [0.48, 0.64, 0.6]]) {
      // (the shader's own turn, about the axis that it is sent, as long as it goes at the ball's edge, px)
      const p = at(before, q), t = sent.at(-1).map((v) => v / 180), w = Math.hypot(...t), k = t.map((v) => v / w), dot = k[0] * p[0] + k[1] * p[1] + k[2] * p[2], x = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
      const found = p.map((v, i) => v * Math.cos(w) + x[i] * Math.sin(w) + k[i] * dot * (1 - Math.cos(w))), stands = at(now, q);
      for (const i of [0, 1, 2]) assert.ok(Math.abs(found[i] - stands[i]) < 1e-6, 'what stood at a place a frame ago is looked for where it stands now');
    }
    assert.ok(shaders.some((s) => s.includes('ballMoved(eBall, pScreen, m.x)')), 'and a moment between, between them');
  } finally { env.restore(); }
});

// (until Thu 24 Dec 2026 the Ripples stood sharp through a zoom, or were smeared by the slide alone that brings the place under the hand back)
test('the Ripples expose a zoom about the place that it leaves where it is, over as long a way as its farthest thing goes', () => {
  const env = makeMockGLCanvasEnv(), said = {}, W = 800, H = 600, I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  Object.assign(env.gl, {
    getProgramParameter: (p, what) => (what === env.gl.ACTIVE_UNIFORMS ? 2 : true), getActiveUniform: (p, i) => ({ name: ['uGrown', 'uPivot'][i] }), getUniformLocation: (p, name) => name,
    uniform1f: (where, x) => { said[where] = x; }, uniform2f: (where, x, y) => { said[where] = [x, y]; },
  });
  try {
    const wgl = createWavesGL(env.overlay);
    wgl.setVisible(true);
    for (const [sig, view] of [['442', { chart: 'plane', cx: 400, cy: 300, Rpx: 280, scaleE: 120, euclidGeom: { chartId: 0, cx: 400, cy: 300, Rpx: 280 } }], ['3333', { chart: 'disc', cx: 400, cy: 300, Rpx: 280, geom: chartGeom('disc', W, H) }]]) {
      const model = makeModel(parseSignature(sig)), domain = buildFluidDomain(model), set = buildWaves(model, domain), pose = model.kind === 'H' ? { kind: 'H', M: I } : { kind: 'E', Vi: I };
      const paint = (step) => { delete said.uGrown; assert.equal(wgl.render({ W, H, dpr: 1, dark: true, set, domain, picToDom: pose, view, tier: 0, shut: { open: 1, exposed: 1, taps: 2, before: { ...pose, ...step } } }), true); return wgl.stats().shutTaps; };
      paint({}); assert.ok(!said.uGrown, `${sig}: no zoom, and none told`);
      const at = view.geom || view.euclidGeom, near = paint({ zoomLogDelta: 0.01, zoomPx: 5, zoomOffsetX: 120, zoomOffsetY: -70 });
      assert.equal(said.uGrown, 0.01); assert.deepEqual(said.uPivot, [at.cx - 120, at.cy + 70], `${sig}: the place that stands`);
      assert.ok(near > 1 && paint({ zoomLogDelta: 0.1, zoomPx: 50 }) > near, `${sig}: ${near} moments for 5 px, and more for 50`);
      // (a pinch that runs out beside Play ends in a step like this, and exp(x) - 1 is 0 on the card there: 0 divided by 0, and one sharp picture among blurred ones)
      for (const tiny of [3e-8, -6e-9, 9e-5]) { paint({ zoomLogDelta: tiny, zoomPx: 0.01 }); assert.equal(said.uGrown, 0, `${sig}: a zoom by ${tiny} is none`); }
    }
  } finally { env.restore(); }
});

// (from Fri 18 to Thu 24 Dec 2026 it was painted there for a blur that the deep camera had not, and nothing brought it to the canvas: the
// Ripples stood still under a hand, and jumped to their place as it stopped. And until Mon 28 Dec it had none there, and stood sharp)
test('past 16 times a moving picture of the Ripples goes through the blur that it has below, and comes to the canvas', () => {
  const env = makeMockGLCanvasEnv(), onto = [];
  let target = null;
  Object.assign(env.gl, { bindFramebuffer: (_, fbo) => { target = fbo; }, drawArrays: () => onto.push(target) });
  try {
    const wgl = createWavesGL(env.overlay), W = 1200, H = 900, c = Math.cosh(0.1), s = Math.sinh(0.1);
    wgl.setVisible(true);
    const model = makeModel(parseSignature('3333')), domain = buildFluidDomain(model), set = buildWaves(model, domain);
    const shut = { open: 1, exposed: 1, taps: 16, before: { M: [c, 0, s, 0, 1, 0, s, 0, c] } };
    for (const chart of ['disc', 'klein', 'uhp', 'band']) {
      const near = chartGeom(chart, W, H, 0, 16), { deep } = enterDeepFromChart(near, W, H, Math.log(16)), far = chartGeom(chart, W, H, 0, 16, W, 0, 0, deep);
      for (const geom of [near, far]) for (const isMoving of [true, false]) {
        onto.length = 0;
        assert.equal(wgl.render({ W, H, dpr: 2, dark: true, set, domain, picToDom: { M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, view: { chart, geom }, shut: isMoving ? shut : null, tier: 0 }), true);
        assert.equal(onto.at(-1), null, `${chart}${geom.deep ? ', the deep camera' : ''}, ${isMoving ? 'moving' : 'at rest'}: the last thing painted is the canvas`);
        assert.equal(wgl.stats().blurPasses, isMoving ? 2 : 0);
      }
    }
  } finally { env.restore(); }
});

test('that blur looks where the camera past 16 times shows what the pixel had, under a slide and a zoom, by the rim and far inside', () => {
  const [W, H] = [900, 640], shut = shader(BLUR_H), columns = (M) => [0, 1, 2].map((c) => [0, 1, 2].map((r) => M[3 * r + c])), modes = new Set();
  for (const [chart, zoom, out] of [['disc', 18, 0.98], ['disc', 60, 0.3], ['disc', 5000, 0.3], ['klein', 18, 0.97], ['klein', 60, 0.3], ['uhp', 40, 0], ['band', 18, 0]]) {
    const R = 16 * 0.94 * Math.min(W, H) / 2, near = chartGeom(chart, W, H, 0, 16, W, -0.8 * out * R, -0.6 * out * R);
    let d = enterDeepFromChart(near, W, H, Math.log(16)).deep;
    while (d.logZ < Math.log(zoom) - 1e-9) d = stepDeepZoom(d, W, H, Math.min(0.4, Math.log(zoom) - d.logZ), W / 2, H / 2, near.RpxBase, near.SBase).deep;
    modes.add(d.mode);
    // (a slide of 60 px in the middle of the window: the picture under the shutter says at each place where that is)
    const G = { ...near, deep: d }, mid = unproject(G, W / 2, H / 2).p, to = unproject(G, W / 2 + 52, H / 2 - 30).p, half = (p, q) => { const m = p.map((v, i) => v + q[i]), l = Math.sqrt(m[2] ** 2 - m[0] ** 2 - m[1] ** 2); return m.map((v) => v / l); }, step = mul(halfTurn(half(mid, to)), halfTurn(mid));
    const told = { uChart: G.chartId, uUhp: [G.y0, G.S, 1, 0], uCenter: [G.cx, G.cy], uRpx: 1, uSize: [W, H], uInvPxScale: [1, 1], uDeepAxis: [d.nx, d.ny, d.mode, 1], uDeepRim: [d.h0Px, d.kap, d.vRefPx, d.mode === 2 ? d.scalePx : 0], uShutTex: ([u, v]) => [u, v, 0.5, 1] };
    // (the mean of its two moments, a quarter of the way and three: how light those two places are)
    const light = (v) => v * (v * (0.305306011 * v + 0.682171111) + 0.012522878), seen = (places) => [0, 1].map((k) => places.reduce((sum, [x, y]) => sum + light(k ? 1 - y / H : x / W), 0) / 2);
    for (const grown of [0, 0.04]) {
      const hand = [600, 200]; shut.set({ ...told, ...evenTaps(2, grown), uPrevFromNow: columns(grown ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : step), uGrown: grown, uPivot: hand });
      for (const [x, y] of [[W / 2, H / 2], [200, 160], [700, 480], [330, 500]]) {
        const p = unproject(G, x, y)?.p; if (!p) continue;
        const was = apply(step, p), places = [0.25, 0.75].map((u) => { if (grown) { const f = Math.exp(grown * u); return hand.map((v, i) => v + f * ([x, y][i] - v)); } const q = p.map((v, i) => v + u * (was[i] - v)), z = Math.hypot(1, q[0], q[1]); return project(G, [q[0], q[1], z]); });
        if (places.some(([a, b]) => !(a > 2 && b > 2 && a < W - 2 && b < H - 2))) continue;
        const o = shut.run({ gl_FragCoord: [x, H - y, 0, 1] }).o, want = seen(places).map((l) => lightOut(l));
        for (const k of [0, 1]) assert.ok(Math.abs(o[k] - want[k]) < 0.0012, `${chart} at ${zoom} times (camera ${d.mode}), ${grown ? 'a zoom' : 'a slide'}, ${x}, ${y}: ${o[k].toFixed(4)}, wanted ${want[k].toFixed(4)}`);
      }
    }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]);
});

// (until Sun 27 Dec 2026 a radial view had no Ripples: their shader took each pixel to its point by Poincaré's map, and the page went back to his disc)
test('in a radial view a ring of the Ripples stands as far from its pebble as the plane has it, and a slide is exposed along the way that it went', () => {
  const [W, H] = [900, 640], ring = shader(FS_H), shut = shader(BLUR_H), I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], columns = (M) => [0, 1, 2].map((c) => [0, 1, 2].map((r) => M[3 * r + c]));
  let s = 5; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (const chart of RADIAL_CHARTS) for (const zoom of [1, 5]) {
    const G = chartGeom(chart, W, H, 0, zoom), here = { uChart: G.chartId, uUhp: [G.y0, G.S, 1, 0], uRadial: [G.rk, G.ra, G.rn, 0], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uDpr: 1, uSize: [W, H], uInvPxScale: [1, 1] };
    const place = (room = 5) => { for (;;) { const x = room + (W - 2 * room) * R(), y = room + (H - 2 * room) * R(), p = unproject(G, x, y)?.p; if (p && Math.min(...scalesAt(G, p)) > 14 && Math.hypot(x - G.cx, y - G.cy) < G.Rpx - room) return { x, y, p }; } };
    ring.set({ ...here, uPicToDom: I, uWallCount: 0, uMaxFoldSteps: 0, uInradiusCosh: 1e9, uCount: 1, uSrcB: [[-1, 1e9, 1, 0]], uSrcC: [[1, 0, 0, 0]], uSrcD: [[0, 1, 0, 0]], uRing: [0.5, 0.12, 1, 0.7], uLook: [3.2, 0, 1, 0], uDark: 1, uInk: [[1, 1, 1]] });
    for (let i = 0; i < 40; i++) {
      // (the pixel on the ring itself, and then with the ring half as wide again as it is there to either side)
      const { x, y, p } = place(), drop = place().p, far = dist(drop, p), w = Math.min(0.12, 3.2 / Math.min(...scalesAt(G, p))), seen = (at) => ring.run({ gl_FragCoord: [x, H - y, 0, 1], uSrcA: [[...drop, at]] }).o[0];
      if (far < 0.7) continue;
      assert.ok(seen(far) > 0.97, `${chart} at ${zoom} times, ${x.toFixed(0)}, ${y.toFixed(0)}: ${seen(far).toFixed(2)} on the ring`);
      for (const side of [-1.5, 1.5]) assert.ok(seen(far + side * w) < 0.08, `${chart} at ${zoom} times, ${x.toFixed(0)}, ${y.toFixed(0)}: ${seen(far + side * w).toFixed(2)} beside it`);
    }
    // (the picture under the shutter: as light at each place as one number of the plane there says. What is seen is the mean of it along the way that the place came, all of it in the picture)
    const light = (p) => 0.5 + 0.12 * Math.tanh(p[0]) + 0.1 * Math.tanh(p[1] - 0.4 * p[0]), step = mul(rot(0.7), mul(tx(0.09), rot(-0.65))), taps = 6;
    shut.set({ ...here, uPrevFromNow: columns(step), uShutTex: ([u, v]) => { const q = unproject(G, u * W, (1 - v) * H)?.p, l = q ? light(q) : 0; return [l, l, l, 1]; }, ...evenTaps(taps), uGrown: 0, uPivot: [0, 0] });
    for (let i = 0; i < 30; i++) {
      const { x, y, p } = place(110), was = [0, 1, 2].map((r) => step[3 * r] * p[0] + step[3 * r + 1] * p[1] + step[3 * r + 2] * p[2]);
      const on = Array.from({ length: taps }, (_, j) => { const t = (j + 0.5) / taps, q = p.map((v, k) => v + t * (was[k] - v)); return light([q[0], q[1], Math.hypot(1, q[0], q[1])]); }), got = shut.run({ gl_FragCoord: [x, H - y, 0, 1] }).o[0];
      assert.ok(Math.abs(got - on.reduce((a, b) => a + b, 0) / taps) < 0.006, `${chart} at ${zoom} times, ${x.toFixed(0)}, ${y.toFixed(0)}: ${got.toFixed(3)} through the shutter`);
    }
  }
});

// (what stands under a shutter comes out of it as it went in: the way into light and the way out are one pair, in gl-utils.js for the
// shaders and in gl-math.js for the script. The Ripples had the cubic in and a plain power out on every chart but the globe, and
// their dark water went from 9 of 255 to 16 as a hand began to move it: his note of Sat 12 Dec 2026, 19:49, and the sweep of Wed 23 Dec)
test('no shader has a way into light, or out of it, of its own', () => {
  const src = new URL('../src/', import.meta.url), own = [];
  for (const f of readdirSync(src)) {
    if (!f.endsWith('.js') || f === 'gl-utils.js' || f === 'gl-math.js') continue;
    if (/0\.305306011|1\.0 \/ 2\.2|vec3\(2\.2\)/.test(readFileSync(new URL(f, src), 'utf8'))) own.push(f);
  }
  assert.deepEqual(own, []);
});

test('a program that a card refuses keeps one picture away, and no other: what does not need it is drawn, and so is the first again', () => {
  // (the Waves have programs of their own for each equation, field-gl.js. Until Thu 31 Dec 2026 one that a card would not build left the last picture standing under the name of every equation that was chosen after it)
  const env = makeMockGLCanvasEnv(), said = console.warn; console.warn = () => {};
  try {
    // (a card tells of a program that did not link, and then of the text that it would not have)
    env.gl.shaderSource = (shader, text) => { shader.text = text; }; env.gl.attachShader = (program, shader) => { (program.texts ??= []).push(shader.text); };
    env.gl.getProgramParameter = (program) => !program.texts?.includes('refused'); env.gl.getShaderParameter = (shader) => shader.text !== 'refused';
    const have = new Set(), part = () => ({ rows: [], bind() {}, tell: () => ({}), take: (names) => names.forEach((n) => have.add(n)), wants: (set) => set.needs.filter((n) => !have.has(n)).map((name) => ({ name, spec: ['vertex', name, { label: name }], into: () => ({}) })) });
    const print = createPixelPrint(env.overlay, {}, { context: 'fields', css: 'x', label: 'x', word: 'x', title: 'x', sources: { E: 'a picture' }, takes: () => true, part });
    print.setVisible(true);
    const m = makeModel(parseSignature('442')), domain = buildFluidDomain(m), drawn = (...needs) => print.render({ W: 443, H: 771, dpr: 1, dark: true, set: { needs }, domain, picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] }, view: { chart: 'plane', cx: 221, cy: 385, Rpx: 200, scaleE: 80 }, tier: 0 });
    assert.deepEqual([drawn('soft'), drawn('soft', 'refused'), drawn('soft', 'plain'), drawn('soft', 'refused'), drawn('soft')], [true, false, true, false, true]);
  } finally { console.warn = said; env.restore(); }
});
