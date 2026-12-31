// Gesture capture and full-viewer telemetry details for skip-log.js.

import { wheelIsPinch, wheelModHeld } from './wheel-route.js';
import { asksForPlace } from './place-hand.js';
import { createTelemetryTransport as createTransport } from './telemetry-transport.js';
import { regionReadings } from './region-ppt.js';
import { readUhpFold } from './uhp-fold.js';
import { readReleaseTurn } from './release-turn.js';
import { ringWrapForView } from './ring-wrap.js';
import { recordedRiemannPole } from './riemann-pole.js';
import { recordedUnfoldSeams } from './unfold-seams.js';
import { GHOST_COUNTED } from './meter-words.js';
import { MAX_TOUCH_POINTS } from '../collector/src/touch-path.js';

import {
  MAX_SWIPES_PER_EPISODE,
  clamp01,
  round1,
  round3,
  wholeMs,
  wholeCount,
  handoverOf,
  ghostGenOf,
  ghostMaxOf,
  addWheelSample,
  formatWheelStep,
  formatSlideStep,
  compactReportForStorage,
  swipeDirFromDelta,
  countsSince,
  latestHandover,
  formatSwipeEntry,
} from './skip-log-format.js';

function viewerEvidence(raw, d) {
  let fidelity = regionReadings(raw.fidelity);
  const fold = readUhpFold(raw.fidelity?.uhpFold);
  if (fold) (fidelity ??= {}).uhpFold = fold;
  return { fidelity, readings: {
    releaseTurn: readReleaseTurn(d.releaseTurn) ?? undefined,
    ringWrap: ringWrapForView(raw, d.ringWrap) ?? undefined,
    riemannPole: recordedRiemannPole(raw) ?? undefined,
    unfoldSeams: recordedUnfoldSeams(raw) ?? undefined,
  } };
}

export function createTelemetryTransport(options) {
  return createTransport(options, { compactReportForStorage, viewerEvidence });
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

// What waits for its first picture: a contact on a pane, the swipe that its lift
// leaves open, a batch of wheel events and the first input of a view.
// `firstFrameMs` runs from the input to the first picture drawn after it. The
// other two run to the earliest such picture handed over, and shown.
export const noWait = () => ({
  firstFrameMs: null, inputToHandoffMs: null, inputToShownMs: null,
  firstDrawMissingReason: null, cancelled: false, backgrounded: false,
});
export const awaitsDraw = (w) => w.firstFrameMs === null && !w.cancelled && !w.backgrounded;
export const whyNoDraw = (w) => (w.firstFrameMs !== null ? null
  : w.firstDrawMissingReason || (w.cancelled ? 'pointer-cancelled' : 'no-draw-before-flush'));

function noteFirstDraw(w, ms) {
  w.firstFrameMs = ms;
  w.firstDrawMissingReason = null;
}

// Where the host reports no draws, the meter's count of frames says that one came.
export function noteDrawByFrames(w, framesNow, ptNow) {
  if (framesNow > w.startFrames) noteFirstDraw(w, Math.max(0, ptNow - w.startPerfT));
}

// A picture says which inputs it used up to. One that does not say counts for all.
const covers = (consumed, seq) => !Number.isFinite(consumed) || consumed >= seq;

/** A picture was drawn, handed over or shown (`stage`: 'draw', 'handoff', 'shown'). `drawnPerfT`: when it was drawn, NaN where nobody says. */
export function noteStage(w, stage, pane, consumed, ptNow, drawnPerfT) {
  if (w.cancelled || w.backgrounded || (pane && w.target !== pane) || !covers(consumed, w.inputSeq)) return;
  const ms = Math.max(0, ptNow - w.startPerfT);
  if (stage === 'draw') {
    if (w.firstFrameMs === null) noteFirstDraw(w, ms);
    return;
  }
  // Presentation callbacks can arrive out of order. Keep the earliest
  // eligible timestamp within each interaction until the record seals.
  if (w.firstFrameMs === null || ms < w.firstFrameMs || drawnPerfT < w.startPerfT) return;
  if (stage === 'handoff') {
    if (ms < (w.inputToHandoffMs ?? Infinity)) w.inputToHandoffMs = ms;
  } else if (ms < (w.inputToShownMs ?? Infinity)) w.inputToShownMs = ms;
}

/** The page was hidden before the picture came. */
export function noteHidden(w) {
  if (w.firstFrameMs !== null || w.cancelled) return;
  w.backgrounded = true;
  w.firstDrawMissingReason = 'backgrounded-before-draw';
}

/** Hear the contacts and the wheel of `target`. The function given back stops it. */
function listenTo(target, { onDown, onMove, onUp, onWheel }, options) {
  const all = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['wheel', onWheel]];
  for (const [type, fn] of all) target.addEventListener(type, fn, options);
  return () => { for (const [type, fn] of all) target.removeEventListener(type, fn, options); };
}

const pageWindow = () => (typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null);
const rangeOf = (ev) => {
  const el = ev?.target;
  return el && el.tagName === 'INPUT' && el.type === 'range' ? el : null;
};

/** Create DOM pointer/wheel/slider capture + batching controller for `createSkipLogger`. */
export function createGestureCaptureController({
  now, perfNow, cleanupFns, getEpisodeStartMs, getEpisodeStartPerfMs, getSync,
  getSyncCursor, getTotalDrawSerial,
  nextInputSeq, getGhostCursor, noteInteractionCancelled, notePress = () => {},
  snapshotFidelity, readFluidMotion, snapshotPaintState, getGhostWindowMax,
  readCurrentZoom, getWheelKind, noteActivity, noteInteractionStart,
  noteZoomSample, recordAction, recordEvent, noteNoopClick, pushTrace, getEventSeq, getJsErrorCount,
  getAddressHash, pushSwipe, getSwipeCount, getTierEventCount, samplePendingLatencies,
  sampleSwipeRuntime, finalizeOpenSwipe, setOpenSwipe, onMotionEnd,
}) {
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
  let noopWin = null;
  const activePointers = new Map();
  // lastPair: the number of the pattern's last two fingers; pairNow: those that are down, on the pattern or on what lies open.
  let nextPair = 0, lastPair = null, pairNow = null;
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
      t: wholeMs(first - getEpisodeStartPerfMs()),
      dt: p.windowMoves ? wholeMs(p.windowLast - first) : 0,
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
      if (op === 'drag' || op === 'surface-drag') pendingCamera.released = {
        op, target: op === 'drag' ? 'pattern' : 'surface', inputKind: trace.ptr, camera: pendingCamera.trace, windowMoves: 0,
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

  const onUiNoop = (ev) => noteNoopClick(ev?.detail);

  function unbindWindowNoop() {
    try { noopWin?.removeEventListener('orbiflow:ui-noop', onUiNoop); } catch {}
    noopWin = null;
  }

  function bindWindowNoop() {
    const win = pageWindow();
    if (!win || noopWin === win) return;
    unbindWindowNoop();
    noopWin = win;
    win.addEventListener('orbiflow:ui-noop', onUiNoop);
    cleanupFns.push(unbindWindowNoop);
  }

  // What the meters had counted when a contact or a batch began.
  function captureStartCounters(st0, fid0) {
    const ghost = getGhostCursor(), generation = ghost ? ghost.generation ?? ghostGenOf(fid0) : null;
    return {
      startFrames: Number(st0?.frames) || 0,
      startSkips: Number(st0?.skips) || 0,
      startSyncGen: Number.isFinite(st0?.generation) ? st0.generation : null,
      startPops: Number(fid0?.pops) || 0,
      startTierEventsIdx: getTierEventCount(),
      startGhostCursor: ghost && (generation !== null ? { serial: ghost.serial, generation } : ghost.serial),
      startGhostMax: ghostMaxOf(fid0),
      startGhostFrames: Number(fid0?.ghost?.ghostFrames) || 0,
      startHandoverWorst: Number(handoverOf(st0)?.worst) || 0,
    };
  }

  function readWheelKind() {
    if (typeof getWheelKind !== 'function') return '';
    try { return String(getWheelKind() || '').slice(0, 16); } catch { return ''; }
  }

  const wheelAwaitsDraw = () => Boolean(wheelBatch && !wheelBatch.backgrounded && (wheelBatch.firstFrameMs === null || wheelBatch.lastEventDrawMs === null));

  function flushWheelBatch(stOverride = null, leavingZoom = undefined) {
    wheelBatchTimer.cancel();
    if (!wheelBatch) return;
    if (getTotalDrawSerial() === 0 && wheelAwaitsDraw()) samplePendingLatencies();
    const b = wheelBatch; wheelBatch = null;
    // A fast reversal can return to its start. Only ignore a wholly idle batch.
    if (!(b.maxDeltaPx > 0)) return;

    const cur = stOverride || getSyncCursor();
    let st = stOverride || (cur ? null : getSync());
    const fid = snapshotFidelity();
    let gw = null, ghostMax = 0, ghostFrames = 0;
    if (b.startGhostCursor !== null && typeof getGhostWindowMax === 'function') {
      try {
        gw = getGhostWindowMax(b.startGhostCursor, { peek: true });
        ghostMax = gw && gw.samples > 0 ? (Number(gw.maxScore) || 0) : 0;
        ghostFrames = gw && gw.samples > 0 ? wholeCount(gw.ghostFrames) : 0;
      } catch { /* ignore */ }
    } else if (fid) {
      const gScore = Number(fid.ghost?.score) || 0, gMaxNow = ghostMaxOf(fid);
      ghostMax = Math.max(gScore, gMaxNow > b.startGhostMax ? gMaxNow : 0);
      ghostFrames = wholeCount((Number(fid.ghost?.ghostFrames) || 0) - b.startGhostFrames);
    }
    b.ghostMax = ghostMax; b.ghostFrames = ghostFrames;
    b.firstDrawMissingReason = whyNoDraw(b);
    // A newly selected picture can have a different zoom before the
    // logger receives its view-change notification.
    const endZoom = leavingZoom === undefined ? readCurrentZoom() : leavingZoom;
    if (endZoom !== null) { b.endZoom = endZoom; noteZoomSample(endZoom); }
    b.wheelKind ||= readWheelKind();
    const zoomed = Number.isFinite(b.startZoom) && Number.isFinite(b.endZoom) && Math.abs(b.endZoom - b.startZoom) > 1e-3;
    b.routed = zoomed || b.op === 'zoom' ? 'zoom' : 'pan';
    const epStartMs = getEpisodeStartMs(), epStartPerfMs = getEpisodeStartPerfMs();
    pushTrace(Object.assign(b.camera || {}, formatWheelStep(b, epStartMs)));

    const counts = countsSince(b, cur, st, fid, getTierEventCount());

    if ((ghostMax >= GHOST_COUNTED || counts.skips > 0 || counts.pops > 0) && getSwipeCount() < MAX_SWIPES_PER_EPISODE) {
      if (!st && counts.skips > 0) st = getSync();
      const dt = wholeMs(b.lastAt - b.t0);
      const dist = Math.hypot(b.dx / b.rectW, b.dy / b.rectH);
      // Mean travel speed is a lower bound on peak speed even for a closed path.
      const vPeakPx = Math.max(Number(gw?.scrollVelPx) || 0, dt > 0 ? b.travel / (dt / 1000) : b.maxDeltaPx * 60);
      pushSwipe(formatSwipeEntry({
        op: b.op, target: b.target, t: wholeMs(b.t0 - epStartMs), dt,
        x0: round3(b.x), y0: round3(b.y), x1: round3(b.x), y1: round3(b.y), dist: round3(dist), pathLen: round3(b.pathLen),
        straightness: round3(clamp01(dist / b.pathLen)), angleDeg: Math.round(((Math.atan2(b.dy, b.dx) * 180 / Math.PI) + 360) % 360),
        dir: swipeDirFromDelta(b.absX, b.absY), flick: false, ptr: 'wheel', fingers: b.op === 'zoom' ? 2 : 1,
        vMean: dt > 0 ? round3(b.pathLen / (dt / 1000)) : 0, vRelease: 0,
        vPeakPx: round1(vPeakPx), stepMaxPx: round1(Math.max(Number(gw?.stepPx) || 0, b.maxDeltaPx)), ghostMax, ghostFrames,
      }, {
        ...counts, coastMs: 0,
        firstFrameMs: b.firstFrameMs,
        inputToHandoffMs: b.inputToHandoffMs,
        inputToShownMs: b.inputToShownMs,
        firstDrawMissingReason: b.firstDrawMissingReason,
        handedMaxMs: latestHandover(st, b, counts.frames, epStartMs, epStartPerfMs), surrogate: false,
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
  function dropScrub() {
    if (scrubTimer !== null) clearTimeout(scrubTimer);
    scrubTimer = scrubBatch = null;
  }
  function cancelPendingTimers() {
    wheelBatchTimer.cancel();
    slideBatchTimer.cancel();
    dropScrub();
    for (const fn of [...deadClickCleanups]) fn();
  }

  // slidesOpen: does this event of a hand on the Surface move what lies open there, as it moves the pattern (page-open-hand.js, takes)? Then the time to its first picture is kept as the pattern's is.
  // (Until Fri 25 Dec 2026 it was asked only whether something lay open. The end of a swipe that had turned the figure moves nothing there, and a key pressed later stopped its clock: 1.9 s, of a wheel that did nothing.)
  function attachGestureCapture({ patternEl = null, patternEls = null, getPatternRect = null, surfaceEl = null, surfaceEls = null, getSurfaceRect = null, cardsEl = null, isPainting = null, slidesOpen = null } = {}) {
    bindWindowNoop();
    const lastSliderVal = new WeakMap();
    const sliderWas = (el, val) => {
      if (lastSliderVal.has(el)) return lastSliderVal.get(el);
      const start = Number(el.defaultValue);
      return Number.isFinite(start) ? start : val;
    };
    const seenEvents = new WeakSet();
    const boundTargets = new Map();
    const dedup = (fn) => (ev) => {
      if (ev && typeof ev === 'object') {
        if (seenEvents.has(ev)) return;
        seenEvents.add(ev);
      }
      fn(ev);
    };

    const bindPointerTarget = (el, targetKind, isPrimary) => {
      if (typeof el.addEventListener !== 'function') return;
      let cachedRect = null;
      // Share the primary renderer's bounds (including its scroll and resize
      // invalidations) instead of measuring the same canvas again; sibling canvases (#p2, #zipc, #unfc) measure themselves.
      const sharedRect = isPrimary ? (targetKind === 'pattern' ? getPatternRect : getSurfaceRect) : null;
      const getRect = sharedRect || (() => cachedRect || (cachedRect = typeof el.getBoundingClientRect === 'function'
        ? el.getBoundingClientRect() : { left: 0, top: 0, width: el.clientWidth || 1, height: el.clientHeight || 1 }));
      const invalidateRect = () => { cachedRect = null; };
      let resizeObserver = null;
      if (typeof ResizeObserver === 'function') { try { resizeObserver = new ResizeObserver(invalidateRect); resizeObserver.observe(el); } catch { resizeObserver = null; } }
      const win = pageWindow();
      win?.addEventListener('resize', invalidateRect, { passive: true });

      const slides = (ev) => targetKind === 'pattern' || (isPrimary && !!slidesOpen?.(ev));
      const onDown = (ev) => {
        if (!ev || activePointers.has(ev.pointerId)) return;
        if (slides(ev) && !activePointers.size) pendingCamera = null;
        flushWheelBatch(); flushSlideBatch();
        if (activePointers.size === 0) finalizeOpenSwipe(now());
        const rect = getRect(), w = Math.max(1, rect.width || el.clientWidth || 1), h = Math.max(1, rect.height || el.clientHeight || 1);
        const x0 = clamp01((ev.clientX - rect.left) / w), y0 = clamp01((ev.clientY - rect.top) / h);
        // (three fingers take the whole picture along, as Alt does: the third one's stroke tells of it, and the two before it, whose own has ended, tell no more)
        const third = ev.pointerType === 'touch' && activePointers.size === 2 && [...activePointers.values()].every((p) => p.ptr === 'touch' && p.ownerEl === el);
        const op = third || asksForPlace(ev) ? 'place' : targetKind === 'surface' ? 'surface-drag' : (isPainting?.() ? 'paint' : 'drag');
        if (third) for (const p of activePointers.values()) p.gaveOver = true;
        const t0 = now(), pt = perfNow(), st0 = getSyncCursor() || getSync(), fid0 = snapshotFidelity(), fl0 = readFluidMotion();
        const inputSeq = nextInputSeq();
        noteActivity(t0);
        const fingersNow = activePointers.size + 1;
        for (const existing of activePointers.values()) if (fingersNow > existing.maxFingers) existing.maxFingers = fingersNow;
        activePointers.set(ev.pointerId, {
          op, target: targetKind, t0, startPerfT: pt, lastT: pt, tailT: pt,
          x0, y0, x1: x0, y1: y0, tailX: x0, tailY: y0,
          pathLen: 0, vPeakPx: 0, stepMaxPx: 0, maxFingers: fingersNow, moved: 0,
          inputSeq, ...captureStartCounters(st0, fid0), ...noWait(),
          ghostMax: 0, ghostFrames: 0,
          surrogate: !!fl0?.swipeSurrogateActive, startSurrogateFrames: Number(fl0?.swipeSurrogateFrames) || 0,
          rect, ptr: ev.pointerType || 'mouse', ownerEl: el,
          inputKind: ['mouse', 'pen', 'touch'].includes(ev.pointerType) ? ev.pointerType : null,
          windowMoves: 0, split: false, cameraReported: false,
        });
        lastPair = pairNow = null;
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
              pairNow = p.pairStart = other.pairStart = { armed: false, second: p };
            } else {
              other.touchPath = p.touchPath = null;
            }
          }
        }
        if (isPrimary && op === 'surface-drag' && ev.pointerType === 'touch' && fingersNow === 2 && slides(ev)) {
          // Two fingers move what lies open as they move the pattern. The collector
          // knows pairs of the pattern's alone: these have the time, and no more.
          const [other, p] = activePointers.values();
          if (other.ownerEl === el && other.inputKind === 'touch' && !other.split) pairNow = p.pairStart = other.pairStart = { armed: false, second: p };
        }
        if (fingersNow > 2) for (const p of activePointers.values()) p.touchPath = null;
        recordAction(op); noteInteractionStart(op, targetKind, pt, inputSeq, Number(st0?.frames) || 0);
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
          if (p.pairStart && !p.pairStart.armed && activePointers.size === 2 && p.pairStart === pairNow) {
            p.pairStart.armed = true;
            // The second press starts the pair. Keep the pair's response
            // on that trace row even if the first finger moves first. Its
            // earlier single-finger response stays on the first row.
            const { second } = p.pairStart;
            second.camera = startCamera(second.op, ev.timeStamp, {}, pt);
          }
        }
        if (p.op !== 'paint' && stepPx > 0 && !p.camera && p.maxFingers === 1 && slides(ev)) {
          // Keep the first sample, but arm only once the hand has crossed the
          // tap tolerance in pattern-gestures.js. A pen can tremble in place.
          if (!p.moved) { p.firstMove = ev.timeStamp; p.firstSeen = pt; }
          if (p.ptr === 'pen') p.moved = Math.max(p.moved, Math.abs(nx - p.x0) * w + Math.abs(ny - p.y0) * h);
          else p.moved += Math.abs(dxNorm) * w + Math.abs(dyNorm) * h;
          if (p.moved > 5) p.camera = startCamera(p.op, p.firstMove, {}, p.firstSeen);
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
        const cancelled = ev.type === 'pointercancel';
        const tNow = now(), ptNow = perfNow(), t = wholeMs(p.t0 - getEpisodeStartMs());
        noteActivity(tNow);
        if (cancelled) {
          p.cancelled = true;
          noteInteractionCancelled(p.inputSeq);
        } else {
          sampleSwipeRuntime(p, ptNow);
        }
        const dt = wholeMs(tNow - p.t0), tailDt = Math.max(16, p.lastT - p.tailT);
        const tailDist = Math.hypot(p.x1 - p.tailX, p.y1 - p.tailY);
        const flick = !cancelled && tailDist > 0.025 && (tailDist / (tailDt / 1000)) > 0.35;
        const dx = p.x1 - p.x0, dy = p.y1 - p.y0, dist = Math.hypot(dx, dy), pathLen = Math.max(dist, p.pathLen);
        // (what a hand puts down stays: no flick, and no swipe among the strokes that move a surface)
        const swiped = p.op !== 'place' && (flick || dist >= 0.012 || pathLen >= 0.015);
        if (swiped) lastDragEndAt = tNow;
        if (cancelled && pendingCamera?.trace === p.camera) pendingCamera = null;
        if (p.gaveOver) { onMotionEnd(); return; }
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
          op: p.op, ...(p.op === 'place' ? { target: p.target } : {}), t, dt,
          x0: round3(p.x0), y0: round3(p.y0), x1: round3(p.x1), y1: round3(p.y1), flick: flick && p.op !== 'place',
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
            ...p, t, startRelMs: t, dt, upT: tNow,
            x0: round3(p.x0), y0: round3(p.y0), x1: round3(p.x1), y1: round3(p.y1),
            dist: round3(dist), pathLen: round3(pathLen), straightness: round3(pathLen > 1e-4 ? Math.min(1, dist / pathLen) : 1),
            angleDeg: Math.round(((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360), dir: swipeDirFromDelta(dx, dy),
            flick, fingers: p.maxFingers,
            vMean: dt > 0 ? round3(dist / (dt / 1000)) : 0, vRelease: round3(tailDist / (tailDt / 1000)),
            vPeakPx: round1(p.vPeakPx), stepMaxPx: round1(p.stepMaxPx),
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
        const seq = nextInputSeq();
        let startedBatch = false;
        if (!wheelBatch) {
          startedBatch = true;
          const rect = getRect(), w = Math.max(1, rect.width || 1), h = Math.max(1, rect.height || 1);
          const st0 = getSyncCursor() || getSync(), fid0 = snapshotFidelity(), z0 = readCurrentZoom();
          if (z0 !== null) noteZoomSample(z0);
          wheelBatch = {
            op, target: targetKind, t0: tNow, lastAt: tNow,
            startPerfT: pt, lastEventPerfT: pt, inputSeq: seq, lastInputSeq: seq,
            ...noWait(), lastEventDrawMs: null, firstDrawLastEventMs: null,
            lastEventStartFrames: Number(st0?.frames) || 0,
            events: 0, maxGapMs: 0, startRelMs: wholeMs(tNow - getEpisodeStartMs()),
            dx: 0, dy: 0, maxDeltaPx: 0, deltaMode: evMode, wheelPath: [],
            absX: 0, absY: 0, pathLen: 0, travel: 0,
            wheelKind: readWheelKind(),
            startZoom: z0, endZoom: z0, rectW: w, rectH: h,
            x: clamp01((ev.clientX - rect.left) / w), y: clamp01((ev.clientY - rect.top) / h),
            ...captureStartCounters(st0, fid0),
          };
          noteInteractionStart(op, targetKind, pt, seq, wheelBatch.startFrames);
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
          const cNow = getSyncCursor();
          if (cNow) wheelBatch.lastEventStartFrames = Number(cNow.frames) || 0;
        }
        wheelBatch.lastStamp = stamp;
        addWheelSample(wheelBatch, tNow, evDx, evDy);
        wheelBatch.absX += Math.abs(evDx);
        wheelBatch.absY += Math.abs(evDy);
        wheelBatch.pathLen += Math.hypot(evDx / wheelBatch.rectW, evDy / wheelBatch.rectH);
        const dMag = Math.hypot(evDx, evDy);
        wheelBatch.travel += dMag;
        if (dMag > 0 && !wheelBatch.camera && slides(ev)) wheelBatch.camera = startCamera(op, stamp, {}, pt);
        if (dMag > wheelBatch.maxDeltaPx) wheelBatch.maxDeltaPx = dMag;
        wheelBatch.lastAt = tNow;
        if (!startedBatch && wheelBatch.firstFrameMs === null) samplePendingLatencies(pt);
        wheelBatchTimer.reset();
        recordAction(op);
        if (startedBatch) onMotionEnd();
        else onMotionEnd({ hotWheel: true });
      };

      const once = { onDown: dedup(onDown), onMove: dedup(onMove), onUp: dedup(onUp), onWheel: dedup(onWheel) };
      boundTargets.set(el, once);
      const stopListening = listenTo(el, once, { passive: true });
      cleanupFns.push(() => {
        boundTargets.delete(el);
        for (const [pid, ptr] of activePointers.entries()) if (ptr.target === targetKind) activePointers.delete(pid);
        if (resizeObserver) try { resizeObserver.disconnect(); } catch {}
        win?.removeEventListener('resize', invalidateRect);
        stopListening();
      });
    };

    const listOf = (first, more) => [...new Set([first, ...(Array.isArray(more) ? more : [])])].filter(Boolean);
    for (const el of listOf(patternEl, patternEls)) bindPointerTarget(el, 'pattern', el === patternEl);
    for (const el of listOf(surfaceEl, surfaceEls)) bindPointerTarget(el, 'surface', el === surfaceEl);

    // Capture on window before ancestor capture stopPropagation() hooks (e.g. stage2 for #p2 Commas, #zipview for #zipc).
    const win = boundTargets.size > 0 ? pageWindow() : null;
    if (win) {
      const findBoundForTarget = (target) => {
        if (!target) return null;
        const direct = boundTargets.get(target);
        if (direct) return direct;
        for (const [el, h] of boundTargets.entries()) {
          if (typeof el.contains === 'function' && el.contains(target)) return h;
        }
        return null;
      };
      // A contact stays with the pane that it began on, wherever it moves and lifts.
      const findBoundForContact = (ev) => boundTargets.get(activePointers.get(ev?.pointerId)?.ownerEl) || findBoundForTarget(ev?.target);
      const stopListening = listenTo(win, {
        onDown: (ev) => findBoundForTarget(ev?.target)?.onDown(ev),
        onMove: (ev) => findBoundForContact(ev)?.onMove(ev),
        onUp: (ev) => findBoundForContact(ev)?.onUp(ev),
        onWheel: (ev) => findBoundForTarget(ev?.target)?.onWheel(ev),
      }, { capture: true, passive: true });
      cleanupFns.push(() => { stopListening(); boundTargets.clear(); });
    }

    if (cardsEl && typeof cardsEl.addEventListener === 'function') {
      const onInput = (ev) => {
        const input = rangeOf(ev);
        if (!input) return;
        flushWheelBatch();
        const tNow = now(), idStr = String(input.id || ''), card = input.closest?.('.card');
        const cutId = card?.dataset?.cut ? String(card.dataset.cut) : idStr.replace(/^(?:len|tw)/, '');
        const param = idStr.startsWith('tw') ? 'tw' : 'len', val = Number(input.value);
        if (!Number.isFinite(val)) return;
        if (slideBatch && (slideBatch.cutId !== cutId || slideBatch.param !== param || tNow - slideBatch.lastAt > 350)) flushSlideBatch();
        if (!slideBatch) slideBatch = { t0: tNow, lastAt: tNow, cutId, param, from: sliderWas(input, val), to: val };
        else { slideBatch.to = val; slideBatch.lastAt = tNow; }
        lastSliderVal.set(input, val);
        slideBatchTimer.reset();
        recordAction('slide'); onMotionEnd();
      };
      const onChange = (ev) => {
        const input = rangeOf(ev);
        if (!input) return;
        const val = Number(input.value);
        if (Number.isFinite(val)) lastSliderVal.set(input, val);
        flushSlideBatch(); onMotionEnd();
      };
      cardsEl.addEventListener('input', onInput, { passive: true });
      cardsEl.addEventListener('change', onChange, { passive: true });
      cleanupFns.push(() => { cardsEl.removeEventListener('input', onInput); cardsEl.removeEventListener('change', onChange); });
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && typeof MutationObserver === 'function') {
      let lastLiveClick = { btn: null, at: -1e9 };
      const isCatalogOpenNow = () => {
        try {
          const dlg = document.getElementById('famous');
          return !!(dlg && (dlg.open || dlg.hasAttribute('open')));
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
        if (btn.closest?.('.win-bar, #ctrl-bar, #famous')) notePress(eventStamp(ev.timeStamp, perfNow()));      // (a tab, a key of the bar, a surface)
        if (now() - lastDragEndAt < 120) return;
        const clickT = now();
        const seq0 = getEventSeq(), hash0 = getAddressHash(), err0 = getJsErrorCount();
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
          const seqChanged = getEventSeq() !== seq0;
          const hashChanged = getAddressHash() !== hash0;
          const acted = mutCount > 0 || seqChanged || hashChanged;
          if (acted) {
            lastLiveClick = { btn, at: now() };
            if (!seqChanged && !ev.defaultPrevented) {
              const evalStep = classifyEvalControl(btn, rawLabel);
              if (evalStep) recordEvent(evalStep.op, evalStep.detail);
            }
          }
        }, 0);
        postClickTimer?.unref?.();
        timerId = setTimeout(() => {
          timerId = null;
          cancelDeadClick();
          if (ev.defaultPrevented) return;
          const hashNow = getAddressHash();
          const acted = mutCount > 0 || getEventSeq() !== seq0 || hashNow !== hash0 || getJsErrorCount() !== err0;
          if (acted) { lastLiveClick = { btn, at: now() }; return; }
          if (btn === lastLiveClick.btn && (now() - lastLiveClick.at) < 500) return;
          if (btn.id === 'famous-key' && (isCatalogOpenNow() || (now() - clickT) < 500 && lastLiveClick.btn === btn)) return;
          recordEvent('dead-click', { id: String(btn.id || '').slice(0, 32), label: rawLabel });
        }, 280);
        timerId?.unref?.();
        deadClickCleanups.add(cancelDeadClick);
      };
      document.addEventListener('click', onClickCapture, { capture: true, passive: true });
      cleanupFns.push(() => { document.removeEventListener('click', onClickCapture, { capture: true }); for (const fn of [...deadClickCleanups]) fn(); });

      // Capture Unfold / Zip timeline scrub range inputs cleanly
      const flushScrub = () => {
        const b = scrubBatch;
        dropScrub();
        if (b && Math.abs(b.to - b.from) > 1e-4) recordEvent(b.op, { from: b.from, to: b.to, dt: wholeMs(b.lastAt - b.t0) });
      };
      const onDocInput = (ev) => {
        const el = rangeOf(ev), id = el?.id;
        if (id !== 'unf-range' && id !== 'zip-range') return;
        const op = id === 'unf-range' ? 'unfold-scrub' : 'zip-scrub';
        const val = Number(el.value);
        if (!Number.isFinite(val)) return;
        const tNow = now();
        if (scrubBatch && (scrubBatch.op !== op || tNow - scrubBatch.lastAt > 360)) flushScrub();
        if (!scrubBatch) scrubBatch = { op, t0: tNow, lastAt: tNow, from: sliderWas(el, val), to: val };
        else { scrubBatch.to = val; scrubBatch.lastAt = tNow; }
        lastSliderVal.set(el, val);
        if (scrubTimer !== null) clearTimeout(scrubTimer);
        scrubTimer = setTimeout(flushScrub, 360);
        scrubTimer?.unref?.();
      };
      document.addEventListener('input', onDocInput, { passive: true });
      cleanupFns.push(() => { document.removeEventListener('input', onDocInput); dropScrub(); });
    }

    return () => { while (cleanupFns.length) try { cleanupFns.pop()(); } catch {} };
  }

  function onPaneStage(stage, pane, consumed, ptNow, drawnPerfT) {
    for (const p of activePointers.values()) noteStage(p, stage, pane, consumed, ptNow, drawnPerfT);
    const b = wheelBatch;
    if (!b || b.backgrounded || (pane && b.target !== pane)) return;
    const first = b.firstFrameMs === null;
    noteStage(b, stage, pane, consumed, ptNow, drawnPerfT);
    if (stage !== 'draw' || !covers(consumed, b.lastInputSeq)) return;
    const lastMs = Math.max(0, ptNow - b.lastEventPerfT);
    if (first && b.events > 1) b.firstDrawLastEventMs = lastMs;
    if (b.lastEventDrawMs === null) b.lastEventDrawMs = lastMs;
  }

  function onPageHidden() {
    for (const p of activePointers.values()) noteHidden(p);
    if (wheelBatch) noteHidden(wheelBatch);
  }

  return {
    attachGestureCapture, bindWindowNoop, flushWheelBatch, flushSlideBatch,
    startCamera, noteCameraFrame, openPointerMotions, splitPointers,
    lastTouchPair: () => lastPair,
    resetCameraStart() { pendingCamera = lastCamera = null; },
    cancelPlayStart() { if (pendingCamera?.op === 'play') pendingCamera = null; },
    cameraResponse: () => cameraResponse,
    cameraStart: () => lastCamera && { ...lastCamera },
    hasPendingWheelLatency: wheelAwaitsDraw,
    hasPendingPointerLatency: () => {
      for (const p of activePointers.values()) if (awaitsDraw(p)) return true;
      return false;
    },
    hasPendingSlide: () => Boolean(slideBatch),
    isWheelRecentlyActive: (tNow) => Boolean(wheelBatch && tNow - wheelBatch.lastAt < 120),
    onPaneStage, onPageHidden,
    sampleWheelLatency(framesNow, ptNow) {
      const b = wheelBatch, lastMs = Math.max(0, ptNow - b.lastEventPerfT);
      if (b.firstFrameMs === null) {
        noteDrawByFrames(b, framesNow, ptNow);
        if (b.firstFrameMs !== null && b.events > 1) b.firstDrawLastEventMs = lastMs;
      }
      if (b.lastEventDrawMs === null && framesNow > b.lastEventStartFrames) b.lastEventDrawMs = lastMs;
    },
    sampleActivePointersByFrames(framesNow, ptNow) {
      for (const p of activePointers.values()) if (awaitsDraw(p)) noteDrawByFrames(p, framesNow, ptNow);
    },
    close() {
      unbindWindowNoop();
      activePointers.clear();
      lastPair = pairNow = null;
      cancelPendingTimers();
    },
    cancelPendingTimers,
  };
}
