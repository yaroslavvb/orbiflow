// stats-episodes.js — episode row decoding, repro URL/step formatting, and query filters.

import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  WINDOW_MS,
  clampInt,
  clampNum,
  round1,
  round2,
  round3,
  safeJsonParse,
  sanitizeHash,
  sanitizeStr,
} from './stats-ingest.js';
import { lookupApproxLocation } from './stats-geo.js';

export const GH_BASE_CUT = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html';
export const GH_BASE_SIMPLE = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-simple.html';
export const SPACESHEEP_BASE = 'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen';

// Orbiflow: the Fenchel–Nielsen page in a repository of its own since Fri 11 Dec 2026. His word that day: "the
// telemetry links to the old Fenchel–Nielsen page that should be linking to the Orbiflow page", and then "Yes,
// [Orbiflow reports as] a page of its own, so the collector can link to it." It sends `app: 'orbiflow'`.
export const GH_BASE_ORBIFLOW = 'https://yaroslavvb.github.io/orbiflow/';
export const SPACESHEEP_BASE_ORBIFLOW = 'https://spacesheep.dev/@yaroslavvb/orbiflow';
// (Orbiflow's first builds, of that day, still sent `app: 'cut'`. From its Spacesheep space they can be told all
//  the same, by the space's own origin; from GitHub Pages they cannot, and stay with the old page.)
export const ORBIFLOW_SPACE_ORIGIN = 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app';

/** Which page sent an episode: 'orbiflow', 'simple', or 'cut' (the Fenchel–Nielsen page of animated-groups-fable). */
export function pageOf({ app = '', origin = '' } = {}) {
  const a = String(app || '').trim().toLowerCase();
  if (a === 'orbiflow') return 'orbiflow';
  if (String(origin || '').trim().toLowerCase() === ORBIFLOW_SPACE_ORIGIN) return 'orbiflow';
  return a === 'simple' ? 'simple' : 'cut';
}

/** The command that replays an episode, in the repository of the page that sent it. */
export function reproCliFor(page, id) {
  return page === 'orbiflow'
    ? `node tools/repro-episode.mjs ${id}`
    : `node standalone/fenchel-nielsen/tools/repro-episode.mjs ${id}`;
}

/** The repository a replay command is run in. */
export function reproRepoFor(page) {
  return page === 'orbiflow' ? 'yaroslavvb/orbiflow' : 'yaroslavvb/animated-groups-fable';
}

export function buildReproUrls({ id, startUrlHash, app, origin = '' }) {
  const page = pageOf({ app, origin });
  const ghBase = page === 'orbiflow' ? GH_BASE_ORBIFLOW : page === 'simple' ? GH_BASE_SIMPLE : GH_BASE_CUT;
  const ssBase = page === 'orbiflow' ? SPACESHEEP_BASE_ORBIFLOW : SPACESHEEP_BASE;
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

export const COMPACT_EPISODE_SELECT = `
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
  CASE WHEN LENGTH(COALESCE(diagnostics_json, '')) > 2 AND diagnostics_json LIKE '%gpuMetrics%' AND json_valid(diagnostics_json)
       THEN json_extract(diagnostics_json, '$.gpuMetrics') ELSE NULL END AS gpu_metrics_json,
  CASE WHEN LENGTH(COALESCE(diagnostics_json, '')) > 2 AND diagnostics_json LIKE '%"ui"%' AND json_valid(diagnostics_json)
       THEN json_extract(diagnostics_json, '$.ui') ELSE NULL END AS ui_json,
  ghost_max, ghost_grade, ghost_step_px, ghost_copies, mprt_blur_px, scroll_vel_px, shutter_covered_pct,
  img_sharpness, center_sharpness, edge_sharpness, center_blur_ratio, luma_mean, luma_std, flat_frac, white_frac, black_frac, seam_score, blank_frames,
  view_switch_ms, anomaly_count,
  CASE WHEN LENGTH(COALESCE(device_json, '')) > 2 AND device_json LIKE '%"ip"%' AND json_valid(device_json)
       THEN COALESCE(json_extract(device_json, '$.ip'), '') ELSE '' END AS client_ip,
  CASE WHEN LENGTH(COALESCE(device_json, '')) > 2 AND device_json LIKE '%"loc"%' AND json_valid(device_json)
       THEN COALESCE(json_extract(device_json, '$.loc'), '') ELSE '' END AS client_loc
`;

export function rowToEpisode(row, deviceMap = null, { compact = false, geoMap = null } = {}) {
  const devRow = deviceMap && row.device_id ? deviceMap.get(row.device_id) : null;
  const parsedDev = compact ? {} : safeJsonParse(row.device_json, {});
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
  const vp = (devRow && devRow.vp) || parsedDev.vp || '';
  const dpr = Number((devRow && devRow.dpr) ?? parsedDev.dpr ?? 1) || 1;
  const deviceClass = (devRow && devRow.device_class) || parsedDev.deviceClass || 'desktop';
  const clientIp = row.client_ip || parsedDev.ip || '';
  const clientLocation = row.client_loc || parsedDev.loc || lookupApproxLocation(geoMap, clientIp) || '';
  const startUrlHash = sanitizeHash(row.start_url_hash || row.url_hash || '', 1024);
  const urlHash = sanitizeHash(row.url_hash || row.start_url_hash || '', 1024);
  const handoverMaxMs = round2(row.handover_max_ms || 0);

  const parsedFidelity = compact ? {} : safeJsonParse(row.fidelity_json, {});
  const parsedDiag = compact ? {} : safeJsonParse(row.diagnostics_json, {});
  const gpuMetrics = compact
    ? (row.gpu_metrics_json ? safeJsonParse(row.gpu_metrics_json, null) : null)
    : (parsedDiag.gpuMetrics || null);
  const uiState = compact
    ? (row.ui_json ? safeJsonParse(row.ui_json, null) : null)
    : (parsedDiag.ui || null);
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
    app: row.app || 'cut',
    page: pageOf({ app: row.app, origin: row.origin }),
    buildId: row.build_id || '',
    markFace: row.mark_face || '',
    pacerDiv: Number(row.pacer_div || parsedDiag.pacerDiv || 1),
    drawHz: Number(row.draw_hz || parsedDiag.drawHz || 60),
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
    causes: safeJsonParse(row.causes_json, {}),
  };

  if (compact) return base;

  return {
    ...base,
    tierEvents,
    popEvents,
    nearMissPops,
    fidelity: parsedFidelity,
    diagnostics: parsedDiag,
    skipBreakdown: parsedDiag.skipBreakdown || null,
    slowNotes: safeJsonParse(row.slow_notes_json, []),
    topStages: safeJsonParse(row.top_stages_json, []),
    skipEvents: safeJsonParse(row.skip_events_json, []),
    trace: safeJsonParse(row.trace_json, []),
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
    (page === 'orbiflow' ? `Open Orbiflow (${GH_BASE_ORBIFLOW})` : `Open fenchel-nielsen-${page === 'simple' ? 'simple' : 'cut'}.html`) +
    (ep.startUrlHash ? ` at #${ep.startUrlHash}` : '') +
    (viewParts.length ? ` (${viewParts.join(', ')})` : '')
  );
  steps.push(
    `Device: ${ep.deviceLabel} [${ep.deviceClass}, ${ep.os}/${ep.browser}` +
    (ep.vp ? `, ${ep.vp} @${ep.dpr}x` : '') +
    (ep.gpu ? `, GPU: ${ep.gpu}` : '') + ']'
  );

  if (Array.isArray(ep.trace) && ep.trace.length > 0) {
    for (const s of ep.trace) {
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
        const wMeta = [
          s.kind ? s.kind : '',
          s.routed ? `routed=${s.routed}` : '',
          s.from !== undefined && s.to !== undefined ? `zoom ${s.from}->${s.to}` : '',
          s.firstFrameMs !== undefined ? `1stFr=${s.firstFrameMs}ms` : '',
          s.events !== undefined ? `${s.events} ev` : '',
          s.maxGapMs !== undefined ? `maxGap=${s.maxGapMs}ms` : '',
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
  const drawHzVal = Number(ep.drawHz || 60);
  const pacerDivVal = Number(ep.pacerDiv || 1);
  steps.push(
    `Result: ${ep.skips} skip(s) across ${ep.frames} frames (${ep.fps} fps / ${drawHzVal} drawHz @ ${ep.hz} Hz, div${pacerDivVal}; ` +
    `handover max ${ep.handoverMaxMs} ms, work max ${ep.frameWorkMaxMs} ms, worst interval ${ep.intervalWorstMs} ms` +
    (ep.maxShownLateMs > 0 ? `, shown late max ${ep.maxShownLateMs} ms` : '') +
    (popDetails.length ? `; ${popDetails.join(', ')}` : '') + ')'
  );
  return steps;
}

export function formatEpisodeMarkdown(ep) {
  const iso = new Date(ep.ts).toISOString();
  const startIso = ep.episodeStartTs ? new Date(ep.episodeStartTs).toISOString() : '';
  const tierLabel = ep.tierMin !== ep.tierMax ? `T${ep.tierMin}->T${ep.tierMax} (end ${ep.tier})` : `${ep.tier}`;
  const lines = [
    `# Episode #${ep.id} — ${ep.sig || '?'} / ${ep.print || '?'} / ${ep.chart || '?'} (${ep.skips} skip${ep.skips === 1 ? '' : 's'}${ep.pops > 0 ? `, ${ep.pops} pop${ep.pops === 1 ? '' : 's'}` : ''})`,
    '',
    `- **Timestamp:** ${startIso ? `${startIso} → ` : ''}${iso} (duration ${ep.durationMs} ms, reason: \`${ep.reason}\`${ep.buildId ? `, build \`${ep.buildId}\`` : ''})`,
    `- **Device:** ${ep.deviceLabel} (\`${ep.deviceId}\`, ${ep.deviceClass}, ${ep.os} / ${ep.browser}, ${ep.vp || '?'} @${ep.dpr}x)`,
    `- **GPU:** ${ep.gpu || 'unknown'}`,
    `- **Host / App:** ${ep.host} / \`${ep.app}\` (session \`${ep.sessionId || '-'}\`)`,
    `- **View:** sig=\`${ep.sig || '-'}\`, kind=\`${ep.kind || '-'}\`, print=\`${ep.print || '-'}\`, chart=\`${ep.chart || '-'}\`, mode=\`${ep.mode || '-'}\`, jetsLook=\`${ep.jetsLook || '-'}\`, zoom=${ep.zoom}, tier=${tierLabel}, toy=${ep.toy ? 1 : 0}, decomposing=${ep.decomposing ? 1 : 0}, playing=${ep.playing ? 1 : 0}`,
    ...(ep.markFace ? [`- **Top Bar:** \`${ep.markFace}\``] : []),
    ...(ep.diagnostics?.ui ? [`- **UI Context:** ${Object.entries(ep.diagnostics.ui).map(([k, v]) => `${k}=\`${v}\``).join(', ')}`] : []),
    ...(ep.diagnostics?.prevView ? [`- **Came From:** ${Object.entries(ep.diagnostics.prevView).map(([k, v]) => `${k}=\`${v}\``).join(', ')}`] : []),
    ...(ep.diagnostics?.zoomRange ? [`- **Zoom Range:** start=${ep.diagnostics.zoomRange.start}, min=${ep.diagnostics.zoomRange.min}, max=${ep.diagnostics.zoomRange.max}, end=${ep.diagnostics.zoomRange.end}`] : []),
    ...(ep.diagnostics?.play ? [`- **Play Trajectory:** ${Object.entries(ep.diagnostics.play).map(([k, v]) => `${k}=${v}`).join(', ')}`] : []),
    ...(ep.diagnostics?.lastPaint ? [`- **Last Paint:** ${Object.entries(ep.diagnostics.lastPaint).map(([k, v]) => `${k}=${v}`).join(', ')}`] : []),
    ...(ep.diagnostics?.firstInteractionMs !== undefined ? [`- **First Interaction:** ${ep.diagnostics.firstInteractionMs} ms`] : []),
    ...(ep.diagnostics?.tabReturnMs !== undefined ? [`- **Tab Return:** ${ep.diagnostics.tabReturnMs} ms`] : []),
    ...(ep.diagnostics?.surface ? [`- **Surface 3D Mesh:** ${Object.entries(ep.diagnostics.surface).map(([k, v]) => `${k}=${v}`).join(', ')}`] : []),
    ...(ep.diagnostics?.jsErrorMsgs?.length ? [`- **JS Errors:** ${ep.diagnostics.jsErrorMsgs.map((m) => `\`${m}\``).join('; ')}`] : []),
    `- **Actions:** primary=\`${ep.primaryAction || '-'}\`, all=[${(ep.actions || []).join(', ')}]`,
    '',
    '## Fidelity, Pops & Quality',
    '',
    `- **Visual Pops:** **${ep.pops || 0}** (maxScore=${ep.maxPopScore || 0}, readbacks=${ep.popReadbacks || 0}, session total=${ep.totalPops || 0})`,
    `- **Sharpness / Buffers:** grade=\`${ep.fidGrade || '-'}\` (worst \`${ep.fidWorstGrade || '-'}\`), ppt=${ep.fidPpt ?? '-'} (worst ${ep.fidWorstPpt ?? '-'}${ep.simPpt ? `, simPpt=${ep.simPpt}` : ''}), sim/dye=${ep.simRes || '-'}/${ep.dyeRes || '-'}, canvas=${ep.canvasPx || '-'}, drs=${ep.drsScale ?? 1}, child=${ep.childActive ? 'on' : 'off'}, filter=${ep.displayFilter || '-'}, bloom=${ep.bloomLevels || 0}`,
    `- **Scroll Ghosting (Watson):** score=${ep.ghostMax ?? 0} (\`${ep.ghostGrade || 'none'}\`), step=${ep.ghostStepPx ?? 0}px, copies=${ep.ghostCopies ?? 1}x, MPRT=${ep.mprtBlurPx ?? 0}px, vel=${ep.scrollVelPx ?? 0}px/s, shutter=${ep.shutterCoveredPct ?? 100}%`,
    `- **Empirical Quality / Anomalies:** imgSharp=${ep.imgSharpness ?? 0}, centerBlurRatio=${ep.centerBlurRatio ?? 1} (c=${ep.centerSharpness ?? 0}/e=${ep.edgeSharpness ?? 0}), luma=${ep.lumaMean ?? 0}±${ep.lumaStd ?? 0}, white=${ep.whiteFrac ?? 0}, black=${ep.blackFrac ?? 0}, seam=${ep.seamScore ?? 0}, blanks=${ep.blankFrames || 0}, viewSwitch=${ep.viewSwitchMs || 0}ms, **anomalies=${ep.anomalyCount || 0}**${ep.anomalies?.length ? ' [' + ep.anomalies.map((a) => `+${a.tRelMs}ms ${a.kind}`).join(', ') + ']' : ''}`,
    `- **Tier / Quality Changes:** ${ep.tierChanges || 0}${ep.tierEvents?.length ? ' — ' + ep.tierEvents.map((t) => `+${t.tRelMs}ms ${t.kind} T${t.fromTier ?? '?'}->T${t.toTier ?? '?'}${t.detail ? ` (${t.detail})` : ''}${t.reason ? ` [${t.reason}]` : ''}`).join('; ') : ''}`,
    '',
    '## Timing & Delays',
    '',
    `- **Frames / Skips:** ${ep.frames} frames, **${ep.skips} skips** (session total ${ep.totalSkips}), ${ep.fps} fps / ${ep.drawHz || 60} drawHz @ ${ep.hz} Hz (div${ep.pacerDiv || 1}, method: \`${ep.by || '-'}\`, slowFrames=${ep.slowFrames})`,
    `- **Handover:** usual ${ep.handoverUsualMs} ms, max **${ep.handoverMaxMs} ms**`,
    `- **Frame Work:** usual ${ep.frameWorkUsualMs} ms, max **${ep.frameWorkMaxMs} ms**`,
    `- **Frame Intervals:** p50=${ep.intervalP50Ms} ms, p95=${ep.intervalP95Ms} ms, p99=${ep.intervalP99Ms} ms, worst=**${ep.intervalWorstMs} ms**`,
    `- **Android Shown Latency:** usual ${ep.shownLatencyMs} ms, max late **${ep.maxShownLateMs} ms**`,
    `- **Causes:** ${Object.keys(ep.causes || {}).length ? Object.entries(ep.causes).map(([k, v]) => `\`${k}\`: ${v}`).join(', ') : 'none'}`,
    ...(ep.skipBreakdown ? [`- **Skip Breakdown:** ${Object.entries(ep.skipBreakdown).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}`] : []),
    ...(ep.gpuMetrics ? [`- **GPU Metrics:**${ep.gpuMetrics.source ? ` source=\`${ep.gpuMetrics.source}\`,` : ''} gpuMs p50=${ep.gpuMetrics.gpuMsP50} / p95=${ep.gpuMetrics.gpuMsP95} / max=${ep.gpuMetrics.gpuMsMax} ms${(ep.gpuMetrics.gpuQueueMsMax > 0 || ep.gpuMetrics.gpuInFlightMax > 0) ? `, queueMax=${ep.gpuMetrics.gpuQueueMsMax || 0} ms (${ep.gpuMetrics.gpuInFlightMax || 0}f)` : ''}, fboMax=${ep.gpuMetrics.fboPassesMax}, drawsMax=${ep.gpuMetrics.drawCallsMax}, res=${ep.gpuMetrics.renderW}x${ep.gpuMetrics.renderH}, compiles=${ep.gpuMetrics.compilesInEpisode}, fboAllocs=${ep.gpuMetrics.fboAllocsInEpisode}`] : []),
    `- **Slow Notes / Culprits:** ${(ep.slowNotes || []).length ? ep.slowNotes.join('; ') : 'none'}`,
  ];

  if (ep.popEvents && ep.popEvents.length) {
    lines.push('', '## Pop Events', '', '| +ms | Kind | Score | Thresh | dL / dHF / dFine | Speed | ppt |', '|---:|---|---:|---:|---|---:|---:|');
    for (const p of ep.popEvents) {
      lines.push(`| +${p.tRelMs} | \`${p.kind}\` | ${p.score} | ${p.thresh} | ${p.dL} / ${p.dHF} / ${p.dFine} | ${p.speedPx} px | ${p.ppt ?? '-'} |`);
    }
  }
  if (ep.nearMissPops && ep.nearMissPops.length) {
    lines.push('', '## Near-Miss / Suppressed Pops', '', '| +ms | Kind | Score | Thresh | Reason | dL / dHF / dFine |', '|---:|---|---:|---:|---|---|');
    for (const n of ep.nearMissPops) {
      lines.push(`| +${n.tRelMs} | \`${n.kind}\` | ${n.score} | ${n.thresh} | \`${n.reason || (n.suppressed ? 'suppressed' : 'below')}\` | ${n.dL} / ${n.dHF} / ${n.dFine} |`);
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
  const host = sanitizeStr(searchParams.get('host') || 'all', 80).toLowerCase();
  const app = sanitizeStr(searchParams.get('app') || 'all', 32).toLowerCase();
  const sig = sanitizeStr(searchParams.get('sig') || '', 64);
  const print = sanitizeStr(searchParams.get('print') || '', 64);
  const chart = sanitizeStr(searchParams.get('chart') || '', 64);
  const action = sanitizeStr(searchParams.get('action') || '', 64);
  const buildId = sanitizeStr(searchParams.get('buildId') || '', 48);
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

  const range = tightestRange([windowStartTs, aroundFrom, bucketFrom], [bucketTo, aroundTo !== null ? aroundTo + EPISODE_SPAN_MAX_MS : null]);
  if (range.from !== null) pushAll('ts >= ?', range.from);
  if (range.to !== null) pushAll('ts < ?', range.to);
  const rangeClauses = clauses.length, rangeParams = params.length;          // (what follows does not speak of the range)
  if (aroundTo !== null) pushAll('COALESCE(NULLIF(episode_start_ts, 0), ts - duration_ms) <= ?', aroundTo);
  if (host && host !== 'all') pushAll('host = ?', host);
  if (app && app !== 'all') pushAll('app = ?', app);
  if (sig) pushAll('sig = ?', sig);
  if (print) pushAll('print = ?', print);
  if (chart) pushAll('chart = ?', chart);
  if (hz === '60') {
    pushAll('COALESCE(hz, 60) BETWEEN 50 AND 70');
  } else if (hz === '120') {
    pushAll('COALESCE(hz, 60) BETWEEN 110 AND 130');
  } else if (hz === 'other') {
    pushAll('COALESCE(hz, 60) > 0 AND NOT (COALESCE(hz, 60) BETWEEN 50 AND 70) AND NOT (COALESCE(hz, 60) BETWEEN 110 AND 130)');
  } else if (hz) {
    pushAll('COALESCE(hz, 60) = ?', Number(hz));
  }
  if (session) pushAll('session_id = ?', session);
  if (onlySkips) pushAll('skips > 0');
  if (onlyPops) pushAll('COALESCE(pops, 0) > 0');
  if (onlyTierChanges) pushAll('COALESCE(tier_changes, 0) > 0');
  if (onlyBlurry) pushAll("(fid_worst_grade IN ('soft', 'blurry') OR fid_grade IN ('soft', 'blurry'))");
  if (onlyGhosting) pushAll('COALESCE(ghost_max, 0) >= 0.40');
  if (onlyAnomalies) pushAll('(COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0)');
  if (onlyIssues) pushAll("(skips > 0 OR COALESCE(pops, 0) > 0 OR COALESCE(tier_changes, 0) > 0 OR fid_worst_grade IN ('soft', 'blurry') OR COALESCE(ghost_max, 0) >= 0.40 OR COALESCE(anomaly_count, 0) > 0 OR COALESCE(blank_frames, 0) > 0)");
  if (action) {
    pushAll(
      `(primary_action = ? OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(actions_json) THEN actions_json ELSE '[]' END) WHERE value = ?))`,
      action,
      action
    );
  }
  if (buildId) {
    clauses.push('build_id = ?');
    params.push(buildId);
    noDeviceClauses.push('build_id = ?');
    noDeviceParams.push(buildId);
  }
  if (device) {
    clauses.push('device_id = ?');
    params.push(device);
    noBuildClauses.push('device_id = ?');
    noBuildParams.push(device);
  }

  const compact = searchParams.get('compact') === '1' || searchParams.get('fields') === 'compact';
  const rawComboLimit = searchParams.get('comboLimit');
  const comboLimit = rawComboLimit !== null && rawComboLimit !== ''
    ? clampInt(rawComboLimit, 1, 500, 40)
    : 40;

  return {
    window: windowKey,
    windowStartTs,
    windowEndTs: now,
    device,
    host,
    app,
    sig,
    print,
    chart,
    action,
    buildId,
    hz,
    session,
    onlySkips,
    onlyPops,
    onlyTierChanges,
    onlyBlurry,
    onlyGhosting,
    onlyAnomalies,
    onlyIssues,
    bucketFrom,
    bucketTo,
    aroundTs,
    aroundPadSec,
    aroundFrom,
    aroundTo,
    sort: sortParam,
    sortSql,
    limit,
    offset,
    compact,
    comboLimit,
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    whereParams: params,
    rangeFrom: range.from,
    rangeTo: range.to,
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
