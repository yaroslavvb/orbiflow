// What the meters' and the page's answers come to over one report (`flush`, skip-log.js), and its GPU measurements. This
// module never reads the page or the clock.
import { medianSorted, percentileSorted } from './latency.js';
import { readTopline } from './meter-line.js';
import { PRIMARY_CAUSES } from './meter-words.js';
import { gpuTimerMs, round1, round2, round3, round2OrNull, positiveOr0, wholeCount, wholeOr, handoverOf, relMsFromEventTime } from './skip-log-format.js';

const STALL_MS = 250;
const finiteOr0 = (v) => (Number.isFinite(v) ? v : 0);

/** The sync meter's running counts. A count that may be missing is null then, and the cursors stay where they are. */
export function syncTotalsOf(st) {
  const hasExplicitFrames = st.frames !== undefined && st.frames !== null && Number.isFinite(Number(st.frames));
  return {
    syncGen: Number.isFinite(st.generation) ? st.generation : null, account: Number.isFinite(st.account) ? st.account : null,
    hasExplicitFrames, totalFrames: hasExplicitFrames ? Number(st.frames) : 0, totalSkips: Number(st.skips) || 0,
    totalLostRefreshes: wholeOr(st.lostRefreshes, null), totalOnsetSkips: wholeOr(st.onsetSkips, 0), totalWebkitBegunLate: wholeOr(st.webkitBegunLate, 0),
    totalSlowFrames: Array.isArray(st.slowFrames) ? null : wholeOr(Number(st.slowFrames), null),
  };
}

/** The fidelity tracker's running counts; `totalBlankProbes` is null where it has none. */
export const fidelityTotalsOf = (fid) => ({
  fidGen: Number.isFinite(fid?.generation) ? fid.generation : null,
  totalPops: Number(fid?.pops) || 0, totalReadbacks: Number(fid?.readbacks) || 0, totalBlankFrames: Number(fid?.blankFrames) || 0,
  totalAnomalies: Number(fid?.anomalyCount) || 0, totalBlankProbes: wholeOr(fid?.blankProbes, null),
});

/**
 * What a report covers of the meters' counts, from the cursors before it (`from`) to the totals it has read. The serials
 * and the generations are the cursors' own after it (`to`).
 */
export const cursorRangeOf = (from, to, { totalFrames, totalSkips }, { totalPops, totalBlankFrames, totalBlankProbes }, gpu) => Object.freeze({
  sync: Object.freeze({
    generation: to.syncGen, fromFrames: from.frames, toFrames: totalFrames, fromSkips: from.skips, toSkips: totalSkips,
    fromSerial: from.syncSerial, toSerial: to.syncSerial, fromEventSeq: from.eventSeq, toEventSeq: to.eventSeq,
  }),
  ghost: Object.freeze({ generation: to.ghostGen, fromSerial: from.ghostSerial, toSerial: to.ghostSerial }),
  fidelity: Object.freeze({
    generation: to.fidGen, fromPops: from.pops, toPops: totalPops, fromBlankFrames: from.blankFrames, toBlankFrames: totalBlankFrames,
    ...(totalBlankProbes !== null ? { fromBlankProbes: from.blankProbes, toBlankProbes: totalBlankProbes } : {}),
  }),
  ...(gpu ? { gpu: Object.freeze(gpu) } : {}),
});

/**
 * The latest handover and the slowest frame's work of a report, in ms, null where there was none. `handedMs` and `slowMs`
 * are the log's own, `wm` the meter's window of the report. A meter that has no window gives its whole state, `st`.
 */
export function slowestOf(wm, st, frames, handedMs, slowMs) {
  const moved = frames > 0, usualWork = moved ? st.usualMs ?? 0 : 0;
  if (!Number.isFinite(wm?.serial)) {
    const h = handoverOf(st), stated = moved ? Number(h ? h.worst ?? h.usual ?? 0 : st.handoverMs ?? 0) : 0;
    const handover = Math.max(handedMs, finiteOr0(stated)), worst = Number(st.worstMs);
    return {
      handover: moved || handover > 0 ? round2(handover) : null,
      work: moved || slowMs > 0 ? round2(moved && Number.isFinite(worst) ? worst : Math.max(slowMs, usualWork)) : null,
    };
  }
  const handover = Math.max(handedMs, finiteOr0(wm.handoverMaxMs)), work = Math.max(finiteOr0(wm.workMaxMs), slowMs);
  if (typeof wm.hasHandover === 'boolean' && typeof wm.hasWork === 'boolean') {
    return { handover: wm.hasHandover || handedMs > 0 ? round2(handover) : null, work: wm.hasWork || slowMs > 0 ? round2(work) : null };
  }
  const usual = moved ? round2(handoverOf(st)?.usual ?? 0) : 0;
  return {
    handover: moved || handover > 0 ? round2(handover === 0 && usual > 0 ? usual : handover) : null,
    work: moved || work > 0 ? round2(Math.max(work, usualWork)) : null,
  };
}

/** The stops of a report: gaps between its pictures (`lat`), gaps of the frame clock (`wm`), or one frame's work. */
export function stallsOf(lat, wm, workMs) {
  const worst = Math.max(finiteOr0(lat?.maxStallMs), finiteOr0(wm?.freezeMaxMs), finiteOr0(workMs)), stood = worst >= STALL_MS;
  const stallCount = stood ? Math.max(1, Math.round(Math.max(finiteOr0(lat?.stallCount), finiteOr0(wm?.freezeStalls)))) : 0;
  return { stallCount, maxStallMs: stood ? worst : 0, verySlowFrames: wholeOr(lat?.verySlowFrames, stallCount) };
}

/** The times between a report's pictures: its own (`own`), or for a host that keeps none the visible monitor's (`live`). */
export function intervalsOf(own, live, stallMs) {
  const timed = (lat) => lat && [lat.n, lat.p95Ms, lat.worstMs, lat.medianMs].some((v) => Number(v) > 0);
  const lat = own ? (own.n > 0 ? own : null) : (timed(live) ? live : null);
  return {
    intervalP50Ms: round2OrNull(lat?.medianMs), intervalP95Ms: round2OrNull(lat?.p95Ms), intervalP99Ms: round2OrNull(lat?.p99Ms),
    intervalWorstMs: lat && round2OrNull(Math.max(Number(lat.worstMs) || 0, stallMs)),
  };
}

/**
 * The screen's rate, how many of its refreshes one picture stands for, and the rate drawn at. The meter and the pacer each
 * know some of these, and learn a new rate at different moments.
 */
export function paceOf(st, pacer) {
  const rates = [st.clockHz, st.displayHz, pacer?.hz].map(positiveOr0), drawHz = positiveOr0(pacer?.drawHz);
  const every = st.every >= 1 ? wholeOr(st.every, 0) : 0, asked = (pacer?.div >= 1 ? wholeOr(pacer.div, 0) : 0) || every || 1;
  let hz = rates[0] || rates[1] || rates[2], div = asked;
  if (div > 1) {
    const highest = Math.max(...rates);
    if (highest >= 90) hz = highest;
    else if (every === 1 && hz > 0) div = 1;
    else if (hz > 0 && drawHz * div >= 90) hz = drawHz * div;
  }
  return { hz, div, drawHz: drawHz > 0 ? (div === asked ? drawHz : hz / div) : st.drawHz || (hz > 0 ? hz / div : 60) };
}

/** `skips` lost pictures by cause, as `counts` has them. What it leaves out is unknown, and all of them where it says too many. */
function causesOf(counts, skips) {
  const out = {};
  let sum = 0;
  for (const [k, v] of Object.entries(counts)) {
    const n = wholeCount(v);
    if (n > 0) { out[k] = n; sum += n; }
  }
  if (sum > skips) return { unknown: skips };
  if (sum < skips) out.unknown = (out.unknown || 0) + (skips - sum);
  return out;
}

/** The causes of a report's skips: from the meter's window, from the growth of its totals since `before`, or from the log's own (`batch`). */
export function episodeCauses(wm, totals, before, batch, skips) {
  if (skips <= 0) return {};
  if (wm?.causeCounts && typeof wm.causeCounts === 'object' && Number(wm.skips) === skips) return causesOf(wm.causeCounts, skips);
  if (totals && typeof totals === 'object') {
    const grown = {};
    let sum = 0;
    for (const k of new Set([...PRIMARY_CAUSES, ...Object.keys(totals)])) {
      const n = wholeCount(totals[k]) - wholeCount(before[k]);
      if (n > 0) { grown[k] = n; sum += n; }
    }
    if (sum <= skips) return causesOf(grown, skips);
    // If a reclassification bumped a new bucket while decrementing an older episode's bucket,
    // reconcile excess against the batch or trim proportionally so total equals the skips.
    let excess = sum - skips;
    for (const k of Object.keys(grown)) {
      if (excess <= 0) break;
      const trim = Math.min(excess, Math.max(0, grown[k] - wholeCount(batch[k])));
      if (trim > 0) { grown[k] -= trim; excess -= trim; if (grown[k] === 0) delete grown[k]; }
    }
    if (excess === 0) return grown;
  }
  return causesOf(batch, skips);
}

/** The tracker's anomalies, a gap between two pictures, what the page reported itself (once, where the tracker saw it too), and a resolution that ran to and fro. */
export function allAnomalies(seen, drawGap, reported, burst, episodeStartMs, episodeStartPerfMs) {
  const all = seen.slice();
  if (drawGap) {
    const { stream, t, dt, targetBeatMs } = drawGap;
    all.push({ kind: 'draw-gap', severity: 'low', t, source: stream,
      durationMs: round2(dt), score: round2(dt), thresh: round2(2 * targetBeatMs) });
  }
  for (const { tRel, ...own } of reported) {
    const known = all.some((a) => a && a.kind === own.kind && (a.control || '') === (own.control || '')
      && (Math.abs(relMsFromEventTime(a.t, episodeStartMs, episodeStartPerfMs) - tRel) <= 100 || Math.abs((Number(a.t) || 0) - own.t) <= 50));
    if (!known) all.push(own);
  }
  if (burst && !all.some((a) => a.kind === 'drs-thrash')) all.push(burst);
  return all;
}

// What the page tells of itself, in the words of a report. Of these names a number goes in where the page told one, and
// where `counts` takes it.
const some = (n) => n > 0, moves = (n) => Math.abs(n) > 1e-4;
function putNumbers(out, told, names, round, counts = () => true) {
  for (const name of names) {
    const n = Number(told[name]);
    if (Number.isFinite(n) && counts(n)) out[name] = round(n);
  }
}

function hexOf(c) {
  if (!c) return '';
  if (typeof c === 'string') return c.slice(0, 24);
  if (!Array.isArray(c) || c.length < 3) return '';
  const [r, g, b] = c.map(Number), rgb = [r, g, b];
  if (!rgb.every(Number.isFinite)) return '';
  const scale = Math.max(r, g, b) <= 1 ? 255 : 1;
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * scale))).toString(16).padStart(2, '0')).join('')}`;
}

/** The controls. `noopClicks` are the report's own count of clicks that did nothing. */
export function uiStateOf(raw, noopClicks) {
  if (!raw || typeof raw !== 'object') return noopClicks > 0 ? { noopClicks } : null;
  const out = {};
  const word = (key, most) => { if (raw[key]) out[key] = String(raw[key]).slice(0, most); };
  const on = (...keys) => { for (const key of keys) if (raw[key]) out[key] = true; };
  const told = (key) => { if (raw[key] !== undefined) out[key] = !!raw[key]; };
  word('mainTab', 16); word('theme', 12);
  on('framed'); told('marksOn'); on('full');
  putNumbers(out, raw, ['visc'], round3);
  if (typeof raw.multiscale === 'boolean') out.multiscale = raw.multiscale;
  word('fluidMode', 16); told('toplineOn');
  Object.assign(out, readTopline(raw));
  word('quality', 20); word('cssPx', 24);
  on('catalogOpen'); if (raw.catalogOpen) word('catalogCat', 32);
  on('printMenuOpen', 'printTuning', 'viewsNoteOpen', 'infoOpen', 'zipOpen', 'unfoldOpen', 'hidden', 'idleSleep');
  told('focused');
  out.noopClicks = Math.max(noopClicks, wholeCount(raw.noopClicks));
  return out;
}

export function playSummaryOf(p) {
  if (!p || typeof p !== 'object') return null;
  const out = {};
  if (p.kind) out.kind = String(p.kind).slice(0, 24);
  putNumbers(out, p, ['v'], round3); putNumbers(out, p, ['spin', 'pan'], round3, moves);
  putNumbers(out, p, ['kept', 'anew'], Math.round); putNumbers(out, p, ['slipped'], Math.round, some);
  if (p.avoiding) out.avoiding = true;
  if (p.blocked) out.blocked = true;
  putNumbers(out, p, ['laps'], Math.round, some);
  if (p.led && typeof p.led === 'object' && Number.isFinite(Number(p.led.turn))) out.ledTurn = round2(Number(p.led.turn));
  putNumbers(out, p, ['dirDeg'], round1);
  return Object.keys(out).length ? out : null;
}

/** The brush, and the strokes since `before`: null where there are none, unless `always`. */
export function paintStateOf(p, before, always) {
  if (!p || typeof p !== 'object') return null;
  const strokes = Number(p.strokes) || 0;
  if (!always && strokes <= before) return null;
  const out = { strokes: wholeCount(strokes - before) };
  putNumbers(out, p, ['radius', 'force'], round2, some); putNumbers(out, p, ['speed'], round1, some);
  const seen = hexOf(p.seen), ink = hexOf(p.ink);
  if (seen) out.seen = seen;
  if (ink) out.ink = ink;
  if (p.last && typeof p.last === 'object' && Number.isFinite(Number(p.last.radius))) out.lastRadius = round2(Number(p.last.radius));
  return out;
}

export function surfaceDiagOf(s) {
  if (!s || typeof s !== 'object') return null;
  return {
    nonFiniteVerts: wholeCount(s.nonFiniteVerts),
    zeroAreaTris: wholeCount(s.zeroAreaTris),
    maxCuffGap: round3(Math.max(0, Number(s.maxCuffGap) || 0)),
    ...(Number.isFinite(s.handleErrorPx) ? { handleErrorPx: round3(s.handleErrorPx) } : {}),
    ...(Number.isFinite(s.handleSegments) ? { handleSegments: Math.round(s.handleSegments) } : {}),
    glErr: wholeCount(s.glErr),
  };
}

/** The view that was left, for the next one's report. */
export function compactPrevView(view, ui, reason) {
  if (!view) return null;
  const out = {};
  for (const k of ['sig', 'print', 'chart', 'mode', 'surfaceView', 'visiblePanes']) if (view[k]) out[k] = view[k];
  if (ui?.mainTab) out.mainTab = ui.mainTab;
  if (Number.isFinite(view.zoom)) out.zoom = round2(view.zoom);
  if (reason) out.reason = String(reason).slice(0, 24);
  return Object.keys(out).length ? out : null;
}

const GPU_SAMPLE_CAP = 64;

// GPU workload fields from src/skip-log.js at 59d80f4f, lines 189–190,
// 848–858, 909–910, 926–933 and 964–965. The order of reads matters
// for live painter getters. Keep the field's reset and update rules together.
function peak(card, key, previous) {
  const n = Number(card[key]);
  return Number.isFinite(n) && n > previous ? n : previous;
}

function positiveSize(card, key, previous) {
  return Number.isFinite(Number(card[key])) && Number(card[key]) > 0
    ? Math.round(Number(card[key])) : previous;
}

// A child or a pass can turn off mid-episode. Its zero is a real reading.
function nonnegative(card, key, previous) {
  return Number.isFinite(Number(card[key])) && Number(card[key]) >= 0
    ? Math.round(Number(card[key])) : previous;
}

// These rows are constructed once, never on the frame path. The initial
// values are also the reset values at every episode boundary.
const field = (read, initial = 0) => Object.freeze({ read, initial });
export const FIELDS = Object.freeze({
  fboPasses: field(peak),
  drawCalls: field(peak),
  simRes: field(positiveSize),
  dyeRes: field(positiveSize),
  childActive: field((card, key, previous) => Boolean(card[key]) || previous, false),
  childRes: field(nonnegative),
  cuspCount: field(nonnegative),
  bloomLevels: field(nonnegative),
  shutTaps: field((card, key, previous) => Math.max(previous, nonnegative(card, key, previous))),
  renderW: field(positiveSize),
  renderH: field(positiveSize),
});
const keys = Object.keys(FIELDS);

function resetCard(values = {}) {
  for (const key of keys) values[key] = FIELDS[key].initial;
  return values;
}

function sampleCard(values, card) {
  for (const key of keys) values[key] = FIELDS[key].read(card, key, values[key]);
}

// The monitor reports cumulative counts. A smaller value begins a new
// series, and a missing value must not move the cursor.
function increment(cursor, key, raw) {
  const next = Number(raw);
  if (!Number.isFinite(next)) return 0;
  const previous = next < cursor[key] ? 0 : cursor[key];
  cursor[key] = Math.max(0, next);
  return Math.max(0, next - previous);
}

// A painter may expose a cumulative total, a per-frame increment, or
// both. Carry only its last total into the next episode. A device reset
// can start a new series even without a source or view switch.
function workCounter(hitKey, totalKey, fallbackKey) {
  const previous = new Map();
  let start = null, last = null, completed = 0, hits = 0;

  function sample(card, source, switched) {
    const hit = card[hitKey] ? (typeof card[hitKey] === 'number' ? card[hitKey] : 1) : 0;
    if (hit > 0) hits += hit;
    const raw = card[totalKey] !== undefined ? card[totalKey] : card[fallbackKey];
    if (!Number.isFinite(Number(raw))) return;
    const total = Math.max(0, Math.round(Number(raw)));
    if (start === null) {
      const prior = previous.get(source);
      if (prior !== undefined) start = total >= prior ? prior : Math.max(0, total - hit);
      else start = switched ? 0 : Math.max(0, total - hit);
    } else if (total < start) {
      start = Math.max(0, total - hit);
    }
    last = total;
  }

  function finishSource(source) {
    if (last === null) return;
    completed += Math.max(0, last - start);
    previous.set(source, last);
    start = last = null;
  }

  // Preserve the logger's fallback across source changes. Hits cover
  // the entire episode when the final source has no cumulative reading.
  function value() {
    return completed + (last === null ? hits : Math.max(0, last - start));
  }

  function reset(source) {
    finishSource(source);
    completed = hits = 0;
  }

  return { sample, finishSource, value, reset };
}

// Timer samples can arrive after an episode ends. Cursors and cumulative
// device counters persist per source, while the episode's readings reset.
// Reuse the two buffers across resets. Only the populated prefix is read.
export function createGpuEpisode() {
  const programs = workCounter('compiledThisFrame', 'totalCompiles', 'compiles');
  const targets = workCounter('fboAllocThisFrame', 'totalFboAllocs', 'fboAllocs');
  const gpuCursorBySource = new Map();
  const gpuSamples = new Float64Array(GPU_SAMPLE_CAP), gpuScratch = new Float64Array(GPU_SAMPLE_CAP);
  let gpuCount = 0, gpuHead = 0, gpuTotalSamples = 0, gpuMax = null, gpuP95Hint = null;
  let gpuQueueMsMax = null, gpuQueueSamples = 0, gpuInFlightMax = 0, gpuSource = '', gpuSourceKey = '';
  let gpuOverWallResults = null, gpuLateResults = 0, gpuMissingResults = 0, gpuDisjointCount = 0, gpuTimedOutResults = 0;
  let lifetimeGpuMsMax = null, lifetimeGpuQueueMsMax = null;
  const card = resetCard();
  let hasGpuSample = false, timerSupported = false;

  function getOrCreateGpuCursor(srcKey) {
    let cur = gpuCursorBySource.get(srcKey);
    if (!cur) {
      cur = {
        generation: null, fenceGen: null, lastSampleSeq: 0, startFrameSeq: 0, lastFrameSeq: 0,
        lastFencePollSeq: -1, lastFenceSeq: 0, lastMissing: 0, lastDisjoint: 0, lastTimedOut: 0,
        lastLifetimeGpuMsMax: 0, lastLifetimeQueueMsMax: 0,
      };
      gpuCursorBySource.set(srcKey, cur);
    }
    return cur;
  }

  function recordGpuTimerSample(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    gpuSamples[gpuHead] = ms;
    gpuHead = (gpuHead + 1) % GPU_SAMPLE_CAP;
    if (gpuCount < GPU_SAMPLE_CAP) gpuCount++;
    gpuTotalSamples++;
    if (gpuMax === null || ms > gpuMax) gpuMax = ms;
  }

  // Both sample sequence and fence sequence can restart on context loss.
  function sampleMonitor(gm, cur) {
    const gGen = Number.isFinite(gm.gpuGeneration) ? gm.gpuGeneration : 0;
    const fGen = Number.isFinite(gm.gpuFenceGen) ? gm.gpuFenceGen : (Number.isFinite(gm.gpuFenceGeneration) ? gm.gpuFenceGeneration : gGen);
    if (cur.generation !== null && cur.generation !== gGen) {
      cur.lastSampleSeq = 0; cur.startFrameSeq = 0; cur.lastFrameSeq = 0;
      cur.lastMissing = 0; cur.lastDisjoint = 0; cur.lastTimedOut = 0;
    }
    cur.generation = gGen;
    if (cur.fenceGen !== null && cur.fenceGen !== fGen) {
      cur.lastFencePollSeq = -1; cur.lastFenceSeq = 0;
    }
    cur.fenceGen = fGen;
    const prevFrameSeq = cur.lastFrameSeq;
    if (Number.isFinite(gm.gpuFrameSeq) && gm.gpuFrameSeq > cur.lastFrameSeq) cur.lastFrameSeq = gm.gpuFrameSeq;

    const lifeGMax = Number(gm.gpuMsMax);
    if (Number.isFinite(lifeGMax) && lifeGMax > 0) lifetimeGpuMsMax = lifetimeGpuMsMax === null ? lifeGMax : Math.max(lifetimeGpuMsMax, lifeGMax);
    const lifeQMax = Number(gm.lifetimeGpuQueueMsMax ?? gm.gpuQueueMsMax);
    if (Number.isFinite(lifeQMax) && lifeQMax > 0) lifetimeGpuQueueMsMax = lifetimeGpuQueueMsMax === null ? lifeQMax : Math.max(lifetimeGpuQueueMsMax, lifeQMax);

    if (typeof gm._readSamplesSince === 'function') {
      const fresh = gm._readSamplesSince(cur.lastSampleSeq, cur.generation);
      if (Array.isArray(fresh)) {
        for (const s of fresh) {
          if (!s) continue;
          if (Number.isFinite(s.seq) && s.seq > cur.lastSampleSeq) cur.lastSampleSeq = s.seq;
          const fromPriorWindow = Number.isFinite(s.sourceFrame) && s.sourceFrame > 0 && cur.startFrameSeq > 0 && s.sourceFrame <= cur.startFrameSeq;
          const fromOtherSource = Boolean(s.source && gm.source && String(s.source) !== String(gm.source));
          if (fromPriorWindow || fromOtherSource) gpuLateResults += 1;
          else {
            if (typeof s.overWall === 'boolean') gpuOverWallResults = (gpuOverWallResults ?? 0) + Number(s.overWall);
            recordGpuTimerSample(Number(s.ms));
          }
        }
      }
    } else if (Number.isFinite(gm.gpuSampleSeq) && gm.gpuSampleSeq > cur.lastSampleSeq) {
      cur.lastSampleSeq = gm.gpuSampleSeq;
      const srcFrame = Number(gm.gpuSampleFrame ?? gm.gpuLastResultFrame);
      const fromPriorWindow = Number.isFinite(srcFrame) && srcFrame > 0 && cur.startFrameSeq > 0 && srcFrame <= cur.startFrameSeq;
      if (fromPriorWindow || (gm.gpuSampleSource && gm.source && gm.gpuSampleSource !== gm.source)) gpuLateResults += 1;
      else recordGpuTimerSample(gpuTimerMs(gm));
    }

    gpuMissingResults += increment(cur, 'lastMissing', gm.gpuMissingResults);
    gpuDisjointCount += increment(cur, 'lastDisjoint', gm.gpuDisjointCount);
    gpuTimedOutResults += increment(cur, 'lastTimedOut', gm.gpuTimedOutResults);

    const hasSeqCounters = Number.isFinite(gm.gpuFencePollSeq) || Number.isFinite(gm.gpuFenceSeq) || Number.isFinite(gm.gpuFrameSeq);
    const pollAdvanced = Number.isFinite(gm.gpuFencePollSeq) && gm.gpuFencePollSeq > cur.lastFencePollSeq;
    const fenceAdvanced = Number.isFinite(gm.gpuFenceSeq) && gm.gpuFenceSeq > cur.lastFenceSeq;
    const frameAdvanced = Number.isFinite(gm.gpuFrameSeq) && gm.gpuFrameSeq > prevFrameSeq;
    if (pollAdvanced || fenceAdvanced || frameAdvanced || (!hasSeqCounters && gpuQueueSamples === 0)) {
      if (Number.isFinite(gm.gpuFencePollSeq)) cur.lastFencePollSeq = gm.gpuFencePollSeq;
      if (Number.isFinite(gm.gpuFenceSeq)) cur.lastFenceSeq = gm.gpuFenceSeq;
      if (gm.gpuQueueMs !== undefined && gm.gpuQueueMs !== null) {
        const qMs = Number(gm.gpuQueueMs);
        if (Number.isFinite(qMs) && qMs >= 0) {
          gpuQueueSamples += 1;
          if (gpuQueueMsMax === null || qMs > gpuQueueMsMax) gpuQueueMsMax = qMs;
        }
      }
      const inFl = Number(gm.gpuInFlight);
      if (Number.isFinite(inFl) && inFl > gpuInFlightMax) gpuInFlightMax = inFl;
    }
  }

  // Older painters expose only the latest values. A peak left over
  // from a previous episode is not another observation.
  function sampleSnapshot(gm, cur) {
    recordGpuTimerSample(gpuTimerMs(gm));
    const gMax = Number(gm.gpuMsMax);
    if (Number.isFinite(gMax) && gMax > 0) {
      lifetimeGpuMsMax = lifetimeGpuMsMax === null ? gMax : Math.max(lifetimeGpuMsMax, gMax);
      if (gMax > cur.lastLifetimeGpuMsMax) {
        cur.lastLifetimeGpuMsMax = gMax;
        if (gpuMax === null || gMax > gpuMax) gpuMax = gMax;
      }
    }
    const gP95 = Number(gm.gpuMsP95);
    if (Number.isFinite(gP95) && gP95 > 0 && (gpuP95Hint === null || gP95 > gpuP95Hint)) gpuP95Hint = gP95;
    const qMs = Number(gm.gpuQueueMs);
    if (gm.gpuQueueMs !== undefined && gm.gpuQueueMs !== null && Number.isFinite(qMs) && qMs >= 0) {
      gpuQueueSamples += 1;
      if (gpuQueueMsMax === null || qMs > gpuQueueMsMax) gpuQueueMsMax = qMs;
    }
    const qMax = Number(gm.gpuQueueMsMax);
    if (Number.isFinite(qMax) && qMax > 0) {
      lifetimeGpuQueueMsMax = lifetimeGpuQueueMsMax === null ? qMax : Math.max(lifetimeGpuQueueMsMax, qMax);
      if (qMax > cur.lastLifetimeQueueMsMax) {
        cur.lastLifetimeQueueMsMax = qMax;
        gpuQueueSamples += 1;
        if (gpuQueueMsMax === null || qMax > gpuQueueMsMax) gpuQueueMsMax = qMax;
      }
    }
    const inFl = Number(gm.gpuInFlight);
    if (Number.isFinite(inFl) && inFl > gpuInFlightMax) gpuInFlightMax = inFl;
  }

  function sample(gm, viewSwitchedSinceInit = false) {
    if (!gm || typeof gm !== 'object') return null;
    const srcKey = gm.source ? String(gm.source).slice(0, 24) : '_default';
    if (hasGpuSample && gpuSourceKey && srcKey !== gpuSourceKey) {
      programs.finishSource(gpuSourceKey);
      targets.finishSource(gpuSourceKey);
    }
    gpuSourceKey = srcKey;
    hasGpuSample = true;
    const cur = getOrCreateGpuCursor(srcKey);
    const isMonitored = gm.gpuGeneration !== undefined || gm.gpuSampleSeq !== undefined
      || gm.gpuFenceSeq !== undefined || gm.gpuFencePollSeq !== undefined
      || typeof gm._readSamplesSince === 'function';

    if (gm.source) gpuSource = String(gm.source).slice(0, 24);
    if (gm.timerSupported !== undefined) timerSupported = Boolean(timerSupported || gm.timerSupported);
    else if ((Number(gm.gpuMs) || 0) > 0 || (Number(gm.gpuMsMax) || 0) > 0 || (Number(gm.gpuSampleSeq) || 0) > 0) timerSupported = true;

    if (isMonitored) sampleMonitor(gm, cur);
    else sampleSnapshot(gm, cur);

    sampleCard(card, gm);
    programs.sample(gm, srcKey, viewSwitchedSinceInit);
    targets.sample(gm, srcKey, viewSwitchedSinceInit);
    return gm;
  }

  function summary({ zeroFrames = false } = {}) {
    if (!hasGpuSample) return null;
    let p50 = null, p95 = gpuP95Hint;
    if (gpuCount > 0) {
      for (let i = 0; i < gpuCount; i++) gpuScratch[i] = gpuSamples[i];
      const sub = gpuScratch.subarray(0, gpuCount);
      sub.sort();
      p50 = medianSorted(sub, gpuCount);
      if (gpuCount >= 4 || p95 === null) p95 = percentileSorted(sub, gpuCount, 0.95);
    }
    const fboPasses = Math.round(card.fboPasses);
    const drawCalls = Math.round(card.drawCalls);
    const compiles = programs.value();
    const fboAllocs = targets.value();
    const hasQueueWindow = !zeroFrames && (gpuQueueSamples > 0 || gpuInFlightMax > 0);
    return {
      ...(gpuSource ? { source: gpuSource } : {}),
      timerSupported,
      gpuTimerSamples: gpuTotalSamples,
      gpuMsP50: round2OrNull(p50), gpuMsP95: round2OrNull(p95), gpuMsMax: round2OrNull(gpuMax),
      ...(hasQueueWindow ? { gpuQueueMsMax: gpuQueueMsMax !== null ? round2(gpuQueueMsMax) : 0, gpuInFlightMax: Math.round(gpuInFlightMax) } : {}),
      ...(lifetimeGpuMsMax !== null ? { lifetimeGpuMsMax: round2(lifetimeGpuMsMax) } : {}),
      ...(lifetimeGpuQueueMsMax !== null ? { lifetimeGpuQueueMsMax: round2(lifetimeGpuQueueMsMax) } : {}),
      ...(gpuOverWallResults !== null ? { gpuOverWallResults } : {}),
      ...(gpuLateResults > 0 ? { gpuLateResults } : {}),
      ...(gpuMissingResults > 0 ? { gpuMissingResults } : {}),
      ...(gpuDisjointCount > 0 ? { gpuDisjointCount } : {}),
      ...(gpuTimedOutResults > 0 ? { gpuTimedOutResults } : {}),
      fboPasses, drawCalls,
      fboPassesMax: fboPasses, drawCallsMax: drawCalls,
      simRes: card.simRes, dyeRes: card.dyeRes, childActive: card.childActive, childRes: card.childRes,
      cuspCount: card.cuspCount, bloomLevels: card.bloomLevels, shutTaps: card.shutTaps,
      compiles, fboAllocs,
      compilesInEpisode: compiles,
      fboAllocsInEpisode: fboAllocs,
      renderW: card.renderW, renderH: card.renderH,
    };
  }

  function advanceGpuEpisodeBoundary() {
    for (const cur of gpuCursorBySource.values()) {
      cur.startFrameSeq = cur.lastFrameSeq;
    }
  }

  function range() {
    if (!gpuSourceKey) return null;
    const cur = gpuCursorBySource.get(gpuSourceKey);
    if (!cur) return null;
    return {
      source: gpuSourceKey,
      generation: cur.generation,
      fromFrameSeq: cur.startFrameSeq,
      toFrameSeq: cur.lastFrameSeq,
      lastSampleSeq: cur.lastSampleSeq,
    };
  }

  function reset() {
    programs.reset(gpuSourceKey);
    targets.reset(gpuSourceKey);
    advanceGpuEpisodeBoundary();
    gpuCount = gpuHead = gpuTotalSamples = gpuQueueSamples = gpuInFlightMax = 0;
    gpuMax = gpuP95Hint = gpuQueueMsMax = null;
    gpuOverWallResults = null;
    gpuLateResults = gpuMissingResults = gpuDisjointCount = gpuTimedOutResults = 0;
    lifetimeGpuMsMax = lifetimeGpuQueueMsMax = null;
    gpuSource = ''; gpuSourceKey = '';
    resetCard(card);
    hasGpuSample = timerSupported = false;
  }

  return { sample, summary, range, reset };
}
