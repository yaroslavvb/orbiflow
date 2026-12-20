// repro.js — dormant-until-requested episode replay runner & .repro-bar pill for Orbiflow.

import { formatSkipAccount, MAX_WHEEL_SAMPLES } from './skip-log-format.js';
import { tcParse, tcText } from './tc-store.js';
import { sanitizeGeneratorMarks } from './generator-marks.js';
import { recordedRingWrap } from './ring-wrap.js';
import { recordedRiemannPole } from './riemann-pole.js';
import { jetStyleToken, parseJetStyle } from './jet-style.js';
import { recordedUnfoldSeams } from './unfold-seams.js';
import { validTouchPair, validTouchPath } from '../collector/src/touch-path.js';

export const DEFAULT_API_ORIGIN = 'https://fn-telemetry.mathornament.workers.dev';

const decodeParamStr = (raw) => { try { return decodeURIComponent(raw); } catch { return raw; } };
const round2 = (v) => (Number.isFinite(v) ? +v.toFixed(2) : 0);
const hasNum = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
const normZero = (v) => (v === 0 ? 0 : v);

const IDLE_OPS = new Set(['idle', 'rest', 'ambient', 'view', 'load']);
// The controller records these observations after the action. Their dt describes
// motion already seen, not a second input or a wait on the replay clock.
const PLAY_OBSERVATIONS = new Set(['play-motion', 'play-dir-flip']);
const SURFACE_CONTROLS = new Set(['tab', 'surface-view', 'decompose', 'zip', 'unfold']);
const POINTER_OPS = new Set(['drag', 'paint', 'surface-drag', 'surface-turn']);
const VIEW_ENTRY = new Set(['orbifold', 'print', 'chart']);
const MENU_BUTTONS = new Map([['views-note', 'views-key'], ['print-menu', 'print-pick'], ['surface-views', 'sv-key']]);
const menuButton = op => MENU_BUTTONS.get(op);
export const SUPPORTED_REPRO_OPS = Object.freeze([
  ...SURFACE_CONTROLS,
  ...VIEW_ENTRY,
  'cut-select', 'cut', 'fullscreen', 'marks', 'tc', 'wells', 'jetStyle',
  'drag', 'paint', 'surface-drag', 'surface-turn', 'wheel', 'zoom', 'zoom-pinch', 'slide', 'play', ...MENU_BUTTONS.keys(), 'idle', 'rest', 'ambient',
]);

function defaultDtForOp(op) {
  if (op === 'drag' || op === 'paint' || op === 'surface-drag' || op === 'surface-turn') return 380;
  if (op === 'wheel' || op === 'zoom') return 260;
  if (op === 'zoom-pinch') return 280;
  if (op === 'slide') return 600;
  if (op === 'play') return 2000;
  if (IDLE_OPS.has(op)) return 1500;
  return 0;
}

// A wheel burst is appended after it ends, sometimes after the next
// button press. Schedule by onset after pairing touches. Preserve source
// indexes for pair lookup and diagnostics, and file order for ties.
// Untimed legacy commands run where recorded, between timed groups.
function traceOrder(steps) {
  const order = [], timed = [];
  const flush = () => {
    timed.sort((a, b) => steps[a].t - steps[b].t);
    for (const i of timed) order.push(i);
    timed.length = 0;
  };
  for (let i = 0; i < steps.length; i++) {
    if (!steps[i]?.op) continue;
    if (hasNum(steps[i].t)) timed.push(i);
    else { flush(); order.push(i); }
  }
  flush();
  return order;
}

// Contacts are written on lift. The first record may belong to the
// second finger, or even be the zoom it produced. Keep the other indexes.
function pairTouches(raw) {
  const trace = Array.isArray(raw) ? raw.slice() : [];
  const groups = new Map(), pairs = new Map();
  let incomplete = false;
  for (const [index, step] of trace.entries()) {
    if (step?.touchPair === undefined && step?.touchPath === undefined && step?.touchSlot === undefined) continue;
    trace[index] = null;
    const id = step.touchPair;
    if (!validTouchPair(id)) { incomplete = true; continue; }
    if (!groups.has(id)) groups.set(id, { index, contacts: [] });
    if (step.op !== 'zoom-pinch') groups.get(id).contacts.push(step);
  }
  for (const { index, contacts } of groups.values()) {
    const [a, b] = contacts;
    if (contacts.length !== 2 || !contacts.every(validTouchPath) ||
        a.touchSlot === b.touchSlot || Math.max(a.t, b.t) >= Math.min(a.t + a.dt, b.t + b.dt)) {
      incomplete = true;
      continue;
    }
    // Stored order breaks ties between lifts, slot order between presses.
    const t = Math.min(a.t, b.t);
    trace[index] = { op: 'drag', target: 'pattern', touchPair: a.touchPair, t, dt: Math.max(a.t + a.dt, b.t + b.dt) - t };
    pairs.set(index, contacts);
  }
  return { trace, pairs, incomplete };
}

// Completing the remaining inputs says nothing about inputs or evidence
// omitted in transit. Also used by the CLI when replaying on older builds.
export function replayParity({ status, partial, partialReason, timeline }, trim, ep) {
  const qualify = reason => {
    partial = true;
    if (!partialReason?.includes(reason)) partialReason = [partialReason, reason].filter(Boolean).join(', ');
  };
  if (trim?.v === 1 && (trim.reason === 'request' || trim.reason === 'outbox' ||
      (trim.reason === 'capture' && Number.isSafeInteger(trim.traceDropped) && trim.traceDropped > 0))) {
    qualify(`recording trimmed (${trim.reason})`);
  }
  // Bursts play to completion. Sorting by start time cannot interleave
  // another input with the samples inside a wheel or zoom burst.
  if (Array.isArray(timeline?.overlaps) && timeline.overlaps.some(pair =>
    pair?.prevOp === 'wheel' || pair?.prevOp === 'zoom' || pair?.op === 'wheel' || pair?.op === 'zoom')) {
    qualify('overlapping wheel or zoom inputs replayed in sequence');
  }
  if (ep) {
    const { trace, pairs, incomplete } = pairTouches(ep.trace);
    const action = op => ep.primaryAction === op || (Array.isArray(ep.actions) && ep.actions.includes(op));
    const turn = action('turn');
    const multi = Array.isArray(ep.swipes) && ep.swipes.some(s => s?.op === 'drag' && s.fingers > 1);
    if (incomplete) qualify('incomplete paired touch path');
    if (!pairs.size && (turn || multi)) qualify(turn ? 'turn path unavailable' : 'multi-touch path unavailable');
    if (trace.some(s => s?.op === 'zoom-pinch')) qualify('pinch endpoints only');
    else if (!pairs.size && action('zoom-pinch')) qualify('pinch path unavailable');
    for (const step of trace) {
      const gap = wheelPathGap(step);
      if (gap) qualify(gap === 'coalesced' ? 'wheel inputs coalesced' : 'wheel path unavailable, using totals');
    }
    // A pre-pair runner can report success after serializing both drags.
    for (const index of pairs.keys()) {
      if (!Array.isArray(timeline?.steps) || !timeline.steps.some(s =>
        s?.index === index && s.touchPair === trace[index].touchPair && s.status === 'executed')) {
        qualify('paired touch path not completed');
      }
    }
    const pointers = trace.filter(s => POINTER_OPS.has(s?.op)).sort((a, b) => a.t - b.t);
    let end = -1;
    for (const step of pointers) {
      if (step.t < end) { qualify('overlapping pointers replayed in sequence'); break; }
      end = Number(step.t) + Number(step.dt ?? defaultDtForOp(step.op));
    }
  }
  const parity = status && status !== 'done' ? status : (partial ? 'partial' : 'full');
  return { partial, ...(partialReason ? { partialReason } : {}), parity };
}

function resolveRecordedDurationMs(ep) {
  if (!ep || typeof ep !== 'object') return null;
  if (hasNum(ep.durationMs) && Number(ep.durationMs) > 0) return Math.round(Number(ep.durationMs));
  if (hasNum(ep.frames) && Number(ep.frames) > 0) {
    const hz = (hasNum(ep.drawHz) && Number(ep.drawHz) > 0) ? Number(ep.drawHz)
      : ((hasNum(ep.hz) && Number(ep.hz) > 0) ? Number(ep.hz) : 60);
    return Math.round((Number(ep.frames) / hz) * 1000);
  }
  return null;
}

function resolveRecordedFrames(ep, recordedDurationMs) {
  if (!ep || typeof ep !== 'object') return null;
  if (hasNum(ep.frames) && Number(ep.frames) > 0) return Math.round(Number(ep.frames));
  if (hasNum(recordedDurationMs) && Number(recordedDurationMs) > 0) {
    const hz = (hasNum(ep.drawHz) && Number(ep.drawHz) > 0) ? Number(ep.drawHz)
      : ((hasNum(ep.hz) && Number(ep.hz) > 0) ? Number(ep.hz) : 60);
    return Math.round((Number(recordedDurationMs) / 1000) * hz);
  }
  return null;
}

/** Extract Play duration, speed/rate, direction, and start phase from an episode and optional trace step. */
export function resolvePlaySpec(ep = {}, step = null) {
  const hashStr = String(ep?.startUrlHash || ep?.urlHash || ep?.url || '');
  const hashRate = readRawParam('rate', '', hashStr);
  const hashDir = readRawParam('dir', '', hashStr);
  const hashPhase = readRawParam('phase', '', hashStr);
  const pickNum = (...vals) => {
    for (const v of vals) if (hasNum(v)) return Number(v);
    return null;
  };
  const rateRaw = pickNum(step?.rate, ep?.rate, ep?.playRate, ep?.play?.rate, ep?.diagnostics?.play?.rate, ep?.diagnostics?.ui?.rate, hashRate);
  const rate = rateRaw !== null && rateRaw !== 0 ? rateRaw : null;
  const speedRaw = pickNum(step?.speed, step?.v, ep?.speed, ep?.play?.v, ep?.diagnostics?.play?.v);
  const speed = speedRaw !== null && speedRaw > 0 ? speedRaw : null;
  const dir = pickNum(step?.dir, step?.dirDeg, ep?.dir, ep?.dirDeg, ep?.play?.dirDeg, ep?.diagnostics?.play?.dirDeg, hashDir);
  const startPhase = pickNum(step?.startPhase, step?.phase, ep?.startPhase, ep?.playPhase, ep?.play?.done, ep?.diagnostics?.play?.done, hashPhase);
  const recordedDurationMs = hasNum(step?.dt) && Number(step.dt) > 0
    ? Math.round(Number(step.dt))
    : resolveRecordedDurationMs(ep);
  const durationMs = recordedDurationMs !== null ? recordedDurationMs : 2000;
  return { durationMs, recordedDurationMs, rate, speed, dir, startPhase };
}

// A fixture or inline replay can bypass the collector. Accept a complete
// ordered record or fall back to the legacy totals, never a valid prefix.
function recordedWheelPath(step) {
  const { wheelPath: path, wheelTruncated, events, dt, dx, dy } = step;
  if (!Array.isArray(path) || path.length < 2 || path.length > MAX_WHEEL_SAMPLES ||
      !Number.isInteger(events) || events < path.length || events > 100000 ||
      (wheelTruncated ?? false) !== (events > path.length) ||
      !Number.isInteger(dt) || dt < 0 || dt > 600000 ||
      !Number.isFinite(dx) || !Number.isFinite(dy) || Math.max(Math.abs(dx), Math.abs(dy)) > 100000) return null;
  let last = 0, x = 0, y = 0;
  for (const row of path) {
    if (!Array.isArray(row) || row.length !== 3) return null;
    const [ms, sx, sy] = row;
    if (!Number.isInteger(ms) || ms < last || ms > dt ||
        !Number.isFinite(sx) || !Number.isFinite(sy) || Math.max(Math.abs(sx), Math.abs(sy)) > 100000) return null;
    last = ms;
    x += sx; y += sy;
  }
  return path[0][0] === 0 && last === dt && Math.abs(x - dx) <= 0.010001 && Math.abs(y - dy) <= 0.010001 ? path : null;
}

// Only a recorded batch needs a path. A single tick or a scripted
// control with just a delta and duration can be replayed as supplied.
export function wheelPathGap(step) {
  if (step?.op !== 'wheel' && step?.op !== 'zoom') return null;
  if (step.wheelPath === undefined && !step.wheelTruncated && !(step.events > 1)) return null;
  if (!recordedWheelPath(step)) return 'missing';
  return step.wheelTruncated ? 'coalesced' : null;
}

/** Resolve a wheel replay step preserving exact 0, sign, unit, target, modifiers, and anchor. */
export function resolveWheelSpec(step = {}, box = { left: 0, top: 0, w: 400, h: 400 }) {
  const hasDx = hasNum(step.dx);
  const hasDy = hasNum(step.dy);
  const dx = hasDx ? normZero(Number(step.dx)) : 0;
  const dy = hasDy ? normZero(Number(step.dy)) : (hasDx ? 0 : (step.op === 'zoom' ? -120 : 180));
  const deltaMode = hasNum(step.deltaMode) ? Math.max(0, Math.round(Number(step.deltaMode))) : 0;
  const mods = step.modifiers && typeof step.modifiers === 'object' ? step.modifiers : {};
  const ctrlKey = step.ctrlKey !== undefined ? !!step.ctrlKey : (mods.ctrlKey !== undefined ? !!mods.ctrlKey : step.op === 'zoom');
  const shiftKey = step.shiftKey !== undefined ? !!step.shiftKey : !!mods.shiftKey;
  const altKey = step.altKey !== undefined ? !!step.altKey : !!mods.altKey;
  const metaKey = step.metaKey !== undefined ? !!step.metaKey : !!mods.metaKey;
  const xNorm = hasNum(step.x) ? Number(step.x) : 0.5;
  const yNorm = hasNum(step.y) ? Number(step.y) : 0.5;
  const clientX = hasNum(step.clientX) ? Number(step.clientX) : (box.left + xNorm * box.w);
  const clientY = hasNum(step.clientY) ? Number(step.clientY) : (box.top + yNorm * box.h);
  const durMs = hasNum(step.dt) && Number(step.dt) <= 600000 ? Math.max(0, Number(step.dt)) : 260;
  const explicitEvents = hasNum(step.events) && Number(step.events) >= 1 && Number(step.events) <= 100000 ? Math.round(Number(step.events)) : null;
  const nSteps = explicitEvents ?? (durMs === 0 ? 1 : Math.max(1, Math.round(durMs / 16.6667)));
  return {
    target: step.target || 'pattern',
    dx, dy, deltaMode, ctrlKey, shiftKey, altKey, metaKey,
    clientX, clientY, durMs, explicitEvents, nSteps,
  };
}

function readRawParam(name, search = '', hash = '') {
  const scan = (str) => {
    if (!str || typeof str !== 'string') return null;
    const clean = str.replace(/^[?#]/, '');
    if (!clean) return null;
    for (const part of clean.split('&')) {
      const eq = part.indexOf('=');
      if (eq > 0 && decodeParamStr(part.slice(0, eq)) === name) return decodeParamStr(part.slice(eq + 1)).trim();
    }
    return null;
  };
  const q = scan(search);
  return q !== null ? q : scan(hash);
}

/** Parse repro-related query/hash parameters (`repro`, `api`, `skiplog`, `reproAuto`). */
export function parseReproParams(search = '', hash = '') {
  const autoRaw = readRawParam('reproAuto', search, hash);
  return {
    repro: readRawParam('repro', search, hash) || null,
    api: readRawParam('api', search, hash) || null,
    skiplog: readRawParam('skiplog', search, hash) || null,
    reproAuto: autoRaw === null ? true : !/^(0|false|no|off)$/i.test(autoRaw),
  };
}

/** Decode an `inline:<base64url>` JSON episode token safely. */
export function decodeInlineEpisode(token) {
  if (!token || typeof token !== 'string') return null;
  const raw = token.startsWith('inline:') ? token.slice(7) : token;
  if (!raw) return null;
  try {
    let b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    let jsonStr = '';
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      jsonStr = typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(bytes) : decodeURIComponent(escape(bin));
    } else if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(b64, 'base64').toString('utf8');
    }
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

/** Resolve API origin from `?api=`, `?skiplog=<url>`, or default Workers origin. */
export function resolveApiOrigin(params = {}) {
  const tryOrigin = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const t = raw.trim();
    if (!t) return null;
    if (t.startsWith('/')) return '';
    if (/^https?:\/\//i.test(t)) { try { return new URL(t).origin; } catch { return null; } }
    return null;
  };
  const fromApi = tryOrigin(params.api);
  if (fromApi !== null) return fromApi;
  if (params.skiplog && !/^(on|default|off|0|1|true|false|none)$/i.test(params.skiplog)) {
    const fromSkip = tryOrigin(params.skiplog);
    if (fromSkip !== null) return fromSkip;
  }
  return DEFAULT_API_ORIGIN;
}

// The busiest stages at the end of a long trace can miss its first turn.
// Join only the two timestamps of this stream's gap. Other panes can keep
// drawing in between, and either endpoint may have aged out of the ring.
function replayGapTiming(gap, sync, start, getFrames) {
  if (!Number.isFinite(gap?.t) || !(gap.dt > 0)) return null;
  const same = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 0.01;
  const frames = getFrames?.() || [];
  const timing = { endMs: round2(gap.t - start) };
  for (const [key, at] of [['before', gap.t - gap.dt], ['after', gap.t]]) {
    const frame = frames.find(f => same(f.tRaf, at));
    if (!Number.isFinite(frame?.scriptTotalMs)) continue;
    const slice = timing[key] = { scriptMs: round2(frame.scriptTotalMs) };
    const peak = Object.entries(frame.stages || {}).filter(([, ms]) => Number.isFinite(ms) && ms >= 0.1)
      .sort((a, b) => b[1] - a[1])[0];
    if (peak) { slice.stage = peak[0]; slice.stageMs = round2(peak[1]); }
  }
  const clock = sync.events?.find(e => same(e.clockTiming?.at, gap.t) && same(e.clockTiming.drawGapMs, gap.dt))?.clockTiming;
  if (clock?.callback) timing.callback = clock.callback;
  if (Number.isFinite(clock?.prevWorkMs)) timing.prevWorkMs = round2(clock.prevWorkMs);
  if (sync.coldStartEvents?.some(e => same(e.at, gap.t) && same(e.clockMs, gap.dt))) timing.coldStart = true;
  return timing;
}

function summarizeStages(perfSum) {
  if (!perfSum?.stages || typeof perfSum.stages !== 'object') return [];
  const out = [];
  for (const [name, st] of Object.entries(perfSum.stages)) {
    if (!st || typeof st !== 'object') continue;
    const meanMs = round2(st.mean ?? st.meanMs ?? 0);
    const p95Ms = round2(st.p95 ?? st.p95Ms ?? 0);
    const maxMs = round2(st.max ?? st.maxMs ?? 0);
    if (Math.max(meanMs, p95Ms, maxMs) >= 0.1) out.push({ name, meanMs, p95Ms, maxMs });
  }
  out.sort((a, b) => (b.p95Ms - a.p95Ms) || (b.maxMs - a.maxMs) || (b.meanMs - a.meanMs));
  return out.slice(0, 6);
}

// A recording can put the episode window at top level or under fidelity.
// Its older nested ghost object holds lifetime counts and is never a window.
function ghostReadings(data, recorded = false) {
  const read = key => data[key] ?? data.fidelity?.[key];
  const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 10000000;
  const samples = read('ghostSamples'), frames = read('ghostFrames');
  // Early episodes saved peaks before they counted samples. The reader
  // supplies defaults of 0, 0 and 100 even for unmeasured records.
  if (recorded && samples == null && frames == null) {
    const out = {};
    const peak = read('ghostMax'), step = read('ghostStepPx');
    if (Number.isFinite(peak) && peak > 0 && peak <= 2) out.ghostMax = +peak.toFixed(3);
    if (Number.isFinite(step) && step > 0) out.ghostStepPx = round2(step);
    const pct = data.fidelity?.shutterCoveredPct ?? data.shutterCoveredPct;
    if (out.ghostStepPx >= 3 && Number.isFinite(pct) && pct >= 0 &&
        (pct < 100 || data.fidelity?.shutterCoveredPct === 100)) out.shutterCoveredPct = pct;
    return out;
  }
  if (!count(samples) || !count(frames) || frames > samples) return {};
  if (!samples) return { ghostSamples: 0 };
  const out = { ghostSamples: samples, ghostFrames: frames };
  if (read('ghostLostDetail') === true) out.ghostLostDetail = true;
  const peak = read('ghostMax'), step = read('ghostStepPx');
  if (Number.isFinite(peak) && peak >= 0 && peak <= 2) out.ghostMax = +peak.toFixed(3);
  if (Number.isFinite(step) && step >= 0) out.ghostStepPx = round2(step);
  const moving = read('ghostMovingFrames'), covered = read('ghostShutterFrames'), pct = read('shutterCoveredPct');
  // Coverage only considers steps of at least 3 CSS px. Zero eligible
  // frames historically produced 100%, even when no shutter ran.
  if (count(moving) && moving <= samples && count(covered) && covered <= moving) {
    out.ghostMovingFrames = moving;
    out.ghostShutterFrames = covered;
    if (moving) out.shutterCoveredPct = round2(covered * 100 / moving);
  } else if (covered == null && (moving == null || (count(moving) && moving > 0 && moving <= samples)) &&
      Number.isFinite(pct) && pct >= 0 && pct <= 100 && (moving > 0 || pct < 100 || out.ghostStepPx >= 3)) {
    out.shutterCoveredPct = pct;
  }
  const marks = sanitizeGeneratorMarks(read('generatorMarks'), out);
  if (marks) out.generatorMarks = marks;
  return out;
}

// Replays never post to the collector. Read the meter directly at the
// two ends. Readbacks and dropped comparisons are lifetime counters,
// while the page resets the event histories and blank probes per run.
export function visualReadings(data, baseline = null) {
  if (!data) return {};
  const out = {};
  const delta = (key, now, before = 0) => {
    if (Number.isSafeInteger(now) && Number.isSafeInteger(before) && now >= before && before >= 0) out[key] = now - before;
  };
  delta('pops', data.pops);
  delta('anomalyCount', data.anomalyCount);
  delta('blankProbes', data.blankProbes ?? data.fidelity?.blankProbes);
  delta('popReadbacks', data.popReadbacks ?? data.readbacks, baseline?.readbacks);
  delta('droppedComparisons', data.droppedComparisons ?? data.fidelity?.droppedComparisons, baseline?.droppedComparisons);
  for (const key of ['copyChecks', 'unalignedChecks', 'visibleCopyChecks', 'layoutChecks', 'figureChecks', 'patternViewportFits', 'surfaceViewportFits',
    'surfaceAliasQueued', 'surfaceAliasChecks', 'surfaceAliasRisks']) {
    delta(key, data[key] ?? data.diagnostics?.[key], baseline?.[key]);
  }
  const generationKnown = n => Number.isSafeInteger(n) && n >= 0;
  const comparable = generationKnown(baseline?.generation) && generationKnown(data.generation);
  if (comparable && data.generation !== baseline.generation) out.resetDuringRun = true;
  // The final UI flags can already be off. Use only the recorded episode
  // counters, or the replay's own freshly reset meter before settling.
  if (!baseline) Object.assign(out, ghostReadings(data, true));
  else if (comparable && baseline.ghost && data.ghost && !out.resetDuringRun) {
    const start = baseline.ghost, ghost = data.ghost;
    // A chart change can reset just the ghost meter. Maxima cannot be
    // subtracted, so an unreset baseline cannot verify this run either.
    const known = generationKnown(start.generation) && generationKnown(ghost.generation);
    if ((known && start.generation !== ghost.generation) || ghost.resetDetected === true) out.ghostResetDuringRun = true;
    else if (known && start.samples === 0 && (start.ghostFrames ?? 0) === 0 && (start.movingFrames ?? 0) === 0 &&
        (start.shutterCoveredFrames ?? 0) === 0 && (start.serial ?? 0) === 0) {
      Object.assign(out, ghostReadings({
        ghostSamples: ghost.samples, ghostFrames: ghost.ghostFrames, ghostMax: ghost.maxScore, ghostStepPx: ghost.stepPx,
        ghostMovingFrames: ghost.movingFrames, ghostShutterFrames: ghost.shutterCoveredFrames,
        shutterCoveredPct: ghost.shutterCoveredPct, ghostLostDetail: ghost.lostDetail, generatorMarks: ghost.generatorMarks,
      }));
    }
  }
  // Retained kinds are a sample. Never equate their number with the
  // counter, or include near misses in the pop list.
  for (const [name, events] of [['popKinds', baseline ? data.events : data.popEvents], ['anomalyKinds', data.anomalies]]) {
    if (!Array.isArray(events)) continue;
    const kinds = events.map(e => e?.kind).filter(k => typeof k === 'string' && /^[a-z][a-z0-9_-]{0,47}$/i.test(k));
    if (kinds.length) out[name] = [...new Set(kinds)].slice(0, 32);
  }
  return Object.keys(out).length ? { visual: out } : {};
}

function extractOriginalStats(ep) {
  if (!ep || typeof ep !== 'object') return null;
  const recordedDurationMs = resolveRecordedDurationMs(ep);
  const playSpec = resolvePlaySpec(ep, null);
  const hitches = ep.hitches ?? ep.diagnostics?.hitches;
  const starts = ep.webkitBegunLate ?? ep.diagnostics?.webkitBegunLate;
  const ringWrap = recordedRingWrap(ep);
  const riemannPole = recordedRiemannPole(ep);
  const unfoldSeams = recordedUnfoldSeams(ep);
  return {
    ...(ringWrap && { ringWrap }),
    ...(riemannPole && { riemannPole }),
    ...(unfoldSeams && { unfoldSeams }),
    skips: Number(ep.skips) || 0, frames: Number(ep.frames) || 0, fps: Number(ep.fps) || 0, hz: Number(ep.hz) || 0,
    ...(Number.isFinite(ep.fpsMotion) && { fpsMotion: ep.fpsMotion }),
    ...(Number.isSafeInteger(hitches) && hitches >= 0 && { hitches }),
    ...(Number.isSafeInteger(starts) && starts >= 0 && { webkitBegunLate: starts }),
    ...visualReadings(ep),
    ...(recordedDurationMs !== null ? { durationMs: recordedDurationMs } : {}),
    ...(ep.buildId ? { buildId: String(ep.buildId) } : {}),
    ...(ep.sig ? { sig: String(ep.sig) } : {}),
    ...(ep.print ? { print: String(ep.print) } : {}),
    ...(ep.chart ? { chart: String(ep.chart) } : {}),
    ...(ep.mode ? { mode: String(ep.mode) } : {}),
    ...(ep.primaryAction ? { primaryAction: String(ep.primaryAction) } : {}),
    ...(playSpec.rate !== null ? { rate: playSpec.rate } : {}),
    handoverUsualMs: round2(ep.handoverUsualMs ?? 0), handoverMaxMs: round2(ep.handoverMaxMs ?? ep.maxHandoverMs ?? 0),
    frameWorkUsualMs: round2(ep.frameWorkUsualMs ?? 0), frameWorkMaxMs: round2(ep.frameWorkMaxMs ?? 0),
    intervalP95Ms: round2(ep.intervalP95Ms ?? 0), intervalWorstMs: round2(ep.intervalWorstMs ?? 0), maxShownLateMs: round2(ep.maxShownLateMs ?? 0),
    actions: Array.isArray(ep.actions) ? ep.actions.slice() : [],
    causes: ep.causes && typeof ep.causes === 'object' ? { ...ep.causes } : {},
  };
}

function formatOrigSummary(ep) {
  const orig = extractOriginalStats(ep);
  if (!orig) return '';
  const peak = Math.max(orig.handoverMaxMs, orig.frameWorkMaxMs, orig.maxShownLateMs);
  const skipPart = `${orig.skips} skip${orig.skips === 1 ? '' : 's'}`;
  return peak > 0 ? `${skipPart} · ${peak.toFixed(1)} ms` : skipPart;
}

/** Create a repro replay runner for Orbiflow (dormant unless `?repro=` or `run()`). */
export function createReproRunner(deps = {}) {
  const loc = deps.location !== undefined ? deps.location : (typeof location !== 'undefined' ? location : null);
  const doc = deps.document !== undefined ? deps.document : (typeof document !== 'undefined' ? document : null);
  const win = deps.window !== undefined ? deps.window : (typeof window !== 'undefined' ? window : null);
  const fetchFn = deps.fetch !== undefined ? deps.fetch : (typeof fetch === 'function' ? fetch : null);
  const clockNow = typeof deps.now === 'function'
    ? deps.now
    : (typeof deps.perfNow === 'function'
      ? deps.perfNow
      : (typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? () => performance.now()
        : () => Date.now()));
  const rafFn = deps.requestAnimationFrame !== undefined
    ? deps.requestAnimationFrame
    : (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(() => cb(clockNow()), 16));
  const cancelRafFn = deps.cancelAnimationFrame !== undefined
    ? deps.cancelAnimationFrame
    : (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
  const setTimer = deps.setTimeout || setTimeout;
  const clearTimer = deps.clearTimeout || clearTimeout;

  let active = false, running = false, looping = false, aborted = false, status = 'idle', errorMsg = '';
  let currentEpisode = null, currentId = null, lastResult = null, apiOrigin = DEFAULT_API_ORIGIN;
  let initTimer = null, loopTimer = null, barEl = null, els = null;
  const pendingSleeps = new Set();
  const pendingRafs = new Set();

  function makeEvent(kind, type, init) {
    const ctors = kind === 'pointer' ? ['PointerEvent', 'MouseEvent'] : kind === 'wheel' ? ['WheelEvent'] : ['Event'];
    for (const c of ctors) {
      if (win && typeof win[c] === 'function') return new win[c](type, init);
      if (typeof globalThis[c] === 'function') return new globalThis[c](type, init);
    }
    return { type, ...init };
  }

  const nextRaf = () => {
    if (aborted) return Promise.resolve(clockNow());
    return new Promise((resolve) => {
      const entry = { id: null, done: null };
      const done = (ts) => {
        if (!pendingRafs.delete(entry)) return;
        resolve(ts);
      };
      entry.done = () => {
        if (!pendingRafs.delete(entry)) return;
        if (entry.id != null && typeof cancelRafFn === 'function') {
          try { cancelRafFn(entry.id); } catch { /* ignore */ }
        }
        resolve(clockNow());
      };
      pendingRafs.add(entry);
      entry.id = rafFn(done);
    });
  };

  const sleep = (ms) => {
    if (!(ms > 0) || aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const entry = { id: null, done: null };
      const done = () => {
        if (!pendingSleeps.delete(entry)) return;
        if (entry.id !== null) { clearTimer(entry.id); entry.id = null; }
        resolve();
      };
      entry.done = done;
      pendingSleeps.add(entry);
      entry.id = setTimer(done, ms);
      if (entry.id && typeof entry.id.unref === 'function') entry.id.unref();
    });
  };

  const cancelPendingWaits = () => {
    for (const entry of [...pendingSleeps]) entry.done();
    for (const entry of [...pendingRafs]) entry.done();
  };

  const getBox = (el) => {
    const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { left: 0, top: 0, width: 400, height: 400 };
    return { left: r.left, top: r.top, w: Math.max(1, r.width || 400), h: Math.max(1, r.height || 400) };
  };

  // Cut can show both panes, even with Pattern selected.
  const surfaceVisible = () => deps.isShown3?.() ?? (deps.getMainTab?.() !== 'pattern');
  function resolveTargetEl(target = 'pattern') {
    const raw = String(target || 'pattern').trim();
    const low = raw.toLowerCase();
    if (low === 'surface' || low === '#c3' || low === '#stage3') {
      const drawing = currentEpisode?.diagnostics?.surfaceView || currentEpisode?.surfaceView;
      if (!surfaceVisible()) return { target: 'surface', reason: 'hidden:surface' };
      if (drawing && deps.surfaceViews?.front() !== drawing) return { target: 'surface', reason: 'view mismatch:surface-view' };
      return { target: 'surface', el: deps.getSurfaceEl?.() || null };
    }
    if (low === 'pattern' || low === '#c2' || low === '#stage2') {
      if (deps.isShown2?.() === false) return { target: 'pattern', reason: 'hidden:pattern' };
      return { target: 'pattern', el: deps.getPatternEl?.() || null };
    }
    if (doc && typeof doc.querySelector === 'function' && /^[#.\[]/.test(raw)) {
      return { target: raw, el: doc.querySelector(raw) };
    }
    return { target: raw, el: null };
  }

  function updateBar() {
    if (!barEl || !els) return;
    const ep = currentEpisode;
    const idLabel = currentId ? `#${currentId}` : 'repro';
    const viewLabel = ep ? [ep.sig || '?', ep.print || '', ep.chart || ''].filter(Boolean).join(' · ') : '';
    const devLabel = ep ? (ep.device?.autoName || ep.device?.model || ep.device?.os || ep.device?.deviceClass || ep.deviceName || '') : '';
    els.title.textContent = [idLabel, viewLabel].filter(Boolean).join('  ');
    els.meta.textContent = [devLabel, ep ? `Orig: ${formatOrigSummary(ep)}` : ''].filter(Boolean).join(' · ');
    const stMap = {
      loading: 'Loading episode…',
      ready: 'Ready',
      running: 'Replaying…',
      unsupported: `Unsupported: ${lastResult?.missingOp || 'unknown op'}`,
      error: `Error: ${errorMsg || 'failed'}`,
    };
    let stText = stMap[status] || '';
    if (status === 'done' && lastResult) {
      const r = lastResult.replay || {}, o = lastResult.original || {};
      const rPeak = Math.max(r.handoverMaxMs || 0, r.frameWorkMaxMs || 0, r.maxShownLateMs || 0);
      const partTag = lastResult.partial ? ' [partial]' : '';
      stText = `Replay: ${r.skips} skip${r.skips === 1 ? '' : 's'} (${rPeak.toFixed(1)} ms) vs Orig: ${o.skips ?? 0}${partTag}`;
    }
    els.status.textContent = stText;
    els.replayBtn.disabled = running || status === 'loading';
    els.loopBtn.setAttribute('aria-pressed', String(looping));
    els.loopBtn.classList.toggle('is-on', looping);
  }

  function mountBar() {
    if (barEl || !doc?.body) return;
    const mk = (tag, cls, text = '') => {
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      if (text) node.textContent = text;
      if (tag === 'button') node.type = 'button';
      return node;
    };
    const bar = mk('aside', 'repro-bar');
    bar.setAttribute('aria-label', 'Telemetry episode replay');
    const head = mk('div', 'repro-head'), title = mk('span', 'repro-title'), actions = mk('div', 'repro-actions');
    const replayBtn = mk('button', 'repro-btn', '▶ Replay');
    replayBtn.addEventListener('click', () => { if (currentEpisode) run(currentEpisode); else if (currentId) run(currentId); });
    const loopBtn = mk('button', 'repro-btn', '↻ Loop');
    loopBtn.setAttribute('aria-pressed', 'false');
    loopBtn.addEventListener('click', () => { looping = !looping; updateBar(); if (looping && !running && currentEpisode) run(currentEpisode); });
    const closeBtn = mk('button', 'repro-btn repro-close', '✕');
    closeBtn.setAttribute('aria-label', 'Close replay bar');
    closeBtn.addEventListener('click', () => { looping = false; stop(); unmountBar(); });
    actions.appendChild(replayBtn); actions.appendChild(loopBtn); actions.appendChild(closeBtn);
    head.appendChild(title); head.appendChild(actions);
    const meta = mk('div', 'repro-meta'), statusEl = mk('div', 'repro-status');
    bar.appendChild(head); bar.appendChild(meta); bar.appendChild(statusEl);
    doc.body.appendChild(bar);
    barEl = bar; els = { title, meta, status: statusEl, replayBtn, loopBtn, closeBtn };
    updateBar();
  }

  function unmountBar() {
    barEl?.remove?.();
    barEl = null; els = null; active = false;
  }

  async function resolveEpisode(idOrEp) {
    if (idOrEp && typeof idOrEp === 'object') return idOrEp;
    const token = String(idOrEp ?? '').trim();
    if (!token) throw new Error('missing episode id');
    if (token.startsWith('inline:')) {
      const ep = decodeInlineEpisode(token);
      if (!ep) throw new Error('invalid inline episode');
      return ep;
    }
    if (!fetchFn) throw new Error('fetch unavailable');
    const res = await fetchFn(`${apiOrigin}/api/episodes/${encodeURIComponent(token)}`);
    if (!res?.ok) throw new Error(`HTTP ${res ? res.status : 'error'}`);
    const data = await res.json();
    const ep = data?.episode || data;
    if (!ep || typeof ep !== 'object') throw new Error('invalid episode payload');
    return ep;
  }

  async function runTimedFrames(durMs, onStep, onCancel) {
    const startT = clockNow();
    const fallbackSteps = durMs === 0 ? 1 : Math.max(1, Math.round(durMs / 16.6667));
    if (durMs === 0) {
      onStep(1, true);
      return { cancelled: false, steps: 1 };
    }
    let i = 0;
    let prevNow = startT;
    let clockAdvancing = false;
    while (!aborted) {
      await nextRaf();
      if (aborted) {
        onCancel?.();
        return { cancelled: true, steps: i };
      }
      i++;
      const now = clockNow();
      if (now > prevNow) clockAdvancing = true;
      prevNow = now;
      const frac = clockAdvancing
        ? Math.min(1, Math.max(0, (now - startT) / durMs))
        : Math.min(1, i / fallbackSteps);
      const isLast = frac >= 1 - 1e-6
        || (clockAdvancing && now >= startT + durMs - 0.5)
        || (!clockAdvancing && i >= fallbackSteps);
      onStep(isLast ? 1 : frac, isLast);
      if (isLast) return { cancelled: false, steps: i };
    }
    onCancel?.();
    return { cancelled: true, steps: i };
  }

  async function replayPointer(step, nextSchedStart = null) {
    const defaultTarget = (step.op === 'surface-drag' || step.op === 'surface-turn') ? 'surface' : 'pattern';
    const { target, el, reason } = resolveTargetEl(step.target || defaultTarget);
    if (reason) return { unsupported: true, reason, op: step.op, target };
    if (!el || typeof el.dispatchEvent !== 'function') {
      return { ok: false, unsupported: true, reason: `missing-target:${target}`, op: step.op, target };
    }
    const b = getBox(el);
    const x0 = hasNum(step.x0) ? Number(step.x0) : 0.5, y0 = hasNum(step.y0) ? Number(step.y0) : 0.5;
    const x1 = hasNum(step.x1) ? Number(step.x1) : x0 + 0.25, y1 = hasNum(step.y1) ? Number(step.y1) : y0;
    const cx0 = b.left + x0 * b.w, cy0 = b.top + y0 * b.h, cx1 = b.left + x1 * b.w, cy1 = b.top + y1 * b.h;
    const pointerType = step.ptr || 'mouse';
    const pointerId = hasNum(step.pointerId) ? Number(step.pointerId) : 1;
    const durMs = hasNum(step.dt) ? Math.max(0, Number(step.dt)) : 380;
    let lastX = cx0, lastY = cy0;
    const ptr = (type, x, y, buttons) => {
      lastX = x; lastY = y;
      el.dispatchEvent(makeEvent('pointer', type, {
        bubbles: true, cancelable: true, pointerId, pointerType, isPrimary: true, button: 0, buttons, clientX: x, clientY: y,
      }));
    };
    ptr('pointerdown', cx0, cy0, 1);
    const loopRes = await runTimedFrames(
      durMs,
      (rawT) => {
        const u = step.flick ? rawT : (rawT * rawT * (3 - 2 * rawT));
        ptr('pointermove', cx0 + (cx1 - cx0) * u, cy0 + (cy1 - cy0) * u, 1);
      },
      () => ptr('pointercancel', lastX, lastY, 0),
    );
    if (loopRes.cancelled) return { ok: false, cancelled: true, op: step.op, target };
    ptr('pointerup', cx1, cy1, 0);
    const coastMs = hasNum(step.coastMs) ? Math.max(0, Number(step.coastMs)) : (step.flick ? 450 : 0);
    if (coastMs > 0 && !aborted) {
      if (nextSchedStart !== null) {
        const avail = Math.max(0, nextSchedStart - clockNow());
        if (avail > 0) await sleep(Math.min(coastMs, avail));
      } else {
        await sleep(coastMs);
      }
    }
    return { ok: !aborted, cancelled: aborted, op: step.op, target };
  }

  async function replayWheel(step, limitMs = Infinity) {
    const { target, el, reason } = resolveTargetEl(step.target || 'pattern');
    if (reason) return { unsupported: true, reason, op: step.op, target };
    if (!el || typeof el.dispatchEvent !== 'function') {
      return { ok: false, unsupported: true, reason: `missing-target:${target}`, op: step.op, target };
    }
    const b = getBox(el);
    const spec = resolveWheelSpec(step, b);
    const emit = (stepDx, stepDy) => {
      el.dispatchEvent(makeEvent('wheel', 'wheel', {
        bubbles: true,
        cancelable: true,
        clientX: spec.clientX,
        clientY: spec.clientY,
        deltaX: stepDx,
        deltaY: stepDy,
        deltaMode: spec.deltaMode,
        ctrlKey: spec.ctrlKey,
        shiftKey: spec.shiftKey,
        altKey: spec.altKey,
        metaKey: spec.metaKey,
      }));
    };

    const path = recordedWheelPath(step);
    if (path) {
      const start = clockNow();
      for (const [ms, dx, dy] of path) {
        if (aborted) break;
        const wait = start + Math.min(ms, limitMs) - clockNow();
        // Equal timestamps and already-due inputs belong to the same turn.
        if (wait > 0) await sleep(wait);
        if (aborted || ms > limitMs) break;
        emit(dx, dy);
      }
      return { ok: !aborted, cancelled: aborted, op: step.op, target, sampled: true };
    }

    let sentDx = 0, sentDy = 0;
    const emitFrac = (targetFrac, isLast) => {
      const nextDx = spec.dx === 0 ? 0 : (isLast ? spec.dx : spec.dx * targetFrac);
      const nextDy = spec.dy === 0 ? 0 : (isLast ? spec.dy : spec.dy * targetFrac);
      emit(normZero(nextDx - sentDx), normZero(nextDy - sentDy));
      sentDx = nextDx; sentDy = nextDy;
    };

    if (spec.durMs === 0) {
      for (let i = 1; i <= spec.nSteps && !aborted; i++) emitFrac(i / spec.nSteps, i === spec.nSteps);
      return { ok: !aborted, cancelled: aborted, op: step.op, target };
    }

    if (spec.explicitEvents !== null) {
      const gStart = clockNow();
      for (let i = 1; i <= spec.nSteps && !aborted; i++) {
        const targetT = gStart + (spec.durMs * i) / spec.nSteps;
        const waitMs = targetT - clockNow();
        if (waitMs > 0) await sleep(waitMs);
        else await nextRaf();
        if (aborted) return { ok: false, cancelled: true, op: step.op, target };
        emitFrac(i / spec.nSteps, i === spec.nSteps);
      }
      return { ok: !aborted, cancelled: aborted, op: step.op, target };
    }

    const loopRes = await runTimedFrames(spec.durMs, emitFrac);
    if (loopRes.cancelled) return { ok: false, cancelled: true, op: step.op, target };
    return { ok: true, op: step.op, target };
  }

  async function replayTouchPair(contacts, deadline) {
    const { target, el, reason } = resolveTargetEl('pattern');
    if (!el || typeof el.dispatchEvent !== 'function') {
      return { unsupported: true, reason: reason || 'missing-target:pattern', target };
    }
    if (el.dataset?.pinchSupported === 'false' || deps.supportsPinch?.(target) === false) {
      return { unsupported: true, reason: 'pinch-unsupported:pattern', target };
    }
    const box = getBox(el), held = new Map();
    // The first contact is primary. At a shared timestamp, establish the
    // pair before motion, and deliver every move before either finger lifts.
    const events = contacts.flatMap(s => s.touchPath.map(([ms, x, y], i, path) => ({
      at: s.t + ms, finger: s.touchSlot, x: box.left + x * box.w, y: box.top + y * box.h,
      phase: i === 0 ? 0 : i === path.length - 1 ? 2 : 1, cancel: s.cancelled === true,
    }))).sort((a, b) => a.at - b.at || a.phase - b.phase || (a.phase === 2 ? 0 : a.finger - b.finger));
    const send = (type, point, buttons) => el.dispatchEvent(makeEvent('pointer', type, {
      bubbles: true, cancelable: true, pointerType: 'touch', pointerId: point.finger + 1,
      isPrimary: point.finger === 0, button: type === 'pointermove' ? -1 : 0, buttons,
      clientX: point.x, clientY: point.y,
    }));
    // Keep relative spacing even after a late start. The overall cap is
    // still absolute so a delayed pair cannot extend a capped run.
    const origin = clockNow() - events[0].at;
    try {
      for (const point of events) {
        const due = origin + point.at;
        const wait = Math.min(deadline, due) - clockNow();
        if (wait > 0) await sleep(wait);
        if (aborted) return { cancelled: true, target };
        if (due > deadline || clockNow() > deadline) return { capped: true, target };
        if (point.phase === 2) {
          held.delete(point.finger);
          send(point.cancel ? 'pointercancel' : 'pointerup', point, 0);
        } else {
          held.set(point.finger, point);
          send(point.phase === 0 ? 'pointerdown' : 'pointermove', point, 1);
        }
      }
      return { ok: true, target };
    } finally {
      for (const point of held.values()) send('pointercancel', point, 0);
    }
  }

  async function replayZoomPinch(step) {
    const { target, el, reason } = resolveTargetEl(step.target || 'pattern');
    if (reason) return { unsupported: true, reason, op: step.op, target };
    if (!el || typeof el.dispatchEvent !== 'function') {
      return { ok: false, unsupported: true, reason: `missing-target:${target}`, op: 'zoom-pinch', target };
    }
    if (el.dataset?.pinchSupported === 'false' || (typeof deps.supportsPinch === 'function' && !deps.supportsPinch(target))) {
      return { ok: false, unsupported: true, reason: `pinch-unsupported:${target}`, op: 'zoom-pinch', target };
    }
    const b = getBox(el);
    // Legacy recordZoom supplied a canvas-local CSS pixel pair. Explicit
    // normalized fixtures also use x/y. Interpret both axes together.
    const pixels = [step.x, step.y].some(v => hasNum(v) && (v < 0 || v > 1));
    const offset = (v, size) => !hasNum(v) ? size / 2 : pixels ? Math.max(0, Math.min(size, v)) : v * size;
    const cx = hasNum(step.clientX) ? Number(step.clientX) : b.left + offset(step.x, b.w);
    const cy = hasNum(step.clientY) ? Number(step.clientY) : b.top + offset(step.y, b.h);
    const fromZ = hasNum(step.from) && Number(step.from) > 0 ? Number(step.from) : null;
    const toZ = hasNum(step.to) && Number(step.to) > 0 ? Number(step.to) : null;
    let scale = (fromZ !== null && toZ !== null)
      ? (toZ / fromZ)
      : (hasNum(step.scale) && Number(step.scale) > 0 ? Number(step.scale) : null);

    let r0, r1;
    const rawS0 = step.spread0 ?? step.distance0;
    const rawS1 = step.spread1 ?? step.distance1;
    if (hasNum(rawS0) && hasNum(rawS1) && Number(rawS0) > 0 && Number(rawS1) > 0) {
      r0 = Number(rawS0) / 2;
      r1 = Number(rawS1) / 2;
      if (scale === null) scale = r1 / r0;
    } else {
      if (scale === null) scale = 1.5;
      const maxR = Math.max(24, Math.min(b.w, b.h) * 0.42);
      if (scale >= 1) {
        r0 = Math.max(16, Math.min(maxR / scale, maxR * 0.45));
        r1 = r0 * scale;
      } else {
        r1 = Math.max(16, Math.min(maxR * scale, maxR * 0.45));
        r0 = Math.min(maxR, r1 / Math.max(0.05, scale));
      }
    }
    const rot = hasNum(step.rotation) ? Number(step.rotation) : (hasNum(step.angleRad) ? Number(step.angleRad) : 0);
    const durMs = hasNum(step.dt) ? Math.max(0, Number(step.dt)) : 280;
    const ptsAt = (r, ang) => [
      [cx - r * Math.cos(ang), cy - r * Math.sin(ang)],
      [cx + r * Math.cos(ang), cy + r * Math.sin(ang)],
    ];
    let lastPts = ptsAt(r0, 0);
    const sendTouch = (type, id, pt, buttons) => el.dispatchEvent(makeEvent('pointer', type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, button: 0, buttons, clientX: pt[0], clientY: pt[1],
    }));

    sendTouch('pointerdown', 1, lastPts[0], 1);
    sendTouch('pointerdown', 2, lastPts[1], 1);
    const ratio = r1 / Math.max(1e-6, r0);
    const loopRes = await runTimedFrames(
      durMs,
      (rawT) => {
        const r = r0 * Math.pow(ratio, rawT);
        const ang = rot * rawT;
        lastPts = ptsAt(r, ang);
        sendTouch('pointermove', 1, lastPts[0], 1);
        sendTouch('pointermove', 2, lastPts[1], 1);
      },
      () => {
        sendTouch('pointercancel', 1, lastPts[0], 0);
        sendTouch('pointercancel', 2, lastPts[1], 0);
      },
    );
    if (loopRes.cancelled) return { ok: false, cancelled: true, op: 'zoom-pinch', target };
    lastPts = ptsAt(r1, rot);
    sendTouch('pointerup', 1, lastPts[0], 0);
    sendTouch('pointerup', 2, lastPts[1], 0);
    return {
      ok: true,
      op: 'zoom-pinch',
      target,
      center: { x: round2(cx), y: round2(cy) },
      scale: round2(ratio),
      spread0: round2(2 * r0),
      spread1: round2(2 * r1),
    };
  }

  async function replaySlide(step) {
    deps.setDecompose?.(true);
    const cardsEl = deps.getCardsEl?.();
    if (!cardsEl || typeof cardsEl.querySelector !== 'function') {
      return { ok: false, unsupported: true, reason: 'missing-target:cards', op: 'slide', target: 'cards' };
    }
    const param = step.param === 'tw' ? 'tw' : 'len';
    let slider = step.cutId ? (cardsEl.querySelector(`#${param}${step.cutId}`) || cardsEl.querySelector(`.card[data-cut="${step.cutId}"] input[type="range"]`)) : null;
    if (!slider) slider = cardsEl.querySelector('input[type="range"]');
    if (!slider) {
      return { ok: false, unsupported: true, reason: 'missing-slider', op: 'slide', target: 'cards' };
    }
    const min = Number(slider.min), max = Number(slider.max), cur = Number(slider.value);
    const from = hasNum(step.from) ? Number(step.from) : (Number.isFinite(cur) ? cur : 1);
    let to = hasNum(step.to) ? Number(step.to) : from;
    if (Math.abs(to - from) < 1e-4 && Number.isFinite(min) && Number.isFinite(max)) {
      to = from + (max - min) * 0.25;
      if (to > max) to = from - (max - min) * 0.25;
    }
    const durMs = hasNum(step.dt) ? Math.max(0, Number(step.dt)) : 600;
    const loopRes = await runTimedFrames(durMs, (rawT) => {
      slider.value = String(from + (to - from) * rawT);
      slider.dispatchEvent(makeEvent('event', 'input', { bubbles: true }));
    });
    if (loopRes.cancelled) return { ok: false, cancelled: true, op: 'slide', target: 'cards' };
    slider.dispatchEvent(makeEvent('event', 'change', { bubbles: true }));
    return { ok: true, op: 'slide', target: 'cards' };
  }

  async function replayIdle(durMs = 1500, op = 'idle', opts = {}) {
    const targetDurMs = hasNum(durMs) && Number(durMs) >= 0 ? Number(durMs) : 1500;
    const capMs = hasNum(opts.maxDurationMs) && Number(opts.maxDurationMs) > 0 ? Number(opts.maxDurationMs) : null;
    const capped = capMs !== null && targetDurMs > capMs;
    const effectiveDurMs = capped ? capMs : targetDurMs;
    const startT = clockNow();
    const tEnd = startT + effectiveDurMs;
    while (!aborted && clockNow() < tEnd) {
      await sleep(Math.min(250, Math.max(1, tEnd - clockNow())));
    }
    return {
      ok: !aborted,
      cancelled: aborted,
      capped,
      partialReason: capped ? `capped at ${capMs} ms (recorded ${Math.round(targetDurMs)} ms)` : null,
      op,
      target: 'page',
      replayedDurationMs: round2(clockNow() - startT),
    };
  }

  // Replay the page's layout only. Never ask for native fullscreen or
  // leave a browser session the user already owns (even on an off step).
  function applyFullscreen(on) {
    if (!deps.isFull || !deps.setFull || doc?.fullscreenElement || doc?.webkitFullscreenElement) return false;
    if (deps.isFull() !== on) deps.setFull(on, { screen: false });
    return deps.isFull() === on;
  }

  function replayMenu(op, to) {
    const target = menuButton(op);
    const button = doc?.getElementById?.(target);
    if (!button || !['open', 'close'].includes(to)) {
      return { unsupported: true, target, reason: !button ? `missing-target:${target}` : `unknown state:${op}` };
    }
    const current = () => button.getAttribute?.('aria-expanded');
    const wanted = String(to === 'open');
    if (current() === String(to !== 'open') && !button.disabled) button.click?.();
    return current() === wanted ? { ok: true, target } : { unsupported: true, target, reason: `unavailable:${target}` };
  }

  function startPlay(spec, effectiveDurMs, restart = false) {
    const hasCustomPath = spec.rate !== null || spec.dir !== null;
    const hasCustomPlay = hasCustomPath || spec.speed !== null || spec.startPhase !== null;
    if (hasCustomPath) {
      const pathPatch = {
        ...(spec.rate !== null ? { rate: spec.rate } : {}),
        ...(spec.dir !== null ? { dir: spec.dir } : {}),
      };
      if (typeof deps.setPath === 'function') deps.setPath(pathPatch);
      else if (win?.orbiflow?.path && typeof win.orbiflow.path.set === 'function') win.orbiflow.path.set(pathPatch);
    }
    if (hasCustomPlay && typeof deps.setPlayPhase === 'function') {
      deps.setPlayPhase({ startPhase: spec.startPhase, dir: spec.dir, rate: spec.rate, speed: spec.speed });
    }

    const playOpts = {
      rate: spec.rate,
      speed: spec.speed,
      dir: spec.dir,
      startPhase: spec.startPhase,
      durationMs: effectiveDurMs,
    };
    const goOn = deps.goOn || win?.orbiflow?.goOn;
    if (!restart && deps.getView?.()?.playing && !hasCustomPlay) return { startedHere: false, playOpts };
    const btn = deps.getPlayBtn?.();
    let started;
    if (hasCustomPlay && typeof goOn === 'function') started = goOn(true, Infinity, spec.speed ?? 0);
    else if (!hasCustomPlay && !restart && btn?.click) btn.click();
    else if (typeof deps.setPlay === 'function') started = deps.setPlay(true, playOpts);
    else if (typeof goOn === 'function') started = goOn(true, Infinity, spec.speed ?? 0);
    else if (btn?.click && !deps.getView?.()?.playing) btn.click();
    else started = false;
    if (started === false || (restart && deps.getView?.()?.playing === false)) {
      return { unsupported: true, reason: 'unavailable:play', target: 'pattern' };
    }
    return { startedHere: true, playOpts };
  }

  function endPlay(playOpts) {
    if (typeof deps.goOn === 'function') deps.goOn(false);
    else if (typeof deps.setPlay === 'function') deps.setPlay(false, playOpts);
    else if (typeof win?.orbiflow?.goOn === 'function') win.orbiflow.goOn(false);
    else if (deps.getView?.()?.playing && deps.getPlayBtn?.()?.click) deps.getPlayBtn().click();
    else return { unsupported: true, reason: 'missing-target:play', target: 'pattern' };
    return deps.getView?.()?.playing
      ? { unsupported: true, reason: 'unavailable:pause', target: 'pattern' }
      : { ok: true, target: 'pattern' };
  }

  async function replayPlay(playSpec, opts = {}) {
    const spec = (playSpec && typeof playSpec === 'object') ? playSpec : { durationMs: hasNum(playSpec) ? Number(playSpec) : 2000, recordedDurationMs: hasNum(playSpec) ? Number(playSpec) : null, rate: null, speed: null, dir: null, startPhase: null };
    const targetDurMs = hasNum(spec.durationMs) && Number(spec.durationMs) > 0 ? Number(spec.durationMs) : 2000;
    const capMs = hasNum(opts.maxPlayDurationMs) && Number(opts.maxPlayDurationMs) > 0
      ? Number(opts.maxPlayDurationMs)
      : (hasNum(opts.maxDurationMs) && Number(opts.maxDurationMs) > 0 ? Number(opts.maxDurationMs) : null);
    const capped = capMs !== null && targetDurMs > capMs;
    const effectiveDurMs = capped ? capMs : targetDurMs;

    const started = startPlay(spec, effectiveDurMs);
    if (started.unsupported) return started;
    const startT = clockNow();
    const tEnd = startT + effectiveDurMs;
    while (!aborted && clockNow() < tEnd) {
      await sleep(Math.min(250, Math.max(1, tEnd - clockNow())));
    }
    if (started.startedHere) endPlay(started.playOpts);
    const actualMs = round2(clockNow() - startT);
    const partialReason = capped
      ? `capped at ${capMs} ms (recorded ${Math.round(spec.recordedDurationMs ?? targetDurMs)} ms)`
      : (aborted && actualMs < targetDurMs ? `aborted at ${actualMs} ms (recorded ${Math.round(spec.recordedDurationMs ?? targetDurMs)} ms)` : null);
    return {
      ok: !aborted,
      cancelled: aborted,
      capped,
      partialReason,
      op: 'play',
      target: 'pattern',
      replayedDurationMs: actualMs,
      playConfig: {
        durationMs: effectiveDurMs,
        recordedDurationMs: spec.recordedDurationMs ?? targetDurMs,
        rate: spec.rate,
        speed: spec.speed,
        dir: spec.dir,
        startPhase: spec.startPhase,
      },
    };
  }

  // A boundary episode may start with its control already selected in
  // the address. Reopening a guest would lose the recorded position.
  function replaySurfaceControl({ op, to }) {
    const target = op === 'tab' && to === 'pattern' ? 'pattern' : 'surface';
    const unsupported = { unsupported: true, reason: 'unavailable:' + op, target };
    const ok = { ok: true, target };
    if (op === 'tab') {
      if (!deps.getMainTab || !['surface', 'pattern'].includes(to)) return unsupported;
      if (deps.getMainTab() !== to) deps.setMain?.(to);
      return deps.getMainTab() === to ? ok : unsupported;
    }
    if (op === 'surface-view') {
      const views = deps.surfaceViews;
      if (!views || typeof to !== 'string' || !to || !surfaceVisible()) return unsupported;
      if (views.front() !== to && !views.set(to)) return unsupported;
      return views.front() === to ? ok : unsupported;
    }
    if (op === 'decompose') {
      if (!['on', 'off'].includes(to)) return unsupported;
      const on = to === 'on';
      if (deps.getView?.()?.decomposing !== on) deps.setDecompose?.(on);
      return deps.getView?.()?.decomposing === on ? ok : unsupported;
    }
    const guest = deps.guests?.[op];
    if (!guest || !['open', 'close'].includes(to)) return unsupported;
    const open = to === 'open';
    if (guest.isOpen() !== open) guest[to]();
    return guest.isOpen() === open ? ok : unsupported;
  }

  // The logger uses tc for both card presses and changes of assignment.
  // The console setter clears on a failed parse. Only pass it a complete
  // address value or an explicit clear. Older traces cut fields at 48.
  function replayTc({ from = '', to, id, label }) {
    const unsupported = { unsupported: true, target: 'pattern', reason: 'unavailable:tc' };
    const valid = text => {
      if (text === '') return true;
      if (typeof text !== 'string' || text.length >= 48) return false;
      const assignment = tcParse(text);
      return assignment && tcText(assignment) === text;
    };
    if (id || label || from === to || !valid(from) || !valid(to)) return unsupported;
    const current = deps.tc?.();
    // Setting even the same assignment starts the fluid over.
    if (current !== to && (current !== from || deps.tc(to) !== to)) return unsupported;
    return { ok: true, target: 'pattern' };
  }

  function replayCut(step, ep, trace) {
    const target = 'surface';
    const unsupported = { unsupported: true, target, reason: 'cut selection unavailable' };
    if (!deps.cutSelection || !deps.chooseEnd || !deps.getView?.()?.decomposing) return unsupported;
    if (step.op === 'cut-select') {
      if (!/^(?:[a-zA-Z0-9]|clear)$/.test(step.cutId || '') || !deps.chooseEnd(step.cutId)) return unsupported;
      return 's=' + deps.cutSelection() === step.to ? { ok: true, target } : unsupported;
    }
    if (step.label === 'apply') {
      if (!/^[a-zA-Z0-9]{2}$/.test(step.cutId || '') || deps.cutSelection() !== step.cutId) return unsupported;
      return deps.applyCut?.() ? { ok: true, target } : unsupported;
    }
    // Old reports like 15946 recorded the button but no selection taps.
    // Recover only an unambiguous final highlight on an unchanged model.
    const start = ep.startUrlHash, end = ep.urlHash || ep.url;
    if (step.label !== 'cut' || trace.length !== 1 || !start || !end || !readRawParam('k', start)
        || ['k', 'p', 'c'].some(key => readRawParam(key, start) !== readRawParam(key, end))) return unsupported;
    const selection = readRawParam('s', end);
    if (!/^[a-zA-Z0-9]{1,2}$/.test(selection || '') || !deps.chooseEnd('clear')) return unsupported;
    for (const token of selection) if (!deps.chooseEnd(token)) return unsupported;
    return deps.cutSelection() === selection
      ? { ok: true, target, partialReason: 'restored final Cut highlight, selection taps unavailable' } : unsupported;
  }

  async function executeTrace(ep, opts = {}, fullscreenReady = true) {
    // A contact spanning reports has no matching down/up pair here. Retain
    // the other steps' indexes and timing, even when observations overlap.
    let incompletePointer = false;
    const { trace: grouped, pairs, incomplete } = pairTouches(ep.trace);
    const recorded = grouped.map(s => {
      if (s?.op === 'pointer-motion') { incompletePointer = true; return null; }
      return PLAY_OBSERVATIONS.has(s?.op) ? null : s;
    });
    const order = traceOrder(recorded);
    const trace = order.map(i => recorded[i]);
    const t0 = clockNow();
    const expectedActions = [];
    const executedActions = [];
    const unsupportedOps = [];
    const unsupportedDetails = [];
    const steps = [];
    const overlaps = [];
    let maxLatenessMs = 0;
    let partial = false;
    let partialReason = null;
    let playConfig = null;
    let recordedDurationMs = resolveRecordedDurationMs(ep);
    const recordedFrames = resolveRecordedFrames(ep, recordedDurationMs);
    let explicitCapMs = hasNum(opts.maxDurationMs) && Number(opts.maxDurationMs) > 0 ? Number(opts.maxDurationMs) : null;

    if (ep.decomposing) deps.setDecompose?.(true);

    const recordUnsupported = (op, reason, idx = 0, target = null, timing = {}) => {
      if (!unsupportedOps.includes(op)) unsupportedOps.push(op);
      unsupportedDetails.push({ index: idx, op, target, reason });
      steps.push({ index: idx, op, target, ...timing, status: 'unsupported', reason });
    };

    if (incomplete || incompletePointer || trace.some(s => s?.op)) {
      // Menus are absent from the URL. A leading close tells us which was
      // already open at entry, including when the episode starts mid-visit.
      const firstMenu = trace.find(s => menuButton(s?.op));
      if (firstMenu?.to === 'close') replayMenu(firstMenu.op, 'open');
      let playEdge = null;
      let hasPlayEdge = false;
      let prevSchedEnd = 0;
      let prevStepOp = null;
      let prevStepIdx = -1;
      let maxSchedEndRel = 0;

      for (let pos = 0; pos < trace.length; pos++) {
        const i = order[pos], step = trace[pos];
        const op = String(step.op);
        expectedActions.push(op);
        const stepT = hasNum(step.t) ? Math.max(0, Number(step.t)) : Math.max(0, clockNow() - t0);
        const edge = op === 'play' && step.to != null;
        const stepDt = edge ? 0 : hasNum(step.dt) ? Math.max(0, Number(step.dt)) : defaultDtForOp(op);
        const schedStart = t0 + stepT;
        const schedEnd = schedStart + stepDt;
        if (stepT + stepDt > maxSchedEndRel) maxSchedEndRel = stepT + stepDt;

        const nextStep = trace.slice(pos + 1).find((s) => s && s.op && hasNum(s.t));
        const nextSchedStart = nextStep ? (t0 + Math.max(0, Number(nextStep.t))) : null;

        const overlapMs = prevStepIdx >= 0 && prevSchedEnd > schedStart ? round2(prevSchedEnd - schedStart) : 0;
        if (overlapMs > 0) {
          overlaps.push({
            stepIndex: i,
            prevIndex: prevStepIdx,
            op,
            prevOp: prevStepOp,
            scheduledStartMs: round2(stepT),
            prevScheduledEndMs: round2(prevSchedEnd - t0),
            overlapMs,
          });
        }

        if (aborted) {
          steps.push({ index: i, op, scheduledStartMs: round2(stepT), scheduledEndMs: round2(stepT + stepDt), overlapMs, status: 'cancelled' });
          continue;
        }

        if (explicitCapMs !== null && stepT >= explicitCapMs) {
          partial = true;
          partialReason = partialReason || `capped at ${explicitCapMs} ms`;
          steps.push({ index: i, op, scheduledStartMs: round2(stepT), scheduledEndMs: round2(stepT + stepDt), overlapMs, status: 'capped' });
          continue;
        }

        const waitMs = schedStart - clockNow();
        if (waitMs > 0) await sleep(waitMs);
        if (aborted) {
          steps.push({ index: i, op, scheduledStartMs: round2(stepT), scheduledEndMs: round2(stepT + stepDt), overlapMs, status: 'cancelled' });
          continue;
        }

        const actualStart = clockNow();
        const latenessMs = round2(Math.max(0, actualStart - schedStart));
        if (latenessMs > maxLatenessMs) maxLatenessMs = latenessMs;

        let stepRes;
        if (pairs.has(i)) {
          stepRes = await replayTouchPair(pairs.get(i), t0 + (explicitCapMs ?? Infinity));
        } else if (POINTER_OPS.has(op)) {
          stepRes = await replayPointer(step, nextSchedStart);
        } else if (op === 'wheel' || op === 'zoom') {
          const limitMs = (explicitCapMs ?? Infinity) - stepT;
          stepRes = await replayWheel(step, limitMs);
          if (stepRes.sampled && stepDt > limitMs) {
            partial = true;
            partialReason ||= `capped at ${explicitCapMs} ms`;
          }
        } else if (op === 'zoom-pinch') {
          stepRes = await replayZoomPinch(step);
        } else if (op === 'slide') {
          stepRes = await replaySlide(step);
        } else if (op === 'jetStyle') {
          const style = parseJetStyle(step.to);
          const applied = style && jetStyleToken(deps.jetStyle?.(style)) === step.to;
          stepRes = applied ? { ok: true } : { unsupported: true, reason: 'unavailable:jetStyle' };
        } else if (op === 'wells') {
          const n = Number(step.to);
          const applied = hasNum(step.to) && Number.isInteger(n) && n >= 0 && deps.jetWells?.(n)?.count === n;
          stepRes = applied ? { ok: true } : { unsupported: true, reason: 'unavailable:wells' };
        } else if (op === 'tc') {
          stepRes = replayTc(step);
        } else if (VIEW_ENTRY.has(op)) {
          // The logger puts the entry at t=0 and the address already
          // opens there. Re-applying the print would reset the motion.
          const key = op === 'orbifold' ? 'sig' : op;
          const view = deps.getView?.();
          // Older reports stamped the first step after reading the GPU and UI.
          const entry = stepT === 0 || (pos === 0 && stepT <= 16);
          const matches = view && entry && step.to && view[key] === step.to
            && (!step.chart || view.chart === step.chart) && (!step.print || view.print === step.print);
          stepRes = matches ? { ok: true } : { unsupported: true, reason: 'view mismatch:' + op };
        } else if (op === 'cut-select' || op === 'cut') {
          stepRes = replayCut(step, ep, trace);
          if (stepRes.partialReason) { partial = true; partialReason ||= stepRes.partialReason; }
        } else if (SURFACE_CONTROLS.has(op)) {
          stepRes = replaySurfaceControl(step);
        } else if (op === 'marks') {
          // Apply the recorded state even if this print has a different
          // default. A diagram may refuse a change. Check the result.
          const available = ['on', 'off'].includes(step.to) && deps.setMarks && deps.marksOn;
          const on = step.to === 'on';
          if (available) deps.setMarks(on);
          stepRes = available && deps.marksOn() === on
            ? { ok: true, target: 'pattern' }
            : { unsupported: true, target: 'pattern', reason: 'unavailable:marks' };
        } else if (op === 'fullscreen') {
          stepRes = fullscreenReady && ['on', 'off'].includes(step.to) && applyFullscreen(step.to === 'on')
            ? { ok: true, target: 'page' }
            : { unsupported: true, target: 'page', reason: 'unavailable:fullscreen' };
        } else if (menuButton(op)) {
          stepRes = replayMenu(op, step.to);
        } else if (edge) {
          // A zero-length Play control changes state now. Later gestures, menus
          // and restarts run at their own times, while motion continues.
          if (step.to === 'off') {
            stepRes = endPlay(playEdge);
            playEdge = null;
          } else if (step.to === 'on') {
            const next = trace.slice(pos + 1).find(s => s?.op === 'play' && hasNum(s.t));
            const end = next ? Number(next.t) : recordedDurationMs;
            const span = end === null ? null : Math.max(0, end - stepT);
            const playLimit = Number(opts.maxPlayDurationMs);
            if (playLimit > 0 && (span === null || playLimit < span)) {
              explicitCapMs = Math.min(explicitCapMs ?? Infinity, stepT + playLimit);
            }
            const duration = Math.min(span ?? Infinity, (explicitCapMs ?? Infinity) - stepT);
            stepRes = startPlay(resolvePlaySpec(ep, step), Number.isFinite(duration) ? duration : null, true);
            if (!stepRes.unsupported) {
              playEdge = stepRes.playOpts;
              playConfig = { ...playEdge, recordedDurationMs: span };
            }
          } else stepRes = { unsupported: true, reason: 'unknown state:play' };
          if (!stepRes.unsupported) hasPlayEdge = true;
        } else if (op === 'play') {
          stepRes = await replayPlay(resolvePlaySpec(ep, step), opts);
          if (stepRes.playConfig) playConfig = stepRes.playConfig;
          if (stepRes.capped) { partial = true; partialReason = stepRes.partialReason || partialReason; }
        } else if (IDLE_OPS.has(op)) {
          stepRes = await replayIdle(stepDt, op, opts);
          if (stepRes.capped) { partial = true; partialReason = stepRes.partialReason || partialReason; }
        } else {
          stepRes = { ok: false, unsupported: true, reason: `unsupported op: ${op}`, op };
        }

        const actualEnd = clockNow();
        const timing = {
          ...(pairs.has(i) && { touchPair: step.touchPair }),
          scheduledStartMs: round2(stepT),
          scheduledEndMs: round2(stepT + stepDt),
          actualStartMs: round2(actualStart - t0),
          actualEndMs: round2(actualEnd - t0),
          latenessMs,
          overlapMs,
        };
        if (stepRes.unsupported) {
          recordUnsupported(op, stepRes.reason || `unsupported op: ${op}`, i, stepRes.target || step.target || null, timing);
        } else if (stepRes.cancelled || aborted) {
          steps.push({ index: i, op, target: stepRes.target || step.target || null, ...timing, status: 'cancelled' });
        } else if (pairs.has(i) && stepRes.capped) {
          partial = true;
          partialReason ||= `capped at ${explicitCapMs} ms`;
          steps.push({ index: i, op, target: stepRes.target, ...timing, status: 'capped' });
        } else {
          executedActions.push(op);
          steps.push({ index: i, op, target: stepRes.target || step.target || null, ...timing, status: 'executed' });
        }

        if (schedEnd > prevSchedEnd) {
          prevSchedEnd = schedEnd;
          prevStepOp = op;
          prevStepIdx = i;
        }
      }

      // An early release can leave most of a gesture's motion ahead.
      // Observe the recorded tail, including coast and any late probes.
      const hasTail = executedActions.length && !unsupportedOps.length && Number(ep.durationMs) > 0;
      if ((hasPlayEdge || hasTail) && !aborted) {
        if (recordedDurationMs === null || (explicitCapMs !== null && explicitCapMs < recordedDurationMs)) {
          partial = true;
          partialReason ||= recordedDurationMs === null ? 'missing Play duration' : `capped at ${explicitCapMs} ms`;
        }
        const end = Math.min(recordedDurationMs ?? maxSchedEndRel, explicitCapMs ?? Infinity);
        const remaining = t0 + end - clockNow();
        if (remaining > 0) await sleep(remaining);
      }
      if (playEdge) endPlay(playEdge);
      if (recordedDurationMs === null && maxSchedEndRel > 0) recordedDurationMs = Math.round(maxSchedEndRel);
      const totalElapsedMs = round2(clockNow() - t0);
      if (aborted && recordedDurationMs !== null && totalElapsedMs < recordedDurationMs) {
        partial = true;
        partialReason = partialReason || `aborted at ${totalElapsedMs} ms (recorded ${recordedDurationMs} ms)`;
      }
      if (executedActions.includes('fullscreen')) {
        partial = true;
        partialReason = ['app fullscreen layout only, native viewport unverified', partialReason].filter(Boolean).join(', ');
      }
      if (incompletePointer) {
        partial = true;
        partialReason = ['incomplete pointer motion omitted', partialReason].filter(Boolean).join(', ');
      }
      if (overlaps.some(pair => POINTER_OPS.has(pair.op) && POINTER_OPS.has(pair.prevOp))) {
        partial = true;
        partialReason = ['overlapping pointers replayed in sequence', partialReason].filter(Boolean).join(', ');
      }
      return {
        expectedActions,
        executedActions,
        unsupportedOps,
        unsupportedDetails,
        partial,
        partialReason,
        recordedDurationMs,
        replayedDurationMs: totalElapsedMs,
        recordedFrames,
        playConfig,
        timeline: {
          originMs: round2(t0),
          totalElapsedMs,
          maxLatenessMs,
          overlaps,
          cancelled: aborted,
          ...(aborted ? { cancelledAtMs: totalElapsedMs } : {}),
          steps,
        },
      };
    }

    // Older episodes may only identify an action. Keep the compatibility
    // gestures but distinguish them from a replay of the recorded inputs.
    const actions = Array.isArray(ep.actions) ? ep.actions.map((a) => String(a).toLowerCase().trim()).filter(a => a && !PLAY_OBSERVATIONS.has(a)) : [];
    const rawPrimary = String(ep.primaryAction || '').toLowerCase().trim();
    const primary = PLAY_OBSERVATIONS.has(rawPrimary) ? '' : rawPrimary;
    const activeActions = actions.filter((a) => !IDLE_OPS.has(a));
    const isExplicitIdle = !ep.playing && activeActions.length === 0 && (
      IDLE_OPS.has(primary)
      || (actions.length > 0 && actions.every((a) => IDLE_OPS.has(a)))
      || (!primary && actions.length === 0)
    );

    let fallbackOp = null;
    let fallbackRes = null;

    if (isExplicitIdle) {
      fallbackOp = primary || actions[0] || 'idle';
      expectedActions.push(fallbackOp);
      fallbackRes = await replayIdle(recordedDurationMs ?? 1500, fallbackOp, opts);
    } else if (ep.playing || primary === 'play' || actions.includes('play')) {
      fallbackOp = 'play';
      expectedActions.push('play');
      fallbackRes = await replayPlay(resolvePlaySpec(ep, null), opts);
      if (fallbackRes.playConfig) playConfig = fallbackRes.playConfig;
    } else if (primary === 'zoom-pinch' || actions.includes('zoom-pinch')) {
      fallbackOp = 'zoom-pinch';
      expectedActions.push('zoom-pinch');
      const z0 = hasNum(ep.diagnostics?.zoomRange?.start) ? Number(ep.diagnostics.zoomRange.start) : (hasNum(ep.zoom) ? Number(ep.zoom) : 1);
      const z1 = hasNum(ep.diagnostics?.zoomRange?.end) && Math.abs(Number(ep.diagnostics.zoomRange.end) - z0) > 1e-3
        ? Number(ep.diagnostics.zoomRange.end)
        : z0 * 1.5;
      fallbackRes = await replayZoomPinch({ op: 'zoom-pinch', from: z0, to: z1, dt: recordedDurationMs ? Math.min(recordedDurationMs, 2000) : 320, x: 0.5, y: 0.5 });
    } else if (primary === 'slide' || actions.includes('slide')) {
      fallbackOp = 'slide';
      expectedActions.push('slide');
      fallbackRes = await replaySlide({ op: 'slide', param: 'len', dt: 700 });
    } else if (primary === 'wheel' || primary === 'zoom' || actions.includes('wheel') || actions.includes('zoom')) {
      fallbackOp = (primary === 'zoom' || actions.includes('zoom')) ? 'zoom' : 'wheel';
      expectedActions.push(fallbackOp);
      fallbackRes = await replayWheel({ op: fallbackOp, dx: 0, dy: fallbackOp === 'zoom' ? -120 : 220, dt: 360 });
    } else if (primary === 'surface-drag' || primary === 'surface-turn' || actions.includes('surface-drag') || actions.includes('surface-turn')) {
      fallbackOp = (primary === 'surface-turn' || actions.includes('surface-turn')) ? 'surface-turn' : 'surface-drag';
      expectedActions.push(fallbackOp);
      fallbackRes = await replayPointer({ op: fallbackOp, target: 'surface', x0: 0.3, y0: 0.5, x1: 0.7, y1: 0.4, dt: 400, flick: false });
    } else if (primary === 'paint' || primary === 'drag' || actions.includes('paint') || actions.includes('drag')) {
      fallbackOp = (primary === 'paint' || actions.includes('paint')) ? 'paint' : 'drag';
      expectedActions.push(fallbackOp);
      fallbackRes = await replayPointer({ op: fallbackOp, target: 'pattern', x0: 0.3, y0: 0.5, x1: 0.72, y1: 0.45, dt: 420, flick: true });
    } else {
      fallbackOp = primary || activeActions[0] || 'unknown';
      expectedActions.push(fallbackOp);
      fallbackRes = { ok: false, unsupported: true, reason: `unsupported op: ${fallbackOp}`, op: fallbackOp };
    }

    const totalElapsedMs = round2(clockNow() - t0);
    if (fallbackRes?.ok && !isExplicitIdle && fallbackOp !== 'play') {
      partial = true;
      partialReason = `synthetic ${fallbackOp} gesture, no input trace`;
    }
    if (fallbackRes?.capped) {
      partial = true;
      partialReason = fallbackRes.partialReason || partialReason;
    }
    if (aborted && recordedDurationMs !== null && totalElapsedMs < recordedDurationMs) {
      partial = true;
      partialReason = partialReason || fallbackRes?.partialReason || `aborted at ${totalElapsedMs} ms (recorded ${recordedDurationMs} ms)`;
    }
    if (fallbackRes?.unsupported) {
      recordUnsupported(fallbackOp, fallbackRes.reason || `unsupported op: ${fallbackOp}`, 0, fallbackRes.target || null, {
        scheduledStartMs: 0,
        actualStartMs: 0,
        actualEndMs: totalElapsedMs,
        latenessMs: 0,
        overlapMs: 0,
      });
    } else if (fallbackRes?.cancelled || aborted) {
      steps.push({ index: 0, op: fallbackOp, target: fallbackRes?.target || null, scheduledStartMs: 0, actualStartMs: 0, actualEndMs: totalElapsedMs, latenessMs: 0, overlapMs: 0, status: 'cancelled' });
    } else {
      executedActions.push(fallbackOp);
      steps.push({ index: 0, op: fallbackOp, target: fallbackRes?.target || null, scheduledStartMs: 0, actualStartMs: 0, actualEndMs: totalElapsedMs, latenessMs: 0, overlapMs: 0, status: 'executed' });
    }

    return {
      expectedActions,
      executedActions,
      unsupportedOps,
      unsupportedDetails,
      partial,
      partialReason,
      recordedDurationMs,
      replayedDurationMs: totalElapsedMs,
      recordedFrames,
      playConfig,
      timeline: {
        originMs: round2(t0),
        totalElapsedMs,
        maxLatenessMs: 0,
        overlaps,
        cancelled: aborted,
        ...(aborted ? { cancelledAtMs: totalElapsedMs } : {}),
        steps,
      },
    };
  }

  const pauseSkipLog = () => {
    if (deps.skipLog?.beginReplay) deps.skipLog.beginReplay();
    else deps.skipLog?.setPaused?.(true);
  };

  async function run(idOrEp, opts = {}) {
    if (running) stop();
    let motionMeter;
    aborted = false; active = true; running = true; status = 'loading'; errorMsg = '';
    if (opts.mount !== false) mountBar();
    updateBar();
    try {
      const ep = await resolveEpisode(idOrEp);
      currentEpisode = ep;
      if (ep.id != null) currentId = String(ep.id);
      else if (typeof idOrEp === 'string' || typeof idOrEp === 'number') currentId = String(idOrEp).startsWith('inline:') ? 'inline' : String(idOrEp);
      pauseSkipLog();
      status = 'running'; updateBar();
      // The address omits fullscreen. setFull logs only actual changes,
      // so a first exit means earlier gestures used the enlarged layout.
      // Set it before the warm-up frames. Never rewind an ongoing Play.
      const firstFull = Array.isArray(ep.trace) && ep.trace.find(s => s?.op === 'fullscreen');
      const trim = ep.diagnostics?.transportTrim ?? ep.transportTrim;
      const fullscreenReady = !firstFull || !['on', 'off'].includes(firstFull.to) || trim?.traceDropped > 0 ||
        applyFullscreen(firstFull.to === 'off');
      await nextRaf(); await nextRaf();
      // Use the same window for the sync monitor, draw clock and scene.
      // A running print keeps drawing through both warm-up and settling.
      deps.resetMetrics?.();
      const baseline = deps.getFidelity?.();
      motionMeter = deps.beginMotionReplay?.();
      const traceStart = clockNow();
      // A cold run can start before the first draw. Keep this time visible
      // even when there are no two frames yet to form a measured draw gap.
      const pending = deps.pendingShaders?.();
      let shadersReadyMs = null;
      pending?.then(() => { shadersReadyMs = round2(clockNow() - traceStart); });
      const traceOutcome = await executeTrace(ep, opts, fullscreenReady);
      // Detach from new draws. The GPU may still deliver observations
      // for the last draws of the trace during the normal settling delay.
      motionMeter?.detach();
      const visual = visualReadings(deps.getFidelity?.(), baseline);
      const st = deps.getSync ? deps.getSync() : {};
      const lat = deps.getLatency ? deps.getLatency() : {};
      const perfSum = deps.getPerfSummary ? deps.getPerfSummary(180) : null;
      const startup = pending ? { shadersReadyMs } : {};
      const gap = lat?.drawGap;
      const gapTiming = replayGapTiming(gap, st, traceStart, deps.getPerfFrames);
      const account = formatSkipAccount(st, null, st.frames).fields;
      if (!aborted && traceOutcome.unsupportedOps.length === 0) {
        await sleep(Number.isFinite(opts.settleAfterMs) ? opts.settleAfterMs : 600);
      }
      const motion = motionMeter?.snapshot();

      let maxHandoverMs = typeof st.handoverMs === 'object' && st.handoverMs !== null ? Number(st.handoverMs.worst ?? st.handoverMs.usual ?? 0) : Number(st.handoverMs ?? 0);
      let maxShownLateMs = 0;
      for (const ev of (Array.isArray(st.events) ? st.events : [])) {
        const hm = Number(ev && (ev.handedMs ?? ev.handoverMs ?? 0)), sm = Number(ev?.shownMs);
        if (Number.isFinite(hm) && hm > maxHandoverMs) maxHandoverMs = hm;
        if (Number.isFinite(sm) && sm > maxShownLateMs) maxShownLateMs = sm;
      }
      const rate = [lat?.fps, st.fps, lat?.recentFps].find(v => Number.isFinite(v) && v > 0);
      const fps = rate ? +rate.toFixed(1) : null;
      const finalStatus = aborted
        ? 'aborted'
        : (traceOutcome.unsupportedOps.length > 0 ? 'unsupported' : 'done');
      const replayedFrames = Number(st.frames) || 0;
      const result = {
        id: currentId,
        status: finalStatus,
        ...(traceOutcome.unsupportedOps.length > 0 ? {
          missingOp: traceOutcome.unsupportedOps[0],
          unsupportedOps: traceOutcome.unsupportedOps,
          unsupportedDetails: traceOutcome.unsupportedDetails,
        } : {}),
        ...replayParity({ status: finalStatus, partial: traceOutcome.partial, partialReason: traceOutcome.partialReason,
          timeline: traceOutcome.timeline }, ep.diagnostics?.transportTrim ?? ep.transportTrim, ep),
        cancelled: aborted,
        recordedDurationMs: traceOutcome.recordedDurationMs,
        replayedDurationMs: traceOutcome.replayedDurationMs,
        recordedFrames: traceOutcome.recordedFrames,
        replayedFrames,
        expectedActions: traceOutcome.expectedActions,
        executedActions: traceOutcome.executedActions,
        ...(traceOutcome.playConfig ? { play: traceOutcome.playConfig } : {}),
        timeline: traceOutcome.timeline,
        ts: Date.now(),
        original: extractOriginalStats(ep),
        replay: {
          ...visual,
          ...motion,
          ...account,
          ...startup,
          ...(Number.isSafeInteger(st.hitches) && { hitches: st.hitches }),
          ...(st.webkitBegunLate > 0 && { webkitBegunLate: st.webkitBegunLate }),
          ...(Number.isFinite(lat?.n) && { drawIntervals: lat.n }),
          ...(gapTiming && { gapTiming }),
          ...(gap && { drawGap: { source: gap.stream, durationMs: round2(gap.dt), thresh: round2(2 * gap.targetBeatMs) } }),
          // (skipRuns: runs of late frames, what an episode of a build before Sat 12 Dec 2026 has as its skips)
          skips: Number(st.skips) || 0, ...(Number.isFinite(st.skipRuns) ? { skipRuns: st.skipRuns } : {}), frames: replayedFrames, fps, hz: Math.round(Number(st.clockHz || st.displayHz || 0)), by: st.by || '',
          handoverUsualMs: typeof st.handoverMs === 'object' && st.handoverMs !== null ? round2(st.handoverMs.usual ?? 0) : 0,
          handoverMaxMs: round2(maxHandoverMs), frameWorkUsualMs: round2(st.usualMs ?? 0), frameWorkMaxMs: round2(st.worstMs ?? 0),
          intervalP95Ms: round2(lat?.p95Ms || 0), intervalWorstMs: round2(lat?.worstMs || 0), maxShownLateMs: round2(maxShownLateMs),
          slowFrames: Array.isArray(st.slowFrames) ? st.slowFrames.length : (Number(st.slowFrames) || 0), topStages: summarizeStages(perfSum),
        },
      };
      lastResult = result;
      status = aborted ? 'ready' : (finalStatus === 'unsupported' ? 'unsupported' : 'done');
      running = false;
      updateBar();
      if (looping && !aborted && finalStatus === 'done') {
        loopTimer = setTimer(() => { loopTimer = null; if (looping && !running && currentEpisode) run(currentEpisode); }, 700);
        if (loopTimer && typeof loopTimer.unref === 'function') loopTimer.unref();
      }
      return result;
    } catch (err) {
      running = false; status = 'error'; errorMsg = err?.message || String(err); updateBar();
      return { id: currentId, status: 'error', error: errorMsg };
    } finally {
      motionMeter?.close();
    }
  }

  function stop() {
    aborted = true; running = false;
    if (initTimer !== null) { clearTimer(initTimer); initTimer = null; }
    if (loopTimer !== null) { clearTimer(loopTimer); loopTimer = null; }
    cancelPendingWaits();
    if (typeof deps.goOn === 'function') try { deps.goOn(false); } catch { /* ignore */ }
    if (typeof deps.setPlay === 'function') try { deps.setPlay(false); } catch { /* ignore */ }
    updateBar();
  }

  function init() {
    const params = parseReproParams(deps.search !== undefined ? deps.search : (loc?.search || ''), deps.hash !== undefined ? deps.hash : (loc?.hash || ''));
    if (!params.repro) return false;
    active = true; currentId = params.repro.startsWith('inline:') ? 'inline' : params.repro;
    apiOrigin = resolveApiOrigin(params);
    pauseSkipLog();
    status = 'loading'; mountBar();
    (async () => {
      try {
        currentEpisode = await resolveEpisode(params.repro);
        status = 'ready'; updateBar();
        if (params.reproAuto) {
          initTimer = setTimer(() => { initTimer = null; if (!aborted && currentEpisode) run(currentEpisode); }, Number.isFinite(deps.autoDelayMs) ? deps.autoDelayMs : 700);
          if (initTimer && typeof initTimer.unref === 'function') initTimer.unref();
        }
      } catch (err) {
        status = 'error'; errorMsg = err?.message || String(err); updateBar();
      }
    })();
    return true;
  }

  const state = () => ({ active, running, looping, status, id: currentId, apiOrigin, error: errorMsg || null, hasEpisode: !!currentEpisode, hasResult: !!lastResult });
  return {
    init, run, stop, state, lastResult: () => lastResult, unmount: unmountBar,
    api: () => ({ state, run, stop, lastResult: () => lastResult }),
  };
}
