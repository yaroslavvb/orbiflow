// fidelity.js — asynchronous GPU perceptual pop detector and sharpness tracker.

import { clampVal, computePerceptualGhosting, analyzePixelGrid, CADENCE_STALE_DIFF, decodeCadenceBurstBytes, summarizeCadenceSamples } from './fidelity-math.js';
import { usesScrollLayout } from './motifs.js';
import { createFidelityGL, CADENCE_BURST_LEN } from './fidelity-gl.js';
import { appendSample, sampleKey } from './visual-samples.js';
import { createScaleReversalTracker } from './scale-reversals.js';
import { GAP_SEEN_PX } from './ghost-model.js';
import { readRegionPpt } from './region-ppt.js';
import { readUhpFold } from './uhp-fold.js';

export { CADENCE_BURST_LEN };
export { discMaskFor, FIDELITY_SHADERS, CADENCE_FS, CADENCE_STALE_DIFF, CADENCE_DROP_RATIO, decodeCadenceBurstBytes, summarizeCadenceSamples, computePerceptualGhosting, analyzePixelGrid, computeCameraFidelityMotion, transportChartPoints, decodeTcInkLuma, decodeSrgbLuma, extractRimStarCandidates, extractRimTilePeaks, extractRimSurveyHits, extractBackbufferSurveyHits, measurePausedStarPatches, measureBackbufferStarPatches } from './fidelity-math.js';

const SHARP_MAX = 1.65;
const COARSE_FLOW_PX = 9.5;
const SOFT_MAX = 2.60;
const GRADE_HYST = 0.15;
const MIN_INK_STEP = 0.014;
const PPT_EMA_ALPHA = 0.2;
const REFRACTORY_MS = 250;
const RECENT_MARK_MS = 2500;
const HINT_TTL_FRAMES = 2;
// The next regular canvas sample can be 90–500 ms away, even seconds
// at rest. Only allow a fallback for a probe close to the transition.
const CANVAS_HINT_MS = 80;
const QUALITY_HINT_RE = /^(?:tier-change|child-drop|child-init|child-blend|dye-res|render-res|drs-snap|res-snap|lod-switch|render-path-switch|quality-switch|bloom-levels|octave|zoom-quality-pop)$/;
const NEAR_MISS_CAP = 16;
const ANOMALY_CAP = 24;
const ANOMALY_COOLDOWN_MS = 1500;
const CADENCE_WIN = 16;
const CADENCE_MIN_WIN = 8;
const CADENCE_STREAK_REQ = 10;
const CADENCE_PAUSE_MS = 180;
const CADENCE_ZERO_PX = 0.25;
const GHOST_RING = 1024;
// The low two bits of each shutter sample hold movement and coverage.
// Keep generator evidence in the same window, independently of the
// cooldown on anomaly messages. A missing paint report is not an empty draw.
const GEN_ON = 4, GEN_DRAWN = 8, GEN_EMPTY = 16, GEN_SHARP = 32, GEN_EXPOSED = 64, GEN_RISK = 128;
function generatorFlags(draw, blur, counted) {
  if (!draw) return 0;
  if (draw === 'empty') return GEN_ON | GEN_EMPTY;
  if (draw !== 'sharp' && draw !== 'exposed') return GEN_ON;
  const exposure = draw === 'exposed' ? GEN_EXPOSED : GEN_SHARP | (counted ? GEN_RISK : 0);
  return GEN_ON | GEN_DRAWN | (blur ? exposure : 0);
}
function newGeneratorCounts() {
  return { samples: 0, drawn: 0, empty: 0, sharp: 0, exposed: 0, ghostFrames: 0 };
}
function addGeneratorSample(counts, flags) {
  counts.samples++;
  if (flags & GEN_DRAWN) counts.drawn++;
  if (flags & GEN_EMPTY) counts.empty++;
  if (flags & GEN_SHARP) counts.sharp++;
  if (flags & GEN_EXPOSED) counts.exposed++;
  if (flags & GEN_RISK) counts.ghostFrames++;
}
function generatorEvidence(counts) {
  return counts.samples ? { generatorMarks: { ...counts } } : null;
}
function shutterWindow(movingFrames, shutterCoveredFrames) {
  return { movingFrames, shutterCoveredFrames,
    shutterCoveredPct: movingFrames ? Math.round(shutterCoveredFrames * 10000 / movingFrames) / 100 : null };
}
const GRADE_RANK = { sharp: 0, soft: 1, blurry: 2 };
/** The height of the picture, in device pixels, that the limit on how fine its finest steps are was set at. */
const FINE_AT_PX = 1600;
const IDLE_CADENCE = Object.freeze({ active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 });

const SPATIAL_NUMERIC_KEYS = [
  'lumaMean', 'lumaStd', 'blackFrac', 'whiteFrac', 'flatFrac', 'meanEdge', 'meanFine', 'imgSharpness',
  'centerSharpness', 'edgeSharpness', 'seamScore', 'bgLuma', 'satMean', 'rgMean', 'ybMean',
  'fgCov', 'inkMass', 'lumaContrast', 'coreLuma', 'coreSat', 'coreCov', 'coreContrast',
  'rimLuma', 'rimEdge', 'rimFine', 'rimSat', 'rimCov', 'rimContrast', 'rimPeakLuma',
  'outerRimLuma', 'outerRimSat', 'outerRimCov', 'outerRimContrast', 'outerRimPeakLuma',
  'borderFgFrac', 'hvAniso', 'diagAniso', 'topSharpness', 'botSharpness', 'topBlackFrac', 'botBlackFrac',
];

function makeDefaultSpatial() {
  const s = { valid: false, centerBlurRatio: 1, topBlurRatio: 1 };
  for (const k of SPATIAL_NUMERIC_KEYS) s[k] = 0;
  return s;
}

const ghostGradeOf = (score) => (score >= 0.70 ? 'severe' : score >= 0.40 ? 'moderate' : score >= 0.15 ? 'mild' : 'none');

function gradeWithHysteresis(curGrade, v, hadValid) {
  if (!hadValid) return v <= SHARP_MAX ? 'sharp' : v <= SOFT_MAX ? 'soft' : 'blurry';
  if (curGrade === 'sharp') return v > SOFT_MAX + GRADE_HYST ? 'blurry' : v > SHARP_MAX + GRADE_HYST ? 'soft' : 'sharp';
  if (curGrade === 'soft') return v <= SHARP_MAX - GRADE_HYST ? 'sharp' : v > SOFT_MAX + GRADE_HYST ? 'blurry' : 'soft';
  return v <= SHARP_MAX - GRADE_HYST ? 'sharp' : v <= SOFT_MAX - GRADE_HYST ? 'soft' : 'blurry';
}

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

/** Create a perceptual pop detector + sharpness/fidelity tracker. */
export function createFidelityTracker({
  log = 24, nowFn = () => performance.now(), onPop = null, onAnomaly = null, spatialStats = false,
} = {}) {
  const maxLog = Math.max(0, Math.floor(Number(log) || 0));
  const onPopCb = typeof onPop === 'function' ? onPop : null;
  const onAnomalyCb = typeof onAnomaly === 'function' ? onAnomaly : null;

  let generation = 0, pops = 0, popSeq = 0, nearSeq = 0, anomalySeq = 0, lastPopAt = -Infinity;
  const events = [], nearMisses = [], anomalies = [], lastAnomalyAt = new Map();
  let reportedPop = 0, reportedAnomaly = 0, reportWorstPpt = null;
  let dyeFootprintCssPx = null, peakDyeFootprintCssPx = null;
  let regionPpt = null, peakRegionPpt = {};
  let worstFold = null, lastFold = null;
  let reportedDrops = 0;
  let copyChecks = 0, unalignedChecks = 0, reportedCopies = 0, reportedUnaligned = 0;
  let visibleCopyChecks = 0, reportedVisibleCopies = 0;
  let layoutChecks = 0, figureChecks = 0, reportedLayouts = 0, reportedFigures = 0;
  let patternFits = 0, surfaceFits = 0, reportedPatternFits = 0, reportedSurfaceFits = 0;
  let aliasWindow = 0, aliasQueued = 0, aliasChecks = 0, aliasRisks = 0;
  let reportedQueued = 0, reportedChecks = 0, reportedRisks = 0;
  // One settled sample per reporting window. Repeated draws of the same
  // join cannot be added up as separate bands. Keep a warning over a
  // quiet sample, then prefer coverage of the highlighted handle.
  let cutBands = null;
  function observeCutBands(bands) {
    if (!bands?.checked) return;
    const previous = cutBands;
    for (const key of ['jaggedEnds', 'jagged', 'handleEnds', 'checked', 'maxPx']) {
      if (previous && bands[key] === previous[key]) continue;
      if (!previous || bands[key] > previous[key]) cutBands = bands;
      break;
    }
    if (bands.jagged > 0) recordAnomaly('cut-band-jagged', {
      source: 'surface', bandsChecked: bands.checked, bandsJagged: bands.jagged,
      bandErrorPx: bands.maxPx, cooldownMs: 2000,
    });
  }

  // Fence completion can outlive a view or its episode. Count samples
  // before alert cooldown so a quiet alert history cannot erase a hit.
  function observeSurfaceAlias(stage, t, dark, valid) {
    const epoch = aliasWindow;
    if (stage?.probeAlias?.(t, sample => {
      if (epoch !== aliasWindow || !valid()) return;
      aliasChecks++;
      if (!sample) return;
      aliasRisks++;
      recordAnomaly('surface-alias-risk', { ...sample, source: 'surface', cooldownMs: 2000 });
    }, dark)) aliasQueued++;
  }

  // A comparison can use the preceding picture as its baseline. Only
  // a completed spatial read in this window can supply its image metrics.
  let imageSamples = 0, imageSource = null;
  function resetImageWindow() { imageSamples = 0; imageSource = null; }

  function resetReportWindow() {
    resetImageWindow();
    aliasWindow++;
    cutBands = null;
    reportedQueued = aliasQueued;
    reportedChecks = aliasChecks;
    reportedRisks = aliasRisks;
    reportedPop = popSeq;
    reportedAnomaly = anomalySeq;
    reportedDrops = glPipe.getDroppedComparisons();
    reportedCopies = copyChecks;
    reportedUnaligned = unalignedChecks;
    reportedVisibleCopies = visibleCopyChecks;
    reportedLayouts = layoutChecks;
    reportedFigures = figureChecks;
    reportedPatternFits = patternFits;
    reportedSurfaceFits = surfaceFits;
    reportWorstPpt = null;
    peakDyeFootprintCssPx = null;
    peakRegionPpt = {};
    worstFold = null;
    resetCadenceWindow();
  }

  let grade = 'sharp', empiricalBlurGrade = null, ppt = null, pptEma = null, worstPpt = null, curWorstPpt = null, simPpt = null;
  let centerSimPpt = null;
  let canvasUpscale = 1, hadValidPpt = false, simRes = 0, dyeRes = 0, drsScale = 1, canvasW = 0, canvasH = 0;
  let displayFilter = '', bloomLevels = 0, childActive = false, childSpan = 0, childBlend = 0, filamentSharpness = null;
  let source = '', readbacks = 0, lastScore = 0, maxScore = 0, maxDL = 0, maxDHF = 0, maxDFine = 0;

  const spatial = makeDefaultSpatial();
  let prevValidLumaStd = 0, hadValidFrame = false, prevLumaMean = 0, prevMeanEdge = 0;
  let blankStreak = 0, partialBlankStreak = 0, uhpTopBlurStreak = 0, blankFrames = 0, blankProbes = 0;
  let whiteSwathStreak = 0, centerBlurStreak = 0, seamStreak = 0, anomalyCount = 0, lastZoomAt = -Infinity;
  const fineHist = [0, 0, 0];
  let fineHistCount = 0, prevApp = null, prevApp2 = null, lastAppPop = null;

  let ghostScore = 0, ghostMax = 0, ghostGrade = 'none', ghostStepPx = 0, ghostCopies = 1, mprtBlurPx = 0, scrollVelPx = 0;
  let ghostFrames = 0, totalGhostFrames = 0, movingFrames = 0, shutterCoveredFrames = 0, ghostGeneration = 0;
  let prevGhostStep = 0, lastGhostSampleAt = -Infinity, lastGhostAt = -Infinity, ghostRingPos = 0, ghostSerial = 0;
  const gSerialBuf = new Int32Array(GHOST_RING).fill(-1);
  const gScoreBuf = new Float32Array(GHOST_RING), gStepBuf = new Float32Array(GHOST_RING);
  const gCopiesBuf = new Float32Array(GHOST_RING).fill(1), gMprtBuf = new Float32Array(GHOST_RING);
  const gVelBuf = new Float32Array(GHOST_RING);
  const gShutBuf = new Uint8Array(GHOST_RING), gCumFramesBuf = new Int32Array(GHOST_RING);
  const ghostCheckpoints = new Map();
  let generatorTotals = newGeneratorCounts();

  const cadSteps = new Float32Array(CADENCE_WIN), kinSteps = new Float32Array(CADENCE_WIN);
  let cadHead = 0, cadCount = 0, cadStreak = 0, cadStillMs = 0, cadLastT = -Infinity, cadJerks = 0, cadWorstCv = 0, cadWorstZeroFrac = 0;
  let kinHead = 0, kinCount = 0, kinStreak = 0, kinStillMs = 0, kinLastT = -Infinity, kinMovedAt = -Infinity;
  let kinDx = 0, kinDy = 0, kinTurn = 0, playRun = 0, playDrawRun = 0, playHold = null;
  let kinMode = '', kinEma = 0, kinWarmFrames = 0, kinZeroRun = 0, prevKinStep = 0, kinPendingImpulse = null;
  const CADENCE_PIC_WIN = 24;
  const picCadenceBuf = [];
  let cadDisplayHz = 60;
  let cadPicFrames = 0, cadPicFreshFrames = 0, cadPicStaleFrames = 0, cadPicTotalMs = 0, cadPicCurStale = 0, cadPicMaxStaleRun = 0;
  let cadPicParentFrames = 0, cadPicParentFresh = 0, cadPicParentMs = 0;
  let cadPicChildFrames = 0, cadPicChildFresh = 0, cadPicChildMs = 0;
  let cadPixelBursts = 0, cadPixelDrops = 0, cadPixelFrames = 0, cadPixelFresh = 0, cadPixelStale = 0, cadPixelTotalMs = 0, cadPixelMaxStaleRun = 0;
  let cadStepDrops = 0, cadLastBurst = null, cadLastBurstAt = -Infinity;

  function resetCadenceWindow() {
    picCadenceBuf.length = 0;
    cadPicFrames = cadPicFreshFrames = cadPicStaleFrames = cadPicTotalMs = cadPicCurStale = cadPicMaxStaleRun = 0;
    cadPicParentFrames = cadPicParentFresh = cadPicParentMs = 0;
    cadPicChildFrames = cadPicChildFresh = cadPicChildMs = 0;
    cadPixelBursts = cadPixelDrops = cadPixelFrames = cadPixelFresh = cadPixelStale = cadPixelTotalMs = cadPixelMaxStaleRun = 0;
    cadStepDrops = 0; cadLastBurst = null; cadLastBurstAt = -Infinity;
  }
  let canvasGeneration = 0;
  let ghostSuppressUntil = -Infinity;
  let suppressUntil = -Infinity, suppressEpoch = 0, keepBlankWatchActive = false, pendingHint = '', pendingHintFrames = 0;
  let pendingHintAt = -Infinity;
  const drsSnaps = createScaleReversalTracker(2500);

  function pushNearMiss(item) {
    nearMisses.push({ seq: ++nearSeq, ...item });
    if (nearMisses.length > NEAR_MISS_CAP) nearMisses.shift();
  }

  function recordPop(ev) {
    const entry = { seq: ++popSeq, ...ev };
    pops += 1;
    lastPopAt = Math.max(lastPopAt, entry.t);
    appendSample(events, entry, maxLog, reportedPop);
    if (onPopCb) try { onPopCb(entry); } catch { /* ignore */ }
    return entry;
  }

  function emitOrNearMiss(t, kind, score, thresh, fields, { refT = lastPopAt, refWindow = REFRACTORY_MS, popExtra = null, suppressedReason = null } = {}) {
    const supByTime = t < suppressUntil;
    // A GPU result can arrive after a later, independent CPU event.
    const supByRef = !supByTime && Math.abs(t - refT) < refWindow;
    if (!supByTime && !supByRef && !suppressedReason) {
      return recordPop({ t, kind, score, thresh, ...fields, ...popExtra });
    }
    pushNearMiss({
      t, kind, score, thresh, ...fields,
      suppressed: true,
      reason: suppressedReason || (supByTime ? 'suppress-window' : 'refractory'),
    });
    return null;
  }

  function recordAnomaly(kind, detail = {}) {
    const k = String(kind || '').trim();
    if (!k) return null;
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    const cooldown = Number.isFinite(detail.cooldownMs) ? detail.cooldownMs : ANOMALY_COOLDOWN_MS;
    const key = sampleKey(detail, k);
    const prevAt = lastAnomalyAt.get(key);
    if (prevAt !== undefined && Math.abs(t - prevAt) < cooldown) return null;
    lastAnomalyAt.set(key, t);
    const entry = {
      seq: ++anomalySeq, t, kind: k,
      severity: detail.severity || (k === 'blank-screen' || k === 'content-vanished' || k === 'gl-error' ? 'high' : 'medium'),
      ...detail,
    };
    delete entry.cooldownMs;
    anomalyCount += 1;
    appendSample(anomalies, entry, ANOMALY_CAP, reportedAnomaly);
    if (onAnomalyCb) try { onAnomalyCb(entry); } catch { /* ignore */ }
    return entry;
  }

  // A confirmed local fault belongs in both histories. Suppress both halves
  // of one blink together, and keep each history's independent sequence.
  function noteVisualFault(kind, detail) {
    if (!detail) return null;
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    // A deliberate change of picture can replace its figures. Its canvas
    // must still fit the viewport, even during the first second of a visit.
    if ((kind === 'local-figure-pop' || kind === 'feature-label-jump') && t < suppressUntil) return null;
    const fields = { ...detail, t, kind };
    if (!recordAnomaly(kind, { ...fields, cooldownMs: REFRACTORY_MS })) return null;
    return recordPop(fields);
  }

  const pausedStarHist = new Map();
  const pausedStarReversals = [];
  function observePausedStarSamples(starObs, opts = {}) {
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (!opts.paused || opts.zooming || nowT < suppressUntil || !Array.isArray(starObs) || !starObs.length) {
      if (opts.zooming || !opts.paused || nowT < suppressUntil) {
        pausedStarHist.clear();
        pausedStarReversals.length = 0;
      }
      return null;
    }
    const srcName = String(opts.source || source || '');
    if (srcName && !srcName.startsWith('fluid')) return null;
    let flashUp = 0, flashDown = 0, flashMaxAbs = 0, flashMaxRel = 0;
    const seenIds = new Set();
    for (const s of starObs) {
      if (!s || !s.valid || !Number.isFinite(s.peakLuma)) continue;
      const id = s.id, l = s.peakLuma;
      seenIds.add(id);
      const rec = pausedStarHist.get(id);
      if (!rec || nowT - rec.lastT > 1000 || l < 0.08) {
        if (l >= 0.14) pausedStarHist.set(id, { lastT: nowT, lastL: l, anchorL: l, extL: l, dir: 0, settled: false });
        else pausedStarHist.delete(id);
        continue;
      }
      if (!rec.settled) {
        // First tracked sample after discovery centers the 4x4 patch; start baseline cleanly from it.
        rec.settled = true;
        rec.lastT = nowT;
        rec.lastL = rec.anchorL = rec.extL = l;
        continue;
      }
      const d = l - rec.lastL;
      const stepBase = Math.max(0.20, rec.lastL, l);
      const stepRel = Math.abs(d) / stepBase;
      if (opts.moving && Math.abs(d) >= 0.08 && stepRel >= 0.12) {
        if (d > 0) flashUp++;
        else flashDown++;
        if (Math.abs(d) > flashMaxAbs) flashMaxAbs = Math.abs(d);
        if (stepRel > flashMaxRel) flashMaxRel = stepRel;
      }
      if (rec.dir === 0) {
        if (Math.abs(d) >= 0.024 && stepRel >= 0.035) {
          rec.dir = d > 0 ? 1 : -1;
          rec.anchorL = rec.lastL;
          rec.extL = l;
        } else {
          rec.anchorL = l;
          rec.extL = l;
        }
      } else if (d * rec.dir >= 0) {
        rec.extL = rec.dir > 0 ? Math.max(rec.extL, l) : Math.min(rec.extL, l);
      } else {
        const leg1Abs = Math.abs(rec.extL - rec.anchorL);
        const leg2Abs = Math.abs(l - rec.extL);
        const swingBase = Math.max(0.20, rec.anchorL, rec.extL, l);
        const leg1Rel = leg1Abs / swingBase;
        const leg2Rel = leg2Abs / swingBase;
        if (leg2Abs >= 0.032 && leg2Rel >= 0.055) {
          if (leg1Abs >= 0.032 && leg1Rel >= 0.055) {
            pausedStarReversals.push({
              t: nowT, id, score: Math.min(leg1Rel, leg2Rel), peakRel: Math.max(leg1Rel, leg2Rel),
              abs: Math.min(leg1Abs, leg2Abs), dir: d >= 0 ? 1 : -1,
            });
          }
          rec.dir = d >= 0 ? 1 : -1;
          rec.anchorL = rec.extL;
          rec.extL = l;
        }
      }
      rec.lastL = l;
      rec.lastT = nowT;
    }
    for (const k of pausedStarHist.keys()) {
      if (!seenIds.has(k) && nowT - pausedStarHist.get(k).lastT > 1000) pausedStarHist.delete(k);
    }
    while (pausedStarReversals.length && nowT - pausedStarReversals[0].t > 1200) pausedStarReversals.shift();
    const speedVal = Number.isFinite(opts.speedPx) ? opts.speedPx : 0;
    const pptVal = opts.ppt !== undefined ? opts.ppt : ppt;
    if (pausedStarReversals.length >= 2) {
      const starsSet = new Set();
      let bestRev = pausedStarReversals[0];
      for (const r of pausedStarReversals) {
        starsSet.add(r.id);
        if (r.peakRel > bestRev.peakRel) bestRev = r;
      }
      const thresh = 0.055, bestScore = bestRev.peakRel;
      if (bestScore >= thresh && starsSet.size >= 2) {
        if (bestScore > maxScore) maxScore = bestScore;
        const revCount = pausedStarReversals.length, starCount = starsSet.size;
        const emitted = emitOrNearMiss(nowT, 'flicker-pop', bestScore, thresh, {
          dRimL: bestRev.abs * bestRev.dir, speedPx: speedVal, ppt: pptVal,
        }, {
          refT: lastPopAt,
          refWindow: 120,
          popExtra: {
            channel: 'rim-intensity-pop', subchannel: 'rim-star-luma',
            direction: bestRev.dir >= 0 ? 'restore' : 'drop',
            flicker: true, paused: true, stars: starCount, reversals: revCount,
          },
        });
        if (emitted) {
          pausedStarReversals.length = 0;
          recordAnomaly('rim-star-flicker', {
            t: nowT, stars: starCount, reversals: revCount,
            maxRel: +bestScore.toFixed(3), maxAbs: +bestRev.abs.toFixed(3),
            source: srcName || source,
          });
          return emitted;
        }
      }
    }
    const flashCount = Math.max(flashUp, flashDown);
    if (flashCount >= 3) {
      const dir = flashUp >= flashDown ? 1 : -1;
      if (flashMaxRel > maxScore) maxScore = flashMaxRel;
      const emitted = emitOrNearMiss(nowT, 'rim-intensity-pop', flashMaxRel, 0.12, {
        dRimL: flashMaxAbs * dir, speedPx: speedVal, ppt: pptVal,
      }, {
        refT: lastPopAt,
        refWindow: 120,
        popExtra: {
          channel: 'rim-intensity-pop', subchannel: 'rim-star-luma',
          direction: dir >= 0 ? 'restore' : 'drop',
          flicker: false, paused: true, stars: flashCount, reversals: 0,
        },
      });
      if (emitted) return emitted;
    }
    return null;
  }

  // Compare the ink of like strokes on successive paints, including the
  // first settled picture after a pan. The thresholds are engineering
  // safeguards against tiny variations, not human detection thresholds.
  let previousLine = null;
  function observeGeneratorLine(t, line, path, model, print, chart) {
    const prev = previousLine;
    previousLine = line ? { t, line, path, model, print, chart } : null;
    // The first swipe can follow a long pause with the same sharp frame
    // still on screen. Do not bridge a gap between two moving frames.
    if (!previousLine || !prev || prev.model !== model || prev.print !== print || prev.chart !== chart
        || prev.line.kind !== line.kind || prev.line.dark !== line.dark || !(t > prev.t)
        || (t - prev.t > 100 && !(prev.path === 'sharp' && path === 'exposed'))) return;
    const dInk = line.ink - prev.line.ink, score = Math.abs(dInk);
    const thresh = Math.max(0.10, 0.25 * Math.max(line.ink, prev.line.ink));
    if (!(score >= thresh)) return;
    return noteVisualFault('generator-brightness-pop', {
      t, score, thresh, dInk, px: Math.min(line.px, prev.line.px),
      pane: 'pattern', source: 'generators', channel: 'color', direction: dInk < 0 ? 'drop' : 'restore',
      renderPathFrom: prev.path, renderPathTo: path,
    });
  }

  function onRedBytes(bytes, meta, nowT) {
    readbacks += 1;
    let sumL2 = 0, sumHF2 = 0, sumFine2 = 0, sumW = 0;
    for (let i = 0; i < 16; i++) {
      const off = i * 4, w = bytes[off + 3] / 255;
      if (w <= 0) continue;
      const bl = bytes[off] / 255, bhf = bytes[off + 1] / 255, bfine = bytes[off + 2] / 255;
      sumL2 += w * bl * bl; sumHF2 += w * bhf * bhf; sumFine2 += w * bfine * bfine; sumW += w;
    }
    const dL = sumW > 0 ? Math.sqrt(sumL2 / sumW) : 0;
    const dHF = sumW > 0 ? Math.sqrt(sumHF2 / sumW) : 0;
    const dFine = sumW > 0 ? Math.sqrt(sumFine2 / sumW) : 0;
    const speed = Math.max(0, meta.speedPx || 0);
    const compSpeed = meta.zooming ? (Math.max(0, meta.flowPx ?? 0) + 0.12 * Math.max(0, speed - (meta.flowPx ?? 0))) : speed;
    const isQualityHint = QUALITY_HINT_RE.test(meta.causeHint || '');
    const shutterMix = meta.shuttering ? (isQualityHint ? 1 : (0.65 + 0.35 * clampVal((speed - 5) / 10, 0, 1))) : 0;
    const denom = isQualityHint
      ? ((meta.sliding ? 1.4 : 1.0) + 0.012 * Math.min(compSpeed, 25) + 0.12 * shutterMix)
      : ((meta.sliding ? 1.85 : 1.0) + 0.028 * compSpeed + 0.24 * shutterMix);
    const score = Math.max(dL * 2.2, dHF * (1.1 - 0.45 * shutterMix), dFine * ((isQualityHint ? 1.25 : 1.05) - (isQualityHint ? 0.40 : 0.50) * shutterMix)) / denom;
    const thresh = isQualityHint ? (meta.moving ? 0.14 : 0.12) : (meta.moving ? 0.18 : 0.14);

    lastScore = score;
    if (score > maxScore) maxScore = score;
    if (dL > maxDL) maxDL = dL;
    if (dHF > maxDHF) maxDHF = dHF;
    if (dFine > maxDFine) maxDFine = dFine;

    const fields = { dL, dHF, dFine, speedPx: speed, ppt: meta.ppt };
    const kind = meta.causeHint || 'visual-jump';
    if (meta.isUhPlane) {
      // A single bright jet entering a strip can change one block. Two adjacent blocks must change
      // in the same direction. These contrasts already compare matching places under the camera motion.
      let edge = 0, channel = 0;
      for (let c = 0; c < 4; c++) for (let i = 64 + c; i < 76; i += 4) {
        const s = Math.min(bytes[i], bytes[i + 4]) / 255;
        if (s > edge) { edge = s; channel = c; }
      }
      if (edge >= 0.52 && edge / 0.52 > score / thresh) {
        lastScore = edge; maxScore = Math.max(maxScore, edge);
        emitOrNearMiss(nowT, channel < 2 ? 'uhp-top-pop' : 'uhp-bottom-pop', edge, 0.52, fields,
          { popExtra: { direction: channel % 2 ? 'blur' : 'sharpen' } });
        return;
      }
    }
    if (score > thresh) emitOrNearMiss(nowT, kind, score, thresh, fields);
    else if (score >= thresh * 0.55 || isQualityHint) {
      const refractory = Math.abs(nowT - lastPopAt) < REFRACTORY_MS;
      pushNearMiss({ t: nowT, kind, score, thresh, ...fields, suppressed: nowT < suppressUntil || refractory,
        reason: nowT < suppressUntil ? 'suppress-window' : (refractory ? 'refractory' : 'below-threshold') });
    }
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
    const burstMs = decoded.reduce((acc, s) => acc + clampVal(Number.isFinite(s.dtMs) && s.dtMs > 0 ? s.dtMs : 1000 / cadDisplayHz, 4, 250), 0);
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
      const repSource = decoded.find((s) => s?.source)?.source || source || '';
      const anyChild = decoded.some((s) => Boolean(s?.childActive));
      recordAnomaly('sampled-scene-repeat', {
        t: nowT,
        source: repSource,
        effectiveFps: pxEffFps !== null ? +pxEffFps.toFixed(1) : null,
        displayHz: +summary.displayHz.toFixed(1),
        freshFrames: pxFresh,
        staleFrames: pxStale,
        samples: pxFrames,
        zeroFrac: +(pxStale / Math.max(1, pxFrames)).toFixed(3),
        streak: summary.maxStaleRun,
        subRate: summary.subRate,
        childActive: anyChild,
        cooldownMs: 3000,
      });
    }
    return summary;
  }

  const glPipe = createFidelityGL({
    useSpatialStats: Boolean(spatialStats),
    isQualityHint: (hint) => QUALITY_HINT_RE.test(hint || ''),
    getEpoch: () => suppressEpoch,
    getPpt: () => ppt,
    onRedBytes,
    onStatsBytes: (bytes, nowT, meta) => ingestSpatialStatsBytes(bytes, nowT, meta),
    onCadenceBytes,
  });

  // Globe Play on *532, 532 and *225 retained only 59–61% of the
  // control's edge detail at 2.81 CSS px of exposure, even below 1 px
  // per texel (tools/globe-detail.mjs). Keep the grid grade independent:
  // motion can soften the picture without changing its sampling density.
  let exposurePx = 0, motionSoft = false;
  // An additional bound on displayed detail, in CSS pixels at any backing
  // scale. At 1.22× the iPad showed 2.11 per texel against 1.62 nominal
  // canvas pixels. A full-width laptop globe at rest showed 1.32 CSS px.
  let dyeGrade = 'sharp';
  const effectiveGrade = () => {
    const measured = GRADE_RANK[dyeGrade] > GRADE_RANK[grade] ? dyeGrade : grade;
    if (GRADE_RANK[empiricalBlurGrade] > GRADE_RANK[measured]) return empiricalBlurGrade;
    return motionSoft && measured === 'sharp' ? 'soft' : measured;
  };

  function evaluateVisualAnomalies(st, nowT, opts = {}, meta = null) {
    const srcOut = opts.source || source;
    const isBlank = st.lumaStd < 0.015 && (st.blackFrac >= 0.92 || st.flatFrac >= 0.97);
    if (!opts.skipBlank) blankProbes += 1;
    if (!opts.skipBlank && isBlank) {
      blankStreak += 1; blankFrames += 1;
      if (blankStreak >= 2 && prevValidLumaStd >= 0.05) {
        recordAnomaly('content-vanished', { t: nowT, lumaMean: +st.lumaMean.toFixed(3), lumaStd: +st.lumaStd.toFixed(4), prevLumaStd: +prevValidLumaStd.toFixed(4), blackFrac: +st.blackFrac.toFixed(3), source: srcOut });
      } else if ((hadValidFrame ? blankStreak >= 2 : blankStreak >= 6) && (nowT >= suppressUntil || keepBlankWatchActive)) {
        recordAnomaly('blank-screen', { t: nowT, lumaMean: +st.lumaMean.toFixed(3), lumaStd: +st.lumaStd.toFixed(4), blackFrac: +st.blackFrac.toFixed(3), flatFrac: +st.flatFrac.toFixed(3), source: srcOut });
      }
    } else {
      blankStreak = 0;
      if (st.lumaStd >= 0.03) { prevValidLumaStd = st.lumaStd; hadValidFrame = true; }
    }

    const hasDiscMaskNow = Boolean(meta?.isHyperbolicDisc || (Array.isArray(meta?.discMask) && meta.discMask[0] > 0 && meta.discMask[1] > 0));
    if (!hasDiscMaskNow && st.lumaStd >= 0.04 && ((Number.isFinite(st.botBlackFrac) && st.botBlackFrac >= 0.90) || (Number.isFinite(st.topBlackFrac) && st.topBlackFrac >= 0.90))) {
      if (++partialBlankStreak >= 3 && nowT >= suppressUntil) {
        recordAnomaly('partial-blank', { t: nowT, topBlackFrac: Number.isFinite(st.topBlackFrac) ? +st.topBlackFrac.toFixed(3) : 0, botBlackFrac: Number.isFinite(st.botBlackFrac) ? +st.botBlackFrac.toFixed(3) : 0, lumaStd: +st.lumaStd.toFixed(4), source: srcOut });
      }
    } else partialBlankStreak = 0;

    const srcName = String(srcOut || ''), isFluidSrc = srcName.startsWith('fluid');
    if (isFluidSrc && nowT >= suppressUntil + 1500 && st.whiteFrac >= 0.35 && st.flatFrac >= 0.70) {
      if (++whiteSwathStreak >= 4) recordAnomaly('white-swath', { t: nowT, whiteFrac: +st.whiteFrac.toFixed(3), flatFrac: +st.flatFrac.toFixed(3), ppt: ppt !== null ? +ppt.toFixed(2) : null, source: srcName });
    } else whiteSwathStreak = 0;

    const isSphereSrcNow = srcName === 'fluid-s';
    const physPpt = Number.isFinite(meta?.worstPpt) ? meta.worstPpt : (Number.isFinite(meta?.ppt) ? meta.ppt : (curWorstPpt !== null ? curWorstPpt : ppt));
    const childCoveredSharp = childActive && (physPpt === null || physPpt <= 1.25);
    // (how fine the picture's finest steps are beside its coarse ones is read one device pixel apart, so the same picture
    // drawn larger reads softer by as much. The limit was set where the laptop's picture was 1596 px high. Over the whole
    // of its window, 2164 px since his notes of Fri 11 Dec 2026, 16:38 and 18:24, every globe of the Jets fell under it
    // and was called blurry, at 1.3 px to a texel of its ink)
    const larger = Math.max(1, Math.min(canvasW, canvasH) / FINE_AT_PX);
    const catmullDyeSharp = displayFilter === 'catmull'
      && physPpt !== null && physPpt <= SHARP_MAX
      && (simPpt === null || simPpt <= COARSE_FLOW_PX)
      && !(Number.isFinite(st.imgSharpness) && st.imgSharpness > 0 && st.imgSharpness * larger < 0.11);
    const simRefined = childCoveredSharp || catmullDyeSharp;
    const simMismatch = simPpt !== null && simPpt > (isSphereSrcNow ? 3.0 : 3.2) && !simRefined && grade !== 'blurry';
    const physMismatch = physPpt !== null && physPpt > SOFT_MAX + GRADE_HYST && grade !== 'blurry';
    const isLightSparseGround = (st.lumaMean >= 0.78 && st.whiteFrac >= 0.65)
      || (st.lumaMean >= 0.74 && st.whiteFrac >= 0.45 && st.flatFrac >= 0.75)
      || (st.lumaMean >= 0.74 && st.flatFrac >= 0.78 && st.blackFrac < 0.15 && !((simMismatch || physMismatch) && st.whiteFrac < 0.35 && st.meanEdge >= 0.035));

    const shutterActive = Boolean(meta?.shuttering);
    if (!shutterActive && (opts?.isUhPlane || meta?.isUhPlane) && Number.isFinite(st.botSharpness) && Number.isFinite(st.topBlurRatio) && st.botSharpness >= 0.05 && st.topBlurRatio < 0.42 && st.lumaStd >= 0.04) {
      if (++uhpTopBlurStreak >= 3) recordAnomaly('uhp-top-blur', { t: nowT, topSharpness: +st.topSharpness.toFixed(4), botSharpness: +st.botSharpness.toFixed(4), topBlurRatio: +st.topBlurRatio.toFixed(3), source: srcOut });
    } else if (!shutterActive) uhpTopBlurStreak = 0;

    const centerRatioLimit = (physPpt !== null && physPpt <= SHARP_MAX && !simMismatch && !physMismatch) ? 0.45 : 0.52;
    // A hyperbolic disc naturally packs more edges toward its rim. Only
    // grade its center when both a coarse advection lattice there and
    // repeated low absolute detail support that comparison. A running
    // fluid sets "moving" even while the observer is at rest.
    const softDisc = meta?.isHyperbolicDisc && srcName === 'fluid-h' && childActive && childBlend >= 0.9
      && centerSimPpt > COARSE_FLOW_PX && !meta.zooming && !meta.sliding && !meta.blurActive
      && !(meta.flowPx > 0.25) && !motionSoft
      && st.centerSharpness > 0 && st.centerSharpness * larger < 0.05
      && st.edgeSharpness >= 0.05 && st.centerBlurRatio < 2 / 3 && st.imgSharpness * larger < 0.34;
    const centerPixelated = softDisc || (st.edgeSharpness >= 0.05 && st.centerBlurRatio > 0 && st.centerBlurRatio < centerRatioLimit);
    const nativeFluidSharp = isFluidSrc && physPpt !== null && physPpt <= SHARP_MAX && !physMismatch && !simMismatch;
    const globalSharpnessThreshold = nativeFluidSharp ? 0.34 : ((simMismatch || physMismatch) ? 0.55 : 0.45);
    const lowLap = Number.isFinite(st.lapSharpness) && st.lapSharpness < 0.28 && !(nativeFluidSharp && st.centerBlurRatio >= 0.75);
    const minMeanEdge = (physMismatch || (isSphereSrcNow && simMismatch)) ? 0.022 : 0.05;
    const globalBlurry = st.meanEdge >= minMeanEdge && (st.imgSharpness < globalSharpnessThreshold || lowLap);
    const effUnrefinedPpt = Math.max(
      physPpt !== null ? physPpt : 0,
      (!simRefined && simPpt !== null) ? simPpt : 0,
    );
    const crispAnalytical = (srcName === 'waves' || srcName === 'surface') && physPpt !== null && physPpt <= 1.05 && !physMismatch;
    const crispSmallPpt = crispAnalytical || (physPpt !== null && physPpt <= SHARP_MAX && st.centerBlurRatio >= 0.85 && !simMismatch && !physMismatch);
    const degradedCenterRatio = centerPixelated || (st.centerBlurRatio > 0 && st.centerBlurRatio < 0.85 && (simMismatch || physMismatch || effUnrefinedPpt > 2.2));
    const unrefinedPixelation = effUnrefinedPpt > 2.2 && globalBlurry;
    const canEmitCenterPixelated = !crispSmallPpt && (degradedCenterRatio || unrefinedPixelation);

    if (!shutterActive && (!meta?.isHyperbolicDisc || softDisc) && !isLightSparseGround && st.lumaStd >= 0.04 && (grade === 'sharp' || simMismatch || physMismatch) && !crispSmallPpt && (centerPixelated || globalBlurry)) {
      centerBlurStreak += 1;
      const fastBlur = (isSphereSrcNow && simMismatch && st.imgSharpness < 0.35) || (physMismatch && st.imgSharpness < 0.30);
      const childBlurMismatch = childActive && (centerPixelated || physMismatch || simMismatch);
      const fluidEmpiricalBlur = isFluidSrc && !meta?.isHyperbolicDisc && ((!simRefined && (physPpt === null || physPpt > SHARP_MAX) && ((centerPixelated && st.centerBlurRatio < 0.40) || st.imgSharpness < 0.34)) || (centerPixelated && st.centerBlurRatio < 0.35 && st.edgeSharpness >= 0.08));
      if (centerBlurStreak >= (fastBlur ? 2 : 3)) {
        if (simMismatch || physMismatch || childBlurMismatch) {
          empiricalBlurGrade = ((centerPixelated && st.centerBlurRatio < 0.35) || (Number.isFinite(st.lapSharpness) && st.lapSharpness < 0.18) || st.imgSharpness < 0.32) ? 'blurry' : 'soft';
        } else if (fluidEmpiricalBlur) {
          empiricalBlurGrade = (st.imgSharpness < 0.26 || st.centerBlurRatio < 0.32) ? 'blurry' : 'soft';
        } else if (uhpTopBlurStreak < 3) empiricalBlurGrade = null;
        if (canEmitCenterPixelated) {
          recordAnomaly('center-pixelated', {
            t: nowT, centerBlurRatio: +st.centerBlurRatio.toFixed(3), centerSharpness: +st.centerSharpness.toFixed(4),
            edgeSharpness: +st.edgeSharpness.toFixed(4), imgSharpness: +st.imgSharpness.toFixed(3), reportedGrade: grade,
            ppt: ppt !== null ? +ppt.toFixed(2) : null, worstPpt: physPpt !== null ? +physPpt.toFixed(2) : null, simPpt: simPpt !== null ? +simPpt.toFixed(2) : null, source: srcOut,
          });
        }
      } else if (!(simMismatch || physMismatch || childBlurMismatch || fluidEmpiricalBlur) && uhpTopBlurStreak < 3) empiricalBlurGrade = null;
    } else if (!shutterActive) {
      centerBlurStreak = 0;
      if ((meta?.isHyperbolicDisc || crispSmallPpt || (!centerPixelated && !globalBlurry)) && st.lumaStd >= 0.04 && uhpTopBlurStreak < 3) empiricalBlurGrade = null;
    }

    if (uhpTopBlurStreak >= 3 && (GRADE_RANK[empiricalBlurGrade] || 0) < GRADE_RANK.soft) empiricalBlurGrade = 'soft';
    if (!isLightSparseGround && st.seamScore >= 0.15) { if (++seamStreak >= 2) recordAnomaly('center-seam', { t: nowT, seamScore: +st.seamScore.toFixed(3), source: srcOut }); }
    else seamStreak = 0;

    const circularOrRosette = Boolean(meta?.isCircularOrRosette || hasDiscMaskNow);
    const discFitsInside = !(Array.isArray(meta?.discMask) && (meta.discMask[0] + Math.abs((meta.discMask[3] ?? 0.5) - 0.5) >= 0.49 || meta.discMask[1] >= 0.49));
    if (circularOrRosette && discFitsInside && nowT >= suppressUntil && Number.isFinite(st.borderFgFrac) && st.borderFgFrac > 0.08 && st.flatFrac > 0.65) {
      recordAnomaly('border-stray-ink', { t: nowT, borderFgFrac: +st.borderFgFrac.toFixed(3), flatFrac: +st.flatFrac.toFixed(3), source: srcOut });
    }
  }

  /** The Clocks' picture passing into the pane's shutter or out of it (see evaluateAppearancePop). */
  const clocksShutterTurn = (srcName, from, to) => usesScrollLayout(srcName) && from !== to && (from === '2d-blur' || to === '2d-blur');

  function evaluateAppearancePop(st, nowT, meta = null, opts = {}) {
    const curRenderPath = String(meta?.renderPath || '');
    const speedVal = Number.isFinite(meta?.stepPx) ? meta.stepPx : (Number.isFinite(meta?.speedPx) ? meta.speedPx : 0);
    const curApp = {
      t: nowT, renderPath: curRenderPath, speedPx: speedVal, lumaMean: st.lumaMean, lumaStd: st.lumaStd, lumaContrast: st.lumaContrast,
      bgLuma: st.bgLuma, meanEdge: st.meanEdge, meanFine: st.meanFine, fgCov: st.fgCov, inkMass: st.inkMass,
      satMean: st.satMean, rgMean: st.rgMean, ybMean: st.ybMean, blockRgb: st.blockRgb, blockChroma: st.blockChroma,
      rimLuma: st.rimLuma, rimSat: st.rimSat, rimCov: st.rimCov, rimContrast: st.rimContrast, rimPeakLuma: st.rimPeakLuma,
      outerRimLuma: st.outerRimLuma, outerRimSat: st.outerRimSat, outerRimCov: st.outerRimCov, outerRimContrast: st.outerRimContrast, outerRimPeakLuma: st.outerRimPeakLuma,
      hvAniso: st.hvAniso, diagAniso: st.diagAniso, botBlackFrac: st.botBlackFrac, topBlackFrac: st.topBlackFrac,
    };
    if (nowT < suppressUntil || !prevApp) { prevApp = curApp; prevApp2 = null; return; }

    const dtMs = nowT - prevApp.t, srcName = String(opts?.source || source || ''), isFluid = srcName.startsWith('fluid');
    // (a print that moves by itself while the picture stands, and is not looked at then: the Clocks' scrolls fill and
    // empty, so a look taken seconds ago shows other scrolls full. Like a fluid's, such a look is no measure of a pop.)
    const selfMoving = isFluid || srcName === 'clocks' || srcName === 'draw';
    if (!(dtMs > 0) || (selfMoving && dtMs > 250)) { prevApp2 = null; prevApp = curApp; return; }

    const prevRenderPath = String(prevApp.renderPath || '');
    const renderPathChanged = Boolean(curRenderPath && prevRenderPath && curRenderPath !== prevRenderPath);
    const pptVal = meta?.ppt ?? ppt;
    const hasBg = Number.isFinite(st.bgLuma) && Number.isFinite(prevApp.bgLuma);
    const groundVisible = (!Number.isFinite(st.fgCov) || st.fgCov < 0.75) && (!Number.isFinite(prevApp.fgCov) || prevApp.fgCov < 0.75);
    const samePolarity = hasBg && ((st.lumaMean < 0.5) === (prevApp.lumaMean < 0.5));
    const dBgL = hasBg ? st.bgLuma - prevApp.bgLuma : 0;
    const bgGroundPop = groundVisible && samePolarity && Math.abs(dBgL) >= 0.012;
    const emitBgGroundPop = () => {
      const score = Math.abs(dBgL), thresh = 0.012;
      if (score > maxScore) maxScore = score;
      if (score > maxDL) maxDL = score;
      emitOrNearMiss(nowT, 'luma-pop', score, thresh,
        { dL: dBgL, dBgL, dHF: st.meanEdge - prevApp.meanEdge, dFine: st.meanFine - prevApp.meanFine, speedPx: speedVal, ppt: pptVal },
        {
          refT: lastAppPop ? Math.max(lastAppPop.t, lastPopAt) : lastPopAt,
          refWindow: 40,
          popExtra: { channel: 'ground-luma', direction: dBgL >= 0 ? 'restore' : 'drop', flicker: false, renderPathFrom: prevRenderPath, renderPathTo: curRenderPath },
        });
    };
    // (the Clocks are small figures apart from one another: when the pane's shutter comes on or goes off, they cover
    // more of the picture or less, and are softer or sharper, as a blur must make them. That is the page's own
    // shutter at a start, a stop or a turn of the hand, and no pop — EXCEPT the stage ground itself must hold the
    // same black or white across the turn: n-1212-194952, "*532's black areas get blacker while moving".)
    if (clocksShutterTurn(srcName, prevRenderPath, curRenderPath)) {
      if (bgGroundPop) emitBgGroundPop();
      prevApp2 = null; prevApp = curApp; return;
    }
    // Readbacks carry the cause captured with the frame. A pending
    // transition at delivery time can belong to a newer frame.
    const hintStr = String(meta?.causeHint || ''), isQualityHint = QUALITY_HINT_RE.test(hintStr);
    const lodOrZoomSnap = Boolean(meta?.lodChanged || meta?.zoomSettled || hintStr === 'lod-switch' || hintStr === 'quality-switch');
    const pathOrSnap = renderPathChanged || lodOrZoomSnap || Boolean(meta?.restSnap || meta?.motionOnset || meta?.blurChanged || meta?.drsChanged || isQualityHint);
    const hasFluidHint = Boolean(hintStr && hintStr !== 'visual-jump') || pathOrSnap;
    const hasDiscMask = Boolean(meta?.isHyperbolicDisc || (Array.isArray(meta?.discMask) && meta.discMask[0] > 0 && meta.discMask[1] > 0));

    const dL = st.lumaMean - prevApp.lumaMean, dHF = st.meanEdge - prevApp.meanEdge, dFine = st.meanFine - prevApp.meanFine;
    const hasFg = Number.isFinite(st.fgCov) && Number.isFinite(prevApp.fgCov), dFg = hasFg ? st.fgCov - prevApp.fgCov : 0;
    const hasInk = Number.isFinite(st.inkMass) && Number.isFinite(prevApp.inkMass), dInk = hasInk ? st.inkMass - prevApp.inkMass : 0;
    const hasSat = Number.isFinite(st.satMean) && Number.isFinite(prevApp.satMean), dSat = hasSat ? st.satMean - prevApp.satMean : 0;
    const hasOpp = Number.isFinite(st.rgMean) && Number.isFinite(prevApp.rgMean) && Number.isFinite(st.ybMean) && Number.isFinite(prevApp.ybMean);
    const dRg = hasOpp ? st.rgMean - prevApp.rgMean : 0, dYb = hasOpp ? st.ybMean - prevApp.ybMean : 0, dOpp = hasOpp ? Math.hypot(dRg, dYb) : 0;
    let blkColorDelta = 0, blkChromaDelta = 0;
    if (st.blockRgb && prevApp.blockRgb && st.blockChroma && prevApp.blockChroma) {
      for (let b = 0; b < 16; b++) {
        const o3 = b * 3, o2 = b * 2;
        blkColorDelta = Math.max(blkColorDelta, Math.hypot(st.blockRgb[o3] - prevApp.blockRgb[o3], st.blockRgb[o3 + 1] - prevApp.blockRgb[o3 + 1], st.blockRgb[o3 + 2] - prevApp.blockRgb[o3 + 2]));
        blkChromaDelta = Math.max(blkChromaDelta, Math.hypot(st.blockChroma[o2] - prevApp.blockChroma[o2], st.blockChroma[o2 + 1] - prevApp.blockChroma[o2 + 1]));
      }
    }
    const hasRim = st.rimLuma !== undefined && prevApp.rimLuma !== undefined && Number.isFinite(st.rimContrast) && Number.isFinite(prevApp.rimContrast);
    const dRimL = hasRim ? st.rimLuma - prevApp.rimLuma : 0;
    const dRimSat = hasRim && Number.isFinite(st.rimSat) && Number.isFinite(prevApp.rimSat) ? st.rimSat - prevApp.rimSat : 0;
    const dRimC = hasRim ? st.rimContrast - prevApp.rimContrast : 0;
    const dRimFg = hasRim && Number.isFinite(st.rimCov) && Number.isFinite(prevApp.rimCov) ? st.rimCov - prevApp.rimCov : 0;
    const hasOuterRim = Number.isFinite(st.outerRimContrast) && Number.isFinite(prevApp.outerRimContrast);
    const dOuterRimC = hasOuterRim ? st.outerRimContrast - prevApp.outerRimContrast : 0;
    const dOuterRimL = hasOuterRim && Number.isFinite(st.outerRimLuma) && Number.isFinite(prevApp.outerRimLuma) ? st.outerRimLuma - prevApp.outerRimLuma : 0;
    const dOuterRimSat = hasOuterRim && Number.isFinite(st.outerRimSat) && Number.isFinite(prevApp.outerRimSat) ? st.outerRimSat - prevApp.outerRimSat : 0;
    const hasRimPeak = Number.isFinite(st.rimPeakLuma) && Number.isFinite(prevApp.rimPeakLuma) && Math.max(st.rimPeakLuma, prevApp.rimPeakLuma) >= 0.20;
    const dRimPeak = hasRimPeak ? st.rimPeakLuma - prevApp.rimPeakLuma : 0;
    const hasOuterRimPeak = Number.isFinite(st.outerRimPeakLuma) && Number.isFinite(prevApp.outerRimPeakLuma) && Math.max(st.outerRimPeakLuma, prevApp.outerRimPeakLuma) >= 0.20;
    const dOuterRimPeak = hasOuterRimPeak ? st.outerRimPeakLuma - prevApp.outerRimPeakLuma : 0;

    let best = null, bestNear = null, uncertainThickness = null;
    // (a picture that moves by itself: the fluid, the Clocks, whose scrolls fill and empty and so change the
    // picture's colour all the while, and Ripples/waves, whose glowing rings expand and fade continuously. A step that
    // goes on as the step before it went is that motion and no pop. With the Clocks on the globe under Play, the
    // colour at the rim went by a tenth to a sixth from one look to the next, as scrolls came round the limb and
    // drained, and the meter counted twelve pops in six seconds of a picture that did nothing at once; the Scrolls
    // and the Commas, which do not change, gave none. When a fluid print is paused, its picture no longer drifts.)
    const pausedFluid = isFluid && Boolean(meta?.paused);
    const drifts = (isFluid && !hasFluidHint && !pausedFluid) || srcName === 'clocks' || srcName === 'waves' || srcName === 'draw';
    const consider = (kind, score, thresh, sign, d1, dPrev) => {
      const ratio = thresh > 0 ? score / thresh : 0;
      if (drifts && kind !== 'blank-pop' && kind !== 'partial-blank-pop') {
        if (!prevApp2 || !Number.isFinite(dPrev) || Math.abs(d1 - dPrev) < 0.75 * Math.abs(d1)) return;
      }
      const cand = { kind, score, thresh, ratio, sign };
      // Between sparse looks at expanding Ripples, many pixels can cross the
      // foreground cutoff together. The estimated ground can also step as a
      // ring crosses its percentile. Neither alone shows that a line jumped.
      // Keep the observation, and still judge every other channel. Adjacent
      // pictures, camera motion and known quality changes keep the direct test.
      if (kind === 'thickness-pop' && ratio >= 1 && srcName === 'waves' && dtMs >= 50 && hasInk
        && !pathOrSnap && !meta?.zooming && !meta?.sliding && speedVal === 0 && samePolarity) {
        const reason = Math.abs(dInk) <= Math.abs(dBgL) ? 'waves-background-shift'
          : Math.abs(dInk) < MIN_INK_STEP ? 'waves-coverage-only' : null;
        if (reason) { uncertainThickness = { kind, score, thresh, reason }; return; }
      }
      if (!bestNear || ratio > bestNear.ratio) bestNear = cand;
      if (ratio >= 1.0 && (!best || ratio > best.ratio)) best = cand;
    };

    const abruptBlankPop = prevApp.lumaStd >= 0.05 && st.lumaStd < 0.015 && (!isFluid || !meta?.zooming)
      && (st.blackFrac >= 0.88 || (st.flatFrac >= 0.96 && (st.lumaMean < 0.04 || st.lumaMean > 0.96)) || (st.lumaMean < 0.02 && prevApp.lumaMean >= 0.08));
    const partialBlankPop = !hasDiscMask && Number.isFinite(prevApp.botBlackFrac) && Number.isFinite(st.botBlackFrac) && prevApp.botBlackFrac < 0.45 && st.botBlackFrac >= 0.88;

    if (abruptBlankPop) best = bestNear = { kind: 'blank-pop', score: 1.0, thresh: 0.5, ratio: 2.0, sign: -1 };
    else if (partialBlankPop) best = bestNear = { kind: 'partial-blank-pop', score: st.botBlackFrac, thresh: 0.88, ratio: st.botBlackFrac / 0.88, sign: -1 };
    else if (prevApp.lumaStd < 0.015 && st.lumaStd < 0.015 && prevApp.lumaMean < 0.05 && st.lumaMean < 0.05) { prevApp2 = prevApp; prevApp = curApp; return; }
    else {
      const allowScalePop = !meta?.zooming || renderPathChanged || lodOrZoomSnap || Boolean(meta?.drsChanged || isQualityHint);
      const prevDelta = (k) => (prevApp2 && Number.isFinite(prevApp2[k]) ? prevApp[k] - prevApp2[k] : NaN);

      // (the Clocks under their shutter are thin outlines that a blur makes thinner or thicker with its length, which
      // is the picture's speed: from one blurred look to the next that is the shutter, and no change of thickness)
      const clocksBall = prevRenderPath === 'clocks-ball-gl' && curRenderPath === 'clocks-ball-gl';
      const blurToBlur = usesScrollLayout(srcName) && ((prevRenderPath === '2d-blur' && curRenderPath === '2d-blur') || clocksBall);
      if (blurToBlur && bgGroundPop) { emitBgGroundPop(); prevApp2 = prevApp; prevApp = curApp; return; }
      // Spaced-out probes (>= 50 ms, >= 120 CSS px travel) during continuous blurred Clocks/Scrolls motion look at a
      // different part of the orbifold rather than a single-frame pop (e.g. rotating ×'s two giant scrolls, n-1213-090452,
      // or fast Play x16 in 3333 UHP). Ground shifts (bgGroundPop above), blank frames, path/LOD snaps, and adjacent frames
      // still fire normally.
      const blurSpeed = Number.isFinite(prevApp.speedPx) ? 0.5 * (speedVal + prevApp.speedPx) : speedVal;
      if (blurToBlur && !pathOrSnap && dtMs >= 50 && blurSpeed * (dtMs / 16.67) >= 120) {
        prevApp2 = prevApp; prevApp = curApp; return;
      }
      // On Riemann's sphere/ball (clocks-ball-gl), a late frame during continuous motion turns the ball further
      // between probes and shifts pixel turnover without any pop (n-1213-091017). Forced quality steps
      // (pathOrSnap), blank frames, and ground shifts still fire cleanly.
      if (clocksBall && !pathOrSnap && (meta?.moving || meta?.sliding || speedVal > 0) && (dtMs >= 40 || meta?.lateFrame)) {
        prevApp2 = prevApp; prevApp = curApp; return;
      }
      if (!isFluid && !blurToBlur && allowScalePop && (hasFg || hasInk)) {
        const denseFullBleed = srcName === 'pebbles' || ((prevApp.fgCov ?? 0) >= 0.85 && (st.fgCov ?? 0) >= 0.85);
        if (!denseFullBleed || (Math.abs(dFg) >= 0.12 && Math.abs(dSat) >= 0.04)) {
          const minRelFg = pathOrSnap ? 0.14 : 0.16, minRelInk = pathOrSnap ? 0.18 : 0.24;
          const rFg = hasFg ? Math.min(Math.abs(dFg) / (pathOrSnap ? 0.055 : 0.065), (Math.abs(dFg) / Math.max(0.15, prevApp.fgCov)) / minRelFg) : 0;
          const rInk = (hasInk && Math.abs(dBgL) <= 0.04 && (Math.min(prevApp.fgCov ?? 1, st.fgCov ?? 1) < 0.25 || Math.abs(dL) >= 0.008))
            ? Math.min(Math.abs(dInk) / (pathOrSnap ? 0.008 : MIN_INK_STEP), (Math.abs(dInk) / Math.max(0.015, prevApp.inkMass)) / minRelInk) : 0;
          if (rInk > rFg) consider('thickness-pop', rInk * minRelInk, minRelInk, dInk >= 0 ? 1 : -1, dInk, prevDelta('inkMass'));
          else if (hasFg) consider('thickness-pop', rFg * minRelFg, minRelFg, dFg >= 0 ? 1 : -1, dFg, prevDelta('fgCov'));
        }
      }

      if (!isFluid && allowScalePop && (hasSat || hasOpp)) {
        const steadyMoving = Boolean(meta?.moving && !pathOrSnap);
        const flat = Math.abs(dL) < 0.015 && Math.abs(dHF) < 0.015 && Math.abs(dFine) < 0.015;
        const minRelSat = steadyMoving ? (flat ? 0.45 : 0.28) : (pathOrSnap ? 0.15 : 0.18);
        const rSat = hasSat ? Math.min(Math.abs(dSat) / (steadyMoving ? (flat ? 0.08 : 0.04) : (pathOrSnap ? 0.020 : 0.024)), (Math.abs(dSat) / Math.max(0.06, prevApp.satMean)) / minRelSat) : 0;
        const minOpp = steadyMoving ? (flat ? 0.14 : 0.075) : (pathOrSnap ? 0.022 : 0.032), rOpp = hasOpp ? dOpp / minOpp : 0;
        const allowBlkChroma = !meta?.moving || (Number.isFinite(meta?.stepPx) && meta.stepPx < 0.05 && !meta?.sliding) || (!Number.isFinite(meta?.stepPx) && pathOrSnap);
        const minBlk = pathOrSnap ? 0.06 : 0.095, rBlk = (allowBlkChroma && blkChromaDelta > 0 && blkColorDelta >= minBlk) ? blkChromaDelta / minBlk : 0;
        const signC = (dSat !== 0 ? dSat : (dRg + dYb)) >= 0 ? 1 : -1;
        if (rBlk >= rSat && rBlk >= rOpp && rBlk > 0) consider('chroma-pop', blkChromaDelta, minBlk, signC, blkChromaDelta, NaN);
        else if (rOpp > rSat) consider('chroma-pop', dOpp, minOpp, signC, dOpp, NaN);
        else if (hasSat) consider('chroma-pop', rSat * minRelSat, minRelSat, dSat >= 0 ? 1 : -1, dSat, prevDelta('satMean'));
      }

      const rimVisible = !(Array.isArray(meta?.discMask) && (meta.discMask[0] + Math.abs((meta.discMask[3] ?? 0.5) - 0.5) >= 0.49 || meta.discMask[1] >= 0.49));
      if (hasDiscMask && rimVisible && hasRim && !meta?.zooming && (st.rimContrast >= 0.03 || prevApp.rimContrast >= 0.03 || (hasOuterRim && (st.outerRimContrast >= 0.03 || prevApp.outerRimContrast >= 0.03)) || hasOuterRimPeak)) {
        const flMov = drifts && meta?.moving;
        const minRSat = pathOrSnap ? 0.15 : (flMov ? 0.45 : 0.20), minRC = pathOrSnap ? 0.15 : (flMov ? 0.45 : 0.18), minROut = pathOrSnap ? 0.14 : (flMov ? 0.45 : 0.18);
        const rRimSat = Math.min(Math.abs(dRimSat) / (flMov ? 0.050 : 0.022), (Math.abs(dRimSat) / Math.max(0.05, prevApp.rimSat)) / minRSat);
        const rRimC = Math.min(Math.abs(dRimC) / (flMov ? 0.055 : 0.018), (Math.abs(dRimC) / Math.max(0.05, prevApp.rimContrast)) / minRC, Math.max(Math.abs(dRimL) / (flMov ? 0.050 : 0.015), Math.abs(dRimFg) / 0.06));
        const rOuterC = hasOuterRim ? Math.min(Math.abs(dOuterRimC) / (pathOrSnap ? 0.015 : (flMov ? 0.055 : 0.018)), (Math.abs(dOuterRimC) / Math.max(0.04, prevApp.outerRimContrast)) / minROut, Math.max(Math.abs(dOuterRimL) / (flMov ? 0.050 : 0.012), Math.abs(dOuterRimSat) / (flMov ? 0.050 : 0.018))) : 0;
        const minPeak = pausedFluid ? 0.08 : 0.22, absPeakMin = pausedFluid ? 0.045 : 0.08;
        const rRimPeak = (!drifts && hasRimPeak) ? Math.min(Math.abs(dRimPeak) / absPeakMin, (Math.abs(dRimPeak) / Math.max(0.20, prevApp.rimPeakLuma)) / minPeak) : 0;
        const rOuterPeak = (!drifts && hasOuterRimPeak) ? Math.min(Math.abs(dOuterRimPeak) / absPeakMin, (Math.abs(dOuterRimPeak) / Math.max(0.20, prevApp.outerRimPeakLuma)) / minPeak) : 0;
        if (rOuterPeak >= rRimPeak && rOuterPeak > rOuterC && rOuterPeak > rRimSat && rOuterPeak > rRimC) {
          consider('rim-intensity-pop', rOuterPeak * minPeak, minPeak, dOuterRimPeak >= 0 ? 1 : -1, dOuterRimPeak, prevDelta('outerRimPeakLuma'));
        } else if (rRimPeak > rOuterC && rRimPeak > rRimSat && rRimPeak > rRimC) {
          consider('rim-intensity-pop', rRimPeak * minPeak, minPeak, dRimPeak >= 0 ? 1 : -1, dRimPeak, prevDelta('rimPeakLuma'));
        } else if (rOuterC > rRimSat && rOuterC > rRimC) consider('rim-intensity-pop', rOuterC * minROut, minROut, dOuterRimC >= 0 ? 1 : -1, dOuterRimC, prevDelta('outerRimContrast'));
        else if (rRimSat >= rRimC) consider('rim-intensity-pop', rRimSat * minRSat, minRSat, dRimSat >= 0 ? 1 : -1, dRimSat, prevDelta('rimSat'));
        else consider('rim-intensity-pop', rRimC * minRC, minRC, dRimC >= 0 ? 1 : -1, dRimC, prevDelta('rimContrast'));
      }

      const lumaSign = (Number.isFinite(st.lumaContrast) && Number.isFinite(prevApp.lumaContrast) && Math.abs(st.lumaContrast - prevApp.lumaContrast) >= 0.015)
        ? (st.lumaContrast >= prevApp.lumaContrast ? 1 : -1) : (dL >= 0 ? 1 : -1);
      if ((!isFluid || pausedFluid) && allowScalePop) {
        const hasAux = Math.abs(dFg) >= 0.05 || Math.abs(dSat) >= 0.02 || pathOrSnap, lThresh = hasAux ? 0.026 : 0.045;
        const rLuma = Math.max(Math.abs(dL) / 0.045, hasAux ? Math.abs(dL) / 0.026 : Math.min(Math.abs(dL) / 0.026, Math.max(Math.abs(dFg) / 0.05, Math.abs(dSat) / 0.02)));
        consider('luma-pop', rLuma * lThresh, lThresh, lumaSign, dL, prevDelta('lumaMean'));
      } else if (!meta?.zooming && Math.abs(dL) >= 0.12) {
        consider('luma-pop', Math.abs(dL), 0.12, lumaSign, dL, prevDelta('lumaMean'));
      }

      if (!isFluid && allowScalePop) {
        const relFine = Math.abs(dFine) / Math.max(0.035, prevApp.meanFine);
        const fineAbsMin = lodOrZoomSnap ? 0.018 : 0.028;
        const fineRelMin = lodOrZoomSnap ? 0.16 : 0.22;
        const rSharp = Math.min(Math.abs(dFine) / fineAbsMin, relFine / fineRelMin, (pathOrSnap || meta?.zooming) ? Infinity : Math.max(Math.abs(dL) / 0.02, Math.abs(dSat) / 0.018));
        consider('sharpness-pop', rSharp * fineRelMin, fineRelMin, dFine >= 0 ? 1 : -1, dFine, prevDelta('meanFine'));
      }

      if (!isFluid && Number.isFinite(st.diagAniso) && Number.isFinite(prevApp.diagAniso) && Number.isFinite(st.hvAniso) && Number.isFinite(prevApp.hvAniso)) {
        const dDiag = st.diagAniso - prevApp.diagAniso, dHv = st.hvAniso - prevApp.hvAniso, useDiag = Math.abs(dDiag) >= Math.abs(dHv);
        const rStruct = Math.min(Math.max(Math.abs(dDiag), Math.abs(dHv)) / 0.24, Math.max(st.meanEdge, prevApp.meanEdge) / 0.04);
        consider('structure-pop', rStruct * 0.24, 0.24, (useDiag ? dDiag : dHv) >= 0 ? 1 : -1, useDiag ? dDiag : dHv, prevDelta(useDiag ? 'diagAniso' : 'hvAniso'));
      }
    }

    const appFields = { dL, dHF, dFine, dFg, dInk, dSat, dOpp, blkColorDelta, dRimL, dRimSat, dRimC, dOuterRimC, speedPx: speedVal, ppt: pptVal };

    if (uncertainThickness) {
      pushNearMiss({ t: nowT, ...uncertainThickness, ...appFields, suppressed: true });
    }

    if (best) {
      const sign = best.sign || 0, isOpposite = sign !== 0 && lastAppPop !== null && sign === -lastAppPop.sign;
      if (best.score > maxScore) maxScore = best.score;
      if (Math.abs(dL) > maxDL) maxDL = Math.abs(dL);
      if (Math.abs(dHF) > maxDHF) maxDHF = Math.abs(dHF);
      if (Math.abs(dFine) > maxDFine) maxDFine = Math.abs(dFine);
      const dtLastPop = lastAppPop ? nowT - lastAppPop.t : Infinity;
      const prevRevs = lastAppPop?.recentReversals ? lastAppPop.recentReversals.filter((rt) => nowT - rt <= 800) : [];
      if (isOpposite && dtLastPop <= 800) prevRevs.push(nowT);
      const flicker = Boolean((isOpposite && dtLastPop <= 320 && !meta?.restSnap) || prevRevs.length >= 2);
      const midMotion = Boolean(meta?.moving || meta?.sliding || meta?.zooming || speedVal > 0);
      const explicitSwitchKind = (hintStr === 'drs-snap' || hintStr === 'lod-switch' || hintStr === 'quality-switch') ? hintStr : (meta?.lodChanged ? 'lod-switch' : (meta?.zoomSettled ? 'quality-switch' : ''));
      const popKind = (flicker && midMotion && !meta?.restSnap) ? 'flicker-pop' : (explicitSwitchKind || best.kind);
      const emitted = emitOrNearMiss(nowT, popKind, best.score, best.thresh, appFields, {
        refT: lastAppPop ? Math.max(lastAppPop.t, lastPopAt) : lastPopAt,
        refWindow: isOpposite ? 40 : REFRACTORY_MS,
        popExtra: { channel: best.kind, direction: sign >= 0 ? 'restore' : 'drop', flicker, renderPathFrom: prevRenderPath, renderPathTo: curRenderPath },
      });
      if (emitted) lastAppPop = { t: nowT, channel: best.kind, sign, recentReversals: prevRevs };
    } else if (bestNear && bestNear.ratio >= 0.65) {
      if (bestNear.score > maxScore) maxScore = bestNear.score;
      pushNearMiss({ t: nowT, kind: bestNear.kind, score: bestNear.score, thresh: bestNear.thresh, dL, dHF, dFine, dFg, dSat, dRimL, dRimSat, dRimC, speedPx: speedVal, ppt: pptVal, suppressed: false, reason: 'below-threshold' });
    }
    prevApp2 = prevApp; prevApp = curApp;
  }

  function applySpatialSnapshot(st, nowT, meta = null, opts = {}) {
    prevLumaMean = spatial.lumaMean; prevMeanEdge = spatial.meanEdge;
    spatial.valid = true;
    for (const k of SPATIAL_NUMERIC_KEYS) {
      if (k === 'seamScore') { if (Number.isFinite(st.seamScore)) spatial.seamScore = st.seamScore; }
      else if (k.startsWith('outerRim')) {
        const baseK = 'rim' + k.slice(8);
        spatial[k] = Number.isFinite(st[k]) ? st[k] : spatial[baseK];
      } else {
        spatial[k] = Number.isFinite(st[k]) ? st[k] : 0;
      }
    }
    spatial.centerBlurRatio = st.centerBlurRatio;
    spatial.topBlurRatio = Number.isFinite(st.topBlurRatio) ? st.topBlurRatio : 1;
    imageSamples++;
    imageSource = opts.isPixelProbe ? 'canvas' : 'gpu';

    fineHist[0] = fineHist[1]; fineHist[1] = fineHist[2]; fineHist[2] = st.meanFine; fineHistCount += 1;
    if (fineHistCount >= 3 && !opts.skipZoomPop) {
      const e2 = fineHist[0], e1 = fineHist[1], e0 = fineHist[2], d1 = e0 - e1, d2 = d1 - (e1 - e2);
      const relStep = Math.abs(d1) / Math.max(0.035, e1);
      // (the Clocks' picture is drawn one way only, and the one switch it knows is its shutter coming on or going
      // off: for a few looks after it the page still says so, and a step of fine detail in them is the blur finding
      // its length as the hand finds its speed. 3333 at a phone's size, dragged slowly to and fro: the look after each
      // turn of the hand was a quarter softer than the look at it, and was counted at every pass.)
      const fineSrc = String(opts?.source || source || '');
      const shutterSaid = usesScrollLayout(fineSrc) && meta?.causeHint === 'render-path-switch';
      const isZoomCtx = Boolean(meta?.zooming || (QUALITY_HINT_RE.test(meta?.causeHint || '') && !shutterSaid) || (nowT - lastZoomAt <= 450))
        && !clocksShutterTurn(fineSrc, String(prevApp?.renderPath || ''), String(meta?.renderPath || ''));
      const zFields = { dL: Math.abs(spatial.lumaMean - prevLumaMean), dHF: Math.abs(spatial.meanEdge - prevMeanEdge), dFine: Math.abs(d1), d2Fine: d2, speedPx: Math.max(0, meta?.flowPx ?? meta?.speedPx ?? 0), ppt: meta?.ppt ?? ppt };
      if (isZoomCtx && Math.abs(d1) >= 0.016 && relStep >= 0.22 && Math.abs(d2) >= 0.014) {
        const zScore = Math.min(1.5, relStep * 0.85);
        const kind = QUALITY_HINT_RE.test(meta?.causeHint || '') ? meta.causeHint : (d1 > 0 ? 'zoom-sharpen-pop' : 'zoom-blur-pop');
        if (zScore > maxScore) maxScore = zScore;
        if (Math.abs(d1) > maxDFine) maxDFine = Math.abs(d1);
        emitOrNearMiss(nowT, kind, zScore, 0.22, zFields, { popExtra: { direction: d1 > 0 ? 'sharpen' : 'blur' } });
      } else if (isZoomCtx && relStep >= 0.14) {
        const zScore = Math.min(1.5, relStep * 0.85);
        if (zScore > maxScore) maxScore = zScore;
        pushNearMiss({ t: nowT, kind: d1 > 0 ? 'zoom-sharpen-pop' : 'zoom-blur-pop', score: zScore, thresh: 0.22, ...zFields, suppressed: false, reason: 'below-threshold' });
      }
    }
    evaluateAppearancePop(st, nowT, meta, opts);
    evaluateVisualAnomalies(st, nowT, opts, meta);
  }

  function ingestSpatialStatsBytes(buf, nowT, meta = null) {
    const dm = Array.isArray(meta?.discMask) && Number.isFinite(meta.discMask[0]) && Number.isFinite(meta.discMask[1]) && meta.discMask[0] > 0 && meta.discMask[1] > 0 ? meta.discMask : null;
    const calc = (useMask) => {
      let sumW = 0, sumL = 0, sumL2 = 0, sumE = 0, sumF = 0, sumFlat = 0, blackW = 0, whiteW = 0, innerFine = 0, innerW = 0, outerFine = 0, outerW = 0;
      for (let i = 0; i < 16; i++) {
        const bx = i & 3, by = i >> 2;
        let w = 1;
        if (useMask && dm) {
          const q = Math.hypot(((bx + 0.5) / 4 - (dm[3] ?? 0.5)) / dm[0], ((by + 0.5) / 4 - 0.5) / dm[1]);
          if (q >= 1.04) continue;
          if (q > 0.72) { const t = (1.04 - q) / 0.32; w = t * t * (3 - 2 * t); }
        }
        const o = i * 4, l = buf[o] / 255, e = buf[o + 1] / 255, f = buf[o + 2] / 255, fl = buf[o + 3] / 255;
        sumW += w; sumL += l * w; sumL2 += l * l * w; sumE += e * w; sumF += f * w; sumFlat += fl * w;
        if (l < 0.03 && e < 0.015) blackW += w;
        if (l > 0.88 && f < 0.03) whiteW += w;
        if ((bx === 1 || bx === 2) && (by === 1 || by === 2)) { innerFine += f * w; innerW += w; }
        else { outerFine += f * w; outerW += w; }
      }
      return { sumW, sumL, sumL2, sumE, sumF, sumFlat, blackW, whiteW, innerFine, innerW, outerFine, outerW };
    };
    let s = calc(true);
    if (s.sumW < 0.5) s = calc(false);
    const denom = Math.max(1e-6, s.sumW), meanL = s.sumL / denom, meanE = s.sumE / denom, meanF = s.sumF / denom;
    const cSharp = s.innerW > 0 ? s.innerFine / s.innerW : meanF, eSharp = s.outerW > 0 ? s.outerFine / s.outerW : meanF;
    let rimLumaSum = 0, rimEdgeSum = 0, rimFineSum = 0, rimCnt = 0, coreLumaSum = 0, coreCnt = 0, topFineSum = 0, topCnt = 0, botFineSum = 0, botCnt = 0;
    const blkLumas = [];
    for (let i = 0; i < 16; i++) {
      const bx = i & 3, by = i >> 2, o = i * 4, l = buf[o] / 255, e = buf[o + 1] / 255, f = buf[o + 2] / 255;
      const q = dm ? Math.hypot(((bx + 0.5) / 4 - (dm[3] ?? 0.5)) / dm[0], ((by + 0.5) / 4 - 0.5) / dm[1]) : 0;
      const inRim = dm ? (q >= 0.68 && q <= 1.04) : (bx === 0 || bx === 3 || by === 0 || by === 3);
      const inCore = dm ? (q < 0.68) : !inRim;
      if (inRim) { rimLumaSum += l; rimEdgeSum += e; rimFineSum += f; rimCnt += 1; }
      else if (inCore) { coreLumaSum += l; coreCnt += 1; }
      // WebGL readback starts at the bottom, unlike the CPU canvas probe.
      if (by === 3) { topFineSum += f; topCnt += 1; }
      else if (by === 0) { botFineSum += f; botCnt += 1; }
      if (!dm || q < 1.04) blkLumas.push(l);
    }
    if (blkLumas.length === 0) for (let i = 0; i < 16; i++) blkLumas.push(buf[i * 4] / 255);
    blkLumas.sort((a, b) => a - b);
    const bgLumaVal = blkLumas[Math.min(blkLumas.length - 1, Math.max(0, Math.floor((blkLumas.length - 1) * (meanL < 0.5 ? 0.15 : 0.85))))];
    const rimLumaVal = rimCnt > 0 ? rimLumaSum / rimCnt : meanL, topSharpVal = topCnt > 0 ? topFineSum / topCnt : meanF, botSharpVal = botCnt > 0 ? botFineSum / botCnt : meanF;
    applySpatialSnapshot({
      lumaMean: meanL, lumaStd: Math.sqrt(Math.max(0, s.sumL2 / denom - meanL * meanL) + 0.25 * meanE * meanE),
      blackFrac: s.blackW / denom, whiteFrac: s.whiteW / denom, flatFrac: s.sumFlat / denom,
      meanEdge: meanE, meanFine: meanF, imgSharpness: meanF / Math.max(0.015, meanE),
      centerSharpness: cSharp, edgeSharpness: eSharp, centerBlurRatio: cSharp / Math.max(0.015, eSharp), seamScore: 0,
      bgLuma: bgLumaVal, rimLuma: rimLumaVal, rimEdge: rimCnt > 0 ? rimEdgeSum / rimCnt : meanE, rimFine: rimCnt > 0 ? rimFineSum / rimCnt : meanF,
      rimContrast: Math.abs(rimLumaVal - bgLumaVal), coreLuma: coreCnt > 0 ? coreLumaSum / coreCnt : meanL,
      topSharpness: topSharpVal, botSharpness: botSharpVal, topBlurRatio: topSharpVal / Math.max(0.015, botSharpVal),
    }, nowT, meta);
  }

  function sampleMetrics({
    ppt: rawPpt = null, worstPpt: rawWorstPpt = null, simPpt: rawSimPpt = null, centerSimPpt: rawCenterSimPpt = null, canvasUpscale: rawUpscale = 1,
    source: src = '', simRes: sRes = 0, dyeRes: dRes = 0, drsScale: dScale = 1, canvasW: cW = 0, canvasH: cH = 0,
    displayFilter: dFilter = '', bloomLevels: bLevels = 0, childActive: cActive = false, childSpan: cSpan = 0,
    childBlend: cBlend = 0, filamentSharpness: filSharp = null,
    dyeFootprintCssPx: footprint = null, regionPpt: regions = null, uhpFold = null,
  } = {}, exposedStep = 0) {
    exposurePx = Number.isFinite(exposedStep) ? Math.max(0, exposedStep) : 0;
    motionSoft = exposurePx >= (motionSoft ? 2 : 2.5);
    const nextSrc = String(src || '');
    if (nextSrc !== source) { prevApp = null; prevApp2 = null; lastAppPop = null; }
    source = nextSrc;
    regionPpt = readRegionPpt(regions, peakRegionPpt);
    // Metrics can be read again at flush. Never count that as another
    // draw, or carry its evidence into a fresh reporting window.
    if (source === 'fluid-h' && uhpFold && uhpFold !== lastFold) {
      lastFold = uhpFold;
      const m = readUhpFold(uhpFold);
      if (m) {
        const views = (worstFold?.views ?? 0) + 1;
        const misses = m.left + m.right, worst = worstFold && worstFold.left + worstFold.right;
        if (!worstFold || misses > worst || (misses === worst && m.unknown >= worstFold.unknown)) worstFold = m;
        worstFold.views = views;
      }
    }
    dyeFootprintCssPx = source === 'fluid-s' && Number.isFinite(footprint) && footprint > 0 ? footprint : null;
    if (dyeFootprintCssPx !== null) {
      peakDyeFootprintCssPx = Math.max(peakDyeFootprintCssPx ?? 0, footprint);
      // Use the audit's two bands for this projection estimate. A small
      // dead band on recovery keeps a turn near a boundary from flickering.
      dyeGrade = footprint > (dyeGrade === 'blurry' ? 1.90 : 1.95) ? 'blurry'
        : footprint > (dyeGrade === 'sharp' ? 1.45 : 1.40) ? 'soft' : 'sharp';
    } else dyeGrade = 'sharp';
    simRes = Number.isFinite(sRes) ? sRes : 0; dyeRes = Number.isFinite(dRes) ? dRes : 0;
    drsScale = Number.isFinite(dScale) && dScale > 0 ? dScale : 1;
    canvasW = Number.isFinite(cW) && cW > 0 ? Math.round(cW) : 0;
    canvasH = Number.isFinite(cH) && cH > 0 ? Math.round(cH) : 0;
    displayFilter = String(dFilter || '');
    bloomLevels = Number.isFinite(bLevels) && bLevels >= 0 ? Math.round(bLevels) : 0;
    simPpt = rawSimPpt !== null && Number.isFinite(rawSimPpt) && rawSimPpt > 0 ? rawSimPpt : null;
    centerSimPpt = Number.isFinite(rawCenterSimPpt) && rawCenterSimPpt > 0 ? rawCenterSimPpt : null;
    canvasUpscale = Number.isFinite(rawUpscale) && rawUpscale >= 1 ? rawUpscale : 1;
    childActive = Boolean(cActive);
    childSpan = Number.isFinite(cSpan) ? cSpan : 0; childBlend = Number.isFinite(cBlend) ? cBlend : 0;
    filamentSharpness = filSharp !== null && Number.isFinite(filSharp) ? filSharp : null;
    if (rawPpt !== null && Number.isFinite(rawPpt) && rawPpt > 0) {
      const effWorst = rawWorstPpt !== null && Number.isFinite(rawWorstPpt) && rawWorstPpt > 0 ? Math.max(rawPpt, rawWorstPpt) : rawPpt;
      ppt = rawPpt;
      pptEma = pptEma === null ? rawPpt : pptEma + PPT_EMA_ALPHA * (rawPpt - pptEma);
      curWorstPpt = effWorst;
      reportWorstPpt = reportWorstPpt === null ? effWorst : Math.max(reportWorstPpt, effWorst);
      worstPpt = worstPpt === null ? effWorst : Math.max(worstPpt, effWorst);
      grade = gradeWithHysteresis(grade, effWorst, hadValidPpt);
      hadValidPpt = true;
    } else {
      ppt = null; curWorstPpt = null; grade = 'sharp'; hadValidPpt = false;
    }
  }

  function sampleFrame(srcTex, wPx, hPx, opts = {}) {
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    const activeHint = pendingHint || (opts.causeHint ? String(opts.causeHint) : '');
    if (pendingHintFrames > 0 && --pendingHintFrames === 0) pendingHint = '';
    if (opts.zooming && glPipe.isGpuReady()) lastZoomAt = nowT;
    glPipe.sampleFrame(srcTex, wPx, hPx, opts, nowT, activeHint);
  }

  function pollReadback(nowT = nowFn(), opts = {}) {
    const popsBefore = pops;
    glPipe.pollReadback(Number.isFinite(nowT) ? nowT : nowFn(), opts);
    return { pending: glPipe.hasPendingReadback(), pboPending: glPipe.hasPendingPbo(), popsDelta: pops - popsBefore, pops };
  }

  function sampleGhosting(opts = {}) {
    const ghostT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (lastGhostSampleAt > -1e8 && ghostT - lastGhostSampleAt > 180) prevGhostStep = 0;
    const step = Number.isFinite(opts.stepPx) && opts.stepPx > 0 ? opts.stepPx : 0;
    const defaultContrast = spatial.valid ? clampVal(Math.max(spatial.meanEdge * 6.0, spatial.lumaStd * 3.5, 0.65), 0.65, 1.0) : 0.85;
    const g = computePerceptualGhosting({ ...opts, edgeContrast: opts.edgeContrast !== undefined ? opts.edgeContrast : defaultContrast });
    // The model can predict double edges even on a correctly integrated
    // exposure. Only raise a live warning with evidence of a blur failure.
    // exposureSteps is zero for a sharp frame, a single sample or a sharp
    // overlay. A Surface without its motion gather can leave separate poses.
    const uncovered = step * Math.max(0, 1 - g.exposureSteps);
    const missingGather = opts.missingGather && step > GAP_SEEN_PX * opts.blurTaps;
    const blurFailure = uncovered > GAP_SEEN_PX || missingGather;
    const score = blurFailure ? g.score : 0;
    const copies = blurFailure ? g.copies : 1;
    const register = step >= 18 || (step >= 1.5 && prevGhostStep >= 1.5);
    const activeMotion = register && ghostT >= ghostSuppressUntil;
    // A densely exposed first step also contributes to peak travel.
    const measuredStep = ghostT >= ghostSuppressUntil ? step : 0;
    prevGhostStep = step; lastGhostSampleAt = ghostT;

    const effScore = activeMotion ? score : Math.min(score, 0.25);
    const effGrade = ghostGradeOf(effScore), counted = activeMotion && effScore >= 0.40;
    if (ghostT >= ghostSuppressUntil) ghostScore += 0.25 * (effScore - ghostScore);
    if (measuredStep > ghostStepPx) ghostStepPx = measuredStep;
    if (activeMotion) {
      if (effScore > ghostMax) { ghostMax = effScore; ghostGrade = effGrade; }
      if (copies > ghostCopies) ghostCopies = copies;
      if (g.mprtBlurPx > mprtBlurPx) mprtBlurPx = g.mprtBlurPx;
      if (g.velPxPerSec > scrollVelPx) scrollVelPx = g.velPxPerSec;
      if (counted) { ghostFrames += 1; totalGhostFrames += 1; lastGhostAt = Math.max(lastGhostAt, ghostT); }
    } else if (ghostT >= ghostSuppressUntil && score > ghostMax && ghostMax === 0) {
      ghostScore = Math.min(ghostScore, 0.25);
    }
    if (step >= 3.0) { movingFrames += 1; if (g.shutterActive) shutterCoveredFrames += 1; }
    const gen = generatorFlags(opts.generatorDraw, g.shutterActive, counted);
    if (gen) addGeneratorSample(generatorTotals, gen);
    for (const cp of ghostCheckpoints.values()) {
      if (gen) addGeneratorSample(cp.generators, gen);
      cp.samples += 1;
      if (measuredStep > cp.maxStep) cp.maxStep = measuredStep;
      if (activeMotion) {
        if (effScore > cp.maxScore) cp.maxScore = effScore;
        if (copies > cp.maxCopies) cp.maxCopies = copies;
        if (g.mprtBlurPx > cp.maxMprt) cp.maxMprt = g.mprtBlurPx;
        if (g.velPxPerSec > cp.maxVel) cp.maxVel = g.velPxPerSec;
        if (counted) cp.ghostFrames += 1;
      }
      if (step >= 3.0) { cp.mvCnt += 1; if (g.shutterActive) cp.shCnt += 1; }
    }
    const gSlot = ghostRingPos;
    ghostRingPos = (ghostRingPos + 1) % GHOST_RING;
    gSerialBuf[gSlot] = ++ghostSerial;
    gScoreBuf[gSlot] = activeMotion ? effScore : 0; gStepBuf[gSlot] = measuredStep;
    gCopiesBuf[gSlot] = activeMotion ? copies : 1; gMprtBuf[gSlot] = activeMotion ? g.mprtBlurPx : 0;
    gVelBuf[gSlot] = activeMotion ? g.velPxPerSec : 0;
    gShutBuf[gSlot] = gen | (step >= 3.0 ? 1 : 0) | (step >= 3.0 && g.shutterActive ? 2 : 0);
    gCumFramesBuf[gSlot] = totalGhostFrames;

    if (counted) {
      const isGenGhost = gen ? !!(gen & GEN_RISK) : Boolean(opts.unblurredMarks || opts.ghostSource === 'generators');
      const gDetail = {
        t: ghostT, ghostMax: +effScore.toFixed(3), stepPx: +g.stepPx.toFixed(2),
        copies: +copies.toFixed(2), velPxPerSec: Math.round(g.velPxPerSec), drawHz: Math.round(g.drawHz),
        // These belong to the flagged frame. The fastest step and
        // highest score over the whole episode can be different frames.
        ...(!g.shutterActive ? { blurSteps: 0, blurTaps: 0, blurPasses: 0 } : {
          ...(Number.isFinite(opts.blurSteps) ? { blurSteps: +opts.blurSteps.toFixed(4) } : {}),
          ...(Number.isFinite(opts.blurTaps) ? { blurTaps: opts.blurTaps } : {}),
          ...(Number.isFinite(opts.blurPasses) ? { blurPasses: opts.blurPasses } : {}),
          ...(Number.isFinite(opts.tentTravel) ? { tentTravel: +opts.tentTravel.toFixed(2) } : {}),
          ...(Number.isFinite(opts.prevTravel) ? { prevTravel: +opts.prevTravel.toFixed(2) } : {}),
          ...(g.exposureSteps > 0 ? { leakScore: +g.leakScore.toFixed(3) } : {}),
        }),
        ...(isGenGhost ? { source: 'generators' } : {}),
      };
      if (isGenGhost) {
        recordAnomaly('generator-ghosting', { ...gDetail, severity: effScore >= 0.70 ? 'high' : 'medium' });
      }
      if (effScore >= 0.70) recordAnomaly('severe-ghosting', gDetail);
      else {
        const lastSevereAt = lastAnomalyAt.get('severe-ghosting');
        if (lastSevereAt === undefined || ghostT - lastSevereAt >= ANOMALY_COOLDOWN_MS) recordAnomaly('moderate-ghosting', gDetail);
      }
    }
    return { ...g, score: effScore, grade: effGrade, copies, counted, ghostFrames };
  }

  function registerGhostCheckpoint(atSerial = ghostSerial) {
    if (!ghostCheckpoints.has(atSerial)) {
      ghostCheckpoints.set(atSerial, {
        generators: newGeneratorCounts(),
        startSerial: atSerial, generation: ghostGeneration, cumFrames: totalGhostFrames,
        samples: 0, ghostFrames: 0, maxScore: 0, maxStep: 0, maxCopies: 1, maxMprt: 0, maxVel: 0, mvCnt: 0, shCnt: 0,
      });
      if (ghostCheckpoints.size > 32) ghostCheckpoints.delete(ghostCheckpoints.keys().next().value);
    }
  }

  function ghostWindowMax(since = -1, opts = null) {
    const isObj = since && typeof since === 'object';
    const rawSerial = isObj ? since.serial : since;
    const sinceSerial = Number.isFinite(rawSerial) || rawSerial === Infinity ? rawSerial : -1;
    const sinceGen = isObj && Number.isFinite(since.generation) ? since.generation : (typeof opts === 'number' ? opts : (opts && Number.isFinite(opts.generation) ? opts.generation : null));
    const peek = Boolean((isObj && since.peek) || (opts && typeof opts === 'object' && opts.peek));
    const resetDetected = sinceGen !== null && sinceGen !== ghostGeneration;
    const effSince = resetDetected ? -1 : sinceSerial;

    if (effSince === Infinity || (effSince >= 0 && effSince >= ghostSerial)) {
      if (!peek) registerGhostCheckpoint(ghostSerial);
      return {
        serial: ghostSerial, generation: ghostGeneration, samples: 0, ghostFrames: 0,
        maxScore: null, grade: 'none', stepPx: 0, copies: 1, mprtBlurPx: 0, scrollVelPx: 0,
        ...shutterWindow(0, 0), lostDetail: false, resetDetected,
      };
    }

    if (effSince < 0) {
      if (!peek) registerGhostCheckpoint(ghostSerial);
      if (ghostSerial === 0) {
        return {
          serial: 0, generation: ghostGeneration, samples: 0, ghostFrames: 0,
          maxScore: null, grade: 'none', stepPx: 0, copies: 1, mprtBlurPx: 0, scrollVelPx: 0,
          ...shutterWindow(0, 0), lostDetail: false, resetDetected,
        };
      }
      let maxSc = ghostMax, maxSt = ghostStepPx, maxCp = ghostCopies, maxMp = mprtBlurPx, maxVl = scrollVelPx;
      let mvCnt = movingFrames, shCnt = shutterCoveredFrames, gFrames = totalGhostFrames;
      if (ghostSerial <= GHOST_RING) {
        maxSc = 0; maxSt = 0; maxCp = 1; maxMp = 0; maxVl = 0; mvCnt = 0; shCnt = 0; gFrames = 0;
        for (let i = 0; i < GHOST_RING; i++) {
          const s = gSerialBuf[i];
          if (s <= 0) continue;
          if (gScoreBuf[i] >= 0.40) gFrames += 1;
          if (gScoreBuf[i] > maxSc) maxSc = gScoreBuf[i];
          if (gStepBuf[i] > maxSt) maxSt = gStepBuf[i];
          if (gCopiesBuf[i] > maxCp) maxCp = gCopiesBuf[i];
          if (gMprtBuf[i] > maxMp) maxMp = gMprtBuf[i];
          if (gVelBuf[i] > maxVl) maxVl = gVelBuf[i];
          if (gShutBuf[i] & 1) mvCnt += 1;
          if (gShutBuf[i] & 2) shCnt += 1;
        }
        gFrames = Math.max(gFrames, totalGhostFrames);
      }
      return {
        serial: ghostSerial, generation: ghostGeneration, samples: ghostSerial, ghostFrames: gFrames,
        ...generatorEvidence(generatorTotals),
        maxScore: maxSc, grade: ghostGradeOf(maxSc), stepPx: maxSt, copies: maxCp, mprtBlurPx: maxMp, scrollVelPx: maxVl,
        ...shutterWindow(mvCnt, shCnt),
        lostDetail: ghostSerial > GHOST_RING, resetDetected,
      };
    }

    const cp = ghostCheckpoints.get(effSince);
    const wrapped = (ghostSerial - effSince) > GHOST_RING;
    if (cp && cp.generation === ghostGeneration) {
      const samples = cp.samples;
      const gFrames = cp.ghostFrames;
      const maxSc = samples > 0 ? cp.maxScore : null;
      const out = {
        serial: ghostSerial, generation: ghostGeneration, samples, ghostFrames: gFrames,
        ...generatorEvidence(cp.generators),
        maxScore: maxSc, grade: maxSc !== null ? ghostGradeOf(maxSc) : 'none',
        stepPx: samples > 0 ? cp.maxStep : 0, copies: samples > 0 ? cp.maxCopies : 1,
        mprtBlurPx: samples > 0 ? cp.maxMprt : 0, scrollVelPx: samples > 0 ? cp.maxVel : 0,
        ...shutterWindow(cp.mvCnt, cp.shCnt),
        lostDetail: wrapped, resetDetected,
      };
      if (!peek) registerGhostCheckpoint(ghostSerial);
      return out;
    }

    let maxSc = 0, maxSt = 0, maxCp = 1, maxMp = 0, maxVl = 0, mvCnt = 0, shCnt = 0, gFrames = 0, samples = 0;
    let foundSinceInRing = false, sinceCumFrames = 0;
    const generators = newGeneratorCounts();
    for (let i = 0; i < GHOST_RING; i++) {
      const s = gSerialBuf[i];
      if (s === effSince) { foundSinceInRing = true; sinceCumFrames = gCumFramesBuf[i]; }
      if (s <= effSince) continue;
      if (gShutBuf[i] & GEN_ON) addGeneratorSample(generators, gShutBuf[i]);
      samples += 1;
      if (gScoreBuf[i] >= 0.40) gFrames += 1;
      if (gScoreBuf[i] > maxSc) maxSc = gScoreBuf[i];
      if (gStepBuf[i] > maxSt) maxSt = gStepBuf[i];
      if (gCopiesBuf[i] > maxCp) maxCp = gCopiesBuf[i];
      if (gMprtBuf[i] > maxMp) maxMp = gMprtBuf[i];
      if (gVelBuf[i] > maxVl) maxVl = gVelBuf[i];
      if (gShutBuf[i] & 1) mvCnt += 1;
      if (gShutBuf[i] & 2) shCnt += 1;
    }
    if (foundSinceInRing) gFrames = Math.max(gFrames, totalGhostFrames - sinceCumFrames);
    if (!peek) registerGhostCheckpoint(ghostSerial);
    return {
      serial: ghostSerial, generation: ghostGeneration, samples, ghostFrames: gFrames,
      ...generatorEvidence(generators),
      maxScore: samples > 0 ? maxSc : null, grade: samples > 0 ? ghostGradeOf(maxSc) : 'none',
      stepPx: samples > 0 ? maxSt : 0, copies: samples > 0 ? maxCp : 1,
      mprtBlurPx: samples > 0 ? maxMp : 0, scrollVelPx: samples > 0 ? maxVl : 0,
      ...shutterWindow(mvCnt, shCnt),
      lostDetail: wrapped, resetDetected,
    };
  }

  function samplePictureCadence(sampleOrList) {
    const items = Array.isArray(sampleOrList) ? sampleOrList : (sampleOrList ? [sampleOrList] : []);
    if (!items.length) return getCadenceSnapshot(false);
    let lastT = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      if (!s || s.paused || s.running === false) { cadPicCurStale = 0; continue; }
      const nowT = Number.isFinite(s.t) ? s.t : nowFn();
      if (nowT < suppressUntil) { cadPicCurStale = 0; continue; }
      lastT = nowT;
      if (Number.isFinite(s.displayHz) && s.displayHz >= 20 && s.displayHz <= 240) cadDisplayHz = s.displayHz;
      const dt = clampVal(Number.isFinite(s.dtMs) && s.dtMs > 0 ? s.dtMs : (1000 / Math.max(20, cadDisplayHz)), 4, 250);
      if (Number.isFinite(s.dtMs) && s.dtMs >= 4 && s.dtMs <= 250) {
        const instHz = 1000 / s.dtMs;
        if (instHz >= 20 && instHz <= 240) cadDisplayHz += 0.1 * (instHz - cadDisplayHz);
      }
      const norm = { ...s, t: nowT, dtMs: dt };
      picCadenceBuf.push(norm);
      if (picCadenceBuf.length > CADENCE_PIC_WIN) picCadenceBuf.shift();

      const hasSteps = norm.steps !== undefined && norm.steps !== null && Number.isFinite(norm.steps);
      const hasChildSteps = Boolean(norm.childActive) && (norm.childBlend === undefined || norm.childBlend >= 0.5) && norm.childSteps !== undefined && norm.childSteps !== null && Number.isFinite(norm.childSteps);
      const isMoving = Boolean(norm.moving || norm.zooming || (Number.isFinite(norm.speedPx) && norm.speedPx >= 0.15));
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
      else if (hasChildSteps && (norm.childBlend === undefined || norm.childBlend >= 0.5)) {
        fresh = norm.childSteps > 0;
        if (Number.isFinite(norm.wholeDiff) && norm.wholeDiff < CADENCE_STALE_DIFF && !isMoving) fresh = false;
      } else if (hasSteps) {
        fresh = norm.steps > 0 || (hasChildSteps && norm.childSteps > 0);
        if (Number.isFinite(norm.wholeDiff) && norm.wholeDiff < CADENCE_STALE_DIFF && !isMoving) fresh = false;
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
        recordAnomaly('sampled-scene-repeat', {
          t: evT,
          source: rep.source || source || '',
          effectiveFps: rolling.effectiveFps !== null ? +rolling.effectiveFps.toFixed(1) : null,
          displayHz: +rolling.displayHz.toFixed(1),
          freshFrames: rolling.freshFrames,
          staleFrames: rolling.staleFrames,
          samples: rolling.frames,
          zeroFrac: +(rolling.staleFrames / Math.max(1, rolling.frames)).toFixed(3),
          streak: rolling.maxStaleRun,
          subRate: rolling.subRate,
          childActive: Boolean(rep.childActive),
          cooldownMs: 3000,
        });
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

    const epEffFps = frames > 0 && totalMs > 0 ? (1000 * freshFrames) / totalMs : null;
    const pixelEffFps = cadPixelFrames > 0 && cadPixelTotalMs > 0 ? (1000 * cadPixelFresh) / cadPixelTotalMs : null;
    const lastBurstDrop = Boolean(cadLastBurst?.cadenceDrop);
    const recentBurstDrop = lastBurstDrop && (isEpisode || (nowFn() - cadLastBurstAt) < 4000);
    const rollingActive = rolling.frames >= 6;
    const epRatio = frames > 0 ? freshFrames / frames : 1;
    const parentEffFps = cadPicParentFrames > 0 && cadPicParentMs > 0 ? (1000 * cadPicParentFresh) / cadPicParentMs : null;
    const childEffFps = cadPicChildFrames > 0 && cadPicChildMs > 0 ? (1000 * cadPicChildFresh) / cadPicChildMs : null;

    const epStepDrop = Boolean(
      (frames >= 6 && staleFrames >= 3 && freshFrames >= 1 && epEffFps !== null && epEffFps <= cadDisplayHz * 0.72)
      || (cadPicChildFrames >= 6 && (cadPicChildFrames - cadPicChildFresh) >= 3 && cadPicChildFresh >= 1 && childEffFps !== null && childEffFps <= cadDisplayHz * 0.72)
    );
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
    const subRate = outFrames === 0 ? null
      : (outFresh === 0 && cadPixelDrops === 0 && cadStepDrops === 0 && !drop) ? 'still'
      : !drop ? 'full'
      : effRatio <= 0.32 ? 'quarter'
      : effRatio <= 0.62 ? 'half'
      : 'reduced';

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
            kinDx * dxPx + kinDy * dyPx >= 0.9 * Math.hypot(kinDx, kinDy) * Math.hypot(dxPx, dyPx) &&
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
          if (nowT - lastPopAt >= REFRACTORY_MS) {
            recordPop({ t: nowT, kind: popKind, mode: kinMode, score: clampVal((wheelFreeze || wheelImp) ? logStep / Math.max(1, logEma) : kCv, 0.5, 3.0), thresh: wheelImp ? 2.4 : (wheelFreeze ? 2.2 : (sawtoothStutter && !zeroWheelStutter ? 0.65 : 0.80)), speedPx: wheelImp ? logStep : Math.max(logStep, kMax), cv: kCv, zeroFrac: kZeroFrac, ppt,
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
      const headingJump = warm && !kinZeroRun && ((kinDx * dxPx + kinDy * dyPx < 0 &&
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
        if (nowT - lastPopAt >= REFRACTORY_MS) recordPop({ t: nowT, kind: 'cadence-jerk-pop', score: clampVal(peak / Math.max(1, base), 1.0, 4.0), thresh: recovery ? 1.4 : freezeJump ? 2.2 : 2.8,
          speedPx: peak, mode: kinMode, cv: kCv, zeroFrac: kZeroFrac, ppt,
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

  function sampleCanvasPixels(rgbaBytes, w, h, opts = {}) {
    const parsed = analyzePixelGrid(rgbaBytes, w, h, { discMask: opts.discMask || null, flipY: Boolean(opts.flipY) });
    if (!parsed) return null;
    readbacks += 1;
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (opts.source) {
      const nextSrc = String(opts.source || '');
      if (nextSrc !== source) { prevApp = null; prevApp2 = null; lastAppPop = null; pausedStarHist.clear(); pausedStarReversals.length = 0; }
      source = nextSrc;
    }
    const age = nowT - pendingHintAt;
    const activeHint = opts.causeHint ? String(opts.causeHint) : (age >= 0 && age <= CANVAS_HINT_MS ? pendingHint : '');
    // An explicit hint also consumes the transition. An older probe
    // returning out of order must neither use nor consume a newer one.
    if (age >= 0) { pendingHint = ''; pendingHintFrames = 0; }
    const lodChanged = Boolean(opts.lodChanged);
    const zoomSettled = Boolean(opts.zoomSettled);
    if (opts.zooming || zoomSettled) lastZoomAt = nowT;
    const enableZoomPop = Boolean(opts.zooming || zoomSettled || lodChanged || QUALITY_HINT_RE.test(activeHint));
    const meta = {
      isHyperbolicDisc: Boolean(opts.isHyperbolicDisc), isUhPlane: Boolean(opts.isUhPlane), isCircularOrRosette: Boolean(opts.isCircularOrRosette),
      discMask: opts.discMask || null, moving: Boolean(opts.moving), paused: Boolean(opts.paused), motionOnset: Boolean(opts.motionOnset), restSnap: Boolean(opts.restSnap),
      blurChanged: Boolean(opts.blurChanged), drsChanged: Boolean(opts.drsChanged), lodChanged, zoomSettled,
      zooming: Boolean(opts.zooming), sliding: Boolean(opts.sliding),
      blurActive: Boolean(opts.blurActive), renderPath: opts.renderPath ? String(opts.renderPath) : '', causeHint: activeHint,
      drsScale: opts.drsScale, stepPx: opts.stepPx, ppt: opts.ppt !== undefined ? opts.ppt : ppt,
    };
    applySpatialSnapshot(parsed, nowT, meta, { skipZoomPop: !enableZoomPop, skipBlank: Boolean(opts.skipBlank), isPixelProbe: true, isUhPlane: Boolean(opts.isUhPlane), source: opts.source || source });
    return parsed;
  }

  function noteTransition(kind, detail = {}) {
    const t = Number.isFinite(detail.t) ? detail.t : nowFn(), kStr = String(kind || '');
    if (kStr === 'drs-snap') {
      const burst = drsSnaps.record(detail.fromScale, detail.toScale, t, source);
      if (burst && t >= suppressUntil) recordAnomaly('drs-flicker', { t, snapCount: burst.count, windowMs: burst.durationMs, source });
    }
    if (detail && detail.abrupt === true) {
      const score = Number.isFinite(detail.score) ? detail.score : 0.5;
      if (t >= suppressUntil) recordPop({ t, kind: kStr || 'transition', abrupt: true, score, ...detail });
      else pushNearMiss({ ...detail, t, kind: kStr || 'transition', score, thresh: 0, dL: 0, dHF: 0, dFine: 0, speedPx: 0, ppt, suppressed: true, reason: 'suppress-window' });
      return;
    }
    if (pendingHint && QUALITY_HINT_RE.test(pendingHint) && !QUALITY_HINT_RE.test(kStr) && pendingHintFrames > 0) return;
    pendingHint = kStr; pendingHintFrames = HINT_TTL_FRAMES; pendingHintAt = t;
  }

  function suppress(ms = 350, opts = null) {
    if (!opts?.keepGeneratorLine) previousLine = null;
    canvasGeneration++;
    const keepBlankWatch = Boolean(opts?.keepBlankWatch), t = nowFn();
    const until = t + Math.max(0, Number.isFinite(ms) ? ms : 350);
    suppressUntil = Math.max(suppressUntil, until);
    if (!opts?.keepGhostMotion) {
      ghostSuppressUntil = Math.max(ghostSuppressUntil, until);
      prevGhostStep = 0; lastGhostSampleAt = -Infinity;
    }
    suppressEpoch += 1; keepBlankWatchActive = keepBlankWatch;
    glPipe.onSuppress(suppressEpoch);
    pendingHint = ''; pendingHintFrames = 0; drsSnaps.reset();
    fineHist[0] = fineHist[1] = fineHist[2] = 0; fineHistCount = 0;
    if (!keepBlankWatch) { prevValidLumaStd = 0; hadValidFrame = false; }
    empiricalBlurGrade = null;
    blankStreak = partialBlankStreak = uhpTopBlurStreak = whiteSwathStreak = centerBlurStreak = seamStreak = 0;
    prevApp = prevApp2 = lastAppPop = null;
    pausedStarHist.clear(); pausedStarReversals.length = 0;
    picCadenceBuf.length = 0; cadPicCurStale = 0;
    resetDragCadenceWindow(); resetKinCadenceWindow();
  }

  function injectPop(detail = {}) {
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    return recordPop({
      t, kind: detail.kind || 'synthetic', score: Number.isFinite(detail.score) ? detail.score : 0.5,
      dL: Number.isFinite(detail.dL) ? detail.dL : 0.25, dHF: Number.isFinite(detail.dHF) ? detail.dHF : 0.25,
      dFine: Number.isFinite(detail.dFine) ? detail.dFine : 0, speedPx: Number.isFinite(detail.speedPx) ? detail.speedPx : 0,
      ppt: detail.ppt !== undefined ? detail.ppt : ppt, ...detail,
    });
  }

  function resetGhostState() {
    ghostGeneration += 1;
    ghostSerial = 0; ghostRingPos = 0;
    prevGhostStep = 0; lastGhostSampleAt = -Infinity; lastGhostAt = -Infinity;
    ghostScore = 0; ghostMax = 0; ghostGrade = 'none'; ghostStepPx = 0; ghostCopies = 1; mprtBlurPx = 0; scrollVelPx = 0;
    ghostFrames = 0; totalGhostFrames = 0; movingFrames = 0; shutterCoveredFrames = 0;
    gSerialBuf.fill(-1); gScoreBuf.fill(0); gStepBuf.fill(0); gCopiesBuf.fill(1); gMprtBuf.fill(0); gVelBuf.fill(0); gShutBuf.fill(0); gCumFramesBuf.fill(0);
    ghostCheckpoints.clear();
    generatorTotals = newGeneratorCounts();
  }

  function reset() {
    previousLine = null;
    generation += 1;
    canvasGeneration++;
    // A tap resets the counters on the same picture. Ignore pre-reset
    // fences but keep the downsample as the next comparison's baseline.
    suppressEpoch++;
    glPipe.clearBatch();
    resetReportWindow();
    pops = 0; lastPopAt = -Infinity;
    events.length = 0; nearMisses.length = 0; anomalies.length = 0; lastAnomalyAt.clear();
    anomalyCount = blankFrames = blankProbes = blankStreak = partialBlankStreak = uhpTopBlurStreak = whiteSwathStreak = centerBlurStreak = seamStreak = 0;
    empiricalBlurGrade = null; hadValidFrame = false;
    if (!spatial.valid) prevApp = null;
    prevApp2 = lastAppPop = null;
    pausedStarHist.clear(); pausedStarReversals.length = 0;
    resetGhostState();
    lastScore = maxScore = maxDL = maxDHF = maxDFine = 0;
    pendingHint = ''; pendingHintFrames = 0; drsSnaps.reset(); keepBlankWatchActive = false;
    resetDragCadenceWindow(); resetKinCadenceWindow();
    cadJerks = cadWorstCv = cadWorstZeroFrac = 0;
  }

  function resetMetrics() {
    previousLine = null;
    pausedStarHist.clear(); pausedStarReversals.length = 0;
    aliasWindow++;
    canvasGeneration++;
    pendingHint = ''; pendingHintFrames = 0; drsSnaps.reset();
    glPipe.onSuppress(++suppressEpoch);
    // A different chart, print, pane or model has its own settled checks.
    // A recent alert on the old view cannot suppress the first one here.
    lastAnomalyAt.clear();
    blankStreak = whiteSwathStreak = seamStreak = 0;
    reportWorstPpt = null;
    ppt = pptEma = worstPpt = curWorstPpt = simPpt = centerSimPpt = empiricalBlurGrade = null;
    dyeFootprintCssPx = peakDyeFootprintCssPx = null;
    regionPpt = null; peakRegionPpt = {};
    worstFold = null;
    dyeGrade = 'sharp';
    grade = 'sharp'; hadValidPpt = hadValidFrame = false;
    exposurePx = 0; motionSoft = false;
    centerBlurStreak = partialBlankStreak = uhpTopBlurStreak = prevValidLumaStd = fineHistCount = 0;
    fineHist[0] = fineHist[1] = fineHist[2] = 0;
    resetImageWindow();
    Object.assign(spatial, makeDefaultSpatial());
    prevApp = prevApp2 = lastAppPop = null;
    resetGhostState();
    resetCadenceWindow();
  }

  const episodeWorstPpt = () => reportWorstPpt ?? curWorstPpt;

  function get(options) {
    const reportRegions = options?.episode && Object.keys(peakRegionPpt).length > 0;
    const cadenceSnap = getCadenceSnapshot(Boolean(options?.episode));
    return {
      generation, ghostGeneration, ghostSerial,
      pops, grade: effectiveGrade(), ppt, pptEma,
      worstPpt: options?.episode ? episodeWorstPpt() : worstPpt, simPpt, exposurePx, motionSoft,
      ...(dyeFootprintCssPx !== null && { dyeFootprintCssPx }),
      ...(options?.episode && peakDyeFootprintCssPx !== null && { peakDyeFootprintCssPx }),
      ...(regionPpt && (!options?.episode || reportRegions) && { regionPpt: { ...regionPpt } }),
      ...(reportRegions && { peakRegionPpt: { ...peakRegionPpt } }),
      ...(worstFold && { uhpFold: { ...worstFold } }),
      canvasUpscale, simRes, dyeRes, drsScale, canvasW, canvasH, displayFilter, bloomLevels,
      childActive, childSpan, childBlend, filamentSharpness, source, readbacks,
      lastScore, maxScore, maxDL, maxDHF, maxDFine,
      events: events.slice(), nearMisses: nearMisses.slice(), anomalies: anomalies.slice(),
      anomalyCount, blankFrames, blankProbes,
      ...(cutBands && { cutBands: { ...cutBands } }),
      copyChecks: copyChecks - (options?.episode ? reportedCopies : 0),
      unalignedChecks: unalignedChecks - (options?.episode ? reportedUnaligned : 0),
      visibleCopyChecks: visibleCopyChecks - (options?.episode ? reportedVisibleCopies : 0),
      layoutChecks: layoutChecks - (options?.episode ? reportedLayouts : 0),
      figureChecks: figureChecks - (options?.episode ? reportedFigures : 0),
      patternViewportFits: patternFits - (options?.episode ? reportedPatternFits : 0),
      surfaceViewportFits: surfaceFits - (options?.episode ? reportedSurfaceFits : 0),
      surfaceAliasQueued: aliasQueued - (options?.episode ? reportedQueued : 0),
      surfaceAliasChecks: aliasChecks - (options?.episode ? reportedChecks : 0),
      surfaceAliasRisks: aliasRisks - (options?.episode ? reportedRisks : 0),
      droppedComparisons: glPipe.getDroppedComparisons() - (options?.episode ? reportedDrops : 0),
      ghost: {
        generation: ghostGeneration, serial: ghostSerial, samples: ghostSerial,
        ...generatorEvidence(generatorTotals),
        score: ghostScore, maxScore: ghostMax, grade: ghostGrade, stepPx: ghostStepPx, copies: ghostCopies,
        mprtBlurPx, scrollVelPx, ghostFrames, ...shutterWindow(movingFrames, shutterCoveredFrames), lastGhostAt,
      },
      ...(options?.episode && { imageSamples, ...(imageSamples > 0 && { imageSource }) }),
      spatial: options?.episode && imageSamples === 0 ? makeDefaultSpatial() : { ...spatial },
      dragCadence: { jerks: cadJerks, worstCv: +cadWorstCv.toFixed(3), worstZeroFrac: +cadWorstZeroFrac.toFixed(3) },
      ...(cadenceSnap && { cadence: cadenceSnap }),
      lastPopAt, gpuReady: glPipe.isGpuReady(),
    };
  }

    return {
      sampleMetrics, attachGL: (gl, emptyVao) => glPipe.attachGL(gl, emptyVao), sampleFrame, sampleGhosting,
      samplePictureCadence,
      sampleDye: glPipe.sampleDye, sampleBackbuffer: glPipe.sampleBackbuffer,
      ghostWindowMax, sampleDragCadence, sampleCanvasPixels, pollReadback,
      canvasGeneration: () => canvasGeneration,
      generation: () => generation, ghostGeneration: () => ghostGeneration, ghostSerial: () => ghostSerial,
      hasPendingReadback: () => glPipe.hasPendingReadback(), hasPendingPbo: () => glPipe.hasPendingPbo(),
      pboKicks: () => glPipe.getKickCount(),
      // Per-frame queries read the live values. Only a full report needs copies of the histories and spatial metrics.
      readFidelityGrade: note => note(effectiveGrade(), episodeWorstPpt() ?? ppt),
      grade: effectiveGrade, pops: () => pops, ppt: () => ppt, drsScale: () => drsScale, hasValidSpatial: () => spatial.valid,
      noteLocalFigurePop: detail => noteVisualFault('local-figure-pop', detail),
      noteLabelJump: detail => noteVisualFault('feature-label-jump', detail),
      observeGeneratorLine,
      noteViewportFault: detail => noteVisualFault('viewport-clip', detail),
      observeSurfaceAlias, observeCutBands,
      noteViewportFit(pane) {
        if (pane === 'pattern') patternFits++;
        if (pane === 'surface') surfaceFits++;
      },
      noteCopyCheck(aligned, eligible) {
        copyChecks++;
        if (!aligned) unalignedChecks++;
        else if (eligible) visibleCopyChecks++;
      },
      noteLayoutCheck(checked) { layoutChecks++; figureChecks += checked; },
      observePausedStarSamples,
      noteTransition, recordAnomaly, suppress, injectPop, reset, resetMetrics, resetReportWindow, resetImageWindow, dispose: () => glPipe.detachGL(), get,
    };
}

/** Compact visual status for the fidelity mark beside the sync mark. */
export function fidelityMark(st, now = performance.now()) {
  const pops = st && Number.isFinite(st.pops) ? st.pops : 0;
  const lastPopAt = st && typeof st.lastPopAt === 'number' && !Number.isNaN(st.lastPopAt) ? st.lastPopAt : -Infinity;
  const grade = st?.grade || 'sharp', g = st?.ghost && typeof st.ghost === 'object' ? st.ghost : null;
  const ghostScore = Number.isFinite(g?.score) ? g.score : 0, ghostMax = Number.isFinite(g?.maxScore) ? g.maxScore : 0;
  const lastGhostAt = typeof g?.lastGhostAt === 'number' && !Number.isNaN(g.lastGhostAt) ? g.lastGhostAt : (typeof st?.lastGhostAt === 'number' && !Number.isNaN(st.lastGhostAt) ? st.lastGhostAt : -Infinity);
  const ghostGrade = g?.grade || ghostGradeOf(ghostMax);
  const ghostFrames = Number.isFinite(g?.ghostFrames) ? Math.max(0, Math.round(g.ghostFrames)) : (ghostMax >= 0.40 ? 1 : 0);
  const hasGhost = ghostFrames > 0, ghostSevere = ghostGrade === 'severe' || ghostMax >= 0.70;
  const cad = st?.cadence && typeof st.cadence === 'object' ? st.cadence : null;
  const cadDrop = Boolean(cad?.cadenceDrop && Number.isFinite(cad?.effectiveFps));
  const cadExtra = cadDrop ? {
    effectiveFps: cad.effectiveFps,
    cadenceText: `${Math.round(cad.effectiveFps)} fps`,
    cadenceTone: cad.effectiveFps <= (cad.displayHz || 60) * 0.42 ? 'bad' : 'warn',
  } : null;
  return {
    popsText: pops === 1 ? '1 pop' : `${pops} pops`,
    popTone: pops > 0 ? (now - lastPopAt < RECENT_MARK_MS ? 'bad' : 'warn') : 'muted',
    grade, gradeTone: grade === 'blurry' ? 'bad' : grade === 'soft' ? 'warn' : 'muted',
    ghostFrames, ghostText: hasGhost ? (ghostFrames === 1 ? '1 ghost' : `${ghostFrames} ghosts`) : '',
    ghostTone: hasGhost ? (ghostSevere ? 'bad' : 'warn') : 'muted', ghostGrade, ghostScore, ghostMax, lastGhostAt,
    ...(cadExtra || {}),
  };
}

function recentKinds(list, limit) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (let i = list.length - 1; i >= 0 && out.length < limit; i--) {
    const k = list[i]?.kind;
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/** Concise tooltip text summarizing pops, recent causes, sharpness grade, ppt, and active sim/child resolution. */
export function fidelityTitle(st) {
  if (!st) return 'Fidelity: no samples yet.';
  const pops = Number.isFinite(st.pops) ? st.pops : 0, popStr = pops === 1 ? '1 pop' : `${pops} pops`;
  const causes = pops > 0 ? recentKinds(st.events, 3) : [];
  const popPart = causes.length ? `${popStr} (recent: ${causes.join(', ')})` : popStr;
  let sharpPart = `sharpness: ${st.grade || 'sharp'}`;
  if (Number.isFinite(st.ppt) && st.ppt > 0) {
    sharpPart += ` (${st.ppt.toFixed(2)} px/texel${Number.isFinite(st.worstPpt) && st.worstPpt > st.ppt + 0.05 ? `, worst ${st.worstPpt.toFixed(2)}` : ''})`;
  } else if (st.source) sharpPart += ` (${st.source})`;

  if (st.dyeFootprintCssPx > 0) sharpPart += `, projected dye ${st.dyeFootprintCssPx.toFixed(2)} CSS px/texel`;
  if (st.motionSoft) sharpPart += `, softened by motion over ${st.exposurePx.toFixed(1)} CSS px`;
  const parts = [`Fidelity: ${popPart}`, sharpPart];
  const childStr = st.childActive ? (Number.isFinite(st.childSpan) && st.childSpan > 0 ? `child (span ${st.childSpan.toFixed(2)})` : 'child') : '';
  if (st.simRes > 0 || st.dyeRes > 0) parts.push(`sim ${st.simRes || '?'} / dye ${st.dyeRes || '?'}${childStr ? ` + ${childStr}` : ''}`);
  else if (childStr) parts.push(childStr === 'child' ? 'child active' : childStr.replace('child ', 'child active '));
  if (Number.isFinite(st.filamentSharpness)) parts.push(`filament ${st.filamentSharpness.toFixed(2)}`);
  const gFrames = Number.isFinite(st.ghost?.ghostFrames) ? Math.max(0, Math.round(st.ghost.ghostFrames)) : 0;
  if (st.ghost && (gFrames > 0 || st.ghost.maxScore >= 0.40)) {
    const countPart = gFrames > 0 ? `${gFrames === 1 ? '1 ghost' : `${gFrames} ghosts`}, ` : '';
    const stepStr = Number.isFinite(st.ghost.stepPx) ? `, ${st.ghost.stepPx.toFixed(1)}px` : '';
    parts.push(`ghost: ${countPart}${st.ghost.grade || 'moderate'} (${st.ghost.maxScore.toFixed(2)}${stepStr})`);
  }
  if (st.cadence && st.cadence.frames > 0 && Number.isFinite(st.cadence.effectiveFps)) {
    const hz = Number.isFinite(st.cadence.displayHz) ? Math.round(st.cadence.displayHz) : 60;
    const held = st.cadence.staleFrames > 0 ? `, ${st.cadence.staleFrames}/${st.cadence.frames} held` : '';
    parts.push(`picture: ${st.cadence.effectiveFps.toFixed(1)}/${hz} fps${held}`);
  }
  const ak = recentKinds(st.anomalies, 2);
  if (ak.length) parts.push(`anomalies: ${ak.join(', ')}`);
  return parts.join('; ') + '.';
}
