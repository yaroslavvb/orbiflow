// latency.js — Zero-allocation rolling frame-interval tracker for scroll/drag latency inspection.
//
// Tracks active motion frame intervals (ms) across independent render streams (pattern, surface, pane)
// and reports skip-quantized reciprocals in fps for worst, 1% (p99), 5% (p95), and median delays, and
// `recentFps`: how many frames a second the last frames came at (the one rate on the page's meter).

/** Format a frames-per-second value cleanly for display. */
export function fmtFps(fps) {
  if (!(fps > 0)) return '—';
  return fps >= 10 - 1e-6 ? String(Math.round(fps)) : fps.toFixed(1);
}

/** Format a frame delay in milliseconds for tooltips / aria labels. */
export function fmtMs(ms) {
  if (!(ms > 0)) return '—';
  return ms.toFixed(1) + ' ms';
}

/**
 * Create a rolling frame-interval meter with fixed pre-allocated buffers (zero heap allocations
 * on hot animation frames).
 */
export function createLatencyMeter({ capacity = 300, maxGapMs = 5000, recent = 60 } = {}) {
  const buf = new Float64Array(capacity);
  const effBuf = new Float64Array(capacity);
  const skipBuf = new Uint16Array(capacity);
  const gapBuf = new Uint8Array(capacity);
  const scratch = new Float64Array(capacity);
  const effScratch = new Float64Array(capacity);
  const streams = { pattern: 0, surface: 0, pane: 0 };
  const streamCounts = { pattern: 0, surface: 0, pane: 0 };

  // Episode-scoped accumulator: never evicted by the 300-frame rolling UI ring and reset cleanly per episode.
  const EP_SAMPLE_CAP = 2048;
  const WIN_CAP = 256;
  const FREEZE_MAX_MS = 10000;
  const STALL_MIN_MS = 250;
  const epBuf = new Float64Array(EP_SAMPLE_CAP);
  const epScratch = new Float64Array(EP_SAMPLE_CAP);
  const makeWin = () => ({ dt: new Float64Array(WIN_CAP), head: 0, count: 0, sum: 0 });
  const streamWins = { pattern: makeWin(), surface: makeWin(), pane: makeWin() };
  let epCount = 0;
  let epSampleCount = 0;
  let epTotalDtMs = 0;
  let epWorstMs = 0;
  let epMin1sFps = null;
  let epSlowFrames = 0;
  let epVerySlowFrames = 0;
  let epGap = null;
  let epStallCount = 0;
  let epMaxStallMs = 0;
  let rngState = 0x9e3779b9;

  let head = 0;
  let count = 0;
  let total = 0;
  let peakMs = 0;
  let peakEffMs = 0;

  function resetWin(w) {
    if (!w) return;
    w.head = 0;
    w.count = 0;
    w.sum = 0;
  }

  function resetEpisode() {
    epCount = 0;
    epSampleCount = 0;
    epTotalDtMs = 0;
    epWorstMs = 0;
    epMin1sFps = null;
    epSlowFrames = 0;
    epVerySlowFrames = 0;
    epGap = null;
    epStallCount = 0;
    epMaxStallMs = 0;
    for (const k of Object.keys(streamWins)) resetWin(streamWins[k]);
  }

  function pushEpInterval(stream, t, dt, targetBeatMs) {
    epCount += 1;
    epTotalDtMs += dt;
    if (dt > epWorstMs) epWorstMs = dt;
    if (epSampleCount < EP_SAMPLE_CAP) {
      epBuf[epSampleCount++] = dt;
    } else {
      // Deterministic Algorithm R reservoir sampling so long episodes preserve unbiased quantiles.
      rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
      const idx = rngState % epCount;
      if (idx < EP_SAMPLE_CAP) epBuf[idx] = dt;
    }
    if (dt > targetBeatMs * 1.5) epSlowFrames += 1;
    if (dt > targetBeatMs * 2.0) {
      epVerySlowFrames += 1;
      // The pace can change mid-window. Keep the target of this draw,
      // independently of the skip account or any display timestamps.
      if (!epGap || dt > epGap.dt) epGap = { stream, t, dt, targetBeatMs };
    }
    if (dt >= STALL_MIN_MS) {
      epStallCount += 1;
      if (dt > epMaxStallMs) epMaxStallMs = dt;
    }
    let w = streamWins[stream];
    if (!w) { w = makeWin(); streamWins[stream] = w; }
    if (w.count === WIN_CAP) {
      w.sum -= w.dt[w.head];
      w.head = (w.head + 1) % WIN_CAP;
      w.count -= 1;
    }
    w.dt[(w.head + w.count) % WIN_CAP] = dt;
    w.count += 1;
    w.sum += dt;
    while (w.count > 1 && (w.sum - w.dt[w.head]) >= 1000) {
      w.sum -= w.dt[w.head];
      w.head = (w.head + 1) % WIN_CAP;
      w.count -= 1;
    }
    if (w.sum >= 500) {
      const winFps = (1000 * w.count) / w.sum;
      if (epMin1sFps === null || winFps < epMin1sFps) epMin1sFps = winFps;
    }
  }

  function recordStall(dtMs) {
    if (!Number.isFinite(dtMs) || dtMs < STALL_MIN_MS || dtMs > FREEZE_MAX_MS) return;
    epStallCount += 1;
    if (dtMs > epMaxStallMs) epMaxStallMs = dtMs;
    if (dtMs > epWorstMs) epWorstMs = dtMs;
    epSlowFrames += 1;
    epVerySlowFrames += 1;
    const stallFps = 1000 / dtMs;
    if (epMin1sFps === null || stallFps < epMin1sFps) epMin1sFps = stallFps;
  }

  function frame(stream, t, opts = null) {
    if (!Number.isFinite(t) || t <= 0) return { dt: 0, newWorst: false };
    const prev = streams[stream] || 0;
    streams[stream] = t;
    if (prev > 0) {
      const dt = t - prev;
      const hzOpt = opts && Number.isFinite(opts.hz) && opts.hz > 0 ? opts.hz : 60;
      const divOpt = opts && Number.isFinite(opts.div) ? Math.max(1, Math.round(opts.div || 1)) : 1;
      const targetBeatMs = (1000 * divOpt) / hzOpt;
      if (dt > 0.5 && dt <= maxGapMs) {
        let effMs = dt;
        let skipSlots = 0;
        if (opts && Number.isFinite(opts.hz) && opts.hz > 0) {
          const hz = opts.hz;
          const div = Math.max(1, Math.round(opts.div || 1));
          // On 60 Hz streams (e.g. Android Chrome on a 120 Hz LTPO panel), single-vsync slips
          // land at odd multiples of 8.33 ms (24.9–25.0 ms = 40 fps, 41.6–41.7 ms = 24 fps).
          // Quantize on the 120 Hz half-frame grid so 24.9/25.0 ms doesn't cliff between 60 and 30 fps.
          const gridHz = hz < 100 ? hz * 2 : hz;
          const gridDiv = hz < 100 ? div * 2 : div;
          const slotMs = 1000 / gridHz;
          const rawTicks = Math.max(1, Math.round(dt / slotMs));
          const effTicks = Math.max(gridDiv, rawTicks);
          effMs = (effTicks * 1000) / gridHz;
          skipSlots = Math.max(0, rawTicks - gridDiv);
        }
        buf[head] = dt;
        effBuf[head] = effMs;
        skipBuf[head] = skipSlots;
        gapBuf[head] = dt > 2 * targetBeatMs ? 1 : 0;
        head = (head + 1) % capacity;
        if (count < capacity) count++;
        total++;
        if (streamCounts[stream] !== undefined) streamCounts[stream]++;
        else streamCounts[stream] = 1;
        if (dt > peakMs) peakMs = dt;
        const newWorst = effMs > peakEffMs;
        if (newWorst) peakEffMs = effMs;
        pushEpInterval(stream, t, dt, targetBeatMs);
        return { dt, effMs, skipSlots, newWorst };
      } else if (dt > maxGapMs && dt <= FREEZE_MAX_MS) {
        // Visible-tab active freeze between 5s and 10s: keep rolling UI ring clean while recording episode stall.
        pushEpInterval(stream, t, dt, targetBeatMs);
      }
    }
    return { dt: 0, newWorst: false };
  }

  function breakStreak(stream) {
    if (stream !== undefined) {
      streams[stream] = 0;
      resetWin(streamWins[stream]);
      return;
    }
    for (const k of Object.keys(streams)) streams[k] = 0;
    for (const k of Object.keys(streamWins)) resetWin(streamWins[k]);
  }

  function reset() {
    head = 0;
    count = 0;
    total = 0;
    peakMs = 0;
    peakEffMs = 0;
    for (const k of Object.keys(streamCounts)) streamCounts[k] = 0;
    breakStreak();
    resetEpisode();
  }

  function episodeStats({ reset: shouldReset = false, endView = false, countsOnly = false } = {}) {
    // Flush decisions need just the counter. Avoid sorting up to 2048
    // samples on a peek, especially when an idle window is inspected.
    if (countsOnly) return { verySlowFrames: epVerySlowFrames };
    let medianMs = null, p95Ms = null, p99Ms = null;
    const worstMs = epCount > 0 || epStallCount > 0 ? epWorstMs : null;
    if (epSampleCount > 0) {
      const s = epScratch.subarray(0, epSampleCount);
      s.set(epBuf.subarray(0, epSampleCount));
      s.sort();
      const p99Idx = Math.max(0, Math.min(epSampleCount - 1, Math.ceil(epSampleCount * 0.99) - 1));
      const p95Idx = Math.max(0, Math.min(epSampleCount - 1, Math.ceil(epSampleCount * 0.95) - 1));
      const mid = epSampleCount >> 1;
      medianMs = (epSampleCount & 1) ? s[mid] : 0.5 * (s[mid - 1] + s[mid]);
      p95Ms = s[p95Idx];
      p99Ms = s[p99Idx];
    }
    const fps = epCount > 0 && epTotalDtMs > 0 ? (1000 * epCount) / epTotalDtMs : null;
    const min1sFps = epMin1sFps !== null
      ? epMin1sFps
      : (epCount > 0 && epTotalDtMs >= 250 ? (1000 * epCount) / epTotalDtMs : null);
    const out = {
      n: epCount,
      fps,
      min1sFps,
      medianMs,
      p95Ms,
      p99Ms,
      worstMs,
      slowFrames: epSlowFrames,
      verySlowFrames: epVerySlowFrames,
      ...(epGap ? { drawGap: epGap } : {}),
      stallCount: epStallCount,
      maxStallMs: epMaxStallMs,
    };
    if (shouldReset) {
      resetEpisode();
      if (endView) breakStreak();
    }
    return out;
  }

  function stats() {
    if (count === 0) {
      return {
        n: 0, total: 0,
        byStream: { ...streamCounts },
        worstMs: 0, p99Ms: 0, p95Ms: 0, medianMs: 0,
        worstEffMs: 0, p99EffMs: 0, p95EffMs: 0, medianEffMs: 0,
        worstFps: 0, p99Fps: 0, p95Fps: 0, medianFps: 0,
        rawWorstFps: 0, rawP99Fps: 0, rawP95Fps: 0, rawMedianFps: 0,
        recentFps: 0, recentN: 0,
        skips: 0, skipPct: 0, skippedRefreshes: 0,
      };
    }
    // the rate of the frames just drawn: how many a second the last `recent` intervals came at (a second of
    // motion at 60 frames a second). The intervals as they were, not set on the grid: 59 after one skipped refresh.
    const recentN = Math.min(count, Math.max(1, recent));
    let recentSum = 0;
    for (let i = 1; i <= recentN; i++) recentSum += buf[(head - i + capacity) % capacity];
    const recentFps = recentSum > 0 ? (1000 * recentN) / recentSum : 0;
    const s = scratch.subarray(0, count);
    s.set(buf.subarray(0, count));
    s.sort();

    const e = effScratch.subarray(0, count);
    e.set(effBuf.subarray(0, count));
    e.sort();

    const p99Idx = Math.max(0, Math.min(count - 1, Math.ceil(count * 0.99) - 1));
    const p95Idx = Math.max(0, Math.min(count - 1, Math.ceil(count * 0.95) - 1));
    const mid = count >> 1;
    const quantiles = (arr) => [arr[count - 1], arr[p99Idx], arr[p95Idx], (count & 1) ? arr[mid] : 0.5 * (arr[mid - 1] + arr[mid])];
    const [worstMs, p99Ms, p95Ms, medianMs] = quantiles(s);
    const [worstEffMs, p99EffMs, p95EffMs, medianEffMs] = quantiles(e);

    peakMs = worstMs;
    peakEffMs = worstEffMs;

    let skips = 0;
    let skippedRefreshes = 0;
    let drawGaps = 0;
    for (let i = 0; i < count; i++) {
      drawGaps += gapBuf[i];
      const sk = skipBuf[i];
      if (sk > 0) {
        skips++;
        skippedRefreshes += sk;
      }
    }

    return {
      n: count,
      total,
      byStream: { ...streamCounts },
      worstMs,
      p99Ms,
      p95Ms,
      medianMs,
      worstEffMs,
      p99EffMs,
      p95EffMs,
      medianEffMs,
      worstFps: 1000 / worstEffMs,
      p99Fps: 1000 / p99EffMs,
      p95Fps: 1000 / p95EffMs,
      medianFps: 1000 / medianEffMs,
      rawWorstFps: 1000 / worstMs,
      rawP99Fps: 1000 / p99Ms,
      rawP95Fps: 1000 / p95Ms,
      rawMedianFps: 1000 / medianMs,
      recentFps,
      recentN,
      skips,
      skipPct: count ? (100 * skips) / count : 0,
      skippedRefreshes,
      drawGaps,
    };
  }

  return { frame, breakStreak, reset, stats, episodeStats, recordStall };
}
