// play-controller.js — Continuous geodesic/axial Play animation (`goOn`, `goLine`, `stepPlay`,
// `relap`, `handOnPlay`, `carryPlay`, `playAt`) extracted cleanly from `page.js`.

import { isHalfPlane } from './plan-pattern.js';
import { PLAY_RISE_MS, slideTime } from './play.js';
import { applyPath, normPath, pathCan, exactRate } from './play-path.js';
import { UPRIGHT } from './play-line.js';
import { lineAt } from './play-keep.js';
import { inv, I3 } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth, encode } from './model.js';
import { straightRim } from './chart.js';
import { PLAY } from './play-numbers.js';
import { createPlayState } from './play-state.js';
import { newSlide, newTurn, rideSummary } from './play-ride.js';
import { createPlayView } from './play-view.js';
import { createPlayWeave } from './play-weave.js';
import { createPlayCusp, nearCusp, runsTooDeep } from './play-cusp.js';
import { createOwnLine } from './play-own-line.js';
import { createPlayIso } from './play-iso.js';
import { createWayPicks } from './play-way-near.js';
import { createPlayWays } from './play-ways.js';
import { createWayMatrix } from './play-way-matrix.js';
import { createWayLine } from './play-way-line.js';
import { createPlayDial } from './play-dial.js';
import { createPlayMeters, computePlayDirDeg, playAngleDeltaDeg } from './play-meters.js';
import { createPlayCarry } from './play-carry.js';
import { createPlayLaps } from './play-laps.js';
import { createPlayBlend } from './play-blend.js';
import { createPlayLead, coasting } from './play-lead.js';
import { createPlayStep } from './play-step.js';
import { createPlayAvoid } from './play-avoid.js';
import { createPlaySwipe, letGoSwipe } from './play-swipe.js';
import { createPlayResync } from './play-resync.js';
import { createPlayKeys } from './play-keys.js';

/**
 * Create the Play controller managing continuous geodesic/spherical/Euclidean Play & tapped turns.
 */
export function createPlayController(deps) {
  const state = createPlayState();
  const view = createPlayView({ deps, state }), { playViewKey, riemannViewOf, playPoseSig, goSpeed } = view;
  const weaves = createPlayWeave({ deps }), { pathDirs, hypLineDirs } = weaves;
  const cusps = createPlayCusp(weaves);
  const { goLine, hasWarmLine, prewarmPlay } = createOwnLine({ deps, weaves });
  const { getTcBase } = createPlayIso();
  const picks = createWayPicks({ deps, playPoseSig, getTcBase });
  const { buildOrbifoldWays, pathWays } = createPlayWays({ deps, weaves, playViewKey, getTcBase });
  const { wayMatrix, placeMatrix, wayPlace, wayTarget } = createWayMatrix({ deps, weaves, picks, getTcBase, buildOrbifoldWays });
  const { pathCtx, riemannizeLine, lineNow } = createWayLine({ deps, state, weaves, picks, goLine, riemannViewOf, getTcBase, buildOrbifoldWays });
  const { computeDialData, pathLineTicks, pathTicks } = createPlayDial({ deps, playViewKey, playPoseSig, pathDirs, hypLineDirs });
  const isOn = () => !!state.held || (!!state.play && state.play.kind === 'go');
  const meters = createPlayMeters({ deps }), { watchMotion, finishMotion, measureMotion } = meters;
  const { ownStep, ride, carryPlay, leaveView } = createPlayCarry({ deps, state, riemannViewOf });
  const { syncPaneRebase, lapFrom, relap, lapView } = createPlayLaps({ deps });
  const { startBlend, stepBlend } = createPlayBlend({ deps, ownStep, lapFrom });
  const { applyUhpLeadToPlay, stepLead } = createPlayLead({ deps, state, view, ownStep, lapFrom });
  const { playStep } = createPlayStep({ deps, state, view, ownStep, syncPaneRebase });
  const { lookAhead, stepAround } = createPlayAvoid({ deps, cusps, goLine, lineNow, ownStep, playStep, startBlend, stepBlend, lapFrom });
  const { takeSwipe, steerLine, steerView, judgeSwipe } = createPlaySwipe({ deps, meters });
  const { seeNumbers, resync } = createPlayResync({ deps, state, view, weaves, cusps, meters, lineNow, lapFrom, startBlend, applyUhpLeadToPlay });
  const { syncAnimPause, syncGo, setPrintPaused, togglePrintPaused, isPrintPaused } = createPlayKeys({ deps, isOn });
  const seen = () => { const m = deps.page.view.m; return !!m && m.kind !== 'B' && deps.isShown2() && !deps.page.layout.decomposing && !(deps.isCovered && deps.isCovered()); };
  const flushPendingStop = () => {
    const fn = state.pendingStop;
    state.pendingStop = null;
    if (fn) fn();
  };
  /** A hyperbolic line turned round: the same line, gone along the other way (play-path.js, applyPath). */
  const turnedRound = (line) => applyPath({ F: line.F, Fi: line.Fi || inv(line.F), len: line.len }, { rate: -1, dir: null }, { kind: 'H' });
  const getPath = () => ({ rate: state.path.rate, dir: state.path.dir });
  /** Set Play's path. A slide that goes on takes it at once: its pace now, its line when the picture is at rest. */
  function setPath(p, quiet = false) {
    const next = normPath(p);
    if (next.rate === state.path.rate && next.dir === state.path.dir) return false;
    // (what of a path changes the line itself: its sense, where the picture can be turned round, and the selected
    // direction/trajectory. A pace alone is the same line gone along faster or slower.)
    const can = pathCan(pathCtx(false));
    const prevRate = state.path.rate;
    const turned = (can.reverse || (deps.page.view.m?.kind === 'H' && isHalfPlane(deps.page.view.chartKind) && next.dir !== null)) && (next.rate < 0) !== (state.path.rate < 0);
    const aimed = can.dir && next.dir !== state.path.dir;
    state.path = next;
    // The line of a stop (a hyperbolic surface's) is kept: turned round where the path now goes the other way.
    // Until Wed 9 Dec 2026 any change of the path let it go, and so did every pace but the page's own (goOn): at
    // four times, or after the pace's slider had been touched, 433 set out another way at each press. His note of
    // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".
    flushPendingStop();
    if (aimed) state.lastStoppedLine = null;
    else if (state.lastStoppedLine && turned) state.lastStoppedLine = { ...state.lastStoppedLine, ...turnedRound(state.lastStoppedLine) };
    // (a heading the visitor has changed himself is no flip for the record of Play's headings)
    if (state.lastPlayHeading && (turned || aimed)) state.lastPlayHeading.dirDeg = null;
    const q = state.play && state.play.kind === 'go' ? state.play : state.held ? state.held.q : null;       // (a slide that waits takes it too)
    if (q) {
      if (!q.customV) {
        if (seen()) q.v = goSpeed(q);
        else if (Math.abs(exactRate(prevRate)) > 0 && q.v > 0) q.v = q.v * (Math.abs(exactRate(next.rate)) / Math.abs(exactRate(prevRate)));
      }
      const m = deps.page.view.m;
      if (m && m.kind === 'H' && q.F && q.len > 0 && !q.lead && !q.blend && !q.resync && !aimed) {
        // (a hyperbolic slide that goes on keeps its line too: it looked for one anew at every change, which on 433
        // was another line as soon as a stop had told the picture from another tile)
        if (turned) {
          const r = turnedRound(q);
          q.F = r.F; q.Fi = r.Fi;
          q.dirDeg = computePlayDirDeg(q, m.kind);
          lapFrom(q);
        }
      } else if (m && m.kind === 'H' && (q.horo || q.orbit) && turned && !aimed && !q.resync) {
        q.sense = -(q.sense || 1);
        q.plan = null;
        q.anchor = null;
        q.dirDeg = computePlayDirDeg(q, m.kind);
        if (q.horo && q.len > 0) lapFrom(q);
      } else if (m && m.kind === 'E' && (q.spin || q.orbit) && turned && !aimed && !q.resync) {
        q.sense = -(q.sense || 1);
        if (q.axis) q.axis = q.axis.map((v) => -v + 0);
        q.plan = null;
      } else if (m && m.kind === 'E' && q.axis && !turned && !aimed) {
        q.plan = null;
      } else {
        if (aimed) {
          q.lead = null;
          q.blend = null;
          q.coast = null;
          letGoSwipe(q);
          q.slipped = false;
          q.plan = null;
        }
        q.lap = null;
        q.anchor = null;
        q.resync = true;
        q.why = 'path';                                                      // (the line as the path now has it, whichever way the slide was going)
      }
    }
    if (!quiet) { deps.address(); deps.request(); }
    return true;
  }

  function stopPlay() {
    flushPendingStop();
    // (a slide that waits stops as one that goes does: its line is kept for the next press)
    if (state.held) { state.play = state.held.q; state.held = null; if (!state.play) { syncGo(); if (deps.deferAddress) deps.deferAddress(); else deps.address(); return; } }
    if (!state.play) return;
    const prevPlay = state.play;
    finishMotion(prevPlay);
    const m = deps.page.view.m;
    state.play = null;
    if (m && m.kind === 'E' && m.euclid) deps.fenceFlat();
    // (the picture is settled before the line is kept: it is then told from the tile under its middle, other numbers
    // for the same picture, and those are the numbers it rests with)
    deps.settleAll();
    if (prevPlay.kind === 'go' && m) {
      const liveDir = computePlayDirDeg(prevPlay, m.kind);
      const vk = playViewKey(m);
      const ps = playPoseSig(m);
      state.lastPlayHeading = {
        viewKey: vk,
        viewSigAtStop: ps,
        dirDeg: liveDir !== null ? liveDir : (prevPlay.dirDeg ?? null),
        hadDrag: !!prevPlay.hadDrag,
      };
      if (m.kind === 'H' && prevPlay.F && !prevPlay.hadDrag) {
        // (the line is one of the screen's: it holds for as long as the picture has not moved. What says so is the
        // page's record of the picture's motion, which only a motion changes. Until Wed 9 Dec 2026 it was the
        // picture's own numbers, root and view, read before the stop settled them: on 433 every stop told the
        // picture from another tile, the line was let go, and the next press looked for a line anew. His note of
        // Tue 8 Dec 2026, 13:35: "Every time I press play and stop, it starts scrolling in a different direction".)
        state.lastStoppedLine = {
          dir: state.path.dir,
          viewKey: vk,
          gone: deps.page.view.gone.slice(),
          F: (prevPlay.lead?.prev || prevPlay.F).slice(),
          Fi: inv(prevPlay.lead?.prev || prevPlay.F),
          len: prevPlay.len || 0,
          genLen: prevPlay.genLen || 0,
          lockKind: prevPlay.lockKind || null,
        };
      } else {
        state.lastStoppedLine = null;
      }
    } else {
      state.lastStoppedLine = null;
    }
    syncGo();
    const finishStop = (fromTick) => {
      if (!fromTick) deps.panePush(false);
      deps.refreshPreview();
      deps.fluidMarkDirty();
      deps.markDirty2();
      deps.request();
      if (deps.deferAddress) deps.deferAddress();
      else deps.address();
    };
    if (!deps.page.hand.inTick && deps.deferStop) {
      state.pendingStop = () => {
        deps.panePush(false);
        deps.refreshPreview();
        deps.fluidMarkDirty();
        deps.markDirty2();
        if (deps.deferAddress) deps.deferAddress();
        else deps.address();
      };
      deps.markDirty2();
      deps.request();
      return;
    }
    finishStop(deps.page.hand.inTick);
  }

  function handOnPlay() {
    flushPendingStop();
    if (state.lastPlayHeading) state.lastPlayHeading.hadDrag = true;
    state.lastStoppedLine = null;
    if (!state.play) return;
    state.play.hadDrag = true;
    if (state.play.kind !== 'go') { stopPlay(); return; }
    const m = deps.page.view.m;
    if (m && m.kind === 'H') {
      // (the hand finds the slide on a line this far from the middle: ride asks, at each step the hand makes)
      if (!state.play.resync) { state.play.why = 'hand'; state.play.farWas = state.play.F && !state.play.lead ? lineAt(state.play.F, state.play.Fi).d : 0; }
      // The old target has moved. Drift out of its approach into the chart's own
      // upright slide while the hand is down. Release will choose from the new pose.
      if (state.play.lead && isHalfPlane(deps.page.view.chartKind)) {
        state.play.coast = coasting(state.play);
        state.play.rise = 0;
        state.play.F = state.play.lead.F1; state.play.Fi = inv(state.play.F);
        state.play.lead = null;
      }
      state.play.blend = null;
      state.play._probeSkip = 0;
      state.play.lap = null;
      state.play.anchor = null;
      state.play.resync = true;
    }
  }

  /** What was asked of Play, while it goes or waits: how far and how fast, where either was said. Null while it is off. */
  function asked() {
    const q = state.play && state.play.kind === 'go' ? state.play : state.held ? state.held.q || state.held : null;
    return q ? { until: q.until, speed: q.customV ? q.v : q.speed || 0 } : null;
  }

  /** The slide that goes on, set aside as it stands. */
  function waitNow() {
    finishMotion(state.play);
    state.held = { q: state.play, ...asked() };
    state.play = null;
  }

  /** What is in sight may have changed (page.js: the pane in front, the book over it): Play waits while the pattern is not, and goes on when it is. */
  function sightChanged() {
    if (!seen()) { if (state.play && state.play.kind === 'go' && !deps.page.layout.decomposing) waitNow(); return; }
    if (!state.held) return;
    const h = state.held;
    state.held = null;
    if (!h.q) { goOn(true, h.until, h.speed); return; }
    state.play = h.q;
    state.play.rise = 0; state.play.coast = null; state.play.lastS = null;                      // (it stood still: it takes up its pace as any start does)
    watchMotion(state.play, 'start', isHalfPlane(deps.page.view.chartKind) ? deps.page.view.uhpAngle : 0);
    syncGo();
    deps.request();
  }

  /**
   * Play as it was asked for (asked), taken up again after a change of the page: another surface, another chart, an
   * address that says play=1. It goes on at once where the pattern is in sight, and waits for it where it is not.
   * Says whether it goes.
   */
  function takeUp({ until = Infinity, speed = 0 } = {}) {
    if (deps.isStill() || deps.page.layout.decomposing || !deps.page.view.m) return false;
    if (seen()) return goOn(true, until, speed);
    state.held = { q: null, until, speed };
    syncGo();
    return false;
  }

  const canPlay = () => !deps.isStill() && seen();

  // Only the button (including Enter) and Space call this. A link and
  // automatic restarts also use goOn, but have no hand on the control.
  function toggleByHand() {
    const was = isOn();                                                       // (on, and waiting for the pattern to be in sight, too)
    goOn();
    if (was !== isOn()) deps.getSkipLog()?.recordPlayControl?.();
  }

  // Space stops active plane Play (or a generator turn) first.
  // Once the plane is at rest, Space toggles pause/resume of animated prints
  // without starting plane Play.
  function pausePattern() {
    if (state.play) {
      if (!canPlay()) return;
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

  function goOn(on = !isOn(), until = Infinity, speed = 0) {
    if (!on) {
      if (isOn()) {
        stopPlay();
        const slOff = deps.getSkipLog();
        if (slOff && typeof slOff.recordEvent === 'function') slOff.recordEvent('play', { to: 'off' });
      }
      return false;
    }
    const m = deps.page.view.m;
    if (!canPlay()) return false;
    const startedAt = performance.now();
    stopPlay();
    deps.clearGlide();
    deps.unslide();
    const disc = deps.getDisc();
    if (disc) disc.stop();
    deps.finishMoves();
    let line = null;
    const stopVk = playViewKey(m);
    // (the line Play stopped on is taken up again where the surface, the chart and the picture are what they were:
    // the picture has not moved if the page's record of its motion is the one of the stop, number for number)
    const goneNow = deps.page.view.gone;
    if (
      m.kind === 'H'
      && state.lastStoppedLine
      && state.lastStoppedLine.dir === state.path.dir
      && state.lastStoppedLine.viewKey === stopVk
      && state.lastStoppedLine.gone.every((v, i) => v === goneNow[i])
      && !(state.lastPlayHeading && state.lastPlayHeading.hadDrag)
    ) {
      line = {
        F: state.lastStoppedLine.F.slice(),
        Fi: state.lastStoppedLine.Fi.slice(),
        len: state.lastStoppedLine.len,
        genLen: state.lastStoppedLine.genLen || 0,
        lockKind: state.lastStoppedLine.lockKind || null,
      };
    }
    state.lastStoppedLine = null;
    if (!line) line = lineNow() || (m.kind === 'H' ? { F: I3.slice(), Fi: I3.slice(), len: 0 } : riemannizeLine({ t: [-1, 0], len: 0 }, m));
    const chartKind = deps.page.view.chartKind;
    const uhpAngle = deps.page.view.uhpAngle;
    if (m.kind === 'H' && !straightRim(chartKind) && cusped(m.st) && line.F) {
      const depth = cuspDepth(m);
      if (nearCusp(depth) && runsTooDeep(m, line, depth)) line = cusps.pickCuspSafeLine(m, line.F) || line;
    }
    const customV = speed > 0 && Number.isFinite(speed);
    state.play = newSlide(line, m, {
      until,
      v: customV ? speed : goSpeed(line),
      customV,
      riemannView: m.kind === 'E' && line.axis ? (riemannViewOf()?.slice() || null) : null,
    });
    if (m.kind === 'H') applyUhpLeadToPlay(state.play, line.F, line.len, chartKind, uhpAngle);
    watchMotion(state.play, 'start', isHalfPlane(chartKind) ? uhpAngle : 0);
    const dirDeg = computePlayDirDeg(state.play, m.kind);
    state.play.dirDeg = dirDeg;
    const nextViewKey = playViewKey(m);
    const nextPoseSig = playPoseSig(m);
    const sl = deps.getSkipLog();
    if (
      state.lastPlayHeading
      && state.lastPlayHeading.viewKey === nextViewKey
      && state.lastPlayHeading.viewSigAtStop === nextPoseSig
      && !state.lastPlayHeading.hadDrag
      && state.lastPlayHeading.dirDeg !== null
      && dirDeg !== null
    ) {
      const deltaDeg = Math.round(playAngleDeltaDeg(state.lastPlayHeading.dirDeg, dirDeg) * 10) / 10;
      if (deltaDeg > 20) {
        const flipDetail = { prevDirDeg: state.lastPlayHeading.dirDeg, nextDirDeg: dirDeg, deltaDeg };
        if (sl && typeof sl.recordEvent === 'function') sl.recordEvent('play-dir-flip', flipDetail);
        if (typeof deps.onPlayDirFlip === 'function') deps.onPlayDirFlip(flipDetail);
      }
    }
    state.lastPlayHeading = { viewKey: nextViewKey, viewSigAtStop: null, dirDeg, hadDrag: false };
    if (sl && typeof sl.recordEvent === 'function') {
      sl.recordEvent('play', { to: 'on', startedAt, v: Number(state.play.v.toFixed(3)), ...(dirDeg !== null ? { dirDeg } : {}) });
    } else if (sl) sl.recordAction('play');
    syncGo();
    deps.address();
    deps.request();
    return true;
  }

  function playAt(p, unit) {
    const hit = deps.playable(p, unit);
    if (!hit) return false;
    const sl = deps.getSkipLog();
    sl?.recordAction('play-gen');
    sl?.recordPlayControl?.();
    deps.clearGlide();
    deps.unslide();
    const disc = deps.getDisc();
    if (disc) disc.stop();
    const dur = Math.min(PLAY.MS[3], PLAY.MS[0] + PLAY.MS[1] * (hit.kind === 'turn' ? hit.total / Math.PI : 0.25) + PLAY.MS[2] * hit.swing);
    state.play = newTurn(hit, deps.page.view.m, dur);
    syncGo();
    deps.request();
    return true;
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
    const now = { m, disc: deps.getDisc(), chartKind, isUhp: isHalfPlane(chartKind), uhpAngle: deps.page.view.uhpAngle, dt };
    takeSwipe(q, now);
    seeNumbers(q, m);
    steerLine(q, now);
    resync(q, now);
    carryPlay(q);
    steerView(q, now);
    judgeSwipe(q, now);
    q.lastMs = dt;
    if (q.lead) { stepLead(q, dt); measureMotion(q, dt, true); return true; }
    const by = stretch(q, dt);
    if (!(by > 0)) { stopPlay(); return false; }
    lookAhead(q, now);
    if (q.blend ? stepBlend(q, dt, by) : playStep(q, by)) q.blocked = 0;
    else if (!stepAround(q, now, by)) { stopPlay(); return false; }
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
      const wantV = goSpeed(q);
      if (wantV > 0 && Math.abs(wantV - q.v) > 1e-9) { q.v = wantV; q.plan = null; }
    }
    return Math.min((q.v * stride) / 1000, q.until - q.done);
  }

  /** A frame of a turn that was tapped: eased from rest to rest. Where the page refuses it, it goes back the way it came. */
  function stepTurn(q, dt) {
    if (q.at !== encode(deps.page.view.m)) { stopPlay(); return false; }
    q.ms += dt;
    const u = Math.min(1, q.ms / (q.back ? q.back.dur : q.dur));
    const e = u * u * (3 - 2 * u);
    const want = q.back ? q.back.from * (1 - e) : q.total * e;
    const by = want - q.done;
    if (by !== 0) {
      if (playStep(q, by)) q.done = want;
      else if (q.back) { stopPlay(); return false; }
      else { q.back = { from: q.done, dur: Math.max(260, 0.6 * q.ms) }; q.ms = 0; return true; }
    }
    if (u >= 1) { stopPlay(); return false; }
    return true;
  }

  return {
    getPlay: () => state.play,
    pausePattern, togglePrintPaused, setPrintPaused, isPrintPaused, syncAnimPause,
    clearPlay: () => { state.pendingStop = null; state.play = null; state.held = null; state.lastStoppedLine = null; },
    /** Play is on: it goes, or it waits for the pattern to be in sight. */
    isOn,
    isWaiting: () => !!state.held,
    asked,
    sightChanged,
    takeUp,
    refreshSpeed: () => {
      if (!seen()) return;
      const q = state.play && state.play.kind === 'go' ? state.play : state.held ? state.held.q : null;
      if (q && !q.customV) q.v = goSpeed(q);
    },
    playSummary: () => (state.play ? rideSummary(state.play, deps.page.view.m?.kind) : null),
    goLine,
    getPath,
    setPath,
    pathCan: () => pathCan(pathCtx(false)),
    pathTicks,
    pathLineTicks,
    pathWays,
    wayMatrix,
    placeMatrix,
    wayPlace,
    wayTarget,
    pathDial: () => {
      const m = deps.page.view.m;
      const d = computeDialData(m);
      const q = state.play && state.play.kind === 'go' && !state.play.resync ? state.play : lineNow();
      const ownDeg = computePlayDirDeg({ kind: 'go', ...goLine() }, m?.kind);
      const activeDeg = computePlayDirDeg({ kind: 'go', ...q }, m?.kind);
      const orbitDeg = state.play && state.play.kind === 'go' ? -(((state.play.orbitAng || 0) * 180) / Math.PI) : 0;
      return {
        ticks: d.ticks,
        lineTicks: d.lineTicks,
        tickPoints: d.tickPoints,
        ownDir: ownDeg,
        activeDir: activeDeg,
        orbitDeg,
      };
    },
    ownDir: () => computePlayDirDeg({ kind: 'go', ...goLine() }, deps.page.view.m?.kind),
    activeDir: () => {
      const m = deps.page.view.m;
      const q = state.play && state.play.kind === 'go' && !state.play.resync ? state.play : lineNow();
      return computePlayDirDeg({ kind: 'go', ...q }, m?.kind);
    },
    hasWarmLine,
    prewarmPlay,
    goSpeed,
    goOn,
    toggleByHand,
    playAt,
    lapFrom,
    relap,
    stepLead,
    playStep,
    handOnPlay,
    ride,
    carryPlay,
    stopPlay,
    stepPlay,
    syncGo,
  };
}
