// page-meter.js — Top-bar sync/fidelity/latency meter & readback/probe scheduling extracted from page.js.

import { setFramesAhead, framesAhead, isFrameHandoverPending, requestBeat } from './ahead.js';
import { loop, later, withPicture } from './loop.js';
import { isTypingTarget, nowMs, screenDensity } from './browser.js';
import { perf } from './perf.js';
import { errorOf } from './gl-utils.js';
import { onMade } from './gpu-monitor.js';
import { protoStats as sceneStats } from './pattern.js';
import { meterParts, placeLine } from './meter-line.js';
import { createSkipMeterAudit } from './skip-meter-audit.js';
import { overlapWords } from './late-picture.js';
import { createLatencyMeter, fmtFps, fmtMs } from './latency.js';
import { createSyncMonitor, createPresentationProbe, syncMark, syncTitle, pageTimingOnly, screenRateNote, autoDirectPlay, parseSyncConfig, STEADY_SLOW_SHARE, REST_MS } from './vsync.js';
import { createCoveredClock } from './covered-clock.js';
import { createScreenLink, patchOf, screenByDefault } from './screen.js';
import { createFidelityTracker, fidelityMark, fidelityTitle } from './fidelity.js';
import { afterPrograms, createCanvasProbes, inFrame } from './meter-probes.js';
import { OWNER_DEVICE_IDS, SKIP_LOG_DEVICE_ID_KEY, readParam, gpuTimerMs } from './skip-log-format.js';
import { yesOrNo } from './url-param-store.js';

export { OWNER_DEVICE_IDS };
export const TOPLINE_KEY = 'orbiflow-topline';
const OWNER_DEVICE_ID_SET = new Set(OWNER_DEVICE_IDS);
const TOPLINE_PARAMS = ['debug', 'topline', 'meter'];

export function parseToplineParam(search = '', hash = '') {
  for (const [query, fragment] of [[search, ''], ['', hash]]) {
    for (const name of TOPLINE_PARAMS) {
      const v = yesOrNo(readParam(name, query, fragment));
      if (v !== null) return v;
    }
  }
  return null;
}

export function isLocalDevHost(host = '', protocol = '') {
  const p = String(protocol || '').trim().toLowerCase();
  if (p === 'file:') return true;
  const raw = String(host || '').trim().toLowerCase();
  if (!raw) return false;
  if (raw === 'file:' || raw.startsWith('file://')) return true;
  const h = raw.startsWith('[') ? raw.replace(/\]:\d+$/, ']') : raw.replace(/:\d+$/, '');
  return h === 'localhost'
    || h === '127.0.0.1'
    || h === '[::1]'
    || h === '::1'
    || h.endsWith('.ts.net');
}

export function resolveToplineDefault({
  search = '',
  hash = '',
  deviceId = '',
  host = '',
  protocol = '',
  stored = null,
} = {}) {
  const urlPref = parseToplineParam(search, hash);
  if (urlPref !== null) return urlPref;
  if (stored === '0') return false;
  if (stored === '1') return true;
  const id = typeof deviceId === 'string' ? deviceId.trim() : '';
  if (id && OWNER_DEVICE_ID_SET.has(id)) return true;
  return isLocalDevHost(host, protocol);
}

const APPLE_KEYS = /Mac|iPhone|iPad|iPod/.test((typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || '');
const TOPLINE_HINT = ` ${APPLE_KEYS ? '\u2318D' : 'Ctrl+D'} puts this line away, and brings it back.`;
const FPS_W = 412, FPS_H = 16;
const METER_MAX_AGE_MS = 250, METER_INTERVAL_MS = METER_MAX_AGE_MS;      // (as it goes along the line is painted four times a second at the most. At once, with the next picture, come the first loss after a while without one, a pop, a first ghost and another word for how sharp the picture is. Until Fri 1 Jan 2027 it was 150 ms where there was time over: loop.js, withPicture, has why less is better)
const QUALITY_NAMES = ['high', 'medium', 'low', 'lowest'];
const FIDELITY_POLL_MIN_MS = 120;
const FIDELITY_IDLE_POLL_MIN_MS = 1000;
const WATCHED_MS = 4000;      // so long after a lost picture the card is watched (watchCard). One that is late more seldom gets no softer picture (plan-late.js, lateness)
const SCREEN_KEY = 'orbiflow-sync-screen';
const SYNC_ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');

export const QUALITY_TRANSITION_KINDS = new Set([
  'tier-change', 'child-drop', 'child-init', 'dye-res', 'render-res',
  'drs-snap', 'res-snap', 'lod-switch', 'render-path-switch', 'quality-switch', 'bloom-levels', 'octave',
]);

export function createPageMeter(deps) {
  const { rootEl, fpsBtn, fpsHideBtn, fpsCanvas } = deps;
  const latencyMeter = createLatencyMeter({ capacity: 300 });
  const fpsCtx = fpsCanvas && fpsCanvas.getContext ? fpsCanvas.getContext('2d') : null;

  const { search, hash, hostname, host: hostAndPort, protocol: scheme } = globalThis.location || {};
  const given = (v, otherwise) => (v !== undefined ? v : otherwise);
  let stored = null, storedDeviceId = '';
  try {
    stored = localStorage.getItem(TOPLINE_KEY) ?? localStorage.getItem('fn-topline');
    storedDeviceId = localStorage.getItem(SKIP_LOG_DEVICE_ID_KEY) || '';
  } catch { /* nothing kept */ }
  const visitor = { deviceId: given(deps.deviceId, storedDeviceId), host: given(deps.host, hostname || hostAndPort), protocol: given(deps.protocol, scheme) };
  const defaultToplineOn = resolveToplineDefault(visitor);

  let toplineOff = !resolveToplineDefault({ ...visitor, search: given(deps.search, search), hash: given(deps.hash, hash), stored });
  function toplineMode() {
    if (!fpsCtx) return 'unavailable';
    if (toplineOff) return 'off';
    if (typeof document !== 'undefined' && document.hidden) return 'hidden';
    if (rootEl?.classList?.contains?.('full') && rootEl.dataset?.fullSeen !== '1') return 'fullscreen';
    return 'on';
  }
  const skipMeter = createSkipMeterAudit(toplineMode);
  const printKind = () => { const print = deps.getPrint(); return print ? print.kind : ''; };
  const inMotion = () => loop.isActive() || !!deps.isMoving?.();
  // (metaDirty from the start: the note is written at the first hover or focus, with what the mark counts and how the
  // screen itself can be watched; until then it is the template's short one)
  let fpsDpr = 1, fpsW = FPS_W, lastMeterRefresh = 0, lastMeterKey = '', metaDirty = true, fpsTabW = 0, meterMinPx = 11;
  let meterFit = { px: 11, showGrade: false, slots: true };
  let paintedLine = '', paintedHitches;
  let meterPal = { ink: '#1a1a1f', muted: '#62615a', faint: '#8a8a93', warn: '#c2500a', bad: '#c82333', ok: '#1f8a4c', screen: '#1d6fd8' };
  let qualityNow = null;
  const qualityName = (q = qualityNow) => (q && QUALITY_NAMES[q.tier] ? QUALITY_NAMES[q.tier] : '');
  let tcReading = '';

  function setTcDiscrepancy(report) {
    const error = report?.error;
    const next = report?.warming ? '…'
      : Number.isFinite(error) && error >= 0 && error <= 255 ? error.toFixed(1) : '';
    if (next === tcReading) return;
    const changedState = !next || !tcReading || next === '…' || tcReading === '…';
    tcReading = next;
    metaDirty = true;
    if (fpsCtx && !toplineOff) schedulePaintLatency(changedState || !loop.isActive());
  }

  const syncCfg = parseSyncConfig(search, hash);
  let autoPlay = autoDirectPlay(globalThis.navigator, search, hash);
  let directDraw = false;
  function syncPlayPacing(gate, playCtrl) {
    // The change applies to the next request. Attribute this draw to the
    // mode that actually scheduled it, including transitions into Play.
    directDraw = !framesAhead();
    if (!autoPlay) return;
    const direct = gate.isAutonomous && !gate.fluidRunning && deps.isShown2() &&
      playCtrl.getPlay()?.kind === 'go' && playCtrl.isPrintPaused() && deps.getPrint()?.kind === 'jets';
    if (direct !== directDraw) {
      setFramesAhead(!direct);
      metaDirty = true;
    }
  }
  let syncProbeOn = syncCfg.probe || (SYNC_ANDROID && !syncCfg.noprobe);      // (the browser is asked when each frame was shown)
  let syncTrust = syncCfg.shown || SYNC_ANDROID;                              // (and what it says is the count, not a word beside it)
  setFramesAhead(syncCfg.ahead);        // (each frame is drawn straight after the last was handed over: ahead.js)

  const syncMon = createCoveredClock(createSyncMonitor({
    absSlowShare: STEADY_SLOW_SHARE,
    onColdStartHitch: (ev) => {
      if (!ev || ev.updated) return;
      fidelity.recordAnomaly('cold-start-hitch', {
        t: ev.at,
        severity: 'high',
        cause: ev.cause || 'cold-start',
        source: printKind(),
        ...(Number.isFinite(ev.workMs) ? { workMs: +ev.workMs.toFixed(1) } : {}),
        ...(Number.isFinite(ev.clockMs) ? { clockMs: +ev.clockMs.toFixed(1) } : {}),
        ...(Number.isFinite(ev.handedMs) ? { handedMs: +ev.handedMs.toFixed(1) } : {}),
      });
    },
    onFreezeStall: (ev) => {
      if (!ev || !(ev.dt > 0)) return;
      latencyMeter.recordStall(ev.dt);
      fidelity.recordAnomaly(ev.kind || 'freeze-stall', {
        t: ev.at,
        severity: 'high',
        dtMs: Math.round(ev.dt),
        source: printKind(),
      });
    },
    onLateStart: (t, startMs, handedMs, limit) => {
      // (for the note alone: the line does not tell of it, and is not painted for it)
      metaDirty = true;
      // Keep the whole count in the sync monitor. Sample the timing of
      // individual late starts so a recording can be matched to the burst.
      fidelity.recordAnomaly('webkit-late-start', {
        t, ms: +startMs.toFixed(2), handedMs: +handedMs.toFixed(2),
        score: +(startMs + handedMs).toFixed(2), thresh: +limit.toFixed(2),
        source: deps.getPrint?.()?.kind || '', cooldownMs: 250,
      });
    },
    onShownGap: (ev) => {
      if (!ev) return;
      fidelity.recordAnomaly('shown-gap', {
        t: ev.at,
        severity: 'medium',
        missedFrames: Math.max(0, Math.round(ev.missedFrames || 0)),
        ...(Number.isFinite(ev.dP) ? { dP: Math.round(ev.dP) } : {}),
        source: printKind(),
      });
    },
  }), { handAt: deps.handAt, onTold: () => syncChanged(), onFree: () => latencyMeter.breakStreak() });
  const faceChanged = () => { metaDirty = true; schedulePaintLatency(true); };
  const popsChanged = () => { faceChanged(); deps.getSkipLog()?.onPopsChanged(); };
  const fidelity = createFidelityTracker({
    spatialStats: true, asyncCompile: true,
    onPop: popsChanged,
    onAnomaly: () => { faceChanged(); deps.getSkipLog()?.onAnomalyChanged?.(); },
  });
  fidelity.suppress(1000);

  let fidelityGlAttached = false;
  let fidelityReadbackTimer = 0;
  let fidelityReadbackTimerDelay = 0;
  let lastFidelityPollAt = 0;
  let lastGlErrCheckAt = -1e9;
  // A painter can leave and return while its last completed query stays
  // in the snapshot. Each painter owns a timer and a separate fence ring.
  const gpuCursors = new Map();
  // What the card took for its pictures, by its own word, since the governor last asked (takeCardMs).
  let cardSum = 0, cardCount = 0;
  let viewSwitchStartAt = nowMs();
  let viewSwitchPending = false;
  const isMobile = () => (deps.getIsMobile ? !!deps.getIsMobile() : SYNC_ANDROID);
  const isIdleMobile = () => isMobile() && !!deps.isFidelitySteadyIdle?.();
  const probes = createCanvasProbes(deps, {
    fidelity, sample: sampleCanvasAndSyncMeter, readBack: () => scheduleFidelityReadback(true), printKind, isMobile, isIdleMobile,
  });

  let syncSerial = -1, syncSerialT = 0, beatT = 0, syncDrew2 = -1, syncDrew3 = -1, syncDrew3T = 0, syncRebuildsSeen = 0, syncFade = 0, syncSkipsSeen = 0, syncLostSeen = -Infinity, perfSkipsSeen = 0, syncLag = 0, syncLagT = 0;
  let pendingLatencyForce = false;
  let hzPaint = 0;

  function markViewSwitch() {
    if (deps.getFrameDrawCount() > 0) {
      viewSwitchStartAt = performance.now();
      viewSwitchPending = true;
    }
    probes.viewChanged();
  }

  function checkViewSwitch() {
    if (!viewSwitchPending) return;
    const swMs = performance.now() - viewSwitchStartAt;
    viewSwitchPending = false;
    deps.getSkipLog()?.recordViewSwitchMs?.(swMs);
    if (swMs >= 150) fidelity.recordAnomaly('view-switch-stall', { ms: +swMs.toFixed(1), source: printKind() });
  }

  function sampleCanvasAndSyncMeter(rgbaBytes, w, h, opts) {
    const popsBefore = fidelity.pops();
    const gradeBefore = fidelity.grade();
    fidelity.sampleCanvasPixels(rgbaBytes, w, h, opts);
    const popsAfter = fidelity.pops();
    if (popsAfter > popsBefore) popsChanged();
    else if (popsAfter !== popsBefore || fidelity.grade() !== gradeBefore) faceChanged();
  }

  const glErrorCheckTask = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (inMotion() || afterPrograms(glErrorCheckTask)) return;
    const shown2 = deps.isShown2 ? !!deps.isShown2() : true, shown3 = !!deps.isShown3?.();
    const fluid = shown2 ? deps.getFluid() : null;
    const g2 = shown2 ? (fluid?.getGlContext?.()?.gl || fluid?.gl?.gl || deps.getChainGl()) : null;
    const g3 = shown3 ? deps.getStage?.()?.gl : null;
    for (const g of new Set([g2, g3])) {
      if (!g || g.isContextLost?.()) continue;
      try {
        const err = errorOf(g);
        if (err && err !== g.NO_ERROR) fidelity.recordAnomaly('gl-error', { code: err, source: g === g3 && g3 !== g2 ? 'gl3' : printKind() });
      } catch { /* ignore */ }
    }
  };

  let glErrRestTimer = 0;
  function scheduleGlErrorCheck(now, { atRest = false } = {}) {
    if (!atRest && inMotion()) return;
    if (now - lastGlErrCheckAt < 10000) return;
    lastGlErrCheckAt = now;
    if (atRest && loop.isActive()) {
      if (!glErrRestTimer) {
        glErrRestTimer = setTimeout(() => { glErrRestTimer = 0; glErrorCheckTask(); }, 32);
        glErrRestTimer?.unref?.();
      }
      return;
    }
    later('fidelity.glErr', glErrorCheckTask, 0.5);
  }

  function noteGpuMetrics(gm, now = performance.now()) {
    if (!gm || typeof gm !== 'object') return false;
    // A fallback snapshot can have the same name without a monitor.
    if (!Number.isFinite(gm.gpuSampleSeq) && !Number.isFinite(gm.gpuFenceSeq)) return false;
    if (syncMon.holding()) { const then = { ...gm }; return syncMon.inTurn(() => noteGpuMetrics(then, now), gm.gpuInFlight > 0 ? gm.gpuQueueMs : 0); }
    const src = String(gm.source || '');
    let cur = gpuCursors.get(src);
    if (!cur) {
      cur = { generation: null, fenceGen: null, sample: 0, timer: null, fence: 0, frame: 0, wait: { seq: 0, counted: false } };
      gpuCursors.set(src, cur);
    }
    const gen = gm.gpuGeneration ?? null;
    const fenceGen = gm.gpuFenceGen ?? gm.gpuFenceGeneration ?? gen;
    // A recreated painter can start again at generation zero. Only the
    // synchronous frame counter can establish a restart in that case.
    const restarted = Number.isFinite(gm.gpuFrameSeq) && gm.gpuFrameSeq < cur.frame;
    if (Number.isFinite(gm.gpuFrameSeq)) cur.frame = gm.gpuFrameSeq;
    if (!cur.timer || restarted || gen !== cur.generation || (gen === null && gm.gpuSampleSeq < cur.sample)) {
      cur.sample = 0;
      cur.timer = { frame: 0, queryId: 0, overrunRun: 0 };
    }
    if (restarted || fenceGen !== cur.fenceGen || (fenceGen === null && gm.gpuFenceSeq < cur.fence)) {
      cur.fence = 0;
      cur.wait.seq = 0;
    }
    cur.generation = gen;
    cur.fenceGen = fenceGen;
    const scr = screenHz();
    const drawHz = Math.max(20, (scr.paceHz || 60) / Math.max(1, scr.every || 1));
    const budgetMs = 1000 / drawHz;
    let added = false;
    if (Number.isFinite(gm.gpuSampleSeq) && gm.gpuSampleSeq > cur.sample) {
      cur.sample = gm.gpuSampleSeq;
      const ms = gpuTimerMs(gm);
      // A result for an older draw advances the episode log but leaves
      // the live timer showing the same draw. Never charge that draw twice.
      const frame = gm.gpuSampleFrame;
      if (ms !== undefined && (!(frame > 0) || frame > cur.timer.frame)) {
        if (frame > 0) cur.timer.frame = frame;
        // The latest of several results may have skipped a fast reading.
        // Issued queries are consecutive even when draws are sampled sparsely.
        const id = gm.gpuSampleQueryId;
        if (id > 0 && id !== cur.timer.queryId + 1) cur.timer.overrunRun = 0;
        cur.timer.queryId = id || 0;
        if (gm.gpuSampleOverWall || ms === 0) cur.timer.overrunRun = 0;
        else {
          cardSum += ms; cardCount++;
          if (syncMon.noteGpuOverrun(now, ms, budgetMs, cur.timer, gm.gpuSampleIssuedAt)) added = true;
        }
      }
    }
    if (Number.isFinite(gm.gpuFenceSeq) && gm.gpuFenceSeq > cur.fence) {
      cur.fence = gm.gpuFenceSeq;
      // Submitting another picture does not mean the oldest outstanding
      // picture has changed. Keep one record per painter, not per poll.
      const seq = gm.gpuOldestFenceSeq;
      const pending = Number.isSafeInteger(seq) && seq > 0 ? cur.wait : null;
      if (pending && pending.seq !== seq) { pending.seq = seq; pending.counted = false; }
      if (syncMon.noteGpuQueue(now, gm.gpuInFlight, gm.gpuQueueMs, Math.max(16.67, budgetMs), pending)) added = true;
      // (as the painter began this picture the card was not through with its last one)
      if (gm.gpuInFlight > 0 && syncSerialT === now) syncMon.cardBehind();
    }
    giveToCard(gm, now);
    if (added) syncChanged();
    return added;
  }

  // WebKit tells neither the card's time nor when a picture was shown: there the painter's fences are looked at in every
  // frame while the card is not through with a picture, and between the frames while that says too little
  // (card-pace.js: "it's still showing up as 60 fps, which is obviously false", Sat 19 Dec 2026).
  let lookAtFences = null, cardTimer = 0, watchTimer = 0;
  function giveToCard(gm, now) {
    if (gm.timerSupported !== false || !gm._lookAtFences || !(gm.gpuFenceSeq > 0) || syncSerialT !== now) return;
    lookAtFences = gm._lookAtFences;
    syncMon.cardGiven(lookAtFences, gm.gpuFenceSeq, performance.now());
    if (!watchTimer && now - syncMon.lostAt() < WATCHED_MS) watchTimer = setTimeout(watchCard, 2);
  }
  function lookAtCard() {
    if (!syncMon.cardWaits()) return;
    const at = performance.now();
    if (syncMon.cardThrough(lookAtFences, lookAtFences(at), at)) syncChanged();
    if (syncMon.cardWaits() > 1 && !cardTimer) cardTimer = setTimeout(() => { cardTimer = 0; lookAtCard(); }, 2);
  }
  /**
   * While pictures are being lost the card is watched from the moment that it has one: a frame that waited for it begins when it is
   * through, and nobody would have seen it at work until then (vsync.js, waitedForCard). These looks count no time as lost.
   */
  function watchCard() {
    const at = performance.now();
    watchTimer = syncMon.cardWatched(lookAtFences, lookAtFences(at), at) ? setTimeout(watchCard, 2) : 0;
  }

  const pollGapMs = (idle) => (idle ? FIDELITY_IDLE_POLL_MIN_MS : FIDELITY_POLL_MIN_MS);

  function clearFidelityReadbackTimer() {
    if (fidelityReadbackTimer) {
      clearTimeout(fidelityReadbackTimer);
      fidelityReadbackTimer = 0;
      fidelityReadbackTimerDelay = 0;
    }
  }

  // (of: the fluid's own empty vertex array. A context that the browser took away and gave back has another one, and what the meter had made there, or had
  //  begun, is gone with the first: until Thu 24 Dec 2026 it went on with that, some twenty refused calls a picture, or read nothing until a reload)
  let fidelityGlOf = null;
  function ensureFidelityGlAttached(fluid) {
    const ctxGl = fluid.getGlContext();
    if (!ctxGl?.gl || (fidelityGlAttached && ctxGl.emptyVao === fidelityGlOf)) return;
    if (ctxGl.emptyVao !== fidelityGlOf) {       // (let go of while it is lost: once it is back it refuses even to delete what was made before)
      fidelityGlOf = ctxGl.emptyVao;
      ctxGl.gl.canvas?.addEventListener?.('webglcontextlost', () => fidelity.dispose(), { once: true });
    }
    fidelityGlAttached = fidelity.attachGL(ctxGl.gl, ctxGl.emptyVao, ctxGl.onMoved);
    deps.onGlReady?.(ctxGl.gl);
  }

  const readAgain = () => { runFidelityReadback(true); };
  function runFidelityReadback(flushStale = false) {
    if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return false;
    if (inFrame(deps) || afterPrograms(readAgain)) return false;
    const now = performance.now();
    const gradeBefore = fidelity.grade();
    // A short gesture can stop before the batch fills. Let a quiet batch
    // submit asynchronously even on a poll that cannot force a GL flush.
    const res = fidelity.pollReadback(now, { flush: flushStale, flushStale: true });
    lastFidelityPollAt = now;
    const gradeChanged = fidelity.grade() !== gradeBefore;
    if (res.popsDelta > 0) popsChanged();
    else if (gradeChanged) faceChanged();
    if (res.pending) scheduleFidelityReadback(false);
    return true;
  }

  function scheduleFidelityReadback(urgent = false) {
    if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return;
    const active = loop.isActive(), idle = !urgent && isIdleMobile();
    if (active && (urgent || performance.now() - lastFidelityPollAt >= pollGapMs(idle))) {
      later('fidelity.readback', () => {
        if (urgent || performance.now() - lastFidelityPollAt >= pollGapMs(isIdleMobile())) runFidelityReadback(false);
      }, 2.0);
    }
    const wantDelay = idle ? (active ? FIDELITY_IDLE_POLL_MIN_MS : 240) : (active ? 180 : 16);
    if (fidelityReadbackTimer && wantDelay >= fidelityReadbackTimerDelay) return;
    clearFidelityReadbackTimer();
    fidelityReadbackTimerDelay = wantDelay;
    fidelityReadbackTimer = setTimeout(() => {
      fidelityReadbackTimer = 0;
      fidelityReadbackTimerDelay = 0;
      if (!fidelityGlAttached || !fidelity.hasPendingReadback()) return;
      if (inFrame(deps)) {
        scheduleFidelityReadback(urgent);
        return;
      }
      if (loop.isActive()) {
        // A true result means we polled. Returning it to later() would
        // request another slice even though this timer owns the retry.
        later('fidelity.readback', () => { runFidelityReadback(false); }, 2.0);
        scheduleFidelityReadback(false);
        return;
      }
      runFidelityReadback(true);
    }, wantDelay);
  }

  // A long busy run still coalesces its repaints. The first skip after a
  // quiet stretch gets through on the handover that counted it, even if a
  // routine fps refresh just painted the old count.
  let lastSkipAt = performance.now(), isolatedSkip = false, paintedSkips = 0;
  const paintLatencyTask = () => {
    // The loop can stop between queueing this task and running it. In that
    // case there is no next frame to refresh the last count of a burst.
    const f = pendingLatencyForce || isolatedSkip || (
      (paintedSkips !== syncSkipsSeen || paintedHitches !== syncMon.hitches()) && !loop.isActive());
    pendingLatencyForce = false;
    paintLatency(f);
    isolatedSkip = false;
  };

  function schedulePaintLatency(force = false) {
    if (toplineOff) return;      // (put away it is not painted, and brought back it is at once: setTopline. So it is for every visitor who has not asked for it, and the time it takes is a picture's: loop.js, withPicture)
    if (force) pendingLatencyForce = true;
    withPicture('meter.paint', paintLatencyTask);
  }

  function syncChanged() {
    const skips = syncMon.skips(), lostAt = syncMon.lostAt(), more = skips !== syncSkipsSeen;
    metaDirty = true;
    if (more || lostAt !== syncLostSeen) {
      const at = performance.now();
      if (syncSkipsSeen === 0 || at - lastSkipAt >= METER_MAX_AGE_MS) isolatedSkip = true;
      lastSkipAt = at;
      if (more) skipMeter.changed(syncSkipsSeen, skips, at);
      syncSkipsSeen = skips; syncLostSeen = lostAt;
      if (more) deps.getSkipLog()?.onSkipsChanged();
      schedulePaintLatency(more && (!loop.isActive() || at - lastMeterRefresh >= METER_INTERVAL_MS));
      clearTimeout(syncFade);
      syncFade = setTimeout(() => schedulePaintLatency(true), 1600);      // (the mark goes from red to amber, and at rest the rate goes back to what it is with nothing missing)
    } else schedulePaintLatency(false);
  }

  // A frame has one presentation tag, but either or both panes can draw in it.
  // Keep their origins separately. A pane-less receipt would match any gesture.
  const syncDrawSerial = new Int32Array(64).fill(-1);
  const patternDrawPerf = new Float64Array(64), surfaceDrawPerf = new Float64Array(64);
  const receipts = new Uint8Array(64), HANDED = 1, SHOWN = 2;

  function notePaneStage(log, pane, frameDrawnPerfT, at, stage) {
    if (!(at >= frameDrawnPerfT)) return; // absent pane (NaN) or a timestamp before its draw
    if (stage === HANDED) log.noteFrameHanded?.({ pane, handoffPerfT: at, frameDrawnPerfT });
    else log.noteFrameShown?.({ pane, shownPerfT: at, frameDrawnPerfT });
  }

  function noteFrameStage(sn, at, stage) {
    const i = sn & 63;
    if (!(sn >= 0) || syncDrawSerial[i] !== sn || (receipts[i] & stage) || !Number.isFinite(at)) return;
    if (!(at >= patternDrawPerf[i] || at >= surfaceDrawPerf[i])) return;
    receipts[i] |= stage;
    const log = deps.getSkipLog();
    if (!log) return;
    notePaneStage(log, 'pattern', patternDrawPerf[i], at, stage);
    notePaneStage(log, 'surface', surfaceDrawPerf[i], at, stage);
  }

  function acceptShown(n, at) { noteFrameStage(n, at, SHOWN); }
  const syncProbe = createPresentationProbe((n, at) => {
    if (!syncProbeOn) return;
    if (syncMon.presented(n, at, acceptShown)) syncChanged();
  });      // (a time that comes back after it was switched off is let go)
  if (syncProbe) syncProbe.set(syncProbeOn);
  /** Are the browser's times the count? Where it can be asked, is asked, and its times are trusted. */
  const syncByShown = () => !!syncProbe && syncProbeOn && syncTrust;
  syncMon.setTrust(syncByShown());

  const screenLink = createScreenLink({
    patch: () => {
      const boxes = [deps.isShown2?.() && deps.getC2El?.(), deps.isShown3?.() && deps.getC3El?.()].filter(Boolean).map((el) => el.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height), at = patchOf(boxes[0]);
      return at && { ...at, every: Math.max(1, screenHz().every || 1) };
    },
    onHeld: (t, n, how, hz, picture) => { const counted = picture ? syncMon.pictureStood(t, n, hz) : syncMon.screen(t, n, how, hz); if (counted) syncChanged(); return counted; },
    onChange: () => { metaDirty = true; paintAll(); },
    onMac: (share, sure) => { metaDirty = true; syncMon.macHad(share, sure); deps.getSkipLog()?.noteCompositor?.(share); },
  });
  // The opt-in WebKit lab stamps the actual submitted serial. An independent
  // animation callback would keep counting while the page had stopped.
  const strip = typeof window !== 'undefined' && window.location?.hostname === '127.0.0.1'
    && window.navigator?.webdriver ? window.__orbiflowStrip : null;
  if (strip) strip.missed = serial => {
    if (!syncMon.missedSerial(serial)) return false;
    syncChanged();
    return true;
  };

  let seenAt = 0;
  /** The monitor's numbers, with what the helper says of the screen beside them (what the mark and its note are made from). */
  function syncStats() {
    const st = syncMon.stats();
    // Configuration at flush explains missing timestamps. It cannot
    // establish whether any two eligible reports actually arrived.
    st.stood.probe = !syncProbe ? 'unavailable' : !syncProbeOn ? 'off' : syncTrust ? 'counted' : 'diagnostic';
    st.screen = screenLink.stats();
    // (the page has moved for a second and a half and nobody saw a picture move there, as in the black middle of one: what is lost of it is not known)
    const now = performance.now(), moves = syncSerialT > 0 && now - syncSerialT < 300 && st.fpsFrames * (1000 / (st.fpsFull || 60)) > 900;
    if (!moves || st.screen.flow) seenAt = now;
    st.screen.picture &&= now - seenAt < 1500;
    if (strip?.watching()) st.screen = { state: 'watching', asked: true, strip: true, picture: true };
    return st;
  }

  /** Listen to the helper, or stop; `keep` writes it down for this browser's next visit (never for a helper at an address of its own: the checks'). */
  function setScreenWatch(on, { keep = true, url = null } = {}) {
    const ok = screenLink.set(on, url);
    if (ok && keep && !url) { try { localStorage.setItem(SCREEN_KEY, on ? '1' : '0'); } catch { /* a page that may keep nothing still listens */ } }
    return ok;
  }

  function initScreenWatch() {
    let kept = null;
    try { kept = localStorage.getItem(SCREEN_KEY) ?? localStorage.getItem('fn-sync-screen'); } catch { /* nothing kept */ }
    if (syncCfg.screen !== null) return setScreenWatch(syncCfg.screen);
    const nav = globalThis.navigator || {};
    const by = { kept, owner: OWNER_DEVICE_ID_SET.has(visitor.deviceId), ua: nav.userAgent, touch: nav.maxTouchPoints };
    if (screenByDefault(by)) setScreenWatch(true, { keep: false });
  }

  /** What the page was doing in the frame just drawn, for a frame that took long (vsync.js keeps it with the frame). */
  function frameNote() {
    const parts = [], over = syncMon.overlapOf(syncSerialT);
    if (over) parts.push(overlapWords(over));
    if (syncLagT === syncSerialT && syncLag >= 1.5) parts.push(`its script began ${syncLag.toFixed(1)} ms late`);
    if (sceneStats.fullRebuilds > syncRebuildsSeen) parts.push(`the tiles were walked afresh${sceneStats.lastRebuildWhy ? ` (${sceneStats.lastRebuildWhy})` : ''}`);
    // Attribute top-2 perf.js stages for this frame (works for Fluid/Jets, sliders, both(), and steady crawls).
    const rec = perf.ring(1)[0];
    let addedPerf = 0;
    if (rec && rec.stages && rec.tRaf === syncSerialT) {
      let top1Name = '', top1Ms = 0, top2Name = '', top2Ms = 0;
      for (const [k, v] of Object.entries(rec.stages)) {
        if (!(v >= 0.5)) continue;
        if (v > top1Ms) { top2Name = top1Name; top2Ms = top1Ms; top1Name = k; top1Ms = v; }
        else if (v > top2Ms) { top2Name = k; top2Ms = v; }
      }
      if (top1Name) { parts.push(`${top1Name} ${top1Ms.toFixed(1)} ms`); addedPerf++; }
      if (top2Name) { parts.push(`${top2Name} ${top2Ms.toFixed(1)} ms`); addedPerf++; }
    }
    if (!addedPerf) {
      const times = deps.getTimes();
      const add = (name, ms) => { if (ms >= 1) parts.push(`${name} ${ms.toFixed(1)} ms`); };
      if (times && syncDrew2 === syncSerial) { add('scene', times.scene); add('paint', times.paint); add('weave', times.weave); add('collars', times.collars); }
      if (times && syncDrew3 === syncSerial && times.gl3) for (const [k, v] of Object.entries(times.gl3)) if (typeof v === 'number') add(`surface ${k}`, v);
    }
    return parts.join(', ');
  }

  onMade((what) => syncMon.made(what, performance.now()));
  // (frames drawn ahead, frame clock, and post-frame end clock are owned by loop.js)
  loop.configure({
    perf,
    onHandoverEvent: (t, late, rafLagMs, drawMs, drainMs, sinceDue) => {
      if (drawMs >= 0) syncMon.overlap(t, drawMs, drainMs, sinceDue);
      // ahead.js reports the next beat before running its draws. An older
      // beat cannot belong to the current serial, even if its callback is late.
      if (t > syncSerialT && late >= 0) noteFrameStage(syncSerial, t + late, HANDED);
      if (syncMon.handed(t, late, rafLagMs)) syncChanged();
    },
    onClockEvent: (t, restedMs) => {
      lookAtCard();
      // Nothing was due in a rest: the time over it is no picture's. (A picture drawn since the last beat, at the hand's own
      // event as the Unfold's scrubber draws, has ended the rest: the next one follows that.)
      const rested = restedMs > REST_MS && !(syncSerialT > beatT);
      beatT = t;
      if (syncMon.clock(t, rested ? restedMs : Math.min(restedMs, REST_MS), performance.now() - t)) { metaDirty = true; clearTimeout(hzPaint); hzPaint = setTimeout(() => schedulePaintLatency(true), 200); }
      if (rested) latencyMeter.breakStreak();
    },
    onFrameEnd: (n, at, drawT, start, end) => {
      if (syncMon.ended(n, at, frameNote, drawT, start, end)) syncChanged();
      syncRebuildsSeen = sceneStats.fullRebuilds;
      // At 120 Hz the line is painted with a picture (loop.js, withPicture). At 60
      // it waits for time left over, and during slow Play none may come. After timing
      // the frame, service just the overdue meter. Keep expensive probes deferred.
      if (!toplineOff && (isolatedSkip || at - lastMeterRefresh >= METER_MAX_AGE_MS) &&
          !isFrameHandoverPending() && loop.cancelLater('meter.paint')) paintLatencyTask();
    },
  });

  function sizeLatencyCanvas() {
    if (!fpsCanvas || !fpsCtx) return;
    const dpr = screenDensity();
    const nextW = Math.max(120, Math.min(FPS_W, Math.round(fpsCanvas.clientWidth || FPS_W)));       // (as wide as the line it stands in lets it be)
    if (nextW !== fpsW) meterMinPx = 11;
    fpsW = nextW;
    const pw = Math.round(fpsW * dpr), ph = Math.round(FPS_H * dpr);
    if (fpsCanvas.width !== pw || fpsCanvas.height !== ph) {
      fpsCanvas.width = pw;
      fpsCanvas.height = ph;
    }
    fpsDpr = dpr;
    paintLatency(true);
  }

  /** The line at the top, and the note that says more of it. */
  function paintAll() {
    paintLatency(true);
    syncLatencyMeta();
  }
  const getMeterFit = () => ({ ...meterFit });

  const paceOpts = { hz: 60, div: 1 };

  /**
   * The screen's refresh rate as the page has it: the beat of the browser's frame clock, measured while the page moves
   * (vsync.js, clock()). Before anything has moved (`sure` false) it is what the pattern's pacer made of the clock when
   * the page opened or came back into view (its probe of 14 frames). `paceHz` and `every`: the rate the pacer of the
   * last frame went by, and every how-manyth refresh it drew (the note says so where the two rates differ).
   */
  function screenHz() {
    let pace = { hz: 60, div: 1 };
    const motionPacer = deps.getMotionPacer();
    if (motionPacer) {
      try { pace = { hz: motionPacer.hz() || 60, div: motionPacer.div() || 1 }; } catch { /* (the pacer is made further down: not yet) */ }
    }
    const c = syncMon.clockHz(), drawn = syncSerial >= 0;
    if (c > 0) return { hz: c, sure: true, paceHz: drawn ? paceOpts.hz : pace.hz, every: drawn ? paceOpts.div : pace.div };
    return { hz: pace.hz, sure: false, paceHz: pace.hz, every: pace.div };
  }

  // Keep zero hitches and pops visible. Details still feed the tooltip and episode.
  function meterFace(now = performance.now()) {
    const st = latencyMeter.stats(), synced = syncStats();
    const rate = st.n === 0 ? 0 : syncMon.fpsLine(now), full = synced.fpsFull;
    const fps = fmtFps(rate);
    const pageOnly = pageTimingOnly(synced);
    const fpsUnit = synced.frames && pageOnly ? 'fps*' : 'fps';
    const lateStarts = synced.measuresLateStarts ? synced.webkitBegunLate : undefined;
    const fpsTone = st.n === 0 ? 'faint' : rate < 0.45 * full ? 'bad' : rate < 0.85 * full ? 'warn' : 'ink';
    const sm = syncMark(synced, now);
    const hitches = synced.hitches, hitchText = hitches === 1 ? '1 hitch' : `${hitches} hitches`;
    const hitchTone = sm.skips ? sm.skipTone : hitches ? 'warn' : st.n === 0 ? 'faint' : 'muted';
    const hz = String(Math.round(screenHz().hz));
    const fidSt = fidelity.get();
    const fm = fidelityMark(fidSt, now);
    const pops = fm.popsText, popTone = st.n === 0 && fidSt.pops === 0 ? 'faint' : fm.popTone;
    const ghost = fm.ghostText ? (fm.ghostFrames === 1 ? '1 ghost' : `${fm.ghostFrames} ghosts`) : '';
    const ghostTone = ghost ? fm.ghostTone : 'muted';
    return {
      fps, fpsUnit, fpsTone, hz, screenHz: Number(hz), hitches, hitchText, hitchTone, sm, skipCount: synced.skips,
      pageTimingOnly: pageOnly, screenSkips: synced.screenSkips, lateStarts,
      pops, popTone, grade: fm.grade,
      ghostFrames: fm.ghostFrames, ghost, ghostTone,
      ghostGrade: fm.ghostGrade, ghostScore: fm.ghostScore, ghostMax: fm.ghostMax, lastGhostAt: fm.lastGhostAt,
      quality: qualityName(), tcReading,
      text: `${fps} ${fpsUnit} · ${hitchText} · ${pops}${ghost ? ` · ${ghost}` : ''}${tcReading ? ` · TC ${tcReading}` : ''}`,
    };
  }

  function toplineReading() {
    const f = meterFace();
    return {
      hitches: f.hitches, paintedHitches: toplineMode() === 'on' ? paintedHitches : undefined,
      paintedLine: toplineMode() === 'on' ? paintedLine : undefined,
      screenHz: f.screenHz, pageTimingOnly: f.pageTimingOnly, lateStarts: f.lateStarts,
      screenSkips: f.screenSkips, sharpnessGrade: f.grade, quality: f.quality, ghostFrames: f.ghostFrames,
    };
  }

  function paintLatency(force = false, now = performance.now(), as = null) {
    if (!fpsCtx) return;
    if (!force && now - lastMeterRefresh < METER_INTERVAL_MS) return;
    // (`as`: a check paints the line once as it would stand with other parts in it, fn.meterAs)
    let f = meterFace(performance.now());
    if (as) f = { ...f, ...as, sm: { ...f.sm, ...(as.sm || {}) } };
    const sm = f.sm;
    // A delayed loss can update the skip audit on an existing hitch.
    const key = `${f.skipCount}|${f.fps}|${f.fpsUnit}|${f.fpsTone}|${f.hitchText}|${f.hitchTone}|${f.pops}|${f.popTone}|${f.ghost}|${f.ghostTone}|${f.tcReading}|${deps.isDark() ? 1 : 0}|${fpsDpr}|${fpsW}|${as ? '' : meterMinPx}|${sm.dot}|${sm.solid ? 1 : 0}|${sm.ring ? 1 : 0}`;
    // An early update for one loss mustn't postpone the next regular
    // refresh if more losses follow on a busy screen.
    if (!isolatedSkip || now - lastMeterRefresh >= METER_INTERVAL_MS) lastMeterRefresh = now;
    if (!as) paintedSkips = syncSkipsSeen;
    if (!force && key === lastMeterKey) return;
    lastMeterKey = key;

    const ctx = fpsCtx;
    ctx.setTransform(fpsDpr, 0, 0, fpsDpr, 0, 0);
    ctx.clearRect(0, 0, fpsW, FPS_H);
    ctx.textBaseline = 'middle';
    const y = FPS_H * 0.5 + 0.5;
    const LEAD = 3, AFTER = sm.ring ? 12.5 : 11;
    const fontOf = (kind, px) => (kind ? `650 ${px}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` : `500 ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`);
    // Fit each candidate once and draw from its measured positions. On an iPad the
    // full line fits, so no second measurement of the same text is needed.
    const fit = (list, px) => placeLine(list, (text, kind) => {
      ctx.font = fontOf(kind, px);
      return ctx.measureText(text).width;
    }, (LEAD + AFTER) * px / 11);
    // Preserve the three-digit slots as long as possible on narrow screens.
    const room = 0.96 * fpsW;
    // Choose separators by available space before a warning arrives. Otherwise
    // adding one trailing value moves every count on a narrow card.
    const compact = fpsW < 340;
    let slots = true, px = 11;
    let segs = meterParts(f, meterPal, true, compact), line = fit(segs, px);
    if (!compact && line.width > room) {
      segs = meterParts(f, meterPal, true, true);
      line = fit(segs, px);
    }
    if (line.width > room) {
      slots = false;
      segs = meterParts(f, meterPal, false, true);
      line = fit(segs, px);
    }
    while (px > 7 && line.width > room) {
      px -= 0.5;
      line = fit(segs, px);
    }
    // Keep the live status line's script size steady while zooming in and out (his note of Sun 13 Dec 2026, 14:46):
    // once a narrow viewport shrinks px, hold that size until the meter resets or resizes rather than bouncing.
    if (!as) {
      if (px > meterMinPx) { px = meterMinPx; line = fit(segs, px); }
      else meterMinPx = px;
    }
    meterFit = { px, showGrade: false, slots };
    const k = px / 11, dotX = (LEAD + 3.5) * k;
    ctx.beginPath();
    if (sm.solid) { ctx.fillStyle = meterPal[sm.dot]; ctx.arc(dotX, y - 0.5, 3.3 * k, 0, 2 * Math.PI); ctx.fill(); }
    else { ctx.strokeStyle = meterPal[sm.dot]; ctx.lineWidth = 1.4 * k; ctx.arc(dotX, y - 0.5, 2.7 * k, 0, 2 * Math.PI); ctx.stroke(); } // hollow by the frame clock alone
    if (sm.ring) { ctx.beginPath(); ctx.strokeStyle = meterPal.screen; ctx.lineWidth = 1.1 * k; ctx.arc(dotX, y - 0.5, 5.7 * k, 0, 2 * Math.PI); ctx.stroke(); }
    for (let i = 0; i < segs.length; i++) {
      const g = segs[i];
      ctx.font = fontOf(g[1], px);
      ctx.fillStyle = g[2];
      ctx.fillText(g[0], line.at[i].x, y);
    }
    if (!as) {
      paintedLine = f.text;
      paintedHitches = f.hitches;
      // Preserve the audit of lost pictures at paint time, even when one
      // affected frame accounts for many pictures or just a late start.
      if (skipMeter.submitted(f.skipCount, performance.now())) deps.getSkipLog()?.onSkipMeterSubmitted?.();
    }
    // (the line stays at the top of the screen over whatever the page scrolls under it: the ground behind it is only
    // as wide as what is written, page.css; avoid style invalidation mid-motion unless width grows > 4 px)
    const tab = Math.min(fpsW, Math.ceil(line.width) + 10);
    if (fpsBtn && (fpsTabW === 0 || tab > fpsTabW + 4 || (force && fpsTabW - tab > 16))) {
      fpsTabW = tab;
      fpsBtn.style.setProperty('--fps-tab', `${tab}px`);
      fpsBtn.parentElement?.style?.setProperty('--fps-tab', `${tab}px`);
    }
  }

  /** What the note says of the level of detail: which, and who chose it. */
  function qualityNote() {
    let q = qualityNow;
    const governor = deps.getGovernor();
    if (governor) {
      try { q = governor.snapshot(); } catch { /* (the governor is made further down: not yet) */ }
    }
    if (!q || !qualityName(q)) return '';
    const isSofter = q.size < 1, softer = isSofter ? ` The graphics card was late, so a picture has ${Math.round(100 * q.size)} % of its width for now.` : '';      // (plan-late.js, SOFTER)
    const who = q.mode === 'manual' ? 'held there by the address (tier=)' : q.mode === 'locked' && q.tier === 0 && !isSofter ? 'this device draws everything in full' : 'the page lowers the detail by itself while frames come late, and raises it again';
    return ` Quality: ${qualityName(q)} (level ${q.tier + 1} of ${Math.max(3, q.tier + 1)}; ${who}).${softer}`;
  }

  function syncLatencyMeta() {
    if (!fpsBtn) return;
    const st = latencyMeter.stats(), synced = syncStats();
    const tcNote = !tcReading ? '' : tcReading === '…'
      ? ' Time + Color (TC) is waiting for comparable samples at the requested time shifts.'
      : ` Time + Color (TC) discrepancy is about ${tcReading} on a 0–255 scale. It estimates the mean absolute difference in compressed dye RGB after the expected time and color shifts. Lower means closer.`;
    const syncTxt = 'Pops flag abrupt image or rendering changes. Ghosts flag motion where blur was missing or incomplete. Both are estimates. ' + syncTitle(synced, { ahead: framesAhead() }) + qualityNote() + tcNote + ' ' + fidelityTitle(fidelity.get());
    // (the Hertz in the tooltip: the screen's rate by the frame clock, and how the page's pacer stands to it)
    const scr = screenHz();
    const scopeNote = pageTimingOnly(synced)
      ? (typeof screen !== 'undefined' && screen.isExtended ? 'Page timing only. Multiple displays are connected. ' : 'Page timing only. ')
      : '';
    const screenTxt = screenRateNote(scr.hz, { paceHz: scr.paceHz, every: scr.every, phone: SYNC_ANDROID });
    if (st.n === 0) {
      fpsBtn.title = `${scopeNote}Frames per second, hitches, pops and ghosts during motion. ${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`;
      fpsBtn.setAttribute('aria-label', `${scopeNote}Frames a second: nothing has moved yet. ${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`);
      return;
    }
    // ("came late", not "skips": the note has one count of skips, the sync mark's. This one is the frame clock's part of
    // it within the last frames timed, and stays 0 for a picture handed over late in a frame that came on time.)
    const detail = st.drawGaps
      ? `${st.drawGaps} draw gap${st.drawGaps === 1 ? '' : 's'} longer than two target intervals in the last ${st.n} intervals. Gaps alone cannot confirm a display skip. `
      : '';
    const msg = `${fmtFps(synced.fpsLine)} frames a second over the last ${synced.fpsFrames} frames of motion (pattern & surface): ${Math.round(synced.fpsFull)} less the pictures left out in that time. ${scopeNote}Of the last ${st.n} (${st.skips} of them came late): worst ${fmtFps(st.worstFps)} fps (${fmtMs(st.worstMs)}), 1% ${fmtFps(st.p99Fps)} fps (${fmtMs(st.p99Ms)}), 5% ${fmtFps(st.p95Fps)} fps (${fmtMs(st.p95Ms)}), median ${fmtFps(st.medianFps)} fps (${fmtMs(st.medianMs)}). ${detail}${screenTxt} ${syncTxt} Click to reset.${TOPLINE_HINT}`;
    fpsBtn.title = msg;
    fpsBtn.setAttribute('aria-label', msg);
  }

  function recordFrame(stream, t, pace = null) {
    if (!Number.isFinite(t) || t <= 0) return; // syncMon.frame would return the previous serial
    const src = pace || deps.getMotionPacer().snapshot();
    paceOpts.hz = src.hz;
    paceOpts.div = src.div;
    // (Firefox goes on calling a hidden page, one opened out of sight too, after 1, 2, 4 and 8 s: nobody waits for those pictures)
    if (typeof document !== 'undefined' && document.hidden) { syncMon.away(); latencyMeter.breakStreak(); }
    const sn = syncMon.frame(stream, t, src.hz, src.div, directDraw);
    if (syncMon.skips() !== syncSkipsSeen || syncMon.lostAt() !== syncLostSeen) syncChanged();      // (a skip that waited for the browser's word and got none is counted with this frame)
    const i = sn & 63, isFirst = sn !== syncSerial;            // (the first of the page's streams to draw in this animation frame)
    if (isFirst) {
      syncSerial = sn;
      syncSerialT = t;
      syncDrawSerial[i] = sn;
      patternDrawPerf[i] = surfaceDrawPerf[i] = NaN;
      receipts[i] = 0;
      if (syncProbe) syncProbe.mark(sn);
      if (strip) strip.mark(sn);
    }
    if (stream === 'surface') {
      if (syncDrew3 !== sn) surfaceDrawPerf[i] = performance.now();
      syncDrew3 = sn; syncDrew3T = t;
    } else {
      if (stream === 'pattern' && syncDrew2 !== sn) patternDrawPerf[i] = performance.now();
      syncDrew2 = sn;
    }
    if (syncMon.holding()) { const pace = { ...paceOpts }; syncMon.inTurn(() => timeFrame(stream, t, pace)); }
    else timeFrame(stream, t, paceOpts);
    // (the last of all: the line goes over with this picture, loop.js, withPicture)
    if (isFirst) loop.armFrameEnd(sn, t);
  }
  function timeFrame(stream, t, pace) {
    const r = latencyMeter.frame(stream, t, pace);
    if (r.dt > 0) {
      metaDirty = true;
      if (r.newWorst || t - lastMeterRefresh >= METER_INTERVAL_MS) schedulePaintLatency(r.newWorst);
    }
  }

  function noteDragCadenceFrame(t, opts = {}) {
    if (syncMon.noteDragFrame(t, opts)) {
      syncChanged();
      return true;
    }
    return false;
  }

  /** The painter of the pane `stream` had nothing to draw at the beat of time `t`. */
  const noteStill = (stream, t) => syncMon.idle(t, deps.goesIn?.() === stream ? stream : '');

  function endStreak(stream) {
    if (!stream || stream === 'pattern') deps.onEndPatternStreak();
    syncMon.inTurn(() => latencyMeter.breakStreak(stream));
    syncMon.rest(stream, !!stream && deps.goesIn?.() === stream);
    hearClock();
    deps.getSkipLog()?.onMotionEnd();
    if (metaDirty) {
      paintAll();
      metaDirty = false;
    }
    scheduleGlErrorCheck(performance.now(), { atRest: true });
  }

  // A beat too slow for sixty pictures a second is a slow page's, or all that the browser gives: to a page on a phone that
  // saves its battery, 30 a second. Under the pictures the two are alike, and with nothing drawn they are not (clock-rate.js):
  // so where a motion ends in which the beat was such a one, a few frames more are asked for, and nothing is drawn in them.
  // (Not while something else moves on, as the Clocks do when the hand has let go: they ask for their own.)
  let hearing = 0;
  function hearClock() {
    if (hearing || !syncMon.doubtsClock() || typeof requestAnimationFrame !== 'function' || document.hidden) return;
    let left = 10;
    const hear = () => { hearing = --left > 0 && syncMon.doubtsClock() ? requestBeat(hear) : 0; };
    hearing = requestBeat(hear);
  }

  function setTopline(on, keep = true) {
    if (toplineOff !== !on) skipMeter.cancelPending();
    toplineOff = !on;
    rootEl.classList.toggle('no-topline', toplineOff);
    if (keep) {
      try {
        if (toplineOff) localStorage.setItem(TOPLINE_KEY, '0');
        else if (defaultToplineOn) localStorage.removeItem(TOPLINE_KEY);
        else localStorage.setItem(TOPLINE_KEY, '1');
      } catch { /* nothing kept */ }
    }
    if (!toplineOff) { sizeLatencyCanvas(); metaDirty = true; }
    // (the pictures stand a line higher or lower: the main one is fitted to the window anew)
    deps.fitMain();
    return !toplineOff;
  }

  /** The count of skips begins again, and what is told of it with it. */
  function resetSkips() {
    syncDrawSerial.fill(-1);
    syncMon.reset();
    skipMeter.reset();
    syncSkipsSeen = 0;
    syncLostSeen = -Infinity;
    perfSkipsSeen = 0;
  }

  function resetSyncMeters({ notifySkipLog = false, clearProbes = false, resetLatency = false, resetPerf = false, clearGpu = false } = {}) {
    if (notifySkipLog) deps.getSkipLog()?.onSyncReset();
    if (clearProbes) probes.reset();
    if (resetLatency) latencyMeter.reset();
    resetSkips();
    fidelity.reset();
    screenLink.reset();
    if (resetPerf) perf.reset();
    lastSkipAt = performance.now(); isolatedSkip = false;
    if (clearGpu) gpuCursors.clear();
    meterMinPx = 11;
    metaDirty = false;
    paintAll();
  }

  if (fpsBtn) {
    rootEl.classList.toggle('no-topline', toplineOff);
    if (typeof window !== 'undefined') {
      // (D alone too, since his note of Fri 11 Dec 2026, 21:51: "Pressing D on iPad and other keyboards should
      //  enable the debug mode, which shows the skips and ghosts". Not while a field has the keyboard; with Cmd or
      //  Ctrl it was there before, and is kept: an iPad's browser takes that chord for its bookmarks.)
      window.addEventListener('keydown', (ev) => {
        if (ev.code !== 'KeyD' && ev.key !== 'd' && ev.key !== 'D') return;
        const chord = !ev.altKey && !ev.shiftKey && (APPLE_KEYS ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey);
        const alone = !ev.altKey && !ev.metaKey && !ev.ctrlKey && !isTypingTarget(document.activeElement);
        if (!chord && !alone) return;
        ev.preventDefault();                                                   // (no bookmark)
        if (!ev.repeat) setTopline(toplineOff);
      });
    }
    const refreshNote = () => { if (metaDirty) { syncLatencyMeta(); metaDirty = false; } };
    fpsBtn.addEventListener('click', () => resetSyncMeters({ notifySkipLog: true, resetLatency: true }));
    fpsBtn.addEventListener('pointerenter', refreshNote);
    fpsBtn.addEventListener('focus', refreshNote);
    const hideBtn = fpsHideBtn || fpsBtn.parentElement?.querySelector?.('#fps-hide');
    if (hideBtn) {
      hideBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setTopline(false, true);
      });
    }
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', () => {
    skipMeter.cancelPending();
    syncDrawSerial.fill(-1);
    syncMon.away();
    latencyMeter.breakStreak();      // (Firefox's last call to the hidden page can be 8 s old when it comes back)
  });

  // (the tooltip's refresh rate depends on that probe until something moves: written once it is done, and once more for a slow start)
  const paintAfterProbe = () => { for (const ms of [450, 1500]) setTimeout(() => { metaDirty = true; paintLatency(true); }, ms); };

  function applyTheme(dark) {
    meterPal = dark
      ? { ink: '#ececf0', muted: '#9a9aa6', faint: '#6e6e7a', warn: '#f08a4b', bad: '#f46b6b', ok: '#5fd08a', screen: '#6aa9ff' }
      : { ink: '#1a1a1f', muted: '#62615a', faint: '#8a8a93', warn: '#c2500a', bad: '#c82333', ok: '#1f8a4c', screen: '#1d6fd8' };
    paintLatency(true);
  }

  function noteFrameLag(lag, t) {
    syncLag = lag;
    syncLagT = t;
  }

  function fillEndSkipInfo(endInfo) {
    const curSkips = syncMon.skips(), skip = curSkips !== perfSkipsSeen, lastEv = skip ? syncMon.lastEvent() : null;
    perfSkipsSeen = curSkips;
    endInfo.skip = skip;
    endInfo.lateKind = lastEv ? lastEv.kinds.join('+') : skip ? 'late' : '';
    endInfo.cause = lastEv ? lastEv.cause : '';
  }

  function resetReproMetrics() {
    resetSyncMeters({ clearProbes: true, resetLatency: true, resetPerf: true, clearGpu: true });
  }

  function latencyApi() {
    return {
      get: () => latencyMeter.stats(),
      reset: () => { latencyMeter.reset(); metaDirty = false; paintAll(); },
    };
  }

  function syncApi() {
    return {
      get: () => {
        const st = syncStats();
        return {
          ...st,
          ahead: framesAhead(),
          probe: syncProbeOn,
          byShown: syncByShown(),
          canSee: !!syncProbe,
          screenHz: screenHz().hz,
          paceHz: screenHz().paceHz,
          mark: { ...syncMark(st, performance.now()), face: meterFace().text, hz: meterFace().hz },
        };
      },
      reset: () => resetSyncMeters({ notifySkipLog: true, clearGpu: true }),
      // Test a single paint with synthetic readings, e.g. { hitchText: '16 hitches' }.
      hitches: () => syncMon.hitches(),
      paintAs: (as = {}) => { paintLatency(true, performance.now(), as); return getMeterFit(); },
      skips: () => syncMon.skips(),
      /* (the screen's measured refresh rate, and the rate the pacer of the last frame went by; cheap: for a tool that asks ten times a second) */
      hz: () => ({ clock: syncMon.clockHz(), pace: syncSerial >= 0 ? paceOpts.hz : 0 }),
      /* (the frames after number `since`, each [number, frame time, due after the one before, the browser's time for it, handed over after]: for tools/sync-android.mjs) */
      frames: (since = -1) => syncMon.trace(since),
      set: (cfg = {}) => {
        let changed = false;
        if (cfg.ahead !== undefined) { autoPlay = false; setFramesAhead(!!cfg.ahead); changed = true; }
        if (cfg.probe !== undefined) { syncProbeOn = !!cfg.probe; if (syncProbe) syncProbe.set(syncProbeOn); changed = true; }
        /* (trust: the browser's times are the count, as in Chrome on Android) */
        if (cfg.trust !== undefined) { syncTrust = !!cfg.trust; changed = true; }
        if (changed) { syncMon.setTrust(syncByShown()); resetSkips(); paintAll(); }
        /* (screen: true or false, or a helper's own port or address on this computer, which is not kept) */
        if (cfg.screen !== undefined) setScreenWatch(!!cfg.screen, { url: typeof cfg.screen === 'string' || typeof cfg.screen === 'number' ? cfg.screen : null, keep: cfg.keep !== false });
        return { ahead: framesAhead(), probe: syncProbeOn, byShown: syncByShown(), canSee: !!syncProbe, screen: screenLink.stats().asked };
      },
    };
  }

  function fidelityApi() {
    return {
      get: () => fidelity.get(),
      mark: (now = performance.now()) => fidelityMark(fidelity.get(), now),
      reset: () => { fidelity.reset(); metaDirty = true; paintAll(); },
      suppress: (ms = 350, opts) => fidelity.suppress(ms, opts),
      injectPop: (d = {}) => { fidelity.injectPop(d); metaDirty = true; paintAll(); return fidelity.get(); },
      noteTransition: (k, d = {}) => fidelity.noteTransition(k, d),
      sampleCanvasPixels: (rgba, w, h, opts = {}) => fidelity.sampleCanvasPixels(rgba, w, h, opts),
    };
  }

  return {
    latencyMeter,
    syncMon,
    fidelity,
    looker: probes.looker,
    inTurn: probes.inTurn,
    createRuns: probes.createRuns,
    shrink: probes.shrink,
    lookSoon: probes.lookSoon,
    screenLink,
    markViewSwitch,
    checkViewSwitch,
    runNonFluidProbe: probes.runNonFluidProbe,
    maybeScheduleNonFluidProbe: probes.maybeScheduleNonFluidProbe,
    maybeScheduleSurfaceProbe: probes.maybeScheduleSurfaceProbe,
    clearSurfaceProbe: probes.clearSurfaceProbe,
    triggerImmediateProbe: probes.triggerImmediateProbe,
    scheduleGlErrorCheck,
    noteGpuMetrics,
    /** What the card took for a picture since the last call, in ms, on the average; 0 where the browser told nothing of it. */
    takeCardMs() {
      const ms = cardCount > 0 ? cardSum / cardCount : 0;
      cardSum = 0; cardCount = 0;
      return ms;
    },
    clearFidelityReadbackTimer,
    ensureFidelityGlAttached,
    runFidelityReadback,
    scheduleFidelityReadback,
    schedulePaintLatency,
    sizeLatencyCanvas,
    screenHz,
    setTcDiscrepancy,
    meterFace, toplineReading,
    // Only the opt-in localhost WebKit frame reader can receive these.
    onStripSubmission: strip?.submitted,
    getSkipMeter: () => skipMeter.snapshot(syncMon.skips(), performance.now()),
    resetSkipMeterWindow: skipMeter.resetWindow,
    paintLatency,
    syncLatencyMeta,
    syncPlayPacing, recordFrame,
    /** When a picture was last drawn, by either pane or by one of them. */
    lastFrameAt: (stream) => (stream === 'surface' ? syncDrew3T : syncSerialT),
    noteDragCadenceFrame,
    noteStill, endStreak,
    setTopline,
    syncStats,
    setScreenWatch,
    initScreenWatch,
    paintAfterProbe,
    applyTheme,
    noteFrameLag,
    fillEndSkipInfo,
    resetReproMetrics,
    latencyApi,
    syncApi,
    fidelityApi,
    qualityName,
    getQualityNow: () => qualityNow,
    setQualityNow: (q) => { qualityNow = q; },
    markMetaDirty: () => { metaDirty = true; },
    getMeterFit,
    isToplineOff: () => toplineOff,
  };
}
