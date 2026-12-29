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
import { copyLift } from '../src/clocks-shutter-gl.js';
import { markMost } from '../src/marks.js';
import { createSphereCubemapPass } from '../src/sphere-gl.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';
import { PRINTS, usesScrollLayout } from '../src/print-kinds.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { createPageCopies } from '../src/page-copies.js';
import { shaderCompile } from '../src/shader-compile.js';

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
    // (it is through at once with what it is given: first-draw.js waits for that)
    ALREADY_SIGNALED: 0x911a,
    clientWaitSync: () => 0x911a,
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
    bezierCurveTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    rect: () => {},
    roundRect: () => {},
    clip: () => {},
    clearRect: () => {},
    fillRect: () => {},
    setTransform: () => {},
    transform: () => {},
    scale: () => {},
    resetTransform: () => ops.push('wiped'),                                   // (print-canvas.js, wipe: the marks have gone through the print's shutter)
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
    bezierCurveTo() {}
    arc() {}
    rect() {}
    closePath() {}
    addPath() {}
  };
  const { createDisc } = await import('../src/disc.js');
  return createDisc(makeCanvas(gl, rec2d));
}

/**
 * ∗332 on a ball with one of the prints that lay their own copies, as the page has it: the pane, the wrapper round it
 * (page-copies.js) and the print's own view with its shutter, on stand-ins for the card and the canvases. chain-gl's
 * answer, whether it takes the marks of a turn, is the real one (sphere-gl.js). `pane(D)`: the pane made over first.
 *   turn(w)   a frame of a ball that turns w radians a second, 0: at rest. { ops (what was drawn on #c2), kept (nothing was
 *             cleared there), told (what was said of the marks, in order), way (how far the picture went, px), card
 *             (chain-gl's canvas is up), covered (the print's own is up over it, which is opaque), shut (its shutter
 *             exposed the marks), lift (the power that it was told for them) }
 */
async function ballOf(t, print, chart, pane = () => {}) {
  const gl = makeGLMock(), rec = make2DRecorder(), D = await withMockDisc(t, gl, rec), chain = D.getChainGL();
  gl.canvas = new EventTarget();
  let lift = null, kept = true;
  Object.assign(gl, { getActiveUniform: () => ({ name: 'uLift' }), getUniformLocation: (_, name) => name, uniform1f: (at, v) => { if (at === 'uLift') lift = v; } });
  rec.ctx.clearRect = () => { kept = false; };
  D.canvas.tagName = 'CANVAS';                                                 // (a canvas, to the shutter: it takes its marks by a smaller copy)
  for (const [k, v] of Object.entries({ requestAnimationFrame: () => 1, cancelAnimationFrame: () => {}, getComputedStyle: () => ({ backgroundColor: 'rgb(19, 19, 23)' }) })) {
    const was = globalThis[k];
    t.after(() => { if (was === undefined) delete globalThis[k]; else globalThis[k] = was; });
    globalThis[k] = v;
  }
  const pass = createSphereCubemapPass(gl, {}, {}), made = [];
  globalThis.document.createElement = () => { const c = makeCanvas(gl); made.push(c); return c; };
  let info = null;
  chain.isReady = () => true;
  chain.setVisible = (on) => { if (!on) info = null; };
  chain.isActive = () => !!info;
  chain.renderSphere = (a) => { info = pass.render({ ...a, lowTier: false }); return !!info; };
  chain.blurInfo = () => ({ blurActive: !!info?.blurActive, blurTaps: info?.blurTaps || 0, marksInTex: info ? info.marksInTex !== false : true, drewCones: !!info });
  pane(D);
  const m = makeModel(parseSignature('*332')), canon = sceneSphere(m.st), base = baseFluidDomain(m);
  const nothing = new Proxy({}, { get: () => () => null }), canvases = { c2: D.canvas, clocks: makeCanvas(gl), drawing: makeCanvas(gl) };
  const parts = Object.fromEntries(['fluid', 'play', 'loop', 'meters', 'cuts', 'pick'].map((k) => [k, nothing]));
  const page = { print: { kind: print }, view: { m }, pane: {}, hand: {}, choice: { sel: [] }, layout: {} };
  // (out of sight when the test is over: what a page at rest makes ahead waits for as long as the loop runs, which here is for ever)
  let shown = true;
  t.after(() => { shown = false; });
  const copies = createPageCopies({
    page, ask: { paintingTorus: () => false },
    parts: {
      ...parts, disc: D, camera: { clocksCam: {} }, theme: { isDark: () => true }, pacer: { getConfig: () => ({ shutter: 1 }) },
      layout: { shown2: () => shown, patternNeeded: () => true }, timeColor: { scrollBase: () => base, clocksPlan: () => null },
      printMenu: { isPrintMenuOpen: () => false }, views: { isNoteOpen: () => false }, viewCard: { viewPop: { isOpen: () => false } },   // (no list is open, by which a press might come)
    },
    dom: { $: (id) => canvases[id] || null, stage2: null },
  });
  const wear = (kind) => { page.print.kind = kind; copies.clocksSync(); };      // (as the page does when a print is chosen: page-print.js)
  wear(print);
  const slides = ['peirce', 'lee', 'mercator'].includes(chart);
  const turn = (w, marks = true, names = [null, null, null], grows = 1) => {
    const told = [];
    rec.ops.length = 0; kept = true; lift = null;
    if (grows !== 1) D.setZoomAbout(D.zoom * grows);
    D.draw({
      kind: 'S', sphereChart: chart, scene: canon, sphereCanonScene: canon, sphereView: m.st.view, peircePan: [0, 0],
      colors: ['#4af', '#fa4', '#4fa'], orders: [3, 3, 2], collar: [], names, fluid: true, dark: true, marks, rest: !w,
      motion: w ? { kind: 'S', open: 1 / 60, step: 1 / 60, shutter: 1, omega: { wx: 0, wy: w, wz: 0, radPerSec: w }, peirceVel: slides ? [0.4 * w, 0] : null } : null,
      onGeneratorDraw: (drawn, exposed) => told.push(drawn === 'hidden' ? drawn : !drawn ? 'empty' : exposed ? 'exposed' : 'sharp'),
    });
    const G = chart === 'globe' ? null : D.sphereGeom();
    return { ops: rec.ops.slice(), kept, told, way: (w / 60) * (G ? G.originScale || D.Rpx() / 2 : D.Rpx()), card: D.isGlActive(), covered: made.some((c) => /clocks-gl/.test(c.className) && !c.hidden), shut: D.renderPath() === '2d-blur' && D.blurInfo().marksInTex, lift };
  };
  // (the print's shutter is made in the turns between pictures, programs-ahead.js: the first that needs it asks for it)
  turn(1); await shaderCompile.whenIdle(); turn(0);
  return Object.assign(turn, { wear });
}
/** Radians a second of a hand's turn, from a crawl to a flick: 0.3 to 45 px a frame on the globe here. */
const TURNS = [0.05, 0.1, 0.2, 0.5, 1, 3, 9];
/** The rim of a ball's round picture: its circle, and the arrows on the projective disc's. */
const ofRim = (op) => op === 'stroke:#5d6b68' || op === 'stroke:#8ca09b';

test('where the print\'s own canvas covers the marks that the pane has laid on the card\'s, the page says that they are hidden', async (t) => {
  // (the pane as it was from 17 to 23 Dec 2026: from three quarters of a pixel a frame on, the marks of a ball under any
  // print of its own canvas went to the card's. Of the nine episodes of his note of Wed 23 Dec, 12:51, 39637 says of 109
  // frames that 104 had them exposed)
  const before = (D) => {
    let card = false;
    D.isGlActive = () => card;
    D.draw = (o) => { D.kind = o.kind; D.sphereChart = o.sphereChart; card = !!o.motion; o.onGeneratorDraw(true, card); };
  };
  let covered = 0;
  for (const print of PRINTS.filter(usesScrollLayout)) for (const chart of SPHERE_CHARTS) {
    const turn = await ballOf(t, print, chart, before);
    for (const w of [0, ...TURNS, 0]) {
      const f = turn(w), at = `${print} on ${chart}, ${f.way.toFixed(1)} px a frame`;
      if (f.covered) covered++;
      // (where the print has no shutter, Draw as the ball turns in a map, its canvas is clear and the marks show through)
      assert.deepEqual(f.told, !w ? ['sharp'] : f.covered ? ['exposed', 'hidden'] : ['exposed'], at);
    }
  }
  assert.ok(covered > 60, `the print's canvas lay over the marks in ${covered} frames`);
});

test('a print that lays its own copies keeps the marks of a ball that turns on #c2, the strokes of the rest, and its shutter takes them from there', async (t) => {
  // (the rule: who exposes the print exposes the marks over it. So the pane paints them one way at every pace, and nothing of
  // it stands on the card's canvas, which lies under the print's. The rim does not turn with the ball: it is laid after the
  // shutter has had the marks, and is not in the exposure)
  let shut = 0;
  for (const print of PRINTS.filter(usesScrollLayout)) for (const chart of SPHERE_CHARTS) {
    const turn = await ballOf(t, print, chart), rest = turn(0), rim = rest.ops.filter(ofRim), marks = rest.ops.filter((op) => !ofRim(op));
    assert.ok(marks.length > 0, `${print} on ${chart} has marks at rest`);
    assert.equal(rim.length, { globe: 1, projdisc: 2, lambert: 1 }[chart] || 0, `${print} on ${chart}: its rim at rest`);
    for (const w of [...TURNS, 0]) {
      const f = turn(w), at = `${print} on ${chart}, ${f.way.toFixed(1)} px a frame`;
      assert.equal(f.card, false, `${at}: the card's canvas is down`);
      assert.deepEqual(f.told, ['sharp'], `${at}: painted sharp, for the print's shutter to take`);
      assert.deepEqual(f.ops, [...marks, ...(f.shut ? ['wiped'] : []), ...rim], `${at}: the strokes of the rest, off #c2 again where the shutter has them, and the rim as it was`);
      if (f.shut) { shut++; assert.equal(f.lift, copyLift(markMost(800, 600)), `${at}: the shutter has been told that it is night, and how wide the lines are`); }
    }
    assert.deepEqual([turn(0, false).ops, turn(3, false).ops], [rim, []], `${print} on ${chart}, the marks off: the rim alone, and it is left as it is while the ball turns`);
    if (chart === 'lambert') { turn.wear('jets'); turn(0, false); turn.wear(print); assert.deepEqual(turn(0, false).ops, rim, `${print} on ${chart}: its rim is there after the Jets, which have none on this chart`); }
  }
  assert.ok(shut > 40, `the shutter had them in ${shut} frames`);
});

test('in a zoom the outline of a ball over a print of its own goes with it, through the shutter that the print has opened, with its marks and without', async (t) => {
  // (found before the release of Sun 27 Dec 2026: with the marks off it was laid while the pane draws, before the print's shutter had opened, and stood sharp. As the ball grew smaller the ends of its scrolls came out over it)
  for (const print of ['clocks', 'scrolls', 'draw']) for (const chart of ['globe', 'projdisc', 'lambert']) {
    const turn = await ballOf(t, print, chart, (D) => { D.canvas.getContext('2d').canvas = D.canvas; }), rim = turn(0, false).ops.filter(ofRim);
    assert.ok(rim.length > 0);
    for (const marks of [false, true]) for (const grows of [0.95, 1.06]) {
      const at = `${print} on ${chart}, the marks ${marks ? 'on' : 'off'}, ${grows} times as large in a picture`;
      turn(0, marks);
      for (let i = 0; i < 2; i++) { const { ops } = turn(0, marks, undefined, grows), last = marks ? ops.slice(ops.indexOf('wiped') + 1) : ops; assert.deepEqual([ops.filter(ofRim), last.includes('fill')], [[], true], `${at}: it is a smear, and no line`); }
      assert.deepEqual(turn(0, marks).ops.filter(ofRim), rim, `${at}: and at rest it is a line again`);
    }
  }
});

test('over a fluid the marks of a ball that turns are the card\'s, and the rim stays #c2\'s: what it has at rest it has in the turn', async (t) => {
  // (the Jets, the Fluid and the Ripples are one to the pane. Its picture on the card is of the marks alone there: from 17 to
  // 24 Dec 2026 the globe's rim went out in every turn, and Lambert's disc, which a fluid has no rim on, had one until the stop)
  let card = 0;
  for (const chart of SPHERE_CHARTS) for (const names of [undefined, ['A', 'B', 'C']]) {
    const turn = await ballOf(t, 'jets', chart), at = `${chart}${names ? ', with the names' : ''}`;
    const rim = turn(0, true, names).ops.filter(ofRim);
    assert.equal(rim.length, { globe: 1, projdisc: 2 }[chart] || 0, `${at}: its rim at rest`);
    for (const w of TURNS) {
      turn(0, true, names);
      const f = turn(w, true, names), next = turn(w, true, names), pace = `${at}, ${f.way.toFixed(1)} px a frame`;
      assert.deepEqual(f.ops.filter(ofRim), rim, `${pace}: the rim`);
      // (and in the frames after it: laid again with the names, which go with the hand, or left as it is)
      if (next.kept) assert.ok(next.card && !names, `${pace}: kept`); else assert.deepEqual(next.ops.filter(ofRim), rim, `${pace}: the rim, laid again`);
      if (f.card) card++;
    }
  }
  assert.ok(card > 40, `the card had the marks in ${card} frames`);
});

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
  assert.match(FLOW_ECHART_FS, /vec4 mean = wSum > 0\.0 \? acc \/ wSum/);
  assert.match(FLOW_ECHART_FS, /if \(uSrcTransparent > 0\.5\)\s*\{ o = encodeOut\(mean \* cov\)/);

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
  chain.blurInfo = () => ({ blurActive: true, blurTaps: 12, drewCones: false, drewLines: true, drewSegs: true, drewOverlay: false });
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
  chain.blurInfo = () => ({ blurActive: true, blurTaps: 12, drewCones: true, drewLines: true, drewSegs: true, drewOverlay: true });
  D.draw({
    kind: 'H', chart: 'disc', collar,
    scene: { ...sc, cones: [{ f: 0, order: 3, p: [0, 0, 1] }], lines: [], segs: [], glides: [], rims: [] },
    colors: ['#4af'], orders: [3], names: [null], dark: true, marks: true, useDomainGL: false,
    motion: { kind: 'H', open: 0.02, X: { k: 0, br: 20, bi: 0 } },
  });
  assert.equal(D.blurInfo().blurActive, true);
  assert.ok(!D.blurInfo().unblurredMarks);
});
