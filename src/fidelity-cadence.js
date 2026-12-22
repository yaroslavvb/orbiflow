// fidelity-cadence.js: does it go on evenly? The picture's cadence (is what is drawn new as often as the screen shows it?)
// and the camera's (does a drag, a wheel, a zoom, a coast or Play move in even steps?).

import {
  clampVal, CADENCE_STALE_DIFF, CADENCE_DROP_RATIO, decodeCadenceBurstBytes, summarizeCadenceSamples, sampleStopped, sampleMs,
  childShows, sampleMoves, freshFps, subRateOf,
} from './fidelity-math.js';

const CADENCE_WIN = 16;
const CADENCE_MIN_WIN = 8;
const CADENCE_STREAK_REQ = 10;
const CADENCE_PAUSE_MS = 180;
const CADENCE_ZERO_PX = 0.25;
const CADENCE_PIC_WIN = 24;
const IDLE_CADENCE = Object.freeze({ active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 });

function summarizeStepWindow(buf, count) {
  let sum = 0, sum2 = 0, zeros = 0, max = 0;
  for (let i = 0; i < count; i++) {
    const v = buf[i];
    sum += v; sum2 += v * v;
    if (v < CADENCE_ZERO_PX) zeros += 1;
    if (v > max) max = v;
  }
  const mean = sum / count, zeroFrac = zeros / count;
  const cv = mean > 1e-6 ? Math.sqrt(Math.max(0, sum2 / count - mean * mean)) / mean : 0;
  return { mean, zeroFrac, cv, max };
}

/** The cadence of the pictures of one tracker: of the steps it is told of, and of the pixels it reads of a burst. */
export function createPictureCadence({ nowFn, recordAnomaly, getSource }) {
  const picCadenceBuf = [];
  let cadDisplayHz = 60;
  let cadPicFrames = 0, cadPicFreshFrames = 0, cadPicStaleFrames = 0, cadPicTotalMs = 0, cadPicCurStale = 0, cadPicMaxStaleRun = 0;
  let cadPicParentFrames = 0, cadPicParentFresh = 0, cadPicParentMs = 0;
  let cadPicChildFrames = 0, cadPicChildFresh = 0, cadPicChildMs = 0;
  let cadPixelBursts = 0, cadPixelDrops = 0, cadPixelFrames = 0, cadPixelFresh = 0, cadPixelStale = 0, cadPixelTotalMs = 0, cadPixelMaxStaleRun = 0;
  let cadStepDrops = 0, cadLastBurst = null, cadLastBurstAt = -Infinity;
  let suppressUntil = -Infinity;

  function resetCadenceWindow() {
    picCadenceBuf.length = 0;
    cadPicFrames = cadPicFreshFrames = cadPicStaleFrames = cadPicTotalMs = cadPicCurStale = cadPicMaxStaleRun = 0;
    cadPicParentFrames = cadPicParentFresh = cadPicParentMs = 0;
    cadPicChildFrames = cadPicChildFresh = cadPicChildMs = 0;
    cadPixelBursts = cadPixelDrops = cadPixelFrames = cadPixelFresh = cadPixelStale = cadPixelTotalMs = cadPixelMaxStaleRun = 0;
    cadStepDrops = 0; cadLastBurst = null; cadLastBurstAt = -Infinity;
  }

  /** Nothing counts until then: another picture is on its way. */
  function suppress(until) {
    suppressUntil = Math.max(suppressUntil, until);
    picCadenceBuf.length = 0; cadPicCurStale = 0;
  }

  function onCadenceBytes(bytes, meta, capturedAt) {
    const decoded = decodeCadenceBurstBytes(bytes, meta);
    if (!decoded.length) return null;
    const summary = summarizeCadenceSamples(decoded);
    if (!summary || summary.frames === 0) return summary;
    const nowT = Number.isFinite(capturedAt) ? capturedAt : nowFn();
    cadPixelBursts += 1;
    cadLastBurst = summary;
    cadLastBurstAt = nowT;
    if (Number.isFinite(summary.displayHz) && summary.displayHz >= 20 && summary.displayHz <= 240) {
      cadDisplayHz = summary.displayHz;
    }
    const burstMs = decoded.reduce((acc, s) => acc + sampleMs(s, 1000 / cadDisplayHz), 0);
    const pxFrames = summary.pixelFrames > 0 ? summary.pixelFrames : summary.frames;
    const pxFresh = summary.pixelFrames > 0 ? summary.pixelFreshFrames : summary.freshFrames;
    const pxStale = Math.max(0, pxFrames - pxFresh);
    cadPixelFrames += pxFrames;
    cadPixelFresh += pxFresh;
    cadPixelStale += pxStale;
    cadPixelTotalMs += burstMs;
    if (summary.maxStaleRun > cadPixelMaxStaleRun) cadPixelMaxStaleRun = summary.maxStaleRun;
    const pxEffFps = summary.pixelEffectiveFps ?? summary.effectiveFps;
    const confirmedPixelDrop = summary.cadenceDrop && summary.staleFrames >= 3 && summary.freshFrames >= 1;
    if (confirmedPixelDrop) cadPixelDrops += 1;
    // When samplePictureCadence wasn't fed independently (e.g., direct GL burst), mirror into overall counters.
    const hadRecentStepClock = cadPicFrames > 0 && decoded.some((s) => Number.isFinite(s.steps) || Number.isFinite(s.childSteps));
    if (!hadRecentStepClock) {
      cadPicFrames += summary.frames;
      cadPicFreshFrames += summary.freshFrames;
      cadPicStaleFrames += summary.staleFrames;
      cadPicTotalMs += burstMs;
      if (summary.maxStaleRun > cadPicMaxStaleRun) cadPicMaxStaleRun = summary.maxStaleRun;
      if (summary.parentFrames > 0) {
        cadPicParentFrames += summary.parentFrames;
        cadPicParentFresh += summary.parentFreshFrames;
        cadPicParentMs += burstMs;
      }
      if (summary.childFrames > 0) {
        cadPicChildFrames += summary.childFrames;
        cadPicChildFresh += summary.childFreshFrames;
        cadPicChildMs += burstMs;
      }
    }
    if (confirmedPixelDrop && nowT >= suppressUntil) {
      noteSceneRepeat(nowT, decoded.find((s) => s?.source)?.source, decoded.some((s) => Boolean(s?.childActive)), summary,
        { frames: pxFrames, freshFrames: pxFresh, staleFrames: pxStale, effectiveFps: pxEffFps });
    }
    return summary;
  }

  /** The screen went on and the picture did not: the counts are the summary's own, or those of its pixels alone. */
  function noteSceneRepeat(t, from, childActive, summary, { frames, freshFrames, staleFrames, effectiveFps } = summary) {
    recordAnomaly('sampled-scene-repeat', {
      t,
      source: from || getSource() || '',
      effectiveFps: effectiveFps !== null ? +effectiveFps.toFixed(1) : null,
      displayHz: +summary.displayHz.toFixed(1),
      freshFrames,
      staleFrames,
      samples: frames,
      zeroFrac: +(staleFrames / Math.max(1, frames)).toFixed(3),
      streak: summary.maxStaleRun,
      subRate: summary.subRate,
      childActive,
      cooldownMs: 3000,
    });
  }

  function samplePictureCadence(sampleOrList) {
    const items = Array.isArray(sampleOrList) ? sampleOrList : (sampleOrList ? [sampleOrList] : []);
    if (!items.length) return getCadenceSnapshot(false);
    let lastT = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      if (sampleStopped(s)) { cadPicCurStale = 0; continue; }
      const nowT = Number.isFinite(s.t) ? s.t : nowFn();
      if (nowT < suppressUntil) { cadPicCurStale = 0; continue; }
      lastT = nowT;
      if (Number.isFinite(s.displayHz) && s.displayHz >= 20 && s.displayHz <= 240) cadDisplayHz = s.displayHz;
      const dt = sampleMs(s, 1000 / Math.max(20, cadDisplayHz));
      if (Number.isFinite(s.dtMs) && s.dtMs >= 4 && s.dtMs <= 250) {
        const instHz = 1000 / s.dtMs;
        if (instHz >= 20 && instHz <= 240) cadDisplayHz += 0.1 * (instHz - cadDisplayHz);
      }
      const norm = { ...s, t: nowT, dtMs: dt };
      picCadenceBuf.push(norm);
      if (picCadenceBuf.length > CADENCE_PIC_WIN) picCadenceBuf.shift();

      const hasSteps = Number.isFinite(norm.steps), hasChildSteps = childShows(norm) && Number.isFinite(norm.childSteps);
      if (hasSteps) {
        cadPicParentFrames += 1;
        cadPicParentMs += dt;
        if (norm.steps > 0) cadPicParentFresh += 1;
      }
      if (hasChildSteps) {
        cadPicChildFrames += 1;
        cadPicChildMs += dt;
        if (norm.childSteps > 0) cadPicChildFresh += 1;
      }

      let fresh = null;
      if (typeof norm.changed === 'boolean') fresh = norm.changed;
      else if (hasChildSteps || hasSteps) {
        fresh = (hasChildSteps ? norm.childSteps : norm.steps) > 0;
        if (Number.isFinite(norm.wholeDiff) && norm.wholeDiff < CADENCE_STALE_DIFF && !sampleMoves(norm)) fresh = false;
      } else if (Number.isFinite(norm.wholeDiff)) {
        const rollingPeek = summarizeCadenceSamples(picCadenceBuf, { displayHz: cadDisplayHz });
        if (rollingPeek.pixelFrames > 0) fresh = rollingPeek.pixelFreshFrames > 0 && norm.wholeDiff >= CADENCE_STALE_DIFF;
      }
      if (fresh === null) continue;
      cadPicFrames += 1;
      cadPicTotalMs += dt;
      if (fresh) { cadPicFreshFrames += 1; cadPicCurStale = 0; }
      else { cadPicStaleFrames += 1; cadPicCurStale += 1; if (cadPicCurStale > cadPicMaxStaleRun) cadPicMaxStaleRun = cadPicCurStale; }
    }

    const rolling = summarizeCadenceSamples(picCadenceBuf, { displayHz: cadDisplayHz });
    if (rolling.cadenceDrop && rolling.frames >= 8 && rolling.staleFrames >= 3 && rolling.freshFrames >= 1) {
      cadStepDrops += 1;
      const evT = lastT > -1e8 ? lastT : nowFn();
      if (evT >= suppressUntil) {
        const rep = picCadenceBuf[picCadenceBuf.length - 1] || {};
        noteSceneRepeat(evT, rep.source, Boolean(rep.childActive), rolling);
      }
    }
    return getCadenceSnapshot(false);
  }

  function getCadenceSnapshot(isEpisode = false) {
    const rolling = summarizeCadenceSamples(picCadenceBuf, { displayHz: cadDisplayHz });
    const frames = cadPicFrames > 0 ? cadPicFrames : cadPixelFrames;
    const freshFrames = cadPicFrames > 0 ? cadPicFreshFrames : cadPixelFresh;
    const staleFrames = cadPicFrames > 0 ? cadPicStaleFrames : cadPixelStale;
    const totalMs = cadPicFrames > 0 ? cadPicTotalMs : cadPixelTotalMs;
    const maxStaleRun = Math.max(cadPicMaxStaleRun, cadPixelMaxStaleRun);
    if (frames === 0 && cadPixelFrames === 0) return null;

    const epEffFps = freshFps(frames, freshFrames, totalMs);
    const pixelEffFps = freshFps(cadPixelFrames, cadPixelFresh, cadPixelTotalMs);
    const lastBurstDrop = Boolean(cadLastBurst?.cadenceDrop);
    const recentBurstDrop = lastBurstDrop && (isEpisode || (nowFn() - cadLastBurstAt) < 4000);
    const rollingActive = rolling.frames >= 6;
    const epRatio = frames > 0 ? freshFrames / frames : 1;
    const parentEffFps = freshFps(cadPicParentFrames, cadPicParentFresh, cadPicParentMs);
    const childEffFps = freshFps(cadPicChildFrames, cadPicChildFresh, cadPicChildMs);

    const fellBehind = (n, fresh, fps) => n >= 6 && n - fresh >= 3 && fresh >= 1 && fps !== null && fps <= cadDisplayHz * CADENCE_DROP_RATIO;
    const epStepDrop = fellBehind(frames, freshFrames, epEffFps) || fellBehind(cadPicChildFrames, cadPicChildFresh, childEffFps);
    const drop = isEpisode
      ? Boolean(epStepDrop || cadPixelDrops > 0 || cadStepDrops > 0)
      : Boolean((rollingActive ? rolling.cadenceDrop : epStepDrop) || recentBurstDrop);

    let effectiveFps = isEpisode
      ? epEffFps
      : (rollingActive && rolling.effectiveFps !== null ? rolling.effectiveFps : epEffFps);
    if ((recentBurstDrop || (isEpisode && cadPixelDrops > 0)) && cadLastBurst?.pixelEffectiveFps != null) {
      const burstFps = isEpisode && pixelEffFps !== null ? pixelEffFps : cadLastBurst.pixelEffectiveFps;
      effectiveFps = effectiveFps !== null ? Math.min(effectiveFps, burstFps) : burstFps;
    }

    const effRatio = isEpisode
      ? (cadPixelDrops > 0 && cadPixelFrames > 0 ? Math.min(epRatio, cadPixelFresh / cadPixelFrames) : epRatio)
      : (recentBurstDrop && cadLastBurst ? Math.min(rollingActive ? rolling.cadenceRatio : epRatio, cadLastBurst.cadenceRatio) : (rollingActive ? rolling.cadenceRatio : epRatio));

    const usePixelCounts = cadPixelFrames > 0 && (cadPicFrames === 0 || (cadPixelDrops > 0 && !epStepDrop));
    const outFrames = usePixelCounts ? cadPixelFrames : frames;
    const outFresh = usePixelCounts ? cadPixelFresh : freshFrames;
    const outStale = usePixelCounts ? cadPixelStale : staleFrames;
    const subRate = subRateOf(outFrames, outFresh === 0 && cadPixelDrops === 0 && cadStepDrops === 0 && !drop, drop, effRatio);

    return {
      frames: outFrames,
      freshFrames: outFresh,
      staleFrames: outStale,
      cadenceRatio: +clampVal(effRatio, 0, 1).toFixed(3),
      effectiveFps: effectiveFps !== null ? +effectiveFps.toFixed(1) : null,
      displayHz: +cadDisplayHz.toFixed(1),
      maxStaleRun,
      subRate,
      cadenceDrop: drop,
      ...(parentEffFps !== null && { parentEffectiveFps: +parentEffFps.toFixed(1) }),
      ...(childEffFps !== null && { childEffectiveFps: +childEffFps.toFixed(1) }),
      ...(cadPixelFrames > 0 && {
        pixelBursts: cadPixelBursts,
        pixelFrames: cadPixelFrames,
        pixelStaleFrames: cadPixelStale,
        ...(pixelEffFps !== null && { pixelEffectiveFps: +pixelEffFps.toFixed(1) }),
      }),
    };
  }

  return { sample: samplePictureCadence, onBurst: onCadenceBytes, snapshot: getCadenceSnapshot, suppress, resetWindow: resetCadenceWindow };
}

/** The cadence of the camera's steps under one tracker: a drag's, and those of what goes on by itself or under a wheel. */
export function createCameraCadence({ nowFn, recordAnomaly, recordPop, popIsPast, getPpt }) {
  const cadSteps = new Float32Array(CADENCE_WIN), kinSteps = new Float32Array(CADENCE_WIN);
  let cadHead = 0, cadCount = 0, cadStreak = 0, cadStillMs = 0, cadLastT = -Infinity, cadJerks = 0, cadWorstCv = 0, cadWorstZeroFrac = 0;
  let kinHead = 0, kinCount = 0, kinStreak = 0, kinStillMs = 0, kinLastT = -Infinity, kinMovedAt = -Infinity;
  let kinDx = 0, kinDy = 0, kinTurn = 0, playRun = 0, playDrawRun = 0, playHold = null;
  let kinMode = '', kinEma = 0, kinWarmFrames = 0, kinZeroRun = 0, prevKinStep = 0, kinPendingImpulse = null;
  let suppressUntil = -Infinity;

  function resetDragCadenceWindow() { cadHead = 0; cadCount = 0; cadStreak = 0; cadStillMs = 0; cadLastT = -Infinity; }
  function resetKinCadenceWindow() {
    kinDx = kinDy = kinTurn = playRun = playDrawRun = 0; playHold = null;
    kinHead = 0; kinCount = 0; kinStreak = 0; kinStillMs = 0; kinLastT = -Infinity; kinMovedAt = -Infinity;
    kinMode = ''; kinEma = 0; kinWarmFrames = 0; kinZeroRun = 0; prevKinStep = 0; kinPendingImpulse = null;
  }

  function updateKinEma(step, isJump, isImmediate) {
    if (step < CADENCE_ZERO_PX) {
      if (++kinZeroRun > 3) { kinWarmFrames = 0; kinEma = 0; kinPendingImpulse = null; }
    } else {
      kinZeroRun = 0;
      if (!isJump && !isImmediate) { kinEma = kinWarmFrames === 0 ? step : kinEma + 0.25 * (step - kinEma); kinWarmFrames += 1; }
    }
    prevKinStep = step;
  }

  // Only inspect history on the first stationary beat. Keep the baseline
  // through the short catch-up detector's reset, even if one beat had no draw.
  function beginPlayHold() {
    if (kinWarmFrames < 8 || kinEma < 0.7 || kinMovedAt < suppressUntil) return null;
    let earlier = 0, moves = 0;
    for (let i = 1; i <= kinCount && i <= playRun; i++) {
      const prior = kinSteps[(kinHead + CADENCE_WIN - i) % CADENCE_WIN];
      if (prior < 0.01) { earlier++; continue; }
      if (Math.abs(prior - kinEma) > 0.2 * kinEma) return null;
      if (++moves === 4) return { speed: kinEma, earlier, draws: 0 };
    }
    return null;
  }

  // A partial hold can evade both the zero-step and large-impulse tests.
  // Wait for a return to speed, then compare the pair against four steady
  // steps before it. An actual pause, turn, or late callback breaks the run.
  function playRecovery(step) {
    if (playDrawRun < 8 || kinWarmFrames < 8 || prevKinStep < step * 1.25) return null;
    const back = n => kinSteps[(kinHead + CADENCE_WIN - n) % CADENCE_WIN];
    const low = back(2), high = prevKinStep;
    const speed = (back(3) + back(4) + back(5) + back(6)) / 4;
    const tolerance = 0.15 * speed, deviation = Math.max(2, 0.4 * speed);
    if (speed - low < deviation || high - speed < deviation ||
        Math.abs(high + low - 2 * speed) > tolerance || Math.abs(step - speed) > tolerance) return null;
    for (let i = 3; i <= 6; i++) if (Math.abs(back(i) - speed) > tolerance) return null;
    return { low, high, speed };
  }

  function sampleDragCadence({ holding = false, moving = false, wheeling = false, wheelKind = '', playing = false, coasting = false, sliding = false, zooming = false, drew = true, stepPx = 0, dxPx = 0, dyPx = 0, turnPx = 0, dtMs = 16.67, t } = {}) {
    const nowT = Number.isFinite(t) ? t : nowFn(), step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0, dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 16.67;

    if (!holding) {
      resetDragCadenceWindow();
      const discreteMouseWheel = wheeling && wheelKind === 'mouse';
      // A frozen zoom has no zoom delta. Keep the gesture through those beats.
      const zoomHeld = kinMode === 'zoom' && wheeling && step < CADENCE_ZERO_PX;
      const nextMode = (zooming || zoomHeld) ? (discreteMouseWheel ? '' : 'zoom') : (wheeling ? 'wheel' : (playing ? 'play' : (coasting ? 'coast' : (sliding ? 'slide' : ''))));
      if (!nextMode) { resetKinCadenceWindow(); return IDLE_CADENCE; }
      if (nextMode !== kinMode || (kinLastT > -1e8 && nowT - kinLastT > CADENCE_PAUSE_MS) || dt > CADENCE_PAUSE_MS) { resetKinCadenceWindow(); kinMode = nextMode; }
      // Play can hold the camera still while Jets keeps drawing. A shorter
      // pause needs corroboration: at least three stationary beats amongst
      // steady steps, then travel resumes on time at the same speed and
      // heading. This says nothing about refreshes lost by the display.
      const steadyPlay = kinMode === 'play' && !sliding && !coasting;
      const movingPlay = steadyPlay && drew && moving && nowT >= suppressUntil &&
        step >= CADENCE_ZERO_PX && Math.abs(nowT - kinLastT - dt) <= 0.25 * dt;
      const dot = kinDx * dxPx + kinDy * dyPx;
      const aligned = movingPlay && kinTurn * turnPx >= 0 &&
        (dot > 0 ? dot >= 0.9 * Math.hypot(kinDx, kinDy) * Math.hypot(dxPx, dyPx)
          : kinTurn * turnPx > 0 && dot === 0);
      playDrawRun = aligned ? playDrawRun + 1 : 0;
      const recovery = playRecovery(step);
      if (!steadyPlay || nowT < suppressUntil || (step >= 0.01 && step < CADENCE_ZERO_PX)) {
        playRun = 0; playHold = null;
      } else {
        if (!kinZeroRun && step < CADENCE_ZERO_PX) playHold = beginPlayHold();
        if (playHold && nowT - kinMovedAt <= CADENCE_PAUSE_MS) {
          const held = step < CADENCE_ZERO_PX;
          const beats = kinZeroRun + (held ? 1 : 0);
          const resumed = !held && drew && beats + playHold.earlier >= 3 &&
            Math.abs(nowT - kinMovedAt - (beats + 1) * dt) <= 0.3 * dt &&
            Math.abs(step - playHold.speed) <= 0.2 * playHold.speed &&
            dot >= 0.9 * Math.hypot(kinDx, kinDy) * Math.hypot(dxPx, dyPx) &&
            kinTurn * turnPx >= 0;
          if ((held && drew && ++playHold.draws === 4) || resumed) {
            recordAnomaly('visual-stall', {
              t: nowT, mode: kinMode, severity: 'high', heldFrames: beats,
              durationMs: Math.round((held ? nowT : kinLastT) - kinMovedAt), meanStepPx: +playHold.speed.toFixed(2),
              ...(resumed ? { source: beats < 3 ? 'repeated' : 'resumed', streak: beats + playHold.earlier } : {}),
            });
            playHold = null;
          }
        }
        if (step >= CADENCE_ZERO_PX) playHold = null;
        playRun++;
      }
      kinLastT = nowT;
      if (step < CADENCE_ZERO_PX) {
        if (kinCount === 0 && !moving) return IDLE_CADENCE;
        kinStillMs += dt;
        if (kinStillMs > CADENCE_PAUSE_MS) { resetKinCadenceWindow(); return IDLE_CADENCE; }
      } else kinStillMs = 0;

      // A jump alone can be a deliberate acceleration. Count a missed camera
      // step only after steady travel, one to three stationary samples, then
      // a single step that covers the missing travel at the preceding speed.
      let stall = null;
      if (step >= CADENCE_ZERO_PX) {
        if (kinZeroRun >= 1 && kinZeroRun <= 3 && kinWarmFrames >= 8 && kinEma >= (steadyPlay ? 0.7 : 2.5) &&
            !discreteMouseWheel && kinMode !== 'slide' && nowT >= suppressUntil) {
          const expected = kinEma * (kinZeroRun + 1);
          let steady = step >= (steadyPlay ? 1.4 : 8) && Math.abs(step - expected) <= 0.2 * expected;
          for (let i = 1; steady && i <= 4; i++) {
            const prev = kinSteps[(kinHead + CADENCE_WIN - kinZeroRun - i) % CADENCE_WIN];
            steady = Math.abs(prev - kinEma) <= 0.2 * kinEma;
          }
          if (steady) stall = { mode: kinMode, gapMs: nowT - kinMovedAt };
        }
        kinMovedAt = nowT;
      }
      kinSteps[kinHead] = step; kinHead = (kinHead + 1) % CADENCE_WIN;
      if (kinCount < CADENCE_WIN) kinCount += 1;
      const { mean: kMean, zeroFrac: kZeroFrac, cv: kCv, max: kMax } = summarizeStepWindow(kinSteps, kinCount);
      const prevStepForLog = prevKinStep;

      if (kinMode === 'wheel' || kinMode === 'zoom') {
        let signFlips = 0, prevDir = 0;
        const startIdx = (kinHead - kinCount + CADENCE_WIN) % CADENCE_WIN;
        for (let i = 1; i < kinCount; i++) {
          const diff = kinSteps[(startIdx + i) % CADENCE_WIN] - kinSteps[(startIdx + i - 1) % CADENCE_WIN];
          const dir = diff > 1.5 ? 1 : (diff < -1.5 ? -1 : 0);
          if (dir !== 0) { if (prevDir !== 0 && dir !== prevDir) signFlips += 1; prevDir = dir; }
        }
        const zeroWheelStutter = kinCount >= 6 && kMean >= 2.0 && kZeroFrac >= 0.25 && kMax >= 10 && kCv >= 0.80;
        const sawtoothStutter = kinCount >= 6 && kMean >= 3.0 && kCv >= 0.65 && kMax >= 12 && signFlips >= 3;
        kinStreak = (zeroWheelStutter || sawtoothStutter) ? kinStreak + 1 : 0;
        const pending = kinPendingImpulse;
        kinPendingImpulse = null;
        const wheelFreeze = kinWarmFrames >= 4 && kinEma >= 2.5 && kinZeroRun >= 1 && kinZeroRun <= 3 && step >= Math.max(10, 2.2 * kinEma);
        const monotonicRamp = kZeroFrac === 0 && prevStepForLog > 1.2 * kinEma && step >= prevStepForLog && step < 2.2 * prevStepForLog;
        const rawImp = kinWarmFrames >= 4 && kinEma >= 2.0 && step >= Math.max(10, 2.4 * kinEma) && Math.abs(step - prevStepForLog) >= Math.max(8, 1.8 * kinEma);
        const immediateImp = rawImp && (kZeroFrac > 0 || (step >= 4.2 * kinEma && step >= 3.2 * prevStepForLog));
        if (!immediateImp && rawImp && !monotonicRamp && kZeroFrac === 0) kinPendingImpulse = { step, ema: kinEma, prev: prevStepForLog };
        const confirmed = !immediateImp && pending && step < pending.step * 0.75 ? pending : null;
        const wheelImp = immediateImp || confirmed !== null;
        updateKinEma(step, wheelFreeze, immediateImp);
        const wheelJerk = kinStreak >= 4 || wheelFreeze || wheelImp;
        if (wheelJerk && nowT >= suppressUntil) {
          // The drop confirms the impulse now, so keep the detection time
          // for cooldowns. Take all three measurements from the spike.
          const logStep = confirmed?.step ?? step;
          const logEma = confirmed?.ema ?? kinEma;
          const logPrev = confirmed?.prev ?? prevStepForLog;
          const anomKind = kinMode === 'zoom' ? 'zoom-cadence-jerk' : 'wheel-cadence-jerk';
          const popKind = kinMode === 'zoom' ? 'cadence-jerk-pop' : 'wheel-jerk-pop';
          recordAnomaly(anomKind, { t: nowT, mode: kinMode, cv: +kCv.toFixed(3), zeroFrac: +kZeroFrac.toFixed(3), maxStepPx: +kMax.toFixed(2), meanStepPx: +kMean.toFixed(2), stepPx: +logStep.toFixed(2), prevStepPx: +logPrev.toFixed(2), emaPx: +logEma.toFixed(2), streak: kinStreak, impulseJump: wheelImp, sawtooth: sawtoothStutter });
          if (popIsPast(nowT)) {
            recordPop({ t: nowT, kind: popKind, mode: kinMode, score: clampVal((wheelFreeze || wheelImp) ? logStep / Math.max(1, logEma) : kCv, 0.5, 3.0), thresh: wheelImp ? 2.4 : (wheelFreeze ? 2.2 : (sawtoothStutter && !zeroWheelStutter ? 0.65 : 0.80)), speedPx: wheelImp ? logStep : Math.max(logStep, kMax), cv: kCv, zeroFrac: kZeroFrac, ppt: getPpt(),
              freezeJump: wheelFreeze, impulseJump: wheelImp, sawtooth: sawtoothStutter, prevStepPx: logPrev, emaPx: logEma });
          }
        }
        return { active: true, jerk: wheelJerk, stall, cv: kCv, zeroFrac: kZeroFrac, meanStepPx: kMean, maxStepPx: kMax, streak: kinStreak };
      }

      // An autonomous move can reverse at unchanged speed, or miss a
      // small step and then take two together. Neither needs a long jump.
      // Use the projected centre, never the difference of tile addresses.
      const autonomous = kinMode === 'play' || kinMode === 'coast';
      const warm = autonomous && kinWarmFrames >= 8 && nowT >= suppressUntil;
      // At ordinary Play speed a whole step on 642 can be only 1.35 CSS px.
      // Keep the threshold above subpixel settling, and require a reversal
      // or the matching catch-up after a brief hold.
      const minTravel = 0.7;
      const headingJump = warm && !kinZeroRun && ((dot < 0 &&
        Math.hypot(kinDx, kinDy) >= minTravel && Math.hypot(dxPx, dyPx) >= minTravel &&
        Math.hypot(kinDx - dxPx, kinDy - dyPx) >= 2 * minTravel) ||
        (kinTurn * turnPx < 0 && Math.min(Math.abs(kinTurn), Math.abs(turnPx)) >= minTravel));
      if (step >= CADENCE_ZERO_PX) { kinDx = dxPx; kinDy = dyPx; kinTurn = turnPx; }
      const shortCatch = warm && kinZeroRun >= 1 && kinZeroRun <= 3 && kinEma >= minTravel &&
        step >= 2 * minTravel && Math.abs(step / (kinZeroRun + 1) - kinEma) <= 0.2 * kinEma;
      const freezeJump = shortCatch || (kinWarmFrames >= 8 && kinEma >= 2.5 && kinZeroRun >= 1 && kinZeroRun <= 3 && step >= Math.max(8, 2.2 * kinEma));
      const impulseJump = kinWarmFrames >= 8 && kinEma >= 1.5 && step >= Math.max(12, 2.8 * kinEma) && Math.abs(step - prevStepForLog) >= Math.max(10, 2.0 * kinEma);
      const motionJerk = freezeJump || impulseJump || headingJump || !!recovery;
      kinStreak = motionJerk ? kinStreak + 1 : 0;
      updateKinEma(step, motionJerk, false);
      if (motionJerk && nowT >= suppressUntil) {
        // Recovery is the confirmation frame. Preserve the offending
        // measurements and leave the skip account alone.
        const peak = recovery?.high ?? step, prior = recovery?.low ?? prevStepForLog, base = recovery?.speed ?? kinEma;
        const flags = { freezeJump, impulseJump, headingJump, ...(recovery && { sawtooth: true }) };
        recordAnomaly('motion-cadence-jerk', { t: nowT, mode: kinMode, ...flags, stepPx: +peak.toFixed(2), prevStepPx: +prior.toFixed(2), emaPx: +base.toFixed(2), cv: +kCv.toFixed(3), zeroFrac: +kZeroFrac.toFixed(3), maxStepPx: +kMax.toFixed(2) });
        if (popIsPast(nowT)) recordPop({ t: nowT, kind: 'cadence-jerk-pop', score: clampVal(peak / Math.max(1, base), 1.0, 4.0), thresh: recovery ? 1.4 : freezeJump ? 2.2 : 2.8,
          speedPx: peak, mode: kinMode, cv: kCv, zeroFrac: kZeroFrac, ppt: getPpt(),
          ...flags, prevStepPx: prior, emaPx: base });
      }
      return { active: true, jerk: motionJerk, stall, cv: kCv, zeroFrac: kZeroFrac, meanStepPx: kMean, maxStepPx: kMax, streak: kinStreak };
    }

    resetKinCadenceWindow();
    if ((cadLastT > -1e8 && nowT - cadLastT > CADENCE_PAUSE_MS) || dt > CADENCE_PAUSE_MS) resetDragCadenceWindow();
    cadLastT = nowT;
    if (step < CADENCE_ZERO_PX) {
      if (cadCount === 0 && !moving) return IDLE_CADENCE;
      cadStillMs += dt;
      if (cadStillMs > CADENCE_PAUSE_MS) { resetDragCadenceWindow(); return IDLE_CADENCE; }
    } else cadStillMs = 0;

    cadSteps[cadHead] = step; cadHead = (cadHead + 1) % CADENCE_WIN;
    if (cadCount < CADENCE_WIN) cadCount += 1;
    if (cadCount < CADENCE_MIN_WIN) return { active: true, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };

    const { mean: meanStepPx, zeroFrac, cv, max: maxStepPx } = summarizeStepWindow(cadSteps, cadCount);
    if (meanStepPx >= 1.8 && zeroFrac >= 0.22 && maxStepPx >= 1.8 * meanStepPx && maxStepPx >= 6 && cv >= 0.75) {
      cadStreak += 1;
      if (cv > cadWorstCv) cadWorstCv = cv;
      if (zeroFrac > cadWorstZeroFrac) cadWorstZeroFrac = zeroFrac;
      if (cadStreak >= CADENCE_STREAK_REQ && nowT >= suppressUntil) {
        if (recordAnomaly('drag-cadence-jerk', { t: nowT, cv: +cv.toFixed(3), zeroFrac: +zeroFrac.toFixed(3), maxStepPx: +maxStepPx.toFixed(2), meanStepPx: +meanStepPx.toFixed(2), streak: cadStreak })) cadJerks += 1;
      }
    } else cadStreak = 0;

    return { active: true, jerk: cadStreak >= CADENCE_STREAK_REQ, cv, zeroFrac, meanStepPx, maxStepPx, streak: cadStreak };
  }

  /** Nothing counts until then, and what was seen before is of another picture. */
  function suppress(until) {
    suppressUntil = Math.max(suppressUntil, until);
    resetDragCadenceWindow(); resetKinCadenceWindow();
  }
  function reset() {
    resetDragCadenceWindow(); resetKinCadenceWindow();
    cadJerks = cadWorstCv = cadWorstZeroFrac = 0;
  }
  const report = () => ({ jerks: cadJerks, worstCv: +cadWorstCv.toFixed(3), worstZeroFrac: +cadWorstZeroFrac.toFixed(3) });

  return { sample: sampleDragCadence, suppress, reset, report };
}
