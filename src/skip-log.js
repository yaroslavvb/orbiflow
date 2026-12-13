// skip-log.js — zero-UI smooth & skip telemetry recorder for Orbiflow.

import {
  SKIP_LOG_DEVICE_ID_KEY, SKIP_LOG_DEVICE_NAME_KEY, SKIP_LOG_MAX_ENTRIES,
  MAX_ACTIONS_PER_EPISODE, MAX_TRACE_STEPS, MAX_SWIPES_PER_EPISODE, MAX_TIER_EVENTS, GRADE_RANK,
  safeStorageGet, safeStorageSet, readParam, normalizeEndpoint, classifyHost, randomToken,
  round1, round2, round3, shortGpuLabel, collectDeviceInfo, normalizeViewSnapshot,
  formatUiEventStep, formatTopStages, resolvePrimaryAction, relMsFromEventTime, formatSwipeEntry, formatTierEventEntry,
  createSlowNotesCollector, formatSkipEventsBatch, formatSkipAccount, formatPopAndNearMissBatch,
  formatAnomaliesBatch, formatFidelityAndDiagnostics, summarizeSkipReports,
} from './skip-log-format.js';
import { createTelemetryTransport, createGestureCaptureController } from './skip-log-capture.js';

export {
  DEFAULT_TELEMETRY_ENDPOINT, DEFAULT_DASHBOARD_URL, SKIP_LOG_STORAGE_KEY, SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY, SKIP_LOG_DEVICE_ID_KEY, SKIP_LOG_DEVICE_NAME_KEY, SKIP_LOG_MAX_ENTRIES,
  OWNER_DEVICE_IDS, parseSkipLogParam, normalizeEndpoint, summarizeSkipReports,
} from './skip-log-format.js';

const PERSIST_IDLE_MS = 800;
const ACTION_WINDOW_MS = 12_000;
const GPU_SAMPLE_CAP = 64;
const SKIP_CONTEXTS = 256;       // (as many as the meter's log keeps: vsync.js, `log`)
const LAST_HIDDEN_KEY = 'orbiflow.lastHidden';

const ownStorage = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const tryCall = (fn, fallback = null) => { if (typeof fn !== 'function') return fallback; try { return fn() ?? fallback; } catch { return fallback; } };

export function createSkipLogger(deps = {}) {
  const storage = deps.storage !== undefined ? deps.storage : ownStorage();
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const perfNow = typeof deps.perfNow === 'function' ? deps.perfNow : () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : now());
  const nav = deps.navigator !== undefined ? deps.navigator : (typeof navigator !== 'undefined' ? navigator : null);
  const loc = deps.location !== undefined ? deps.location : (typeof location !== 'undefined' ? location : null);
  const hostname = String(deps.hostname !== undefined ? deps.hostname : (loc?.hostname || ''));
  const protocol = String(deps.protocol !== undefined ? deps.protocol : (loc?.protocol || ''));
  const origin = String(deps.origin !== undefined ? deps.origin : (loc?.origin && loc.origin !== 'null' ? loc.origin : '') || '');
  const isWebdriver = !!(deps.webdriver !== undefined ? deps.webdriver : nav?.webdriver);
  const host = classifyHost(hostname, protocol), app = String(deps.app || 'orbiflow');
  const searchStr = deps.search !== undefined ? deps.search : (typeof loc?.search === 'string' ? loc.search : '');
  const hashStr = deps.hash !== undefined ? deps.hash : (typeof loc?.hash === 'string' ? loc.hash : '');
  const flushDelayMs = Number.isFinite(deps.flushDelayMs) ? deps.flushDelayMs : 12000;
  const idleFlushDelayMs = Number.isFinite(deps.idleFlushDelayMs) ? deps.idleFlushDelayMs : (host === 'spacesheep' ? 5000 : 8000);
  const visitDwellMs = Number.isFinite(deps.visitDwellMs) ? Math.max(0, deps.visitDwellMs) : (deps.attachLifecycle === false ? 0 : 2000);
  const persistIdleMs = Number.isFinite(deps.persistIdleMs) ? deps.persistIdleMs : PERSIST_IDLE_MS;
  const maxEpisodeMs = Number.isFinite(deps.maxEpisodeMs) ? deps.maxEpisodeMs : 60000;
  const smoothPeriodicMs = Number.isFinite(deps.smoothPeriodicMs) ? deps.smoothPeriodicMs : maxEpisodeMs;
  const maxConsecutiveSmoothPeriodic = Number.isFinite(deps.maxConsecutiveSmoothPeriodic) ? deps.maxConsecutiveSmoothPeriodic : 2;
  const batchDelayMs = Number.isFinite(deps.batchDelayMs) ? Math.max(0, deps.batchDelayMs) : (typeof deps.send === 'function' ? 0 : (host === 'spacesheep' ? 5000 : 15000));
  const batchMaxItems = Number.isFinite(deps.batchMaxItems) ? Math.max(1, deps.batchMaxItems) : 5;
  const batchMaxBytes = Number.isFinite(deps.batchMaxBytes) ? Math.max(1024, deps.batchMaxBytes) : 28000;
  const maxEntries = Number.isFinite(deps.maxEntries) ? Math.min(SKIP_LOG_MAX_ENTRIES, Math.max(1, deps.maxEntries)) : SKIP_LOG_MAX_ENTRIES;
  const defaultEndpoint = normalizeEndpoint(deps.defaultEndpoint || '');

  let paused = !!deps.paused, lastActivityAt = now();
  const transport = createTelemetryTransport({
    storage, maxEntries, defaultEndpoint, searchStr, hashStr, hostname, isWebdriver, persistIdleMs,
    batchDelayMs, batchMaxItems, batchMaxBytes, now, getLastActivityAt: () => lastActivityAt, isPaused: () => paused,
    customSend: deps.send, fetchFn: deps.fetch, sendBeaconFn: deps.sendBeacon, random: deps.random,
    requestTimeoutMs: deps.requestTimeoutMs, backoffBaseMs: deps.backoffBaseMs, backoffMaxMs: deps.backoffMaxMs,
    maxConsecutiveFailures: deps.maxConsecutiveFailures,
  });

  let deviceId = safeStorageGet(storage, SKIP_LOG_DEVICE_ID_KEY);
  if (!deviceId || typeof deviceId !== 'string' || !deviceId.trim()) {
    deviceId = 'dev_' + randomToken();
    safeStorageSet(storage, SKIP_LOG_DEVICE_ID_KEY, deviceId);
  }
  const sessionId = 'ses_' + randomToken();

  let deviceName = '';
  const paramDev = readParam('device', searchStr, hashStr);
  if (paramDev !== null) {
    const cleanDev = paramDev.trim().slice(0, 64);
    if (!cleanDev || /^(off|none|clear)$/i.test(cleanDev)) { safeStorageSet(storage, SKIP_LOG_DEVICE_NAME_KEY, null); deviceName = ''; }
    else { safeStorageSet(storage, SKIP_LOG_DEVICE_NAME_KEY, cleanDev); deviceName = cleanDev; }
  } else {
    deviceName = String(safeStorageGet(storage, SKIP_LOG_DEVICE_NAME_KEY) || deps.deviceName || '').slice(0, 64);
  }

  let reports = transport.loadStoredReports();
  let lastReportedFrames = 0, lastReportedSkips = 0, lastReportedSyncSerial = -1, lastReportedPops = 0, lastReportedBlankFrames = 0;
  let lastReportedGhostSerial = -1, lastReportedGhostMax = 0, lastReportedReadbacks = 0, lastReportedCounts = null;
  const eventCursor = { idx: 0, serial: -1, key: 'first' }, slowCursor = { idx: 0, serial: -1, key: 'frame' };
  const popCursor = { idx: 0, serial: -1, key: 'seq' }, nearCursor = { idx: 0, serial: -1, key: 'seq' }, anomCursor = { idx: 0, serial: -1, key: 'seq' };
  const epPendingSkipEvents = [], epPendingSlowFrames = [];

  let episodeStartMs = now(), episodeStartPerfMs = perfNow(), episodeStartHash = safeGetAddressHash();
  let currentView = null, currentUiState = null, flushTimer = null, idleTimer = null, visitTimer = null, periodicTimer = null;
  let visitLoggedForView = false, hasUiEventInEpisode = false, hasPlayControl = false, prevViewSnapshot = null;
  let episodeZoomStart = null, episodeZoomMin = null, episodeZoomMax = null, episodeZoomEnd = null, paintStartStrokes = 0;
  let sameViewAnomOnlyBursts = 0, sameViewGhostOnlyBursts = 0, consecutiveSmoothPeriodic = 0;
  let cachedDevice = null, uaHints = null, openSwipe = null, episodeTierMin = null, episodeTierMax = null;
  let episodeWorstGrade = 'sharp', episodeWorstPpt = null;
  let epGhostMax = 0, epGhostFrames = 0, epGhostStepPx = 0, epGhostCopies = 1, epMprtBlurPx = 0, epScrollVelPx = 0;
  let epShutterCoveredPct = 100, epGhostSamples = 0, epGhostLastSerial = -1, epGhostBaseFrames = 0;
  let episodeViewSwitchMs = 0, episodeLongTasks = 0, episodeMaxLongTaskMs = 0, episodeJsErrors = 0, episodeNoopClicks = 0, eventSeq = 0;
  const recentActions = [], episodeTrace = [], episodeSwipes = [], episodeTierEvents = [], episodeJsErrorMsgs = [], episodeExtraAnomalies = [], cleanupFns = [];
  const entryTraceSteps = new WeakSet();

  const epGpuSamples = new Float64Array(GPU_SAMPLE_CAP), epGpuScratch = new Float64Array(GPU_SAMPLE_CAP);
  let epGpuCount = 0, epGpuHead = 0, epGpuMax = 0, epGpuP95Hint = 0, epGpuQueueMsMax = 0, epGpuInFlightMax = 0, epGpuSource = '', epGpuSourceKey = '';
  let epFboPassesMax = 0, epDrawCallsMax = 0, epSimRes = 0, epDyeRes = 0, epChildActive = false, epChildRes = 0;
  let epCuspCount = 0, epBloomLevels = 0, epShutTaps = 0, epRenderW = 0, epRenderH = 0, epHasGpuSample = false, epTimerSupported = false;
  let epStartTotalCompiles = null, epStartTotalFboAllocs = null, epLastTotalCompiles = null, epLastTotalFboAllocs = null;
  let epCompileHits = 0, epFboAllocHits = 0, epCompilesAcc = 0, epFboAllocsAcc = 0, lastCapturedTotalCompiles = null, lastCapturedTotalFboAllocs = null;
  let lastCapturedEventFirst = -1, lastCapturedEventIdx = 0, viewSwitchedSinceInit = false;
  const prevTotalsBySource = new Map();
  const skipContextMap = new Map();

  let zoomBatch = null, zoomBatchTimer = null, viscBatch = null, viscBatchTimer = null;
  let prevTracked = null;
  let sStorage = null;
  if (deps.sessionStorage !== undefined) sStorage = deps.sessionStorage;
  else { try { sStorage = typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { sStorage = null; } }
  let firstInteractionPending = true, firstInteractionStartPerf = 0, firstInteractionStartFrames = 0, episodeFirstInteractionMs = null;
  let tabReturnPendingPerf = 0, tabReturnStartFrames = 0, episodeTabReturnMs = null, pendingBootTabReturnStep = null;

  function curLocationUrl() {
    if (typeof deps.getLocationUrl === 'function') return String(tryCall(deps.getLocationUrl, '') || '');
    return loc ? `${loc.origin || ''}${loc.pathname || ''}${loc.search || ''}${loc.hash || ''}` : '';
  }
  function readLastHidden() {
    if (!sStorage || typeof sStorage.getItem !== 'function') return null;
    try { const raw = sStorage.getItem(LAST_HIDDEN_KEY); const obj = raw ? JSON.parse(raw) : null; return obj && typeof obj === 'object' ? obj : null; } catch { return null; }
  }
  const writeLastHidden = (rec) => { if (sStorage?.setItem) try { sStorage.setItem(LAST_HIDDEN_KEY, JSON.stringify(rec)); } catch {} };
  const clearLastHidden = () => { if (sStorage?.removeItem) try { sStorage.removeItem(LAST_HIDDEN_KEY); } catch {} };
  const currentSyncFrames = () => { const st = tryCall(deps.getSync); return st ? (Number(st.frames) || 0) : 0; };

  function noteInteractionStart(op) {
    if (!firstInteractionPending || episodeFirstInteractionMs !== null || firstInteractionStartPerf > 0) return;
    if (op !== 'drag' && op !== 'wheel' && op !== 'zoom' && op !== 'play' && op !== 'surface-turn' && op !== 'paint') return;
    firstInteractionPending = false; firstInteractionStartPerf = perfNow(); firstInteractionStartFrames = currentSyncFrames();
  }

  function samplePendingLatencies(ptNow = perfNow()) {
    if (!gestureCapture.hasPendingWheel() && !(firstInteractionStartPerf > 0) && !(tabReturnPendingPerf > 0)) return;
    const framesNow = currentSyncFrames();
    gestureCapture.sampleWheelLatency(framesNow, ptNow);
    if (firstInteractionStartPerf > 0 && episodeFirstInteractionMs === null && framesNow > firstInteractionStartFrames) {
      episodeFirstInteractionMs = Math.max(0, ptNow - firstInteractionStartPerf); firstInteractionStartPerf = 0;
    }
    if (tabReturnPendingPerf > 0 && episodeTabReturnMs === null && framesNow > tabReturnStartFrames) {
      episodeTabReturnMs = Math.max(0, ptNow - tabReturnPendingPerf); tabReturnPendingPerf = 0;
    }
  }

  function snapshotSurfaceDiag() {
    const s = tryCall(deps.getSurfaceStats);
    if (!s || typeof s !== 'object') return null;
    return {
      nonFiniteVerts: Math.max(0, Math.round(Number(s.nonFiniteVerts) || 0)),
      zeroAreaTris: Math.max(0, Math.round(Number(s.zeroAreaTris) || 0)),
      maxCuffGap: round3(Math.max(0, Number(s.maxCuffGap) || 0)),
      glErr: Math.max(0, Math.round(Number(s.glErr) || 0)),
    };
  }

  if (nav?.userAgentData?.getHighEntropyValues) {
    try {
      Promise.resolve(nav.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion', 'fullVersionList']))
        .then((hints) => { if (hints && typeof hints === 'object') { uaHints = hints; cachedDevice = null; } })
        .catch(() => {});
    } catch {}
  }

  function safeGetAddressHash() {
    const h = tryCall(deps.getAddressHash);
    if (typeof h === 'string') return h.slice(0, 480);
    return typeof loc?.hash === 'string' ? loc.hash.slice(0, 480) : '';
  }

  function readCurrentZoom(fallback = null) {
    const z = Number(tryCall(deps.getZoom, NaN));
    if (Number.isFinite(z) && z > 0) return z;
    return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
  }

  function noteZoomSample(z) {
    if (!Number.isFinite(z) || z <= 0) return;
    if (episodeZoomStart === null) episodeZoomStart = z;
    if (episodeZoomMin === null || z < episodeZoomMin) episodeZoomMin = z;
    if (episodeZoomMax === null || z > episodeZoomMax) episodeZoomMax = z;
    episodeZoomEnd = z;
  }

  function formatRgbHex(c) {
    if (!c) return '';
    if (typeof c === 'string') return c.slice(0, 24);
    if (Array.isArray(c) && c.length >= 3) {
      const [r0, g0, b0] = c.map(Number);
      if (!Number.isFinite(r0) || !Number.isFinite(g0) || !Number.isFinite(b0)) return '';
      const scale = (r0 <= 1 && g0 <= 1 && b0 <= 1 && (r0 !== Math.round(r0) || g0 !== Math.round(g0) || b0 !== Math.round(b0) || Math.max(r0, g0, b0) <= 1)) ? 255 : 1;
      const toHex = (v) => Math.max(0, Math.min(255, Math.round(v * scale))).toString(16).padStart(2, '0');
      return `#${toHex(r0)}${toHex(g0)}${toHex(b0)}`;
    }
    return '';
  }

  function snapshotUiState() {
    const raw = tryCall(deps.getUiState);
    if (!raw || typeof raw !== 'object') {
      return episodeNoopClicks > 0 ? { noopClicks: episodeNoopClicks } : null;
    }
    const out = {};
    if (raw.mainTab) out.mainTab = String(raw.mainTab).slice(0, 16);
    if (raw.theme) out.theme = String(raw.theme).slice(0, 12);
    if (raw.framed) out.framed = true;
    if (raw.marksOn !== undefined) out.marksOn = !!raw.marksOn;
    if (raw.full) out.full = true;
    if (Number.isFinite(Number(raw.visc))) out.visc = round3(Number(raw.visc));
    if (typeof raw.multiscale === 'boolean') out.multiscale = raw.multiscale;
    if (raw.fluidMode) out.fluidMode = String(raw.fluidMode).slice(0, 16);
    if (raw.toplineOn !== undefined) out.toplineOn = !!raw.toplineOn;
    if (raw.sharpnessGrade) out.sharpnessGrade = String(raw.sharpnessGrade).slice(0, 16);
    if (raw.quality) out.quality = String(raw.quality).slice(0, 20);
    if (raw.cssPx) out.cssPx = String(raw.cssPx).slice(0, 24);
    if (raw.catalogOpen) { out.catalogOpen = true; if (raw.catalogCat) out.catalogCat = String(raw.catalogCat).slice(0, 32); }
    for (const k of ['printMenuOpen', 'printTuning', 'viewsNoteOpen', 'infoOpen', 'zipOpen', 'unfoldOpen', 'hidden', 'idleSleep']) if (raw[k]) out[k] = true;
    if (raw.focused !== undefined) out.focused = !!raw.focused;
    out.noopClicks = Math.max(episodeNoopClicks, Math.max(0, Math.round(Number(raw.noopClicks) || 0)));
    return Object.keys(out).length ? out : null;
  }

  function snapshotPlaySummary(view, actions) {
    if (!view?.playing && !(Array.isArray(actions) && actions.includes('play'))) return null;
    const p = tryCall(deps.getPlaySummary);
    if (!p || typeof p !== 'object') return null;
    const out = {};
    if (p.kind) out.kind = String(p.kind).slice(0, 24);
    if (Number.isFinite(Number(p.v))) out.v = round3(Number(p.v));
    if (Number.isFinite(Number(p.spin)) && Math.abs(Number(p.spin)) > 1e-4) out.spin = round3(Number(p.spin));
    if (Number.isFinite(Number(p.pan)) && Math.abs(Number(p.pan)) > 1e-4) out.pan = round3(Number(p.pan));
    if (Number.isFinite(Number(p.kept))) out.kept = Math.round(Number(p.kept));
    if (Number.isFinite(Number(p.anew))) out.anew = Math.round(Number(p.anew));
    if (Number.isFinite(Number(p.slipped)) && Number(p.slipped) > 0) out.slipped = Math.round(Number(p.slipped));
    if (p.avoiding) out.avoiding = true;
    if (p.blocked) out.blocked = true;
    if (Number.isFinite(Number(p.laps)) && Number(p.laps) > 0) out.laps = Math.round(Number(p.laps));
    if (p.led && typeof p.led === 'object' && Number.isFinite(Number(p.led.turn))) out.ledTurn = round2(Number(p.led.turn));
    if (Number.isFinite(Number(p.dirDeg))) out.dirDeg = round1(Number(p.dirDeg));
    return Object.keys(out).length ? out : null;
  }

  function snapshotPaintState(force = false) {
    const p = tryCall(deps.getPaintState);
    if (!p || typeof p !== 'object') return null;
    const strokes = Number(p.strokes) || 0;
    if (!force && strokes <= paintStartStrokes) return null;
    const out = { strokes: Math.max(0, Math.round(strokes - paintStartStrokes)) };
    if (Number.isFinite(Number(p.radius)) && Number(p.radius) > 0) out.radius = round2(Number(p.radius));
    if (Number.isFinite(Number(p.force)) && Number(p.force) > 0) out.force = round2(Number(p.force));
    if (Number.isFinite(Number(p.speed)) && Number(p.speed) > 0) out.speed = round1(Number(p.speed));
    const seenHex = formatRgbHex(p.seen), inkHex = formatRgbHex(p.ink);
    if (seenHex) out.seen = seenHex;
    if (inkHex) out.ink = inkHex;
    if (p.last && typeof p.last === 'object' && Number.isFinite(Number(p.last.radius))) out.lastRadius = round2(Number(p.last.radius));
    return out;
  }

  function compactPrevView(view, ui, reason) {
    if (!view) return null;
    const out = {};
    for (const k of ['sig', 'print', 'chart', 'mode']) if (view[k]) out[k] = view[k];
    if (ui?.mainTab) out.mainTab = ui.mainTab;
    if (Number.isFinite(view.zoom)) out.zoom = round2(view.zoom);
    if (reason) out.reason = String(reason).slice(0, 24);
    return Object.keys(out).length ? out : null;
  }

  function getDevice() {
    if (!cachedDevice) cachedDevice = collectDeviceInfo(deps, uaHints);
    else if (typeof deps.getGpuRenderer === 'function' && !(cachedDevice.gpuRenderer || cachedDevice.gpu)) {
      const gpu = String(tryCall(deps.getGpuRenderer, '') || '').slice(0, 120);
      if (gpu) {
        cachedDevice.gpu = gpu; cachedDevice.gpuRenderer = gpu; cachedDevice.gpuLabel = shortGpuLabel(gpu);
        const cls = tryCall(deps.getDeviceClass);
        if (cls) { cachedDevice.deviceClass = cls; cachedDevice.gpuClass = cls; }
        cachedDevice.autoName = [cachedDevice.model || cachedDevice.os, cachedDevice.browser, cachedDevice.gpuLabel].filter(Boolean).join(' · ').slice(0, 96);
      }
    }
    return cachedDevice;
  }

  const EMPTY_VIEW = { sig: '', kind: '', print: '', chart: '', mode: '', jetsLook: '', zoom: 1, tier: 0, toy: false, decomposing: false, playing: false, url: '' };
  function snapshotView() {
    if (typeof deps.getView !== 'function') return { ...EMPTY_VIEW };
    try { return normalizeViewSnapshot(deps.getView()); } catch { return { ...EMPTY_VIEW }; }
  }

  function pushTrace(step) {
    if (!step || episodeTrace.length >= MAX_TRACE_STEPS) return;
    if (step.op !== 'dead-click') eventSeq++;
    episodeTrace.push(step);
  }

  const readCurrentGhostSerial = () => {
    const gw0 = typeof deps.getGhostWindowMax === 'function' ? tryCall(() => deps.getGhostWindowMax(Infinity)) : null;
    return gw0 && Number.isFinite(gw0.serial) ? gw0.serial : null;
  };

  function flushZoomBatch() {
    if (zoomBatchTimer !== null) { clearTimeout(zoomBatchTimer); zoomBatchTimer = null; }
    if (!zoomBatch) return;
    const b = zoomBatch; zoomBatch = null;
    if (!Number.isFinite(b.from) || !Number.isFinite(b.to) || Math.abs(b.to - b.from) < 1e-3) return;
    pushTrace(formatUiEventStep('zoom-pinch', { from: round2(b.from), to: round2(b.to), dt: Math.max(0, Math.round(b.lastAt - b.t0)), x: b.x, y: b.y }, b.t0, episodeStartMs));
  }

  function flushViscBatch() {
    if (viscBatchTimer !== null) { clearTimeout(viscBatchTimer); viscBatchTimer = null; }
    if (!viscBatch) return;
    const b = viscBatch; viscBatch = null;
    pushTrace(formatUiEventStep('visc', { from: round3(b.from), to: round3(b.to), dt: Math.max(0, Math.round(b.lastAt - b.t0)) }, b.t0, episodeStartMs));
  }

  function scheduleVisitBreadcrumb() {
    if (visitDwellMs <= 0 || visitLoggedForView) return;
    if (visitTimer !== null) { clearTimeout(visitTimer); visitTimer = null; }
    visitTimer = setTimeout(() => { visitTimer = null; if (!visitLoggedForView) flush('visit'); }, visitDwellMs);
    if (visitTimer && typeof visitTimer.unref === 'function') visitTimer.unref();
  }

  const noteActivity = (t = now()) => { if (t > lastActivityAt) lastActivityAt = t; };

  function activeActionsList(tNow, view) {
    const cutoff = tNow - ACTION_WINDOW_MS;
    while (recentActions.length && recentActions[0].at < cutoff) recentActions.shift();
    const seen = new Set(), out = [];
    for (let i = recentActions.length - 1; i >= 0; i--) if (!seen.has(recentActions[i].tag)) { seen.add(recentActions[i].tag); out.push(recentActions[i].tag); }
    for (let i = episodeTrace.length - 1; i >= 0; i--) {
      const st = episodeTrace[i];
      const op = st?.op;
      if (op && op !== 'play-motion' && !entryTraceSteps.has(st) && !seen.has(op)) { seen.add(op); out.push(op); }
    }
    if (view?.playing && !seen.has('play')) out.push('play');
    return out;
  }

  function sliceNewRing(list, cursorObj, maxItems = Infinity) {
    if (!Array.isArray(list) || list.length === 0) return [];
    const key = cursorObj.key;
    let sliced;
    if (list[0] && typeof list[0][key] === 'number') {
      const out = [];
      let maxSerial = cursorObj.serial;
      for (const item of list) if (item && item[key] > cursorObj.serial) { out.push(item); if (item[key] > maxSerial) maxSerial = item[key]; }
      cursorObj.serial = maxSerial; cursorObj.idx = list.length; sliced = out;
    } else {
      const startIdx = cursorObj.idx <= list.length ? cursorObj.idx : 0;
      cursorObj.idx = list.length; sliced = list.slice(startIdx);
    }
    return Number.isFinite(maxItems) && sliced.length > maxItems ? sliced.slice(-maxItems) : sliced;
  }

  const syncRingCursor = (c, list) => { const arr = Array.isArray(list) ? list : []; c.idx = arr.length; c.serial = arr.length && typeof arr[arr.length - 1][c.key] === 'number' ? arr[arr.length - 1][c.key] : -1; };
  const resetRingCursor = (c) => { c.idx = 0; c.serial = -1; };

  const snapshotFidelity = () => tryCall(deps.getFidelity);
  const snapshotGovernor = () => tryCall(deps.getGovernor);
  const snapshotPacer = () => tryCall(deps.getPacer);
  const snapshotFluidStats = () => tryCall(deps.getFluidStats);
  const snapshotGpuMetrics = () => tryCall(deps.getGpuMetrics);
  const snapshotFramePhase = () => tryCall(deps.getFramePhase);

  function commitCurrentSourceTotals() {
    if (!epGpuSourceKey) return;
    const prev = prevTotalsBySource.get(epGpuSourceKey) || {};
    let nextComp = prev.compiles, nextAlloc = prev.fboAllocs;
    if (epLastTotalCompiles !== null) {
      if (epStartTotalCompiles !== null) epCompilesAcc += Math.max(0, epLastTotalCompiles - epStartTotalCompiles);
      nextComp = epLastTotalCompiles;
    }
    if (epLastTotalFboAllocs !== null) {
      if (epStartTotalFboAllocs !== null) epFboAllocsAcc += Math.max(0, epLastTotalFboAllocs - epStartTotalFboAllocs);
      nextAlloc = epLastTotalFboAllocs;
    }
    if (nextComp !== undefined || nextAlloc !== undefined) {
      prevTotalsBySource.set(epGpuSourceKey, {
        ...(nextComp !== undefined ? { compiles: nextComp } : {}),
        ...(nextAlloc !== undefined ? { fboAllocs: nextAlloc } : {}),
      });
    }
  }

  function sampleGpuMetrics(gm = snapshotGpuMetrics()) {
    if (!gm || typeof gm !== 'object') return null;
    const srcKey = gm.source ? String(gm.source).slice(0, 24) : '_default';
    if (epHasGpuSample && epGpuSourceKey && srcKey !== epGpuSourceKey) {
      commitCurrentSourceTotals();
      epStartTotalCompiles = epLastTotalCompiles = epStartTotalFboAllocs = epLastTotalFboAllocs = null;
    }
    epGpuSourceKey = srcKey;
    epHasGpuSample = true;
    const gms = Number(gm.gpuMs);
    if (Number.isFinite(gms) && gms >= 0) {
      epGpuSamples[epGpuHead] = gms; epGpuHead = (epGpuHead + 1) % GPU_SAMPLE_CAP;
      if (epGpuCount < GPU_SAMPLE_CAP) epGpuCount++;
      if (gms > epGpuMax) epGpuMax = gms;
    }
    const gMax = Number(gm.gpuMsMax); if (Number.isFinite(gMax) && gMax > epGpuMax) epGpuMax = gMax;
    const gP95 = Number(gm.gpuMsP95); if (Number.isFinite(gP95) && gP95 > epGpuP95Hint) epGpuP95Hint = gP95;
    if (gm.source) epGpuSource = String(gm.source).slice(0, 24);
    const qMs = Number(gm.gpuQueueMs); if (Number.isFinite(qMs) && qMs > epGpuQueueMsMax) epGpuQueueMsMax = qMs;
    const qMax = Number(gm.gpuQueueMsMax); if (Number.isFinite(qMax) && qMax > epGpuQueueMsMax) epGpuQueueMsMax = qMax;
    const inFl = Number(gm.gpuInFlight); if (Number.isFinite(inFl) && inFl > epGpuInFlightMax) epGpuInFlightMax = inFl;
    const fbo = Number(gm.fboPasses); if (Number.isFinite(fbo) && fbo > epFboPassesMax) epFboPassesMax = fbo;
    const dc = Number(gm.drawCalls); if (Number.isFinite(dc) && dc > epDrawCallsMax) epDrawCallsMax = dc;
    if (Number.isFinite(Number(gm.simRes)) && Number(gm.simRes) > 0) epSimRes = Math.round(Number(gm.simRes));
    if (Number.isFinite(Number(gm.dyeRes)) && Number(gm.dyeRes) > 0) epDyeRes = Math.round(Number(gm.dyeRes));
    if (gm.childActive) epChildActive = true;
    if (Number.isFinite(Number(gm.childRes)) && Number(gm.childRes) >= 0) epChildRes = Math.round(Number(gm.childRes));
    if (Number.isFinite(Number(gm.cuspCount)) && Number(gm.cuspCount) >= 0) epCuspCount = Math.round(Number(gm.cuspCount));
    if (Number.isFinite(Number(gm.bloomLevels)) && Number(gm.bloomLevels) >= 0) epBloomLevels = Math.round(Number(gm.bloomLevels));
    if (Number.isFinite(Number(gm.shutTaps)) && Number(gm.shutTaps) >= 0) epShutTaps = Math.max(epShutTaps, Math.round(Number(gm.shutTaps)));
    if (gm.timerSupported !== undefined) epTimerSupported = Boolean(epTimerSupported || gm.timerSupported);
    else if ((Number(gm.gpuMs) || 0) > 0 || (Number(gm.gpuMsMax) || 0) > 0 || (Number(gm.gpuSampleSeq) || 0) > 0) epTimerSupported = true;
    if (Number.isFinite(Number(gm.renderW)) && Number(gm.renderW) > 0) epRenderW = Math.round(Number(gm.renderW));
    if (Number.isFinite(Number(gm.renderH)) && Number(gm.renderH) > 0) epRenderH = Math.round(Number(gm.renderH));

    const prevTotals = prevTotalsBySource.get(srcKey);
    const compHit = gm.compiledThisFrame ? (typeof gm.compiledThisFrame === 'number' ? gm.compiledThisFrame : 1) : 0;
    if (compHit > 0) epCompileHits += compHit;
    const rawTotalCompiles = gm.totalCompiles !== undefined ? gm.totalCompiles : gm.compiles;
    if (Number.isFinite(Number(rawTotalCompiles))) {
      const tc = Math.max(0, Math.round(Number(rawTotalCompiles)));
      if (epStartTotalCompiles === null) {
        if (prevTotals && Number.isFinite(prevTotals.compiles)) {
          epStartTotalCompiles = tc >= prevTotals.compiles ? prevTotals.compiles : Math.max(0, tc - compHit);
        } else {
          epStartTotalCompiles = viewSwitchedSinceInit ? 0 : Math.max(0, tc - compHit);
        }
      } else if (tc < epStartTotalCompiles) {
        epStartTotalCompiles = Math.max(0, tc - compHit);
      }
      epLastTotalCompiles = tc;
    }
    const allocHit = gm.fboAllocThisFrame ? (typeof gm.fboAllocThisFrame === 'number' ? gm.fboAllocThisFrame : 1) : 0;
    if (allocHit > 0) epFboAllocHits += allocHit;
    const rawTotalFboAllocs = gm.totalFboAllocs !== undefined ? gm.totalFboAllocs : gm.fboAllocs;
    if (Number.isFinite(Number(rawTotalFboAllocs))) {
      const ta = Math.max(0, Math.round(Number(rawTotalFboAllocs)));
      if (epStartTotalFboAllocs === null) {
        if (prevTotals && Number.isFinite(prevTotals.fboAllocs)) {
          epStartTotalFboAllocs = ta >= prevTotals.fboAllocs ? prevTotals.fboAllocs : Math.max(0, ta - allocHit);
        } else {
          epStartTotalFboAllocs = viewSwitchedSinceInit ? 0 : Math.max(0, ta - allocHit);
        }
      } else if (ta < epStartTotalFboAllocs) {
        epStartTotalFboAllocs = Math.max(0, ta - allocHit);
      }
      epLastTotalFboAllocs = ta;
    }
    return gm;
  }

  function summarizeGpuMetrics() {
    if (!epHasGpuSample) return null;
    let p50 = 0, p95 = 0;
    if (epGpuCount > 0) {
      for (let i = 0; i < epGpuCount; i++) epGpuScratch[i] = epGpuSamples[i];
      const sub = epGpuScratch.subarray(0, epGpuCount);
      sub.sort();
      p50 = (epGpuCount & 1) ? sub[(epGpuCount - 1) >> 1] : 0.5 * (sub[(epGpuCount >> 1) - 1] + sub[epGpuCount >> 1]);
      const sampledP95 = sub[Math.max(0, Math.min(epGpuCount - 1, Math.ceil(epGpuCount * 0.95) - 1))];
      p95 = epGpuCount >= 4 ? sampledP95 : (epGpuP95Hint > 0 ? epGpuP95Hint : sampledP95);
    } else if (epGpuP95Hint > 0) p95 = epGpuP95Hint;
    const fboPasses = Math.round(epFboPassesMax);
    const drawCalls = Math.round(epDrawCallsMax);
    const compiles = epCompilesAcc + ((epLastTotalCompiles !== null && epStartTotalCompiles !== null) ? Math.max(0, epLastTotalCompiles - epStartTotalCompiles) : epCompileHits);
    const fboAllocs = epFboAllocsAcc + ((epLastTotalFboAllocs !== null && epStartTotalFboAllocs !== null) ? Math.max(0, epLastTotalFboAllocs - epStartTotalFboAllocs) : epFboAllocHits);
    return {
      ...(epGpuSource ? { source: epGpuSource } : {}),
      timerSupported: epTimerSupported,
      gpuMsP50: round2(p50), gpuMsP95: round2(p95), gpuMsMax: round2(epGpuMax),
      ...(epGpuQueueMsMax > 0 || epGpuInFlightMax > 0 ? { gpuQueueMsMax: round2(epGpuQueueMsMax), gpuInFlightMax: Math.round(epGpuInFlightMax) } : {}),
      fboPasses, drawCalls,
      fboPassesMax: fboPasses, drawCallsMax: drawCalls,
      simRes: epSimRes, dyeRes: epDyeRes, childActive: epChildActive, childRes: epChildRes,
      cuspCount: epCuspCount, bloomLevels: epBloomLevels, shutTaps: epShutTaps,
      compiles, fboAllocs,
      compilesInEpisode: compiles,
      fboAllocsInEpisode: fboAllocs,
      renderW: epRenderW, renderH: epRenderH,
    };
  }

  function resetGpuEpisodeStats() {
    commitCurrentSourceTotals();
    epGpuCount = epGpuHead = epGpuMax = epGpuP95Hint = epGpuQueueMsMax = epGpuInFlightMax = 0; epGpuSource = ''; epGpuSourceKey = '';
    epFboPassesMax = epDrawCallsMax = epSimRes = epDyeRes = epChildRes = epCuspCount = epBloomLevels = epShutTaps = epRenderW = epRenderH = 0;
    epChildActive = epHasGpuSample = epTimerSupported = false;
    epStartTotalCompiles = epLastTotalCompiles = epStartTotalFboAllocs = epLastTotalFboAllocs = null;
    epCompileHits = epFboAllocHits = epCompilesAcc = epFboAllocsAcc = 0;
    skipContextMap.clear();
  }

  function sampleSwipeRuntime(sw, ptNow = perfNow()) {
    if (!sw) return;
    const st = tryCall(deps.getSync), fid = snapshotFidelity(), fl = snapshotFluidStats();
    const framesNow = st ? (Number(st.frames) || 0) : sw.startFrames;
    if (sw.firstFrameMs === null && framesNow > sw.startFrames) sw.firstFrameMs = Math.max(0, ptNow - sw.startPerfT);
    if (sw.startGhostSerial != null && typeof deps.getGhostWindowMax === 'function') {
      const gw = tryCall(() => deps.getGhostWindowMax(sw.startGhostSerial));
      if (gw) {
        const gwMax = Number(gw.maxScore) || 0, gwFrames = Math.max(0, Math.round(Number(gw.ghostFrames) || 0));
        if (gwMax > sw.ghostMax) sw.ghostMax = gwMax;
        if (gwFrames > sw.ghostFrames) sw.ghostFrames = gwFrames;
      }
    } else {
      const gScore = Number(fid?.ghost?.score) || 0, gMaxNow = Number(fid?.ghost?.maxScore) || Number(fid?.ghostMax) || 0;
      const gFrDelta = Math.max(0, Math.round((Number(fid?.ghost?.ghostFrames) || 0) - (sw.startGhostFrames || 0)));
      if (gScore > sw.ghostMax) sw.ghostMax = gScore;
      if (gMaxNow > sw.startGhostMax && gMaxNow > sw.ghostMax) sw.ghostMax = gMaxNow;
      if (gFrDelta > sw.ghostFrames) sw.ghostFrames = gFrDelta;
    }
    if (fl && (fl.swipeSurrogateActive || (Number(fl.swipeSurrogateFrames) || 0) > (sw.startSurrogateFrames || 0))) sw.surrogate = true;
  }

  function finalizeOpenSwipe(closeT = now()) {
    if (!openSwipe) return;
    const sw = openSwipe; openSwipe = null;
    const st = tryCall(deps.getSync), fid = snapshotFidelity(), fl = snapshotFluidStats();
    sampleSwipeRuntime(sw, perfNow());
    const frames = Math.max(0, (st ? (Number(st.frames) || 0) : sw.startFrames) - sw.startFrames);
    const skips = Math.max(0, (st ? (Number(st.skips) || 0) : sw.startSkips) - sw.startSkips);
    const pops = Math.max(0, (fid ? (Number(fid.pops) || 0) : sw.startPops) - sw.startPops);
    const tierChanges = Math.max(0, episodeTierEvents.length - sw.startTierEventsIdx);
    let handedMaxMs = sw.handedMaxMs;
    for (const ev of (Array.isArray(st?.events) ? st.events : [])) {
      if (ev && relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs) >= sw.startRelMs) {
        const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
        if (Number.isFinite(hm) && hm > handedMaxMs) handedMaxMs = hm;
      }
    }
    for (const sf of (Array.isArray(st?.slowFrames) ? st.slowFrames : [])) {
      if (!sf || (sf.at !== undefined && relMsFromEventTime(sf.at, episodeStartMs, episodeStartPerfMs) < sw.startRelMs)) continue;
      const sms = Number(sf.ms ?? 0);
      if (Number.isFinite(sms) && sms > handedMaxMs && sf.frame > sw.startFrames) handedMaxMs = sms;
    }
    if (frames > 0 && st && typeof st.handoverMs === 'object' && st.handoverMs !== null) {
      const wMs = Number(st.handoverMs.worst ?? 0), uMs = Number(st.handoverMs.usual ?? 0);
      if (Number.isFinite(wMs) && wMs > sw.startHandoverWorst && wMs > handedMaxMs) handedMaxMs = wMs;
      if (handedMaxMs === 0 && Number.isFinite(uMs) && uMs > 0) handedMaxMs = uMs;
    }
    const firstFrameMs = sw.firstFrameMs === null && frames > 0 && handedMaxMs > 0 ? handedMaxMs : sw.firstFrameMs;
    const coastMs = Math.min(3000, Math.max(0, Math.round(closeT - sw.upT)));
    if (episodeSwipes.length < MAX_SWIPES_PER_EPISODE) {
      episodeSwipes.push(formatSwipeEntry(sw, {
        frames, skips, pops, tierChanges, coastMs, firstFrameMs, handedMaxMs,
        surrogate: !!(sw.surrogate || fl?.swipeSurrogateActive || (Number(fl?.swipeSurrogateFrames) || 0) > (sw.startSurrogateFrames || 0)),
      }));
    }
  }

  function sampleGhostExtremes(fid = snapshotFidelity()) {
    if (typeof deps.getGhostWindowMax === 'function') {
      try {
        let gw = deps.getGhostWindowMax(epGhostLastSerial);
        if (gw && Number.isFinite(gw.serial) && gw.serial < epGhostLastSerial) { epGhostLastSerial = -1; gw = deps.getGhostWindowMax(-1); }
        if (gw && gw.samples > 0) {
          epGhostSamples += Number(gw.samples) || 0;
          if ((Number(gw.maxScore) || 0) > epGhostMax) epGhostMax = Number(gw.maxScore) || 0;
          epGhostFrames += Math.max(0, Math.round(Number(gw.ghostFrames) || 0));
          if ((Number(gw.stepPx) || 0) > epGhostStepPx) epGhostStepPx = Number(gw.stepPx) || 0;
          if ((Number(gw.copies) || 1) > epGhostCopies) epGhostCopies = Number(gw.copies) || 1;
          if ((Number(gw.mprtBlurPx) || 0) > epMprtBlurPx) epMprtBlurPx = Number(gw.mprtBlurPx) || 0;
          if ((Number(gw.scrollVelPx) || 0) > epScrollVelPx) epScrollVelPx = Number(gw.scrollVelPx) || 0;
          if (Number.isFinite(gw.shutterCoveredPct)) epShutterCoveredPct = Math.min(epShutterCoveredPct, Math.round(gw.shutterCoveredPct));
        }
        if (gw && Number.isFinite(gw.serial)) epGhostLastSerial = gw.serial;
      } catch {}
    }
    if (fid?.ghost) {
      const fFrames = Math.max(0, Math.round(Number(fid.ghost.ghostFrames) || 0));
      if (fFrames < epGhostBaseFrames) epGhostBaseFrames = 0;
      if (fFrames - epGhostBaseFrames > epGhostFrames) epGhostFrames = fFrames - epGhostBaseFrames;
      const fScore = Number(fid.ghost.score) || 0, fMax = Number(fid.ghost.maxScore) || Number(fid.ghostMax) || 0;
      if (fScore > epGhostMax) epGhostMax = fScore;
      if ((fMax > lastReportedGhostMax || epGhostFrames > 0) && fMax > epGhostMax) epGhostMax = fMax;
    }
  }

  function readTrackedSnapshot(view = currentView) {
    const rawUi = tryCall(deps.getUiState);
    const curHash = safeGetAddressHash();
    const p = readParam('p', '', curHash) || '';
    const c = readParam('c', '', curHash) || '';
    const tcParam = readParam('tc', '', curHash) || '';
    const rateParam = readParam('rate', '', curHash) || '';
    const dirParam = readParam('dir', '', curHash) || '';
    return {
      sig: String(view?.sig || ''),
      unfoldOpen: !!rawUi?.unfoldOpen,
      zipOpen: !!rawUi?.zipOpen,
      tc: tcParam || (rawUi?.tcOpen ? 'open' : ''),
      rate: rateParam || (rawUi?.playRate !== undefined && rawUi?.playRate !== null ? String(rawUi.playRate) : ''),
      dir: dirParam || (rawUi?.playDir !== undefined && rawUi?.playDir !== null ? String(rawUi.playDir) : ''),
      cut: (p || c) ? `${p}|${c}` : (rawUi?.cutOpen ? 'open' : ''),
    };
  }

  function syncTrackedUiChanges({ fromFlush = false, view = currentView } = {}) {
    const next = readTrackedSnapshot(view);
    if (!prevTracked) { prevTracked = next; return; }
    const emit = (op, detail) => {
      if (fromFlush) {
        const tNow = now();
        recordAction(op);
        pushTrace(formatUiEventStep(op, detail, tNow, episodeStartMs));
      } else {
        recordEvent(op, detail);
      }
    };
    const lastStep = episodeTrace.length ? episodeTrace[episodeTrace.length - 1] : null;
    if (prevTracked.unfoldOpen !== next.unfoldOpen) {
      const dir = next.unfoldOpen ? 'open' : 'close';
      if (!(lastStep?.op === 'unfold' && lastStep?.to === dir)) emit('unfold', { to: dir });
    }
    if (prevTracked.zipOpen !== next.zipOpen) {
      const dir = next.zipOpen ? 'open' : 'close';
      if (!(lastStep?.op === 'zip' && lastStep?.to === dir)) emit('zip', { to: dir });
    }
    if (prevTracked.tc !== next.tc && (prevTracked.tc || next.tc)) {
      emit('tc', { from: prevTracked.tc, to: next.tc });
    }
    if (prevTracked.rate !== next.rate && (prevTracked.rate || next.rate)) {
      emit('play-rate', { from: prevTracked.rate, to: next.rate });
    }
    if (prevTracked.dir !== next.dir && (prevTracked.dir || next.dir)) {
      emit('play-dir', { from: prevTracked.dir, to: next.dir });
    }
    if (prevTracked.sig && prevTracked.sig === next.sig && prevTracked.cut !== next.cut && !gestureCapture.hasPendingSlide() && !(lastStep?.op === 'cut' || lastStep?.op === 'slide')) {
      emit('cut', { from: prevTracked.cut, to: next.cut });
    }
    prevTracked = next;
  }

  function noteGrade(g, pptVal = null) {
    if (g && (GRADE_RANK[g] || 0) > (GRADE_RANK[episodeWorstGrade] || 0)) episodeWorstGrade = g;
    const wp = Number(pptVal);
    if (Number.isFinite(wp) && wp > 0 && (episodeWorstPpt === null || wp > episodeWorstPpt)) episodeWorstPpt = round2(wp);
  }

  function updateEpisodeFidelityExtremes(fid) {
    if (!fid) return;
    noteGrade(fid.grade || 'sharp', fid.worstPpt ?? fid.ppt);
    sampleGhostExtremes(fid);
  }

  function syncCursors(st, fid = null) {
    if (st) { lastReportedSkips = Number(st.skips) || 0; lastReportedFrames = Number(st.frames) || 0; lastReportedCounts = formatSkipAccount(st).counts; syncRingCursor(eventCursor, st.events); syncRingCursor(slowCursor, st.slowFrames); }
    if (fid) {
      lastReportedPops = Number(fid.pops) || 0; lastReportedReadbacks = Number(fid.readbacks) || 0;
      lastReportedBlankFrames = Number(fid.blankFrames) || 0;
      syncRingCursor(popCursor, fid.events); syncRingCursor(nearCursor, fid.nearMisses); syncRingCursor(anomCursor, fid.anomalies);
      lastReportedGhostMax = Number(fid.ghost?.maxScore) || Number(fid.ghostMax) || 0;
    }
    epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    const gw = typeof deps.getGhostWindowMax === 'function' ? tryCall(() => deps.getGhostWindowMax(Infinity)) : null;
    if (gw && Number.isFinite(gw.serial)) lastReportedGhostSerial = gw.serial;
    epGhostLastSerial = lastReportedGhostSerial;
    epGhostBaseFrames = Math.max(0, Math.round(Number(fid?.ghost?.ghostFrames) || 0));
    const wm = typeof deps.getSyncWindowMax === 'function' ? tryCall(() => deps.getSyncWindowMax(lastReportedSyncSerial)) : null;
    if (wm && Number.isFinite(wm.serial)) lastReportedSyncSerial = wm.serial;
  }

  function resetEpisodeWindow(nextHash = '') {
    episodeStartMs = now(); episodeStartPerfMs = perfNow(); episodeStartHash = nextHash || safeGetAddressHash();
    episodeTrace.length = episodeSwipes.length = recentActions.length = episodeTierEvents.length = episodeJsErrorMsgs.length = episodeExtraAnomalies.length = epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    openSwipe = null;
    const vNow = snapshotView();
    episodeTierMin = episodeTierMax = Number.isFinite(vNow.tier) ? vNow.tier : null;
    episodeWorstGrade = 'sharp'; episodeWorstPpt = null;
    epGhostMax = epGhostFrames = epGhostStepPx = epMprtBlurPx = epScrollVelPx = epGhostSamples = 0;
    epGhostCopies = 1; epShutterCoveredPct = 100; epGhostLastSerial = lastReportedGhostSerial;
    epGhostBaseFrames = Math.max(0, Math.round(Number(snapshotFidelity()?.ghost?.ghostFrames) || 0));
    episodeViewSwitchMs = episodeLongTasks = episodeMaxLongTaskMs = episodeJsErrors = episodeNoopClicks = 0;
    episodeFirstInteractionMs = episodeTabReturnMs = null; hasUiEventInEpisode = hasPlayControl = false;
    episodeZoomStart = episodeZoomMin = episodeZoomMax = episodeZoomEnd = readCurrentZoom(vNow.zoom);
    paintStartStrokes = Number(tryCall(deps.getPaintState)?.strokes) || 0;
    resetGpuEpisodeStats();
  }

  function clearTimers() {
    if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
    if (idleTimer !== null) { clearTimeout(idleTimer); idleTimer = null; }
    if (visitTimer !== null) { clearTimeout(visitTimer); visitTimer = null; }
  }

  function armPeriodic() {
    if (periodicTimer !== null || maxEpisodeMs <= 0 || deps.attachLifecycle === false) return;
    periodicTimer = setTimeout(() => {
      periodicTimer = null;
      const st = typeof deps.getSync === 'function' ? deps.getSync() : null;
      if (!st) return;
      const fid = snapshotFidelity(), frames = Number(st.frames) || 0, skips = Number(st.skips) || 0, popsNow = Number(fid?.pops) || 0;
      const deltaFrames = frames < lastReportedFrames ? frames : frames - lastReportedFrames;
      const deltaSkips = skips < lastReportedSkips ? skips : skips - lastReportedSkips;
      const deltaPops = popsNow < lastReportedPops ? popsNow : popsNow - lastReportedPops;
      const hasNewAnom = episodeExtraAnomalies.length > 0 || !!(fid && Array.isArray(fid.anomalies) && fid.anomalies.length > anomCursor.idx);
      sampleGhostExtremes(fid);
      let hasGhosting = epGhostMax >= 0.40;
      if (!hasGhosting && typeof deps.getGhostWindowMax === 'function') {
        const gwPeek = tryCall(() => deps.getGhostWindowMax(lastReportedGhostSerial));
        if ((Number(gwPeek?.maxScore) || 0) >= 0.40) hasGhosting = true;
      }
      if (!hasGhosting && fid) {
        const curGhostMax = Number(fid.ghost?.maxScore) || Number(fid.ghostMax) || 0;
        if (curGhostMax >= 0.40 && curGhostMax > lastReportedGhostMax) hasGhosting = true;
      }
      if (deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasNewAnom || episodeSwipes.length > 0 || hasGhosting) {
        consecutiveSmoothPeriodic = 0; flush('periodic');
      } else if (deltaFrames >= 60) {
        const smoothInterval = consecutiveSmoothPeriodic < maxConsecutiveSmoothPeriodic ? smoothPeriodicMs : Math.max(smoothPeriodicMs * 3, 180000);
        if (now() - episodeStartMs >= smoothInterval * 0.85) { consecutiveSmoothPeriodic += 1; flush('periodic'); }
      }
      if (snapshotView().playing || deltaFrames > 0) armPeriodic();
    }, maxEpisodeMs);
    if (periodicTimer && typeof periodicTimer.unref === 'function') periodicTimer.unref();
  }

  function flush(reason = 'auto', viewOverride = null) {
    clearTimers(); gestureCapture.flushWheelBatch(); gestureCapture.flushSlideBatch(); flushZoomBatch(); flushViscBatch(); finalizeOpenSwipe(now()); syncTrackedUiChanges({ fromFlush: true, view: viewOverride || currentView });
    if (typeof deps.getSync !== 'function') return null;
    const st = deps.getSync();
    if (!st) return null;
    const totalSkips = Number(st.skips) || 0, totalFrames = Number(st.frames) || 0;
    if (totalFrames < lastReportedFrames) {
      lastReportedSkips = lastReportedFrames = 0; resetRingCursor(eventCursor); resetRingCursor(slowCursor); lastReportedSyncSerial = -1;
      epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    } else if (totalSkips < lastReportedSkips) lastReportedSkips = 0;      // (the account began again for a screen of 48 or 50 Hz; its frames go on)
    const fid = snapshotFidelity();
    updateEpisodeFidelityExtremes(fid);
    const totalPops = Number(fid?.pops) || 0;
    if (fid && totalPops < lastReportedPops) { lastReportedPops = 0; resetRingCursor(popCursor); resetRingCursor(nearCursor); }

    let gw = typeof deps.getGhostWindowMax === 'function' ? tryCall(() => deps.getGhostWindowMax(lastReportedGhostSerial)) : null;
    if (gw && Number.isFinite(gw.serial) && gw.serial < lastReportedGhostSerial) lastReportedGhostSerial = gw.serial;
    const curGhostMax = Number(fid?.ghost?.maxScore) || Number(fid?.ghostMax) || 0;
    if (curGhostMax < lastReportedGhostMax) lastReportedGhostMax = 0;
    const hasGhosting = !!(epGhostMax >= 0.40 || (Number(gw?.maxScore) || 0) >= 0.40 || (curGhostMax >= 0.40 && curGhostMax > lastReportedGhostMax));

    const deltaSkips = Math.max(0, totalSkips - lastReportedSkips), deltaFrames = Math.max(0, totalFrames - lastReportedFrames), deltaPops = Math.max(0, totalPops - lastReportedPops);
    const tNow = now(), liveView = snapshotView(), view = viewOverride || liveView;
    currentView = liveView;
    noteZoomSample(readCurrentZoom(view.zoom));
    const actions = activeActionsList(tNow, view);
    const hasActionsOrTrace = actions.length > 0 || episodeTrace.length > 0 || episodeSwipes.length > 0 || episodeTierEvents.length > 0 || deltaPops > 0;
    const hasNewAnom = episodeExtraAnomalies.length > 0 || !!(fid && Array.isArray(fid.anomalies) && fid.anomalies.length > anomCursor.idx);
    const hasAnyIssueOrSwipe = deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasNewAnom || episodeSwipes.length > 0 || hasGhosting;
    const allowStaticVisit = reason === 'visit' || hasUiEventInEpisode || episodeJsErrors > 0 || ((reason === 'hidden' || reason === 'pagehide') && !visitLoggedForView && Math.max(0, tNow - episodeStartMs) >= 1200);

    if (!hasAnyIssueOrSwipe && reason !== 'marker' && !allowStaticVisit && (deltaFrames === 0 || (deltaFrames < 10 && !hasActionsOrTrace))) {
      if (reason === 'hidden' || reason === 'pagehide' || reason === 'idle-sleep') transport.flushSendQueue({ preferBeacon: reason === 'hidden' || reason === 'pagehide' });
      return null;
    }

    const viewSwitched = !!(viewOverride && (viewOverride.sig !== liveView.sig || viewOverride.print !== liveView.print || viewOverride.chart !== liveView.chart || viewOverride.mode !== liveView.mode));
    const gmFlush = viewSwitched ? null : sampleGpuMetrics();
    const fpFlush = viewSwitched ? null : snapshotFramePhase();
    const gpuMetricsSummary = summarizeGpuMetrics();
    const tailEvents = sliceNewRing(st.events, eventCursor), tailSlow = sliceNewRing(st.slowFrames, slowCursor), by = st.by || '';
    const newEvents = epPendingSkipEvents.length ? [...epPendingSkipEvents, ...tailEvents] : tailEvents;
    const newSlowFrames = epPendingSlowFrames.length ? [...epPendingSlowFrames, ...tailSlow] : tailSlow;
    epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    const { slowNotes, addSlowNote } = createSlowNotesCollector(), account = formatSkipAccount(st, lastReportedCounts);
    lastReportedCounts = account.counts;
    const { causes, skipBreakdown, maxHandoverMs: rawMaxHandoverMs, maxShownLateMs, maxSlowFrameMs, skipEvents } = formatSkipEventsBatch(
      newEvents, newSlowFrames, by, episodeStartMs, episodeStartPerfMs, addSlowNote,
      { skipContextMap, fallbackPhase: fpFlush, fallbackGpu: gmFlush, fallbackTier: Number.isFinite(view.tier) ? view.tier : null, compilesInEpisode: gpuMetricsSummary?.compilesInEpisode || 0, fboAllocsInEpisode: gpuMetricsSummary?.fboAllocsInEpisode || 0 },
    );
    let maxHandoverMs = rawMaxHandoverMs, hasWindowMax = false, windowWorkMaxMs = 0;
    const handoverUsualMs = typeof st.handoverMs === 'object' && st.handoverMs !== null ? round2(st.handoverMs.usual ?? 0) : 0;
    const wm = typeof deps.getSyncWindowMax === 'function' ? tryCall(() => deps.getSyncWindowMax(lastReportedSyncSerial)) : null;
    if (wm && Number.isFinite(wm.serial)) {
      hasWindowMax = true; lastReportedSyncSerial = wm.serial;
      if (Number.isFinite(wm.handoverMaxMs) && wm.handoverMaxMs > maxHandoverMs) maxHandoverMs = wm.handoverMaxMs;
      if (Number.isFinite(wm.workMaxMs)) windowWorkMaxMs = wm.workMaxMs;
    }
    if (!hasWindowMax) {
      const stHandoverWorst = typeof st.handoverMs === 'object' && st.handoverMs !== null ? Number(st.handoverMs.worst ?? st.handoverMs.usual ?? 0) : Number(st.handoverMs ?? 0);
      if (Number.isFinite(stHandoverWorst) && stHandoverWorst > maxHandoverMs) maxHandoverMs = stHandoverWorst;
    } else if (maxHandoverMs === 0 && handoverUsualMs > 0) maxHandoverMs = handoverUsualMs;

    const frameWorkUsualMs = round2(st.usualMs ?? 0);
    const frameWorkMaxMs = round2(hasWindowMax ? Math.max(windowWorkMaxMs, maxSlowFrameMs, st.usualMs ?? 0) : (Number.isFinite(Number(st.worstMs)) ? Number(st.worstMs) : Math.max(maxSlowFrameMs, st.usualMs ?? 0)));
    const { popEvents, nearMissPops, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine } = formatPopAndNearMissBatch(
      fid ? sliceNewRing(fid.events, popCursor) : [], fid ? sliceNewRing(fid.nearMisses, nearCursor) : [],
      view.tier, fid, deltaFrames, episodeStartMs, episodeStartPerfMs,
    );

    const totalReadbacks = Number(fid?.readbacks) || 0;
    const deltaReadbacks = totalReadbacks < lastReportedReadbacks ? totalReadbacks : totalReadbacks - lastReportedReadbacks;
    lastReportedPops = totalPops; lastReportedReadbacks = totalReadbacks;
    const lat = tryCall(deps.getLatency);
    const fpsRaw = Number.isFinite(st.fps) && st.fps > 0 ? st.fps : (Number.isFinite(lat?.recentFps) && lat.recentFps > 0 ? lat.recentFps : (Number.isFinite(lat?.medianFps) ? lat.medianFps : 0));
    const hzRaw = Number.isFinite(st.clockHz) && st.clockHz > 0 ? st.clockHz : (Number.isFinite(st.displayHz) && st.displayHz > 0 ? st.displayHz : 0);
    const slowFramesCount = Array.isArray(st.slowFrames) ? (newSlowFrames.length || (lastReportedFrames === 0 ? st.slowFrames.length : 0)) : (Number(st.slowFrames) || 0);
    lastReportedSkips = totalSkips; lastReportedFrames = totalFrames;

    const gov = snapshotGovernor(), pacer = snapshotPacer();
    const buildId = String(tryCall(deps.getBuildId, '') || '').slice(0, 48);
    const buildTs = String(
      tryCall(deps.getBuildTs, '')
      || (typeof window !== 'undefined' && window.__ORBIFLOW_BUILD_TS__)
      || (typeof globalThis !== 'undefined' && globalThis.__ORBIFLOW_BUILD_TS__)
      || '',
    ).slice(0, 48);
    const buildMark = String(tryCall(deps.getBuildMark, '') || '').slice(0, 48);
    const markFace = String(tryCall(deps.getMarkFace, '') || '').slice(0, 120);
    const tierVal = Number.isFinite(view.tier) ? view.tier : 0;
    const tierMin = episodeTierMin === null ? tierVal : Math.min(episodeTierMin, tierVal);
    const tierMax = episodeTierMax === null ? tierVal : Math.max(episodeTierMax, tierVal);
    const tierEventsOut = episodeTierEvents.slice(0, MAX_TIER_EVENTS);
    const durationMsNow = Math.max(0, Math.round(tNow - episodeStartMs));
    const fidAnomsSlice = fid ? sliceNewRing(fid.anomalies, anomCursor) : [];
    const mergedAnomsRaw = fidAnomsSlice.slice();
    for (const extra of episodeExtraAnomalies) {
      const extraRel = Number.isFinite(extra.tRel) ? extra.tRel : relMsFromEventTime(extra.t, episodeStartMs, episodeStartPerfMs);
      const dup = mergedAnomsRaw.some((a) => {
        if (!a || a.kind !== extra.kind || (a.control || '') !== (extra.control || '')) return false;
        const aRel = relMsFromEventTime(a.t, episodeStartMs, episodeStartPerfMs);
        return Math.abs(aRel - extraRel) <= 100 || Math.abs((Number(a.t) || 0) - (Number(extra.t) || 0)) <= 50;
      });
      if (!dup) {
        const { tRel: _drop, ...cleanExtra } = extra;
        mergedAnomsRaw.push(cleanExtra);
      }
    }
    const anomaliesOut = formatAnomaliesBatch(mergedAnomsRaw, tierEventsOut, durationMsNow, tNow, episodeStartMs, episodeStartPerfMs);
    if (gw && Number.isFinite(gw.serial)) lastReportedGhostSerial = gw.serial;
    lastReportedGhostMax = Math.max(lastReportedGhostMax, curGhostMax);

    const gwEffective = (epGhostMax > 0 || epGhostFrames > 0) ? {
      serial: gw && Number.isFinite(gw.serial) ? gw.serial : epGhostLastSerial,
      samples: Math.max(Number(gw?.samples) || 0, epGhostSamples, epGhostFrames > 0 ? 1 : 0),
      maxScore: Math.max(Number(gw?.maxScore) || 0, epGhostMax), ghostFrames: Math.max(Number(gw?.ghostFrames) || 0, epGhostFrames),
      stepPx: Math.max(Number(gw?.stepPx) || 0, epGhostStepPx), copies: Math.max(Number(gw?.copies) || 1, epGhostCopies),
      mprtBlurPx: Math.max(Number(gw?.mprtBlurPx) || 0, epMprtBlurPx), scrollVelPx: Math.max(Number(gw?.scrollVelPx) || 0, epScrollVelPx),
      shutterCoveredPct: gw && gw.samples > 0 && Number.isFinite(gw.shutterCoveredPct) ? Math.min(Math.round(gw.shutterCoveredPct), epShutterCoveredPct) : epShutterCoveredPct,
    } : gw;

    samplePendingLatencies();
    const zoomRange = (episodeZoomStart !== null && episodeZoomMin !== null && episodeZoomMax !== null && episodeZoomEnd !== null
      && (Math.abs(episodeZoomMax - episodeZoomMin) > 0.01 || Math.abs(episodeZoomStart - 1) > 0.02 || Math.abs(episodeZoomEnd - 1) > 0.02))
      ? { start: round2(episodeZoomStart), min: round2(episodeZoomMin), max: round2(episodeZoomMax), end: round2(episodeZoomEnd) } : null;

    const totalBlankFrames = Number(fid?.blankFrames) || 0;
    if (totalBlankFrames < lastReportedBlankFrames) lastReportedBlankFrames = 0;
    const deltaBlankFrames = Math.max(0, totalBlankFrames - lastReportedBlankFrames);
    lastReportedBlankFrames = totalBlankFrames;
    const fidForEpisode = fid ? { ...fid, blankFrames: deltaBlankFrames } : fid;

    const { fidelitySummary, diagnostics, ...fdFields } = formatFidelityAndDiagnostics({
      fid: fidForEpisode, st, gw: gwEffective, gov, pacer, episodeWorstGrade, episodeWorstPpt, deltaReadbacks,
      maxPopScore, maxPopDL, maxPopDHF, maxPopDFine, nearMissPops, tierEventsOut, tierMin, tierMax, deltaPops,
      anomaliesOut, episodeViewSwitchMs, episodeLongTasks, episodeMaxLongTaskMs, episodeJsErrors, jsErrorMsgs: episodeJsErrorMsgs,
      uiState: snapshotUiState(), prevView: prevViewSnapshot, zoomRange, playSummary: snapshotPlaySummary(view, actions),
      lastPaint: snapshotPaintState(actions.includes('paint')), addSlowNote, skipBreakdown, gpuMetrics: gpuMetricsSummary,
      firstInteractionMs: episodeFirstInteractionMs, tabReturnMs: episodeTabReturnMs,
      surfaceDiag: viewSwitched && (view.sig !== liveView.sig || view.mode !== liveView.mode) ? null : snapshotSurfaceDiag(),
    });

    if (account.note) slowNotes.push(account.note);      // (one more than the notes' own number, so that it pushes none of them out)
    const traceOut = episodeTrace.slice(0, MAX_TRACE_STEPS), swipesOut = episodeSwipes.slice(0, MAX_SWIPES_PER_EPISODE);
    const primaryAction = resolvePrimaryAction({
      actions, swipes: swipesOut, view, framePhase: fpFlush, fid, prevView: prevViewSnapshot, frames: deltaFrames, reason,
    });
    const actionsOut = actions.length > 0 ? actions : (primaryAction ? [primaryAction] : []);
    if (hasPlayControl) actionsOut.push('play-control');
    const startHash = episodeStartHash || view.url || safeGetAddressHash(), currentHash = safeGetAddressHash() || view.url || startHash;
    const roundedHandoverMax = round2(maxHandoverMs);

    const entry = {
      ts: tNow, episodeStartTs: episodeStartMs, durationMs: durationMsNow, sessionId, deviceId, deviceName, host, origin, app, buildId,
      ...(buildTs ? { buildTs } : {}), ...(buildMark ? { buildMark } : {}),
      markFace,
      pacerDiv: fdFields.pacerDiv, drawHz: fdFields.drawHz, reason, sig: view.sig, kind: view.kind, print: view.print, chart: view.chart,
      mode: view.mode, jetsLook: view.jetsLook, zoom: view.zoom, tier: tierVal, tierMin, tierMax, tierChanges: tierEventsOut.length,
      tierEvents: tierEventsOut, toy: view.toy, decomposing: view.decomposing, playing: view.playing,
      startUrlHash: startHash, url: currentHash, frames: deltaFrames, skips: deltaSkips, totalSkips,
      pops: deltaPops, totalPops, popReadbacks: deltaReadbacks, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine, popEvents, nearMissPops,
      ...fdFields, anomalies: anomaliesOut, fidelity: fidelitySummary, diagnostics,
      ...(gpuMetricsSummary ? { gpuMetrics: gpuMetricsSummary } : {}),
      by, fps: Number.isFinite(fpsRaw) ? +fpsRaw.toFixed(1) : 0, hz: Math.round(hzRaw), slowFrames: slowFramesCount, ...account.fields,
      handoverUsualMs, handoverMaxMs: roundedHandoverMax, maxHandoverMs: roundedHandoverMax, frameWorkUsualMs, frameWorkMaxMs,
      intervalP50Ms: round2(lat ? lat.medianMs : 0), intervalP95Ms: round2(lat ? lat.p95Ms : 0),
      intervalP99Ms: round2(lat ? lat.p99Ms : 0), intervalWorstMs: round2(lat ? lat.worstMs : 0),
      shownLatencyMs: round2(st.latencyMs ?? st.browser?.latencyMs ?? 0), maxShownLateMs: round2(maxShownLateMs),
      primaryAction, actions: actionsOut, causes, slowNotes, topStages: formatTopStages(tryCall(deps.getPerfStages)),
      skipEvents, trace: traceOut, swipes: swipesOut, device: getDevice(),
    };

    if (reason === 'burst' && deltaSkips === 0 && deltaPops === 0 && tierEventsOut.length === 0 && swipesOut.length === 0) {
      if (fdFields.anomalyCount > 0) sameViewAnomOnlyBursts += 1;
      if (hasGhosting) sameViewGhostOnlyBursts += 1;
    } else if (deltaSkips > 0 || deltaPops > 0 || tierEventsOut.length > 0 || swipesOut.length > 0) {
      sameViewAnomOnlyBursts = sameViewGhostOnlyBursts = 0;
    }
    if (reason !== 'periodic' || hasAnyIssueOrSwipe) consecutiveSmoothPeriodic = 0;
    visitLoggedForView = true;
    reports.push(entry);
    if (reports.length > maxEntries) reports.splice(0, reports.length - maxEntries);
    if (reason === 'hidden' || reason === 'pagehide') transport.persistNow(reports);
    else transport.schedulePersist(() => reports);
    transport.sendToCollector(entry, reason);
    resetEpisodeWindow(currentHash);
    return entry;
  }

  function scheduleFlush(delayOverride = null) {
    const delay = Number.isFinite(delayOverride) ? delayOverride : flushDelayMs;
    if (flushTimer !== null || delay <= 0) return;
    flushTimer = setTimeout(() => { flushTimer = null; flush('burst'); }, delay);
  }
  function scheduleBurstFlush(burstCount) {
    if (!(flushDelayMs > 0)) return;
    if (burstCount === 0) scheduleFlush(flushDelayMs);
    else if (burstCount === 1) scheduleFlush(Math.max(flushDelayMs, 30000));
    else if (burstCount === 2) scheduleFlush(Math.max(flushDelayMs, 60000));
  }
  function scheduleIdleFlush() {
    if (idleFlushDelayMs <= 0) return;
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { idleTimer = null; flush('idle'); }, idleFlushDelayMs);
  }

  function recordAction(tag) {
    if (!tag || typeof tag !== 'string') return;
    if (tag !== 'dead-click') eventSeq++;
    const tNow = now();
    noteActivity(tNow); consecutiveSmoothPeriodic = 0;
    updateEpisodeFidelityExtremes(snapshotFidelity());
    const last = recentActions[recentActions.length - 1];
    if (last && last.tag === tag && tNow - last.at < 350) last.at = tNow;
    else { recentActions.push({ tag, at: tNow }); if (recentActions.length > MAX_ACTIONS_PER_EPISODE) recentActions.shift(); }
    armPeriodic();
  }

  function recordGhosting() {
    currentView = snapshotView(); noteActivity(); sampleGpuMetrics();
    updateEpisodeFidelityExtremes(snapshotFidelity());
    scheduleBurstFlush(sameViewGhostOnlyBursts); armPeriodic();
  }

  function onSkipsChanged() {
    currentView = snapshotView(); noteActivity();
    const gm = sampleGpuMetrics(), fp = snapshotFramePhase();
    const compJumped = !!(gm && Number.isFinite(Number(gm.totalCompiles)) && lastCapturedTotalCompiles !== null && Number(gm.totalCompiles) > lastCapturedTotalCompiles);
    const allocJumped = !!(gm && Number.isFinite(Number(gm.totalFboAllocs)) && lastCapturedTotalFboAllocs !== null && Number(gm.totalFboAllocs) > lastCapturedTotalFboAllocs);
    if (gm && Number.isFinite(Number(gm.totalCompiles))) lastCapturedTotalCompiles = Number(gm.totalCompiles);
    if (gm && Number.isFinite(Number(gm.totalFboAllocs))) lastCapturedTotalFboAllocs = Number(gm.totalFboAllocs);
    if ((gm || fp || currentView) && typeof deps.getSync === 'function') {
      const st = tryCall(deps.getSync), events = Array.isArray(st?.events) ? st.events : [];
      if (events.length > 0 && skipContextMap.size < SKIP_CONTEXTS) {
        const ctxSnapshot = {
          phase: fp?.phase ? String(fp.phase) : '', jsMs: Number.isFinite(Number(fp?.jsMs)) ? Number(fp.jsMs) : undefined,
          stage: fp?.stage ? String(fp.stage) : '', gpuMs: Number.isFinite(Number(gm?.gpuMs)) ? Number(gm.gpuMs) : undefined,
          fboPasses: Number.isFinite(Number(gm?.fboPasses)) ? Number(gm.fboPasses) : undefined,
          compiled: gm ? !!(gm.compiledThisFrame || compJumped) : undefined, fboAlloc: gm ? !!(gm.fboAllocThisFrame || allocJumped) : undefined,
          resChanged: fp?.resChanged !== undefined ? !!fp.resChanged : undefined,
          tier: currentView && Number.isFinite(currentView.tier) ? currentView.tier : undefined,
        };
        if (events[0] && typeof events[0].first === 'number') {
          for (const ev of events) if (ev && typeof ev.first === 'number' && ev.first > lastCapturedEventFirst) {
            lastCapturedEventFirst = ev.first;
            if (!skipContextMap.has(ev.first)) skipContextMap.set(ev.first, ctxSnapshot);
          }
        } else {
          for (let i = (lastCapturedEventIdx <= events.length ? lastCapturedEventIdx : 0); i < events.length; i++) {
            if (events[i] && !skipContextMap.has(events[i])) skipContextMap.set(events[i], ctxSnapshot);
          }
          lastCapturedEventIdx = events.length;
        }
      }
      if (events.length > 8 && epPendingSkipEvents.length < 512) {
        const oldEvents = sliceNewRing(events.slice(0, events.length - 8), eventCursor);
        for (const ev of oldEvents) if (epPendingSkipEvents.length < 512) epPendingSkipEvents.push(ev);
      }
      if (Array.isArray(st?.slowFrames) && st.slowFrames.length > 8 && epPendingSlowFrames.length < 512) {
        const oldSlow = sliceNewRing(st.slowFrames.slice(0, st.slowFrames.length - 8), slowCursor);
        for (const sf of oldSlow) if (epPendingSlowFrames.length < 512) epPendingSlowFrames.push(sf);
      }
    }
    scheduleFlush(); armPeriodic();
  }

  function onPopsChanged() {
    currentView = snapshotView(); noteActivity(); sampleGpuMetrics();
    updateEpisodeFidelityExtremes(snapshotFidelity());
    scheduleFlush(); armPeriodic();
  }
  function onAnomalyChanged() {
    currentView = snapshotView(); noteActivity(); sampleGpuMetrics();
    scheduleBurstFlush(sameViewAnomOnlyBursts); armPeriodic();
  }
  function recordTierChange(ev = {}) {
    if (!ev || typeof ev !== 'object') return;
    const tNow = now(); noteActivity(tNow);
    const liveView = snapshotView(); currentView = liveView;
    const fid = snapshotFidelity(); updateEpisodeFidelityExtremes(fid);
    const fromT = Number.isFinite(ev.fromTier) ? Math.round(ev.fromTier) : null;
    const toT = Number.isFinite(ev.toTier) ? Math.round(ev.toTier) : (Number.isFinite(ev.tier) ? Math.round(ev.tier) : liveView.tier);
    for (const tVal of [fromT, toT]) if (Number.isFinite(tVal)) {
      episodeTierMin = episodeTierMin === null ? tVal : Math.min(episodeTierMin, tVal);
      episodeTierMax = episodeTierMax === null ? tVal : Math.max(episodeTierMax, tVal);
    }
    if (episodeTierEvents.length < MAX_TIER_EVENTS) episodeTierEvents.push(formatTierEventEntry(ev, fid, toT, fromT, tNow, episodeStartMs));
    scheduleFlush(); armPeriodic();
  }
  function recordMarker(note = 'user-mark') {
    const tNow = now(); noteActivity(tNow);
    pushTrace({ op: 'mark', t: Math.max(0, Math.round(tNow - episodeStartMs)), dt: 0, note: String(note || 'user-mark').slice(0, 64) });
    return flush('marker');
  }
  function noteNoopClick(detail = {}) {
    const d = detail && typeof detail === 'object' ? detail : {};
    const tNow = now();
    noteActivity(tNow);
    episodeNoopClicks += 1;
    consecutiveSmoothPeriodic = 0;
    hasUiEventInEpisode = true;
    const control = String(d.control || d.id || d.target || '').slice(0, 48);
    const label = String(d.label || control || '').slice(0, 48);
    const reason = String(d.reason || d.note || '').slice(0, 64);
    const sig = String(d.sig || currentView?.sig || '').slice(0, 48);
    const stepDetail = {
      ...(control ? { control, id: control } : {}),
      ...(label ? { label } : {}),
      ...(reason ? { reason } : {}),
      ...(sig ? { sig } : {}),
    };
    recordAction('noop-click');
    pushTrace(formatUiEventStep('noop-click', stepDetail, tNow, episodeStartMs));
    if (episodeExtraAnomalies.length < 16) {
      episodeExtraAnomalies.push({
        t: tNow, tRel: Math.max(0, Math.round(tNow - episodeStartMs)), kind: 'noop-click', severity: 'low',
        ...(control ? { control } : {}),
        ...(reason ? { reason } : {}),
        ...(sig ? { sig } : {}),
      });
    }
    if (typeof deps.onNoopClick === 'function') {
      try { deps.onNoopClick({ control, id: control, label, reason, sig, t: tNow }); } catch {}
    }
    scheduleFlush();
    scheduleIdleFlush();
    armPeriodic();
  }

  // During use ignores play and play-gen: they may represent motion without
  // input. Keep a real press until this episode flushes, even past the recent
  // action window. Add it after choosing the primary action, outside replay.
  function recordPlayControl() {
    hasUiEventInEpisode = hasPlayControl = true;
    if (idleTimer === null) scheduleIdleFlush();
  }

  function recordEvent(op, detail = {}) {
    if (!op || typeof op !== 'string') return;
    if (op === 'noop-click') { noteNoopClick(detail); return; }
    const tNow = now(); noteActivity(tNow);
    if (op === 'play' && detail?.to === 'on') noteInteractionStart('play');
    consecutiveSmoothPeriodic = 0; hasUiEventInEpisode = true;
    const step = formatUiEventStep(op, detail, tNow, episodeStartMs);
    if (op === 'play' && detail?.to === 'on') gestureCapture.startCamera(op, detail.startedAt, step);
    recordAction(op); pushTrace(step);
    if (op === 'dead-click') scheduleFlush();
    scheduleIdleFlush();
  }
  // A diagnostic next to the gesture. It mustn't count as another gesture, affect dead-click
  // detection, or replace Play/drag as the action that started this episode.
  function recordPlayMotion({ kind, v, ms, frames, maxSide, maxSpeed, maxAccel, maxJerk }) {
    if (episodeTrace.length >= MAX_TRACE_STEPS) return;
    episodeTrace.push({ op: 'play-motion', kind, t: Math.max(0, Math.round(now() - episodeStartMs)), dt: Math.round(ms),
      frames, v: round3(v), maxSide: round3(maxSide), maxSpeed: round3(maxSpeed), maxAccel: round3(maxAccel), maxJerk: round3(maxJerk) });
  }
  function recordZoom(zoomVal, x = null, y = null) {
    const z = Number(zoomVal);
    if (!Number.isFinite(z) || z <= 0) return;
    const tNow = now(), prevZ = episodeZoomEnd !== null ? episodeZoomEnd : readCurrentZoom(z);
    noteZoomSample(z); noteActivity(tNow);
    if (gestureCapture.isWheelRecentlyActive(tNow)) return;
    if (!zoomBatch || tNow - zoomBatch.lastAt > 280) {
      if (zoomBatch) flushZoomBatch();
      zoomBatch = { t0: tNow, lastAt: tNow, from: prevZ ?? z, to: z, x: Number.isFinite(Number(x)) ? round3(Number(x)) : undefined, y: Number.isFinite(Number(y)) ? round3(Number(y)) : undefined };
    } else { zoomBatch.to = z; zoomBatch.lastAt = tNow; }
    if (zoomBatchTimer !== null) clearTimeout(zoomBatchTimer);
    zoomBatchTimer = setTimeout(flushZoomBatch, 280);
    if (zoomBatchTimer && typeof zoomBatchTimer.unref === 'function') zoomBatchTimer.unref();
    hasUiEventInEpisode = true; recordAction('zoom-pinch'); onMotionEnd();
  }
  function recordViscosity(fromVal, toVal) {
    const f = Number(fromVal), t = Number(toVal);
    if (!Number.isFinite(t)) return;
    const tNow = now(); noteActivity(tNow);
    if (!viscBatch || tNow - viscBatch.lastAt > 360) {
      if (viscBatch) flushViscBatch();
      viscBatch = { t0: tNow, lastAt: tNow, from: Number.isFinite(f) ? f : t, to: t };
    } else { viscBatch.to = t; viscBatch.lastAt = tNow; }
    if (viscBatchTimer !== null) clearTimeout(viscBatchTimer);
    viscBatchTimer = setTimeout(flushViscBatch, 360);
    if (viscBatchTimer && typeof viscBatchTimer.unref === 'function') viscBatchTimer.unref();
    hasUiEventInEpisode = true; recordAction('visc'); onMotionEnd();
  }
  function onMotionEnd() { samplePendingLatencies(); currentView = snapshotView(); syncTrackedUiChanges({ view: currentView }); scheduleIdleFlush(); }

  function onViewChange(reason = 'view') {
    const next = snapshotView();
    const changed = currentView && (reason === 'tab' || currentView.sig !== next.sig || currentView.print !== next.print || currentView.chart !== next.chart || currentView.mode !== next.mode || currentView.jetsLook !== next.jetsLook);
    if (changed) {
      gestureCapture.resetCameraStart();
      const leavingView = currentView, leavingUi = currentUiState || snapshotUiState();
      sameViewAnomOnlyBursts = sameViewGhostOnlyBursts = consecutiveSmoothPeriodic = 0;
      const elapsed = Math.max(0, now() - episodeStartMs), st = tryCall(deps.getSync), fid = snapshotFidelity();
      sampleGhostExtremes(fid);
      const curGhostMax = Number(fid?.ghost?.maxScore) || Number(fid?.ghostMax) || 0;
      const hasDeltaGhost = epGhostMax >= 0.40 || (curGhostMax >= 0.40 && curGhostMax > lastReportedGhostMax);
      const deltaSkips = Math.max(0, (Number(st?.skips) || 0) - lastReportedSkips);
      const deltaFrames = Math.max(0, (Number(st?.frames) || 0) - lastReportedFrames);
      const deltaPops = Math.max(0, (Number(fid?.pops) || 0) - lastReportedPops);
      const hasActionsOrTrace = recentActions.length > 0 || episodeTrace.length > 0 || episodeSwipes.length > 0 || openSwipe !== null || episodeTierEvents.length > 0 || currentView.playing || hasUiEventInEpisode;
      if (deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasDeltaGhost || deltaFrames >= 10 || hasUiEventInEpisode || (elapsed >= 1500 && hasActionsOrTrace)) {
        flush(reason, { ...currentView, tier: next.tier ?? currentView.tier });
      } else { clearTimers(); syncCursors(st, fid); }
      prevViewSnapshot = compactPrevView(leavingView, leavingUi, reason);
      visitLoggedForView = false; firstInteractionPending = true; firstInteractionStartPerf = 0; viewSwitchedSinceInit = true;
      resetEpisodeWindow(safeGetAddressHash() || next.url || '');
      if (reason !== 'init' && reason !== 'tab') {
        const tSw = now();
        let entryStep = null;
        if (leavingView.sig !== next.sig) {
          entryStep = formatUiEventStep('orbifold', { from: leavingView.sig, to: next.sig, ...(next.chart ? { chart: next.chart } : {}), ...(next.print ? { print: next.print } : {}) }, tSw, episodeStartMs);
        } else if (leavingView.print !== next.print) {
          entryStep = formatUiEventStep('print', { from: leavingView.print, to: next.print }, tSw, episodeStartMs);
        } else if (leavingView.chart !== next.chart) {
          entryStep = formatUiEventStep('chart', { from: leavingView.chart, to: next.chart }, tSw, episodeStartMs);
        }
        if (entryStep) { entryTraceSteps.add(entryStep); pushTrace(entryStep); }
      }
      scheduleVisitBreadcrumb();
    } else if (!currentView) {
      visitLoggedForView = false; resetEpisodeWindow(safeGetAddressHash() || next.url || '');
      if (pendingBootTabReturnStep) { pushTrace(pendingBootTabReturnStep); hasUiEventInEpisode = true; pendingBootTabReturnStep = null; }
      scheduleVisitBreadcrumb();
    }
    currentView = next; currentUiState = snapshotUiState();
    prevTracked = readTrackedSnapshot(next);
    noteZoomSample(readCurrentZoom(next.zoom));
    if (episodeTierMin === null && Number.isFinite(next.tier)) episodeTierMin = episodeTierMax = next.tier;
    if (next.playing) armPeriodic();
  }

  function onSyncReset() {
    flush('reset');
    lastReportedSkips = lastReportedFrames = lastReportedPops = lastReportedBlankFrames = sameViewAnomOnlyBursts = sameViewGhostOnlyBursts = lastCapturedEventIdx = 0; lastReportedCounts = null;
    lastReportedSyncSerial = lastReportedGhostSerial = lastCapturedEventFirst = -1;
    lastReportedGhostMax = 0;
    for (const c of [eventCursor, slowCursor, popCursor, nearCursor, anomCursor]) resetRingCursor(c);
    resetEpisodeWindow(safeGetAddressHash());
  }

  const gestureCapture = createGestureCaptureController({
    now, perfNow, cleanupFns, getEpisodeStartMs: () => episodeStartMs, getEpisodeStartPerfMs: () => episodeStartPerfMs,
    getSync: () => tryCall(deps.getSync), snapshotFidelity, snapshotFluidStats, snapshotPaintState,
    getGhostWindowMax: deps.getGhostWindowMax, readCurrentZoom, readCurrentGhostSerial, getWheelKind: deps.getWheelKind,
    noteActivity, noteInteractionStart, noteZoomSample, recordAction, recordEvent, noteNoopClick, pushTrace,
    getEventSeq: () => eventSeq, getJsErrorCount: () => episodeJsErrors, getAddressHash: () => safeGetAddressHash(),
    pushSwipe: (item) => { episodeSwipes.push(item); }, getSwipeCount: () => episodeSwipes.length,
    getTierEventCount: () => episodeTierEvents.length, samplePendingLatencies, sampleSwipeRuntime, finalizeOpenSwipe,
    setOpenSwipe: (sw) => { openSwipe = sw; }, onMotionEnd,
  });
  if (deps.attachLifecycle !== false) gestureCapture.bindWindowNoop();

  const onVisibility = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      const vNow = currentView || snapshotView();
      writeLastHidden({ ts: now(), sig: vNow.sig || '', print: vNow.print || '', url: curLocationUrl(), sessionId });
      if (!flush('hidden') && transport.isPersistDirty()) transport.persistNow(reports);
    } else if (document.visibilityState === 'visible') {
      const prev = readLastHidden();
      if (prev && Number.isFinite(prev.ts)) {
        const hiddenMs = Math.max(0, Math.round(now() - prev.ts));
        clearLastHidden();
        if (hiddenMs <= 30000) {
          tabReturnPendingPerf = perfNow(); tabReturnStartFrames = currentSyncFrames(); episodeTabReturnMs = null;
          if (typeof deps.onTabReturn === 'function') try { deps.onTabReturn({ kind: 'tab-return', reload: false, hiddenMs, prevSig: prev.sig || '', prevPrint: prev.print || '' }); } catch {}
          recordEvent('tab-return', { ms: hiddenMs, tabReturnMs: hiddenMs });
        }
      }
    }
  };

  {
    const prevHidden = readLastHidden();
    if (prevHidden && Number.isFinite(prevHidden.ts) && prevHidden.sessionId && prevHidden.sessionId !== sessionId) {
      const hiddenMs = now() - prevHidden.ts, curUrl = curLocationUrl();
      clearLastHidden();
      if ((!prevHidden.url || !curUrl || prevHidden.url === curUrl) && hiddenMs >= 0 && hiddenMs <= 30000) {
        const roundedMs = Math.round(hiddenMs);
        tabReturnPendingPerf = perfNow(); tabReturnStartFrames = currentSyncFrames(); episodeTabReturnMs = null;
        const step = formatUiEventStep('tab-return-reload', { ms: roundedMs, tabReturnMs: roundedMs }, now(), episodeStartMs);
        pushTrace(step); pendingBootTabReturnStep = step; hasUiEventInEpisode = true;
        if (typeof deps.onTabReturn === 'function') try { deps.onTabReturn({ kind: 'tab-return-reload', reload: true, hiddenMs: roundedMs, prevSig: prevHidden.sig || '', prevPrint: prevHidden.print || '' }); } catch {}
      }
    }
  }
  const onPageHide = () => { if (!flush('pagehide') && transport.isPersistDirty()) transport.persistNow(reports); };

  if (deps.attachLifecycle !== false && typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onVisibility);
  if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide);
    const onErr = (ev) => {
      episodeJsErrors++;
      try {
        let msg = '';
        if (ev?.message) { const src = ev.filename ? String(ev.filename).split('/').pop() : ''; msg = src ? `${ev.message} @${src}:${ev.lineno || 0}` : ev.message; }
        else if (ev && ev.reason !== undefined) msg = typeof ev.reason?.message === 'string' ? ev.reason.message : String(ev.reason);
        const clean = msg.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (clean && episodeJsErrorMsgs.length < 3 && !episodeJsErrorMsgs.includes(clean)) episodeJsErrorMsgs.push(clean);
      } catch {}
      scheduleFlush();
    };
    window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onErr);
    cleanupFns.push(() => { window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onErr); });
  }
  if (deps.attachLifecycle !== false && typeof PerformanceObserver === 'function') {
    try {
      if (Array.isArray(PerformanceObserver.supportedEntryTypes) && PerformanceObserver.supportedEntryTypes.includes('longtask')) {
        const ltObs = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) { const dur = Number(e?.duration) || 0; episodeLongTasks++; if (dur > episodeMaxLongTaskMs) episodeMaxLongTaskMs = dur; }
        });
        ltObs.observe({ type: 'longtask', buffered: false });
        cleanupFns.push(() => { try { ltObs.disconnect(); } catch {} });
      }
    } catch {}
  }

  const refreshDevice = () => (cachedDevice = collectDeviceInfo(deps, uaHints));
  const tick = () => { samplePendingLatencies(); sampleGpuMetrics(); updateEpisodeFidelityExtremes(snapshotFidelity()); syncTrackedUiChanges(); };
  const clear = () => { reports = []; episodeSwipes.length = 0; openSwipe = null; transport.persistNow(reports); };
  const listFn = () => reports.slice();
  const swipesFn = () => {
    const out = [];
    for (const r of reports) if (Array.isArray(r?.swipes)) out.push(...r.swipes);
    if (episodeSwipes.length) out.push(...episodeSwipes);
    return out;
  };
  const summaryFn = () => summarizeSkipReports(reports);
  const setDeviceName = (name) => {
    deviceName = typeof name === 'string' ? name.trim().slice(0, 64) : '';
    safeStorageSet(storage, SKIP_LOG_DEVICE_NAME_KEY, deviceName || null);
    return deviceName;
  };
  const recordViewSwitchMs = (ms) => { const v = Number(ms); if (Number.isFinite(v) && v >= 0) episodeViewSwitchMs = Math.max(episodeViewSwitchMs, v); };
  const setPaused = (v) => { paused = !!v; };
  const isPaused = () => paused;
  const getDeviceName = () => deviceName, getDeviceId = () => deviceId, getSessionId = () => sessionId;

  return {
    recordAction, recordEvent, recordPlayControl, recordPlayMotion, noteNoopClick, recordZoom, recordViscosity, onSkipsChanged, onPopsChanged, onAnomalyChanged,
    recordGhosting, recordTierChange, recordViewSwitchMs, recordMarker, noteGrade, onMotionEnd, onViewChange, onSyncReset,
    refreshDevice, tick, sampleGpuMetrics, noteFrameRendered: (gm = null) => { samplePendingLatencies(); if (gm) sampleGpuMetrics(gm); }, flush, clear,
    setEndpoint: transport.setEndpoint, getEndpoint: transport.getEndpoint,
    hasExplicitEndpointParam: transport.hasExplicitEndpointParam, getTransportState: transport.getTransportState,
    setPaused, isPaused, setDeviceName, getDeviceName, getDeviceId, getSessionId, getHost: () => host,
    attachGestureCapture: gestureCapture.attachGestureCapture, list: listFn, swipes: swipesFn, summary: summaryFn,
    noteCameraFrame: gestureCapture.noteCameraFrame,
    close() {
      transport.close(); clearTimers();
      if (periodicTimer !== null) { clearTimeout(periodicTimer); periodicTimer = null; }
      gestureCapture.close();
      if (zoomBatchTimer !== null) { clearTimeout(zoomBatchTimer); zoomBatchTimer = null; }
      if (viscBatchTimer !== null) { clearTimeout(viscBatchTimer); viscBatchTimer = null; }
      while (cleanupFns.length) try { cleanupFns.pop()(); } catch {}
      if (deps.attachLifecycle !== false && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onVisibility);
      if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', onPageHide);
    },
    api: () => ({
      list: listFn, swipes: swipesFn, summary: summaryFn, refreshDevice, tick,
      cameraStart: gestureCapture.cameraStart,
      flush: (reason = 'manual') => flush(reason), mark: (note = 'user-mark') => recordMarker(note), clear,
      setEndpoint: transport.setEndpoint, getEndpoint: transport.getEndpoint, getTransportState: transport.getTransportState,
      setPaused, isPaused, setDeviceName, getDeviceName, getDeviceId, getSessionId,
      recordAction, recordEvent, noteNoopClick, recordZoom, recordViscosity, recordViewSwitchMs,
    }),
  };
}
