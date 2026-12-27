import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf, tcSetRetryMs, picToDomMatrix } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { tcGroup } from '../src/tc-kernel.js';
import { buildClocks } from '../src/clocks.js';
import { flatCell, scaleOf, createBallPainter } from '../src/clocks-ball-gl.js';
import { createClocksShutter } from '../src/clocks-shutter-gl.js';
import { createClocksView } from '../src/clocks-view.js';
import { createDomainGLPass } from '../src/domain-gl.js';
import { createChainGL } from '../src/chain-gl.js';
import { createKagomeCells } from '../src/kagome-geom.js';
import { weave, linesOf } from '../src/weave.js';
import { kagomeOf } from '../src/weaving.js';
import { scene } from '../src/pattern.js';
import { chartGeom, project, unproject, scaleAt } from '../src/chart.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { resetFlags } from '../src/flags.js';
import { made } from './support/made.js';

tcSetRetryMs(0);

function layClocks(sig, text = '') {
  const m = makeModel(sig);
  tcClear();
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), grp = tcGroup(base), plan = text ? tcPlanOn(m, base) : null;
  const flat = base.kind === 'E' && !base.rosette ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  const set = buildClocks(grp, plan ? plan.tc : null, flat, !!(base.rosette || base.hasFunnel));
  tcClear();
  return set;
}

function makeWebGL2Mock(extra = {}) {
  let nextId = 1;
  const texSizes = [];
  const fboBinds = [];
  const scissors = [];
  const draws = [];
  const uniform1fCalls = [];
  const uniform1iCalls = [];
  const activeProgUniforms = [
    'uTex', 'uSize', 'uPixels', 'uGeom', 'uMode', 'uAxis', 'uSlide', 'uPass', 'uSoft', 'uAngle', 'uTaps',
    'uBakeTex', 'uChart', 'uUhp', 'uCenter', 'uRpx', 'uDpr', 'uInvPxScale', 'uPicToDom', 'uWallCount',
    'uMaxFoldSteps', 'uInradiusCosh', 'uBakeSize', 'uBakeZoom', 'uBakeLinear', 'uDstLinear', 'uOpaqueRim',
    'uGroundLin', 'uGroundSrgb', 'uScaleE', 'uVi0', 'uVi1', 'uInvLat', 'uE1', 'uE2', 'uBakeScaleRatio',
    'uCell', 'uLi', 'uMid', 'uStereo', 'uReach', 'uPeriodic', 'uLight', 'uAt', 'uTurns', 'uGrow', 'uV', 'uT',
    'uTint', 'uGroundL', 'uEmptyL', 'uCellKind', 'uSrgb', 'uCopy', 'uDark', 'uGrid', 'uPoses', 'uCellSize',
    'uSrc', 'uG', 'uY0', 'uS', 'uDir', 'uP0', 'uP1', 'uP2', 'uT0', 'uT1', 'uT2',
  ];
  let boundFbo = null;
  let scissorOn = false;
  let lastScissor = null;

  const gl = {
    canvas: { width: 2752, height: 1788, hidden: false, style: {}, addEventListener() {}, setAttribute() {}, remove() {} },
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86,
    INVALID_INDEX: 0xffffffff,
    MAX_TEXTURE_SIZE: 0x0d33,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601,
    NEAREST: 0x2600,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    CLAMP_TO_EDGE: 0x812f,
    SRGB8_ALPHA8: 0x8c43,
    RGBA8: 0x8058,
    RGBA16F: 0x881a,
    RGBA16UI: 0x8d76,
    RGBA32F: 0x8814,
    RGBA_INTEGER: 0x8d99,
    RGBA: 0x1908,
    FLOAT: 0x1406,
    UNSIGNED_BYTE: 0x1401,
    UNSIGNED_SHORT: 0x1403,
    REPEAT: 0x2901,
    FRAMEBUFFER: 0x8d40,
    READ_FRAMEBUFFER: 0x8ca8,
    DRAW_FRAMEBUFFER: 0x8ca9,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    COLOR_BUFFER_BIT: 0x4000,
    ARRAY_BUFFER: 0x8892,
    UNIFORM_BUFFER: 0x8a11,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004,
    TRIANGLE_STRIP: 0x0005,
    LINES: 0x0001,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ONE: 1,
    R8: 0x8229,
    RED: 0x1903,
    UNPACK_ALIGNMENT: 0x0cf5,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    isContextLost: () => false,
    getParameter: (p) => (p === 0x0d33 ? 4096 : p === 0x84ff ? 16 : 0),
    getExtension: (name) => (name === 'EXT_color_buffer_float' ? {} : name === 'EXT_texture_filter_anisotropic' ? { TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff } : null),
    createProgram: () => ({ id: nextId++ }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type }),
    deleteShader: () => {},
    getAttribLocation: () => 0,
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: () => {},
    bindAttribLocation: () => {},
    linkProgram: (p) => { p.uniformNames = activeProgUniforms; },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (p.uniformNames || activeProgUniforms).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (p.uniformNames || activeProgUniforms)[i] }),
    getUniformLocation: (p, name) => ({ prog: p.id, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: () => {},
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createVertexArray: () => ({ id: nextId++ }),
    deleteVertexArray: () => {},
    bindVertexArray: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    vertexAttribDivisor: () => {},
    createRenderbuffer: () => ({ id: nextId++ }),
    deleteRenderbuffer: () => {},
    bindRenderbuffer: () => {},
    renderbufferStorageMultisample: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    bindTexture: () => {},
    activeTexture: () => {},
    pixelStorei: () => {},
    texParameteri: () => {},
    texParameterf: () => {},
    texImage2D: (_target, _level, internalFormat, w, h) => { texSizes.push({ internalFormat, w, h }); },
    texStorage2D: (_target, _levels, internalFormat, w, h) => { texSizes.push({ internalFormat, w, h }); },
    texSubImage2D: () => {},
    generateMipmap: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: (_target, fbo) => { boundFbo = fbo; fboBinds.push(fbo); },
    framebufferTexture2D: () => {},
    framebufferRenderbuffer: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    invalidateFramebuffer: () => {},
    viewport: () => {},
    enable: (cap) => { if (cap === 0x0c11) scissorOn = true; },
    disable: (cap) => { if (cap === 0x0c11) scissorOn = false; },
    scissor: (x, y, w, h) => { lastScissor = [x, y, w, h]; scissors.push(lastScissor); },
    clearColor: () => {},
    clear: () => {},
    blendFunc: () => {},
    blendFuncSeparate: () => {},
    useProgram: () => {},
    uniform1i: (loc, v) => { if (loc) uniform1iCalls.push([loc.name, v]); },
    uniform1f: (loc, v) => { if (loc) uniform1fCalls.push([loc.name, v]); },
    uniform1fv: () => {},
    uniform2f: () => {},
    uniform2fv: () => {},
    uniform3f: () => {},
    uniform3fv: () => {},
    uniform4f: () => {},
    uniform4fv: () => {},
    uniformMatrix3fv: () => {},
    drawArrays: (_mode, _first, count) => { draws.push({ fbo: boundFbo, scissorOn, scissor: lastScissor, count }); },
    drawArraysInstanced: (_mode, _first, count, instances) => { draws.push({ fbo: boundFbo, scissorOn, count, instances }); },
    drawElementsInstanced: () => {},
    blitFramebuffer: () => {},
    fenceSync: () => ({}),
    deleteSync: () => {},
    clientWaitSync: () => 0x911d,
    getSyncParameter: () => 0x9119,
    ...extra,
  };
  gl.canvas.getContext = () => gl;
  return { gl, texSizes, fboBinds, scissors, draws, uniform1fCalls, uniform1iCalls };
}

test('clocks-ball-gl reuses pre-allocated buffers and cell textures across repeated draws', async (t) => {
  const oneCopy = scaleOf(3410, 2164, 4, 2, 0, 1);
  const eightCopy = scaleOf(2752, 1788, 6, 2, 0, 1.35);
  assert.ok(eightCopy < oneCopy && eightCopy > 0.25 && eightCopy <= 1, `expected scaled multi-copy factor, got ${eightCopy} vs ${oneCopy}`);

  const prevDoc = globalThis.document;
  const mock = makeWebGL2Mock();
  globalThis.document = { createElement: () => mock.gl.canvas };
  t.after(() => { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });

  const set = layClocks('*2222', 'c4.0.0.0.2_t2.0.0.0.1');
  const cell = flatCell(set);
  assert.ok(cell && cell.poses.length >= 4);
  const painter = createBallPainter({ parentElement: { insertBefore() {} }, nextSibling: null });
  assert.equal(await made(painter.prepare), true);
  const G = euclidChartGeom('riemann', 1376, 894);
  const V = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const kinds = Array.from({ length: set.N }, () => ({ ph: 0.25, ink: [0.2, 0.7, 0.9], part: 0.5, span: [] }));

  for (let i = 0; i < 4; i++) {
    const ok = painter.draw({ set, W: 1376, H: 894, dpr: 2, G, V, kinds, still: false, dark: true, ground: [12, 18, 17], shutter: 2, at: i * 16.6, tier: 0 });
    assert.equal(ok, true);
  }
  const rgbaCellUploads = mock.texSizes.filter((t) => (t.internalFormat === mock.gl.SRGB8_ALPHA8 || t.internalFormat === mock.gl.RGBA8 || t.internalFormat === mock.gl.RGBA) && t.w === t.h && t.w >= 128);
  assert.equal(rgbaCellUploads.length, 1, 'expected exactly one cell texture allocation across 4 frames');
  assert.ok(rgbaCellUploads[0].w <= 1024, `cell texture exceeded 1024 cap: ${rgbaCellUploads[0].w}`);
  assert.equal(painter.stats().cellDraws, 1);
  assert.equal(painter.stats().frames, 4);
});

test('clocks-shutter-gl rehearse pre-warms FRAG on default FBO inside a 1x1 scissor for globe and projdisc', async (t) => {
  const prevDoc = globalThis.document;
  const mock = makeWebGL2Mock();
  globalThis.document = { createElement: () => mock.gl.canvas };
  t.after(() => { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });

  const shutter = createClocksShutter({ parentElement: { insertBefore() {} }, nextSibling: null });
  assert.equal(await made(shutter.prepare), true);
  for (const globe of [false, true]) {
    const beforeDraws = mock.draws.length;
    const ok = shutter.rehearse(2752, 1788, (_gl, fbo) => Boolean(fbo), globe);
    assert.equal(ok, true);
    const warmDraws = mock.draws.slice(beforeDraws);
    assert.equal(warmDraws.length, 1);
    assert.equal(warmDraws[0].fbo, null, 'rehearse warm draw targets default FBO');
    assert.equal(warmDraws[0].scissorOn, true, 'rehearse warm draw uses SCISSOR_TEST');
    assert.deepEqual(warmDraws[0].scissor, [0, 0, 1, 1], 'rehearse warm draw crops to 1x1');
  }
});

test('clocks-view caches hyperbolic disc copy walks across gradual zoom and scales cut smoothly without pops', (t) => {
  const m = makeModel(parseSignature('*732'));
  const base = baseFluidDomain(m);
  const { gl } = makeWebGL2Mock();
  const ctx = {
    setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, stroke() {}, save() {}, restore() {}, clip() {},
    closePath() {}, rect() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, arc() {}, setLineDash() {},
    fillRect() {}, measureText: () => ({ width: 20 }), roundRect() {}, fillText() {},
  };
  const canvas = { width: 3410, height: 2164, hidden: false, getContext: () => ctx, parentElement: { insertBefore() {} } };
  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  globalThis.window = { devicePixelRatio: 2 };
  globalThis.document = { createElement: () => gl.canvas };
  globalThis.getComputedStyle = () => ({ backgroundColor: 'rgb(23, 34, 32)' });
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    for (const [k, v] of Object.entries(prevGlobals)) {
      if (v === undefined) delete globalThis[k]; else globalThis[k] = v;
    }
  });

  const W = 1705, H = 1082;
  let zoom = 1;
  let G = chartGeom('disc', W, H, 0, zoom);
  const disc = {
    canvas: { width: 3410, height: 2164 },
    chart: 'disc',
    euclidChart: 'plane',
    sphereChart: 'globe',
    get zoom() { return zoom; },
    getChainGL: () => ({ isReady: () => true, getGL: () => gl, prepareMeshTarget() {} }),
    rect: () => ({ width: W, height: H }),
    moving: () => true,
    holding: () => false,
    hypGeom: () => G,
    toScreen: (p) => project(G, p),
    toPoint: (x, y) => unproject(G, x, y),
    unitAt: (p) => 1 / Math.max(1e-6, scaleAt(G, p)),
  };

  let walkCount = 0;
  let prevCopies = 0;
  const view = createClocksView({
    canvas,
    getModel: () => m,
    getBase: () => base,
    getPlan: () => null,
    getDisc: () => disc,
    foldedToPiece: () => picToDomMatrix(m, base).M,
  });
  view.setOn(true);

  const leasts = [];
  const zooms = [];
  const copyCounts = [];
  for (let step = 0; step < 36; step++) {
    zoom = Math.pow(32, step / 35);
    G = chartGeom('disc', W, H, 0, zoom);
    view.sync({ kind: 'H', chart: 'disc', marks: false, rest: false });
    const st = view.state();
    assert.equal(st.lost, 0, `lost copies at z=${zoom.toFixed(2)}`);
    assert.equal(st.pops, 0, `popped copies at z=${zoom.toFixed(2)}`);
    if (zoom <= 13) assert.ok(st.drawn > 0, `no scrolls drawn at z=${zoom.toFixed(2)}`);
    leasts.push(st.least);
    zooms.push(zoom);
    copyCounts.push(st.copies);
    if (step === 0 || st.copies !== prevCopies) {
      if (st.copies !== prevCopies) walkCount++;
      prevCopies = st.copies;
    }
  }
  assert.ok(walkCount <= 12, `expected cached disc walk across zoom thresholds, observed ${walkCount} copy-count transitions`);
  assert.ok(copyCounts[0] >= 2000 && copyCounts[copyCounts.length - 1] < 100, `expected copy count to narrow at 32x zoom (${copyCounts[0]} -> ${copyCounts[copyCounts.length - 1]})`);
  // Between two early steps within the same cached walk, leastPx scales proportionally with zoom.
  assert.ok(leasts[2] > leasts[0] * 1.15, `expected cutScale to raise leastPx mid-walk (${leasts[0].toFixed(2)} -> ${leasts[2].toFixed(2)} at z=${zooms[2].toFixed(2)})`);
});

test('domain-gl warmScreenPso warms both default RGBA8 FBO and SRGB8_ALPHA8 offscreen blur target', () => {
  resetFlags();
  const mock = makeWebGL2Mock();
  const blurTarget = {
    w: 2898, h: 1839,
    sharpFbo: { id: 701 }, sharpTex: { id: 702 }, sharpSrgb: true,
    tmpFbo: { id: 703 }, tmpTex: { id: 704 }, tmpSrgb: true,
  };
  const mockChain = {
    isReady: () => true,
    setVisible: () => {},
    noteSharpFrame: () => {},
    getEmptyVao: () => ({ id: 800 }),
    getBlurTarget: () => blurTarget,
    renderToFbo: () => true,
  };
  const pass = createDomainGLPass(mock.gl, { id: 99 }, mockChain);
  const m = makeModel(parseSignature('*732'));
  assert.equal(pass.warm({ kind: 'H', model: m, W: 1705, H: 1082, dpr: 2, chart: 'disc', dark: true, colors: ['#0072B2', '#D55E00', '#009E73'] }), true);

  const dstLinSeq = mock.uniform1fCalls.filter(([name]) => name === 'uDstLinear').map(([, v]) => v);
  assert.ok(dstLinSeq.includes(0) && dstLinSeq.includes(1), `expected warmScreenPso to emit uDstLinear 0 and 1, got ${JSON.stringify(dstLinSeq)}`);
  const warmDraws = mock.draws.slice(-2);
  assert.equal(warmDraws[0].fbo, null, 'first warm pass hits default FBO');
  assert.equal(warmDraws[1].fbo, blurTarget.sharpFbo, 'second warm pass hits SRGB8_ALPHA8 blurTarget.sharpFbo');
});

test('chain-gl getBlurTarget creates SRGB8_ALPHA8 slots when color buffer float + sRGB FBOs are supported', (t) => {
  const prevDoc = globalThis.document;
  const mock = makeWebGL2Mock();
  globalThis.document = { createElement: () => mock.gl.canvas };
  t.after(() => { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });
  const chain = createChainGL({ parentElement: { insertBefore() {} } });
  assert.equal(chain.isReady(), true);
  const slot = chain.getBlurTarget(3410, 2164, 0, 2);
  assert.ok(slot && slot.sharpFbo && slot.sharpTex);
  assert.equal(slot.sharpSrgb, true);
  assert.equal(slot.tmpSrgb, true);
});

test('createKagomeCells produces identical output across repeated lay() calls with pooled scratch', () => {
  const m = makeModel(parseSignature('2222'));
  const W = weave(m, null, { W0: 0.055 });
  const raw = scene(m, 4.6);
  const lines = linesOf(m, W, raw.tiles, 4.6);
  const pts = raw.cones.map((c, i) => ({ f: i % 4, p: c.p }));
  const groups = kagomeOf(W, lines, pts, 4, new Map(), {
    colors: ['blue', 'vermilion', 'purple'],
    through: () => 0,
    plain: () => false,
    own: () => null,
    wit: [],
    draw: linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, 4.6),
    width: () => 0.055,
    rate: 1,
    hasHandles: false,
  });
  const P = groups.picked.map((p, idx, arr) => ({
    g: { on: true, over: [(idx + 1) % arr.length] },
    any: p.classes.length > 0,
    ls: lines.map((l, li) => ({
      half: 0.055, rim: 0.015, halo: 0.03, gi: idx, g: l.g ?? li % 3,
      n: [l.n0, l.n1, l.n2], n0: l.n0, n1: l.n1, n2: l.n2,
    })),
  }));
  const G = chartGeom('disc', 1376, 894);

  const runWith = (cells, minPx) => {
    const emitted = [];
    const order = cells.lay(P, lines.length, 0.03, true, G, 1376, 894, 1, minPx, 1, (k) => k, (layer, buf, n) => {
      emitted.push([layer, n, Array.from(buf.subarray(0, 2 * n), (x) => +x.toFixed(4))]);
    });
    return { order, emitted };
  };

  const pooled = createKagomeCells();
  const r1 = runWith(pooled, 1);
  runWith(pooled, 3); // intermediate call with different minPx/scratch sizes
  const r2 = runWith(pooled, 1);
  const fresh = runWith(createKagomeCells(), 1);

  assert.deepEqual(r1.order, fresh.order);
  assert.deepEqual(r2.order, fresh.order);
  assert.deepEqual(r2.emitted, r1.emitted);
  assert.deepEqual(r1.emitted, fresh.emitted);
});
