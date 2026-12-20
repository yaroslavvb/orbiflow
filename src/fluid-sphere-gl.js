// Dedicated S^2 cubemap Navier-Stokes fluid solver & renderer with WebGL2 MRT (6/3-face batches)
// and fused geodesic advection, seep, and symmetry sync passes.

import { defineFlag, flag } from './flags.js';
import { readGlRenderer, classifyGpu } from './governor.js';
import { deviceView, withClass } from './device-profile.js';
import {
  base, pressureBase, caches, warmShutterMapSide, simFaceRes, stepCadence, stepIters, dyeAdvection, velSyncSkip,
  dyeFaceRes, shutterMoments, shutterMapSide, directMoments, peirceTaps,
} from './plan-fluid-sphere.js';
import { sphereChartGeom, createPeirceLut, wrapPeirceDelta } from './sphere-chart.js';
import { det3, toColMajor3, mul3 } from './gl-math.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { softEnd, exposureWeights, radialTravelPx } from './exposure.js';
import { TAP_PITCH_PX } from './chain-gl-geom.js';
import { createSphereHoldGL } from './fluid-hold-gl.js';
import { fluidDarkMode, setPassStateGl } from './fluid-shaders-common.js';
import {
  QUAD_VS, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms,
  compileProgramBatch as glCompileProgramBatch, compileProgramWithUniforms,
  probeFormat, createFbo, deleteFbo,
} from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import {
  MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_SPLAT_BATCH, MAX_SPHERE_BATCH_COPIES, MAX_SPHERE_GROUP,
  SPHERE_CHART_PACE, sphereChartPace,
  SPHERE_DISPLAY_VS, buildFaceShader,
  BAKE_FOLD_SPEC, BAKE_FOLD_DYE_SPEC, SPLAT_VEL_SPEC, SPLAT_DYE_SPEC, SYNC_VEL_SPEC, SYNC_DYE_SPEC,
  CURL_SPEC, VORTICITY_SPEC, DIVERGENCE_SPEC, PRESSURE_SPEC, GRAD_SUB_SPEC,
  ADVECT_VEL_SPEC, ADVECT_DYE_SPEC, MACCORMACK_DYE_SPEC, SEEP_DYE_SPEC,
  BAKE_FOLD_FS, BAKE_FOLD_DYE_FS, SPLAT_VEL_FS, SPLAT_DYE_FS, SYNC_VEL_FS, SYNC_DYE_FS,
  CURL_FS, VORTICITY_FS, DIVERGENCE_FS, PRESSURE_FS, GRAD_SUB_FS,
  ADVECT_VEL_FS, ADVECT_DYE_FS, MACCORMACK_DYE_FS, SEEP_DYE_FS,
  DISPLAY_FS, SPHERE_FLUID_SHADERS, TENT_PASS1_FS, TENT_PASS2_FS, buildSphereMrtShader,
} from './fluid-sphere-shaders.js';
import './fluid-flags.js';   // last of the modules: the page's flags keep their order (src/fluid-flags.js says why)

export {
  MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_GROUP,
  SPHERE_CHART_PACE, sphereChartPace,
  SPHERE_FLUID_SHADERS, buildSphereMrtShader,
};


// (the sides of a face before a surface asks for more: the plan's, src/plan-fluid-sphere.js, given out here still)
export { SPHERE_SIM_RES_DESKTOP, SPHERE_SIM_RES_PHONE, SPHERE_DYE_RES_DESKTOP, SPHERE_DYE_RES_PHONE } from './plan-fluid-sphere.js';

const PRESSURE_OMEGA = 0.85;

/** Pure JS reference of GLES 3.0 cubemap face direction for unit tests and verification. */
export function cubeDirJS(face, u, v) {
  const sx = u * 2 - 1;
  const sy = v * 2 - 1;
  let x, y, z;
  if (face === 0) { x = 1; y = -sy; z = -sx; }
  else if (face === 1) { x = -1; y = -sy; z = sx; }
  else if (face === 2) { x = sx; y = 1; z = sy; }
  else if (face === 3) { x = sx; y = -1; z = -sy; }
  else if (face === 4) { x = sx; y = -sy; z = 1; }
  else { x = -sx; y = -sy; z = -1; }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function expSO3(ux, uy, uz, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const t = 1 - c;
  return [
    c + t * ux * ux, t * ux * uy - s * uz, t * ux * uz + s * uy,
    t * uy * ux + s * uz, c + t * uy * uy, t * uy * uz - s * ux,
    t * uz * ux - s * uy, t * uz * uy + s * ux, c + t * uz * uz,
  ];
}

// (The moments of the two passes of the moving sphere's shutter, and how they are counted: the plan's shutterMoments.)
// With a soft end of `soft` steps behind the step (exposure.js) they stand along both, the last pass weighs them by the
// exposure's shape, and its count is even (exposureWeights). Where the longer way needs more of them to stand no
// further than TAP_PITCH_PX apart, the first pass takes more, which paints the smaller picture; then the last; and
// beyond the 14 a pass that the shaders take (a step of 132 CSS px) the soft end is cut to what they carry. `effective`
// is the moments in one step, which is what the meter is told. `even` is the plan's shutterMoments for the frame (never
// null here): its n1 is the even step's, by device and level, and with no soft end the moments are its own.
export const SPHERE_FLUID_MAX_TAPS = 14;
export function softSphereTentPlan(even, travelPx, soft = 0) {
  let n1 = even.n1;
  let e = soft > 0 ? Math.min(1, soft) : 0;
  if (!(e > 0)) return { n1, n2: n1 + 1, effective: n1 * (n1 + 1), soft: 0 };
  let n2 = n1 + 1 + ((n1 + 1) & 1);
  const need = travelPx * (1 + e) / TAP_PITCH_PX;
  if (n1 * n2 < need) n1 = Math.min(SPHERE_FLUID_MAX_TAPS, Math.ceil(need / n2));
  while (n1 * n2 < need && n2 < SPHERE_FLUID_MAX_TAPS) n2 += 2;
  if (n1 * n2 < need) e = Math.max(0, n1 * n2 * TAP_PITCH_PX / travelPx - 1);
  return { n1, n2, effective: Math.max(1, Math.floor(n1 * n2 / (1 + e) + 1e-9)), soft: e };
}

// A point that began on the visible hemisphere can reach at most
// z = -sin(angle) during a turn of less than a quarter revolution.
// The equal-area sheet has radius sqrt(1-z). Allow for filtering at
// its edge even on the smallest (512 px) temporary target.
export function globeSheetRadius(angle) {
  return Math.sqrt(1 + Math.sin(Math.min(Math.PI / 2, angle))) + 0.012;
}

export function createSphereFluidGL(gl, { isPhone = false, isTouch = false, gpuClass = undefined, highResTouch = undefined, emptyVao = null, perf = null, asyncCompile = false, onReady = null } = {}) {
  // (the view of the two flags as they were given, before a class is held: the plan's levers are handed it until then)
  const devHead = deviceView({ isPhone, isTouch });
  const baseSizes = base(devHead, {}, {});
  const BASE_SIM_RES = baseSizes.BASE_SIM_RES;
  let SIM_RES = baseSizes.SIM_RES;
  const BASE_DYE_RES = baseSizes.BASE_DYE_RES;
  let DYE_RES = BASE_DYE_RES;
  const maxTextureSize = typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined
    ? (Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0)
    : 0;
  const glGpuClass = gpuClass || classifyGpu(readGlRenderer(gl), { isPhone, isTouch: isTouch || isPhone, maxTextureSize }).gpuClass;
  // (from here on, the two flags under the class the engine goes by: the view the plan's levers are handed)
  const dev = deviceView(devHead, glGpuClass);
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
  const isHighResTouch = highResTouch !== undefined
    ? !!highResTouch
    : !!(isTouch && !isPhone && (
      typeof window === 'undefined'
      || ((window.innerWidth || 1024) * (window.innerHeight || 1024) * Math.min(2, window.devicePixelRatio || 1) ** 2 > 2e6)
    ));
  const PRESSURE_ITERS = pressureBase(dev, { isHighResTouch });

  let perfHooks = perf || null;
  let lastFbo = null;
  let lastBlurStats = null;
  let activeChart = 'globe';

  const splatQBuf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const splatV3Buf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const pktRangeBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 4);
  const pktColorBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 3);
  const mat3Scratch = new Float32Array(9);
  const mat3Tmp = new Float32Array(9);
  const mat3View = new Float32Array(9);   // (render()'s view matrix, kept through a frame: see Vcol there)
  const tapLightBuf = new Float32Array(SPHERE_FLUID_MAX_TAPS);
  const transposeToCol3 = (M) => {
    mat3Tmp[0] = M[0]; mat3Tmp[1] = M[3]; mat3Tmp[2] = M[6];
    mat3Tmp[3] = M[1]; mat3Tmp[4] = M[4]; mat3Tmp[5] = M[7];
    mat3Tmp[6] = M[2]; mat3Tmp[7] = M[5]; mat3Tmp[8] = M[8];
    return toColMajor3(mat3Tmp, mat3Scratch);
  };

  function countPass() {
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  const compileProgram = (vsSrc, fsSrc) => compileProgramWithUniforms(gl, vsSrc, fsSrc);
  const stageProgramBatch = (specs) => specs.map((spec) => stageProgramSpec(gl, spec));
  const linkStagedItem = (st) => finalizeStagedProgram(gl, st);
  const cleanupStagedBatch = (staged) => cleanupStagedPrograms(gl, staged);
  const compileProgramBatch = (specs) => glCompileProgramBatch(gl, specs);

  // (the hand's program, "Time + Color": null while the card is still making it, so that no frame waits for it)
  let holdStaged = null;
  function compileHold(fs) {
    if (!hasParallelCompile) return compileProgramWithUniforms(gl, QUAD_VS, fs);
    if (!holdStaged || holdStaged.src !== fs) {
      if (holdStaged) cleanupStagedPrograms(gl, [holdStaged.st]);
      holdStaged = { src: fs, st: stageProgramSpec(gl, [QUAD_VS, fs]) };
      return null;
    }
    if (!gl.getProgramParameter(holdStaged.st.prog, parallelExt.COMPLETION_STATUS_KHR)) return null;
    const { st } = holdStaged;
    holdStaged = null;
    return finalizeStagedProgram(gl, st);
  }

  const handOf = () => sphereHold || (sphereHold = createSphereHoldGL({
    gl, compile: compileHold, createCube: (res, fmt) => createCubeFbo(res, fmt), deleteCube, blitCube,
  }));

  function probeMrtTarget(isArray, facesPerPass, fmt, filter, useDrawBuffers) {
    const target = isArray ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_CUBE_MAP;
    const tex = gl.createTexture();
    gl.bindTexture(target, tex);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (isArray) {
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, 4, 4, 6, 0, fmt.format, fmt.type, null);
    } else {
      for (let face = 0; face < 6; face++) {
        gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, 4, 4, 0, fmt.format, fmt.type, null);
      }
    }
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    if (useDrawBuffers) {
      const bufs = [];
      for (let k = 0; k < facesPerPass; k++) {
        const att = gl.COLOR_ATTACHMENT0 + k;
        if (isArray) gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, k);
        else gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + k, tex, 0);
        bufs.push(att);
      }
      gl.drawBuffers(bufs);
    } else {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X, tex, 0);
    }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(target, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  const probeCubeFormat = (internalFormat, format, type, filter) =>
    probeMrtTarget(false, 1, { internal: internalFormat, format, type }, filter, false);
  const probe2DFormat = (internalFormat, format, type, filter) => probeFormat(gl, internalFormat, format, type, filter);
  const probeCubeMrt = (facesPerPass, fmt) => probeMrtTarget(false, facesPerPass, fmt, fmt.filter, true);
  const probeArrayMrt = (facesPerPass, fmt) => probeMrtTarget(true, facesPerPass, fmt, gl.NEAREST, true);

  const rgba16f = probeCubeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
  const r16f = rgba16f && probeCubeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
  const rgba32f2D = probe2DFormat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
  const rgba16f2D = probe2DFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
  const r16f2D = rgba16f2D && probe2DFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);

  const vecFmt = rgba16f
    ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
  const scalarFmt = r16f
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : vecFmt;
  const scalarNearestFmt = r16f
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.NEAREST }
    : { ...vecFmt, filter: gl.NEAREST };
  // Keep 32-bit exact mirror normals on tiny 96x96x6 foldSim (884 KB), while packing 512x512x6 foldDye
  // (integer group index 0..511, exact in FP16) into R16F (3.1 MB instead of 25.2 MB — 8x less DRAM traffic!).
  const foldSimFmt = rgba32f2D
    ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT }
    : rgba16f2D
      ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  const foldDyeFmt = r16f2D
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT }
    : foldSimFmt;

  // Probe WebGL2 MRT capability (6 faces in 1 pass when >= 6, else 2x3 when >= 3, else 6x1 fallback).
  // Decouple one-time fold-LUT baking width (RGBA32F x 6 = 96 B/px exceeds 64 B/px tile memory on
  // Apple7/M1/iPad/iPhone Metal GPUs!) from per-frame sim MRT width (RGBA16F x 6 = 48 B/px <= 64 B/px).
  let hwMrtWidth = 1;
  let foldSimArrMrtW = 1;
  let foldDyeArrMrtW = 1;
  const hasMrtApi = typeof gl.drawBuffers === 'function'
    && typeof gl.getParameter === 'function'
    && typeof gl.texImage3D === 'function'
    && typeof gl.framebufferTextureLayer === 'function'
    && gl.TEXTURE_2D_ARRAY !== undefined
    && gl.MAX_DRAW_BUFFERS !== undefined
    && gl.MAX_COLOR_ATTACHMENTS !== undefined;
  if (hasMrtApi) {
    const maxDraw = gl.getParameter(gl.MAX_DRAW_BUFFERS) || 0;
    const maxAtt = gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) || 0;
    const cap = Math.min(maxDraw, maxAtt);
    const probeArrWidth = (fmt, maxW) => {
      for (const w of [6, 3, 1]) {
        if (maxW >= w && probeArrayMrt(w, fmt)) return w;
      }
      return 0;
    };
    for (const w of [6, 3]) {
      if (hwMrtWidth === 1 && cap >= w && probeCubeMrt(w, vecFmt) && probeCubeMrt(w, scalarFmt)) {
        const fsW = probeArrWidth(foldSimFmt, w);
        const fdW = probeArrWidth(foldDyeFmt, w);
        if (fsW > 0 && fdW > 0) {
          hwMrtWidth = w;
          foldSimArrMrtW = fsW;
          foldDyeArrMrtW = fdW;
        }
      }
    }
  }

  function currentMrtWidth() {
    return (hwMrtWidth > 1 && flag('fluid.sphereMrt') !== false) ? hwMrtWidth : 1;
  }

  function currentDyeMrtWidth(simMrtW = currentMrtWidth()) {
    if (simMrtW === 1) return 1;
    const ov = Number(flag('fluid.sphereDyeMrt')) || 0;
    if (ov === 1) return 1;
    if (ov === 3 && hwMrtWidth >= 3) return 3;
    if (ov === 6 && hwMrtWidth >= 6) return 6;
    // On TBDR GPUs (Apple Metal, Mali, PowerVR), 3x RGBA16F = 24 B/px fits in the fast 32 B/px tile tier
    // (6x RGBA16F = 48 B/px spills tile memory & doubles register pressure at 512x512).
    return simMrtW === 6 ? 3 : simMrtW;
  }

  const fmtKeyOf = (fmt) => `${fmt.internal}|${fmt.format}|${fmt.type}`;

  function ensureSingleFaceFbos(cube) {
    if (cube.fbos) return cube.fbos;
    const fbos = new Array(6);
    for (let face = 0; face < 6; face++) {
      const target = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, cube.tex, 0);
      fbos[face] = fbo;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    cube.fbos = fbos;
    return fbos;
  }

  function createCubeFbo(res, fmt, alsoMrt3 = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl.TEXTURE_WRAP_R !== undefined) {
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    }
    // Allocate all 6 faces before attaching/clearing FBOs so the cubemap is cube-complete.
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, res, res, 0, fmt.format, fmt.type, null);
    }
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    let fbos = null;
    if (hwMrtWidth === 1) {
      fbos = new Array(6);
      for (let face = 0; face < 6; face++) {
        const target = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, tex, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        fbos[face] = fbo;
      }
    }
    const buildCubeMrtFbos = (width, clear) => {
      const passes = 6 / width;
      const out = new Array(passes);
      for (let p = 0; p < passes; p++) {
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        const bufs = [];
        for (let k = 0; k < width; k++) {
          const att = gl.COLOR_ATTACHMENT0 + k;
          gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + p * width + k, tex, 0);
          bufs.push(att);
        }
        gl.drawBuffers(bufs);
        if (clear) gl.clear(gl.COLOR_BUFFER_BIT);
        out[p] = fbo;
      }
      return out;
    };
    const mrtFbos = hwMrtWidth > 1 ? buildCubeMrtFbos(hwMrtWidth, true) : null;
    const mrt3Fbos = (alsoMrt3 && hwMrtWidth === 6) ? buildCubeMrtFbos(3, false) : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return {
      tex,
      fbos,
      mrtFbos,
      mrt3Fbos,
      res,
      fmtKey: fmtKeyOf(fmt),
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        return unit;
      },
    };
  }

  function createDoubleCubeFbo(res, fmt, alsoMrt3 = false) {
    let a = createCubeFbo(res, fmt, alsoMrt3);
    let b = createCubeFbo(res, fmt, alsoMrt3);
    return {
      res,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  function createFace2DFbos(res, fmt) {
    const faces = new Array(6);
    for (let face = 0; face < 6; face++) {
      const f = createFbo(gl, res, res, fmt.internal, fmt.format, fmt.type, gl.NEAREST);
      f.res = res;
      faces[face] = f;
    }
    return faces;
  }

  function createFaceArrayFbo(res, fmt, bakeMrtW = hwMrtWidth) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, res, res, 6, 0, fmt.format, fmt.type, null);
    const passes = 6 / bakeMrtW;
    const mrtFbos = new Array(passes);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    for (let p = 0; p < passes; p++) {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const bufs = [];
      for (let k = 0; k < bakeMrtW; k++) {
        const att = gl.COLOR_ATTACHMENT0 + k;
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, p * bakeMrtW + k);
        bufs.push(att);
      }
      gl.drawBuffers(bufs);
      gl.clear(gl.COLOR_BUFFER_BIT);
      mrtFbos[p] = fbo;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    return {
      tex,
      mrtFbos,
      bakeMrtW,
      res,
      fmtKey: fmtKeyOf(fmt),
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
        return unit;
      },
    };
  }

  const face2DPool = new Map();
  function acquireFace2DFbos(res, fmt) {
    const key = `${res}|${fmtKeyOf(fmt)}`;
    let faces = face2DPool.get(key);
    if (!faces) {
      faces = createFace2DFbos(res, fmt);
      face2DPool.set(key, faces);
    }
    return faces;
  }

  const faceArrayPool = new Map();
  let faceArrayPoolCount = 0;
  function acquireFaceArrayFbo(res, fmt, bakeMrtW = hwMrtWidth) {
    const key = `${res}|${fmtKeyOf(fmt)}|${bakeMrtW}`;
    const bucket = faceArrayPool.get(key);
    if (bucket && bucket.length > 0) {
      faceArrayPoolCount--;
      return bucket.pop();
    }
    return createFaceArrayFbo(res, fmt, bakeMrtW);
  }
  function releaseFaceArrayFbo(arr) {
    if (!arr) return;
    if (faceArrayPoolCount >= 6) {
      deleteFaceArrayFbo(arr);
      return;
    }
    const key = `${arr.res}|${arr.fmtKey || ''}|${arr.bakeMrtW}`;
    let bucket = faceArrayPool.get(key);
    if (!bucket) { bucket = []; faceArrayPool.set(key, bucket); }
    bucket.push(arr);
    faceArrayPoolCount++;
  }

  const formatName = rgba16f ? (r16f ? 'R16F/RGBA16F' : 'RGBA16F') : 'RGBA8';

  const SIM_SPECS = [
    [BAKE_FOLD_SPEC, BAKE_FOLD_FS], [SPLAT_VEL_SPEC, SPLAT_VEL_FS], [SYNC_VEL_SPEC, SYNC_VEL_FS],
    [CURL_SPEC, CURL_FS], [VORTICITY_SPEC, VORTICITY_FS], [DIVERGENCE_SPEC, DIVERGENCE_FS],
    [PRESSURE_SPEC, PRESSURE_FS], [GRAD_SUB_SPEC, GRAD_SUB_FS], [ADVECT_VEL_SPEC, ADVECT_VEL_FS],
  ];
  const DYE_SPECS = [
    [SPLAT_DYE_SPEC, SPLAT_DYE_FS], [ADVECT_DYE_SPEC, ADVECT_DYE_FS], [MACCORMACK_DYE_SPEC, MACCORMACK_DYE_FS],
  ];
  const simProgSets = { 1: null, 3: null, 6: null };
  const dyeProgSets = { 1: null, 3: null, 6: null };
  const extraBakeFoldProgs = { 1: null, 3: null, 6: null };
  const extraBakeFoldDyeProgs = { 1: null, 3: null, 6: null };
  const stagedCore = new Map();
  const faceFs = (spec, fs1, w) => (w === 1 ? fs1 : buildFaceShader(spec, w));
  const specsFor = (list, w) => list.map(([spec, fs1]) => [QUAD_VS, faceFs(spec, fs1, w)]);
  const simSpecsFor = (w) => specsFor(SIM_SPECS, w);
  const dyeSpecsFor = (w) => specsFor(DYE_SPECS, w);
  function takeStagedCore(key, fallbackFn) {
    const entry = stagedCore.get(key);
    if (entry) {
      stagedCore.delete(key);
      const prog = linkStagedItem(entry.st);
      entry.assign(prog);
      return prog;
    }
    return fallbackFn();
  }
  function getBakeFoldProg(w) {
    if (simProgSets[w] && simProgSets[w].bakeFoldP) return simProgSets[w].bakeFoldP;
    if (extraBakeFoldProgs[w]) return extraBakeFoldProgs[w];
    return takeStagedCore(`bakeSim:${w}`, () => (extraBakeFoldProgs[w] ||= compileProgram(QUAD_VS, faceFs(BAKE_FOLD_SPEC, BAKE_FOLD_FS, w))));
  }
  function getBakeFoldDyeProg(w) {
    if (extraBakeFoldDyeProgs[w]) return extraBakeFoldDyeProgs[w];
    return takeStagedCore(`bakeDye:${w}`, () => (extraBakeFoldDyeProgs[w] ||= compileProgram(QUAD_VS, faceFs(BAKE_FOLD_DYE_SPEC, BAKE_FOLD_DYE_FS, w))));
  }
  function makeSimSetFromCompiled(w, progs) {
    const set = {
      splatVelP: progs[1],
      curlP: progs[3],
      vorticityP: progs[4],
      divP: progs[5],
      pressureP: progs[6],
      gradSubP: progs[7],
      advectVelP: progs[8],
    };
    let _bakeFoldP = progs[0] || null;
    let _syncVelP = progs[2] || null;
    Object.defineProperties(set, {
      bakeFoldP: {
        enumerable: true,
        get() {
          if (_bakeFoldP) return _bakeFoldP;
          return takeStagedCore(`simBake:${w}`, () => (_bakeFoldP = compileProgram(QUAD_VS, faceFs(BAKE_FOLD_SPEC, BAKE_FOLD_FS, w))));
        },
        set(v) { _bakeFoldP = v; },
      },
      syncVelP: {
        enumerable: true,
        get() {
          if (_syncVelP) return _syncVelP;
          return takeStagedCore(`syncVel:${w}`, () => (_syncVelP = compileProgram(QUAD_VS, faceFs(SYNC_VEL_SPEC, SYNC_VEL_FS, w))));
        },
        set(v) { _syncVelP = v; },
      },
    });
    set._peek = () => [_bakeFoldP, set.splatVelP, _syncVelP, set.curlP, set.vorticityP, set.divP, set.pressureP, set.gradSubP, set.advectVelP].filter(Boolean);
    return (simProgSets[w] = set);
  }
  function makeDyeSetFromCompiled(w, progs) {
    let _syncDyeP = null, _seepDyeP = null, _macCormackDyeP = progs[2] || null;
    const set = {
      splatDyeP: progs[0],
      advectDyeP: progs[1],
      get macCormackDyeP() {
        if (_macCormackDyeP) return _macCormackDyeP;
        return takeStagedCore(`macDye:${w}`, () => (_macCormackDyeP = compileProgram(QUAD_VS, faceFs(MACCORMACK_DYE_SPEC, MACCORMACK_DYE_FS, w))));
      },
      set macCormackDyeP(v) { _macCormackDyeP = v; },
      get syncDyeP() { return (_syncDyeP ||= compileProgram(QUAD_VS, faceFs(SYNC_DYE_SPEC, SYNC_DYE_FS, w))); },
      get seepDyeP() { return (_seepDyeP ||= compileProgram(QUAD_VS, faceFs(SEEP_DYE_SPEC, SEEP_DYE_FS, w))); },
      _lazy() { return [_macCormackDyeP, _syncDyeP, _seepDyeP].filter(Boolean); },
    };
    return (dyeProgSets[w] = set);
  }
  const getSimProgs = (w) => simProgSets[w] || makeSimSetFromCompiled(w, compileProgramBatch(simSpecsFor(w)));
  const getDyeProgs = (w) => dyeProgSets[w] || makeDyeSetFromCompiled(w, compileProgramBatch(dyeSpecsFor(w)));

  // Compile all active initial programs + display shader in ONE parallel batch (lazy-compiling syncDye/seepDye only if unfused,
  // and deferring LINK_STATUS on optional/domain-specific shaders via KHR_parallel_shader_compile).
  let displayP = null;
  let shadersReady = !asyncCompile;
  let destroyed = false;
  let compileJob = null;
  let pendingDomainArgs = null;
  {
    const initSimW = currentMrtWidth();
    const initDyeW = currentDyeMrtWidth(initSimW);
    const bakeSimW = initSimW > 1 ? foldSimArrMrtW : 1;
    const bakeDyeW = initSimW > 1 ? foldDyeArrMrtW : 1;
    const batchSpecs = [
      ...simSpecsFor(initSimW),
      ...dyeSpecsFor(initDyeW),
      [SPHERE_DISPLAY_VS, DISPLAY_FS],
      [QUAD_VS, bakeDyeW === 1 ? BAKE_FOLD_DYE_FS : buildFaceShader(BAKE_FOLD_DYE_SPEC, bakeDyeW)],
    ];
    const needExtraSimBake = bakeSimW !== initSimW;
    if (needExtraSimBake) {
      batchSpecs.push([QUAD_VS, bakeSimW === 1 ? BAKE_FOLD_FS : buildFaceShader(BAKE_FOLD_SPEC, bakeSimW)]);
    }
    if (asyncCompile) {
      compileJob = shaderCompile.compileBatchAsync(gl, batchSpecs, {
        label: 'Compiling sphere fluid shaders',
        priority: 3,
        isCancelled: () => destroyed,
        onDone(compiled) {
          compileJob = null;
          if (destroyed) return;
          makeSimSetFromCompiled(initSimW, compiled.slice(0, 9));
          makeDyeSetFromCompiled(initDyeW, compiled.slice(9, 12));
          displayP = compiled[12];
          extraBakeFoldDyeProgs[bakeDyeW] = compiled[13];
          if (needExtraSimBake) extraBakeFoldProgs[bakeSimW] = compiled[14];
          shadersReady = true;
          if (pendingDomainArgs) {
            const { domain, opts } = pendingDomainArgs;
            pendingDomainArgs = null;
            api.setDomain(domain, opts);
          }
          if (typeof onReady === 'function') onReady();
        },
        onError() {
          compileJob = null;
        },
      });
    } else if (hasParallelCompile) {
      const staged = stageProgramBatch(batchSpecs);
      const simSet = makeSimSetFromCompiled(initSimW, [null, linkStagedItem(staged[1]), null, linkStagedItem(staged[3]), linkStagedItem(staged[4]), linkStagedItem(staged[5]), linkStagedItem(staged[6]), linkStagedItem(staged[7]), linkStagedItem(staged[8])]);
      const dyeSet = makeDyeSetFromCompiled(initDyeW, [linkStagedItem(staged[9]), linkStagedItem(staged[10]), null]);
      displayP = linkStagedItem(staged[12]);
      stagedCore.set(`simBake:${initSimW}`, { st: staged[0], assign: (p) => { simSet.bakeFoldP = p; } });
      stagedCore.set(`syncVel:${initSimW}`, { st: staged[2], assign: (p) => { simSet.syncVelP = p; } });
      stagedCore.set(`macDye:${initDyeW}`, { st: staged[11], assign: (p) => { dyeSet.macCormackDyeP = p; } });
      stagedCore.set(`bakeDye:${bakeDyeW}`, { st: staged[13], assign: (p) => { extraBakeFoldDyeProgs[bakeDyeW] = p; } });
      if (needExtraSimBake) {
        stagedCore.set(`bakeSim:${bakeSimW}`, { st: staged[14], assign: (p) => { extraBakeFoldProgs[bakeSimW] = p; } });
      }
    } else {
      const compiled = compileProgramBatch(batchSpecs);
      makeSimSetFromCompiled(initSimW, compiled.slice(0, 9));
      makeDyeSetFromCompiled(initDyeW, compiled.slice(9, 12));
      displayP = compiled[12];
      extraBakeFoldDyeProgs[bakeDyeW] = compiled[13];
      if (needExtraSimBake) extraBakeFoldProgs[bakeSimW] = compiled[14];
    }
  }

  const ownedVao = emptyVao || gl.createVertexArray();
  let peirceLut = null;
  let peirceLutTried = false;
  function ensurePeirceLut() {
    if (peirceLutTried) return peirceLut;
    peirceLutTried = true;
    peirceLut = createPeirceLut(gl, ownedVao);
    return peirceLut;
  }
  let velCube = null;
  let dyeCube = createDoubleCubeFbo(DYE_RES, vecFmt, true);
  let dyeTmpCube = createCubeFbo(DYE_RES, vecFmt, true);
  const dyePool = new Map();
  dyePool.set(DYE_RES, { dyeCube, dyeTmpCube });
  let pressureCube = null;
  let divCube = null;
  let curlCube = null;

  // ("Time + Color": the hand that draws the flow towards the film that has the assignment's law, fluid-hold-gl.js.
  // Made when a sphere's assignment first asks for it.)
  let sphereHold = null;
  const holdOfSphere = (d) => (d && d.tc && d.tc.hold && d.tc.hold.kind === 'S' && d.tc.hold.list && d.tc.hold.list.length ? d.tc.hold : null);

  function deleteCube(c) {
    if (!c) return;
    if (c.fbos) for (let i = 0; i < c.fbos.length; i++) if (c.fbos[i]) gl.deleteFramebuffer(c.fbos[i]);
    if (c.mrtFbos) for (let i = 0; i < c.mrtFbos.length; i++) gl.deleteFramebuffer(c.mrtFbos[i]);
    if (c.mrt3Fbos) for (let i = 0; i < c.mrt3Fbos.length; i++) gl.deleteFramebuffer(c.mrt3Fbos[i]);
    gl.deleteTexture(c.tex);
  }

  // Pool per-SIM_RES velocity/pressure/div/curl cubemaps so switching between high-order (*532, 160)
  // and low-order (2*2, 96) spherical orbifolds avoids GPU texture delete/reallocate stalls.
  // Lazily populated on first setDomain/step so switching directly to G >= 4 (e.g. 222 -> 80) never wastes BASE_SIM_RES allocs.
  const simPool = new Map();

  function ensureSimEntry(res = SIM_RES) {
    let entry = simPool.get(res);
    if (!entry) {
      entry = {
        velCube: createDoubleCubeFbo(res, vecFmt),
        pressureCube: createDoubleCubeFbo(res, scalarFmt),
        divCube: createCubeFbo(res, scalarNearestFmt),
        curlCube: createCubeFbo(res, scalarFmt),
      };
      simPool.set(res, entry);
    }
    velCube = entry.velCube;
    pressureCube = entry.pressureCube;
    divCube = entry.divCube;
    curlCube = entry.curlCube;
    return entry;
  }

  function deleteFaceList(faces) {
    if (!faces) return null;
    for (const f of faces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
    return null;
  }

  function setSimRes(wantRes) {
    const changed = wantRes !== SIM_RES;
    SIM_RES = wantRes;
    ensureSimEntry(SIM_RES);
    if (changed) {
      foldSimFaces = null;
      foldSimArr = null;
      bakedSingleKey = null;
      lastFbo = null;
    }
    return changed;
  }

  function setDyeRes(wantRes, preserve = true) {
    if (wantRes === DYE_RES) return false;
    const prevDyeCube = dyeCube;
    DYE_RES = wantRes;
    let entry = dyePool.get(DYE_RES);
    if (!entry) {
      entry = {
        dyeCube: createDoubleCubeFbo(DYE_RES, vecFmt, true),
        dyeTmpCube: createCubeFbo(DYE_RES, vecFmt, true),
      };
      dyePool.set(DYE_RES, entry);
    }
    dyeCube = entry.dyeCube;
    dyeTmpCube = entry.dyeTmpCube;
    foldDyeFaces = null;
    foldDyeArr = null;
    bakedSingleKey = null;
    lastFbo = null;
    const mrtW = currentMrtWidth();
    const dyeMrtW = currentDyeMrtWidth(mrtW);
    if (currentDomain) {
      bakeGroupAndFolds(currentDomain, mrtW);
      if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(currentDomain, 1);
    }
    setPassState();
    if (preserve && currentDomain && prevDyeCube) {
      const psDye = getDyeProgs(dyeMrtW);
      bindAdvectDye(psDye.advectDyeP, prevDyeCube, 0.0, 1.0, 0, 0.0, 1.0, 0.0);
      blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW);
      dyeCube.swap();
    } else {
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      clearCube(dyeCube.read);
      clearCube(dyeCube.write);
      clearCube(dyeTmpCube);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    return true;
  }

  // LRU cache of baked MRT fold LUTs & group textures (keyed by `${domain.key}|${SIM_RES}`):
  // ~4 MB per sphere (3.1 MB R16F foldDye + 0.88 MB RGBA32F foldSim) -> 0.0 ms revisits while browsing!
  const MAX_FOLD_CACHE = caches(dev);
  const mrtFoldCache = new Map();

  function deleteFaceArrayFbo(arr) {
    if (!arr) return;
    for (const fbo of arr.mrtFbos) gl.deleteFramebuffer(fbo);
    gl.deleteTexture(arr.tex);
  }

  // Lazily allocated on first domain with |G| > 1 so bare sphere `1` allocates zero fold LUTs.
  let foldSimFaces = null;
  let foldDyeFaces = null;
  let foldSimArr = null;
  let foldDyeArr = null;
  let groupTex = null;
  let uploadedGroupKey = null;
  let bakedSingleKey = null;
  let currentDomain = null;
  let curLowTier = false;
  let groupSize = 1;
  let idIdx = 0;
  let simTime = 0;
  let surrogateTick = 0;
  let surrogateAccumDt = 0;
  let surrogateSplats = [];
  let tentPass1P = null;
  let tentPass2P = null;
  let tentTmpFbo = null;
  let tentPending = null;
  let tentFailed = false;
  let tentWarmDone = false;

  const tentFboPool = new Map();

  function ensureTentFbo(tmpSide) {
    if (tentTmpFbo && tentTmpFbo.res === tmpSide) return tentTmpFbo;
    const key = `${tmpSide}|${fmtKeyOf(vecFmt)}`;
    let hit = tentFboPool.get(key);
    if (!hit) {
      hit = createFbo(gl, tmpSide, tmpSide, vecFmt.internal, vecFmt.format, vecFmt.type, gl.LINEAR);
      hit.res = tmpSide;
      tentFboPool.set(key, hit);
      if (tentFboPool.size > 3) {
        for (const [oldK, oldFbo] of tentFboPool) {
          if (oldK === key) continue;
          tentFboPool.delete(oldK);
          deleteFbo(gl, oldFbo);
          if (tentFboPool.size <= 3) break;
        }
      }
    } else {
      tentFboPool.delete(key);
      tentFboPool.set(key, hit);
    }
    tentTmpFbo = hit;
    return tentTmpFbo;
  }

  const TENT_BATCH_SPEC = [
    [QUAD_VS, TENT_PASS1_FS],
    [SPHERE_DISPLAY_VS, TENT_PASS2_FS],
  ];
  const assignTentCompiled = (item) => {
    const compiled = linkStagedItem(item);
    if (!tentPass1P) tentPass1P = compiled;
    else tentPass2P = compiled;
  };
  const failTent = (pending) => {
    tentFailed = true;
    cleanupStagedBatch(pending);
    tentPending = null;
    tentPass1P = tentPass2P = null;
    return false;
  };

  function warmTentStep(budget = 1) {
    if (hasParallelCompile && stagedCore.size > 0) {
      for (const [k, entry] of stagedCore) {
        if (!gl.getProgramParameter(entry.st.prog, parallelExt.COMPLETION_STATUS_KHR)) continue;
        stagedCore.delete(k);
        entry.assign(linkStagedItem(entry.st));
      }
    }
    if (tentPass1P && tentPass2P && tentTmpFbo) return true;
    if (tentFailed) return false;
    try {
      if (!tentPending && (!tentPass1P || !tentPass2P)) {
        tentPending = stageProgramBatch(TENT_BATCH_SPEC);
        return false;
      }
      // Allocate the temporary shutter target while shaders compile in parallel so the last rest frame never links both programs without tentTmpFbo.
      if (!tentTmpFbo) ensureTentFbo(warmShutterMapSide(dev));
      if (tentPending && tentPending.length > 0) {
        const limit = Math.max(1, budget | 0);
        let linked = 0;
        while (tentPending.length > 0 && linked < limit) {
          const item = tentPending[0];
          if (hasParallelCompile && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) return false;
          tentPending.shift();
          assignTentCompiled(item);
          linked++;
        }
        if (tentPending.length === 0) tentPending = null;
        if (!tentPass1P || !tentPass2P || budget <= 1) return false;
      }
      if (!tentTmpFbo) ensureTentFbo(warmShutterMapSide(dev));
      return !!(tentPass1P && tentPass2P && tentTmpFbo);
    } catch {
      return failTent(tentPending);
    }
  }

  /** The idle step: the two passes of a turning globe's shutter, and then the hand's program, so that an offset put on a generator finds it made. */
  function warmIdleStep(budget = 1) {
    if (!tentFailed && !tentWarmDone) {
      tentWarmDone = warmTentStep(budget);
      return tentWarmDone;
    }
    return handOf().warm(currentMrtWidth());
  }

  function ensureTentResources(tmpSide) {
    if (!tentPass1P || !tentPass2P) {
      if (tentFailed) return false;
      if (hasParallelCompile) {
        if (!warmTentStep(2)) return false;
      } else {
        const batch = tentPending || stageProgramBatch(TENT_BATCH_SPEC);
        tentPending = null;
        try {
          for (const item of batch) assignTentCompiled(item);
        } catch {
          return failTent(batch);
        }
      }
    }
    ensureTentFbo(tmpSide);
    return !!(tentPass1P && tentPass2P && tentTmpFbo);
  }

  function setPassState() { setPassStateGl(gl, ownedVao); }

  function blitCube(cubeTarget, prog, mrtW, foldSrc = null, foldUnit = 1) {
    const res = cubeTarget.res;
    gl.viewport(0, 0, res, res);
    const fboList = mrtW === 3
      ? (cubeTarget.mrt3Fbos || (hwMrtWidth === 3 ? cubeTarget.mrtFbos : null))
      : (mrtW === 6 ? cubeTarget.mrtFbos : null);
    if (mrtW > 1 && fboList) {
      if (foldSrc && prog.u.uFoldArr !== undefined && prog.u.uFoldArr !== null) {
        gl.uniform1i(prog.u.uFoldArr, foldSrc.attach(foldUnit));
      }
      const passes = fboList.length;
      for (let p = 0; p < passes; p++) {
        if (mrtW === 3 && prog.u.uFaceBase !== undefined && prog.u.uFaceBase !== null) {
          gl.uniform1i(prog.u.uFaceBase, p * 3);
        }
        const fbo = fboList[p];
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        lastFbo = fbo;
        countPass();
      }
      return;
    }
    const faceFbos = ensureSingleFaceFbos(cubeTarget);
    for (let face = 0; face < 6; face++) {
      gl.uniform1i(prog.u.uFace, face);
      if (foldSrc && prog.u.uFoldFace !== undefined && prog.u.uFoldFace !== null) {
        gl.uniform1i(prog.u.uFoldFace, foldSrc[face].attach(foldUnit));
      }
      const fbo = faceFbos[face];
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      lastFbo = fbo;
      countPass();
    }
  }

  function clearCube(cube) {
    gl.viewport(0, 0, cube.res, cube.res);
    if (cube.mrtFbos) {
      for (let p = 0; p < cube.mrtFbos.length; p++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, cube.mrtFbos[p]);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      return;
    }
    const faceFbos = ensureSingleFaceFbos(cube);
    for (let face = 0; face < 6; face++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, faceFbos[face]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  function clearAll() {
    ensureSimEntry(SIM_RES);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    for (const c of [velCube.read, velCube.write, dyeCube.read, dyeCube.write, dyeTmpCube, pressureCube.read, pressureCube.write, divCube, curlCube]) {
      clearCube(c);
    }
    lastFbo = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function createGroupTex() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  function ensureFoldResources(mrtW) {
    if (!groupTex) groupTex = createGroupTex();
    if (mrtW > 1) {
      if (!foldSimArr) foldSimArr = acquireFaceArrayFbo(SIM_RES, foldSimFmt, foldSimArrMrtW);
      if (!foldDyeArr) foldDyeArr = acquireFaceArrayFbo(DYE_RES, foldDyeFmt, foldDyeArrMrtW);
    } else {
      if (!foldSimFaces) foldSimFaces = acquireFace2DFbos(SIM_RES, foldSimFmt);
      if (!foldDyeFaces) foldDyeFaces = acquireFace2DFbos(DYE_RES, foldDyeFmt);
    }
  }

  function attachGroupTex(unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    return unit;
  }

  function bakeGroupAndFolds(domain, mrtW = currentMrtWidth()) {
    const group = Array.isArray(domain.group) && domain.group.length > 0
      ? domain.group
      : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const G = Math.min(MAX_SPHERE_GROUP, group.length);
    groupSize = G;

    if (G <= 1) {
      idIdx = 0;
      return;
    }

    // Fast LRU cache lookup for MRT fold LUTs (eliminates GPU re-bake when browsing between spheres!)
    const cacheKey = `${domain.key}|${SIM_RES}|${DYE_RES}`;
    if (mrtW > 1) {
      const cached = mrtFoldCache.get(cacheKey);
      if (cached) {
        mrtFoldCache.delete(cacheKey);
        mrtFoldCache.set(cacheKey, cached);
        foldSimArr = cached.foldSimArr;
        foldDyeArr = cached.foldDyeArr;
        groupTex = cached.groupTex;
        idIdx = cached.idIdx;
        groupSize = cached.groupSize;
        uploadedGroupKey = domain.key;
        return;
      }
      // Allocate or reuse evicted slot for this sphere
      let simArr = null, dyeArr = null, gTex = null;
      if (mrtFoldCache.size >= MAX_FOLD_CACHE) {
        const oldK = mrtFoldCache.keys().next().value;
        const old = mrtFoldCache.get(oldK);
        mrtFoldCache.delete(oldK);
        if (old) {
          if (old.foldSimArr && old.foldSimArr.res === SIM_RES) simArr = old.foldSimArr;
          else releaseFaceArrayFbo(old.foldSimArr);
          if (old.foldDyeArr && old.foldDyeArr.res === DYE_RES) dyeArr = old.foldDyeArr;
          else releaseFaceArrayFbo(old.foldDyeArr);
          gTex = old.groupTex;
        }
      }
      if (!simArr) simArr = acquireFaceArrayFbo(SIM_RES, foldSimFmt, foldSimArrMrtW);
      if (!dyeArr) dyeArr = acquireFaceArrayFbo(DYE_RES, foldDyeFmt, foldDyeArrMrtW);
      if (!gTex) gTex = createGroupTex();
      foldSimArr = simArr;
      foldDyeArr = dyeArr;
      groupTex = gTex;
      uploadedGroupKey = null;
    } else {
      ensureFoldResources(mrtW);
      if (bakedSingleKey === domain.key) return;
    }

    if (uploadedGroupKey !== domain.key) {
      uploadedGroupKey = domain.key;
      const p0raw = domain.p0 || [0.17, 0.31, 0.935];
      const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
      const p0x = p0raw[0] / p0Len, p0y = p0raw[1] / p0Len, p0z = p0raw[2] / p0Len;

      let bestId = 0;
      let bestIdErr = Infinity;
      // 4 texels wide x G rows tall RGBA32F:
      //   x=0: row 0 of g_k, x=1: row 1 of g_k, x=2: row 2 of g_k, x=3: (g_k * p0, det(g_k))
      const gData = new Float32Array(4 * G * 4);
      for (let k = 0; k < G; k++) {
        const g = group[k];
        const err = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1)
          + Math.abs(g[1]) + Math.abs(g[2]) + Math.abs(g[3])
          + Math.abs(g[5]) + Math.abs(g[6]) + Math.abs(g[7]);
        if (err < bestIdErr) { bestIdErr = err; bestId = k; }

        const qx = g[0] * p0x + g[1] * p0y + g[2] * p0z;
        const qy = g[3] * p0x + g[4] * p0y + g[5] * p0z;
        const qz = g[6] * p0x + g[7] * p0y + g[8] * p0z;
        const ql = Math.hypot(qx, qy, qz) || 1;
        const d = det3(g) >= 0 ? 1.0 : -1.0;

        const row = k * 16;
        gData[row] = g[0];     gData[row + 1] = g[1];  gData[row + 2] = g[2];  gData[row + 3] = 0.0;
        gData[row + 4] = g[3]; gData[row + 5] = g[4];  gData[row + 6] = g[5];  gData[row + 7] = 0.0;
        gData[row + 8] = g[6]; gData[row + 9] = g[7];  gData[row + 10] = g[8]; gData[row + 11] = 0.0;
        gData[row + 12] = qx / ql; gData[row + 13] = qy / ql; gData[row + 14] = qz / ql; gData[row + 15] = d;
      }
      idIdx = bestId;

      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, G, 0, gl.RGBA, gl.FLOAT, gData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    setPassState();
    const runBakePass = (bp, res, isVel, targets, bakeW) => {
      gl.useProgram(bp.prog);
      gl.uniform1i(bp.u.uGroupTex, attachGroupTex(0));
      gl.uniform1i(bp.u.uGroupSize, G);
      gl.uniform1i(bp.u.uIdIdx, idIdx);
      gl.uniform1i(bp.u.uRes, res);
      if (isVel && bp.u.uIsVel != null) gl.uniform1i(bp.u.uIsVel, 1);
      gl.viewport(0, 0, res, res);
      for (let p = 0; p < targets.length; p++) {
        if (bakeW === 1 && bp.u.uFace != null) gl.uniform1i(bp.u.uFace, p);
        else if (bakeW === 3 && bp.u.uFaceBase != null) gl.uniform1i(bp.u.uFaceBase, p * 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[p].fbo !== undefined ? targets[p].fbo : targets[p]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countPass();
      }
    };

    if (mrtW > 1) {
      runBakePass(getBakeFoldProg(foldSimArr.bakeMrtW), SIM_RES, 1, foldSimArr.mrtFbos, foldSimArr.bakeMrtW);
      runBakePass(getBakeFoldDyeProg(foldDyeArr.bakeMrtW), DYE_RES, 0, foldDyeArr.mrtFbos, foldDyeArr.bakeMrtW);
      mrtFoldCache.set(cacheKey, { foldSimArr, foldDyeArr, groupTex, idIdx, groupSize: G });
    } else {
      bakedSingleKey = domain.key;
      runBakePass(getSimProgs(1).bakeFoldP, SIM_RES, 1, foldSimFaces, 1);
      runBakePass(getBakeFoldDyeProg(1), DYE_RES, 0, foldDyeFaces, 1);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function bindAdvectDye(p, srcDyeCube, dtArg, dissipArg, fuseArg, seepArg, seepCapArg, rCos, rSin) {
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(p.u.uDye, srcDyeCube.read.attach(1));
    bindFoldState(p.u, 2, 3, DYE_RES, !!fuseArg);
    gl.uniform1i(p.u.uFuseFold, fuseArg);
    gl.uniform1f(p.u.uDt, dtArg);
    gl.uniform1f(p.u.uDissip, dissipArg);
    gl.uniform1f(p.u.uSeepRate, seepArg);
    gl.uniform1f(p.u.uSeepCap, seepArg > 0 ? seepCapArg : 0.0);
    gl.uniform2f(p.u.uReachCS, rCos, rSin);
  }

  function runSyncVel(ps, mrtW) {
    if (groupSize <= 1) return;
    gl.useProgram(ps.syncVelP.prog);
    gl.uniform1i(ps.syncVelP.u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(ps.syncVelP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(ps.syncVelP.u.uIdIdx, idIdx);
    gl.uniform1i(ps.syncVelP.u.uRes, SIM_RES);
    blitCube(velCube.write, ps.syncVelP, mrtW, mrtW > 1 ? foldSimArr : foldSimFaces, 1);
    velCube.swap();
  }

  function runSyncDye(srcCube, dstCube, ps, mrtW) {
    if (groupSize <= 1) return;
    gl.useProgram(ps.syncDyeP.prog);
    gl.uniform1i(ps.syncDyeP.u.uDye, srcCube.attach(0));
    gl.uniform1i(ps.syncDyeP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(ps.syncDyeP.u.uIdIdx, idIdx);
    gl.uniform1i(ps.syncDyeP.u.uRes, DYE_RES);
    blitCube(dstCube, ps.syncDyeP, mrtW, mrtW > 1 ? foldDyeArr : foldDyeFaces, 1);
  }

  function bindFoldState(u, foldUnit, grpUnit, res, attachGrp) {
    if (u.uFoldFace != null) gl.uniform1i(u.uFoldFace, foldUnit);
    if (u.uFoldArr != null) gl.uniform1i(u.uFoldArr, foldUnit);
    gl.uniform1i(u.uGrpTex, attachGrp ? attachGroupTex(grpUnit) : grpUnit);
    gl.uniform1i(u.uIdIdx, idIdx);
    gl.uniform1i(u.uRes, res);
  }

  function applySplatPackets(splats, psSim, psDye, simMrtW, dyeMrtW, velPace = 1) {
    if (!splats || !splats.length || !currentDomain) return;
    const useFold = groupSize > 1 ? 1 : 0;
    const simFold = useFold ? (simMrtW > 1 ? foldSimArr : foldSimFaces) : null;
    const dyeFold = useFold ? (dyeMrtW > 1 ? foldDyeArr : foldDyeFaces) : null;

    const velPkts = [];
    const dyePkts = [];
    for (let i = 0; i < splats.length; i++) {
      const pkt = splats[i];
      if (!pkt || pkt.kind !== 'S') continue;
      const copies = pkt.splats || pkt.copies || [];
      if (copies.length === 0) continue;
      dyePkts.push(pkt);
      if (!pkt.inkOnly) velPkts.push(pkt);
    }

    const flushSplat = (pktCount, isVel) => {
      if (pktCount <= 0) return;
      const p = isVel ? psSim.splatVelP : psDye.splatDyeP;
      const cube = isVel ? velCube : dyeCube;
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uTarget, cube.read.attach(0));
      bindFoldState(p.u, 1, 2, isVel ? SIM_RES : DYE_RES, !!useFold);
      gl.uniform1i(p.u.uUseFold, useFold);
      gl.uniform3fv(p.u.uSplatQ, splatQBuf);
      gl.uniform1i(p.u.uPktCount, pktCount);
      gl.uniform4fv(p.u.uPktRange, pktRangeBuf);
      if (isVel) gl.uniform3fv(p.u.uSplatV3, splatV3Buf);
      else gl.uniform3fv(p.u.uPktColor, pktColorBuf);
      blitCube(cube.write, p, isVel ? simMrtW : dyeMrtW, isVel ? simFold : dyeFold, 1);
      cube.swap();
    };

    const runSplatQueue = (pkts, isVel) => {
      let nPkts = 0, nCopies = 0;
      for (let i = 0; i < pkts.length; i++) {
        const pkt = pkts[i];
        const copies = pkt.splats || pkt.copies || [];
        const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
        if (nPkts >= MAX_SPHERE_SPLAT_BATCH || nCopies + cnt > MAX_SPHERE_BATCH_COPIES) {
          flushSplat(nPkts, isVel);
          nPkts = 0;
          nCopies = 0;
        }
        const start = nCopies;
        const radius = pkt.radius || currentDomain.splatRadius || 0.14;
        // Advection dt already scales jet motion by velPace; scale only pointer strokes inversely
        // so finger velocity stays locked to screen pointer speed without squaring jet pace.
        const vScale = isVel && pkt.isBrush ? 1 / Math.max(1e-3, velPace) : 1;
        for (let j = 0; j < cnt; j++) {
          const cp = copies[j];
          const o3 = nCopies * 3;
          splatQBuf[o3] = cp.p[0];
          splatQBuf[o3 + 1] = cp.p[1];
          splatQBuf[o3 + 2] = cp.p[2];
          if (isVel) {
            splatV3Buf[o3] = cp.v[0] * vScale;
            splatV3Buf[o3 + 1] = cp.v[1] * vScale;
            splatV3Buf[o3 + 2] = cp.v[2] * vScale;
          }
          nCopies++;
        }
        const o4 = nPkts * 4, o3 = nPkts * 3;
        pktRangeBuf[o4] = start; pktRangeBuf[o4 + 1] = nCopies;
        pktRangeBuf[o4 + 2] = isVel ? radius : (pkt.dyeRadius || radius);
        pktRangeBuf[o4 + 3] = isVel ? 0.0 : (pkt.inkOnly ? 1.0 : 0.0);
        if (!isVel) {
          const color = pkt.color || [0.3, 0.85, 0.8];
          pktColorBuf[o3] = color[0]; pktColorBuf[o3 + 1] = color[1]; pktColorBuf[o3 + 2] = color[2];
        }
        nPkts++;
      }
      if (nPkts > 0) flushSplat(nPkts, isVel);
    };

    runSplatQueue(velPkts, true);
    runSplatQueue(dyePkts, false);
  }

  // (what the plan's levers of a step and of a frame are handed, and what they answer: records kept here and filled
  //  before each call, so that a step and a frame allocate nothing for them; src/plan-fluid-sphere.js)
  const cadenceFacts = { surrogateOn: false, playOrPaint: false, motionAlpha: 0, tier: 0, zooming: false, swipeFast: false };
  const cadenceOut = { mAlpha: 0, tierNow: 0, disableTier0Surrogate: false, surrogateActive: false };
  const stepFacts = {
    pressureIters: undefined, PRESSURE_ITERS: 0, surrogateActive: false, tierNow: 0, playOrPaint: false,
    dyeAdvect: undefined, mAlpha: 0, SIM_RES: 0, DYE_RES: 0, surrogateOn: false, disableTier0Surrogate: false,
  };
  const renderFacts = {
    curLowTier: false, tier: 0, G: 1, Gs: null, wPx: 0, BASE_DYE_RES: 0, dark: false, canTentChart: false, travelPx: 0,
    plan: null, sLen: 0, globe: false, directTaps: 0, peirceTravelPx: 0, peirceStepPx: 0, nTaps: 0, dispTaps: 0, dispNoJit: false,
  };
  const peirceOut = { dispTaps: 0, dispNoJit: false };

  const api = {
    get simFaceRes() { return SIM_RES; },
    get dyeFaceRes() { return DYE_RES; },
    get dyeRes() { return 2 * DYE_RES; },
    pressureIters: PRESSURE_ITERS,
    format: formatName,
    isFloat: rgba16f,
    hwMrtWidth,
    isReady: () => shadersReady && !destroyed,
    mrtWidth: () => currentMrtWidth(),
    lastWrittenFbo: () => lastFbo,
    velTex: () => (ensureSimEntry(SIM_RES).velCube.read.tex),
    dyeTex: () => (dyeCube && dyeCube.read ? dyeCube.read.tex : null),
    peirceLutTex: () => (peirceLut ? peirceLut.tex : null),
    usePeirceLut: () => (peirceLut ? peirceLut.useLut() : 0),
    warmStep: (budget) => (shadersReady ? warmIdleStep(budget) : false),
    isTentReady: () => !!(tentPass1P && tentPass2P && tentTmpFbo),
    setPerf(p) { perfHooks = p || null; },

    setDomain(domain, { preserve = false, lowTier = false } = {}) {
      if (!domain || domain.kind !== 'S') return;
      if (!shadersReady) {
        currentDomain = domain;
        pendingDomainArgs = { domain, opts: { preserve, lowTier } };
        return;
      }
      curLowTier = !!lowTier;
      // High-order spherical orbifolds (|G| >= 24: *532, 532, *432, 432, *332, 3*2) get 160/96;
      // moderate spherical symmetry groups (|G| >= 4: 222, *222, 2*2, 332, 432) lift from 96/64 to 128/80
      // so spherical turbulence fidelity matches *432 and *237 while keeping bare sphere / lowTier at base res.
      const G = Array.isArray(domain.group) ? domain.group.length : 1;
      const wantSimRes = simFaceRes(dev, { lowTier, G, BASE_SIM_RES });
      const firstSimInit = !velCube;
      if (setSimRes(wantSimRes) && !firstSimInit) {
        preserve = false;
      }
      currentDomain = domain;
      const mrtW = currentMrtWidth();
      bakeGroupAndFolds(domain, mrtW);
      setPassState();
      if (preserve) {
        if (groupSize > 1) {
          const dyeMrtW = currentDyeMrtWidth(mrtW);
          if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(domain, 1);
          runSyncVel(getSimProgs(mrtW), mrtW);
          runSyncDye(dyeCube.read, dyeCube.write, getDyeProgs(dyeMrtW), dyeMrtW);
          dyeCube.swap();
        }
      } else {
        clearAll();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (mrtW > 1 && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    },

    clear() {
      surrogateTick = 0;
      surrogateAccumDt = 0;
      surrogateSplats.length = 0;
      clearAll();
    },

    /** "Time + Color": what the hand on the sphere's flow is doing (fn.fluid.hold). */
    holdStats() { return sphereHold ? sphereHold.stats() : null; },

    step({
      dt = 1 / 60,
      stepClock = null,
      splats = null,
      velFade = 0.985,
      dyeFade = 0.9975,
      curlStrength = 28.0,
      viscosity = 0.5,
      seepRate = 0,
      seepCap = 0.7,
      seepReach = 2,
      pressureIters = undefined,
      dyeAdvect = undefined,
      useFuse = undefined,
      motionAlpha = 0,
      tier = 0,
      gpuClass = undefined,
      swipeFast = false,
      zooming = false,
      playing = false,
      painting = false,
      forceStep = false,
      holdClock = undefined,
      holdRate = undefined,
      chart = undefined,
    } = {}) {
      if (!shadersReady || !currentDomain) return false;
      if (chart && SPHERE_CHART_PACE[chart]) activeChart = chart;
      ensureSimEntry(SIM_RES);
      const playOrPaint = !!(playing || painting);
      const surrogateOn = flag('fluid.motionSurrogate') !== false;
      // (the two flags under this step's own class where it names one, else the engine's: the step's levers' view)
      const devNow = withClass(dev, gpuClass);
      cadenceFacts.surrogateOn = surrogateOn;
      cadenceFacts.playOrPaint = playOrPaint;
      cadenceFacts.motionAlpha = motionAlpha;
      cadenceFacts.tier = tier;
      cadenceFacts.zooming = zooming;
      cadenceFacts.swipeFast = swipeFast;
      const { mAlpha, tierNow, disableTier0Surrogate, surrogateActive } = stepCadence(devNow, cadenceFacts, cadenceOut);
      if (surrogateActive && !forceStep && (surrogateTick++ & 1) === 1) {
        surrogateAccumDt = Math.min(1 / 20, surrogateAccumDt + dt);
        if (splats && splats.length) {
          for (let i = 0; i < splats.length && surrogateSplats.length < 32; i++) surrogateSplats.push(splats[i]);
        }
        return true;
      }
      if (!surrogateActive) surrogateTick = 0;
      const effDt = surrogateAccumDt > 0 ? Math.min(1 / 20, dt + surrogateAccumDt) : dt;
      surrogateAccumDt = 0;
      let effSplats = splats;
      if (surrogateSplats.length > 0) {
        effSplats = splats && splats.length ? [...surrogateSplats, ...splats] : surrogateSplats.slice();
        surrogateSplats.length = 0;
      }
      const mrtW = currentMrtWidth();
      const dyeMrtW = currentDyeMrtWidth(mrtW);
      const fuse = useFuse !== undefined ? !!useFuse : flag('fluid.fusePasses') !== false;
      stepFacts.pressureIters = pressureIters;
      stepFacts.PRESSURE_ITERS = PRESSURE_ITERS;
      stepFacts.surrogateActive = surrogateActive;
      stepFacts.tierNow = tierNow;
      stepFacts.playOrPaint = playOrPaint;
      let iters = stepIters(devNow, stepFacts);
      stepFacts.dyeAdvect = dyeAdvect;
      stepFacts.mAlpha = mAlpha;
      stepFacts.SIM_RES = SIM_RES;
      stepFacts.DYE_RES = DYE_RES;
      stepFacts.surrogateOn = surrogateOn;
      stepFacts.disableTier0Surrogate = disableTier0Surrogate;
      const advMode = dyeAdvection(devNow, stepFacts);
      const useFold = groupSize > 1 ? 1 : 0;
      const skipSyncVel = velSyncSkip(devNow, stepFacts);   // (its three facts are filled above, for dyeAdvection)

      // If fluid.sphereMrt / sphereDyeMrt was toggled live, ensure the matching fold LUT format is baked.
      if (useFold) {
        bakeGroupAndFolds(currentDomain, mrtW);
        if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(currentDomain, 1);
      }

      const pace = sphereChartPace(activeChart);
      // Clamp effDt (1/12) before scaling by pace so staggered tablet parent steps match child total advection,
      // then substep semi-Lagrangian PDE passes when pace pushes advDt past 1/12 so coarse stereo/peirce stay matched.
      const advDt = Math.min(1 / 12, effDt) * pace;
      const nSub = advMode === 'semilag' && advDt > 1 / 12 + 1e-6 ? Math.ceil(advDt * 12) : 1;
      const subAdvDt = advDt / nSub;
      const subEffDt = effDt / nSub;
      const ps = getSimProgs(mrtW);
      const psDye = getDyeProgs(dyeMrtW);
      const simFold = useFold ? (mrtW > 1 ? foldSimArr : foldSimFaces) : null;
      const dyeFold = useFold ? (dyeMrtW > 1 ? foldDyeArr : foldDyeFaces) : null;
      setPassState();

      if (effSplats && effSplats.length > 0) {
        applySplatPackets(effSplats, ps, psDye, mrtW, dyeMrtW, pace);
      }

      // ("Time + Color": the flow is drawn towards what it was a part of the period ago, carried by each generator
      // that costs something, and then given the piece's own symmetries again. fluid-hold-gl.js)
      const hold = holdOfSphere(currentDomain);
      let calm = false;
      if (hold || sphereHold) {
        handOf();
        if (Number.isFinite(holdClock)) sphereHold.setClock(holdClock);
        sphereHold.setRate(holdRate === undefined ? null : holdRate);
        if (sphereHold.step({ hold, dt: effDt, velCube, simRes: SIM_RES, fmt: vecFmt, mrtW }) && useFold) runSyncVel(ps, mrtW);
        // (the eddies of noise go with the hand: told a strength of 0, the fluid is alone again, eddies and all)
        calm = !!hold && sphereHold.getRate() > 0;
      }

      const vt = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity, simRes: SIM_RES });
      const velDissip = Math.pow(vt.velFade, subEffDt * 60.0);
      const dyeDissip = Math.pow(dyeFade, subEffDt * 60.0);
      const fuseDyeSync = useFold && fuse ? 1 : 0;
      const effSeep = seepRate > 0 && seepCap > 0 ? 1.0 - Math.pow(1.0 - seepRate, subEffDt * 60.0) : 0.0;
      const reachRad = seepReach * (Math.PI / 512.0);
      const fuseSemilagSeep = advMode === 'semilag' && fuse;
      const reachCos = Math.cos(reachRad);
      const reachSin = Math.sin(reachRad);

      const finishUnfusedDye = () => {
        if (fuse) return;
        if (effSeep > 0) {
          gl.useProgram(psDye.seepDyeP.prog);
          gl.uniform1i(psDye.seepDyeP.u.uDye, dyeCube.read.attach(0));
          bindFoldState(psDye.seepDyeP.u, 1, 2, DYE_RES, false);
          gl.uniform1i(psDye.seepDyeP.u.uFuseFold, 0);
          gl.uniform1f(psDye.seepDyeP.u.uRate, effSeep);
          gl.uniform1f(psDye.seepDyeP.u.uCap, seepCap);
          gl.uniform1f(psDye.seepDyeP.u.uReachRad, reachRad);
          blitCube(dyeCube.write, psDye.seepDyeP, dyeMrtW);
          dyeCube.swap();
        }
        if (useFold) {
          runSyncDye(dyeCube.read, dyeCube.write, psDye, dyeMrtW);
          dyeCube.swap();
        }
      };

      for (let sub = 0; sub < nSub; sub++) {
        // 1. Curl on S^2
        gl.useProgram(ps.curlP.prog);
        gl.uniform1i(ps.curlP.u.uVelocity, velCube.read.attach(0));
        gl.uniform1i(ps.curlP.u.uRes, SIM_RES);
        blitCube(curlCube, ps.curlP, mrtW);

        // 2. Vorticity confinement + shear-triggered spherical curl-noise turbulence on S^2
        simTime += subAdvDt;
        gl.useProgram(ps.vorticityP.prog);
        gl.uniform1i(ps.vorticityP.u.uVelocity, velCube.read.attach(0));
        gl.uniform1i(ps.vorticityP.u.uCurl, curlCube.attach(1));
        gl.uniform1i(ps.vorticityP.u.uRes, SIM_RES);
        gl.uniform1f(ps.vorticityP.u.uCurlStrength, vt.curl);
        gl.uniform1f(ps.vorticityP.u.uDt, subAdvDt);
        if (ps.vorticityP.u.uTime !== undefined && ps.vorticityP.u.uTime !== null) gl.uniform1f(ps.vorticityP.u.uTime, simTime);
        // (under an assignment that costs something the eddies of noise are left out: they have neither its period nor its symmetry)
        if (ps.vorticityP.u.uCalm !== undefined && ps.vorticityP.u.uCalm !== null) gl.uniform1f(ps.vorticityP.u.uCalm, calm ? 1 : 0);
        blitCube(velCube.write, ps.vorticityP, mrtW);
        velCube.swap();

        // 3. Covariant divergence on S^2
        gl.useProgram(ps.divP.prog);
        gl.uniform1i(ps.divP.u.uVelocity, velCube.read.attach(0));
        gl.uniform1i(ps.divP.u.uRes, SIM_RES);
        blitCube(divCube, ps.divP, mrtW);

        // 4. Full-sphere damped Jacobi pressure solve (warm-start 0.8 on iter 0, NO domain-copy freeze)
        gl.useProgram(ps.pressureP.prog);
        gl.uniform1i(ps.pressureP.u.uDivergence, divCube.attach(1));
        gl.uniform1i(ps.pressureP.u.uRes, SIM_RES);
        gl.uniform1f(ps.pressureP.u.uOmega, PRESSURE_OMEGA);
        for (let i = 0; i < iters; i++) {
          gl.uniform1f(ps.pressureP.u.uScale, i === 0 ? 0.8 : 1.0);
          gl.uniform1i(ps.pressureP.u.uPressure, pressureCube.read.attach(0));
          blitCube(pressureCube.write, ps.pressureP, mrtW);
          pressureCube.swap();
        }

        // 5. Pressure gradient subtraction
        gl.useProgram(ps.gradSubP.prog);
        gl.uniform1i(ps.gradSubP.u.uPressure, pressureCube.read.attach(0));
        gl.uniform1i(ps.gradSubP.u.uVelocity, velCube.read.attach(1));
        gl.uniform1i(ps.gradSubP.u.uRes, SIM_RES);
        blitCube(velCube.write, ps.gradSubP, mrtW);
        velCube.swap();

        // 6. Velocity RK2 geodesic advection + exact parallel transport
        gl.useProgram(ps.advectVelP.prog);
        gl.uniform1i(ps.advectVelP.u.uVelocity, velCube.read.attach(0));
        bindFoldState(ps.advectVelP.u, 1, 2, SIM_RES, false);
        gl.uniform1i(ps.advectVelP.u.uFuseFold, 0);
        gl.uniform1f(ps.advectVelP.u.uDt, subAdvDt);
        gl.uniform1f(ps.advectVelP.u.uDissip, velDissip);
        blitCube(velCube.write, ps.advectVelP, mrtW);
        velCube.swap();

        // 7. Orbifold velocity symmetry sync (skipped during high-velocity spin motion surrogate; restored cleanly at rest)
        if (useFold && !skipSyncVel) runSyncVel(ps, mrtW);

        // 8. Dye RK2 advection predictor (+ fused syncDye when fluid.fusePasses is on)
        bindAdvectDye(
          psDye.advectDyeP, dyeCube, subAdvDt,
          advMode === 'semilag' ? dyeDissip : 1.0,
          fuseDyeSync, fuseSemilagSeep ? effSeep : 0.0, seepCap, reachCos, reachSin
        );

        if (advMode === 'semilag') {
          blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 2);
          dyeCube.swap();
          finishUnfusedDye();
        } else {
          if (useFold && !fuse) {
            blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW);
            runSyncDye(dyeCube.write, dyeTmpCube, psDye, dyeMrtW);
          } else {
            // Fused (or |G| == 1): advected predictor is already symmetric -> write directly to dyeTmpCube!
            blitCube(dyeTmpCube, psDye.advectDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 2);
          }

          // 9+10+11. MacCormack dye correction (+ fused geodesic seep + fused dye splat + fused symmetry sync)
          gl.useProgram(psDye.macCormackDyeP.prog);
          gl.uniform1i(psDye.macCormackDyeP.u.uVelocity, velCube.read.attach(0));
          gl.uniform1i(psDye.macCormackDyeP.u.uDye, dyeCube.read.attach(1));
          gl.uniform1i(psDye.macCormackDyeP.u.uDyeHat, dyeTmpCube.attach(2));
          bindFoldState(psDye.macCormackDyeP.u, 3, 4, DYE_RES, !!fuseDyeSync);
          gl.uniform1i(psDye.macCormackDyeP.u.uFuseFold, fuseDyeSync);
          gl.uniform1f(psDye.macCormackDyeP.u.uDt, subAdvDt);
          gl.uniform1f(psDye.macCormackDyeP.u.uDissip, dyeDissip);
          gl.uniform1f(psDye.macCormackDyeP.u.uSeepRate, fuse ? effSeep : 0.0);
          gl.uniform1f(psDye.macCormackDyeP.u.uSeepCap, seepCap);
          gl.uniform2f(psDye.macCormackDyeP.u.uReachCS, reachCos, reachSin);
          blitCube(dyeCube.write, psDye.macCormackDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 3);
          dyeCube.swap();
          finishUnfusedDye();
        }
      }

      // A cadence hold above also returns true. Count only the pass
      // that used effDt, including its capped catch-up on resumption.
      if (stepClock && effDt > 0) {
        stepClock.ms += effDt * 1000;
        stepClock.steps++;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (mrtW > 1 && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      return true;
    },

    render({ wPx, hPx, W, H, fitW = 0, cx, cy, Rpx, chart = 'globe', zoom = 1, dark = false, jets = false, picToDom = null, before = null, nTaps = 0, open = 0, exposed = 0, shutter = 0, stepBeforePx = 0, turn = 0, filter = 0, simTime = 0, targetFbo = null, tier = 0, overlay = false } = {}) {
      if (!shadersReady || !currentDomain || !displayP) return false;
      // The part of the way back to `before` the frame is exposed over: the step itself, or less; never beyond it.
      // `exposed` is the caller's word for it (fluid-loop.js, fluidShutter); without one it is read from `open`, how
      // long the shutter stands open in steps, as it always was: the first half of two steps, or `open` itself.
      // Behind it a fast frame has a soft end (exposure.js), by `shutter`, the motion setting in frames, and
      // `stepBeforePx`, the step of the frame drawn before; a caller that names no setting gets the even step.
      const tentT = Math.min(1, exposed > 0 ? exposed : (open > 1.25 ? 0.5 * open : open));
      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom, fitW || W);
      activeChart = Gs.chart || 'globe';
      const G = Array.isArray(currentDomain.group) ? currentDomain.group.length : 1;
      renderFacts.curLowTier = curLowTier;
      renderFacts.tier = tier;
      renderFacts.G = G;
      renderFacts.Gs = Gs;
      renderFacts.wPx = wPx;
      renderFacts.BASE_DYE_RES = BASE_DYE_RES;
      const wantDyeRes = dyeFaceRes(dev, renderFacts);
      if (wantDyeRes !== DYE_RES) {
        setDyeRes(wantDyeRes, true);
      }
      const lut = Gs.chartId === 2 ? ensurePeirceLut() : null;
      const outFbo = targetFbo && targetFbo.fbo ? targetFbo.fbo : null;
      const curDpr = wPx / W;
      const meshR = (Rpx + 3.0 / curDpr) / 0.9659258262890683;
      const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
      // (the view's matrix has an array of its own. In mat3Scratch it was overwritten by the first tent pass's two
      //  matrices before the second pass read it as uPicToDom, so what that pass samples from the dye itself, the part
      //  of the sphere the first pass's sheet does not reach, was turned wrongly: in the stereographic view under Play
      //  a circle, with the picture inside it and the picture outside it out of step. His note of Fri 11 Dec 2026,
      //  10:27: "I have a circular thing in the middle and the thing outside ... a sharp transition".)
      const Vcol = toColMajor3(Vt, mat3View);

      // A moving frame's moments are averaged in linear light, each coloured first. On the dark ground the averaged dye
      // kept 77 to 85 % of the light at Play x16 and this keeps 99 to 104 % (the pixel measure of Sat 12 Dec 2026). On
      // the light ground too since Sun 13 Dec: against the mean of 72 sharp pictures of the Jets, weighed by the
      // exposure, the averaged dye stood 2.0 to 5.2 % of white away and this 0.6 to 1.7 (tools/lib/jets-bench.js, the
      // globe at 14 and 50 px a frame, the stereographic and Peirce's charts at 14). A phone has it too since that day:
      // the two passes colour a moment in the small sheet. That sheet holds light then, and the dark ground's is 0.003
      // of the whole, which eight bits cannot hold: where the card has no half floats the two passes average the dye,
      // as they did. The one pass (a short turn of the globe, Peirce's chart sliding, and where the sheet cannot be
      // made) keeps no sheet and sums in the shader's own numbers: it has the light on every card.
      const sheetLight = !!rgba16f && !overlay;
      const bindSphereDisplayBase = (u, prog, light) => {
        gl.useProgram(prog);
        gl.uniform1i(u.uMeshMode, Gs.chartId === 0 ? 1 : 0);
        gl.uniform1f(u.uMeshR, meshR);
        gl.uniform1i(u.uSphereChart, Gs.chartId);
        gl.uniform1f(u.uSphereScale, Gs.S);
        gl.uniform2f(u.uCenter, cx, cy);
        gl.uniform1f(u.uRpx, Rpx);
        gl.uniform1f(u.uDpr, curDpr);
        gl.uniform2f(u.uSize, W, H);
        gl.uniform2f(u.uInvPxScale, W / wPx, H / hPx);
        gl.uniformMatrix3fv(u.uPicToDom, false, Vcol);
        gl.uniform1f(u.uDark, fluidDarkMode(dark, jets));
        if (u.uOverlay != null) gl.uniform1f(u.uOverlay, overlay ? 1.0 : 0.0);
        if (u.uLinearLight != null) gl.uniform1f(u.uLinearLight, (light && !overlay) ? 1.0 : 0.0);
      };
      const prepMainOut = () => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
        gl.viewport(0, 0, wPx, hPx);
        if (((Gs.chartId === 0 || Gs.chartId === 3 || Gs.chartId === 4) || overlay) && !outFbo) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      };
      // 2-pass SO(3) shutter on Globe/Stereo (and Peirce rotation when peircePan is stationary):
      // the even average of the dye along the step, from the view of the frame before to this one (30..90 moments)
      lastBlurStats = null;
      let directTaps = 0, directStart, directStep;
      let travelPx = 0;
      let peirceTravelPx = 0;
      let peircePanDelta = 0;
      let stepPx = 0, softWant = 0;
      const radial = (nTaps > 1 && open > 0 && before && before.zoomLogDelta) ? before.zoomLogDelta : 0;
      if (nTaps > 1 && open > 0 && before && before.view) {
        const B = before.view;
        const Rrel = mul3(V, [B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]]);
        const cosTh = Math.max(-1, Math.min(1, 0.5 * (Rrel[0] + Rrel[4] + Rrel[8] - 1)));
        const sx = Rrel[7] - Rrel[5], sy = Rrel[2] - Rrel[6], sz = Rrel[3] - Rrel[1];
        const sLen = Math.hypot(sx, sy, sz);
        const th = Math.atan2(0.5 * sLen, cosTh);
        const isDisc = Gs.chartId === 0 || Gs.chartId === 3 || Gs.chartId === 4;
        const radialStepPx = radial ? radialTravelPx(radial, isDisc ? Rpx : Infinity, cx, cy, W, H) * tentT : 0;
        const spScale = Gs.chartId === 0 ? Rpx : (Gs.chartId === 3 || Gs.chartId === 4 ? (Gs.originScale || 0.5 * Rpx) : Gs.S);
        travelPx = th * spScale * tentT + radialStepPx;
        if (Gs.chartId === 2) {
          const bp = before.peircePan || [Gs.ox, Gs.oy];
          const dux = wrapPeirceDelta(bp[0] - Gs.ox), duy = wrapPeirceDelta(bp[1] - Gs.oy);
          peircePanDelta = Math.hypot(dux, duy) * Gs.S * tentT;
          peirceTravelPx = travelPx + peircePanDelta;
        }
        const canTentChart = !radial && (Gs.chartId === 0 || Gs.chartId === 1 || Gs.chartId === 3 || Gs.chartId === 4 || (Gs.chartId === 2 && peircePanDelta < 0.25));
        // (the step by the scale in the middle of the view, as the other prints' shutter on the sphere measures it)
        stepPx = th * (Gs.originScale || spScale) * tentT + peircePanDelta + radialStepPx;
        softWant = shutter > 0 ? softEnd(stepPx, shutter, stepBeforePx, Math.min(W, H)) : 0;
        renderFacts.canTentChart = canTentChart;
        renderFacts.travelPx = travelPx;
        renderFacts.tier = tier;
        // (the plan's even moments, carried over the soft end: softSphereTentPlan, above)
        const evenPlan = shutterMoments(dev, renderFacts);
        const plan = evenPlan ? softSphereTentPlan(evenPlan, travelPx, softWant) : null;
        const globe = Gs.chartId === 0;
        const reachT = tentT * (1 + (plan ? plan.soft : 0));
        const rMax = globe ? globeSheetRadius(th * reachT)
          : Gs.chartId === 3 ? 1.35 : (Gs.chartId === 2 || Gs.chartId === 4 ? 2.5 : 2.0);
        const tmpSide = shutterMapSide(dev);
        // (a short turn of the globe, exposed directly: the plan's directMoments. It gives 0 where its test fails and 4
        //  or more where it holds, and directTaps is 0 before it, so the `if` below is that test. On a small picture
        //  the soft end begins under that: then the two passes have it, and the plan is not asked)
        renderFacts.plan = plan;
        renderFacts.sLen = sLen;
        renderFacts.globe = globe;
        renderFacts.travelPx = travelPx;
        renderFacts.directTaps = directTaps;
        if (!(plan && plan.soft > 0)) directTaps = directMoments(dev, renderFacts);
        if (directTaps) {
          const dt = th * tentT / directTaps;
          const x = sx / sLen, y = sy / sLen, z = sz / sLen;
          directStart = mul3(Vt, expSO3(x, y, z, 0.5 * dt));
          directStep = mul3(mul3(Vt, expSO3(x, y, z, dt)), V);
        } else if (plan && sLen > 1e-6 && ensureTentResources(tmpSide)) {
          const ux = sx / sLen, uy = sy / sLen, uz = sz / sLen;
          // One step's way, evenly (tentT, in steps: 1 is the whole way back to `before`), and its soft end. Pass 2 lays
          // n2 moments over [0, reachT] looking back, at the middles of n2 equal parts, and weighs them by the
          // exposure's shape; pass 1 fills one such part (span1, centred on its moment) with n1. The n1 * n2 moments
          // then stand at equal distances over exactly [0, reachT]: nothing ahead of this view, and nothing before the
          // last one but the soft end. (Both passes over the whole of tentT, the first centred, made a tent over
          // [-0.5, 1.5] of the step with its ends in clusters: bands across a fast turn.)
          const span1 = reachT / plan.n2;
          const dt1 = span1 / plan.n1;
          const startCan1 = mul3(Vt, expSO3(ux, uy, uz, (-0.5 * span1 + 0.5 * dt1) * th));
          const stepCan1 = mul3(mul3(Vt, expSO3(ux, uy, uz, dt1 * th)), V);

          setPassState();
          gl.bindFramebuffer(gl.FRAMEBUFFER, tentTmpFbo.fbo);
          gl.viewport(0, 0, tmpSide, tmpSide);
          gl.useProgram(tentPass1P.prog);
          gl.uniform1i(tentPass1P.u.uDyeCube, dyeCube.read.attach(0));
          gl.uniformMatrix3fv(tentPass1P.u.uStartCan, false, toColMajor3(startCan1, mat3Scratch));
          gl.uniformMatrix3fv(tentPass1P.u.uStepCan, false, toColMajor3(stepCan1, mat3Scratch));
          gl.uniform1i(tentPass1P.u.uTaps, plan.n1);
          gl.uniform2f(tentPass1P.u.uDstInv, 1 / tmpSide, 1 / tmpSide);
          if (tentPass1P.u.uRmax) gl.uniform1f(tentPass1P.u.uRmax, rMax);
          gl.uniform1i(tentPass1P.u.uGlobe, globe ? 1 : 0);
          if (tentPass1P.u.uDark != null) gl.uniform1f(tentPass1P.u.uDark, fluidDarkMode(dark, jets));
          if (tentPass1P.u.uOverlay != null) gl.uniform1f(tentPass1P.u.uOverlay, overlay ? 1.0 : 0.0);
          if (tentPass1P.u.uLinearLight != null) gl.uniform1f(tentPass1P.u.uLinearLight, sheetLight ? 1.0 : 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          countPass();

          const dt2 = reachT / plan.n2;
          prepMainOut();
          bindSphereDisplayBase(tentPass2P.u, tentPass2P.prog, sheetLight);
          gl.uniform1i(tentPass2P.u.uTmp, tentTmpFbo.attach(0));
          gl.uniform1i(tentPass2P.u.uDyeCube, dyeCube.read.attach(1));
          if (tentPass2P.u.uPeirceLut != null) {
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, lut ? lut.tex : null);
            gl.uniform1i(tentPass2P.u.uPeirceLut, 2);
          }
          if (tentPass2P.u.uUsePeirceLut != null) gl.uniform1i(tentPass2P.u.uUsePeirceLut, lut ? lut.useLut() : 0);
          if (tentPass2P.u.uPeircePan != null) gl.uniform2f(tentPass2P.u.uPeircePan, Gs.ox, Gs.oy);
          gl.uniformMatrix3fv(tentPass2P.u.uStartRot, false, toColMajor3(expSO3(ux, uy, uz, 0.5 * dt2 * th), mat3Scratch));
          gl.uniformMatrix3fv(tentPass2P.u.uStepRot, false, toColMajor3(expSO3(ux, uy, uz, dt2 * th), mat3Scratch));
          gl.uniform1i(tentPass2P.u.uTaps, plan.n2);
          if (tentPass2P.u.uInvSpan) gl.uniform1f(tentPass2P.u.uInvSpan, 0.5 / rMax);
          if (tentPass2P.u.uShaped != null) gl.uniform1f(tentPass2P.u.uShaped, plan.soft > 0 ? 1.0 : 0.0);
          if (plan.soft > 0 && tentPass2P.u.uTapW != null) gl.uniform1fv(tentPass2P.u.uTapW, exposureWeights(plan.n2, plan.soft, plan.n2, tapLightBuf));
          gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
          countPass();
          gl.bindVertexArray(null);
          gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
          lastFbo = null;
          lastBlurStats = { n1: plan.n1, n2: plan.n2, total: plan.n1 + plan.n2, effective: plan.effective, passes: 2, jitter: false, tentTravel: travelPx, stepPx, steps: 1 + plan.soft, coveredSteps: reachT };
          return true;
        }
      }
      let dispTaps = directTaps || nTaps;
      let dispNoJit = directTaps > 0, dispSoft = 0;
      if (nTaps > 1 && open > 0 && before) {
        // (the soft end where Peirce's chart slides or any spherical chart zooms; the plan's taps are handed the way over
        //  the whole exposure where they were handed the slide's, and the slide's beside it)
        const onePassStepPx = Gs.chartId === 2 ? peirceTravelPx : travelPx;
        dispSoft = (Gs.chartId === 2 || radial) && onePassStepPx > 0.35 ? softWant : 0;
        const onePassReachPx = onePassStepPx * (1 + dispSoft);
        renderFacts.Gs = Gs;
        renderFacts.peirceTravelPx = onePassReachPx;
        renderFacts.peirceStepPx = onePassStepPx;
        renderFacts.nTaps = nTaps;
        renderFacts.dispTaps = dispTaps;
        renderFacts.dispNoJit = dispNoJit;
        peirceTaps(dev, renderFacts, peirceOut);
        dispTaps = peirceOut.dispTaps;
        dispNoJit = peirceOut.dispNoJit;
        if (radial && Gs.chartId !== 2 && onePassReachPx > 0.35) {
          const cap = dev.isPhone ? 24 : 64;
          dispTaps = Math.max(nTaps, Math.min(cap, Math.ceil(onePassReachPx / TAP_PITCH_PX)));
          if ((dev.isPhone || dev.isTouch) && onePassReachPx >= 1.5 * onePassStepPx) {
            dispTaps = Math.max(nTaps, Math.min(cap, Math.ceil(onePassStepPx / TAP_PITCH_PX)));
          }
          dispNoJit = (onePassReachPx / dispTaps) <= 1.8;
        }
        const fbTravel = onePassStepPx;
        lastBlurStats = { n1: dispTaps, n2: 0, total: dispTaps, effective: Math.floor(dispTaps / (1 + dispSoft) + 1e-9), passes: 1, jitter: !dispNoJit, stepPx, steps: 1 + dispSoft, coveredSteps: tentT * (1 + dispSoft), ...(fbTravel > 0 ? { tentTravel: fbTravel } : null) };
      }

      prepMainOut();
      setPassState();
      bindSphereDisplayBase(displayP.u, displayP.prog, true);
      gl.uniform1i(displayP.u.uDyeCube, dyeCube.read.attach(0));
      if (displayP.u.uPeirceLut != null) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, lut ? lut.tex : null);
        gl.uniform1i(displayP.u.uPeirceLut, 1);
      }
      if (displayP.u.uUsePeirceLut != null) gl.uniform1i(displayP.u.uUsePeirceLut, lut ? lut.useLut() : 0);
      gl.uniform2f(displayP.u.uPeircePan, Gs.ox, Gs.oy);
      gl.uniform1i(displayP.u.uTaps, dispTaps);
      // (the one pass reads its exposure from uOpen by the rule above: handed the part itself, it keeps it)
      gl.uniform1f(displayP.u.uOpen, open > 0 ? tentT : 0);
      if (displayP.u.uZoomLogDelta != null) gl.uniform1f(displayP.u.uZoomLogDelta, radial);
      if (displayP.u.uSoft != null) gl.uniform1f(displayP.u.uSoft, dispSoft);
      gl.uniform1f(displayP.u.uTurn, turn);
      if (displayP.u.uNoJit != null) gl.uniform1f(displayP.u.uNoJit, dispNoJit ? 1.0 : 0.0);
      if (displayP.u.uDyeFaceRes != null) gl.uniform1f(displayP.u.uDyeFaceRes, DYE_RES);
      if (displayP.u.uFilter != null) gl.uniform1i(displayP.u.uFilter, filter ? 1 : 0);
      gl.uniform1i(displayP.u.uDirect, directTaps ? 1 : 0);
      if (directTaps) {
        gl.uniformMatrix3fv(displayP.u.uStartRot, false, toColMajor3(directStart, mat3Scratch));
        gl.uniformMatrix3fv(displayP.u.uStepRot, false, toColMajor3(directStep, mat3Scratch));
      } else if (nTaps > 1 && before && before.view) {
        gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, transposeToCol3(before.view));
        const bp = before.peircePan || [Gs.ox, Gs.oy];
        const dux = wrapPeirceDelta(bp[0] - Gs.ox), duy = wrapPeirceDelta(bp[1] - Gs.oy);
        gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
      } else {
        gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox, Gs.oy);
      }
      gl.bindVertexArray(ownedVao);
      gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      lastFbo = null;
      return true;
    },

    lastBlurStats: () => lastBlurStats,

    destroy() {
      destroyed = true;
      shadersReady = false;
      pendingDomainArgs = null;
      if (compileJob) { compileJob.cancel(); compileJob = null; }
      for (const entry of simPool.values()) {
        deleteCube(entry.velCube.read); deleteCube(entry.velCube.write);
        deleteCube(entry.pressureCube.read); deleteCube(entry.pressureCube.write);
        deleteCube(entry.divCube); deleteCube(entry.curlCube);
      }
      simPool.clear();
      for (const entry of dyePool.values()) {
        deleteCube(entry.dyeCube.read); deleteCube(entry.dyeCube.write);
        deleteCube(entry.dyeTmpCube);
      }
      dyePool.clear();
      for (const faces of face2DPool.values()) deleteFaceList(faces);
      face2DPool.clear();
      foldSimFaces = foldDyeFaces = null;
      for (const bucket of faceArrayPool.values()) {
        for (const arr of bucket) deleteFaceArrayFbo(arr);
      }
      faceArrayPool.clear();
      faceArrayPoolCount = 0;
      const deletedTex = new Set();
      for (const entry of mrtFoldCache.values()) {
        deleteFaceArrayFbo(entry.foldSimArr);
        deleteFaceArrayFbo(entry.foldDyeArr);
        if (entry.groupTex && !deletedTex.has(entry.groupTex)) {
          gl.deleteTexture(entry.groupTex);
          deletedTex.add(entry.groupTex);
        }
      }
      mrtFoldCache.clear();
      if (groupTex && !deletedTex.has(groupTex)) gl.deleteTexture(groupTex);
      if (stagedCore.size > 0) {
        cleanupStagedBatch([...stagedCore.values()].map((e) => e.st));
        stagedCore.clear();
      }
      for (const w of [1, 3, 6]) {
        const ps = simProgSets[w];
        if (ps) {
          const list = typeof ps._peek === 'function' ? ps._peek() : Object.values(ps);
          for (const p of list) if (p && p.prog) gl.deleteProgram(p.prog);
          simProgSets[w] = null;
        }
        const pd = dyeProgSets[w];
        if (pd) {
          for (const k of ['splatDyeP', 'advectDyeP']) {
            if (pd[k]) gl.deleteProgram(pd[k].prog);
          }
          for (const p of pd._lazy()) gl.deleteProgram(p.prog);
          dyeProgSets[w] = null;
        }
        const eb = extraBakeFoldProgs[w];
        if (eb) { gl.deleteProgram(eb.prog); extraBakeFoldProgs[w] = null; }
        const ebd = extraBakeFoldDyeProgs[w];
        if (ebd) { gl.deleteProgram(ebd.prog); extraBakeFoldDyeProgs[w] = null; }
      }
      if (displayP) { gl.deleteProgram(displayP.prog); displayP = null; }
      if (sphereHold) { sphereHold.dispose(); sphereHold = null; }
      if (holdStaged) { cleanupStagedPrograms(gl, [holdStaged.st]); holdStaged = null; }
      if (tentPending) { cleanupStagedBatch(tentPending); tentPending = null; }
      if (tentPass1P) { gl.deleteProgram(tentPass1P.prog); tentPass1P = null; }
      if (tentPass2P) { gl.deleteProgram(tentPass2P.prog); tentPass2P = null; }
      for (const fbo of tentFboPool.values()) deleteFbo(gl, fbo);
      tentFboPool.clear();
      tentTmpFbo = null;
      if (peirceLut) { peirceLut.dispose(); peirceLut = null; }
    },
  };
  return api;
}
