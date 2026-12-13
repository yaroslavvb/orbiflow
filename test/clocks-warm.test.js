import test from 'node:test';
import assert from 'node:assert/strict';
import { createClocksView } from '../src/clocks-view.js';
import { globeExposure } from '../src/clocks-shutter-gl.js';
import { warmClockMesh, CLOCK_DOT_BATCH } from '../src/clocks-mesh-gl.js';
import { createSphereDrawer } from '../src/sphere-draw.js';
import { drawSphereDiscRim, createSpherePainter } from '../src/disc-paint-sphere.js';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { sceneSphere } from '../src/sphere.js';
import { pick } from '../tools/lib/devices.mjs';

function graphics() {
  const canvas = Object.assign(new EventTarget(), { setAttribute() {}, remove() {}, getContext: () => gl });
  const calls = { links: 0, sizes: [], draws: 0, uploads: 0 };
  const uniforms = {};
  let dst;
  const gl = {
    canvas, calls, uniforms, FRAMEBUFFER_COMPLETE: 1, FRAMEBUFFER: 2, DRAW_FRAMEBUFFER: 3,
    createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}),
    createTexture: () => ({}), createVertexArray: () => ({}), createRenderbuffer: () => ({}), createFramebuffer: () => ({}),
    shaderSource() {}, compileShader() {}, attachShader() {}, bindAttribLocation() {}, deleteShader() {}, deleteProgram() {},
    linkProgram() { calls.links++; }, getProgramParameter: () => true, getUniformLocation: (_p, name) => name,
    bindBuffer() {}, bufferData() {}, bindVertexArray() {}, enableVertexAttribArray() {}, vertexAttribPointer() {},
    vertexAttribDivisor() {}, bindRenderbuffer() {}, bindFramebuffer(_, target) { dst = target; }, framebufferRenderbuffer() {},
    checkFramebufferStatus: () => 1, framebufferTexture2D() {}, bindTexture() {}, texParameteri() {},
    texImage2D() { calls.uploads++; }, renderbufferStorageMultisample(_, samples, format, w, h) { calls.sizes.push([samples, w, h]); },
    useProgram() {},
    uniform1i(k, v) { if (k) uniforms[k] = v; },
    uniform1f(k, v) { if (k) uniforms[k] = v; },
    uniform2f(k, a, b) { if (k) uniforms[k] = [a, b]; },
    uniform3f(k, a, b, c) { if (k) uniforms[k] = [a, b, c]; },
    viewport() {}, activeTexture() {},
    pixelStorei() {}, enable() {}, disable() {}, clearColor() {}, clear() {}, blendFunc() {}, blendFuncSeparate() {}, invalidateFramebuffer() {},
    blitFramebuffer() { assert.ok(dst); }, drawArraysInstanced() { assert.ok(dst); calls.draws++; }, drawArrays() { calls.draws++; },
  };
  return gl;
}

function setup(t, sig, chart, profile = 'ipad-safari') {
  const { viewport, dpr } = pick(profile)[0];
  // The phone's pattern pane is square. Even its full available width is under 1 MP.
  const W = viewport.width, H = profile === 'pixel-9' ? W : viewport.height;
  const width = W * Math.min(dpr, 2), height = H * Math.min(dpr, 2);
  const m = makeModel(sig), base = baseFluidDomain(m), gl = graphics(), sphere = graphics();
  const lenses = [], pending = new Set(), ready = t.mock.fn(() => true);
  const prepareMeshTarget = t.mock.fn((w, h, warm) => warm?.(gl, {}, w, h));
  const ctxOps = [];
  const ctx = {
    ops: ctxOps,
    setTransform() {}, clearRect() {},
    beginPath() { ctxOps.push(['beginPath']); },
    fill() { ctxOps.push(['fill']); },
    stroke() { ctxOps.push(['stroke']); },
    save() { ctxOps.push(['save']); },
    restore() { ctxOps.push(['restore']); },
    clip() { ctxOps.push(['clip']); },
    closePath() {},
    rect(x, y, w, h) { ctxOps.push(['rect', x, y, w, h]); },
    moveTo(x, y) { ctxOps.push(['moveTo', x, y]); },
    lineTo(x, y) { ctxOps.push(['lineTo', x, y]); },
    bezierCurveTo() {},
    arc(x, y, r, a0, a1) { ctxOps.push(['arc', x, y, r, a0, a1]); },
    setLineDash() {},
    fillRect() {},
    measureText: (s) => ({ width: String(s).length * 7 }),
    roundRect() {},
    fillText() {},
  };
  const canvas = { getContext: () => ctx, parentElement: { insertBefore: c => lenses.push(c) } };
  const globals = {
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, getComputedStyle: () => ({ backgroundColor: 'rgb(23, 34, 32)' }),
    window: { devicePixelRatio: dpr },
    document: { createElement: () => sphere.canvas },
  };
  for (const [key, value] of Object.entries(globals)) {
    const before = globalThis[key];
    t.after(() => { if (before === undefined) delete globalThis[key]; else globalThis[key] = before; });
    globalThis[key] = value;
  }
  t.mock.method(globalThis, 'setTimeout', fn => { pending.add(fn); return fn; });
  t.mock.method(globalThis, 'clearTimeout', fn => pending.delete(fn));
  const run = () => { for (const cb of [...pending]) { pending.delete(cb); cb(); } };
  const chain = { getGL: () => gl, isReady: ready, prepareMeshTarget };
  const G = chartGeom(chart, W, H);
  const rawSg = sphereChartGeom(chart, W, H);
  const sg = rawSg.chartId === 0 && (chart === 'projdisc' || chart === 'lambert')
    ? { ...rawSg, chart, chartId: chart === 'projdisc' ? 3 : 4, originScale: rawSg.Rpx * 0.5, rVis: 1, zCut: chart === 'projdisc' ? 0 : -0.995 }
    : rawSg;
  const disc = {
    canvas: { width, height }, chart, euclidChart: chart, sphereChart: chart, getChainGL: () => chain,
    rect: () => ({ width: W, height: H }), moving: () => false, holding: () => false,
    hypGeom: () => G, sphereGeom: () => sg,
    toScreen: p => m.kind === 'H' ? project(G, p) : [W/2 + 100*p[0], H/2 - 100*p[1]],
    toPoint: (x, y) => m.kind === 'H' ? unproject(G, x, y) : null,
  };
  const view = createClocksView({
    canvas, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc,
    foldedToPiece: () => picToDomMatrix(m, base).M,
  });
  view.setOn(true);
  const sync = opts => view.sync({ kind: m.kind, chart, sphereChart: chart, marks: false, rest: true, ...opts });
  return { gl, sphere, ctx, lenses, disc, sg, ready, prepareMeshTarget, view, sync, run, width, height };
}

for (const chart of ['disc', 'klein', 'uhp', 'plane']) {
  test(`Clocks ${chart} prepares the first drag offscreen without changing the sharp frame`, t => {
    const { gl, lenses, prepareMeshTarget, view, sync, run, width, height } = setup(t, chart === 'plane' ? '*442' : '222x', chart);
    sync();
    const sharp = view.state();
    assert.equal(prepareMeshTarget.mock.callCount(), 0);
    run();
    assert.deepEqual(prepareMeshTarget.mock.calls[0].arguments, [width, height, null]);
    assert.equal(gl.calls.links, 0);
    run();
    const batches = sharp.dots >= CLOCK_DOT_BATCH ? 2 : 1;
    assert.deepEqual(gl.calls, { links: 1, sizes: [[4, width, height]], draws: batches, uploads: 0 });
    assert.deepEqual(view.state(), sharp);
    assert.ok(view.paintMesh(gl, {}, width, height));
    assert.deepEqual(gl.calls, { links: 1, sizes: [[4, width, height]], draws: 2 * batches, uploads: 0 });
    assert.equal(lenses.length, 0, 'the plane and disc share the pane context');
  });
}

for (const chart of ['disc', 'klein', 'uhp']) {
  test(`Clocks ${chart} also prepares the shutter beneath labels`, t => {
    const { gl, sync, run, view } = setup(t, '222x', chart);
    // (with the marks on too: they go into the mesh's own target, so a marked picture's first drag makes the same things.
    // Until Sun 13 Dec 2026 it was not prepared, and made them in its hand: a program, a buffer and a texture of the window)
    sync({ names: ['A'], marks: true }); run(); run();
    const batches = view.state().dots >= CLOCK_DOT_BATCH ? 2 : 1;
    assert.equal(gl.calls.draws, batches);
    assert.deepEqual([gl.calls.links, gl.calls.sizes.length], [1, 1]);
    sync({ names: ['A'] }); run(); run();
    assert.deepEqual([gl.calls.links, gl.calls.sizes.length], [1, 1], 'and nothing is made again for the bare one');
  });
}

// His note of Fri 11 Dec 2026, 11:24, from the iPad: "I rotated and there was some jitteriness in the beginning". The
// first laying of the moving picture took 10 to 15 ms more than the next ones: it is made in an idle turn, unseen.
for (const [sig, chart] of [['222x', 'disc'], ['222x', 'klein'], ['222x', 'uhp'], ['*442', 'plane'], ['532', 'globe'], ['532', 'stereo'], ['332', 'peirce']]) {
  test(`Clocks ${sig} ${chart} rehearses its moving picture once, in a third idle turn, and nothing of what stands changes`, t => {
    const { gl, sphere, disc, view, sync, run } = setup(t, sig, chart), on = ['globe', 'stereo', 'peirce'].includes(chart) ? sphere : gl;
    sync();
    const still = view.state();
    run(); run();
    const before = on.calls.draws;
    run();
    const after = on.calls.draws;
    assert.ok(after > before, 'the third turn draws the picture itself');
    assert.deepEqual(view.state(), still);
    if (on === sphere) assert.equal(sphere.canvas.hidden, true, 'the shutter shows nothing of it');
    run(); sync(); run(); run(); run();
    assert.equal(on.calls.draws, after, 'once for a surface, a chart and a size');
    // (a change of size is a new picture to lay; the mesh is warmed for it and then rehearsed)
    const r = disc.rect(); disc.rect = () => ({ width: r.width - 4, height: r.height }); disc.canvas.width -= 8;
    sync(); run(); run(); run();
    assert.ok(on.calls.draws > after, 'and again for another size');
  });
}

test('Clocks cancels idle work for an overlay, new gesture, resize or print change', t => {
  const { gl, disc, prepareMeshTarget, sync, view, run } = setup(t, '*442', 'plane');
  for (const opts of [{ preview: {} }, { names: ['x'] }, { over: true }, { rest: false },
    { sel: { cuts: new Set([1]) } }, { scene: { funnels: [{}] } }, { motion: {} }, { chart: 'ring' }]) {
    sync(opts); run();
  }
  sync(); disc.canvas.width++; run();
  sync(); disc.holding = () => true; run(); disc.holding = () => false;
  assert.equal(prepareMeshTarget.mock.callCount(), 0);
  sync(); run(); sync({ rest: false }); run();
  sync(); run(); view.setOn(false); run();
  assert.equal(prepareMeshTarget.mock.callCount(), 2);
  assert.equal(gl.calls.links, 0);
});

test('the sphere shutter stays hidden while warming and reuses its context and targets at the first turn', t => {
  const { gl, sphere, lenses, view, sync, run, width, height } = setup(t, '532', 'globe');
  sync(); run(); run();
  assert.equal(gl.calls.links, 0);
  assert.deepEqual(lenses, [sphere.canvas]);
  assert.equal(sphere.canvas.hidden, true);
  assert.equal(view.state().baked, false);
  // (two textures of the picture's size: the mesh's and the one a fast turn's second pass reads. Made in the turn, the
  // second took Safari 25 ms on his laptop, Sun 13 Dec 2026)
  assert.deepEqual(sphere.calls, { links: 2, sizes: [[4, width, height]], draws: 1, uploads: 2 });
  sync({ rest: false, motion: { kind: 'S', open: 1/60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 1 } } });
  assert.equal(view.state().shutter, 'own');
  assert.equal(sphere.canvas.hidden, false);
  assert.deepEqual(sphere.calls, { links: 2, sizes: [[4, width, height]], draws: 3, uploads: 2 });
  sync({ rest: false, motion: { kind: 'S', open: 1/60, omega: { wx: 7, wy: 0, wz: 0, radPerSec: 7 } } });
  assert.equal(view.shutterPasses(), 2);
  assert.equal(sphere.calls.uploads, 2, 'a fast turn makes nothing either');
  assert.equal(lenses.length, 1);
});

test('each long globe shutter spans the whole frame in evenly spaced midpoint samples', () => {
  let previous = 0;
  for (let taps = 24; taps <= 96; taps++) {
    const { groups, inner } = globeExposure(taps);
    const moments = groups * inner;
    assert.ok(groups + inner <= 20);
    assert.ok(moments >= previous && moments >= taps && moments <= 96);
    previous = moments;
    for (let j = 0; j < groups; j++) for (let i = 0; i < inner; i++) {
      const t = (j + (i + 0.5) / inner) / groups;
      assert.ok(Math.abs(t - (j * inner + i + 0.5) / moments) < 1e-12);
    }
  }
});

test('short and long generator turns expose the same overlay and reuse the intermediate target', t => {
  const { sphere, view, sync, run, width, height, sg } = setup(t, '*532', 'globe', 'ipad-chrome');
  sync(); run(); run();
  const ctx = { save() {}, resetTransform() {}, clearRect: t.mock.fn(), restore() {} };
  const sphereOverlay = { width, height, getContext: () => ctx };
  const turn = wx => sync({ marks: true, rest: false, sphereOverlay,
    motion: { kind: 'S', open: 1/60, omega: { wx, wy: 0, wz: 0, radPerSec: wx } } });
  const calls = sphere.calls;
  const { groups, inner } = globeExposure(Math.min(96, Math.ceil(0.12 * sg.Rpx / 0.75)));
  turn(7.2);
  assert.equal(view.shutterPasses(), 2);
  assert.equal(view.shuttered(), groups * inner);
  assert.equal(view.exposedMarks(), true);
  assert.equal(sphere.uniforms.uPass, 2);
  assert.equal(sphere.uniforms.uTaps, groups);
  assert.ok(Math.abs(sphere.uniforms.uAngle - 0.12) < 1e-12);
  assert.equal(calls.uploads, 3, 'mesh target, overlay and short exposure target');
  assert.equal(calls.draws, 5, 'warm mesh, mesh, overlay and both shutter passes');
  turn(7.2);
  assert.equal(calls.uploads, 4, 'only the overlay is uploaded again');
  assert.equal(calls.draws, 9);
  turn(1);
  assert.equal(view.shutterPasses(), 1);
  assert.equal(sphere.uniforms.uPass, 0);
  assert.equal(view.exposedMarks(), true);
  assert.equal(calls.draws, 12);
  assert.equal(ctx.clearRect.mock.callCount(), 3, 'no second sharp copy on any frame');
});

for (const [sig, chart, size] of [['532', 'globe', 'pixel-9'], ['2*', 'globe', 'pixel-9'], ['532', 'stereo', 'pixel-9'], ['332', 'peirce', 'pixel-9']]) {
  test(`${sig} ${chart} on ${size} uses no extra canvas without GL and skips the mesh on the fallback path`, t => {
    const { sphere, lenses, ready, sync, run } = setup(t, sig, chart, size);
    ready.mock.mockImplementation(() => false);
    sync(); run(); run();
    assert.equal(lenses.length, 0);
    ready.mock.mockImplementation(() => true);
    sync(); run(); run();
    assert.deepEqual(sphere.calls, { links: 1, sizes: [], draws: 0, uploads: 0 });
  });
}

for (const [sig, chart, motion] of [
  ['2*', 'globe', { kind: 'S', open: 1/60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 1 } }],
  ['532', 'stereo', { kind: 'S', open: 1/60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 1 } }],
  ['332', 'peirce', { kind: 'S', open: 1/60, peirceVel: [1, 0] }],
]) {
  test(`${sig} ${chart} at >= 1 MP warms and uses the sphere mesh`, t => {
    const { gl, sphere, lenses, view, sync, run, width, height } = setup(t, sig, chart);
    sync(); run(); run();
    assert.equal(gl.calls.links, 0);
    assert.deepEqual(lenses, [sphere.canvas]);
    assert.equal(sphere.canvas.hidden, true);
    assert.deepEqual(sphere.calls, { links: 2, sizes: [[4, width, height]], draws: 1, uploads: 2 });
    sync({ rest: false, motion });
    assert.equal(view.state().shutter, 'own');
    assert.equal(sphere.canvas.hidden, false);
    assert.deepEqual(sphere.calls, { links: 2, sizes: [[4, width, height]], draws: 3, uploads: 2 });
  });
}

test('mesh preparation resizes once and forgets stale resources after context loss', () => {
  const gl = graphics(), [a, b] = pick('ipad-safari,ipad-frame').map(d => d.viewport);
  assert.equal(warmClockMesh(gl, null, a.width, a.height), false, 'never warm into the default framebuffer');
  for (const size of [a, b]) {
    assert.equal(warmClockMesh(gl, {}, size.width, size.height), true);
    assert.equal(warmClockMesh(gl, {}, size.width, size.height), false, 'one draw per size');
  }
  assert.equal(gl.calls.links, 1);
  assert.equal(gl.calls.sizes.length, 2);
  gl.canvas.dispatchEvent(new Event('webglcontextlost'));
  gl.isContextLost = () => true;
  assert.equal(warmClockMesh(gl, {}, b.width, b.height), false);
  gl.isContextLost = () => false;
  assert.ok(warmClockMesh(gl, {}, b.width, b.height));
  assert.equal(gl.calls.links, 2);
  assert.equal(gl.calls.sizes.length, 3);
});

for (const [sig, chart, wantMode, wantMoreTaps] of [
  ['*532', 'projdisc', 3, true],
  ['532', 'lambert', 4, false],
]) {
  test(`${sig} ${chart} Clocks clips 2D disc, draws rim/antipodal arrows, and runs sphereShutter with uMode=${wantMode}`, t => {
    const { sphere, ctx, view, sync, run, sg } = setup(t, sig, chart);
    sync();
    assert.ok(ctx.ops.some((op) => op[0] === 'clip'), `${chart} 2D draw clips to disc`);
    const arcs = ctx.ops.filter((op) => op[0] === 'arc' && Math.abs(op[3] - sg.Rpx) < 1e-6);
    assert.ok(arcs.length >= 2, `${chart} clips and strokes circular disc rim`);
    const topArrow = ctx.ops.some((op) => op[0] === 'lineTo' && Math.abs(op[1] - (sg.cx + 3.0)) < 1e-6 && Math.abs(op[2] - (sg.cy - sg.Rpx)) < 1e-6);
    const botArrow = ctx.ops.some((op) => op[0] === 'lineTo' && Math.abs(op[1] - (sg.cx - 3.0)) < 1e-6 && Math.abs(op[2] - (sg.cy + sg.Rpx)) < 1e-6);
    assert.equal(topArrow, chart === 'projdisc', `${chart} top antipodal chevron`);
    assert.equal(botArrow, chart === 'projdisc', `${chart} bottom antipodal chevron`);

    run(); run();
    sync({ rest: false, motion: { kind: 'S', open: 1 / 60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 2.5 } } });
    assert.equal(view.state().shutter, 'own');
    assert.equal(sphere.uniforms.uMode, wantMode);
    assert.deepEqual(sphere.uniforms.uGeom, [sg.cx, sg.cy, sg.Rpx]);
    const travel = (2.5 / 60) * sg.Rpx * 0.5;
    const ramp = Math.min(1, (travel - 1.5) / 1.5);
    const wantTaps = Math.max(6, Math.min(96, Math.ceil(((wantMoreTaps ? 2 * travel : travel) * ramp) / 0.75)));
    assert.equal(sphere.uniforms.uTaps, wantTaps);
  });
}

test('drawSphereDiscRim and drawSphereProjected handle projdisc (antipodal chevrons) and lambert (jump splitting)', t => {
  const prevPath2D = globalThis.Path2D;
  t.after(() => { if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D; });
  class MockPath2D {
    constructor() { this.ops = []; }
    moveTo(x, y) { this.ops.push(['M', x, y]); }
    lineTo(x, y) { this.ops.push(['L', x, y]); }
    quadraticCurveTo(_cx, _cy, x, y) { this.ops.push(['L', x, y]); }
    arc(x, y, r) { this.ops.push(['A', x, y, r]); }
    closePath() { this.ops.push(['Z']); }
  }
  globalThis.Path2D = MockPath2D;

  const drawer = createSphereDrawer();
  const painter = createSpherePainter();
  assert.equal(typeof painter.drawSphereDiscRim, 'function');

  // Direct drawSphereDiscRim check
  const rimOps = [];
  const rimCtx = {
    save() {}, restore() {}, beginPath() {}, stroke() {},
    arc(x, y, r) { rimOps.push(['arc', x, y, r]); },
    moveTo(x, y) { rimOps.push(['M', x, y]); },
    lineTo(x, y) { rimOps.push(['L', x, y]); },
  };
  drawSphereDiscRim(rimCtx, 200, 200, 150, true, false);
  assert.equal(rimOps.filter((o) => o[0] === 'M').length, 0, 'no antipodal arrows when antipodalArrows=false');
  drawSphereDiscRim(rimCtx, 200, 200, 150, true, true);
  assert.equal(rimOps.filter((o) => o[0] === 'M').length, 2, 'two antipodal chevrons when antipodalArrows=true');

  // Lambert south-pole jump splitting: stroke paths must never jump > 0.65 * Rpx across the disc
  const W = 600, H = 600, Rpx = 282, cx = 300, cy = 300;
  const G4 = { chart: 'lambert', chartId: 4, W, H, cx, cy, Rpx, RpxBase: Rpx, zoom: 1, S: Rpx, scale: Rpx, originScale: 0.5 * Rpx, rVis: 1, zCut: -0.995, ox: 0, oy: 0 };
  const m532 = makeModel('532');
  const sc532 = sceneSphere(m532.st);
  // Add a synthetic mirror meridian passing right past the south pole (0, 0, -1)
  sc532.segs = [[
    [0.01, -0.05, -0.9987],
    [0.01, -0.02, -0.9997],
    [0.01, 0.02, -0.9997],
    [0.01, 0.05, -0.9987],
    [0.25, 0.25, -0.9354],
  ]];
  const strokedPaths = [];
  const noop = () => {};
  const ctx2d = {
    save: noop, restore: noop, beginPath: noop, clip: noop, fill: noop,
    rect: noop, arc: noop, moveTo: noop, lineTo: noop, closePath: noop,
    quadraticCurveTo: noop, setLineDash: noop, fillRect: noop, fillText: noop, roundRect: noop,
    measureText: () => ({ width: 20 }),
    stroke(p) { if (p && p.ops) strokedPaths.push(p.ops); },
  };
  const markStats = { n: {}, big: {}, dots: 0 };
  const commaStats = { round: 0, plain: 0, sizes: [], maxSpanFrac: 0 };
  drawer(ctx2d, G4, {
    scene: sc532,
    colors: ['#0072B2', '#D55E00', '#009E73'],
    collar: [],
    marks: true,
    names: null,
  }, { ground: '#172220', edge: '#0c1211', ink: '#e8e8ee', dark: true, isFluid: false, marksOff: false, commaStats, markStats });
  assert.ok(strokedPaths.length > 0, 'lambert stroked mirror paths');
  for (const ops of strokedPaths) {
    let px = 0, py = 0, hasCur = false;
    for (const op of ops) {
      if (op[0] === 'M') { px = op[1]; py = op[2]; hasCur = true; }
      else if (op[0] === 'L') {
        if (hasCur) {
          const d = Math.hypot(op[1] - px, op[2] - py);
          assert.ok(d <= 0.65 * Rpx + 1e-6, `lambert stroke chord ${d.toFixed(1)} exceeded 0.65*Rpx=${(0.65 * Rpx).toFixed(1)}`);
        }
        px = op[1]; py = op[2]; hasCur = true;
      }
    }
  }

  // Projective disc (chartId=3) draws front-hemisphere marks and paired antipodal rim chevrons even in fluid mode
  const G3 = { chart: 'projdisc', chartId: 3, W, H, cx, cy, Rpx, RpxBase: Rpx, zoom: 1, S: Rpx, scale: Rpx, originScale: 0.5 * Rpx, rVis: 1, zCut: 0, ox: 0, oy: 0 };
  const mStar532 = makeModel('*532');
  const scStar = sceneSphere(mStar532.st);
  const p3Ops = [];
  const ctx3 = {
    save: noop, restore: noop, beginPath: noop, clip: noop, fill: noop,
    rect: noop, closePath: noop, quadraticCurveTo: noop, setLineDash: noop,
    fillRect: noop, fillText: noop, roundRect: noop, measureText: () => ({ width: 20 }),
    arc(x, y, r) { p3Ops.push(['arc', x, y, r]); },
    moveTo(x, y) { p3Ops.push(['M', x, y]); },
    lineTo(x, y) { p3Ops.push(['L', x, y]); },
    stroke() { p3Ops.push(['stroke']); },
  };
  drawer(ctx3, G3, {
    scene: scStar,
    colors: ['#0072B2', '#D55E00', '#009E73'],
    collar: [],
    marks: true,
    names: null,
  }, { ground: '#172220', edge: '#0c1211', ink: '#e8e8ee', dark: true, isFluid: true, marksOff: false, commaStats, markStats: { n: {}, big: {}, dots: 0 } });
  assert.ok(p3Ops.some((o) => o[0] === 'L' && Math.abs(o[1] - (cx + 3.0)) < 1e-6 && Math.abs(o[2] - (cy - Rpx)) < 1e-6), 'projdisc fluid draws top antipodal chevron');
  assert.ok(p3Ops.some((o) => o[0] === 'L' && Math.abs(o[1] - (cx - 3.0)) < 1e-6 && Math.abs(o[2] - (cy + Rpx)) < 1e-6), 'projdisc fluid draws bottom antipodal chevron');
});

test('clocks-shutter-gl FRAG shader implements uMode == 3 (projdisc antipodal wrap) and uMode == 4 (lambert)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/clocks-shutter-gl.js', import.meta.url), 'utf8');
  assert.ok(src.includes('uMode == 3') && src.includes('w.z < 0.0 ? -w : w'), 'projdisc antipodal wrap in shader');
  assert.ok(src.includes('uMode == 4') && src.includes('w.z >= -0.995') && src.includes('2.0 * (1.0 + w.z)'), 'lambert equal-area shutter in shader');
});

test('moving Clocks send each small dot only once with its radius and fading colour', async () => {
  const { drawClockMesh, createClockMesh } = await import('../src/clocks-mesh-gl.js');
  const gl = graphics();
  const writes = [], draws = [];
  gl.bufferData = (_, bytes) => writes.push(bytes.slice());
  gl.drawArraysInstanced = (_, first, n, count) => draws.push([first, n, count]);
  const { width, height } = pick('pixel-10')[0].viewport;
  const pr = { W: width, H: height, dark: false };
  // Pixel 10 episode 11063 has about 500 dots, and compact triangles
  // can have three times that many. Compare their original strip exactly.
  const mesh = createClockMesh();
  for (const count of [498, 1530, CLOCK_DOT_BATCH]) {
    const dots = [];
    for (let i = 0; i < count; i++) dots.push(i % width, i % height, 0.6 + i % 14 / 10, (i % 6 + 1) / 6);
    const layout = { items: [[]], flats: [[]], slid: [[]], dotList: [dots], drawn: 0 };
    for (const part of [0, 0.467, 1]) {
      const cls = [{ part, ink: [0.25, 0.6, 1], span: [] }];
      const first = writes.length;
      assert.ok(drawClockMesh(gl, {}, width, height, false, pr, layout, cls, [0, 0, 0]));
      assert.deepEqual(draws.at(-1), [0, 18, count]);
      assert.ok(writes.slice(first).reduce((s, b) => s + b.byteLength, 0) <= 28 * count + 144);
      const disk = writes.find(b => b.length === 2 * 18);
      const dotsGPU = writes.at(-1);
      const t = new Float32Array(dotsGPU.buffer);
      const old = mesh.build(layout, cls, false), p = new Float32Array(old.buffer);
      for (let i = 0; i < count; i++) {
        const s = 7 * i;
        for (let j = 0; j < 18; j++) {
          // The previous single strip had two degenerate vertices between dots.
          const at = 3 * (20 * i + j), x = disk[2 * j], y = disk[2 * j + 1];
          assert.ok(Math.abs(t[s] * x + t[s+1] * y + t[s+2] - p[at]) < 0.0001);
          assert.ok(Math.abs(t[s+3] * x + t[s+4] * y + t[s+5] - p[at+1]) < 0.0001);
          assert.equal(dotsGPU[s+6], old[at+2]);
        }
      }
    }
  }
  assert.equal(writes.filter(b => b.length === 36).length, 1, 'the disk is shared by every frame');
});
