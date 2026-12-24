// His real use of the page, from its telemetry worker: fetch one of his days, slim each episode, tag the device,
// decide which skips count, tell the episodes he was watching from the rest (annotateAttended), and add them up per
// device and per view (the shapes are in CONTRACT.md; what v2 adds is at annotateAttended() and aggregate()).
//
// Nothing here touches the network except through the `fetchImpl` it is given, and nothing waits except through
// `sleepImpl`, so the tests run offline and instantly.
import { surfaceAliasCounts } from './surface-alias.mjs';
import { figureCounts } from './figure-checks.mjs';
import { regionReadings } from '../../../src/region-ppt.js';
import { readUhpFold } from '../../../src/uhp-fold.js';
import { recordedUnfoldSeams } from '../../../src/unfold-seams.js';
import { recordedRiemannPole } from '../../../src/riemann-pole.js';
import { ringWrapForView } from '../../../src/ring-wrap.js';
import { readReleaseTurn } from '../../../src/release-turn.js';
import { imageAlertSamples } from './image-alerts.mjs';
import { viewportClips } from './viewport-clips.mjs';
import { skipMeterReading } from './skip-meter.mjs';
import { readPlayBoundary } from './play-boundary.mjs';
import { tailSkipsOf } from './hidden-tail.mjs';
export { HIDING_TAIL_MS } from './hidden-tail.mjs';
import { dragEvidence } from './drag.mjs';
import { inputLatency } from './input-latency.mjs';
import { wheelEvidence } from './wheel.mjs';
import { readCameraResponse, playEvidence } from './camera-response.mjs';
import { frameClockOf } from './frame-clock.mjs';
export { dragSubmission } from './drag.mjs';
import { readTcTabs } from './tc-tabs.mjs';
import { readCutBands } from './cut-bands.mjs';
import { ATTENDED_WINDOW_MS, addGrade, annotateAttended, compareIds, hasHand, hasLongDrawGap, isUserEpisode, newQuality, producerOf, sessionKey } from './interaction.mjs';
export { ATTENDED_WINDOW_MS, NOT_HAND, annotateAttended, compareIds, hasHand, isHandAct, isUserEpisode, sessionKey, watched } from './interaction.mjs';
import { assessMachineLoad, countLoad, loadFields, slimLoad } from './load-context.mjs';
import { probeMode, sustainedLatency, slimPresentation } from './presentation.mjs';
import { slimJetMotion } from './jet-motion.mjs';
import { jetsBackground } from './jets-background.mjs';
import { slimGeneratorMarks } from './generator-marks.mjs';
import { panFields, countPan } from './pan-drift.mjs';
import { drawingId, param, surfaceOf } from './surface-view.mjs';
import { sanitizeVisiblePanes } from './visible-panes.mjs';
import { rimDetail, rimPrint } from './disc-rim.mjs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { dayBounds, dayOf, pacific, expandHome } from './day.mjs';
import { appCounted, pageOfEpisode, pageOfOrigin, pagesOf, splitOf, UNKNOWN } from './pages.mjs';

// Why a skip (or a whole episode) is reported apart, in words for the page and the log.
export const EXCLUDED_WHY = {
  automated: 'a run driven by an agent or a lab',
  'other-app': 'another app on the same telemetry service (another page of the site, not this one)',
  'unknown-page': 'an episode no rule could place on Orbiflow or the page it came from (lib/pages.mjs pageOfEpisode), so it is in neither score',
  local: 'a local copy of the page (a lab or development run), not the live page',
  asleep: 'the page had put itself to sleep (its window unfocused and idle for 5 minutes), so nobody was watching',
  hiding: 'the last second before the page was hidden or closed (a switch to another tab or app), not seen',
};

// One line for the page's "how to read this": what the counted skips are.
export const COUNTED_RULE = 'A skip counts when the page\'s own mark counted it (the page late handing a frame over, the '
  + 'frame clock late, the GPU over its budget, a drag\'s input below 60 Hz, or on Android the browser saying a picture '
  + 'came late or never), focused window or not. Not counted, and listed apart: the last second before the page was '
  + 'hidden or closed, a page that had put itself to sleep, local copies, and other apps.';

// One line for the page's "how to read this": which episodes the score counts (annotateAttended, aggregate).
export const ATTENDED_RULE = 'The score counts the episodes he was there for: his hand on the page (a drag, a zoom, a '
  + 'click on its controls) in that episode or in the same window less than a minute before, with the window in front '
  + 'of him (focused, framed in Spacesheep, or being hidden). The rest (the flow or Play left running, a second window '
  + 'drawing behind another one) is reported apart as unattended, and no rate mixes skips counted on the screen (the '
  + 'Pixels) with skips counted at handover (the rest).';

// ---------------------------------------------------------------------------------------------------------------
// Fetching one day

export const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const EXPORT_MAX_LIMIT = 1000;

/**
 * The export's address for one page of rows with from <= ts < to, as the worker reads it (the collector's
 * src/stats-episodes.js, parseQueryFilters; its source is still in animated-groups-fable): `bucketFrom` is `ts >= ?`, `bucketTo` is
 * `ts < ?`, and `sort=ts` is `ORDER BY ts DESC, id DESC`, newest first. `window=all` lifts the export's default of the
 * last 7 days. No `offset`, ever: the worker pages with `LIMIT ? OFFSET ?`, and D1 reads (and bills to the shared daily
 * read budget) every row an offset skips, so a deep page costs as much as all the pages before it. Callers page down
 * instead, moving `to` to the oldest row of the last page (nextUpper).
 */
export function exportUrl(base, { from = null, to = null, limit = EXPORT_MAX_LIMIT } = {}) {
  const q = ['format=json', 'window=all', 'sort=ts'];
  if (Number.isFinite(from)) q.push(`bucketFrom=${Math.round(from)}`);
  if (Number.isFinite(to)) q.push(`bucketTo=${Math.round(to)}`);
  q.push(`limit=${Math.max(1, Math.min(EXPORT_MAX_LIMIT, Math.round(limit)))}`);
  return `${String(base).replace(/\/+$/, '')}/api/export?${q.join('&')}`;
}

/**
 * Where the next page down starts, after a full page of rows (newest first): `ts < last + 1`, so the rows that share
 * the last row's ms are asked for again (the caller keeps each id once) and none of that ms is lost. Throws when the
 * page is not newest first (paging down would skip rows) or when it cannot advance (a whole page in one ms).
 */
export function nextUpper(rows, upper = null) {
  let prev = Infinity;
  for (const r of rows || []) {
    const ts = Number(r?.ts);
    if (!Number.isFinite(ts)) continue;
    if (ts > prev) throw new Error('the telemetry export did not answer newest first (the worker sorts sort=ts as ts DESC, id DESC): paging down by bucketTo would skip rows');
    prev = ts;
  }
  if (!Number.isFinite(prev)) throw new Error('the telemetry export answered a full page without timestamps');
  const next = prev + 1;
  if (Number.isFinite(upper) && next >= upper) {
    throw new Error(`the telemetry export's paging does not advance: ${(rows || []).length} rows at ts ${prev} fill a page (or the worker ignored bucketTo)`);
  }
  return next;
}

/**
 * Every raw episode of his day (config.day: 03:00 to 03:00 in his zone) from the worker's export, oldest first.
 * Pages of config.telemetry.pageSize, newest first, each asking for rows older than the last page's oldest (nextUpper),
 * until a page comes back short; a row seen on two pages (the rows sharing a page's last ms) is kept once by `id`.
 * Never by offset (exportUrl says why). A 5xx answer, a 429, a network error or an unreadable body is retried
 * `retries` times (2 s, 6 s, 18 s; Retry-After honored up to 60 s); any other 4xx throws at once with `err.status`
 * (Cloudflare answers 403 to some default user agents: config.telemetry.userAgent). lib/store.mjs pages the same way
 * into the local store, which is what a daily run should read; this stays for a one-off look at one day.
 */
export async function fetchDay({
  date, config, fetchImpl = globalThis.fetch, sleepImpl = defaultSleep, retries = 3, backoffMs = 2000,
  timeoutMs = 120000, maxPages = 500, log = null,
} = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error(`fetchDay: date must be YYYY-MM-DD, got ${JSON.stringify(date)}`);
  if (typeof fetchImpl !== 'function') throw new Error('fetchDay: no fetch implementation (pass fetchImpl)');
  const t = config?.telemetry || {};
  const base = String(t.base || '').replace(/\/+$/, '');
  if (!base) throw new Error('fetchDay: config.telemetry.base is not set');
  // The worker serves at most 1000 rows a page (EXPORT_MAX_LIMIT in its stats-ingest.js): a larger page size would
  // come back short at once and read as the last page.
  const pageSize = pageSizeOf(config);
  const { fromMs, toMs } = dayBounds(date, config);
  const headers = exportHeaders(config);
  const say = typeof log === 'function' ? log : () => {};

  const seen = new Map();
  let upper = toMs;
  for (let page = 0; ; page++) {
    if (page >= maxPages) throw new Error(`fetchDay: more than ${maxPages} pages of ${pageSize} for ${date}; stopped`);
    const url = exportUrl(base, { from: fromMs, to: upper, limit: pageSize });
    const body = await fetchJson(url, { fetchImpl, headers, retries, backoffMs, sleepImpl, timeoutMs, say });
    const rows = body && Array.isArray(body.episodes) ? body.episodes : null;
    if (!rows) throw new Error(`telemetry export answered without an episodes list (${url})`);
    let fresh = 0;
    for (const e of rows) {
      if (!e || e.id === undefined || e.id === null) continue;
      const k = String(e.id);
      if (!seen.has(k)) { seen.set(k, e); fresh++; }
    }
    say(`telemetry ${date}: page ${page + 1} (before ${pacific(upper, config)}): ${rows.length} episodes, ${fresh} new`);
    if (rows.length < pageSize) break;
    upper = nextUpper(rows, upper);
    if (upper <= fromMs) break;
  }
  return [...seen.values()]
    .filter((e) => Number.isFinite(Number(e.ts)) && Number(e.ts) >= fromMs && Number(e.ts) < toMs)
    .sort((a, b) => (Number(a.ts) - Number(b.ts)) || compareIds(a.id, b.id));
}

/** config.telemetry.pageSize, kept within the worker's 1000 rows a page. */
export function pageSizeOf(config) {
  return Math.min(EXPORT_MAX_LIMIT, Math.max(1, Math.round(Number(config?.telemetry?.pageSize) || EXPORT_MAX_LIMIT)));
}

/** The headers every call to the worker carries (Cloudflare refuses some default user agents). */
export function exportHeaders(config) {
  const headers = { Accept: 'application/json' };
  const ua = config?.telemetry?.userAgent;
  if (ua) headers['User-Agent'] = String(ua);
  return headers;
}

/**
 * GET a JSON body from the worker: 5xx, 429, network errors and unreadable bodies are retried `retries` times with
 * backoff (backoffMs × 3^n, at most 60 s, a Retry-After honored); any other 4xx throws at once with `err.status`.
 */
export async function fetchJson(url, {
  fetchImpl = globalThis.fetch, headers = {}, retries = 3, backoffMs = 2000, sleepImpl = defaultSleep, timeoutMs = 120000,
  say = () => {},
} = {}) {
  let lastErr = null, retryAfterMs = 0;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const wait = Math.min(60000, Math.max(backoffMs * 3 ** (attempt - 1), retryAfterMs));
      say(`telemetry: ${lastErr?.message || 'failed'}; retry ${attempt} of ${retries} in ${Math.round(wait / 1000)} s`);
      await sleepImpl(wait);
    }
    retryAfterMs = 0;
    let res;
    try {
      const init = { method: 'GET', headers };
      if (timeoutMs > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') init.signal = AbortSignal.timeout(timeoutMs);
      res = await fetchImpl(url, init);
    } catch (err) {
      lastErr = new Error(`network error: ${err?.message || err}`);
      lastErr.cause = err;
      continue;
    }
    const status = Number(res?.status) || 0;
    if (status >= 400 && status < 500 && status !== 429) {
      const text = await readText(res);
      const err = new Error(`the telemetry worker answered ${status}${res.statusText ? ` ${res.statusText}` : ''} for ${url}${text ? `: ${text.replace(/\s+/g, ' ').trim().slice(0, 200)}` : ''}`);
      err.status = status; err.url = url;
      throw err;
    }
    if (!(status >= 200 && status < 300)) {
      lastErr = new Error(status ? `answered ${status}${res?.statusText ? ` ${res.statusText}` : ''}` : 'answered with no status');
      lastErr.status = status || undefined;
      retryAfterMs = parseRetryAfter(res);
      continue;
    }
    try {
      if (typeof res.text === 'function') return JSON.parse(await res.text());
      return await res.json();
    } catch (err) {
      lastErr = new Error(`unreadable answer: ${err?.message || err}`);
      continue;
    }
  }
  const err = new Error(`the telemetry worker failed after ${retries + 1} attempts for ${url}: ${lastErr?.message || 'unknown error'}`);
  if (lastErr?.status) err.status = lastErr.status;
  err.url = url; err.cause = lastErr;
  throw err;
}

async function readText(res) {
  try { return typeof res?.text === 'function' ? String(await res.text()) : ''; } catch { return ''; }
}

function parseRetryAfter(res) {
  try {
    const raw = typeof res?.headers?.get === 'function' ? res.headers.get('retry-after') : null;
    const s = Number(raw);
    return Number.isFinite(s) && s > 0 ? Math.min(60000, s * 1000) : 0;
  } catch { return 0; }
}

// ---------------------------------------------------------------------------------------------------------------
// Devices and views

const deviceCache = new WeakMap();
const privateIdCache = new WeakMap();

function compileMatchRule(m) {
  if (!m || typeof m !== 'object') return null;
  const re = m.dev ? new RegExp(m.dev) : null;
  const gpuRe = m.gpu ? new RegExp(m.gpu, 'i') : null;
  const vpAny = Array.isArray(m.vpAny) && m.vpAny.length ? m.vpAny.map(Number) : null;
  const vpMin = Array.isArray(m.vpMin) && m.vpMin.length >= 2 ? [Number(m.vpMin[0]), Number(m.vpMin[1])] : null;
  const vpMax = Array.isArray(m.vpMax) && m.vpMax.length >= 2 ? [Number(m.vpMax[0]), Number(m.vpMax[1])] : null;
  const dpr = m.dpr !== undefined && m.dpr !== null && Number.isFinite(Number(m.dpr)) ? Number(m.dpr) : null;
  return { re, gpuRe, vpAny, vpMin, vpMax, dpr };
}

function compiledDevices(config) {
  const list = Array.isArray(config?.devices) ? config.devices : [];
  let out = deviceCache.get(list);
  if (!out) {
    out = list.map((d) => {
      const rules = [];
      const main = compileMatchRule(d?.match);
      if (main) rules.push(main);
      if (Array.isArray(d?.match?.alt)) {
        for (const a of d.match.alt) {
          const r = compileMatchRule(a);
          if (r) rules.push(r);
        }
      }
      return { key: d.key, rules };
    });
    deviceCache.set(list, out);
  }
  return out;
}

// Optional private deviceId -> devKey map (config.private.deviceIds: either {<deviceId>: <devKey>} or
// {<devKey>: [<deviceId>, ...]}). Never in public config.json.
function privateDeviceIdMap(config) {
  const priv = config?.private;
  if (!priv || typeof priv !== 'object' || !priv.deviceIds || typeof priv.deviceIds !== 'object') return null;
  let map = privateIdCache.get(priv);
  if (!map) {
    const known = new Set((Array.isArray(config?.devices) ? config.devices : []).map((d) => d.key));
    map = new Map();
    for (const [k, v] of Object.entries(priv.deviceIds)) {
      if (Array.isArray(v) && known.has(k)) {
        for (const id of v) if (typeof id === 'string' && id.trim()) map.set(id.trim(), k);
      } else if (typeof v === 'string' && known.has(v.trim()) && k.trim()) {
        map.set(k.trim(), v.trim());
      }
    }
    privateIdCache.set(priv, map);
  }
  return map;
}

// The names the telemetry gives a device: a raw episode's label (an alias he set in the worker wins there), the name
// the page sent and the automatic one; a slim episode's `dev`. A device matches if any of them matches.
function deviceLabels(raw) {
  const r = raw || {};
  return [r.deviceLabel, r.deviceName, r.device?.autoName, r.device?.deviceName, r.dev]
    .filter((s) => typeof s === 'string' && s.trim() !== '');
}

function viewportOf(raw) {
  const v = raw?.vp ?? raw?.device?.vp ?? '';
  return typeof v === 'string' ? v : '';
}

function gpuTextOf(raw) {
  const g = raw?.gpu ?? raw?.device?.gpu ?? '';
  return typeof g === 'string' ? g : '';
}

function dprOf(raw) {
  const v = raw?.dpr ?? raw?.device?.dpr;
  return finiteOrNull(v);
}

function matchesRule(rule, labels, nums, gpuText, dpr) {
  if (!rule.re || !labels.some((s) => rule.re.test(s))) return false;
  if (rule.gpuRe && !rule.gpuRe.test(gpuText) && !labels.some((s) => rule.gpuRe.test(s))) return false;
  if (rule.vpAny && !nums.some((n) => rule.vpAny.includes(n))) return false;
  if (rule.vpMin && !(nums.length >= 2 && nums[0] >= rule.vpMin[0] && nums[1] >= rule.vpMin[1])) return false;
  if (rule.vpMax && !(nums.length >= 2 && nums[0] <= rule.vpMax[0] && nums[1] <= rule.vpMax[1])) return false;
  if (rule.dpr !== null && (dpr === null || Math.abs(dpr - rule.dpr) > 0.25)) return false;
  return true;
}

/** 'm5' | 'mini' | 'ipad' | 'pixel10' | 'pixel9' | 'other': private deviceId map first (when configured), else the
 *  first of config.devices whose `match` (or any `match.alt`) matches the label, viewport, GPU and dpr. */
export function deviceKey(raw, config) {
  const devId = str(raw?.deviceId ?? raw?.devId ?? raw?.device?.deviceId).trim();
  if (devId) {
    const idMap = privateDeviceIdMap(config);
    if (idMap && idMap.has(devId)) return idMap.get(devId);
  }
  const labels = deviceLabels(raw);
  if (!labels.length) return 'other';
  const nums = (viewportOf(raw).match(/\d+/g) || []).slice(0, 2).map(Number);
  const gpuText = gpuTextOf(raw);
  const dpr = dprOf(raw);
  for (const d of compiledDevices(config)) {
    if (d.rules.some((rule) => matchesRule(rule, labels, nums, gpuText, dpr))) return d.key;
  }
  return 'other';
}

/** Keep browser identity apart from physical device and model. Only normalized names enter the note. */
export function browserOf(e) {
  const names = [e?.browser, e?.devModel, ...deviceLabels(e)];
  for (const label of names) {
    if (/\b(?:Chrome|Chromium|CriOS)\b/i.test(label)) return 'Chrome';
    if (/\bSafari\b/i.test(label)) return 'Safari';
    if (/\b(?:Firefox|FxiOS)\b/i.test(label)) return 'Firefox';
  }
  return '';
}

/** Safari can return a standardized 800×600 viewport. It cannot identify the owner. Apply the
 * configured Safari label and DPR rules here, leaving the additional note evidence to joinNotes.
 * Known IDs have already taken precedence in deviceKey. Never change the all-day device census. */
export function privacySizedSafari(e, config) {
  if (e.devKey !== 'other' || browserOf(e) !== 'Safari' || !/^800[x×]600$/.test(e.vp)) return false;
  const device = compiledDevices(config).find(d => d.key === 'm5');
  return device?.rules.some(rule => rule.vpMin && rule.dpr === 2 &&
    matchesRule({ ...rule, vpMin: null }, deviceLabels(e), [800, 600], gpuTextOf(e), dprOf(e))) ?? false;
}

/** Sub-model / browser tag for devices with multiple hardware/browser variants (M4 vs M1 vs Split View iPad; Chrome vs
 *  Safari on M5). Empty string when no distinct sub-model applies. */
export function deviceModelOf(raw, devKey = null) {
  const dk = devKey || str(raw?.devKey);
  const labels = deviceLabels(raw);
  const nums = (viewportOf(raw).match(/\d+/g) || []).slice(0, 2).map(Number);
  if (dk === 'ipad') {
    if (labels.some((s) => /\(M4\)|\bM4\b/i.test(s)) || nums.includes(1376) || nums.includes(1032)) return 'M4';
    if (labels.some((s) => /\(M1\)|\bM1\b/i.test(s)) || nums.includes(1366)) return 'M1';
    if (nums.length >= 2 && nums[0] === 1024 && nums[1] >= 1100 && nums[1] <= 1400) return 'M1';
    if (nums.length >= 2 && nums[0] >= 320 && nums[0] < 1000 && nums[1] >= 780 && nums[1] <= 1032) return 'Split View';
    return '';
  }
  if (dk === 'm5') {
    if (labels.some((s) => /\bSafari\b/i.test(s))) return 'Safari';
    if (labels.some((s) => /\bChrom(?:e|ium)\b/i.test(s))) return 'Chrome';
    return '';
  }
  return '';
}

/** "<sig> · <print> · <chart>", missing parts left out ("23∞ · chain · disc"); '' when there is none. */
export function viewKey(ep) {
  return [ep?.sig, ep?.print, ep?.chart].map((s) => (s === undefined || s === null ? '' : String(s).trim())).filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------------------------------------------
// One episode, slimmed

const str = (v) => (v === undefined || v === null ? '' : String(v));
const int = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const finiteOrNull = (v) => { if (v === undefined || v === null || v === '' || typeof v === 'boolean') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const round = (v, d = 2) => { const n = finiteOrNull(v); if (n === null) return null; const f = 10 ** d; return Math.round(n * f) / f; };

function positiveMap(obj) {
  const out = {};
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) for (const [k, v] of Object.entries(obj)) { const n = Number(v); if (Number.isFinite(n) && n > 0) out[k] = n; }
  return out;
}

// The page's own names for a skip's cause (normalizeCause in src/skip-log-format.js, its text branch): older builds
// sent the cause's text as the key ("GPU 22.6 ms": 114 such keys in the export of 6–11 Dec 2026).
export function normalizeCauseKey(raw) {
  const s = String(raw ?? '').trim(), low = s.toLowerCase();
  if (!low) return 'skip';
  if (low === 'gpu' || /^gpu\b/.test(low)) return 'gpu';
  if (low === 'cadence' || low.startsWith('drag-cadence') || low.includes('below 60 hz cadence')) return 'drag-cadence';
  if (low === 'shown-held' || low === 'held' || low.includes('picture came') || low.includes('shown late')) return 'shown-held';
  if (low === 'shown-lost' || low === 'lost' || low.includes('never reached') || low.includes('never shown')) return 'shown-lost';
  if (low === 'screen' || low.includes('old picture stayed') || low.includes('left out on its way')) return 'screen';
  if (low === 'clock' || low.includes('frame clock')) return 'clock';
  if (low === 'handover' || low.includes('handed over')) return 'handover';
  return s;
}

function normalizeCauses(obj) {
  const out = {};
  for (const [k, v] of Object.entries(positiveMap(obj))) { const key = normalizeCauseKey(k); out[key] = (out[key] || 0) + v; }
  return out;
}

function kindsOf(list) {
  return Array.isArray(list) ? list.filter((x) => x && typeof x === 'object').map((x) => String(x.kind || x.type || '?')) : [];
}

// The page's address that reopens the episode's own view. A flush on a view change carries the view being left in
// sig/print/chart, its address at the start (startUrlHash) and the new view's in urlHash: of 325 'print' flushes in the
// export, 320 had the episode's print in startUrlHash and 28 in urlHash. So: the hash whose k= and print= agree with
// the episode's view. Break ties by chart, pane and drawing before using
// the terminal camera. A surface-view flush belongs to the old drawing.
const encSig = (s) => String(s || '').replace(/∞/g, 'i').replace(/×/g, 'x').replace(/•/g, '.').replace(/\|/g, '_');
function recordedView(r, ui, ep) {
  if (r.surfaceMixed === true) return { url: '', surfaceMixed: true };
  const start = str(r.startUrlHash).replace(/^#/, '');
  const end = str(r.urlHash || r.url).replace(/^#/, '');
  const boundary = r.reason === 'surface-view';
  const explicit = drawingId(r.diagnostics?.surfaceView ?? r.surfaceView);
  // On Jets the mode is a tool (pan, draw). The UI at flush can
  // already describe the tab entered after the recorded gesture.
  const act = r.primaryAction ?? r.act;
  const pane = ['pattern', 'surface'].includes(ep.visiblePanes) ? ep.visiblePanes :
    ['pattern', 'surface'].includes(r.mode) ? r.mode :
    !r.decomposing && (explicit || /^surface-(?:turn|drag)$/.test(act)) ? 'surface' :
      r.reason === 'tab' && start ? param(start, 'tab') || 'pattern' : ui?.mainTab;
  const sig = encSig(r.sig), print = str(r.print);
  const score = (h) => {
    if (!h) return -Infinity;
    let s = 0;
    const k = param(h, 'k'), p = param(h, 'print'), chart = param(h, 'chart') || param(h, 'ch');
    if (sig && k !== null) s += k === sig ? 16 : -16;
    if (print && p !== null) s += p === print ? 8 : -8;
    if (r.chart && chart) s += chart === r.chart ? 4 : -4;
    if (pane) s += (param(h, 'tab') || 'pattern') === pane ? 2 : -2;
    if (explicit && !r.decomposing) s += (param(h, 'sv') || 'figure') === explicit ? 1 : -1;
    return s;
  };
  const a = score(start), b = score(end);
  // New clients seal the outgoing address including the last eye=.
  // At an older or ambiguous boundary keep the starting drawing.
  const sameDrawing = explicit && (param(start, 'sv') || 'figure') === explicit &&
    (param(end, 'sv') || 'figure') === explicit;
  let url = a > b || (a === b && boundary && !sameDrawing) ? start : end;
  const state = { url, mode: pane || r.mode, act, decomposing: r.decomposing, surfaceView: explicit, visiblePanes: ep.visiblePanes,
    vp: ep.vp, acts: ep.acts, anom: ep.anom, viewportClips: ep.viewportClips, cutBands: ep.cutBands };
  if (['unfold', 'zip'].includes(r.mode)) state.mode = r.mode;
  const drawing = surfaceOf(state);
  // Fullscreen replaces the pane name in mode. Carry the confirmed
  // Pattern identity through archive re-reads without treating a hidden
  // Surface tab, missing UI or an ambiguous tab boundary as a figure check.
  if (ep.visiblePanes === undefined && !drawing && r.mode === 'full' && rimPrint(print) &&
      !r.decomposing && param(url, 'tab') !== 'surface' &&
      ((pane === 'pattern' && (r.reason !== 'tab' || start)) ||
        (!pane && !r.urlHash && !r.startUrlHash && r.fullPattern === true))) {
    return { url, fullPattern: true };
  }
  if (!drawing) return { url };
  const actions = r.actions ?? r.acts;
  const switched = (Array.isArray(actions) && actions.includes('surface-view')) ||
    (Array.isArray(r.trace) && r.trace.some(s => s?.op === 'surface-view'));
  if (!explicit && !boundary && !r.decomposing &&
      (switched || (start && end && a === b && surfaceOf({ ...state, url: start }) !== surfaceOf({ ...state, url: end })))) {
    return { url: '', surfaceMixed: true };
  }
  // A deferred address update may leave both hashes one tile behind.
  const forced = r.decomposing || ['unfold', 'zip'].includes(r.mode) || /(?:^|&)(?:dec=1(?:&|$)|zip=|unf=)/.test(url);
  // Re-reading a stored slim row must not turn a legacy inference into
  // a new client's explicit instruction to repair its address.
  if (url && (r.urlHash || r.startUrlHash || r.diagnostics?.surfaceView) && explicit && drawing === explicit && !forced
      && (param(url, 'tab') !== 'surface' || (param(url, 'sv') || 'figure') !== drawing)) {
    const parts = url.split('&').filter(kv => !/^(?:sv|tab)=/.test(kv));
    parts.push('tab=surface');
    if (drawing !== 'figure') parts.push('sv=' + drawing);
    url = parts.join('&');
  }
  return { url, surfaceView: drawing };
}

/**
 * A page session's key for grouping, never the id itself: the first 12 hex digits of the id's SHA-256. Episodes of one
 * session share it, and a slim episode that reaches a page or a log carries no id the worker could be asked about.
 */
export function sessionKeyOf(sessionId) {
  const s = str(sessionId).trim();
  return s ? `s${createHash('sha256').update(s).digest('hex').slice(0, 12)}` : '';
}

// A Play recording can begin with a drag or wheel. Count skip units by
// the timestamp of their report, never by refresh count. One report can
// span a boundary, so this partition says nothing about the cause.
function playBoundary(raw, dur, trim) {
  const saved = raw.diagnostics?.playBoundary ?? raw.playBoundary;
  if (raw.diagnostics?.playBoundary != null || saved?.total !== undefined) {
    // A known start with an unknown split is distinct from continuous
    // Play, even if Play is the only action retained in this window.
    return readPlayBoundary(saved, dur, raw.skips);
  }
  // Older reports had only the sampled event rows. Use them only when
  // all skip units and the first recorded start can be placed.
  const validTime = t => Number.isSafeInteger(t) && t >= 0 && t <= dur;
  if (!(dur > 0) || !(raw.skips > 0) || trim?.traceDropped || trim?.skipsDropped) return null;
  if (!Array.isArray(raw.trace)) {
    const { atMs, before } = raw.playBoundary || {};
    return validTime(atMs) && Number.isSafeInteger(before) && before >= 0 && before <= raw.skips
      ? { atMs, before } : null;
  }
  const starts = raw.trace.filter(s => s?.op === 'play' && s.to === 'on');
  if (!starts.length || !starts.every(s => validTime(s.t)) || !Array.isArray(raw.skipEvents)) return null;
  const atMs = Math.min(...starts.map(s => s.t));
  let before = 0, total = 0;
  for (const event of raw.skipEvents) {
    if (!validTime(event?.tRelMs) || !Number.isSafeInteger(event.n) || event.n < 0) return null;
    if (event.tRelMs < atMs) before += event.n;
    total += event.n;
  }
  return total === raw.skips ? { atMs, before } : null;
}

// A detector's motion is more precise than the episode's primary action.
// Store only the modes we use, never the full event payload or trace.
const modeKinds = new Set(['visual-stall', 'motion-cadence-jerk', 'cadence-jerk-pop',
  'wheel-cadence-jerk', 'drag-cadence-jerk', 'zoom-cadence-jerk', 'wheel-jerk-pop']);
const modes = new Set(['play', 'wheel', 'drag', 'turn', 'zoom', 'coast', 'slide']);
function detectorFields(raw, dur) {
  const motionModes = {};
  const out = {};
  const panes = sanitizeVisiblePanes(Object.hasOwn(raw.diagnostics ?? {}, 'visiblePanes')
    ? raw.diagnostics.visiblePanes : raw.visiblePanes);
  if (panes !== undefined) out.visiblePanes = panes;
  for (const key of ['patternViewportFits', 'surfaceViewportFits']) {
    const n = raw.diagnostics?.[key] ?? raw[key];
    if (Number.isSafeInteger(n) && n >= 0) out[key] = n;
  }
  Object.assign(out, surfaceAliasCounts(raw.diagnostics?.surfaceAliasQueued != null ? raw.diagnostics : raw));
  const meter = skipMeterReading(raw.diagnostics?.skipMeter ?? raw.skipMeter);
  if (meter) out.skipMeter = meter;
  const cutBands = readCutBands(raw.diagnostics?.cutBands ?? raw.cutBands);
  if (cutBands) out.cutBands = cutBands;
  const tabs = readTcTabs(raw.diagnostics?.tcTabs ?? raw.tcTabs);
  if (tabs) out.tcTabs = tabs;
  if (raw.print === 'clocks' || raw.print === 'scrolls') Object.assign(out, figureCounts(raw.diagnostics ?? raw));
  function addMode(kind, mode) {
    if (modeKinds.has(kind) && modes.has(mode)) (motionModes[kind] ??= []).push(mode);
  }
  function addHold(event) {
    const { heldFrames, durationMs } = event || {};
    if (Number.isSafeInteger(heldFrames) && heldFrames > 0 && Number.isFinite(durationMs) &&
        durationMs > (out.playHold?.durationMs ?? 0) && durationMs <= dur)
      out.playHold = { heldFrames, durationMs };
  }
  if (Array.isArray(raw.anomalies) || Array.isArray(raw.popEvents)) {
    for (const list of [raw.popEvents, raw.anomalies]) if (Array.isArray(list)) {
      for (const event of list) {
        // The handle may turn past its worst angle before the final
        // diagnostics sample. Preserve the alert measurement itself.
        if (list === raw.anomalies && event?.kind === 'surface-faceting' &&
            Number.isFinite(event.handleErrorPx) && event.handleErrorPx >= 2) {
          out.facetPeakPx = Math.max(out.facetPeakPx ?? 0, event.handleErrorPx);
        }
        if (list === raw.anomalies && event?.kind === 'visual-stall' && event.mode === 'play') addHold(event);
        addMode(event?.kind, event?.mode ?? event?.kinMode);
      }
    }
  } else {
    for (const [kind, values] of Object.entries(raw.motionModes || {})) {
      if (Array.isArray(values)) for (const mode of values) addMode(kind, mode);
    }
    if (Array.isArray(raw.anom) && raw.anom.includes('visual-stall') && motionModes['visual-stall']?.includes('play')) addHold(raw.playHold);
  }
  if (!Array.isArray(raw.anomalies) && Array.isArray(raw.anom) && raw.anom.includes('surface-faceting') &&
      Number.isFinite(raw.facetPeakPx) && raw.facetPeakPx >= 2) out.facetPeakPx = raw.facetPeakPx;
  if (Object.keys(motionModes).length) out.motionModes = motionModes;
  const samples = imageAlertSamples(raw);
  if (samples) out.imageAlertSamples = samples;
  const clips = viewportClips(raw);
  if (clips.length) out.viewportClips = clips;
  const ghost = raw.fidelity ?? raw;
  for (const k of ['ghostFrames', 'ghostSamples', 'ghostMovingFrames', 'ghostShutterFrames']) {
    if (Number.isSafeInteger(ghost[k]) && ghost[k] >= 0) out[k] = ghost[k];
  }
  if (typeof ghost.ghostLostDetail === 'boolean') out.ghostLostDetail = ghost.ghostLostDetail;
  const marks = slimGeneratorMarks(raw.generatorMarks ?? ghost.generatorMarks, out);
  if (marks) out.generatorMarks = marks;
  if (raw.decomposing === true) out.decomposing = true;
  visualCoverage(raw, out);
  const boundary = playBoundary(raw, dur, out.transportTrim);
  if (boundary) out.playBoundary = boundary;
  return out;
}

// These are spatial probes, independent of the number of frames drawn.
// Older builds sent a lifetime total or used blankProbes as an alias.
function visualCoverage(raw, out) {
  Object.assign(out, regionReadings(raw.fidelity ?? raw));
  const fold = readUhpFold(raw.uhpFold ?? raw.fidelity?.uhpFold);
  if (fold && raw.chart === 'uhp' && ['jets', 'fluid'].includes(raw.print)) out.uhpFold = fold;
  const count = v => Number.isSafeInteger(v) && v >= 0 && v <= 100_000_000;
  for (const k of ['dyeFootprintCssPx', 'peakDyeFootprintCssPx']) {
    const spacing = raw[k] ?? raw.fidelity?.[k];
    if (Number.isFinite(spacing) && spacing > 0 && spacing <= 32768) out[k] = spacing;
  }
  const diag = raw.diagnostics;
  const version = diag?.metricVersion ?? diag?.telemetryVersion ?? raw.metricVersion ?? raw.telemetryVersion;
  const mode = raw.blankFramesMode ?? diag?.blankFramesMode;
  const blanks = raw.blankFrames ?? raw.fidelity?.blankFrames;
  const probes = raw.blankProbes ?? raw.fidelity?.blankProbes;
  const delta = mode === 'delta' || mode === 'window-delta' || (!mode && count(version) && version >= 2);
  if (delta && count(blanks) && (probes == null || (count(probes) && probes >= blanks))) {
    out.blankFramesMode = 'window-delta';
    out.blankFrames = blanks;
    if (probes != null) out.blankProbes = probes;
  }
  const background = jetsBackground(raw, out);
  if (background) out.jetsBackground = background;
  const dropped = raw.droppedComparisons ?? raw.fidelity?.droppedComparisons;
  if (count(dropped) && dropped) out.droppedComparisons = dropped;

  // A report can lose examples both before and during transport. Compare
  // totals with the original lists, before deduplicating by detector kind.
  const trim = diag?.transportTrim ?? raw.transportTrim;
  const keys = ['originalBytes', 'traceDropped', 'swipesDropped', 'anomaliesDropped', 'popsDropped', 'skipsDropped'];
  if (trim?.v === 1 && trim.reason === 'capture' && count(trim.traceDropped) && trim.traceDropped > 0) {
    out.transportTrim = { v: 1, reason: 'capture', traceDropped: trim.traceDropped };
  } else if (trim?.v === 1 && ['request', 'outbox'].includes(trim.reason) && trim.originalBytes > 0 &&
      keys.every(k => count(trim[k]))) {
    out.transportTrim = { v: 1, reason: trim.reason, ...Object.fromEntries(keys.map(k => [k, trim[k]])) };
  }
  for (const [name, total, rows] of [['anomalies', raw.anomalyCount, raw.anomalies], ['pops', raw.pops, raw.popEvents]]) {
    const key = name + 'Omitted';
    const lost = Array.isArray(rows) && count(total) ? total - rows.length : count(raw[key]) ? raw[key] : 0;
    const omitted = Math.max(lost, out.transportTrim?.[name + 'Dropped'] || 0);
    if (omitted > 0) out[key] = omitted;
  }
}

/**
 * A raw export episode, slimmed to what the day's scoring needs (SlimEpisode in CONTRACT.md), plus the evidence
 * countedSkips() reads, so a saved telemetry.jsonl can be counted again: `vp` (the viewport, for deviceKey),
 * `hidden` (the page hidden when it flushed), `sleep` (the page asleep) and `tailSkips` (see tailSkipsOf); and what
 * annotateAttended() reads: `sess` (sessionKeyOf the page session), `framed` (the page inside spacesheep's frame) and
 * `playing` (Play running).
 * `fid` is the worst sharpness grade of the episode (fidWorstGrade, else fidGrade); `url` is the page's address hash
 * without '#'; `focused` is null when the build did not report it.
 */
export function slim(raw, config) {
  const r = raw || {};
  const producer = producerOf(r);
  const diag = r.diagnostics && typeof r.diagnostics === 'object' ? r.diagnostics : {};
  const presentation = slimPresentation(r), presentationProbe = probeMode(r);
  const cameraResponse = readCameraResponse(r);
  const frameClock = frameClockOf(r);
  const jetMotion = slimJetMotion(diag.jetMotion) ?? slimJetMotion(r.jetMotion);
  const unfoldSeams = recordedUnfoldSeams(r);
  const riemannPole = recordedRiemannPole(r);
  const ringWrap = ringWrapForView(r, diag.ringWrap ?? r.ringWrap);
  const releaseTurn = readReleaseTurn(diag.releaseTurn ?? r.releaseTurn);
  const zr = diag.zoomRange;
  const jetsZoomChanged = r.jetsZoomChanged === true ||
    (Number.isFinite(zr?.min) && Number.isFinite(zr?.max) && zr.min !== zr.max);
  const loadContext = slimLoad(diag.loadContext) ?? slimLoad(r.loadContext);
  const gpuM = (r.gpuMetrics && typeof r.gpuMetrics === 'object' ? r.gpuMetrics : null)
    || (diag.gpuMetrics && typeof diag.gpuMetrics === 'object' ? diag.gpuMetrics : null) || {};
  const ui = r.ui && typeof r.ui === 'object' ? r.ui : (diag.ui && typeof diag.ui === 'object' ? diag.ui : null);
  const ts = finiteOrNull(r.ts);
  const dur = finiteOrNull(r.durationMs ?? r.dur);
  const runs = finiteOrNull(r.skipRuns ?? diag.skipRuns);
  // Compact exports retain the parallel count but omit diagnostics.skipRule.
  // Old slim files filled missing skipRuns with 0, so their unit is unknowable.
  const rule = int(r.skipRule ?? diag.skipRule) || ('lostPics' in r ? 0
    : runs !== null || r.stood || diag.stood || (r.lostPictures ?? diag.lostPictures) != null ? 2 : 1);
  // What the pops count. The page sends it since rule 2, and an episode without it is of rule 1.
  const popRule = int(r.popRule ?? diag.popRule);
  const frames = int(r.frames);
  const reason = str(r.reason);
  const hidden = !!(ui?.hidden ?? r.hidden);
  const hoMax = finiteOrNull(r.handoverMaxMs ?? r.maxHandoverMs ?? r.hoMax);
  const workMax = round(r.frameWorkMaxMs ?? r.workMax ?? diag.frameWorkMaxMs, 2);
  const intP95 = frames > 0 ? round(r.intervalP95Ms ?? r.intP95 ?? diag.intervalP95Ms, 2) : null;
  const intMax = frames > 0 ? round(r.intervalWorstMs ?? r.intMax ?? diag.intervalWorstMs, 2) : null;
  const verySlow = r.verySlowFrames ?? r.verySlowF ?? diag.verySlowFrames;
  const shownLat = presentation?.latency?.medianMs ?? null;
  const shownLate = round(r.maxShownLateMs ?? r.shownLate ?? diag.maxShownLateMs, 2);
  const maxStallMs = round(r.maxStallMs ?? diag.maxStallMs, 1);
  const delayMax = finiteOrNull(r.maxDelayMs ?? r.delayMax)
    ?? Math.max(0, ...[hoMax, workMax, intMax, shownLate, maxStallMs].map((v) => finiteOrNull(v) ?? 0));
  const timerRaw = r.timerSupported ?? gpuM.timerSupported ?? diag.timerSupported;
  const timerSupported = typeof timerRaw === 'boolean' ? timerRaw : null;
  const gpuQMax = round(r.gpuQueueMsMax ?? r.gpuQMax ?? gpuM.gpuQueueMsMax, 2);
  const gpuP95Raw = round(r.gpuMsP95 ?? r.gpuP95 ?? gpuM.gpuMsP95, 2);
  // A renderer can supply a running p95 hint before this window has
  // received a single timer result. The queue has its own clock.
  const gpuP95 = timerSupported === false || (r.gpuTimerSamples ?? gpuM.gpuTimerSamples) === 0 ? null : gpuP95Raw;
  const devKey = deviceKey(r, config);
  const popKinds = {};
  if (Array.isArray(r.popEvents) && r.popEvents.length) {
    for (const k of kindsOf(r.popEvents)) popKinds[k] = (popKinds[k] || 0) + 1;
  } else {
    // Compact collector responses carry retained counts, full ones the
    // events themselves. Count the same sample only once.
    for (const [k, v] of Object.entries(positiveMap(r.popKinds ?? r.popCauses))) popKinds[k] = v;
  }
  const ml = r.machineLoad?.loaded ? r.machineLoad : assessMachineLoad({
    ...r,
    loadContext,
    frameWorkMaxMs: workMax,
    longTasks: int(r.longTasks ?? diag.longTasks),
    maxLongTaskMs: round(r.maxLongTaskMs ?? diag.maxLongTaskMs, 1),
  });
  const extReasons = (ml.reasons || []).filter((x) => x !== 'cpu-pressure');
  const ep = {
    id: r.id ?? null,
    ...(producer ? { producer } : {}),
    ts,
    pt: ts !== null && config?.day ? pacific(ts, config) : str(r.pt),
    dur,
    dev: deviceLabels(r)[0] || '',
    devId: str(r.deviceId ?? r.devId ?? r.device?.deviceId),
    devKey,
    devModel: str(r.devModel) || deviceModelOf(r, devKey),
    browser: browserOf(r),
    ...(loadContext ? { loadContext } : {}),
    ...(extReasons.length > 0 ? { machineLoad: { loaded: true, reasons: extReasons } } : {}),
    ...(presentation ? { presentation } : {}),
    ...(presentationProbe && { presentationProbe }),
    ...(jetMotion ? { jetMotion } : {}),
    ...(['jets', 'fluid'].includes(r.print) && jetsZoomChanged ? { jetsZoomChanged: true } : {}),
    ...(['glow', 'fill'].includes(r.jetsLook) ? { jetsLook: r.jetsLook } : {}),
    ...panFields(r),
    ...(releaseTurn && { releaseTurn }),
    ...(unfoldSeams && { unfoldSeams }),
    ...(riemannPole && { riemannPole }),
    ...(ringWrap && { ringWrap }),
    ...detectorFields(r, dur),
    ...inputLatency(r),
    ...dragEvidence(r),
    ...wheelEvidence(r),
    ...playEvidence(r),
    ...(cameraResponse && { cameraResponse }),
    ...(frameClock && { frameClock }),
    vp: viewportOf(r),
    dpr: dprOf(r),
    gpu: gpuTextOf(r),
    app: str(r.app),
    host: str(r.host),
    // the collector's word for the page (animated-groups-fable f7ce00b4: 'orbiflow' or 'cut'), and the key of the page
    // whose space origin the episode came from ('' for any other origin, which is not kept: a local copy's address
    // can name a private host); lib/pages.mjs pageOfEpisode reads both
    pageSaid: str(r.pageSaid ?? r.page),
    og: str(r.og) || pageOfOrigin(r.origin, config),
    build: str(r.buildId ?? r.build),
    sig: str(r.sig),
    print: str(r.print),
    chart: str(r.chart),
    view: '',
    zoom: round(r.zoom, 3),
    mode: str(r.mode),
    act: str(r.primaryAction ?? r.act),
    acts: Array.isArray(r.actions) ? r.actions.map(String) : (Array.isArray(r.acts) ? r.acts.map(String) : []),
    frames,
    skips: int(r.skips),
    counted: 0,
    pops: int(r.pops),
    ...(popRule > 1 ? { popRule } : {}),
    popKinds,
    by: str(r.by),
    hz: finiteOrNull(r.hz),
    drawHz: finiteOrNull(r.drawHz ?? diag.drawHz),
    pacerDiv: finiteOrNull(r.pacerDiv ?? diag.pacerDiv),
    drsScale: round(r.drsScale ?? diag.drsScale, 3),
    skipBy: positiveMap(r.skipBreakdown ?? diag.skipBreakdown ?? r.skipBy),
    causes: normalizeCauses(r.causes),
    hoMax,
    delayMax: round(delayMax, 2),
    // Slowness, stall, onset, GPU & WebKit metrics (shared additive schema; f=0 frames guard against legacy bleed)
    fps: frames > 0 ? round(r.fps, 1) : null,
    fpsMotion: frames > 0 ? round(r.fpsMotion ?? diag.fpsMotion, 1) : null,
    min1sFps: frames > 0 ? round(r.min1sFps ?? diag.min1sFps, 1) : null,
    slowF: frames > 0 ? int(r.slowFrames ?? r.slowF ?? diag.slowFrames) : 0,
    verySlowF: verySlow == null ? null : (frames > 0 ? int(verySlow) : 0),
    intP95,
    intMax,
    workMax,
    shownLat,
    shownLate,
    switchMs: round(r.viewSwitchMs ?? r.switchMs ?? diag.viewSwitchMs, 1),
    lostRef: int(r.lostRefreshes ?? r.lostRef ?? diag.lostRefreshes),
    skipRule: rule,
    skipRuns: runs === null || runs < 0 ? null : int(runs),
    lostPics: Math.max(0, round(r.lostPictures ?? r.lostPics ?? diag.lostPictures) ?? 0),
    stallCount: int(r.stallCount ?? diag.stallCount),
    maxStallMs,
    onsetSkips: int(r.onsetSkips ?? diag.onsetSkips),
    onsetWorstMs: round(r.onsetWorstMs ?? diag.onsetWorstMs, 1),
    webkitBegunLate: int(r.webkitBegunLate ?? diag.webkitBegunLate),
    longTasks: int(r.longTasks ?? diag.longTasks),
    maxLongTaskMs: round(r.maxLongTaskMs ?? diag.maxLongTaskMs, 1),
    gpuQMax,
    gpuP95,
    timerSupported,
    fid: r.fidGradeReported === false ? '' : str(r.fidWorstGrade || r.fidGrade || r.fid),
    // the top bar's grade when the episode flushed (lib/notes.mjs judges blur by it: `fid` above is the worst grade)
    fidGrade: r.fidGradeReported === false ? '' : str(r.fidGrade),
    ghost: round(r.ghostMax ?? r.ghost, 3),
    ghostGrade: str(r.ghostGrade),
    // the top line's own text when the episode flushed ("60 fps · 60 Hz · 4 skips · 2 pops · sharp · 178 ghosts · HQ"):
    // lib/notes.mjs withGhosts differences its "N ghosts" only on older rows without episode counts.
    face: str(r.markFace ?? r.face),
    // the episode's start and its canvas, for the REQUESTS.md block (lib/notes.mjs telemetryBlock)
    start: finiteOrNull(r.episodeStartTs ?? r.start),
    canvasPx: str(r.canvasPx),
    anom: Array.isArray(r.anomalies) ? [...new Set(kindsOf(r.anomalies))].sort()
      : (Array.isArray(r.anom) ? [...new Set(r.anom.map(String).filter(Boolean))].sort() : []),
    reason,
    focused: typeof ui?.focused === 'boolean' ? ui.focused : (typeof r.focused === 'boolean' ? r.focused : null),
    hidden,
    sleep: !!(ui?.idleSleep ?? r.sleep) || reason === 'idle-sleep',
    tailSkips: finiteOrNull(r.tailSkips) !== null ? int(r.tailSkips) : tailSkipsOf(r, reason, hidden, dur),
    sess: r.sess !== undefined ? str(r.sess) : sessionKeyOf(r.sessionId ?? r.session),
    framed: !!(ui?.framed ?? r.framed),
    playing: !!r.playing,
  };
  Object.assign(ep, recordedView(r, ui, ep));
  const rim = rimDetail(r, ep.print);
  if (rim) ep.rimGap = rim;
  ep.view = viewKey(ep);
  ep.counted = countedSkips(ep, config).counted;
  return ep;
}

// ---------------------------------------------------------------------------------------------------------------
// Which skips count

/**
 * Which of an episode's skips count: `{counted, apart: {<why>: skips}, whole}`, where `whole` names the reason when
 * the whole episode (its frames too) is left out, else null. Reasons are the keys of EXCLUDED_WHY.
 *
 * Counted: every skip the page's own mark counted, which is what he checks by eye against the screen. Measured on the
 * export of 6–11 Dec 2026 (11,194 episodes, 6.28 M frames, 88,146 skips):
 *  - A window without focus counts. 591 such episodes had 2,071 skips (3.8 per 1000 frames, against 9.4 focused):
 *    long Play and ambient stretches he may be watching while he types or dictates elsewhere. On the M5 the visible
 *    unfocused episodes ran 0.7 per 1000 against 7.8 focused, and 67 of its 167 were framed in Spacesheep, where
 *    the page reports unfocused whenever the focus is in the frame's parent.
 *  - Every cause counts: the page late handing a frame over (13,783), the frame clock late (15,585: a stall he sees;
 *    57 episodes measured by the clock alone held 21), the GPU over budget (4,265 plus older text keys), a drag's
 *    input below 60 Hz, and on Android the browser's own word that a picture came late or never (19,472 + 359; the
 *    count there, checked against SurfaceFlinger on the Pixel 9). The display's own skips that the Mac helper counts
 *    under sync=screen count too and show as culprit `displayExternal` (none in those days).
 *  - A page that became hidden counts up to its last second: most of those episodes' listed skips came well before
 *    the end (more than 2 s before it: M5 64 %, iPad 34 %, Pixel 10 57 %), while the page was on screen.
 * Apart:
 *  - `hiding`: skips in the last HIDING_TAIL_MS before the page was hidden or closed. Of the skip events listed in
 *    episodes that ended so, the share in their last second was M5 19 % (5 % in other episodes' last second), iPad
 *    51 % (11 %), Pixel 10 27 % (11 %), Pixel 9 27 % (9 %): an excess the switch away makes (an app switcher's
 *    animation, a minimized window). Past one second there is none on the M5 (1–2 s before the end: 17 % against
 *    18 %). 574 events in those days, about a third of them would have happened anyway. Only an episode's first 12
 *    skip events are listed, so in a longer one the tail can go unseen and is then counted.
 *  - `asleep`: the page had stopped drawing because its window was unfocused and idle for 5 minutes (77 idle-sleep
 *    flushes and 46 episodes while asleep: 38,854 frames and 1 skip), so nobody was watching.
 *  - `local`: a local copy (127.0.0.1, the LAN, the tailnet): lab and development runs, not his use of the live page
 *    (none in those days: local copies do not report unless asked).
 *  - `other-app`: an app none of the pages names (lib/pages.mjs countedApps, the union of config.app.pages[].apps: 7
 *    episodes of the simple page, 4 skips). Orbiflow's `app: 'orbiflow'` (since its 161e072) and the old page's 'cut'
 *    both count; which page's score an episode goes to is aggregate()'s business (pageOfEpisode).
 */
export function countedSkips(ep, config = null) {
  const skips = int(ep?.skips);
  const whole = (why) => ({ counted: 0, apart: { [why]: skips }, whole: why });
  if (!isUserEpisode(ep)) return whole('automated');
  if (!appCounted(ep?.app, config)) return whole('other-app');
  if (ep?.host === 'local') return whole('local');
  if (ep?.sleep || ep?.reason === 'idle-sleep') return whole('asleep');
  const tail = Math.min(skips, int(ep?.tailSkips));
  return { counted: skips - tail, apart: tail ? { hiding: tail } : {}, whole: null };
}

/**
 * The basis the episode's skips were counted on: 'shown' when the browser said which pictures reached the screen (the
 * Pixels' Chrome, since Wed 9 Dec), else 'handover' (the page's own lateness handing frames over: the desktop and the
 * iPad; `clock`, the frame clock alone, 57 episodes in the export, 52 of them with no frame drawn, counts with
 * handover). In the export of 6–11 Dec 2026 every device kept one basis all week (the Pixels shown, the rest
 * handover). The two count different things, so no rate mixes them (aggregate() keeps a device's majority basis).
 */
export function basisOf(ep) {
  return str(ep?.by).trim().toLowerCase() === 'shown' ? 'shown' : 'handover';
}

// ---------------------------------------------------------------------------------------------------------------
// Which copy of the page drew it

/** The hosts a device's attended rate is split by (aggregate's `byHost`). */
export const HOSTS = ['pages', 'spacesheep', 'other'];

/**
 * Which copy of the page an episode came from: 'pages' (GitHub Pages: the page reports `host: 'github-pages'`; an
 * address on github.io), 'spacesheep' (`host: 'spacesheep'`; spacesheep.dev or a *.spacesheep.app frame), else
 * 'other' (a local copy, an unknown host). The same build ran 16.6 skips per 1000 on Pages and 65.6 inside spacesheep
 * on the Pixel 10 on Wed 9 Dec 2026, and the spacesheep copy ran 1.9–5.5× the Pages copy by day, so a device's rate
 * mixes two hosts; the split says how.
 */
export function hostClass(ep) {
  const h = str(ep?.host).trim().toLowerCase();
  const u = str(ep?.pageUrl ?? ep?.href ?? ep?.origin).trim().toLowerCase();
  for (const x of [h, u]) {
    if (!x) continue;
    if (x === 'github-pages' || x === 'pages' || /(^|[./])github\.io(\/|:|$)/.test(x)) return 'pages';
    if (x === 'spacesheep' || /(^|[./])spacesheep\.dev(\/|:|$)/.test(x) || /\.spacesheep\.app(\/|:|$)/.test(x)) return 'spacesheep';
  }
  return 'other';
}

// ---------------------------------------------------------------------------------------------------------------
// Adding up

// Shares `total` out over `parts` in whole numbers that add up to it exactly: the parts as they are when they sum to
// no more (the rest under 'unattributed'), else scaled down by largest remainders. The page's breakdown neither
// covers every skip nor stays within them (a drag's cadence anomaly adds to inputCadence without a skip).
function allocate(parts, total) {
  const out = {};
  if (!(total > 0)) return out;
  const entries = Object.entries(parts || {}).map(([k, v]) => [k, Math.max(0, Math.round(Number(v) || 0))]).filter(([, v]) => v > 0);
  const sum = entries.reduce((s, [, v]) => s + v, 0);
  if (sum <= total) {
    for (const [k, v] of entries) out[k] = v;
    if (sum < total) addTo(out, 'unattributed', total - sum);
    return out;
  }
  const shares = entries.map(([k, v]) => { const x = (v * total) / sum; return { k, n: Math.floor(x), r: x - Math.floor(x) }; });
  let left = total - shares.reduce((s, x) => s + x.n, 0);
  for (const x of [...shares].sort((a, b) => (b.r - a.r) || (a.k < b.k ? -1 : 1))) { if (left <= 0) break; x.n++; left--; }
  for (const x of shares) if (x.n > 0) out[x.k] = x.n;
  return out;
}

const addTo = (map, key, n = 1) => { map[key] = (map[key] || 0) + n; };
const per1k = (n, frames) => (frames > 0 ? Math.round((100000 * n) / frames) / 100 : null);

// Keep the older series on the same attended sample and timing basis as the
// device or view. A picture charge does not say how many runs ended in the
// hiding tail. In that case remove the episode from both sides of this rate.
function countRuns(bucket, ep, frames, counted) {
  const rule = ep.skipRule;
  const s = bucket.runSeries ??= { rule, runs: 0, frames: 0, omitted: 0 };
  if (s.rule !== rule) s.rule = 'mixed';
  const runs = rule === 1 ? counted : rule === 2 && !ep.tailSkips ? ep.skipRuns : null;
  if (!Number.isFinite(runs)) { s.omitted += frames; return; }
  s.runs += runs;
  s.frames += frames;
}

function runFields(bucket) {
  const s = bucket.runSeries;
  return s ? { skipRule: s.rule, runSeries: { runs: s.runs, frames: s.frames, omitted: s.omitted, per1k: per1k(s.runs, s.frames) } } : {};
}
// The rule of a sum of pops: that of its episodes, or 'mixed', which is no count of anything. Like an episode, a sum without it is of rule 1.
const addPopRule = (bucket, ep) => { const rule = ep.popRule ?? 1; bucket.popRule = (bucket.popRule ?? rule) === rule ? rule : 'mixed'; };
const popRuleField = (bucket) => (bucket.popRule === 1 ? {} : { popRule: bucket.popRule });
const WORST_VIEWS = 5;

function mostCommonDay(eps, config) {
  if (!config?.day) return null;
  const c = new Map();
  for (const e of eps) if (Number.isFinite(e.ts)) { const d = dayOf(e.ts, config); c.set(d, (c.get(d) || 0) + 1); }
  let best = null, n = 0;
  for (const [d, k] of c) if (k > n || (k === n && d < best)) { best = d; n = k; }
  return best;
}

// The episode that best stands for a view on a device: the most counted skips, then the most frames.
const better = (ep, counted, cur) => !cur || counted > cur.skips || (counted === cur.skips && int(ep.frames) > cur.frames);

const newSide = () => ({ episodes: 0, frames: 0, skips: 0, pops: 0, ms: 0 });

/** Long and nearly still: an episode over LONG_SPAN_MS that drew under one frame a second. */
export const LONG_SPAN_MS = 10 * 60 * 1000;
/**
 * The time an episode spent drawing, in ms. Its `dur` is wall-clock time from its first frame to its flush, so a page
 * that sat hidden or asleep for hours between two frames gets a span of hours (Fri 11 Dec 2026: an M5 episode of
 * 17.82 h that drew 292 frames, another of 3.39 h that drew 298). An episode over LONG_SPAN_MS that drew under one frame
 * a second is taken to have drawn its frames at 60 a second (frames / 60 s), ending at its flush; any other keeps its
 * `dur`. Used for the time left running and for the spans of otherWindowStats.
 */
export function drawingMs(ep) {
  const dur = Number.isFinite(Number(ep?.dur)) && Number(ep.dur) > 0 ? Number(ep.dur) : 0;
  const frames = int(ep?.frames);
  return dur > LONG_SPAN_MS && frames * 1000 < dur ? (frames * 1000) / 60 : dur;
}
const sideOut = (s) => ({ episodes: s.episodes, frames: s.frames, skips: s.skips, per1k: per1k(s.skips, s.frames) });
const BASES = ['handover', 'shown'];
const newSplit = () => ({ hand: newSide(), play: newSide(), other: newSide() });
const newHosts = () => Object.fromEntries(HOSTS.map((h) => [h, newSide()]));

const maxOpt = (cur, v) => (v !== null && Number.isFinite(v) && v > 0 ? (cur === null ? v : Math.max(cur, v)) : cur);
const minOpt = (cur, v) => (v !== null && Number.isFinite(v) && v > 0 ? (cur === null ? v : Math.min(cur, v)) : cur);

/** True when a drawing attended episode recorded 0 counted skips yet showed real slowness, stall, onset or WebKit-late
 *  signals (surfaces zero-skip slowness on iPad and Pixel Unfold/3D views). */
export function isZeroSkipSlow(ep, config = null) {
  if (!ep || typeof ep !== 'object') return false;
  const f = int(ep.frames);
  const k = Number.isFinite(Number(ep.counted)) ? Math.max(0, Number(ep.counted)) : countedSkips(ep, config).counted;
  if (k > 0) return false;
  const min1s = finiteOrNull(ep.min1sFps);
  const fpsM = finiteOrNull(ep.fpsMotion);
  const fps = finiteOrNull(ep.fps);
  const slowF = int(ep.slowF ?? ep.slowFrames);
  const verySlowF = int(ep.verySlowFrames ?? ep.verySlowF ?? ep.diagnostics?.verySlowFrames);
  const intMax = finiteOrNull(ep.intMax ?? ep.intervalWorstMs);
  const workMax = finiteOrNull(ep.workMax ?? ep.frameWorkMaxMs);
  const maxStall = finiteOrNull(ep.maxStallMs);
  const gpuQ = finiteOrNull(ep.gpuQMax ?? ep.gpuQueueMsMax);
  const wbLate = int(ep.webkitBegunLate);
  const onset = int(ep.onsetSkips);
  const runs = int(ep.skipRuns);
  const timing = slimPresentation(ep);
  if (f && (onset > 0 || timing?.held > 0 || timing?.lost > 0)) return true;
  if (maxStall !== null && maxStall >= 250) return true;
  if (int(ep.stallCount) > 0) return true;
  if ((verySlowF > 0 || f >= 30) && hasLongDrawGap(ep)) return true;
  if (f < 30) return false;
  if (wbLate > 0 || runs > 0 || sustainedLatency(timing) >= 50) return true;
  if ((intMax !== null && intMax >= 45) || (workMax !== null && workMax >= 40) || (gpuQ !== null && gpuQ >= 30)) return true;
  if (f >= 60) {
    if ((min1s !== null && min1s < 48) || (fpsM !== null && fpsM < 48) || (fps !== null && fps < 50)) return true;
    if ((slowF >= 15 && slowF / f >= 0.05) || verySlowF >= 3) return true;
  }
  return false;
}

const newSlowness = () => ({
  frames: 0, slowFrames: 0, verySlowFrames: 0, zeroSkipSlowEpisodes: 0,
  worstIntervalMs: null, maxWorkMs: null, maxStallMs: null, stallCount: 0,
  maxShownLatencyMs: null, maxGpuQueueMs: null, maxSwitchMs: null,
  min1sFps: null, webkitBegunLate: 0, onsetSkips: 0, lostRefreshes: 0,
});

function addSlowness(acc, ep, config) {
  const f = int(ep.frames);
  acc.frames += f;
  acc.slowFrames += int(ep.slowF ?? ep.slowFrames);
  acc.verySlowFrames += int(ep.verySlowF ?? ep.verySlowFrames);
  acc.stallCount += int(ep.stallCount);
  acc.webkitBegunLate += int(ep.webkitBegunLate);
  acc.onsetSkips += int(ep.onsetSkips);
  acc.lostRefreshes += int(ep.lostRef ?? ep.lostRefreshes);
  const timing = ep.presentation;
  if (f && timing?.pairs) {
    const totals = acc.presentation ??= { pairs: 0, held: 0, lost: 0 };
    for (const k of ['pairs', 'held', 'lost']) totals[k] += int(timing[k]);
  }
  if (isZeroSkipSlow(ep, config)) acc.zeroSkipSlowEpisodes++;
  if (f > 0) {
    acc.worstIntervalMs = maxOpt(acc.worstIntervalMs, finiteOrNull(ep.intMax ?? ep.intervalWorstMs));
    acc.maxWorkMs = maxOpt(acc.maxWorkMs, finiteOrNull(ep.workMax ?? ep.frameWorkMaxMs));
    acc.maxShownLatencyMs = maxOpt(acc.maxShownLatencyMs, finiteOrNull(timing?.latency?.medianMs));
    acc.maxGpuQueueMs = maxOpt(acc.maxGpuQueueMs, finiteOrNull(ep.gpuQMax ?? ep.gpuQueueMsMax));
  }
  acc.maxStallMs = maxOpt(acc.maxStallMs, finiteOrNull(ep.maxStallMs));
  acc.maxSwitchMs = maxOpt(acc.maxSwitchMs, finiteOrNull(ep.switchMs ?? ep.viewSwitchMs));
  if (f >= 60) {
    const lowFps = finiteOrNull(ep.min1sFps) ?? finiteOrNull(ep.fpsMotion) ?? finiteOrNull(ep.fps);
    if (lowFps !== null && lowFps > 0) acc.min1sFps = minOpt(acc.min1sFps, lowFps);
  }
}

function hasSlownessSignal(s) {
  if (!s) return false;
  return s.slowFrames > 0 || s.verySlowFrames > 0 || s.zeroSkipSlowEpisodes > 0 || s.stallCount > 0
    || s.webkitBegunLate > 0 || s.onsetSkips > 0 || s.lostRefreshes > 0
    || (s.worstIntervalMs !== null && s.worstIntervalMs >= 40)
    || (s.maxWorkMs !== null && s.maxWorkMs >= 40)
    || (s.maxStallMs !== null && s.maxStallMs >= 250)
    || (s.maxShownLatencyMs !== null && s.maxShownLatencyMs >= 50)
    || (s.maxGpuQueueMs !== null && s.maxGpuQueueMs >= 30)
    || (s.min1sFps !== null && s.min1sFps < 50);
}

function slownessOut(s) {
  if (!s.presentation && !hasSlownessSignal(s)) return null;
  return {
    ...(s.presentation && { presentation: s.presentation }),
    slowFrames: s.slowFrames,
    slowFramesPer1k: per1k(s.slowFrames, s.frames),
    verySlowFrames: s.verySlowFrames,
    zeroSkipSlowEpisodes: s.zeroSkipSlowEpisodes,
    worstIntervalMs: round(s.worstIntervalMs, 1),
    maxWorkMs: round(s.maxWorkMs, 1),
    maxStallMs: round(s.maxStallMs, 1),
    stallCount: s.stallCount,
    maxShownLatencyMs: round(s.maxShownLatencyMs, 1),
    maxGpuQueueMs: round(s.maxGpuQueueMs, 1),
    min1sFps: round(s.min1sFps, 1),
    webkitBegunLate: s.webkitBegunLate,
    onsetSkips: s.onsetSkips,
    lostRefreshes: s.lostRefreshes,
  };
}

function modelsOut(models) {
  if (!models || !models.size) return null;
  const out = {};
  for (const [m, x] of [...models.entries()].sort((a, b) => b[1].frames - a[1].frames || (a[0] < b[0] ? -1 : 1))) {
    out[m] = sideOut(x);
  }
  return out;
}
/**
 * A device's attended use by host (DeviceAgg.byHost): {pages, spacesheep, other}, each {episodes, frames, skips, per1k,
 * topBuild: {build, share} | null}, and `sameBuild`: [{build, pages, spacesheep}] for each build that drew at least
 * config.hostSplit.minFrames (600) attended frames on both hosts, the most frames first. Why: the two hosts often ran
 * different builds the same day (Thu 10 Dec 2026, the Pixel 10: every spacesheep episode ran 01fd7cd, a WIP commit off
 * main, at 78.6 per 1000; every Pages episode fb5c68f, at 13.7), so the plain split mixes the host with the build; the
 * same build on both (Wed 9 Dec: 0ac309d, Pages 17.0, spacesheep 65.5) separates them.
 */
function hostsOut(hosts, config) {
  const out = {};
  for (const h of HOSTS) {
    const s = hosts[h];
    const o = sideOut(s);
    const top = Object.entries(s.builds || {}).sort((a, b) => b[1].frames - a[1].frames || (a[0] < b[0] ? -1 : 1))[0];
    o.topBuild = top && s.frames > 0 ? { build: top[0], share: Math.round((1000 * top[1].frames) / s.frames) / 1000 } : null;
    out[h] = o;
  }
  const min = Number.isFinite(Number(config?.hostSplit?.minFrames)) ? Number(config.hostSplit.minFrames) : 600;
  const P = hosts.pages.builds || {}, S = hosts.spacesheep.builds || {};
  const side = (x) => ({ frames: x.frames, skips: x.skips, per1k: per1k(x.skips, x.frames) });
  out.sameBuild = Object.keys(P).filter((k) => S[k] && P[k].frames >= min && S[k].frames >= min)
    .map((k) => ({ build: k, pages: side(P[k]), spacesheep: side(S[k]) }))
    .sort((a, b) => (b.pages.frames + b.spacesheep.frames) - (a.pages.frames + a.spacesheep.frames));
  return out;
}

/**
 * Which part of the attended an episode is (DESIGN-v2 §8: "under the hand" and Play have different bars): 'hand' when
 * the episode itself holds a hand action (hasHand), 'play' when Play was running without one, else 'other' (the flow
 * left on, or the page's own lifecycle, under a minute after his input).
 */
export function attendedPart(ep) {
  if (typeof ep?.hand === 'boolean' ? ep.hand : hasHand(ep)) return 'hand';
  const act = str(ep?.act).trim();
  return ep?.playing || act === 'play' || act === 'play-gen' ? 'play' : 'other';
}

// A device's basis for the day: the one with the most attended frames, then the most frames, then the most episodes;
// handover on a tie.
function majorityBasis(bases) {
  const score = (b) => {
    const x = bases[b];
    return x ? [x.att.frames, x.att.frames + x.un.frames, x.att.episodes + x.un.episodes] : [-1, -1, -1];
  };
  let best = 'handover';
  for (const b of BASES) {
    const [s, t] = [score(b), score(best)];
    if (s[0] > t[0] || (s[0] === t[0] && (s[1] > t[1] || (s[1] === t[1] && s[2] > t[2])))) best = b;
  }
  return best;
}

/**
 * Frames a device drew while another page session of the same device was drawing too (a second window or tab of the
 * page): spans [ts - dur, ts] of episodes with frames from different sessions that intersect mark both episodes
 * (the coverage lens's method, findings/coverage.md §2.10, scripts/coverage/concurrency.py). The rates are over the
 * device's basis only; `attended` is the same over its attended episodes, the ones the score counts. A span is the
 * episode's drawing time (drawingMs), not its wall-clock `dur`: a page left hidden for hours between two frames
 * would otherwise overlap everything drawn meanwhile.
 * Measured on the export of 6–11 Dec 2026 with these counted skips and drawing spans: the M5 drew 24 % of its frames
 * (429,842 of 1,777,514) while another window drew, at 36.9 per 1000 against 11.3 alone (51 % of its counted skips);
 * of its attended frames 17 %, at 6.5 against 11.4. The iPad under 0.1 %; the Pixel 10 and the Pixel 9 none. (With
 * wall-clock spans, as the coverage lens counted: the M5 47 %, at 28.9 against 7.3, attended 38 % at 15.4 against
 * 7.6; the Pixel 10 5 %.)
 */
export function otherWindowStats(spans, basis) {
  const S = (spans || []).filter((s) => s && s.frames > 0 && Number.isFinite(s.end))
    .map((s) => ({ ...s, start: Number.isFinite(s.start) ? Math.min(s.start, s.end) : s.end }))
    .sort((a, b) => (a.start - b.start) || (a.end - b.end));
  const withOther = new Set();
  let active = [];
  for (const s of S) {
    active = active.filter((a) => a.end > s.start);
    for (const a of active) if (a.sess !== s.sess) { withOther.add(a); withOther.add(s); }
    active.push(s);
  }
  const acc = () => ({ f: 0, k: 0, fw: 0, kw: 0 });
  const all = acc(), att = acc();
  for (const s of S) {
    if (basis && s.basis !== basis) continue;
    const w = withOther.has(s);
    for (const g of s.att ? [all, att] : [all]) {
      g.f += s.frames; g.k += s.skips;
      if (w) { g.fw += s.frames; g.kw += s.skips; }
    }
  }
  const out = (g) => ({
    share: g.f > 0 ? Math.round((1000 * g.fw) / g.f) / 1000 : null, frames: g.f, framesWith: g.fw, skipsWith: g.kw,
    per1kWith: per1k(g.kw, g.fw), per1kAlone: per1k(g.k - g.kw, g.f - g.fw),
  });
  return { ...out(all), attended: out(att) };
}

/**
 * The day's aggregate (Agg in CONTRACT.md) from its slim episodes. Pass `{date}`; without it the day most episodes
 * fall in is used. Episodes without `attended` are annotated first (annotateAttended, on copies); annotate a day
 * yourself, with the minute before it, to carry a session's hand action across 03:00.
 *
 * Per device (DeviceAgg):
 *  - The score: `per1k` is counted skips per 1000 frames over the device's ATTENDED episodes on its `basis` (null with
 *    no attended frames): `attended` and `unattended` ({episodes, frames, skips, per1k}) are its two halves on that
 *    basis, and `smoothPct` is the share of its attended episodes that drew with no counted skip. `basis`
 *    ('handover'|'shown', basisOf) is the one with the most attended frames that day; episodes counted on the other
 *    are reported apart in `otherBasis` ({basis, episodes, frames, skips, per1k, attended, unattended}, else null),
 *    never mixed into a rate. `attendedSplit` ({hand, play, other}, each {episodes, frames, skips, per1k}) parts the
 *    attended by attendedPart() (under his hand, Play, the rest), adding up to `attended`. `worstViews` and
 *    `buildsBySkips` ([{build, episodes, frames, skips, per1k}], the most counted skips first) are over the same
 *    attended episodes. `otherWindow` (otherWindowStats) says how much was drawn while another window of the page drew.
 *    `byHost` ({pages, spacesheep, other}, each {episodes, frames, skips, per1k, topBuild}, hostClass(), and `sameBuild`:
 *    hostsOut) parts the same attended
 *    episodes by the copy of the page that drew them; the score stays `per1k`, over both hosts.
 *  - Everything counted, whoever watched, on either basis: `episodes`, `frames`, `skips`, `allPer1k` (what `per1k` was
 *    in stage one), `pops`, `popsPer1k`, `culprits` and `causes` (shares of `skips`), `apart`, `allSkips`, `hosts`,
 *    `builds`, `buildStats` ({<build>: {episodes, frames, skips, per1k}}), `seenAs`, `firstSeen`/`lastSeen` (his wall
 *    clock), `firstTs`/`lastTs` (ms) and `lastBuild`.
 * Devices with no counted episode are absent (score.mjs shows them gray).
 * Views (ViewAgg): each device's cell is its attended episodes on its basis (with `basis`, and `unattended` when it also
 * drew there unwatched); a view needs config.views.minFrames attended frames on one of the configured devices and is
 * ranked by their attended frames ('other' is listed and neither qualifies nor ranks a view).
 * Agg also has `totals` ({episodes, frames, skips, counted, apart, attended, unattended}) and per excluded reason
 * `frames`, `label` and `devices` ({<devKey>: skips}).
 *
 * Pages (DESIGN-v3 §2): every episode belongs to a page (`ep.pageKey`, set by lib/pages.mjs classifyEpisodes with the
 * builds placed by git, else pageOfEpisode here without git). With config.app.split 'page' (the default), the devices
 * and the views above are the headline page's (Orbiflow's) alone; another page's episodes (the old page,
 * frozen but still open) go to `pages.rows.<key>.devices.<devKey>` ({episodes, frames, skips, basis, per1k, attended,
 * unattended, byHost: {pages, spacesheep, other}, lastTs, lastSeen}: its attended rate on its majority basis, by host),
 * and an episode no rule places (UNKNOWN) is set apart whole as `unknown-page`. With 'one', every episode is the
 * headline page's. `pages` = {split, head, census: {<page key>: episodes, unknown: episodes} (episodes of a counted app,
 * local copies and sleeping pages included), rows}. `recent` (optional: the episodes of the 7 days to the day's end)
 * gives each other page's row `recent` ({<devKey>: ts of its last episode there}), by which the page shows the row
 * while that page was used on the device in the last 7 days (DESIGN-v3 §2); a page used then and not today gets a row
 * with no devices.
 */
export function aggregate(slimEpisodes, config, { date = null, recent = null } = {}) {
  let eps = (Array.isArray(slimEpisodes) ? slimEpisodes : []).filter((e) => e && typeof e === 'object' && isUserEpisode(e));
  if (eps.some((e) => typeof e.attended !== 'boolean')) eps = annotateAttended(eps.map((e) => ({ ...e })), config);
  const cfgDevices = Array.isArray(config?.devices) ? config.devices : [];
  const known = new Set(cfgDevices.map((d) => d.key));
  const order = [...cfgDevices.map((d) => d.key), 'other'];
  const meta = Object.fromEntries(cfgDevices.map((d) => [d.key, d]));
  const minFrames = Math.max(0, Number(config?.views?.minFrames) || 0);
  const top = Math.max(0, Math.round(Number(config?.views?.top) || 24));

  const totals = { episodes: eps.length, frames: 0, skips: 0, counted: 0, apart: 0,
    attended: { episodes: 0, frames: 0, skips: 0 }, unattended: { episodes: 0, frames: 0, skips: 0 } };
  // builds: every counted episode's; headBuilds: the headline page's alone (the page's header names those: review N2)
  const builds = {}, headBuilds = {}, excluded = {}, devAcc = new Map(), viewAcc = new Map();
  // pages: the headline page scores here; another page's episodes go to a row of its own (split 'page')
  const pageList = pagesOf(config);
  const head = pageList[0]?.key ?? null;
  const split = splitOf(config);
  const census = Object.fromEntries([...pageList.map((p) => [p.key, 0]), [UNKNOWN, 0]]);
  const rowAcc = new Map();
  const exclude = (why, devKey, { episodes = 1, frames = 0, skips = 0 }) => {
    const x = excluded[why] || (excluded[why] = { episodes: 0, frames: 0, skips: 0, label: EXCLUDED_WHY[why] || why, devices: {} });
    x.episodes += episodes; x.frames += frames; x.skips += skips;
    addTo(x.devices, devKey, skips);
  };

  for (const ep of eps) {
    const frames = int(ep.frames), skips = int(ep.skips), pops = int(ep.pops);
    const devKey = ep.devKey || deviceKey(ep, config);
    totals.frames += frames; totals.skips += skips;
    const pk = typeof ep.pageKey === 'string' && ep.pageKey ? ep.pageKey : pageOfEpisode(ep, config);
    if (appCounted(ep.app, config)) census[pk] = (census[pk] ?? 0) + 1;
    const v = countedSkips(ep, config);
    if (v.whole) { exclude(v.whole, devKey, { frames, skips }); totals.apart += skips; continue; }
    const mine = split === 'one' || pk === head;
    if (!mine && (pk === UNKNOWN || !pageList.some((p) => p.key === pk))) {
      exclude('unknown-page', devKey, { frames, skips }); totals.apart += skips; continue;
    }
    for (const [why, n] of Object.entries(v.apart)) if (n > 0) { exclude(why, devKey, { skips: n }); totals.apart += n; }
    const counted = v.counted;
    totals.counted += counted;
    const build = ep.build || 'unknown', host = ep.host || 'unknown';
    addTo(builds, build);
    if (!mine) {
      // another page (the old page, still open): its own row, never the headline's score or views
      const m = rowAcc.get(pk) ?? new Map();
      rowAcc.set(pk, m);
      const r = m.get(devKey) ?? { episodes: 0, frames: 0, skips: 0, bases: {}, lastTs: null };
      m.set(devKey, r);
      r.episodes++; r.frames += frames; r.skips += counted;
      const basis = basisOf(ep), att = ep.attended === true;
      const b = r.bases[basis] || (r.bases[basis] = { att: newSide(), un: newSide(), hosts: newHosts() });
      const sd = b[att ? 'att' : 'un'];
      sd.episodes++; sd.frames += frames; sd.skips += counted; sd.pops += pops; sd.ms += drawingMs(ep);
      if (att) { const hh = b.hosts[hostClass(ep)]; hh.episodes++; hh.frames += frames; hh.skips += counted; }
      const t = att ? totals.attended : totals.unattended;
      t.episodes++; t.frames += frames; t.skips += counted;
      if (Number.isFinite(ep.ts) && (r.lastTs === null || ep.ts > r.lastTs)) r.lastTs = ep.ts;
      continue;
    }
    addTo(headBuilds, build);

    let d = devAcc.get(devKey);
    if (!d) {
      d = { episodes: 0, frames: 0, skips: 0, allSkips: 0, pops: 0, culprits: {}, causes: {}, apart: {},
        hosts: {}, builds: {}, buildStats: {}, seenAs: {}, bases: {}, spans: [], firstTs: null, lastTs: null, lastBuild: '' };
      devAcc.set(devKey, d);
    }
    d.episodes++; d.frames += frames; d.skips += counted; d.allSkips += skips; d.pops += pops;
    addPopRule(d, ep);
    for (const [k, n] of Object.entries(allocate(ep.skipBy, counted))) addTo(d.culprits, k, n);
    for (const [k, n] of Object.entries(allocate(ep.causes, counted))) addTo(d.causes, k, n);
    for (const [why, n] of Object.entries(v.apart)) if (n > 0) addTo(d.apart, why, n);
    addTo(d.hosts, host); addTo(d.builds, build);
    const bs = d.buildStats[build] || (d.buildStats[build] = { episodes: 0, frames: 0, skips: 0, per1k: null });
    bs.episodes++; bs.frames += frames; bs.skips += counted;
    if (ep.dev) addTo(d.seenAs, ep.dev);
    const ts = Number.isFinite(ep.ts) ? ep.ts : null;
    if (ts !== null) {
      if (d.firstTs === null || ts < d.firstTs) d.firstTs = ts;
      if (d.lastTs === null || ts >= d.lastTs) { d.lastTs = ts; d.lastBuild = ep.build || ''; }
    }

    // who watched, and on which basis
    const basis = basisOf(ep), att = ep.attended === true, side = att ? 'att' : 'un';
    const b = d.bases[basis] || (d.bases[basis] = { att: newSide(), un: newSide(), split: newSplit(), quality: newQuality(), slow: newSlowness(), models: new Map(), drew: 0, smooth: 0, views: new Map(), builds: {}, hosts: newHosts() });
    const s = b[side];
    s.episodes++; s.frames += frames; s.skips += counted; s.pops += pops;
    s.ms += drawingMs(ep);
    const t = att ? totals.attended : totals.unattended;
    t.episodes++; t.frames += frames; t.skips += counted;
    const view = ep.view || viewKey(ep) || '(no view)';
    if (att) {
      const part = b.split[attendedPart(ep)];
      part.episodes++; part.frames += frames; part.skips += counted;
      addSlowness(b.slow, ep, config);
      countRuns(b, ep, frames, counted);
      countLoad(b, ep, frames, counted, pops);
      // Projection error is independent of skip basis and view popularity.
      countPan(d, ep, view);
      const model = str(ep.devModel) || deviceModelOf(ep, devKey);
      if (model) {
        const ms = b.models.get(model) || newSide();
        ms.episodes++; ms.frames += frames; ms.skips += counted;
        b.models.set(model, ms);
      }
      if (frames > 0) {
        b.drew++;
        if (counted === 0) b.smooth++;
        addGrade(b.quality, ep.fid);
      }
      const bb = b.builds[build] || (b.builds[build] = { episodes: 0, frames: 0, skips: 0 });
      bb.episodes++; bb.frames += frames; bb.skips += counted;
      const hh = b.hosts[hostClass(ep)];
      hh.episodes++; hh.frames += frames; hh.skips += counted;
      const hb = hh.builds || (hh.builds = {});
      const hx = hb[build] || (hb[build] = { frames: 0, skips: 0 });
      hx.frames += frames; hx.skips += counted;
    }
    if (frames > 0 && ts !== null) d.spans.push({ start: ts - drawingMs(ep), end: ts, sess: sessionKey(ep), frames, skips: counted, att, basis });

    // the views grid: one cell per device, basis and side
    const va = viewAcc.get(view) || new Map();
    const ck = `${devKey}\u0000${basis}\u0000${side}`;
    const pd = va.get(ck) || { episodes: 0, frames: 0, skips: 0, pops: 0, best: null, slow: att ? newSlowness() : null };
    pd.episodes++; pd.frames += frames; pd.skips += counted; pd.pops += pops;
    addPopRule(pd, ep);
    if (att && pd.slow) {
      addSlowness(pd.slow, ep, config);
      countRuns(pd, ep, frames, counted);
      countLoad(pd, ep, frames, counted, pops);
      countPan(pd, ep, view);
      b.views.set(view, pd); // worstViews and the grid use the very same attended sample
    }
    if (better(ep, counted, pd.best)) pd.best = { skips: counted, frames, url: ep.url || '' };
    va.set(ck, pd);
    viewAcc.set(view, va);
  }

  const devices = {};
  const basisOfDev = {};
  const keys = [...order.filter((k) => devAcc.has(k)), ...[...devAcc.keys()].filter((k) => !order.includes(k)).sort()];
  for (const key of keys) {
    const d = devAcc.get(key);
    for (const x of Object.values(d.buildStats)) x.per1k = per1k(x.skips, x.frames);
    const basis = majorityBasis(d.bases);
    basisOfDev[key] = basis;
    const B = d.bases[basis] || { att: newSide(), un: newSide(), split: newSplit(), quality: newQuality(), slow: newSlowness(), models: new Map(), drew: 0, smooth: 0, views: new Map(), builds: {}, hosts: newHosts() };
    const other = basis === 'shown' ? 'handover' : 'shown';
    const O = d.bases[other];
    const otherBasis = O ? {
      basis: other, episodes: O.att.episodes + O.un.episodes, frames: O.att.frames + O.un.frames,
      skips: O.att.skips + O.un.skips, per1k: per1k(O.att.skips + O.un.skips, O.att.frames + O.un.frames),
      attended: sideOut(O.att), unattended: sideOut(O.un),
    } : null;
    const unloadedSkipsOf = (x) => Math.max(0, x.skips - (x.load?.pressure?.skips ?? 0) - (x.load?.external?.skips ?? 0));
    const worstViews = [...B.views.entries()]
      .filter(([, x]) => x.skips > 0)
      .map(([view, x]) => ({ view, frames: x.frames, skips: x.skips, per1k: per1k(x.skips, x.frames), url: x.best?.url || '',
        ...loadFields(x, per1k) }))
      .sort((a, b) => ((unloadedSkipsOf(b) > 0 ? 1 : 0) - (unloadedSkipsOf(a) > 0 ? 1 : 0))
        || (unloadedSkipsOf(b) - unloadedSkipsOf(a))
        || (b.skips - a.skips) || ((b.per1k ?? 0) - (a.per1k ?? 0)) || (b.frames - a.frames) || (a.view < b.view ? -1 : 1))
      .slice(0, WORST_VIEWS);
    const buildsBySkips = Object.entries(B.builds)
      .map(([build, x]) => ({ build, episodes: x.episodes, frames: x.frames, skips: x.skips, per1k: per1k(x.skips, x.frames) }))
      .sort((a, b) => (b.skips - a.skips) || (b.frames - a.frames) || (a.build < b.build ? -1 : a.build > b.build ? 1 : 0));
    const attended = sideOut(B.att), unattended = sideOut(B.un);
    const attendedSplit = { hand: sideOut(B.split.hand), play: sideOut(B.split.play), other: sideOut(B.split.other) };
    const slowness = slownessOut(B.slow);
    const byModel = modelsOut(B.models);
    devices[key] = {
      label: meta[key]?.label || (key === 'other' ? 'Other devices' : key),
      short: meta[key]?.short || key,
      episodes: d.episodes, frames: d.frames, skips: d.skips,
      per1k: attended.per1k, allPer1k: per1k(d.skips, d.frames),
      basis, attended, unattended, attendedSplit, attendedQuality: B.quality, otherBasis,
      ...runFields(B),
      ...loadFields(B, per1k),
      ...(d.panDrift ? { panDrift: d.panDrift } : {}),
      ...(slowness ? { slowness } : {}),
      ...(byModel ? { byModel } : {}),
      // how long the two halves drew (the sum of their episodes' durations), for "left running … over 34.6 h"
      attendedMs: Math.round(B.att.ms), unattendedMs: Math.round(B.un.ms),
      pops: d.pops, popsPer1k: per1k(d.pops, d.frames), ...popRuleField(d),
      smoothPct: B.drew > 0 ? Math.round((1000 * B.smooth) / B.drew) / 10 : null,
      worstViews, buildsBySkips, otherWindow: otherWindowStats(d.spans, basis),
      byHost: hostsOut(B.hosts, config),
      culprits: d.culprits, causes: d.causes, apart: d.apart, allSkips: d.allSkips,
      hosts: d.hosts, builds: d.builds, buildStats: d.buildStats, seenAs: d.seenAs,
      firstSeen: d.firstTs !== null && config?.day ? pacific(d.firstTs, config) : null,
      lastSeen: d.lastTs !== null && config?.day ? pacific(d.lastTs, config) : null,
      firstTs: d.firstTs, lastTs: d.lastTs, lastBuild: d.lastBuild,
    };
  }

  const views = [];
  for (const [view, va] of viewAcc) {
    let frames = 0, qualifies = false;
    const perDevice = {};
    for (const k of keys) {
      const basis = basisOfDev[k];
      const pd = va.get(`${k}\u0000${basis}\u0000att`);
      if (!pd) continue;
      const cell = { episodes: pd.episodes, frames: pd.frames, skips: pd.skips, per1k: per1k(pd.skips, pd.frames),
        pops: pd.pops, popsPer1k: per1k(pd.pops, pd.frames), ...popRuleField(pd), url: pd.best?.url || '', basis, ...runFields(pd), ...loadFields(pd, per1k) };
      if (pd.panDrift) cell.panDrift = pd.panDrift;
      const cs = slownessOut(pd.slow);
      if (cs) cell.slowness = cs;
      const un = va.get(`${k}\u0000${basis}\u0000un`);
      if (un) cell.unattended = { episodes: un.episodes, frames: un.frames, skips: un.skips, per1k: per1k(un.skips, un.frames) };
      perDevice[k] = cell;
      if (known.has(k)) { frames += pd.frames; if (pd.frames >= minFrames) qualifies = true; }
    }
    if (qualifies && frames > 0) views.push({ view, frames, perDevice });
  }
  views.sort((a, b) => (b.frames - a.frames) || (a.view < b.view ? -1 : 1));

  const rows = {};
  const lastBy = {};
  if (split === 'page' && Array.isArray(recent)) {
    for (const e of recent) {
      if (!e || typeof e !== 'object' || !isUserEpisode(e) || !Number.isFinite(e.ts) || e.host === 'local' || !appCounted(e.app, config)) continue;
      const pk = typeof e.pageKey === 'string' && e.pageKey ? e.pageKey : pageOfEpisode(e, config);
      if (pk === head || pk === UNKNOWN) continue;
      const dk = e.devKey || deviceKey(e, config);
      const by = (lastBy[pk] ??= {});
      if (!(by[dk] >= e.ts)) by[dk] = e.ts;
    }
  }
  for (const p of pageList.slice(1)) {
    const m = rowAcc.get(p.key);
    if (!m && !lastBy[p.key]) continue;
    const devs = {};
    for (const key of m ? [...order.filter((k) => m.has(k)), ...[...m.keys()].filter((k) => !order.includes(k)).sort()] : []) {
      const r = m.get(key);
      const basis = majorityBasis(r.bases);
      const B = r.bases[basis] || { att: newSide(), un: newSide(), hosts: newHosts() };
      const attended = sideOut(B.att);
      devs[key] = {
        episodes: r.episodes, frames: r.frames, skips: r.skips, basis, per1k: attended.per1k,
        attended, unattended: sideOut(B.un),
        byHost: Object.fromEntries(HOSTS.map((h) => [h, sideOut(B.hosts[h])])),
        lastTs: r.lastTs, lastSeen: r.lastTs !== null && config?.day ? pacific(r.lastTs, config) : null,
      };
    }
    rows[p.key] = { name: p.name, short: p.short, pageUrl: p.pageUrl, spaceUrl: p.spaceUrl, devices: devs, ...(lastBy[p.key] ? { recent: lastBy[p.key] } : {}) };
  }

  return {
    date: date || mostCommonDay(eps, config),
    attendedWindowMs: ATTENDED_WINDOW_MS,
    episodes: eps.length,
    totals,
    builds,
    headBuilds,
    devices,
    views: views.slice(0, top),
    excluded,
    pages: { split, head, census, rows },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Words and paths

const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;

/** One sentence per reason skips were left out, the most skips first; [] when nothing was. With `config` the
 *  devices are named by their short names. */
export function summarizeExcluded(excluded, config = null) {
  const cfg = config?.devices || [];
  const short = Object.fromEntries(cfg.map((d) => [d.key, d.short || d.key]));
  const rank = (k) => { const i = cfg.findIndex((d) => d.key === k); return i < 0 ? cfg.length : i; };
  return Object.entries(excluded || {})
    .filter(([, x]) => x && (x.episodes > 0 || x.skips > 0))
    .sort(([wa, a], [wb, b]) => ((b.skips || 0) - (a.skips || 0)) || ((b.episodes || 0) - (a.episodes || 0)) || (wa < wb ? -1 : 1))
    .map(([why, x]) => {
      const where = Object.entries(x.devices || {}).filter(([, n]) => n > 0)
        .sort(([a], [b]) => (rank(a) - rank(b)) || (a < b ? -1 : 1))
        .map(([k, n]) => `${short[k] || k} ${fmt(n)}`).join(', ');
      const frames = x.frames > 0 ? `, ${plural(x.frames, 'frame')}` : '';
      return `Not counted: ${plural(x.skips || 0, 'skip')} in ${plural(x.episodes || 0, 'episode')}${frames}${where ? ` (${where})` : ''}: ${x.label || EXCLUDED_WHY[why] || why}.`;
    });
}

/** Where one day's slim episodes are kept: <data>/days/<date>/telemetry.jsonl. */
export function perDayFile(date, config) {
  const root = config?.dataDir || expandHome(config?.data || '.');
  return join(root, 'days', date, 'telemetry.jsonl');
}

/** Slim episodes to JSON lines and back (the format of telemetry.jsonl). */
export function toJsonl(episodes) {
  return (episodes || []).map((e) => JSON.stringify(e)).join('\n') + ((episodes || []).length ? '\n' : '');
}
export function fromJsonl(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => JSON.parse(l));
}
