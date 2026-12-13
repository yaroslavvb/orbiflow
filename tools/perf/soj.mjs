#!/usr/bin/env node
// soj.mjs — Unified low-token State-of-Jerk evaluation & publishing CLI for Orbiflow.
//
// Subcommands:
//   stage       Extract immutable docs/index.html + orbiflow-coi-sw.js from a git ref to a staging dir
//   preflight   Fast, read-only, privacy-masked reachability check across local + Android + iPad targets
//   ingest      Normalize 1+ raw runner JSONs into one scrubbed `orbiflow-soj-eval/v1` JSON + compact summary
//   summarize   Print an ultra-compact cross-device digest (<350 tokens) from normalized/raw JSONs
//   render      Build the next edition of "The State of Jerk" HTML with mandatory privacy-leak gate
//   check-leaks Scan any HTML/JSON/text file(s) for UDIDs, serials, private IPs/hosts, home paths, emails

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCleanForPublish, formatLeakSummary, scanFilesForLeaks } from './privacy.mjs';
import { formatPreflightText, runPreflight } from './preflight.mjs';
import { runRenderCli } from './soj-report.mjs';
import {
  extractBuildInfo,
  formatCompactDigest,
  normalizeToSojEval,
  summarizeSojEval,
} from './soj-schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');

/** Extract immutable docs/index.html + docs/orbiflow-coi-sw.js from `ref` without touching working copy. */
export function stageBuildFromRef({ ref = 'origin/main', outDir = '/tmp/soj-eval/build', repoRoot = REPO_ROOT } = {}) {
  const git = (args) => execFileSync('git', ['-C', repoRoot, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const htmlText = git(['show', `${ref}:docs/index.html`]);
  let swText = '';
  try { swText = git(['show', `${ref}:docs/orbiflow-coi-sw.js`]); } catch {}

  const absDir = path.resolve(outDir);
  fs.mkdirSync(absDir, { recursive: true });
  const htmlPath = path.join(absDir, 'index.html');
  fs.writeFileSync(htmlPath, htmlText, 'utf8');
  if (swText) fs.writeFileSync(path.join(absDir, 'orbiflow-coi-sw.js'), swText, 'utf8');

  const build = extractBuildInfo({ htmlPath });
  const repoCommit = git(['rev-parse', '--short', ref]).trim();
  const artifactCommit = git(['log', '-n', '1', '--format=%h', ref, '--', 'docs/index.html']).trim();
  return {
    ok: true,
    ref,
    repoCommit,
    artifactCommit,
    buildId: build.buildId,
    htmlSha256: build.htmlSha256,
    htmlSha256Short: build.htmlSha256 ? build.htmlSha256.slice(0, 12) : null,
    outDir,
    hasSw: Boolean(swText),
  };
}

function printHelp() {
  console.log(
    'Usage: node tools/perf/soj.mjs <subcommand> [options]\n\n'
    + 'Subcommands:\n'
    + '  stage       [--ref origin/main] [--out-dir /tmp/soj-eval/build]\n'
    + '  preflight   [--targets mini,pixel9,ipad-m1] [--via <ssh-host>] [--html <path>] [--telemetry-budget] [--text]\n'
    + '  ingest      --device-id <id> --label <name> [--platform <p>] [--browser <b>]\n'
    + '              [--status ok|unavailable|blocked|telemetry-only] [--confounded] [--caveat <text>]\n'
    + '              [--html <path>] [--in <raw.json> ...] [--note <text> ...] --out <soj.json> [--compact]\n'
    + '  summarize   <file1.json> [file2.json ...] [--top 5] [--json]\n'
    + '  render      --edition <N> --device <soj.json> [...] [--prev-html <prev.html>]\n'
    + '              [--telemetry-md <snap.md>] [--notes <notes.json>] --out <report.html> [--compact]\n'
    + '  check-leaks <file1> [file2 ...] [--allow-email] [--json]',
  );
}

async function runStage(args) {
  let ref = 'origin/main';
  let outDir = '/tmp/soj-eval/build';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--ref' && args[i + 1]) ref = args[++i];
    else if ((args[i] === '--out-dir' || args[i] === '--out') && args[i + 1]) outDir = args[++i];
    else if (args[i] === '--compact') continue;
    else throw new Error(`stage: unknown option ${args[i]}`);
  }
  const res = stageBuildFromRef({ ref, outDir });
  console.log(JSON.stringify(res));
}

async function runPreflightCmd(args) {
  const opt = { targets: ['mini', 'pixel9', 'ipad-m1'], sshHost: '', htmlPath: null, telemetryBudget: false };
  let textMode = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--targets' && args[i + 1]) opt.targets = args[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if ((a === '--via' || a === '--ssh-host') && args[i + 1]) opt.sshHost = args[++i];
    else if (a === '--html' && args[i + 1]) opt.htmlPath = args[++i];
    else if (a === '--telemetry-budget') opt.telemetryBudget = true;
    else if (a === '--text') textMode = true;
    else if (a === '--json' || a === '--compact') textMode = false;
    else throw new Error(`preflight: unknown option ${a}`);
  }
  const rep = await runPreflight(opt);
  console.log(textMode ? formatPreflightText(rep) : JSON.stringify(rep));
}

function runIngestCmd(args) {
  const opt = {
    device: { id: '', label: '', platform: '', browser: '', status: '', confounded: false, caveat: '' },
    inputs: [],
    notes: [],
    htmlPath: null,
    out: null,
    compact: false,
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--device-id' && args[i + 1]) opt.device.id = args[++i];
    else if (a === '--label' && args[i + 1]) opt.device.label = args[++i];
    else if (a === '--platform' && args[i + 1]) opt.device.platform = args[++i];
    else if (a === '--browser' && args[i + 1]) opt.device.browser = args[++i];
    else if (a === '--status' && args[i + 1]) opt.device.status = args[++i];
    else if (a === '--confounded') opt.device.confounded = true;
    else if (a === '--caveat' && args[i + 1]) opt.device.caveat = args[++i];
    else if (a === '--html' && args[i + 1]) opt.htmlPath = args[++i];
    else if (a === '--in' && args[i + 1]) opt.inputs.push(args[++i]);
    else if (a === '--note' && args[i + 1]) opt.notes.push(args[++i]);
    else if (a === '--out' && args[i + 1]) opt.out = args[++i];
    else if (a === '--compact') opt.compact = true;
    else throw new Error(`ingest: unknown option ${a}`);
  }
  if (!opt.device.id) throw new Error('ingest: missing required --device-id');
  if (!opt.out) throw new Error('ingest: missing required --out');

  const rawInputs = opt.inputs.map((fp) => ({
    data: JSON.parse(fs.readFileSync(path.resolve(fp), 'utf8')),
    rawPath: fp,
  }));
  const build = opt.htmlPath
    ? extractBuildInfo({ htmlPath: opt.htmlPath, repoRoot: REPO_ROOT })
    : extractBuildInfo({ repoRoot: REPO_ROOT });

  const normalized = normalizeToSojEval(rawInputs, {
    device: {
      ...opt.device,
      label: opt.device.label || opt.device.id,
      status: opt.device.status || (rawInputs.length ? 'ok' : 'unavailable'),
    },
    build,
    rawFiles: opt.inputs,
    notes: opt.notes,
  });

  const serialized = JSON.stringify(normalized, null, 2);
  assertCleanForPublish(serialized, { label: opt.out });
  const absOut = path.resolve(opt.out);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, serialized, 'utf8');

  const sum = summarizeSojEval(normalized, { top: 8 });
  if (opt.compact) {
    console.log(JSON.stringify({ out: opt.out, leakCheck: 'clean', ...sum }));
  } else {
    console.log(formatCompactDigest([sum]));
    console.log(`Wrote scrubbed ${normalized.schema} -> ${opt.out}`);
  }
}

function runSummarizeCmd(args) {
  const files = [];
  let top = 5;
  let asJson = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--top' && args[i + 1]) top = Math.max(1, Number(args[++i]));
    else if (a === '--json' || a === '--compact') asJson = true;
    else if (!a.startsWith('--')) files.push(a);
    else throw new Error(`summarize: unknown option ${a}`);
  }
  if (!files.length) throw new Error('summarize: provide at least one JSON file');
  const docs = files.map((fp, idx) => {
    const raw = JSON.parse(fs.readFileSync(path.resolve(fp), 'utf8'));
    if (raw.schema === 'orbiflow-soj-eval/v1' || raw.schema === 'orbiflow-soj-summary/v1') return raw;
    return normalizeToSojEval(raw, { device: { id: path.basename(fp, '.json') || `device-${idx + 1}` } });
  });
  const summaries = docs.map((d) => (d.schema === 'orbiflow-soj-summary/v1' ? d : summarizeSojEval(d, { top })));
  if (asJson) console.log(JSON.stringify({ devices: summaries }));
  else console.log(formatCompactDigest(summaries, { top }));
}

function runCheckLeaksCmd(args) {
  const files = [];
  let allowEmail = false;
  let asJson = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--allow-email') allowEmail = true;
    else if (a === '--json' || a === '--compact') asJson = true;
    else if (!a.startsWith('--')) files.push(a);
    else throw new Error(`check-leaks: unknown option ${a}`);
  }
  if (!files.length) throw new Error('check-leaks: provide at least one file path');
  const res = scanFilesForLeaks(files, { allowEmail });
  if (asJson) {
    console.log(JSON.stringify(res));
  } else {
    console.log(`check-leaks (${res.scanned} file(s)): ${formatLeakSummary(res.hits)}`);
  }
  if (!res.ok) process.exit(2);
}

const isMain = (() => {
  try {
    return !!(process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)));
  } catch {
    return false;
  }
})();
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (!cmd || cmd === '--help' || cmd === '-h') {
      printHelp();
      process.exit(0);
    } else if (cmd === 'stage') {
      await runStage(rest);
    } else if (cmd === 'preflight') {
      await runPreflightCmd(rest);
    } else if (cmd === 'ingest') {
      runIngestCmd(rest);
    } else if (cmd === 'summarize') {
      runSummarizeCmd(rest);
    } else if (cmd === 'render') {
      runRenderCli(rest);
    } else if (cmd === 'check-leaks') {
      runCheckLeaksCmd(rest);
    } else {
      throw new Error(`Unknown subcommand "${cmd}". Run with --help for usage.`);
    }
  } catch (err) {
    console.error(err?.message || String(err));
    process.exit(err?.code === 'ORBIFLOW_PRIVACY_LEAK' ? 2 : 1);
  }
}
