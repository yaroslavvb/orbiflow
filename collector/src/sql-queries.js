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
  round1,
  round2,
  round3,
  safeJsonParse,
  sanitizeHash,
} from './stats-ingest.js';
import { buildReproUrls } from './stats-episodes.js';
import { lookupApproxLocation } from './stats-geo.js';
import { rowToSwipe } from './stats-swipes.js';
import { interactionFromSessions } from './interaction.js';
import { ATTENDED_WINDOW_MS, NOT_HAND } from '../../tools/jerk-daily/lib/interaction.mjs';
import { countRows } from './kept-count.js';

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

export function withEpisodeDeviceMatch(filters, deviceMatch) {
  const needle = String(deviceMatch || '').trim().toLowerCase();
  if (!needle) return filters;
  const pat = `%${escapeLike(needle)}%`;
  const clause = `(
    LOWER(COALESCE(device_name, '')) LIKE ? ESCAPE '\\'
    OR LOWER(COALESCE(device_id, '')) LIKE ? ESCAPE '\\'
    OR LOWER(COALESCE(device_json, '')) LIKE ? ESCAPE '\\'
    OR device_id IN (
      SELECT device_id FROM devices
      WHERE LOWER(
        COALESCE(alias, '') || ' ' || COALESCE(auto_name, '') || ' ' ||
        COALESCE(os, '') || ' ' || COALESCE(browser, '') || ' ' || COALESCE(gpu, '')
      ) LIKE ? ESCAPE '\\'
    )
  )`;
  const extraParams = [pat, pat, pat, pat];
  return {
    ...filters,
    whereSql: andWhere(filters.whereSql, clause),
    whereParams: [...filters.whereParams, ...extraParams],
    noDeviceWhereSql: andWhere(filters.noDeviceWhereSql, clause),
    noDeviceWhereParams: [...filters.noDeviceWhereParams, ...extraParams],
    noBuildWhereSql: andWhere(filters.noBuildWhereSql, clause),
    noBuildWhereParams: [...filters.noBuildWhereParams, ...extraParams],
    noDeviceOrBuildWhereSql: andWhere(filters.noDeviceOrBuildWhereSql, clause),
    noDeviceOrBuildWhereParams: [...filters.noDeviceOrBuildWhereParams, ...extraParams],
  };
}

export function withSwipeDeviceMatch(filters, deviceMatch) {
  const needle = String(deviceMatch || '').trim().toLowerCase();
  if (!needle) return filters;
  const pat = `%${escapeLike(needle)}%`;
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
    whereSql: andWhere(filters.whereSql, clause),
    whereParams: [...filters.whereParams, pat, pat],
  };
}

function emptySkipBreakdown() {
  return {
    cpuJs: 0,
    shaderCompile: 0,
    fboAlloc: 0,
    gpuBackpressure: 0,
    inputCadence: 0,
    displayExternal: 0,
  };
}

const E_MAX_DELAY = `MAX(
  COALESCE(e.handover_max_ms, 0),
  COALESCE(e.frame_work_max_ms, 0),
  COALESCE(e.interval_worst_ms, 0),
  COALESCE(e.max_shown_late_ms, 0)
)`;

const E_WORST_GRADE = `CASE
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

const E_SCORE = `(
  COALESCE(e.skips, 0) * 1000.0
  + COALESCE(e.pops, 0) * 800.0
  + COALESCE(e.anomaly_count, 0) * 700.0
  + CASE WHEN COALESCE(e.ghost_max, 0) >= 0.70 THEN 500.0 ELSE 0.0 END
  + COALESCE(e.tier_changes, 0) * 200.0
  + ${E_MAX_DELAY}
  + CASE WHEN LENGTH(COALESCE(e.trace_json, '')) > 2 THEN 50.0 ELSE 0.0 END
)`;

const E_SES_KEY = `COALESCE(NULLIF(e.session_id, ''), 'anon_' || COALESCE(NULLIF(e.device_id, ''), 'dev') || '_' || CAST(e.ts / 1800000 AS INTEGER))`;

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
    skips,
    pops,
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
      SUM(CASE WHEN COALESCE(e.anomaly_count, 0) > 0 OR COALESCE(e.blank_frames, 0) > 0 THEN 1 ELSE 0 END) AS anomalyEpisodes,
      SUM(COALESCE(e.skips, 0)) AS skips,
      SUM(COALESCE(e.pops, 0)) AS pops,
      SUM(COALESCE(e.tier_changes, 0)) AS tierChanges,
      SUM(COALESCE(e.anomaly_count, 0)) AS anomalies,
      SUM(COALESCE(e.blank_frames, 0)) AS blankFrames,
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
  const eApp = "COALESCE(NULLIF(e.app, ''), 'cut')";
  const eStartHash = "COALESCE(NULLIF(e.start_url_hash, ''), e.url_hash, '')";
  const eKind = "COALESCE(e.kind, '')";
  const eDevName = "COALESCE(e.device_name, '')";

  // Single-pass GROUP BY over episodes (NO MATERIALIZED CTE, NO 5x UNION ALL re-scans!).
  // Produces ~200-1000 compact rollup rows folded in <2ms JS into kpis, byPrint, byOrbifold,
  // byBuildId, availableBuilds, devices, byCombo, byAction, and gpuHotspots.
  const rollupSql = `
    WITH base AS NOT MATERIALIZED (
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
        COALESCE(e.fps, 0) AS fps,
        COALESCE(e.hz, 60) AS hz,
        CASE WHEN COALESCE(e.draw_hz, 0) > 0 THEN e.draw_hz ELSE 60 END AS draw_hz,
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
        ${E_SCORE} AS score,
        e.diagnostics_json,
        e.causes_json,
        e.anomalies_json
      FROM episodes e
      ${whereSql}
    )
    SELECT
      sig, print, chart, mode, primary_action, device_id, build_id, actions_key, hz_bucket,
      COUNT(*) AS episodes,
      SUM(CASE WHEN skips > 0 THEN 1 ELSE 0 END) AS skipped_ep,
      SUM(CASE WHEN pops > 0 THEN 1 ELSE 0 END) AS popped_ep,
      SUM(CASE WHEN tier_changes > 0 THEN 1 ELSE 0 END) AS tier_ep,
      SUM(CASE WHEN eff_grade = 'soft' THEN 1 ELSE 0 END) AS soft_ep,
      SUM(CASE WHEN eff_grade = 'blurry' THEN 1 ELSE 0 END) AS blurry_ep,
      SUM(CASE WHEN ghost_max >= 0.40 THEN 1 ELSE 0 END) AS ghost_ep,
      SUM(CASE WHEN ghost_max >= 0.70 THEN 1 ELSE 0 END) AS sev_ghost_ep,
      SUM(CASE WHEN anomaly_count > 0 OR blank_frames > 0 THEN 1 ELSE 0 END) AS anom_ep,
      SUM(CASE WHEN hz BETWEEN 50 AND 70 THEN 1 ELSE 0 END) AS hz_60_ep,
      SUM(CASE WHEN hz BETWEEN 110 AND 130 THEN 1 ELSE 0 END) AS hz_120_ep,
      SUM(CASE WHEN hz > 0 AND NOT (hz BETWEEN 50 AND 70) AND NOT (hz BETWEEN 110 AND 130) THEN 1 ELSE 0 END) AS hz_other_ep,
      SUM(skips) AS skips,
      SUM(pops) AS pops,
      SUM(tier_changes) AS tier_changes,
      SUM(pop_readbacks) AS pop_readbacks,
      SUM(anomaly_count) AS total_anomalies,
      SUM(blank_frames) AS total_blank_frames,
      SUM(frames) AS frames,
      SUM(CASE WHEN fps > 0 THEN fps ELSE 0 END) AS fps_sum,
      SUM(CASE WHEN fps > 0 THEN 1 ELSE 0 END) AS fps_cnt,
      SUM(CASE WHEN hz > 0 THEN hz ELSE 0 END) AS hz_sum,
      SUM(CASE WHEN hz > 0 THEN 1 ELSE 0 END) AS hz_cnt,
      SUM(draw_hz) AS draw_hz_sum,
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
      ${PACK_SAMPLE_SQL} AS sp,
      ${PACK_FIRST_KIND_SQL} AS fk,
      SUM(CASE WHEN diagnostics_json LIKE '%skipBreakdown%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.skipBreakdown.cpuJs') AS INTEGER), 0) ELSE 0 END) AS sb_cpu,
      SUM(CASE WHEN diagnostics_json LIKE '%skipBreakdown%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.skipBreakdown.shaderCompile') AS INTEGER), 0) ELSE 0 END) AS sb_shader,
      SUM(CASE WHEN diagnostics_json LIKE '%skipBreakdown%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.skipBreakdown.fboAlloc') AS INTEGER), 0) ELSE 0 END) AS sb_fbo,
      SUM(CASE WHEN diagnostics_json LIKE '%skipBreakdown%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.skipBreakdown.gpuBackpressure') AS INTEGER), 0) ELSE 0 END) AS sb_gpu,
      SUM(CASE
        WHEN diagnostics_json LIKE '%skipBreakdown%' AND json_valid(diagnostics_json) AND json_type(diagnostics_json, '$.skipBreakdown') = 'object'
          THEN COALESCE(CAST(json_extract(diagnostics_json, '$.skipBreakdown.inputCadence') AS INTEGER), 0)
        WHEN anomalies_json LIKE '%cadence-jerk%' AND json_valid(anomalies_json)
          THEN (SELECT COUNT(*) FROM json_each(anomalies_json) WHERE json_extract(value, '$.kind') IN ('drag-cadence-jerk', 'wheel-cadence-jerk', 'motion-cadence-jerk'))
        ELSE 0 END) AS sb_cadence,
      SUM(CASE
        WHEN diagnostics_json LIKE '%skipBreakdown%' AND json_valid(diagnostics_json) AND json_type(diagnostics_json, '$.skipBreakdown') = 'object'
          THEN COALESCE(CAST(json_extract(diagnostics_json, '$.skipBreakdown.displayExternal') AS INTEGER), 0)
        WHEN causes_json LIKE '%"screen"%' AND json_valid(causes_json)
          THEN COALESCE(CAST(json_extract(causes_json, '$.screen') AS INTEGER), 0)
        ELSE 0 END) AS sb_display,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP95') AS REAL), 0) ELSE 0 END) AS gm_p95,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsMax') AS REAL), 0) ELSE 0 END) AS gm_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuQueueMsMax') AS REAL), 0) ELSE 0 END) AS gm_q_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuInFlightMax') AS INTEGER), 0) ELSE 0 END) AS gm_inflight_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.fboPassesMax') AS INTEGER), 0) ELSE 0 END) AS gm_fbo,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.drawCallsMax') AS INTEGER), 0) ELSE 0 END) AS gm_draws,
      SUM(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) AND (
        COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP95') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsMax') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuQueueMsMax') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuInFlightMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.fboPassesMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.drawCallsMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.simRes') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.dyeRes') AS INTEGER), 0) > 0
      ) THEN 1 ELSE 0 END) AS gm_ep,
      SUM(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) AND (
        COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP95') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsMax') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuQueueMsMax') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuInFlightMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.fboPassesMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.drawCallsMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.simRes') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.dyeRes') AS INTEGER), 0) > 0
      ) THEN skips ELSE 0 END) AS gm_skips,
      SUM(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) AND (
        COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP95') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsMax') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuQueueMsMax') AS REAL), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuInFlightMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.fboPassesMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.drawCallsMax') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.simRes') AS INTEGER), 0) > 0
        OR COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.dyeRes') AS INTEGER), 0) > 0
      ) THEN frames ELSE 0 END) AS gm_frames,
      SUM(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) AND COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP50') AS REAL), 0) > 0 THEN CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP50') AS REAL) ELSE 0 END) AS gm_p50_sum,
      SUM(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) AND COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP50') AS REAL), 0) > 0 THEN 1 ELSE 0 END) AS gm_p50_cnt,
      SUM(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.compilesInEpisode') AS INTEGER), 0) ELSE 0 END) AS gm_comp,
      SUM(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.fboAllocsInEpisode') AS INTEGER), 0) ELSE 0 END) AS gm_alloc,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.simRes') AS INTEGER), 0) ELSE 0 END) AS gm_sim_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.dyeRes') AS INTEGER), 0) ELSE 0 END) AS gm_dye_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) AND COALESCE(json_extract(diagnostics_json, '$.gpuMetrics.childActive'), 0) THEN 1 ELSE 0 END) AS gm_child_active,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.childRes') AS INTEGER), 0) ELSE 0 END) AS gm_child_res_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.cuspCount') AS INTEGER), 0) ELSE 0 END) AS gm_cusps,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.bloomLevels') AS INTEGER), 0) ELSE 0 END) AS gm_bloom,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.shutTaps') AS INTEGER), 0) ELSE 0 END) AS gm_shut,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.renderW') AS INTEGER), 0) ELSE 0 END) AS gm_rw_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.renderH') AS INTEGER), 0) ELSE 0 END) AS gm_rh_max,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN printf('%010.2f' || char(31) || '%016d' || char(31) || '%010d' || char(31) || '%d', COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.gpuMsP95') AS REAL), 0), ts, id, id) END) AS gp,
      MAX(CASE WHEN diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json) THEN printf('%016d' || char(31) || '%010d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%d' || char(31) || '%s' || char(31) || '%s', ts, id, COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.simRes') AS INTEGER), 0), COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.dyeRes') AS INTEGER), 0), COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.childRes') AS INTEGER), 0), COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.renderW') AS INTEGER), 0), COALESCE(CAST(json_extract(diagnostics_json, '$.gpuMetrics.renderH') AS INTEGER), 0), kind, device_name) END) AS gl
    FROM base
    GROUP BY sig, print, chart, mode, primary_action, device_id, build_id, actions_key, hz_bucket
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
        COALESCE(NULLIF(e.fid_worst_grade, ''), e.fid_grade) AS grade,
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
          PARTITION BY COALESCE(e.device_id, ''), ${eApp}, COALESCE(e.session_id, '')
          ORDER BY e.ts, e.id ROWS UNBOUNDED PRECEDING
        ) AS last_hand
      FROM episodes e ${whereSql}
    ), marked AS (
      SELECT *, watched AND ts - last_hand < ${ATTENDED_WINDOW_MS} AS near_input FROM activity
    )
    SELECT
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
      SUM(CASE WHEN COALESCE(e.anomaly_count, 0) > 0 OR COALESCE(e.blank_frames, 0) > 0 THEN 1 ELSE 0 END) AS anomalyEpisodes,
      SUM(COALESCE(e.skips, 0)) AS skips,
      SUM(COALESCE(e.pops, 0)) AS pops,
      SUM(COALESCE(e.tier_changes, 0)) AS tierChanges,
      SUM(COALESCE(e.pop_readbacks, 0)) AS popReadbacks,
      SUM(COALESCE(e.anomaly_count, 0)) AS totalAnomalies,
      SUM(COALESCE(e.blank_frames, 0)) AS totalBlankFrames,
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

  const [
    devRowsRes,
    rollupRes,
    sessionsRes,
    noDevRes,
    noBuildRes,
  ] = await Promise.all([
    options.deviceRows
      ? Promise.resolve({ results: options.deviceRows })
      : db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all(),
    db.prepare(rollupSql).bind(...whereParams).all(),
    includeSessions
      ? db.prepare(sessionsSql).bind(...whereParams).all()
      : db.prepare(sessionsSql).bind(...whereParams).first(),
    includeDevices && filters.device
      ? db.prepare(noDeviceSql).bind(...(filters.noDeviceWhereParams || [])).all()
      : Promise.resolve({ results: [] }),
    includeAvailableBuilds && filters.buildId
      ? db.prepare(noBuildSql).bind(...(filters.noBuildWhereParams || [])).all()
      : Promise.resolve({ results: [] }),
  ]);

  const deviceRows = devRowsRes?.results || [];
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  const makeSlotAcc = () => ({
    episodes: 0, skippedEpisodes: 0, smoothEpisodes: 0, poppedEpisodes: 0,
    tierChangedEpisodes: 0, softEpisodes: 0, blurryEpisodes: 0, ghostedEpisodes: 0,
    severeGhostEpisodes: 0, anomalyEpisodes: 0,
    skips: 0, pops: 0, tierChanges: 0, popReadbacks: 0,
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
    dst.skips += Number(r.skips || 0);
    dst.pops += Number(r.pops || 0);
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
    (b.maxDelayMs - a.maxDelayMs) ||
    (b.episodes - a.episodes) ||
    (b.lastTs - a.lastTs);

  const kpiAcc = makeSlotAcc();
  const kpiSb = emptySkipBreakdown();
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

  for (const r of rollupRes?.results || []) {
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
    const sbCpu = Number(r.sb_cpu || 0);
    const sbShader = Number(r.sb_shader || 0);
    const sbFbo = Number(r.sb_fbo || 0);
    const sbGpu = Number(r.sb_gpu || 0);
    const sbCad = Number(r.sb_cadence || 0);
    const sbDisp = Number(r.sb_display || 0);
    kpiSb.cpuJs += sbCpu;
    kpiSb.shaderCompile += sbShader;
    kpiSb.fboAlloc += sbFbo;
    kpiSb.gpuBackpressure += sbGpu;
    kpiSb.inputCadence += sbCad;
    kpiSb.displayExternal += sbDisp;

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
        anomalyEpisodes: 0, skips: 0, pops: 0, frames: 0, totalAnomalies: 0,
        maxDelayMs: 0, maxHandoverMs: 0, maxWorkMs: 0, gpuMsP95Max: 0, fboPassesMax: 0,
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
    bld.frames += Number(r.frames || 0);
    bld.totalAnomalies += Number(r.total_anomalies || 0);
    if (Number(r.max_delay || 0) > bld.maxDelayMs) bld.maxDelayMs = Number(r.max_delay || 0);
    if (Number(r.max_ho || 0) > bld.maxHandoverMs) bld.maxHandoverMs = Number(r.max_ho || 0);
    if (Number(r.max_wk || 0) > bld.maxWorkMs) bld.maxWorkMs = Number(r.max_wk || 0);
    if (Number(r.gm_p95 || 0) > bld.gpuMsP95Max) bld.gpuMsP95Max = Number(r.gm_p95 || 0);
    if (Number(r.gm_fbo || 0) > bld.fboPassesMax) bld.fboPassesMax = Number(r.gm_fbo || 0);
    if (deviceId) bld.devSet.add(deviceId);
    bld.skipBreakdown.cpuJs += sbCpu;
    bld.skipBreakdown.shaderCompile += sbShader;
    bld.skipBreakdown.fboAlloc += sbFbo;
    bld.skipBreakdown.gpuBackpressure += sbGpu;
    bld.skipBreakdown.inputCadence += sbCad;
    bld.skipBreakdown.displayExternal += sbDisp;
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
        gpuMsP95: 0, gpuMsMax: 0, gpuQueueMsMax: 0, gpuInFlightMax: 0, fboPassesMax: 0, drawCallsMax: 0,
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
    if (Number(r.gm_p95 || 0) > cb.gpuMsP95) cb.gpuMsP95 = Number(r.gm_p95 || 0);
    if (Number(r.gm_max || 0) > cb.gpuMsMax) cb.gpuMsMax = Number(r.gm_max || 0);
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
          gpuMsP50Sum: 0, gpuMsP50Cnt: 0, gpuMsP95: 0, gpuMsMax: 0,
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
      if (Number(r.gm_p95 || 0) > g.gpuMsP95) g.gpuMsP95 = Number(r.gm_p95 || 0);
      if (Number(r.gm_max || 0) > g.gpuMsMax) g.gpuMsMax = Number(r.gm_max || 0);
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
        `SELECT 'cause' AS kind, m.ckey, j.key AS k, SUM(COALESCE(CAST(j.value AS REAL), 0)) AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(m.causes_json) j
          WHERE LENGTH(COALESCE(m.causes_json, '')) > 2 AND json_valid(m.causes_json)
          GROUP BY m.ckey, j.key`,
        `SELECT DISTINCT 'note' AS kind, m.ckey, CAST(j.value AS TEXT) AS k, 0 AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(m.slow_notes_json) j
          WHERE LENGTH(COALESCE(m.slow_notes_json, '')) > 2 AND json_valid(m.slow_notes_json)
            AND j.value IS NOT NULL AND CAST(j.value AS TEXT) != ''`,
      ];
      if (hasAnyPops) {
        branches.push(`SELECT 'pop' AS kind, m.ckey, json_extract(j.value, '$.kind') AS k, COUNT(*) AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(m.pop_events_json) j
          WHERE LENGTH(COALESCE(m.pop_events_json, '')) > 2 AND json_valid(m.pop_events_json)
            AND json_extract(j.value, '$.kind') IS NOT NULL
          GROUP BY m.ckey, k`);
      }
      if (hasAnyAnoms) {
        branches.push(`SELECT 'anom' AS kind, m.ckey, json_extract(j.value, '$.kind') AS k, COUNT(*) AS v1, 0 AS v2, 0 AS cnt
          FROM matched m, json_each(m.anomalies_json) j
          WHERE LENGTH(COALESCE(m.anomalies_json, '')) > 2 AND json_valid(m.anomalies_json)
            AND json_extract(j.value, '$.kind') IS NOT NULL
          GROUP BY m.ckey, k`);
      }
      const sql = `
        WITH matched AS MATERIALIZED (
          SELECT
            ${ckeyExpr} AS ckey,
            e.causes_json, e.top_stages_json, e.pop_events_json, e.anomalies_json, e.slow_notes_json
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

  // Global anomalyKinds: ONLY runs when totalAnomalies > 0 || anomalyEpisodes > 0
  const fetchAnomKinds = async () => {
    if (kpiAcc.totalAnomalies <= 0 && kpiAcc.anomalyEpisodes <= 0) return {};
    const anomWhere = andWhere(whereSql, "LENGTH(COALESCE(e.anomalies_json, '')) > 2 AND json_valid(e.anomalies_json)");
    const sql = `
      SELECT json_extract(j.value, '$.kind') AS kind, COUNT(*) AS cnt
      FROM episodes e, json_each(e.anomalies_json) j
      ${anomWhere}
        AND json_extract(j.value, '$.kind') IS NOT NULL
      GROUP BY 1
    `;
    const res = await db.prepare(sql).bind(...whereParams).all();
    const map = {};
    for (const r of res?.results || []) {
      if (r.kind) map[r.kind] = Number(r.cnt || 0);
    }
    return map;
  };

  const totalEpisodes = kpiAcc.episodes;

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

  const [comboDetRows, anomalyKinds, sessionStepRows, timelineRows] = await Promise.all([
    fetchComboDetails(),
    fetchAnomKinds(),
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
  const skipBreakdown = { ...kpiSb };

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
      causes: det.causes,
      skipBreakdown: { ...obj.skipBreakdown },
      gpuMsP95: round2(obj.gpuMsP95 || 0),
      gpuMsMax: round2(obj.gpuMsMax || 0),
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
        gpuMsP50: obj.gpuMsP50Cnt > 0 ? round2(obj.gpuMsP50Sum / obj.gpuMsP50Cnt) : 0,
        gpuMsP95: round2(obj.gpuMsP95),
        gpuMsMax: round2(obj.gpuMsMax),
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
      frames: obj.frames,
      totalAnomalies: obj.totalAnomalies,
      skipRatePer1kFrames: obj.frames > 0 ? round2((obj.skips * 1000) / obj.frames) : 0,
      popRatePer1kFrames: obj.frames > 0 ? round2((obj.pops * 1000) / obj.frames) : 0,
      maxDelayMs: round2(obj.maxDelayMs),
      maxHandoverMs: round2(obj.maxHandoverMs),
      maxWorkMs: round2(obj.maxWorkMs),
      gpuMsP95Max: round2(obj.gpuMsP95Max),
      fboPassesMax: Math.round(obj.fboPassesMax),
      activeDevices: obj.devSet.size,
      skipBreakdown: { ...obj.skipBreakdown },
      firstTs: Number.isFinite(obj.firstTs) ? obj.firstTs : 0,
      lastTs: obj.lastTs,
    }));

  const emptyDeviceSlot = {
    episodes: 0, skippedEpisodes: 0, smoothEpisodes: 0, poppedEpisodes: 0,
    tierChangedEpisodes: 0, softEpisodes: 0, blurryEpisodes: 0, ghostedEpisodes: 0,
    severeGhostEpisodes: 0, anomalyEpisodes: 0, skips: 0, pops: 0, tierChanges: 0,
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

  return {
    window: filters.window,
    windowStartTs: filters.windowStartTs,
    windowEndTs: filters.windowEndTs,
    kpis: {
      interaction: interactionFromSessions(includeSessions ? sessionsRes?.results || [] : [sessionsRes]),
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
      totalSkips,
      totalPops,
      totalTierChanges: kpiAcc.tierChanges,
      totalPopReadbacks: kpiAcc.popReadbacks,
      totalAnomalies: kpiAcc.totalAnomalies,
      totalBlankFrames: kpiAcc.totalBlankFrames,
      fluidEpisodes,
      fluidWithReadbacks,
      maxPopScore: round2(kpiAcc.maxPopScore),
      maxGhostScore: round3(kpiAcc.maxGhostScore),
      maxGhostStepPx: round2(kpiAcc.maxGhostStepPx),
      worstPpt: kpiAcc.worstPpt !== null ? round2(kpiAcc.worstPpt) : null,
      worstCenterBlurRatio: kpiAcc.worstCenterBlurRatio !== null ? round3(kpiAcc.worstCenterBlurRatio) : null,
      anomalyKinds,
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

export async function querySwipesFromDb(db, filters, options = {}) {
  const includePage = options.includePage !== false;
  const includeRecent = options.includeRecent !== false;
  const includeArchetypes = !!options.includeArchetypes;
  const recentLimit = clampInt(options.recentLimit ?? Math.min(filters.limit || 50, 100), 1, 200, 50);
  const maxTemplates = clampInt(options.maxTemplates ?? 12, 1, 32, 12);
  const maxCombos = clampInt(options.maxCombos ?? 15, 1, 25, 15);
  const comboFetchLimit = Math.max(15, maxCombos);

  const whereSql = filters.whereSql || '';
  const whereParams = filters.whereParams || [];
  const sortParam = filters.sort || 'ts';
  const sortSql = filters.sortSql || 'ts DESC, id DESC';
  const pageLimit = Number(filters.limit || 50);
  const pageOffset = Number(filters.offset || 0);

  const [devRowsRes, rawRowsRes] = await Promise.all([
    options.deviceRows
      ? Promise.resolve({ results: options.deviceRows })
      : db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all(),
    db.prepare(`SELECT * FROM swipes ${whereSql} ORDER BY ts DESC, id DESC LIMIT ?`)
      .bind(...whereParams, MAX_SWIPE_ANALYTICS_ROWS)
      .all(),
  ]);

  const deviceRows = devRowsRes?.results || [];
  const deviceMap = new Map();
  for (const d of deviceRows) deviceMap.set(d.device_id, d);

  const rows = rawRowsRes?.results || [];
  const n = rows.length;
  const isCapped = n >= MAX_SWIPE_ANALYTICS_ROWS;

  let total = n;
  let pageRawRows = null;
  if (isCapped) {
    const needSeparatePage = includePage && (sortParam !== 'ts' || pageOffset + pageLimit > n);
    const [cntRes, sepPageRes] = await Promise.all([
      filters.restSql !== undefined
        ? countRows(db, 'swipes', filters, filters.windowEndTs ?? Date.now()).then((cnt) => ({ cnt }))
        : db.prepare(`SELECT COUNT(*) AS cnt FROM swipes ${whereSql}`).bind(...whereParams).first(),
      needSeparatePage
        ? db.prepare(`SELECT * FROM swipes ${whereSql} ORDER BY ${sortSql} LIMIT ? OFFSET ?`)
            .bind(...whereParams, pageLimit, pageOffset)
            .all()
        : Promise.resolve(null),
    ]);
    total = Number(cntRes?.cnt ?? n);
    if (sepPageRes) pageRawRows = sepPageRes.results || [];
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
        swipes: 0, flicks: 0, surrogateSwipes: 0, skips: 0, pops: 0,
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
      vMeanP50: medianFromArray(c.vMeans, 3),
      distP50: medianFromArray(c.dists, 3),
      dtP50: medianFromArray(c.dts, 0),
      dominantDir: dirs[0]?.[0] || 'diag',
      ghostMax: round3(c.ghostMax),
      handedMaxMs: round2(c.handedMaxMs),
      sampleSwipe,
    };
  });

  const report = {
    totalSwipes: n,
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
      SELECT sig, print, chart, device_id, actions_json, causes_json
      FROM episodes
      ${epWhereSql}
    ),
    base AS MATERIALIZED (
      SELECT
        COALESCE(NULLIF(ep.sig, ''), '?') || '|' || COALESCE(NULLIF(ep.print, ''), '?') || '|' ||
        COALESCE(NULLIF(ep.chart, ''), '?') || '|' || COALESCE(NULLIF(d.device_class, ''), 'unknown') AS vkey,
        ep.actions_json,
        ep.causes_json
      FROM ep
      LEFT JOIN devices d ON d.device_id = ep.device_id
    )
    SELECT 'act' AS kind, b.vkey, CAST(j.value AS TEXT) AS k, COUNT(*) AS val
    FROM base b, json_each(b.actions_json) j
    WHERE LENGTH(COALESCE(b.actions_json, '')) > 2 AND json_valid(b.actions_json)
      AND j.value IS NOT NULL AND CAST(j.value AS TEXT) != ''
    GROUP BY b.vkey, k
    UNION ALL
    SELECT 'cause' AS kind, b.vkey, j.key AS k, SUM(COALESCE(CAST(j.value AS REAL), 0)) AS val
    FROM base b, json_each(b.causes_json) j
    WHERE LENGTH(COALESCE(b.causes_json, '')) > 2 AND json_valid(b.causes_json)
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
      causes: causeMap.get(key) || {},
      lastTs: Number(r.lastTs || 0),
    };
  });
  return { totalSkips, byView };
}

// ---------- Agent Report Top-Episode Selection SQL Pushdown ----------

export async function queryAgentTopEpisodesFromDb(db, filters, { topN = 10, recentN = 10, markdownOnly = false } = {}) {
  const whereSql = filters.whereSql || '';
  const whereParams = filters.whereParams || [];

  if (markdownOnly) {
    const recentSql = `
      SELECT * FROM episodes
      ${andWhere(whereSql, 'skips > 0')}
      ORDER BY ts DESC, id DESC
      LIMIT ?
    `;
    const res = await db.prepare(recentSql).bind(...whereParams, Math.min(recentN, 10)).all();
    return {
      worstRows: [],
      recentSkippedRows: res?.results || [],
      worstPoppedRows: [],
      worstGhostRows: [],
      recentAnomalyRows: [],
      recentIssueRows: [],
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
      SELECT id, ts, skips, pops, tier_changes, fid_worst_grade, ghost_max, ghost_step_px, anomaly_count, blank_frames
      FROM episodes e
      ${whereSql}
    )
    SELECT 'worstGhost' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ghost_max DESC, ghost_step_px DESC, ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(ghost_max, 0) >= 0.40
      ORDER BY ghost_max DESC, ghost_step_px DESC, ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentAnomaly' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0
      ORDER BY ts DESC, id DESC LIMIT ?
    )
    UNION ALL
    SELECT 'recentIssue' AS bucket, id, ord FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts DESC, id DESC) AS ord
      FROM base WHERE skips > 0 OR COALESCE(pops, 0) > 0 OR COALESCE(tier_changes, 0) > 0
        OR fid_worst_grade IN ('soft', 'blurry')
        OR COALESCE(ghost_max, 0) >= 0.40 OR COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0
      ORDER BY ts DESC, id DESC LIMIT ?
    )
  `;

  const [p1, p2] = await Promise.all([
    db.prepare(idsPart1Sql).bind(...whereParams, topN, recentN, topN).all(),
    db.prepare(idsPart2Sql).bind(...whereParams, topN, recentN, recentN).all(),
  ]);

  const buckets = {
    worst: [],
    recentSkipped: [],
    worstPopped: [],
    worstGhost: [],
    recentAnomaly: [],
    recentIssue: [],
  };
  const allIds = new Set();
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
    recentIssueRows: resolveList(buckets.recentIssue),
  };
}
