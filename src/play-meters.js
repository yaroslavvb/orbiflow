// play-meters.js — what Play tells the record of its own motion: how evenly each start went (play-motion.js), and the
// turns of its heading that nobody asked for.
//
//   computePlayDirDeg(q, kind)     which way a line sends the middle of the picture, in degrees; null for a turn
//   watchMotion, measureMotion, finishMotion    one stretch of a slide, from a start or a hand's release until it goes steadily
//   recordDirFlip(q, was, is, reason)    a heading that is another than it was, or than the hand's swipe
//   recordStartFlip(was, is)             the same of a slide that sets out, and the one before it

import { createPlayMotion } from './play-motion.js';
import { flowAt } from './play-keep.js';
import { inv } from './hyp.js';

/** The way that a hyperbolic slide sends the middle of the picture, [x, y]; null for a turn. */
function wayOnLine(q) {
  if (q.horo && q.X) {
    const s = q.sense || 1;
    return [s * q.X[1], -s * q.X[0]];
  }
  if (q.orbit || !q.F) return null;
  const fl = flowAt(q.F, q.Fi || inv(q.F));
  return Number.isFinite(fl[0]) && Number.isFinite(fl[1]) ? fl : null;
}

/** The same of any slide. kind: the surface's geometry; '' where it is not known. */
function wayOf(q, kind) {
  if (kind === 'H' || (!kind && (q.F || q.horo || q.orbit))) return wayOnLine(q);
  const along = q.t ? [q.t[0], q.t[1]] : null, about = q.axis ? [q.axis[1], -q.axis[0]] : null;
  if (kind === 'E') return q.spin || q.orbit ? null : about || along;
  if (kind === 'S') return (q.pan && along) || about;
  return along || about;
}

export function computePlayDirDeg(q, kind = '') {
  const way = q && q.kind === 'go' ? wayOf(q, kind) : null;
  if (!way || Math.hypot(way[0], way[1]) < 1e-9) return null;
  const deg = Math.round(((Math.atan2(way[1], way[0]) * 180) / Math.PI) * 10) / 10;
  return deg === 0 ? 0 : deg;
}

/** How far apart two headings are, in degrees, to a tenth. */
const apart = (a, b) => Math.round(Math.abs((((b - a) % 360) + 540) % 360 - 180) * 10) / 10;

export function createPlayMeters({ deps }) {
  function watchMotion(q, kind, angle, previous = null) {
    q.motion = createPlayMotion(kind, q.v, angle, previous);
    q.measuring = true;
  }

  function finishMotion(q) {
    if (!q.measuring) return;
    q.measuring = false;
    const motion = q.motion.summary();
    if (motion.frames) deps.getSkipLog()?.recordPlayMotion?.(motion);
  }

  function measureMotion(q, dt, leading, by = 0) {
    if (!q.measuring) return;
    const enough = q.motion.sample(dt, leading, q.motionStep, by);
    q.motionStep = null;
    if (enough) finishMotion(q);
  }

  function tellFlip(detail) {
    const sl = deps.getSkipLog();
    if (sl && typeof sl.recordEvent === 'function') sl.recordEvent('play-dir-flip', detail);
    if (typeof deps.onPlayDirFlip === 'function') deps.onPlayDirFlip(detail);
  }

  /** A slide sets out another way than the last one went, though nobody has touched the picture or the path since. */
  function recordStartFlip(prevDirDeg, nextDirDeg) {
    const deltaDeg = apart(prevDirDeg, nextDirDeg);
    if (deltaDeg > 20) tellFlip({ prevDirDeg, nextDirDeg, deltaDeg });
  }

  function recordDirFlip(q, prevDirDeg, nextDirDeg, reason, extra = null) {
    if (prevDirDeg === null || nextDirDeg === null) return false;
    const deltaDeg = apart(prevDirDeg, nextDirDeg);
    const limit = reason === 'hand-swipe' ? 35 : 20;
    if (!(deltaDeg > limit)) return false;
    const detail = { prevDirDeg, nextDirDeg, deltaDeg, reason, ...(extra || {}) };
    if (q) {
      q.dirFlips = (q.dirFlips || 0) + 1;
      q.lastDirFlip = detail;
    }
    tellFlip(detail);
    return true;
  }

  /** Which way a swipe went, in degrees; null for one that went across a frieze. */
  function swipeDirDegFor(m, dir) {
    if (m.kind === 'E' && deps.isFrieze(m)) {
      if (Math.abs(dir[0]) < 0.4) return null;
      return dir[0] >= 0 ? 0 : 180;
    }
    const deg = Math.round((Math.atan2(dir[1], dir[0]) * 180 / Math.PI) * 10) / 10;
    return deg === 0 ? 0 : deg;
  }

  return { watchMotion, finishMotion, measureMotion, recordStartFlip, recordDirFlip, swipeDirDegFor };
}
