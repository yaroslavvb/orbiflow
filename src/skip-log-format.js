// skip-log-format.js — Pure storage, URL/host, UA/GPU, cause, swipe, and episode formatting helpers.

import { jetStyleToken } from './jet-style.js';
import { inferDeviceModelHint } from './device-profile.js';
import { hasVisualWarning, historyReadings, isPictureAlert, presentationCounts } from './skip-log-history.js';
import { sampleKey } from './visual-samples.js';
import { createScaleReversalTracker } from './scale-reversals.js';
import { regionReadings } from './region-ppt.js';
import { hasExternalSchedLagEvent, hasExternalSchedLagNote } from '../collector/src/load-context.js';
import { normalizeCause } from './skip-account.js';
import { GRADE_RANK, GHOST_RANK, SIXTIETH, ghostGradeOf } from './meter-words.js';
export { normalizeCause };

export const DEFAULT_TELEMETRY_ENDPOINT = 'https://fn-telemetry.mathornament.workers.dev/api/ingest';
export const DEFAULT_DASHBOARD_URL = 'https://fn-telemetry.mathornament.workers.dev/';
export const SKIP_LOG_STORAGE_KEY = 'orbiflow.skipLog.v1';
export const SKIP_LOG_OUTBOX_KEY = 'orbiflow.skipLog.outbox.v1';
export const SKIP_LOG_ENDPOINT_KEY = 'orbiflow.skipLog.endpoint';
export const SKIP_LOG_DISABLED_KEY = 'orbiflow.skipLog.disabled';
export const SKIP_LOG_DEVICE_ID_KEY = 'fn.skipLog.deviceId';
export const SKIP_LOG_DEVICE_NAME_KEY = 'fn.skipLog.deviceName';
export const SKIP_LOG_MAX_ENTRIES = 40;
export const OWNER_DEVICE_IDS = Object.freeze([
  'dev_ff916c28cd724398',
  'dev_7c9b44cc6ffa46e5',
  'dev_a3c42aea241b4650',
  'dev_9a4067f647c343ed',
  'dev_917677e46a194b1f',
  'dev_4979a2998dd14bc6',
  'dev_237a763591744822',
  'dev_15a5141c7c6a4848',
  'dev_1918daf1024f403c',
  'dev_7b892b797c7b4252',
  'dev_b798d284fb4a43ce',
  'dev_9552f207cb6c4875',
]);

export const METRIC_VERSION = 2;
// ('place': the whole picture is taken along in its pane, with Alt or with three fingers: place-hand.js)
export const INTERACTION_ACTIONS = Object.freeze(new Set([
  'drag', 'pan', 'place', 'surface-drag', 'surface-turn', 'paint', 'wheel', 'zoom', 'pinch', 'zoom-pinch', 'play',
]));
export function paneForAction(op = '', target = '') {
  if (target && typeof target === 'string') return target;
  if (op === 'surface-drag' || op === 'surface-turn') return 'surface';
  return 'pattern';
}
export const MAX_ACTIONS_PER_EPISODE = 16;
export const MAX_TRACE_STEPS = 48;
export const MAX_SWIPES_PER_EPISODE = 24;
const MAX_SKIP_EVENTS = 12;
const MAX_POP_EVENTS = 16;
const MAX_NEAR_MISS_POPS = 8;
export const MAX_TIER_EVENTS = 24;
const MAX_ANOMALIES = 16;
const MAX_SLOW_NOTES = 4;
const MAX_TOP_STAGES = 6;
const CADENCE_JERK_KINDS = new Set(['drag-cadence-jerk', 'wheel-cadence-jerk', 'motion-cadence-jerk', 'zoom-cadence-jerk']);
export const AUTO_HOST_RE = /^(yaroslavvb\.github\.io|(?:[a-z0-9-]+\.)?spacesheep\.(?:dev|app))$/i;

export const safeStorageGet = (storage, key) => { try { return storage ? storage.getItem(key) : null; } catch { return null; } };
export function safeStorageSet(storage, key, val) {
  try {
    if (!storage) return false;
    if (val === null || val === undefined) storage.removeItem(key);
    else storage.setItem(key, String(val));
    return true;
  } catch { return false; }
}

export function readParam(name, search = '', hash = '') {
  const fromQuery = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const clean = raw.replace(/^[?#]/, '');
    if (!clean) return null;
    for (const part of clean.split('&')) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      let k;
      try { k = decodeURIComponent(part.slice(0, eq)); } catch { continue; }
      if (k !== name) continue;
      try { return decodeURIComponent(part.slice(eq + 1)).trim(); } catch { return part.slice(eq + 1).trim(); }
    }
    return null;
  };
  const q = fromQuery(search);
  return q !== null ? q : fromQuery(hash);
}

// A browser that a machine drives says so in navigator.webdriver, or in its own name: a headless Chrome that was started
// with no word of it, the browser pane of a desktop assistant, a robot that reads the web ("compatible;", or where to ask
// about it). From 16 to 23 Dec 2026 one in eight of the pictures that the telemetry called lost was lost in such a browser.
const MACHINES = /HeadlessChrome|Lighthouse|\bClaude\/|\bcompatible;|\+https?:/;
export const isDriven = (nav) => !!nav?.webdriver || MACHINES.test(String(nav?.userAgent || ''));

// Producer describes the run. A human visit can be idle, and synthetic
// input can look exactly like a real drag. Never infer it from actions.
export function episodeProducer(search, hash, driven) {
  if (readParam('lab', search, hash) === 'budget') return 'lab';
  if (driven || readParam('repro', search, hash)) return 'agent';
  return 'human';
}

// Legacy outboxes have no mark. A conflicting nested mark must also
// block a resend, even if the top level says human.
export function eligibleForCollector(entry) {
  return (entry?.producer === undefined || entry.producer === 'human') &&
    (entry?.diagnostics?.producer === undefined || entry.diagnostics.producer === 'human');
}

export const OFF_WORDS = ['off', '0', 'false', 'none'];

/** Parse `?skiplog=...` or `#...&skiplog=...` from a URL search/hash pair. Returns `null` if absent, `''` if `off`. */
export function parseSkipLogParam(search = '', hash = '') {
  const v = readParam('skiplog', search, hash);
  if (v === null) return null;
  const low = v.toLowerCase();
  return (!low || OFF_WORDS.includes(low)) ? '' : v;
}

/** Validate a collector endpoint URL (http/https or same-origin relative path). */
export function normalizeEndpoint(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim(), low = trimmed.toLowerCase();
  if (!trimmed || OFF_WORDS.includes(low)) return '';
  return (trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed)) ? trimmed : '';
}

export function classifyHost(hostname = '', protocol = '') {
  const h = String(hostname || '').trim().toLowerCase(), p = String(protocol || '').trim().toLowerCase();
  if (h === 'yaroslavvb.github.io' || h.endsWith('.github.io')) return 'github-pages';
  if (h === 'spacesheep.dev' || h === 'spacesheep.app' || h.endsWith('.spacesheep.dev') || h.endsWith('.spacesheep.app')) return 'spacesheep';
  if (!h || p === 'file:' || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1') return 'local';
  return h.slice(0, 80);
}

export function randomToken() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    }
  } catch { /* fallback */ }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export const clamp01 = (v) => (v < 0 ? 0 : (v > 1 ? 1 : v));
export const round1 = (v) => (Number.isFinite(v) ? +v.toFixed(1) : 0);
export const round2 = (v) => (Number.isFinite(v) ? +v.toFixed(2) : 0);
export const round3 = (v) => (Number.isFinite(v) ? +v.toFixed(3) : 0);
const readsAsNumber = (v) => v !== null && v !== undefined && typeof v !== 'boolean' && Number.isFinite(Number(v));
export const round1OrNull = (v) => (readsAsNumber(v) ? +Number(v).toFixed(1) : null);
export const round2OrNull = (v) => (readsAsNumber(v) ? +Number(v).toFixed(2) : null);
const round3OrNull = (v) => (readsAsNumber(v) ? +Number(v).toFixed(3) : null);
const wholeOr0 = (v) => (Number.isFinite(v) ? Math.round(v) : 0);
export const positiveOr0 = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
/** A time between two readings of a clock, and a count: whole, and never below zero. */
export const wholeMs = (ms) => Math.max(0, Math.round(ms));
export const wholeCount = (v) => Math.max(0, Math.round(Number(v) || 0));
/** The meters' answers, where they give a number (`other` where not), and the first of them that says anything (or null). */
export const wholeOr = (v, other) => (Number.isFinite(v) ? wholeCount(v) : other);
export const pptOr = (v, other) => (positiveOr0(v) > 0 ? round2(v) : other);
export const firstPositive = (...vals) => vals.find((v) => positiveOr0(v) > 0) ?? null;

/** The meters number their series of counts. With another number, every total began again from nothing. */
export const newSeries = (generation, known) => Number.isFinite(generation) && known !== null && generation !== known;
/** How far a total has come since it was `was`. One that began again (`anew`, or by being smaller) counts whole. */
export const grownBy = (total, was, anew = false) => (anew || total < was ? total : total - was);

/** The meter's usual and worst handover where it gives both (an older one gives a single number), and the tracker's ghosts for a host without their window. */
export const handoverOf = (st) => (typeof st?.handoverMs === 'object' ? st.handoverMs : null);
export const ghostGenOf = (fid) => (Number.isFinite(fid?.ghostGeneration) ? fid.ghostGeneration : (Number.isFinite(fid?.ghost?.generation) ? fid.ghost.generation : null));
export const ghostMaxOf = (fid) => Number(fid?.ghost?.maxScore) || Number(fid?.ghostMax) || 0;

function parseUserAgentInfo(ua = '', nav = null, hints = null) {
  const s = String(ua || ''), maxTouch = nav && Number.isFinite(nav.maxTouchPoints) ? nav.maxTouchPoints : 0;
  let os = '', model = '', browser = '', formFactor = 'desktop';

  if (hints && typeof hints === 'object') {
    if (typeof hints.model === 'string' && hints.model.trim()) model = hints.model.trim().slice(0, 48);
    if (typeof hints.platform === 'string' && hints.platform.trim()) {
      const plat = hints.platform.trim(), ver = typeof hints.platformVersion === 'string' ? hints.platformVersion.trim().split('.')[0] : '';
      os = ver && ver !== '0' ? `${plat} ${ver}` : plat;
    }
    if (Array.isArray(hints.fullVersionList)) {
      let picked = null;
      for (const brand of ['Google Chrome', 'Microsoft Edge', 'Opera', 'Chromium']) {
        picked = hints.fullVersionList.find((b) => b && b.brand === brand);
        if (picked) break;
      }
      if (!picked) picked = hints.fullVersionList.find((b) => b && b.brand && !/^Not/i.test(b.brand));
      if (picked?.brand) {
        const shortBrand = picked.brand === 'Google Chrome' ? 'Chrome' : picked.brand === 'Microsoft Edge' ? 'Edge' : picked.brand;
        const maj = String(picked.version || '').split('.')[0];
        browser = maj ? `${shortBrand} ${maj}` : shortBrand;
      }
    }
  }

  if (!os) {
    if (/iPad/.test(s) || (/Macintosh/.test(s) && maxTouch > 1)) {
      const m = /OS (\d+)[_.](\d+)/.exec(s);
      os = m ? `iPadOS ${m[1]}` : 'iPadOS';
      if (!model) model = 'iPad';
      formFactor = 'tablet';
    } else if (/iPhone|iPod/.test(s)) {
      const m = /OS (\d+)[_.](\d+)/.exec(s);
      os = m ? `iOS ${m[1]}` : 'iOS';
      if (!model) model = /iPod/.test(s) ? 'iPod' : 'iPhone';
      formFactor = 'phone';
    } else if (/Android/i.test(s)) {
      const m = /Android (\d+)/i.exec(s);
      os = m ? `Android ${m[1]}` : 'Android';
      if (!model) {
        const modMatch = /;\s*([^;)]+?)\s*(?:Build\/|\))/i.exec(s);
        if (modMatch?.[1] && !/^(?:K|Mobile)$/i.test(modMatch[1].trim())) model = modMatch[1].trim().slice(0, 48);
      }
      formFactor = /Mobile/i.test(s) ? 'phone' : 'tablet';
    } else if (/Mac OS X|Macintosh/i.test(s)) {
      const m = /Mac OS X (\d+)[_.](\d+)/.exec(s);
      os = m ? `macOS ${m[1]}.${m[2]}` : 'macOS';
    } else if (/Windows NT/i.test(s)) os = 'Windows';
    else if (/CrOS/i.test(s)) os = 'ChromeOS';
    else if (/Linux/i.test(s)) os = 'Linux';
  } else if (/Android/i.test(os)) formFactor = /Mobile/i.test(s) ? 'phone' : 'tablet';
  else if (/iPad/i.test(os) || /iPad/i.test(model)) formFactor = 'tablet';
  else if (/iOS/i.test(os)) formFactor = 'phone';

  if (!browser) {
    let m;
    if ((m = /CriOS\/(\d+)/.exec(s))) browser = `Chrome ${m[1]}`;
    else if ((m = /Edg[A-Za-z]*\/(\d+)/.exec(s))) browser = `Edge ${m[1]}`;
    else if ((m = /(?:Firefox|FxiOS)\/(\d+)/.exec(s))) browser = `Firefox ${m[1]}`;
    else if ((m = /OPR\/(\d+)/.exec(s))) browser = `Opera ${m[1]}`;
    else if ((m = /Chrome\/(\d+)/.exec(s))) browser = `Chrome ${m[1]}`;
    else if (/Safari\//.test(s) && !/Chrome|Chromium/.test(s)) {
      const vm = /Version\/(\d+(?:\.\d+)?)/.exec(s);
      browser = vm ? `Safari ${vm[1]}` : 'Safari';
    }
  }
  return { os, browser, model, formFactor };
}

const makeEmptyBreakdown = () => ({ cpuJs: 0, shaderCompile: 0, fboAlloc: 0, gpuBackpressure: 0, inputCadence: 0, displayExternal: 0, unknown: 0 });

/** Summarize an array of skip reports grouped by `(sig, print, chart, deviceClass)` sorted by total skips desc. */
export function summarizeSkipReports(reports) {
  const list = Array.isArray(reports) ? reports : [], groups = new Map(), anomalyKinds = {}, skipBreakdown = makeEmptyBreakdown();
  let totalSkips = 0, totalDragCadenceJerks = 0;
  for (const r of list) {
    if (!r) continue;
    const skips = Number(r.skips) || 0;
    let rJerks = 0;
    if (Array.isArray(r.anomalies)) {
      for (const an of r.anomalies) {
        if (!an?.kind) continue;
        anomalyKinds[an.kind] = (anomalyKinds[an.kind] || 0) + 1;
        if (CADENCE_JERK_KINDS.has(an.kind)) rJerks += 1;
      }
    }
    const rSb = r.diagnostics?.skipBreakdown || r.skipBreakdown || null;
    if (rSb && typeof rSb === 'object') {
      for (const k of Object.keys(skipBreakdown)) skipBreakdown[k] += Number(rSb[k]) || 0;
      if (rJerks === 0 && (Number(rSb.inputCadence) || 0) > 0) rJerks = Number(rSb.inputCadence) || 0;
    }
    totalDragCadenceJerks += rJerks;
    const timing = presentationCounts(r);
    if (!(skips > 0) && !(rJerks > 0) && !timing?.held && !timing?.lost && !hasVisualWarning(r)) continue;
    totalSkips += skips;
    const sig = r.sig || '?', print = r.print || '?', chart = r.chart || '?';
    const dev = r.device?.gpuClass || r.device?.deviceClass || r.deviceClass || 'unknown';
    const key = `${sig}|${print}|${chart}|${dev}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, sig, print, chart, deviceClass: dev, skips: 0, dragCadenceJerks: 0, episodes: 0, maxHandoverMs: 0, actions: {}, causes: {}, anomalyKinds: {}, skipBreakdown: makeEmptyBreakdown(), lastTs: 0 };
      groups.set(key, g);
    }
    g.skips += skips; g.dragCadenceJerks += rJerks; g.episodes++;
    // Like the other per-view totals, these cover only the listed episodes.
    if (timing) {
      g.presentation ??= { pairs: 0, held: 0, lost: 0 };
      g.presentation.pairs += timing.pairs;
      g.presentation.held += timing.held;
      g.presentation.lost += timing.lost;
    }
    const hm = Number(r.handoverMaxMs ?? r.maxHandoverMs ?? 0);
    if (Number.isFinite(hm) && hm > g.maxHandoverMs) g.maxHandoverMs = hm;
    if (Number.isFinite(r.ts) && r.ts > g.lastTs) g.lastTs = r.ts;
    if (Array.isArray(r.actions)) for (const a of r.actions) g.actions[a] = (g.actions[a] || 0) + 1;
    if (r.causes && typeof r.causes === 'object') for (const [k, v] of Object.entries(r.causes)) g.causes[k] = (g.causes[k] || 0) + (Number(v) || 0);
    if (Array.isArray(r.anomalies)) for (const an of r.anomalies) if (an?.kind) g.anomalyKinds[an.kind] = (g.anomalyKinds[an.kind] || 0) + 1;
    if (rSb && typeof rSb === 'object') for (const k of Object.keys(g.skipBreakdown)) g.skipBreakdown[k] += Number(rSb[k]) || 0;
  }
  const byView = [...groups.values()].sort((a, b) => b.skips - a.skips || b.dragCadenceJerks - a.dragCadenceJerks || b.episodes - a.episodes);
  return { totalSkips, totalDragCadenceJerks, anomalyKinds, skipBreakdown, episodes: list.length, byView };
}

export function shortGpuLabel(gpu) {
  const raw = String(gpu || '').trim();
  if (!raw) return '';
  let clean = raw;
  const angleStart = /^ANGLE\s*\([^,]+,\s*(?:ANGLE\s+Metal\s+Renderer:\s*)?/i.exec(raw);
  if (angleStart) {
    clean = raw.slice(angleStart[0].length).replace(/\)\s*$/, '').trim();
    clean = clean.replace(/,\s*(?:Direct3D|D3D|OpenGL|Vulkan|Metal|SwiftShader|Unspecified).*$/i, '').trim();
  }
  return clean.replace(/^Apple\s+/i, '').slice(0, 36);
}

export function deviceViewport(win = typeof window !== 'undefined' ? window : null) {
  const w = Math.round(win?.innerWidth || 0), h = Math.round(win?.innerHeight || 0);
  const dpr = Number.isFinite(win?.devicePixelRatio) ? +win.devicePixelRatio.toFixed(2) : 1;
  return { dpr, vp: `${w}x${h}` };
}

export function collectDeviceInfo(deps = {}, uaHints = null) {
  const nav = deps.navigator !== undefined ? deps.navigator : (typeof navigator !== 'undefined' ? navigator : null);
  const win = typeof window !== 'undefined' ? window : null;
  const scr = typeof screen !== 'undefined' ? screen : null;
  const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
  const touch = !!(win && typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches);
  const w = win ? Math.round(win.innerWidth || 0) : 0, h = win ? Math.round(win.innerHeight || 0) : 0;
  const minSide = scr ? Math.min(scr.width || 0, scr.height || 0) : Math.min(w, h);
  const parsed = parseUserAgentInfo(ua, nav, uaHints);
  let formFactor = parsed.formFactor;
  if (touch && formFactor === 'desktop') formFactor = minSide > 0 && minSide < 600 ? 'phone' : 'tablet';
  let deviceClass = formFactor, gpu = '';
  if (typeof deps.getDeviceClass === 'function') try { deviceClass = deps.getDeviceClass() || deviceClass; } catch {}
  if (typeof deps.getGpuRenderer === 'function') try { gpu = deps.getGpuRenderer() || ''; } catch { gpu = ''; }
  const gpuStr = String(gpu).slice(0, 120), gpuShort = shortGpuLabel(gpuStr);
  const scrMax = scr ? Math.max(scr.width || 0, scr.height || 0) : 0;
  const model = inferDeviceModelHint({ model: parsed.model, os: parsed.os, ua, gpuStr, w, h, scrMax });
  return {
    deviceClass, gpuClass: deviceClass, formFactor, os: parsed.os, browser: parsed.browser, model,
    autoName: [model || parsed.os, parsed.browser, gpuShort].filter(Boolean).join(' · ').slice(0, 96),
    ua: ua.slice(0, 220), ...deviceViewport(win), touch, gpu: gpuStr, gpuRenderer: gpuStr, gpuLabel: gpuShort,
  };
}

export function normalizeViewSnapshot(rawView) {
  const v = rawView || {};
  return {
    sig: typeof v.sig === 'string' ? v.sig : '', kind: v.kind || '', print: v.print || '', chart: v.chart || '',
    surfaceView: typeof v.surfaceView === 'string' ? v.surfaceView : '',
    mode: v.mode || '', jetsLook: v.jetsLook || '', zoom: Number.isFinite(v.zoom) ? +v.zoom.toFixed(2) : 1,
    tier: Number.isFinite(v.tier) ? v.tier : 0, toy: !!v.toy, decomposing: !!v.decomposing, playing: !!v.playing,
    url: typeof v.url === 'string' ? v.url.slice(0, 480) : '',
  };
}

// Wheel paths are [ms since the first dispatch, deltaX, deltaY] in the step's
// original deltaMode. Keep both ends. Combine near neighbours in the middle,
// preferring to leave changes of direction intact even in long momentum tails.
// A long swipe may use the whole episode allowance. Episode 18659 fit
// (134 + 27 + 22) but the old per-gesture cap merged 70 dispatches.
export const MAX_WHEEL_SAMPLES = 224;
const wheelDelta = v => Math.round(100 * v) / 100 || 0;
function mergeWheelPair(path) {
  let best = Infinity, at = 1;
  for (let i = 1; i < path.length - 2; i++) {
    const a = path[i], b = path[i + 1];
    const reversal = a[1] * b[1] < 0 || a[2] * b[2] < 0;
    const span = b[0] - path[i - 1][0] + (reversal ? 1e6 : 0);
    if (span < best) { best = span; at = i; }
  }
  const a = path[at], b = path[at + 1];
  b[1] = wheelDelta(a[1] + b[1]);
  b[2] = wheelDelta(a[2] + b[2]);
  path.splice(at, 1);
}

export function addWheelSample(b, when, dx, dy) {
  // Difference rounded cumulative values so fractional inputs neither vanish
  // nor accumulate a rounding bias. No clock readings or DOM reads here.
  const x = b.dx + dx, y = b.dy + dy;
  b.wheelPath.push([Math.round(when - b.t0),
    (Math.round(x * 100) - Math.round(b.dx * 100)) / 100 || 0,
    (Math.round(y * 100) - Math.round(b.dy * 100)) / 100 || 0]);
  if (b.wheelPath.length > MAX_WHEEL_SAMPLES) mergeWheelPair(b.wheelPath);
  b.events++;
  b.dx = x; b.dy = y;
}

// At most 224 triples across the episode (under 8.5 KiB including all
// 48 pairs of field names, usually much smaller). Short paths stay intact.
export function limitWheelPaths(trace) {
  const steps = trace.filter(s => s.wheelPath);
  let count = steps.reduce((n, s) => n + s.wheelPath.length, 0);
  while (count > MAX_WHEEL_SAMPLES) {
    const longest = steps.reduce((a, b) => a.wheelPath.length >= b.wheelPath.length ? a : b);
    if (longest.wheelPath.length < 4) break;
    mergeWheelPair(longest.wheelPath);
    longest.wheelTruncated = true;
    count--;
  }
}

export function formatWheelStep(b, episodeStartMs) {
  const step = {
    op: b.op, t: wholeMs(b.t0 - episodeStartMs), dt: wholeMs(b.lastAt - b.t0),
    dx: wheelDelta(b.dx), dy: wheelDelta(b.dy), x: round3(b.x), y: round3(b.y),
  };
  if (b.target && b.target !== 'pattern') step.target = b.target;
  if (b.wheelKind) step.kind = String(b.wheelKind).slice(0, 16);
  if (b.routed) step.routed = String(b.routed).slice(0, 16);
  if (Number.isFinite(b.deltaMode) && b.deltaMode > 0) step.deltaMode = Math.round(b.deltaMode);
  if (Number.isFinite(b.maxDeltaPx) && b.maxDeltaPx > 0) step.maxDeltaPx = round1(b.maxDeltaPx);
  if (Number.isFinite(b.events) && b.events > 0) step.events = Math.round(b.events);
  if (Number.isFinite(b.maxGapMs) && round1(b.maxGapMs) > 0) {
    step.maxGapMs = round1(b.maxGapMs);
    if (Number.isFinite(b.gapAtMs)) step.gapAtMs = Math.round(b.gapAtMs);
    if (Number.isFinite(b.gapEventMs) && Number.isFinite(b.gapDispatchMs)) {
      step.gapEventMs = round1(b.gapEventMs);
      step.gapDispatchMs = round1(b.gapDispatchMs);
    }
  }
  const firstDraw = round1OrNull(b.firstFrameMs);
  if (firstDraw !== null) {
    step.firstFrameMs = firstDraw;
    step.firstEventDrawMs = firstDraw;
  } else {
    step.firstFrameMs = null;
    step.firstEventDrawMs = null;
    if (b.firstDrawMissingReason) step.firstDrawMissingReason = String(b.firstDrawMissingReason).slice(0, 40);
  }
  const lastDraw = round1OrNull(b.lastEventDrawMs);
  if (lastDraw !== null || b.events > 1) step.lastEventDrawMs = lastDraw;
  const firstDrawLast = round1OrNull(b.firstDrawLastEventMs);
  if (firstDrawLast !== null && b.events > 1) step.firstDrawLastEventMs = firstDrawLast;
  const handoffMs = round1OrNull(b.inputToHandoffMs);
  if (handoffMs !== null) step.inputToHandoffMs = handoffMs;
  const shownMs = round1OrNull(b.inputToShownMs);
  if (shownMs !== null) step.inputToShownMs = shownMs;
  if (Number.isFinite(b.startZoom) && Number.isFinite(b.endZoom) && Math.abs(b.endZoom - b.startZoom) > 1e-3) {
    step.from = round2(b.startZoom); step.to = round2(b.endZoom);
  }
  if (Number.isFinite(b.ghostMax) && b.ghostMax > 0) step.ghostMax = round3(b.ghostMax);
  if (Number.isFinite(b.ghostFrames) && b.ghostFrames > 0) step.ghostFrames = Math.round(b.ghostFrames);
  if (b.wheelPath?.length > 1) {
    step.wheelPath = b.wheelPath;
    if (step.events > step.wheelPath.length) step.wheelTruncated = true;
  }
  return step;
}

export function formatUiEventStep(op, detail, tNow, episodeStartMs) {
  const step = { op: String(op || 'event').slice(0, 32), t: wholeMs(tNow - episodeStartMs), dt: Number.isFinite(detail?.dt) ? wholeMs(detail.dt) : 0 };
  if (detail && typeof detail === 'object') {
    for (const k of ['id', 'label', 'control', 'reason', 'sig', 'note', 'kind', 'routed', 'bag', 'param', 'cutId', 'ink', 'chart', 'print']) {
      if (detail[k] != null && detail[k] !== '') step[k] = String(detail[k]).slice(0, 64);
    }
    for (const k of ['from', 'to']) {
      // Time + Color uses the empty string for a deliberate clear. A cut
      // permutation can itself be valid, so never record just its prefix.
      if (op === 'jetStyle') {
        const token = jetStyleToken(detail[k]);
        if (token) step[k] = token;
        continue;
      }
      if (op === 'tc') {
        if (typeof detail[k] === 'string' && detail[k].length < 48) step[k] = detail[k];
        continue;
      }
      if (detail[k] != null && detail[k] !== '') step[k] = typeof detail[k] === 'number' ? round3(detail[k]) : String(detail[k]).slice(0, 48);
    }
    for (const k of ['dir', 'v', 'ms', 'brushPx', 'x', 'y', 'firstFrameMs', 'events', 'maxGapMs', 'frames', 'actualMs', 'half1MaxDtMs', 'half2MaxDtMs', 'half2Frames', 'blurChanges', 'dirDeg', 'prevDirDeg', 'nextDirDeg', 'deltaDeg', 'tabReturnMs']) {
      if (detail[k] != null && Number.isFinite(Number(detail[k]))) step[k] = round3(Number(detail[k]));
    }
    for (const k of ['dearTripped', 'timedOut']) if (detail[k] !== undefined) step[k] = !!detail[k];
  }
  return step;
}

export const formatSlideStep = (b, episodeStartMs) => ({
  op: 'slide', t: wholeMs(b.t0 - episodeStartMs), dt: wholeMs(b.lastAt - b.t0),
  cutId: b.cutId, param: b.param, from: round3(b.from), to: round3(b.to),
});

const historyTags = {
  pane: ['pattern', 'surface'], edge: ['top', 'bottom', 'left', 'right'],
  source: ['viewport', 'stage', 'canvas', 'surface', 'wheel', 'drag', 'pointer', 'touch', 'play', 'generators'],
  direction: ['jump', 'drop', 'restore', 'gap', 'overflow'], channel: ['layout', 'image', 'color'],
  mode: ['play', 'drag', 'coast', 'swipe', 'glide', 'wheel', 'zoom', 'pinch', 'pan', 'paint', 'slide', 'surface-turn'],
};

function compactSamples(events, cap) {
  const valid = events.filter(a => typeof a?.kind === 'string' && /^[a-z0-9_-]{1,64}$/i.test(a.kind));
  let samples = sampleKinds(valid, cap);
  // Later timing warnings must not erase the only picture alert.
  if (valid.length > cap && !samples.some(isPictureAlert)) {
    const first = valid.find(isPictureAlert);
    if (first) samples = [first, ...samples.slice(1)];
  }
  return samples.map(compactAnomaly);
}

function compactAnomaly(a) {
  const item = { kind: a.kind };
  if (['low', 'medium', 'high', 'critical'].includes(a.severity)) item.severity = a.severity;
  if (Number.isFinite(a.tRelMs)) item.tRelMs = a.tRelMs;
  if (a.kind?.endsWith('-ghosting')) {
    for (const key of ['ghostMax', 'stepPx', 'blurSteps', 'blurTaps', 'blurPasses', 'tentTravel', 'prevTravel', 'leakScore']) {
      if (Number.isFinite(a[key])) item[key] = a[key];
    }
  } else if (a.kind === 'edge-color-band') {
    // Match the collector's bounds even when re-saving a previous visit.
    if (['top', 'bottom', 'left', 'right'].includes(a.edge)) item.edge = a.edge;
    for (const key of ['flipCssPx', 'excessCssPx', 'travelCssPx']) {
      if (Number.isFinite(a[key]) && a[key] >= 0 && a[key] <= 1000000) item[key] = round3(a[key]);
    }
    if (item.excessCssPx > item.flipCssPx) delete item.excessCssPx;
    if (Number.isFinite(a.flipShare) && a.flipShare >= 0 && a.flipShare <= 1) item.flipShare = round3(a.flipShare);
  } else {
    for (const [k, values] of Object.entries(historyTags)) if (values.includes(a[k])) item[k] = a[k];
    for (const k of HISTORY_NUMBERS) {
      if (Number.isFinite(a[k]) && Math.abs(a[k]) <= 1e6) item[k] = round3(a[k]);
    }
    for (const k of ['flicker', 'headingJump', 'freezeJump', 'impulseJump', 'sawtooth'])
      if (typeof a[k] === 'boolean') item[k] = a[k];
  }
  return item;
}

export function compactReportForStorage(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  const d = entry.diagnostics ?? entry;
  return {
    ...(entry.episodeId ? { episodeId: entry.episodeId } : {}),
    ...(entry.producer ? { producer: entry.producer } : {}),
    ...(entry.metricVersion ? { metricVersion: entry.metricVersion } : {}),
    ts: entry.ts, durationMs: entry.durationMs, reason: entry.reason, sig: entry.sig, kind: entry.kind,
    print: entry.print, chart: entry.chart, mode: entry.mode, jetsLook: entry.jetsLook, zoom: entry.zoom,
    tier: entry.tier, tierMin: entry.tierMin ?? entry.tier ?? 0, tierMax: entry.tierMax ?? entry.tier ?? 0,
    tierChanges: entry.tierChanges ?? 0, frames: entry.frames, skips: entry.skips, totalSkips: entry.totalSkips,
    ...(Number.isFinite(entry.lostRefreshes) ? { lostRefreshes: entry.lostRefreshes } : {}),
    pops: entry.pops ?? 0, totalPops: entry.totalPops ?? 0, ...(entry.popRule ? { popRule: entry.popRule } : {}), maxPopScore: entry.maxPopScore ?? 0,
    fidPpt: entry.fidPpt ?? null,
    by: entry.by, fps: entry.fps, hz: entry.hz, slowFrames: entry.slowFrames,
    ...(entry.stood ? { skipRule: entry.skipRule, skipRuns: entry.skipRuns, lostPictures: entry.lostPictures, fpsMotion: entry.fpsMotion, stood: entry.stood } : {}),
    ...Object.fromEntries([...UNCOUNTED, 'pictureMs'].filter((key) => Number.isFinite(entry[key])).map((key) => [key, entry[key]])),
    handoverUsualMs: entry.handoverUsualMs, handoverMaxMs: entry.handoverMaxMs, maxHandoverMs: entry.maxHandoverMs,
    frameWorkUsualMs: entry.frameWorkUsualMs, frameWorkMaxMs: entry.frameWorkMaxMs, primaryAction: entry.primaryAction,
    actions: Array.isArray(entry.actions) ? entry.actions.slice(0, 6) : [],
    causes: entry.causes || {}, slowNotes: Array.isArray(entry.slowNotes) ? entry.slowNotes.slice(0, 3) : [],
    ...(entry.buildId ? { buildId: entry.buildId } : {}),
    ...(entry.buildTs ? { buildTs: entry.buildTs } : {}),
    ...(entry.buildMark ? { buildMark: entry.buildMark } : {}),
    ...historyReadings(entry),
    ...(Number.isSafeInteger(entry.imageSamples) && {
      imageSamples: entry.imageSamples, imageSource: entry.imageSource,
      ...(entry.imageSamples > 0 && { imgSharpness: entry.imgSharpness, centerBlurRatio: entry.centerBlurRatio,
        lumaMean: entry.lumaMean, lumaStd: entry.lumaStd, blackFrac: entry.blackFrac }),
    }),
    ...(entry.gpuMetrics ? { gpuMetrics: entry.gpuMetrics } : {}),
    ...(Number.isFinite(entry.effectiveFps) ? { effectiveFps: round1(entry.effectiveFps) } : {}),
    ...(Number.isFinite(entry.staleFrames) ? { staleFrames: Math.round(entry.staleFrames) } : {}),
    ...(Number.isFinite(entry.cadenceFrames) ? { cadenceFrames: Math.round(entry.cadenceFrames) } : {}),
    ...(entry.cadenceDrop ? { cadenceDrop: true } : {}),
    ...(d.skipBreakdown ? { skipBreakdown: d.skipBreakdown } : {}), ...(d.causeRule ? { causeRule: d.causeRule } : {}),
    ...(Array.isArray(entry.anomalies) && entry.anomalies.length ? { anomalies: compactSamples(entry.anomalies, 8) } : {}),
    ...(Array.isArray(entry.popEvents) && entry.popEvents.length ? { popEvents: compactSamples(entry.popEvents, 4) } : {}),
    device: entry.device ? { deviceClass: entry.device.deviceClass || 'unknown', ...(entry.device.gpuClass ? { gpuClass: entry.device.gpuClass } : {}) } : { deviceClass: 'unknown' },
  };
}

// (`fields` is the print that the page calls Waves; `waves` is the Ripples)
const AMBIENT_PRINT_RE = /^(?:fluid|jets|fields|waves|geodesics)$/i;

export function resolvePrimaryAction({
  actions = [], swipes = [], view = null, framePhase = null, fid = null, prevView = null, frames = 0, reason = '',
} = {}) {
  if (Array.isArray(actions) && actions.length > 0 && actions[0]) return String(actions[0]);
  if (view?.playing || framePhase?.phase === 'play') return 'play';
  const ph = String(framePhase?.phase || '');
  if (ph === 'swipe' || ph === 'coast' || ph === 'glide') return 'coast';
  if (ph === 'drag' || ph === 'paint' || ph === 'zoom' || ph === 'slide') return ph;
  if (ph === 'surface') return 'surface-turn';
  if (Array.isArray(swipes) && swipes.length > 0) {
    const lastSw = swipes[swipes.length - 1];
    if (lastSw?.coastMs > 0 && !lastSw.op) return 'coast';
    if (lastSw?.op) return String(lastSw.op);
  }
  const fidSrc = String(fid?.source || '');
  if (frames > 0 && (ph === 'fluid' || AMBIENT_PRINT_RE.test(String(view?.print || '')) || fidSrc.startsWith('fluid') || /^(?:fields|waves)$/.test(fidSrc))) {
    return 'ambient';
  }
  if (!prevView && (reason === 'visit' || reason === 'init')) return 'load';
  return frames > 0 ? 'view' : (!prevView ? 'load' : 'view');
}

export function formatTopStages(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const entries = Array.isArray(raw)
    ? raw.filter((item) => item?.name).map((item) => [item.name, item])
    : Object.entries(raw);
  const list = [];
  for (const [name, st] of entries) {
    if (!st || typeof st !== 'object') continue;
    const meanMs = round2(st.mean ?? st.meanMs ?? 0), p95Ms = round2(st.p95 ?? st.p95Ms ?? 0), maxMs = round2(st.max ?? st.maxMs ?? 0);
    if (Math.max(meanMs, p95Ms, maxMs) >= 0.3) list.push({ name: String(name).slice(0, 48), meanMs, p95Ms, maxMs });
  }
  if (list.length === 0) {
    for (const [name, st] of entries) {
      if (!st || typeof st !== 'object') continue;
      const rawMean = Number(st.mean ?? st.meanMs ?? 0), rawP95 = Number(st.p95 ?? st.p95Ms ?? 0), rawMax = Number(st.max ?? st.maxMs ?? 0);
      const count = Number(st.n ?? st.count ?? 0);
      if (Math.max(rawMean, rawP95, rawMax) > 0 || count > 0) {
        list.push({
          name: String(name).slice(0, 48),
          meanMs: round3(Math.max(0, rawMean)),
          p95Ms: round3(Math.max(0, rawP95)),
          maxMs: round3(Math.max(0, rawMax)),
        });
      }
    }
  }
  list.sort((a, b) => (b.p95Ms - a.p95Ms) || (b.maxMs - a.maxMs) || (b.meanMs - a.meanMs));
  return list.slice(0, MAX_TOP_STAGES);
}

export function swipeDirFromDelta(dx, dy) {
  const adx = Math.abs(dx), ady = Math.abs(dy);
  return ady >= 2 * adx ? 'vert' : (adx >= 2 * ady ? 'horiz' : 'diag');
}

export function relMsFromEventTime(rawT, episodeStartMs, episodeStartPerfMs) {
  const evAt = Number(rawT);
  if (!Number.isFinite(evAt) || evAt <= 0) return 0;
  return wholeMs(evAt - (evAt > 1e12 ? episodeStartMs : episodeStartPerfMs));
}

/** What came since a contact began, by the meter's cursor `cur`, or by its whole state `st` where there is none. */
export function countsSince(start, cur, st, fid, tierEvents) {
  const now = cur || st, anew = cur && newSeries(cur.generation, start.startSyncGen);
  const frames = now ? (Number(now.frames) || 0) : start.startFrames, skips = now ? (Number(now.skips) || 0) : start.startSkips;
  return {
    frames: Math.max(0, anew ? frames : frames - start.startFrames),
    skips: Math.max(0, anew ? skips : skips - start.startSkips),
    pops: Math.max(0, (fid ? (Number(fid.pops) || 0) : start.startPops) - start.startPops),
    tierChanges: Math.max(0, tierEvents - start.startTierEventsIdx),
  };
}

/** The latest that a picture was handed over since a contact began: by the log, or by the meter's worst where that has grown. */
export function latestHandover(st, start, frames, episodeStartMs, episodeStartPerfMs) {
  let latest = 0;
  for (const ev of (Array.isArray(st?.events) ? st.events : [])) {
    if (ev && relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs) >= start.startRelMs) {
      const hm = Number(ev.handedMs ?? ev.handoverMs ?? ev.lateMs ?? ev.ms ?? 0);
      if (Number.isFinite(hm) && hm > latest) latest = hm;
    }
  }
  const worst = frames > 0 ? Number(handoverOf(st)?.worst ?? 0) : 0;
  return Number.isFinite(worst) && worst > start.startHandoverWorst && worst > latest ? worst : latest;
}

export function formatSwipeEntry(sw, {
  frames, skips, pops, tierChanges, coastMs, handedMaxMs, surrogate,
  firstFrameMs, inputToHandoffMs, inputToShownMs, firstDrawMissingReason, cancelled = false,
}) {
  const drawMs = round1OrNull(firstFrameMs);
  return {
    op: sw.op, target: sw.target, t: sw.t, dt: sw.dt, coastMs,
    x0: sw.x0, y0: sw.y0, x1: sw.x1, y1: sw.y1, dist: sw.dist, pathLen: sw.pathLen, straightness: sw.straightness,
    angleDeg: sw.angleDeg, dir: sw.dir, flick: sw.flick, ptr: sw.ptr, fingers: sw.fingers,
    vMean: sw.vMean, vRelease: sw.vRelease, vPeakPx: sw.vPeakPx, stepMaxPx: sw.stepMaxPx,
    frames, skips, pops, tierChanges, ghostMax: round3(sw.ghostMax),
    ghostFrames: wholeCount(sw.ghostFrames),
    firstFrameMs: drawMs,
    inputToDrawMs: drawMs,
    inputToHandoffMs: round1OrNull(inputToHandoffMs),
    inputToShownMs: round1OrNull(inputToShownMs),
    ...(drawMs === null && firstDrawMissingReason ? { firstDrawMissingReason: String(firstDrawMissingReason).slice(0, 40) } : {}),
    ...(cancelled ? { cancelled: true } : {}),
    handedMaxMs: round2(handedMaxMs), surrogate,
  };
}

export function formatTierEventEntry(ev, fid, toT, fromT, tNow, episodeStartMs) {
  const detailParts = [];
  if (ev.fromPx && ev.toPx) detailParts.push(`${ev.fromPx}->${ev.toPx}`);
  else if (ev.fromRes && ev.toRes) detailParts.push(`${ev.fromRes}->${ev.toRes}`);
  else if (ev.fromDrs !== undefined && ev.toDrs !== undefined) detailParts.push(`drs ${ev.fromDrs}->${ev.toDrs}`);
  else if (ev.fromFilter && ev.toFilter && ev.fromFilter !== ev.toFilter) detailParts.push(`${ev.fromFilter}->${ev.toFilter}`);
  else if (ev.prevBlend !== undefined) detailParts.push(`blend=${ev.prevBlend}`);
  return {
    tRelMs: wholeMs(tNow - episodeStartMs), ts: tNow,
    kind: String(ev.kind || 'tier').slice(0, 32), fromTier: fromT, toTier: Number.isFinite(toT) ? toT : null,
    reason: String(ev.reason || '').slice(0, 48), mode: String(ev.mode || '').slice(0, 24),
    detail: detailParts.join(' ').slice(0, 64),
    dyeRes: wholeOr0(fid?.dyeRes),
    drsScale: fid && Number.isFinite(fid.drsScale) ? round2(fid.drsScale) : 1,
    canvasPx: fid && fid.canvasW > 0 && fid.canvasH > 0 ? `${fid.canvasW}x${fid.canvasH}` : '',
    childActive: !!(fid && fid.childActive),
  };
}

export function createSlowNotesCollector(maxNotes = MAX_SLOW_NOTES) {
  const slowNotes = [], slowNotesSet = new Set();
  return {
    slowNotes,
    addSlowNote(raw) {
      const s = String(raw || '').trim().slice(0, 96);
      if (!s || slowNotesSet.has(s) || slowNotes.length >= maxNotes) return;
      slowNotesSet.add(s); slowNotes.push(s);
    },
  };
}

function firstFinite(...vals) {
  for (const v of vals) if (readsAsNumber(v)) return Number(v);
  return NaN;
}

// The timer is optional. A fence-only painter returns null, and the
// monitored timer starts at 0 before its first result has arrived.
export function gpuTimerMs(gm) {
  if (!gm || gm.timerSupported === false || gm.gpuSampleSeq === 0 ||
      (gm.gpuSampleSource && gm.source && gm.gpuSampleSource !== gm.source)) return undefined;
  const v = gm.gpuMs;
  if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

// Keep raw readings for episode statistics, but do not cite a duration
// that exceeds the query's entire lifetime as evidence for a screen hold.
export function gpuSkipTimerMs(gm) {
  return gm?.gpuSampleOverWall ? undefined : gpuTimerMs(gm);
}

function firstBool(sources, keys) {
  for (const src of sources) {
    if (!src) continue;
    for (const k of keys) if (src[k] !== undefined) return !!src[k];
  }
  return undefined;
}

function matchesSlowFrame(ev, newSlowFrames, episodeStartMs, episodeStartPerfMs) {
  if (ev.cause && String(ev.cause).includes('; ')) return true;
  if (!Array.isArray(newSlowFrames) || newSlowFrames.length === 0) return false;
  const evFirst = typeof ev.first === 'number' ? ev.first : null, evLast = typeof ev.last === 'number' ? ev.last : evFirst;
  const evRel = ev.at !== undefined ? relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs) : null;
  for (const sf of newSlowFrames) {
    if (!sf) continue;
    if (evFirst !== null && typeof sf.frame === 'number') { if (sf.frame >= evFirst - 2 && sf.frame <= evLast + 2) return true; }
    else if (evRel !== null && sf.at !== undefined && Math.abs(relMsFromEventTime(sf.at, episodeStartMs, episodeStartPerfMs) - evRel) <= 50) return true;
  }
  return false;
}

const COUNTS_NONE = Object.freeze({ lost: 0, runs: 0, ms: 0, by: Object.freeze([0, 0, 0, 0, 0]) });

/**
 * What an episode's number of skips rests on (skip-account.js), so that it can be checked later against its frames a
 * second: "It's showing 53 frames per second, but nothing is skipping, so I think the telemetry is wrong" (Fri 11 Dec
 * 2026, 22:04), and the episode of that minute could not say which of the two was. `st` is the meter's state now,
 * `before` what this function gave as `counts` for the report before it (null: from nothing). It says:
 *   skipRule      what `skips` counts: 2, one picture's time of lost refreshes. An episode without it counts by the
 *                 older rule, a run of late frames, which goes on beside it as `skipRuns`
 *   lostPictures  the pictures' times lost, with their parts (one refresh of 120 Hz is half a picture): `skips` is these,
 *                 each part that began a skip taken as a whole one
 *   stood         how long each picture stood: `by` the numbers that stood no step, 1, 2, 3, 4 and more, where `hz`
 *                 steps make a second (a refresh at 120 Hz, half of one at 60), and `ms` the time of them all. In that
 *                 time 60 * ms / 1000 pictures were due; those that stood a step or more came; the rest are the lost ones
 *   fpsMotion     those that came, a second of that time: 60 less the pictures lost in a second
 * `note` is the same in one line, where a picture stood otherwise than its time: a collector that knows none of these
 * fields keeps its notes.
 */
export function formatSkipAccount(st, before = null, deltaFrames = null) {
  const by = Array.isArray(st?.stood?.by) ? st.stood.by.slice(0, 5).map(wholeCount) : null;
  if (!by) return { fields: {}, note: '', counts: before };
  const counts = { lost: Number(st.lostPictures) || 0, runs: Number(st.skipRuns) || 0, ms: Number(st.stood.ms) || 0, by };
  // (the meter began again since: from nothing)
  const from = before && counts.ms >= before.ms && by.every((k, i) => k >= before.by[i]) ? before : COUNTS_NONE;
  const lost = round2(Math.max(0, counts.lost - from.lost)), runs = Math.max(0, counts.runs - from.runs), ms = Math.round(counts.ms - from.ms);
  const stood = by.map((k, i) => k - from.by[i]), came = stood[1] + stood[2] + stood[3] + stood[4], hz = Math.round(Number(st.stood.hz) || 0);
  const table = stood.map((k, i) => (k > 0 ? `${i}${i === 4 ? '+' : ''}:${k}` : '')).filter(Boolean).join(' ');
  return {
    fields: {
      skipRule: Math.round(Number(st.skipRule) || 2), skipRuns: runs, lostPictures: lost,
      fpsMotion: (deltaFrames === 0 || ms <= 0) ? null : round1((1000 * came) / ms),
      stood: { hz, by: stood, ms, ...(st.stood.probe && { probe: st.stood.probe }) },
    },
    note: lost > 0 || runs > 0 ? `stood (steps of ${hz} a second) ${table || 'none'}; lost ${round1(lost)}; runs ${runs}`.slice(0, 96) : '',
    counts,
  };
}

/**
 * What the page stood for, of the questions that it had to its graphics card (card-line.js, takeWaits): the longest three since the last report, each with its question, how long, and when, in seconds after the visit's first picture; and the longest one before that. A line among the notes, which
 * the collector keeps as they are. The stands of a visit on his Pixel 10 said how long the page's script was at a picture, and not what it was waiting for: that took a day to find (Wed 30 Dec 2026).
 *   linked, uniforms, block   of a program, whether it linked and what it has    target   whether the card can draw into one    size   a canvas is given another size    limit, error, read   a limit of the card, an error, pixels
 */
export function formatCardWaits(waits) {
  const told = (Array.isArray(waits) ? waits : []).filter((w) => w?.ms > 0).map(({ what, at, ms }) => `${String(what).slice(0, 8)} ${Math.round(ms)} ms${Number.isFinite(at) ? ` at ${(at / 1000).toFixed(2)}` : ' as it opened'}`);
  return told.length ? `stood for its card: ${told.join(', ')}`.slice(0, 120) : '';
}

const UNCOUNTED = ['onsetPictures', 'freezePictures', 'coveredPictures', 'missedPictures'];
/**
 * What no count of skips holds, in the same pictures' times and each a number of its own, so that an episode can be added
 * up: `lostPictures`, the first two of these and the fourth are all that a person could have seen go. (Until Wed 23 Dec 2026 they stood
 * in it as the worst of them and one by one: a week's freezes were 5,500 pictures, and no total had them.)
 *   onsetPictures     lost among the first pictures of its motions (`onsetSkips` is how many of those came late)
 *   freezePictures    lost in its stops of more than a second
 *   coveredPictures   not drawn for a window that another one covered: nobody lost those (covered-clock.js). In the builds of 2026 they stood in
 *                     `lostPictures` where the window came free again within a second, so a build of before is set beside a newer one by the two added up
 *   missedPictures    of a print that goes on by itself, those that nobody asked for: its pane stood in a sixtieth of a second, and nothing said why (vsync.js, owes)
 *   pictureMs         the time that a picture has: a sixtieth of a second, or what the screen can do (clock-rate.js)
 * `before` is what this gave as `counts` for the report before (null: from nothing), and `note` the same in one line, where
 * there is something to say: a collector that knows none of these fields keeps its notes.
 */
export function formatUncounted(st, before = null) {
  const fields = {}, counts = {};
  for (const key of UNCOUNTED) if (Number.isFinite(st?.[key])) {
    counts[key] = st[key];
    fields[key] = round2(grownBy(st[key], before?.[key] ?? 0));
  }
  const { onsetPictures: first = 0, freezePictures: frozen = 0, coveredPictures: covered = 0, missedPictures: missed = 0 } = fields, said = first + frozen + covered + missed >= 0.05;
  if (Number.isFinite(st?.onsetPictures) && st.fpsFull > 0) fields.pictureMs = round2(1000 / st.fpsFull);
  return {
    fields, counts,
    note: said ? `in no count: ${[[first, 'lost in first pictures'], [frozen, 'in freezes'], [covered, 'not drawn while covered'], [missed, 'nobody asked for']].filter(([k]) => k >= 0.05).map(([k, what]) => `${round1(k)} ${what}`).join(', ')}` : '',
  };
}

/**
 * How the skips of `skipBreakdown` are laid to their causes. 2, since January 2027: by the late picture's own numbers, where the monitor has them (late-picture.js).
 * An episode that does not say goes by the first rule, which gave the script every loss with a slow frame near it: the two are not to be set side by side.
 *   the script's   from 8 ms of the page's own work for it on, before, in and after its draw; and where its frame came late, as WebKit's does behind a draw that is too long, from half of that time on
 *   the card's     where it was behind (isBehind) as the picture was begun, or took longer than a picture's time by its own word; and in WebKit where the frame had waited for it (`hasWaited`: vsync.js, waitedForCard)
 *   nobody knows   the rest, one that was handed over in time and shown late among them: not the screen's, for that is laid to the compositor of a Mac (load-context.js, screensOwn). And whatever came late in the last second before a phone put the
 *                  page away: Android slows a page down for half a second and more before it says so, and what takes 2 ms on his took 25 and 68 there
 */
export const CAUSE_RULE = 2;
const OWN_MS = 8, LEAVING_MS = 1000;
/** The card's line was longer than usual by half a picture's time. Usual is one picture at the least, for a card may take all of a picture's time and be in time with each; and two at the most, for one that is always further behind is late with each. */
const isBehind = ({ gpuMs, gpuQueueMs, usualQueueMs = 2 * SIXTIETH }) => gpuMs > SIXTIETH || gpuQueueMs >= Math.min(2, Math.max(1, usualQueueMs / SIXTIETH)) * SIXTIETH + SIXTIETH / 2;

/** Its frame came late, and the page's own work had held it for half of that time at the least. */
const hasHeld = ({ ownMs, clockMs, clockTiming }) => ownMs > 0 && 2 * ownMs >= clockMs - clockTiming?.beatMs;

export function formatSkipEventsBatch(newEvents, newSlowFrames, by, episodeStartMs, episodeStartPerfMs, addSlowNote, opts = {}) {
  const causes = {}, skipBreakdown = makeEmptyBreakdown(), skipEvents = [];
  let maxHandoverMs = 0, maxShownLateMs = 0, maxSlowFrameMs = 0, lostRefreshes = 0;
  let schedLagCount = 0, schedLagMaxMs = 0;
  const schedEventTimes = [];
  const ctxMap = opts?.skipContextMap instanceof Map ? opts.skipContextMap : null;
  const fallbackGpu = opts?.fallbackGpu || null;

  for (let i = 0; i < newEvents.length; i++) {
    const ev = newEvents[i];
    if (!ev) continue;
    // (`n`: the skips that began in this entry of the log; none where it filled up the one before it)
    const causeKey = normalizeCause(ev, by), weight = ev.n === undefined ? 1 : Math.max(0, Number(ev.n) || 0);
    if (weight > 0) causes[causeKey] = (causes[causeKey] || 0) + weight;
    const refCount = Math.max(0, Number(ev.refreshes ?? (ev.n !== undefined ? ev.n : 1)) || 0);
    lostRefreshes += refCount;
    const hm = positiveOr0(firstFinite(ev.handedMs, ev.handoverMs, ev.lateMs, ev.ms));
    if (hm > maxHandoverMs) maxHandoverMs = hm;
    const sm = positiveOr0(firstFinite(ev.shownMs));
    if (sm > maxShownLateMs) maxShownLateMs = sm;
    const cm = positiveOr0(firstFinite(ev.clockMs));
    const wmVal = positiveOr0(firstFinite(ev.workMs));
    const bmVal = positiveOr0(firstFinite(ev.budgetMs, ev.want));
    if (ev.cause) { const semi = String(ev.cause).indexOf('; '); if (semi >= 0) addSlowNote(String(ev.cause).slice(semi + 2)); }

    const evCtx = ctxMap ? ((typeof ev.id === 'number' && ev.id > 0 ? ctxMap.get(`id:${ev.id}`) : null) || (typeof ev.first === 'number' ? ctxMap.get(ev.first) : null) || ctxMap.get(ev) || null) : null;
    // Only facts captured at the skip can identify the work involved.
    // The end-of-episode phase and whole-episode totals stay on the episode.
    const phaseRaw = ev.phase || evCtx?.phase || '';
    const phase = phaseRaw ? String(phaseRaw).slice(0, 24) : '';
    // (its own numbers, where the monitor has them. `evCtx` is of the picture in which the loss was told: three or four later where the browser tells)
    const own = ev.ownMs >= 0, madeIn = (key, ofFrame) => { const told = firstBool([ev, evCtx], [key, ofFrame]); return own && told && !ev[key] ? false : told; };
    const jsMs = own ? ev.ownMs : firstFinite(ev.jsMs, evCtx?.jsMs);
    const stageRaw = ev.stage || evCtx?.stage || '';
    const stage = stageRaw ? String(stageRaw).slice(0, 48) : '';
    const eventMs = gpuSkipTimerMs(ev);
    // A snapshot taken when closing the episode can be seconds later.
    // Preserve its provenance and never use it to explain an earlier hold.
    const gpuMs = eventMs ?? gpuSkipTimerMs(evCtx || fallbackGpu);
    const gpuMsSource = eventMs !== undefined ? 'event' : evCtx ? 'frame' : 'snapshot';
    const queueMs = firstFinite(ev.gpuQueueMs);
    const fboPasses = firstFinite(ev.fboPasses, evCtx?.fboPasses);
    const compiled = madeIn('compiled', 'compiledThisFrame'), fboAlloc = madeIn('fboAlloc', 'fboAllocThisFrame');
    const resChanged = firstBool([ev, evCtx], ['resChanged']);
    const tier = firstFinite(ev.tier, evCtx?.tier);

    const kindsArr = Array.isArray(ev.kinds) ? ev.kinds : null;
    const isScreen = causeKey === 'screen' || (!!kindsArr?.includes('screen') && causeKey !== 'work-overrun' && causeKey !== 'handover' && causeKey !== 'clock' && causeKey !== 'gpu' && causeKey !== 'drag-cadence');
    const isGpu = (causeKey === 'gpu' || !!kindsArr?.includes('gpu')) && ev.isCards !== false;      // (false: its picture had only been begun so late, the card itself says: card-pace.js)
    const isWork = causeKey === 'work-overrun' || !!kindsArr?.includes('work') || !!kindsArr?.includes('work-overrun');
    // Clock gaps are known at the beginning of the new draw. Its eventual work,
    // a nearby slow draw or a recent GPU timer cannot explain the gap by itself.
    const clockOnly = causeKey === 'clock' && !isGpu && !isWork;
    const slowMatch = !own && !clockOnly && matchesSlowFrame(ev, newSlowFrames, episodeStartMs, episodeStartPerfMs);
    const isHeldOrLate = causeKey === 'shown-held' || causeKey === 'shown-lost' || causeKey === 'handover' || causeKey === 'clock'
      || !!kindsArr?.some((k) => k === 'held' || k === 'late');
    const isCadence = causeKey === 'drag-cadence' || causeKey.endsWith('-cadence') || (!isScreen && !isGpu && !isWork && !isHeldOrLate && !!kindsArr?.includes('cadence'));

    const hasMeasuredGpu = (gpuMsSource !== 'snapshot' && gpuMs > 0) || queueMs > 0;
    const rafLag = hm > 0 && Number.isFinite(ev.rafLagMs) && ev.rafLagMs >= 0 && ev.rafLagMs <= hm ? ev.rafLagMs : null;
    if (rafLag !== null && hasExternalSchedLagEvent({
      rafLagMs: rafLag,
      compiled: compiled ?? ev.compiled,
      fboAlloc: fboAlloc ?? ev.fboAlloc,
      jsMs,
      drawTimes: ev.drawTimes,
      maxDrawMs: ev.maxDrawMs,
      workMs: wmVal,
      gpuQueueMs: queueMs,
      gpuMs,
      gpuMsSource,
    })) {
      schedLagCount++;
      if (rafLag > schedLagMaxMs) schedLagMaxMs = rafLag;
      if (Number.isFinite(ev.at)) schedEventTimes.push(ev.at);
    }
    // (`opts.leftAt`: when a phone put the page away)
    const leaves = opts?.leftAt - ev.at <= LEAVING_MS;
    const bucket = isScreen ? 'displayExternal' : isCadence ? 'inputCadence' : leaves || (clockOnly && !own) ? 'unknown'
      : compiled === true ? 'shaderCompile' : fboAlloc === true ? 'fboAlloc' : isGpu ? 'gpuBackpressure'
      : own ? (ev.ownMs >= OWN_MS || (clockOnly && hasHeld(ev)) ? 'cpuJs' : isBehind(ev) || ev.hasWaited ? 'gpuBackpressure' : 'unknown')
      : isWork || jsMs >= 8 || slowMatch ? 'cpuJs' : jsMs < 4 && isHeldOrLate && hasMeasuredGpu ? 'gpuBackpressure' : 'unknown';
    skipBreakdown[bucket] += weight;

    if (weight > 0 && skipEvents.length < MAX_SKIP_EVENTS) {
      const formatted = {
        ...(Number.isFinite(ev.id) && ev.id > 0 ? { id: Math.round(ev.id) } : {}),
        tRelMs: relMsFromEventTime(ev.at, episodeStartMs, episodeStartPerfMs),
        primaryCause: causeKey,
        kinds: kindsArr ? kindsArr.slice(0, 6) : [causeKey],
        handedMs: hm > 0 ? round2(hm) : null,
        ...(rafLag !== null ? { rafLagMs: round2(rafLag) } : {}),
        shownMs: sm > 0 ? round2(sm) : null,
        clockMs: cm > 0 ? round2(cm) : null,
        ...(wmVal > 0 ? { workMs: round2(wmVal) } : {}),
        ...(bmVal > 0 ? { budgetMs: round2(bmVal) } : {}),
        refreshes: refCount || 1,
        cause: `${leaves ? 'as the page was put away: ' : ''}${ev.cause || causeKey}`.slice(0, 240),
      };
      if (ev.n !== undefined) { formatted.n = weight; formatted.lost = round2(Number(ev.lost) || 0); }
      if (cm > 0 && ev.clockTiming) {
        const { at, drawGapMs, beatMs, every, callback, betweenMs, prevWorkMs, startLagMs } = ev.clockTiming;
        const timing = formatted.clockTiming = {
          tRelMs: relMsFromEventTime(at, episodeStartMs, episodeStartPerfMs),
          drawGapMs: round2(drawGapMs), beatMs: round2(beatMs), every,
        };
        if (callback) timing.callback = callback;
        if (betweenMs > 0) timing.betweenMs = round2(betweenMs);
        if (prevWorkMs > 0) timing.prevWorkMs = round2(prevWorkMs);
        if (Number.isFinite(startLagMs)) timing.startLagMs = round2(startLagMs);
      }
      if (phase) formatted.phase = phase;
      if (Number.isFinite(jsMs)) formatted.jsMs = round2(jsMs);
      if (stage) formatted.stage = stage;
      if (gpuMs !== undefined) {
        formatted.gpuMs = round2(gpuMs);
        formatted.gpuMsSource = gpuMsSource;
      }
      if (queueMs >= 0) formatted.gpuQueueMs = round2(queueMs);
      if (Number.isFinite(fboPasses)) formatted.fboPasses = Math.round(fboPasses);
      if (compiled !== undefined) formatted.compiled = compiled;
      if (fboAlloc !== undefined) formatted.fboAlloc = fboAlloc;
      if (resChanged !== undefined) formatted.resChanged = resChanged;
      if (Number.isFinite(tier)) formatted.tier = Math.round(tier);
      skipEvents.push(formatted);
    }
  }

  for (const sf of newSlowFrames) {
    if (sf?.what) {
      addSlowNote(sf.what);
      const usual = Number.isFinite(sf.usualMs) ? sf.usualMs : 0;
      if (usual < 8 && hasExternalSchedLagNote(sf.what)) {
        const m = /its script began ([0-9.]+) ms late/i.exec(sf.what);
        const beganMs = m ? Number(m[1]) : 0;
        const nearEvent = Number.isFinite(sf.at) && schedEventTimes.some(t => Math.abs(t - sf.at) <= 5);
        if (!nearEvent) schedLagCount++;
        if (beganMs > schedLagMaxMs) schedLagMaxMs = beganMs;
      }
    }
    const sms = Number(sf?.ms);
    if (Number.isFinite(sms) && sms > maxSlowFrameMs) maxSlowFrameMs = sms;
  }
  return { causes, skipBreakdown, maxHandoverMs, maxShownLateMs, maxSlowFrameMs, lostRefreshes, skipEvents,
    schedLagCount, schedLagMaxMs: round1(schedLagMaxMs) };
}

const POP_DIAG_NUM_FIELDS = ['dFg', 'dSat', 'dRimL', 'dRimSat', 'dRimC', 'cv', 'zeroFrac',
  'dInk', 'dOpp', 'blkColorDelta', 'dOuterRimC', 'd2Fine', 'prevStepPx', 'emaPx', 'dtMs',
  'offsetPx', 'topPx', 'bottomPx', 'leftPx', 'rightPx', 'viewportW', 'viewportH', 'paneW', 'paneH', 'px', 'copies', 'lost', 'gained', 'x', 'y'];

const HISTORY_NUMBERS = [...POP_DIAG_NUM_FIELDS, 'score', 'thresh', 'dL', 'dHF', 'dFine', 'handleErrorPx',
  'durationMs', 'heldFrames', 'missedFrames', 'meanStepPx', 'maxStepPx', 'streak', 'dP',
  'samples', 'driftPx', 'dxPx', 'dyPx', 'lumaMean', 'lumaStd', 'topBlackFrac', 'whiteFrac',
  'topSharpness', 'seamScore', 'borderFgFrac', 'effectiveFps', 'freshFrames', 'staleFrames', 'displayHz'];

function pickPopDiagnostics(ev) {
  const out = {};
  for (const k of POP_DIAG_NUM_FIELDS) if (ev[k] !== undefined && Number.isFinite(Number(ev[k]))) out[k] = round3(Number(ev[k]));
  for (const k of ['direction', 'renderPathFrom', 'renderPathTo', 'source', 'channel', 'pane', 'edge', 'mode']) {
    if (ev[k] != null && ev[k] !== '') out[k] = String(ev[k]).slice(0, 24);
  }
  if (ev.flicker !== undefined) out.flicker = !!ev.flicker;
  for (const k of ['headingJump', 'freezeJump', 'impulseJump', 'sawtooth']) if (ev[k] === true) out[k] = true;
  return out;
}

// A flood of one kind must not hide a different fault at the end of a
// gesture. Keep a sample of each kind first, then fill in chronological
// order. In a window of more than cap distinct kinds, prefer the latest.
function sampleKinds(events, cap) {
  if (events.length <= cap) return events;
  const last = new Map();
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    if (event) last.set(sampleKey(event), i);
  }
  const keep = new Set([...last.values()].sort((a, b) => b - a).slice(0, cap));
  for (let i = 0; i < events.length && keep.size < cap; i++) if (events[i]) keep.add(i);
  return events.filter((_, i) => keep.has(i));
}

export function formatPopAndNearMissBatch(newPopEventsRaw, newNearMissRaw, viewTier, fid, deltaFrames, episodeStartMs, episodeStartPerfMs) {
  const popEvents = [], nearMissPops = [];
  let maxPopScore = 0, maxPopDL = 0, maxPopDHF = 0, maxPopDFine = 0;

  const formatList = (src, dst, cap, isNear) => {
    for (let i = 0; i < src.length && dst.length < cap; i++) {
      const ev = src[i];
      if (!ev) continue;
      const tRelMs = relMsFromEventTime(ev.t, episodeStartMs, episodeStartPerfMs);
      const sc = Number(ev.score) || 0, dl = Number(ev.dL) || 0, dhf = Number(ev.dHF) || 0, dfine = Number(ev.dFine) || 0;
      if (sc > maxPopScore) maxPopScore = sc;
      // Peaks are magnitudes, like the meter. Samples retain the sign.
      maxPopDL = Math.max(maxPopDL, Math.abs(dl));
      maxPopDHF = Math.max(maxPopDHF, Math.abs(dhf));
      maxPopDFine = Math.max(maxPopDFine, Math.abs(dfine));
      const base = {
        tRelMs, ts: Math.round(episodeStartMs + tRelMs), kind: String(ev.kind || 'visual-jump').slice(0, 48),
        score: round3(sc), thresh: round3(Number(ev.thresh) || 0), dL: round3(dl), dHF: round3(dhf), dFine: round3(dfine),
        speedPx: round1(Number(ev.speedPx) || 0), ppt: Number.isFinite(ev.ppt) ? round2(ev.ppt) : null,
        ...pickPopDiagnostics(ev),
      };
      if (isNear) { base.suppressed = !!ev.suppressed; base.reason = String(ev.reason || '').slice(0, 32); }
      else { base.tier = Number.isFinite(ev.tier) ? Math.round(ev.tier) : viewTier; base.abrupt = !!ev.abrupt; }
      dst.push(base);
    }
  };

  formatList(sampleKinds(newPopEventsRaw, MAX_POP_EVENTS), popEvents, MAX_POP_EVENTS, false);
  formatList(newNearMissRaw, nearMissPops, MAX_NEAR_MISS_POPS, true);

  if (fid) {
    if (Number(fid.lastScore) > maxPopScore && deltaFrames > 0) maxPopScore = Math.max(maxPopScore, Number(fid.lastScore) || 0);
    maxPopScore = round3(maxPopScore); maxPopDL = round3(maxPopDL); maxPopDHF = round3(maxPopDHF); maxPopDFine = round3(maxPopDFine);
  }
  return { popEvents, nearMissPops, maxPopScore, maxPopDL, maxPopDHF, maxPopDFine };
}

// Observe every tier event before the detail cap. Only changes in the
// rendered scale count. A requested tier, a dye grid or a same-size path
// switch can explain other symptoms but cannot establish an oscillation.
export function resolutionWindow() {
  const changes = createScaleReversalTracker(6000);
  return {
    count: 0, burst: null,
    record(ev, t) {
      this.count++;
      if (this.burst) return;
      const fluid = ev.kind === 'render-res';
      const from = fluid ? 1 : ev.fromDrs, to = fluid ? ev.areaRatio : ev.toDrs;
      const burst = changes.record(from, to, t, fluid ? 'render-res' : 'drs');
      if (burst) {
        this.burst = { kind: 'drs-thrash', severity: 'medium', t, tierChanges: burst.count, durationMs: burst.durationMs };
      }
    },
  };
}

// The zoom over an episode: where it began and ended, and how far out and in it went between.
export function zoomWindow() {
  let start = null, min = null, max = null, end = null;
  return {
    end: () => end,
    reset(z) { start = min = max = end = z; },
    note(z) {
      if (!Number.isFinite(z) || z <= 0) return;
      if (start === null) start = min = max = z;
      if (z < min) min = z;
      if (z > max) max = z;
      end = z;
    },
    range: () => (start !== null && (Math.abs(max - min) > 0.01 || Math.abs(start - 1) > 0.02 || Math.abs(end - 1) > 0.02)
      ? { start: round2(start), min: round2(min), max: round2(max), end: round2(end) } : null),
  };
}

export function formatAnomaliesBatch(newAnomsRaw, episodeStartMs, episodeStartPerfMs) {
  const anomaliesOut = [];
  for (const an of sampleKinds(newAnomsRaw, MAX_ANOMALIES)) {
    if (!an) continue;
    const tRelMs = relMsFromEventTime(an.t, episodeStartMs, episodeStartPerfMs), kind = String(an.kind || 'anomaly').slice(0, 48);
    const entry = { ...an, tRelMs, ts: Math.round(episodeStartMs + tRelMs), kind, severity: String(an.severity || 'medium').slice(0, 16) };
    if (CADENCE_JERK_KINDS.has(kind)) {
      if (Number.isFinite(Number(an.cv))) entry.cv = round3(Number(an.cv));
      if (Number.isFinite(Number(an.zeroFrac))) entry.zeroFrac = round3(Number(an.zeroFrac));
      if (Number.isFinite(Number(an.maxStepPx))) entry.maxStepPx = round1(Number(an.maxStepPx));
      if (Number.isFinite(Number(an.meanStepPx))) entry.meanStepPx = round1(Number(an.meanStepPx));
      if (Number.isFinite(Number(an.streak))) entry.streak = Math.round(Number(an.streak));
    }
    anomaliesOut.push(entry);
  }
  return anomaliesOut;
}

export function formatFidelityAndDiagnostics({
  fid, st, gw, gov, pacer, episodeWorstGrade, episodeWorstPpt, deltaReadbacks,
  maxPopScore, maxPopDL, maxPopDHF, maxPopDFine, nearMissPops, tierEventsOut, tierMin, tierMax, deltaPops,
  anomaliesOut, anomalyTotal = 0, episodeViewSwitchMs, episodeLongTasks, episodeMaxLongTaskMs, episodeJsErrors, jsErrorMsgs,
  uiState, prevView, zoomRange, playSummary, lastPaint, addSlowNote, skipBreakdown: rawSkipBreakdown,
  gpuMetrics: rawGpuMetrics, firstInteractionMs = null, firstInteractionToHandoffMs = null,
  firstInteractionToShownMs = null, firstInteractionMissingReason = null,
  inputToHandoffMs = undefined, inputToShownMs = undefined,
  tabReturnMs = null, pressMs = null, pressToPictureMs = null, surfaceDiag = null, blankProbes = null,
  deltaFrames = null, deltaSkips = null, pacerDivOverride = null, drawHzOverride = null,
  min1sFps = null, verySlowFrames = 0, stallCount = 0, maxStallMs = 0,
  onsetSkips = 0, onsetWorstMs = 0, webkitBegunLate = 0,
}) {
  const hasWindowGhost = gw !== null && gw !== undefined;
  const ghostSamples = wholeCount(gw?.samples);
  const useGhost = deltaFrames === 0
    ? null
    : (hasWindowGhost ? (ghostSamples > 0 ? gw : null) : (fid?.ghost && ((Number(fid.ghost.ghostFrames) || 0) > 0 || Number(fid.ghost.samples) > 0) ? fid.ghost : null));
  const ghostMax = useGhost ? round3OrNull(useGhost.maxScore ?? useGhost.score) : null;
  const ghostFrames = wholeCount(useGhost?.ghostFrames);
  const ghostMaxNum = ghostMax !== null ? ghostMax : 0;
  const ghostGrade = useGhost
    ? String(useGhost.grade || ghostGradeOf(ghostMaxNum)).slice(0, 16)
    : 'none';
  const ghostStepPx = useGhost ? round2(useGhost.stepPx ?? 0) : 0;
  const ghostLostDetail = Boolean(hasWindowGhost && gw.lostDetail);
  const lifetimeGhostMax = fid?.ghost && Number.isFinite(Number(fid.ghost.maxScore)) && Number(fid.ghost.maxScore) > 0
    ? round3(Number(fid.ghost.maxScore)) : null;

  const sp = fid?.spatial || null, validSp = !!sp?.valid;
  const spVal = (k, def = 0) => round3(validSp ? sp[k] : def);
  const fidGrade = fid?.grade || 'sharp';
  const topbarGrade = String(uiState?.sharpnessGrade || fidGrade).slice(0, 16);
  const fidWorstGrade = (GRADE_RANK[episodeWorstGrade] || 0) >= (GRADE_RANK[fidGrade] || 0) ? episodeWorstGrade : fidGrade;
  const fallbackPpt = fid ? (Number.isFinite(fid.drsScale) && fid.drsScale > 0 ? round2(1 / fid.drsScale) : 1) : null;
  const fidPpt = pptOr(fid?.ppt, fallbackPpt), fidWorstPpt = episodeWorstPpt ?? pptOr(fid?.worstPpt, fidPpt);

  const cad = fid?.cadence && typeof fid.cadence === 'object' && (fid.cadence.frames > 0 || fid.cadence.pixelFrames > 0) ? fid.cadence : null;

  const shared = {
    ...(fid?.dyeFootprintCssPx > 0 && { dyeFootprintCssPx: round3(fid.dyeFootprintCssPx) }),
    ...(fid?.peakDyeFootprintCssPx > 0 && { peakDyeFootprintCssPx: round3(fid.peakDyeFootprintCssPx) }),
    ...(cad && Number.isFinite(cad.effectiveFps) ? { effectiveFps: round1(cad.effectiveFps) } : {}),
    ...(cad && Number.isFinite(cad.cadenceRatio) ? { cadenceRatio: round3(cad.cadenceRatio) } : {}),
    ...(cad && Number.isFinite(cad.staleFrames) ? { staleFrames: Math.round(cad.staleFrames) } : {}),
    ...(cad && Number.isFinite(cad.frames) ? { cadenceFrames: Math.round(cad.frames) } : {}),
    ...(cad && Number.isFinite(cad.parentEffectiveFps) ? { parentEffectiveFps: round1(cad.parentEffectiveFps) } : {}),
    ...(cad && Number.isFinite(cad.childEffectiveFps) ? { childEffectiveFps: round1(cad.childEffectiveFps) } : {}),
    ...(cad && Number.isFinite(cad.pixelEffectiveFps) ? { pixelEffectiveFps: round1(cad.pixelEffectiveFps) } : {}),
    ...(cad?.cadenceDrop ? { cadenceDrop: true } : {}),
    simRes: wholeOr0(fid?.simRes),
    dyeRes: wholeOr0(fid?.dyeRes),
    drsScale: fid && Number.isFinite(fid.drsScale) ? round2(fid.drsScale) : 1,
    childActive: !!fid?.childActive,
    gpuReady: !!fid?.gpuReady,
    displayFilter: fid?.displayFilter ? String(fid.displayFilter).slice(0, 16) : '',
    bloomLevels: wholeOr0(fid?.bloomLevels),
    ghostMax, ghostFrames, ghostGrade, ghostStepPx,
    ghostSamples,
    ...(hasWindowGhost && Number.isSafeInteger(gw.movingFrames) && Number.isSafeInteger(gw.shutterCoveredFrames)
      ? { ghostMovingFrames: gw.movingFrames, ghostShutterFrames: gw.shutterCoveredFrames } : {}),
    ...(hasWindowGhost && useGhost?.generatorMarks ? { generatorMarks: useGhost.generatorMarks } : {}),
    ...(ghostLostDetail ? { ghostLostDetail: true } : {}),
    ghostCopies: useGhost ? round2(useGhost.copies ?? 1) : 1,
    mprtBlurPx: useGhost ? round2(useGhost.mprtBlurPx ?? 0) : 0,
    scrollVelPx: useGhost ? round1(useGhost.scrollVelPx ?? 0) : 0,
    shutterCoveredPct: useGhost && Number.isFinite(useGhost.shutterCoveredPct) ? useGhost.shutterCoveredPct : null,
    ...(Number.isSafeInteger(fid?.imageSamples) && fid.imageSamples >= 0 && {
      imageSamples: fid.imageSamples,
      ...(fid.imageSamples > 0 && { imageSource: fid.imageSource }),
    }),
    imgSharpness: spVal('imgSharpness'), centerSharpness: spVal('centerSharpness'), edgeSharpness: spVal('edgeSharpness'),
    centerBlurRatio: spVal('centerBlurRatio', 1), lumaMean: spVal('lumaMean'), lumaStd: spVal('lumaStd'),
    flatFrac: spVal('flatFrac'), whiteFrac: spVal('whiteFrac'), blackFrac: spVal('blackFrac'), seamScore: spVal('seamScore'),
    blankFrames: wholeOr0(fid?.blankFrames),
    ...(Number.isFinite(blankProbes) ? { blankProbes: wholeCount(blankProbes) } : {}),
    ...(fid?.droppedComparisons > 0 ? { droppedComparisons: fid.droppedComparisons } : {}),
    viewSwitchMs: round1(episodeViewSwitchMs),
  };
  const canvasPx = fid && fid.canvasW > 0 && fid.canvasH > 0 ? `${fid.canvasW}x${fid.canvasH}` : '';
  const fidSource = fid?.source ? String(fid.source).slice(0, 32) : '';
  const anomalyCount = Math.max(anomalyTotal, anomaliesOut.length);

  const fidelitySummary = {
    grade: fidGrade, topbarGrade, worstGrade: fidWorstGrade, ppt: fidPpt,
    pptEma: pptOr(fid?.pptEma, fidPpt),
    worstPpt: fidWorstPpt, simPpt: pptOr(fid?.simPpt, fidPpt),
    ...shared,
    ...regionReadings(fid),
    childSpan: round3(fid?.childSpan),
    childBlend: round3(fid?.childBlend),
    source: fidSource, canvasPx, readbacks: deltaReadbacks,
    maxScore: maxPopScore, maxDL: maxPopDL, maxDHF: maxPopDHF, maxDFine: maxPopDFine, nearMissPops, anomalyCount,
  };

  if (deltaPops > 0) addSlowNote(`pop:${deltaPops} max=${maxPopScore}`);
  if (tierEventsOut.length > 0) addSlowNote(`tier:${tierMin}->${tierMax} (${tierEventsOut.length})`);
  if (fidWorstGrade === 'soft' || fidWorstGrade === 'blurry') addSlowNote(`fid:${fidWorstGrade}${fidWorstPpt ? ` ppt=${fidWorstPpt}` : ''}`);
  if ((GHOST_RANK[ghostGrade] || 0) >= 2) addSlowNote(`ghost:${ghostGrade}${ghostFrames > 0 ? ` ${ghostFrames}f` : ''} ${ghostStepPx}px`);
  for (const an of anomaliesOut) addSlowNote(`anom:${an.kind}`);
  if (cad?.cadenceDrop && Number.isFinite(cad.effectiveFps)) {
    addSlowNote(`cadence:${round1(cad.effectiveFps)}fps ${Math.round(cad.staleFrames || 0)}/${Math.round(cad.frames || 0)}held`);
  }

  const pacerDiv = Number.isFinite(pacerDivOverride) && pacerDivOverride >= 1
    ? Math.round(pacerDivOverride)
    : (pacer && Number.isFinite(pacer.div) ? Math.round(pacer.div) : 1);
  const drawHz = Number.isFinite(drawHzOverride) && drawHzOverride > 0
    ? round1(drawHzOverride)
    : (pacer && Number.isFinite(pacer.drawHz) ? round1(pacer.drawHz) : (st.drawHz ? round1(st.drawHz) : 60));
  const skipBreakdown = makeEmptyBreakdown();
  for (const k of Object.keys(skipBreakdown)) skipBreakdown[k] = wholeCount(rawSkipBreakdown?.[k]);
  if (Number.isFinite(deltaSkips)) {
    const targetSkips = Math.max(0, Math.round(deltaSkips));
    let total = 0;
    for (const k of Object.keys(skipBreakdown)) total += skipBreakdown[k];
    if (total < targetSkips) {
      skipBreakdown.unknown += (targetSkips - total);
    } else if (total > targetSkips) {
      // A contradiction cannot establish which category to charge.
      for (const k of Object.keys(skipBreakdown)) skipBreakdown[k] = 0;
      skipBreakdown.unknown = targetSkips;
    }
  }

  const firstIntDraw = round1OrNull(firstInteractionMs);
  const firstIntHandoff = round1OrNull(firstInteractionToHandoffMs);
  const firstIntShown = round1OrNull(firstInteractionToShownMs);
  const diagInputToHandoff = round1OrNull(inputToHandoffMs !== undefined ? inputToHandoffMs : firstInteractionToHandoffMs);
  const diagInputToShown = round1OrNull(inputToShownMs !== undefined ? inputToShownMs : firstInteractionToShownMs);
  const tabRetVal = round1OrNull(tabReturnMs), pressVal = round1OrNull(pressMs), pressPictureVal = round1OrNull(pressToPictureMs);

  const hasFirstDrawField = firstIntDraw !== null || firstIntHandoff !== null || firstIntShown !== null || Boolean(firstInteractionMissingReason);
  const diagnostics = {
    metricVersion: METRIC_VERSION,
    blankFramesMode: 'window-delta',
    topbarGrade,
    govMode: gov?.mode ? String(gov.mode) : '', govReason: gov?.reason ? String(gov.reason) : '',
    govLatched: !!gov?.latched, govGpuClass: gov?.gpuClass ? String(gov.gpuClass) : '',
    recentGpuSkipPct: gov && Number.isFinite(gov.recentGpuSkipPct) ? round2(gov.recentGpuSkipPct) : 0,
    pacerDiv, drawHz, longTasks: episodeLongTasks, maxLongTaskMs: round1(episodeMaxLongTaskMs), jsErrors: episodeJsErrors,
    ...(Array.isArray(jsErrorMsgs) && jsErrorMsgs.length ? { jsErrorMsgs: jsErrorMsgs.slice(0, 3) } : {}),
    skipBreakdown, causeRule: CAUSE_RULE,
    min1sFps: deltaFrames === 0 ? null : round1OrNull(min1sFps),
    verySlowFrames: wholeCount(verySlowFrames),
    stallCount: wholeCount(stallCount),
    maxStallMs: round1(Math.max(0, Number(maxStallMs) || 0)),
    onsetSkips: wholeCount(onsetSkips),
    onsetWorstMs: round1(Math.max(0, Number(onsetWorstMs) || 0)),
    webkitBegunLate: wholeCount(webkitBegunLate),
    inputToHandoffMs: diagInputToHandoff,
    inputToShownMs: diagInputToShown,
    ...(rawGpuMetrics ? { gpuMetrics: rawGpuMetrics } : {}),
    ...(lifetimeGhostMax !== null ? { lifetimeGhostMax } : {}),
    ...(firstIntDraw !== null ? { firstInteractionMs: firstIntDraw, firstInteractionToDrawMs: firstIntDraw } : (firstInteractionMissingReason ? { firstInteractionMs: null, firstInteractionToDrawMs: null, firstInteractionMissingReason: String(firstInteractionMissingReason).slice(0, 40) } : {})),
    ...(firstIntHandoff !== null ? { firstInteractionToHandoffMs: firstIntHandoff } : {}),
    ...(firstIntShown !== null ? { firstInteractionToShownMs: firstIntShown } : {}),
    ...(hasFirstDrawField ? {
      firstDraw: {
        inputToDrawMs: firstIntDraw,
        inputToHandoffMs: firstIntHandoff,
        inputToShownMs: firstIntShown,
        ...(firstIntDraw === null && firstInteractionMissingReason ? { missingReason: String(firstInteractionMissingReason).slice(0, 40) } : {}),
      },
    } : {}),
    ...(tabRetVal !== null ? { tabReturnMs: tabRetVal } : {}),
    ...(pressVal !== null ? { pressMs: pressVal } : {}), ...(pressPictureVal !== null ? { pressToPictureMs: pressPictureVal } : {}),
    ...(surfaceDiag && typeof surfaceDiag === 'object' ? { surface: surfaceDiag } : {}),
    ...(uiState ? { ui: uiState } : {}), ...(prevView ? { prevView } : {}),
    ...(zoomRange ? { zoomRange } : {}), ...(playSummary ? { play: playSummary } : {}), ...(lastPaint ? { lastPaint } : {}),
  };

  return {
    fidelitySummary, diagnostics, pacerDiv, drawHz,
    fidGrade, fidWorstGrade, fidPpt, fidWorstPpt, fidSource, canvasPx, anomalyCount,
    ...shared,
  };
}
