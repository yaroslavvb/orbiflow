// skip-log.js — zero-UI smooth & skip telemetry recorder for Orbiflow.

import { readTopline } from './meter-line.js';
import { readUhpFold } from './uhp-fold.js';
import { readReleaseTurn } from './release-turn.js';
import { ringWrapForView, ringWrapConflict, ringWrapJump } from './ring-wrap.js';
import { recordedRiemannPole } from './riemann-pole.js';
import { readUnfoldSeams } from './unfold-seams.js';
import {
  SKIP_LOG_DEVICE_ID_KEY, SKIP_LOG_DEVICE_NAME_KEY, SKIP_LOG_MAX_ENTRIES,
  METRIC_VERSION, INTERACTION_ACTIONS, paneForAction, PRIMARY_CAUSES,
  MAX_ACTIONS_PER_EPISODE, MAX_TRACE_STEPS, MAX_SWIPES_PER_EPISODE, MAX_TIER_EVENTS, GRADE_RANK,
  safeStorageGet, safeStorageSet, readParam, normalizeEndpoint, classifyHost, randomToken,
  episodeProducer, eligibleForCollector,
  round1, round2, round3, round1OrNull, round2OrNull, shortGpuLabel, collectDeviceInfo, deviceViewport, normalizeViewSnapshot,
  formatUiEventStep, formatTopStages, resolvePrimaryAction, relMsFromEventTime, formatSwipeEntry, formatTierEventEntry,
  createSlowNotesCollector, formatSkipEventsBatch, formatSkipAccount, formatPopAndNearMissBatch, gpuSkipTimerMs,
  formatAnomaliesBatch, resolutionWindow, formatFidelityAndDiagnostics, summarizeSkipReports, limitWheelPaths,
} from './skip-log-format.js';
import { createTelemetryTransport, createGestureCaptureController, quietTimer } from './skip-log-capture.js';
import { limitTouchPaths } from '../collector/src/touch-path.js';
import { createGpuEpisode } from './episode-fields.js';
import { createLoadContext } from './load-context.js';
import { usesClockCopies } from './motifs.js';
import { TC_TAB_LIMIT_PX } from '../tools/jerk-daily/lib/tc-tabs.mjs';
import { sanitizeVisiblePanes } from '../tools/jerk-daily/lib/visible-panes.mjs';

export {
  DEFAULT_TELEMETRY_ENDPOINT, DEFAULT_DASHBOARD_URL, SKIP_LOG_STORAGE_KEY, SKIP_LOG_OUTBOX_KEY, SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY, SKIP_LOG_DEVICE_ID_KEY, SKIP_LOG_DEVICE_NAME_KEY,
  parseSkipLogParam, normalizeEndpoint, summarizeSkipReports,
} from './skip-log-format.js';

const PERSIST_IDLE_MS = 800;
const ACTION_WINDOW_MS = 12_000;
const SKIP_CONTEXTS = 256;       // (as many as the meter's log keeps: vsync.js, `log`)
const LAST_HIDDEN_KEY = 'orbiflow.lastHidden';

const ownStorage = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const tryCall = (fn, fallback = null) => { if (typeof fn !== 'function') return fallback; try { return fn() ?? fallback; } catch { return fallback; } };

export function createSkipLogger(deps = {}) {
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
  let producer = episodeProducer(searchStr, hashStr, isWebdriver);
  const localOnly = producer !== 'human';
  const storage = localOnly ? null : (deps.storage !== undefined ? deps.storage : ownStorage());
  const flushDelayMs = Number.isFinite(deps.flushDelayMs) ? deps.flushDelayMs : 5000;
  const idleFlushDelayMs = Number.isFinite(deps.idleFlushDelayMs) ? deps.idleFlushDelayMs : (host === 'spacesheep' ? 3500 : 4000);
  const visitDwellMs = Number.isFinite(deps.visitDwellMs) ? Math.max(0, deps.visitDwellMs) : (deps.attachLifecycle === false ? 0 : 2000);
  const persistIdleMs = Number.isFinite(deps.persistIdleMs) ? deps.persistIdleMs : PERSIST_IDLE_MS;
  const maxEpisodeMs = Number.isFinite(deps.maxEpisodeMs) ? deps.maxEpisodeMs : 60000;
  const smoothPeriodicMs = Number.isFinite(deps.smoothPeriodicMs) ? deps.smoothPeriodicMs : maxEpisodeMs;
  const maxConsecutiveSmoothPeriodic = Number.isFinite(deps.maxConsecutiveSmoothPeriodic) ? deps.maxConsecutiveSmoothPeriodic : 2;
  const batchDelayMs = Number.isFinite(deps.batchDelayMs) ? Math.max(0, deps.batchDelayMs) : (typeof deps.send === 'function' ? 0 : (host === 'spacesheep' ? 5000 : 4000));
  const batchMaxItems = Number.isFinite(deps.batchMaxItems) ? Math.max(1, deps.batchMaxItems) : 5;
  const batchMaxBytes = Number.isFinite(deps.batchMaxBytes) ? Math.max(1024, deps.batchMaxBytes) : 28000;
  const maxEntries = Number.isFinite(deps.maxEntries) ? Math.min(SKIP_LOG_MAX_ENTRIES, Math.max(1, deps.maxEntries)) : SKIP_LOG_MAX_ENTRIES;
  const defaultEndpoint = normalizeEndpoint(deps.defaultEndpoint || '');

  let paused = !!deps.paused, idleSleeping = false, lastActivityAt = now();
  const transport = createTelemetryTransport({
    storage, maxEntries, defaultEndpoint, searchStr, hashStr, hostname, isWebdriver, persistIdleMs,
    batchDelayMs, batchMaxItems, batchMaxBytes, now, getLastActivityAt: () => lastActivityAt, isPaused: () => paused,
    customSend: deps.send, fetchFn: deps.fetch, sendBeaconFn: deps.sendBeacon, random: deps.random,
    requestTimeoutMs: deps.requestTimeoutMs, backoffBaseMs: deps.backoffBaseMs, backoffMaxMs: deps.backoffMaxMs,
    maxQueueItems: deps.maxQueueItems, outboxMaxBytes: deps.outboxMaxBytes,
  });

  let sStorage = null;
  if (!localOnly) {
    if (deps.sessionStorage !== undefined) sStorage = deps.sessionStorage;
    else { try { sStorage = typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { sStorage = null; } }
  }

  const readWinNameDeviceId = () => {
    try {
      const wn = typeof window !== 'undefined' && typeof window.name === 'string' ? window.name : '';
      const m = /(?:^|;)orbiflow:devId=(dev_[a-zA-Z0-9_-]{6,40})(?:;|$)/.exec(wn);
      return m ? m[1] : '';
    } catch { return ''; }
  };
  const writeWinNameDeviceId = (id) => {
    try {
      if (typeof window === 'undefined' || !id) return false;
      const cur = typeof window.name === 'string' ? window.name : '';
      if (!cur) { window.name = `orbiflow:devId=${id}`; return true; }
      if (/(?:^|;)orbiflow:devId=/.test(cur)) {
        window.name = cur.replace(/(^|;)orbiflow:devId=[^;]*/, `$1orbiflow:devId=${id}`);
        return true;
      }
      if (cur.length < 256) { window.name = `${cur};orbiflow:devId=${id}`; return true; }
    } catch { /* ignore */ }
    return false;
  };

  const useSessionDeviceFallback = !localOnly && (deps.sessionStorage !== undefined || typeof window !== 'undefined');
  let deviceId = safeStorageGet(storage, SKIP_LOG_DEVICE_ID_KEY);
  if ((!deviceId || typeof deviceId !== 'string' || !deviceId.trim()) && useSessionDeviceFallback) {
    deviceId = safeStorageGet(sStorage, SKIP_LOG_DEVICE_ID_KEY) || readWinNameDeviceId();
  }
  if (!deviceId || typeof deviceId !== 'string' || !deviceId.trim()) {
    deviceId = 'dev_' + randomToken();
  }
  const savedLocal = safeStorageSet(storage, SKIP_LOG_DEVICE_ID_KEY, deviceId);
  if (!savedLocal && useSessionDeviceFallback) {
    const savedSess = safeStorageSet(sStorage, SKIP_LOG_DEVICE_ID_KEY, deviceId);
    if (!savedSess) writeWinNameDeviceId(deviceId);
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
  let episodeSeq = 0;
  const sealedJsonByEntry = new WeakMap();
  let lastReportedSyncGen = null, lastReportedFrames = 0, lastReportedSkips = 0, lastReportedLostRefreshes = 0, lastReportedSlowFrames = 0;
  let lastReportedHitches = 0, lastReportedOnsetSkips = 0, lastReportedWebkitBegunLate = 0;
  let lastReportedSyncSerial = -1, lastReportedSyncEventSeq = 0, lastReportedCounts = null;
  let lastReportedCauseCounts = {};
  let lastReportedFidGen = null, lastReportedPops = 0, lastReportedBlankFrames = 0, lastReportedBlankProbes = 0, lastReportedReadbacks = 0;
  let lastReportedAnomalies = 0;
  let lastReportedGhostGen = null, lastReportedGhostSerial = -1, lastReportedGhostFidFrames = 0, lastReportedGhostFidGen = null;
  const eventCursor = { idx: 0, serial: -1, idSerial: 0, key: 'first' }, slowCursor = { idx: 0, serial: -1, idSerial: 0, key: 'frame' };
  const popCursor = { idx: 0, serial: -1, idSerial: 0, key: 'seq' }, nearCursor = { idx: 0, serial: -1, idSerial: 0, key: 'seq' }, anomCursor = { idx: 0, serial: -1, idSerial: 0, key: 'seq' };
  const epPendingSkipEvents = [], epPendingSlowFrames = [];

  let episodeStartMs = now(), episodeStartPerfMs = perfNow(), episodeStartHash = safeGetAddressHash();
  const loadContext = createLoadContext({
    nav, now: perfNow,
    win: deps.attachLifecycle !== false && typeof window !== 'undefined' ? window : null,
    doc: typeof document !== 'undefined' ? document : null,
  });
  let longTaskSupported = false, longTaskTotalMs = 0, taskObserver = null;
  const isHidden = () => typeof document !== 'undefined' &&
    (document.hidden || document.visibilityState === 'hidden');
  let foregroundSince = isHidden() || paused ? Infinity : episodeStartPerfMs;
  let hiddenHere = null;
  let currentView = null, currentUiState = null, flushTimer = null, visitTimer = null, periodicTimer = null;
  const idleTimer = quietTimer(idleFlushDelayMs, () => flush('idle'));
  // A final motion callback can already see the incoming controls. Keep
  // the identity at the last boundary independent of these live samples.
  let boundView = null, pendingAddress = false;
  // One detector window can span several layouts without a change of
  // address. Use the first measurement's viewport. A later change of panes
  // makes attribution ambiguous even if we switch back before the upload.
  const readPanes = typeof deps.getVisiblePanes === 'function'
    ? () => sanitizeVisiblePanes(tryCall(deps.getVisiblePanes, 'unknown')) : () => undefined;
  let startPanes, startViewport, measuredPanes, measuredViewport;
  function resetPaneWindow() {
    startPanes = readPanes();
    startViewport = deviceViewport();
    measuredPanes = measuredViewport = undefined;
  }
  function noteVisiblePanes() {
    if (measuredPanes === 'mixed') return;
    const panes = readPanes();
    if (panes === undefined) return;
    if (!measuredViewport) {
      measuredPanes = panes;
      measuredViewport = deviceViewport();
    } else if (panes !== measuredPanes) measuredPanes = 'mixed';
  }
  let visitLoggedForView = false, hasUiEventInEpisode = false, hasPlayControl = false, prevViewSnapshot = null;
  let episodeZoomStart = null, episodeZoomMin = null, episodeZoomMax = null, episodeZoomEnd = null, paintStartStrokes = 0;
  let sameViewAnomOnlyBursts = 0, sameViewGhostOnlyBursts = 0, consecutiveSmoothPeriodic = 0;
  let cachedDevice = null, uaHints = null, openSwipe = null, episodeTierMin = null, episodeTierMax = null;
  let episodeWorstGrade = 'sharp', episodeWorstPpt = null;
  let episodeViewSwitchMs = 0, episodeLongTasks = 0, episodeMaxLongTaskMs = 0, episodeJsErrors = 0, episodeNoopClicks = 0, eventSeq = 0;
  let resolution = resolutionWindow();
  const recentActions = [], episodeTrace = [], episodeSwipes = [], episodeTierEvents = [], episodeJsErrorMsgs = [], episodeExtraAnomalies = [], cleanupFns = [];
  const entryTraceSteps = new WeakSet();

  const gpu = createGpuEpisode();
  let lastCapturedEventFirst = -1, lastCapturedEventId = 0, lastCapturedEventIdx = 0, viewSwitchedSinceInit = false;
  const skipContextMap = new Map();

  let zoomBatch = null, viscBatch = null;
  const zoomBatchTimer = quietTimer(280, flushZoomBatch, { unref: true });
  const viscBatchTimer = quietTimer(360, flushViscBatch, { unref: true });
  let prevTracked = null;
  let inputSeq = 0, totalDrawSerial = 0;
  const paneDrawSerial = Object.create(null);
  const paneLastConsumedInputSeq = Object.create(null);
  let firstInteractionPending = true, firstInteractionStartPerf = 0, firstInteractionStartFrames = 0;
  let firstInteractionTargetPane = '', firstInteractionInputSeq = 0, firstInteractionStartDrawSerial = 0;
  let firstInteractionDrawClosed = false, firstInteractionCancelled = false, firstInteractionBackgrounded = false;
  let episodeFirstInteractionMs = null, episodeFirstInteractionToHandoffMs = null, episodeFirstInteractionToShownMs = null, episodeFirstInteractionMissingReason = null;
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
  const readSyncCursor = () => (typeof deps.getSyncCursor === 'function' ? tryCall(deps.getSyncCursor) : null);
  const currentSyncFrames = () => {
    const cur = readSyncCursor();
    if (cur && Number.isFinite(cur.frames)) return cur.frames;
    const st = tryCall(deps.getSync);
    return st ? (Number(st.frames) || 0) : 0;
  };
  const nextInputSeq = () => (++inputSeq);
  const getPaneDrawSerial = (pane = 'pattern') => paneDrawSerial[pane] || 0;

  function noteInteractionStart(op, target = '', startPerfT = null, seq = 0, startFramesHint = null) {
    if (!firstInteractionPending || episodeFirstInteractionMs !== null || firstInteractionStartPerf > 0) return;
    if (!INTERACTION_ACTIONS.has(op)) return;
    const pt = Number.isFinite(startPerfT) ? startPerfT : perfNow();
    const pane = paneForAction(op, target);
    const effSeq = seq > 0 ? seq : nextInputSeq();
    firstInteractionPending = false;
    firstInteractionStartPerf = pt;
    firstInteractionTargetPane = pane;
    firstInteractionInputSeq = effSeq;
    firstInteractionStartDrawSerial = paneDrawSerial[pane] || 0;
    firstInteractionDrawClosed = false;
    firstInteractionCancelled = false;
    firstInteractionBackgrounded = false;
    episodeFirstInteractionMissingReason = null;
    firstInteractionStartFrames = Number.isFinite(startFramesHint) ? startFramesHint : currentSyncFrames();
  }

  function noteInteractionCancelled(pane = '', seq = 0, reason = 'pointer-cancelled') {
    if (firstInteractionDrawClosed || !(firstInteractionStartPerf > 0) || episodeFirstInteractionMs !== null) return;
    if (seq > 0 && firstInteractionInputSeq > 0 && seq !== firstInteractionInputSeq) return;
    if (pane && firstInteractionTargetPane && pane !== firstInteractionTargetPane) return;
    firstInteractionCancelled = true;
    episodeFirstInteractionMissingReason = reason;
  }

  function applyStageToPending(stage, pane, consumedInputSeq, ptNow, frameDrawnPerfT = NaN) {
    // Presentation callbacks can arrive out of order. Keep the earliest
    // eligible timestamp within each interaction until the record seals.
    const hasConsumedSeq = consumedInputSeq !== null && consumedInputSeq !== undefined && Number.isFinite(consumedInputSeq);
    const seqNum = hasConsumedSeq ? consumedInputSeq : -1;
    const hasDrawOrigin = Number.isFinite(frameDrawnPerfT);
    if (stage === 'draw') gestureCapture.onPaneDraw(pane, consumedInputSeq, ptNow);
    else if (stage === 'handoff') gestureCapture.onPaneHandoff(pane, consumedInputSeq, ptNow, frameDrawnPerfT);
    else if (stage === 'shown') gestureCapture.onPaneShown(pane, consumedInputSeq, ptNow, frameDrawnPerfT);

    if (openSwipe && !openSwipe.cancelled && !openSwipe.backgrounded) {
      const paneOk = !pane || !openSwipe.target || openSwipe.target === pane;
      const seqOk = !(hasConsumedSeq && openSwipe.inputSeq > 0) || seqNum >= openSwipe.inputSeq;
      const originOk = !hasDrawOrigin || frameDrawnPerfT >= openSwipe.startPerfT;
      if (paneOk && seqOk) {
        const ms = Math.max(0, ptNow - openSwipe.startPerfT);
        if (stage === 'draw' && openSwipe.firstFrameMs === null) {
          openSwipe.firstFrameMs = ms;
          openSwipe.inputToDrawMs = ms;
          openSwipe.firstDrawMissingReason = null;
        } else if (stage === 'handoff' && ms < (openSwipe.inputToHandoffMs ?? Infinity) && openSwipe.firstFrameMs !== null && originOk && ms >= openSwipe.firstFrameMs) {
          openSwipe.inputToHandoffMs = ms;
        } else if (stage === 'shown' && ms < (openSwipe.inputToShownMs ?? Infinity) && openSwipe.firstFrameMs !== null && originOk && ms >= openSwipe.firstFrameMs) {
          openSwipe.inputToShownMs = ms;
        }
      }
    }

    if (firstInteractionStartPerf > 0 && !firstInteractionCancelled && !firstInteractionBackgrounded) {
      const paneOk = !pane || !firstInteractionTargetPane || firstInteractionTargetPane === pane;
      const seqOk = !(hasConsumedSeq && firstInteractionInputSeq > 0) || seqNum >= firstInteractionInputSeq;
      const originOk = !hasDrawOrigin || frameDrawnPerfT >= firstInteractionStartPerf;
      if (paneOk && seqOk) {
        const ms = Math.max(0, ptNow - firstInteractionStartPerf);
        if (stage === 'draw' && !firstInteractionDrawClosed && episodeFirstInteractionMs === null) {
          episodeFirstInteractionMs = ms;
          firstInteractionDrawClosed = true;
          episodeFirstInteractionMissingReason = null;
        } else if (stage === 'handoff' && ms < (episodeFirstInteractionToHandoffMs ?? Infinity) && firstInteractionDrawClosed && episodeFirstInteractionMs !== null && originOk && ms >= episodeFirstInteractionMs) {
          episodeFirstInteractionToHandoffMs = ms;
        } else if (stage === 'shown' && ms < (episodeFirstInteractionToShownMs ?? Infinity) && firstInteractionDrawClosed && episodeFirstInteractionMs !== null && originOk && ms >= episodeFirstInteractionMs) {
          episodeFirstInteractionToShownMs = ms;
        }
      }
    }

    if (stage === 'draw' && tabReturnPendingPerf > 0 && episodeTabReturnMs === null) {
      episodeTabReturnMs = Math.max(0, ptNow - tabReturnPendingPerf);
      tabReturnPendingPerf = 0;
    }
  }

  function samplePendingLatencies(ptNow = perfNow()) {
    if (totalDrawSerial > 0) return;
    const needWheel = gestureCapture.hasPendingWheelLatency();
    const needPtr = gestureCapture.hasPendingPointerLatency();
    const needOpen = Boolean(openSwipe && openSwipe.firstFrameMs === null && !openSwipe.cancelled && !openSwipe.backgrounded);
    const needFirst = !firstInteractionDrawClosed && !firstInteractionCancelled && !firstInteractionBackgrounded && firstInteractionStartPerf > 0 && episodeFirstInteractionMs === null;
    const needTab = tabReturnPendingPerf > 0 && episodeTabReturnMs === null;
    if (!needWheel && !needPtr && !needOpen && !needFirst && !needTab) return;
    const framesNow = currentSyncFrames();
    if (needWheel) gestureCapture.sampleWheelLatency(framesNow, ptNow);
    if (needPtr) gestureCapture.sampleActivePointersByFrames(framesNow, ptNow);
    if (needOpen && framesNow > openSwipe.startFrames) {
      const ms = Math.max(0, ptNow - openSwipe.startPerfT);
      openSwipe.firstFrameMs = ms;
      openSwipe.inputToDrawMs = ms;
      openSwipe.firstDrawMissingReason = null;
    }
    if (needFirst && framesNow > firstInteractionStartFrames) {
      episodeFirstInteractionMs = Math.max(0, ptNow - firstInteractionStartPerf);
      firstInteractionDrawClosed = true;
      episodeFirstInteractionMissingReason = null;
    }
    if (needTab && framesNow > tabReturnStartFrames) {
      episodeTabReturnMs = Math.max(0, ptNow - tabReturnPendingPerf);
      tabReturnPendingPerf = 0;
    }
  }

  function snapshotSurfaceDiag() {
    const s = tryCall(deps.getSurfaceStats);
    if (!s || typeof s !== 'object') return null;
    return {
      nonFiniteVerts: Math.max(0, Math.round(Number(s.nonFiniteVerts) || 0)),
      zeroAreaTris: Math.max(0, Math.round(Number(s.zeroAreaTris) || 0)),
      maxCuffGap: round3(Math.max(0, Number(s.maxCuffGap) || 0)),
      ...(Number.isFinite(s.handleErrorPx) ? { handleErrorPx: round3(s.handleErrorPx) } : {}),
      ...(Number.isFinite(s.handleSegments) ? { handleSegments: Math.round(s.handleSegments) } : {}),
      glErr: Math.max(0, Math.round(Number(s.glErr) || 0)),
    };
  }

  if (nav?.userAgentData?.getHighEntropyValues) {
    try {
      Promise.resolve(nav.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion', 'fullVersionList']))
        .then((hints) => {
          if (hints && typeof hints === 'object') {
            uaHints = hints;
            cachedDevice = collectDeviceInfo(deps, uaHints);
          }
        })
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
    Object.assign(out, readTopline(raw));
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
    for (const k of ['sig', 'print', 'chart', 'mode', 'surfaceView', 'visiblePanes']) if (view[k]) out[k] = view[k];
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

  // Observations never replay as input. Reserve their own slots so that
  // a full gesture trace cannot silently consume an open contact on seal.
  const maxPointerObservations = 16;
  let pointerObservations = 0, traceDropped = 0;
  let firstPlayMs = null;
  let tcTabs = null;
  function pushTrace(step) {
    if (!step) return;
    if (step.op === 'pointer-motion') {
      if (pointerObservations >= maxPointerObservations) { traceDropped++; return; }
      pointerObservations++;
    } else if (episodeTrace.length - pointerObservations >= MAX_TRACE_STEPS) { traceDropped++; return; }
    if (step.op !== 'dead-click') eventSeq++;
    episodeTrace.push(step);
  }

  // A camera submission can be observed before a frame reaches the
  // sync counter. A contact without a submission stays open on a peek.
  function measuredMovement(openMotions) {
    return !!gestureCapture.cameraResponse() || episodeTrace.some(step => step.op === 'pointer-motion' ||
      ((step.op === 'wheel' || step.op === 'zoom') && step.events > 0) ||
      ((step.op === 'drag' || step.op === 'play') && Number.isFinite(step.actualMs)))
      || openMotions.some(step => Number.isFinite(step.actualMs));
  }

  const readCurrentGhostSerial = () => {
    if (typeof deps.getGhostWindowMax !== 'function') return null;
    const gw0 = tryCall(() => deps.getGhostWindowMax({ serial: Infinity, peek: true }));
    return gw0 && Number.isFinite(gw0.serial) ? gw0.serial : null;
  };
  const getGhostCursor = () => {
    if (typeof deps.getGhostWindowMax !== 'function') return null;
    const gw0 = tryCall(() => deps.getGhostWindowMax({ serial: Infinity, peek: true }));
    if (!gw0 || !Number.isFinite(gw0.serial)) return null;
    return { serial: gw0.serial, generation: Number.isFinite(gw0.generation) ? gw0.generation : null };
  };

  function flushZoomBatch() {
    zoomBatchTimer.cancel();
    if (!zoomBatch) return;
    const b = zoomBatch; zoomBatch = null;
    if (!Number.isFinite(b.from) || !Number.isFinite(b.to) || Math.abs(b.to - b.from) < 1e-3) return;
    const step = formatUiEventStep('zoom-pinch', { from: round2(b.from), to: round2(b.to), dt: Math.max(0, Math.round(b.lastAt - b.t0)), x: b.x, y: b.y }, b.t0, episodeStartMs);
    // The paired inputs themselves cause this zoom, including inertia.
    // Keep the summary but never drive the gesture twice on replay.
    if (b.touchPair) step.touchPair = b.touchPair;
    pushTrace(step);
  }

  function flushViscBatch() {
    viscBatchTimer.cancel();
    if (!viscBatch) return;
    const b = viscBatch; viscBatch = null;
    pushTrace(formatUiEventStep('visc', { from: round3(b.from), to: round3(b.to), dt: Math.max(0, Math.round(b.lastAt - b.t0)) }, b.t0, episodeStartMs));
  }

  function scheduleVisitBreadcrumb() {
    if (idleSleeping || visitDwellMs <= 0 || visitLoggedForView) return;
    if (visitTimer !== null) { clearTimeout(visitTimer); visitTimer = null; }
    visitTimer = setTimeout(() => { visitTimer = null; if (!visitLoggedForView) flush('visit'); }, visitDwellMs);
    if (visitTimer && typeof visitTimer.unref === 'function') visitTimer.unref();
  }

  function hasDrawGap(frames) {
    return frames > 0 && typeof deps.getEpisodeLatency === 'function' &&
      tryCall(() => deps.getEpisodeLatency({ reset: false, countsOnly: true }))?.verySlowFrames > 0;
  }

  // A held or co-presented pair may cost no whole skip. Peeking leaves
  // the window open for late timestamps until flush seals the report.
  function hasPresentationIssue(p) {
    return p?.held > 0 || p?.lost > 0 || p?.gaps > 0;
  }
  function pendingPresentationIssue() {
    return hasPresentationIssue(deps.getPresentation?.(episodeStartPerfMs));
  }

  // Pending alone must not trigger repeated reports. Its one completion
  // can be the last event in a window, even without another scene draw.
  function hasCounterCompletion() {
    return tryCall(deps.getSkipMeter)?.carriedWaitMs != null;
  }

  // A short burst can finish before even ten frames have arrived.
  // Keep partial losses and late starts with their original view
  // even at zero steady skips.
  function hasTimingIssue(st) {
    const reset = Number.isFinite(st?.generation) && lastReportedSyncGen !== null && st.generation !== lastReportedSyncGen;
    return st?.hitches > (reset ? 0 : lastReportedHitches) ||
      st?.onsetSkips > (reset ? 0 : lastReportedOnsetSkips) ||
      st?.webkitBegunLate > (reset ? 0 : lastReportedWebkitBegunLate);
  }

  function maybeResetIdleEpisodeStart(tNow = now(), { allowDropSubThresholdFrames = false } = {}) {
    const cur = readSyncCursor();
    const st = cur || tryCall(deps.getSync);
    const curFrames = st ? (Number(st.frames) || 0) : lastReportedFrames;
    const curSkips = st ? (Number(st.skips) || 0) : lastReportedSkips;
    const deltaF = curFrames >= lastReportedFrames ? (curFrames - lastReportedFrames) : curFrames;
    const deltaSk = curSkips >= lastReportedSkips ? (curSkips - lastReportedSkips) : curSkips;
    const fid = snapshotFidelity();
    const curPops = fid ? (Number(fid.pops) || 0) : lastReportedPops;
    const deltaPo = curPops >= lastReportedPops ? (curPops - lastReportedPops) : curPops;
    const hasRealTrace = episodeTrace.some((step) => !entryTraceSteps.has(step));
    const hasRealPendingData = deltaSk > 0 || deltaPo > 0 || hasTimingIssue(st) || recentActions.length > 0 || hasRealTrace
      || episodeSwipes.length > 0 || openSwipe !== null || episodeTierEvents.length > 0
      || hasPendingVisualEvidence(fid, deltaF) || hasUiEventInEpisode || episodeJsErrors > 0 || episodeLongTasks > 0;
    const canDropStrayFrames = allowDropSubThresholdFrames && deltaF > 0 && deltaF < 10;
    if (!hasRealPendingData && (deltaF === 0 || canDropStrayFrames) && !hasDrawGap(deltaF) && !pendingPresentationIssue() && !hasCounterCompletion()) {
      if (canDropStrayFrames) {
        lastReportedFrames = curFrames;
        if (cur && Number.isFinite(cur.serial)) lastReportedSyncSerial = cur.serial;
        if (cur && Number.isFinite(cur.generation)) lastReportedSyncGen = cur.generation;
        if (typeof deps.getEpisodeLatency === 'function') tryCall(() => deps.getEpisodeLatency({ reset: true, endView: true }));
        deps.resetPresentation?.();
      }
      episodeStartMs = tNow;
      episodeStartPerfMs = perfNow();
      loadContext.reset(episodeStartPerfMs);
      // Quiet frames before this new start cannot supply the next image.
      resetPaneWindow();
      deps.resetImageWindow?.();
      deps.resetSkipMeterWindow?.();
      deps.panDrift?.reset();
      deps.releaseTurn?.reset();
      deps.ringWrap?.reset();
      deps.riemannPole?.reset();
      deps.unfoldSeams?.reset();
      deps.jetMotion?.reset();
      longTaskTotalMs = 0;
      for (const step of episodeTrace) if (step && entryTraceSteps.has(step)) step.t = 0;
    }
  }

  const noteActivity = (t = now()) => {
    if (idleSleeping) return;
    if (t - episodeStartMs > 60_000) maybeResetIdleEpisodeStart(t);
    if (t > lastActivityAt) lastActivityAt = t;
    if (transport.getOutboxCount() > 0) transport.retryNow({ resetBackoff: false });
  };

  function activeActionsList(tNow, view) {
    const cutoff = tNow - ACTION_WINDOW_MS;
    while (recentActions.length && recentActions[0].at < cutoff) recentActions.shift();
    const seen = new Set(), out = [];
    for (let i = recentActions.length - 1; i >= 0; i--) if (!seen.has(recentActions[i].tag)) { seen.add(recentActions[i].tag); out.push(recentActions[i].tag); }
    for (let i = episodeTrace.length - 1; i >= 0; i--) {
      const st = episodeTrace[i];
      const op = st?.op === 'pointer-motion' ? st.kind : st?.op;
      if (op && op !== 'play-motion' && !entryTraceSteps.has(st) && !seen.has(op)) { seen.add(op); out.push(op); }
    }
    if (view?.playing && !seen.has('play')) out.push('play');
    return out;
  }

  function sliceNewRing(list, cursorObj, maxItems = Infinity) {
    if (!Array.isArray(list) || list.length === 0) return [];
    const key = cursorObj.key;
    let sliced;
    if (list[0] && typeof list[0].id === 'number' && list[0].id > 0) {
      const out = [];
      let maxId = cursorObj.idSerial || 0;
      for (const item of list) if (item && typeof item.id === 'number' && item.id > (cursorObj.idSerial || 0)) { out.push(item); if (item.id > maxId) maxId = item.id; }
      cursorObj.idSerial = maxId; cursorObj.idx = list.length;
      if (list[list.length - 1] && typeof list[list.length - 1][key] === 'number') cursorObj.serial = list[list.length - 1][key];
      sliced = out;
    } else if (list[0] && typeof list[0][key] === 'number') {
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

  const syncRingCursor = (c, list) => {
    const arr = Array.isArray(list) ? list : [];
    c.idx = arr.length;
    c.serial = arr.length && typeof arr[arr.length - 1][c.key] === 'number' ? arr[arr.length - 1][c.key] : -1;
    c.idSerial = arr.length && typeof arr[arr.length - 1].id === 'number' && arr[arr.length - 1].id > 0 ? arr[arr.length - 1].id : 0;
  };
  const resetRingCursor = (c) => { c.idx = 0; c.serial = -1; c.idSerial = 0; };
  // The tracker evicts the oldest entry after 24 anomalies. A full ring
  // can change while its length stays constant, even with zero new draws.
  function foldEvidence(fid, view, panes) {
    if (!fid?.uhpFold || view?.chart !== 'uhp' || !['jets', 'fluid'].includes(view.print) ||
        (panes !== 'pattern' && panes !== 'both')) return null;
    return readUhpFold(fid.uhpFold);
  }

  function releaseEvidence(frames, panes = measuredPanes ?? startPanes) {
    if (!(frames > 0) || (panes !== 'pattern' && panes !== 'both')) return null;
    return readReleaseTurn(deps.releaseTurn?.snapshot());
  }

  function wrapEvidence(frames, view, panes = measuredPanes ?? startPanes) {
    if (!(frames > 0) || (panes !== 'pattern' && panes !== 'both')) return null;
    return ringWrapForView(view, deps.ringWrap?.snapshot());
  }

  function poleEvidence(view, frames, visiblePanes = measuredPanes ?? startPanes) {
    if (view?.chart !== 'riemann') return null;
    return recordedRiemannPole({ chart: view.chart, print: view.print, frames, visiblePanes, riemannPole: deps.riemannPole?.snapshot() });
  }

  function seamEvidence(view) {
    return view?.mode === 'unfold' ? readUnfoldSeams(deps.unfoldSeams?.snapshot()) : null;
  }

  function hasPendingVisualEvidence(fid, frames, reset = false, view = boundView ?? currentView,
      turn = releaseEvidence(frames), wrap = wrapEvidence(frames, view), seams = seamEvidence(view),
      pole = poleEvidence(view, frames)) {
    // A settled tile can be just a single draw. Keep negative trials too.
    if (seams || pole) return true;
    if (turn?.flagged) return true;
    // Retain the configuration of a short incompatible view even if it
    // ended before enough frames arrived to measure a visible jump.
    if (wrap && (ringWrapJump(wrap) || ringWrapConflict(wrap))) return true;
    // A short visit can show the missing tiles without a skip or pop.
    const fold = frames > 0 && foldEvidence(fid, view, measuredPanes ?? startPanes);
    if (fold && (fold.left || fold.right || fold.unknown)) return true;
    // The delayed mesh check can arrive after the last draw and input.
    if (fid?.cutBands?.checked > 0 || fid?.surfaceAliasRisks > 0) return true;
    if (episodeExtraAnomalies.length) return true;
    // Preserve the raw probe even when the detector has not yet seen
    // enough consecutive blanks to classify a blank screen.
    if (fid?.blankFrames > (reset ? 0 : lastReportedBlankFrames)) return true;
    if (fid?.anomalyCount > (reset ? 0 : lastReportedAnomalies)) return true;
    if (fid?.droppedComparisons > 0) return true;
    const list = fid?.anomalies;
    if (!Array.isArray(list) || !list.length) return false;
    const last = list[list.length - 1];
    return reset || list.length > anomCursor.idx || last?.seq > anomCursor.serial || last?.id > anomCursor.idSerial;
  }

  const snapshotFidelity = () => tryCall(deps.getFidelity);
  const snapshotGovernor = () => tryCall(deps.getGovernor);
  const snapshotPacer = () => tryCall(deps.getPacer);
  const snapshotFluidStats = () => tryCall(deps.getFluidStats);
  const readFluidMotion = () => tryCall(deps.getFluidMotion ?? deps.getFluidStats);
  const snapshotGpuMetrics = () => tryCall(deps.getGpuMetrics);
  const snapshotFramePhase = () => tryCall(deps.getFramePhase);

  function sampleGpuMetrics(gm = snapshotGpuMetrics()) {
    return gpu.sample(gm, viewSwitchedSinceInit);
  }

  function sampleSwipeRuntime(sw, ptNow = perfNow()) {
    if (!sw) return;
    const fl = sw.surrogate ? null : readFluidMotion();
    if (sw.firstFrameMs === null && !sw.cancelled && !sw.backgrounded && totalDrawSerial === 0) {
      const framesNow = currentSyncFrames();
      if (framesNow > sw.startFrames) {
        const ms = Math.max(0, ptNow - sw.startPerfT);
        sw.firstFrameMs = ms;
        sw.inputToDrawMs = ms;
        sw.firstDrawMissingReason = null;
      }
    }
    if (typeof deps.getGhostWindowMax !== 'function') {
      const fid = snapshotFidelity();
      const gScore = Number(fid?.ghost?.score) || 0, gMaxNow = Number(fid?.ghost?.maxScore) || Number(fid?.ghostMax) || 0;
      const gFrDelta = Math.max(0, Math.round((Number(fid?.ghost?.ghostFrames) || 0) - (sw.startGhostFrames || 0)));
      if (gScore > sw.ghostMax) sw.ghostMax = gScore;
      if (gMaxNow > sw.startGhostMax && gMaxNow > sw.ghostMax) sw.ghostMax = gMaxNow;
      if (gFrDelta > sw.ghostFrames) sw.ghostFrames = gFrDelta;
    }
    if (fl && (fl.swipeSurrogateActive || (Number(fl.swipeSurrogateFrames) || 0) > (sw.startSurrogateFrames || 0))) sw.surrogate = true;
  }

  function finalizeOpenSwipe(closeT = now(), stOverride = null) {
    if (!openSwipe) return;
    const sw = openSwipe; openSwipe = null;
    const cur = stOverride || readSyncCursor();
    let st = stOverride || (cur ? null : tryCall(deps.getSync));
    const fid = snapshotFidelity();
    sampleSwipeRuntime(sw, perfNow());
    if (sw.startGhostCursor !== null && sw.startGhostCursor !== undefined && typeof deps.getGhostWindowMax === 'function') {
      const gwArg = (typeof sw.startGhostCursor === 'object')
        ? { ...sw.startGhostCursor, peek: true }
        : { serial: sw.startGhostCursor, peek: true };
      const gw = tryCall(() => deps.getGhostWindowMax(gwArg));
      if (gw && gw.samples > 0) {
        const gwMax = Number(gw.maxScore) || 0, gwFrames = Math.max(0, Math.round(Number(gw.ghostFrames) || 0));
        if (gwMax > sw.ghostMax) sw.ghostMax = gwMax;
        if (gwFrames > sw.ghostFrames) sw.ghostFrames = gwFrames;
      }
    }
    const framesNow = cur ? (Number(cur.frames) || 0) : (st ? (Number(st.frames) || 0) : sw.startFrames);
    const skipsNow = cur ? (Number(cur.skips) || 0) : (st ? (Number(st.skips) || 0) : sw.startSkips);
    const syncReset = cur && sw.startSyncGen !== null && Number.isFinite(cur.generation) && cur.generation !== sw.startSyncGen;
    const frames = syncReset ? Math.max(0, framesNow) : Math.max(0, framesNow - sw.startFrames);
    const skips = syncReset ? Math.max(0, skipsNow) : Math.max(0, skipsNow - sw.startSkips);
    const pops = Math.max(0, (fid ? (Number(fid.pops) || 0) : sw.startPops) - sw.startPops);
    const tierChanges = Math.max(0, resolution.count - sw.startTierEventsIdx);
    if (!st && skips > 0) st = tryCall(deps.getSync);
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
    const firstDrawMs = sw.inputToDrawMs !== null && sw.inputToDrawMs !== undefined ? sw.inputToDrawMs : sw.firstFrameMs;
    let missingReason = sw.firstDrawMissingReason || null;
    if (firstDrawMs === null && !missingReason) {
      missingReason = sw.cancelled ? 'pointer-cancelled' : (sw.backgrounded ? 'backgrounded-before-draw' : 'no-draw-before-flush');
    }
    const coastMs = Math.min(3000, Math.max(0, Math.round(closeT - sw.upT)));
    if (episodeSwipes.length < MAX_SWIPES_PER_EPISODE) {
      episodeSwipes.push(formatSwipeEntry(sw, {
        frames, skips, pops, tierChanges, coastMs,
        firstFrameMs: firstDrawMs,
        inputToDrawMs: firstDrawMs,
        inputToHandoffMs: sw.inputToHandoffMs ?? null,
        inputToShownMs: sw.inputToShownMs ?? null,
        firstDrawMissingReason: firstDrawMs === null ? missingReason : null,
        cancelled: !!sw.cancelled,
        handedMaxMs,
        surrogate: !!sw.surrogate,
      }));
    }
  }

  function readGhostWindow(peek = false) {
    if (typeof deps.getGhostWindowMax !== 'function') return null;
    const arg = lastReportedGhostGen !== null
      ? { serial: lastReportedGhostSerial, generation: lastReportedGhostGen, ...(peek ? { peek: true } : {}) }
      : (peek ? { serial: lastReportedGhostSerial, peek: true } : lastReportedGhostSerial);
    return tryCall(() => deps.getGhostWindowMax(arg));
  }

  function readGhostFallbackWindow(fid) {
    if (!fid?.ghost) return null;
    const fGen = Number.isFinite(fid.ghostGeneration) ? fid.ghostGeneration : (Number.isFinite(fid.ghost.generation) ? fid.ghost.generation : null);
    const fFrames = Math.max(0, Math.round(Number(fid.ghost.ghostFrames) || 0));
    const genReset = fGen !== null && lastReportedGhostFidGen !== null && fGen !== lastReportedGhostFidGen;
    const baseFrames = (genReset || fFrames < lastReportedGhostFidFrames) ? 0 : lastReportedGhostFidFrames;
    const deltaFrames = Math.max(0, fFrames - baseFrames);
    if (deltaFrames === 0) return { serial: lastReportedGhostSerial, samples: 0, ghostFrames: 0, maxScore: null, grade: 'none' };
    const fScore = Number(fid.ghost.score) || 0;
    const fMax = Number(fid.ghost.maxScore) || Number(fid.ghostMax) || 0;
    const score = Math.max(fScore, fMax);
    return {
      serial: Number.isFinite(fid.ghost.serial) ? fid.ghost.serial : lastReportedGhostSerial,
      generation: fGen,
      samples: deltaFrames,
      ghostFrames: deltaFrames,
      maxScore: score,
      grade: fid.ghost.grade || (score >= 0.70 ? 'severe' : score >= 0.40 ? 'moderate' : score >= 0.15 ? 'mild' : 'none'),
      stepPx: Number(fid.ghost.stepPx) || 0,
      copies: Number(fid.ghost.copies) || 1,
      mprtBlurPx: Number(fid.ghost.mprtBlurPx) || 0,
      scrollVelPx: Number(fid.ghost.scrollVelPx) || 0,
      shutterCoveredPct: Number.isFinite(fid.ghost.shutterCoveredPct) ? Math.round(fid.ghost.shutterCoveredPct) : 100,
    };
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
  }

  // Input events, applied camera steps and ticks only need two scalars.
  // Keep the full snapshot for gesture boundaries and episode reports.
  function sampleGrade() {
    if (deps.readFidelityGrade) {
      try { deps.readFidelityGrade(noteGrade); return; } catch { /* fall back to the snapshot */ }
    }
    updateEpisodeFidelityExtremes(snapshotFidelity());
  }

  function syncCursors(st, fid = null) {
    if (st) {
      if (Number.isFinite(st.generation)) lastReportedSyncGen = st.generation;
      lastReportedSkips = Number(st.skips) || 0;
      lastReportedFrames = Number(st.frames) || 0;
      lastReportedLostRefreshes = Number(st.lostRefreshes) || 0;
      lastReportedOnsetSkips = Number(st.onsetSkips) || 0;
      lastReportedHitches = Number(st.hitches) || 0;
      lastReportedWebkitBegunLate = Number(st.webkitBegunLate) || 0;
      lastReportedCounts = formatSkipAccount(st).counts;
      lastReportedCauseCounts = st.causeCounts && typeof st.causeCounts === 'object' ? { ...st.causeCounts } : {};
      if (Number.isFinite(st.eventSeq)) lastReportedSyncEventSeq = st.eventSeq;
      syncRingCursor(eventCursor, st.events); syncRingCursor(slowCursor, st.slowFrames);
    }
    if (fid) {
      if (Number.isFinite(fid.generation)) lastReportedFidGen = fid.generation;
      lastReportedPops = Number(fid.pops) || 0; lastReportedReadbacks = Number(fid.readbacks) || 0;
      lastReportedBlankFrames = Number(fid.blankFrames) || 0;
      lastReportedAnomalies = Number(fid.anomalyCount) || 0;
      lastReportedBlankProbes = Number.isFinite(fid.blankProbes) ? fid.blankProbes : 0;
      syncRingCursor(popCursor, fid.events); syncRingCursor(nearCursor, fid.nearMisses); syncRingCursor(anomCursor, fid.anomalies);
      lastReportedGhostFidFrames = Math.max(0, Math.round(Number(fid.ghost?.ghostFrames) || 0));
      if (Number.isFinite(fid.ghostGeneration)) lastReportedGhostFidGen = fid.ghostGeneration;
    }
    epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    const gw = typeof deps.getGhostWindowMax === 'function' ? tryCall(() => deps.getGhostWindowMax(Infinity)) : null;
    if (gw && Number.isFinite(gw.serial)) {
      lastReportedGhostSerial = gw.serial;
      if (Number.isFinite(gw.generation)) lastReportedGhostGen = gw.generation;
    }
    const wm = typeof deps.getSyncWindowMax === 'function' ? tryCall(() => deps.getSyncWindowMax(Infinity)) : null;
    if (wm && Number.isFinite(wm.serial)) {
      lastReportedSyncSerial = wm.serial;
      if (Number.isFinite(wm.generation)) lastReportedSyncGen = wm.generation;
      if (Number.isFinite(wm.eventSeq)) lastReportedSyncEventSeq = wm.eventSeq;
    }
  }

  function resetEpisodeWindow(nextHash = '', keepPending = false) {
    resetPaneWindow();
    gestureCapture.splitPointers();
    pointerObservations = traceDropped = 0;
    firstPlayMs = null;
    tcTabs = null;
    deps.resetFidelityWindow?.();
    deps.resetSkipMeterWindow?.({ keepPending });
    deps.resetPresentation?.();
    episodeStartMs = now(); episodeStartPerfMs = perfNow(); episodeStartHash = nextHash || safeGetAddressHash();
    loadContext.reset(episodeStartPerfMs);
    deps.panDrift?.reset();
    deps.releaseTurn?.reset();
    deps.ringWrap?.reset();
    deps.riemannPole?.reset();
    deps.unfoldSeams?.reset();
    deps.jetMotion?.reset();
    longTaskTotalMs = 0;
    resolution = resolutionWindow();
    episodeTrace.length = episodeSwipes.length = recentActions.length = episodeTierEvents.length = episodeJsErrorMsgs.length = episodeExtraAnomalies.length = epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    openSwipe = null;
    const vNow = snapshotView();
    episodeTierMin = episodeTierMax = Number.isFinite(vNow.tier) ? vNow.tier : null;
    episodeWorstGrade = 'sharp'; episodeWorstPpt = null;
    episodeViewSwitchMs = episodeLongTasks = episodeMaxLongTaskMs = episodeJsErrors = episodeNoopClicks = 0;
    episodeFirstInteractionMs = episodeFirstInteractionToHandoffMs = episodeFirstInteractionToShownMs = episodeFirstInteractionMissingReason = episodeTabReturnMs = null;
    if (firstInteractionStartPerf > 0) {
      firstInteractionStartPerf = 0;
      firstInteractionTargetPane = '';
      firstInteractionInputSeq = 0;
      firstInteractionDrawClosed = false;
      firstInteractionCancelled = false;
      firstInteractionBackgrounded = false;
    }
    hasUiEventInEpisode = hasPlayControl = false;
    episodeZoomStart = episodeZoomMin = episodeZoomMax = episodeZoomEnd = readCurrentZoom(vNow.zoom);
    paintStartStrokes = Number(tryCall(deps.getPaintState)?.strokes) || 0;
    gpu.reset();
    skipContextMap.clear();
  }

  function clearTimers() {
    if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
    idleTimer.cancel();
    if (visitTimer !== null) { clearTimeout(visitTimer); visitTimer = null; }
  }

  function armPeriodic() {
    if (idleSleeping || periodicTimer !== null || maxEpisodeMs <= 0 || deps.attachLifecycle === false) return;
    periodicTimer = setTimeout(() => {
      periodicTimer = null;
      if (idleSleeping) return;
      const cur = readSyncCursor();
      const st = cur || (typeof deps.getSync === 'function' ? deps.getSync() : null);
      if (!st) return;
      const fid = snapshotFidelity(), frames = Number(st.frames) || 0, skips = Number(st.skips) || 0, popsNow = Number(fid?.pops) || 0;
      const syncGenReset = Number.isFinite(st.generation) && lastReportedSyncGen !== null && st.generation !== lastReportedSyncGen;
      const fidGenReset = Number.isFinite(fid?.generation) && lastReportedFidGen !== null && fid.generation !== lastReportedFidGen;
      const deltaFrames = (syncGenReset || frames < lastReportedFrames) ? frames : frames - lastReportedFrames;
      const deltaSkips = (syncGenReset || skips < lastReportedSkips) ? skips : skips - lastReportedSkips;
      const deltaPops = (fidGenReset || popsNow < lastReportedPops) ? popsNow : popsNow - lastReportedPops;
      const hasEvidence = hasPendingVisualEvidence(fid, deltaFrames, fidGenReset);
      let hasGhosting = false;
      if (typeof deps.getGhostWindowMax === 'function') {
        const gwPeek = readGhostWindow(true);
        if (gwPeek && gwPeek.samples > 0 && (Number(gwPeek.maxScore) || 0) >= 0.40) hasGhosting = true;
      } else {
        const gFb = readGhostFallbackWindow(fid);
        if (gFb && gFb.samples > 0 && (Number(gFb.maxScore) || 0) >= 0.40) hasGhosting = true;
      }
      if (deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasEvidence || episodeSwipes.length > 0 || hasGhosting || hasTimingIssue(st) || hasDrawGap(deltaFrames) || pendingPresentationIssue() || hasCounterCompletion()) {
        consecutiveSmoothPeriodic = 0; flush('periodic');
      } else if (deltaFrames >= 60) {
        const uiSnap = snapshotUiState();
        const isAttendedNow = (uiSnap?.focused !== false) || (now() - lastActivityAt < 60_000);
        const backoffInterval = isAttendedNow ? Math.min(60000, smoothPeriodicMs) : Math.max(smoothPeriodicMs * 3, 180000);
        const smoothInterval = consecutiveSmoothPeriodic < maxConsecutiveSmoothPeriodic ? smoothPeriodicMs : backoffInterval;
        if (now() - episodeStartMs >= smoothInterval * 0.85) { consecutiveSmoothPeriodic += 1; flush('periodic'); }
      }
      if (snapshotView().playing || deltaFrames > 0) armPeriodic();
    }, maxEpisodeMs);
    if (periodicTimer && typeof periodicTimer.unref === 'function') periodicTimer.unref();
  }

  function resolveEpisodeCauses(wm, st, batchCauses, deltaSkips) {
    if (deltaSkips <= 0) return {};
    if (wm && wm.causeCounts && typeof wm.causeCounts === 'object' && Number(wm.skips) === deltaSkips) {
      const out = {};
      let sum = 0;
      for (const [k, v] of Object.entries(wm.causeCounts)) {
        const n = Math.max(0, Math.round(Number(v) || 0));
        if (n > 0) { out[k] = n; sum += n; }
      }
      if (sum > deltaSkips) return { unknown: deltaSkips };
      if (sum < deltaSkips) out.unknown = (out.unknown || 0) + (deltaSkips - sum);
      return out;
    }
    if (st.causeCounts && typeof st.causeCounts === 'object') {
      const out = {};
      let sum = 0;
      const keys = new Set([...PRIMARY_CAUSES, ...Object.keys(st.causeCounts)]);
      for (const k of keys) {
        const curV = Math.max(0, Math.round(Number(st.causeCounts[k]) || 0));
        const prevV = Math.max(0, Math.round(Number(lastReportedCauseCounts[k]) || 0));
        const d = curV >= prevV ? (curV - prevV) : 0;
        if (d > 0) { out[k] = d; sum += d; }
      }
      if (sum === deltaSkips) return out;
      if (sum < deltaSkips) {
        out.unknown = (out.unknown || 0) + (deltaSkips - sum);
        return out;
      }
      // If a reclassification bumped a new bucket while decrementing an older episode's bucket,
      // reconcile excess against batchCauses or trim proportionally so total equals deltaSkips.
      let excess = sum - deltaSkips;
      for (const k of Object.keys(out)) {
        if (excess <= 0) break;
        const batchV = Math.max(0, Math.round(Number(batchCauses[k]) || 0));
        const trim = Math.min(excess, Math.max(0, out[k] - batchV));
        if (trim > 0) { out[k] -= trim; excess -= trim; if (out[k] === 0) delete out[k]; }
      }
      if (excess === 0) return out;
    }
    const out = {};
    let sum = 0;
    for (const [k, v] of Object.entries(batchCauses || {})) {
      const n = Math.max(0, Math.round(Number(v) || 0));
      if (n > 0) { out[k] = n; sum += n; }
    }
    if (sum > deltaSkips) return { unknown: deltaSkips };
    if (sum < deltaSkips) out.unknown = (out.unknown || 0) + (deltaSkips - sum);
    return out;
  }

  function flush(reason = 'auto', viewOverride = null) {
    if (idleSleeping) return null;
    clearTimers();
    if (reason === 'hidden' || reason === 'pagehide') gestureCapture.resetCameraStart();
    if (taskObserver?.takeRecords) recordLongTasks(taskObserver.takeRecords());
    const st = typeof deps.getSync === 'function' ? deps.getSync() : null;
    gestureCapture.flushWheelBatch(st);
    gestureCapture.flushSlideBatch();
    flushZoomBatch();
    flushViscBatch();
    finalizeOpenSwipe(now(), st);
    syncTrackedUiChanges({ fromFlush: true, view: viewOverride || currentView });
    if (!st) return null;

    const hasExplicitFrames = st.frames !== undefined && st.frames !== null && Number.isFinite(Number(st.frames));
    const totalSkips = Number(st.skips) || 0, totalFrames = hasExplicitFrames ? Number(st.frames) : 0;
    const syncGenNow = Number.isFinite(st.generation) ? st.generation : null;
    const syncReset = (syncGenNow !== null && lastReportedSyncGen !== null && syncGenNow !== lastReportedSyncGen)
      || totalFrames < lastReportedFrames;
    const skipReset = syncReset || totalSkips < lastReportedSkips;
    if (syncReset) {
      lastReportedSkips = lastReportedFrames = lastReportedLostRefreshes = lastReportedSlowFrames = 0;
      lastReportedOnsetSkips = lastReportedHitches = lastReportedWebkitBegunLate = 0;
      lastReportedCauseCounts = {}; lastReportedCounts = null;
      lastReportedSyncSerial = -1; lastReportedSyncEventSeq = 0;
      resetRingCursor(eventCursor); resetRingCursor(slowCursor);
      epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    } else if (totalSkips < lastReportedSkips) {
      // (the account began again for a screen of 48 or 50 Hz; its frames go on)
      lastReportedSkips = lastReportedLostRefreshes = 0;
      lastReportedCauseCounts = {}; lastReportedCounts = null;
      lastReportedSyncEventSeq = 0;
      resetRingCursor(eventCursor);
      epPendingSkipEvents.length = 0;
    }
    const syncFromFrames = lastReportedFrames, syncFromSkips = lastReportedSkips;
    const syncFromSerial = lastReportedSyncSerial, syncFromEventSeq = lastReportedSyncEventSeq;
    const fid = snapshotFidelity();
    updateEpisodeFidelityExtremes(fid);
    const totalPops = Number(fid?.pops) || 0;
    const totalReadbacks = Number(fid?.readbacks) || 0;
    const totalBlankFrames = Number(fid?.blankFrames) || 0;
    const totalAnomalies = Number(fid?.anomalyCount) || 0;
    const hasBlankProbes = Boolean(fid && Number.isFinite(fid.blankProbes));
    const totalBlankProbes = hasBlankProbes ? Math.max(0, Math.round(fid.blankProbes)) : 0;
    const fidGenNow = Number.isFinite(fid?.generation) ? fid.generation : null;
    const fidGenReset = Boolean(fid && fidGenNow !== null && lastReportedFidGen !== null && fidGenNow !== lastReportedFidGen);
    if (fidGenReset) {
      lastReportedPops = lastReportedReadbacks = lastReportedBlankFrames = lastReportedBlankProbes = 0;
      lastReportedAnomalies = 0;
      resetRingCursor(popCursor); resetRingCursor(nearCursor); resetRingCursor(anomCursor);
    } else if (fid) {
      if (totalPops < lastReportedPops) { lastReportedPops = 0; resetRingCursor(popCursor); resetRingCursor(nearCursor); }
      if (totalReadbacks < lastReportedReadbacks) lastReportedReadbacks = 0;
      if (totalBlankFrames < lastReportedBlankFrames) lastReportedBlankFrames = 0;
      if (totalAnomalies < lastReportedAnomalies) lastReportedAnomalies = 0;
      if (hasBlankProbes && totalBlankProbes < lastReportedBlankProbes) lastReportedBlankProbes = 0;
    }
    const fidFromPops = lastReportedPops, fidFromBlanks = lastReportedBlankFrames, fidFromBlankProbes = lastReportedBlankProbes;

    const hasGhostWindowFn = typeof deps.getGhostWindowMax === 'function';
    const ghostFromSerial = lastReportedGhostSerial;
    const gw = hasGhostWindowFn ? readGhostWindow(false) : readGhostFallbackWindow(fid);
    const ghostSamplesNow = gw ? Math.max(0, Math.round(Number(gw.samples) || 0)) : 0;
    const hasGhosting = Boolean(gw && ghostSamplesNow > 0 && (Number(gw.maxScore) || 0) >= 0.40);

    const deltaSkips = Math.max(0, totalSkips - lastReportedSkips), deltaFrames = Math.max(0, totalFrames - lastReportedFrames), deltaPops = Math.max(0, totalPops - lastReportedPops);
    const tNow = now(), liveView = snapshotView(), view = viewOverride || liveView;
    currentView = liveView;
    noteZoomSample(readCurrentZoom(view.zoom));
    const actions = activeActionsList(tNow, view);
    // Snapshot without consuming. A short or empty flush may still
    // decline to seal the episode, leaving this contact replayable.
    const openMotions = gestureCapture.openPointerMotions();
    for (const step of openMotions) if (!actions.includes(step.kind)) actions.push(step.kind);
    const hasActionsOrTrace = actions.length > 0 || episodeTrace.length > 0 || episodeSwipes.length > 0 || episodeTierEvents.length > 0 || deltaPops > 0;
    // The live UI can already show the next view when leaving a tab.
    const visiblePanes = measuredPanes ?? (viewOverride ? startPanes : readPanes());
    const turn = releaseEvidence(deltaFrames, visiblePanes);
    const wrap = wrapEvidence(deltaFrames, view, visiblePanes);
    const seams = seamEvidence(view);
    const pole = poleEvidence(view, deltaFrames, visiblePanes);
    const hasEvidence = hasPendingVisualEvidence(fid, deltaFrames, false, view, turn, wrap, seams, pole);
    const presentation = deps.getPresentation?.(episodeStartPerfMs);
    const skipMeter = tryCall(deps.getSkipMeter);
    const keepCounterWait = !viewOverride && !skipReset && !paused && !isHidden() &&
      (!boundView || !differentView(boundView, liveView)) &&
      ['auto', 'manual', 'periodic', 'burst', 'idle', 'visit', 'marker'].includes(reason);
    const hasAnyIssueOrSwipeBase = deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasEvidence
      || episodeSwipes.length > 0 || hasGhosting || hasTimingIssue(st) || measuredMovement(openMotions)
      || hasPresentationIssue(presentation) || skipMeter?.carriedWaitMs != null;
    const allowStaticVisit = reason === 'visit' || hasUiEventInEpisode || episodeJsErrors > 0 || ((reason === 'hidden' || reason === 'pagehide') && !visitLoggedForView && Math.max(0, tNow - episodeStartMs) >= 1200);
    let hasShortSlowSignal = episodeViewSwitchMs >= 150 || episodeLongTasks > 0;
    const needsShortSlowPeek = !hasAnyIssueOrSwipeBase && !hasShortSlowSignal && reason !== 'marker' && !allowStaticVisit && (deltaFrames === 0 || (deltaFrames < 10 && !hasActionsOrTrace));
    if (needsShortSlowPeek) {
      const epLatPeek = typeof deps.getEpisodeLatency === 'function' ? tryCall(() => deps.getEpisodeLatency({ reset: false })) : null;
      const syncWmPeekArg = lastReportedSyncGen !== null
        ? { generation: lastReportedSyncGen, serial: lastReportedSyncSerial, eventSeq: lastReportedSyncEventSeq, peek: true }
        : { serial: lastReportedSyncSerial, peek: true };
      const wmPeek = typeof deps.getSyncWindowMax === 'function' ? tryCall(() => deps.getSyncWindowMax(syncWmPeekArg)) : null;
      hasShortSlowSignal = Boolean(
        (epLatPeek && ((deltaFrames > 0 && epLatPeek.verySlowFrames > 0) ||
          (Number(epLatPeek.maxStallMs) || 0) >= 250 || (Number(epLatPeek.worstMs) || 0) >= 80))
        || (wmPeek && ((Number(wmPeek.workMaxMs) || 0) >= 60 || (Number(wmPeek.freezeMaxMs) || 0) >= 250 || (Number(wmPeek.onsetSkips) || 0) > 0 || (Number(wmPeek.webkitBegunLate) || 0) > 0)),
      );
    }
    const hasAnyIssueOrSwipe = hasAnyIssueOrSwipeBase || hasShortSlowSignal;

    if (!hasAnyIssueOrSwipe && reason !== 'marker' && !allowStaticVisit && (deltaFrames === 0 || (deltaFrames < 10 && !hasActionsOrTrace))) {
      if (!keepCounterWait) deps.resetSkipMeterWindow?.();
      if (reason === 'hidden' || reason === 'pagehide' || reason === 'idle-sleep') transport.flushSendQueue({ preferBeacon: reason === 'hidden' || reason === 'pagehide' });
      return null;
    }

    const viewSwitched = !!(viewOverride && differentView(viewOverride, liveView));
    const zeroFramesEarly = hasExplicitFrames && deltaFrames === 0;
    const gmFlush = viewSwitched ? null : sampleGpuMetrics();
    const fpFlush = viewSwitched ? null : snapshotFramePhase();
    const gpuMetricsSummary = gpu.summary({ zeroFrames: zeroFramesEarly });
    const gpuCursorRange = gpu.range();

    const tailEvents = sliceNewRing(st.events, eventCursor), tailSlow = sliceNewRing(st.slowFrames, slowCursor), by = st.by || '';
    const newEvents = epPendingSkipEvents.length ? [...epPendingSkipEvents, ...tailEvents] : tailEvents;
    const newSlowFrames = epPendingSlowFrames.length ? [...epPendingSlowFrames, ...tailSlow] : tailSlow;
    epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    const { slowNotes, addSlowNote } = createSlowNotesCollector(), account = formatSkipAccount(st, lastReportedCounts, hasExplicitFrames ? deltaFrames : null);
    if (presentation && account.fields.stood) account.fields.stood.presentation = presentation;
    lastReportedCounts = account.counts;
    const {
      causes: batchCauses, skipBreakdown, maxHandoverMs: rawMaxHandoverMs,
      maxShownLateMs, maxSlowFrameMs, lostRefreshes: batchLostRefreshes, skipEvents,
      schedLagCount, schedLagMaxMs,
    } = formatSkipEventsBatch(
      newEvents, newSlowFrames, by, episodeStartMs, episodeStartPerfMs, addSlowNote,
      { skipContextMap, fallbackGpu: gmFlush },
    );

    const syncWmArg = lastReportedSyncGen !== null
      ? { generation: lastReportedSyncGen, serial: lastReportedSyncSerial, eventSeq: lastReportedSyncEventSeq }
      : lastReportedSyncSerial;
    const wm = typeof deps.getSyncWindowMax === 'function' ? tryCall(() => deps.getSyncWindowMax(syncWmArg)) : null;
    const hasWindowMax = Boolean(wm && Number.isFinite(wm.serial));
    const hasExplicitWindowFlags = Boolean(hasWindowMax && typeof wm.hasHandover === 'boolean' && typeof wm.hasWork === 'boolean');
    const handoverUsualMs = typeof st.handoverMs === 'object' && st.handoverMs !== null ? round2(st.handoverMs.usual ?? 0) : 0;
    const frameWorkUsualMs = round2(st.usualMs ?? 0);

    let handoverMaxOut = null;
    let frameWorkMaxOut = null;
    if (hasExplicitWindowFlags) {
      if (wm.hasHandover || rawMaxHandoverMs > 0) {
        handoverMaxOut = round2(Math.max(rawMaxHandoverMs, Number.isFinite(wm.handoverMaxMs) ? wm.handoverMaxMs : 0));
      }
      if (wm.hasWork || maxSlowFrameMs > 0) {
        frameWorkMaxOut = round2(Math.max(Number.isFinite(wm.workMaxMs) ? wm.workMaxMs : 0, maxSlowFrameMs));
      }
    } else if (hasWindowMax) {
      let mh = rawMaxHandoverMs;
      if (Number.isFinite(wm.handoverMaxMs) && wm.handoverMaxMs > mh) mh = wm.handoverMaxMs;
      if (mh === 0 && deltaFrames > 0 && handoverUsualMs > 0) mh = handoverUsualMs;
      handoverMaxOut = (deltaFrames > 0 || mh > 0) ? round2(mh) : null;
      const wmWork = Number.isFinite(wm.workMaxMs) ? wm.workMaxMs : 0;
      frameWorkMaxOut = (deltaFrames > 0 || wmWork > 0 || maxSlowFrameMs > 0)
        ? round2(Math.max(wmWork, maxSlowFrameMs, deltaFrames > 0 ? (st.usualMs ?? 0) : 0))
        : null;
    } else {
      let mh = rawMaxHandoverMs;
      if (deltaFrames > 0) {
        const stHandoverWorst = typeof st.handoverMs === 'object' && st.handoverMs !== null ? Number(st.handoverMs.worst ?? st.handoverMs.usual ?? 0) : Number(st.handoverMs ?? 0);
        if (Number.isFinite(stHandoverWorst) && stHandoverWorst > mh) mh = stHandoverWorst;
      }
      handoverMaxOut = (deltaFrames > 0 || mh > 0) ? round2(mh) : null;
      frameWorkMaxOut = (deltaFrames > 0 || maxSlowFrameMs > 0)
        ? round2(Number.isFinite(Number(st.worstMs)) && deltaFrames > 0 ? Number(st.worstMs) : Math.max(maxSlowFrameMs, deltaFrames > 0 ? (st.usualMs ?? 0) : 0))
        : null;
    }

    const causes = resolveEpisodeCauses(wm, st, batchCauses, deltaSkips);
    const totalLostRefreshes = Number.isFinite(st.lostRefreshes) ? Math.max(0, Math.round(st.lostRefreshes)) : null;
    const lostRefreshes = (wm && Number.isFinite(wm.lostRefreshes))
      ? Math.max(0, Math.round(wm.lostRefreshes))
      : (totalLostRefreshes !== null ? Math.max(0, totalLostRefreshes - lastReportedLostRefreshes) : batchLostRefreshes);

    const { popEvents, nearMissPops, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine } = formatPopAndNearMissBatch(
      fid ? sliceNewRing(fid.events, popCursor) : [], fid ? sliceNewRing(fid.nearMisses, nearCursor) : [],
      view.tier, fid, deltaFrames, episodeStartMs, episodeStartPerfMs,
    );

    const deltaReadbacks = Math.max(0, totalReadbacks - lastReportedReadbacks);
    const deltaBlankFrames = Math.max(0, totalBlankFrames - lastReportedBlankFrames);
    const deltaBlankProbes = hasBlankProbes ? Math.max(0, totalBlankProbes - lastReportedBlankProbes) : null;
    const epLat = typeof deps.getEpisodeLatency === 'function'
      ? tryCall(() => deps.getEpisodeLatency({ reset: true, endView: !!viewOverride })) : null;
    const lat = tryCall(deps.getLatency);
    const zeroFrames = hasExplicitFrames && deltaFrames === 0;
    const durationMsNow = Math.max(0, Math.round(tNow - episodeStartMs));

    const epStallCountRaw = Math.max(
      epLat && Number.isFinite(epLat.stallCount) ? epLat.stallCount : 0,
      wm && Number.isFinite(wm.freezeStalls) ? wm.freezeStalls : 0,
    );
    const epMaxStallMsRaw = Math.max(
      epLat && Number.isFinite(epLat.maxStallMs) ? epLat.maxStallMs : 0,
      wm && Number.isFinite(wm.freezeMaxMs) ? wm.freezeMaxMs : 0,
      Number.isFinite(frameWorkMaxOut) && frameWorkMaxOut >= 250 ? frameWorkMaxOut : 0,
    );
    const epStallCount = epMaxStallMsRaw >= 250 ? Math.max(1, Math.round(epStallCountRaw)) : 0;
    const epMaxStallMs = epMaxStallMsRaw >= 250 ? epMaxStallMsRaw : 0;
    const epVerySlowFrames = epLat && Number.isFinite(epLat.verySlowFrames) ? Math.max(0, Math.round(epLat.verySlowFrames)) : (epStallCount > 0 ? epStallCount : 0);

    const totalOnsetSkips = Number.isFinite(st.onsetSkips) ? Math.max(0, Math.round(st.onsetSkips)) : 0;
    const totalWebkitBegunLate = Number.isFinite(st.webkitBegunLate) ? Math.max(0, Math.round(st.webkitBegunLate)) : 0;
    const epOnsetSkips = (wm && Number.isFinite(wm.onsetSkips))
      ? Math.max(0, Math.round(wm.onsetSkips))
      : Math.max(0, totalOnsetSkips - lastReportedOnsetSkips);
    const epOnsetWorstMs = (wm && Number.isFinite(wm.onsetWorstMs))
      ? Math.max(0, Number(wm.onsetWorstMs))
      : (epOnsetSkips > 0 && Number.isFinite(st.onsetWorstMs) ? Math.max(0, Number(st.onsetWorstMs)) : 0);
    const epWebkitBegunLate = (wm && Number.isFinite(wm.webkitBegunLate))
      ? Math.max(0, Math.round(wm.webkitBegunLate))
      : Math.max(0, totalWebkitBegunLate - lastReportedWebkitBegunLate);

    let fpsVal = null;
    if (!zeroFrames) {
      if (epLat && Number.isFinite(epLat.fps) && epLat.fps > 0) fpsVal = epLat.fps;
      else if (Number.isFinite(st.fps) && st.fps > 0) fpsVal = st.fps;
      else if (Number.isFinite(lat?.recentFps) && lat.recentFps > 0) fpsVal = lat.recentFps;
      else if (Number.isFinite(lat?.medianFps) && lat.medianFps > 0) fpsVal = lat.medianFps;
      else if (Number.isFinite(account.fields?.fpsMotion) && account.fields.fpsMotion > 0) fpsVal = account.fields.fpsMotion;
      else if (Number.isFinite(st.fpsLine) && st.fpsLine > 0) fpsVal = st.fpsLine;
      else if (deltaFrames > 0 && durationMsNow > 0) fpsVal = (1000 * deltaFrames) / durationMsNow;
    }

    const epMin1sFps = zeroFrames
      ? null
      : (epLat && Number.isFinite(epLat.min1sFps) && epLat.min1sFps > 0
        ? epLat.min1sFps
        : (Number.isFinite(st.min1sFps) && st.min1sFps > 0 ? st.min1sFps : null));

    let intP50 = null, intP95 = null, intP99 = null, intWorst = null;
    if (!zeroFrames) {
      if (epLat && epLat.n > 0) {
        intP50 = round2OrNull(epLat.medianMs);
        intP95 = round2OrNull(epLat.p95Ms);
        intP99 = round2OrNull(epLat.p99Ms);
        intWorst = round2OrNull(Math.max(epLat.worstMs || 0, epMaxStallMs));
      } else if (!epLat && lat && (Number(lat.n) > 0 || Number(lat.p95Ms) > 0 || Number(lat.worstMs) > 0 || Number(lat.medianMs) > 0)) {
        intP50 = round2OrNull(lat.medianMs);
        intP95 = round2OrNull(lat.p95Ms);
        intP99 = round2OrNull(lat.p99Ms);
        intWorst = round2OrNull(Math.max(Number(lat.worstMs) || 0, epMaxStallMs));
      }
    }

    const gov = snapshotGovernor(), pacer = snapshotPacer();
    const stClockHz = Number.isFinite(st.clockHz) && st.clockHz > 0 ? st.clockHz : 0;
    const stDisplayHz = Number.isFinite(st.displayHz) && st.displayHz > 0 ? st.displayHz : 0;
    const pacerHz = pacer && Number.isFinite(pacer.hz) && pacer.hz > 0 ? pacer.hz : 0;
    const stEvery = Number.isFinite(st.every) && st.every >= 1 ? Math.round(st.every) : 0;
    const rawPacerDiv = pacer && Number.isFinite(pacer.div) && pacer.div >= 1 ? Math.round(pacer.div) : (stEvery || 1);
    let hzRaw = stClockHz || stDisplayHz || pacerHz || 0;
    let effPacerDiv = rawPacerDiv;
    if (effPacerDiv > 1) {
      const highHz = Math.max(stClockHz, stDisplayHz, pacerHz);
      if (highHz >= 90) {
        hzRaw = highHz;
      } else if (stEvery === 1 && hzRaw > 0 && hzRaw < 90) {
        effPacerDiv = 1;
      } else if (hzRaw > 0 && hzRaw < 90 && pacer && Number.isFinite(pacer.drawHz) && pacer.drawHz > 0 && pacer.drawHz * effPacerDiv >= 90) {
        hzRaw = pacer.drawHz * effPacerDiv;
      }
    }
    const effDrawHz = pacer && Number.isFinite(pacer.drawHz) && pacer.drawHz > 0
      ? (effPacerDiv === rawPacerDiv ? pacer.drawHz : (hzRaw / effPacerDiv))
      : (st.drawHz ? st.drawHz : (hzRaw > 0 ? hzRaw / effPacerDiv : 60));

    const totalSlowNum = !Array.isArray(st.slowFrames) && Number.isFinite(Number(st.slowFrames)) ? Math.max(0, Math.round(Number(st.slowFrames))) : null;
    const wmSlow = (wm && Number.isFinite(wm.slowFrames)) ? Math.max(0, Math.round(wm.slowFrames)) : null;
    const latSlow = (epLat && epLat.n > 0 && Number.isFinite(epLat.slowFrames)) ? Math.max(0, Math.round(epLat.slowFrames)) : 0;
    let slowFramesCount = 0;
    if (zeroFrames) {
      slowFramesCount = 0;
    } else if (wmSlow !== null) {
      slowFramesCount = Math.max(wmSlow, latSlow);
    } else if (Array.isArray(st.slowFrames)) {
      slowFramesCount = Math.max(newSlowFrames.length || (!hasExplicitFrames ? st.slowFrames.length : 0), latSlow);
    } else if (epLat && epLat.n > 0) {
      slowFramesCount = latSlow;
    } else if (totalSlowNum !== null) {
      slowFramesCount = Math.max(totalSlowNum >= lastReportedSlowFrames ? (totalSlowNum - lastReportedSlowFrames) : totalSlowNum, latSlow);
    }

    const buildId = String(tryCall(deps.getBuildId, '') || '').slice(0, 48);
    const buildTs = String(tryCall(deps.getBuildTs, '') || '').slice(0, 48);
    const buildMark = String(tryCall(deps.getBuildMark, '') || '').slice(0, 48);
    const markFace = String(tryCall(deps.getMarkFace, '') || '').slice(0, 120);
    const tierVal = Number.isFinite(view.tier) ? view.tier : 0;
    const tierMin = episodeTierMin === null ? tierVal : Math.min(episodeTierMin, tierVal);
    const tierMax = episodeTierMax === null ? tierVal : Math.max(episodeTierMax, tierVal);
    const tierEventsOut = episodeTierEvents.slice(0, MAX_TIER_EVENTS);
    const fidAnomsSlice = fid ? sliceNewRing(fid.anomalies, anomCursor) : [];
    const mergedAnomsRaw = fidAnomsSlice.slice();
    if (!zeroFrames && epLat?.drawGap) {
      const { stream, t, dt, targetBeatMs } = epLat.drawGap;
      mergedAnomsRaw.push({ kind: 'draw-gap', severity: 'low', t, source: stream,
        durationMs: round2(dt), score: round2(dt), thresh: round2(2 * targetBeatMs) });
    }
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
    if (resolution.burst && !mergedAnomsRaw.some(a => a.kind === 'drs-thrash')) mergedAnomsRaw.push(resolution.burst);
    const anomaliesOut = formatAnomaliesBatch(mergedAnomsRaw, episodeStartMs, episodeStartPerfMs);
    // Counters include records beyond either sample cap.
    const anomalyTotal = Math.max(totalAnomalies - lastReportedAnomalies, fidAnomsSlice.length)
      + mergedAnomsRaw.length - fidAnomsSlice.length;

    samplePendingLatencies();
    const firstIntMissingOut = (episodeFirstInteractionMs === null && firstInteractionStartPerf > 0)
      ? (episodeFirstInteractionMissingReason || (firstInteractionCancelled ? 'pointer-cancelled' : (firstInteractionBackgrounded ? 'backgrounded-before-draw' : 'no-draw-before-flush')))
      : episodeFirstInteractionMissingReason;

    const zoomRange = (episodeZoomStart !== null && episodeZoomMin !== null && episodeZoomMax !== null && episodeZoomEnd !== null
      && (Math.abs(episodeZoomMax - episodeZoomMin) > 0.01 || Math.abs(episodeZoomStart - 1) > 0.02 || Math.abs(episodeZoomEnd - 1) > 0.02))
      ? { start: round2(episodeZoomStart), min: round2(episodeZoomMin), max: round2(episodeZoomMax), end: round2(episodeZoomEnd) } : null;

    const fluidStats = snapshotFluidStats();
    const uiSnap = snapshotUiState();
    const simResNum = Number(gpuMetricsSummary?.simRes ?? fid?.simRes ?? fluidStats?.simRes);
    const dyeResNum = Number(gpuMetricsSummary?.dyeRes ?? fid?.dyeRes ?? fluidStats?.dyeRes);
    const fidBase = fid ? { ...fid, blankFrames: deltaBlankFrames } : fid;
    const fidForEpisode = fidBase
      ? {
          ...fidBase,
          ...(!(fidBase.simRes > 0) && simResNum > 0 ? { simRes: Math.round(simResNum) } : null),
          ...(!(fidBase.dyeRes > 0) && dyeResNum > 0 ? { dyeRes: Math.round(dyeResNum) } : null),
        }
      : fidBase;
    const gwEffective = gw || { serial: lastReportedGhostSerial, samples: 0, ghostFrames: 0, maxScore: null, grade: 'none' };

    let epInputToHandoffMs = episodeFirstInteractionToHandoffMs;
    let epInputToShownMs = episodeFirstInteractionToShownMs;
    for (const sw of episodeSwipes) {
      if (sw && Number.isFinite(sw.inputToHandoffMs)) epInputToHandoffMs = epInputToHandoffMs === null ? sw.inputToHandoffMs : Math.max(epInputToHandoffMs, sw.inputToHandoffMs);
      if (sw && Number.isFinite(sw.inputToShownMs)) epInputToShownMs = epInputToShownMs === null ? sw.inputToShownMs : Math.max(epInputToShownMs, sw.inputToShownMs);
    }
    for (const step of episodeTrace) {
      if (step && Number.isFinite(step.inputToHandoffMs)) epInputToHandoffMs = epInputToHandoffMs === null ? step.inputToHandoffMs : Math.max(epInputToHandoffMs, step.inputToHandoffMs);
      if (step && Number.isFinite(step.inputToShownMs)) epInputToShownMs = epInputToShownMs === null ? step.inputToShownMs : Math.max(epInputToShownMs, step.inputToShownMs);
    }

    const { fidelitySummary, diagnostics, ...fdFields } = formatFidelityAndDiagnostics({
      fid: fidForEpisode, st, gw: gwEffective, gov, pacer, episodeWorstGrade, episodeWorstPpt, deltaReadbacks,
      maxPopScore, maxPopDL, maxPopDHF, maxPopDFine, nearMissPops, tierEventsOut, tierMin, tierMax, deltaPops,
      anomaliesOut, anomalyTotal, episodeViewSwitchMs, episodeLongTasks, episodeMaxLongTaskMs, episodeJsErrors, jsErrorMsgs: episodeJsErrorMsgs,
      uiState: uiSnap, prevView: prevViewSnapshot, zoomRange, playSummary: snapshotPlaySummary(view, actions),
      lastPaint: snapshotPaintState(actions.includes('paint')), addSlowNote, skipBreakdown, gpuMetrics: gpuMetricsSummary,
      firstInteractionMs: episodeFirstInteractionMs,
      firstInteractionToHandoffMs: episodeFirstInteractionToHandoffMs,
      firstInteractionToShownMs: episodeFirstInteractionToShownMs,
      inputToHandoffMs: epInputToHandoffMs,
      inputToShownMs: epInputToShownMs,
      firstInteractionMissingReason: firstIntMissingOut,
      tabReturnMs: episodeTabReturnMs,
      blankProbes: deltaBlankProbes,
      surfaceDiag: viewSwitched && (view.sig !== liveView.sig || view.mode !== liveView.mode) ? null : snapshotSurfaceDiag(),
      deltaFrames: hasExplicitFrames ? deltaFrames : null,
      deltaSkips,
      pacerDivOverride: effPacerDiv,
      drawHzOverride: effDrawHz,
      min1sFps: epMin1sFps,
      verySlowFrames: epVerySlowFrames,
      stallCount: epStallCount,
      maxStallMs: epMaxStallMs,
      onsetSkips: epOnsetSkips,
      onsetWorstMs: epOnsetWorstMs,
      webkitBegunLate: epWebkitBegunLate,
    });
    // A handover can arrive between two reports at the same draw serial.
    // Difference the deduplicated counter, using the window on clock reclassification.
    if (!skipReset && Number.isSafeInteger(st.hitches) && st.hitches >= lastReportedHitches) {
      diagnostics.hitches = st.hitches - lastReportedHitches;
    } else if (Number.isSafeInteger(wm?.hitches) && wm.hitches >= 0) diagnostics.hitches = wm.hitches;
    const drift = deps.panDrift?.snapshot();
    if (drift) diagnostics.panDrift = drift;
    if (turn) diagnostics.releaseTurn = turn;
    if (wrap) diagnostics.ringWrap = wrap;
    if (pole) diagnostics.riemannPole = pole;
    if (seams) diagnostics.unfoldSeams = seams;
    const jets = deps.jetMotion?.snapshot();
    if (jets) diagnostics.jetMotion = jets;
    const fold = deltaFrames > 0 && foldEvidence(fidForEpisode, view, visiblePanes);
    if (fold) fidelitySummary.uhpFold = fold;
    const viewport = measuredViewport ?? (viewOverride ? startViewport : deviceViewport());
    if (visiblePanes !== undefined) diagnostics.visiblePanes = visiblePanes;
    if (view.surfaceView) diagnostics.surfaceView = view.surfaceView;
    if (fid?.cutBands) diagnostics.cutBands = fid.cutBands;
    if (skipMeter) diagnostics.skipMeter = skipMeter;
    const response = gestureCapture.cameraResponse();
    if (response) diagnostics.cameraResponse = response;
    if (firstPlayMs !== null && firstPlayMs <= durationMsNow && deltaSkips > 0) {
      // The event list is sampled for transport. Use the complete window
      // here, including groups reported after the frame that started them.
      diagnostics.playBoundary = { atMs: firstPlayMs, total: deltaSkips,
        before: skipReset ? null : skipsBeforePlay(newEvents, deltaSkips, firstPlayMs, durationMsNow) };
    }
    if (view.surfaceView === 'figure' || view.mode === 'surface' || fid?.surfaceAliasQueued > 0) {
      for (const key of ['surfaceAliasQueued', 'surfaceAliasChecks', 'surfaceAliasRisks']) {
        if (Number.isSafeInteger(fid?.[key])) diagnostics[key] = fid[key];
      }
    }
    if (tcTabs) diagnostics.tcTabs = { ...tcTabs };
    for (const key of ['patternViewportFits', 'surfaceViewportFits']) {
      if (Number.isSafeInteger(fid?.[key])) diagnostics[key] = fid[key];
    }
    if (Number.isInteger(fid?.copyChecks) && usesClockCopies(view.print)) {
      for (const key of ['copyChecks', 'unalignedChecks', 'visibleCopyChecks', 'layoutChecks', 'figureChecks']) diagnostics[key] = fid[key];
    }
    diagnostics.loadContext = {
      ...loadContext.snapshot(), longTaskSupported,
      ...(longTaskSupported ? { longTaskTotalMs: round1(longTaskTotalMs) } : {}),
      ...(schedLagCount > 0 ? { schedLagCount, schedLagMaxMs } : {}),
    };

    if (account.note) slowNotes.push(account.note);      // (one more than the notes' own number, so that it pushes none of them out)
    const traceOut = episodeTrace.concat(openMotions.slice(0, maxPointerObservations - pointerObservations));
    // An entire later gesture can fall outside the cap. No unmatched
    // contact remains in that case to tell the reader what is missing.
    const omitted = traceDropped + Math.max(0, openMotions.length + pointerObservations - maxPointerObservations);
    if (omitted) diagnostics.transportTrim = { v: 1, reason: 'capture', traceDropped: omitted };
    const swipesOut = episodeSwipes.slice(0, MAX_SWIPES_PER_EPISODE);
    limitWheelPaths(traceOut);
    limitTouchPaths(traceOut);
    const primaryAction = resolvePrimaryAction({
      actions, swipes: swipesOut, view, framePhase: fpFlush, fid, prevView: prevViewSnapshot, frames: deltaFrames, reason,
    });
    const actionsOut = actions.length > 0 ? actions : (primaryAction ? [primaryAction] : []);
    if (hasPlayControl) actionsOut.push('play-control');
    const startHash = episodeStartHash || view.url || safeGetAddressHash();
    const currentHash = viewSwitched && reason === 'surface-view' ? view.url || startHash : safeGetAddressHash() || view.url || startHash;
    const trackedSnap = readTrackedSnapshot(view);
    const solverTier = Number.isFinite(view.tier)
      ? view.tier
      : (Number.isFinite(gpuMetricsSummary?.tier) ? gpuMetricsSummary.tier : (Number.isFinite(fluidStats?.tier) ? fluidStats.tier : tierVal));
    const pxPerTexelRaw = Number(fidForEpisode?.ppt ?? fluidStats?.pxPerTexel ?? fidForEpisode?.worstPpt ?? episodeWorstPpt);
    const tcStr = String(readParam('tc', '', currentHash) || readParam('tc', '', startHash) || fluidStats?.tc || '').slice(0, 64);
    const viscRaw = Number(uiSnap?.visc ?? fluidStats?.viscosity);
    const rateRaw = readParam('rate', '', currentHash) || readParam('rate', '', startHash) || trackedSnap.rate;
    const rateVal = (rateRaw !== '' && Number.isFinite(Number(rateRaw)))
      ? Number(rateRaw)
      : (view.playing ? 1 : null);
    const solverSummary = Object.freeze({
      simRes: Number.isFinite(simResNum) && simResNum > 0 ? Math.round(simResNum) : null,
      dyeRes: Number.isFinite(dyeResNum) && dyeResNum > 0 ? Math.round(dyeResNum) : null,
      tier: Number.isFinite(solverTier) ? solverTier : null,
      pxPerTexel: Number.isFinite(pxPerTexelRaw) && pxPerTexelRaw > 0 ? round2(pxPerTexelRaw) : null,
      tc: tcStr,
      visc: Number.isFinite(viscRaw) ? round3(viscRaw) : null,
      rate: rateVal !== null && Number.isFinite(rateVal) ? round2(rateVal) : null,
    });
    diagnostics.solver = solverSummary;

    // Advance ALL cursors ONCE on local handoff BEFORE sealing & handing off to transport.
    const syncToSerial = hasWindowMax ? wm.serial : lastReportedSyncSerial;
    const syncToEventSeq = (wm && Number.isFinite(wm.eventSeq)) ? wm.eventSeq : (Number.isFinite(st.eventSeq) ? st.eventSeq : lastReportedSyncEventSeq);
    if (syncGenNow !== null) lastReportedSyncGen = syncGenNow;
    else if (wm && Number.isFinite(wm.generation)) lastReportedSyncGen = wm.generation;
    lastReportedSyncSerial = syncToSerial;
    lastReportedSyncEventSeq = syncToEventSeq;
    lastReportedSkips = totalSkips;
    lastReportedFrames = totalFrames;
    if (totalSlowNum !== null) lastReportedSlowFrames = totalSlowNum;
    lastReportedOnsetSkips = totalOnsetSkips;
    lastReportedWebkitBegunLate = totalWebkitBegunLate;
    lastReportedHitches = Number(st.hitches) || 0;
    if (totalLostRefreshes !== null) lastReportedLostRefreshes = totalLostRefreshes;
    if (st.causeCounts && typeof st.causeCounts === 'object') lastReportedCauseCounts = { ...st.causeCounts };

    if (fidGenNow !== null) lastReportedFidGen = fidGenNow;
    lastReportedPops = totalPops;
    lastReportedReadbacks = totalReadbacks;
    lastReportedBlankFrames = totalBlankFrames;
    lastReportedAnomalies = totalAnomalies;
    if (hasBlankProbes) lastReportedBlankProbes = totalBlankProbes;

    const ghostToSerial = gw && Number.isFinite(gw.serial) ? gw.serial : lastReportedGhostSerial;
    const ghostGenNow = gw && Number.isFinite(gw.generation) ? gw.generation : lastReportedGhostGen;
    lastReportedGhostSerial = ghostToSerial;
    if (ghostGenNow !== null) lastReportedGhostGen = ghostGenNow;
    if (fid?.ghost) {
      lastReportedGhostFidFrames = Math.max(0, Math.round(Number(fid.ghost.ghostFrames) || 0));
      if (Number.isFinite(fid.ghostGeneration)) lastReportedGhostFidGen = fid.ghostGeneration;
    }

    const curEpisodeSeq = ++episodeSeq;
    const episodeId = `${sessionId}_${curEpisodeSeq}`;
    const cursorRange = Object.freeze({
      sync: Object.freeze({
        generation: lastReportedSyncGen, fromFrames: syncFromFrames, toFrames: totalFrames,
        fromSkips: syncFromSkips, toSkips: totalSkips, fromSerial: syncFromSerial, toSerial: syncToSerial,
        fromEventSeq: syncFromEventSeq, toEventSeq: syncToEventSeq,
      }),
      ghost: Object.freeze({ generation: ghostGenNow, fromSerial: ghostFromSerial, toSerial: ghostToSerial }),
      fidelity: Object.freeze({
        generation: lastReportedFidGen, fromPops: fidFromPops, toPops: totalPops,
        fromBlankFrames: fidFromBlanks, toBlankFrames: totalBlankFrames,
        ...(hasBlankProbes ? { fromBlankProbes: fidFromBlankProbes, toBlankProbes: totalBlankProbes } : {}),
      }),
      ...(gpuCursorRange ? { gpu: Object.freeze(gpuCursorRange) } : {}),
    });

    const entry = Object.freeze({
      episodeId, sealId: episodeId, episodeSeq: curEpisodeSeq, producer,
      metricVersion: METRIC_VERSION, telemetryVersion: METRIC_VERSION, blankFramesMode: 'window-delta',
      ...(lastReportedSyncGen !== null ? { resetGeneration: lastReportedSyncGen } : {}),
      cursorRange,
      ts: tNow, episodeStartTs: episodeStartMs, durationMs: durationMsNow, sessionId, deviceId, deviceName, host, origin, app, buildId,
      ...(buildTs ? { buildTs } : {}), ...(buildMark ? { buildMark } : {}),
      markFace,
      pacerDiv: fdFields.pacerDiv, drawHz: fdFields.drawHz, reason, sig: view.sig, kind: view.kind, print: view.print, chart: view.chart,
      mode: view.mode, jetsLook: view.jetsLook, zoom: view.zoom, tier: tierVal, tierMin, tierMax, tierChanges: resolution.count,
      tierEvents: tierEventsOut, toy: view.toy, decomposing: view.decomposing, playing: view.playing,
      startUrlHash: startHash, url: currentHash, frames: deltaFrames, skips: deltaSkips, totalSkips, lostRefreshes,
      pops: deltaPops, totalPops, popReadbacks: deltaReadbacks, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine, popEvents, nearMissPops,
      ...fdFields, anomalies: anomaliesOut, fidelity: fidelitySummary, diagnostics,
      solver: solverSummary,
      ...(gpuMetricsSummary ? { gpuMetrics: gpuMetricsSummary } : {}),
      by, fps: fpsVal !== null && Number.isFinite(fpsVal) ? +fpsVal.toFixed(1) : null, hz: Math.round(hzRaw), slowFrames: slowFramesCount, ...account.fields,
      handoverUsualMs, handoverMaxMs: handoverMaxOut, maxHandoverMs: handoverMaxOut, frameWorkUsualMs, frameWorkMaxMs: frameWorkMaxOut,
      intervalP50Ms: intP50, intervalP95Ms: intP95,
      intervalP99Ms: intP99, intervalWorstMs: intWorst,
      // The visible monitor's rolling median can span unrelated views.
      shownLatencyMs: presentation?.latency?.medianMs ?? 0, maxShownLateMs: round2(maxShownLateMs),
      primaryAction, actions: actionsOut, causes, causeCounts: causes, slowNotes, topStages: formatTopStages(tryCall(deps.getPerfStages)),
      skipEvents, trace: traceOut, swipes: swipesOut, device: { ...getDevice(), ...viewport },
    });
    const sealedJson = JSON.stringify(entry);
    sealedJsonByEntry.set(entry, sealedJson);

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
    if (producer === 'human') {
      if (reason === 'hidden' || reason === 'pagehide') transport.persistNow(reports);
      else transport.schedulePersist(() => reports);
      transport.sendToCollector(entry, reason, sealedJson);
    }
    resetEpisodeWindow(currentHash, keepCounterWait);
    return entry;
  }

  function scheduleFlush(delayOverride = null) {
    if (idleSleeping) return;
    const delay = Number.isFinite(delayOverride) ? delayOverride : flushDelayMs;
    if (flushTimer !== null || delay <= 0) return;
    flushTimer = setTimeout(() => { flushTimer = null; if (!idleSleeping) flush('burst'); }, delay);
  }
  function scheduleBurstFlush(burstCount) {
    if (idleSleeping || !(flushDelayMs > 0)) return;
    if (burstCount === 0) scheduleFlush(flushDelayMs);
    else if (burstCount === 1) scheduleFlush(Math.max(flushDelayMs, 30000));
    else scheduleFlush(Math.max(flushDelayMs, 60000));
  }
  function onSkipMeterSubmitted() {
    if (!paused && !idleSleeping) scheduleFlush();
  }
  function scheduleIdleFlush() {
    if (!idleSleeping && idleFlushDelayMs > 0) idleTimer.reset();
  }

  function recordAction(tag) {
    if (idleSleeping || !tag || typeof tag !== 'string') return;
    if (tag !== 'dead-click') eventSeq++;
    const tNow = now();
    noteActivity(tNow); consecutiveSmoothPeriodic = 0;
    sampleGrade();
    const last = recentActions[recentActions.length - 1];
    if (last && last.tag === tag && tNow - last.at < 350) last.at = tNow;
    else { recentActions.push({ tag, at: tNow }); if (recentActions.length > MAX_ACTIONS_PER_EPISODE) recentActions.shift(); }
    armPeriodic();
  }

  function recordGhosting() {
    if (idleSleeping) return;
    currentView = snapshotView(); noteActivity(); sampleGpuMetrics();
    sampleGrade();
    scheduleBurstFlush(sameViewGhostOnlyBursts); armPeriodic();
  }

  function onSkipsChanged() {
    if (idleSleeping) return;
    currentView = snapshotView(); noteActivity();
    const gm = sampleGpuMetrics(), fp = snapshotFramePhase();
    if ((gm || fp || currentView) && typeof deps.getSync === 'function') {
      const st = tryCall(deps.getSync), events = Array.isArray(st?.events) ? st.events : [];
      if (events.length > 0 && skipContextMap.size < SKIP_CONTEXTS) {
        const ctxSnapshot = {
          phase: fp?.phase ? String(fp.phase) : '', jsMs: Number.isFinite(Number(fp?.jsMs)) ? Number(fp.jsMs) : undefined,
          stage: fp?.stage ? String(fp.stage) : '', gpuMs: gpuSkipTimerMs(gm),
          fboPasses: Number.isFinite(Number(gm?.fboPasses)) ? Number(gm.fboPasses) : undefined,
          // Work between two skips may belong to any intervening frame.
          compiled: gm?.compiledThisFrame != null ? !!gm.compiledThisFrame : undefined,
          fboAlloc: gm?.fboAllocThisFrame != null ? !!gm.fboAllocThisFrame : undefined,
          resChanged: fp?.resChanged !== undefined ? !!fp.resChanged : undefined,
          tier: currentView && Number.isFinite(currentView.tier) ? currentView.tier : undefined,
        };
        if (events[0] && typeof events[0].id === 'number' && events[0].id > 0) {
          for (const ev of events) if (ev && typeof ev.id === 'number' && ev.id > lastCapturedEventId) {
            lastCapturedEventId = ev.id;
            const idKey = `id:${ev.id}`;
            if (!skipContextMap.has(idKey)) skipContextMap.set(idKey, ctxSnapshot);
          }
        } else if (events[0] && typeof events[0].first === 'number') {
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
    if (idleSleeping) return;
    currentView = snapshotView(); noteActivity(); sampleGpuMetrics();
    noteVisiblePanes();
    sampleGrade();
    scheduleFlush(); armPeriodic();
  }
  function onAnomalyChanged() {
    if (idleSleeping) return;
    currentView = snapshotView(); noteActivity(); sampleGpuMetrics();
    noteVisiblePanes();
    scheduleBurstFlush(sameViewAnomOnlyBursts); armPeriodic();
  }
  function recordTierChange(ev = {}) {
    if (idleSleeping || !ev || typeof ev !== 'object') return;
    const tNow = now(); noteActivity(tNow);
    const liveView = snapshotView(); currentView = liveView;
    const fid = snapshotFidelity(); updateEpisodeFidelityExtremes(fid);
    const fromT = Number.isFinite(ev.fromTier) ? Math.round(ev.fromTier) : null;
    const toT = Number.isFinite(ev.toTier) ? Math.round(ev.toTier) : (Number.isFinite(ev.tier) ? Math.round(ev.tier) : liveView.tier);
    for (const tVal of [fromT, toT]) if (Number.isFinite(tVal)) {
      episodeTierMin = episodeTierMin === null ? tVal : Math.min(episodeTierMin, tVal);
      episodeTierMax = episodeTierMax === null ? tVal : Math.max(episodeTierMax, tVal);
    }
    resolution.record(ev, tNow);
    if (episodeTierEvents.length < MAX_TIER_EVENTS) episodeTierEvents.push(formatTierEventEntry(ev, fid, toT, fromT, tNow, episodeStartMs));
    scheduleFlush(); armPeriodic();
  }
  function recordMarker(note = 'user-mark') {
    if (idleSleeping) return null;
    const tNow = now(); noteActivity(tNow);
    pushTrace({ op: 'mark', t: Math.max(0, Math.round(tNow - episodeStartMs)), dt: 0, note: String(note || 'user-mark').slice(0, 64) });
    return flush('marker');
  }
  function noteNoopClick(detail = {}) {
    if (idleSleeping) return;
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
    if (idleSleeping) return;
    hasUiEventInEpisode = hasPlayControl = true;
    if (!idleTimer.pending()) scheduleIdleFlush();
  }

  function skipsBeforePlay(events, skips, start, duration) {
    let before = 0, total = 0;
    for (const e of events) {
      if (e?.n === 0) continue;
      if (!Number.isSafeInteger(e?.n) || e.n < 0 || !Number.isFinite(e.at) || e.at <= 0) return null;
      // Reject out-of-window timestamps before the trace formatter can
      // clamp them to zero and turn missing evidence into pre-Play skips.
      const offset = e.at - (e.at > 1e12 ? episodeStartMs : episodeStartPerfMs);
      if (offset < 0 || Math.round(offset) > duration) return null;
      total += e.n;
      if (Math.round(offset) < start) before += e.n;
    }
    return total === skips ? before : null;
  }

  function recordEvent(op, detail = {}) {
    if (idleSleeping || !op || typeof op !== 'string') return;
    if (op === 'noop-click') { noteNoopClick(detail); return; }
    const tNow = now();
    if (op === 'idle-wake') maybeResetIdleEpisodeStart(tNow, { allowDropSubThresholdFrames: tNow - episodeStartMs > 60_000 });
    noteActivity(tNow);
    if (op === 'play' && detail?.to === 'on') noteInteractionStart('play');
    consecutiveSmoothPeriodic = 0; hasUiEventInEpisode = true;
    const step = formatUiEventStep(op, detail, tNow, episodeStartMs);
    // The tabs are DOM controls. A jump can occur without a single
    // canvas draw. Preserve measured coverage even if the trace is full.
    if (op === 'tc-tab' && Number.isFinite(detail?.offsetPx) && Math.abs(detail.offsetPx) <= 100000 &&
        ((step.from === 'time' && step.to === 'color') || (step.from === 'color' && step.to === 'time'))) {
      const offsetPx = round2(detail.offsetPx), px = Math.abs(offsetPx);
      tcTabs ??= { checked: 0, jumps: 0, maxPx: 0 };
      tcTabs.checked++;
      tcTabs.maxPx = Math.max(tcTabs.maxPx, px);
      if (px > TC_TAB_LIMIT_PX) {
        tcTabs.jumps++;
        if (episodeExtraAnomalies.length < 16) episodeExtraAnomalies.push({
          t: tNow, tRel: step.t, kind: 'tc-tab-jump', severity: 'medium',
          source: 'tc-tabs', offsetPx, score: px, thresh: TC_TAB_LIMIT_PX,
        });
        scheduleFlush();
      }
    }
    if (op === 'play' && detail?.to === 'on') {
      firstPlayMs ??= step.t; // also when the trace has no slots left
      gestureCapture.startCamera(op, detail.startedAt, step);
    } else if (op === 'play' && detail?.to === 'off') gestureCapture.cancelPlayStart();
    recordAction(op); pushTrace(step);
    if (op === 'dead-click') scheduleFlush();
    scheduleIdleFlush();
  }
  // A diagnostic next to the gesture. It mustn't count as another gesture, affect dead-click
  // detection, or replace Play/drag as the action that started this episode.
  function recordPlayMotion({ kind, v, ms, frames, maxSide, maxSpeed, maxAccel, maxJerk }) {
    if (idleSleeping) return;
    if (episodeTrace.length - pointerObservations >= MAX_TRACE_STEPS) { traceDropped++; return; }
    episodeTrace.push({ op: 'play-motion', kind, t: Math.max(0, Math.round(now() - episodeStartMs)), dt: Math.round(ms),
      frames, v: round3(v), maxSide: round3(maxSide), maxSpeed: round3(maxSpeed), maxAccel: round3(maxAccel), maxJerk: round3(maxJerk) });
  }
  function recordZoom(zoomVal, x = null, y = null, fromTwin = false, source) {
    if (idleSleeping) return;
    const z = Number(zoomVal);
    if (!Number.isFinite(z) || z <= 0) return;
    const tNow = now(), prevZ = episodeZoomEnd !== null ? episodeZoomEnd : readCurrentZoom(z);
    noteZoomSample(z); noteActivity(tNow);
    // The raw wheel is already in the trace. Its eased frames update
    // the zoom range but must never create another, synthetic pinch.
    if (source === 'wheel') return;
    const touchPair = fromTwin ? gestureCapture.lastTouchPair() : null;
    if (!touchPair && gestureCapture.isWheelRecentlyActive(tNow)) return;
    if (!zoomBatch || zoomBatch.touchPair !== touchPair || tNow - zoomBatch.lastAt > 280) {
      if (zoomBatch) flushZoomBatch();
      zoomBatch = { t0: tNow, lastAt: tNow, from: prevZ ?? z, to: z, touchPair,
        x: Number.isFinite(x) ? round3(x) : undefined, y: Number.isFinite(y) ? round3(y) : undefined };
    } else { zoomBatch.to = z; zoomBatch.lastAt = tNow; }
    zoomBatchTimer.reset();
    hasUiEventInEpisode = true; recordAction('zoom-pinch'); onMotionEnd();
  }
  function recordViscosity(fromVal, toVal) {
    if (idleSleeping) return;
    const f = Number(fromVal), t = Number(toVal);
    if (!Number.isFinite(t)) return;
    const tNow = now(); noteActivity(tNow);
    if (!viscBatch || tNow - viscBatch.lastAt > 360) {
      if (viscBatch) flushViscBatch();
      viscBatch = { t0: tNow, lastAt: tNow, from: Number.isFinite(f) ? f : t, to: t };
    } else { viscBatch.to = t; viscBatch.lastAt = tNow; }
    viscBatchTimer.reset();
    hasUiEventInEpisode = true; recordAction('visc'); onMotionEnd();
  }
  function onMotionEnd(opts = null) {
    if (idleSleeping) return;
    if (opts && opts.hotWheel) {
      if (totalDrawSerial === 0) samplePendingLatencies();
      scheduleIdleFlush();
      return;
    }
    samplePendingLatencies();
    currentView = snapshotView();
    syncTrackedUiChanges({ view: currentView });
    scheduleIdleFlush();
  }

  function differentView(a, b) {
    return a.sig !== b.sig || a.print !== b.print || a.chart !== b.chart || a.mode !== b.mode
      || a.jetsLook !== b.jetsLook || a.surfaceView !== b.surfaceView
      || (a.surfaceView && a.decomposing !== b.decomposing);
  }
  function onAddressChange(previous) {
    if (!boundView) return;
    const next = snapshotView();
    // Model, print and chart changes have their own callbacks. Eye and
    // slider updates within a drawing must not split an ongoing gesture.
    if (boundView.sig !== next.sig || boundView.print !== next.print || boundView.chart !== next.chart) return;
    const guest = v => v.mode === 'zip' || v.mode === 'unfold';
    if (boundView.surfaceView !== next.surfaceView ||
        (next.surfaceView && next.decomposing !== boundView.decomposing) ||
        (boundView.mode !== next.mode && (guest(boundView) || guest(next)))) {
      onViewChange('surface-view', next, previous);
    } else if (pendingAddress) {
      // A tab change can precede history.replaceState in the same task.
      episodeStartHash = safeGetAddressHash() || next.url || episodeStartHash;
      pendingAddress = false;
    }
  }
  function onViewChange(reason = 'view', next = snapshotView(), previous = '') {
    const before = boundView || currentView;
    const changed = before && (reason === 'tab' || differentView(before, next));
    if (changed) {
      gestureCapture.resetCameraStart();
      const leavingView = differentView(before, currentView) ? { ...before } : { ...currentView };
      leavingView.visiblePanes = measuredPanes ?? startPanes;
      if (previous) leavingView.url = previous;
      const leavingUi = currentUiState || snapshotUiState();
      pendingAddress = reason === 'tab' || (reason === 'surface-view' && !previous && next.url === leavingView.url);
      sameViewAnomOnlyBursts = sameViewGhostOnlyBursts = consecutiveSmoothPeriodic = 0;
      const elapsed = Math.max(0, now() - episodeStartMs), st = tryCall(deps.getSync), fid = snapshotFidelity();
      // Drain before deciding whether to seal. Otherwise the wheel timer
      // can fire after the switch and attach this input to the next view.
      gestureCapture.flushWheelBatch(st, episodeZoomEnd);
      const gwPeek = typeof deps.getGhostWindowMax === 'function' ? readGhostWindow(true) : readGhostFallbackWindow(fid);
      const hasDeltaGhost = Boolean(gwPeek && gwPeek.samples > 0 && (Number(gwPeek.maxScore) || 0) >= 0.40);
      const syncGenReset = Boolean(st && Number.isFinite(st.generation) && lastReportedSyncGen !== null && st.generation !== lastReportedSyncGen);
      const fidGenReset = Boolean(fid && Number.isFinite(fid.generation) && lastReportedFidGen !== null && fid.generation !== lastReportedFidGen);
      const deltaSkips = syncGenReset ? (Number(st?.skips) || 0) : Math.max(0, (Number(st?.skips) || 0) - lastReportedSkips);
      const deltaFrames = syncGenReset ? (Number(st?.frames) || 0) : Math.max(0, (Number(st?.frames) || 0) - lastReportedFrames);
      const deltaPops = fidGenReset ? (Number(fid?.pops) || 0) : Math.max(0, (Number(fid?.pops) || 0) - lastReportedPops);
      const hasActionsOrTrace = recentActions.length > 0 || episodeTrace.length > 0 || episodeSwipes.length > 0 || openSwipe !== null || episodeTierEvents.length > 0 || currentView.playing || hasUiEventInEpisode;
      // A short gesture can change the picture before the usual visit threshold.
      const moved = openSwipe || episodeSwipes.length || measuredMovement(gestureCapture.openPointerMotions());
      if (moved || deltaSkips > 0 || deltaPops > 0 || hasPendingVisualEvidence(fid, deltaFrames, fidGenReset) || episodeTierEvents.length > 0 || hasDeltaGhost || deltaFrames >= 10 || hasUiEventInEpisode || (elapsed >= 1500 && hasActionsOrTrace) || hasTimingIssue(st) || hasDrawGap(deltaFrames) || pendingPresentationIssue() || hasCounterCompletion()) {
        flush(reason, { ...leavingView, tier: next.tier ?? leavingView.tier });
      } else {
        clearTimers(); syncCursors(st, fid);
        if (typeof deps.getEpisodeLatency === 'function') tryCall(() => deps.getEpisodeLatency({ reset: true, endView: true }));
      }
      prevViewSnapshot = compactPrevView(leavingView, leavingUi, reason);
      visitLoggedForView = false;
      firstInteractionPending = true; firstInteractionStartPerf = 0; firstInteractionTargetPane = ''; firstInteractionInputSeq = 0;
      firstInteractionDrawClosed = false; firstInteractionCancelled = false; firstInteractionBackgrounded = false;
      viewSwitchedSinceInit = true;
      resetEpisodeWindow(safeGetAddressHash() || next.url || '');
      if (reason !== 'init' && reason !== 'tab') {
        const tSw = episodeStartMs;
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
    boundView = currentView = next; currentUiState = snapshotUiState();
    prevTracked = readTrackedSnapshot(next);
    noteZoomSample(readCurrentZoom(next.zoom));
    if (episodeTierMin === null && Number.isFinite(next.tier)) episodeTierMin = episodeTierMax = next.tier;
    if (next.playing) armPeriodic();
  }

  function onSyncReset() {
    flush('reset');
    lastReportedAnomalies = 0;
    lastReportedSkips = lastReportedFrames = lastReportedLostRefreshes = lastReportedSlowFrames = lastReportedOnsetSkips = lastReportedHitches = lastReportedWebkitBegunLate = lastReportedPops = lastReportedBlankFrames = lastReportedBlankProbes = lastReportedReadbacks = 0;
    lastReportedGhostFidFrames = sameViewAnomOnlyBursts = sameViewGhostOnlyBursts = lastCapturedEventIdx = lastCapturedEventId = 0;
    lastReportedCounts = null;
    lastReportedSyncSerial = lastReportedGhostSerial = lastCapturedEventFirst = -1;
    lastReportedSyncEventSeq = 0;
    lastReportedCauseCounts = {};
    lastReportedSyncGen = lastReportedFidGen = lastReportedGhostGen = lastReportedGhostFidGen = null;
    for (const c of [eventCursor, slowCursor, popCursor, nearCursor, anomCursor]) resetRingCursor(c);
    resetEpisodeWindow(safeGetAddressHash());
  }

  const gestureCapture = createGestureCaptureController({
    now, perfNow, cleanupFns, getEpisodeStartMs: () => episodeStartMs, getEpisodeStartPerfMs: () => episodeStartPerfMs,
    getSync: () => tryCall(deps.getSync), getSyncCursor: readSyncCursor,
    getPaneDrawSerial, getTotalDrawSerial: () => totalDrawSerial, nextInputSeq, getGhostCursor,
    noteInteractionCancelled, snapshotFidelity, readFluidMotion, snapshotPaintState,
    getGhostWindowMax: deps.getGhostWindowMax, readCurrentZoom, readCurrentGhostSerial, getWheelKind: deps.getWheelKind,
    noteActivity, noteInteractionStart, noteZoomSample, recordAction, recordEvent, noteNoopClick, pushTrace,
    getEventSeq: () => eventSeq, getJsErrorCount: () => episodeJsErrors, getAddressHash: () => safeGetAddressHash(),
    pushSwipe: (item) => { episodeSwipes.push(item); }, getSwipeCount: () => episodeSwipes.length,
    getTierEventCount: () => resolution.count, samplePendingLatencies, sampleSwipeRuntime, finalizeOpenSwipe,
    setOpenSwipe: (sw) => { openSwipe = sw; }, onMotionEnd,
  });
  if (deps.attachLifecycle !== false) gestureCapture.bindWindowNoop();

  const onVisibility = () => {
    if (typeof document === 'undefined') return;
    if (idleSleeping) {
      if (document.visibilityState === 'hidden') {
        if (transport.isPersistDirty()) transport.persistNow(reports);
        transport.persistOutbox();
      }
      return;
    }
    if (document.visibilityState === 'hidden') {
      gestureCapture.onPageHidden();
      if (openSwipe && openSwipe.firstFrameMs === null && !openSwipe.cancelled) {
        openSwipe.backgrounded = true;
        openSwipe.firstDrawMissingReason = 'backgrounded-before-draw';
      }
      if (!firstInteractionDrawClosed && !firstInteractionCancelled && firstInteractionStartPerf > 0 && episodeFirstInteractionMs === null) {
        firstInteractionBackgrounded = true;
        episodeFirstInteractionMissingReason = 'backgrounded-before-draw';
      }
      const vNow = currentView || snapshotView();
      const tHide = now();
      // Same-page resume must work even when the frame cannot write
      // sessionStorage. Only a reload needs a persisted copy.
      hiddenHere = { ts: tHide, sig: vNow.sig || '', print: vNow.print || '', url: curLocationUrl(), sessionId };
      writeLastHidden(hiddenHere);
      if (!flush('hidden') && transport.isPersistDirty()) transport.persistNow(reports);
      // flush drained the last foreground entries. Drop tasks delivered
      // while hidden, and clip late deliveries to the next visible span.
      foregroundSince = Infinity;
      loadContext.setActive(false);
    } else if (document.visibilityState === 'visible') {
      foregroundSince = paused ? Infinity : perfNow();
      loadContext.setActive(!paused);
      const tVis = now();
      const prev = hiddenHere;
      hiddenHere = null;
      const hiddenMs = prev ? Math.max(0, Math.round(tVis - prev.ts)) : 0;
      maybeResetIdleEpisodeStart(tVis, { allowDropSubThresholdFrames: hiddenMs > 60_000 });
      transport.retryNow({ resetBackoff: false });
      if (prev && Number.isFinite(prev.ts)) {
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
  const onPageHide = () => {
    if (idleSleeping) {
      if (transport.isPersistDirty()) transport.persistNow(reports);
      transport.persistOutbox();
      return;
    }
    if (!flush('pagehide') && transport.isPersistDirty()) transport.persistNow(reports);
    transport.persistOutbox();
  };
  const onOnline = () => { if (!idleSleeping) transport.retryNow({ resetBackoff: true }); };

  if (deps.attachLifecycle !== false && typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onVisibility);
  if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onOnline);
    const onErr = (ev) => {
      if (idleSleeping) return;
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
  function recordLongTasks(entries) {
    if (idleSleeping || paused || foregroundSince === Infinity) return;
    const start = Math.max(episodeStartPerfMs, foregroundSince);
    for (const e of entries) {
      const dur = Number(e?.duration);
      if (!(dur > 0 && Number.isFinite(dur))) continue;
      // A delayed observer delivery must not charge the previous view to
      // the new one. Count only the overlap with the current time window.
      const ms = Number.isFinite(e.startTime) ? Math.min(dur, e.startTime + dur - start) : dur;
      if (ms <= 0) continue;
      episodeLongTasks++;
      longTaskTotalMs += ms;
      episodeMaxLongTaskMs = Math.max(episodeMaxLongTaskMs, ms);
    }
  }
  loadContext.setActive(!paused);
  cleanupFns.push(() => loadContext.setActive(false));
  if (deps.attachLifecycle !== false && typeof PerformanceObserver === 'function') {
    try {
      if (Array.isArray(PerformanceObserver.supportedEntryTypes) && PerformanceObserver.supportedEntryTypes.includes('longtask')) {
        const ltObs = new PerformanceObserver(list => recordLongTasks(list.getEntries()));
        ltObs.observe({ type: 'longtask', buffered: false });
        taskObserver = ltObs;
        longTaskSupported = true;
        cleanupFns.push(() => { try { ltObs.disconnect(); } catch {} });
      }
    } catch {}
  }

  const refreshDevice = () => (cachedDevice = collectDeviceInfo(deps, uaHints));
  const tick = () => { if (idleSleeping) return; samplePendingLatencies(); sampleGpuMetrics(); sampleGrade(); syncTrackedUiChanges(); };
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
  const setPaused = (v) => {
    if (paused === !!v) return;
    if (!paused && taskObserver?.takeRecords) recordLongTasks(taskObserver.takeRecords());
    paused = !!v;
    if (paused) deps.resetSkipMeterWindow?.();
    foregroundSince = idleSleeping || paused || isHidden() ? Infinity : perfNow();
    loadContext.setActive(!idleSleeping && !paused);
  };
  const isPaused = () => paused;
  const setIdleSleeping = (v) => {
    const next = !!v;
    if (idleSleeping === next) return;
    if (next) {
      if (!paused && taskObserver?.takeRecords) recordLongTasks(taskObserver.takeRecords());
      idleSleeping = true;
      clearTimers();
      if (periodicTimer !== null) { clearTimeout(periodicTimer); periodicTimer = null; }
      zoomBatchTimer.cancel();
      viscBatchTimer.cancel();
      gestureCapture.cancelPendingTimers?.();
      foregroundSince = Infinity;
      loadContext.setActive(false);
      if (transport.isPersistDirty()) transport.persistNow(reports);
      transport.setSleeping(true);
    } else {
      idleSleeping = false;
      transport.setSleeping(false);
      foregroundSince = paused || isHidden() ? Infinity : perfNow();
      loadContext.setActive(!paused && !isHidden());
      const stNow = tryCall(deps.getSync), fidNow = snapshotFidelity();
      syncCursors(stNow, fidNow);
      if (typeof deps.getEpisodeLatency === 'function') tryCall(() => deps.getEpisodeLatency({ reset: true, endView: true }));
      resetEpisodeWindow(safeGetAddressHash());
      if (snapshotView().playing) armPeriodic();
    }
  };
  const isIdleSleeping = () => idleSleeping;
  // A programmatic replay can begin in an ordinary tab. Save the
  // visitor's preceding window before the runner resets the counters.
  function beginReplay() {
    if (producer === 'human') {
      if (!paused) {
        flush('manual');
        // A delayed batch cannot be sent once replay pauses transport.
        // In a storage-restricted tab this is its last chance to leave.
        transport.flushSendQueue({ preferBeacon: true });
      }
      transport.persistNow(reports);
      transport.persistOutbox();
      producer = 'agent';
    }
    setPaused(true);
  }
  const getDeviceName = () => deviceName, getDeviceId = () => deviceId, getSessionId = () => sessionId;

  function parseFrameStageArgs(gmOrMeta, metaArg) {
    let gm = null, meta = null;
    if (metaArg && typeof metaArg === 'object') {
      gm = gmOrMeta;
      meta = metaArg;
    } else if (gmOrMeta && typeof gmOrMeta === 'object') {
      if (
        ('pane' in gmOrMeta || 'consumedInputSeq' in gmOrMeta || 'drawPerfT' in gmOrMeta || 'handoffPerfT' in gmOrMeta || 'shownPerfT' in gmOrMeta)
        && !('gpuMs' in gmOrMeta || 'fboPasses' in gmOrMeta || 'gpuFrameSeq' in gmOrMeta || 'drawCalls' in gmOrMeta || 'gpuQueueMs' in gmOrMeta)
      ) {
        meta = gmOrMeta;
      } else {
        gm = gmOrMeta;
      }
    } else if (typeof gmOrMeta === 'string') {
      meta = { pane: gmOrMeta };
    }
    return { gm, meta };
  }

  function noteFrameRendered(gmOrMeta = null, metaArg = null) {
    if (idleSleeping) return;
    const tWall = now();
    if (tWall - episodeStartMs > 60_000) maybeResetIdleEpisodeStart(tWall);
    noteVisiblePanes();
    const { gm, meta } = parseFrameStageArgs(gmOrMeta, metaArg);
    const pane = meta?.pane ? String(meta.pane) : '';
    const consumedInputSeq = meta?.consumedInputSeq;
    const ptNow = Number.isFinite(meta?.drawPerfT) ? meta.drawPerfT : perfNow();
    totalDrawSerial += 1;
    if (pane) paneDrawSerial[pane] = (paneDrawSerial[pane] || 0) + 1;
    if (pane && Number.isFinite(consumedInputSeq)) {
      paneLastConsumedInputSeq[pane] = Math.max(paneLastConsumedInputSeq[pane] || 0, consumedInputSeq);
    }
    applyStageToPending('draw', pane, consumedInputSeq, ptNow);
    if (gm) sampleGpuMetrics(gm);
  }

  function noteFrameHanded(paneOrMeta = null, ptOverride = null) {
    if (idleSleeping) return;
    const meta = typeof paneOrMeta === 'string' ? { pane: paneOrMeta } : (paneOrMeta && typeof paneOrMeta === 'object' ? paneOrMeta : null);
    const pane = meta?.pane ? String(meta.pane) : '';
    const ptNow = Number.isFinite(ptOverride) ? ptOverride : (Number.isFinite(meta?.handoffPerfT) ? meta.handoffPerfT : perfNow());
    const drawOrigin = Number.isFinite(meta?.frameDrawnPerfT) ? meta.frameDrawnPerfT : NaN;
    applyStageToPending('handoff', pane, meta?.consumedInputSeq, ptNow, drawOrigin);
  }

  function noteFrameShown(paneOrMeta = null, ptOverride = null) {
    if (idleSleeping) return;
    const meta = typeof paneOrMeta === 'string' ? { pane: paneOrMeta } : (paneOrMeta && typeof paneOrMeta === 'object' ? paneOrMeta : null);
    const pane = meta?.pane ? String(meta.pane) : '';
    const ptNow = Number.isFinite(ptOverride) ? ptOverride : (Number.isFinite(meta?.shownPerfT) ? meta.shownPerfT : perfNow());
    const drawOrigin = Number.isFinite(meta?.frameDrawnPerfT) ? meta.frameDrawnPerfT : NaN;
    applyStageToPending('shown', pane, meta?.consumedInputSeq, ptNow, drawOrigin);
  }

  function retryEpisode(entryOrId, reason = 'retry') {
    const target = typeof entryOrId === 'string'
      ? reports.find((r) => r && r.episodeId === entryOrId)
      : entryOrId;
    if (!target || typeof target !== 'object' || producer !== 'human' || !eligibleForCollector(target)) return false;
    // Only this logger's sealed bytes are eligible for manual retry. A
    // restored local summary has the same ID but lacks the full episode.
    // After a reload the transport drains the durable outbox separately.
    const json = sealedJsonByEntry.get(target);
    if (!json) return false;
    transport.sendToCollector(target, reason, json);
    return true;
  }

  return {
    recordAction, recordEvent, recordPlayControl, recordPlayMotion, noteNoopClick, recordZoom, recordViscosity, onSkipsChanged, onSkipMeterSubmitted, onPopsChanged, onAnomalyChanged,
    recordGhosting, recordTierChange, recordViewSwitchMs, recordMarker, noteGrade, onMotionEnd, onViewChange, onAddressChange, onSyncReset,
    refreshDevice, tick, sampleGpuMetrics, noteVisiblePanes, noteFrameRendered, noteFrameHanded, noteFrameShown,
    getInputSeq: () => inputSeq, getPaneDrawSerial, retryEpisode, flush, clear,
    setEndpoint: transport.setEndpoint, getEndpoint: transport.getEndpoint,
    hasExplicitEndpointParam: transport.hasExplicitEndpointParam, getTransportState: transport.getTransportState,
    setPaused, isPaused, setIdleSleeping, isIdleSleeping, beginReplay, setDeviceName, getDeviceName, getDeviceId, getSessionId, getHost: () => host,
    attachGestureCapture: gestureCapture.attachGestureCapture, list: listFn, swipes: swipesFn, summary: summaryFn,
    noteCameraFrame: gestureCapture.noteCameraFrame,
    close() {
      transport.close(); clearTimers();
      if (periodicTimer !== null) { clearTimeout(periodicTimer); periodicTimer = null; }
      gestureCapture.close();
      zoomBatchTimer.cancel();
      viscBatchTimer.cancel();
      while (cleanupFns.length) try { cleanupFns.pop()(); } catch {}
      if (deps.attachLifecycle !== false && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onVisibility);
      if (deps.attachLifecycle !== false && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('online', onOnline);
      }
    },
    api: () => ({
      list: listFn, swipes: swipesFn, summary: summaryFn, refreshDevice, tick,
      cameraStart: gestureCapture.cameraStart,
      flush: (reason = 'manual') => flush(reason), mark: (note = 'user-mark') => recordMarker(note), clear,
      setEndpoint: transport.setEndpoint, getEndpoint: transport.getEndpoint, getTransportState: transport.getTransportState,
      setPaused, isPaused, isIdleSleeping, setDeviceName, getDeviceName, getDeviceId, getSessionId,
      recordAction, recordEvent, noteNoopClick, recordZoom, recordViscosity, recordViewSwitchMs,
    }),
  };
}
