import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSphereFluidGL,
  globeSheetRadius,
  SPHERE_CHART_PACE,
  sphereChartPace,
  SPHERE_FLUID_SHADERS,
  buildSphereMrtShader,
  MAX_SPHERE_SPLAT_COPIES,
  MAX_SPHERE_GROUP,
  SPHERE_SIM_RES_DESKTOP,
  SPHERE_SIM_RES_PHONE,
  SPHERE_DYE_RES_DESKTOP,
  SPHERE_DYE_RES_PHONE,
  cubeDirJS,
} from '../src/fluid-sphere-gl.js';
import { setFlags, flag } from '../src/flags.js';
import {
  PEIRCE_K,
  PEIRCE_TILE,
  PEIRCE_PERIOD,
  PEIRCE_LUT_SIZE,
  PEIRCE_LUT_GLSL,
  createPeirceLut,
  peirceToS2,
} from '../src/sphere-chart.js';
import { createSphereCubemapPass } from '../src/sphere-gl.js';
import { TENT_PASS1_FS, TENT_PASS2_FS } from '../src/fluid-sphere-shaders.js';
import { fluidGroundGLSL } from '../src/fluid-shaders-common.js';
import { buildFluidDomain, picToDomMatrix, starterSplats, strokeSplats, tcSigOf } from '../src/fluid-domain.js';
import { tcParse, tcSet, tcClear } from '../src/tc-store.js';
import { makeModel, parseSignature } from '../src/model.js';
import { createMockGl } from './_gl-mock.js';
import './_links-beside.js';

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

function checkBalancedDelimiters(src, name) {
  const clean = stripComments(src);
  const stack = [];
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const close = new Set([')', '}', ']']);
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (close.has(ch)) {
      const expected = stack.pop();
      assert.equal(ch, expected, `${name}: mismatched delimiter '${ch}' (expected '${expected}')`);
    }
  }
  assert.equal(stack.length, 0, `${name}: unclosed delimiters ${stack.join('')}`);
}

function createMockSphereGL({ fboFloatComplete = true, maxDrawBuffers = 0, maxColorAttachments = 0, maxTileBytes = Infinity } = {}) {
  function inferTag(src) {
    for (const [name, s] of Object.entries(SPHERE_FLUID_SHADERS)) {
      if (s === src) return name;
    }
    if (src.includes('uGroupTex') && src.includes('uGroupSize')) return 'BAKE_FOLD_FS';
    if (src.includes('uDyeHat')) return 'MACCORMACK_DYE_FS';
    if (src.includes('uPktRange') && src.includes('uPktColor')) return 'SPLAT_DYE_FS';
    if (src.includes('uPktRange') && src.includes('uSplatV3')) return 'SPLAT_VEL_FS';
    if (src.includes('uReachRad') && !src.includes('uDyeHat')) return 'SEEP_DYE_FS';
    if (src.includes('uGroupTex') && src.includes('uVelocity')) return 'SYNC_VEL_FS';
    if (src.includes('uGroupTex') && src.includes('uDye')) return 'SYNC_DYE_FS';
    if (src.includes('uCurlStrength')) return 'VORTICITY_FS';
    if (src.includes('uOmega')) return 'PRESSURE_FS';
    if (src.includes('uPressure') && src.includes('uVelocity')) return 'GRAD_SUB_FS';
    if (src.includes('uVelocity') && src.includes('uDye') && src.includes('uDt')) return 'ADVECT_DYE_FS';
    if (src.includes('uVelocity') && src.includes('uDt') && src.includes('uDissip')) return 'ADVECT_VEL_FS';
    if (src.includes('dot(vR - vL, e1)')) return 'DIVERGENCE_FS';
    if (src.includes('dot(vR - vL, e2)')) return 'CURL_FS';
    return 'unknown';
  }

  // This file's copy: programs tagged by inferTag and no extensions; cube and array textures, the group's uploads, the
  // draws by program and those into a target counted; a float target incomplete when fboFloatComplete is false, and one
  // whose attachments need more than maxTileBytes a pixel; the MRT members only where maxDrawBuffers is given.
  let curProg = null;
  let curFbo = null;
  const { gl, events: stats } = createMockGl({
    tagOf: inferTag, ext: null,
    without: [
      'REPEAT', 'RG16F', 'RG32F', 'RG', 'UNIFORM_BUFFER', 'DYNAMIC_DRAW', 'INVALID_INDEX', 'POINTS', 'ZERO', 'ONE',
      'ONE_MINUS_SRC_ALPHA', 'CONSTANT_COLOR', 'getUniformBlockIndex', 'uniformBlockBinding', 'deleteVertexArray',
      'createBuffer', 'bindBuffer', 'bufferData', 'bufferSubData', 'bindBufferBase', 'texSubImage2D', 'enable',
      'blendFunc', 'blendColor', 'uniform2i',
    ],
    own: (gl, stats) => {
      Object.assign(stats, { cubeTextures: 0, arrayTextures: 0, drawsByProgram: new Map(), offscreenDraws: 0, drawBuffersCalls: 0, groupUploads: [] });
      const own = {
        TEXTURE_2D_ARRAY: 0x8c1a,
        MAX_DRAW_BUFFERS: 0x8824,
        MAX_COLOR_ATTACHMENTS: 0x8cdf,
        FRAMEBUFFER_UNSUPPORTED: 0x8cdd,
        _lastFmt: 0,
        useProgram: (p) => { curProg = p; },
        bindTexture: (target, tex) => {
          if (target === gl.TEXTURE_CUBE_MAP && tex && !tex._countedCube) {
            tex._countedCube = true;
            stats.cubeTextures++;
          }
          if (target === gl.TEXTURE_2D_ARRAY && tex && !tex._countedArr) {
            tex._countedArr = true;
            stats.arrayTextures++;
          }
        },
        texImage2D: (target, _lvl, internalFormat, w, h, _border, _fmt, _type, data) => {
          gl._lastFmt = internalFormat;
          if (target === gl.TEXTURE_2D && internalFormat === gl.RGBA32F && w === 4 && data) {
            stats.groupUploads.push({ w, h, len: data.length });
          }
        },
        bindFramebuffer: (_t, fbo) => { curFbo = fbo; },
        checkFramebufferStatus: () => {
          if (!fboFloatComplete && (gl._lastFmt === gl.RGBA16F || gl._lastFmt === gl.R16F || gl._lastFmt === gl.RGBA32F)) {
            return gl.FRAMEBUFFER_UNSUPPORTED;
          }
          if (Number.isFinite(maxTileBytes) && curFbo && curFbo._bufs) {
            const bpp = gl._lastFmt === gl.RGBA32F ? 16 : gl._lastFmt === gl.RGBA16F ? 8 : gl._lastFmt === gl.R16F ? 2 : 4;
            if (bpp * curFbo._bufs > maxTileBytes) return gl.FRAMEBUFFER_UNSUPPORTED;
          }
          return gl.FRAMEBUFFER_COMPLETE;
        },
        drawArrays: () => {
          const k = curProg ? curProg.tag : 'unknown';
          stats.drawsByProgram.set(k, (stats.drawsByProgram.get(k) || 0) + 1);
          if (curFbo) stats.offscreenDraws++;
        },
      };
      if (maxDrawBuffers > 0) {
        Object.assign(own, {
          getParameter: (pname) => {
            if (pname === gl.MAX_DRAW_BUFFERS) return maxDrawBuffers;
            if (pname === gl.MAX_COLOR_ATTACHMENTS) return maxColorAttachments || maxDrawBuffers;
            return 0;
          },
          drawBuffers: (bufs) => {
            stats.drawBuffersCalls++;
            if (curFbo && Array.isArray(bufs)) curFbo._bufs = bufs.length;
          },
          texImage3D: (_target, _lvl, internalFormat) => { gl._lastFmt = internalFormat; },
          framebufferTextureLayer: () => {},
        });
      }
      return own;
    },
  });
  return { gl, stats };
}

test('SPHERE_FLUID_SHADERS has valid #version 300 es syntax and cubemap sphere physics invariants', () => {
  assert.equal(MAX_SPHERE_SPLAT_COPIES, 12);
  assert.equal(MAX_SPHERE_GROUP, 512);
  assert.equal(SPHERE_SIM_RES_DESKTOP, 96);
  assert.equal(SPHERE_SIM_RES_PHONE, 64);
  assert.equal(SPHERE_DYE_RES_DESKTOP, 512);
  assert.equal(SPHERE_DYE_RES_PHONE, 256);

  const entries = Object.entries(SPHERE_FLUID_SHADERS).filter(
    ([k, v]) => (k.endsWith('_VS') || k.endsWith('_FS')) && typeof v === 'string'
  );
  assert.equal(entries.length, 16);

  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('precision highp int;'), `${name}: missing precision highp int`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    checkBalancedDelimiters(src, name);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying`);
    if (name.endsWith('_VS')) {
      assert.ok(src.includes('gl_VertexID') && src.includes('gl_Position'));
    } else {
      assert.ok(/\bout\s+vec4\s+o\s*;/.test(src), `${name}: missing out vec4 o`);
    }
  }

  // Zero octahedral shortcuts: pure cubemap + 3D extrinsic tangent velocity
  for (const [name, src] of entries) {
    assert.ok(!src.includes('octEncode'), `${name}: must not use octahedral projection`);
    assert.ok(!src.includes('octBasis'), `${name}: must not use singular octBasis`);
  }

  // Full-sphere damped Jacobi pressure solve (no fold freeze!)
  assert.ok(SPHERE_FLUID_SHADERS.PRESSURE_FS.includes('uniform samplerCube uPressure;'));
  assert.ok(SPHERE_FLUID_SHADERS.PRESSURE_FS.includes('mix(pC, pJac, uOmega)'));
  assert.ok(!SPHERE_FLUID_SHADERS.PRESSURE_FS.includes('uFold'), 'PRESSURE_FS must solve full sphere without fold freeze');

  // Exact parallel transport + RK2 advection + MacCormack neighborhood clamp including phiHat
  assert.ok(SPHERE_FLUID_SHADERS.ADVECT_VEL_FS.includes('rk2Trace('));
  assert.ok(SPHERE_FLUID_SHADERS.ADVECT_VEL_FS.includes('parallelTransport('));
  assert.ok(SPHERE_FLUID_SHADERS.MACCORMACK_DYE_FS.includes('min(phiHat,'));
  assert.ok(SPHERE_FLUID_SHADERS.MACCORMACK_DYE_FS.includes('max(phiHat,'));
  assert.ok(SPHERE_FLUID_SHADERS.MACCORMACK_DYE_FS.includes('clamp(phiCorr, cMin, cMax)'));

  // Display uses seamless samplerCube + shutter + specular relief
  assert.ok(SPHERE_FLUID_SHADERS.DISPLAY_FS.includes('uniform samplerCube uDyeCube;'));
  assert.ok(SPHERE_FLUID_SHADERS.DISPLAY_FS.includes('textureLod(uDyeCube,'));
  assert.ok(SPHERE_FLUID_SHADERS.DISPLAY_FS.includes('uPicToDomPrev'));
  assert.ok(SPHERE_FLUID_SHADERS.DISPLAY_FS.includes('dFdx(') && SPHERE_FLUID_SHADERS.DISPLAY_FS.includes('dFdy('));
});

test('GLES 3.0 cubeDirJS is continuous across all 12 cube edges and exact at all 8 corners', () => {
  const eps = 1e-12;
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // Check all 12 edge pairs: (faceA, edgeA(t)) === (faceB, edgeB(t)) for t in [0, 1]
  const edges = [
    [(t) => cubeDirJS(0, 0, t), (t) => cubeDirJS(4, 1, t)], // +X left  <-> +Z right
    [(t) => cubeDirJS(0, 1, t), (t) => cubeDirJS(5, 0, t)], // +X right <-> -Z left
    [(t) => cubeDirJS(1, 1, t), (t) => cubeDirJS(4, 0, t)], // -X right <-> +Z left
    [(t) => cubeDirJS(1, 0, t), (t) => cubeDirJS(5, 1, t)], // -X left  <-> -Z right
    [(t) => cubeDirJS(2, t, 1), (t) => cubeDirJS(4, t, 0)], // +Y top   <-> +Z bottom
    [(t) => cubeDirJS(2, t, 0), (t) => cubeDirJS(5, 1 - t, 0)], // +Y bot <-> -Z bottom
    [(t) => cubeDirJS(3, t, 0), (t) => cubeDirJS(4, t, 1)], // -Y bot   <-> +Z top
    [(t) => cubeDirJS(3, t, 1), (t) => cubeDirJS(5, 1 - t, 1)], // -Y top <-> -Z top
    [(t) => cubeDirJS(0, t, 0), (t) => cubeDirJS(2, 1, 1 - t)], // +X bot <-> +Y right
    [(t) => cubeDirJS(0, t, 1), (t) => cubeDirJS(3, 1, t)],     // +X top <-> -Y right
    [(t) => cubeDirJS(1, t, 0), (t) => cubeDirJS(2, 0, t)],     // -X bot <-> +Y left
    [(t) => cubeDirJS(1, t, 1), (t) => cubeDirJS(3, 0, 1 - t)], // -X top <-> -Y left
  ];
  for (let e = 0; e < edges.length; e++) {
    const [fa, fb] = edges[e];
    for (const t of [0, 0.17, 0.5, 0.83, 1]) {
      const pa = fa(t), pb = fb(t);
      assert.ok(dist3(pa, pb) < eps, `edge ${e} mismatch at t=${t}: ${pa} vs ${pb}`);
    }
  }
  // Check South Pole (0, 0, -1) is at exact center of face 5 (-Z)
  assert.ok(dist3(cubeDirJS(5, 0.5, 0.5), [0, 0, -1]) < eps);
  // Check North Pole (0, 0, +1) is at exact center of face 4 (+Z)
  assert.ok(dist3(cubeDirJS(4, 0.5, 0.5), [0, 0, 1]) < eps);
});

test('discrete geodesic 4-point divergence and parallel transport match exact S^2 identities', () => {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const add = (a, b, s = 1) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
  const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

  const faceFrame = (face, p) => {
    const ref = face <= 1 ? [0, 1, 0] : face <= 3 ? [0, 0, 1] : [1, 0, 0];
    const e1 = norm(cross(ref, p));
    const e2 = cross(p, e1);
    return [e1, e2];
  };

  const w = [0.37, -0.81, 0.45];
  const solidBody = (q) => cross(w, q);
  const gradZ = (q) => [-q[2] * q[0], -q[2] * q[1], 1 - q[2] * q[2]];

  const res = SPHERE_SIM_RES_DESKTOP;
  let maxSolidDiv = 0;
  let maxHarmonicErr = 0;

  for (let face = 0; face < 6; face++) {
    for (const u of [0.01, 0.25, 0.5, 0.75, 0.99]) {
      for (const v of [0.01, 0.25, 0.5, 0.75, 0.99]) {
        const p = cubeDirJS(face, u, v);
        const [e1, e2] = faceFrame(face, p);
        assert.ok(Math.abs(dot(cross(e1, e2), p) - 1) < 1e-12, 'frame must be right-handed');
        const delta = (2 / res) * Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2]));
        const c = Math.cos(delta), s = Math.sin(delta);
        const pR = add(scale(p, c), e1, s);
        const pL = add(scale(p, c), e1, -s);
        const pT = add(scale(p, c), e2, s);
        const pB = add(scale(p, c), e2, -s);

        const dSolid = (dot(add(solidBody(pR), solidBody(pL), -1), e1) + dot(add(solidBody(pT), solidBody(pB), -1), e2)) / (2 * delta);
        maxSolidDiv = Math.max(maxSolidDiv, Math.abs(dSolid));

        const dHarm = (dot(add(gradZ(pR), gradZ(pL), -1), e1) + dot(add(gradZ(pT), gradZ(pB), -1), e2)) / (2 * delta);
        maxHarmonicErr = Math.max(maxHarmonicErr, Math.abs(dHarm - (-2 * p[2])));
      }
    }
  }
  assert.ok(maxSolidDiv < 1e-12, `solid-body div must vanish identically, got ${maxSolidDiv}`);
  assert.ok(maxHarmonicErr < 1e-3, `div(grad z) must match -2z, max err ${maxHarmonicErr}`);

  // Parallel transport preserves norm, orthogonality to target, and exact tangent along geodesic
  const a = norm([0.2, -0.5, -0.84]);
  const b = norm([0.4, -0.2, -0.89]);
  const w0 = add([1.2, -0.7, 0.3], a, -dot([1.2, -0.7, 0.3], a));
  const denom = 1 + dot(a, b);
  const w1 = add(w0, add(a, b), -dot(w0, b) / denom);
  assert.ok(Math.abs(dot(w1, b)) < 1e-12, 'transported vector must be tangent at destination');
  assert.ok(Math.abs(Math.hypot(...w1) - Math.hypot(...w0)) < 1e-12, 'parallel transport must be isometric');
});

test('bare sphere 1 skips fold baking and sync passes, while G > 1 bakes GPU folds and syncs', () => {
  const { gl, stats } = createMockSphereGL({ fboFloatComplete: true });
  const solver = createSphereFluidGL(gl, { isPhone: false });
  assert.equal(solver.simFaceRes, 96);
  assert.equal(solver.dyeFaceRes, 512);
  assert.equal(solver.dyeRes, 1024);
  assert.equal(solver.pressureIters, 14);
  assert.equal(solver.format, 'R16F/RGBA16F');
  assert.equal(stats.programsCompiled, 14); // 9 sim + 3 fused dye + display + lean dye fold baker (syncDye/seepDye lazy)

  // Bare sphere `1` (|G| == 1): zero fold baking, zero syncVel/syncDye draws
  const m1 = makeModel(parseSignature('1'));
  const d1 = buildFluidDomain(m1);
  solver.setDomain(d1, { preserve: false });
  assert.equal(stats.groupUploads.length, 0);
  assert.equal(stats.drawsByProgram.get('BAKE_FOLD_FS') || 0, 0);

  const splats1 = starterSplats(d1, 2);
  assert.equal(solver.step({ dt: 1 / 60, splats: splats1, seepRate: 0.1 }), true);
  assert.equal(stats.drawsByProgram.get('SYNC_VEL_FS') || 0, 0);
  assert.equal(stats.drawsByProgram.get('SYNC_DYE_FS') || 0, 0);
  assert.equal(stats.drawsByProgram.get('SPLAT_DYE_FS'), 6); // 2 packets batched into 1 cubemap pass!
  assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 14 * 6);
  // Default fluid.fusePasses=true fuses seep into MACCORMACK_DYE_FS
  assert.equal(stats.drawsByProgram.get('SEEP_DYE_FS') || 0, 0);
  assert.equal(stats.drawsByProgram.get('MACCORMACK_DYE_FS'), 6);
  assert.equal(solver.render({
    wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260,
    dark: false, picToDom: picToDomMatrix(m1, d1), before: picToDomMatrix(m1, d1), nTaps: 4, open: 1, turn: 1,
  }), true);

  // Orbifolds with |G| > 1 including large *22(99) (|G| = 396)
  for (const sig of ['2*2', '*532', '*22(99)']) {
    stats.drawsByProgram.clear();
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    const uploadsBefore = stats.groupUploads.length;
    solver.setDomain(dom, { preserve: false });
    assert.equal(stats.groupUploads.length, uploadsBefore + 1);
    assert.equal(stats.groupUploads[stats.groupUploads.length - 1].h, dom.group.length);
    assert.equal(stats.drawsByProgram.get('BAKE_FOLD_FS'), 12); // 6 sim faces + 6 dye faces

    // Re-setting same domain key with preserve: true skips re-baking fold LUTs
    stats.drawsByProgram.clear();
    solver.setDomain(dom, { preserve: true });
    assert.equal(stats.drawsByProgram.get('BAKE_FOLD_FS') || 0, 0);
    assert.equal(stats.drawsByProgram.get('SYNC_VEL_FS'), 6);
    // (the ink by its step's program, which is there: until Fri 25 Dec 2026 by SYNC_DYE_FS, which was made in the frame that asked)
    assert.deepEqual(['ADVECT_DYE_FS', 'SYNC_DYE_FS'].map((name) => stats.drawsByProgram.get(name) || 0), [6, 0]);

    // Fused step (default): SYNC_DYE and SEEP_DYE are fused into advectDye/macCormackDye while SYNC_VEL runs 1 pass!
    stats.drawsByProgram.clear();
    const st = strokeSplats(m, dom, { p: [0, 0, 1] }, { p: [0.1, 0.1, 0.99] }, [0.2, 0.8, 0.9]);
    assert.equal(solver.step({ dt: 1 / 60, splats: st, seepRate: 0.1 }), true);
    assert.equal(stats.drawsByProgram.get('SYNC_VEL_FS'), 6);
    assert.equal(stats.drawsByProgram.get('SYNC_DYE_FS') || 0, 0);
    assert.equal(stats.drawsByProgram.get('SEEP_DYE_FS') || 0, 0);
    assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 14 * 6);

    // Unfused step (useFuse: false): preserves separate SYNC_VEL (6), SYNC_DYE (12), and SEEP_DYE (6)
    stats.drawsByProgram.clear();
    assert.equal(solver.step({ dt: 1 / 60, splats: st, seepRate: 0.1, useFuse: false }), true);
    assert.equal(stats.drawsByProgram.get('SYNC_VEL_FS'), 6);
    assert.equal(stats.drawsByProgram.get('SYNC_DYE_FS'), 12);
    assert.equal(stats.drawsByProgram.get('SEEP_DYE_FS'), 6);
    assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 14 * 6);
  }

  solver.clear();
  solver.destroy();
  assert.equal(stats.deletedPrograms, stats.programsCompiled);
  assert.ok(stats.deletedTextures >= 9);
  assert.ok(stats.deletedFbos >= 54);
});

test('MRT-6 and MRT-3 shaders compile cleanly and cut cubemap FBO passes from 162 -> 23 with perfHooks & knobs', () => {
  // Verify generated MRT-3 and MRT-6 shaders are valid GLSL ES 3.00
  for (const w of [3, 6]) {
    for (const name of [
      'BAKE_FOLD_FS', 'SPLAT_VEL_FS', 'SPLAT_DYE_FS', 'SYNC_VEL_FS', 'SYNC_DYE_FS',
      'CURL_FS', 'VORTICITY_FS', 'DIVERGENCE_FS', 'PRESSURE_FS', 'GRAD_SUB_FS',
      'ADVECT_VEL_FS', 'ADVECT_DYE_FS', 'MACCORMACK_DYE_FS', 'SEEP_DYE_FS',
    ]) {
      const src = buildSphereMrtShader(name, w);
      assert.ok(src && src.startsWith('#version 300 es\n'), `${name} MRT-${w}: missing version`);
      checkBalancedDelimiters(src, `${name}_MRT${w}`);
      for (let k = 0; k < w; k++) {
        assert.ok(src.includes(`layout(location = ${k}) out vec4 o${k};`), `${name} MRT-${w}: missing o${k}`);
      }
      assert.ok(!/\bgl_FragColor\b/.test(src));
      if (['SYNC_VEL_FS', 'SYNC_DYE_FS', 'ADVECT_VEL_FS', 'ADVECT_DYE_FS', 'MACCORMACK_DYE_FS', 'SEEP_DYE_FS'].includes(name)) {
        assert.ok(/uniform\s+highp\s+sampler2DArray\s+uFoldArr\s*;/.test(src), `${name} MRT-${w}: must use TEXTURE_2D_ARRAY fold LUT`);
      }
    }
  }

  // MRT-6 hardware mock
  const { gl: gl6, stats: s6 } = createMockSphereGL({ fboFloatComplete: true, maxDrawBuffers: 8, maxColorAttachments: 8 });
  let fboCount = 0;
  const perf = { addCount(k, n) { if (k === 'fboPasses') fboCount += n; } };
  const solver6 = createSphereFluidGL(gl6, { isPhone: false, perf });
  assert.equal(solver6.hwMrtWidth, 6);
  assert.equal(solver6.mrtWidth(), 6);
  assert.equal(s6.programsCompiled, 14);

  const m2 = makeModel(parseSignature('2*2'));
  const d2 = buildFluidDomain(m2);
  s6.arrayTextures = 0;
  solver6.setDomain(d2, { preserve: false });
  assert.equal(s6.drawsByProgram.get('BAKE_FOLD_FS'), 2); // 1 sim array pass + 1 lean dye array pass (vs 12!)
  assert.equal(s6.arrayTextures, 2);

  // Revisiting a recently baked sphere hits the LRU fold-LUT cache with 0 GPU bake passes!
  const dStar432 = buildFluidDomain(makeModel(parseSignature('*432')));
  solver6.setDomain(dStar432, { preserve: false });
  s6.drawsByProgram.clear();
  solver6.setDomain(d2, { preserve: false });
  assert.equal(s6.drawsByProgram.get('BAKE_FOLD_FS') || 0, 0, 'revisiting cached sphere must skip fold-LUT rebake');

  // Full fused MRT step with splats: 27 offscreen FBO passes (21 MRT-6 sim + 3x2 MRT-3 dye, vs 162!)
  s6.drawsByProgram.clear();
  s6.offscreenDraws = 0;
  fboCount = 0;
  const st2 = strokeSplats(m2, d2, { p: [0, 0, 1] }, { p: [0.1, 0.1, 0.99] }, [0.2, 0.8, 0.9]);
  assert.equal(solver6.step({ dt: 1 / 60, splats: st2, seepRate: 0.1 }), true);
  assert.equal(s6.drawsByProgram.get('PRESSURE_FS'), 14);
  assert.equal(s6.drawsByProgram.get('SYNC_VEL_FS'), 1); // 1 tiny 96x96 MRT-6 pass for exact high-order symmetry
  assert.equal(s6.drawsByProgram.get('SYNC_DYE_FS') || 0, 0);
  assert.equal(s6.drawsByProgram.get('SEEP_DYE_FS') || 0, 0);
  assert.equal(s6.drawsByProgram.get('SPLAT_DYE_FS'), 2); // MRT-3 dye splat
  assert.equal(s6.offscreenDraws, 27); // splatVel + curl + vort + div + 14*press + gradSub + advVel + syncVel (21) + 2*splatDye + 2*advDye + 2*macCormack (6)
  assert.equal(fboCount, 27);
  assert.ok(solver6.lastWrittenFbo() !== null);

  // Override fluid.sphereDyeMrt=6 runs dye in 1 MRT-6 pass too (24 total FBO passes!)
  setFlags({ 'fluid.sphereDyeMrt': 6 });
  try {
    s6.offscreenDraws = 0;
    fboCount = 0;
    assert.equal(solver6.step({ dt: 1 / 60, splats: st2, seepRate: 0.1 }), true);
    assert.equal(fboCount, 24);
  } finally {
    setFlags({ 'fluid.sphereDyeMrt': 0 });
  }

  // Respects pressureIters and dyeAdvect='semilag' knobs (with fused seep -> 0 SEEP_DYE_FS passes!)
  s6.drawsByProgram.clear();
  s6.offscreenDraws = 0;
  fboCount = 0;
  assert.equal(solver6.step({ dt: 1 / 60, splats: null, seepRate: 0.1, pressureIters: 6, dyeAdvect: 'semilag' }), true);
  assert.equal(s6.drawsByProgram.get('SEEP_DYE_FS') || 0, 0, 'semilag + fusePasses must fuse seep into ADVECT_DYE_FS');
  assert.equal(s6.drawsByProgram.get('SYNC_DYE_FS') || 0, 0, 'semilag + fusePasses must fuse syncDye into ADVECT_DYE_FS');
  assert.equal(s6.drawsByProgram.get('MACCORMACK_DYE_FS') || 0, 0);
  assert.equal(s6.drawsByProgram.get('ADVECT_DYE_FS'), 2); // single MRT-3 cubemap dye pass
  assert.equal(fboCount, 14); // curl + vort + div + 6*press + gradSub + advVel + syncVel (12) + 2*advDye (MRT-3)

  // Unfused semilag fallback runs explicit SEEP_DYE_FS and SYNC_DYE_FS passes cleanly
  s6.drawsByProgram.clear();
  assert.equal(solver6.step({ dt: 1 / 60, splats: null, seepRate: 0.1, pressureIters: 6, dyeAdvect: 'semilag', useFuse: false }), true);
  assert.equal(s6.drawsByProgram.get('SEEP_DYE_FS'), 2);
  assert.equal(s6.drawsByProgram.get('SYNC_DYE_FS'), 2);

  // Live toggle fluid.sphereMrt=false falls back to 6-face loop cleanly and back to MRT-6
  setFlags({ 'fluid.sphereMrt': false });
  try {
    assert.equal(solver6.mrtWidth(), 1);
    s6.offscreenDraws = 0;
    fboCount = 0;
    assert.equal(solver6.step({ dt: 1 / 60, splats: null, seepRate: 0.1 }), true);
    // 12 bakeFold (first single-face bake on live toggle) + 22 * 6 = 144
    assert.equal(fboCount, 12 + 22 * 6);
  } finally {
    setFlags({ 'fluid.sphereMrt': true });
  }
  assert.equal(solver6.mrtWidth(), 6);
  solver6.destroy();

  // MRT-3 fallback (MAX_DRAW_BUFFERS == 4)
  const { gl: gl3, stats: s3 } = createMockSphereGL({ fboFloatComplete: true, maxDrawBuffers: 4, maxColorAttachments: 4 });
  const solver3 = createSphereFluidGL(gl3, { isPhone: false });
  assert.equal(solver3.hwMrtWidth, 3);
  assert.equal(solver3.mrtWidth(), 3);
  solver3.setDomain(d2, { preserve: false });
  assert.equal(s3.drawsByProgram.get('BAKE_FOLD_FS'), 4); // 2 passes sim + 2 passes dye
  s3.drawsByProgram.clear();
  assert.equal(solver3.step({ dt: 1 / 60, splats: null, seepRate: 0.1 }), true);
  assert.equal(s3.drawsByProgram.get('PRESSURE_FS'), 14 * 2);
  solver3.destroy();

  // Apple7 / M1 64 B/px tile memory limit: RGBA32F x 6 (96 B/px) fails, while RGBA16F x 6 (48 B/px),
  // R16F x 6 (12 B/px), and RGBA32F x 3 (48 B/px) succeed -> full MRT-6 per-frame sim (27 FBO passes, not 48!).
  const { gl: glM1, stats: sM1 } = createMockSphereGL({ fboFloatComplete: true, maxDrawBuffers: 8, maxColorAttachments: 8, maxTileBytes: 64 });
  let m1Fbo = 0;
  const solverM1 = createSphereFluidGL(glM1, { isPhone: false, perf: { addCount(k, n) { if (k === 'fboPasses') m1Fbo += n; } } });
  assert.equal(solverM1.hwMrtWidth, 6, 'Apple7/M1 64 B/px tile limit must still unlock MRT-6 for per-frame RGBA16F/R16F sim passes');
  assert.equal(solverM1.mrtWidth(), 6);
  solverM1.setDomain(d2, { preserve: false });
  assert.equal(sM1.drawsByProgram.get('BAKE_FOLD_FS'), 3, '2x MRT-3 for RGBA32F sim fold + 1x MRT-6 for R16F dye fold');
  sM1.drawsByProgram.clear();
  sM1.offscreenDraws = 0;
  m1Fbo = 0;
  assert.equal(solverM1.step({ dt: 1 / 60, splats: starterSplats(d2, 2), seepRate: 0.1 }), true);
  assert.equal(sM1.drawsByProgram.get('PRESSURE_FS'), 14, '14 MRT-6 pressure passes (not 28)');
  assert.equal(m1Fbo, 27, '27 per-frame FBO passes on Apple7/M1 (down from 48)');
  solverM1.destroy();
  assert.equal(sM1.deletedPrograms, sM1.programsCompiled, 'extra bakeFold shader program must be cleaned up on destroy');
});

test('phone configuration and RGBA8 fallback work cleanly', () => {
  const { gl } = createMockSphereGL({ fboFloatComplete: false });
  const solver = createSphereFluidGL(gl, { isPhone: true });
  assert.equal(solver.simFaceRes, 64);
  assert.equal(solver.dyeFaceRes, 256);
  assert.equal(solver.dyeRes, 512);
  assert.equal(solver.pressureIters, 12);
  assert.equal(solver.format, 'RGBA8');

  const m1 = makeModel(parseSignature('1'));
  const dom1 = buildFluidDomain(m1);
  solver.setDomain(dom1, { preserve: false, lowTier: false });
  assert.equal(solver.simFaceRes, 64);

  const m = makeModel(parseSignature('2*2'));
  const dom = buildFluidDomain(m);
  solver.setDomain(dom, { preserve: false, lowTier: false });
  assert.equal(solver.simFaceRes, 80);
  solver.setDomain(dom, { preserve: false, lowTier: true });
  assert.equal(solver.simFaceRes, 64);
  solver.setDomain(dom, { preserve: false, lowTier: false });
  assert.equal(solver.step({ dt: 1 / 60, splats: starterSplats(dom, 2) }), true);
  assert.equal(solver.render({
    wPx: 390, hPx: 844, W: 390, H: 844, cx: 195, cy: 422, Rpx: 180,
    dark: true, picToDom: picToDomMatrix(m, dom),
  }), true);

  // Flagship phone lifts *532 to 96; lowTier keeps it at 64
  const m532 = makeModel(parseSignature('*532'));
  const dom532 = buildFluidDomain(m532);
  solver.setDomain(dom532, { preserve: false, lowTier: false });
  assert.equal(solver.simFaceRes, 96);
  solver.setDomain(dom532, { preserve: false, lowTier: true });
  assert.equal(solver.simFaceRes, 64);
});

test('PEIRCE_LUT_GLSL, createPeirceLut caching/lazy Peirce init, and 512x512 FP16 LUT accuracy', () => {
  assert.equal(PEIRCE_LUT_SIZE, 512);
  assert.equal(flag('peirce.lut'), true);
  assert.match(PEIRCE_LUT_GLSL, /vec3 peirceToS2Fast\(vec2 Z, sampler2D lut, int useLut\)/);
  assert.match(SPHERE_FLUID_SHADERS.DISPLAY_FS, /uniform sampler2D uPeirceLut;/);
  assert.match(SPHERE_FLUID_SHADERS.DISPLAY_FS, /uniform int uUsePeirceLut;/);
  assert.match(SPHERE_FLUID_SHADERS.DISPLAY_FS, /peirceToS2Fast\(/);
  checkBalancedDelimiters(PEIRCE_LUT_GLSL, 'PEIRCE_LUT_GLSL');

  // Verify 512x512 FP16-quantized bilinear lookup + 0.035 corner guard vs exact peirceToS2
  const N = PEIRCE_LUT_SIZE;
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  const q16 = (x) => {
    if (x === 0) return 0;
    f32[0] = x;
    const bits = u32[0];
    const sign = bits & 0x80000000;
    const exp = ((bits >>> 23) & 0xff) - 127;
    if (exp < -14) return 0;
    const m10 = ((bits & 0x7fffff) + (1 << 12)) >>> 13;
    u32[0] = sign | ((exp + 127) << 23) | (m10 << 13);
    return f32[0];
  };
  const grid = new Array(N * N);
  for (let j = 0; j < N; j++) {
    const v = ((j + 0.5) / N - 0.5) * PEIRCE_PERIOD;
    for (let i = 0; i < N; i++) {
      const u = ((i + 0.5) / N - 0.5) * PEIRCE_PERIOD;
      const p = peirceToS2(u, v);
      grid[j * N + i] = [q16(p[0]), q16(p[1]), q16(p[2])];
    }
  }
  const modPos = (a, m) => ((a % m) + m) % m;
  const peirceToS2FastJS = (u, v, useLut = 1) => {
    const wu = modPos(u + PEIRCE_TILE, PEIRCE_PERIOD) - PEIRCE_TILE;
    const wv = modPos(v + PEIRCE_TILE, PEIRCE_PERIOD) - PEIRCE_TILE;
    const m0x = Math.abs(modPos(wu, PEIRCE_TILE) - PEIRCE_K);
    const m0y = Math.abs(modPos(wv, PEIRCE_TILE) - PEIRCE_K);
    const m1x = Math.abs(modPos(wu + PEIRCE_K, PEIRCE_TILE) - PEIRCE_K);
    const m1y = Math.abs(modPos(wv + PEIRCE_K, PEIRCE_TILE) - PEIRCE_K);
    const dCorner = Math.min(Math.max(m0x, m1y), Math.max(m1x, m0y));
    if (useLut === 0 || dCorner < 0.035) return peirceToS2(u, v);
    const fx = ((wu / PEIRCE_PERIOD + 0.5) * N) - 0.5;
    const fy = ((wv / PEIRCE_PERIOD + 0.5) * N) - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fy);
    const tx = fx - i0, ty = fy - j0;
    const wrapIdx = (k) => ((k % N) + N) % N;
    const p00 = grid[wrapIdx(j0) * N + wrapIdx(i0)];
    const p10 = grid[wrapIdx(j0) * N + wrapIdx(i0 + 1)];
    const p01 = grid[wrapIdx(j0 + 1) * N + wrapIdx(i0)];
    const p11 = grid[wrapIdx(j0 + 1) * N + wrapIdx(i0 + 1)];
    const x = (1 - ty) * ((1 - tx) * p00[0] + tx * p10[0]) + ty * ((1 - tx) * p01[0] + tx * p11[0]);
    const y = (1 - ty) * ((1 - tx) * p00[1] + tx * p10[1]) + ty * ((1 - tx) * p01[1] + tx * p11[1]);
    const z = (1 - ty) * ((1 - tx) * p00[2] + tx * p10[2]) + ty * ((1 - tx) * p01[2] + tx * p11[2]);
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const angDist = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));

  let maxGridErr = 0;
  for (let j = 0; j < 64; j++) {
    const v = ((j + 0.37) / 64 - 0.5) * PEIRCE_PERIOD;
    for (let i = 0; i < 64; i++) {
      const u = ((i + 0.71) / 64 - 0.5) * PEIRCE_PERIOD;
      const err = angDist(peirceToS2(u, v), peirceToS2FastJS(u, v, 1));
      if (err > maxGridErr) maxGridErr = err;
    }
  }
  assert.ok(maxGridErr < 2e-3, `LUT grid max angular error ${maxGridErr} must be < 2e-3`);

  // Exact at equatorial branch-cut corners (+-K, 0), (0, +-K) and periodic copies
  const corners = [
    [PEIRCE_K, 0], [-PEIRCE_K, 0], [0, PEIRCE_K], [0, -PEIRCE_K],
    [PEIRCE_K + 0.01, -0.01], [-PEIRCE_K - 0.02, 0.015], [0.02, PEIRCE_K - 0.01], [0, -PEIRCE_K + 0.025],
    [PEIRCE_K + PEIRCE_PERIOD, 0], [2 * PEIRCE_K, PEIRCE_K],
  ];
  for (const [u, v] of corners) {
    const err = angDist(peirceToS2(u, v), peirceToS2FastJS(u, v, 1));
    assert.ok(err < 1e-6, `corner (${u}, ${v}) error ${err} must be < 1e-6`);
  }

  // Context WeakMap caching, lazy init only on chart === 'peirce', and clean dispose
  const { gl, stats } = createMockSphereGL({ fboFloatComplete: true });
  gl.getExtension = (name) => (
    name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float' || name === 'OES_texture_float_linear'
      ? {}
      : null
  );
  const texAllocations = [];
  const origTexImage2D = gl.texImage2D;
  gl.texImage2D = (target, lvl, internalFormat, w, h, border, fmt, type, data) => {
    if (target === gl.TEXTURE_2D && w === PEIRCE_LUT_SIZE && h === PEIRCE_LUT_SIZE) {
      texAllocations.push({ target, internalFormat, w, h, fmt, type });
    }
    return origTexImage2D(target, lvl, internalFormat, w, h, border, fmt, type, data);
  };
  const uniformInts = new Map();
  const origUniform1i = gl.uniform1i;
  gl.uniform1i = (loc, val) => {
    if (loc && loc.name) uniformInts.set(loc.name, val);
    return origUniform1i(loc, val);
  };

  const solver = createSphereFluidGL(gl, { isPhone: false });
  const m1 = makeModel(parseSignature('1'));
  const d1 = buildFluidDomain(m1);
  solver.setDomain(d1, { preserve: false });

  // Globe and stereo must NOT trigger Peirce LUT creation
  assert.equal(solver.render({ wPx: 400, hPx: 400, W: 400, H: 400, cx: 200, cy: 200, Rpx: 150, chart: 'globe', picToDom: picToDomMatrix(m1, d1) }), true);
  assert.equal(solver.render({ wPx: 400, hPx: 400, W: 400, H: 400, cx: 200, cy: 200, Rpx: 150, chart: 'stereo', picToDom: picToDomMatrix(m1, d1) }), true);
  assert.equal(texAllocations.length, 0);
  assert.equal(uniformInts.get('uUsePeirceLut'), 0);

  // First peirce render lazily bakes one 512x512 RGBA16F LUT
  assert.equal(solver.render({ wPx: 400, hPx: 400, W: 400, H: 400, cx: 200, cy: 200, Rpx: 150, chart: 'peirce', picToDom: picToDomMatrix(m1, d1) }), true);
  assert.equal(texAllocations.length, 1);
  assert.equal(texAllocations[0].internalFormat, gl.RGBA16F);
  assert.equal(uniformInts.get('uUsePeirceLut'), 1);
  // (the program that drew the table stays until the table goes: deleted at once, while Chrome still asked how its linking went, it
  // left GL_INVALID_VALUE on the drawing, and the meter told a fault of the picture; Sun 13 Dec 2026)
  assert.equal(stats.deletedPrograms || 0, 0, 'no program is deleted as soon as it has drawn');

  // Second caller on same GL context shares cached WeakMap LUT (0 extra bakes!)
  const lut2 = createPeirceLut(gl);
  assert.ok(lut2);
  assert.equal(texAllocations.length, 1);

  // Flag peirce.lut=false disables LUT dynamically
  setFlags({ 'peirce.lut': false });
  try {
    assert.equal(lut2.useLut(), 0);
    assert.equal(solver.render({ wPx: 400, hPx: 400, W: 400, H: 400, cx: 200, cy: 200, Rpx: 150, chart: 'peirce', picToDom: picToDomMatrix(m1, d1) }), true);
    assert.equal(uniformInts.get('uUsePeirceLut'), 0);
  } finally {
    setFlags({ 'peirce.lut': true });
  }

  // Lee's triangle has a table of its own, and Mercator's strip needs none. What reads the flow after the picture (the shock
  // filter, fluid-display-sphere.js) is handed the table of the sheet in front: on Lee's it was Peirce's, once that square
  // had been looked at (Tue 22 Dec 2026)
  const show = (chart) => { assert.equal(solver.render({ wPx: 400, hPx: 400, W: 400, H: 400, cx: 200, cy: 200, Rpx: 150, chart, picToDom: picToDomMatrix(m1, d1) }), true); return solver.peirceLutTex(); };
  const square = show('peirce');
  assert.equal(solver.usePeirceLut(), 1);
  const triangle = show('lee');
  assert.equal(texAllocations.length, 2);
  assert.ok(square && triangle && triangle !== square && solver.usePeirceLut() === 1);
  assert.equal(show('mercator'), null);
  assert.equal(solver.usePeirceLut(), 0);
  assert.equal(show('peirce'), square);

  // sphere-gl.js also wires uUsePeirceLut and reuses cached LUT cleanly
  const pass = createSphereCubemapPass(gl, null);
  assert.ok(pass);
  pass.dispose();

  lut2.dispose();
  solver.destroy();
  assert.equal(stats.deletedPrograms, stats.programsCompiled);

  // Unsupported float RT returns null cleanly
  const { gl: glNoFloat } = createMockSphereGL({ fboFloatComplete: false });
  assert.equal(createPeirceLut(glNoFloat), null);
});

// The first drag on a tablet brings tier 1 (page-lod.js, hardMotion): "When the quality setting drops, and the meter
// flags ghosting, well, this should be fixed. Maybe the quality should drop gradually" (Fri 11 Dec 2026, 17:57).
test('a globe that stands or goes slowly takes every step of its flow at tier 1, and one that goes fast every second on a tablet and a strong desktop, and every one on a phone; at tier 2 every second', () => {
  const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
  const solver = createSphereFluidGL(gl, { isPhone: false, gpuClass: 'tablet_high' });
  solver.setDomain(buildFluidDomain(makeModel(parseSignature('332'))), { preserve: false });
  const steps = (opts) => {
    let n = 0;
    const stepClock = { ms: 0, steps: 0 };
    for (let i = 0; i < 8; i++) {
      stats.drawsByProgram.clear();
      solver.step({ dt: 1 / 60, ...opts, stepClock });
      if (stats.drawsByProgram.size) n++;
    }
    assert.equal(stepClock.steps, n, 'held calls do not count as dye steps');
    assert.ok(Math.abs(stepClock.ms - (n === 8 ? 8 : 7) * 1000 / 60) < 1e-6, 'only elapsed time applied by the solver');
    solver.step({ dt: 1 / 60, tier: 0, gpuClass: 'desktop_high' });             // (and the count of the halved cadence begins again)
    return n;
  };
  for (const gpuClass of ['tablet_high', 'desktop_high']) {
    for (const motionAlpha of [0, 0.1, 0.27]) assert.equal(steps({ tier: 1, gpuClass, motionAlpha }), 8, `${gpuClass} at tier 1, motion ${motionAlpha}`);
    assert.equal(steps({ tier: 1, gpuClass, motionAlpha: 0.8 }), 4, `${gpuClass} at tier 1, a fast turn`);
    assert.equal(steps({ tier: 2, gpuClass, motionAlpha: 0 }), 4, `${gpuClass} at tier 2`);
  }
  // (a phone and a weak card put them off from tier 1 on until Thu 31 Dec 2026, and the Pixel 10 is never above that. Where several steps go to one picture they still do)
  for (const gpuClass of ['mobile_mid', 'mobile_low', 'desktop_igpu']) {
    for (const tier of [0, 1]) for (const motionAlpha of [0, 0.27, 0.8]) assert.equal(steps({ tier, gpuClass, motionAlpha, swipeFast: motionAlpha > 0 }), 8, `${gpuClass} at tier ${tier}, motion ${motionAlpha}`);
    assert.equal(steps({ tier: 2, gpuClass, motionAlpha: 0 }), 4, `${gpuClass} at tier 2`);
    assert.equal(steps({ tier: 2, gpuClass, motionAlpha: 0, playing: true }), 8, `${gpuClass} at tier 2 under Play`);
    assert.equal(steps({ tier: 1, gpuClass, motionAlpha: 0, inPairs: true }), 4, `${gpuClass} at tier 1, in a solve`);
  }
  solver.destroy();
});

test('sphere fluid motion surrogate: dyeTex, highResTouch iters, half-cadence step, and 2-pass SO(3) tent blur', () => {
  // 1. highResTouch (> 2 MP touch tablet) uses 10 default pressure iters instead of 14
  {
    const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
    const solver = createSphereFluidGL(gl, { isPhone: false, highResTouch: true });
    const m = makeModel(parseSignature('*532'));
    const d = buildFluidDomain(m);
    solver.setDomain(d, { preserve: false });
    assert.ok(solver.dyeTex(), 'dyeTex() returns active cubemap texture');

    stats.drawsByProgram.clear();
    solver.step({ dt: 1 / 60, splats: starterSplats(d) });
    // 6 cube faces per pass -> 10 * 6 = 60 draws for PRESSURE_FS
    assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 10 * 6);
    solver.destroy();
  }

  // 2. Desktop high Tier 0 disables binary mAlpha snaps (0 step-pops), while mobile/Tier 1+ keeps half-cadence protection
  {
    const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
    const solver = createSphereFluidGL(gl, { isPhone: false, gpuClass: 'desktop_high' });
    const m = makeModel(parseSignature('*532'));
    const d = buildFluidDomain(m);
    solver.setDomain(d, { preserve: false });
    const splats = starterSplats(d);

    // Desktop high Tier 0: motionAlpha = 0.8 preserves full 14 pressure iters, MacCormack dye, SYNC_VEL, and every-frame PDE
    stats.drawsByProgram.clear();
    assert.equal(solver.step({ dt: 1 / 60, splats, motionAlpha: 0.8, tier: 0 }), true);
    assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 14 * 6);
    assert.equal(stats.drawsByProgram.get('MACCORMACK_DYE_FS'), 6);
    assert.equal(stats.drawsByProgram.get('SYNC_VEL_FS'), 6);
    stats.drawsByProgram.clear();
    assert.equal(solver.step({ dt: 1 / 60, splats, motionAlpha: 0.8, tier: 0 }), true);
    assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 14 * 6, 'desktop_high Tier 0 never skips odd PDE frames');

    // A phone under a fast hand: 6 pressure iters, semilag dye, no SYNC_VEL
    stats.drawsByProgram.clear();
    assert.equal(solver.step({ dt: 1 / 60, splats, motionAlpha: 0.8, tier: 0, gpuClass: 'mobile_mid' }), true);
    assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 6 * 6);
    assert.equal(stats.drawsByProgram.get('MACCORMACK_DYE_FS') || 0, 0);
    assert.equal(stats.drawsByProgram.get('SYNC_VEL_FS') || 0, 0);

    // ... in every picture, at the full level and at level 1
    for (const tier of [0, 1]) {
      stats.drawsByProgram.clear();
      assert.equal(solver.step({ dt: 1 / 60, splats, motionAlpha: 0.8, tier, gpuClass: 'mobile_mid' }), true);
      assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 6 * 6, `level ${tier}`);
    }
    solver.step({ dt: 1 / 60, splats: null, motionAlpha: 0.8, tier: 2, gpuClass: 'mobile_mid' });   // (at level 2 this one is taken, and the next is put off)

    // Step 2 (odd tick 1): decoupled half-cadence skips PDE passes cleanly and buffers dt + splats
    stats.drawsByProgram.clear();
    assert.equal(solver.step({ dt: 1 / 60, splats, motionAlpha: 0.8, tier: 2, gpuClass: 'mobile_mid' }), true);
    assert.equal(stats.drawsByProgram.size, 0, 'odd surrogate frame must skip PDE GPU passes at Tier 2');

    // Step 3 (even tick 2): runs PDE with buffered splats flushed (2 packets -> at least 2 SPLAT_DYE_FS draws)
    stats.drawsByProgram.clear();
    assert.equal(solver.step({ dt: 1 / 60, splats: null, motionAlpha: 0.8, tier: 2, gpuClass: 'mobile_mid' }), true);
    assert.equal(stats.drawsByProgram.get('PRESSURE_FS'), 6 * 6);
    assert.ok((stats.drawsByProgram.get('SPLAT_DYE_FS') || 0) >= 6, 'buffered splats flushed on next PDE step');

    // 3. 2-pass coprime SO(3) tent shutter on Globe (nTaps > 1, open > 0, distinct before.view)
    const progsBeforeTent = stats.programsCompiled;
    const texBeforeTent = stats.deletedTextures;
    stats.drawsByProgram.clear();
    const ang = 0.08;
    const c = Math.cos(ang), s = Math.sin(ang);
    const viewNow = [c, 0, s, 0, 1, 0, -s, 0, c];
    const viewBefore = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    assert.equal(solver.render({
      wPx: 800,
      hPx: 600,
      W: 800,
      H: 600,
      cx: 400,
      cy: 300,
      Rpx: 260,
      chart: 'globe',
      picToDom: { view: viewNow, peircePan: [0, 0] },
      before: { view: viewBefore, peircePan: [0, 0] },
      nTaps: 8,
      open: 1.0,
      tier: 0,
    }), true);
    assert.equal(stats.programsCompiled, progsBeforeTent + 2, 'lazily compiles TENT_PASS1_FS + TENT_PASS2_FS');
    // Fallback display shader must not run when 2-pass tent handles Globe
    assert.equal(stats.drawsByProgram.get('unknown'), 2, '2 tent passes run instead of 1-pass display');

    solver.destroy();
    assert.equal(stats.deletedPrograms, stats.programsCompiled);
    assert.ok(stats.deletedTextures > texBeforeTent);
  }
});

// The ink's cubes are 768 px a face on a strong tablet and 512 a step of the quality lower, and that step comes in the hand. Until Wed 30 Dec 2026 those
// of 512 were there by luck: the page made each ball for a canvas of 300 by 150 first. Since the canvas has its size first the step made nine framebuffers.
test('a step of the quality on a ball finds the ink\'s smaller cubes made: one a picture, while the ball rests', async () => {
  const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 });
  const sides = [], store = gl.texImage2D;
  let cubes = 0;
  gl.texImage2D = (...a) => { if (a[0] === gl.TEXTURE_CUBE_MAP_POSITIVE_X && a[3] === a[4] && a[3] >= 512) { cubes++; sides.push(a[3]); } return store(...a); };
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : null);
  const own = gl.getProgramParameter.bind(gl);
  gl.getProgramParameter = (p, pname) => (pname === 0x91B1 ? true : own(p, pname));
  const S = createSphereFluidGL(gl, { isPhone: false, isTouch: true, highResTouch: true, gpuClass: 'tablet_high', asyncCompile: true });
  const seen = { chart: 'globe', wPx: 1800, hPx: 1400, tier: 0 }, view = { wPx: 1800, hPx: 1400, W: 900, H: 700, cx: 450, cy: 350, Rpx: 300, chart: 'globe' };
  S.setDomain(buildFluidDomain(makeModel(parseSignature('222'))), { preserve: false, seen });
  for (let i = 0; i < 400 && !S.isReady(); i++) await new Promise((go) => setTimeout(go, 1));
  assert.ok(S.isReady(), 'its programs came');
  assert.equal(S.render({ ...view, tier: 0 }), true);
  assert.equal(S.dyeFaceRes, 768);
  assert.deepEqual(sides, [768, 768, 768], 'the opening makes the cubes that it shows, and no others');

  const each = [];
  for (let i = 0; i < 40; i++) { const was = cubes; S.warmStep(1); each.push(cubes - was); }
  assert.equal(Math.max(...each), 1, 'one cube a picture');
  assert.deepEqual(sides.slice(3), [512, 512, 512]);

  const was = cubes;
  assert.equal(S.render({ ...view, tier: 1 }), true);
  assert.equal(S.dyeFaceRes, 512);
  assert.equal(cubes, was, 'the step itself makes none');
  S.destroy();
});

test('sphere fluid warmStep compiles TENT_PASS1_FS + TENT_PASS2_FS non-blockingly via KHR_parallel_shader_compile', () => {
  const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
  let compileDone = false;
  let linkQueries = 0;
  const origGetProgParam = gl.getProgramParameter.bind(gl);
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : null);
  gl.getProgramParameter = (p, pname) => {
    if (pname === 0x91B1) return compileDone;
    if (pname === gl.LINK_STATUS) linkQueries++;
    return origGetProgParam(p, pname);
  };

  const solver = createSphereFluidGL(gl, { isPhone: false });
  const m = makeModel(parseSignature('*532'));
  const d = buildFluidDomain(m);
  solver.setDomain(d, { preserve: false });
  const progsAtInit = stats.programsCompiled;
  const linksBeforeWarm = linkQueries;

  // Step 1 queues both tent shaders in parallel without querying LINK_STATUS
  assert.equal(solver.warmStep(1), false);
  assert.equal(stats.programsCompiled, progsAtInit + 2);
  assert.equal(linkQueries, linksBeforeWarm, 'must not touch LINK_STATUS while queued');

  // While COMPLETION_STATUS_KHR is false, warmStep(1) never touches LINK_STATUS
  assert.equal(solver.warmStep(1), false);
  assert.equal(linkQueries, linksBeforeWarm, 'must not block on LINK_STATUS while compiling');

  // Once parallel compile finishes, warmStep(1) links 1 program per call, then is ready without allocating tentTmpFbo late
  compileDone = true;
  assert.equal(solver.warmStep(1), false);
  assert.equal(solver.warmStep(1), false);
  assert.equal(solver.warmStep(1), true);
  assert.equal(solver.isTentReady(), true);

  // First tent shutter render triggers 0 new compiles
  const progsBeforeRender = stats.programsCompiled;
  const ang = 0.08;
  const c = Math.cos(ang), s = Math.sin(ang);
  assert.equal(solver.render({
    wPx: 800,
    hPx: 600,
    W: 800,
    H: 600,
    cx: 400,
    cy: 300,
    Rpx: 260,
    chart: 'globe',
    picToDom: { view: [c, 0, s, 0, 1, 0, -s, 0, c], peircePan: [0, 0] },
    before: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], peircePan: [0, 0] },
    nTaps: 8,
    open: 1.0,
    tier: 0,
  }), true);
  assert.equal(stats.programsCompiled, progsBeforeRender, 'first tent drag compiles 0 new programs after warmStep');

  // Then the hand's program ("Time + Color"), asked for and left to the card: an offset put on a generator finds it made
  compileDone = false;
  const linksBeforeHand = linkQueries;
  assert.equal(solver.warmStep(1), false);
  assert.equal(solver.warmStep(1), false);
  assert.equal(stats.programsCompiled, progsBeforeRender + 1);
  assert.equal(linkQueries, linksBeforeHand, 'and never waited for');
  compileDone = true;
  assert.equal(solver.warmStep(1), true);
  assert.equal(solver.warmStep(1), true);
  assert.equal(stats.programsCompiled, progsBeforeRender + 1);

  solver.destroy();
  assert.equal(stats.deletedPrograms, stats.programsCompiled);
});

test('warmTentStep allocates tentTmpFbo while parallel compile is pending so first turn creates 0 textures even when shaders link late', () => {
  const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
  let compileDone = false;
  let texAllocs = 0;
  const origTex2D = gl.texImage2D.bind(gl);
  const origGetProgParam = gl.getProgramParameter.bind(gl);
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : null);
  gl.getProgramParameter = (p, pname) => (pname === 0x91B1 ? compileDone : origGetProgParam(p, pname));
  gl.texImage2D = (...a) => { texAllocs++; return origTex2D(...a); };

  const solver = createSphereFluidGL(gl, { isPhone: false });
  solver.setDomain(buildFluidDomain(makeModel(parseSignature('*532'))), { preserve: false });
  assert.equal(solver.warmStep(1), false);
  const texBeforePending = texAllocs;
  assert.equal(solver.warmStep(1), false);
  assert.equal(texAllocs, texBeforePending + 1, 'tentTmpFbo is allocated during pending parallel compile');

  compileDone = true;
  assert.equal(solver.warmStep(1), false);
  assert.equal(solver.warmStep(1), false);
  assert.equal(solver.isTentReady(), true);

  const texBeforeTurn = texAllocs;
  const progsBeforeTurn = stats.programsCompiled;
  const ang = 0.08, c = Math.cos(ang), s = Math.sin(ang);
  assert.equal(solver.render({
    wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart: 'globe',
    picToDom: { view: [c, 0, s, 0, 1, 0, -s, 0, c], peircePan: [0, 0] },
    before: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], peircePan: [0, 0] },
    nTaps: 8, open: 1.0, tier: 0,
  }), true);
  assert.equal(texAllocs, texBeforeTurn, 'first tent turn allocates 0 textures');
  assert.equal(stats.programsCompiled, progsBeforeTurn, 'first tent turn compiles 0 programs');

  solver.destroy();
  assert.equal(stats.deletedPrograms, stats.programsCompiled);
});

test('desktop_high sphere uses 208/160 sim face res, Catmull-Rom DISPLAY_FS, and preserves hwMrtWidth=6 for touch/M1', () => {
  // Shader check: Catmull-Rom cubemap sampling replaces bilinear + un-alpha-coupled wave white washout
  const dispFs = SPHERE_FLUID_SHADERS.DISPLAY_FS;
  assert.ok(dispFs.includes('cubeFaceDir') && dispFs.includes('dominantCubeFaceUv') && dispFs.includes('sampleCubeCrisp'));
  assert.ok(!dispFs.includes('crisp.rgb * (1.0 + 0.10 * wave)'));

  const m432 = makeModel(parseSignature('*432'));
  const d432 = buildFluidDomain(m432);
  const m222 = makeModel(parseSignature('222'));
  const d222 = buildFluidDomain(m222);

  // Desktop high gets 208 (*432) and 160 (222), upgrades Globe DYE_RES to 768 for sharpness, and keeps Peirce at 512 but on one of Apple's largest cards
  for (const card of ['ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)']) {
    const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 }), param = gl.getParameter, peirce = /Max/.test(card) ? 768 : 512;
    gl.RENDERER = 0x1F01; gl.getParameter = (k) => (k === gl.RENDERER ? card : param.call(gl, k));
    const sDesk = createSphereFluidGL(gl, { isPhone: false, isTouch: false, gpuClass: 'desktop_high' });
    sDesk.setDomain(d432, { preserve: false });
    assert.equal(sDesk.simFaceRes, 208);
    assert.equal(sDesk.dyeFaceRes, 512);
    assert.ok(sDesk.velTex());
    assert.equal(sDesk.render({ wPx: 1920, hPx: 1200, W: 960, H: 600, cx: 480, cy: 300, Rpx: 260, chart: 'globe' }), true);
    assert.equal(sDesk.dyeFaceRes, 768);
    assert.equal(sDesk.dyeRes, 1536);
    assert.equal(sDesk.render({ wPx: 1920, hPx: 1200, W: 960, H: 600, cx: 480, cy: 300, Rpx: 260, chart: 'peirce' }), true);
    assert.deepEqual([sDesk.dyeFaceRes, sDesk.dyeRes], [peirce, 2 * peirce], card);
    sDesk.setDomain(d222, { preserve: false });
    assert.equal(sDesk.simFaceRes, 160);
    assert.equal(sDesk.hwMrtWidth, 6);
    sDesk.destroy();
    assert.equal(stats.deletedPrograms, stats.programsCompiled);
  }

  // Touch / Apple7 M1 iPad stays at 160 (*432) / 128 (222), gets 768 Globe dye resolution at tier 0 (512 at tier 1), and keeps hwMrtWidth = 6
  {
    const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 });
    const sTouch = createSphereFluidGL(gl, { isPhone: false, isTouch: true, highResTouch: true, gpuClass: 'desktop_high' });
    sTouch.setDomain(d432, { preserve: false });
    assert.equal(sTouch.simFaceRes, 160);
    assert.equal(sTouch.render({ wPx: 1920, hPx: 1200, W: 960, H: 600, cx: 480, cy: 300, Rpx: 260, chart: 'globe', tier: 0 }), true);
    assert.equal(sTouch.dyeFaceRes, 768);
    assert.equal(sTouch.render({ wPx: 1920, hPx: 1200, W: 960, H: 600, cx: 480, cy: 300, Rpx: 260, chart: 'globe', tier: 1 }), true);
    assert.equal(sTouch.dyeFaceRes, 512);
    sTouch.setDomain(d222, { preserve: false });
    assert.equal(sTouch.simFaceRes, 128);
    assert.equal(sTouch.hwMrtWidth, 6);
    sTouch.destroy();
  }

  // tablet_high gets 768 Globe dye resolution (even on G=4 222) and a 1024 px equal-area sheet
  {
    const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 });
    assert.ok(TENT_PASS1_FS.includes('uniform float uRmax;'), 'TENT_PASS1_FS exposes dynamic uRmax');
    assert.ok(TENT_PASS2_FS.includes('uniform float uInvSpan;'), 'TENT_PASS2_FS exposes dynamic uInvSpan');
    const sTab = createSphereFluidGL(gl, { isPhone: false, isTouch: true, highResTouch: true, gpuClass: 'tablet_high' });
    sTab.setDomain(d222, { preserve: false });
    assert.equal(sTab.render({ wPx: 1800, hPx: 1400, W: 900, H: 700, cx: 450, cy: 350, Rpx: 300, chart: 'globe' }), true);
    assert.equal(sTab.dyeFaceRes, 768);
    const progsBefore = stats.programsCompiled;
    assert.equal(sTab.render({
      wPx: 1800, hPx: 1400, W: 900, H: 700, cx: 450, cy: 350, Rpx: 300, chart: 'globe',
      picToDom: { view: [Math.cos(0.08), 0, Math.sin(0.08), 0, 1, 0, -Math.sin(0.08), 0, Math.cos(0.08)], peircePan: [0, 0] },
      before: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], peircePan: [0, 0] },
      nTaps: 8, open: 1.0, tier: 0,
    }), true);
    assert.equal(stats.programsCompiled, progsBefore + 2);
    sTab.destroy();
  }
});

test('2*2 sphere BAKE_FOLD_SPEC applies delta-proportional pole and mirror-plane velocity damping on even-uRes cubemap texels and blends sampleCubeCrisp across face seams', () => {
  const bakeSrc = SPHERE_FLUID_SHADERS.BAKE_FOLD_FS;
  assert.ok(bakeSrc.includes('minPoleDist < 2.25 * delta'), 'BAKE_FOLD_FS detects rotation/corner poles within 2.25 * delta collar');
  assert.ok(bakeSrc.includes('abs(tr - 1.0) < 1e-2'), 'BAKE_FOLD_FS identifies pure mirror reflections (trace == 1) in SO(3)/O(3)');
  assert.ok(bakeSrc.includes('firstMirDist < 1.75 * delta'), 'BAKE_FOLD_FS projects normal velocity smoothly within 1.75 * delta of mirror planes');
  for (const fsName of ['SPLAT_VEL_FS', 'ADVECT_VEL_FS']) {
    assert.ok(SPHERE_FLUID_SHADERS[fsName].includes('mirWeight') && SPHERE_FLUID_SHADERS[fsName].includes('poleScale'),
      `${fsName} enforces pole & mirror tangent constraint`);
  }
  assert.ok(SPHERE_FLUID_SHADERS.SYNC_VEL_FS.includes('syncFLen') && SPHERE_FLUID_SHADERS.SYNC_VEL_FS.includes('syncFLen - 2.0'),
    'SYNC_VEL_FS enforces baked poleScale & mirWeight tangent constraint');

  // Verify cubemap face-seam Catmull-Rom taper and spherePpt seam fwidth guard
  const dispFs = SPHERE_FLUID_SHADERS.DISPLAY_FS;
  assert.ok(dispFs.includes('edgeClean') && dispFs.includes('mix(hwLin, clamp(resCol, vec4(0.0), vec4(1.0)), edgeClean)'),
    'sampleCubeCrisp tapers sharpening into seamless hardware cubemap linear across face edges');
  assert.ok(dispFs.includes('fw > 0.25'), 'spherePpt suppresses false fwidth spikes across cubemap/branch seams');

  // Geometric verification on 2*2 at even uRes = 160: central +Z texels around (0, 0, 1) were missed by old 2e-4 threshold
  const d2s2 = buildFluidDomain(makeModel(parseSignature('2*2')));
  assert.equal(d2s2.kind, 'S');
  assert.ok(Array.isArray(d2s2.group) && d2s2.group.length >= 4);
  const uRes = 160;
  const delta = 2 / uRes;
  // Center of closest +Z cubemap texel to the north pole (0, 0, 1): uv = (0.5 + 0.5/160, 0.5 + 0.5/160) -> st = (1/160, 1/160)
  const pTex = cubeDirJS(4, 0.5 + 0.5 / uRes, 0.5 + 0.5 / uRes);
  let minPoleDist = 10;
  for (let k = 0; k < d2s2.group.length; k++) {
    const M = d2s2.group[k];
    const tr = M[0] + M[4] + M[8];
    if (Math.abs(tr - 3.0) < 1e-4) continue;
    const gx = M[0] * pTex[0] + M[1] * pTex[1] + M[2] * pTex[2];
    const gy = M[3] * pTex[0] + M[4] * pTex[1] + M[5] * pTex[2];
    const gz = M[6] * pTex[0] + M[7] * pTex[1] + M[8] * pTex[2];
    if (Math.abs(tr - 1.0) >= 1e-2) {
      const oneMinusCos = Math.max(1e-4, 1 - 0.5 * (tr - 1));
      const d2 = (gx - pTex[0]) ** 2 + (gy - pTex[1]) ** 2 + (gz - pTex[2]) ** 2;
      const dist = Math.sqrt(d2 / (2 * oneMinusCos));
      if (dist < minPoleDist) minPoleDist = dist;
    }
  }
  assert.ok(minPoleDist > 2e-4, `even-grid texel poleDist=${minPoleDist.toFixed(5)} exceeded legacy 2e-4 threshold`);
  assert.ok(minPoleDist < 2.25 * delta, `even-grid texel poleDist=${minPoleDist.toFixed(5)} sits inside 2.25*delta=${(2.25 * delta).toFixed(5)} damping collar`);
});

// His note of Fri 11 Dec 2026, 10:27, on ∗223 in the stereographic view with Play on: "I have a circular thing in the
// middle and the thing outside ... there's like a sharp transition ... It's like a circular rotation inside and
// outside." The second pass of the moving picture reads the first pass's sheet where the sheet reaches, and the dye
// itself beyond it, through uPicToDom. That matrix was kept in the engine's scratch array, which the first pass's own
// two matrices overwrote before the second pass read it (since the refactor of Thu 10 Dec, c45070b4).
test('the moving sphere: the second tent pass samples the dye through the view\'s own matrix, in the globe and in the stereographic view', () => {
  for (const chart of ['stereo', 'globe']) {
    const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
    const set = [];
    gl.uniformMatrix3fv = (loc, _transpose, value) => { if (loc && loc.name) set.push({ name: loc.name, value: Array.from(value) }); };
    const solver = createSphereFluidGL(gl, { isPhone: false, gpuClass: 'desktop_high' });
    const d = buildFluidDomain(makeModel(parseSignature('*532')));
    solver.setDomain(d, { preserve: false });
    solver.step({ dt: 1 / 60, splats: starterSplats(d), tier: 0 });
    const ang = 0.08, c = Math.cos(ang), s = Math.sin(ang);
    const viewNow = [c, 0, s, 0, 1, 0, -s, 0, c], viewBefore = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    set.length = 0;
    stats.drawsByProgram.clear();
    assert.equal(solver.render({
      wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart,
      picToDom: { view: viewNow, peircePan: [0, 0] }, before: { view: viewBefore, peircePan: [0, 0] }, nTaps: 8, open: 1.0, tier: 0,
    }), true);
    assert.equal(stats.drawsByProgram.get('unknown'), 2, `${chart}: the two tent passes drew the frame`);
    // (in order: the first pass's two matrices, then the second pass's view matrix and its two)
    const names = set.map((x) => x.name);
    assert.deepEqual(names, ['uStartCan', 'uStepCan', 'uPicToDom', 'uStartRot', 'uStepRot'], `${chart}: ${names.join(' ')}`);
    const pic = set.find((x) => x.name === 'uPicToDom').value, step = set.find((x) => x.name === 'uStepCan').value;
    // uPicToDom is the transpose of the view, column by column: the numbers of the view itself, in its own order
    const off = Math.max(...pic.map((v, i) => Math.abs(v - viewNow[i])));
    assert.ok(off < 1e-6, `${chart}: uPicToDom is the view's matrix (off by ${off.toExponential(1)})`);
    const same = Math.max(...pic.map((v, i) => Math.abs(v - step[i])));
    assert.ok(same > 1e-3, `${chart}: and it is not the first pass's step, which the scratch array held last (${same.toExponential(1)} apart)`);
    solver.destroy();
  }
});

// The exposure of a moving frame (Sat 12 Dec 2026): the even average of the picture along the step, from the view of
// the frame before to this one. Nothing ahead of this view, nothing before the last one, no moment counted twice.
// Until then both passes ran over the whole step, the first centred on this view: a tent over [-0.5, 1.5] of the step
// whose two ends were clusters of moments, and half a step of it lay ahead of the picture.
test('the moving sphere: the two passes together lay n1 * n2 moments at equal distances over exactly the one step back', () => {
  const rowsOf = (v) => [v[0], v[3], v[6], v[1], v[4], v[7], v[2], v[5], v[8]];   // a matrix as the shader got it, by rows
  const mul = (A, B) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]); return o; };
  const turnOf = (M) => Math.atan2(M[2], M[0]);                                    // of a turn about y: [c 0 s; 0 1 0; -s 0 c]
  // (what the caller hands: how long the shutter stands open, in steps, and where it knows it the part of the way back
  //  the frame is exposed over. A shutter of one step or of two is the one step; a frame a tick late on a 120 Hz
  //  screen, open 1.33, is its whole step too; a fading hold is the part it says.)
  const cases = [{ open: 1.0, part: 1 }, { open: 2.0, part: 1 }, { open: 4 / 3, exposed: 1, part: 1 }, { open: 1.2, exposed: 0.6, part: 0.6 }];
  for (const chart of ['globe', 'stereo']) for (const { open, exposed, part } of cases) {
    const { gl } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
    const set = [], taps = [];
    gl.uniformMatrix3fv = (loc, _transpose, value) => { if (loc && loc.name) set.push({ name: loc.name, value: Array.from(value) }); };
    gl.uniform1i = (loc, v) => { if (loc && loc.name === 'uTaps') taps.push(v); };
    const solver = createSphereFluidGL(gl, { isPhone: false, gpuClass: 'desktop_high' });
    const d = buildFluidDomain(makeModel(parseSignature('*532')));
    solver.setDomain(d, { preserve: false });
    solver.step({ dt: 1 / 60, splats: starterSplats(d), tier: 0 });
    const ang = 0.08, c = Math.cos(ang), s = Math.sin(ang);
    const V = [c, 0, s, 0, 1, 0, -s, 0, c], Vt = [c, 0, -s, 0, 1, 0, s, 0, c], before = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    set.length = 0; taps.length = 0;
    assert.equal(solver.render({
      wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart,
      picToDom: { view: V, peircePan: [0, 0] }, before: { view: before, peircePan: [0, 0] }, nTaps: 8, open, exposed, tier: 0,
    }), true);
    const at = `${chart}, open ${open.toFixed(2)}${exposed ? `, exposed ${exposed}` : ''}`;
    const get = (name) => rowsOf(set.find((x) => x.name === name).value);
    const [n1, n2] = taps;
    const st = solver.lastBlurStats();
    assert.ok(st && st.passes === 2 && st.n1 === n1 && st.n2 === n2 && n2 === n1 + 1, `${at}: two passes, ${n1} and ${n2} moments`);
    assert.equal(st.effective, n1 * n2, `${at}: it reports the moments it laid (${st.effective})`);
    // a moment's turn from this view, as a part of the step: 0 is this view, 1 the view before
    const start1 = turnOf(mul(V, get('uStartCan'))) / ang, step1 = turnOf(mul(mul(V, get('uStepCan')), Vt)) / ang;
    const start2 = turnOf(get('uStartRot')) / ang, step2 = turnOf(get('uStepRot')) / ang;
    // (the far end of the step is the view before: a moment at 1 would read the dye through that view's own matrix)
    const far = mul(Vt, [Math.cos(ang), 0, Math.sin(ang), 0, 1, 0, -Math.sin(ang), 0, Math.cos(ang)]);
    assert.ok(Math.max(...far.map((v, i) => Math.abs(v - before[i]))) < 1e-9, `${at}: one whole step back is the view before`);
    const moments = [];
    for (let k = 0; k < n1; k++) for (let j = 0; j < n2; j++) moments.push(start1 + k * step1 + start2 + j * step2);
    moments.sort((a, b) => a - b);
    const n = n1 * n2;
    for (let i = 0; i < n; i++) {
      assert.ok(Math.abs(moments[i] - part * (i + 0.5) / n) < 1e-6, `${at}: moment ${i} of ${n} stands at ${moments[i].toFixed(5)} of the step, not ${(part * (i + 0.5) / n).toFixed(5)}`);
    }
    solver.destroy();
  }
});

test('short turns sample dye in one pass at the midpoints of the actual turn', () => {
  for (const sig of ['2*2', '*532', '222']) for (const phone of [false, true]) {
    const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 });
    const uniforms = {};
    gl.uniformMatrix3fv = (loc, _transpose, m) => { uniforms[loc.name] = Array.from(m); };
    gl.uniform1i = (loc, v) => { uniforms[loc.name] = v; };
    const solver = createSphereFluidGL(gl, { isPhone: phone, isTouch: true });
    solver.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false });
    const yaw = t => [Math.cos(t), 0, Math.sin(t), 0, 1, 0, -Math.sin(t), 0, Math.cos(t)];
    const r = 400, start = 0.28;
    for (const px of [0.1, 0.5, 3.0879, 4.99, 5.99, 6.01, 20, 49.4064]) for (const exposed of [0.6, 1]) {
      const diff = px / r;
      stats.drawsByProgram.clear();
      assert.ok(solver.render({ W: 920, H: 880, wPx: 1840, hPx: 1760, Rpx: r, cx: 460, cy: 440,
        chart: 'globe', picToDom: { view: yaw(start) }, before: { view: yaw(start - diff) },
        nTaps: 6, open: 2, exposed }));
      const info = solver.lastBlurStats();
      if (px * exposed < 0.35) continue;
      if (px * exposed > 6) {
        assert.equal(stats.drawsByProgram.get('unknown'), 2);
        assert.equal(uniforms.uGlobe, 1);
        assert.equal(info.passes, 2);
        assert.ok(info.effective >= px * exposed);
        continue;
      }
      assert.equal(uniforms.uDirect, 1);
      assert.equal([...stats.drawsByProgram.values()].reduce((a, b) => a + b), 1);
      assert.equal(info.passes, 1);
      assert.equal(info.effective, uniforms.uTaps);
      assert.ok(info.effective <= 8 && (px * exposed) / info.effective <= 0.75);
      const pitch = diff * exposed / info.effective;
      // The shader's arrays arrive in column order: transpose of yaw(-a) is yaw(a).
      assert.ok(yaw(start - pitch * 0.5).every((x, i) => Math.abs(uniforms.uStartRot[i] - x) < 1e-6));
      assert.ok(yaw(-pitch).every((x, i) => Math.abs(uniforms.uStepRot[i] - x) < 1e-6));
    }
    solver.destroy();
  }
});

test('the long-turn sheet covers the limb and its bilinear footprint without a gap', () => {
  for (const turn of [0.02, 0.12, 0.4, 0.8, 1.2, 1.6, 3.1]) {
    const r = globeSheetRadius(turn);
    for (let a = 0; a < Math.PI / 2 + turn; a += 0.004) {
      const x = Math.sin(a), z = Math.cos(a);
      if (1 + z <= 0.02) continue; // direct dye fallback near the opposite pole
      const u = x / Math.sqrt(1 + z);
      assert.ok(Math.abs(u) + Math.SQRT2 * 2 * r / 512 < r);
      assert.ok(Math.abs(u * Math.sqrt(2 - u * u) - x) < 1e-10);
      assert.ok(Math.abs(1 - u * u - z) < 1e-10);
    }
  }
});

test('the moving sphere: the second pass reads the first pass\'s sheet to the edge of its square, not inside a circle of it', () => {
  // Outside the sheet a moment is one point of the dye, so a pixel there has n2 moments in place of n1 * n2. The
  // sheet was read only inside a circle (1 + z > 0.56: 1.6 of the sphere's scale from the middle), which in the
  // stereographic view left the picture's corners outside it, where the far side travels three times as far a frame.
  const src = stripComments(TENT_PASS2_FS);
  assert.ok(/uvTmp\.x >= 0\.002 && uvTmp\.x <= 0\.998 && uvTmp\.y >= 0\.002 && uvTmp\.y <= 0\.998/.test(src), 'the square\'s own edge decides where the sheet is read');
  const guard = /if \(den > ([0-9.]+)\)/.exec(src);
  assert.ok(guard, 'the division by 1 + z keeps a guard');
  for (const rMax of [1.35, 2.0]) {
    // (a point at the corner of the sheet's square stands at |s|^2 = 2 rMax^2, where 1 + z = 2 / (1 + |s|^2))
    const denAtCorner = 2 / (1 + 2 * rMax * rMax);
    assert.ok(Number(guard[1]) < denAtCorner, `rMax ${rMax}: the guard (${guard[1]}) cuts nothing off inside the square (its corner has 1 + z = ${denAtCorner.toFixed(3)})`);
  }
});

test('the moving sphere: a moment\'s light is what the screen would show of it, held to 0..1 before it is decoded', () => {
  // A lit ink's colour reaches 1.18 and the globe's bright side takes the ground to 1.02: a still frame is cut to 1
  // by the screen. Decoded uncut, such a moment added more light than any frame shows (Play x16 on the globe, the
  // light theme: 2 % too light against the 240 Hz reference's own average, Sat 12 Dec 2026).
  for (const [name, src] of [['TENT_PASS2_FS', TENT_PASS2_FS], ['DISPLAY_FS', SPHERE_FLUID_SHADERS.DISPLAY_FS]]) {
    const clean = stripComments(src);
    assert.ok(clean.includes('return srgbToLin(clamp(sphereInkBase(clamp(dye, vec4(0.0), vec4(1.0)), groundShaded), vec3(0.0), vec3(1.0)));'), `${name}: sphereInkLight cuts the dye and the colour to 0..1`);
    assert.ok(!/(light|acc) \+= [^;]*srgbToLin\(/.test(clean), `${name}: no moment is decoded uncut`);
  }
  assert.match(stripComments(SPHERE_FLUID_SHADERS.DISPLAY_FS), /light \+= (\w+ \* )?sphereInkLight\(d, ground/, 'DISPLAY_FS: each moment\'s light is added through sphereInkLight');
  // The two passes: a moment is turned into light where it is read from the sphere, by one function, and the sheet
  // between them holds light already: none is coloured twice, and none goes into the sum as ink beside light.
  for (const [name, src, reads] of [['TENT_PASS1_FS', TENT_PASS1_FS, 1], ['TENT_PASS2_FS', TENT_PASS2_FS, 2]]) {
    const clean = stripComments(src), read = (re) => [...clean.matchAll(re)].length;
    assert.ok(clean.includes(`return vec4(sphereInkLight(d, ${fluidGroundGLSL()}), clamp(d.a, 0.0, 1.0));`), `${name}: the light of a moment over the plain ground, and how much of it is ink`);
    assert.equal(read(/textureLod\(uDyeCube,/g), reads, `${name}: the sphere is read in ${reads} places`);
    assert.equal(read(/momentOf\(textureLod\(uDyeCube,/g), reads, `${name}: and each of them gives light`);
    assert.equal(read(/momentOf\(textureLod\(uTmp,/g), 0, `${name}: the sheet's light is not coloured again`);
  }
});

test('Goal 1 & 3: FBO pooling reuses across domain switches, defers 222 simPool alloc, stages KHR_parallel_shader_compile, preserves M1 MRT decoupling, and runs Peirce 2-pass/1-pass shutters', () => {
  // 1. MRT-6 (with Apple7/M1 64 B/px tile cap + KHR_parallel_shader_compile) pools FBOs and defers cold core links
  let fboCreated = 0, parallelReady = false;
  const { gl, stats } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8, maxTileBytes: 64 });
  const origCreateFbo = gl.createFramebuffer;
  gl.createFramebuffer = () => { fboCreated++; return origCreateFbo(); };
  const COMPLETION_STATUS_KHR = 0x91B1;
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR } : null);
  const origGetProgParam = gl.getProgramParameter;
  gl.getProgramParameter = (p, pname) => (pname === COMPLETION_STATUS_KHR ? parallelReady : origGetProgParam(p, pname));

  const phoneSolver = createSphereFluidGL(gl, { isPhone: true, gpuClass: 'mobile_mid' });
  const initFbos = fboCreated;
  const d222 = buildFluidDomain(makeModel(parseSignature('222')));
  const d532 = buildFluidDomain(makeModel(parseSignature('*532')));

  phoneSolver.setDomain(d222, { preserve: false });
  assert.equal(phoneSolver.simFaceRes, 80, '222 on phone uses SIM_RES=80 directly without allocating 64 first');
  assert.equal(phoneSolver.hwMrtWidth, 6, 'Apple7/M1 64 B/px limit preserves hwMrtWidth=6 for RGBA16F/R16F sim while RGBA32F fold LUT uses <= 3');
  const fbosAfter222 = fboCreated;

  // Switching to *532 (SIM_RES=96) allocates its entry, then switching back to 222 allocates 0 new FBOs!
  phoneSolver.setDomain(d532, { preserve: false });
  const fbosAfter532 = fboCreated;
  phoneSolver.setDomain(d222, { preserve: false });
  assert.equal(fboCreated, fbosAfter532, 'switching back to 222 reuses pooled FBOs with 0 new FBO allocations');
  assert.ok(fbosAfter532 - fbosAfter222 <= 18, `domain switch allocates only new sim pool entry, pooling face/array FBOs (${fbosAfter532 - fbosAfter222} new FBOs)`);
  assert.ok(initFbos <= 24, `deferring initial simPool keeps constructor FBO allocs small (${initFbos})`);

  // KHR_parallel_shader_compile: step/warmStep completes stagedCore once parallelReady becomes true
  phoneSolver.warmStep(1);
  parallelReady = true;
  phoneSolver.warmStep(1);
  assert.equal(phoneSolver.step({ dt: 1 / 60, splats: starterSplats(d222), playing: true, tier: 0 }), true);

  // 2. Peirce chart: stationary pan uses 2-pass TENT, active pan uses adaptive 1-pass DISPLAY_FS with linear-light taps
  const { gl: pgl } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
  const deskSolver = createSphereFluidGL(pgl, { isPhone: false, gpuClass: 'desktop_high' });
  deskSolver.setDomain(d532, { preserve: false });
  deskSolver.step({ dt: 1 / 60, splats: starterSplats(d532), tier: 0 });
  deskSolver.warmStep(20);
  const ang = 0.08, c = Math.cos(ang), s = Math.sin(ang);
  const Vrot = [c, 0, s, 0, 1, 0, -s, 0, c];
  const Vid = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  assert.equal(deskSolver.render({
    wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart: 'peirce',
    picToDom: { view: Vrot, peircePan: [0, 0] }, before: { view: Vid, peircePan: [0, 0] }, nTaps: 8, open: 2.0, tier: 0,
  }), true);
  const peirceRotStats = deskSolver.lastBlurStats();
  assert.ok(peirceRotStats && peirceRotStats.passes === 2 && peirceRotStats.effective >= 30, `Peirce pure rotation runs 2-pass TENT (${JSON.stringify(peirceRotStats)})`);

  assert.equal(deskSolver.render({
    wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart: 'peirce',
    picToDom: { view: Vid, peircePan: [0.45, 0] }, before: { view: Vid, peircePan: [0, 0] }, nTaps: 8, open: 2.0, tier: 0,
  }), true);
  const peircePanStats = deskSolver.lastBlurStats();
  assert.ok(peircePanStats && peircePanStats.passes === 1 && peircePanStats.effective > 8 && peircePanStats.tentTravel > 20, `Peirce pan scales 1-pass taps adaptively (${JSON.stringify(peircePanStats)})`);

  phoneSolver.destroy();
  deskSolver.destroy();
  assert.ok(stats.deletedTextures > 0, 'destroy cleans up pooled textures');
});

test('fluid-sphere shaders, zoom composite, and fluid-sphere-gl support projdisc (3) and lambert (4)', async () => {
  const { SPHERE_ZOOM_SHADERS } = await import('../src/fluid-sphere-zoom-gl.js');
  const disp = stripComments(SPHERE_FLUID_SHADERS.DISPLAY_FS);
  const tent2 = stripComments(TENT_PASS2_FS);
  const zoomComp = stripComments(SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_COMPOSITE_FS);

  checkBalancedDelimiters(SPHERE_FLUID_SHADERS.DISPLAY_FS, 'DISPLAY_FS');
  checkBalancedDelimiters(TENT_PASS2_FS, 'TENT_PASS2_FS');
  checkBalancedDelimiters(SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_COMPOSITE_FS, 'SPHERE_ZOOM_COMPOSITE_FS');

  assert.ok(disp.includes('if (!onSheet(uSphereChart))') && disp.includes('bool onSheet(int chart) { return chart == 2 || chart >= 5; }'), 'DISPLAY_FS runs exact spherical slerp shutter for every chart that is no sheet (0, 1, 3, 4)');
  for (const [name, src] of [['DISPLAY_FS', disp], ['TENT_PASS2_FS', tent2], ['SPHERE_ZOOM_COMPOSITE_FS', zoomComp]]) {
    assert.ok(src.includes('uSphereChart == 3'), `${name} handles projdisc (chartId 3)`);
    assert.ok(src.includes('uSphereChart == 4'), `${name} handles lambert (chartId 4)`);
    assert.ok(src.includes('globeShade = 1.0;'), `${name} keeps flat unlit shading for projdisc/lambert`);
  }

  // The engine, on the stand-in, with what it clears and the numbers it hands its shaders kept (the stand-in answers as before)
  const { gl } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
  let bound = null;
  const clears = [], numbers = [];
  const bindFramebuffer = gl.bindFramebuffer;
  gl.bindFramebuffer = (t, fbo) => { bound = fbo; return bindFramebuffer(t, fbo); };
  gl.clear = (bits) => { clears.push({ bits, fbo: bound }); };
  gl.uniform1f = (loc, v) => { if (loc) numbers.push({ name: loc.name, v }); };
  const solver = createSphereFluidGL(gl, { isPhone: false, gpuClass: 'desktop_high' });
  const d532 = buildFluidDomain(makeModel(parseSignature('*532')));
  solver.setDomain(d532, { preserve: false });
  solver.step({ dt: 1 / 60, splats: starterSplats(d532), tier: 0 });
  solver.warmStep(20);
  const turn = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
  const Vid = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const frame = (chart, more = {}) => ({ wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart, picToDom: { view: Vid, peircePan: [0, 0] }, tier: 0, ...more });
  const CHARTS = { globe: 0, stereo: 1, peirce: 2, projdisc: 3, lambert: 4 };
  // in every chart the picture begins on an empty target, the screen or one of its own, though most cover all of it: a card that draws by tiles
  // else reads back what is about to be painted over (drawFullscreen, gl-utils.js)
  for (const chart of Object.keys(CHARTS)) {
    for (const targetFbo of [null, { fbo: { id: 'target' } }]) {
      clears.length = 0;
      assert.equal(solver.render(frame(chart, { targetFbo })), true, `${chart}: drawn`);
      assert.deepEqual(clears, [{ bits: gl.COLOR_BUFFER_BIT, fbo: targetFbo && targetFbo.fbo }], `${chart}, into ${targetFbo ? 'a target of its own' : 'the screen'}: emptied once`);
    }
  }
  // under a turn every chart but a panning Peirce takes the two-pass tent (canTentChart: projdisc (3) and lambert (4)
  // too), and its sheet is the chart's own: only the globe narrows its sheet to the turn
  const sheet = { stereo: 2.0, peirce: 2.5, projdisc: 1.35, lambert: 2.5 };
  for (const a of [0.3, 0.6]) {
    for (const chart of Object.keys(CHARTS)) {
      numbers.length = 0;
      assert.equal(solver.render(frame(chart, { picToDom: { view: turn(a), peircePan: [0, 0] }, before: { view: Vid, peircePan: [0, 0] }, nTaps: 8, open: 2.0 })), true, `${chart} turning ${a}`);
      const st = solver.lastBlurStats();
      assert.ok(st && st.passes === 2, `${chart} turning ${a}: the two-pass tent (${JSON.stringify(st)})`);
      const rMax = chart === 'globe' ? globeSheetRadius(a * 1) : sheet[chart];
      const rm = numbers.filter((x) => x.name === 'uRmax'), inv = numbers.filter((x) => x.name === 'uInvSpan');
      assert.ok(rm.length === 1 && Math.abs(rm[0].v - rMax) < 1e-6, `${chart} turning ${a}: the sheet's radius ${rMax} (${rm.map((x) => x.v)})`);
      assert.ok(inv.length === 1 && Math.abs(inv[0].v - 0.5 / rMax) < 1e-6, `${chart} turning ${a}: its span (${inv.map((x) => x.v)})`);
    }
  }
  assert.ok(Math.abs(globeSheetRadius(0.3) - globeSheetRadius(0.6)) > 0.05, 'the globe\'s sheet follows the turn');
  // (and a Peirce panning a quarter of a pixel or more does not)
  assert.equal(solver.render(frame('peirce', { picToDom: { view: turn(0.3), peircePan: [0.45, 0] }, before: { view: Vid, peircePan: [0, 0] }, nTaps: 8, open: 2.0 })), true);
  assert.equal(solver.lastBlurStats().passes, 1, 'a panning Peirce: one pass');
  // The globe's sheet follows the part of the turn the frame is exposed over, not the whole of it: the loop hands the
  // engine less than the whole step where its shutter is open for less (fluid-loop.js, fluidShutter: `exposed`); the
  // other charts' sheets stay their own.
  for (const a of [0.3, 0.6]) {
    for (const chart of Object.keys(CHARTS)) {
      numbers.length = 0;
      assert.equal(solver.render(frame(chart, { picToDom: { view: turn(a), peircePan: [0, 0] }, before: { view: Vid, peircePan: [0, 0] }, nTaps: 8, open: 2.0, exposed: 0.5 })), true, `${chart} turning ${a}, half of it exposed`);
      const st = solver.lastBlurStats();
      assert.ok(st && st.passes === 2, `${chart} turning ${a}, half of it exposed: the two-pass tent (${JSON.stringify(st)})`);
      const rMax = chart === 'globe' ? globeSheetRadius(a * 0.5) : sheet[chart];
      const rm = numbers.filter((x) => x.name === 'uRmax'), inv = numbers.filter((x) => x.name === 'uInvSpan');
      assert.ok(rm.length === 1 && Math.abs(rm[0].v - rMax) < 1e-6, `${chart} turning ${a}, half of it exposed: the sheet's radius ${rMax} (${rm.map((x) => x.v)})`);
      assert.ok(inv.length === 1 && Math.abs(inv[0].v - 0.5 / rMax) < 1e-6, `${chart} turning ${a}, half of it exposed: its span (${inv.map((x) => x.v)})`);
    }
  }
  assert.ok(Math.abs(globeSheetRadius(0.3 * 0.5) - globeSheetRadius(0.3)) > 0.05, 'the part exposed, not the whole turn, sets the globe\'s sheet');
  solver.destroy();
});

test('spherical chart advection pace normalizes projdisc, lambert, stereo, and peirce while keeping wall-clock decay and brush strokes unchanged', () => {
  assert.equal(sphereChartPace('globe'), 1.0);
  assert.ok(sphereChartPace('projdisc') > 1.3 && sphereChartPace('projdisc') <= 1.6);
  assert.ok(sphereChartPace('lambert') > 1.4 && sphereChartPace('lambert') <= 1.7);
  assert.ok(sphereChartPace('stereo') > 1.7 && sphereChartPace('stereo') <= 2.0);
  assert.ok(sphereChartPace('peirce') > 1.7 && sphereChartPace('peirce') <= 2.0);

  const { gl } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
  const numbers = [];
  const vec3s = [];
  let activeTag = '';
  const origUseProgram = gl.useProgram;
  gl.useProgram = (p) => { activeTag = (p && p.tag) || ''; return origUseProgram(p); };
  gl.uniform1f = (loc, v) => { if (loc) numbers.push({ tag: activeTag, name: loc.name, v }); };
  gl.uniform3fv = (loc, v) => { if (loc && loc.name === 'uSplatV3') vec3s.push({ tag: activeTag, v: Array.from(v.slice(0, 3)) }); };

  const solver = createSphereFluidGL(gl, { isPhone: false, gpuClass: 'desktop_high' });
  const dx = buildFluidDomain(makeModel(parseSignature('x')));
  solver.setDomain(dx, { preserve: false });
  const dt = 1 / 60;
  const Vid = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const jetSplat = [{ kind: 'S', copies: [{ p: [0, 0, 1], v: [0.5, 0, 0] }], radius: 0.09, color: [0.2, 0.7, 1.0] }];
  const brushSplat = [{ kind: 'S', copies: [{ p: [0, 0, 1], v: [0.5, 0, 0] }], radius: 0.09, color: [0.2, 0.7, 1.0], isBrush: true }];

  for (const chart of ['globe', 'projdisc', 'lambert', 'stereo', 'peirce']) {
    const pace = sphereChartPace(chart);
    assert.equal(solver.render({ wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart, picToDom: { view: Vid, peircePan: [0, 0] } }), true);
    numbers.length = 0;
    vec3s.length = 0;
    const stepClock = { ms: 0, steps: 0 };
    assert.equal(solver.step({ dt, splats: jetSplat, velFade: 0.992, dyeFade: 0.9955, viscosity: 1.0, stepClock }), true);
    assert.ok(Math.abs(stepClock.ms - dt * 1000) < 1e-6, `${chart}: stepClock stays wall-clock`);
    const advDt = numbers.filter((x) => x.name === 'uDt' && (x.tag === 'ADVECT_VEL_FS' || x.tag === 'ADVECT_DYE_FS' || x.tag === 'MACCORMACK_DYE_FS' || x.tag === 'VORTICITY_FS'));
    assert.ok(advDt.length >= 3, `${chart}: captures PDE uDt uniforms`);
    for (const u of advDt) {
      assert.ok(Math.abs(u.v - dt * pace) < 1e-6, `${chart} ${u.tag}: uDt=${u.v} expected ${(dt * pace).toFixed(6)}`);
    }
    const dissip = numbers.find((x) => x.tag === 'MACCORMACK_DYE_FS' && x.name === 'uDissip');
    assert.ok(dissip && Math.abs(dissip.v - 0.9955) < 1e-6, `${chart}: dyeFade stays wall-clock`);
    const jetPush = vec3s.find((x) => x.tag === 'SPLAT_VEL_FS');
    assert.ok(jetPush && Math.abs(jetPush.v[0] - 0.5) < 1e-5, `${chart}: jet splat keeps 1x force (advection uDt carries pace ${pace}, got ${jetPush?.v[0]})`);

    vec3s.length = 0;
    assert.equal(solver.step({ dt, splats: brushSplat, velFade: 0.992, dyeFade: 0.9955, viscosity: 1.0 }), true);
    const brushPush = vec3s.find((x) => x.tag === 'SPLAT_VEL_FS');
    assert.ok(brushPush && Math.abs(brushPush.v[0] - 0.5 / pace) < 1e-5, `${chart}: brush splat divides by pace ${pace} so advection stays 1x (got ${brushPush?.v[0]})`);
  }

  // Staggered tablet parent steps (dt=1/15) must not be clamped to 1/12 before pace scaling,
  // otherwise child zoom advects faster than parent cubemap on stereo/peirce.
  assert.equal(solver.render({ wPx: 800, hPx: 600, W: 800, H: 600, cx: 400, cy: 300, Rpx: 260, chart: 'stereo', picToDom: { view: Vid, peircePan: [0, 0] } }), true);
  numbers.length = 0;
  const tabletDt = 1 / 15;
  const stereoPace = sphereChartPace('stereo');
  assert.equal(solver.step({ dt: tabletDt, splats: jetSplat, velFade: 0.992, dyeFade: 0.9955, viscosity: 1.0 }), true);
  const tabletAdvDt = numbers.filter((x) => x.name === 'uDt' && x.tag === 'ADVECT_DYE_FS');
  assert.ok(tabletAdvDt.length >= 1 && Math.abs(tabletAdvDt[0].v - tabletDt * stereoPace) < 1e-6, `stereo tablet parent uDt=${tabletAdvDt[0]?.v} expected ${(tabletDt * stereoPace).toFixed(6)}`);

  // When a staggered semi-Lagrangian tablet parent step exceeds 1/12 after pace scaling, split the PDE into substeps <= 1/12 while keeping total advection & wall-clock decay identical.
  numbers.length = 0;
  assert.equal(solver.step({ dt: tabletDt, dyeAdvect: 'semilag', splats: jetSplat, velFade: 0.992, dyeFade: 0.9955, viscosity: 1.0 }), true);
  const subAdvDt = numbers.filter((x) => x.name === 'uDt' && x.tag === 'ADVECT_DYE_FS');
  assert.equal(subAdvDt.length, 2, `stereo semilag tablet step should split into 2 substeps (got ${subAdvDt.length})`);
  for (const u of subAdvDt) assert.ok(u.v <= 1 / 12 + 1e-6, `substep uDt=${u.v} exceeds 1/12`);
  assert.ok(Math.abs(subAdvDt[0].v + subAdvDt[1].v - tabletDt * stereoPace) < 1e-6, 'semilag substep uDt sum equals tabletDt * stereoPace');
  const subDissip = numbers.filter((x) => x.name === 'uDissip' && x.tag === 'ADVECT_DYE_FS');
  assert.equal(subDissip.length, 2);
  assert.ok(Math.abs(subDissip[0].v * subDissip[1].v - Math.pow(0.9955, tabletDt * 60)) < 1e-6, 'semilag substep dyeDissip product matches wall-clock decay');
  solver.destroy();
});

test('Principle 0 spherical sharpness sweep: ADVECT_DYE_FS clamps 5-tap Catmull-Rom on cubemaps of every size and hiTablet lifts *532/532/*432/*227 to 768 on tier 0', () => {
  for (const w of [1, 3, 6]) {
    const advSrc = w === 1 ? SPHERE_FLUID_SHADERS.ADVECT_DYE_FS : buildSphereMrtShader('ADVECT_DYE_FS', w);
    assert.ok(advSrc.includes('sampleCubeAdvectClamped(uDye, pPrev)'), `ADVECT_DYE MRT-${w}: uses clamped Catmull-Rom advection`);
    // (how sharp it is, and that it is held between the four cells about the place: ink-carried.test.js. A phone's faces of 256 were read plainly until Thu 31 Dec 2026)
    assert.ok(advSrc.includes('  if (uSharp == 0) return hw;') && !/256\.0/.test(advSrc), `ADVECT_DYE MRT-${w}: on faces of every size`);
    assert.ok(!advSrc.includes('octEncode'), `ADVECT_DYE MRT-${w}: no octahedral shortcuts`);
  }

  for (const devOpts of [
    { isPhone: false, isTouch: true, highResTouch: true, gpuClass: 'tablet_high' },
    { isPhone: false, isTouch: true, highResTouch: true, gpuClass: 'desktop_high' },
  ]) {
    const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 });
    const s = createSphereFluidGL(gl, devOpts);
    for (const sig of ['*532', '532', '*432', '*227', '222']) {
      const dom = buildFluidDomain(makeModel(parseSignature(sig)));
      s.setDomain(dom, { preserve: false });
      for (const chart of ['globe', 'stereo', 'projdisc', 'lambert']) {
        assert.equal(s.render({ wPx: 1800, hPx: 1200, W: 900, H: 600, cx: 450, cy: 300, Rpx: 260, chart, tier: 0 }), true);
        assert.equal(s.dyeFaceRes, 768, `${devOpts.gpuClass} ${sig} ${chart} tier=0 gets 768 dyeFaceRes`);
      }
      assert.equal(s.render({ wPx: 1800, hPx: 1200, W: 900, H: 600, cx: 450, cy: 300, Rpx: 260, chart: 'globe', tier: 1 }), true);
      assert.equal(s.dyeFaceRes, 512, `${devOpts.gpuClass} ${sig} drops to 512 under tier=1 throttle`);
      assert.equal(s.render({ wPx: 1800, hPx: 1200, W: 900, H: 600, cx: 450, cy: 300, Rpx: 260, chart: 'peirce', tier: 0 }), true);
      assert.equal(s.dyeFaceRes, 512, `${devOpts.gpuClass} ${sig} peirce keeps 512`);
    }
    s.destroy();
  }
});

test('all five spherical charts expose radial zoom through DISPLAY_FS, adapt taps and soft end, and clear uZoomLogDelta on the next turn', () => {
  const dispFs = SPHERE_FLUID_SHADERS.DISPLAY_FS;
  assert.ok(dispFs.includes('uniform float uZoomLogDelta;'));
  assert.ok(dispFs.includes('float gainDen = abs(uZoomLogDelta) > 1e-4 ? (exp(uZoomLogDelta) - 1.0) : 0.0;'));

  const Vid = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const ang = 0.08, Vrot = [Math.cos(ang), 0, Math.sin(ang), 0, 1, 0, -Math.sin(ang), 0, Math.cos(ang)];
  const { gl } = createMockSphereGL({ maxDrawBuffers: 0, maxColorAttachments: 0 });
  const seen = new Map();
  const orig1f = gl.uniform1f;
  gl.uniform1f = (loc, v) => { if (loc && loc.name) seen.set(loc.name, v); return orig1f(loc, v); };
  const solver = createSphereFluidGL(gl, { isPhone: false, gpuClass: 'desktop_high' });
  const dom = buildFluidDomain(makeModel(parseSignature('*432')));
  solver.setDomain(dom, { preserve: false });
  solver.step({ dt: 1 / 60, splats: starterSplats(dom), tier: 0 });
  solver.warmStep(20);

  for (const chart of ['globe', 'stereo', 'projdisc', 'lambert', 'peirce']) {
    for (const delta of [0.15, -0.15]) {
      seen.clear();
      assert.equal(solver.render({
        wPx: 1200, hPx: 800, W: 600, H: 400, cx: 300, cy: 200, Rpx: 200, zoom: 1.2, chart,
        picToDom: { view: Vid, peircePan: [0, 0] },
        before: { view: Vid, peircePan: [0, 0], zoomLogDelta: delta },
        nTaps: 8, open: 2, exposed: 1, shutter: 2, stepBeforePx: 0, tier: 0,
      }), true);
      const first = solver.lastBlurStats();
      assert.equal(first.passes, 1, `${chart} ${delta}: bypasses SO(3) 2-pass tent`);
      assert.equal(first.steps, 1, `${chart} ${delta}: no soft end without prior step`);
      assert.ok(first.tentTravel > 20, `${chart} ${delta}: radial travel recorded (${first.tentTravel})`);
      assert.equal(seen.get('uZoomLogDelta'), delta, `${chart} ${delta}: binds uZoomLogDelta`);

      seen.clear();
      assert.equal(solver.render({
        wPx: 1200, hPx: 800, W: 600, H: 400, cx: 300, cy: 200, Rpx: 200, zoom: 1.2, chart,
        picToDom: { view: Vid, peircePan: [0, 0] },
        before: { view: Vid, peircePan: [0, 0], zoomLogDelta: delta },
        nTaps: 8, open: 2, exposed: 1, shutter: 2, stepBeforePx: first.stepPx, tier: 0,
      }), true);
      const second = solver.lastBlurStats();
      assert.equal(second.passes, 1);
      assert.ok(second.steps > 1.5, `${chart} ${delta}: soft end active on second frame (${second.steps})`);
      assert.ok(second.total >= 24 && second.total <= 64, `${chart} ${delta}: adapted taps (${second.total})`);
    }
    // Subsequent pure rotation clears uZoomLogDelta back to 0.
    seen.clear();
    assert.equal(solver.render({
      wPx: 1200, hPx: 800, W: 600, H: 400, cx: 300, cy: 200, Rpx: 200, zoom: 1.2, chart,
      picToDom: { view: Vrot, peircePan: [0, 0] },
      before: { view: Vid, peircePan: [0, 0] },
      nTaps: 8, open: 2, exposed: 1, shutter: 2, tier: 0,
    }), true);
    assert.equal(seen.get('uZoomLogDelta') || 0, 0, `${chart}: no zoom leaks into next rotation`);
  }
  solver.destroy();
});

// ---- the film of a ball ("Time + Color" with a time reversal, fluid-turn-gl.js): its places in a step and in a picture

/** The ball `sig` under the assignment `text`. */
function pieceUnder(sig, text) {
  const m = makeModel(parseSignature(sig));
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  try { return { m, d: buildFluidDomain(m) }; } finally { tcClear(); }
}
/** What a card is given to draw with, one entry for each run of draws by one program, and what `film` is asked, in their order; and the numbers of each program. */
function watchDraws(gl) {
  const order = [], numbers = {}, { useProgram, drawArrays, uniform1f, uniform1i } = gl;
  let tag = '';
  gl.useProgram = (p) => { tag = (p && p.tag) || ''; useProgram(p); };
  gl.drawArrays = (...a) => { if (order[order.length - 1] !== tag) order.push(tag); drawArrays(...a); };
  gl.uniform1f = (loc, v) => { if (loc) (numbers[tag] ??= {})[loc.name] = v; uniform1f(loc, v); };
  gl.uniform1i = (loc, v) => { if (loc) (numbers[tag] ??= {})[loc.name] = v; uniform1i(loc, v); };
  const cube = { attach: () => 7 }, says = (what, gives) => () => { order.push(what); return gives; };
  return { order, numbers, far: says('the pressure\'s far part', { cube, gain: 0.5 }), film: { wind: says('the wind', cube), keep: says('a picture for the film'), strokes: () => null } };
}

test('a step of the Jets on the ball: no swirl and no eddies of noise, the pressure\'s far part after its rounds; with a film the wind once the flow is free of both, and a picture for the film after the last of the ink', () => {
  const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 }), solver = createSphereFluidGL(gl, { gpuClass: 'desktop_high' });
  const { order, numbers, far, film } = watchDraws(gl);
  // (2∗3 under a reversal and an offset beside it: the forward half has its hand. The hand's program has no name here, and draws once there is a period to pull to)
  const { d } = pieceUnder('2*3', 't2.r0.1');
  assert.ok(d.tc.turn && d.tc.hold.list.length, 'the hand and the film are both asked for');
  solver.setDomain(d, { preserve: false });
  let clock = 0;
  const step = (more) => { order.length = 0; clock += 1 / 60; assert.equal(solver.step({ dt: 1 / 60, splats: starterSplats(d, 2), holdClock: clock, curlStrength: 0, far, ...more }), true); return order.slice(); };
  for (let i = 0; i < 400; i++) step({ film });
  const ink = ['ADVECT_DYE_FS', 'MACCORMACK_DYE_FS'], flow = ['DIVERGENCE_FS', 'PRESSURE_FS', 'the pressure\'s far part', 'GRAD_SUB_FS', 'the wind', 'ADVECT_VEL_FS', 'SYNC_VEL_FS'];
  // (the ink of the jets before their pushes: what a narrow nozzle lays goes along the way that the flow has carried the ink until now)
  assert.deepEqual(step({ film }), ['SPLAT_DYE_FS', 'SPLAT_VEL_FS', 'unknown', 'SYNC_VEL_FS', ...flow, ...ink, 'a picture for the film']);
  assert.equal(numbers.GRAD_SUB_FS.uFarGain, 0.5, 'so much of the far part is taken off as it says');
  assert.equal(numbers.ADVECT_DYE_FS.uSharp, 0, 'the ink is read on the way there as on the way back');
  // (a step that the chart's pace takes in two parts: each has its wind, and one picture is kept of both)
  order.length = 0; solver.step({ dt: 1 / 15, far, film, curlStrength: 0, chart: 'stereo', dyeAdvect: 'semilag' });
  assert.equal(order.filter((x) => x === 'DIVERGENCE_FS').length, 2);
  assert.equal(numbers.ADVECT_DYE_FS.uSharp, 1, 'where there is no way back it is read sharp');
  assert.deepEqual(order.filter((x) => /film|wind|far/.test(x)), ['the pressure\'s far part', 'the wind', 'the pressure\'s far part', 'the wind', 'a picture for the film']);
  assert.equal(order[order.length - 1], 'a picture for the film');

  // under a reversal alone there is no hand; and with no film the step is the same but for the film's own
  const alone = pieceUnder('432', 'c2.1.0_t2.r0.0').d;
  assert.equal(alone.tc.hold, null);
  solver.setDomain(alone, { preserve: false });
  const own = step({ film: null });
  assert.equal(numbers.ADVECT_DYE_FS.uSharp, 0);
  assert.ok(own.includes('the pressure\'s far part') && !own.some((x) => /film|wind|CURL|VORTICITY/.test(x)), own.join(', '));
  assert.deepEqual(step({ film }).filter((x) => !/film|wind/.test(x)), own, 'and not a pass of the step is another for the film');
  // (the Fluid print, and a visitor's own swirl: its eddies, with the noise where nothing asks for a calm flow, and no far part unless it is asked for)
  const swirls = step({ film: null, far: null, curlStrength: 12 });
  assert.deepEqual(swirls.filter((x) => /CURL|VORTICITY|far/.test(x)), ['CURL_FS', 'VORTICITY_FS']);
  assert.deepEqual([numbers.VORTICITY_FS.uCalm, numbers.GRAD_SUB_FS.uFarGain, numbers.ADVECT_DYE_FS.uSharp], [0, 0, 1], 'it keeps its look');
  step({ film, curlStrength: 12 });
  assert.deepEqual([numbers.VORTICITY_FS.uCalm, numbers.ADVECT_DYE_FS.uSharp], [1, 0]);
  solver.destroy();
});

test('a step that is put off asks nothing of the film, and the one after it has its time and its splats, at 30 pictures a second too', () => {
  const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 }), solver = createSphereFluidGL(gl, { isPhone: true, isTouch: true, gpuClass: 'mobile_mid' });
  const { order, numbers, film } = watchDraws(gl), { d } = pieceUnder('432', 'c2.1.0_t2.r0.0');
  solver.setDomain(d, { preserve: false });
  const packets = (n) => Array.from({ length: n }, () => starterSplats(d, 1)[0]), counted = [], count = gl.uniform1i;
  gl.uniform1i = (loc, v) => { if (loc && loc.name === 'uPktCount') counted.push(v); count(loc, v); };
  const two = (dt, opts, n = 6) => { counted.length = 0; order.length = 0; solver.step({ dt, tier: 2, splats: packets(n), ...opts }); const first = order.length; solver.step({ dt, tier: 2, splats: packets(n), ...opts }); return first; };
  solver.step({ dt: 1 / 60, tier: 2, film });                                      // (at level 2 a phone puts off every second step: this one is taken)
  for (const [dt, most] of [[1 / 60, 1 / 30], [1 / 30, 1 / 15], [1 / 20, 1 / 12]]) {
    assert.equal(two(dt, { film }), 0, 'the step that is put off draws nothing and asks nothing');
    assert.ok(Math.abs(numbers.ADVECT_VEL_FS.uDt - most) < 1e-9, `pictures of ${dt.toFixed(3)} s: the step carries ${numbers.ADVECT_VEL_FS.uDt.toFixed(4)} s`);
  }
  two(1 / 60, { film }, 40);
  assert.equal(counted.reduce((a, n) => a + n, 0) / 2, 80, 'all the splats of both are laid, on the flow and on the ink');
  // (without a film as before: a twentieth of a second at most, and 32 of the splats that were put off)
  two(1 / 30, {}, 40);
  assert.ok(Math.abs(numbers.ADVECT_VEL_FS.uDt - 1 / 20) < 1e-9);
  assert.equal(counted.reduce((a, n) => a + n, 0) / 2, 72);
  solver.destroy();
});

test('what a pencil draws while there is a film is laid and carried on a cube of the film\'s own too, until the film has it, and nothing of the jets\' ink comes there', () => {
  // (Mon 28 Dec 2026: both inks on show are the film\'s, and the fluid\'s own, on which a stroke is laid, is not seen)
  const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 }), solver = createSphereFluidGL(gl, { gpuClass: 'desktop_high' }), { d } = pieceUnder('432', 'c2.1.0_t2.r0.0');
  const drawn = [], { drawArrays, bindFramebuffer, uniform1i } = gl, asked = []; let onto = null, two = null, packets = 0;
  gl.bindFramebuffer = (target, f) => { onto = f; bindFramebuffer(target, f); }; gl.uniform1i = (loc, v) => { if (loc?.name === 'uPktCount') packets = v; uniform1i(loc, v); };
  const isOf = (cube) => [cube.read, cube.write].some((c) => [c.fbos, c.mrtFbos, c.mrt3Fbos].some((l) => l?.includes(onto)));
  gl.drawArrays = (...a) => { if (two && isOf(two)) drawn.push(packets); drawArrays(...a); };
  const film = { wind: () => null, keep() {}, strokes(begins) { asked.push(begins); if (begins) two ||= solver.film.strokes(); return two; } };
  solver.setDomain(d, { preserve: false });
  const jets = starterSplats(d, 3), step = (splats) => { drawn.length = asked.length = packets = 0; solver.step({ dt: 1 / 60, splats, film }); return { drawn: drawn.length, asked: asked.slice(), packets: drawn[0] }; };
  assert.deepEqual(step(jets), { drawn: 0, asked: [false], packets: undefined }, 'no hand draws: nothing is laid beside the ink');
  const one = step([...jets, { ...jets[0], isBrush: true }]);
  assert.deepEqual([one.asked, one.packets], [[true, false], 1], 'the stroke alone is laid there');
  const on = step(jets).drawn;
  assert.ok(one.drawn > on && on > 0, `and it is carried there from step to step, by ${on} draws`);
  assert.equal(two.side, solver.dyeFaceRes);
  two.free(); solver.destroy();
});

test('the picture of the ball reads the cube it is handed, at rest and under both shutters, and the fluid\'s own where it is handed none', () => {
  const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 }), solver = createSphereFluidGL(gl, { gpuClass: 'desktop_high' });
  const bound = [], read = [], { activeTexture, bindTexture, uniform1i, drawArrays } = gl;
  let unit = 0, at = {};
  gl.activeTexture = (u) => { unit = u - gl.TEXTURE0; activeTexture(u); };
  gl.bindTexture = (target, tex) => { if (target === gl.TEXTURE_CUBE_MAP) bound[unit] = tex; bindTexture(target, tex); };
  gl.uniform1i = (loc, v) => { if (loc && loc.name === 'uDyeCube') at.unit = v; uniform1i(loc, v); };
  gl.drawArrays = (...a) => { if (at.unit !== undefined) read.push(bound[at.unit]); at = {}; drawArrays(...a); };
  const { m, d } = pieceUnder('432', 'c2.1.0_t2.r0.0');
  solver.setDomain(d, { preserve: false });
  const turned = (a) => ({ view: [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], peircePan: [0, 0] });
  const film = { id: 'the ink with a film in it' }, shown = { attach(u) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_CUBE_MAP, film); return u; } };
  const PICTURES = [
    ['at rest', {}, 1], ['a short turn, in one pass', { picToDom: turned(0.012), before: turned(0), nTaps: 6, open: 1 }, 1],
    ['a long turn, in two', { picToDom: turned(0.2), before: turned(0), nTaps: 8, open: 1 }, 2],
    ['a zoom', { picToDom: turned(0), before: { ...turned(0), zoomLogDelta: 0.05 }, nTaps: 8, open: 1 }, 1],
    ...['stereo', 'peirce', 'projdisc', 'lambert', 'lee', 'mercator'].map((chart) => [chart, { chart }, 1]),
  ];
  for (const [what, opts, passes] of PICTURES) for (const own of [false, true]) {
    read.length = 0;
    assert.equal(solver.render({ wPx: 900, hPx: 900, W: 900, H: 900, cx: 450, cy: 450, Rpx: 400, dark: true, jets: true, picToDom: picToDomMatrix(m, d), ...opts, ...(own ? null : { shown }) }), true);
    assert.equal(read.length, passes, `${what}: ${read.length} passes read the ink`);
    assert.ok(read.every((tex) => tex === (own ? solver.dyeTex() : film)), `${what}: ${own ? 'the fluid\'s own ink' : 'the cube that was handed in'}`);
  }
  assert.notEqual(solver.dyeTex(), film, 'and what the engine gives out as its ink is never the picture');
  solver.destroy();
});

test('the spots of ink of a step are worked out as far beside the piece as the step carries ink, by the fastest flow there is; and everywhere where no pass brings the ink home', () => {
  const { gl } = createMockSphereGL({ maxDrawBuffers: 8, maxColorAttachments: 8 }), solver = createSphereFluidGL(gl, { gpuClass: 'desktop_high' }), { numbers, film } = watchDraws(gl);
  const d = buildFluidDomain(makeModel(parseSignature('432'))), bare = buildFluidDomain(makeModel(parseSignature('1')));
  solver.setDomain(d, { preserve: false });
  const told = (more, piece = d) => { delete numbers.SPLAT_DYE_FS; solver.step({ dt: 1 / 60, splats: starterSplats(piece, 2), chart: 'globe', ...more }); return numbers.SPLAT_DYE_FS.uBeside; };
  for (const [more, s] of [[{}, 1 / 60], [{ chart: 'stereo' }, 1.85 / 60], [{ dt: 1 / 30 }, 1 / 30], [{ dyeAdvect: 'maccormack' }, 1 / 60]]) assert.ok(Math.abs(told(more) - Math.sin(28 * s + 0.05)) < 1e-9, `${JSON.stringify(more)}: ${numbers.SPLAT_DYE_FS.uBeside}`);
  // (a step that carries it a quarter of the way round and more; the ink stands still, and a pencil's is laid; the passes are not one; a film's wind blows beside the flow)
  for (const more of [{ dt: 1 / 12, chart: 'stereo' }, { flowOnly: true, splats: [{ ...starterSplats(d, 1)[0], isBrush: true }] }, { useFuse: false }, { film }]) assert.equal(told(more), 2, Object.keys(more).join());
  solver.setDomain(bare, { preserve: false });
  assert.equal(told({}, bare), 2, 'a ball that is all one piece');
  solver.destroy();
});
