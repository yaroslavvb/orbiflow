// fluid-step.js — one step of the fluid's engine as the loop asks for it: what streams in first (fluid-feed.js), then the
// engine with its two clocks; the steps that make a stopped print's first picture; and those of a time reversal's solve
// (fluid-turn-solve.js), several to a frame.

import { readRealNow } from './perf.js';
import { TURN_SOLVE } from './tc-turn.js';

const SEED_STEPS = 72, SEED_RATE = 60, SEED_MAX_STEPS_PER_FRAME = 2, SEED_BUDGET_MS = 3.0;
/** The steps in which the ink of a running print has gone: six seconds, which is the period of "Time + Color" too (tc-store.js, TC_PERIOD). */
const GROW_STEPS = 360;

/**
 * The stepping of one loop. `loop` is the loop's record (fluid-loop-state.js), `ask` its questions, `ensureFluidDomain` the
 * piece of surface made for the picture as it stands (fluid-loop-domain.js), `sideAt` the side of the film a point is on
 * (fluid-told.js).
 */
export function createFluidStep({ loop, ask, settings, solve, feed, fluidGL, reqFrame, isPrintPaused, ensureFluidDomain, sideAt }) {
  const { isJetsOn, standsIn, isClocksOverlay, engineLive, turnWanted } = ask;

  // One mutable reading per renderer. A displayed frame can have no
  // advection at all, or only its zoom patch can have advanced.
  const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
  let renderedClock = null;

  const seedStepOpts = {
    stepClock: null, movingTouch: false, playing: false, painting: false,
    motionAlpha: 0, swipeFast: false, zooming: false, sliderActive: false,
    px60: 0, tier: 0, forceStep: false, dyeOnly: false, seeding: true, flowOnly: false,
    inPairs: true,                              // (several go to one picture, where nobody sees that a weak card takes them by twos: stepCadence, plan-fluid-sphere.js)
  };
  function seedOptsOf(stepOpts) {
    seedStepOpts.tier = stepOpts && Number.isFinite(stepOpts.tier) ? stepOpts.tier : 0;
    seedStepOpts.dyeOnly = !!(stepOpts && stepOpts.dyeOnly);
    return seedStepOpts;
  }
  // (a step of a time reversal's solve, several to a picture too: its options, by whether the ink stands still in it)
  const ofSolve = (opts) => { opts.flowOnly = solve.flowOnly(); opts.inPairs = true; return opts; };

  // The engine's step, told of the jets' clock first, on which "Time + Color" counts its period, and of the film's.
  function stepEngine(dt, opts) {
    fluidGL.setHoldClock(loop.jetClock);
    solve.drive();
    return fluidGL.step(dt, opts);
  }

  // The first picture of a stopped print, or of one made anew while it is stopped: grown from an empty field, within a share
  // of each frame (or at once for a shot). Where time turns round the solve follows, once the film can begin: its flow is found while the ink
  // stands still, and from an empty field that was a black picture for two thirds of the bar. (A picture made anew while the print is
  // stopped is the one of the moment it stopped at, so the clock goes back by as many steps as are to come.)
  const goBack = (steps) => { loop.jetClock = Math.max(0, loop.jetClock - steps / SEED_RATE); };
  function beginStopped() {
    loop.needsSeed = false;
    goBack(SEED_STEPS - loop.seedRemaining);   // (for the steps that were still to come the clock has gone back already: under a slider one follows another)
    loop.seedRemaining = SEED_STEPS;
    solve.follow();
  }
  /**
   * What was set shows in the ink that comes from now on, and a stopped print gets none. So it grows on until the ink of before has gone, and ends at the moment at which it stood. Under "Time + Color" all of the jets come round in that time, and it
   * just goes on: with a clock that goes back a film would begin anew (fluid-turn-gl.js, setClock). Otherwise each jet has a round of its own, and the clock goes back first.
   * Where time turns round it takes two of those rounds, as the ink of a solve does (TURN_SOLVE.ink): half of what is on show is the film's ink of up to a round ago, and that has the size that was set then. After one the pictures of ∗442, 22∗ and 432 were 4.3
   * to 5.7 levels of 255 off what they come to, with grey remains of the wide streams beside the thin ones, and after two under 1 (Wed 30 Dec 2026).
   */
  function growOn() {
    if (!isPrintPaused() || !isJetsOn() || loop.needsSeed || solve.isDue()) return;   // (a first picture that is to come, or a solve, lays all of its ink anew)
    const { period = 0, turn } = loop.fluidDomain?.tc || {}, least = (turn ? TURN_SOLVE.ink : 1) * GROW_STEPS;
    if (period <= 0) { goBack(GROW_STEPS - loop.seedRemaining); loop.seedRemaining = GROW_STEPS; }
    else while (loop.seedRemaining < least) loop.seedRemaining += Math.round(SEED_RATE * period);   // (whole rounds: under a slider one change follows another)
  }
  function growStopped(solving, solveSteps, stepOpts) {
    const syncSeed = !!(stepOpts && stepOpts.syncSeed);
    const seedDt = 1 / SEED_RATE;
    const t0 = syncSeed ? 0 : readRealNow();
    const opts = seedOptsOf(stepOpts);
    let ran = 0;
    while (solving ? solve.left() > 0 : loop.seedRemaining > 0) {
      if (solving && solve.isWalking()) solve.walk(); else {
        const n = solving ? solve.stepOf() : 1;
        feed.run(n * seedDt);
        if (!stepEngine(n * seedDt, ofSolve(opts))) renderedClock = null;
        settings.checkFeedback();
        if (solving) solve.took(n); else loop.seedRemaining--;
      }
      ran++;
      if (!syncSeed && (solving ? ran >= solveSteps : (ran >= SEED_MAX_STEPS_PER_FRAME || (readRealNow() - t0) >= SEED_BUDGET_MS))) break;
    }
    if (solving) solve.told();
    if (loop.seedRemaining === 0 && solve.left() <= 0) loop.brushPending = false;
  }

  // The solve while the print runs: this frame's own step, and the rest of the frame's share after it. What the
  // frame then shows is several steps on from the last, which is no reading of the fluid's pace.
  function solveOn(solveSteps, stepOpts) {
    const opts = seedOptsOf(stepOpts);
    solve.took();
    for (let ran = 1; ran < solveSteps && solve.left() > 0; ran++) {
      const n = solve.stepOf();
      feed.run(n / SEED_RATE);
      stepEngine(n / SEED_RATE, ofSolve(opts));
      settings.checkFeedback();
      solve.took(n);
    }
    renderedClock = null;
    solve.told();
  }

  /** A frame of its last part: walks over the film, while the clock stands. What a hand draws meanwhile waits for the next step. */
  function walkOn(n) {
    for (; n > 0 && solve.isWalking(); n--) solve.walk();
    renderedClock = null;
    solve.told();
  }

  /** The step of one frame, `dt` seconds on. */
  function run(dt, stepOpts) {
    if (fluidGL.isShadersReady && !fluidGL.isShadersReady()) return;
    // A paused print can still be dragged, zoomed, redrawn or captured.
    // Seed an empty field progressively within the frame budget (or synchronously
    // on shot capture). A new brush stroke can lay down ink, but neither it
    // nor a redraw starts the jets' clock or the echo cycle.
    const paused = isPrintPaused(), atOnce = !!(stepOpts && stepOpts.syncSeed);
    if (!paused && loop.seedRemaining > 0) loop.seedRemaining = 0;
    if (paused && loop.needsSeed && isJetsOn()) beginStopped();
    // (a picture that is grown to stand has the far part of the pressure from its first step on, and waits some frames for the programs where they are not made yet.
    //  One that runs begins without it, and it comes in by degrees; so does the picture of a shot, which nobody can wait for)
    if (paused && !atOnce && loop.seedRemaining > 0 && isJetsOn() && fluidGL.isFarAwaited?.()) return;
    // (with a known film the picture need not be grown first)
    if (paused && loop.seedRemaining > 0 && solve.hasFilm() && solve.canBegin(atOnce)) { goBack(-loop.seedRemaining); loop.seedRemaining = 0; }
    if (paused && loop.seedRemaining <= 0 && solve.canBegin(atOnce)) goBack(solve.begin());
    const solving = solve.left() > 0 && isJetsOn();
    if (solving) solve.takeFilm();
    // (a shot waits for all of the solve's steps)
    const solveSteps = solving ? solve.frameSteps() : 0;
    if (paused && (loop.seedRemaining > 0 || solving) && isJetsOn()) {
      growStopped(solving, solveSteps, stepOpts);
      if (atOnce && solve.canBegin(true)) { goBack(solve.begin()); solve.takeFilm(); growStopped(true, 0, stepOpts); }
      return;
    }
    if (solving && solve.isWalking()) { walkOn(solveSteps); return; }
    if (paused && !loop.needsSeed && !loop.brushPending) return;
    if (!paused || loop.needsSeed) feed.run(dt);
    else if (isClocksOverlay() && loop.fluidDomain && loop.fluidDomain.tc) feed.echoes(0);
    if (!stepEngine(dt, solving && stepOpts ? ofSolve(stepOpts) : stepOpts)) renderedClock = null;
    settings.checkFeedback();
    loop.needsSeed = loop.brushPending = false;
    if (solving && !paused) solveOn(solveSteps, stepOpts);
  }

  // ---- for the checks and the console

  /** `n` steps at once, of `dt` seconds. Gives how many were taken. */
  function jetsStep(n = 60, dt = 1 / 60) {
    ensureFluidDomain(true, null, { force: true });
    let k = 0;
    for (; k < n && isJetsOn() && engineLive(); k++) {
      feed.run(dt);
      if (standsIn()) fluidGL.setHoldClock(loop.jetClock);
      else stepEngine(dt);
    }
    loop.fluidNeedsRender = true;
    reqFrame('jets-step');
    return k;
  }

  /**
   * "Time + Color" with a time reversal, for the checks: what the film is doing by which the jets of the copies that run backwards catch
   * (fluid-turn-gl.js, stats), how much of its ink the loop shows, how many of the jets stand in such copies and whether they
   * catch (they lay nothing then), and the solve: { left, total, steps (a frame), armed }. With { solve: true } the solve is run to its end
   * now, as a shot does it; with { band: { ink, own, flow } } so much of the film's ink is shown and of the fluid's own, and so much of the film's flow is in the wind
   * (fluid-turn-gl.js, setBand); with { at: [[x, y]…] }, points of the
   * picture in css pixels, `sides` says of each whether the copy it lies in runs backwards (1), forwards (0), or
   * that it is no point of the picture (-1).
   */
  function jetsTurn(o = null) {
    if (o && o.band) fluidGL.setTurn({ band: o.band });
    if (o && o.solve && turnWanted() && engineLive()) {
      ensureFluidDomain(true, null, { force: true });
      if (solve.left() <= 0) solve.begin();
      solve.takeFilm();
      while (solve.left() > 0 && isJetsOn()) {
        if (solve.isWalking()) { solve.walk(); continue; }
        const n = solve.stepOf();
        feed.run(n / SEED_RATE);
        stepEngine(n / SEED_RATE, ofSolve(seedStepOpts));
        solve.took(n);
      }
      solve.end(); solve.told();
      loop.fluidNeedsRender = true;
      reqFrame('jets-turn');
    }
    const st = typeof fluidGL.turnStats === 'function' ? fluidGL.turnStats() : null;
    const { jetSet, turnBack } = loop;
    return {
      ...(st || {}), wanted: turnWanted(), catches: loop.turnCatches, shown: loop.turnGain, clock: loop.jetClock,
      back: turnBack ? turnBack.reduce((a, b) => a + b, 0) : 0, jets: jetSet && jetSet.jets ? jetSet.jets.length : 0,
      solve: solve.stats(),
      ...(o && Array.isArray(o.at) ? { sides: o.at.map((q) => sideAt(q[0], q[1])) } : null),
    };
  }

  return {
    run, jetsStep, jetsTurn, growOn,
    /** The reading of the frame that was drawn last, for the page's meters; null where it is no reading (a shot, a seed, a failed step). */
    clock: () => renderedClock,
    noClock() { renderedClock = null; },
    /** A frame begins its reading: a held draw is a measured zero, and a stopped print's is none. */
    startClock() {
      stepClock.ms = stepClock.steps = stepClock.childMs = stepClock.childSteps = 0;
      if (!isPrintPaused()) renderedClock = stepClock;
      return renderedClock;
    },
  };
}
