// Strict allowlist for episode diagnostics. The browser reports coarse
// CPU pressure. Neither pressure nor a timer tells us which app caused it.
const statuses = new Set(['observed', 'pending', 'unsupported', 'blocked', 'error', 'stale']);
const levels = new Set(['nominal', 'fair', 'serious', 'critical']);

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
  return clean;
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
