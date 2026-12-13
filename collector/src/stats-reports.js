// stats-reports.js — summary aggregation, CSV/Markdown exports, and AI agent reports.

import { interactionFromEpisodes } from './interaction.js';
import { round1, round2, round3 } from './stats-ingest.js';
import { lookupApproxLocation } from './stats-geo.js';
import {
  GH_BASE_CUT,
  GH_BASE_ORBIFLOW,
  SPACESHEEP_BASE,
  SPACESHEEP_BASE_ORBIFLOW,
  pageOf,
  reproCliFor,
  reproRepoFor,
  buildReproSteps,
  buildReproUrls,
  rowToEpisode,
} from './stats-episodes.js';

function emptySkipBreakdown() {
  return {
    cpuJs: 0,
    shaderCompile: 0,
    fboAlloc: 0,
    gpuBackpressure: 0,
    inputCadence: 0,
    displayExternal: 0,
  };
}

const CADENCE_JERK_KINDS = new Set(['drag-cadence-jerk', 'wheel-cadence-jerk', 'motion-cadence-jerk']);

function classifyHzBucket(hzVal, pacerDivVal) {
  if (hzVal >= 50 && hzVal <= 70) return '60 Hz';
  if (hzVal >= 110 && hzVal <= 130) {
    const d = pacerDivVal >= 1 ? Math.round(pacerDivVal) : 1;
    return d >= 2 ? `120 Hz (div${d})` : '120 Hz (div1)';
  }
  return 'Other Hz';
}

function accumulateSkipBreakdown(target, ep) {
  const sb = ep.skipBreakdown || ep.diagnostics?.skipBreakdown || null;
  if (sb && typeof sb === 'object') {
    for (const k of Object.keys(target)) {
      target[k] += Number(sb[k]) || 0;
    }
    return;
  }
  if (ep.causes && Number(ep.causes.screen) > 0) {
    target.displayExternal += Number(ep.causes.screen) || 0;
  }
  for (const an of ep.anomalies || []) {
    if (an && CADENCE_JERK_KINDS.has(an.kind)) target.inputCadence += 1;
  }
}

function createAggSlot(base) {
  return {
    ...base,
    episodes: 0,
    skippedEpisodes: 0,
    smoothEpisodes: 0,
    poppedEpisodes: 0,
    tierChangedEpisodes: 0,
    softEpisodes: 0,
    blurryEpisodes: 0,
    ghostedEpisodes: 0,
    severeGhostEpisodes: 0,
    anomalyEpisodes: 0,
    skips: 0,
    pops: 0,
    tierChanges: 0,
    popReadbacks: 0,
    totalAnomalies: 0,
    totalBlankFrames: 0,
    frames: 0,
    fpsSum: 0,
    fpsCount: 0,
    hzSum: 0,
    hzCount: 0,
    drawHzSum: 0,
    drawHzCount: 0,
    maxPacerDiv: 0,
    maxHandoverMs: 0,
    maxWorkMs: 0,
    maxIntervalMs: 0,
    maxShownLateMs: 0,
    maxDelayMs: 0,
    maxPopScore: 0,
    maxGhostScore: 0,
    maxGhostStepPx: 0,
    worstPpt: null,
    worstCenterBlurRatio: null,
    gpuMsP95Max: 0,
    gpuMsMax: 0,
    gpuQueueMsMax: 0,
    gpuInFlightMax: 0,
    fboPassesMax: 0,
    drawCallsMax: 0,
    lastTs: 0,
    sampleEpisodeId: null,
    sampleStartHash: '',
    sampleHost: '',
    sampleApp: 'cut',
    _bestScore: -1,
    _stageStats: new Map(),
    _causes: {},
    _skipBreakdown: emptySkipBreakdown(),
    _popCauses: {},
    _anomalyKinds: {},
    _slowNotes: new Set(),
  };
}

function accumulateSlot(slot, row, ep) {
  slot.episodes += 1;
  if (row.skips > 0) slot.skippedEpisodes += 1;
  else slot.smoothEpisodes += 1;
  if (ep.pops > 0) slot.poppedEpisodes += 1;
  if (ep.tierChanges > 0) slot.tierChangedEpisodes += 1;
  const wg = ep.fidWorstGrade || ep.fidGrade || '';
  if (wg === 'blurry') slot.blurryEpisodes += 1;
  else if (wg === 'soft') slot.softEpisodes += 1;
  if ((ep.ghostMax || 0) >= 0.40) slot.ghostedEpisodes += 1;
  if ((ep.ghostMax || 0) >= 0.70) slot.severeGhostEpisodes += 1;
  if ((ep.anomalyCount || 0) > 0 || (ep.blankFrames || 0) > 0) slot.anomalyEpisodes += 1;
  slot.skips += Number(row.skips || 0);
  slot.pops += ep.pops || 0;
  slot.tierChanges += ep.tierChanges || 0;
  slot.popReadbacks += ep.popReadbacks || 0;
  slot.totalAnomalies += ep.anomalyCount || 0;
  slot.totalBlankFrames += ep.blankFrames || 0;
  slot.frames += Number(row.frames || 0);
  if (ep.maxPopScore > slot.maxPopScore) slot.maxPopScore = round2(ep.maxPopScore);
  if ((ep.ghostMax || 0) > slot.maxGhostScore) slot.maxGhostScore = round3(ep.ghostMax);
  if ((ep.ghostStepPx || 0) > slot.maxGhostStepPx) slot.maxGhostStepPx = round2(ep.ghostStepPx);
  if (ep.fidWorstPpt !== null && ep.fidWorstPpt > 0 && (slot.worstPpt === null || ep.fidWorstPpt > slot.worstPpt)) {
    slot.worstPpt = round2(ep.fidWorstPpt);
  }
  if ((ep.edgeSharpness || 0) >= 0.04 && (ep.centerBlurRatio || 0) > 0) {
    slot.worstCenterBlurRatio = slot.worstCenterBlurRatio === null
      ? round3(ep.centerBlurRatio)
      : round3(Math.min(slot.worstCenterBlurRatio, ep.centerBlurRatio));
  }
  if (Number(row.fps) > 0) {
    slot.fpsSum += Number(row.fps);
    slot.fpsCount += 1;
  }
  const hzVal = row.hz !== null && row.hz !== undefined ? Number(row.hz) : 60;
  const drawHzVal = Number(row.draw_hz) > 0 ? Number(row.draw_hz) : 60;
  const pacerDivVal = Number(row.pacer_div) > 0 ? Math.round(Number(row.pacer_div)) : 1;
  if (hzVal > 0) {
    slot.hzSum += hzVal;
    slot.hzCount += 1;
  }
  slot.drawHzSum += drawHzVal;
  slot.drawHzCount += 1;
  if (pacerDivVal > slot.maxPacerDiv) slot.maxPacerDiv = pacerDivVal;
  const ho = round2(row.handover_max_ms || 0);
  const wk = round2(row.frame_work_max_ms || 0);
  const iv = round2(row.interval_worst_ms || 0);
  const sl = round2(row.max_shown_late_ms || 0);
  const delay = Math.max(ho, wk, iv, sl);
  if (ho > slot.maxHandoverMs) slot.maxHandoverMs = ho;
  if (wk > slot.maxWorkMs) slot.maxWorkMs = wk;
  if (iv > slot.maxIntervalMs) slot.maxIntervalMs = iv;
  if (sl > slot.maxShownLateMs) slot.maxShownLateMs = sl;
  if (delay > slot.maxDelayMs) slot.maxDelayMs = round2(delay);
  if (Number(row.ts) > slot.lastTs) slot.lastTs = Number(row.ts);

  // Pick the most representative worst episode as the sample for 1-click replay
  const score = (Number(row.skips || 0) * 1000) + ((ep.pops || 0) * 800) + ((ep.anomalyCount || 0) * 700) + ((ep.ghostMax || 0) >= 0.70 ? 500 : 0) + ((ep.tierChanges || 0) * 200) + delay + ((ep.trace.length || row.has_trace) ? 50 : 0);
  if (slot.sampleEpisodeId === null || score > slot._bestScore) {
    slot._bestScore = score;
    slot.sampleEpisodeId = Number(row.id);
    slot.sampleStartHash = ep.startUrlHash;
    slot.sampleHost = ep.host;
    slot.sampleApp = ep.app;
  }

  for (const [ck, cv] of Object.entries(ep.causes || {})) {
    slot._causes[ck] = (slot._causes[ck] || 0) + (Number(cv) || 0);
  }
  accumulateSkipBreakdown(slot._skipBreakdown, ep);
  if (ep.gpuMetrics && typeof ep.gpuMetrics === 'object') {
    const gm = ep.gpuMetrics;
    if (Number(gm.gpuMsP95) > slot.gpuMsP95Max) slot.gpuMsP95Max = round2(gm.gpuMsP95);
    if (Number(gm.gpuMsMax) > slot.gpuMsMax) slot.gpuMsMax = round2(gm.gpuMsMax);
    const qMax = Number(gm.gpuQueueMsMax ?? gm.gpuQueueMs ?? 0);
    if (qMax > slot.gpuQueueMsMax) slot.gpuQueueMsMax = round2(qMax);
    const inFl = Math.round(Number(gm.gpuInFlightMax ?? gm.gpuInFlight ?? 0));
    if (inFl > slot.gpuInFlightMax) slot.gpuInFlightMax = inFl;
    if (Number(gm.fboPassesMax) > slot.fboPassesMax) slot.fboPassesMax = Math.round(Number(gm.fboPassesMax));
    if (Number(gm.drawCallsMax) > slot.drawCallsMax) slot.drawCallsMax = Math.round(Number(gm.drawCallsMax));
  }
  for (const pv of ep.popEvents || []) {
    if (pv && pv.kind) slot._popCauses[pv.kind] = (slot._popCauses[pv.kind] || 0) + 1;
  }
  for (const an of ep.anomalies || []) {
    if (an && an.kind) slot._anomalyKinds[an.kind] = (slot._anomalyKinds[an.kind] || 0) + 1;
  }
  for (const note of ep.slowNotes || []) {
    if (slot._slowNotes.size < 6) slot._slowNotes.add(note);
  }
  for (const st of ep.topStages || []) {
    let acc = slot._stageStats.get(st.name);
    if (!acc) {
      acc = { name: st.name, maxMs: 0, sumMs: 0, count: 0 };
      slot._stageStats.set(st.name, acc);
    }
    const ms = Number(st.ms || 0);
    if (ms > acc.maxMs) acc.maxMs = round2(ms);
    acc.sumMs += ms;
    acc.count += 1;
  }
}

function finalizeSlot(slot, includeDetails = false) {
  const skipRatePer1kFrames = slot.frames > 0
    ? round2((slot.skips * 1000) / slot.frames)
    : 0;
  const popRatePer1kFrames = slot.frames > 0
    ? round2((slot.pops * 1000) / slot.frames)
    : 0;
  const avgFps = slot.fpsCount > 0 ? round1(slot.fpsSum / slot.fpsCount) : 0;
  const avgHz = slot.hzCount > 0 ? round1(slot.hzSum / slot.hzCount) : 0;
  const avgDrawHz = slot.drawHzCount > 0 ? round1(slot.drawHzSum / slot.drawHzCount) : 0;
  const base = {
    episodes: slot.episodes,
    skippedEpisodes: slot.skippedEpisodes,
    smoothEpisodes: slot.smoothEpisodes,
    poppedEpisodes: slot.poppedEpisodes,
    tierChangedEpisodes: slot.tierChangedEpisodes,
    softEpisodes: slot.softEpisodes,
    blurryEpisodes: slot.blurryEpisodes,
    ghostedEpisodes: slot.ghostedEpisodes,
    severeGhostEpisodes: slot.severeGhostEpisodes,
    anomalyEpisodes: slot.anomalyEpisodes,
    skips: slot.skips,
    pops: slot.pops,
    tierChanges: slot.tierChanges,
    popReadbacks: slot.popReadbacks,
    totalAnomalies: slot.totalAnomalies,
    totalBlankFrames: slot.totalBlankFrames,
    frames: slot.frames,
    skipRatePer1kFrames,
    popRatePer1kFrames,
    avgFps,
    avgHz,
    avgDrawHz,
    maxPacerDiv: slot.maxPacerDiv,
    maxHandoverMs: slot.maxHandoverMs,
    maxWorkMs: slot.maxWorkMs,
    maxIntervalMs: slot.maxIntervalMs,
    maxShownLateMs: slot.maxShownLateMs,
    maxDelayMs: slot.maxDelayMs,
    maxPopScore: slot.maxPopScore,
    maxGhostScore: slot.maxGhostScore,
    maxGhostStepPx: slot.maxGhostStepPx,
    worstPpt: slot.worstPpt,
    worstCenterBlurRatio: slot.worstCenterBlurRatio,
    lastTs: slot.lastTs,
  };
  if (includeDetails === 'combo') {
    const topStages = [...slot._stageStats.values()]
      .sort((a, b) => b.maxMs - a.maxMs)
      .slice(0, 5)
      .map((s) => ({
        name: s.name,
        maxMs: s.maxMs,
        avgMs: round2(s.sumMs / s.count),
        count: s.count,
      }));
    return {
      key: slot.key,
      sig: slot.sig,
      kind: slot.kind,
      print: slot.print,
      chart: slot.chart,
      mode: slot.mode,
      primaryAction: slot.primaryAction,
      deviceId: slot.deviceId,
      deviceLabel: slot.deviceLabel,
      deviceClass: slot.deviceClass,
      ...base,
      topStages,
      causes: slot._causes,
      skipBreakdown: slot._skipBreakdown,
      gpuMsP95: slot.gpuMsP95Max,
      gpuMsMax: slot.gpuMsMax,
      gpuQueueMsMax: slot.gpuQueueMsMax,
      gpuInFlightMax: slot.gpuInFlightMax,
      fboPassesMax: slot.fboPassesMax,
      drawCallsMax: slot.drawCallsMax,
      popCauses: slot._popCauses,
      anomalyKinds: slot._anomalyKinds,
      slowNotes: [...slot._slowNotes],
      sampleEpisodeId: slot.sampleEpisodeId,
      sampleStartHash: slot.sampleStartHash,
      sampleHost: slot.sampleHost,
      sampleApp: slot.sampleApp,
      reproUrls: buildReproUrls({
        id: slot.sampleEpisodeId,
        startUrlHash: slot.sampleStartHash,
        app: slot.sampleApp,
      }),
    };
  }
  if (includeDetails === 'sample') {
    return {
      ...base,
      sampleEpisodeId: slot.sampleEpisodeId,
      sampleStartHash: slot.sampleStartHash,
      sampleHost: slot.sampleHost,
      sampleApp: slot.sampleApp,
    };
  }
  return base;
}

function sortGroupsDesc(a, b) {
  return (
    b.skips - a.skips ||
    b.pops - a.pops ||
    b.totalAnomalies - a.totalAnomalies ||
    b.severeGhostEpisodes - a.severeGhostEpisodes ||
    b.tierChanges - a.tierChanges ||
    b.maxGhostScore - a.maxGhostScore ||
    b.maxDelayMs - a.maxDelayMs ||
    b.episodes - a.episodes ||
    b.lastTs - a.lastTs
  );
}

function buildTimelineBuckets({ window, windowStartTs, windowEndTs, bucketFrom, bucketTo, episodeRows }) {
  if (!episodeRows.length && window === 'all' && bucketFrom === null && bucketTo === null) {
    return [];
  }
  let startTs;
  let endTs;
  let bucketCount;

  if (bucketFrom !== null && bucketTo !== null && bucketTo > bucketFrom) {
    startTs = bucketFrom;
    endTs = bucketTo;
    bucketCount = 12;
  } else if (windowStartTs !== null) {
    startTs = windowStartTs;
    let maxEnd = windowEndTs;
    for (const r of episodeRows) {
      const t1 = Number(r.ts) + 1;
      if (t1 > maxEnd) maxEnd = t1;
    }
    endTs = maxEnd;
    bucketCount = window === '1h' ? 20 : window === '24h' ? 24 : window === '7d' ? 28 : 30;
  } else {
    let minTs = Infinity;
    let maxTs = -Infinity;
    for (const r of episodeRows) {
      const t = Number(r.ts);
      if (t < minTs) minTs = t;
      if (t > maxTs) maxTs = t;
    }
    startTs = minTs;
    endTs = Math.max(maxTs + 1, minTs + 60000);
    bucketCount = 24;
  }

  const span = Math.max(bucketCount, endTs - startTs);
  const step = Math.ceil(span / bucketCount);
  const buckets = [];
  for (let i = 0; i < bucketCount; i++) {
    const bStart = startTs + i * step;
    const bEnd = bStart + step;
    buckets.push({
      bucketTs: bStart,
      bucketEndTs: bEnd,
      episodes: 0,
      skippedEpisodes: 0,
      smoothEpisodes: 0,
      poppedEpisodes: 0,
      tierChangedEpisodes: 0,
      blurryEpisodes: 0,
      ghostedEpisodes: 0,
      severeGhostEpisodes: 0,
      anomalyEpisodes: 0,
      skips: 0,
      pops: 0,
      tierChanges: 0,
      anomalies: 0,
      blankFrames: 0,
      maxPopScore: 0,
      maxGhostScore: 0,
      frames: 0,
      maxDelayMs: 0,
      maxHandoverMs: 0,
      maxWorkMs: 0,
      maxIntervalMs: 0,
      maxShownLateMs: 0,
    });
  }

  for (const row of episodeRows) {
    const ts = Number(row.ts);
    let idx = Math.floor((ts - startTs) / step);
    if (idx < 0) idx = 0;
    if (idx >= buckets.length) idx = buckets.length - 1;
    const b = buckets[idx];
    b.episodes += 1;
    if (row.skips > 0) b.skippedEpisodes += 1;
    else b.smoothEpisodes += 1;
    const pCount = Number(row.pops || 0);
    const tcCount = Number(row.tier_changes || 0);
    if (pCount > 0) b.poppedEpisodes += 1;
    if (tcCount > 0) b.tierChangedEpisodes += 1;
    if (row.fid_worst_grade === 'blurry' || row.fid_grade === 'blurry') b.blurryEpisodes += 1;
    const gm = round3(row.ghost_max || 0);
    const ac = Number(row.anomaly_count || 0);
    const bf = Number(row.blank_frames || 0);
    if (gm >= 0.40) b.ghostedEpisodes += 1;
    if (gm >= 0.70) b.severeGhostEpisodes += 1;
    if (ac > 0 || bf > 0) b.anomalyEpisodes += 1;
    b.skips += Number(row.skips || 0);
    b.pops += pCount;
    b.tierChanges += tcCount;
    b.anomalies += ac;
    b.blankFrames += bf;
    if (Number(row.max_pop_score || 0) > b.maxPopScore) b.maxPopScore = round2(row.max_pop_score);
    if (gm > b.maxGhostScore) b.maxGhostScore = gm;
    b.frames += Number(row.frames || 0);
    const ho = round2(row.handover_max_ms || 0);
    const wk = round2(row.frame_work_max_ms || 0);
    const iv = round2(row.interval_worst_ms || 0);
    const sl = round2(row.max_shown_late_ms || 0);
    const delay = round2(Math.max(ho, wk, iv, sl));
    if (ho > b.maxHandoverMs) b.maxHandoverMs = ho;
    if (wk > b.maxWorkMs) b.maxWorkMs = wk;
    if (iv > b.maxIntervalMs) b.maxIntervalMs = iv;
    if (sl > b.maxShownLateMs) b.maxShownLateMs = sl;
    if (delay > b.maxDelayMs) b.maxDelayMs = delay;
  }

  return buckets;
}

export function buildSummary({
  window,
  windowStartTs,
  windowEndTs,
  bucketFrom = null,
  bucketTo = null,
  episodeRows = [],
  noDeviceEpisodeRows = null,
  noBuildEpisodeRows = null,
  deviceRows = [],
  geoMap = null,
}) {
  const deviceMap = new Map();
  for (const d of deviceRows) {
    deviceMap.set(d.device_id, d);
  }

  let totalEpisodes = 0;
  let skippedEpisodes = 0;
  let smoothEpisodes = 0;
  let hz60Episodes = 0;
  let hz120Episodes = 0;
  let hzOtherEpisodes = 0;
  let poppedEpisodes = 0;
  let tierChangedEpisodes = 0;
  let softEpisodes = 0;
  let blurryEpisodes = 0;
  let ghostedEpisodes = 0;
  let severeGhostEpisodes = 0;
  let anomalyEpisodes = 0;
  let totalSkips = 0;
  let totalPops = 0;
  let totalTierChanges = 0;
  let totalPopReadbacks = 0;
  let totalAnomalies = 0;
  let totalBlankFrames = 0;
  let fluidEpisodes = 0;
  let fluidWithReadbacks = 0;
  let maxPopScore = 0;
  let maxGhostScore = 0;
  let maxGhostStepPx = 0;
  let worstPpt = null;
  let worstCenterBlurRatio = null;
  const anomalyKinds = {};
  let totalFrames = 0;
  let worstHandoverMs = 0;
  let worstFrameWorkMs = 0;
  let worstIntervalMs = 0;
  let worstShownLateMs = 0;
  const activeDeviceSet = new Set();
  const activeSessionSet = new Set();
  const skipBreakdown = emptySkipBreakdown();

  const comboMap = new Map();
  const actionMap = new Map();
  const printMap = new Map();
  const orbifoldMap = new Map();
  const hzMap = new Map();
  const sessionMap = new Map();
  const gpuHotspotsMap = new Map();
  const byBuildMap = new Map();

  const decodedByRow = new Map();
  for (const row of episodeRows) {
    const ep = rowToEpisode(row, deviceMap);
    decodedByRow.set(row, ep);
    totalEpisodes += 1;
    if (ep.skips > 0) skippedEpisodes += 1;
    else smoothEpisodes += 1;
    const hzVal = row.hz !== null && row.hz !== undefined ? Number(row.hz) : 60;
    const pacerDivVal = Number(row.pacer_div) > 0 ? Math.round(Number(row.pacer_div)) : 1;
    if (hzVal >= 50 && hzVal <= 70) hz60Episodes += 1;
    else if (hzVal >= 110 && hzVal <= 130) hz120Episodes += 1;
    else if (hzVal > 0) hzOtherEpisodes += 1;
    if (ep.pops > 0) poppedEpisodes += 1;
    if (ep.tierChanges > 0) tierChangedEpisodes += 1;
    const wg = ep.fidWorstGrade || ep.fidGrade || '';
    if (wg === 'blurry') blurryEpisodes += 1;
    else if (wg === 'soft') softEpisodes += 1;
    if ((ep.ghostMax || 0) >= 0.40) ghostedEpisodes += 1;
    if ((ep.ghostMax || 0) >= 0.70) severeGhostEpisodes += 1;
    if ((ep.anomalyCount || 0) > 0 || (ep.blankFrames || 0) > 0) anomalyEpisodes += 1;
    totalSkips += ep.skips;
    totalPops += ep.pops;
    totalTierChanges += ep.tierChanges;
    totalPopReadbacks += ep.popReadbacks;
    totalAnomalies += ep.anomalyCount || 0;
    totalBlankFrames += ep.blankFrames || 0;
    for (const an of ep.anomalies || []) {
      if (an && an.kind) anomalyKinds[an.kind] = (anomalyKinds[an.kind] || 0) + 1;
    }
    if (ep.print === 'fluid' || ep.print === 'jets') {
      fluidEpisodes += 1;
      if (ep.popReadbacks > 0) fluidWithReadbacks += 1;
    }
    if (ep.maxPopScore > maxPopScore) maxPopScore = round2(ep.maxPopScore);
    if ((ep.ghostMax || 0) > maxGhostScore) maxGhostScore = round3(ep.ghostMax);
    if ((ep.ghostStepPx || 0) > maxGhostStepPx) maxGhostStepPx = round2(ep.ghostStepPx);
    if (ep.fidWorstPpt !== null && ep.fidWorstPpt > 0 && (worstPpt === null || ep.fidWorstPpt > worstPpt)) {
      worstPpt = round2(ep.fidWorstPpt);
    }
    if ((ep.edgeSharpness || 0) >= 0.04 && (ep.centerBlurRatio || 0) > 0) {
      worstCenterBlurRatio = worstCenterBlurRatio === null
        ? round3(ep.centerBlurRatio)
        : round3(Math.min(worstCenterBlurRatio, ep.centerBlurRatio));
    }
    totalFrames += ep.frames;
    if (ep.handoverMaxMs > worstHandoverMs) worstHandoverMs = ep.handoverMaxMs;
    if (ep.frameWorkMaxMs > worstFrameWorkMs) worstFrameWorkMs = ep.frameWorkMaxMs;
    if (ep.intervalWorstMs > worstIntervalMs) worstIntervalMs = ep.intervalWorstMs;
    if (ep.maxShownLateMs > worstShownLateMs) worstShownLateMs = ep.maxShownLateMs;
    if (ep.deviceId) activeDeviceSet.add(ep.deviceId);
    if (ep.sessionId) activeSessionSet.add(ep.sessionId);
    accumulateSkipBreakdown(skipBreakdown, ep);

    // gpuHotspots (device x sig x print x chart)
    if (ep.gpuMetrics && typeof ep.gpuMetrics === 'object') {
      const gm = ep.gpuMetrics;
      if (gm.gpuMsP95 > 0 || gm.gpuMsMax > 0 || gm.gpuQueueMsMax > 0 || gm.gpuInFlightMax > 0 || gm.fboPassesMax > 0 || gm.drawCallsMax > 0 || gm.simRes > 0 || gm.dyeRes > 0) {
        const gKey = `${ep.deviceId || ''}|${ep.sig || '?'}|${ep.print || '?'}|${ep.chart || '?'}`;
        let gh = gpuHotspotsMap.get(gKey);
        if (!gh) {
          gh = {
            key: gKey,
            deviceId: ep.deviceId || '',
            deviceLabel: ep.deviceLabel,
            deviceClass: ep.deviceClass,
            sig: ep.sig || '?',
            kind: ep.kind || '',
            print: ep.print || '?',
            chart: ep.chart || '?',
            episodes: 0,
            skips: 0,
            frames: 0,
            gpuMsP50Sum: 0,
            gpuMsP50Cnt: 0,
            gpuMsP95: 0,
            gpuMsMax: 0,
            gpuQueueMsMax: 0,
            gpuInFlightMax: 0,
            fboPassesMax: 0,
            drawCallsMax: 0,
            compiles: 0,
            fboAllocs: 0,
            simRes: 0,
            dyeRes: 0,
            childActive: false,
            childRes: 0,
            cuspCount: 0,
            bloomLevels: 0,
            shutTaps: 0,
            renderW: 0,
            renderH: 0,
            sampleEpisodeId: ep.id,
          };
          gpuHotspotsMap.set(gKey, gh);
        }
        gh.episodes += 1;
        gh.skips += ep.skips;
        gh.frames += ep.frames;
        if (Number(gm.gpuMsP50) > 0) {
          gh.gpuMsP50Sum += Number(gm.gpuMsP50);
          gh.gpuMsP50Cnt += 1;
        }
        const p95Val = Number(gm.gpuMsP95) || 0;
        const maxVal = Number(gm.gpuMsMax) || 0;
        if (p95Val >= gh.gpuMsP95) {
          gh.gpuMsP95 = round2(p95Val);
          gh.sampleEpisodeId = ep.id;
        }
        if (maxVal > gh.gpuMsMax) gh.gpuMsMax = round2(maxVal);
        const qVal = Number(gm.gpuQueueMsMax ?? gm.gpuQueueMs ?? 0);
        if (qVal > gh.gpuQueueMsMax) gh.gpuQueueMsMax = round2(qVal);
        const inFlVal = Math.round(Number(gm.gpuInFlightMax ?? gm.gpuInFlight ?? 0));
        if (inFlVal > gh.gpuInFlightMax) gh.gpuInFlightMax = inFlVal;
        if (Number(gm.fboPassesMax) > gh.fboPassesMax) gh.fboPassesMax = Math.round(Number(gm.fboPassesMax));
        if (Number(gm.drawCallsMax) > gh.drawCallsMax) gh.drawCallsMax = Math.round(Number(gm.drawCallsMax));
        gh.compiles += Number(gm.compilesInEpisode) || 0;
        gh.fboAllocs += Number(gm.fboAllocsInEpisode) || 0;
        if (Number(gm.simRes) > 0) gh.simRes = Math.round(Number(gm.simRes));
        if (Number(gm.dyeRes) > 0) gh.dyeRes = Math.round(Number(gm.dyeRes));
        if (gm.childActive) gh.childActive = true;
        if (Number(gm.childRes) > 0) gh.childRes = Math.round(Number(gm.childRes));
        if (Number(gm.cuspCount) > gh.cuspCount) gh.cuspCount = Math.round(Number(gm.cuspCount));
        if (Number(gm.bloomLevels) > gh.bloomLevels) gh.bloomLevels = Math.round(Number(gm.bloomLevels));
        if (Number(gm.shutTaps) > gh.shutTaps) gh.shutTaps = Math.round(Number(gm.shutTaps));
        if (Number(gm.renderW) > 0) gh.renderW = Math.round(Number(gm.renderW));
        if (Number(gm.renderH) > 0) gh.renderH = Math.round(Number(gm.renderH));
      }
    }

    // byBuildId
    const bKey = ep.buildId || 'untagged';
    let bg = byBuildMap.get(bKey);
    if (!bg) {
      bg = {
        buildId: bKey,
        episodes: 0,
        skippedEpisodes: 0,
        smoothEpisodes: 0,
        poppedEpisodes: 0,
        anomalyEpisodes: 0,
        skips: 0,
        pops: 0,
        frames: 0,
        totalAnomalies: 0,
        maxDelayMs: 0,
        maxHandoverMs: 0,
        maxWorkMs: 0,
        gpuMsP95Max: 0,
        fboPassesMax: 0,
        devices: new Set(),
        skipBreakdown: emptySkipBreakdown(),
        firstTs: ep.ts,
        lastTs: ep.ts,
      };
      byBuildMap.set(bKey, bg);
    }
    bg.episodes += 1;
    if (ep.skips > 0) bg.skippedEpisodes += 1;
    else bg.smoothEpisodes += 1;
    if (ep.pops > 0) bg.poppedEpisodes += 1;
    if ((ep.anomalyCount || 0) > 0 || (ep.blankFrames || 0) > 0) bg.anomalyEpisodes += 1;
    bg.skips += ep.skips;
    bg.pops += ep.pops;
    bg.frames += ep.frames;
    bg.totalAnomalies += ep.anomalyCount || 0;
    if (ep.maxDelayMs > bg.maxDelayMs) bg.maxDelayMs = ep.maxDelayMs;
    if (ep.handoverMaxMs > bg.maxHandoverMs) bg.maxHandoverMs = ep.handoverMaxMs;
    if (ep.frameWorkMaxMs > bg.maxWorkMs) bg.maxWorkMs = ep.frameWorkMaxMs;
    if (ep.gpuMetrics) {
      if (Number(ep.gpuMetrics.gpuMsP95) > bg.gpuMsP95Max) bg.gpuMsP95Max = round2(ep.gpuMetrics.gpuMsP95);
      if (Number(ep.gpuMetrics.fboPassesMax) > bg.fboPassesMax) bg.fboPassesMax = Math.round(Number(ep.gpuMetrics.fboPassesMax));
    }
    if (ep.deviceId) bg.devices.add(ep.deviceId);
    accumulateSkipBreakdown(bg.skipBreakdown, ep);
    if (ep.ts < bg.firstTs) bg.firstTs = ep.ts;
    if (ep.ts > bg.lastTs) bg.lastTs = ep.ts;

    // byCombo
    const comboKey = `${ep.sig || '?'}|${ep.print || '?'}|${ep.chart || '?'}|${ep.mode || ''}|${ep.primaryAction || ''}|${ep.deviceId || ''}`;
    let combo = comboMap.get(comboKey);
    if (!combo) {
      combo = createAggSlot({
        key: comboKey,
        sig: ep.sig || '?',
        kind: ep.kind || '',
        print: ep.print || '?',
        chart: ep.chart || '?',
        mode: ep.mode || '',
        primaryAction: ep.primaryAction || '-',
        deviceId: ep.deviceId || '',
        deviceLabel: ep.deviceLabel,
        deviceClass: ep.deviceClass,
      });
      comboMap.set(comboKey, combo);
    }
    accumulateSlot(combo, row, ep);

    // byAction (use actions array if non-empty, else primaryAction or 'idle')
    const actList = ep.actions && ep.actions.length
      ? ep.actions
      : [ep.primaryAction || (ep.playing ? 'play' : 'idle')];
    const seenActs = new Set();
    for (const act of actList) {
      if (!act || seenActs.has(act)) continue;
      seenActs.add(act);
      let ag = actionMap.get(act);
      if (!ag) {
        ag = createAggSlot({ action: act });
        actionMap.set(act, ag);
      }
      accumulateSlot(ag, row, ep);
    }

    // byPrint
    const printKey = ep.print || '?';
    let pg = printMap.get(printKey);
    if (!pg) {
      pg = createAggSlot({ print: printKey });
      printMap.set(printKey, pg);
    }
    accumulateSlot(pg, row, ep);

    // byOrbifold
    const sigKey = ep.sig || '?';
    let og = orbifoldMap.get(sigKey);
    if (!og) {
      og = createAggSlot({ sig: sigKey, kind: ep.kind || '' });
      orbifoldMap.set(sigKey, og);
    }
    accumulateSlot(og, row, ep);

    // byHz
    const hzBucket = classifyHzBucket(hzVal, pacerDivVal);
    let hg = hzMap.get(hzBucket);
    if (!hg) {
      hg = createAggSlot({ hzBucket });
      hzMap.set(hzBucket, hg);
    }
    accumulateSlot(hg, row, ep);

    // sessions
    const sesKey = ep.sessionId || `anon_${ep.deviceId || 'dev'}_${Math.floor(ep.ts / 1800000)}`;
    let ses = sessionMap.get(sesKey);
    if (!ses) {
      ses = {
        sessionId: sesKey,
        deviceId: ep.deviceId,
        deviceLabel: ep.deviceLabel,
        deviceClass: ep.deviceClass,
        host: ep.host,
        app: ep.app,
        startTs: ep.ts,
        endTs: ep.ts,
        durationMs: 0,
        episodes: 0,
        skippedEpisodes: 0,
        skips: 0,
        frames: 0,
        maxDelayMs: 0,
        steps: [],
      };
      sessionMap.set(sesKey, ses);
    }
    if (ep.ts < ses.startTs) ses.startTs = ep.ts;
    if (ep.ts > ses.endTs) ses.endTs = ep.ts;
    ses.episodes += 1;
    if (ep.skips > 0) ses.skippedEpisodes += 1;
    ses.skips += ep.skips;
    ses.frames += ep.frames;
    if (ep.maxDelayMs > ses.maxDelayMs) ses.maxDelayMs = ep.maxDelayMs;
    ses.steps.push({
      episodeId: ep.id,
      ts: ep.ts,
      sig: ep.sig,
      print: ep.print,
      chart: ep.chart,
      primaryAction: ep.primaryAction,
      skips: ep.skips,
      pops: ep.pops,
      tierChanges: ep.tierChanges,
      fidWorstGrade: ep.fidWorstGrade || ep.fidGrade || '',
      frames: ep.frames,
      maxDelayMs: ep.maxDelayMs,
      reason: ep.reason,
    });
  }

  // Devices breakdown uses window/other-filtered rows (ignoring device= filter so device pills stay visible)
  const devSourceRows = noDeviceEpisodeRows || episodeRows;
  const devWindowAgg = new Map();
  for (const row of devSourceRows) {
    if (!row.device_id) continue;
    let dg = devWindowAgg.get(row.device_id);
    if (!dg) {
      dg = createAggSlot({ deviceId: row.device_id });
      devWindowAgg.set(row.device_id, dg);
    }
    const ep = decodedByRow.get(row) || rowToEpisode(row, deviceMap);
    accumulateSlot(dg, row, ep);
  }

  const devices = deviceRows.map((d) => {
    const winStats = devWindowAgg.get(d.device_id);
    const finalized = winStats ? finalizeSlot(winStats) : {
      episodes: 0,
      skippedEpisodes: 0,
      smoothEpisodes: 0,
      poppedEpisodes: 0,
      tierChangedEpisodes: 0,
      softEpisodes: 0,
      blurryEpisodes: 0,
      ghostedEpisodes: 0,
      severeGhostEpisodes: 0,
      anomalyEpisodes: 0,
      skips: 0,
      pops: 0,
      tierChanges: 0,
      popReadbacks: 0,
      totalAnomalies: 0,
      totalBlankFrames: 0,
      frames: 0,
      skipRatePer1kFrames: 0,
      popRatePer1kFrames: 0,
      avgFps: 0,
      avgHz: 0,
      avgDrawHz: 0,
      maxPacerDiv: 0,
      maxHandoverMs: 0,
      maxWorkMs: 0,
      maxIntervalMs: 0,
      maxShownLateMs: 0,
      maxDelayMs: 0,
      maxPopScore: 0,
      maxGhostScore: 0,
      maxGhostStepPx: 0,
      worstPpt: null,
      worstCenterBlurRatio: null,
    };
    return {
      deviceId: d.device_id,
      alias: d.alias || null,
      autoName: d.auto_name || '',
      deviceLabel: d.alias || d.auto_name || d.device_id,
      deviceClass: d.device_class || 'desktop',
      os: d.os || 'Unknown',
      browser: d.browser || 'Unknown',
      gpu: d.gpu || '',
      vp: d.vp || '',
      dpr: Number(d.dpr ?? 1),
      lastIp: d.last_ip || '',
      lastLocation: lookupApproxLocation(geoMap, d.last_ip || ''),
      firstSeen: Number(d.first_seen || 0),
      lastSeen: Number(d.last_seen || 0),
      totalEpisodes: Number(d.episode_count || 0),
      totalSkips: Number(d.total_skips || 0),
      ...finalized,
    };
  }).sort((a, b) => b.skips - a.skips || b.lastSeen - a.lastSeen);

  const sessions = [...sessionMap.values()].map((s) => {
    s.steps.sort((a, b) => a.ts - b.ts || a.episodeId - b.episodeId);
    s.durationMs = Math.max(0, s.endTs - s.startTs);
    if (s.steps.length > 32) s.steps = s.steps.slice(-32);
    return s;
  }).sort((a, b) => b.endTs - a.endTs);

  const gpuHotspots = [...gpuHotspotsMap.values()]
    .map((gh) => ({
      deviceId: gh.deviceId,
      deviceLabel: gh.deviceLabel,
      deviceClass: gh.deviceClass,
      sig: gh.sig,
      kind: gh.kind,
      print: gh.print,
      chart: gh.chart,
      episodes: gh.episodes,
      skips: gh.skips,
      frames: gh.frames,
      gpuMsP50: gh.gpuMsP50Cnt > 0 ? round2(gh.gpuMsP50Sum / gh.gpuMsP50Cnt) : 0,
      gpuMsP95: gh.gpuMsP95,
      gpuMsMax: gh.gpuMsMax,
      gpuQueueMsMax: gh.gpuQueueMsMax,
      gpuInFlightMax: gh.gpuInFlightMax,
      fboPassesMax: gh.fboPassesMax,
      drawCallsMax: gh.drawCallsMax,
      compiles: gh.compiles,
      fboAllocs: gh.fboAllocs,
      simRes: gh.simRes,
      dyeRes: gh.dyeRes,
      childActive: gh.childActive,
      childRes: gh.childRes,
      cuspCount: gh.cuspCount,
      bloomLevels: gh.bloomLevels,
      shutTaps: gh.shutTaps,
      renderW: gh.renderW,
      renderH: gh.renderH,
      sampleEpisodeId: gh.sampleEpisodeId,
    }))
    .sort((a, b) => (Math.max(b.gpuMsP95, b.gpuQueueMsMax) - Math.max(a.gpuMsP95, a.gpuQueueMsMax)) || (b.gpuMsP95 - a.gpuMsP95) || (b.gpuMsMax - a.gpuMsMax) || (b.fboPassesMax - a.fboPassesMax) || (b.skips - a.skips))
    .slice(0, 20);

  const byBuildId = [...byBuildMap.values()]
    .map((bg) => ({
      buildId: bg.buildId,
      episodes: bg.episodes,
      skippedEpisodes: bg.skippedEpisodes,
      smoothEpisodes: bg.smoothEpisodes,
      poppedEpisodes: bg.poppedEpisodes,
      anomalyEpisodes: bg.anomalyEpisodes,
      skips: bg.skips,
      pops: bg.pops,
      frames: bg.frames,
      totalAnomalies: bg.totalAnomalies,
      skipRatePer1kFrames: bg.frames > 0 ? round2((bg.skips * 1000) / bg.frames) : 0,
      popRatePer1kFrames: bg.frames > 0 ? round2((bg.pops * 1000) / bg.frames) : 0,
      maxDelayMs: bg.maxDelayMs,
      maxHandoverMs: bg.maxHandoverMs,
      maxWorkMs: bg.maxWorkMs,
      gpuMsP95Max: bg.gpuMsP95Max,
      fboPassesMax: bg.fboPassesMax,
      activeDevices: bg.devices.size,
      skipBreakdown: bg.skipBreakdown,
      firstTs: bg.firstTs,
      lastTs: bg.lastTs,
    }))
    .sort((a, b) => b.lastTs - a.lastTs || b.episodes - a.episodes);

  const buildSourceRows = noBuildEpisodeRows || episodeRows;
  const availBuildMap = new Map();
  for (const row of buildSourceRows) {
    const bId = String(row.build_id || '').trim();
    if (!bId) continue;
    let ab = availBuildMap.get(bId);
    if (!ab) {
      ab = { buildId: bId, episodes: 0, skips: 0, pops: 0, lastTs: 0 };
      availBuildMap.set(bId, ab);
    }
    ab.episodes += 1;
    ab.skips += Number(row.skips || 0);
    ab.pops += Number(row.pops || 0);
    if (Number(row.ts) > ab.lastTs) ab.lastTs = Number(row.ts);
  }
  const availableBuilds = [...availBuildMap.values()].sort((a, b) => b.lastTs - a.lastTs || b.episodes - a.episodes);

  const worstDelayMs = round2(Math.max(
    worstHandoverMs,
    worstFrameWorkMs,
    worstIntervalMs,
    worstShownLateMs
  ));

  return {
    window,
    windowStartTs,
    windowEndTs,
    kpis: {
      interaction: interactionFromEpisodes(decodedByRow.values()),
      totalEpisodes,
      skippedEpisodes,
      smoothEpisodes,
      hz60Episodes,
      hz120Episodes,
      hzOtherEpisodes,
      poppedEpisodes,
      tierChangedEpisodes,
      softEpisodes,
      blurryEpisodes,
      ghostedEpisodes,
      severeGhostEpisodes,
      anomalyEpisodes,
      totalSkips,
      totalPops,
      totalTierChanges,
      totalPopReadbacks,
      totalAnomalies,
      totalBlankFrames,
      fluidEpisodes,
      fluidWithReadbacks,
      maxPopScore,
      maxGhostScore,
      maxGhostStepPx,
      worstPpt,
      worstCenterBlurRatio,
      anomalyKinds,
      skipBreakdown,
      totalFrames,
      skipRatePer1kFrames: totalFrames > 0 ? round2((totalSkips * 1000) / totalFrames) : 0,
      popRatePer1kFrames: totalFrames > 0 ? round2((totalPops * 1000) / totalFrames) : 0,
      skippedPct: totalEpisodes > 0 ? round1((skippedEpisodes * 100) / totalEpisodes) : 0,
      worstHandoverMs,
      worstFrameWorkMs,
      worstIntervalMs,
      worstShownLateMs,
      worstDelayMs,
      activeDevices: activeDeviceSet.size,
      activeSessions: activeSessionSet.size,
    },
    skipBreakdown,
    gpuHotspots,
    byBuildId,
    availableBuilds,
    timeline: buildTimelineBuckets({
      window,
      windowStartTs,
      windowEndTs,
      bucketFrom,
      bucketTo,
      episodeRows,
    }),
    byCombo: [...comboMap.values()].map((s) => finalizeSlot(s, 'combo')).sort(sortGroupsDesc),
    byAction: [...actionMap.values()].map((s) => ({ action: s.action, ...finalizeSlot(s) })).sort(sortGroupsDesc),
    byPrint: [...printMap.values()].map((s) => ({ print: s.print, ...finalizeSlot(s, 'sample') })).sort(sortGroupsDesc),
    byOrbifold: [...orbifoldMap.values()].map((s) => ({ sig: s.sig, kind: s.kind, ...finalizeSlot(s, 'sample') })).sort(sortGroupsDesc),
    byHz: [...hzMap.values()].map((s) => ({ hzBucket: s.hzBucket, ...finalizeSlot(s) })).sort((a, b) => sortGroupsDesc(a, b) || (a.hzBucket < b.hzBucket ? -1 : a.hzBucket > b.hzBucket ? 1 : 0)),
    devices,
    sessions,
  };
}

export function buildLegacyByView(episodes) {
  const groups = new Map();
  let totalSkips = 0;
  for (const ep of episodes) {
    if (!(ep.skips > 0)) continue;
    totalSkips += ep.skips;
    const sig = ep.sig || '?';
    const print = ep.print || '?';
    const chart = ep.chart || '?';
    const dev = ep.deviceClass || 'unknown';
    const key = `${sig}|${print}|${chart}|${dev}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        sig,
        print,
        chart,
        deviceClass: dev,
        skips: 0,
        episodes: 0,
        maxHandoverMs: 0,
        actions: {},
        causes: {},
        lastTs: 0,
      };
      groups.set(key, g);
    }
    g.skips += ep.skips;
    g.episodes += 1;
    if (ep.handoverMaxMs > g.maxHandoverMs) g.maxHandoverMs = ep.handoverMaxMs;
    if (ep.ts > g.lastTs) g.lastTs = ep.ts;
    for (const a of ep.actions || []) g.actions[a] = (g.actions[a] || 0) + 1;
    for (const [ck, cv] of Object.entries(ep.causes || {})) {
      g.causes[ck] = (g.causes[ck] || 0) + (Number(cv) || 0);
    }
  }
  return {
    totalSkips,
    byView: [...groups.values()].sort((a, b) => b.skips - a.skips || b.episodes - a.episodes),
  };
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function episodesToCsv(episodes) {
  const headers = [
    'id', 'ts', 'episodeStartTs', 'isoTime', 'deviceId', 'deviceLabel', 'deviceClass', 'os', 'browser', 'gpu',
    'host', 'app', 'buildId', 'reason', 'sig', 'kind', 'print', 'chart', 'mode', 'jetsLook',
    'zoom', 'tier', 'tierMin', 'tierMax', 'tierChanges', 'toy', 'decomposing', 'playing', 'primaryAction', 'actions',
    'frames', 'skips', 'totalSkips', 'pops', 'totalPops', 'maxPopScore', 'fidGrade', 'fidWorstGrade', 'fidPpt', 'fidWorstPpt',
    'dyeRes', 'drsScale', 'childActive', 'fps', 'hz', 'drawHz', 'pacerDiv',
    'handoverUsualMs', 'handoverMaxMs', 'frameWorkUsualMs', 'frameWorkMaxMs',
    'intervalP95Ms', 'intervalWorstMs', 'shownLatencyMs', 'maxShownLateMs', 'startUrlHash',
    'ghostMax', 'ghostGrade', 'ghostStepPx', 'ghostCopies', 'imgSharpness', 'centerBlurRatio', 'blankFrames', 'viewSwitchMs', 'anomalyCount', 'clientIp', 'clientLocation',
  ];
  const lines = [headers.join(',')];
  for (const ep of episodes) {
    lines.push([
      ep.id,
      ep.ts,
      ep.episodeStartTs || ep.ts,
      new Date(ep.ts).toISOString(),
      ep.deviceId,
      ep.deviceLabel,
      ep.deviceClass,
      ep.os,
      ep.browser,
      ep.gpu,
      ep.host,
      ep.app,
      ep.buildId || '',
      ep.reason,
      ep.sig,
      ep.kind,
      ep.print,
      ep.chart,
      ep.mode,
      ep.jetsLook,
      ep.zoom,
      ep.tier,
      ep.tierMin ?? ep.tier,
      ep.tierMax ?? ep.tier,
      ep.tierChanges ?? 0,
      ep.toy ? 1 : 0,
      ep.decomposing ? 1 : 0,
      ep.playing ? 1 : 0,
      ep.primaryAction,
      (ep.actions || []).join('|'),
      ep.frames,
      ep.skips,
      ep.totalSkips,
      ep.pops ?? 0,
      ep.totalPops ?? 0,
      ep.maxPopScore ?? 0,
      ep.fidGrade || '',
      ep.fidWorstGrade || '',
      ep.fidPpt ?? '',
      ep.fidWorstPpt ?? '',
      ep.dyeRes ?? 0,
      ep.drsScale ?? 1,
      ep.childActive ? 1 : 0,
      ep.fps,
      ep.hz,
      ep.drawHz ?? 60,
      ep.pacerDiv ?? 1,
      ep.handoverUsualMs,
      ep.handoverMaxMs,
      ep.frameWorkUsualMs,
      ep.frameWorkMaxMs,
      ep.intervalP95Ms,
      ep.intervalWorstMs,
      ep.shownLatencyMs,
      ep.maxShownLateMs,
      ep.startUrlHash,
      ep.ghostMax ?? 0,
      ep.ghostGrade || '',
      ep.ghostStepPx ?? 0,
      ep.ghostCopies ?? 1,
      ep.imgSharpness ?? 0,
      ep.centerBlurRatio ?? 1,
      ep.blankFrames ?? 0,
      ep.viewSwitchMs ?? 0,
      ep.anomalyCount ?? 0,
      ep.clientIp || '',
      ep.clientLocation || '',
    ].map(csvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

export function buildExportMarkdown(summary, episodes, filters = {}) {
  const k = summary.kpis;
  const lines = [
    '# Fenchel–Nielsen Telemetry Perf Brief',
    '',
    `- **Window:** \`${summary.window}\`${filters.device ? `, device=\`${filters.device}\`` : ''}${filters.host && filters.host !== 'all' ? `, host=\`${filters.host}\`` : ''}`,
    `- **Operations:** ${k.totalEpisodes} total (${k.skippedEpisodes} skipped / ${k.skippedPct}%, ${k.smoothEpisodes} smooth)`,
    `- **Skips / Frames:** ${k.totalSkips} skips across ${k.totalFrames} frames (**${k.skipRatePer1kFrames} skips / 1k frames**)`,
    `- **Worst Delays:** handover ${k.worstHandoverMs} ms · work ${k.worstFrameWorkMs} ms · interval ${k.worstIntervalMs} ms · shown late ${k.worstShownLateMs} ms`,
    `- **Active:** ${k.activeDevices} device(s), ${k.activeSessions} session(s)`,
  ];

  if (summary.byCombo.length) {
    lines.push(
      '',
      '## Top Hotspots',
      '',
      '| View | Action | Device | Skips | Rate/1k | Max HO | Max Work | Max Int | Repro |',
      '|---|---|---|---:|---:|---:|---:|---:|---|'
    );
    for (const c of summary.byCombo.slice(0, 12)) {
      lines.push(
        `| \`${c.sig}\` · ${c.print} · ${c.chart} | ${c.primaryAction} | ${c.deviceLabel} | ${c.skips} | ${c.skipRatePer1kFrames} | ${c.maxHandoverMs} ms | ${c.maxWorkMs} ms | ${c.maxIntervalMs} ms | \`repro-episode.mjs ${c.sampleEpisodeId}\` |`
      );
    }
  }

  const worstEps = [...episodes]
    .sort((a, b) => b.skips - a.skips || b.maxDelayMs - a.maxDelayMs || b.ts - a.ts)
    .slice(0, 10);
  if (worstEps.length) {
    lines.push('', '## Worst Episodes', '');
    for (const ep of worstEps) {
      lines.push(
        `- **#${ep.id}** (${new Date(ep.ts).toISOString()}): \`${ep.sig}\` · ${ep.print} · ${ep.chart} · ${ep.deviceLabel} — **${ep.skips} skips** / ${ep.frames} frames, maxDelay=${ep.maxDelayMs} ms → \`${reproCliFor(ep.page || pageOf(ep), ep.id)}\``
      );
    }
  }

  return lines.join('\n') + '\n';
}

function formatAgentEpisode(ep, baseUrl) {
  const id = ep.id;
  return {
    id,
    ts: ep.ts,
    episodeStartTs: ep.episodeStartTs || ep.ts,
    tsIso: new Date(ep.ts).toISOString(),
    durationMs: ep.durationMs,
    host: ep.host,
    app: ep.app,
    buildId: ep.buildId || '',
    reason: ep.reason,
    device: {
      deviceId: ep.deviceId,
      label: ep.deviceLabel,
      deviceClass: ep.deviceClass,
      os: ep.os,
      browser: ep.browser,
      gpu: ep.gpu,
      vp: ep.vp,
      dpr: ep.dpr,
    },
    view: {
      sig: ep.sig,
      kind: ep.kind,
      print: ep.print,
      chart: ep.chart,
      mode: ep.mode,
      jetsLook: ep.jetsLook,
      zoom: ep.zoom,
      tier: ep.tier,
      tierMin: ep.tierMin ?? ep.tier,
      tierMax: ep.tierMax ?? ep.tier,
      tierChanges: ep.tierChanges ?? 0,
      toy: ep.toy,
      decomposing: ep.decomposing,
      playing: ep.playing,
      startUrlHash: ep.startUrlHash,
    },
    metrics: {
      frames: ep.frames,
      skips: ep.skips,
      totalSkips: ep.totalSkips,
      pops: ep.pops ?? 0,
      totalPops: ep.totalPops ?? 0,
      popReadbacks: ep.popReadbacks ?? 0,
      maxPopScore: ep.maxPopScore ?? 0,
      fidGrade: ep.fidGrade || '',
      fidWorstGrade: ep.fidWorstGrade || '',
      fidPpt: ep.fidPpt ?? null,
      fidWorstPpt: ep.fidWorstPpt ?? null,
      simPpt: ep.simPpt ?? null,
      dyeRes: ep.dyeRes ?? 0,
      drsScale: ep.drsScale ?? 1,
      childActive: !!ep.childActive,
      canvasPx: ep.canvasPx || '',
      displayFilter: ep.displayFilter || '',
      bloomLevels: ep.bloomLevels ?? 0,
      ghostMax: ep.ghostMax ?? 0,
      ghostGrade: ep.ghostGrade || '',
      ghostStepPx: ep.ghostStepPx ?? 0,
      ghostCopies: ep.ghostCopies ?? 1,
      mprtBlurPx: ep.mprtBlurPx ?? 0,
      scrollVelPx: ep.scrollVelPx ?? 0,
      shutterCoveredPct: ep.shutterCoveredPct ?? 100,
      imgSharpness: ep.imgSharpness ?? 0,
      centerSharpness: ep.centerSharpness ?? 0,
      edgeSharpness: ep.edgeSharpness ?? 0,
      centerBlurRatio: ep.centerBlurRatio ?? 1,
      lumaMean: ep.lumaMean ?? 0,
      lumaStd: ep.lumaStd ?? 0,
      flatFrac: ep.flatFrac ?? 0,
      whiteFrac: ep.whiteFrac ?? 0,
      blackFrac: ep.blackFrac ?? 0,
      seamScore: ep.seamScore ?? 0,
      blankFrames: ep.blankFrames ?? 0,
      viewSwitchMs: ep.viewSwitchMs ?? 0,
      anomalyCount: ep.anomalyCount ?? 0,
      by: ep.by,
      fps: ep.fps,
      hz: ep.hz,
      drawHz: ep.drawHz ?? 60,
      pacerDiv: ep.pacerDiv ?? 1,
      slowFrames: ep.slowFrames,
      handoverUsualMs: ep.handoverUsualMs,
      handoverMaxMs: ep.handoverMaxMs,
      frameWorkUsualMs: ep.frameWorkUsualMs,
      frameWorkMaxMs: ep.frameWorkMaxMs,
      intervalP50Ms: ep.intervalP50Ms,
      intervalP95Ms: ep.intervalP95Ms,
      intervalP99Ms: ep.intervalP99Ms,
      intervalWorstMs: ep.intervalWorstMs,
      shownLatencyMs: ep.shownLatencyMs,
      maxShownLateMs: ep.maxShownLateMs,
      maxDelayMs: ep.maxDelayMs,
    },
    primaryAction: ep.primaryAction,
    actions: ep.actions || [],
    causes: ep.causes || {},
    slowNotes: (ep.slowNotes || []).slice(0, 6),
    topStages: (ep.topStages || []).slice(0, 8),
    skipEvents: (ep.skipEvents || []).slice(0, 12),
    popEvents: (ep.popEvents || []).slice(0, 16),
    nearMissPops: (ep.nearMissPops || []).slice(0, 8),
    tierEvents: (ep.tierEvents || []).slice(0, 24),
    anomalies: (ep.anomalies || []).slice(0, 24),
    diagnostics: ep.diagnostics || {},
    skipBreakdown: ep.skipBreakdown || ep.diagnostics?.skipBreakdown || null,
    gpuMetrics: ep.gpuMetrics || ep.diagnostics?.gpuMetrics || null,
    trace: (ep.trace || []).slice(0, 32),
    reproSteps: ep.reproSteps || buildReproSteps(ep),
    repro: {
      githubPagesUrl: ep.reproUrls?.githubPages || '',
      spacesheepUrl: ep.reproUrls?.spacesheep || '',
      episodeApiUrl: `${baseUrl}/api/episodes/${id}`,
      episodeMarkdownUrl: `${baseUrl}/api/episodes/${id}?format=md`,
      cli: reproCliFor(ep.page || pageOf(ep), id),
      repo: reproRepoFor(ep.page || pageOf(ep)),
    },
  };
}

/**
 * Build a compact, self-describing machine-readable telemetry report for AI performance agents.
 * Summarizes KPIs, device breakdown, top hotspots, worst skipped episodes, and recent skipped
 * episodes with full trace, stage culprits, and 1-click/CLI repro references.
 */
export function buildAgentReport({
  summary,
  worstEpisodes = [],
  recentSkippedEpisodes = [],
  worstPoppedEpisodes = [],
  worstGhostEpisodes = [],
  recentAnomalyEpisodes = [],
  recentIssueEpisodes = [],
  swipesReport = null,
  swipeCorpus = null,
  filters = {},
  baseUrl = 'https://fn-telemetry.mathornament.workers.dev',
  now = Date.now(),
  topN = 15,
  recentN = 15,
}) {
  const cleanBase = String(baseUrl || 'https://fn-telemetry.mathornament.workers.dev').replace(/\/+$/, '');
  const k = summary.kpis || {};
  const hotspotsSorted = [...(summary.byCombo || [])].sort(
    (a, b) =>
      ((b.skips > 0 || b.pops > 0 || b.tierChanges > 0 || b.totalAnomalies > 0 || b.severeGhostEpisodes > 0) ? 1 : 0) -
      ((a.skips > 0 || a.pops > 0 || a.tierChanges > 0 || a.totalAnomalies > 0 || a.severeGhostEpisodes > 0) ? 1 : 0) ||
      b.skips - a.skips ||
      b.pops - a.pops ||
      b.totalAnomalies - a.totalAnomalies ||
      b.severeGhostEpisodes - a.severeGhostEpisodes ||
      b.tierChanges - a.tierChanges ||
      b.maxDelayMs - a.maxDelayMs ||
      b.lastTs - a.lastTs
  );

  const formattedCache = new Map();
  const fmtEp = (ep) => {
    const key = ep && ep.id !== undefined ? ep.id : null;
    if (key !== null && formattedCache.has(key)) return formattedCache.get(key);
    const out = formatAgentEpisode(ep, cleanBase);
    if (key !== null) formattedCache.set(key, out);
    return out;
  };

  return {
    schemaVersion: '4.0',
    generatedAt: new Date(now).toISOString(),
    generatedAtMs: now,
    service: {
      name: 'Fenchel-Nielsen Operations & Skip Telemetry',
      description: 'Live frame-skip, rendering delay, perf-stage culprit, and gesture-trace telemetry from real user devices for automated performance optimization.',
      dashboardUrl: `${cleanBase}/`,
      targetUrls: {
        githubPages: GH_BASE_CUT,
        spacesheep: SPACESHEEP_BASE,
        orbiflowGithubPages: GH_BASE_ORBIFLOW,
        orbiflowSpacesheep: SPACESHEEP_BASE_ORBIFLOW,
      },
      endpoints: {
        agentJson: `${cleanBase}/agent.json`,
        agentMarkdown: `${cleanBase}/agent.md`,
        llmsTxt: `${cleanBase}/llms.txt`,
        summary: `${cleanBase}/api/summary`,
        episodes: `${cleanBase}/api/episodes`,
        episodeById: `${cleanBase}/api/episodes/{id}`,
        swipes: `${cleanBase}/api/swipes`,
        swipeCorpus: `${cleanBase}/api/swipes/corpus`,
        exportCsv: `${cleanBase}/api/export?format=csv`,
        health: `${cleanBase}/api/health`,
      },
      queryParams: {
        window: '1h | 24h | 7d | 30d | all (default 7d)',
        device: 'exact deviceId',
        deviceMatch: 'case-insensitive substring match against device label/model/os/browser/gpu (e.g. Pixel, iPad, Safari)',
        host: 'all | github-pages | spacesheep | local',
        app: 'all | orbiflow | cut | simple (orbiflow: the page in its own repository; cut and simple: the Fenchel–Nielsen pages of animated-groups-fable)',
        sig: 'exact orbifold signature (e.g. 3333, *432, 22infty)',
        print: 'print name (e.g. jets, chain, pebbles, weave, kagome, commas)',
        chart: 'chart name (e.g. disc, uhp, klein, globe, peirce)',
        action: 'action tag (e.g. drag, zoom, play, paint, slide, surface-drag)',
        buildId: 'exact build SHA (e.g. abc1234)',
        hz: 'display refresh bucket: 60 | 120 | other | exact integer (e.g. 90, 144)',
        onlySkips: '0 | 1',
        onlyPops: '0 | 1',
        onlyTierChanges: '0 | 1',
        onlyBlurry: '0 | 1',
        onlyGhosting: '0 | 1',
        onlyAnomalies: '0 | 1',
        onlyIssues: '0 | 1',
        sort: 'ts | skips | pops | popscore | tierchanges | ghost | anomalies | delay',
        top: '1..50 max hotspots & worstEpisodes (default 15)',
        recent: '1..50 max recentSkippedEpisodes (default 15)',
      },
      reproCli: 'an Orbiflow episode (app orbiflow), in yaroslavvb/orbiflow: node tools/repro-episode.mjs <episodeId> [--live]; a Fenchel–Nielsen episode (app cut), in yaroslavvb/animated-groups-fable: node standalone/fenchel-nielsen/tools/repro-episode.mjs <episodeId> [--url https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html]',
      metricDefinitions: {
        skips: 'Frames missed/held/lost during the episode as measured by sync monitor.',
        pops: 'Perceptual visual discontinuities caught by the GPU 2-pass PBO pop detector or abrupt transition flags.',
        maxPopScore: 'Highest normalized pop score seen in episode (thresholds: 0.12-0.18 depending on transition/motion; useful for tuning near-misses).',
        tierChanges: 'Count of quality/tier, render-res, dye-res, child-zoom, or DRS transitions recorded during the episode.',
        fidPpt: 'Physical screen pixels per fluid/atlas texel (<= 1.65 sharp, <= 2.60 soft, > 2.60 blurry).',
        simPpt: 'Physical screen pixels per coarse velocity/advection texel.',
        ghostMax: 'Watson (2013) Window of Visibility scrolling ghosting severity score (0-2.0; >=0.40 moderate, >=0.70 severe).',
        ghostStepPx: 'Worst CSS-pixel displacement per frame step during scroll.',
        ghostCopies: 'Estimated visible stroboscopic ghost copies across ~55ms persistence window.',
        mprtBlurPx: 'Sample-and-hold MPRT blur width in CSS pixels.',
        shutterCoveredPct: 'Percentage of fast scrolling frames (>=3 px/step) covered by directional motion blur shutter.',
        imgSharpness: 'Empirical fine-gradient to macro-edge sharpness ratio measured from rendered pixels.',
        centerBlurRatio: 'Center-to-outer fine-sharpness ratio (<0.52 indicates pixelated center relative to corners).',
        blankFrames: 'Frames where empirical lumaStd < 0.015 with >=92% black or >=97% flat pixels.',
        viewSwitchMs: 'Elapsed ms from view/print switch to first rendered frame (>=150ms flags view-switch-stall).',
        anomalyCount: 'Total automated visual anomalies detected in episode (blank-screen, content-vanished, white-swath, center-pixelated, center-seam, severe-ghosting, drs-thrash, view-switch-stall, gl-error).',
        anomalies: 'Array of structured anomaly events with +tRelMs timestamps and empirical evidence.',
        by: 'Measurement mode: "shown" (Android Element Timing / SurfaceFlinger), "handover" (desktop draw-ahead handover timing), or "clock" (frame-clock interval).',
        handoverMaxMs: 'Worst ms elapsed from rAF timestamp until post-commit handover on draw-ahead desktops (> ~5.3 ms at 60 Hz misses vsync).',
        frameWorkMaxMs: 'Worst main-thread JS+WebGL frame work duration in ms.',
        intervalWorstMs: 'Longest inter-frame presentation interval in ms (~16.7 ms = 60 Hz, ~8.3 ms = 120 Hz).',
        maxShownLateMs: 'Worst browser-reported compositor lateness on mobile (ms beyond vsync due time).',
        topStages: 'Top slow perf.js stage durations (ms) recorded during the episode.',
        trace: 'Normalized [0..1] pointer/wheel/slider gestures relative to episode start for deterministic reproduction.',
        swipes: 'Structured per-swipe kinematics (dist, pathLen, straightness, dir, vMean, vRelease, vPeakPx, stepMaxPx) + coast tail (coastMs, frames, skips, pops, ghostMax, handedMaxMs, surrogate).',
      },
    },
    filters: {
      window: filters.window || '7d',
      device: filters.device || null,
      deviceMatch: filters.deviceMatch || null,
      host: filters.host || 'all',
      app: filters.app || 'all',
      sig: filters.sig || null,
      print: filters.print || null,
      chart: filters.chart || null,
      action: filters.action || null,
      buildId: filters.buildId || null,
      hz: filters.hz || null,
      onlySkips: !!filters.onlySkips,
      onlyPops: !!filters.onlyPops,
      onlyTierChanges: !!filters.onlyTierChanges,
      onlyBlurry: !!filters.onlyBlurry,
      onlyGhosting: !!filters.onlyGhosting,
      onlyAnomalies: !!filters.onlyAnomalies,
      onlyIssues: !!filters.onlyIssues,
      top: topN,
      recent: recentN,
    },
    kpis: {
      interaction: k.interaction,
      totalEpisodes: k.totalEpisodes || 0,
      skippedEpisodes: k.skippedEpisodes || 0,
      smoothEpisodes: k.smoothEpisodes || 0,
      hz60Episodes: k.hz60Episodes || 0,
      hz120Episodes: k.hz120Episodes || 0,
      hzOtherEpisodes: k.hzOtherEpisodes || 0,
      poppedEpisodes: k.poppedEpisodes || 0,
      tierChangedEpisodes: k.tierChangedEpisodes || 0,
      softEpisodes: k.softEpisodes || 0,
      blurryEpisodes: k.blurryEpisodes || 0,
      ghostedEpisodes: k.ghostedEpisodes || 0,
      severeGhostEpisodes: k.severeGhostEpisodes || 0,
      anomalyEpisodes: k.anomalyEpisodes || 0,
      skippedPct: k.skippedPct || 0,
      totalSkips: k.totalSkips || 0,
      totalPops: k.totalPops || 0,
      totalTierChanges: k.totalTierChanges || 0,
      totalAnomalies: k.totalAnomalies || 0,
      totalBlankFrames: k.totalBlankFrames || 0,
      maxPopScore: k.maxPopScore || 0,
      maxGhostScore: k.maxGhostScore || 0,
      maxGhostStepPx: k.maxGhostStepPx || 0,
      worstPpt: k.worstPpt ?? null,
      worstCenterBlurRatio: k.worstCenterBlurRatio ?? null,
      anomalyKinds: k.anomalyKinds || {},
      skipBreakdown: k.skipBreakdown || summary.skipBreakdown || emptySkipBreakdown(),
      totalFrames: k.totalFrames || 0,
      skipRatePer1kFrames: k.skipRatePer1kFrames || 0,
      popRatePer1kFrames: k.popRatePer1kFrames || 0,
      worstHandoverMs: k.worstHandoverMs || 0,
      worstFrameWorkMs: k.worstFrameWorkMs || 0,
      worstIntervalMs: k.worstIntervalMs || 0,
      worstShownLateMs: k.worstShownLateMs || 0,
      worstDelayMs: k.worstDelayMs || 0,
      activeDevices: k.activeDevices || 0,
      activeSessions: k.activeSessions || 0,
    },
    devices: (summary.devices || [])
      .filter((d) => d.episodes > 0)
      .slice(0, 30)
      .map((d) => ({
        deviceId: d.deviceId,
        label: d.deviceLabel,
        deviceClass: d.deviceClass,
        os: d.os,
        browser: d.browser,
        gpu: d.gpu,
        vp: d.vp,
        dpr: d.dpr,
        lastIp: d.lastIp || '',
        lastLocation: d.lastLocation || '',
        episodes: d.episodes,
        skippedEpisodes: d.skippedEpisodes,
        skips: d.skips,
        frames: d.frames,
        skipRatePer1kFrames: d.skipRatePer1kFrames,
        worstDelayMs: d.maxDelayMs,
        lastSeenIso: d.lastSeen ? new Date(d.lastSeen).toISOString() : null,
      })),
    breakdowns: {
      byPrint: (summary.byPrint || []).slice(0, 20).map((p) => ({
        print: p.print,
        skips: p.skips,
        episodes: p.episodes,
        skippedEpisodes: p.skippedEpisodes,
        frames: p.frames,
        skipRatePer1kFrames: p.skipRatePer1kFrames,
        maxDelayMs: p.maxDelayMs,
      })),
      byAction: (summary.byAction || []).slice(0, 20).map((a) => ({
        action: a.action,
        skips: a.skips,
        episodes: a.episodes,
        skippedEpisodes: a.skippedEpisodes,
        frames: a.frames,
        skipRatePer1kFrames: a.skipRatePer1kFrames,
        maxDelayMs: a.maxDelayMs,
      })),
      byOrbifold: (summary.byOrbifold || []).slice(0, 20).map((o) => ({
        sig: o.sig,
        kind: o.kind,
        skips: o.skips,
        episodes: o.episodes,
        skippedEpisodes: o.skippedEpisodes,
        frames: o.frames,
        skipRatePer1kFrames: o.skipRatePer1kFrames,
        maxDelayMs: o.maxDelayMs,
      })),
      byHz: (summary.byHz || []).slice(0, 20).map((h) => ({
        hzBucket: h.hzBucket,
        episodes: h.episodes,
        skippedEpisodes: h.skippedEpisodes,
        skips: h.skips,
        frames: h.frames,
        skipRatePer1kFrames: h.skipRatePer1kFrames,
        avgFps: h.avgFps,
        avgHz: h.avgHz,
        avgDrawHz: h.avgDrawHz,
        maxPacerDiv: h.maxPacerDiv,
        maxDelayMs: h.maxDelayMs,
      })),
    },
    hotspots: hotspotsSorted.slice(0, topN).map((c, idx) => {
      const repro = c.reproUrls || buildReproUrls({
        id: c.sampleEpisodeId,
        startUrlHash: c.sampleStartHash,
        app: c.sampleApp,
      });
      return {
        rank: idx + 1,
        sig: c.sig,
        kind: c.kind,
        print: c.print,
        chart: c.chart,
        mode: c.mode,
        primaryAction: c.primaryAction,
        deviceId: c.deviceId,
        deviceLabel: c.deviceLabel,
        deviceClass: c.deviceClass,
        skips: c.skips,
        episodes: c.episodes,
        skippedEpisodes: c.skippedEpisodes,
        frames: c.frames,
        skipRatePer1kFrames: c.skipRatePer1kFrames,
        avgFps: c.avgFps,
        avgHz: c.avgHz || 0,
        avgDrawHz: c.avgDrawHz || 0,
        maxPacerDiv: c.maxPacerDiv || 0,
        delaysMs: {
          handoverMax: c.maxHandoverMs,
          frameWorkMax: c.maxWorkMs,
          intervalWorst: c.maxIntervalMs,
          shownLateMax: c.maxShownLateMs,
        },
        causes: c.causes || {},
        skipBreakdown: c.skipBreakdown || emptySkipBreakdown(),
        gpuMetrics: {
          gpuMsP95: c.gpuMsP95 || 0,
          gpuMsMax: c.gpuMsMax || 0,
          gpuQueueMsMax: c.gpuQueueMsMax || 0,
          gpuInFlightMax: c.gpuInFlightMax || 0,
          fboPassesMax: c.fboPassesMax || 0,
          drawCallsMax: c.drawCallsMax || 0,
        },
        topStages: (c.topStages || []).slice(0, 6),
        slowNotes: (c.slowNotes || []).slice(0, 4),
        lastSeenIso: c.lastTs ? new Date(c.lastTs).toISOString() : null,
        sampleEpisodeId: c.sampleEpisodeId || null,
        repro: c.sampleEpisodeId ? {
          githubPagesUrl: repro.githubPages,
          spacesheepUrl: repro.spacesheep,
          episodeApiUrl: `${cleanBase}/api/episodes/${c.sampleEpisodeId}`,
          cli: reproCliFor(pageOf({ app: c.sampleApp }), c.sampleEpisodeId),
          repo: reproRepoFor(pageOf({ app: c.sampleApp })),
        } : null,
      };
    }),
    skipBreakdown: summary.skipBreakdown || k.skipBreakdown || emptySkipBreakdown(),
    gpuHotspots: (summary.gpuHotspots || []).slice(0, topN),
    byBuildId: summary.byBuildId || [],
    worstEpisodes: worstEpisodes.slice(0, topN).map(fmtEp),
    recentSkippedEpisodes: recentSkippedEpisodes.slice(0, recentN).map(fmtEp),
    worstPoppedEpisodes: worstPoppedEpisodes.slice(0, topN).map(fmtEp),
    worstGhostEpisodes: worstGhostEpisodes.slice(0, topN).map(fmtEp),
    recentAnomalyEpisodes: recentAnomalyEpisodes.slice(0, recentN).map(fmtEp),
    recentIssueEpisodes: recentIssueEpisodes.slice(0, recentN).map(fmtEp),
    ...(swipesReport ? { swipesSummary: swipesReport } : {}),
    ...(swipeCorpus ? { swipeCorpus } : {}),
  };
}

/** Render a token-efficient Markdown brief from a `buildAgentReport()` object. */
export function buildAgentMarkdown(report) {
  const k = report.kpis || {};
  const f = report.filters || {};
  const near = k.interaction;
  const anomKindStr = Object.entries(k.anomalyKinds || {}).map(([ak, av]) => `${ak}:${av}`).join(', ');
  const lines = [
    '# Fenchel–Nielsen Agent Performance Report',
    '',
    `- **Machine JSON:** ${report.service.endpoints.agentJson}`,
    `- **Dashboard:** ${report.service.dashboardUrl}`,
    `- **Generated:** \`${report.generatedAt}\` | **Window:** \`${f.window || '7d'}\`${f.buildId ? ` | **buildId:** \`${f.buildId}\`` : ''}${f.hz ? ` | **hz:** \`${f.hz}\`` : ''}${f.deviceMatch ? ` | **deviceMatch:** \`${f.deviceMatch}\`` : ''}${f.device ? ` | **device:** \`${f.device}\`` : ''}${f.sig ? ` | **sig:** \`${f.sig}\`` : ''}${f.print ? ` | **print:** \`${f.print}\`` : ''}`,
    ...(near ? [`- **During use** (input in this selection or under ${near.windowMs / 1000} s after it in the same session) · ${near.skips} skips / ${near.frames} frames (${near.skipRatePer1kFrames ?? '—'} skips/1k) · ${near.blurryEpisodes} blurry and ${near.softEpisodes} soft out of ${near.gradedEpisodes} graded episodes`] : []),
    `- **Totals:** ${k.totalEpisodes} ops (${k.skippedEpisodes} skipped / ${k.skippedPct}%, ${k.smoothEpisodes} smooth; ${k.hz60Episodes || 0}@60Hz / ${k.hz120Episodes || 0}@120Hz${k.hzOtherEpisodes ? ` / ${k.hzOtherEpisodes}@other` : ''}), **${k.totalSkips} skips** / ${k.totalFrames} frames (**${k.skipRatePer1kFrames} skips/1k**)`,
    ...(report.skipBreakdown ? [`- **Skip Breakdown:** ${Object.entries(report.skipBreakdown).filter(([, v]) => v > 0).map(([bk, bv]) => `${bk}=${bv}`).join(', ') || 'none'}`] : []),
    `- **Pops & Quality:** **${k.totalPops || 0} pops** (${k.poppedEpisodes || 0} ops, maxScore=${k.maxPopScore || 0}), ${k.totalTierChanges || 0} tier shifts (${k.tierChangedEpisodes || 0} ops), ${k.softEpisodes || 0} soft / ${k.blurryEpisodes || 0} blurry ops`,
    `- **Ghosting & Anomalies:** maxGhost=${k.maxGhostScore || 0} (step=${k.maxGhostStepPx || 0}px, ${k.ghostedEpisodes || 0} ghosted / ${k.severeGhostEpisodes || 0} severe ops), **${k.totalAnomalies || 0} anomalies** (${k.anomalyEpisodes || 0} ops, ${k.totalBlankFrames || 0} blank frames${anomKindStr ? `: ${anomKindStr}` : ''})`,
    `- **Worst Delays:** handover ${k.worstHandoverMs} ms · work ${k.worstFrameWorkMs} ms · interval ${k.worstIntervalMs} ms · shownLate ${k.worstShownLateMs} ms`,
  ];

  if (report.devices?.length) {
    lines.push('', '## Devices', '', '| Device | Class | Ops | Skips | Rate/1k | Worst Delay |', '|---|---|---:|---:|---:|---:|');
    for (const d of report.devices) {
      lines.push(`| ${d.label} | ${d.deviceClass} | ${d.episodes} (${d.skippedEpisodes} skipped) | ${d.skips} | ${d.skipRatePer1kFrames} | ${d.worstDelayMs} ms |`);
    }
  }

  if (report.hotspots?.length) {
    lines.push('', '## Top Hotspots', '', '| # | View | Action | Device | Skips | Rate/1k | Max HO / Work / Int / Late | Stages | Repro |', '|---:|---|---|---|---:|---:|---|---|---|');
    for (const h of report.hotspots) {
      const stages = (h.topStages || []).slice(0, 3).map((s) => `${s.name}:${s.maxMs ?? s.ms}ms`).join(', ') || '-';
      const d = h.delaysMs || {};
      const reproCmd = h.repro ? `\`${h.repro.cli}\`` : '-';
      lines.push(`| ${h.rank} | \`${h.sig}\` · ${h.print} · ${h.chart} | ${h.primaryAction || '-'} | ${h.deviceLabel} | ${h.skips} | ${h.skipRatePer1kFrames} | ${d.handoverMax}/${d.frameWorkMax}/${d.intervalWorst}/${d.shownLateMax} ms | ${stages} | ${reproCmd} |`);
    }
  }

  if (report.byBuildId?.length) {
    lines.push('', '## By Build SHA', '', '| Build | Ops | Skips | Rate/1k | Pops | Pop/1k | GPU p95 | Max Delay |', '|---|---:|---:|---:|---:|---:|---:|---:|');
    for (const b of report.byBuildId) {
      lines.push(`| \`${b.buildId}\` | ${b.episodes} | ${b.skips} | ${b.skipRatePer1kFrames} | ${b.pops} | ${b.popRatePer1kFrames} | ${b.gpuMsP95Max ? `${b.gpuMsP95Max} ms` : '-'} | ${b.maxDelayMs} ms |`);
    }
  }

  if (report.gpuHotspots?.length) {
    lines.push('', '## Top GPU Hotspots', '', '| View | Device | GPU p95 / Max (Queue) | FBO Passes | Draws | Compiles / Allocs |', '|---|---|---:|---:|---:|---|');
    for (const gh of report.gpuHotspots.slice(0, 10)) {
      const qStr = gh.gpuQueueMsMax > 0 ? ` (q=${gh.gpuQueueMsMax}ms/${gh.gpuInFlightMax || 0}f)` : '';
      lines.push(`| \`${gh.sig}\` · ${gh.print} · ${gh.chart} | ${gh.deviceLabel} | ${gh.gpuMsP95} / ${gh.gpuMsMax} ms${qStr} | ${gh.fboPassesMax} | ${gh.drawCallsMax} | ${gh.compiles} / ${gh.fboAllocs} |`);
    }
  }

  if (report.recentSkippedEpisodes?.length) {
    lines.push('', '## Recent Skipped Episodes', '');
    for (const ep of report.recentSkippedEpisodes.slice(0, 10)) {
      const m = ep.metrics;
      const stages = (ep.topStages || []).slice(0, 3).map((s) => `${s.name}:${s.ms}ms`).join(', ');
      const epUi = ep.diagnostics?.ui;
      const uiFlags = [
        epUi && epUi.focused === false ? 'unfocused' : '',
        epUi && epUi.hidden ? 'hidden' : '',
        epUi && epUi.idleSleep ? 'idle-sleep' : '',
      ].filter(Boolean);
      const qMs = Number(ep.gpuMetrics?.gpuQueueMsMax || 0);
      lines.push(`- **#${ep.id}** (${ep.tsIso}): \`${ep.view.sig}\` · ${ep.view.print} · ${ep.view.chart} · ${ep.device.label} — **${m.skips} skips**/${m.frames}f, fps=${m.fps}/${m.drawHz ?? 60}@${m.hz}Hz (d${m.pacerDiv ?? 1}), maxDelay=${m.maxDelayMs}ms${qMs > 0 ? `, q=${qMs}ms` : ''}${uiFlags.length ? ` [${uiFlags.join(',')}]` : ''}${stages ? ` [${stages}]` : ''} → \`${ep.repro.cli}\``);
    }
  }

  if (report.swipesSummary && report.swipesSummary.totalSwipes > 0) {
    const sw = report.swipesSummary;
    const q = sw.quantiles || {};
    lines.push(
      '',
      '## Swipes & Corpus',
      '',
      `- **Swipes:** ${sw.totalSwipes} total (${sw.flicks} flicks / ${sw.drags} drags, touch=${sw.touchSwipes}, surrogate=${sw.surrogateSwipes}), **${sw.totalSkips} skips**, ${sw.totalPops} pops`,
      `- **Kinematics (p50 / p90):** dt=${q.dtMs?.p50 ?? 0}/${q.dtMs?.p90 ?? 0}ms · dist=${q.dist?.p50 ?? 0}/${q.dist?.p90 ?? 0} · vMean=${q.vMean?.p50 ?? 0}/${q.vMean?.p90 ?? 0} scr/s · vRelease=${q.vRelease?.p50 ?? 0}/${q.vRelease?.p90 ?? 0} scr/s · handedMax=${q.handedMaxMs?.p50 ?? 0}/${q.handedMaxMs?.p90 ?? 0}ms`,
    );
    if (report.swipeCorpus?.combos?.length) {
      lines.push('', '| View | Swipes | Flicks | Skips | Dir | Med dt | Med dist |', '|---|---:|---:|---:|---|---:|---:|');
      for (const c of report.swipeCorpus.combos.slice(0, 8)) {
        lines.push(`| \`${c.sig}\` · ${c.print} · ${c.chart} | ${c.swipes} | ${c.flicks} | ${c.skips} | ${c.dominantDir} | ${c.medianDtMs}ms | ${c.medianDist} |`);
      }
    }
  }

  lines.push(
    '',
    '## Query Tips for Agents',
    `- Full machine JSON: \`${report.service.endpoints.agentJson}\``,
    `- Filter by device substring: \`${report.service.endpoints.agentJson}?deviceMatch=Pixel&window=24h\``,
    `- Inspect single episode JSON: \`${report.service.endpoints.agentJson.replace('/agent.json', '/api/episodes/<id>')}\``,
    `- One page only: \`${report.service.endpoints.agentJson}?app=orbiflow\` (Orbiflow) or \`?app=cut\` (the Fenchel–Nielsen page of animated-groups-fable)`,
    '- A replay command that starts `node tools/` is run in the Orbiflow repository (github.com/yaroslavvb/orbiflow); one that starts `node standalone/fenchel-nielsen/tools/` in animated-groups-fable.',
  );

  return lines.join('\n') + '\n';
}
