// Local history is a bounded diagnostic summary. The outbox alone keeps
// uploadable episodes. Read both a fresh report and a previous flat summary.
import { sanitizeLoadContext } from '../collector/src/load-context.js';
import { readCutBands } from '../tools/jerk-daily/lib/cut-bands.mjs';
import { readTcTabs } from '../tools/jerk-daily/lib/tc-tabs.mjs';
import { FRINGE_PATCH_LIMIT, readFringe } from '../tools/jerk-daily/lib/fringe.mjs';
import { BAND_SPAN_LIMIT, readBands } from '../tools/jerk-daily/lib/bands.mjs';
import { ribsFlagged } from './jet-bands.js';
import { GROUND_LIMIT, readGround } from '../tools/jerk-daily/lib/jet-ground.mjs';
import { surfaceAliasCounts } from '../tools/jerk-daily/lib/surface-alias.mjs';
import { figureCounts } from '../tools/jerk-daily/lib/figure-checks.mjs';
import { skipMeterReading } from '../tools/jerk-daily/lib/skip-meter.mjs';
import { readPlayBoundary } from '../tools/jerk-daily/lib/play-boundary.mjs';
import { slimJetMotion } from '../tools/jerk-daily/lib/jet-motion.mjs';
import { sanitizeGeneratorMarks } from './generator-marks.js';
import { sanitizeVisiblePanes } from '../tools/jerk-daily/lib/visible-panes.mjs';
import { allowsSignal } from '../tools/jerk-daily/lib/surface-view.mjs';
import { readPanDrift } from '../tools/jerk-daily/lib/pan-drift.mjs';
import { readReleaseTurn } from './release-turn.js';
import { ringWrapForView, ringWrapJump } from './ring-wrap.js';
import { recordedRiemannPole, riemannPoleGap } from './riemann-pole.js';
import { recordedUnfoldSeams, unfoldSeamGap } from './unfold-seams.js';
import { GRADE_RANK, GHOST_RANK, GHOST_COUNTED } from './meter-words.js';

// Keep in step with the named picture alerts in the daily report. The
// anomaly stream also includes slow startup, no-op clicks and GL errors.
const pictureAlerts = new Set([
  'drag-cadence-jerk', 'wheel-cadence-jerk', 'zoom-cadence-jerk', 'motion-cadence-jerk',
  'blank-screen', 'content-vanished', 'partial-blank', 'white-swath', 'sampled-scene-pulse', 'sampled-scene-fringe', 'sampled-scene-ribs',
  'sampled-scene-repeat', 'sampled-scene-raised-ground', 'visual-stall', 'center-seam', 'border-stray-ink', 'edge-color-band',
  'disc-rim-gap', 'viewport-clip', 'comma-screen-fill', 'pan-drift', 'play-dir-flip', 'feature-label-jump', 'tc-tab-jump',
  'local-figure-pop', 'cut-band-jagged', 'surface-faceting', 'surface-alias-risk', 'drs-flicker', 'drs-thrash',
  'zoom-quality-pop', 'severe-ghosting', 'moderate-ghosting', 'generator-ghosting', 'generator-brightness-pop', 'center-pixelated', 'uhp-top-blur',
]);
export const isPictureAlert = a => pictureAlerts.has(a?.kind);

const grade = value => Object.keys(GRADE_RANK).includes(value);
const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 1e9;
const within = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
// computePerceptualGhosting caps the score at 2 on both sharp and exposed frames.
const validGhostScore = score => within(score, 2);
const blankWindow = r => r.blankFramesMode === 'window-delta' && count(r.blankFrames)
  && count(r.blankProbes) && r.blankFrames <= r.blankProbes;

// A full pair count is independent of the bounded event sample. Never
// infer a late picture from a missing or still-pending timestamp.
export function presentationCounts(r) {
  const p = r.stood?.presentation;
  if (!p || !count(p.pairs) || !p.pairs || !count(p.held) || !count(p.lost) || p.held + p.lost > p.pairs) return null;
  return p;
}

// Use the same measured-only warnings as the daily visual report. A
// slow timer or high CPU pressure on its own is not a picture fault.
export function hasVisualWarning(r) {
  const d = r.diagnostics ?? r;
  if (r.pops > 0 || (Array.isArray(r.anomalies) && r.anomalies.some(a => isPictureAlert(a) && allowsSignal(d, a.kind)))) return true;
  // Pan steps are measured at input. A later draw or a retained event
  // is not required when the meter itself counted the warning.
  if (readPanDrift(d.panDrift)?.flagged && allowsSignal(d, 'pan-drift')) return true;
  if (readTcTabs(d.tcTabs)?.jumps || readCutBands(d.cutBands)?.jagged || surfaceAliasCounts(d).surfaceAliasRisks ||
      (blankWindow(r) && r.blankFrames)) return true;
  if (riemannPoleGap(recordedRiemannPole(r))) return true;
  if (unfoldSeamGap(recordedUnfoldSeams(r))) return true;
  if (!(r.frames > 0)) return false;
  const pattern = d.visiblePanes === undefined ? !r.mode || r.mode === 'pattern'
    : d.visiblePanes === 'pattern' || d.visiblePanes === 'both';
  if (pattern && readReleaseTurn(d.releaseTurn)?.flagged) return true;
  if (ringWrapJump(localRingWrap(r, d))) return true;
  if (readFringe(d.jetMotion?.fringe)?.ridges >= FRINGE_PATCH_LIMIT) return true;
  if (readBands(d.jetMotion?.bands)?.longestSpanPx >= BAND_SPAN_LIMIT) return true;
  if (ribsFlagged(d.jetMotion?.ribs)) return true;
  if (readGround(d.jetMotion?.ground)?.raised >= GROUND_LIMIT) return true;
  const marks = sanitizeGeneratorMarks(r.generatorMarks, r);
  return (validGhostScore(r.ghostMax) && r.ghostMax >= GHOST_COUNTED)
    || [r.fidGrade, r.fidWorstGrade].some(g => g === 'soft' || g === 'blurry')
    || !!(marks?.empty || marks?.hidden);
}

function localRingWrap(r, d) {
  return r.frames > 0 && (d.visiblePanes === 'pattern' || d.visiblePanes === 'both')
    ? ringWrapForView(r, d.ringWrap) : null;
}

export function historyReadings(r) {
  const d = r.diagnostics ?? r, out = { ...surfaceAliasCounts(d), ...figureCounts(d) };
  const keep = (key, reading) => { if (reading != null) out[key] = reading; };
  keep('loadContext', sanitizeLoadContext(d.loadContext));
  keep('skipMeter', skipMeterReading(d.skipMeter));
  keep('playBoundary', readPlayBoundary(d.playBoundary, r.durationMs, r.skips));
  keep('cutBands', readCutBands(d.cutBands));
  keep('tcTabs', readTcTabs(d.tcTabs));
  keep('jetMotion', slimJetMotion(d.jetMotion));
  keep('panDrift', readPanDrift(d.panDrift));
  keep('releaseTurn', readReleaseTurn(d.releaseTurn));
  keep('ringWrap', localRingWrap(r, d));
  keep('riemannPole', recordedRiemannPole(r));
  keep('unfoldSeams', recordedUnfoldSeams(r));
  keep('generatorMarks', sanitizeGeneratorMarks(r.generatorMarks, r));
  if (typeof d.surfaceView === 'string' && /^[a-z][a-z0-9_-]{0,23}$/.test(d.surfaceView)) out.surfaceView = d.surfaceView;
  if (d.visiblePanes !== undefined) out.visiblePanes = sanitizeVisiblePanes(d.visiblePanes);
  if (d.zoomRange) {
    const { start, min, max, end } = d.zoomRange;
    if ([start, min, max, end].every(n => within(n, 1e6)) && min <= Math.min(start, end) && max >= Math.max(start, end))
      out.zoomRange = { start, min, max, end };
  }
  if (blankWindow(r)) Object.assign(out, { blankFramesMode: r.blankFramesMode, blankFrames: r.blankFrames, blankProbes: r.blankProbes });
  for (const k of ['fidGrade', 'fidWorstGrade']) if (grade(r[k])) out[k] = r[k];
  if (grade(d.topbarGrade)) out.topbarGrade = d.topbarGrade;
  if (validGhostScore(r.ghostMax)) out.ghostMax = r.ghostMax;
  if (Object.keys(GHOST_RANK).includes(r.ghostGrade)) out.ghostGrade = r.ghostGrade;
  if (r.ghostLostDetail === true) out.ghostLostDetail = true;
  for (const k of ['ghostFrames', 'ghostSamples', 'ghostMovingFrames', 'ghostShutterFrames', 'anomalyCount', 'popReadbacks'])
    if (count(r[k])) out[k] = r[k];
  for (const k of ['patternViewportFits', 'surfaceViewportFits', 'longTasks', 'verySlowFrames', 'stallCount', 'onsetSkips', 'hitches', 'webkitBegunLate'])
    if (count(d[k])) out[k] = d[k];
  for (const k of ['intervalP50Ms', 'intervalP95Ms', 'intervalP99Ms', 'intervalWorstMs', 'shownLatencyMs', 'maxShownLateMs', 'drawHz'])
    if (within(r[k], 86400000)) out[k] = r[k];
  for (const k of ['maxLongTaskMs', 'min1sFps', 'maxStallMs', 'onsetWorstMs', 'inputToShownMs', 'inputToHandoffMs'])
    if (within(d[k], 86400000)) out[k] = d[k];
  return out;
}
