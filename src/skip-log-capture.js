// skip-log-capture.js — DOM gesture capture (pointer/wheel/slider) and collector queue/persistence for skip-log.js.

import { wheelIsPinch, wheelModHeld } from './wheel-route.js';
import { sampleKey } from './visual-samples.js';
import { regionReadings } from './region-ppt.js';
import { readUhpFold } from './uhp-fold.js';
import { readReleaseTurn } from './release-turn.js';
import { ringWrapForView } from './ring-wrap.js';
import { recordedRiemannPole } from './riemann-pole.js';
import { recordedUnfoldSeams } from './unfold-seams.js';
import { MAX_TOUCH_POINTS } from '../collector/src/touch-path.js';

import {
  SKIP_LOG_STORAGE_KEY,
  SKIP_LOG_OUTBOX_KEY,
  SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY,
  MAX_SWIPES_PER_EPISODE,
  AUTO_HOST_RE,
  safeStorageGet,
  safeStorageSet,
  parseSkipLogParam,
  episodeProducer, eligibleForCollector,
  normalizeEndpoint, classifyHost,
  clamp01,
  round1,
  round1OrNull,
  round3,
  addWheelSample,
  formatWheelStep,
  formatSlideStep,
  compactReportForStorage,
  swipeDirFromDelta,
  relMsFromEventTime,
  formatSwipeEntry,
} from './skip-log-format.js';

// The collector's hard limit applies to the whole UTF-8 body. The outbox
// stores those bodies as JSON strings, so account for escaping separately.
const HTTP_LIMIT = 64 * 1024;
const BATCH_OVERHEAD = '{"episodes":[]}'.length - 1; // queue counts a comma per item
const encoder = new TextEncoder();
const byteLength = s => /[^\x00-\x7f]/.test(s) ? encoder.encode(s).length : s.length;
const escapedBytes = s => byteLength(JSON.stringify(s)) - 2; // no wrapper quotes

// Keep at least one example of each observation before spending space on
// repeats. A late camera response (zero moves) is not a second drag.
function evidenceKey(list, e) {
  if (list === 'anomalies' || list === 'popEvents') return sampleKey(e);
  if (list === 'skipEvents') return e.primaryCause ?? e.kind;
  return [e.op, e.target, e.ptr, e.op === 'play' ? e.to : e.kind,
    e.op === 'pointer-motion' && e.events === 0, !!e.cancelled].join('/');
}

// Only called if a single sealed record cannot fit on its own. Recover
// from the sealed string, never the possibly mutated live report. Budget
// event rows as whole objects; a partial wheel path cannot be replayed.
function trimEpisode(json, limit, reason) {
  const raw = JSON.parse(json);
  const size = reason === 'outbox' ? escapedBytes : byteLength;
  const previous = raw.diagnostics?.transportTrim;
  const prior = k => Number.isSafeInteger(previous?.[k]) && previous[k] >= 0 ? previous[k] : 0;
  const trim = { v: 1, reason, originalBytes: prior('originalBytes') || byteLength(json) };
  const lists = { anomalies: 'anomaliesDropped', popEvents: 'popsDropped', trace: 'traceDropped',
    swipes: 'swipesDropped', skipEvents: 'skipsDropped' };
  let out = { ...raw, diagnostics: { ...raw.diagnostics, transportTrim: trim } };
  for (const [key, dropped] of Object.entries(lists)) {
    // Older persisted reports may contain missing or malformed detail.
    if (!Array.isArray(raw[key])) { delete raw[key]; delete out[key]; }
    const rows = raw[key] || [];
    trim[dropped] = prior(dropped) + rows.length;
    if (rows.length) out[key] = [];
  }
  if (raw.anomalies?.length) out.anomalyCount ??= raw.anomalies.length;
  // Prefer the complete metadata. On a crowded report drop duplicate
  // fidelity/GPU data and verbose details before dropping detector evidence.
  if (size(JSON.stringify(out)) > limit * 0.75) {
    const scalars = obj => Object.fromEntries(Object.entries(obj).filter(([, v]) =>
      typeof v === 'string' ? v.length <= 1024 : v == null || typeof v !== 'object'));
    const d = out.diagnostics;
    // Episode peaks and the first interaction can differ. Keep both, even
    // when the retry drops the gesture that supplied the peak. Bound the
    // nested fields so a damaged outbox entry cannot consume the budget.
    const timings = src => {
      const picked = {};
      for (const k of ['inputToHandoffMs', 'inputToShownMs', 'firstInteractionMs'])
        if (src[k] === null || Number.isFinite(src[k])) picked[k] = src[k];
      const first = src.firstDraw;
      if (first === null) picked.firstDraw = null;
      if (first && typeof first === 'object' && !Array.isArray(first)) {
        const draw = {};
        for (const k of ['inputToDrawMs', 'inputToHandoffMs', 'inputToShownMs', 'firstEventLatencyMs', 'lastEventLatencyMs'])
          if (first[k] === null || Number.isFinite(first[k])) draw[k] = first[k];
        for (const k of ['reason', 'missingReason'])
          if (typeof first[k] === 'string') draw[k] = first[k].slice(0, 64);
        picked.firstDraw = draw;
      }
      return picked;
    };
    const input = timings(d), legacyInput = timings(raw);
    // The five timing bins and twelve pair samples survive either metadata
    // budget. Otherwise a held picture with zero skips looks smooth on retry.
    const readings = { cameraResponse: d.cameraResponse, releaseTurn: readReleaseTurn(d.releaseTurn) ?? undefined,
      ringWrap: ringWrapForView(raw, d.ringWrap) ?? undefined,
      riemannPole: recordedRiemannPole(raw) ?? undefined,
      unfoldSeams: recordedUnfoldSeams(raw) ?? undefined,
      ui: d.ui, hitches: d.hitches, webkitBegunLate: d.webkitBegunLate, tcTabs: d.tcTabs, skipMeter: d.skipMeter, playBoundary: d.playBoundary, zoomRange: d.zoomRange, loadContext: d.loadContext,
      panDrift: d.panDrift, jetMotion: d.jetMotion, skipBreakdown: d.skipBreakdown,
      play: d.play, surface: d.surface, cutBands: d.cutBands };
    let fidelity = regionReadings(raw.fidelity);
    const fold = readUhpFold(raw.fidelity?.uhpFold);
    if (fold) (fidelity ??= {}).uhpFold = fold;
    out = { ...scalars(out), ...legacyInput, ...(fidelity && { fidelity }), stood: raw.stood, generatorMarks: raw.generatorMarks,
      actions: raw.actions, causes: raw.causes, device: raw.device,
      diagnostics: { ...scalars(d), ...input, ...readings, transportTrim: trim } };
    if (size(JSON.stringify(out)) > limit * 0.75) {
      out = { ...legacyInput, ...(fidelity && { fidelity }), diagnostics: { ...input, transportTrim: trim } };
      for (const k of ['episodeId', 'sealId', 'producer', 'sessionId', 'deviceId', 'app', 'host', 'buildId',
        'sig', 'kind', 'print', 'chart', 'mode', 'decomposing', 'reason', 'metricVersion', 'primaryAction', 'zoom', 'jetsLook', 'playing',
        'ts', 'episodeStartTs', 'durationMs', 'frames', 'skips', 'totalSkips', 'pops', 'totalPops',
        'blankFramesMode', 'blankFrames', 'blankProbes', 'popReadbacks', 'droppedComparisons',
        'by', 'drawHz', 'markFace', 'stood', 'skipRule', 'skipRuns', 'lostPictures', 'fpsMotion',
        'anomalyCount', 'tierChanges', 'ghostFrames', 'ghostSamples', 'ghostLostDetail', 'generatorMarks',
        'ghostMovingFrames', 'ghostShutterFrames', 'ghostMax', 'ghostGrade', 'fidGrade', 'fidWorstGrade',
        'dyeFootprintCssPx', 'peakDyeFootprintCssPx']) out[k] = raw[k];
      if (raw.anomalies?.length) out.anomalyCount ??= raw.anomalies.length;
      for (const k of ['visiblePanes', 'surfaceView', 'patternViewportFits', 'surfaceViewportFits',
        'surfaceAliasQueued', 'surfaceAliasChecks', 'surfaceAliasRisks', 'copyChecks',
        'unalignedChecks', 'visibleCopyChecks', 'layoutChecks', 'figureChecks', 'longTasks', 'maxLongTaskMs']) out.diagnostics[k] = d[k];
      // One oversized legacy field must not discard the other meters. Only
      // restore complete readings and leave room for individual events.
      let space = limit * 0.75 - size(JSON.stringify(out));
      const restore = (obj, fields) => {
        const json = JSON.stringify(fields);
        if (json === '{}') return;
        const bytes = size(json) - 1; // comma instead of braces
        if (bytes > space) return;
        Object.assign(obj, fields);
        space -= bytes;
      };
      if (Number.isSafeInteger(raw.imageSamples)) {
        // The count must never survive without its last measured values.
        const image = { imageSamples: raw.imageSamples };
        if (raw.imageSamples > 0) for (const k of ['imageSource', 'imgSharpness', 'centerSharpness',
          'edgeSharpness', 'centerBlurRatio', 'lumaMean', 'lumaStd', 'flatFrac', 'whiteFrac', 'blackFrac',
          'seamScore']) image[k] = raw[k];
        restore(out, image);
      }
      for (const [k, v] of Object.entries(readings)) restore(out.diagnostics, { [k]: v });
      if (raw.device && typeof raw.device === 'object') restore(out, { device: scalars(raw.device) });
      restore(out, { actions: raw.actions });
      restore(out, { causes: raw.causes });
      // A lone ending address is interpreted as the starting camera.
      restore(out, { startUrlHash: raw.startUrlHash, url: raw.url });
    }
    for (const key of Object.keys(lists)) if (raw[key]?.length) out[key] = [];
  }

  let remaining = limit - size(JSON.stringify(out));
  if (remaining < 0) return null;
  const first = [], all = [];
  for (const [key, dropped] of Object.entries(lists)) {
    const distinct = new Map();
    for (const row of raw[key] || []) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const id = evidenceKey(key, row), prev = distinct.get(id);
      const ms = key === 'trace' && Number.isFinite(row.actualMs) ? row.actualMs : -1;
      const item = { key, dropped, row, ms, bytes: size(JSON.stringify(row)) };
      all.push(item);
      // Preserve the slowest measured submission. Otherwise choose the
      // smallest complete example, preferring recent visual alerts on ties.
      const visual = key === 'anomalies' || key === 'popEvents';
      if (!prev || ms > prev.ms || (ms === prev.ms &&
          (visual ? item.bytes <= prev.bytes : item.bytes < prev.bytes))) distinct.set(id, item);
    }
    first.push(...distinct.values());
  }
  // A long replay path or a repeated alert must not displace all evidence
  // in a later list. Budget across lists, then emit in original order.
  const started = new Set();
  const take = item => {
    const n = item.bytes + (started.has(item.key) ? 1 : 0);
    if (item.kept || n > remaining) return;
    remaining -= n;
    started.add(item.key);
    item.kept = true;
    trim[item.dropped]--;
  };
  first.sort((a, b) => a.bytes - b.bytes).forEach(take);
  all.forEach(take);
  for (const item of all) if (item.kept) out[item.key].push(item.row);
  return JSON.stringify(out);
}

function wireItem(entry, json) {
  let bytes = byteLength(json);
  if (bytes > HTTP_LIMIT) {
    json = trimEpisode(json, HTTP_LIMIT, 'request');
    if (!json) return null;
    entry = JSON.parse(json);
    bytes = byteLength(json);
    if (bytes > HTTP_LIMIT) return null;
  }
  return { entry, json, bytes };
}

/** Create the localStorage ring-buffer persistence & batched HTTP/beacon collector queue. */
export function createTelemetryTransport({
  storage = null, maxEntries = 40, defaultEndpoint = '', searchStr = '', hashStr = '',
  hostname = '', isWebdriver = false, persistIdleMs = 800, batchDelayMs = 4000,
  batchMaxItems = 5, batchMaxBytes = 28000, now = () => Date.now(),
  getLastActivityAt = () => Date.now(), isPaused = () => false,
  customSend = null, fetchFn = null, sendBeaconFn = null, random = Math.random,
  requestTimeoutMs = 8000, backoffBaseMs = 15000, backoffMaxMs = 300000,
  maxQueueItems = 16, outboxMaxBytes = 32768,
} = {}) {
  let endpoint = '', outboxKey = '', epoch = 0;
  const localOnly = episodeProducer(searchStr, hashStr, isWebdriver) !== 'human';
  if (localOnly) storage = null;
  // A query override must never pick up another destination's unsent
  // reports. URLs with credentials or parameters stay in memory only.
  const previousEndpoint = normalizeEndpoint(safeStorageGet(storage, SKIP_LOG_ENDPOINT_KEY) || '');
  function persistentEndpoint(url) {
    if (!url || /[?#]/.test(url)) return '';
    try {
      if (url.startsWith('/') && url[1] !== '/' && !/[\s\\]/.test(url)) return url;
      const dest = new URL(url, globalThis.location?.href);
      return dest.username || dest.password ? '' : url;
    } catch { return ''; }
  }
  function destinationKey(url) {
    if (!storage || !persistentEndpoint(url)) return '';
    // Keep the original key for existing outboxes. Bind legacy data to
    // the previously configured destination before applying an override.
    const ownerKey = SKIP_LOG_OUTBOX_KEY + '.destination';
    let owner = safeStorageGet(storage, ownerKey);
    if (!owner) {
      owner = (safeStorageGet(storage, SKIP_LOG_OUTBOX_KEY) && previousEndpoint) || defaultEndpoint || url;
      if (!persistentEndpoint(owner) || !safeStorageSet(storage, ownerKey, owner)) return '';
    }
    return owner === url ? SKIP_LOG_OUTBOX_KEY : SKIP_LOG_OUTBOX_KEY + '.' + url;
  }
  const paramEp = parseSkipLogParam(searchStr, hashStr);
  const hasExplicitEndpointParam = paramEp !== null && paramEp !== '';

  function resolveEndpointSetting(rawVal) {
    if (localOnly) return '';
    const low = String(rawVal || '').trim().toLowerCase();
    if (!low || low === 'off' || low === '0' || low === 'false' || low === 'none') {
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
      if (defaultEndpoint) safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, '1');
      return '';
    }
    if (/^(on|default|1|true)$/i.test(low)) {
      safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, null);
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
      return defaultEndpoint;
    }
    const norm = normalizeEndpoint(rawVal);
    if (norm) {
      safeStorageSet(storage, SKIP_LOG_DISABLED_KEY, null);
      safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, persistentEndpoint(norm) || null);
      return norm;
    }
    safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
    return '';
  }

  if (paramEp !== null) {
    endpoint = resolveEndpointSetting(paramEp);
  } else {
    // The phone's lab server reuses the same loopback origin in real
    // Chrome. A destination from an earlier visit must not opt a new
    // run into uploading or drain that destination's saved outbox.
    if (previousEndpoint && !(hostname && classifyHost(hostname) === 'local')) {
      endpoint = previousEndpoint;
      if (!persistentEndpoint(endpoint)) safeStorageSet(storage, SKIP_LOG_ENDPOINT_KEY, null);
    }
    else if (!localOnly && safeStorageGet(storage, SKIP_LOG_DISABLED_KEY) !== '1' && defaultEndpoint && AUTO_HOST_RE.test(hostname)) {
      endpoint = defaultEndpoint;
    }
  }

  outboxKey = destinationKey(endpoint);
  let persistTimer = null, batchTimer = null, retryTimer = null, persistDirty = false;
  let sleeping = false;
  const sendQueue = [], beaconed = [];
  const pendingFetch = new Set();
  let sendQueueBytes = 0, consecutiveFailures = 0, backoffUntil = 0, circuitOpen = false;
  let retryAfterUntil = 0;
  let inFlight = 0, droppedCount = 0, sampleRate = 1, lastStatus = 0, lastError = '';
  let deferredFlush = false, hasPendingRetry = false;
  const queueCap = Math.max(1, Math.round(maxQueueItems) || 16);
  const outboxCapBytes = Math.max(1024, Math.round(outboxMaxBytes) || 32768);
  const batchLimit = Math.min(HTTP_LIMIT, batchMaxBytes);

  function clearBatchTimer() {
    if (batchTimer !== null) { clearTimeout(batchTimer); batchTimer = null; }
  }

  function clearRetryTimer() {
    if (retryTimer !== null) { clearTimeout(retryTimer); retryTimer = null; }
  }

  function resetTransportHealth() {
    retryAfterUntil = 0;
    consecutiveFailures = 0; backoffUntil = 0; circuitOpen = false; sampleRate = 1; lastStatus = 0; lastError = '';
    clearRetryTimer();
  }

  function clearSendQueue() {
    clearBatchTimer();
    clearRetryTimer();
    hasPendingRetry = false;
    sendQueue.length = 0; sendQueueBytes = 0;
  }

  function readStored() {
    if (!outboxKey) return [];
    try {
      const rows = JSON.parse(safeStorageGet(storage, outboxKey));
      return Array.isArray(rows) ? rows.filter(s => typeof s === 'string' && s && s.length <= outboxCapBytes) : [];
    } catch { return []; }
  }

  function saveOutbox(finished = [], discard = false) {
    if (!outboxKey) return;
    // Read the shared outbox afresh. Remove only the exact strings this
    // request acknowledged, preserving other tabs' seals. A previously
    // saved string that disappeared must not be resurrected by a stale tab.
    const current = new Set(readStored());
    for (const item of finished) current.delete(item.saved);
    const pending = discard ? [] : [...pendingFetch, ...beaconed, ...sendQueue];
    for (const item of pending) {
      if (item.saved) continue;
      if (item.stored === undefined) {
        const full = escapedBytes(item.json) + 4 <= outboxCapBytes;
        const budget = current.size ? Math.max(1024, Math.floor(outboxCapBytes / 2)) : outboxCapBytes;
        try { item.stored = full ? item.json : trimEpisode(item.json, budget - 4, 'outbox'); }
        catch { item.stored = null; }
      }
      if (item.stored) current.add(item.stored);
    }
    // Never replace an in-memory retry with the smaller persisted copy.
    const kept = [];
    let bytes = 2;
    for (const row of [...current].reverse()) {
      const n = escapedBytes(row) + 2 + (kept.length ? 1 : 0);
      if (bytes + n > outboxCapBytes) continue;
      bytes += n;
      kept.push(row);
      if (kept.length >= queueCap) break;
    }
    if (safeStorageSet(storage, outboxKey, kept.length ? JSON.stringify(kept.reverse()) : null)) {
      for (const item of pending) if (item.stored && kept.includes(item.stored)) item.saved = item.stored;
    }
  }

  function forgetPending(finished = []) {
    saveOutbox([...finished, ...sendQueue, ...beaconed, ...pendingFetch], true);
    clearSendQueue();
    pendingFetch.clear();
    beaconed.length = 0;
    inFlight = 0;
    epoch++;
  }

  function recomputeQueueBytes() {
    let total = 0;
    for (const item of sendQueue) total += item.bytes + 1;
    sendQueueBytes = total;
  }

  function trimQueueToCap() {
    if (sendQueue.length <= queueCap) return;
    const extra = sendQueue.length - queueCap;
    sendQueue.splice(0, extra);
    droppedCount += extra;
    recomputeQueueBytes();
  }

  function enqueueItem(item) {
    sendQueue.push(item);
    sendQueueBytes += item.bytes + 1;
    trimQueueToCap();
  }

  function requeueFront(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    sendQueue.unshift(...items);
    trimQueueToCap();
    recomputeQueueBytes();
  }

  const isTransportDisabled = () => !endpoint || isPaused() || circuitOpen;
  const isTransportSuspended = () => sleeping;
  const isInBackoff = () => now() < backoffUntil;
  const isTransportBlocked = () => isTransportDisabled() || isTransportSuspended() || isInBackoff();

  function scheduleRetryTimer(delayOverride = null) {
    if (isTransportDisabled() || isTransportSuspended() || sendQueue.length === 0) { clearRetryTimer(); return; }
    const waitMs = Number.isFinite(delayOverride)
      ? Math.max(20, delayOverride)
      : Math.max(20, backoffUntil - now());
    if (retryTimer !== null) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (isTransportDisabled() || !sendQueue.length) return;
      // A second response can extend the wait while this timer is armed.
      if (isInBackoff()) scheduleRetryTimer();
      else flushSendQueue({ preferBeacon: false });
    }, Math.min(waitMs, backoffMaxMs));
    if (retryTimer && typeof retryTimer.unref === 'function') retryTimer.unref();
  }

  function loadOutbox() {
    if (isTransportDisabled()) return 0;
    const seenIds = new Set();
    for (const item of readStored()) {
      let entry;
      try { entry = JSON.parse(item); } catch { continue; }
      if (!eligibleForCollector(entry)) continue;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !Number.isFinite(entry.skips)
        || entry.skips < 0 || 'episodes' in entry) continue;
      if (entry.episodeId && seenIds.has(entry.episodeId)) continue;
      let restored;
      try { restored = wireItem(entry, item); } catch { continue; }
      if (!restored) continue;
      if (entry.episodeId) seenIds.add(entry.episodeId);
      restored.saved = item;
      restored.replay = true;
      enqueueItem(restored);
    }
    return sendQueue.length;
  }

  function pruneAcknowledged() {
    if (!sendQueue.some(item => item.replay && item.saved)) return;
    const current = new Set(readStored());
    for (let i = sendQueue.length - 1; i >= 0; i--) {
      const item = sendQueue[i];
      if (item.replay && item.saved && !current.has(item.saved)) sendQueue.splice(i, 1);
    }
    if (!sendQueue.length) hasPendingRetry = false;
    recomputeQueueBytes();
  }

  function readHeader(res, name) {
    try {
      const hdrs = res?.headers;
      if (!hdrs) return '';
      if (typeof hdrs.get === 'function') {
        const val = hdrs.get(name) ?? hdrs.get(name.toLowerCase());
        return val == null ? '' : String(val);
      }
      if (typeof hdrs === 'object') {
        const lower = name.toLowerCase();
        for (const [k, v] of Object.entries(hdrs)) if (k.toLowerCase() === lower && v != null) return String(v);
      }
    } catch { /* ignore */ }
    return '';
  }

  function parseRetryAfterMs(raw) {
    if (!raw || typeof raw !== 'string') return 0;
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    const minClamp = Math.min(30000, backoffMaxMs);
    let ms = 0;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) ms = Number(trimmed) * 1000;
    else { const parsedDate = Date.parse(trimmed); if (Number.isFinite(parsedDate)) ms = parsedDate - now(); }
    return (!Number.isFinite(ms) || ms <= 0) ? 0 : Math.min(backoffMaxMs, Math.max(minClamp, Math.round(ms)));
  }

  function recordSuccess(status, nextSampleRate, finished) {
    consecutiveFailures = 0; lastStatus = status; lastError = '';
    clearRetryTimer();
    if (Number.isFinite(nextSampleRate) && nextSampleRate >= 0 && nextSampleRate <= 1) {
      sampleRate = nextSampleRate;
      if (sampleRate === 0) { circuitOpen = true; forgetPending(finished); return; }
    }
    if (!isInBackoff()) backoffUntil = 0;
    if (sendQueue.length || finished.some(item => item.saved)) saveOutbox(finished);
    if (!sendQueue.length) hasPendingRetry = false;
    else if (isInBackoff()) { hasPendingRetry = true; scheduleRetryTimer(); }
  }

  function recordFailure(status, errCode, permanent = false, failedItems = null) {
    lastStatus = status; lastError = errCode;
    if (permanent) {
      droppedCount += Array.isArray(failedItems) ? failedItems.length : 0;
      droppedCount += sendQueue.length;
      circuitOpen = true;
      forgetPending(failedItems || []);
      return;
    }
    // Transient error (offline, timeout, 429, 5xx): NEVER permanently kill telemetry for the tab lifetime.
    // Retain up to 16 sealed episodes in sendQueue + bounded 32 KB outbox and back off 15s -> 30s -> 60s -> max 5m.
    if (Array.isArray(failedItems) && failedItems.length > 0) requeueFront(failedItems);
    hasPendingRetry = sendQueue.length > 0;
    consecutiveFailures += 1;
    const exp = Math.min(consecutiveFailures - 1, 6);
    const base = backoffBaseMs * Math.pow(2, exp);
    const jittered = Math.round(base * (0.8 + 0.4 * Math.min(1, Math.max(0, Number(random()) || 0))));
    const waitMs = Math.max(0, Math.min(backoffMaxMs, jittered));
    backoffUntil = Math.max(backoffUntil, now() + waitMs);
    saveOutbox();
    scheduleRetryTimer();
  }

  function loadStoredReports() {
    const raw = safeStorageGet(storage, SKIP_LOG_STORAGE_KEY);
    if (!raw) return [];
    try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed.filter(eligibleForCollector).slice(-maxEntries) : []; } catch { return []; }
  }

  function clearPersistTimer() {
    if (persistTimer !== null) { clearTimeout(persistTimer); persistTimer = null; }
  }

  function persistNow(reports) {
    persistDirty = false; clearPersistTimer();
    if (!storage) return;
    const history = reports.filter(eligibleForCollector).slice(-maxEntries).map(compactReportForStorage);
    // A transient write failure can be retried on the next lifecycle flush.
    persistDirty = !safeStorageSet(storage, SKIP_LOG_STORAGE_KEY, JSON.stringify(history));
  }

  function schedulePersist(getReports) {
    persistDirty = true;
    if (persistIdleMs <= 0 || isTransportSuspended()) { persistNow(getReports()); return; }
    if (persistTimer !== null) return;
    const delay = Math.max(80, persistIdleMs - Math.max(0, now() - getLastActivityAt()));
    persistTimer = setTimeout(() => {
      persistTimer = null;
      if (!persistDirty) return;
      if (now() - getLastActivityAt() < persistIdleMs) { schedulePersist(getReports); return; }
      persistNow(getReports());
    }, delay);
    if (persistTimer && typeof persistTimer.unref === 'function') persistTimer.unref();
  }

  function dispatchPayload(body, entryOrBatch, { preferBeacon, items: batchItems }) {
    if (isTransportDisabled()) { droppedCount += batchItems.length; return; }
    if (isTransportSuspended()) {
      requeueFront(batchItems);
      saveOutbox();
      return false;
    }
    if (isInBackoff()) {
      hasPendingRetry = true;
      requeueFront(batchItems);
      saveOutbox();
      scheduleRetryTimer();
      return;
    }
    if (typeof customSend === 'function') {
      try {
        customSend(endpoint, body, entryOrBatch);
        if (batchItems.some(item => item.saved)) saveOutbox(batchItems);
        return true;
      } catch { return false; }
    }
    const requestEpoch = epoch;
    let timeoutTimer = null;
    function finishFetch() {
      if (timeoutTimer !== null) clearTimeout(timeoutTimer);
      if (requestEpoch !== epoch) return false;
      for (const item of batchItems) pendingFetch.delete(item);
      inFlight = Math.max(0, inFlight - 1);
      return true;
    }
    try {
      const beaconFn = typeof sendBeaconFn === 'function' ? sendBeaconFn : (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' ? (u, b) => navigator.sendBeacon(u, b) : null);
      const doFetch = typeof fetchFn === 'function' ? fetchFn : (typeof fetch === 'function' ? fetch : null);
      const sendViaBeacon = () => {
        // A browser accepting a beacon is not a collector acknowledgement.
        // Keep its seal for a fetch on resume/boot. Never beacon a replay.
        if (!beaconFn || batchItems.some(item => item.replay)) return false;
        try {
          if (!beaconFn(endpoint, typeof Blob !== 'undefined' ? new Blob([body], { type: 'text/plain;charset=UTF-8' }) : body)) return false;
        } catch { return false; }
        beaconed.push(...batchItems);
        if (beaconed.length > queueCap) beaconed.splice(0, beaconed.length - queueCap);
        saveOutbox();
        return true;
      };
      if (preferBeacon && sendViaBeacon()) return true;
      if (doFetch) {
        if (!preferBeacon && inFlight > 0) {
          requeueFront(batchItems);
          deferredFlush = true;
          saveOutbox();
          return false;
        }
        inFlight += 1;
        for (const item of batchItems) pendingFetch.add(item);
        if (preferBeacon) saveOutbox();
        let controller = null;
        if (!preferBeacon && requestTimeoutMs > 0 && typeof AbortController === 'function') {
          try {
            controller = new AbortController();
            timeoutTimer = setTimeout(() => { try { controller.abort(); } catch {} }, requestTimeoutMs);
            if (timeoutTimer && typeof timeoutTimer.unref === 'function') timeoutTimer.unref();
          } catch { controller = null; timeoutTimer = null; }
        }
        Promise.resolve(doFetch(endpoint, {
          method: 'POST', mode: 'cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body, ...(controller ? { signal: controller.signal } : {}),
        })).then((res) => {
          if (!finishFetch()) return;
          if (!res) { recordFailure(0, 'empty-response', false, batchItems); return; }
          const status = Number(res.status) || 0, retryAfterMs = parseRetryAfterMs(readHeader(res, 'Retry-After'));
          // A successful response can also ask us to wait before the next batch.
          if (retryAfterMs > 0) {
            retryAfterUntil = Math.max(retryAfterUntil, now() + retryAfterMs);
            backoffUntil = Math.max(backoffUntil, retryAfterUntil);
          }
          const sampleHdr = readHeader(res, 'X-Telemetry-Sample').trim();
          const nextSampleRate = sampleHdr !== '' ? Number(sampleHdr) : NaN;
          if (res.ok) {
            recordSuccess(status, nextSampleRate, batchItems);
            try { if (res.body && typeof res.body.cancel === 'function') res.body.cancel().catch(() => {}); } catch {}
            if (inFlight === 0 && sendQueue.length > 0 && !isTransportBlocked() && (deferredFlush || batchTimer === null)) {
              if (batchTimer !== null) { clearTimeout(batchTimer); batchTimer = null; }
              deferredFlush = false;
              batchTimer = setTimeout(() => { batchTimer = null; flushSendQueue({ preferBeacon: false }); }, 20);
              if (batchTimer && typeof batchTimer.unref === 'function') batchTimer.unref();
            }
            return;
          }
          if (status === 401 || status === 403 || status === 404 || status === 405 || status === 410) {
            recordFailure(status, `http-${status}`, true, batchItems);
            return;
          }
          if (status === 413) {
            lastStatus = 413; lastError = 'http-413'; droppedCount += batchItems.length;
            saveOutbox(batchItems);
            return;
          }
          recordFailure(status, `http-${status}`, false, batchItems);
        }, (err) => {
          if (!finishFetch()) return;
          recordFailure(0, (err?.name === 'AbortError') ? 'timeout' : 'network-error', false, batchItems);
        }).catch(() => {});
        return true;
      }
      if (!preferBeacon && sendViaBeacon()) return true;
      // Neither fetch nor sendBeacon accepted it (e.g. beacon returned false on hidden): keep in outbox for next boot.
      hasPendingRetry = true;
      requeueFront(batchItems);
      saveOutbox();
      return false;
    } catch {
      if (finishFetch()) recordFailure(0, 'network-error', false, batchItems);
      return false;
    }
  }

  function takeNextBatch() {
    if (sendQueue.length === 0) return [];
    const batch = [];
    let bytes = 0;
    while (sendQueue.length > 0 && batch.length < batchMaxItems) {
      const next = sendQueue[0];
      const nextBytes = next.bytes + 1;
      if (batch.length > 0 && bytes + nextBytes + BATCH_OVERHEAD > batchLimit) break;
      batch.push(sendQueue.shift());
      bytes += nextBytes;
    }
    recomputeQueueBytes();
    return batch;
  }

  function flushSendQueue({ preferBeacon = false } = {}) {
    clearBatchTimer();
    // A foreground fetch may still be pending even with no new frames.
    if (preferBeacon && pendingFetch.size) saveOutbox();
    pruneAcknowledged();
    if (sendQueue.length === 0) { deferredFlush = false; return; }
    if (isTransportDisabled()) {
      droppedCount += sendQueue.length;
      clearSendQueue();
      return;
    }
    if (isTransportSuspended()) {
      clearRetryTimer();
      saveOutbox();
      return;
    }
    if (isInBackoff()) {
      hasPendingRetry = true;
      saveOutbox();
      if (!preferBeacon) scheduleRetryTimer();
      return;
    }
    if (!preferBeacon && typeof customSend !== 'function' && inFlight > 0) {
      deferredFlush = true;
      if (!isTransportBlocked() && batchTimer === null) {
        batchTimer = setTimeout(() => { batchTimer = null; flushSendQueue({ preferBeacon: false }); }, Math.min(250, Math.max(50, batchDelayMs || 100)));
        if (batchTimer && typeof batchTimer.unref === 'function') batchTimer.unref();
      }
      return;
    }
    deferredFlush = false;
    const maxBatches = preferBeacon ? 4 : 1;
    for (let bIdx = 0; bIdx < maxBatches && sendQueue.length > 0; bIdx++) {
      const batch = takeNextBatch();
      if (batch.length === 0) break;
      if (sendQueue.length > 0) deferredFlush = true;
      const ok = batch.length === 1
        ? dispatchPayload(batch[0].json, batch[0].entry, { preferBeacon, items: batch })
        : dispatchPayload(`{"episodes":[${batch.map((b) => b.json).join(',')}]}` , batch.map((b) => b.entry), { preferBeacon, items: batch });
      if (!ok) break;
    }
  }

  function sendToCollector(entry, reason = 'auto', preSerializedJson = null) {
    if (!eligibleForCollector(entry)) return;
    if (isTransportDisabled()) { droppedCount += 1; clearSendQueue(); return; }
    if (isTransportSuspended()) return;
    if (reason !== 'marker' && sampleRate < 1 && random() >= sampleRate) { droppedCount += 1; return; }
    const preferBeacon = reason === 'hidden' || reason === 'pagehide';
    const item = wireItem(entry, typeof preSerializedJson === 'string' ? preSerializedJson : JSON.stringify(entry));
    if (!item) { droppedCount++; return; }
    if (isInBackoff()) {
      hasPendingRetry = true;
      enqueueItem(item);
      saveOutbox();
      if (!preferBeacon) scheduleRetryTimer();
      return;
    }
    const immediate = batchDelayMs <= 0 || preferBeacon || reason === 'idle-sleep' || reason === 'marker' || reason === 'visit';
    if (immediate) {
      if (sendQueue.length > 0 || (!preferBeacon && typeof customSend !== 'function' && inFlight > 0)) {
        enqueueItem(item);
        if (preferBeacon) saveOutbox();
        flushSendQueue({ preferBeacon });
        return;
      }
      dispatchPayload(item.json, item.entry, { preferBeacon, items: [item] });
      return;
    }
    if (sendQueue.length > 0 && (sendQueueBytes + item.bytes + 1 + BATCH_OVERHEAD > batchLimit || sendQueue.length >= batchMaxItems)) flushSendQueue({ preferBeacon: false });
    enqueueItem(item);
    if (sendQueue.length >= batchMaxItems || sendQueueBytes >= batchLimit) { flushSendQueue({ preferBeacon: false }); return; }
    if (batchTimer === null) {
      batchTimer = setTimeout(() => { batchTimer = null; flushSendQueue({ preferBeacon: false }); }, batchDelayMs);
      if (batchTimer && typeof batchTimer.unref === 'function') batchTimer.unref();
    }
  }

  function retryNow({ resetBackoff = false } = {}) {
    if (isTransportDisabled() || isTransportSuspended()) return false;
    if (beaconed.length && (typeof fetchFn === 'function' || typeof fetch === 'function')) {
      for (const item of beaconed) item.replay = true;
      requeueFront(beaconed.splice(0));
      hasPendingRetry = true;
    }
    if (sendQueue.length === 0 || !hasPendingRetry) return false;
    // Reconnecting can end a network retry delay. The server may still be busy.
    if (resetBackoff) { backoffUntil = retryAfterUntil; clearRetryTimer(); }
    // A hidden beacon saved during a successful Retry-After can be the
    // first item queued. On resume it has no foreground retry timer yet.
    if (isInBackoff()) { scheduleRetryTimer(); return false; }
    if (inFlight > 0) return false;
    flushSendQueue({ preferBeacon: false });
    return true;
  }

  function setEndpoint(url) {
    const next = resolveEndpointSetting(typeof url === 'string' ? url.trim() : '');
    if (next && (sendQueue.length || pendingFetch.size || beaconed.length)) saveOutbox();
    if (!next) forgetPending();
    else {
      clearSendQueue();
      pendingFetch.clear();
      beaconed.length = inFlight = 0;
      epoch++;
    }
    resetTransportHealth();
    endpoint = next;
    outboxKey = destinationKey(endpoint);
    scheduleOutbox();
    return endpoint;
  }

  // Hydrate bounded localStorage outbox from any prior session/offline outage and schedule a non-blocking drain.
  function scheduleOutbox() {
    if (loadOutbox() > 0) {
      hasPendingRetry = true;
      scheduleRetryTimer(batchDelayMs > 0 ? Math.min(1000, batchDelayMs) : 20);
    }
  }
  scheduleOutbox();
  const outboxCount = () => beaconed.length + (hasPendingRetry ? sendQueue.length : 0);

  function setSleeping(v) {
    const next = !!v;
    if (sleeping === next) return;
    sleeping = next;
    if (sleeping) {
      clearBatchTimer();
      clearRetryTimer();
      clearPersistTimer();
      if (sendQueue.length || pendingFetch.size || beaconed.length) saveOutbox();
    }
  }

  return {
    loadStoredReports, persistNow, schedulePersist, isPersistDirty: () => persistDirty,
    flushSendQueue, sendToCollector, setEndpoint, retryNow, persistOutbox: saveOutbox,
    setSleeping, isSleeping: () => sleeping,
    getOutboxCount: outboxCount,
    getEndpoint: () => endpoint, hasExplicitEndpointParam: () => hasExplicitEndpointParam,
    getTransportState: () => ({ endpoint, circuitOpen, consecutiveFailures, backoffUntil, inFlight, droppedCount, queuedCount: sendQueue.length, outboxCount: outboxCount(), sampleRate, lastStatus, lastError, sleeping }),
    close() { flushSendQueue({ preferBeacon: true }); if (sendQueue.length > 0) saveOutbox(); clearRetryTimer(); clearPersistTimer(); },
  };
}

// A wheel stream can send hundreds of events in one gesture. Leave its
// existing wake-up in place, and move just the quiet deadline. If input
// continued, wake once more for the remainder. No interval while idle.
export function quietTimer(delay, done, { unref = false, clock = () => performance.now() } = {}) {
  let handle = null, deadline = null;
  function start(ms) {
    handle = setTimeout(wake, ms);
    if (unref) handle?.unref?.();
  }
  function wake() {
    handle = null;
    const left = deadline === null ? 0 : deadline - clock();
    deadline = null;
    if (left > 0) start(Math.ceil(left));
    else done();
  }
  return {
    pending: () => handle !== null,
    reset() {
      if (handle === null) start(delay);
      else deadline = clock() + delay;
    },
    cancel() {
      if (handle !== null) clearTimeout(handle);
      handle = deadline = null;
    },
  };
}

/** Create DOM pointer/wheel/slider capture + batching controller for `createSkipLogger`. */
export function createGestureCaptureController({
  now, perfNow, cleanupFns, getEpisodeStartMs, getEpisodeStartPerfMs, getSync,
  getSyncCursor = null, getPaneDrawSerial = null, getTotalDrawSerial = null,
  nextInputSeq = null, getGhostCursor = null, noteInteractionCancelled = null,
  snapshotFidelity, readFluidMotion, snapshotPaintState, getGhostWindowMax,
  readCurrentZoom, readCurrentGhostSerial, getWheelKind, noteActivity, noteInteractionStart,
  noteZoomSample, recordAction, recordEvent = null, noteNoopClick = null, pushTrace, getEventSeq = null, getJsErrorCount = null,
  getAddressHash = null, pushSwipe, getSwipeCount, getTierEventCount, samplePendingLatencies,
  sampleSwipeRuntime, finalizeOpenSwipe, setOpenSwipe, onMotionEnd,
} = {}) {
  let wheelBatch = null, slideBatch = null, lastDragEndAt = -1e9;
  const wheelBatchTimer = quietTimer(260, flushWheelBatch, { unref: true });
  const slideBatchTimer = quietTimer(360, flushSlideBatch);
  // The Jets can draw a frame after contact before the hand moves at all.
  // Start at the first nonzero movement sample (or the start of Play).
  // Keep the same trace object through an early lift so a later draw can fill it.
  let pendingCamera = null, lastCamera = null, cameraResponse = null;
  function eventStamp(stamp, seen) {
    // DOMHighResTimeStamp shares the performance clock. A zero, a
    // timestamp from another origin or a future time is not a zero wait.
    return Number.isFinite(stamp) && stamp > 0 && stamp <= seen ? stamp : null;
  }
  function startCamera(op, stamp, trace = {}, seen = perfNow()) {
    const eventAt = eventStamp(stamp, seen);
    pendingCamera = { op, at: eventAt ?? seen, seen, trace, hasStamp: eventAt !== null };
    return trace;
  }
  function noteCameraFrame(px, turn = 0) {
    if (!pendingCamera || !(px > 0.1 || Math.abs(turn) > 1e-9)) return;
    const { op, at, seen, trace, released, hasStamp, sealedKind } = pendingCamera;
    pendingCamera = null;
    const firstFrameMs = round1(perfNow() - at), dispatchMs = hasStamp ? round1(seen - at) : null;
    // These two numbers survive the collector's trace filter. actualMs runs
    // through submission of the changed picture, not its arrival on screen.
    trace.actualMs = firstFrameMs;
    if (op !== 'play' && hasStamp) trace.ms = dispatchMs;
    if (sealedKind) {
      // Only one start can span a report boundary. The input belongs
      // to the earlier report. This one saw only the changed picture.
      cameraResponse = { kind: sealedKind, actualMs: firstFrameMs };
      if (op !== 'play' && hasStamp) cameraResponse.ms = dispatchMs;
    } else if (released) {
      const observation = pointerMotion(released);
      if (observation) pushTrace(observation);
    }
    lastCamera = { op, firstFrameMs, dispatchMs, stepPx: px > 0 ? round1(px) : null };
  }
  let boundNoopWin = null, boundNoopHandler = null;
  const activePointers = new Map();
  let nextPair = 0, lastPair = null;
  function trackTouch(p, ev, ms) {
    if (!p.touchPath) return;
    const r = p.rect, x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    // Clamping a contact outside its pane would manufacture an arc
    // along the edge. Keep only the summary when the path is uncertain.
    if (p.touchPath.length >= MAX_TOUCH_POINTS || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) {
      p.touchPath = null;
      return;
    }
    p.touchPath.push([Math.max(0, Math.round(ms)), Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
  }
  // A contact can outlive its episode. Only movement in this window
  // belongs here. Never invent another pointerdown or duplicate a swipe.
  function pointerMotion(p) {
    const timed = !p.cameraReported && Number.isFinite(p.camera?.actualMs);
    if (!p.windowMoves && !timed) return null;
    const first = p.windowMoves ? p.windowFirst : perfNow();
    return {
      op: 'pointer-motion', kind: p.op, target: p.target,
      ...(p.inputKind ? { ptr: p.inputKind } : {}),
      t: Math.max(0, Math.round(first - getEpisodeStartPerfMs())),
      dt: p.windowMoves ? Math.max(0, Math.round(p.windowLast - first)) : 0,
      events: p.windowMoves,
      ...(timed ? { actualMs: p.camera.actualMs, ms: p.camera.ms } : {}),
    };
  }
  function openPointerMotions() {
    const steps = [];
    for (const p of activePointers.values()) {
      const step = pointerMotion(p);
      if (step) steps.push(step);
    }
    return steps;
  }
  function splitPointers() {
    cameraResponse = null;
    // On lift a complete drag acquires its op and joins the trace. Once
    // sealed it must not be patched by the next draw. Keep the timing
    // clock, and report a late response without claiming another move.
    if (pendingCamera?.trace.op) {
      const { op, trace } = pendingCamera;
      pendingCamera.trace = {};
      if (op === 'drag') pendingCamera.released = {
        op, target: 'pattern', inputKind: trace.ptr, camera: pendingCamera.trace, windowMoves: 0,
      };
      else if (op === 'play') pendingCamera.sealedKind = 'play';
      else if (trace.routed === 'pan' || trace.routed === 'zoom') pendingCamera.sealedKind = 'wheel-' + trace.routed;
    }
    for (const p of activePointers.values()) {
      p.split = true;
      p.touchPath = null;
      p.windowMoves = 0;
      if (Number.isFinite(p.camera?.actualMs)) p.cameraReported = true;
    }
  }
  const deadClickCleanups = new Set();

  function unbindWindowNoop() {
    if (boundNoopWin && boundNoopHandler && typeof boundNoopWin.removeEventListener === 'function') {
      try { boundNoopWin.removeEventListener('orbiflow:ui-noop', boundNoopHandler); } catch {}
    }
    boundNoopWin = null;
    boundNoopHandler = null;
  }

  function bindWindowNoop() {
    if (typeof noteNoopClick !== 'function') return;
    const win = typeof window !== 'undefined' ? window : null;
    if (!win || typeof win.addEventListener !== 'function') return;
    if (boundNoopWin === win) return;
    unbindWindowNoop();
    boundNoopWin = win;
    boundNoopHandler = (ev) => {
      const detail = ev && ev.detail && typeof ev.detail === 'object' ? ev.detail : {};
      noteNoopClick(detail);
    };
    win.addEventListener('orbiflow:ui-noop', boundNoopHandler);
    cleanupFns.push(unbindWindowNoop);
  }

  function readSyncStartCounters() {
    if (typeof getSyncCursor === 'function') {
      const c = getSyncCursor();
      if (c && typeof c === 'object') return c;
    }
    return getSync();
  }

  function captureStartCounters(st0, fid0, pane = 'pattern') {
    const gCur = typeof getGhostCursor === 'function' ? getGhostCursor() : null;
    const gSerial = gCur && Number.isFinite(gCur.serial) ? gCur.serial : readCurrentGhostSerial();
    const gGen = gCur && Number.isFinite(gCur.generation) ? gCur.generation : (Number.isFinite(fid0?.ghostGeneration) ? fid0.ghostGeneration : (Number.isFinite(fid0?.ghost?.generation) ? fid0.ghost.generation : null));
    return {
      startFrames: st0 ? (Number(st0.frames) || 0) : 0,
      startSkips: st0 ? (Number(st0.skips) || 0) : 0,
      startSyncGen: st0 && Number.isFinite(st0.generation) ? st0.generation : null,
      startPops: fid0 ? (Number(fid0.pops) || 0) : 0,
      startTierEventsIdx: getTierEventCount(),
      startGhostSerial: gSerial,
      startGhostGen: gGen,
      startGhostCursor: gSerial !== null ? (gGen !== null ? { serial: gSerial, generation: gGen } : gSerial) : null,
      startGhostMax: Number(fid0?.ghost?.maxScore) || Number(fid0?.ghostMax) || 0,
      startGhostFrames: Number(fid0?.ghost?.ghostFrames) || 0,
      startHandoverWorst: (st0 && typeof st0.handoverMs === 'object' && st0.handoverMs !== null) ? (Number(st0.handoverMs.worst) || 0) : 0,
      startDrawSerial: typeof getPaneDrawSerial === 'function' ? getPaneDrawSerial(pane) : 0,
      startTotalDrawSerial: typeof getTotalDrawSerial === 'function' ? getTotalDrawSerial() : 0,
    };
  }

  function flushWheelBatch(stOverride = null, leavingZoom = undefined) {
    wheelBatchTimer.cancel();
    if (!wheelBatch) return;
    const hasDrawSerials = typeof getTotalDrawSerial === 'function' && getTotalDrawSerial() > 0;
    if (!hasDrawSerials && !wheelBatch.backgrounded && (wheelBatch.firstEventDrawMs === null || wheelBatch.lastEventDrawMs === null)) {
      samplePendingLatencies();
    }
    const b = wheelBatch; wheelBatch = null;
    // A fast reversal can return to its start. Only ignore a wholly idle batch.
    if (!(b.maxDeltaPx > 0)) return;

    const cur = stOverride || (typeof getSyncCursor === 'function' ? getSyncCursor() : null);
    let st = stOverride || (cur ? null : getSync());
    const fid = snapshotFidelity();
    let gw = null, ghostMax = 0, ghostFrames = 0;
    if (b.startGhostCursor !== null && typeof getGhostWindowMax === 'function') {
      try {
        gw = getGhostWindowMax(b.startGhostCursor, { peek: true });
        ghostMax = gw && gw.samples > 0 ? (Number(gw.maxScore) || 0) : 0;
        ghostFrames = gw && gw.samples > 0 ? Math.max(0, Math.round(Number(gw.ghostFrames) || 0)) : 0;
      } catch { /* ignore */ }
    } else if (fid) {
      const gScore = Number(fid.ghost?.score) || 0, gMaxNow = Number(fid.ghost?.maxScore) || Number(fid.ghostMax) || 0;
      ghostMax = Math.max(gScore, gMaxNow > (b.startGhostMax || 0) ? gMaxNow : 0);
      ghostFrames = Math.max(0, Math.round((Number(fid.ghost?.ghostFrames) || 0) - (b.startGhostFrames || 0)));
    }
    b.ghostMax = ghostMax; b.ghostFrames = ghostFrames;
    const firstDrawMs = b.firstEventDrawMs !== null ? b.firstEventDrawMs : b.firstFrameMs;
    if (firstDrawMs === null && !b.firstDrawMissingReason) {
      b.firstDrawMissingReason = b.backgrounded ? 'backgrounded-before-draw' : 'no-draw-before-flush';
    }
    // A newly selected picture can have a different zoom before the
    // logger receives its view-change notification.
    const endZoom = leavingZoom === undefined ? readCurrentZoom() : leavingZoom;
    if (endZoom !== null) { b.endZoom = endZoom; noteZoomSample(endZoom); }
    if (!b.wheelKind && typeof getWheelKind === 'function') try { b.wheelKind = String(getWheelKind() || '').slice(0, 16); } catch {}
    const zoomed = Number.isFinite(b.startZoom) && Number.isFinite(b.endZoom) && Math.abs(b.endZoom - b.startZoom) > 1e-3;
    b.routed = zoomed || b.op === 'zoom' ? 'zoom' : 'pan';
    const epStartMs = getEpisodeStartMs(), epStartPerfMs = getEpisodeStartPerfMs();
    pushTrace(Object.assign(b.camera || {}, formatWheelStep(b, epStartMs)));

    const framesNow = cur ? (Number(cur.frames) || 0) : (st ? (Number(st.frames) || 0) : (b.startFrames || 0));
    const skipsNow = cur ? (Number(cur.skips) || 0) : (st ? (Number(st.skips) || 0) : (b.startSkips || 0));
    const syncReset = cur && b.startSyncGen !== null && Number.isFinite(cur.generation) && cur.generation !== b.startSyncGen;
    const frames = syncReset ? Math.max(0, framesNow) : Math.max(0, framesNow - (b.startFrames || 0));
    const skips = syncReset ? Math.max(0, skipsNow) : Math.max(0, skipsNow - (b.startSkips || 0));
    const pops = Math.max(0, (fid ? (Number(fid.pops) || 0) : (b.startPops || 0)) - (b.startPops || 0));
    const tierChanges = Math.max(0, getTierEventCount() - (b.startTierEventsIdx || 0));

    if ((ghostMax >= 0.40 || skips > 0 || pops > 0) && getSwipeCount() < MAX_SWIPES_PER_EPISODE) {
      if (!st && skips > 0) st = getSync();
      let handedMaxMs = 0;
      for (const ev of (Array.isArray(st?.events) ? st.events : [])) {
        if (ev && relMsFromEventTime(ev.at, epStartMs, epStartPerfMs) >= (b.startRelMs || 0)) {
          const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
          if (Number.isFinite(hm) && hm > handedMaxMs) handedMaxMs = hm;
        }
      }
      if (frames > 0 && st && typeof st.handoverMs === 'object' && st.handoverMs !== null) {
        const wMs = Number(st.handoverMs.worst ?? 0);
        if (Number.isFinite(wMs) && wMs > (b.startHandoverWorst || 0) && wMs > handedMaxMs) handedMaxMs = wMs;
      }
      const dt = Math.max(0, Math.round(b.lastAt - b.t0));
      const dist = Math.hypot(b.dx / Math.max(1, b.rectW || 1), b.dy / Math.max(1, b.rectH || 1));
      // Mean travel speed is a lower bound on peak speed even for a closed path.
      const vPeakPx = Math.max(Number(gw?.scrollVelPx) || 0, dt > 0 ? b.travel / (dt / 1000) : (b.maxDeltaPx || 0) * 60);
      pushSwipe(formatSwipeEntry({
        op: b.op, target: b.target, t: Math.max(0, Math.round(b.t0 - epStartMs)), dt,
        x0: round3(b.x), y0: round3(b.y), x1: round3(b.x), y1: round3(b.y), dist: round3(dist), pathLen: round3(b.pathLen),
        straightness: round3(clamp01(dist / b.pathLen)), angleDeg: Math.round(((Math.atan2(b.dy, b.dx) * 180 / Math.PI) + 360) % 360),
        dir: swipeDirFromDelta(b.absX, b.absY), flick: false, ptr: 'wheel', fingers: b.op === 'zoom' ? 2 : 1,
        vMean: dt > 0 ? round3(b.pathLen / (dt / 1000)) : 0, vRelease: 0,
        vPeakPx: round1(vPeakPx), stepMaxPx: round1(Math.max(Number(gw?.stepPx) || 0, b.maxDeltaPx || 0)), ghostMax, ghostFrames,
      }, {
        frames, skips, pops, tierChanges, coastMs: 0,
        firstFrameMs: firstDrawMs,
        inputToDrawMs: firstDrawMs,
        inputToHandoffMs: b.inputToHandoffMs,
        inputToShownMs: b.inputToShownMs,
        firstDrawMissingReason: firstDrawMs === null ? b.firstDrawMissingReason : null,
        handedMaxMs, surrogate: false,
      }));
    }
  }

  function flushSlideBatch() {
    slideBatchTimer.cancel();
    if (!slideBatch) return;
    const b = slideBatch; slideBatch = null;
    pushTrace(formatSlideStep(b, getEpisodeStartMs()));
  }

  let scrubBatch = null, scrubTimer = null;
  function cancelPendingTimers() {
    wheelBatchTimer.cancel();
    slideBatchTimer.cancel();
    if (scrubTimer !== null) { clearTimeout(scrubTimer); scrubTimer = null; }
    scrubBatch = null;
    for (const fn of [...deadClickCleanups]) fn();
  }

  function attachGestureCapture({ patternEl = null, patternEls = null, getPatternRect = null, surfaceEl = null, surfaceEls = null, getSurfaceRect = null, cardsEl = null, isPainting = null } = {}) {
    bindWindowNoop();
    const lastSliderVal = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    const seenEvents = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
    const boundTargets = new Map();
    const dedup = (fn) => (ev) => {
      if (seenEvents && ev && typeof ev === 'object') {
        if (seenEvents.has(ev)) return;
        seenEvents.add(ev);
      }
      fn(ev);
    };

    const bindPointerTarget = (el, targetKind, isPrimary = false) => {
      if (!el || typeof el.addEventListener !== 'function') return;
      let cachedRect = null;
      // Share the primary renderer's bounds (including its scroll and resize
      // invalidations) instead of measuring the same canvas again; sibling canvases (#p2, #zipc, #unfc) measure themselves.
      const sharedRect = isPrimary ? (targetKind === 'pattern' ? getPatternRect : getSurfaceRect) : null;
      const getRect = sharedRect || (() => cachedRect || (cachedRect = typeof el.getBoundingClientRect === 'function'
        ? el.getBoundingClientRect() : { left: 0, top: 0, width: el.clientWidth || 1, height: el.clientHeight || 1 }));
      const invalidateRect = () => { cachedRect = null; };
      let resizeObserver = null;
      if (typeof ResizeObserver === 'function') { try { resizeObserver = new ResizeObserver(invalidateRect); resizeObserver.observe(el); } catch { resizeObserver = null; } }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('resize', invalidateRect, { passive: true });

      const onDown = (ev) => {
        if (!ev || activePointers.has(ev.pointerId)) return;
        if (targetKind === 'pattern' && !activePointers.size) pendingCamera = null;
        flushWheelBatch(); flushSlideBatch();
        if (activePointers.size === 0) finalizeOpenSwipe(now());
        const rect = getRect(), w = Math.max(1, rect.width || el.clientWidth || 1), h = Math.max(1, rect.height || el.clientHeight || 1);
        const x0 = clamp01((ev.clientX - rect.left) / w), y0 = clamp01((ev.clientY - rect.top) / h);
        const op = targetKind === 'surface' ? 'surface-drag' : ((typeof isPainting === 'function' && isPainting()) ? 'paint' : 'drag');
        const t0 = now(), pt = perfNow(), st0 = readSyncStartCounters(), fid0 = snapshotFidelity(), fl0 = readFluidMotion();
        const inputSeq = typeof nextInputSeq === 'function' ? nextInputSeq() : 0;
        noteActivity(t0);
        const fingersNow = activePointers.size + 1;
        for (const existing of activePointers.values()) if (fingersNow > existing.maxFingers) existing.maxFingers = fingersNow;
        activePointers.set(ev.pointerId, {
          op, target: targetKind, t0, startPerfT: pt, perfT0: pt, lastT: pt, tailT: pt,
          x0, y0, x1: x0, y1: y0, tailX: x0, tailY: y0,
          pathLen: 0, vPeakPx: 0, stepMaxPx: 0, maxFingers: fingersNow, moved: 0,
          inputSeq,
          ...captureStartCounters(st0, fid0, targetKind),
          firstFrameMs: null, inputToDrawMs: null, inputToHandoffMs: null, inputToShownMs: null,
          firstDrawMissingReason: null, cancelled: false, backgrounded: false,
          ghostMax: 0, ghostFrames: 0,
          surrogate: !!fl0?.swipeSurrogateActive, startSurrogateFrames: Number(fl0?.swipeSurrogateFrames) || 0,
          rect, ptr: ev.pointerType || 'mouse', ownerEl: el,
          inputKind: ['mouse', 'pen', 'touch'].includes(ev.pointerType) ? ev.pointerType : null,
          windowMoves: 0, split: false, cameraReported: false,
        });
        lastPair = null;
        if (isPrimary && op === 'drag' && ev.pointerType === 'touch') {
          const p = activePointers.get(ev.pointerId);
          // Buffer from the first press, but export only paired gestures.
          p.touchPath = [];
          trackTouch(p, ev, 0);
          if (fingersNow === 2) {
            const other = activePointers.values().next().value;
            if (other.ownerEl === el && other.inputKind === 'touch' && other.op === 'drag'
                && !other.touchPair && !other.split) {
              nextPair = nextPair % 1000000 + 1;
              lastPair = p.touchPair = other.touchPair = nextPair;
              other.touchSlot = 0;
              p.touchSlot = 1;
              p.pairStart = other.pairStart = { armed: false };
            } else {
              other.touchPath = p.touchPath = null;
            }
          }
        }
        if (fingersNow > 2) for (const p of activePointers.values()) p.touchPath = null;
        recordAction(op); noteInteractionStart(op, targetKind, pt, inputSeq, st0 ? (Number(st0.frames) || 0) : 0);
      };
      const onMove = (ev) => {
        const p = activePointers.get(ev.pointerId);
        if (!p) return;
        noteActivity();
        const w = Math.max(1, p.rect.width || 1), h = Math.max(1, p.rect.height || 1);
        const nx = clamp01((ev.clientX - p.rect.left) / w), ny = clamp01((ev.clientY - p.rect.top) / h), pt = perfNow();
        if (p.touchPath) trackTouch(p, ev, pt - p.startPerfT);
        const dxNorm = nx - p.x1, dyNorm = ny - p.y1;
        p.pathLen += Math.hypot(dxNorm, dyNorm);
        const stepPx = Math.hypot(dxNorm * w, dyNorm * h);
        if (stepPx > 0) {
          if (!p.windowMoves) p.windowFirst = pt;
          p.windowLast = pt;
          p.windowMoves++;
          // One camera clock per pair, starting with the first move
          // while both contacts are down. The other finger may be still.
          if (p.pairStart && !p.pairStart.armed && activePointers.size === 2 && p.touchPair === lastPair) {
            p.pairStart.armed = true;
            // The second press starts the pair. Keep the pair's response
            // on that trace row even if the first finger moves first. Its
            // earlier single-finger response stays on the first row.
            const second = p.touchSlot === 1 ? p : [...activePointers.values()].find(q => q.touchSlot === 1);
            second.camera = startCamera('drag', ev.timeStamp, {}, pt);
          }
        }
        if (p.op === 'drag' && stepPx > 0 && !p.camera && p.maxFingers === 1) {
          // Keep the first sample, but arm only once the hand has crossed the
          // tap tolerance in pattern-gestures.js. A pen can tremble in place.
          if (!p.moved) { p.firstMove = ev.timeStamp; p.firstSeen = pt; }
          if (p.ptr === 'pen') p.moved = Math.max(p.moved, Math.abs(nx - p.x0) * w + Math.abs(ny - p.y0) * h);
          else p.moved += Math.abs(dxNorm) * w + Math.abs(dyNorm) * h;
          if (p.moved > 5) p.camera = startCamera('drag', p.firstMove, {}, p.firstSeen);
        }
        if (stepPx > p.stepMaxPx) p.stepMaxPx = stepPx;
        if (pt > p.lastT) { const instVPx = stepPx / Math.max(0.004, (pt - p.lastT) / 1000); if (instVPx > p.vPeakPx) p.vPeakPx = instVPx; }
        if (activePointers.size > p.maxFingers) p.maxFingers = activePointers.size;
        sampleSwipeRuntime(p, pt);
        if (pt - p.tailT >= 60) { p.tailX = p.x1; p.tailY = p.y1; p.tailT = p.lastT; }
        p.x1 = nx; p.y1 = ny; p.lastT = pt;
      };
      const onUp = (ev) => {
        const p = activePointers.get(ev.pointerId);
        if (!p) return;
        activePointers.delete(ev.pointerId);
        const cancelled = ev?.type === 'pointercancel';
        const tNow = now(), ptNow = perfNow(), epStartMs = getEpisodeStartMs();
        noteActivity(tNow);
        if (cancelled) {
          p.cancelled = true;
          if (p.firstFrameMs === null && !p.firstDrawMissingReason) p.firstDrawMissingReason = 'pointer-cancelled';
          if (typeof noteInteractionCancelled === 'function') noteInteractionCancelled(p.target, p.inputSeq, 'pointer-cancelled');
        } else {
          sampleSwipeRuntime(p, ptNow);
        }
        const dt = Math.max(0, Math.round(tNow - p.t0)), tailDt = Math.max(16, p.lastT - p.tailT);
        const tailDist = Math.hypot(p.x1 - p.tailX, p.y1 - p.tailY);
        const flick = !cancelled && tailDist > 0.025 && (tailDist / (tailDt / 1000)) > 0.35;
        const dx = p.x1 - p.x0, dy = p.y1 - p.y0, dist = Math.hypot(dx, dy), pathLen = Math.max(dist, p.pathLen);
        const swiped = flick || dist >= 0.012 || pathLen >= 0.015;
        if (swiped) lastDragEndAt = tNow;
        if (cancelled && pendingCamera?.trace === p.camera) pendingCamera = null;
        if (p.split) {
          const step = pointerMotion(p);
          if (step) pushTrace(step);
          if (p.camera && pendingCamera?.trace === p.camera) {
            // The first changed frame can land after lift, even in another
            // report. Its timing does not represent a new movement.
            p.windowMoves = 0;
            pendingCamera.released = p;
          }
          onMotionEnd();
          return;
        }
        const traceStep = {
          op: p.op, t: Math.max(0, Math.round(p.t0 - epStartMs)), dt,
          x0: round3(p.x0), y0: round3(p.y0), x1: round3(p.x1), y1: round3(p.y1), flick,
          ...(p.inputKind ? { ptr: p.inputKind } : {}),
          ...(cancelled ? { cancelled: true } : {}),
        };
        if (p.op === 'paint') {
          const ps = snapshotPaintState(true);
          if (ps) { if (Number.isFinite(ps.radius)) traceStep.brushPx = ps.radius; if (ps.ink) traceStep.ink = ps.ink; }
        }
        if (p.touchPair) {
          traceStep.touchPair = p.touchPair;
          traceStep.touchSlot = p.touchSlot;
          trackTouch(p, ev, dt);
          if (p.touchPath) {
            // Wall and monotonic clocks can round the last move to
            // adjacent milliseconds. The release still comes last.
            for (const point of p.touchPath) point[0] = Math.min(point[0], dt);
            traceStep.touchPath = p.touchPath;
          }
        }
        pushTrace(Object.assign(p.camera || {}, traceStep));
        if (swiped) {
          setOpenSwipe({
            op: p.op, target: p.target, t: Math.max(0, Math.round(p.t0 - epStartMs)), dt, upT: tNow,
            startT: p.t0, startRelMs: Math.max(0, Math.round(p.t0 - epStartMs)),
            startPerfT: p.startPerfT, perfT0: p.startPerfT, inputSeq: p.inputSeq,
            startDrawSerial: p.startDrawSerial, startTotalDrawSerial: p.startTotalDrawSerial,
            x0: round3(p.x0), y0: round3(p.y0), x1: round3(p.x1), y1: round3(p.y1),
            dist: round3(dist), pathLen: round3(pathLen), straightness: round3(pathLen > 1e-4 ? Math.min(1, dist / pathLen) : 1),
            angleDeg: Math.round(((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360), dir: swipeDirFromDelta(dx, dy),
            flick, ptr: p.ptr, fingers: p.maxFingers || 1,
            vMean: dt > 0 ? round3(dist / (dt / 1000)) : 0, vRelease: round3(tailDist / (tailDt / 1000)),
            vPeakPx: round1(p.vPeakPx), stepMaxPx: round1(p.stepMaxPx),
            startFrames: p.startFrames, startSkips: p.startSkips, startSyncGen: p.startSyncGen,
            startPops: p.startPops, startTierEventsIdx: p.startTierEventsIdx,
            startGhostSerial: p.startGhostSerial, startGhostGen: p.startGhostGen, startGhostCursor: p.startGhostCursor,
            startGhostMax: p.startGhostMax, startGhostFrames: p.startGhostFrames,
            startHandoverWorst: p.startHandoverWorst,
            firstFrameMs: p.firstFrameMs, inputToDrawMs: p.inputToDrawMs ?? p.firstFrameMs,
            inputToHandoffMs: p.inputToHandoffMs, inputToShownMs: p.inputToShownMs,
            firstDrawMissingReason: p.firstDrawMissingReason, cancelled, backgrounded: p.backgrounded,
            ghostMax: p.ghostMax, ghostFrames: p.ghostFrames,
            handedMaxMs: 0, surrogate: p.surrogate, startSurrogateFrames: p.startSurrogateFrames || 0,
          });
        }
        onMotionEnd();
      };
      const onWheel = (ev) => {
        if (!ev) return;
        const evMode = ev.deltaMode ?? 0, evDx = ev.deltaX ?? 0, evDy = ev.deltaY ?? 0;
        if (!Number.isFinite(evDx) || !Number.isFinite(evDy) || Math.max(Math.abs(evDx), Math.abs(evDy)) > 100000
          || !Number.isInteger(evMode) || evMode < 0 || evMode > 2) return;
        flushSlideBatch();
        const tNow = now(), pt = perfNow(); noteActivity(tNow);
        const op = (wheelIsPinch(ev) || wheelModHeld(ev, 'ctrl') || wheelModHeld(ev, 'meta')) ? 'zoom' : 'wheel';
        // Never sum different units, or run past the collector's bounds on
        // duration, events or deltas (including coalesced interior samples).
        if (wheelBatch && (wheelBatch.op !== op || wheelBatch.target !== targetKind || wheelBatch.deltaMode !== evMode
          || tNow < wheelBatch.lastAt || tNow - wheelBatch.lastAt > 250 || tNow - wheelBatch.t0 > 600000
          || wheelBatch.events >= 100000 || wheelBatch.absX + Math.abs(evDx) > 100000
          || wheelBatch.absY + Math.abs(evDy) > 100000)) flushWheelBatch();
        const seq = typeof nextInputSeq === 'function' ? nextInputSeq() : 0;
        let startedBatch = false;
        if (!wheelBatch) {
          startedBatch = true;
          const rect = getRect(), w = Math.max(1, rect.width || 1), h = Math.max(1, rect.height || 1);
          const st0 = readSyncStartCounters(), fid0 = snapshotFidelity(), z0 = readCurrentZoom();
          if (z0 !== null) noteZoomSample(z0);
          wheelBatch = {
            op, target: targetKind, t0: tNow, lastAt: tNow,
            startPerfT: pt, lastEventPerfT: pt, firstInputSeq: seq, lastInputSeq: seq,
            firstFrameMs: null, firstEventDrawMs: null, lastEventDrawMs: null, firstDrawLastEventMs: null,
            inputToHandoffMs: null, inputToShownMs: null, firstDrawMissingReason: null, backgrounded: false,
            lastEventStartFrames: st0 ? (Number(st0.frames) || 0) : 0,
            events: 0, maxGapMs: 0, startRelMs: Math.max(0, Math.round(tNow - getEpisodeStartMs())),
            dx: 0, dy: 0, maxDeltaPx: 0, deltaMode: evMode, wheelPath: [],
            absX: 0, absY: 0, pathLen: 0, travel: 0,
            wheelKind: typeof getWheelKind === 'function' ? (() => { try { return String(getWheelKind() || '').slice(0, 16); } catch { return ''; } })() : '',
            startZoom: z0, endZoom: z0, rectW: w, rectH: h,
            x: clamp01((ev.clientX - rect.left) / w), y: clamp01((ev.clientY - rect.top) / h),
            ...captureStartCounters(st0, fid0, targetKind),
          };
          noteInteractionStart(op, targetKind, pt, seq, st0 ? (Number(st0.frames) || 0) : 0);
        }
        const stamp = eventStamp(ev.timeStamp, pt);
        if (wheelBatch.events > 0) {
          // Keep the two clocks for the same interval, before any path
          // coalescing. A long gap between callbacks can also arise when
          // regularly spaced browser events wait for dispatch.
          const gapMs = pt - wheelBatch.lastEventPerfT;
          if (gapMs > wheelBatch.maxGapMs) {
            wheelBatch.maxGapMs = gapMs;
            wheelBatch.gapAtMs = tNow - wheelBatch.t0;
            const prev = wheelBatch.lastStamp;
            const comparable = stamp !== null && prev !== null && stamp >= prev;
            wheelBatch.gapEventMs = comparable ? stamp - prev : null;
            wheelBatch.gapDispatchMs = comparable ? pt - stamp : null;
          }
          wheelBatch.lastEventPerfT = pt;
          wheelBatch.lastInputSeq = seq;
          wheelBatch.lastEventDrawMs = null;
          if (typeof getSyncCursor === 'function') {
            const cNow = getSyncCursor();
            if (cNow) wheelBatch.lastEventStartFrames = Number(cNow.frames) || 0;
          }
        }
        wheelBatch.lastStamp = stamp;
        addWheelSample(wheelBatch, tNow, evDx, evDy);
        wheelBatch.absX += Math.abs(evDx);
        wheelBatch.absY += Math.abs(evDy);
        wheelBatch.pathLen += Math.hypot(evDx / wheelBatch.rectW, evDy / wheelBatch.rectH);
        const dMag = Math.hypot(evDx, evDy);
        wheelBatch.travel += dMag;
        if (targetKind === 'pattern' && dMag > 0 && !wheelBatch.camera) wheelBatch.camera = startCamera(op, stamp, {}, pt);
        if (dMag > wheelBatch.maxDeltaPx) wheelBatch.maxDeltaPx = dMag;
        wheelBatch.lastAt = tNow;
        if (!startedBatch && !(typeof getTotalDrawSerial === 'function' && getTotalDrawSerial() > 0) && wheelBatch.firstEventDrawMs === null) {
          samplePendingLatencies(pt);
        }
        wheelBatchTimer.reset();
        recordAction(op);
        if (startedBatch) onMotionEnd();
        else onMotionEnd({ hotWheel: true });
      };

      const onDownOnce = dedup(onDown);
      const onMoveOnce = dedup(onMove);
      const onUpOnce = dedup(onUp);
      const onWheelOnce = dedup(onWheel);
      boundTargets.set(el, { onDown: onDownOnce, onMove: onMoveOnce, onUp: onUpOnce, onWheel: onWheelOnce });

      el.addEventListener('pointerdown', onDownOnce, { passive: true });
      el.addEventListener('pointermove', onMoveOnce, { passive: true });
      el.addEventListener('pointerup', onUpOnce, { passive: true });
      el.addEventListener('pointercancel', onUpOnce, { passive: true });
      el.addEventListener('wheel', onWheelOnce, { passive: true });
      cleanupFns.push(() => {
        boundTargets.delete(el);
        for (const [pid, ptr] of activePointers.entries()) if (ptr.target === targetKind) activePointers.delete(pid);
        if (resizeObserver) { try { resizeObserver.disconnect(); } catch {} resizeObserver = null; }
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('resize', invalidateRect);
        el.removeEventListener('pointerdown', onDownOnce); el.removeEventListener('pointermove', onMoveOnce);
        el.removeEventListener('pointerup', onUpOnce); el.removeEventListener('pointercancel', onUpOnce); el.removeEventListener('wheel', onWheelOnce);
      });
    };

    const patList = [];
    if (patternEl) patList.push(patternEl);
    if (Array.isArray(patternEls)) for (const e of patternEls) if (e && !patList.includes(e)) patList.push(e);
    const surfList = [];
    if (surfaceEl) surfList.push(surfaceEl);
    if (Array.isArray(surfaceEls)) for (const e of surfaceEls) if (e && !surfList.includes(e)) surfList.push(e);
    for (const el of patList) bindPointerTarget(el, 'pattern', el === patternEl);
    for (const el of surfList) bindPointerTarget(el, 'surface', el === surfaceEl);

    // Capture on window before ancestor capture stopPropagation() hooks (e.g. stage2 for #p2 Commas, #zipview for #zipc).
    if (boundTargets.size > 0 && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const findBoundForTarget = (target) => {
        if (!target) return null;
        const direct = boundTargets.get(target);
        if (direct) return direct;
        for (const [el, h] of boundTargets.entries()) {
          if (typeof el.contains === 'function' && el.contains(target)) return h;
        }
        return null;
      };
      const onWinDown = (ev) => { const h = findBoundForTarget(ev?.target); if (h) h.onDown(ev); };
      const onWinMove = (ev) => {
        const p = ev ? activePointers.get(ev.pointerId) : null;
        const h = (p?.ownerEl && boundTargets.get(p.ownerEl)) || findBoundForTarget(ev?.target);
        if (h) h.onMove(ev);
      };
      const onWinUp = (ev) => {
        const p = ev ? activePointers.get(ev.pointerId) : null;
        const h = (p?.ownerEl && boundTargets.get(p.ownerEl)) || findBoundForTarget(ev?.target);
        if (h) h.onUp(ev);
      };
      const onWinWheel = (ev) => { const h = findBoundForTarget(ev?.target); if (h) h.onWheel(ev); };
      window.addEventListener('pointerdown', onWinDown, { capture: true, passive: true });
      window.addEventListener('pointermove', onWinMove, { capture: true, passive: true });
      window.addEventListener('pointerup', onWinUp, { capture: true, passive: true });
      window.addEventListener('pointercancel', onWinUp, { capture: true, passive: true });
      window.addEventListener('wheel', onWinWheel, { capture: true, passive: true });
      cleanupFns.push(() => {
        window.removeEventListener('pointerdown', onWinDown, true);
        window.removeEventListener('pointermove', onWinMove, true);
        window.removeEventListener('pointerup', onWinUp, true);
        window.removeEventListener('pointercancel', onWinUp, true);
        window.removeEventListener('wheel', onWinWheel, true);
        boundTargets.clear();
      });
    }

    if (cardsEl && typeof cardsEl.addEventListener === 'function') {
      const onInput = (ev) => {
        const input = ev?.target;
        if (!input || input.tagName !== 'INPUT' || input.type !== 'range') return;
        flushWheelBatch();
        const tNow = now(), idStr = String(input.id || ''), card = input.closest?.('.card');
        const cutId = card?.dataset?.cut ? String(card.dataset.cut) : idStr.replace(/^(?:len|tw)/, '');
        const param = idStr.startsWith('tw') ? 'tw' : 'len', val = Number(input.value);
        if (!Number.isFinite(val)) return;
        if (slideBatch && (slideBatch.cutId !== cutId || slideBatch.param !== param || tNow - slideBatch.lastAt > 350)) flushSlideBatch();
        if (!slideBatch) {
          const defVal = Number(input.defaultValue);
          const from = lastSliderVal?.has(input) ? lastSliderVal.get(input) : (Number.isFinite(defVal) ? defVal : val);
          slideBatch = { op: 'slide', t0: tNow, lastAt: tNow, cutId, param, from, to: val };
        } else { slideBatch.to = val; slideBatch.lastAt = tNow; }
        lastSliderVal?.set(input, val);
        slideBatchTimer.reset();
        recordAction('slide'); onMotionEnd();
      };
      const onChange = (ev) => {
        const input = ev?.target;
        if (!input || input.tagName !== 'INPUT' || input.type !== 'range') return;
        const val = Number(input.value);
        if (lastSliderVal && Number.isFinite(val)) lastSliderVal.set(input, val);
        flushSlideBatch(); onMotionEnd();
      };
      cardsEl.addEventListener('input', onInput, { passive: true });
      cardsEl.addEventListener('change', onChange, { passive: true });
      cleanupFns.push(() => { cardsEl.removeEventListener('input', onInput); cardsEl.removeEventListener('change', onChange); });
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && typeof MutationObserver === 'function' && typeof recordEvent === 'function') {
      let lastLiveClick = { btn: null, at: -1e9 };
      const isCatalogOpenNow = () => {
        try {
          const dlg = typeof document.getElementById === 'function' ? document.getElementById('famous') : null;
          return !!(dlg && (dlg.open || (typeof dlg.hasAttribute === 'function' && dlg.hasAttribute('open'))));
        } catch { return false; }
      };
      const classifyEvalControl = (btn, rawLabel) => {
        const id = String(btn.id || '');
        if (id === 'unf-fold' || id === 'unf-next') return { op: 'unfold-step', detail: { id, label: btn.dataset?.state || rawLabel } };
        if (id === 'zip-next') return { op: 'zip-step', detail: { id, dir: 1, label: btn.dataset?.state || rawLabel } };
        if (id === 'cut') return { op: 'cut', detail: { id, label: rawLabel } };
        if (id === 'reset2' || id === 'reset3' || id === 'startover') return { op: 'reset', detail: { id, label: rawLabel } };
        if (id === 'print-tc' || btn.closest?.('#tc-pop')) return { op: 'tc', detail: { ...(id ? { id } : {}), label: rawLabel } };
        if (btn.closest?.('#path-pop')) return { op: 'play-path', detail: { ...(id ? { id } : {}), label: rawLabel } };
        return null;
      };
      const onClickCapture = (ev) => {
        const btn = ev?.target?.closest?.('button, [role="button"]');
        if (!btn || ev.defaultPrevented || btn.disabled || btn.getAttribute?.('aria-disabled') === 'true' || btn.isConnected === false) return;
        if (now() - lastDragEndAt < 120) return;
        const clickT = now();
        const seq0 = getEventSeq ? getEventSeq() : 0, hash0 = getAddressHash ? getAddressHash() : '', err0 = getJsErrorCount ? getJsErrorCount() : 0;
        const rawLabel = (btn.id ? String(btn.id) : (btn.getAttribute?.('data-action') || btn.getAttribute?.('aria-label') || '') || String(btn.textContent || '')).trim().slice(0, 32);
        let mutCount = 0, obs = null;
        const rootNode = document.body || document.documentElement;
        if (!rootNode) return;
        try { obs = new MutationObserver(() => { mutCount++; lastLiveClick = { btn, at: now() }; }); obs.observe(rootNode, { subtree: true, childList: true, attributes: true, characterData: true }); } catch { return; }
        let postClickTimer = null, timerId = null;
        const cancelDeadClick = () => {
          if (postClickTimer !== null) { clearTimeout(postClickTimer); postClickTimer = null; }
          if (timerId !== null) { clearTimeout(timerId); timerId = null; }
          if (obs) { try { obs.disconnect(); } catch {} obs = null; }
          deadClickCleanups.delete(cancelDeadClick);
        };
        postClickTimer = setTimeout(() => {
          postClickTimer = null;
          const seqChanged = (getEventSeq ? getEventSeq() : seq0) !== seq0;
          const hashChanged = (getAddressHash ? getAddressHash() : hash0) !== hash0;
          const acted = mutCount > 0 || seqChanged || hashChanged;
          if (acted) {
            lastLiveClick = { btn, at: now() };
            if (!seqChanged && !ev.defaultPrevented) {
              const evalStep = classifyEvalControl(btn, rawLabel);
              if (evalStep) recordEvent(evalStep.op, evalStep.detail);
            }
          }
        }, 0);
        if (postClickTimer && typeof postClickTimer.unref === 'function') postClickTimer.unref();
        timerId = setTimeout(() => {
          timerId = null;
          if (postClickTimer !== null) { clearTimeout(postClickTimer); postClickTimer = null; }
          if (obs) { try { obs.disconnect(); } catch {} obs = null; }
          deadClickCleanups.delete(cancelDeadClick);
          if (ev.defaultPrevented) return;
          const seqNow = getEventSeq ? getEventSeq() : seq0;
          const hashNow = getAddressHash ? getAddressHash() : hash0;
          const errNow = getJsErrorCount ? getJsErrorCount() : err0;
          const acted = mutCount > 0 || seqNow !== seq0 || hashNow !== hash0 || errNow !== err0;
          if (acted) { lastLiveClick = { btn, at: now() }; return; }
          if (btn === lastLiveClick.btn && (now() - lastLiveClick.at) < 500) return;
          if (btn.id === 'famous-key' && (isCatalogOpenNow() || (now() - clickT) < 500 && lastLiveClick.btn === btn)) return;
          recordEvent('dead-click', { id: String(btn.id || '').slice(0, 32), label: rawLabel });
        }, 280);
        if (timerId && typeof timerId.unref === 'function') timerId.unref();
        deadClickCleanups.add(cancelDeadClick);
      };
      document.addEventListener('click', onClickCapture, { capture: true, passive: true });
      cleanupFns.push(() => { document.removeEventListener('click', onClickCapture, { capture: true }); for (const fn of [...deadClickCleanups]) fn(); });

      // Capture Unfold / Zip timeline scrub range inputs cleanly
      const flushScrub = () => {
        if (scrubTimer !== null) { clearTimeout(scrubTimer); scrubTimer = null; }
        if (!scrubBatch) return;
        const b = scrubBatch; scrubBatch = null;
        if (Math.abs(b.to - b.from) > 1e-4) recordEvent(b.op, { from: b.from, to: b.to, dt: Math.max(0, Math.round(b.lastAt - b.t0)) });
      };
      const onDocInput = (ev) => {
        const el = ev?.target;
        if (!el || el.tagName !== 'INPUT' || el.type !== 'range') return;
        const id = el.id;
        if (id !== 'unf-range' && id !== 'zip-range') return;
        const op = id === 'unf-range' ? 'unfold-scrub' : 'zip-scrub';
        const val = Number(el.value);
        if (!Number.isFinite(val)) return;
        const tNow = now();
        if (scrubBatch && (scrubBatch.op !== op || tNow - scrubBatch.lastAt > 360)) flushScrub();
        if (!scrubBatch) {
          const prev = lastSliderVal?.has(el) ? lastSliderVal.get(el) : (Number.isFinite(Number(el.defaultValue)) ? Number(el.defaultValue) : val);
          scrubBatch = { op, t0: tNow, lastAt: tNow, from: prev, to: val };
        } else { scrubBatch.to = val; scrubBatch.lastAt = tNow; }
        lastSliderVal?.set(el, val);
        if (scrubTimer !== null) clearTimeout(scrubTimer);
        scrubTimer = setTimeout(flushScrub, 360);
        if (scrubTimer && typeof scrubTimer.unref === 'function') scrubTimer.unref();
      };
      document.addEventListener('input', onDocInput, { passive: true });
      cleanupFns.push(() => { document.removeEventListener('input', onDocInput); if (scrubTimer !== null) { clearTimeout(scrubTimer); scrubTimer = null; } scrubBatch = null; });
    }

    return () => { while (cleanupFns.length) try { cleanupFns.pop()(); } catch {} };
  }

  function onPaneStage(pane, consumedInputSeq, ptNow, stage = 'draw', frameDrawnPerfT = NaN) {
    const hasConsumedSeq = consumedInputSeq !== null && consumedInputSeq !== undefined && Number.isFinite(consumedInputSeq);
    const seqNum = hasConsumedSeq ? consumedInputSeq : -1;
    const hasDrawOrigin = Number.isFinite(frameDrawnPerfT);
    for (const p of activePointers.values()) {
      if (p.cancelled || p.backgrounded) continue;
      if (pane && p.target && p.target !== pane) continue;
      if (hasConsumedSeq && p.inputSeq > 0 && seqNum < p.inputSeq) continue;
      const ms = Math.max(0, ptNow - p.startPerfT);
      const originOk = !hasDrawOrigin || frameDrawnPerfT >= p.startPerfT;
      if (stage === 'draw') {
        if (p.firstFrameMs === null) { p.firstFrameMs = ms; p.inputToDrawMs = ms; p.firstDrawMissingReason = null; }
      } else if (stage === 'handoff') {
        if (ms < (p.inputToHandoffMs ?? Infinity) && p.firstFrameMs !== null && originOk && ms >= p.firstFrameMs) p.inputToHandoffMs = ms;
      } else if (stage === 'shown') {
        if (ms < (p.inputToShownMs ?? Infinity) && p.firstFrameMs !== null && originOk && ms >= p.firstFrameMs) p.inputToShownMs = ms;
      }
    }
    if (wheelBatch && !wheelBatch.backgrounded && (!pane || !wheelBatch.target || wheelBatch.target === pane)) {
      const b = wheelBatch;
      const firstCovered = !(hasConsumedSeq && b.firstInputSeq > 0) || seqNum >= b.firstInputSeq;
      const lastCovered = !(hasConsumedSeq && b.lastInputSeq > 0) || seqNum >= b.lastInputSeq;
      const originOk = !hasDrawOrigin || frameDrawnPerfT >= b.startPerfT;
      if (stage === 'draw') {
        if (b.firstEventDrawMs === null && firstCovered) {
          const firstMs = Math.max(0, ptNow - b.startPerfT);
          b.firstFrameMs = firstMs;
          b.firstEventDrawMs = firstMs;
          b.firstDrawMissingReason = null;
          if (b.events > 1 && lastCovered) b.firstDrawLastEventMs = Math.max(0, ptNow - b.lastEventPerfT);
        }
        if (b.lastEventDrawMs === null && lastCovered) {
          b.lastEventDrawMs = Math.max(0, ptNow - b.lastEventPerfT);
        }
      } else if (stage === 'handoff') {
        const ms = Math.max(0, ptNow - b.startPerfT);
        if (ms < (b.inputToHandoffMs ?? Infinity) && firstCovered && b.firstEventDrawMs !== null && originOk && ms >= b.firstEventDrawMs) b.inputToHandoffMs = ms;
      } else if (stage === 'shown') {
        const ms = Math.max(0, ptNow - b.startPerfT);
        if (ms < (b.inputToShownMs ?? Infinity) && firstCovered && b.firstEventDrawMs !== null && originOk && ms >= b.firstEventDrawMs) b.inputToShownMs = ms;
      }
    }
  }

  function onPageHidden() {
    for (const p of activePointers.values()) {
      if (p.firstFrameMs === null && !p.cancelled) {
        p.backgrounded = true;
        p.firstDrawMissingReason = 'backgrounded-before-draw';
      }
    }
    if (wheelBatch && wheelBatch.firstEventDrawMs === null) {
      wheelBatch.backgrounded = true;
      wheelBatch.firstDrawMissingReason = 'backgrounded-before-draw';
    }
  }

  return {
    attachGestureCapture, bindWindowNoop, flushWheelBatch, flushSlideBatch,
    startCamera, noteCameraFrame, openPointerMotions, splitPointers,
    lastTouchPair: () => lastPair,
    resetCameraStart() { pendingCamera = lastCamera = null; },
    cancelPlayStart() { if (pendingCamera?.op === 'play') pendingCamera = null; },
    cameraResponse: () => cameraResponse,
    cameraStart: () => lastCamera && { ...lastCamera },
    hasPendingWheel: () => Boolean(wheelBatch),
    hasPendingWheelLatency: () => Boolean(wheelBatch && !wheelBatch.backgrounded && (wheelBatch.firstEventDrawMs === null || wheelBatch.lastEventDrawMs === null)),
    hasPendingPointerLatency: () => {
      for (const p of activePointers.values()) if (!p.cancelled && !p.backgrounded && p.firstFrameMs === null) return true;
      return false;
    },
    hasPendingSlide: () => Boolean(slideBatch),
    isWheelRecentlyActive: (tNow) => Boolean(wheelBatch && tNow - wheelBatch.lastAt < 120),
    onPaneDraw: (pane, consumedInputSeq, ptNow) => onPaneStage(pane, consumedInputSeq, ptNow, 'draw'),
    onPaneHandoff: (pane, consumedInputSeq, ptNow, frameDrawnPerfT) => onPaneStage(pane, consumedInputSeq, ptNow, 'handoff', frameDrawnPerfT),
    onPaneShown: (pane, consumedInputSeq, ptNow, frameDrawnPerfT) => onPaneStage(pane, consumedInputSeq, ptNow, 'shown', frameDrawnPerfT),
    onPageHidden,
    sampleWheelLatency(framesNow, ptNow) {
      if (!wheelBatch || wheelBatch.backgrounded) return;
      if (wheelBatch.firstEventDrawMs === null && framesNow > wheelBatch.startFrames) {
        const firstMs = Math.max(0, ptNow - wheelBatch.startPerfT);
        wheelBatch.firstFrameMs = firstMs;
        wheelBatch.firstEventDrawMs = firstMs;
        wheelBatch.firstDrawMissingReason = null;
        if (wheelBatch.events > 1) wheelBatch.firstDrawLastEventMs = Math.max(0, ptNow - wheelBatch.lastEventPerfT);
      }
      if (wheelBatch.lastEventDrawMs === null && framesNow > (wheelBatch.lastEventStartFrames ?? wheelBatch.startFrames)) {
        wheelBatch.lastEventDrawMs = Math.max(0, ptNow - wheelBatch.lastEventPerfT);
      }
    },
    sampleActivePointersByFrames(framesNow, ptNow) {
      for (const p of activePointers.values()) {
        if (!p.cancelled && !p.backgrounded && p.firstFrameMs === null && framesNow > p.startFrames) {
          const ms = Math.max(0, ptNow - p.startPerfT);
          p.firstFrameMs = ms;
          p.inputToDrawMs = ms;
          p.firstDrawMissingReason = null;
        }
      }
    },
    close() {
      unbindWindowNoop();
      activePointers.clear();
      lastPair = null;
      cancelPendingTimers();
    },
    cancelPendingTimers,
  };
}
