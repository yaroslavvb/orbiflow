// play-controller.js — Continuous geodesic/axial Play animation (`goOn`, `goLine`, `stepPlay`,
// `relap`, `handOnPlay`, `carryPlay`, `playAt`) extracted cleanly from `page.js`.

import { isHalfPlane } from './plan-pattern.js';
import { PLAY_RISE_MS, slideTime } from './play.js';
import { createPlayState } from './play-state.js';
import { findLocalPatternLine, frameOfLine, UPRIGHT } from './play-line.js';
import { applyPath, normPath, pathCan, exactRate } from './play-path.js';
import { lineAt, flowAt, refoot, inSenseOf } from './play-keep.js';
import { inv, I3, frameAt, ORIGIN, unitPt, dist, straightStep, partStep } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth, encode, pan } from './model.js';
import { straightRim } from './chart.js';
import { modelOfEuclid } from './euclidean.js';
import { modelOf as modelOfFlat } from './flat.js';
import { createPlayCusp, probeLineCusp, needsCuspRedirect } from './play-cusp.js';
import { PLAY } from './play-numbers.js';
import { createOwnLine, uhpHighCuspLine } from './play-own-line.js';
import { createPlayView } from './play-view.js';
import { createPlayWeave } from './play-weave.js';
import { createPlayDial } from './play-dial.js';
import { createPlayIso } from './play-iso.js';
import { createWayLine } from './play-way-line.js';
import { createWayMatrix } from './play-way-matrix.js';
import { createWayPicks } from './play-way-near.js';
import { createPlayWays } from './play-ways.js';
import { createPlayBlend } from './play-blend.js';
import { createPlayCarry } from './play-carry.js';
import { createPlayKeys } from './play-keys.js';
import { createPlayLaps, orthonormalize3 } from './play-laps.js';
import { createPlayLead, coasting } from './play-lead.js';
import { createPlayMeters, computePlayDirDeg, playAngleDeltaDeg } from './play-meters.js';
import { createPlayStep } from './play-step.js';

/**
 * Create the Play controller managing continuous geodesic/spherical/Euclidean Play & tapped turns.
 */
export function createPlayController(deps) {
  const state = createPlayState();
  const { playViewKey, riemannViewOf, playPoseSig, inRing, ringKappaNow, playPxPerUnit, goSpeed } = createPlayView({ deps, state });
  const weaves = createPlayWeave({ deps }), { weaveNow, widerWeave, lineAlong, pathDirs, hypLineDirs } = weaves;
  const { pickCuspSafeLine, pickDirectedLine } = createPlayCusp({ weaveNow, widerWeave });
  const { goLine, hasWarmLine, prewarmPlay } = createOwnLine({ deps, weaveNow, widerWeave });
  const { getTcBase } = createPlayIso();
  const picks = createWayPicks({ deps, playPoseSig, getTcBase });
  const { buildOrbifoldWays, pathWays } = createPlayWays({ deps, playViewKey, getTcBase, weaveNow });
  const { wayMatrix, placeMatrix, wayPlace, wayTarget } = createWayMatrix({ deps, getTcBase, buildOrbifoldWays, weaveNow, picks });
  const { pathCtx, riemannizeLine, lineNow } = createWayLine({ deps, state, goLine, riemannViewOf, getTcBase, buildOrbifoldWays, weaves, picks });
  const { computeDialData, pathLineTicks, pathTicks } = createPlayDial({ deps, playViewKey, playPoseSig, pathDirs, hypLineDirs });
  const isOn = () => !!state.held || (!!state.play && state.play.kind === 'go');
  const { watchMotion, finishMotion, measureMotion, recordDirFlip, swipeDirDegFor } = createPlayMeters({ deps });
  const { ownStep, ride, carryPlay } = createPlayCarry({ deps, state, riemannViewOf });
  const { syncPaneRebase, lapFrom, relap } = createPlayLaps({ deps });
  const { startBlend, stepBlend } = createPlayBlend({ deps, ownStep, lapFrom });
  const { applyUhpLeadToPlay, stepLead } = createPlayLead({ deps, state, ownStep, lapFrom, playPxPerUnit });
  const { playStep } = createPlayStep({ deps, state, ownStep, syncPaneRebase, inRing, ringKappaNow });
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
          q.steered = false;
          q.swipeDir = null;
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
      const dNow = cuspDepth(m);
      if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45) {
        const dLine = lineAt(line.F, line.Fi || inv(line.F)).d;
        const probe = probeLineCusp(m, line.F);
        if (needsCuspRedirect(probe, dLine, dNow)) {
          const safe = pickCuspSafeLine(m, line.F);
          if (safe) line = safe;
        }
      }
    }
    const customV = speed > 0 && Number.isFinite(speed);
    state.play = {
      kind: 'go',
      F: line.F,
      Fi: line.Fi,
      t: line.t,
      axis: line.axis,
      spin: !!line.spin,
      pan: !!line.pan,
      horo: !!line.horo,
      X: line.X ? line.X.slice() : null,
      orbit: !!line.orbit,
      p: line.p ? line.p.slice() : null,
      orbitAt: line.orbitAt ? line.orbitAt.slice() : null,
      sense: line.sense || 1,
      len: line.len,
      genLen: line.genLen > 0 ? line.genLen : 0,
      lockKind: line.lockKind || null,
      anchor: null,
      done: 0,
      until: until > 0 ? until : Infinity,
      rise: 0,
      prepared: 0,
      v: customV ? speed : goSpeed(line),
      customV,
      at: encode(m),
      lead: null,
      blend: null,
      lap: null,
      laps: 0,
      resync: false,
      blocked: 0,
      viewWas: m.st && Array.isArray(m.st.view) ? m.st.view.slice() : null,
      riemannWas: m.kind === 'E' && line.axis ? (riemannViewOf()?.slice() || null) : null,
    };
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
    state.play = {
      kind: hit.kind,
      p: hit.p,
      X: hit.X,
      total: hit.total,
      done: 0,
      ms: 0,
      dur,
      back: null,
      at: encode(deps.page.view.m),
    };
    syncGo();
    deps.request();
    return true;
  }

  function stepPlay(t, dtMs = NaN) {
    flushPendingStop();
    const q = state.play;
    if (!q) return false;
    if (!deps.isShown2() || deps.page.layout.decomposing) { if (q.kind === 'go' && !deps.page.layout.decomposing) waitNow(); else stopPlay(); return false; }
    const m = deps.page.view.m;
    const curAt = encode(m);
    const disc = deps.getDisc();
    const chartKind = deps.page.view.chartKind;
    const isUhp = isHalfPlane(chartKind);
    const uhpAngle = deps.page.view.uhpAngle;
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, 100) : 1000 / 60;
    const STEER_TAU = 65;
    if (q.kind !== 'go') {
      if (q.at !== curAt) { stopPlay(); return false; }
    } else {
      const swInfo = disc && typeof disc.swipeInfo === 'function' ? disc.swipeInfo() : null;
      if (swInfo && swInfo.steering && swInfo.dir && swInfo.seq !== q.measuredSwipeSeq) {
        q.activeSwipe = { seq: swInfo.seq, dir: swInfo.dir.slice(), kind: swInfo.kind };
      }
      // Steer Play smoothly into a deliberate trackpad swipe or flick (n-1214-155443) across Disc, Klein,
      // Globe/Stereo/Projdisc/Lambert/Peirce, and Flat/Frieze charts, while preserving Mon 7 Dec keeping for zooms,
      // tiny pre-pinch slides, held positioning drags, and turns.
      if (swInfo && swInfo.steering && swInfo.dir && swInfo.seq !== q.handledSwipeSeq) {
        if (m.kind === 'H' && !isUhp && chartKind !== 'band' && !q.lead && q.resync && q.why === 'hand') {
          q.steered = true;
          q.swipeSeq = swInfo.seq;
          q.swipeDir = swInfo.dir.slice();
          q.slipped = false;
          q.plan = null;
        } else if (m.kind === 'S') {
          q.steered = true;
          q.swipeSeq = swInfo.seq;
          q.swipeDir = swInfo.dir.slice();
          q.plan = null;
        } else if (m.kind === 'E' && !q.spin && !q.axis) {
          if (deps.isFrieze(m)) {
            if (Math.abs(swInfo.dir[0]) >= 0.4) {
              q.t = [swInfo.dir[0] >= 0 ? 1 : -1, 0];
              q.handledSwipeSeq = swInfo.seq;
              q.plan = null;
            }
          } else if (q.t) {
            q.steered = true;
            q.swipeSeq = swInfo.seq;
            q.swipeDir = swInfo.dir.slice();
            q.plan = null;
          }
        }
      }
      if (q.at !== curAt) {
        q.at = curAt;
        q.lap = null;
        q.resync = true;
        q.why = 'numbers';                                                   // (another surface: its lines are other lines)
        q.steered = false;
        q.swipeDir = null;
      }
      // While a hyperbolic steering swipe or coast is still moving, smoothly turn q.F into swipeDir so Play moves
      // with the hand rather than fighting it or reverting during the 0.3 s filter drain.
      if (m.kind === 'H' && !isUhp && q.resync && q.steered && q.swipeDir && ((disc && disc.hasHand()) || (disc && disc.moving()))) {
        const fl = q.F ? flowAt(q.F, q.Fi || inv(q.F)) : q.swipeDir;
        const a0 = Math.atan2(fl[1], fl[0]), a1 = Math.atan2(q.swipeDir[1], q.swipeDir[0]);
        const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
        const a = a0 + da * (1 - Math.exp(-dt / STEER_TAU));
        q.F = frameAt(ORIGIN, [Math.cos(a), Math.sin(a), 0]);
        q.Fi = inv(q.F);
        q.lap = null;
        q.blend = null;
      }
      // A short drag can finish while the old approach is still braking. Finish
      // that change of velocity before starting another from the new location.
      if (q.resync && (q.why === 'path' || (!(q.coast && q.why === 'hand') && !(deps.page.hand.slideUntil > performance.now()) && !(disc && disc.hasHand()) && !(disc && disc.moving())))) {
        q.resync = false;
        const why = q.why || 'numbers';
        const prevDirDeg = why === 'hand' ? computePlayDirDeg(q, m.kind) : null;
        if (why === 'hand' || why === 'descent') {
          finishMotion(q);
          watchMotion(q, why, isUhp ? uhpAngle : 0, q.motion.last());
        }
        q.why = null;
        q.blend = null;
        // His note of Mon 7 Dec 2026, 19:46: "the thing was rotating, but I just zoomed in, zoomed out, and then
        // changed directions. That was unexpected." A hand that had moved the picture made the slide choose its line
        // anew, from nothing. In the disc and in Klein's disc it now stays on the line it was on, which rode along
        // with the picture (ride), unless the hand carried that line far from the middle and it slipped (play-keep.js),
        // or the hand gave a deliberate steering swipe (n-1214-155443).
        const flat = m.kind === 'H' && !isUhp;
        const steeredDir = flat && why === 'hand' && q.steered && q.swipeDir ? q.swipeDir : null;
        if (steeredDir) q.handledSwipeSeq = q.swipeSeq;
        q.steered = false;
        q.swipeDir = null;
        let blended = false;
        let kept = null;
        if (steeredDir) {
          q.slipped = false;
          const picked = pickDirectedLine(m, steeredDir);
          if (picked && picked.F) {
            q.anew = (q.anew || 0) + 1;
            const curFl = q.F ? flowAt(q.F, q.Fi || inv(q.F)) : steeredDir;
            const nxtFl = flowAt(picked.F, picked.Fi || inv(picked.F));
            const curA = Math.atan2(curFl[1], curFl[0]), nxtA = Math.atan2(nxtFl[1], nxtFl[0]);
            const diffDeg = (Math.abs(Math.atan2(Math.sin(nxtA - curA), Math.cos(nxtA - curA))) * 180) / Math.PI;
            if (diffDeg > 6) {
              // Keep hyperbolic blend travel <= ~0.18 units so parallel geodesics never diverge exponentially at x16.
              const blendDur = Math.max(45, Math.min(280, Math.round((0.18 / Math.max(0.45, q.v)) * 1000)));
              startBlend(q, picked, cuspDepth(m), blendDur);
              blended = true;
            } else {
              q.F = picked.F; q.Fi = picked.Fi; q.len = picked.len; q.lockKind = picked.lockKind || null; q.lead = null;
              lapFrom(q);
            }
          }
        } else {
          const rode = flat && why === 'hand' && !q.slipped && !q.lead && q.len > 0 ? refoot(q.F) : null;
          // (held to the pattern's own line where the carried one lies: a line carried along a long slide is known
          // less and less well. Where the page finds no such line, the carried one is taken as it is)
          let keptLock = null;
          if (rode) {
            if (q.lockKind) {
              const hit = findLocalPatternLine(m, rode.F, rode.Fi, q.lockKind, 0.02);
              if (hit) {
                const aligned = inSenseOf(frameOfLine(hit.n), rode.F);
                kept = { F: aligned.F, Fi: aligned.Fi, off: hit.err };
                keptLock = q.lockKind;
              }
            }
            if (!kept) kept = lineAlong(rode.F, q.len) || rode;
          }
          q.slipped = false;
          let line = kept ? null : lineNow();
          // (a line chosen anew goes the way the picture was going; one the path has just turned about goes as the
          // path says. In the half-plane the lead heads a closed line upward, and an open
          // descent must come down the cusp even if the picture had been heading up it)
          if (why !== 'path' && !isUhp && state.path.dir === null) line = inSenseOf(line, q.F);
          const cand = kept ? { F: kept.F, Fi: kept.Fi, len: q.len, lockKind: keptLock || q.lockKind || null } : line;
          if (flat && chartKind !== 'band' && !q.lead && cusped(m.st) && cand && cand.F) {
            const dNow = cuspDepth(m);
            const dLine = lineAt(cand.F, cand.Fi || inv(cand.F)).d;
            if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45 || dLine > PLAY.CUSP_FAR_LINE) {
              const probe = probeLineCusp(m, cand.F);
              if (needsCuspRedirect(probe, dLine, dNow)) {
                const safe = pickCuspSafeLine(m, q.F || cand.F);
                if (safe) {
                  if (kept) { q.kept = (q.kept || 0) + 1; q.off = kept.off >= 0 ? kept.off : -1; }
                  else q.anew = (q.anew || 0) + 1;
                  startBlend(q, safe, dNow);
                  blended = true;
                }
              } else if (why === 'hand' && !kept && q.F && dNow > PLAY.CUSP_AVOID_DEPTH - 0.45) {
                const f0 = flowAt(q.F, q.Fi || inv(q.F)), f1 = flowAt(cand.F, cand.Fi || inv(cand.F));
                const sp0 = Math.hypot(f0[0], f0[1]) || 1, sp1 = Math.hypot(f1[0], f1[1]) || 1;
                if ((f0[0] * f1[0] + f0[1] * f1[1]) / (sp0 * sp1) < 0.978) {
                  q.anew = (q.anew || 0) + 1;
                  startBlend(q, cand, dNow);
                  blended = true;
                }
              }
            }
          }
          if (!blended && kept) {
            q.F = kept.F; q.Fi = kept.Fi; q.lead = null; q.kept = (q.kept || 0) + 1;
            q.lockKind = keptLock || q.lockKind || null;
            q.off = kept.off >= 0 ? kept.off : -1;                              // (how far the carried line was from the pattern's; -1: none was found to hold it to)
            lapFrom(q);
          } else if (!blended && line) {
            q.anew = (q.anew || 0) + 1;
            q.F = line.F; q.Fi = line.Fi; q.t = line.t; q.axis = line.axis; q.spin = !!line.spin; q.pan = !!line.pan;
            q.horo = !!line.horo; q.X = line.X ? line.X.slice() : null;
            q.orbit = !!line.orbit; q.p = line.p ? line.p.slice() : null; q.orbitAt = line.orbitAt ? line.orbitAt.slice() : null;
            q.sense = line.sense || 1; q.len = line.len; q.genLen = line.genLen > 0 ? line.genLen : 0; q.lockKind = line.lockKind || null; q.anchor = null; q.plan = null;
            if (!q.customV) q.v = goSpeed(q);
            q.dirDeg = computePlayDirDeg(q, m.kind);
            if (m.kind === 'E' || m.kind === 'S') {
              const rv = m.kind === 'E' ? riemannViewOf() : null;
              q.riemannWas = rv ? rv.slice() : null;
              q.viewWas = m.st && Array.isArray(m.st.view) ? m.st.view.slice() : null;
              q.plan = null;
            }
            if (m.kind === 'H') applyUhpLeadToPlay(q, line.F, line.len, chartKind, uhpAngle, why === 'hand' || why === 'descent');
          }
        }
        // Principle 10 (n-1214-155443): count post-hand heading turns and post-swipe contradictions.
        if (why === 'hand' && !isUhp) {
          const nextDirDeg = q.blend
            ? computePlayDirDeg({ kind: 'go', F: q.blend.F1, Fi: q.blend.F1i }, m.kind)
            : computePlayDirDeg(q, m.kind);
          const swNow = q.activeSwipe;
          if (swNow) {
            q.measuredSwipeSeq = swNow.seq;
            q.activeSwipe = null;
            const handDirDeg = swipeDirDegFor(m, { ...swNow, steering: true });
            const flipped = recordDirFlip(q, handDirDeg, nextDirDeg, 'hand-swipe', { playPrevDirDeg: prevDirDeg, swipeKind: swNow.kind });
            if (!flipped && !q.blend && !q.lead && !blended) recordDirFlip(q, prevDirDeg, nextDirDeg, 'hand-resync');
          } else if (!q.blend && !q.lead && !blended && !kept) {
            recordDirFlip(q, prevDirDeg, nextDirDeg, 'hand-resync');
          }
        } else if (why === 'hand' && q.activeSwipe) {
          q.measuredSwipeSeq = q.activeSwipe.seq;
          q.activeSwipe = null;
        }
      }
    }
    if (q.kind === 'go') {
      carryPlay(q);
      // Smoothly steer Spherical and Euclidean Play into a deliberate swipe direction.
      if (m.kind !== 'H' && q.steered && q.swipeDir) {
        const resting = !(disc && disc.hasHand()) && !(disc && disc.moving());
        const f = 1 - Math.exp(-dt / STEER_TAU);
        if (m.kind === 'S' && q.pan && q.t) {
          const a0 = Math.atan2(q.t[1], q.t[0]), a1 = Math.atan2(q.swipeDir[1], q.swipeDir[0]);
          const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
          const a = a0 + da * f;
          q.t = [Math.cos(a), Math.sin(a)];
          q.plan = null;
          if (resting && Math.abs(da) < 0.05) {
            q.t = q.swipeDir.slice();
            q.handledSwipeSeq = q.swipeSeq;
            q.steered = false;
            q.swipeDir = null;
          }
        } else if (m.kind === 'S' && q.axis) {
          const tx = -q.swipeDir[1], ty = q.swipeDir[0], tz = 0;
          const ax = q.axis[0], ay = q.axis[1], az = q.axis[2];
          const dot = Math.max(-1, Math.min(1, ax * tx + ay * ty + az * tz));
          const ang = Math.acos(dot);
          let nx, ny, nz;
          if (dot < -0.99) {
            const stepA = Math.PI * f;
            nx = ax * Math.cos(stepA); ny = ay * Math.cos(stepA); nz = Math.sin(stepA);
          } else {
            nx = ax + (tx - ax) * f; ny = ay + (ty - ay) * f; nz = az + (tz - az) * f;
          }
          const nl = Math.hypot(nx, ny, nz) || 1;
          q.axis = [nx / nl, ny / nl, nz / nl];
          q.len = 2 * Math.PI;
          q.viewWas = m.st.view.slice();
          q.plan = null;
          if (resting && ang < 0.05) {
            q.axis = [tx, ty, 0];
            q.handledSwipeSeq = q.swipeSeq;
            q.steered = false;
            q.swipeDir = null;
          }
        } else if (m.kind === 'E' && !q.spin && q.t) {
          const a0 = Math.atan2(q.t[1], q.t[0]), a1 = Math.atan2(q.swipeDir[1], q.swipeDir[0]);
          const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
          const a = a0 + da * f;
          q.t = [Math.cos(a), Math.sin(a)];
          q.len = 0;
          q.viewWas = m.st.view.slice();
          q.plan = null;
          if (resting && Math.abs(da) < 0.05) {
            q.t = q.swipeDir.slice();
            q.handledSwipeSeq = q.swipeSeq;
            q.steered = false;
            q.swipeDir = null;
          }
        } else {
          q.steered = false;
          q.swipeDir = null;
        }
      }
      if (m.kind !== 'H' && q.activeSwipe && !q.steered && !(disc && disc.hasHand()) && !(disc && disc.moving())) {
        const swNow = q.activeSwipe;
        q.measuredSwipeSeq = swNow.seq;
        q.activeSwipe = null;
        if (!q.spin && !(m.kind === 'E' && q.axis)) {
          const handDirDeg = swipeDirDegFor(m, { ...swNow, steering: true });
          const nextDirDeg = computePlayDirDeg(q, m.kind);
          recordDirFlip(q, handDirDeg, nextDirDeg, 'hand-swipe', { swipeKind: swNow.kind });
        }
      }
      q.lastMs = dt;
      if (q.lead) { stepLead(q, dt); measureMotion(q, dt, true); return true; }
      let stride = dt;
      if (q.rise < PLAY_RISE_MS) {
        stride = slideTime(q.rise + dt) - slideTime(q.rise);
        q.rise += dt;
      }
      if (!q.customV) {
        const wantV = goSpeed(q);
        if (wantV > 0 && Math.abs(wantV - q.v) > 1e-9) { q.v = wantV; q.plan = null; }
      }
      const by = Math.min((q.v * stride) / 1000, q.until - q.done);
      if (!(by > 0)) { stopPlay(); return false; }
      if (m.kind === 'H' && !straightRim(chartKind) && !q.blend && q.F && cusped(m.st)) {
        const dNow = cuspDepth(m);
        if (dNow > PLAY.CUSP_AVOID_DEPTH - 0.45) {
          if (dNow > PLAY.CUSP_AVOID_DEPTH || !(q._probeSkip > 0)) {
            const probe = probeLineCusp(m, q.F);
            const dLine = lineAt(q.F, q.Fi || inv(q.F)).d;
            if (needsCuspRedirect(probe, dLine, dNow)) {
              const safe = pickCuspSafeLine(m, q.F);
              if (safe) startBlend(q, safe, dNow);
              else q._probeSkip = 2;
            } else {
              q._probeSkip = dNow > PLAY.CUSP_AVOID_DEPTH - 0.15 ? 1 : 3;
            }
          } else {
            q._probeSkip--;
          }
        }
      }
      const stepped = q.blend ? stepBlend(q, dt, by) : playStep(q, by);
      if (!stepped) {
        let recovered = false;
        if (m.kind === 'H' && (q.F || q.horo || q.orbit) && ++q.blocked <= 8) {
          const safe = cusped(m.st) ? pickCuspSafeLine(m, q.F) : null;
          if (safe && (!q.F ? ((q.F = safe.F), (q.Fi = safe.Fi), (q.len = safe.len), (q.lockKind = safe.lockKind || null), (q.anchor = null), (q.horo = false), (q.orbit = false), true) : startBlend(q, safe, cuspDepth(m)))) {
            if (q.blend ? stepBlend(q, dt, by * 0.5) : playStep(q, by * 0.5)) {
              recovered = true;
            }
          }
          if (!recovered && q.F) {
            const axisPt = unitPt([q.F[2], q.F[5], q.F[8]]);
            const dAxis = dist(ORIGIN, axisPt);
            if (dAxis > 0.02) {
              const pull = straightStep(ORIGIN, axisPt, ORIGIN);
              if (pull && pull.d > 0) {
                const before = deps.page.view.gone;
                ownStep(partStep(pull, Math.min(pull.d, by)));
                deps.resetHome();
                if (deps.page.view.gone !== before) { recovered = true; q.lap = null; q.anchor = null; q.resync = true; q.why = 'blocked'; }
              }
            }
          }
          if (!recovered) {
            const freshLine = (isUhp && cusped(m.st) && uhpHighCuspLine(m, uhpAngle, true)) || lineNow() || goLine();
            if (freshLine && (freshLine.F || freshLine.horo || freshLine.orbit)) {
              q.F = freshLine.F; q.Fi = freshLine.Fi; q.horo = !!freshLine.horo; q.X = freshLine.X || null;
              q.orbit = !!freshLine.orbit; q.p = freshLine.p || null; q.sense = freshLine.sense || 1;
              q.len = freshLine.len; q.genLen = freshLine.genLen > 0 ? freshLine.genLen : 0; q.lockKind = freshLine.lockKind || null; q.anchor = null; q.lap = null; q.plan = null;
              if (playStep(q, by * 0.5)) { recovered = true; lapFrom(q); }
            }
          }
        }
        if (!recovered) { stopPlay(); return false; }
      } else {
        q.blocked = 0;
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
      if (m.kind === 'S' && q.len > 0 && q.done >= (q.laps + 1) * q.len) {
        q.laps = Math.floor(q.done / q.len);
        orthonormalize3(m.st.view);
      } else if (m.kind === 'E' && q.axis) {
        if (q.len > 0 && q.done >= (q.laps + 1) * q.len) q.laps = Math.floor(q.done / q.len);
      } else if (m.kind === 'E' && q.spin && q.len > 0 && q.done >= (q.laps + 1) * q.len) {
        q.laps = Math.floor(q.done / q.len);
        const V = m.st.view;
        const a = Math.atan2(V[3] - V[1], V[0] + V[4]);
        const c = Math.cos(a);
        const sn = Math.sin(a);
        m.st.view = [c, -sn, V[2], sn, c, V[5], 0, 0, 1];
      } else if (m.kind === 'E' && q.len > 0 && q.t) {
        const vx = m.st.view[2];
        const vy = m.st.view[5];
        // A whole lap can only shorten the offset along this heading.
        // A large perpendicular offset survives every lap. Counting it
        // made 442 hop between equivalent copies on every single frame.
        const proj = vx * q.t[0] + vy * q.t[1];
        if (Math.abs(proj) > 32) {
          const stepLaps = Math.max(Math.ceil(4 / q.len), Math.floor(Math.abs(proj) / q.len));
          const d = (proj >= 0 ? -1 : 1) * stepLaps * q.len;
          pan(m, [0, 0], [q.t[0] * d, q.t[1] * d]);
          if (deps.isFrieze(m)) m.st.view[5] = 0;
          q.laps += stepLaps;
        }
      } else if (m.kind === 'E' && !q.spin && !deps.isFrieze(m) && q.t && !(q.len > 0)) {
        const vx = m.st.view[2], vy = m.st.view[5];
        if (Math.hypot(vx, vy) > 32) {
          const lat = m.euclid ? modelOfEuclid(m.st) : modelOfFlat(m.st);
          if (lat && lat.v1 && lat.v2) {
            const V = m.st.view, { v1, v2 } = lat;
            const e1x = V[0] * v1[0] + V[1] * v1[1], e1y = V[3] * v1[0] + V[4] * v1[1];
            const e2x = V[0] * v2[0] + V[1] * v2[1], e2y = V[3] * v2[0] + V[4] * v2[1];
            const det = e1x * e2y - e1y * e2x;
            if (Math.abs(det) > 1e-9) {
              const a = Math.round((vx * e2y - vy * e2x) / det);
              const b = Math.round((e1x * vy - e1y * vx) / det);
              if (a || b) {
                pan(m, [0, 0], [-(a * e1x + b * e2x), -(a * e1y + b * e2y)]);
                q.laps += Math.abs(a) + Math.abs(b);
              }
            }
          }
        }
      }
      if (m.kind === 'E' && q.axis) {
        const rv = riemannViewOf();
        if (rv) q.riemannWas = rv.slice();
      }
      if (q.axis || q.orbitAt || (q.t && !q.pan)) q.viewWas = m.st.view.slice();
      if (q.done >= q.until) { stopPlay(); return false; }
      if (!(Math.abs(deps.page.view.gone[8]) < 1e9)) deps.resetGone();
      return true;
    }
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
    playSummary: () => (state.play ? {
      kind: state.play.kind,
      prepared: state.play.prepared || 0,
      done: state.play.done,
      total: state.play.total || 0,
      back: !!state.play.back,
      len: state.play.len || 0,
      laps: state.play.laps || 0,
      lead: !!state.play.lead,
      motion: state.play.motion?.summary() ?? null,
      // (the half-plane's lead before the slide as it now goes: the turn the screen showed, how far the line's foot
      // was from the middle, how long it took; null on another chart)
      led: state.play.led ? { turn: state.play.led.turn, h: state.play.led.h, ms: state.play.led.ms } : null,
      v: state.play.v || 0,
      dirDeg: computePlayDirDeg(state.play, deps.page.view.m?.kind),
      spin: !!state.play.spin,
      pan: !!state.play.pan,
      horo: !!state.play.horo,
      orbit: !!state.play.orbit,
      F: state.play.kind === 'go' && state.play.F ? state.play.F.slice() : null,
      axis: state.play.axis ? state.play.axis.slice() : null,
      t: state.play.t ? state.play.t.slice() : null,
      X: state.play.X ? state.play.X.slice() : null,
      p: state.play.p ? state.play.p.slice() : null,
      orbitAt: state.play.orbitAt ? state.play.orbitAt.slice() : null,
      sense: state.play.sense || 1,
      resync: !!state.play.resync,
      blocked: state.play.blocked || 0,
      avoiding: !!state.play.blend,
      // (under a hand: how often the slide stayed on its line, how often a line was chosen anew, and how many of the
      // hand's steps the line rode along with)
      kept: state.play.kept || 0,
      anew: state.play.anew || 0,
      rode: state.play.rode || 0,
      slipped: !!state.play.slipped,
      dirFlips: state.play.dirFlips || 0,
      lastDirFlip: state.play.lastDirFlip || null,
      off: state.play.off === undefined ? null : state.play.off,                        // (the last line kept: how far the carried one was from the pattern's own; -1 if none was found)
      lap: state.play.lap ? { at: state.play.lap.at, next: state.play.lap.next, miss: state.play.lap.miss } : null,
    } : null),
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
