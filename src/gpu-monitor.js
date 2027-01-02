// gpu-monitor.js — Lightweight WebGL2 frame timer, GL counter hooks, & non-blocking fenceSync queue-depth monitor.

import { nowMs } from './browser.js';
import { theLine } from './card-line.js';
import { begunLate } from './rhythm.js';

const GPU_QUERY_RING_SIZE = 4;
const GPU_MS_HISTORY_SIZE = 64;
const HOOK_STATE_PROP = '__fnGpuMonitorHooks';

let tellMade = null;
/** `fn(what)` hears of each program that is linked ('compiled') and each target that is made ('fboAlloc') as it is: the page's meter keeps the times (late-picture.js). */
export const onMade = (fn) => { tellMade = fn; };
/** Runs a program's first draw (first-draw.js), and tells the context's monitor what that is: a program made, for the driver builds it there. The few px that it draws into are no target of the page's. */
export function asMade(gl, draw) {
  const state = gl[HOOK_STATE_PROP], sink = state?.sink;
  if (!sink) return draw();
  state.sink = { ...sink, onFboAlloc() {}, onCompile() {} };
  try { return draw(); } finally { state.sink = sink; sink.onCompile(); }
}

/** Track GPU command-queue depth across frames using a bounded ring of WebGL2 fence syncs. (`end`: how far the page's line to its card went behind each. Who asks something of that card goes by it: card-line.js. `mayLook`: another
 * look at one costs the page nothing. In WebKit it is a question itself, for which the page stands until the process that draws has come to it: 4 ms each after the press of a tab, on the mini's M4) */
export function createGpuFenceTracker(targetGl, { maxInFlight = 12, staleMs = 1000, now = nowMs, line = theLine, mayLook = !begunLate() } = {}) {
  const cap = Math.max(2, Math.round(maxInFlight) || 12);
  const ring = Array.from({ length: cap }, () => ({ sync: null, submittedAt: 0, end: 0 }));
  let gl = targetGl || null;
  let head = 0, count = 0, fenceSeq = 0, pollSeq = 0, generation = 0, lastInFlight = 0, lastQueueMs = 0, queueMsMax = 0;
  let oldestFenceSeq = 0;

  const canSync = () => !!(gl && typeof gl.fenceSync === 'function' && typeof gl.clientWaitSync === 'function' && typeof gl.SYNC_GPU_COMMANDS_COMPLETE === 'number');
  const deleteSyncSafe = (sync) => { if (gl && sync && typeof gl.deleteSync === 'function') try { gl.deleteSync(sync); } catch { /* ignore */ } };

  function clearSlots(deleteSyncs) {
    for (let i = 0; i < cap; i++) {
      if (deleteSyncs) deleteSyncSafe(ring[i].sync);
      ring[i].sync = null;
      ring[i].submittedAt = 0;
    }
    head = 0; count = 0; oldestFenceSeq = 0; lastInFlight = 0; lastQueueMs = 0; queueMsMax = 0;
  }

  function retireOldest() {
    const slot = ring[head];
    deleteSyncSafe(slot.sync);
    slot.sync = null; slot.submittedAt = 0;
    head = (head + 1) % cap; count -= 1;
  }

  /** The page's line has the card come to all that it is through with here: are there others still? */
  const tellLine = () => { if (canSync()) retireDone(now()); return count > 0; };
  /** A look between two frames: the number of the last fence that the card is through with. What poll tells is left as it was. */
  function look(tNow = now()) { if (canSync()) retireDone(tNow); return fenceSeq - count; }

  function poll(tNow = now()) {
    pollSeq += 1;
    oldestFenceSeq = 0;
    if (!canSync()) { lastInFlight = 0; lastQueueMs = 0; return { inFlight: 0, queueMs: 0 }; }
    retireDone(tNow);
    lastInFlight = count;
    // Capture the identity with the age. The subsequent push can evict
    // this fence before the page reads the sample. Only pushes that
    // succeeded advance the serial, and retirement is in queue order.
    if (count) oldestFenceSeq = fenceSeq - count + 1;
    lastQueueMs = count > 0 ? Math.max(0, tNow - ring[head].submittedAt) : 0;
    if (lastQueueMs > queueMsMax) queueMsMax = lastQueueMs;
    return { inFlight: lastInFlight, queueMs: lastQueueMs };
  }

  function retireDone(tNow) {
    while (count > 0) {
      const slot = ring[head];
      let st;
      try { st = gl.clientWaitSync(slot.sync, 0, 0); } catch { st = gl.WAIT_FAILED; }
      const isPassed = st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED, retired = isPassed || st === gl.WAIT_FAILED;
      if (!retired && (tNow - slot.submittedAt) <= staleMs) break;
      if (isPassed) line.cameTo(slot.end);
      retireOldest();
    }
  }

  function push(tNow = now()) {
    if (!canSync()) return false;
    let sync;
    try { sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); } catch { sync = null; }
    if (!sync) return false;
    try { if (typeof gl.flush === 'function') gl.flush(); } catch { /* ignore */ }
    if (count >= cap) retireOldest();
    const idx = (head + count) % cap;
    ring[idx].sync = sync; ring[idx].submittedAt = tNow; ring[idx].end = line.end();
    if (mayLook) line.isFenced(tellLine);
    count += 1; fenceSeq += 1;
    return true;
  }

  function reset() { clearSlots(true); fenceSeq = 0; pollSeq = 0; generation += 1; }
  function onContextLost() { clearSlots(false); gl = null; generation += 1; }
  function reinit(newGl) {
    if (gl && gl !== newGl) reset();
    else onContextLost();
    gl = newGl || null;
    fenceSeq = 0; pollSeq = 0; queueMsMax = 0;
  }

  return {
    poll, look, push, reset, onContextLost, reinit,
    stats: () => ({ inFlight: lastInFlight, queueMs: lastQueueMs, queueMsMax, lifetimeQueueMsMax: queueMsMax, fenceSeq, oldestFenceSeq, pollSeq, generation }),
  };
}

const syncPx = new Uint8Array(4);
/** Wait until the card is through with what `gl` was asked: a pixel is read back from the canvas (for the meters). */
export function finishGl(gl) {
  if (!gl || (gl.isContextLost && gl.isContextLost())) return;
  try {
    if (typeof gl.finish === 'function') gl.finish();
    if (typeof gl.readPixels === 'function') {
      const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
    }
  } catch { /* context lost */ }
}

/** What a painter with no timer of its own tells the page's meter: how the card's queue stands, by its `fence`
 *  (createGpuFenceTracker), and, for the painter to fill in, what its last picture asked of the card. */
export function fenceMetrics(source, fence, gpuFrameSeq) {
  const fst = fence.stats();
  return withLook({
    source,
    gpuGeneration: fst.generation,
    gpuFrameSeq,
    gpuMs: null, gpuMsP95: null, gpuMsMax: null,
    gpuInFlight: fst.inFlight,
    gpuQueueMs: +fst.queueMs.toFixed(2),
    gpuQueueMsMax: +fst.queueMsMax.toFixed(2),
    lifetimeGpuQueueMsMax: +fst.lifetimeQueueMsMax.toFixed(2),
    gpuFenceSeq: fst.fenceSeq, gpuFencePollSeq: fst.pollSeq, gpuFenceGen: fst.generation,
    gpuOldestFenceSeq: fst.oldestFenceSeq,
    fboPasses: 0, drawCalls: 0,
    totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
    shutTaps: 0,
    renderW: 0, renderH: 0,
    timerSupported: false,
  }, fence);
}
/** The painter's numbers, with the way to look at its fences between two frames (page-meter.js, lookAtCard) where no report copies it. */
const withLook = (metrics, fence) => Object.defineProperty(metrics, '_lookAtFences', { value: fence.look, enumerable: false });

/** Re-entrant WebGL2 frame GPU timer, GL call counter, and fence-queue monitor. */
export function createGpuFrameMonitor(targetGl, {
  source = 'chain-gl', everyNthMoving = 1, ringSize = GPU_QUERY_RING_SIZE, historySize = GPU_MS_HISTORY_SIZE,
  getDims = null, getRenderSize = null, getMeta = null, now = nowMs,
  maxInFlight = 12, staleMs = 1000, maxQueryWaitFrames = 16, maxQueryWaitMs = 500,
  installGlHooks = true, strictDrawCounts = false,
} = {}) {
  const qSize = Math.max(1, ringSize | 0), hSize = Math.max(4, historySize | 0), stride = Math.max(1, everyNthMoving | 0);
  const waitFramesLimit = Math.max(1, Math.round(maxQueryWaitFrames) || 16);
  const waitMsLimit = Math.max(16, Number(maxQueryWaitMs) || 500);
  const resolveDims = typeof getDims === 'function' ? getDims : (typeof getRenderSize === 'function' ? getRenderSize : null);

  let gl = null, timerExt = null;
  const queries = new Array(qSize).fill(null), queryInFlight = new Array(qSize).fill(false);
  const queryIssuedFrame = new Int32Array(qSize), queryIssuedAt = new Float64Array(qSize);
  const queryWallStart = new Float64Array(qSize);
  const queryIssuedId = new Int32Array(qSize);
  const queryIssuedSource = new Array(qSize).fill('');
  let queryWriteIdx = 0, activeQuerySlot = -1;      // (the slot of the query that runs, -1 where none does)

  const msRing = new Float64Array(hSize), msSort = new Float64Array(hSize);
  const sampleLog = [];
  let generation = 0, frameSeq = 0, queryIssueSeq = 0;
  let msCount = 0, msHead = 0, lastGpuMs = 0, lastGpuMsP95 = 0, lastGpuMsMax = 0, gpuSampleSeq = 0, movingQueryTick = 0;
  let lastSampleFrame = 0, lastSampleSource = '', lastSampleIssuedAt = 0;
  let lastSampleQueryId = 0, lastSampleOverWall = false;
  let missingResultCount = 0, disjointCount = 0, timedOutResultCount = 0;
  let depth = 0, frameDrew = false, frameCountersActive = false, frameInFlight = 0, frameQueueMs = 0, renderW = 0, renderH = 0;
  let gpuBoundFbo = null, frameFboPasses = 0, frameDrawCalls = 0, frameCompiles = 0, frameFboAllocs = 0;
  let totalCompilesCount = 0, totalFboAllocsCount = 0;

  const fence = createGpuFenceTracker(targetGl, { maxInFlight, staleMs, now });
  const metricsScratch = {
    source, gpuGeneration: 0, gpuFrameSeq: 0, gpuMs: 0, gpuMsP95: 0, gpuMsMax: 0,
    lifetimeGpuMsMax: 0, gpuSampleSeq: 0, gpuSampleFrame: 0, gpuSampleSource: '',
    gpuInFlight: 0, gpuQueueMs: 0, gpuQueueMsMax: 0, lifetimeGpuQueueMsMax: 0,
    gpuFenceSeq: 0, gpuOldestFenceSeq: 0, gpuFencePollSeq: 0, gpuFenceGen: 0,
    gpuMissingResults: 0, gpuDisjointCount: 0, gpuTimedOutResults: 0, gpuInFlightQueries: 0,
    fboPasses: 0, drawCalls: 0, renderW: 0, renderH: 0,
    simRes: 0, dyeRes: 0, childActive: false, childRes: 0, cuspCount: 0, bloomLevels: 0, shutTaps: 0,
    compiledThisFrame: 0, fboAllocThisFrame: 0, totalCompiles: 0, totalFboAllocs: 0,
    compiles: 0, fboAllocs: 0, timerSupported: false,
  };
  function readSamplesSince(sinceSeq = 0, expectedGen = generation) {
    const out = [];
    for (let i = 0; i < sampleLog.length; i++) {
      const s = sampleLog[i];
      if (s.generation === expectedGen && s.seq > sinceSeq) out.push(s);
    }
    return out;
  }
  Object.defineProperty(metricsScratch, '_readSamplesSince', { value: readSamplesSince, enumerable: false, configurable: true });
  withLook(metricsScratch, fence);

  const hookSink = {
    onBindFbo: (fb) => { gpuBoundFbo = fb || null; },
    onDraw: () => { frameDrawCalls += 1; if (gpuBoundFbo !== null) frameFboPasses += 1; },
    onCompile: () => { frameCompiles += 1; totalCompilesCount += 1; tellMade?.('compiled'); },
    onFboAlloc: () => { frameFboAllocs += 1; totalFboAllocsCount += 1; tellMade?.('fboAlloc'); },
  };

  function installHooks(g) {
    if (!installGlHooks || !g) return;
    gpuBoundFbo = null;
    if (g[HOOK_STATE_PROP]) { g[HOOK_STATE_PROP].sink = hookSink; return; }
    const originals = {}, state = { sink: hookSink, originals };
    Object.defineProperty(g, HOOK_STATE_PROP, { value: state, configurable: true, writable: true });

    const wrap = (name, fn) => {
      if (typeof g[name] !== 'function') return false;
      const orig = g[name];
      originals[name] = orig;
      g[name] = function () { fn(arguments); return orig.apply(this, arguments); };
      return true;
    };
    if (typeof g.bindFramebuffer === 'function') {
      originals.bindFramebuffer = g.bindFramebuffer;
      g.bindFramebuffer = function (target, framebuffer) {
        if (target === g.FRAMEBUFFER || target === g.DRAW_FRAMEBUFFER || (g.FRAMEBUFFER === undefined && g.DRAW_FRAMEBUFFER === undefined)) {
          state.sink.onBindFbo(framebuffer || null);
        }
        return originals.bindFramebuffer.call(this, target, framebuffer);
      };
    }
    for (const d of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) wrap(d, () => state.sink.onDraw());
    if (!wrap('linkProgram', () => state.sink.onCompile())) wrap('compileShader', () => state.sink.onCompile());
    wrap('createFramebuffer', () => state.sink.onFboAlloc());
  }

  function uninstallHooks(g) {
    if (!g || !g[HOOK_STATE_PROP] || g[HOOK_STATE_PROP].sink !== hookSink) return;
    for (const [name, fn] of Object.entries(g[HOOK_STATE_PROP].originals)) g[name] = fn;
    delete g[HOOK_STATE_PROP];
  }

  function deleteQueriesSafe(g) {
    if (!g || typeof g.deleteQuery !== 'function') return;
    for (let i = 0; i < qSize; i++) {
      if (queries[i]) try { g.deleteQuery(queries[i]); } catch { /* ignore */ }
      queries[i] = null; queryInFlight[i] = false;
    }
  }

  function initTimer(g) {
    gl = g || null; queryWriteIdx = 0;
    queries.fill(null); queryInFlight.fill(false);
    installHooks(gl);
    timerExt = (gl && typeof gl.getExtension === 'function') ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
    if (timerExt && typeof gl.createQuery === 'function' && typeof gl.beginQuery === 'function'
      && typeof gl.endQuery === 'function' && typeof gl.getQueryParameter === 'function' && typeof timerExt.TIME_ELAPSED_EXT === 'number') {
      try { for (let i = 0; i < qSize; i++) queries[i] = gl.createQuery(); } catch { timerExt = null; }
    } else {
      timerExt = null;
    }
  }

  function countInFlightQueries() {
    let c = 0;
    for (let i = 0; i < qSize; i++) if (queryInFlight[i]) c += 1;
    return c;
  }

  function poll(tNow = now()) {
    if (!gl || !timerExt || !gl.QUERY_RESULT_AVAILABLE || !gl.QUERY_RESULT) return false;
    if (typeof timerExt.GPU_DISJOINT_EXT === 'number' && gl.getParameter(timerExt.GPU_DISJOINT_EXT)) {
      missingResultCount += countInFlightQueries();
      disjointCount += 1;
      queryInFlight.fill(false);
      return false;
    }
    let updated = false;
    for (let i = 0; i < qSize; i++) {
      if (!queryInFlight[i] || !queries[i]) continue;
      let avail;
      try { avail = !!gl.getQueryParameter(queries[i], gl.QUERY_RESULT_AVAILABLE); } catch { avail = false; }
      if (!avail) {
        const ageFrames = frameSeq - queryIssuedFrame[i];
        const ageMs = tNow - queryIssuedAt[i];
        if (ageFrames > waitFramesLimit || ageMs > waitMsLimit) {
          queryInFlight[i] = false;
          missingResultCount += 1;
          timedOutResultCount += 1;
        }
        continue;
      }
      let ns;
      try { ns = gl.getQueryParameter(queries[i], gl.QUERY_RESULT); } catch { ns = -1; }
      queryInFlight[i] = false;
      const ms = Number.isFinite(ns) && ns >= 0 ? ns * 1e-6 : Infinity;
      if (ms > 5000) { missingResultCount += 1; continue; }
      // Use a single wall clock around the actual calls. A supplied
      // frame time can be from an earlier refresh. Leave 1 ms for clock
      // rounding. Keep raw GPU timings, even those that cannot be a
      // duration for this draw (e.g. a 30 ms result returned in 16 ms).
      const wallMs = now() - queryWallStart[i];
      const overWall = wallMs >= 0 && ms > wallMs + 1;
      // Results arrive out of order, including within a single poll
      // when the ring wraps. Keep every reading for episode statistics.
      // Only the most recent draw can replace the live reading.
      const sourceFrame = queryIssuedFrame[i], sampleSource = queryIssuedSource[i] || source;
      if (sourceFrame > lastSampleFrame) {
        lastGpuMs = ms;
        lastSampleFrame = sourceFrame;
        lastSampleSource = sampleSource;
        lastSampleIssuedAt = queryIssuedAt[i];
        lastSampleOverWall = overWall;
        lastSampleQueryId = queryIssuedId[i];
      }
      sampleLog.push({
        seq: ++gpuSampleSeq, queryId: queryIssuedId[i], sourceFrame,
        issuedAt: queryIssuedAt[i], completedAt: tNow, source: sampleSource, generation, ms, overWall,
      });
      if (sampleLog.length > hSize) sampleLog.shift();
      msRing[msHead] = ms; msHead = (msHead + 1) % hSize;
      if (msCount < hSize) msCount += 1;
      updated = true;
    }
    if (updated && msCount > 0) {
      let mx = 0;
      for (let k = 0; k < msCount; k++) { const v = msRing[k]; msSort[k] = v; if (v > mx) mx = v; }
      for (let a = 1; a < msCount; a++) {
        const key = msSort[a];
        let b = a - 1;
        while (b >= 0 && msSort[b] > key) { msSort[b + 1] = msSort[b]; b -= 1; }
        msSort[b + 1] = key;
      }
      lastGpuMsP95 = msSort[Math.min(msCount - 1, Math.floor((msCount - 1) * 0.95))];
      lastGpuMsMax = mx;
    }
    return updated;
  }

  const posNum = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

  function syncScratch(drew, metaOverride = null) {
    const fst = fence.stats(), dims = resolveDims ? resolveDims() : null;
    const meta = metaOverride || (typeof getMeta === 'function' ? getMeta() : null);
    const useHookedDraws = strictDrawCounts || frameDrawCalls > 0 || frameFboPasses > 0;
    const m = metricsScratch;
    m.source = meta?.source || source;
    m.gpuGeneration = generation;
    m.gpuFrameSeq = frameSeq;
    m.gpuMs = +lastGpuMs.toFixed(3); m.gpuMsP95 = +lastGpuMsP95.toFixed(3); m.gpuMsMax = +lastGpuMsMax.toFixed(3);
    m.lifetimeGpuMsMax = +lastGpuMsMax.toFixed(3);
    m.gpuSampleSeq = gpuSampleSeq; m.gpuSampleFrame = lastSampleFrame; m.gpuSampleSource = lastSampleSource;
    m.gpuSampleIssuedAt = lastSampleIssuedAt;
    m.gpuSampleOverWall = lastSampleOverWall; m.gpuSampleQueryId = lastSampleQueryId;
    m.gpuInFlight = frameInFlight;
    m.gpuQueueMs = +frameQueueMs.toFixed(2); m.gpuQueueMsMax = +fst.queueMsMax.toFixed(2);
    m.lifetimeGpuQueueMsMax = +fst.queueMsMax.toFixed(2);
    m.gpuFenceSeq = fst.fenceSeq; m.gpuFencePollSeq = fst.pollSeq; m.gpuFenceGen = fst.generation;
    m.gpuOldestFenceSeq = fst.oldestFenceSeq;
    m.gpuMissingResults = missingResultCount; m.gpuDisjointCount = disjointCount;
    m.gpuTimedOutResults = timedOutResultCount; m.gpuInFlightQueries = countInFlightQueries();
    m.fboPasses = useHookedDraws ? frameFboPasses : (drew ? 1 : 0);
    m.drawCalls = useHookedDraws ? frameDrawCalls : (drew ? 1 : 0);
    m.renderW = dims?.w > 0 ? Math.round(dims.w) : (meta?.renderW > 0 ? Math.round(meta.renderW) : renderW);
    m.renderH = dims?.h > 0 ? Math.round(dims.h) : (meta?.renderH > 0 ? Math.round(meta.renderH) : renderH);
    m.simRes = posNum(meta?.simRes); m.dyeRes = posNum(meta?.dyeRes);
    m.childActive = !!meta?.childActive; m.childRes = posNum(meta?.childRes);
    m.cuspCount = posNum(meta?.cuspCount); m.bloomLevels = posNum(meta?.bloomLevels); m.shutTaps = posNum(meta?.shutTaps);
    m.compiledThisFrame = frameCompiles; m.fboAllocThisFrame = frameFboAllocs;
    m.totalCompiles = totalCompilesCount; m.totalFboAllocs = totalFboAllocsCount;
    m.compiles = totalCompilesCount; m.fboAllocs = totalFboAllocsCount;
    m.timerSupported = Boolean(timerExt);
    return m;
  }

  function startQuery(tNow = now()) {
    if (!gl || !timerExt || activeQuerySlot >= 0 || queryInFlight[queryWriteIdx] || !queries[queryWriteIdx]) return false;
    const meta = typeof getMeta === 'function' ? getMeta() : null;
    try {
      queryWallStart[queryWriteIdx] = now();
      gl.beginQuery(timerExt.TIME_ELAPSED_EXT, queries[queryWriteIdx]);
      activeQuerySlot = queryWriteIdx;
      queryIssuedFrame[activeQuerySlot] = frameSeq;
      queryIssuedAt[activeQuerySlot] = tNow;
      queryIssuedId[activeQuerySlot] = ++queryIssueSeq;
      queryIssuedSource[activeQuerySlot] = meta?.source || source;
      return true;
    } catch { activeQuerySlot = -1; return false; }
  }

  function finishQuery() {
    if (!gl || !timerExt || activeQuerySlot < 0) return;
    try {
      gl.endQuery(timerExt.TIME_ELAPSED_EXT);
      queryInFlight[activeQuerySlot] = true;
      queryWriteIdx = (activeQuerySlot + 1) % qSize;
    } catch { /* ignore */ }
    activeQuerySlot = -1;
  }

  function resetFrameCounters(tNow) {
    frameSeq += 1;
    frameFboPasses = 0; frameDrawCalls = 0; frameCompiles = 0; frameFboAllocs = 0;
    poll(tNow);
    const fs = fence.poll(tNow);
    frameInFlight = fs.inFlight; frameQueueMs = fs.queueMs;
  }

  function beginFrame(arg1 = false, arg2 = undefined, arg3 = undefined, arg4 = undefined) {
    let isMoving = false, tNow;
    if (typeof arg1 === 'boolean') { isMoving = arg1; tNow = typeof arg2 === 'number' ? arg2 : now(); }
    else if (typeof arg1 === 'number') {
      if (Number.isFinite(arg1) && arg1 > 0) renderW = Math.round(arg1);
      if (Number.isFinite(arg2) && arg2 > 0) renderH = Math.round(arg2);
      tNow = typeof arg3 === 'number' ? arg3 : now(); isMoving = typeof arg4 === 'boolean' ? arg4 : true;
    } else tNow = now();
    if (++depth > 1) return false;
    frameDrew = false;
    resetFrameCounters(tNow);
    return isMoving && (movingQueryTick++ % stride) === 0 && startQuery(tNow);
  }

  function endFrame(drew = true, tNow = now()) {
    if (drew) frameDrew = true;
    if (depth <= 0 || --depth > 0) return metricsScratch;
    finishQuery(); poll(tNow);
    if (frameDrew) fence.push(tNow);
    return syncScratch(frameDrew);
  }

  function beginGpuFrameCounters(tNow = now()) {
    if (frameCountersActive) return false;
    frameCountersActive = true;
    resetFrameCounters(tNow);
    return startQuery(tNow);
  }

  function snapshot(fromRender = false, meta = null, tNow = now()) {
    if (fromRender) { finishQuery(); poll(tNow); fence.push(tNow); }
    syncScratch(fromRender || frameDrawCalls > 0 || frameDrew, meta);
    if (fromRender) frameCountersActive = false;
    return metricsScratch;
  }

  /** The frame that is being measured is given up, and so are the queries still out. */
  function dropFrame() {
    generation += 1;
    depth = 0; frameDrew = false; frameCountersActive = false; activeQuerySlot = -1;
    queryInFlight.fill(false);
    frameInFlight = 0; frameQueueMs = 0;
  }

  function onContextLost() {
    missingResultCount += countInFlightQueries() + (activeQuerySlot >= 0 ? 1 : 0);
    dropFrame();
    timerExt = null; gpuBoundFbo = null;
    queries.fill(null);
    fence.onContextLost(); gl = null;
    syncScratch(false);
  }

  function reset() {
    dropFrame();
    frameSeq = 0; movingQueryTick = 0; sampleLog.length = 0;
    msCount = 0; msHead = 0; lastGpuMs = 0; lastGpuMsP95 = 0; lastGpuMsMax = 0; gpuSampleSeq = 0;
    lastSampleFrame = 0; lastSampleSource = ''; lastSampleIssuedAt = 0;
    lastSampleQueryId = 0; lastSampleOverWall = false;
    missingResultCount = 0; disjointCount = 0; timedOutResultCount = 0;
    frameFboPasses = 0; frameDrawCalls = 0; frameCompiles = 0; frameFboAllocs = 0;
    fence.reset(); syncScratch(false);
  }

  function reinit(newGl) {
    if (gl && gl !== newGl) uninstallHooks(gl);
    reset(); initTimer(newGl); fence.reinit(newGl); syncScratch(false);
  }

  function dispose() {
    deleteQueriesSafe(gl); uninstallHooks(gl); reset(); fence.onContextLost(); gl = null; timerExt = null;
  }

  initTimer(targetGl);
  const getMetrics = () => { poll(); return syncScratch(frameDrew || frameDrawCalls > 0); };

  return {
    beginFrame, endFrame, beginGpuFrameCounters, poll, snapshot, onContextLost, reinit, reset,
    resetTimer() { reset(); if (gl) initTimer(gl); },
    dispose, getMetrics, readSamplesSince, get metrics() { return getMetrics(); }, hasTimerExt: () => Boolean(timerExt), fence,
  };
}

/** Adapter factory for `chain-gl` / `domain-gl` / `sphere-gl` renderers. */
export function createChainGpuTimer(gl, {
  everyNthMoving = 4, ringSize = 2, historySize = 32,
  getDims = null, getRenderSize = null, getMeta = null, now = nowMs, maxInFlight = 12, staleMs = 1000,
  maxQueryWaitFrames = 16, maxQueryWaitMs = 500,
} = {}) {
  const mon = createGpuFrameMonitor(gl, {
    source: 'chain-gl', everyNthMoving, ringSize, historySize,
    getDims: getDims || getRenderSize, getMeta, now, maxInFlight, staleMs,
    maxQueryWaitFrames, maxQueryWaitMs, installGlHooks: true, strictDrawCounts: true,
  });
  return {
    beginFrame: (isMoving = false) => mon.beginFrame(Boolean(isMoving)),
    endFrame: () => mon.endFrame(true),
    poll: (tNow) => mon.poll(tNow),
    snapshot: () => mon.snapshot(false),
    resetTimer: () => mon.resetTimer(),
    reset: () => mon.reset(),
    onContextLost: () => mon.onContextLost(),
    reinit: (newGl) => mon.reinit(newGl),
    dispose: () => mon.dispose(),
    getMetrics: () => mon.getMetrics(),
    readSamplesSince: (sinceSeq, expectedGen) => mon.readSamplesSince(sinceSeq, expectedGen),
    get metrics() { return mon.getMetrics(); },
    hasTimerExt: () => mon.hasTimerExt(),
  };
}
