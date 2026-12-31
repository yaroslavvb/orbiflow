// Dedicated S^2 cubemap Navier-Stokes fluid solver & renderer with WebGL2 MRT (6/3-face batches)
// and fused geodesic advection, seep, and symmetry sync passes.
//
// This file puts the engine together and gives its handle; its parts are the files fluid-sphere-*.js: the card's formats, the
// cubes, the programs, the folds by the sphere's group, the splats, a step, the hand of "Time + Color" and what its film run
// backwards takes of the cubes and gives them, the shutter's programs, and the picture.

import { readGlRenderer, classifyGpu } from './governor.js';
import { deviceView } from './device-profile.js';
import { base, pressureBase, caches, simFaceRes } from './plan-fluid-sphere.js';
import { sphereChartGeom } from './sphere-chart.js';
import { setPassStateGl } from './fluid-shaders-common.js';
import { MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_GROUP, SPHERE_CHART_PACE, sphereChartPace, SPHERE_FLUID_SHADERS, buildSphereMrtShader } from './fluid-sphere-shaders.js';
import { sphereFormats } from './fluid-sphere-formats.js';
import { createSphereTargets } from './fluid-sphere-targets.js';
import { createSpherePrograms } from './fluid-sphere-programs.js';
import { createSphereFolds } from './fluid-sphere-folds.js';
import { createSphereSplats } from './fluid-sphere-splats.js';
import { createSphereHand, handPrograms } from './fluid-sphere-hand.js';
import { createSphereFar } from './fluid-sphere-far.js';
import { createSphereTurn } from './fluid-sphere-turn.js';
import { createSphereStep } from './fluid-sphere-step.js';
import { createSphereTent, tentPrograms } from './fluid-sphere-tent.js';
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

/**
 * `piece`: the sphere it is made for, which an async engine makes its programs by (whether they are to have a hand's among them).
 * `morePrograms(piece, flowW, inkW)`: those of the pressure's far part and of the film run backwards that this sphere wants, for passes of so many faces (fluid-gl-compile.js).
 * `mayBegin(ahead)`: whether a program may be begun in this frame of a picture that runs (`ahead`, 1: a step asks, whose picture is still to come).
 */
export function createSphereFluidGL(gl, { isPhone = false, isTouch = false, gpuClass = undefined, highResTouch = undefined, emptyVao = null, perf = null, asyncCompile = false, piece = null, morePrograms = null, mayBegin = () => true, isAtViews = () => false, onReady = null } = {}) {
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
    inkPart: 1,                                          // what the ink has of its side on a softer picture (plan-late.js, SOFTER)
    velCube: null, pressureCube: null, divCube: null, curlCube: null, dyeCube: null, dyeTmpCube: null,
    wind: null,                                          // (what carried the ink in the last step, where time runs backwards: fluid-sphere-turn.js)
    groupSize: 1, idIdx: 0,                              // the sphere's group: how many, and which of them does nothing
    inkTurn: 0,                                          // (goes on by one wherever the ink, or the scratch cube of its step, is written)
    lastFbo: null, perfHooks: perf || null,              // the target last drawn into (null: the screen, or none), and the meter's counters
  };
  let pendingDomainArgs = null;

  const formats = sphereFormats(gl);
  const ownedVao = emptyVao || gl.createVertexArray();
  // (in the page the ball is shown when all it draws with has been drawn with once: the shutter of a turn too, the hand of a piece
  //  that opens with an offset, the far part of the Jets' pressure, and the film of one that opens with a time reversal)
  const handW = formats.mrtWidth(), itsHand = asyncCompile ? handPrograms(piece, formats.vecFmt, handW) : [];
  const itsMore = asyncCompile && morePrograms ? morePrograms(piece, handW, formats.dyeMrtWidth(handW)) : [];
  const programs = createSpherePrograms(gl, {
    formats, parallelExt, asyncCompile, vao: ownedVao, beside: asyncCompile ? [...tentPrograms(gl, formats.vecFmt), ...itsHand, ...itsMore] : [],
    onCompiled(made) {
      if (made) tent.give(made[0], made[1]);
      if (made && itsHand.length) hand.give(handW, made[2]);
      if (made) made.slice(2 + itsHand.length).forEach((p, i) => itsMore[i].take(p));
      if (made && pendingDomainArgs) {
        const { domain, opts } = pendingDomainArgs;
        pendingDomainArgs = null;
        api.setDomain(domain, opts);
      }
      if (typeof onReady === 'function') onReady();
    },
  });
  const setPassState = () => setPassStateGl(gl, ownedVao);
  const targets = createSphereTargets(gl, ball, formats);
  if (!asyncCompile) targets.ensureDye();       // (in the page they are made with the piece, as large as its first frame wants them)
  const folds = createSphereFolds(gl, ball, { most: caches(dev), formats, targets, programs, setPassState });
  const laySplats = createSphereSplats(gl, ball, { targets, folds, programs });
  let inStep = 0;                               // (1 while a step is taken: the hand asks for its program there, and at idle in a picture)
  const hand = createSphereHand(gl, ball, { parallelExt, asyncCompile, mayBegin: () => mayBegin(inStep), vao: ownedVao, targets, folds, fmt: formats.vecFmt });
  const stepper = createSphereStep(gl, ball, { dev, baseIters: PRESSURE_ITERS, formats, targets, programs, folds, laySplats, hand, setPassState });
  const far = createSphereFar(gl, ball, { formats, targets, setPassState });
  const tent = createSphereTent(gl, { dev, fmt: formats.vecFmt, parallelExt, linkMade: programs.linkMade });
  const picture = createSphereRender(gl, ball, { dev, baseDyeRes: BASE_DYE_RES, formats, targets, programs, tent, vao: ownedVao, setDyeRes, setPassState, asyncCompile });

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

  /**
   * The flow carried over from the cubes `was`, whose faces have another side; its pressure begins anew. (As on the plane, fluid-gl-grids.js,
   * setSimGrid. An assignment leaves a ball fewer symmetries that cost nothing, and 432, 222 and others a coarser flow with them. Until
   * Fri 25 Dec 2026 all was swept off there, the ink too, and the Jets went black at a press in "Time + Color".)
   */
  function carryFlow(was) {
    const { velCube, pressureCube } = ball, mrtW = formats.mrtWidth(), { advectVelP: p } = programs.sim(mrtW), { u } = p;
    targets.clearCubes([pressureCube.read, pressureCube.write]);
    // (its own step for no time at all)
    gl.useProgram(p.prog);
    gl.uniform1i(u.uVelocity, was.read.attach(0));
    gl.uniform1i(u.uWind, 0);
    folds.bindState(u, 1, 2, ball.simRes, false);
    gl.uniform1i(u.uFuseFold, 0);
    gl.uniform1f(u.uDt, 0);
    gl.uniform1f(u.uDissip, 1);
    targets.blitCube(velCube.write, p, mrtW);
    velCube.swap();
  }

  /** What lies on the double cube of ink `was` goes over to `now`, whose faces have another side: by the ink's own step, for no time at all. (`ball.dyeRes` is the side of the second.) */
  function moveInk(was, now) {
    const dyeMrtW = formats.dyeMrtWidth(formats.mrtWidth()), { advectDyeP } = programs.dye(dyeMrtW);
    stepper.bindAdvectDye(advectDyeP, was, 0.0, 1.0, 0, 0.0, 1.0, 0.0);
    targets.blitCube(now.write, advectDyeP, dyeMrtW);
    now.swap();
  }

  /** The ink given another side of a face, and carried over to it. */
  function setDyeRes(wantRes) {
    const was = ball.dyeCube;
    ball.inkTurn++;
    ball.dyeRes = wantRes;
    targets.ensureDye();
    folds.forgetDye();
    ball.lastFbo = null;
    const mrtW = formats.mrtWidth(), dyeMrtW = formats.dyeMrtWidth(mrtW);
    folds.bake(ball.domain, mrtW);
    if (dyeMrtW === 1 && mrtW > 1) folds.bake(ball.domain, 1);
    setPassState();
    moveInk(was, ball.dyeCube);
  }

  function clearAll() {
    ball.inkTurn++;
    targets.ensureSim();
    targets.ensureDye();
    const { velCube, dyeCube, dyeTmpCube, pressureCube, divCube, curlCube } = ball;
    targets.clearCubes([velCube.read, velCube.write, dyeCube.read, dyeCube.write, dyeTmpCube, pressureCube.read, pressureCube.write, divCube, curlCube]);
  }

  let tentWarmDone = false;
  /**
   * The idle step: the two passes of a turning globe's shutter; the tables of Peirce's square and Lee's triangle, where this card has made them on an earlier visit or
   * a hand is at the list of the views (isAtViews); then the ink's cubes that a step of the quality wants; and the hand's program, so that an offset put on a generator finds it made.
   */
  function warmIdleStep(budget = 1) {
    if (!tent.hasFailed() && !tentWarmDone) {
      tentWarmDone = tent.warm(budget);
      return tentWarmDone;
    }
    picture.prepareTables(isAtViews());
    return targets.dyeAhead(BASE_DYE_RES) && hand.warm(formats.mrtWidth());
  }

  const api = {
    get simFaceRes() { return ball.simRes; },
    get dyeFaceRes() { return ball.dyeRes; },
    get inkPart() { return ball.inkPart; },
    get dyeRes() { return 2 * ball.dyeRes; },
    pressureIters: PRESSURE_ITERS,
    format: formats.name,
    isFloat: formats.isFloat,
    hwMrtWidth: formats.hwMrtWidth,
    isReady: programs.isReady, isMaking: programs.isMaking,
    mrtWidth: () => formats.mrtWidth(),
    lastWrittenFbo: () => ball.lastFbo,
    velTex: () => { targets.ensureSim(); return (ball.wind || ball.velCube.read).tex; },
    dyeTex: () => (ball.dyeCube && ball.dyeCube.read ? ball.dyeCube.read.tex : null),
    peirceLutTex: () => { const lut = picture.sheetLut(); return lut ? lut.tex : null; },
    usePeirceLut: () => { const lut = picture.sheetLut(); return lut ? lut.useLut() : 0; },
    warmStep: (budget) => (programs.isReady() ? warmIdleStep(budget) : false),
    isTentReady: tent.isReady,
    setPerf(p) { ball.perfHooks = p || null; },

    /** `seen`: how the piece will be shown, { chart, wPx, hPx, tier }, where that is known. */
    setDomain(domain, { preserve = false, lowTier = false, seen = null } = {}) {
      if (!domain || domain.kind !== 'S') return;
      if (!programs.isReady()) {
        ball.domain = domain;
        pendingDomainArgs = { domain, opts: { preserve, lowTier, seen } };
        return;
      }
      ball.lowTier = !!lowTier;
      // High-order spherical orbifolds (|G| >= 24: *532, 532, *432, 432, *332, 3*2) get 160/96;
      // moderate spherical symmetry groups (|G| >= 4: 222, *222, 2*2, 332, 432) lift from 96/64 to 128/80
      // so spherical turbulence fidelity matches *432 and *237 while keeping bare sphere / lowTier at base res.
      const G = Array.isArray(domain.group) ? domain.group.length : 1;
      const wantSimRes = simFaceRes(dev, { lowTier, G, BASE_SIM_RES });
      const was = ball.velCube, otherFlow = setSimRes(wantSimRes) && !!was;
      ball.domain = domain;
      ball.wind = null;
      // (the ink's faces as the first frame will want them. Asked for there, the two tables were baked twice and the ink was carried
      //  over from one cube to another in the frame that shows the ball first)
      const wantDyeRes = seen && !preserve ? picture.wantDyeRes(sphereChartGeom(seen.chart, seen.wPx, seen.hPx), seen.wPx, seen.tier) : ball.dyeRes;
      if (wantDyeRes !== ball.dyeRes) { ball.dyeRes = wantDyeRes; folds.forgetDye(); }
      targets.ensureDye();
      const mrtW = formats.mrtWidth();
      folds.bake(domain, mrtW);
      setPassState();
      if (!preserve) clearAll();
      else if (otherFlow) carryFlow(was);
      if (preserve && ball.groupSize > 1) {
        const dyeMrtW = formats.dyeMrtWidth(mrtW), { dyeCube } = ball;
        if (dyeMrtW === 1 && mrtW > 1) folds.bake(domain, 1);
        folds.syncVel(mrtW);
        // (by the ink's own step, for no time at all. The program that does this alone is made when it is first asked for, and the first
        //  press in "Time + Color" would stand still for it)
        const { advectDyeP } = programs.dye(dyeMrtW);
        stepper.bindAdvectDye(advectDyeP, dyeCube, 0, 1, 1, 0, 1, 1, 0);
        targets.blitCube(dyeCube.write, advectDyeP, dyeMrtW, folds.dyeTable(dyeMrtW), 2);
        dyeCube.swap();
        ball.inkTurn++;
      }
      targets.leave(mrtW);
    },

    clear() {
      stepper.forgetHeld();
      clearAll();
    },

    /** "Time + Color": what the hand on the sphere's flow is doing (fn.fluid.hold). */
    holdStats: hand.stats,

    /** The far part of the pressure on the ball (fluid-gl-far.js). */
    far,
    /** Time that runs backwards, what of it touches the ball's own cubes (fluid-turn-gl.js). */
    film: createSphereTurn(gl, ball, { formats, targets, folds, setPassState, moveInk }),
    /** How many texels a side a face has for a picture in the chart `Gs`, of that width, at that level. */
    inkFor: (Gs, wPx, tier) => picture.wantDyeRes(Gs, wPx, tier),
    /** The ink given the side that a picture in the chart `Gs`, of that width, at that level and so much `softer` wants (plan-late.js, SOFTER): ahead of render(), for a film is laid over it before the scene is opened. */
    fitInk(Gs, wPx, tier, softer) {
      if (!programs.isReady() || !ball.domain) return;
      const res = picture.wantDyeRes(Gs, wPx, tier, softer);
      if (res !== ball.dyeRes) setDyeRes(res);
      ball.inkPart = softer.ink;
    },

    step(options) {
      inStep = 1;
      try { return stepper.step(options); } finally { inStep = 0; }
    },
    render: picture.render,
    lastBlurStats: picture.lastBlurStats,

    destroy() {
      programs.stop();
      pendingDomainArgs = null;
      far.letGo();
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
