#!/usr/bin/env node
// repro-episode.mjs — fetch a logged telemetry episode and replay it in Chrome via Playwright.
//
// Usage:
//   node tools/repro-episode.mjs <episodeId> [--api https://fn-telemetry.mathornament.workers.dev] [--url <pageUrl>] [--live] [--headed] [--runs 1]

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const here = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.join(here, '..', 'docs');
const DEFAULT_API = 'https://fn-telemetry.mathornament.workers.dev';
const LIVE_CUT_URL = 'https://yaroslavvb.github.io/orbiflow/';

function parseArgs(argv) {
  const out = { episodeId: '', api: DEFAULT_API, url: '', live: false, headed: false, runs: 1 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--api') out.api = (argv[++i] || DEFAULT_API).replace(/\/+$/, '');
    else if (a === '--url') out.url = argv[++i] || '';
    else if (a === '--live') out.live = true;
    else if (a === '--headed') out.headed = true;
    else if (a === '--runs') out.runs = Math.max(1, parseInt(argv[++i] || '1', 10) || 1);
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node tools/repro-episode.mjs <episodeId> [--api URL] [--url PAGE_URL] [--live] [--headed] [--runs N]');
      process.exit(0);
    } else if (!a.startsWith('-') && !out.episodeId) {
      out.episodeId = a;
    }
  }
  return out;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function startStaticServer(rootDir) {
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const full = path.resolve(rootDir, rel);
    if (!full.startsWith(path.resolve(rootDir))) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function buildTargetUrl(baseUrl, ep, episodeId, api) {
  const cleanBase = baseUrl.split('#')[0];
  let hash = String(ep.startUrlHash || ep.url || '').replace(/^#/, '');
  const keptParts = hash
    .split('&')
    .filter((p) => p && !/^repro=/i.test(p) && !/^api=/i.test(p));
  if (keptParts.length === 0) {
    if (ep.sig) keptParts.push(`k=${encodeURIComponent(ep.sig)}`);
    if (ep.print) keptParts.push(`print=${encodeURIComponent(ep.print)}`);
    if (ep.chart) keptParts.push(`chart=${encodeURIComponent(ep.chart)}`);
  }
  keptParts.push(`repro=${encodeURIComponent(episodeId)}`);
  keptParts.push(`api=${encodeURIComponent(api)}`);
  return `${cleanBase}#${keptParts.join('&')}`;
}

function printResult(runIdx, totalRuns, ep, res) {
  const o = res.original || {};
  const r = res.replay || {};
  const label = totalRuns > 1 ? `Run ${runIdx}/${totalRuns}` : 'Result';
  console.log(`\n=== ${label} (episode #${res.id || '?'}) ===`);
  console.log(`View:     ${ep.sig || '?'} · ${ep.print || '?'} · ${ep.chart || '?'}${ep.mode ? ` (${ep.mode})` : ''}`);
  if (ep.device) {
    console.log(`Orig Dev: ${ep.device.autoName || ep.device.model || ep.device.os || ep.device.deviceClass || '?'} (${ep.device.vp || ''} @${ep.device.dpr || 1}x)`);
  }
  console.log(`Original: ${o.skips ?? 0} skips in ${o.frames ?? 0} frames | ${o.fps ?? 0} fps @ ${o.hz ?? 0} Hz | handover ${o.handoverUsualMs ?? 0}/${o.handoverMaxMs ?? 0} ms | work ${o.frameWorkMaxMs ?? 0} ms | shownLate ${o.maxShownLateMs ?? 0} ms`);
  console.log(`Replay:   ${r.skips ?? 0} skips${Number.isFinite(r.skipRuns) ? ` (${r.skipRuns} by the count of the builds before Sat 12 Dec 2026)` : ''} in ${r.frames ?? 0} frames | ${r.fps ?? 0} fps @ ${r.hz ?? 0} Hz | handover ${r.handoverUsualMs ?? 0}/${r.handoverMaxMs ?? 0} ms | work ${r.frameWorkMaxMs ?? 0} ms | int p95/worst ${r.intervalP95Ms ?? 0}/${r.intervalWorstMs ?? 0} ms`);
  if (Array.isArray(r.topStages) && r.topStages.length > 0) {
    console.log('Top perf stages:');
    for (const s of r.topStages) {
      console.log(`  - ${s.name.padEnd(20)} mean=${s.meanMs.toFixed(2)} ms  p95=${s.p95Ms.toFixed(2)} ms  max=${s.maxMs.toFixed(2)} ms`);
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.episodeId) {
    console.error('Error: missing <episodeId>. Usage: node tools/repro-episode.mjs <episodeId> [--api URL] [--url PAGE_URL] [--live] [--headed] [--runs N]');
    process.exit(1);
  }

  const epRes = await fetch(`${opts.api}/api/episodes/${encodeURIComponent(opts.episodeId)}`);
  if (!epRes.ok) {
    console.error(`Failed to fetch episode ${opts.episodeId} from ${opts.api}: HTTP ${epRes.status}`);
    process.exit(1);
  }
  const epJson = await epRes.json();
  const ep = (epJson && epJson.episode) || epJson;
  if (!ep || typeof ep !== 'object') {
    console.error('Invalid episode JSON returned by API');
    process.exit(1);
  }

  const { chromium } = await loadPlaywright();
  let srv = null;
  let pageBaseUrl = opts.url;
  if (!pageBaseUrl) {
    if (opts.live) {
      pageBaseUrl = LIVE_CUT_URL;
    } else {
      const targetHtml = 'index.html';
      if (!fs.existsSync(path.join(docsDir, targetHtml))) {
        console.error(`Local bundle missing: ${path.join(docsDir, targetHtml)}. Pass --live or --url, or run npm run build first.`);
        process.exit(1);
      }
      srv = await startStaticServer(docsDir);
      pageBaseUrl = `${srv.baseUrl}/${targetHtml}`;
    }
  }

  const targetUrl = buildTargetUrl(pageBaseUrl, ep, opts.episodeId, opts.api);
  console.log(`Opening ${targetUrl}`);

  const browser = await chromium.launch({
    executablePath: resolveChromeBin(),
    headless: !opts.headed,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  try {
    const vpParts = ep.device && typeof ep.device.vp === 'string' ? ep.device.vp.split('x').map(Number) : [];
    const viewport = (vpParts[0] >= 320 && vpParts[1] >= 320)
      ? { width: Math.min(1600, vpParts[0]), height: Math.min(1200, vpParts[1]) }
      : { width: 1280, height: 860 };

    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(targetUrl, { waitUntil: 'load' });
    await page.waitForFunction(
      () => {
        const res = window.orbiflow && window.orbiflow.repro && window.orbiflow.repro.lastResult();
        return res && (res.status === 'done' || res.status === 'error');
      },
      null,
      { timeout: 45000 },
    );

    const firstRes = await page.evaluate(() => window.orbiflow.repro.lastResult());
    printResult(1, opts.runs, ep, firstRes);

    for (let i = 2; i <= opts.runs; i++) {
      const nextRes = await page.evaluate((episode) => window.orbiflow.repro.run(episode), ep);
      printResult(i, opts.runs, ep, nextRes);
    }

    if (errors.length) {
      console.warn(`\nPage errors (${errors.length}):`);
      for (const err of errors) console.warn(`  ! ${err}`);
    }
  } finally {
    await browser.close();
    if (srv) {
      srv.server.closeAllConnections?.();
      await new Promise((resolve) => srv.server.close(resolve));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
