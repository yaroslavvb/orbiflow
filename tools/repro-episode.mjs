#!/usr/bin/env node
// repro-episode.mjs — fetch a logged telemetry episode (or local sanitized fixture) and replay it in Chrome via Playwright.
//
// Usage:
//   node tools/repro-episode.mjs <episodeId> [--api https://fn-telemetry.mathornament.workers.dev] [--url <pageUrl>] [--live] [--headed] [--runs 1] [--max-duration <ms>] [--fixture <path>] [--save-fixture <path>] [--json]

import { describeAliasCrops } from './jerk-daily/lib/surface-alias.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { formatHostLoad, startHostLoad } from './lib/host-load.mjs';
import { slimPresentation, timingEvidence } from './jerk-daily/lib/presentation.mjs';
import { compositorWords, cpuPressureCode, sanitizeLoadContext, screensOwn } from '../collector/src/load-context.js';
import { jetMotionSummary, sanitizeJetMotion } from '../collector/src/jet-motion.js';
import { sanitizeSurfaceView, sanitizeTransportTrim } from '../collector/src/stats-ingest.js';
import { replayParity, visualReadings, wheelPathGap } from '../src/repro.js';
import { recordedRingWrap, ringWrapForView, describeRingWrap } from '../src/ring-wrap.js';
import { recordedRiemannPole, readRiemannPole, describeRiemannPole } from '../src/riemann-pole.js';
import { recordedUnfoldSeams, describeUnfoldSeams } from '../src/unfold-seams.js';
import { usesClockCopies } from '../src/print-kinds.js';
import { serveFolder } from './lib/serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.join(here, '..', 'docs');
const DEFAULT_API = 'https://fn-telemetry.mathornament.workers.dev';
const LIVE_CUT_URL = 'https://yaroslavvb.github.io/orbiflow/';

const PII_KEYS = new Set([
  'ip', 'iphash', 'clientip', 'remoteaddr', 'remoteip', 'cfip',
  'geo', 'location', 'clientlocation', 'city', 'region', 'country', 'colo', 'asn', 'asorganization',
  'lat', 'lon', 'latitude', 'longitude', 'postal', 'postalcode', 'timezone',
  'deviceid', 'devid', 'sessionid', 'sess', 'userid', 'owner', 'email',
  'devicename', 'customname', 'devicelabel', 'autoname', 'hostname', 'serial', 'udid',
]);

/** Strip personal identifiers, network addresses, and locations from an episode record or fixture. */
export function sanitizeEpisodeFixture(ep) {
  if (!ep || typeof ep !== 'object') return ep;
  const scrub = (val, depth = 0) => {
    if (depth > 16) return null;
    if (val === null || val === undefined) return val;
    if (Array.isArray(val)) return val.map((item) => scrub(item, depth + 1));
    if (typeof val !== 'object') return val;
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (PII_KEYS.has(k.toLowerCase().replace(/[-_ ]/g, ''))) continue;
      if (k === 'transportTrim') out[k] = sanitizeTransportTrim(v);
      else if (k === 'jetMotion') out[k] = sanitizeJetMotion(v);
      else out[k] = k === 'loadContext' ? sanitizeLoadContext(v) : scrub(v, depth + 1);
    }
    return out;
  };
  return scrub(ep, 0);
}

export function parseArgs(argv) {
  const out = {
    episodeId: '',
    api: DEFAULT_API,
    url: '',
    live: false,
    headed: false,
    runs: 1,
    maxDurationMs: null,
    fixture: '',
    saveFixture: '',
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--api') out.api = (argv[++i] || DEFAULT_API).replace(/\/+$/, '');
    else if (a === '--url') out.url = argv[++i] || '';
    else if (a === '--live') out.live = true;
    else if (a === '--headed') out.headed = true;
    else if (a === '--runs') out.runs = Math.max(1, parseInt(argv[++i] || '1', 10) || 1);
    else if (a === '--max-duration') {
      const n = Number(argv[++i]);
      out.maxDurationMs = Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    } else if (a === '--fixture') out.fixture = argv[++i] || '';
    else if (a === '--save-fixture') out.saveFixture = argv[++i] || '';
    else if (a === '--json') out.json = true;
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node tools/repro-episode.mjs <episodeId> [--api URL] [--url PAGE_URL] [--live] [--headed] [--runs N] [--max-duration MS] [--fixture FILE] [--save-fixture FILE] [--json]');
      process.exit(0);
    } else if (!a.startsWith('-') && !out.episodeId) {
      out.episodeId = a;
    }
  }
  return out;
}

export function buildTargetUrl(baseUrl, ep, episodeId, api, { reproAuto = true } = {}) {
  const cleanBase = String(baseUrl || '').split('#')[0];
  let hash = String(ep?.startUrlHash || ep?.urlHash || ep?.url || '').replace(/^#/, '');
  let keptParts = hash
    .split('&')
    .filter((p) => p && !/^repro=/i.test(p) && !/^api=/i.test(p) && !/^reproAuto=/i.test(p));
  if (keptParts.length === 0) {
    if (ep?.sig) keptParts.push(`k=${encodeURIComponent(ep.sig)}`);
    if (ep?.print) keptParts.push(`print=${encodeURIComponent(ep.print)}`);
    if (ep?.chart) keptParts.push(`chart=${encodeURIComponent(ep.chart)}`);
  }
  // Deferred address writes can leave the previous tile in both hashes.
  // Preserve the camera and the stored choice hidden behind Cut or a guest.
  const drawing = sanitizeSurfaceView(ep?.diagnostics?.surfaceView || ep?.surfaceView);
  const forced = ep?.decomposing || ['zip', 'unfold'].includes(ep?.mode)
    || keptParts.some(p => /^(?:dec=1$|zip=|unf=)/.test(p));
  if (drawing && !forced) {
    keptParts = keptParts.filter(p => !/^(?:sv|tab)=/.test(p));
    keptParts.push('tab=surface');
    if (drawing !== 'figure') keptParts.push('sv=' + drawing);
  }
  const hasRate = keptParts.some((p) => /^rate=/i.test(p));
  const epRate = ep?.rate ?? ep?.playRate ?? ep?.diagnostics?.play?.rate ?? ep?.diagnostics?.ui?.rate;
  if (!hasRate && epRate != null && Number.isFinite(Number(epRate)) && Number(epRate) !== 0 && Number(epRate) !== 1) {
    keptParts.push(`rate=${encodeURIComponent(String(epRate))}`);
  }
  const hasDir = keptParts.some((p) => /^dir=/i.test(p));
  const epDir = ep?.dir ?? ep?.dirDeg ?? ep?.diagnostics?.play?.dirDeg;
  if (!hasDir && epDir != null && Number.isFinite(Number(epDir))) {
    keptParts.push(`dir=${encodeURIComponent(String(epDir))}`);
  }
  if (episodeId) keptParts.push(`repro=${encodeURIComponent(episodeId)}`);
  if (api) keptParts.push(`api=${encodeURIComponent(api)}`);
  if (!reproAuto) keptParts.push('reproAuto=0');
  return `${cleanBase}#${keptParts.join('&')}`;
}

export function computeReplayTimeoutMs(ep, maxDurationMs = null) {
  let targetMs = 2000;
  if (Number.isFinite(Number(ep?.durationMs)) && Number(ep.durationMs) > 0) {
    targetMs = Number(ep.durationMs);
  } else if (Number.isFinite(Number(ep?.frames)) && Number(ep.frames) > 0) {
    const hz = Number(ep?.drawHz || ep?.hz) || 60;
    targetMs = (Number(ep.frames) / hz) * 1000;
  }
  if (Number.isFinite(Number(maxDurationMs)) && Number(maxDurationMs) > 0) {
    targetMs = Math.min(targetMs, Number(maxDurationMs));
  }
  return Math.max(45000, Math.round(targetMs + 30000));
}

// At 1× a 2× recording exercises only a quarter of the original pixels.
// Bound untrusted fixture sizes, including the physical backing store.
export function replayScreen(device) {
  const vp = typeof device?.vp === 'string' && /^(\d+)x(\d+)$/.exec(device.vp);
  const viewport = vp && +vp[1] >= 320 && +vp[2] >= 320
    ? { width: Math.min(1920, +vp[1]), height: Math.min(1200, +vp[2]) }
    : { width: 1280, height: 860 };
  const dpr = device?.dpr;
  const deviceScaleFactor = Number.isFinite(dpr) && dpr >= 0.5
    ? Math.min(dpr, 4, 4096 / Math.max(viewport.width, viewport.height)) : 1;
  return { viewport, deviceScaleFactor };
}

function formatSanitizedDevice(ep) {
  const d = ep?.device && typeof ep.device === 'object' ? ep.device : null;
  if (!d) return '';
  const desc = [d.deviceClass || d.formFactor, d.os, d.browser, d.gpuLabel].filter(Boolean).join(' · ') || 'unknown';
  const vp = d.vp || '';
  const dpr = d.dpr || 1;
  return `${desc}${vp ? ` (${vp} @${dpr}x)` : ''}`;
}

function recordedLoadLine(load) {
  const fields = [`CPU pressure ${load.cpuStatus}`];
  if (load.cpuPeak) fields.push(`peak ${load.cpuPeak}${load.cpuLast ? ', last ' + load.cpuLast : ''}`);
  if (load.cpuAgeMs != null) fields.push(`sample age ${load.cpuAgeMs} ms`);
  if (load.lagSamples > 0) fields.push(`timer late ${load.lagLate ?? '?'}/${load.lagSamples}, max ${load.lagMaxMs ?? '?'} ms`);
  if (load.longTaskTotalMs != null) fields.push(`long tasks ${load.longTaskTotalMs} ms`);
  return `Recorded browser · ${fields.join(' · ')}`;
}

// The retained anomalies are a sample. Neither a high peak nor a long
// interval in the summary establishes that a detector fired.
function motionEvidence(jetMotion, kinds, gaps) {
  const evidence = jetMotion ? { jetMotion } : {};
  const alerts = kinds.filter(k => ['sampled-scene-repeat', 'sampled-scene-pulse', 'sampled-scene-fringe', 'sampled-scene-ribs', 'sampled-scene-raised-ground'].includes(k));
  if (alerts.length) evidence.sceneAlerts = [...new Set(alerts)];
  for (const gap of gaps) {
    const { source, durationMs, thresh } = gap;
    if (['pattern', 'surface', 'pane'].includes(source) && Number.isFinite(durationMs) &&
        durationMs > (evidence.drawGap?.durationMs ?? 0) && Number.isFinite(thresh) && thresh > 0) {
      evidence.drawGap = { source, durationMs, thresh };
    }
  }
  return evidence;
}

function hasMotionFields(data) {
  return data && typeof data === 'object' && ('jetMotion' in data || 'sceneAlerts' in data || 'drawGap' in data);
}

function hasGhostReadings(data) {
  return data?.ghostSamples != null || data?.ghostMax > 0 || data?.ghostStepPx > 0;
}

// Older bundles may say "full" even when only a subset was recorded.
export function recordingResult(ep, result) {
  const trim = sanitizeTransportTrim(ep?.diagnostics?.transportTrim) ?? sanitizeTransportTrim(ep?.transportTrim);
  const parity = replayParity(result ?? {}, trim, ep);
  let out = trim || parity.partialReason !== result?.partialReason
    ? { ...result, ...parity, ...(trim && { transportTrim: trim }) } : result;
  // Recover the original even when replaying against a pre-meter bundle.
  const events = Array.isArray(ep?.anomalies) ? ep.anomalies : [];
  const recorded = motionEvidence(sanitizeJetMotion(ep?.diagnostics?.jetMotion) ?? sanitizeJetMotion(ep?.jetMotion),
    events.map(e => e?.kind), events.filter(e => e?.kind === 'draw-gap'));
  const starts = ep?.webkitBegunLate ?? ep?.diagnostics?.webkitBegunLate;
  const timing = ep && slimPresentation(ep);
  if (timing) recorded.presentation = timing;
  if (Number.isSafeInteger(starts) && starts >= 0) recorded.webkitBegunLate = starts;
  const visual = visualReadings(ep).visual;
  if (hasGhostReadings(visual)) recorded.visual = { ...out?.original?.visual, ...visual };
  const join = recordedRingWrap(ep);
  if (join) recorded.ringWrap = join;
  const seams = recordedUnfoldSeams(ep);
  if (seams) recorded.unfoldSeams = seams;
  const pole = recordedRiemannPole(ep);
  if (pole) recorded.riemannPole = pole;
  if (Object.keys(recorded).length || hasMotionFields(out?.original) || out?.original?.ringWrap || out?.original?.unfoldSeams || out?.original?.riemannPole) {
    const { jetMotion, sceneAlerts, drawGap, ringWrap, unfoldSeams, riemannPole, ...other } = out?.original ?? {};
    out = { ...out, original: { ...other, ...recorded } };
  }
  const r = out?.replay;
  if (hasMotionFields(r) || r?.ringWrap || r?.unfoldSeams || r?.riemannPole) {
    const { jetMotion, sceneAlerts, drawGap, ringWrap, unfoldSeams, riemannPole, ...other } = r;
    const observed = motionEvidence(sanitizeJetMotion(jetMotion), Array.isArray(sceneAlerts) ? sceneAlerts : [],
      drawGap ? [drawGap] : []);
    // Only the replay runner can explicitly report a measured empty list.
    if (Array.isArray(sceneAlerts) && !sceneAlerts.length) observed.sceneAlerts = [];
    const sample = ringWrapForView(ep, ringWrap);
    if (sample) observed.ringWrap = sample;
    const outlines = recordedUnfoldSeams({ mode: ep?.mode, frames: r.frames, unfoldSeams });
    if (outlines) observed.unfoldSeams = outlines;
    // The replay observer only samples freshly drawn Pattern frames.
    if (ep?.chart === 'riemann' && readRiemannPole(riemannPole)) observed.riemannPole = readRiemannPole(riemannPole);
    out = { ...out, replay: { ...other, ...observed } };
  }
  // Completing every input does not establish that the two timing samples
  // were comparable. Keep the two machines distinct, including in JSON.
  const timingCautions = [];
  if (cpuPressureCode(ep?.diagnostics?.loadContext) === 2) timingCautions.push('recorded-cpu-pressure');
  if (result?.hostLoad?.highCpu === true) timingCautions.push('replay-host-busy');
  if (result?.hostLoad?.headless === true) timingCautions.push('headless-replay');
  return timingCautions.length ? { ...out, timingCautions } : out;
}

function ghostSummary(data) {
  if (data?.ghostResetDuringRun || data?.resetDuringRun) return 'unavailable after meter reset';
  if (!hasGhostReadings(data)) return 'unavailable';
  if (data.ghostSamples === 0) return '0 samples · risk unavailable';
  const fields = [data.ghostSamples == null ? 'sample count unknown'
    : `${data.ghostFrames} of ${data.ghostSamples} samples at risk${data.ghostLostDetail ? ' (partial)' : ''}`];
  // The fastest step and highest score can come from different frames.
  if (data.ghostMax != null) fields.push('peak score ' + data.ghostMax);
  if (data.ghostStepPx != null) fields.push(`largest step ${data.ghostStepPx} CSS px`);
  if (data.ghostMovingFrames === 0) fields.push('no steps eligible for shutter coverage');
  else if (data.ghostMovingFrames > 0) {
    fields.push(`shutter active on ${data.ghostShutterFrames}/${data.ghostMovingFrames} steps ≥3 CSS px`);
  } else if (data.shutterCoveredPct != null) fields.push(`reported shutter coverage ${data.shutterCoveredPct}% (count unknown)`);
  return fields.join(' · ');
}

export function formatReproReport(runIdx, totalRuns, ep, result, { replayBuildId = null } = {}) {
  const res = recordingResult(ep, result);
  const o = res?.original || {};
  const r = res?.replay || {};
  const lines = [];
  const label = totalRuns > 1 ? `Run ${runIdx}/${totalRuns}` : 'Result';
  const statusTag = res?.status ? ` [${res.status}${res.parity ? `/${res.parity}` : ''}]` : '';
  lines.push(`\n=== ${label} (episode #${res?.id || ep?.id || '?'})${statusTag} ===`);
  const origBuild = ep?.buildId || o.buildId || '?';
  const repBuild = replayBuildId || res?.replayBuildId || '?';
  const buildMismatch = origBuild !== '?' && repBuild !== '?' && origBuild !== repBuild;
  lines.push(`Build:    orig=${origBuild} · replay=${repBuild}${buildMismatch ? '  [BUILD MISMATCH — evidence gap]' : ''}`);
  lines.push(`View:     ${ep?.sig || o.sig || '?'} · ${ep?.print || o.print || '?'} · ${ep?.chart || o.chart || '?'}${ep?.mode ? ` (${ep.mode})` : ''}`);
  const expected = Array.isArray(res?.expectedActions)
    ? res.expectedActions.join(', ') || '(none)'
    : (ep?.primaryAction || (Array.isArray(ep?.actions) && ep.actions.length ? ep.actions.join(', ') : 'idle'));
  const executed = Array.isArray(res?.executedActions) && res.executedActions.length
    ? res.executedActions.join(', ')
    : '(none)';
  lines.push(`Action:   primary=${ep?.primaryAction || o.primaryAction || '?'} · expected=[${expected}] · executed=[${executed}]`);
  const devStr = formatSanitizedDevice(ep);
  if (devStr) lines.push(`Orig Dev: ${devStr}`);
  if (res.screen) lines.push(`Replay viewport · ${res.screen.vp} CSS px @${res.screen.dpr}x`);
  const recorded = sanitizeLoadContext(ep?.diagnostics?.loadContext);
  if (recorded) lines.push(recordedLoadLine(recorded));
  if (compositorWords(recorded)) lines.push(`Recorded Mac · ${screensOwn(ep) || compositorWords(recorded)}`);
  if (ep?.chart === 'riemann') {
    lines.push('Infinity · recorded ' + (describeRiemannPole(o.riemannPole) || 'unmeasured'));
    lines.push('Infinity · replay ' + (describeRiemannPole(r.riemannPole) || 'unmeasured'));
  }
  if (ep?.mode === 'unfold') {
    lines.push('Seams · recorded ' + (describeUnfoldSeams(o.unfoldSeams) || 'unmeasured'));
    lines.push('Seams · replay ' + (describeUnfoldSeams(r.unfoldSeams) || 'unmeasured'));
  }
  if (ep?.chart === 'ring' && ['jets', 'fluid'].includes(ep.print)) {
    lines.push('Ring join · recorded ' + (describeRingWrap(o.ringWrap) || 'unmeasured'));
    lines.push('Ring join · replay ' + (describeRingWrap(r.ringWrap) || 'unmeasured'));
  }
  const pan = ep?.diagnostics?.panDrift ?? ep?.panDrift;
  const steps = Array.isArray(ep?.trace) ? ep.trace.filter(s => s?.op === 'wheel' || s?.op === 'zoom') : [];
  if (pan || r.panDrift || steps.length) {
    const describe = p => p?.samples > 0 && Number.isFinite(p.maxErrorPx)
      ? `${p.maxErrorPx} CSS px peak in ${p.samples} steps`
      : (p?.skipped ? 'no eligible steps' : 'unknown');
    lines.push(`Pan error · recorded ${describe(pan)} · replay ${describe(r.panDrift)}`);
    const summed = steps.filter(s => wheelPathGap(s) === 'missing').length;
    if (summed) lines.push(`Wheel path unavailable in ${summed} ${summed === 1 ? 'batch' : 'batches'}. Replaying totals cannot recover the direction changes.`);
    const longest = steps.reduce((best, step) => Number.isFinite(step.maxGapMs) && step.maxGapMs > (best?.maxGapMs ?? 0) ? step : best, null);
    if (longest) {
      const at = Number.isFinite(longest.gapAtMs) && Number.isFinite(longest.t) ? ` at episode +${longest.t + longest.gapAtMs} ms` : '';
      const timing = Number.isFinite(longest.gapEventMs) && Number.isFinite(longest.gapDispatchMs)
        ? `browser events ${longest.gapEventMs} ms apart · later event waited ${longest.gapDispatchMs} ms`
        : 'event timing unknown';
      lines.push(`Recorded wheel dispatch gap · ${longest.maxGapMs} ms${at} · ${timing}`);
    }
  }
  const origDur = res?.recordedDurationMs ?? o.durationMs ?? ep?.durationMs ?? null;
  const repDur = res?.replayedDurationMs ?? null;
  const origFrames = res?.recordedFrames ?? o.frames ?? ep?.frames ?? 0;
  const repFrames = res?.replayedFrames ?? r.frames ?? 0;
  const motionRate = v => Number.isFinite(v) ? v + ' fps' : 'unknown';
  lines.push(`Original: ${o.skips ?? 0} skips in ${origFrames} frames${origDur != null ? ` (${origDur} ms)` : ''} | ${o.fps > 0 ? o.fps : 'unknown'} fps @ ${o.hz > 0 ? o.hz : 'unknown'} Hz | handover ${o.handoverUsualMs ?? 0}/${o.handoverMaxMs ?? 0} ms | work ${o.frameWorkMaxMs ?? 0} ms | shownLate ${o.maxShownLateMs ?? 0} ms`);
  lines.push(`Replay:   ${r.skips ?? 0} skips${Number.isFinite(r.skipRuns) ? ` (${r.skipRuns} by the count of the builds before Sat 12 Dec 2026)` : ''} in ${repFrames} frames${repDur != null ? ` (${repDur} ms)` : ''} | ${r.fps > 0 ? r.fps : 'unknown'} fps @ ${r.hz > 0 ? r.hz : 'unknown'} Hz | handover ${r.handoverUsualMs ?? 0}/${r.handoverMaxMs ?? 0} ms | work ${r.frameWorkMaxMs ?? 0} ms | int p95/worst ${r.intervalP95Ms ?? 0}/${r.intervalWorstMs ?? 0} ms`);
  if (Number.isFinite(o.fpsMotion ?? ep?.fpsMotion) || Number.isFinite(r.fpsMotion)) {
    lines.push(`Motion rate from picture holds · recorded ${motionRate(o.fpsMotion ?? ep?.fpsMotion)} · replay ${motionRate(r.fpsMotion)}. The frame rates above measure draw intervals.`);
  }
  if (o.presentation) lines.push(`Recorded on device · ${timingEvidence(o.presentation)}`);
  if (o.webkitBegunLate > 0 || r.webkitBegunLate > 0) {
    lines.push(`Late WebKit starts · recorded ${o.webkitBegunLate ?? 'unknown'} · replay ${r.webkitBegunLate ?? 'unknown'}. A late start alone cannot confirm a missed picture.`);
  }
  if (o.jetMotion || r.jetMotion || o.sceneAlerts || r.sceneAlerts || ['jets', 'fluid'].includes(ep?.print ?? o.print)) {
    for (const [label, data] of [['Recorded', o], ['Replay', r]]) {
      const alerts = data.sceneAlerts ? data.sceneAlerts.join(', ') || 'none' : 'unknown';
      lines.push(`${label} Jets motion · ${jetMotionSummary(data.jetMotion) || 'unknown'} · scene alerts ${alerts}`);
    }
  }
  if (r.shadersReadyMs !== undefined) {
    lines.push(Number.isFinite(r.shadersReadyMs)
      ? `Shader preparation continued through the first ${r.shadersReadyMs} ms of replay`
      : 'Shader preparation was still pending at the end of replay');
  }
  if (o.drawGap || r.drawGap) {
    const describe = gap => gap ? `${gap.source} ${gap.durationMs} ms (threshold ${gap.thresh} ms)` : 'unknown';
    lines.push(`Longest draw gap · recorded ${describe(o.drawGap)} · replay ${describe(r.drawGap)}`);
    const timing = r.gapTiming;
    if (r.drawGap && timing) {
      const parts = [`Replay gap ended at ${timing.endMs} ms`];
      if (timing.coldStart) parts.push('cold start');
      if (timing.callback) parts.push(`intervening callback ${timing.callback}`);
      if (Number.isFinite(timing.prevWorkMs)) parts.push(`prior frame work ${timing.prevWorkMs} ms`);
      for (const key of ['before', 'after']) {
        const f = timing[key];
        if (f) parts.push(`script ${key} ${f.scriptMs} ms` + (f.stage ? ` (${f.stage} ${f.stageMs} ms)` : ''));
      }
      lines.push(parts.join(' · '));
    }
  }
  const originalVisual = o.visual || visualReadings(ep).visual;
  if (originalVisual || r.visual) {
    for (const [label, data] of [['Recorded', originalVisual], ['Replay', r.visual]]) {
      const fields = [];
      for (const [k, name] of [['pops', 'pops'], ['anomalyCount', 'anomaly records'], ['blankProbes', 'blank probes'],
        ['popReadbacks', 'readbacks'], ['droppedComparisons', 'comparisons dropped']]) {
        if (Number.isSafeInteger(data?.[k])) fields.push(`${data[k]} ${name}`);
      }
      if (data?.copyChecks || (data?.copyChecks === 0 && usesClockCopies(ep?.print))) {
        fields.push(`${data.copyChecks} copy comparisons (${data.unalignedChecks ?? '?'} unaligned), ${data.visibleCopyChecks ?? 'unknown'} with visible copies`);
        if (data.layoutChecks != null) fields.push(`${data.layoutChecks} layout pairs, ${data.figureChecks} figure checks`);
      }
      if (data?.surfaceAliasQueued != null) {
        fields.push(`upper outline · ${describeAliasCrops(data)}`);
      }
      if (data?.patternViewportFits != null || data?.surfaceViewportFits != null) {
        fields.push(`confirmed viewport fits · Pattern ${data.patternViewportFits ?? '?'} · Surface ${data.surfaceViewportFits ?? '?'}`);
      }
      if (data?.popKinds?.length) fields.push('pop samples ' + data.popKinds.join(', '));
      if (data?.anomalyKinds?.length) fields.push('anomaly samples ' + data.anomalyKinds.join(', '));
      if (data?.resetDuringRun) fields.push('partial counts after meter reset');
      lines.push(`${label} visual checks · ${fields.join(' · ') || 'unavailable'}`);
      if (data === originalVisual && data?.pops > 0 && ep && !(ep.popRule ?? ep.diagnostics?.popRule)) {
        lines.push('The recorded pops are of the old rule. A page since 24 Dec 2026 counts far fewer for the same picture, so do not compare it with the replay.');
      }
      if (hasGhostReadings(originalVisual) || hasGhostReadings(r.visual) || r.visual?.ghostResetDuringRun) {
        lines.push(`${label} estimated ghosting · ${ghostSummary(data)}`);
      }
      if (originalVisual?.generatorMarks || r.visual?.generatorMarks) {
        const m = data?.generatorMarks;
        lines.push(`${label} generator marks · ` + (m
          ? `${m.samples} samples${data.ghostLostDetail ? ' (partial)' : ''} · ${m.drawn} drawn · ${m.empty} empty · ${m.samples - m.drawn - m.empty} unverified · ${m.sharp} sharp over blur · ${m.exposed} exposed · ${m.ghostFrames} at risk`
          : 'unavailable'));
      }
    }
  }
  if (res?.hostLoad) lines.push(`Replay host · ${formatHostLoad(res.hostLoad)}`);
  if (res?.timingCautions?.length) lines.push(`Timing uncertain · ${res.timingCautions.join(', ')}. Check on the original screen under low load before attributing a slowdown. Retain visual evidence.`);
  if (res?.status === 'unsupported') {
    lines.push(`UNSUPPORTED: missingOp=${res.missingOp || '?'} (${(res.unsupportedOps || []).join(', ')}) — evidence gap, does NOT pass`);
  }
  if (res?.transportTrim) {
    const t = res.transportTrim;
    if (t.reason === 'capture') lines.push(`Trace limit reached · ${t.traceDropped} steps omitted at capture`);
    else lines.push(`Original recording · ${t.originalBytes} bytes · omitted rows by kind · trace ${t.traceDropped}, swipes ${t.swipesDropped}, anomalies ${t.anomaliesDropped}, pops ${t.popsDropped}, skips ${t.skipsDropped}`);
  }
  if (res?.partial) {
    lines.push(`PARTIAL REPLAY: replayed ${repDur ?? '?'} ms (${repFrames} frames) of recorded ${origDur ?? '?'} ms (${origFrames} frames) — ${res.partialReason || 'shortened'} (does NOT clear device report)`);
  }
  if (Array.isArray(r.topStages) && r.topStages.length > 0) {
    lines.push('Top perf stages:');
    for (const s of r.topStages) {
      lines.push(`  - ${s.name.padEnd(20)} mean=${s.meanMs.toFixed(2)} ms  p95=${s.p95Ms.toFixed(2)} ms  max=${s.maxMs.toFixed(2)} ms`);
    }
  }
  return lines.join('\n');
}

function printResult(runIdx, totalRuns, ep, res, meta) {
  console.log(formatReproReport(runIdx, totalRuns, ep, res, meta));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.episodeId && !opts.fixture) {
    console.error('Error: missing <episodeId> or --fixture <path>. Usage: node tools/repro-episode.mjs <episodeId> [--api URL] [--url PAGE_URL] [--live] [--headed] [--runs N] [--max-duration MS] [--fixture FILE] [--save-fixture FILE] [--json]');
    process.exit(1);
  }

  let rawEp = null;
  if (opts.fixture) {
    const rawJson = JSON.parse(fs.readFileSync(path.resolve(opts.fixture), 'utf8'));
    rawEp = (rawJson && rawJson.episode) || rawJson;
  } else {
    const epRes = await fetch(`${opts.api}/api/episodes/${encodeURIComponent(opts.episodeId)}`);
    if (!epRes.ok) {
      console.error(`Failed to fetch episode ${opts.episodeId} from ${opts.api}: HTTP ${epRes.status}`);
      process.exit(1);
    }
    const epJson = await epRes.json();
    rawEp = (epJson && epJson.episode) || epJson;
  }
  if (!rawEp || typeof rawEp !== 'object') {
    console.error('Invalid episode JSON');
    process.exit(1);
  }
  const ep = sanitizeEpisodeFixture(rawEp);
  if (opts.saveFixture) {
    fs.mkdirSync(path.dirname(path.resolve(opts.saveFixture)), { recursive: true });
    fs.writeFileSync(path.resolve(opts.saveFixture), JSON.stringify(ep, null, 2));
  }

  const { chromium } = await loadPlaywright();
  let srv = null;
  let pageBaseUrl = opts.url;
  if (!pageBaseUrl) {
    if (opts.live) {
      pageBaseUrl = LIVE_CUT_URL;
    } else {
      const targetHtml = 'index.html';
      if (!fs.existsSync(path.join(docsDir, targetHtml))) {
        console.error(`Local bundle missing: ${path.join(docsDir, targetHtml)}. Pass --live or --url, or run npm run build first.`);
        process.exit(1);
      }
      srv = await serveFolder(docsDir);
      pageBaseUrl = `${srv.origin}/${targetHtml}`;
    }
  }

  const epIdLabel = opts.episodeId || String(ep.id ?? 'fixture');
  const targetUrl = buildTargetUrl(pageBaseUrl, ep, epIdLabel, opts.api, { reproAuto: false });
  if (!opts.json) console.log(`Opening ${targetUrl}`);

  const browser = await chromium.launch({
    executablePath: resolveChromeBin(),
    headless: !opts.headed,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const runResults = [];
  let hadGapOrError = false;
  try {
    const ctx = await browser.newContext({ ...replayScreen(ep.device), serviceWorkers: 'block' });
    // Intercept outbound telemetry posts so local/CI replays never pollute the collector store.
    await ctx.route('**/api/ingest*', (route) => route.fulfill({ status: 204, body: '' }));
    // The replay bar loads its metadata even with auto-play disabled.
    // Serve the same sanitized episode as the replay, including offline fixtures.
    // There is no reason to spend another collector read or race the run with
    // a late network failure.
    const episodePath = '/api/episodes/' + encodeURIComponent(epIdLabel);
    await ctx.route(url => url.pathname === episodePath, route => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*' }, json: { episode: ep },
    }));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    const timeoutMs = computeReplayTimeoutMs(ep, opts.maxDurationMs);
    const loadRecording = async () => {
      await page.goto(targetUrl, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof window.orbiflow?.repro?.run === 'function', null, { timeout: 20000 });
    };
    await loadRecording();

    const replayBuildId = await page.evaluate(() => (
      window.__ORBIFLOW_BUILD__
      || window.orbiflow?.build?.id
      || window.orbiflow?.state?.()?.buildId
      || document.querySelector('meta[name="orbiflow-build"]')?.content
      || null
    ));
    const runOpts = opts.maxDurationMs ? { maxDurationMs: opts.maxDurationMs } : {};

    for (let i = 1; i <= opts.runs; i++) {
      // A hash-only navigation would keep the last turn, guest or Cut state.
      if (i > 1) {
        await page.goto('about:blank');
        await loadRecording();
      }
      const screen = await page.evaluate(() => ({ vp: innerWidth + 'x' + innerHeight, dpr: +devicePixelRatio.toFixed(2) }));
      let deadline;
      const finishLoad = startHostLoad({ headless: !opts.headed });
      const res = await Promise.race([
        page.evaluate(({ episode, runOpts: ro }) => window.orbiflow.repro.run(episode, ro), { episode: ep, runOpts }),
        new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error(`Replay timed out after ${timeoutMs} ms`)), timeoutMs);
        }),
      ]).finally(() => clearTimeout(deadline));
      const annotated = recordingResult(ep, { ...res, replayBuildId, screen, hostLoad: finishLoad() });
      runResults.push(annotated);
      if (annotated.transportTrim || res?.status === 'unsupported' || res?.status === 'error') hadGapOrError = true;
      if (!opts.json) printResult(i, opts.runs, ep, annotated, { replayBuildId });
    }

    if (opts.json) {
      console.log(JSON.stringify({
        episodeId: epIdLabel,
        replayBuildId,
        originalBuildId: ep.buildId || null,
        originalLoadContext: ep.diagnostics?.loadContext ?? null,
        originalPanDrift: ep.diagnostics?.panDrift ?? ep.panDrift ?? null,
        runs: runResults,
        errors,
      }, null, 2));
    } else if (errors.length) {
      console.warn(`\nPage errors (${errors.length}):`);
      for (const err of errors) console.warn(`  ! ${err}`);
    }
  } finally {
    await browser.close();
    if (srv) {
      srv.server.closeAllConnections?.();
      await new Promise((resolve) => srv.server.close(resolve));
    }
  }
  if (hadGapOrError) process.exitCode = 2; // Let a piped JSON report finish writing.
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && !process.env.NODE_TEST_CONTEXT) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
