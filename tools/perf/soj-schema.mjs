// soj-schema.mjs — Unified `orbiflow-soj-eval/v1` normalizer & compact summarizer across all Orbiflow perf runners.
//
// Normalizes heterogeneous outputs from:
//   - eval-fleet.mjs (`orbiflow-eval-fleet/v2`)
//   - stepped-cost.mjs (`orbiflow-stepped-cost/v1`)
//   - bench-desktop.mjs (`meta.runner === 'bench-desktop'`)
//   - bench-android.mjs (`meta.runner === 'bench-android'`)
//   - sync-android.mjs (single run or --suite array/summary)
//   - bench-ios.mjs (`orbiflow-bench-ios/v2`)
//   - bench-safari.mjs (`orbiflow-bench-safari/v1`)
//   - orbiflow-soj-eval/v1 (idempotent merge)
//
// Every normalized payload is privacy-scrubbed via privacy.mjs (zero serials, UDIDs, private hostnames,
// LAN/tailnet IPs, or local home paths) and includes compact summary helpers to keep agent token usage tiny.

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { scrubObject, scrubText } from './privacy.mjs';

export const SOJ_EVAL_SCHEMA = 'orbiflow-soj-eval/v1';
export const SOJ_SUMMARY_SCHEMA = 'orbiflow-soj-summary/v1';

const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const round3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const numOrNull = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

function safeGit(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

/** Extract `__ORBIFLOW_BUILD__` and sha256 directly from an HTML bundle string or file (zero browser launch). */
export function extractBuildInfo({ htmlPath = null, htmlText = null, repoRoot = null } = {}) {
  let buf = null;
  if (typeof htmlText === 'string') {
    buf = Buffer.from(htmlText, 'utf8');
  } else if (htmlPath && fs.existsSync(path.resolve(htmlPath))) {
    buf = fs.readFileSync(path.resolve(htmlPath));
  }
  let buildId = null;
  let htmlSha256 = null;
  if (buf) {
    htmlSha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const txt = buf.toString('utf8');
    const m = /__ORBIFLOW_BUILD__\s*=\s*["']([0-9a-fA-F]{6,40})["']/.exec(txt)
      || /__FN_BUILD__\s*=\s*["']([0-9a-fA-F]{6,40})["']/.exec(txt);
    if (m) buildId = m[1];
  }
  const repoCommit = repoRoot ? safeGit(['rev-parse', '--short', 'HEAD'], repoRoot) : null;
  const artifactCommit = repoRoot ? safeGit(['log', '-n', '1', '--format=%h', '--', 'docs/index.html'], repoRoot) : null;
  return {
    repoCommit,
    artifactCommit,
    buildId,
    htmlSha256,
  };
}

/** Detect which Orbiflow perf runner produced a JSON payload. */
export function detectRunnerFormat(payload) {
  if (!payload || typeof payload !== 'object') return 'unknown';
  if (Array.isArray(payload)) {
    if (payload.length && (payload[0]?.panelHz !== undefined || payload[0]?.compared !== undefined)) return 'sync-android';
    return 'unknown';
  }
  const sch = String(payload.schema || '');
  if (sch === SOJ_EVAL_SCHEMA) return 'soj-eval';
  if (sch === 'orbiflow-eval-fleet/v2' || sch === 'orbiflow-eval-fleet/v1') return 'eval-fleet';
  if (sch === 'orbiflow-stepped-cost/v1' || sch === 'fn-stepped-cost/v1') return 'stepped-cost';
  if (/^(orbiflow|fn)-bench-safari\/v\d+$/.test(sch)) return 'bench-safari';
  if (/^(orbiflow|fn)-bench-ios\/v\d+$/.test(sch)) return 'bench-ios';
  const runner = String(payload.meta?.runner || '');
  if (runner === 'bench-desktop') return 'bench-desktop';
  if (runner === 'bench-android') return 'bench-android';
  if (runner === 'bench-ios') return 'bench-ios';
  if (runner === 'bench-safari') return 'bench-safari';
  if (payload.panelHz !== undefined || (payload.compared !== undefined && payload.skips !== undefined)) return 'sync-android';
  if (Array.isArray(payload.runs) && payload.runs[0]?.panelHz !== undefined) return 'sync-android';
  if (Array.isArray(payload.results) && payload.totals && payload.deviceLabel !== undefined) return 'eval-fleet';
  if (Array.isArray(payload.summaries) && Array.isArray(payload.runs)) return 'stepped-cost';
  return 'unknown';
}

function topStagesFromMap(stages, limit = 4) {
  if (!stages || typeof stages !== 'object') return [];
  if (Array.isArray(stages)) {
    return stages.slice(0, limit).map((s) => ({
      name: String(s.name || ''),
      meanMs: round2(numOrNull(s.meanMs ?? s.mean) ?? 0),
      p95Ms: round2(numOrNull(s.p95Ms ?? s.p95) ?? 0),
      maxMs: round2(numOrNull(s.maxMs ?? s.max) ?? 0),
    }));
  }
  return Object.entries(stages)
    .filter(([, v]) => v && typeof v === 'object' && (numOrNull(v.p95 ?? v.mean ?? v.max) ?? 0) > 0.01)
    .map(([name, v]) => ({
      name,
      meanMs: round2(numOrNull(v.mean) ?? 0),
      p95Ms: round2(numOrNull(v.p95) ?? 0),
      maxMs: round2(numOrNull(v.max) ?? 0),
    }))
    .sort((a, b) => (b.p95Ms ?? 0) - (a.p95Ms ?? 0) || (b.meanMs ?? 0) - (a.meanMs ?? 0))
    .slice(0, limit);
}

function normalizeScenarioRow(base) {
  const frames = Math.max(0, Math.round(numOrNull(base.frames) ?? 0));
  const rawSkips = numOrNull(base.skips);
  const skips = rawSkips !== null ? Math.max(0, Math.round(rawSkips)) : null;
  const skipPct = numOrNull(base.skipPct) !== null
    ? round2(Number(base.skipPct))
    : (skips !== null && frames > 0 ? round2((100 * skips) / frames) : null);
  const errors = Array.isArray(base.errors) ? base.errors.filter(Boolean).map((e) => scrubText(String(e))) : [];
  const ok = base.ok !== undefined ? Boolean(base.ok) : errors.length === 0;
  return {
    id: String(base.id || 'unknown'),
    suite: String(base.suite || 'default'),
    browser: String(base.browser || ''),
    label: String(base.label || base.id || ''),
    hash: String(base.hash || ''),
    ok,
    frames,
    skips,
    skipPct,
    sfHeld: numOrNull(base.sfHeld),
    sfLost: numOrNull(base.sfLost),
    pops: numOrNull(base.pops),
    popKinds: base.popKinds && typeof base.popKinds === 'object' ? base.popKinds : {},
    fidGrade: base.fidGrade ?? null,
    fidPpt: round3(numOrNull(base.fidPpt)),
    ghostFrames: numOrNull(base.ghostFrames),
    ghostMax: round3(numOrNull(base.ghostMax)),
    ghostGrade: base.ghostGrade ?? null,
    clockHz: round2(numOrNull(base.clockHz)),
    every: numOrNull(base.every),
    tier: numOrNull(base.tier),
    hoP50Ms: round2(numOrNull(base.hoP50Ms)),
    hoMaxMs: round2(numOrNull(base.hoMaxMs)),
    jsP50Ms: round2(numOrNull(base.jsP50Ms)),
    jsP95Ms: round2(numOrNull(base.jsP95Ms)),
    jsMaxMs: round2(numOrNull(base.jsMaxMs)),
    gpuP50Ms: round2(numOrNull(base.gpuP50Ms)),
    gpuP95Ms: round2(numOrNull(base.gpuP95Ms)),
    worstMs: round2(numOrNull(base.worstMs)),
    p99Fps: round2(numOrNull(base.p99Fps)),
    causes: base.causes && typeof base.causes === 'object' ? base.causes : {},
    topStages: Array.isArray(base.topStages) ? base.topStages : [],
    syncFace: String(base.syncFace || ''),
    errors,
  };
}

function normalizeEvalFleet(data, suiteOverride) {
  const browser = data.browser || 'Chrome';
  const rows = (data.results || []).map((r) => normalizeScenarioRow({
    id: r.id,
    suite: suiteOverride || r.suite || 'eval-fleet',
    browser,
    label: r.label,
    hash: r.hash,
    ok: (r.errorCount || 0) === 0,
    frames: r.frames,
    skips: r.skips,
    skipPct: r.skipPct,
    pops: r.pops ?? 0,
    popKinds: r.popsByKind || {},
    fidGrade: r.fidGrade || null,
    fidPpt: r.fidPpt ?? r.worstPpt ?? null,
    ghostFrames: r.ghostFrames ?? 0,
    ghostMax: r.ghostMax ?? 0,
    ghostGrade: r.ghostGrade || null,
    clockHz: r.clockHz,
    tier: r.tier,
    hoP50Ms: r.hoP50,
    hoMaxMs: r.hoMax,
    jsP50Ms: r.jsP50Ms ?? null,
    jsP95Ms: r.jsP95Ms ?? null,
    jsMaxMs: r.jsMaxMs ?? null,
    causes: r.causes || {},
    topStages: topStagesFromMap(r.topStages, 4),
    syncFace: r.markFace || '',
    errors: r.errors || r.pageErrors || [],
  }));
  return {
    runner: 'eval-fleet',
    browser,
    suiteName: suiteOverride || `eval-fleet:${data.suite || 'all'}`,
    blankRaf: data.blankRaf || null,
    buildId: data.buildId || data.meta?.buildId || null,
    timestamp: data.timestamp || null,
    rows,
  };
}

function normalizeSteppedCost(data, suiteOverride) {
  const list = Array.isArray(data.summaries) && data.summaries.length ? data.summaries : (data.runs || []);
  const browser = data.meta?.browser || 'Chrome (stepped)';
  const rows = list.map((r) => normalizeScenarioRow({
    id: r.id,
    suite: suiteOverride || 'stepped',
    browser,
    label: r.label || r.id,
    hash: r.hash || '',
    ok: !r.err && (r.errs || 0) === 0,
    frames: r.frames ?? data.meta?.frames ?? 180,
    skips: null,
    skipPct: null,
    jsP50Ms: r.scriptP50 ?? r.script?.p50,
    jsP95Ms: r.scriptP95 ?? r.script?.p95,
    jsMaxMs: r.scriptMax ?? r.script?.max,
    gpuP50Ms: r.gpuP50 ?? r.gpu?.p50,
    gpuP95Ms: r.gpuP95 ?? r.gpu?.p95,
    topStages: topStagesFromMap(r.stages, 4),
    errors: r.err ? [r.err] : (r.errors || []),
  }));
  return {
    runner: 'stepped-cost',
    browser,
    suiteName: suiteOverride || `stepped:${data.meta?.traceSpec || data.meta?.trace || 'core'}`,
    blankRaf: null,
    buildId: data.meta?.buildId || null,
    timestamp: data.meta?.timestamp || null,
    rows,
  };
}

function normalizeBenchSafari(data, suiteOverride) {
  const list = Array.isArray(data.summaries) && data.summaries.length ? data.summaries : (data.runs || []);
  const browser = data.meta?.browser || 'Safari';
  const rows = list.map((r) => normalizeScenarioRow({
    id: r.id,
    suite: suiteOverride || (data.meta?.stepped ? 'safari-stepped' : 'safari'),
    browser,
    label: r.label || r.id,
    hash: r.hash || '',
    ok: (r.errorCount || 0) === 0 && !r.err,
    frames: r.sync?.frames ?? r.frames ?? 0,
    skips: r.skips ?? r.sync?.skips ?? 0,
    skipPct: r.skipPct ?? r.sync?.skipPct ?? 0,
    pops: r.pops ?? 0,
    popKinds: r.popsByKind || {},
    fidGrade: r.fidGrade ?? (r.blurry ? 'blurry' : null),
    fidPpt: r.worstPpt ?? null,
    ghostFrames: r.ghostFrames ?? 0,
    clockHz: r.clockHz ?? r.sync?.clockHz ?? null,
    every: r.every ?? r.sync?.every ?? null,
    hoP50Ms: r.handoverUsualMs ?? r.sync?.handoverMs?.usual ?? null,
    hoMaxMs: r.handoverWorstMs ?? r.sync?.handoverMs?.worst ?? null,
    jsP50Ms: r.scriptP50 ?? r.script?.p50,
    jsP95Ms: r.scriptP95 ?? r.script?.p95,
    jsMaxMs: r.scriptMax ?? r.script?.max,
    gpuP50Ms: r.gpuP50 ?? r.gpu?.p50,
    gpuP95Ms: r.gpuP95 ?? r.gpu?.p95,
    topStages: topStagesFromMap(r.stages, 4),
    syncFace: r.sync?.face || '',
    errors: r.errors || (r.err ? [r.err] : []),
  }));
  return {
    runner: 'bench-safari',
    browser,
    suiteName: suiteOverride || `bench-safari:${data.meta?.traceSpec || 'core'}`,
    blankRaf: null,
    buildId: data.meta?.buildId || null,
    timestamp: data.meta?.timestamp || null,
    rows,
  };
}

function normalizeBenchIos(data, suiteOverride) {
  const browser = data.meta?.browser === 'chrome' ? 'iPadOS Chrome' : 'iPadOS Safari';
  const rows = (data.scenarios || []).map((r) => {
    const errs = [...(r.pageErrors || []), ...(r.error ? [r.error] : [])];
    const causes = {};
    for (const ev of (r.sync?.events || [])) {
      for (const k of (ev.kinds || ['late'])) causes[k] = (causes[k] || 0) + 1;
    }
    return normalizeScenarioRow({
      id: r.id,
      suite: suiteOverride || `ios-${data.meta?.browser || 'safari'}-${data.meta?.suite || 'core'}`,
      browser,
      label: r.label || r.id,
      hash: r.hash || '',
      ok: !r.error && errs.length === 0,
      frames: r.sync?.frames ?? r.nSamples ?? 0,
      skips: r.skips ?? r.sync?.skips ?? 0,
      skipPct: r.skipPct ?? r.sync?.skipPct ?? 0,
      pops: r.pops ?? null,
      popKinds: r.popsByKind || {},
      fidGrade: r.fidGrade ?? null,
      fidPpt: r.fidPpt ?? r.worstPpt ?? null,
      ghostFrames: r.ghostFrames ?? null,
      ghostMax: r.ghostMax ?? null,
      ghostGrade: r.ghostGrade ?? null,
      clockHz: r.sync?.clockHz ?? r.hz ?? null,
      every: r.sync?.every ?? r.div ?? null,
      tier: r.tier ?? null,
      hoP50Ms: r.sync?.handoverMs?.usual ?? null,
      hoMaxMs: r.sync?.handoverMs?.worst ?? null,
      jsP50Ms: r.scriptP50Ms ?? r.jsP50Ms,
      jsP95Ms: r.scriptP95Ms ?? r.jsP95Ms,
      jsMaxMs: r.scriptMaxMs ?? r.jsMaxMs,
      gpuP50Ms: r.gpuP50Ms ?? null,
      gpuP95Ms: r.gpuP95Ms ?? null,
      worstMs: r.worstMs ?? null,
      p99Fps: r.p99Fps ?? null,
      causes,
      topStages: topStagesFromMap(r.stages, 4),
      syncFace: r.sync?.face || '',
      errors: errs,
    });
  });
  return {
    runner: 'bench-ios',
    browser,
    suiteName: suiteOverride || `bench-ios:${data.meta?.browser || 'safari'}:${data.meta?.suite || 'core'}`,
    blankRaf: null,
    buildId: data.meta?.buildId || null,
    timestamp: data.meta?.timestamp || null,
    rows,
  };
}

function normalizeBenchDesktopOrAndroid(data, format, suiteOverride) {
  const browser = format === 'bench-android' ? 'Android Chrome' : 'Chrome';
  const rows = (data.scenarios || []).map((r) => normalizeScenarioRow({
    id: r.id,
    suite: suiteOverride || format,
    browser,
    label: r.label || r.id,
    hash: r.hash || '',
    ok: !r.error,
    frames: r.nSamples ?? 0,
    skips: r.skips ?? 0,
    skipPct: r.skipPct ?? 0,
    clockHz: r.hz ?? null,
    every: r.div ?? null,
    jsP50Ms: r.jsP50Ms,
    jsP95Ms: r.jsP95Ms,
    jsMaxMs: r.jsMaxMs,
    worstMs: r.worstMs ?? null,
    p99Fps: r.p99Fps ?? null,
    errors: r.error ? [r.error] : [],
  }));
  return {
    runner: format,
    browser,
    suiteName: suiteOverride || format,
    blankRaf: null,
    buildId: data.meta?.buildId || null,
    timestamp: data.meta?.timestamp || null,
    rows,
  };
}

function normalizeSyncAndroid(data, suiteOverride) {
  const list = Array.isArray(data) ? data : (Array.isArray(data.runs) ? data.runs : [data]);
  const rows = list.filter((r) => r && typeof r === 'object').map((r, i) => {
    const errs = Array.isArray(r.errors) ? r.errors : (r.error ? [r.error] : []);
    return normalizeScenarioRow({
      id: r.id || r.scenario || `sync-${r.what || i + 1}`,
      suite: suiteOverride || 'sync-android',
      browser: 'Android Chrome (SurfaceFlinger)',
      label: r.label || `SurfaceFlinger ${r.what || r.id || ''}`.trim(),
      hash: r.hash || (typeof r.url === 'string' && r.url.includes('#') ? r.url.split('#')[1] : ''),
      ok: r.ok !== false && errs.length === 0,
      frames: r.frames ?? r.compared ?? 0,
      skips: r.skips ?? 0,
      sfHeld: r.late ?? null,
      sfLost: r.lost ?? null,
      pops: r.pops ?? null,
      fidGrade: r.fidGrade ?? null,
      ghostFrames: r.ghostFrames ?? null,
      clockHz: r.panelHz ?? null,
      syncFace: r.face || '',
      errors: errs,
    });
  });
  return {
    runner: 'sync-android',
    browser: 'Android Chrome',
    suiteName: suiteOverride || 'sync-android',
    blankRaf: null,
    buildId: data.buildId || null,
    timestamp: data.timestamp || null,
    rows,
  };
}

/** Aggregate a suite summary object matching `orbiflow-soj-eval/v1` `suites[name]`. */
export function aggregateSuite(rows, { runner = 'unknown', browser = '' } = {}) {
  const list = rows || [];
  let skips = 0;
  let skipMeasuredCases = 0;
  let skipFrames = 0;
  let totalFrames = 0;
  let zeroSkip = 0;
  let zeroPop = 0;
  let popsTotal = 0;
  let hasPops = false;
  let errors = 0;
  let sharp = 0;
  let soft = 0;
  let blurry = 0;
  let ghostFrames = 0;

  for (const r of list) {
    totalFrames += r.frames || 0;
    if (r.skips !== null && r.skips !== undefined) {
      skipMeasuredCases++;
      skipFrames += r.frames || 0;
      skips += r.skips;
      if (r.skips === 0 && r.ok !== false) zeroSkip++;
    }
    if (r.pops !== null && r.pops !== undefined) {
      hasPops = true;
      popsTotal += r.pops;
      if (r.pops === 0) zeroPop++;
    }
    errors += Array.isArray(r.errors) ? r.errors.length : 0;
    if (r.fidGrade === 'sharp') sharp++;
    else if (r.fidGrade === 'soft') soft++;
    else if (r.fidGrade === 'blurry') blurry++;
    if (Number.isFinite(r.ghostFrames)) ghostFrames += r.ghostFrames;
  }

  return {
    runner,
    browser,
    cases: list.length,
    skipMeasuredCases,
    zeroSkip: skipMeasuredCases > 0 ? zeroSkip : null,
    zeroPop: hasPops ? zeroPop : null,
    errors,
    skips: skipMeasuredCases > 0 ? skips : null,
    frames: skipMeasuredCases > 0 ? skipFrames : totalFrames,
    totalFrames,
    skipPct: skipMeasuredCases > 0 && skipFrames > 0 ? round3((100 * skips) / skipFrames) : (skipMeasuredCases > 0 ? 0 : null),
    pops: hasPops ? popsTotal : null,
    sharp,
    soft,
    blurry,
    ghostFrames,
  };
}

/**
 * Normalize and merge 1+ raw runner payloads for a single device into one scrubbed `orbiflow-soj-eval/v1` document.
 */
export function normalizeToSojEval(rawInputs, {
  device = {},
  build = {},
  rawFiles = [],
  notes = [],
  timestamp = null,
  privacyOpts = {},
} = {}) {
  const list = Array.isArray(rawInputs) ? rawInputs : (rawInputs ? [rawInputs] : []);
  const suites = {};
  const scenarios = [];
  let blankRaf = null;
  let detectedBuildId = build.buildId || null;
  let detectedTs = timestamp;
  let detectedBrowser = device.browser || '';

  for (const item of list) {
    const payload = item && typeof item === 'object' && 'data' in item ? item.data : item;
    const suiteOverride = item && typeof item === 'object' && 'suite' in item ? item.suite : null;
    if (!payload) continue;
    const fmt = detectRunnerFormat(payload);

    if (fmt === 'soj-eval') {
      if (!blankRaf && payload.blankRaf) blankRaf = payload.blankRaf;
      if (!detectedBuildId && payload.build?.buildId) detectedBuildId = payload.build.buildId;
      if (!detectedTs && payload.timestamp) detectedTs = payload.timestamp;
      if (!detectedBrowser && payload.device?.browser) detectedBrowser = payload.device.browser;
      for (const [k, v] of Object.entries(payload.suites || {})) suites[k] = v;
      for (const r of (payload.scenarios || [])) scenarios.push(normalizeScenarioRow(r));
      continue;
    }

    let norm;
    if (fmt === 'eval-fleet') norm = normalizeEvalFleet(payload, suiteOverride);
    else if (fmt === 'stepped-cost') norm = normalizeSteppedCost(payload, suiteOverride);
    else if (fmt === 'bench-safari') norm = normalizeBenchSafari(payload, suiteOverride);
    else if (fmt === 'bench-ios') norm = normalizeBenchIos(payload, suiteOverride);
    else if (fmt === 'bench-desktop' || fmt === 'bench-android') norm = normalizeBenchDesktopOrAndroid(payload, fmt, suiteOverride);
    else if (fmt === 'sync-android') norm = normalizeSyncAndroid(payload, suiteOverride);
    else throw new Error(`Unsupported or unrecognized runner JSON format (${fmt})`);

    if (!blankRaf && norm.blankRaf) blankRaf = norm.blankRaf;
    if (!detectedBuildId && norm.buildId) detectedBuildId = norm.buildId;
    if (!detectedTs && norm.timestamp) detectedTs = norm.timestamp;
    if (!detectedBrowser && norm.browser) detectedBrowser = norm.browser;

    suites[norm.suiteName] = aggregateSuite(norm.rows, { runner: norm.runner, browser: norm.browser });
    scenarios.push(...norm.rows);
  }

  const doc = {
    schema: SOJ_EVAL_SCHEMA,
    device: {
      id: String(device.id || 'device'),
      label: String(device.label || device.id || 'Device'),
      platform: String(device.platform || ''),
      browser: String(detectedBrowser || ''),
      status: String(device.status || (scenarios.length > 0 ? 'ok' : 'unavailable')),
      confounded: Boolean(device.confounded),
      caveat: String(device.caveat || ''),
    },
    build: {
      repoCommit: build.repoCommit || null,
      artifactCommit: build.artifactCommit || null,
      buildId: detectedBuildId || null,
      htmlSha256: build.htmlSha256 || null,
    },
    timestamp: detectedTs || new Date().toISOString(),
    blankRaf,
    suites,
    scenarios,
    rawFiles: (rawFiles || []).map((f) => path.basename(String(f))),
    notes: (notes || []).map((n) => String(n)),
  };

  return scrubObject(doc, privacyOpts);
}

function hotspotSeverity(r) {
  const errWeight = (r.errors?.length || 0) * 10000;
  const skipWeight = (r.skipPct || 0) * 100 + (r.skips || 0) * 4;
  const popWeight = (r.pops || 0) * 35;
  const ghostWeight = (r.ghostFrames || 0) * 10 + ((r.ghostMax || 0) >= 0.4 ? 40 : 0);
  const blurWeight = r.fidGrade === 'blurry' ? 60 : 0;
  const costWeight = ((r.jsP95Ms || 0) + (r.gpuP95Ms || 0)) * 2;
  return errWeight + skipWeight + popWeight + ghostWeight + blurWeight + costWeight;
}

/** Infer effective device status (`ok` when scenarios exist and status omitted). */
export function effectiveDeviceStatus(doc) {
  if (doc?.device?.status) return String(doc.device.status);
  if (doc?.status) return String(doc.status);
  return (Array.isArray(doc?.scenarios) && doc.scenarios.length > 0) ? 'ok' : 'unavailable';
}

/** Produce a tiny, high-signal summary object (<1 KB) suitable for agent context without reading raw JSON. */
export function summarizeSojEval(doc, { top = 8 } = {}) {
  const rows = doc?.scenarios || [];
  const status = effectiveDeviceStatus(doc);
  const totals = aggregateSuite(rows, {
    runner: Object.values(doc?.suites || {}).map((s) => s.runner).filter(Boolean).join('+'),
    browser: doc?.device?.browser || '',
  });
  let maxJsP95 = null;
  let maxGpuP95 = null;
  let maxHo = null;
  for (const r of rows) {
    if (Number.isFinite(r.jsP95Ms)) maxJsP95 = maxJsP95 === null ? r.jsP95Ms : Math.max(maxJsP95, r.jsP95Ms);
    if (Number.isFinite(r.gpuP95Ms)) maxGpuP95 = maxGpuP95 === null ? r.gpuP95Ms : Math.max(maxGpuP95, r.gpuP95Ms);
    if (Number.isFinite(r.hoMaxMs)) maxHo = maxHo === null ? r.hoMaxMs : Math.max(maxHo, r.hoMaxMs);
  }

  const hotspots = rows
    .slice()
    .sort((a, b) => hotspotSeverity(b) - hotspotSeverity(a))
    .filter((r) => hotspotSeverity(r) > 0)
    .slice(0, top)
    .map((r) => ({
      id: r.id,
      suite: r.suite,
      skips: r.skips,
      frames: r.frames,
      skipPct: r.skipPct,
      ...(r.pops ? { pops: r.pops } : {}),
      ...(r.ghostFrames ? { ghostFrames: r.ghostFrames } : {}),
      ...(r.fidGrade && r.fidGrade !== 'sharp' ? { fidGrade: r.fidGrade } : {}),
      ...(r.hoMaxMs != null ? { hoMaxMs: r.hoMaxMs } : {}),
      ...(r.jsP95Ms != null ? { jsP95Ms: r.jsP95Ms } : {}),
      ...(r.gpuP95Ms != null ? { gpuP95Ms: r.gpuP95Ms } : {}),
      ...(r.errors?.length ? { errorCount: r.errors.length } : {}),
    }));

  return {
    schema: SOJ_SUMMARY_SCHEMA,
    device: { ...(doc?.device || {}), status },
    build: {
      buildId: doc?.build?.buildId || null,
      repoCommit: doc?.build?.repoCommit || null,
      artifactCommit: doc?.build?.artifactCommit || null,
      htmlSha256Short: doc?.build?.htmlSha256 ? String(doc.build.htmlSha256).slice(0, 12) : null,
    },
    blankRaf: doc?.blankRaf || null,
    totals: {
      ...totals,
      maxJsP95Ms: round2(maxJsP95),
      maxGpuP95Ms: round2(maxGpuP95),
      maxHoMaxMs: round2(maxHo),
    },
    suites: doc?.suites || {},
    hotspots,
    notes: (doc?.notes || []).slice(0, 4),
  };
}

/** Render a compact cross-device markdown digest (typically 12–25 lines, <350 tokens). */
export function formatCompactDigest(docs, { top = 5 } = {}) {
  const summaries = (docs || []).map((d) => (d?.schema === SOJ_SUMMARY_SCHEMA ? d : summarizeSojEval(d, { top })));
  const lines = [];
  const buildId = summaries.find((s) => s.build?.buildId)?.build?.buildId || 'unknown';
  lines.push(`# State of Jerk Eval Digest (build \`${buildId}\`)`);
  lines.push('| Device | Status | Cases | Zero-Skip | Skips / Frames (%) | Pops | Ghosts | Blurry | Errors | Max JS/GPU p95 |');
  lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const s of summaries) {
    const t = s.totals;
    const st = s.device?.status || (t.cases > 0 ? 'ok' : 'unavailable');
    const status = st === 'ok'
      ? (s.device.confounded ? 'ok (confounded)' : 'ok')
      : st;
    const cost = [
      t.maxJsP95Ms != null ? `${t.maxJsP95Ms}ms` : '-',
      t.maxGpuP95Ms != null ? `${t.maxGpuP95Ms}ms` : '-',
    ].join('/');
    const zsStr = t.skipMeasuredCases > 0 ? `${t.zeroSkip}/${t.skipMeasuredCases}` : '—';
    const skStr = t.skipMeasuredCases > 0 ? `${t.skips}/${t.frames} (${t.skipPct}%)` : `— (${t.totalFrames}f)`;
    lines.push(
      `| ${s.device.label} | ${status} | ${t.cases} | ${zsStr} | ${skStr} | ${t.pops ?? '—'} | ${t.ghostFrames} | ${t.blurry} | ${t.errors} | ${cost} |`,
    );
  }
  for (const s of summaries) {
    if (!s.hotspots.length) continue;
    const dupIds = new Set();
    const seenIds = new Set();
    for (const h of s.hotspots.slice(0, top)) {
      if (seenIds.has(h.id)) dupIds.add(h.id);
      seenIds.add(h.id);
    }
    const topStr = s.hotspots.slice(0, top).map((h) => {
      const bits = [`${h.skips}/${h.frames} (${h.skipPct}%)`];
      if (h.pops) bits.push(`${h.pops}p`);
      if (h.ghostFrames) bits.push(`${h.ghostFrames}g`);
      if (h.fidGrade) bits.push(h.fidGrade);
      if (h.jsP95Ms != null) bits.push(`js=${h.jsP95Ms}ms`);
      if (h.gpuP95Ms != null) bits.push(`gpu=${h.gpuP95Ms}ms`);
      if (h.errorCount) bits.push(`ERR=${h.errorCount}`);
      const tag = dupIds.has(h.id) && h.suite ? `${h.id}@${h.suite}` : h.id;
      return `\`${tag}\`(${bits.join(', ')})`;
    }).join('; ');
    lines.push(`- **${s.device.label} hotspots:** ${topStr}`);
  }
  return lines.join('\n');
}
