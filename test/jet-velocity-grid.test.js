import test from 'node:test';
import assert from 'node:assert/strict';
import { decode } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { buildJets, JET_LOOKS } from '../src/jets.js';
import { jetVelocityGrid, jetVelocityRes, needsFineProjection, nozzlesFit } from '../src/jet-velocity-grid.js';
import { createFluidHypZoomGL, HYP_ZOOM_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { createMockGl, mountCanvas } from './_gl-mock.js';
import { swapGlobals } from './_dom.js';

const desktop = { gpuClass: 'desktop_high', isPhone: false, isTouch: false };
const full = { tier: 0, displayFilter: 'catmull', stepRate: 1 };

test('the narrow corners in the two-phase *773 disc raise velocity resolution on a high-end desktop, and the cones of 733, whose streams are as wide as any, need no more than the others', () => {
  const cones = decode('k=733&p=012&c=&print=jets&tc=c3.0.1_t3.0.1&v=0_-1.9472213641_0.5929975752_0.020598347&z=1.154&eye=-0.256_-0.924_1_0.547');
  tcSet({ ...tcParse('c3.0.1_t3.0.1'), sig: tcSigOf(cones) });
  try { const d = buildFluidDomain(cones); assert.equal(jetVelocityGrid(d, buildJets(cones, d)), null); } finally { tcClear(); }
  const model = decode('k=*773&c=&print=jets&tc=t2.1.1.1');
  tcSet({ ...tcParse('t2.1.1.1'), sig: tcSigOf(model) });
  try {
    const domain = buildFluidDomain(model);
    const jets = buildJets(model, domain);
    const grid = jetVelocityGrid(domain, jets);
    assert.equal(domain.walls.length, 6);
    assert.ok(grid && grid.radius > 0 && grid.radius < 0.02);
    assert.ok(jetVelocityRes(desktop, full, grid, 160) > 160);
    assert.ok(needsFineProjection(grid.radius, 0.92, 192));
    assert.ok(!needsFineProjection(grid.radius, 0.25, 192));
  } finally {
    tcClear();
  }
});

test('a compact time-offset disc keeps its velocity budget on fast pans', () => {
  const model = decode('k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1');
  tcSet({ ...tcParse('c2.0.0.1_t2.0.0.1'), sig: tcSigOf(model) });
  try {
    const d = buildFluidDomain(model), grid = jetVelocityGrid(d, buildJets(model, d));
    assert.equal(grid.res, 0);
    assert.equal(jetVelocityRes(desktop, full, grid, 160), 160);
  } finally { tcClear(); }
});

test('resolution follows local sampling demand, preserving ordinary grids, caps and lower-cost modes', () => {
  const domain = { kind: 'H', domHalf: [0.4, 0.5], walls: Array(6) };
  for (const kind of ['cone', 'corner']) {
    const jet = { kind, q: [0, 0, 1], base: 0.05, radius: 0.02 };
    const set = { jets: [jet] };
    const grid = jetVelocityGrid(domain, set);
    assert.equal(grid.res, 224);
    assert.equal(jetVelocityGrid(domain, { jets: [{ ...jet, q: [0, 0, 2] }] }).res, 256);
    assert.equal(jetVelocityGrid(domain, { jets: [{ ...jet, radius: 0.05 }] }), null);
    assert.equal(jetVelocityGrid({ ...domain, domHalf: [0.15, 0.2] }, set), null);
    assert.equal(jetVelocityGrid({ ...domain, kind: 'E' }, set), null);
    // (these keep their own grid, whatever their nozzle: it is told how many cells that takes, and none is given)
    for (const [change, r] of [[{ walls: Array(12) }, 0.02], [{ cusps: [{}] }, 0.02], [{ hasFunnel: true }, 0.02], [{ domHalf: [0.3, 0.4] }, 0.015]]) {
      const kept = jetVelocityGrid({ ...domain, ...change }, { jets: [{ ...jet, radius: r }] });
      assert.deepEqual([kept.res, kept.radius], [0, r]);
      assert.equal(jetVelocityRes(desktop, full, kept, 160), 160);
      assert.ok(!nozzlesFit(kept, 192) && nozzlesFit(kept, 256));
      assert.equal(jetVelocityGrid({ ...domain, ...change }, { jets: [{ ...jet, radius: 0.05 }] }), null);
    }
    // (a ball: 96 cells to a face, told as 192, have four across a nozzle of .04 and not of .02)
    const ball = (radius) => jetVelocityGrid({ kind: 'S' }, { jets: [{ kind, base: radius, radius }, { kind, base: 0.1, radius: 0.1 }] });
    assert.ok(nozzlesFit(ball(0.04), 192) && !nozzlesFit(ball(0.02), 192));
    assert.equal(jetVelocityRes(desktop, full, ball(0.02), 160), 160);
    // (and with no narrow nozzle the ordinary grid does, a phone's coarser one does not)
    assert.ok(nozzlesFit(null, 160) && !nozzlesFit(null, 128));
    assert.equal(jetVelocityGrid(domain, null), null);
    for (const change of [{ isPhone: true }, { isTouch: true }, { gpuClass: 'desktop_mid' }, { gpuClass: 'tablet_high' }]) {
      assert.equal(jetVelocityRes({ ...desktop, ...change }, full, grid, 160), 160);
    }
    for (const change of [{ tier: 1 }, { stepRate: 2 }, { displayFilter: 'bilinear' }]) {
      assert.equal(jetVelocityRes(desktop, { ...full, ...change }, grid, 160), 160);
    }
    assert.equal(jetVelocityRes(desktop, full, grid, 320), 320);
  }
});

// Track the actual texture bound at each draw. The signed projection, ink
// anchor and source must stay distinct even though two are 512 squares.
test('one-scale projection feeds both dye passes and refreshes local flow when switching back', () => {
  const domain = buildFluidDomain(decode('k=3333&p=01a.a23&c=2.63392_0_0'));
  for (const float of [true, false]) {
    const { gl, events } = createMockGl({ shaders: [HYP_ZOOM_SHADERS], uniforms: 'program', ext: null });
    const draws = [], target = new Map(), textures = [];
    let unit = 0, fbo, size, tag;
    const use = gl.useProgram, draw = gl.drawArrays;
    gl.useProgram = p => { tag = p?.tag; use(p); };
    gl.bindFramebuffer = (_, t) => { fbo = t; };
    gl.framebufferTexture2D = (_, a, b, texture) => { target.set(fbo, texture); };
    gl.viewport = (x, y, w) => { size = w; };
    gl.activeTexture = t => { unit = t - gl.TEXTURE0; };
    gl.bindTexture = (_, t) => { textures[unit] = t; };
    gl.drawArrays = (...args) => {
      draw(...args);
      draws.push({ tag, size, out: target.get(fbo), src: textures[0], u: events.uniformsByTag.get(tag) });
    };
    const fmt = { internal: float ? gl.RGBA16F : gl.RGBA8, format: gl.RGBA, type: float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, filter: gl.LINEAR };
    const child = createFluidHypZoomGL(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt, dyeRes: 1536, simRes: 192 });
    const args = { jetRadius: 0.016, parentVelTex: { tex: gl.createTexture(), w: 256 },
      parentDyeTex: { tex: gl.createTexture(), w: 1024 }, parentDyeRes: 1024 };
    child.setTuning({ multiscale: false });
    child.syncWindow(domain, { ...args, parentPpt: 3, zoom: 1.154, wantHalfR: 0.92, dt: 0.1 });
    draws.length = 0;
    assert.ok(child.step(args));
    const flow = draws.find(d => d.tag === 'HYP_ZOOM_SHIFT_INIT_FS' && d.u.uIsVel);
    const anchor = draws.find(d => d.tag === 'HYP_ZOOM_SHIFT_INIT_FS' && !d.u.uIsVel);
    assert.equal(flow.size, float ? 512 : 192);
    assert.equal(child.simRes, flow.size);
    assert.deepEqual([child.winInfo().simW, child.winInfo().simH], [flow.size, flow.size], 'and the meter is told of the grid that the ink goes by');
    assert.notEqual(flow.src, flow.out);
    assert.notEqual(flow.out, anchor.out);
    if (float) assert.equal(flow.u.uVelBox, 0);
    assert.ok(!draws.some(d => d.tag === 'HYP_ZOOM_CURL_FS'));
    for (const pass of ['HYP_ZOOM_ADVECT_DYE_FS', 'HYP_ZOOM_MACCORMACK_DYE_FS']) {
      assert.equal(draws.find(d => d.tag === pass).src, flow.out);
    }
    draws.length = 0;
    child.setTuning({ multiscale: true });
    assert.ok(child.step(args));
    assert.equal(child.simRes, 192);
    const curl = draws.find(d => d.tag === 'HYP_ZOOM_CURL_FS');
    assert.ok(curl);
    if (float) {
      assert.equal(draws[0].tag, 'HYP_ZOOM_SHIFT_INIT_FS');
      assert.equal(draws[0].size, 192);
      assert.equal(curl.src, draws[0].out);
    }
    child.dispose();
  }
});

test('a drawn frame tells the meter whether the flow fits its cells, and how fine the flow is that a window goes by', () => {
  const page = swapGlobals({ screen: { width: 1705, height: 1082 }, window: { innerWidth: 1705, innerHeight: 1082, devicePixelRatio: 2, matchMedia: () => ({ matches: false }) } });
  const { gl } = createMockGl(), env = mountCanvas(gl);
  try {
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    f.setVisible(true);
    let chart = 'disc';
    const draw = (picToDom, zoom, n) => { for (let i = 0; i < n; i++) { f.step(1 / 60, { tier: 0 }); f.render({ W: 1705, H: 1082, dpr: 2, chart, zoom, picToDom, before: null, open: 0, taps: 0, tier: 0 }); } };
    // (∗642 and ∗532 have narrow nozzles in their corners as well, and keep the ordinary grid for the cost)
    for (const [link, fits] of [['k=1&print=jets', true], ['k=22&print=jets', true], ['k=*532&print=jets', false], ['k=*642&print=jets', false], ['k=*773&c=&print=jets', false], ['k=733&print=jets', true], ['k=333*&print=jets', true], ['k=iii&print=jets', true]]) {
      const m = decode(link), d = buildFluidDomain(m), picToDom = picToDomMatrix(m, d), jetGrid = jetVelocityGrid(d, buildJets(m, d));
      chart = d.kind === 'S' ? 'globe' : 'disc';
      f.setTuning({ ...JET_LOOKS.glow, multiscale: false });
      f.setDomain(d, { preserve: false, burst: false, chart, jetGrid });
      draw(picToDom, 1, 2);
      assert.equal(f.getFidelityMetrics().flowFits, fits, link);
      f.setTuning({ ...JET_LOOKS.glow, curl: 12, multiscale: false });
      draw(picToDom, 1, 1);
      assert.equal(f.getFidelityMetrics().flowFits, false, `${link}: a swirl is finer than any jet`);
    }
    // (under a zoom the window is open. Its flow is laid on 512 squared for ∗773, and until Sun 27 Dec 2026 the meter was told of the 224 of any other: 16 px to a cell for 7)
    for (const [link, least, most] of [['k=*773&c=&print=jets', 5, 8], ['k=733&print=jets', 13, 18]]) {
      const m = decode(link), d = buildFluidDomain(m), picToDom = picToDomMatrix(m, d), jetGrid = jetVelocityGrid(d, buildJets(m, d));
      f.setTuning({ ...JET_LOOKS.glow, multiscale: false });
      f.setDomain(d, { preserve: false, burst: false, chart: 'disc', jetGrid });
      draw(picToDom, 1.8, 60);
      const told = f.getFidelityMetrics();
      assert.ok(f.stats().hypZoomActive && told.childBlend > 0.9, `${link}: the window is open`);
      assert.ok(told.centerSimPpt > least && told.centerSimPpt < most, `${link}: ${told.centerSimPpt} px to a cell of the window's flow`);
    }
  } finally { env.restore(); page.restore(); }
});
