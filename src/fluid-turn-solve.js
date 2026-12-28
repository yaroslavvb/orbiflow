// fluid-turn-solve.js — "Time + Color" with a time reversal, the Jets: the jets of the copies whose value turns time round
// catch what the others blow (fluid-turn-gl.js), and the flow and its film are found together by the solve
// (tc-turn.js, TURN_SOLVE): the fluid run on at several steps to a frame, with a bar that says how far it has come. In three parts: where there is no ink
// yet the jets of all copies blow some; it stands still while the flow is found; and it follows then.

import { turnSolveSteps, turnInkSteps, turnFirstSteps, createTurnPace, TURN_SOLVE } from './tc-turn.js';
import { readRealNow } from './perf.js';

/**
 * The solve of one loop, and the film's clock. `loop` is the loop's record (fluid-loop-state.js: turnGain, how much of the
 * film's ink is shown, and turnCatches), `turnWanted` whether the piece asks for a film and the engine can show it.
 */
export function createTurnSolve({ deps, loop, turnWanted, fluidGL }) {
  let turnClockWas = 0;
  // The steps the solve has still to take, of solveTotal; solveArmedAt: when a piece that wants a solve came (the solve
  // begins once it has stood a while: not under a slider), or -1.
  let solveLeft = 0, solveTotal = 0, solveFlow = 0, solveInk = 0, solveArmedAt = -1, solveFrameAt = 0, solveBeganAt = 0, solveToldAt = 0, solvePace = null, solveSaid = -1, solveDueMs = 1000 / 60;
  let solveDropped = false;                           // (the last solve was given up for a new piece, not run to its end)
  let due = false;                                    // (a stopped print is made anew: its solve is to follow its first picture)
  let owed = 0;                                       // (the steps that the clock of a stopped print was set back by for a solve that another piece cut short, and that it never took)
  let waits = false;                                  // (the solve is to begin, and the card is still making what the film is drawn with: the bar is there, and stands at nothing)
  let flowed = Infinity;                              // (the steps that the ink has flowed since the field was empty; it was not emptied for this piece: more than any)
  const solveSubs = new Set();
  let restedAt = 0;                                   // (since when its print is out of sight for a while, with its ink: the solve stands as it is, and nobody is to see its bar stand. 0: it does not rest)

  const solveState = () => ({
    active: !restedAt && (solveLeft > 0 || waits), label: 'Solving the time reversal', doneLabel: 'Time reversal solved', counts: false,
    aria: 'Progress of the time reversal solve', total: solveTotal, done: waits ? 0 : Math.max(0, solveTotal - solveLeft), dropped: restedAt > 0 || (solveDropped && solveLeft <= 0),
    elapsedMs: solveLeft > 0 ? Math.max(0, readRealNow() - solveBeganAt) : 0,
  });
  /** The bar hears of the solve where it begins and ends, and at every twentieth of it. */
  function say(force = false) {
    const part = solveLeft > 0 && solveTotal > 0 ? Math.floor((20 * (solveTotal - solveLeft)) / solveTotal) : -1;
    if (!force && part === solveSaid) return;
    solveSaid = part;
    if (!solveSubs.size) return;
    const snap = solveState();
    for (const fn of solveSubs) { try { fn(snap); } catch { /* a listener's own */ } }
  }
  /** What the progress bar listens to (shader-progress-ui.js): { subscribe(fn, { immediate }), getState() }. */
  const progress = {
    getState: solveState,
    subscribe(fn, { immediate = false } = {}) {
      if (typeof fn !== 'function') return () => {};
      solveSubs.add(fn);
      if (immediate) fn(solveState());
      return () => solveSubs.delete(fn);
    },
  };

  /** The solve of the piece that is up begins. Gives how many steps the clock of a stopped print is to be set back by, to be at the end of it where it stopped. */
  function begin() {
    const { period } = loop.fluidDomain.tc.turn, steps = turnSolveSteps(period) + Math.max(0, turnFirstSteps(period) - flowed);
    solveLeft = solveTotal = Math.max(1, steps | 0);
    // (with so many steps left the second part begins, and the third)
    solveFlow = turnSolveSteps(period); solveInk = turnInkSteps(period);
    flowed = Infinity;
    loop.turnCatches = solveLeft <= solveFlow;
    solveDropped = due = waits = false;
    solveArmedAt = -1; solveFrameAt = 0; solveBeganAt = solveToldAt = readRealNow();
    // (a device under a finger takes fewer steps a frame: the film's own word for it, by which it is sized too)
    solvePace = createTurnPace(!!fluidGL.turnStats().touch);
    // (the page is told, now, twice a second while the solve runs and at its end: its frames are no measure of the
    // device, and a picture that runs on several steps a frame is no fault of the picture's)
    deps.onTurnSolve?.();
    say(true);
    const back = steps - owed;
    owed = 0;
    return back;
  }
  function end() {
    due = false;
    if (solveLeft <= 0 && solveArmedAt < 0 && !waits) return;
    solveArmedAt = -1;
    giveUp();
  }
  function giveUp() {
    if (solveLeft <= 0 && !waits) return;
    solveLeft = 0; waits = false;
    solveDropped = true; say(true);
  }
  /**
   * Whether the card has made what the film is drawn with. (On a phone that never saw those programs each takes a tenth of a second and more: a solve that did not
   * wait ran its steps without a film, and at its end half of the plumes were missing for some seconds.) While it has not, the bar stands at nothing.
   */
  function canFilm() {
    const awaited = fluidGL.turnAwaited();
    if (awaited && !waits) { waits = true; say(true); }
    return !awaited;
  }

  /** The piece has stood a while (not under a slider, which makes another at every step). */
  const hasStood = () => solveArmedAt < 0 || readRealNow() - solveArmedAt >= TURN_SOLVE.standMs;
  /** Whether the step that comes is of the flow alone. */
  const flowOnly = () => solveLeft > solveInk && solveLeft <= solveFlow;

  /** Before each step of the fluid: the film's clock, and how much of the film is shown. (There is a film from when the jets catch: of jets that all blow it would be another fluid's.) */
  function drive() {
    if (typeof fluidGL.setTurn !== 'function') return;
    if (!turnWanted()) {
      if (loop.turnGain !== 0 || turnClockWas !== -1) { loop.turnGain = 0; loop.turnCatches = false; turnClockWas = -1; fluidGL.setTurn({ on: false, gain: 0 }); }
      return;
    }
    const st = fluidGL.turnStats();
    // (a card with no room for the film, or that will not have one of its programs: there is nothing to solve, and the jets of all copies blow)
    if (st.stuck) { end(); loop.turnCatches = false; }
    const gone = turnClockWas < 0 ? 0 : Math.max(0, Math.min(0.1, loop.jetClock - turnClockWas));
    turnClockWas = loop.jetClock;
    loop.turnGain = st.ready ? Math.min(1, loop.turnGain + gone / TURN_SOLVE.ramp) : 0;
    if (solveLeft <= 0) flowed++;
    fluidGL.setTurn({ on: true, films: loop.turnCatches, clock: loop.jetClock, gain: loop.turnGain, nozzle: loop.jetSet && loop.jetSet.radius > 0 ? loop.jetSet.radius : 0, jets: loop.jetSet || null });
  }

  return {
    progress, begin, end, drive, say,
    left: () => solveLeft,
    /** A step of it is taken (which may have found that the card has no room for a film: the solve is over then, drive). */
    took() { if (solveLeft > 0 && --solveLeft <= solveFlow) loop.turnCatches = true; },
    flowOnly,
    /** A frame's steps are taken: said, and at the solve's end the page is told once more (the film then comes into the copies that run backwards over a little while). */
    told() { say(solveLeft <= 0); if (solveLeft <= 0) deps.onTurnSolve?.(); },
    /**
     * A piece has come (`empty`: with no ink on it): if it wants a solve, that begins once the piece has stood a while, and till then all of its jets blow. A print that is `stopped` keeps the picture that it has, and where that was still being made
     * the rest of it is made on this piece.
     */
    arm(empty, stopped = false) {
      const goesOn = stopped && !empty && (due || solveLeft > 0) && turnWanted();
      owed = goesOn ? owed + solveLeft : 0;
      if (!goesOn) flowed = empty ? 0 : Infinity;
      end();
      loop.turnCatches = false; due = goesOn;
      if (turnWanted()) solveArmedAt = readRealNow();
    },
    /** The piece has stood that while (`still`: nothing changes it, and the print runs), and there can be a film. */
    ripe(still) {
      if (solveArmedAt < 0 || solveLeft > 0) return false;
      if (still && turnWanted() && hasStood()) return canFilm();
      giveUp();
      return false;
    },
    /** A stopped print is made anew: it has its first picture as ever, and its solve follows (none where the card turns out to have no room for a film: drive). */
    follow() { due = turnWanted(); },
    isDue: () => due,
    /** That one can begin (`atOnce`: a shot does not wait for the card). */
    canBegin: (atOnce) => due && (atOnce || (hasStood() && canFilm())),
    /** The time the pacer gives a picture, by which a frame of the solve is on time or late: motion-60hz.js. */
    setDue(pace) { solveDueMs = pace && pace.hz > 0 ? (1000 * (pace.div > 0 ? pace.div : 1)) / pace.hz : 1000 / 60; },
    /** The steps this frame of the solve takes: as many as its frames have borne, tc-turn.js; more where they are of the flow alone, and none of another part in the same frame. */
    frameSteps() {
      const now = readRealNow();
      const steps = solvePace.next(solveFrameAt > 0 ? now - solveFrameAt : NaN, solveDueMs);
      solveFrameAt = now;
      if (now - solveToldAt > 500) { solveToldAt = now; deps.onTurnSolve?.(); }
      return flowOnly() ? Math.min(TURN_SOLVE.light * steps, solveLeft - solveInk) : solveLeft > solveFlow ? Math.min(steps, solveLeft - solveFlow) : steps;
    },
    /** Its print makes way for another a while (`on`), or is up again: the solve goes on from where it was then, and the bar with it (fluid-loop.js, makeWay). */
    rest(on) {
      const now = readRealNow();
      if (on) restedAt = now; else if (restedAt) { solveBeganAt += now - restedAt; solveFrameAt = restedAt = 0; }
      if (solveLeft > 0 || waits) say(true);
    },
    /** The film's pictures are let go with the piece they were of, and its solve with them. */
    forget() {
      end();
      restedAt = 0;
      loop.turnBack = null;
      loop.turnCatches = false;
      loop.turnGain = 0; turnClockWas = -1;
      if (typeof fluidGL.setTurn === 'function') fluidGL.setTurn({ on: false, gain: 0 });
    },
    stats: () => ({ left: solveLeft, total: solveTotal, steps: solvePace ? solvePace.n : 0, armed: solveArmedAt >= 0 }),
  };
}
