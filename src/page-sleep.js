// page-sleep.js — The page asleep: with no hand on it for some minutes its loop and its frames stop and the meters let go of what they compared,
// and the next touch wakes it (idle-sleep.js has the clock, raf-gate.js the frames). The keys of what moved say that it stands still, and what
// moved goes on from there (play-keys.js, restAsleep).

import { createIdleSleepController, parseIdleSleepMs } from './idle-sleep.js';
import { installRafGate } from './raf-gate.js';
import { parseSyncConfig } from './vsync.js';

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
  const clock = createIdleSleepController({
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    onSleep: ({ afterMs }) => {
      loop.setPaused(true);
      rafGate.pause();
      getPlayCtrl()?.restAsleep?.(true);
      surfaceQuality.rest();
      clearFidelityReadbackTimer();
      clearSurfaceProbe();
      sceneMeters.rest();
      endStreak();
      syncMon.away();
      screenLink.pause();
      made.buildWatch?.rest();
      made.skipLog.recordEvent('idle-sleep', { ms: Math.round(afterMs) });
      made.skipLog.flush('idle-sleep');
      made.skipLog.setIdleSleeping(true);
      onSleep?.();
    },
    onWake: ({ reason }) => {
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
      getPlayCtrl()?.restAsleep?.(false);
      rafGate.resume();
      loop.setPaused(false);
      onWake?.();
      made.buildWatch?.back();
    },
  });
  const close = () => { clock.close(); rafGate.close(); };
  return { ...clock, close, destroy: close };
}
