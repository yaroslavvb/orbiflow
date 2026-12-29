import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createChainGL } from '../src/chain-gl.js';
import {
  DRS_TIERS,
  BLUR_MAX_SIDE,
  blurCapOf,
  tier0BlurCapOf,
  tierScaleOf,
  resolveBlurPlan,
} from '../src/chain-gl-geom.js';
import { resolveEuclidTargetScale } from '../src/domain-bake.js';
import { resetFlags } from '../src/flags.js';
import { createDisc } from '../src/disc.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { MARK_MAX, mirrorPen } from '../src/marks.js';
import { defaultState, geometry } from '../src/tree.js';
import { scene } from '../src/pattern.js';
import { figuresFor } from '../src/commas.js';
import { pageSrc, loopSrc } from './support/page-src.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, '../src');

test('tier0BlurCapOf keeps desktop/Retina blur FBO near native density while preserving BLUR_MAX_SIDE', () => {
  assert.equal(BLUR_MAX_SIDE, 800);
  assert.ok(Math.abs(blurCapOf(1596, 1134) - 800 / 1596) < 1e-12);

  for (const [wPx, hPx] of [
    [800, 600],
    [1100, 700],
    [1596, 1134],
    [2990, 2200],
  ]) {
    const cap = tier0BlurCapOf(wPx, hPx);
    assert.ok(cap >= 0.85 && cap <= 1.0, `${wPx}x${hPx}: expected tier0 cap >= 0.85, got ${cap}`);
    assert.ok(1 - cap < 0.15, `${wPx}x${hPx}: delta from 1.0 (${(1 - cap).toFixed(3)}) must stay below drs-snap threshold 0.15`);
    assert.equal(tierScaleOf(0, 2, cap), DRS_TIERS[0]);
  }
});

test('the plane is baked at the screen\'s own scale, at every zoom and for every wallpaper, so a band keeps its CSS thickness on Play', () => {
  // (his word for `o` on Mon 7 Dec 2026, when Play drew its bands thin. Until Sat 12 Dec the mend was one number, 180: the
  // scale of `o` on the laptop. Every other wallpaper went on changing its bands where a zoom changed the painter: his
  // note of Fri 11 Dec 2026, 22:04, "If I zoom out, the outline of the thing just appears and disappears")
  for (const unit of [60, 108.5, 150, 180, 314]) for (const zoom of [0.4, 0.6, 1, 2.1, 4]) assert.equal(resolveEuclidTargetScale({ scaleE: unit * zoom, zoom }), unit, `${unit} px to the unit, at zoom ${zoom}`);
  assert.equal(resolveEuclidTargetScale({ scaleE: 140 }), 140, 'no zoom said: 1');
  for (const none of [null, {}, { scaleE: 0 }, { scaleE: NaN, zoom: 1 }]) assert.equal(resolveEuclidTargetScale(none), 0, 'not known: the atlas keeps a scale of its own');
});

test('disc suppresses ff waist rungs on scrolls and marks=false while keeping them on chain with marks=true', () => {
  const strokes = [];
  const prevPath2D = globalThis.Path2D;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  class MockPath2D {
    constructor() { this.ops = 0; }
    moveTo() { this.ops++; }
    lineTo() { this.ops++; }
    quadraticCurveTo() {}
    bezierCurveTo() {}
    closePath() {}
    arc() {}
    rect() {}
  }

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
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    rect: () => {},
    clip: () => {},
    arc: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    roundRect: () => {},
    fill: () => {},
    stroke: function stroke(p) {
      strokes.push({ lineWidth: this.lineWidth, strokeStyle: this.strokeStyle, hasPath: !!p });
    },
    fillText: () => {},
    drawImage: () => {},
    setLineDash: () => {},
    measureText: (s) => ({ width: String(s || '').length * 7 }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  });

  const makeCanvas = () => ({
    width: 1200,
    height: 800,
    style: {},
    parentElement: null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 400 }),
    getContext: (t) => (t === '2d' ? makeCtx() : null),
    addEventListener: () => {},
    setAttribute: () => {},
    remove: () => {},
  });

  globalThis.Path2D = MockPath2D;
  globalThis.document = { createElement: () => makeCanvas() };
  globalThis.window = { devicePixelRatio: 2, matchMedia: () => ({ matches: false }), addEventListener: () => {} };

  try {
    const st = defaultState([], 0, [], 2);
    const m = { kind: 'H', st, geo: geometry(st) };
    const sc = scene(m, 4.5);
    assert.ok(sc.rungs && sc.rungs.length > 0, 'ff scene still emits rungs in geometry');
    const figs = figuresFor(m, null, 'scrolls');
    const commasArg = {
      polys: figs.polys,
      frames: [[1, 0, 0, 0, 1, 0, 0, 0, 1], [1, 0, 0, 0, 1, 0, 0, 0, 1]],
      size: [0.3, 0.3],
      usesRims: [false, false],
      under: figs.under,
    };

    const D = createDisc(makeCanvas(), {});
    const isRungStroke = (s) => s.lineWidth === mirrorPen(true, MARK_MAX) && (s.strokeStyle === 'rgba(210,222,232,0.52)' || s.strokeStyle === 'rgba(60,74,90,0.48)');

    for (const chart of ['uhp', 'disc']) {
      strokes.length = 0;
      D.draw({
        kind: 'H', chart, scene: sc, collar: [], commas: commasArg,
        colors: ['#0072b2', '#d55e00'], marks: true, dark: true, print: 'scrolls',
      });
      assert.equal(strokes.filter(isRungStroke).length, 0, `scrolls (${chart}) must not draw waist rungs`);
    }

    strokes.length = 0;
    D.draw({
      kind: 'H', chart: 'uhp', scene: sc, collar: [], commas: null,
      colors: ['#0072b2', '#d55e00'], marks: false, dark: true, print: 'chain',
    });
    assert.equal(strokes.filter(isRungStroke).length, 0, 'chain with marks=false must not draw waist rungs');

    strokes.length = 0;
    D.draw({
      kind: 'H', chart: 'uhp', scene: sc, collar: [], commas: null,
      colors: ['#0072b2', '#d55e00'], marks: true, dark: true, print: 'chain',
    });
    assert.ok(strokes.filter(isRungStroke).length > 0, 'chain with marks=true still draws waist rungs');
  } finally {
    globalThis.Path2D = prevPath2D;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('page.js drs-snap abrupt guard uses valid fstate motion flags rather than nonexistent fstate.moving', () => {
  const src = pageSrc() + '\n' + fs.readFileSync(path.join(SRC_DIR, 'page-fidelity.js'), 'utf8');
  assert.equal(/\bfstate\.moving\b/.test(src), false, 'page.js must not reference nonexistent fstate.moving');
  assert.match(src, /fstate\.didMove \|\| fstate\.keepMoving \|\| fstate\.animating \|\| fstate\.restSnap \|\| lastFrameBlurred/);
});

test('page.js keeps desktop_high Tier 0 locked against velocity-only DRS drops and damps initial jsEma spikes', () => {
  const src = pageSrc() + '\n' + loopSrc();
  assert.equal(src.includes('lodGov.jsEma = lodGov.jsEma === 0 ? jsFrame'), false);
  assert.match(src, /lodGov\.jsEma = 0\.25 \* jsFrame \+ 0\.75 \* lodGov\.jsEma;/);
  assert.match(src, /const lockDesktopDrs = !!\(govSnap && govSnap\.tier === 0 && \(govSnap\.gpuClass === 'desktop_high' \|\| govSnap\.mode === 'manual'\)\);/);
});

test('sampleCanvasPixels suppresses center-pixelated on hyperbolic disc while still detecting it elsewhere', () => {
  const w = 32, h = 32;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const inCenter = x >= 8 && x < 24 && y >= 8 && y < 24;
      const v = inCenter
        ? (((x >> 2) & 1) ? 140 : 120)
        : ((((x >> 1) + (y >> 1)) & 1) ? 210 : 30);
      rgba[idx] = rgba[idx + 1] = rgba[idx + 2] = v;
      rgba[idx + 3] = 255;
    }
  }

  let now = 5000;
  const hypDisc = createFidelityTracker({ now: () => now });
  for (let i = 0; i < 4; i++) {
    now += 500;
    hypDisc.sampleCanvasPixels(rgba, w, h, { t: now, source: 'scrolls', isHyperbolicDisc: true });
  }
  assert.equal(
    hypDisc.get().anomalies.some((a) => a.kind === 'center-pixelated'),
    false,
    'hyperbolic disc must suppress center-pixelated',
  );

  now = 5000;
  const nonDisc = createFidelityTracker({ now: () => now });
  for (let i = 0; i < 4; i++) {
    now += 500;
    nonDisc.sampleCanvasPixels(rgba, w, h, { t: now, source: 'fluid-sphere', isHyperbolicDisc: false });
  }
  assert.equal(
    nonDisc.get().anomalies.some((a) => a.kind === 'center-pixelated'),
    true,
    'non-disc pixelated center must still trigger center-pixelated',
  );
});

test('evaluateVisualAnomalies suppresses center-seam on sparse light ground while keeping filled-canvas center-seam detection', () => {
  const w = 32, h = 32;
  const makeRows = (bg, flank, mid) => {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y === 15 || y === 16) ? mid : (y >= 13 && y <= 18) ? flank : bg;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        rgba[idx] = rgba[idx + 1] = rgba[idx + 2] = v;
        rgba[idx + 3] = 255;
      }
    }
    return rgba;
  };

  let now = 5000;
  const lightFrieze = createFidelityTracker({ now: () => now });
  const lightGrid = makeRows(250, 80, 250);
  for (let i = 0; i < 3; i++) {
    now += 500;
    lightFrieze.sampleCanvasPixels(lightGrid, w, h, { t: now, source: 'chain' });
  }
  assert.ok(lightFrieze.get().spatial.seamScore >= 0.15, 'fixture triggers horizontal seamScore >= 0.15');
  assert.equal(
    lightFrieze.get().anomalies.some((a) => a.kind === 'center-seam'),
    false,
    'light-ground 1D frieze strip must not emit false center-seam',
  );

  now = 5000;
  const darkSeam = createFidelityTracker({ now: () => now });
  const darkGrid = makeRows(70, 70, 245);
  for (let i = 0; i < 3; i++) {
    now += 500;
    darkSeam.sampleCanvasPixels(darkGrid, w, h, { t: now, source: 'scrolls' });
  }
  assert.equal(
    darkSeam.get().anomalies.some((a) => a.kind === 'center-seam'),
    true,
    'dark/filled pattern center seam must still trigger center-seam',
  );

  // The gap of a surface that is cut may lie across the middle of its picture, white between dark halves: 2222 in the chain said so of itself, Thu 24 Dec 2026.
  now = 5000;
  const cutShape = createFidelityTracker({ now: () => now });
  for (let i = 0; i < 3; i++) {
    now += 500;
    cutShape.sampleCanvasPixels(darkGrid, w, h, { t: now, source: 'surface' });
  }
  assert.ok(cutShape.get().spatial.seamScore >= 0.15, 'the measure is there all the same');
  assert.equal(cutShape.get().anomalies.some((a) => a.kind === 'center-seam'), false, 'the cuffs of a cut are no seam of the picture');
});

test('resolveBlurPlan scales fast-flick tent taps cleanly up to budget for desktop and touch without non-monotonic dips', () => {
  const frameT = 1 / 60;
  const open = 2 * frameT;
  const lat = null;

  // Monotonic across tentTravel = 9..12 (no dip at tentTravel = 10)
  let prev = 0;
  for (const stepPx of [9, 9.5, 10, 11, 13, 24, 40, 80, 150, 250]) {
    const pDesk = resolveBlurPlan({ kind: 'H', open, step: frameT, frameT, tent: true, taps: 12, lattice: lat }, 2 * stepPx, {
      kTaps: 12, kPasses: 2, adaptive: true, allowTent: true, isTouch: false,
    });
    assert.equal(pDesk.passes, 2);
    // (was `pDesk.tent === true`, the tent over two frames: the two passes now cover the one step, their moments even)
    assert.equal(pDesk.span, frameT);
    assert.ok(pDesk.taps1 >= prev, `desktop step=${stepPx}: taps1 ${pDesk.taps1} must not dip below ${prev}`);
    assert.equal(pDesk.taps2, pDesk.taps1 + 1);
    prev = pDesk.taps1;
  }

  // Fast flicks (stepPx = 80..250): desktop reaches 43/44 (effective 1892), touch reaches 24/25 (effective 600)
  for (const stepPx of [80, 140, 250]) {
    const pDesk = resolveBlurPlan({ kind: 'H', open, frameT, tent: true, taps: 12 }, 2 * stepPx, {
      kTaps: 12, kPasses: 2, adaptive: true, allowTent: true, isTouch: false,
    });
    assert.equal(pDesk.taps1, 43);
    assert.equal(pDesk.taps2, 44);

    const pTouch = resolveBlurPlan({ kind: 'H', open, frameT, tent: true, taps: 12 }, 2 * stepPx, {
      kTaps: 12, kPasses: 2, adaptive: true, allowTent: true, isTouch: true,
    });
    assert.equal(pTouch.taps1, 24);
    assert.equal(pTouch.taps2, 25);

    // The same flicks with the picture already on its way (the pane's own shutter says the step before): a soft end
    // behind the step (src/exposure.js), from the same first pass and no more taps in the second, so a soft frame
    // costs no more than a plain one.
    for (const [isTouch, box] of [[false, pDesk], [true, pTouch]]) {
      const soft = resolveBlurPlan({ kind: 'H', open, step: frameT, frameT, tent: true, taps: 12 }, 2 * stepPx, {
        kTaps: 12, kPasses: 2, adaptive: true, allowTent: true, isTouch, prevStepPx: stepPx,
      });
      assert.equal(soft.span, frameT);
      assert.equal(soft.taps1, box.taps1);
      assert.ok(soft.soft > 0 && soft.soft <= soft.taps1, `step=${stepPx} touch=${isTouch}: a soft end of ${soft.soft} parts`);
      assert.ok(soft.taps2 <= box.taps2 && soft.taps2 >= box.taps2 / 2, `step=${stepPx} touch=${isTouch}: ${soft.taps2} taps in the second pass`);
      assert.ok(stepPx / (soft.effective + 1) < 1.35, `step=${stepPx} touch=${isTouch}: most moments within 1.35 px of their neighbours`);
    }
  }

  // Low-tier kTaps=8 stays bounded
  const pLow = resolveBlurPlan({ kind: 'H', open, frameT, tent: true, taps: 12 }, 300, {
    kTaps: 8, kPasses: 2, adaptive: true, allowTent: true, isTouch: false,
  });
  assert.ok(pLow.taps1 <= 8 && pLow.taps2 <= 9);
});

test('createChainGL getBlurTarget ignores scroll velocity (no fastSwipe tier flip) and propagates effectiveTaps/passes/jitter', () => {
  let nextId = 1;
  const uniformNames = new Map();
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601, CLAMP_TO_EDGE: 0x812f, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401, ARRAY_BUFFER: 0x8892, DYNAMIC_DRAW: 0x88e8, FLOAT: 0x1406,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44, TRIANGLES: 0x0004, TRIANGLE_STRIP: 0x0005, INVALID_INDEX: 0xffffffff,
    ONE: 1, ONE_MINUS_SRC_ALPHA: 0x0303,
    getExtension: () => null,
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
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    deleteVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: () => {},
    bindBuffer: () => {},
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
    texImage2D: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    scissor: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    clearColor: () => {},
    clear: () => {},
    useProgram: () => {},
    drawArrays: () => {},
    drawArraysInstanced: () => {},
    drawElementsInstanced: () => {},
    uniform1i: () => {}, uniform1f: () => {}, uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
    uniform4fv: () => {},
  };
  const canvas = {
    width: 1800, height: 1400, className: 'chain-gl', style: {},
    parentElement: { insertBefore: () => {} },
    getContext: (t) => (t === 'webgl2' ? gl : null),
    addEventListener: () => {}, setAttribute: () => {}, remove: () => {},
  };
  const overlayCanvas = {
    parentElement: canvas.parentElement,
    getContext: () => null,
    addEventListener: () => {}, setAttribute: () => {},
  };
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = { createElement: () => canvas };
  globalThis.window = { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) };

  try {
    resetFlags();
    const chain = createChainGL(overlayCanvas);
    assert.ok(chain && chain.isReady());

    // Tier 0 target stays identical across travelPx = 0..250 (no velocity-driven fastSwipe flip)
    const t0 = chain.getBlurTarget(1800, 1400, 0, 2, 0);
    assert.equal(t0.w, 1800);
    assert.equal(t0.h, 1400);
    for (const travelPx of [12, 18, 25, 32, 40, 80, 250]) {
      const slot = chain.getBlurTarget(1800, 1400, 0, 2, travelPx);
      assert.equal(slot, t0, `drsTier=0 must keep Tier 0 slot at travelPx=${travelPx}`);
      assert.equal(slot.w, 1800);
    }
    const t1 = chain.getBlurTarget(1800, 1400, 1, 2, 0);
    const t2 = chain.getBlurTarget(1800, 1400, 2, 2, 0);
    assert.ok(t1 !== t0 && t1.w < t0.w, 'explicit drsTier=1 steps down');
    assert.ok(t2 !== t1 && t2.w <= t1.w, 'explicit drsTier=2 steps down');

    // applyBlurToFbo + blurInfo expose effectiveTaps, passes, jitter alongside blurTaps
    const resTent = chain.applyBlurToFbo(t0.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 1.2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, tent: true, taps: 12 },
      travelPx: 160,
    });
    assert.equal(resTent.blurred, true);
    assert.equal(resTent.passes, 2);
    assert.equal(resTent.taps, 44);
    assert.equal(resTent.blurTaps, 44);
    assert.equal(resTent.effectiveTaps, 43 * 44);
    assert.equal(resTent.jitter, false);

    const biTent = chain.blurInfo();
    assert.equal(biTent.blurActive, true);
    assert.equal(biTent.blurTaps, 44);
    assert.equal(biTent.effectiveTaps, 43 * 44);
    assert.equal(biTent.blurPasses, 2);
    assert.equal(biTent.passes, 2);
    assert.equal(biTent.blurJitter, false);
    assert.equal(biTent.jitter, false);

    const res1p = chain.applyBlurToFbo(t0.sharpTex, null, 1800, 1400, {
      W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc',
      motion: { X: { k: 0, br: 1.2, bi: 0 }, open: 1 / 30, frameT: 1 / 60, passes: 1, taps: 8, jitter: true },
      travelPx: 20,
    });
    assert.equal(res1p.passes, 1);
    assert.equal(res1p.effectiveTaps, res1p.taps);
    assert.equal(res1p.jitter, true);
    assert.equal(chain.blurInfo().effectiveTaps, res1p.taps);
    assert.equal(chain.blurInfo().passes, 1);
    assert.equal(chain.blurInfo().jitter, true);

    chain.setVisible(false);
    assert.equal(chain.blurInfo().blurActive, false);
    assert.equal(chain.blurInfo().effectiveTaps, 0);
    assert.equal(chain.blurInfo().passes, 0);
    assert.equal(chain.blurInfo().jitter, false);
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    resetFlags();
  }
});
