// fidelity-ghosts.js: the doubled edges of a picture in motion, as the model of ghost-model.js has them: one measure a
// draw, and what the draws of a stretch came to, since the start or since whoever asks last asked.

import { clampVal, computePerceptualGhosting } from './fidelity-math.js';
import { GAP_SEEN_PX, STRAY_SEEN } from './ghost-model.js';
import { GHOST_COUNTED, ghostGradeOf } from './meter-words.js';

const GHOST_RING = 1024;
// The low two bits of each shutter sample hold movement and coverage.
// Keep generator evidence in the same window, independently of the
// cooldown on anomaly messages. A missing paint report is not an empty draw.
const GHOST_MOVED = 1, GHOST_COVERED = 2, GEN_ON = 4, GEN_DRAWN = 8, GEN_EMPTY = 16, GEN_SHARP = 32, GEN_EXPOSED = 64, GEN_RISK = 128, GEN_HIDDEN = 256;
function generatorFlags(draw, blur, counted) {
  if (!draw) return 0;
  if (draw === 'empty') return GEN_ON | GEN_EMPTY;
  if (draw === 'hidden') return GEN_ON | GEN_HIDDEN;
  if (draw !== 'sharp' && draw !== 'exposed') return GEN_ON;
  const exposure = draw === 'exposed' ? GEN_EXPOSED : GEN_SHARP | (counted ? GEN_RISK : 0);
  return GEN_ON | GEN_DRAWN | (blur ? exposure : 0);
}
function newGeneratorCounts() {
  return { samples: 0, drawn: 0, empty: 0, sharp: 0, exposed: 0, ghostFrames: 0, hidden: 0 };
}
function addGeneratorSample(counts, flags) {
  counts.samples++;
  if (flags & GEN_DRAWN) counts.drawn++;
  if (flags & GEN_EMPTY) counts.empty++;
  if (flags & GEN_SHARP) counts.sharp++;
  if (flags & GEN_EXPOSED) counts.exposed++;
  if (flags & GEN_RISK) counts.ghostFrames++;
  if (flags & GEN_HIDDEN) counts.hidden++;
}
/** (`hidden` only where there were some: generator-marks.js) */
function generatorEvidence({ hidden, ...counts }) {
  return counts.samples ? { generatorMarks: { ...counts, ...(hidden ? { hidden } : null) } } : null;
}
function shutterWindow(movingFrames, shutterCoveredFrames) {
  return { movingFrames, shutterCoveredFrames,
    shutterCoveredPct: movingFrames ? Math.round(shutterCoveredFrames * 10000 / movingFrames) / 100 : null };
}
/** What the draws of one stretch came to: the whole of a generation, or since a reader's last question. */
function newGhostWindow() {
  return { samples: 0, ghostFrames: 0, maxScore: 0, maxStep: 0, maxCopies: 1, maxMprt: 0, maxVel: 0, moving: 0, covered: 0, generators: newGeneratorCounts() };
}
/** One draw taken into a window: its measures, its flags (GHOST_* and GEN_*), and whether it counts as a ghost. */
function addGhostSample(w, score, step, copies, mprt, vel, flags, counted) {
  w.samples += 1;
  if (score > w.maxScore) w.maxScore = score;
  if (step > w.maxStep) w.maxStep = step;
  if (copies > w.maxCopies) w.maxCopies = copies;
  if (mprt > w.maxMprt) w.maxMprt = mprt;
  if (vel > w.maxVel) w.maxVel = vel;
  if (flags & GHOST_MOVED) w.moving += 1;
  if (flags & GHOST_COVERED) w.covered += 1;
  if (flags & GEN_ON) addGeneratorSample(w.generators, flags);
  if (counted) w.ghostFrames += 1;
}

/**
 * The ghosts of one tracker. `spatial` is what it last saw of the picture itself, live; `severeIsPast(t)` answers whether
 * a moderate ghost may be told of at `t`, none that was severe being just behind it.
 */
export function createGhostWindows({ nowFn, spatial, recordAnomaly, severeIsPast }) {
  let ghostScore = 0, allGhosts = newGhostWindow(), ghostGeneration = 0;
  let prevGhostStep = 0, lastGhostSampleAt = -Infinity, lastGhostAt = -Infinity, ghostRingPos = 0, ghostSerial = 0;
  const gSerialBuf = new Int32Array(GHOST_RING).fill(-1);
  const gScoreBuf = new Float32Array(GHOST_RING), gStepBuf = new Float32Array(GHOST_RING);
  const gCopiesBuf = new Float32Array(GHOST_RING).fill(1), gMprtBuf = new Float32Array(GHOST_RING);
  const gVelBuf = new Float32Array(GHOST_RING), gFlagsBuf = new Uint16Array(GHOST_RING);
  const ghostCheckpoints = new Map();
  let ghostSuppressUntil = -Infinity;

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
    // An exposure without a gap can still be filled with what does not belong there. It leaves one picture and no copies,
    // so it is graded by how much of the light went astray: counted from STRAY_SEEN on.
    const stray = opts.strayLight >= STRAY_SEEN ? Math.min(1, GHOST_COUNTED * opts.strayLight / STRAY_SEEN) : 0;
    const score = Math.max(blurFailure ? g.score : 0, stray);
    const copies = blurFailure ? g.copies : 1;
    const register = step >= 18 || (step >= 1.5 && prevGhostStep >= 1.5);
    const activeMotion = register && ghostT >= ghostSuppressUntil;
    // A densely exposed first step also contributes to peak travel.
    const measuredStep = ghostT >= ghostSuppressUntil ? step : 0;
    prevGhostStep = step; lastGhostSampleAt = ghostT;

    const effScore = activeMotion ? score : Math.min(score, 0.25);
    const effGrade = ghostGradeOf(effScore), counted = activeMotion && effScore >= GHOST_COUNTED;
    if (ghostT >= ghostSuppressUntil) ghostScore += 0.25 * (effScore - ghostScore);
    if (counted) lastGhostAt = Math.max(lastGhostAt, ghostT);
    const gen = generatorFlags(opts.generatorDraw, g.shutterActive, counted);
    // (only a draw that moves shows a score, a copy, a blur or a speed: another is taken in with the measures of a still one)
    const seenScore = activeMotion ? effScore : 0, seenCopies = activeMotion ? copies : 1;
    const seenMprt = activeMotion ? g.mprtBlurPx : 0, seenVel = activeMotion ? g.velPxPerSec : 0;
    const flags = step >= 3.0 ? gen | GHOST_MOVED | (g.shutterActive ? GHOST_COVERED : 0) : gen;
    addGhostSample(allGhosts, seenScore, measuredStep, seenCopies, seenMprt, seenVel, flags, counted);
    for (const cp of ghostCheckpoints.values()) addGhostSample(cp, seenScore, measuredStep, seenCopies, seenMprt, seenVel, flags, counted);
    const gSlot = ghostRingPos;
    ghostRingPos = (ghostRingPos + 1) % GHOST_RING;
    gSerialBuf[gSlot] = ++ghostSerial;
    gScoreBuf[gSlot] = seenScore; gStepBuf[gSlot] = measuredStep;
    gCopiesBuf[gSlot] = seenCopies; gMprtBuf[gSlot] = seenMprt;
    gVelBuf[gSlot] = seenVel; gFlagsBuf[gSlot] = flags;

    if (counted) {
      const { ghostSource = opts.unblurredMarks ? 'generators' : '' } = opts, isGenGhost = gen ? !!(gen & GEN_RISK) : ghostSource === 'generators';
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
          ...(stray > 0 ? { strayLight: +opts.strayLight.toFixed(3) } : {}),
        }),
        ...(isGenGhost ? { source: 'generators' } : ghostSource === 'edges' ? { source: 'edges' } : {}),
      };
      if (isGenGhost) {
        recordAnomaly('generator-ghosting', { ...gDetail, severity: effScore >= 0.70 ? 'high' : 'medium' });
      }
      if (effScore >= 0.70) recordAnomaly('severe-ghosting', gDetail);
      else if (severeIsPast(ghostT)) recordAnomaly('moderate-ghosting', gDetail);
    }
    return { ...g, score: effScore, grade: effGrade, copies, counted, ghostFrames: allGhosts.ghostFrames };
  }

  /** The draws after `since`, out of the ring (which holds their measures as 32-bit numbers). */
  function readGhostRing(since) {
    const w = newGhostWindow();
    for (let i = 0; i < GHOST_RING; i++) {
      if (gSerialBuf[i] > since) addGhostSample(w, gScoreBuf[i], gStepBuf[i], gCopiesBuf[i], gMprtBuf[i], gVelBuf[i], gFlagsBuf[i], gScoreBuf[i] >= GHOST_COUNTED);
    }
    return w;
  }

  function ghostWindowMax(since = -1, opts = null) {
    const isObj = since && typeof since === 'object';
    const rawSerial = isObj ? since.serial : since;
    const sinceSerial = Number.isFinite(rawSerial) || rawSerial === Infinity ? rawSerial : -1;
    const sinceGen = isObj && Number.isFinite(since.generation) ? since.generation : (typeof opts === 'number' ? opts : (opts && Number.isFinite(opts.generation) ? opts.generation : null));
    const peek = Boolean((isObj && since.peek) || (opts && typeof opts === 'object' && opts.peek));
    const resetDetected = sinceGen !== null && sinceGen !== ghostGeneration;
    const effSince = resetDetected ? -1 : sinceSerial;

    // The window opens at a checkpoint of an earlier question, or is read again from the ring; past the ring, only all of it is known.
    const w = effSince >= ghostSerial || ghostSerial === 0 ? newGhostWindow()
      : effSince >= 0 ? ghostCheckpoints.get(effSince) || readGhostRing(effSince)
      : ghostSerial > GHOST_RING ? allGhosts : readGhostRing(0);
    const seen = {
      serial: ghostSerial, generation: ghostGeneration, samples: w.samples, ghostFrames: w.ghostFrames,
      ...generatorEvidence(w.generators),
      maxScore: w.samples > 0 ? w.maxScore : null, grade: w.samples > 0 ? ghostGradeOf(w.maxScore) : 'none',
      stepPx: w.maxStep, copies: w.maxCopies, mprtBlurPx: w.maxMprt, scrollVelPx: w.maxVel,
      ...shutterWindow(w.moving, w.covered),
      lostDetail: ghostSerial - Math.max(0, effSince) > GHOST_RING, resetDetected,
    };
    if (!peek && !ghostCheckpoints.has(ghostSerial)) {
      ghostCheckpoints.set(ghostSerial, newGhostWindow());
      if (ghostCheckpoints.size > 32) ghostCheckpoints.delete(ghostCheckpoints.keys().next().value);
    }
    return seen;
  }

  /** Nothing counts until then: another picture is on its way. */
  function suppress(until) {
    ghostSuppressUntil = Math.max(ghostSuppressUntil, until);
    prevGhostStep = 0; lastGhostSampleAt = -Infinity;
  }

  function resetGhostState() {
    ghostGeneration += 1;
    ghostSerial = 0; ghostRingPos = 0;
    prevGhostStep = 0; lastGhostSampleAt = -Infinity; lastGhostAt = -Infinity;
    ghostScore = 0; allGhosts = newGhostWindow();
    gSerialBuf.fill(-1); gScoreBuf.fill(0); gStepBuf.fill(0); gCopiesBuf.fill(1); gMprtBuf.fill(0); gVelBuf.fill(0); gFlagsBuf.fill(0);
    ghostCheckpoints.clear();
  }

  /** What the tracker's report says of them, since the last reset. */
  const report = () => ({
    generation: ghostGeneration, serial: ghostSerial, samples: ghostSerial,
    ...generatorEvidence(allGhosts.generators),
    score: ghostScore, maxScore: allGhosts.maxScore, grade: ghostGradeOf(allGhosts.maxScore), stepPx: allGhosts.maxStep, copies: allGhosts.maxCopies,
    mprtBlurPx: allGhosts.maxMprt, scrollVelPx: allGhosts.maxVel, ghostFrames: allGhosts.ghostFrames, ...shutterWindow(allGhosts.moving, allGhosts.covered), lastGhostAt,
  });

  return {
    sample: sampleGhosting, windowMax: ghostWindowMax, suppress, reset: resetGhostState, report,
    generation: () => ghostGeneration, serial: () => ghostSerial,
  };
}
