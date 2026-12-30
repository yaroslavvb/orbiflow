// fluid-turn-solve.js — "Time + Color" with a time reversal, the Jets: the jets of the copies whose value turns time round
// catch what the others blow (fluid-turn-gl.js), and the flow and its film are found together by the solve
// (tc-turn.js, TURN_SOLVE): the fluid run on at several steps to a frame, with a bar that says how far it has come. In three parts: where there is no ink
// yet the jets of all copies blow some; it stands still while the flow is found; and it follows then, by walks over the film while the clock stands
// (on a piece with a cusp by steps of the fluid). Where the flow is known from an earlier solve (giveFilm) the first two are left out.

import { turnSolveSteps, turnInkSteps, turnFirstSteps, createTurnPace, TURN_SOLVE, TURN_WALKS, TURN_WARM } from './tc-turn.js';
import { isFilm } from './fluid-turn-film.js';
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
  let walks = 0;                                      // (the last so many of them are walks over the film, and no steps: the clock stands)
  let known = null, again = null;                     // (a film that was given for this piece, until the solve has taken it; and until it has laid it once more, takeFilm)
  let handBy = 0;                                     // (how much a hand had drawn when the solve began: what it blows is on no other film)
  const solveSubs = new Set(), filmSubs = new Set();
  const tell = (what) => { for (const fn of filmSubs) { try { fn(what); } catch { /* a listener's own */ } } };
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
    const { period } = loop.fluidDomain.tc.turn;
    walks = fluidGL.canWalkTurn?.() ? TURN_WALKS : 0;
    // (with so many steps left the second part begins, and the third)
    solveInk = walks || turnInkSteps(period); solveFlow = turnSolveSteps(period) - turnInkSteps(period) + solveInk;
    solveLeft = solveTotal = solveFlow + Math.max(0, turnFirstSteps(period) - flowed);
    const steps = solveLeft - walks;
    flowed = Infinity;
    loop.turnCatches = solveLeft <= solveFlow;
    solveDropped = due = waits = false;
    solveArmedAt = -1; solveFrameAt = 0; solveBeganAt = solveToldAt = readRealNow();
    // (a device under a finger takes fewer steps a frame: the film's own word for it, by which it is sized too)
    solvePace = createTurnPace(!!fluidGL.turnStats().touch);
    handBy = fluidGL.inkLaid?.() ?? 0;
    // (the page is told, now, twice a second while the solve runs and at its end: its frames are no measure of the
    // device, and a picture that runs on several steps a frame is no fault of the picture's)
    deps.onTurnSolve?.();
    say(true);
    tell('begins');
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

  /**
   * Of a film that was given: the solve takes it, and goes on from where its flow is found, but for a little. Its clock is then where the steps would have brought it that it leaves out.
   * The pressure is not on the film, and a fluid without it goes wrong for a while: a fresh jet of 2222 bent the other way, and its film showed it for a period. So the flow runs on for a few steps (TURN_WARM), by which the pressure comes, and then the film is laid once more (took).
   */
  function takeFilm() {
    const rest = solveInk + TURN_WARM, out = solveLeft - rest;
    if (!known || !(out > 0)) return;
    const film = known, on = (steps) => { loop.jetClock += steps / TURN_SOLVE.rate; drive(); };
    known = null;
    loop.turnCatches = true;
    on(out);
    solveLeft = rest;
    // (those few steps are the first pictures of a visit: with six in each, of 141 passes on ∗642, these came 40 ms apart on a phone's card, one after another. Wed 30 Dec 2026. A desk's card bears what it always had: begun with one there, his view was whole 0.08 s later on an M4 that had lost no picture)
    if (fluidGL.giveTurnFilm(film)) { again = film; if (fluidGL.turnStats().touch) solvePace = createTurnPace(true, true); }
    else { solveLeft = Math.max(rest + out, solveFlow); on(rest - solveLeft); loop.turnCatches = solveLeft <= solveFlow; }
    say(true);
  }
  /** A walk of the last part; the last one ends the solve, with all of the film on show. */
  function walk() {
    if (!fluidGL.walkTurn(walks - solveLeft, walks)) {
      // (its film has a hole. The ink follows by steps then, or not at all where the card had no room)
      walks = 0;
      if (fluidGL.turnStats().stuck) solveLeft = 0; else solveLeft = solveTotal = solveInk = turnInkSteps(loop.fluidDomain.tc.turn.period);
      return;
    }
    if (--solveLeft <= 0) { loop.turnGain = 1; fluidGL.setTurn({ gain: 1 }); }
  }

  /** The piece has stood a while (not under a slider, which makes another at every step), or its film is there. */
  const hasStood = () => solveArmedAt < 0 || !!known || readRealNow() - solveArmedAt >= TURN_SOLVE.standMs;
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
    left: () => solveLeft, takeFilm, walk,
    /** What comes is no step, but a walk. */
    isWalking: () => walks > 0 && solveLeft > 0 && solveLeft <= walks,
    /** `fn(what)` hears where a piece comes that wants a film (`comes`), and where its solve `begins` and `ends`. Gives what takes it off again. */
    onFilm(fn) { filmSubs.add(fn); return () => filmSubs.delete(fn); },
    /** The flow of a period (fluid-turn-film.js) of the piece that is up, for a solve that is to come or has not found it yet. Gives whether it is taken. (`is it of this very piece?` is asked of nobody but the one who gives it.) */
    giveFilm(film) {
      const d = loop.fluidDomain, comes = solveArmedAt >= 0 || due || waits || solveLeft > solveInk + TURN_WARM;
      if (!turnWanted() || !comes || d.kind === 'S' || !isFilm(film, d.tc.turn.period)) return false;
      known = film;
      return true;
    },
    /** The same of the solve that has ended; null while there is none, on a ball, and where a hand has drawn since it began. (`asked`: { side, shots }, how fine; `soon`, a function that is told the film a little later, for which no picture waits.) */
    readFilm: (asked) => (turnWanted() && loop.turnCatches && solveLeft <= 0 && solveArmedAt < 0 && !due && !waits && !solveDropped && (fluidGL.inkLaid?.() ?? 0) === handBy ? fluidGL.readTurnFilm(asked) : null),
    hasFilm: () => !!known,
    /** A step of it is taken (which may have found that the card has no room for a film: the solve is over then, drive). */
    took(steps = 1) { if (solveLeft > 0 && (solveLeft -= steps) <= solveFlow) loop.turnCatches = true; if (again && solveLeft <= solveInk) { fluidGL.giveTurnFilm(again); again = null; } },
    /** How many sixtieths of a second the step that comes takes: two while the flow is far from what it will be, and one in its last periods and wherever the ink moves. */
    stepOf: () => (flowOnly() && solveLeft - solveInk > TURN_SOLVE.fine * TURN_SOLVE.rate * loop.fluidDomain.tc.turn.period + 1 ? 2 : 1),
    flowOnly,
    /** A frame's steps are taken: said, and at the solve's end the page is told once more (the film then comes into the copies that run backwards over a little while). */
    told() { say(solveLeft <= 0); if (solveLeft <= 0) { deps.onTurnSolve?.(); tell('ends'); } },
    /**
     * A piece has come (`empty`: with no ink on it): if it wants a solve, that begins once the piece has stood a while, and till then all of its jets blow. A print that is `stopped` keeps the picture that it has, and where that was still being made
     * the rest of it is made on this piece.
     */
    arm(empty, stopped = false) {
      const goesOn = stopped && !empty && (due || solveLeft > 0) && turnWanted();
      owed = goesOn ? owed + Math.max(0, solveLeft - walks) : 0;
      if (!goesOn) flowed = empty ? 0 : Infinity;
      end();
      loop.turnCatches = false; due = goesOn; known = again = null;
      if (turnWanted()) { solveArmedAt = readRealNow(); tell('comes'); }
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
      known = again = null;
      restedAt = 0;
      loop.turnBack = null;
      loop.turnCatches = false;
      loop.turnGain = 0; turnClockWas = -1;
      if (typeof fluidGL.setTurn === 'function') fluidGL.setTurn({ on: false, gain: 0 });
    },
    stats: () => ({ left: solveLeft, total: solveTotal, steps: solvePace ? solvePace.n : 0, armed: solveArmedAt >= 0 }),
  };
}
