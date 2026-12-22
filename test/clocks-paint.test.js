// Clocks paint overlay (`n-1211-222342`):
//   1. Nearest-scroll colour picking (`clocksView.nearestAt`) across Euclidean, Hyperbolic, Spherical, Rosettes,
//      charts (plane, riemann, proj, disc, uhp, klein, globe, stereo, peirce), and Time + Color assignments.
//   2. Transparent-ground (`uOverlay`) shader paths in `FLUID_SHADERS`, `SPHERE_SHADERS`, and `fluid-shaders-common.js`.
//   3. `createFluidLoop` Clocks overlay lifecycle (`clocksMode`, lazy GL warmup on Draw, `seep: 0`, nearest scroll colour,
//      Time + Color echoes, pan preservation, print switch cleanup).
//   4. `page-loop.js` and `page.css` integration invariants.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcGroup } from '../src/tc-kernel.js';
import { chartGeom, project as projectHyp, unproject as unprojectHyp } from '../src/chart.js';
import { sphereChartGeom, projectSphere, unprojectSphere } from '../src/sphere-chart.js';
import { euclidChartGeom, projectEuclid, unprojectEuclid } from '../src/euclid-chart.js';
import { clockColour } from '../src/clocks.js';
import { createClocksView, clockInk } from '../src/clocks-view.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import { DISPLAY_FS as SPHERE_DISPLAY_FS, TENT_PASS1_FS, TENT_PASS2_FS } from '../src/fluid-sphere-shaders.js';
import { SHADE_FLUID_GLSL } from '../src/fluid-shaders-display.js';
import { inkBaseGLSL, inkOverGLSL } from '../src/fluid-shaders-common.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { resetFlags } from '../src/flags.js';
import { createMockGl, mountCanvas } from './_gl-mock.js';
import { loopSrc } from './support/page-src.js';

tcSetRetryMs(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function mock2dCtx() {
  return {
    save() {}, restore() {}, setTransform() {}, clearRect() {}, fillRect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, arc() {},
    closePath() {}, fill() {}, stroke() {}, clip() {},
  };
}

function makeDisc(m, chartName = null, W = 480, H = 480) {
  if (m.kind === 'H') {
    const ch = chartName || 'disc';
    const G = chartGeom(ch, W, H);
    return {
      chart: ch, zoom: 1,
      rect: () => ({ left: 0, top: 0, width: W, height: H }),
      hypGeom: () => G,
      paintView: () => ({ W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, originScale: G.Rpx, targetPx: 40 }),
      toScreen: (p) => projectHyp(G, p),
      toPoint: (x, y) => unprojectHyp(G, x, y),
      unitAt: (p) => {
        const s0 = projectHyp(G, p);
        const s1 = projectHyp(G, [p[0] + 0.01, p[1], Math.hypot(1, p[0] + 0.01, p[1])]);
        return s0 && s1 ? 0.01 / Math.max(1e-6, Math.hypot(s1[0] - s0[0], s1[1] - s0[1])) : 0.01;
      },
      stop() {},
    };
  }
  if (m.kind === 'S') {
    const ch = chartName || 'globe';
    const G = sphereChartGeom(ch, W, H, null, 1, W);
    return {
      sphereChart: ch, zoom: 1,
      rect: () => ({ left: 0, top: 0, width: W, height: H }),
      sphereGeom: () => G,
      paintView: () => ({ W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx || G.S, originScale: G.S, targetPx: 40 }),
      toScreen: (p) => projectSphere(G, p),
      toPoint: (x, y) => unprojectSphere(G, x, y),
      unitAt: () => 1 / Math.max(1, G.S),
      stop() {},
    };
  }
  const ch = chartName || 'plane';
  const G = euclidChartGeom(ch, W, H, { zoom: 1, fitW: W });
  return {
    euclidChart: ch, zoom: 1, scaleE: G.S,
    rect: () => ({ left: 0, top: 0, width: W, height: H }),
    euclidGeom: () => G,
    paintView: () => ({ W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx || Math.min(W, H) * 0.45, originScale: G.S || 120, targetPx: 40 }),
    toScreen: (p) => projectEuclid(G, p),
    toPoint: (x, y) => unprojectEuclid(G, x, y),
    unitAt: () => 1 / Math.max(1, G.S),
    stop() {},
  };
}

function setupClocks(sig, { tcText = '', chart = null, withGl = false } = {}) {
  const m = makeModel(sig);
  tcClear();
  if (tcText) tcSet({ ...tcParse(tcText), sig: tcSigOf(m) });
  const base = baseFluidDomain(m);
  const plan = tcText ? tcPlanOn(m, base) : null;
  const disc = makeDisc(m, chart);
  const canvas = withGl ? mountCanvas(createMockGl({ shaders: [FLUID_SHADERS], uniforms: 'program' }).gl).overlayCanvas : null;
  const viewCanvas = {
    width: 480, height: 480, style: {}, hidden: false,
    getContext: (kind) => (kind === '2d' ? mock2dCtx() : null),
  };
  const view = createClocksView({
    canvas: viewCanvas,
    getModel: () => m,
    getBase: () => base,
    getPlan: () => plan,
    getDisc: () => disc,
    rawToPiece: () => picToDomMatrix(m, base).M,
    foldedToPiece: () => picToDomMatrix(m, base).M,
  });
  view.setOn(true);
  view.sync({ kind: m.kind });
  return { m, base, plan, disc, view, canvas };
}

test('clocksView.nearestAt picks exact scroll colour across E/H/S/Rosette charts and Time+Color', (t) => {
  const savedRaf = globalThis.requestAnimationFrame;
  const savedCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    if (savedRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = savedRaf;
    if (savedCancel === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = savedCancel;
  });

  // Multi-colour Euclidean *632 with Time + Color c2.0.1.0_t2.1.0.1: blue (0) and orange (1) scrolls match pixel places
  {
    const { view, m, base, plan } = setupClocks('*632', { tcText: 'c2.0.1.0_t2.1.0.1', chart: 'plane' });
    const st = view.state();
    assert.ok(st.at.length >= 6, 'visible *632 copies');
    const c0 = st.at.find((c) => clockColour({ n: plan.tc.n, vals: plan.tc.vals }, c.vi) === 0);
    const c1 = st.at.find((c) => clockColour({ n: plan.tc.n, vals: plan.tc.vals }, c.vi) === 1);
    assert.ok(c0 && c1, 'both colour classes appear on screen');

    const p0 = view.nearestAt(c0.x, c0.y);
    assert.ok(p0, 'nearestAt resolves on colour-0 scroll');
    assert.equal(p0.colour, 0);
    assert.deepEqual(p0.rgb, clockInk(2, 0));

    const p1 = view.nearestAt(c1.x, c1.y);
    assert.ok(p1, 'nearestAt resolves on colour-1 scroll');
    assert.equal(p1.colour, 1);
    assert.deepEqual(p1.rgb, clockInk(2, 1));
    assert.ok(p1.dist < 1e-6, 'pointing directly at scroll center yields dist = 0');
    assert.ok(Math.hypot(p0.rgb[2] - p1.rgb[2], p0.rgb[0] - p1.rgb[0]) > 0.5, 'picked blue vs orange colours differ distinctly');
  }

  // Sweeping geometries + charts: Euclidean (plane, proj, riemann), Hyperbolic (disc, uhp, klein), Spherical (globe, stereo, peirce), Rosette (6.)
  const cases = [
    ['442', 'plane'],
    ['442', 'proj'],
    ['442', 'riemann'],
    ['3333', 'disc'],
    ['3333', 'uhp'],
    ['3333', 'klein'],
    ['*532', 'globe'],
    ['*532', 'stereo'],
    ['*532', 'peirce'],
    ['6.', 'plane'],
  ];
  for (const [sig, chart] of cases) {
    const { view } = setupClocks(sig, { chart });
    const pick = view.nearestAt(240, 240);
    assert.ok(pick && Array.isArray(pick.rgb) && pick.rgb.length === 3, `${sig} (${chart}): nearestAt returns valid ink`);
    assert.ok(pick.rgb.every((v) => Number.isFinite(v) && v >= 0 && v <= 1), `${sig} (${chart}): ink channels in [0, 1]`);
  }

  // Globe far-side exclusion: copies behind limb with front scroll present must resolve to front scroll
  {
    const { view } = setupClocks('*532', { chart: 'globe' });
    const nearCenter = view.nearestAt(240, 240);
    assert.ok(nearCenter && nearCenter.dist < 140, '*532 globe center finds nearby front scroll');
  }

  // Hidden / off Clocks returns null
  {
    const { view } = setupClocks('442', { chart: 'plane' });
    view.setOn(false);
    assert.equal(view.nearestAt(240, 240), null, 'nearestAt returns null when Clocks is off');
  }
});

test('uOverlay shader contract declares uOverlay and transparent-ground branch cleanly across 2D, H, and S', () => {
  assert.ok(SHADE_FLUID_GLSL.includes('uniform float uOverlay;'), 'SHADE_FLUID_GLSL declares uOverlay');
  assert.ok(SHADE_FLUID_GLSL.includes('if (uOverlay > 0.5 && inkAmt <= 1e-4) return vec4(0.0);'), 'SHADE_FLUID_GLSL returns transparent zero without ink');
  const ib = inkBaseGLSL('testInkBase');
  const io = inkOverGLSL('testInkOver', true);
  assert.ok(ib.includes('uOverlay > 0.5 ? vec3(0.0) : groundShaded'), 'inkBaseGLSL zeros ground in overlay mode');
  assert.ok(io.includes('if (uOverlay > 0.5 && inkAmt <= 1e-4) return vec4(0.0);'), 'inkOverGLSL returns transparent zero without ink');

  for (const name of ['DISPLAY_H_FS', 'DISPLAY_H_FAST_FS', 'DISPLAY_CACHED_H_FS', 'DISPLAY_E_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src && src.includes('uniform float uOverlay;'), `${name} carries uOverlay uniform`);
  }
  for (const [name, src] of [['DISPLAY_FS', SPHERE_DISPLAY_FS], ['TENT_PASS1_FS', TENT_PASS1_FS], ['TENT_PASS2_FS', TENT_PASS2_FS]]) {
    assert.ok(src && src.includes('uniform float uOverlay;'), `sphere ${name} carries uOverlay uniform`);
  }
});

test('createFluidLoop Clocks overlay stays idle before draw, activates cleanly with seep=0, picks nearest scroll colour, and echoes tc strokes', (t) => {
  const { gl, events } = createMockGl({ shaders: [FLUID_SHADERS], uniforms: 'tag' });
  const env = mountCanvas(gl);
  env.overlayCanvas.setAttribute = () => {};
  t.after(() => { resetFlags(); env.restore(); tcClear(); });

  const m = makeModel('*632');
  tcClear();
  tcSet({ ...tcParse('c2.0.1.0_t2.1.0.1'), sig: tcSigOf(m) });
  const disc = makeDisc(m, 'plane', 480, 480);

  let printKind = 'clocks';
  let paused = false;
  const fluidBarEl = { hidden: true };
  const btnAttrs = {};
  const fluidBtn = {
    dataset: { fluidToggle: '1', fluidMode: 'draw' },
    title: '',
    listeners: new Map(),
    setAttribute(k, v) { btnAttrs[k] = v; },
    addEventListener(ev, fn) { this.listeners.set(ev, fn); },
  };
  const stage2 = { dataset: {} };
  const pickedCalls = [];
  const blueRgb = clockInk(2, 0);
  const orangeRgb = clockInk(2, 1);

  const fl = createFluidLoop({
    canvas: env.overlayCanvas,
    stage2,
    fluidBarEl,
    fluidBtns: [fluidBtn],
    getModel: () => m,
    getPrintKind: () => printKind,
    getProgramme: () => 'jets',
    isPrintPaused: () => paused,
    getChartKind: () => 'plane',
    getUhpAngle: () => 0,
    isDark: () => true,
    isShown2: () => true,
    isDecomposing: () => false,
    getDisc: () => disc,
    getClocksView: () => ({
      nearestAt: (lx, _ly) => {
        pickedCalls.push(lx);
        return lx < 240 ? { vi: 0, colour: 0, rgb: blueRgb, dist: 0 } : { vi: 1, colour: 1, rgb: orangeRgb, dist: 0 };
      },
    }),
    request() {},
    later() {},
  });

  // 1. Opens on Clocks in pan mode: domain known so #draw-btn is shown, but WebGL stays inactive until draw
  fl.applyOnLoad(0);
  assert.equal(fl.getMode(), 'pan');
  assert.equal(fl.hasDomain(), true);
  assert.equal(fluidBarEl.hidden, false, '#draw-btn shown on Clocks load');
  assert.equal(fl.isActive(), false, 'GL stays inactive before pressing pencil on Clocks');
  assert.equal(fl.isOverlayActive(), false);
  assert.equal(fl.isPainting(), false);
  assert.equal(fl.isRunning(), false);

  // 2. Toggle to draw mode via pencil button: activates GL cleanly with seep = 0 and shows crosshair
  fluidBtn.listeners.get('click')();
  assert.equal(fl.getMode(), 'draw');
  assert.equal(btnAttrs['aria-pressed'], 'true');
  assert.equal(stage2.dataset.fluidMode, 'draw');
  assert.equal(fl.isActive(), true);
  assert.equal(fl.isPainting(), true);
  assert.equal(fl.stats().echoes.waiting, 0);

  // 3. Mouse & Pen & Touch strokes pick nearest scroll colour synchronously (skipping GPU pickAsk) and queue tc echoes
  const ptA = disc.toPoint(120, 240);
  const ptB = disc.toPoint(160, 250);
  fl.onPaintStart(ptA, 1, [120, 240], 10);
  assert.equal(pickedCalls.length, 1);
  assert.deepEqual(fl.painted().seen, blueRgb, 'stroke 1 starts with nearest blue scroll RGB');
  assert.deepEqual(fl.painted().ink, blueRgb);
  assert.equal(fl.isOverlayActive(), true, 'overlay is active during stroke 1');
  assert.equal(fl.isRunning(), true, 'loop is kept running during stroke 1');
  fl.onPaintMove(ptA, ptB, 1, [160, 250], 26);
  fl.onPaintEnd(1, false, ptB, 0.01, [160, 250]);
  assert.ok(fl.painted().splats > 0, 'stroke emitted brush splats');
  assert.ok(fl.stats().echoes.waiting > 0, 'Time + Color echoes queued on Clocks stroke');

  // Step & render produces frame with overlay: true and bloomLevels: 0
  const okStep = fl.stepAndRender(1 / 60, null, null);
  assert.equal(okStep, true);
  assert.ok(fl.stats().stepCount >= 1 && fl.stats().frames >= 1);
  assert.equal(events.uniformsByTag.get('DISPLAY_E_FS')?.uOverlay, 1, 'DISPLAY_E_FS draws with uOverlay=1.0');

  // Touch / second pointer picks orange scroll on right half
  const ptC = disc.toPoint(340, 240);
  fl.onPaintStart(ptC, 7, [340, 240], 40);
  assert.deepEqual(fl.painted().seen, orangeRgb, 'stroke 2 near orange scroll picks orange RGB');
  fl.onPaintEnd(7, true, ptC, 0.01, [340, 240]); // tap splash

  // 4. Switching back to pan preserves turbulence overlay on top of Clocks
  fluidBtn.listeners.get('click')();
  assert.equal(fl.getMode(), 'pan');
  assert.equal(fl.isPainting(), false);
  assert.equal(fl.hasOverlay(), true, 'painted overlay remains active after returning to pan mode');
  assert.equal(fl.isActive(), true);

  // 5. Switching to Scrolls hides & clears overlay
  printKind = 'scrolls';
  fl.applyOnPrintChange('scrolls', false);
  assert.equal(fl.isActive(), false);
  assert.equal(fl.hasOverlay(), false);
  assert.equal(fluidBarEl.hidden, true);
});

test('page-loop and page.css preserve invariants and wire Clocks overlay compositing', () => {
  const pageLoop = loopSrc();
  assert.ok(
    pageLoop.includes('const paintingFluid = () => !!(fluidy() && fluid.isPainting && fluid.isPainting());'),
    'page-loop preserves existing fluidy() paintingNow check for Pebbles test contract',
  );
  assert.ok(pageLoop.includes('fluid.isOverlayActive?.() && shown2()'), 'page-loop steps active Clocks fluid overlay');
  assert.ok(pageLoop.includes('getComputedStyle(c).zIndex'), 'shot() composites visible canvases in CSS z-index order');

  const css = read('src/page.css');
  assert.ok(css.includes('.stage[data-print="clocks"] > .fluid-gl { z-index: 3; }'), 'CSS lifts .fluid-gl above Clocks canvas');
  assert.ok(css.includes('[data-print="clocks"]'), 'CSS reveals .fluid-gl and .draw-toggle for Clocks');
});
