// Only an observed peak measures system CPU pressure. The page may itself
// cause that pressure. Its timer delays and long tasks never establish it.
const status = new Set(['observed', 'pending', 'unsupported', 'blocked', 'error', 'stale']);
const peak = ['nominal', 'fair', 'serious', 'critical'];

const SCRIPT_LATE_RE = /overlap with prior draw ([0-9.]+) ms,\s*queue ([0-9.]+) ms,\s*its script began ([0-9.]+) ms late/i;

function hasExternalSchedLagEvent(ev) {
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

function hasExternalSchedLagNote(note) {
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
  const pressureCode = load?.v === 1 && load.cpuStatus === 'observed' && peak.includes(load.cpuPeak)
    ? (load.cpuPeak === 'serious' || load.cpuPeak === 'critical' ? 2 : 1)
    : 0;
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

// The collector keeps it in diagnostics on export and at top level on compact rows.
// Keep this allowlist narrow, including when re-reading older slim data.
export function slimLoad(ctx) {
  if (ctx?.v !== 1 || !status.has(ctx.cpuStatus)) return null;
  const out = { v: 1, cpuStatus: ctx.cpuStatus };
  if (ctx.cpuStatus === 'observed') {
    for (const k of ['cpuPeak', 'cpuLast']) if (peak.includes(ctx[k])) out[k] = ctx[k];
  }
  if (Number.isSafeInteger(ctx.logicalCores) && ctx.logicalCores > 0 && ctx.logicalCores <= 256) out.logicalCores = ctx.logicalCores;
  if (Number.isFinite(ctx.memoryGiB) && ctx.memoryGiB >= 0.125 && ctx.memoryGiB <= 256) out.memoryGiB = ctx.memoryGiB;
  for (const k of ['cpuUpdates', 'lagSamples', 'lagLate']) {
    if (Number.isSafeInteger(ctx[k]) && ctx[k] >= 0) out[k] = ctx[k];
  }
  for (const k of ['lagLate16', 'schedLagCount']) {
    if (Number.isSafeInteger(ctx[k]) && ctx[k] > 0) out[k] = ctx[k];
  }
  for (const k of ['cpuAgeMs', 'lagMaxMs', 'longTaskTotalMs', 'schedLagMaxMs']) {
    if (Number.isFinite(ctx[k]) && ctx[k] >= 0) out[k] = ctx[k];
  }
  if (typeof ctx.longTaskSupported === 'boolean') out.longTaskSupported = ctx.longTaskSupported;
  if (!out.longTaskSupported) delete out.longTaskTotalMs;
  if (!out.lagSamples) { delete out.lagMaxMs; delete out.lagLate16; }
  if (!out.schedLagCount) delete out.schedLagMaxMs;
  return out;
}

export function loadGroup(ctx) {
  if (ctx?.v !== 1 || ctx.cpuStatus !== 'observed' || !peak.includes(ctx.cpuPeak)) return 'unknown';
  return ctx.cpuPeak === 'serious' || ctx.cpuPeak === 'critical' ? 'pressure' : 'lower';
}

const bucket = () => ({ episodes: 0, frames: 0, skips: 0, pops: 0 });
const timed = c => c.lagSamples > 0 && Number.isSafeInteger(c.lagLate) && c.lagLate >= 0 && c.lagLate <= c.lagSamples;

// Mirror the attended sample and counted skips exactly, including unknowns
// that preceded the first episode with this field. Keep no raw device IDs.
export function countLoad(acc, ep, frames, skips, pops) {
  const ctx = ep.loadContext;
  const load = acc.load ??= { pressure: bucket(), lower: bucket(), unknown: bucket() };
  const group = loadGroup(ctx);
  const b = load[group];
  b.episodes++; b.frames += frames; b.skips += skips; b.pops += pops;
  const ml = ep.machineLoad?.loaded ? ep.machineLoad : assessMachineLoad(ep);
  const extReasons = ml.reasons.filter(r => r !== 'cpu-pressure');
  if (extReasons.length > 0 && group !== 'pressure') {
    load.reported = true;
    const ext = load.external ??= bucket();
    ext.episodes++; ext.frames += frames; ext.skips += skips; ext.pops += pops;
    if (group === 'lower') {
      ext.lowerFrames = (ext.lowerFrames ?? 0) + frames;
      ext.lowerSkips = (ext.lowerSkips ?? 0) + skips;
    }
    for (const r of extReasons) (load.externalReasons ??= new Set()).add(r);
    if (skips > (load.externalReplay?.skips ?? 0) && /^\d+$/.test(String(ep.id))) {
      load.externalReplay = { id: ep.id, skips, url: ep.url, build: ep.build, browser: ep.browser, view: ep.view };
    }
  }
  if (!ctx) return;
  load.reported = true;
  if (group === 'pressure' && skips > (load.replay?.skips ?? 0) && /^\d+$/.test(String(ep.id))) {
    load.replay = { id: ep.id, skips, url: ep.url, build: ep.build, browser: ep.browser, view: ep.view };
  }
  if (group !== 'unknown' && peak.indexOf(ctx.cpuPeak) > peak.indexOf(load.cpuPeak)) load.cpuPeak = ctx.cpuPeak;
  // Browser limits can differ between windows and engines. Show each value reported.
  for (const k of ['logicalCores', 'memoryGiB']) {
    if (ctx[k] > 0) (load[k] ??= new Set()).add(ctx[k]);
  }
  if (timed(ctx)) {
    load.lagSamples = (load.lagSamples ?? 0) + ctx.lagSamples;
    load.lagLate = (load.lagLate ?? 0) + ctx.lagLate;
    if (ctx.lagLate16 > 0) load.lagLate16 = (load.lagLate16 ?? 0) + ctx.lagLate16;
    if (Number.isFinite(ctx.lagMaxMs)) load.lagMaxMs = Math.max(load.lagMaxMs ?? 0, ctx.lagMaxMs);
  }
  if (ctx.schedLagCount > 0) {
    load.schedLagCount = (load.schedLagCount ?? 0) + ctx.schedLagCount;
    if (Number.isFinite(ctx.schedLagMaxMs)) load.schedLagMaxMs = Math.max(load.schedLagMaxMs ?? 0, ctx.schedLagMaxMs);
  }
  if (Number.isFinite(ctx.longTaskTotalMs)) load.longTaskTotalMs = (load.longTaskTotalMs ?? 0) + ctx.longTaskTotalMs;
}

export function loadFields(acc, per1k) {
  if (!acc.load?.reported) return {};
  const { reported, logicalCores, memoryGiB, externalReasons, ...load } = acc.load;
  if (logicalCores) load.logicalCores = [...logicalCores].sort((a, b) => a - b);
  if (memoryGiB) load.memoryGiB = [...memoryGiB].sort((a, b) => a - b);
  if (externalReasons) load.externalReasons = [...externalReasons].sort();
  for (const b of [load.pressure, load.lower, load.unknown, load.external].filter(Boolean)) b.per1k = per1k(b.skips, b.frames);
  return { load };
}

function tabDetails(c, stallsOnly = false) {
  return [
    timed(c) && (!stallsOnly || c.lagLate > 0) && c.lagLate + '/' + c.lagSamples + ' timers late' +
      (c.lagMaxMs != null ? ' (max ' + Math.round(c.lagMaxMs) + ' ms)' : ''),
    timed(c) && !(c.lagLate > 0) && c.lagLate16 > 0 && c.lagLate16 + '/' + c.lagSamples + ' timers ≥16 ms' +
      (c.lagMaxMs != null ? ' (max ' + Math.round(c.lagMaxMs) + ' ms)' : ''),
    c.schedLagCount > 0 && c.schedLagCount + ' external rAF lags' +
      (c.schedLagMaxMs != null ? ' (max ' + Math.round(c.schedLagMaxMs) + ' ms)' : ''),
    c.longTaskTotalMs != null && (!stallsOnly || c.longTaskTotalMs > 0) && Math.round(c.longTaskTotalMs) + ' ms in long tasks',
  ].filter(Boolean);
}

export function deviceLoadDetails(c) {
  if (!c) return [];
  return [
    c.logicalCores && c.logicalCores + ' logical cores',
    c.memoryGiB && c.memoryGiB + ' GiB reported',
    ...tabDetails(c),
  ].filter(Boolean);
}

function pressureDetail(c) {
  if (c?.cpuStatus !== 'observed') return c?.cpuStatus ?? 'unreported';
  return peak.includes(c.cpuPeak) ? 'peak ' + c.cpuPeak : 'missing peak';
}

// Reuse the old group only for saved reports without a corresponding
// context. A stall in the tab cannot supply a missing pressure reading.
export function returnLoad(row, episodeId, fallback) {
  const saved = row.returnLoads?.find(v => v.episodeId === episodeId);
  const c = slimLoad(saved);
  if (!c) return { group: saved ? 'unknown' : fallback, detail: '' };
  const group = loadGroup(c);
  const detail = tabDetails(c, true);
  if (group === 'unknown') detail.unshift(pressureDetail(c));
  return { group, peak: c.cpuPeak, detail: detail.join(' · ') };
}

// Name the selected recording even if it predates load collection. A
// neighbouring gesture, a whole-view average or a later return cannot
// stand in for this episode. With no selection there is nothing to label.
export function replayLoad(n) {
  if (!Number.isSafeInteger(n?.episodeId) || n.episodeId <= 0 || n.afterReach ||
      n.caught === 'no-telemetry' || !['jerk', 'visual'].includes(n.category)) return '';
  return episodeLoad(n.loadContext);
}

export function episodeLoad(context) {
  const c = slimLoad(context);
  const state = loadGroup(c) === 'unknown' ? 'unknown (' + pressureDetail(c) + ')' : pressureDetail(c);
  return ['System CPU pressure ' + state, ...deviceLoadDetails(c)].join(' · ');
}

export function loadBreakdown(load) {
  if (!load) return 'System CPU pressure unknown';
  const line = (label, b) => b.episodes && label + ' ' + b.skips + '/' + b.frames +
    (b.per1k != null ? ' (' + b.per1k + ' per 1000)' : '');
  return [
    'System CPU pressure' + (load.cpuPeak ? ' peaked at ' + load.cpuPeak : ' unknown'),
    ...deviceLoadDetails(load),
    'Skips/frames by CPU pressure',
    line('serious or critical', load.pressure),
    line('nominal or fair', load.lower),
    line('unknown', load.unknown),
    load.external?.episodes && line('external machine load', load.external),
  ].filter(Boolean).join(' · ');
}
