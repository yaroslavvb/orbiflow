import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature, pan, shift } from '../src/model.js';
import { flag, setFlags, resetFlags } from '../src/flags.js';
import { chartGeom } from '../src/chart.js';
import { apply, det, inv, rot, mul, tx } from '../src/hyp.js';
import { buildFluidDomain, picToDomMatrix, foldPoint } from '../src/fluid-domain.js';
import {
  DOMAIN_MAX_WALLS,
  DOMAIN_CACHE_SLOTS,
  foldStepsForDomain,
  DOMAIN_H_VS,
  DOMAIN_H_FS,
  DOMAIN_E_VS,
  DOMAIN_E_FS,
  DomainBakeCache,
  buildDomainBakeKey,
  litBandsOf,
  packDomainWalls,
  computeEuclidBakeMetrics,
  computeHypSampleAndJacobian,
  computeEuclidSampleAndJacobian,
  canRenderDomainGL,
  createDomainGLPass,
  FAR_TEXELS,
  farTexels,
} from '../src/domain-gl.js';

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

test('hyperbolic analytic 2x2 Jacobian matches central finite differences across Disc, UHP, Klein', () => {
  const sigs = ['*238', '237', '*23∞', '3333', 'f*'];
  const charts = ['disc', 'uhp', 'klein'];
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

  // > 72 walls triggers clean fallback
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

  // Pan and switch to Klein -> MUST hit cache without re-baking!
  pan(m, [0, 0], [0.35, -0.22]);
  const res2 = pass.render({
    kind: 'H', model: m, W: 800, H: 800, dpr: 2, chart: 'klein', dark: true, colors: ['#e06040', '#40a0e0', '#60c060'],
    motion: { X: { k: 0, br: 1.5, bi: 0 }, open: 1 / 30, tent: true, taps: 12 },
  });
  assert.equal(res2.rendered, true);
  assert.equal(res2.cacheHit, true);
  assert.equal(bakeCalls, 1);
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
  assert.deepEqual(opaqueRimSeq, [0, 1], 'uOpaqueRim=0 crisp Disc, uOpaqueRim=1 blurred Klein');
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
  assert.equal(st.hits, 3);

  pass.destroy();
  assert.equal(gl._stats().deletedTextures.length, 3);
  assert.equal(gl._stats().deletedFbos.length, 3);
  assert.equal(gl._stats().deletedProgs.length, 2);
  assert.equal(gl._stats().deletedBufs.length, 1);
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
