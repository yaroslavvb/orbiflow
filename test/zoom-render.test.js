import test from 'node:test';
import assert from 'node:assert/strict';

import { createDisc } from '../src/disc.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { defaultRiemannView } from '../src/euclid-chart.js';
import { chartGeom, chartGeomAt, cornerRadius, defaultUhpAngle, projectInto, uhpBorelMotion, viewRadius } from '../src/chart.js';
import { clampPatZoom } from '../src/chain-gl-geom.js';
import { createSceneHelper, rimsMapToCollar } from '../src/page-scene.js';
import { decByDefault } from '../src/page-address.js';
import { decode, featuresOf, fence, makeModel, parseSignature, shift } from '../src/model.js';
import { rims, scene } from '../src/pattern.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { pick } from '../tools/lib/devices.mjs';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { resetFlags } from '../src/flags.js';

function makeMock2DCanvas(W = 800, H = 600, dpr = 1) {
  const ops = [];
  const makeCtx = () => ({
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    setTransform: () => {},
    clearRect: () => {},
    fillRect: () => {},
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
    beginPath: () => ops.push(['beginPath']),
    closePath: () => ops.push(['closePath']),
    rect: (x, y, w, h) => ops.push(['rect', x, y, w, h]),
    clip: () => ops.push(['clip']),
    arc: (x, y, r) => ops.push(['arc', x, y, r]),
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    roundRect: () => {},
    fill: () => {},
    stroke: () => {},
    fillText: () => {},
    drawImage: () => {},
    setLineDash: () => {},
    measureText: (s) => ({ width: String(s || '').length * 7 }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  });
  const listeners = new Map();
  const makeCanvas = () => ({
    width: Math.round(W * dpr),
    height: Math.round(H * dpr),
    style: {},
    parentElement: null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }),
    getContext: (type) => (type === '2d' ? makeCtx() : null),
    addEventListener: (t, fn) => {
      if (!listeners.has(t)) listeners.set(t, []);
      listeners.get(t).push(fn);
    },
    setAttribute: () => {},
    setPointerCapture: () => {},
    remove: () => {},
  });
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevPath2D = globalThis.Path2D;
  globalThis.document = { createElement: () => makeCanvas() };
  globalThis.window = {
    devicePixelRatio: dpr,
    addEventListener: () => {},
    matchMedia: () => ({ matches: false }),
  };
  globalThis.Path2D = class Path2D {
    moveTo() {}
    lineTo() {}
    arc() {}
    quadraticCurveTo() {}
    closePath() {}
  };
  const canvas = makeCanvas();
  const restore = () => {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
  };
  return { canvas, ops, restore, emit: (type) => { for (const fn of listeners.get(type) || []) fn(); } };
}

test('disc.setZoom clamps zoom and updates Rpx, scaleE, radius, toPoint, unitAt, paintView across H, E, S, B', () => {
  const env = makeMock2DCanvas(800, 600, 1);
  try {
    const zoomCalls = [];
    const disc = createDisc(env.canvas, {
      onZoom: (f, x, y) => zoomCalls.push({ f, x, y }),
      isWheelZoomKey: (ev) => !!ev.ctrlKey,
    });
    assert.equal(disc.zoom, 1);
    const RpxBase = Math.max(10, (0.94 * 600) / 2);
    const scaleEBase = RpxBase / 2.35;
    assert.equal(disc.Rpx(), RpxBase);
    assert.ok(Math.abs(disc.scaleE - scaleEBase) < 1e-12);

    // Clamp bounds (0.35 to 8.0; a ball's ends, and the far one of the hyperbolic plane, are the page's to say: page-ask.js)
    assert.equal(disc.setZoom(0.05), 0.35);
    assert.equal(disc.zoom, 0.35);
    disc.kind = 'B';
    assert.equal(disc.setZoom(25), 8.0);
    assert.equal(disc.zoom, 8.0);
    disc.kind = 'S';
    assert.equal(disc.setZoom(0.2275), 0.2275);
    assert.equal(disc.zoom, 0.2275);
    disc.kind = 'H';
    assert.equal(disc.setZoom(25), 25);
    assert.equal(disc.zoom, 25);
    assert.equal(disc.setZoom(40), 40);
    assert.equal(disc.zoom, 40);
    assert.equal(disc.setZoom(1e12), 1e12);
    assert.equal(disc.zoom, 1e12);
    assert.equal(disc.setZoom(1), 1);

    // H - disc
    disc.kind = 'H';
    disc.setChart('disc', 0);
    const r1 = disc.radius();
    const pt1 = disc.toPoint(400 + 80, 300);
    const u1 = disc.unitAt([0, 0, 1]);
    const pv1 = disc.paintView();
    assert.equal(pv1.zoom, 1);
    assert.equal(pv1.Rpx, RpxBase);
    assert.ok(Math.abs(pv1.originScale - RpxBase / 2) < 1e-12);

    disc.setZoom(2.5);
    assert.equal(disc.zoom, 2.5);
    assert.ok(Math.abs(disc.Rpx() - RpxBase * 2.5) < 1e-12);
    assert.ok(Math.abs(disc.scaleE - scaleEBase * 2.5) < 1e-12);
    const r2 = disc.radius();
    const pt2 = disc.toPoint(400 + 80, 300);
    const u2 = disc.unitAt([0, 0, 1]);
    const pv2 = disc.paintView();
    assert.equal(pv2.zoom, 2.5);
    assert.ok(Math.abs(pv2.Rpx - RpxBase * 2.5) < 1e-12);
    assert.ok(Math.abs(pv2.originScale - (RpxBase * 2.5) / 2) < 1e-12);
    assert.ok(Math.abs(u2 - u1 / 2.5) < 1e-12);
    assert.ok(Math.abs(pt2.z[0] - pt1.z[0] / 2.5) < 1e-12);
    assert.ok(Number.isFinite(r2) && r2 > 0 && r2 !== r1);

    // H - uhp: ORIGIN stays anchored at (cx, y0Base - SBase), horizon y0 moves off-screen when zoom > 1
    disc.setZoom(1);
    disc.setChart('uhp', 0);
    const gU1 = disc.paintView().geom;
    const cyUhp = gU1.y0 - gU1.S;
    const origin1 = disc.toPoint(400, cyUhp);
    assert.ok(Math.hypot(origin1.p[0], origin1.p[1], origin1.p[2] - 1) < 1e-12);

    disc.setZoom(3);
    const pvU3 = disc.paintView();
    const gU3 = pvU3.geom;
    const origin3 = disc.toPoint(400, cyUhp);
    assert.ok(Math.hypot(origin3.p[0], origin3.p[1], origin3.p[2] - 1) < 1e-12, 'UHP ORIGIN must stay anchored across zoom');
    assert.ok(gU3.y0 > 600, 'UHP horizon pushes below canvas bottom at zoom=3');
    assert.ok(Math.abs(gU3.S - gU1.S * 3) < 1e-12);
    assert.ok(Math.abs(disc.unitAt([0, 0, 1]) - 1 / (gU1.S * 3)) < 1e-12);
    assert.ok(Math.abs(pvU3.originScale - gU1.S * 3) < 1e-12);

    // H - klein
    disc.setChart('klein', 0);
    disc.setZoom(1);
    const uK1 = disc.unitAt([0, 0, 1]);
    const ptK1 = disc.toPoint(400 + 60, 300);
    disc.setZoom(2);
    const uK2 = disc.unitAt([0, 0, 1]);
    const ptK2 = disc.toPoint(400 + 60, 300);
    const pvK2 = disc.paintView();
    assert.ok(Math.abs(uK2 - uK1 / 2) < 1e-12);
    assert.ok(Math.hypot(ptK2.p[0], ptK2.p[1]) < Math.hypot(ptK1.p[0], ptK1.p[1]));
    assert.ok(Math.abs(pvK2.originScale - RpxBase * 2) < 1e-12);

    // E - Euclidean plane
    disc.kind = 'E';
    disc.setZoom(1);
    const rE1 = disc.radius();
    const uE1 = disc.unitAt([0, 0, 1]);
    const ptE1 = disc.toPoint(400 + 100, 300);
    disc.setZoom(2);
    const rE2 = disc.radius();
    const uE2 = disc.unitAt([0, 0, 1]);
    const ptE2 = disc.toPoint(400 + 100, 300);
    const pvE2 = disc.paintView();
    assert.ok(rE2 < rE1);
    assert.ok(Math.abs(uE2 - uE1 / 2) < 1e-12);
    assert.ok(Math.abs(ptE2.z[0] - ptE1.z[0] / 2) < 1e-12);
    assert.ok(Math.abs(pvE2.scaleE - scaleEBase * 2) < 1e-12);
    assert.ok(Math.abs(pvE2.originScale - scaleEBase * 2) < 1e-12);

    // S - Sphere globe
    disc.kind = 'S';
    disc.setZoom(1);
    assert.equal(disc.radius(), 2);
    const uS1 = disc.unitAt([0, 0, 1]);
    const ptS1 = disc.toPoint(400 + 50, 300);
    const pvS1 = disc.paintView();
    disc.setZoom(2);
    const uS2 = disc.unitAt([0, 0, 1]);
    const ptS2 = disc.toPoint(400 + 50, 300);
    const pvS2 = disc.paintView();
    assert.ok(Math.abs(uS2 - uS1 / 2) < 1e-12, 'globe unitAt halves at zoom=2');
    assert.ok(Math.abs(pvS2.originScale - pvS1.originScale * 2) < 1e-12, 'globe originScale doubles at zoom=2');
    assert.ok(Math.hypot(ptS2.p[0], ptS2.p[1]) < Math.hypot(ptS1.p[0], ptS1.p[1]), 'globe toPoint scales with zoom');

    // B - Bad orbifold + clipping at high zoom
    disc.kind = 'B';
    disc.setZoom(3);
    assert.equal(disc.toPoint(400, 300), null);
    assert.equal(disc.radius(), 2);
    const pvB = disc.paintView();
    assert.equal(pvB.zoom, 3);
    assert.ok(Math.abs(pvB.Rpx - RpxBase * 3) < 1e-12);

    env.ops.length = 0;
    disc.draw({
      kind: 'B',
      zoom: 4,
      bad: {
        wedges: [[[0, 0], [1.5, 0], [0, 1.5]]],
        topPole: { x: 0, y: 0.4, label: '2' },
        title: 'Bad *2',
      },
      colors: ['#0072B2', '#D55E00'],
      names: [],
    });
    assert.equal(disc.zoom, 4);
    assert.ok(env.ops.some((op) => op[0] === 'rect' && op[1] === 0 && op[2] === 0 && op[3] === 800 && op[4] === 600));
    assert.ok(env.ops.some((op) => op[0] === 'clip'));
    assert.ok(env.ops.some((op) => op[0] === 'arc' && Math.abs(op[3] - RpxBase * 4 * 0.72 * 1.02) < 1e-6));
    assert.equal(zoomCalls.length, 0);
  } finally {
    env.restore();
  }
});

function createMinimalFluidGLMockEnv() {
  const uniformCalls = [];
  let nextId = 1;
  const uniformNames = new Map();
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, LINEAR: 0x2601, NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814,
    RG32F: 0x8230, RGBA8: 0x8058, RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b,
    FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401, UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44, TRIANGLES: 0x0004, INVALID_INDEX: 0xffffffff,
    POINTS: 0x0000, ZERO: 0, ONE: 1, CONSTANT_COLOR: 0x8001,
    getExtension: () => ({}),
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => {
      s.uniforms = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { if (s.uniforms) p.uniforms.push(...s.uniforms); },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    useProgram: () => {},
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    activeTexture: () => {},
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},        // (the Jets' sparks are laid into their row with it, and drawn with a blend)
    scissor: () => {},
    enable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    disable: () => {},
    clearColor: () => {},
    clear: () => {},
    drawArrays: () => {},
    uniform1i: (loc, v) => { if (loc) uniformCalls.push([loc.name, v]); },
    uniform2i: (loc, a, b) => { if (loc) uniformCalls.push([loc.name, a, b]); },
    uniform1f: (loc, v) => { if (loc) uniformCalls.push([loc.name, v]); },
    uniform2f: (loc, a, b) => { if (loc) uniformCalls.push([loc.name, a, b]); },
    uniform3f: (loc, a, b, c) => { if (loc) uniformCalls.push([loc.name, a, b, c]); },
    uniform4f: (loc, a, b, c, d) => { if (loc) uniformCalls.push([loc.name, a, b, c, d]); },
    uniform1fv: () => {},
    uniform2fv: () => {},
    uniform3fv: () => {},
    uniform4fv: () => {},
    uniformMatrix3fv: () => {},
  };
  const canvas = {
    width: 0,
    height: 0,
    className: 'fluid-gl',
    style: {},
    parentElement: { insertBefore: () => {} },
    getContext: (type) => (type === 'webgl2' ? gl : null),
    addEventListener: () => {},
    setAttribute: () => {},
  };
  const overlayCanvas = {
    parentElement: canvas.parentElement,
    getContext: () => null,
    addEventListener: () => {},
    setAttribute: () => {},
  };
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 1 };
  const restore = () => {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  };
  return { overlayCanvas, uniformCalls, restore };
}

test('fluidGL.render threads zoom into Rpx, UHP geometry, and meshYMax clamping', () => {
  const env = createMinimalFluidGLMockEnv();
  try {
    resetFlags();
    const m = makeModel(parseSignature('23i'));
    const dom = buildFluidDomain(m);
    const fgl = createFluidGL(env.overlayCanvas);
    fgl.setVisible(true);
    fgl.setDomain(dom, { preserve: false });
    const pic = picToDomMatrix(m, dom);

    const G1 = chartGeom('uhp', 800, 600, defaultUhpAngle(m));
    env.uniformCalls.length = 0;
    fgl.render({ W: 800, H: 600, dpr: 1, chart: 'uhp', uhpAngle: G1.uhpAngle, zoom: 3, picToDom: pic });

    const uRpx = env.uniformCalls.filter((c) => c[0] === 'uRpx').pop();
    const uUhp = env.uniformCalls.filter((c) => c[0] === 'uUhp').pop();
    const uMeshYMax = env.uniformCalls.filter((c) => c[0] === 'uMeshYMax').pop();
    assert.ok(uRpx && Math.abs(uRpx[1] - G1.Rpx * 3) < 1e-9, 'uRpx uses zoomed Rpx');
    const expectedY0 = (G1.y0 - G1.S) + G1.S * 3;
    assert.ok(uUhp && Math.abs(uUhp[1] - expectedY0) < 1e-9 && Math.abs(uUhp[2] - G1.S * 3) < 1e-9, 'uUhp uses zoomed y0 and S');
    assert.ok(uMeshYMax && uMeshYMax[1] === 600, 'uMeshYMax clamps zoomed G.y0 > H to H');
  } finally {
    env.restore();
  }
});

test('fluidShutter suppresses shutter blur on zoom changes and fluid-loop passes zoom/Rpx/scaleE to fluidGL.render', () => {
  const env = createMinimalFluidGLMockEnv();
  try {
    resetFlags();
    const m = makeModel(parseSignature('23i'));
    let zoom = 1;
    const RpxBase = (0.94 * 600) / 2;
    const discMock = {
      get zoom() { return zoom; },
      get scaleE() { return (RpxBase / 2.35) * zoom; },
      Rpx: () => RpxBase * zoom,
      rect: () => ({ width: 800, height: 600 }),
      stop: () => {},
      paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 * zoom }),
    };
    const loopCtrl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'fluid',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => false,
      isShown2: () => true,
      isDecomposing: () => false,
      getMotionShutter: () => 1,
      getDisc: () => discMock,
      request: () => {},
    });
    loopCtrl.applyOnLoad();

    // Frame 1 at zoom = 1
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    assert.equal(loopCtrl.fluidShutter().shut, 0);
    assert.equal(loopCtrl.wasShut(), false);

    // Frame 2 at zoom = 1 with motion -> shutter active (after shifting model so travel > threshold)
    shift(m, tx(0.15));
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    const shutCountBeforeZoom = loopCtrl.fluidShutter().shut;
    assert.equal(shutCountBeforeZoom, 1);
    assert.equal(loopCtrl.wasShut(), true);

    // Frame 3: zoom changes to 1.5 with motion -> shutter MUST be suppressed
    zoom = 1.5;
    shift(m, tx(0.15));
    env.uniformCalls.length = 0;
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    assert.equal(loopCtrl.fluidShutter().shut, shutCountBeforeZoom, 'zoom change must suppress shutter blur');
    assert.equal(loopCtrl.wasShut(), false, 'wasShut must be false when zoom changed');
    const uRpx = env.uniformCalls.filter((c) => c[0] === 'uRpx').pop();
    assert.ok(uRpx && Math.abs(uRpx[1] - RpxBase * 1.5) < 1e-9, 'stepAndRender passes zoomed Rpx');

    // Frame 4 at steady zoom = 1.5 with motion -> shutter resumes
    shift(m, tx(0.15));
    assert.equal(loopCtrl.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }), true);
    assert.equal(loopCtrl.fluidShutter().shut, shutCountBeforeZoom + 1);
    assert.equal(loopCtrl.wasShut(), true);

    // stepForShot also passes zoomed Rpx
    zoom = 2.0;
    loopCtrl.setNeedsRender(true);
    env.uniformCalls.length = 0;
    loopCtrl.stepForShot({ width: 800, height: 600 }, 1);
    const uRpx2 = env.uniformCalls.filter((c) => c[0] === 'uRpx').pop();
    assert.ok(uRpx2 && Math.abs(uRpx2[1] - RpxBase * 2.0) < 1e-9, 'stepForShot passes zoomed Rpx');
  } finally {
    env.restore();
  }
});

// (the Waves and the Ripples have renderers of their own, which the loop hands the same exposure: fluid-loop.js, renderOwn)
for (const [chart, sig, print] of [['disc', '*2223', 'jets'], ['klein', '3333', 'fluid'], ['disc', '3333', 'fields'], ['klein', '*2223', 'waves']]) {
  test(`off-centre zoom exposes only the recorded gesture on ${chart} ${print}`, t => {
    const env = createMinimalFluidGLMockEnv();
    t.after(env.restore);
    resetFlags();
    const m = makeModel(sig), own = print === 'fields' || print === 'waves';
    const { width, height } = pick('laptop-frame')[0].viewport;
    let cx = width / 2, cy = height / 2;
    const disc = {
      rect: () => ({ width, height }), zoom: 1, cx: () => cx, cy: () => cy,
      Rpx: () => 0.47 * Math.min(width, height) * disc.zoom,
      paintView: () => ({ W: width, H: height, targetPx: 20, originScale: 200 * disc.zoom }),
    };
    const loop = createFluidLoop({
      canvas: env.overlayCanvas, getModel: () => m, getPrintKind: () => (own ? 'jets' : print), getProgramme: () => print,
      getDisc: () => disc, getChartKind: () => chart, getUhpAngle: () => 0,
      isShown2: () => true, isDark: () => true, isDecomposing: () => false, getMotionShutter: () => 1, request() {},
    });
    loop.applyOnLoad();
    const render = own ? t.mock.method(loop.getOwnGL(), 'render', () => true) : t.mock.method(loop.gl, 'render');
    const draw = motion => {
      render.mock.resetCalls();
      assert.equal(loop.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }, motion), true);
      const frame = render.mock.calls.at(-1).arguments[0], before = own ? frame.shut?.before : frame.before;
      assert.equal(loop.wasShut(), !!before);
      return before;
    };
    // As in disc.setZoomAbout, a fixed pointer changes both radius and centre in CSS pixels.
    const zoomAbout = (ratio, x, y) => {
      const oldX = cx, oldY = cy;
      cx = x + ratio * (cx - x);
      cy = y + ratio * (cy - y);
      disc.zoom *= ratio;
      return { zoomLogDelta: Math.log(ratio), zoomDx: cx - oldX, zoomDy: cy - oldY };
    };
    assert.equal(draw(), undefined);
    for (const [ratio, x, y] of [[1.2, width * 0.62, height * 0.32], [0.9, width * 0.37, height * 0.63]]) {
      const motion = zoomAbout(ratio, x, y);
      const before = draw({ ...motion, holding: true });
      assert.ok(before, 'the pivot may be away from the centre');
      assert.ok(Math.abs(before.zoomLogDelta - Math.log(ratio)) < 1e-10);
      assert.ok(Math.abs(before.zoomOffsetX - (cx - x)) < 1e-6);
      assert.ok(Math.abs(before.zoomOffsetY - (cy - y)) < 1e-6);
      assert.equal(draw({ holding: true }), undefined, 'a stationary pinch stays sharp');
    }
    for (const key of ['zoomDx', 'zoomDy', 'zoomLogDelta']) {
      const step = zoomAbout(1.05, width / 3, height / 4);
      assert.equal(draw({ ...step, [key]: -step[key] }), undefined, `mismatched ${key}`);
    }
    const next = zoomAbout(1.05, width / 3, height / 4);
    assert.equal(draw({ zoomLogDelta: next.zoomLogDelta }), undefined, 'unreported centre displacement');
    cx = width / 2; cy = height / 2; disc.zoom = 1;
    assert.equal(draw(), undefined, 'reset cannot carry a gesture across views');
  });
}

test('off-centre zoom exposes only the recorded gesture on riemann jets and all five sphere charts expose radial zoom', t => {
  const env = createMinimalFluidGLMockEnv();
  t.after(env.restore);
  resetFlags();
  const { width, height } = pick('laptop-frame')[0].viewport;

  // 1. Off-centre Riemann zoom (reuses disc's pivot displacement check and offset).
  {
    const m = makeModel('442');
    const V = defaultRiemannView('wallpaper');
    let cx = width / 2, cy = height / 2;
    const disc = {
      rect: () => ({ width, height }), zoom: 1.823, cx: () => cx, cy: () => cy,
      scaleE: 200,
      Rpx: () => 0.47 * Math.min(width, height) * disc.zoom,
      euclidGeom: () => ({ chart: 'riemann', chartId: 2, cx, cy, Rpx: 0.47 * Math.min(width, height) * disc.zoom, riemannView: V }),
      paintView: () => ({ W: width, H: height, targetPx: 20, originScale: 200 * disc.zoom }),
    };
    const loop = createFluidLoop({
      canvas: env.overlayCanvas, getModel: () => m, getPrintKind: () => 'jets', getProgramme: () => 'jets',
      getDisc: () => disc, getChartKind: () => 'riemann', getUhpAngle: () => 0, getRiemannView: () => V,
      isShown2: () => true, isDark: () => true, isDecomposing: () => false, getMotionShutter: () => 2, request() {},
    });
    loop.applyOnLoad();
    const render = t.mock.method(loop.gl, 'render');
    const draw = motion => {
      render.mock.resetCalls();
      assert.equal(loop.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }, motion), true);
      const { before } = render.mock.calls.at(-1).arguments[0];
      assert.equal(loop.wasShut(), !!before);
      return before;
    };
    const zoomAbout = (ratio, x, y) => {
      const oldX = cx, oldY = cy;
      cx = x + ratio * (cx - x);
      cy = y + ratio * (cy - y);
      disc.zoom *= ratio;
      return { zoomLogDelta: Math.log(ratio), zoomDx: cx - oldX, zoomDy: cy - oldY };
    };
    assert.equal(draw(), undefined);
    for (const [ratio, x, y] of [[1.15, width * 0.65, height * 0.35], [0.88, width * 0.36, height * 0.62]]) {
      const motion = zoomAbout(ratio, x, y);
      const before = draw({ ...motion, holding: true });
      assert.ok(before, 'off-centre Riemann zoom must engage shutter');
      assert.ok(Math.abs(before.zoomLogDelta - Math.log(ratio)) < 1e-10);
      assert.ok(Math.abs(before.zoomOffsetX - (cx - x)) < 1e-6);
      assert.ok(Math.abs(before.zoomOffsetY - (cy - y)) < 1e-6);
      assert.equal(draw({ holding: true }), undefined, 'stationary Riemann pinch stays sharp');
    }
    for (const key of ['zoomDx', 'zoomDy', 'zoomLogDelta']) {
      const step = zoomAbout(1.05, width / 3, height / 4);
      assert.equal(draw({ ...step, [key]: -step[key] }), undefined, `mismatched Riemann ${key}`);
    }
    const next = zoomAbout(1.05, width / 3, height / 4);
    assert.equal(draw({ zoomLogDelta: next.zoomLogDelta }), undefined, 'unreported Riemann centre displacement');
    cx = width / 2; cy = height / 2; disc.zoom = 1.823;
    assert.equal(draw(), undefined, 'reset cannot carry Riemann zoom across views');
  }

  // 2. All 5 spherical charts expose radial zoom, hold sharp, and clear on reset.
  for (const [chart, sig] of [['globe', '432'], ['stereo', '*432'], ['projdisc', '*432'], ['lambert', '432'], ['peirce', '*432']]) {
    const m = makeModel(sig);
    const disc = {
      rect: () => ({ width, height }), zoom: 1.2, cx: () => width / 2, cy: () => height / 2,
      Rpx: () => 0.47 * Math.min(width, height) * disc.zoom,
      paintView: () => ({ W: width, H: height, targetPx: 20, originScale: 200 * disc.zoom }),
    };
    const loop = createFluidLoop({
      canvas: env.overlayCanvas, getModel: () => m, getPrintKind: () => 'jets', getProgramme: () => 'jets',
      getDisc: () => disc, getChartKind: () => chart, getUhpAngle: () => 0,
      isShown2: () => true, isDark: () => true, isDecomposing: () => false, getMotionShutter: () => 2, request() {},
    });
    loop.applyOnLoad();
    const render = t.mock.method(loop.gl, 'render');
    const draw = motion => {
      render.mock.resetCalls();
      assert.equal(loop.stepAndRender(1 / 60, { stepSec: 1 / 60, openSec: 1 / 60 }, motion), true);
      const { before } = render.mock.calls.at(-1).arguments[0];
      assert.equal(loop.wasShut(), !!before, `${chart}: wasShut matches before`);
      return before;
    };
    assert.equal(draw(), undefined);
    for (const ratio of [1.15, 0.87]) {
      disc.zoom *= ratio;
      const before = draw({ zoomLogDelta: Math.log(ratio), holding: true });
      assert.ok(before, `${chart}: radial zoom ratio ${ratio} engages shutter`);
      assert.ok(Math.abs(before.zoomLogDelta - Math.log(ratio)) < 1e-10, `${chart}: zoomLogDelta preserved`);
      assert.equal(draw({ holding: true }), undefined, `${chart}: stationary hold stays sharp`);
    }
    disc.zoom = 1.2;
    assert.equal(draw(), undefined, `${chart}: reset stays sharp`);
  }
});

test('a turning globe reuses the bare rim and repaints after overlay or layout changes', (t) => {
  const { canvas, restore, emit } = makeMock2DCanvas(400, 400, 2);
  t.after(restore);
  const ctx = canvas.getContext('2d');
  canvas.getContext = () => ctx;
  const clear = t.mock.method(ctx, 'clearRect');
  const stroke = t.mock.method(ctx, 'stroke');
  const disc = createDisc(canvas);
  const opts = {
    kind: 'S', sphereChart: 'globe', fluid: true, marks: false, names: [null], colors: ['#555555'],
    scene: { cones: [{ f: 0, p: [0, 0, 1], order: 3 }] },
  };
  const draw = (changes = {}) => {
    const before = clear.mock.callCount();
    disc.draw({ ...opts, ...changes });
    return clear.mock.callCount() - before;
  };
  assert.equal(draw(), 1);
  assert.equal(draw({ scene: null, sphereView: [0, -1, 0, 1, 0, 0, 0, 0, 1] }), 0);
  assert.equal(stroke.mock.callCount(), 1);
  assert.equal(draw({ dark: true }), 1);
  assert.equal(draw(), 1);
  assert.equal(draw({ zoom: 1.25 }), 1);
  assert.equal(draw(), 0);
  assert.equal(draw({ marks: true }), 1);
  assert.equal(disc.marksShown().cones, 1);
  assert.equal(draw(), 1);
  assert.equal(disc.marksShown().cones, 0);
  for (const change of [{ names: ['A'] }, { fluidOverlaySkip: true }, { fluid: false }, { sphereChart: 'stereo' }]) {
    assert.equal(draw(change), 1);
    assert.equal(draw(), 1);
    assert.equal(draw(), 0);
  }
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 420, height: 400 });
  disc.resize();
  assert.equal(draw(), 1);
  assert.equal(draw(), 0);
  emit('contextrestored');
  assert.equal(draw(), 1);
});

test('222× UHP Clocks carries the same visible labels as the full walk, even on long swipes', (t) => {
  const { canvas, restore } = makeMock2DCanvas(448, 477, 2);
  t.after(restore);
  const model = decode('k=222x'), feats = featuresOf(model), angle = defaultUhpAngle(model);
  assert.ok(decByDefault(model, false));
  const control = createDisc(canvas), fast = createDisc(canvas);
  for (const d of [control, fast]) d.setChart('uhp', angle);
  const noop = () => {}, no = () => false, empty = () => [];
  let full;
  const scene = createSceneHelper({
    page: {
      view: { m: model, moves: 0, feats, featAt: new Map(feats.map((f) => [f.key, f])), chartKind: 'uhp', uhpAngle: angle, patZoom: 1 },
      pane: { collar: [] }, print: { kind: 'clocks' }, choice: { sel: [], active: null, pv: null },
    },
    ensureGeoFresh: noop, getDisc: () => control,
    getFluid: noop, getLodGov: () => ({ jsEma: 0, lod: 0 }),
    getGovernor: noop, isPaneOn: no, isInLodStill: no, strandy: no, both: no, fluidy: no, marksOn: no,
    figureTheta: empty, figured: no, setSceneState: (sc) => { full = sc; },
  });
  const opts = {
    kind: 'H', chart: 'uhp', uhpAngle: angle, print: 'clocks', fluid: true, marks: false, collar: [],
    names: feats.map((f) => f.name), colors: feats.map((f) => f.color), orders: feats.map((f) => f.order),
  };
  const blank = { cones: [], lines: [], ideal: [] };
  function draw(dx) {
    const rest = !dx;
    if (!rest) {
      const { S } = uhpBorelMotion(angle, [0, 1], [dx, 1]);
      shift(model, S);
      control.carry(S);
      fast.carry(S);
    }
    const carryNames = !rest && fast.canCarryNames();
    scene.buildSceneForCurrent(null, false, !rest);
    control.draw({ ...opts, rest, scene: full });
    fast.draw({ ...opts, rest, scene: carryNames ? blank : full, carryNames });
    const actual = fast.names(), wanted = control.names();
    assert.equal(actual.length, wanted.length);
    for (const [i, ref] of wanted.entries()) {
      const tag = actual[i];
      assert.equal(tag.f, ref.f);
      assert.ok(Math.abs(tag.seen - ref.seen) < 1e-7);
      if (ref.seen) assert.ok(Math.hypot(tag.x - ref.x, tag.y - ref.y) < 1e-5);
    }
    return carryNames;
  }
  assert.equal(fast.canCarryNames(), false);
  draw();
  assert.ok(fast.names().some((tag) => tag.seen));
  let carried = 0;
  for (let i = 0; i < 250; i++) if (draw(i % 50 < 25 ? 0.015 : -0.015)) carried++;
  assert.equal(carried, 246);
  control.namesMoved();
  fast.namesMoved();
  assert.equal(draw(0.02), false, 'a changed surface must re-match before it can carry again');
  assert.equal(draw(-0.02), true);
  assert.equal(draw(4), false, 'a tag near the culling boundary needs the full walk');
  for (let i = 0; i < 40; i++) draw(0.4);
  control.settleNames();
  fast.settleNames();
  assert.equal(fast.canCarryNames(), false);
  draw();
  assert.ok(fast.names().some((tag) => tag.seen));
});

// His note of Fri 11 Dec 2026, 22:04: "If I zoom out, the, the outline of the thing just appears and disappears". Zoomed in
// until the picture's corners lie inside the disc, the edge of the scene, where copies fade (chain-gl-insts.js,
// setFadeZUniform: the last 0.65 of a scene wider than 2.5), lay inside the picture: on 3333 at zoom 2.5 6 of the 82 bands
// in sight were gone and 28 pale.
test('zoomed in on the disc and on Klein\'s chart, every band in sight is in the scene and none of it in the fade at its edge', () => {
  const none = () => null, no = () => false, at = [0, 0, 0];
  for (const { id, viewport: v } of pick('ipad-chrome,pixel-10')) for (const chart of ['disc', 'klein']) for (const sig of ['oo', '3333', '22222', '288', 'o33']) {
    let seen = 0; const lacking = [];
    for (const zoom of [2.5, 3, 4]) for (let k = 0; k < 4; k++) {
      const m = makeModel(parseSignature(sig)); shift(m, mul(rot(0.7 * k), tx(0.23 * k))); fence(m);
      const feats = featuresOf(m), collar = rimsMapToCollar(rims(m, Object.fromEntries(feats.map((f) => [f.key, 0]))), feats), of = new Map(feats.map((f, i) => [f.key, i])), reach = Math.max(...collar.map((c) => (c && c.reach) || 0));
      const G = chartGeom(chart, v.width > 900 ? v.width / 2 : v.width, v.height, 0, zoom), disc = { radius: () => viewRadius(G), cornerAt: () => cornerRadius(G), hasChainGL: () => true };
      const { sceneRadius } = createSceneHelper({
        page: { view: { m, chartKind: chart, feats }, pane: { collar }, print: { kind: 'chain', size: [], cornerSize: [] } },
        getDisc: () => disc,
        strandy: () => true, figured: no, getGovernor: none,
      });
      const R = sceneRadius(), whole = R > 2.5 ? Math.cosh(R - 0.65) : Infinity, corner = cornerRadius(G); if (!Number.isFinite(corner)) continue;
      const copies = (r) => { const sc = scene(m, r, { cache: false }); return [...sc.cones.map((c) => [c.f, c.T]), ...sc.rows.map((r) => [of.get('c' + r.c + (r.s === 0 ? '-' : r.s === 1 ? '+' : '')), r.F])].filter(([f, T]) => T && collar[f]); };
      const key = ([f, T]) => f + '|' + T.map((v) => Math.round(v * 50)).join(), have = new Set(copies(R).map(key));
      // (the fade goes by the middle of the band itself, chain-gl.js, centerPt; a band that does not close has none)
      const mid = collar.map((c) => { if (!c || c.open) return null; const t = [0, 1, 2].map((i) => c.reduce((a, q) => a + q[i], 0)), n = Math.sqrt(t[2] * t[2] - t[0] * t[0] - t[1] * t[1]); return t.map((v) => v / n); });
      for (const [f, T] of copies(Math.min(7.4, corner + reach + 0.8))) {
        if (!collar[f].some((q) => { projectInto(G, apply(T, q), at); return at[0] > 0 && at[0] < G.W && at[1] > 0 && at[1] < G.H && 2 * (collar[f].rib || 0.075) * at[2] >= 1.5; })) continue;
        seen++; if (!have.has(key([f, T])) || (mid[f] && apply(T, mid[f])[2] > whole)) lacking.push(`zoom ${zoom}, view ${k}, feature ${f}`);
      }
    }
    assert.ok(seen > 15, `${id}, ${chart}, ${sig}: ${seen} bands in sight`);
    assert.equal(lacking.length, 0, `${id}, ${chart}, ${sig}: ${lacking.length} of the ${seen} bands in sight are gone or pale (${lacking.slice(0, 4).join('; ')})`);
  }
  // (a figure reaches 0.83 of its size from its place, and the prints that draw neither keep the scene they had)
  const G = chartGeom('disc', 688, 894, 0, 3), helper = (over) => createSceneHelper({
    page: { view: { m: { kind: 'H', st: { orders: [] } }, chartKind: 'disc' }, pane: { collar: [] }, print: { kind: 'commas', size: [0.4, 1], cornerSize: [0.3] } },
    getDisc: () => ({ radius: () => viewRadius(G), cornerAt: () => cornerRadius(G), hasChainGL: () => true }),
    strandy: no, figured: no, getGovernor: none, ...over,
  }).sceneRadius();
  assert.ok(Math.abs(helper({ figured: () => true }) - (cornerRadius(G) + 0.83 + 0.65)) < 1e-9);
  assert.equal(helper({}), viewRadius(G));
});

// Until Mon 14 Dec 2026 domain-gl.js and chain-gl.js each laid their pictures by a resolveChartGeom of their own (take-out
// item disc-15): chart.js's chartGeomAt is the one now. The two stand below as they stood at 7fe34ba, and chartGeomAt is
// held to each, number for number (Object.is: +0 is not -0, NaN is NaN), over what each was handed: the folding pass's
// callers hand a turn, a chart and a zoom already made sound (opts.uhpAngle || 0, opts.chart || 'disc', opts.zoom || 1),
// chain-gl's callers whatever they have. Neither is ever handed a null place: there the two did not agree (the folding
// pass's laid the picture at null, chain-gl's kept the chart's own), and chartGeomAt does as the folding pass's did.
test('chartGeomAt gives the numbers of both resolveChartGeom it replaced, over what each was handed', () => {
  const domainWas = (chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1) => {
    const G = chartGeom(chart || 'disc', W, H, uhpAngle || 0, zoom || 1);
    if (cx !== undefined) G.cx = cx;
    if (cy !== undefined) G.cy = cy;
    if (Rpx !== undefined) G.Rpx = Rpx;
    return G;
  };
  const chainWas = (chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1) => {
    let G = chartGeom(chart, W, H, uhpAngle, zoom);
    if (G.zoom === undefined) {
      const zm = clampPatZoom(zoom);
      if (zm !== 1) {
        const RpxBase = G.Rpx, y0Base = G.y0, SBase = G.S, S = SBase * zm, y0 = (y0Base - SBase) + S, zRpx = RpxBase * zm;
        G = { ...G, Rpx: zRpx, RpxBase, y0, y0Base, S, SBase, originScale: G.chartId === 1 ? S : G.chartId === 2 ? zRpx : zRpx / 2, zoom: zm };
      }
    }
    return (cx !== undefined || cy !== undefined || Rpx !== undefined) ? { ...G, cx: cx ?? G.cx, cy: cy ?? G.cy, Rpx: Rpx ?? G.Rpx } : G;
  };
  const differs = (a, b) => {
    if (Object.keys(a).join() !== Object.keys(b).join()) return 'its fields';
    return Object.keys(a).find((k) => !Object.is(a[k], b[k])) || null;
  };
  let n = 0;
  for (const chart of [undefined, null, '', 0, 1, 2, 'disc', 'uhp', 'klein', 'plane']) for (const [W, H] of [[2, 2], [412, 640], [900, 700], [1376.5, 931.25], [0, 0], [5000, 40]])
    for (const a of [undefined, 0, -0, 0.3, -1.2, Math.PI, 1e-300, null, NaN]) for (const zoom of [undefined, 0, -1, 0.35, 1, 1.0000000000000002, 2.5, 32, 100, NaN, null, Infinity, -0])
      for (const [cx, cy, Rpx] of [[undefined, undefined, undefined], [450, 350, 329], [0, -0, 1e9], [NaN, 1.5, undefined], [undefined, 7, undefined]]) {
        const raw = [chart, W, H, a, cx, cy, Rpx, zoom], sound = [chart || 'disc', W, H, a || 0, cx, cy, Rpx, zoom || 1];
        const c = differs(chartGeomAt(...raw), chainWas(...raw)), d = differs(chartGeomAt(...sound), domainWas(...sound));
        assert.equal(c, null, `chain-gl's, at ${String(raw)}: ${c}`);
        assert.equal(d, null, `the folding pass's, at ${String(sound)}: ${d}`);
        n++;
      }
  assert.equal(n, 10 * 6 * 9 * 13 * 5);
  // (a place and a radius handed stand in for the chart's own; the rest is the chart's at the zoom)
  const G = chartGeomAt('uhp', 900, 700, 0.4, 400, 300, 250, 2), C = chartGeom('uhp', 900, 700, 0.4, 2);
  assert.deepEqual([G.cx, G.cy, G.Rpx, G.y0, G.S, G.zoom], [400, 300, 250, C.y0, C.S, 2]);
});
