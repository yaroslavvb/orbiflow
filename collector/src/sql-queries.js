// sql-queries.js — SQLite/D1 pushdown queries for /api/summary, /api/swipes,
// /api/swipes/corpus, /reports, and /agent.json.
//
// Optimized for BOTH Cloudflare Workers Free-tier (10 ms JS CPU limit) AND
// D1's single-database 10-second resource budget:
//  - Every compound SELECT stays at <= 5 UNION ALL branches (D1 limit = 5).
//  - Zero ROW_NUMBER() full-table sorts for sample/first row selection: uses
//    O(N) packed-MAX/MIN with ASCII unit separator (char(31)).
//  - Pre-filters diagnostics_json with LIKE once per row so 90%+ of rows never
//    invoke json_valid() or json_extract().
//  - Session steps query uses idx_episodes_session_ts on the top session IDs
//    rather than scanning the whole table.

import {
  clampInt,
  isAmbiguousAppValue,
  round1,
  round2,
  round3,
  safeJsonParse,
  sanitizeHash,
} from './stats-ingest.js';
import {
  addPopRule,
  ambiguousAppSql,
  buildEpisodePredicate,
  buildReproUrls,
  episodeIsDeltaBlankSql,
  episodeMetricVersionSql,
  episodeSlowOrStalledSql,
  joinPopRules,
  popRuleSql,
  visualPrioritySql,
  longDrawGapSql,
} from './stats-episodes.js';
import { lookupApproxLocation } from './stats-geo.js';
import { SWIPE_TIME_ANCHOR, rowToSwipe } from './stats-swipes.js';
import { interactionFromSessions } from './interaction.js';
import { ATTENDED_WINDOW_MS, NOT_HAND } from '../../tools/jerk-daily/lib/interaction.mjs';
import { countRows } from './kept-count.js';
import { queryRollupRows, ROLLUP_GROUP } from './rollup-cache.js';
import { emptySkipBreakdown, episodeCauses, finalizeSkipBreakdown, SKIP_BUCKETS } from './skip-breakdown.js';
import { COMPOSITOR_BUSY } from './load-context.js';

const SEP = '\x1f';
const D1_IN_CHUNK_SIZE = 75;

function chunkValues(items, maxSize = D1_IN_CHUNK_SIZE) {
  const size = Math.max(1, Math.min(D1_IN_CHUNK_SIZE, Math.floor(maxSize) || D1_IN_CHUNK_SIZE));
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function queryInChunks(items, runBatch, maxSize = D1_IN_CHUNK_SIZE) {
  if (!items || items.length === 0) return [];
  const batches = chunkValues(items, maxSize);
  const results = await Promise.all(
    batches.map((batch) => runBatch(batch.map(() => '?').join(', '), batch))
  );
  const rows = [];
  for (const res of results) {
    if (res?.results?.length) rows.push(...res.results);
  }
  return rows;
}

function andWhere(whereSql, extraClause) {
  return whereSql ? `${whereSql} AND (${extraClause})` : `WHERE (${extraClause})`;
}

function escapeLike(str) {
  return String(str || '').replace(/[\\%_]/g, (ch) => '\\' + ch);
}

function buildDeviceMatchClause(alias = '') {
  const p = alias ? `${alias}.` : '';
  return `(
    LOWER(COALESCE(${p}device_name, '')) LIKE ? ESCAPE '\\'
    OR LOWER(COALESCE(${p}device_id, '')) LIKE ? ESCAPE '\\'
    OR LOWER(COALESCE(${p}device_json, '')) LIKE ? ESCAPE '\\'
    OR ${p}device_id IN (
      SELECT device_id FROM devices
      WHERE LOWER(
        COALESCE(alias, '') || ' ' || COALESCE(auto_name, '') || ' ' ||
        COALESCE(os, '') || ' ' || COALESCE(browser, '') || ' ' || COALESCE(gpu, '')
      ) LIKE ? ESCAPE '\\'
    )
  )`;
}

export function withEpisodeDeviceMatch(filters, deviceMatch) {
  const needle = String(deviceMatch || '').trim().toLowerCase();
  if (!needle) return filters;
  if (filters && filters.deviceMatchApplied === needle) return filters;
  const pat = `%${escapeLike(needle)}%`;
  const clause = buildDeviceMatchClause('');
  const extraParams = [pat, pat, pat, pat];
  return {
    ...filters,
    deviceMatch: String(deviceMatch || '').trim(),
    deviceMatchApplied: needle,
    whereSql: andWhere(filters.whereSql, clause),
    whereParams: [...(filters.whereParams || []), ...extraParams],
    noDeviceWhereSql: andWhere(filters.noDeviceWhereSql, clause),
    noDeviceWhereParams: [...(filters.noDeviceWhereParams || []), ...extraParams],
    noBuildWhereSql: andWhere(filters.noBuildWhereSql, clause),
    noBuildWhereParams: [...(filters.noBuildWhereParams || []), ...extraParams],
    noDeviceOrBuildWhereSql: andWhere(filters.noDeviceOrBuildWhereSql, clause),
    noDeviceOrBuildWhereParams: [...(filters.noDeviceOrBuildWhereParams || []), ...extraParams],
  };
}

export function withSwipeDeviceMatch(filters, deviceMatch) {
  const needle = String(deviceMatch || '').trim().toLowerCase();
  if (!needle) return filters;
  if (filters && filters.deviceMatchApplied === needle) return filters;
  const pat = `%${escapeLike(needle)}%`;
  if (filters && filters.joinedWhereSql !== undefined) {
    const epClause = buildDeviceMatchClause('e');
    const extraParams = [pat, pat, pat, pat];
    const nextEpFilters = filters.episodeFilters
      ? withEpisodeDeviceMatch(filters.episodeFilters, deviceMatch)
      : filters.episodeFilters;
    const singleExistsClause = `EXISTS (SELECT 1 FROM episodes e WHERE e.id = swipes.episode_id AND ${epClause})`;
    return {
      ...filters,
      deviceMatch: String(deviceMatch || '').trim(),
      deviceMatchApplied: needle,
      episodeFilters: nextEpFilters,
      whereSql: andWhere(filters.whereSql, singleExistsClause),
      whereParams: [...(filters.whereParams || []), ...extraParams],
      joinedWhereSql: andWhere(filters.joinedWhereSql, epClause),
      joinedWhereParams: [...(filters.joinedWhereParams || []), ...extraParams],
      ambiguousAppJoinedWhereSql: filters.ambiguousAppJoinedWhereSql !== undefined
        ? andWhere(filters.ambiguousAppJoinedWhereSql, epClause)
        : undefined,
      ambiguousAppJoinedWhereParams: filters.ambiguousAppJoinedWhereParams !== undefined
        ? [...filters.ambiguousAppJoinedWhereParams, ...extraParams]
        : undefined,
      restSql: filters.restSql ? `${filters.restSql} AND ${singleExistsClause}` : singleExistsClause,
      restParams: [...(filters.restParams || []), ...extraParams],
    };
  }
  const clause = `(
    LOWER(COALESCE(device_id, '')) LIKE ? ESCAPE '\\'
    OR device_id IN (
      SELECT device_id FROM devices
      WHERE LOWER(
        COALESCE(alias, '') || ' ' || COALESCE(auto_name, '') || ' ' ||
        COALESCE(os, '') || ' ' || COALESCE(browser, '') || ' ' || COALESCE(gpu, '')
      ) LIKE ? ESCAPE '\\'
    )
  )`;
  return {
    ...filters,
    deviceMatch: String(deviceMatch || '').trim(),
    deviceMatchApplied: needle,
    whereSql: andWhere(filters.whereSql, clause),
    whereParams: [...(filters.whereParams || []), pat, pat],
  };
}

// Check dynamic cause maps against each row's skips before grouping.
// Deficits can then be filled once per group. No new SQL branch is needed.
const reservedCauseKeys = Object.getOwnPropertyNames(Object.prototype)
  .map(key => "'" + key.replaceAll("'", "''") + "'").join(', ');
const validCharge = `j.type = 'integer' AND j.value BETWEEN 1 AND 9007199254740991
  AND j.key <> '' AND j.key NOT IN (${reservedCauseKeys})`;
function validCausesSql(prefix) {
  const source = prefix + 'causes_json';
  return `CASE WHEN ${prefix}skips > 0 AND LENGTH(${source}) > 2 AND json_valid(${source})
    THEN CASE WHEN json_type(${source}) = 'object'
      AND (SELECT TOTAL(j.value) FROM json_each(${source}) j WHERE ${validCharge}) <= ${prefix}skips
      THEN ${source} END END`;
}

// SQL equivalent of episodeBreakdown. Extract the seven counts from the
// small JSONB projection once. Never turn a cadence anomaly into a skip.
const bucketColumns = [...SKIP_BUCKETS, 'unknown'].map(key => {
  const value = `json_extract(dj, '$[3].${key}')`;
  const legacy = key === 'displayExternal' ? `
    WHEN COALESCE(json_type(dj, '$[3]'), '') <> 'object'
      THEN CASE WHEN causes_json LIKE '%"screen"%'
        THEN COALESCE((SELECT j.value FROM json_each(${validCausesSql('')}) j
          WHERE j.key = 'screen' AND ${validCharge}), 0)
        ELSE 0 END` : '';
  return `CASE WHEN skips <= 0 THEN 0${legacy}
    WHEN json_type(dj, '$[3].${key}') = 'integer' THEN MAX(0, ${value})
    ELSE 0 END AS count_${key}`;
}).join(',\n        ');
const bucketTotal = [...SKIP_BUCKETS, 'unknown'].map(key => 'count_' + key).join(' + ');
const bucketSums = SKIP_BUCKETS.map(key =>
  `SUM(CASE WHEN ${bucketTotal} <= skips THEN count_${key} ELSE 0 END) AS sb_${key}`
).join(',\n      ');

const E_MAX_DELAY = `MAX(
  COALESCE(e.handover_max_ms, 0),
  COALESCE(e.frame_work_max_ms, 0),
  COALESCE(e.interval_worst_ms, 0),
  COALESCE(e.max_shown_late_ms, 0)
)`;

const E_WORST_GRADE = `CASE
  WHEN e.fid_worst_grade = 'blurry' OR e.fid_grade = 'blurry' THEN 'blurry'
  WHEN e.fid_worst_grade = 'soft' OR e.fid_grade = 'soft' THEN 'soft'
  WHEN COALESCE(e.fid_worst_grade, '') != '' THEN e.fid_worst_grade
  WHEN COALESCE(e.fid_grade, '') != '' THEN e.fid_grade
  WHEN LENGTH(COALESCE(e.fidelity_json, '')) > 2 AND json_valid(e.fidelity_json)
    THEN COALESCE(NULLIF(json_extract(e.fidelity_json, '$.worstGrade'), ''), NULLIF(json_extract(e.fidelity_json, '$.grade'), ''), '')
  ELSE ''
END`;

const E_WORST_PPT = `CASE
  WHEN e.fid_worst_ppt IS NOT NULL THEN e.fid_worst_ppt
  WHEN e.fid_ppt IS NOT NULL THEN e.fid_ppt
  WHEN LENGTH(COALESCE(e.fidelity_json, '')) > 2 AND json_valid(e.fidelity_json)
    THEN COALESCE(CAST(json_extract(e.fidelity_json, '$.worstPpt') AS REAL), CAST(json_extract(e.fidelity_json, '$.ppt') AS REAL))
  ELSE NULL
END`;

const E_IS_SLOW = episodeSlowOrStalledSql('e');
const E_VISUAL = visualPrioritySql('e');
const E_IS_DELTA_BLANK = episodeIsDeltaBlankSql('e');
const E_QUIET = 'e.skips = 0 AND e.pops = 0 AND e.anomaly_count = 0';

const E_BASE_SCORE = `(
  COALESCE(e.skips, 0) * 1000.0
  + COALESCE(e.pops, 0) * 800.0
  + COALESCE(e.anomaly_count, 0) * 700.0
  + CASE WHEN COALESCE(e.ghost_max, 0) >= 0.70 THEN 500.0 ELSE 0.0 END
  + COALESCE(e.tier_changes, 0) * 200.0
  + CASE WHEN ${E_QUIET} AND COALESCE(e.ghost_max, 0) < 0.70 THEN
      CASE WHEN (e.blank_frames > 0 AND ${E_IS_DELTA_BLANK}) OR ${E_VISUAL} > 0 THEN 100.0 ELSE 0.0 END
    ELSE 0.0 END
  + ${E_MAX_DELAY}
  + CASE WHEN LENGTH(COALESCE(e.trace_json, '')) > 2 THEN 50.0 ELSE 0.0 END
)`;

const E_SES_KEY = `COALESCE(NULLIF(e.session_id, ''), 'anon_' || COALESCE(NULLIF(e.device_id, ''), 'dev') || '_' || CAST(e.ts / 1800000 AS INTEGER))`;
const E_METRIC_VERSION = episodeMetricVersionSql('e');
const E_IS_AMBIG_APP = ambiguousAppSql('e');

// O(N) packed-MAX sample episode expression (exact tie-break: score DESC, ts ASC, id ASC)
const PACK_SAMPLE_SQL = `MAX(printf('%014.2f' || char(31) || '%016d' || char(31) || '%010d' || char(31) || '%d' || char(31) || '%s' || char(31) || '%s' || char(31) || '%s', score, 9999999999999999 - ts, 9999999999 - id, id, host, app, start_url_hash))`;
const PACK_FIRST_KIND_SQL = `MIN(printf('%016d' || char(31) || '%010d' || char(31) || '%s' || char(31) || '%s', ts, id, kind, device_name))`;

function unpackSample(packed) {
  if (!packed || typeof packed !== 'string') {
    return { sampleEpisodeId: null, sampleHost: 'unknown', sampleApp: 'cut', sampleStartHash: '' };
  }
  const parts = packed.split(SEP);
  const id = Number(parts[3] || 0);
  return {
    sampleEpisodeId: id > 0 ? id : null,
    sampleHost: parts[4] || 'unknown',
    sampleApp: parts[5] || 'cut',
    sampleStartHash: sanitizeHash(parts.slice(6).join(SEP), 1024),
  };
}

function unpackFirstKind(packed) {
  if (!packed || typeof packed !== 'string') return { kind: '', deviceName: '' };
  const parts = packed.split(SEP);
  return { kind: parts[2] || '', deviceName: parts.slice(3).join(SEP) || '' };
}

function unpackFirstSes(packed) {
  if (!packed || typeof packed !== 'string') {
    return { host: 'unknown', app: 'cut', deviceId: '', deviceName: '' };
  }
  const parts = packed.split(SEP);
  return {
    host: parts[2] || 'unknown',
    app: parts[3] || 'cut',
    deviceId: parts[4] || '',
    deviceName: parts.slice(5).join(SEP) || '',
  };
}

function formatSlotBase(raw) {
  const frames = Number(raw.frames || 0);
  const skips = Number(raw.skips || 0);
  const pops = Number(raw.pops || 0);
  const fpsCnt = Number(raw.fpsCount || 0);
  const hzCnt = Number(raw.hzCount || 0);
  const drawHzCnt = Number(raw.drawHzCount || 0);
  return {
    episodes: Number(raw.episodes || 0),
    skippedEpisodes: Number(raw.skippedEpisodes || 0),
    smoothEpisodes: Number(raw.smoothEpisodes || 0),
    poppedEpisodes: Number(raw.poppedEpisodes || 0),
    tierChangedEpisodes: Number(raw.tierChangedEpisodes || 0),
    softEpisodes: Number(raw.softEpisodes || 0),
    blurryEpisodes: Number(raw.blurryEpisodes || 0),
    ghostedEpisodes: Number(raw.ghostedEpisodes || 0),
    severeGhostEpisodes: Number(raw.severeGhostEpisodes || 0),
    anomalyEpisodes: Number(raw.anomalyEpisodes || 0),
    slowEpisodes: Number(raw.slowEpisodes || 0),
    longDrawGapEpisodes: Number(raw.longDrawGapEpisodes || 0),
    webkitBegunLate: raw.webkitBegunLate ?? null,
    skips,
    pops,
    popRule: raw.popRule,   // (absent in the rows of noDeviceSql, which does not ask for it: null would say that nothing there counts pops)
    tierChanges: Number(raw.tierChanges || 0),
    popReadbacks: Number(raw.popReadbacks || 0),
    totalAnomalies: Number(raw.totalAnomalies || 0),
    totalBlankFrames: Number(raw.totalBlankFrames || 0),
    frames,
    skipRatePer1kFrames: frames > 0 ? round2((skips * 1000) / frames) : 0,
    popRatePer1kFrames: frames > 0 ? round2((pops * 1000) / frames) : 0,
    avgFps: fpsCnt > 0 ? round1(Number(raw.fpsSum || 0) / fpsCnt) : 0,
    avgHz: hzCnt > 0 ? round1(Number(raw.hzSum || 0) / hzCnt) : 0,
    avgDrawHz: drawHzCnt > 0 ? round1(Number(raw.drawHzSum || 0) / drawHzCnt) : 0,
    maxPacerDiv: Math.round(Number(raw.maxPacerDiv || 0)),
    maxHandoverMs: round2(raw.maxHandoverMs || 0),
    maxWorkMs: round2(raw.maxWorkMs || 0),
    maxIntervalMs: round2(raw.maxIntervalMs || 0),
    maxShownLateMs: round2(raw.maxShownLateMs || 0),
    maxDelayMs: round2(raw.maxDelayMs || 0),
    maxPopScore: round2(raw.maxPopScore || 0),
    maxGhostScore: round3(raw.maxGhostScore || 0),
    maxGhostStepPx: round2(raw.maxGhostStepPx || 0),
    worstPpt: raw.worstPpt !== null && raw.worstPpt !== undefined ? round2(raw.worstPpt) : null,
    worstCenterBlurRatio: raw.worstCenterBlurRatio !== null && raw.worstCenterBlurRatio !== undefined
      ? round3(raw.worstCenterBlurRatio)
      : null,
    lastTs: Number(raw.lastTs || 0),
  };
}

function resolveDeviceInfo(deviceId, fallbackName, deviceMap) {
  const devRow = deviceId ? deviceMap.get(deviceId) : null;
  const deviceLabel = (devRow && (devRow.alias || devRow.auto_name)) || fallbackName || deviceId || 'Unknown device';
  const deviceClass = (devRow && devRow.device_class) || 'desktop';
  return { deviceLabel, deviceClass };
}

function computeTimelineParams({ window, windowStartTs, windowEndTs, bucketFrom, bucketTo, minTs, maxTs, totalEpisodes }) {
  if (!totalEpisodes && window === 'all' && bucketFrom === null && bucketTo === null) {
    return null;
  }
  let startTs;
  let endTs;
  let bucketCount;
  if (bucketFrom !== null && bucketTo !== null && bucketTo > bucketFrom) {
    startTs = bucketFrom;
    endTs = bucketTo;
    bucketCount = 12;
  } else if (windowStartTs !== null) {
    startTs = windowStartTs;
    endTs = maxTs !== null && maxTs !== undefined ? Math.max(windowEndTs, Number(maxTs) + 1) : windowEndTs;
    bucketCount = window === '1h' ? 20 : window === '24h' ? 24 : window === '7d' ? 28 : 30;
  } else {
    const lo = Number(minTs || 0);
    const hi = Number(maxTs || lo);
    startTs = lo;
    endTs = Math.max(hi + 1, lo + 60000);
    bucketCount = 24;
  }
  const span = Math.max(bucketCount, endTs - startTs);
  const step = Math.ceil(span / bucketCount);
  return { startTs, endTs, bucketCount, step };
}

async function runTimelineSql(db, whereSql, whereParams, params) {
  const { startTs, bucketCount, step } = params;
  const sql = `
    SELECT
      MIN(?, MAX(0, CAST((e.ts - ?) / ? AS INTEGER))) AS b_idx,
      COUNT(*) AS episodes,
      SUM(CASE WHEN e.skips > 0 THEN 1 ELSE 0 END) AS skippedEpisodes,
      SUM(CASE WHEN e.skips > 0 THEN 0 ELSE 1 END) AS smoothEpisodes,
      SUM(CASE WHEN COALESCE(e.pops, 0) > 0 THEN 1 ELSE 0 END) AS poppedEpisodes,
      SUM(CASE WHEN COALESCE(e.tier_changes, 0) > 0 THEN 1 ELSE 0 END) AS tierChangedEpisodes,
      SUM(CASE WHEN e.fid_worst_grade = 'blurry' OR e.fid_grade = 'blurry' THEN 1 ELSE 0 END) AS blurryEpisodes,
      SUM(CASE WHEN COALESCE(e.ghost_max, 0) >= 0.40 THEN 1 ELSE 0 END) AS ghostedEpisodes,
      SUM(CASE WHEN COALESCE(e.ghost_max, 0) >= 0.70 THEN 1 ELSE 0 END) AS severeGhostEpisodes,
      SUM(CASE WHEN COALESCE(e.anomaly_count, 0) > 0 OR (COALESCE(e.blank_frames, 0) > 0 AND ${E_IS_DELTA_BLANK}) THEN 1 ELSE 0 END) AS anomalyEpisodes,
      SUM(COALESCE(e.skips, 0)) AS skips,
      SUM(COALESCE(e.pops, 0)) AS pops,
      SUM(COALESCE(e.tier_changes, 0)) AS tierChanges,
      SUM(COALESCE(e.anomaly_count, 0)) AS anomalies,
      SUM(CASE WHEN COALESCE(e.blank_frames, 0) > 0 AND ${E_IS_DELTA_BLANK} THEN e.blank_frames ELSE 0 END) AS blankFrames,
      MAX(COALESCE(e.max_pop_score, 0)) AS maxPopScore,
      MAX(COALESCE(e.ghost_max, 0)) AS maxGhostScore,
      SUM(COALESCE(e.frames, 0)) AS frames,
      MAX(COALESCE(e.handover_max_ms, 0)) AS maxHandoverMs,
      MAX(COALESCE(e.frame_work_max_ms, 0)) AS maxWorkMs,
      MAX(COALESCE(e.interval_worst_ms, 0)) AS maxIntervalMs,
      MAX(COALESCE(e.max_shown_late_ms, 0)) AS maxShownLateMs,
      MAX(${E_MAX_DELAY}) AS maxDelayMs
    FROM episodes e
    ${whereSql}
    GROUP BY b_idx
  `;
  const res = await db.prepare(sql).bind(bucketCount - 1, startTs, step, ...whereParams).all();
  const byIdx = new Map();
  for (const r of res?.results || []) {
    byIdx.set(Number(r.b_idx), r);
  }
  const buckets = [];
  for (let i = 0; i < bucketCount; i++) {
    const bStart = startTs + i * step;
    const bEnd = bStart + step;
    const r = byIdx.get(i);
    buckets.push({
      bucketTs: bStart,
      bucketEndTs: bEnd,
      episodes: Number(r?.episodes || 0),
      skippedEpisodes: Number(r?.skippedEpisodes || 0),
      smoothEpisodes: Number(r?.smoothEpisodes || 0),
      poppedEpisodes: Number(r?.poppedEpisodes || 0),
      tierChangedEpisodes: Number(r?.tierChangedEpisodes || 0),
      blurryEpisodes: Number(r?.blurryEpisodes || 0),
      ghostedEpisodes: Number(r?.ghostedEpisodes || 0),
      severeGhostEpisodes: Number(r?.severeGhostEpisodes || 0),
      anomalyEpisodes: Number(r?.anomalyEpisodes || 0),
      skips: Number(r?.skips || 0),
      pops: Number(r?.pops || 0),
      tierChanges: Number(r?.tierChanges || 0),
      anomalies: Number(r?.anomalies || 0),
      blankFrames: Number(r?.blankFrames || 0),
      maxPopScore: round2(r?.maxPopScore || 0),
      maxGhostScore: round3(r?.maxGhostScore || 0),
      frames: Number(r?.frames || 0),
      maxDelayMs: round2(r?.maxDelayMs || 0),
      maxHandoverMs: round2(r?.maxHandoverMs || 0),
      maxWorkMs: round2(r?.maxWorkMs || 0),
      maxIntervalMs: round2(r?.maxIntervalMs || 0),
      maxShownLateMs: round2(r?.maxShownLateMs || 0),
    });
  }
  return buckets;
}

export async function querySummaryFromDb(db, filters, options = {}) {
  const comboLimit = clampInt(options.comboLimit ?? filters.comboLimit ?? 40, 1, 500, 40);
  const sessionLimit = clampInt(options.sessionLimit ?? 25, 1, 200, 25);
  const sessionStepsLimit = clampInt(options.sessionStepsLimit ?? 12, 1, 32, 12);
  const includeTimeline = options.includeTimeline !== false;
  const includeSessions = options.includeSessions !== false;
  const includeDevices = options.includeDevices !== false;
  const includeAvailableBuilds = options.includeAvailableBuilds !== false;

  const whereSql = filters.whereSql || '';
  const whereParams = filters.whereParams || [];

  const eHost = "COALESCE(NULLIF(e.host, ''), 'unknown')";
  const eApp = `CASE WHEN ${E_IS_AMBIG_APP} THEN '' ELSE TRIM(e.app) END`;
  const eStartHash = "COALESCE(NULLIF(e.start_url_hash, ''), e.url_hash, '')";
  const eKind = "COALESCE(e.kind, '')";
  const eDevName = "COALESCE(e.device_name, '')";

  const djMetricVersion = `(CASE WHEN COALESCE(json_extract(dj, '$[0]'), json_extract(dj, '$[1]')) IS NOT NULL THEN CAST(COALESCE(json_extract(dj, '$[0]'), json_extract(dj, '$[1]')) AS INTEGER) ELSE 1 END)`;
  const djIsDeltaBlank = `(COALESCE(CAST(COALESCE(json_extract(dj, '$[0]'), json_extract(dj, '$[1]')) AS INTEGER), 1) >= 2 OR COALESCE(json_extract(dj, '$[2]'), '') IN ('delta', 'window-delta'))`;
  // Older timers reported durations without sample counts. A missing
  // timer or an explicit zero samples must not contribute a zero duration.
  const gpuTime = key => `CASE WHEN json_type(dj, '$[4].${key}') IN ('integer', 'real')
      AND json_extract(dj, '$[4].timerSupported') IS NOT 0
      AND json_extract(dj, '$[4].gpuTimerSamples') IS NOT 0
      THEN json_extract(dj, '$[4].${key}') END`;
  const djHasGpuMetrics = `(json_type(dj, '$[4]') = 'object' AND (
    gpu_p50 IS NOT NULL OR gpu_p95 IS NOT NULL OR gpu_max IS NOT NULL OR gpu_queue > 0
    OR COALESCE(CAST(json_extract(dj, '$[4].gpuInFlightMax') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[4].fboPassesMax') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[4].drawCallsMax') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[4].simRes') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[4].dyeRes') AS INTEGER), 0) > 0
  ))`;
  const djIsSlow = `(
    interval_worst_ms >= 45
    OR frame_work_max_ms >= 40
    OR slow_frames >= 15
    OR long_gap
    OR (frames > 0 AND json_type(dj, '$[5]') IN ('integer', 'real') AND CAST(json_extract(dj, '$[5]') AS REAL) < 45)
    OR COALESCE(CAST(json_extract(dj, '$[6]') AS REAL), 0) >= 250
    OR COALESCE(CAST(json_extract(dj, '$[7]') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[8]') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[9]') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[10]') AS INTEGER), 0) > 0
    OR COALESCE(CAST(json_extract(dj, '$[4].gpuQueueMsMax') AS REAL), 0) >= 30
  )`;
  const packSampleWithSlowSql = `MAX(printf('%014.2f' || char(31) || '%016d' || char(31) || '%010d' || char(31) || '%d' || char(31) || '%s' || char(31) || '%s' || char(31) || '%s', base_score + CASE WHEN ${djIsSlow} THEN 250.0 ELSE 0.0 END, 9999999999999999 - ts, 9999999999 - id, id, host, app, start_url_hash))`;

  // Single-pass GROUP BY over episodes: parse diagnostics_json at most once per row into a compact JSONB array
  // so SQLite avoids re-parsing ~10 MB of diagnostics_json dozens of times per row in the outer aggregates.
  const rollupSql = (predicate) => `
    WITH base AS MATERIALIZED (
      SELECT
        e.id,
        e.ts,
        COALESCE(NULLIF(e.sig, ''), '?') AS sig,
        ${eKind} AS kind,
        COALESCE(NULLIF(e.print, ''), '?') AS print,
        COALESCE(NULLIF(e.chart, ''), '?') AS chart,
        COALESCE(e.mode, '') AS mode,
        COALESCE(e.primary_action, '') AS primary_action,
        COALESCE(e.device_id, '') AS device_id,
        ${eDevName} AS device_name,
        ${eHost} AS host,
        ${eApp} AS app,
        COALESCE(TRIM(e.build_id), '') AS build_id,
        ${eStartHash} AS start_url_hash,
        CASE
          WHEN LENGTH(COALESCE(e.actions_json, '')) > 2 AND json_valid(e.actions_json) THEN e.actions_json
          ELSE COALESCE(NULLIF(e.primary_action, ''), CASE WHEN e.playing THEN 'play' ELSE 'idle' END)
        END AS actions_key,
        COALESCE(e.frames, 0) AS frames,
        COALESCE(e.slow_frames, 0) AS slow_frames,
        COALESCE(e.skips, 0) AS skips,
        COALESCE(e.pops, 0) AS pops,
        COALESCE(e.tier_changes, 0) AS tier_changes,
        COALESCE(e.pop_readbacks, 0) AS pop_readbacks,
        COALESCE(e.max_pop_score, 0) AS max_pop_score,
        COALESCE(e.ghost_max, 0) AS ghost_max,
        COALESCE(e.ghost_step_px, 0) AS ghost_step_px,
        COALESCE(e.edge_sharpness, 0) AS edge_sharpness,
        COALESCE(e.center_blur_ratio, 1) AS center_blur_ratio,
        COALESCE(e.anomaly_count, 0) AS anomaly_count,
        COALESCE(e.blank_frames, 0) AS blank_frames,
        CASE WHEN ${E_IS_AMBIG_APP} THEN 1 ELSE 0 END AS is_ambig_app,
        COALESCE(e.fps, 0) AS fps,
        COALESCE(e.hz, 60) AS hz,
        e.draw_hz,
        CASE WHEN COALESCE(e.pacer_div, 0) > 0 THEN e.pacer_div ELSE 1 END AS pacer_div,
        CASE
          WHEN COALESCE(e.hz, 60) BETWEEN 50 AND 70 THEN '60 Hz'
          WHEN COALESCE(e.hz, 60) BETWEEN 110 AND 130 THEN
            CASE
              WHEN (CASE WHEN COALESCE(e.pacer_div, 0) > 0 THEN e.pacer_div ELSE 1 END) >= 2
                THEN '120 Hz (div' || CAST((CASE WHEN COALESCE(e.pacer_div, 0) > 0 THEN e.pacer_div ELSE 1 END) AS INTEGER) || ')'
              ELSE '120 Hz (div1)'
            END
          ELSE 'Other Hz'
        END AS hz_bucket,
        COALESCE(e.handover_max_ms, 0) AS handover_max_ms,
        COALESCE(e.frame_work_max_ms, 0) AS frame_work_max_ms,
        COALESCE(e.interval_worst_ms, 0) AS interval_worst_ms,
        COALESCE(e.max_shown_late_ms, 0) AS max_shown_late_ms,
        ${E_MAX_DELAY} AS max_delay,
        ${E_WORST_GRADE} AS eff_grade,
        ${E_WORST_PPT} AS eff_ppt,
        ${E_BASE_SCORE} AS base_score,
        CASE WHEN LENGTH(COALESCE(e.diagnostics_json, '')) > 2 AND json_valid(e.diagnostics_json) THEN
          jsonb_extract(
            e.diagnostics_json,
            '$.metricVersion',
            '$.telemetryVersion',
            '$.blankFramesMode',
            '$.skipBreakdown',
            '$.gpuMetrics',
            '$.min1sFps',
            '$.maxStallMs',
            '$.webkitBegunLate',
            '$.onsetSkips',
            '$.stood.presentation.held',
            '$.stood.presentation.lost',
            '$.verySlowFrames',
            '$.popRule'
          )
        END AS dj,
        e.causes_json
      FROM episodes e
      ${predicate}
    ), counted AS (
      -- LIMIT -1 prevents flattening into the outer aggregate. The JSONB
      -- fields are decoded once per row without a second materialized table.
      SELECT base.*, ${bucketColumns}, CASE WHEN ${longDrawGapSql('', true)} THEN 1 ELSE 0 END AS long_gap,
        ${gpuTime('gpuMsP50')} AS gpu_p50, ${gpuTime('gpuMsP95')} AS gpu_p95, ${gpuTime('gpuMsMax')} AS gpu_max,
        COALESCE(CAST(json_extract(dj, '$[4].gpuQueueMsMax') AS REAL), 0) AS gpu_queue
      FROM base LIMIT -1
    )
    SELECT
      sig, print, chart, mode, primary_action, device_id, build_id, actions_key, hz_bucket,
      ${djMetricVersion} AS metric_version,
      ${popRuleSql("json_extract(dj, '$[12]')", 'app')} AS pop_rule,
      COUNT(*) AS episodes,
      SUM(CASE WHEN skips > 0 THEN 1 ELSE 0 END) AS skipped_ep,
      SUM(CASE WHEN pops > 0 THEN 1 ELSE 0 END) AS popped_ep,
      SUM(CASE WHEN tier_changes > 0 THEN 1 ELSE 0 END) AS tier_ep,
      SUM(CASE WHEN eff_grade = 'soft' THEN 1 ELSE 0 END) AS soft_ep,
      SUM(CASE WHEN eff_grade = 'blurry' THEN 1 ELSE 0 END) AS blurry_ep,
      SUM(CASE WHEN ghost_max >= 0.40 THEN 1 ELSE 0 END) AS ghost_ep,
      SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END) AS sev_ghost_ep,
      SUM(CASE WHEN anomaly_count > 0 OR (blank_frames > 0 AND ${djIsDeltaBlank}) THEN 1 ELSE 0 END) AS anom_ep,
      SUM(CASE WHEN anomaly_count > 0 THEN 1 ELSE 0 END) AS direct_anom_ep,
      SUM(CASE WHEN anomaly_count = 0 AND blank_frames > 0 AND NOT ${djIsDeltaBlank} THEN 1 ELSE 0 END) AS ambig_blank_ep,
      SUM(CASE WHEN ${djIsSlow} THEN 1 ELSE 0 END) AS slow_ep,
      SUM(long_gap) AS gap_ep,
      SUM(CASE WHEN json_type(dj, '$[7]') IN ('integer', 'real') THEN json_extract(dj, '$[7]') END) AS webkit_late,
      SUM(CASE WHEN hz BETWEEN 50 AND 70 THEN 1 ELSE 0 END) AS hz_60_ep,
      SUM(CASE WHEN hz BETWEEN 110 AND 130 THEN 1 ELSE 0 END) AS hz_120_ep,
      SUM(CASE WHEN hz > 0 AND NOT (hz BETWEEN 50 AND 70) AND NOT (hz BETWEEN 110 AND 130) THEN 1 ELSE 0 END) AS hz_other_ep,
      SUM(skips) AS skips,
      SUM(pops) AS pops,
      SUM(tier_changes) AS tier_changes,
      SUM(pop_readbacks) AS pop_readbacks,
      SUM(anomaly_count) AS total_anomalies,
      SUM(CASE WHEN blank_frames > 0 AND ${djIsDeltaBlank} THEN blank_frames ELSE 0 END) AS total_blank_frames,
      SUM(CASE WHEN blank_frames > 0 AND NOT ${djIsDeltaBlank} THEN 1 ELSE 0 END) AS legacy_blank_rows,
      SUM(CASE WHEN blank_frames > 0 AND NOT ${djIsDeltaBlank} THEN blank_frames ELSE 0 END) AS legacy_blank_raw_sum,
      MAX(CASE WHEN blank_frames > 0 AND NOT ${djIsDeltaBlank} THEN blank_frames ELSE 0 END) AS legacy_blank_max,
      SUM(is_ambig_app) AS ambig_app_ep,
      SUM(frames) AS frames,
      SUM(CASE WHEN fps > 0 THEN fps ELSE 0 END) AS fps_sum,
      SUM(CASE WHEN fps > 0 THEN 1 ELSE 0 END) AS fps_cnt,
      SUM(CASE WHEN hz > 0 THEN hz ELSE 0 END) AS hz_sum,
      SUM(CASE WHEN hz > 0 THEN 1 ELSE 0 END) AS hz_cnt,
      SUM(CASE WHEN draw_hz > 0 THEN draw_hz ELSE 60 END) AS draw_hz_sum,
      COUNT(*) AS draw_hz_cnt,
      MAX(pacer_div) AS max_div,
      SUM(CASE WHEN print IN ('fluid', 'jets') AND pop_readbacks > 0 THEN 1 ELSE 0 END) AS fluid_rb,
      MAX(handover_max_ms) AS max_ho,
      MAX(frame_work_max_ms) AS max_wk,
      MAX(interval_worst_ms) AS max_iv,
      MAX(max_shown_late_ms) AS max_sl,
      MAX(max_delay) AS max_delay,
      MAX(max_pop_score) AS max_pop,
      MAX(ghost_max) AS max_ghost,
      MAX(ghost_step_px) AS max_gstep,
      MAX(CASE WHEN eff_ppt IS NOT NULL AND eff_ppt > 0 THEN eff_ppt END) AS worst_ppt,
      MIN(CASE WHEN edge_sharpness >= 0.04 AND center_blur_ratio > 0 THEN center_blur_ratio END) AS worst_cbr,
      MIN(ts) AS min_ts,
      MAX(ts) AS max_ts,
      ${packSampleWithSlowSql} AS sp,
      ${PACK_FIRST_KIND_SQL} AS fk,
      ${bucketSums},
      MAX(gpu_p95) AS gm_p95,
      MAX(gpu_max) AS gm_max,
      MAX(gpu_queue) AS gm_q_max,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].gpuInFlightMax') AS INTEGER), 0)) AS gm_inflight_max,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].fboPassesMax') AS INTEGER), 0)) AS gm_fbo,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].drawCallsMax') AS INTEGER), 0)) AS gm_draws,
      SUM(CASE WHEN ${djHasGpuMetrics} THEN 1 ELSE 0 END) AS gm_ep,
      SUM(CASE WHEN ${djHasGpuMetrics} THEN skips ELSE 0 END) AS gm_skips,
      SUM(CASE WHEN ${djHasGpuMetrics} THEN frames ELSE 0 END) AS gm_frames,
      SUM(gpu_p50) AS gm_p50_sum,
      COUNT(gpu_p50) AS gm_p50_cnt,
      SUM(COALESCE(CAST(json_extract(dj, '$[4].compilesInEpisode') AS INTEGER), 0)) AS gm_comp,
      SUM(COALESCE(CAST(json_extract(dj, '$[4].fboAllocsInEpisode') AS INTEGER), 0)) AS gm_alloc,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].simRes') AS INTEGER), 0)) AS gm_sim_max,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].dyeRes') AS INTEGER), 0)) AS gm_dye_max,
      MAX(CASE WHEN COALESCE(json_extract(dj, '$[4].childActive'), 0) THEN 1 ELSE 0 END) AS gm_child_active,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].childRes') AS INTEGER), 0)) AS gm_child_res_max,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].cuspCount') AS INTEGER), 0)) AS gm_cusps,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].bloomLevels') AS INTEGER), 0)) AS gm_bloom,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].shutTaps') AS INTEGER), 0)) AS gm_shut,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].renderW') AS INTEGER), 0)) AS gm_rw_max,
      MAX(COALESCE(CAST(json_extract(dj, '$[4].renderH') AS INTEGER), 0)) AS gm_rh_max,
      -- Link to the episode behind the hotspot's ranking, newest first on a tie.
      MAX(CASE WHEN ${djHasGpuMetrics} THEN printf('%010.2f' || char(31) || '%016d' || char(31) || '%010d' || char(31) || '%d',
        MAX(COALESCE(gpu_p95, 0), gpu_queue), ts, id, id) END) AS gp,
      MAX(CASE WHEN json_type(dj, '$[4]') = 'object' THEN printf('%016d' || char(31) || '%010d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%s' || char(31) || '%s', ts, id, COALESCE(CAST(json_extract(dj, '$[4].simRes') AS INTEGER), 0), COALESCE(CAST(json_extract(dj, '$[4].dyeRes') AS INTEGER), 0), COALESCE(CAST(json_extract(dj, '$[4].childRes') AS INTEGER), 0), COALESCE(CAST(json_extract(dj, '$[4].renderW') AS INTEGER), 0), COALESCE(CAST(json_extract(dj, '$[4].renderH') AS INTEGER), 0), kind, device_name) END) AS gl
    FROM counted
    GROUP BY ${ROLLUP_GROUP.join(', ')}
  `;

  // Reuse the sessions scan for attendance. Order only narrow rows, keeping diagnostics
  // and traces out of the window sort. Only mixed action lists need a json_each walk.
  const literals = (xs) => xs.map((x) => `'${x.replaceAll("'", "''")}'`).join(', ');
  const autoActs = literals([...NOT_HAND]);
  const autoLists = literals([...NOT_HAND].map((act) => JSON.stringify([act])));
  const sessionFields = includeSessions ? `
        ${E_SES_KEY} AS ses_key,
        MAX(CASE WHEN COALESCE(e.session_id, '') != '' THEN 1 ELSE 0 END) AS has_real_ses,
        MIN(e.ts) AS start_ts,
        MAX(e.ts) AS end_ts,
        COUNT(*) AS episodes,
        SUM(CASE WHEN COALESCE(e.skips, 0) > 0 THEN 1 ELSE 0 END) AS skipped_ep,
        SUM(COALESCE(e.skips, 0)) AS skips,
        SUM(COALESCE(e.frames, 0)) AS frames,
        MAX(e.delay) AS max_delay,
        MIN(printf('%016d' || char(31) || '%010d' || char(31) || '%s' || char(31) || '%s' || char(31) || '%s' || char(31) || '%s',
          e.ts, e.id, ${eHost}, ${eApp}, COALESCE(e.device_id, ''), ${eDevName})) AS fs
    ` : "COUNT(DISTINCT NULLIF(e.session_id, '')) AS active_sessions";
  const sessionsSql = `
    WITH activity AS (
      SELECT e.id, e.ts, e.session_id, e.device_id, e.frames, e.skips,
        ${includeSessions ? `e.device_name, e.host, e.app, ${E_MAX_DELAY} AS delay,` : ''}
        -- Only explicitly reported grades belong in the attended denominator.
        CASE WHEN e.fid_worst_grade = 'blurry' OR e.fid_grade = 'blurry' THEN 'blurry'
             WHEN e.fid_worst_grade = 'soft' OR e.fid_grade = 'soft' THEN 'soft'
             ELSE COALESCE(NULLIF(e.fid_worst_grade, ''), e.fid_grade) END AS grade,
        -- cpuPressureCode, in the existing session scan. A missing or
        -- stale measurement is unknown even if an old level is present.
        CASE WHEN e.diagnostics_json LIKE '%"loadContext"%' AND json_valid(e.diagnostics_json)
          AND json_extract(e.diagnostics_json, '$.loadContext.v') = 1
          AND json_extract(e.diagnostics_json, '$.loadContext.cpuStatus') = 'observed'
          THEN CASE json_extract(e.diagnostics_json, '$.loadContext.cpuPeak')
            WHEN 'critical' THEN 2 WHEN 'serious' THEN 2
            WHEN 'nominal' THEN 1 WHEN 'fair' THEN 1 ELSE 0 END
          ELSE 0 END AS pressure,
        -- Where a helper on a Mac told: how much of a core its compositor had, and the skips laid to the screen. Few
        -- episodes have it, so a text is searched once before it is parsed.
        CASE WHEN e.skips > 0 AND instr(e.diagnostics_json, '"compositor"') AND json_valid(e.diagnostics_json)
          THEN json_extract(e.diagnostics_json, '$.loadContext.compositor', '$.skipBreakdown.displayExternal') END AS mac,
        CASE
          WHEN e.reason = 'idle-sleep' THEN 0
          WHEN e.diagnostics_json LIKE '%"ui"%' AND json_valid(e.diagnostics_json) THEN
            NOT COALESCE(json_extract(e.diagnostics_json, '$.ui.idleSleep'), 0)
            AND (COALESCE(json_extract(e.diagnostics_json, '$.ui.focused'), 1)
              OR json_extract(e.diagnostics_json, '$.ui.framed')
              OR json_extract(e.diagnostics_json, '$.ui.hidden')
              OR e.reason IN ('hidden','pagehide'))
          ELSE 1
        END AS watched,
        MAX(CASE
          WHEN TRIM(COALESCE(e.primary_action, '')) NOT IN (${autoActs}) THEN e.ts
          WHEN LENGTH(e.actions_json) > 2 AND e.actions_json NOT IN (${autoLists}) AND json_valid(e.actions_json)
            THEN CASE WHEN EXISTS (SELECT 1 FROM json_each(e.actions_json) WHERE TRIM(value) NOT IN (${autoActs})) THEN e.ts END
        END) OVER (
          PARTITION BY COALESCE(e.device_id, ''), COALESCE(NULLIF(${eApp}, ''), 'cut'), COALESCE(e.session_id, '')
          ORDER BY e.ts, e.id ROWS UNBOUNDED PRECEDING
        ) AS last_hand
      FROM episodes e ${whereSql}
    ), marked AS (
      SELECT *, watched AND ts - last_hand < ${ATTENDED_WINDOW_MS} AS near_input FROM activity
    )
    SELECT
      COUNT(*) FILTER (WHERE pressure > 0) AS observed_cpu,
      COUNT(*) FILTER (WHERE pressure = 2) AS high_cpu,
      SUM(skips) FILTER (WHERE pressure = 2) AS high_cpu_skips,
      COUNT(json_extract(mac, '$[0]')) AS told_mac,
      COUNT(*) FILTER (WHERE json_extract(mac, '$[0]') >= ${COMPOSITOR_BUSY}) AS busy_mac,
      SUM(skips) FILTER (WHERE json_extract(mac, '$[0]') >= ${COMPOSITOR_BUSY}) AS busy_mac_skips,
      SUM(json_extract(mac, '$[1]')) FILTER (WHERE json_extract(mac, '$[0]') >= ${COMPOSITOR_BUSY}) AS busy_mac_screen_skips,
      COUNT(*) FILTER (WHERE near_input) AS input_episodes,
      SUM(skips) FILTER (WHERE near_input) AS input_skips,
      SUM(frames) FILTER (WHERE near_input) AS input_frames,
      COUNT(*) FILTER (WHERE near_input AND frames > 0 AND grade IN ('sharp','soft','blurry')) AS input_graded,
      COUNT(*) FILTER (WHERE near_input AND frames > 0 AND grade = 'soft') AS input_soft,
      COUNT(*) FILTER (WHERE near_input AND frames > 0 AND grade = 'blurry') AS input_blurry,
      ${sessionFields}
    FROM marked e
    ${includeSessions ? 'GROUP BY ses_key ORDER BY end_ts DESC, ses_key ASC' : ''}
  `;

  // Optional Query: devices window stats when filters.device is active (single-pass, NO MATERIALIZED CTE)
  const noDeviceSql = `
    SELECT
      COALESCE(e.device_id, '') AS deviceId,
      COUNT(*) AS episodes,
      SUM(CASE WHEN COALESCE(e.skips, 0) > 0 THEN 1 ELSE 0 END) AS skippedEpisodes,
      SUM(CASE WHEN COALESCE(e.skips, 0) > 0 THEN 0 ELSE 1 END) AS smoothEpisodes,
      SUM(CASE WHEN COALESCE(e.pops, 0) > 0 THEN 1 ELSE 0 END) AS poppedEpisodes,
      SUM(CASE WHEN COALESCE(e.tier_changes, 0) > 0 THEN 1 ELSE 0 END) AS tierChangedEpisodes,
      SUM(CASE WHEN (${E_WORST_GRADE}) = 'soft' THEN 1 ELSE 0 END) AS softEpisodes,
      SUM(CASE WHEN (${E_WORST_GRADE}) = 'blurry' THEN 1 ELSE 0 END) AS blurryEpisodes,
      SUM(CASE WHEN COALESCE(e.ghost_max, 0) >= 0.40 THEN 1 ELSE 0 END) AS ghostedEpisodes,
      SUM(CASE WHEN COALESCE(e.ghost_max, 0) >= 0.70 THEN 1 ELSE 0 END) AS severeGhostEpisodes,
      SUM(CASE WHEN COALESCE(e.anomaly_count, 0) > 0 OR (COALESCE(e.blank_frames, 0) > 0 AND ${E_IS_DELTA_BLANK}) THEN 1 ELSE 0 END) AS anomalyEpisodes,
      SUM(CASE WHEN ${E_IS_SLOW} THEN 1 ELSE 0 END) AS slowEpisodes,
      SUM(CASE WHEN ${longDrawGapSql('e')} THEN 1 ELSE 0 END) AS longDrawGapEpisodes,
      SUM(CASE WHEN json_valid(e.diagnostics_json) THEN
        CASE WHEN json_type(e.diagnostics_json, '$.webkitBegunLate') IN ('integer', 'real')
          THEN json_extract(e.diagnostics_json, '$.webkitBegunLate') END END) AS webkitBegunLate,
      SUM(COALESCE(e.skips, 0)) AS skips,
      SUM(COALESCE(e.pops, 0)) AS pops,
      SUM(COALESCE(e.tier_changes, 0)) AS tierChanges,
      SUM(COALESCE(e.pop_readbacks, 0)) AS popReadbacks,
      SUM(COALESCE(e.anomaly_count, 0)) AS totalAnomalies,
      SUM(CASE WHEN COALESCE(e.blank_frames, 0) > 0 AND ${E_IS_DELTA_BLANK} THEN e.blank_frames ELSE 0 END) AS totalBlankFrames,
      SUM(COALESCE(e.frames, 0)) AS frames,
      SUM(CASE WHEN COALESCE(e.fps, 0) > 0 THEN e.fps ELSE 0 END) AS fpsSum,
      SUM(CASE WHEN COALESCE(e.fps, 0) > 0 THEN 1 ELSE 0 END) AS fpsCount,
      SUM(CASE WHEN COALESCE(e.hz, 60) > 0 THEN COALESCE(e.hz, 60) ELSE 0 END) AS hzSum,
      SUM(CASE WHEN COALESCE(e.hz, 60) > 0 THEN 1 ELSE 0 END) AS hzCount,
      SUM(CASE WHEN COALESCE(e.draw_hz, 0) > 0 THEN e.draw_hz ELSE 60 END) AS drawHzSum,
      COUNT(*) AS drawHzCount,
      MAX(CASE WHEN COALESCE(e.pacer_div, 0) > 0 THEN e.pacer_div ELSE 1 END) AS maxPacerDiv,
      MAX(COALESCE(e.handover_max_ms, 0)) AS maxHandoverMs,
      MAX(COALESCE(e.frame_work_max_ms, 0)) AS maxWorkMs,
      MAX(COALESCE(e.interval_worst_ms, 0)) AS maxIntervalMs,
      MAX(COALESCE(e.max_shown_late_ms, 0)) AS maxShownLateMs,
      MAX(${E_MAX_DELAY}) AS maxDelayMs,
      MAX(COALESCE(e.max_pop_score, 0)) AS maxPopScore,
      MAX(COALESCE(e.ghost_max, 0)) AS maxGhostScore,
      MAX(COALESCE(e.ghost_step_px, 0)) AS maxGhostStepPx,
      MAX(CASE WHEN (${E_WORST_PPT}) IS NOT NULL AND (${E_WORST_PPT}) > 0 THEN (${E_WORST_PPT}) END) AS worstPpt,
      MIN(CASE WHEN COALESCE(e.edge_sharpness, 0) >= 0.04 AND COALESCE(e.center_blur_ratio, 1) > 0 THEN e.center_blur_ratio END) AS worstCenterBlurRatio,
      MAX(e.ts) AS lastTs
    FROM episodes e
    ${andWhere(filters.noDeviceWhereSql || '', "COALESCE(e.device_id, '') != ''")}
    GROUP BY e.device_id
  `;

  // Optional Query: availableBuilds when filters.buildId is active
  const noBuildSql = `
    SELECT
      TRIM(build_id) AS buildId,
      COUNT(*) AS episodes,
      SUM(COALESCE(skips, 0)) AS skips,
      SUM(COALESCE(pops, 0)) AS pops,
      MAX(ts) AS lastTs
    FROM episodes
    ${andWhere(filters.noBuildWhereSql || '', "TRIM(COALESCE(build_id, '')) != ''")}
    GROUP BY TRIM(build_id)
    ORDER BY lastTs DESC, episodes DESC
  `;

  const wantExcludedAmbiguousApp = Boolean(filters.app && filters.app !== 'all' && !isAmbiguousAppValue(filters.app));
  const ambigEpPred = wantExcludedAmbiguousApp
    ? buildEpisodePredicate(filters, { alias: 'e', forceAmbiguousApp: true })
    : null;

  const [devRowsRes, rollupRows] = await Promise.all([
    options.deviceRows
      ? Promise.resolve({ results: options.deviceRows })
      : db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all(),
    queryRollupRows(db, filters, rollupSql, options.cacheRollups === true),
  ]);
  const [sessionsRes, noDevRes, noBuildRes, ambigEpRes] = await Promise.all([
    includeSessions
      ? db.prepare(sessionsSql).bind(...whereParams).all()
      : db.prepare(sessionsSql).bind(...whereParams).first(),
    includeDevices && filters.device
      ? db.prepare(noDeviceSql).bind(...(filters.noDeviceWhereParams || [])).all()
      : Promise.resolve({ results: [] }),
    includeAvailableBuilds && filters.buildId
      ? db.prepare(noBuildSql).bind(...(filters.noBuildWhereParams || [])).all()
      : Promise.resolve({ results: [] }),
    ambigEpPred
      ? db.prepare(`SELECT COUNT(*) AS cnt FROM episodes e ${ambigEpPred.whereSql}`).bind(...ambigEpPred.whereParams).first()
      : Promise.resolve(null),
  ]);
  const excludedAmbiguousApp = Number(ambigEpRes?.cnt || 0);

  const deviceRows = devRowsRes?.results || [];
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  const makeSlotAcc = () => ({
    episodes: 0, skippedEpisodes: 0, smoothEpisodes: 0, poppedEpisodes: 0,
    tierChangedEpisodes: 0, softEpisodes: 0, blurryEpisodes: 0, ghostedEpisodes: 0,
    severeGhostEpisodes: 0, anomalyEpisodes: 0, slowEpisodes: 0, longDrawGapEpisodes: 0, webkitBegunLate: null,
    skips: 0, pops: 0, popRule: null, tierChanges: 0, popReadbacks: 0,
    totalAnomalies: 0, totalBlankFrames: 0, frames: 0,
    fpsSum: 0, fpsCount: 0,
    hzSum: 0, hzCount: 0, drawHzSum: 0, drawHzCount: 0, maxPacerDiv: 0,
    maxHandoverMs: 0, maxWorkMs: 0, maxIntervalMs: 0, maxShownLateMs: 0, maxDelayMs: 0,
    maxPopScore: 0, maxGhostScore: 0, maxGhostStepPx: 0,
    worstPpt: null, worstCenterBlurRatio: null, lastTs: 0,
    sp: '', fk: '',
  });

  const mergeSlot = (dst, r) => {
    const eps = Number(r.episodes || 0);
    const skEp = Number(r.skipped_ep || 0);
    dst.episodes += eps;
    dst.skippedEpisodes += skEp;
    dst.smoothEpisodes += (eps - skEp);
    dst.poppedEpisodes += Number(r.popped_ep || 0);
    dst.tierChangedEpisodes += Number(r.tier_ep || 0);
    dst.softEpisodes += Number(r.soft_ep || 0);
    dst.blurryEpisodes += Number(r.blurry_ep || 0);
    dst.ghostedEpisodes += Number(r.ghost_ep || 0);
    dst.severeGhostEpisodes += Number(r.sev_ghost_ep || 0);
    dst.anomalyEpisodes += Number(r.anom_ep || 0);
    dst.slowEpisodes += Number(r.slow_ep || 0);
    dst.longDrawGapEpisodes += Number(r.gap_ep || 0);
    if (r.webkit_late != null) dst.webkitBegunLate = (dst.webkitBegunLate ?? 0) + Number(r.webkit_late);
    dst.skips += Number(r.skips || 0);
    dst.pops += Number(r.pops || 0);
    dst.popRule = joinPopRules(dst.popRule, r.pop_rule);
    dst.tierChanges += Number(r.tier_changes || 0);
    dst.popReadbacks += Number(r.pop_readbacks || 0);
    dst.totalAnomalies += Number(r.total_anomalies || 0);
    dst.totalBlankFrames += Number(r.total_blank_frames || 0);
    dst.frames += Number(r.frames || 0);
    dst.fpsSum += Number(r.fps_sum || 0);
    dst.fpsCount += Number(r.fps_cnt || 0);
    dst.hzSum += Number(r.hz_sum || 0);
    dst.hzCount += Number(r.hz_cnt || 0);
    dst.drawHzSum += Number(r.draw_hz_sum || 0);
    dst.drawHzCount += Number(r.draw_hz_cnt || 0);
    const mdv = Math.round(Number(r.max_div || 0)); if (mdv > dst.maxPacerDiv) dst.maxPacerDiv = mdv;
    const ho = Number(r.max_ho || 0); if (ho > dst.maxHandoverMs) dst.maxHandoverMs = ho;
    const wk = Number(r.max_wk || 0); if (wk > dst.maxWorkMs) dst.maxWorkMs = wk;
    const iv = Number(r.max_iv || 0); if (iv > dst.maxIntervalMs) dst.maxIntervalMs = iv;
    const sl = Number(r.max_sl || 0); if (sl > dst.maxShownLateMs) dst.maxShownLateMs = sl;
    const md = Number(r.max_delay || 0); if (md > dst.maxDelayMs) dst.maxDelayMs = md;
    const mp = Number(r.max_pop || 0); if (mp > dst.maxPopScore) dst.maxPopScore = mp;
    const mg = Number(r.max_ghost || 0); if (mg > dst.maxGhostScore) dst.maxGhostScore = mg;
    const gs = Number(r.max_gstep || 0); if (gs > dst.maxGhostStepPx) dst.maxGhostStepPx = gs;
    if (r.worst_ppt !== null && r.worst_ppt !== undefined) {
      const wp = Number(r.worst_ppt);
      if (wp > 0 && (dst.worstPpt === null || wp > dst.worstPpt)) dst.worstPpt = wp;
    }
    if (r.worst_cbr !== null && r.worst_cbr !== undefined) {
      const cbr = Number(r.worst_cbr);
      if (cbr > 0 && (dst.worstCenterBlurRatio === null || cbr < dst.worstCenterBlurRatio)) dst.worstCenterBlurRatio = cbr;
    }
    const lt = Number(r.max_ts || 0); if (lt > dst.lastTs) dst.lastTs = lt;
    if (r.sp && (!dst.sp || r.sp > dst.sp)) dst.sp = r.sp;
    if (r.fk && (!dst.fk || r.fk < dst.fk)) dst.fk = r.fk;
  };

  const compareSlotAcc = (a, b) =>
    (b.skips - a.skips) ||
    (b.pops - a.pops) ||
    (b.totalAnomalies - a.totalAnomalies) ||
    (b.severeGhostEpisodes - a.severeGhostEpisodes) ||
    (b.tierChanges - a.tierChanges) ||
    (b.maxGhostScore - a.maxGhostScore) ||
    (b.slowEpisodes - a.slowEpisodes) ||
    (b.maxDelayMs - a.maxDelayMs) ||
    (b.episodes - a.episodes) ||
    (b.lastTs - a.lastTs);

  const kpiAcc = makeSlotAcc();
  const kpiSb = emptySkipBreakdown();
  let directAnomalyEpisodes = 0;
  let ambiguousBlankAnomalyEpisodes = 0;
  let legacyBlankFrameRows = 0;
  let legacyBlankFramesRawSum = 0;
  let legacyBlankFramesMax = 0;
  let ambiguousAppEpisodes = 0;
  const metricVersionMap = new Map();
  const popRules = {};
  let hz60Episodes = 0;
  let hz120Episodes = 0;
  let hzOtherEpisodes = 0;
  let fluidEpisodes = 0;
  let fluidWithReadbacks = 0;
  let minTs = null;
  let maxTs = null;
  const activeDeviceSet = new Set();

  const printMap = new Map();
  const orbMap = new Map();
  const hzMap = new Map();
  const buildMap = new Map();
  const availBuildMap = new Map();
  const devWindowMap = new Map();
  const comboMap = new Map();
  const actionMap = new Map();
  const gpuMap = new Map();
  const actionParseCache = new Map();

  const parseActionsKey = (key, fallbackAct) => {
    const cached = actionParseCache.get(key);
    if (cached) return cached;
    let list = null;
    if (typeof key === 'string' && key.length > 2 && key.charCodeAt(0) === 91) {
      const arr = safeJsonParse(key, null);
      if (Array.isArray(arr)) {
        const seen = new Set();
        const out = [];
        for (let i = 0; i < arr.length; i++) {
          const s = arr[i] !== null && arr[i] !== undefined ? String(arr[i]) : '';
          if (s && !seen.has(s)) { seen.add(s); out.push(s); }
        }
        if (out.length > 0) list = out;
      }
    }
    if (!list) {
      const s = String(key || fallbackAct || 'idle');
      list = [s];
    }
    actionParseCache.set(key, list);
    return list;
  };

  for (const r of rollupRows) {
    const eps = Number(r.episodes || 0);
    if (!eps) continue;
    const sig = r.sig || '?';
    const print = r.print || '?';
    const chart = r.chart || '?';
    const mode = r.mode || '';
    const primaryAction = r.primary_action || '';
    const deviceId = r.device_id || '';
    const rawBuildId = r.build_id || '';
    const buildId = rawBuildId || 'untagged';
    const rMinTs = Number(r.min_ts || 0);
    const rMaxTs = Number(r.max_ts || 0);

    // KPIs
    mergeSlot(kpiAcc, r);
    directAnomalyEpisodes += Number(r.direct_anom_ep || 0);
    ambiguousBlankAnomalyEpisodes += Number(r.ambig_blank_ep || 0);
    legacyBlankFrameRows += Number(r.legacy_blank_rows || 0);
    legacyBlankFramesRawSum += Number(r.legacy_blank_raw_sum || 0);
    const lbm = Number(r.legacy_blank_max || 0);
    if (lbm > legacyBlankFramesMax) legacyBlankFramesMax = lbm;
    ambiguousAppEpisodes += Number(r.ambig_app_ep || 0);
    const mvKey = String(Number(r.metric_version || 1));
    metricVersionMap.set(mvKey, (metricVersionMap.get(mvKey) || 0) + eps);
    addPopRule(popRules, r.pop_rule, { episodes: eps, frames: Number(r.frames || 0), pops: Number(r.pops || 0), firstTs: rMinTs, lastTs: rMaxTs });
    hz60Episodes += Number(r.hz_60_ep || 0);
    hz120Episodes += Number(r.hz_120_ep || 0);
    hzOtherEpisodes += Number(r.hz_other_ep || 0);
    if (print === 'fluid' || print === 'jets') {
      fluidEpisodes += eps;
      fluidWithReadbacks += Number(r.fluid_rb || 0);
    }
    if (rMinTs > 0 && (minTs === null || rMinTs < minTs)) minTs = rMinTs;
    if (rMaxTs > 0 && (maxTs === null || rMaxTs > maxTs)) maxTs = rMaxTs;
    if (deviceId) activeDeviceSet.add(deviceId);
    const sbCpu = Number(r.sb_cpuJs || 0);
    const sbShader = Number(r.sb_shaderCompile || 0);
    const sbFbo = Number(r.sb_fboAlloc || 0);
    const sbGpu = Number(r.sb_gpuBackpressure || 0);
    const sbCad = Number(r.sb_inputCadence || 0);
    const sbDisp = Number(r.sb_displayExternal || 0);
    const sbUnk = Number(r.skips || 0) - sbCpu - sbShader - sbFbo - sbGpu - sbCad - sbDisp;
    kpiSb.cpuJs += sbCpu;
    kpiSb.shaderCompile += sbShader;
    kpiSb.fboAlloc += sbFbo;
    kpiSb.gpuBackpressure += sbGpu;
    kpiSb.inputCadence += sbCad;
    kpiSb.displayExternal += sbDisp;
    kpiSb.unknown += sbUnk;

    // byHz
    const hzBucket = r.hz_bucket || 'Other Hz';
    let hzSlot = hzMap.get(hzBucket);
    if (!hzSlot) { hzSlot = { hzBucket, ...makeSlotAcc() }; hzMap.set(hzBucket, hzSlot); }
    mergeSlot(hzSlot, r);

    // byPrint
    let pr = printMap.get(print);
    if (!pr) { pr = { print, ...makeSlotAcc() }; printMap.set(print, pr); }
    mergeSlot(pr, r);

    // byOrbifold
    let orb = orbMap.get(sig);
    if (!orb) { orb = { sig, ...makeSlotAcc() }; orbMap.set(sig, orb); }
    mergeSlot(orb, r);

    // byBuildId
    let bld = buildMap.get(buildId);
    if (!bld) {
      bld = {
        buildId, episodes: 0, skippedEpisodes: 0, smoothEpisodes: 0, poppedEpisodes: 0,
        anomalyEpisodes: 0, skips: 0, pops: 0, popRule: null, frames: 0, totalAnomalies: 0,
        maxDelayMs: 0, maxHandoverMs: 0, maxWorkMs: 0, gpuMsP95Max: null, fboPassesMax: 0,
        devSet: new Set(), skipBreakdown: emptySkipBreakdown(), firstTs: Infinity, lastTs: 0,
      };
      buildMap.set(buildId, bld);
    }
    const skEp = Number(r.skipped_ep || 0);
    bld.episodes += eps;
    bld.skippedEpisodes += skEp;
    bld.smoothEpisodes += (eps - skEp);
    bld.poppedEpisodes += Number(r.popped_ep || 0);
    bld.anomalyEpisodes += Number(r.anom_ep || 0);
    bld.skips += Number(r.skips || 0);
    bld.pops += Number(r.pops || 0);
    bld.popRule = joinPopRules(bld.popRule, r.pop_rule);
    bld.frames += Number(r.frames || 0);
    bld.totalAnomalies += Number(r.total_anomalies || 0);
    if (Number(r.max_delay || 0) > bld.maxDelayMs) bld.maxDelayMs = Number(r.max_delay || 0);
    if (Number(r.max_ho || 0) > bld.maxHandoverMs) bld.maxHandoverMs = Number(r.max_ho || 0);
    if (Number(r.max_wk || 0) > bld.maxWorkMs) bld.maxWorkMs = Number(r.max_wk || 0);
    if (r.gm_p95 != null) bld.gpuMsP95Max = Math.max(bld.gpuMsP95Max ?? 0, r.gm_p95);
    if (Number(r.gm_fbo || 0) > bld.fboPassesMax) bld.fboPassesMax = Number(r.gm_fbo || 0);
    if (deviceId) bld.devSet.add(deviceId);
    bld.skipBreakdown.cpuJs += sbCpu;
    bld.skipBreakdown.shaderCompile += sbShader;
    bld.skipBreakdown.fboAlloc += sbFbo;
    bld.skipBreakdown.gpuBackpressure += sbGpu;
    bld.skipBreakdown.inputCadence += sbCad;
    bld.skipBreakdown.displayExternal += sbDisp;
    bld.skipBreakdown.unknown += sbUnk;
    if (rMinTs > 0 && rMinTs < bld.firstTs) bld.firstTs = rMinTs;
    if (rMaxTs > bld.lastTs) bld.lastTs = rMaxTs;

    // availableBuilds (when !filters.buildId)
    if (includeAvailableBuilds && !filters.buildId && rawBuildId) {
      let ab = availBuildMap.get(rawBuildId);
      if (!ab) { ab = { buildId: rawBuildId, episodes: 0, skips: 0, pops: 0, lastTs: 0 }; availBuildMap.set(rawBuildId, ab); }
      ab.episodes += eps;
      ab.skips += Number(r.skips || 0);
      ab.pops += Number(r.pops || 0);
      if (rMaxTs > ab.lastTs) ab.lastTs = rMaxTs;
    }

    // devices window stats (when !filters.device)
    if (includeDevices && !filters.device && deviceId) {
      let dw = devWindowMap.get(deviceId);
      if (!dw) { dw = makeSlotAcc(); devWindowMap.set(deviceId, dw); }
      mergeSlot(dw, r);
    }

    // byCombo
    const ckey = `${sig}|${print}|${chart}|${mode}|${primaryAction}|${deviceId}`;
    let cb = comboMap.get(ckey);
    if (!cb) {
      cb = {
        key: ckey, sig, print, chart, mode,
        primaryAction: primaryAction || '-', deviceId,
        ...makeSlotAcc(),
        skipBreakdown: emptySkipBreakdown(),
        gpuMsP95: null, gpuMsMax: null, gpuQueueMsMax: 0, gpuInFlightMax: 0, fboPassesMax: 0, drawCallsMax: 0,
      };
      comboMap.set(ckey, cb);
    }
    mergeSlot(cb, r);
    cb.skipBreakdown.cpuJs += sbCpu;
    cb.skipBreakdown.shaderCompile += sbShader;
    cb.skipBreakdown.fboAlloc += sbFbo;
    cb.skipBreakdown.gpuBackpressure += sbGpu;
    cb.skipBreakdown.inputCadence += sbCad;
    cb.skipBreakdown.displayExternal += sbDisp;
    cb.skipBreakdown.unknown += sbUnk;
    if (r.gm_p95 != null) cb.gpuMsP95 = Math.max(cb.gpuMsP95 ?? 0, r.gm_p95);
    if (r.gm_max != null) cb.gpuMsMax = Math.max(cb.gpuMsMax ?? 0, r.gm_max);
    if (Number(r.gm_q_max || 0) > cb.gpuQueueMsMax) cb.gpuQueueMsMax = Number(r.gm_q_max || 0);
    if (Number(r.gm_inflight_max || 0) > cb.gpuInFlightMax) cb.gpuInFlightMax = Number(r.gm_inflight_max || 0);
    if (Number(r.gm_fbo || 0) > cb.fboPassesMax) cb.fboPassesMax = Number(r.gm_fbo || 0);
    if (Number(r.gm_draws || 0) > cb.drawCallsMax) cb.drawCallsMax = Number(r.gm_draws || 0);

    // byAction
    const acts = parseActionsKey(r.actions_key, primaryAction || 'idle');
    for (let i = 0; i < acts.length; i++) {
      const act = acts[i];
      let ac = actionMap.get(act);
      if (!ac) { ac = { action: act, ...makeSlotAcc() }; actionMap.set(act, ac); }
      mergeSlot(ac, r);
    }

    // gpuHotspots
    const gmEp = Number(r.gm_ep || 0);
    if (gmEp > 0) {
      const gkey = `${deviceId}|${sig}|${print}|${chart}`;
      let g = gpuMap.get(gkey);
      if (!g) {
        g = {
          deviceId, sig, print, chart,
          episodes: 0, skips: 0, frames: 0,
          gpuMsP50Sum: 0, gpuMsP50Cnt: 0, gpuMsP95: null, gpuMsMax: null,
          gpuQueueMsMax: 0, gpuInFlightMax: 0,
          fboPassesMax: 0, drawCallsMax: 0, compiles: 0, fboAllocs: 0,
          simResMax: 0, dyeResMax: 0, childActive: 0, childResMax: 0,
          cuspCount: 0, bloomLevels: 0, shutTaps: 0, renderWMax: 0, renderHMax: 0,
          gp: '', gl: '',
        };
        gpuMap.set(gkey, g);
      }
      g.episodes += gmEp;
      g.skips += Number(r.gm_skips || 0);
      g.frames += Number(r.gm_frames || 0);
      g.gpuMsP50Sum += Number(r.gm_p50_sum || 0);
      g.gpuMsP50Cnt += Number(r.gm_p50_cnt || 0);
      if (r.gm_p95 != null) g.gpuMsP95 = Math.max(g.gpuMsP95 ?? 0, r.gm_p95);
      if (r.gm_max != null) g.gpuMsMax = Math.max(g.gpuMsMax ?? 0, r.gm_max);
      if (Number(r.gm_q_max || 0) > g.gpuQueueMsMax) g.gpuQueueMsMax = Number(r.gm_q_max || 0);
      if (Number(r.gm_inflight_max || 0) > g.gpuInFlightMax) g.gpuInFlightMax = Number(r.gm_inflight_max || 0);
      if (Number(r.gm_fbo || 0) > g.fboPassesMax) g.fboPassesMax = Number(r.gm_fbo || 0);
      if (Number(r.gm_draws || 0) > g.drawCallsMax) g.drawCallsMax = Number(r.gm_draws || 0);
      g.compiles += Number(r.gm_comp || 0);
      g.fboAllocs += Number(r.gm_alloc || 0);
      if (Number(r.gm_sim_max || 0) > g.simResMax) g.simResMax = Number(r.gm_sim_max || 0);
      if (Number(r.gm_dye_max || 0) > g.dyeResMax) g.dyeResMax = Number(r.gm_dye_max || 0);
      if (Number(r.gm_child_active || 0) > g.childActive) g.childActive = Number(r.gm_child_active || 0);
      if (Number(r.gm_child_res_max || 0) > g.childResMax) g.childResMax = Number(r.gm_child_res_max || 0);
      if (Number(r.gm_cusps || 0) > g.cuspCount) g.cuspCount = Number(r.gm_cusps || 0);
      if (Number(r.gm_bloom || 0) > g.bloomLevels) g.bloomLevels = Number(r.gm_bloom || 0);
      if (Number(r.gm_shut || 0) > g.shutTaps) g.shutTaps = Number(r.gm_shut || 0);
      if (Number(r.gm_rw_max || 0) > g.renderWMax) g.renderWMax = Number(r.gm_rw_max || 0);
      if (Number(r.gm_rh_max || 0) > g.renderHMax) g.renderHMax = Number(r.gm_rh_max || 0);
      if (r.gp && (!g.gp || r.gp > g.gp)) g.gp = r.gp;
      if (r.gl && (!g.gl || r.gl > g.gl)) g.gl = r.gl;
    }
  }

  const allSortedCombos = [...comboMap.values()].sort(compareSlotAcc);
  const totalCombos = allSortedCombos.length;
  const topComboAccs = allSortedCombos.slice(0, comboLimit);

  // Extract sessions & activeSessions count
  let activeSessions = 0;
  const rawSessions = [];
  if (includeSessions) {
    const sesRows = sessionsRes?.results || [];
    for (let i = 0; i < sesRows.length; i++) {
      const sr = sesRows[i];
      if (Number(sr.has_real_ses || 0) > 0) activeSessions++;
      if (rawSessions.length < sessionLimit) {
        const stTs = Number(sr.start_ts || 0);
        const enTs = Number(sr.end_ts || 0);
        rawSessions.push({
          obj: {
            sessionId: sr.ses_key,
            startTs: stTs,
            endTs: enTs,
            durationMs: Math.max(0, enTs - stTs),
            episodes: Number(sr.episodes || 0),
            skippedEpisodes: Number(sr.skipped_ep || 0),
            skips: Number(sr.skips || 0),
            frames: Number(sr.frames || 0),
            maxDelayMs: Number(sr.max_delay || 0),
            fs: sr.fs || '',
          },
        });
      }
    }
  } else {
    activeSessions = Number(sessionsRes?.active_sessions || 0);
  }

  // Targeted comboDetails query: filters DIRECTLY to the top comboLimit keys computed above
  // (eliminating base AS MATERIALIZED, duplicate top_combos GROUP BY, and JOIN).
  const fetchComboDetails = async () => {
    if (topComboAccs.length === 0) return [];
    const topKeys = topComboAccs.map((c) => c.key);
    const hasAnyPops = topComboAccs.some((c) => c.pops > 0);
    const hasAnyAnoms = topComboAccs.some((c) => c.totalAnomalies > 0 || c.anomalyEpisodes > 0);
    const ckeyExpr = "COALESCE(NULLIF(e.sig, ''), '?') || '|' || COALESCE(NULLIF(e.print, ''), '?') || '|' || COALESCE(NULLIF(e.chart, ''), '?') || '|' || COALESCE(e.mode, '') || '|' || COALESCE(e.primary_action, '') || '|' || COALESCE(e.device_id, '')";
    const maxKeysPerBatch = Math.max(1, Math.min(D1_IN_CHUNK_SIZE, 90 - whereParams.length));
    const batches = chunkValues(topKeys, maxKeysPerBatch);
    const parts = await Promise.all(batches.map(async (batch) => {
      const ph = batch.map(() => '?').join(', ');
      const detWhere = andWhere(whereSql, `(${ckeyExpr}) IN (${ph})`);
      const branches = [
        `SELECT 'stage' AS kind, m.ckey, json_extract(j.value, '$.name') AS k,
          MAX(COALESCE(CAST(json_extract(j.value, '$.ms') AS REAL), 0)) AS v1,
          AVG(COALESCE(CAST(json_extract(j.value, '$.ms') AS REAL), 0)) AS v2,
          COUNT(*) AS cnt
          FROM matched m, json_each(m.top_stages_json) j
          WHERE LENGTH(COALESCE(m.top_stages_json, '')) > 2 AND json_valid(m.top_stages_json)
            AND json_extract(j.value, '$.name') IS NOT NULL
          GROUP BY m.ckey, k`,
        `SELECT 'cause' AS kind, m.ckey, j.key AS k, SUM(j.value) AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(m.causes_json) j
          WHERE ${validCharge}
          GROUP BY m.ckey, j.key`,
        `SELECT DISTINCT 'note' AS kind, m.ckey, CAST(j.value AS TEXT) AS k, 0 AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(m.slow_notes_json) j
          WHERE LENGTH(COALESCE(m.slow_notes_json, '')) > 2 AND json_valid(m.slow_notes_json)
            AND j.value IS NOT NULL AND CAST(j.value AS TEXT) != ''`,
      ];
      if (hasAnyPops) {
        branches.push(`SELECT 'pop' AS kind, m.ckey, json_extract(j.value, '$.kind') AS k, COUNT(*) AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(CASE WHEN json_valid(m.pop_events_json) THEN m.pop_events_json END) j
          WHERE j.type = 'object'
            AND json_extract(j.value, '$.kind') IS NOT NULL
          GROUP BY m.ckey, k`);
      }
      if (hasAnyAnoms) {
        branches.push(`SELECT 'anom' AS kind, m.ckey, json_extract(j.value, '$.kind') AS k, COUNT(*) AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(CASE WHEN json_valid(m.anomalies_json) THEN m.anomalies_json END) j
          WHERE j.type = 'object'
            AND json_extract(j.value, '$.kind') IS NOT NULL
          GROUP BY m.ckey, k`);
      }
      const sql = `
        WITH matched AS MATERIALIZED (
          SELECT
            ${ckeyExpr} AS ckey,
            ${validCausesSql('e.')} AS causes_json,
            e.top_stages_json, e.pop_events_json, e.anomalies_json, e.slow_notes_json
          FROM episodes e
          ${detWhere}
        )
        ${branches.join('\nUNION ALL\n')}
      `;
      const res = await db.prepare(sql).bind(...whereParams, ...batch).all();
      return res?.results || [];
    }));
    const out = [];
    for (const p of parts) out.push(...p);
    return out;
  };

  // Sampled pop events and anomaly records overlap, but neither set
  // contains the other. Count both in one pass through the selected window.
  // Keep the Markdown IDs separate so ten skipped or stalled episodes
  // cannot crowd out the only colour jump. Limit before expanding events.
  const fetchDetectorCounts = async () => {
    const out = { anomalyKinds: {}, popCauses: {} };
    const wantVisual = Array.isArray(options.recentVisualIds);
    if (!wantVisual && !kpiAcc.poppedEpisodes && !kpiAcc.totalAnomalies && !kpiAcc.anomalyEpisodes) return out;
    const recent = (type, flag, ids, order = '') => Array.isArray(ids) ? `
      UNION ALL
      SELECT '${type}', NULL, NULL, id FROM (
        SELECT id FROM measured WHERE ${flag} ORDER BY ${order}ts DESC, id DESC LIMIT 10
      )` : '';
    const counts = (type, field) => `
      SELECT '${type}' AS category, json_extract(j.value, '$.kind') AS kind, COUNT(*) AS cnt, NULL AS id
      FROM measured m, json_each(CASE WHEN json_valid(m.${field}) THEN m.${field} ELSE '[]' END) j
      WHERE length(m.${field}) > 2 AND j.type = 'object' AND json_extract(j.value, '$.kind') IS NOT NULL
      GROUP BY 2`;
    // Use a CASE guard for malformed historical diagnostics. Boolean
    // expressions in a SELECT projection need not short-circuit in SQLite.
    const flagged = wantVisual || Array.isArray(options.recentAnomalyIds) ? `CASE
      WHEN e.anomaly_count > 0 THEN 1
      WHEN e.blank_frames > 0 AND ${E_IS_DELTA_BLANK} THEN 1 ELSE 0 END` : '0';
    // The fifth branch is for zero-skip measurements with no pop or
    // alert. Reuse this scan and only look up the ten selected IDs.
    // Filter before materializing so clean episodes never join json_each.
    const quiet = `CASE WHEN ${E_QUIET} THEN ${E_VISUAL} ELSE 0 END`;
    const candidates = 'e.pops > 0 OR LENGTH(e.anomalies_json) > 2 OR e.anomaly_count > 0 OR e.blank_frames > 0';
    const sql = `
      WITH measured AS MATERIALIZED (
        SELECT * FROM (
          SELECT e.id, e.ts, e.anomalies_json, e.pop_events_json, e.pops, ${flagged} AS flagged
            ${wantVisual ? `, ${quiet} AS visual` : ''}, (${candidates}) AS has_events
          FROM episodes e ${whereSql}
        ) WHERE has_events ${wantVisual ? 'OR visual > 0' : ''}
      )
      ${counts('anomalyKinds', 'anomalies_json')}
      UNION ALL
      ${counts('popCauses', 'pop_events_json')}
      ${recent('anomalyKinds', 'flagged', options.recentAnomalyIds)}
      ${recent('popCauses', 'pops > 0', options.recentPopIds)}
      ${recent('visual', 'visual > 0 AND NOT flagged', options.recentVisualIds, 'visual DESC, ')}
    `;
    const res = await db.prepare(sql).bind(...whereParams).all();
    for (const r of res?.results || []) {
      if (r.kind) out[r.category][r.kind] = Number(r.cnt || 0);
      else if (r.id != null) {
        const ids = r.category === 'popCauses' ? options.recentPopIds
          : r.category === 'visual' ? options.recentVisualIds : options.recentAnomalyIds;
        ids.push(Number(r.id));
      }
    }
    return out;
  };

  const totalEpisodes = kpiAcc.episodes;
  const activityRows = includeSessions ? sessionsRes?.results || [] : [sessionsRes];
  const cpuPressure = { observedEpisodes: 0, unknownEpisodes: 0, confoundedEpisodes: 0, confoundedSkips: 0 };
  for (const row of activityRows) {
    cpuPressure.observedEpisodes += Number(row?.observed_cpu || 0);
    cpuPressure.confoundedEpisodes += Number(row?.high_cpu || 0);
    cpuPressure.confoundedSkips += Number(row?.high_cpu_skips || 0);
  }
  cpuPressure.unknownEpisodes = totalEpisodes - cpuPressure.observedEpisodes;
  const macOf = column => activityRows.reduce((sum, row) => sum + Number(row?.[column] || 0), 0);
  const macCompositor = { toldEpisodes: macOf('told_mac'), busyEpisodes: macOf('busy_mac'),
    busySkips: macOf('busy_mac_skips'), busyScreenSkips: macOf('busy_mac_screen_skips') };

  const fetchSessionSteps = async () => {
    if (!includeSessions || rawSessions.length === 0) return [];
    const realIds = [];
    let hasAnon = false;
    let anonMinTs = Infinity;
    let anonMaxTs = -Infinity;
    for (const { obj } of rawSessions) {
      if (obj.sessionId && !obj.sessionId.startsWith('anon_')) {
        realIds.push(obj.sessionId);
      } else {
        hasAnon = true;
        if (Number(obj.startTs) < anonMinTs) anonMinTs = Number(obj.startTs);
        if (Number(obj.endTs) > anonMaxTs) anonMaxTs = Number(obj.endTs);
      }
    }
    const hasAnonWindow = hasAnon && Number.isFinite(anonMinTs);
    if (realIds.length === 0 && !hasAnonWindow) return [];

    const runStepQuery = async (clause, params) => {
      const stepWhere = andWhere(whereSql, clause);
      const sql = `
        WITH ranked AS (
          SELECT
            ${E_SES_KEY} AS ses_key,
            e.id, e.ts,
            COALESCE(e.sig, '') AS sig,
            COALESCE(e.print, '') AS print,
            COALESCE(e.chart, '') AS chart,
            COALESCE(e.primary_action, '') AS primary_action,
            COALESCE(e.skips, 0) AS skips,
            COALESCE(e.pops, 0) AS pops,
            COALESCE(e.tier_changes, 0) AS tier_changes,
            ${E_WORST_GRADE} AS fid_worst_grade,
            COALESCE(e.frames, 0) AS frames,
            ${E_MAX_DELAY} AS max_delay_ms,
            COALESCE(e.reason, '') AS reason,
            ROW_NUMBER() OVER (PARTITION BY ${E_SES_KEY} ORDER BY e.ts DESC, e.id DESC) AS rn
          FROM episodes e
          ${stepWhere}
        )
        SELECT ses_key, id, ts, sig, print, chart, primary_action, skips, pops, tier_changes,
               fid_worst_grade, frames, max_delay_ms, reason
        FROM ranked
        WHERE rn <= ?
        ORDER BY ses_key ASC, ts ASC, id ASC
      `;
      const res = await db.prepare(sql).bind(...whereParams, ...params, sessionStepsLimit).all();
      return res?.results || [];
    };

    const maxIdsPerBatch = Math.max(1, Math.min(D1_IN_CHUNK_SIZE, 90 - whereParams.length - 1));
    const uniqueRealIds = realIds.length > 1 ? [...new Set(realIds)] : realIds;
    const tasks = [];

    if (uniqueRealIds.length > 0 && hasAnonWindow && uniqueRealIds.length <= maxIdsPerBatch - 2) {
      tasks.push(runStepQuery(
        `session_id IN (${uniqueRealIds.map(() => '?').join(', ')}) OR (COALESCE(session_id, '') = '' AND ts >= ? AND ts <= ?)`,
        [...uniqueRealIds, anonMinTs, anonMaxTs]
      ));
    } else {
      for (const batch of chunkValues(uniqueRealIds, maxIdsPerBatch)) {
        tasks.push(runStepQuery(`session_id IN (${batch.map(() => '?').join(', ')})`, batch));
      }
      if (hasAnonWindow) {
        tasks.push(runStepQuery(`(COALESCE(session_id, '') = '' AND ts >= ? AND ts <= ?)`, [anonMinTs, anonMaxTs]));
      }
    }

    const parts = await Promise.all(tasks);
    if (parts.length <= 1) return parts[0] || [];
    const merged = [];
    for (const part of parts) merged.push(...part);
    merged.sort((a, b) => {
      const ka = String(a.ses_key || '');
      const kb = String(b.ses_key || '');
      if (ka !== kb) return ka < kb ? -1 : 1;
      return (Number(a.ts) - Number(b.ts)) || (Number(a.id) - Number(b.id));
    });
    return merged;
  };

  const [comboDetRows, { anomalyKinds, popCauses }, sessionStepRows, timelineRows] = await Promise.all([
    fetchComboDetails(),
    fetchDetectorCounts(),
    fetchSessionSteps(),
    includeTimeline
      ? (() => {
          const tlParams = computeTimelineParams({
            window: filters.window,
            windowStartTs: filters.windowStartTs,
            windowEndTs: filters.windowEndTs,
            bucketFrom: filters.bucketFrom,
            bucketTo: filters.bucketTo,
            minTs,
            maxTs,
            totalEpisodes,
          });
          return tlParams ? runTimelineSql(db, whereSql, whereParams, tlParams) : Promise.resolve([]);
        })()
      : Promise.resolve([]),
  ]);

  if (includeDevices && filters.device) {
    for (const r of noDevRes?.results || []) {
      if (r && r.deviceId) devWindowMap.set(r.deviceId, r);
    }
  }

  const availableBuilds = includeAvailableBuilds
    ? (filters.buildId
        ? (noBuildRes?.results || []).map((r) => ({
            buildId: String(r.buildId || ''),
            episodes: Number(r.episodes || 0),
            skips: Number(r.skips || 0),
            pops: Number(r.pops || 0),
            lastTs: Number(r.lastTs || 0),
          }))
        : [...availBuildMap.values()].sort((a, b) => (b.lastTs - a.lastTs) || (b.episodes - a.episodes)))
    : [];

  const comboDetailsMap = new Map();
  const ensureComboDet = (ckey) => {
    let d = comboDetailsMap.get(ckey);
    if (!d) {
      d = { topStages: [], causes: {}, popCauses: {}, anomalyKinds: {}, slowNotes: [] };
      comboDetailsMap.set(ckey, d);
    }
    return d;
  };
  for (const r of comboDetRows) {
    if (!r.ckey || !r.k) continue;
    const d = ensureComboDet(r.ckey);
    if (r.kind === 'stage') {
      d.topStages.push({
        name: String(r.k),
        maxMs: round2(r.v1 || 0),
        avgMs: round2(r.v2 || 0),
        count: Number(r.cnt || 0),
      });
    } else if (r.kind === 'cause') {
      const v = Number(r.v1 || 0);
      if (v > 0) d.causes[r.k] = v;
    } else if (r.kind === 'pop') {
      d.popCauses[r.k] = Number(r.v1 || 0);
    } else if (r.kind === 'anom') {
      d.anomalyKinds[r.k] = Number(r.v1 || 0);
    } else if (r.kind === 'note') {
      d.slowNotes.push(String(r.k));
    }
  }
  for (const d of comboDetailsMap.values()) {
    d.topStages.sort((a, b) => b.maxMs - a.maxMs);
    if (d.topStages.length > 5) d.topStages.length = 5;
    if (d.slowNotes.length > 1) d.slowNotes.sort();
    if (d.slowNotes.length > 6) d.slowNotes.length = 6;
  }

  const skippedEpisodes = kpiAcc.skippedEpisodes;
  const totalSkips = kpiAcc.skips;
  const totalPops = kpiAcc.pops;
  const totalFrames = kpiAcc.frames;
  const worstHandoverMs = round2(kpiAcc.maxHandoverMs);
  const worstFrameWorkMs = round2(kpiAcc.maxWorkMs);
  const worstIntervalMs = round2(kpiAcc.maxIntervalMs);
  const worstShownLateMs = round2(kpiAcc.maxShownLateMs);
  const worstDelayMs = round2(Math.max(worstHandoverMs, worstFrameWorkMs, worstIntervalMs, worstShownLateMs));
  const skipBreakdown = finalizeSkipBreakdown(kpiSb);

  const timeline = includeTimeline ? (timelineRows || []) : [];

  const byCombo = topComboAccs.map((obj) => {
    const det = comboDetailsMap.get(obj.key) || {
      topStages: [], causes: {}, popCauses: {}, anomalyKinds: {}, slowNotes: [],
    };
    const { kind, deviceName } = unpackFirstKind(obj.fk);
    const { sampleEpisodeId, sampleHost, sampleApp, sampleStartHash } = unpackSample(obj.sp);
    const { deviceLabel, deviceClass } = resolveDeviceInfo(obj.deviceId, deviceName, deviceMap);
    return {
      key: obj.key,
      sig: obj.sig,
      kind,
      print: obj.print,
      chart: obj.chart,
      mode: obj.mode || '',
      primaryAction: obj.primaryAction || '-',
      deviceId: obj.deviceId || '',
      deviceLabel,
      deviceClass,
      ...formatSlotBase(obj),
      topStages: det.topStages,
      causes: episodeCauses(det.causes, obj.skips),
      skipBreakdown: finalizeSkipBreakdown(obj.skipBreakdown),
      gpuMsP95: obj.gpuMsP95 == null ? null : round2(obj.gpuMsP95),
      gpuMsMax: obj.gpuMsMax == null ? null : round2(obj.gpuMsMax),
      gpuQueueMsMax: round2(obj.gpuQueueMsMax || 0),
      gpuInFlightMax: Math.round(Number(obj.gpuInFlightMax || 0)),
      fboPassesMax: Math.round(Number(obj.fboPassesMax || 0)),
      drawCallsMax: Math.round(Number(obj.drawCallsMax || 0)),
      popCauses: det.popCauses,
      anomalyKinds: det.anomalyKinds,
      slowNotes: det.slowNotes,
      sampleEpisodeId,
      sampleStartHash,
      sampleHost,
      sampleApp,
      reproUrls: buildReproUrls({
        id: sampleEpisodeId,
        startUrlHash: sampleStartHash,
        app: sampleApp,
      }),
    };
  });

  const byPrint = [...printMap.values()].sort(compareSlotAcc).map((obj) => {
    const { sampleEpisodeId, sampleHost, sampleApp, sampleStartHash } = unpackSample(obj.sp);
    return {
      print: obj.print,
      ...formatSlotBase(obj),
      sampleEpisodeId,
      sampleStartHash,
      sampleHost,
      sampleApp,
    };
  });

  const byOrbifold = [...orbMap.values()].sort(compareSlotAcc).map((obj) => {
    const { kind } = unpackFirstKind(obj.fk);
    const { sampleEpisodeId, sampleHost, sampleApp, sampleStartHash } = unpackSample(obj.sp);
    return {
      sig: obj.sig,
      kind,
      ...formatSlotBase(obj),
      sampleEpisodeId,
      sampleStartHash,
      sampleHost,
      sampleApp,
    };
  });

  const byAction = [...actionMap.values()].sort(compareSlotAcc).map((obj) => ({
    action: obj.action,
    ...formatSlotBase(obj),
  }));

  const byHz = [...hzMap.values()]
    .sort((a, b) => compareSlotAcc(a, b) || (a.hzBucket < b.hzBucket ? -1 : a.hzBucket > b.hzBucket ? 1 : 0))
    .map((obj) => ({
      hzBucket: obj.hzBucket,
      ...formatSlotBase(obj),
    }));

  const gpuHotspots = [...gpuMap.values()]
    .sort((a, b) => (Math.max(b.gpuMsP95, b.gpuQueueMsMax) - Math.max(a.gpuMsP95, a.gpuQueueMsMax)) || (b.gpuMsP95 - a.gpuMsP95) || (b.gpuMsMax - a.gpuMsMax) || (b.fboPassesMax - a.fboPassesMax) || (b.skips - a.skips))
    .slice(0, 20)
    .map((obj) => {
      const gpParts = typeof obj.gp === 'string' ? obj.gp.split(SEP) : [];
      const glParts = typeof obj.gl === 'string' ? obj.gl.split(SEP) : [];
      const sampleId = Number(gpParts[3] || 0) || null;
      const latestSim = Number(glParts[2] || 0);
      const latestDye = Number(glParts[3] || 0);
      const latestChildRes = Number(glParts[4] || 0);
      const latestRw = Number(glParts[5] || 0);
      const latestRh = Number(glParts[6] || 0);
      const kind = glParts[7] || '';
      const deviceName = glParts.slice(8).join(SEP) || '';
      const { deviceLabel, deviceClass } = resolveDeviceInfo(obj.deviceId, deviceName, deviceMap);
      return {
        deviceId: obj.deviceId || '',
        deviceLabel,
        deviceClass,
        sig: obj.sig || '?',
        kind,
        print: obj.print || '?',
        chart: obj.chart || '?',
        episodes: obj.episodes,
        skips: obj.skips,
        frames: obj.frames,
        gpuMsP50: obj.gpuMsP50Cnt > 0 ? round2(obj.gpuMsP50Sum / obj.gpuMsP50Cnt) : null,
        gpuMsP95: obj.gpuMsP95 == null ? null : round2(obj.gpuMsP95),
        gpuMsMax: obj.gpuMsMax == null ? null : round2(obj.gpuMsMax),
        gpuQueueMsMax: round2(obj.gpuQueueMsMax || 0),
        gpuInFlightMax: Math.round(Number(obj.gpuInFlightMax || 0)),
        fboPassesMax: Math.round(obj.fboPassesMax),
        drawCallsMax: Math.round(obj.drawCallsMax),
        compiles: obj.compiles,
        fboAllocs: obj.fboAllocs,
        simRes: latestSim || Math.round(obj.simResMax),
        dyeRes: latestDye || Math.round(obj.dyeResMax),
        childActive: !!obj.childActive,
        childRes: latestChildRes || Math.round(obj.childResMax),
        cuspCount: Math.round(obj.cuspCount),
        bloomLevels: Math.round(obj.bloomLevels),
        shutTaps: Math.round(obj.shutTaps),
        renderW: latestRw || Math.round(obj.renderWMax),
        renderH: latestRh || Math.round(obj.renderHMax),
        sampleEpisodeId: sampleId,
      };
    });

  const byBuildId = [...buildMap.values()]
    .sort((a, b) => (b.lastTs - a.lastTs) || (b.episodes - a.episodes))
    .map((obj) => ({
      buildId: obj.buildId,
      episodes: obj.episodes,
      skippedEpisodes: obj.skippedEpisodes,
      smoothEpisodes: obj.smoothEpisodes,
      poppedEpisodes: obj.poppedEpisodes,
      anomalyEpisodes: obj.anomalyEpisodes,
      skips: obj.skips,
      pops: obj.pops,
      popRule: obj.popRule,
      frames: obj.frames,
      totalAnomalies: obj.totalAnomalies,
      skipRatePer1kFrames: obj.frames > 0 ? round2((obj.skips * 1000) / obj.frames) : 0,
      popRatePer1kFrames: obj.frames > 0 ? round2((obj.pops * 1000) / obj.frames) : 0,
      maxDelayMs: round2(obj.maxDelayMs),
      maxHandoverMs: round2(obj.maxHandoverMs),
      maxWorkMs: round2(obj.maxWorkMs),
      gpuMsP95Max: obj.gpuMsP95Max == null ? null : round2(obj.gpuMsP95Max),
      fboPassesMax: Math.round(obj.fboPassesMax),
      activeDevices: obj.devSet.size,
      skipBreakdown: finalizeSkipBreakdown(obj.skipBreakdown),
      firstTs: Number.isFinite(obj.firstTs) ? obj.firstTs : 0,
      lastTs: obj.lastTs,
    }));

  const emptyDeviceSlot = {
    episodes: 0, skippedEpisodes: 0, smoothEpisodes: 0, poppedEpisodes: 0,
    tierChangedEpisodes: 0, softEpisodes: 0, blurryEpisodes: 0, ghostedEpisodes: 0,
    severeGhostEpisodes: 0, anomalyEpisodes: 0, slowEpisodes: 0, longDrawGapEpisodes: 0, webkitBegunLate: null, skips: 0, pops: 0, popRule: null, tierChanges: 0,
    popReadbacks: 0, totalAnomalies: 0, totalBlankFrames: 0, frames: 0,
    skipRatePer1kFrames: 0, popRatePer1kFrames: 0, avgFps: 0, avgHz: 0, avgDrawHz: 0, maxPacerDiv: 0,
    maxHandoverMs: 0, maxWorkMs: 0, maxIntervalMs: 0, maxShownLateMs: 0, maxDelayMs: 0,
    maxPopScore: 0, maxGhostScore: 0, maxGhostStepPx: 0,
    worstPpt: null, worstCenterBlurRatio: null, lastTs: 0,
  };
  const devices = includeDevices
    ? deviceRows.map((d) => {
        const winStats = devWindowMap.get(d.device_id);
        const finalized = winStats ? formatSlotBase(winStats) : emptyDeviceSlot;
        return {
          deviceId: d.device_id,
          alias: d.alias || null,
          autoName: d.auto_name || '',
          deviceLabel: d.alias || d.auto_name || d.device_id,
          deviceClass: d.device_class || 'desktop',
          os: d.os || 'Unknown',
          browser: d.browser || 'Unknown',
          gpu: d.gpu || '',
          vp: d.vp || '',
          dpr: Number(d.dpr ?? 1),
          lastIp: d.last_ip || '',
          lastLocation: lookupApproxLocation(options.geoMap || null, d.last_ip || ''),
          firstSeen: Number(d.first_seen || 0),
          lastSeen: Number(d.last_seen || 0),
          totalEpisodes: Number(d.episode_count || 0),
          totalSkips: Number(d.total_skips || 0),
          ...finalized,
        };
      }).sort((a, b) => b.skips - a.skips || b.lastSeen - a.lastSeen)
    : [];

  const stepsBySession = new Map();
  for (const r of sessionStepRows) {
    let arr = stepsBySession.get(r.ses_key);
    if (!arr) {
      arr = [];
      stepsBySession.set(r.ses_key, arr);
    }
    arr.push({
      episodeId: Number(r.id),
      ts: Number(r.ts),
      sig: r.sig || '',
      print: r.print || '',
      chart: r.chart || '',
      primaryAction: r.primary_action || '',
      skips: Number(r.skips || 0),
      pops: Number(r.pops || 0),
      tierChanges: Number(r.tier_changes || 0),
      fidWorstGrade: r.fid_worst_grade || '',
      frames: Number(r.frames || 0),
      maxDelayMs: round2(r.max_delay_ms || 0),
      reason: r.reason || '',
    });
  }

  const sessions = includeSessions
    ? rawSessions.map(({ obj }) => {
        const { host, app, deviceId, deviceName } = unpackFirstSes(obj.fs);
        const { deviceLabel, deviceClass } = resolveDeviceInfo(deviceId, deviceName, deviceMap);
        return {
          sessionId: obj.sessionId,
          deviceId,
          deviceLabel,
          deviceClass,
          host,
          app,
          startTs: Number(obj.startTs || 0),
          endTs: Number(obj.endTs || 0),
          durationMs: Number(obj.durationMs || 0),
          episodes: Number(obj.episodes || 0),
          skippedEpisodes: Number(obj.skippedEpisodes || 0),
          skips: Number(obj.skips || 0),
          frames: Number(obj.frames || 0),
          maxDelayMs: round2(obj.maxDelayMs || 0),
          steps: stepsBySession.get(obj.sessionId) || [],
        };
      })
    : [];

  const metricVersions = {};
  for (const k of [...metricVersionMap.keys()].sort((a, b) => Number(a) - Number(b))) {
    metricVersions[k] = metricVersionMap.get(k);
  }

  return {
    window: filters.window,
    windowStartTs: filters.windowStartTs,
    windowEndTs: filters.windowEndTs,
    ...(wantExcludedAmbiguousApp ? {
      filtering: {
        app: filters.app,
        host: filters.host || 'all',
        buildId: filters.buildId || null,
        metricVersion: filters.metricVersion || null,
        excludedAmbiguousApp,
      },
    } : {}),
    kpis: {
      interaction: interactionFromSessions(activityRows),
      cpuPressure,
      macCompositor,
      totalEpisodes,
      skippedEpisodes,
      smoothEpisodes: kpiAcc.smoothEpisodes,
      hz60Episodes,
      hz120Episodes,
      hzOtherEpisodes,
      poppedEpisodes: kpiAcc.poppedEpisodes,
      tierChangedEpisodes: kpiAcc.tierChangedEpisodes,
      softEpisodes: kpiAcc.softEpisodes,
      blurryEpisodes: kpiAcc.blurryEpisodes,
      ghostedEpisodes: kpiAcc.ghostedEpisodes,
      severeGhostEpisodes: kpiAcc.severeGhostEpisodes,
      anomalyEpisodes: kpiAcc.anomalyEpisodes,
      slowEpisodes: kpiAcc.slowEpisodes,
      longDrawGapEpisodes: kpiAcc.longDrawGapEpisodes,
      webkitBegunLate: kpiAcc.webkitBegunLate,
      directAnomalyEpisodes,
      ambiguousBlankAnomalyEpisodes,
      totalSkips,
      totalPops,
      popRule: kpiAcc.popRule,
      popRules,
      totalTierChanges: kpiAcc.tierChanges,
      totalPopReadbacks: kpiAcc.popReadbacks,
      totalAnomalies: kpiAcc.totalAnomalies,
      totalBlankFrames: kpiAcc.totalBlankFrames,
      legacyBlankFrameRows,
      legacyBlankFramesRawSum,
      legacyBlankFramesMax,
      ambiguousAppEpisodes,
      metricVersions,
      fluidEpisodes,
      fluidWithReadbacks,
      maxPopScore: round2(kpiAcc.maxPopScore),
      maxGhostScore: round3(kpiAcc.maxGhostScore),
      maxGhostStepPx: round2(kpiAcc.maxGhostStepPx),
      worstPpt: kpiAcc.worstPpt !== null ? round2(kpiAcc.worstPpt) : null,
      worstCenterBlurRatio: kpiAcc.worstCenterBlurRatio !== null ? round3(kpiAcc.worstCenterBlurRatio) : null,
      anomalyKinds, popCauses,
      skipBreakdown,
      totalFrames,
      skipRatePer1kFrames: totalFrames > 0 ? round2((totalSkips * 1000) / totalFrames) : 0,
      popRatePer1kFrames: totalFrames > 0 ? round2((totalPops * 1000) / totalFrames) : 0,
      skippedPct: totalEpisodes > 0 ? round1((skippedEpisodes * 100) / totalEpisodes) : 0,
      worstHandoverMs,
      worstFrameWorkMs,
      worstIntervalMs,
      worstShownLateMs,
      worstDelayMs,
      activeDevices: activeDeviceSet.size,
      activeSessions,
    },
    skipBreakdown,
    gpuHotspots,
    byBuildId,
    availableBuilds,
    timeline,
    totalCombos,
    byCombo,
    byAction,
    byPrint,
    byOrbifold,
    byHz,
    devices,
    sessions,
  };
}

// ---------- Swipes & Swipe Corpus Single-Scan Aggregation ----------
// Replaces 4-5 SQL json_each cross-join + ROW_NUMBER window queries (which read
// 100x-180x the swipes table per request in D1!) with ONE flat SELECT (capped at
// 4000 recent swipes) + Float64Array typed-array quantiles (<3ms JS CPU, 1x D1 rows read).

const MAX_SWIPE_ANALYTICS_ROWS = 4000;

function makeEmptyQuantile() {
  return { count: 0, p25: 0, p50: 0, p75: 0, p90: 0, max: 0 };
}

function quantilesFromTyped(buf, len, digits) {
  if (!len) return makeEmptyQuantile();
  const sub = buf.subarray(0, len);
  sub.sort();
  const mul = 10 ** digits;
  const pick = (q) => {
    const pos = q * (len - 1);
    const lo = Math.floor(pos);
    const hi = lo + (pos > lo ? 1 : 0);
    const val = lo === hi ? sub[lo] : sub[lo] + (sub[hi] - sub[lo]) * (pos - lo);
    return Math.round(val * mul) / mul;
  };
  return {
    count: len,
    p25: pick(0.25),
    p50: pick(0.50),
    p75: pick(0.75),
    p90: pick(0.90),
    max: Math.round(sub[len - 1] * mul) / mul,
  };
}

function medianFromArray(arr, digits) {
  const len = arr.length;
  if (!len) return 0;
  const f = new Float64Array(len);
  for (let i = 0; i < len; i++) f[i] = arr[i];
  f.sort();
  const pos = 0.5 * (len - 1);
  const lo = Math.floor(pos);
  const hi = lo + (pos > lo ? 1 : 0);
  const val = lo === hi ? f[lo] : f[lo] + (f[hi] - f[lo]) * (pos - lo);
  const mul = 10 ** digits;
  return Math.round(val * mul) / mul;
}

function sortSwipeRowsInMemory(rows, sortKey) {
  const copy = rows.slice();
  if (sortKey === 'skips') {
    copy.sort((a, b) => (Number(b.skips || 0) - Number(a.skips || 0)) || (Number(b.handed_max_ms || 0) - Number(a.handed_max_ms || 0)) || (Number(b.ts) - Number(a.ts)) || (Number(b.id) - Number(a.id)));
  } else if (sortKey === 'pops') {
    copy.sort((a, b) => (Number(b.pops || 0) - Number(a.pops || 0)) || (Number(b.skips || 0) - Number(a.skips || 0)) || (Number(b.ts) - Number(a.ts)) || (Number(b.id) - Number(a.id)));
  } else if (sortKey === 'ghost') {
    copy.sort((a, b) => (Number(b.ghost_max || 0) - Number(a.ghost_max || 0)) || (Number(b.skips || 0) - Number(a.skips || 0)) || (Number(b.ts) - Number(a.ts)) || (Number(b.id) - Number(a.id)));
  } else if (sortKey === 'vpeak') {
    copy.sort((a, b) => (Number(b.v_peak_px || 0) - Number(a.v_peak_px || 0)) || (Number(b.v_mean || 0) - Number(a.v_mean || 0)) || (Number(b.ts) - Number(a.ts)) || (Number(b.id) - Number(a.id)));
  } else if (sortKey === 'dist') {
    copy.sort((a, b) => (Number(b.dist || 0) - Number(a.dist || 0)) || (Number(b.ts) - Number(a.ts)) || (Number(b.id) - Number(a.id)));
  } else if (sortKey === 'handed') {
    copy.sort((a, b) => (Number(b.handed_max_ms || 0) - Number(a.handed_max_ms || 0)) || (Number(b.skips || 0) - Number(a.skips || 0)) || (Number(b.ts) - Number(a.ts)) || (Number(b.id) - Number(a.id)));
  }
  return copy;
}

function swipeDedupeKey(r) {
  return `${r.episode_id}|${r.op || 'drag'}|${r.target || 'pattern'}|${Number(r.t_rel_ms || 0)}|${Number(r.dt_ms || 0)}|${Number(r.coast_ms || 0)}|${round3(r.x0 || 0)}|${round3(r.y0 || 0)}|${round3(r.x1 || 0)}|${round3(r.y1 || 0)}|${r.ptr || 'touch'}|${Number(r.flick || 0) ? 1 : 0}|${round3(r.v_mean || 0)}|${Number(r.frames || 0)}|${Number(r.skips || 0)}`;
}

function dedupeSwipeRows(rawRows) {
  const len = rawRows.length;
  if (len === 0) {
    return { unique: rawRows, duplicates: 0, parentEpisodeCount: 0, multiSwipeEpisodes: 0, maxSwipesPerEpisode: 0, parentEpisodeIds: [] };
  }
  if (len === 1) {
    const epId = Number(rawRows[0].episode_id || 0);
    return {
      unique: rawRows,
      duplicates: 0,
      parentEpisodeCount: epId > 0 ? 1 : 0,
      multiSwipeEpisodes: 0,
      maxSwipesPerEpisode: epId > 0 ? 1 : 0,
      parentEpisodeIds: epId > 0 ? [epId] : [],
    };
  }
  // Swipes can only be duplicates if they share the same episode_id. Keeping a single Map<episode_id, row|Set>
  // avoids string allocations, Set allocations, array copies, and a second Map on the 1-swipe-per-episode fast path.
  const byEp = new Map();
  let unique = null;
  let duplicates = 0;
  let multiSwipeEpisodes = 0;
  let maxSwipesPerEpisode = 1;
  for (let i = 0; i < len; i++) {
    const r = rawRows[i];
    const epId = r.episode_id;
    const prev = byEp.get(epId);
    if (prev === undefined) {
      byEp.set(epId, r);
      if (unique !== null) unique.push(r);
      continue;
    }
    let keySet;
    if (prev instanceof Set) {
      keySet = prev;
    } else {
      keySet = new Set([swipeDedupeKey(prev)]);
      byEp.set(epId, keySet);
    }
    const key = swipeDedupeKey(r);
    if (keySet.has(key)) {
      if (unique === null) unique = rawRows.slice(0, i);
      duplicates++;
      continue;
    }
    if (keySet.size === 1) multiSwipeEpisodes++;
    keySet.add(key);
    if (keySet.size > maxSwipesPerEpisode) maxSwipesPerEpisode = keySet.size;
    if (unique !== null) unique.push(r);
  }
  const parentEpisodeCount = byEp.size;
  const parentEpisodeIds = parentEpisodeCount <= 500
    ? [...byEp.keys()].map(Number).filter((x) => x > 0).sort((a, b) => a - b)
    : undefined;
  return {
    unique: unique !== null ? unique : rawRows,
    duplicates,
    parentEpisodeCount,
    multiSwipeEpisodes,
    maxSwipesPerEpisode,
    parentEpisodeIds,
  };
}

export async function querySwipesFromDb(db, filters, options = {}) {
  const includePage = options.includePage !== false;
  const includeRecent = options.includeRecent !== false;
  const includeArchetypes = !!options.includeArchetypes;
  const recentLimit = clampInt(options.recentLimit ?? Math.min(filters.limit || 50, 100), 1, 200, 50);
  const maxTemplates = clampInt(options.maxTemplates ?? 12, 1, 32, 12);
  const maxCombos = clampInt(options.maxCombos ?? 15, 1, 25, 15);
  const comboFetchLimit = Math.max(15, maxCombos);
  const rowCap = clampInt(options.maxAnalyticsRows ?? MAX_SWIPE_ANALYTICS_ROWS, 1, 50000, MAX_SWIPE_ANALYTICS_ROWS);

  const useJoined = filters && filters.joinedWhereSql !== undefined;
  const whereSql = useJoined ? (filters.joinedWhereSql || '') : (filters.whereSql || '');
  const whereParams = useJoined ? (filters.joinedWhereParams || []) : (filters.whereParams || []);
  const sortParam = filters.sort || 'ts';
  const joinedSortSql = filters.joinedSortSql || 's.ts DESC, s.id DESC';
  const pageLimit = Number(filters.limit || 50);
  const pageOffset = Number(filters.offset || 0);

  // Choose join order for D1 row-read budget discipline: when parent episodes have a selective indexed
  // constraint (ts window, buildId, device, or session), drive from `episodes e` (idx_episodes_build_ts /
  // idx_episodes_device_ts / idx_episodes_session_ts / idx_episodes_ts) into `swipes s` (idx_swipes_ep)
  // so SQLite never scans the entire historical swipes table.
  const preferEpisodesFirst = useJoined && (
    filters.rangeFrom !== null && filters.rangeFrom !== undefined ||
    filters.rangeTo !== null && filters.rangeTo !== undefined ||
    !!filters.buildId ||
    !!filters.device ||
    !!filters.session
  );
  const fromJoinSql = useJoined
    ? (preferEpisodesFirst
        ? 'FROM episodes e CROSS JOIN swipes s ON s.episode_id = e.id'
        : 'FROM swipes s INNER JOIN episodes e ON e.id = s.episode_id')
    : `FROM (SELECT * FROM swipes ${whereSql}) s INNER JOIN episodes e ON e.id = s.episode_id`;
  const mainWhereSql = useJoined ? whereSql : '';
  // A swipe's pops are of its episode's rule. Only a swipe that has any reads the episode's diagnostics for it.
  const swipeCols = `s.*, e.app AS ep_app, e.host AS ep_host, e.build_id AS ep_build_id, e.ts AS ep_ts,
    CASE WHEN s.pops > 0 THEN ${popRuleSql("CASE WHEN json_valid(e.diagnostics_json) THEN json_extract(e.diagnostics_json, '$.popRule') END", 'e.app')} END AS ep_pop_rule`;
  const mainSql = `SELECT ${swipeCols} ${fromJoinSql} ${mainWhereSql} ORDER BY s.ts DESC, s.id DESC LIMIT ?`;

  // Orphan swipes (no matching parent episode row) within the same time/swipe scope.
  const orphanClauses = [];
  const orphanParams = [];
  if (useJoined) {
    if (filters.rangeFrom !== null && filters.rangeFrom !== undefined) {
      orphanClauses.push('s.ts >= ?');
      orphanParams.push(filters.rangeFrom);
    }
    if (filters.rangeTo !== null && filters.rangeTo !== undefined) {
      orphanClauses.push('s.ts < ?');
      orphanParams.push(filters.rangeTo);
    }
    if (Array.isArray(filters.swipeOnlyClauses) && filters.swipeOnlyClauses.length) {
      orphanClauses.push(...filters.swipeOnlyClauses);
      orphanParams.push(...(filters.swipeOnlyParams || []));
    }
  }
  orphanClauses.push('NOT EXISTS (SELECT 1 FROM episodes e WHERE e.id = s.episode_id)');
  const orphanSql = `SELECT COUNT(*) AS cnt FROM swipes s WHERE ${orphanClauses.join(' AND ')}`;

  const wantAmbigAppCount = useJoined
    && Boolean(filters.app && filters.app !== 'all' && !isAmbiguousAppValue(filters.app))
    && Boolean(filters.ambiguousAppJoinedWhereSql);
  const wantEligibleEpCount = useJoined
    && options.eligibleEpisodeCount === undefined
    && options.includeParentStats !== false
    && Boolean(filters.episodeFilters);

  const [devRowsRes, rawRowsRes, orphanRes, ambigAppRes, eligEpRes] = await Promise.all([
    options.deviceRows
      ? Promise.resolve({ results: options.deviceRows })
      : db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all(),
    db.prepare(mainSql)
      .bind(...whereParams, rowCap + 1)
      .all(),
    options.includeDiagnostics !== false
      ? db.prepare(orphanSql).bind(...orphanParams).first().catch(() => null)
      : Promise.resolve(null),
    wantAmbigAppCount
      ? db.prepare(`SELECT COUNT(*) AS cnt ${fromJoinSql} ${filters.ambiguousAppJoinedWhereSql}`)
          .bind(...(filters.ambiguousAppJoinedWhereParams || []))
          .first()
          .catch(() => null)
      : Promise.resolve(null),
    wantEligibleEpCount
      ? db.prepare(`SELECT COUNT(*) AS cnt FROM episodes ${filters.episodeFilters.whereSql || ''}`)
          .bind(...(filters.episodeFilters.whereParams || []))
          .first()
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const deviceRows = devRowsRes?.results || [];
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  const fetchedRows = rawRowsRes?.results || [];
  const isCapped = fetchedRows.length > rowCap;
  const boundedRawRows = isCapped ? fetchedRows.slice(0, rowCap) : fetchedRows;
  const deduped = dedupeSwipeRows(boundedRawRows);
  const rows = deduped.unique;
  const excludedDuplicates = deduped.duplicates;
  const n = rows.length;
  const excludedOrphans = Number(orphanRes?.cnt || 0);
  const excludedAmbiguousApp = Number(ambigAppRes?.cnt || 0);

  let total = n;
  let exactParentEpisodeCount = null;
  let pageRawRows = null;
  if (isCapped) {
    const needSeparatePage = includePage && (sortParam !== 'ts' || pageOffset + pageLimit > n);
    const [cntRes, sepPageRes] = await Promise.all([
      db.prepare(`SELECT COUNT(*) AS cnt, COUNT(DISTINCT s.episode_id) AS ep_cnt ${fromJoinSql} ${mainWhereSql}`)
        .bind(...whereParams)
        .first(),
      needSeparatePage
        ? db.prepare(`SELECT ${swipeCols} ${fromJoinSql} ${mainWhereSql} ORDER BY ${joinedSortSql} LIMIT ? OFFSET ?`)
            .bind(...whereParams, pageLimit, pageOffset)
            .all()
        : Promise.resolve(null),
    ]);
    const rawMatchedTotal = Number(cntRes?.cnt ?? n);
    total = Math.max(n, rawMatchedTotal - excludedDuplicates);
    if (cntRes && cntRes.ep_cnt !== undefined && cntRes.ep_cnt !== null) {
      exactParentEpisodeCount = Number(cntRes.ep_cnt);
    }
    if (sepPageRes) {
      pageRawRows = dedupeSwipeRows(sepPageRes.results || []).unique;
    }
  }

  let flicks = 0;
  let drags = 0;
  let touchSwipes = 0;
  let mouseSwipes = 0;
  let wheelSwipes = 0;
  let surrogateSwipes = 0;
  let skippedSwipes = 0;
  let poppedSwipes = 0;
  let ghostedSwipes = 0;
  let totalSkips = 0;
  let totalPops = 0;
  let popRule = null;
  let ambiguousAppSwipes = 0;

  const dtBuf = new Float64Array(n); let dtLen = 0;
  const distBuf = new Float64Array(n); let distLen = 0;
  const vMeanBuf = new Float64Array(n); let vMeanLen = 0;
  const vRelBuf = new Float64Array(n); let vRelLen = 0;
  const vPeakBuf = new Float64Array(n); let vPeakLen = 0;
  const stepBuf = new Float64Array(n); let stepLen = 0;
  const coastBuf = new Float64Array(n); let coastLen = 0;
  const handedBuf = new Float64Array(n); let handedLen = 0;
  const ffBuf = new Float64Array(n); let ffLen = 0;

  const byDir = {
    vert: { count: 0, flicks: 0, skips: 0, pct: 0 },
    horiz: { count: 0, flicks: 0, skips: 0, pct: 0 },
    diag: { count: 0, flicks: 0, skips: 0, pct: 0 },
  };
  const byPtr = {};
  const byTarget = {};
  const comboMap = new Map();
  const archMap = includeArchetypes ? new Map() : null;

  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const ea = r.ep_app;
    if (ea !== 'cut' && ea !== 'orbiflow' && ea !== 'simple' && ea !== undefined && isAmbiguousAppValue(ea)) {
      ambiguousAppSwipes++;
    }
    const isFlick = Number(r.flick || 0) !== 0;
    const ptr = r.ptr || 'touch';
    const target = r.target || 'pattern';
    const dir = (r.dir === 'vert' || r.dir === 'horiz' || r.dir === 'diag') ? r.dir : 'diag';
    const skips = Number(r.skips || 0);
    const pops = Number(r.pops || 0);
    const ghostMax = Number(r.ghost_max || 0);
    const handedMaxMs = Number(r.handed_max_ms || 0);
    const dtMs = Number(r.dt_ms || 0);
    const dist = Number(r.dist || 0);
    const vMean = Number(r.v_mean || 0);
    const vRelease = Number(r.v_release || 0);
    const vPeakPx = Number(r.v_peak_px || 0);
    const stepMaxPx = Number(r.step_max_px || 0);
    const coastMs = Number(r.coast_ms || 0);
    const isSurr = Number(r.surrogate || 0) !== 0;

    if (isFlick) flicks++; else drags++;
    if (ptr === 'touch') touchSwipes++; else if (ptr === 'mouse') mouseSwipes++; else if (ptr === 'wheel' || r.op === 'wheel' || r.op === 'zoom') wheelSwipes++;
    if (isSurr) surrogateSwipes++;
    if (skips > 0) skippedSwipes++;
    if (pops > 0) poppedSwipes++;
    if (ghostMax >= 0.40) ghostedSwipes++;
    totalSkips += skips;
    totalPops += pops;
    popRule = joinPopRules(popRule, r.ep_pop_rule);

    if (dtMs > 0) dtBuf[dtLen++] = dtMs;
    if (dist > 0) distBuf[distLen++] = dist;
    if (vMean > 0) vMeanBuf[vMeanLen++] = vMean;
    if (vRelease > 0) vRelBuf[vRelLen++] = vRelease;
    if (vPeakPx > 0) vPeakBuf[vPeakLen++] = vPeakPx;
    if (stepMaxPx > 0) stepBuf[stepLen++] = stepMaxPx;
    if (coastMs > 0) coastBuf[coastLen++] = coastMs;
    if (handedMaxMs > 0) handedBuf[handedLen++] = handedMaxMs;
    if (r.first_frame_ms !== null && r.first_frame_ms !== undefined) {
      const ff = Number(r.first_frame_ms);
      if (Number.isFinite(ff)) ffBuf[ffLen++] = ff;
    }

    const dSlot = byDir[dir];
    dSlot.count++;
    if (isFlick) dSlot.flicks++;
    dSlot.skips += skips;

    let pSlot = byPtr[ptr];
    if (!pSlot) { pSlot = { count: 0, flicks: 0, skips: 0 }; byPtr[ptr] = pSlot; }
    pSlot.count++;
    if (isFlick) pSlot.flicks++;
    pSlot.skips += skips;

    let tSlot = byTarget[target];
    if (!tSlot) { tSlot = { count: 0, flicks: 0, skips: 0 }; byTarget[target] = tSlot; }
    tSlot.count++;
    if (isFlick) tSlot.flicks++;
    tSlot.skips += skips;

    const sig = r.sig || '';
    const kind = r.kind || '';
    const print = r.print || '';
    const chart = r.chart || '';
    const ckey = `${sig}|${kind}|${print}|${chart}`;
    let c = comboMap.get(ckey);
    if (!c) {
      // rows are ordered ts DESC, id DESC so first row seen is the newest sampleSwipe
      c = {
        sig, kind, print, chart, mode: r.mode || '',
        swipes: 0, flicks: 0, surrogateSwipes: 0, skips: 0, pops: 0, popRule: null,
        ghostMax: 0, handedMaxMs: 0,
        vertCnt: 0, horizCnt: 0, diagCnt: 0,
        dts: [], dists: [], vMeans: [],
        sampleRow: r,
      };
      comboMap.set(ckey, c);
    }
    c.swipes++;
    if (isFlick) c.flicks++;
    if (isSurr) c.surrogateSwipes++;
    c.skips += skips;
    c.pops += pops;
    c.popRule = joinPopRules(c.popRule, r.ep_pop_rule);
    if (ghostMax > c.ghostMax) c.ghostMax = ghostMax;
    if (handedMaxMs > c.handedMaxMs) c.handedMaxMs = handedMaxMs;
    if (dir === 'vert') c.vertCnt++;
    else if (dir === 'horiz') c.horizCnt++;
    else c.diagCnt++;
    if (dtMs > 0) c.dts.push(dtMs);
    if (dist > 0) c.dists.push(dist);
    if (vMean > 0) c.vMeans.push(vMean);

    if (archMap) {
      const akey = `${ptr}|${dir}|${isFlick ? 1 : 0}`;
      let a = archMap.get(akey);
      if (!a) {
        a = { ptr, dir, flick: isFlick, rows: [], dts: [], dists: [], vMeans: [], vRels: [], vPeaks: [] };
        archMap.set(akey, a);
      }
      a.rows.push(r);
      a.dts.push(dtMs);
      a.dists.push(dist);
      a.vMeans.push(vMean);
      a.vRels.push(vRelease);
      a.vPeaks.push(vPeakPx);
    }
  }

  for (const dk of ['vert', 'horiz', 'diag']) {
    byDir[dk].pct = n > 0 ? round1((byDir[dk].count * 100) / n) : 0;
  }

  const quantiles = {
    dtMs: quantilesFromTyped(dtBuf, dtLen, 0),
    dist: quantilesFromTyped(distBuf, distLen, 3),
    vMean: quantilesFromTyped(vMeanBuf, vMeanLen, 3),
    vRelease: quantilesFromTyped(vRelBuf, vRelLen, 3),
    vPeakPx: quantilesFromTyped(vPeakBuf, vPeakLen, 1),
    stepMaxPx: quantilesFromTyped(stepBuf, stepLen, 1),
    coastMs: quantilesFromTyped(coastBuf, coastLen, 0),
    handedMaxMs: quantilesFromTyped(handedBuf, handedLen, 2),
    firstFrameMs: quantilesFromTyped(ffBuf, ffLen, 1),
  };

  if (includePage && !pageRawRows) {
    const ordered = sortParam === 'ts' ? rows : sortSwipeRowsInMemory(rows, sortParam);
    pageRawRows = ordered.slice(pageOffset, pageOffset + pageLimit);
  }
  const swipes = includePage ? (pageRawRows || []).map((r) => rowToSwipe(r, deviceMap)) : [];
  const canReusePageAsRecent = includePage && includeRecent &&
    sortParam === 'ts' && pageOffset === 0 && pageLimit >= recentLimit;
  const recent = includeRecent
    ? (canReusePageAsRecent ? swipes.slice(0, recentLimit) : rows.slice(0, recentLimit).map((r) => rowToSwipe(r, deviceMap)))
    : [];

  const hydratedById = new Map();
  for (const sw of swipes) hydratedById.set(sw.id, sw);
  for (const sw of recent) hydratedById.set(sw.id, sw);

  const sortedCombos = [...comboMap.values()]
    .sort((a, b) => (b.skips + b.pops) - (a.skips + a.pops) || (b.ghostMax >= 0.40 ? 1 : 0) - (a.ghostMax >= 0.40 ? 1 : 0) || b.swipes - a.swipes)
    .slice(0, comboFetchLimit);

  const byCombo = sortedCombos.map((c) => {
    const dirs = [
      ['vert', c.vertCnt],
      ['horiz', c.horizCnt],
      ['diag', c.diagCnt],
    ].sort((a, b) => b[1] - a[1]);
    const sampId = Number(c.sampleRow.id);
    let sampleSwipe = hydratedById.get(sampId);
    if (!sampleSwipe) {
      sampleSwipe = rowToSwipe(c.sampleRow, deviceMap);
      hydratedById.set(sampId, sampleSwipe);
    }
    return {
      sig: c.sig,
      kind: c.kind,
      print: c.print,
      chart: c.chart,
      mode: c.mode,
      swipes: c.swipes,
      flicks: c.flicks,
      surrogateSwipes: c.surrogateSwipes,
      skips: c.skips,
      pops: c.pops,
      popRule: c.popRule,
      vMeanP50: medianFromArray(c.vMeans, 3),
      distP50: medianFromArray(c.dists, 3),
      dtP50: medianFromArray(c.dts, 0),
      dominantDir: dirs[0]?.[0] || 'diag',
      ghostMax: round3(c.ghostMax),
      handedMaxMs: round2(c.handedMaxMs),
      sampleSwipe,
    };
  });

  const sampledParentEpisodeCount = deduped.parentEpisodeCount;
  const parentEpisodeCount = exactParentEpisodeCount !== null ? exactParentEpisodeCount : sampledParentEpisodeCount;
  const multiSwipeEpisodes = deduped.multiSwipeEpisodes;
  const maxSwipesPerEpisode = deduped.maxSwipesPerEpisode;
  const eligibleEpisodeCount = options.eligibleEpisodeCount !== undefined
    ? Number(options.eligibleEpisodeCount)
    : (eligEpRes !== null && eligEpRes !== undefined ? Number(eligEpRes.cnt || 0) : null);
  const parentEpisodeIds = (!isCapped && deduped.parentEpisodeIds !== undefined)
    ? deduped.parentEpisodeIds
    : undefined;
  const denominatorParts = [`${total} swipe${total === 1 ? '' : 's'} across ${parentEpisodeCount} parent episode${parentEpisodeCount === 1 ? '' : 's'}`];
  if (multiSwipeEpisodes > 0) denominatorParts.push(`${multiSwipeEpisodes} episode${multiSwipeEpisodes === 1 ? '' : 's'} with multiple swipes (max ${maxSwipesPerEpisode}/ep)`);
  if (eligibleEpisodeCount !== null && eligibleEpisodeCount !== parentEpisodeCount) {
    denominatorParts.push(`${eligibleEpisodeCount} eligible parent episode${eligibleEpisodeCount === 1 ? '' : 's'} total`);
  }
  if (isCapped) denominatorParts.push(`analytics sampled first ${n} of ${total} matched swipes (cap ${rowCap})`);
  const filtering = {
    timeAnchor: filters.timeAnchor || SWIPE_TIME_ANCHOR,
    app: filters.app || 'all',
    host: filters.host || 'all',
    buildId: filters.buildId || null,
    device: filters.device || null,
    deviceMatch: filters.deviceMatch || null,
    metricVersion: filters.metricVersion || null,
    rowCap,
    capped: isCapped,
    truncated: isCapped,
    sampledSwipes: n,
    matchedSwipes: total,
    parentEpisodeCount,
    ...(eligibleEpisodeCount !== null ? { eligibleEpisodeCount } : {}),
    multiSwipeEpisodes,
    maxSwipesPerEpisode,
    swipesPerMatchedEpisode: sampledParentEpisodeCount > 0 ? round2(n / sampledParentEpisodeCount) : 0,
    excludedOrphans,
    excludedDuplicates,
    excludedAmbiguousApp,
    ambiguousAppSwipes,
    excludedUnassignable: excludedOrphans + excludedAmbiguousApp,
    denominatorNote: denominatorParts.join('; '),
  };

  const report = {
    totalSwipes: n,
    matchedSwipes: total,
    sampledSwipes: n,
    rowCap,
    capped: isCapped,
    truncated: isCapped,
    timeAnchor: filtering.timeAnchor,
    parentEpisodeCount,
    ...(parentEpisodeIds ? { parentEpisodeIds } : {}),
    filtering,
    flicks,
    drags,
    touchSwipes,
    mouseSwipes,
    wheelSwipes,
    surrogateSwipes,
    skippedSwipes,
    poppedSwipes,
    ghostedSwipes,
    totalSkips,
    totalPops,
    popRule,
    quantiles,
    byDir,
    byPtr,
    byTarget,
    byCombo: byCombo.slice(0, 15),
    recent,
  };

  let corpus = null;
  if (includeArchetypes && archMap) {
    const archetypes = [...archMap.values()]
      .sort((a, b) => b.rows.length - a.rows.length)
      .slice(0, maxTemplates)
      .map((a) => {
        const cnt = a.rows.length;
        const dtP50 = medianFromArray(a.dts, 0);
        const distP50 = medianFromArray(a.dists, 3);
        let rep = a.rows[0];
        let bestErr = Infinity;
        for (let i = 0; i < cnt; i++) {
          const it = a.rows[i];
          const err = Math.abs(round3(it.dist || 0) - distP50) * 10 + Math.abs(Number(it.dt_ms || 0) - dtP50) / 100;
          if (err < bestErr) {
            bestErr = err;
            rep = it;
          }
        }
        return {
          ptr: a.ptr,
          dir: a.dir,
          flick: a.flick,
          count: cnt,
          share: n > 0 ? round3(cnt / n) : 0,
          x0: round3(rep.x0 || 0),
          y0: round3(rep.y0 || 0),
          x1: round3(rep.x1 || 0),
          y1: round3(rep.y1 || 0),
          dtMs: dtP50 || Math.round(Number(rep.dt_ms || 0)),
          dist: distP50 || round3(rep.dist || 0),
          vMean: medianFromArray(a.vMeans, 3),
          vRelease: medianFromArray(a.vRels, 3),
          vPeakPx: medianFromArray(a.vPeaks, 1),
        };
      });

    const combos = byCombo.slice(0, maxCombos).map((c) => {
      const ss = c.sampleSwipe || {};
      return {
        sig: c.sig,
        kind: c.kind,
        print: c.print,
        chart: c.chart,
        mode: c.mode,
        swipes: c.swipes,
        flicks: c.flicks,
        skips: c.skips,
        pops: c.pops,
        popRule: c.popRule,
        skipRate: c.swipes > 0 ? round3(c.skips / c.swipes) : 0,
        dominantDir: c.dominantDir,
        ghostMax: round3(c.ghostMax),
        medianDtMs: c.dtP50,
        medianDist: c.distP50,
        medianVMean: c.vMeanP50,
        sample: {
          x0: ss.x0 ?? 0.5,
          y0: ss.y0 ?? 0.72,
          x1: ss.x1 ?? 0.5,
          y1: ss.y1 ?? 0.32,
          dtMs: ss.dtMs || 90,
          flick: ss.flick !== undefined ? !!ss.flick : true,
          ptr: ss.ptr || 'touch',
        },
      };
    });

    corpus = {
      summary: {
        totalSwipes: n,
        flickCount: flicks,
        flickPct: n > 0 ? round1((flicks * 100) / n) : 0,
        surrogateSwipes,
        quantiles,
      },
      rowCap,
      capped: isCapped,
      truncated: isCapped,
      sampledSwipes: n,
      matchedSwipes: total,
      filtering,
      archetypes,
      combos,
    };
  }

  return {
    total,
    report,
    swipes,
    corpus,
  };
}

// ---------- Legacy /reports byView SQL Pushdown ----------

export async function queryLegacyByViewFromDb(db, filters) {
  const epWhereSql = andWhere(filters.whereSql || '', 'skips > 0');
  const whereParams = filters.whereParams || [];

  const mainSql = `
    WITH ep AS (
      SELECT sig, print, chart, device_id, skips, handover_max_ms, ts
      FROM episodes
      ${epWhereSql}
    )
    SELECT
      COALESCE(NULLIF(ep.sig, ''), '?') AS sig,
      COALESCE(NULLIF(ep.print, ''), '?') AS print,
      COALESCE(NULLIF(ep.chart, ''), '?') AS chart,
      COALESCE(NULLIF(d.device_class, ''), 'unknown') AS deviceClass,
      SUM(COALESCE(ep.skips, 0)) AS skips,
      COUNT(*) AS episodes,
      MAX(COALESCE(ep.handover_max_ms, 0)) AS maxHandoverMs,
      MAX(ep.ts) AS lastTs
    FROM ep
    LEFT JOIN devices d ON d.device_id = ep.device_id
    GROUP BY sig, print, chart, deviceClass
    ORDER BY skips DESC, episodes DESC
    LIMIT 200
  `;
  const detailSql = `
    WITH ep AS (
      SELECT sig, print, chart, device_id, actions_json, causes_json, skips
      FROM episodes
      ${epWhereSql}
    ),
    base AS MATERIALIZED (
      SELECT
        COALESCE(NULLIF(ep.sig, ''), '?') || '|' || COALESCE(NULLIF(ep.print, ''), '?') || '|' ||
        COALESCE(NULLIF(ep.chart, ''), '?') || '|' || COALESCE(NULLIF(d.device_class, ''), 'unknown') AS vkey,
        ep.actions_json,
        ${validCausesSql('ep.')} AS causes_json
      FROM ep
      LEFT JOIN devices d ON d.device_id = ep.device_id
    )
    SELECT 'act' AS kind, b.vkey, CAST(j.value AS TEXT) AS k, COUNT(*) AS val
    FROM base b, json_each(b.actions_json) j
    WHERE LENGTH(COALESCE(b.actions_json, '')) > 2 AND json_valid(b.actions_json)
      AND j.value IS NOT NULL AND CAST(j.value AS TEXT) != ''
    GROUP BY b.vkey, k
    UNION ALL
    SELECT 'cause' AS kind, b.vkey, j.key AS k, SUM(j.value) AS val
    FROM base b, json_each(b.causes_json) j
    WHERE ${validCharge}
    GROUP BY b.vkey, j.key
  `;

  const [mainRes, detRes] = await Promise.all([
    db.prepare(mainSql).bind(...whereParams).all(),
    db.prepare(detailSql).bind(...whereParams).all(),
  ]);

  const actMap = new Map();
  const causeMap = new Map();
  for (const r of detRes?.results || []) {
    if (!r.vkey || !r.k) continue;
    const target = r.kind === 'act' ? actMap : causeMap;
    let obj = target.get(r.vkey);
    if (!obj) {
      obj = {};
      target.set(r.vkey, obj);
    }
    obj[r.k] = Number(r.val || 0);
  }

  let totalSkips = 0;
  const byView = (mainRes?.results || []).map((r) => {
    const skips = Number(r.skips || 0);
    totalSkips += skips;
    const key = `${r.sig}|${r.print}|${r.chart}|${r.deviceClass}`;
    return {
      key,
      sig: r.sig,
      print: r.print,
      chart: r.chart,
      deviceClass: r.deviceClass,
      skips,
      episodes: Number(r.episodes || 0),
      maxHandoverMs: round2(r.maxHandoverMs || 0),
      actions: actMap.get(key) || {},
      causes: episodeCauses(causeMap.get(key), skips),
      lastTs: Number(r.lastTs || 0),
    };
  });
  return { totalSkips, byView };
}

// ---------- Agent Report Top-Episode Selection SQL Pushdown ----------

export async function queryAgentTopEpisodesFromDb(db, filters, { topN = 10, recentN = 10, markdownOnly = false, recentAnomalyIds = null, recentPopIds = null, recentVisualIds = [] } = {}) {
  const whereSql = filters.whereSql || '';
  const whereParams = filters.whereParams || [];

  if (markdownOnly) {
    // Only project what the Markdown brief needs. The IDs came from the
    // same filtered summary, so these are primary-key lookups, not a third
    // scan of the window. Each category has an independent chronological cap.
    const columns = `id, ts, device_id,
      COALESCE(NULLIF(device_name, ''), CASE WHEN json_valid(device_json) THEN json_extract(device_json, '$.autoName') END) AS device_name,
      origin, app, build_id, sig, print, chart, mode,
      primary_action, frames, skips, pops, by_method, fps, hz, draw_hz, pacer_div, slow_frames,
      frame_work_max_ms, handover_max_ms, interval_worst_ms, shown_latency_ms, max_shown_late_ms, causes_json,
      top_stages_json, diagnostics_json, anomaly_count, anomalies_json, blank_frames, pop_events_json,
      fidelity_json, fid_grade, fid_worst_grade, ghost_max, ghost_grade`;
    const lim = Math.min(recentN, 10);
    const ids = recentAnomalyIds || [], popIds = recentPopIds || [];
    // Keep surface readings ahead of newer grades before sorting the combined rows by time.
    const visualIds = recentVisualIds.slice(0, lim);
    const recentSql = `
      SELECT 'skipped' AS bucket, * FROM (
        SELECT ${columns} FROM episodes
        ${andWhere(whereSql, 'skips > 0')}
        ORDER BY ts DESC, id DESC LIMIT ?
      )
      ${ids.length ? `UNION ALL SELECT 'anomaly', ${columns} FROM episodes WHERE id IN (${ids.map(() => '?').join(',')})` : ''}
      ${popIds.length ? `UNION ALL SELECT 'pop', ${columns} FROM episodes WHERE id IN (${popIds.map(() => '?').join(',')})` : ''}
      ${visualIds.length ? `UNION ALL SELECT 'visual', ${columns} FROM episodes WHERE id IN (${visualIds.map(() => '?').join(',')})` : ''}
      ORDER BY ts DESC, id DESC
    `;
    const recentSlowSql = `
      SELECT ${columns} FROM episodes
      ${andWhere(whereSql, `skips = 0 AND ${episodeSlowOrStalledSql('')}`)}
      ORDER BY ts DESC, id DESC
      LIMIT ?
    `;
    const [res, slowRes] = await Promise.all([
      db.prepare(recentSql).bind(...whereParams, lim, ...ids, ...popIds, ...visualIds).all(),
      db.prepare(recentSlowSql).bind(...whereParams, lim).all(),
    ]);
    return {
      worstRows: [],
      recentSkippedRows: (res?.results || []).filter(row => row.bucket === 'skipped'),
      worstPoppedRows: [],
      recentPoppedRows: (res?.results || []).filter(row => row.bucket === 'pop').slice(0, lim),
      worstGhostRows: [],
      recentAnomalyRows: (res?.results || []).filter(row => row.bucket === 'anomaly').slice(0, lim),
      recentIssueRows: [],
      recentVisualRows: (res?.results || []).filter(row => row.bucket === 'visual'),
      recentSlowRows: slowRes?.results || [],
    };
  }

  const idsPart1Sql = `
    WITH base AS MATERIALIZED (
      SELECT id, ts, skips, pops, max_pop_score,
        ${E_MAX_DELAY} AS max_delay
      FROM episodes e
      ${whereSql}
    )
    SELECT 'worst' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY skips DESC, max_delay DESC, ts DESC, id DESC) AS ord
      FROM base WHERE skips > 0
      ORDER BY skips DESC, max_delay DESC, ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentSkipped' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE skips > 0
      ORDER BY ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'worstPopped' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY pops DESC, max_pop_score DESC, ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(pops, 0) > 0
      ORDER BY pops DESC, max_pop_score DESC, ts DESC, id DESC LIMIT ?
    )
  `;

  const idsPart2Sql = `
    WITH base AS MATERIALIZED (
      SELECT id, ts, skips, pops, tier_changes, ghost_max, ghost_step_px, anomaly_count, blank_frames,
        ${E_VISUAL} AS visual,
        CASE WHEN ${E_IS_DELTA_BLANK} THEN 1 ELSE 0 END AS is_delta_blank,
        CASE WHEN ${E_IS_SLOW} THEN 1 ELSE 0 END AS is_slow
      FROM episodes e
      ${whereSql}
    )
    SELECT 'worstGhost' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ghost_max DESC, ghost_step_px DESC, ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(ghost_max, 0) >= 0.40
      ORDER BY ghost_max DESC, ghost_step_px DESC, ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentPopped' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE pops > 0
      ORDER BY ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentAnomaly' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(anomaly_count, 0) > 0 OR (COALESCE(blank_frames, 0) > 0 AND is_delta_blank = 1)
      ORDER BY ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentIssue' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE skips > 0 OR COALESCE(pops, 0) > 0 OR COALESCE(tier_changes, 0) > 0
        OR visual > 0 OR COALESCE(anomaly_count, 0) > 0 OR (COALESCE(blank_frames, 0) > 0 AND is_delta_blank = 1)
        OR is_slow = 1
      ORDER BY ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentSlow' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE skips = 0 AND is_slow = 1
      ORDER BY ts DESC, id DESC LIMIT ?
    )
  `;

  const [p1, p2] = await Promise.all([
    db.prepare(idsPart1Sql).bind(...whereParams, topN, recentN, topN).all(),
    db.prepare(idsPart2Sql).bind(...whereParams, topN, recentN, recentN, recentN, recentN).all(),
  ]);

  const buckets = {
    worst: [],
    recentSkipped: [],
    worstPopped: [],
    worstGhost: [],
    recentAnomaly: [], recentPopped: [],
    recentIssue: [],
    recentVisual: recentVisualIds.slice(0, recentN).map((id, ord) => ({ id, ord })),
    recentSlow: [],
  };
  const allIds = new Set(buckets.recentVisual.map(r => r.id));
  for (const r of [...(p1?.results || []), ...(p2?.results || [])]) {
    const id = Number(r.id);
    if (!id || !buckets[r.bucket]) continue;
    buckets[r.bucket].push({ id, ord: Number(r.ord || 0) });
    allIds.add(id);
  }

  const rowsById = new Map();
  if (allIds.size > 0) {
    const idArr = [...allIds];
    const fullRows = await queryInChunks(idArr, (ph, batch) =>
      db.prepare(`SELECT * FROM episodes WHERE id IN (${ph})`).bind(...batch).all()
    );
    for (const row of fullRows) {
      rowsById.set(Number(row.id), row);
    }
  }

  const resolveList = (list) =>
    list
      .sort((a, b) => a.ord - b.ord)
      .map((item) => rowsById.get(item.id))
      .filter(Boolean);

  return {
    worstRows: resolveList(buckets.worst),
    recentSkippedRows: resolveList(buckets.recentSkipped),
    worstPoppedRows: resolveList(buckets.worstPopped),
    worstGhostRows: resolveList(buckets.worstGhost),
    recentAnomalyRows: resolveList(buckets.recentAnomaly),
    recentPoppedRows: resolveList(buckets.recentPopped),
    recentIssueRows: resolveList(buckets.recentIssue),
    recentVisualRows: resolveList(buckets.recentVisual),
    recentSlowRows: resolveList(buckets.recentSlow),
  };
}
