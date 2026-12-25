import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { makeModel, parseSignature, featuresOf, COLORS } from '../src/model.js';
import { sceneEuclid } from '../src/euclid-scene.js';
import { printOf } from '../src/prints.js';
import { createDiscPaint2D } from '../src/disc-paint-2d.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { createSphereDrawer } from '../src/sphere-draw.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import { buildDomainBakeKey, canRenderDomainGL } from '../src/domain-bake.js';
import { createDomainGLPass } from '../src/domain-gl.js';
import { createChainGL } from '../src/chain-gl.js';
import { chartGeom } from '../src/chart.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { resetFlags } from '../src/flags.js';
import { parseHexRgb } from '../src/gl-math.js';
import { rims } from '../src/collars-h.js';
import { turnsInk } from '../src/pebbles.js';
import { scene } from '../src/pattern.js';
import { createTape, createTapeGL, fnum } from '../tools/lib/gl-tape.mjs';
import { pageSrc, uiSrc, loopSrc } from './support/page-src.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMockPath2D() {
  return class MockPath2D {
    moveTo() {}
    lineTo() {}
    quadraticCurveTo() {}
    bezierCurveTo() {}
    arc() {}
    ellipse() {}
    rect() {}
    closePath() {}
  };
}

function makeMockCanvas2D() {
  const fills = [];
  const strokes = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    arc() {},
    clip() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    setLineDash() {},
    fillRect() {},
    createRadialGradient() { return { addColorStop() {} }; },
    fill() { fills.push(String(this.fillStyle)); },
    stroke() { strokes.push(String(this.strokeStyle)); },
    setTransform() {},
    transform() {},
    clearRect() {},
  };
  return { ctx, fills, strokes };
}

test('3*3 and 2*22 Pebbles tag flipColor on touching flipped cone sites while non-pebbles and other audited orbifolds stay unchanged', () => {
  const m3s3 = makeModel(parseSignature('3*3'));
  const peb3s3 = printOf(m3s3, [0, 0], 'pebbles');
  assert.ok(peb3s3[0].flipColor, '3*3 f=0 gets flipColor');
  assert.notEqual(peb3s3[0].flipColor, COLORS[0], '3*3 flipColor differs from COLORS[0]');
  assert.notEqual(peb3s3[0].flipColor, COLORS[1], '3*3 flipColor differs from COLORS[1]');
  assert.equal(peb3s3[1].flipColor, undefined, '3*3 corner site f=1 has no flipColor');

  const ring3s3 = printOf(m3s3, [0, 0], 'rings');
  const rip3s3 = printOf(m3s3, [0, 0], 'ripples');
  assert.equal(ring3s3[0].flipColor, undefined, '3*3 rings unchanged');
  assert.equal(rip3s3[0].flipColor, undefined, '3*3 ripples unchanged');

  const m2s22 = makeModel(parseSignature('2*22'));
  const peb2s22 = printOf(m2s22, [0, 0, 0], 'pebbles');
  assert.ok(peb2s22[0].flipColor, '2*22 f=0 gets flipColor');
  assert.ok(!COLORS.slice(0, 3).includes(peb2s22[0].flipColor), '2*22 flipColor differs from feature colors 0..2');

  for (const sig of ['4*2', '333', '*333', '632', '*632', '22×', '∗∗', '∗×']) {
    const m = makeModel(parseSignature(sig));
    const peb = printOf(m, new Array(10).fill(0), 'pebbles');
    for (let f = 0; f < peb.length; f++) {
      if (peb[f]) assert.equal(peb[f].flipColor, undefined, `${sig} f=${f} needs no flipColor`);
    }
  }
});

test('2D rest rendering (disc-paint-2d) paints 3*3 flipped pebbles with distinct flipColor', () => {
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = makeMockPath2D();
  try {
    const m = makeModel(parseSignature('3*3'));
    const peb = printOf(m, [0, 0], 'pebbles');
    const sc = sceneEuclid(m.st, 4);
    const byF = [[], []];
    for (const c of sc.cones) byF[c.f].push(c);

    const painter = createDiscPaint2D();
    const { ctx, fills } = makeMockCanvas2D();
    painter.paintPattern(ctx, {
      o: { kind: 'E', collar: peb, colors: [COLORS[0], COLORS[1]], model: m, sel: {}, marks: false },
      G: { cx: 300, cy: 300, Rpx: 200 },
      W: 600,
      H: 600,
      cx: 300,
      cy: 300,
      Rpx: 200,
      scaleE: 80,
      zoom: 1,
      chart: 'plane',
      uhpAngle: 0,
      isUhp: false,
      isKlein: false,
      isDisc: false,
      chartScale: 80,
      baseS: 80,
      baseR: 200,
      collarWmax: (poly) => (poly.wmax || 11),
      dark: false,
      ground: '#f3faf8',
      ink: '#22222a',
      edge: '#1d1d24',
      isFluid: false,
      over: false,
      marksOff: true,
      lod: 0,
      fastLod: false,
      sc,
      n: 2,
      byF,
      selC: new Set(),
      selK: new Set(),
      RIB: 0.075,
      conesShown: [],
      linesShown: [],
      segsShown: [],
      glidesShown: [],
      idealShown: [],
      funnels: null,
      showRungs: false,
      usedGL: false,
      glWeave: false,
      glCommas: false,
      glDrewCones: false,
      glDrewLines: false,
      glDrewSegs: false,
      glDrewIdeal: false,
      hasRingOrder: false,
      commaStats: { round: 0, plain: 0 },
      markStats: { n: {}, big: {}, dots: 0 },
      tags: { list: [], fresh: false, picked: true, force: false },
    });

    assert.ok(fills.includes(COLORS[0]), '2D paints unflipped P3 with COLORS[0]');
    assert.ok(fills.includes(peb[0].flipColor), '2D paints flipped P3 with flipColor');
    assert.ok(fills.includes(COLORS[1]), '2D paints *3 with COLORS[1]');
  } finally {
    globalThis.Path2D = prevPath2D;
  }
});

test('WebGL2 drawRibbonsLayer paints 3*3 flipped pebbles with the exact same distinct flipColor as 2D', () => {
  const m = makeModel(parseSignature('3*3'));
  const peb = printOf(m, [0, 0], 'pebbles');
  const sc = sceneEuclid(m.st, 4);
  const byF = [[], []];
  for (const c of sc.cones) byF[c.f].push(c);

  const fillColors = [];
  const commaProg = { prog: { id: 'comma' }, u: { uSize: 1, uCenter: 2, uRpx: 3, uDpr: 4, uColor: 5 } };
  const ribbonProg = { prog: { id: 'ribbon' }, u: { uSize: 1, uCenter: 2, uRpx: 3, uDpr: 4, uRib2: 5, uWmax: 6, uPass: 7, uColor: 8 } };
  let curProg = null;
  const mockGl = {
    ARRAY_BUFFER: 0x8892,
    TRIANGLES: 0x0004,
    TRIANGLE_STRIP: 0x0005,
    bindBuffer() {},
    bufferSubData() {},
    useProgram(p) { curProg = p; },
    bindVertexArray() {},
    uniform1f() {},
    uniform2f() {},
    uniform4f(loc, r, g, b, a) {
      if (curProg === commaProg.prog && loc === commaProg.u.uColor) {
        fillColors.push([+r.toFixed(4), +g.toFixed(4), +b.toFixed(4), a]);
      }
    },
    drawArraysInstanced() {}, drawElementsInstanced() {},
  };

  const ctx = {
    gl: mockGl,
    commaP: commaProg,
    ribbonP: ribbonProg,
    dotP: ribbonProg,
    instVbo: {},
    loInstVbo: {},
    midInstVbo: {},
    tinyInstVbo: {},
    instBuf: new Float32Array(256 * 9),
    loInstBuf: new Float32Array(256 * 9),
    midInstBuf: new Float32Array(256 * 9),
    tinyInstBuf: new Float32Array(256 * 9),
    _strandCounts: { tinyCount: 0, midCount: 0, loCount: 0, hiCount: 0 },
    ensureInstCap(cnt) {
      if (cnt * 9 > this.instBuf.length) {
        this.instBuf = new Float32Array(cnt * 9);
        this.loInstBuf = new Float32Array(cnt * 9);
      }
    },
    setChartUniforms() {},
    getFillPolyEntry: () => ({ slot: { vertCount: 12 }, maxExtent: 2 }),
    getPolyEntry: () => ({ collapsed: false, lo: { vertCount: 12 }, hi: null, maxExtent: 2 }),
    bindCommaInstAttrib() {},
    bindInstAttrib() {},
    ribbonWmax: (poly, z) => (poly.wmax || 11.0) * z,
    strandWmaxPad: (poly, z) => (poly.wmax || 11) * z,
  };

  drawRibbonsLayer(ctx, {
    collar: peb,
    n: 2,
    byF,
    rimByF: null,
    isEuclid: true,
    isDisc: false,
    isUhp: false,
    isKlein: false,
    lod: 0,
    useBlur: false,
    colors: [COLORS[0], COLORS[1]],
    sharpLinear: false,
    edgeRgb: parseHexRgb('#1d1d24'),
    selC: new Set(),
    hiCol: [1, 0.8, 0, 0.95],
    W: 600,
    H: 600,
    G: { cx: 300, cy: 300, Rpx: 200, chartId: 0 },
    chartRpx: 80,
    fboDpr: 1,
    scaleE: 80,
    zWmax: 1,
    ribbon: 0.075,
    levelGap: 0,
    useCull: true,
    sceneR: 4,
  });

  const c0 = parseHexRgb(COLORS[0]).map((v) => +v.toFixed(4));
  const cFlip = parseHexRgb(peb[0].flipColor).map((v) => +v.toFixed(4));
  const c1 = parseHexRgb(COLORS[1]).map((v) => +v.toFixed(4));
  assert.ok(fillColors.some((x) => x[0] === c0[0] && x[1] === c0[1] && x[2] === c0[2]), 'GL draws COLORS[0] fill');
  assert.ok(fillColors.some((x) => x[0] === cFlip[0] && x[1] === cFlip[1] && x[2] === cFlip[2]), 'GL draws flipColor fill');
  assert.ok(fillColors.some((x) => x[0] === c1[0] && x[1] === c1[1] && x[2] === c1[2]), 'GL draws COLORS[1] fill');
});

test('domain-gl bake key reflects flipColor and source contracts across page.js, page-meter.js, chain-gl.js, domain-gl.js hold', () => {
  const m = makeModel(parseSignature('3*3'));
  const peb = printOf(m, [0, 0], 'pebbles');
  const kWithFlip = buildDomainBakeKey({ kind: 'E', collar: peb, colors: [COLORS[0], COLORS[1]] }, { kind: 'E', key: 'E|3*3' }, 1024, 1);
  const pebNoFlip = peb.map((e) => { const c = e.slice(); c.strands = true; return c; });
  const kNoFlip = buildDomainBakeKey({ kind: 'E', collar: pebNoFlip, colors: [COLORS[0], COLORS[1]] }, { kind: 'E', key: 'E|3*3' }, 1024, 1);
  assert.notEqual(kWithFlip, kNoFlip, 'domain bake key distinguishes flipColor');

  const src = pageSrc() + '\n' + uiSrc() + '\n' + loopSrc() + '\n' + fs.readFileSync(path.join(ROOT, 'src/page-fidelity.js'), 'utf8');
  const meterSrc = fs.readFileSync(path.join(ROOT, 'src/page-meter.js'), 'utf8');
  const chainGlSrc = fs.readFileSync(path.join(ROOT, 'src/chain-gl.js'), 'utf8');

  // Task 1 & 2 wiring checks
  assert.ok(src.includes("const playingNow = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');"));
  assert.ok(src.includes('const paintingFluid = () => !!(fluidy() && fluid.isPainting && fluid.isPainting());'));
  assert.ok(src.includes('const movingTouchNow = !!(lastGestureTouch && !playingNow && !paintingNow && (activeTouchPtrs.size > 0 || disc.moving() || glide));'));
  assert.ok(src.includes('const swipingNow = !!(disc.moving() && !playingNow && !paintingNow && !glide);'));
  assert.ok(src.includes('playing: playingNow,'));
  assert.ok(src.includes('painting: paintingNow,'));
  assert.ok(src.includes('governor.reclassify(renderer)'));
  assert.ok(src.includes('skipLog.refreshDevice()'));
  assert.ok(src.includes('getGpuMetrics:'));
  assert.ok(src.includes('getFramePhase:'));
  assert.ok(src.includes('fidelity.sampleDragCadence('));
  assert.ok(meterSrc.includes('FIDELITY_IDLE_POLL_MIN_MS'));
  assert.ok(!chainGlSrc.includes('if (lastCollarRef !== collar || lastKind !== kind) {\n      recyclePolyCache();'));

  // Preserved verbatim source contracts
  for (const s of [
    'listed(kind)', 'PRINTS', 'entryOf', 'FIGURE_PRINT', 'paneOff()', 'wovenKind()',
    'fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred',
    'lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;', 'lockDesktopDrs', 'EYE0',
  ]) {
    assert.ok(src.includes(s), `page.js preserves verbatim contract: ${s}`);
  }
  for (const s of [
    '(poly.wmax || 11.0) * zWmax',
    '(poly.wmax || 11) * zWmax',
  ]) {
    assert.ok(chainGlSrc.includes(s), `chain-gl.js preserves verbatim contract: ${s}`);
  }
});

// Until Mon 14 Dec 2026 the test above also held two lines of domain-gl.js and chain-gl.js as text (take-out item
// disc-14): the folding pass's call `chainGL.getBlurTarget(wPx, hPx, opts.drsTier || 0, dpr, travel)`, and chain-gl's
// `function resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1)` with its `chartGeom(chart, W, H, uhpAngle,
// zoom)`. The two tests below hold what those lines do, on the GL tape's recording context (tools/lib/gl-tape.mjs):
// a line may move, or be written another way, and the test still holds.

/** A WebGL2 that records every call (the GL tape's), and a canvas for it. */
function tapeContext() {
  const tape = createTape({ keep: true });
  const canvas = { width: 2, height: 2, style: {}, className: '', parentElement: null, setAttribute() {}, addEventListener() {}, remove() {} };
  const gl = createTapeGL({ tape, canvas });
  canvas.getContext = (t) => (t === 'webgl2' ? gl : null);
  return { tape, gl, canvas };
}

test('the folding pass lays a moving frame into the shutter\'s target that chain-gl gives for the page\'s tier and its dpr', () => {
  resetFlags();
  const { tape, gl } = tapeContext();
  const asked = [];
  // (chain-gl's own targets are smaller at a higher tier: here a half at tier 2, as the stand-in's own rule)
  const scaleOf = (tier) => (tier === 2 ? 0.5 : tier === 1 ? 0.75 : 1);
  const chain = {
    isReady: () => true,
    setVisible: () => {},
    noteSharpFrame: () => {},
    renderToFbo: () => true,
    getBlurTarget: (wPx, hPx, tier, dpr, travel) => {
      asked.push({ wPx, hPx, tier, dpr, travel });
      const s = scaleOf(tier);
      return { w: Math.round(wPx * s), h: Math.round(hPx * s), sharpFbo: gl.createFramebuffer(), sharpTex: gl.createTexture(), sharpSrgb: true, tmpFbo: gl.createFramebuffer(), tmpTex: gl.createTexture(), tmpSrgb: true };
    },
    applyBlurToFbo: () => ({ blurred: true, passes: 2, taps: 12, effectiveTaps: 24, jitter: false, steps: 1 }),
  };
  const pass = createDomainGLPass(gl, gl.createVertexArray(), chain);
  const m = makeModel(parseSignature('*238'));
  const motion = { kind: 'H', X: { k: 0.2, br: 0.3, bi: 0.1 }, open: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 };
  const frame = (extra) => pass.render({ kind: 'H', model: m, W: 800, H: 600, dpr: 2, chart: 'disc', dark: true, colors: [COLORS[0], COLORS[1], COLORS[2]], motion, ...extra });
  for (const [extra, tier, scale] of [[{ drsTier: 2 }, 2, 0.5], [{ drsTier: 1 }, 1, 0.75], [{}, 0, 1]]) {
    asked.length = 0;
    const res = frame(extra);
    assert.equal(res.rendered, true, JSON.stringify(extra));
    assert.equal(asked.length, 1, 'one target asked for a moving frame');
    const a = asked[0];
    assert.deepEqual([a.wPx, a.hPx, a.tier, a.dpr], [1600, 1200, tier, 2], `the target asked for ${JSON.stringify(extra)}`);
    assert.ok(a.travel >= 0.75, `the frame's travel is handed with it (${a.travel})`);
    assert.equal(res.drsScale, scale, 'the frame is laid at the target\'s scale');
    assert.equal(res.pxPerCss, 2 * scale);
  }
  // (a frame at rest asks for no target)
  asked.length = 0;
  assert.equal(frame({ motion: null, drsTier: 2 }).rendered, true);
  assert.equal(asked.length, 0);
  assert.deepEqual(tape.refusals, []);
});

test('chain-gl\'s shutter lays the picture by the chart the frame is in: its size, its turn and its zoom, or the place and radius handed to it', () => {
  resetFlags();
  const { tape, canvas } = tapeContext();
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  let chain;
  try { chain = createChainGL({ parentElement: null }); } finally { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; }
  assert.ok(chain && chain.isReady(), 'chain-gl on the recording context');
  const W = 900, H = 700, motion = { kind: 'H', X: { k: 0.05, br: 0.4, bi: 0.2 }, open: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 };
  // (the blur pass of a chart: uRect is [cx, H - cy, Rpx, 0] of the geometry it lays the picture by, and the
  // half-plane's and Klein's pass also has uUhp, [H - y0, S, cos, sin]; the disc's fast pass has none)
  const laid = (opts) => {
    const from = tape.lines.length;
    assert.equal(chain.blurCanvas2D({ paintMesh: () => true, W, H, dpr: 2, kind: 'H', motion, ...opts }), true, JSON.stringify(opts));
    const of = (name) => {
      const line = tape.lines.slice(from).find((l) => l.includes(`uniform4f(${name}@`));
      return line ? line.replace(/^.*?, /, '').replace(/\)$/, '').split(', ') : null;
    };
    return { rect: of('uRect'), uhp: of('uUhp') };
  };
  for (const [chart, a, zoom] of [['uhp', 0.4, 1], ['uhp', 0.4, 2.5], ['uhp', 0, 0.5], ['klein', 0, 3], ['disc', 0, 1.7]]) {
    const G = chartGeom(chart, W, H, a, zoom);
    const got = laid({ chart, uhpAngle: a, zoom });
    assert.deepEqual(got.rect, [G.cx, H - G.cy, G.Rpx, 0].map(fnum), `${chart} at zoom ${zoom}: the picture's place and radius`);
    if (chart === 'disc') assert.equal(got.uhp, null);
    else assert.deepEqual(got.uhp, [H - G.y0, G.S, G.cosA, G.sinA].map(fnum), `${chart} at zoom ${zoom}: the half-plane's foot and scale`);
  }
  assert.notDeepEqual(laid({ chart: 'uhp', uhpAngle: 0, zoom: 2 }).uhp, laid({ chart: 'uhp', uhpAngle: 0, zoom: 1 }).uhp, 'the zoom moves the half-plane');
  // (a place and a radius handed stand in place of the chart's own; the rest is the chart's, at the zoom)
  const G = chartGeom('klein', W, H, 0, 2);
  const got = laid({ chart: 'klein', uhpAngle: 0, zoom: 2, cx: 400, cy: 300, Rpx: 250 });
  assert.deepEqual(got.rect, ['400', String(H - 300), '250', '0']);
  assert.deepEqual(got.uhp, [H - G.y0, G.S, G.cosA, G.sinA].map(fnum));
  assert.deepEqual(tape.refusals, []);
});

test('ff elementary band rims preserve floor === deep > 0 so pebbles keep separated strands', () => {
  const m = makeModel(parseSignature('ff'));
  const r = rims(m, { make: (spec) => spec });
  const bands = Object.values(r || {}).filter((x) => x && x.kind === 'band');
  assert.ok(bands.length > 0, 'ff produces elementary band rims');
  for (const b of bands) {
    assert.ok(b.deep > 0, `ff band deep > 0 (got ${b.deep})`);
    assert.equal(b.floor, b.deep, 'ff band floor equals deep so pebbles separate around waist');
  }
});

test('o torus Pebbles assigns 4-coset sublattice colors with 0 touching same-color pebbles across len and twist', () => {
  const m0 = makeModel(parseSignature('o'));
  const peb = printOf(m0, [0, 0], 'pebbles');
  assert.ok(Array.isArray(peb[0].cosetColors) && peb[0].cosetColors.length === 4, 'o torus pebble has 4 cosetColors');
  assert.equal(new Set(peb[0].cosetColors).size, 4, '4 cosetColors are distinct');
  for (const len of [0.8, 1.5, 3.0, 5.0]) {
    for (const tw of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const m = makeModel(parseSignature('o'));
      const sc = sceneEuclid({ key: 'o', len, tw, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, 9);
      const pebO = printOf(m, [0, 0], 'pebbles');
      const poly0 = pebO[0].find((p) => p && p.look === 'fill') || pebO[0][0];
      const maxR = Math.max(...poly0.map((q) => Math.hypot(q[0], q[1])));
      const cones = sc.cones.filter((c) => c.f === 0);
      assert.ok(cones.length >= 16, `o/${len}/${tw} populates lattice`);
      // Two pebbles touch iff their Voronoi regions share an edge (every neighbor is closer than 2*maxR + eps)
      for (let i = 0; i < cones.length; i++) {
        for (let j = i + 1; j < cones.length; j++) {
          const d = Math.hypot(cones[i].p[0] - cones[j].p[0], cones[i].p[1] - cones[j].p[1]);
          // Also check Euclidean Voronoi adjacency: no midpoint witness closer than midpoint
          if (d <= 2.02 * maxR) {
            const mx = 0.5 * (cones[i].p[0] + cones[j].p[0]), my = 0.5 * (cones[i].p[1] + cones[j].p[1]);
            const halfSq = 0.25 * d * d - 1e-6;
            const voronoiNeighbor = !cones.some((c, k) => k !== i && k !== j && ((c.p[0] - mx) ** 2 + (c.p[1] - my) ** 2) < halfSq);
            if (voronoiNeighbor) {
              assert.notEqual(cones[i].coset, cones[j].coset, `o/${len}/${tw}: Voronoi-adjacent pebbles must not share coset (${cones[i].coset})`);
            }
          }
        }
      }
    }
  }
});

test('spherical sparse pebbles (including 33) assign proper multi-color stones with 0 touching same-color pairs', () => {
  const apply3 = (M, p) => [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
    M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
  ];
  const det3 = (M) => (
    M[0] * (M[4] * M[8] - M[5] * M[7])
    - M[1] * (M[3] * M[8] - M[5] * M[6])
    + M[2] * (M[3] * M[7] - M[4] * M[6])
  );
  for (const sig of ['1', '*', 'x', '22', '33', '44', '*33', '3*', '3x']) {
    const m = makeModel(parseSignature(sig));
    const peb = printOf(m, null, 'pebbles');
    const sc = scene(m, 1);
    const byF = Array.from({ length: peb.length }, () => []);
    for (const c of sc.cones) if (c.f >= 0 && c.f < peb.length) byF[c.f].push(c);
    for (const r of sc.rims || []) if (r.f >= 0 && r.f < peb.length) byF[r.f].push(r);

    const stones = [];
    for (let f = 0; f < peb.length; f++) {
      const got = peb[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const at = byF[f];
      for (const poly of strands) {
        if (!poly || poly.look !== 'fill') continue;
        let sx = 0, sy = 0, sz = 0;
        for (const p of poly) { sx += p[0]; sy += p[1]; sz += p[2]; }
        const sl = Math.hypot(sx, sy, sz) || 1;
        const c0 = [sx / sl, sy / sl, sz / sl];
        let rad = 0;
        for (const p of poly) rad = Math.max(rad, Math.acos(Math.max(-1, Math.min(1, p[0] * c0[0] + p[1] * c0[1] + p[2] * c0[2]))));
        const uCol = poly.color || COLORS[f];
        const fCol = poly.flipColor || got.flipColor || uCol;
        for (const c of at) {
          const cw = c.T ? apply3(c.T, c0) : c0;
          const col = (c.T && det3(c.T) < 0) ? fCol : uCol;
          stones.push({ p: cw, rad, col });
        }
      }
    }
    assert.ok(stones.length > 0, `${sig} emits fill stones`);
    if (sig === '33') {
      assert.ok(new Set(stones.map((s) => s.col)).size >= 4, '33 uses >= 4 distinct pebble colors');
    }
    for (let i = 0; i < stones.length; i++) {
      for (let j = i + 1; j < stones.length; j++) {
        const d = Math.acos(Math.max(-1, Math.min(1, stones[i].p[0] * stones[j].p[0] + stones[i].p[1] * stones[j].p[1] + stones[i].p[2] * stones[j].p[2])));
        if (d < 0.01) continue;
        if (d <= (stones[i].rad + stones[j].rad) * 1.15) {
          assert.notEqual(stones[i].col, stones[j].col, `${sig}: touching pebbles at dist ${d.toFixed(3)} share ${stones[i].col}`);
        }
      }
    }
  }
});

test('on a round surface a pebble has one colour wherever the group brings it, so that the closed shape has every one of them whole', () => {
  const by = (M, p) => [0, 3, 6].map((r) => M[r] * p[0] + M[r + 1] * p[1] + M[r + 2] * p[2]);
  const det = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
  const across = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]], word = (p) => p.map((v) => Math.round(v * 1e3) + 0).join();
  let glides = 0;
  for (const sig of ['x', '2x', '3x', '4x', '5x', '6x', '9x', '22', '33', '44', '55', '66', '99', '(12)(12)', '(20)(20)', '*', '*22', '*55', '2*', '3*', '5*', '8*']) {
    const m = makeModel(parseSignature(sig)), peb = printOf(m, null, 'pebbles'), sc = scene(m, 1), copies = [...sc.cones, ...(sc.rims || [])], ink = new Map();
    peb.forEach((got, f) => { for (const s of got) if (s.look === 'fill') {
      const c = [0, 1, 2].map((k) => s.reduce((a, p) => a + p[k], 0)), l = Math.hypot(...c), at = c.map((v) => v / l);
      for (const { T } of copies.filter((x) => x.f === f)) { const w = word(by(T, at)), col = det(T) < 0 ? s.flipColor || s.color : s.color; assert.equal(ink.get(w)?.col ?? col, col, `${sig}: one stone in two colours`); ink.set(w, { col, at: by(T, at) }); }
    } });
    // (the motions of the group: from one copy of a feature to another. One that turns the globe over is asked too where the surface has one side, and no mirror)
    const motions = copies.flatMap((a) => copies.filter((b) => b.f === a.f && b !== a).map((b) => { const inv = across(a.T); return [0, 1, 2].flatMap((r) => [0, 1, 2].map((k) => b.T[3 * r] * inv[k] + b.T[3 * r + 1] * inv[3 + k] + b.T[3 * r + 2] * inv[6 + k])); })).filter((g) => det(g) > 0 || sig.endsWith('x'));
    glides += motions.filter((g) => det(g) < 0).length;
    for (const g of motions) for (const { col, at } of ink.values()) assert.equal(ink.get(word(by(g, at)))?.col, col, `${sig}: a stone that the group brings elsewhere has another colour there`);
  }
  assert.ok(glides > 20, `${glides} glides`);
});

test('hyperbolic mirror-adjacent Pebbles (3*4, 4*3, 2*32, 22*i) tag flipColor while disjoint 237/23* leave it null', () => {
  for (const sig of ['3*4', '4*3', '2*32', '22*i']) {
    const m = makeModel(parseSignature(sig));
    const peb = printOf(m, {}, 'pebbles');
    const arr = Object.values(peb);
    assert.ok(arr.some((e) => e && e.flipColor), `${sig} tags flipColor on mirror-adjacent cone sites`);
  }
  for (const sig of ['237', '3333', '23*', '33*']) {
    const m = makeModel(parseSignature(sig));
    const peb = printOf(m, {}, 'pebbles');
    const arr = Object.values(peb);
    assert.ok(arr.every((e) => !e || !e.flipColor), `${sig} leaves flipColor null`);
  }
});

test('it is told of a list of strands whether a mirror image has other colours', () => {
  const of = (sig, kind = 'pebbles') => { const m = makeModel(parseSignature(sig)); return turnsInk(Object.values(printOf(m, m.kind === 'H' ? {} : null, kind))); };
  for (const sig of ['3*3', '2*22', '3*4', '22*i', '32*3', '*', '3*', '**', '22x']) assert.ok(of(sig), sig);
  for (const sig of ['oo', '237', '23*', '442', '33', '3x', 'x']) assert.ok(!of(sig), sig);
  assert.ok(!turnsInk(null) && !turnsInk([]) && !turnsInk([null]));
});

test('bandPebbles (**, 22x, ii, 22i) alternates strand colors without setting entry.flipColor', () => {
  for (const sig of ['**', '22x', 'ii', '22i']) {
    const m = makeModel(parseSignature(sig));
    const peb = printOf(m, m.kind === 'H' ? {} : [0, 0], 'pebbles');
    const bandEntries = (Array.isArray(peb) ? peb : Object.values(peb)).filter((e) => e && e.bandStones);
    assert.ok(bandEntries.length > 0, `${sig} has bandStones entries`);
    for (const e of bandEntries) {
      assert.equal(e.flipColor, undefined, `${sig} preserves undefined entry.flipColor`);
      const strandCols = new Set(e.map((s) => s.color).filter(Boolean));
      assert.ok(strandCols.size >= 2, `${sig} alternates >= 2 distinct colors along band stones`);
    }
  }
});

test('all 2D and WebGL2 pebble painters agree across o, hyperbolic 3*4, and spherical 33', () => {
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = makeMockPath2D();
  try {
    const palette = COLORS.slice(0, 6);
    const makePaintFrame2D = (kind, m, sc, collar, chart) => {
      const n = collar.length;
      const byF = Array.from({ length: n }, () => []);
      for (const c of sc.cones || []) if (c.f >= 0 && c.f < n) byF[c.f].push(c);
      return {
        o: { kind, collar, colors: palette, model: m, sel: {}, marks: false },
        G: { cx: 320, cy: 240, Rpx: 200 }, W: 640, H: 480, cx: 320, cy: 240, Rpx: 200,
        scaleE: 90, zoom: 1, chart, uhpAngle: 0,
        isUhp: chart === 'uhp', isKlein: chart === 'klein', isDisc: chart === 'disc',
        chartScale: 90, baseS: 90, baseR: 200, collarWmax: (poly) => (poly.wmax || 11),
        dark: true, ground: '#0b0c10', edge: '#1d1d24', ink: '#d6deeb',
        isFluid: false, over: false, marksOff: true, lod: 0, fastLod: false,
        sc, n, byF, selC: new Set(), selK: new Set(), RIB: 0.075,
        conesShown: [], linesShown: [], segsShown: [], glidesShown: [], idealShown: [],
        funnels: null, showRungs: false, usedGL: false, glWeave: false, glCommas: false,
        glDrewCones: false, glDrewLines: false, glDrewSegs: false, glDrewIdeal: false, hasRingOrder: false,
        commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 },
        tags: { list: [], fresh: false, picked: true, force: false },
      };
    };

    {
      const m = makeModel(parseSignature('o'));
      const sc = scene(m, 9);
      const peb = printOf(m, [0, 0], 'pebbles');
      assert.equal(canRenderDomainGL({ kind: 'E', chart: 'plane', collar: peb, model: m }, { checkFlags: false }), false, 'o pebbles route to chain-gl (cosetColors)');

      const m2d = makeMockCanvas2D();
      createDiscPaint2D(null).paintPattern(m2d.ctx, makePaintFrame2D('E', m, sc, peb, 'plane'));
      for (const c of peb[0].cosetColors) assert.ok(m2d.fills.includes(c), `disc-paint-2d paints coset ${c} on o`);

      const meuc = makeMockCanvas2D();
      createEuclidDrawer(null)(meuc.ctx, {
        euclidGeom: euclidChartGeom('proj', 640, 480, { zoom: 1, scaleE: 90 }),
        W: 640, H: 480, kind: 'E', colors: palette, n: peb.length, orders: [], collar: peb, scene: sc,
        dark: true, ground: '#0b0c10', edge: '#1d1d24', ink: '#d6deeb', marksOff: true,
      });
      for (const c of peb[0].cosetColors) assert.ok(meuc.fills.includes(c), `euclid-draw proj paints coset ${c} on o`);

      const fillColors = [];
      const commaProg = { prog: { id: 'comma' }, u: { uSize: 1, uCenter: 2, uRpx: 3, uDpr: 4, uColor: 5 } };
      const ribbonProg = { prog: { id: 'ribbon' }, u: { uSize: 1, uCenter: 2, uRpx: 3, uDpr: 4, uRib2: 5, uWmax: 6, uPass: 7, uColor: 8 } };
      let curProg = null;
      const mockGl = {
        ARRAY_BUFFER: 0x8892, TRIANGLES: 4, TRIANGLE_STRIP: 5,
        bindBuffer() {}, bufferSubData() {}, bindVertexArray() {},
        useProgram(p) { curProg = p; }, uniform1f() {}, uniform2f() {}, drawArraysInstanced() {},
        uniform4f(loc, r, g, b) {
          if (curProg === commaProg.prog && loc === commaProg.u.uColor) fillColors.push([+r.toFixed(4), +g.toFixed(4), +b.toFixed(4)]);
        },
      };
      const byF = [sc.cones.filter((c) => c.f === 0)];
      drawRibbonsLayer({
        gl: mockGl, commaP: commaProg, ribbonP: ribbonProg, dotP: ribbonProg,
        instBuf: new Float32Array(256 * 9), tinyInstBuf: new Float32Array(256 * 9), midInstBuf: new Float32Array(256 * 9), loInstBuf: new Float32Array(256 * 9),
        instVbo: {}, tinyInstVbo: {}, midInstVbo: {}, loInstVbo: {},
        _strandCounts: { tinyCount: 0, midCount: 0, loCount: 0, hiCount: 0 },
        ensureInstCap(cnt) { if (cnt * 9 > this.instBuf.length) { this.instBuf = new Float32Array(cnt * 9); this.loInstBuf = new Float32Array(cnt * 9); } },
        setChartUniforms() {}, bindCommaInstAttrib() {}, bindInstAttrib() {},
        ribbonWmax: (poly, z) => (poly.wmax || 11.0) * z, strandWmaxPad: (poly, z) => (poly.wmax || 11) * z,
        getFillPolyEntry: () => ({ slot: { vertCount: 12 }, maxExtent: 2 }),
        getPolyEntry: () => ({ collapsed: false, lo: { vertCount: 12 }, hi: null, maxExtent: 2 }),
      }, {
        collar: peb, n: 1, byF, rimByF: null, isEuclid: true, isDisc: false, isUhp: false, isKlein: false,
        lod: 0, useBlur: false, useCull: false, colors: palette, sharpLinear: false, edgeRgb: parseHexRgb('#1d1d24'),
        selC: new Set(), hiCol: [1, 0.8, 0, 0.95], W: 640, H: 480, G: { cx: 320, cy: 240, Rpx: 200 }, chartRpx: 200, fboDpr: 1, scaleE: 90, pen: 1, zWmax: 1, ribbon: 0.075, levelGap: 0, sceneR: 8,
      });
      assert.equal(new Set(fillColors.map((x) => x.join(','))).size >= 4, true, 'chain-gl draws all 4 coset colors on o');
    }

    {
      const m = makeModel(parseSignature('3*4'));
      const sc = scene(m, 5.2);
      const pebObj = printOf(m, {}, 'pebbles');
      const peb = featuresOf(m).map((f) => pebObj[f.key] || null);
      assert.equal(canRenderDomainGL({ kind: 'H', chart: 'disc', collar: peb, model: m }, { checkFlags: false }), false, '3*4 pebbles route to chain-gl (flipColor)');
      const flipFeat = peb.findIndex((e) => e && e.flipColor);
      assert.ok(flipFeat >= 0);

      const m2d = makeMockCanvas2D();
      createDiscPaint2D(null).paintPattern(m2d.ctx, makePaintFrame2D('H', m, sc, peb, 'disc'));
      assert.ok(m2d.fills.includes(peb[flipFeat].flipColor), 'disc-paint-2d paints H flipColor on 3*4');
    }

    {
      const m = makeModel(parseSignature('33'));
      const peb = printOf(m, null, 'pebbles');
      const sc = scene(m, 1);
      const optsS = {
        kind: 'S', colors: palette, names: null, orders: [3, 3], collar: peb, scene: sc,
        dark: true, ground: '#0b0c10', edge: '#1d1d24', ink: '#d6deeb', zoom: 1,
      };
      const helpers = { ground: '#0b0c10', edge: '#1d1d24', ink: '#d6deeb', dark: true, isFluid: false, marksOff: true, roundOutline: (p) => p, commaStats: { round: 0, plain: 0 }, markStats: { dots: 0 } };

      const mGlobe = makeMockCanvas2D();
      createSpherePainter(null).paintSphereGlobe(mGlobe.ctx, {
        o: optsS, scS: sc, viewS: [1, 0, 0, 0, 1, 0, 0, 0, 1], nS: peb.length,
        W: 640, H: 480, cx: 320, cy: 240, Rpx: 200, collarWmax: () => 11,
        dark: true, ground: '#0b0c10', edge: '#1d1d24', ink: '#d6deeb',
        isFluid: false, marksOff: true, commaStats: { round: 0, plain: 0 }, markStats: { dots: 0 },
      });
      assert.ok(new Set(mGlobe.fills).size >= 4, `paintSphereGlobe paints >= 4 colors on 33 (got ${new Set(mGlobe.fills).size})`);

      const mStereo = makeMockCanvas2D();
      createSphereDrawer(null)(mStereo.ctx, sphereChartGeom('stereo', 640, 480, [0, 0], 1), optsS, helpers);
      assert.ok(new Set(mStereo.fills).size >= 4, `drawStereo paints >= 4 colors on 33 (got ${new Set(mStereo.fills).size})`);

      const mPeirce = makeMockCanvas2D();
      createSphereDrawer(null)(mPeirce.ctx, sphereChartGeom('peirce', 640, 480, [0, 0], 1), optsS, helpers);
      assert.ok(new Set(mPeirce.fills).size >= 4, `drawPeirce paints >= 4 colors on 33 (got ${new Set(mPeirce.fills).size})`);
    }
  } finally {
    if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
  }
});
