// fluid-sphere-step.js — one step of the ball's fluid: how much of it this frame takes, then the passes of the flow (curl,
// eddies, pressure, its own carrying) and of the ink.

import { flag } from './flags.js';
import { withClass } from './device-profile.js';
import { stepCadence, stepIters, dyeAdvection, velSyncSkip } from './plan-fluid-sphere.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { SPHERE_CHART_PACE, sphereChartPace } from './fluid-sphere-shaders.js';

const PRESSURE_OMEGA = 0.85;
/** The flow is carried this many seconds in one step at the most, before the chart's pace. */
const STEP_MOST_S = 1 / 12;
/** No flow is faster, in radians a second (clampVel3GLSL); and so far about the place that it comes from the ink is read in the pass that carries it, for its sharp picture and its seep: radians, 6 texels of the smallest faces. */
const FLOW_MOST = 28, READ_ABOUT = 0.05;

/** `ball`: what the engine's parts share (fluid-sphere-gl.js); `baseIters`: the pressure's iterations at rest; `hand`: fluid-sphere-hand.js. */
export function createSphereStep(gl, ball, { dev, baseIters, formats, targets, programs, folds, laySplats, hand, setPassState }) {
  // (what the plan's levers of a step are handed, and what they answer: records kept here and filled
  //  before each call, so that a step allocates nothing for them; src/plan-fluid-sphere.js)
  const cadenceFacts = { surrogateOn: false, playOrPaint: false, motionAlpha: 0, tier: 0, zooming: false, swipeFast: false, inPairs: false };
  const cadenceOut = { mAlpha: 0, tierNow: 0, disableTier0Surrogate: false, surrogateActive: false, putsOff: false };
  const stepFacts = {
    pressureIters: undefined, PRESSURE_ITERS: baseIters, surrogateActive: false, tierNow: 0, playOrPaint: false,
    dyeAdvect: undefined, mAlpha: 0, SIM_RES: 0, DYE_RES: 0, surrogateOn: false, disableTier0Surrogate: false,
  };
  // The steps that are put off, every other one (stepCadence): its time and its splats go to the next.
  const held = { tick: 0, dt: 0, splats: [] };
  let simTime = 0;
  // What the caller asks of one step, and what its passes share: written anew at each.
  const ask = {
    dt: 0, stepClock: null, splats: null, velFade: 0, dyeFade: 0, curlStrength: 0, viscosity: 0, seepRate: 0, seepCap: 0, seepReach: 0,
    pressureIters: undefined, dyeAdvect: undefined, useFuse: undefined, motionAlpha: 0, tier: 0, swipeFast: false, inPairs: false,
    zooming: false, playing: false, painting: false, forceStep: false, holdClock: undefined, holdRate: undefined, chart: undefined, far: null, film: null, flowOnly: false,
    inkRests: false,                                                 // (the film is all that is seen of the ink: the ball's own is neither laid nor carried, fluid-gl-film.js)
  };
  const now = {
    mrtW: 1, dyeMrtW: 1, sim: null, dye: null,                       // the faces of a pass and the programs, of the flow and of the ink
    fuse: false, fuseFold: 0, semilag: false, skipSyncVel: false, calm: false,
    dt: 0, iters: 0, curl: 0, velDissip: 0, dyeDissip: 0,            // `dt`: how long the flow carries in one part of the step
    seep: 0, seepCap: 0, reachRad: 0, reachCos: 0, reachSin: 0,
    far: null,                                                       // what gives the far part of the pressure (fluid-gl-far.js), or null
    film: null,                                                      // time that runs backwards ("Time + Color", fluid-turn-gl.js), or null
  };

  /** How this step stands to a picture in motion (the plan's stepCadence); the step's own class where it names one, else the engine's. */
  function readCadence(devNow) {
    cadenceFacts.surrogateOn = flag('fluid.motionSurrogate') !== false;
    cadenceFacts.playOrPaint = !!(ask.playing || ask.painting);
    cadenceFacts.motionAlpha = ask.motionAlpha;
    cadenceFacts.tier = ask.tier;
    cadenceFacts.zooming = ask.zooming;
    cadenceFacts.swipeFast = ask.swipeFast;
    cadenceFacts.inPairs = ask.inPairs;
    return stepCadence(devNow, cadenceFacts, cadenceOut);
  }

  /** Put this step off, where the cadence says so: its time and its splats are kept for the next, for a film of the ball all of them. */
  function holdBack(dt, splats) {
    const most = ask.film ? Infinity : 32;
    held.dt = Math.min(1 / 20, held.dt + dt);
    if (splats && splats.length) {
      for (let i = 0; i < splats.length && held.splats.length < most; i++) held.splats.push(splats[i]);
    }
  }
  /** How long this step is, with what was put off before it: a twentieth of a second at most, and for a film as much as a step carries. */
  function takeTime(dt) {
    const all = held.dt > 0 ? Math.min(ask.film ? STEP_MOST_S : 1 / 20, dt + held.dt) : dt;
    held.dt = 0;
    return all;
  }
  /** The splats of this step with those that were put off. */
  function takeSplats(splats) {
    if (held.splats.length === 0) return splats;
    const all = splats && splats.length ? [...held.splats, ...splats] : held.splats.slice();
    held.splats.length = 0;
    return all;
  }

  /** The plan's levers of this step: the pressure's iterations, how the ink is carried, whether the flow's symmetry is left for now. */
  function readLevers(devNow) {
    stepFacts.pressureIters = ask.pressureIters;
    stepFacts.surrogateActive = cadenceOut.surrogateActive;
    stepFacts.tierNow = cadenceOut.tierNow;
    stepFacts.playOrPaint = cadenceFacts.playOrPaint;
    now.iters = stepIters(devNow, stepFacts);
    stepFacts.dyeAdvect = ask.dyeAdvect;
    stepFacts.mAlpha = cadenceOut.mAlpha;
    stepFacts.SIM_RES = ball.simRes;
    stepFacts.DYE_RES = ball.dyeRes / ball.inkPart;      // (as fine as the whole picture's: the way of the ink of 768 cells and more is the cheap one)
    stepFacts.surrogateOn = cadenceFacts.surrogateOn;
    stepFacts.disableTier0Surrogate = cadenceOut.disableTier0Surrogate;
    now.semilag = dyeAdvection(devNow, stepFacts) === 'semilag';
    now.skipSyncVel = velSyncSkip(devNow, stepFacts);   // (its three facts are filled above, for dyeAdvection)
  }

  /**
   * How far beside the piece the ink is read that this step lays, as the sine of it: the pass that carries the ink brings every place home first, and goes from there as far back as the flow came. So the spots are worked out in the piece and in a rim about it, and
   * not in all the copies, 24 of them on 432. 2, everywhere: where a place is not brought home there, where no such pass follows, and where a film blows a wind beside the flow, which nothing holds to that speed.
   */
  function readBeside() {
    const far = FLOW_MOST * now.dt + READ_ABOUT;
    return ask.flowOnly || ask.film || !now.fuse || ball.groupSize <= 1 || far >= Math.PI / 2 ? 2 : Math.sin(far);
  }

  /** What fades of the flow and of the ink in `s` seconds, and what seeps. */
  function readFades(s) {
    const { seepRate, seepCap } = ask;
    const vt = resolveViscosityTuning({ velFade: ask.velFade, curl: ask.curlStrength, viscosity: ask.viscosity, simRes: ball.simRes });
    now.curl = vt.curl;
    now.velDissip = Math.pow(vt.velFade, s * 60.0);
    now.dyeDissip = Math.pow(ask.dyeFade, s * 60.0);
    now.seep = seepRate > 0 && seepCap > 0 ? 1.0 - Math.pow(1.0 - seepRate, s * 60.0) : 0.0;
    now.seepCap = seepCap;
    now.reachRad = ask.seepReach * (Math.PI / 512.0);
    now.reachCos = Math.cos(now.reachRad);
    now.reachSin = Math.sin(now.reachRad);
  }

  /** A pass over the flow's own cube, by the program in use. */
  function passVel(p) {
    targets.blitCube(ball.velCube.write, p, now.mrtW);
    ball.velCube.swap();
  }

  /** Curl on S^2, then vorticity confinement + shear-triggered spherical curl-noise turbulence. */
  function stirFlow() {
    const { curlP, vorticityP } = now.sim, { velCube, curlCube } = ball;
    gl.useProgram(curlP.prog);
    gl.uniform1i(curlP.u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(curlP.u.uRes, ball.simRes);
    targets.blitCube(curlCube, curlP, now.mrtW);

    simTime += now.dt;
    const u = vorticityP.u;
    gl.useProgram(vorticityP.prog);
    gl.uniform1i(u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(u.uCurl, curlCube.attach(1));
    gl.uniform1i(u.uRes, ball.simRes);
    gl.uniform1f(u.uCurlStrength, now.curl);
    gl.uniform1f(u.uDt, now.dt);
    if (u.uTime != null) gl.uniform1f(u.uTime, simTime);
    // (under an assignment that costs something, and while a film is kept, the eddies of noise are left out: they have neither its period nor its symmetry)
    if (u.uCalm != null) gl.uniform1f(u.uCalm, now.calm ? 1 : 0);
    passVel(vorticityP);
  }

  /** Covariant divergence, the full-sphere damped Jacobi pressure solve (warm-start 0.8 on iter 0, NO domain-copy freeze), and its gradient taken off the flow. */
  function projectFlow() {
    const { divP, pressureP, gradSubP } = now.sim, { velCube, divCube, pressureCube } = ball;
    gl.useProgram(divP.prog);
    gl.uniform1i(divP.u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(divP.u.uRes, ball.simRes);
    targets.blitCube(divCube, divP, now.mrtW);

    gl.useProgram(pressureP.prog);
    gl.uniform1i(pressureP.u.uDivergence, divCube.attach(1));
    gl.uniform1i(pressureP.u.uRes, ball.simRes);
    gl.uniform1f(pressureP.u.uOmega, PRESSURE_OMEGA);
    for (let i = 0; i < now.iters; i++) {
      gl.uniform1f(pressureP.u.uScale, i === 0 ? 0.8 : 1.0);
      gl.uniform1i(pressureP.u.uPressure, pressureCube.read.attach(0));
      targets.blitCube(pressureCube.write, pressureP, now.mrtW);
      pressureCube.swap();
    }

    const far = now.far?.() || null;
    if (far) setPassState();
    gl.useProgram(gradSubP.prog);
    gl.uniform1i(gradSubP.u.uPressure, pressureCube.read.attach(0));
    gl.uniform1i(gradSubP.u.uVelocity, velCube.read.attach(1));
    gl.uniform1i(gradSubP.u.uFar, far ? far.cube.attach(2) : 0);
    gl.uniform1f(gradSubP.u.uFarGain, far ? far.gain : 0);
    gl.uniform1i(gradSubP.u.uRes, ball.simRes);
    passVel(gradSubP);
    ball.wind = now.film?.wind(true, !!far) || null;
    if (now.film) setPassState();
  }

  /** Velocity RK2 geodesic advection + exact parallel transport, and the piece's symmetry again (skipped during high-velocity spin motion surrogate; restored cleanly at rest). */
  function carryFlow() {
    const { advectVelP } = now.sim;
    gl.useProgram(advectVelP.prog);
    gl.uniform1i(advectVelP.u.uVelocity, ball.velCube.read.attach(0));
    gl.uniform1i(advectVelP.u.uWind, ball.wind ? ball.wind.attach(3) : 0);
    folds.bindState(advectVelP.u, 1, 2, ball.simRes, false);
    gl.uniform1i(advectVelP.u.uFuseFold, 0);
    gl.uniform1f(advectVelP.u.uDt, now.dt);
    gl.uniform1f(advectVelP.u.uDissip, now.velDissip);
    passVel(advectVelP);
    if (!now.skipSyncVel) folds.syncVel(now.mrtW);
  }

  /** Dye RK2 advection (+ fused syncDye when fluid.fusePasses is on): the whole of it, or the predictor that MacCormack corrects. */
  function carryInk() {
    const { dyeCube, dyeTmpCube } = ball, w = now.dyeMrtW, { advectDyeP } = now.dye;
    const table = now.fuseFold ? folds.dyeTable(w) : null;
    bindAdvectDye(advectDyeP, dyeCube, now.dt, now.semilag ? now.dyeDissip : 1.0, now.fuseFold, now.semilag && now.fuse ? now.seep : 0.0, now.seepCap, now.reachCos, now.reachSin);
    if (now.semilag) {
      targets.blitCube(dyeCube.write, advectDyeP, w, table, 2);
      dyeCube.swap();
    } else {
      if (ball.groupSize > 1 && !now.fuse) {
        targets.blitCube(dyeCube.write, advectDyeP, w);
        folds.syncDye(dyeCube.write, dyeTmpCube, w);
      } else {
        // Fused (or |G| == 1): advected predictor is already symmetric -> write directly to dyeTmpCube!
        targets.blitCube(dyeTmpCube, advectDyeP, w, table, 2);
      }
      correctInk(table);
    }
    if (!now.fuse) finishInk();
  }

  /** MacCormack dye correction (+ fused geodesic seep + fused dye splat + fused symmetry sync). */
  function correctInk(table) {
    const { dyeCube, dyeTmpCube } = ball, p = now.dye.macCormackDye.get(), u = p.u;
    gl.useProgram(p.prog);
    gl.uniform1i(u.uVelocity, (ball.wind || ball.velCube.read).attach(0));
    gl.uniform1i(u.uDye, dyeCube.read.attach(1));
    gl.uniform1i(u.uDyeHat, dyeTmpCube.attach(2));
    folds.bindState(u, 3, 4, ball.dyeRes, !!now.fuseFold);
    gl.uniform1i(u.uFuseFold, now.fuseFold);
    gl.uniform1f(u.uDt, now.dt);
    gl.uniform1f(u.uDissip, now.dyeDissip);
    gl.uniform1f(u.uSeepRate, now.fuse ? now.seep : 0.0);
    gl.uniform1f(u.uSeepCap, now.seepCap);
    gl.uniform2f(u.uReachCS, now.reachCos, now.reachSin);
    targets.blitCube(dyeCube.write, p, now.dyeMrtW, table, 3);
    dyeCube.swap();
  }

  /**
   * What a hand draws while there is a film of the ink lies on a cube of its own as well, until the film has it (fluid-turn-gl.js, strokesOf; on the plane fluid-gl-step.js, onStrokes): `work`, which goes by ball.dyeCube, done on that one too.
   * `begins`: a hand draws in this step.
   */
  function onStrokes(begins, work) {
    const apart = now.film?.strokes(begins), all = ball.dyeCube;
    if (!apart) return;
    ball.dyeCube = apart;
    setPassState();
    try { work(); } finally { ball.dyeCube = all; }
  }
  function carryInks() { if (!ask.inkRests) carryInk(); if (!now.film?.stands?.()) onStrokes(false, carryInk); }

  /** The seep and the symmetry of the ink in passes of their own, where they are not fused into the others (fluid.fusePasses off). */
  function finishInk() {
    const { dyeCube } = ball, w = now.dyeMrtW;
    if (now.seep > 0) {
      const p = now.dye.seepDye.get(), u = p.u;
      gl.useProgram(p.prog);
      gl.uniform1i(u.uDye, dyeCube.read.attach(0));
      folds.bindState(u, 1, 2, ball.dyeRes, false);
      gl.uniform1i(u.uFuseFold, 0);
      gl.uniform1f(u.uRate, now.seep);
      gl.uniform1f(u.uCap, now.seepCap);
      gl.uniform1f(u.uReachRad, now.reachRad);
      targets.blitCube(dyeCube.write, p, w);
      dyeCube.swap();
    }
    if (ball.groupSize > 1) {
      folds.syncDye(dyeCube.read, dyeCube.write, w);
      dyeCube.swap();
    }
  }

  function bindAdvectDye(p, srcDyeCube, dtArg, dissipArg, fuseArg, seepArg, seepCapArg, rCos, rSin) {
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uVelocity, (ball.wind || ball.velCube.read).attach(0));
    gl.uniform1i(p.u.uDye, srcDyeCube.read.attach(1));
    folds.bindState(p.u, 2, 3, ball.dyeRes, !!fuseArg);
    gl.uniform1i(p.u.uFuseFold, fuseArg);
    // (MacCormack takes the way there and back for what the reading loses: read sharper on the way there than on the way back, it gives the ink more than it
    //  had, and old plumes get teeth like a comb's. Where swirl is added the eddies hide them, and that look is left as it is, on the small faces of a phone too)
    gl.uniform1i(p.u.uSharp, now.semilag || (now.curl > 0 && !now.film && ball.dyeRes > 256) ? 1 : 0);
    gl.uniform1f(p.u.uDt, dtArg);
    gl.uniform1f(p.u.uDissip, dissipArg);
    gl.uniform1f(p.u.uSeepRate, seepArg);
    gl.uniform1f(p.u.uSeepCap, seepArg > 0 ? seepCapArg : 0.0);
    gl.uniform2f(p.u.uReachCS, rCos, rSin);
  }

  function step(options = {}) {
    if (!programs.isReady() || !ball.domain) return false;
    ({
      dt: ask.dt = 1 / 60, stepClock: ask.stepClock = null, splats: ask.splats = null, velFade: ask.velFade = 0.985, dyeFade: ask.dyeFade = 0.9975,
      curlStrength: ask.curlStrength = 28.0, viscosity: ask.viscosity = 0.5, seepRate: ask.seepRate = 0, seepCap: ask.seepCap = 0.7,
      seepReach: ask.seepReach = 2, pressureIters: ask.pressureIters, dyeAdvect: ask.dyeAdvect, useFuse: ask.useFuse, motionAlpha: ask.motionAlpha = 0, inPairs: ask.inPairs = false,
      tier: ask.tier = 0, swipeFast: ask.swipeFast = false, zooming: ask.zooming = false, playing: ask.playing = false,
      painting: ask.painting = false, forceStep: ask.forceStep = false, holdClock: ask.holdClock, holdRate: ask.holdRate, chart: ask.chart, far: ask.far = null, film: ask.film = null,
      flowOnly: ask.flowOnly = false, inkRests: ask.inkRests = false,
    } = options);
    const { dt, stepClock, splats, chart } = ask;
    if (chart && SPHERE_CHART_PACE[chart]) ball.chart = chart;
    targets.ensureSim();
    const devNow = withClass(dev, options.gpuClass);
    const { putsOff } = readCadence(devNow);
    if (putsOff && !ask.forceStep && (held.tick++ & 1) === 1) {
      holdBack(dt, splats);
      return true;
    }
    if (!putsOff) held.tick = 0;
    const effDt = takeTime(dt), effSplats = takeSplats(splats);

    const mrtW = now.mrtW = formats.mrtWidth(), dyeMrtW = now.dyeMrtW = formats.dyeMrtWidth(mrtW);
    now.fuse = ask.useFuse !== undefined ? !!ask.useFuse : flag('fluid.fusePasses') !== false;
    readLevers(devNow);
    // If fluid.sphereMrt / sphereDyeMrt was toggled live, ensure the matching fold LUT format is baked.
    if (ball.groupSize > 1) {
      folds.bake(ball.domain, mrtW);
      if (dyeMrtW === 1 && mrtW > 1) folds.bake(ball.domain, 1);
    }

    const pace = sphereChartPace(ball.chart);
    // (held to a twelfth of a second before the pace, and then taken in parts where the pace makes it longer and the ink is carried in one
    //  pass, so that a coarse stereo or peirce stays matched)
    const advDt = Math.min(STEP_MOST_S, effDt) * pace, nSub = now.semilag && advDt > 1 / 12 + 1e-6 ? Math.ceil(advDt * 12) : 1;
    now.dt = advDt / nSub;
    now.sim = programs.sim(mrtW);
    now.dye = programs.dye(dyeMrtW);
    const { film } = ask;
    now.far = ask.far;
    now.film = film;
    setPassState();
    if (effSplats && effSplats.length > 0) laySplats(effSplats, mrtW, dyeMrtW, pace, ask.flowOnly, advDt, readBeside(), ask.inkRests);
    if (film && effSplats?.some((pkt) => pkt?.isBrush)) onStrokes(true, () => laySplats.strokes(effSplats, dyeMrtW));
    // (what "Time + Color" asks of the flow, before the pressure: the hand's pull. Under it, and where time runs backwards, the eddies of noise
    //  are left out: stirFlow)
    now.calm = hand.pull(effDt, mrtW, ask.holdClock, ask.holdRate) || !!film;
    readFades(effDt / nSub);
    now.fuseFold = ball.groupSize > 1 && now.fuse ? 1 : 0;

    ball.inkTurn++;
    for (let sub = 0; sub < nSub; sub++) {
      if (now.curl > 0) stirFlow();
      projectFlow();
      carryFlow();
      if (!ask.flowOnly) carryInks();
    }
    film?.keep(!ask.flowOnly);

    // A cadence hold above also returns true. Count only the pass
    // that used effDt, including its capped catch-up on resumption.
    if (stepClock && effDt > 0) {
      stepClock.ms += effDt * 1000;
      stepClock.steps++;
    }
    targets.leave(mrtW);
    return true;
  }

  return {
    step, bindAdvectDye,
    /** Nothing is put off any more (the fluid was made empty). */
    forgetHeld() { held.tick = 0; held.dt = 0; held.splats.length = 0; },
  };
}
