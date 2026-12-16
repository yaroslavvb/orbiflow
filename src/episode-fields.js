// Per-episode GPU measurements. This module never reads the page or the clock.
import { gpuTimerMs, round2, round2OrNull } from './skip-log-format.js';

const GPU_SAMPLE_CAP = 64;

// GPU workload fields from src/skip-log.js at 59d80f4f, lines 189–190,
// 848–858, 909–910, 926–933 and 964–965. The order of reads matters
// for live painter getters. Keep the field's reset and update rules together.
function peak(card, key, previous) {
  const n = Number(card[key]);
  return Number.isFinite(n) && n > previous ? n : previous;
}

function positiveSize(card, key, previous) {
  return Number.isFinite(Number(card[key])) && Number(card[key]) > 0
    ? Math.round(Number(card[key])) : previous;
}

// A child or a pass can turn off mid-episode. Its zero is a real reading.
function nonnegative(card, key, previous) {
  return Number.isFinite(Number(card[key])) && Number(card[key]) >= 0
    ? Math.round(Number(card[key])) : previous;
}

// These rows are constructed once, never on the frame path. The initial
// values are also the reset values at every episode boundary.
const field = (read, initial = 0) => Object.freeze({ read, initial });
export const FIELDS = Object.freeze({
  fboPasses: field(peak),
  drawCalls: field(peak),
  simRes: field(positiveSize),
  dyeRes: field(positiveSize),
  childActive: field((card, key, previous) => Boolean(card[key]) || previous, false),
  childRes: field(nonnegative),
  cuspCount: field(nonnegative),
  bloomLevels: field(nonnegative),
  shutTaps: field((card, key, previous) => Math.max(previous, nonnegative(card, key, previous))),
  renderW: field(positiveSize),
  renderH: field(positiveSize),
});
const keys = Object.keys(FIELDS);

function resetCard(values = {}) {
  for (const key of keys) values[key] = FIELDS[key].initial;
  return values;
}

function sampleCard(values, card) {
  for (const key of keys) values[key] = FIELDS[key].read(card, key, values[key]);
}

// The monitor reports cumulative counts. A smaller value begins a new
// series, and a missing value must not move the cursor.
function increment(cursor, key, raw) {
  const next = Number(raw);
  if (!Number.isFinite(next)) return 0;
  const previous = next < cursor[key] ? 0 : cursor[key];
  cursor[key] = Math.max(0, next);
  return Math.max(0, next - previous);
}

// A painter may expose a cumulative total, a per-frame increment, or
// both. Carry only its last total into the next episode. A device reset
// can start a new series even without a source or view switch.
function workCounter(hitKey, totalKey, fallbackKey) {
  const previous = new Map();
  let start = null, last = null, completed = 0, hits = 0;

  function sample(card, source, switched) {
    const hit = card[hitKey] ? (typeof card[hitKey] === 'number' ? card[hitKey] : 1) : 0;
    if (hit > 0) hits += hit;
    const raw = card[totalKey] !== undefined ? card[totalKey] : card[fallbackKey];
    if (!Number.isFinite(Number(raw))) return;
    const total = Math.max(0, Math.round(Number(raw)));
    if (start === null) {
      const prior = previous.get(source);
      if (prior !== undefined) start = total >= prior ? prior : Math.max(0, total - hit);
      else start = switched ? 0 : Math.max(0, total - hit);
    } else if (total < start) {
      start = Math.max(0, total - hit);
    }
    last = total;
  }

  function finishSource(source) {
    if (last === null) return;
    completed += Math.max(0, last - start);
    previous.set(source, last);
    start = last = null;
  }

  // Preserve the logger's fallback across source changes. Hits cover
  // the entire episode when the final source has no cumulative reading.
  function value() {
    return completed + (last === null ? hits : Math.max(0, last - start));
  }

  function reset(source) {
    finishSource(source);
    completed = hits = 0;
  }

  return { sample, finishSource, value, reset };
}

// Timer samples can arrive after an episode ends. Cursors and cumulative
// device counters persist per source, while the episode's readings reset.
// Reuse the two buffers across resets. Only the populated prefix is read.
export function createGpuEpisode() {
  const programs = workCounter('compiledThisFrame', 'totalCompiles', 'compiles');
  const targets = workCounter('fboAllocThisFrame', 'totalFboAllocs', 'fboAllocs');
  const gpuCursorBySource = new Map();
  const gpuSamples = new Float64Array(GPU_SAMPLE_CAP), gpuScratch = new Float64Array(GPU_SAMPLE_CAP);
  let gpuCount = 0, gpuHead = 0, gpuTotalSamples = 0, gpuMax = null, gpuP95Hint = null;
  let gpuQueueMsMax = null, gpuQueueSamples = 0, gpuInFlightMax = 0, gpuSource = '', gpuSourceKey = '';
  let gpuOverWallResults = null, gpuLateResults = 0, gpuMissingResults = 0, gpuDisjointCount = 0, gpuTimedOutResults = 0;
  let lifetimeGpuMsMax = null, lifetimeGpuQueueMsMax = null;
  const card = resetCard();
  let hasGpuSample = false, timerSupported = false;

  function getOrCreateGpuCursor(srcKey) {
    let cur = gpuCursorBySource.get(srcKey);
    if (!cur) {
      cur = {
        generation: null, fenceGen: null, lastSampleSeq: 0, startFrameSeq: 0, lastFrameSeq: 0,
        lastFencePollSeq: -1, lastFenceSeq: 0, lastMissing: 0, lastDisjoint: 0, lastTimedOut: 0,
        lastLifetimeGpuMsMax: 0, lastLifetimeQueueMsMax: 0,
      };
      gpuCursorBySource.set(srcKey, cur);
    }
    return cur;
  }

  function recordGpuTimerSample(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    gpuSamples[gpuHead] = ms;
    gpuHead = (gpuHead + 1) % GPU_SAMPLE_CAP;
    if (gpuCount < GPU_SAMPLE_CAP) gpuCount++;
    gpuTotalSamples++;
    if (gpuMax === null || ms > gpuMax) gpuMax = ms;
  }

  // Both sample sequence and fence sequence can restart on context loss.
  function sampleMonitor(gm, cur) {
    const gGen = Number.isFinite(gm.gpuGeneration) ? gm.gpuGeneration : 0;
    const fGen = Number.isFinite(gm.gpuFenceGen) ? gm.gpuFenceGen : (Number.isFinite(gm.gpuFenceGeneration) ? gm.gpuFenceGeneration : gGen);
    if (cur.generation !== null && cur.generation !== gGen) {
      cur.lastSampleSeq = 0; cur.startFrameSeq = 0; cur.lastFrameSeq = 0;
      cur.lastMissing = 0; cur.lastDisjoint = 0; cur.lastTimedOut = 0;
    }
    cur.generation = gGen;
    if (cur.fenceGen !== null && cur.fenceGen !== fGen) {
      cur.lastFencePollSeq = -1; cur.lastFenceSeq = 0;
    }
    cur.fenceGen = fGen;
    const prevFrameSeq = cur.lastFrameSeq;
    if (Number.isFinite(gm.gpuFrameSeq) && gm.gpuFrameSeq > cur.lastFrameSeq) cur.lastFrameSeq = gm.gpuFrameSeq;

    const lifeGMax = Number(gm.gpuMsMax);
    if (Number.isFinite(lifeGMax) && lifeGMax > 0) lifetimeGpuMsMax = lifetimeGpuMsMax === null ? lifeGMax : Math.max(lifetimeGpuMsMax, lifeGMax);
    const lifeQMax = Number(gm.lifetimeGpuQueueMsMax ?? gm.gpuQueueMsMax);
    if (Number.isFinite(lifeQMax) && lifeQMax > 0) lifetimeGpuQueueMsMax = lifetimeGpuQueueMsMax === null ? lifeQMax : Math.max(lifetimeGpuQueueMsMax, lifeQMax);

    if (typeof gm._readSamplesSince === 'function') {
      const fresh = gm._readSamplesSince(cur.lastSampleSeq, cur.generation);
      if (Array.isArray(fresh)) {
        for (const s of fresh) {
          if (!s) continue;
          if (Number.isFinite(s.seq) && s.seq > cur.lastSampleSeq) cur.lastSampleSeq = s.seq;
          const fromPriorWindow = Number.isFinite(s.sourceFrame) && s.sourceFrame > 0 && cur.startFrameSeq > 0 && s.sourceFrame <= cur.startFrameSeq;
          const fromOtherSource = Boolean(s.source && gm.source && String(s.source) !== String(gm.source));
          if (fromPriorWindow || fromOtherSource) gpuLateResults += 1;
          else {
            if (typeof s.overWall === 'boolean') gpuOverWallResults = (gpuOverWallResults ?? 0) + Number(s.overWall);
            recordGpuTimerSample(Number(s.ms));
          }
        }
      }
    } else if (Number.isFinite(gm.gpuSampleSeq) && gm.gpuSampleSeq > cur.lastSampleSeq) {
      cur.lastSampleSeq = gm.gpuSampleSeq;
      const srcFrame = Number(gm.gpuSampleFrame ?? gm.gpuLastResultFrame);
      const fromPriorWindow = Number.isFinite(srcFrame) && srcFrame > 0 && cur.startFrameSeq > 0 && srcFrame <= cur.startFrameSeq;
      if (fromPriorWindow || (gm.gpuSampleSource && gm.source && gm.gpuSampleSource !== gm.source)) gpuLateResults += 1;
      else recordGpuTimerSample(gpuTimerMs(gm));
    }

    gpuMissingResults += increment(cur, 'lastMissing', gm.gpuMissingResults);
    gpuDisjointCount += increment(cur, 'lastDisjoint', gm.gpuDisjointCount);
    gpuTimedOutResults += increment(cur, 'lastTimedOut', gm.gpuTimedOutResults);

    const hasSeqCounters = Number.isFinite(gm.gpuFencePollSeq) || Number.isFinite(gm.gpuFenceSeq) || Number.isFinite(gm.gpuFrameSeq);
    const pollAdvanced = Number.isFinite(gm.gpuFencePollSeq) && gm.gpuFencePollSeq > cur.lastFencePollSeq;
    const fenceAdvanced = Number.isFinite(gm.gpuFenceSeq) && gm.gpuFenceSeq > cur.lastFenceSeq;
    const frameAdvanced = Number.isFinite(gm.gpuFrameSeq) && gm.gpuFrameSeq > prevFrameSeq;
    if (pollAdvanced || fenceAdvanced || frameAdvanced || (!hasSeqCounters && gpuQueueSamples === 0)) {
      if (Number.isFinite(gm.gpuFencePollSeq)) cur.lastFencePollSeq = gm.gpuFencePollSeq;
      if (Number.isFinite(gm.gpuFenceSeq)) cur.lastFenceSeq = gm.gpuFenceSeq;
      if (gm.gpuQueueMs !== undefined && gm.gpuQueueMs !== null) {
        const qMs = Number(gm.gpuQueueMs);
        if (Number.isFinite(qMs) && qMs >= 0) {
          gpuQueueSamples += 1;
          if (gpuQueueMsMax === null || qMs > gpuQueueMsMax) gpuQueueMsMax = qMs;
        }
      }
      const inFl = Number(gm.gpuInFlight);
      if (Number.isFinite(inFl) && inFl > gpuInFlightMax) gpuInFlightMax = inFl;
    }
  }

  // Older painters expose only the latest values. A peak left over
  // from a previous episode is not another observation.
  function sampleSnapshot(gm, cur) {
    recordGpuTimerSample(gpuTimerMs(gm));
    const gMax = Number(gm.gpuMsMax);
    if (Number.isFinite(gMax) && gMax > 0) {
      lifetimeGpuMsMax = lifetimeGpuMsMax === null ? gMax : Math.max(lifetimeGpuMsMax, gMax);
      if (gMax > cur.lastLifetimeGpuMsMax) {
        cur.lastLifetimeGpuMsMax = gMax;
        if (gpuMax === null || gMax > gpuMax) gpuMax = gMax;
      }
    }
    const gP95 = Number(gm.gpuMsP95);
    if (Number.isFinite(gP95) && gP95 > 0 && (gpuP95Hint === null || gP95 > gpuP95Hint)) gpuP95Hint = gP95;
    const qMs = Number(gm.gpuQueueMs);
    if (gm.gpuQueueMs !== undefined && gm.gpuQueueMs !== null && Number.isFinite(qMs) && qMs >= 0) {
      gpuQueueSamples += 1;
      if (gpuQueueMsMax === null || qMs > gpuQueueMsMax) gpuQueueMsMax = qMs;
    }
    const qMax = Number(gm.gpuQueueMsMax);
    if (Number.isFinite(qMax) && qMax > 0) {
      lifetimeGpuQueueMsMax = lifetimeGpuQueueMsMax === null ? qMax : Math.max(lifetimeGpuQueueMsMax, qMax);
      if (qMax > cur.lastLifetimeQueueMsMax) {
        cur.lastLifetimeQueueMsMax = qMax;
        gpuQueueSamples += 1;
        if (gpuQueueMsMax === null || qMax > gpuQueueMsMax) gpuQueueMsMax = qMax;
      }
    }
    const inFl = Number(gm.gpuInFlight);
    if (Number.isFinite(inFl) && inFl > gpuInFlightMax) gpuInFlightMax = inFl;
  }

  function sample(gm, viewSwitchedSinceInit = false) {
    if (!gm || typeof gm !== 'object') return null;
    const srcKey = gm.source ? String(gm.source).slice(0, 24) : '_default';
    if (hasGpuSample && gpuSourceKey && srcKey !== gpuSourceKey) {
      programs.finishSource(gpuSourceKey);
      targets.finishSource(gpuSourceKey);
    }
    gpuSourceKey = srcKey;
    hasGpuSample = true;
    const cur = getOrCreateGpuCursor(srcKey);
    const isMonitored = gm.gpuGeneration !== undefined || gm.gpuSampleSeq !== undefined
      || gm.gpuFenceSeq !== undefined || gm.gpuFencePollSeq !== undefined
      || typeof gm._readSamplesSince === 'function';

    if (gm.source) gpuSource = String(gm.source).slice(0, 24);
    if (gm.timerSupported !== undefined) timerSupported = Boolean(timerSupported || gm.timerSupported);
    else if ((Number(gm.gpuMs) || 0) > 0 || (Number(gm.gpuMsMax) || 0) > 0 || (Number(gm.gpuSampleSeq) || 0) > 0) timerSupported = true;

    if (isMonitored) sampleMonitor(gm, cur);
    else sampleSnapshot(gm, cur);

    sampleCard(card, gm);
    programs.sample(gm, srcKey, viewSwitchedSinceInit);
    targets.sample(gm, srcKey, viewSwitchedSinceInit);
    return gm;
  }

  function summary({ zeroFrames = false } = {}) {
    if (!hasGpuSample) return null;
    let p50 = null, p95 = null;
    if (gpuCount > 0) {
      for (let i = 0; i < gpuCount; i++) gpuScratch[i] = gpuSamples[i];
      const sub = gpuScratch.subarray(0, gpuCount);
      sub.sort();
      p50 = (gpuCount & 1) ? sub[(gpuCount - 1) >> 1] : 0.5 * (sub[(gpuCount >> 1) - 1] + sub[gpuCount >> 1]);
      const sampledP95 = sub[Math.max(0, Math.min(gpuCount - 1, Math.ceil(gpuCount * 0.95) - 1))];
      p95 = gpuCount >= 4 ? sampledP95 : (gpuP95Hint !== null ? gpuP95Hint : sampledP95);
    } else if (gpuP95Hint !== null) {
      p95 = gpuP95Hint;
    }
    const fboPasses = Math.round(card.fboPasses);
    const drawCalls = Math.round(card.drawCalls);
    const compiles = programs.value();
    const fboAllocs = targets.value();
    const hasQueueWindow = !zeroFrames && (gpuQueueSamples > 0 || gpuInFlightMax > 0);
    return {
      ...(gpuSource ? { source: gpuSource } : {}),
      timerSupported,
      gpuTimerSamples: gpuTotalSamples,
      gpuMsP50: round2OrNull(p50), gpuMsP95: round2OrNull(p95), gpuMsMax: round2OrNull(gpuMax),
      ...(hasQueueWindow ? { gpuQueueMsMax: gpuQueueMsMax !== null ? round2(gpuQueueMsMax) : 0, gpuInFlightMax: Math.round(gpuInFlightMax) } : {}),
      ...(lifetimeGpuMsMax !== null ? { lifetimeGpuMsMax: round2(lifetimeGpuMsMax) } : {}),
      ...(lifetimeGpuQueueMsMax !== null ? { lifetimeGpuQueueMsMax: round2(lifetimeGpuQueueMsMax) } : {}),
      ...(gpuOverWallResults !== null ? { gpuOverWallResults } : {}),
      ...(gpuLateResults > 0 ? { gpuLateResults } : {}),
      ...(gpuMissingResults > 0 ? { gpuMissingResults } : {}),
      ...(gpuDisjointCount > 0 ? { gpuDisjointCount } : {}),
      ...(gpuTimedOutResults > 0 ? { gpuTimedOutResults } : {}),
      fboPasses, drawCalls,
      fboPassesMax: fboPasses, drawCallsMax: drawCalls,
      simRes: card.simRes, dyeRes: card.dyeRes, childActive: card.childActive, childRes: card.childRes,
      cuspCount: card.cuspCount, bloomLevels: card.bloomLevels, shutTaps: card.shutTaps,
      compiles, fboAllocs,
      compilesInEpisode: compiles,
      fboAllocsInEpisode: fboAllocs,
      renderW: card.renderW, renderH: card.renderH,
    };
  }

  function advanceGpuEpisodeBoundary() {
    for (const cur of gpuCursorBySource.values()) {
      cur.startFrameSeq = cur.lastFrameSeq;
    }
  }

  function range() {
    if (!gpuSourceKey) return null;
    const cur = gpuCursorBySource.get(gpuSourceKey);
    if (!cur) return null;
    return {
      source: gpuSourceKey,
      generation: cur.generation,
      fromFrameSeq: cur.startFrameSeq,
      toFrameSeq: cur.lastFrameSeq,
      lastSampleSeq: cur.lastSampleSeq,
    };
  }

  function reset() {
    programs.reset(gpuSourceKey);
    targets.reset(gpuSourceKey);
    advanceGpuEpisodeBoundary();
    gpuCount = gpuHead = gpuTotalSamples = gpuQueueSamples = gpuInFlightMax = 0;
    gpuMax = gpuP95Hint = gpuQueueMsMax = null;
    gpuOverWallResults = null;
    gpuLateResults = gpuMissingResults = gpuDisjointCount = gpuTimedOutResults = 0;
    lifetimeGpuMsMax = lifetimeGpuQueueMsMax = null;
    gpuSource = ''; gpuSourceKey = '';
    resetCard(card);
    hasGpuSample = timerSupported = false;
  }

  return { sample, summary, range, reset };
}
