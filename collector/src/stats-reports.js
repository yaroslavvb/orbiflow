// stats-reports.js — summary aggregation, CSV/Markdown exports, and AI agent reports.

import { describeAliasCrops, surfaceAliasCounts } from '../../tools/jerk-daily/lib/surface-alias.mjs';
import { describeTcTabs, readTcTabs } from '../../tools/jerk-daily/lib/tc-tabs.mjs';
import { describeCameraResponse } from '../../tools/jerk-daily/lib/camera-response.mjs';
import { describeCutBands, readCutBands } from '../../tools/jerk-daily/lib/cut-bands.mjs';
import { describeSkipMeter } from '../../tools/jerk-daily/lib/skip-meter.mjs';
import { describeUhpFold } from '../../src/uhp-fold.js';
import { describeReleaseTurn, readReleaseTurn } from '../../src/release-turn.js';
import { describeRingWrap, ringWrapJump } from '../../src/ring-wrap.js';
import { describeUnfoldSeams, recordedUnfoldSeams, unfoldSeamGap } from '../../src/unfold-seams.js';
import { describeRiemannPole, recordedRiemannPole, riemannPoleGap } from '../../src/riemann-pole.js';
import { COMPOSITOR_BUSY, assessMachineLoad, cpuPressureCode, percentOf, screensOwn } from './load-context.js';
import { readFringe, describeFringe, FRINGE_PATCH_LIMIT } from '../../tools/jerk-daily/lib/fringe.mjs';
import { readGround, describeGround, GROUND_LIMIT } from '../../tools/jerk-daily/lib/jet-ground.mjs';
import { JET_MOTION_FIELDS, TC_INK_FIELDS, FRINGE_FIELDS, BAND_FIELDS, GROUND_FIELDS, jetMotionSummary } from './jet-motion.js';
import { interactionFromEpisodes, worstGrade } from './interaction.js';
import { emptySkipBreakdown, episodeCauses, finalizeSkipBreakdown } from './skip-breakdown.js';
import { IMAGE_FIELDS, imageCoverage, GENERATOR_MARK_FIELDS, isAmbiguousAppValue, MAX_POP_EVENTS, round1, round2, round3,
  sanitizeGeneratorMarks, sanitizeGhostShutter, uhpFoldForView, UHP_FOLD_FIELDS, visibleRingWrap, RING_WRAP_FIELDS,
  UNFOLD_SEAM_FIELDS, RIEMANN_POLE_FIELDS } from './stats-ingest.js';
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
  isDeltaBlankEpisode,
  detectorTag, observationDetails, generatorMarkSummary, shutterSummary,
  isSlowOrStalledEpisode, presentationSummary, inputTimingSummary,
  addPopRule, joinPopRules, popRuleOf, popRuleWords,
  resolveEpisodeMetricVersion,
  rowToEpisode,
} from './stats-episodes.js';

function classifyHzBucket(hzVal, pacerDivVal) {
  if (hzVal >= 50 && hzVal <= 70) return '60 Hz';
  if (hzVal >= 110 && hzVal <= 130) {
    const d = pacerDivVal >= 1 ? Math.round(pacerDivVal) : 1;
    return d >= 2 ? `120 Hz (div${d})` : '120 Hz (div1)';
  }
  return 'Other Hz';
}

function accumulateSkipBreakdown(target, ep) {
  // rowToEpisode reconciled this once, before any of the groupings.
  const sb = ep.skipBreakdown;
  if (sb) for (const key of Object.keys(sb)) target[key] += sb[key];
}

// Match the SQL summary. A queue can be measured without a GPU timer.
function gpuTime(gm, key) {
  if (gm.timerSupported === false || gm.gpuTimerSamples === 0) return null;
  return Number.isFinite(gm[key]) ? round2(gm[key]) : null;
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
    slowEpisodes: 0,
    longDrawGapEpisodes: 0,
    webkitBegunLate: null,
    skips: 0,
    pops: 0,
    popRule: null,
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
    gpuMsP95Max: null,
    gpuMsMax: null,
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
    _bestRank: -1,
    loadedEpisodes: 0,
    loadedSkips: 0,
    loadedSlowEpisodes: 0,
    unloadedEpisodes: 0,
    unloadedSkips: 0,
    unloadedFrames: 0,
    unloadedSlowEpisodes: 0,
    _loadReasons: {},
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
  const wg = worstGrade(ep);
  if (wg === 'blurry') slot.blurryEpisodes += 1;
  else if (wg === 'soft') slot.softEpisodes += 1;
  if ((ep.ghostMax || 0) >= 0.40) slot.ghostedEpisodes += 1;
  if ((ep.ghostMax || 0) >= 0.70) slot.severeGhostEpisodes += 1;
  const deltaBlank = isDeltaBlankEpisode(ep);
  if ((ep.anomalyCount || 0) > 0 || (deltaBlank && (ep.blankFrames || 0) > 0)) slot.anomalyEpisodes += 1;
  const isSlow = isSlowOrStalledEpisode(ep);
  if (isSlow) slot.slowEpisodes += 1;
  if (ep.longDrawGap) slot.longDrawGapEpisodes += 1;
  if (Number.isFinite(ep.webkitBegunLate)) slot.webkitBegunLate = (slot.webkitBegunLate ?? 0) + ep.webkitBegunLate;
  slot.skips += Number(row.skips || 0);
  slot.pops += ep.pops || 0;
  slot.popRule = joinPopRules(slot.popRule, popRuleOf(ep));
  slot.tierChanges += ep.tierChanges || 0;
  slot.popReadbacks += ep.popReadbacks || 0;
  slot.totalAnomalies += ep.anomalyCount || 0;
  if (deltaBlank) slot.totalBlankFrames += ep.blankFrames || 0;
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

  const ml = ep._machineLoad || assessMachineLoad(ep);
  if (ml.loaded) {
    slot.loadedEpisodes += 1;
    slot.loadedSkips += Number(row.skips || 0);
    if (isSlow) slot.loadedSlowEpisodes += 1;
    for (const r of ml.reasons) slot._loadReasons[r] = (slot._loadReasons[r] || 0) + 1;
  } else {
    slot.unloadedEpisodes += 1;
    slot.unloadedSkips += Number(row.skips || 0);
    slot.unloadedFrames += Number(row.frames || 0);
    if (isSlow) slot.unloadedSlowEpisodes += 1;
  }

  // Pick the most representative worst episode as the sample for 1-click replay
  // A visual reading beats a trace bonus and ordinary jitter. Keep the
  // higher weights for skips, pops, alerts and severe ghosting unchanged.
  // Prefer unloaded or visual-fault episodes over machine-loaded skip-only episodes.
  const quietReading = !ep.skips && !ep.pops && !ep.anomalyCount && !(ep.ghostMax >= 0.70) &&
    ((deltaBlank && ep.blankFrames > 0) || visualPriority(ep) > 0);
  const visualFault = quietReading || (ep.pops || 0) > 0 || (ep.anomalyCount || 0) > 0 || (ep.ghostMax || 0) >= 0.70;
  const sampleRank = (ml.loaded && !visualFault) ? 0 : 1;
  const score = (quietReading ? 100 : 0) + (Number(row.skips || 0) * 1000) + ((ep.pops || 0) * 800) + ((ep.anomalyCount || 0) * 700) + ((ep.ghostMax || 0) >= 0.70 ? 500 : 0) + ((ep.tierChanges || 0) * 200) + (isSlow ? 250 : 0) + delay + ((ep.trace.length || row.has_trace) ? 50 : 0);
  if (slot.sampleEpisodeId === null || sampleRank > slot._bestRank || (sampleRank === slot._bestRank && score > slot._bestScore)) {
    slot._bestRank = sampleRank;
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
    const p95 = gpuTime(gm, 'gpuMsP95'), max = gpuTime(gm, 'gpuMsMax');
    if (p95 != null) slot.gpuMsP95Max = Math.max(slot.gpuMsP95Max ?? 0, p95);
    if (max != null) slot.gpuMsMax = Math.max(slot.gpuMsMax ?? 0, max);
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
    slowEpisodes: slot.slowEpisodes,
    longDrawGapEpisodes: slot.longDrawGapEpisodes,
    webkitBegunLate: slot.webkitBegunLate,
    skips: slot.skips,
    pops: slot.pops,
    popRule: slot.popRule,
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
      skipBreakdown: finalizeSkipBreakdown(slot._skipBreakdown),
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

const summaryMachineLoad = new WeakMap();
const comboMachineLoad = new WeakMap();

const NON_VISUAL_ANOMALY_KINDS = new Set(['draw-gap', 'cold-start-hitch']);

function hasNonTimingAnomaly(c) {
  const kinds = c?.anomalyKinds && typeof c.anomalyKinds === 'object' ? Object.entries(c.anomalyKinds) : [];
  if (kinds.some(([k, n]) => Number(n) > 0 && !NON_VISUAL_ANOMALY_KINDS.has(k))) return true;
  if ((c?.totalAnomalies || 0) > 0 && kinds.length === 0) return true;
  return false;
}

function hasComboVisualFault(c) {
  if (!c) return false;
  return (c.pops || 0) > 0 || (c.poppedEpisodes || 0) > 0 || (c.severeGhostEpisodes || 0) > 0
    || (c.blurryEpisodes || 0) > 0 || (c.softEpisodes || 0) > 0
    || (c.totalBlankFrames || 0) > 0 || (c.tierChanges || 0) > 0
    || hasNonTimingAnomaly(c);
}

function comboKeyOf(c) {
  const act = !c?.primaryAction || c.primaryAction === '-' ? '' : c.primaryAction;
  return `${c?.sig || '?'}|${c?.print || '?'}|${c?.chart || '?'}|${c?.mode || ''}|${act}|${c?.deviceId || ''}`;
}

function epComboKey(ep) {
  const v = ep?.view || ep;
  const d = ep?.device || ep;
  const act = !ep?.primaryAction || ep.primaryAction === '-' ? '' : ep.primaryAction;
  return `${v?.sig || '?'}|${v?.print || '?'}|${v?.chart || '?'}|${v?.mode || ''}|${act}|${d?.deviceId || ''}`;
}

function epLoadLabel(ep) {
  const load = ep?.diagnostics?.loadContext || ep?.loadContext;
  const ml = ep?.machineLoaded ? { loaded: true, reasons: ep.machineLoadReasons || [], pressureCode: cpuPressureCode(load) }
    : assessMachineLoad(ep);
  const parts = [];
  if (ml.pressureCode === 2) parts.push('high CPU pressure');
  const other = ml.reasons.filter((r) => r !== 'cpu-pressure');
  if (other.length) parts.push(`machine-loaded (${other.join(', ')})`);
  const lost = screensOwn(ep);
  if (lost) parts.push(lost);
  return parts.join(', ');
}

function sortGroupsDesc(a, b) {
  return (
    b.skips - a.skips ||
    b.pops - a.pops ||
    b.totalAnomalies - a.totalAnomalies ||
    b.severeGhostEpisodes - a.severeGhostEpisodes ||
    b.tierChanges - a.tierChanges ||
    b.maxGhostScore - a.maxGhostScore ||
    b.slowEpisodes - a.slowEpisodes ||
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
    const deltaBlank = isDeltaBlankEpisode(row);
    if (gm >= 0.40) b.ghostedEpisodes += 1;
    if (gm >= 0.70) b.severeGhostEpisodes += 1;
    if (ac > 0 || (deltaBlank && bf > 0)) b.anomalyEpisodes += 1;
    b.skips += Number(row.skips || 0);
    b.pops += pCount;
    b.tierChanges += tcCount;
    b.anomalies += ac;
    if (deltaBlank) b.blankFrames += bf;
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
  let slowEpisodes = 0;
  let longDrawGapEpisodes = 0;
  let webkitBegunLate = null;
  let directAnomalyEpisodes = 0;
  let ambiguousBlankAnomalyEpisodes = 0;
  let totalSkips = 0;
  let totalPops = 0;
  let popRule = null;
  const popRules = {};
  let totalTierChanges = 0;
  let totalPopReadbacks = 0;
  let totalAnomalies = 0;
  let totalBlankFrames = 0;
  let legacyBlankFrameRows = 0;
  let legacyBlankFramesRawSum = 0;
  let legacyBlankFramesMax = 0;
  let ambiguousAppEpisodes = 0;
  const metricVersionMap = new Map();
  let fluidEpisodes = 0;
  let fluidWithReadbacks = 0;
  let maxPopScore = 0;
  let maxGhostScore = 0;
  let maxGhostStepPx = 0;
  let worstPpt = null;
  let worstCenterBlurRatio = null;
  const anomalyKinds = {}, popCauses = {};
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

  const cpuPressure = { observedEpisodes: 0, unknownEpisodes: 0, confoundedEpisodes: 0, confoundedSkips: 0 };
  const macCompositor = { toldEpisodes: 0, busyEpisodes: 0, busySkips: 0, busyScreenSkips: 0 };
  const machineLoad = {
    loadedEpisodes: 0,
    loadedSkips: 0,
    unloadedEpisodes: 0,
    unloadedSkips: 0,
    cpuPressureEpisodes: 0,
    schedulerLagEpisodes: 0,
    timerLagEpisodes: 0,
  };
  const decodedByRow = new Map();
  for (const row of episodeRows) {
    const ep = rowToEpisode(row, deviceMap);
    decodedByRow.set(row, ep);
    const pressure = cpuPressureCode(ep.loadContext);
    if (pressure) cpuPressure.observedEpisodes++;
    else cpuPressure.unknownEpisodes++;
    if (pressure === 2) {
      cpuPressure.confoundedEpisodes++;
      cpuPressure.confoundedSkips += ep.skips;
    }
    const share = ep.skips > 0 ? ep.loadContext?.compositor : undefined;
    if (share !== undefined) macCompositor.toldEpisodes++;
    if (share >= COMPOSITOR_BUSY) {
      macCompositor.busyEpisodes++;
      macCompositor.busySkips += ep.skips;
      macCompositor.busyScreenSkips += ep.skipBreakdown?.displayExternal ?? 0;
    }
    const ml = assessMachineLoad(ep);
    ep._machineLoad = ml;
    if (ml.loaded) {
      machineLoad.loadedEpisodes++;
      machineLoad.loadedSkips += ep.skips;
      if (ml.reasons.includes('cpu-pressure')) machineLoad.cpuPressureEpisodes++;
      if (ml.reasons.includes('scheduler-lag')) machineLoad.schedulerLagEpisodes++;
      if (ml.reasons.includes('timer-lag')) machineLoad.timerLagEpisodes++;
    } else {
      machineLoad.unloadedEpisodes++;
      machineLoad.unloadedSkips += ep.skips;
    }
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
    const wg = worstGrade(ep);
    if (wg === 'blurry') blurryEpisodes += 1;
    else if (wg === 'soft') softEpisodes += 1;
    if ((ep.ghostMax || 0) >= 0.40) ghostedEpisodes += 1;
    if ((ep.ghostMax || 0) >= 0.70) severeGhostEpisodes += 1;
    const deltaBlank = isDeltaBlankEpisode(ep);
    const bfVal = ep.blankFrames || 0;
    const acVal = ep.anomalyCount || 0;
    if (acVal > 0 || (deltaBlank && bfVal > 0)) anomalyEpisodes += 1;
    if (isSlowOrStalledEpisode(ep)) slowEpisodes += 1;
    if (ep.longDrawGap) longDrawGapEpisodes += 1;
    if (Number.isFinite(ep.webkitBegunLate)) webkitBegunLate = (webkitBegunLate ?? 0) + ep.webkitBegunLate;
    if (acVal > 0) directAnomalyEpisodes += 1;
    if (acVal === 0 && bfVal > 0 && !deltaBlank) ambiguousBlankAnomalyEpisodes += 1;
    totalSkips += ep.skips;
    totalPops += ep.pops;
    popRule = joinPopRules(popRule, popRuleOf(ep));
    addPopRule(popRules, popRuleOf(ep), { episodes: 1, frames: ep.frames, pops: ep.pops, firstTs: ep.ts, lastTs: ep.ts });
    totalTierChanges += ep.tierChanges;
    totalPopReadbacks += ep.popReadbacks;
    totalAnomalies += acVal;
    if (deltaBlank) {
      totalBlankFrames += bfVal;
    } else {
      if (bfVal > 0) legacyBlankFrameRows += 1;
      legacyBlankFramesRawSum += bfVal;
      if (bfVal > legacyBlankFramesMax) legacyBlankFramesMax = bfVal;
    }
    if (isAmbiguousAppValue(ep.app)) ambiguousAppEpisodes += 1;
    const mvKey = String(resolveEpisodeMetricVersion(ep));
    metricVersionMap.set(mvKey, (metricVersionMap.get(mvKey) || 0) + 1);
    for (const an of ep.anomalies || []) {
      if (an && an.kind) anomalyKinds[an.kind] = (anomalyKinds[an.kind] || 0) + 1;
    }
    for (const pv of ep.popEvents || []) {
      if (pv?.kind) popCauses[pv.kind] = (Number(popCauses[pv.kind]) || 0) + 1;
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
      const p50 = gpuTime(gm, 'gpuMsP50'), p95 = gpuTime(gm, 'gpuMsP95'), max = gpuTime(gm, 'gpuMsMax');
      if (p50 != null || p95 != null || max != null || gm.gpuQueueMsMax > 0 || gm.gpuInFlightMax > 0 || gm.fboPassesMax > 0 || gm.drawCallsMax > 0 || gm.simRes > 0 || gm.dyeRes > 0) {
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
            gpuMsP95: null,
            gpuMsMax: null,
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
            sampleTs: ep.ts,
            sampleScore: -1,
          };
          gpuHotspotsMap.set(gKey, gh);
        }
        gh.episodes += 1;
        gh.skips += ep.skips;
        gh.frames += ep.frames;
        if (p50 != null) {
          gh.gpuMsP50Sum += p50;
          gh.gpuMsP50Cnt += 1;
        }
        if (p95 != null) gh.gpuMsP95 = Math.max(gh.gpuMsP95 ?? 0, p95);
        if (max != null) gh.gpuMsMax = Math.max(gh.gpuMsMax ?? 0, max);
        const qVal = round2(gm.gpuQueueMsMax ?? gm.gpuQueueMs ?? 0);
        gh.gpuQueueMsMax = Math.max(gh.gpuQueueMsMax, qVal);
        // These peaks can come from different episodes. Open the one
        // that ranked this view, breaking ties by time and then ID.
        const score = Math.max(p95 ?? 0, qVal);
        if (score > gh.sampleScore || (score === gh.sampleScore &&
            (ep.ts > gh.sampleTs || (ep.ts === gh.sampleTs && ep.id > gh.sampleEpisodeId)))) {
          gh.sampleScore = score;
          gh.sampleTs = ep.ts;
          gh.sampleEpisodeId = ep.id;
        }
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
        popRule: null,
        frames: 0,
        totalAnomalies: 0,
        maxDelayMs: 0,
        maxHandoverMs: 0,
        maxWorkMs: 0,
        gpuMsP95Max: null,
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
    if (acVal > 0 || (deltaBlank && bfVal > 0)) bg.anomalyEpisodes += 1;
    bg.skips += ep.skips;
    bg.pops += ep.pops;
    bg.popRule = joinPopRules(bg.popRule, popRuleOf(ep));
    bg.frames += ep.frames;
    bg.totalAnomalies += ep.anomalyCount || 0;
    if (ep.maxDelayMs > bg.maxDelayMs) bg.maxDelayMs = ep.maxDelayMs;
    if (ep.handoverMaxMs > bg.maxHandoverMs) bg.maxHandoverMs = ep.handoverMaxMs;
    if (ep.frameWorkMaxMs > bg.maxWorkMs) bg.maxWorkMs = ep.frameWorkMaxMs;
    if (ep.gpuMetrics) {
      const p95 = gpuTime(ep.gpuMetrics, 'gpuMsP95');
      if (p95 != null) bg.gpuMsP95Max = Math.max(bg.gpuMsP95Max ?? 0, p95);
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
      fidWorstGrade: worstGrade(ep),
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
      slowEpisodes: 0,
      longDrawGapEpisodes: 0,
      webkitBegunLate: null,
      skips: 0,
      pops: 0,
      popRule: null,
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
      gpuMsP50: gh.gpuMsP50Cnt > 0 ? round2(gh.gpuMsP50Sum / gh.gpuMsP50Cnt) : null,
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
      popRule: bg.popRule,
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
      skipBreakdown: finalizeSkipBreakdown(bg.skipBreakdown),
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

  const metricVersions = {};
  for (const k of [...metricVersionMap.keys()].sort((a, b) => Number(a) - Number(b))) {
    metricVersions[k] = metricVersionMap.get(k);
  }

  const finalSkipBreakdown = finalizeSkipBreakdown(skipBreakdown);
  const byCombo = [...comboMap.values()].map((s) => {
    const out = finalizeSlot(s, 'combo');
    comboMachineLoad.set(out, {
      loadedEpisodes: s.loadedEpisodes,
      loadedSkips: s.loadedSkips,
      unloadedEpisodes: s.unloadedEpisodes,
      unloadedSkips: s.unloadedSkips,
      unloadedFrames: s.unloadedFrames,
      loadedSlowEpisodes: s.loadedSlowEpisodes,
      unloadedSlowEpisodes: s.unloadedSlowEpisodes,
      loadReasons: s._loadReasons,
    });
    return out;
  }).sort(sortGroupsDesc);

  const summaryOut = {
    window,
    windowStartTs,
    windowEndTs,
    kpis: {
      interaction: interactionFromEpisodes(decodedByRow.values()),
      cpuPressure,
      macCompositor,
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
      slowEpisodes,
      longDrawGapEpisodes,
      webkitBegunLate,
      directAnomalyEpisodes,
      ambiguousBlankAnomalyEpisodes,
      totalSkips,
      totalPops,
      popRule,
      popRules,
      totalTierChanges,
      totalPopReadbacks,
      totalAnomalies,
      totalBlankFrames,
      legacyBlankFrameRows,
      legacyBlankFramesRawSum,
      legacyBlankFramesMax,
      ambiguousAppEpisodes,
      metricVersions,
      fluidEpisodes,
      fluidWithReadbacks,
      maxPopScore,
      maxGhostScore,
      maxGhostStepPx,
      worstPpt,
      worstCenterBlurRatio,
      anomalyKinds, popCauses,
      skipBreakdown: finalSkipBreakdown,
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
    skipBreakdown: finalSkipBreakdown,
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
    byCombo,
    byAction: [...actionMap.values()].map((s) => ({ action: s.action, ...finalizeSlot(s) })).sort(sortGroupsDesc),
    byPrint: [...printMap.values()].map((s) => ({ print: s.print, ...finalizeSlot(s, 'sample') })).sort(sortGroupsDesc),
    byOrbifold: [...orbifoldMap.values()].map((s) => ({ sig: s.sig, kind: s.kind, ...finalizeSlot(s, 'sample') })).sort(sortGroupsDesc),
    byHz: [...hzMap.values()].map((s) => ({ hzBucket: s.hzBucket, ...finalizeSlot(s) })).sort((a, b) => sortGroupsDesc(a, b) || (a.hzBucket < b.hzBucket ? -1 : a.hzBucket > b.hzBucket ? 1 : 0)),
    devices,
    sessions,
  };
  summaryMachineLoad.set(summaryOut, machineLoad);
  return summaryOut;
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
    for (const [ck, cv] of Object.entries(episodeCauses(ep.causes, ep.skips))) {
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

function halfPlaneFold(ep) {
  return uhpFoldForView(ep.view ?? ep, ep.metrics?.uhpFold ?? ep.fidelity?.uhpFold ?? ep.uhpFold);
}

const RELEASE_FIELDS = ['v', 'source', 'at', 'angleDeg', 'beforePx', 'afterPx', 'samples', 'flagged'];

function releaseTurnOf(ep) {
  return readReleaseTurn(ep.diagnostics?.releaseTurn ?? ep.releaseTurn);
}

function ringWrapOf(ep) {
  const value = ep.diagnostics?.ringWrap ?? ep.ringWrap;
  if (!value) return null;
  return visibleRingWrap(ep.view ? { ...ep.view, frames: ep.metrics?.frames } : ep, value);
}

function unfoldSeamsOf(ep) {
  // Agent rows group the view, frame count and diagnostics separately.
  return recordedUnfoldSeams(ep.view
    ? { mode: ep.view.mode, frames: ep.metrics?.frames, diagnostics: ep.diagnostics } : ep);
}

function riemannPoleOf(ep) {
  return recordedRiemannPole(ep.view
    ? { ...ep.view, frames: ep.metrics?.frames, diagnostics: ep.diagnostics } : ep);
}

export function episodesToCsv(episodes) {
  const loadKeys = ['logicalCores', 'memoryGiB', 'cpuStatus', 'cpuPeak', 'cpuLast', 'cpuAgeMs', 'cpuUpdates',
    'lagSamples', 'lagMaxMs', 'lagLate', 'longTaskSupported', 'longTaskTotalMs',
    'lagLate16', 'schedLagCount', 'schedLagMaxMs', 'compositor', 'compositorMax'];
  const headers = [
    'id', 'ts', 'episodeStartTs', 'isoTime', 'deviceId', 'deviceLabel', 'deviceClass', 'os', 'browser', 'gpu',
    'host', 'app', 'buildId', 'reason', 'sig', 'kind', 'print', 'chart', 'mode', 'jetsLook',
    'zoom', 'tier', 'tierMin', 'tierMax', 'tierChanges', 'toy', 'decomposing', 'playing', 'primaryAction', 'actions',
    'frames', 'skips', 'totalSkips', 'pops', 'totalPops', 'maxPopScore', 'fidGrade', 'fidWorstGrade', 'fidPpt', 'fidWorstPpt',
    'dyeRes', 'drsScale', 'childActive', 'fps', 'hz', 'drawHz', 'pacerDiv',
    'handoverUsualMs', 'handoverMaxMs', 'frameWorkUsualMs', 'frameWorkMaxMs',
    'intervalP95Ms', 'intervalWorstMs', 'shownLatencyMs', 'maxShownLateMs', 'startUrlHash',
    'ghostMax', 'ghostGrade', 'ghostStepPx', 'ghostCopies', 'imgSharpness', 'centerBlurRatio', 'blankFrames', 'viewSwitchMs', 'anomalyCount', ...loadKeys,
    ...JET_MOTION_FIELDS.map(k => 'jetMotion.' + k),
    ...TC_INK_FIELDS.map(k => 'jetMotion.tcInk.' + k),
    ...FRINGE_FIELDS.map(k => 'jetMotion.fringe.' + k),
    ...BAND_FIELDS.map(k => 'jetMotion.bands.' + k),
    ...GROUND_FIELDS.map(k => 'jetMotion.ground.' + k),
    ...GENERATOR_MARK_FIELDS.map(k => 'generatorMarks.' + k),
    ...UHP_FOLD_FIELDS.map(k => 'uhpFold.' + k),
    ...RELEASE_FIELDS.map(k => 'releaseTurn.' + k),
    ...RING_WRAP_FIELDS.map(k => 'ringWrap.' + k),
    ...UNFOLD_SEAM_FIELDS.map(k => 'unfoldSeams.' + k),
    ...RIEMANN_POLE_FIELDS.map(k => 'riemannPole.' + k),
    'ghostMovingFrames', 'ghostShutterFrames', 'imageSamples', 'imageSource',
    'inputToHandoffMs', 'inputToShownMs', 'firstDraw.inputToHandoffMs', 'firstDraw.inputToShownMs',
    'playSubmitMs', 'cameraResponse.kind', 'cameraResponse.actualMs', 'cameraResponse.ms',
    'visiblePanes', 'surfaceView', 'vp', 'dpr', 'producer', 'popRule', 'clientIp', 'clientLocation',
  ];
  const lines = [headers.join(',')];
  for (const ep of episodes) {
    const fold = halfPlaneFold(ep);
    const turn = releaseTurnOf(ep);
    const wrap = ringWrapOf(ep);
    const seams = unfoldSeamsOf(ep);
    const pole = riemannPoleOf(ep);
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
      ep.drawHz ?? '',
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
      ep.imageSamples === 0 ? '' : ep.imgSharpness ?? 0,
      ep.imageSamples === 0 ? '' : ep.centerBlurRatio ?? 1,
      ep.blankFrames ?? 0,
      ep.viewSwitchMs ?? 0,
      ep.anomalyCount ?? 0,
      ...loadKeys.map(key => ep.loadContext?.[key] ?? ''),
      ...JET_MOTION_FIELDS.map(k => ep.jetMotion?.[k] ?? ''),
      ...TC_INK_FIELDS.map(k => ep.jetMotion?.tcInk?.[k] ?? ''),
      ...FRINGE_FIELDS.map(k => ep.jetMotion?.fringe?.[k] ?? ''),
      ...BAND_FIELDS.map(k => ep.jetMotion?.bands?.[k] ?? ''),
      ...GROUND_FIELDS.map(k => ep.jetMotion?.ground?.[k] ?? ''),
      ...GENERATOR_MARK_FIELDS.map(k => (ep.generatorMarks ?? ep.fidelity?.generatorMarks)?.[k] ?? ''),
      ...UHP_FOLD_FIELDS.map(k => fold?.[k] ?? ''),
      ...RELEASE_FIELDS.map(k => turn?.[k] ?? ''),
      ...RING_WRAP_FIELDS.map(k => wrap?.[k] ?? ''),
      ...UNFOLD_SEAM_FIELDS.map(k => seams?.[k] ?? ''),
      ...RIEMANN_POLE_FIELDS.map(k => pole?.[k] ?? ''),
      ep.ghostMovingFrames ?? '', ep.ghostShutterFrames ?? '',
      ep.imageSamples ?? '', ep.imageSource ?? '',
      ep.inputToHandoffMs ?? '', ep.inputToShownMs ?? '',
      Number.isFinite(ep.firstDraw?.inputToHandoffMs) ? ep.firstDraw.inputToHandoffMs : '',
      Number.isFinite(ep.firstDraw?.inputToShownMs) ? ep.firstDraw.inputToShownMs : '',
      ep.playSubmitMs ?? '', ep.cameraResponse?.kind ?? '', ep.cameraResponse?.actualMs ?? '', ep.cameraResponse?.ms ?? '',
      ep.visiblePanes || '', ep.surfaceView || '', /^\d+[x×]\d+$/.test(ep.vp) ? ep.vp : '', ep.dpr ?? '',
      ep.producer || '',
      popRuleOf(ep) ?? '',
      ep.clientIp || '',
      ep.clientLocation || '',
    ].map(csvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

function pressureBrief({ cpuPressure: p, macCompositor: mac }, ml = null) {
  const lines = [];
  if (p) lines.push(`- **CPU pressure** · ${p.observedEpisodes} episodes observed, ${p.unknownEpisodes} unknown. ${p.confoundedEpisodes} serious or critical episodes contain ${p.confoundedSkips} skips already in totals. Compare under lighter load before attributing them.`);
  if (mac?.toldEpisodes > 0) {
    const busy = percentOf(COMPOSITOR_BUSY) + ' % of a core';
    lines.push(`- **The Mac's compositor** · told in ${mac.toldEpisodes} episode${mac.toldEpisodes === 1 ? '' : 's'} with skips` + (mac.busyEpisodes > 0
      ? `. ${mac.busyEpisodes} had it at ${busy} or more and contain ${mac.busySkips} skips already in totals. Of these ${mac.busyScreenSkips} are the screen's own: the page had handed the picture over in time, and a busy Mac left it out.`
      : `, under ${busy} in each.`));
  }
  if (ml && (ml.loadedEpisodes > 0 || ml.loadedHotspotsCount > 0)) {
    const parts = [
      ml.cpuPressureEpisodes > 0 ? `cpu-pressure=${ml.cpuPressureEpisodes}` : '',
      ml.schedulerLagEpisodes > 0 ? `scheduler-lag=${ml.schedulerLagEpisodes}` : '',
      ml.timerLagEpisodes > 0 ? `timer-lag=${ml.timerLagEpisodes}` : '',
    ].filter(Boolean);
    const detail = ml.loadedEpisodes > 0
      ? `${ml.loadedEpisodes} machine-loaded episode(s) (${ml.loadedSkips ?? 0} skips${parts.length ? `: ${parts.join(', ')}` : ''})`
      : `${ml.loadedHotspotsCount} machine-loaded-only hotspot(s)`;
    lines.push(`- **Machine load** · ${detail}. Machine-loaded-only skip combos are separated from Top Hotspots (visual faults are never hidden).`);
  }
  return lines;
}

// Two rules count two different things (popRuleOf). A selection that holds both gives each rule its own count, never the sum.
function popCounts(k) {
  if (k.popRule !== 'mixed') return `**${k.totalPops || 0} pops**${k.popRule ? ` by rule ${k.popRule}` : ''}`;
  return Object.entries(k.popRules).reverse().map(([rule, r]) => `**${r.pops} pops** by rule ${rule} in ${r.frames} frames`).join(' and ');
}

function popRuleNote(k) {
  if (k.popRule !== 'mixed') return [];
  return ['- **Two counts of pops.** From rule 2 on it is the pictures that step out of their own motion: rule 4, since 26 Dec 2026, holds each ' +
    'picture of a flow against the one before it, where 2 and 3 took eight or twenty-four together. Rule 1, of the older builds, counted ' +
    'whatever had changed over some pictures, mostly the motion itself, and gives many times as many. Never add or compare two of them. ' +
    'Each count below says its rule, and “both rules” is a sum of both. Ask for one build (`buildId`) to see one rule alone.'];
}

function isLegacyFenchelNielsenApp(app) {
  const a = String(app || '').trim().toLowerCase();
  return a === 'cut' || a === 'simple';
}

export function buildExportMarkdown(summary, episodes, filters = {}) {
  const k = summary.kpis;
  const exportMl = summaryMachineLoad.get(summary) || k.machineLoad || null;
  const briefTitle = isLegacyFenchelNielsenApp(filters.app)
    ? '# Fenchel–Nielsen Telemetry Perf Brief'
    : '# Orbiflow Telemetry Perf Brief';
  const lines = [
    briefTitle,
    '',
    `- **Window:** \`${summary.window}\`${filters.device ? `, device=\`${filters.device}\`` : ''}${filters.host && filters.host !== 'all' ? `, host=\`${filters.host}\`` : ''}`,
    ...pressureBrief(k, exportMl),
    `- **Operations:** ${k.totalEpisodes} total (${k.skippedEpisodes} skipped / ${k.skippedPct}%, ${k.smoothEpisodes} with zero recorded skips)`,
    `- **Visual observations** · ${popCounts(k)}, ${k.totalAnomalies || 0} anomaly records. Counts can overlap.`,
    ...popRuleNote(k),
    ...(kindCounts(k.popCauses) ? [`- **Retained pop samples**${k.popRule === 'mixed' ? ' (both rules)' : ''} · ${kindCounts(k.popCauses)}`] : []),
    ...(kindCounts(k.anomalyKinds) ? [`- **Retained anomaly samples** · ${kindCounts(k.anomalyKinds)}`] : []),
    `- **Skips / Frames:** ${k.totalSkips} skips across ${k.totalFrames} frames (**${k.skipRatePer1kFrames} skips / 1k frames**)`,
    `- **Worst Delays:** handover ${k.worstHandoverMs} ms · work ${k.worstFrameWorkMs} ms · interval ${k.worstIntervalMs} ms · shown late ${k.worstShownLateMs} ms`,
    `- **Active:** ${k.activeDevices} device(s), ${k.activeSessions} session(s)`,
  ];

  if (summary.byCombo.length) {
    const optCombos = [];
    const loadedOnlyCombos = [];
    for (const c of summary.byCombo) {
      const cml = comboMachineLoad.get(c);
      const isLoadedOnly = cml
        ? cml.loadedEpisodes > 0 && cml.unloadedSkips === 0 && cml.unloadedSlowEpisodes === 0 && !hasComboVisualFault(c)
        : false;
      if (isLoadedOnly) loadedOnlyCombos.push({ c, cml });
      else optCombos.push({ c, cml });
    }
    if (optCombos.length) {
      lines.push(
        '',
        '## Top Hotspots',
        '',
        '| View | Action | Device | Skips | Rate/1k | Max HO | Max Work | Max Int | Repro |',
        '|---|---|---|---:|---:|---:|---:|---:|---|'
      );
      for (const { c, cml } of optCombos.slice(0, 12)) {
        const skipsCell = cml && cml.loadedSkips > 0 && cml.unloadedSkips !== undefined
          ? `${c.skips} (${cml.unloadedSkips} unloaded)`
          : `${c.skips}`;
        lines.push(
          `| \`${c.sig}\` · ${c.print} · ${c.chart} | ${c.primaryAction} | ${c.deviceLabel} | ${skipsCell} | ${c.skipRatePer1kFrames} | ${c.maxHandoverMs} ms | ${c.maxWorkMs} ms | ${c.maxIntervalMs} ms | \`repro-episode.mjs ${c.sampleEpisodeId}\` |`
        );
      }
    }
    if (loadedOnlyCombos.length) {
      lines.push(
        '',
        '## Machine-Loaded Hotspots (Skipped from Optimization)',
        '',
        '| View | Action | Device | Skips | Rate/1k | Load Reasons | Repro |',
        '|---|---|---|---:|---:|---|---|'
      );
      for (const { c, cml } of loadedOnlyCombos.slice(0, 12)) {
        const reasons = Object.keys(cml?.loadReasons || {}).join(', ') || 'machine-loaded';
        lines.push(
          `| \`${c.sig}\` · ${c.print} · ${c.chart} | ${c.primaryAction} | ${c.deviceLabel} | ${c.skips} | ${c.skipRatePer1kFrames} | ${reasons} | \`repro-episode.mjs ${c.sampleEpisodeId}\` |`
        );
      }
    }
  }

  const recent = test => episodes.filter(test).sort((a, b) => b.ts - a.ts || b.id - a.id)
    .slice(0, 10).map(ep => formatAgentEpisode(ep, ''));
  appendObservations(lines, recent(ep => ep.anomalyCount || (ep.blankFrames && isDeltaBlankEpisode(ep))), false);
  appendObservations(lines, recent(ep => ep.pops), true);
  appendVisualMeasurements(lines, episodes);
  appendMotionEvidence(lines, episodes);

  const worstEps = [...episodes]
    .sort((a, b) => b.skips - a.skips || b.maxDelayMs - a.maxDelayMs || b.ts - a.ts)
    .slice(0, 10);
  if (worstEps.length) {
    lines.push('', '## Worst Episodes', '');
    for (const ep of worstEps) {
      const loadTag = epLoadLabel(ep);
      lines.push(
        `- **#${ep.id}** (${new Date(ep.ts).toISOString()}): \`${ep.sig}\` · ${ep.print} · ${ep.chart} · ${ep.deviceLabel}${loadTag ? ` · ${loadTag}` : ''}${ep.gpuEstimatedSkips ? ' · ' + presentationSummary(ep) : ''} — **${ep.skips} skips** / ${ep.frames} frames, maxDelay=${ep.maxDelayMs} ms → \`${reproCliFor(ep.page || pageOf(ep), ep.id)}\``
      );
    }
  }

  return lines.join('\n') + '\n';
}

function formatAgentEpisode(ep, baseUrl) {
  const id = ep.id;
  const ghostFrames = ep.ghostFrames ?? ep.fidelity?.ghostFrames;
  const ghostSamples = ep.ghostSamples ?? ep.fidelity?.ghostSamples;
  const shutter = sanitizeGhostShutter(ep.ghostMovingFrames ?? ep.fidelity?.ghostMovingFrames,
    ep.ghostShutterFrames ?? ep.fidelity?.ghostShutterFrames, ghostSamples);
  const generatorMarks = sanitizeGeneratorMarks(ep.generatorMarks ?? ep.fidelity?.generatorMarks, { ghostFrames, ghostSamples });
  const uhpFold = halfPlaneFold(ep);
  return {
    id,
    ...(ep.producer ? { producer: ep.producer } : {}),
    ts: ep.ts,
    episodeStartTs: ep.episodeStartTs || ep.ts,
    tsIso: new Date(ep.ts).toISOString(),
    durationMs: ep.durationMs,
    host: ep.host,
    app: ep.app,
    buildId: ep.buildId || '',
    metricVersion: ep.metricVersion ?? 1,
    blankFramesMode: ep.blankFramesMode || ((ep.metricVersion ?? 1) >= 2 ? 'window-delta' : 'legacy-unversioned'),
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
      ...(ep.visiblePanes ? { visiblePanes: ep.visiblePanes } : {}),
      ...(ep.surfaceView ? { surfaceView: ep.surfaceView } : {}),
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
      ...(ep.popRule ? { popRule: ep.popRule } : {}),
      popReadbacks: ep.popReadbacks ?? 0,
      ...(ep.fidelity?.droppedComparisons > 0 ? { droppedComparisons: ep.fidelity.droppedComparisons } : {}),
      ...(Number.isInteger(ep.fidelity?.blankProbes) ? { blankProbes: ep.fidelity.blankProbes } : {}),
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
      ...(Number.isInteger(ghostFrames) ? { ghostFrames } : {}),
      ...(Number.isInteger(ghostSamples) ? { ghostSamples } : {}),
      ...(generatorMarks ? { generatorMarks } : {}),
      ...(uhpFold && { uhpFold }),
      ...((ep.ghostLostDetail ?? ep.fidelity?.ghostLostDetail) === true ? { ghostLostDetail: true } : {}),
      ghostGrade: ep.ghostGrade || '',
      ghostStepPx: ep.ghostStepPx ?? 0,
      ghostCopies: ep.ghostCopies ?? 1,
      mprtBlurPx: ep.mprtBlurPx ?? 0,
      scrollVelPx: ep.scrollVelPx ?? 0,
      ...(shutter || { shutterCoveredPct: ep.shutterCoveredPct < 100 ? ep.shutterCoveredPct : null }),
      ...imageCoverage(ep.imageSamples, ep.imageSource),
      ...Object.fromEntries(IMAGE_FIELDS.map(key => [key,
        ep.imageSamples === 0 ? null : ep[key] ?? (key === 'centerBlurRatio' ? 1 : 0)])),
      blankFrames: ep.blankFrames ?? 0,
      viewSwitchMs: ep.viewSwitchMs ?? 0,
      anomalyCount: ep.anomalyCount ?? 0,
      by: ep.by,
      fps: ep.fps,
      hz: ep.hz,
      drawHz: ep.drawHz ?? null,
      pacerDiv: ep.pacerDiv ?? 1,
      slowFrames: ep.slowFrames,
      ...(ep.longDrawGap ? { longDrawGap: true } : {}),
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
      ...(ep.fpsMotion !== undefined ? { fpsMotion: ep.fpsMotion } : {}),
      ...('min1sFps' in ep ? { min1sFps: ep.min1sFps } : {}),
      ...(ep.lostPictures !== undefined ? { lostPictures: ep.lostPictures } : {}),
      ...(ep.skipRuns !== undefined ? { skipRuns: ep.skipRuns } : {}),
      ...(ep.verySlowFrames !== undefined ? { verySlowFrames: ep.verySlowFrames } : {}),
      ...(ep.stallCount !== undefined ? { stallCount: ep.stallCount } : {}),
      ...(ep.maxStallMs !== undefined ? { maxStallMs: ep.maxStallMs } : {}),
      ...(ep.onsetSkips !== undefined ? { onsetSkips: ep.onsetSkips } : {}),
      ...(ep.onsetWorstMs !== undefined ? { onsetWorstMs: ep.onsetWorstMs } : {}),
      ...(ep.webkitBegunLate !== undefined ? { webkitBegunLate: ep.webkitBegunLate } : {}),
      ...(ep.longTasks !== undefined ? { longTasks: ep.longTasks } : {}),
      ...(ep.maxLongTaskMs !== undefined ? { maxLongTaskMs: ep.maxLongTaskMs } : {}),
      ...('inputToHandoffMs' in ep ? { inputToHandoffMs: ep.inputToHandoffMs } : {}),
      ...('inputToShownMs' in ep ? { inputToShownMs: ep.inputToShownMs } : {}),
    },
    ...(ep.stood ? { stood: ep.stood } : {}),
    ...(() => {
      const ml = ep._machineLoad || assessMachineLoad(ep);
      return ml.loaded ? { machineLoaded: true, machineLoadReasons: ml.reasons } : {};
    })(),
    ...(ep.gpuAttributedOnly ? { gpuAttributedOnly: true } : {}),
    ...(ep.gpuEstimatedSkips > 0 ? { gpuEstimatedSkips: ep.gpuEstimatedSkips } : {}),
    primaryAction: ep.primaryAction,
    actions: ep.actions || [],
    causes: ep.causes || {},
    ...(ep.causeCounts ? { causeCounts: ep.causeCounts } : {}),
    ...(ep.lostRefreshes !== undefined ? { lostRefreshes: ep.lostRefreshes } : {}),
    ...('firstInteractionMs' in ep ? { firstInteractionMs: ep.firstInteractionMs } : {}),
    ...(ep.firstDraw ? { firstDraw: ep.firstDraw } : {}),
    ...(ep.cameraResponse ? { cameraResponse: ep.cameraResponse } : {}),
    ...(ep.playSubmitMs != null ? { playSubmitMs: ep.playSubmitMs } : {}),
    slowNotes: (ep.slowNotes || []).slice(0, 6),
    topStages: (ep.topStages || []).slice(0, 8),
    skipEvents: (ep.skipEvents || []).slice(0, 12),
    // A popKind match can be the last retained sample.
    popEvents: Array.isArray(ep.popEvents) ? ep.popEvents.slice(0, MAX_POP_EVENTS) : [],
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
  recentPoppedEpisodes = [],
  recentIssueEpisodes = [],
  recentVisualEpisodes = [],
  recentSlowEpisodes = [],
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
  const isComboIssue = (c) =>
    c.skips > 0 || c.pops > 0 || c.tierChanges > 0 || c.totalAnomalies > 0 || c.anomalyEpisodes > 0 || c.severeGhostEpisodes > 0
    || (c.slowEpisodes || 0) > 0
    || (c.maxIntervalMs || 0) >= 45
    || (c.maxWorkMs || 0) >= 40
    || (c.gpuQueueMsMax || 0) >= 30;

  const hydratedById = new Map();
  const hydratedByCombo = new Map();
  for (const list of [worstEpisodes, recentSkippedEpisodes, recentSlowEpisodes, worstPoppedEpisodes,
    worstGhostEpisodes, recentAnomalyEpisodes, recentPoppedEpisodes, recentIssueEpisodes, recentVisualEpisodes]) {
    for (const ep of list || []) {
      if (!ep) continue;
      if (ep.id !== undefined && ep.id !== null) hydratedById.set(ep.id, ep);
      const ck = epComboKey(ep);
      let arr = hydratedByCombo.get(ck);
      if (!arr) { arr = []; hydratedByCombo.set(ck, arr); }
      if (!arr.includes(ep)) arr.push(ep);
    }
  }

  const classifyCombo = (c) => {
    const ck = c.key || comboKeyOf(c);
    const eps = hydratedByCombo.get(ck) || [];
    const hasVisual = hasComboVisualFault(c) || eps.some((e) => visualPriority(e) > 0);
    const cml = comboMachineLoad.get(c);
    if (cml) {
      const loadedOnly = (cml.loadedEpisodes || 0) > 0 && cml.unloadedSkips === 0 && (cml.unloadedSlowEpisodes || 0) === 0 && !hasVisual;
      const reasons = Object.keys(cml.loadReasons || {});
      return {
        loadedOnly,
        hasLoaded: (cml.loadedEpisodes || 0) > 0,
        reasons,
        optSkips: cml.unloadedSkips,
        optSlow: cml.unloadedSlowEpisodes || 0,
        loadedEpisodes: cml.loadedEpisodes,
        loadedSkips: cml.loadedSkips,
        unloadedSkips: cml.unloadedSkips,
      };
    }
    const sampleEp = c.sampleEpisodeId != null ? hydratedById.get(c.sampleEpisodeId) : null;
    const sampleMl = sampleEp ? assessMachineLoad(sampleEp) : null;
    const loadedEps = eps.filter((e) => assessMachineLoad(e).loaded);
    const unloadedIssueEps = eps.filter((e) => !assessMachineLoad(e).loaded && ((e.skips || 0) > 0 || isSlowOrStalledEpisode(e)));
    const reasonSet = new Set();
    if (sampleMl?.loaded) for (const r of sampleMl.reasons) reasonSet.add(r);
    for (const e of loadedEps) for (const r of assessMachineLoad(e).reasons) reasonSet.add(r);
    const hasLoaded = reasonSet.size > 0;
    const loadedOnly = !hasVisual && hasLoaded && unloadedIssueEps.length === 0 && (sampleMl ? sampleMl.loaded : true);
    return {
      loadedOnly,
      hasLoaded,
      reasons: [...reasonSet],
      optSkips: loadedOnly ? 0 : c.skips,
      optSlow: loadedOnly ? 0 : (c.slowEpisodes || 0),
      loadedEpisodes: null,
      loadedSkips: null,
      unloadedSkips: null,
    };
  };

  const classifiedCombos = (summary.byCombo || []).map((c) => ({ c, ml: classifyCombo(c) }));
  const optCombos = classifiedCombos.filter(({ ml }) => !ml.loadedOnly).sort(
    ({ c: a, ml: ma }, { c: b, ml: mb }) =>
      (isComboIssue(b) ? 1 : 0) - (isComboIssue(a) ? 1 : 0) ||
      mb.optSkips - ma.optSkips ||
      b.pops - a.pops ||
      b.totalAnomalies - a.totalAnomalies ||
      b.severeGhostEpisodes - a.severeGhostEpisodes ||
      b.tierChanges - a.tierChanges ||
      mb.optSlow - ma.optSlow ||
      b.maxDelayMs - a.maxDelayMs ||
      b.lastTs - a.lastTs
  );
  const loadedOnlyCombos = classifiedCombos.filter(({ c, ml }) => ml.loadedOnly && isComboIssue(c)).sort(
    ({ c: a }, { c: b }) =>
      b.skips - a.skips ||
      (b.slowEpisodes || 0) - (a.slowEpisodes || 0) ||
      b.maxDelayMs - a.maxDelayMs ||
      b.lastTs - a.lastTs
  );

  const loadedHydratedIds = new Set();
  let loadedHydratedSkips = 0, loadedCpuCnt = 0, loadedSchedCnt = 0, loadedTimerCnt = 0;
  for (const ep of hydratedById.values()) {
    const ml = assessMachineLoad(ep);
    if (!ml.loaded || loadedHydratedIds.has(ep.id)) continue;
    loadedHydratedIds.add(ep.id);
    loadedHydratedSkips += Number(ep.skips || 0);
    if (ml.reasons.includes('cpu-pressure')) loadedCpuCnt++;
    if (ml.reasons.includes('scheduler-lag')) loadedSchedCnt++;
    if (ml.reasons.includes('timer-lag')) loadedTimerCnt++;
  }
  const sumMl = summaryMachineLoad.get(summary) || k.machineLoad;
  const machineLoadKpi = sumMl
    ? { ...sumMl, loadedHotspotsCount: loadedOnlyCombos.length }
    : {
      loadedEpisodes: Math.max(k.cpuPressure?.confoundedEpisodes || 0, loadedHydratedIds.size),
      loadedSkips: Math.max(k.cpuPressure?.confoundedSkips || 0, loadedHydratedSkips),
      cpuPressureEpisodes: Math.max(k.cpuPressure?.confoundedEpisodes || 0, loadedCpuCnt),
      schedulerLagEpisodes: loadedSchedCnt,
      timerLagEpisodes: loadedTimerCnt,
      loadedHotspotsCount: loadedOnlyCombos.length,
    };

  const formatHotspot = ({ c, ml }, idx) => {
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
      pops: c.pops || 0,
      popRule: c.popRule ?? null,
      poppedEpisodes: c.poppedEpisodes || 0,
      popCauses: c.popCauses || {},
      totalAnomalies: c.totalAnomalies || 0,
      anomalyEpisodes: c.anomalyEpisodes || 0,
      anomalyKinds: c.anomalyKinds || {},
      totalBlankFrames: c.totalBlankFrames || 0,
      slowEpisodes: c.slowEpisodes || 0,
      longDrawGapEpisodes: c.longDrawGapEpisodes || 0,
      webkitBegunLate: c.webkitBegunLate ?? null,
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
      skipBreakdown: c.skipBreakdown || finalizeSkipBreakdown(emptySkipBreakdown()),
      gpuMetrics: {
        gpuMsP95: c.gpuMsP95 ?? null,
        gpuMsMax: c.gpuMsMax ?? null,
        gpuQueueMsMax: c.gpuQueueMsMax || 0,
        gpuInFlightMax: c.gpuInFlightMax || 0,
        fboPassesMax: c.fboPassesMax || 0,
        drawCallsMax: c.drawCallsMax || 0,
      },
      topStages: (c.topStages || []).slice(0, 6),
      slowNotes: (c.slowNotes || []).slice(0, 4),
      ...(ml.loadedOnly ? { machineLoaded: true, machineLoadReasons: ml.reasons } : {}),
      ...(ml.hasLoaded && !ml.loadedOnly ? {
        machineLoad: {
          loadedEpisodes: ml.loadedEpisodes,
          loadedSkips: ml.loadedSkips,
          unloadedSkips: ml.unloadedSkips,
          reasons: ml.reasons,
        },
      } : {}),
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
  };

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
      name: isLegacyFenchelNielsenApp(filters.app)
        ? 'Fenchel-Nielsen Operations & Skip Telemetry'
        : 'Orbiflow Operations & Skip Telemetry',
      description: 'Frame timing, visual detector evidence and gesture traces from real user devices. A visual change can occur with zero recorded skips.',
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
        app: 'all | orbiflow | orbiflow-mini | cut | simple (orbiflow: the page in its own repository; orbiflow-mini: the small one in its folder mini/; cut and simple: the Fenchel–Nielsen pages of animated-groups-fable)',
        sig: 'exact orbifold signature (e.g. 3333, *432, 22infty)',
        print: 'print name (e.g. jets, chain, pebbles, weave, kagome, commas)',
        chart: 'chart name (e.g. disc, uhp, klein, globe, peirce)',
        action: 'action tag (e.g. drag, zoom, play, paint, slide, surface-drag)',
        buildId: 'exact build SHA (e.g. abc1234)',
        metricVersion: 'metric/telemetry schema version filter: all | 1 (legacy) | 2 | >=2 (delta)',
        hz: 'display refresh bucket: 60 | 120 | other | exact integer (e.g. 90, 144)',
        onlySkips: '0 | 1',
        onlyPops: '0 | 1',
        onlyTierChanges: '0 | 1',
        onlyBlurry: '0 | 1',
        onlyGhosting: '0 | 1',
        onlyAnomalies: '0 | 1',
        popKind: 'Exact retained pop kind, e.g. scrolls-copies. Combines with anomalyKind by intersection. Near misses are excluded.',
        anomalyKind: 'Exact recorded kind, e.g. visual-stall. Selects episodes and retains other kinds that occurred alongside it.',
        onlyIssues: '0 | 1',
        sort: 'ts | skips | pops | popscore | tierchanges | ghost | anomalies | delay',
        top: '1..50 max hotspots & worstEpisodes (default 8)',
        recent: '1..50 per recent category (default 8, Markdown shows at most 10 per category)',
      },
      reproCli: 'an Orbiflow episode (app orbiflow), in yaroslavvb/orbiflow: node tools/repro-episode.mjs <episodeId> [--live]; a Fenchel–Nielsen episode (app cut), in yaroslavvb/animated-groups-fable: node standalone/fenchel-nielsen/tools/repro-episode.mjs <episodeId> [--url https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html]',
      metricDefinitions: {
        skips: 'Missed or held frames detected by the sync monitor. A zero cannot rule out camera stalls, display-side losses or changes in the picture.',
        causeRule: 'In an episode’s diagnostics: by which rule skipBreakdown lays the skips to their causes. 2, since January 2027: by what held the late picture’s own frames. The script’s (cpuJs) where the page’s own work held the later of them for half of the time that it was late by, or more; else the card’s where that was behind or waited for; else unknown. An episode without the field is of rule 1, which gave the script (cpuJs) every loss that had a slow frame near it. Never compare the shares of the two. The sums here hold both.',
        missedPictures: 'In an episode’s diagnostics, and in no count of skips: the pictures of a print that goes on by itself that nobody asked for. A print at half its pace has as many of these as pictures, and no skip.',
        pops: 'Discontinuities flagged by pixel, layout or motion checks. The same event can also appear in anomalies. Keep the two counts separate.',
        popRule: 'What pops count. From 2 on: the pictures that step out of their own motion, by three rules that are not to be set side by side (4, since 26 Dec 2026, holds each picture of a flow against the one before it; 2 and 3 took eight or twenty-four together). An episode without the field is of rule 1, until 24 Dec 2026: whatever had changed over some pictures, mostly the motion itself, and uneven camera steps. The two are different units, and rule 1 gives many times as many. Never compare or add them. On a sum, mixed means that it holds both, and null that nothing there counts pops (Orbiflow Mini). worstPoppedEpisodes and sort=pops rank both rules together: ask for one buildId to see one rule alone.',
        popRules: 'Each rule’s own episodes, frames, pops and rate in this selection, with the first and last episode of each. Read these when popRule is mixed.',
        maxPopScore: 'Peak score including near misses. Only the pops counter establishes how many pops were reported. Compare a sample with its own thresh and kind. Layout distances in CSS pixels and pixel differences have different units.',
        tierChanges: 'Count of quality/tier, render-res, dye-res, child-zoom, or DRS transitions recorded during the episode.',
        fidPpt: 'Physical screen pixels per fluid/atlas texel. Grades also account for hysteresis, sampled blur and motion exposure.',
        simPpt: 'Physical screen pixels per coarse velocity/advection texel.',
        ghostMax: 'Modelled scrolling ghosting risk (>=0.40 moderate, >=0.70 severe). It estimates what could be visible.',
        ghostFrames: 'Samples crossing the risk threshold among ghostSamples for this window. Missing counts are unknown. ghostLostDetail flags incomplete evidence.',
        uhpFold: 'Half-plane Jets or Fluid. The CPU estimates how many sites need extra reflections on the left and right. Each side has n sites. The worst frame supplies the counts, step limit and period in CSS pixels. A zero period means a direct fold. Unresolved sites are unknown. Visible gaps are unconfirmed.',
        generatorMarks: 'Motion samples with marks enabled. Drawn and empty count confirmed presence and absence of draw commands. Others are unknown. Sharp and exposed distinguish sharp overlays from marks blurred with the picture. Remaining draws had no shutter. ghostFrames counts risk among the sharp overlays. Commands alone cannot prove what appeared on screen.',
        ghostStepPx: 'Worst CSS-pixel displacement per frame step during scroll.',
        ghostCopies: 'Estimated visible stroboscopic ghost copies across ~55ms persistence window.',
        mprtBlurPx: 'Sample-and-hold MPRT blur width in CSS pixels.',
        macCompositor: `How much of a core macOS’s own compositor had, the mean of an episode, where the helper of tools/frame-truth ran on that Mac. toldEpisodes are the episodes with skips that say it, busyEpisodes those with ${COMPOSITOR_BUSY} or more. busySkips are all skips of these, and busyScreenSkips those that the screen left out though the page had handed the picture over in time. Both remain in totals. loadContext has compositor and compositorMax of one episode.`,
        cpuPressure: 'Observed serious or critical CPU pressure confounds attribution. These skips remain in totals. Unknown includes stale or unsupported pressure. Timer lag and page long tasks are separate signals.',
        machineLoad: 'Episodes with serious/critical CPU pressure, external rAF/scheduler lag (without own heavy JS/GPU), or unexplained timer lag are flagged as machine-loaded and separated from Top Hotspots unless they carry a visual fault.',
        min1sFps: 'Minimum 1-second frame rate observed during active motion.',
        maxStallMs: 'Longest single frame or interaction stall duration in milliseconds.',
        onsetSkips: 'Skips occurring during gesture/motion onset.',
        webkitBegunLate: 'Reported late WebKit frame starts. They can overlap skips and cannot confirm missed presentations.',
        gpuMetricsTimerSupported: 'Support for GPU disjoint timer queries. An explicit zero gpuTimerSamples means there is no timing measurement for this window. Summaries exclude unsampled hints and retain independent queue delays.',
        ghostMovingFrames: 'Samples in this episode with motion of at least 3 CSS pixels per step.',
        ghostShutterFrames: 'Of ghostMovingFrames, those with motion blur active. The count measures presence only. Exposure length and sample density can vary.',
        shutterCoveredPct: '100 × ghostShutterFrames / ghostMovingFrames. Unknown for zero eligible frames or an ambiguous legacy 100%.',
        blurSteps: 'Exposure length in steps on a flagged ghost sample. blurTaps gives effective samples per step, blurPasses the pass count and tentTravel the measured travel in CSS pixels when available. Zero steps, taps and passes indicate no exposure. Missing measurements are unknown.',
        prevTravel: 'Travel in CSS pixels available to soften the shutter from the previous draw. Zero after rest.',
        leakScore: 'Estimated ghost risk left by the exposure shape and sample spacing on this frame.',
        imageSamples: 'Completed spatial reads in this episode since the last view reset. Zero means no sample. Older episodes have no count.',
        imageSource: 'Source of the last completed spatial read, either a canvas grid or GPU statistics.',
        imgSharpness: 'Empirical fine-gradient to macro-edge sharpness ratio measured from rendered pixels.',
        centerBlurRatio: 'Center-to-outer fine-sharpness ratio (<0.52 indicates pixelated center relative to corners).',
        blankFrames: 'Window-scoped sampled blank probes (metricVersion >= 2 / window-delta only in totals; legacy v1 cumulative blank_frames rows are kept untouched and reported separately in legacyBlankFrameRows / legacyBlankFramesRawSum).',
        metricVersion: 'Telemetry counter schema version (1 = legacy unversioned; >= 2 = reset-safe window-scoped deltas, conserved primary cause counts, and nullable first-draw latency).',
        inputToHandoffMs: 'Longest reported input to browser handoff in ms. Older records may cover only the first interaction. firstDraw records the first interaction separately.',
        inputToShownMs: 'Longest reported input to browser presentation in ms. Older records may cover only the first interaction. The two maxima can come from different gestures.',
        cameraResponse: 'First changed Pattern camera submission after an input in an earlier recording. actualMs includes any dispatch delay ms. Never count as new input.',
        playSubmitMs: 'Longest measured wait for a changed camera submission among Play starts in this recording.',
        viewSwitchMs: 'Elapsed ms from view/print switch to first rendered frame (>=150ms flags view-switch-stall).',
        anomalyCount: 'Reported detector records per episode, including warnings. Counts can exceed the retained detail samples.',
        transportTrim: 'A trace or size limit shortened this recording. Counts are preserved. Trace and event details may be incomplete.',
        anomalies: 'Retained samples with kind, severity, time from episode start (tRelMs) and detector measurements when available. Multiple detectors can flag the same moment.',
        popCauses: 'Counts of retained pop samples by kind. One event can produce both a pop and an anomaly. A counter can exceed the retained samples.',
        visiblePanes: 'Panes seen during this episode (pattern, surface, both, mixed, covered or unknown). Older episodes may omit this field.',
        riemannPole: 'Checks for missing detail at infinity on Riemann’s sphere. Two possible gaps or one finite patch of Weave or Kagome lines qualify for Issues. The radius in CSS pixels and the color ranges (0–255) at the pole and surrounding ring come from the same sample.',
        surfaceView: 'Drawing visible in the Surface pane, including the figure during Cut, Zip and Unfold. An absent field leaves the drawing unknown.',
        anomalyKinds: 'Counts by kind from retained anomaly records alone. Missing measurements do not establish that a check ran and passed.',
        anomalyEpisodes: 'Episodes with a reported anomaly or a window-scoped blank probe. A single blank probe does not establish a blank-screen event.',
        'visual-stall': 'The Play camera stopped moving while frame callbacks continued. heldFrames and durationMs measure that hold.',
        'viewport-clip': 'A canvas or pane edge is displaced by offsetPx CSS pixels. Positive topPx, bottomPx, leftPx or rightPx indicate overflow and negative values indicate gaps. One shifted pane can affect several edges.',
        'local-figure-pop': 'A projected layout lost or gained an interior figure between draws. px records its measured extent.',
        'clocks-copies': 'Consecutive walks disagree on which visible Clocks copies are present. copies counts unmatched figures, gained and lost separate directions, and px gives the largest radius in CSS pixels. Unaligned comparisons are excluded.',
        'scrolls-copies': 'Consecutive walks disagree on which visible Scrolls copies are present. copies counts unmatched figures, gained and lost separate directions, and px gives the largest radius in CSS pixels. Unaligned comparisons are excluded.',
        'feature-label-jump': 'A Cut label moved farther than a nearby eligible continuation. px records displacement in CSS pixels.',
        'surface-faceting': 'Projected handle silhouette error in CSS pixels (handleErrorPx) at the recorded subdivision count (handleSegments).',
        'surface-alias-risk': 'Repeated teeth sampled along a moving outline. aliasTeeth, aliasPeriodPx and aliasContrast indicate aliasing risk only. They cannot establish what a viewer saw.',
        'tc-tab-jump': 'A Time + Color tab switch shifted the dialog vertically by more than 1 CSS px. offsetPx is signed. diagnostics.tcTabs reports switches checked, jumps and maximum absolute shift even if the event was trimmed. No skip or pop is inferred.',
        'cut-band-jagged': 'Projected overlap error on a settled cut highlight. bandsJagged counts affected bands among bandsChecked.',
        'disc-rim-gap': 'Ink receded near the disc edge. Compare gapPx during motion with restGapPx in CSS pixels over the sampled arc.',
        'pan-drift': 'Measured projection error after the requested camera step. driftPx gives magnitude, dxPx and dyPx give signed CSS-pixel components.',
        cadence: 'drag-cadence-jerk, wheel-cadence-jerk, motion-cadence-jerk and zoom-cadence-jerk flag uneven motion samples. They do not count missed display refreshes.',
        panDrift: 'Camera projection error of the gesture anchor after filtering, in CSS pixels. Samples include measured wheel and drag steps. Excluded steps are counted separately from frame skips.',
        releaseTurn: 'Largest projected direction change at the center or near the rim from the last drag step into coasting, or from wheel input into its tail. Distances in CSS pixels. A wheel tail cannot establish when fingers lifted.',
        ringWrap: 'Ring join at six o’clock. The Time + Color assignment closes when the copy count is a multiple of the period. Two or more frames with a measured color jump before bloom qualify for Issues. Geometry alone cannot confirm a visible seam.',
        unfoldSeams: 'Worst sampled Unfold frame. Phase 1 opens the sheet, 2 shows the flat domain, 3 tiles it. Divide at by ten for percent progress. Missing or faint lines qualify for Issues. Weak contrast alone is inconclusive.',
        jetMotion: 'In diagnostics, simulated seconds per observed second are simMs / clockMs. The zoom solver has its own clock. Fixed-camera dye speed in CSS pixels per second is 1000 × travelPx / observedMs across matched pairs only. Missing coverage gives no rate.',
        'jetMotion.travelPct': 'Sum of matched dye distances as percentages of each pane’s short CSS edge. Multiply by 1000 / observedMs for percent per second. minShortPx and maxShortPx bound the measured sizes. dyeReads counts callbacks returned by capture out of dyeRequests. Missing fields on older builds stay unknown.',
        'jetMotion.picturePairs': 'Adjacent rendered scenes sampled before bloom. Changes/s = 1000 × (picturePairs − pictureHeld) / pictureMs. Held means exact RGB matches. pictureMaxRun counts consecutive held intervals. pictureUnclear counts comparisons excluded for insufficient detail. Use pictureFixedPairs, pictureFixedHeld and pictureFixedMs for the fixed-camera subset. Missing or zero pairs leave the rate unmeasured. Display FPS and freezes require separate evidence.',
        'jetMotion.pictureDeltaRuns': 'Fixed-camera runs with eight changing pairs and longest interval ≤1.25× shortest. pictureDeltaMedian and pictureDeltaPeak summarize mean absolute 8-bit RGB change per draw in the run with the largest peak minus median.',
        'jetMotion.fringe': 'The 16×16 tiles inspected before bloom (patches), tiles with repeated bright detail (ridges), and maximum luminance contrast (peak, out of 255). Missing coverage is unknown.',
        'jetMotion.bands': 'Wide contours before bloom. Of the profiles sampled, matched counts those showing repeated contours. longestSpanPx measures alignment across adjacent profiles in scene pixels (0–24). The flow itself can form these contours. Missing coverage is unknown.',
        'sampled-scene-fringe': 'At least two tiles showed repeated bright detail with contrast of at least 8/255. Visibility and cause are unknown.',
        'jetMotion.ground': 'Dark Glow Jets disc before bloom. Raised bursts have bright ink and a 15th percentile luma of at least 22/255 in at least eight of nine frames. Moving counts bursts with camera or wheel motion. Peak is the highest 15th percentile.',
        'sampled-scene-raised-ground': 'At least two bursts show a lighter background. This can indicate low contrast or intentional dye.',
        'sampled-scene-pulse': 'A qualifying run peaked at ≥1 RGB level and ≥4× its median. One low-severity signal per episode. Visibility and cause are unknown.',
        'sampled-scene-repeat': 'At least four of eight sampled intervals held identical RGB values, with at least one change. This can occur even with regular frame timing.',
        gpuEstimatedSkips: 'Skips attributed to GPU work in both counts when there are no browser presentation times. This is part of the total. The viewer may see fewer skips.',
        gpuAttributedOnly: 'Every counted skip was attributed to GPU work. Absence of this flag alone says nothing about visibility.',
        by: 'Measurement mode: "shown" (Android Element Timing / SurfaceFlinger), "handover" (desktop draw-ahead handover timing), or "clock" (frame-clock interval).',
        handoverMaxMs: 'Worst ms elapsed from rAF timestamp until post-commit handover on draw-ahead desktops (> ~5.3 ms at 60 Hz misses vsync).',
        frameWorkMaxMs: 'Worst main-thread JS+WebGL frame work duration in ms.',
        intervalWorstMs: 'Longest interval between draws in ms. Presentation timing is measured separately.',
        longDrawGap: 'Positive verySlowFrames in an active window. When that count is absent, a slow frame and an interval longer than two target draw periods qualify. Older stored draw rates can default to 60 Hz. This observation does not establish a missed presentation.',
        'draw-gap': 'Longest interval above twice the target draw period. score and thresh are milliseconds. A retained sample identifies the drawing surface.',
        maxShownLateMs: 'Worst browser-reported compositor lateness on mobile (ms beyond vsync due time).',
        topStages: 'Top slow perf.js stage durations (ms) recorded during the episode.',
        trace: 'Gesture steps relative to episode start. Coordinates are normalized [0..1]. Exclude pointer-motion from replay. It records partial movement, with optional times in ms from the first move to dispatch (ms) and camera submission (actualMs).',
        'trace.touchPair': 'Two overlapping touch drags with slots 0 and 1 form one pattern gesture. A matching zoom-pinch summarizes the same gesture. Read the full episode before replay, as an agent preview can end mid-pair.',
        'trace.touchPath': 'Ordered [milliseconds since contact, normalized x, normalized y] samples from press to release or cancellation (cancelled=true). Missing paths or contacts mean the gesture cannot be replayed faithfully.',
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
      metricVersion: filters.metricVersion || null,
      hz: filters.hz || null,
      onlySkips: !!filters.onlySkips,
      onlyPops: !!filters.onlyPops,
      onlyTierChanges: !!filters.onlyTierChanges,
      onlyBlurry: !!filters.onlyBlurry,
      onlyGhosting: !!filters.onlyGhosting,
      onlyAnomalies: !!filters.onlyAnomalies,
      anomalyKind: filters.anomalyKind || '',
      popKind: filters.popKind || '',
      onlyIssues: !!filters.onlyIssues,
      top: topN,
      recent: recentN,
    },
    ...(summary.filtering ? { filtering: summary.filtering } : {}),
    kpis: {
      interaction: k.interaction,
      cpuPressure: k.cpuPressure,
      macCompositor: k.macCompositor,
      machineLoad: machineLoadKpi,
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
      slowEpisodes: k.slowEpisodes || 0,
      longDrawGapEpisodes: k.longDrawGapEpisodes || 0,
      webkitBegunLate: k.webkitBegunLate ?? null,
      directAnomalyEpisodes: k.directAnomalyEpisodes || 0,
      ambiguousBlankAnomalyEpisodes: k.ambiguousBlankAnomalyEpisodes || 0,
      skippedPct: k.skippedPct || 0,
      totalSkips: k.totalSkips || 0,
      totalPops: k.totalPops || 0,
      popRule: k.popRule ?? null,
      popRules: k.popRules || {},
      totalTierChanges: k.totalTierChanges || 0,
      totalAnomalies: k.totalAnomalies || 0,
      totalBlankFrames: k.totalBlankFrames || 0,
      legacyBlankFrameRows: k.legacyBlankFrameRows || 0,
      legacyBlankFramesRawSum: k.legacyBlankFramesRawSum || 0,
      legacyBlankFramesMax: k.legacyBlankFramesMax || 0,
      ambiguousAppEpisodes: k.ambiguousAppEpisodes || 0,
      metricVersions: k.metricVersions || {},
      maxPopScore: k.maxPopScore || 0,
      maxGhostScore: k.maxGhostScore || 0,
      maxGhostStepPx: k.maxGhostStepPx || 0,
      worstPpt: k.worstPpt ?? null,
      worstCenterBlurRatio: k.worstCenterBlurRatio ?? null,
      anomalyKinds: k.anomalyKinds || {},
      popCauses: k.popCauses || {},
      skipBreakdown: k.skipBreakdown || summary.skipBreakdown || finalizeSkipBreakdown(emptySkipBreakdown()),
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
    hotspots: optCombos.slice(0, topN).map(formatHotspot),
    ...(loadedOnlyCombos.length ? { loadedHotspots: loadedOnlyCombos.slice(0, topN).map(formatHotspot) } : {}),
    skipBreakdown: summary.skipBreakdown || k.skipBreakdown || finalizeSkipBreakdown(emptySkipBreakdown()),
    gpuHotspots: (summary.gpuHotspots || []).slice(0, topN),
    byBuildId: summary.byBuildId || [],
    worstEpisodes: worstEpisodes.slice(0, topN).map(fmtEp),
    recentSkippedEpisodes: recentSkippedEpisodes.slice(0, recentN).map(fmtEp),
    worstPoppedEpisodes: worstPoppedEpisodes.slice(0, topN).map(fmtEp),
    worstGhostEpisodes: worstGhostEpisodes.slice(0, topN).map(fmtEp),
    recentAnomalyEpisodes: recentAnomalyEpisodes.slice(0, recentN).map(fmtEp),
    recentPoppedEpisodes: recentPoppedEpisodes.slice(0, recentN).map(fmtEp),
    recentIssueEpisodes: recentIssueEpisodes.slice(0, recentN).map(fmtEp),
    recentVisualEpisodes: recentVisualEpisodes.slice(0, recentN).map(fmtEp),
    recentSlowEpisodes: recentSlowEpisodes.slice(0, recentN).map(fmtEp),
    ...(swipesReport ? { swipesSummary: swipesReport } : {}),
    ...(swipeCorpus ? { swipeCorpus } : {}),
  };
}

const kindCounts = kinds => Object.entries(kinds || {})
  .map(([kind, count]) => `${detectorTag(kind) || 'other'}:${count}`).join(', ');

function observationBrief(an) {
  const kind = detectorTag(an.kind) || 'other';
  const parts = [Number.isFinite(an.tRelMs) ? `+${an.tRelMs}ms` : '', kind, detectorTag(an.severity)];
  parts.push(observationDetails(an));
  return parts.filter(Boolean).join(' ');
}

// A single report may appear in several lists. Never infer a Jets fault
// from its frame cadence or silently substitute the duration of the visit.
function appendMotionEvidence(lines, episodes) {
  function append(title, read, summary) {
    const unique = new Map();
    for (const ep of episodes) if (read(ep)) unique.set(ep.id, ep);
    if (!unique.size) return;
    lines.push('', '## ' + title, '');
    for (const ep of [...unique.values()].sort((a, b) => b.ts - a.ts).slice(0, 10)) {
      const view = ep.view || ep;
      lines.push(`- **#${ep.id}** · ${view.sig} · ${view.chart} · ${summary(read(ep))}`);
    }
  }
  append('Jets motion', ep => ep.diagnostics?.jetMotion || ep.jetMotion, jetMotionSummary);
  append('Release direction', releaseTurnOf, describeReleaseTurn);
  append('Ring join', ringWrapOf, describeRingWrap);
  append('Unfold seams', unfoldSeamsOf, describeUnfoldSeams);
  append('Riemann pole', riemannPoleOf, describeRiemannPole);
  append('Earlier input', ep => ep.cameraResponse ? ep : null, ep => describeCameraResponse(ep.cameraResponse, ep));
  append('Play start', ep => ep.playSubmitMs != null ? ep : null, ep => 'Longest wait for camera submission · ' + ep.playSubmitMs + ' ms');
  append('Input timing', ep => {
    const m = ep.metrics || ep;
    return [m, ep.firstDraw].some(t => Number.isFinite(t?.inputToHandoffMs) || Number.isFinite(t?.inputToShownMs)) ? ep : null;
  }, ep => {
    const episode = inputTimingSummary(ep.metrics || ep);
    const first = ep.firstDraw && inputTimingSummary(ep.firstDraw);
    return [episode && 'episode ' + episode, first && 'first interaction ' + first].filter(Boolean).join(' · ');
  });
  append('Generator marks', ep => ep.metrics?.generatorMarks ?? ep.generatorMarks ?? ep.fidelity?.generatorMarks, generatorMarkSummary);
  append('Shutter coverage', ep => {
    const m = ep.metrics || ep;
    return m.ghostMovingFrames > 0 ? m : null;
  }, shutterSummary);
}

// The same quiet subset as the SQL brief, also used by Markdown exports.
// One episode may have several measurements. They are not extra events.
function visualPriority(ep) {
  const m = ep.metrics ?? ep;
  const d = ep.diagnostics ?? ep;
  if (foldRisk(ep) || releaseRisk(ep) || ringWrapJump(ringWrapOf(ep))) return 2;
  if (unfoldSeamGap(unfoldSeamsOf(ep)) || riemannPoleGap(riemannPoleOf(ep))) return 2;
  if (readTcTabs(d.tcTabs)?.jumps > 0 || readFringe(d.jetMotion?.fringe)?.ridges >= FRINGE_PATCH_LIMIT) return 2;
  if (readGround(d.jetMotion?.ground)?.raised >= GROUND_LIMIT) return 2;
  if (readCutBands(d.cutBands)?.jagged > 0 || surfaceAliasCounts(d).surfaceAliasRisks > 0) return 2;
  if (m.frames > 0 && sanitizeGeneratorMarks(m.generatorMarks ?? m.fidelity?.generatorMarks, m)?.empty > 0) return 2;
  return m.ghostMax >= 0.4 || [m.fidGrade, m.fidWorstGrade].some(g => g === 'soft' || g === 'blurry') ? 1 : 0;
}

function patternVisible(ep) {
  if (!((ep.metrics ?? ep).frames > 0)) return false;
  const v = ep.view ?? ep;
  return v.visiblePanes === undefined ? !v.mode || v.mode === 'pattern' : ['pattern', 'both'].includes(v.visiblePanes);
}

function foldRisk(ep) {
  const fold = halfPlaneFold(ep);
  return fold && fold.left + fold.right > 0 && patternVisible(ep);
}

function releaseRisk(ep) {
  return releaseTurnOf(ep)?.flagged > 0 && patternVisible(ep);
}

function appendVisualMeasurements(lines, episodes = []) {
  const rows = [];
  for (const ep of episodes) {
    const m = ep.metrics ?? ep;
    if (m.skips || m.pops || m.anomalyCount || (m.blankFrames && isDeltaBlankEpisode(ep))) continue;
    const priority = visualPriority(ep);
    if (priority) rows.push({ priority, ep });
  }
  if (!rows.length) return;
  rows.sort((a, b) => b.priority - a.priority || b.ep.ts - a.ep.ts || b.ep.id - a.ep.id);
  lines.push('', '## Visual measurements', '',
    'These episodes had no skips, pops or anomaly records. Measurements indicate possible faults. Check the replay.', '');
  for (const { ep } of rows.slice(0, 10)) {
    const { metrics: m, diagnostics: d, view, repro } = ep.metrics ? ep : formatAgentEpisode(ep, '');
    const parts = [];
    if (view.visiblePanes) parts.push(`panes=${view.visiblePanes}`);
    if (foldRisk(ep)) parts.push(describeUhpFold(m.uhpFold));
    if (releaseRisk(ep)) parts.push('release direction change · ' + d.releaseTurn.angleDeg + '°');
    const wrap = ringWrapOf(ep);
    if (ringWrapJump(wrap)) parts.push(describeRingWrap(wrap));
    const seams = unfoldSeamsOf(ep);
    if (unfoldSeamGap(seams)) parts.push(describeUnfoldSeams(seams));
    const pole = riemannPoleOf(ep);
    if (riemannPoleGap(pole)) parts.push(describeRiemannPole(pole));
    const bands = readCutBands(d.cutBands);
    if (bands?.jagged) parts.push(describeCutBands(bands));
    if (readTcTabs(d.tcTabs)?.jumps) parts.push(describeTcTabs(d.tcTabs));
    const fringe = readFringe(d.jetMotion?.fringe);
    if (fringe?.ridges >= FRINGE_PATCH_LIMIT) parts.push(describeFringe(fringe));
    const ground = readGround(d.jetMotion?.ground);
    if (ground?.raised >= GROUND_LIMIT) parts.push(describeGround(ground));
    if (m.frames > 0 && m.generatorMarks?.empty > 0) {
      parts.push(`${m.generatorMarks.empty} of ${m.generatorMarks.samples} motion samples without generator draw commands`);
    }
    if (surfaceAliasCounts(d).surfaceAliasRisks) parts.push('upper outline · ' + describeAliasCrops(d));
    const grade = worstGrade(m);
    if (grade === 'blurry' || grade === 'soft') parts.push('sharpness · ' + grade);
    if (m.ghostMax >= 0.4) parts.push('ghosting risk · ' + m.ghostMax);
    if (cpuPressureCode(d.loadContext) === 2) parts.push('high CPU pressure');
    const label = [view.sig, view.print, view.chart].map(s => '`' + String(s || '-').replace(/[`\r\n]/g, ' ') + '`').join(' · ');
    lines.push(`- **#${ep.id}** · ${label} · ${parts.join(' · ')} → \`${repro.cli}\``);
  }
}

// Separate caps keep a quiet visual fault visible in a busy window.
// Only include the measured samples, never suppressed near misses.
function appendObservations(lines, episodes, pops) {
  if (!episodes?.length) return;
  lines.push('', pops ? '## Recent Pop Episodes' : '## Recent Anomaly Episodes', '',
    pops ? 'Samples can overlap anomaly records. Zero recorded skips does not rule out a visible jump.'
      : 'Each time is relative to episode start. A pop and an anomaly can describe the same event. Ghosting and surface-alias-risk indicate possible artifacts. A lone blank probe cannot confirm a blank screen.', '');
  for (const ep of episodes.slice(0, 10)) {
    const m = ep.metrics;
    const observations = (pops ? ep.popEvents : ep.anomalies).filter(ev => ev?.kind);
    const details = [`${m.skips} skip${m.skips === 1 ? '' : 's'}/${m.frames}f`,
      `${m.pops} pop${m.pops === 1 ? '' : 's'}${m.pops ? ` (${popRuleWords(m.popRule ?? 1)})` : ''}`, `${m.anomalyCount} anomaly record${m.anomalyCount === 1 ? '' : 's'}`];
    if (ep.view.surfaceView) details.push(`drawing=${ep.view.surfaceView}`);
    if (ep.view.visiblePanes) details.push(`panes=${ep.view.visiblePanes}`);
    const d = ep.diagnostics;
    if (d?.copyChecks != null) details.push(`${d.copyChecks} copy comparisons (${d.unalignedChecks} unaligned)`);
    if (d?.copyChecks > 0) details.push(`aligned comparisons with a visible copy · ${d.visibleCopyChecks ?? 'unknown'}`);
    if (d?.layoutChecks != null) details.push(`${d.layoutChecks} layout pairs, ${d.figureChecks} figure checks`);
    if (d?.skipMeter) details.push(describeSkipMeter(d.skipMeter));
    const bands = readCutBands(d?.cutBands);
    if (bands?.jagged) details.push(describeCutBands(bands));
    if (d?.tcTabs) details.push(describeTcTabs(d.tcTabs));
    if (d?.surfaceAliasQueued != null) {
      details.push(`upper outline · ${describeAliasCrops(d)}`);
    }
    if (d?.patternViewportFits != null || d?.surfaceViewportFits != null) {
      details.push(`confirmed viewport fits · Pattern ${d.patternViewportFits ?? '?'} · Surface ${d.surfaceViewportFits ?? '?'}`);
    }
    if (observations.length < (pops ? m.pops : m.anomalyCount)) details.push(`${observations.length} samples retained`);
    if (ep.diagnostics?.transportTrim) details.push('partial recording');
    if (m.blankFrames > 0 && isDeltaBlankEpisode(ep)) details.push(`blankFrames=${m.blankFrames}`);
    if (m.blankProbes != null) details.push(`${m.blankProbes} blank probes`);
    if (m.droppedComparisons) details.push(`${m.droppedComparisons} comparisons dropped`);
    if (cpuPressureCode(ep.diagnostics?.loadContext) === 2) details.push('high CPU pressure');
    lines.push(`- **#${ep.id}** (${ep.tsIso}) · \`${ep.view.sig}\` · ${ep.view.print} · ${ep.view.chart} · ${ep.primaryAction || '-'} · ${ep.device.label} · ${details.join(', ')} → \`${ep.repro.cli}\``);
    for (const ev of observations) lines.push(`  - \`${observationBrief(ev)}\``);
  }
}

/** Render a token-efficient Markdown brief from a `buildAgentReport()` object. */
export function buildAgentMarkdown(report) {
  const k = report.kpis || {};
  const f = report.filters || {};
  const near = k.interaction;
  const anomKindStr = kindCounts(k.anomalyKinds);
  const reportTitle = isLegacyFenchelNielsenApp(f.app)
    ? '# Fenchel–Nielsen Agent Performance Report'
    : '# Orbiflow Agent Performance Report';
  const lines = [
    reportTitle,
    '',
    `- **Machine JSON:** ${report.service.endpoints.agentJson}`,
    `- **Dashboard:** ${report.service.dashboardUrl}`,
    `- **Generated:** \`${report.generatedAt}\` | **Window:** \`${f.window || '7d'}\`${f.app && f.app !== 'all' ? ` | **app:** \`${f.app}\`` : ''}${f.host && f.host !== 'all' ? ` | **host:** \`${f.host}\`` : ''}${f.buildId ? ` | **buildId:** \`${f.buildId}\`` : ''}${f.metricVersion ? ` | **metricVersion:** \`${f.metricVersion}\`` : ''}${f.hz ? ` | **hz:** \`${f.hz}\`` : ''}${f.deviceMatch ? ` | **deviceMatch:** \`${f.deviceMatch}\`` : ''}${f.device ? ` | **device:** \`${f.device}\`` : ''}${f.sig ? ` | **sig:** \`${f.sig}\`` : ''}${f.print ? ` | **print:** \`${f.print}\`` : ''}`,
    ...(f.popKind ? [`- **popKind** \`${detectorTag(f.popKind) || 'other'}\` · Episodes with this retained pop include their other measurements.`] : []),
    ...(f.anomalyKind ? [`- **anomalyKind** \`${detectorTag(f.anomalyKind) || 'other'}\` · Matching episodes include their other detector records.`] : []),
    ...(near ? [`- **During use** (input in this selection or under ${near.windowMs / 1000} s after it in the same session) · ${near.skips} skips / ${near.frames} frames (${near.skipRatePer1kFrames ?? '—'} skips/1k) · ${near.blurryEpisodes} blurry and ${near.softEpisodes} soft out of ${near.gradedEpisodes} graded episodes`] : []),
    ...pressureBrief(k, k.machineLoad),
    `- **Totals:** ${k.totalEpisodes} ops (${k.skippedEpisodes} skipped / ${k.skippedPct}%, ${k.smoothEpisodes} with zero recorded skips${k.slowEpisodes > 0 ? `, ${k.slowEpisodes} slow/stalled` : ''}; ${k.hz60Episodes || 0}@60Hz / ${k.hz120Episodes || 0}@120Hz${k.hzOtherEpisodes ? ` / ${k.hzOtherEpisodes}@other` : ''}), **${k.totalSkips} skips** / ${k.totalFrames} frames (**${k.skipRatePer1kFrames} skips/1k**)`,
    ...(report.skipBreakdown ? [`- **Skip Breakdown:** ${Object.entries(report.skipBreakdown).filter(([, v]) => v > 0).map(([bk, bv]) => `${bk}=${bv}`).join(', ') || 'none'}`] : []),
    `- **Pops & Quality:** ${popCounts(k)} (${k.poppedEpisodes || 0} ops, maxScore=${k.maxPopScore || 0}), ${k.totalTierChanges || 0} tier shifts (${k.tierChangedEpisodes || 0} ops), ${k.softEpisodes || 0} soft / ${k.blurryEpisodes || 0} blurry ops`,
    ...popRuleNote(k),
    ...(kindCounts(k.popCauses) ? [`- **Retained pop samples**${k.popRule === 'mixed' ? ' (both rules)' : ''} · ${kindCounts(k.popCauses)}`] : []),
    `- **Ghosting & Anomalies** · Modelled ghosting risk maxGhost=${k.maxGhostScore || 0} (step=${k.maxGhostStepPx || 0}px, ${k.ghostedEpisodes || 0} at risk / ${k.severeGhostEpisodes || 0} severe ops), **${k.totalAnomalies || 0} anomaly records** (${k.anomalyEpisodes || 0} episodes with records or window-scoped blank probes, ${k.totalBlankFrames || 0} delta blank probes${anomKindStr ? ` · retained counts ${anomKindStr}` : ''})${(k.legacyBlankFrameRows > 0 || k.ambiguousBlankAnomalyEpisodes > 0) ? ` · _legacy v1 blank_frames: ${k.legacyBlankFrameRows || 0} ops (raw sum ${k.legacyBlankFramesRawSum || 0}, ${k.ambiguousBlankAnomalyEpisodes || 0} blank-only ambiguous; excluded from delta totals)_` : ''}`,
    `- **Worst Delays:** handover ${k.worstHandoverMs} ms · work ${k.worstFrameWorkMs} ms · interval ${k.worstIntervalMs} ms · shownLate ${k.worstShownLateMs} ms`,
  ];

  if (k.webkitBegunLate > 0) {
    lines.push(`- **Late WebKit starts** · ${k.webkitBegunLate} reported. These can overlap skips. A late start alone cannot confirm a missed presentation.`);
  }
  if (report.devices?.length) {
    lines.push('', '## Devices', '', '| Device | Class | Ops | Skips | Rate/1k | Worst Delay |', '|---|---|---:|---:|---:|---:|');
    for (const d of report.devices) {
      lines.push(`| ${d.label} | ${d.deviceClass} | ${d.episodes} (${d.skippedEpisodes} skipped) | ${d.skips} | ${d.skipRatePer1kFrames} | ${d.worstDelayMs} ms |`);
    }
  }

  if (report.hotspots?.length) {
    lines.push('', '## Top Hotspots', '', '| # | View | Action | Device | Skips | Rate/1k | Pops | Anomaly records · retained by kind | Blank probes | Max HO / Work / Int / Late | Stages | Repro |', '|---:|---|---|---|---:|---:|---:|---|---:|---|---|---|');
    for (const h of report.hotspots) {
      const stages = (h.topStages || []).slice(0, 3).map((s) => `${s.name}:${s.maxMs ?? s.ms}ms`).join(', ') || '-';
      const d = h.delaysMs || {};
      const reproCmd = h.repro ? `\`${h.repro.cli}\`` : '-';
      const retained = kindCounts(h.anomalyKinds), pops = kindCounts(h.popCauses);
      const skipsCell = h.machineLoad && h.machineLoad.unloadedSkips != null && h.machineLoad.loadedSkips > 0
        ? `${h.skips} (${h.machineLoad.unloadedSkips} unloaded)`
        : `${h.skips}`;
      const devCell = h.machineLoad?.reasons?.length
        ? `${h.deviceLabel} [${h.machineLoad.reasons.join(',')}]`
        : h.deviceLabel;
      lines.push(`| ${h.rank} | \`${h.sig}\` · ${h.print} · ${h.chart} | ${h.primaryAction || '-'} | ${devCell} | ${skipsCell} | ${h.skipRatePer1kFrames} | ${h.pops}${h.pops && k.popRule === 'mixed' ? ` (${popRuleWords(h.popRule)})` : ''}${pops ? ' · ' + pops : ''} | ${h.totalAnomalies}${retained ? ' · ' + retained : ''} | ${h.totalBlankFrames} | ${d.handoverMax}/${d.frameWorkMax}/${d.intervalWorst}/${d.shownLateMax} ms | ${stages} | ${reproCmd} |`);
    }
  }

  if (report.loadedHotspots?.length) {
    lines.push('', '## Machine-Loaded Hotspots (Skipped from Optimization)', '', '| # | View | Action | Device | Skips | Rate/1k | Load Reasons | Max HO / Work / Int / Late | Repro |', '|---:|---|---|---|---:|---:|---|---|---|');
    for (const h of report.loadedHotspots) {
      const d = h.delaysMs || {};
      const reproCmd = h.repro ? `\`${h.repro.cli}\`` : '-';
      const reasons = (h.machineLoadReasons || []).join(', ') || 'machine-loaded';
      lines.push(`| ${h.rank} | \`${h.sig}\` · ${h.print} · ${h.chart} | ${h.primaryAction || '-'} | ${h.deviceLabel} | ${h.skips} | ${h.skipRatePer1kFrames} | ${reasons} | ${d.handoverMax}/${d.frameWorkMax}/${d.intervalWorst}/${d.shownLateMax} ms | ${reproCmd} |`);
    }
  }

  if (report.byBuildId?.length) {
    lines.push('', '## By Build SHA', '', '| Build | Ops | Skips | Rate/1k | Pops | Pop/1k | Pops counted by | GPU p95 | Max Delay |', '|---|---:|---:|---:|---:|---:|---|---:|---:|');
    for (const b of report.byBuildId) {
      lines.push(`| \`${b.buildId}\` | ${b.episodes} | ${b.skips} | ${b.skipRatePer1kFrames} | ${b.pops} | ${b.popRatePer1kFrames} | ${popRuleWords(b.popRule)} | ${b.gpuMsP95Max != null ? `${b.gpuMsP95Max} ms` : '-'} | ${b.maxDelayMs} ms |`);
    }
  }

  if (report.gpuHotspots?.length) {
    lines.push('', '## Top GPU Hotspots', '', '| View | Device | GPU p95 / Max (Queue) | FBO Passes | Draws | Compiles / Allocs |', '|---|---|---:|---:|---:|---|');
    for (const gh of report.gpuHotspots.slice(0, 10)) {
      const qStr = gh.gpuQueueMsMax > 0 ? ` (q=${gh.gpuQueueMsMax}ms/${gh.gpuInFlightMax || 0}f)` : '';
      const durations = gh.gpuMsP95 == null && gh.gpuMsMax == null ? 'Unmeasured'
        : `${gh.gpuMsP95 ?? '—'} / ${gh.gpuMsMax ?? '—'} ms`;
      lines.push(`| \`${gh.sig}\` · ${gh.print} · ${gh.chart} | ${gh.deviceLabel} | ${durations}${qStr} | ${gh.fboPassesMax} | ${gh.drawCallsMax} | ${gh.compiles} / ${gh.fboAllocs} |`);
    }
  }

  appendObservations(lines, report.recentAnomalyEpisodes, false);
  appendObservations(lines, report.recentPoppedEpisodes, true);
  appendVisualMeasurements(lines, report.recentVisualEpisodes);
  appendMotionEvidence(lines, [report.recentAnomalyEpisodes, report.recentPoppedEpisodes,
    report.recentSkippedEpisodes, report.recentSlowEpisodes, report.recentIssueEpisodes, report.recentVisualEpisodes,
    report.worstEpisodes, report.worstPoppedEpisodes, report.worstGhostEpisodes].flat().filter(Boolean));

  if (report.recentSkippedEpisodes?.length) {
    lines.push('', '## Recent Skipped Episodes', '');
    for (const ep of report.recentSkippedEpisodes.slice(0, 10)) {
      const m = ep.metrics;
      const stages = (ep.topStages || []).slice(0, 3).map((s) => `${s.name}:${s.ms}ms`).join(', ');
      const epUi = ep.diagnostics?.ui;
      const loadLabel = epLoadLabel(ep);
      const uiFlags = [
        epUi && epUi.focused === false ? 'unfocused' : '',
        epUi && epUi.hidden ? 'hidden' : '',
        epUi && epUi.idleSleep ? 'idle-sleep' : '',
        loadLabel,
      ].filter(Boolean);
      const qMs = Number(ep.gpuMetrics?.gpuQueueMsMax || 0);
      const timing = presentationSummary(ep);
      lines.push(`- **#${ep.id}** (${ep.tsIso}): \`${ep.view.sig}\` · ${ep.view.print} · ${ep.view.chart} · ${ep.device.label} — **${m.skips} skips**/${m.frames}f, fps=${m.fps}/${m.drawHz ?? '?'}@${m.hz}Hz (d${m.pacerDiv ?? 1}), maxDelay=${m.maxDelayMs}ms${timing ? `, ${timing}` : ''}${qMs > 0 ? `, q=${qMs}ms` : ''}${uiFlags.length ? ` [${uiFlags.join(',')}]` : ''}${stages ? ` [${stages}]` : ''} → \`${ep.repro.cli}\``);
    }
  }

  if (report.recentSlowEpisodes?.length) {
    lines.push('', '## Recent Slow / Stalled Episodes (0 skips)', '');
    if (k.longDrawGapEpisodes > 0) {
      lines.push(`The selection includes ${k.longDrawGapEpisodes} episodes with long draw gaps. Draw timing alone cannot confirm missed presentations. Older draw clocks may default to 60 Hz.`, '');
    }
    for (const ep of report.recentSlowEpisodes.slice(0, 10)) {
      const m = ep.metrics;
      const qMs = Number(ep.gpuMetrics?.gpuQueueMsMax || 0);
      const flags = [
        epLoadLabel(ep),
        m.min1sFps !== undefined && m.min1sFps !== null && m.min1sFps < 45 ? `min1s=${m.min1sFps}fps` : '',
        m.longDrawGap ? `long draw gap (${m.verySlowFrames == null ? 'inferred' : 'verySlowFrames=' + m.verySlowFrames})` : '',
        m.intervalWorstMs >= 45 || (m.longDrawGap && m.intervalWorstMs > 0) ? `iWorst=${m.intervalWorstMs}ms` : '',
        m.frameWorkMaxMs >= 40 ? `workMax=${m.frameWorkMaxMs}ms` : '',
        m.maxStallMs >= 250 ? `maxStall=${m.maxStallMs}ms` : '',
        m.onsetSkips > 0 ? `onsetSkips=${m.onsetSkips}` : '',
        m.webkitBegunLate > 0 ? `webkitLate=${m.webkitBegunLate}` : '',
        qMs >= 30 ? `q=${qMs}ms` : '',
        presentationSummary(ep),
        m.slowFrames >= 15 || (m.longDrawGap && m.slowFrames > 0) ? `slowFrames=${m.slowFrames}` : '',
      ].filter(Boolean);
      lines.push(`- **#${ep.id}** (${ep.tsIso}): \`${ep.view.sig}\` · ${ep.view.print} · ${ep.view.chart} · ${ep.device.label} — 0 skips/${m.frames}f, fps=${m.fps}/${m.drawHz ?? '?'}@${m.hz}Hz (d${m.pacerDiv ?? 1})${flags.length ? `, ${flags.join(', ')}` : ''} → \`${ep.repro.cli}\``);
    }
  }

  if (report.swipesSummary && report.swipesSummary.totalSwipes > 0) {
    const sw = report.swipesSummary;
    const q = sw.quantiles || {};
    const sf = sw.filtering || {};
    lines.push(
      '',
      '## Swipes & Corpus',
      '',
      `- **Swipes:** ${sw.matchedSwipes ?? sw.totalSwipes} matched${sw.capped ? ` (sampled ${sw.sampledSwipes ?? sw.totalSwipes} at cap ${sw.rowCap})` : ''} across ${sw.parentEpisodeCount ?? '?'} parent ep(s) (${sw.flicks} flicks / ${sw.drags} drags, touch=${sw.touchSwipes}, surrogate=${sw.surrogateSwipes}), **${sw.totalSkips} skips**, ${sw.totalPops} pops${sw.totalPops ? ` (${popRuleWords(sw.popRule)})` : ''}${sf.excludedUnassignable > 0 || sf.excludedDuplicates > 0 ? ` · excluded: orphans=${sf.excludedOrphans || 0}, ambiguousApp=${sf.excludedAmbiguousApp || 0}, dupes=${sf.excludedDuplicates || 0}` : ''}`,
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
    `- Find episodes by detector with \`${report.service.endpoints.agentJson}?anomalyKind=visual-stall\``,
    `- Full machine JSON: \`${report.service.endpoints.agentJson}\``,
    `- Filter by device substring: \`${report.service.endpoints.agentJson}?deviceMatch=Pixel&window=24h\``,
    `- Inspect single episode JSON: \`${report.service.endpoints.agentJson.replace('/agent.json', '/api/episodes/<id>')}\``,
    `- One page only: \`${report.service.endpoints.agentJson}?app=orbiflow\` (Orbiflow) or \`?app=cut\` (the Fenchel–Nielsen page of animated-groups-fable)`,
    '- A replay command that starts `node tools/` is run in the Orbiflow repository (github.com/yaroslavvb/orbiflow); one that starts `node standalone/fenchel-nielsen/tools/` in animated-groups-fable.',
  );

  return lines.join('\n') + '\n';
}
