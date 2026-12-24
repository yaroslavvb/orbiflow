import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature } from '../src/model.js';
import { sceneSphere } from '../src/sphere.js';
import { defaultEuclid } from '../src/euclidean.js';
import { sceneEuclid } from '../src/euclid-scene.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { FLOW_ECHART_FS } from '../src/chain-gl-shaders.js';

function makeGLMock() {
  let id = 1;
  const base = {
    getExtension: () => null,
    getSupportedExtensions: () => [],
    isContextLost: () => false,
    getError: () => 0,
    getParameter: () => 4096,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    checkFramebufferStatus: () => 0x8cd5,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
  };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) return 0x1000 + k.length;
      if (k.startsWith('create') || k === 'fenceSync') return () => ({ id: id++ });
      if (k === 'canvas') return undefined;
      return () => undefined;
    },
  });
}

function make2DRecorder() {
  const ops = [];
  const ctx = {
    globalAlpha: 1,
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    rect: () => {},
    roundRect: () => {},
    clip: () => {},
    clearRect: () => {},
    fillRect: () => {},
    setTransform: () => {},
    transform: () => {},
    setLineDash: () => {},
    drawImage: () => ops.push('drawImage'),
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke:' + ctx.strokeStyle),
    fillText: (s) => ops.push('text:' + s),
    strokeText: () => {},
    measureText: (s) => ({ width: String(s || '').length * 7 }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return { ctx, ops };
}

function makeCanvas(gl, rec2d = null) {
  let c2 = rec2d ? rec2d.ctx : null;
  return {
    width: 1600,
    height: 1200,
    style: {},
    className: '',
    hidden: false,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    getContext: (t) => (t === '2d' ? (c2 || (c2 = make2DRecorder().ctx)) : t === 'webgl2' ? gl : null),
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    remove() {},
    setPointerCapture() {},
    releasePointerCapture() {},
    parentElement: { insertBefore() {} },
  };
}

async function withMockDisc(t, gl, rec2d = null) {
  const prev = { document: globalThis.document, window: globalThis.window, Path2D: globalThis.Path2D };
  t.after(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });
  globalThis.document = { createElement: () => makeCanvas(gl) };
  globalThis.window = {
    devicePixelRatio: 2,
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
    innerWidth: 800,
    innerHeight: 600,
  };
  globalThis.Path2D = class {
    moveTo() {}
    lineTo() {}
    quadraticCurveTo() {}
    arc() {}
    rect() {}
    closePath() {}
  };
  const { createDisc } = await import('../src/disc.js');
  return createDisc(makeCanvas(gl, rec2d));
}

test('euclid-draw invokes onGeneratorDraw across proj and riemann and honours skipRim / skipNames', (t) => {
  const prevPath = globalThis.Path2D;
  t.after(() => {
    if (prevPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = prevPath;
  });
  globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} };

  const st = defaultEuclid('*2222');
  const sc = sceneEuclid(st, 4);
  const draw = createEuclidDrawer();
  for (const chart of ['proj', 'riemann']) {
    const G = euclidChartGeom(chart, 800, 600);
    const { ctx, ops } = make2DRecorder();
    const calls = [];
    const res = draw(ctx, {
      W: 800, H: 600, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 1, zoom: 1,
      dark: true, isFluid: true, over: false, marksOff: false,
      euclidGeom: G, euclidChart: chart, euclidSubtype: 'wallpaper',
      view: st.view, scene: sc, byF: [], n: sc.cones.length,
      colors: ['#4af', '#fa4', '#4fa', '#f4a'], orders: [2, 2, 2, 2],
      conesShown: sc.cones, linesShown: sc.lines, segsShown: sc.segs || [], glidesShown: sc.glides || [],
      names: ['A2', 'B2', 'C2', 'D2'],
      skipRim: true, skipNames: true, marksExposed: true,
      onGeneratorDraw: (drawn, exposed, line) => calls.push({ drawn, exposed, line }),
    });
    assert.equal(res.genDrawn, true, `${chart} genDrawn`);
    assert.equal(calls.length, 1, `${chart} callback once`);
    assert.equal(calls[0].drawn, true);
    assert.equal(calls[0].exposed, true);
    assert.ok(!ops.some((op) => op.startsWith('text:')), `${chart} skipNames omitted text`);
    assert.ok(!ops.includes('stroke:#5d6b68'), `${chart} skipRim omitted rim`);
  }
});

test('sphere-draw drawPeirce invokes onGeneratorDraw even on the cached fluid overlay tile path', (t) => {
  const prev = { document: globalThis.document, window: globalThis.window, Path2D: globalThis.Path2D };
  t.after(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });
  globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} };
  globalThis.window = { devicePixelRatio: 2 };
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => make2DRecorder().ctx }),
  };

  const m = makeModel(parseSignature('*432'));
  const canon = sceneSphere(m.st);
  const { ctx } = make2DRecorder();
  const painter = createSpherePainter();
  const calls = [];
  painter.paintSphereProjected(ctx, { chartId: 2, S: 220, ox: 0, oy: 0, cx: 400, cy: 300, Rpx: 260, RpxBase: 260, zCut: -1 }, {
    kind: 'S', sphereChart: 'peirce', peircePan: [0, 0], scene: canon, sphereView: m.st.view,
    colors: ['#4af', '#fa4', '#4fa'], orders: [0, 0, 0], names: [], motion: { kind: 'S', open: 1 },
    marksExposed: true,
    onGeneratorDraw: (drawn, exposed) => calls.push({ drawn, exposed }),
  }, { dark: true, ground: '#172220', edge: '#070b0b', ink: '#eef7f4', isFluid: true, marksOff: false, commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].drawn, true);
  assert.equal(calls[0].exposed, true);
});

test('rowSphere2D routes fluid moving spheres (including cone-only 432) through sphere-gl and exposes generator marks', async (t) => {
  const rec2d = make2DRecorder();
  const D = await withMockDisc(t, makeGLMock(), rec2d);
  const chain = D.getChainGL();
  chain.isReady = () => true;
  chain.setVisible = () => {};

  const m = makeModel(parseSignature('432'));
  const canon = sceneSphere(m.st);
  const sphereCalls = [];
  chain.renderSphere = (args) => { sphereCalls.push(args); return true; };
  chain.blurInfo = () => ({ blurActive: true, blurTaps: 12, blurPasses: 2, marksInTex: true, drewCones: true });
  chain.isActive = () => true;

  for (const chart of ['globe', 'stereo', 'projdisc', 'lambert', 'peirce']) {
    const genEvents = [];
    D.draw({
      kind: 'S', sphereChart: chart, scene: canon, sphereCanonScene: canon, sphereView: m.st.view,
      colors: ['#4af', '#fa4', '#4fa'], orders: [4, 3, 2], collar: [], names: null,
      fluid: true, dark: true, marks: true,
      motion: { kind: 'S', open: 0.016, step: 0.016, omega: { wx: 0, wy: 1.5, wz: 0, radPerSec: 1.5 } },
      onGeneratorDraw: (drawn, exposed) => genEvents.push({ drawn, exposed }),
    });
    assert.equal(D.renderPath(), 'sphere-gl', `${chart} fluid blurred path`);
    assert.equal(sphereCalls.at(-1).o.fluidMarks, true, `${chart} passed fluidMarks: true`);
    assert.deepEqual(genEvents, [{ drawn: true, exposed: true }], `${chart} marked exposed`);
    assert.equal(D.marksOnly(), true, `${chart}: and the pane says that its canvas has these alone`);
  }

  // Fallback to 2D when sphere-gl returns false (below blur threshold / rest)
  chain.renderSphere = () => false;
  chain.blurInfo = () => ({ blurActive: false, blurTaps: 0, blurPasses: 0, drewCones: false });
  const fallbackEvents = [];
  D.draw({
    kind: 'S', sphereChart: 'globe', scene: canon, sphereCanonScene: canon, sphereView: m.st.view,
    colors: ['#4af', '#fa4', '#4fa'], orders: [4, 3, 2], collar: [], names: null,
    fluid: true, dark: true, marks: true,
    motion: { kind: 'S', open: 0.016, step: 0.016, omega: { wx: 0, wy: 0.01, wz: 0, radPerSec: 0.01 } },
    onGeneratorDraw: (drawn, exposed) => fallbackEvents.push({ drawn, exposed }),
  });
  assert.equal(D.renderPath(), '2d');
  assert.equal(D.marksOnly(), false);
  assert.deepEqual(fallbackEvents, [{ drawn: true, exposed: false }]);
});

test('drawProjected routes fluid moving proj, riemann, and ring through chainGL shutters and exposes marks', async (t) => {
  const D = await withMockDisc(t, makeGLMock());
  const chain = D.getChainGL();
  chain.isReady = () => true;
  chain.setVisible = () => {};
  const st = defaultEuclid('*2222');
  const sc = sceneEuclid(st, 4);
  const stFrieze = defaultEuclid('22i');
  const scFrieze = sceneEuclid(stFrieze, 12);

  const cols = Array(16).fill('#4af');
  const ords = Array(16).fill(2);

  // ring -> blurCanvas2D
  let blur2DArgs = null;
  chain.blurCanvas2D = (args) => { blur2DArgs = args; return true; };
  chain.blurInfo = () => ({ blurActive: true, blurTaps: 10, blurPasses: 2, marksInTex: true, drewCones: true, drewOverlay: true });
  const ringEvents = [];
  D.draw({
    kind: 'E', chart: 'ring', euclidSubtype: 'frieze', scene: scFrieze, view: stFrieze.view,
    colors: cols, orders: ords, collar: [], names: Array(16).fill(null),
    fluid: true, dark: true, marks: true, exposeGenerators: true,
    motion: { kind: 'E', open: 0.02, step: 0.02, X: { k: 0.25, br: 0, bi: 0 } },
    onGeneratorDraw: (drawn, exposed) => ringEvents.push({ drawn, exposed }),
  });
  assert.ok(blur2DArgs && blur2DArgs.travelPx >= 1.5, 'ring fluid called blurCanvas2D');
  assert.equal(D.renderPath(), '2d-blur');
  assert.deepEqual(ringEvents, [{ drawn: true, exposed: true }]);

  // proj & riemann -> applyBlurToFbo with echart
  let echartCall = null;
  chain.applyBlurToFbo = (tex, dst, w, h, opts) => {
    echartCall = { tex, dst, w, h, opts };
    return { blurred: true, blurTaps: 12, passes: 2 };
  };
  for (const [chart, expectId] of [['proj', 1], ['riemann', 2]]) {
    echartCall = null;
    const evs = [];
    D.draw({
      kind: 'E', chart, euclidSubtype: 'wallpaper', scene: sc, view: st.view,
      colors: cols, orders: ords, collar: [], names: Array(16).fill(null),
      fluid: true, dark: true, marks: true, exposeGenerators: true,
      motion: { kind: 'E', open: 0.02, step: 0.02, X: { k: 0, br: 40, bi: 0 }, omega: { wx: 0, wy: 1, wz: 0, radPerSec: 1 } },
      onGeneratorDraw: (drawn, exposed) => evs.push({ drawn, exposed }),
    });
    assert.ok(echartCall && echartCall.opts.echart.id === expectId, `${chart} passed echart.id=${expectId}`);
    assert.equal(echartCall.opts.srcFlipY, 1);
    assert.equal(echartCall.opts.srcLinear, 0);
    assert.equal(echartCall.opts.srcTransparent, true, `${chart} sets srcTransparent: true`);
    assert.equal(D.renderPath(), '2d-blur');
    assert.deepEqual(evs, [{ drawn: true, exposed: true }]);
  }
});

test('FLOW_ECHART_FS supports transparent marks and euclid-draw suppresses ringBadges/bigCones when glDrewCones is true', (t) => {
  assert.match(FLOW_ECHART_FS, /uniform float uSrcTransparent;/);
  assert.match(FLOW_ECHART_FS, /float wSum = 0\.0;/);
  assert.match(FLOW_ECHART_FS, /if \(uSrcTransparent > 0\.5\)\s*\{[\s\S]*?acc \/ wSum/);

  const prevPath = globalThis.Path2D;
  t.after(() => {
    if (prevPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = prevPath;
  });
  globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} };

  const st = defaultEuclid('22i');
  const sc = sceneEuclid(st, 12);
  const draw = createEuclidDrawer();
  const G = euclidChartGeom('ring', 800, 600, { subtype: 'frieze', ringCopies: 4 });
  const ords = Array(12).fill(2);
  ords[0] = 13;
  const { ctx, ops } = make2DRecorder();
  draw(ctx, {
    W: 800, H: 600, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: G.scaleE, zoom: 1,
    dark: true, isFluid: true, over: false, marksOff: false,
    euclidGeom: G, euclidChart: 'ring', euclidSubtype: 'frieze',
    view: st.view, scene: sc, n: 3,
    colors: ['#4af', '#fa4', '#4fa'], orders: ords,
    conesShown: sc.cones, linesShown: [], segsShown: [], glidesShown: [],
    names: ['R13', null, null],
    selC: new Set([0]), mark: new Set([0]),
    overlayOnly: true, glDrewCones: true, glDrewLines: true, glDrewSegs: true, skipRim: true,
  });
  // Ring badge "13" must NOT be painted sharp when glDrewCones is true; only name pill "R13" may appear.
  const texts = ops.filter((op) => op.startsWith('text:'));
  assert.ok(!texts.includes('text:13'), 'ringBadges must not paint onto #c2 when glDrewCones is true');
  assert.ok(texts.includes('text:R13'), 'feature name pill still paints when glDrewCones is true');
  // At glDrewCones: false, ring badge "13" MUST paint (into pat2d for blurring).
  const recPat = make2DRecorder();
  draw(recPat.ctx, {
    W: 800, H: 600, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: G.scaleE, zoom: 1,
    dark: true, isFluid: true, over: false, marksOff: false,
    euclidGeom: G, euclidChart: 'ring', euclidSubtype: 'frieze',
    view: st.view, scene: sc, n: 3,
    colors: ['#4af', '#fa4', '#4fa'], orders: ords,
    conesShown: sc.cones, linesShown: [], segsShown: [], glidesShown: [],
    names: ['R13', null, null],
    overlayOnly: false, glDrewCones: false, glDrewLines: false, glDrewSegs: false, skipRim: true, skipNames: true,
  });
  assert.ok(recPat.ops.includes('text:13'), 'ringBadges still paint when glDrewCones is false');
});

test('blurInfo reports unblurredMarks: true whenever sharp marks overlay a blurActive GL frame', async (t) => {
  const D = await withMockDisc(t, makeGLMock());
  const chain = D.getChainGL();
  chain.isReady = () => true;
  chain.isActive = () => true;
  chain.setVisible = () => {};

  const sc = sceneEuclid(defaultEuclid('*2222'), 4);
  const collar = [Object.assign([Object.assign([], { look: 'mail' })], { strands: true })];

  // Case 1: strands-gl blurred (blurActive: true) without drawing cones -> sharp cones drawn on #c2
  chain.render = () => true;
  chain.blurInfo = () => ({ blurActive: true, blurTaps: 12, drewCones: false, drewLines: true, drewSegs: true, drewIdeal: true, drewOverlay: false });
  D.draw({
    kind: 'H', chart: 'disc', collar,
    scene: { ...sc, cones: [{ f: 0, order: 3, p: [0, 0, 1] }], lines: [], segs: [], glides: [], rims: [] },
    colors: ['#4af'], orders: [3], names: [null], dark: true, marks: true, useDomainGL: false,
    motion: { kind: 'H', open: 0.02, X: { k: 0, br: 20, bi: 0 } },
  });
  assert.equal(D.renderPath(), 'chain-gl');
  assert.equal(D.blurInfo().blurActive, true);
  assert.equal(D.blurInfo().unblurredMarks, true);

  // Case 2: strands-gl blurred AND drewCones + drewLines -> unblurredMarks stays false
  chain.blurInfo = () => ({ blurActive: true, blurTaps: 12, drewCones: true, drewLines: true, drewSegs: true, drewIdeal: true, drewOverlay: true });
  D.draw({
    kind: 'H', chart: 'disc', collar,
    scene: { ...sc, cones: [{ f: 0, order: 3, p: [0, 0, 1] }], lines: [], segs: [], glides: [], rims: [] },
    colors: ['#4af'], orders: [3], names: [null], dark: true, marks: true, useDomainGL: false,
    motion: { kind: 'H', open: 0.02, X: { k: 0, br: 20, bi: 0 } },
  });
  assert.equal(D.blurInfo().blurActive, true);
  assert.ok(!D.blurInfo().unblurredMarks);
});
