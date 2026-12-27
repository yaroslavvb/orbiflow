// repro.js — dormant-until-requested episode replay runner & .repro-bar pill for Orbiflow.

import { nowMs } from './browser.js';
import { firstPositive, formatSkipAccount, handoverOf, MAX_WHEEL_SAMPLES, readParam, round2 } from './skip-log-format.js';
import { tcParse, tcText } from './tc-store.js';
import { sanitizeGeneratorMarks } from './generator-marks.js';
import { recordedRingWrap } from './ring-wrap.js';
import { recordedRiemannPole } from './riemann-pole.js';
import { jetStyleToken, parseJetStyle } from './jet-style.js';
import { recordedUnfoldSeams } from './unfold-seams.js';
import { validTouchPair, validTouchPath } from '../collector/src/touch-path.js';

export const DEFAULT_API_ORIGIN = 'https://fn-telemetry.mathornament.workers.dev';

const hasNum = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
const numOr = (v, otherwise) => (hasNum(v) ? Number(v) : otherwise);
const positive = (v) => (hasNum(v) && Number(v) > 0 ? Number(v) : null);
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const normZero = (v) => (v === 0 ? 0 : v);

const IDLE_OPS = new Set(['idle', 'rest', 'ambient', 'view', 'load']);
// The controller records these observations after the action. Their dt describes
// motion already seen, not a second input or a wait on the replay clock.
const PLAY_OBSERVATIONS = new Set(['play-motion', 'play-dir-flip']);
const SURFACE_CONTROLS = new Set(['tab', 'surface-view', 'decompose', 'zip', 'unfold']);
const POINTER_OPS = new Set(['drag', 'paint', 'place', 'surface-drag', 'surface-turn']);
const VIEW_ENTRY = new Set(['orbifold', 'print', 'chart']);
const MENU_BUTTONS = new Map([['views-note', 'views-key'], ['print-menu', 'print-pick'], ['surface-views', 'sv-key']]);
const ON_OFF = ['on', 'off'], OPEN_CLOSE = ['open', 'close'];

function defaultDtForOp(op) {
  if (POINTER_OPS.has(op)) return 380;
  if (op === 'wheel' || op === 'zoom') return 260;
  if (op === 'zoom-pinch') return 280;
  if (op === 'slide') return 600;
  if (op === 'play') return 2000;
  if (IDLE_OPS.has(op)) return 1500;
  return 0;
}
const durationOf = (step, op) => Math.max(0, numOr(step.dt, defaultDtForOp(op)));
const framesIn = (ms) => Math.max(1, Math.round(ms / 16.6667));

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

const recordedHz = (ep) => positive(ep.drawHz) ?? positive(ep.hz) ?? 60;
function resolveRecordedDurationMs(ep) {
  if (!ep || typeof ep !== 'object') return null;
  const ms = positive(ep.durationMs), frames = positive(ep.frames);
  if (ms !== null) return Math.round(ms);
  return frames !== null ? Math.round((frames / recordedHz(ep)) * 1000) : null;
}

function resolveRecordedFrames(ep, recordedDurationMs) {
  const frames = positive(ep.frames), ms = positive(recordedDurationMs);
  if (frames !== null) return Math.round(frames);
  return ms !== null ? Math.round((ms / 1000) * recordedHz(ep)) : null;
}

/** Extract Play duration, speed/rate, direction, and start phase from an episode and optional trace step. */
export function resolvePlaySpec(ep = {}, step = null) {
  const hash = String(ep?.startUrlHash || ep?.urlHash || ep?.url || ''), inHash = name => readParam(name, '', hash);
  const play = ep?.play, live = ep?.diagnostics?.play, first = (...vals) => numOr(vals.find(hasNum), null);
  const rate = first(step?.rate, ep?.rate, ep?.playRate, play?.rate, live?.rate, ep?.diagnostics?.ui?.rate, inHash('rate')) || null;
  const speed = positive(first(step?.speed, step?.v, ep?.speed, play?.v, live?.v));
  const dir = first(step?.dir, step?.dirDeg, ep?.dir, ep?.dirDeg, play?.dirDeg, live?.dirDeg, inHash('dir'));
  const startPhase = first(step?.startPhase, step?.phase, ep?.startPhase, ep?.playPhase, play?.done, live?.done, inHash('phase'));
  const dt = positive(step?.dt), recordedDurationMs = dt !== null ? Math.round(dt) : resolveRecordedDurationMs(ep);
  return { durationMs: recordedDurationMs ?? 2000, recordedDurationMs, rate, speed, dir, startPhase };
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
  const mods = step.modifiers && typeof step.modifiers === 'object' ? step.modifiers : {};
  const held = (key, otherwise = false) => !!(step[key] !== undefined ? step[key] : mods[key] !== undefined ? mods[key] : otherwise);
  const dt = numOr(step.dt, 260), durMs = dt <= 600000 ? Math.max(0, dt) : 260;
  const events = numOr(step.events, 0), explicitEvents = events >= 1 && events <= 100000 ? Math.round(events) : null;
  return {
    target: step.target || 'pattern',
    dx: normZero(numOr(step.dx, 0)), dy: normZero(numOr(step.dy, hasNum(step.dx) ? 0 : step.op === 'zoom' ? -120 : 180)),
    deltaMode: Math.max(0, Math.round(numOr(step.deltaMode, 0))),
    ctrlKey: held('ctrlKey', step.op === 'zoom'), shiftKey: held('shiftKey'), altKey: held('altKey'), metaKey: held('metaKey'),
    clientX: numOr(step.clientX, box.left + numOr(step.x, 0.5) * box.w), clientY: numOr(step.clientY, box.top + numOr(step.y, 0.5) * box.h),
    durMs, explicitEvents, nSteps: explicitEvents ?? framesIn(durMs),
  };
}

/** Parse repro-related query/hash parameters (`repro`, `api`, `skiplog`, `reproAuto`). */
export function parseReproParams(search = '', hash = '') {
  const autoRaw = readParam('reproAuto', search, hash);
  return {
    repro: readParam('repro', search, hash) || null,
    api: readParam('api', search, hash) || null,
    skiplog: readParam('skiplog', search, hash) || null,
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
  const count = n => isCount(n) && n <= 10000000;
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
    if (isCount(now) && isCount(before) && now >= before) out[key] = now - before;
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
  const comparable = isCount(baseline?.generation) && isCount(data.generation);
  if (comparable && data.generation !== baseline.generation) out.resetDuringRun = true;
  // The final UI flags can already be off. Use only the recorded episode
  // counters, or the replay's own freshly reset meter before settling.
  if (!baseline) Object.assign(out, ghostReadings(data, true));
  else if (comparable && baseline.ghost && data.ghost && !out.resetDuringRun) {
    const start = baseline.ghost, ghost = data.ghost;
    // A chart change can reset just the ghost meter. Maxima cannot be
    // subtracted, so an unreset baseline cannot verify this run either.
    const known = isCount(start.generation) && isCount(ghost.generation);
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
    ...(isCount(hitches) && { hitches }),
    ...(isCount(starts) && { webkitBegunLate: starts }),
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
  const peak = Math.max(orig.handoverMaxMs, orig.frameWorkMaxMs, orig.maxShownLateMs);
  const skipPart = `${orig.skips} skip${orig.skips === 1 ? '' : 's'}`;
  return peak > 0 ? `${skipPart} · ${peak.toFixed(1)} ms` : skipPart;
}

/** Create a repro replay runner for Orbiflow (dormant unless `?repro=` or `run()`). */
export function createReproRunner(deps = {}) {
  const given = (v, otherwise) => (v !== undefined ? v : otherwise);
  const loc = given(deps.location, typeof location !== 'undefined' ? location : null);
  const doc = given(deps.document, typeof document !== 'undefined' ? document : null);
  const win = given(deps.window, typeof window !== 'undefined' ? window : null);
  const fetchFn = given(deps.fetch, typeof fetch === 'function' ? fetch : null);
  const clockNow = typeof deps.now === 'function' ? deps.now : nowMs;
  const rafFn = given(deps.requestAnimationFrame, typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(() => cb(clockNow()), 16));
  const cancelRafFn = given(deps.cancelAnimationFrame, typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
  const setTimer = deps.setTimeout || setTimeout;
  const clearTimer = deps.clearTimeout || clearTimeout;
  /** A timer that keeps no process alive. */
  const later = (fn, ms) => {
    const timer = setTimer(fn, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
    return timer;
  };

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
      entry.id = later(done, ms);
    });
  };

  /** One nap of a wait until `t`, a quarter of a second at most. */
  const napTo = (t) => sleep(Math.min(250, Math.max(1, t - clockNow())));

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
  function resolveTargetEl(wanted) {
    const raw = String(wanted).trim();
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

  // What a step answers: whether it went as recorded, and what it was done to.
  const unsupported = (reason, target = null) => ({ unsupported: true, reason, target });
  const answer = (done, reason, target = null) => (done ? { ok: true, target } : unsupported(reason, target));

  /** The element a step's input goes to, or the step's answer where that is hidden, missing or takes no pinch. */
  function aimAt(wanted, pinch = false) {
    const { target, el, reason } = resolveTargetEl(wanted);
    if (reason || typeof el?.dispatchEvent !== 'function') return unsupported(reason || `missing-target:${target}`, target);
    if (pinch && el.dataset?.pinchSupported === 'false') return unsupported(`pinch-unsupported:${target}`, target);
    return { target, el };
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
    barEl = bar; els = { title, meta, status: statusEl, replayBtn, loopBtn };
    updateBar();
  }

  function unmountBar() {
    barEl?.remove?.();
    barEl = null; els = null; active = false;
  }

  const nameOf = (token) => (String(token).startsWith('inline:') ? 'inline' : String(token));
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

  /** Gives `onStep` how far along each frame of `durMs` is, up to 1. False where the replay was stopped, after `onCancel`. */
  async function runTimedFrames(durMs, onStep, onCancel) {
    if (durMs === 0) { onStep(1); return true; }
    const startT = clockNow(), fallbackSteps = framesIn(durMs);
    let i = 0, prevNow = startT, clockAdvancing = false;
    while (!aborted) {
      await nextRaf();
      if (aborted) break;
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
      onStep(isLast ? 1 : frac);
      if (isLast) return true;
    }
    onCancel?.();
    return false;
  }

  async function replayPointer(step, durMs, nextSchedStart = null) {
    const aim = aimAt(step.target || (step.op === 'surface-drag' || step.op === 'surface-turn' ? 'surface' : 'pattern'));
    if (aim.unsupported) return aim;
    const { target, el } = aim, b = getBox(el);
    const x0 = numOr(step.x0, 0.5), y0 = numOr(step.y0, 0.5), x1 = numOr(step.x1, x0 + 0.25), y1 = numOr(step.y1, y0);
    const cx0 = b.left + x0 * b.w, cy0 = b.top + y0 * b.h, cx1 = b.left + x1 * b.w, cy1 = b.top + y1 * b.h;
    const pointerType = step.ptr || 'mouse', pointerId = numOr(step.pointerId, 1);
    let lastX = cx0, lastY = cy0;
    const ptr = (type, x, y, buttons) => {
      lastX = x; lastY = y;
      el.dispatchEvent(makeEvent('pointer', type, {
        bubbles: true, cancelable: true, pointerId, pointerType, isPrimary: true, button: 0, buttons, clientX: x, clientY: y, altKey: step.op === 'place',
      }));
    };
    ptr('pointerdown', cx0, cy0, 1);
    const wentThrough = await runTimedFrames(
      durMs,
      (rawT) => {
        const u = step.flick ? rawT : (rawT * rawT * (3 - 2 * rawT));
        ptr('pointermove', cx0 + (cx1 - cx0) * u, cy0 + (cy1 - cy0) * u, 1);
      },
      () => ptr('pointercancel', lastX, lastY, 0),
    );
    if (!wentThrough) return { cancelled: true, target };
    ptr('pointerup', cx1, cy1, 0);
    const coastMs = Math.max(0, numOr(step.coastMs, step.flick ? 450 : 0));
    const restMs = nextSchedStart === null ? coastMs : Math.min(coastMs, nextSchedStart - clockNow());
    if (restMs > 0 && !aborted) await sleep(restMs);
    return { ok: !aborted, cancelled: aborted, target };
  }

  async function replayWheel(step, limitMs = Infinity) {
    const aim = aimAt(step.target || 'pattern');
    if (aim.unsupported) return aim;
    const { target, el } = aim, spec = resolveWheelSpec(step, getBox(el)), { clientX, clientY, deltaMode, ctrlKey, shiftKey, altKey, metaKey } = spec;
    const emit = (deltaX, deltaY) => el.dispatchEvent(makeEvent('wheel', 'wheel', {
      bubbles: true, cancelable: true, clientX, clientY, deltaX, deltaY, deltaMode, ctrlKey, shiftKey, altKey, metaKey,
    }));

    const path = recordedWheelPath(step);
    if (path) {
      const start = clockNow();
      for (const [ms, dx, dy] of path) {
        const wait = start + Math.min(ms, limitMs) - clockNow();
        // Equal timestamps and already-due inputs belong to the same turn.
        if (wait > 0) await sleep(wait);
        if (aborted || ms > limitMs) break;
        emit(dx, dy);
      }
      return { ok: !aborted, cancelled: aborted, target, sampled: true };
    }

    let sentDx = 0, sentDy = 0;
    const emitFrac = (frac) => {
      const nextDx = spec.dx * frac, nextDy = spec.dy * frac;
      emit(normZero(nextDx - sentDx), normZero(nextDy - sentDy));
      sentDx = nextDx; sentDy = nextDy;
    };
    if (spec.durMs > 0 && spec.explicitEvents === null) {
      return await runTimedFrames(spec.durMs, emitFrac) ? { ok: true, target } : { cancelled: true, target };
    }
    const start = clockNow();
    for (let i = 1; i <= spec.nSteps && !aborted; i++) {
      if (spec.durMs > 0) {
        const waitMs = start + (spec.durMs * i) / spec.nSteps - clockNow();
        if (waitMs > 0) await sleep(waitMs);
        else await nextRaf();
        if (aborted) break;
      }
      emitFrac(i / spec.nSteps);
    }
    return { ok: !aborted, cancelled: aborted, target };
  }

  async function replayTouchPair(contacts, deadline) {
    const aim = aimAt('pattern', true);
    if (aim.unsupported) return aim;
    const { target, el } = aim, box = getBox(el), held = new Map();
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
        if (due > deadline || clockNow() > deadline) return { cutShort: true, target };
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

  async function replayZoomPinch(step, durMs) {
    const aim = aimAt(step.target || 'pattern', true);
    if (aim.unsupported) return aim;
    const { target, el } = aim, b = getBox(el);
    // Legacy recordZoom supplied a canvas-local CSS pixel pair. Explicit
    // normalized fixtures also use x/y. Interpret both axes together.
    const pixels = [step.x, step.y].some(v => hasNum(v) && (v < 0 || v > 1));
    const offset = (v, size) => !hasNum(v) ? size / 2 : pixels ? Math.max(0, Math.min(size, v)) : v * size;
    const cx = numOr(step.clientX, b.left + offset(step.x, b.w)), cy = numOr(step.clientY, b.top + offset(step.y, b.h));
    const fromZ = positive(step.from), toZ = positive(step.to);
    const scale = fromZ !== null && toZ !== null ? toZ / fromZ : positive(step.scale) ?? 1.5;
    const spread0 = positive(step.spread0 ?? step.distance0), spread1 = positive(step.spread1 ?? step.distance1);
    let r0, r1;
    if (spread0 !== null && spread1 !== null) {
      r0 = spread0 / 2;
      r1 = spread1 / 2;
    } else {
      const maxR = Math.max(24, Math.min(b.w, b.h) * 0.42);
      if (scale >= 1) {
        r0 = Math.max(16, Math.min(maxR / scale, maxR * 0.45));
        r1 = r0 * scale;
      } else {
        r1 = Math.max(16, Math.min(maxR * scale, maxR * 0.45));
        r0 = Math.min(maxR, r1 / Math.max(0.05, scale));
      }
    }
    const rot = numOr(step.rotation, numOr(step.angleRad, 0));
    // Both fingers, `r` from the centre at the angle `ang`.
    let lastPts;
    const placeAt = (r, ang) => {
      lastPts = [
        [cx - r * Math.cos(ang), cy - r * Math.sin(ang)],
        [cx + r * Math.cos(ang), cy + r * Math.sin(ang)],
      ];
    };
    const sendBoth = (type, buttons) => lastPts.forEach(([clientX, clientY], i) => el.dispatchEvent(makeEvent('pointer', type, {
      bubbles: true, cancelable: true, pointerId: i + 1, pointerType: 'touch', isPrimary: i === 0, button: 0, buttons, clientX, clientY,
    })));

    placeAt(r0, 0);
    sendBoth('pointerdown', 1);
    const ratio = r1 / Math.max(1e-6, r0);
    const wentThrough = await runTimedFrames(
      durMs,
      (rawT) => { placeAt(r0 * Math.pow(ratio, rawT), rot * rawT); sendBoth('pointermove', 1); },
      () => sendBoth('pointercancel', 0),
    );
    if (!wentThrough) return { cancelled: true, target };
    placeAt(r1, rot);
    sendBoth('pointerup', 0);
    return { ok: true, target };
  }

  async function replaySlide(step, durMs) {
    const target = 'cards';
    deps.setDecompose?.(true);
    const cardsEl = deps.getCardsEl?.();
    if (!cardsEl || typeof cardsEl.querySelector !== 'function') return unsupported('missing-target:cards', target);
    const param = step.param === 'tw' ? 'tw' : 'len';
    const slider = (step.cutId && (cardsEl.querySelector(`#${param}${step.cutId}`) || cardsEl.querySelector(`.card[data-cut="${step.cutId}"] input[type="range"]`)))
      || cardsEl.querySelector('input[type="range"]');
    if (!slider) return unsupported('missing-slider', target);
    const min = Number(slider.min), max = Number(slider.max), cur = Number(slider.value);
    const from = numOr(step.from, Number.isFinite(cur) ? cur : 1);
    let to = numOr(step.to, from);
    if (Math.abs(to - from) < 1e-4 && Number.isFinite(min) && Number.isFinite(max)) {
      to = from + (max - min) * 0.25;
      if (to > max) to = from - (max - min) * 0.25;
    }
    const wentThrough = await runTimedFrames(durMs, (rawT) => {
      slider.value = String(from + (to - from) * rawT);
      slider.dispatchEvent(makeEvent('event', 'input', { bubbles: true }));
    });
    if (!wentThrough) return { cancelled: true, target };
    slider.dispatchEvent(makeEvent('event', 'change', { bubbles: true }));
    return { ok: true, target };
  }

  async function replayIdle(durMs, opts) {
    const capMs = positive(opts.maxDurationMs), capped = capMs !== null && durMs > capMs, tEnd = clockNow() + (capped ? capMs : durMs);
    while (!aborted && clockNow() < tEnd) await napTo(tEnd);
    return {
      ok: !aborted, cancelled: aborted, capped, target: 'page',
      partialReason: capped ? `capped at ${capMs} ms (recorded ${Math.round(durMs)} ms)` : null,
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
    const target = MENU_BUTTONS.get(op);
    const button = doc?.getElementById?.(target);
    if (!button || !OPEN_CLOSE.includes(to)) return unsupported(!button ? `missing-target:${target}` : `unknown state:${op}`, target);
    const current = () => button.getAttribute?.('aria-expanded');
    if (current() === String(to !== 'open') && !button.disabled) button.click?.();
    return answer(current() === String(to === 'open'), `unavailable:${target}`, target);
  }

  const isPlaying = () => deps.getView?.()?.playing;
  function startPlay({ rate, speed, dir, startPhase }, durationMs, restart = false) {
    const hasCustomPath = rate !== null || dir !== null;
    const hasCustomPlay = hasCustomPath || speed !== null || startPhase !== null;
    if (hasCustomPath) {
      const path = { ...(rate !== null && { rate }), ...(dir !== null && { dir }) };
      if (typeof deps.setPath === 'function') deps.setPath(path);
      else if (win?.orbiflow?.path && typeof win.orbiflow.path.set === 'function') win.orbiflow.path.set(path);
    }
    if (hasCustomPlay && typeof deps.setPlayPhase === 'function') deps.setPlayPhase({ startPhase, dir, rate, speed });

    const playOpts = { rate, speed, dir, startPhase, durationMs };
    const goOn = deps.goOn || win?.orbiflow?.goOn;
    if (!restart && isPlaying() && !hasCustomPlay) return { startedHere: false, playOpts };
    const btn = deps.getPlayBtn?.();
    let started;
    if (hasCustomPlay && typeof goOn === 'function') started = goOn(true, Infinity, speed ?? 0);
    else if (!hasCustomPlay && !restart && btn?.click) btn.click();
    else if (typeof deps.setPlay === 'function') started = deps.setPlay(true, playOpts);
    else if (typeof goOn === 'function') started = goOn(true, Infinity, speed ?? 0);
    else if (btn?.click && !isPlaying()) btn.click();
    else started = false;
    if (started === false || (restart && isPlaying() === false)) return unsupported('unavailable:play', 'pattern');
    return { startedHere: true, playOpts };
  }

  function endPlay(playOpts) {
    if (typeof deps.goOn === 'function') deps.goOn(false);
    else if (typeof deps.setPlay === 'function') deps.setPlay(false, playOpts);
    else if (typeof win?.orbiflow?.goOn === 'function') win.orbiflow.goOn(false);
    else if (isPlaying() && deps.getPlayBtn?.()?.click) deps.getPlayBtn().click();
    else return unsupported('missing-target:play', 'pattern');
    return answer(!isPlaying(), 'unavailable:pause', 'pattern');
  }

  async function replayPlay(spec, opts) {
    const targetDurMs = positive(spec.durationMs) ?? 2000, recordedDurationMs = spec.recordedDurationMs ?? targetDurMs;
    const capMs = positive(opts.maxPlayDurationMs) ?? positive(opts.maxDurationMs), capped = capMs !== null && targetDurMs > capMs;
    const durationMs = capped ? capMs : targetDurMs;
    const started = startPlay(spec, durationMs);
    if (started.unsupported) return started;
    const startT = clockNow(), tEnd = startT + durationMs;
    while (!aborted && clockNow() < tEnd) await napTo(tEnd);
    if (started.startedHere) endPlay(started.playOpts);
    const actualMs = round2(clockNow() - startT), recorded = `(recorded ${Math.round(recordedDurationMs)} ms)`;
    return {
      ok: !aborted, cancelled: aborted, capped, target: 'pattern',
      partialReason: capped ? `capped at ${capMs} ms ${recorded}` : aborted && actualMs < targetDurMs ? `aborted at ${actualMs} ms ${recorded}` : null,
      playConfig: { durationMs, recordedDurationMs, rate: spec.rate, speed: spec.speed, dir: spec.dir, startPhase: spec.startPhase },
    };
  }

  // A boundary episode may start with its control already selected in
  // the address. Reopening a guest would lose the recorded position.
  function replaySurfaceControl({ op, to }) {
    const stands = done => answer(done, 'unavailable:' + op, op === 'tab' && to === 'pattern' ? 'pattern' : 'surface');
    if (op === 'tab') {
      if (!deps.getMainTab || !['surface', 'pattern'].includes(to)) return stands(false);
      if (deps.getMainTab() !== to) deps.setMain?.(to);
      return stands(deps.getMainTab() === to);
    }
    if (op === 'surface-view') {
      const views = deps.surfaceViews;
      if (!views || typeof to !== 'string' || !to || !surfaceVisible()) return stands(false);
      if (views.front() !== to && !views.set(to)) return stands(false);
      return stands(views.front() === to);
    }
    if (op === 'decompose') {
      if (!ON_OFF.includes(to)) return stands(false);
      const on = to === 'on';
      if (deps.getView?.()?.decomposing !== on) deps.setDecompose?.(on);
      return stands(deps.getView?.()?.decomposing === on);
    }
    const guest = deps.guests?.[op];
    if (!guest || !OPEN_CLOSE.includes(to)) return stands(false);
    const open = to === 'open';
    if (guest.isOpen() !== open) guest[to]();
    return stands(guest.isOpen() === open);
  }

  // The logger uses tc for both card presses and changes of assignment.
  // The console setter clears on a failed parse. Only pass it a complete
  // address value or an explicit clear. Older traces cut fields at 48.
  function replayTc({ from = '', to, id, label }) {
    const stands = done => answer(done, 'unavailable:tc', 'pattern');
    const valid = text => {
      if (text === '') return true;
      if (typeof text !== 'string' || text.length >= 48) return false;
      const assignment = tcParse(text);
      return assignment && tcText(assignment) === text;
    };
    if (id || label || from === to || !valid(from) || !valid(to)) return stands(false);
    const current = deps.tc?.();
    // Setting even the same assignment starts the fluid over.
    return stands(current === to || (current === from && deps.tc(to) === to));
  }

  function replayCut(step, ep, trace) {
    const stands = done => answer(done, 'cut selection unavailable', 'surface');
    if (!deps.cutSelection || !deps.chooseEnd || !deps.getView?.()?.decomposing) return stands(false);
    if (step.op === 'cut-select') {
      if (!/^(?:[a-zA-Z0-9]|clear)$/.test(step.cutId || '') || !deps.chooseEnd(step.cutId)) return stands(false);
      return stands('s=' + deps.cutSelection() === step.to);
    }
    if (step.label === 'apply') {
      if (!/^[a-zA-Z0-9]{2}$/.test(step.cutId || '') || deps.cutSelection() !== step.cutId) return stands(false);
      return stands(deps.applyCut?.());
    }
    // Old reports like 15946 recorded the button but no selection taps.
    // Recover only an unambiguous final highlight on an unchanged model.
    const start = ep.startUrlHash, end = ep.urlHash || ep.url;
    if (step.label !== 'cut' || trace.length !== 1 || !start || !end || !readParam('k', start)
        || ['k', 'p', 'c'].some(key => readParam(key, start) !== readParam(key, end))) return stands(false);
    const selection = readParam('s', end);
    if (!/^[a-zA-Z0-9]{1,2}$/.test(selection || '') || !deps.chooseEnd('clear')) return stands(false);
    for (const token of selection) if (!deps.chooseEnd(token)) return stands(false);
    if (deps.cutSelection() !== selection) return stands(false);
    return { ...stands(true), partialReason: 'restored final Cut highlight, selection taps unavailable' };
  }

  // Apply the recorded state even if this print has a different
  // default. A diagram may refuse a change. Check the result.
  function replayMarks(to) {
    const available = ON_OFF.includes(to) && deps.setMarks && deps.marksOn;
    if (available) deps.setMarks(to === 'on');
    return answer(available && deps.marksOn() === (to === 'on'), 'unavailable:marks', 'pattern');
  }

  // The logger puts the entry at t=0 and the address already
  // opens there. Re-applying the print would reset the motion.
  function replayViewEntry(step, op, atEntry) {
    const view = deps.getView?.();
    return answer(view && atEntry && step.to && view[op === 'orbifold' ? 'sig' : op] === step.to
      && (!step.chart || view.chart === step.chart) && (!step.print || view.print === step.print), 'view mismatch:' + op);
  }

  // What keeps the replay `r` from being the whole of the recording. The first reason stays.
  const partly = (r, reason) => { r.partial = true; r.partialReason ||= reason; };
  const capReached = (r) => partly(r, `capped at ${r.capMs} ms`);

  // A zero-length Play control changes state now. Later gestures, menus
  // and restarts run at their own times, while motion continues.
  function replayPlayEdge(r, pos, stepT) {
    const step = r.trace[pos];
    let res = unsupported('unknown state:play');
    if (step.to === 'off') {
      res = endPlay(r.playing);
      r.playing = null;
    } else if (step.to === 'on') {
      const next = r.trace.slice(pos + 1).find(s => s.op === 'play' && hasNum(s.t));
      const end = next ? Number(next.t) : r.recordedDurationMs;
      const span = end === null ? null : Math.max(0, end - stepT);
      const playLimit = Number(r.opts.maxPlayDurationMs);
      if (playLimit > 0 && (span === null || playLimit < span)) {
        r.capMs = Math.min(r.capMs ?? Infinity, stepT + playLimit);
      }
      const duration = Math.min(span ?? Infinity, (r.capMs ?? Infinity) - stepT);
      res = startPlay(resolvePlaySpec(r.ep, step), Number.isFinite(duration) ? duration : null, true);
      if (!res.unsupported) {
        r.playing = res.playOpts;
        r.playConfig = { ...res.playOpts, recordedDurationMs: span };
      }
    }
    if (!res.unsupported) r.hasPlayEdge = true;
    return res;
  }

  /** A control: it answers at once. */
  function replayControl(r, pos, op, stepT) {
    const step = r.trace[pos], { to } = step;
    if (op === 'play') return replayPlayEdge(r, pos, stepT);
    if (op === 'jetStyle') {
      const style = parseJetStyle(to);
      // (beside the style as it is read, not beside its words: a swirl of 6 in a record from before Sat 26 Dec 2026 is read as the look's own)
      return answer(style && jetStyleToken(deps.jetStyle?.(style)) === jetStyleToken(style), 'unavailable:jetStyle');
    }
    if (op === 'wells') {
      const n = Number(to);
      return answer(hasNum(to) && Number.isInteger(n) && n >= 0 && deps.jetWells?.(n)?.count === n, 'unavailable:wells');
    }
    if (op === 'tc') return replayTc(step);
    // Older reports stamped the first step after reading the GPU and UI.
    if (VIEW_ENTRY.has(op)) return replayViewEntry(step, op, stepT === 0 || (pos === 0 && stepT <= 16));
    if (op === 'cut-select' || op === 'cut') {
      const res = replayCut(step, r.ep, r.trace);
      if (res.partialReason) partly(r, res.partialReason);
      return res;
    }
    if (SURFACE_CONTROLS.has(op)) return replaySurfaceControl(step);
    if (op === 'marks') return replayMarks(to);
    if (op === 'fullscreen') return answer(r.fullscreenReady && ON_OFF.includes(to) && applyFullscreen(to === 'on'), 'unavailable:fullscreen', 'page');
    return MENU_BUTTONS.has(op) ? replayMenu(op, to) : unsupported(`unsupported op: ${op}`);
  }

  /** A gesture, a Play or a rest `stepDt` long: it answers when it is over. */
  async function replayGesture(r, pos, op, stepT, stepDt) {
    const { ep, opts, trace } = r, step = trace[pos], pair = r.pairs.get(r.order[pos]);
    if (pair) return replayTouchPair(pair, r.t0 + (r.capMs ?? Infinity));
    if (POINTER_OPS.has(op)) {
      const next = trace.slice(pos + 1).find(s => hasNum(s.t));
      return replayPointer(step, stepDt, next ? r.t0 + Math.max(0, Number(next.t)) : null);
    }
    if (op === 'zoom-pinch') return replayZoomPinch(step, stepDt);
    if (op === 'slide') return replaySlide(step, stepDt);
    if (op === 'wheel' || op === 'zoom') {
      const limitMs = (r.capMs ?? Infinity) - stepT, res = await replayWheel(step, limitMs);
      if (res.sampled && stepDt > limitMs) capReached(r);
      return res;
    }
    const res = await (op === 'play' ? replayPlay(resolvePlaySpec(ep, step), opts) : replayIdle(stepDt, opts));
    if (res.playConfig) r.playConfig = res.playConfig;
    if (res.capped) { r.partial = true; r.partialReason = res.partialReason; }
    return res;
  }

  /** Writes down how one step went: `asked` is the target its record names, `when` its times. */
  function noteStep(r, index, op, res, asked, when) {
    const target = res.target || asked || null, { reason } = res;
    let how = 'executed';
    if (res.unsupported) {
      how = 'unsupported';
      if (!r.unsupportedOps.includes(op)) r.unsupportedOps.push(op);
      r.unsupportedDetails.push({ index, op, target, reason });
    } else if (res.cancelled || aborted) how = 'cancelled';
    else if (res.cutShort) { how = 'capped'; capReached(r); }
    else r.executedActions.push(op);
    r.steps.push({ index, op, target, ...when, status: how, ...(res.unsupported && { reason }) });
  }

  /** The end of a replay: how long it took, and the reason it is partial where a stop came before the recording's end. */
  function endReplay(r, reason = null) {
    const totalElapsedMs = round2(clockNow() - r.t0), recorded = r.recordedDurationMs;
    if (aborted && recorded !== null && totalElapsedMs < recorded) partly(r, reason || `aborted at ${totalElapsedMs} ms (recorded ${recorded} ms)`);
    r.replayedDurationMs = totalElapsedMs;
    r.timeline = {
      originMs: round2(r.t0), totalElapsedMs, maxLatenessMs: r.maxLatenessMs, overlaps: r.overlaps, cancelled: aborted,
      ...(aborted ? { cancelledAtMs: totalElapsedMs } : {}), steps: r.steps,
    };
  }

  async function replayTrace(r) {
    const { trace, order, pairs, t0 } = r;
    // Menus are absent from the URL. A leading close tells us which was
    // already open at entry, including when the episode starts mid-visit.
    const firstMenu = trace.find(s => MENU_BUTTONS.has(s.op));
    if (firstMenu?.to === 'close') replayMenu(firstMenu.op, 'open');
    let prev = null, traceMs = 0;
    for (const [pos, step] of trace.entries()) {
      const index = order[pos], op = String(step.op);
      r.expectedActions.push(op);
      const isControl = !defaultDtForOp(op) || (op === 'play' && step.to != null);
      const stepT = Math.max(0, numOr(step.t, clockNow() - t0)), stepDt = op === 'play' && isControl ? 0 : durationOf(step, op);
      const schedStart = t0 + stepT, schedEnd = schedStart + stepDt;
      if (stepT + stepDt > traceMs) traceMs = stepT + stepDt;
      const when = { scheduledStartMs: round2(stepT), scheduledEndMs: round2(stepT + stepDt) };
      const overlapMs = prev && prev.end > schedStart ? round2(prev.end - schedStart) : 0;
      if (overlapMs > 0) {
        r.overlaps.push({
          stepIndex: index, prevIndex: prev.index, op, prevOp: prev.op,
          scheduledStartMs: when.scheduledStartMs, prevScheduledEndMs: round2(prev.end - t0), overlapMs,
        });
      }

      const passOver = status => r.steps.push({ index, op, ...when, overlapMs, status });
      if (aborted) { passOver('cancelled'); continue; }
      if (r.capMs !== null && stepT >= r.capMs) { capReached(r); passOver('capped'); continue; }
      const waitMs = schedStart - clockNow();
      if (waitMs > 0) await sleep(waitMs);
      if (aborted) { passOver('cancelled'); continue; }

      const actualStart = clockNow(), latenessMs = round2(Math.max(0, actualStart - schedStart));
      r.maxLatenessMs = Math.max(r.maxLatenessMs, latenessMs);
      const res = isControl ? replayControl(r, pos, op, stepT) : await replayGesture(r, pos, op, stepT, stepDt);
      noteStep(r, index, op, res, step.target, {
        ...(pairs.has(index) && { touchPair: step.touchPair }), ...when,
        actualStartMs: round2(actualStart - t0), actualEndMs: round2(clockNow() - t0), latenessMs, overlapMs,
      });
      if (schedEnd > (prev?.end ?? 0)) prev = { end: schedEnd, op, index };
    }

    // An early release can leave most of a gesture's motion ahead.
    // Observe the recorded tail, including coast and any late probes.
    const hasTail = r.executedActions.length && !r.unsupportedOps.length && Number(r.ep.durationMs) > 0;
    if ((r.hasPlayEdge || hasTail) && !aborted) {
      if (r.recordedDurationMs === null) partly(r, 'missing Play duration');
      else if (r.capMs !== null && r.capMs < r.recordedDurationMs) capReached(r);
      const waitMs = t0 + Math.min(r.recordedDurationMs ?? traceMs, r.capMs ?? Infinity) - clockNow();
      if (waitMs > 0) await sleep(waitMs);
    }
    if (r.playing) endPlay(r.playing);
    if (r.recordedDurationMs === null && traceMs > 0) r.recordedDurationMs = Math.round(traceMs);
    endReplay(r);
    const apart = [
      r.overlaps.some(pair => POINTER_OPS.has(pair.op) && POINTER_OPS.has(pair.prevOp)) && 'overlapping pointers replayed in sequence',
      r.incompletePointer && 'incomplete pointer motion omitted',
      r.executedActions.includes('fullscreen') && 'app fullscreen layout only, native viewport unverified',
    ].filter(Boolean);
    if (apart.length) {
      r.partial = true;
      r.partialReason = [...apart, r.partialReason].filter(Boolean).join(', ');
    }
  }

  // Older episodes may only identify an action. Keep the compatibility
  // gestures but distinguish them from a replay of the recorded inputs.
  async function replayAction(r) {
    const { ep, opts, recordedDurationMs } = r, said = v => String(v).toLowerCase().trim();
    const actions = Array.isArray(ep.actions) ? ep.actions.map(said).filter(a => a && !PLAY_OBSERVATIONS.has(a)) : [];
    const rawPrimary = said(ep.primaryAction || ''), primary = PLAY_OBSERVATIONS.has(rawPrimary) ? '' : rawPrimary;
    const has = op => primary === op || actions.includes(op), active = actions.filter(a => !IDLE_OPS.has(a));
    const idle = !ep.playing && !active.length && (IDLE_OPS.has(primary) || actions.length > 0 || !primary);

    let op, res;
    if (idle) {
      op = primary || actions[0] || 'idle';
      res = await replayIdle(recordedDurationMs ?? 1500, opts);
    } else if (ep.playing || has('play')) {
      op = 'play';
      res = await replayPlay(resolvePlaySpec(ep, null), opts);
    } else if (has('zoom-pinch')) {
      op = 'zoom-pinch';
      const range = ep.diagnostics?.zoomRange, from = numOr(range?.start, numOr(ep.zoom, 1)), end = numOr(range?.end, from);
      res = await replayZoomPinch({ from, to: Math.abs(end - from) > 1e-3 ? end : from * 1.5 }, recordedDurationMs ? Math.min(recordedDurationMs, 2000) : 320);
    } else if (has('slide')) {
      op = 'slide';
      res = await replaySlide({}, 700);
    } else if (has('wheel') || has('zoom')) {
      op = has('zoom') ? 'zoom' : 'wheel';
      res = await replayWheel({ op, dx: 0, dy: op === 'zoom' ? -120 : 220, dt: 360 });
    } else if (has('place')) {
      op = 'place';
      res = await replayPointer({ op, target: 'pattern', x0: 0.4, y0: 0.5, x1: 0.6, y1: 0.45, flick: false }, 400);
    } else if (has('surface-drag') || has('surface-turn')) {
      op = has('surface-turn') ? 'surface-turn' : 'surface-drag';
      res = await replayPointer({ target: 'surface', x0: 0.3, y0: 0.5, x1: 0.7, y1: 0.4, flick: false }, 400);
    } else if (has('paint') || has('drag')) {
      op = has('paint') ? 'paint' : 'drag';
      res = await replayPointer({ target: 'pattern', x0: 0.3, y0: 0.5, x1: 0.72, y1: 0.45, flick: true }, 420);
    } else {
      op = primary || active[0];
      res = unsupported(`unsupported op: ${op}`);
    }
    r.expectedActions.push(op);
    if (res.playConfig) r.playConfig = res.playConfig;
    if (res.ok && !idle && op !== 'play') partly(r, `synthetic ${op} gesture, no input trace`);
    if (res.capped) partly(r, res.partialReason);
    endReplay(r, res.partialReason);
    noteStep(r, 0, op, res, null, { scheduledStartMs: 0, actualStartMs: 0, actualEndMs: r.replayedDurationMs, latenessMs: 0, overlapMs: 0 });
  }

  /** The recording `ep`, step by step, and what is to be said of it (run). */
  async function executeTrace(ep, opts, fullscreenReady) {
    // A contact spanning reports has no matching down/up pair here. Retain
    // the other steps' indexes and timing, even when observations overlap.
    let incompletePointer = false;
    const { trace: grouped, pairs, incomplete } = pairTouches(ep.trace);
    const recorded = grouped.map(s => {
      if (s?.op === 'pointer-motion') { incompletePointer = true; return null; }
      return PLAY_OBSERVATIONS.has(s?.op) ? null : s;
    });
    const order = traceOrder(recorded), recordedDurationMs = resolveRecordedDurationMs(ep);
    const r = {
      ep, opts, pairs, order, trace: order.map(i => recorded[i]), incompletePointer, fullscreenReady,
      t0: clockNow(), capMs: positive(opts.maxDurationMs), playing: null, hasPlayEdge: false, maxLatenessMs: 0, steps: [], overlaps: [],
      expectedActions: [], executedActions: [], unsupportedOps: [], unsupportedDetails: [], partial: false, partialReason: null,
      recordedDurationMs, recordedFrames: resolveRecordedFrames(ep, recordedDurationMs), playConfig: null,
    };
    if (ep.decomposing) deps.setDecompose?.(true);
    if (incomplete || incompletePointer || r.trace.length) await replayTrace(r);
    else await replayAction(r);
    return r;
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
      else if (typeof idOrEp === 'string' || typeof idOrEp === 'number') currentId = nameOf(idOrEp);
      pauseSkipLog();
      status = 'running'; updateBar();
      // The address omits fullscreen. setFull logs only actual changes,
      // so a first exit means earlier gestures used the enlarged layout.
      // Set it before the warm-up frames. Never rewind an ongoing Play.
      const firstFull = Array.isArray(ep.trace) && ep.trace.find(s => s?.op === 'fullscreen');
      const trim = ep.diagnostics?.transportTrim ?? ep.transportTrim;
      const fullscreenReady = !firstFull || !ON_OFF.includes(firstFull.to) || trim?.traceDropped > 0 ||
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
      const { unsupportedOps, unsupportedDetails, partial, partialReason, timeline, playConfig, expectedActions, executedActions,
        recordedDurationMs, replayedDurationMs, recordedFrames } = await executeTrace(ep, opts, fullscreenReady);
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
      if (!aborted && unsupportedOps.length === 0) {
        await sleep(Number.isFinite(opts.settleAfterMs) ? opts.settleAfterMs : 600);
      }
      const motion = motionMeter?.snapshot();

      const handover = handoverOf(st);
      let maxHandoverMs = Number((handover ? handover.worst ?? handover.usual : st.handoverMs) ?? 0);
      let maxShownLateMs = 0;
      for (const ev of (Array.isArray(st.events) ? st.events : [])) {
        const hm = Number(ev && (ev.handedMs ?? ev.handoverMs ?? 0)), sm = Number(ev?.shownMs);
        if (Number.isFinite(hm) && hm > maxHandoverMs) maxHandoverMs = hm;
        if (Number.isFinite(sm) && sm > maxShownLateMs) maxShownLateMs = sm;
      }
      const rate = firstPositive(lat?.fps, st.fps, lat?.recentFps);
      const finalStatus = aborted ? 'aborted' : unsupportedOps.length > 0 ? 'unsupported' : 'done';
      const replayedFrames = Number(st.frames) || 0;
      const result = {
        id: currentId,
        status: finalStatus,
        ...(unsupportedOps.length > 0 ? { missingOp: unsupportedOps[0], unsupportedOps, unsupportedDetails } : {}),
        ...replayParity({ status: finalStatus, partial, partialReason, timeline }, trim, ep),
        cancelled: aborted,
        recordedDurationMs,
        replayedDurationMs,
        recordedFrames,
        replayedFrames,
        expectedActions,
        executedActions,
        ...(playConfig ? { play: playConfig } : {}),
        timeline,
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
          skips: Number(st.skips) || 0, ...(Number.isFinite(st.skipRuns) ? { skipRuns: st.skipRuns } : {}), frames: replayedFrames, fps: rate && +rate.toFixed(1), hz: Math.round(Number(st.clockHz || st.displayHz || 0)), by: st.by || '',
          handoverUsualMs: round2(handover?.usual ?? 0),
          handoverMaxMs: round2(maxHandoverMs), frameWorkUsualMs: round2(st.usualMs ?? 0), frameWorkMaxMs: round2(st.worstMs ?? 0),
          intervalP95Ms: round2(lat?.p95Ms || 0), intervalWorstMs: round2(lat?.worstMs || 0), maxShownLateMs: round2(maxShownLateMs),
          slowFrames: Array.isArray(st.slowFrames) ? st.slowFrames.length : (Number(st.slowFrames) || 0), topStages: summarizeStages(perfSum),
        },
      };
      lastResult = result;
      status = aborted ? 'ready' : finalStatus;
      running = false;
      updateBar();
      if (looping && !aborted && finalStatus === 'done') {
        loopTimer = later(() => { loopTimer = null; if (looping && !running && currentEpisode) run(currentEpisode); }, 700);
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
    const params = parseReproParams(given(deps.search, loc?.search || ''), given(deps.hash, loc?.hash || ''));
    if (!params.repro) return false;
    active = true; currentId = nameOf(params.repro);
    apiOrigin = resolveApiOrigin(params);
    pauseSkipLog();
    status = 'loading'; mountBar();
    (async () => {
      try {
        currentEpisode = await resolveEpisode(params.repro);
        status = 'ready'; updateBar();
        if (params.reproAuto) {
          initTimer = later(() => { initTimer = null; if (!aborted && currentEpisode) run(currentEpisode); }, Number.isFinite(deps.autoDelayMs) ? deps.autoDelayMs : 700);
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
