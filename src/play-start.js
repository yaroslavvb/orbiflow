// play-start.js — Play sets out.
//
//   goOn(on, until, speed)    a slide is started, or stopped: along the line of the last stop, the path's, or the page's own
//   playAt(p, unit)           one turn about the point at p, or once round the cusp there, if there is one to take. → was there one?

import { isHalfPlane } from './plan-pattern.js';
import { PLAY } from './play-numbers.js';
import { I3 } from './hyp.js';
import { cusped } from './tree.js';
import { cuspDepth } from './model.js';
import { nearCusp, runsTooDeep } from './play-cusp.js';
import { computePlayDirDeg } from './play-meters.js';
import { newSlide, newTurn } from './play-ride.js';
import { lineTold } from './play-told.js';
import { tiltOf } from './play-view.js';
import { straightRim } from './chart-kinds.js';
import { kinOf } from './play-ball.js';
import { halfTurnOf } from './strip-level.js';

export function createPlayStart({ deps, state, view, cusps, meters, isOn, canPlay, stopPlay, lineNow, riemannizeLine, applyUhpLeadToPlay, syncGo }) {
  const { playViewKey, playPoseSig, riemannViewOf, goSpeed } = view;

  function goOn(on = !isOn(), until = Infinity, speed = 0) {
    if (!on) {
      if (isOn()) {
        stopPlay();
        const slOff = deps.getSkipLog();
        if (slOff && typeof slOff.recordEvent === 'function') slOff.recordEvent('play', { to: 'off' });
      }
      return false;
    }
    if (!canPlay()) return false;
    const m = deps.page.view.m, startedAt = performance.now();
    stopPlay();
    stillPicture();
    deps.finishMoves();
    const line = lineToStart(m), customV = speed > 0 && Number.isFinite(speed);
    const chartKind = deps.page.view.chartKind, uhpAngle = tiltOf(deps);
    const q = newSlide(line, m, {
      until,
      v: customV ? speed : goSpeed(line),
      customV,
      riemannView: m.kind === 'E' && line.axis ? (riemannViewOf()?.slice() || null) : null,
    });
    state.play = q;
    if (m.kind === 'S') q.about = kinOf(m, q);                                // (a center that Reload's list has just brought to the middle: its dial has the ways of that kind, however late he opens it)
    if (m.kind === 'H') applyUhpLeadToPlay(q, line.F, line.len, chartKind, uhpAngle);
    meters.watchMotion(q, 'start', isHalfPlane(chartKind) ? uhpAngle : 0);
    q.dirDeg = computePlayDirDeg(q, m.kind);
    tellStart(q, m, startedAt);
    syncGo();
    deps.address();
    deps.request();
    return true;
  }

  /** Whatever else moved the picture has done with it. (But a zoom goes on under a turn that is tapped: the mark may be tapped again in the middle of one.) */
  function stillPicture(but = null) {
    deps.clearGlide();
    deps.unslide();
    const disc = deps.getDisc();
    if (disc) disc.stop(but);
  }

  /** The path's line, on the copy of it that an address tells: for the first ride after that, while no hand has moved the picture. (Where nobody has chosen a way, Orbiflow Mini goes one of its own in the hyperbolic plane. And an angle says enough there and on a ball) */
  function lineOfAddress(m) {
    const { told, path: { dir } } = state;
    state.told = null;
    return told && (typeof dir === 'string' || m.kind === 'E' || (dir === null && m.kind === 'S')) ? lineTold(m, lineNow(), told, deps.getDisc(), typeof dir === 'number') : null;
  }

  function lineToStart(m) {
    const line = lineOfStop(m) || lineOfAddress(m) || lineNow() || (m.kind === 'H' ? { F: I3.slice(), Fi: I3.slice(), len: 0 } : riemannizeLine({ t: [-1, 0], len: 0 }, m));
    if (m.kind === 'H' && !straightRim(deps.page.view.chartKind) && cusped(m.st) && line.F) {
      const depth = cuspDepth(m);
      if (nearCusp(depth) && runsTooDeep(m, line, depth)) return cusps.pickCuspSafeLine(m, line.F) || line;
    }
    return line;
  }

  // (the line Play stopped on is taken up again where the surface, the chart and the picture are what they were:
  // the picture has not moved if the page's record of its motion is the one of the stop, number for number)
  function lineOfStop(m) {
    const was = state.lastStoppedLine, goneNow = deps.page.view.gone;
    state.lastStoppedLine = null;
    if (!(m.kind === 'H' && was && was.dir === state.path.dir && was.viewKey === playViewKey(m)
      && was.gone.every((v, i) => v === goneNow[i]) && !(state.lastPlayHeading && state.lastPlayHeading.hadDrag))) return null;
    return { F: was.F.slice(), Fi: was.Fi.slice(), len: was.len, genLen: was.genLen, lockKind: was.lockKind };
  }

  /** The start, told to the record of what was done, and whether the slide heads the way the last one did where nobody has touched the picture since. */
  function tellStart(q, m, startedAt) {
    const { dirDeg } = q, viewKey = playViewKey(m), last = state.lastPlayHeading;
    if (last && last.viewKey === viewKey && last.viewSigAtStop === playPoseSig(m) && !last.hadDrag && last.dirDeg !== null && dirDeg !== null) {
      meters.recordStartFlip(last.dirDeg, dirDeg);
    }
    state.lastPlayHeading = { viewKey, viewSigAtStop: null, dirDeg, hadDrag: false };
    const sl = deps.getSkipLog();
    if (sl && typeof sl.recordEvent === 'function') {
      sl.recordEvent('play', { to: 'on', startedAt, v: Number(q.v.toFixed(3)), ...(dirDeg !== null ? { dirDeg } : {}) });
    } else if (sl) sl.recordAction('play');
  }

  /** What is left of the turn that is under way, or of its way back, where that is about the very mark of `hit`: tapped again it is made with the next one, for the pattern would end turned by a part of a turn. */
  function leftOf(hit) {
    const q = state.play, at = (h) => (h.kind === 'round' ? h.X : h.p);
    return q && q.kind === hit.kind && at(q).every((v, i) => Math.abs(v - at(hit)[i]) < 1e-4 * Math.max(1, Math.abs(v))) ? (q.back ? q.back.to : q.total) - q.done : 0;
  }

  function playAt(p, unit) {
    const found = deps.playable(p, unit);
    if (!found) return false;
    const m = deps.page.view.m, left = leftOf(found), hit = { ...found, total: found.total + left, left, ...(!left && m.kind === 'E' && deps.isFrieze(m) ? halfTurnOf(m.st.view, found.p) : null) };
    const sl = deps.getSkipLog();
    sl?.recordAction('play-gen');
    sl?.recordPlayControl?.();
    stillPicture('zoom');
    const dur = Math.min(PLAY.MS[3], PLAY.MS[0] + PLAY.MS[1] * (hit.kind === 'turn' ? hit.total / Math.PI : 0.25) + PLAY.MS[2] * hit.swing);
    state.play = newTurn(hit, m, dur);
    syncGo();
    deps.request();
    return true;
  }

  return { goOn, playAt };
}
