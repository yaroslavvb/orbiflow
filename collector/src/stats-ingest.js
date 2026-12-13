// stats-ingest.js — primitive sanitizers, UA/device/host/app classification,
// and episode/swipe ingest payload normalization.

export const MAX_BODY_BYTES = 64 * 1024;
export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 500;
export const EXPORT_MAX_LIMIT = 1000;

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

export function classifyApp(rawApp = '', hintUrl = '') {
  const s = String(rawApp || '').trim().toLowerCase();
  if (s === 'simple' || s.includes('simple')) return 'simple';
  if (s === 'cut' || s === 'full' || s.includes('cut')) return 'cut';
  const h = String(hintUrl || '').toLowerCase();
  if (h.includes('fenchel-nielsen-simple')) return 'simple';
  return s ? sanitizeStr(s, 32) : 'cut';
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

function sanitizeCauses(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 24) break;
    const rawKey = sanitizeStr(k, 48);
    if (!rawKey) continue;
    const key = /^gpu\b/i.test(rawKey) ? 'gpu' : rawKey;
    const n = clampInt(v, 0, 1000000, 0);
    if (n > 0) {
      if (!(key in out)) count++;
      out[key] = (out[key] || 0) + n;
    }
  }
  return out;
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

function sanitizeSkipEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 32; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    const entry = {
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      cause: sanitizeStr(ev.cause || ev.why || ev.kind || 'skip', 240) || 'skip',
      handedMs: round2(clampNum(ev.handedMs ?? ev.handoverMs ?? 0, 0, 60000, 0)),
      shownMs: round2(clampNum(ev.shownMs ?? ev.lateMs ?? 0, 0, 60000, 0)),
      clockMs: round2(clampNum(ev.clockMs ?? ev.ms ?? 0, 0, 60000, 0)),
      refreshes: clampInt(ev.refreshes ?? ev.n ?? 1, 0, 1000, 1),
    };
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
    if (ev.gpuMs !== undefined && Number.isFinite(Number(ev.gpuMs))) {
      entry.gpuMs = round2(clampNum(ev.gpuMs, 0, 60000, 0));
    }
    if (ev.fboPasses !== undefined && Number.isFinite(Number(ev.fboPasses))) {
      entry.fboPasses = clampInt(ev.fboPasses, 0, 100000, 0);
    }
    if (ev.compiled !== undefined) entry.compiled = !!ev.compiled;
    if (ev.resChanged !== undefined) entry.resChanged = !!ev.resChanged;
    if (ev.tier !== undefined && Number.isFinite(Number(ev.tier))) {
      entry.tier = clampInt(ev.tier, -10, 100, 0);
    }
    // (the skips an entry of the log holds, and the pictures' times lost in it: one entry may be several skips)
    if (ev.lost !== undefined && Number.isFinite(Number(ev.lost))) {
      entry.n = clampInt(ev.n, 0, 10000, 0);
      entry.lost = round2(clampNum(ev.lost, 0, 10000, 0));
    }
    out.push(entry);
  }
  return out;
}

/**
 * What an episode's count of skips rests on, and what its build says of the tree it was made from (Orbiflow's builds
 * from Sat 12 Dec 2026 on: src/skip-log-format.js, formatSkipAccount, and tools/build.mjs). `skipRule` 2: a skip is one
 * picture's time of lost refreshes, where an episode without it counted runs of late frames; `skipRuns` goes on with
 * that older count, so the two can be set side by side. `stood` is how long each picture stood on the screen.
 */
function sanitizeSkipAccount(raw) {
  const out = {}, st = isPlainObject(raw.stood) && Array.isArray(raw.stood.by) ? raw.stood : null;
  if (st) {
    out.skipRule = clampInt(raw.skipRule, 1, 99, 2);
    out.skipRuns = clampInt(raw.skipRuns, 0, 1000000, 0);
    out.lostPictures = round2(clampNum(raw.lostPictures, 0, 1000000, 0));
    out.fpsMotion = round1(clampNum(raw.fpsMotion, 0, 1000, 0));
    out.stood = { hz: clampInt(st.hz, 0, 1000, 0), by: Array.from({ length: 5 }, (_, i) => clampInt(st.by[i], 0, 100000000, 0)), ms: clampInt(st.ms, 0, 86400000, 0) };
  }
  const buildTs = sanitizeStr(raw.buildTs || '', 40), buildMark = sanitizeStr(raw.buildMark || '', 48);
  if (buildTs) out.buildTs = buildTs;
  if (buildMark) out.buildMark = buildMark;
  return out;
}

function sanitizeTrace(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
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
    for (const numKey of [
      'x0', 'y0', 'x1', 'y1', 'x', 'y', 'dx', 'dy', 'ghostMax', 'ghostFrames', 'dir', 'v', 'ms',
      'brushPx', 'deltaMode', 'maxDeltaPx',
      'firstFrameMs', 'events', 'maxGapMs', 'frames', 'actualMs',
      'half1MaxDtMs', 'half2MaxDtMs', 'half2Frames', 'blurChanges', 'dirDeg',
    ]) {
      if (step[numKey] !== undefined && step[numKey] !== null && step[numKey] !== '' && typeof step[numKey] !== 'boolean' && Number.isFinite(Number(step[numKey]))) {
        clean[numKey] = Math.round(clampNum(step[numKey], -100000, 100000, 0) * 10000) / 10000;
      }
    }
    for (const mixKey of ['from', 'to']) {
      const val = step[mixKey];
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
    for (const strKey of ['ptr', 'target', 'cutId', 'param', 'value', 'note', 'label', 'kind', 'routed', 'bag', 'ink']) {
      if (step[strKey] !== undefined) {
        const sv = sanitizeStr(step[strKey], 64);
        if (sv) clean[strKey] = sv;
      }
    }
    out.push(clean);
  }
  return out;
}

function sanitizePopEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 32; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    out.push({
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      ...(ev.ts !== undefined ? { ts: clampInt(ev.ts, 0, 9999999999999, 0) } : {}),
      kind: sanitizeStr(ev.kind || 'visual-jump', 48) || 'visual-jump',
      score: round2(clampNum(ev.score ?? 0, 0, 100, 0)),
      thresh: round2(clampNum(ev.thresh ?? 0, 0, 100, 0)),
      dL: round2(clampNum(ev.dL ?? 0, 0, 10, 0)),
      dHF: round2(clampNum(ev.dHF ?? 0, 0, 10, 0)),
      dFine: round2(clampNum(ev.dFine ?? 0, 0, 10, 0)),
      speedPx: round1(clampNum(ev.speedPx ?? 0, 0, 100000, 0)),
      ...(ev.ppt !== null && ev.ppt !== undefined ? { ppt: round2(clampNum(ev.ppt, 0, 1000, 0)) } : {}),
      ...(ev.tier !== undefined ? { tier: clampInt(ev.tier, -10, 100, 0) } : {}),
      ...(ev.abrupt ? { abrupt: true } : {}),
    });
  }
  return out;
}

function sanitizeNearMissPops(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 16; i++) {
    const ev = raw[i];
    if (!isPlainObject(ev)) continue;
    out.push({
      tRelMs: clampInt(ev.tRelMs ?? ev.t ?? 0, 0, 86400000, 0),
      ...(ev.ts !== undefined ? { ts: clampInt(ev.ts, 0, 9999999999999, 0) } : {}),
      kind: sanitizeStr(ev.kind || 'visual-jump', 48) || 'visual-jump',
      score: round2(clampNum(ev.score ?? 0, 0, 100, 0)),
      thresh: round2(clampNum(ev.thresh ?? 0, 0, 100, 0)),
      dL: round2(clampNum(ev.dL ?? 0, 0, 10, 0)),
      dHF: round2(clampNum(ev.dHF ?? 0, 0, 10, 0)),
      dFine: round2(clampNum(ev.dFine ?? 0, 0, 10, 0)),
      speedPx: round1(clampNum(ev.speedPx ?? 0, 0, 100000, 0)),
      suppressed: !!ev.suppressed,
      reason: sanitizeStr(ev.reason || '', 32),
    });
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

function sanitizeGhostGrade(val, ghostMax = 0) {
  const s = sanitizeStr(val || '', 16).toLowerCase();
  if (s === 'none' || s === 'mild' || s === 'moderate' || s === 'severe') return s;
  if (ghostMax >= 0.70) return 'severe';
  if (ghostMax >= 0.40) return 'moderate';
  if (ghostMax >= 0.15) return 'mild';
  if (ghostMax > 0) return 'none';
  return '';
}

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
    };
    const numFields = [
      'ppt', 'simPpt', 'ghostMax', 'stepPx', 'copies', 'velPxPerSec', 'drawHz',
      'centerBlurRatio', 'centerSharpness', 'edgeSharpness', 'lumaMean', 'lumaStd',
      'prevLumaStd', 'blackFrac', 'whiteFrac', 'flatFrac', 'seamScore', 'ms',
      'tierChanges', 'durationMs', 'code',
      'cv', 'zeroFrac', 'maxStepPx', 'meanStepPx', 'streak',
      'borderFgFrac', 'maxSpanFrac', 'tabReturnMs', 'workMs', 'clockMs', 'handedMs',
      'snapCount', 'prevDirDeg', 'nextDirDeg', 'deltaDeg', 'windowMs',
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
    out.push(clean);
  }
  return out;
}

export const VALID_SWIPE_DIRS = new Set(['vert', 'horiz', 'diag']);
const VALID_SWIPE_OPS = new Set(['drag', 'paint', 'surface-drag', 'wheel', 'zoom']);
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
      if (!isPlainObject(s)) continue;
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
      const ffRaw = s.firstFrameMs ?? s.first_frame_ms;
      const firstFrameMs = ffRaw !== null && ffRaw !== undefined && Number.isFinite(Number(ffRaw))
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
  const pops = clampInt(raw.pops ?? 0, 0, 1000000, 0);
  const totalPops = clampInt(raw.totalPops ?? raw.total_pops ?? pops, 0, 100000000, pops);
  const popReadbacks = clampInt(raw.popReadbacks ?? raw.pop_readbacks ?? fidRaw.readbacks ?? 0, 0, 100000000, 0);
  const popEvents = sanitizePopEvents(raw.popEvents ?? raw.pop_events);
  const nearMissPops = sanitizeNearMissPops(raw.nearMissPops ?? raw.near_miss_pops ?? fidRaw.nearMissPops);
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
  const maxPopScore = Math.round(clampNum(maxPopScoreRaw, 0, 100, 0) * 1000) / 1000;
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
  const fidSpatialRaw = isPlainObject(fidRaw.spatial) ? fidRaw.spatial : {};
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
  const shutterCoveredPct = round1(clampNum(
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
    raw.blankFrames ?? raw.blank_frames ?? fidRaw.blankFrames ?? 0,
    0, 1000000, 0
  );
  const viewSwitchMs = round1(clampNum(
    raw.viewSwitchMs ?? raw.view_switch_ms ?? fidRaw.viewSwitchMs ?? 0,
    0, 600000, 0
  ));
  const anomalies = sanitizeAnomalies(raw.anomalies ?? fidRaw.anomalies);
  const anomalyCount = Math.max(
    anomalies.length,
    clampInt(raw.anomalyCount ?? raw.anomaly_count ?? fidRaw.anomalyCount ?? anomalies.length, 0, 10000, anomalies.length)
  );
  const cleanFidelity = {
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
    ghostMax,
    ghostGrade,
    ghostStepPx,
    ghostCopies,
    mprtBlurPx,
    scrollVelPx,
    shutterCoveredPct,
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
    viewSwitchMs,
    anomalyCount,
  };
  const diagRaw = isPlainObject(raw.diagnostics) ? raw.diagnostics : {};
  const sbRaw = isPlainObject(diagRaw.skipBreakdown)
    ? diagRaw.skipBreakdown
    : (isPlainObject(raw.skipBreakdown) ? raw.skipBreakdown : null);
  const cleanSkipBreakdown = sbRaw ? {
    cpuJs: clampInt(sbRaw.cpuJs ?? 0, 0, 1000000, 0),
    shaderCompile: clampInt(sbRaw.shaderCompile ?? 0, 0, 1000000, 0),
    fboAlloc: clampInt(sbRaw.fboAlloc ?? 0, 0, 1000000, 0),
    gpuBackpressure: clampInt(sbRaw.gpuBackpressure ?? 0, 0, 1000000, 0),
    inputCadence: clampInt(sbRaw.inputCadence ?? 0, 0, 1000000, 0),
    displayExternal: clampInt(sbRaw.displayExternal ?? 0, 0, 1000000, 0),
  } : null;
  const gmRaw = isPlainObject(raw.gpuMetrics)
    ? raw.gpuMetrics
    : (isPlainObject(diagRaw.gpuMetrics) ? diagRaw.gpuMetrics : null);
  const gmSource = gmRaw && gmRaw.source ? sanitizeStr(gmRaw.source, 24) : '';
  const cleanGpuMetrics = gmRaw ? {
    ...(gmSource ? { source: gmSource } : {}),
    gpuMsP50: round2(clampNum(gmRaw.gpuMsP50 ?? gmRaw.gpuMs ?? 0, 0, 60000, 0)),
    gpuMsP95: round2(clampNum(gmRaw.gpuMsP95 ?? gmRaw.gpuMs ?? 0, 0, 60000, 0)),
    gpuMsMax: round2(clampNum(gmRaw.gpuMsMax ?? gmRaw.gpuMs ?? 0, 0, 60000, 0)),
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
  const rawFirstInt = diagRaw.firstInteractionMs ?? raw.firstInteractionMs;
  const firstInteractionMs = rawFirstInt !== null && rawFirstInt !== undefined && rawFirstInt !== '' && typeof rawFirstInt !== 'boolean' && Number.isFinite(Number(rawFirstInt))
    ? round1(clampNum(rawFirstInt, 0, 86400000, 0))
    : null;
  const rawTabRet = diagRaw.tabReturnMs ?? raw.tabReturnMs;
  const tabReturnMs = rawTabRet !== null && rawTabRet !== undefined && rawTabRet !== '' && typeof rawTabRet !== 'boolean' && Number.isFinite(Number(rawTabRet))
    ? round1(clampNum(rawTabRet, 0, 86400000, 0))
    : null;

  const cleanDiagnostics = {
    govMode: sanitizeStr(diagRaw.govMode || '', 24),
    govReason: sanitizeStr(diagRaw.govReason || '', 48),
    govLatched: !!diagRaw.govLatched,
    govGpuClass: sanitizeStr(diagRaw.govGpuClass || '', 24),
    recentGpuSkipPct: round2(clampNum(diagRaw.recentGpuSkipPct ?? 0, 0, 100, 0)),
    pacerDiv: clampInt(raw.pacerDiv ?? diagRaw.pacerDiv ?? diagRaw.pacer?.div ?? 1, 1, 16, 1),
    drawHz: round1(clampNum(raw.drawHz ?? diagRaw.drawHz ?? diagRaw.pacer?.paceHz ?? 60, 1, 1000, 60)),
    longTasks: clampInt(diagRaw.longTasks ?? diagRaw.longTaskCount ?? 0, 0, 100000, 0),
    maxLongTaskMs: round1(clampNum(diagRaw.maxLongTaskMs ?? diagRaw.longTaskMaxMs ?? 0, 0, 60000, 0)),
    jsErrors: clampInt(diagRaw.jsErrors ?? diagRaw.errorCount ?? 0, 0, 100000, 0),
    ...(firstInteractionMs !== null ? { firstInteractionMs } : {}),
    ...(tabReturnMs !== null ? { tabReturnMs } : {}),
    ...(cleanJsErrorMsgs.length ? { jsErrorMsgs: cleanJsErrorMsgs } : {}),
    ...(cleanSkipBreakdown ? { skipBreakdown: cleanSkipBreakdown } : {}),
    ...(cleanGpuMetrics ? { gpuMetrics: cleanGpuMetrics } : {}),
    ...(cleanUiState ? { ui: cleanUiState } : {}),
    ...(cleanPrevView ? { prevView: cleanPrevView } : {}),
    ...(cleanZoomRange ? { zoomRange: cleanZoomRange } : {}),
    ...(cleanPlaySummary ? { play: cleanPlaySummary } : {}),
    ...(cleanLastPaint ? { lastPaint: cleanLastPaint } : {}),
    ...(cleanSurface ? { surface: cleanSurface } : {}),
    ...sanitizeSkipAccount(raw),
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
  const app = classifyApp(raw.app, raw.pagePath || raw.pathname || origin);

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
  const shownLatencyMs = round2(clampNum(raw.shownLatencyMs ?? raw.shown_latency_ms ?? 0, 0, 60000, 0));
  const maxShownLateMs = round2(clampNum(raw.maxShownLateMs ?? raw.max_shown_late_ms ?? 0, 0, 60000, 0));

  const startUrlHash = sanitizeHash(raw.startUrlHash ?? raw.start_url_hash ?? raw.url ?? '', 1024);
  const urlHash = sanitizeHash(raw.urlHash ?? raw.url_hash ?? raw.url ?? raw.startUrlHash ?? '', 1024);
  const cleanTrace = sanitizeTrace(raw.trace);
  const sigStr = sanitizeStr(raw.sig ?? '', 64);
  const kindStr = sanitizeStr(raw.kind ?? '', 32);
  const printStr = sanitizeStr(raw.print ?? '', 64);
  const chartStr = sanitizeStr(raw.chart ?? '', 64);
  const modeStr = sanitizeStr(raw.mode ?? raw.fluidMode ?? '', 64);
  const cleanSwipes = sanitizeSwipes(raw.swipes, cleanTrace, {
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
    dpr: dpr || 1,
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
      causes_json: JSON.stringify(sanitizeCauses(raw.causes)),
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
      ghost_grade: ghostGrade,
      ghost_step_px: ghostStepPx,
      ghost_copies: ghostCopies,
      mprt_blur_px: mprtBlurPx,
      scroll_vel_px: scrollVelPx,
      shutter_covered_pct: shutterCoveredPct,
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
    const res = normalizeSingleEpisode(rawList[i], ctx);
    if (res.error) {
      return { ok: false, status: 400, error: `episode[${i}]: ${res.error}` };
    }
    items.push(res);
  }
  return { ok: true, items };
}
