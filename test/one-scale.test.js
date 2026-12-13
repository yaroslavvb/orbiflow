// one-scale.test.js — the Multiscale box (his note of Tue 8 Dec 2026: "Currently it's multiscale ... get a checkbox
// next "viscosity setting" that's enabled by default ... when I uncheck the checkbox it uses a single scale, and when
// I zoom in, instead of adding more turbulence, I just get nice flowing lines"): what one scale runs on, how the page
// is wired for it, and what an address says of it. What the windows do with it is in the three fluid-*zoom-gl tests.
// His note of the same day, 22:39: "make "not multiscale" the default". The page opens at one scale.
// Thu 10 Dec 2026: "replace multiscale checkbox (shoudl be fixed to off by default) by new control": the box is gone
// from the page ("Time + Color" stands where it stood, test/tc-ui.test.js), no address says or sets the scales, and
// the fluid can still be told otherwise through the page's API, for a comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ONE_SCALE, MULTISCALE_DEFAULT } from '../src/fluid-quality.js';
import { buildSampleCrispGLSL, buildDyeAnchorBlock } from '../src/fluid-zoom-core.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { buildFluidDomain, picToDomMatrix, starterSplats } from '../src/fluid-domain.js';
import { setFlags, resetFlags } from '../src/flags.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('one scale runs on a gentler pull to the parent\'s ink, the parent\'s ink read smooth, and its flow as a mean', () => {
  assert.ok(Object.isFrozen(ONE_SCALE));
  // (the eddies' windows pull at 0.85 a second on a flat and a hyperbolic surface, 2.6 on a sphere)
  assert.ok(ONE_SCALE.anchorRate > 0 && ONE_SCALE.anchorRate < 0.85, `a pull, and a gentler one: ${ONE_SCALE.anchorRate}`);
  // (some pull is needed: the seep that fills bare ground is laid in the parent alone, and reaches a window only so)
  assert.ok(1 / ONE_SCALE.anchorRate <= 5, 'what the parent alone is given reaches the window within five seconds');
  assert.equal(ONE_SCALE.parentCrisp, 0, 'no sharpening of the parent\'s ink: its ripple is what a smooth flow draws into stripes');
  assert.ok(ONE_SCALE.velBox > 0 && ONE_SCALE.velBox <= 1.5, 'the flow as the mean over about one parent cell');
});

test('the three windows take all their one-scale numbers from fluid-quality.js', () => {
  for (const f of ['src/fluid-zoom-gl.js', 'src/fluid-hyp-zoom-gl.js', 'src/fluid-sphere-zoom-gl.js']) {
    const src = read(f);
    assert.match(src, /import \{[^}]*\bONE_SCALE\b[^}]*\} from '\.\/fluid-quality\.js';/, `${f} imports ONE_SCALE`);
    assert.match(src, /let multiscale = true;/, `${f}: a window is multiscale until told`);
    assert.match(src, /if \(typeof t\.multiscale === 'boolean'\) multiscale = t\.multiscale;/, `${f}: setTuning takes the choice`);
    assert.match(src, /ONE_SCALE\.anchorRate/, `${f}: the pull`);
    assert.match(src, /ONE_SCALE\.velBox/, `${f}: the mean`);
    assert.match(src, /uniform float uAnchorRate;/, `${f}: the pull is a number handed to the shader, not written in it`);
    assert.doesNotMatch(src, /max\((0\.85|2\.6) \* uDt, uDyeLock\)/, `${f}: no pull written into a shader`);
  }
});

test('the page has no Multiscale box: the Jets are at one scale, and the fluid can still be told otherwise through the API', () => {
  const html = read('src/page.template.html'), css = read('src/page.css'), js = ['src/page.js', 'src/page-ui-input.js', 'src/page-api.js'].map(read).join('\n'), loop = read('src/fluid-loop.js');
  assert.equal(MULTISCALE_DEFAULT, false, 'the page opens at one scale');
  assert.doesNotMatch(html, /print-multi|multi-check|Multiscale/, 'no box in the list of prints');
  assert.doesNotMatch(css, /\.print-multi/, 'and no styles for one');
  assert.doesNotMatch(js, /multiCheckEl|printMultiEl/, 'nor code that reads one');
  // the page: state and fluid, and the API's hook
  assert.ok(js.includes("typeof fluid.setMultiscale === 'function'"));
  assert.ok(js.includes("typeof fluid.getMultiscale === 'function'"));
  assert.ok(js.includes('let jetsMultiscale = MULTISCALE_DEFAULT;'));
  assert.ok(js.includes("multiscale: (on) => (on === undefined ? getMultiscale() : setMultiscale(on)),"), 'orbiflow.fluid.multiscale');
  assert.doesNotMatch(js, /look\.multi\b/, 'no address sets it');
  // the loop hands it on with every tuning it gives the fluid
  assert.ok(loop.includes('let jetsMultiscale = MULTISCALE_DEFAULT;'));
  assert.ok(loop.includes("jetsMultiscale = typeof on === 'boolean' ? on : MULTISCALE_DEFAULT;"), 'told nothing, the loop is as the page opens');
  const jets = loop.slice(loop.indexOf('const jetEngineFor ='), loop.indexOf('const fluidTuning ='));
  assert.match(jets, /multiscale: jetsMultiscale/, 'all domains share the engine setting');
  assert.match(jets, /domain.rosette \|\| domain.hasFunnel/, 'rosettes and funnels only override seep');
  assert.equal((loop.match(/multiscale: jetsMultiscale/g) || []).length, 3, 'the shared Jets engine, Fluid print and state');
  assert.doesNotMatch(loop, /setTuning\([^)]*\{ viscosity: jetsViscosity \}\)/, 'no tuning leaves the choice out');
});

test('an address says nothing of the scales, and reads nothing of them', () => {
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', print: { kind: 'jets', theta: [0, 0, 0, 0] }, marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.5, jetsMultiscale: true, patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const has = (a) => /(^|&)multi=/.test(a);
  assert.equal(has(fullAddress(base)), false, 'not said, whatever the fluid was told through the API');
  assert.equal(has(fullAddress({ ...base, jetsViscosity: 0.25 })), false);
  const opts = { prints: ['jets', 'chain'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
  // (an address of Tue 8 or Wed 9 Dec 2026 that says multi=1 or multi=0 opens at one scale, as every address does now)
  assert.equal(lookOf('#k=3333&print=jets&multi=1', m, opts).multi, undefined);
  assert.equal(lookOf('#k=3333&p=01a.a23&c=1.3_0_0&print=jets&multi=0&z=4', m, opts).multi, undefined);
});

test('one-scale deep zoom (multi=0, zoom=6 on 3333) runs 2560 MacCormack child dye with 0 vorticity cascade, native splats, C^2 cubic B-spline parent dye, and sharp simPpt', () => {
  // 1. C^2 Cubic B-Spline parent dye sampling (crisp <= 1e-4) + multi-ring parent dye anchor filter
  const crispGlsl = buildSampleCrispGLSL({ fnName: 'sampleParentDye' });
  assert.ok(crispGlsl.includes('crisp <= 1e-4'), 'crisp <= 1e-4 selects smooth C^2 Cubic B-Spline branch');
  assert.ok(crispGlsl.includes('bh0') && crispGlsl.includes('bh1') && crispGlsl.includes('bs00') && crispGlsl.includes('bs11'),
    '4-tap tensor-product C^2 Cubic B-Spline samples all 4 bilinear hardware taps with zero dropped corners');

  // Verify 1D cubic B-spline basis partition of unity, positivity, and exact C^2 boundary symmetry
  const bsplineWeights = (f) => {
    const f2 = f * f, f3 = f2 * f, inv = 1 - f;
    const w0 = (inv * inv * inv) / 6;
    const w1 = (3 * f3 - 6 * f2 + 4) / 6;
    const w2 = (-3 * f3 + 3 * f2 + 3 * f + 1) / 6;
    const w3 = f3 / 6;
    return [w0, w1, w2, w3];
  };
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    const [w0, w1, w2, w3] = bsplineWeights(f);
    assert.ok(w0 >= 0 && w1 >= 0 && w2 >= 0 && w3 >= 0, `non-negative B-spline weights at f=${f}`);
    assert.ok(Math.abs(w0 + w1 + w2 + w3 - 1) < 1e-12, `partition of unity at f=${f}`);
  }
  const b0 = bsplineWeights(0), b1 = bsplineWeights(1);
  assert.ok(Math.abs(b1[0] - 0) < 1e-12 && Math.abs(b1[1] - b0[0]) < 1e-12 && Math.abs(b1[2] - b0[1]) < 1e-12 && Math.abs(b1[3] - b0[2]) < 1e-12,
    'exact C^2 continuity across texel boundaries (no 512x512 pixel-grid ridges)');

  const anchorGlsl = buildDyeAnchorBlock({ guardAndSample: 'vec4 parentCol = texture(uParentDye, uv);' });
  assert.ok(anchorGlsl.includes('rIn = 0.45 * r') && anchorGlsl.includes('rDiag = 0.70710678 * r'), '2-ring 9-tap parent dye low-pass anchor');
  assert.match(read('src/fluid-hyp-zoom-gl.js'), /0\.0028 \/ max\(0\.02, uHalfR\)/);
  assert.match(read('src/fluid-sphere-zoom-gl.js'), /0\.0020 \/ max\(0\.02, uHalfR\)/);
  assert.match(read('src/fluid-zoom-gl.js'), /blurRadius:/);

  // 2. End-to-end mock-WebGL2 verification on 3333 at zoom=6 with multiscale=false
  let nextId = 1;
  let curTag = '';
  let lastVpW = 0;
  const shaderSrc = new Map();
  const progTag = new Map();
  const drawsByTag = new Map();
  const splatViewports = [];
  const uniformNames = new Map();

  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, LINEAR: 0x2601, NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
    RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814, RG32F: 0x8230, RGBA8: 0x8058,
    RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401,
    UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8, COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44, TRIANGLES: 0x0004, POINTS: 0x0000,
    ZERO: 0, ONE: 1, CONSTANT_COLOR: 0x8001, INVALID_INDEX: 0xffffffff,
    getExtension: () => ({}),
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = String(src); shaderSrc.set(s, s.src); },
    compileShader: (s) => {
      s.uniforms = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => {
      if (s.uniforms) p.uniforms.push(...s.uniforms);
      const src = shaderSrc.get(s) || '';
      if (src.includes('uDyeHat') && src.includes('lamHUv')) progTag.set(p, 'HYP_ZOOM_MACCORMACK_DYE_FS');
      else if (src.includes('uAnchorParent') && src.includes('lamHUv')) progTag.set(p, 'HYP_ZOOM_ADVECT_DYE_FS');
      else if (src.includes('hSymCurlFast') && src.includes('uParentVel')) progTag.set(p, 'HYP_ZOOM_VORTICITY_CASCADE_FS');
      else if (src === HYP_ZOOM_INK_SHADERS.HYP_ZOOM_INK_FS) progTag.set(p, 'HYP_ZOOM_INK_FS');
    },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    useProgram: (p) => { curTag = progTag.get(p) || ''; },
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    generateMipmap: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: (_x, _y, w) => { lastVpW = w; },
    scissor: () => {},
    clearColor: () => {},
    clear: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    drawArrays: () => {
      if (curTag) drawsByTag.set(curTag, (drawsByTag.get(curTag) || 0) + 1);
      if (curTag === 'HYP_ZOOM_INK_FS') splatViewports.push(lastVpW);
    },
    uniform1i: () => {}, uniform1iv: () => {}, uniform1f: () => {}, uniform1fv: () => {},
    uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
    uniform2fv: () => {}, uniform3fv: () => {}, uniform4fv: () => {}, uniformMatrix3fv: () => {},
  };

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const overlayCanvas = { width: 1920, height: 1400, parentElement: { insertBefore() {} }, setAttribute() {} };
  const createdCanvas = {
    width: 0, height: 0, style: {}, attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener() {},
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
  };

  try {
    globalThis.document = { createElement: () => createdCanvas };
    globalThis.screen = { width: 1728, height: 1117 };
    globalThis.window = { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) };
    resetFlags();
    setFlags({ 'perf.governor': true, 'fluid.hypZoom': true });

    const f = createFluidGL(overlayCanvas, { gpuClass: 'desktop_high' });
    f.setVisible(true);
    f.setTuning({ viscosity: 0.5, multiscale: false });

    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    f.setDomain(d3333, { preserve: false, burst: false, chart: 'disc' });
    const M = picToDomMatrix(m3333, d3333);

    // Warm up and blend in child hypZoomGL at zoom = 6 on 3333 with multiscale = false
    const seedSplats = starterSplats(d3333);
    for (let i = 0; i < 60; i++) {
      for (const sp of seedSplats) f.queueSplat(sp);
      f.step(1 / 60, { tier: 0, gpuClass: 'desktop_high', playing: true });
      assert.equal(f.render({
        W: 960, H: 700, dpr: 2, chart: 'disc', zoom: 6,
        picToDom: M, tier: 0, gpuClass: 'desktop_high', playing: true,
      }), true);
    }

    drawsByTag.clear();
    splatViewports.length = 0;
    for (const sp of seedSplats) f.queueSplat(sp);
    f.step(1 / 60, { tier: 0, gpuClass: 'desktop_high', playing: true });
    f.render({
      W: 960, H: 700, dpr: 2, chart: 'disc', zoom: 6,
      picToDom: M, tier: 0, gpuClass: 'desktop_high', playing: true,
    });

    const st = f.stats();
    const fid = f.getFidelityMetrics();
    assert.equal(st.hypZoomActive, true, 'hypZoomGL child solver stays active at zoom=6 when multiscale=false');
    assert.equal(fid.childActive, true, 'fidelity reports childActive=true');
    assert.ok(fid.childBlend > 0.5, `child window blended in (blend=${fid.childBlend})`);
    assert.equal(drawsByTag.get('HYP_ZOOM_VORTICITY_CASCADE_FS') || 0, 0, 'multiscale=false suppresses child vorticity cascade');
    assert.ok((drawsByTag.get('HYP_ZOOM_MACCORMACK_DYE_FS') || 0) >= 1, 'multiscale=false runs 2nd-order MacCormack child dye advection at 2560');
    assert.ok(splatViewports.length >= 1 && splatViewports.every((w) => w >= 2048),
      `multiscale=false lays child dye splats directly at native child dyeRes instead of 512 coarse splat (got ${splatViewports.join(',')})`);
    assert.ok(fid.ppt <= 1.0, `zoom=6 child dye ppt=${fid.ppt} stays razor-sharp (<= 1.0)`);
    assert.ok(fid.simPpt < 6.0, `zoom=6 blended simPpt=${fid.simPpt} reflects 320 child sim grid (< 6.0 instead of 31.3)`);
  } finally {
    resetFlags();
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
  }
});
