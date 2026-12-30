// Strict allowlist for episode diagnostics. The browser reports coarse
// CPU pressure. Neither pressure nor a timer tells us which app caused it.
const statuses = new Set(['observed', 'pending', 'unsupported', 'blocked', 'error', 'stale']);
const levels = new Set(['nominal', 'fair', 'serious', 'critical']);
const isShare = x => Number.isFinite(x) && x >= 0 && x <= 10;
const hundredths = x => Math.round(x * 100) / 100;

export function sanitizeLoadContext(raw) {
  if (!raw || raw.v !== 1 || !statuses.has(raw.cpuStatus)) return null;
  if (raw.cpuStatus === 'observed' && !levels.has(raw.cpuPeak)) return null;
  const clean = { v: 1, cpuStatus: raw.cpuStatus };
  if (Number.isInteger(raw.logicalCores) && raw.logicalCores > 0 && raw.logicalCores <= 256) clean.logicalCores = raw.logicalCores;
  if (Number.isFinite(raw.memoryGiB) && raw.memoryGiB >= 0.125 && raw.memoryGiB <= 256) clean.memoryGiB = raw.memoryGiB;
  if (raw.cpuStatus === 'observed') {
    clean.cpuPeak = raw.cpuPeak;
    if (levels.has(raw.cpuLast)) clean.cpuLast = raw.cpuLast;
  }
  for (const key of ['cpuUpdates', 'lagSamples']) {
    if (Number.isInteger(raw[key]) && raw[key] >= 0) clean[key] = Math.min(1000000, raw[key]);
  }
  if (Number.isInteger(raw.lagLate) && raw.lagLate >= 0 && clean.lagSamples !== undefined) {
    clean.lagLate = Math.min(clean.lagSamples, raw.lagLate);
  }
  if (Number.isInteger(raw.lagLate16) && raw.lagLate16 > 0 && clean.lagSamples !== undefined) {
    clean.lagLate16 = Math.min(clean.lagSamples, raw.lagLate16);
  }
  if (Number.isInteger(raw.schedLagCount) && raw.schedLagCount > 0) {
    clean.schedLagCount = Math.min(1000000, raw.schedLagCount);
  }
  if (typeof raw.longTaskSupported === 'boolean') clean.longTaskSupported = raw.longTaskSupported;
  for (const key of ['cpuAgeMs', 'lagMaxMs', 'longTaskTotalMs', 'schedLagMaxMs']) {
    if (key === 'lagMaxMs' && !clean.lagSamples) continue;
    if (key === 'longTaskTotalMs' && !clean.longTaskSupported) continue;
    if (key === 'schedLagMaxMs' && !clean.schedLagCount) continue;
    if (Number.isFinite(raw[key]) && raw[key] >= 0) clean[key] = Math.round(Math.min(86400000, raw[key]) * 10) / 10;
  }
  if (isShare(raw.compositor)) {
    clean.compositor = hundredths(raw.compositor);
    if (isShare(raw.compositorMax)) clean.compositorMax = Math.max(clean.compositor, hundredths(raw.compositorMax));
  }
  return clean;
}

// How much of a core the Mac's own compositor had, which lays the windows of each screen together once a refresh: the
// mean of the episode and its highest two seconds, as the helper of tools/frame-truth read them on that Mac. It is busy
// from .6 on. On an ordinary day of his it has .3 and one or two pictures in a thousand are left out. On Tue 29 Dec 2026
// another program held it at .85, and some fifty were. .6 is twice the one and well under the other: 10 of the 16.7 ms
// that a refresh has.
export const COMPOSITOR_BUSY = 0.6;
export const percentOf = share => Math.round(100 * share);

/** "the Mac's compositor at 86 % of a core (92 at the most)", or '' where nobody told of it. */
export function compositorWords(load) {
  if (!isShare(load?.compositor)) return '';
  const mean = percentOf(load.compositor), most = percentOf(load.compositorMax ?? load.compositor);
  return `the Mac's compositor at ${mean} % of a core${most > mean ? ` (${most} at the most)` : ''}`;
}

/**
 * Whose an episode's skips are where the screen left pictures out that the page had handed over in time: how many of them
 * are the screen's, and how busy the Mac was that did it. '' where it left out none, or nobody told of the Mac.
 */
export function screensOwn(ep) {
  const lost = (ep?.skipBreakdown ?? ep?.diagnostics?.skipBreakdown)?.displayExternal, all = (ep?.metrics ?? ep)?.skips;
  const words = compositorWords(ep?.diagnostics?.loadContext ?? ep?.loadContext);
  return lost > 0 && words ? `${lost} of ${all} skip${all === 1 ? '' : 's'} ${lost === 1 ? 'is' : 'are'} the screen's own, ${words}` : '';
}

// Keep in step with the selected-window query in sql-queries.js. A
// still-fresh observation can count even with no change in this window.
export function cpuPressureCode(load) {
  if (load?.v !== 1 || load.cpuStatus !== 'observed' || !levels.has(load.cpuPeak)) return 0;
  return load.cpuPeak === 'serious' || load.cpuPeak === 'critical' ? 2 : 1;
}

const SCRIPT_LATE_RE = /overlap with prior draw ([0-9.]+) ms,\s*queue ([0-9.]+) ms,\s*its script began ([0-9.]+) ms late/i;

export function hasExternalSchedLagEvent(ev) {
  const rafLag = Number(ev?.rafLagMs);
  if (!Number.isFinite(rafLag) || rafLag < 12) return false;
  if (ev.compiled || ev.fboAlloc) return false;
  const js = Number(ev.jsMs), draw = Number(ev.drawTimes?.draw), maxDraw = Number(ev.maxDrawMs);
  if (js >= 8 || draw >= 8 || maxDraw >= 8) return false;
  if (Number.isFinite(ev.workMs) && ev.workMs > 0 && ev.workMs - rafLag >= 10) return false;
  if (Number(ev.gpuQueueMs) >= 20) return false;
  if (ev.gpuMsSource !== 'snapshot' && Number(ev.gpuMs) >= 14) return false;
  return true;
}

export function hasExternalSchedLagNote(note) {
  if (typeof note !== 'string') return false;
  const m = SCRIPT_LATE_RE.exec(note);
  return !!m && Number(m[1]) < 2 && Number(m[2]) < 20 && Number(m[3]) >= 12;
}

// Identify external machine load even when PressureObserver is nominal, stale,
// or unsupported (Safari/Firefox). Own long tasks or heavy JS/GPU draws alone never count.
export function assessMachineLoad(epOrLoad, epOpt = null) {
  const looksLikeEp = epOrLoad && typeof epOrLoad === 'object' && (
    'skips' in epOrLoad || 'metrics' in epOrLoad || 'diagnostics' in epOrLoad ||
    'skipEvents' in epOrLoad || 'slowNotes' in epOrLoad || 'loadContext' in epOrLoad
  );
  const ep = epOpt ?? (looksLikeEp ? epOrLoad : null);
  const load = ep?.diagnostics?.loadContext || ep?.loadContext || (epOrLoad?.v === 1 ? epOrLoad : null);
  const m = ep?.metrics ?? ep;
  const pressureCode = cpuPressureCode(load);
  const reasons = [];
  if (pressureCode === 2) reasons.push('cpu-pressure');

  const skipEvents = Array.isArray(ep?.skipEvents) ? ep.skipEvents : ep?.diagnostics?.skipEvents;
  const slowNotes = Array.isArray(ep?.slowNotes) ? ep.slowNotes : ep?.diagnostics?.slowNotes;
  const clientSched = load?.v === 1 && load.schedLagCount > 0 && Number.isFinite(load.schedLagMaxMs) && load.schedLagMaxMs >= 12;
  const eventSched = Array.isArray(skipEvents) && skipEvents.some(hasExternalSchedLagEvent);
  const noteSched = Array.isArray(slowNotes) && slowNotes.some(hasExternalSchedLagNote);
  if (clientSched || eventSched || noteSched) reasons.push('scheduler-lag');

  if (load?.v === 1) {
    const hasTimerLag = (load.lagLate >= 1) || (load.lagLate16 >= 2 && (load.lagMaxMs ?? 0) >= 16);
    if (hasTimerLag) {
      const ownLongTask = (load.longTaskTotalMs > 0) || ((m?.longTasks ?? 0) > 0) || ((m?.maxLongTaskMs ?? 0) >= 25);
      const maxSkipJs = Array.isArray(skipEvents)
        ? skipEvents.reduce((mx, ev) => Math.max(mx, Number(ev?.jsMs) || 0, Number(ev?.drawTimes?.draw) || 0), 0)
        : 0;
      const ownHeavyWork = maxSkipJs >= 16 || (!skipEvents?.length && !reasons.includes('scheduler-lag') && (m?.frameWorkMaxMs ?? 0) >= 25);
      if (!ownLongTask && !ownHeavyWork) reasons.push('timer-lag');
    }
  }
  return { loaded: reasons.length > 0, reasons, pressureCode, pressureUnknown: pressureCode === 0 };
}
