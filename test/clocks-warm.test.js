import test from 'node:test';
import assert from 'node:assert/strict';
import { createClocksView } from '../src/clocks-view.js';
import { globeExposure } from '../src/clocks-shutter-gl.js';
import { clockMesh, warmClockMesh, CLOCK_DOT_BATCH } from '../src/clocks-mesh-gl.js';
import { shaderCompile } from '../src/shader-compile.js';
import { createSphereDrawer, drawSphereDiscRim } from '../src/sphere-draw.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { CHARTS, chartGeom, project, unproject } from '../src/chart.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { sceneSphere } from '../src/sphere.js';
import { pick } from '../tools/lib/devices.mjs';
import { softEnd } from '../src/exposure.js';
import { pageSrc } from './support/page-src.js';
import { made } from './support/made.js';
import { uniformNamesOf } from './_gl-mock.js';

/** The painter of a hyperbolic surface at every pixel (clocks-fold-gl.js) is not built by these cards: what they are asked for is the older one's work. */
const folds = (p) => !!p?.of?.some((src) => src.includes('uSeeds'));
function graphics() {
  const canvas = Object.assign(new EventTarget(), { setAttribute() {}, remove() {}, getContext: () => gl });
  const calls = { links: 0, sizes: [], draws: 0, uploads: 0 };
  const uniforms = {}, namesOf = (p) => (p.of || []).flatMap(uniformNamesOf);
  let dst;
  const gl = {
    canvas, calls, uniforms, FRAMEBUFFER_COMPLETE: 1, FRAMEBUFFER: 2, DRAW_FRAMEBUFFER: 3, ACTIVE_UNIFORMS: 4,
    createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}),
    createTexture: () => ({}), createVertexArray: () => ({}), createRenderbuffer: () => ({}), createFramebuffer: () => ({}),
    shaderSource(sh, src) { sh.src = src; }, compileShader() {}, attachShader(p, sh) { (p.of ||= []).push(sh.src); }, bindAttribLocation() {}, deleteShader() {}, deleteProgram() {},
    linkProgram(p) { if (!folds(p)) calls.links++; }, getProgramParameter: (p, what) => (what === 4 ? namesOf(p).length : !folds(p)), getUniformLocation: (_p, name) => name,
    getActiveUniform: (p, i) => ({ name: namesOf(p)[i] }), getAttribLocation: () => 0, deleteTexture() {}, deleteFramebuffer() {},
    bindBuffer() {}, bufferData() {}, bindVertexArray() {}, enableVertexAttribArray() {}, vertexAttribPointer() {},
    vertexAttribDivisor() {}, bindRenderbuffer() {}, bindFramebuffer(_, target) { dst = target; }, framebufferRenderbuffer() {},
    checkFramebufferStatus: () => 1, framebufferTexture2D() {}, bindTexture() {}, texParameteri() {},
    texImage2D() { calls.uploads++; }, renderbufferStorageMultisample(_, samples, format, w, h) { calls.sizes.push([samples, w, h]); },
    useProgram() {},
    uniform1i(k, v) { if (k) uniforms[k] = v; },
    uniform1f(k, v) { if (k) uniforms[k] = v; },
    uniform2f(k, a, b) { if (k) uniforms[k] = [a, b]; },
    uniform3f(k, a, b, c) { if (k) uniforms[k] = [a, b, c]; },
    uniform4f(k, ...v) { if (k) uniforms[k] = v; },
    viewport() {}, activeTexture() {},
    pixelStorei() {}, enable() {}, disable() {}, clearColor() {}, clear() {}, blendFunc() {}, blendFuncSeparate() {}, invalidateFramebuffer() {},
    blitFramebuffer() { assert.ok(dst); }, drawArraysInstanced() { assert.ok(dst); calls.draws++; }, drawArrays() { calls.draws++; },
  };
  return gl;
}

/** (is the Pattern in sight, and not only drawn for the Surface that wears it? For the page's word of it) */
let isInSight = true;
/** The view with a surface up. Its painters are made (src/programs-ahead.js) and nothing is counted yet; `bare`: they are not, and the page's own timers run. */
async function setup(t, sig, chart, profile = 'ipad-safari', assignment = null, bare = false) {
  const { viewport, dpr } = pick(profile)[0];
  // The phone's pattern pane is square. Even its full available width is under 1 MP.
  const W = viewport.width, H = profile === 'pixel-9' ? W : viewport.height;
  const width = W * Math.min(dpr, 2), height = H * Math.min(dpr, 2);
  const m = makeModel(sig), base = baseFluidDomain(m), gl = graphics(), sphere = graphics();
  const lenses = [], pending = new Set(), ready = t.mock.fn(() => true), empty = { links: 0, sizes: [], draws: 0, uploads: 0 };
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
  const canvas = { getContext: () => ctx, parentElement: { insertBefore: c => { if (!/clocks-fold/.test(c.className)) lenses.push(c); } } };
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
  const run = () => { for (const cb of [...pending]) { pending.delete(cb); cb(); } };
  const chain = { getGL: () => gl, peekGL: () => gl, isReady: ready, prepareMeshTarget };
  const G = chartGeom(chart, W, H);
  const rawSg = sphereChartGeom(chart, W, H);
  const sg = rawSg.chartId === 0 && (chart === 'projdisc' || chart === 'lambert')
    ? { ...rawSg, chart, chartId: chart === 'projdisc' ? 3 : 4, originScale: rawSg.Rpx * 0.5, rVis: 1, zCut: chart === 'projdisc' ? 0 : -0.995 }
    : rawSg;
  const disc = {
    kind: m.kind, canvas: { width, height }, chart, euclidChart: chart, sphereChart: chart, getChainGL: () => chain,
    rect: () => ({ width: W, height: H }), moving: () => false, holding: () => false,
    hypGeom: () => G, sphereGeom: () => sg,
    toScreen: p => m.kind === 'H' ? project(G, p) : [W/2 + 100*p[0], H/2 - 100*p[1]],
    toPoint: (x, y) => m.kind === 'H' ? unproject(G, x, y) : null,
  };
  if (assignment) {
    tcSet({ ...tcParse(assignment), sig: tcSigOf(m) });
    t.after(() => tcClear());
  }
  const view = createClocksView({
    canvas, getModel: () => m, getBase: () => base, getPlan: assignment ? tcPlanOn : () => null, getDisc: () => disc, isPaneSeen: () => isInSight,
    rawToPiece: () => picToDomMatrix(m, base).M,
    foldedToPiece: () => picToDomMatrix(m, base).M,
  });
  view.setOn(true);
  if (!bare) {
    view.prepareAhead(false);
    await shaderCompile.whenIdle();
    for (const card of [gl, sphere]) Object.assign(card.calls, { ...empty, sizes: [] });
    t.mock.method(globalThis, 'setTimeout', fn => { pending.add(fn); return fn; });
    t.mock.method(globalThis, 'clearTimeout', fn => pending.delete(fn));
  }
  const sync = opts => view.sync({ kind: m.kind, chart, sphereChart: chart, marks: false, rest: true, ...opts });
  return { gl, sphere, ctx, lenses, disc, sg, ready, prepareMeshTarget, view, sync, run, width, height };
}

test('∗2223 warms the combined dot batch across time and colour classes', async t => {
  const { gl, sync, run, view } = await setup(t, '*2223', 'disc', 'laptop', 'g1_p4.1032.0213.2310_t2.1.1.1');
  sync({ marks: true, orders: [2, 2, 2, 3] });
  const sharp = view.state();
  assert.ok(sharp.index > 1 && sharp.dots >= CLOCK_DOT_BATCH, JSON.stringify([sharp.index, sharp.dots]));
  run(); run();
  assert.equal(gl.calls.draws, 2);
  assert.deepEqual(view.state(), sharp);
});

for (const chart of [...CHARTS, 'plane']) {
  test(`Clocks ${chart} prepares the first drag offscreen without changing the sharp frame`, async t => {
    const { gl, lenses, prepareMeshTarget, view, sync, run, width, height } = await setup(t, chart === 'plane' ? '*442' : '222x', chart);
    sync();
    const sharp = view.state();
    assert.equal(prepareMeshTarget.mock.callCount(), 0);
    run();
    assert.deepEqual(prepareMeshTarget.mock.calls[0].arguments, [width, height, null]);
    assert.equal(gl.calls.links, 0);
    run();
    const batches = sharp.dots >= CLOCK_DOT_BATCH ? 2 : 1;
    assert.deepEqual(gl.calls, { links: 0, sizes: [[4, width, height]], draws: batches, uploads: 0 });
    assert.deepEqual(view.state(), sharp);
    assert.ok(view.paintMesh(gl, {}, width, height));
    assert.deepEqual(gl.calls, { links: 0, sizes: [[4, width, height]], draws: 2 * batches, uploads: 0 });
    assert.equal(lenses.length, 0, 'the plane and disc share the pane context');
  });
}

for (const chart of CHARTS) {
  test(`Clocks ${chart} also prepares the shutter beneath labels`, async t => {
    const { gl, sync, run, view } = await setup(t, '222x', chart);
    sync({ names: ['A'], marks: true, orders: [2, 12] }); run(); run();
    assert.equal(gl.calls.draws, 0);
    sync({ names: ['A'], marks: true, orders: [2, 2, 2, 3] }); run(); run();
    assert.equal(gl.calls.draws, view.state().dots >= CLOCK_DOT_BATCH ? 2 : 1);
    sync({ names: ['A'] }); run(); run();
    assert.equal(gl.calls.draws, view.state().dots >= CLOCK_DOT_BATCH ? 2 : 1);
  });
}

// His note of Fri 11 Dec 2026, 11:24, from the iPad: "I rotated and there was some jitteriness in the beginning". The
// first laying of the moving picture took 10 to 15 ms more than the next ones: it is made in an idle turn, unseen.
for (const [sig, chart] of [...CHARTS.map((c) => ['222x', c]), ['*442', 'plane'], ['532', 'globe'], ['532', 'stereo'], ['332', 'peirce']]) {
  test(`Clocks ${sig} ${chart} rehearses its moving picture once, in a third idle turn, and nothing of what stands changes`, async t => {
    const { gl, sphere, disc, view, sync, run } = await setup(t, sig, chart), on = ['globe', 'stereo', 'peirce'].includes(chart) ? sphere : gl;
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

// Play pressed as a page came to rest on the ring of 22i began with six pictures from the canvas, at 0.55 of their size on a
// laptop: the chip's painter was asked for in a turn 48 ms after the picture at rest, and the press had called that turn off.
for (const [sig, chart] of [...CHARTS.map((c) => ['222x', c]), ['*442', 'plane'], ['532', 'globe'], ['332', 'peirce']]) {
  test(`Clocks ${sig} ${chart}: the first picture at rest has the moving one's painter made`, async t => {
    const { gl, sphere, view, sync } = await setup(t, sig, chart, 'ipad-safari', null, true);
    sync(); sync({ rest: false });
    await shaderCompile.whenIdle();
    assert.ok(sig === '222x' || sig === '*442' ? clockMesh(gl) : sphere.calls.links);
    view.setOn(false);
  });
}

// Chrome on Android keeps eight WebGL contexts, and for a ninth takes away the one drawn with longest ago. The painters of the Clocks have
// one each: made a press ahead, on one geometry after another, they had cost the Jets theirs, and those stood dead until a reload (24 Dec 2026).
for (const [sig, chart] of [['222x', 'disc'], ['*442', 'plane'], ['532', 'globe']]) {
  test(`Clocks ${sig}: what one press can ask of them is made before it, and on Android nothing with a context of its own`, async t => {
    const { gl, view } = await setup(t, sig, chart, 'pixel-9', null, true), opened = t.mock.method(document, 'createElement');
    t.after(() => { delete navigator.userAgent; });
    const ahead = async (browser) => { Object.defineProperty(navigator, 'userAgent', { value: browser, configurable: true }); view.prepareAhead(true); await shaderCompile.whenIdle(); return opened.mock.callCount(); };
    view.setOn(false);
    assert.equal(await ahead('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile'), 0);
    if (sig !== '532') assert.ok(clockMesh(gl), 'the pane\'s own is there');
    assert.equal(await ahead('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0.0.0'), 1);
  });
}

// (and only for a hand on the Pattern: 48 ms after a press of the Surface's tab the ball's shutter had its canvas sized, a question to a card that was at the first pictures of the figure. It stood for 38 ms on his laptop, Wed 30 Dec 2026)
for (const [sig, chart] of [['222x', 'disc'], ['*442', 'plane'], ['532', 'globe']]) {
  test(`Clocks ${sig} ${chart}: nothing is made ready while the Pattern is out of sight, and all of it with the first picture that is seen`, async t => {
    const { gl, sphere, prepareMeshTarget, view, sync, run } = await setup(t, sig, chart), on = sig === '532' ? sphere : gl;
    t.after(() => { isInSight = true; });
    const before = on.calls.draws, sizes = () => prepareMeshTarget.mock.callCount() + sphere.calls.sizes.length;
    isInSight = false;
    sync(); run(); run(); run();
    assert.deepEqual([sizes(), on.calls.draws], [0, before]);
    // (nor where it goes out of sight in between)
    isInSight = true; sync(); isInSight = false; run(); run(); run();
    assert.deepEqual([sizes(), on.calls.draws], [0, before]);
    isInSight = true; sync(); run(); run(); run();
    assert.ok(sizes() > 0 && on.calls.draws > before);
    view.setOn(false);
  });
}

test('Clocks cancels idle work for an overlay, new gesture, resize or print change', async t => {
  const { gl, disc, prepareMeshTarget, sync, view, run } = await setup(t, '*442', 'plane');
  for (const opts of [{ marks: true }, { preview: {} }, { names: ['x'] }, { over: true }, { rest: false },
    { sel: { cuts: new Set([1]) } }, { scene: { funnels: [{}] } }, { motion: {} }, { chart: 'proj' }]) {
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

test('the sphere shutter stays hidden while warming and reuses its context and targets at the first turn', async t => {
  const { gl, sphere, lenses, view, sync, run, width, height } = await setup(t, '532', 'globe');
  sync(); run(); run();
  assert.equal(gl.calls.links, 0);
  assert.deepEqual(lenses, [sphere.canvas]);
  assert.equal(sphere.canvas.hidden, true);
  assert.equal(view.state().baked, false);
  // (two pictures of its size: the one the mesh is laid in, and the same as light, which the exposure reads)
  assert.deepEqual(sphere.calls, { links: 0, sizes: [[4, width, height]], draws: 1, uploads: 2 });
  sync({ rest: false, motion: { kind: 'S', open: 1/60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 1 } } });
  assert.equal(view.state().shutter, 'own');
  assert.equal(sphere.canvas.hidden, false);
  assert.deepEqual(sphere.calls, { links: 0, sizes: [[4, width, height]], draws: 4, uploads: 2 });
  assert.equal(lenses.length, 1);
});

test('the sphere shutter\'s context taken away and given back: the turning sphere is sharp meanwhile, and exposed again after', async t => {
  const { sphere, view, sync, run } = await setup(t, '532', 'globe');
  const turned = () => { sync({ rest: false, motion: { kind: 'S', open: 1/60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 1 } } }); return [view.state().shutter, sphere.canvas.hidden]; };
  const later = async () => { for (let i = 0; i < 40; i++) { run(); await new Promise(setImmediate); } };
  sync(); run(); run();
  assert.deepEqual(turned(), ['own', false]);
  sphere.isContextLost = () => true; sphere.canvas.dispatchEvent(new Event('webglcontextlost'));
  turned(); await later();
  assert.deepEqual(turned(), ['', true]);
  sphere.isContextLost = () => false; sphere.canvas.dispatchEvent(new Event('webglcontextrestored'));
  const targets = t.mock.method(sphere, 'createFramebuffer');
  turned(); await later();
  assert.deepEqual(turned(), ['own', false]);
  assert.ok(targets.mock.callCount() > 0, 'into targets of the new context');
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

test('short and long generator turns expose the same overlay and reuse the intermediate target', async t => {
  const { sphere, view, sync, run, width, height, sg } = await setup(t, '*532', 'globe', 'ipad-chrome');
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
  assert.equal(calls.uploads, 4, 'mesh target, the picture as light, overlay and short exposure target');
  assert.equal(calls.draws, 6, 'warm mesh, mesh, overlay, the picture as light and both shutter passes');
  turn(7.2);
  assert.equal(calls.uploads, 5, 'only the overlay is uploaded again');
  assert.equal(calls.draws, 11);
  turn(1);
  assert.equal(view.shutterPasses(), 1);
  assert.equal(sphere.uniforms.uPass, 0);
  assert.equal(view.exposedMarks(), true);
  assert.equal(calls.draws, 15);
  assert.equal(ctx.clearRect.mock.callCount(), 3, 'no second sharp copy on any frame');
});

for (const [sig, chart, size] of [['532', 'globe', 'pixel-9'], ['2*', 'globe', 'pixel-9'], ['532', 'stereo', 'pixel-9'], ['332', 'peirce', 'pixel-9']]) {
  test(`${sig} ${chart} on ${size} uses no extra canvas without GL and skips the mesh on the fallback path`, async t => {
    const { sphere, lenses, ready, sync, view } = await setup(t, sig, chart, size, null, true);
    const rests = () => new Promise((done) => { setTimeout(done, 150); });
    ready.mock.mockImplementation(() => false);
    sync(); await rests();
    assert.equal(lenses.length, 0);
    ready.mock.mockImplementation(() => true);
    sync(); await rests();
    assert.equal(lenses.length, 1);
    // (and on a sheet of the ball the program for a turn of it there: test/sheet-turn.test.js)
    const programs = chart === 'peirce' ? 2 : 1;
    assert.equal(sphere.calls.links, programs);
    assert.deepEqual(sphere.calls.sizes, []);
    // (the pane is told that the shutter is there, draws once more, and what the first turn needs is made in the rest after it)
    const were = { ...sphere.calls };
    sync(); await rests();
    assert.deepEqual([sphere.calls.links, sphere.calls.sizes, sphere.calls.uploads - were.uploads], [programs, [], chart === 'globe' ? 2 : 1], 'the picture as light, and on the globe the short exposures');
    view.setOn(false);
  });
}

for (const [sig, chart, motion, expectSplit] of [
  ['2*', 'globe', { kind: 'S', open: 1/60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 1 } }, false],
  ['532', 'stereo', { kind: 'S', open: 1/60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 1 } }, true],
  ['332', 'peirce', { kind: 'S', open: 1/60, peirceVel: [1, 0] }, false],
]) {
  test(`${sig} ${chart} at >= 1 MP warms and uses the sphere mesh`, async t => {
    const { gl, sphere, lenses, view, sync, run, width, height } = await setup(t, sig, chart);
    sync(); run(); run();
    assert.equal(gl.calls.links, 0);
    assert.deepEqual(lenses, [sphere.canvas]);
    assert.equal(sphere.canvas.hidden, true);
    assert.deepEqual(sphere.calls, { links: 0, sizes: [[4, width, height]], draws: 1, uploads: 2 });
    sync({ rest: false, motion });
    assert.equal(view.state().shutter, 'own');
    assert.equal(sphere.canvas.hidden, false);
    assert.deepEqual(sphere.calls, { links: 0, sizes: [[4, width, height]], draws: expectSplit ? 5 : 4, uploads: expectSplit ? 3 : 2 });
  });
}

test('mesh preparation resizes once and forgets stale resources after context loss', async () => {
  const gl = graphics(), [a, b] = pick('ipad-safari,ipad-frame').map(d => d.viewport);
  assert.equal(warmClockMesh(gl, {}, a.width, a.height), false, 'never in the turn that asks for it first');
  assert.equal(gl.calls.links, 0);
  assert.ok(await made(() => clockMesh(gl)));
  gl.calls.sizes.length = 0;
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
  assert.ok(await made(() => clockMesh(gl)));
  gl.calls.sizes.length = 2;
  assert.ok(warmClockMesh(gl, {}, b.width, b.height));
  assert.equal(gl.calls.links, 2);
  assert.equal(gl.calls.sizes.length, 3);
});

for (const [sig, chart, wantMode, wantMoreTaps] of [
  ['*532', 'projdisc', 3, true],
  ['532', 'lambert', 4, false],
]) {
  test(`${sig} ${chart} Clocks clips 2D disc, leaves its rim to the pane, and runs sphereShutter with uMode=${wantMode}`, async t => {
    const { sphere, ctx, view, sync, run, sg } = await setup(t, sig, chart);
    sync();
    assert.ok(ctx.ops.some((op) => op[0] === 'clip'), `${chart} 2D draw clips to disc`);
    // (the rim and its arrows are the pane's, at rest and in a turn: test/generator-marks-blur.test.js. Here they were on the
    // canvas of the rest alone, and went out as the ball turned)
    const arc = ctx.ops[ctx.ops.findIndex((op) => op[0] === 'clip') - 1];
    assert.deepEqual(arc.slice(0, 4), ['arc', sg.cx, sg.cy, sg.Rpx], `${chart} is cut at its disc`);
    assert.deepEqual(ctx.ops.slice(ctx.ops.findIndex((op) => op[0] === 'restore')), [['restore']], `${chart}: no rim is stroked round it`);

    run(); run();
    sync({ rest: false, motion: { kind: 'S', open: 1 / 60, omega: { wx: 1, wy: 0, wz: 0, radPerSec: 2.5 } } });
    assert.equal(view.state().shutter, 'own');
    assert.equal(sphere.uniforms.uMode, wantMode);
    assert.deepEqual(sphere.uniforms.uGeom, [sg.cx, sg.cy, sg.Rpx]);
    const travel = (2.5 / 60) * sg.Rpx * 0.5;
    const ramp = Math.min(1, (travel - 1.5) / 1.5);
    const wantTaps = Math.max(6, Math.min(96, Math.ceil(((wantMoreTaps ? 2 * travel : travel) * ramp) / 0.75)));
    const split = wantTaps >= 16 ? globeExposure(wantTaps, 0) : null;
    assert.equal(sphere.uniforms.uPass, split ? 2 : 0);
    assert.equal(sphere.uniforms.uTaps, split ? split.groups : wantTaps);
  });
}

// The Clocks on the sphere have a shutter of their own (clocks-shutter-gl.js), and the rule of a fast frame's
// exposure is one rule for every shutter (src/exposure.js). His note, Sat 12 Dec 2026, of a globe at Play x16 on the
// iPad and the laptop: "I'm seeing ghosting there, but the ghosting detector isn't logging them"; the day before:
// "even if I use the animation at 16x, or flip (ipad, m5), I see a lot of ghosting. For instance, in the Clocks
// animation". The Clocks' frames on the globe read as an even step's (11.6 jnd against the ideal's 11.1; a tent of
// two steps 2.1: tools/perf/motion-naturalness.mjs, view clocks16).
for (const [sig, chart, mode] of [['532', 'globe', 0], ['*532', 'globe', 0], ['532', 'stereo', 1], ['*532', 'projdisc', 3], ['532', 'lambert', 4], ['332', 'peirce', 2]]) {
  test(`${sig} ${chart}: the Clocks' own shutter gives a fast frame its soft end, as the rule says and never after rest`, async t => {
    const { sphere, view, sync, run, sg, disc } = await setup(t, sig, chart);
    let clock = 5000;
    t.mock.method(globalThis.performance, 'now', () => clock);
    sync(); run(); run();
    const frameT = 1 / 60, size = disc.rect(), span = Math.min(size.width, size.height);
    // a frame whose picture goes `px` CSS px in its step (the shutter's own reading of the way: clocks-view.js)
    const scale = mode === 0 ? sg.Rpx : (mode === 3 || mode === 4) ? 0.5 * sg.Rpx : sg.S;
    const motionOf = (px) => {
      const base = { kind: 'S', open: 2 * frameT, step: frameT, frameT };
      if (mode === 2) return { ...base, peirceVel: [px / (frameT * sg.S), 0] };
      const w = px / (frameT * scale);
      return { ...base, omega: { wx: w, wy: 0, wz: 0, radPerSec: w } };
    };
    const most = (px) => (mode === 1 ? px * 0.5 * (1 + (sg.rVis || 1) ** 2) : mode === 3 ? 2 * px : px);
    const frame = (px, extra = {}, wait = 1) => {
      clock += 1000 * frameT * wait;
      sync({ rest: false, motion: { ...motionOf(px), ...extra } });
      assert.equal(view.state().shutter, 'own', `${px} px a frame goes through the shutter`);
      assert.equal(sphere.uniforms.uMode, mode);
      return {
        soft: sphere.uniforms.uSoft, taps: sphere.uniforms.uTaps, pass: sphere.uniforms.uPass, moments: view.shuttered(),
        steps: view.shutterSteps(), wide: mode === 2 ? Math.hypot(...sphere.uniforms.uSlide) : sphere.uniforms.uAngle * scale,
      };
    };
    const rest = () => { clock += 1000 * frameT; sync(); assert.equal(view.shutterSteps(), 0, 'a picture at rest says no exposure'); };
    const expect = (label, fr, px, soft) => {
      assert.ok(Math.abs(fr.soft - soft) < 1e-9, `${label}: a soft end of ${soft} of a step (${fr.soft})`);
      assert.ok(Math.abs(fr.steps - (1 + soft)) < 1e-9, `${label}: the view says an exposure of ${1 + soft} steps (${fr.steps})`);
      // a slide is given as the step's own in 1-pass (and scaled by (1 + soft) in 2-pass); a turn as the whole exposure's
      const wide = mode === 2 && !fr.pass ? px : px * (1 + soft);
      assert.ok(Math.abs(fr.wide - wide) < 1e-6 * wide, `${label}: the shutter is given ${wide} px of way (${fr.wide} px)`);
      // the moments lie over the whole length, no thinner than over the step alone
      const asked = Math.max(6, Math.min(96, Math.ceil(most(px) * (1 + soft) / 0.75)));
      // (a long exposure on every spherical chart is collected from short ones: the stairs under the exposure's shape)
      const split = asked >= 16 ? globeExposure(asked, soft) : null;
      assert.equal(fr.pass, split ? 2 : 0, `${label}: ${split ? 'short exposures, collected' : 'one pass'}`);
      assert.equal(fr.taps, split ? split.groups : asked, `${label}: taps for ${1 + soft} steps`);
      assert.equal(fr.moments, split ? split.groups * split.inner : asked, `${label}: the moments the view tells the meter`);
      assert.ok(fr.moments >= asked);
    };

    // Play x16 on that screen: the first moving frame is the even step, the frames after it have the rule's soft end
    const fast = span / 17.7, whole = softEnd(fast, 2, fast, span);
    assert.equal(whole, 1, `Play x16 (${fast.toFixed(1)} px a frame on a picture of ${span}) asks a whole step`);
    rest();
    expect('the first frame of a fast turn', frame(fast), fast, 0);
    expect('the frame after', frame(fast), fast, 1);
    expect('and the next', frame(fast), fast, 1);
    // a little under Play x4 it is the even step however long it runs (at x4 itself, a 70.8th of the picture a
    // frame, a sixtieth of a step), and half way to the whole of it, half a step
    const slow = span / 80, mid = span / 48;
    assert.ok(softEnd(span / 70.8, 2, span / 70.8, span) < 0.02);
    rest();
    frame(slow); expect('under Play x4', frame(slow), slow, 0);
    rest();
    frame(mid);
    const half = softEnd(mid, 2, mid, span);
    assert.ok(Math.abs(half - 0.5) < 1e-9, `half way: ${half}`);
    expect('between x4 and x8', frame(mid), mid, half);
    // no further back than the picture came, no longer than the shutter's frames less one, none after rest or a wait
    rest();
    frame(fast / 4); expect('a step four times the one before', frame(fast), fast, 0.25);
    rest();
    frame(fast); expect('before rest', frame(fast), fast, 1);
    rest();
    expect('the first frame after rest', frame(fast), fast, 0);
    expect('the one after that', frame(fast), fast, 1);
    expect('the first frame after a wait of five frames', frame(fast, {}, 5), fast, 0);
    rest();
    frame(fast, { open: frameT }); expect('a shutter of one frame', frame(fast, { open: frameT }), fast, 0);
    rest();
    frame(fast, { shutter: 1.5 }); expect('a shutter of a frame and a half', frame(fast, { shutter: 1.5 }), fast, 0.5);
    rest();
    frame(fast, { shutter: 1 }); expect('the motion\'s own word, one frame', frame(fast, { shutter: 1 }), fast, 0);
  });
}

test('clocks-shutter-gl weighs every moment of every chart by the exposure\'s shape, over the step and its soft end', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/clocks-shutter-gl.js', import.meta.url), 'utf8');
  const fs = src.slice(src.indexOf('const FRAG'), src.indexOf('export const SHEET_FRAG'));   // (the one for a ball turned on a sheet is worked out whole, test/sheet-turn.test.js)
  assert.ok(fs.includes('uniform float uSoft;'));
  assert.ok(fs.includes('float shutW(float u) { return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0; }'), 'the light rises over uSoft, holds to 1, falls to 1 + uSoft');
  // the slide (Peirce's square): moments at the middles of uTaps parts of (1 + uSoft) steps
  assert.ok(fs.includes('float u = (1.0 + uSoft) * (float(j) + 0.5) / taps, wt = shutW(u);'));
  assert.ok(fs.includes('vec2 at = uGrown == 0.0 ? s + u * uSlide : '), 'by the slide, or with a zoom beside it by both');
  assert.ok(fs.includes('acc += wt * read(at / uSize);'));
  // (a zoom's short exposures are kept at half the screen's points: where a place goes no farther than six pixels it takes its moments of the picture itself)
  assert.ok(fs.includes('vec4 read(vec2 uv) { return light(uPass == 2 && !gathers ? texture2D(uSharp, uv) : texture2D(uTex, uv)); }'));
  assert.ok(fs.includes('void gather(float way) { gathers = uPass == 2 && (uGrown == 0.0 || way > 6.0); }'));
  assert.equal(fs.split(/\n\s*gather\(/).length - 1, 2, 'the slide\'s charts and the balls\' each say how far the place goes');
  assert.ok(src.includes('gl.uniform1i(at.uSharp, split && looks ? 1 : 0);') && src.includes('looks = zoomed || o.sheet;') && /if \(looks\) \{ gl\.activeTexture\(gl\.TEXTURE1\); gl\.bindTexture\(gl\.TEXTURE_2D, lit \? lit\.tex : tex\);/.test(src), 'and it has that picture at hand');
  // the turn: the angle the pass is given is its whole exposure's, the step and its soft end, and each moment is
  // weighed by its place in it
  assert.ok(fs.includes('float dA = uAngle / taps;') && fs.includes('float du = (1.0 + uSoft) / taps;'));
  assert.ok(fs.includes('float wt = shutW((float(j) + 0.5) * du);'));
  assert.ok(src.includes('const soft = o.soft > 0 ? Math.min(1, o.soft) : 0, reach = (o.angle || 0) * (1 + soft), zoomed = Math.abs(o.grown) > 1e-4 ? o.grown : 0, grown = zoomed * (1 + soft);'));
  assert.ok(src.includes('gl.uniform1f(at.uSoft, soft);\n    gl.uniform1f(at.uAngle, reach);'), 'the pass that draws the picture: the whole exposure, shaped');
  // a long exposure on the globe: short even exposures, each a stair under the shape, collected by their visible part
  assert.ok(src.includes('gl.uniform1f(at.uSoft, 0);\n      gl.uniform1f(at.uAngle, reach / split.groups);'), 'a short exposure is even, one part of the whole length');
  assert.ok(fs.includes('float weight = wt * (gathers ? sampleLight.a : 1.0);') && fs.includes('acc += weight * sampleLight;') && fs.includes('n += weight;'));
  // every sample of every chart is weighed, and the average is over the light that was there
  assert.equal(fs.split('acc += wt * read(').length - 1, 2, 'the slide, and the ground that a zoom brings in past the rim');
  assert.equal(fs.split('acc += wt * ended(read(').length - 1, 1, 'the projective disc');
  assert.equal(fs.split('acc += weight * sampleLight;').length - 1, 2, 'the stereographic chart and the conformal ring');
  assert.equal(fs.split('acc += weight * ended(sampleLight, o, far);').length - 1, 2, 'and the globe and Lambert\'s disc, whose edge a line that he drew may stand over');
  assert.equal(fs.split('n += wt;').length - 1, 3);
  assert.equal(fs.split('n += weight;').length - 1, 4);
  assert.ok(!/acc \+= (?:light|read)\(/.test(fs) && !/n \+= 1\.0;/.test(fs), 'no sample is left that counts alike whatever the shape');
  // the page tells its meter the exposure's length and the moments in one step of it (test/pane-report.test.js has the numbers)
  const page = pageSrc();
  assert.ok(page.includes('disc.blurInfo = () => blurInfoUnder(view, paneBlur.call(disc), panePath.call(disc));'));
  // (Draw, whose shutter is of the same make, is laid round the pane by the same function, and tells the meter the same of its own passes)
  for (const view of ['clocksView', 'drawView']) assert.match(page, new RegExp(`\\nlayRound\\(disc, ${view}[,)]`), view);
});

test('a soft exposure on the globe is collected from up to twelve short ones, as many moments as were asked or more', () => {
  for (const soft of [0.02, 0.25, 0.5, 0.75, 1]) {
    for (let taps = 16; taps <= 96; taps++) {
      const { groups, inner } = globeExposure(taps, soft), moments = groups * inner;
      assert.ok(groups >= 4 && groups <= 12, `${taps} taps, soft ${soft}: ${groups} stairs`);
      assert.ok(groups + inner <= 21, `${taps} taps, soft ${soft}: ${groups} + ${inner} reads a pixel`);
      assert.ok(moments >= taps && moments < taps + groups, `${taps} taps, soft ${soft}: ${moments} moments`);
    }
  }
  // Play x16 on his screens asks the most the shutter takes: twelve stairs under a tent of two steps, six a step
  assert.deepEqual(globeExposure(96, 1), { groups: 12, inner: 8 });
  // the stairs' weights (the shape's height at each one's middle) sum as the shape itself does
  const shape = (u, e) => Math.max(0, Math.min(1, Math.min(u, 1 + e - u) / e));
  for (const e of [0.25, 0.5, 1]) {
    const { groups } = globeExposure(96, e);
    let sum = 0;
    for (let j = 0; j < groups; j++) sum += shape((j + 0.5) * (1 + e) / groups, e) * (1 + e) / groups;
    assert.ok(Math.abs(sum - 1) < 0.02, `soft ${e}: the stairs hold ${sum} of a step's light`);
  }
  // and with no soft end the split is the even one, as before
  assert.deepEqual(globeExposure(96), { groups: 8, inner: 12 });
  assert.deepEqual(globeExposure(96, 0), { groups: 8, inner: 12 });
});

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
  await made(() => clockMesh(gl));                      // (the disk is sent as the painter's first draw is rehearsed)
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

for (const chart of ['globe', 'stereo', 'projdisc', 'lambert', 'peirce']) {
  test(`*432 ${chart} stays on WebGL2 via shutter.present during sharp spherical motion without toggling 2D canvas (n-1213-144541)`, async t => {
    const { sphere, lenses, view, sync, run, width, height } = await setup(t, '*432', chart, 'ipad-chrome', 'g1_c2.1.0_t2.1.0');
    assert.ok(width * height >= 1_000_000);
    sync({ rest: true });
    run(); run();
    const shutterCv = lenses[0];
    assert.equal(shutterCv, sphere.canvas);
    assert.equal(shutterCv.hidden, true);

    // Sub-threshold spherical motion (0.6..1.5 px travel) keeps WebGL2 sharp frame visible with 0 shutter taps.
    const smallMotion = chart === 'peirce'
      ? { kind: 'S', open: 1 / 60, omega: { wx: 0, wy: 0, wz: 0.5, radPerSec: 0.5 }, peirceVel: [0, 0] }
      : { kind: 'S', open: 1 / 60, omega: { wx: 0.18, wy: 0, wz: 0, radPerSec: 0.18 } };
    sync({ rest: false, motion: smallMotion });
    assert.equal(shutterCv.hidden, false, `${chart} sharp motion shows shutter canvas`);
    assert.equal(sphere.uniforms.uMode, -2, `${chart} sharp motion presents sharp texture via uMode=-2`);
    assert.equal(view.shuttered(), 0, `${chart} sharp motion reports 0 shutter taps`);
    assert.equal(view.shutterSteps(), 0, `${chart} sharp motion reports 0 shutter steps`);
    assert.equal(view.state().shutter, '', `${chart} sharp motion leaves shutter state clear`);

    // Returning to rest hides the shutter canvas cleanly.
    sync({ rest: true, motion: null });
    assert.equal(shutterCv.hidden, true, `${chart} rest restores 2D canvas`);
  });
}
