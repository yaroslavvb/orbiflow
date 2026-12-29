import test from 'node:test';
import assert from 'node:assert/strict';
import { createStage3 } from '../src/gl3.js';
import { createBlur3 } from '../src/blur3.js';
import { createChainGL } from '../src/chain-gl.js';
import { createPaneBridge } from '../src/page-pane.js';
import { parseSignature } from '../src/signature.js';
import { makeModel, featuresOf, settle } from '../src/model.js';
import { withPage } from './support/page-of.js';

function makeGlStub(canvas = null) {
  let progs = 0;
  let vaos = 0;
  let bufs = 0;
  let texs = 0;
  let fbos = 0;
  const stub = {
    canvas,
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    ARRAY_BUFFER: 34962,
    ELEMENT_ARRAY_BUFFER: 34963,
    STATIC_DRAW: 35044,
    DYNAMIC_DRAW: 35048,
    FLOAT: 5126,
    UNSIGNED_BYTE: 5121,
    UNSIGNED_SHORT: 5123,
    RGBA: 6408,
    RGBA8: 32856,
    RGBA16F: 34842,
    HALF_FLOAT: 5131,
    TEXTURE_2D: 3553,
    TEXTURE0: 33984,
    TEXTURE_MIN_FILTER: 10241,
    TEXTURE_MAG_FILTER: 10240,
    TEXTURE_WRAP_S: 10242,
    TEXTURE_WRAP_T: 10243,
    LINEAR: 9729,
    NEAREST: 9728,
    CLAMP_TO_EDGE: 33071,
    FRAMEBUFFER: 36160,
    COLOR_ATTACHMENT0: 36064,
    RENDERBUFFER: 36161,
    DEPTH_COMPONENT16: 33189,
    DEPTH_ATTACHMENT: 36096,
    FRAMEBUFFER_COMPLETE: 36053,
    COLOR_BUFFER_BIT: 16384,
    DEPTH_BUFFER_BIT: 256,
    TRIANGLES: 4,
    DEPTH_TEST: 2929,
    CULL_FACE: 2884,
    BLEND: 3042,
    MAX_TEXTURE_SIZE: 3379,
    MAX_SAMPLES: 36183,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader: () => {},
    createProgram: () => { progs++; return {}; },
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: (_p, pname) => pname === 35714,
    getProgramInfoLog: () => '',
    deleteProgram: () => {},
    getUniformLocation: () => ({}),
    getAttribLocation: () => 0,
    createVertexArray: () => { vaos++; return {}; },
    bindVertexArray: () => {},
    createBuffer: () => { bufs++; return {}; },
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    vertexAttribDivisor: () => {},
    createTexture: () => { texs++; return {}; },
    bindTexture: () => {},
    texImage2D: () => {},
    texStorage2D: () => {},
    texParameteri: () => {},
    deleteTexture: () => {},
    createFramebuffer: () => { fbos++; return {}; },
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    framebufferRenderbuffer: () => {},
    checkFramebufferStatus: () => 36053,
    deleteFramebuffer: () => {},
    createRenderbuffer: () => ({}),
    bindRenderbuffer: () => {},
    renderbufferStorage: () => {},
    renderbufferStorageMultisample: () => {},
    deleteRenderbuffer: () => {},
    getExtension: () => null,
    getParameter: (p) => (p === 3379 ? 4096 : p === 36183 ? 4 : 0),
    viewport: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    clearColor: () => {},
    clear: () => {},
    useProgram: () => {},
    activeTexture: () => {},
    uniform1i: () => {},
    uniform1f: () => {},
    uniform2f: () => {},
    uniform3f: () => {},
    uniform3fv: () => {},
    uniform4f: () => {},
    uniform4fv: () => {},
    uniformMatrix3fv: () => {},
    drawArrays: () => {},
    drawElements: () => {},
    drawArraysInstanced: () => {},
    drawElementsInstanced: () => {},
    isContextLost: () => false,
    _counts: () => ({ progs, vaos, bufs, texs, fbos }),
  };
  return new Proxy(stub, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => 0;
    },
  });
}

class MockHtmlCanvas {
  constructor() {
    this.width = 300;
    this.height = 150;
    this.className = '';
    this.style = {};
    this.parentElement = null;
    this.getContextCalls = 0;
    this._gl = makeGlStub(this);
  }
  setAttribute() {}
  remove() {}
  addEventListener() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  getContext(type) {
    this.getContextCalls++;
    return type === 'webgl2' ? this._gl : null;
  }
}

test('cw-04: createBlur3 defers program & VAO allocation until first size() call', () => {
  const gl = makeGlStub();
  const compile = (vs, fs) => {
    gl.createProgram();
    return { p: {}, u: new Proxy({}, { get: () => ({}) }) };
  };
  const blur = createBlur3(gl, compile);
  assert.equal(gl._counts().progs, 0, 'no blur3 programs compiled before first size/draw');
  assert.equal(gl._counts().vaos, 0, 'no blur3 VAO created before first size/draw');
  blur.size(640, 480);
  assert.equal(gl._counts().progs, 4, '4 blur3 programs compile lazily on first size()');
  assert.equal(gl._counts().vaos, 1, '1 blur3 VAO created lazily on first size()');
});

test('cw-04: createStage3 with DOM HTMLCanvasElement defers WebGL2 creation until warm() or render()', () => {
  const prevDoc = globalThis.document;
  const prevCanvas = globalThis.HTMLCanvasElement;
  const prevWebgl2 = globalThis.WebGL2RenderingContext;
  const prevWindow = globalThis.window;
  globalThis.HTMLCanvasElement = MockHtmlCanvas;
  globalThis.WebGL2RenderingContext = function MockWebGL2() {};
  globalThis.document = {
    createElement: () => new MockHtmlCanvas(),
    addEventListener: () => {},
  };
  globalThis.window = {
    devicePixelRatio: 2,
    addEventListener: () => {},
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  };
  try {
    const canvas = new MockHtmlCanvas();
    const labelLayer = { appendChild: () => {}, removeChild: () => {}, innerHTML: '', style: {} };
    const stage = createStage3(canvas, labelLayer, {});
    assert.equal(stage.ok, true, 'stage reports WebGL2 support via lightweight context check');
    assert.equal(canvas.getContextCalls, 1, 'createStage3 probes bare WebGL2 context once without compiling programs');
    assert.equal(canvas._gl._counts().progs, 0, 'no gl3 shaders compiled on boot');
    assert.equal(canvas._gl._counts().vaos, 0, 'no gl3 VAOs created on boot');
    assert.equal(canvas._gl._counts().fbos, 0, 'no gl3 FBOs created on boot');
    assert.equal(canvas._gl._counts().texs, 0, 'no gl3 textures created on boot');

    // (a little of it at each call, and true while there may be more: test/stage-warm.test.js)
    assert.equal(stage.warm(), true, 'stage.warm() initializes WebGL2 shaders lazily');
    assert.equal(canvas._gl._counts().progs, 0, 'and none of them in its first step');
    for (let turn = 0; stage.warm(); turn++) assert.ok(turn < 60, 'stage.warm() comes to an end');
    assert.equal(canvas.getContextCalls, 1, 'reuses bare WebGL2 context without creating another');
    assert.equal(canvas._gl._counts().progs, 15, 'the figure, its shutter, the signs on it and the print it may wear, with the edges of its open tile, the shutter of these, the copies of it that wear none, the last picture that goes over the next, what a turn of it lights and the shutter of a ball that one sees into');

    const blockedCanvas = new MockHtmlCanvas();
    blockedCanvas.getContext = () => null;
    const blockedStage = createStage3(blockedCanvas, labelLayer, {});
    assert.equal(blockedStage.ok, false, 'stage detects blocked getContext("webgl2") immediately');
  } finally {
    globalThis.document = prevDoc;
    globalThis.HTMLCanvasElement = prevCanvas;
    globalThis.WebGL2RenderingContext = prevWebgl2;
    globalThis.window = prevWindow;
  }
});

test('cw-04: createChainGL with DOM HTMLCanvasElement defers WebGL2 until setVisible(true) or render()', () => {
  const prevDoc = globalThis.document;
  const prevCanvas = globalThis.HTMLCanvasElement;
  const prevWebgl2 = globalThis.WebGL2RenderingContext;
  const prevWindow = globalThis.window;
  const created = [];
  globalThis.HTMLCanvasElement = MockHtmlCanvas;
  globalThis.WebGL2RenderingContext = function MockWebGL2() {};
  globalThis.window = { devicePixelRatio: 2 };
  globalThis.document = {
    createElement: (tag) => {
      const c = new MockHtmlCanvas();
      c.tagName = tag;
      created.push(c);
      return c;
    },
  };
  try {
    const overlay = new MockHtmlCanvas();
    overlay.parentElement = { insertBefore: () => {} };
    const chain = createChainGL(overlay);
    assert.ok(chain, 'createChainGL returns facade when WebGL2RenderingContext exists');
    assert.equal(chain.isInitialized(), false, 'chain-gl stays uninitialized on boot');
    assert.equal(chain.peekGL(), null, 'peekGL() returns null before lazy init');
    assert.equal(created.length, 1);
    assert.equal(created[0].getContextCalls, 0, 'no getContext on boot');

    chain.setVisible(false);
    assert.equal(chain.isInitialized(), false, 'setVisible(false) does not initialize chain-gl');
    assert.equal(created[0].getContextCalls, 0);

    chain.setVisible(true);
    assert.equal(chain.isInitialized(), true, 'setVisible(true) initializes chain-gl lazily');
    assert.equal(created[0].getContextCalls, 1);
  } finally {
    globalThis.document = prevDoc;
    globalThis.HTMLCanvasElement = prevCanvas;
    globalThis.WebGL2RenderingContext = prevWebgl2;
    globalThis.window = prevWindow;
  }
});

test('cw-04: createPaneBridge defers pattern-gl creation until commas pane is actually used', () => {
  const prevDoc = globalThis.document;
  const prevCanvas = globalThis.HTMLCanvasElement;
  const prevWindow = globalThis.window;
  const created = [];
  globalThis.HTMLCanvasElement = MockHtmlCanvas;
  globalThis.window = {
    devicePixelRatio: 2,
    addEventListener: () => {},
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  };
  globalThis.document = {
    createElement: (tag) => {
      const c = new MockHtmlCanvas();
      c.tagName = tag;
      created.push(c);
      return c;
    },
  };
  let regCalls = 0;
  try {
    const canvas = new MockHtmlCanvas();
    const parent = { insertBefore: () => {} };
    canvas.parentElement = parent;
    canvas.parentNode = parent;
    const m237 = makeModel(parseSignature('237'));
    settle(m237);
    const f237 = featuresOf(m237);
    const pCommas = { kind: 'commas', theta: f237.map(() => 0), polys: f237.map(() => [[[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]]]), corner: [], cornerSize: [] };
    const bridge = createPaneBridge(withPage({
      canvas,
      stage2: { dataset: {}, querySelector: () => created[0] || null },
      perf: { registerGl: () => { regCalls++; }, startSpan: () => {}, endSpan: () => {} },
      spanPanePush: -1,
      finishGlSync: () => {},
      getModel: () => m237,
      getFeats: () => f237,
      ensureCommas: () => {},
      getDisc: () => ({ radius: () => 4.2, chart: 'disc', uhpAngle: 0 }),
      getPrint: () => pCommas,
      getChartKind: () => 'disc',
      marksOn: () => true,
      getTimes: () => ({}),
      getPatZoom: () => 1,
      getLastFrameBlurred: () => false,
      ensureGeoFresh: () => {},
      setDirty2: () => {},
      request: () => {},
      setPaneGl: () => {},
    }));
    assert.equal(created.length, 0, 'paneBridge does not create pat-gl canvas on boot');
    assert.equal(regCalls, 0, 'paneBridge does not register pane GL on boot');
    assert.equal(bridge.getGl(), null, 'getGl() returns null before pane is needed');

    bridge.paneOff();
    bridge.pane.set(null);
    bridge.pane.setZoom(1.5, { sync: false });
    assert.equal(bridge.pane.getZoom(), 1.5, 'zoom updates cleanly while pane is still deferred');
    assert.equal(created.length, 0, 'no-op/zoom/clear calls do not create pattern-gl');

    bridge.paneBuild(false, true);
    const patCanvases = () => created.filter((c) => c.className === 'pat-gl');
    assert.equal(patCanvases().length, 1, 'first paneBuild creates pat-gl canvas lazily');
    assert.ok(patCanvases()[0].getContextCalls >= 1, 'pat-gl calls getContext only after pane action');
    assert.equal(regCalls, 1, 'perf.registerGl called lazily for pane');
  } finally {
    globalThis.document = prevDoc;
    globalThis.HTMLCanvasElement = prevCanvas;
    globalThis.window = prevWindow;
  }
});
