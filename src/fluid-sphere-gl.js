// Dedicated S^2 cubemap Navier-Stokes fluid solver & renderer with WebGL2 MRT (6/3-face batches)
// and fused geodesic advection, seep, and symmetry sync passes.
//
// This file puts the engine together and gives its handle; its parts are the files fluid-sphere-*.js: the card's formats, the
// cubes, the programs, the folds by the sphere's group, the splats, a step, the hand of "Time + Color", the shutter's
// programs, and the picture.

import { readGlRenderer, classifyGpu } from './governor.js';
import { deviceView } from './device-profile.js';
import { base, pressureBase, caches, simFaceRes } from './plan-fluid-sphere.js';
import { setPassStateGl } from './fluid-shaders-common.js';
import { MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_GROUP, SPHERE_CHART_PACE, sphereChartPace, SPHERE_FLUID_SHADERS, buildSphereMrtShader } from './fluid-sphere-shaders.js';
import { sphereFormats } from './fluid-sphere-formats.js';
import { createSphereTargets } from './fluid-sphere-targets.js';
import { createSpherePrograms } from './fluid-sphere-programs.js';
import { createSphereFolds } from './fluid-sphere-folds.js';
import { createSphereSplats } from './fluid-sphere-splats.js';
import { createSphereHand } from './fluid-sphere-hand.js';
import { createSphereStep } from './fluid-sphere-step.js';
import { createSphereTent } from './fluid-sphere-tent.js';
import { createSphereRender, softSphereTentPlan, globeSheetRadius, SPHERE_FLUID_MAX_TAPS } from './fluid-sphere-render.js';
import './fluid-flags.js';   // last of the modules: the page's flags keep their order (src/fluid-flags.js says why)

export {
  MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_GROUP,
  SPHERE_CHART_PACE, sphereChartPace,
  SPHERE_FLUID_SHADERS, buildSphereMrtShader,
  SPHERE_FLUID_MAX_TAPS, softSphereTentPlan, globeSheetRadius,
};

// (the sides of a face before a surface asks for more: the plan's, src/plan-fluid-sphere.js, given out here still)
export { SPHERE_SIM_RES_DESKTOP, SPHERE_SIM_RES_PHONE, SPHERE_DYE_RES_DESKTOP, SPHERE_DYE_RES_PHONE } from './plan-fluid-sphere.js';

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

export function createSphereFluidGL(gl, { isPhone = false, isTouch = false, gpuClass = undefined, highResTouch = undefined, emptyVao = null, perf = null, asyncCompile = false, onReady = null } = {}) {
  // (the view of the two flags as they were given, before a class is held: the plan's levers are handed it until then)
  const devHead = deviceView({ isPhone, isTouch });
  const { BASE_SIM_RES, SIM_RES, BASE_DYE_RES } = base(devHead, {}, {});
  const maxTextureSize = typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined
    ? (Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0)
    : 0;
  const glGpuClass = gpuClass || classifyGpu(readGlRenderer(gl), { isPhone, isTouch: isTouch || isPhone, maxTextureSize }).gpuClass;
  // (from here on, the two flags under the class the engine goes by: the view the plan's levers are handed)
  const dev = deviceView(devHead, glGpuClass);
  const ext = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const parallelExt = ext && typeof ext.COMPLETION_STATUS_KHR === 'number' ? ext : null;
  const isHighResTouch = highResTouch !== undefined
    ? !!highResTouch
    : !!(isTouch && !isPhone && (
      typeof window === 'undefined'
      || ((window.innerWidth || 1024) * (window.innerHeight || 1024) * Math.min(2, window.devicePixelRatio || 1) ** 2 > 2e6)
    ));
  const PRESSURE_ITERS = pressureBase(dev, { isHighResTouch });

  // What the engine's parts share: one record, made once.
  const ball = {
    domain: null, lowTier: false, chart: 'globe',        // the sphere that is on, whether at the low quality, and the chart it was last shown in
    simRes: SIM_RES, dyeRes: BASE_DYE_RES,               // the side of a face, of the flow and of the ink
    velCube: null, pressureCube: null, divCube: null, curlCube: null, dyeCube: null, dyeTmpCube: null,
    groupSize: 1, idIdx: 0,                              // the sphere's group: how many, and which of them does nothing
    lastFbo: null, perfHooks: perf || null,              // the target last drawn into (null: the screen, or none), and the meter's counters
  };
  let pendingDomainArgs = null;

  const formats = sphereFormats(gl);
  const programs = createSpherePrograms(gl, {
    formats, parallelExt, asyncCompile,
    onCompiled() {
      if (pendingDomainArgs) {
        const { domain, opts } = pendingDomainArgs;
        pendingDomainArgs = null;
        api.setDomain(domain, opts);
      }
      if (typeof onReady === 'function') onReady();
    },
  });
  const ownedVao = emptyVao || gl.createVertexArray();
  const setPassState = () => setPassStateGl(gl, ownedVao);
  const targets = createSphereTargets(gl, ball, formats);
  targets.ensureDye();
  const folds = createSphereFolds(gl, ball, { most: caches(dev), formats, targets, programs, setPassState });
  const laySplats = createSphereSplats(gl, ball, { targets, folds, programs });
  const hand = createSphereHand(gl, ball, { parallelExt, targets, folds, fmt: formats.vecFmt });
  const stepper = createSphereStep(gl, ball, { dev, baseIters: PRESSURE_ITERS, formats, targets, programs, folds, laySplats, hand, setPassState });
  const tent = createSphereTent(gl, { dev, fmt: formats.vecFmt, parallelExt, linkMade: programs.linkMade });
  const picture = createSphereRender(gl, ball, { dev, baseDyeRes: BASE_DYE_RES, formats, targets, programs, tent, vao: ownedVao, setDyeRes, setPassState });

  function setSimRes(wantRes) {
    const changed = wantRes !== ball.simRes;
    ball.simRes = wantRes;
    targets.ensureSim();
    if (changed) {
      folds.forgetSim();
      ball.lastFbo = null;
    }
    return changed;
  }

  /** The ink given another side of a face, and carried over to it. */
  function setDyeRes(wantRes) {
    const was = ball.dyeCube;
    ball.dyeRes = wantRes;
    targets.ensureDye();
    folds.forgetDye();
    ball.lastFbo = null;
    const mrtW = formats.mrtWidth(), dyeMrtW = formats.dyeMrtWidth(mrtW);
    folds.bake(ball.domain, mrtW);
    if (dyeMrtW === 1 && mrtW > 1) folds.bake(ball.domain, 1);
    setPassState();
    const { advectDyeP } = programs.dye(dyeMrtW);
    stepper.bindAdvectDye(advectDyeP, was, 0.0, 1.0, 0, 0.0, 1.0, 0.0);
    targets.blitCube(ball.dyeCube.write, advectDyeP, dyeMrtW);
    ball.dyeCube.swap();
  }

  function clearAll() {
    targets.ensureSim();
    const { velCube, dyeCube, dyeTmpCube, pressureCube, divCube, curlCube } = ball;
    targets.clearCubes([velCube.read, velCube.write, dyeCube.read, dyeCube.write, dyeTmpCube, pressureCube.read, pressureCube.write, divCube, curlCube]);
  }

  let tentWarmDone = false;
  /** The idle step: the two passes of a turning globe's shutter, and then the hand's program, so that an offset put on a generator finds it made. */
  function warmIdleStep(budget = 1) {
    if (!tent.hasFailed() && !tentWarmDone) {
      tentWarmDone = tent.warm(budget);
      return tentWarmDone;
    }
    return hand.warm(formats.mrtWidth());
  }

  const api = {
    get simFaceRes() { return ball.simRes; },
    get dyeFaceRes() { return ball.dyeRes; },
    get dyeRes() { return 2 * ball.dyeRes; },
    pressureIters: PRESSURE_ITERS,
    format: formats.name,
    isFloat: formats.isFloat,
    hwMrtWidth: formats.hwMrtWidth,
    isReady: programs.isReady,
    mrtWidth: () => formats.mrtWidth(),
    lastWrittenFbo: () => ball.lastFbo,
    velTex: () => { targets.ensureSim(); return ball.velCube.read.tex; },
    dyeTex: () => (ball.dyeCube && ball.dyeCube.read ? ball.dyeCube.read.tex : null),
    peirceLutTex: () => { const lut = picture.peirceLut(); return lut ? lut.tex : null; },
    usePeirceLut: () => { const lut = picture.peirceLut(); return lut ? lut.useLut() : 0; },
    warmStep: (budget) => (programs.isReady() ? warmIdleStep(budget) : false),
    isTentReady: tent.isReady,
    setPerf(p) { ball.perfHooks = p || null; },

    setDomain(domain, { preserve = false, lowTier = false } = {}) {
      if (!domain || domain.kind !== 'S') return;
      if (!programs.isReady()) {
        ball.domain = domain;
        pendingDomainArgs = { domain, opts: { preserve, lowTier } };
        return;
      }
      ball.lowTier = !!lowTier;
      // High-order spherical orbifolds (|G| >= 24: *532, 532, *432, 432, *332, 3*2) get 160/96;
      // moderate spherical symmetry groups (|G| >= 4: 222, *222, 2*2, 332, 432) lift from 96/64 to 128/80
      // so spherical turbulence fidelity matches *432 and *237 while keeping bare sphere / lowTier at base res.
      const G = Array.isArray(domain.group) ? domain.group.length : 1;
      const wantSimRes = simFaceRes(dev, { lowTier, G, BASE_SIM_RES });
      const firstSimInit = !ball.velCube;
      if (setSimRes(wantSimRes) && !firstSimInit) preserve = false;
      ball.domain = domain;
      const mrtW = formats.mrtWidth();
      folds.bake(domain, mrtW);
      setPassState();
      if (!preserve) clearAll();
      else if (ball.groupSize > 1) {
        const dyeMrtW = formats.dyeMrtWidth(mrtW), { dyeCube } = ball;
        if (dyeMrtW === 1 && mrtW > 1) folds.bake(domain, 1);
        folds.syncVel(mrtW);
        folds.syncDye(dyeCube.read, dyeCube.write, dyeMrtW);
        dyeCube.swap();
      }
      targets.leave(mrtW);
    },

    clear() {
      stepper.forgetHeld();
      clearAll();
    },

    /** "Time + Color": what the hand on the sphere's flow is doing (fn.fluid.hold). */
    holdStats: hand.stats,

    step: stepper.step,
    render: picture.render,
    lastBlurStats: picture.lastBlurStats,

    destroy() {
      programs.stop();
      pendingDomainArgs = null;
      targets.destroy();
      folds.destroy();
      programs.destroy();
      tent.deletePrograms();
      hand.destroy();
      tent.destroy();
      picture.destroy();
    },
  };
  return api;
}
