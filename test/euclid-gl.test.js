import test from 'node:test';
import assert from 'node:assert/strict';

import { ballOf, packNear, poseAt } from '../src/ball-near.js';
import { planeWay } from '../src/e-chart-motion.js';
import { makeModel, parseSignature } from '../src/model.js';
import { setFlags, resetFlags } from '../src/flags.js';
import {
  euclidChartGeom,
  unprojectEuclid,
  euclidScaleAt,
  defaultRiemannView,
  spinRiemannView,
  EUCLID_RING_COPIES,
} from '../src/euclid-chart.js';
import { FLUID_SHADERS, createFluidGL } from '../src/fluid-gl.js';
import { DOMAIN_E_FS } from '../src/domain-gl-shaders.js';
import { canRenderDomainGL } from '../src/domain-bake.js';
import { createDomainGLPass } from '../src/domain-gl.js';
import { buildFluidDomain, picToDomMatrix, viewSplatRadius, strokeSplats, FLAT_PEN, flatTileInradius } from '../src/fluid-domain.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { pick } from '../tools/lib/devices.mjs';
import { fakeCanvas, swapGlobals } from './_dom.js';

function createTrackingGL() {
  let nextId = 1;
  let activeProg = null;
  let clearCalls = 0;
  const uniformCalls = [];
  const uniformNames = new Map();
  const progs = [];

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86,
    INVALID_INDEX: 0xffffffff,
    MAX_TEXTURE_SIZE: 0x0d33,
    TEXTURE_2D: 0x0de1,
    TEXTURE_CUBE_MAP: 0x8513,
    TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600,
    LINEAR: 0x2601,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901,
    SRGB8_ALPHA8: 0x8c43,
    RGBA8: 0x8058,
    RGBA16F: 0x881a,
    RGBA32F: 0x8814,
    RG16F: 0x822f,
    RG32F: 0x8230,
    R16F: 0x822d,
    R32F: 0x822e,
    RGBA: 0x1908,
    RG: 0x8227,
    RED: 0x1903,
    UNSIGNED_BYTE: 0x1401,
    HALF_FLOAT: 0x140b,
    FLOAT: 0x1406,
    FRAMEBUFFER: 0x8d40,
    READ_FRAMEBUFFER: 0x8ca8,
    DRAW_FRAMEBUFFER: 0x8ca9,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    COLOR_BUFFER_BIT: 0x4000,
    UNIFORM_BUFFER: 0x8a11,
    DYNAMIC_DRAW: 0x88e8,
    SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004,
    canvas: { width: 800, height: 800, addEventListener: () => {} },
    isContextLost: () => false,
    getParameter: (p) => (p === 0x0d33 ? 4096 : p === 0x84ff ? 8 : 0),
    getExtension: (name) => (name === 'EXT_color_buffer_float' ? {} : null),
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    createProgram: () => { const p = { id: nextId++, uniforms: [], shaders: [] }; progs.push(p); return p; },
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { p.shaders.push(s); },
    linkProgram: (p) => {
      const names = new Set();
      for (const s of p.shaders) {
        for (const m of s.src.matchAll(/\buniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)) names.add(m[1]);
      }
      p.uniforms = Array.from(names);
      uniformNames.set(p, p.uniforms);
    },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ prog: p.id, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: () => {},
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texParameterf: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    generateMipmap: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    scissor: () => {},
    disable: () => {},
    enable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    POINTS: 0x0000,
    ZERO: 0,
    ONE: 1,
    CONSTANT_COLOR: 0x8001,
    clearColor: () => {},
    clear: () => { clearCalls++; },
    useProgram: (p) => { activeProg = p; },
    uniform1i: (loc, v) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [v] }); },
    uniform1iv: () => {},
    uniform3iv: () => {},
    uniform4iv: () => {},
    uniform1f: (loc, v) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [v] }); },
    uniform1fv: () => {},
    uniform2i: () => {},
    uniform3i: () => {},
    uniform2f: (loc, a, b) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [a, b] }); },
    uniform3f: (loc, a, b, c) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [a, b, c] }); },
    uniform4f: (loc, a, b, c, d) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: [a, b, c, d] }); },
    uniform2fv: () => {},
    uniform3fv: () => {},
    uniform4fv: () => {},
    uniformMatrix3fv: (loc, _t, arr) => { if (loc) uniformCalls.push({ prog: loc.prog, name: loc.name, v: Array.from(arr) }); },
    drawArrays: () => {},
    drawBuffers: () => {},
    blitFramebuffer: () => {},
    readPixels: () => {},
    finish: () => {},
    _resetLog: () => { uniformCalls.length = 0; clearCalls = 0; },
    _lastUniform: (name) => {
      for (let i = uniformCalls.length - 1; i >= 0; i--) {
        if (uniformCalls[i].name === name) return uniformCalls[i].v;
      }
      return null;
    },
    _clearCalls: () => clearCalls,
    _activeProg: () => activeProg,
  };
  return gl;
}

function createMockCanvasEnv(gl) {
  const overlayCanvas = fakeCanvas({ without: ['width', 'height', 'style', 'getContext', 'addEventListener', 'remove'] });
  const createdCanvas = fakeCanvas({
    gl,
    className: '',
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    without: ['parentElement', 'remove'],
  });
  gl.canvas = createdCanvas;
  return { overlayCanvas, createdCanvas };
}

test('DISPLAY_E_FS and DOMAIN_E_FS declare Euclidean chart uniforms and paths', () => {
  for (const [label, src] of [
    ['DISPLAY_E_FS', FLUID_SHADERS.DISPLAY_E_FS],
  ]) {
    for (const sym of [
      'uniform int uEuclidChart;',
      'uniform vec4 uEuclidParam;',
      'uniform vec4 uBall0;',
      'uniform vec3 uBallTurn;',
      'uniform float uRpx;',
      'uniform float uDpr;',
      'uEuclidChart == 1',
      'uEuclidChart == 2',
      'uEuclidChart == 3',
      'globeShade',
    ]) {
      assert.ok(src.includes(sym), `${label} missing ${sym}`);
    }
  }
  for (const sym of [
    'uniform int uEuclidChart;',
    'uniform vec4 uEuclidParam;',
    'uniform float uRpx;',
    'uniform float uDpr;',
    'uniform vec4 uBall0;',
    'textureGrad(uBakeTex, uv, ddx, ddy)',
    'globeShade',
  ]) {
    assert.ok(DOMAIN_E_FS.includes(sym), `DOMAIN_E_FS missing ${sym}`);
  }
});

test('canRenderDomainGL accepts wallpapers in plane, proj, riemann (including 2222) and rejects frieze/rosette/ring', () => {
  resetFlags();
  const mockChain = { isReady: () => true, renderToFbo: () => true };

  for (const sig of ['2222', '*632', '333', 'o']) {
    const m = makeModel(parseSignature(sig));
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'plane' }, { chainGL: mockChain }), true, `${sig} plane`);
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'proj' }, { chainGL: mockChain }), true, `${sig} proj`);
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'riemann' }, { chainGL: mockChain }), true, `${sig} riemann`);
    assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: 'ring' }, { chainGL: mockChain }), false, `${sig} ring`);
  }

  for (const sig of ['ii', '2*i', '5.', '*5.', '.']) {
    const m = makeModel(parseSignature(sig));
    for (const ch of ['plane', 'proj', 'riemann', 'ring']) {
      assert.equal(canRenderDomainGL({ kind: 'E', model: m, chart: ch }, { chainGL: mockChain }), false, `${sig} ${ch}`);
    }
  }
});

// (until Mon 14 Dec 2026 the domain painter had no shutter on these two charts, and this test held that; since then
// the frame's motion is carried through the chart, e-chart-motion.js, n-1214-204840)
test('createDomainGLPass renders wallpapers on proj and riemann, tells the shader the ball\'s record, and blurs through the chart', () => {
  resetFlags();
  const gl = createTrackingGL();
  let blurCalls = 0;
  const handed = [];
  const chainGL = {
    isReady: () => true,
    renderToFbo: () => true,
    applyBlurToFbo: (tex, fbo, w, h, o) => { blurCalls++; handed.push(o); return { blurred: true }; },
    setVisible: () => {},
  };
  const pass = createDomainGLPass(gl, { id: 99 }, chainGL);
  const m = makeModel(parseSignature('2222'));
  const rv = spinRiemannView(defaultRiemannView('wallpaper'), 0.45);
  const motion = { open: 1, gate: 0, X: { k: 0, br: 1, bi: 0 } };

  gl._resetLog();
  const resProj = pass.render({
    kind: 'E',
    model: m,
    W: 800,
    H: 800,
    dpr: 2,
    chart: 'proj',
    scaleE: 140,
    motion,
  });
  assert.equal(resProj.rendered, true);
  assert.equal(resProj.chart, 'proj');
  assert.equal(resProj.blurActive, true);
  assert.equal(blurCalls, 1);
  assert.deepEqual(gl._lastUniform('uEuclidChart'), [1]);
  const GeProj = euclidChartGeom('proj', 800, 800, { subtype: 'wallpaper', scaleE: 140 });
  assert.ok(Math.abs(gl._lastUniform('uEuclidParam')[0] - GeProj.projR) < 1e-5);
  assert.equal(handed[0].echart.id, 1);
  assert.ok(Math.abs(handed[0].echart.param - GeProj.projR) < 1e-9);
  assert.equal(handed[0].echart.Rpx, GeProj.Rpx);

  gl._resetLog();
  const resRiem = pass.render({
    kind: 'E',
    model: m,
    W: 800,
    H: 800,
    dpr: 2,
    chart: 'riemann',
    riemannView: rv,
    scaleE: 140,
    motion,
  });
  assert.equal(resRiem.rendered, true);
  assert.equal(resRiem.chart, 'riemann');
  assert.equal(resRiem.blurActive, true);
  assert.equal(blurCalls, 2);
  assert.deepEqual(gl._lastUniform('uEuclidChart'), [2]);
  assert.equal(handed[1].echart.id, 2);
  // (the painter's own view, which the chart keeps as a rotation: the same as rv to rounding. The projective disc has no ball)
  handed[1].echart.near.view.forEach((v, i) => assert.ok(Math.abs(v - rv[i]) < 1e-12, `riemannView[${i}]`));
  assert.equal(handed[0].echart.near, null);

  // a turn of the sphere alone (Play's slide on Riemann's sphere moves no plane point) is a frame's motion too
  const turnOnly = { open: 1 / 60, step: 1 / 60, gate: 0, X: { k: 0, br: 0, bi: 0 }, omega: { wx: 0, wy: 3, wz: 0, radPerSec: 3 } };
  const resTurn = pass.render({ kind: 'E', model: m, W: 800, H: 800, dpr: 2, chart: 'riemann', riemannView: rv, scaleE: 140, motion: turnOnly });
  assert.equal(resTurn.blurActive, true);
  assert.equal(blurCalls, 3);
  assert.equal(handed[2].motion.omega.radPerSec, 3);

  // the ball as the shader is told it is the chart's own record (src/ball-near.js), and the piece's frame is the anchor's, less whole steps of the piece
  const GeRiem = euclidChartGeom('riemann', 800, 800, { subtype: 'wallpaper', riemannView: rv }), near = packNear(ballOf(GeRiem)), dom = buildFluidDomain(m), { Vi } = picToDomMatrix(m, dom), pose = poseAt(Vi, ballOf(GeRiem).w0, dom);
  for (const n of ['uBall0', 'uBall1', 'uBall2']) near[n].forEach((v, i) => assert.ok(Math.abs(gl._lastUniform(n)[i] - v) <= 1e-9 * Math.max(1, Math.abs(v)), `${n}[${i}]`));
  [gl._lastUniform('uVi0'), gl._lastUniform('uVi1')].flat().forEach((v, i) => assert.ok(Math.abs(v - pose[i]) < 1e-9, `the pose's ${i}`));

  pass.destroy();
});

// (the ball stands in its light and the pattern goes by under it: a frame that is exposed gets its shade once, after the
// exposure. Until Tue 22 Dec 2026 the shade was in the picture that the shutter averages, and went with the pattern)
test('the shade of Riemann\'s sphere is laid once: by the painter on a picture that stands, by the shutter on one that moves, and by the painter again where the card has no such shutter', () => {
  resetFlags();
  const m = makeModel(parseSignature('*632')), motion = { open: 1, gate: 0, X: { k: 0, br: 1, bi: 0 } }, ask = { kind: 'E', model: m, W: 800, H: 800, dpr: 2, scaleE: 140 };
  for (const has of [true, false, undefined]) {
    const gl = createTrackingGL(), handed = [], chainGL = { isReady: () => true, renderToFbo: () => true, setVisible: () => {}, applyBlurToFbo: (tex, fbo, w, h, o) => { handed.push(o); return { blurred: true }; }, ...(has === undefined ? null : { prepareChartShutter: () => has }) };
    const pass = createDomainGLPass(gl, { id: 99 }, chainGL), shades = (more) => { handed.length = 0; assert.ok(pass.render({ ...ask, ...more }).rendered); return [gl._lastUniform('uShade')[0], handed.length ? !!handed[0].shade : null]; };
    assert.deepEqual(shades({ chart: 'riemann' }), [1, null], 'at rest');
    assert.deepEqual(shades({ chart: 'riemann', motion }), has ? [0, true] : [1, false], `in motion, the shutter's program ${has}`);
    assert.deepEqual(shades({ chart: 'riemann', motion, print: 'quotient' }), has ? [0, true] : [1, false], 'a print that has a law');
    assert.deepEqual(shades({ chart: 'riemann', motion, fluid: true, marksAlone: true }), [1, null], 'the marks alone have none, and go through no shutter');
    // (the projective chart's disc is no ball: the painter's shader gives it no shade, and the shutter is to give it none)
    assert.deepEqual([shades({ chart: 'proj' }), shades({ chart: 'proj', motion })], [[1, null], [1, false]], 'on the projective chart');
    pass.destroy();
  }
});

// (a shutter of their own read the whole screen some twenty times for a few thin lines: 15 ms of the mini's card a frame over the Clocks)
test('the marks over another canvas are exposed in the pass that draws them: over the time that every shutter of the frame is open, the ball\'s turn, the plane\'s slide and the zoom; and a picture that stands is not', () => {
  resetFlags();
  const m = makeModel(parseSignature('*632')), gl = createTrackingGL(), noted = [];
  const chainGL = { isReady: () => true, renderToFbo: () => true, setVisible: () => {}, applyBlurToFbo: () => assert.fail('no shutter of their own'), getBlurTarget: () => assert.fail('and no picture for one'), noteSharpFrame: () => noted.push('sharp'), noteExposedFrame: () => noted.push('exposed') };
  const pass = createDomainGLPass(gl, { id: 99 }, chainGL), ask = { kind: 'E', model: m, W: 800, H: 800, dpr: 2, scaleE: 140, fluid: true, marksAlone: true };
  const near = (got, want, what) => want.forEach((v, i) => assert.ok(Math.abs(got[i] - v) < 1e-9, `${what}: ${got} for ${want}`));
  const still = pass.render({ ...ask, chart: 'riemann' });
  assert.deepEqual([still.rendered, still.blurActive, gl._lastUniform('uOpen')[0]], [true, false, 0]);
  // (a shutter open two frames covers the step the frame made, 1/60 s, as exposureSpan has it)
  const motion = { open: 2 / 60, step: 1 / 60, X: { k: 0.3, br: 6, bi: -3 }, omega: { wx: 0, wy: 3, wz: 4, radPerSec: 5 }, zoomLog: 0.02 };
  const ball = pass.render({ ...ask, chart: 'riemann', motion });
  assert.deepEqual([ball.blurActive, ball.blurPasses, gl._lastUniform('uOpen')[0]], [true, 1, 1]);
  const Rpx = 0.47 * 800, { w0 } = ballOf(euclidChartGeom('riemann', 800, 800, { subtype: 'wallpaper', scaleE: 140 }));
  near(gl._lastUniform('uBallTurn'), [0, (3 / 60) * Rpx, (4 / 60) * Rpx], 'the ball\'s turn, px at its edge');
  near(gl._lastUniform('uSlid'), planeWay(motion.X, 1 / 60, w0), 'the plane\'s, told at the anchor');
  near(gl._lastUniform('uGrown'), [Math.expm1(0.02)], 'the zoom\'s');
  const disc = pass.render({ ...ask, chart: 'proj', motion });
  assert.equal(disc.blurActive, true);
  near(gl._lastUniform('uBallTurn'), [0, 0, 0], 'the projective disc has no ball to turn');
  near(gl._lastUniform('uSlid'), planeWay(motion.X, 1 / 60), 'and its plane is told from its own middle');
  assert.deepEqual(noted, ['sharp', 'sharp', 'exposed', 'sharp', 'exposed']);
  pass.destroy();
});

test('createFluidGL binds Euclidean chart uniforms across all charts', () => {
  resetFlags();
  const gl = createTrackingGL();
  const { overlayCanvas, createdCanvas } = createMockCanvasEnv(gl);
  const swap = swapGlobals({ document: { createElement: () => createdCanvas } });
  try {
    const fluid = createFluidGL(overlayCanvas, { fast: true });
    fluid.setVisible(true);

    const cases = [
      { sig: '2222', chart: 'proj', id: 1, subtype: 'wallpaper' },
      { sig: '*632', chart: 'riemann', id: 2, subtype: 'wallpaper' },
      { sig: 'ii', chart: 'ring', id: 3, subtype: 'frieze' },
      { sig: '5.', chart: 'plane', id: 0, subtype: 'rosette' },
      { sig: '5.', chart: 'riemann', id: 2, subtype: 'rosette' },
    ];

    setFlags({ 'fluid.bloom': false });
    for (const c of cases) {
      const m = makeModel(parseSignature(c.sig));
      const dom = buildFluidDomain(m);
      const pic = picToDomMatrix(m, dom);
      const rv = spinRiemannView(defaultRiemannView(c.subtype), 0.3);
      const rvPrev = defaultRiemannView(c.subtype);
      fluid.setDomain(dom, { preserve: false });
      fluid.step(1 / 60);
      gl._resetLog();
      const ok = fluid.render({
        W: 800,
        H: 600,
        dpr: 2,
        chart: c.chart,
        picToDom: pic,
        dark: true,
        kind: 'E',
        subtype: c.subtype,
        riemannView: rv,
        before: { kind: 'E', Vi: pic.Vi, riemannView: rvPrev },
        open: 1,
        taps: 4,
      });
      assert.equal(ok, true, `${c.sig} ${c.chart}`);
      assert.deepEqual(gl._lastUniform('uEuclidChart'), [c.id], `${c.sig} ${c.chart} id`);
      assert.ok(gl._clearCalls() >= 1, `${c.sig} ${c.chart} clears framebuffer`);
    }
  } finally {
    swap.restore();
    resetFlags();
  }
});

test('createFluidLoop tracks riemannView in fluidShutter for camera-only motion', () => {
  resetFlags();
  const gl = createTrackingGL();
  const { overlayCanvas, createdCanvas } = createMockCanvasEnv(gl);
  const swap = swapGlobals({ document: { createElement: () => createdCanvas } });
  try {
    const m = makeModel(parseSignature('2222'));
    const curChart = 'riemann';
    let curRv = defaultRiemannView('wallpaper');
    const discStub = {
      rect: () => ({ width: 800, height: 800 }),
      zoom: 1,
      Rpx: () => 376,
      scaleE: 160,
      stop: () => {},
      paintView: () => ({ kind: 'E', chart: curChart, W: 800, H: 800, zoom: 1, originScale: 376, scaleE: 160, targetPx: 14 }),
    };

    const loop = createFluidLoop({
      canvas: overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'fluid',
      getChartKind: () => curChart,
      getUhpAngle: () => 0,
      getRiemannView: () => curRv,
      getCellScale: () => 1,
      getMotionShutter: () => 1,
      isDark: () => true,
      isShown2: () => true,
      isDecomposing: () => false,
      getDisc: () => discStub,
      request: () => {},
    });

    loop.applyOnLoad();
    const pace = { openSec: 1 / 60, stepSec: 1 / 60, fresh: false, div: 1, gap: 0 };
    loop.stepAndRender(1 / 60, pace);
    assert.equal(loop.wasShut(), false);

    // Rotate ONLY riemannView (model.st.view unchanged)
    curRv = spinRiemannView(curRv, 0.25);
    loop.stepAndRender(1 / 60, pace);
    assert.equal(loop.wasShut(), true, 'Riemann camera-only turn engages shutter');
  } finally {
    swap.restore();
    resetFlags();
  }
});

// Both wallpaper and rosette can be shown on Riemann's sphere. Follow the frame through the
// loop, including the distance used to choose fluid quality and the signed zoom sent to GL.
for (const [sig, subtype, programme] of [
  ['442', 'wallpaper', 'jets'], ['5.', 'rosette', 'jets'], ['2222', 'wallpaper', 'waves'], ['442', 'wallpaper', 'fields'],
]) test(`Riemann zoom exposure for ${sig} ${programme} follows only continuous gestures`, () => {
  resetFlags();
  const { overlayCanvas, createdCanvas } = createMockCanvasEnv(createTrackingGL());
  const swap = swapGlobals({ document: { createElement: () => createdCanvas } });
  try {
    const { width, height } = pick('laptop-frame')[0].viewport;
    const m = makeModel(parseSignature(sig));
    let view = defaultRiemannView(subtype);
    const disc = {
      rect: () => ({ width, height }), zoom: 1, scaleE: 160,
      Rpx: () => 0.47 * Math.min(width, height) * disc.zoom,
      euclidGeom: () => euclidChartGeom('riemann', width, height, { subtype, zoom: disc.zoom, riemannView: view }),
      paintView: () => ({ kind: 'E', chart: 'riemann', euclidGeom: disc.euclidGeom(), scaleE: 160 }),
    };
    const loop = createFluidLoop({
      canvas: overlayCanvas, getModel: () => m, getPrintKind: () => 'jets', getProgramme: () => programme,
      getDisc: () => disc, getChartKind: () => 'riemann', getUhpAngle: () => 0, getRiemannView: () => view,
      getCellScale: () => 1, getMotionShutter: () => 1, isDark: () => true, isShown2: () => true,
      isDecomposing: () => false, request() {},
    });
    loop.applyOnLoad();
    const pace = { openSec: 1 / 60, stepSec: 1 / 60, fresh: false, div: 1, gap: 0 };
    let frame, travel;
    const { step, render } = loop.gl;
    loop.gl.step = (dt, opts) => { travel = opts.px60; return step.call(loop.gl, dt, opts); };
    loop.gl.render = (args) => { frame = args; return render.call(loop.gl, args); };
    const draw = (zoom, motion = {}) => {
      disc.zoom = zoom;
      assert.equal(loop.stepAndRender(1 / 60, pace, motion), true);
      return frame?.before;
    };
    assert.equal(draw(1, { zoomLogDelta: 0.2 }), undefined, 'no previous picture');
    const stepIn = Math.log(1.2);
    const inward = draw(1.2, { zoomLogDelta: stepIn, holding: true });
    if (programme !== 'jets') {
      // (until Thu 24 Dec 2026 the Ripples stood sharp through a zoom, or were smeared by the turn beside it alone)
      assert.equal(loop.wasShut(), true, `${programme}: a print with a renderer of its own has the zoom exposed too`);
      draw(1.2, { zoomLogDelta: stepIn, holding: true });
      assert.equal(loop.wasShut(), false, 'and stand sharp under a pinch that stands');
      return;
    }
    assert.equal(inward.zoomLogDelta, stepIn);
    assert.ok(Math.abs(travel - stepIn * disc.Rpx()) < 0.001);
    assert.equal(draw(1.2, { zoomLogDelta: stepIn, holding: true }), undefined, 'no replay at a stationary pinch');
    assert.equal(draw(1.823), undefined, 'a discrete change cuts');
    assert.equal(draw(1.9, { zoomLogDelta: -0.04 }), undefined, 'a stale gesture cannot explain the new radius');
    const stepOut = Math.log(1.823 / 1.9);
    const outward = draw(1.823, { zoomLogDelta: stepOut, swiping: true });
    assert.equal(outward.zoomLogDelta, stepOut);
    assert.ok(Math.abs(travel + stepOut * Math.hypot(width, height) / 2) < 0.001, 'zoom travel stops at the farthest corner');
    const previous = view;
    view = spinRiemannView(view, 0.1);
    const mixed = draw(2, { zoomLogDelta: Math.log(2 / 1.823), deltaE: [1, 0, 0.025, 0] });
    assert.deepEqual(mixed.riemannView, previous);
    assert.ok(mixed.travel > 0 && mixed.zoomLogDelta > 0, 'plane motion and zoom both survive');
    // (the turn goes no less far than the picture's corner does, and not as far as the ball's edge, which is outside at this zoom)
    const corner = Math.hypot(width, height) / 2, turned = travel - mixed.travel * disc.scaleE - mixed.zoomLogDelta * corner;
    assert.ok(turned >= 0.1 * corner && turned < 0.1 * disc.Rpx() - 1, `the turn is told as ${turned} px, where the corner goes ${0.1 * corner} and the edge ${0.1 * disc.Rpx()}`);
    assert.equal(draw(2), undefined, 'rest after a mixed movement is sharp');
    loop.resetOnLoad();
  } finally {
    swap.restore();
    resetFlags();
  }
});

test('viewSplatRadius and strokeSplats handle curved Euclidean charts and ring 6-o-clock seam wrap', () => {
  // 1. viewSplatRadius scales with euclidScaleAt when euclidGeom is supplied
  const mWp = makeModel(parseSignature('2222'));
  const domWp = buildFluidDomain(mWp);
  const GeProj = euclidChartGeom('proj', 800, 800, { subtype: 'wallpaper' });
  // (a brush of 2 px: small enough that the screen's measure rules at the middle, not the tile's bound of 7 Dec 2026)
  const rCenter = viewSplatRadius(domWp, [0, 0, 1], { targetPx: 2, euclidGeom: GeProj });
  const rRim = viewSplatRadius(domWp, [6, 0, 1], { targetPx: 2, euclidGeom: GeProj });
  assert.ok(rRim > rCenter, `proj radius near rim (${rRim}) > center (${rCenter})`);
  // (a brush of 24 px there is wider than FLAT_PEN * tile inradius: the tile's bound rules, at the middle and at the rim)
  const capWp = FLAT_PEN * flatTileInradius(domWp);
  assert.ok(capWp > 0.1 && capWp < 0.2, `the bound of 2222's tile: ${capWp}`);
  assert.ok(Math.abs(viewSplatRadius(domWp, [0, 0, 1], { targetPx: 24, euclidGeom: GeProj }) - capWp) < 1e-12);
  assert.ok(Math.abs(viewSplatRadius(domWp, [6, 0, 1], { targetPx: 24, euclidGeom: GeProj }) - capWp) < 1e-12);
  assert.ok(Math.abs(euclidScaleAt(GeProj, [0, 0, 1]) - GeProj.originScale) < 1e-9);

  // 2. ring seam wrap across x = ±8 (period = 16)
  const mFz = makeModel(parseSignature('ii'));
  const domFz = buildFluidDomain(mFz);
  const GeRing = euclidChartGeom('ring', 800, 800, { subtype: 'frieze' });
  const halfPeriod = EUCLID_RING_COPIES; // 8
  const splatsSeam = strokeSplats(
    mFz,
    domFz,
    { z: [halfPeriod - 0.1, 0.1], p: [halfPeriod - 0.1, 0.1, 1] },
    { z: [-(halfPeriod - 0.1), 0.1], p: [-(halfPeriod - 0.1), 0.1, 1] },
    [0.2, 0.8, 0.9],
    { chart: 'ring', euclidGeom: GeRing, targetPx: 14 },
  );
  // (0.2 across the seam: a few steps of the brush, which since 7 Dec 2026 is no wider than an eighth of the tile's
  // inradius; the long way round, 15.8, would take all 8 a stroke may have)
  assert.ok(splatsSeam.length >= 1 && splatsSeam.length <= 5, `seam wrap should take 1..5 steps, got ${splatsSeam.length}`);
  assert.ok(splatsSeam[0].v[0] > 0, `wrapped velocity across +8 -> -8 should be positive, got ${splatsSeam[0].v[0]}`);
});

test('Riemann zoomed child window centers on translated plane coordinates (n-1213-160748 ep 15013)', () => {
  resetFlags();
  const gl = createTrackingGL();
  const origExt = gl.getExtension, origParam = gl.getParameter;
  gl.getExtension = (n) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : origExt(n));
  gl.getParameter = (p) => (p === 0x9246 ? 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)' : origParam(p));
  const { overlayCanvas, createdCanvas } = createMockCanvasEnv(gl);
  const swap = swapGlobals({ document: { createElement: () => createdCanvas } });
  try {
    setFlags({ 'fluid.bloom': false });
    const fluid = createFluidGL(overlayCanvas, { fast: true, gpuClass: 'desktop_high', isPhone: false, isTouch: false });
    fluid.setVisible(true);
    const m632 = makeModel(parseSignature('632'));
    const d632 = buildFluidDomain(m632);
    fluid.setDomain(d632, { preserve: false, burst: false });
    // Episode 15013 plane translation v = (-5.99, -12.47) far beyond wMax = 1.5 * stereoR
    const Vi = [1, 0, -5.9910369, 0, 1, -12.4696199, 0, 0, 1];
    const ball = spinRiemannView(defaultRiemannView('wallpaper'), 0.35);
    const view = { W: 1705, H: 1082, dpr: 2, chart: 'riemann', zoom: 1.663, cellScale: m632.cellScale || 1, picToDom: { kind: 'E', Vi }, riemannView: ball, dark: true, gpuClass: 'desktop_high' };
    for (let i = 0; i < 30; i++) { fluid.render(view); fluid.step(1 / 30); }
    fluid.render(view);
    const st = fluid.stats();
    assert.equal(st.zoomActive, true, 'zoomGL activates on zoomed 632 Riemann');
    const uChildRect = gl._lastUniform('uChildRect');
    assert.ok(uChildRect && uChildRect[2] > 0, 'uChildRect carries active inverse span');
    const originX = uChildRect[0], originY = uChildRect[1], span = 1 / uChildRect[2];
    // (told less the steps of the cell that the picture's own phase is told less, at the ball's anchor: src/ball-near.js. They are added again here)
    const w0 = ballOf(euclidChartGeom('riemann', view.W, view.H, { zoom: view.zoom, cellScale: view.cellScale, riemannView: ball })).w0, phase = [gl._lastUniform('uVi0')[2], gl._lastUniform('uVi1')[2]];
    const cx = originX + 0.5 * span + w0[0] + Vi[2] - phase[0], cy = originY + 0.5 * span + w0[1] + Vi[5] - phase[1];
    assert.ok(cx < -3 && cy < -9, `child center (${cx.toFixed(2)}, ${cy.toFixed(2)}) follows translated plane (-5.99, -12.47) instead of clamping near origin`);
    const fm = fluid.getFidelityMetrics();
    assert.ok(fm && fm.ppt <= 1.5, `ep-15013 zoomed 632 ppt=${fm?.ppt} is sharp`);
  } finally {
    swap.restore();
    resetFlags();
  }
});
