// stats-episodes.js — episode row decoding, repro URL/step formatting, and query filters.

import { surfaceAliasCounts, describeAliasCrops } from '../../tools/jerk-daily/lib/surface-alias.mjs';
import { figureCounts } from '../../tools/jerk-daily/lib/figure-checks.mjs';
import { viewportClips } from '../../tools/jerk-daily/lib/viewport-clips.mjs';
import { skipMeterReading, describeSkipMeter } from '../../tools/jerk-daily/lib/skip-meter.mjs';
import { readPlayBoundary } from '../../tools/jerk-daily/lib/play-boundary.mjs';
import { readCameraResponse, describeCameraResponse, playEvidence } from '../../tools/jerk-daily/lib/camera-response.mjs';
import { FRINGE_PATCH_LIMIT, FRINGE_CONTRAST } from '../../tools/jerk-daily/lib/fringe.mjs';
import { GROUND_LIMIT, GROUND_LUMA } from '../../tools/jerk-daily/lib/jet-ground.mjs';
import { readTcTabs, describeTcTabs, TC_TAB_LIMIT_PX } from '../../tools/jerk-daily/lib/tc-tabs.mjs';
import { readCutBands, describeCutBands } from '../../tools/jerk-daily/lib/cut-bands.mjs';
import { describeUhpFold } from '../../src/uhp-fold.js';
import { describeReleaseTurn, readReleaseTurn, RELEASE_SOURCES, RELEASE_TURN_DEG } from '../../src/release-turn.js';
import { describeRingWrap, RING_WRAP_HITS } from '../../src/ring-wrap.js';
import { describeUnfoldSeams, recordedUnfoldSeams } from '../../src/unfold-seams.js';
import { describeRiemannPole, recordedRiemannPole, RIEMANN_POLE_HITS } from '../../src/riemann-pole.js';
import { tailSkipsOf } from '../../tools/jerk-daily/lib/hidden-tail.mjs';
import { dragEvidence } from '../../tools/jerk-daily/lib/drag.mjs';
import { wheelEvidence } from '../../tools/jerk-daily/lib/wheel.mjs';
import { frameClockOf } from '../../tools/jerk-daily/lib/frame-clock.mjs';
import { sanitizeVisiblePanes } from '../../tools/jerk-daily/lib/visible-panes.mjs';
import { describeLatency, describeProbe, describeSpacing } from '../../tools/jerk-daily/lib/presentation.mjs';
import {
  IMAGE_FIELDS, imageCoverage, dyeSampling, uhpFoldForView, UHP_FOLD_FIELDS,
  RING_WRAP_FIELDS, visibleRingWrap, UNFOLD_SEAM_FIELDS, RIEMANN_POLE_FIELDS,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  WINDOW_MS,
  clampInt,
  clampNum,
  isAmbiguousAppValue,
  isSharedGitHubPagesOrigin,
  parseMetricVersion,
  round1,
  round2,
  round3,
  safeJsonParse,
  GENERATOR_MARK_FIELDS, sanitizeGeneratorMarks,
  sanitizeGhostShutter,
  sanitizeHash,
  sanitizeSurfaceView,
  sanitizePanDrift,
  sanitizeTransportTrim,
  sanitizeStr,
} from './stats-ingest.js';
import { COMPOSITOR_BUSY, assessMachineLoad, compositorWords, cpuPressureCode, sanitizeLoadContext, screensOwn } from './load-context.js';
import { GROUND_FIELDS, sanitizeJetMotion, jetMotionSummary } from './jet-motion.js';
import { validTouchPair, validTouchPath } from './touch-path.js';
import { episodeBreakdown, episodeCauses } from './skip-breakdown.js';
import { lookupApproxLocation } from './stats-geo.js';
import { hasLongDrawGap } from '../../tools/jerk-daily/lib/interaction.mjs';

export const GH_BASE_CUT = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html';
export const GH_BASE_SIMPLE = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-simple.html';
export const SPACESHEEP_BASE = 'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen';

// Orbiflow: the Fenchel–Nielsen page in a repository of its own since Fri 11 Dec 2026. His word that day: "the
// telemetry links to the old Fenchel–Nielsen page that should be linking to the Orbiflow page", and then "Yes,
// [Orbiflow reports as] a page of its own, so the collector can link to it." It sends `app: 'orbiflow'`.
export const GH_BASE_ORBIFLOW = 'https://yaroslavvb.github.io/orbiflow/';
export const SPACESHEEP_BASE_ORBIFLOW = 'https://spacesheep.dev/@yaroslavvb/orbiflow';
// Orbiflow Mini (mini/) sent its episodes under another name until Tue 22 Dec 2026. Those are its own too.
const MINI = 'orbiflow-mini';
const MINI_BEFORE = 'orbiflow-minimal-slow';
const GH_MINI = GH_BASE_ORBIFLOW + MINI + '/';
const SS_MINI = 'https://spacesheep.dev/@yaroslavvb/' + MINI;
// (Orbiflow's first builds, of that day, still sent `app: 'cut'`. From its Spacesheep space they can be told all
//  the same, by the space's own origin; from GitHub Pages they cannot, and stay with the old page.)
export const ORBIFLOW_SPACE_ORIGIN = 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app';

/** An explicit page tag takes precedence over ambiguous shared hosting. */
export function pageOf({ app = '', origin = '' } = {}) {
  const a = String(app || '').trim().toLowerCase();
  if (a === MINI || a === MINI_BEFORE) return MINI;
  if (a === 'orbiflow') return 'orbiflow';
  if (String(origin || '').trim().toLowerCase() === ORBIFLOW_SPACE_ORIGIN) return 'orbiflow';
  if (a === 'simple') return 'simple';
  if (a === 'cut') return 'cut';
  if (isAmbiguousAppValue(a) && isSharedGitHubPagesOrigin(origin)) return 'unknown';
  return 'cut';
}

/**
 * By which rule an episode's pops were counted (src/fidelity.js). 2: the pictures that step out of their own motion. An episode
 * without the field is of rule 1, until Thu 24 Dec 2026: whatever had changed over some pictures, mostly the motion itself, and
 * uneven steps of the camera with them, many times as many. Orbiflow Mini counts no pops, and has no rule. The two are different
 * units: a count of pops says its rule, and one that holds both says 'mixed'.
 */
export const popRuleOf = (ep) => ep.popRule ?? (ep.page === MINI ? null : 1);
export const joinPopRules = (a, b) => (b == null || a === b ? a : a == null ? b : 'mixed');

/** popRuleOf in SQL, from the rule as json_extract gives it. */
export const popRuleSql = (rule, app) => `COALESCE(${rule}, CASE WHEN ${app} IN ('${MINI}', '${MINI_BEFORE}') THEN NULL ELSE 1 END)`;

/** What one count of pops says of its rule, in the reports for agents. */
export const popRuleWords = (rule) => (rule === 'mixed' ? 'both rules' : rule ? `rule ${rule}` : 'not counted');

/** Each rule's own count, for a selection that may hold both: {1: {episodes, frames, pops, popRatePer1kFrames, firstTs, lastTs}, 2: …}. */
export function addPopRule(rules, rule, { episodes, frames, pops, firstTs, lastTs }) {
  if (rule == null) return;
  const r = rules[rule] ??= { episodes: 0, frames: 0, pops: 0, popRatePer1kFrames: 0, firstTs, lastTs };
  r.episodes += episodes;
  r.frames += frames;
  r.pops += pops;
  r.popRatePer1kFrames = r.frames > 0 ? round2((r.pops * 1000) / r.frames) : 0;
  r.firstTs = Math.min(r.firstTs, firstTs);
  r.lastTs = Math.max(r.lastTs, lastTs);
}

export function ambiguousAppSql(alias = '') {
  const p = alias ? `${alias}.` : '';
  return `(TRIM(COALESCE(${p}app, '')) = '' OR LOWER(TRIM(${p}app)) IN ('unknown', 'unassigned', 'ambiguous'))`;
}

export function episodeMetricVersionSql(alias = '') {
  const p = alias ? `${alias}.` : '';
  return `(CASE WHEN LENGTH(COALESCE(${p}diagnostics_json, '')) > 2 AND (${p}diagnostics_json LIKE '%"metricVersion"%' OR ${p}diagnostics_json LIKE '%"telemetryVersion"%') AND json_valid(${p}diagnostics_json) AND COALESCE(json_extract(${p}diagnostics_json, '$.metricVersion'), json_extract(${p}diagnostics_json, '$.telemetryVersion')) IS NOT NULL THEN CAST(COALESCE(json_extract(${p}diagnostics_json, '$.metricVersion'), json_extract(${p}diagnostics_json, '$.telemetryVersion')) AS INTEGER) ELSE 1 END)`;
}

export function episodeIsDeltaBlankSql(alias = '') {
  const p = alias ? `${alias}.` : '';
  return `(LENGTH(COALESCE(${p}diagnostics_json, '')) > 2 AND (${p}diagnostics_json LIKE '%"metricVersion"%' OR ${p}diagnostics_json LIKE '%"telemetryVersion"%' OR ${p}diagnostics_json LIKE '%"blankFramesMode"%') AND json_valid(${p}diagnostics_json) AND (COALESCE(CAST(COALESCE(json_extract(${p}diagnostics_json, '$.metricVersion'), json_extract(${p}diagnostics_json, '$.telemetryVersion')) AS INTEGER), 1) >= 2 OR json_extract(${p}diagnostics_json, '$.blankFramesMode') IN ('delta', 'window-delta')))`;
}

// SQL equivalent of hasLongDrawGap. An explicit zero rules out the
// interval-based fallback. The rollup already has a compact JSONB array.
export function longDrawGapSql(alias = '', projected = false) {
  const p = alias ? `${alias}.` : '';
  const doc = projected ? 'dj' : `${p}diagnostics_json`;
  const key = projected ? '$[11]' : '$.verySlowFrames';
  const guard = projected ? '' : `${doc} LIKE '%"verySlowFrames"%' AND json_valid(${doc}) AND `;
  return `(${p}frames > 0 AND COALESCE(
    CASE WHEN ${guard}json_type(${doc}, '${key}') IN ('integer', 'real') THEN json_extract(${doc}, '${key}') END,
    (${p}slow_frames > 0 AND ${p}draw_hz > 0 AND ${p}interval_worst_ms * ${p}draw_hz > 2000)
  ) > 0)`;
}

/**
 * Shared SQL predicate for zero-skip slow/stalled/onset/WebKit-late episodes so they are surfaced
 * in `onlyIssues`, `recentIssue`, `recentSlow`, and agent reports rather than invisible when `skips === 0`.
 */
export function episodeSlowOrStalledSql(alias = '') {
  const p = alias ? `${alias}.` : '';
  const hasSlowDiagKey = `(${p}diagnostics_json LIKE '%"presentation"%' OR ${p}diagnostics_json LIKE '%"min1sFps"%' OR ${p}diagnostics_json LIKE '%"maxStallMs"%' OR ${p}diagnostics_json LIKE '%"webkitBegunLate"%' OR ${p}diagnostics_json LIKE '%"onsetSkips"%' OR ${p}diagnostics_json LIKE '%"gpuQueueMsMax"%')`;
  const validDiag = `LENGTH(COALESCE(${p}diagnostics_json, '')) > 2 AND ${hasSlowDiagKey} AND json_valid(${p}diagnostics_json)`;
  return `(COALESCE(${p}interval_worst_ms, 0) >= 45 OR COALESCE(${p}frame_work_max_ms, 0) >= 40 OR COALESCE(${p}slow_frames, 0) >= 15 OR (${validDiag} AND ((COALESCE(${p}frames, 0) > 0 AND json_type(${p}diagnostics_json, '$.min1sFps') IN ('integer', 'real') AND CAST(json_extract(${p}diagnostics_json, '$.min1sFps') AS REAL) < 45) OR COALESCE(CAST(json_extract(${p}diagnostics_json, '$.maxStallMs') AS REAL), 0) >= 250 OR COALESCE(CAST(json_extract(${p}diagnostics_json, '$.webkitBegunLate') AS INTEGER), 0) > 0 OR COALESCE(CAST(json_extract(${p}diagnostics_json, '$.onsetSkips') AS INTEGER), 0) > 0 OR COALESCE(CAST(json_extract(${p}diagnostics_json, '$.gpuMetrics.gpuQueueMsMax') AS REAL), 0) >= 30
    OR COALESCE(CAST(json_extract(${p}diagnostics_json, '$.stood.presentation.held') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(${p}diagnostics_json, '$.stood.presentation.lost') AS INTEGER), 0) > 0))
    OR ${longDrawGapSql(alias)})`;
}

// A repeat warning can be inside recordAnomaly's cooldown. In that case
// the measured counts are the only evidence. Keep their semantics separate
// from the actual anomaly history and never let a queued crop count as a hit.
// Match readCutBands and surfaceAliasCounts, including historical rows that
// did not pass through today's ingest. CASE protects malformed JSON.
export function surfaceRiskSql(alias = '') {
  const doc = alias ? alias + '.diagnostics_json' : 'diagnostics_json';
  const value = name => `json_extract(${doc}, '$.${name}')`;
  const integers = keys => keys.map(k => `json_type(${doc}, '$.${k}') = 'integer'`).join(' AND ');
  const [queued, checks, risks] = ['surfaceAliasQueued', 'surfaceAliasChecks', 'surfaceAliasRisks'];
  const [checked, jagged, ends, badEnds] = ['checked', 'jagged', 'handleEnds', 'jaggedEnds'].map(k => 'cutBands.' + k);
  return `(CASE WHEN (instr(${doc}, '"cutBands"') OR instr(${doc}, '"surfaceAliasRisks"'))
      AND json_valid(${doc}) THEN (
    (${integers([queued, checks, risks])}
      AND ${value(risks)} BETWEEN 1 AND ${value(checks)}
      AND ${value(checks)} <= ${value(queued)} AND ${value(queued)} <= 1000000)
    OR (${integers([checked, jagged, ends, badEnds])}
      AND ${value(checked)} BETWEEN 1 AND 100000
      AND ${value(ends)} BETWEEN 0 AND ${value(checked)}
      AND ${value(badEnds)} BETWEEN 0 AND ${value(ends)}
      AND ${value(jagged)} > 0
      AND ${value(jagged)} - ${value(badEnds)} BETWEEN 0 AND ${value(checked)} - ${value(ends)}
      AND json_type(${doc}, '$.cutBands.maxPx') IN ('integer','real')
      AND ${value('cutBands.maxPx')} BETWEEN 0 AND 100000)
  ) ELSE 0 END)`;
}

export function softGradeSql(alias = '') {
  const p = alias ? alias + '.' : '';
  return `(${p}fid_worst_grade IN ('soft', 'blurry') OR ${p}fid_grade IN ('soft', 'blurry'))`;
}

// Match sanitizeGeneratorMarks even for data predating today's ingest.
// Only a sampled draw window can demonstrate missing commands. Do not
// treat unknown samples as empty or infer anything about visible pixels.
function emptyGeneratorSql(p) {
  const f = p + 'fidelity_json';
  const get = k => `json_extract(${f}, '$.${k}')`;
  const valid = k => `json_type(${f}, '$.${k}') = 'integer' AND ${get(k)} BETWEEN 0 AND 10000000`;
  const marks = GENERATOR_MARK_FIELDS.map(k => 'generatorMarks.' + k);
  const [samples, drawn, empty, sharp, exposed, ghosts] = marks.map(get);
  return `(CASE WHEN ${p}frames > 0 AND instr(${f}, '"generatorMarks"') AND json_valid(${f}) THEN
    ${empty} > 0 AND ${['ghostFrames', 'ghostSamples', ...marks].map(valid).join(' AND ')}
    AND ${samples} <= ${get('ghostSamples')} AND ${drawn} + ${empty} <= ${samples}
    AND ${sharp} + ${exposed} <= ${drawn} AND ${ghosts} <= ${sharp}
    AND ${ghosts} <= ${get('ghostFrames')}
    ELSE 0 END)`;
}

// A jump can outlive its event in the bounded history. Match readTcTabs
// for positive results, including rows that predate ingestion checks.
function tabJumpSql(p) {
  const doc = p + 'diagnostics_json';
  const value = key => `json_extract(${doc}, '$.tcTabs.${key}')`;
  return `(CASE WHEN instr(${doc}, '"tcTabs"') AND json_valid(${doc}) THEN
    json_type(${doc}, '$.tcTabs.checked') = 'integer' AND ${value('checked')} BETWEEN 1 AND 100000
    AND json_type(${doc}, '$.tcTabs.jumps') = 'integer' AND ${value('jumps')} BETWEEN 1 AND ${value('checked')}
    AND json_type(${doc}, '$.tcTabs.maxPx') IN ('integer','real')
    AND ${value('maxPx')} > ${TC_TAB_LIMIT_PX} AND ${value('maxPx')} <= 100000
    ELSE 0 END)`;
}

// Match positive readFringe evidence if the anomaly history filled up.
// Detector filters and event totals still count only retained events.
function fringeSql(p) {
  const doc = p + 'diagnostics_json';
  const keys = ['patches', 'ridges', 'peak'];
  const [patches, ridges, peak] = keys.map(k => `json_extract(${doc}, '$.jetMotion.fringe.${k}')`);
  return `(CASE WHEN instr(${doc}, '"fringe"') AND json_valid(${doc}) THEN
    json_extract(${doc}, '$.jetMotion.v') = 1
    AND ${keys.map(k => `json_type(${doc}, '$.jetMotion.fringe.${k}') = 'integer'`).join(' AND ')}
    AND ${patches} BETWEEN 9 AND 1000000 AND ${patches} % 9 = 0
    AND ${ridges} BETWEEN ${FRINGE_PATCH_LIMIT} AND ${patches} AND ${peak} BETWEEN ${FRINGE_CONTRAST} AND 255
    ELSE 0 END)`;
}

// Mirror readGround for old rows too. Moving and still partition both
// the bursts and the warnings, even without a retained alert.
function groundSql(p) {
  const doc = p + 'diagnostics_json';
  const [bursts, raised, moving, raisedMoving, peak] = GROUND_FIELDS.map(k => `json_extract(${doc}, '$.jetMotion.ground.${k}')`);
  return `(CASE WHEN instr(${doc}, '"ground"') AND json_valid(${doc}) THEN
    json_extract(${doc}, '$.jetMotion.v') = 1
    AND ${GROUND_FIELDS.map(k => `json_type(${doc}, '$.jetMotion.ground.${k}') = 'integer'`).join(' AND ')}
    AND ${bursts} BETWEEN 1 AND 100000 AND ${raised} BETWEEN ${GROUND_LIMIT} AND ${bursts}
    AND ${moving} BETWEEN 0 AND ${bursts} AND ${raisedMoving} BETWEEN 0 AND min(${moving}, ${raised})
    AND ${raised} - ${raisedMoving} <= ${bursts} - ${moving} AND ${peak} BETWEEN ${GROUND_LUMA} AND 255
    ELSE 0 END)`;
}

// An explicit pane record takes precedence over the selected mode.
function patternVisibleSql(p) {
  const d = p + 'diagnostics_json';
  return `(CASE WHEN json_type(CASE WHEN json_valid(${d}) THEN ${d} END, '$.visiblePanes') IS NOT NULL
    THEN json_extract(${d}, '$.visiblePanes') IN ('pattern','both')
    ELSE coalesce(${p}mode, '') IN ('','pattern') END)`;
}

// A summary can outlast the bounded event log. Check the whole record
// even for old rows, so a flag without its measurement cannot qualify.
function releaseTurnSql(p) {
  const d = p + 'diagnostics_json';
  const value = k => `json_extract(${d}, '$.releaseTurn.${k}')`;
  const type = k => `json_type(${d}, '$.releaseTurn.${k}')`;
  const number = k => `${type(k)} IN ('integer','real')`;
  const sources = RELEASE_SOURCES.map(s => `'${s}'`).join(',');
  return `(CASE WHEN ${p}frames > 0 AND instr(${d}, '"releaseTurn"') AND json_valid(${d}) THEN
    ${patternVisibleSql(p)} AND ${type('v')} = 'integer' AND ${value('v')} = 1
    AND ${value('source')} IN (${sources}) AND ${value('at')} IN ('center','rim')
    AND ${number('beforePx')} AND ${value('beforePx')} BETWEEN 1 AND 8192
    AND ${number('afterPx')} AND ${value('afterPx')} BETWEEN 1 AND 8192
    AND ${number('angleDeg')} AND ${value('angleDeg')} BETWEEN ${RELEASE_TURN_DEG} AND 180
    AND ${type('samples')} = 'integer' AND ${value('samples')} BETWEEN 1 AND 1000000
    AND ${type('flagged')} = 'integer' AND ${value('flagged')} BETWEEN 1 AND ${value('samples')}
    ELSE 0 END)`;
}

// Mirror visibleRingWrap + ringWrapJump on stored records, including old
// imports. A Time + Color mismatch on its own never qualifies an episode.
function ringWrapSql(p) {
  const d = p + 'diagnostics_json';
  const ints = RING_WRAP_FIELDS.map(k => `json_type(${d}, '$.ringWrap.${k}') = 'integer'`).join(' AND ');
  const [v, copies, period, colors, moved, steps, shift, probes, rows, jumps, hits] =
    RING_WRAP_FIELDS.map(k => `json_extract(${d}, '$.ringWrap.${k}')`);
  return `(CASE WHEN ${p}frames > 0 AND ${p}chart = 'ring' AND ${p}print IN ('jets','fluid')
    AND instr(${d}, '"ringWrap"') AND json_valid(${d}) THEN
    json_extract(${d}, '$.visiblePanes') IN ('pattern','both') AND ${ints} AND ${v} = 1
    AND ${copies} BETWEEN 1 AND 256 AND ${period} BETWEEN 1 AND 24
    AND ${colors} BETWEEN 1 AND 8 AND ${moved} BETWEEN 0 AND ${colors} AND ${moved} <> 1
    AND ${steps} BETWEEN 1 AND 12 AND ${shift} >= 0 AND ${shift} < ${steps}
    AND (${copies} % ${period} <> 0) = (${moved} > 0 OR ${shift} > 0)
    AND ${probes} BETWEEN 0 AND 1000000 AND ${hits} BETWEEN ${RING_WRAP_HITS} AND ${probes}
    AND ${rows} BETWEEN 8 * ${hits} AND 32 * ${probes}
    AND ${jumps} BETWEEN 4 * ${hits} AND ${rows} ELSE 0 END)`;
}

// Unfold draws its own sheet above the regular panes. Mirror the shared
// reader on stored rows. A low-contrast pixel sample alone is inconclusive.
function unfoldSeamSql(p) {
  const d = p + 'diagnostics_json';
  const ints = UNFOLD_SEAM_FIELDS.map(k => `json_type(${d}, '$.unfoldSeams.${k}') = 'integer'`).join(' AND ');
  const [v, phase, at, checks, expected, missing, faint, sampled, weak] =
    UNFOLD_SEAM_FIELDS.map(k => `json_extract(${d}, '$.unfoldSeams.${k}')`);
  return `(CASE WHEN ${p}mode = 'unfold' AND typeof(${p}frames) = 'integer' AND ${p}frames BETWEEN 0 AND 9007199254740991
    AND instr(${d}, '"unfoldSeams"') AND json_valid(${d}) THEN
    ${ints} AND ${v} = 1 AND ${phase} BETWEEN 1 AND 3 AND ${at} BETWEEN 0 AND 1000
    AND ${checks} BETWEEN 1 AND 1000000 AND ${expected} BETWEEN 1 AND 20000
    AND ${missing} >= 0 AND ${faint} >= 0 AND ${missing} + ${faint} BETWEEN 1 AND ${expected}
    AND ${sampled} BETWEEN 0 AND 16 AND ${weak} BETWEEN 0 AND ${sampled} ELSE 0 END)`;
}

// A still may have no animation frames. A finite line patch is direct
// evidence. A flat pole alone requires repeated samples.
function riemannPoleSql(p) {
  const d = p + 'diagnostics_json';
  const type = k => `json_type(${d}, '$.riemannPole.${k}')`;
  const ints = RIEMANN_POLE_FIELDS.filter(k => k !== 'finite').map(k => `${type(k)} = 'integer'`).join(' AND ');
  const [v, probes, holes, radius, inner, outer, finite] =
    RIEMANN_POLE_FIELDS.map(k => `json_extract(${d}, '$.riemannPole.${k}')`);
  return `(CASE WHEN ${p}chart = 'riemann' AND typeof(${p}frames) = 'integer' AND ${p}frames BETWEEN 0 AND 9007199254740991
    AND instr(${d}, '"riemannPole"') AND json_valid(${d}) THEN
    json_extract(${d}, '$.visiblePanes') IN ('pattern','both') AND ${ints} AND ${v} = 1
    AND ${probes} BETWEEN 1 AND 1000000 AND ${holes} BETWEEN 0 AND ${probes}
    AND ${radius} BETWEEN 3 AND 65535 AND ${inner} BETWEEN 0 AND 255 AND ${outer} BETWEEN 0 AND 255
    AND CASE WHEN ${type('finite')} IS NULL THEN ${holes} >= ${RIEMANN_POLE_HITS}
      ELSE ${p}print IN ('weave','kagome') AND ${type('finite')} = 'integer' AND ${finite} BETWEEN 1 AND ${probes}
    END ELSE 0 END)`;
}

// Match readUhpFold on stored measurements. Unknown sites alone are
// not evidence that the edge of the picture ran out of reflections.
function uhpFoldSql(p) {
  const f = p + 'fidelity_json';
  const value = key => `json_extract(${f}, '$.uhpFold.${key}')`;
  const ints = UHP_FOLD_FIELDS.filter(k => k !== 'periodPx')
    .map(k => `json_type(${f}, '$.uhpFold.${k}') = 'integer'`).join(' AND ');
  const n = value('n'), left = value('left'), right = value('right');
  return `(CASE WHEN ${p}frames > 0 AND ${p}chart = 'uhp' AND ${p}print IN ('jets','fluid')
    AND instr(${f}, '"uhpFold"') AND json_valid(${f}) THEN
    ${patternVisibleSql(p)} AND
    ${ints} AND ${n} BETWEEN 1 AND 48
    AND ${left} BETWEEN 0 AND ${n} AND ${right} BETWEEN 0 AND ${n}
    AND ${left} + ${right} > 0 AND ${value('unknown')} BETWEEN 0 AND 2 * ${n} - ${left} - ${right}
    AND ${value('limit')} BETWEEN 1 AND 48 AND ${value('views')} BETWEEN 1 AND 1000000
    AND json_type(${f}, '$.uhpFold.periodPx') IN ('integer','real')
    AND ${value('periodPx')} BETWEEN 0 AND 32768 ELSE 0 END)`;
}

// Preserve the diagnostic measurements ahead of routine grade flags in
// the brief. Zero is the sole negative result, including missing fields.
export function visualPrioritySql(alias = '') {
  const p = alias ? alias + '.' : '';
  return `(CASE WHEN ${surfaceRiskSql(alias)} OR ${tabJumpSql(p)} OR ${fringeSql(p)} OR ${groundSql(p)}
    OR ${emptyGeneratorSql(p)} OR ${uhpFoldSql(p)} OR ${releaseTurnSql(p)} OR ${ringWrapSql(p)}
    OR ${unfoldSeamSql(p)} OR ${riemannPoleSql(p)} THEN 2
    WHEN ${softGradeSql(alias)} OR ${p}ghost_max >= 0.40 THEN 1 ELSE 0 END)`;
}

/** JS mirror of `episodeSlowOrStalledSql` for summary parity and report filtering. */
export function isSlowOrStalledEpisode(ep) {
  if (!ep || typeof ep !== 'object') return false;
  if ((Number(ep.intervalWorstMs) || 0) >= 45) return true;
  if ((Number(ep.frameWorkMaxMs) || 0) >= 40) return true;
  if ((Number(ep.slowFrames) || 0) >= 15) return true;
  if (hasLongDrawGap(ep)) return true;
  const diag = ep.diagnostics && typeof ep.diagnostics === 'object' ? ep.diagnostics : {};
  const presentation = (ep.stood || diag.stood)?.presentation;
  if (presentation?.held > 0 || presentation?.lost > 0) return true;
  const min1s = ep.min1sFps !== undefined ? ep.min1sFps : diag.min1sFps;
  if ((Number(ep.frames) || 0) > 0 && typeof min1s === 'number' && Number.isFinite(min1s) && min1s < 45) return true;
  const maxStall = ep.maxStallMs !== undefined ? ep.maxStallMs : diag.maxStallMs;
  if ((Number(maxStall) || 0) >= 250) return true;
  const wkLate = ep.webkitBegunLate !== undefined ? ep.webkitBegunLate : diag.webkitBegunLate;
  if ((Number(wkLate) || 0) > 0) return true;
  const onset = ep.onsetSkips !== undefined ? ep.onsetSkips : diag.onsetSkips;
  if ((Number(onset) || 0) > 0) return true;
  const gm = ep.gpuMetrics || diag.gpuMetrics || null;
  if (gm && (Number(gm.gpuQueueMsMax) || 0) >= 30) return true;
  return false;
}

export function resolveEpisodeMetricVersion(row, parsedDiag = null) {
  if (row && row.metric_version !== undefined && row.metric_version !== null) {
    const n = parseMetricVersion(row.metric_version);
    if (n !== null) return n;
  }
  const diag = parsedDiag || (row && typeof row.diagnostics_json === 'string' && (row.diagnostics_json.includes('"metricVersion"') || row.diagnostics_json.includes('"telemetryVersion"'))
    ? safeJsonParse(row.diagnostics_json, {})
    : (row && row.diagnostics && typeof row.diagnostics === 'object' ? row.diagnostics : null));
  if (diag) {
    const n = parseMetricVersion(diag.metricVersion ?? diag.telemetryVersion);
    if (n !== null) return n;
  }
  if (row && row.metricVersion !== undefined) {
    const n = parseMetricVersion(row.metricVersion);
    if (n !== null) return n;
  }
  return 1;
}

export function isDeltaBlankEpisode(rowOrEp, parsedDiag = null) {
  const mv = resolveEpisodeMetricVersion(rowOrEp, parsedDiag);
  if (mv >= 2) return true;
  const modeFromCol = rowOrEp && typeof rowOrEp.blank_frames_mode === 'string' ? rowOrEp.blank_frames_mode : '';
  const modeFromEp = rowOrEp && typeof rowOrEp.blankFramesMode === 'string' ? rowOrEp.blankFramesMode : '';
  let mode = modeFromCol || modeFromEp;
  if (!mode) {
    const diag = parsedDiag || (rowOrEp && typeof rowOrEp.diagnostics_json === 'string' && rowOrEp.diagnostics_json.includes('"blankFramesMode"')
      ? safeJsonParse(rowOrEp.diagnostics_json, {})
      : (rowOrEp && rowOrEp.diagnostics && typeof rowOrEp.diagnostics === 'object' ? rowOrEp.diagnostics : null));
    if (diag && typeof diag.blankFramesMode === 'string') mode = diag.blankFramesMode;
  }
  return mode === 'delta' || mode === 'window-delta';
}

export function parseMetricVersionFilter(rawVal) {
  const s = sanitizeStr(rawVal || '', 24).toLowerCase();
  if (!s || s === 'all') return '';
  if (s === 'legacy' || s === 'v1' || s === '1') return '1';
  if (s === 'delta' || s === 'current' || s === '>=2' || s === 'v2+') return '>=2';
  const n = parseMetricVersion(s);
  return n !== null ? String(n) : '';
}

/** The command that replays an episode, in the repository of the page that sent it. */
export function reproCliFor(page, id) {
  if (page === MINI) return ''; // Saved view only. No input trace to replay.
  return page === 'orbiflow'
    ? `node tools/repro-episode.mjs ${id}`
    : `node standalone/fenchel-nielsen/tools/repro-episode.mjs ${id}`;
}

/** The repository a replay command is run in. */
export function reproRepoFor(page) {
  return page === 'orbiflow' || page === MINI ? 'yaroslavvb/orbiflow' : 'yaroslavvb/animated-groups-fable';
}

export function buildReproUrls({ id, startUrlHash, app, origin = '' }) {
  const page = pageOf({ app, origin });
  const ghBase = page === MINI ? GH_MINI : page === 'orbiflow' ? GH_BASE_ORBIFLOW : page === 'simple' ? GH_BASE_SIMPLE : GH_BASE_CUT;
  const ssBase = page === MINI ? SS_MINI : page === 'orbiflow' ? SPACESHEEP_BASE_ORBIFLOW : SPACESHEEP_BASE;
  const cleanHash = sanitizeHash(startUrlHash || '', 1024);
  const ssHash = cleanHash.replace(/[^A-Za-z0-9_.=&/%-]/g, (ch) =>
    '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')
  );
  const suffix = id !== undefined && id !== null && id !== '' ? `repro=${id}` : '';
  const ghFrag = [cleanHash, suffix].filter(Boolean).join('&');
  const ssFrag = [ssHash, suffix].filter(Boolean).join('&');
  return {
    githubPages: ghFrag ? `${ghBase}#${ghFrag}` : ghBase,
    spacesheep: ssFrag ? `${ssBase}#${ssFrag}` : ssBase,
  };
}

export function computeRowMaxDelayMs(row) {
  return round2(Math.max(
    Number(row.handover_max_ms) || 0,
    Number(row.frame_work_max_ms) || 0,
    Number(row.interval_worst_ms) || 0,
    Number(row.max_shown_late_ms) || 0
  ));
}

// Stay within D1's column limit. Pass candidate events as text so malformed
// legacy JSON cannot fail the query. Extract the episode's device fields once.
export const COMPACT_EPISODE_SELECT = `
  json_array(
    CASE WHEN instr(trace_json, '"drag"') OR instr(trace_json, '"wheel"') OR instr(trace_json, '"zoom"')
      OR (instr(trace_json, '"play"') AND instr(trace_json, '"actualMs"'))
      THEN trace_json END,
    CASE WHEN skips > 0 AND (
      (duration_ms > 0 AND (reason IN ('hidden', 'pagehide') OR instr(diagnostics_json, '"hidden"')))
      OR instr(skip_events_json, '"clockTiming"') OR instr(skip_events_json, '"clock"'))
      THEN skip_events_json END,
    CASE WHEN instr(pop_events_json, '"viewport-clip"') THEN pop_events_json END,
    json_extract(CASE WHEN json_valid(device_json) THEN device_json END, '$.vp', '$.dpr', '$.ip', '$.loc'),
    CASE WHEN pops > 0 AND json_valid(pop_events_json) THEN
      CASE WHEN json_type(pop_events_json) = 'array' THEN json_array_length(pop_events_json) END
    END
  ) AS compact_evidence_json,
  id, ts, received_at, episode_start_ts, duration_ms, session_id, device_id, device_name,
  host, origin, app, build_id, mark_face, pacer_div, draw_hz,
  reason, sig, kind, print, chart, mode, jets_look,
  zoom, tier, tier_min, tier_max, tier_changes,
  toy, decomposing, playing, start_url_hash, url_hash,
  frames, skips, total_skips, pops, total_pops, pop_readbacks, max_pop_score,
  fid_grade, fid_worst_grade, fid_ppt, fid_worst_ppt,
  dye_res, sim_res, drs_scale, child_active, gpu_ready, fid_source, canvas_px, display_filter, bloom_levels,
  by_method, fps, hz, slow_frames,
  handover_usual_ms, handover_max_ms, frame_work_usual_ms, frame_work_max_ms,
  interval_p50_ms, interval_p95_ms, interval_p99_ms, interval_worst_ms,
  shown_latency_ms, max_shown_late_ms, primary_action,
  actions_json, causes_json, anomalies_json,
  CASE WHEN LENGTH(pop_events_json) > 2 AND json_valid(pop_events_json)
    THEN (SELECT json_group_object(sample_kind, n) FROM (
      SELECT CASE WHEN ev.type = 'object' THEN json_extract(ev.value, '$.kind') END AS sample_kind,
             COUNT(*) AS n
      FROM json_each(pop_events_json) AS ev
      GROUP BY 1
    ) WHERE typeof(sample_kind) = 'text' AND length(sample_kind) BETWEEN 1 AND 48)
    ELSE NULL END AS pop_causes_json,
  CASE WHEN json_valid(fidelity_json) THEN
    json_extract(fidelity_json, '$.ghostFrames', '$.ghostSamples', '$.ghostLostDetail', '$.generatorMarks',
      '$.ghostMovingFrames', '$.ghostShutterFrames', '$.imageSamples', '$.imageSource', '$.blankProbes',
      '$.regionPpt', '$.peakRegionPpt', '$.dyeFootprintCssPx', '$.peakDyeFootprintCssPx', '$.uhpFold')
    ELSE NULL END AS ghost_window_json,
  CASE WHEN LENGTH(COALESCE(diagnostics_json, '')) > 2 AND diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json)
       THEN json_extract(diagnostics_json, '$.gpuMetrics') ELSE NULL END AS gpu_metrics_json,
  CASE WHEN LENGTH(COALESCE(diagnostics_json, '')) > 2 AND diagnostics_json LIKE '%"ui"%' AND json_valid(diagnostics_json)
       THEN json_extract(diagnostics_json, '$.ui') ELSE NULL END AS ui_json,
  CASE WHEN LENGTH(COALESCE(diagnostics_json, '')) > 2
       AND (
         diagnostics_json LIKE '%"fpsMotion"%' OR diagnostics_json LIKE '%"min1sFps"%'
         OR diagnostics_json LIKE '%"lostPictures"%' OR diagnostics_json LIKE '%"skipRuns"%'
         OR diagnostics_json LIKE '%"stood"%' OR diagnostics_json LIKE '%"verySlowFrames"%'
         OR diagnostics_json LIKE '%"stallCount"%' OR diagnostics_json LIKE '%"maxStallMs"%'
         OR diagnostics_json LIKE '%"onsetSkips"%' OR diagnostics_json LIKE '%"onsetWorstMs"%'
         OR diagnostics_json LIKE '%"webkitBegunLate"%' OR diagnostics_json LIKE '%"longTasks"%'
         OR diagnostics_json LIKE '%"maxLongTaskMs"%' OR diagnostics_json LIKE '%"firstInteractionMs"%'
         OR diagnostics_json LIKE '%"inputToHandoffMs"%' OR diagnostics_json LIKE '%"inputToShownMs"%'
         OR diagnostics_json LIKE '%"skipBreakdown"%' OR diagnostics_json LIKE '%"loadContext"%'
         OR diagnostics_json LIKE '%"panDrift"%' OR diagnostics_json LIKE '%"transportTrim"%'
         OR diagnostics_json LIKE '%"surfaceView"%' OR diagnostics_json LIKE '%"jetMotion"%'
         OR diagnostics_json LIKE '%"producer"%' OR diagnostics_json LIKE '%"causeCounts"%'
         OR diagnostics_json LIKE '%ViewportFits"%' OR diagnostics_json LIKE '%"surfaceAliasQueued"%'
         OR diagnostics_json LIKE '%"copyChecks"%' OR diagnostics_json LIKE '%"layoutChecks"%'
         OR diagnostics_json LIKE '%"skipMeter"%' OR diagnostics_json LIKE '%"zoomRange"%'
         OR diagnostics_json LIKE '%"playBoundary"%' OR diagnostics_json LIKE '%"cutBands"%'
         OR diagnostics_json LIKE '%"tcTabs"%' OR diagnostics_json LIKE '%"visiblePanes"%'
         OR diagnostics_json LIKE '%"cameraResponse"%' OR diagnostics_json LIKE '%"releaseTurn"%'
         OR instr(diagnostics_json, '"unfoldSeams"')
       )
       AND json_valid(diagnostics_json)
       THEN json_array(
         json(json_extract(
           diagnostics_json,
           '$.fpsMotion',
           '$.min1sFps',
           '$.lostPictures',
           '$.skipRuns',
           '$.stood',
           '$.verySlowFrames',
           '$.stallCount',
           '$.maxStallMs',
           '$.onsetSkips',
           '$.onsetWorstMs',
           '$.webkitBegunLate',
           '$.longTasks',
           '$.maxLongTaskMs',
           '$.firstInteractionMs',
           '$.inputToHandoffMs',
           '$.firstDraw.inputToHandoffMs',
           '$.inputToShownMs',
           '$.firstDraw.inputToShownMs',
           '$.skipBreakdown',
           '$.loadContext',
           '$.panDrift',
           '$.transportTrim',
           '$.surfaceView',
           '$.jetMotion',
           '$.producer',
           '$.causeCounts',
           '$.patternViewportFits',
           '$.surfaceViewportFits',
           '$.surfaceAliasQueued',
           '$.surfaceAliasChecks',
           '$.surfaceAliasRisks',
           '$.copyChecks',
           '$.unalignedChecks',
           '$.layoutChecks',
           '$.figureChecks',
           '$.skipMeter',
           '$.zoomRange',
           '$.playBoundary',
           '$.cutBands',
           '$.tcTabs',
           '$.visiblePanes',
           '$.cameraResponse',
           '$.visibleCopyChecks',
           '$.releaseTurn', '$.ringWrap', '$.unfoldSeams', '$.riemannPole', '$.hitches'
         )),
         (CASE WHEN json_type(diagnostics_json, '$.min1sFps') IS NOT NULL THEN 1 ELSE 0 END)
         + (CASE WHEN json_type(diagnostics_json, '$.firstInteractionMs') IS NOT NULL THEN 2 ELSE 0 END)
         + (CASE WHEN json_type(diagnostics_json, '$.inputToHandoffMs') IS NOT NULL THEN 4 ELSE 0 END)
         + (CASE WHEN json_type(diagnostics_json, '$.inputToShownMs') IS NOT NULL THEN 8 ELSE 0 END)
         + (CASE WHEN json_type(diagnostics_json, '$.visiblePanes') IS NOT NULL THEN 16 ELSE 0 END)
         + (CASE WHEN json_type(diagnostics_json, '$.firstDraw.inputToHandoffMs') IS NOT NULL THEN 32 ELSE 0 END)
         + (CASE WHEN json_type(diagnostics_json, '$.firstDraw.inputToShownMs') IS NOT NULL THEN 64 ELSE 0 END),
         json_extract(diagnostics_json, '$.popRule'),
         json_extract(diagnostics_json, '$.pptRule')
       ) ELSE NULL END AS compact_diag_json,
  CASE WHEN LENGTH(COALESCE(diagnostics_json, '')) > 2 AND (diagnostics_json LIKE '%"metricVersion"%' OR diagnostics_json LIKE '%"telemetryVersion"%') AND json_valid(diagnostics_json)
       THEN CAST(COALESCE(json_extract(diagnostics_json, '$.metricVersion'), json_extract(diagnostics_json, '$.telemetryVersion')) AS INTEGER) ELSE 1 END AS metric_version,
  CASE WHEN LENGTH(COALESCE(diagnostics_json, '')) > 2 AND diagnostics_json LIKE '%"blankFramesMode"%' AND json_valid(diagnostics_json)
       THEN COALESCE(json_extract(diagnostics_json, '$.blankFramesMode'), '') ELSE '' END AS blank_frames_mode,
  ghost_max, ghost_grade, ghost_step_px, ghost_copies, mprt_blur_px, scroll_vel_px, shutter_covered_pct,
  img_sharpness, center_sharpness, edge_sharpness, center_blur_ratio, luma_mean, luma_std, flat_frac, white_frac, black_frac, seam_score, blank_frames,
  view_switch_ms, anomaly_count
`;

// GPU work can cross the frame budget while the submission clock stays
// regular. Backpressure alone also includes some real late presentations.
// Require both counts to agree, with no independent presentation evidence.
function annotateGpuEstimates(ep, breakdown) {
  const gpu = ep.causes?.gpu;
  if (!(gpu > 0) || ep.causes.unknown || breakdown?.gpuBackpressure !== gpu || breakdown.unknown || ep.by !== 'handover' ||
      ep.stood?.presentation || ep.inputToShownMs != null || Number.isFinite(ep.firstDraw?.inputToShownMs) ||
      ep.shownLatencyMs > 0 || ep.maxShownLateMs > 0 ||
      ep.causes['shown-held'] || ep.causes['shown-lost'] || ep.causes.screen || breakdown.displayExternal) return;
  for (const counts of [ep.causes, breakdown]) {
    const values = Object.values(counts);
    if (!values.every(n => Number.isSafeInteger(n) && n >= 0) ||
        values.reduce((sum, n) => sum + n, 0) !== ep.skips) return;
  }
  ep.gpuEstimatedSkips = gpu;
  if (gpu === ep.skips) ep.gpuAttributedOnly = true;
}

export function rowToEpisode(row, deviceMap = null, { compact = false, geoMap = null } = {}) {
  const devRow = deviceMap && row.device_id ? deviceMap.get(row.device_id) : null;
  const evidence = compact ? safeJsonParse(row.compact_evidence_json, null) : null;
  const [vpAtDraw, dprAtDraw, ip, loc] = evidence?.[3] ?? [];
  const parsedDev = compact ? { vp: vpAtDraw, dpr: dprAtDraw, ip, loc } : safeJsonParse(row.device_json, {});
  const deviceLabel = (
    (devRow && (devRow.alias || devRow.auto_name)) ||
    row.device_name ||
    parsedDev.autoName ||
    row.device_id ||
    'Unknown device'
  );
  const os = (devRow && devRow.os) || parsedDev.os || 'Unknown';
  const browser = (devRow && devRow.browser) || parsedDev.browser || 'Unknown';
  const gpu = (devRow && devRow.gpu) || parsedDev.gpu || '';
  // A resize or another tab updates the shared device row. It must not
  // change the viewport of an earlier episode on that device.
  const vp = parsedDev.vp || devRow?.vp || '';
  const dpr = Number(parsedDev.dpr) || Number(devRow?.dpr) || 1;
  const deviceClass = (devRow && devRow.device_class) || parsedDev.deviceClass || 'desktop';
  const clientIp = row.client_ip || parsedDev.ip || '';
  const clientLocation = row.client_loc || parsedDev.loc || lookupApproxLocation(geoMap, clientIp) || '';
  const rawStartHash = row.start_url_hash || row.url_hash || '';
  const rawUrlHash = row.url_hash || row.start_url_hash || '';
  const startUrlHash = rawStartHash ? sanitizeHash(rawStartHash, 1024) : '';
  const urlHash = rawUrlHash === rawStartHash ? startUrlHash : (rawUrlHash ? sanitizeHash(rawUrlHash, 1024) : '');
  const handoverMaxMs = round2(row.handover_max_ms || 0);

  const parsedFidelity = compact ? {} : safeJsonParse(row.fidelity_json, {});
  const parsedDiag = compact ? {} : safeJsonParse(row.diagnostics_json, {});
  const gpuMetrics = compact
    ? (row.gpu_metrics_json ? safeJsonParse(row.gpu_metrics_json, null) : null)
    : (parsedDiag.gpuMetrics || null);
  const uiState = compact
    ? (row.ui_json ? safeJsonParse(row.ui_json, null) : null)
    : (parsedDiag.ui || null);
  const stoodVal = compact ? null : (parsedDiag.stood || null);
  const tierEvents = compact ? [] : safeJsonParse(row.tier_events_json, []);
  const popEvents = compact ? [] : safeJsonParse(row.pop_events_json, []);
  const nearMissPops = compact ? [] : safeJsonParse(row.near_miss_pops_json, []);
  const durationMs = Number(row.duration_ms || 0);
  const tsVal = Number(row.ts);
  const episodeStartTs = Number(row.episode_start_ts || 0) || Math.max(0, tsVal - durationMs);
  const tierVal = Number(row.tier ?? 0);
  const tierMin = row.tier_min !== null && row.tier_min !== undefined ? Number(row.tier_min) : tierVal;
  const tierMax = row.tier_max !== null && row.tier_max !== undefined ? Number(row.tier_max) : tierVal;
  const tierChanges = Number(row.tier_changes ?? tierEvents.length ?? 0);
  const pops = Number(row.pops ?? 0);
  const fidPpt = row.fid_ppt !== null && row.fid_ppt !== undefined ? Number(row.fid_ppt) : (parsedFidelity.ppt ?? null);
  const fidWorstPpt = row.fid_worst_ppt !== null && row.fid_worst_ppt !== undefined ? Number(row.fid_worst_ppt) : (parsedFidelity.worstPpt ?? fidPpt);
  const metricVersion = (compact && typeof row.metric_version === 'number' && row.metric_version >= 1)
    ? row.metric_version
    : resolveEpisodeMetricVersion(row, compact ? null : parsedDiag);
  const rawBlankMode = compact ? (row.blank_frames_mode || '') : (parsedDiag.blankFramesMode || row.blank_frames_mode || '');
  const isDeltaBlank = metricVersion >= 2 || rawBlankMode === 'delta' || rawBlankMode === 'window-delta';
  const blankFramesMode = rawBlankMode || (isDeltaBlank ? 'window-delta' : 'legacy-unversioned');
  const rawAppVal = row.app !== null && row.app !== undefined ? String(row.app).trim() : '';
  const appAmbiguous = (rawAppVal === 'orbiflow' || rawAppVal === 'cut' || rawAppVal === 'simple')
    ? false
    : isAmbiguousAppValue(rawAppVal);
  const resolvedApp = appAmbiguous ? '' : rawAppVal;

  const base = {
    id: Number(row.id),
    ts: tsVal,
    receivedAt: Number(row.received_at),
    episodeStartTs,
    durationMs,
    sessionId: row.session_id || '',
    deviceId: row.device_id || '',
    deviceName: row.device_name || '',
    deviceLabel,
    deviceClass,
    os,
    browser,
    gpu,
    vp,
    dpr,
    clientIp,
    clientLocation,
    host: row.host || 'unknown',
    origin: row.origin || '',
    app: resolvedApp,
    ...(appAmbiguous ? { appAmbiguous: true } : {}),
    page: pageOf({ app: resolvedApp, origin: row.origin }),
    buildId: row.build_id || '',
    metricVersion,
    blankFramesMode,
    markFace: row.mark_face || '',
    pacerDiv: Number(row.pacer_div || parsedDiag.pacerDiv || 1),
    drawHz: Number(row.draw_hz) > 0 ? Number(row.draw_hz) : null,
    reason: row.reason || '',
    sig: row.sig || '',
    kind: row.kind || '',
    print: row.print || '',
    chart: row.chart || '',
    mode: row.mode || '',
    jetsLook: row.jets_look || '',
    zoom: Number(row.zoom ?? 1),
    tier: tierVal,
    tierMin,
    tierMax,
    tierChanges,
    toy: !!row.toy,
    decomposing: !!row.decomposing,
    playing: !!row.playing,
    startUrlHash,
    urlHash,
    frames: Number(row.frames || 0),
    skips: Number(row.skips || 0),
    totalSkips: Number(row.total_skips || 0),
    pops,
    totalPops: Number(row.total_pops || 0),
    popReadbacks: Number(row.pop_readbacks ?? parsedFidelity.readbacks ?? 0),
    maxPopScore: Number(row.max_pop_score ?? parsedFidelity.maxScore ?? 0),
    // Ingest historically wrote “sharp” into the JSON even when neither grade was sent.
    // Preserve legacy fields while distinguishing that default from a measured grade.
    ...(!row.fid_grade && !row.fid_worst_grade ? { fidGradeReported: false } : {}),
    fidGrade: row.fid_grade || parsedFidelity.grade || '',
    fidWorstGrade: row.fid_worst_grade || parsedFidelity.worstGrade || row.fid_grade || '',
    fidPpt,
    fidWorstPpt,
    simPpt: parsedFidelity.simPpt ?? null,
    dyeRes: Number(row.dye_res ?? parsedFidelity.dyeRes ?? 0),
    simRes: Number(row.sim_res ?? parsedFidelity.simRes ?? 0),
    drsScale: Number(row.drs_scale ?? parsedFidelity.drsScale ?? 1),
    childActive: !!(row.child_active ?? parsedFidelity.childActive),
    gpuReady: !!(row.gpu_ready ?? parsedFidelity.gpuReady),
    fidSource: row.fid_source || parsedFidelity.source || '',
    canvasPx: row.canvas_px || parsedFidelity.canvasPx || '',
    displayFilter: row.display_filter || parsedFidelity.displayFilter || '',
    bloomLevels: Number(row.bloom_levels ?? parsedFidelity.bloomLevels ?? 0),
    ghostMax: round3(row.ghost_max ?? parsedFidelity.ghostMax ?? 0),
    ghostGrade: row.ghost_grade || parsedFidelity.ghostGrade || '',
    ghostStepPx: round2(row.ghost_step_px ?? parsedFidelity.ghostStepPx ?? 0),
    ghostCopies: round2(row.ghost_copies ?? parsedFidelity.ghostCopies ?? 1),
    mprtBlurPx: round2(row.mprt_blur_px ?? parsedFidelity.mprtBlurPx ?? 0),
    scrollVelPx: round1(row.scroll_vel_px ?? parsedFidelity.scrollVelPx ?? 0),
    shutterCoveredPct: round1(row.shutter_covered_pct ?? parsedFidelity.shutterCoveredPct ?? 100),
    imgSharpness: round3(row.img_sharpness ?? parsedFidelity.imgSharpness ?? 0),
    centerSharpness: round3(row.center_sharpness ?? parsedFidelity.centerSharpness ?? 0),
    edgeSharpness: round3(row.edge_sharpness ?? parsedFidelity.edgeSharpness ?? 0),
    centerBlurRatio: round3(row.center_blur_ratio ?? parsedFidelity.centerBlurRatio ?? 1),
    lumaMean: round3(row.luma_mean ?? parsedFidelity.lumaMean ?? 0),
    lumaStd: round3(row.luma_std ?? parsedFidelity.lumaStd ?? 0),
    flatFrac: round3(row.flat_frac ?? parsedFidelity.flatFrac ?? 0),
    whiteFrac: round3(row.white_frac ?? parsedFidelity.whiteFrac ?? 0),
    blackFrac: round3(row.black_frac ?? parsedFidelity.blackFrac ?? 0),
    seamScore: round3(row.seam_score ?? parsedFidelity.seamScore ?? 0),
    blankFrames: Number(row.blank_frames ?? parsedFidelity.blankFrames ?? 0),
    viewSwitchMs: round1(row.view_switch_ms ?? parsedFidelity.viewSwitchMs ?? 0),
    anomalyCount: Number(row.anomaly_count ?? parsedFidelity.anomalyCount ?? 0),
    anomalies: safeJsonParse(row.anomalies_json, []),
    gpuMetrics,
    ...(uiState ? { ui: uiState } : {}),
    by: row.by_method || '',
    fps: Number(row.fps || 0),
    hz: Number(row.hz || 60),
    slowFrames: Number(row.slow_frames || 0),
    handoverUsualMs: round2(row.handover_usual_ms || 0),
    handoverMaxMs,
    maxHandoverMs: handoverMaxMs,
    frameWorkUsualMs: round2(row.frame_work_usual_ms || 0),
    frameWorkMaxMs: round2(row.frame_work_max_ms || 0),
    intervalP50Ms: round2(row.interval_p50_ms || 0),
    intervalP95Ms: round2(row.interval_p95_ms || 0),
    intervalP99Ms: round2(row.interval_p99_ms || 0),
    intervalWorstMs: round2(row.interval_worst_ms || 0),
    shownLatencyMs: round2(row.shown_latency_ms || 0),
    maxShownLateMs: round2(row.max_shown_late_ms || 0),
    maxDelayMs: computeRowMaxDelayMs(row),
    primaryAction: row.primary_action || '',
    actions: safeJsonParse(row.actions_json, []),
    causes: episodeCauses(safeJsonParse(row.causes_json, {}), Number(row.skips || 0)),
  };

  // Only the episode window distinguishes a clean run from missing data.
  // The older nested ghost object contains a cumulative count.
  const ghostWindow = compact ? safeJsonParse(row.ghost_window_json, null)
    : [parsedFidelity.ghostFrames, parsedFidelity.ghostSamples, parsedFidelity.ghostLostDetail, parsedFidelity.generatorMarks,
      parsedFidelity.ghostMovingFrames, parsedFidelity.ghostShutterFrames,
      parsedFidelity.imageSamples, parsedFidelity.imageSource, parsedFidelity.blankProbes];
  if (Array.isArray(ghostWindow)) {
    const fold = uhpFoldForView(base, compact ? ghostWindow[13] : parsedFidelity.uhpFold);
    if (fold) (compact ? base : parsedFidelity).uhpFold = fold;
    else if (!compact) delete parsedFidelity.uhpFold;
    Object.assign(base, imageCoverage(ghostWindow[6], ghostWindow[7]));
    if (Number.isSafeInteger(ghostWindow[8]) && ghostWindow[8] >= 0) base.blankProbes = ghostWindow[8];
    if (compact) Object.assign(base, dyeSampling({
      regionPpt: ghostWindow[9], peakRegionPpt: ghostWindow[10],
      dyeFootprintCssPx: ghostWindow[11], peakDyeFootprintCssPx: ghostWindow[12],
    }));
    if (base.imageSamples === 0) {
      // SQL keeps its numeric defaults for old aggregate queries.
      for (const k of IMAGE_FIELDS) base[k] = parsedFidelity[k] = null;
    }
    if (Number.isSafeInteger(ghostWindow[0]) && ghostWindow[0] >= 0) base.ghostFrames = ghostWindow[0];
    if (Number.isSafeInteger(ghostWindow[1]) && ghostWindow[1] >= 0) base.ghostSamples = ghostWindow[1];
    if (ghostWindow[2] === true) base.ghostLostDetail = true;
    const shutter = sanitizeGhostShutter(ghostWindow[4], ghostWindow[5], base.ghostSamples);
    if (shutter) {
      Object.assign(base, shutter);
      if (!compact) Object.assign(parsedFidelity, shutter);
    } else if (!compact) {
      delete parsedFidelity.ghostMovingFrames;
      delete parsedFidelity.ghostShutterFrames;
    }
    const marks = sanitizeGeneratorMarks(ghostWindow[3], base);
    if (marks) base.generatorMarks = marks;
    if (!compact && parsedFidelity.generatorMarks !== undefined) {
      if (marks) parsedFidelity.generatorMarks = marks;
      else delete parsedFidelity.generatorMarks;
    }
  }

  if (compact) {
    if (evidence?.[0]) {
      const trace = safeJsonParse(evidence[0], []);
      if (Array.isArray(trace)) Object.assign(base, dragEvidence({ trace }), wheelEvidence({ trace }), playEvidence({ trace }));
    }
    if (evidence?.[1]) {
      const skipEvents = safeJsonParse(evidence[1], []);
      const frameClock = frameClockOf({ skipEvents, skips: base.skips });
      if (frameClock) base.frameClock = frameClock;
      const tail = tailSkipsOf({ skipEvents }, base.reason, uiState?.hidden, durationMs);
      if (tail) base.tailSkips = tail;
    }
    if (evidence?.[2]) {
      const clips = viewportClips({ popEvents: safeJsonParse(evidence[2], []), anomalies: base.anomalies });
      if (clips.length) base.viewportClips = clips;
    }
    // Counts of retained pop records, separate from the full pop counter.
    if (row.pop_causes_json) base.popCauses = safeJsonParse(row.pop_causes_json, {});
    // Match the full export's array length. An unnamed or incomplete
    // record occupies a slot even when it supplies no detector name.
    const retained = evidence?.[4];
    if (Number.isSafeInteger(retained) && retained >= 0 &&
        Number.isSafeInteger(pops) && pops <= 100000000 && pops > retained) {
      base.popsOmitted = pops - retained;
    }
    if (row.compact_diag_json) {
      const packed = safeJsonParse(row.compact_diag_json, null);
      if (Array.isArray(packed) && Array.isArray(packed[0])) {
        const d = packed[0];
        const flags = Number(packed[1]) || 0;
        if (packed[2] > 0) base.popRule = packed[2];
        if (packed[3] > 0) base.pptRule = packed[3];
        if (typeof d[0] === 'number') base.fpsMotion = d[0];
        if (flags & 1) base.min1sFps = typeof d[1] === 'number' ? d[1] : null;
        if (typeof d[2] === 'number') base.lostPictures = d[2];
        if (typeof d[3] === 'number') base.skipRuns = d[3];
        if (d[4] && typeof d[4] === 'object' && Array.isArray(d[4].by)) base.stood = d[4];
        if (typeof d[5] === 'number') base.verySlowFrames = d[5];
        if (typeof d[6] === 'number') base.stallCount = d[6];
        if (typeof d[7] === 'number') base.maxStallMs = d[7];
        if (typeof d[8] === 'number') base.onsetSkips = d[8];
        if (typeof d[9] === 'number') base.onsetWorstMs = d[9];
        if (typeof d[10] === 'number') base.webkitBegunLate = d[10];
        if (typeof d[11] === 'number') base.longTasks = d[11];
        if (typeof d[12] === 'number') base.maxLongTaskMs = d[12];
        if (flags & 2) base.firstInteractionMs = typeof d[13] === 'number' ? d[13] : null;
        // json_extract returns SQL NULL for both an absent key and JSON
        // null. Match the full read's fallback only for an absent peak.
        if (flags & (32 | 64)) base.firstDraw = {};
        if (flags & 32) base.firstDraw.inputToHandoffMs = Number.isFinite(d[15]) ? d[15] : null;
        if (flags & 64) base.firstDraw.inputToShownMs = Number.isFinite(d[17]) ? d[17] : null;
        if (flags & 4) base.inputToHandoffMs = Number.isFinite(d[14]) ? d[14] : null;
        else if (flags & 32) base.inputToHandoffMs = base.firstDraw.inputToHandoffMs;
        if (flags & 8) base.inputToShownMs = Number.isFinite(d[16]) ? d[16] : null;
        else if (flags & 64) base.inputToShownMs = base.firstDraw.inputToShownMs;
        if (d[18] && typeof d[18] === 'object' && !Array.isArray(d[18])) base.skipBreakdown = d[18];
        const load = sanitizeLoadContext(d[19]);
        if (load) base.loadContext = load;
        const pan = sanitizePanDrift(d[20]);
        if (pan) base.panDrift = pan;
        const trim = sanitizeTransportTrim(d[21]);
        if (trim) base.transportTrim = trim;
        const drawing = sanitizeSurfaceView(d[22]);
        if (drawing) base.surfaceView = drawing;
        const jetMotion = sanitizeJetMotion(d[23]);
        if (jetMotion) base.jetMotion = jetMotion;
        if (d[24] === 'human') base.producer = 'human';
        if (d[25] != null) base.causeCounts = episodeCauses(d[25], base.skips);
        if (Number.isSafeInteger(d[26]) && d[26] >= 0) base.patternViewportFits = d[26];
        if (Number.isSafeInteger(d[27]) && d[27] >= 0) base.surfaceViewportFits = d[27];
        Object.assign(base, surfaceAliasCounts({ surfaceAliasQueued: d[28], surfaceAliasChecks: d[29], surfaceAliasRisks: d[30] }));
        Object.assign(base, figureCounts({ copyChecks: d[31], unalignedChecks: d[32], layoutChecks: d[33],
          figureChecks: d[34], visibleCopyChecks: d[42] }));
        const skipMeter = skipMeterReading(d[35]);
        if (skipMeter) base.skipMeter = skipMeter;
        // The final zoom alone cannot qualify a nearby fixed-camera reading.
        const zr = d[36];
        const playBoundary = readPlayBoundary(d[37], durationMs, base.skips);
        if (playBoundary) base.playBoundary = playBoundary;
        const cutBands = readCutBands(d[38]);
        if (cutBands) base.cutBands = cutBands;
        const tcTabs = readTcTabs(d[39]);
        if (tcTabs) base.tcTabs = tcTabs;
        // json_extract maps both absent and explicitly null values to null.
        if (flags & 16) base.visiblePanes = sanitizeVisiblePanes(d[40]);
        const response = readCameraResponse({ cameraResponse: d[41] });
        if (response) base.cameraResponse = response;
        const turn = readReleaseTurn(d[43]);
        if (turn) base.releaseTurn = turn;
        const wrap = visibleRingWrap(base, d[44]);
        if (wrap) base.ringWrap = wrap;
        const seams = d[45] && recordedUnfoldSeams({ mode: base.mode, frames: row.frames, unfoldSeams: d[45] });
        if (seams) base.unfoldSeams = seams;
        const pole = d[46] && recordedRiemannPole({ chart: base.chart, print: base.print, frames: row.frames,
          visiblePanes: base.visiblePanes, riemannPole: d[46] });
        if (pole) base.riemannPole = pole;
        if (Number.isSafeInteger(d[47]) && d[47] >= 0) base.hitches = d[47];
        if (['jets', 'fluid'].includes(base.print) && Number.isFinite(zr?.min) &&
            Number.isFinite(zr?.max) && zr.min !== zr.max) base.jetsZoomChanged = true;
      }
    }
    const breakdown = episodeBreakdown(base.skipBreakdown, base.skips, base.causes?.screen);
    if (breakdown) base.skipBreakdown = breakdown;
    if (hasLongDrawGap(base)) base.longDrawGap = true;
    annotateGpuEstimates(base, breakdown);
    return base;
  }

  if (parsedDiag.producer === 'human') base.producer = 'human';
  if ('jetMotion' in parsedDiag) {
    const jetMotion = sanitizeJetMotion(parsedDiag.jetMotion);
    if (jetMotion) base.jetMotion = parsedDiag.jetMotion = jetMotion;
    else delete parsedDiag.jetMotion;
  }
  if ('surfaceView' in parsedDiag) {
    const drawing = sanitizeSurfaceView(parsedDiag.surfaceView);
    if (drawing) base.surfaceView = drawing;
    else delete parsedDiag.surfaceView;
  }
  if ('visiblePanes' in parsedDiag) {
    base.visiblePanes = parsedDiag.visiblePanes = sanitizeVisiblePanes(parsedDiag.visiblePanes);
  }
  if ('cameraResponse' in parsedDiag) {
    const response = readCameraResponse(parsedDiag);
    if (response) base.cameraResponse = parsedDiag.cameraResponse = response;
    else delete parsedDiag.cameraResponse;
  }
  if (parsedDiag.prevView?.visiblePanes !== undefined) {
    parsedDiag.prevView.visiblePanes = sanitizeVisiblePanes(parsedDiag.prevView.visiblePanes);
  }
  // Validate the same groups on full reads as in the compact projection.
  if ('tcTabs' in parsedDiag) {
    const tabs = readTcTabs(parsedDiag.tcTabs);
    if (tabs) parsedDiag.tcTabs = tabs;
    else delete parsedDiag.tcTabs;
  }
  if ('cutBands' in parsedDiag) {
    const bands = readCutBands(parsedDiag.cutBands);
    if (bands) parsedDiag.cutBands = bands;
    else delete parsedDiag.cutBands;
  }
  if ('surfaceAliasRisks' in parsedDiag && surfaceAliasCounts(parsedDiag).surfaceAliasRisks == null) {
    delete parsedDiag.surfaceAliasRisks;
    delete parsedDiag.surfaceAliasChecks;
    delete parsedDiag.surfaceAliasQueued;
  }
  if ('transportTrim' in parsedDiag) {
    const trim = sanitizeTransportTrim(parsedDiag.transportTrim);
    if (trim) base.transportTrim = parsedDiag.transportTrim = trim;
    else delete parsedDiag.transportTrim;
  }
  if ('panDrift' in parsedDiag) {
    const pan = sanitizePanDrift(parsedDiag.panDrift);
    if (pan) base.panDrift = parsedDiag.panDrift = pan;
    else delete parsedDiag.panDrift;
  }
  if ('releaseTurn' in parsedDiag) {
    const turn = readReleaseTurn(parsedDiag.releaseTurn);
    if (turn) base.releaseTurn = parsedDiag.releaseTurn = turn;
    else delete parsedDiag.releaseTurn;
  }
  if ('ringWrap' in parsedDiag) {
    const wrap = visibleRingWrap(base, parsedDiag.ringWrap);
    if (wrap) base.ringWrap = parsedDiag.ringWrap = wrap;
    else delete parsedDiag.ringWrap;
  }
  if ('unfoldSeams' in parsedDiag) {
    const seams = recordedUnfoldSeams({ mode: base.mode, frames: row.frames, diagnostics: parsedDiag });
    if (seams) base.unfoldSeams = parsedDiag.unfoldSeams = seams;
    else delete parsedDiag.unfoldSeams;
  }
  if ('riemannPole' in parsedDiag) {
    const pole = recordedRiemannPole({ chart: base.chart, print: base.print, frames: row.frames, diagnostics: parsedDiag });
    if (pole) base.riemannPole = parsedDiag.riemannPole = pole;
    else delete parsedDiag.riemannPole;
  }
  if ('loadContext' in parsedDiag) {
    const load = sanitizeLoadContext(parsedDiag.loadContext);
    if (load) base.loadContext = parsedDiag.loadContext = load;
    else delete parsedDiag.loadContext;
  }
  if (typeof parsedDiag.fpsMotion === 'number' && Number.isFinite(parsedDiag.fpsMotion)) base.fpsMotion = parsedDiag.fpsMotion;
  if ('min1sFps' in parsedDiag) base.min1sFps = typeof parsedDiag.min1sFps === 'number' && Number.isFinite(parsedDiag.min1sFps) ? parsedDiag.min1sFps : null;
  if (typeof parsedDiag.lostPictures === 'number' && Number.isFinite(parsedDiag.lostPictures)) base.lostPictures = parsedDiag.lostPictures;
  if (typeof parsedDiag.skipRuns === 'number' && Number.isFinite(parsedDiag.skipRuns)) base.skipRuns = parsedDiag.skipRuns;
  if (parsedDiag.popRule > 0) base.popRule = parsedDiag.popRule;
  if (parsedDiag.pptRule > 0) base.pptRule = parsedDiag.pptRule;
  if (stoodVal && typeof stoodVal === 'object' && Array.isArray(stoodVal.by)) base.stood = stoodVal;
  if (typeof parsedDiag.verySlowFrames === 'number' && Number.isFinite(parsedDiag.verySlowFrames)) base.verySlowFrames = parsedDiag.verySlowFrames;
  if (typeof parsedDiag.stallCount === 'number' && Number.isFinite(parsedDiag.stallCount)) base.stallCount = parsedDiag.stallCount;
  if (typeof parsedDiag.maxStallMs === 'number' && Number.isFinite(parsedDiag.maxStallMs)) base.maxStallMs = parsedDiag.maxStallMs;
  if (typeof parsedDiag.onsetSkips === 'number' && Number.isFinite(parsedDiag.onsetSkips)) base.onsetSkips = parsedDiag.onsetSkips;
  if (typeof parsedDiag.onsetWorstMs === 'number' && Number.isFinite(parsedDiag.onsetWorstMs)) base.onsetWorstMs = parsedDiag.onsetWorstMs;
  if (Number.isSafeInteger(parsedDiag.hitches) && parsedDiag.hitches >= 0) base.hitches = parsedDiag.hitches;
  if (typeof parsedDiag.webkitBegunLate === 'number' && Number.isFinite(parsedDiag.webkitBegunLate)) base.webkitBegunLate = parsedDiag.webkitBegunLate;
  if (typeof parsedDiag.longTasks === 'number' && Number.isFinite(parsedDiag.longTasks)) base.longTasks = parsedDiag.longTasks;
  if (typeof parsedDiag.maxLongTaskMs === 'number' && Number.isFinite(parsedDiag.maxLongTaskMs)) base.maxLongTaskMs = parsedDiag.maxLongTaskMs;
  if ('firstInteractionMs' in parsedDiag) base.firstInteractionMs = typeof parsedDiag.firstInteractionMs === 'number' && Number.isFinite(parsedDiag.firstInteractionMs) ? parsedDiag.firstInteractionMs : null;
  const firstDrawObj = parsedDiag.firstDraw && typeof parsedDiag.firstDraw === 'object' ? parsedDiag.firstDraw : null;
  if (firstDrawObj) base.firstDraw = firstDrawObj;
  if (('inputToHandoffMs' in parsedDiag) || (firstDrawObj && ('inputToHandoffMs' in firstDrawObj))) {
    const v = ('inputToHandoffMs' in parsedDiag) ? parsedDiag.inputToHandoffMs : firstDrawObj.inputToHandoffMs;
    base.inputToHandoffMs = typeof v === 'number' && Number.isFinite(v) ? v : null;
  }
  if (('inputToShownMs' in parsedDiag) || (firstDrawObj && ('inputToShownMs' in firstDrawObj))) {
    const v = ('inputToShownMs' in parsedDiag) ? parsedDiag.inputToShownMs : firstDrawObj.inputToShownMs;
    base.inputToShownMs = typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  const breakdown = episodeBreakdown(parsedDiag.skipBreakdown, base.skips, base.causes?.screen);
  if (parsedDiag.causeCounts != null) parsedDiag.causeCounts = episodeCauses(parsedDiag.causeCounts, base.skips);
  if (breakdown) parsedDiag.skipBreakdown = breakdown;
  else delete parsedDiag.skipBreakdown;
  if (hasLongDrawGap(base)) base.longDrawGap = true;
  annotateGpuEstimates(base, breakdown);
  const trace = safeJsonParse(row.trace_json, []);
  return {
    ...base,
    ...playEvidence({ trace }),
    tierEvents,
    popEvents,
    nearMissPops,
    fidelity: parsedFidelity,
    diagnostics: parsedDiag,
    skipBreakdown: parsedDiag.skipBreakdown || null,
    ...(parsedDiag.causeCounts ? { causeCounts: parsedDiag.causeCounts } : {}),
    ...(parsedDiag.lostRefreshes !== undefined ? { lostRefreshes: parsedDiag.lostRefreshes } : {}),
    ...('firstInteractionMs' in parsedDiag ? { firstInteractionMs: parsedDiag.firstInteractionMs } : {}),
    slowNotes: safeJsonParse(row.slow_notes_json, []),
    topStages: safeJsonParse(row.top_stages_json, []),
    skipEvents: safeJsonParse(row.skip_events_json, []),
    trace,
    device: {
      ...parsedDev,
      deviceId: row.device_id || parsedDev.deviceId || '',
      alias: (devRow && devRow.alias) || null,
      autoName: (devRow && devRow.auto_name) || parsedDev.autoName || row.device_name || '',
      deviceClass,
      os,
      browser,
      gpu,
      vp,
      dpr,
      ip: clientIp,
      location: clientLocation,
    },
    reproUrls: buildReproUrls({ id: row.id, startUrlHash, app: row.app || 'cut', origin: row.origin || '' }),
  };
}

// Contacts are logged on release. A zoom summary may precede either
// contact, but all three records describe a single gesture.
function describeTouchPair(id, trace) {
  const pair = trace.filter(s => s.touchPair === id);
  const fingers = pair.filter(s => s.op === 'drag').sort((a, b) => a.touchSlot - b.touchSlot);
  const [a, b] = fingers;
  const complete = fingers.length === 2 && fingers.every(validTouchPath) && a.touchSlot !== b.touchSlot
    && Math.max(a.t, b.t) < Math.min(a.t + a.dt, b.t + b.dt);
  const parts = [`Touch pair ${id}`];
  for (const finger of fingers) {
    const n = Number.isInteger(finger.touchSlot) ? finger.touchSlot + 1 : '?';
    const samples = validTouchPath(finger) ? `${finger.touchPath.length} path samples` : 'missing path';
    parts.push(`finger ${n} at +${finger.t}ms over ${finger.dt}ms, ${samples}${finger.cancelled ? ', cancelled' : ''}` +
      (finger.ms != null ? `, first move to dispatch ${finger.ms} ms` : '') +
      (finger.actualMs != null ? `, first move to camera submission ${finger.actualMs} ms` : ''));
  }
  if (pair.some(s => s.op === 'zoom-pinch')) parts.push('zoom-pinch summary');
  if (fingers.length < 2) parts.push(`${fingers.length}/2 contacts recorded`);
  if (!complete) parts.push('incomplete pair, no replay');
  return parts.join(' · ');
}

export function buildReproSteps(ep) {
  const steps = [];
  const viewParts = [
    ep.sig ? `orbifold ${ep.sig}` : null,
    ep.print ? `print=${ep.print}` : null,
    ep.chart ? `chart=${ep.chart}` : null,
    ep.mode ? `mode=${ep.mode}` : null,
    ep.jetsLook ? `jetsLook=${ep.jetsLook}` : null,
    ep.zoom && ep.zoom !== 1 ? `zoom=${ep.zoom}` : null,
    ep.toy ? 'toy=1' : null,
    ep.decomposing ? 'decomposing' : null,
  ].filter(Boolean);
  const page = ep.page || pageOf(ep);
  steps.push(
    (page === MINI ? `Open Orbiflow Mini (${GH_MINI})` :
      page === 'orbiflow' ? `Open Orbiflow (${GH_BASE_ORBIFLOW})` : `Open fenchel-nielsen-${page === 'simple' ? 'simple' : 'cut'}.html`) +
    (ep.startUrlHash ? ` at #${ep.startUrlHash}` : '') +
    (viewParts.length ? ` (${viewParts.join(', ')})` : '')
  );
  steps.push(
    `Device: ${ep.deviceLabel} [${ep.deviceClass}, ${ep.os}/${ep.browser}` +
    (ep.vp ? `, ${ep.vp} @${ep.dpr}x` : '') +
    (ep.gpu ? `, GPU: ${ep.gpu}` : '') + ']'
  );

  if (Array.isArray(ep.trace) && ep.trace.length > 0) {
    const seenPairs = new Set();
    for (const s of ep.trace) {
      if (s.op === 'pointer-motion') continue;
      if (validTouchPair(s.touchPair)) {
        if (!seenPairs.has(s.touchPair)) steps.push(describeTouchPair(s.touchPair, ep.trace));
        seenPairs.add(s.touchPair);
        continue;
      }
      const tLabel = `t+${s.t || 0}ms`;
      if (s.op === 'drag' || s.op === 'paint' || s.op === 'surface-drag') {
        const label = s.op === 'paint'
          ? 'Paint fluid on pattern'
          : s.op === 'surface-drag'
            ? 'Rotate 3D surface'
            : 'Drag pattern';
        const extra = s.op === 'paint' && (s.brushPx || s.ink)
          ? ` [${[s.brushPx ? `brush=${s.brushPx}px` : '', s.ink ? `ink=${s.ink}` : ''].filter(Boolean).join(', ')}]`
          : '';
        steps.push(
          `${tLabel}: ${label} from (${s.x0 ?? 0.5}, ${s.y0 ?? 0.5}) to (${s.x1 ?? 0.5}, ${s.y1 ?? 0.5}) over ${s.dt || 0}ms${s.flick ? ' (flick)' : ''}${extra}`
        );
      } else if (s.op === 'wheel' || s.op === 'zoom') {
        const firstDraw = s.firstEventDrawMs ?? s.firstFrameMs;
        const wMeta = [
          s.kind ? s.kind : '',
          s.routed ? `routed=${s.routed}` : '',
          s.from !== undefined && s.to !== undefined ? `zoom ${s.from}->${s.to}` : '',
          s.ms != null ? `first event to dispatch ${s.ms} ms` : '',
          s.actualMs != null ? `${s.ms != null ? 'first event' : 'first dispatch'} to camera submission ${s.actualMs} ms` : '',
          firstDraw != null ? `first dispatch to draw ${firstDraw} ms`
            : s.firstEventDrawMs === null || s.firstFrameMs === null ? s.firstDrawMissingReason || 'first draw unmeasured' : '',
          s.firstDrawLastEventMs != null ? `latest dispatch to first draw ${s.firstDrawLastEventMs} ms` : '',
          s.lastEventDrawMs != null ? `final dispatch to draw ${s.lastEventDrawMs} ms`
            : s.lastEventDrawMs === null ? 'final draw unmeasured' : '',
          s.events !== undefined ? `${s.events} ev` : '',
          s.wheelPath?.length ? `${s.wheelPath.length} path samples${s.wheelTruncated ? ' (combined)' : ''}`
            : s.wheelTruncated ? 'path omitted' : s.events > 1 ? 'totals only' : '',
          s.maxGapMs !== undefined ? `maxGap=${s.maxGapMs}ms` : '',
          s.gapAtMs != null ? `longest dispatch gap ended +${s.gapAtMs} ms into gesture` : '',
          s.gapEventMs != null ? `browser events ${s.gapEventMs} ms apart, later event waited ${s.gapDispatchMs} ms` : '',
        ].filter(Boolean).join(', ');
        steps.push(
          `${tLabel}: ${s.op === 'zoom' ? 'Zoom' : 'Wheel scroll'}${wMeta ? ` [${wMeta}]` : ''} (dx=${s.dx ?? 0}, dy=${s.dy ?? 0}) at (${s.x ?? 0.5}, ${s.y ?? 0.5}) over ${s.dt || 0}ms`
        );
      } else if (s.op === 'slide') {
        steps.push(
          `${tLabel}: Scrub slider ${s.param || 'param'}${s.cutId ? ` (cut ${s.cutId})` : ''} from ${s.from ?? '?'} to ${s.to ?? '?'} over ${s.dt || 0}ms`
        );
      } else if (s.op === 'catalog') {
        const cParts = [
          s.kind,
          s.from && s.to && s.from !== s.to ? `${s.from} -> ${s.to}` : (s.bag || s.to || s.from),
          s.label,
          s.v ? `v=${s.v}` : '',
          s.ms ? `${s.ms}ms` : '',
          s.frames !== undefined ? `${s.frames}fr` : '',
          s.actualMs !== undefined ? `actual=${s.actualMs}ms` : '',
          s.half1MaxDtMs !== undefined || s.half2MaxDtMs !== undefined ? `h1/h2=${s.half1MaxDtMs ?? '-'}/${s.half2MaxDtMs ?? '-'}ms` : '',
          s.dearTripped ? 'dearTripped' : '',
          s.timedOut ? 'timedOut' : '',
        ].filter(Boolean);
        steps.push(`${tLabel}: Catalog ${cParts.join(' · ')}`);
      } else {
        const meta = [
          s.kind || '',
          s.from !== undefined && s.to !== undefined ? `${s.from} -> ${s.to}` : (s.to !== undefined ? `-> ${s.to}` : ''),
          s.label || '',
          s.dir !== undefined ? `dir=${s.dir}` : '',
          s.dirDeg !== undefined ? `dir=${s.dirDeg}deg` : '',
          s.v !== undefined ? `v=${s.v}` : '',
          s.note || '',
        ].filter(Boolean).join(' ');
        steps.push(`${tLabel}: ${s.op}${meta ? ` ${meta}` : ''}${s.dt ? ` (${s.dt}ms)` : ''}`);
      }
    }
  } else {
    if (ep.playing) steps.push('Start Play animation (#go2)');
    if (ep.actions && ep.actions.length > 0) {
      steps.push(`Perform actions: ${ep.actions.join(' -> ')}`);
    }
  }

  const popDetails = [];
  if (ep.pops > 0) popDetails.push(`${ep.pops} pop(s)`);
  if (ep.tierChanges > 0) popDetails.push(`${ep.tierChanges} tier shift(s) T${ep.tierMin}->T${ep.tierMax}`);
  if (ep.fidGrade && ep.fidGrade !== 'sharp') popDetails.push(`sharpness=${ep.fidWorstGrade || ep.fidGrade}`);
  const drawHzVal = ep.drawHz ?? '?';
  const pacerDivVal = Number(ep.pacerDiv || 1);
  steps.push(
    `Result: ${ep.skips} skip(s) across ${ep.frames} frames (${ep.fps} fps / ${drawHzVal} drawHz @ ${ep.hz} Hz, div${pacerDivVal}; ` +
    `handover max ${ep.handoverMaxMs} ms, work max ${ep.frameWorkMaxMs} ms, worst interval ${ep.intervalWorstMs} ms` +
    (ep.maxShownLateMs > 0 ? `, shown late max ${ep.maxShownLateMs} ms` : '') +
    (popDetails.length ? `; ${popDetails.join(', ')}` : '') + ')'
  );
  return steps;
}

// Only measured fields go into the brief. Never dump whole episode,
// diagnostics or event objects into shared text.
const EVIDENCE_NUMBERS = new Set([
  'topPx', 'bottomPx', 'leftPx', 'rightPx',
  'offsetPx', 'viewportW', 'viewportH', 'paneW', 'paneH', 'px', 'x', 'y', 'copies', 'lost', 'gained',
  'heldFrames', 'durationMs', 'meanStepPx', 'dtMs', 'missedFrames', 'dP', 'prevStepPx', 'emaPx',
  'handleErrorPx', 'handleSegments', 'aliasTeeth', 'aliasPeriodPx', 'aliasContrast',
  'gapPx', 'restGapPx', 'arcFraction', 'drsScale', 'samples', 'dxPx', 'dyPx', 'driftPx',
  'bandsChecked', 'bandsJagged', 'bandErrorPx', 'cv', 'zeroFrac', 'stepPx', 'maxStepPx', 'streak',
  'flipCssPx', 'excessCssPx', 'flipShare', 'travelCssPx',
  'ppt', 'simPpt', 'ghostMax', 'velPxPerSec', 'drawHz', 'centerBlurRatio', 'centerSharpness',
  'blurSteps', 'blurTaps', 'blurPasses', 'tentTravel', 'prevTravel', 'leakScore',
  'edgeSharpness', 'lumaMean', 'lumaStd', 'prevLumaStd', 'blackFrac', 'whiteFrac', 'flatFrac',
  'seamScore', 'ms', 'tierChanges', 'code', 'borderFgFrac', 'maxSpanFrac', 'tabReturnMs', 'workMs',
  'topBlackFrac', 'botBlackFrac', 'topSharpness', 'botSharpness', 'topBlurRatio',
  'worstPpt', 'atlasPpt', 'score', 'thresh', 'speedPx',
  'dL', 'dHF', 'dFine', 'dFg', 'dSat', 'dRimL', 'dRimSat', 'dRimC', 'dOuterRimC', 'd2Fine',
  'dInk', 'dOpp', 'blkColorDelta',
  'clockMs', 'handedMs', 'snapCount', 'prevDirDeg', 'nextDirDeg', 'deltaDeg', 'windowMs',
]);
const EVIDENCE_FLAGS = new Set(['flicker', 'headingJump', 'freezeJump', 'impulseJump', 'sawtooth']);
const EVIDENCE_TAGS = new Set(['source', 'mode', 'pane', 'edge', 'channel', 'direction', 'reportedGrade', 'kinMode', 'renderPathFrom', 'renderPathTo', 'fromPath', 'toPath']);
export const detectorTag = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,47}$/i.test(value) ? value : '';

export function observationDetails(an) {
  const parts = [];
  for (const [key, value] of Object.entries(an)) {
    if (EVIDENCE_FLAGS.has(key) && value === true) parts.push(key);
    if ((EVIDENCE_NUMBERS.has(key) && Number.isFinite(value)) || (EVIDENCE_TAGS.has(key) && typeof value === 'string' && /^[a-z0-9_-]{1,48}$/i.test(value))) {
      parts.push(`${key}=${value}`);
    }
  }
  return parts.join(' ');
}

export function presentationSummary(ep) {
  if (ep.gpuAttributedOnly) return 'GPU estimate, visible skips unconfirmed without browser presentation times';
  if (ep.gpuEstimatedSkips > 0) {
    return `${ep.gpuEstimatedSkips} of ${(ep.metrics || ep).skips} attributed to GPU work, visible skips unconfirmed without browser presentation times`;
  }
  const w = ep.stood?.presentation;
  if (w) {
    const gaps = w.missing ? `, ${w.missing} missing across ${w.gaps} gaps` : '';
    const pending = w.pending ? `, ${w.pending} pending` : '';
    const latency = describeLatency(w);
    const worst = w.held ? `, longest hold ${w.maxHeldMs} ms` : '';
    const spacing = w.spacing ? ', ' + describeSpacing(w.spacing) : '';
    return `${w.held} held, ${w.lost} lost in ${w.pairs} timed browser pairs (${w.ms} ms)${worst}${gaps}${pending}${spacing}${latency ? ', ' + latency : ''}`;
  }
  // Historical records have a duration histogram but no ordered pair samples.
  const m = ep.metrics || ep;
  if (!ep.stood?.by || !ep.stood.ms || !(ep.stood.hz > 0) || m.by !== 'shown') return describeProbe(ep);
  return `browser timing, ${ep.stood.hz} steps/s, 0/1/2/3/4+ steps: ${ep.stood.by.join('/')}, ${m.lostPictures ?? '?'} pictures lost in ${m.skipRuns ?? '?'} runs`;
}

export function generatorMarkSummary(m) {
  return `${m.samples} motion samples with marks enabled · ${m.drawn} with draw commands, ${m.empty} without, ${m.samples - m.drawn - m.empty} unknown. ` +
    `Of those drawn, ${m.sharp} sharp over blur, ${m.exposed} blurred with the picture and ${m.drawn - m.sharp - m.exposed} without a shutter. ` +
    `Ghost risk on ${m.ghostFrames} of the sharp overlays.`;
}

export function shutterSummary(ep) {
  const { ghostMovingFrames, ghostShutterFrames, shutterCoveredPct } = ep;
  if (ghostMovingFrames === 0) return 'no qualifying motion';
  if (ghostMovingFrames > 0) return `${ghostShutterFrames}/${ghostMovingFrames} qualifying frames`;
  // Older clients used 100 for both a rounded value and an empty window.
  return Number.isFinite(shutterCoveredPct) && shutterCoveredPct < 100 ? `${shutterCoveredPct}% (reported)` : 'unknown';
}

export function inputTimingSummary({ inputToHandoffMs, inputToShownMs }) {
  return [
    Number.isFinite(inputToHandoffMs) && `input to handoff ${inputToHandoffMs} ms`,
    Number.isFinite(inputToShownMs) && `input to shown ${inputToShownMs} ms`,
  ].filter(Boolean).join(', ');
}

export function formatEpisodeMarkdown(ep) {
  const fold = describeUhpFold(ep.fidelity?.uhpFold ?? ep.uhpFold);
  const timing = presentationSummary(ep);
  const inputTiming = inputTimingSummary(ep);
  const samples = ep.stood?.presentation?.samples || [];
  const iso = new Date(ep.ts).toISOString();
  const startIso = ep.episodeStartTs ? new Date(ep.episodeStartTs).toISOString() : '';
  const load = ep.diagnostics?.loadContext || ep.loadContext;
  const pan = ep.diagnostics?.panDrift || ep.panDrift;
  const turn = readReleaseTurn(ep.diagnostics?.releaseTurn ?? ep.releaseTurn);
  const wrap = visibleRingWrap(ep, ep.diagnostics?.ringWrap ?? ep.ringWrap);
  const seams = recordedUnfoldSeams(ep);
  const pole = recordedRiemannPole(ep);
  const jetMotion = ep.diagnostics?.jetMotion || ep.jetMotion;
  const marks = ep.generatorMarks ?? ep.fidelity?.generatorMarks;
  const trim = ep.diagnostics?.transportTrim || ep.transportTrim;
  const tierLabel = ep.tierMin !== ep.tierMax ? `T${ep.tierMin}->T${ep.tierMax} (end ${ep.tier})` : `${ep.tier}`;
  const lines = [
    `# Episode #${ep.id} — ${ep.sig || '?'} / ${ep.print || '?'} / ${ep.chart || '?'} (${ep.skips} skip${ep.skips === 1 ? '' : 's'}${ep.pops > 0 ? `, ${ep.pops} pop${ep.pops === 1 ? '' : 's'}` : ''})`,
    '',
    `- **Timestamp:** ${startIso ? `${startIso} → ` : ''}${iso} (duration ${ep.durationMs} ms, reason: \`${ep.reason}\`${ep.buildId ? `, build \`${ep.buildId}\`` : ''})`,
    `- **Device:** ${ep.deviceLabel} (\`${ep.deviceId}\`, ${ep.deviceClass}, ${ep.os} / ${ep.browser}, ${ep.vp || '?'} @${ep.dpr}x)`,
    `- **GPU:** ${ep.gpu || 'unknown'}`,
    ...(load ? [
      `- **Browser measurements** · ${Object.entries(load).filter(([k]) => !k.startsWith('compositor')).map(([k, v]) => `${k}=${v}`).join(', ')}`,
      cpuPressureCode(load) === 2
        ? '- **High CPU pressure during this episode.** Compare with lighter load before attributing skips. The source of pressure is unknown.'
        : cpuPressureCode(load) === 1 ? '- CPU pressure did not reach serious during observations.' : '- CPU pressure unknown.',
    ] : []),
    ...(compositorWords(load) ? [`- **How busy the Mac was** · ${screensOwn(ep) || compositorWords(load)}.` +
      (load.compositor >= COMPOSITOR_BUSY ? ' That is busy: such a Mac leaves out pictures that the page had handed over in time.' : '')] : []),
    ...(() => {
      const ml = assessMachineLoad(ep);
      return ml.loaded && ml.pressureCode !== 2
        ? [`- **Machine load detected during this episode** (${ml.reasons.join(', ')}). Compare with an unloaded machine before attributing skips.`]
        : [];
    })(),
    `- **Host / App:** ${ep.host} / \`${ep.app}\` (session \`${ep.sessionId || '-'}\`)`,
    `- **View:** sig=\`${ep.sig || '-'}\`, kind=\`${ep.kind || '-'}\`, print=\`${ep.print || '-'}\`, chart=\`${ep.chart || '-'}\`, mode=\`${ep.mode || '-'}\`, jetsLook=\`${ep.jetsLook || '-'}\`, zoom=${ep.zoom}, tier=${tierLabel}, toy=${ep.toy ? 1 : 0}, decomposing=${ep.decomposing ? 1 : 0}, playing=${ep.playing ? 1 : 0}`,
    ...(ep.hitches != null ? [`- **Hitches in this episode** · ${ep.hitches} affected frames, counting overlapping timing signals once`] : []),
    ...(ep.markFace ? [`- **Calculated top bar** · \`${ep.markFace}\``] : []),
    ...(ep.ui?.paintedLine && ep.ui.paintedLine !== ep.markFace ? [`- **Last painted top bar** · \`${ep.ui.paintedLine}\``] : []),
    ...(ep.diagnostics?.skipMeter ? [`- **Counter at flush** · ${describeSkipMeter(ep.diagnostics.skipMeter)}. Counts accumulate since reset.${ep.ui?.hitches != null ? ' Canvas tracks raw skipped pictures at the last hitch display update.' : ''} Canvas timing ends at text submission. Display timing is separate.`] : []),
    ...(ep.diagnostics?.tcTabs ? [`- ${describeTcTabs(ep.diagnostics.tcTabs)}`] : []),
    ...(ep.diagnostics?.cutBands ? [`- **Cut bands** · ${describeCutBands(ep.diagnostics.cutBands)}. Settled mesh sample only.`] : []),
    ...(ep.diagnostics?.playBoundary?.before != null ? [`- **Skip reports** · ${ep.diagnostics.playBoundary.before} before the first Play start at +${ep.diagnostics.playBoundary.atMs} ms · ${ep.skips - ep.diagnostics.playBoundary.before} at or after. Timing alone cannot establish a cause.`] : []),
    ...(ep.trace || []).filter(s => s.op === 'pointer-motion').map(s =>
      `- **Partial pointer motion** (no replay) · t+${s.t} ms · ${s.ptr || 'unknown pointer'} ${s.kind} on ${s.target} · ${s.events} move${s.events === 1 ? '' : 's'} over ${s.dt} ms` +
      (s.ms != null ? ` · first move to dispatch ${s.ms} ms` : '') +
      (s.actualMs != null ? ` · first move to camera submission ${s.actualMs} ms` : '')),
    ...(jetMotion ? [`- **Jets motion** · ${jetMotionSummary(jetMotion)}`] : []),
    ...(marks ? [`- **Generator marks** · ${generatorMarkSummary(marks)}`] : []),
    ...(pan ? [`- **Pan anchor after filtering** · ${pan.samples} measured steps (${pan.wheelSamples ?? '?'} wheel), ${pan.skipped ?? '?'} excluded, ${pan.flagged ?? '?'} alerts. ` +
      (pan.samples && Number.isFinite(pan.maxErrorPx)
        ? `Peak projection error ${pan.maxErrorPx} CSS px (Δx ${pan.maxDxPx ?? '?'}, Δy ${pan.maxDyPx ?? '?'}).`
        : 'Projection error unavailable.')] : []),
    ...(ep.diagnostics?.ui ? [`- **UI Context:** ${Object.entries(ep.diagnostics.ui).map(([k, v]) => `${k}=\`${v}\``).join(', ')}`] : []),
    ...(ep.diagnostics?.prevView ? [`- **Came From:** ${Object.entries(ep.diagnostics.prevView).map(([k, v]) => `${k}=\`${v}\``).join(', ')}`] : []),
    ...(ep.diagnostics?.zoomRange ? [`- **Zoom Range:** start=${ep.diagnostics.zoomRange.start}, min=${ep.diagnostics.zoomRange.min}, max=${ep.diagnostics.zoomRange.max}, end=${ep.diagnostics.zoomRange.end}`] : []),
    ...(ep.diagnostics?.play ? [`- **Play Trajectory:** ${Object.entries(ep.diagnostics.play).map(([k, v]) => `${k}=${v}`).join(', ')}`] : []),
    ...(ep.diagnostics?.lastPaint ? [`- **Last Paint:** ${Object.entries(ep.diagnostics.lastPaint).map(([k, v]) => `${k}=${v}`).join(', ')}`] : []),
    ...(ep.metricVersion && ep.metricVersion >= 2 ? [`- **Metric Version:** v${ep.metricVersion} (\`${ep.blankFramesMode || 'window-delta'}\`)`] : []),
    ...(ep.diagnostics && 'firstInteractionMs' in ep.diagnostics ? [`- **First Interaction:** ${ep.diagnostics.firstInteractionMs === null ? 'null (not observed)' : `${ep.diagnostics.firstInteractionMs} ms`}`] : []),
    ...(ep.diagnostics?.firstDraw ? [`- **First Draw Latency:** ${Object.entries(ep.diagnostics.firstDraw).map(([k, v]) => `${k}=${v === null ? 'null' : v}`).join(', ')}`] : []),
    ...(inputTiming ? [`- **Episode input timing** · ${inputTiming}. Older records may cover only the first interaction.`] : []),
    ...(turn ? ['- **Release direction** · ' + describeReleaseTurn(turn)] : []),
    ...(wrap ? ['- **Ring join** · ' + describeRingWrap(wrap)] : []),
    ...(seams ? ['- **Unfold seams** · ' + describeUnfoldSeams(seams)] : []),
    ...(pole ? ['- **Riemann pole** · ' + describeRiemannPole(pole)] : []),
    ...(ep.cameraResponse ? [`- **Earlier input** · ${describeCameraResponse(ep.cameraResponse, ep)}`] : []),
    ...(ep.playSubmitMs != null ? [`- **Play start** · Longest measured wait for the first changed camera submission was ${ep.playSubmitMs} ms.`] : []),
    ...(ep.diagnostics?.lostRefreshes !== undefined ? [`- **Lost Refreshes:** ${ep.diagnostics.lostRefreshes}`] : []),
    ...(ep.diagnostics?.tabReturnMs !== undefined ? [`- **Tab Return:** ${ep.diagnostics.tabReturnMs} ms`] : []),
    `- **Producer** · ${ep.producer || 'unmarked'}`,
    ...(ep.diagnostics?.patternViewportFits != null || ep.diagnostics?.surfaceViewportFits != null
      ? [`- **Confirmed viewport fits** · Pattern ${ep.diagnostics.patternViewportFits ?? 'unknown'} · Surface ${ep.diagnostics.surfaceViewportFits ?? 'unknown'}. Each observation covers visible CSS boxes at that instant. Positive edge offsets mean overflow and negative offsets mean gaps.`] : []),
    ...(ep.visiblePanes ? [`- **Visible panes** · ${ep.visiblePanes}`] : []),
    ...(ep.surfaceView ? [`- **Surface drawing** · ${ep.surfaceView}`] : []),
    ...(ep.diagnostics?.surfaceAliasQueued != null
      ? [`- **Upper outline** · ${describeAliasCrops(ep.diagnostics)}. A read covers one projected path during a turn.`] : []),
    ...(ep.diagnostics?.copyChecks != null ? [`- **Copy comparisons** · ${ep.diagnostics.copyChecks} attempted, ${ep.diagnostics.unalignedChecks} unaligned`] : []),
    ...(ep.diagnostics?.copyChecks > 0 ? [`- **Aligned comparisons with a visible copy** · ${ep.diagnostics.visibleCopyChecks ?? 'unknown'}`] : []),
    ...(ep.diagnostics?.layoutChecks != null ? [`- **Layout pairs** · ${ep.diagnostics.layoutChecks} compared, ${ep.diagnostics.figureChecks} figure checks`] : []),
    ...(ep.diagnostics?.surface ? [`- **Surface 3D Mesh:** ${Object.entries(ep.diagnostics.surface).map(([k, v]) => `${k}=${v}`).join(', ')}`] : []),
    ...(ep.diagnostics?.jsErrorMsgs?.length ? [`- **JS Errors:** ${ep.diagnostics.jsErrorMsgs.map((m) => `\`${m}\``).join('; ')}`] : []),
    `- **Actions:** primary=\`${ep.primaryAction || '-'}\`, all=[${(ep.actions || []).join(', ')}]`,
    '',
    '## Fidelity, Pops & Quality',
    ...(fold ? ['- **Half-plane edges** · ' + fold] : []),
    ...(ep.fidelity?.droppedComparisons ? [`- **Incomplete GPU coverage.** ${ep.fidelity.droppedComparisons} comparisons were lost.`] : []),
    ...(ep.fidelity?.blankProbes > 0 ? [`- Blank readings in ${ep.blankFrames} of ${ep.fidelity.blankProbes} probes.`] : []),
    ...(ep.fidelity?.dyeFootprintCssPx || ep.fidelity?.peakDyeFootprintCssPx
      ? [`- Sphere dye spacing in CSS px/texel, last ${ep.fidelity.dyeFootprintCssPx ?? 'unknown'}, peak ${ep.fidelity.peakDyeFootprintCssPx ?? 'unknown'}.`] : []),
    ...(trim?.reason === 'capture' ? [`- **Partial recording.** The recorder reached its trace limit. Omitted trace steps: ${trim.traceDropped}.`]
      : trim ? [`- **Partial recording.** The ${trim.reason} size limit shortened a ${trim.originalBytes} byte report. Omitted ${trim.traceDropped} trace steps, ${trim.swipesDropped} swipes, ${trim.anomaliesDropped} alerts, ${trim.popsDropped} pops and ${trim.skipsDropped} skips from the detail. Totals are preserved.`] : []),
    '',
    `- **Visual Pops:** **${ep.pops || 0}** (${popRuleWords(popRuleOf(ep))}, maxScore=${ep.maxPopScore || 0}, readbacks=${ep.popReadbacks || 0}, session total=${ep.totalPops || 0})`,
    `- **Sharpness / Buffers:** grade=\`${ep.fidGrade || '-'}\` (worst \`${ep.fidWorstGrade || '-'}\`), ppt=${ep.fidPpt ?? '-'} (worst ${ep.fidWorstPpt ?? '-'}${ep.simPpt ? `, simPpt=${ep.simPpt}` : ''}), sim/dye=${ep.simRes || '-'}/${ep.dyeRes || '-'}, canvas=${ep.canvasPx || '-'}, drs=${ep.drsScale ?? 1}, child=${ep.childActive ? 'on' : 'off'}, filter=${ep.displayFilter || '-'}, bloom=${ep.bloomLevels || 0}`,
    `- **Scroll Ghosting (Watson):** score=${ep.ghostMax ?? 0} (\`${ep.ghostGrade || 'none'}\`), step=${ep.ghostStepPx ?? 0}px, copies=${ep.ghostCopies ?? 1}x, MPRT=${ep.mprtBlurPx ?? 0}px, vel=${ep.scrollVelPx ?? 0}px/s, shutter=${shutterSummary(ep)}`,
    ...(ep.anomalies || []).filter(a => [a.blurSteps, a.blurTaps, a.blurPasses, a.tentTravel].some(Number.isFinite))
      .map(a => `  - +${a.tRelMs}ms ${detectorTag(a.kind)} · ${observationDetails(a)}`),
    `- **Empirical Quality / Anomalies:** ` +
      (ep.imageSamples === 0 ? 'no image sample' :
        (ep.imageSamples == null ? 'sample age unknown' : `${ep.imageSamples} image sample(s), last via ${ep.imageSource ?? 'unknown'}`) +
        `, imgSharp=${ep.imgSharpness ?? 0}, centerBlurRatio=${ep.centerBlurRatio ?? 1} (c=${ep.centerSharpness ?? 0}/e=${ep.edgeSharpness ?? 0}), luma=${ep.lumaMean ?? 0}±${ep.lumaStd ?? 0}, white=${ep.whiteFrac ?? 0}, black=${ep.blackFrac ?? 0}, seam=${ep.seamScore ?? 0}`) +
      `, blanks=${ep.blankFrames || 0}, viewSwitch=${ep.viewSwitchMs || 0}ms, **anomalies=${ep.anomalyCount || 0}**${ep.anomalies?.length ? ' [' + ep.anomalies.map((a) => `+${a.tRelMs}ms ${a.kind}`).join(', ') + ']' : ''}`,
    ...(ep.anomalies || []).filter(a => a?.kind === 'edge-color-band' && observationDetails(a))
      .map(a => `  - +${a.tRelMs}ms edge-color-band · ${observationDetails(a)}`),
    `- **Tier / Quality Changes:** ${ep.tierChanges || 0}${ep.tierEvents?.length ? ' — ' + ep.tierEvents.map((t) => `+${t.tRelMs}ms ${t.kind} T${t.fromTier ?? '?'}->T${t.toTier ?? '?'}${t.detail ? ` (${t.detail})` : ''}${t.reason ? ` [${t.reason}]` : ''}`).join('; ') : ''}`,
    '',
    '## Timing & Delays',
    '',
    `- **Frames / Skips:** ${ep.frames} frames, **${ep.skips} skips** (session total ${ep.totalSkips}), ${ep.fps} fps / ${ep.drawHz ?? '?'} drawHz @ ${ep.hz} Hz (div${ep.pacerDiv || 1}, method: \`${ep.by || '-'}\`, slowFrames=${ep.slowFrames})`,
    ...(ep.longDrawGap ? [`- **Long draw gap** · ${ep.verySlowFrames == null ? 'inferred from draw timing' : ep.verySlowFrames + ' measured'}. Draw timing alone cannot confirm a missed presentation.`] : []),
    `- **Handover:** usual ${ep.handoverUsualMs} ms, max **${ep.handoverMaxMs} ms**`,
    `- **Frame Work:** usual ${ep.frameWorkUsualMs} ms, max **${ep.frameWorkMaxMs} ms**`,
    `- **Frame Intervals:** p50=${ep.intervalP50Ms} ms, p95=${ep.intervalP95Ms} ms, p99=${ep.intervalP99Ms} ms, worst=**${ep.intervalWorstMs} ms**`,
    ...(timing ? [`- **Presentation** · ${timing}`] : []),
    ...(samples.length ? [`- **First ${samples.length} changes** · draw offset, elapsed / due · ${samples.map(s => `+${s.tRelMs} ms ${s.kind} ${s.dtMs}/${s.dueMs} ms`).join(' · ')}`] : []),
    `- **Android Shown Latency:** usual ${ep.shownLatencyMs} ms, max late **${ep.maxShownLateMs} ms**`,
    `- **Causes:** ${Object.keys(ep.causes || {}).length ? Object.entries(ep.causes).map(([k, v]) => `\`${k}\`: ${v}`).join(', ') : 'none'}`,
    ...(() => {
      const slowParts = [
        ep.min1sFps !== undefined && ep.min1sFps !== null ? `min1sFps=${ep.min1sFps}` : '',
        ep.fpsMotion !== undefined ? `fpsMotion=${ep.fpsMotion}` : '',
        ep.verySlowFrames > 0 ? `verySlowFrames=${ep.verySlowFrames}` : '',
        ep.stallCount > 0 || ep.maxStallMs > 0 ? `stalls=${ep.stallCount || 0} (max ${ep.maxStallMs || 0} ms)` : '',
        ep.onsetSkips > 0 || ep.onsetWorstMs > 0 ? `onsetSkips=${ep.onsetSkips || 0} (worst ${ep.onsetWorstMs || 0} ms)` : '',
        ep.webkitBegunLate > 0 ? `webkitBegunLate=${ep.webkitBegunLate}` : '',
        ep.longTasks > 0 ? `longTasks=${ep.longTasks} (max ${ep.maxLongTaskMs || 0} ms)` : '',
      ].filter(Boolean);
      return slowParts.length ? [`- **Slowness / Stalls / Onset:** ${slowParts.join(', ')}`] : [];
    })(),
    ...(ep.skipBreakdown ? [`- **Skip Breakdown:** ${Object.entries(ep.skipBreakdown).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}`] : []),
    ...(ep.gpuMetrics ? [(() => {
      const gm = ep.gpuMetrics;
      const timerStr = gm.timerSupported === false ? 'gpuMs=n/a (timer unsupported)'
        : gm.gpuTimerSamples === 0 ? 'gpuMs=n/a (no timer samples)'
        : ![gm.gpuMsP50, gm.gpuMsP95, gm.gpuMsMax].some(Number.isFinite) ? 'gpuMs=n/a (unmeasured)'
        : `gpuMs p50=${gm.gpuMsP50 ?? 'n/a'} / p95=${gm.gpuMsP95 ?? 'n/a'} / max=${gm.gpuMsMax ?? 'n/a'} ms`;
      return `- **GPU Metrics:**${gm.source ? ` source=\`${gm.source}\`,` : ''} ${timerStr}${(gm.gpuQueueMsMax > 0 || gm.gpuInFlightMax > 0) ? `, queueMax=${gm.gpuQueueMsMax || 0} ms (${gm.gpuInFlightMax || 0}f)` : ''}, fboMax=${gm.fboPassesMax}, drawsMax=${gm.drawCallsMax}, res=${gm.renderW}x${gm.renderH}, compiles=${gm.compilesInEpisode}, fboAllocs=${gm.fboAllocsInEpisode}`;
    })()] : []),
    `- **Slow Notes / Culprits:** ${(ep.slowNotes || []).length ? ep.slowNotes.join('; ') : 'none'}`,
  ];

  const clockRows = (ep.skipEvents || []).filter(e => e.clockMs > 0 && (e.clockTiming || e.primaryCause === 'clock'));
  if (ep.causes?.clock || clockRows.length) {
    lines.push('', '## Frame clock', '',
      'Clock gaps describe when a picture was late. The work breakdown covers the same skips. A gap alone cannot identify device load.',
      'Each sample shows the longest gap retained in a run. The callback offset is measured from the previous draw. An idle callback can shorten the counted gap.');
    if (clockRows.length) {
      lines.push('', '| Run +ms | Skips | Gap ms | Gap ends +ms | Draw interval ms | Target ms | Every N refreshes | Last intervening callback | Previous work ms | Estimated start lag ms |',
        '|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|');
      for (const row of clockRows) {
        const c = row.clockTiming || {};
        const callback = c.callback === 'none' ? 'none observed' : c.callback ? `${c.callback} at +${c.betweenMs} ms` : 'unrecorded';
        const start = Number.isFinite(row.tRelMs) ? '+' + row.tRelMs : 'unknown';
        lines.push(`| ${start} | ${row.n ?? '-'} | ${row.clockMs} | ${c.tRelMs ?? '-'} | ${c.drawGapMs ?? '-'} | ${c.beatMs ?? '-'} | ${c.every ?? '-'} | ${callback} | ${c.prevWorkMs ?? '-'} | ${c.startLagMs ?? '-'} |`);
      }
    }
  }

  if (ep.popEvents && ep.popEvents.length) {
    lines.push('', '## Pop Events', '', '| +ms | Kind | Score | Thresh | dL / dHF / dFine | Speed | ppt | Measurements |', '|---:|---|---:|---:|---|---:|---:|---|');
    for (const p of ep.popEvents) {
      lines.push(`| +${p.tRelMs} | \`${p.kind}\` | ${p.score} | ${p.thresh} | ${p.dL} / ${p.dHF} / ${p.dFine} | ${p.speedPx} px | ${p.ppt ?? '-'} | ${observationDetails(p) || '-'} |`);
    }
  }
  if (ep.nearMissPops && ep.nearMissPops.length) {
    lines.push('', '## Near-Miss / Suppressed Pops', '', '| +ms | Kind | Score | Thresh | Reason | dL / dHF / dFine | Measurements |', '|---:|---|---:|---:|---|---|---|');
    for (const n of ep.nearMissPops) {
      lines.push(`| +${n.tRelMs} | \`${n.kind}\` | ${n.score} | ${n.thresh} | \`${n.reason || (n.suppressed ? 'suppressed' : 'below')}\` | ${n.dL} / ${n.dHF} / ${n.dFine} | ${observationDetails(n) || '-'} |`);
    }
  }

  if (ep.topStages && ep.topStages.length) {
    lines.push('', '## Top Perf Stages', '', '| Stage | ms |', '|---|---:|');
    for (const st of ep.topStages) {
      lines.push(`| \`${st.name}\` | ${st.ms} |`);
    }
  }

  lines.push(
    '',
    '## Repro',
    '',
    (ep.page || pageOf(ep)) === MINI ? 'These links reopen the view. Gesture replay is unavailable.' :
      `- **CLI Repro:** \`${reproCliFor(ep.page || pageOf(ep), ep.id)}\` (in ${reproRepoFor(ep.page || pageOf(ep))})`,
    `- **GitHub Pages:** ${ep.reproUrls.githubPages}`,
    `- **Spacesheep:** ${ep.reproUrls.spacesheep}`,
    '',
    '### Steps',
    ''
  );
  const steps = ep.reproSteps || buildReproSteps(ep);
  steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  return lines.join('\n') + '\n';
}

// The longest an episode has been seen to span is 40.5 h (a tab left open); a question about a moment looks this far past
// it for the end of an episode that was running then.
export const EPISODE_SPAN_MAX_MS = 72 * 3600_000;

/**
 * The one lower and the one upper bound on ts that a question comes to. SQLite opens an index range with one term on each
 * side and reads every row the other terms then refuse: with the window's start and the bucket's start both written out,
 * a question about nine minutes read the whole week (13,051 rows to find 4, measured on the live store, Sat 12 Dec 2026).
 */
export function tightestRange(lowers, uppers) {
  const lo = lowers.filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  const hi = uppers.filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  return { from: lo.length ? Math.max(...lo) : null, to: hi.length ? Math.min(...hi) : null };
}

function escapeLikeSql(str) {
  return String(str || '').replace(/[\\%_]/g, (ch) => '\\' + ch);
}

/**
 * Shared SQL WHERE predicate builder for episodes (bare columns when alias='' for FROM episodes / kept-count,
 * or table-qualified `e.*` when alias='e' for joined queries such as swipes -> episodes).
 */
export function buildEpisodePredicate(parsed, { alias = '', omitApp = false, forceAmbiguousApp = false } = {}) {
  const p = alias ? `${alias}.` : '';
  const clauses = [];
  const params = [];
  const noDeviceClauses = [];
  const noDeviceParams = [];
  const noBuildClauses = [];
  const noBuildParams = [];
  const noDeviceOrBuildClauses = [];
  const noDeviceOrBuildParams = [];

  const pushAll = (sql, ...vals) => {
    clauses.push(sql);
    params.push(...vals);
    noDeviceClauses.push(sql);
    noDeviceParams.push(...vals);
    noBuildClauses.push(sql);
    noBuildParams.push(...vals);
    noDeviceOrBuildClauses.push(sql);
    noDeviceOrBuildParams.push(...vals);
  };

  const range = tightestRange(
    [parsed.windowStartTs, parsed.aroundFrom, parsed.bucketFrom],
    [parsed.bucketTo, parsed.aroundTo !== null ? parsed.aroundTo + EPISODE_SPAN_MAX_MS : null]
  );
  if (range.from !== null) pushAll(`${p}ts >= ?`, range.from);
  if (range.to !== null) pushAll(`${p}ts < ?`, range.to);
  const rangeClauses = clauses.length;
  const rangeParams = params.length;

  if (parsed.aroundTo !== null) {
    pushAll(`COALESCE(NULLIF(${p}episode_start_ts, 0), ${p}ts - ${p}duration_ms) <= ?`, parsed.aroundTo);
  }
  if (parsed.host && parsed.host !== 'all') pushAll(`${p}host = ?`, parsed.host);
  if (forceAmbiguousApp) {
    pushAll(ambiguousAppSql(alias));
  } else if (!omitApp && parsed.app && parsed.app !== 'all') {
    if (isAmbiguousAppValue(parsed.app)) {
      pushAll(ambiguousAppSql(alias));
    } else {
      const names = parsed.app === MINI ? [MINI, MINI_BEFORE] : [parsed.app];
      pushAll(`LOWER(TRIM(COALESCE(${p}app, ''))) IN (${names.map(() => '?')})`, ...names);
    }
  }
  if (parsed.sig) pushAll(`${p}sig = ?`, parsed.sig);
  if (parsed.print) pushAll(`${p}print = ?`, parsed.print);
  if (parsed.chart) pushAll(`${p}chart = ?`, parsed.chart);
  if (parsed.hz === '60') {
    pushAll(`COALESCE(${p}hz, 60) BETWEEN 50 AND 70`);
  } else if (parsed.hz === '120') {
    pushAll(`COALESCE(${p}hz, 60) BETWEEN 110 AND 130`);
  } else if (parsed.hz === 'other') {
    pushAll(`COALESCE(${p}hz, 60) > 0 AND NOT (COALESCE(${p}hz, 60) BETWEEN 50 AND 70) AND NOT (COALESCE(${p}hz, 60) BETWEEN 110 AND 130)`);
  } else if (parsed.hz) {
    pushAll(`COALESCE(${p}hz, 60) = ?`, Number(parsed.hz));
  }
  if (parsed.session) pushAll(`${p}session_id = ?`, parsed.session);
  if (parsed.metricVersion) {
    const mvExpr = episodeMetricVersionSql(alias);
    if (parsed.metricVersion === '1') {
      pushAll(`${mvExpr} < 2`);
    } else if (parsed.metricVersion === '>=2') {
      pushAll(`${mvExpr} >= 2`);
    } else {
      pushAll(`${mvExpr} = ?`, Number(parsed.metricVersion));
    }
  }
  const deltaBlankExpr = episodeIsDeltaBlankSql(alias);
  if (parsed.onlySkips) pushAll(`${p}skips > 0`);
  if (parsed.onlyPops) pushAll(`COALESCE(${p}pops, 0) > 0`);
  if (parsed.onlyTierChanges) pushAll(`COALESCE(${p}tier_changes, 0) > 0`);
  if (parsed.onlyBlurry) pushAll(softGradeSql(alias));
  if (parsed.onlyGhosting) pushAll(`COALESCE(${p}ghost_max, 0) >= 0.40`);
  if (parsed.onlyAnomalies) pushAll(`(COALESCE(${p}anomaly_count, 0) > 0 OR (COALESCE(${p}blank_frames, 0) > 0 AND ${deltaBlankExpr}))`);
  // Select whole episodes, once even with repeated events. A supplied
  // pair of filters must match both histories, never a near miss or tag.
  for (const [kind, column] of [[parsed.anomalyKind, 'anomalies_json'], [parsed.popKind, 'pop_events_json']]) {
    if (!kind) continue;
    const events = p + column;
    pushAll(`(length(${events}) > 2 AND EXISTS (
      SELECT 1 FROM json_each(CASE WHEN json_valid(${events}) THEN ${events} ELSE '[]' END) AS ev
      WHERE CASE WHEN ev.type = 'object' THEN json_extract(ev.value, '$.kind') END = ?
    ))`, kind);
  }
  if (parsed.onlyIssues) {
    pushAll(`(${p}skips > 0 OR COALESCE(${p}pops, 0) > 0 OR COALESCE(${p}tier_changes, 0) > 0
      OR COALESCE(${p}anomaly_count, 0) > 0 OR (COALESCE(${p}blank_frames, 0) > 0 AND ${deltaBlankExpr})
      OR ${visualPrioritySql(alias)} > 0 OR ${episodeSlowOrStalledSql(alias)})`);
  }
  if (parsed.action) {
    pushAll(
      `(${p}primary_action = ? OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(${p}actions_json) THEN ${p}actions_json ELSE '[]' END) WHERE value = ?))`,
      parsed.action,
      parsed.action
    );
  }
  const dmNeedle = String(parsed.deviceMatch || '').trim().toLowerCase();
  if (dmNeedle) {
    const pat = `%${escapeLikeSql(dmNeedle)}%`;
    pushAll(
      `(LOWER(COALESCE(${p}device_name, '')) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(${p}device_id, '')) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(${p}device_json, '')) LIKE ? ESCAPE '\\' OR ${p}device_id IN (SELECT device_id FROM devices WHERE LOWER(COALESCE(alias, '') || ' ' || COALESCE(auto_name, '') || ' ' || COALESCE(os, '') || ' ' || COALESCE(browser, '') || ' ' || COALESCE(gpu, '')) LIKE ? ESCAPE '\\'))`,
      pat,
      pat,
      pat,
      pat
    );
  }
  if (parsed.buildId) {
    clauses.push(`${p}build_id = ?`);
    params.push(parsed.buildId);
    noDeviceClauses.push(`${p}build_id = ?`);
    noDeviceParams.push(parsed.buildId);
  }
  if (parsed.device) {
    clauses.push(`${p}device_id = ?`);
    params.push(parsed.device);
    noBuildClauses.push(`${p}device_id = ?`);
    noBuildParams.push(parsed.device);
  }

  return {
    rangeFrom: range.from,
    rangeTo: range.to,
    clauses,
    params,
    rangeClauses,
    rangeParams,
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    whereParams: params,
    restSql: clauses.slice(rangeClauses).join(' AND '),
    restParams: params.slice(rangeParams),
    noDeviceWhereSql: noDeviceClauses.length ? `WHERE ${noDeviceClauses.join(' AND ')}` : '',
    noDeviceWhereParams: noDeviceParams,
    noBuildWhereSql: noBuildClauses.length ? `WHERE ${noBuildClauses.join(' AND ')}` : '',
    noBuildWhereParams: noBuildParams,
    noDeviceOrBuildWhereSql: noDeviceOrBuildClauses.length ? `WHERE ${noDeviceOrBuildClauses.join(' AND ')}` : '',
    noDeviceOrBuildWhereParams: noDeviceOrBuildParams,
  };
}

export function parseQueryFilters(searchParams, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const defaultWindow = options.defaultWindow || '7d';
  const rawWinParam = searchParams.get('window');
  const daysRaw = searchParams.get('days');
  let windowKey;
  let windowStartTs;
  if ((!rawWinParam || rawWinParam.trim() === '') && daysRaw !== null && daysRaw !== '' && Number.isFinite(Number(daysRaw)) && Number(daysRaw) > 0) {
    const days = clampNum(daysRaw, 0.01, 365, 7);
    windowKey = `${days}d`;
    windowStartTs = now - Math.round(days * 86400000);
  } else {
    const rawWin = (rawWinParam || defaultWindow).toLowerCase();
    windowKey = Object.prototype.hasOwnProperty.call(WINDOW_MS, rawWin) ? rawWin : defaultWindow;
    const winSpan = WINDOW_MS[windowKey];
    windowStartTs = winSpan ? now - winSpan : null;
  }

  const device = sanitizeStr(searchParams.get('device') || '', 128);
  const deviceMatch = sanitizeStr(searchParams.get('deviceMatch') || '', 80);
  const host = sanitizeStr(searchParams.get('host') || 'all', 80).toLowerCase();
  const app = sanitizeStr(searchParams.get('app') || 'all', 32).toLowerCase();
  const sig = sanitizeStr(searchParams.get('sig') || '', 64);
  const print = sanitizeStr(searchParams.get('print') || '', 64);
  const chart = sanitizeStr(searchParams.get('chart') || '', 64);
  const action = sanitizeStr(searchParams.get('action') || '', 64);
  const buildId = sanitizeStr(searchParams.get('buildId') || '', 48);
  const metricVersion = parseMetricVersionFilter(
    searchParams.get('metricVersion') ?? searchParams.get('telemetryVersion') ?? ''
  );
  const hzRaw = sanitizeStr(searchParams.get('hz') || '', 16).toLowerCase();
  let hz = '';
  if (hzRaw === '60' || hzRaw === '120' || hzRaw === 'other') {
    hz = hzRaw;
  } else if (/^\d{1,4}$/.test(hzRaw)) {
    const n = Number(hzRaw);
    if (n >= 1 && n <= 1000) hz = String(n);
  }
  const session = sanitizeStr(searchParams.get('session') || '', 128);
  const onlySkipsRaw = searchParams.get('onlySkips');
  const onlySkips = onlySkipsRaw === '1' || onlySkipsRaw === 'true';
  const onlyPopsRaw = searchParams.get('onlyPops');
  const onlyPops = onlyPopsRaw === '1' || onlyPopsRaw === 'true';
  const onlyTierRaw = searchParams.get('onlyTierChanges');
  const onlyTierChanges = onlyTierRaw === '1' || onlyTierRaw === 'true';
  const onlyBlurryRaw = searchParams.get('onlyBlurry');
  const onlyBlurry = onlyBlurryRaw === '1' || onlyBlurryRaw === 'true';
  const onlyGhostingRaw = searchParams.get('onlyGhosting');
  const onlyGhosting = onlyGhostingRaw === '1' || onlyGhostingRaw === 'true';
  // Ingest caps kinds at 48. Keep one extra character so a longer query
  // cannot silently match a 48-character prefix.
  const anomalyKind = sanitizeStr(searchParams.get('anomalyKind'), 49);
  const popKind = sanitizeStr(searchParams.get('popKind'), 49);
  const onlyAnomaliesRaw = searchParams.get('onlyAnomalies');
  const onlyAnomalies = onlyAnomaliesRaw === '1' || onlyAnomaliesRaw === 'true';
  const onlyIssuesRaw = searchParams.get('onlyIssues');
  const onlyIssues = onlyIssuesRaw === '1' || onlyIssuesRaw === 'true';

  const aroundRaw = sanitizeStr(searchParams.get('around') || '', 64);
  let aroundTs = null;
  if (aroundRaw) {
    if (/^\d{10,14}$/.test(aroundRaw)) {
      const n = Number(aroundRaw);
      aroundTs = aroundRaw.length <= 10 ? n * 1000 : n;
    } else {
      const parsedTs = Date.parse(aroundRaw);
      if (Number.isFinite(parsedTs) && parsedTs > 0) aroundTs = Math.round(parsedTs);
    }
  }
  const aroundPadSec = aroundTs !== null
    ? clampInt(searchParams.get('padSec') ?? 120, 1, 3600, 120)
    : null;
  const aroundFrom = aroundTs !== null ? aroundTs - aroundPadSec * 1000 : null;
  const aroundTo = aroundTs !== null ? aroundTs + aroundPadSec * 1000 : null;
  if (aroundTs !== null && (!rawWinParam || rawWinParam.trim() === '') && (daysRaw === null || daysRaw === '')) {
    windowKey = 'all';
    windowStartTs = null;
  }

  const bucketFromRaw = searchParams.get('bucketFrom');
  const bucketToRaw = searchParams.get('bucketTo');
  const bucketFrom = bucketFromRaw !== null && bucketFromRaw !== '' && Number.isFinite(Number(bucketFromRaw))
    ? Math.round(Number(bucketFromRaw))
    : null;
  const bucketTo = bucketToRaw !== null && bucketToRaw !== '' && Number.isFinite(Number(bucketToRaw))
    ? Math.round(Number(bucketToRaw))
    : null;

  const sortParam = (searchParams.get('sort') || 'ts').toLowerCase();
  let sortSql = 'ts DESC, id DESC';
  if (sortParam === 'skips') sortSql = 'skips DESC, handover_max_ms DESC, ts DESC, id DESC';
  else if (sortParam === 'pops') sortSql = 'COALESCE(pops, 0) DESC, COALESCE(max_pop_score, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'popscore') sortSql = 'COALESCE(max_pop_score, 0) DESC, COALESCE(pops, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'tierchanges') sortSql = 'COALESCE(tier_changes, 0) DESC, COALESCE(pops, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'ghost') sortSql = 'COALESCE(ghost_max, 0) DESC, COALESCE(ghost_step_px, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'anomalies') sortSql = 'COALESCE(anomaly_count, 0) DESC, COALESCE(blank_frames, 0) DESC, ts DESC, id DESC';
  else if (sortParam === 'delay') sortSql = 'MAX(handover_max_ms, frame_work_max_ms, interval_worst_ms, max_shown_late_ms) DESC, skips DESC, ts DESC, id DESC';

  const maxLim = options.maxLimit || MAX_LIMIT;
  const defLim = options.defaultLimit || DEFAULT_LIMIT;
  const rawLimit = searchParams.get('limit');
  const limit = rawLimit !== null && rawLimit !== ''
    ? clampInt(rawLimit, 1, maxLim, defLim)
    : defLim;
  const rawOffset = searchParams.get('offset');
  const offset = rawOffset !== null && rawOffset !== ''
    ? clampInt(rawOffset, 0, 10000000, 0)
    : 0;

  const parsedFields = {
    window: windowKey,
    windowStartTs,
    windowEndTs: now,
    device,
    deviceMatch,
    host,
    app,
    sig,
    print,
    chart,
    action,
    buildId,
    metricVersion,
    hz,
    session,
    onlySkips,
    onlyPops,
    onlyTierChanges,
    onlyBlurry,
    onlyGhosting,
    onlyAnomalies,
    anomalyKind,
    popKind,
    onlyIssues,
    bucketFrom,
    bucketTo,
    aroundTs,
    aroundPadSec,
    aroundFrom,
    aroundTo,
  };

  const pred = buildEpisodePredicate(parsedFields, { alias: options.alias || '' });

  const compact = searchParams.get('compact') === '1' || searchParams.get('fields') === 'compact';
  const rawComboLimit = searchParams.get('comboLimit');
  const comboLimit = rawComboLimit !== null && rawComboLimit !== ''
    ? clampInt(rawComboLimit, 1, 500, 40)
    : 40;

  return {
    ...parsedFields,
    deviceMatchApplied: deviceMatch ? deviceMatch.toLowerCase() : '',
    sort: sortParam,
    sortSql,
    limit,
    offset,
    compact,
    comboLimit,
    whereSql: pred.whereSql,
    whereParams: pred.whereParams,
    rangeFrom: pred.rangeFrom,
    rangeTo: pred.rangeTo,
    restSql: pred.restSql,
    restParams: pred.restParams,
    noDeviceWhereSql: pred.noDeviceWhereSql,
    noDeviceWhereParams: pred.noDeviceWhereParams,
    noBuildWhereSql: pred.noBuildWhereSql,
    noBuildWhereParams: pred.noBuildWhereParams,
    noDeviceOrBuildWhereSql: pred.noDeviceOrBuildWhereSql,
    noDeviceOrBuildWhereParams: pred.noDeviceOrBuildWhereParams,
  };
}
