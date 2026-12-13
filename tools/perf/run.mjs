#!/usr/bin/env node
// run.mjs — Execute stepped-cost.mjs (or ingest JSON from sync-android.mjs / bench-kernels.mjs),
// stamp commit / machine / flags / knobs / timestamp, and append JSONL lines to a perf ledger.
//
// Usage:
//   # Run stepped-cost and append to ledger:
//   node tools/perf/run.mjs --trace jets [--html docs/index.html] [--frames 180] [--repeats 3]
//        [--opt key:val,...] [--q key:val,...] [--gpu-stage] [--software]
//        [--label <name>] [--ledger /tmp/orbiflow-perf-ledger.jsonl] [--json]
//
//   # Ingest JSON output from stepped-cost.mjs, sync-android.mjs, or bench-kernels.mjs:
//   node tools/perf/run.mjs --ingest <file|-> [--source auto|stepped|android|kernels]
//        [--label <name>] [--opt key:val] [--q key:val] [--ledger /tmp/orbiflow-perf-ledger.jsonl]

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSteppedCost } from './stepped-cost.mjs';

export const DEFAULT_LEDGER = '/tmp/orbiflow-perf-ledger.jsonl';

function safeGit(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

export function collectStamp({ cwd = process.cwd(), label = '', commit = '', opt = '', q = '', notes = '' } = {}) {
  const sha = commit || safeGit(['rev-parse', '--short', 'HEAD'], cwd) || 'unknown';
  const branch = safeGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd) || '';
  const statusOut = safeGit(['status', '--porcelain'], cwd);
  const dirty = statusOut.length > 0;
  const cpus = os.cpus() || [];
  return {
    timestamp: new Date().toISOString(),
    label: label || sha,
    commit: sha,
    branch,
    dirty,
    machine: {
      host: os.hostname(),
      platform: process.platform,
      arch: process.arch,
      cpu: cpus[0] ? cpus[0].model : 'unknown',
      cores: cpus.length,
    },
    flags: { opt: opt || null },
    knobs: { q: q || null },
    notes: notes || null,
  };
}

/** Convert a stepped-cost.mjs report object into JSONL ledger records (one per repeat per scenario). */
export function buildLedgerRecordsFromStepped(report, stamp) {
  const records = [];
  const meta = report && report.meta ? report.meta : {};
  const runs = Array.isArray(report && report.runs) ? report.runs : [];
  for (const r of runs) {
    if (!r || r.err) continue;
    records.push({
      schema: 'orbiflow-perf-ledger/v1',
      source: 'stepped',
      timestamp: stamp.timestamp,
      label: stamp.label,
      commit: stamp.commit,
      branch: stamp.branch,
      dirty: stamp.dirty,
      machine: stamp.machine,
      flags: { opt: meta.opt ?? stamp.flags.opt, inPage: r.flags || null },
      knobs: { q: meta.q ?? stamp.knobs.q, inPage: r.knobs || null },
      notes: stamp.notes,
      scenario: r.id,
      priority: r.priority ?? null,
      group: r.group ?? null,
      run: r.run ?? 1,
      frames: r.frames ?? meta.frames ?? 180,
      software: !!meta.software,
      gpuStage: !!meta.gpuStage,
      script: r.script || {
        mean: r.scriptMean ?? 0,
        p50: r.scriptP50 ?? 0,
        p95: r.scriptP95 ?? 0,
        p99: r.scriptP99 ?? 0,
        max: r.scriptMax ?? 0,
      },
      gpu: r.gpu || {
        mean: r.gpuMean ?? 0,
        p50: r.gpuP50 ?? 0,
        p95: r.gpuP95 ?? 0,
        p99: r.gpuP99 ?? 0,
        max: r.gpuMax ?? 0,
      },
      inFrame: r.inFrame || null,
      task: r.task || null,
      stages: r.stages || null,
      meta: {
        gls: r.gls ?? 0,
        errs: r.errs ?? 0,
        hasPerf: !!r.hasPerf,
        sig: r.sig || null,
        print: r.print || null,
        chart: r.chart || null,
        html: meta.html || null,
        viewport: meta.viewport || null,
        dpr: meta.dpr ?? null,
      },
    });
  }
  return records;
}

/** Convert an ingested sync-android.mjs JSON report into a JSONL ledger record. */
export function buildLedgerRecordsFromAndroid(payload, stamp, { scenario = '' } = {}) {
  const list = Array.isArray(payload) ? payload : [payload];
  const records = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!r || typeof r !== 'object') continue;
    const scName = scenario || r.scenario || r.id || `android-${r.what || 'run'}`;
    records.push({
      schema: 'orbiflow-perf-ledger/v1',
      source: 'android',
      timestamp: stamp.timestamp,
      label: stamp.label,
      commit: stamp.commit,
      branch: stamp.branch,
      dirty: stamp.dirty,
      machine: { ...stamp.machine, device: r.device || null },
      flags: stamp.flags,
      knobs: stamp.knobs,
      notes: stamp.notes,
      scenario: scName,
      run: i + 1,
      frames: r.frames ?? 0,
      android: {
        ok: !!r.ok,
        what: r.what || null,
        face: r.face || null,
        by: r.by || null,
        seconds: r.seconds ?? 0,
        panelHz: r.panelHz ?? 0,
        compared: r.compared ?? 0,
        skips: r.skips ?? 0,
        late: r.late ?? 0,
        lost: r.lost ?? 0,
        counted: r.counted ?? 0,
        backed: r.backed ?? 0,
        pageLateFrames: r.pageLateFrames ?? null,
        url: r.url || null,
      },
      // Map skips into a comparable scalar slot when comparing android runs
      script: null,
      gpu: null,
      stages: null,
    });
  }
  return records;
}

/** Convert an ingested bench-kernels.mjs JSON report into JSONL ledger records. */
export function buildLedgerRecordsFromKernels(payload, stamp) {
  const runtime = (payload && payload.runtime) || 'node';
  const rows = Array.isArray(payload)
    ? payload
    : (Array.isArray(payload && payload.results) ? payload.results
      : (Array.isArray(payload && payload.benchmarks) ? payload.benchmarks
        : (Array.isArray(payload && payload.kernels) ? payload.kernels : [])));
  const records = [];
  for (let i = 0; i < rows.length; i++) {
    const k = rows[i];
    if (!k || typeof k !== 'object') continue;
    const name = k.id || k.name || k.kernel || `kernel-${i}`;
    const p50 = k.warmP50Ms ?? k.warmMedianMs ?? k.medianMs ?? k.p50Ms ?? k.p50 ?? k.meanMs ?? 0;
    const mean = k.warmMeanMs ?? k.meanMs ?? p50;
    const p95 = k.warmP95Ms ?? k.p95Ms ?? k.p95 ?? p50;
    const p99 = k.warmP99Ms ?? k.p99Ms ?? k.p99 ?? p95;
    const max = k.warmMaxMs ?? k.maxMs ?? p99;
    const coldMs = k.coldMs ?? k.firstMs ?? null;
    records.push({
      schema: 'orbiflow-perf-ledger/v1',
      source: 'kernels',
      timestamp: stamp.timestamp,
      label: stamp.label,
      commit: stamp.commit,
      branch: stamp.branch,
      dirty: stamp.dirty,
      machine: { ...stamp.machine, runtime },
      flags: stamp.flags,
      knobs: stamp.knobs,
      notes: stamp.notes,
      scenario: String(name),
      run: k.run ?? 1,
      frames: k.iters ?? k.iterations ?? 1,
      script: { mean, p50, p95, p99, max },
      gpu: null,
      stages: coldMs !== null ? { cold: { mean: coldMs, p50: coldMs, p95: coldMs, p99: coldMs, max: coldMs } } : null,
      meta: {
        runtime,
        checksum: k.checksum ?? null,
        coldMs,
      },
    });
  }
  return records;
}

/** Convert an ingested bench-safari.mjs or bench-ios.mjs JSON report into JSONL ledger records. */
export function buildLedgerRecordsFromSafari(payload, stamp) {
  const records = [];
  const meta = payload && payload.meta ? payload.meta : {};
  const runs = Array.isArray(payload && payload.runs) ? payload.runs : [];
  const source = payload && /^(orbiflow|fn)-bench-ios\/v[12]$/.test(payload.schema || '') ? 'ios' : 'safari';
  for (const r of runs) {
    if (!r || r.err) continue;
    records.push({
      schema: 'orbiflow-perf-ledger/v1',
      source,
      timestamp: stamp.timestamp,
      label: stamp.label,
      commit: stamp.commit,
      branch: stamp.branch,
      dirty: stamp.dirty,
      machine: {
        ...stamp.machine,
        browser: meta.browser || (source === 'ios' ? 'iOS Safari' : 'Safari'),
        browserVersion: meta.browserVersion || null,
        gpuRenderer: r.gpuRenderer || meta.gpuRenderer || null,
        device: meta.device || null,
      },
      flags: { opt: meta.opt ?? stamp.flags.opt, inPage: r.flags || null },
      knobs: { q: meta.q ?? stamp.knobs.q, inPage: r.knobs || null },
      notes: stamp.notes,
      scenario: r.id,
      priority: r.priority ?? null,
      group: r.group ?? null,
      run: r.run ?? 1,
      frames: r.frames ?? meta.frames ?? 180,
      software: false,
      gpuStage: false,
      script: r.script || {
        mean: r.scriptMean ?? 0,
        p50: r.scriptP50 ?? 0,
        p95: r.scriptP95 ?? 0,
        p99: r.scriptP99 ?? 0,
        max: r.scriptMax ?? 0,
      },
      gpu: r.gpu || (r.gpuP50 != null ? {
        mean: r.gpuMean ?? 0,
        p50: r.gpuP50 ?? 0,
        p95: r.gpuP95 ?? 0,
        p99: r.gpuP99 ?? 0,
        max: r.gpuMax ?? 0,
      } : null),
      sync: r.sync || null,
      stages: r.stages || null,
      meta: {
        mode: r.mode || meta.mode || null,
        gls: r.gls ?? 0,
        errs: r.errs ?? 0,
        glErrs: r.glErrs ?? 0,
        fboPassesP50: r.counts && r.counts.fboPasses ? r.counts.fboPasses.p50 : null,
        html: meta.html || null,
        viewport: meta.viewport || null,
      },
    });
  }
  return records;
}

/** Convert an ingested orbiflow-soj-eval/v1, eval-fleet/v2, bench-desktop, or bench-android report into ledger records. */
export function buildLedgerRecordsFromSojOrFleet(payload, stamp, source = 'soj') {
  const rows = Array.isArray(payload?.scenarios) ? payload.scenarios : (Array.isArray(payload?.results) ? payload.results : []);
  const deviceLabel = payload?.device?.label || payload?.deviceLabel || payload?.meta?.label || null;
  const browser = payload?.device?.browser || payload?.browser || payload?.meta?.browser || null;
  const records = [];
  for (const r of rows) {
    if (!r || r.error) continue;
    const jsP50 = r.jsP50Ms ?? r.scriptP50Ms ?? null;
    const jsP95 = r.jsP95Ms ?? r.scriptP95Ms ?? jsP50;
    const jsMax = r.jsMaxMs ?? r.scriptMaxMs ?? jsP95;
    const gpuP50 = r.gpuP50Ms ?? null;
    const gpuP95 = r.gpuP95Ms ?? gpuP50;
    records.push({
      schema: 'orbiflow-perf-ledger/v1',
      source,
      timestamp: stamp.timestamp,
      label: stamp.label,
      commit: payload?.build?.buildId || payload?.buildId || payload?.meta?.buildId || stamp.commit,
      branch: stamp.branch,
      dirty: stamp.dirty,
      machine: { ...stamp.machine, device: deviceLabel, browser },
      flags: stamp.flags,
      knobs: stamp.knobs,
      notes: stamp.notes,
      scenario: String(r.id || 'unknown'),
      run: 1,
      frames: r.frames ?? r.nSamples ?? 0,
      script: jsP50 !== null ? { mean: jsP50, p50: jsP50, p95: jsP95 ?? jsP50, p99: jsMax ?? jsP95 ?? jsP50, max: jsMax ?? jsP95 ?? jsP50 } : null,
      gpu: gpuP50 !== null ? { mean: gpuP50, p50: gpuP50, p95: gpuP95 ?? gpuP50, p99: gpuP95 ?? gpuP50, max: gpuP95 ?? gpuP50 } : null,
      sync: { frames: r.frames ?? r.nSamples ?? 0, skips: r.skips ?? 0, skipPct: r.skipPct ?? 0 },
      stages: null,
      meta: {
        suite: r.suite || payload?.suite || null,
        pops: r.pops ?? null,
        ghostFrames: r.ghostFrames ?? null,
        fidGrade: r.fidGrade ?? null,
        hoP50Ms: r.hoP50Ms ?? r.hoP50 ?? null,
        hoMaxMs: r.hoMaxMs ?? r.hoMax ?? null,
      },
    });
  }
  return records;
}

/** Auto-detect JSON payload shape and convert into ledger records. */
export function buildLedgerRecordsFromIngest(payload, stamp, { source = 'auto', scenario = '' } = {}) {
  let kind = source;
  if (kind === 'auto') {
    const sch = (payload && payload.schema) || '';
    const runner = (payload && payload.meta && payload.meta.runner) || '';
    if (sch === 'orbiflow-soj-eval/v1') kind = 'soj';
    else if (sch === 'orbiflow-eval-fleet/v2' || sch === 'orbiflow-eval-fleet/v1') kind = 'eval-fleet';
    else if (sch === 'orbiflow-stepped-cost/v1' || sch === 'fn-stepped-cost/v1') kind = 'stepped';
    else if (/^(orbiflow|fn)-bench-(safari|ios)\/v[12]$/.test(sch)) kind = 'safari';
    else if (runner === 'bench-desktop') kind = 'desktop';
    else if (runner === 'bench-android') kind = 'android-cdp';
    else if (payload && (payload.panelHz !== undefined || (payload.sync && payload.compared !== undefined))) kind = 'android';
    else if (payload && (payload.kernels || payload.benchmarks || payload.runtime || (Array.isArray(payload) && payload[0] && (payload[0].checksum !== undefined || payload[0].warmMedianMs !== undefined || payload[0].coldMs !== undefined)))) kind = 'kernels';
    else if (payload && Array.isArray(payload.runs)) kind = 'stepped';
    else throw new Error('Unable to auto-detect ingested JSON source; pass --source stepped|safari|android|android-cdp|desktop|eval-fleet|soj|kernels');
  }
  if (kind === 'stepped') return buildLedgerRecordsFromStepped(payload, stamp);
  if (kind === 'safari' || kind === 'ios') return buildLedgerRecordsFromSafari(payload, stamp);
  if (kind === 'android') return buildLedgerRecordsFromAndroid(payload, stamp, { scenario });
  if (kind === 'soj' || kind === 'eval-fleet' || kind === 'desktop' || kind === 'android-cdp') {
    return buildLedgerRecordsFromSojOrFleet(payload, stamp, kind);
  }
  if (kind === 'kernels') return buildLedgerRecordsFromKernels(payload, stamp);
  throw new Error(`Unsupported --source: ${kind}`);
}

/** Append JSONL records to ledgerPath (creating parent directory if needed). */
export function appendLedger(ledgerPath, records) {
  const abs = path.resolve(ledgerPath || DEFAULT_LEDGER);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const lines = records.map((rec) => JSON.stringify(rec)).join('\n') + (records.length ? '\n' : '');
  fs.appendFileSync(abs, lines, 'utf8');
  return { path: abs, appended: records.length };
}

function parseCliArgs(argv) {
  const opts = {
    ledger: DEFAULT_LEDGER,
    label: '',
    commit: '',
    notes: '',
    ingest: null,
    source: 'auto',
    scenario: '',
    html: null,
    trace: 'jets',
    frames: null,
    repeats: 3,
    warmup: null,
    opt: '',
    q: '',
    gpuStage: false,
    software: false,
    oracleSave: null,
    oracleCheck: null,
    oracleTol: 0,
    viewport: '1280x960',
    dpr: 2,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opts.help = true; continue; }
    if (a === '--gpu-stage') { opts.gpuStage = true; continue; }
    if (a === '--software') { opts.software = true; continue; }
    if (a === '--json') { opts.json = true; continue; }
    const next = argv[i + 1];
    if (a === '--ledger') { opts.ledger = next; i++; }
    else if (a === '--label') { opts.label = next; i++; }
    else if (a === '--commit') { opts.commit = next; i++; }
    else if (a === '--notes') { opts.notes = next; i++; }
    else if (a === '--ingest') { opts.ingest = next; i++; }
    else if (a === '--source') { opts.source = next; i++; }
    else if (a === '--scenario') { opts.scenario = next; i++; }
    else if (a === '--html') { opts.html = next; i++; }
    else if (a === '--trace') { opts.trace = next; i++; }
    else if (a === '--frames') { opts.frames = Number(next); i++; }
    else if (a === '--repeats') { opts.repeats = Number(next); i++; }
    else if (a === '--warmup') { opts.warmup = Number(next); i++; }
    else if (a === '--opt') { opts.opt = next || ''; i++; }
    else if (a === '--q') { opts.q = next || ''; i++; }
    else if (a === '--oracle-save') { opts.oracleSave = next; i++; }
    else if (a === '--oracle-check') { opts.oracleCheck = next; i++; }
    else if (a === '--oracle-tol') { opts.oracleTol = Number(next); i++; }
    else if (a === '--viewport') { opts.viewport = next; i++; }
    else if (a === '--dpr') { opts.dpr = Number(next); i++; }
    else throw new Error(`Unknown option: ${a}`);
  }
  return opts;
}

const isMain = (() => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Usage:\n'
      + '  node tools/perf/run.mjs --trace <id|jets|all> [--html <path>] [--frames 180] [--repeats 3]\n'
      + '       [--opt key:val,...] [--q key:val,...] [--gpu-stage] [--software]\n'
      + '       [--label <name>] [--ledger /tmp/orbiflow-perf-ledger.jsonl] [--json]\n'
      + '  node tools/perf/run.mjs --ingest <file|-> [--source auto|stepped|android|kernels]\n'
      + '       [--scenario <name>] [--label <name>] [--ledger /tmp/orbiflow-perf-ledger.jsonl] [--json]',
    );
    process.exit(0);
  }

  const stamp = collectStamp({
    label: opts.label,
    commit: opts.commit,
    opt: opts.opt,
    q: opts.q,
    notes: opts.notes,
  });

  let records = [];
  let ok = true;
  if (opts.ingest) {
    const rawText = opts.ingest === '-'
      ? fs.readFileSync(0, 'utf8')
      : fs.readFileSync(path.resolve(opts.ingest), 'utf8');
    const payload = JSON.parse(rawText);
    records = buildLedgerRecordsFromIngest(payload, stamp, { source: opts.source, scenario: opts.scenario });
  } else {
    const report = await runSteppedCost({
      html: opts.html || undefined,
      trace: opts.trace,
      frames: opts.frames,
      repeats: opts.repeats,
      warmup: opts.warmup,
      opt: opts.opt,
      q: opts.q,
      gpuStage: opts.gpuStage,
      software: opts.software,
      oracleSave: opts.oracleSave,
      oracleCheck: opts.oracleCheck,
      oracleTol: opts.oracleTol,
      viewport: opts.viewport,
      dpr: opts.dpr,
      quiet: opts.json,
    });
    ok = report.ok;
    records = buildLedgerRecordsFromStepped(report, stamp);
  }

  const written = appendLedger(opts.ledger, records);
  if (opts.json) {
    console.log(JSON.stringify({ ok, ...written, label: stamp.label, commit: stamp.commit, records }));
  } else {
    console.log(`\nAppended ${written.appended} record(s) (label=${stamp.label}, commit=${stamp.commit}${stamp.dirty ? '-dirty' : ''}) -> ${written.path}`);
  }
  process.exit(ok ? 0 : 1);
}
