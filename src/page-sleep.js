// page-sleep.js — The page asleep: with no hand on it for some minutes all that moves stands, its loop and its frames stop once the picture has come
// to rest, and the meters let go of what they compared. The next touch wakes it (idle-sleep.js has the clock, raf-gate.js the frames). The keys of
// what moved say that it stands still, and what moved goes on from there (play-keys.js, restAsleep).

import { createIdleSleepController, parseIdleSleepMs } from './idle-sleep.js';
import { installRafGate } from './raf-gate.js';
import { parseSyncConfig } from './vsync.js';

/** So long the page draws on when what moved in it stands, ms: the names and the last of the pixels are back in the picture up to 0.7 s after a motion (page-lod.js). */
const COMES_TO_REST_MS = 1200;

/**
 * `deps`: the page's parts, then the meters' host's own, as page-fidelity.js has them; last, what the page hands with the telemetry.
 * @returns idle-sleep.js's controller; closing it also takes the gate off the window's frames
 */
export function createPageSleep({ rootEl, getDisc, getFluid, getStage, getPlayCtrl }, host, { search, hash, loop, onSleep, onWake }) {
  const { made, meter, governor, sceneMeters, surfaceQuality, endStreak } = host;
  const { syncMon, screenLink, fidelity, clearFidelityReadbackTimer, clearSurfaceProbe } = meter;
  const rafGate = installRafGate(rootEl?.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null));

  // (the address may say how long; one that has the mark on the screen keeps the page awake)
  const asked = parseIdleSleepMs(search, hash, null), timeoutMs = asked !== null ? asked : parseSyncConfig(search, hash).screen === true ? 0 : undefined;
  const letGo = () => { clearFidelityReadbackTimer(); clearSurfaceProbe(); sceneMeters.rest(); endStreak(); syncMon.away(); };
  // (Until Thu 31 Dec 2026 the frames ended in the moment in which the page fell asleep. What stood then, for as long as nobody touched it, was the last moving picture: under Play every edge smeared by the way that it went, and on the Surface the balls of a
  // drawing drawn out)
  let ends = 0;
  /** What moves stands, or goes on from there: the prints and the keys by the word, and Play as when the pattern goes out of sight and comes back (page-play.js, isCovered). */
  const standOrGo = (asleep) => { const play = getPlayCtrl(); play?.restAsleep?.(asleep); play?.sightChanged?.(); };
  function endFrames() {
    loop.setPaused(true);
    rafGate.pause();
    surfaceQuality.rest();
    letGo();
    screenLink.pause();
    onSleep?.();
  }
  const clock = createIdleSleepController({
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    onSleep: ({ afterMs }) => {
      letGo();
      made.buildWatch?.rest();
      made.skipLog.recordEvent('idle-sleep', { ms: Math.round(afterMs) });
      made.skipLog.flush('idle-sleep');
      made.skipLog.setIdleSleeping(true);
      standOrGo(true);
      ends = setTimeout(endFrames, COMES_TO_REST_MS);
    },
    onWake: ({ reason }) => {
      clearTimeout(ends);
      endStreak();
      syncMon.away();
      fidelity.suppress(450);
      governor.resetWindow();
      getDisc()?.resetGpuMonitor?.();
      getFluid()?.resetGpuMonitor?.();
      getStage()?.resetGpuMonitor?.();
      sceneMeters.rest();
      screenLink.resume();
      made.skipLog.setIdleSleeping(false);
      made.skipLog.recordEvent('idle-wake', { reason });
      standOrGo(false);
      rafGate.resume();
      loop.setPaused(false);
      onWake?.();
      made.buildWatch?.back();
    },
  });
  const close = () => { clearTimeout(ends); clock.close(); rafGate.close(); };
  return { ...clock, close, destroy: close };
}
