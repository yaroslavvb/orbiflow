// fluid-gl-film.js — "Time + Color" in the engine: when the hand on the flow (fluid-hold-gl.js) and time that runs backwards
// (fluid-turn-gl.js) are made, what they are told, and what they say.

import { blitSwap, setPlainCopy } from './fluid-gl-fold.js';
import { createHoldGL, HOLD_RATE, HOLD_RATE_S } from './fluid-hold-gl.js';
import { createTurnGL } from './fluid-turn-gl.js';
import { turnFor, turnSlots } from './tc-turn.js';
import { filmDev, filmSides, windowSide } from './plan-film.js';

/** What the hand and the film say of themselves before there is one. */
const NO_HOLD = { kept: 0, slots: 0, pulls: 0, weights: [0, 0, 0], ready: false };
const NO_TURN = { on: false, ready: false, covered: 0, need: 0, kept: 0, slots: 0, gain: 0, lag: 0, wind: 0, bytes: 0, problem: '', stuck: false };

/** What an engine with no card answers. */
export const filmStub = () => ({
  setHoldClock: () => {},
  setHold: () => 0,
  holdStats: () => ({ on: false, rate: 0, ...NO_HOLD, weights: [0, 0, 0] }),
  setTurn: () => {},
  readTurnFilm: () => null,
  giveTurnFilm: () => false,
  walkTurn: () => false,
  canWalkTurn: () => false,
  turnStats: () => ({ ...NO_TURN, want: false, can: false, touch: false }),
});

/** What the hand on the flow does on the piece `d`, or null: a flat or a hyperbolic one whose assignment costs time or moves colours. */
export function holdOf(d) {
  const h = d && d.tc && d.tc.hold && d.tc.hold.list && d.tc.hold.list.length ? d.tc.hold : null;
  if (!h) return null;
  if (d.kind === 'E') return !h.kind ? h : null;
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
    return holdGL.step(ctx, dt, h, ctx.currentDomain, !!ctx.waitedSyncVelP());
  }

  // With a time reversal: the jets of the copies whose value turns time round catch what the others blow. Made when the loop asks for
  // it on a piece of surface that has such copies (the Jets do, setTurn), and let go with its pictures when that is no
  // longer so.
  let turnGL = null, turnOn = false, turnFilms = true, turnClock = 0, turnStands = false, turnGiven = 0, turnGain = 0, turnNozzle = 0, turnJets = null, turnPicture = null, turnNeed = null, turnNear = false;
  function letTurnGo() {
    if (turnGL) { turnGL.dispose(); turnGL = null; }
    turnPicture = ctx.windFbo = null;
  }
  function turnNow() {
    const t = turnOn ? turnFor(ctx.currentDomain) : null;
    if (!t) { letTurnGo(); return null; }
    if (!turnGL) turnGL = createTurnGL({ gl: ctx.gl, program: ctx.turnProgram, free: ctx.freeProgram, createFbo: ctx.createFbo, leaving: renewInk });
    turnGL.setFilms(turnFilms); turnGL.setClock(turnClock, turnGiven); turnGL.setGain(turnGain); turnGL.setNozzle(turnNozzle); turnGL.setJets(turnJets);
    return t;
  }

  /** No room for the film: all of it is given back, and the wind with it. */
  const givenBack = (t) => { if (turnGL.isStuck(ctx, t, ctx.currentDomain)) ctx.windFbo = null; };

  // ---- the ink that the fluid carries by itself, while nobody sees it

  // (how much of a film the last frame showed, 1: all of its ink was from that; whether anything has rested since it was new; and whether the piece's own ink has)
  let shown = 0, hasRested = false, isInkOld = false;
  /** The window of finer ink that a piece of this kind has, if it is made. */
  const windowNow = () => ({ E: ctx.zoomGL, H: ctx.hypZoomGL, S: ctx.sphereZoomGL })[ctx.currentDomain?.kind] || null;
  /** Is there one that shows its own ink all the same, for it cannot show the film, or not yet? That is fed from the piece's, from the picture on in which it opens: so that has to be new before. */
  const isFed = (window) => !!window && !window.isUnseen();
  /** What a window's own ink begins from. */
  function pieceNow() {
    const { simTime } = ctx, ball = ctx.currentDomain?.kind === 'S' ? ctx.sphereGL : null;
    return ball ? { parentVelTex: ball.velTex(), parentDyeTex: ball.dyeTex(), simTime } : { parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo?.read, parentDyeRes: ctx.DYE_RES, simTime };
  }
  /** The piece's own ink is new again: what the last frame showed of the film's two is it from now on. (Also where the pictures of these are about to go: fluid-turn-gl.js, `leaving`.) */
  function renewInk() {
    if (!isInkOld) return;
    isInkOld = false;
    ctx.setPassState(); ctx.setVp(0, 0);
    turnGL?.leaveInk(ctx, ctx.currentDomain);
    ctx.setVp(0, 0); ctx.setPassState();
  }
  /** And all else that has rested: the window has its own part of what was shown, or begins from the piece's as one does that opens (renewInk of the three windows). */
  function renewInks() {
    ctx.unseen = false;
    if (!hasRested) return;
    hasRested = false;
    renewInk();
    ctx.setPassState();
    windowNow()?.setUnseen(false); windowNow()?.renewInk(pieceNow());
    ctx.setVp(0, 0); ctx.setPassState();
    // (what the eye is given on a flat or a hyperbolic piece where no film is shown is a picture of its own, the ink with the sparks in it)
    ctx.sparks.layAgain();
  }

  Object.assign(ctx, {
    holdStep,
    /** In a step, once the flow has its pressure: the wind, or null (the flow is the wind). `keeps`: the film keeps the flow of this step; `far`: the pressure had its far part. */
    turnWind(keeps, far) { const t = turnNow(); return t ? turnGL.wind(ctx, t, ctx.currentDomain, keeps, far) : null; },
    /** At a step's end. (A step is another fluid: the picture with the film in it is made again before the next frame is drawn.) `keeps`: the ink has moved in this step, and the film keeps it. */
    turnInk(keeps = true) { turnPicture = null; const t = turnNow(); if (t) { turnGL.ink(ctx, t, ctx.currentDomain, keeps); givenBack(t); } },
    /** The picture for what a hand draws while there is a film (fluid-turn-gl.js, strokesOf), or null. */
    turnStrokes(begins) { const t = turnGL && turnNow(); return t ? turnGL.strokes(ctx, t, ctx.currentDomain, begins) : null; },
    /** What carries all that is carried on a flat or a hyperbolic piece: the wind of the last step where it had one (ctx.windFbo), else the flow. */
    carrier() { const { windFbo, velFbo } = ctx; return windFbo && windFbo.w === ctx.SIM_RES ? windFbo : velFbo.read; },
    // What is shown of a film is a picture of its own, never laid into the fluid's ink (fluid-turn-gl.js). Before a frame is drawn,
    // turnShow makes the picture of the piece: both its inks are the film's, and it has as many texels as the screen asks for (`need`: [along, up], plan-film.js; null: as many as the fluid's ink has, laid as the piece lies. `near`: the plane is so near that there would be a zoom's window without the film; `fine`, `isWindowed`: showTurnFilm, fluid-display-child.js); on the ball it
    // is a cube. displayDye gives it to what draws a flat or a hyperbolic piece, and the ball is
    // handed it (fluid-display-sphere.js); turnLayers gives a zoom window what it was made of. A frame that did not ask shows the fluid's own.
    turnShow(need = null, { near = false, fine = 0, isWindowed = false } = {}) {
      turnPicture = null; turnNeed = need; turnNear = near; turnGL?.setSeen(need, near);
      const t = turnGain > 0 ? turnNow() : null, { sparks } = ctx, flat = ctx.currentDomain?.kind !== 'S';
      if (t) turnPicture = turnGL.show(ctx, t, ctx.currentDomain, { need, near, fine, isWindowed, own: flat ? ctx.shownDye() : null, stars: flat ? sparks.ink : null, shine: sparks.inkGain });
      if (t && !turnPicture) givenBack(t);
      shown = turnPicture ? turnGain : 0;
      if (ctx.unseen && shown < 1) renewInks();
      return turnPicture;
    },
    /**
     * A flat or a hyperbolic piece is about to go, and the film with it: what that shows becomes the fluid's own ink, which the next piece takes over (fluid-gl-domain.js, setDomain). Until Sun 27 Dec 2026 the half of the picture that runs backwards was
     * dark from a slider's first step on, and in a stopped print it stayed so: there no step comes by which its jets would catch anything again.
     * A zoom's window has finer ink of its own, over which the film's is laid for each picture: what it shows becomes its ink too. (On a desk one lies over the middle of 22222 at a zoom of 1, and there the plumes went out all the same while the Jets ran)
     */
    filmIntoInk() {
      ctx.setPassState();
      const windows = [ctx.zoomGL, ctx.hypZoomGL].filter((window) => window?.isActive()), t = turnGain > 0 && ctx.currentDomain.kind !== 'S' ? turnNow() : null;
      const both = t && turnGL.show(ctx, t, ctx.currentDomain, { need: turnNeed, near: turnNear, isWindowed: windows.length > 0, own: ctx.dyeFbo?.read, stars: null, shine: 0 });
      turnPicture = null;
      if (both) {
        const layer = turnGL.layers();
        setPlainCopy(ctx.gl, ctx.ensureRemapP(), false, ctx.DYE_RES, both);
        blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
        isInkOld = false;
        for (const window of windows) if (layer && window.showFilm(layer, ctx.simTime)) window.filmIntoInk(pieceNow());
        // (what the eye is given on a flat piece is a picture of its own, the ink with the sparks in it: a stopped print makes it at no step)
        hasRested = true;
      }
      renewInks();
    },
    /** The three for the ball's step, which asks for them at their places in it (fluid-sphere-step.js). */
    ballFilm: { wind: (keeps, far) => ctx.turnWind(keeps, far), keep: (keeps) => ctx.turnInk(keeps), strokes: (begins) => ctx.turnStrokes(begins), stands: () => ctx.turnStands() },
    /** Whether the ball's step works for a film: one is wanted, and this card is not known to be without the room for it. */
    ballFilmed() { const d = ctx.currentDomain, t = turnOn ? turnFor(d) : null; return !!t && !turnGL?.isStuck(ctx, t, d); },
    /**
     * Whether the step that comes is one on a print that stands (the jets' clock is where it was at the last): such a step is taken for a hand alone, and no other may follow it. What the hand draws is not carried then, for every plume stands: a line lies where it was drawn, and flows from there when the
     * print goes on. (For some hours of Mon 28 Dec 2026 the line alone flowed: it had curled into an S by the time it was drawn)
     */
    turnStands: () => turnStands,
    /** Whether the film's own programs are there: the ball's window begins its own after them, so that no frame begins two. */
    turnMade: () => !!turnGL?.made(),
    // (under a slider that is shown at every picture it is the ink on the piece of now: fluid-slide-gl.js, dress)
    displayDye: () => ctx.slid?.ink || turnPicture || ctx.shownDye(),
    /** And the layer of the sparks and the specks, where the display lays them over that itself: over the window's ink, and over the piece's own where that comes without them (fluid-sparks-gl.js, apart). null: there is none to be seen. */
    displayStars: () => (ctx.slid ? ctx.slid.stars : ctx.sparks?.ink ?? null),
    /** Whether that is a film's: its edges are a pixel or two wide, and the display reads the ink beside each pixel for its relief. */
    filmShown: () => !!turnPicture,
    /**
     * Is the film whole, so that all that is seen of the ink is its own? All of it has come in (fluid-turn-solve.js), and it has both inks of this moment. Asked at the head of a step, and at that of a frame (`isFrame`), before a window is placed; the answer stands on the record (ctx.unseen) until it is asked again.
     *
     * While it is so nobody sees the ink that the fluid carries by itself, neither the piece's nor that of a zoom's window. It is neither laid nor carried then, nor moved with the window, and is old from there on (inkRests; `isOld`, fluid-zoom-core.js); the window is placed, comes in and counts its steps as ever.
     * The first step or frame that finds it otherwise has all of that made new before anything else, of what was shown last (renewInks). Until Thu 31 Dec 2026 it was carried all the time: on ∗442 seen from beyond, at 1.75 times, which his phone has open for hours, it was a quarter of all that the card was asked to draw, and on his
     * laptop two fifths.
     */
    readUnseen(isFrame = false) {
      const d = ctx.currentDomain, t = turnGL && turnGain >= 1 && !ctx.multiscale && !ctx.dyeOnly ? turnNow() : null, isWhole = !!t && (isFrame ? turnGL.hasBoth(ctx, t, d) : shown >= 1 && turnGL.goesOn(ctx, t, d));
      if (!isWhole) { renewInks(); return; }
      ctx.unseen = hasRested = true;
      // (where the last frame had nothing of a film, all of it comes in this one)
      windowNow()?.setUnseen(true, isFrame && !shown);
      if (isFed(windowNow())) renewInk();
    },
    /** In a step: does the piece's own ink rest in it? Not where a cusp is fed from it, up which the fluid's own is what is seen, nor where a window is. */
    inkRests: () => (isInkOld = ctx.unseen && !ctx.currentDomain.cusps?.length && !isFed(windowNow())),
    renewInks,
    isInkOld: () => isInkOld,
    /**
     * Whether that is so, or is to be in a moment: a zoom's window that is still to be made is made for the film alone then (fluid-display-child.js, makeOn). It is known, and the walks over it take half a second; or the piece has just come, and is given what is kept of it before its solve
     * would begin (TURN_SOLVE.standMs, a third of a second).
     */
    filmComes: () => ctx.unseen || !!turnGL?.isKnown() || (ctx.rendersSinceDomain < 20 && ctx.turnWanted() && !turnGL?.hasBegun()),
    /** All ink is gone, and what comes is another's: there is nothing old. */
    forgetOldInk() { ctx.unseen = hasRested = isInkOld = false; shown = 0; },
    /** How many texels a side the picture of a hyperbolic piece has that is shown: as many as the fluid's own ink, or a film's, which may have fewer (plan-film.js, shownSides). */
    shownSide: () => (ctx.slid?.ink || turnPicture)?.w || ctx.texSide(ctx.DYE_RES),
    /**
     * How fine the ink of a film is on a piece `long` = [along, up] on the surface: so many texels to a unit of it as this frame's two inks have, whose pictures may be older than a zoom (layers(), `cells`). Before the frame's picture is made, which a zoom's window asks: as many as the film may have at the most. 0: no film is wanted, or this card is known to have none (its own ink is on show then, and has a zoom's window as anywhere).
     * Until Mon 28 Dec 2026 the page's meter was told the fluid's own grid for it, and called a strip sharp whose film had a texel to 2.4 pixels.
     */
    filmGrain(long) {
      const t = turnOn ? turnFor(ctx.currentDomain) : null, grain = ([w, h]) => Math.min(w / long[0], h / long[1]);
      if (!t || turnGL?.isStuck(ctx, t, ctx.currentDomain)) return 0;
      const film = grain(filmSides(filmDev(ctx), long, turnSlots(t.period), ctx.DYE_RES));
      return turnPicture?.w ? grain(turnGL.layers().cells) : film;
    },
    turnLayers: () => (turnPicture && turnGL ? turnGL.layers() : null),
    /**
     * What a window over the ball would show of its film: `side`, how many texels a side its picture has, if that is more than its own ink (plan-film.js, windowSide), and `cell`, how long a cell of the film is at the least, radians. null: the two inks are the fluid's own,
     * as they are until the film is solved and shown.
     */
    ballFilmFine() {
      const d = ctx.currentDomain, t = turnOn && turnGain > 0 ? turnFor(d) : null, ball = ctx.sphereGL?.film;
      if (!t || !ball || turnGL?.isStuck(ctx, t, d)) return null;
      const dev = filmDev(ctx), { half } = ball.page;
      return { side: windowSide(dev), cell: half[0] > 0 ? (2 * Math.SQRT2 * half[0]) / filmSides(dev, half, turnSlots(t.period), ball.inkSide())[0] : 0 };
    },
    // (a film may come to be shown on this piece: a zoom window begins the program by which its ink meets it)
    turnWanted: () => turnOn && !!turnFor(ctx.currentDomain),
    /** Whether that film is there, or never comes. */
    filmSettled() { const st = turnGL?.stats(); return !!st && (st.ready || st.stuck); },
    /** Another card's context: their programs and pictures are gone. */
    filmLost() {
      if (holdGL) holdGL.lost();
      if (turnGL) turnGL.lost();
      turnPicture = ctx.windFbo = null;
      ctx.forgetOldInk();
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
     * "Time + Color" with a time reversal (fluid-turn-gl.js): whether time runs backwards at all
     * (`on`: it does not until it is asked for, and its pictures are let go when it is asked for no longer), whether there is to be a
     * film of it (`films`: none while the jets of all copies blow), the jets'
     * clock at the end of the step that follows, how much of the film's ink is shown (0: the fluid's own everywhere, while
     * the film is kept), the nozzles' radius, and the jets themselves, whose ink the film's walk lays on its way. Only what is given is changed.
     */
    setTurn({ on, films, clock, gain, band, nozzle, jets } = {}) {
      if (on !== undefined) {
        turnOn = !!on;
        if (!turnOn && turnGL) letTurnGo();
      }
      if (films !== undefined) turnFilms = !!films;
      // (each step of the jets lays their ink once, also where the ball's own steps are held back and two of these come to one)
      if (Number.isFinite(clock)) { turnStands = clock === turnClock; if (clock > turnClock) turnGiven++; turnClock = clock; }
      if (Number.isFinite(gain)) turnGain = Math.max(0, Math.min(1, gain));
      if (Number.isFinite(nozzle) && nozzle >= 0) turnNozzle = nozzle;
      if (jets !== undefined) turnJets = jets;
      if (band && turnGL) turnGL.setBand(band);
    },
    /** The flow of the film's period as numbers, or null, and such a flow for the film (fluid-turn-gl.js, read and give). */
    readTurnFilm(asked) { const t = turnGL && turnNow(), film = t ? turnGL.read(ctx, t, ctx.currentDomain, asked) : null; ctx.setVp(0, 0); return film; },
    giveTurnFilm(film) { const t = turnNow(); if (!t) return false; ctx.setPassState(); ctx.setVp(0, 0); const done = turnGL.give(ctx, t, ctx.currentDomain, film); givenBack(t); ctx.setVp(0, 0); if (done) ctx.farWhole(); return done; },
    /** The film's ink made of its flow with no step of the fluid, the k-th walk of `all` (fluid-turn-gl.js, walk). The fluid's ink is another after the last: what is made of it is made anew. */
    walkTurn(k, all) {
      const t = turnNow();
      if (!t) return false;
      ctx.setPassState(); ctx.setVp(0, 0);
      const done = turnGL.walk(ctx, t, ctx.currentDomain, k, all);
      givenBack(t);
      if (done && k === all - 1) { turnPicture = null; ctx.invalidateZooms(); ctx.sparks.layAgain(); }
      ctx.setVp(0, 0);
      return done;
    },
    /** Whether that is enough for this piece. (A cusp has ink of its own, which comes into it from the fluid's step by step.) */
    canWalkTurn: () => !(ctx.currentDomain?.kind === 'H' && ctx.cuspGL?.count() > 0),
    /** Whether there can be no film yet: the card is still making what it is drawn with, or no step has asked for it. (Asking has it made.) */
    turnAwaited() { const t = turnNow(); return !t || turnGL.isAwaited(ctx, t, ctx.currentDomain); },
    /**
     * What the film is doing: { on (the piece asks for it and the engine can), ready (a period of it is kept), covered,
     * need, kept, slots, gain, wind, bytes, problem, touch }. `touch`: the film is sized for a device under a finger
     * (plan-film.js, filmSides); the loop gives its solve that device's pace by the same word, and asks no
     * device of its own.
     */
    turnStats() {
      const d = ctx.currentDomain, want = turnOn && !!(d && d.tc && d.tc.turns), can = turnOn && !!turnFor(d);
      const touch = !!(ctx.dev && ctx.dev.isTouch);
      return { ...(turnGL && can ? { ...turnGL.stats(), far: ctx.farSide() } : { ...NO_TURN, gain: turnGain }), want, can, touch };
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
