import test from 'node:test';
import assert from 'node:assert/strict';

import { cuspDepth, makeModel, parseSignature, pan, settle as settleModel, shift, featuresOf } from '../src/model.js';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import { CHARTS, chartGeom } from '../src/chart.js';
import { apply, det, dist, inv, rot, mul, tx } from '../src/hyp.js';
import { buildFluidDomain, picToDomMatrix, foldPoint } from '../src/fluid-domain.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { euclidChartsFor, euclidSubtype } from '../src/euclid-chart.js';
import { planPainter, settle } from '../src/plan-pattern.js';
import { planFlat } from '../src/plan-pane.js';
import { CARDS } from '../src/cards-data.js';
import { MARK_MAX, mirrorPen } from '../src/marks.js';
import { rims, scene } from '../src/pattern.js';
import { printOf, voronoiOutlineOf } from '../src/prints.js';
import { rimsMapToCollar } from '../src/page-scene.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { pick } from '../tools/lib/devices.mjs';
import { DOMAIN_MAX_WALLS, DOMAIN_H_VS, DOMAIN_H_FS, DOMAIN_E_VS, DOMAIN_E_FS, BAND_MOST, CUFF_MOST } from '../src/domain-gl-shaders.js';
import { DOMAIN_CACHE_SLOTS, DomainBakeCache, SWOLLEN, bakedSwell, buildDomainBakeKey, litBandsOf, packDomainWalls, computeEuclidBakeMetrics, canRenderDomainGL, computeHypBakeZoom, FAR_TEXELS, farTexels } from '../src/domain-bake.js';
import { foldStepsForDomain, createDomainGLPass } from '../src/domain-gl.js';
import { atlasStretch, bearsTo, fieldBandsOf, fieldLinesOf, bandLaw, marksLook, worn } from '../src/domain-cell.js';
import { computeHypSampleAndJacobian, computeEuclidSampleAndJacobian } from './support/domain-gl-reference.js';

function relDiff2(a, b) {
  const num = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const den = Math.max(1e-8, Math.hypot(a[0], a[1]), Math.hypot(b[0], b[1]));
  return num / den;
}

function metric2x2(dx, dy) {
  return [
    dx[0] * dx[0] + dx[1] * dx[1],
    dx[0] * dy[0] + dx[1] * dy[1],
    dy[0] * dy[0] + dy[1] * dy[1],
  ];
}

function createMockGL() {
  let nextId = 1;
  const deletedTextures = [];
  const deletedFbos = [];
  const deletedProgs = [];
  const deletedBufs = [];
  const texParams = [];
  const drawCalls = [];
  const uniform1fCalls = [];
  let mipmapCalls = 0;
  let contextLost = false;

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86,
    INVALID_INDEX: 0xffffffff,
    MAX_TEXTURE_SIZE: 0x0d33,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    CLAMP_TO_EDGE: 0x812f,
    SRGB8_ALPHA8: 0x8c43,
    RGBA8: 0x8058,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    FRAMEBUFFER: 0x8d40,
    READ_FRAMEBUFFER: 0x8ca8,
    DRAW_FRAMEBUFFER: 0x8ca9,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    COLOR_BUFFER_BIT: 0x4000,
    UNIFORM_BUFFER: 0x8a11,
    DYNAMIC_DRAW: 0x88e8,
    SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004,
    canvas: { width: 800, height: 800, addEventListener: () => {} },
    isContextLost: () => contextLost,
    setContextLost: (v) => { contextLost = v; },
    getParameter: (p) => {
      if (p === 0x0d33) return 4096;
      if (p === 0x84ff) return 16; // MAX_TEXTURE_MAX_ANISOTROPY_EXT
      return 0;
    },
    getExtension: (name) => (name === 'EXT_texture_filter_anisotropic'
      ? { TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff }
      : null),
    createProgram: () => ({ id: nextId++, uniforms: {} }),
    deleteProgram: (p) => { if (p) deletedProgs.push(p.id); },
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: () => {},
    linkProgram: (p) => {
      p.uniformNames = [
        'uBakeTex', 'uChart', 'uUhp', 'uCenter', 'uRpx', 'uDpr', 'uSize', 'uInvPxScale',
        'uPicToDom', 'uWallCount', 'uMaxFoldSteps', 'uInradiusCosh', 'uBakeSize', 'uBakeZoom',
        'uBakeLinear', 'uDstLinear', 'uOpaqueRim', 'uGroundLin', 'uGroundSrgb',
        'uScaleE', 'uVi0', 'uVi1', 'uInvLat', 'uE1', 'uE2', 'uBakeScaleRatio',
      ];
    },
    getProgramParameter: (p, pname) => {
      if (pname === 0x8b82) return true;
      if (pname === 0x8b86) return p.uniformNames.length;
      return 0;
    },
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: p.uniformNames[i] }),
    getUniformLocation: (p, name) => ({ prog: p.id, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    createBuffer: () => ({ id: nextId++ }),
    deleteBuffer: (b) => { if (b) deletedBufs.push(b.id); },
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: (t) => { if (t) deletedTextures.push(t.id); },
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: (t, p, v) => texParams.push([p, v]),
    texParameterf: (t, p, v) => texParams.push([p, v]),
    texImage2D: () => {},
    createRenderbuffer: () => ({}), bindRenderbuffer: () => {}, renderbufferStorage: () => {}, framebufferRenderbuffer: () => {}, deleteRenderbuffer: () => {},
    generateMipmap: () => { mipmapCalls++; },
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: (f) => { if (f) deletedFbos.push(f.id); },
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    disable: () => {},
    clearColor: () => {},
    clear: () => {},
    useProgram: () => {},
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    uniform1i: () => {},
    uniform1f: (loc, v) => { if (loc) uniform1fCalls.push([loc.name, v]); },
    uniform2f: () => {},
    uniform3f: () => {},
    uniform4f: () => {},
    uniformMatrix3fv: () => {},
    drawArrays: (mode, first, count) => drawCalls.push({ mode, first, count }),
    blitFramebuffer: () => {},
    _stats: () => ({
      deletedTextures, deletedFbos, deletedProgs, deletedBufs, texParams, drawCalls, mipmapCalls, uniform1fCalls,
    }),
  };
  return gl;
}

test('domain-gl flags register with expected defaults and overrides', () => {
  resetFlags();
  assert.equal(flag('domain.gl'), true);
  assert.equal(flag('domain.gl.aniso'), true);
  assert.equal(flag('domain.gl.bakeSize'), 2048);

  setFlags({ 'domain.gl.bakeSize': 512, 'domain.gl.aniso': false });
  assert.equal(flag('domain.gl.bakeSize'), 512);
  assert.equal(flag('domain.gl.aniso'), false);
  resetFlags();
});

test('hyperbolic analytic 2x2 Jacobian matches central finite differences in every chart', () => {
  const sigs = ['*238', '237', '*23∞', '3333', 'f*'];
  const charts = CHARTS;
  const W = 800, H = 800;

  for (const sig of sigs) {
    const m = makeModel(parseSignature(sig));
    pan(m, [0, 0], [0.24, -0.17]);
    shift(m, mul(rot(0.45), tx(0.35)));
    const domain = buildFluidDomain(m);
    assert.ok(domain, `domain built for ${sig}`);
    const p2d = picToDomMatrix(m, domain);
    assert.ok(p2d && p2d.M, `picToDom built for ${sig}`);

    for (const chart of charts) {
      const G = chartGeom(chart, W, H, chart === 'uhp' ? 0.35 : 0, 1.35);
      const testPts = chart === 'uhp'
        ? [[W * 0.5, G.y0 - G.S * 0.85], [W * 0.38, G.y0 - G.S * 0.55], [W * 0.62, G.y0 - G.S * 1.15]]
        : chart === 'band' ? [[W * 0.5, H * 0.5], [W * 0.31, H * 0.5 - G.S * 0.9], [W * 0.66, H * 0.5 + G.S * 1.1]]
        : [[W * 0.5, H * 0.5], [W * 0.5 + G.Rpx * 0.32, H * 0.5 - G.Rpx * 0.21], [W * 0.5 - G.Rpx * 0.52, H * 0.5 + G.Rpx * 0.41]];

      for (const pt of testPts) {
        const invPxScale = [0.5, 0.5]; // dpr = 2 simulation
        const eps = 1e-3;
        const c0 = computeHypSampleAndJacobian(pt, G, p2d.M, domain, 1024, 1.0, invPxScale);
        const pxP = computeHypSampleAndJacobian([pt[0] + eps, pt[1]], G, p2d.M, domain, 1024, 1.0, invPxScale);
        const pxM = computeHypSampleAndJacobian([pt[0] - eps, pt[1]], G, p2d.M, domain, 1024, 1.0, invPxScale);
        const pyP = computeHypSampleAndJacobian([pt[0], pt[1] + eps], G, p2d.M, domain, 1024, 1.0, invPxScale);
        const pyM = computeHypSampleAndJacobian([pt[0], pt[1] - eps], G, p2d.M, domain, 1024, 1.0, invPxScale);

        // Skip points accidentally straddling a Dirichlet wall within +/- eps
        if (pxP.steps !== pxM.steps || pyP.steps !== pyM.steps || pxP.parity !== pxM.parity || pyP.parity !== pyM.parity) {
          continue;
        }
        // Central finite difference in gl_FragCoord.xy (note FragCoord.x = pos.x / invPxScale[0], FragCoord.y = (H - pos.y) / invPxScale[1])
        const fdX = [
          ((pxP.uv[0] - pxM.uv[0]) / (2 * eps)) * invPxScale[0],
          ((pxP.uv[1] - pxM.uv[1]) / (2 * eps)) * invPxScale[0],
        ];
        const fdY = [
          ((pyP.uv[0] - pyM.uv[0]) / (2 * eps)) * (-invPxScale[1]),
          ((pyP.uv[1] - pyM.uv[1]) / (2 * eps)) * (-invPxScale[1]),
        ];

        assert.ok(relDiff2(c0.ddx, fdX) < 1e-4, `${sig} ${chart} ddx err: ${relDiff2(c0.ddx, fdX)}`);
        assert.ok(relDiff2(c0.ddy, fdY) < 1e-4, `${sig} ${chart} ddy err: ${relDiff2(c0.ddy, fdY)}`);
        // Parity / orientation sign check:
        // FragCoord and uv are both Y-up, so det([ddx, ddy]) has sign +parity!
        const jDet = c0.ddx[0] * c0.ddy[1] - c0.ddx[1] * c0.ddy[0];
        assert.equal(Math.sign(jDet), c0.parity, `${sig} ${chart} Jacobian sign matches parity ${c0.parity}`);
      }
    }
  }
});

test('analytic Jacobian metric tensor is continuous across Dirichlet wall seams while UV jumps', () => {
  const m = makeModel(parseSignature('*238'));
  const domain = buildFluidDomain(m);
  const p2d = picToDomMatrix(m, domain);
  const W = 800, H = 800;
  const G = chartGeom('disc', W, H, 0, 1.0);

  // Scan along a ray from center to find an exact wall crossing between two adjacent pixels
  let seamPt = null;
  for (let r = 10; r < G.Rpx * 0.9; r += 0.5) {
    const pA = [W * 0.5 + r, H * 0.5 + 0.3 * r];
    const pB = [W * 0.5 + r + 0.5, H * 0.5 + 0.3 * (r + 0.5)];
    const a = computeHypSampleAndJacobian(pA, G, p2d.M, domain, 1024, 1.0, [1, 1]);
    const b = computeHypSampleAndJacobian(pB, G, p2d.M, domain, 1024, 1.0, [1, 1]);
    if (a.steps !== b.steps || a.parity !== b.parity) {
      seamPt = { pA, pB, a, b };
      break;
    }
  }
  assert.ok(seamPt, 'found a Dirichlet wall crossing');
  const { a, b } = seamPt;
  // Verify metric tensor G = J^T J (which controls mipmap LOD & anisotropy!) is continuous across the seam
  const mA = metric2x2(a.ddx, a.ddy);
  const mB = metric2x2(b.ddx, b.ddy);
  const err0 = Math.abs(mA[0] - mB[0]) / Math.max(1e-10, mA[0]);
  const err1 = Math.abs(mA[1] - mB[1]) / Math.max(1e-8, Math.sqrt(mA[0] * mA[2]));
  const err2 = Math.abs(mA[2] - mB[2]) / Math.max(1e-10, mA[2]);
  assert.ok(err0 < 0.02 && err1 < 0.02 && err2 < 0.02, `metric continuous across wall seam: ${[err0, err1, err2]}`);

  // Confirm orientation-reversing wall reflection parity flipped on *238 mirror wall
  assert.notEqual(a.parity, b.parity, 'mirror wall flips orientation parity');
});

test('Euclidean analytic 2x2 Jacobian matches central finite differences on rotated/panned wallpapers', () => {
  const sigs = ['4*2', '*632', '3*3', '2222'];
  const W = 800, H = 800;
  for (const sig of sigs) {
    const m = makeModel(parseSignature(sig));
    pan(m, [0, 0], [0.75, -0.45]);
    // Also apply a nontrivial 2D rotation in st.view so Vi has off-diagonal terms
    const c = Math.cos(0.55), s = Math.sin(0.55);
    const V = m.st.view;
    m.st.view = [
      c * V[0] - s * V[3], c * V[1] - s * V[4], c * V[2] - s * V[5],
      s * V[0] + c * V[3], s * V[1] + c * V[4], s * V[2] + c * V[5],
      0, 0, 1,
    ];
    const domain = buildFluidDomain(m);
    assert.ok(domain && domain.kind === 'E', `E domain built for ${sig}`);
    const p2d = picToDomMatrix(m, domain);
    const { bakeScaleE } = computeEuclidBakeMetrics(domain, 1024);
    const G = { cx: W / 2, cy: H / 2, scaleE: 140 };
    const pos = [W * 0.37, H * 0.61];
    const invPxScale = [0.5, 0.5];
    const eps = 1e-3;
    const c0 = computeEuclidSampleAndJacobian(pos, G, p2d.Vi, domain, 1024, bakeScaleE, invPxScale);
    const pxP = computeEuclidSampleAndJacobian([pos[0] + eps, pos[1]], G, p2d.Vi, domain, 1024, bakeScaleE, invPxScale);
    const pxM = computeEuclidSampleAndJacobian([pos[0] - eps, pos[1]], G, p2d.Vi, domain, 1024, bakeScaleE, invPxScale);
    const pyP = computeEuclidSampleAndJacobian([pos[0], pos[1] + eps], G, p2d.Vi, domain, 1024, bakeScaleE, invPxScale);
    const pyM = computeEuclidSampleAndJacobian([pos[0], pos[1] - eps], G, p2d.Vi, domain, 1024, bakeScaleE, invPxScale);

    const fdX = [((pxP.uv[0] - pxM.uv[0]) / (2 * eps)) * invPxScale[0], ((pxP.uv[1] - pxM.uv[1]) / (2 * eps)) * invPxScale[0]];
    const fdY = [((pyP.uv[0] - pyM.uv[0]) / (2 * eps)) * (-invPxScale[1]), ((pyP.uv[1] - pyM.uv[1]) / (2 * eps)) * (-invPxScale[1])];
    assert.ok(relDiff2(c0.ddx, fdX) < 1e-6, `${sig} E ddx match`);
    assert.ok(relDiff2(c0.ddy, fdY) < 1e-6, `${sig} E ddy match`);
  }
});

test('DomainBakeCache enforces 8-slot LRU eviction and cleanup callbacks', () => {
  const evicted = [];
  const cache = new DomainBakeCache(8, (val, key) => evicted.push(key));
  for (let i = 0; i < 8; i++) {
    cache.put('k' + i, { id: i });
  }
  assert.equal(cache.size, 8);
  assert.equal(evicted.length, 0);

  // Promote k0 so k1 becomes least recently used
  assert.deepEqual(cache.get('k0'), { id: 0 });
  cache.put('k8', { id: 8 });
  assert.equal(cache.size, 8);
  assert.deepEqual(evicted, ['k1']);
  assert.equal(cache.has('k0'), true);
  assert.equal(cache.has('k1'), false);

  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(evicted.length, 9);
});

// (the yellow line round a chosen feature's bands lies under them, so the folding painter has it in its picture of one
// cell: until Sat 12 Dec 2026 it was left out there, and went as the picture began to move)
test('the line round the chosen bands is in the picture of one cell, and a choice without bands makes no new one', () => {
  const m = makeModel(parseSignature('237')), dom = buildFluidDomain(m), bands = [[1], [1], [1]];
  const key = (more) => buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111', '#222', '#333'], marks: true, ...more }, dom, 1024, 1.0);
  assert.equal(litBandsOf({ collar: bands, selC: new Set([2]) }).has(2), true);
  for (const none of [{}, { collar: bands }, { collar: bands, selC: new Set() }, { collar: [], selC: new Set([2]) }, null]) assert.equal(litBandsOf(none), null);
  const plain = key({ collar: bands });
  assert.equal(key({ collar: bands, selC: new Set() }), plain, 'nothing chosen: the picture there is');
  assert.notEqual(key({ collar: bands, selC: new Set([0]) }), plain, 'one chosen: another picture');
  assert.notEqual(key({ collar: bands, selC: new Set([0]) }), key({ collar: bands, selC: new Set([1]) }), 'another one chosen: another again');
  assert.equal(key({ collar: bands, selC: new Set([1, 0]) }), key({ collar: bands, selC: new Set([0, 1]) }), 'in whichever order');
  assert.equal(key({ collar: [], selC: new Set([0]) }), key({ collar: [] }), 'a print without bands has no such line');
});

// His note of Sat 12 Dec 2026, 17:49, on seventeen 2s: "The Voronoi diagram is super pixelated right now in the middle".
test('a cell that is tiny at its ends in its own picture is told from one that is sharp all over', () => {
  const cell = (k) => buildFluidDomain(makeModel(parseSignature(k))), far = (k, physRpx) => farTexels(cell(k), 2048, physRpx);
  const ipad = 0.94 * 894;   // device px: the disc's radius on his iPad with the picture in the whole window
  for (const k of ['2'.repeat(17), '2'.repeat(12), 'ooo', 'oo']) assert.ok(far(k, ipad) < FAR_TEXELS, `${k}: ${far(k, ipad).toFixed(2)} of its picture's pixels to one of the screen's at its ends`);
  assert.ok(far('2'.repeat(17), ipad) < 0.1, 'on seventeen 2s a sixteenth of one, which is what he saw');
  for (const k of ['237', '2345', '3333', '*2223', '23i']) assert.ok(far(k, ipad) >= FAR_TEXELS, `${k}: ${far(k, ipad).toFixed(2)}, sharp all over`);
  // the same cell on a small picture has enough of them, and it is the picture's size that counts, not the zoom
  assert.ok(far('oo', ipad / 2) > FAR_TEXELS && Math.abs(far('oo', ipad / 2) - 2 * far('oo', ipad)) < 1e-9);
  assert.equal(farTexels(null, 2048, 0), 1024, 'and without a cell it is the middle that is asked about');
});

test('buildDomainBakeKey is view-invariant across pan/chart/zoom but tracks theme and parameters', () => {
  const m = makeModel(parseSignature('*238'));
  const d1 = buildFluidDomain(m);
  const k1 = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: true, chart: 'disc', zoom: 1.0 }, d1, 1024, 1.0);

  pan(m, [0, 0], [0.4, 0.25]);
  const d2 = buildFluidDomain(m);
  const k2 = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: true, chart: 'uhp', zoom: 2.5 }, d2, 1024, 1.0);
  assert.equal(k1, k2);

  const kTheme = buildDomainBakeKey({ kind: 'H', model: m, dark: false, colors: ['#111'], marks: true }, d2, 1024, 1.0);
  assert.notEqual(k1, kTheme);

  const kMarks = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: false }, d2, 1024, 1.0);
  assert.notEqual(k1, kMarks);
  // (nor is the picture whose mirrors the shader draws the one that has them: a surface with a mirror up a cusp has the one, and the other while one of its mirrors is lit)
  const kMirrors = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: true, mirrors: false }, d2, 1024, 1.0);
  assert.ok(kMirrors !== k1 && kMirrors !== kMarks);

  const kZeroTheta = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: true, theta: [0, 0, 0] }, d2, 1024, 1.0);
  assert.equal(k1, kZeroTheta);

  const kTheta = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: true, theta: [0, 0.5833, -0.3333] }, d2, 1024, 1.0);
  assert.notEqual(k1, kTheta);

  // Viewport RpxBase invariance across zoom (Rpx = RpxBase * zoom keeps identical bake key)
  const kRpxZ1 = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: true, Rpx: 340, zoom: 1.0 }, d1, 2048, 1.5);
  const kRpxZ3 = buildDomainBakeKey({ kind: 'H', model: m, dark: true, colors: ['#111'], marks: true, Rpx: 1020, zoom: 3.0, chart: 'klein' }, d2, 2048, 1.5);
  assert.equal(kRpxZ1, kRpxZ3, 'Rpx / zoom = RpxBase stays zoom- and chart-invariant');
});

test('GLSL shaders include required WebGL2 constructs, textureGrad, and WallBlock UBO', () => {
  for (const src of [DOMAIN_H_VS, DOMAIN_H_FS, DOMAIN_E_VS, DOMAIN_E_FS]) {
    assert.ok(src.startsWith('#version 300 es'), 'ES 3.00 header');
    assert.ok(src.includes('precision highp float;'), 'highp float');
  }
  assert.ok(DOMAIN_H_FS.includes('layout(std140) uniform WallBlock'), 'WallBlock UBO');
  assert.ok(DOMAIN_H_FS.includes('textureGrad(uBakeTex, uv, ddx, ddy)'), 'analytic textureGrad in H');
  assert.ok(DOMAIN_E_FS.includes('textureGrad(uBakeTex, uv, ddx, ddy)'), 'analytic textureGrad in E');
  assert.ok(!DOMAIN_H_FS.includes('dFdx(') && !DOMAIN_H_FS.includes('dFdy('), 'no finite-diff dFdx/dFdy in H');
  assert.ok(!DOMAIN_E_FS.includes('dFdx(') && !DOMAIN_E_FS.includes('dFdy('), 'no finite-diff dFdx/dFdy in E');
});

// The plane's infinity on a Riemann sphere can occupy the middle of
// the viewport. All wallpaper groups have periodic Weave lines, and
// 2222 can also interlace them as Kagome. Other charts keep their paths.
test('Riemann Weave repeats a canonical cell, including the pillow and its separate Kagome lines', () => {
  resetFlags();
  const [{ viewport, dpr }] = pick('laptop');
  for (const sig of ['2222', ...EUCLID_WALLPAPERS]) {
    const model = makeModel(parseSignature(sig)), subtype = euclidSubtype(model);
    const baked = [], chain = { isReady: () => true, setVisible() {}, noteSharpFrame() {},
      renderToFbo(_target, _w, _h, opts) { baked.push(opts); return true; } };
    const pass = createDomainGLPass(createMockGL(), { id: 5 }, chain);
    for (const print of ['weave', 'kagome']) {
      const woven = print === 'kagome';
      for (const chart of euclidChartsFor(subtype)) {
        // (and on the projective disc, whose rim is infinity, since Tue 22 Dec 2026: n-1222-121046)
        const name = [sig, print, chart].join(' '), want = chart !== 'plane' && (!woven || sig === '2222');
        const view = { kind: 'E', chart, euclidChart: chart, euclid: model.euclid, print, woven: true, hasFolding: true, domainGL: true, zoom: 1 };
        const opts = { kind: 'E', model, print, chart, woven, W: viewport.width, H: viewport.height, dpr,
          zoom: 1, scaleE: 140, marks: false, weave: [{ lines: [] }] };
        assert.equal(pass.canRender(opts), want, name);
        for (const rest of [true, false]) {
          const plan = settle(planPainter(view, { rest }), { folding: true, crisp: true });
          assert.equal(plan.useDomainGLNow, want, name);
          const pane = { euclidChart: chart, hasAnyWeaveE: true, useDomainGL: plan.useDomainGLNow };
          assert.equal(settle(planFlat(pane), { 'folding.pass': true, 'folding.asks': true }).folding, want, name);
          assert.equal(settle(planFlat(pane), { 'folding.pass': true, 'folding.asks': false }).last, 'flat-2d', name);
        }
        if (!want) continue;
        assert.ok(pass.render(opts).rendered, name);
        const cell = baked.at(-1);
        assert.equal(cell.woven, woven, name);
        assert.ok(cell.weave.length && cell.weave.every(g => g.lines.length && g.color), name);
        const lines = cell.weave.flatMap(g => g.lines);
        assert.ok(lines.every(l => l.half > 0 && l.p.every(Number.isFinite) && l.t.every(Number.isFinite)), name);
        assert.equal(lines.some(l => Math.hypot(l.p[0], l.p[1]) < 1e-8), !woven, name + ' through origin only for plain Weave');
        assert.ok(pass.render({ ...opts, scaleE: 560, zoom: 4 }).cacheHit, name + ' same cell after zoom');
        if (sig === 'o') {
          assert.ok(pass.render({ ...opts, weave: [{ on: true }] }).rendered);
          assert.ok(baked.at(-1).weave.some(g => g.on), 'highlighting the waist invalidates the torus cell');
        }
      }
    }
    pass.destroy();
  }
});

test('canRenderDomainGL gates supported modes and fallbacks cleanly', () => {
  resetFlags();
  const mockChain = { isReady: () => true, renderToFbo: () => true, renderSphere: () => true };
  const mH = makeModel(parseSignature('*238'));
  const mE = makeModel(parseSignature('4*2'));
  const mFrieze = makeModel(parseSignature('22∞'));
  const mRosette = makeModel(parseSignature('5•'));
  const mBad = makeModel(parseSignature('2'));

  assert.equal(canRenderDomainGL({ kind: 'H', model: mH }, { chainGL: mockChain }), true);
  assert.equal(canRenderDomainGL({ kind: 'E', model: mE }, { chainGL: mockChain }), true);
  assert.equal(canRenderDomainGL({ kind: 'S', sphereCanonScene: {} }, { chainGL: mockChain }), true);

  assert.equal(canRenderDomainGL({ kind: 'E', model: mFrieze }, { chainGL: mockChain }), false);
  assert.equal(canRenderDomainGL({ kind: 'E', model: mRosette }, { chainGL: mockChain }), false);
  assert.equal(canRenderDomainGL({ kind: 'B', model: mBad }, { chainGL: mockChain }), false);
  assert.equal(canRenderDomainGL({ kind: 'H', model: mH, fluid: true }, { chainGL: mockChain }), false);
  assert.equal(canRenderDomainGL({ kind: 'H', model: mH, over: true }, { chainGL: mockChain }), false);
  // Selection, names, and cut preview stay GPU-accelerated via domain-gl + lightweight 2D #c2 overlay
  assert.equal(canRenderDomainGL({ kind: 'H', model: mH, sel: { cones: new Set([0]), cuts: new Set() } }, { chainGL: mockChain }), true);
  assert.equal(canRenderDomainGL({ kind: 'H', model: mH, names: ['P2'] }, { chainGL: mockChain }), true);
  assert.equal(canRenderDomainGL({ kind: 'H', model: mH, preview: { a: [0, 0, 1], b: [0.2, 0, 1.02] } }, { chainGL: mockChain }), true);

  // More walls than the block holds triggers clean fallback
  const bigDom = { kind: 'H', key: 'big', walls: new Array(DOMAIN_MAX_WALLS + 1).fill(null) };
  assert.equal(canRenderDomainGL({ kind: 'H', domain: bigDom, picToDom: { M: [1,0,0,0,1,0,0,0,1] }, canonicalOpts: {} }, { chainGL: mockChain }), false);

  setFlags({ 'domain.gl': false });
  assert.equal(canRenderDomainGL({ kind: 'H', model: mH }, { chainGL: mockChain }), false);
  resetFlags();
});

test('createDomainGLPass bakes once, hits LRU cache across pan/charts, blurs with chainGL, and destroys cleanly', () => {
  resetFlags();
  const gl = createMockGL();
  let bakeCalls = 0;
  let lastBakeOpts = null;
  let blurCalls = 0;
  let lastBlurOpts = null;
  let sphereCalls = 0;
  let sharpNotes = 0;
  const mockChain = {
    isReady: () => true,
    setVisible: () => {},
    noteSharpFrame: () => { sharpNotes++; },
    renderToFbo: (fbo, w, h, opts) => {
      bakeCalls++;
      lastBakeOpts = { w, h, ...opts };
      return true;
    },
    getBlurTarget: (wPx, hPx) => ({
      w: wPx, h: hPx, sharpFbo: { id: 901 }, sharpTex: { id: 902 }, sharpSrgb: true,
      tmpFbo: { id: 903 }, tmpTex: { id: 904 }, tmpSrgb: true,
    }),
    applyBlurToFbo: (srcTex, dstFbo, w, h, opts) => {
      blurCalls++;
      lastBlurOpts = opts;
      return { blurred: true, passes: 2, taps: 29, effectiveTaps: 812, jitter: false, steps: 1.5 };
    },
    renderSphere: () => { sphereCalls++; return true; },
    blurInfo: () => ({ blurActive: true, blurPasses: 2, passes: 2, blurTaps: 29, effectiveTaps: 812, blurJitter: false, jitter: false }),
  };

  const pass = createDomainGLPass(gl, { id: 77 }, mockChain);
  assert.equal(pass.isReady(), true);

  const m = makeModel(parseSignature('*238'));
  const res1 = pass.render({
    kind: 'H', model: m, W: 800, H: 800, dpr: 2, chart: 'disc', dark: true, colors: ['#e06040', '#40a0e0', '#60c060'],
  });
  assert.equal(res1.rendered, true);
  assert.equal(res1.cacheHit, false);
  // A frame with no shutter is rest to the chain's shutter: the next moving frame's soft end has no way before it.
  assert.equal(sharpNotes, 1, 'the chain is told of a frame drawn sharp');
  assert.equal(res1.blurSteps, 0, 'a sharp frame says no exposure');
  assert.ok(Number.isFinite(res1.atlasPpt) && res1.atlasPpt > 0.7, `expected disc atlasPpt > 0.7, got ${res1.atlasPpt}`);
  assert.equal(bakeCalls, 1);
  assert.equal(Math.round(lastBakeOpts.W * lastBakeOpts.dpr), 2048);
  assert.equal(Math.round(lastBakeOpts.H * lastBakeOpts.dpr), 2048);
  assert.equal(lastBakeOpts.sceneR, 0);
  assert.ok(Math.abs(lastBakeOpts.cx - 0.5 * lastBakeOpts.W) < 1e-6);
  assert.ok(Math.abs(lastBakeOpts.cy - 0.5 * lastBakeOpts.H) < 1e-6);
  assert.equal(lastBakeOpts.Rpx, 380);
  assert.equal(lastBakeOpts.srgb, true);
  assert.equal(gl._stats().mipmapCalls, 1);
  assert.ok(gl._stats().texParams.some(([p, v]) => p === 0x84fe && v === 8), 'anisotropy set to 8x');

  // Pan and switch to Klein's chart, which is twice as large in the middle: the marks are laid over it there (domain-bake.js, bakedSwell), and its atlas is the one without them, made once
  pan(m, [0, 0], [0.35, -0.22]);
  const klein = { kind: 'H', model: m, W: 800, H: 800, dpr: 2, chart: 'klein', dark: true, colors: ['#e06040', '#40a0e0', '#60c060'] };
  assert.equal(pass.render(klein).cacheHit, false);
  assert.equal(lastBakeOpts.drawLines, false, 'with no mirror in it');
  sharpNotes = 1;
  const res2 = pass.render({ ...klein, motion: { X: { k: 0, br: 1.5, bi: 0 }, open: 1 / 30, tent: true, taps: 12 } });
  assert.equal(res2.rendered, true);
  assert.equal(res2.cacheHit, true);
  assert.equal(bakeCalls, 2);
  assert.equal(blurCalls, 1);
  assert.equal(res2.blurActive, true);
  assert.equal(res2.blurPasses, 2);
  assert.equal(res2.passes, 2);
  assert.equal(res2.blurTaps, 29);
  assert.equal(res2.effectiveTaps, 812);
  assert.equal(res2.blurSteps, 1.5, 'the length of the exposure, in steps, as the chain made it');
  assert.equal(sharpNotes, 1, 'a frame with its shutter is not rest');
  assert.equal(res2.blurJitter, false);
  assert.equal(res2.jitter, false);
  assert.equal(lastBlurOpts.srcLinear, 1);
  assert.equal(lastBlurOpts.drewCones, true);
  assert.equal(lastBlurOpts.drewOverlay, true);

  // Verify uOpaqueRim: 0 for crisp Disc, 1 for blurred Disc/Klein, 0 for blurred UHP
  const opaqueRimSeq = gl._stats().uniform1fCalls.filter(([name]) => name === 'uOpaqueRim').map(([, v]) => v);
  assert.deepEqual(opaqueRimSeq, [0, 0, 1], 'uOpaqueRim=0 crisp Disc and Klein, uOpaqueRim=1 blurred Klein');
  const resDiscBlur = pass.render({
    kind: 'H', model: m, W: 800, H: 800, dpr: 2, chart: 'disc', dark: true, colors: ['#e06040', '#40a0e0', '#60c060'],
    motion: { X: { k: 0, br: 1.5, bi: 0 }, open: 1 / 30, tent: true, taps: 12 },
  });
  assert.equal(resDiscBlur.rendered, true);
  const opaqueRimDisc = gl._stats().uniform1fCalls.filter(([name]) => name === 'uOpaqueRim').map(([, v]) => v);
  assert.equal(opaqueRimDisc[opaqueRimDisc.length - 1], 1, 'uOpaqueRim=1 on blurred Disc');

  // UHP bakes pattern-only (leaving sharp analytical 2D vector marks to disc.js when marks=true) and hits cache when marks=false.
  const resUhpMarks = pass.render({
    kind: 'H', model: m, W: 800, H: 800, dpr: 2, chart: 'uhp', marks: true, dark: true, colors: ['#e06040', '#40a0e0', '#60c060'],
  });
  assert.equal(resUhpMarks.rendered, true);
  assert.equal(resUhpMarks.drewCones, false, 'UHP defers cones to sharp vector overlay');
  assert.equal(resUhpMarks.drewLines, false, 'UHP defers lines to sharp vector overlay');
  const resUhpNoMarks = pass.render({
    kind: 'H', model: m, W: 800, H: 800, dpr: 2, chart: 'uhp', marks: false, uhpAngle: 0.25, dark: true, colors: ['#e06040', '#40a0e0', '#60c060'],
    motion: { X: { k: 0, br: 1.5, bi: 0 }, open: 1 / 30, tent: true, taps: 12 },
  });
  assert.equal(resUhpNoMarks.rendered, true);
  assert.equal(resUhpNoMarks.cacheHit, true, 'UHP pattern-only bake is reused across marks=true/false');
  const opaqueRimUhp = gl._stats().uniform1fCalls.filter(([name]) => name === 'uOpaqueRim').map(([, v]) => v);
  assert.equal(opaqueRimUhp[opaqueRimUhp.length - 1], 0, 'uOpaqueRim stays 0 on blurred UHP');

  // Euclidean wallpaper
  const mE = makeModel(parseSignature('*632'));
  const resE = pass.render({
    kind: 'E', model: mE, W: 800, H: 800, dpr: 2, scaleE: 140, dark: true, colors: ['#e06040', '#40a0e0', '#60c060'],
  });
  assert.equal(resE.rendered, true);
  assert.equal(resE.kind, 'E');
  assert.equal(bakeCalls, 3);

  // Spherical delegation forwards effectiveTaps, passes, and jitter alongside blurTaps
  const resS = pass.render({ kind: 'S', W: 800, H: 800, dpr: 2, sphereCanonScene: { cones: [] } });
  assert.equal(resS.rendered, true);
  assert.equal(resS.delegated, 'sphere-gl');
  assert.equal(resS.effectiveTaps, 812);
  assert.equal(resS.blurTaps, 29);
  assert.equal(resS.passes, 2);
  assert.equal(resS.jitter, false);
  assert.equal(sphereCalls, 1);

  // Verify LRU stats and clean teardown
  const st = pass.cacheStats();
  assert.equal(st.size, 3);
  assert.equal(st.maxSlots, DOMAIN_CACHE_SLOTS);
  assert.equal(st.hits, 4);

  pass.destroy();
  assert.equal(gl._stats().deletedTextures.length, 3);
  assert.equal(gl._stats().deletedFbos.length, 3);
  assert.equal(gl._stats().deletedProgs.length, 2);
  assert.equal(gl._stats().deletedBufs.length, 1);
});

// (Mon 28 Dec 2026. Both were made for either, 40,000 signs of text, before a picture was folded)
test('the painter that folds makes the program of the plane that is up, and the other one when a picture asks for it or the page rests', async () => {
  resetFlags();
  const { shaderCompile } = await import('../src/shader-compile.js');
  for (const [first, other] of [['H', 'E'], ['E', 'H']]) {
    const gl = createMockGL(), texts = new Map([[DOMAIN_H_FS, 'H'], [DOMAIN_E_FS, 'E']]), made = [], { shaderSource } = gl;
    gl.shaderSource = (shader, text) => { if (texts.has(text)) made.push(texts.get(text)); shaderSource(shader, text); };
    let asked = 0;
    const chain = { isReady: () => true, isActive: () => false, setVisible() {}, noteSharpFrame() {}, renderToFbo: () => true, keepForRest() {}, willFold: (kind) => (kind === first ? 'after' : '') };
    const pass = createDomainGLPass(gl, { id: 4 }, chain, { asyncCompile: true, onReady: () => { asked++; } });
    assert.equal(pass.isReady(first), false);
    await shaderCompile.whenIdle();
    assert.deepEqual([made, pass.isReady(first), asked], [[first], true, 1]);
    // (it came at a rest some nine seconds into a visit, and the page's progress bar with it, which nobody had to wait for)
    assert.deepEqual([pass.prepare(first), pass.prepare(), shaderCompile.getState().quiet, pass.prepare(other), pass.prepare()], [false, true, true, false, false], 'the other one is begun once, and quietly');
    await shaderCompile.whenIdle();
    assert.deepEqual([made, asked, pass.isReady(other), pass.prepare(), pass.prepare(other)], [[first, other], 1, true, false, false], 'and no picture is asked for: a page at rest goes on resting');
  }
});

// (The rule of Wed 23 Dec 2026, held by the browser's section "no picture makes what it is drawn with": 2222's Clocks, taken to the map of the whole plane under Play, linked this painter's program inside a picture on Mon 28 Dec, before that went live)
test('a picture that asks whether the folding painter is there begins no program: the card is given it in a turn of its own after it, and however many ask it is asked for once', async () => {
  resetFlags();
  const { shaderCompile } = await import('../src/shader-compile.js'), gl = createMockGL(), { linkProgram, getExtension, getProgramParameter } = gl;
  let links = 0; gl.linkProgram = (program) => { links++; linkProgram(program); };
  // (a card that says when a program is linked, as all of his do, is given one in the turn that it is begun in)
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : getExtension?.call(gl, name) ?? null);
  gl.getProgramParameter = (program, what) => (what === 0x91B1 ? true : getProgramParameter.call(gl, program, what));
  const chain = { isReady: () => true, isActive: () => false, setVisible() {}, noteSharpFrame() {}, renderToFbo: () => true, keepForRest() {}, willFold: () => '' };
  const pass = createDomainGLPass(gl, { id: 4 }, chain, { asyncCompile: true });
  assert.equal(links, 0, 'nothing folds yet');
  for (let picture = 0; picture < 5; picture++) assert.deepEqual([pass.isReady('E'), links, shaderCompile.getState().active], [false, 0, true], 'in the picture\'s own turn, and the page counts as at it');
  for (let i = 0; i < 400 && !pass.isReady('E'); i++) await new Promise((r) => setTimeout(r, 5));
  await shaderCompile.whenIdle();
  assert.deepEqual([links, pass.isReady('E')], [1, true]);
});

// (Thu 24 Dec 2026: the chain's vertex array was kept by value, and after a loss of their context every picture of the pebbles or the drops had a refused call)
test('once the context was lost and is back, nothing is bound that was made before', () => {
  resetFlags();
  const gl = createMockGL(), heard = { webglcontextlost: [], webglcontextrestored: [] }, bound = [], old = { id: 77 };
  gl.canvas.addEventListener = (what, f) => heard[what].push(f);
  gl.bindVertexArray = (v) => { if (v) bound.push(v); };
  const chain = { isReady: () => true, setVisible: () => {}, noteSharpFrame: () => {}, renderToFbo: () => true };
  const pass = createDomainGLPass(gl, old, chain), model = makeModel(parseSignature('*238'));
  const draw = () => { bound.length = 0; return pass.render({ kind: 'H', model, W: 800, H: 800, dpr: 2, chart: 'disc', dark: true, colors: ['#e06040', '#40a0e0', '#60c060'] }).rendered; };
  assert.ok(draw() && bound.length && bound.every((v) => v === old));
  for (const what of ['webglcontextlost', 'webglcontextrestored']) for (const f of heard[what]) f({});
  assert.ok(draw() && bound.length && !bound.includes(old));
});

test('a wallpaper is baked at the screen\'s own scale: one bake for every zoom, and its bands, marks and mirrors as wide in it as the other painter draws them', () => {
  // His note of Fri 11 Dec 2026, 22:04: "If I zoom out, the outline of the thing just appears and disappears". A pixel of
  // the atlas counted for a CSS pixel, so a band was half as wide in it as outside it, and changed in one frame where a
  // zoom passed from one painter to the other (0.6 and 2.1 on 632).
  resetFlags();
  let baked = [];
  const chain = { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: (_fbo, w, _h, opts) => { baked.push({ w, ...opts }); return true; } };
  for (const sig of ['2222', ...EUCLID_WALLPAPERS]) {
    const pass = createDomainGLPass(createMockGL(), { id: 5 }, chain), m = makeModel(parseSignature(sig));
    const at = (unit, zoom) => assert.equal(pass.render({ kind: 'E', model: m, W: 800, H: 800, dpr: 2, scaleE: unit * zoom, zoom, dark: true, colors: ['#e06040', '#40a0e0', '#60c060', '#c0a040'] }).rendered, true);
    for (const unit of [90, 140, 210]) {
      baked = []; for (const zoom of [1, 0.4, 0.6, 2.1, 4, 1]) at(unit, zoom);
      assert.equal(baked.length, 1, `${sig}: one bake for every zoom at ${unit} px to the unit`);
      const b = baked[0], own = computeEuclidBakeMetrics(buildFluidDomain(m), b.w).bakeScaleE;
      assert.equal(b.scaleE, unit, `${sig}: a pixel of the picture is a CSS pixel`);
      assert.equal(b.zoom, 1);
      assert.ok(Math.abs(b.scaleE * b.dpr / own - 1) < 1e-9 && Math.abs(b.W * b.dpr / b.w - 1) < 1e-9 && b.H === b.W, `${sig}: and the atlas is as fine as it was`);
    }
    pass.destroy();
  }
});

// His note of Tue 8 Dec 2026, 12:40: "When it stops scrolling ... the thickness jumps". In the half-plane the moving
// picture's bands come from a field of distances, so that they are as wide as the still picture's (domain-gl.js, bakeField).
const voronoiOf = (sig) => { const m = makeModel(parseSignature(sig)), fs = featuresOf(m); return { m, collar: rimsMapToCollar(rims(m, Object.fromEntries(fs.map((f) => [f.key, 0]))), fs) }; };

test('fieldBandsOf takes the bands of every hyperbolic surface in the gallery, and no other picture', () => {
  const sigs = [...new Set(Object.values(CARDS).map((c) => c.ascii || c.sig))].filter((sig) => makeModel(parseSignature(sig)).kind === 'H');
  assert.ok(sigs.length >= 80, `${sigs.length} hyperbolic surfaces`);
  for (const sig of sigs) {
    const { collar } = voronoiOf(sig), n = collar.filter(Boolean).length, colors = collar.map(() => '#40a0e0'), got = fieldBandsOf({ collar, colors, commas: {}, cones: null });
    assert.ok(n > 0 && n <= BAND_MOST, `${sig}: ${n} features with a band`);
    assert.equal(got.length, n, `${sig}: all ${n} of its features`);
    assert.ok(got.every((b) => b.rib > 0.01 && b.rib < 0.2 && b.wmax >= 8 && b.wmax <= 14 && b.ink.length === 3 && b.edge.length === 3), `${sig}: ${JSON.stringify(got[0])}`);
    assert.deepEqual(got.map((b) => b.f), collar.map((c, f) => (c ? f : -1)).filter((f) => f >= 0), `${sig}: in the features' order, which is who lies over whom`);
  }
  const { collar } = voronoiOf('3333'), o = { collar, colors: collar.map(() => '#40a0e0') };
  assert.equal(fieldBandsOf(o).length, 4);
  for (const [what, with_] of Object.entries({
    'a print of figures': { commas: { polys: [[[0, 0, 1], [0.1, 0, 1], [0, 0.1, 1]]] } }, 'the Weave': { weave: [{}] }, 'a funnel\'s tint': { funnels: [{}] }, 'marks': { cones: [{}] }, 'a lit mark': { mark: new Set([1]) },
    'an outline alone': { collar: [Object.assign([...collar[0]], collar[0], { outlineOnly: true })] }, 'a level': { collar: [Object.assign([...collar[0]], collar[0], { level: 1 })] }, 'no bands': { collar: [] },
  })) assert.equal(fieldBandsOf({ ...o, ...with_ }), null, what);
  assert.equal(fieldBandsOf({ ...o, funnels: [{}] }, true).length, 4, 'on the disc they are laid over a funnel\'s tint');
});

// The Rings are bands too, but no `fine` ones, and until Thu 24 Dec 2026 the moving half-plane had them from the atlas: at
// the iPad's size 3333's picture changed by 4 % of white, at the worst place by all of it, as a hand came down, and by 6
// when it stopped. The class of his note above, in a print that was left out of its mend.
const ringsIn = (sig) => { const m = makeModel(parseSignature(sig)), fs = featuresOf(m), made = printOf(m, Object.fromEntries(fs.map((f) => [f.key, 0])), 'rings'); return { m, collar: fs.map((f) => made[f.key] || null) }; };
test('the Rings go into the half-plane\'s field, as wide as they rest there; the disc, Klein\'s chart and the band, which rest with the atlas, keep it', () => {
  const sigs = [...new Set(Object.values(CARDS).map((c) => c.ascii || c.sig))].filter((sig) => makeModel(parseSignature(sig)).kind === 'H');
  for (const sig of sigs) {
    const { collar } = ringsIn(sig), n = collar.filter(Boolean).length, o = { collar, colors: collar.map(() => '#40a0e0'), commas: {}, cones: null }, got = fieldBandsOf(o, false, true);
    assert.equal(got && got.length, n, `${sig}: all ${n} of its features`);
    assert.ok(got.every((b) => b.least === 0.5 && b.wmax === 11 && b.rib === 0.075), `${sig}: ${JSON.stringify(got[0])}`);
    assert.equal(fieldBandsOf(o), null, `${sig}: and nowhere else`);
  }
  assert.ok(fieldBandsOf({ collar: voronoiOf('3333').collar }, false, true).every((b) => b.least === 0), 'a fine band pales, as it did');
  resetFlags();
  const { m, collar } = ringsIn('3333'), gl = createMockGL(), baked = [], told = [];
  Object.assign(gl, { MIN: 0x8007, RGBA16F: 0x881a, HALF_FLOAT: 0x140b, uniform4fv() {}, uniform3fv: (loc, v) => { if (loc && loc.name === 'uBand') told.push([...v.slice(0, 3)].map((x) => +x.toFixed(3))); } });
  const ext = gl.getExtension, link = gl.linkProgram; gl.getExtension = (name) => (name === 'EXT_color_buffer_float' ? {} : ext(name));
  gl.linkProgram = (p) => { link(p); p.uniformNames.push('uBands', 'uField', 'uBand', 'uBandInk', 'uBandLeast', 'uBandLaw', 'uBandOver'); };
  const chain = { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: (_fbo, w, _h, opts) => { if (opts.clear !== false) baked.push([opts.bandField ? opts.bandField.length : 0, !!opts.wholeBands]); return true; } };
  const pass = createDomainGLPass(gl, { id: 9 }, chain), draw = (chart, more = {}) => { baked.length = told.length = 0; assert.equal(pass.render({ kind: 'H', model: m, W: 900, H: 700, dpr: 2, dark: true, colors: collar.map(() => '#40a0e0'), collar, commas: {}, marks: false, chart, ...more }).rendered, true); return [[...baked], [...told]]; };
  assert.deepEqual(draw('uhp'), [[[4, false], [0, true]], [[0.075, 11, 0.5]]]);
  assert.deepEqual(draw('band'), [[[0, false]], []]);
  assert.deepEqual([draw('disc'), draw('klein')], [[[], []], [[], []]], 'from the band\'s own atlas');
  // (a finer part of a picture that the Surface wears, disc.js, setPart: from a field too, or it had rings of another width than the picture round it. Fri 25 Dec 2026)
  assert.deepEqual(draw('disc', { zoom: 4, finer: 4 }), [[[4, false], [0, false]], [[0.075, 11, 0.5]]], 'and a finer part of the disc\'s has them from a field beside it');
  assert.deepEqual(draw('disc', { zoom: 6, finer: 6 }), [[], [[0.075, 11, 0.5]]], 'which is baked once');
  pass.destroy();
});

test('a finer part of a picture that the Surface wears is drawn by the painter that drew the picture, and its bands are as wide as they are there', () => {
  const m = makeModel(parseSignature('3333')), { collar } = voronoiOf('3333'), gl = createMockGL(), laws = []; resetFlags();
  Object.assign(gl, { MIN: 0x8007, RGBA16F: 0x881a, HALF_FLOAT: 0x140b, uniform3fv() {}, uniform4fv: (loc, v) => { if (loc && loc.name === 'uBandLaw') laws.push([...v].map((x) => +x.toFixed(3))); } });
  const ext = gl.getExtension, link = gl.linkProgram; gl.getExtension = (name) => (name === 'EXT_color_buffer_float' ? {} : ext(name)); gl.linkProgram = (p) => { link(p); p.uniformNames.push('uBands', 'uField', 'uBand', 'uBandInk', 'uBandLeast', 'uBandLaw', 'uBandOver'); };
  const pass = createDomainGLPass(gl, { id: 9 }, { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: () => true }), base = { kind: 'H', model: m, W: 900, H: 700, dpr: 2, dark: true, chart: 'disc', marks: false, commas: {}, colors: collar.map(() => '#40a0e0') };
  const part = (k) => ({ ...base, collar, finer: k, zoom: k, Rpx: 329 * k }), pebbles = printOf(m, Object.fromEntries(featuresOf(m).map((f) => [f.key, 0])), 'pebbles'), rims_ = featuresOf(m).map((f) => pebbles[f.key] || null);
  assert.equal(pass.isCrisp({ ...base, collar, zoom: 1, Rpx: 329 }), true, 'the picture itself');
  for (const k of [1.4, 4, 12]) {
    assert.equal(pass.isCrisp(part(k)), true, `${k} times finer: the bands' field has their edges at any size`);
    assert.equal(pass.render(part(k)).rendered, true); assert.deepEqual(laws.at(-1).slice(0, 3), [0, 1, 1], `${k} times finer: as wide as the cell's own picture has them, and all of them from the field`);
  }
  // (what is no band has no field: then it is as sharp as the cell's picture is)
  assert.equal(pass.isCrisp({ ...part(12), collar: rims_ }), false); assert.equal(pass.isCrisp({ ...part(12), finer: 1 }), false, 'the Pattern itself, as near');
  pass.destroy();
});

test('how much wider a line of the cell\'s picture is at a place, by the plane\'s measure, than in the cell\'s middle: once there and wherever a copy of that lies, and more toward the cell\'s ends', () => {
  for (const sig of ['3333', 'o33', '*237', '23i', 'of']) {
    const m = makeModel(parseSignature(sig)), pass = createDomainGLPass(createMockGL(), { id: 9 }, { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: () => true }), domain = buildFluidDomain(m);
    pan(m.st, 0.7, -0.4); const { M } = picToDomMatrix(m, domain), out = inv(M), at = (d, a) => apply(out, [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]); assert.ok(Math.abs(pass.widerAt({ model: m }, at(0, 0)) - 1) < 1e-9, sig);
    // (the atlas is a disc: ds = 2 dx / (1 - r²), so a px at r is (1 + cosh d) / 2 times as long as one in its middle)
    for (const a of [0.3, 1.9, 4]) { const d = 0.06, r = Math.tanh(d / 2); assert.ok(Math.abs(pass.widerAt({ model: m }, at(d, a)) - 1 / (1 - r * r)) < 1e-9, sig); }
    for (const { g } of domain.walls.slice(0, 3)) { const far = pass.widerAt({ model: m }, apply(out, apply(g, [0, 0, 1]))); assert.ok(Math.abs(far - 1) < 1e-6, `${sig}: ${far} in a copy's middle`); }
    pass.destroy();
  }
  const flat = makeModel(parseSignature('442')), pass = createDomainGLPass(createMockGL(), { id: 9 }, { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: () => true }); assert.equal(pass.widerAt({ model: flat }, [0, 0, 1]), null); pass.destroy();
});

// Zoomed in, the bands of the Pattern come from the field before the other painter takes over, and lay over the atlas with its line: on the Voronoi of 23f, on a phone, that was behind them from 1.9 to 2.8 times, and over them
// before and after. (Found Sat 26 Dec 2026, Hub #570: with the marks hidden it had been so before, and since their lines are laid over the picture with them shown as well.)
test('the line at a funnel\'s waist lies over the bands wherever those come from the field, with the marks and without: the shader lays it, for the atlas has it under them', () => {
  let from = 0, before = 0;
  for (const sig of ['23f', '33f', 'fff', '222f', 'ff', 'of', '23f*', 'f*23']) for (const marks of [false, true]) {
    const { m, collar } = voronoiOf(sig), gl = createMockGL(), baked = []; resetFlags(); let told = {}, there = null;
    Object.assign(gl, { MIN: 0x8007, RGBA16F: 0x881a, HALF_FLOAT: 0x140b, uniform3fv: (loc, v) => { if (loc) told[loc.name] = [...v]; }, uniform4fv() {}, uniform1i: (loc, v) => { if (loc) told[loc.name] = v; } });
    const ext = gl.getExtension, link = gl.linkProgram; gl.getExtension = (name) => (name === 'EXT_color_buffer_float' ? {} : ext(name)); gl.linkProgram = (p) => { link(p); p.uniformNames.push('uBands', 'uField', 'uBand', 'uBandInk', 'uBandLeast', 'uBandLaw', 'uBandOver', 'uCuffs', 'uCuff', 'uCuffInk'); };
    const pass = createDomainGLPass(gl, { id: 9 }, { isReady: () => true, setVisible() {}, noteSharpFrame() {}, prepareFields: () => there, renderToFbo: (_fbo, _w, _h, opts) => { if (!opts.bandField && opts.clear !== false) baked.push(opts); return true; } });
    // (marks: true asks for no field, so the first picture may be drawn before its programs are there. It has the line from its atlas then, over the bands of that)
    const draw = (zoom) => { told = {}; const got = pass.render({ kind: 'H', model: m, W: 443, H: 700, dpr: 2, dark: true, chart: 'disc', marks, cones: [], lines: [], segs: [], ideal: [], commas: {}, collar, colors: featuresOf(m).map(() => '#40a0e0'), zoom, Rpx: 208 * zoom }); return got.rendered ? told : null; };
    const early = draw(2.2); if (early) assert.deepEqual([early.uBands, early.uCuffs], [0, 0], `${sig}: from the atlas, as long as there is no field`); else assert.equal(marks, false, sig); there = true; let own = 0;
    for (const zoom of [0.6, 1, 1.5, 2.2, 2.7]) { const { uBands, uCuffs, uCuff } = draw(zoom); assert.equal(uCuffs > 0, uBands > 0, `${sig}${marks ? ' with its marks' : ''} at ${zoom} times: ${uBands} bands from the field, and ${uCuffs} lines over them`); if (uBands) { from++; own = 1; assert.ok(uCuff.slice(0, 3).some((v) => v !== 0)); } else before++; }
    // (its own bands looked out from under any of the field's that were thinner, and beside them its line kept its own width, until Sun 27 Dec 2026)
    const bare = baked.filter((o) => o.noCuffs), whole = baked.filter((o) => !o.noCuffs);
    assert.ok(whole.length && whole.every((o) => o.funnels.length && o.collar.length) && bare.length === own && bare.every((o) => o.funnels.length && !o.collar.length), `${sig}: the atlas is as it was, with the line and the bands, until the widths go over; then it has the tint alone`); pass.destroy();
  }
  assert.ok(from > 20 && before > 15, `${from} pictures with the field, ${before} without`);
});

test('and in a finer part of a picture that the Surface wears it does so too, in its own ink and as wide: the atlas goes without it there, and the shader\'s is all there is', () => {
  // (the bands of a finer part come from the field and are laid over the atlas, which had the line in it: on the Voronoi of 23f it went under them as the part came. Found Fri 25 Dec 2026)
  for (const sig of ['23f', 'ff', 'of']) {
    const { m, collar } = voronoiOf(sig), gl = createMockGL(), baked = []; resetFlags(); let told = {};
    Object.assign(gl, { MIN: 0x8007, RGBA16F: 0x881a, HALF_FLOAT: 0x140b, uniform3fv: (loc, v) => { if (loc) told[loc.name] = [...v]; }, uniform4fv() {}, uniform1i: (loc, v) => { if (loc) told[loc.name] = v; } });
    const ext = gl.getExtension, link = gl.linkProgram; gl.getExtension = (name) => (name === 'EXT_color_buffer_float' ? {} : ext(name)); gl.linkProgram = (p) => { link(p); p.uniformNames.push('uBands', 'uField', 'uBand', 'uBandInk', 'uBandLeast', 'uBandLaw', 'uBandOver', 'uCuffs', 'uCuff', 'uCuffInk'); };
    const pass = createDomainGLPass(gl, { id: 9 }, { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: (_fbo, _w, _h, opts) => { if (!opts.bandField) baked.push(opts); return true; } }), base = { kind: 'H', model: m, W: 900, H: 700, dpr: 2, dark: true, chart: 'disc', marks: false, commas: {}, collar, colors: featuresOf(m).map((_, i) => ['#e06040', '#40a0e0', '#60c060', '#c0a040'][i % 4]) };
    const draw = (more) => { told = {}; assert.equal(pass.render({ ...base, ...more }).rendered, true, sig); return told; };
    // (ff's cell is coarse at its ends at any zoom, and its bands are the field's from the first, from an atlas that has neither them nor the line)
    const itself = () => { const { uCuffs, uBands } = draw({ zoom: 0.6, Rpx: 200 }); assert.equal(uCuffs > 0, uBands > 0, `${sig}: the picture itself has it from the atlas, where the bands are that's too`); return uBands > 0; }, isBare = itself(); assert.ok(baked.at(-1).funnels.length && !!baked.at(-1).noCuffs === isBare && isBare === (sig === 'ff'), sig);
    const part = draw({ finer: 6, zoom: 6, Rpx: 329 * 6 }), { funnels, colors } = baked.at(-1); assert.ok(baked.at(-1).noCuffs && baked.length === 2, `${sig}: an atlas of its own`);
    // (nor has that the bands, for they lie over it: stretched nine times they looked out from under those, a saw along every edge of 33f. Found Fri 25 Dec 2026)
    assert.ok((isBare || baked[0].collar.length) && !baked.at(-1).collar.length && part.uBands > 0, `${sig}: ${baked.at(-1).collar.length} strands in the atlas, and ${part.uBands} in the field`); assert.ok(part.uCuffs > 0 && part.uCuffs <= CUFF_MOST, `${sig}: ${part.uCuffs} lines`);
    // (each is a funnel's own: nothing of the pattern lies beyond it, and the domain's middle lies on the near side. They are the nearest there are)
    const ways = Array.from({ length: part.uCuffs }, (_, i) => part.uCuff.slice(3 * i, 3 * i + 3)), off = (n) => Math.asinh(Math.abs(n[2]));
    ways.forEach((w, i) => { const l = funnels.find(({ n }) => n.slice(0, 3).every((v, c) => Math.abs(v - w[c]) < 1e-5)); assert.ok(l, `${sig}: line ${i}`); const hex = colors[l.f].match(/\w\w/g).map((x) => parseInt(x, 16) / 255); assert.ok(part.uCuffInk.slice(3 * i, 3 * i + 3).every((v, c) => Math.abs(v - hex[c]) < 1e-2 || Math.abs(v - hex[c] ** 2.2) < 0.03), `${sig}: in the ink of its end`); });
    assert.ok(funnels.every(({ n }) => off(n) >= off(ways.at(-1)) - 1e-6 || ways.some((w) => n.slice(0, 3).every((v, c) => Math.abs(v - w[c]) < 1e-5))), `${sig}: none is nearer`);
    draw({ finer: 9, zoom: 9, Rpx: 329 * 9 }); assert.equal(baked.length, 2, `${sig}: baked once`); itself();
    // (in Klein's disc its bands cannot lie over a funnel's tint, and the other painter draws the part)
    assert.equal(pass.isCrisp({ ...base, chart: 'klein', finer: 12, zoom: 12, Rpx: 329 * 12 }), false, sig); if (sig === '23f') assert.equal(pass.isCrisp({ ...base, finer: 12, zoom: 12, Rpx: 329 * 12 }), true);
    pass.destroy();
  }
});

test('the bands\' field: the half-plane has it beside an atlas of its own, the disc and Klein\'s chart beside theirs; baked once, for every pan and zoom, freed with it, and done without where the card cannot draw it', () => {
  const { m, collar } = voronoiOf('3333'), eight = voronoiOf('22222222'), colors = ['#e06040', '#40a0e0', '#60c060', '#c0a040'];
  const bench = ({ floats = true, fails = false } = {}) => {
    resetFlags();
    const gl = createMockGL(), baked = [], ints = [], laws = [], made = { n: 0 }, chain = { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: (_fbo, w, _h, opts) => { if (opts.clear === false) return true; baked.push({ w, field: opts.bandField ? opts.bandField.length : 0, whole: !!opts.wholeBands, reach: opts.bandField ? opts.bandField[0].reach : 0 }); return !(fails && opts.bandField); } };
    Object.assign(gl, { MIN: 0x8007, RGBA16F: 0x881a, HALF_FLOAT: 0x140b, uniform2fv() {}, uniform3fv() {}, uniform4fv: (loc, v) => { if (loc && loc.name === 'uBandLaw' && v[1] > 0) laws.push(v.map((x) => +x.toFixed(2))); }, uniform1i: (loc, v) => { if (loc && loc.name === 'uBands') ints.push(v); } });
    const ext = gl.getExtension, link = gl.linkProgram, tex = gl.createTexture; gl.createTexture = () => { made.n++; return tex(); }; gl.getExtension = (name) => (floats && name === 'EXT_color_buffer_float' ? {} : ext(name));
    gl.linkProgram = (p) => { link(p); p.uniformNames.push('uBands', 'uField', 'uField2', 'uBand', 'uBandInk', 'uBandLeast', 'uBandLaw', 'uBandOver'); };
    const pass = createDomainGLPass(gl, { id: 9 }, chain), draw = (o) => assert.equal(pass.render({ kind: 'H', model: m, W: 900, H: 700, dpr: 2, dark: true, colors, collar, commas: {}, marks: false, ...o }).rendered, true);
    return { gl, baked, ints, laws, made, pass, draw };
  };
  const a = bench();
  a.draw({ chart: 'uhp' });
  assert.deepEqual(a.baked, [{ w: 1024, field: 4, whole: false, reach: a.baked[0].reach }, { w: 2048, field: 0, whole: true, reach: 0 }], 'the field, then the atlas with the bands as wide as the plane has them');
  assert.ok(a.baked[0].reach > 0.1 && a.baked[0].reach < 0.5);
  pan(m, [0, 0], [0.2, 0.1]); a.draw({ chart: 'uhp', zoom: 3 }); a.draw({ chart: 'uhp', marks: true, cones: [{}] });
  assert.equal(a.baked.length, 2);
  assert.deepEqual(a.laws.map((l) => l.slice(0, 3)), [[1, 1, 1], [1, 1, 3], [1, 1, 1]], 'as wide as the still picture, whose widest band grows with the zoom');
  a.draw({ chart: 'disc' }); a.draw({ chart: 'klein' });
  assert.deepEqual(a.baked.slice(2), [{ w: 1024, field: 4, whole: false, reach: a.baked[0].reach }, { w: 2048, field: 0, whole: false, reach: 0 }], 'the disc and Klein\'s chart have one atlas, as it was, and the field beside it');
  a.draw({ chart: 'uhp' });
  assert.equal(a.baked.length, 4);
  assert.deepEqual(a.ints, [4, 4, 4, 0, 0, 4], 'at zoom 1 the disc and Klein\'s chart show the atlas, and nothing of the field');
  a.draw({ chart: 'disc', zoom: 2 }); a.draw({ chart: 'klein', zoom: 2 });
  assert.equal(a.baked.length, 4);
  assert.deepEqual(a.ints.slice(6), [4, 4], 'and the bands from the field on the way to the other painter');
  assert.ok(a.laws[4][0] > 0.3 && a.laws[4][0] < 0.9 && a.laws[4][1] === 1 && a.laws[4][2] === 2, `half way there: ${a.laws[4]}`);
  a.draw({ chart: 'disc', zoom: 2, marks: true });
  assert.deepEqual([a.baked.slice(4).map((b) => b.field), a.ints.slice(8)], [[], [4]], 'with the marks on the same atlas and its field, where they are laid over the picture');
  a.draw({ chart: 'disc', marks: true });
  assert.deepEqual([a.baked.slice(4).map((b) => b.field), a.ints.slice(9)], [[0], [0]], 'and at zoom 1, where they are in the disc\'s atlas over the bands, that atlas alone');
  a.draw({ chart: 'uhp', model: eight.m, collar: eight.collar, colors: eight.collar.map(() => '#40a0e0') });
  assert.deepEqual(a.baked.slice(5).map((b) => b.field), [4, 4, 0], 'eight features take two textures');
  const fff = voronoiOf('fff'), tinted = { model: fff.m, collar: fff.collar, colors: fff.collar.map(() => '#40a0e0') }; a.draw({ chart: 'uhp', ...tinted });
  assert.deepEqual(a.baked.slice(8).map((b) => [b.field, b.whole]), [[0, false]], 'a surface with a funnel has the atlas alone in the half-plane (its moving picture is the other painter\'s, plan-pattern.js, planPainter)');
  a.draw({ chart: 'disc', ...tinted });
  assert.deepEqual(a.baked.slice(9).map((b) => [b.field, b.whole]), [[3, false], [0, false]], 'and the field on the disc');
  const n = a.ints.length; a.draw({ chart: 'disc', zoom: 1.3, ...tinted }); a.draw({ chart: 'klein', zoom: 1.3, ...tinted });
  assert.deepEqual(a.ints.slice(n), [3, 3], 'laid over the tint on the way, on both, where the atlas has none of them'); assert.ok(a.baked.at(-1).field === 0 && a.baked.at(-2).field === 3, 'an atlas of its own, for both');
  a.pass.destroy();
  assert.ok(a.made.n >= 6 + 5, `the six atlases and the five fields: ${a.made.n}`);
  assert.equal(new Set(a.gl._stats().deletedTextures).size, a.made.n, 'every texture made is freed');
  const b = bench({ floats: false }); b.draw({ chart: 'uhp' });
  assert.deepEqual([b.baked.map((x) => [x.field, x.whole]), b.ints], [[[0, false]], [0]], 'a card that cannot draw into floats has the atlas alone, as before');
  const c = bench({ fails: true }); c.draw({ chart: 'uhp' });
  assert.deepEqual([c.baked.map((x) => [x.field, x.whole]), c.ints], [[[4, false], [0, false]], [0]], 'nor is a field used that was not drawn');
  setFlags({ 'domain.gl.bands': false }); const d = bench(); setFlags({ 'domain.gl.bands': false }); d.draw({ chart: 'uhp' }); assert.deepEqual(d.ints, [0]); resetFlags();
});

// His notes of Thu 3 Dec 2026, 18:38 (the mirror line), Fri 4 Dec, 08:48, and Wed 9 Dec, 11:11 (the generators: "exhibiting
// significant ghosting"): everything drawn on the picture moves through the picture's exposure (DESIGN_PRINCIPLES.md, 3).
test('the half-plane\'s marks and mirrors are laid over the folded picture before the shutter, by the still picture\'s painter; with no marks nothing is laid; and on the disc, whose atlas has them, neither, but where it would have them too wide', () => {
  resetFlags();
  const { m, collar } = voronoiOf('*2345'), did = [], sharp = { id: 'sharp' };
  const chain = {
    isReady: () => true, setVisible() {}, noteSharpFrame() {}, markDefaultFboDrawn() {},
    renderToFbo: (fbo, w, h, o) => { did.push(o.clear === false ? { lay: fbo && fbo.id, at: [w, h], ground: o.drawGround, light: o.srgb, cones: o.cones.length, lines: o.lines.length, collar: o.collar.length, figures: o.commas, lit: [o.selC, o.mark], strong: o.laid } : 'bake'); return true; },
    getBlurTarget: (w, h) => ({ sharpFbo: sharp, sharpTex: {}, tmpFbo: {}, tmpTex: {}, w, h, sharpSrgb: true, tmpSrgb: true }),
    applyBlurToFbo: () => { did.push('shutter'); return { blurred: true, passes: 2, taps: 12 }; },
  };
  const pass = createDomainGLPass(createMockGL(), { id: 4 }, chain), marks = { cones: [{}, {}], lines: [{}], segs: [], ideal: [] };
  const draw = (o) => { did.length = 0; return pass.render({ kind: 'H', chart: 'uhp', model: m, W: 900, H: 700, dpr: 2, dark: true, colors: collar.map(() => '#40a0e0'), collar, commas: {}, marks: true, selC: new Set([1]), ...marks, ...o }); };
  const motion = { kind: 'H', X: { k: 0, br: 0.6, bi: 0 }, open: 1 / 60, frameT: 1 / 60 };
  const still = draw({});
  assert.deepEqual(did.filter((x) => x !== 'bake'), [{ lay: null, at: [1800, 1400], ground: false, light: false, cones: 2, lines: 1, collar: 0, figures: null, lit: [null, null], strong: 1 }], 'a picture too slow for the shutter has them on it, sharp as it is');
  const moved = draw({ motion });
  assert.deepEqual(did, [{ lay: 'sharp', at: [1800, 1400], ground: false, light: true, cones: 2, lines: 1, collar: 0, figures: null, lit: [null, null], strong: 1 }, 'shutter'], 'into the picture the shutter reads, and before it');
  for (const r of [still, moved]) assert.deepEqual([r.drewCones, r.drewLines, r.drewSegs], [true, true, true], 'so that the canvas over it draws none of them again, and the meter of ghosts hears of none left sharp');
  const bare = draw({ motion, marks: false, cones: [], lines: [], segs: [], ideal: [] });
  assert.deepEqual([did, bare.drewCones], [['shutter'], false]);
  const disc = draw({ motion, chart: 'disc' });
  assert.deepEqual([did.filter((x) => x !== 'bake'), disc.drewCones], [['shutter'], true]);
  // (zoomed in the disc's would come out as much too wide as it is zoomed, and Klein's twice that: there they are laid over the picture like the half-plane's, before the shutter, the stronger the farther they have gone
  // over from the atlas's. Hub #570, 25 Dec 2026)
  const domain = buildFluidDomain(m), strong = (chart, zoom) => marksLook(bakedSwell(chart, zoom), worn(atlasStretch(chartGeom(chart, 900, 700, 0, zoom).Rpx, 2, 2048, computeHypBakeZoom(domain), domain), zoom)).laid, seen = [];
  for (const [chart, zooms] of [['disc', [1, 1.02, 1.1, 1.2, 1.3, 1.5, 3]], ['klein', [0.5, 0.59, 0.65, 0.72, 0.79, 1, 2]]]) for (const zoom of zooms) {
    const got = draw({ motion, chart, zoom }), want = strong(chart, zoom), at = `${chart} at ${zoom} times`; seen.push(want);
    assert.deepEqual([did.filter((x) => x !== 'bake').map((x) => (x.lay ? [x.lay, x.strong] : x)), got.drewCones, got.drewSegs], [want > 0 ? [['sharp', want], 'shutter'] : ['shutter'], true, true], at);
    assert.equal(pass.laysMarks({ kind: 'H', chart, model: m, W: 900, H: 700, dpr: 2, marks: true, zoom }), want > 0, `${at}: and so the page is told, which has their list to make`);
  }
  assert.ok(seen[0] === 0 && seen[6] === 1 && seen[7] === 0 && seen[13] === 1 && seen.filter((v) => v > 0 && v < 1).length >= 4, `none at zoom 1 and at half in Klein's, all of them far in, and by and by between: ${seen}`);
  assert.deepEqual([pass.laysMarks({ kind: 'H', chart: 'disc', model: m, W: 900, H: 700, dpr: 2, marks: false, zoom: 3 }), pass.laysMarks({ kind: 'H', chart: 'uhp', model: m, W: 900, H: 700, dpr: 2, marks: true, zoom: 1 })], [false, true]);
  pass.destroy();
});

// The marks in the atlas are as wide as it is drawn at zoom 1, and swelled with every zoom, twice as much in Klein's chart: ∗642's mirrors were 5 times as wide at 3.6 times as the still picture's painter has them, and
// snapped thin as that one took over (the pass over the page of 24 and 25 Dec 2026, Hub #570). For a day they changed over at 1.2 times, in one frame: far out, where the atlas has a line the thinner, o2's cut lines came
// out three times as strong.
test('the marks go over from the atlas to where they are laid over it by and by, as the picture is zoomed: begun where a line comes out a fifth too wide, over where the other painter takes over, and at no step by more than a tenth', () => {
  assert.deepEqual([bakedSwell('disc', 1), bakedSwell('disc', 3), bakedSwell('klein', 1), bakedSwell('disc', 0)], [1, 3, 2, 1]);
  // (over: at which zoom the other painter takes over, by the surface and the screen, from just past 1 on his laptop to 10 on his phone)
  for (const chart of ['disc', 'klein']) for (const over of [1.05, 1.07, 1.19, 1.3, 1.5, 1.82, 2.27, 4.2, 10.35]) {
    let was = 0, begun = 0, done = 0;
    for (let z = 0.3; z < over; z *= 1.01) {
      const { gone, laid } = marksLook(bakedSwell(chart, z), z / over), at = `${chart}, the other painter from ${over} times on, at ${z.toFixed(3)}: ${gone} gone, ${laid} laid`;
      assert.ok(gone >= was && gone <= 1 && gone - was < (over < 1.1 ? 0.35 : over < 1.3 ? 0.13 : 0.06) && laid >= gone && laid <= 1 && (gone > 0) === (laid > 0), at);
      if (chart === 'disc' && z <= 1) assert.equal(gone, 0, `${at}: nothing changes at zoom 1 and below`);
      if (gone > 0 && !begun) begun = z; if (gone > 0.999 && !done) done = z; was = gone;
      // (a line that is in both is as strong in the middle of its way as at the ends: an ink of 0.6 to 0.8)
      for (const a of [0.62, 0.74, 0.78]) { const both = 1 - (1 - a * (1 - gone)) * (1 - a * laid); assert.ok(Math.abs(both / a - 1) < 0.09, `${at}: an ink of ${a} comes out as ${both.toFixed(3)}`); }
    }
    assert.ok(begun * bakedSwell(chart, 1) <= SWOLLEN * 1.03 && marksLook(bakedSwell(chart, over), 1).gone === 1 && (!done || done * bakedSwell(chart, 1) <= SWOLLEN * 1.36), `${chart}, ${over}: begun at ${begun}, done at ${done}`);
  }
  // (where the other painter takes over within three hundredths of zoom 1 there is no way to go by, and they are the atlas's until then)
  assert.deepEqual([1.01, 1.02].map((over) => marksLook(over * 0.999, 0.999)), [{ gone: 0, laid: 0 }, { gone: 0, laid: 0 }]);
});

test('every mirror of the gallery\'s hyperbolic surfaces is a side of the piece that is folded to, and is told for one: the folding shader draws its line by that', () => {
  let places = 0, surfaces = 0;
  for (const sig of new Set(Object.values(CARDS).map((c) => c.ascii || c.sig))) {
    const m = makeModel(parseSignature(sig)); if (m.kind !== 'H' || m.st.elementary) continue;
    const dom = buildFluidDomain(m), { buf, wallCount } = packDomainWalls(dom), M = picToDomMatrix(m, dom).M, sinh = (i) => buf[4 * (2 * DOMAIN_MAX_WALLS + i) + 3], sc = scene(m, 2.4, { cache: false }), on = [];
    for (const [a, b] of sc.segs) { const L = Math.min(6, dist(a, b)); if (L > 0.01) for (const t of [0.2, 0.55, 0.8]) on.push(a.map((v, c) => (Math.sinh((1 - t) * L) * v + Math.sinh(t * L) * b[c]) / Math.sinh(L))); }
    for (const { n } of sc.lines.filter((l) => l.mirror)) { const h = Math.hypot(n[0], n[1]); for (const s of [-0.6, 0.1, 0.5]) on.push([(n[2] * n[0] * Math.cosh(s) + n[1] * Math.sinh(s)) / h, (n[2] * n[1] * Math.cosh(s) - n[0] * Math.sinh(s)) / h, h * Math.cosh(s)]); }
    let worst = 0;
    for (const p of on) {
      if (!(p[2] < 5)) continue;
      const q = apply(M, p), way = (w) => q[2] * w[2] - q[0] * w[0] - q[1] * w[1];
      for (let k = 0; k < 90; k++) { let best = -1, least = q[2] * (1 - 1e-9); for (let i = 0; i < wallCount; i++) { const d = way(dom.walls[i].w); if (d < least) { least = d; best = i; } } if (best < 0) break; const r = apply(dom.walls[best].gInv, q); r.forEach((v, c) => { q[c] = v; }); }
      let off = Infinity; for (let i = 0; i < wallCount; i++) if (sinh(i) > 0) off = Math.min(off, Math.abs(Math.asinh((way(dom.walls[i].w) - q[2]) * sinh(i))));
      worst = Math.max(worst, off); places++;
    }
    if (on.length) surfaces++;
    assert.ok(worst < 1e-4, `${sig}: a place of a mirror lies ${worst} from the nearest side that is one`);
  }
  assert.ok(surfaces >= 30 && places > 4000, `${surfaces} surfaces with mirrors, ${places} places`);
});

/** A pass over a card that keeps what the shader is told of the mirrors and the marks, by name, and a painter over it that keeps what it was handed, in `laid`, and what each atlas was made with, in `made`. */
function listening(more = {}) {
  const gl = createMockGL(), laid = [], made = [], told = {}, link = gl.linkProgram, keep = (loc, ...v) => { if (loc) told[loc.name] = v.length > 1 ? v : v[0]; };
  gl.linkProgram = (p) => { link(p); p.uniformNames.push('uMirror', 'uMirrorInk', 'uMirrorPen', 'uFadeZ', 'uMarked', 'uMarkedTex', 'uBands'); };
  Object.assign(gl, { uniform2f: keep, uniform4f: keep, uniform1f: keep, uniform1i: keep, uniform2fv() {}, uniform3fv() {}, uniform4fv() {} });
  const chain = { isReady: () => true, setVisible() {}, noteSharpFrame() {}, ...more, renderToFbo: (fbo, w, h, o) => { if (o.clear === false) laid.push(o); else { made.push(o); if (more.fails && more.fails(o)) return false; } return true; } };
  return { gl, chain, laid, made, told, pass: createDomainGLPass(gl, { id: 4 }, chain) };
}
/** How wide a mirror is in those pictures, css px (their shorter side is under 1000). */
const PEN = mirrorPen(false, MARK_MAX);
const thick = (told) => told.uMirrorPen[0], strong = (told) => told.uMirrorInk[3];

test('where the disc\'s and Klein\'s marks lie over the folded picture the shader has the mirrors, and the painter over it is handed none; but for one that is left out', () => {
  resetFlags();
  const m = makeModel(parseSignature('*2345')), { gl, chain, laid, told, pass } = listening();
  const draw = (o) => { laid.length = 0; const got = pass.render({ kind: 'H', chart: 'disc', model: m, W: 900, H: 700, dpr: 2, dark: true, colors: ['#40a0e0'], collar: [], commas: {}, marks: true, cones: [{}, {}], lines: [{}, { mirror: true }], segs: [[], [], []], ideal: [], ...o }); return [laid.flatMap((o) => [o.cones.length, o.lines.length, o.segs ? o.segs.length : 0]), strong(told) > 0, thick(told), got.drewSegs]; };
  assert.deepEqual(draw({}), [[], false, 0, true], 'at zoom 1 the disc\'s atlas has them all'); assert.equal(told.uMarked, 0);
  for (const more of [{ zoom: 3 }, { chart: 'klein' }]) assert.deepEqual(draw(more), [[2, 1, 0], true, PEN, true], `${JSON.stringify(more)}: the points and the cut lines are laid over it`);
  const ink = strong(told); assert.deepEqual([laid[0].laid, told.uMarked, told.uMirrorPen[3]], [1, 0, 1], 'as strong as the other painter has them, and as wide: the atlas that has them is not read');
  // (and they end where the page's list does, as the other painter's: chain-gl-insts.js, setFadeZUniform)
  assert.deepEqual(told.uFadeZ, [0, 0]); draw({ zoom: 3, sceneR: 6 }); assert.ok(told.uFadeZ.every((v, i) => Math.abs(v / Math.cosh([5.35, 5.97][i]) - 1) < 1e-6), String(told.uFadeZ));
  // (on the way there the picture with them is seen for the rest, and the mirrors come in as the others do)
  let was = 0; for (const zoom of [1.06, 1.12, 1.2, 1.28]) { draw({ zoom }); const { laid: by } = laid[0]; assert.ok(by > was && by < 1 && Math.abs(strong(told) / ink - by) < 1e-9 && told.uMarked > 0 && told.uMarked < 1 && told.uMarkedTex > 0 && told.uMirrorPen[3] === 1, `${zoom} times: laid ${by}, the mirrors ${strong(told)}, ${told.uMarked} of the atlas with them`); was = by; }
  assert.deepEqual(draw({ zoom: 3, cones: [], lines: [{ mirror: true }] }), [[], true, PEN, true], 'and nothing where there is nothing but mirrors: the canvas over it has none to draw either');
  assert.deepEqual(draw({ zoom: 3, omitGen: { omit: { key: 'a mirror that is lit' } } }), [[2, 2, 3], false, 0, true], 'with one of them left out, for it is lit, they are laid by the list, which knows which');
  assert.deepEqual(draw({ chart: 'uhp' }), [[2, 2, 3], true, 0, true], 'the half-plane\'s are laid, and the shader has the foot of its edge alone');
  assert.deepEqual(draw({ zoom: 3, marks: false }), [[], false, 0, false], 'with the marks off there are none');
  // (the atlas without the marks takes longer to make than a picture has: it is made while the one that has them stands, and the zoom finds it)
  let ahead = createDomainGLPass(gl, { id: 5 }, chain); const asked = (o) => ({ kind: 'H', chart: 'disc', model: m, W: 900, H: 700, dpr: 2, dark: true, colors: ['#40a0e0'], collar: [], commas: {}, marks: true, cones: [], lines: [], segs: [], ideal: [], ...o }), made = () => ahead.cacheStats().misses;
  for (const [first, chart] of [[1, 'disc'], [3, 'disc'], [1, 'klein'], [0.4, 'klein']]) {
    ahead = createDomainGLPass(gl, { id: 5 }, chain); ahead.render(asked({ zoom: first, chart })); assert.equal(made(), 1); ahead.warm(asked({ zoom: first, chart })); assert.equal(made(), 2, `opened at ${first} times, ${chart}: made ahead`);
    for (const zoom of [3, 1.5, 1.3, 1.1, 0.9, 0.7, 0.5, 0.65, 1.2]) ahead.render(asked({ zoom, chart })); assert.equal(made(), 2, 'and nothing is made as the zoom goes in, nor as it goes out');
  }
  // (and the page walks none for them)
  const none = () => false, G = chartGeom('disc', 900, 700, 0, 3), disc = { Rpx: () => G.Rpx, cornerAt: () => 2, radius: () => 2, chainGL: () => true, hasChainGL: () => true, rect: () => ({ width: 900, height: 700 }) };
  const walk = (chartKind, omits) => createPageSceneReach({ page: { view: { m, chartKind, patZoom: 3 }, print: { kind: 'chain', size: [], cornerSize: [] }, pane: { collar: [] }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } }, getDisc: () => disc, both: none, fluidy: none, strandy: () => true, figured: none, marksOn: () => true, isFrieze: none, activeEuclidChart: () => null, fluidHasStructuralOverlay: none, getProtoStats: () => null, printHasMirrors: none, leavesOut: () => omits })
    .walkOf({ m, disc, marksAlone: true, moving: true, fluid: { hasDomain: none }, governor: { tier: 0 }, lodGov: { jsEma: 1, lod: 0, hasDir: false } });
  assert.deepEqual([walk('disc', false), walk('klein', false), walk('disc', true), walk('uhp', false)].map((w) => [w.marksAlone, w.skipSegs]), [[true, true], [true, true], [true, false], [true, false]]);
});

/** The surface with its picture's middle so many units deep in the nearest cusp, a little to the side. */
function inCusp(sig, depth, aside = 0.07) {
  const m = makeModel(parseSignature(sig)), X = scene(m, 3, { cache: false }).tips.map((c) => c.X).sort((a, b) => a[2] - b[2])[0], turn = Math.atan2(X[1], X[0]), d = depth + Math.log(X[2]), across = rot(turn + Math.PI / 2);
  shift(m, mul(rot(turn), mul(tx(-d), rot(-turn)))); shift(m, mul(across, mul(tx(aside), inv(across)))); settleModel(m); assert.ok(Math.abs(cuspDepth(m) - depth) < 0.02, `${sig}: ${cuspDepth(m)} deep`); return m;
}
// (Beside a cusp with a mirror an atlas's lines are seven times as wide two units in. For a day all of a picture's marks were laid over it from 0.18 deep on: a plain drag of ∗23∞ at zoom 1 passed that every 300 px, and in one
// frame white dots stood at every cusp and the net grew brighter. The pass over the page of 24 to 26 Dec 2026, Hub #570)
test('on a surface with a mirror up a cusp the shader has the mirrors at every zoom, from an atlas without them, and nothing goes over as a hand brings the cusp in', () => {
  for (const sig of ['*23∞', '*∞∞∞', '22*∞', '*2∞∞']) {
    resetFlags(); const { made, laid, told, pass } = listening(), seen = new Set(), base = { kind: 'H', chart: 'disc', W: 1376, H: 894, dpr: 2, dark: true, colors: ['#40a0e0'], collar: [], commas: {}, marks: true, cones: [{}], lines: [], segs: [[], []], ideal: [{}] };
    for (const depth of [0.05, 0.17, 0.2, 0.6, 1.2, 1.9]) { const m = inCusp(sig, depth), got = pass.render({ ...base, model: m }); assert.equal(got.rendered, true); seen.add(JSON.stringify([laid.length, told.uMirrorPen, told.uMirrorInk, told.uMarked, got.drewSegs])); }
    assert.equal(seen.size, 1, `${sig}: ${[...seen].join(' then ')}`); assert.ok(laid.length === 0 && thick(told) === PEN && told.uMirrorPen[3] === 0 && told.uMarked === 0, `${sig}: as the atlas has them, and the shader draws them`);
    assert.ok(made.length === 1 && made[0].segs.length === 0 && !made[0].lines.some((l) => l.mirror) && made[0].drawLines === true, `${sig}: one atlas, with all its marks but those`);
    // (zoomed in the points and the cusps' dots go over as everywhere; the mirrors are there throughout, and come to their pen by the same way)
    const ink = strong(told), ways = [1.05, 1.1, 1.2].map((zoom) => { laid.length = 0; pass.render({ ...base, model: inCusp(sig, 0.6), zoom }); assert.ok(laid.length === 1 && laid[0].segs === null && Math.abs(strong(told) - ink) < 1e-9, `${sig} at ${zoom} times`); return told.uMirrorPen[3]; }); assert.ok(ways[0] > 0 && ways[2] > ways[1] && ways[1] > ways[0], `${sig}: ${ways}`);
    pass.destroy();
  }
});

// One view had two looks: opened with its marks on, a picture asked for no field, and the atlas without them was kept as it was made, before the fields' programs were there; with the marks hidden once and shown again it had one.
test('the bands have their field too where the marks are laid over the picture, and the atlas that was made before the field\'s programs were there gets it as soon as they are', () => {
  resetFlags(); const { m, collar } = voronoiOf('3333'), colors = ['#e06040', '#40a0e0', '#60c060', '#c0a040']; let there = null, asked = 0;
  const { gl, made, told, pass } = listening({ prepareFields: () => { asked++; return there; }, fails: (o) => !!o.bandField && !there }); Object.assign(gl, { MIN: 0x8007, RGBA16F: 0x881a, HALF_FLOAT: 0x140b }); const ext = gl.getExtension; gl.getExtension = (name) => (name === 'EXT_color_buffer_float' ? {} : ext(name));
  const draw = (more) => { const got = pass.render({ kind: 'H', chart: 'disc', model: m, W: 1376, H: 894, dpr: 2, dark: true, colors, collar, commas: {}, marks: true, cones: [{}], lines: [], segs: [], ideal: [], zoom: 1.8, ...more }); return [got.rendered, told.uBands]; };
  assert.deepEqual(draw({}), [true, 0], 'opened with its marks on it is drawn, the bands as the atlas has them'); assert.ok(asked > 0, 'and the programs are asked for'); const n = made.length;
  draw({}); assert.equal(made.length, n, 'nothing is tried again until they are there'); there = true;
  assert.deepEqual(draw({}), [true, 4], 'then they come from the field'); assert.deepEqual(made.slice(n).map((o) => !!o.bandField), [true], 'which is all that is made'); draw({}); assert.equal(made.length, n + 1, 'once');
  assert.deepEqual(draw({ marks: false }), [true, 4], 'as in the same picture with its marks hidden'); assert.equal(made.length, n + 1, 'which is that very atlas');
});

// His note of Fri 11 Dec 2026, 22:04: "the outline of the thing just appears and disappears". In the moving half-plane the
// faint outlines of the pieces, and the Pebbles' rims, were drawn up to five times as wide as in the still one.
const lined = (sig, kind) => { const m = makeModel(parseSignature(sig)), fs = featuresOf(m), no = Object.fromEntries(fs.map((f) => [f.key, 0])), made = kind === 'pebbles' ? printOf(m, no, 'pebbles') : voronoiOutlineOf(m, no); return { m, collar: fs.map((f) => made[f.key] || null), colors: fs.map(() => '#40a0e0') }; };

test('fieldLinesOf takes the faint outlines and the pebbles\' rims of every hyperbolic surface in the gallery, and no other picture', () => {
  for (const sig of new Set(Object.values(CARDS).map((c) => c.ascii || c.sig))) {
    if (makeModel(parseSignature(sig)).kind !== 'H') continue;
    assert.deepEqual(fieldLinesOf(lined(sig, 'outlines')), { rib: 0.011, wmax: 1.25, under: true }, sig);
    assert.deepEqual(fieldLinesOf(lined(sig, 'pebbles')), { rib: 0.014, wmax: 1.5, under: false }, `${sig}, the pebbles`);
    assert.equal(fieldLinesOf(voronoiOf(sig)), null, `${sig}, Voronoi's bands`);
  }
  const o = lined('3333', 'outlines'), wide = Object.assign(o.collar.map((c) => c && Object.assign(c.slice(), { strands: true, outlineOnly: true })), {});
  wide[1] = Object.assign([Object.assign(wide[1][0].slice(), wide[1][0], { wmax: 3 })], { strands: true, outlineOnly: true });
  for (const [what, with_] of Object.entries({ 'the Weave': { weave: [{}] }, 'two widths': { collar: wide }, 'nothing': { collar: [] } })) assert.equal(fieldLinesOf({ ...o, ...with_ }), null, what);
});

test('the thin lines\' field: beside the half-plane\'s atlas, which then goes without them, and without its ground where they lie under the figures; baked once, as wide as the still picture has them at every zoom, freed with it, and done without where the card cannot draw it', () => {
  const bench = ({ floats = true, whole = true } = {}) => {
    resetFlags();
    const gl = createMockGL(), baked = [], told = [], laws = [], waists = [], made = { tex: 0, deep: [] };
    const chain = { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: (_fbo, w, _h, o) => { baked.push(o.lineField ? `${w} ${o.lineField.ink ? 'ink' : 'way'}` : `${w}${o.noLines ? ' bare' : ''}${o.drawGround === false ? ' no ground' : ''}${o.noCuffs ? ' no waists' : ''}`); return true; } };
    Object.assign(gl, { MIN: 0x8007, RGBA16F: 0x881a, HALF_FLOAT: 0x140b, RENDERBUFFER: 0x8d41, DEPTH_ATTACHMENT: 0x8d00, DEPTH_COMPONENT24: 0x81a6, bindRenderbuffer() {}, renderbufferStorage() {}, framebufferRenderbuffer() {}, createRenderbuffer: () => { const r = {}; made.deep.push(r); return r; }, deleteRenderbuffer: (r) => { made.deep = made.deep.filter((x) => x !== r); }, uniform2f: (at, ...v) => { if (at && at.name === 'uLineLaw') told.push(v.map((x) => +x.toFixed(3))); }, uniform1i: (at, v) => { if (at && at.name === 'uLines') told.push(v); if (at && at.name === 'uCuffs') waists.push([v]); }, uniform1f: (at, v) => { if (at && at.name === 'uBandOver') waists.at(-1).push(v); }, uniform3fv() {}, uniform4fv: (at, v) => { if (at && at.name === 'uBandLaw' && v[0] < 1) laws.push([...v]); } });
    const ext = gl.getExtension, link = gl.linkProgram, tex = gl.createTexture, status = gl.checkFramebufferStatus; let last = 0;
    gl.createTexture = () => { made.tex++; return tex(); }; gl.getExtension = (name) => (floats && name === 'EXT_color_buffer_half_float' ? {} : ext(name));
    const image = gl.texImage2D; gl.texImage2D = (...a) => { last = a[2]; return image(...a); }; gl.checkFramebufferStatus = (t) => (!whole && last === gl.RGBA16F ? 0 : status(t));
    gl.linkProgram = (p) => { link(p); p.uniformNames.push('uLines', 'uLineWay', 'uLineInk', 'uLineLaw', 'uBandLaw', 'uCuffs', 'uBandOver', 'uCuff', 'uCuffInk'); };
    const pass = createDomainGLPass(gl, { id: 9 }, chain), draw = (o) => assert.equal(pass.render({ kind: 'H', W: 900, H: 700, dpr: 2, dark: true, chart: 'uhp', commas: {}, marks: false, ...o }).rendered, true);
    return { gl, baked, told, laws, waists, made, pass, draw };
  };
  const outlines = lined('3333', 'outlines'), figures = { model: outlines.m, collar: outlines.collar, colors: outlines.colors }, p = lined('3333', 'pebbles'), pebbles = { model: p.m, collar: p.collar, colors: p.colors };
  const a = bench();
  a.draw(figures);
  assert.deepEqual([a.baked, a.told], [['1024 way', '1024 ink', '2048 bare no ground'], [1, [0.022, 1.25]]]);
  a.draw({ ...figures, zoom: 3 }); a.draw({ ...figures, zoom: 0.5 });
  assert.deepEqual([a.baked.length, a.told.slice(2)], [3, [1, [0.022, 3.75], 1, [0.022, 1.25]]], 'one bake, and the widest grows with the zoom, as the still picture\'s');
  a.draw(pebbles);
  assert.deepEqual([a.baked.slice(3), a.told.slice(6)], [['1024 way', '1024 ink', '2048 bare'], [2, [0.028, 1.5]]], 'the rims lie over their pebbles');
  a.draw({ ...figures, chart: 'disc' });
  assert.deepEqual([a.baked.slice(6), a.told.slice(8)], [['2048'], [0]], 'the disc\'s atlas is the still picture too, and has them as it had');
  // (on the way to the zoom at which the other painter takes over they go over to that one's width, as the bands do, and the shader lays them. Until Sun 27 Dec 2026 all of the Pebbles' rims changed there in one frame, on Klein's chart by up to 7 px)
  a.draw({ ...pebbles, chart: 'disc', zoom: 2 }); a.draw({ ...pebbles, chart: 'klein', zoom: 2 }); a.draw({ ...pebbles, chart: 'disc', zoom: 2, marks: true, cones: [{}] });
  assert.deepEqual([a.baked.slice(7), a.told.slice(9)], [['1800 no ground'], [2, [0.028, 3], 2, [0.028, 3], 2, [0.028, 3]]], 'from the picture without them that the half-plane has, under the marks too, which alone are drawn anew');
  assert.ok(a.laws.length > 3 && a.laws.slice(-3).every(([gone, , most]) => gone > 0.3 && gone < 0.95 && most === 2), `half way there: ${a.laws.join('; ')}`);
  const c = bench(); c.draw({ ...pebbles, chart: 'disc' });
  assert.deepEqual([c.baked, c.told], [['2048'], [0]]);
  c.pass.warm({ kind: 'H', W: 900, H: 700, dpr: 2, dark: true, chart: 'disc', commas: {}, marks: false, ...pebbles });
  assert.deepEqual(c.baked.slice(1), ['1024 way', '1024 ink', '2048 bare'], 'that one is made while the picture rests');
  c.draw({ ...pebbles, chart: 'disc', zoom: 2 });
  assert.deepEqual([c.baked.length, c.told.slice(1)], [4, [2, [0.028, 3]]], 'and the zoom finds it');
  a.pass.destroy();
  assert.equal(new Set(a.gl._stats().deletedTextures).size, a.made.tex, 'every texture is freed'); assert.equal(a.made.deep.length, 0, 'and the depth buffer, at once');
  // (beside a funnel the line at its waist goes from the atlas as well there, and is laid by the shader: on Klein's chart it was three times as wide beside the Pebbles as the other painter has it, and changed with them. Over Voronoi's bands: below)
  const f = lined('23f', 'pebbles'), waists = [{ n: [0, 0, -1], f: 2 }], w = bench(); w.draw({ model: f.m, collar: f.collar, colors: f.colors, funnels: waists, chart: 'klein', zoom: 1.2 }); w.draw({ model: f.m, collar: f.collar, colors: f.colors, funnels: waists, chart: 'klein' });
  assert.deepEqual([w.baked, w.waists.map(([n, over]) => [n > 0, over])], [['1024 way', '1024 ink', '2048 bare no waists', '2048'], [[true, 2], [false, 0]]]);
  for (const [what, o] of [['no half floats', { floats: false }], ['a card that refuses such a picture', { whole: false }]]) { const b = bench(o); b.draw(figures); assert.deepEqual([b.baked, b.told], [['2048'], [0]], `${what}: the atlas alone, as before`); }
  resetFlags();
});

// His note of Fri 11 Dec 2026, 22:04: "If I zoom out, the, the outline of the thing just appears and disappears". On the
// disc the folding painter gives way to the other at a zoom of each surface's own, and the bands changed their width there
// in one frame. They go from the one width to the other on the way (bandLaw).
// And where the other painter took over within three hundredths of zoom 1 they had no way to go by, and changed in one picture still: 222222 at his laptop's size, from 1.02 times on, by 21 % of white in 2,100 cells of 8 px (Mon 28 Dec 2026).
test('bandLaw carries the bands\' width from one painter\'s to the other\'s, at every pane: nothing at zoom 1 and below, all of it where the other takes over, which is at 1.2 times at the soonest, and no step between', () => {
  const soon = [], genus2 = buildFluidDomain(makeModel(parseSignature('222222')));
  for (const { id, viewport: v, dpr } of pick('ipad-chrome,laptop,pixel-10,laptop-frame-wide')) for (const pane of new Set([v.width > 900 ? v.width / 2 : v.width, v.width])) for (const [bakeZoom, what, domain = null] of [[1, 'the largest domains'], [computeHypBakeZoom(genus2), '222222', genus2], [1.5, '3333'], [4.5, '237']]) for (const chart of ['disc', 'klein']) {
    const at = (zoom) => { const G = chartGeom(chart, pane, v.height, 0, zoom); return { zoom, ...G, law: bandLaw({ chartId: G.chartId, Rpx: G.Rpx, zoom, dpr: Math.min(2, dpr), bakeSize: 2048, bakeZoom, atlasRpx: 300, domain }) }; };
    const one = atlasStretch(at(1).Rpx, Math.min(2, dpr), 2048, bakeZoom, domain), over = bearsTo(one) / one, where = `${id}, ${pane} px wide, ${what}, ${chart} (the painters change at ${over.toFixed(2)})`;
    if (one >= 1) { assert.equal(over * one, 1, where); continue; }                                // (the other painter has it at zoom 1 already)
    assert.ok(over >= 1.2 - 1e-9 && over * one <= 1.2, where); if (one > 1 / 1.2) soon.push(one);
    assert.ok(worn(one, 1) < 1 && Math.abs(worn(one * over, over) - 1) < 1e-9 && worn(one * over * 1.01, over * 1.01) > 1, `${where}: the other painter takes over there`);
    assert.equal(at(1).law, null, `${where}: zoom 1`); assert.equal(at(0.5).law, null, `${where}: zoom 0.5`);
    assert.deepEqual(at(over * (1 + 1e-9)).law.slice(0, 2), [1, 1], `${where}: there`);
    let was = [0, 0], first = null;
    for (let z = 0.7 * Math.min(1, over); z < over; z *= 1.01) {
      const law = at(z).law; if (!law) { assert.equal(first, null, `${where}: the field goes again at ${z}`); continue; }
      if (first === null) { first = z; assert.ok(z >= 1, `${where}: it begins at ${z}`); }
      assert.ok(law[0] >= was[0] && law[0] - was[0] < 0.09 && law[1] >= was[1], `${where}: from ${was} to ${law} at ${z.toFixed(3)}`);
      was = law;
    }
    assert.ok(first && over / first > 1.15, `${where}: from ${first}`);
  }
  assert.ok(soon.length > 2 && soon.some((one) => one > 0.97), `where the atlas is as good as worn at zoom 1: ${soon}`);
  const G = chartGeom('uhp', 688, 894, 0, 2.5);
  assert.deepEqual(bandLaw({ chartId: G.chartId, Rpx: G.Rpx, zoom: 2.5, dpr: 2, bakeSize: 2048, bakeZoom: 1, atlasRpx: 300 }), [1, 1, 2.5, 300], 'the half-plane has the still picture\'s width at every zoom');
});

// (What the other painter has by its rim was in the last three pixels of the folded picture at every zoom, for an evening on Sun 27 Dec 2026: a plain ring round every disc of stones or bands as it opened. And with a colour symmetry the folding
// painter has the picture for good, for it knows which copy shows which inks: plan-pattern.js, symPainted)
test('the folding painter shows its atlas up to the disc\'s rim as the picture opens, and comes to the other painter\'s light there on the way to where that takes over; a part of what the Surface wears and ∗238c have the atlas alone', () => {
  const told = (sig, print = 'chain') => {
    resetFlags(); let said = {}; const { m, collar } = print === 'chain' ? voronoiOf(sig) : lined(sig, print), gl = createMockGL(), link = gl.linkProgram;
    Object.assign(gl, { uniform4f: (loc, ...v) => { if (loc) said[loc.name] = v; }, uniform4fv: (loc, v) => { if (loc) said[loc.name] = [...v]; } }); gl.linkProgram = (p) => { link(p); p.uniformNames.push('uBandLaw', 'uPrintMean'); };
    const pass = createDomainGLPass(gl, { id: 9 }, { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: () => true });
    return { m, isCrisp: (o) => pass.isCrisp({ kind: 'H', model: m, W: 900, H: 700, dpr: 2, chart: 'disc', ...o }), at: (zoom, more = {}) => { said = {}; assert.equal(pass.render({ kind: 'H', model: m, W: 900, H: 700, dpr: 2, dark: true, chart: 'disc', marks: false, commas: {}, collar, colors: featuresOf(m).map(() => '#40a0e0'), zoom, Rpx: 329 * zoom, sceneR: 5, ...more }).rendered, true, sig); return { gone: said.uBandLaw[0], mean: said.uPrintMean }; } };
  };
  for (const [sig, print] of [['3333', 'chain'], ['3333', 'pebbles'], ['*22222', 'chain'], ['237', 'pebbles']]) {
    const t = told(sig, print); let over = 1; while (t.isCrisp({ zoom: over, Rpx: 329 * over })) over *= 1.005;
    assert.ok(over > 1.2, `${sig}: the painters change at ${over}`);
    for (const zoom of [0.6, 1, Math.max(1, 0.66 * over)]) assert.equal(t.at(zoom).gone, 0, `${sig} ${print} at ${zoom}: the atlas alone`);
    let was = 0; for (let z = 1; z < over; z *= 1.01) { const { gone: is, mean } = t.at(z); assert.ok(is >= was && is - was < 0.12, `${sig} ${print}: from ${was} to ${is} at ${z.toFixed(3)}`); if (is) assert.ok(mean[3] > 0.1 && mean[3] < 1, `${sig} ${print}: ${mean}`); was = is; }
    assert.ok(was > 0.99, `${sig} ${print}: ${was} of the way where the other takes over`);
    assert.equal(t.at(0.99 * over, { finer: 2 }).gone, 0, `${sig}: a part of what the Surface wears`); for (const chart of ['klein', 'uhp', 'band']) assert.equal(t.at(0.9 * over, { chart }).mean[3], 0, `${sig} in ${chart}`);
  }
  const three = told('*238c'); for (const zoom of [1, 3, 9]) assert.equal(three.at(zoom).gone, 0, `∗238c at ${zoom}`);
});

test('beside a funnel and on Klein\'s chart the picture goes over to the bare ground that the other painter has by its rim, and the shutter of a flick is told of that ring', () => {
  const slot = (wPx, hPx) => ({ w: wPx, h: hPx, sharpFbo: { id: 901 }, sharpTex: { id: 902 }, sharpSrgb: true, tmpFbo: { id: 903 }, tmpTex: { id: 904 }, tmpSrgb: true });
  const said = (sig, zoom, chart = 'disc') => {
    const { m, collar } = voronoiOf(sig), gl = createMockGL(), told = {}, link = gl.linkProgram; resetFlags();
    Object.assign(gl, { uniform2fv() {}, uniform3fv() {}, uniform1f: (at, v) => { if (at) told[at.name] = v; }, uniform4f: (at, ...v) => { if (at) told[at.name] = v; }, uniform4fv: (at, v) => { if (at) told[at.name] = [...v]; }, uniform2f: (at, ...v) => { if (at) told[at.name] = v; } });
    gl.linkProgram = (p) => { link(p); p.uniformNames.push('uBandLaw', 'uPrintMean', 'uPast', 'uGoes', 'uFadeZ'); };
    const pass = createDomainGLPass(gl, { id: 9 }, { isReady: () => true, setVisible() {}, noteSharpFrame() {}, renderToFbo: () => true, getBlurTarget: slot, applyBlurToFbo: (_src, _to, _w, _h, how) => { told.bareFrom = how.bareFrom; return { blurred: true, passes: 2, taps: 16, effectiveTaps: 90, steps: 2 }; } });
    assert.equal(pass.render({ kind: 'H', model: m, W: 900, H: 700, dpr: 2, dark: true, chart, marks: false, commas: null, collar, colors: featuresOf(m).map(() => '#40a0e0'), zoom, Rpx: 329 * zoom, sceneR: 5, motion: { X: { k: 0, br: 9, bi: 0 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, tent: true, taps: 12 } }).blurActive, true, sig); pass.destroy();
    return { gone: told.uBandLaw[0], light: told.uPrintMean[3], past: told.uPast, goes: told.uGoes, fades: told.uFadeZ[1] > 0, bareFrom: told.bareFrom };
  };
  const near = said('3333', 2), far = said('3333', 1), klein = said('3333', 2, 'klein'), funnel = said('23f', 1.2);
  assert.ok(far.gone === 0 && near.gone > 0.2 && near.gone < 1 && near.light > 0.2 && near.past[1] > 0.1 && near.past[3] === 1 && near.goes === 1 && near.fades, JSON.stringify(near));
  assert.deepEqual([klein.light, klein.past, klein.goes, funnel.light, funnel.past[3]], [0, near.past, 1, 0, 1], 'to the bare ground, and by the same law');
  assert.ok(funnel.goes > 0.3 && funnel.goes < 0.95, `but for the band round the open end, which stays: ${funnel.goes} of it goes`);
  assert.deepEqual([far, near, klein, funnel, said('23f', 0.7)].map((x) => x.bareFrom), [0, 0, 5, 5, 0], 'and a flick\'s shutter is told how far out the print goes where the ring is bare');
});

test('colorSym (*238c) keeps canonical bake targetRpx >= 380 and zoom-invariant across z=1..24', () => {
  const mSym = makeModel(parseSignature('*238c'));
  const domSym = buildFluidDomain(mSym);
  assert.ok(domSym && domSym.colorSym, '*238c domain carries colorSym');

  const k1 = buildDomainBakeKey({ kind: 'H', model: mSym, Rpx: 268, zoom: 1, dark: true }, domSym, 2048, 5.5);
  const k24 = buildDomainBakeKey({ kind: 'H', model: mSym, Rpx: 268 * 24, zoom: 24, dark: true }, domSym, 2048, 5.5);
  assert.equal(k1, k24, 'colorSym bake key stays zoom-invariant across z=1..24');
  assert.match(k1, /\|r=380$/, 'colorSym enforces targetRpx >= 380 on 900x760 viewport');

  const mPlain = makeModel(parseSignature('3333'));
  const domPlain = buildFluidDomain(mPlain);
  const kp1 = buildDomainBakeKey({ kind: 'H', model: mPlain, Rpx: 268, zoom: 1, dark: true }, domPlain, 2048, 2.0);
  assert.match(kp1, /\|r=268$/, 'non-colorSym matches baseRpx=268 for seamless chain-gl handoff');
});

test('642 scrolls selection/names/preview keep domain-gl active with 0 re-bakes and oo Voronoi caches wall UBO with tight fold cap', () => {
  resetFlags();
  const m642 = makeModel(parseSignature('642'));
  const dom642 = buildFluidDomain(m642);
  const kBase = buildDomainBakeKey({ kind: 'H', model: m642, Rpx: 268, dark: false }, dom642, 2048, 3.25);
  const kSel = buildDomainBakeKey({
    kind: 'H', model: m642, Rpx: 268, dark: false,
    sel: { cones: new Set([2]), cuts: new Set() },
    names: ['P6', 'Q4', 'R2'],
    preview: { a: [0, 0, 1], b: [0.3, 0, Math.hypot(1, 0.3)] },
  }, dom642, 2048, 3.25);
  assert.equal(kBase, kSel, 'selection/names/preview do not invalidate domain-gl bake key');

  // oo (18 walls) Voronoi: wall UBO uploaded once per domain across repeated panned draws, tight fold budget still folds 100%
  const mOO = makeModel(parseSignature('oo'));
  const domOO = buildFluidDomain(mOO);
  assert.equal(domOO.walls.length, 18, 'oo has 18 Dirichlet walls');
  const packed = packDomainWalls(domOO);
  const capDisc = foldStepsForDomain(domOO, packed.inradiusCosh, 0);
  const capKlein = foldStepsForDomain(domOO, packed.inradiusCosh, 2);
  assert.ok(capDisc <= 24, `oo disc fold cap is tight (${capDisc} <= 24 vs old 56)`);
  assert.ok(capKlein <= 16, `oo Klein fold cap is tight (${capKlein} <= 16)`);

  // Verify every sampled disc/Klein point on oo folds completely within capDisc/capKlein (0 stuck points)
  let seed = 1337;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const id3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let i = 0; i < 400; i++) {
    const r = Math.sqrt(i < 200 ? rnd() * 0.998 : 0.95 + rnd() * 0.048);
    const a = rnd() * 2 * Math.PI;
    const pos = [400 + 360 * r * Math.cos(a), 400 - 360 * r * Math.sin(a)];
    const sDisc = computeHypSampleAndJacobian(pos, { chart: 'disc', cx: 400, cy: 400, Rpx: 360 }, id3, domOO, 2048, 1.1, [1, 1], capDisc);
    assert.ok(sDisc.steps < capDisc, `oo disc sample folded in ${sDisc.steps} < ${capDisc} steps`);
    const sKlein = computeHypSampleAndJacobian(pos, { chart: 'klein', cx: 400, cy: 400, Rpx: 360 }, id3, domOO, 2048, 1.1, [1, 1], capKlein);
    assert.ok(sKlein.steps < capKlein, `oo Klein sample folded in ${sKlein.steps} < ${capKlein} steps`);
  }

  // Verify wall UBO upload is cached across repeated pan frames on oo
  const gl = createMockGL();
  const mockChain = {
    isReady: () => true,
    setVisible: () => {},
    renderToFbo: () => true,
    getBlurTarget: (wPx, hPx) => ({ w: wPx, h: hPx, sharpFbo: { id: 1 }, sharpTex: { id: 2 }, sharpSrgb: true, tmpFbo: { id: 3 }, tmpTex: { id: 4 }, tmpSrgb: true }),
    applyBlurToFbo: () => ({ blurred: true, passes: 2, taps: 12, effectiveTaps: 144, jitter: false }),
  };
  const pass = createDomainGLPass(gl, { id: 88 }, mockChain);
  for (let i = 0; i < 8; i++) {
    const res = pass.render({ kind: 'H', model: mOO, W: 900, H: 700, dpr: 2, chart: 'disc', dark: false, colors: ['#0072B2', '#D55E00', '#009E73', '#882E72'] });
    assert.equal(res.rendered, true);
  }
  assert.equal(pass.getMetrics().wallUploads, 1, 'oo wall UBO uploaded once across 8 pan frames');
  pass.destroy();
});
