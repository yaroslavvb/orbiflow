// fidelity.js — asynchronous GPU perceptual pop detector and sharpness tracker.

import { clampVal, analyzePixelGrid, discMaskOf, asideOf, middleOf, sixteenthsOf, partOf, isSliver, isScrap, explainedByMotion, outOfMotion, meanOr, besideMiddle } from './fidelity-math.js';
import { programmeOf, usesScrollLayout } from './print-kinds.js';
import { createFidelityGL, CADENCE_BURST_LEN } from './fidelity-gl.js';
import { createGhostWindows } from './fidelity-ghosts.js';
import { createPictureCadence, createCameraCadence } from './fidelity-cadence.js';
import { appendSample, sampleKey } from './visual-samples.js';
import { createScaleReversalTracker } from './scale-reversals.js';
import { GRADE_RANK, GHOST_COUNTED, ghostGradeOf } from './meter-words.js';
import { readRegionPpt } from './region-ppt.js';
import { readUhpFold } from './uhp-fold.js';

export { CADENCE_BURST_LEN };
export { discMaskFor, chartDiscMask, isVastBall, asideIn, asideOf, middleOf, seenBehind, partOf, figureMask, FIDELITY_SHADERS, CADENCE_FS, decodeCadenceBurstBytes, summarizeCadenceSamples, computePerceptualGhosting, analyzePixelGrid, computeCameraFidelityMotion, transportChartPoints, decodeSrgbLuma, extractBackbufferSurveyHits, measureBackbufferStarPatches } from './fidelity-math.js';

const SHARP_MAX = 1.65;
const COARSE_FLOW_PX = 9.5;
const SOFT_MAX = 2.60;
const GRADE_HYST = 0.15;
// (a word is kept so far beyond its limit, that a zoom which stands about there does not make it come and go. Once the picture has kept within the better word's own limit for so many pictures, it has that word: until Sun 27 Dec 2026 a
// window of finer ink, which comes in over the soft ink of its piece, left a resting picture of 1.51 to 1.65 px to a texel "soft" for good)
const GRADE_HELD = 45;
// How steep the ink's sides are in the middle of a picture beside those round it (besideMiddle) when it is called soft there, and when no longer.
const MIDDLE_SOFT = [0.54, 0.6];
const MIN_INK_STEP = 0.014;
const PPT_EMA_ALPHA = 0.2;
const REFRACTORY_MS = 250;
const RECENT_MARK_MS = 2500;
const HINT_TTL_FRAMES = 2;
// The next regular canvas sample can be 90–500 ms away, even seconds
// at rest. Only allow a fallback for a probe close to the transition.
const CANVAS_HINT_MS = 80;
const QUALITY_HINT_RE = /^(?:tier-change|child-drop|child-init|child-blend|dye-res|render-res|drs-snap|res-snap|lod-switch|render-path-switch|quality-switch|bloom-levels|octave|zoom-quality-pop)$/;
const PICTURE_MS = 1000 / 60;
// Two looks at the picture and the motion round them (evaluateAppearancePop): how many looks a pair waits for and how long, how
// many are kept, and how far apart the looks are that the anomalies are told from.
const LOOKS_AFTER = 3, LOOK_WAITS_MS = 400, LOOKS_KEPT = 8, LOOK_THROUGH_MS = 80;
// What is still motion: of two neighbouring pictures, so many times what its own unevenness is (outOfMotion); over a gap, so many
// times what neighbours show of it (explainedByMotion). And from so many px a picture on, a step is believed the less the faster
// it goes: one picture has little to do with the one before it then.
const EVEN_SPARE = 2.5, MOTION_SPARE = 1.5, FAR_PX = 120;
// Two looks at what lies open flat are of one place while it has gone no farther than so between them.
const ONE_PLACE_PX = 4;
// What is still the shutter: a blur averages light, and a look is the mean of the values as they are stored, by which a line spread
// over ten times its width is three times as light as the line itself. So a picture that goes further than the one before it, and
// has a longer blur, reads lighter, and fuller of ink and colour, where its light is the same to a thousandth (237's Weave as a
// wheel begins, measured on Thu 24 Dec 2026: .0238 of white in every picture, and by the stored values .093, .110, .119). Of 230
// such pairs of pictures, of every print, 224 went that way. This part of a measure may be the shutter's for each e-fold of the
// pace, which counts from so many px on, and so much at most. (The Surface is a shaded body and not thin lines: a quarter of it.
// But where it lies open flat it is the pattern's own lines again, and a hand slides them: of 22 slides stopped at once from 45 px a
// picture the meter called 8 to 10 a step of colour, on Fri 25 Dec 2026)
const SHUTTER = 0.4, SHUTTER_FROM_PX = 6, SHUTTER_MOST = 0.5, OF_SURFACE = 0.25;
// By how much the mean light of the picture steps to be seen: this part of it, and so much of white at least.
const LIGHT_STEP = 0.05, LEAST_LIGHT = 0.01;
// What a picture of the fluid must change beyond the ones beside it: a step of the light by a twenty-seventh of white.
const CHANGE_STEP = 0.08;
// What a sixteenth of a film that goes by itself has to change beyond the pair of pictures beside it to be a leap: this much of the
// way from black to a full colour. In the film itself one changes by up to 0.06 in a picture, and by as much in the next to it within
// 0.025, at any zoom; a third of a round further on, by 0.11 to 1 (the Ripples of seven surfaces through their round, and films of the
// kinds that the Waves have, flat tones as well as lines of light, Wed 30 Dec 2026. A faint net of light leaps by 0.06, and is not told).
const FILM_LEAP = 0.08;
// So many pictures at most lie between two steps of a picture that goes by steps.
const STEPS_APART = 8;
const NEAR_MISS_CAP = 16;
const ANOMALY_CAP = 24;
const ANOMALY_COOLDOWN_MS = 1500;
/** The height of the picture, in device pixels, that the limit on how fine its finest steps are was set at. */
const FINE_AT_PX = 1600;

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

/**
 * Is the picture a disc on its canvas; and does that disc stand clear of the canvas's edges (or is there none)? Past 16 times (isDeep) it is
 * none: the window has no rim that could brighten and no corners outside of it, and may well be black in a third, between two figures.
 */
const onDisc = (meta) => !meta?.isDeep && Boolean(meta?.isHyperbolicDisc || (Array.isArray(meta?.discMask) && meta.discMask[0] > 0 && meta.discMask[1] > 0));
const discInside = (meta) => {
  const m = meta?.discMask;
  if (!Array.isArray(m)) return true;
  // (one that ends at no disc, a rosette in the plane, may reach any edge that it was moved to)
  if (!discMaskOf(meta) && asideOf(m).some(Boolean)) return false;
  const [off, down] = middleOf(m).map((v) => Math.abs(v - 0.5));
  return !(m[0] + off >= 0.49 || m[1] + down >= 0.49);
};
/** Does the picture end at a disc that leaves a corner of the canvas free? One that is larger than the canvas is as good as none. */
const endsWithin = (meta) => {
  const m = discMaskOf(meta);
  if (m === null) return false;
  const [off, down] = middleOf(m).map((v) => Math.abs(v - 0.5));
  return ((0.5 + off) / m[0]) ** 2 + ((0.5 + down) / m[1]) ** 2 > 1;
};

/** Does the picture stand aside of its usual place? */
const isAside = (meta) => asideOf(meta?.discMask).some(Boolean);

const positiveOr = (v, other) => (Number.isFinite(v) && v > 0 ? v : other);

/** Is that a print which is worked out at every pixel, and goes on by itself in the engine's seat: the Waves, the Ripples (pixel-print.js)? */
const ownFilm = (srcName) => programmeOf(srcName) !== 'jets';

function gradeWithHysteresis(curGrade, v, hadValid) {
  if (!hadValid) return v <= SHARP_MAX ? 'sharp' : v <= SOFT_MAX ? 'soft' : 'blurry';
  if (curGrade === 'sharp') return v > SOFT_MAX + GRADE_HYST ? 'blurry' : v > SHARP_MAX + GRADE_HYST ? 'soft' : 'sharp';
  if (curGrade === 'soft') return v <= SHARP_MAX - GRADE_HYST ? 'sharp' : v > SOFT_MAX + GRADE_HYST ? 'blurry' : 'soft';
  return v <= SHARP_MAX - GRADE_HYST ? 'sharp' : v <= SOFT_MAX - GRADE_HYST ? 'soft' : 'blurry';
}

/** Create a perceptual pop detector + sharpness/fidelity tracker. */
export function createFidelityTracker({
  log = 24, nowFn = () => performance.now(), onPop = null, onAnomaly = null, spatialStats = false, asyncCompile = false,
} = {}) {
  const maxLog = Math.max(0, Math.floor(Number(log) || 0));
  const onPopCb = typeof onPop === 'function' ? onPop : null;
  const onAnomalyCb = typeof onAnomaly === 'function' ? onAnomaly : null;

  // What `pops` counts: 4, the pictures that step out of their own motion. Until Thu 24 Dec 2026 it was 1, whatever was another
  // than it had been some pictures before, and uneven steps of the camera with them; that day 2, with the fingers that caught a
  // flick of a fluid's print among them; and until Sat 26 Dec 2026 it was 3, with a flow's pictures compared eight or twenty-four at a
  // time (fidelity-gl.js). An episode carries the number, as it does the skips'. (Since Wed 30 Dec 2026 the meter has an eye for such a
  // step in the two prints of pixel-print.js, filmLeap, that it lacked. The rule is the same.)
  const popRule = 4;
  // And by which rule px to a texel are told, and with them sharp, soft and blurry: 2, by the ink that is seen. Under a zoom's window a film's edges count as wide as they are drawn (fluid-shaders-common.js, edgeTexel), and on a
  // ball what lies over the piece's ink counts, be it the coarser of the two (fluid-ppt.js). Until Thu 31 Dec 2026 it was 1, by the film's cells and the finer ink: a crisp picture was called soft or blurry, and a soft one sharp.
  const pptRule = 2;
  let generation = 0, pops = 0, popSeq = 0, nearSeq = 0, anomalySeq = 0, lastPopAt = -Infinity;
  const events = [], nearMisses = [], anomalies = [], lastAnomalyAt = new Map();
  let reportedPop = 0, reportedAnomaly = 0, reportWorstPpt = null;
  let dyeFootprintCssPx = null, peakDyeFootprintCssPx = null;
  let regionPpt = null, peakRegionPpt = {};
  let worstFold = null, lastFold = null;
  let reportedDrops = 0, aliasWindow = 0;
  // What was looked at, by the names a report gives it, and how much of that the last report had.
  const checks = {
    copyChecks: 0, unalignedChecks: 0, visibleCopyChecks: 0, layoutChecks: 0, figureChecks: 0, patternViewportFits: 0, surfaceViewportFits: 0,
    surfaceAliasQueued: 0, surfaceAliasChecks: 0, surfaceAliasRisks: 0,
  };
  const reportedChecks = { ...checks };
  function checksMade(sinceReport) {
    const made = { ...checks };
    if (sinceReport) for (const k of Object.keys(made)) made[k] -= reportedChecks[k];
    return made;
  }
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
      checks.surfaceAliasChecks++;
      if (!sample) return;
      checks.surfaceAliasRisks++;
      recordAnomaly('surface-alias-risk', { ...sample, source: 'surface', cooldownMs: 2000 });
    }, dark)) checks.surfaceAliasQueued++;
  }

  // A comparison can use the preceding picture as its baseline. Only
  // a completed spatial read in this window can supply its image metrics.
  let imageSamples = 0, imageSource = null;
  function resetImageWindow() { imageSamples = 0; imageSource = null; }

  function resetReportWindow() {
    resetImageWindow();
    aliasWindow++;
    cutBands = null;
    Object.assign(reportedChecks, checks);
    reportedPop = popSeq;
    reportedAnomaly = anomalySeq;
    reportedDrops = glPipe.getDroppedComparisons();
    reportWorstPpt = null;
    peakDyeFootprintCssPx = null;
    peakRegionPpt = {};
    worstFold = null;
    pictureCadence.resetWindow();
  }

  let grade = 'sharp', empiricalBlurGrade = null, ppt = null, pptEma = null, worstPpt = null, curWorstPpt = null, simPpt = null;
  let centerSimPpt = null, flowFits = false;
  let canvasUpscale = 1, hadValidPpt = false, better = 0, simRes = 0, dyeRes = 0, drsScale = 1, canvasW = 0, canvasH = 0;
  let displayFilter = '', bloomLevels = 0, childActive = false, childSpan = 0, childBlend = 0, filamentSharpness = null;
  let source = '', ofMarks = false, readbacks = 0, lastScore = 0, maxScore = 0, maxDL = 0, maxDHF = 0, maxDFine = 0;
  function raiseMaxima(score, dL = 0, dHF = 0, dFine = 0) {
    if (score > maxScore) maxScore = score;
    if (dL > maxDL) maxDL = dL;
    if (dHF > maxDHF) maxDHF = dHF;
    if (dFine > maxDFine) maxDFine = dFine;
  }

  const spatial = makeDefaultSpatial();
  let prevValidLumaStd = 0, hadValidFrame = false, lastPlace = '';
  let blankStreak = 0, partialBlankStreak = 0, uhpTopBlurStreak = 0, blankFrames = 0, blankProbes = 0;
  let whiteSwathStreak = 0, centerBlurStreak = 0, middleKept = null, middleSoft = false, seamStreak = 0, anomalyCount = 0, lastZoomAt = -Infinity;
  let lastAppPop = null;
  const looks = [], changes = [];
  let lastLookedThrough = -Infinity;

  const ghosts = createGhostWindows({
    nowFn, spatial, recordAnomaly,
    severeIsPast: (t) => { const at = lastAnomalyAt.get('severe-ghosting'); return at === undefined || t - at >= ANOMALY_COOLDOWN_MS; },
  });
  const pictureCadence = createPictureCadence({ nowFn, recordAnomaly, getSource: () => source });
  const cameraCadence = createCameraCadence({ nowFn, recordAnomaly });

  let canvasGeneration = 0;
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
  function clearPausedStars() { pausedStarHist.clear(); pausedStarReversals.length = 0; }
  function observePausedStarSamples(starObs, opts = {}) {
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (!opts.paused || opts.zooming || nowT < suppressUntil) { clearPausedStars(); return null; }
    if (!Array.isArray(starObs) || !starObs.length) return null;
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
        raiseMaxima(bestScore);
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
      raiseMaxima(flashMaxRel);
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

  // The generators on successive paints, by what their painter says of them
  // (`path`: page-draw2.js) and by one line of theirs, if it has one to
  // show. Where all of them go under a canvas that covers them, or come out
  // from under it, that is one pop, however long the picture stood before.
  // Otherwise compare the ink of like strokes, including the first settled
  // picture after a pan. The thresholds are engineering safeguards against
  // tiny variations, not human detection thresholds.
  let previousMarks = null;
  function observeGeneratorLine(t, line, path, model, print, chart) {
    const prev = previousMarks;
    previousMarks = line || path === 'sharp' || path === 'exposed' || path === 'hidden' ? { t, line, path, model, print, chart } : null;
    if (!previousMarks || !prev || prev.model !== model || prev.print !== print || prev.chart !== chart || !(t > prev.t)) return;
    if ((path === 'hidden') !== (prev.path === 'hidden')) return noteVisualFault('generator-brightness-pop', {
      t, score: 1, thresh: 0.5, pane: 'pattern', source: 'generators', channel: 'color',
      direction: path === 'hidden' ? 'drop' : 'restore', renderPathFrom: prev.path, renderPathTo: path,
    });
    // The first swipe can follow a long pause with the same sharp frame
    // still on screen. Do not bridge a gap between two moving frames.
    if (!line || !prev.line || prev.line.kind !== line.kind || prev.line.dark !== line.dark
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
    if (!meta.index) readbacks += 1;                      // (those that came together were one)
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
    const { speedPx: speed, flowPx, shuttering, uneven } = meta.pair;
    const compSpeed = meta.zooming ? flowPx + 0.12 * Math.max(0, speed - flowPx) : speed;
    // (a switch that the page knows of has a stricter limit, but not in the picture in which a hand sets out or a finger stops one)
    const isQualityHint = QUALITY_HINT_RE.test(meta.causeHint || '') && !uneven;
    const shutterMix = shuttering ? (isQualityHint ? 1 : (0.65 + 0.35 * clampVal((speed - 5) / 10, 0, 1))) : 0;
    const usual = (meta.sliding ? 1.85 : 1.0) + 0.028 * compSpeed + 0.24 * shutterMix;
    const denom = isQualityHint ? (meta.sliding ? 1.4 : 1.0) + 0.012 * Math.min(compSpeed, 25) + 0.12 * shutterMix : usual;
    const change = Math.max(dL * 2.2, dHF * (1.1 - 0.45 * shutterMix), dFine * ((isQualityHint ? 1.25 : 1.05) - (isQualityHint ? 0.40 : 0.50) * shutterMix));
    const score = change / denom;
    const thresh = isQualityHint ? (meta.moving ? 0.14 : 0.12) : (meta.moving ? 0.18 : 0.14);

    lastScore = score;
    raiseMaxima(score, dL, dHF, dFine);

    const fields = { dL, dHF, dFine, dtMs: PICTURE_MS, speedPx: speed, ppt: meta.ppt };
    const kind = meta.causeHint || 'visual-jump';
    // (where a hand sets out or a finger stops the picture its blur comes or goes at once, at the edges too)
    if (meta.isUhPlane && !uneven) {
      // A single bright jet entering a strip can change one block. Two adjacent blocks must change
      // in the same direction. These contrasts already compare matching places under the camera motion.
      let edge = 0, channel = 0;
      for (let c = 0; c < 4; c++) for (let i = 64 + c; i < 76; i += 4) {
        const s = Math.min(bytes[i], bytes[i + 4]) / 255;
        if (s > edge) { edge = s; channel = c; }
      }
      if (edge >= 0.52 && edge / 0.52 > score / thresh) {
        lastScore = edge; raiseMaxima(edge);
        emitOrNearMiss(nowT, channel < 2 ? 'uhp-top-pop' : 'uhp-bottom-pop', edge, 0.52, fields,
          { popExtra: { direction: channel % 2 ? 'blur' : 'sharpen' } });
        return;
      }
    }
    changes.push({ t: nowT, change, denom, usual, score, thresh, kind, fields, waitMs: Math.max(LOOK_WAITS_MS, 2.2 * (meta.count || 1) * PICTURE_MS), known: isQualityHint, moving: Boolean(meta.moving), uneven, ms: meta.pair.ms, ownPx: meta.speedPx, judged: Boolean(meta.pair.inked) });
    if (changes.length > 2 * STEPS_APART + 1) changes.shift();
    judgeChanges(nowT);
  }

  const nearBy = (a, b) => Math.abs(a.t - b.t) < LOOK_WAITS_MS;
  /** A picture that came late shows the time of two or three, and their way: what the one beside it changed is stretched to that. */
  const stretch = (x, b) => (b.ms > 0 && x.ms > 0 ? Math.max(1, b.ms / x.ms) : 1);
  /** Are two paces, in px a picture, about the same? */
  const alike = (a, b) => Math.max(10, a, b) <= 2 * Math.max(10, Math.min(a, b));

  /**
   * The fluid's own pictures are compared each with the one before it, where the camera has taken that (fidelity-gl.js). What such a change
   * shows beyond the two before it, or the two after it, is no motion. Those two may come with the next transfer (waitMs: on a phone
   * twenty-four pictures go together), and a picture that stands waits for nobody.
   */
  function judgeChanges(now) {
    for (let i = 0; i < changes.length; i++) {
      const b = changes[i], reach = b.uneven ? STEPS_APART : 3, after = changes.slice(i + 1, i + 1 + reach), before = changes.slice(Math.max(0, i - reach), i).reverse();
      if (b.judged) continue;
      if (b.moving && after.length < reach && !after.some((x) => !x.moving) && now - b.t < b.waitMs) return;
      b.judged = true;
      // (a switch that the page knows of has a stricter measure: the motion beside it is taken by the same one)
      const least = (near) => (near.length ? Math.min(...near.map((x) => (nearBy(x, b) ? stretch(x, b) * x.change / x.usual : 0))) : 0);
      // (a picture that goes by steps stands between them, as in a zoom by a button that is held: then the other steps are its motion)
      const steps = b.uneven ? [...before, ...after].filter((x) => x.moving && nearBy(x, b) && alike(x.ownPx, b.ownPx)) : [];
      const { t, kind, fields } = b, beyond = b.moving && !b.uneven ? beyondItsLike(b, before.slice(0, 2), after) : 0;
      let { thresh } = b, score = b.score - (b.moving ? MOTION_SPARE * Math.max(least(before.slice(0, 2)), least(after.slice(0, 2)), least(steps)) * b.usual / b.denom : 0);
      if (beyond / CHANGE_STEP > score / thresh) { score = beyond; thresh = CHANGE_STEP; }
      if (b.moving) score /= farther(fields.speedPx);
      if (score > thresh) emitOrNearMiss(t, kind, score, thresh, fields);
      else if (score >= thresh * 0.55 || b.known) {
        const refractory = Math.abs(t - lastPopAt) < REFRACTORY_MS;
        pushNearMiss({ t, kind, score, thresh, ...fields, suppressed: t < suppressUntil || refractory,
          reason: t < suppressUntil ? 'suppress-window' : (refractory ? 'refractory' : 'below-threshold') });
      }
    }
  }

  /**
   * How far a change goes beyond the ones next to it that went at about its pace, and beyond how even they are among themselves. (None
   * before it did, where a hand has just set out: then nothing is said, for its first smears are shorter than the next.) A picture that
   * is another one for itself alone, or is shown twice, changes as much again in the next: so two that are alike are held against the
   * ones outside of both as well.
   */
  function beyondItsLike(b, before, [next, ...later]) {
    const pace = (x) => Math.max(10, x.fields.speedPx), like = (x) => x.moving && !x.uneven && nearBy(x, b) && alike(x.fields.speedPx, b.fields.speedPx);
    const over = (change, ...sides) => {
      const [was, will] = sides.map((l) => l.filter(like).map((x) => x.change * Math.max(stretch(x, b), pace(b) / pace(x)))), near = will.length ? [was, will] : [was];
      if (!was.length || !near.some((l) => l.length > 1)) return 0;
      return change - Math.max(...near.map((l) => l[0])) - MOTION_SPARE * Math.max(...near.map((l) => (l.length > 1 ? Math.abs(l[0] - l[1]) : 0)));
    };
    const pair = next && like(next) ? Math.min(b.change, next.change) : 0;
    return Math.max(over(b.change, before, next ? [next, ...later.slice(0, 1)] : []), over(pair, before, later));
  }

  const glPipe = createFidelityGL({
    useSpatialStats: Boolean(spatialStats),
    getEpoch: () => suppressEpoch,
    getPpt: () => ppt,
    onRedBytes,
    onStatsBytes: (bytes, nowT, meta) => ingestSpatialStatsBytes(bytes, nowT, meta),
    onCadenceBytes: pictureCadence.onBurst,
    asyncCompile,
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
    // (blank is a pane of one tone, and that a ground's: dark, or nearly white. Until Sun 27 Dec 2026 four times as much of a difference was none, so the Jets on a ring at half its size, a fifteenth of the pane, were a blank screen while they
    // ran, as a small figure on the Surface tab had been; and so was one strand of the Weave that fills the pane, forty times in)
    const isBlank = st.lumaStd < 0.004 && (st.blackFrac >= 0.92 || st.flatFrac >= 0.97) && !(st.lumaMean > 0.2 && st.lumaMean < 0.9);
    // (what is left in the pane of a picture that was moved half out of it may well be empty: there a blank look is a fault only where the picture has been seen since it stands so)
    const place = String(asideOf(meta?.discMask)), isOut = isScrap(partOf(meta?.discMask));
    if (isOut && place !== lastPlace) { prevValidLumaStd = 0; hadValidFrame = false; blankStreak = 0; }
    lastPlace = place;
    if (!opts.skipBlank) blankProbes += 1;
    if (!opts.skipBlank && isBlank) {
      blankStreak += 1; blankFrames += 1;
      if (blankStreak >= 2 && prevValidLumaStd >= 0.05) {
        recordAnomaly('content-vanished', { t: nowT, lumaMean: +st.lumaMean.toFixed(3), lumaStd: +st.lumaStd.toFixed(4), prevLumaStd: +prevValidLumaStd.toFixed(4), blackFrac: +st.blackFrac.toFixed(3), source: srcOut });
      } else if ((hadValidFrame ? blankStreak >= 2 : blankStreak >= 6 && !isOut) && (nowT >= suppressUntil || keepBlankWatchActive)) {
        recordAnomaly('blank-screen', { t: nowT, lumaMean: +st.lumaMean.toFixed(3), lumaStd: +st.lumaStd.toFixed(4), blackFrac: +st.blackFrac.toFixed(3), flatFrac: +st.flatFrac.toFixed(3), source: srcOut });
      }
    } else {
      blankStreak = 0;
      if (st.lumaStd >= 0.03) prevValidLumaStd = st.lumaStd;
      if (st.lumaStd >= 0.008) hadValidFrame = true;             // (faint, and yet a picture: the next blank look but one is a blank screen)
    }

    // (nor do the thirds of the pane say anything of a rosette or a ring that was moved in it)
    if (!onDisc(meta) && !meta?.isDeep && !isAside(meta) && !opts.skipBlank && st.lumaStd >= 0.04 && ((Number.isFinite(st.botBlackFrac) && st.botBlackFrac >= 0.90) || (Number.isFinite(st.topBlackFrac) && st.topBlackFrac >= 0.90))) {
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
    // and was called blurry, at 1.3 px to a texel of its ink. And a zoom draws it larger too: 22× at 4.3 times, Sun 27 Dec)
    const larger = Math.max(1, Math.min(canvasW, canvasH) / FINE_AT_PX), closer = larger * Math.max(1, meta?.magnified || 1);
    // The middle of the picture beside the rest of it (besideMiddle), in the mean of some looks: for a moment a stream that goes across a sixteenth of the pane makes it steeper.
    const { beside } = st, sides = beside ? beside.sides : st.edgeSharpness;
    if (beside && !meta?.shuttering) middleKept = middleKept === null ? beside.ratio : middleKept + (beside.ratio - middleKept) / 8;
    const ratio = beside ? middleKept ?? 1 : st.centerBlurRatio, softMiddle = Boolean(beside) && sides >= 0.05 && ratio < MIDDLE_SOFT[middleSoft ? 1 : 0], evenMiddle = (least) => (beside ? !softMiddle : ratio >= least);
    middleSoft = softMiddle;
    // A flow on a coarse grid is a smooth flow, and what it carries may have a side as sharp as any. Alone it is no fault of the picture:
    // the picture has to show one, a middle softer than its sides, as Poincaré's disc has had to since Tue 15 Dec 2026 (softDisc). In every other
    // view that word was enough: with 9.6 to 17 px to a cell of the flow the resting Jets were "blurry" in the log-radial disc, on the band and on
    // the friezes at 1.0 to 1.6 px to a texel of ink, and an ink a hair over the sharp ones' was, never soft (115 of his visits of 20 to 26 Dec 2026).
    const isDisc = Boolean(meta?.isHyperbolicDisc);
    const coarseFlow = simPpt !== null && simPpt > COARSE_FLOW_PX && (isDisc || (!childActive && simPpt > 3 * COARSE_FLOW_PX)
      || (beside ? softMiddle : ratio < 2 / 3 && sides >= 0.05 && st.centerSharpness * larger < 0.05));
    const catmullDyeSharp = displayFilter === 'catmull'
      && physPpt !== null && physPpt <= (isDisc || isSphereSrcNow ? SHARP_MAX : SOFT_MAX)
      && !coarseFlow
      && !(Number.isFinite(st.imgSharpness) && st.imgSharpness > 0 && st.imgSharpness * closer < 0.11);
    const simRefined = childCoveredSharp || catmullDyeSharp;
    // (a ball of broad plumes on black ground has few steps of any size, and by that and by the cells of its flow 1 and 22 were blurry at 29 and at 30 of 30 looks, at 1.3 px to a texel of ink.
    //  Where the flow fits its cells, the ink's own fineness is what there is to go by. On the flat pieces as well: with one mirror ∗• has six jets on black ground, and was "blurry" for minutes at 1.18 px to a texel
    //  under his ask of Sun 27 Dec 2026, 19:19. The hyperbolic disc has its own rule: softDisc)
    const inkTells = isFluidSrc && !isDisc && flowFits && physPpt !== null && physPpt <= SHARP_MAX;
    const simMismatch = simPpt !== null && simPpt > (isSphereSrcNow ? 3.0 : 3.2) && !simRefined && !inkTells && grade !== 'blurry';
    const physMismatch = physPpt !== null && physPpt > SOFT_MAX + GRADE_HYST && grade !== 'blurry';
    const isLightSparseGround = (st.lumaMean >= 0.78 && st.whiteFrac >= 0.65)
      || (st.lumaMean >= 0.74 && st.whiteFrac >= 0.45 && st.flatFrac >= 0.75)
      || (st.lumaMean >= 0.74 && st.flatFrac >= 0.78 && st.blackFrac < 0.15 && !((simMismatch || physMismatch) && st.whiteFrac < 0.35 && st.meanEdge >= 0.035));

    // Is it no flow's, and drawn with a texel to a pixel? Then it is as sharp as it can be. Where it has few edges it has large figures: in the middle of the soft disc and of Klein's, far in on Riemann's sphere, at the top of the half-plane.
    // Until Sun 27 Dec 2026 two painters alone were known for that, and the Quotient and the Clocks were told for blurred there.
    // (null: with the scissors on nobody says how many pixels a texel has. It is the pane's own painter then, and one)
    const isNative = !isFluidSrc && !(physPpt > 1.05) && !physMismatch;

    const shutterActive = Boolean(meta?.shuttering);
    if (!shutterActive && !isNative && (opts?.isUhPlane || meta?.isUhPlane) && Number.isFinite(st.botSharpness) && Number.isFinite(st.topBlurRatio) && st.botSharpness >= 0.05 && st.topBlurRatio < 0.42 && st.lumaStd >= 0.04) {
      if (++uhpTopBlurStreak >= 3) recordAnomaly('uhp-top-blur', { t: nowT, topSharpness: +st.topSharpness.toFixed(4), botSharpness: +st.botSharpness.toFixed(4), topBlurRatio: +st.topBlurRatio.toFixed(3), source: srcOut });
    } else if (!shutterActive) uhpTopBlurStreak = 0;

    const centerRatioLimit = (physPpt !== null && physPpt <= SHARP_MAX && !simMismatch && !physMismatch) ? 0.45 : 0.52;
    // A hyperbolic disc naturally packs more edges toward its rim. Only
    // grade its center when both a coarse advection lattice there and
    // repeated low absolute detail support that comparison. A running
    // fluid sets "moving" even while the observer is at rest.
    // (And not where the lattice carries all that is in the flow, as it did not in the picture that this was made for, 733 of Tue 15 Dec 2026 with its narrow
    //  nozzles. Two broad plumes with sharp sides on black ground have as few steps as that had: 333* and ∞∞∞ were called blurry at 1.2 and 1.4 px to a texel)
    const softDisc = meta?.isHyperbolicDisc && srcName === 'fluid-h' && childActive && childBlend >= 0.9
      && !flowFits && centerSimPpt > COARSE_FLOW_PX && !meta.zooming && !meta.sliding && !meta.blurActive
      && !(meta.flowPx > 0.25) && !motionSoft
      && st.centerSharpness > 0 && st.centerSharpness * larger < 0.05
      && st.edgeSharpness >= 0.05 && st.centerBlurRatio < 2 / 3 && st.imgSharpness * larger < 0.34;
    const centerPixelated = softDisc || softMiddle || (!beside && sides >= 0.05 && ratio > 0 && ratio < centerRatioLimit);
    const nativeFluidSharp = isFluidSrc && physPpt !== null && physPpt <= SHARP_MAX && !physMismatch && !simMismatch;
    const globalSharpnessThreshold = nativeFluidSharp ? 0.34 : ((simMismatch || physMismatch) ? 0.55 : 0.45);
    const lowLap = Number.isFinite(st.lapSharpness) && st.lapSharpness < 0.28 && !(nativeFluidSharp && evenMiddle(0.75));
    const minMeanEdge = (physMismatch || (isSphereSrcNow && simMismatch)) ? 0.022 : 0.05;
    const globalBlurry = st.meanEdge >= minMeanEdge && (st.imgSharpness < globalSharpnessThreshold || lowLap);
    const effUnrefinedPpt = Math.max(
      physPpt !== null ? physPpt : 0,
      (!simRefined && !inkTells && simPpt !== null) ? simPpt : 0,
    );
    const crispSmallPpt = isNative || (physPpt !== null && physPpt <= SHARP_MAX && evenMiddle(0.85) && !simMismatch && !physMismatch);
    const degradedCenterRatio = centerPixelated || (ratio > 0 && ratio < 0.85 && (simMismatch || physMismatch || effUnrefinedPpt > 2.2));
    const unrefinedPixelation = effUnrefinedPpt > 2.2 && globalBlurry;
    const canEmitCenterPixelated = !crispSmallPpt && (degradedCenterRatio || unrefinedPixelation);

    if (!shutterActive && (!meta?.isHyperbolicDisc || softDisc) && !isLightSparseGround && st.lumaStd >= 0.04 && (grade === 'sharp' || simMismatch || physMismatch) && !crispSmallPpt && (centerPixelated || globalBlurry)) {
      centerBlurStreak += 1;
      const fastBlur = (isSphereSrcNow && simMismatch && st.imgSharpness < 0.35) || (physMismatch && st.imgSharpness < 0.30);
      const childBlurMismatch = childActive && (centerPixelated || physMismatch || simMismatch);
      const fluidEmpiricalBlur = isFluidSrc && !meta?.isHyperbolicDisc && ((!simRefined && (physPpt === null || physPpt > SHARP_MAX) && ((centerPixelated && ratio < 0.40) || st.imgSharpness < 0.34)) || (centerPixelated && (softMiddle || ratio < 0.35)));
      if (centerBlurStreak >= (fastBlur ? 2 : 3)) {
        if (simMismatch || physMismatch || childBlurMismatch) {
          empiricalBlurGrade = ((centerPixelated && ratio < 0.35) || (Number.isFinite(st.lapSharpness) && st.lapSharpness < 0.18) || st.imgSharpness < 0.32) ? 'blurry' : 'soft';
        } else if (fluidEmpiricalBlur) {
          empiricalBlurGrade = (st.imgSharpness < 0.26 || ratio < 0.32) ? 'blurry' : 'soft';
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
      if ((meta?.isHyperbolicDisc || crispSmallPpt || (!centerPixelated && (simRefined || !globalBlurry))) && st.lumaStd >= 0.04 && uhpTopBlurStreak < 3) empiricalBlurGrade = null;
    }

    if (uhpTopBlurStreak >= 3 && (GRADE_RANK[empiricalBlurGrade] || 0) < GRADE_RANK.soft) empiricalBlurGrade = 'soft';
    // (a seam through the middle is where a painter of the Pattern joins two halves of a picture. The Surface's is painted whole, and what lies across its middle is the figure: the white cuffs of 2222 cut in
    // two were told as such a seam, Thu 24 Dec 2026. Nor has a print that is worked out at every pixel two halves: what lies there is a mirror of the surface, with another colour beyond it)
    if (!isLightSparseGround && srcOut !== 'surface' && !ownFilm(srcName) && st.seamScore >= 0.15) { if (++seamStreak >= 2) recordAnomaly('center-seam', { t: nowT, seamScore: +st.seamScore.toFixed(3), source: srcOut }); }
    else seamStreak = 0;

    if ((meta?.isCircularOrRosette || onDisc(meta)) && !meta?.isDeep && discInside(meta) && nowT >= suppressUntil && Number.isFinite(st.borderFgFrac) && st.borderFgFrac > 0.08 && st.flatFrac > 0.65) {
      recordAnomaly('border-stray-ink', { t: nowT, borderFgFrac: +st.borderFgFrac.toFixed(3), flatFrac: +st.flatFrac.toFixed(3), source: srcOut });
    }
  }

  /** The Clocks' picture passing into the pane's shutter or out of it (see compareLooks). */
  const clocksShutterTurn = (srcName, from, to) => usesScrollLayout(srcName) && from !== to && (from === '2d-blur' || to === '2d-blur');

  // What is a step of the picture, and what only its motion? Until Thu 24 Dec 2026 a look was held against the one before
  // it, seven pictures ago in the Pattern and eleven on the Surface, by the limits of a picture at rest, or by limits half
  // as wide again where the page said that it moved. His devices counted 2,133 pops on Sat 19 Dec. Of thirty tried again
  // picture by picture, one was a step: the others were what seven pictures of one motion add up to, and steps of one
  // picture went by uncounted (his ask of Wed 23 Dec 2026, 22:53: "go through the telemetry and look at the hitches and
  // pops"). Now the motion is measured and not guessed. A motion goes on: what it changes in one picture it changes by about as
  // much in the pictures beside it. So of two pictures next to each other each measure counts as far as its change stands out
  // of the changes on both sides (outOfMotion), and over a gap as far as it goes beyond what they add up to (explainedByMotion);
  // and that is judged by the limits of a picture at rest. A pair of looks at a picture that goes on waits until the looks after
  // it are there.
  function evaluateAppearancePop(st, nowT, meta = null, opts = {}) {
    // (a look at the whole pane and one at the disc in it measure two things)
    const last = looks[looks.length - 1], before = last?.meta;
    if (last && (!discMaskOf(before) !== !discMaskOf(meta) ? endsWithin(before) || endsWithin(meta) : !last.whole !== !st.whole && (isAside(before) || isAside(meta)))) looks.length = 0;
    const was = looks[looks.length - 1], srcName = String(opts?.source || source || ''), isFluid = srcName.startsWith('fluid');
    const stepPx = Number.isFinite(meta?.stepPx) ? meta.stepPx : (Number.isFinite(meta?.speedPx) ? meta.speedPx : 0);
    const renderPath = String(meta?.renderPath || ''), hint = String(meta?.causeHint || '');
    const turned = Boolean(renderPath && was?.renderPath && renderPath !== was.renderPath);
    const lodOrZoomSnap = Boolean(meta?.lodChanged || meta?.zoomSettled || hint === 'lod-switch' || hint === 'quality-switch');
    const known = turned || lodOrZoomSnap || Boolean(meta?.restSnap || meta?.motionOnset || meta?.blurChanged || meta?.drsChanged
      || (isFluid ? hint && hint !== 'visual-jump' : QUALITY_HINT_RE.test(hint)));
    // (a print that moves by itself while the picture stands, and is not looked at then: the Clocks' scrolls fill and
    // empty, so a look taken seconds ago shows other scrolls full. Like a fluid's, such a look is no measure of a pop.)
    const self = (isFluid && !meta?.paused) || srcName === 'clocks' || ownFilm(srcName) || srcName === 'draw' || Boolean(meta?.alive);
    const going = Boolean(meta?.moving || meta?.sliding || meta?.zooming || stepPx > 0);
    // How many pictures the pane drew from that look to this one: what the two panes' own count says, or else the time.
    const ms = was ? nowT - was.t : 0, n = meta?.picture;
    const pictures = n > was?.meta?.picture ? n - was.meta.picture : Math.max(1, Math.round(ms / PICTURE_MS));
    // (over a gap the picture went on at about the mean of the two paces it was seen at. How far what lies open flat has gone meanwhile its stage says: the open tile sets out slowly for home and comes there slowly, and of its two
    // looks, 100 px apart, the meter thought that they were of one place)
    const between = meta?.gonePx - was?.meta?.gonePx, px = between >= 0 ? between : pictures > 1 ? 0.5 * (stepPx + was.speedPx) * pictures : stepPx;
    // (a picture that is still coming, as the Waves' field forms, is compared with none: what it was in the look before is no picture that it went on from)
    const unsettled = nowT < suppressUntil || Boolean(meta?.coming);
    looks.push({
      ...st, t: nowT, unsettled, srcName, renderPath, meta, speedPx: stepPx, openPx: meta?.openPx ?? stepPx, ppt: meta?.ppt ?? ppt, turned, lodOrZoomSnap, known, self, going,
      ms, pictures, px, shown: meta?.pair?.ms, moved: ms > 0 && (going || self || was.going), fineToo: !opts.skipZoomPop,
      nearZoom: nowT - lastZoomAt <= 450, inked: was?.meta?.inkLaid !== meta?.inkLaid,
      part: partOf(meta?.discMask),
      // (a look at a view that was still being made is no measure either, where the pane drew others since that nobody looked at. The Clocks,
      // which stand and still go on, are looked at every half second, and what they do in that time their looks tell. Of a flow that is
      // looked at in every picture only those next to each other do: far in a zoom its light goes by a tenth of white in eight)
      judged: !(ms > 0) || unsettled || (was.unsettled && n > was.meta?.picture + 1)
        || (srcName === 'clocks' ? ms > 600 : isFluid && n > 0 ? pictures > 2 : ms > 250 && (isFluid || srcName === 'draw' || Boolean(meta?.alive))),
    });
    if (looks.length > LOOKS_KEPT) looks.shift();
    judgeLooks(nowT);
  }

  /** Judge every pair of looks that has what it waits for, in the order of the pictures. */
  function judgeLooks(now) {
    judgeChanges(now);
    for (let i = 1; i < looks.length; i++) {
      const l = looks[i];
      if (l.judged) continue;
      if (l.moved && (l.going || l.self) && looks.length - 1 - i < LOOKS_AFTER && now - l.t < LOOK_WAITS_MS
        && !looks.some((x, j) => j > i && !x.going && !x.self)) return;
      l.judged = true;
      if (!l.inked) fineStep(i);
      compareLooks(i);
    }
  }

  /** Is this look the next picture of a motion, after the look before it? */
  const nextTo = (l) => Boolean(l?.moved && l.pictures <= 2);

  /** How much less a step is believed of a picture that goes so far that it has little to do with the one before it. */
  const farther = (px) => 1 + Math.max(0, px - FAR_PX) / FAR_PX;

  /** What the motion leaves unexplained of a change `d` of the measure kx (or of kx and ky together) at look `i`. */
  function unexplained(i, d, kx, ky = null) {
    const l = looks[i];
    if (!l.moved || !d) return d;
    const out = outOfMotion(looks, i, EVEN_SPARE, kx, ky);
    if (out !== null) return Math.sign(d) * out / farther(l.px);
    const motion = explainedByMotion(looks, i, kx, ky);
    // (over a gap, and where no pair of pictures beside it tells of the motion, this much is known: the further the picture went, the
    // more it may have changed. Of 24,000 pairs of pictures 99 in 100 kept to that. Where one pair alone tells, half of it is known.
    // How far it went nobody says where it moves by itself, by a slider or on Unfold's way: with no pair beside it either, such a one
    // is not judged)
    if (motion === null && !l.known && (l.self || (l.going && l.px < 1))) return 0;
    const unsure = motion === null || !nextTo(l) ? 1 : nextTo(looks[i - 1]) && nextTo(looks[i + 1]) ? 0 : 0.5;
    return Math.sign(d) * Math.max(0, Math.abs(d) - MOTION_SPARE * (motion ?? 0)) / Math.max(farther(l.px), (1 + l.px / 60) ** unsure);
  }

  /**
   * The same of a peak, which is the light of the ten brightest of a rim's three hundred pixels: as the figures pass over them, it
   * jumps, and falls back in the next picture. So of a picture that goes further than a figure's edge it counts as far as the look
   * after holds it, and the look before had none of it.
   */
  function unexplainedPeak(i, k) {
    const d = unexplained(i, looks[i][k] - looks[i - 1][k], k), s = Math.sign(d), next = looks[i + 1], before = looks[i - 2];
    if (!looks[i].moved || looks[i].px < 8) return d;
    return s * Math.max(0, Math.min(s * d, next ? s * (next[k] - looks[i - 1][k]) : Infinity, before ? s * (looks[i][k] - before[k]) : Infinity));
  }

  /**
   * What part of a measure the shutter may have changed at look `i`, that went at another pace than the look before it (see SHUTTER). (Of what lies open flat its stage says how far it went while the shutter was open: for one step as a
   * hand sets out, and then for two, at one pace. On a phone that was a step of the light at every third start, Fri 25 Dec 2026)
   */
  const byShutter = (i) => Math.min(SHUTTER_MOST, SHUTTER * Math.abs(Math.log((looks[i].openPx + SHUTTER_FROM_PX) / (looks[i - 1].openPx + SHUTTER_FROM_PX))))
    * (looks[i].srcName === 'surface' && !looks[i].meta?.flat ? OF_SURFACE : 1);

  /**
   * What part of it the pane's edge may have, where a hand takes a picture along that hangs out of the pane: as much as came into it or left it since the look before. (A picture that comes back in from a strip of
   * 48 px shows other jets with each step.)
   */
  function byEdge(i) {
    const now = looks[i], was = looks[i - 1];
    if (!now.part || !was.part || now.meta.discMask[0] !== was.meta.discMask[0]) return 0;
    return 1 - Math.min(now.part.covers, was.part.covers) / Math.max(now.part.covers, was.part.covers, 1e-6);
  }

  /**
   * What the shutter and the pane's edge leave of a change `d` of the measure kx (or of kx and ky together) at look `i`. The mean light a longer blur
   * only raises: a picture that sets out and is darker has lost light.
   */
  function unblurred(i, d, kx, ky = null) {
    const l = looks[i], was = looks[i - 1], of = (x) => (ky ? Math.hypot(x[kx], x[ky]) : Math.abs(x[kx]));
    const edge = byEdge(i), shutter = kx === 'lumaMean' && d * (l.openPx - was.openPx) < 0 ? 0 : byShutter(i);
    if (!d || !(edge + shutter)) return d;
    return Math.sign(d) * Math.max(0, Math.abs(d) - (edge + shutter) * Math.max(of(l), of(was)));
  }

  /** The fine detail of a picture that is zoomed, or was a moment ago: did it come or go at once? */
  function fineStep(i) {
    const st = looks[i], was = looks[i - 1], meta = st.meta, hint = String(meta?.causeHint || '');
    // (the Clocks' picture is drawn one way only, and the one switch it knows is its shutter coming on or going
    // off: for a few looks after it the page still says so, and a step of fine detail in them is the blur finding
    // its length as the hand finds its speed. 3333 at a phone's size, dragged slowly to and fro: the look after each
    // turn of the hand was a quarter softer than the look at it, and was counted at every pass.)
    const shutterSaid = usesScrollLayout(st.srcName) && hint === 'render-path-switch', isHint = QUALITY_HINT_RE.test(hint);
    if (!st.fineToo || clocksShutterTurn(st.srcName, was.renderPath, st.renderPath) || !(meta?.zooming || (isHint && !shutterSaid) || st.nearZoom)) return;
    const d = unblurred(i, unexplained(i, st.meanFine - was.meanFine, 'meanFine'), 'meanFine'), relStep = Math.abs(d) / Math.max(0.035, was.meanFine);
    if (!(Math.abs(d) >= 0.016 && relStep >= 0.14)) return;
    const score = Math.min(1.5, relStep * 0.85), kind = isHint ? hint : (d > 0 ? 'zoom-sharpen-pop' : 'zoom-blur-pop');
    const fields = {
      dL: Math.abs(st.lumaMean - was.lumaMean), dHF: Math.abs(st.meanEdge - was.meanEdge), dFine: Math.abs(st.meanFine - was.meanFine),
      dtMs: st.ms, speedPx: Math.max(0, meta?.flowPx ?? st.speedPx), ppt: st.ppt,
    };
    raiseMaxima(score, 0, 0, Math.abs(d));
    if (score >= 0.22) emitOrNearMiss(st.t, kind, score, 0.22, fields, { popExtra: { direction: d > 0 ? 'sharpen' : 'blur' } });
    else pushNearMiss({ t: st.t, kind: d > 0 ? 'zoom-sharpen-pop' : 'zoom-blur-pop', score, thresh: 0.22, ...fields, suppressed: false, reason: 'below-threshold' });
  }

  /** How much the sixteenth of the picture that changed the most did since the look before, in the next picture of a pane that stands; null of any other pair. */
  function sixteenthStep(j) {
    const now = looks[j], was = looks[j - 1];
    if (!was || !nextTo(now) || now.px >= 0.05 || now.meta?.sliding || now.meta?.zooming || now.meta?.coming || was.meta?.coming || !now.blockRgb || !was.blockRgb) return null;
    let most = 0;
    for (let b = 0; b < now.blockRgb.length; b += 3) most = Math.max(most, Math.hypot(now.blockRgb[b] - was.blockRgb[b], now.blockRgb[b + 1] - was.blockRgb[b + 1], now.blockRgb[b + 2] - was.blockRgb[b + 2]));
    return most;
  }
  /**
   * How far a film that is worked out at every pixel leaps at look `i`. Rings that are a third of a round further on all at once are as light, as full and as coloured as they were, and none of the measures of the whole picture says a
   * word. So each sixteenth of it is held against itself, and what the pair beside it changed is the film's own way (over as long a time: a picture that came late shows more of it).
   */
  function filmLeap(i) {
    const own = sixteenthStep(i), beside = [i - 1, i + 1].map((j) => { const step = sixteenthStep(j); return step === null ? null : step * Math.max(1, looks[i].ms / looks[j].ms); }).filter((step) => step !== null);
    return own === null || !beside.length ? 0 : Math.max(0, own - MOTION_SPARE * Math.max(...beside));
  }

  /** Judge the look `i` by the one before it. */
  function compareLooks(i) {
    const st = looks[i], was = looks[i - 1], { t, meta, srcName, lodOrZoomSnap } = st;
    // (a switch that the page knows of is judged more closely, by the picture just before it alone: over a gap the motion is in it too)
    const known = st.known && st.pictures <= 2, close = st.pictures <= 2;
    const isFluid = srcName.startsWith('fluid'), hintStr = String(meta?.causeHint || '');
    // What the two looks both measured, by how much it changed (0 where either has no measure of it), and what of that is no motion.
    const both = (k) => Number.isFinite(st[k]) && Number.isFinite(was[k]);
    const change = (k) => (both(k) ? st[k] - was[k] : 0), rest = (k) => (both(k) ? unblurred(i, unexplained(i, change(k), k), k) : 0);
    const samePace = byShutter(i) < 0.2;
    const dBgL = change('bgLuma'), dL = change('lumaMean'), dRg = change('rgMean'), dYb = change('ybMean');
    let blkColorDelta = 0, blkChromaDelta = 0;
    if (st.blockRgb && was.blockRgb && st.blockChroma && was.blockChroma) {
      for (let b = 0; b < 16; b++) {
        const o3 = b * 3, o2 = b * 2;
        blkColorDelta = Math.max(blkColorDelta, Math.hypot(st.blockRgb[o3] - was.blockRgb[o3], st.blockRgb[o3 + 1] - was.blockRgb[o3 + 1], st.blockRgb[o3 + 2] - was.blockRgb[o3 + 2]));
        blkChromaDelta = Math.max(blkChromaDelta, Math.hypot(st.blockChroma[o2] - was.blockChroma[o2], st.blockChroma[o2 + 1] - was.blockChroma[o2 + 1]));
      }
    }
    const hasRim = both('rimLuma') && both('rimContrast');
    const fields = {
      dL, dHF: change('meanEdge'), dFine: change('meanFine'), dFg: change('fgCov'), dInk: change('inkMass'), dSat: change('satMean'),
      dOpp: Math.hypot(dRg, dYb), blkColorDelta, dRimL: hasRim ? change('rimLuma') : 0, dRimSat: hasRim ? change('rimSat') : 0,
      dRimC: hasRim ? change('rimContrast') : 0, dOuterRimC: change('outerRimContrast'), dtMs: st.ms, speedPx: st.speedPx, ppt: st.ppt,
    };
    const lastPopOfEither = () => (lastAppPop ? Math.max(lastAppPop.t, lastPopAt) : lastPopAt);

    let best = null, bestNear = null, uncertainThickness = null;
    const consider = (kind, score, thresh, d) => {
      const ratio = thresh > 0 ? score / thresh : 0, cand = { kind, score, thresh, ratio, sign: d >= 0 ? 1 : -1 };
      // Between sparse looks at expanding Ripples, many pixels can cross the
      // foreground cutoff together. The estimated ground can also step as a
      // ring crosses its percentile. Neither alone shows that a line jumped.
      // Keep the observation, and still judge every other channel. Adjacent
      // pictures, camera motion and known quality changes keep the direct test.
      // The Waves fill the pane with soft slopes that go on between two looks
      // in the same way, and are held to the same. (The two words of the
      // reason are the telemetry's, of either.)
      if (kind === 'thickness-pop' && ratio >= 1 && ownFilm(srcName) && st.ms >= 50 && both('inkMass')
        && !known && !meta?.zooming && !meta?.sliding && st.speedPx === 0 && (st.lumaMean < 0.5) === (was.lumaMean < 0.5)) {
        const reason = Math.abs(fields.dInk) <= Math.abs(dBgL) ? 'waves-background-shift'
          : Math.abs(fields.dInk) < MIN_INK_STEP ? 'waves-coverage-only' : null;
        if (reason) { uncertainThickness = { kind, score, thresh, reason }; return; }
      }
      if (!bestNear || ratio > bestNear.ratio) bestNear = cand;
      if (ratio >= 1 && (!best || ratio > best.ratio)) best = cand;
    };
    // How far a change of `d` goes past both of its limits: `abs` by itself, and `rel` beside what it was (`floor` at least).
    const past = (d, abs, floor, before, rel) => Math.min(Math.abs(d) / abs, (Math.abs(d) / Math.max(floor, before)) / rel);
    const considerChange = (kind, times, rel, d) => consider(kind, times * rel, rel, d);

    // (what lies open flat, and has gone on over a gap: the pane shows another place of it by now, and may have more of one piece in it, or none)
    const elsewhere = st.pictures > 2 && meta?.gonePx >= 0 && st.px > ONE_PLACE_PX;
    // (a picture may also run out by its motion, as the Commas do that are zoomed until their ground fills the pane)
    const ranOut = (st.pictures > 2 && st.going && MOTION_SPARE * (explainedByMotion(looks, i, 'lumaStd') ?? 0) >= was.lumaStd - st.lumaStd) || meta?.onePiece || elsewhere || (isFluid && st.going && st.px > FAR_PX);
    const abruptBlankPop = was.lumaStd >= 0.05 && st.lumaStd < 0.015 && !ranOut && !(was.inkMass < MIN_INK_STEP) && (!isFluid || !meta?.zooming)
      && (st.blackFrac >= 0.88 || (st.flatFrac >= 0.96 && (st.lumaMean < 0.04 || st.lumaMean > 0.96)) || (st.lumaMean < 0.02 && was.lumaMean >= 0.08));
    const partialBlankPop = !onDisc(meta) && !meta?.isDeep && !isAside(meta) && !meta?.onePiece && !elsewhere && both('botBlackFrac') && was.botBlackFrac < 0.45 && st.botBlackFrac >= 0.88;

    // (the Clocks and the Scrolls stand on the stage's own ground, which must hold the same black or white while the pane's
    // shutter is on and as it comes on and goes off: n-1212-194952, "*532's black areas get blacker while moving")
    const shutterOn = usesScrollLayout(srcName) && [was.renderPath, st.renderPath].some((p) => p === '2d-blur' || p === 'clocks-ball-gl');
    const groundStep = shutterOn && was.bgSure && st.bgSure && (st.lumaMean < 0.5) === (was.lumaMean < 0.5)
      ? Math.abs(dBgL) - MOTION_SPARE * (explainedByMotion(looks, i, 'bgLuma') ?? 0) : 0;

    if (abruptBlankPop) best = { kind: 'blank-pop', score: 1.0, thresh: 0.5, ratio: 2.0, sign: -1 };
    else if (partialBlankPop) best = { kind: 'partial-blank-pop', score: st.botBlackFrac, thresh: 0.88, ratio: st.botBlackFrac / 0.88, sign: -1 };
    // (where the pencil's ink came in between the two it explains whatever changed, but a picture that is gone)
    else if (st.inked || (was.lumaStd < 0.015 && st.lumaStd < 0.015 && was.lumaMean < 0.05 && st.lumaMean < 0.05)) return;
    else if (groundStep >= 0.012) {
      raiseMaxima(groundStep, groundStep);
      emitOrNearMiss(t, 'luma-pop', groundStep, 0.012, { ...fields, dBgL }, {
        refT: lastPopOfEither(), refWindow: 40,
        popExtra: { channel: 'ground-luma', direction: dBgL >= 0 ? 'restore' : 'drop', flicker: false, renderPathFrom: was.renderPath, renderPathTo: st.renderPath },
      });
      return;
    } else {
      const rL = rest('lumaMean'), rFg = rest('fgCov'), rSat = rest('satMean');
      // (the Clocks are small figures apart from one another: when the pane's shutter comes on or goes off, they cover more of
      // the picture or less, and are softer or sharper, as a blur must make them. Their light and colour it leaves as they were)
      const shutterTurn = clocksShutterTurn(srcName, was.renderPath, st.renderPath);
      if (!isFluid && !shutterTurn && !(elsewhere && meta.onePiece) && (both('fgCov') || both('inkMass'))) {
        const denseFullBleed = srcName === 'pebbles' || ((was.fgCov ?? 0) >= 0.85 && (st.fgCov ?? 0) >= 0.85);
        if (!denseFullBleed || (Math.abs(rFg) >= 0.12 && Math.abs(rSat) >= 0.04)) {
          const minRelFg = close ? 0.14 : 0.16, minRelInk = close ? 0.18 : 0.24, dInk = rest('inkMass');
          // (what is lit is told from the ground, and where the two are about as many the meter takes now the one for the ground and
          // now the other: then the picture has not changed)
          const byFg = both('fgCov') && (Math.abs(dBgL) <= 0.02 || Math.abs(dL) >= 0.5 * Math.abs(dBgL)) ? past(rFg, close ? 0.055 : 0.065, 0.15, was.fgCov, minRelFg) : 0;
          const byInk = (both('inkMass') && Math.abs(dBgL) <= 0.04 && (Math.min(was.fgCov ?? 1, st.fgCov ?? 1) < 0.25 || Math.abs(dL) >= 0.008))
            ? past(dInk, close ? 0.008 : MIN_INK_STEP, 0.015, was.inkMass, minRelInk) : 0;
          if (byInk > byFg) considerChange('thickness-pop', byInk, minRelInk, dInk);
          else if (both('fgCov')) considerChange('thickness-pop', byFg, minRelFg, rFg);
        }
      }

      if (!isFluid && (both('satMean') || both('rgMean'))) {
        const minRelSat = close ? 0.15 : 0.18, minOpp = close ? 0.022 : 0.032, minBlk = known ? 0.06 : 0.095;
        const bySat = both('satMean') ? past(rSat, close ? 0.020 : 0.024, 0.06, was.satMean, minRelSat) : 0;
        const dOpp = both('rgMean') && both('ybMean') ? unblurred(i, unexplained(i, fields.dOpp, 'rgMean', 'ybMean'), 'rgMean', 'ybMean') : 0, byOpp = dOpp / minOpp;
        // (a block of the picture is told apart from its motion only where there is none)
        const stands = !st.moved || (samePace && meta?.stepPx < 0.05 && !st.self && !meta.sliding && !meta.zooming && !(meta.gonePx >= 0 && st.px > ONE_PLACE_PX));
        const byBlk = stands && blkColorDelta >= minBlk ? blkChromaDelta / minBlk : 0;
        const signC = fields.dSat !== 0 ? fields.dSat : dRg + dYb;
        if (byBlk >= bySat && byBlk >= byOpp && byBlk > 0) consider('chroma-pop', blkChromaDelta, minBlk, signC);
        else if (byOpp > bySat) consider('chroma-pop', dOpp, minOpp, signC);
        else if (both('satMean')) considerChange('chroma-pop', bySat, minRelSat, rSat);
      }

      const brightEnough = (k) => both(k) && Math.max(st[k], was[k]) >= 0.20, hasOuterRim = both('outerRimContrast');
      if (onDisc(meta) && discInside(meta) && hasRim && !meta?.zooming && !shutterTurn
        && (Math.max(st.rimContrast, was.rimContrast) >= 0.03 || (hasOuterRim && Math.max(st.outerRimContrast, was.outerRimContrast) >= 0.03) || brightEnough('outerRimPeakLuma'))) {
        const minRSat = close ? 0.15 : 0.20, minRC = close ? 0.15 : 0.18, minROut = close ? 0.14 : 0.18;
        const dRimSat = rest('rimSat'), dRimC = rest('rimContrast'), dOuterC = rest('outerRimContrast');
        const byRimSat = past(dRimSat, 0.022, 0.05, was.rimSat, minRSat);
        const byRimC = Math.min(past(dRimC, 0.018, 0.05, was.rimContrast, minRC), Math.max(Math.abs(rest('rimLuma')) / 0.015, Math.abs(rest('rimCov')) / 0.06));
        const byOuterC = hasOuterRim ? Math.min(past(dOuterC, close ? 0.015 : 0.018, 0.04, was.outerRimContrast, minROut), Math.max(Math.abs(rest('outerRimLuma')) / 0.012, Math.abs(rest('outerRimSat')) / 0.018)) : 0;
        const pausedFluid = isFluid && Boolean(meta?.paused), minPeak = pausedFluid ? 0.08 : 0.22, absPeakMin = pausedFluid ? 0.045 : 0.08;
        const byPeak = (k) => (!st.self && brightEnough(k) ? past(unblurred(i, unexplainedPeak(i, k), k), absPeakMin, 0.20, was[k], minPeak) : 0);
        const byRimPeak = byPeak('rimPeakLuma'), byOuterPeak = byPeak('outerRimPeakLuma'), most = Math.max(byRimSat, byRimC, byOuterC, byRimPeak, byOuterPeak);
        if (most === byOuterPeak && most > 0) considerChange('rim-intensity-pop', most, minPeak, change('outerRimPeakLuma'));
        else if (most === byRimPeak && most > 0) considerChange('rim-intensity-pop', most, minPeak, change('rimPeakLuma'));
        else if (most === byOuterC) considerChange('rim-intensity-pop', most, minROut, dOuterC);
        else if (most === byRimSat) considerChange('rim-intensity-pop', most, minRSat, dRimSat);
        else considerChange('rim-intensity-pop', most, minRC, dRimC);
      }

      const dContrast = change('lumaContrast'), hasAux = Math.abs(rFg) >= 0.05 || Math.abs(rSat) >= 0.02 || known, minL = hasAux ? 0.026 : 0.045;
      // (the finer measure is for a pair whose motion its neighbours tell. The Jets are looked at in pairs that stand alone)
      const told = !st.moved || nextTo(looks[i - 1]) || nextTo(looks[i + 1]);
      const byLuma = close ? Math.abs(rL) / (told ? Math.min(0.026, Math.max(LEAST_LIGHT, LIGHT_STEP * was.lumaMean)) : 0.026) : hasAux ? Math.abs(rL) / 0.026 : Math.max(Math.abs(rL) / 0.045, Math.min(Math.abs(rL) / 0.026, Math.max(Math.abs(rFg) / 0.05, Math.abs(rSat) / 0.02)));
      considerChange('luma-pop', byLuma, minL, Math.abs(dContrast) >= 0.015 ? dContrast : dL);

      if (!isFluid && !shutterTurn) {
        const dFine = rest('meanFine'), fineAbsMin = lodOrZoomSnap ? 0.018 : 0.028, fineRelMin = lodOrZoomSnap ? 0.16 : 0.22;
        const byFine = Math.min(past(dFine, fineAbsMin, 0.035, was.meanFine, fineRelMin), (known || meta?.zooming) ? Infinity : Math.max(Math.abs(rL) / 0.02, Math.abs(rSat) / 0.018));
        considerChange('sharpness-pop', byFine, fineRelMin, dFine);
      }

      // (which way the lines of a small picture go hangs on where it lies on the grid of a look, as it goes along over that)
      const tiny = st.part !== null && st.part.covers < 0.1;
      if (!isFluid && !shutterTurn && samePace && !tiny && both('diagAniso') && both('hvAniso')) {
        const dDiag = rest('diagAniso'), dHv = rest('hvAniso'), d = Math.abs(dDiag) >= Math.abs(dHv) ? dDiag : dHv;
        considerChange('structure-pop', Math.min(Math.abs(d) / 0.24, Math.max(st.meanEdge, was.meanEdge) / 0.04), 0.24, d);
      }
      if (ownFilm(srcName)) { const leap = filmLeap(i); consider('structure-pop', leap, FILM_LEAP, leap); }
    }

    if (uncertainThickness) pushNearMiss({ t, ...uncertainThickness, ...fields, suppressed: true });

    if (best) {
      const sign = best.sign, isOpposite = lastAppPop !== null && sign === -lastAppPop.sign;
      raiseMaxima(best.score, Math.abs(dL), Math.abs(fields.dHF), Math.abs(fields.dFine));
      const dtLastPop = lastAppPop ? t - lastAppPop.t : Infinity;
      const prevRevs = lastAppPop?.recentReversals ? lastAppPop.recentReversals.filter((rt) => t - rt <= 800) : [];
      if (isOpposite && dtLastPop <= 800) prevRevs.push(t);
      const flicker = Boolean((isOpposite && dtLastPop <= 320 && !meta?.restSnap) || prevRevs.length >= 2);
      const explicitSwitchKind = (hintStr === 'drs-snap' || hintStr === 'lod-switch' || hintStr === 'quality-switch') ? hintStr : (meta?.lodChanged ? 'lod-switch' : (meta?.zoomSettled ? 'quality-switch' : ''));
      const popKind = (flicker && st.going && !meta?.restSnap) ? 'flicker-pop' : (explicitSwitchKind || best.kind);
      const emitted = emitOrNearMiss(t, popKind, best.score, best.thresh, fields, {
        refT: lastPopOfEither(),
        refWindow: isOpposite ? 40 : REFRACTORY_MS,
        popExtra: { channel: best.kind, direction: sign >= 0 ? 'restore' : 'drop', flicker, renderPathFrom: was.renderPath, renderPathTo: st.renderPath },
      });
      if (emitted) lastAppPop = { t, channel: best.kind, sign, recentReversals: prevRevs };
    } else if (bestNear && bestNear.ratio >= 0.65) {
      raiseMaxima(bestNear.score);
      pushNearMiss({ t, kind: bestNear.kind, score: bestNear.score, thresh: bestNear.thresh, ...fields, suppressed: false, reason: 'below-threshold' });
    }
  }

  function applySpatialSnapshot(st, nowT, meta = null, opts = {}) {
    // (a phone's look at a pair of pictures is for a step of the light alone: how sharp the picture is it says by the looks that it makes now and then)
    if (meta?.beside) return evaluateAppearancePop(st, nowT, meta, opts);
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

    evaluateAppearancePop(st, nowT, meta, opts);
    // (what these find must last for some looks, and each of their counts was set for looks a tenth of a second apart, not for a
    // look at every picture)
    if (meta?.picture && Math.abs(nowT - lastLookedThrough) < LOOK_THROUGH_MS) return;
    lastLookedThrough = nowT;
    evaluateVisualAnomalies(st, nowT, opts, meta);
  }

  function ingestSpatialStatsBytes(buf, nowT, meta = null) {
    const dm = discMaskOf(meta), own = sixteenthsOf(meta?.discMask);
    // (WebGL counts from the foot)
    const [left, top] = middleOf(meta?.discMask), foot = 1 - top;
    const fromCentre = (bx, by) => Math.hypot(((bx + 0.5) / 4 - left) / dm[0], ((by + 0.5) / 4 - foot) / dm[1]);
    // (of a picture that stands aside: no farther from its middle than the four in the middle of the canvas are from that)
    const isHeart = (bx, by) => Math.abs((bx + 0.5) / 4 - left) < 0.25 && Math.abs((by + 0.5) / 4 - foot) < 0.25;
    const calc = (useMask) => {
      let sumW = 0, sumL = 0, sumL2 = 0, sumE = 0, sumF = 0, sumFlat = 0, blackW = 0, whiteW = 0, innerFine = 0, innerW = 0, outerFine = 0, outerW = 0;
      const fine = new Float32Array(16), coarse = new Float32Array(16), flat = new Float32Array(16), weight = new Float32Array(16);
      for (let i = 0; i < 16; i++) {
        const bx = i & 3, by = i >> 2;
        let w = own ? own.counts[i] : 1;
        if (useMask && dm && !own) {
          const q = fromCentre(bx, by);
          if (q >= 1.04) continue;
          if (q > 0.72) { const t = (1.04 - q) / 0.32; w = t * t * (3 - 2 * t); }
        }
        if (!w) continue;
        const o = i * 4, l = buf[o] / 255, e = buf[o + 1] / 255, f = buf[o + 2] / 255, fl = buf[o + 3] / 255;
        sumW += w; sumL += l * w; sumL2 += l * l * w; sumE += e * w; sumF += f * w; sumFlat += fl * w;
        fine[i] = f; coarse[i] = e; flat[i] = fl; weight[i] = w;
        if (l < 0.03 && e < 0.015) blackW += w;
        if (l > 0.88 && f < 0.03) whiteW += w;
        if (isAside(meta) ? isHeart(bx, by) : (bx === 1 || bx === 2) && (by === 1 || by === 2)) { innerFine += f * w; innerW += w; }
        else { outerFine += f * w; outerW += w; }
      }
      return { sumW, sumL, sumL2, sumE, sumF, sumFlat, blackW, whiteW, innerFine, innerW, outerFine, outerW, fine, coarse, flat, weight };
    };
    let s = calc(true);
    const whole = own ? !own.disc : !!dm && s.sumW < 0.5;            // (its disc is so small that the canvas is looked at)
    if (whole && !own) s = calc(false);
    // (hardly a sixteenth of the canvas has the middle of one of the picture's own: no look either)
    if (own && s.sumW < 0.1) { dropLooks(); return; }
    const denom = Math.max(1e-6, s.sumW), meanL = s.sumL / denom, meanE = s.sumE / denom, meanF = s.sumF / denom;
    // (a picture that was moved, and is hardly larger than its middle, has no outside: as in its usual place, where the four in the middle have all of it. Told by the canvas's sixteenths alone, a small one that lay across
    // more of them had one now and then, of its rim: five turns of the Jets on Riemann's sphere at 0.6 of its size were called blurred in their middle four times in eight slow drags with Alt, Sun 27 Dec 2026)
    const small = isAside(meta) && (s.outerW < 0.1 * s.sumW || (!!own?.disc && own.outside < 0.1)), cSharp = small ? meanF : meanOr(s.innerFine, s.innerW, meanF), eSharp = small ? meanF : meanOr(s.outerFine, s.outerW, meanF);
    // (Poincaré's disc and the ball have a rule of their own for their middle, and a picture that was moved in its pane has that elsewhere. evenSides counts from the top)
    const held = !isAside(meta) && (source === 'fluid-h' ? !meta?.isHyperbolicDisc : source === 'fluid-e' && !dm);
    const beside = held ? besideMiddle(s.fine, s.coarse, s.flat, s.weight, meta?.evenSides && meta.evenSides.map((_, i) => meta.evenSides[i ^ 12])) : null;
    let rimLumaSum = 0, rimEdgeSum = 0, rimFineSum = 0, rimCnt = 0, coreLumaSum = 0, coreCnt = 0, topFineSum = 0, topCnt = 0, botFineSum = 0, botCnt = 0;
    const blkLumas = [];
    for (let i = 0; i < 16; i++) {
      const bx = i & 3, by = i >> 2, o = i * 4, l = buf[o] / 255, e = buf[o + 1] / 255, f = buf[o + 2] / 255;
      const q = dm ? fromCentre(bx, by) : 0;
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
    const rimLumaVal = meanOr(rimLumaSum, rimCnt, meanL), topSharpVal = meanOr(topFineSum, topCnt, meanF), botSharpVal = meanOr(botFineSum, botCnt, meanF);
    applySpatialSnapshot({
      lumaMean: meanL, lumaStd: Math.sqrt(Math.max(0, s.sumL2 / denom - meanL * meanL) + 0.25 * meanE * meanE),
      blackFrac: s.blackW / denom, whiteFrac: s.whiteW / denom, flatFrac: s.sumFlat / denom,
      meanEdge: meanE, meanFine: meanF, imgSharpness: meanF / Math.max(0.015, meanE),
      centerSharpness: cSharp, edgeSharpness: eSharp, centerBlurRatio: cSharp / Math.max(0.015, eSharp), beside, seamScore: 0,
      bgLuma: bgLumaVal, rimLuma: rimLumaVal, rimEdge: meanOr(rimEdgeSum, rimCnt, meanE), rimFine: meanOr(rimFineSum, rimCnt, meanF),
      rimContrast: Math.abs(rimLumaVal - bgLumaVal), coreLuma: meanOr(coreLumaSum, coreCnt, meanL),
      topSharpness: topSharpVal, botSharpness: botSharpVal, topBlurRatio: topSharpVal / Math.max(0.015, botSharpVal), whole,
    }, nowT, meta);
  }

  function sampleMetrics({
    ppt: rawPpt = null, worstPpt: rawWorstPpt = null, simPpt: rawSimPpt = null, centerSimPpt: rawCenterSimPpt = null, flowFits: fits = false, canvasUpscale: rawUpscale = 1,
    source: src = '', simRes: sRes = 0, dyeRes: dRes = 0, drsScale: dScale = 1, canvasW: cW = 0, canvasH: cH = 0,
    displayFilter: dFilter = '', bloomLevels: bLevels = 0, childActive: cActive = false, childSpan: cSpan = 0,
    childBlend: cBlend = 0, filamentSharpness: filSharp = null,
    dyeFootprintCssPx: footprint = null, regionPpt: regions = null, uhpFold = null,
  } = {}, exposedStep = 0) {
    exposurePx = Number.isFinite(exposedStep) ? Math.max(0, exposedStep) : 0;
    motionSoft = exposurePx >= (motionSoft ? 2 : 2.5);
    const nextSrc = String(src || '');
    if (nextSrc !== source) dropLooks();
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
    drsScale = positiveOr(dScale, 1);
    canvasW = Math.round(positiveOr(cW, 0));
    canvasH = Math.round(positiveOr(cH, 0));
    displayFilter = String(dFilter || '');
    bloomLevels = Number.isFinite(bLevels) && bLevels >= 0 ? Math.round(bLevels) : 0;
    simPpt = positiveOr(rawSimPpt, null);
    centerSimPpt = positiveOr(rawCenterSimPpt, null);
    flowFits = Boolean(fits);
    canvasUpscale = Number.isFinite(rawUpscale) && rawUpscale >= 1 ? rawUpscale : 1;
    childActive = Boolean(cActive);
    childSpan = Number.isFinite(cSpan) ? cSpan : 0; childBlend = Number.isFinite(cBlend) ? cBlend : 0;
    filamentSharpness = Number.isFinite(filSharp) ? filSharp : null;
    if (Number.isFinite(rawPpt) && rawPpt > 0) {
      const effWorst = Math.max(rawPpt, positiveOr(rawWorstPpt, rawPpt));
      ppt = rawPpt;
      pptEma = pptEma === null ? rawPpt : pptEma + PPT_EMA_ALPHA * (rawPpt - pptEma);
      curWorstPpt = effWorst;
      reportWorstPpt = reportWorstPpt === null ? effWorst : Math.max(reportWorstPpt, effWorst);
      worstPpt = worstPpt === null ? effWorst : Math.max(worstPpt, effWorst);
      better = GRADE_RANK[gradeWithHysteresis(grade, effWorst, false)] < GRADE_RANK[grade] ? better + 1 : 0;
      grade = gradeWithHysteresis(grade, effWorst, hadValidPpt && better < GRADE_HELD);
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
    // (too little of the picture is in its pane: that is no look, and the next one has none before it)
    const isLook = !isSliver(partOf(opts.discMask));
    if (!isLook) dropLooks();
    glPipe.sampleFrame(srcTex, wPx, hPx, isLook ? opts : { ...opts, skipCompare: true, skipStats: true, lookEach: false, cadenceSlot: undefined }, nowT, activeHint);
  }

  function pollReadback(nowT = nowFn(), opts = {}) {
    const popsBefore = pops;
    glPipe.pollReadback(Number.isFinite(nowT) ? nowT : nowFn(), opts);
    return { pending: glPipe.hasPendingReadback(), pboPending: glPipe.hasPendingPbo(), popsDelta: pops - popsBefore, pops };
  }

  function sampleCanvasPixels(rgbaBytes, w, h, opts = {}) {
    if (isSliver(partOf(opts.discMask))) { dropLooks(); return null; }
    const parsed = analyzePixelGrid(rgbaBytes, w, h, { discMask: opts.discMask || null, flipY: Boolean(opts.flipY) });
    if (!parsed) return null;
    readbacks += 1;
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (opts.source) {
      // (and a look at a turning ball's marks alone, on black, disc.js, is compared with its like: beside one at the print the
      // ground went out, a pop where nothing had changed, and whether it was counted hung on when the card was ready)
      const nextSrc = String(opts.source || ''), marksOnly = Boolean(opts.marksOnly);
      if (nextSrc !== source || marksOnly !== ofMarks) { dropLooks(); clearPausedStars(); }
      source = nextSrc; ofMarks = marksOnly;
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
      isHyperbolicDisc: Boolean(opts.isHyperbolicDisc), isUhPlane: Boolean(opts.isUhPlane), isCircularOrRosette: Boolean(opts.isCircularOrRosette), isDeep: Boolean(opts.isDeep),
      discMask: opts.discMask || null, moving: Boolean(opts.moving), paused: Boolean(opts.paused), motionOnset: Boolean(opts.motionOnset), restSnap: Boolean(opts.restSnap),
      blurChanged: Boolean(opts.blurChanged), drsChanged: Boolean(opts.drsChanged), lodChanged, zoomSettled,
      zooming: Boolean(opts.zooming), sliding: Boolean(opts.sliding), alive: Boolean(opts.alive), coming: Boolean(opts.coming), flat: Boolean(opts.flat), gonePx: opts.gonePx, openPx: opts.openPx, onePiece: Boolean(opts.skipBlank),
      blurActive: Boolean(opts.blurActive), renderPath: opts.renderPath ? String(opts.renderPath) : '', causeHint: activeHint,
      drsScale: opts.drsScale, stepPx: opts.stepPx, picture: opts.picture, ppt: opts.ppt !== undefined ? opts.ppt : ppt,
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

  /** Drop what waits for the next look: a hint not yet used, the streaks, and the looks and stars it would be judged by. */
  function dropPendingLooks() {
    canvasGeneration++;
    pendingHint = ''; pendingHintFrames = 0; drsSnaps.reset();
    blankStreak = partialBlankStreak = uhpTopBlurStreak = whiteSwathStreak = centerBlurStreak = seamStreak = 0;
    empiricalBlurGrade = null;
    lastAppPop = null;
    clearPausedStars();
  }
  function dropLooks() { looks.length = changes.length = 0; lastAppPop = null; lastLookedThrough = -Infinity; }

  function suppress(ms = 350, opts = null) {
    if (!opts?.keepGeneratorLine) previousMarks = null;
    const keepBlankWatch = Boolean(opts?.keepBlankWatch), t = nowFn();
    const until = t + Math.max(0, Number.isFinite(ms) ? ms : 350);
    suppressUntil = Math.max(suppressUntil, until);
    if (!opts?.keepGhostMotion) ghosts.suppress(until);
    suppressEpoch += 1; keepBlankWatchActive = keepBlankWatch;
    glPipe.onSuppress(suppressEpoch);
    dropPendingLooks(); dropLooks();
    if (!keepBlankWatch) { prevValidLumaStd = 0; hadValidFrame = false; }
    pictureCadence.suppress(until); cameraCadence.suppress(until);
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

  function reset() {
    previousMarks = null;
    generation += 1;
    // A tap resets the counters on the same picture. Ignore pre-reset
    // fences but keep the downsample as the next comparison's baseline.
    suppressEpoch++;
    glPipe.clearBatch();
    resetReportWindow();
    pops = 0; lastPopAt = -Infinity;
    events.length = 0; nearMisses.length = 0; anomalies.length = 0; lastAnomalyAt.clear();
    anomalyCount = blankFrames = blankProbes = 0;
    dropPendingLooks();
    hadValidFrame = keepBlankWatchActive = false;
    looks.splice(0, spatial.valid ? looks.length - 1 : looks.length);
    changes.length = 0;
    ghosts.reset();
    lastScore = maxScore = maxDL = maxDHF = maxDFine = 0;
    cameraCadence.reset();
  }

  function resetMetrics() {
    previousMarks = null;
    aliasWindow++;
    dropPendingLooks(); dropLooks();
    glPipe.onSuppress(++suppressEpoch);
    // A different chart, print, pane or model has its own settled checks.
    // A recent alert on the old view cannot suppress the first one here.
    lastAnomalyAt.clear();
    reportWorstPpt = null;
    ppt = pptEma = worstPpt = curWorstPpt = simPpt = centerSimPpt = null;
    dyeFootprintCssPx = peakDyeFootprintCssPx = null;
    regionPpt = null; peakRegionPpt = {};
    worstFold = null; middleKept = null; middleSoft = false;
    dyeGrade = 'sharp';
    grade = 'sharp'; hadValidPpt = hadValidFrame = false;
    exposurePx = 0; motionSoft = false;
    prevValidLumaStd = 0;
    resetImageWindow();
    Object.assign(spatial, makeDefaultSpatial());
    ghosts.reset();
    pictureCadence.resetWindow();
  }

  const episodeWorstPpt = () => reportWorstPpt ?? curWorstPpt;

  function get(options) {
    judgeLooks(nowFn());
    const episode = Boolean(options?.episode);
    const reportRegions = episode && Object.keys(peakRegionPpt).length > 0;
    const cadenceSnap = pictureCadence.snapshot(episode);
    return {
      generation, ghostGeneration: ghosts.generation(), ghostSerial: ghosts.serial(),
      pops, popRule, grade: effectiveGrade(), ppt, pptRule, pptEma,
      worstPpt: episode ? episodeWorstPpt() : worstPpt, simPpt, exposurePx, motionSoft,
      ...(dyeFootprintCssPx !== null && { dyeFootprintCssPx }),
      ...(episode && peakDyeFootprintCssPx !== null && { peakDyeFootprintCssPx }),
      ...(regionPpt && (!episode || reportRegions) && { regionPpt: { ...regionPpt } }),
      ...(reportRegions && { peakRegionPpt: { ...peakRegionPpt } }),
      ...(worstFold && { uhpFold: { ...worstFold } }),
      canvasUpscale, simRes, dyeRes, drsScale, canvasW, canvasH, displayFilter, bloomLevels,
      childActive, childSpan, childBlend, filamentSharpness, source, readbacks,
      lastScore, maxScore, maxDL, maxDHF, maxDFine,
      events: events.slice(), nearMisses: nearMisses.slice(), anomalies: anomalies.slice(),
      anomalyCount, blankFrames, blankProbes,
      ...(cutBands && { cutBands: { ...cutBands } }),
      ...checksMade(episode),
      droppedComparisons: glPipe.getDroppedComparisons() - (episode ? reportedDrops : 0),
      ghost: ghosts.report(),
      ...(episode && { imageSamples, ...(imageSamples > 0 && { imageSource }) }),
      spatial: episode && imageSamples === 0 ? makeDefaultSpatial() : { ...spatial },
      dragCadence: cameraCadence.report(),
      ...(cadenceSnap && { cadence: cadenceSnap }),
      lastPopAt, gpuReady: glPipe.isGpuReady(),
    };
  }

    return {
      sampleMetrics, attachGL: (gl, emptyVao, onMoved) => glPipe.attachGL(gl, emptyVao, onMoved), sampleFrame, sampleGhosting: ghosts.sample,
      samplePictureCadence: pictureCadence.sample,
      sampleDye: glPipe.sampleDye, sampleBackbuffer: glPipe.sampleBackbuffer,
      ghostWindowMax: ghosts.windowMax, sampleDragCadence: cameraCadence.sample, sampleCanvasPixels, pollReadback,
      canvasGeneration: () => canvasGeneration,
      generation: () => generation, ghostGeneration: ghosts.generation, ghostSerial: ghosts.serial,
      hasPendingReadback: () => glPipe.hasPendingReadback(), hasPendingPbo: () => glPipe.hasPendingPbo(),
      pboKicks: () => glPipe.getKickCount(),
      // Per-frame queries read the live values. Only a full report needs copies of the histories and spatial metrics.
      readFidelityGrade: note => note(effectiveGrade(), episodeWorstPpt() ?? ppt),
      grade: effectiveGrade, pops: () => { judgeLooks(nowFn()); return pops; }, ppt: () => ppt, drsScale: () => drsScale, hasValidSpatial: () => spatial.valid,
      noteLocalFigurePop: detail => noteVisualFault('local-figure-pop', detail),
      noteLabelJump: detail => noteVisualFault('feature-label-jump', detail),
      observeGeneratorLine,
      noteViewportFault: detail => noteVisualFault('viewport-clip', detail),
      observeSurfaceAlias, observeCutBands,
      noteViewportFit(pane) {
        if (pane === 'pattern') checks.patternViewportFits++;
        if (pane === 'surface') checks.surfaceViewportFits++;
      },
      noteCopyCheck(aligned, eligible) {
        checks.copyChecks++;
        if (!aligned) checks.unalignedChecks++;
        else if (eligible) checks.visibleCopyChecks++;
      },
      noteLayoutCheck(checked) { checks.layoutChecks++; checks.figureChecks += checked; },
      observePausedStarSamples,
      noteTransition, recordAnomaly, suppress, injectPop, reset, resetMetrics, resetReportWindow, resetImageWindow, dispose: () => glPipe.detachGL(), get,
    };
}

const howMany = (n, what) => (n === 1 ? `1 ${what}` : `${n} ${what}s`);

/** Compact visual status for the fidelity mark beside the sync mark. */
export function fidelityMark(st, now = performance.now()) {
  const pops = st && Number.isFinite(st.pops) ? st.pops : 0;
  const lastPopAt = st && typeof st.lastPopAt === 'number' && !Number.isNaN(st.lastPopAt) ? st.lastPopAt : -Infinity;
  const grade = st?.grade || 'sharp', g = st?.ghost && typeof st.ghost === 'object' ? st.ghost : null;
  const ghostScore = Number.isFinite(g?.score) ? g.score : 0, ghostMax = Number.isFinite(g?.maxScore) ? g.maxScore : 0;
  const lastGhostAt = typeof g?.lastGhostAt === 'number' && !Number.isNaN(g.lastGhostAt) ? g.lastGhostAt : (typeof st?.lastGhostAt === 'number' && !Number.isNaN(st.lastGhostAt) ? st.lastGhostAt : -Infinity);
  const ghostGrade = g?.grade || ghostGradeOf(ghostMax);
  const ghostFrames = Number.isFinite(g?.ghostFrames) ? Math.max(0, Math.round(g.ghostFrames)) : (ghostMax >= GHOST_COUNTED ? 1 : 0);
  const hasGhost = ghostFrames > 0, ghostSevere = ghostGrade === 'severe' || ghostMax >= 0.70;
  const cad = st?.cadence && typeof st.cadence === 'object' ? st.cadence : null;
  const cadDrop = Boolean(cad?.cadenceDrop && Number.isFinite(cad?.effectiveFps));
  const cadExtra = cadDrop ? {
    effectiveFps: cad.effectiveFps,
    cadenceText: `${Math.round(cad.effectiveFps)} fps`,
    cadenceTone: cad.effectiveFps <= (cad.displayHz || 60) * 0.42 ? 'bad' : 'warn',
  } : null;
  return {
    popsText: howMany(pops, 'pop'),
    popTone: pops > 0 ? (now - lastPopAt < RECENT_MARK_MS ? 'bad' : 'warn') : 'muted',
    grade, gradeTone: grade === 'blurry' ? 'bad' : grade === 'soft' ? 'warn' : 'muted',
    ghostFrames, ghostText: hasGhost ? howMany(ghostFrames, 'ghost') : '',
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
  const pops = Number.isFinite(st.pops) ? st.pops : 0, popStr = howMany(pops, 'pop');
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
  if (st.ghost && (gFrames > 0 || st.ghost.maxScore >= GHOST_COUNTED)) {
    const countPart = gFrames > 0 ? `${howMany(gFrames, 'ghost')}, ` : '';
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
