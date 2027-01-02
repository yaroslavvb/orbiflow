// play-controller.js — Play: the pattern goes along a line of its own by itself, from its button, Space or an address
// (play=1), and a tap on a point turns it once about it.
//
// What goes is the ride, a record that every part is handed as `q` (play-ride.js: what each of its fields is). A slide
// waits, set aside, while the pattern is out of sight, and a hand on the picture leaves it to go on afterwards.
//
//   play-start, play-stop, play-set-path    it sets out, it stops, it is given another path
//   play-own-line, play-line                along what: the page's own choice, for each surface and chart
//   play-way-*, play-ways, play-dial        and what the path's dialog offers instead: by a generator, by an angle
//   play-step, play-carry, play-laps        one step of it, a hand's motion in between, one length after another
//   play-lead, play-blend, play-avoid, play-cusp    the half-plane's line brought upright; a cusp that lies ahead gone round
//   play-swipe, play-resync                 a swipe that turns it; the line taken again after a hand, or another path
//   play-meters                             its motion measured, and its headings compared, for the record
//
// `deps` is the page as Play needs it (page-play.js): read when it is called for, and what a page does not have it leaves out.

import { isHalfPlane } from './plan-pattern.js';
import { PLAY_RISE_MS, slideTime } from './play.js';
import { pathCan } from './play-path.js';
import { UPRIGHT } from './play-line.js';
import { lineAt } from './play-keep.js';
import { inv } from './hyp.js';
import { cuspDepth, encode } from './model.js';
import { createPlayState, goingSlide, slideOf } from './play-state.js';
import { rideLine, rideSummary } from './play-ride.js';
import { createPlayView, tiltOf } from './play-view.js';
import { createPlayWeave } from './play-weave.js';
import { createPlayCusp } from './play-cusp.js';
import { createOwnLine } from './play-own-line.js';
import { createPlayIso } from './play-iso.js';
import { createWayPicks } from './play-way-near.js';
import { createPlayWays } from './play-ways.js';
import { createWayMatrix } from './play-way-matrix.js';
import { createWayLine } from './play-way-line.js';
import { createPlayDial } from './play-dial.js';
import { createPlayMeters } from './play-meters.js';
import { createPlayCarry } from './play-carry.js';
import { createPlayLaps } from './play-laps.js';
import { createPlayBlend, smooth } from './play-blend.js';
import { createPlayLead, coasting } from './play-lead.js';
import { createPlayStep } from './play-step.js';
import { createPlayAvoid } from './play-avoid.js';
import { createPlaySwipe, handOn } from './play-swipe.js';
import { createPlayResync } from './play-resync.js';
import { createPlayKeys } from './play-keys.js';
import { createPlayStop } from './play-stop.js';
import { createSetPath } from './play-set-path.js';
import { createPlayStart } from './play-start.js';
import { isSameWay, lengthOf, lineItself, lineTold, wayOf } from './play-told.js';

export function createPlayController(deps) {
  const state = createPlayState();
  const { getTcBase, getLitBase } = createPlayIso(deps.getPageBase);
  const view = createPlayView({ deps, state, getTcBase }), { goSpeed, paceNow, forgetLegs } = view;
  const weaves = createPlayWeave({ deps });
  const cusps = createPlayCusp(weaves);
  const { goLine, hasWarmLine, prewarmPlay } = createOwnLine({ deps, weaves });
  const picks = createWayPicks({ deps, view, weaves, getTcBase });
  const { buildOrbifoldWays, pathWays } = createPlayWays({ deps, view, weaves, getTcBase });
  const { wayMatrix, placeMatrix, wayPlace, wayTarget, mirrorWay } = createWayMatrix({ deps, view, picks, getLitBase, buildOrbifoldWays });
  const { pathCtx, riemannizeLine, lineNow, lineOfPress, lineBack, leadsPast, dialCenter, isOnChosen } = createWayLine({ deps, state, view, weaves, picks, goLine, getTcBase, buildOrbifoldWays });
  const { pathLineTicks, pathTicks, ownDir, activeDir, pathDial } = createPlayDial({ deps, state, view, weaves, goLine, lineNow, lineOfPress, dialCenter, slideThere });
  const meters = createPlayMeters({ deps }), { watchMotion, finishMotion, measureMotion } = meters;
  const { ownStep, ride, carryTurn, reframe, carryPlay, leaveView } = createPlayCarry({ deps, state, view, isOnChosen });
  const { syncPaneRebase, lapFrom, relap, lapView } = createPlayLaps({ deps });
  const { startBlend, stepBlend } = createPlayBlend({ deps, ownStep, lapFrom });
  const { applyUhpLeadToPlay, stepLead } = createPlayLead({ deps, state, view, ownStep, lapFrom });
  const { playStep } = createPlayStep({ deps, state, view, ownStep, syncPaneRebase, lapFrom });
  const { lookAhead, stepAround } = createPlayAvoid({ cusps, goLine, lineNow, ownStep, playStep, startBlend, stepBlend, lapFrom });
  const { takeSwipe, steerLine, steerView, judgeSwipe } = createPlaySwipe({ deps, meters, view });
  const { seeNumbers, resync } = createPlayResync({ deps, state, view, weaves, cusps, meters, lineNow, lineOfPress, lapFrom, startBlend, applyUhpLeadToPlay });
  /** Play is on: it goes, or it waits for the pattern to be in sight. */
  const isOn = () => !!state.held || !!goingSlide(state);
  const seen = () => { const m = deps.page.view.m; return !!m && m.kind !== 'B' && deps.isShown2() && !deps.page.layout.decomposing && !(deps.isCovered && deps.isCovered()); };
  const canPlay = () => !deps.isStill() && seen();
  const { syncAnimPause, syncGo, setPrintPaused, togglePrintPaused, isPrintPaused, restAsleep } = createPlayKeys({ deps, isOn, isAimed: () => state.path.dir !== null });
  const { stopPlay, flushPendingStop, clearPlay, lineOn, tellAddress, stillPicture } = createPlayStop({ deps, state, view, meters, carryPlay, syncGo });
  const { getPath, setPath, aimAgain, asChosen } = createSetPath({ deps, state, view, pathCtx, seen, lineOfPress, lineBack, leadsPast, lapFrom, flushPendingStop, stillPicture, syncGo });
  const { goOn, playAt } = createPlayStart({ deps, state, view, cusps, meters, isOn, canPlay, stopPlay, stillPicture, lineNow, lineOfPress, lineAsTold, riemannizeLine, applyUhpLeadToPlay, syncGo });

  /**
   * The path's `line` as an address tells it (play-told.js): the copy of it that goes that way, or the very line there, `isItself`. (By three numbers alone, as Orbiflow Mini writes them, an angle says enough on a ball; and where nobody has chosen a way Mini goes one of its own in the
   * hyperbolic plane. There an angle means a line that lies near the middle, and between two centers often none does: a dot of Mini's dial leads from the one to the other, and until Wed 30 Dec 2026 every second view that it sent here in the middle of such a way went straight on, out of step)
   */
  function lineAsTold(m, line, { way, isItself }) {
    const { dir } = state.path, disc = deps.getDisc(), itself = () => view.freeFar(lineItself(m, line, way, { weaves, picks, orderAt: deps.orderAt }));
    if (isItself) return itself();
    if (m.kind === 'H' && typeof dir === 'number') { const its = line.len > 0 && isSameWay(wayOf(rideLine(line), m, disc), way) ? line : itself(); return its.len > 0 ? its : line; }
    return typeof dir === 'string' || m.kind === 'E' || (dir === null && m.kind === 'S') ? lineTold(m, line, way, disc, typeof dir === 'number') : line;
  }

  /** The slide that Play has, where the picture stands as that left it: null too for one that waits, and a hand has moved the picture meanwhile. */
  function slideThere() {
    const m = deps.page.view.m, { held } = state, isThere = held?.q && held.gone === deps.page.view.gone && (m?.kind === 'H' || held.q.viewWas?.every((v, i) => v === m.st.view[i]));
    return goingSlide(state) ?? (isThere ? held.q : null);
  }

  /**
   * The path for the page's address, { rate, dir }; and `way`, where Play goes along another line than a page opened there would take by these: a hand has carried it aside or turned it about, or a swipe has led off it (QUEUE.md, item 72, until Wed 30 Dec 2026: a reload took the nearest).
   * So a short address stays short. It is tried as that page will read it, where nothing goes yet. (By an angle alone it would go at the pace of a dot, and a ball that a swipe has led off a point goes five times as fast)
   */
  function pathTold() {
    const path = getPath(), byName = typeof path.dir === 'number' && state.chosen.byName, m = deps.page.view.m, { play, held } = state, isYetToGo = held && !held.q, q = slideThere() ?? (isYetToGo ? view.lineStopped(m) : null);
    const disc = deps.getDisc(), way = q && m && m.kind !== 'B' ? wayOf(q, m, disc) : null;
    // (a page that was opened on the Surface, by an address that has the word: no slide has set out yet)
    if (!way) return isYetToGo && state.told ? { ...path, ...state.told, byName } : path;
    if (byName) return { ...path, way, isItself: true, byName };
    const isIts = (line) => !!line && Math.abs(lengthOf(line) - lengthOf(q)) < 1e-5 && isSameWay(wayOf(rideLine(line), m, disc), way), had = { play, stoppedWay: state.stoppedWay };
    Object.assign(state, { play: null, stoppedWay: null });
    // (a cut between two mirrors lies in the pattern both ways round, and a page takes the one or the other by the tile from which the picture is told: a link along one of ∗|∗|∗ went back, now and then)
    const isEither = /^cut/.test(path.dir) && Object.values(m.st.cuts || {}).some((c) => c.arc !== undefined || c.halfFunnel !== undefined);
    try { const plain = lineNow(); return isIts(plain) && !isEither ? path : !(m.kind === 'H' && typeof path.dir === 'number') && isIts(lineAsTold(m, plain, { way })) ? { ...path, way } : { ...path, way, isItself: true }; } finally { Object.assign(state, had); }
  }

  function handOnPlay() {
    flushPendingStop();
    if (state.lastPlayHeading) state.lastPlayHeading.hadDrag = true;
    state.lastStoppedLine = state.told = null;
    const q = state.play;
    if (!q) { state.isPressed = false; return; }                             // (Reload has brought the picture home, and a hand has it elsewhere before Play sets out)
    q.hadDrag = true;
    if (q.kind !== 'go') { stopPlay(); return; }
    const m = deps.page.view.m;
    // (a hand that comes as the picture is led over to a way has it where it is: his word of 14 Dec. On a ball: play-carry.js)
    if (m?.kind !== 'S') q.over = null;
    if (m && m.kind === 'H') {
      // (the hand finds the slide on a line this far from the middle: ride asks, at each step the hand makes)
      if (!q.resync) { q.why = 'hand'; q.farWas = q.F && !q.lead ? lineAt(q.F, q.Fi).d : 0; }
      // The old target has moved. Drift out of its approach into the chart's own
      // upright slide while the hand is down. Release will choose from the new pose.
      if (q.lead && isHalfPlane(deps.page.view.chartKind)) {
        q.coast = coasting(q);
        q.rise = 0;
        q.F = q.lead.F1; q.Fi = inv(q.F);
        q.lead = null;
      }
      q.blend = null;
      q._probeSkip = 0;
      q.lap = null;
      q.anchor = null;
      q.resync = true;
    }
  }

  /** What was asked of Play, while it goes or waits: how far and how fast, where either was said. Null while it is off. */
  function asked() {
    const q = slideOf(state) || state.held;
    return q ? { until: q.until, speed: q.customV ? q.v : q.speed || 0 } : null;
  }
  /** The same, and `on`, the line that it goes along: for another chart of this very picture (takeUp). */
  function askedHere() {
    const all = asked(), q = slideThere(), m = deps.page.view.m, on = q && q.at === encode(m) && view.isOwnView(m) ? lineOn(q, m) : null;
    return all && on ? { ...all, on: { ...on, sig: q.at } } : all;
  }

  /** The slide that goes on, set aside as it stands. */
  function waitNow() {
    finishMotion(state.play);
    state.held = { q: state.play, gone: deps.page.view.gone, ...asked() };
    state.play = null;
  }

  /** What is in sight may have changed (the pane in front, the book over it): Play waits while the pattern is not, and goes on when it is. */
  function sightChanged() {
    if (!seen()) { if (goingSlide(state) && !deps.page.layout.decomposing) waitNow(); return; }
    if (!state.held) return;
    const h = state.held;
    state.held = null;
    if (!h.q) { goOn(true, h.until, h.speed); return; }
    const q = state.play = h.q;
    q.rise = 0; q.coast = null; q.lastS = null; forgetLegs(q);               // (it stood still: it takes up its pace as any start does)
    // (a hand has slid the hyperbolic plane meanwhile, on what Unfold has laid open: the line of its way is another place of the pattern by now, and one is chosen anew, as after any hand.
    //  A flat or a round slide sees that by itself: play-carry.js, carryPlay)
    if (q.kind === 'go' && deps.page.view.m.kind === 'H' && h.gone !== deps.page.view.gone) Object.assign(q, { resync: true, why: 'hand', slipped: true });
    watchMotion(q, 'start', isHalfPlane(deps.page.view.chartKind) ? tiltOf(deps) : 0);
    syncGo();
    deps.request();
  }

  /**
   * Play as it was asked for (asked), taken up again after a change of the page: another surface, another chart, an
   * address that says play=1. It goes on at once where the pattern is in sight, and waits for it where it is not.
   * Says whether it goes.
   */
  function takeUp({ until = Infinity, speed = 0, on = null } = {}) {
    const m = deps.page.view.m;
    if (deps.isStill() || deps.page.layout.decomposing || !m) return false;
    // (the disc and Klein's are two charts of one picture: where that has not moved, Play goes on along the very line. Until Wed 30 Dec 2026 it looked for one by the path's angle again, as an address does, and in two of five of the hyperbolic plane's rides from center to center found none, or another)
    if (on && on.sig === encode(m) && view.isOwnView(m)) state.lastStoppedLine = { ...on, viewKey: view.playViewKey(m) };
    if (seen()) return goOn(true, until, speed);
    state.held = { q: null, until, speed };
    syncGo();
    return false;
  }

  // Only the button (including Enter) and Space call this. A link and
  // automatic restarts also use goOn, but have no hand on the control.
  function toggleByHand() {
    const was = isOn();                                                       // (on, and waiting for the pattern to be in sight, too)
    if (was && deps.wokenByPress?.()) return;                                 // (the press woke the page, and Play goes on by that: play-keys.js)
    goOn();
    if (was !== isOn()) deps.getSkipLog()?.recordPlayControl?.();
  }

  // Space stops active plane Play (or a generator turn) first.
  // Once the plane is at rest, Space toggles pause/resume of animated prints
  // without starting plane Play.
  function pausePattern() {
    if (state.play) {
      if (!canPlay() || deps.wokenByPress?.()) return;
      if (state.play.kind === 'go') toggleByHand();
      else {
        stopPlay();
        const sl = deps.getSkipLog();
        sl?.recordAction('play-gen');
        sl?.recordPlayControl?.();
      }
      return;
    }
    togglePrintPaused();
  }

  /** A frame of the page: the ride goes on by it. → whether it goes on after it */
  function stepPlay(t, dtMs = NaN) {
    flushPendingStop();
    const q = state.play;
    if (!q) return false;
    if (!deps.isShown2() || deps.page.layout.decomposing) { if (q.kind === 'go' && !deps.page.layout.decomposing) waitNow(); else stopPlay(); return false; }
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, 100) : 1000 / 60;
    return q.kind === 'go' ? stepSlide(q, dt) : stepTurn(q, dt);
  }

  /** A slide's frame: what a hand has done to it, then its own step, then what the step has brought it to. */
  function stepSlide(q, dt) {
    const m = deps.page.view.m, chartKind = deps.page.view.chartKind;
    const now = { m, disc: deps.getDisc(), chartKind, isUhp: isHalfPlane(chartKind), uhpAngle: tiltOf(deps), dt };
    takeSwipe(q, now);
    seeNumbers(q, m);
    steerLine(q, now);
    resync(q, now);
    carryPlay(q);
    steerView(q, now);
    judgeSwipe(q, now);
    q.lastMs = dt;
    if (q.lead) { stepLead(q, dt); measureMotion(q, dt, true); return true; }
    const by = stretch(q, dt), isLed = !!q.over;
    if (!(by > 0)) { stopPlay(); return false; }
    lookAhead(q, now);
    if (q.blend ? stepBlend(q, dt, by) : playStep(q, by)) q.blocked = 0;
    else if (!stepAround(q, now, by)) {
      // (a hand, or what it threw, may still press the picture into a cusp or a funnel, where no line leads on: Play waits, and takes one anew from where that comes to rest. It went out by itself after seven of
      // eight flicks on fff)
      if (!handOn(now.disc)) { stopPlay(); return false; }
      q.blocked = 0; q.resync = true; q.why = 'blocked';
      return true;
    }
    measureMotion(q, dt, false, m.kind === 'H' ? 0 : by);
    q.done += by;
    if (q.orbit || q.spin || (q.horo && m.kind === 'H') || (m.kind === 'S' && !q.pan)) {
      q.orbitAng = (q.orbitAng || 0) + (q.sense || 1) * by;
    }
    if (q.descent && !q.resync && cuspDepth(m) <= UPRIGHT.DEEP - 0.25) {
      q.descent = false;
      q.resync = true;
      q.why = 'descent';
    }
    if (q.lap) relap(q, by);
    lapView(q, m);
    leaveView(q, m);
    // (the address was written as the dot was pressed, with the picture beside its line yet; or as the hand had let go, and what a swipe has led to is known once the picture rests. Where no hand is, a cusp on the way leads Play from one line to the next every few seconds, and that is told once, as the name goes
    // out: a browser draws its bar anew for each address, and the motion pays for it, page-url.js. What the bar has is written anew as the page is left)
    if ((isLed && !q.over) || (q.named !== undefined && q.named !== q.said)) { q.said = q.named; tellAddress(); }
    if (q.done >= q.until) { stopPlay(); return false; }
    if (!(Math.abs(deps.page.view.gone[8]) < 1e9)) deps.resetGone();
    return true;
  }

  /** How far a slide goes in a frame: at its pace, which it gathers from rest, and which the picture's scale may have changed. */
  function stretch(q, dt) {
    let stride = dt;
    if (q.rise < PLAY_RISE_MS) {
      stride = slideTime(q.rise + dt) - slideTime(q.rise);
      q.rise += dt;
    }
    if (!q.customV) {
      const wantV = paceNow(q, dt, !q.resync && !q.blend && !q.steered && !handOn(deps.getDisc()));
      if (wantV > 0 && Math.abs(wantV / q.v - 1) > 1e-6) { q.v = wantV; q.plan = null; }   // (a part of itself: ten thousand million times in on Riemann's sphere all of it is 2e-11)
    }
    return Math.min((q.v * stride) / 1000, q.until - q.done);
  }

  /** A frame of a turn that was tapped: eased from rest to rest. Where the page refuses it, it goes back the way it came. */
  function stepTurn(q, dt) {
    if (q.at !== encode(deps.page.view.m)) { stopPlay(); return false; }
    q.ms += dt;
    const { back } = q, u = Math.min(1, q.ms / (back ?? q).dur);
    const e = smooth(u);
    const want = back ? back.to + (back.from - back.to) * (1 - e) + back.speed * back.dur * u * (1 - u) ** 2 : q.total * e;
    const by = want - q.done;
    if (by !== 0) {
      if (playStep(q, by)) q.done = want;
      else if (back) { stopPlay(); return false; }
      else { q.back = { from: q.done, to: 0, speed: 0, dur: Math.max(260, 0.6 * q.ms) }; q.ms = 0; return true; }
    }
    if (u >= 1) { stopPlay(); return false; }
    return true;
  }
  /**
   * The turn q that a tap has begun is taken back, for that was the first of two on one place, and those are a zoom (two-taps.js): it slows down, and goes back to where it began, or on to where a turn before it about that mark was to end.
   * (Gone on with, it turned the whole picture about for four times as long as that came nearer; and under the prints that show their marks a third of the picture on his phone lies on one, of ∗642 four fifths.) Of two slow clicks more
   * than half of it may be made by the second: then its own end is the nearer one, where the pattern stands as it stood, and it goes on to that.
   */
  function takeBack(q) {
    if (!q || q !== state.play || q.kind === 'go' || q.back) return;
    const u = Math.min(1, q.ms / q.dur), to = q.left, far = Math.abs(q.done - to);
    if (q.total - q.done < far) return;
    q.back = { from: q.done, to, speed: (6 * q.total * u * (1 - u)) / q.dur, dur: Math.max(260, 0.6 * q.ms, (q.dur * far) / q.total) };
    q.ms = 0;
    deps.request();
  }

  return {
    getPlay: () => state.play,
    pausePattern, togglePrintPaused, setPrintPaused, isPrintPaused, syncAnimPause, restAsleep,
    clearPlay,
    isOn,
    isWaiting: () => !!state.held,
    asked,
    askedHere,
    sightChanged,
    takeUp,
    refreshSpeed: () => {
      if (!seen()) return;
      const q = slideOf(state);
      if (q && !q.customV) { forgetLegs(q); q.v = goSpeed(q); }
    },
    playSummary: () => (state.play ? rideSummary(state.play, deps.page.view.m?.kind) : null),
    /** Which way Play goes (play-told.js, wayOf), or will as soon as the pattern is in sight: on the Surface it waits, and where the page was opened there no slide has set out yet, and the address has said the way. */
    wayNow: () => { const q = slideThere(); return q ? wayOf(q, deps.page.view.m, deps.getDisc()) : (state.held && !state.held.q && state.told?.way) || null; },
    goLine,
    getPath,
    /** The path's `dir` as he chose it, whatever a hand has made of it since: where Reload leads (page-places.js, centreOnWay). */
    chosenDir: () => state.chosen.dir,
    pathTold,
    setPath,
    aimAgain,
    asChosen,
    pathCan: () => pathCan(pathCtx(false)),
    pathTicks,
    pathLineTicks,
    pathWays,
    wayMatrix,
    placeMatrix,
    wayPlace,
    wayTarget,
    mirrorWay,
    pathDial,
    ownDir,
    activeDir,
    hasWarmLine,
    prewarmPlay,
    goSpeed,
    goOn,
    toggleByHand,
    playAt,
    takeBack,
    lapFrom,
    relap,
    stepLead,
    playStep,
    handOnPlay,
    ride,
    carryTurn,
    reframe,
    carryPlay,
    stopPlay,
    stepPlay,
    syncGo,
  };
}
