// fluid-gl-film.js — "Time + Color" in the engine: when the hand on the flow (fluid-hold-gl.js) and the film run backwards
// (fluid-turn-gl.js) are made, what they are told, and what they say.

import { createHoldGL, HOLD_RATE, HOLD_RATE_S } from './fluid-hold-gl.js';
import { createTurnGL } from './fluid-turn-gl.js';
import { turnFor } from './tc-turn.js';

/** What the hand and the film say of themselves before there is one. */
const NO_HOLD = { kept: 0, slots: 0, pulls: 0, weights: [0, 0, 0], ready: false };
const NO_TURN = { on: false, ready: false, covered: 0, need: 0, kept: 0, slots: 0, gain: 0, flip: 0, bytes: 0, problem: '', stuck: false };

/** What an engine with no card answers. */
export const filmStub = () => ({
  setHoldClock: () => {},
  setHold: () => 0,
  holdStats: () => ({ on: false, rate: 0, ...NO_HOLD, weights: [0, 0, 0] }),
  setTurn: () => {},
  turnStats: () => ({ ...NO_TURN, want: false, can: false, touch: false }),
});

/** What the hand on the flow does on the piece `d`, or null: a flat or a hyperbolic one whose assignment costs time or moves colours. */
export function holdOf(d) {
  const h = d && d.tc && d.tc.hold && d.tc.hold.list && d.tc.hold.list.length ? d.tc.hold : null;
  if (!h) return null;
  if (d.kind === 'E') return !d.frieze && !d.rosette && !h.kind ? h : null;
  if (d.kind === 'H') return h.kind === 'H' && Array.isArray(d.walls) && d.walls.length ? h : null;
  return null;
}

/** Gives the engine's answers for its own face (fluid-gl.js); the step and the display find theirs on the record. */
export function installFilm(ctx) {
  // The hand that draws the flow towards the film that has the assignment's law. Made when a piece of surface first asks
  // for it.
  let holdGL = null;
  function holdStep(dt) {
    const h = holdOf(ctx.currentDomain);
    if (!h) { if (holdGL) holdGL.step(ctx, dt, null); return false; }
    if (!holdGL) { holdGL = createHoldGL({ gl: ctx.gl, program: ctx.holdProgram, createFbo: ctx.createFbo }); holdGL.setRate(ctx.holdRate); }
    holdGL.setClock(ctx.holdClock);
    return holdGL.step(ctx, dt, h, ctx.currentDomain);
  }

  // With a time reversal: the film run backwards in the copies whose value turns time round. Made when the loop asks for
  // it on a piece of surface that has such copies (the Jets do, setTurn), and let go with its pictures when that is no
  // longer so.
  let turnGL = null, turnOn = false, turnClock = 0, turnGain = 0, turnFlip = 0, turnNozzle = 0, turnPicture = null;
  function letTurnGo() {
    if (turnGL) { turnGL.dispose(); turnGL = null; }
    turnPicture = null;
  }
  function turnNow() {
    const t = turnOn ? turnFor(ctx.currentDomain) : null;
    if (!t) { letTurnGo(); return null; }
    if (!turnGL) turnGL = createTurnGL({ gl: ctx.gl, program: ctx.turnProgram, createFbo: ctx.createFbo });
    turnGL.setClock(turnClock); turnGL.setGain(turnGain); turnGL.setFlip(turnFlip); turnGL.setNozzle(turnNozzle);
    return t;
  }

  Object.assign(ctx, {
    holdStep,
    turnFlow() { const t = turnNow(); return t ? turnGL.flow(ctx, t, ctx.currentDomain) : false; },
    // (a step is another fluid: the picture with the film in it is made again before the next frame is drawn)
    turnInk() { turnPicture = null; const t = turnNow(); return t ? turnGL.ink(ctx, t, ctx.currentDomain) : false; },
    // The film is a picture of its own, never laid into the fluid's ink (fluid-turn-gl.js). Before a frame is drawn,
    // turnShow makes the picture of the piece that is shown: the fluid's own ink and the film's, each over the other by
    // the mark; on the ball it is a cube. displayDye gives it to what draws a flat or a hyperbolic piece, and the ball is
    // handed it (fluid-display-sphere.js); turnLayer gives a zoom window the film's layer and the mark, by which it shows
    // its own fine ink the same way. A frame that did not ask shows the fluid's own.
    turnShow() {
      turnPicture = null;
      const t = turnGain > 0 ? turnNow() : null;
      if (t) turnPicture = turnGL.show(ctx, t, ctx.currentDomain, ctx.currentDomain.kind === 'S' ? null : ctx.shownDye());
      return turnPicture;
    },
    /** The same two for the ball's step, which asks for them at their places in it (fluid-sphere-step.js). */
    ballFilm: { flow: () => ctx.turnFlow(), keep: () => ctx.turnInk() },
    /** Whether the ball's step works for a film: one is wanted, and this card is not known to be without the room for it. */
    ballFilmed() { const d = ctx.currentDomain, t = turnOn ? turnFor(d) : null; return !!t && !turnGL?.isStuck(ctx, t, d); },
    /** Whether the film's own programs are there: the ball's window begins its own after them, so that no frame begins two. */
    turnMade: () => !!turnGL?.made(),
    displayDye: () => turnPicture || ctx.shownDye(),
    turnLayer: () => (turnPicture && turnGL ? turnGL.layer() : null),
    // (a film may come to be shown on this piece: a zoom window begins the program that weighs its ink with it)
    turnWanted: () => turnOn && !!turnFor(ctx.currentDomain),
    /** Another card's context: their programs and pictures are gone. */
    filmLost() {
      if (holdGL) holdGL.lost();
      if (turnGL) turnGL.lost();
      turnPicture = null;
    },
  });

  return {
    /** "Time + Color", the hand on the flow (fluid-hold-gl.js): the jets' clock, which the period is counted on. */
    setHoldClock(t) { if (Number.isFinite(t)) ctx.holdClock = t; },
    /** How strongly the hand pulls (a second⁻¹; 0: not at all; null: as it opens). Gives the strength. */
    setHold(k) {
      ctx.holdRate = k === null || k === undefined ? undefined : Math.max(0, Math.min(4, Number(k) || 0));
      return holdGL ? holdGL.setRate(ctx.holdRate) : ctx.holdRate ?? HOLD_RATE;
    },
    /**
     * "Time + Color" with a time reversal, the film run backwards (fluid-turn-gl.js): whether the film is kept at all
     * (`on`: it is not until it is asked for, and its pictures are let go when it is asked for no longer), the jets'
     * clock at the end of the step that follows, how much of the film is shown (0: the fluid's own everywhere, while
     * the film is kept), whether the other half of the copies is the one shown backwards, and the nozzles' radius,
     * by which the zone at the seam is sized (tc-turn.js, TURN_ZONE). Only what is given is changed.
     */
    setTurn({ on, clock, gain, flip, band, nozzle } = {}) {
      if (on !== undefined) {
        turnOn = !!on;
        if (!turnOn && turnGL) letTurnGo();
      }
      if (Number.isFinite(clock)) turnClock = clock;
      if (Number.isFinite(gain)) turnGain = Math.max(0, Math.min(1, gain));
      if (flip !== undefined) turnFlip = flip ? 1 : 0;
      if (Number.isFinite(nozzle) && nozzle >= 0) turnNozzle = nozzle;
      if (band && turnGL) turnGL.setBand(band);
    },
    /**
     * What the film is doing: { on (the piece asks for it and the engine can), ready (a period of it is kept), covered,
     * need, kept, slots, gain, flip, bytes, problem, touch }. `touch`: the film is sized for a device under a finger
     * (fluid-turn-gl.js, turnInkRes); the loop gives its solve that device's pace by the same word, and asks no
     * device of its own.
     */
    turnStats() {
      const d = ctx.currentDomain, want = turnOn && !!(d && d.tc && d.tc.turns), can = turnOn && !!turnFor(d);
      const touch = !!(ctx.dev && ctx.dev.isTouch);
      return { ...(turnGL && can ? turnGL.stats() : { ...NO_TURN, gain: turnGain, flip: turnFlip }), want, can, touch };
    },
    /** What the hand is doing: { on, rate, kept, slots, pulls, weights } (on: the piece of surface asks for it). */
    holdStats() {
      const d = ctx.currentDomain, none = (rate) => ({ rate: ctx.holdRate ?? rate, ...NO_HOLD, weights: [0, 0, 0] });
      if (d && d.kind === 'S') {
        // (the sphere's fluid is its own engine, and so is its hand)
        const h = d.tc && d.tc.hold, on = !!(h && h.kind === 'S' && h.list && h.list.length);
        const st = ctx.sphereGL && typeof ctx.sphereGL.holdStats === 'function' ? ctx.sphereGL.holdStats() : null;
        return { on, ...(st || none(HOLD_RATE_S)) };
      }
      return { on: !!holdOf(d), ...(holdGL ? holdGL.stats() : none(HOLD_RATE)) };
    },
  };
}
