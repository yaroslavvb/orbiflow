// Shared collector queue, batching, retries and bounded outbox.
// The full viewer supplies its local history format and optional diagnostics.
import { sampleKey } from './visual-samples.js';
import {
  SKIP_LOG_STORAGE_KEY,
  SKIP_LOG_OUTBOX_KEY,
  SKIP_LOG_ENDPOINT_KEY,
  SKIP_LOG_DISABLED_KEY,
  AUTO_HOST_RE, OFF_WORDS,
  safeStorageGet,
  safeStorageSet,
  parseSkipLogParam,
  episodeProducer, eligibleForCollector,
  normalizeEndpoint, classifyHost,
} from './skip-log-format.js';

// The collector's hard limit applies to the whole UTF-8 body. The outbox
// stores those bodies as JSON strings, so account for escaping separately.
const HTTP_LIMIT = 64 * 1024;
const QUEUE_MAX = 16, OUTBOX_BYTES = 32 * 1024;
const HISTORY_MS = 60000;                             // while the page stays the history is written no oftener than this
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
function trimEpisode(json, limit, reason, viewerEvidence) {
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
    const times = (src, ...keys) => Object.fromEntries(keys.filter(k => src[k] === null || Number.isFinite(src[k])).map(k => [k, src[k]]));
    const timings = src => {
      const picked = times(src, 'inputToHandoffMs', 'inputToShownMs', 'firstInteractionMs'), first = src.firstDraw;
      if (first === null) picked.firstDraw = null;
      if (first && typeof first === 'object' && !Array.isArray(first)) {
        const draw = picked.firstDraw = times(first, 'inputToDrawMs', 'inputToHandoffMs', 'inputToShownMs', 'firstEventLatencyMs', 'lastEventLatencyMs');
        for (const k of ['reason', 'missingReason'])
          if (typeof first[k] === 'string') draw[k] = first[k].slice(0, 64);
      }
      return picked;
    };
    const input = timings(d), legacyInput = timings(raw);
    // The five timing bins and twelve pair samples survive either metadata
    // budget. Otherwise a held picture with zero skips looks smooth on retry.
    const { fidelity, readings: extra } = viewerEvidence?.(raw, d) ?? {};
    const readings = { cameraResponse: d.cameraResponse, ...extra,
      ui: d.ui, hitches: d.hitches, webkitBegunLate: d.webkitBegunLate, tcTabs: d.tcTabs, skipMeter: d.skipMeter, playBoundary: d.playBoundary, zoomRange: d.zoomRange, loadContext: d.loadContext,
      panDrift: d.panDrift, jetMotion: d.jetMotion, skipBreakdown: d.skipBreakdown, causeRule: d.causeRule,
      play: d.play, surface: d.surface, cutBands: d.cutBands };
    out = { ...scalars(out), ...legacyInput, ...(fidelity && { fidelity }), stood: raw.stood, generatorMarks: raw.generatorMarks,
      actions: raw.actions, causes: raw.causes, device: raw.device,
      diagnostics: { ...scalars(d), ...input, ...readings, transportTrim: trim } };
    if (size(JSON.stringify(out)) > limit * 0.75) {
      out = { ...legacyInput, ...(fidelity && { fidelity }), diagnostics: { ...input, transportTrim: trim } };
      for (const k of ['episodeId', 'sealId', 'producer', 'sessionId', 'deviceId', 'app', 'host', 'buildId',
        'sig', 'kind', 'print', 'chart', 'mode', 'decomposing', 'reason', 'metricVersion', 'primaryAction', 'zoom', 'jetsLook', 'playing',
        'ts', 'episodeStartTs', 'durationMs', 'frames', 'skips', 'totalSkips', 'pops', 'totalPops', 'popRule',
        'blankFramesMode', 'blankFrames', 'blankProbes', 'popReadbacks', 'droppedComparisons',
        'by', 'drawHz', 'markFace', 'stood', 'skipRule', 'skipRuns', 'lostPictures', 'fpsMotion', 'onsetPictures', 'freezePictures', 'coveredPictures', 'missedPictures', 'pictureMs',
        'anomalyCount', 'tierChanges', 'ghostFrames', 'ghostSamples', 'ghostLostDetail', 'generatorMarks',
        'ghostMovingFrames', 'ghostShutterFrames', 'ghostMax', 'ghostGrade', 'fidGrade', 'fidWorstGrade',
        'dyeFootprintCssPx', 'peakDyeFootprintCssPx']) out[k] = raw[k];
      if (raw.anomalies?.length) out.anomalyCount ??= raw.anomalies.length;
      for (const k of ['visiblePanes', 'surfaceView', 'patternViewportFits', 'surfaceViewportFits',
        'surfaceAliasQueued', 'surfaceAliasChecks', 'surfaceAliasRisks', 'copyChecks',
        'unalignedChecks', 'visibleCopyChecks', 'layoutChecks', 'figureChecks', 'longTasks', 'maxLongTaskMs', 'pressMs', 'pressToPictureMs']) out.diagnostics[k] = d[k];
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

function wireItem(entry, json, viewerEvidence) {
  let bytes = byteLength(json);
  if (bytes > HTTP_LIMIT) {
    json = trimEpisode(json, HTTP_LIMIT, 'request', viewerEvidence);
    if (!json) return null;
    entry = JSON.parse(json);
    bytes = byteLength(json);
    if (bytes > HTTP_LIMIT) return null;
  }
  return { entry, json, bytes };
}

// A timer that runs once, and says whether it is still to run.
function onceTimer() {
  let id = null;
  return {
    pending: () => id !== null,
    cancel() { if (id !== null) { clearTimeout(id); id = null; } },
    start(ms, run) { id = setTimeout(() => { id = null; run(); }, ms); id?.unref?.(); },
  };
}

/** Create the localStorage ring-buffer persistence & batched HTTP/beacon collector queue. */
export function createTelemetryTransport({
  storage = null, maxEntries = 40, defaultEndpoint = '', searchStr = '', hashStr = '',
  hostname = '', isWebdriver = false, persistIdleMs = 800, batchDelayMs = 4000,
  batchMaxItems = 5, batchMaxBytes = 28000, now = () => Date.now(),
  getLastActivityAt = () => Date.now(), isPaused = () => false,
  customSend = null, fetchFn = null, sendBeaconFn = null, random = Math.random,
  requestTimeoutMs = 8000, backoffBaseMs = 15000, backoffMaxMs = 300000, onHistoryDue = null,
} = {}, { compactReportForStorage, viewerEvidence } = {}) {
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
    if (!low || OFF_WORDS.includes(low)) {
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
  const persistTimer = onceTimer(), batchTimer = onceTimer(), retryTimer = onceTimer();
  let persistDirty = false, writtenAt = -Infinity, sleeping = false;
  const sendQueue = [], beaconed = [];
  const pendingFetch = new Set();
  let sendQueueBytes = 0, consecutiveFailures = 0, backoffUntil = 0, circuitOpen = false;
  let retryAfterUntil = 0;
  let inFlight = 0, droppedCount = 0, sampleRate = 1, lastStatus = 0, lastError = '';
  let deferredFlush = false, hasPendingRetry = false;
  const batchLimit = Math.min(HTTP_LIMIT, batchMaxBytes);

  function resetTransportHealth() {
    retryAfterUntil = 0;
    consecutiveFailures = 0; backoffUntil = 0; circuitOpen = false; sampleRate = 1; lastStatus = 0; lastError = '';
    retryTimer.cancel();
  }

  function clearSendQueue() {
    batchTimer.cancel();
    retryTimer.cancel();
    hasPendingRetry = false;
    sendQueue.length = 0; sendQueueBytes = 0;
  }

  function readStored() {
    if (!outboxKey) return [];
    try {
      const rows = JSON.parse(safeStorageGet(storage, outboxKey));
      return Array.isArray(rows) ? rows.filter(s => typeof s === 'string' && s && s.length <= OUTBOX_BYTES) : [];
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
        const full = escapedBytes(item.json) + 4 <= OUTBOX_BYTES;
        const budget = current.size ? OUTBOX_BYTES / 2 : OUTBOX_BYTES;
        try { item.stored = full ? item.json : trimEpisode(item.json, budget - 4, 'outbox', viewerEvidence); }
        catch { item.stored = null; }
      }
      if (item.stored) current.add(item.stored);
    }
    // Never replace an in-memory retry with the smaller persisted copy.
    const kept = [];
    let bytes = 2;
    for (const row of [...current].reverse()) {
      const n = escapedBytes(row) + 2 + (kept.length ? 1 : 0);
      if (bytes + n > OUTBOX_BYTES) continue;
      bytes += n;
      kept.push(row);
      if (kept.length >= QUEUE_MAX) break;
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
    sendQueueBytes = sendQueue.reduce((sum, item) => sum + item.bytes + 1, 0);
  }

  function trimQueueToCap() {
    if (sendQueue.length <= QUEUE_MAX) return;
    const extra = sendQueue.length - QUEUE_MAX;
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
  const isInBackoff = () => now() < backoffUntil;
  const isTransportBlocked = () => isTransportDisabled() || sleeping || isInBackoff();
  const armBatchTimer = (ms) => batchTimer.start(ms, () => flushSendQueue());

  function scheduleRetryTimer(delayOverride = null) {
    if (isTransportDisabled() || sleeping || sendQueue.length === 0) { retryTimer.cancel(); return; }
    const waitMs = Math.max(20, Number.isFinite(delayOverride) ? delayOverride : backoffUntil - now());
    if (retryTimer.pending()) return;
    retryTimer.start(Math.min(waitMs, backoffMaxMs), () => {
      if (isTransportDisabled() || !sendQueue.length) return;
      // A second response can extend the wait while this timer is armed.
      if (isInBackoff()) scheduleRetryTimer();
      else flushSendQueue();
    });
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
      try { restored = wireItem(entry, item, viewerEvidence); } catch { continue; }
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
    retryTimer.cancel();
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
    if (!compactReportForStorage) return [];
    const raw = safeStorageGet(storage, SKIP_LOG_STORAGE_KEY);
    if (!raw) return [];
    try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed.filter((row) => row && typeof row === 'object' && eligibleForCollector(row)).slice(-maxEntries) : []; } catch { return []; }
  }

  const kept = (reports) => reports.filter(eligibleForCollector).slice(-maxEntries), texts = new WeakMap();
  /** A report as the history keeps it, its text: made once, and kept beside it. (Until Thu 31 Dec 2026 all forty were made anew at each writing, 80 ms after every report, five of the six ms that it took: on his Pixel 10 one in two of those cost a picture on 26 Dec, and that called for the next report.) */
  function textOf(report) {
    let text = texts.get(report);
    if (text === undefined) texts.set(report, text = JSON.stringify(compactReportForStorage(report)));
    return text;
  }

  function persistNow(reports) {
    persistDirty = false; persistTimer.cancel(); writtenAt = now();
    if (!storage || !compactReportForStorage) return;
    const history = `[${kept(reports).map(textOf).join(',')}]`;
    // A transient write failure can be retried on the next lifecycle flush.
    persistDirty = !safeStorageSet(storage, SKIP_LOG_STORAGE_KEY, history);
  }
  /** The same in `ms` of the page's spare time: true while there are more reports to be made small before it can be written. */
  function persistSome(reports, ms) {
    const until = performance.now() + ms;
    for (const report of storage ? kept(reports) : []) if (!texts.has(report)) { textOf(report); if (performance.now() >= until) return true; }
    if (persistDirty) persistNow(reports);
    return false;
  }

  /** The history is to be written soon: once nobody has done anything for a while, a minute after the last time at the soonest, and then in the page's own time (`onHistoryDue`, persistSome). As the page is left it is written at once. */
  function schedulePersist(getReports) {
    persistDirty = true;
    if (persistIdleMs <= 0 || sleeping) { persistNow(getReports()); return; }
    if (persistTimer.pending()) return;
    const delay = Math.max(80, persistIdleMs - Math.max(0, now() - getLastActivityAt()), Math.min(HISTORY_MS, writtenAt + HISTORY_MS - now()));
    persistTimer.start(delay, () => {
      if (!persistDirty) return;
      if (now() - getLastActivityAt() < persistIdleMs) { schedulePersist(getReports); return; }
      if (onHistoryDue) onHistoryDue(); else persistNow(getReports());
    });
  }

  function sendViaBeacon(items, body) {
    const beaconFn = typeof sendBeaconFn === 'function' ? sendBeaconFn : (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' ? (u, b) => navigator.sendBeacon(u, b) : null);
    // A browser accepting a beacon is not a collector acknowledgement.
    // Keep its seal for a fetch on resume/boot. Never beacon a replay.
    if (!beaconFn || items.some(item => item.replay)) return false;
    try {
      if (!beaconFn(endpoint, typeof Blob !== 'undefined' ? new Blob([body], { type: 'text/plain;charset=UTF-8' }) : body)) return false;
    } catch { return false; }
    beaconed.push(...items);
    if (beaconed.length > QUEUE_MAX) beaconed.splice(0, beaconed.length - QUEUE_MAX);
    saveOutbox();
    return true;
  }

  function takeAnswer(res, items) {
    if (!res) { recordFailure(0, 'empty-response', false, items); return; }
    const status = Number(res.status) || 0, retryAfterMs = parseRetryAfterMs(readHeader(res, 'Retry-After'));
    // A successful response can also ask us to wait before the next batch.
    if (retryAfterMs > 0) {
      retryAfterUntil = Math.max(retryAfterUntil, now() + retryAfterMs);
      backoffUntil = Math.max(backoffUntil, retryAfterUntil);
    }
    const sampleHdr = readHeader(res, 'X-Telemetry-Sample').trim();
    if (res.ok) {
      recordSuccess(status, sampleHdr !== '' ? Number(sampleHdr) : NaN, items);
      try { if (res.body && typeof res.body.cancel === 'function') res.body.cancel().catch(() => {}); } catch {}
      if (inFlight === 0 && sendQueue.length > 0 && !isTransportBlocked() && (deferredFlush || !batchTimer.pending())) {
        batchTimer.cancel();
        deferredFlush = false;
        armBatchTimer(20);
      }
    } else if (status === 413) {
      lastStatus = 413; lastError = 'http-413'; droppedCount += items.length;
      saveOutbox(items);
    } else recordFailure(status, `http-${status}`, [401, 403, 404, 405, 410].includes(status), items);
  }

  // One request. Both callers have asked first: the transport is on, awake and past its wait, and no other foreground request is out.
  function dispatch(items, preferBeacon) {
    const one = items.length === 1 ? items[0] : null, body = one ? one.json : `{"episodes":[${items.map(b => b.json).join(',')}]}`;
    if (typeof customSend === 'function') {
      try {
        customSend(endpoint, body, one ? one.entry : items.map(b => b.entry));
        if (items.some(item => item.saved)) saveOutbox(items);
        return true;
      } catch { return false; }
    }
    const requestEpoch = epoch, timeout = onceTimer();
    function finishFetch() {
      timeout.cancel();
      if (requestEpoch !== epoch) return false;
      for (const item of items) pendingFetch.delete(item);
      inFlight = Math.max(0, inFlight - 1);
      return true;
    }
    try {
      const doFetch = typeof fetchFn === 'function' ? fetchFn : (typeof fetch === 'function' ? fetch : null);
      if (preferBeacon && sendViaBeacon(items, body)) return true;
      if (doFetch) {
        inFlight += 1;
        for (const item of items) pendingFetch.add(item);
        if (preferBeacon) saveOutbox();
        let controller = null;
        if (!preferBeacon && requestTimeoutMs > 0 && typeof AbortController === 'function') {
          try {
            controller = new AbortController();
            timeout.start(requestTimeoutMs, () => { try { controller.abort(); } catch {} });
          } catch { controller = null; }
        }
        Promise.resolve(doFetch(endpoint, {
          method: 'POST', mode: 'cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body, ...(controller ? { signal: controller.signal } : {}),
        })).then((res) => { if (finishFetch()) takeAnswer(res, items); }, (err) => {
          if (finishFetch()) recordFailure(0, (err?.name === 'AbortError') ? 'timeout' : 'network-error', false, items);
        }).catch(() => {});
        return true;
      }
      if (!preferBeacon && sendViaBeacon(items, body)) return true;
      // Neither fetch nor sendBeacon accepted it (e.g. beacon returned false on hidden): keep in outbox for next boot.
      hasPendingRetry = true;
      requeueFront(items);
      saveOutbox();
      return false;
    } catch {
      if (finishFetch()) recordFailure(0, 'network-error', false, items);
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
    batchTimer.cancel();
    // A foreground fetch may still be pending even with no new frames.
    if (preferBeacon && pendingFetch.size) saveOutbox();
    pruneAcknowledged();
    if (sendQueue.length === 0) { deferredFlush = false; return; }
    if (isTransportDisabled()) {
      droppedCount += sendQueue.length;
      clearSendQueue();
      return;
    }
    if (sleeping) {
      retryTimer.cancel();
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
      armBatchTimer(Math.min(250, Math.max(50, batchDelayMs || 100)));
      return;
    }
    deferredFlush = false;
    const maxBatches = preferBeacon ? 4 : 1;
    for (let bIdx = 0; bIdx < maxBatches && sendQueue.length > 0; bIdx++) {
      const batch = takeNextBatch();
      if (batch.length === 0) break;
      if (sendQueue.length > 0) deferredFlush = true;
      if (!dispatch(batch, preferBeacon)) break;
    }
  }

  function sendToCollector(entry, reason = 'auto', preSerializedJson = null) {
    if (!eligibleForCollector(entry)) return;
    if (isTransportDisabled()) { droppedCount += 1; clearSendQueue(); return; }
    if (sleeping) return;
    if (reason !== 'marker' && sampleRate < 1 && random() >= sampleRate) { droppedCount += 1; return; }
    const preferBeacon = reason === 'hidden' || reason === 'pagehide';
    const item = wireItem(entry, typeof preSerializedJson === 'string' ? preSerializedJson : JSON.stringify(entry), viewerEvidence);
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
      dispatch([item], preferBeacon);
      return;
    }
    if (sendQueue.length > 0 && (sendQueueBytes + item.bytes + 1 + BATCH_OVERHEAD > batchLimit || sendQueue.length >= batchMaxItems)) flushSendQueue();
    enqueueItem(item);
    if (sendQueue.length >= batchMaxItems || sendQueueBytes >= batchLimit) { flushSendQueue(); return; }
    if (!batchTimer.pending()) armBatchTimer(batchDelayMs);
  }

  function retryNow({ resetBackoff = false } = {}) {
    if (isTransportDisabled() || sleeping) return false;
    if (beaconed.length && (typeof fetchFn === 'function' || typeof fetch === 'function')) {
      for (const item of beaconed) item.replay = true;
      requeueFront(beaconed.splice(0));
      hasPendingRetry = true;
    }
    if (sendQueue.length === 0 || !hasPendingRetry) return false;
    // Reconnecting can end a network retry delay. The server may still be busy.
    if (resetBackoff) { backoffUntil = retryAfterUntil; retryTimer.cancel(); }
    // A hidden beacon saved during a successful Retry-After can be the
    // first item queued. On resume it has no foreground retry timer yet.
    if (isInBackoff()) { scheduleRetryTimer(); return false; }
    if (inFlight > 0) return false;
    flushSendQueue();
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
      batchTimer.cancel();
      retryTimer.cancel();
      persistTimer.cancel();
      if (sendQueue.length || pendingFetch.size || beaconed.length) saveOutbox();
    }
  }

  return {
    loadStoredReports, persistNow, persistSome, schedulePersist, isPersistDirty: () => persistDirty,
    flushSendQueue, sendToCollector, setEndpoint, retryNow, persistOutbox: saveOutbox,
    setSleeping, isSleeping: () => sleeping,
    getOutboxCount: outboxCount,
    getEndpoint: () => endpoint, hasExplicitEndpointParam: () => hasExplicitEndpointParam,
    getTransportState: () => ({ endpoint, circuitOpen, consecutiveFailures, backoffUntil, inFlight, droppedCount, queuedCount: sendQueue.length, outboxCount: outboxCount(), sampleRate, lastStatus, lastError, sleeping }),
    close() { flushSendQueue({ preferBeacon: true }); if (sendQueue.length > 0) saveOutbox(); retryTimer.cancel(); persistTimer.cancel(); },
  };
}
