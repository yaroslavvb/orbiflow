// skip-log.js — zero-UI smooth & skip telemetry recorder for Orbiflow.

import { readUhpFold } from './uhp-fold.js';
import { readReleaseTurn } from './release-turn.js';
import { ringWrapForView, ringWrapConflict, ringWrapJump } from './ring-wrap.js';
import { recordedRiemannPole } from './riemann-pole.js';
import { readUnfoldSeams } from './unfold-seams.js';
import {
  SKIP_LOG_DEVICE_ID_KEY, SKIP_LOG_DEVICE_NAME_KEY, SKIP_LOG_MAX_ENTRIES,
  METRIC_VERSION, INTERACTION_ACTIONS, paneForAction,
  MAX_ACTIONS_PER_EPISODE, MAX_TRACE_STEPS, MAX_SWIPES_PER_EPISODE, MAX_TIER_EVENTS,
  safeStorageGet, safeStorageSet, readParam, normalizeEndpoint, classifyHost, randomToken,
  episodeProducer, isDriven, eligibleForCollector,
  round1, round2, round3, round1OrNull, round2OrNull, wholeMs, wholeCount, wholeOr, pptOr, firstPositive, newSeries, grownBy, handoverOf, ghostGenOf, ghostMaxOf,
  shortGpuLabel, collectDeviceInfo, deviceViewport, normalizeViewSnapshot,
  formatUiEventStep, formatTopStages, resolvePrimaryAction, relMsFromEventTime, countsSince, latestHandover, formatSwipeEntry, formatTierEventEntry,
  createSlowNotesCollector, formatSkipEventsBatch, formatSkipAccount, formatUncounted, formatCardWaits, formatPopAndNearMissBatch, gpuSkipTimerMs,
  formatAnomaliesBatch, resolutionWindow, zoomWindow, formatFidelityAndDiagnostics, summarizeSkipReports, limitWheelPaths,
} from './skip-log-format.js';
import { GRADE_RANK, GHOST_COUNTED, ghostGradeOf } from './meter-words.js';
import {
  createTelemetryTransport, createGestureCaptureController, quietTimer,
  noWait, awaitsDraw, whyNoDraw, noteDrawByFrames, noteStage, noteHidden,
} from './skip-log-capture.js';
import { limitTouchPaths } from '../collector/src/touch-path.js';
import {
  syncTotalsOf, fidelityTotalsOf, cursorRangeOf, slowestOf, stallsOf, intervalsOf, paceOf, episodeCauses, allAnomalies,
  uiStateOf, playSummaryOf, paintStateOf, surfaceDiagOf, compactPrevView, createGpuEpisode,
} from './episode-fields.js';
import { ringCursor, resetRingCursor, syncRingCursor, sliceNewRing, drainOld } from './ring-cursor.js';
import { createLoadContext } from './load-context.js';
import { usesClockCopies, engineDraws } from './print-kinds.js';
import { TC_TAB_LIMIT_PX } from '../tools/jerk-daily/lib/tc-tabs.mjs';
import { sanitizeVisiblePanes } from '../tools/jerk-daily/lib/visible-panes.mjs';

export {
  DEFAULT_TELEMETRY_ENDPOINT, DEFAULT_DASHBOARD_URL, SKIP_LOG_STORAGE_KEY, SKIP_LOG_OUTBOX_KEY, SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY, SKIP_LOG_DEVICE_ID_KEY, SKIP_LOG_DEVICE_NAME_KEY,
  parseSkipLogParam, normalizeEndpoint, summarizeSkipReports,
} from './skip-log-format.js';

const PERSIST_IDLE_MS = 800;
const PRESS_MOST_MS = 10_000;       // a picture that comes later was asked for by something else
const ACTION_WINDOW_MS = 12_000;
const SKIP_CONTEXTS = 256;       // (as many as the meter's log keeps: vsync.js, `log`)
const EXTRA_ANOMALIES_MAX = 16;
const LAST_HIDDEN_KEY = 'orbiflow.lastHidden';
const TC_TABS = ['color', 'time', 'coupled'];   // (those of the card "Time + Color": tc-ui.js)
// What the page's tabs show: by the step that records a change, and its name in the snapshot. The first two open and close.
const OPENED = [['unfold', 'unfoldOpen'], ['zip', 'zipOpen']], CHANGED = [['tc', 'tc'], ['play-rate', 'rate'], ['play-dir', 'dir']];

const ownStorage = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const tryCall = (fn, fallback = null) => { if (typeof fn !== 'function') return fallback; try { return fn() ?? fallback; } catch { return fallback; } };
const textOf = (ask, most) => String(tryCall(ask, '') || '').slice(0, most);
const blank = (id) => typeof id !== 'string' || !id.trim();
const leastOf = (was, v) => (was === null ? v : Math.min(was, v)), mostOf = (was, v) => (was === null ? v : Math.max(was, v));
const showsPattern = (panes) => panes === 'pattern' || panes === 'both';
const showsGhosts = (gw) => Boolean(gw && gw.samples > 0 && (Number(gw.maxScore) || 0) >= GHOST_COUNTED);

// This browser's own id is kept in its storage; where that keeps nothing, in the tab's session or in the window's name.
function readWinNameDeviceId() {
  try {
    const wn = typeof window !== 'undefined' && typeof window.name === 'string' ? window.name : '';
    const m = /(?:^|;)orbiflow:devId=(dev_[a-zA-Z0-9_-]{6,40})(?:;|$)/.exec(wn);
    return m ? m[1] : '';
  } catch { return ''; }
}
function writeWinNameDeviceId(id) {
  try {
    const cur = typeof window.name === 'string' ? window.name : '';
    if (/(?:^|;)orbiflow:devId=/.test(cur)) window.name = cur.replace(/(^|;)orbiflow:devId=[^;]*/, `$1orbiflow:devId=${id}`);
    else if (cur.length < 256) window.name = `${cur && `${cur};`}orbiflow:devId=${id}`;
  } catch { /* ignore */ }
}
function ownDeviceId(storage, sStorage, tabToo) {
  let id = safeStorageGet(storage, SKIP_LOG_DEVICE_ID_KEY);
  if (blank(id) && tabToo) id = safeStorageGet(sStorage, SKIP_LOG_DEVICE_ID_KEY) || readWinNameDeviceId();
  if (blank(id)) id = 'dev_' + randomToken();
  if (!safeStorageSet(storage, SKIP_LOG_DEVICE_ID_KEY, id) && tabToo && !safeStorageSet(sStorage, SKIP_LOG_DEVICE_ID_KEY, id)) writeWinNameDeviceId(id);
  return id;
}

function differentView(a, b) {
  return a.sig !== b.sig || a.print !== b.print || a.chart !== b.chart || a.mode !== b.mode
    || a.jetsLook !== b.jetsLook || a.surfaceView !== b.surfaceView
    || (a.surfaceView && a.decomposing !== b.decomposing);
}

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

export function createSkipLogger(deps = {}) {
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const perfNow = typeof deps.perfNow === 'function' ? deps.perfNow : () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : now());
  const nav = deps.navigator !== undefined ? deps.navigator : (typeof navigator !== 'undefined' ? navigator : null);
  const loc = deps.location !== undefined ? deps.location : (typeof location !== 'undefined' ? location : null);
  const hostname = String(deps.hostname !== undefined ? deps.hostname : (loc?.hostname || ''));
  const protocol = String(deps.protocol !== undefined ? deps.protocol : (loc?.protocol || ''));
  const origin = String(deps.origin !== undefined ? deps.origin : (loc?.origin && loc.origin !== 'null' ? loc.origin : '') || '');
  const isWebdriver = deps.webdriver !== undefined ? !!deps.webdriver : isDriven(nav), attachLifecycle = deps.attachLifecycle !== false;
  const host = classifyHost(hostname, protocol), app = String(deps.app || 'orbiflow');
  const searchStr = deps.search !== undefined ? deps.search : (typeof loc?.search === 'string' ? loc.search : '');
  const hashStr = deps.hash !== undefined ? deps.hash : (typeof loc?.hash === 'string' ? loc.hash : '');
  let producer = episodeProducer(searchStr, hashStr, isWebdriver);
  const localOnly = producer !== 'human';
  const storage = localOnly ? null : (deps.storage !== undefined ? deps.storage : ownStorage());
  const given = (v, otherwise) => (Number.isFinite(v) ? v : otherwise);
  const flushDelayMs = given(deps.flushDelayMs, 5000);
  const idleFlushDelayMs = given(deps.idleFlushDelayMs, (host === 'spacesheep' ? 3500 : 4000));
  const visitDwellMs = Math.max(0, given(deps.visitDwellMs, attachLifecycle ? 2000 : 0));
  const persistIdleMs = given(deps.persistIdleMs, PERSIST_IDLE_MS);
  const maxEpisodeMs = given(deps.maxEpisodeMs, 60000);
  const smoothPeriodicMs = given(deps.smoothPeriodicMs, maxEpisodeMs);
  const maxConsecutiveSmoothPeriodic = given(deps.maxConsecutiveSmoothPeriodic, 2);
  const batchDelayMs = Math.max(0, given(deps.batchDelayMs, typeof deps.send === 'function' ? 0 : (host === 'spacesheep' ? 5000 : 4000)));
  const batchMaxItems = Math.max(1, given(deps.batchMaxItems, 5)), batchMaxBytes = Math.max(1024, given(deps.batchMaxBytes, 28000));
  const maxEntries = Math.min(SKIP_LOG_MAX_ENTRIES, Math.max(1, given(deps.maxEntries, SKIP_LOG_MAX_ENTRIES)));
  const defaultEndpoint = normalizeEndpoint(deps.defaultEndpoint || '');

  let paused = !!deps.paused, idleSleeping = false, lastActivityAt = now();
  const transport = createTelemetryTransport({
    storage, maxEntries, defaultEndpoint, searchStr, hashStr, hostname, isWebdriver, persistIdleMs,
    batchDelayMs, batchMaxItems, batchMaxBytes, now, getLastActivityAt: () => lastActivityAt, isPaused: () => paused,
    customSend: deps.send, fetchFn: deps.fetch, sendBeaconFn: deps.sendBeacon, random: deps.random,
    onHistoryDue: deps.onHistoryDue, requestTimeoutMs: deps.requestTimeoutMs, backoffBaseMs: deps.backoffBaseMs, backoffMaxMs: deps.backoffMaxMs,
  });

  let sStorage = null;
  if (!localOnly) {
    if (deps.sessionStorage !== undefined) sStorage = deps.sessionStorage;
    else { try { sStorage = typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { sStorage = null; } }
  }

  const deviceId = ownDeviceId(storage, sStorage, !localOnly && (deps.sessionStorage !== undefined || typeof window !== 'undefined'));
  const sessionId = 'ses_' + randomToken();

  let deviceName = '';
  const paramDev = readParam('device', searchStr, hashStr);
  if (paramDev !== null) setDeviceName(/^(off|none|clear)$/i.test(paramDev) ? '' : paramDev);
  else deviceName = String(safeStorageGet(storage, SKIP_LOG_DEVICE_NAME_KEY) || deps.deviceName || '').slice(0, 64);
  function setDeviceName(name) {
    deviceName = typeof name === 'string' ? name.trim().slice(0, 64) : '';
    safeStorageSet(storage, SKIP_LOG_DEVICE_NAME_KEY, deviceName || null);
    return deviceName;
  }

  let reports = transport.loadStoredReports();
  let episodeSeq = 0;
  const sealedJsonByEntry = new WeakMap();
  let lastReportedSyncGen = null, lastReportedAccount = null, heldAccount = null, lastReportedFrames = 0, lastReportedSkips = 0, lastReportedLostRefreshes = 0, lastReportedSlowFrames = 0;
  let lastReportedHitches = 0, lastReportedOnsetSkips = 0, lastReportedWebkitBegunLate = 0;
  let lastReportedSyncSerial = -1, lastReportedSyncEventSeq = 0, lastReportedCounts = null, lastReportedUncounted = null;
  let lastReportedCauseCounts = {};
  let lastReportedFidGen = null, lastReportedPops = 0, lastReportedBlankFrames = 0, lastReportedBlankProbes = 0, lastReportedReadbacks = 0;
  let lastReportedAnomalies = 0;
  let lastReportedGhostGen = null, lastReportedGhostSerial = -1, lastReportedGhostFidFrames = 0, lastReportedGhostFidGen = null;
  const eventCursor = ringCursor('first'), slowCursor = ringCursor('frame');
  const popCursor = ringCursor('seq'), nearCursor = ringCursor('seq'), anomCursor = ringCursor('seq');
  const epPendingSkipEvents = [], epPendingSlowFrames = [];

  let episodeStartMs = now(), episodeStartPerfMs = perfNow(), episodeStartHash = safeGetAddressHash();
  const loadContext = createLoadContext({
    nav, now: perfNow,
    win: attachLifecycle && typeof window !== 'undefined' ? window : null,
    doc: typeof document !== 'undefined' ? document : null,
  });
  let longTaskSupported = false, longTaskTotalMs = 0, taskObserver = null;
  const isHidden = () => typeof document !== 'undefined' &&
    (document.hidden || document.visibilityState === 'hidden');
  let foregroundSince = isHidden() || paused ? Infinity : episodeStartPerfMs;
  let hiddenHere = null;
  let currentView = null, currentUiState = null, flushTimer = null, visitTimer = null, periodicTimer = null, due = null;
  const idleTimer = quietTimer(idleFlushDelayMs, () => reportSoon('idle'));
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
  const zoom = zoomWindow();
  let paintStartStrokes = 0;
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
  let firstInteractionPending = true, firstInteraction = null;     // a view's first input, until the report that has it
  let tabReturnPendingPerf = 0, tabReturnStartFrames = 0, episodeTabReturnMs = null, pendingBootTabReturnStep = null;
  // How long a press held the page, one of a tab, of a key of the bar or of a surface in the catalog (skip-log-capture.js): the longest of the episode, of the click's own time in the page, which the browser says, and of
  // the time from the press to the first picture that shows what it asked for. Chrome's long tasks begin at 50 ms, and of a click under that nothing had told.
  let press = null, awaitsPicture = false, episodePressMs = null, episodePressToPictureMs = null;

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
  const readSyncCursor = () => tryCall(deps.getSyncCursor);
  const readEpisodeLatency = (arg) => tryCall(() => deps.getEpisodeLatency?.(arg));
  const currentSyncFrames = () => {
    const cur = readSyncCursor();
    return cur && Number.isFinite(cur.frames) ? cur.frames : Number(tryCall(deps.getSync)?.frames) || 0;
  };
  const nextInputSeq = () => (++inputSeq);
  const getPaneDrawSerial = (pane = 'pattern') => paneDrawSerial[pane] || 0;

  function noteInteractionStart(op, target = '', startPerfT = null, seq = 0, startFrames = null) {
    if (!firstInteractionPending || !INTERACTION_ACTIONS.has(op)) return;
    firstInteractionPending = false;
    firstInteraction = {
      ...noWait(), startPerfT: Number.isFinite(startPerfT) ? startPerfT : perfNow(), target: paneForAction(op, target),
      inputSeq: seq > 0 ? seq : nextInputSeq(), startFrames: Number.isFinite(startFrames) ? startFrames : currentSyncFrames(),
    };
  }

  function noteInteractionCancelled(seq) {
    if (firstInteraction?.inputSeq !== seq || firstInteraction.firstFrameMs !== null) return;
    firstInteraction.cancelled = true;
    firstInteraction.firstDrawMissingReason = 'pointer-cancelled';
  }

  function beginTabReturn() {
    tabReturnPendingPerf = perfNow(); tabReturnStartFrames = currentSyncFrames(); episodeTabReturnMs = null;
    awaitsPicture = true;
  }
  function noteTabReturnDraw(ptNow) {
    episodeTabReturnMs = Math.max(0, ptNow - tabReturnPendingPerf);
    tabReturnPendingPerf = 0;
  }
  /** A press at the time `at` of the browser's clock (null: it gives none, and nothing is told of the press). */
  function notePress(at) { if (at !== null) { press = { at, seq: inputSeq, waits: true }; awaitsPicture = true; } }
  /** The first picture has been drawn since somebody waited for one: since he came back to the page, or since a press. */
  function noteAwaited(pane, ptNow) {
    if (tabReturnPendingPerf > 0) noteTabReturnDraw(ptNow);
    awaitsPicture = !!press?.waits;
    if (!awaitsPicture) return;
    // (the Pattern goes on under the tab of a Surface that is still to come: that is not the picture that was asked for)
    const panes = readPanes(), ms = ptNow - press.at;
    if (!(ms > 0) || (pane && /^(?:pattern|surface)$/.test(panes) && pane !== panes)) return;
    awaitsPicture = press.waits = false;
    if (press.seq === inputSeq && ms <= PRESS_MOST_MS) episodePressToPictureMs = Math.max(episodePressToPictureMs ?? 0, ms);      // (another hand's picture, else)
  }
  /** The browser tells of an event (Event Timing): was it the click of that press? */
  function notePressTime({ name, startTime, processingStart, processingEnd }) {
    if (name === 'click' && press && Math.abs(startTime - press.at) < 1 && processingEnd >= processingStart) episodePressMs = Math.max(episodePressMs ?? 0, processingEnd - processingStart);
  }
  function sayTabReturn(reload, hiddenMs, prev) {
    tryCall(() => deps.onTabReturn?.({ kind: reload ? 'tab-return-reload' : 'tab-return', reload, hiddenMs, prevSig: prev.sig || '', prevPrint: prev.print || '' }));
  }

  function applyStageToPending(stage, pane, consumedInputSeq, ptNow, drawnPerfT = NaN) {
    gestureCapture.onPaneStage(stage, pane, consumedInputSeq, ptNow, drawnPerfT);
    if (openSwipe) noteStage(openSwipe, stage, pane, consumedInputSeq, ptNow, drawnPerfT);
    if (firstInteraction) noteStage(firstInteraction, stage, pane, consumedInputSeq, ptNow, drawnPerfT);
    if (stage === 'draw' && awaitsPicture) noteAwaited(pane, ptNow);
  }

  function samplePendingLatencies(ptNow = perfNow()) {
    if (totalDrawSerial > 0) return;
    const needWheel = gestureCapture.hasPendingWheelLatency();
    const needPtr = gestureCapture.hasPendingPointerLatency();
    const needOpen = openSwipe && awaitsDraw(openSwipe), needFirst = firstInteraction && awaitsDraw(firstInteraction);
    const needTab = tabReturnPendingPerf > 0;
    if (!needWheel && !needPtr && !needOpen && !needFirst && !needTab) return;
    const framesNow = currentSyncFrames();
    if (needWheel) gestureCapture.sampleWheelLatency(framesNow, ptNow);
    if (needPtr) gestureCapture.sampleActivePointersByFrames(framesNow, ptNow);
    if (needOpen) noteDrawByFrames(openSwipe, framesNow, ptNow);
    if (needFirst) noteDrawByFrames(firstInteraction, framesNow, ptNow);
    if (needTab && framesNow > tabReturnStartFrames) noteTabReturnDraw(ptNow);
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

  const snapshotUiState = () => uiStateOf(tryCall(deps.getUiState), episodeNoopClicks);
  const snapshotPaintState = (force = false) => paintStateOf(tryCall(deps.getPaintState), paintStartStrokes, force);

  function getDevice() {
    if (!cachedDevice) cachedDevice = collectDeviceInfo(deps, uaHints);
    else if (typeof deps.getGpuRenderer === 'function' && !(cachedDevice.gpuRenderer || cachedDevice.gpu)) {
      const gpu = textOf(deps.getGpuRenderer, 120);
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
      ((step.op === 'drag' || step.op === 'surface-drag' || step.op === 'play') && Number.isFinite(step.actualMs)))
      || openMotions.some(step => Number.isFinite(step.actualMs));
  }

  const getGhostCursor = () => {
    const gw0 = tryCall(() => deps.getGhostWindowMax?.({ serial: Infinity, peek: true }));
    if (!gw0 || !Number.isFinite(gw0.serial)) return null;
    return { serial: gw0.serial, generation: Number.isFinite(gw0.generation) ? gw0.generation : null };
  };

  function flushZoomBatch() {
    zoomBatchTimer.cancel();
    if (!zoomBatch) return;
    const b = zoomBatch; zoomBatch = null;
    if (!Number.isFinite(b.from) || !Number.isFinite(b.to) || Math.abs(b.to - b.from) < 1e-3) return;
    const step = formatUiEventStep('zoom-pinch', { from: round2(b.from), to: round2(b.to), dt: wholeMs(b.lastAt - b.t0), x: b.x, y: b.y }, b.t0, episodeStartMs);
    // The paired inputs themselves cause this zoom, including inertia.
    // Keep the summary but never drive the gesture twice on replay.
    if (b.touchPair) step.touchPair = b.touchPair;
    pushTrace(step);
  }

  function flushViscBatch() {
    viscBatchTimer.cancel();
    if (!viscBatch) return;
    const b = viscBatch; viscBatch = null;
    pushTrace(formatUiEventStep('visc', { from: round3(b.from), to: round3(b.to), dt: wholeMs(b.lastAt - b.t0) }, b.t0, episodeStartMs));
  }

  function scheduleVisitBreadcrumb() {
    if (idleSleeping || visitDwellMs <= 0 || visitLoggedForView) return;
    if (visitTimer !== null) clearTimeout(visitTimer);
    visitTimer = setTimeout(() => { visitTimer = null; if (!visitLoggedForView) reportSoon('visit'); }, visitDwellMs);
    visitTimer?.unref?.();
  }

  function hasDrawGap(frames) {
    return frames > 0 && readEpisodeLatency({ reset: false, countsOnly: true })?.verySlowFrames > 0;
  }

  // A window too short to report otherwise can hold a stall, a slow frame or a late start. (Both questions are always asked.)
  function hasSlowMoment(frames) {
    const lat = readEpisodeLatency({ reset: false }), wm = readSyncWindow(true), reads = (o, key) => Number(o?.[key]) || 0;
    return (frames > 0 && lat?.verySlowFrames > 0) || reads(lat, 'maxStallMs') >= 250 || reads(lat, 'worstMs') >= 80
      || reads(wm, 'workMaxMs') >= 60 || reads(wm, 'freezeMaxMs') >= 250 || reads(wm, 'onsetSkips') > 0 || reads(wm, 'webkitBegunLate') > 0;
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
    const reset = newSeries(st?.generation, lastReportedSyncGen);
    return st?.hitches > (reset ? 0 : lastReportedHitches) ||
      st?.onsetSkips > (reset ? 0 : lastReportedOnsetSkips) ||
      st?.webkitBegunLate > (reset ? 0 : lastReportedWebkitBegunLate);
  }

  // What the detectors beside the trackers saw, and the long tasks: of one window alone.
  function resetDetectors() {
    deps.panDrift?.reset();
    deps.releaseTurn?.reset();
    deps.ringWrap?.reset();
    deps.riemannPole?.reset();
    deps.unfoldSeams?.reset();
    deps.jetMotion?.reset();
    longTaskTotalMs = 0;
  }

  function maybeResetIdleEpisodeStart(tNow, { allowDropSubThresholdFrames = false } = {}) {
    const cur = readSyncCursor();
    const st = cur || tryCall(deps.getSync);
    const curFrames = st ? (Number(st.frames) || 0) : lastReportedFrames;
    const deltaF = grownBy(curFrames, lastReportedFrames);
    const deltaSk = grownBy(st ? (Number(st.skips) || 0) : lastReportedSkips, lastReportedSkips);
    const fid = snapshotFidelity();
    const deltaPo = grownBy(fid ? (Number(fid.pops) || 0) : lastReportedPops, lastReportedPops);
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
        readEpisodeLatency({ reset: true, endView: true });
        deps.resetPresentation?.();
      }
      episodeStartMs = tNow;
      episodeStartPerfMs = perfNow();
      loadContext.reset(episodeStartPerfMs);
      // Quiet frames before this new start cannot supply the next image.
      resetPaneWindow();
      deps.resetImageWindow?.();
      deps.resetSkipMeterWindow?.();
      resetDetectors();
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

  // The tracker evicts the oldest entry after 24 anomalies. A full ring
  // can change while its length stays constant, even with zero new draws.
  function foldEvidence(fid, view, panes) {
    if (!fid?.uhpFold || view?.chart !== 'uhp' || !engineDraws(view.print) || !showsPattern(panes)) return null;
    return readUhpFold(fid.uhpFold);
  }

  // (what Unfold has laid open has the pattern's own hand, and the reading is of the picture in sight: scene-meters.js, watchRelease)
  function releaseEvidence(frames, view, panes = measuredPanes ?? startPanes) {
    if (!(frames > 0) || !(showsPattern(panes) || (panes === 'surface' && view?.mode === 'unfold'))) return null;
    return readReleaseTurn(deps.releaseTurn?.snapshot());
  }

  function wrapEvidence(frames, view, panes = measuredPanes ?? startPanes) {
    if (!(frames > 0) || !showsPattern(panes)) return null;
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
      turn = releaseEvidence(frames, view), wrap = wrapEvidence(frames, view), seams = seamEvidence(view),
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
  const readFluidMotion = () => tryCall(deps.getFluidMotion ?? deps.getFluidStats);
  const snapshotFramePhase = () => tryCall(deps.getFramePhase);

  function sampleGpuMetrics(gm = tryCall(deps.getGpuMetrics)) {
    return gpu.sample(gm, viewSwitchedSinceInit);
  }

  function sampleSwipeRuntime(sw, ptNow) {
    const fl = sw.surrogate ? null : readFluidMotion();
    if (totalDrawSerial === 0 && awaitsDraw(sw)) noteDrawByFrames(sw, currentSyncFrames(), ptNow);
    if (typeof deps.getGhostWindowMax !== 'function') {
      const fid = snapshotFidelity();
      const gScore = Number(fid?.ghost?.score) || 0, gMaxNow = ghostMaxOf(fid);
      const gFrDelta = wholeCount((Number(fid?.ghost?.ghostFrames) || 0) - sw.startGhostFrames);
      if (gScore > sw.ghostMax) sw.ghostMax = gScore;
      if (gMaxNow > sw.startGhostMax && gMaxNow > sw.ghostMax) sw.ghostMax = gMaxNow;
      if (gFrDelta > sw.ghostFrames) sw.ghostFrames = gFrDelta;
    }
    if (fl && (fl.swipeSurrogateActive || (Number(fl.swipeSurrogateFrames) || 0) > sw.startSurrogateFrames)) sw.surrogate = true;
  }

  function finalizeOpenSwipe(closeT, stOverride) {
    if (!openSwipe) return;
    const sw = openSwipe; openSwipe = null;
    const cur = stOverride || readSyncCursor();
    let st = stOverride || (cur ? null : tryCall(deps.getSync));
    const fid = snapshotFidelity();
    sampleSwipeRuntime(sw, perfNow());
    if (sw.startGhostCursor !== null) {
      const since = typeof sw.startGhostCursor === 'object' ? sw.startGhostCursor : { serial: sw.startGhostCursor };
      const gw = tryCall(() => deps.getGhostWindowMax({ ...since, peek: true }));
      if (gw && gw.samples > 0) {
        const gwMax = Number(gw.maxScore) || 0, gwFrames = wholeCount(gw.ghostFrames);
        if (gwMax > sw.ghostMax) sw.ghostMax = gwMax;
        if (gwFrames > sw.ghostFrames) sw.ghostFrames = gwFrames;
      }
    }
    const counts = countsSince(sw, cur, st, fid, resolution.count);
    if (!st && counts.skips > 0) st = tryCall(deps.getSync);
    let handedMaxMs = latestHandover(st, sw, counts.frames, episodeStartMs, episodeStartPerfMs);
    for (const sf of (Array.isArray(st?.slowFrames) ? st.slowFrames : [])) {
      if (!sf || (sf.at !== undefined && relMsFromEventTime(sf.at, episodeStartMs, episodeStartPerfMs) < sw.startRelMs)) continue;
      const sms = Number(sf.ms ?? 0);
      if (Number.isFinite(sms) && sms > handedMaxMs && sf.frame > sw.startFrames) handedMaxMs = sms;
    }
    if (handedMaxMs === 0 && counts.frames > 0) {
      const usual = Number(handoverOf(st)?.usual ?? 0);
      if (Number.isFinite(usual) && usual > 0) handedMaxMs = usual;
    }
    if (episodeSwipes.length < MAX_SWIPES_PER_EPISODE) {
      episodeSwipes.push(formatSwipeEntry(sw, {
        ...counts, coastMs: Math.min(3000, wholeMs(closeT - sw.upT)),
        firstFrameMs: sw.firstFrameMs,
        inputToHandoffMs: sw.inputToHandoffMs,
        inputToShownMs: sw.inputToShownMs,
        firstDrawMissingReason: whyNoDraw(sw),
        cancelled: sw.cancelled,
        handedMaxMs,
        surrogate: sw.surrogate,
      }));
    }
  }

  // Since the last report. A first question has no generation to give, and then the window takes the bare serial.
  function readSyncWindow(peek) {
    const since = lastReportedSyncGen !== null
      ? { generation: lastReportedSyncGen, serial: lastReportedSyncSerial, eventSeq: lastReportedSyncEventSeq, ...(peek && { peek }) }
      : (peek ? { serial: lastReportedSyncSerial, peek } : lastReportedSyncSerial);
    return tryCall(() => deps.getSyncWindowMax?.(since));
  }
  function readGhosts(fid, peek) {
    if (typeof deps.getGhostWindowMax !== 'function') return readGhostFallbackWindow(fid);
    const since = lastReportedGhostGen !== null
      ? { serial: lastReportedGhostSerial, generation: lastReportedGhostGen, ...(peek && { peek }) }
      : (peek ? { serial: lastReportedGhostSerial, peek } : lastReportedGhostSerial);
    return tryCall(() => deps.getGhostWindowMax(since));
  }

  const noGhosts = () => ({ serial: lastReportedGhostSerial, samples: 0, ghostFrames: 0, maxScore: null, grade: 'none' });
  function readGhostFallbackWindow(fid) {
    if (!fid?.ghost) return null;
    const fGen = ghostGenOf(fid);
    const deltaFrames = grownBy(wholeCount(fid.ghost.ghostFrames), lastReportedGhostFidFrames, newSeries(fGen, lastReportedGhostFidGen));
    if (deltaFrames === 0) return noGhosts();
    const score = Math.max(Number(fid.ghost.score) || 0, ghostMaxOf(fid));
    return {
      serial: Number.isFinite(fid.ghost.serial) ? fid.ghost.serial : lastReportedGhostSerial,
      generation: fGen,
      samples: deltaFrames,
      ghostFrames: deltaFrames,
      maxScore: score,
      grade: fid.ghost.grade || ghostGradeOf(score),
      stepPx: Number(fid.ghost.stepPx) || 0,
      copies: Number(fid.ghost.copies) || 1,
      mprtBlurPx: Number(fid.ghost.mprtBlurPx) || 0,
      scrollVelPx: Number(fid.ghost.scrollVelPx) || 0,
      shutterCoveredPct: Number.isFinite(fid.ghost.shutterCoveredPct) ? Math.round(fid.ghost.shutterCoveredPct) : 100,
    };
  }

  function readTrackedSnapshot(view = currentView) {
    const rawUi = tryCall(deps.getOpenNow ?? deps.getUiState);
    const curHash = safeGetAddressHash();
    const p = readParam('p', '', curHash) || '';
    const c = readParam('c', '', curHash) || '';
    return {
      sig: String(view?.sig || ''),
      unfoldOpen: !!rawUi?.unfoldOpen,
      zipOpen: !!rawUi?.zipOpen,
      tc: readParam('tc', '', curHash) || (rawUi?.tcOpen ? 'open' : ''),
      rate: readParam('rate', '', curHash) || String(rawUi?.playRate ?? ''),
      dir: readParam('dir', '', curHash) || String(rawUi?.playDir ?? ''),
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
    for (const [op, key] of OPENED) if (prevTracked[key] !== next[key]) {
      const to = next[key] ? 'open' : 'close';
      if (!(lastStep?.op === op && lastStep.to === to)) emit(op, { to });
    }
    for (const [op, key] of CHANGED) if (prevTracked[key] !== next[key]) emit(op, { from: prevTracked[key], to: next[key] });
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

  function syncCursors(st, fid) {
    if (st) {
      if (Number.isFinite(st.generation)) lastReportedSyncGen = st.generation;
      if (Number.isFinite(st.account)) lastReportedAccount = heldAccount = st.account;
      lastReportedSkips = Number(st.skips) || 0;
      lastReportedFrames = Number(st.frames) || 0;
      lastReportedLostRefreshes = Number(st.lostRefreshes) || 0;
      lastReportedOnsetSkips = Number(st.onsetSkips) || 0;
      lastReportedHitches = Number(st.hitches) || 0;
      lastReportedWebkitBegunLate = Number(st.webkitBegunLate) || 0;
      lastReportedCounts = formatSkipAccount(st).counts; lastReportedUncounted = formatUncounted(st).counts;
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
      lastReportedGhostFidFrames = wholeCount(fid.ghost?.ghostFrames);
      if (Number.isFinite(fid.ghostGeneration)) lastReportedGhostFidGen = fid.ghostGeneration;
    }
    epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    const gw = tryCall(() => deps.getGhostWindowMax?.(Infinity));
    if (gw && Number.isFinite(gw.serial)) {
      lastReportedGhostSerial = gw.serial;
      if (Number.isFinite(gw.generation)) lastReportedGhostGen = gw.generation;
    }
    const wm = tryCall(() => deps.getSyncWindowMax?.(Infinity));
    if (wm && Number.isFinite(wm.serial)) {
      lastReportedSyncSerial = wm.serial;
      if (Number.isFinite(wm.generation)) lastReportedSyncGen = wm.generation;
      if (Number.isFinite(wm.eventSeq)) lastReportedSyncEventSeq = wm.eventSeq;
    }
  }

  // The skips' account can begin again, by the screen's own rate (vsync.js, onScreen): the events held back from the one
  // before are of no count then.
  function followAccount(st) {
    if (newSeries(st?.account, heldAccount)) { epPendingSkipEvents.length = 0; resetRingCursor(eventCursor); }
    if (Number.isFinite(st?.account)) heldAccount = st.account;
  }

  // Nothing reported yet: of the skips' account, of the whole sync meter, of the fidelity tracker.
  function forgetAccount() {
    lastReportedSkips = lastReportedLostRefreshes = lastReportedSyncEventSeq = 0;
    lastReportedCauseCounts = {}; lastReportedCounts = null;
    resetRingCursor(eventCursor);
    epPendingSkipEvents.length = 0;
  }
  function forgetSync() {
    forgetAccount();
    lastReportedFrames = lastReportedSlowFrames = lastReportedOnsetSkips = lastReportedHitches = lastReportedWebkitBegunLate = 0;
    lastReportedSyncSerial = -1; lastReportedUncounted = null;
    resetRingCursor(slowCursor);
    epPendingSlowFrames.length = 0;
  }
  function forgetFidelity() {
    lastReportedPops = lastReportedReadbacks = lastReportedBlankFrames = lastReportedBlankProbes = lastReportedAnomalies = 0;
    resetRingCursor(popCursor); resetRingCursor(nearCursor); resetRingCursor(anomCursor);
  }

  // A meter that began again since the last report, whole or in one of its counts, is read from nothing there. `rewindSync`
  // answers whether the skips' account did.
  function rewindSync({ syncGen, account, totalFrames, totalSkips }) {
    const syncReset = newSeries(syncGen, lastReportedSyncGen) || totalFrames < lastReportedFrames;
    const skipReset = syncReset || totalSkips < lastReportedSkips || newSeries(account, lastReportedAccount);
    if (syncReset) forgetSync();
    else if (skipReset) forgetAccount();      // (it began again by the screen's own rate; its frames go on)
    return skipReset;
  }
  function rewindFidelity({ fidGen, totalPops, totalReadbacks, totalBlankFrames, totalAnomalies, totalBlankProbes }) {
    if (newSeries(fidGen, lastReportedFidGen)) { forgetFidelity(); return; }
    if (totalPops < lastReportedPops) { lastReportedPops = 0; resetRingCursor(popCursor); resetRingCursor(nearCursor); }
    if (totalReadbacks < lastReportedReadbacks) lastReportedReadbacks = 0;
    if (totalBlankFrames < lastReportedBlankFrames) lastReportedBlankFrames = 0;
    if (totalAnomalies < lastReportedAnomalies) lastReportedAnomalies = 0;
    if (totalBlankProbes !== null && totalBlankProbes < lastReportedBlankProbes) lastReportedBlankProbes = 0;
  }

  /** Where the reports have read to, in the meters' own counts. */
  const cursorMarks = () => ({
    syncGen: lastReportedSyncGen, frames: lastReportedFrames, skips: lastReportedSkips, syncSerial: lastReportedSyncSerial, eventSeq: lastReportedSyncEventSeq,
    ghostGen: lastReportedGhostGen, ghostSerial: lastReportedGhostSerial,
    fidGen: lastReportedFidGen, pops: lastReportedPops, blankFrames: lastReportedBlankFrames, blankProbes: lastReportedBlankProbes,
  });

  // `wm` and `gw` are the windows of the sync meter and of the ghosts that the report has read.
  function advanceCursors(st, syncTotals, wm, fid, fidTotals, gw) {
    const { syncGen, account, totalFrames, totalSkips, totalLostRefreshes, totalOnsetSkips, totalWebkitBegunLate, totalSlowFrames } = syncTotals;
    if (syncGen !== null) lastReportedSyncGen = syncGen;
    else if (wm && Number.isFinite(wm.generation)) lastReportedSyncGen = wm.generation;
    lastReportedAccount = account;
    if (Number.isFinite(wm?.serial)) lastReportedSyncSerial = wm.serial;
    lastReportedSyncEventSeq = [wm?.eventSeq, st.eventSeq].find(Number.isFinite) ?? lastReportedSyncEventSeq;
    lastReportedSkips = totalSkips;
    lastReportedFrames = totalFrames;
    if (totalSlowFrames !== null) lastReportedSlowFrames = totalSlowFrames;
    lastReportedOnsetSkips = totalOnsetSkips;
    lastReportedWebkitBegunLate = totalWebkitBegunLate;
    lastReportedHitches = Number(st.hitches) || 0;
    if (totalLostRefreshes !== null) lastReportedLostRefreshes = totalLostRefreshes;
    if (st.causeCounts && typeof st.causeCounts === 'object') lastReportedCauseCounts = { ...st.causeCounts };

    if (fidTotals.fidGen !== null) lastReportedFidGen = fidTotals.fidGen;
    lastReportedPops = fidTotals.totalPops;
    lastReportedReadbacks = fidTotals.totalReadbacks;
    lastReportedBlankFrames = fidTotals.totalBlankFrames;
    lastReportedAnomalies = fidTotals.totalAnomalies;
    if (fidTotals.totalBlankProbes !== null) lastReportedBlankProbes = fidTotals.totalBlankProbes;

    if (Number.isFinite(gw?.serial)) lastReportedGhostSerial = gw.serial;
    if (Number.isFinite(gw?.generation)) lastReportedGhostGen = gw.generation;
    if (fid?.ghost) {
      lastReportedGhostFidFrames = wholeCount(fid.ghost.ghostFrames);
      if (Number.isFinite(fid.ghostGeneration)) lastReportedGhostFidGen = fid.ghostGeneration;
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
    resetDetectors();
    resolution = resolutionWindow();
    episodeTrace.length = episodeSwipes.length = recentActions.length = episodeTierEvents.length = episodeJsErrorMsgs.length = episodeExtraAnomalies.length = epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    openSwipe = null;
    const vNow = snapshotView();
    episodeTierMin = episodeTierMax = vNow.tier;
    episodeWorstGrade = 'sharp'; episodeWorstPpt = null;
    episodeViewSwitchMs = episodeLongTasks = episodeMaxLongTaskMs = episodeJsErrors = episodeNoopClicks = 0;
    firstInteraction = episodeTabReturnMs = episodePressMs = episodePressToPictureMs = null;
    hasUiEventInEpisode = hasPlayControl = false;
    zoom.reset(readCurrentZoom(vNow.zoom));
    paintStartStrokes = Number(tryCall(deps.getPaintState)?.strokes) || 0;
    gpu.reset();
    skipContextMap.clear();
  }

  function clearTimers() {
    due = null;
    if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
    idleTimer.cancel();
    if (visitTimer !== null) { clearTimeout(visitTimer); visitTimer = null; }
  }
  function stopPeriodic() {
    if (periodicTimer !== null) { clearTimeout(periodicTimer); periodicTimer = null; }
  }

  // A report is one piece of work, 3 to 17 ms of the page's thread, and a timer comes at any moment of a frame: on his Pixel
  // one such report in six cost a picture, on visitors' devices one in twelve (the telemetry of 12 to 23 Dec 2026). So a timer
  // only says that one is due, and the page has it made right after a picture, when the next is furthest off (report, below),
  // and a second later at the latest (loop.js, afterPicture).
  function reportSoon(reason) {
    if (typeof deps.onReportDue !== 'function' || isHidden()) { flush(reason); return; }
    due = reason;
    deps.onReportDue();
  }
  /** The page has a moment: the report that is due is made, unless one was made meanwhile. */
  const report = () => (due === null ? null : flush(due));

  function armPeriodic() {
    if (idleSleeping || periodicTimer !== null || maxEpisodeMs <= 0 || !attachLifecycle) return;
    periodicTimer = setTimeout(() => {
      periodicTimer = null;
      if (idleSleeping) return;
      const st = readSyncCursor() || deps.getSync?.();
      if (!st) return;
      const fid = snapshotFidelity(), frames = Number(st.frames) || 0, skips = Number(st.skips) || 0, popsNow = Number(fid?.pops) || 0;
      const syncGenReset = newSeries(st.generation, lastReportedSyncGen), fidGenReset = newSeries(fid?.generation, lastReportedFidGen);
      const deltaFrames = grownBy(frames, lastReportedFrames, syncGenReset);
      const deltaSkips = grownBy(skips, lastReportedSkips, syncGenReset);
      const deltaPops = grownBy(popsNow, lastReportedPops, fidGenReset);
      const hasEvidence = hasPendingVisualEvidence(fid, deltaFrames, fidGenReset);
      const hasGhosting = showsGhosts(readGhosts(fid, true));
      if (deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasEvidence || episodeSwipes.length > 0 || hasGhosting || hasTimingIssue(st) || hasDrawGap(deltaFrames) || pendingPresentationIssue() || hasCounterCompletion()) {
        consecutiveSmoothPeriodic = 0; reportSoon('periodic');
      } else if (deltaFrames >= 60) {
        const uiSnap = snapshotUiState();
        const isAttendedNow = (uiSnap?.focused !== false) || (now() - lastActivityAt < 60_000);
        const backoffInterval = isAttendedNow ? Math.min(60000, smoothPeriodicMs) : Math.max(smoothPeriodicMs * 3, 180000);
        const smoothInterval = consecutiveSmoothPeriodic < maxConsecutiveSmoothPeriodic ? smoothPeriodicMs : backoffInterval;
        if (now() - episodeStartMs >= smoothInterval * 0.85) { consecutiveSmoothPeriodic += 1; reportSoon('periodic'); }
      }
      if (snapshotView().playing || deltaFrames > 0) armPeriodic();
    }, maxEpisodeMs);
    periodicTimer?.unref?.();
  }

  function flush(reason = 'auto', viewOverride = null) {
    if (idleSleeping) return null;
    clearTimers();
    const leaving = reason === 'hidden' || reason === 'pagehide';
    if (leaving) gestureCapture.resetCameraStart();
    takeLongTasks();
    const st = typeof deps.getSync === 'function' ? deps.getSync() : null;
    gestureCapture.flushWheelBatch(st);
    gestureCapture.flushSlideBatch();
    flushZoomBatch();
    flushViscBatch();
    finalizeOpenSwipe(now(), st);
    syncTrackedUiChanges({ fromFlush: true, view: viewOverride || currentView });
    if (!st) return null;

    followAccount(st);
    const syncTotals = syncTotalsOf(st), skipReset = rewindSync(syncTotals);
    const { hasExplicitFrames, totalFrames, totalSkips, totalLostRefreshes, totalOnsetSkips, totalWebkitBegunLate, totalSlowFrames } = syncTotals;
    const fid = snapshotFidelity();
    updateEpisodeFidelityExtremes(fid);
    const fidTotals = fidelityTotalsOf(fid), { totalPops, totalReadbacks, totalBlankFrames, totalAnomalies, totalBlankProbes } = fidTotals;
    if (fid) rewindFidelity(fidTotals);
    const from = cursorMarks();
    const gw = readGhosts(fid, false), hasGhosting = showsGhosts(gw);

    const deltaSkips = Math.max(0, totalSkips - lastReportedSkips), deltaFrames = Math.max(0, totalFrames - lastReportedFrames), deltaPops = Math.max(0, totalPops - lastReportedPops);
    const tNow = now(), liveView = snapshotView(), view = viewOverride || liveView;
    currentView = liveView;
    zoom.note(readCurrentZoom(view.zoom));
    const actions = activeActionsList(tNow, view);
    // Snapshot without consuming. A short or empty flush may still
    // decline to seal the episode, leaving this contact replayable.
    const openMotions = gestureCapture.openPointerMotions();
    for (const step of openMotions) if (!actions.includes(step.kind)) actions.push(step.kind);
    const hasActionsOrTrace = actions.length > 0 || episodeTrace.length > 0 || episodeSwipes.length > 0 || episodeTierEvents.length > 0 || deltaPops > 0;
    // The live UI can already show the next view when leaving a tab.
    const visiblePanes = measuredPanes ?? (viewOverride ? startPanes : readPanes());
    const turn = releaseEvidence(deltaFrames, view, visiblePanes);
    const wrap = wrapEvidence(deltaFrames, view, visiblePanes);
    const seams = seamEvidence(view);
    const pole = poleEvidence(view, deltaFrames, visiblePanes);
    const hasEvidence = hasPendingVisualEvidence(fid, deltaFrames, false, view, turn, wrap, seams, pole);
    const presentation = deps.getPresentation?.(episodeStartPerfMs);
    const skipMeter = tryCall(deps.getSkipMeter);
    const keepCounterWait = !viewOverride && !skipReset && !paused && !isHidden() &&
      (!boundView || !differentView(boundView, liveView)) &&
      ['auto', 'manual', 'periodic', 'burst', 'idle', 'visit', 'marker'].includes(reason);
    const allowStaticVisit = reason === 'visit' || hasUiEventInEpisode || episodeJsErrors > 0 || (leaving && !visitLoggedForView && Math.max(0, tNow - episodeStartMs) >= 1200);
    // Too little happened to report, unless something in it was slow.
    const mayPass = reason !== 'marker' && !allowStaticVisit && (deltaFrames === 0 || (deltaFrames < 10 && !hasActionsOrTrace));
    const hasAnyIssueOrSwipe = deltaSkips > 0 || deltaPops > 0 || episodeTierEvents.length > 0 || hasEvidence
      || episodeSwipes.length > 0 || hasGhosting || hasTimingIssue(st) || measuredMovement(openMotions)
      || hasPresentationIssue(presentation) || skipMeter?.carriedWaitMs != null
      || episodeViewSwitchMs >= 150 || episodeLongTasks > 0 || (mayPass && hasSlowMoment(deltaFrames));

    if (mayPass && !hasAnyIssueOrSwipe) {
      if (!keepCounterWait) deps.resetSkipMeterWindow?.();
      if (leaving || reason === 'idle-sleep') transport.flushSendQueue({ preferBeacon: leaving });
      return null;
    }

    const viewSwitched = !!(viewOverride && differentView(viewOverride, liveView));
    const zeroFrames = hasExplicitFrames && deltaFrames === 0;
    const gmFlush = viewSwitched ? null : sampleGpuMetrics();
    const fpFlush = viewSwitched ? null : snapshotFramePhase();
    const gpuMetricsSummary = gpu.summary({ zeroFrames });
    const gpuCursorRange = gpu.range();

    const tailEvents = sliceNewRing(st.events, eventCursor), tailSlow = sliceNewRing(st.slowFrames, slowCursor), by = st.by || '';
    const newEvents = epPendingSkipEvents.length ? [...epPendingSkipEvents, ...tailEvents] : tailEvents;
    const newSlowFrames = epPendingSlowFrames.length ? [...epPendingSlowFrames, ...tailSlow] : tailSlow;
    epPendingSkipEvents.length = epPendingSlowFrames.length = 0;
    const { slowNotes, addSlowNote } = createSlowNotesCollector(), account = formatSkipAccount(st, lastReportedCounts, hasExplicitFrames ? deltaFrames : null);
    if (presentation && account.fields.stood) account.fields.stood.presentation = presentation;
    lastReportedCounts = account.counts;
    const uncounted = formatUncounted(st, lastReportedUncounted);
    lastReportedUncounted = uncounted.counts;
    const {
      causes: batchCauses, skipBreakdown, maxHandoverMs: rawMaxHandoverMs,
      maxShownLateMs, maxSlowFrameMs, lostRefreshes: batchLostRefreshes, skipEvents,
      schedLagCount, schedLagMaxMs,
    } = formatSkipEventsBatch(
      newEvents, newSlowFrames, by, episodeStartMs, episodeStartPerfMs, addSlowNote,
      { skipContextMap, fallbackGpu: gmFlush, leftAt: leaving && /^Android/.test(getDevice().os) ? perfNow() : undefined },
    );

    const wm = readSyncWindow(false), slowest = slowestOf(wm, st, deltaFrames, rawMaxHandoverMs, maxSlowFrameMs);
    const causes = episodeCauses(wm, st.causeCounts, lastReportedCauseCounts, batchCauses, deltaSkips);
    const lostRefreshes = wholeOr(wm?.lostRefreshes, totalLostRefreshes !== null ? Math.max(0, totalLostRefreshes - lastReportedLostRefreshes) : batchLostRefreshes);

    const { popEvents, nearMissPops, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine } = formatPopAndNearMissBatch(
      fid ? sliceNewRing(fid.events, popCursor) : [], fid ? sliceNewRing(fid.nearMisses, nearCursor) : [],
      view.tier, fid, deltaFrames, episodeStartMs, episodeStartPerfMs,
    );

    const deltaReadbacks = Math.max(0, totalReadbacks - lastReportedReadbacks);
    const deltaBlankFrames = Math.max(0, totalBlankFrames - lastReportedBlankFrames);
    const deltaBlankProbes = totalBlankProbes !== null ? Math.max(0, totalBlankProbes - lastReportedBlankProbes) : null;
    const epLat = readEpisodeLatency({ reset: true, endView: !!viewOverride });
    const lat = tryCall(deps.getLatency);
    const durationMsNow = Math.max(0, Math.round(tNow - episodeStartMs));
    const stalls = stallsOf(epLat, wm, slowest.work);

    const onsetSkips = wholeOr(wm?.onsetSkips, Math.max(0, totalOnsetSkips - lastReportedOnsetSkips));
    const onsetWorstMs = Math.max(0, Number.isFinite(wm?.onsetWorstMs) ? wm.onsetWorstMs : (onsetSkips > 0 && Number.isFinite(st.onsetWorstMs) ? st.onsetWorstMs : 0));

    const fps = zeroFrames ? null : firstPositive(
      epLat?.fps, st.fps, lat?.recentFps, lat?.medianFps, account.fields.fpsMotion, st.fpsLine, (1000 * deltaFrames) / durationMsNow,
    );
    const gov = tryCall(deps.getGovernor), pacer = tryCall(deps.getPacer), pace = paceOf(st, pacer);

    const hasIntervals = epLat?.n > 0;
    const slowSeen = Array.isArray(st.slowFrames) ? newSlowFrames.length || (hasExplicitFrames ? 0 : st.slowFrames.length)
      : (hasIntervals || totalSlowFrames === null ? 0 : grownBy(totalSlowFrames, lastReportedSlowFrames));
    const slowFrames = zeroFrames ? 0 : Math.max(wholeOr(wm?.slowFrames, slowSeen), hasIntervals ? wholeOr(epLat.slowFrames, 0) : 0);

    const buildId = textOf(deps.getBuildId, 48), buildTs = textOf(deps.getBuildTs, 48), buildMark = textOf(deps.getBuildMark, 48);
    const markFace = textOf(deps.getMarkFace, 120);
    const tierVal = Number.isFinite(view.tier) ? view.tier : 0;
    const tierMin = leastOf(episodeTierMin, tierVal), tierMax = mostOf(episodeTierMax, tierVal);
    const tierEventsOut = episodeTierEvents.slice(0, MAX_TIER_EVENTS);
    const trackerAnoms = fid ? sliceNewRing(fid.anomalies, anomCursor) : [];
    const allAnoms = allAnomalies(trackerAnoms, zeroFrames ? null : epLat?.drawGap, episodeExtraAnomalies, resolution.burst, episodeStartMs, episodeStartPerfMs);
    const anomaliesOut = formatAnomaliesBatch(allAnoms, episodeStartMs, episodeStartPerfMs);
    // Counters include records beyond either sample cap.
    const anomalyTotal = Math.max(totalAnomalies - lastReportedAnomalies, trackerAnoms.length) + allAnoms.length - trackerAnoms.length;

    samplePendingLatencies();
    const first = firstInteraction ?? noWait();

    const fluidStats = tryCall(deps.getFluidStats);
    const uiSnap = snapshotUiState();
    const sizeOf = (key) => {
      const texels = Number(gpuMetricsSummary?.[key] ?? fid?.[key] ?? fluidStats?.[key]);
      return texels > 0 ? wholeOr(texels, null) : null;
    };
    const simRes = sizeOf('simRes'), dyeRes = sizeOf('dyeRes');
    const fidForEpisode = fid && {
      ...fid, blankFrames: deltaBlankFrames,
      ...(!(fid.simRes > 0) && simRes !== null && { simRes }), ...(!(fid.dyeRes > 0) && dyeRes !== null && { dyeRes }),
    };
    const longestTo = (key) => [...episodeSwipes, ...episodeTrace].reduce((ms, step) => (Number.isFinite(step[key]) ? mostOf(ms, step[key]) : ms), first[key]);

    const { fidelitySummary, diagnostics, ...fdFields } = formatFidelityAndDiagnostics({
      fid: fidForEpisode, st, gw: gw || noGhosts(), gov, pacer, episodeWorstGrade, episodeWorstPpt, deltaReadbacks,
      maxPopScore, maxPopDL, maxPopDHF, maxPopDFine, nearMissPops, tierEventsOut, tierMin, tierMax, deltaPops,
      anomaliesOut, anomalyTotal, episodeViewSwitchMs, episodeLongTasks, episodeMaxLongTaskMs, episodeJsErrors, jsErrorMsgs: episodeJsErrorMsgs,
      uiState: uiSnap, prevView: prevViewSnapshot, zoomRange: zoom.range(),
      playSummary: view.playing || actions.includes('play') ? playSummaryOf(tryCall(deps.getPlaySummary)) : null,
      lastPaint: snapshotPaintState(actions.includes('paint')), addSlowNote, skipBreakdown, gpuMetrics: gpuMetricsSummary,
      firstInteractionMs: first.firstFrameMs,
      firstInteractionToHandoffMs: first.inputToHandoffMs,
      firstInteractionToShownMs: first.inputToShownMs,
      inputToHandoffMs: longestTo('inputToHandoffMs'),
      inputToShownMs: longestTo('inputToShownMs'),
      firstInteractionMissingReason: firstInteraction && whyNoDraw(firstInteraction),
      tabReturnMs: episodeTabReturnMs, pressMs: episodePressMs, pressToPictureMs: episodePressToPictureMs,
      blankProbes: deltaBlankProbes,
      surfaceDiag: viewSwitched && (view.sig !== liveView.sig || view.mode !== liveView.mode) ? null : surfaceDiagOf(tryCall(deps.getSurfaceStats)),
      deltaFrames: hasExplicitFrames ? deltaFrames : null,
      deltaSkips,
      pacerDivOverride: pace.div,
      drawHzOverride: pace.drawHz,
      min1sFps: zeroFrames ? null : firstPositive(epLat?.min1sFps, st.min1sFps),
      ...stalls, onsetSkips, onsetWorstMs,
      webkitBegunLate: wholeOr(wm?.webkitBegunLate, Math.max(0, totalWebkitBegunLate - lastReportedWebkitBegunLate)),
    });
    // A handover can arrive between two reports at the same draw serial.
    // Difference the deduplicated counter, using the window on clock reclassification.
    if (!skipReset && Number.isSafeInteger(st.hitches) && st.hitches >= lastReportedHitches) {
      diagnostics.hitches = st.hitches - lastReportedHitches;
    } else if (Number.isSafeInteger(wm?.hitches) && wm.hitches >= 0) diagnostics.hitches = wm.hitches;
    const seen = {
      panDrift: deps.panDrift?.snapshot(), releaseTurn: turn, ringWrap: wrap, riemannPole: pole, unfoldSeams: seams, jetMotion: deps.jetMotion?.snapshot(),
    };
    for (const key in seen) if (seen[key]) diagnostics[key] = seen[key];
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
    const addCounts = (...keys) => { for (const key of keys) if (Number.isSafeInteger(fid?.[key])) diagnostics[key] = fid[key]; };
    if (view.surfaceView === 'figure' || view.mode === 'surface' || fid?.surfaceAliasQueued > 0) addCounts('surfaceAliasQueued', 'surfaceAliasChecks', 'surfaceAliasRisks');
    if (tcTabs) diagnostics.tcTabs = { ...tcTabs };
    addCounts('patternViewportFits', 'surfaceViewportFits');
    if (Number.isInteger(fid?.copyChecks) && usesClockCopies(view.print)) {
      for (const key of ['copyChecks', 'unalignedChecks', 'visibleCopyChecks', 'layoutChecks', 'figureChecks']) diagnostics[key] = fid[key];
    }
    diagnostics.loadContext = {
      ...loadContext.snapshot(), longTaskSupported,
      ...(longTaskSupported ? { longTaskTotalMs: round1(longTaskTotalMs) } : {}),
      ...(schedLagCount > 0 ? { schedLagCount, schedLagMaxMs } : {}),
    };

    slowNotes.push(...[account.note, uncounted.note, formatCardWaits(tryCall(deps.getCardWaits))].filter(Boolean));      // (beyond the notes' own number, so that they push none of them out)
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
    const tcStr = String(readParam('tc', '', currentHash) || readParam('tc', '', startHash) || fluidStats?.tc || '').slice(0, 64);
    const viscRaw = Number(uiSnap?.visc ?? fluidStats?.viscosity);
    const rateRaw = readParam('rate', '', currentHash) || readParam('rate', '', startHash) || trackedSnap.rate;
    const rateVal = (rateRaw !== '' && Number.isFinite(Number(rateRaw)))
      ? Number(rateRaw)
      : (view.playing ? 1 : null);
    const solverSummary = Object.freeze({
      simRes, dyeRes,
      tier: tierVal,
      pxPerTexel: pptOr(Number(fidForEpisode?.ppt ?? fluidStats?.pxPerTexel ?? fidForEpisode?.worstPpt ?? episodeWorstPpt), null),
      tc: tcStr,
      visc: Number.isFinite(viscRaw) ? round3(viscRaw) : null,
      rate: round2OrNull(rateVal),
    });
    diagnostics.solver = solverSummary;

    // Advance ALL cursors ONCE on local handoff BEFORE sealing & handing off to transport.
    advanceCursors(st, syncTotals, wm, fid, fidTotals, gw);
    const cursorRange = cursorRangeOf(from, cursorMarks(), syncTotals, fidTotals, gpuCursorRange);
    const curEpisodeSeq = ++episodeSeq;
    const episodeId = `${sessionId}_${curEpisodeSeq}`;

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
      pops: deltaPops, totalPops, ...(fid?.popRule ? { popRule: fid.popRule } : {}), popReadbacks: deltaReadbacks, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine, popEvents, nearMissPops,
      ...fdFields, anomalies: anomaliesOut, fidelity: fidelitySummary, diagnostics,
      solver: solverSummary,
      ...(gpuMetricsSummary ? { gpuMetrics: gpuMetricsSummary } : {}),
      by, fps: round1OrNull(fps), hz: Math.round(pace.hz), slowFrames, ...account.fields, ...uncounted.fields,
      handoverUsualMs: round2(handoverOf(st)?.usual ?? 0), handoverMaxMs: slowest.handover, maxHandoverMs: slowest.handover,
      frameWorkUsualMs: round2(st.usualMs ?? 0), frameWorkMaxMs: slowest.work,
      ...intervalsOf(zeroFrames ? { n: 0 } : epLat, lat, stalls.maxStallMs),
      // The visible monitor's rolling median can span unrelated views.
      shownLatencyMs: presentation?.latency?.medianMs ?? 0, maxShownLateMs: round2(maxShownLateMs),
      primaryAction, actions: actionsOut, causes, causeCounts: causes, slowNotes, topStages: formatTopStages(tryCall(deps.getPerfStages)),
      skipEvents, trace: traceOut, swipes: swipesOut, device: { ...getDevice(), ...viewport },
    });
    sealEpisode(entry, leaving, hasGhosting, hasAnyIssueOrSwipe);
    resetEpisodeWindow(currentHash, keepCounterWait);
    return entry;
  }

  // An episode is whole: it is kept, and sent where a person made it.
  function sealEpisode(entry, leaving, hasGhosting, hasAnyIssueOrSwipe) {
    const { reason, skips, pops, tierEvents, swipes, anomalyCount } = entry, sealedJson = JSON.stringify(entry);
    sealedJsonByEntry.set(entry, sealedJson);
    if (reason === 'burst' && skips === 0 && pops === 0 && tierEvents.length === 0 && swipes.length === 0) {
      if (anomalyCount > 0) sameViewAnomOnlyBursts += 1;
      if (hasGhosting) sameViewGhostOnlyBursts += 1;
    } else if (skips > 0 || pops > 0 || tierEvents.length > 0 || swipes.length > 0) {
      sameViewAnomOnlyBursts = sameViewGhostOnlyBursts = 0;
    }
    if (reason !== 'periodic' || hasAnyIssueOrSwipe) consecutiveSmoothPeriodic = 0;
    visitLoggedForView = true;
    reports.push(entry);
    if (reports.length > maxEntries) reports.splice(0, reports.length - maxEntries);
    if (producer === 'human') {
      if (leaving) transport.persistNow(reports);
      else transport.schedulePersist(() => reports);
      transport.sendToCollector(entry, reason, sealedJson);
    }
  }

  function scheduleFlush(delayOverride = null) {
    if (idleSleeping) return;
    const delay = Number.isFinite(delayOverride) ? delayOverride : flushDelayMs;
    if (flushTimer !== null || delay <= 0) return;
    flushTimer = setTimeout(() => { flushTimer = null; if (!idleSleeping) reportSoon('burst'); }, delay);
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

  // A meter counted something. Its episode has the view and the graphics chip's card of that moment.
  function noteChange() {
    currentView = snapshotView(); noteActivity();
    return sampleGpuMetrics();
  }

  function recordGhosting() {
    if (idleSleeping) return;
    noteChange();
    sampleGrade();
    scheduleBurstFlush(sameViewGhostOnlyBursts); armPeriodic();
  }

  function onSkipsChanged() {
    if (idleSleeping) return;
    const gm = noteChange(), fp = snapshotFramePhase();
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
        tier: currentView.tier,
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
    followAccount(st);
    drainOld(events, eventCursor, epPendingSkipEvents);
    drainOld(st?.slowFrames, slowCursor, epPendingSlowFrames);
    scheduleFlush(); armPeriodic();
  }

  function onPopsChanged() {
    if (idleSleeping) return;
    noteChange();
    noteVisiblePanes();
    sampleGrade();
    scheduleFlush(); armPeriodic();
  }
  function onAnomalyChanged() {
    if (idleSleeping) return;
    noteChange();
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
      episodeTierMin = leastOf(episodeTierMin, tVal);
      episodeTierMax = mostOf(episodeTierMax, tVal);
    }
    resolution.record(ev, tNow);
    if (episodeTierEvents.length < MAX_TIER_EVENTS) episodeTierEvents.push(formatTierEventEntry(ev, fid, toT, fromT, tNow, episodeStartMs));
    scheduleFlush(); armPeriodic();
  }
  function recordMarker(note = 'user-mark') {
    if (idleSleeping) return null;
    const tNow = now(); noteActivity(tNow);
    pushTrace({ op: 'mark', t: wholeMs(tNow - episodeStartMs), dt: 0, note: String(note || 'user-mark').slice(0, 64) });
    return flush('marker');
  }
  const addExtraAnomaly = (a) => { if (episodeExtraAnomalies.length < EXTRA_ANOMALIES_MAX) episodeExtraAnomalies.push(a); };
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
    addExtraAnomaly({
      t: tNow, tRel: wholeMs(tNow - episodeStartMs), kind: 'noop-click', severity: 'low',
      ...(control ? { control } : {}),
      ...(reason ? { reason } : {}),
      ...(sig ? { sig } : {}),
    });
    tryCall(() => deps.onNoopClick?.({ control, id: control, label, reason, sig, t: tNow }));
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
        step.from !== step.to && TC_TABS.includes(step.from) && TC_TABS.includes(step.to)) {
      const offsetPx = round2(detail.offsetPx), px = Math.abs(offsetPx);
      tcTabs ??= { checked: 0, jumps: 0, maxPx: 0 };
      tcTabs.checked++;
      tcTabs.maxPx = Math.max(tcTabs.maxPx, px);
      if (px > TC_TAB_LIMIT_PX) {
        tcTabs.jumps++;
        addExtraAnomaly({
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
    episodeTrace.push({ op: 'play-motion', kind, t: wholeMs(now() - episodeStartMs), dt: Math.round(ms),
      frames, v: round3(v), maxSide: round3(maxSide), maxSpeed: round3(maxSpeed), maxAccel: round3(maxAccel), maxJerk: round3(maxJerk) });
  }
  function recordZoom(zoomVal, x = null, y = null, fromTwin = false, source) {
    if (idleSleeping) return;
    const z = Number(zoomVal);
    if (!Number.isFinite(z) || z <= 0) return;
    const tNow = now(), prevZ = zoom.end() ?? readCurrentZoom(z);
    zoom.note(z); noteActivity(tNow);
    // The raw wheel is already in the trace. Its eased frames update
    // the zoom range but must never create another, synthetic pinch.
    if (source === 'wheel') return;
    // (nor a double tap's: its two contacts are there, and a replay makes the zoom of them)
    if (source === 'tap') { hasUiEventInEpisode = true; recordAction('zoom'); onMotionEnd(); return; }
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
  function onMotionEnd(opts) {
    if (idleSleeping) return;
    if (opts?.hotWheel) {
      if (totalDrawSerial === 0) samplePendingLatencies();
      scheduleIdleFlush();
      return;
    }
    samplePendingLatencies();
    currentView = snapshotView();
    syncTrackedUiChanges({ view: currentView });
    scheduleIdleFlush();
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
      gestureCapture.flushWheelBatch(st, zoom.end());
      const hasDeltaGhost = showsGhosts(readGhosts(fid, true));
      const syncGenReset = newSeries(st?.generation, lastReportedSyncGen), fidGenReset = newSeries(fid?.generation, lastReportedFidGen);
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
        readEpisodeLatency({ reset: true, endView: true });
      }
      prevViewSnapshot = compactPrevView(leavingView, leavingUi, reason);
      visitLoggedForView = false;
      firstInteractionPending = viewSwitchedSinceInit = true;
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
    zoom.note(readCurrentZoom(next.zoom));
    if (episodeTierMin === null && Number.isFinite(next.tier)) episodeTierMin = episodeTierMax = next.tier;
    if (next.playing) armPeriodic();
  }

  function onSyncReset() {
    flush('reset');
    forgetSync(); forgetFidelity();
    lastReportedGhostFidFrames = sameViewAnomOnlyBursts = sameViewGhostOnlyBursts = lastCapturedEventIdx = lastCapturedEventId = 0;
    lastReportedGhostSerial = lastCapturedEventFirst = -1;
    lastReportedSyncGen = lastReportedAccount = heldAccount = lastReportedFidGen = lastReportedGhostGen = lastReportedGhostFidGen = null;
    resetEpisodeWindow(safeGetAddressHash());
  }

  const gestureCapture = createGestureCaptureController({
    now, perfNow, cleanupFns, getEpisodeStartMs: () => episodeStartMs, getEpisodeStartPerfMs: () => episodeStartPerfMs,
    getSync: () => tryCall(deps.getSync), getSyncCursor: readSyncCursor,
    getTotalDrawSerial: () => totalDrawSerial, nextInputSeq, getGhostCursor,
    noteInteractionCancelled, notePress, snapshotFidelity, readFluidMotion, snapshotPaintState,
    getGhostWindowMax: deps.getGhostWindowMax, readCurrentZoom, getWheelKind: deps.getWheelKind,
    noteActivity, noteInteractionStart, noteZoomSample: zoom.note, recordAction, recordEvent, noteNoopClick, pushTrace,
    getEventSeq: () => eventSeq, getJsErrorCount: () => episodeJsErrors, getAddressHash: safeGetAddressHash,
    pushSwipe: (item) => { episodeSwipes.push(item); }, getSwipeCount: () => episodeSwipes.length,
    getTierEventCount: () => resolution.count, samplePendingLatencies, sampleSwipeRuntime, finalizeOpenSwipe,
    setOpenSwipe: (sw) => { openSwipe = sw; }, onMotionEnd,
  });
  if (attachLifecycle) gestureCapture.bindWindowNoop();

  const persistDirty = () => { if (transport.isPersistDirty()) transport.persistNow(reports); };
  /** The page has `ms` for the history: true while it wants more. */
  const keepHistory = (ms) => transport.persistSome(reports, ms);

  const onVisibility = () => {
    if (typeof document === 'undefined') return;
    if (idleSleeping) {
      if (document.visibilityState === 'hidden') { persistDirty(); transport.persistOutbox(); }
      return;
    }
    if (document.visibilityState === 'hidden') {
      gestureCapture.onPageHidden();
      if (openSwipe) noteHidden(openSwipe);
      if (firstInteraction) noteHidden(firstInteraction);
      press = null;
      const vNow = currentView || snapshotView();
      const tHide = now();
      // Same-page resume must work even when the frame cannot write
      // sessionStorage. Only a reload needs a persisted copy.
      hiddenHere = { ts: tHide, sig: vNow.sig || '', print: vNow.print || '', url: curLocationUrl(), sessionId };
      writeLastHidden(hiddenHere);
      if (!flush('hidden')) persistDirty();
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
      const hiddenMs = prev ? wholeMs(tVis - prev.ts) : 0;
      maybeResetIdleEpisodeStart(tVis, { allowDropSubThresholdFrames: hiddenMs > 60_000 });
      transport.retryNow({ resetBackoff: false });
      if (prev && Number.isFinite(prev.ts)) {
        clearLastHidden();
        if (hiddenMs <= 30000) {
          beginTabReturn();
          sayTabReturn(false, hiddenMs, prev);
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
        beginTabReturn();
        const step = formatUiEventStep('tab-return-reload', { ms: roundedMs, tabReturnMs: roundedMs }, now(), episodeStartMs);
        pushTrace(step); pendingBootTabReturnStep = step; hasUiEventInEpisode = true;
        sayTabReturn(true, roundedMs, prevHidden);
      }
    }
  }
  const onPageHide = () => {
    if (!flush('pagehide')) persistDirty();
    transport.persistOutbox();
  };
  const onOnline = () => { if (!idleSleeping) transport.retryNow({ resetBackoff: true }); };

  if (attachLifecycle && typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onVisibility);
  if (attachLifecycle && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onOnline);
    const onErr = (ev) => {
      if (idleSleeping) return;
      episodeJsErrors++;
      try {
        let msg = '';
        // (in Safari the page's own script is named by the page's address as it was opened, and that has his drawing in it: page-address.js, undrawn)
        if (ev?.message) { const src = ev.filename ? String(ev.filename).split('#')[0].split('/').pop() : ''; msg = src ? `${ev.message} @${src}:${ev.lineno || 0}` : ev.message; }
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
      if (e?.entryType === 'event') { notePressTime(e); continue; }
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
  function takeLongTasks() {
    if (taskObserver?.takeRecords) recordLongTasks(taskObserver.takeRecords());
  }
  loadContext.setActive(!paused);
  cleanupFns.push(() => loadContext.setActive(false));
  if (attachLifecycle && typeof PerformanceObserver === 'function') {
    try {
      const tells = (type) => Array.isArray(PerformanceObserver.supportedEntryTypes) && PerformanceObserver.supportedEntryTypes.includes(type);
      longTaskSupported = tells('longtask');
      if (longTaskSupported || tells('event')) {
        const ltObs = new PerformanceObserver(list => recordLongTasks(list.getEntries()));
        if (longTaskSupported) ltObs.observe({ type: 'longtask', buffered: false });
        if (tells('event')) ltObs.observe({ type: 'event', durationThreshold: 16, buffered: false });      // (no shorter one is told: 16 ms from the event to the next picture)
        taskObserver = ltObs;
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
  const recordViewSwitchMs = (ms) => { const v = Number(ms); if (Number.isFinite(v) && v >= 0) episodeViewSwitchMs = Math.max(episodeViewSwitchMs, v); };
  const setPaused = (v) => {
    if (paused === !!v) return;
    if (!paused) takeLongTasks();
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
      if (!paused) takeLongTasks();
      idleSleeping = true;
      clearTimers();
      stopPeriodic();
      zoomBatchTimer.cancel();
      viscBatchTimer.cancel();
      gestureCapture.cancelPendingTimers();
      foregroundSince = Infinity;
      loadContext.setActive(false);
      persistDirty();
      transport.setSleeping(true);
    } else {
      idleSleeping = false;
      transport.setSleeping(false);
      foregroundSince = paused || isHidden() ? Infinity : perfNow();
      loadContext.setActive(!paused && !isHidden());
      syncCursors(tryCall(deps.getSync), snapshotFidelity());
      readEpisodeLatency({ reset: true, endView: true });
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
    applyStageToPending('draw', pane, consumedInputSeq, ptNow);
    if (gm) sampleGpuMetrics(gm);
  }

  const metaOf = (paneOrMeta) => (typeof paneOrMeta === 'string' ? { pane: paneOrMeta } : (paneOrMeta && typeof paneOrMeta === 'object' ? paneOrMeta : null));
  function notePresented(stage, meta, at) {
    applyStageToPending(stage, meta?.pane ? String(meta.pane) : '', meta?.consumedInputSeq,
      Number.isFinite(at) ? at : perfNow(), Number.isFinite(meta?.frameDrawnPerfT) ? meta.frameDrawnPerfT : NaN);
  }
  function noteFrameHanded(paneOrMeta = null, ptOverride = null) {
    if (idleSleeping) return;
    const meta = metaOf(paneOrMeta);
    notePresented('handoff', meta, Number.isFinite(ptOverride) ? ptOverride : meta?.handoffPerfT);
  }
  function noteFrameShown(paneOrMeta = null, ptOverride = null) {
    if (idleSleeping) return;
    const meta = metaOf(paneOrMeta);
    notePresented('shown', meta, Number.isFinite(ptOverride) ? ptOverride : meta?.shownPerfT);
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
    recordGhosting, recordTierChange, recordViewSwitchMs, recordMarker, noteGrade, noteCompositor: loadContext.noteCompositor, onMotionEnd, onViewChange, onAddressChange, onSyncReset,
    refreshDevice, tick, sampleGpuMetrics, noteVisiblePanes, noteFrameRendered, noteFrameHanded, noteFrameShown,
    getInputSeq: () => inputSeq, getPaneDrawSerial, retryEpisode, flush, report, keepHistory, clear,
    setEndpoint: transport.setEndpoint, getEndpoint: transport.getEndpoint,
    hasExplicitEndpointParam: transport.hasExplicitEndpointParam, getTransportState: transport.getTransportState,
    setPaused, isPaused, setIdleSleeping, isIdleSleeping, beginReplay, setDeviceName, getDeviceName, getDeviceId, getSessionId, getHost: () => host,
    attachGestureCapture: gestureCapture.attachGestureCapture, list: listFn, swipes: swipesFn, summary: summaryFn,
    noteCameraFrame: gestureCapture.noteCameraFrame,
    close() {
      transport.close(); clearTimers();
      stopPeriodic();
      gestureCapture.close();
      zoomBatchTimer.cancel();
      viscBatchTimer.cancel();
      while (cleanupFns.length) try { cleanupFns.pop()(); } catch {}
      if (attachLifecycle && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onVisibility);
      if (attachLifecycle && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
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
