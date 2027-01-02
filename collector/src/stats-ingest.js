// stats-ingest.js — primitive sanitizers, UA/device/host/app classification,
// and episode/swipe ingest payload normalization.

import { readTopline } from '../../src/meter-line.js';
import { surfaceAliasCounts } from '../../tools/jerk-daily/lib/surface-alias.mjs';
import { figureCounts } from '../../tools/jerk-daily/lib/figure-checks.mjs';
import { skipMeterReading } from '../../tools/jerk-daily/lib/skip-meter.mjs';
import { readPlayBoundary } from '../../tools/jerk-daily/lib/play-boundary.mjs';
import { readCameraResponse } from '../../tools/jerk-daily/lib/camera-response.mjs';
import { readTcTabs } from '../../tools/jerk-daily/lib/tc-tabs.mjs';
import { sanitizeVisiblePanes } from '../../tools/jerk-daily/lib/visible-panes.mjs';
import { readCutBands } from '../../tools/jerk-daily/lib/cut-bands.mjs';
import { eventSpacing, measuredHold, measuredSpan, pairCounts, pairLatency, pairSamples, probeMode } from '../../tools/jerk-daily/lib/presentation.mjs';
import { sanitizeGeneratorMarks } from '../../src/generator-marks.js';
import { regionReadings } from '../../src/region-ppt.js';
import { readUhpFold } from '../../src/uhp-fold.js';
import { readReleaseTurn } from '../../src/release-turn.js';
import { visibleRingWrap } from '../../src/ring-wrap.js';
import { recordedUnfoldSeams } from '../../src/unfold-seams.js';
import { recordedRiemannPole } from '../../src/riemann-pole.js';
export { visibleRingWrap };
export { GENERATOR_MARK_FIELDS, sanitizeGeneratorMarks } from '../../src/generator-marks.js';
import { sanitizeLoadContext } from './load-context.js';
import { sanitizeJetMotion } from './jet-motion.js';
import { limitTouchPaths, validTouchPair, validTouchPath } from './touch-path.js';
import { episodeBreakdown, episodeCauses } from './skip-breakdown.js';

export const MAX_BODY_BYTES = 64 * 1024;
export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 500;
export const EXPORT_MAX_LIMIT = 1000;
export const MAX_POP_EVENTS = 32;

export const WINDOW_MS = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  all: null,
};

export function sanitizeStr(val, maxLen = 128) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') return '';
  return String(val).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

export function sanitizeSurfaceView(id) {
  return typeof id === 'string' && /^[a-z][a-z0-9_-]{0,23}$/.test(id) ? id : '';
}

export function sanitizeHash(val, maxLen = 1024) {
  const s = sanitizeStr(val, maxLen);
  return s.replace(/^#+/, '');
}

export function clampNum(val, min, max, fallback = 0) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') {
    return fallback;
  }
  if (typeof val === 'string' && val.trim() === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function clampInt(val, min, max, fallback = 0) {
  return Math.round(clampNum(val, min, max, fallback));
}

export function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function round3(val) {
  return Math.round((Number(val) || 0) * 1000) / 1000;
}

export function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  const len = raw.length;
  if (len === 2) {
    if (raw === '[]') return Array.isArray(fallback) ? fallback : [];
    if (raw === '{}') return (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) ? fallback : {};
  }
  if (len === 4 && raw === 'null') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function isPlainObject(val) {
  return !!val && typeof val === 'object' && !Array.isArray(val);
}

function parseNonNegNumber(val) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') {
    return null;
  }
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function parseUserAgent(ua = '', device = {}) {
  const s = String(ua || '');
  const platformHint = sanitizeStr(device.platform || '', 48);
  const platformVer = sanitizeStr(device.platformVersion || '', 32);
  const isTouch = !!device.touch;

  let os = sanitizeStr(device.os || '', 48);
  if (!os) {
    if (/iPad/i.test(s) || (/Macintosh/i.test(s) && isTouch)) {
      os = 'iPadOS';
    } else if (/iPhone|iPod/i.test(s)) {
      os = 'iOS';
    } else if (/Android/i.test(s) || /^Android$/i.test(platformHint)) {
      const m = s.match(/Android\s+(\d+(?:\.\d+)?)/i);
      const ver = platformVer ? platformVer.split('.')[0] : (m ? m[1] : '');
      os = ver ? `Android ${ver}` : 'Android';
    } else if (/Mac OS X|Macintosh/i.test(s) || /^macOS$/i.test(platformHint)) {
      os = 'macOS';
    } else if (/Windows/i.test(s) || /^Windows$/i.test(platformHint)) {
      os = 'Windows';
    } else if (/CrOS/i.test(s) || /^Chrome OS$/i.test(platformHint)) {
      os = 'ChromeOS';
    } else if (/Linux/i.test(s) || /^Linux$/i.test(platformHint)) {
      os = 'Linux';
    } else {
      os = 'Unknown';
    }
  }

  let browser = sanitizeStr(device.browser || '', 48);
  if (!browser) {
    if (/Edg(?:A|iOS)?\//i.test(s)) browser = 'Edge';
    else if (/OPR\/|Opera/i.test(s)) browser = 'Opera';
    else if (/CriOS\//i.test(s) || /Chrome\/|Chromium\//i.test(s)) browser = 'Chrome';
    else if (/FxiOS\//i.test(s) || /Firefox\//i.test(s)) browser = 'Firefox';
    else if (/Safari\//i.test(s)) browser = 'Safari';
    else browser = 'Unknown';
  }

  return { os, browser };
}

function cleanGpuLabel(gpu = '') {
  let g = String(gpu || '').trim();
  if (!g) return '';
  const angleMatch = g.match(/^ANGLE\s*\([^,]+,\s*([^,)]+)/i);
  if (angleMatch) g = angleMatch[1].trim();
  g = g.replace(/,\s*or similar$/i, '').replace(/\s+GPU$/i, ' GPU').trim();
  return g.slice(0, 40);
}

export function deriveAutoName({ deviceClass, os, browser, gpu, model, vp }) {
  const parts = [];
  if (model) {
    parts.push(model);
  } else if (os && os !== 'Unknown') {
    parts.push(os);
  } else if (deviceClass) {
    parts.push(deviceClass);
  }
  if (browser && browser !== 'Unknown') parts.push(browser);
  const shortGpu = cleanGpuLabel(gpu);
  if (shortGpu && !parts.join(' ').toLowerCase().includes(shortGpu.toLowerCase())) {
    parts.push(shortGpu);
  } else if (!shortGpu && vp && vp !== '0x0') {
    parts.push(vp);
  }
  return parts.join(' · ').slice(0, 120) || 'Unknown device';
}

export function computeFallbackDeviceId({ deviceClass, os, browser, gpu, vp, dpr }) {
  const sig = `${deviceClass}|${os}|${browser}|${gpu}|${vp}|${dpr}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < sig.length; i++) {
    const ch = sig.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `dev_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(4, '0').slice(0, 4)}`;
}

export function classifyHost(rawHost = '', rawOrigin = '') {
  const check = (val) => {
    const s = String(val || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'github-pages' || s === 'spacesheep' || s === 'local') return s;
    let host = s;
    try {
      if (s.includes('://')) host = new URL(s).hostname.toLowerCase();
    } catch {
      host = s.split('/')[0].split(':')[0];
    }
    if (!host && s.startsWith('file:')) return 'local';
    if (host.endsWith('github.io')) return 'github-pages';
    if (host === 'spacesheep.dev' || host.endsWith('.spacesheep.dev') || host.endsWith('.spacesheep.app')) {
      return 'spacesheep';
    }
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.ts.net') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)
    ) {
      return 'local';
    }
    return sanitizeStr(host, 80);
  };
  return check(rawHost) || check(rawOrigin) || 'unknown';
}

export function isSharedGitHubPagesOrigin(originOrUrl = '') {
  const s = String(originOrUrl || '').trim().toLowerCase();
  if (!s) return false;
  try {
    if (s.includes('://')) {
      const u = new URL(s);
      const host = u.hostname.toLowerCase();
      const pathname = u.pathname || '/';
      return host.endsWith('github.io') && (pathname === '/' || pathname === '');
    }
  } catch { /* ignore */ }
  return /^[a-z0-9-]+\.github\.io\/?$/.test(s);
}

export function isAmbiguousAppValue(app = '') {
  const s = String(app ?? '').trim().toLowerCase();
  return s === '' || s === 'unknown' || s === 'unassigned' || s === 'ambiguous';
}

export function parseMetricVersion(val) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') return null;
  const s = String(val).trim().toLowerCase();
  if (!s) return null;
  const m = /^v?(\d{1,3})$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}

export function parseNullableMs(val, max = 86400000) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return round1(Math.min(max, n));
}

export function classifyApp(rawApp = '', hintUrl = '', rawHost = '') {
  const s = String(rawApp || '').trim().toLowerCase();
  if (s === 'orbiflow') return 'orbiflow';
  if (s === 'simple' || s.includes('simple')) return 'simple';
  if (s === 'cut' || s === 'full' || s.includes('cut')) return 'cut';
  if (s === 'unknown' || s === 'unassigned' || s === 'ambiguous') return '';
  if (s) return sanitizeStr(s, 32);
  const h = String(hintUrl || '').trim().toLowerCase();
  if (h.includes('fenchel-nielsen-simple')) return 'simple';
  if (h.includes('fenchel-nielsen-cut')) return 'cut';
  if (h.includes('/orbiflow')) return 'orbiflow';
  // Never infer app from a shared GitHub Pages origin alone (ambiguous first-day rows on
  // yaroslavvb.github.io stay unassignable unless explicitly tagged).
  if (isSharedGitHubPagesOrigin(h)) return '';
  if (!h && String(rawHost || '').trim().toLowerCase() === 'github-pages') return '';
  return 'cut';
}

function sanitizeStringArray(arr, maxItems = 32, maxLen = 64) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (let i = 0; i < arr.length && out.length < maxItems; i++) {
    const s = sanitizeStr(arr[i], maxLen);
    if (s) out.push(s);
  }
  return out;
}

function sanitizeCauses(raw, skips) {
  const out = {};
  let count = 0;
  for (const [k, n] of Object.entries(episodeCauses(raw, skips))) {
    if (count >= 24) break;
    const rawKey = sanitizeStr(k, 48);
    if (!rawKey) continue;
    const key = /^gpu(?:\s|$)/i.test(rawKey) ? 'gpu' : rawKey;
    if (!(key in Object.prototype)) {
      if (!(key in out)) count++;
      out[key] = (out[key] || 0) + n;
    }
  }
  // A capped or sanitized key list may leave a remainder.
  return episodeCauses(out, skips);
}

function sanitizeTopStages(raw) {
  const out = [];
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length && out.length < 16; i++) {
      const item = raw[i];
      if (!isPlainObject(item)) continue;
      const name = sanitizeStr(item.name ?? item.stage ?? item.key ?? '', 64);
      if (!name) continue;
      out.push({
        name,
        ms: round2(clampNum(item.ms ?? item.p95Ms ?? item.maxMs ?? item.meanMs ?? item.avgMs ?? 0, 0, 60000, 0)),
        ...(item.p95Ms !== undefined ? { p95Ms: round2(clampNum(item.p95Ms, 0, 60000, 0)) } : {}),
        ...(item.maxMs !== undefined ? { maxMs: round2(clampNum(item.maxMs, 0, 60000, 0)) } : {}),
        ...(item.meanMs !== undefined ? { meanMs: round2(clampNum(item.meanMs, 0, 60000, 0)) } : {}),
        ...(item.avgMs !== undefined ? { avgMs: round2(clampNum(item.avgMs, 0, 60000, 0)) } : {}),
        ...(item.calls !== undefined ? { calls: clampInt(item.calls, 0, 1000000, 0) } : {}),
      });
    }
    return out;
  }
  if (isPlainObject(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (out.length >= 16) break;
      const name = sanitizeStr(k, 64);
      if (!name) continue;
      if (isPlainObject(v)) {
        out.push({
          name,
          ms: round2(clampNum(v.ms ?? v.p95Ms ?? v.maxMs ?? v.meanMs ?? v.avgMs ?? 0, 0, 60000, 0)),
          ...(v.p95Ms !== undefined ? { p95Ms: round2(clampNum(v.p95Ms, 0, 60000, 0)) } : {}),
          ...(v.maxMs !== undefined ? { maxMs: round2(clampNum(v.maxMs, 0, 60000, 0)) } : {}),
          ...(v.meanMs !== undefined ? { meanMs: round2(clampNum(v.meanMs, 0, 60000, 0)) } : {}),
        });
      } else {
        out.push({ name, ms: round2(clampNum(v, 0, 60000, 0)) });
      }
    }
  }
  return out;
}

function parseDurationMs(val) {
  if (typeof val !== 'number' && (typeof val !== 'string' || !val.trim())) return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? round2(Math.min(n, 60000)) : null;
}

function sanitizeClockTiming(raw) {
  if (!isPlainObject(raw)) return;
  const drawGapMs = parseDurationMs(raw.drawGapMs), beatMs = parseDurationMs(raw.beatMs);
  if (!(drawGapMs > 0 && beatMs > 0 && Number.isInteger(raw.every) && raw.every >= 1 && raw.every <= 120)) return;
  const timing = { drawGapMs, beatMs, every: raw.every };
  if (Number.isFinite(raw.tRelMs) && raw.tRelMs >= 0) timing.tRelMs = clampInt(raw.tRelMs, 0, 86400000, 0);
  for (const key of ['prevWorkMs', 'startLagMs']) {
    const value = parseDurationMs(raw[key]);
    if (value !== null) timing[key] = value;
  }
  const between = parseDurationMs(raw.betweenMs);
  if (raw.callback === 'none' && raw.betweenMs == null) timing.callback = 'none';
  if (['paced', 'still', 'undrawn'].includes(raw.callback) && between > 0 && between < drawGapMs) {
    timing.callback = raw.callback;
    timing.betweenMs = between;
  }
  return timing;
}

function sanitizeSkipEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 32; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    // At the end of a short visit, a fabricated zero would be excluded
    // as a tab switch. Keep the event and leave its time unknown.
    const rawTime = ev.tRelMs ?? ev.t;
    const time = typeof rawTime === 'string' && rawTime.trim() ? Number(rawTime) : rawTime;
    const entry = {
      ...(Number.isFinite(time) && time >= 0 && time <= 86400000 && { tRelMs: Math.round(time) }),
      cause: sanitizeStr(ev.cause || ev.why || ev.kind || 'skip', 240) || 'skip',
      handedMs: round2(clampNum(ev.handedMs ?? ev.handoverMs ?? 0, 0, 60000, 0)),
      shownMs: round2(clampNum(ev.shownMs ?? ev.lateMs ?? 0, 0, 60000, 0)),
      clockMs: round2(clampNum(ev.clockMs ?? ev.ms ?? 0, 0, 60000, 0)),
      refreshes: clampInt(ev.refreshes ?? ev.n ?? 1, 0, 1000, 1),
    };
    if (entry.handedMs > 0 && Number.isFinite(ev.rafLagMs) && ev.rafLagMs >= 0 && ev.rafLagMs <= entry.handedMs) {
      entry.rafLagMs = round2(ev.rafLagMs);
    }
    const timing = entry.clockMs > 0 && sanitizeClockTiming(ev.clockTiming);
    if (timing) entry.clockTiming = timing;
    if (Array.isArray(ev.kinds)) {
      entry.kinds = sanitizeStringArray(ev.kinds, 8, 32);
    } else if (ev.kind) {
      entry.kinds = [sanitizeStr(ev.kind, 32)].filter(Boolean);
    }
    if (ev.phase) {
      const ph = sanitizeStr(ev.phase, 24);
      if (ph) entry.phase = ph;
    }
    if (ev.jsMs !== undefined && Number.isFinite(Number(ev.jsMs))) {
      entry.jsMs = round2(clampNum(ev.jsMs, 0, 60000, 0));
    }
    if (ev.stage) {
      const stg = sanitizeStr(ev.stage, 48);
      if (stg) entry.stage = stg;
    }
    const timer = parseDurationMs(ev.gpuMs), queue = parseDurationMs(ev.gpuQueueMs);
    if (timer !== null) {
      entry.gpuMs = timer;
      if (['event', 'frame', 'snapshot'].includes(ev.gpuMsSource)) entry.gpuMsSource = ev.gpuMsSource;
    }
    if (queue !== null) entry.gpuQueueMs = queue;
    if (ev.fboPasses !== undefined && Number.isFinite(Number(ev.fboPasses))) {
      entry.fboPasses = clampInt(ev.fboPasses, 0, 100000, 0);
    }
    if (ev.compiled !== undefined) entry.compiled = !!ev.compiled;
    if (typeof ev.fboAlloc === 'boolean') entry.fboAlloc = ev.fboAlloc;
    if (ev.resChanged !== undefined) entry.resChanged = !!ev.resChanged;
    if (ev.tier !== undefined && Number.isFinite(Number(ev.tier))) {
      entry.tier = clampInt(ev.tier, -10, 100, 0);
    }
    // (the skips an entry of the log holds, and the pictures' times lost in it: one entry may be several skips)
    if (ev.lost !== undefined && Number.isFinite(Number(ev.lost))) {
      entry.n = clampInt(ev.n, 0, 10000, 0);
      entry.lost = round2(clampNum(ev.lost, 0, 10000, 0));
    }
    if (ev.eventId !== undefined && ev.eventId !== null && ev.eventId !== '') {
      if (typeof ev.eventId === 'number' && Number.isFinite(ev.eventId)) {
        entry.eventId = clampInt(ev.eventId, 0, 1000000000, 0);
      } else {
        const eid = sanitizeStr(ev.eventId, 48);
        if (eid) entry.eventId = eid;
      }
    }
    if (ev.primaryCause) {
      const pc = sanitizeStr(ev.primaryCause, 48);
      if (pc) entry.primaryCause = pc;
    }
    if (Array.isArray(ev.signals)) {
      const sigs = sanitizeStringArray(ev.signals, 12, 48);
      if (sigs.length) entry.signals = sigs;
    }
    if (ev.workMs !== undefined && ev.workMs !== null && ev.workMs !== '' && typeof ev.workMs !== 'boolean' && Number.isFinite(Number(ev.workMs))) {
      entry.workMs = round2(clampNum(ev.workMs, 0, 60000, 0));
    }
    if (ev.budgetMs !== undefined && ev.budgetMs !== null && ev.budgetMs !== '' && typeof ev.budgetMs !== 'boolean' && Number.isFinite(Number(ev.budgetMs))) {
      entry.budgetMs = round2(clampNum(ev.budgetMs, 0, 60000, 0));
    }
    if (ev.observer) {
      const obs = sanitizeStr(ev.observer, 24);
      if (obs) entry.observer = obs;
    }
    if (Array.isArray(ev.missingFields)) {
      const mf = sanitizeStringArray(ev.missingFields, 12, 48);
      if (mf.length) entry.missingFields = mf;
    }
    out.push(entry);
  }
  return out;
}

// Presentation counts are adjacent browser observations. A delayed pair may
// fill the other half of a skip and still belongs in this timeline.
function sanitizePresentation(p) {
  if (!isPlainObject(p)) return null;
  const { pairs, held, lost } = pairCounts(p);
  const spacing = eventSpacing(p.spacing, held + lost);
  const latency = pairLatency(p);
  const missing = clampInt(p.missing, 0, 10000000);
  const gaps = clampInt(p.gaps, 0, missing);
  const pending = clampInt(p.pending, 0, 10000000);
  if (!pairs && !gaps && !pending) return null;
  const samples = pairSamples(p.samples, held, lost);
  return {
    pairs, ms: round2(measuredSpan(p.ms, pairs) ?? 0),
    held, lost, gaps, missing, pending,
    ...(spacing && { spacing }), ...(latency && { latency }),
    maxHeldMs: round2(measuredHold(p) ?? 0), samples,
  };
}

/**
 * What an episode's count of skips rests on, and what its build says of the tree it was made from (Orbiflow's builds
 * from Sat 12 Dec 2026 on: src/skip-log-format.js, formatSkipAccount, and tools/build.mjs). `skipRule` 2: a skip is one
 * picture's time of lost refreshes, where an episode without it counted runs of late frames; `skipRuns` goes on with
 * that older count, so the two can be set side by side. `stood` is how long each picture stood on the screen.
 * `onsetPictures`, `freezePictures`, `coveredPictures` and `missedPictures` are what no count of skips holds, and `pictureMs` is the time that
 * a picture has on that screen, 16.67 on one of 60 or 120 Hz (since 24 Dec 2026: formatUncounted in the same file).
 * `popRule` is what `pops` counts, as `skipRule` is for the skips (popRuleOf in stats-episodes.js says the two), and `causeRule`
 * how `skipBreakdown` lays the skips to their causes: 2, since January 2027, by what held each late picture's own frames, where an episode
 * without it gave the script every loss that had a slow frame near it (CAUSE_RULE in the same file).
 */
function sanitizeSkipAccount(raw, diagRaw = {}) {
  const out = {};
  const rawStood = isPlainObject(raw.stood) && Array.isArray(raw.stood.by)
    ? raw.stood
    : (isPlainObject(diagRaw.stood) && Array.isArray(diagRaw.stood.by) ? diagRaw.stood : null);
  const srcVal = (k) => (raw[k] !== undefined ? raw[k] : diagRaw[k]);
  const isFinNum = (v) => v !== undefined && v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
  if (rawStood) {
    out.skipRule = clampInt(srcVal('skipRule'), 1, 99, 2);
    out.skipRuns = clampInt(srcVal('skipRuns'), 0, 1000000, 0);
    out.lostPictures = round2(clampNum(srcVal('lostPictures'), 0, 1000000, 0));
    out.stood = {
      hz: clampInt(rawStood.hz, 0, 1000, 0),
      by: Array.from({ length: 5 }, (_, i) => clampInt(rawStood.by[i], 0, 100000000, 0)),
      ms: clampInt(rawStood.ms, 0, 86400000, 0),
    };
    if (out.stood.ms && isFinNum(srcVal('fpsMotion'))) out.fpsMotion = round1(clampNum(srcVal('fpsMotion'), 0, 1000));
    const mode = probeMode({ stood: rawStood });
    if (mode) out.stood.probe = mode;
    const presentation = sanitizePresentation(rawStood.presentation);
    if (presentation) out.stood.presentation = presentation;
  } else {
    if (isFinNum(srcVal('skipRuns'))) out.skipRuns = clampInt(srcVal('skipRuns'), 0, 1000000, 0);
    if (isFinNum(srcVal('lostPictures'))) out.lostPictures = round2(clampNum(srcVal('lostPictures'), 0, 1000000, 0));
    if (isFinNum(srcVal('fpsMotion'))) out.fpsMotion = round1(clampNum(srcVal('fpsMotion'), 0, 1000, 0));
  }
  for (const k of ['onsetPictures', 'freezePictures', 'coveredPictures', 'missedPictures']) if (isFinNum(srcVal(k))) out[k] = round2(clampNum(srcVal(k), 0, 1000000, 0));
  const pictureMs = round2(clampNum(srcVal('pictureMs'), 0, 1000, 0));
  if (pictureMs) out.pictureMs = pictureMs;
  for (const k of ['popRule', 'causeRule']) if (isFinNum(srcVal(k))) out[k] = clampInt(srcVal(k), 1, 99, 1);
  const buildTs = sanitizeStr(raw.buildTs || diagRaw.buildTs || '', 40);
  const buildMark = sanitizeStr(raw.buildMark || diagRaw.buildMark || '', 48);
  if (buildTs) out.buildTs = buildTs;
  if (buildMark) out.buildMark = buildMark;
  return out;
}

// Only keep a complete, ordered path whose deltas still account for
// the original step. On a malformed path the old wheel summary survives.
const WHEEL_POINTS_PER_EPISODE = 224;
function wheelPathOf(step, clean) {
  const points = step.wheelPath;
  if (!Array.isArray(points) || points.length < 2 || points.length > WHEEL_POINTS_PER_EPISODE || points.length > clean.events
    || clean.dt !== step.dt || clean.events !== step.events || !Number.isInteger(clean.events)
    || !Number.isFinite(step.dx) || !Number.isFinite(step.dy)
    || Math.abs(step.dx) > 100000 || Math.abs(step.dy) > 100000
    || (points.length < clean.events) !== (step.wheelTruncated ?? false)) return null;
  const path = [];
  let previous = 0, sumX = 0, sumY = 0;
  for (const point of points) {
    if (!Array.isArray(point) || point.length !== 3) return null;
    const [t, x, y] = point;
    if (!Number.isInteger(t) || t < previous || t > clean.dt
      || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 100000 || Math.abs(y) > 100000) return null;
    previous = t;
    sumX += round2(x);
    sumY += round2(y);
    path.push([t, round2(x), round2(y)]);
  }
  if (path[0][0] !== 0 || previous !== clean.dt
    || Math.abs(sumX - clean.dx) > 0.0100001 || Math.abs(sumY - clean.dy) > 0.0100001) return null;
  return path;
}

function sanitizeTrace(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  let pointsLeft = WHEEL_POINTS_PER_EPISODE, pathsLeft = 48;
  for (let i = 0; i < raw.length && out.length < 128; i++) {
    const step = raw[i];
    if (!isPlainObject(step)) continue;
    const op = sanitizeStr(step.op || step.action || '', 32);
    if (!op) continue;
    const clean = {
      op,
      t: clampInt(step.t ?? 0, 0, 86400000, 0),
      dt: clampInt(step.dt ?? 0, 0, 600000, 0),
    };
    if (step.cancelled === true && (op === 'drag' || (op === 'pointer-motion' && step.kind === 'drag'))) {
      clean.cancelled = true;
    }
    if (op === 'pointer-motion') {
      // A report boundary cut through this gesture. Preserve the observation
      // without coordinates, a pointer ID or fields that could imply a swipe.
      if (!['drag', 'paint', 'surface-drag'].includes(step.kind) || !['pattern', 'surface'].includes(step.target)
        || !Number.isInteger(step.events) || step.events < 0) continue;
      clean.kind = step.kind;
      clean.target = step.target;
      clean.events = Math.min(step.events, 100000);
      if (['mouse', 'touch', 'pen'].includes(step.ptr)) clean.ptr = step.ptr;
      for (const key of ['ms', 'actualMs']) {
        if (Number.isFinite(step[key]) && step[key] >= 0) clean[key] = round2(Math.min(step[key], 600000));
      }
      // A camera response can arrive in the next report without another move.
      if (clean.events || clean.actualMs !== undefined) out.push(clean);
      continue;
    }
    // Keep the two contacts associated even when a path was omitted.
    // A pinch records the zoom produced by the pair, never a third path.
    const pair = validTouchPair(step.touchPair) && (step.target == null || step.target === 'pattern');
    const contact = step.op === 'drag' && step.ptr === 'touch';
    if (pair && (contact || step.op === 'zoom-pinch')) {
      clean.touchPair = step.touchPair;
      if (step.target === 'pattern') clean.target = 'pattern';
      const keys = contact ? ['x0', 'y0', 'x1', 'y1'] : ['x', 'y', 'from', 'to'];
      for (const key of keys) {
        if (Number.isFinite(step[key]) && Math.abs(step[key]) <= 100000) clean[key] = step[key];
      }
      if (contact) {
        clean.ptr = 'touch';
        if (step.touchSlot === 0 || step.touchSlot === 1) clean.touchSlot = step.touchSlot;
        if (typeof step.flick === 'boolean') clean.flick = !clean.cancelled && step.flick;
        for (const key of ['ms', 'actualMs']) {
          if (Number.isFinite(step[key]) && step[key] >= 0) clean[key] = round2(Math.min(step[key], 600000));
        }
        if (validTouchPath(step)) {
          clean.touchPath = step.touchPath.map(([ms, x, y]) => [ms, x, y]);
        }
      }
      out.push(clean);
      continue;
    }
    for (const numKey of [
      'x0', 'y0', 'x1', 'y1', 'x', 'y', 'dx', 'dy', 'ghostMax', 'ghostFrames', 'dir', 'v', 'ms',
      'brushPx', 'deltaMode', 'maxDeltaPx',
      'firstFrameMs', 'inputToDrawMs', 'inputToHandoffMs', 'inputToShownMs',
      'firstEventLatencyMs', 'lastEventLatencyMs',
      'scale', 'spread', 'centerX', 'centerY',
      'events', 'maxGapMs', 'frames', 'actualMs',
      'half1MaxDtMs', 'half2MaxDtMs', 'half2Frames', 'blurChanges', 'dirDeg',
    ]) {
      if (op === 'play' && numKey === 'actualMs') {
        if (step.to === 'on' && !step.cancelled && Number.isFinite(step.actualMs) && step.actualMs >= 0 && step.actualMs <= 600000)
          clean.actualMs = round2(step.actualMs);
      } else if (step[numKey] === null && (
        numKey === 'firstFrameMs' || numKey === 'inputToDrawMs' || numKey === 'inputToHandoffMs' ||
        numKey === 'inputToShownMs' || numKey === 'firstEventLatencyMs' || numKey === 'lastEventLatencyMs'
      )) {
        clean[numKey] = null;
      } else if (step[numKey] !== undefined && step[numKey] !== null && step[numKey] !== '' && typeof step[numKey] !== 'boolean' && Number.isFinite(Number(step[numKey]))) {
        clean[numKey] = Math.round(clampNum(step[numKey], -100000, 100000, 0) * 10000) / 10000;
      }
    }
    if (op === 'wheel' || op === 'zoom') {
      // The batch may have more than one dispatch before its first draw,
      // and may end before the last dispatch has a draw of its own.
      for (const key of ['firstEventDrawMs', 'lastEventDrawMs', 'firstDrawLastEventMs']) {
        const value = step[key];
        if (value === null) clean[key] = null;
        else if (Number.isFinite(value) && value >= 0 && value <= 600000) clean[key] = round2(value);
      }
      const firstDraw = clean.firstEventDrawMs ?? clean.firstFrameMs;
      if (firstDraw == null && (clean.firstEventDrawMs === null || clean.firstFrameMs === null)
          && ['backgrounded-before-draw', 'no-draw-before-flush'].includes(step.firstDrawMissingReason)) {
        clean.firstDrawMissingReason = step.firstDrawMissingReason;
      }
    }
    if ((op === 'wheel' || op === 'zoom') && clean.events > 1) {
      // These measure the same interval as maxGapMs. Do not combine a
      // wait from one event with the largest event gap in another pair.
      if (clean.maxGapMs > 0 && Number.isInteger(step.gapAtMs) && step.gapAtMs >= 0 && step.gapAtMs <= clean.dt) {
        clean.gapAtMs = step.gapAtMs;
        const { gapEventMs, gapDispatchMs } = step;
        // A negative wait at the preceding event implies incompatible
        // clocks. Allow the sender's three roundings to tenths of a ms.
        if (Number.isFinite(gapEventMs) && gapEventMs >= 0 && gapEventMs <= 600000 &&
            Number.isFinite(gapDispatchMs) && gapDispatchMs >= 0 && gapDispatchMs <= 600000 &&
            gapEventMs + gapDispatchMs + 0.2 >= clean.maxGapMs) {
          clean.gapEventMs = round2(gapEventMs);
          clean.gapDispatchMs = round2(gapDispatchMs);
        }
      }
      const path = wheelPathOf(step, clean);
      if (path && pathsLeft > 0 && path.length <= pointsLeft) {
        clean.wheelPath = path;
        if (path.length < clean.events) clean.wheelTruncated = true;
        pointsLeft -= path.length;
        pathsLeft--;
      } else if (path || (step.wheelPath === undefined && step.wheelTruncated === true)) {
        clean.wheelTruncated = true;
      }
    }
    for (const mixKey of ['from', 'to']) {
      const val = step[mixKey];
      if (op === 'tc') {
        if (typeof val === 'string' && val.length < 48 && /^[a-z0-9._]*$/.test(val)) clean[mixKey] = val;
        continue;
      }
      if (val === undefined || val === null || val === '') continue;
      if (typeof val === 'number' && Number.isFinite(val)) {
        clean[mixKey] = Math.round(clampNum(val, -100000, 100000, 0) * 10000) / 10000;
      } else if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed !== '' && /^-?\d+(?:\.\d+)?$/.test(trimmed) && Number.isFinite(Number(trimmed))) {
          clean[mixKey] = Math.round(clampNum(Number(trimmed), -100000, 100000, 0) * 10000) / 10000;
        } else {
          const sv = sanitizeStr(trimmed, 48);
          if (sv) clean[mixKey] = sv;
        }
      }
    }
    for (const boolKey of ['flick', 'ctrlKey', 'dearTripped', 'timedOut']) {
      if (step[boolKey] !== undefined) clean[boolKey] = !!step[boolKey];
    }
    if (clean.cancelled && clean.flick) clean.flick = false;
    for (const strKey of ['ptr', 'target', 'cutId', 'param', 'value', 'note', 'label', 'kind', 'routed', 'bag', 'ink']) {
      if (step[strKey] !== undefined) {
        const sv = sanitizeStr(step[strKey], 64);
        if (sv) clean[strKey] = sv;
      }
    }
    out.push(clean);
  }
  limitTouchPaths(out);
  return out;
}

// Keep measurements on both histories. The companion record can be
// sampled out in a burst. Keep rendering paths as short tags, never URLs.
function visualEvidence(event) {
  const clean = {};
  for (const name of ['mode', 'source', 'pane', 'edge', 'channel', 'direction']) {
    if (typeof event[name] === 'string' && event[name]) clean[name] = sanitizeStr(event[name], 48);
  }
  for (const name of ['px', 'x', 'y', 'copies', 'lost', 'gained', 'offsetPx', 'topPx', 'bottomPx', 'leftPx', 'rightPx',
    'viewportW', 'viewportH', 'paneW', 'paneH',
    'heldFrames', 'durationMs', 'meanStepPx', 'dtMs', 'missedFrames', 'dP', 'prevStepPx', 'emaPx']) {
    if (Number.isFinite(event[name])) clean[name] = round3(clampNum(event[name], -1000000, 10000000, 0));
  }
  for (const name of ['renderPathFrom', 'renderPathTo', 'fromPath', 'toPath']) {
    if (typeof event[name] === 'string' && /^[a-z0-9_-]{1,24}$/i.test(event[name])) clean[name] = event[name];
  }
  for (const name of ['flicker', 'headingJump', 'freezeJump', 'impulseJump', 'sawtooth']) {
    if (typeof event[name] === 'boolean') clean[name] = event[name];
  }
  return clean;
}

const POP_COLOR_FIELDS = ['dFg', 'dSat', 'dRimL', 'dRimSat', 'dRimC', 'dInk', 'dOpp', 'blkColorDelta', 'dOuterRimC', 'd2Fine'];

// Some older samples have a measurement but no detector name. Only an
// actual reading can promote an unnamed record to a counted visual jump.
function hasPopMeasurement(ev) {
  return ['score', 'dL', 'dHF', 'dFine'].some(k => Number.isFinite(clampNum(ev[k], -10, 100000, NaN)))
    || POP_COLOR_FIELDS.some(k => Number.isFinite(ev[k]))
    || ['px', 'copies', 'lost', 'gained', 'offsetPx', 'cv', 'zeroFrac'].some(k => Number.isFinite(ev[k]));
}

// The comparison shader reports magnitudes. The appearance detector
// reports signed changes, including a loss of foreground or rim contrast.
function sanitizePopEvents(raw, near = false) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const cap = near ? 16 : MAX_POP_EVENTS;
  for (const ev of raw) {
    if (out.length >= cap) break;
    if (!isPlainObject(ev)) continue;
    const kind = typeof ev.kind === 'string' ? sanitizeStr(ev.kind, 48) : '';
    if (!kind && !hasPopMeasurement(ev)) continue;
    const clean = {
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      ...(ev.ts !== undefined ? { ts: clampInt(ev.ts, 0, 9999999999999, 0) } : {}),
      kind: kind || 'visual-jump',
      score: round3(clampNum(ev.score, 0, 100000)),
      thresh: round3(clampNum(ev.thresh, 0, 100000)),
      dL: round3(clampNum(ev.dL, -10, 10)),
      dHF: round3(clampNum(ev.dHF, -10, 10)),
      dFine: round3(clampNum(ev.dFine, -10, 10)),
      speedPx: round1(clampNum(ev.speedPx, 0, 100000)),
      ...(ev.ppt !== null && ev.ppt !== undefined ? { ppt: round2(clampNum(ev.ppt, 0, 1000)) } : {}),
      ...visualEvidence(ev),
    };
    for (const field of POP_COLOR_FIELDS) {
      if (Number.isFinite(ev[field])) clean[field] = round3(clampNum(ev[field], -10, 10));
    }
    if (Number.isFinite(ev.cv)) clean.cv = round3(clampNum(ev.cv, 0, 100));
    if (Number.isFinite(ev.zeroFrac)) clean.zeroFrac = round3(clampNum(ev.zeroFrac, 0, 1));
    if (near) {
      clean.suppressed = !!ev.suppressed;
      clean.reason = sanitizeStr(ev.reason || '', 32);
    } else {
      if (ev.tier !== undefined) clean.tier = clampInt(ev.tier, -10, 100);
      if (ev.abrupt) clean.abrupt = true;
    }
    out.push(clean);
  }
  return out;
}

function sanitizeTierEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 32; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    out.push({
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      ...(ev.ts !== undefined ? { ts: clampInt(ev.ts, 0, 9999999999999, 0) } : {}),
      kind: sanitizeStr(ev.kind || 'tier', 32) || 'tier',
      fromTier: ev.fromTier !== null && ev.fromTier !== undefined ? clampInt(ev.fromTier, -10, 100, 0) : null,
      toTier: ev.toTier !== null && ev.toTier !== undefined ? clampInt(ev.toTier, -10, 100, 0) : null,
      reason: sanitizeStr(ev.reason || '', 48),
      mode: sanitizeStr(ev.mode || '', 24),
      detail: sanitizeStr(ev.detail || '', 64),
      dyeRes: clampInt(ev.dyeRes ?? 0, 0, 32768, 0),
      drsScale: round2(clampNum(ev.drsScale ?? 1, 0.05, 4, 1)),
      canvasPx: sanitizeStr(ev.canvasPx || '', 32),
      childActive: !!ev.childActive,
    });
  }
  return out;
}

function sanitizeGrade(val, fallback = '') {
  const s = sanitizeStr(val || '', 16).toLowerCase();
  if (s === 'sharp' || s === 'soft' || s === 'blurry') return s;
  return fallback;
}

// A count describes completed reads supplying this snapshot, independent
// of the optional blank detector and the red comparison channel.
const IMAGE_LIMITS = {
  imgSharpness: 100, centerSharpness: 100, edgeSharpness: 100, centerBlurRatio: 100,
  lumaMean: 1, lumaStd: 1, flatFrac: 1, whiteFrac: 1, blackFrac: 1, seamScore: 10,
};
export const IMAGE_FIELDS = Object.keys(IMAGE_LIMITS);

export function imageCoverage(imageSamples, imageSource) {
  if (!Number.isSafeInteger(imageSamples) || imageSamples < 0 || imageSamples > 10000000) return {};
  return { imageSamples, ...(imageSamples && ['canvas', 'gpu'].includes(imageSource) && { imageSource }) };
}

// Regional spacing uses backing pixels. The sphere footprint uses CSS
// pixels and can also arrive at the top level of an ingest payload.
export function dyeSampling(fidelity, raw) {
  const out = regionReadings(fidelity) ?? {};
  for (const field of ['dyeFootprintCssPx', 'peakDyeFootprintCssPx']) {
    const spacing = raw?.[field] ?? fidelity[field];
    if (Number.isFinite(spacing) && spacing > 0 && spacing <= 32768) out[field] = spacing;
  }
  return out;
}

export const RING_WRAP_FIELDS = ['v', 'copies', 'period', 'colors', 'moved', 'steps', 'shift', 'probes', 'rows', 'jumps', 'hits'];
export const UNFOLD_SEAM_FIELDS = ['v', 'phase', 'at', 'checks', 'expected', 'missing', 'faint', 'sampled', 'weak'];
export const RIEMANN_POLE_FIELDS = ['v', 'probes', 'holes', 'radius', 'inner', 'outer', 'finite'];

export const UHP_FOLD_FIELDS = ['n', 'left', 'right', 'unknown', 'limit', 'periodPx', 'views'];

// A different chart can still carry the last half-plane camera.
export function uhpFoldForView(view, value) {
  return view.chart === 'uhp' && (view.print === 'jets' || view.print === 'fluid') ? readUhpFold(value) : null;
}

export function reportedImage(raw, fidelity = raw.fidelity ?? {}, spatial = fidelity.spatial ?? {}) {
  const image = imageCoverage(raw.imageSamples ?? fidelity.imageSamples, raw.imageSource ?? fidelity.imageSource);
  // Never synthesize a measured zero from an incomplete snapshot.
  if (image.imageSamples > 0 && !IMAGE_FIELDS.every(key => {
    const n = raw[key] ?? fidelity[key] ?? spatial[key];
    return Number.isFinite(n) && n >= 0 && n <= IMAGE_LIMITS[key];
  })) return {};
  return image;
}

function sanitizeGhostGrade(val, ghostMax = 0) {
  const s = sanitizeStr(val || '', 16).toLowerCase();
  if (s === 'none' || s === 'mild' || s === 'moderate' || s === 'severe') return s;
  if (ghostMax >= 0.70) return 'severe';
  if (ghostMax >= 0.40) return 'moderate';
  if (ghostMax >= 0.15) return 'mild';
  if (ghostMax > 0) return 'none';
  return '';
}

export function sanitizeTransportTrim(raw) {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  if (raw.reason === 'capture') {
    return Number.isSafeInteger(raw.traceDropped) && raw.traceDropped > 0 && raw.traceDropped <= 100000000
      ? { v: 1, reason: 'capture', traceDropped: raw.traceDropped } : null;
  }
  if (!['request', 'outbox'].includes(raw.reason)) return null;
  const out = { v: 1, reason: raw.reason };
  for (const key of ['originalBytes', 'traceDropped', 'swipesDropped', 'anomaliesDropped', 'popsDropped', 'skipsDropped']) {
    if (!Number.isSafeInteger(raw[key]) || raw[key] < 0 || raw[key] > 100000000) return null;
    out[key] = raw[key];
  }
  return out.originalBytes ? out : null;
}

// A missing observation must stay distinct from a measured zero. Keep
// counts for excluded camera steps separate from frame skips.
export function sanitizePanDrift(raw) {
  if (!isPlainObject(raw) || raw.v !== 1 || !Number.isInteger(raw.samples) || raw.samples < 0) return null;
  const clean = { v: 1, samples: clampInt(raw.samples, 0, 10000000) };
  for (const key of ['wheelSamples', 'skipped', 'flagged']) {
    if (Number.isInteger(raw[key]) && raw[key] >= 0) {
      clean[key] = clampInt(raw[key], 0, key === 'wheelSamples' ? clean.samples : 10000000);
    }
  }
  if (Number.isFinite(raw.maxErrorPx) && raw.maxErrorPx >= 0) clean.maxErrorPx = round3(clampNum(raw.maxErrorPx, 0, 1000000));
  for (const key of ['maxDxPx', 'maxDyPx']) {
    if (Number.isFinite(raw[key])) clean[key] = round3(clampNum(raw[key], -1000000, 1000000));
  }
  return clean;
}

// Counts come from one episode window. A missing pair is legacy or
// incomplete evidence. A measured 0/0 means there was no eligible motion.
export function sanitizeGhostShutter(ghostMovingFrames, ghostShutterFrames, ghostSamples) {
  if (![ghostShutterFrames, ghostMovingFrames, ghostSamples].every(Number.isSafeInteger)
      || ghostShutterFrames < 0 || ghostShutterFrames > ghostMovingFrames
      || ghostMovingFrames > ghostSamples || ghostSamples > 10000000) return null;
  return {
    ghostMovingFrames, ghostShutterFrames,
    shutterCoveredPct: ghostMovingFrames ? 100 * ghostShutterFrames / ghostMovingFrames : null,
  };
}

const GHOST_BLUR_LIMITS = { blurSteps: 3, blurTaps: 10000000, blurPasses: 6, tentTravel: 10000000, prevTravel: 10000000, leakScore: 2 };

function sanitizeAnomalies(raw, cap = 24) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < cap; i++) {
    const an = raw[i];
    if (!isPlainObject(an)) continue;
    const kind = sanitizeStr(an.kind || 'anomaly', 48);
    if (!kind) continue;
    const severity = sanitizeStr(an.severity || 'medium', 16) || 'medium';
    const clean = {
      tRelMs: clampInt(an.tRelMs ?? an.t ?? 0, 0, 86400000, 0),
      ...(an.ts !== undefined ? { ts: clampInt(an.ts, 0, 9999999999999, 0) } : {}),
      kind,
      severity,
      ...visualEvidence(an),
    };
    // Preserve the triggering sample, which may differ from the final
    // picture of an episode. The page reports sharpness to four places.
    for (const name of ['topBlackFrac', 'botBlackFrac']) {
      if (Number.isFinite(an[name])) clean[name] = round3(clampNum(an[name], 0, 1));
    }
    for (const name of ['topSharpness', 'botSharpness', 'centerSharpness', 'edgeSharpness', 'imgSharpness', 'topBlurRatio']) {
      if (Number.isFinite(an[name])) clean[name] = Math.round(clampNum(an[name], 0, 1000) * 10000) / 10000;
    }
    for (const name of ['worstPpt', 'atlasPpt', 'score', 'thresh']) {
      if (Number.isFinite(an[name])) clean[name] = round3(clampNum(an[name], 0, 100000));
    }
    if (kind === 'moderate-ghosting' || kind === 'severe-ghosting' || kind === 'generator-ghosting') {
      for (const [key, limit] of Object.entries(GHOST_BLUR_LIMITS)) {
        if (Number.isFinite(an[key]) && an[key] >= 0 && an[key] <= limit) clean[key] = an[key];
      }
    }
    if (kind === 'disc-rim-gap') {
      for (const name of ['gapPx', 'restGapPx']) {
        if (Number.isFinite(an[name])) clean[name] = round3(clampNum(an[name], 0, 100000));
      }
      if (Number.isFinite(an.arcFraction)) clean.arcFraction = round3(clampNum(an.arcFraction, 0, 1));
      if (Number.isFinite(an.samples)) clean.samples = clampInt(an.samples, 0, 1000000);
      if (Number.isFinite(an.drsScale)) clean.drsScale = round3(clampNum(an.drsScale, 0.05, 4));
    }
    if (kind === 'edge-color-band') {
      if (!['top', 'bottom', 'left', 'right'].includes(an.edge)) delete clean.edge;
      for (const key of ['flipCssPx', 'excessCssPx', 'travelCssPx']) {
        if (Number.isFinite(an[key]) && an[key] >= 0 && an[key] <= 1000000) clean[key] = round3(an[key]);
      }
      // Excess subtracts an interior control from the measured edge span.
      if (clean.excessCssPx > clean.flipCssPx) delete clean.excessCssPx;
      if (Number.isFinite(an.flipShare) && an.flipShare >= 0 && an.flipShare <= 1) clean.flipShare = round3(an.flipShare);
    }
    const numFields = [
      'ppt', 'simPpt', 'ghostMax', 'stepPx', 'copies', 'velPxPerSec', 'drawHz',
      'centerBlurRatio', 'lumaMean', 'lumaStd',
      'prevLumaStd', 'blackFrac', 'whiteFrac', 'flatFrac', 'seamScore', 'ms',
      'tierChanges', 'durationMs', 'code',
      'cv', 'zeroFrac', 'maxStepPx', 'meanStepPx', 'streak',
      'borderFgFrac', 'maxSpanFrac', 'tabReturnMs', 'workMs', 'clockMs', 'handedMs',
      'snapCount', 'prevDirDeg', 'nextDirDeg', 'deltaDeg', 'windowMs',
      'handleErrorPx', 'handleSegments',
      'bandsChecked', 'bandsJagged', 'bandErrorPx', 'aliasTeeth', 'aliasPeriodPx', 'aliasContrast',
    ];
    for (const nf of numFields) {
      if (an[nf] !== null && an[nf] !== undefined && an[nf] !== '' && typeof an[nf] !== 'boolean' && Number.isFinite(Number(an[nf]))) {
        clean[nf] = round3(clampNum(an[nf], -1000000, 10000000, 0));
      }
    }
    for (const sf of ['source', 'reportedGrade', 'kinMode', 'reason']) {
      if (an[sf]) {
        const sv = sanitizeStr(an[sf], 48);
        if (sv) clean[sf] = sv;
      }
    }
    if (kind === 'pan-drift') {
      if (clean.source !== 'wheel' && clean.source !== 'drag') delete clean.source;
      if (Number.isFinite(an.driftPx) && an.driftPx >= 0) clean.driftPx = round3(clampNum(an.driftPx, 0, 1000000));
      for (const key of ['dxPx', 'dyPx']) {
        if (Number.isFinite(an[key])) clean[key] = round3(clampNum(an[key], -1000000, 1000000));
      }
      if (Number.isInteger(an.samples) && an.samples >= 0) clean.samples = clampInt(an.samples, 0, 10000000);
    }
    out.push(clean);
  }
  return out;
}

export const VALID_SWIPE_DIRS = new Set(['vert', 'horiz', 'diag']);
const VALID_SWIPE_OPS = new Set(['drag', 'paint', 'surface-drag', 'surface-turn', 'wheel', 'zoom', 'zoom-pinch', 'pinch']);
const LEGACY_DRAG_OPS = new Set(['drag', 'paint', 'surface-drag']);

function swipeDirFromDelta(dx, dy) {
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (ady >= 2 * adx) return 'vert';
  if (adx >= 2 * ady) return 'horiz';
  return 'diag';
}

function swipeAngleDeg(dx, dy) {
  const raw = Math.atan2(dy, dx) * (180 / Math.PI);
  return Math.round(((raw % 360) + 360) % 360);
}

export function sanitizeSwipes(rawSwipes, rawTrace = [], epCtx = {}) {
  const out = [];
  const epTs = Number(epCtx.ts) || 0;
  const epStartTs = Number(epCtx.episode_start_ts) || 0;
  const computeSwipeTs = (tRel) => {
    if (epStartTs > 0 && epTs > 0) return Math.min(epTs, epStartTs + tRel);
    return epTs;
  };
  const baseFields = {
    ts: epTs,
    device_id: epCtx.device_id || '',
    sig: epCtx.sig || '',
    kind: epCtx.kind || '',
    print: epCtx.print || '',
    chart: epCtx.chart || '',
    mode: epCtx.mode || '',
  };

  if (Array.isArray(rawSwipes) && rawSwipes.length > 0) {
    for (let i = 0; i < rawSwipes.length && out.length < 24; i++) {
      const s = rawSwipes[i];
      if (!isPlainObject(s) || (s.op || s.action) === 'pointer-motion') continue;
      const op = VALID_SWIPE_OPS.has(String(s.op || 'drag')) ? String(s.op || 'drag') : 'drag';
      const target = sanitizeStr(s.target || (op === 'surface-drag' ? 'surface' : 'pattern'), 16) || 'pattern';
      const x0 = round3(clampNum(s.x0 ?? 0, 0, 1, 0));
      const y0 = round3(clampNum(s.y0 ?? 0, 0, 1, 0));
      const x1 = round3(clampNum(s.x1 ?? x0, 0, 1, x0));
      const y1 = round3(clampNum(s.y1 ?? y0, 0, 1, y0));
      const dx = x1 - x0;
      const dy = y1 - y0;
      const straightDist = Math.hypot(dx, dy);
      const dist = round3(clampNum(s.dist ?? straightDist, 0, 10, straightDist));
      const pathLen = round3(clampNum(s.pathLen ?? s.path_len ?? dist, dist, 100, dist));
      const straightness = round3(clampNum(
        s.straightness ?? (pathLen > 1e-4 ? Math.min(1, dist / pathLen) : 1),
        0,
        1,
        1
      ));
      const dtMs = clampInt(s.dt ?? s.dtMs ?? s.dt_ms ?? 0, 0, 86400000, 0);
      const coastMs = clampInt(s.coastMs ?? s.coast_ms ?? 0, 0, 86400000, 0);
      const tRelMs = clampInt(s.t ?? s.tRelMs ?? s.t_rel_ms ?? 0, 0, 86400000, 0);
      const dirRaw = sanitizeStr(s.dir || '', 8).toLowerCase();
      const dir = VALID_SWIPE_DIRS.has(dirRaw) ? dirRaw : swipeDirFromDelta(dx, dy);
      const angleDeg = Math.round(clampNum(s.angleDeg ?? s.angle_deg ?? swipeAngleDeg(dx, dy), 0, 360, 0));
      const vMeanFallback = dtMs > 0 ? dist / (dtMs / 1000) : 0;
      const ffRaw = s.firstFrameMs ?? s.first_frame_ms ?? s.inputToDrawMs ?? s.firstDrawMs;
      const firstFrameMs = ffRaw !== null && ffRaw !== undefined && ffRaw !== '' && typeof ffRaw !== 'boolean' && Number.isFinite(Number(ffRaw)) && Number(ffRaw) >= 0
        ? round1(clampNum(ffRaw, 0, 10000, 0))
        : null;

      out.push({
        ...baseFields,
        ts: computeSwipeTs(tRelMs),
        op,
        target,
        t_rel_ms: tRelMs,
        dt_ms: dtMs,
        coast_ms: coastMs,
        x0,
        y0,
        x1,
        y1,
        dist,
        path_len: pathLen,
        straightness,
        angle_deg: angleDeg,
        dir,
        flick: s.flick ? 1 : 0,
        ptr: sanitizeStr(s.ptr || 'touch', 16) || 'touch',
        fingers: clampInt(s.fingers ?? 1, 1, 10, 1),
        v_mean: round3(clampNum(s.vMean ?? s.v_mean ?? vMeanFallback, 0, 1000, vMeanFallback)),
        v_release: round3(clampNum(s.vRelease ?? s.v_release ?? 0, 0, 1000, 0)),
        v_peak_px: round1(clampNum(s.vPeakPx ?? s.v_peak_px ?? 0, 0, 200000, 0)),
        step_max_px: round1(clampNum(s.stepMaxPx ?? s.step_max_px ?? 0, 0, 20000, 0)),
        frames: clampInt(s.frames ?? 0, 0, 1000000, 0),
        skips: clampInt(s.skips ?? 0, 0, 1000000, 0),
        pops: clampInt(s.pops ?? 0, 0, 100000, 0),
        tier_changes: clampInt(s.tierChanges ?? s.tier_changes ?? 0, 0, 10000, 0),
        ghost_max: round3(clampNum(s.ghostMax ?? s.ghost_max ?? 0, 0, 10, 0)),
        first_frame_ms: firstFrameMs,
        handed_max_ms: round2(clampNum(s.handedMaxMs ?? s.handed_max_ms ?? 0, 0, 100000, 0)),
        surrogate: s.surrogate ? 1 : 0,
        backfilled: 0,
      });
    }
    return out;
  }

  // Fallback extraction from trace steps for payloads without raw.swipes.
  if (!Array.isArray(rawTrace) || rawTrace.length === 0) return out;
  const drags = [];
  for (let i = 0; i < rawTrace.length && drags.length < 24; i++) {
    const st = rawTrace[i];
    if (!isPlainObject(st) || !LEGACY_DRAG_OPS.has(String(st.op || ''))) continue;
    // A finger in a two-contact gesture is not an independent swipe.
    if (validTouchPair(st.touchPair)) continue;
    const x0 = round3(clampNum(st.x0 ?? 0, 0, 1, 0));
    const y0 = round3(clampNum(st.y0 ?? 0, 0, 1, 0));
    const x1 = round3(clampNum(st.x1 ?? x0, 0, 1, x0));
    const y1 = round3(clampNum(st.y1 ?? y0, 0, 1, y0));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = round3(Math.hypot(dx, dy));
    if (!st.flick && dist < 0.012) continue;
    drags.push({ st, x0, y0, x1, y1, dx, dy, dist });
  }
  const singleDrag = drags.length === 1;
  for (const d of drags) {
    const dtMs = clampInt(d.st.dt ?? 0, 0, 86400000, 0);
    const tRelMs = clampInt(d.st.t ?? 0, 0, 86400000, 0);
    const vMean = dtMs > 0 ? round3(d.dist / (dtMs / 1000)) : 0;
    out.push({
      ...baseFields,
      ts: computeSwipeTs(tRelMs),
      op: d.st.op,
      target: d.st.op === 'surface-drag' ? 'surface' : 'pattern',
      t_rel_ms: tRelMs,
      dt_ms: dtMs,
      coast_ms: 0,
      x0: d.x0,
      y0: d.y0,
      x1: d.x1,
      y1: d.y1,
      dist: d.dist,
      path_len: d.dist,
      straightness: 1,
      angle_deg: swipeAngleDeg(d.dx, d.dy),
      dir: swipeDirFromDelta(d.dx, d.dy),
      flick: d.st.flick ? 1 : 0,
      ptr: sanitizeStr(d.st.ptr || 'touch', 16) || 'touch',
      fingers: 1,
      v_mean: vMean,
      v_release: 0,
      v_peak_px: 0,
      step_max_px: 0,
      frames: singleDrag ? clampInt(epCtx.frames ?? 0, 0, 1000000, 0) : 0,
      skips: singleDrag ? clampInt(epCtx.skips ?? 0, 0, 1000000, 0) : 0,
      pops: singleDrag ? clampInt(epCtx.pops ?? 0, 0, 100000, 0) : 0,
      tier_changes: singleDrag ? clampInt(epCtx.tier_changes ?? 0, 0, 10000, 0) : 0,
      ghost_max: singleDrag ? round3(clampNum(epCtx.ghost_max ?? 0, 0, 10, 0)) : 0,
      first_frame_ms: null,
      handed_max_ms: singleDrag ? round2(clampNum(epCtx.handover_max_ms ?? 0, 0, 100000, 0)) : 0,
      surrogate: 0,
      backfilled: 1,
    });
  }
  return out;
}

function normalizeSingleEpisode(raw, ctx = {}) {
  if (!isPlainObject(raw)) {
    return { error: 'episode must be a JSON object' };
  }
  if (raw.skips === undefined) {
    return { error: 'missing skips' };
  }
  const skips = parseNonNegNumber(raw.skips);
  if (skips === null) {
    return { error: 'skips must be a non-negative number' };
  }
  let frames = 0;
  if (raw.frames !== undefined) {
    const parsedFrames = parseNonNegNumber(raw.frames);
    if (parsedFrames === null) {
      return { error: 'frames must be a non-negative number' };
    }
    frames = Math.round(parsedFrames);
  }

  const receivedAt = Number.isFinite(ctx.now) ? Math.round(ctx.now) : Date.now();
  const ts = clampInt(raw.ts, 1, 9999999999999, receivedAt);
  const durationMs = clampInt(raw.durationMs ?? raw.duration_ms ?? 0, 0, 86400000, 0);
  const episodeStartTs = clampInt(
    raw.episodeStartTs ?? raw.episode_start_ts ?? (ts > durationMs ? ts - durationMs : ts),
    0,
    9999999999999,
    ts > durationMs ? ts - durationMs : ts
  );

  const fidRaw = isPlainObject(raw.fidelity) ? raw.fidelity : {};
  const popEvents = sanitizePopEvents(raw.popEvents ?? raw.pop_events);
  const pops = Math.max(popEvents.length, clampInt(raw.pops ?? 0, 0, 1000000, 0));
  const totalPops = clampInt(raw.totalPops ?? raw.total_pops ?? pops, pops, 100000000, pops);
  const popReadbacks = clampInt(raw.popReadbacks ?? raw.pop_readbacks ?? fidRaw.readbacks ?? 0, 0, 100000000, 0);
  const nearMissPops = sanitizePopEvents(raw.nearMissPops ?? raw.near_miss_pops ?? fidRaw.nearMissPops, true);
  const tierEvents = sanitizeTierEvents(raw.tierEvents ?? raw.tier_events);
  const tierVal = clampInt(raw.tier ?? 0, -10, 100, 0);
  let tierMin = clampInt(raw.tierMin ?? raw.tier_min ?? tierVal, -10, 100, tierVal);
  let tierMax = clampInt(raw.tierMax ?? raw.tier_max ?? tierVal, -10, 100, tierVal);
  for (const te of tierEvents) {
    if (te.fromTier !== null) {
      if (te.fromTier < tierMin) tierMin = te.fromTier;
      if (te.fromTier > tierMax) tierMax = te.fromTier;
    }
    if (te.toTier !== null) {
      if (te.toTier < tierMin) tierMin = te.toTier;
      if (te.toTier > tierMax) tierMax = te.toTier;
    }
  }
  const tierChanges = clampInt(raw.tierChanges ?? raw.tier_changes ?? tierEvents.length, 0, 10000, tierEvents.length);
  const maxPopScoreRaw = Math.max(
    Number(raw.maxPopScore ?? raw.max_pop_score ?? fidRaw.maxScore ?? 0) || 0,
    ...popEvents.map((p) => p.score || 0),
    ...nearMissPops.map((n) => n.score || 0)
  );
  const maxPopScore = round3(clampNum(maxPopScoreRaw, 0, 100000));
  const fidGrade = sanitizeGrade(raw.fidGrade ?? raw.fid_grade ?? fidRaw.grade, '');
  const fidWorstGrade = sanitizeGrade(raw.fidWorstGrade ?? raw.fid_worst_grade ?? fidRaw.worstGrade ?? fidGrade, fidGrade);
  const rawPpt = raw.fidPpt ?? raw.fid_ppt ?? fidRaw.ppt;
  const fidPpt = rawPpt !== null && rawPpt !== undefined && Number.isFinite(Number(rawPpt)) && Number(rawPpt) > 0
    ? round2(clampNum(rawPpt, 0, 1000, 0))
    : null;
  const rawWorstPpt = raw.fidWorstPpt ?? raw.fid_worst_ppt ?? fidRaw.worstPpt ?? fidPpt;
  const fidWorstPpt = rawWorstPpt !== null && rawWorstPpt !== undefined && Number.isFinite(Number(rawWorstPpt)) && Number(rawWorstPpt) > 0
    ? round2(clampNum(rawWorstPpt, 0, 1000, 0))
    : fidPpt;
  const dyeRes = clampInt(raw.dyeRes ?? raw.dye_res ?? fidRaw.dyeRes ?? 0, 0, 32768, 0);
  const simRes = clampInt(raw.simRes ?? raw.sim_res ?? fidRaw.simRes ?? 0, 0, 32768, 0);
  const drsScale = round2(clampNum(raw.drsScale ?? raw.drs_scale ?? fidRaw.drsScale ?? 1, 0.05, 4, 1));
  const childActive = (raw.childActive ?? raw.child_active ?? fidRaw.childActive) ? 1 : 0;
  const gpuReady = (raw.gpuReady ?? raw.gpu_ready ?? fidRaw.gpuReady) ? 1 : 0;
  const fidSource = sanitizeStr(raw.fidSource ?? raw.fid_source ?? fidRaw.source ?? '', 32);
  const canvasPx = sanitizeStr(raw.canvasPx ?? raw.canvas_px ?? fidRaw.canvasPx ?? '', 32);
  const displayFilter = sanitizeStr(raw.displayFilter ?? raw.display_filter ?? fidRaw.displayFilter ?? '', 16);
  const bloomLevels = clampInt(raw.bloomLevels ?? raw.bloom_levels ?? fidRaw.bloomLevels ?? 0, 0, 16, 0);
  const rawSimPpt = raw.simPpt ?? raw.sim_ppt ?? fidRaw.simPpt;
  const simPpt = rawSimPpt !== null && rawSimPpt !== undefined && Number.isFinite(Number(rawSimPpt)) && Number(rawSimPpt) > 0
    ? round2(clampNum(rawSimPpt, 0, 1000, 0))
    : null;
  const fidGhostRaw = isPlainObject(fidRaw.ghost) ? fidRaw.ghost : {};
  // Only the window counters describe this episode. Legacy ghost.ghostFrames
  // is cumulative, and a missing value must remain distinct from zero.
  const ghostWindow = {};
  for (const field of ['ghostFrames', 'ghostSamples']) {
    const value = raw[field] ?? fidRaw[field];
    if (Number.isSafeInteger(value) && value >= 0) ghostWindow[field] = Math.min(value, 10000000);
  }
  if ((raw.ghostLostDetail ?? fidRaw.ghostLostDetail) === true) ghostWindow.ghostLostDetail = true;
  const generatorMarks = sanitizeGeneratorMarks(raw.generatorMarks ?? fidRaw.generatorMarks, ghostWindow);
  if (generatorMarks) ghostWindow.generatorMarks = generatorMarks;
  const counts = raw.ghostMovingFrames !== undefined || raw.ghostShutterFrames !== undefined ? raw : fidRaw;
  const shutter = sanitizeGhostShutter(counts.ghostMovingFrames, counts.ghostShutterFrames, ghostWindow.ghostSamples);
  if (shutter) Object.assign(ghostWindow, shutter);
  const fidSpatialRaw = isPlainObject(fidRaw.spatial) ? fidRaw.spatial : {};
  const image = reportedImage(raw, fidRaw, fidSpatialRaw);
  const ghostMax = round3(clampNum(
    raw.ghostMax ?? raw.ghost_max ?? fidRaw.ghostMax ?? fidGhostRaw.maxScore ?? 0,
    0, 10, 0
  ));
  const ghostGrade = sanitizeGhostGrade(
    raw.ghostGrade ?? raw.ghost_grade ?? fidRaw.ghostGrade ?? fidGhostRaw.grade,
    ghostMax
  );
  const ghostStepPx = round2(clampNum(
    raw.ghostStepPx ?? raw.ghost_step_px ?? fidRaw.ghostStepPx ?? fidGhostRaw.stepPx ?? 0,
    0, 5000, 0
  ));
  const ghostCopies = round2(clampNum(
    raw.ghostCopies ?? raw.ghost_copies ?? fidRaw.ghostCopies ?? fidGhostRaw.copies ?? 1,
    0, 100, 1
  ));
  const mprtBlurPx = round2(clampNum(
    raw.mprtBlurPx ?? raw.mprt_blur_px ?? fidRaw.mprtBlurPx ?? fidGhostRaw.mprtBlurPx ?? 0,
    0, 5000, 0
  ));
  const scrollVelPx = round1(clampNum(
    raw.scrollVelPx ?? raw.scroll_vel_px ?? fidRaw.scrollVelPx ?? fidGhostRaw.scrollVelPx ?? 0,
    0, 1000000, 0
  ));
  const shutterCoveredPct = shutter ? shutter.shutterCoveredPct : round1(clampNum(
    raw.shutterCoveredPct ?? raw.shutter_covered_pct ?? fidRaw.shutterCoveredPct ?? fidGhostRaw.shutterCoveredPct ?? 100,
    0, 100, 100
  ));
  const imgSharpness = round3(clampNum(
    raw.imgSharpness ?? raw.img_sharpness ?? fidRaw.imgSharpness ?? fidSpatialRaw.imgSharpness ?? 0,
    0, 100, 0
  ));
  const centerSharpness = round3(clampNum(
    raw.centerSharpness ?? raw.center_sharpness ?? fidRaw.centerSharpness ?? fidSpatialRaw.centerSharpness ?? 0,
    0, 100, 0
  ));
  const edgeSharpness = round3(clampNum(
    raw.edgeSharpness ?? raw.edge_sharpness ?? fidRaw.edgeSharpness ?? fidSpatialRaw.edgeSharpness ?? 0,
    0, 100, 0
  ));
  const centerBlurRatio = round3(clampNum(
    raw.centerBlurRatio ?? raw.center_blur_ratio ?? fidRaw.centerBlurRatio ?? fidSpatialRaw.centerBlurRatio ?? 1,
    0, 100, 1
  ));
  const lumaMean = round3(clampNum(
    raw.lumaMean ?? raw.luma_mean ?? fidRaw.lumaMean ?? fidSpatialRaw.lumaMean ?? 0,
    0, 1, 0
  ));
  const lumaStd = round3(clampNum(
    raw.lumaStd ?? raw.luma_std ?? fidRaw.lumaStd ?? fidSpatialRaw.lumaStd ?? 0,
    0, 1, 0
  ));
  const flatFrac = round3(clampNum(
    raw.flatFrac ?? raw.flat_frac ?? fidRaw.flatFrac ?? fidSpatialRaw.flatFrac ?? 0,
    0, 1, 0
  ));
  const whiteFrac = round3(clampNum(
    raw.whiteFrac ?? raw.white_frac ?? fidRaw.whiteFrac ?? fidSpatialRaw.whiteFrac ?? 0,
    0, 1, 0
  ));
  const blackFrac = round3(clampNum(
    raw.blackFrac ?? raw.black_frac ?? fidRaw.blackFrac ?? fidSpatialRaw.blackFrac ?? 0,
    0, 1, 0
  ));
  const seamScore = round3(clampNum(
    raw.seamScore ?? raw.seam_score ?? fidRaw.seamScore ?? fidSpatialRaw.seamScore ?? 0,
    0, 10, 0
  ));
  const blankFrames = clampInt(
    raw.blankFrames ?? raw.blank_frames ?? raw.blankProbes ?? raw.blank_probes ?? fidRaw.blankFrames ?? fidRaw.blankProbes ?? 0,
    0, 1000000, 0
  );
  const viewSwitchMs = round1(clampNum(
    raw.viewSwitchMs ?? raw.view_switch_ms ?? fidRaw.viewSwitchMs ?? 0,
    0, 600000, 0
  ));
  // An older client sent blankProbes alone as an alias for blankFrames.
  const hasBlankCount = (raw.blankFrames ?? raw.blank_frames ?? fidRaw.blankFrames) != null;
  const blankProbes = hasBlankCount ? raw.blankProbes ?? fidRaw.blankProbes : null;
  const dropped = raw.droppedComparisons ?? fidRaw.droppedComparisons;
  const droppedComparisons = Number.isSafeInteger(dropped) && dropped > 0 ? Math.min(dropped, 10000000) : 0;
  const anomalies = sanitizeAnomalies(raw.anomalies ?? fidRaw.anomalies);
  const anomalyCount = Math.max(
    anomalies.length,
    clampInt(raw.anomalyCount ?? raw.anomaly_count ?? fidRaw.anomalyCount ?? anomalies.length, 0, 10000, anomalies.length)
  );
  const cleanFidelity = {
    ...dyeSampling(fidRaw, raw),
    grade: fidGrade || 'sharp',
    worstGrade: fidWorstGrade || fidGrade || 'sharp',
    ppt: fidPpt,
    worstPpt: fidWorstPpt,
    simPpt,
    simRes,
    dyeRes,
    drsScale,
    childActive: !!childActive,
    childSpan: round2(clampNum(fidRaw.childSpan ?? 0, 0, 100, 0)),
    childBlend: round2(clampNum(fidRaw.childBlend ?? 0, 0, 2, 0)),
    gpuReady: !!gpuReady,
    source: fidSource,
    canvasPx,
    displayFilter,
    bloomLevels,
    readbacks: popReadbacks,
    maxScore: maxPopScore,
    maxDL: round2(clampNum(raw.maxPopDL ?? fidRaw.maxDL ?? 0, 0, 10, 0)),
    maxDHF: round2(clampNum(raw.maxPopDHF ?? fidRaw.maxDHF ?? 0, 0, 10, 0)),
    maxDFine: round2(clampNum(raw.maxPopDFine ?? fidRaw.maxDFine ?? 0, 0, 10, 0)),
    ...ghostWindow,
    ghostMax,
    ghostGrade,
    ghostStepPx,
    ghostCopies,
    mprtBlurPx,
    scrollVelPx,
    shutterCoveredPct,
    ...image,
    imgSharpness,
    centerSharpness,
    edgeSharpness,
    centerBlurRatio,
    lumaMean,
    lumaStd,
    flatFrac,
    whiteFrac,
    blackFrac,
    seamScore,
    blankFrames,
    ...(Number.isSafeInteger(blankProbes) && blankProbes >= 0 ? { blankProbes: Math.min(blankProbes, 10000000) } : {}),
    ...(droppedComparisons ? { droppedComparisons } : {}),
    viewSwitchMs,
    anomalyCount,
  };
  const diagRaw = isPlainObject(raw.diagnostics) ? raw.diagnostics : {};
  const sbRaw = isPlainObject(diagRaw.skipBreakdown)
    ? diagRaw.skipBreakdown
    : (isPlainObject(raw.skipBreakdown) ? raw.skipBreakdown : null);
  const gmRaw = isPlainObject(raw.gpuMetrics)
    ? raw.gpuMetrics
    : (isPlainObject(diagRaw.gpuMetrics) ? diagRaw.gpuMetrics : null);
  const gmSource = gmRaw && gmRaw.source ? sanitizeStr(gmRaw.source, 24) : '';
  const hasTimerSupported = !!(gmRaw && gmRaw.timerSupported !== undefined && gmRaw.timerSupported !== null);
  const gmTimerOff = hasTimerSupported && !gmRaw.timerSupported;
  const gpuOverWallResults = clampInt(gmRaw?.gpuOverWallResults, 0, 100000, NaN);
  const cleanGpuMetrics = gmRaw ? {
    ...(gmSource ? { source: gmSource } : {}),
    ...(hasTimerSupported ? { timerSupported: !!gmRaw.timerSupported } : {}),
    ...(gmRaw.gpuTimerSamples !== undefined && gmRaw.gpuTimerSamples !== null && typeof gmRaw.gpuTimerSamples !== 'boolean' && Number.isFinite(Number(gmRaw.gpuTimerSamples))
      ? { gpuTimerSamples: clampInt(gmRaw.gpuTimerSamples, 0, 1000000, 0) }
      : {}),
    gpuMsP50: gmTimerOff ? null : parseDurationMs(gmRaw.gpuMsP50 ?? gmRaw.gpuMs),
    gpuMsP95: gmTimerOff ? null : parseDurationMs(gmRaw.gpuMsP95 ?? gmRaw.gpuMs),
    gpuMsMax: gmTimerOff ? null : parseDurationMs(gmRaw.gpuMsMax ?? gmRaw.gpuMs),
    gpuQueueMsMax: round2(clampNum(gmRaw.gpuQueueMsMax ?? gmRaw.gpuQueueMs ?? 0, 0, 60000, 0)),
    gpuInFlightMax: clampInt(gmRaw.gpuInFlightMax ?? gmRaw.gpuInFlight ?? 0, 0, 128, 0),
    fboPassesMax: clampInt(gmRaw.fboPassesMax ?? gmRaw.fboPasses ?? 0, 0, 100000, 0),
    drawCallsMax: clampInt(gmRaw.drawCallsMax ?? gmRaw.drawCalls ?? 0, 0, 1000000, 0),
    simRes: clampInt(gmRaw.simRes ?? 0, 0, 32768, 0),
    dyeRes: clampInt(gmRaw.dyeRes ?? 0, 0, 32768, 0),
    childActive: !!gmRaw.childActive,
    childRes: clampInt(gmRaw.childRes ?? 0, 0, 32768, 0),
    cuspCount: clampInt(gmRaw.cuspCount ?? 0, 0, 1000, 0),
    bloomLevels: clampInt(gmRaw.bloomLevels ?? 0, 0, 32, 0),
    shutTaps: clampInt(gmRaw.shutTaps ?? 0, 0, 256, 0),
    compilesInEpisode: clampInt(gmRaw.compilesInEpisode ?? 0, 0, 100000, 0),
    fboAllocsInEpisode: clampInt(gmRaw.fboAllocsInEpisode ?? 0, 0, 100000, 0),
    renderW: clampInt(gmRaw.renderW ?? 0, 0, 32768, 0),
    renderH: clampInt(gmRaw.renderH ?? 0, 0, 32768, 0),
    ...(gmRaw.lateSamples !== undefined && Number.isFinite(Number(gmRaw.lateSamples)) ? { lateSamples: clampInt(gmRaw.lateSamples, 0, 100000, 0) } : {}),
    ...(gmRaw.gpuLateResults !== undefined && Number.isFinite(Number(gmRaw.gpuLateResults)) ? { gpuLateResults: clampInt(gmRaw.gpuLateResults, 0, 100000, 0) } : {}),
    ...(Number.isFinite(gpuOverWallResults) ? { gpuOverWallResults } : {}),
    ...(gmRaw.missingSamples !== undefined && Number.isFinite(Number(gmRaw.missingSamples)) ? { missingSamples: clampInt(gmRaw.missingSamples, 0, 100000, 0) } : {}),
    ...(gmRaw.missingResultCount !== undefined && Number.isFinite(Number(gmRaw.missingResultCount)) ? { missingResultCount: clampInt(gmRaw.missingResultCount, 0, 100000, 0) } : {}),
    ...(gmRaw.disjointCount !== undefined && Number.isFinite(Number(gmRaw.disjointCount)) ? { disjointCount: clampInt(gmRaw.disjointCount, 0, 100000, 0) } : {}),
    ...(gmRaw.timedOutResultCount !== undefined && Number.isFinite(Number(gmRaw.timedOutResultCount)) ? { timedOutResultCount: clampInt(gmRaw.timedOutResultCount, 0, 100000, 0) } : {}),
    ...(gmRaw.lifetimePeakMs !== undefined && gmRaw.lifetimePeakMs !== null && Number.isFinite(Number(gmRaw.lifetimePeakMs)) ? { lifetimePeakMs: round2(clampNum(gmRaw.lifetimePeakMs, 0, 60000, 0)) } : {}),
    ...(gmRaw.lifetimeGpuQueueMsMax !== undefined && gmRaw.lifetimeGpuQueueMsMax !== null && Number.isFinite(Number(gmRaw.lifetimeGpuQueueMsMax)) ? { lifetimeGpuQueueMsMax: round2(clampNum(gmRaw.lifetimeGpuQueueMsMax, 0, 60000, 0)) } : {}),
    ...(gmRaw.lifetimeGpuMsMax !== undefined && gmRaw.lifetimeGpuMsMax !== null && Number.isFinite(Number(gmRaw.lifetimeGpuMsMax))
      ? { lifetimeGpuMsMax: gmTimerOff ? null : round2(clampNum(gmRaw.lifetimeGpuMsMax, 0, 60000, 0)) }
      : {}),
  } : null;
  const sanitizeUiState = (u) => {
    if (!isPlainObject(u)) return null;
    const out = {};
    if (u.mainTab) out.mainTab = sanitizeStr(u.mainTab, 16);
    if (u.theme) out.theme = sanitizeStr(u.theme, 12);
    if (u.framed) out.framed = true;
    if (u.marksOn !== undefined) out.marksOn = !!u.marksOn;
    if (u.full) out.full = true;
    if (u.visc !== undefined && u.visc !== null && u.visc !== '' && Number.isFinite(Number(u.visc))) {
      out.visc = round3(clampNum(u.visc, 0, 10, 0));
    }
    if (u.fluidMode) out.fluidMode = sanitizeStr(u.fluidMode, 16);
    if (u.toplineOn !== undefined) out.toplineOn = !!u.toplineOn;
    Object.assign(out, readTopline(u));
    if (u.quality) out.quality = sanitizeStr(u.quality, 24);
    if (u.cssPx) out.cssPx = sanitizeStr(u.cssPx, 24);
    if (u.catalogOpen) {
      out.catalogOpen = true;
      if (u.catalogCat) out.catalogCat = sanitizeStr(u.catalogCat, 32);
    }
    if (u.printMenuOpen) out.printMenuOpen = true;
    if (u.printTuning) out.printTuning = true;
    if (u.viewsNoteOpen) out.viewsNoteOpen = true;
    if (u.infoOpen) out.infoOpen = true;
    if (u.zipOpen) out.zipOpen = true;
    if (u.unfoldOpen) out.unfoldOpen = true;
    if (u.focused !== undefined) out.focused = !!u.focused;
    if (u.hidden) out.hidden = true;
    if (u.idleSleep) out.idleSleep = true;
    return Object.keys(out).length ? out : null;
  };
  const sanitizePrevView = (pv) => {
    if (!isPlainObject(pv)) return null;
    const out = {};
    if (pv.sig) out.sig = sanitizeStr(pv.sig, 64);
    if (pv.print) out.print = sanitizeStr(pv.print, 64);
    if (pv.chart) out.chart = sanitizeStr(pv.chart, 64);
    if (pv.mode) out.mode = sanitizeStr(pv.mode, 32);
    if (sanitizeSurfaceView(pv.surfaceView)) out.surfaceView = pv.surfaceView;
    if (pv.visiblePanes !== undefined) out.visiblePanes = sanitizeVisiblePanes(pv.visiblePanes);
    if (pv.mainTab) out.mainTab = sanitizeStr(pv.mainTab, 16);
    if (pv.zoom !== undefined && Number.isFinite(Number(pv.zoom))) out.zoom = round2(clampNum(pv.zoom, 0.001, 10000, 1));
    if (pv.reason) out.reason = sanitizeStr(pv.reason, 24);
    return Object.keys(out).length ? out : null;
  };
  const sanitizeZoomRange = (zr) => {
    if (!isPlainObject(zr)) return null;
    const start = Number(zr.start), min = Number(zr.min), max = Number(zr.max), end = Number(zr.end);
    if (!Number.isFinite(start) || !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(end)) return null;
    return {
      start: round2(clampNum(start, 0.001, 10000, 1)),
      min: round2(clampNum(min, 0.001, 10000, 1)),
      max: round2(clampNum(max, 0.001, 10000, 1)),
      end: round2(clampNum(end, 0.001, 10000, 1)),
    };
  };
  const sanitizePlaySummary = (pl) => {
    if (!isPlainObject(pl)) return null;
    const out = {};
    if (pl.kind) out.kind = sanitizeStr(pl.kind, 24);
    if (pl.v !== undefined && Number.isFinite(Number(pl.v))) out.v = round3(clampNum(pl.v, -100, 100, 0));
    if (pl.spin !== undefined && Number.isFinite(Number(pl.spin)) && Math.abs(Number(pl.spin)) > 1e-4) out.spin = round3(clampNum(pl.spin, -100, 100, 0));
    if (pl.pan !== undefined && Number.isFinite(Number(pl.pan)) && Math.abs(Number(pl.pan)) > 1e-4) out.pan = round3(clampNum(pl.pan, -100, 100, 0));
    if (pl.kept !== undefined && Number.isFinite(Number(pl.kept))) out.kept = clampInt(pl.kept, 0, 100000, 0);
    if (pl.anew !== undefined && Number.isFinite(Number(pl.anew))) out.anew = clampInt(pl.anew, 0, 100000, 0);
    if (pl.slipped !== undefined && Number.isFinite(Number(pl.slipped)) && Number(pl.slipped) > 0) out.slipped = clampInt(pl.slipped, 0, 100000, 0);
    if (pl.avoiding) out.avoiding = true;
    if (pl.blocked) out.blocked = true;
    if (pl.laps !== undefined && Number.isFinite(Number(pl.laps)) && Number(pl.laps) > 0) out.laps = clampInt(pl.laps, 0, 100000, 0);
    if (pl.ledTurn !== undefined && Number.isFinite(Number(pl.ledTurn))) out.ledTurn = round2(clampNum(pl.ledTurn, -360, 360, 0));
    if (pl.dirDeg !== undefined && pl.dirDeg !== null && pl.dirDeg !== '' && typeof pl.dirDeg !== 'boolean' && Number.isFinite(Number(pl.dirDeg))) {
      out.dirDeg = round1(clampNum(pl.dirDeg, -360, 360, 0));
    }
    return Object.keys(out).length ? out : null;
  };
  const sanitizeSurfaceDiag = (sf) => {
    if (!isPlainObject(sf)) return null;
    const out = {};
    if (sf.nonFiniteVerts !== undefined && sf.nonFiniteVerts !== null && sf.nonFiniteVerts !== '' && typeof sf.nonFiniteVerts !== 'boolean' && Number.isFinite(Number(sf.nonFiniteVerts))) {
      out.nonFiniteVerts = clampInt(sf.nonFiniteVerts, 0, 10000000, 0);
    }
    if (sf.zeroAreaTris !== undefined && sf.zeroAreaTris !== null && sf.zeroAreaTris !== '' && typeof sf.zeroAreaTris !== 'boolean' && Number.isFinite(Number(sf.zeroAreaTris))) {
      out.zeroAreaTris = clampInt(sf.zeroAreaTris, 0, 10000000, 0);
    }
    if (sf.maxCuffGap !== undefined && sf.maxCuffGap !== null && sf.maxCuffGap !== '' && typeof sf.maxCuffGap !== 'boolean' && Number.isFinite(Number(sf.maxCuffGap))) {
      out.maxCuffGap = round3(clampNum(sf.maxCuffGap, 0, 100000, 0));
    }
    if (Number.isFinite(sf.handleErrorPx)) out.handleErrorPx = round3(clampNum(sf.handleErrorPx, 0, 100000, 0));
    if (Number.isFinite(sf.handleSegments)) out.handleSegments = clampInt(sf.handleSegments, 0, 100000, 0);
    if (sf.glErr !== undefined && sf.glErr !== null && sf.glErr !== '') {
      if (typeof sf.glErr === 'number' && Number.isFinite(sf.glErr)) {
        out.glErr = clampInt(sf.glErr, 0, 1000000, 0);
      } else {
        const sv = sanitizeStr(sf.glErr, 48);
        if (sv) out.glErr = sv;
      }
    }
    return Object.keys(out).length ? out : null;
  };
  const sanitizeLastPaint = (lp) => {
    if (!isPlainObject(lp)) return null;
    const out = {};
    if (lp.strokes !== undefined && Number.isFinite(Number(lp.strokes))) out.strokes = clampInt(lp.strokes, 0, 100000, 0);
    if (lp.radius !== undefined && Number.isFinite(Number(lp.radius)) && Number(lp.radius) > 0) out.radius = round2(clampNum(lp.radius, 0, 1000, 0));
    if (lp.lastRadius !== undefined && Number.isFinite(Number(lp.lastRadius)) && Number(lp.lastRadius) > 0) out.lastRadius = round2(clampNum(lp.lastRadius, 0, 1000, 0));
    if (lp.force !== undefined && Number.isFinite(Number(lp.force)) && Number(lp.force) > 0) out.force = round2(clampNum(lp.force, 0, 100, 0));
    if (lp.speed !== undefined && Number.isFinite(Number(lp.speed)) && Number(lp.speed) > 0) out.speed = round1(clampNum(lp.speed, 0, 100000, 0));
    if (lp.seen) out.seen = sanitizeStr(lp.seen, 24);
    if (lp.ink) out.ink = sanitizeStr(lp.ink, 24);
    return Object.keys(out).length ? out : null;
  };
  const cleanUiState = sanitizeUiState(diagRaw.ui);
  const cleanPrevView = sanitizePrevView(diagRaw.prevView);
  const cleanZoomRange = sanitizeZoomRange(diagRaw.zoomRange);
  const cleanPlaySummary = sanitizePlaySummary(diagRaw.play);
  const cleanLastPaint = sanitizeLastPaint(diagRaw.lastPaint);
  const cleanSurface = sanitizeSurfaceDiag(diagRaw.surface);
  const cleanJsErrorMsgs = sanitizeStringArray(diagRaw.jsErrorMsgs, 5, 140);
  const hasFirstIntKey = ('firstInteractionMs' in diagRaw) || ('firstInteractionMs' in raw);
  const rawFirstInt = ('firstInteractionMs' in diagRaw) ? diagRaw.firstInteractionMs : raw.firstInteractionMs;
  const firstInteractionMs = parseNullableMs(rawFirstInt, 86400000);
  const rawTabRet = diagRaw.tabReturnMs ?? raw.tabReturnMs;
  const tabReturnMs = parseNullableMs(rawTabRet, 86400000);
  // (how long a press of a tab, of a key of the bar or of a surface held the page, since January 2027: the longest click's own time, and the longest time from a press to the first picture that shows what it asked for)
  const pressMs = parseNullableMs(diagRaw.pressMs, 60000), pressToPictureMs = parseNullableMs(diagRaw.pressToPictureMs, 60000);

  // Versioned telemetry fields (E1/E2/E3 tolerant migration support; stored inside diagnostics_json
  // because Cloudflare D1 caps `episodes` at 100 columns).
  const metricVersion = parseMetricVersion(
    raw.metricVersion ?? raw.telemetryVersion ?? raw.metric_version ?? raw.telemetry_version ??
    diagRaw.metricVersion ?? diagRaw.telemetryVersion ?? fidRaw.metricVersion
  );
  const blankModeRaw = sanitizeStr(
    raw.blankFramesMode ?? raw.blank_frames_mode ?? diagRaw.blankFramesMode ?? fidRaw.blankFramesMode ?? '',
    24
  ).toLowerCase();
  const blankFramesMode = (blankModeRaw === 'delta' || blankModeRaw === 'window-delta' || blankModeRaw === 'cumulative' || blankModeRaw === 'legacy-cumulative')
    ? blankModeRaw
    : '';
  const rawCauseCounts = isPlainObject(raw.causeCounts)
    ? raw.causeCounts
    : (isPlainObject(raw.cause_counts) ? raw.cause_counts : (isPlainObject(diagRaw.causeCounts) ? diagRaw.causeCounts : null));
  const cleanCauseCounts = rawCauseCounts ? sanitizeCauses(rawCauseCounts, Math.round(skips)) : null;
  const cleanCauses = sanitizeCauses(raw.causes ?? rawCauseCounts, Math.round(skips));
  const cleanSkipBreakdown = episodeBreakdown(sbRaw, Math.round(skips), cleanCauses.screen);
  const rawLostRefreshes = raw.lostRefreshes ?? raw.lost_refreshes ?? diagRaw.lostRefreshes;
  const lostRefreshes = rawLostRefreshes !== undefined && rawLostRefreshes !== null && rawLostRefreshes !== '' && typeof rawLostRefreshes !== 'boolean' && Number.isFinite(Number(rawLostRefreshes)) && Number(rawLostRefreshes) >= 0
    ? clampInt(rawLostRefreshes, 0, 10000000, 0)
    : null;
  const sealId = sanitizeStr(raw.sealId ?? raw.episodeId ?? raw.clientEpisodeId ?? raw.episodeKey ?? diagRaw.sealId ?? diagRaw.episodeId ?? '', 96);
  const rawEpSeq = raw.episodeSeq ?? diagRaw.episodeSeq;
  const episodeSeq = rawEpSeq !== undefined && rawEpSeq !== null && rawEpSeq !== '' && typeof rawEpSeq !== 'boolean' && Number.isFinite(Number(rawEpSeq)) && Number(rawEpSeq) >= 0
    ? clampInt(rawEpSeq, 0, 100000000, 0)
    : null;
  const rawResetGen = raw.resetGeneration ?? diagRaw.resetGeneration;
  const resetGeneration = rawResetGen !== undefined && rawResetGen !== null && rawResetGen !== '' && typeof rawResetGen !== 'boolean' && Number.isFinite(Number(rawResetGen)) && Number(rawResetGen) >= 0
    ? clampInt(rawResetGen, 0, 100000000, 0)
    : null;
  const sanitizeCursorRange = (cr) => {
    if (!isPlainObject(cr)) return null;
    const out = {};
    for (const k of Object.keys(cr).slice(0, 12)) {
      const ck = sanitizeStr(k, 32);
      if (!ck) continue;
      const v = cr[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[ck] = Math.round(v);
      else if (isPlainObject(v)) {
        const sub = {};
        if (v.from !== undefined && Number.isFinite(Number(v.from))) sub.from = Math.round(Number(v.from));
        if (v.to !== undefined && Number.isFinite(Number(v.to))) sub.to = Math.round(Number(v.to));
        if (v.gen !== undefined && Number.isFinite(Number(v.gen))) sub.gen = Math.round(Number(v.gen));
        if (Object.keys(sub).length) out[ck] = sub;
      }
    }
    return Object.keys(out).length ? out : null;
  };
  const cleanCursorRange = sanitizeCursorRange(raw.cursorRange ?? diagRaw.cursorRange);
  const fdSrc = isPlainObject(diagRaw.firstDraw) ? diagRaw.firstDraw : (isPlainObject(raw.firstDraw) ? raw.firstDraw : (isPlainObject(diagRaw.latency) ? diagRaw.latency : (isPlainObject(raw.latency) ? raw.latency : {})));
  // A later swipe can take longer than the first interaction, or supply
  // a timestamp the first interaction never received. Keep both clocks.
  const cleanFirstDraw = {}, episodeLatency = {};
  const addNullableLatency = (out, destKey, ...sources) => {
    for (const [obj, key] of sources) {
      if (obj && isPlainObject(obj) && (key in obj)) {
        out[destKey] = parseNullableMs(obj[key], 86400000);
        return;
      }
    }
  };
  addNullableLatency(cleanFirstDraw, 'inputToDrawMs', [fdSrc, 'inputToDrawMs'], [fdSrc, 'firstDrawMs'], [diagRaw, 'inputToDrawMs'], [diagRaw, 'firstDrawMs'], [raw, 'inputToDrawMs'], [raw, 'firstDrawMs']);
  addNullableLatency(cleanFirstDraw, 'inputToHandoffMs', [fdSrc, 'inputToHandoffMs'], [fdSrc, 'inputToHandoverMs'],
    [diagRaw, 'firstInteractionToHandoffMs'], [raw, 'firstInteractionToHandoffMs']);
  addNullableLatency(cleanFirstDraw, 'inputToShownMs', [fdSrc, 'inputToShownMs'],
    [diagRaw, 'firstInteractionToShownMs'], [raw, 'firstInteractionToShownMs']);
  addNullableLatency(cleanFirstDraw, 'firstEventLatencyMs', [fdSrc, 'firstEventLatencyMs'], [fdSrc, 'firstEventDrawMs'], [diagRaw, 'firstEventLatencyMs'], [diagRaw, 'firstEventDrawMs'], [raw, 'firstEventLatencyMs'], [raw, 'firstEventDrawMs']);
  addNullableLatency(cleanFirstDraw, 'lastEventLatencyMs', [fdSrc, 'lastEventLatencyMs'], [fdSrc, 'lastEventDrawMs'], [fdSrc, 'firstDrawLastEventMs'], [diagRaw, 'lastEventLatencyMs'], [diagRaw, 'lastEventDrawMs'], [raw, 'lastEventLatencyMs'], [raw, 'lastEventDrawMs']);
  // Historical clients sometimes supplied only firstDraw. Fall back per
  // field on absence alone. Explicit null still means unmeasured.
  addNullableLatency(episodeLatency, 'inputToHandoffMs', [diagRaw, 'inputToHandoffMs'], [diagRaw, 'inputToHandoverMs'],
    [raw, 'inputToHandoffMs'], [raw, 'inputToHandoverMs'], [cleanFirstDraw, 'inputToHandoffMs']);
  addNullableLatency(episodeLatency, 'inputToShownMs', [diagRaw, 'inputToShownMs'], [raw, 'inputToShownMs'], [cleanFirstDraw, 'inputToShownMs']);
  const firstDrawReason = sanitizeStr(
    fdSrc.reason ?? fdSrc.missingReason ?? diagRaw.firstInteractionMissingReason ?? raw.firstInteractionMissingReason ?? diagRaw.firstDrawReason ?? diagRaw.firstInteractionReason ?? raw.firstDrawReason ?? raw.firstInteractionReason ?? '',
    64
  );
  if (firstDrawReason) cleanFirstDraw.reason = firstDrawReason;
  const hasFirstDraw = Object.keys(cleanFirstDraw).length > 0;
  const rawLifetimeGhostMax = diagRaw.lifetimeGhostMax ?? raw.lifetimeGhostMax;
  const lifetimeGhostMax = rawLifetimeGhostMax !== undefined && rawLifetimeGhostMax !== null && rawLifetimeGhostMax !== '' && typeof rawLifetimeGhostMax !== 'boolean' && Number.isFinite(Number(rawLifetimeGhostMax)) && Number(rawLifetimeGhostMax) >= 0
    ? round3(clampNum(rawLifetimeGhostMax, 0, 100, 0))
    : null;

  const isValidNum = (v) => v !== undefined && v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
  const hasMin1sFpsKey = ('min1sFps' in diagRaw) || ('min1sFps' in raw);
  const rawMin1sFps = ('min1sFps' in diagRaw) ? diagRaw.min1sFps : raw.min1sFps;
  const min1sFps = isValidNum(rawMin1sFps) && Number(rawMin1sFps) >= 0
    ? round1(clampNum(rawMin1sFps, 0, 1000, 0))
    : null;
  const rawVerySlowFrames = diagRaw.verySlowFrames ?? raw.verySlowFrames;
  const rawDrawHz = raw.drawHz ?? diagRaw.drawHz ?? diagRaw.pacer?.paceHz;
  const verySlowFrames = isValidNum(rawVerySlowFrames) && Number(rawVerySlowFrames) >= 0
    ? clampInt(rawVerySlowFrames, 0, 1000000, 0)
    : null;
  const rawStallCount = diagRaw.stallCount ?? raw.stallCount;
  const stallCount = isValidNum(rawStallCount) && Number(rawStallCount) >= 0
    ? clampInt(rawStallCount, 0, 1000000, 0)
    : null;
  const rawMaxStallMs = diagRaw.maxStallMs ?? raw.maxStallMs;
  const maxStallMs = isValidNum(rawMaxStallMs) && Number(rawMaxStallMs) >= 0
    ? round1(clampNum(rawMaxStallMs, 0, 600000, 0))
    : null;
  const rawOnsetSkips = diagRaw.onsetSkips ?? raw.onsetSkips;
  const onsetSkips = isValidNum(rawOnsetSkips) && Number(rawOnsetSkips) >= 0
    ? clampInt(rawOnsetSkips, 0, 1000000, 0)
    : null;
  const rawOnsetWorstMs = diagRaw.onsetWorstMs ?? raw.onsetWorstMs;
  const onsetWorstMs = isValidNum(rawOnsetWorstMs) && Number(rawOnsetWorstMs) >= 0
    ? round2(clampNum(rawOnsetWorstMs, 0, 60000, 0))
    : null;
  const rawWebkitBegunLate = diagRaw.webkitBegunLate ?? raw.webkitBegunLate;
  const webkitBegunLate = isValidNum(rawWebkitBegunLate) && Number(rawWebkitBegunLate) >= 0
    ? clampInt(rawWebkitBegunLate, 0, 1000000, 0)
    : null;

  const panDrift = sanitizePanDrift(diagRaw.panDrift);
  const releaseTurn = readReleaseTurn(diagRaw.releaseTurn);
  const ringWrap = diagRaw.ringWrap && visibleRingWrap({
    chart: raw.chart, print: raw.print, frames, visiblePanes: diagRaw.visiblePanes,
  }, diagRaw.ringWrap);
  // Preserve an explicit zero on a still, but never invent one from a
  // missing frame count or round a partial count to a valid reading.
  const unfoldSeams = recordedUnfoldSeams(raw);
  const riemannPole = recordedRiemannPole(raw);
  // A compact reading carries its pane label at the top level.
  const visiblePanes = riemannPole ? diagRaw.visiblePanes ?? raw.visiblePanes : diagRaw.visiblePanes;
  const jetMotion = sanitizeJetMotion(diagRaw.jetMotion);
  const transportTrim = sanitizeTransportTrim(diagRaw.transportTrim);
  const loadContext = sanitizeLoadContext(diagRaw.loadContext);
  const skipMeter = skipMeterReading(diagRaw.skipMeter);
  const playBoundary = readPlayBoundary(diagRaw.playBoundary, durationMs, skips);
  const cameraResponse = readCameraResponse(raw);
  const cutBands = readCutBands(diagRaw.cutBands);
  const tcTabs = readTcTabs(diagRaw.tcTabs);
  const cleanDiagnostics = {
    ...(cutBands && { cutBands }),
    ...(tcTabs && { tcTabs }),
    ...(playBoundary && { playBoundary }),
    ...(cameraResponse && { cameraResponse }),
    ...(skipMeter && { skipMeter }),
    ...surfaceAliasCounts(diagRaw),
    ...(Number.isSafeInteger(diagRaw.patternViewportFits) && diagRaw.patternViewportFits >= 0
      ? { patternViewportFits: Math.min(diagRaw.patternViewportFits, 1000000) } : {}),
    ...(Number.isSafeInteger(diagRaw.surfaceViewportFits) && diagRaw.surfaceViewportFits >= 0
      ? { surfaceViewportFits: Math.min(diagRaw.surfaceViewportFits, 1000000) } : {}),
    ...(raw.producer === 'human' || diagRaw.producer === 'human' ? { producer: 'human' } : {}),
    ...figureCounts(diagRaw),
    ...(sanitizeSurfaceView(diagRaw.surfaceView) ? { surfaceView: diagRaw.surfaceView } : {}),
    ...(visiblePanes !== undefined && { visiblePanes: sanitizeVisiblePanes(visiblePanes) }),
    ...(transportTrim ? { transportTrim } : {}),
    ...(panDrift ? { panDrift } : {}),
    ...(releaseTurn && { releaseTurn }),
    ...(ringWrap && { ringWrap }),
    ...(unfoldSeams && { unfoldSeams }),
    ...(riemannPole && { riemannPole }),
    ...(jetMotion ? { jetMotion } : {}),
    ...(loadContext ? { loadContext } : {}),
    govMode: sanitizeStr(diagRaw.govMode || '', 24),
    govReason: sanitizeStr(diagRaw.govReason || '', 48),
    govLatched: !!diagRaw.govLatched,
    govGpuClass: sanitizeStr(diagRaw.govGpuClass || '', 24),
    recentGpuSkipPct: round2(clampNum(diagRaw.recentGpuSkipPct ?? 0, 0, 100, 0)),
    pacerDiv: clampInt(raw.pacerDiv ?? diagRaw.pacerDiv ?? diagRaw.pacer?.div ?? 1, 1, 16, 1),
    // A missing draw clock cannot establish a gap of two draw intervals.
    drawHz: isValidNum(rawDrawHz) && Number(rawDrawHz) > 0 ? round1(clampNum(rawDrawHz, 1, 1000, 60)) : null,
    longTasks: clampInt(diagRaw.longTasks ?? diagRaw.longTaskCount ?? raw.longTasks ?? 0, 0, 100000, 0),
    maxLongTaskMs: round1(clampNum(diagRaw.maxLongTaskMs ?? diagRaw.longTaskMaxMs ?? raw.maxLongTaskMs ?? 0, 0, 60000, 0)),
    jsErrors: clampInt(diagRaw.jsErrors ?? diagRaw.errorCount ?? 0, 0, 100000, 0),
    ...(metricVersion !== null ? { metricVersion } : {}),
    ...(blankFramesMode ? { blankFramesMode } : {}),
    ...(cleanCauseCounts ? { causeCounts: cleanCauseCounts } : {}),
    ...(lostRefreshes !== null ? { lostRefreshes } : {}),
    ...(sealId ? { sealId } : {}),
    ...(episodeSeq !== null ? { episodeSeq } : {}),
    ...(resetGeneration !== null ? { resetGeneration } : {}),
    ...(cleanCursorRange ? { cursorRange: cleanCursorRange } : {}),
    ...(hasFirstIntKey ? { firstInteractionMs } : {}),
    ...(hasFirstDraw ? { firstDraw: cleanFirstDraw } : {}),
    ...episodeLatency,
    ...(hasMin1sFpsKey ? { min1sFps } : {}),
    ...(verySlowFrames !== null ? { verySlowFrames } : {}),
    ...(stallCount !== null ? { stallCount } : {}),
    ...(maxStallMs !== null ? { maxStallMs } : {}),
    ...(onsetSkips !== null ? { onsetSkips } : {}),
    ...(onsetWorstMs !== null ? { onsetWorstMs } : {}),
    ...(webkitBegunLate !== null ? { webkitBegunLate } : {}),
    ...(Number.isSafeInteger(diagRaw.hitches) && diagRaw.hitches >= 0 ? { hitches: diagRaw.hitches } : {}),
    ...(lifetimeGhostMax !== null ? { lifetimeGhostMax } : {}),
    ...(tabReturnMs !== null ? { tabReturnMs } : {}), ...(pressMs !== null ? { pressMs } : {}), ...(pressToPictureMs !== null ? { pressToPictureMs } : {}),
    ...(cleanJsErrorMsgs.length ? { jsErrorMsgs: cleanJsErrorMsgs } : {}),
    ...(cleanSkipBreakdown ? { skipBreakdown: cleanSkipBreakdown } : {}),
    ...(cleanGpuMetrics ? { gpuMetrics: cleanGpuMetrics } : {}),
    ...(cleanUiState ? { ui: cleanUiState } : {}),
    ...(cleanPrevView ? { prevView: cleanPrevView } : {}),
    ...(cleanZoomRange ? { zoomRange: cleanZoomRange } : {}),
    ...(cleanPlaySummary ? { play: cleanPlaySummary } : {}),
    ...(cleanLastPaint ? { lastPaint: cleanLastPaint } : {}),
    ...(cleanSurface ? { surface: cleanSurface } : {}),
    ...sanitizeSkipAccount(raw, diagRaw),
  };

  const devObj = isPlainObject(raw.device) ? raw.device : {};
  const ua = sanitizeStr(devObj.ua || raw.ua || ctx.userAgent || '', 300);
  const model = sanitizeStr(devObj.model || raw.model || '', 64);
  const { os, browser } = parseUserAgent(ua, devObj);
  const touch = !!(devObj.touch ?? raw.touch);
  const hasClassSignal = !!(devObj.deviceClass || devObj.gpuClass || raw.deviceClass || devObj.touch !== undefined || raw.touch !== undefined || ua);
  const deviceClass = sanitizeStr(
    devObj.deviceClass || devObj.gpuClass || raw.deviceClass || (touch ? 'tablet' : (hasClassSignal ? 'desktop' : '')),
    32
  );
  const gpu = sanitizeStr(devObj.gpu || devObj.gpuRenderer || raw.gpu || '', 160);
  const gpuLabel = sanitizeStr(devObj.gpuLabel || '', 48);
  const vp = sanitizeStr(devObj.vp || raw.vp || '', 32);
  const dpr = round2(clampNum(devObj.dpr ?? raw.dpr ?? 0, 0, 10, 0));

  const hasAutoNameSignal = !!(
    raw.autoName || devObj.autoName || raw.deviceName || devObj.deviceName ||
    model || (os && os !== 'Unknown') || (browser && browser !== 'Unknown') || gpu || vp
  );
  const explicitName = sanitizeStr(raw.deviceName || devObj.deviceName || '', 120);
  const explicitAutoName = sanitizeStr(raw.autoName || devObj.autoName || '', 120);
  const autoName = explicitName || explicitAutoName || (hasAutoNameSignal
    ? deriveAutoName({ deviceClass: deviceClass || 'desktop', os, browser, gpu, model, vp })
    : '');

  const deviceName = explicitName || autoName;

  const explicitDeviceId = sanitizeStr(raw.deviceId || devObj.deviceId || devObj.id || '', 128);
  const deviceId = explicitDeviceId || computeFallbackDeviceId({
    deviceClass: deviceClass || 'desktop',
    os,
    browser,
    gpu,
    vp,
    dpr: dpr || 1,
  });

  const reqOrigin = sanitizeStr(ctx.origin || '', 240);
  const origin = sanitizeStr(raw.origin || reqOrigin || '', 240);
  const host = classifyHost(raw.host, origin);
  const app = classifyApp(raw.app, raw.pagePath || raw.pathname || origin, host);

  const actions = sanitizeStringArray(raw.actions, 32, 48);
  const primaryAction = sanitizeStr(
    raw.primaryAction || raw.primary_action || actions[0] || (raw.playing ? 'play' : ''),
    64
  );

  const handoverMaxMs = round2(clampNum(
    raw.handoverMaxMs ?? raw.maxHandoverMs ?? raw.handover_max_ms ?? 0,
    0, 60000, 0
  ));
  const handoverUsualMs = round2(clampNum(
    raw.handoverUsualMs ?? raw.handover_usual_ms ?? 0,
    0, 60000, 0
  ));
  const frameWorkUsualMs = round2(clampNum(
    raw.frameWorkUsualMs ?? raw.frame_work_usual_ms ?? 0,
    0, 60000, 0
  ));
  const frameWorkMaxMs = round2(clampNum(
    raw.frameWorkMaxMs ?? raw.frame_work_max_ms ?? 0,
    0, 60000, 0
  ));
  const intervalP50Ms = round2(clampNum(raw.intervalP50Ms ?? raw.interval_p50_ms ?? 0, 0, 60000, 0));
  const intervalP95Ms = round2(clampNum(raw.intervalP95Ms ?? raw.interval_p95_ms ?? 0, 0, 60000, 0));
  const intervalP99Ms = round2(clampNum(raw.intervalP99Ms ?? raw.interval_p99_ms ?? 0, 0, 60000, 0));
  const intervalWorstMs = round2(clampNum(raw.intervalWorstMs ?? raw.interval_worst_ms ?? 0, 0, 60000, 0));
  const shownLatencyMs = cleanDiagnostics.stood?.presentation?.latency?.medianMs ?? round2(clampNum(raw.shownLatencyMs ?? raw.shown_latency_ms ?? 0, 0, 60000, 0));
  const maxShownLateMs = round2(clampNum(raw.maxShownLateMs ?? raw.max_shown_late_ms ?? 0, 0, 60000, 0));

  const startUrlHash = sanitizeHash(raw.startUrlHash ?? raw.start_url_hash ?? raw.url ?? '', 1024);
  const urlHash = sanitizeHash(raw.urlHash ?? raw.url_hash ?? raw.url ?? raw.startUrlHash ?? '', 1024);
  const cleanTrace = sanitizeTrace(raw.trace);
  const sigStr = sanitizeStr(raw.sig ?? '', 64);
  const kindStr = sanitizeStr(raw.kind ?? '', 32);
  const printStr = sanitizeStr(raw.print ?? '', 64);
  const chartStr = sanitizeStr(raw.chart ?? '', 64);
  const modeStr = sanitizeStr(raw.mode ?? raw.fluidMode ?? '', 64);
  const fold = uhpFoldForView(raw, raw.uhpFold ?? fidRaw.uhpFold);
  if (fold) cleanFidelity.uhpFold = fold;
  // A trace excerpt cannot replace measured swipes omitted in transit.
  const cleanSwipes = sanitizeSwipes(raw.swipes, transportTrim?.swipesDropped ? [] : cleanTrace, {
    ts,
    episode_start_ts: episodeStartTs,
    device_id: deviceId,
    sig: sigStr,
    kind: kindStr,
    print: printStr,
    chart: chartStr,
    mode: modeStr,
    frames,
    skips: Math.round(skips),
    pops,
    tier_changes: tierChanges,
    ghost_max: ghostMax,
    handover_max_ms: handoverMaxMs,
  });

  const clientIp = sanitizeStr(ctx.ip || raw.clientIp || raw.client_ip || raw.ip || '', 64);
  const clientLocation = sanitizeStr(ctx.location || raw.clientLocation || raw.client_location || '', 96);

  const cleanDevice = {
    deviceId,
    deviceName,
    autoName,
    deviceClass: deviceClass || 'desktop',
    ...(devObj.gpuClass ? { gpuClass: sanitizeStr(devObj.gpuClass, 32) } : {}),
    os,
    browser,
    gpu,
    ...(gpu ? { gpuRenderer: gpu } : {}),
    ...(gpuLabel ? { gpuLabel } : {}),
    vp,
    // Keep an omitted reading distinct from a measured 1× display.
    ...(dpr > 0 && { dpr }),
    touch,
    ...(model ? { model } : {}),
    ...(ua ? { ua } : {}),
    ...(clientIp ? { ip: clientIp } : {}),
    ...(clientLocation ? { loc: clientLocation } : {}),
  };

  return {
    episode: {
      ts,
      received_at: receivedAt,
      episode_start_ts: episodeStartTs,
      duration_ms: durationMs,
      session_id: sanitizeStr(raw.sessionId ?? raw.session_id ?? '', 128),
      device_id: deviceId,
      device_name: deviceName,
      host,
      origin,
      app,
      build_id: sanitizeStr(raw.buildId ?? raw.build_id ?? '', 48),
      mark_face: sanitizeStr(raw.markFace ?? raw.mark_face ?? '', 120),
      pacer_div: cleanDiagnostics.pacerDiv,
      draw_hz: cleanDiagnostics.drawHz,
      reason: sanitizeStr(raw.reason ?? 'auto', 64) || 'auto',
      sig: sigStr,
      kind: kindStr,
      print: printStr,
      chart: chartStr,
      mode: modeStr,
      jets_look: sanitizeStr(raw.jetsLook ?? raw.jets_look ?? '', 64),
      zoom: round2(clampNum(raw.zoom ?? 1, 0.001, 10000, 1)),
      tier: tierVal,
      tier_min: tierMin,
      tier_max: tierMax,
      tier_changes: tierChanges,
      toy: raw.toy ? 1 : 0,
      decomposing: (raw.decomposing ?? raw.dec) ? 1 : 0,
      playing: raw.playing ? 1 : 0,
      start_url_hash: startUrlHash,
      url_hash: urlHash,
      frames,
      skips: Math.round(skips),
      total_skips: clampInt(raw.totalSkips ?? raw.total_skips ?? skips, 0, 100000000, Math.round(skips)),
      pops,
      total_pops: totalPops,
      pop_readbacks: popReadbacks,
      max_pop_score: maxPopScore,
      fid_grade: fidGrade,
      fid_worst_grade: fidWorstGrade,
      fid_ppt: fidPpt,
      fid_worst_ppt: fidWorstPpt,
      dye_res: dyeRes,
      sim_res: simRes,
      drs_scale: drsScale,
      child_active: childActive,
      gpu_ready: gpuReady,
      fid_source: fidSource,
      canvas_px: canvasPx,
      display_filter: displayFilter,
      bloom_levels: bloomLevels,
      by_method: sanitizeStr(raw.by ?? raw.byMethod ?? raw.by_method ?? '', 32),
      fps: round1(clampNum(raw.fps ?? 0, 0, 1000, 0)),
      hz: clampInt(raw.hz ?? 60, 0, 1000, 60),
      slow_frames: clampInt(raw.slowFrames ?? raw.slow_frames ?? 0, 0, 1000000, 0),
      handover_usual_ms: handoverUsualMs,
      handover_max_ms: handoverMaxMs,
      frame_work_usual_ms: frameWorkUsualMs,
      frame_work_max_ms: frameWorkMaxMs,
      interval_p50_ms: intervalP50Ms,
      interval_p95_ms: intervalP95Ms,
      interval_p99_ms: intervalP99Ms,
      interval_worst_ms: intervalWorstMs,
      shown_latency_ms: shownLatencyMs,
      max_shown_late_ms: maxShownLateMs,
      primary_action: primaryAction,
      actions_json: JSON.stringify(actions),
      causes_json: JSON.stringify(cleanCauses),
      slow_notes_json: JSON.stringify(sanitizeStringArray(raw.slowNotes ?? raw.slow_notes, 16, 120)),
      top_stages_json: JSON.stringify(sanitizeTopStages(raw.topStages ?? raw.top_stages)),
      skip_events_json: JSON.stringify(sanitizeSkipEvents(raw.skipEvents ?? raw.skip_events)),
      pop_events_json: JSON.stringify(popEvents),
      near_miss_pops_json: JSON.stringify(nearMissPops),
      tier_events_json: JSON.stringify(tierEvents),
      fidelity_json: JSON.stringify(cleanFidelity),
      diagnostics_json: JSON.stringify(cleanDiagnostics),
      trace_json: JSON.stringify(cleanTrace),
      device_json: JSON.stringify(cleanDevice),
      ghost_max: ghostMax,
      ghost_frames: ghostWindow.ghostFrames ?? 0,
      dropped_comparisons: droppedComparisons,
      ghost_grade: ghostGrade,
      ghost_step_px: ghostStepPx,
      ghost_copies: ghostCopies,
      mprt_blur_px: mprtBlurPx,
      scroll_vel_px: scrollVelPx,
      // Older databases require a number here. Both readers use the pair
      // in fidelity_json when present, including the no-motion case.
      shutter_covered_pct: shutterCoveredPct ?? 100,
      img_sharpness: imgSharpness,
      center_sharpness: centerSharpness,
      edge_sharpness: edgeSharpness,
      center_blur_ratio: centerBlurRatio,
      luma_mean: lumaMean,
      luma_std: lumaStd,
      flat_frac: flatFrac,
      white_frac: whiteFrac,
      black_frac: blackFrac,
      seam_score: seamScore,
      blank_frames: blankFrames,
      view_switch_ms: viewSwitchMs,
      anomaly_count: anomalyCount,
      anomalies_json: JSON.stringify(anomalies),
      client_ip: clientIp,
      seal_id: sealId,
    },
    device: {
      device_id: deviceId,
      auto_name: autoName,
      device_class: deviceClass,
      os,
      browser,
      gpu,
      vp,
      dpr,
      ts,
      skips: Math.round(skips),
      pops,
      last_ip: clientIp,
    },
    swipes: cleanSwipes,
  };
}

export function normalizeIngestPayload(bodyText, ctx = {}) {
  if (!bodyText || typeof bodyText !== 'string' || !bodyText.trim()) {
    return { ok: false, status: 400, error: 'empty request body' };
  }
  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return { ok: false, status: 400, error: 'invalid JSON' };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, status: 400, error: 'payload must be a JSON object' };
  }

  // The production database is for visitor episodes. Reject a mislabeled
  // batch as a unit, before writing any rows. Old clients had no mark.
  const eligible = row => (row?.producer === undefined || row.producer === 'human') &&
    (row?.diagnostics?.producer === undefined || row.diagnostics.producer === 'human');
  if (!eligible(parsed)) return { ok: false, status: 400, error: 'invalid episode producer' };
  let rawList;
  if ('episodes' in parsed) {
    if (!Array.isArray(parsed.episodes)) {
      return { ok: false, status: 400, error: 'episodes must be an array' };
    }
    if (parsed.episodes.length === 0) {
      return { ok: false, status: 400, error: 'episodes array must not be empty' };
    }
    rawList = parsed.episodes;
  } else {
    rawList = [parsed];
  }

  const items = [];
  for (let i = 0; i < rawList.length; i++) {
    if (!eligible(rawList[i])) return { ok: false, status: 400, error: `episode[${i}]: invalid producer` };
    const res = normalizeSingleEpisode(rawList[i], ctx);
    if (res.error) {
      return { ok: false, status: 400, error: `episode[${i}]: ${res.error}` };
    }
    items.push(res);
  }
  return { ok: true, items };
}
