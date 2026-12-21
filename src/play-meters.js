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

export function computePlayDirDeg(q, kind = '') {
  if (!q || q.kind !== 'go') return null;
  let fx = 0, fy = 0;
  if (kind === 'H' || (!kind && (q.F || q.horo || q.orbit))) {
    if (q.horo && q.X) {
      const s = q.sense || 1;
      fx = s * q.X[1]; fy = -s * q.X[0];
    } else if (q.orbit) {
      return null;
    } else if (q.F) {
      const fl = flowAt(q.F, q.Fi || inv(q.F));
      if (!fl || !Number.isFinite(fl[0]) || !Number.isFinite(fl[1])) return null;
      fx = fl[0]; fy = fl[1];
    } else {
      return null;
    }
  } else if (kind === 'E') {
    if (q.spin || q.orbit) return null;
    if (q.axis) {
      fx = q.axis[1]; fy = -q.axis[0];
    } else if (q.t) {
      fx = q.t[0]; fy = q.t[1];
    } else {
      return null;
    }
  } else if (kind === 'S') {
    if (q.pan && q.t) {
      fx = q.t[0]; fy = q.t[1];
    } else if (q.axis) {
      fx = q.axis[1]; fy = -q.axis[0];
    } else {
      return null;
    }
  } else if (q.t) {
    fx = q.t[0]; fy = q.t[1];
  } else if (q.axis) {
    fx = q.axis[1]; fy = -q.axis[0];
  } else {
    return null;
  }
  if (Math.hypot(fx, fy) < 1e-9) return null;
  const deg = Math.round(((Math.atan2(fy, fx) * 180) / Math.PI) * 10) / 10;
  return deg === 0 ? 0 : deg;
}

export function playAngleDeltaDeg(a, b) {
  const d = (((b - a) % 360) + 540) % 360 - 180;
  return Math.abs(d);
}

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

  const apart = (prevDirDeg, nextDirDeg) => Math.round(playAngleDeltaDeg(prevDirDeg, nextDirDeg) * 10) / 10;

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
