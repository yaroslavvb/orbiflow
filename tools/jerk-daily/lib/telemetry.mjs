// His real use of the page, from its telemetry worker: fetch one of his days, slim each episode, tag the device,
// decide which skips count, tell the episodes he was watching from the rest (annotateAttended), and add them up per
// device and per view (the shapes are in CONTRACT.md; what v2 adds is at annotateAttended() and aggregate()).
//
// Nothing here touches the network except through the `fetchImpl` it is given, and nothing waits except through
// `sleepImpl`, so the tests run offline and instantly.
import { ATTENDED_WINDOW_MS, addGrade, annotateAttended, compareIds, hasHand, newQuality, sessionKey } from './interaction.mjs';
export { ATTENDED_WINDOW_MS, NOT_HAND, annotateAttended, compareIds, hasHand, isHandAct, sessionKey, watched } from './interaction.mjs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { dayBounds, dayOf, pacific, expandHome } from './day.mjs';
import { appCounted, pageOfEpisode, pageOfOrigin, pagesOf, splitOf, UNKNOWN } from './pages.mjs';

// A skip within this long of the moment the page was hidden or closed is the switch away, not something he saw.
// The numbers behind the one second are at countedSkips() below.
export const HIDING_TAIL_MS = 1000;

// Why a skip (or a whole episode) is reported apart, in words for the page and the log.
export const EXCLUDED_WHY = {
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
function compiledDevices(config) {
  const list = Array.isArray(config?.devices) ? config.devices : [];
  let out = deviceCache.get(list);
  if (!out) {
    out = list.map((d) => ({
      key: d.key,
      re: d?.match?.dev ? new RegExp(d.match.dev) : null,
      vpAny: Array.isArray(d?.match?.vpAny) && d.match.vpAny.length ? d.match.vpAny.map(Number) : null,
    }));
    deviceCache.set(list, out);
  }
  return out;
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

/** 'm5' | 'mini' | 'ipad' | 'pixel10' | 'pixel9' | 'other': the first of config.devices whose `match.dev` regex matches
 *  the label and, when `match.vpAny` is set, has one of the viewport's two numbers in that list. */
export function deviceKey(raw, config) {
  const labels = deviceLabels(raw);
  if (!labels.length) return 'other';
  const nums = (viewportOf(raw).match(/\d+/g) || []).slice(0, 2).map(Number);
  for (const d of compiledDevices(config)) {
    if (!d.re || !labels.some((s) => d.re.test(s))) continue;
    if (d.vpAny && !nums.some((n) => d.vpAny.includes(n))) continue;
    return d.key;
  }
  return 'other';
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
// the episode's view, urlHash on a tie (it has the zoom and pan the episode ended with).
const encSig = (s) => String(s || '').replace(/∞/g, 'i').replace(/×/g, 'x').replace(/•/g, '.').replace(/\|/g, '_');
function hashParam(hash, name) {
  const m = new RegExp(`(?:^|&)${name}=([^&]*)`).exec(hash);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}
function addressOf(r) {
  const cands = [r.urlHash, r.url, r.startUrlHash].map((h) => str(h).replace(/^#/, '')).filter(Boolean);
  if (!cands.length) return '';
  const sig = encSig(r.sig), print = str(r.print);
  const score = (h) => {
    let s = 0;
    const k = hashParam(h, 'k'), p = hashParam(h, 'print');
    if (sig && k !== null) s += k === sig ? 2 : -2;
    if (print && p !== null) s += p === print ? 1 : -1;
    return s;
  };
  let best = cands[0], bestScore = score(best);
  for (const h of cands.slice(1)) { const s = score(h); if (s > bestScore) { best = h; bestScore = s; } }
  return best;
}

// Skips the page listed (its first 12 skip events) in the last HIDING_TAIL_MS of an episode that ended with the page
// hidden or closed.
function tailSkipsOf(r, reason, hidden, dur) {
  if (!(reason === 'hidden' || reason === 'pagehide' || hidden) || !(dur > 0)) return 0;
  let n = 0;
  for (const ev of Array.isArray(r.skipEvents) ? r.skipEvents : []) {
    const t = finiteOrNull(ev?.tRelMs);
    if (t !== null && dur - t <= HIDING_TAIL_MS) n++;
  }
  return n;
}

/**
 * A page session's key for grouping, never the id itself: the first 12 hex digits of the id's SHA-256. Episodes of one
 * session share it, and a slim episode that reaches a page or a log carries no id the worker could be asked about.
 */
export function sessionKeyOf(sessionId) {
  const s = str(sessionId).trim();
  return s ? `s${createHash('sha256').update(s).digest('hex').slice(0, 12)}` : '';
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
  const ui = r.ui && typeof r.ui === 'object' ? r.ui : (r.diagnostics?.ui && typeof r.diagnostics.ui === 'object' ? r.diagnostics.ui : null);
  const ts = finiteOrNull(r.ts);
  const dur = finiteOrNull(r.durationMs);
  const reason = str(r.reason);
  const hidden = !!ui?.hidden;
  const hoMax = finiteOrNull(r.handoverMaxMs ?? r.maxHandoverMs);
  const delayMax = finiteOrNull(r.maxDelayMs) ?? Math.max(0, ...[r.handoverMaxMs, r.frameWorkMaxMs, r.intervalWorstMs, r.maxShownLateMs].map((v) => finiteOrNull(v) ?? 0));
  const popKinds = {};
  for (const k of kindsOf(r.popEvents)) popKinds[k] = (popKinds[k] || 0) + 1;
  const ep = {
    id: r.id ?? null,
    ts,
    pt: ts !== null && config?.day ? pacific(ts, config) : '',
    dur,
    dev: deviceLabels(r)[0] || '',
    devId: str(r.deviceId ?? r.devId ?? r.device?.deviceId),
    devKey: deviceKey(r, config),
    vp: viewportOf(r),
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
    frames: int(r.frames),
    skips: int(r.skips),
    counted: 0,
    pops: int(r.pops),
    popKinds,
    by: str(r.by),
    hz: finiteOrNull(r.hz),
    drawHz: finiteOrNull(r.drawHz),
    skipBy: positiveMap(r.skipBreakdown ?? r.diagnostics?.skipBreakdown ?? r.skipBy),
    causes: normalizeCauses(r.causes),
    hoMax,
    delayMax: round(delayMax, 2),
    fid: r.fidGradeReported === false ? '' : str(r.fidWorstGrade || r.fidGrade || r.fid),
    // the top bar's grade when the episode flushed (lib/notes.mjs judges blur by it: `fid` above is the worst grade)
    fidGrade: str(r.fidGrade),
    ghost: round(r.ghostMax ?? r.ghost, 3),
    ghostGrade: str(r.ghostGrade),
    // the top line's own text when the episode flushed ("60 fps · 60 Hz · 4 skips · 2 pops · sharp · 178 ghosts · HQ"):
    // lib/notes.mjs withGhosts differences its "N ghosts" within a session (DESIGN-v3 §7; the collector keeps no
    // per-episode ghost count)
    face: str(r.markFace ?? r.face),
    // the episode's start and its canvas, for the REQUESTS.md block (lib/notes.mjs telemetryBlock)
    start: finiteOrNull(r.episodeStartTs ?? r.start),
    canvasPx: str(r.canvasPx),
    anom: [...new Set(kindsOf(r.anomalies))].sort(),
    reason,
    focused: typeof ui?.focused === 'boolean' ? ui.focused : null,
    url: addressOf(r),
    hidden,
    sleep: !!ui?.idleSleep || reason === 'idle-sleep',
    tailSkips: tailSkipsOf(r, reason, hidden, dur),
    sess: r.sess !== undefined ? str(r.sess) : sessionKeyOf(r.sessionId ?? r.session),
    framed: !!(ui?.framed ?? r.framed),
    playing: !!r.playing,
  };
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
    if (total - sum > 0) out.unattributed = total - sum;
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
  let eps = (Array.isArray(slimEpisodes) ? slimEpisodes : []).filter((e) => e && typeof e === 'object');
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
    const b = d.bases[basis] || (d.bases[basis] = { att: newSide(), un: newSide(), split: newSplit(), quality: newQuality(), drew: 0, smooth: 0, views: new Map(), builds: {}, hosts: newHosts() });
    const s = b[side];
    s.episodes++; s.frames += frames; s.skips += counted; s.pops += pops;
    s.ms += drawingMs(ep);
    const t = att ? totals.attended : totals.unattended;
    t.episodes++; t.frames += frames; t.skips += counted;
    const view = ep.view || viewKey(ep) || '(no view)';
    if (att) {
      const part = b.split[attendedPart(ep)];
      part.episodes++; part.frames += frames; part.skips += counted;
      if (frames > 0) {
        b.drew++;
        if (counted === 0) b.smooth++;
        addGrade(b.quality, ep.fid);
      }
      const dv = b.views.get(view) || { frames: 0, skips: 0, best: null };
      dv.frames += frames; dv.skips += counted;
      if (better(ep, counted, dv.best)) dv.best = { skips: counted, frames, url: ep.url || '' };
      b.views.set(view, dv);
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
    const pd = va.get(ck) || { episodes: 0, frames: 0, skips: 0, pops: 0, best: null };
    pd.episodes++; pd.frames += frames; pd.skips += counted; pd.pops += pops;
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
    const B = d.bases[basis] || { att: newSide(), un: newSide(), split: newSplit(), quality: newQuality(), drew: 0, smooth: 0, views: new Map(), builds: {}, hosts: newHosts() };
    const other = basis === 'shown' ? 'handover' : 'shown';
    const O = d.bases[other];
    const otherBasis = O ? {
      basis: other, episodes: O.att.episodes + O.un.episodes, frames: O.att.frames + O.un.frames,
      skips: O.att.skips + O.un.skips, per1k: per1k(O.att.skips + O.un.skips, O.att.frames + O.un.frames),
      attended: sideOut(O.att), unattended: sideOut(O.un),
    } : null;
    const worstViews = [...B.views.entries()]
      .filter(([, x]) => x.skips > 0)
      .map(([view, x]) => ({ view, frames: x.frames, skips: x.skips, per1k: per1k(x.skips, x.frames), url: x.best?.url || '' }))
      .sort((a, b) => (b.skips - a.skips) || ((b.per1k ?? 0) - (a.per1k ?? 0)) || (b.frames - a.frames) || (a.view < b.view ? -1 : 1))
      .slice(0, WORST_VIEWS);
    const buildsBySkips = Object.entries(B.builds)
      .map(([build, x]) => ({ build, episodes: x.episodes, frames: x.frames, skips: x.skips, per1k: per1k(x.skips, x.frames) }))
      .sort((a, b) => (b.skips - a.skips) || (b.frames - a.frames) || (a.build < b.build ? -1 : a.build > b.build ? 1 : 0));
    const attended = sideOut(B.att), unattended = sideOut(B.un);
    const attendedSplit = { hand: sideOut(B.split.hand), play: sideOut(B.split.play), other: sideOut(B.split.other) };
    devices[key] = {
      label: meta[key]?.label || (key === 'other' ? 'Other devices' : key),
      short: meta[key]?.short || key,
      episodes: d.episodes, frames: d.frames, skips: d.skips,
      per1k: attended.per1k, allPer1k: per1k(d.skips, d.frames),
      basis, attended, unattended, attendedSplit, attendedQuality: B.quality, otherBasis,
      // how long the two halves drew (the sum of their episodes' durations), for "left running … over 34.6 h"
      attendedMs: Math.round(B.att.ms), unattendedMs: Math.round(B.un.ms),
      pops: d.pops, popsPer1k: per1k(d.pops, d.frames),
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
        pops: pd.pops, popsPer1k: per1k(pd.pops, pd.frames), url: pd.best?.url || '', basis };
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
      if (!e || typeof e !== 'object' || !Number.isFinite(e.ts) || e.host === 'local' || !appCounted(e.app, config)) continue;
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
