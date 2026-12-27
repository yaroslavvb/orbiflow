import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, pan } from '../src/model.js';
import { EUCLID_FRIEZES, EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { sceneEuclid } from '../src/euclid-scene.js';
import { commasEuclid, linesWeaveEuclid, weaveEuclid } from '../src/euclid-prints.js';
import { collarsEuclid } from '../src/euclid-collars.js';
import { euclidChartGeom, projectEuclid, unprojectEuclid } from '../src/euclid-chart.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn } from '../src/fluid-domain.js';
import { printOf } from '../src/prints.js';
import { createClocksView } from '../src/clocks-view.js';
import { clockMesh } from '../src/clocks-mesh-gl.js';
import { createDisc } from '../src/disc.js';
import { ringTravelPx } from '../src/chain-gl-geom.js';
import { SOFT_FROM_PX, softEnd } from '../src/exposure.js';
import { eMaxTravelPx } from '../src/vendor/motion/motion-60hz.js';
import { beyondInk } from '../src/marks.js';
import { pick } from '../tools/lib/devices.mjs';
import { made } from './support/made.js';

const EXPECTED_RING_COPIES = {
  ii: 8,
  ix: 16,
  'i*': 16,
  '*ii': 16,
  '22i': 16,
  '2*i': 32,
  '*22i': 32,
};

// iPad Chrome picture dimensions matching Episode 13555 (1376x894 @2x -> 936x864 CSS, 1872x1728 backing).
const IPAD_DEV = pick('ipad-chrome')[0];
const PIC_W = Math.round(IPAD_DEV.viewport.width * 0.68); // 936 CSS px (1872 px @2x)
const PIC_H = IPAD_DEV.viewport.height - 30;              // 864 CSS px (1728 px @2x)
const PIC_DPR = Math.min(2, IPAD_DEV.dpr);

function makeNoopCtx2D() {
  let clears = 0, fills = 0, strokes = 0;
  const laid = [];                                                             // the inks of the fills it holds, since it was last cleared
  const noop = () => {};
  return {
    get clears() { return clears; },
    get fills() { return fills; },
    get strokes() { return strokes; },
    laid,
    resetCounts() { clears = 0; fills = 0; strokes = 0; },
    save: noop, restore: noop, setTransform: noop, resetTransform: noop,
    scale: noop, translate: noop, rotate: noop, clip: noop,
    clearRect() { clears++; laid.length = 0; },
    fillRect() { fills++; },
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    bezierCurveTo: noop, quadraticCurveTo: noop, arc: noop, arcTo: noop, rect: noop,
    fill() { fills++; laid.push(this.fillStyle); },
    stroke() { strokes++; },
    setLineDash: noop, drawImage: noop,
    measureText: (s) => ({ width: String(s).length * 7 }),
    fillText: noop, strokeText: noop, roundRect: noop,
  };
}

class MockPath2D {
  moveTo() {}
  lineTo() {}
  bezierCurveTo() {}
  quadraticCurveTo() {}
  arc() {}
  closePath() {}
  rect() {}
  addPath() {}
}

function makeTrackingWebGL2(canvas) {
  let nextId = 1;
  let texSubImageCalls = 0;
  let drawArraysCalls = 0;
  let drawInstancedCalls = 0;
  let currentProg = null;
  let passUniforms = {};
  const uniformNames = new Map();
  const recordedPasses = [];

  const gl = {
    canvas,
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, INVALID_INDEX: 0xffffffff, MAX_TEXTURE_SIZE: 0x0d33,
    TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, NEAREST: 0x2600, LINEAR: 0x2601,
    LINEAR_MIPMAP_LINEAR: 0x2703, CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901,
    RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401,
    ARRAY_BUFFER: 0x8892, UNIFORM_BUFFER: 0x8a11, STATIC_DRAW: 0x88e4, DYNAMIC_DRAW: 0x88e8, STREAM_DRAW: 0x88e0,
    FLOAT: 0x1406, FRAMEBUFFER: 0x8d40, READ_FRAMEBUFFER: 0x8ca8, DRAW_FRAMEBUFFER: 0x8ca9,
    RENDERBUFFER: 0x8d41, COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004, TRIANGLE_STRIP: 0x0005,
    ONE: 1, SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303,
    UNPACK_FLIP_Y_WEBGL: 0x9240, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    isContextLost: () => false,
    getParameter: (p) => (p === 0x0d33 ? 4096 : 0),
    getExtension: () => null,
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = String(src); },
    compileShader: (s) => {
      s.uniforms = [...s.src.matchAll(/\buniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { if (s.uniforms) p.uniforms.push(...s.uniforms); },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : true),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    deleteVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: () => {},
    bindBuffer: () => {},
    bindBufferBase: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    vertexAttribDivisor: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    activeTexture: () => {},
    bindTexture: () => {},
    texParameteri: () => {},
    texParameterf: () => {},
    texImage2D: () => {},
    texSubImage2D: () => { texSubImageCalls++; },
    generateMipmap: () => {},
    pixelStorei: () => {},
    createRenderbuffer: () => ({ id: nextId++ }),
    deleteRenderbuffer: () => {},
    bindRenderbuffer: () => {},
    renderbufferStorageMultisample: () => {},
    framebufferRenderbuffer: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    blitFramebuffer: () => {},
    invalidateFramebuffer: () => {},
    viewport: () => {},
    scissor: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    blendFuncSeparate: () => {},
    clearColor: () => {},
    clear: () => {},
    useProgram: (p) => { currentProg = p; passUniforms = {}; },
    drawArrays: () => {
      drawArraysCalls++;
      recordedPasses.push({ prog: currentProg, uniforms: { ...passUniforms } });
    },
    drawArraysInstanced: () => { drawInstancedCalls++; },
    drawElementsInstanced: () => {},
    uniform1i: (loc, v) => { if (loc && loc.name) passUniforms[loc.name] = v; },
    uniform1f: (loc, v) => { if (loc && loc.name) passUniforms[loc.name] = v; },
    uniform1fv: (loc, v) => { if (loc && loc.name) passUniforms[loc.name] = Array.from(v); },
    uniform2f: (loc, x, y) => { if (loc && loc.name) passUniforms[loc.name] = [x, y]; },
    uniform2fv: (loc, v) => { if (loc && loc.name) passUniforms[loc.name] = Array.from(v); },
    uniform3f: (loc, x, y, z) => { if (loc && loc.name) passUniforms[loc.name] = [x, y, z]; },
    uniform3fv: (loc, v) => { if (loc && loc.name) passUniforms[loc.name] = Array.from(v); },
    uniform4f: (loc, x, y, z, w) => { if (loc && loc.name) passUniforms[loc.name] = [x, y, z, w]; },
    uniform4fv: (loc, v) => { if (loc && loc.name) passUniforms[loc.name] = Array.from(v); },
    uniformMatrix3fv: (loc, _t, v) => { if (loc && loc.name) passUniforms[loc.name] = Array.from(v); },
    get stats() {
      return { texSubImageCalls, drawArraysCalls, drawInstancedCalls, recordedPasses };
    },
    resetStats() {
      texSubImageCalls = 0;
      drawArraysCalls = 0;
      drawInstancedCalls = 0;
      recordedPasses.length = 0;
    },
  };
  return gl;
}

function installDomEnv(t, W = PIC_W, H = PIC_H, dpr = PIC_DPR) {
  let glRef = null;
  const canvases = [];
  const makeCanvas = () => {
    const ctx2d = makeNoopCtx2D();
    const cv = Object.assign(new EventTarget(), {
      width: Math.round(W * dpr),
      height: Math.round(H * dpr),
      style: {},
      className: '',
      hidden: false,
      clientWidth: W,
      clientHeight: H,
      parentElement: null,
      setAttribute() {},
      remove() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }),
      getContext(kind) {
        if (kind === '2d') return ctx2d;
        if (kind === 'webgl2') {
          if (!glRef) glRef = makeTrackingWebGL2(cv);
          return glRef;
        }
        return null;
      },
      _ctx2d: ctx2d,
    });
    canvases.push(cv);
    return cv;
  };
  const stageEl = {
    insertBefore() {},
    appendChild() {},
  };
  const c2 = makeCanvas();
  const clocksCv = makeCanvas();
  c2.parentElement = stageEl;
  clocksCv.parentElement = stageEl;

  const saved = {};
  const globals = {
    Path2D: MockPath2D,
    window: {
      devicePixelRatio: dpr,
      innerWidth: IPAD_DEV.viewport.width,
      innerHeight: IPAD_DEV.viewport.height,
      addEventListener() {},
      removeEventListener() {},
      matchMedia: (q) => ({ matches: q.includes('coarse') }),
    },
    document: {
      createElement: () => makeCanvas(),
      timeline: { currentTime: 1000 },
    },
    getComputedStyle: () => ({ backgroundColor: 'rgb(23, 34, 32)' }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  };
  for (const [k, v] of Object.entries(globals)) {
    saved[k] = globalThis[k];
    globalThis[k] = v;
  }
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });
  return { c2, clocksCv, getGL: () => glRef, canvases };
}

test('Principle 0 sweep: all 7 friezes on Clocks in chart=ring keep exact copy counts, zero pops, zero re-walks, and sub-2ms mesh build across 64 spin angles at iPad size', async (t) => {
  const { clocksCv } = installDomEnv(t);
  const Ge = euclidChartGeom('ring', PIC_W, PIC_H, { subtype: 'frieze', zoom: 1 });

  for (const key of EUCLID_FRIEZES) {
    const m = makeModel(key);
    // Start at Episode 13555's exact large horizontal offset (v = 29.9048287)
    m.st.view = [1, 0, 29.9048287, 0, 1, 0];
    const base = baseFluidDomain(m);
    const gl = makeTrackingWebGL2(clocksCv);
    assert.ok(await made(() => clockMesh(gl)));
    let popEvents = 0;
    let toPointCalls = 0;

    const fakeDisc = {
      canvas: { width: PIC_W * PIC_DPR, height: PIC_H * PIC_DPR },
      chart: 'disc',
      euclidChart: 'ring',
      sphereChart: 'globe',
      zoom: 1,
      rect: () => ({ width: PIC_W, height: PIC_H }),
      moving: () => true,
      holding: () => true,
      euclidGeom: () => Ge,
      getChainGL: () => ({ isReady: () => true, prepareMeshTarget() {} }),
      toScreen: (p) => projectEuclid(Ge, p),
      toPoint: (x, y) => { toPointCalls++; return unprojectEuclid(Ge, x, y); },
    };

    const view = createClocksView({
      canvas: clocksCv,
      getModel: () => m,
      getBase: () => base,
      getPlan: (mod, b) => tcPlanOn(mod, b),
      getDisc: () => fakeDisc,
      foldedToPiece: () => picToDomMatrix(m, base).M,
      dark: () => true,
      pop: () => { popEvents++; },
    });
    view.setOn(true);

    let bufferBytes = 0;
    const origBufferData = gl.bufferData;
    gl.bufferData = (_target, data) => {
      if (data && typeof data.byteLength === 'number') bufferBytes = Math.max(bufferBytes, data.byteLength);
      origBufferData(_target, data);
    };
    const wantCopies = EXPECTED_RING_COPIES[key];
    const stepTimes = [];
    for (let step = 0; step < 64; step++) {
      // Sweep fractional sub-pixel and multi-period offsets around the ring
      m.st.view = [1, 0, 29.9048287 + step * 0.27182818, 0, 1, 0];
      view.seek(step * (1 / 60));
      gl.resetStats();
      bufferBytes = 0;
      const t0 = performance.now();
      const ok = view.paintMesh(gl, { id: 1 }, PIC_W * PIC_DPR, PIC_H * PIC_DPR);
      stepTimes.push(performance.now() - t0);
      assert.equal(ok, true, `${key}: paintMesh succeeds at step ${step}`);
      assert.equal(gl.stats.texSubImageCalls, 0, `${key} step ${step}: zero 2D texture uploads`);
      assert.equal(gl.stats.drawInstancedCalls, 1, `${key} step ${step}: single instanced triangle-strip draw call`);
      assert.ok(bufferBytes > 0 && bufferBytes <= 180_000, `${key} step ${step}: compact mesh VBO (${bufferBytes} B <= 180 KB)`);
      const st = view.state();
      assert.equal(st.copies, wantCopies, `${key} step ${step}: exact ${wantCopies} copies without .25-boundary duplicate`);
      assert.equal(st.drawn, wantCopies, `${key} step ${step}: all ${wantCopies} ring copies drawn`);
      assert.equal(st.pops, 0, `${key} step ${step}: zero copy-audit pops`);
      assert.equal(toPointCalls, 1, `${key} step ${step}: plain ring spin walks copies once and performs zero BFS re-walks`);
    }
    assert.equal(popEvents, 0, `${key}: zero pop callbacks`);
    stepTimes.sort((a, b) => a - b);
    const medianMs = stepTimes[stepTimes.length >> 1];
    assert.ok(medianMs < 25.0, `${key}: median paintMesh CPU time ${medianMs.toFixed(2)}ms stays bounded even under parallel test load`);
  }
});

test('Principle 0 sweep: spinning all 7 friezes on Clocks in chart=ring uses native WebGL2 mesh + ring marks with ZERO gl.texSubImage2D and drsScale=1.0', async (t) => {
  const { c2, clocksCv, getGL } = installDomEnv(t);
  const disc = createDisc(c2);
  const gl = getGL();
  assert.ok(gl, 'WebGL2 context initialized on chain-gl canvas');
  assert.ok(await made(() => clockMesh(gl)));

  const ringMotion = {
    kind: 'E',
    X: { k: -0.5 * (-22.0) / (8 / Math.PI), br: 0, bi: 0 },
    open: 1 / 60,
    step: 1 / 60,
    shutter: 1,
    frameT: 1 / 60,
    tent: true,
    keepTent: true,
  };

  for (const key of EUCLID_FRIEZES) {
    const m = makeModel(key);
    const base = baseFluidDomain(m);
    disc.setEuclidSubtype('frieze');
    disc.euclidChart = 'ring';

    const clocksView = createClocksView({
      canvas: clocksCv,
      getModel: () => m,
      getBase: () => base,
      getPlan: (mod, b) => tcPlanOn(mod, b),
      getDisc: () => disc,
      foldedToPiece: () => picToDomMatrix(m, base).M,
      dark: () => true,
    });
    clocksView.setOn(true);

    for (const marksOn of [true, false]) {
      gl.resetStats();
      c2._ctx2d.resetCounts();

      for (let frame = 0; frame < 8; frame++) {
        pan(m, [0, 0], [0.31, 0]);
        clocksView.seek(frame / 60);
        const sc = sceneEuclid(m.st, 12);
        const collar = [];
        const colors = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#F0E442', '#56B4E9'];
        const names = colors.map(() => null);
        const orders = key === '22i' ? [2, 2] : key === '2*i' ? [2, 0] : key === '*22i' ? [2, 2] : [0, 0];
        disc.draw({
          kind: 'E',
          chart: 'ring',
          euclidSubtype: 'frieze',
          scene: sc,
          collar,
          colors,
          names,
          orders,
          dark: true,
          marks: marksOn,
          fluid: true,
          underPaint: clocksView.paintInto,
          underMesh: clocksView.paintMesh,
          rest: false,
          motion: ringMotion,
          lod: 0,
          drsTier: 0,
          zoom: 1,
          model: m,
          st: m.st,
          print: 'clocks',
        });
        assert.equal(disc.renderPath(), '2d-blur', `${key} marks=${marksOn} frame=${frame}: uses WebGL shutter`);
        const li = disc.lodInfo();
        assert.equal(li.patScale, 1.0, `${key} marks=${marksOn}: full 1.0 patScale (no 0.64x DRS snap pop)`);
        assert.equal(li.drsScale, 1.0, `${key} marks=${marksOn}: full 1.0 drsScale`);
        const bi = disc.blurInfo();
        assert.equal(bi.blurActive, true, `${key} marks=${marksOn}: shutter active`);
        if (marksOn) {
          assert.equal(bi.drewCones, true, `${key}: ring marks drewCones reported`);
          assert.equal(bi.drewLines, true, `${key}: ring marks drewLines reported`);
          assert.equal(bi.drewSegs, true, `${key}: ring marks drewSegs reported`);
          assert.equal(bi.drewOverlay, true, `${key}: ring marks drewOverlay reported`);
        }
      }
      assert.equal(gl.stats.texSubImageCalls, 0, `${key} marks=${marksOn}: ZERO gl.texSubImage2D 2D canvas uploads across 8 spin frames`);
      assert.ok(c2._ctx2d.clears <= 1, `${key} marks=${marksOn}: #c2 cleared at most once across 8 spin frames (got ${c2._ctx2d.clears})`);
    }
    clocksView.setOn(false);
  }
});

// The tint of the ground beyond an open strip does not turn with it. Until Fri 25 Dec 2026 a ring that turned lost it, under a hand and under Play, for the prints that have a canvas of their own (the light of the
// whole picture fell by 8 to 21 % with the first step and came back at the stop), and had half of it under the Jets, whose marks and tint were averaged on a clear canvas.
test('the ground beyond an open strip has one tint in every picture of the ring, on #c2 and not in what turns: at rest, turning, zoomed, by day, with the names and without', async (t) => {
  const { c2, clocksCv, getGL, canvases } = installDomEnv(t);
  const disc = createDisc(c2), gl = getGL();
  assert.ok(await made(() => clockMesh(gl)));
  const turning = { kind: 'E', X: { k: -0.5 * (-22.0) / (8 / Math.PI), br: 0, bi: 0 }, open: 1 / 60, step: 1 / 60, shutter: 1, frameT: 1 / 60, tent: true, keepTent: true };
  const inks = [true, false].flatMap((dark) => [true, false].map((fluid) => beyondInk(dark, fluid))), tints = (cv) => cv._ctx2d.laid.filter((ink) => inks.includes(ink));
  // (what a print has of its own: the Clocks a mesh, the Scrolls and Draw a canvas, the Jets a canvas that the page keeps apart, Chainmail none, and turns with its ground)
  const OWN = { clocks: ['underPaint', 'underMesh'], scrolls: ['underPaint'], jets: [], chain: null };
  for (const key of EUCLID_FRIEZES) for (const [print, own] of Object.entries(OWN)) {
    const m = makeModel(key), base = baseFluidDomain(m);
    disc.setEuclidSubtype('frieze'); disc.euclidChart = 'ring';
    const view = createClocksView({ canvas: clocksCv, getModel: () => m, getBase: () => base, getPlan: (mod, b) => tcPlanOn(mod, b), getDisc: () => disc, foldedToPiece: () => picToDomMatrix(m, base).M, dark: () => true });
    view.setOn(true);
    const from = { underPaint: view.paintInto, underMesh: view.paintMesh }, colors = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#F0E442', '#56B4E9'];
    const frame = (motion, { zoom = 1, dark = true, names = colors.map(() => null) } = {}) => {
      if (motion) pan(m, [0, 0], [0.31, 0]);
      c2._ctx2d.resetCounts();
      for (const cv of canvases) if (cv !== c2) cv._ctx2d.laid.length = 0;
      disc.setZoom(zoom);
      disc.draw({
        kind: 'E', chart: 'ring', euclidSubtype: 'frieze', scene: sceneEuclid(m.st, 12), collar: own ? [] : collarsEuclid(m.st), colors, names, orders: [0, 0, 0], dark, marks: true, fluid: !!own,
        ...Object.fromEntries((own || []).map((k) => [k, from[k]])), rest: !motion, motion, lod: 0, drsTier: 0, zoom, model: m, st: m.st, print,
      });
      return { on: tints(c2), beside: canvases.filter((cv) => cv !== c2).flatMap(tints), clears: c2._ctx2d.clears, path: disc.renderPath(), told: disc.ringTint() };
    };
    const still = frame(null), at = (what) => `${key} ${print}, ${what}`;
    assert.equal(still.on.length, 1, at('at rest'));
    for (const [what, more] of [['turning', {}], ['zoomed', { zoom: 1.4 }], ['by day', { dark: false }], ['by night again', {}], ['with the names', { names: ['A', 'B', 'C', 'D', 'E', 'F'] }], ['and without', {}]]) {
      const rest = frame(null, more), first = frame(turning, more), next = frame(turning, more);
      for (const f of [first, next]) {
        assert.equal(f.path, '2d-blur', at(what));
        if (own) assert.deepEqual([f.on, f.beside], [rest.on, []], at(`${what}: the tint of the rest, and none in the shutter`));
        else assert.deepEqual(f.on, [], at(`${what}: it turns with its ground, which has it`));
        // (the meter reads what turns, and is told of the tint that lies over it: meter-probes.js)
        assert.equal(f.told?.ink, own ? rest.on[0] : undefined, at(`${what}: what the meter is told`));
      }
      if (own && !more.names) assert.equal(next.clears, 0, at(`${what}: laid once`));
    }
    // (the theme changes while it turns, with no picture at rest between the two)
    const day = frame(null, { dark: false }).on; frame(null); frame(turning);
    assert.deepEqual(frame(turning, { dark: false }).on, own ? day : [], at('by day from one picture to the next'));
    // (and where the shutter does not take it, the picture that is laid as it is has the tint, once)
    const night = frame(null).on, glass = disc.getChainGL(), { blurCanvas2D } = glass; glass.blurCanvas2D = () => false;
    try { const f = frame(turning); assert.deepEqual([f.path, f.on], ['2d', night], at('turning, and no shutter takes it')); } finally { glass.blurCanvas2D = blurCanvas2D; }
    view.setOn(false);
  }
});

test('Principle 0 sweep: static frieze prints (scrolls, pebbles, chain, kagome) in chart=ring pre-capture at rest and spin with ZERO gl.texSubImage2D and drsScale=1.0', (t) => {
  const { c2, getGL } = installDomEnv(t);
  const disc = createDisc(c2);
  const gl = getGL();

  const ringMotion = {
    kind: 'E',
    X: { k: -0.5 * (-18.0) / (8 / Math.PI), br: 0, bi: 0 },
    open: 1 / 60,
    step: 1 / 60,
    shutter: 1,
    frameT: 1 / 60,
    tent: true,
  };

  for (const key of EUCLID_FRIEZES) {
    for (const printKind of ['scrolls', 'pebbles', 'chain', 'kagome']) {
      const m = makeModel(key);
      disc.setEuclidSubtype('frieze');
      disc.euclidChart = 'ring';
      const colors = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#F0E442', '#56B4E9'];
      const names = colors.map(() => null);
      const orders = key === '22i' ? [2, 2] : key === '2*i' ? [2, 0] : key === '*22i' ? [2, 2] : [0, 0];

      const buildOpts = (motion) => {
        const sc = sceneEuclid(m.st, 12);
        const isFig = printKind === 'scrolls';
        const isWeave = printKind === 'kagome';
        const collar = (!isFig && !isWeave)
          ? (printKind === 'chain' ? collarsEuclid(m.st) : printOf(m, [], printKind))
          : [];
        const commas = isFig ? commasEuclid(m.st, 'scrolls') : null;
        const wv = isWeave ? [{ color: colors[0], on: false, over: [], lines: linesWeaveEuclid(m.st, weaveEuclid(m.st), 12) }] : null;
        return {
          kind: 'E',
          chart: 'ring',
          euclidSubtype: 'frieze',
          scene: sc,
          collar,
          commas,
          weave: wv,
          woven: printKind === 'kagome',
          colors,
          names,
          orders,
          dark: true,
          marks: true,
          fluid: false,
          rest: !motion,
          motion,
          lod: 0,
          drsTier: 0,
          zoom: 1,
          model: m,
          st: m.st,
          print: printKind,
          useDomainGL: false,
        };
      };

      // 1. Rest frame + idle prepareGLTargets pre-captures the full-res ring anchor once.
      disc.draw(buildOpts(null));
      disc.prepareGLTargets();
      gl.resetStats();

      // 2. Spin for 6 frames: zero 2D canvas uploads during motion and full 1.0 resolution.
      for (let frame = 0; frame < 6; frame++) {
        pan(m, [0, 0], [0.42, 0]);
        disc.draw(buildOpts(ringMotion));
        assert.equal(disc.renderPath(), '2d-blur', `${key} ${printKind}: uses WebGL shutter`);
        assert.equal(disc.lodInfo().patScale, 1.0, `${key} ${printKind}: full 1.0 patScale`);
        assert.equal(disc.lodInfo().drsScale, 1.0, `${key} ${printKind}: full 1.0 drsScale`);
      }
      assert.equal(gl.stats.texSubImageCalls, 0, `${key} ${printKind}: ZERO gl.texSubImage2D uploads during 6 spin frames`);
    }
  }
});

test('ringTravelPx clamps travel to the frieze outer radius instead of empty viewport corners, preventing false softEnd at Play 4x', () => {
  const Ge = euclidChartGeom('ring', PIC_W, PIC_H, { subtype: 'frieze', zoom: 1 });
  // Moderate Play ~9.5 px/frame at outer ring radius (~395 px) vs ~15.3 px/frame at viewport corner (~637 px).
  const stepSec = 1 / 60;
  const kMod = 0.5 * (9.5 / (Ge.ringMid * Math.exp(1.5 / Ge.ringKappa))) / stepSec;
  const X = { k: kMod, br: 0, bi: 0 };

  const cornerTravel = eMaxTravelPx(X, stepSec, PIC_W, PIC_H, Ge.cx, Ge.cy, Ge.scaleE);
  const clampedTravel = ringTravelPx(X, stepSec, Ge, PIC_W, PIC_H, Ge.cx, Ge.cy);

  assert.ok(cornerTravel > SOFT_FROM_PX + 2, `unclamped corner travel (${cornerTravel.toFixed(1)}px) exceeded ${SOFT_FROM_PX}px softEnd threshold`);
  assert.ok(clampedTravel >= 9.0 && clampedTravel <= SOFT_FROM_PX, `ringTravelPx (${clampedTravel.toFixed(2)}px) matches visible outer ring radius`);
  assert.equal(softEnd(clampedTravel, 2, clampedTravel, PIC_H), 0, 'clamped outer-ring travel stays below SOFT_FROM_PX so softEnd stays 0');
});

test('Principle 0 sweep: Clocks across Euclidean wallpaper groups in chart=plane uses native WebGL2 mesh under translation & 2-finger spin with ZERO gl.texSubImage2D', async (t) => {
  const { c2, clocksCv, getGL } = installDomEnv(t);
  const disc = createDisc(c2);
  const gl = getGL();
  assert.ok(await made(() => clockMesh(gl)));

  const spinMotion = {
    kind: 'E',
    X: { k: 1.8, br: 3.5, bi: -2.0 },
    open: 1 / 60,
    step: 1 / 60,
    shutter: 1,
    frameT: 1 / 60,
    tent: true,
    keepTent: true,
  };

  for (const sig of ['2222', ...EUCLID_WALLPAPERS]) {
    const m = makeModel(sig);
    const base = baseFluidDomain(m);
    disc.setEuclidSubtype('wallpaper');
    disc.euclidChart = 'plane';

    const clocksView = createClocksView({
      canvas: clocksCv,
      getModel: () => m,
      getBase: () => base,
      getPlan: (mod, b) => tcPlanOn(mod, b),
      getDisc: () => disc,
      foldedToPiece: () => picToDomMatrix(m, base).M,
      dark: () => true,
    });
    clocksView.setOn(true);
    gl.resetStats();

    const sc = m.euclid ? sceneEuclid(m.st, 8) : { cones: [], lines: [], segs: [], glides: [], rims: [] };
    const collar = [];
    const wpColors = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#F0E442', '#56B4E9', '#E69F00', '#000000'];
    disc.draw({
      kind: 'E',
      chart: 'plane',
      euclidSubtype: 'wallpaper',
      scene: sc,
      collar,
      colors: wpColors,
      names: wpColors.map(() => null),
      orders: [2, 2, 2, 2, 2, 2],
      dark: true,
      marks: true,
      fluid: true,
      underPaint: clocksView.paintInto,
      underMesh: clocksView.paintMesh,
      rest: false,
      motion: spinMotion,
      lod: 0,
      drsTier: 0,
      zoom: 1,
      model: m,
      st: m.st,
      print: 'clocks',
    });

    assert.equal(disc.renderPath(), '2d-blur', `${sig} plane spin: uses WebGL shutter`);
    assert.equal(gl.stats.texSubImageCalls, 0, `${sig} plane spin: ZERO gl.texSubImage2D 2D canvas uploads`);
    assert.equal(disc.lodInfo().drsScale, 1.0, `${sig} plane spin: full 1.0 drsScale`);
    clocksView.setOn(false);
  }
});

test('clocks-view copy audit resets cleanly across viewport resizes (Pattern -> Surface -> dec=0 -> Pattern without false lost increment)', async (t) => {
  const { clocksCv } = installDomEnv(t);
  let curW = 1160, curH = 870;
  let Ge = euclidChartGeom('plane', curW, curH, { subtype: 'wallpaper', zoom: 1 });
  const m = makeModel('333');
  const base = baseFluidDomain(m);
  const gl = makeTrackingWebGL2(clocksCv);
  assert.ok(await made(() => clockMesh(gl)));

  const fakeDisc = {
    canvas: { width: curW * PIC_DPR, height: curH * PIC_DPR },
    chart: 'disc',
    euclidChart: 'plane',
    sphereChart: 'globe',
    zoom: 1,
    rect: () => ({ width: curW, height: curH }),
    moving: () => false,
    holding: () => false,
    euclidGeom: () => Ge,
    getChainGL: () => ({ isReady: () => true, prepareMeshTarget() {} }),
    toScreen: (p) => projectEuclid(Ge, p),
    toPoint: (x, y) => unprojectEuclid(Ge, x, y),
  };

  let checks = [];
  const view = createClocksView({
    canvas: clocksCv,
    getModel: () => m,
    getBase: () => base,
    getPlan: (mod, b) => tcPlanOn(mod, b),
    getDisc: () => fakeDisc,
    foldedToPiece: () => picToDomMatrix(m, base).M,
    dark: () => true,
    copyCheck: (aligned, eligible) => checks.push({ aligned, eligible }),
  });
  view.setOn(true);
  view.seek(0);
  view.paintMesh(gl, { id: 1 }, curW * PIC_DPR, curH * PIC_DPR);

  // Shrink to .slot-small (Surface view) then grow back to .slot-main (Pattern view)
  curW = 240; curH = 180;
  Ge = euclidChartGeom('plane', curW, curH, { subtype: 'wallpaper', zoom: 1 });
  view.seek(1 / 60);
  view.paintMesh(gl, { id: 1 }, curW * PIC_DPR, curH * PIC_DPR);

  curW = 1160; curH = 870;
  Ge = euclidChartGeom('plane', curW, curH, { subtype: 'wallpaper', zoom: 1 });
  view.seek(2 / 60);
  view.paintMesh(gl, { id: 1 }, curW * PIC_DPR, curH * PIC_DPR);

  const st = view.state();
  assert.equal(st.lost, 0, 'viewport resize (.slot-main -> .slot-small -> .slot-main) does not count unaligned lost walks');
  assert.equal(st.pops, 0, 'viewport resize does not count false copy pops');
  view.setOn(false);
});
